import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import type { UnifiedLightingState, UnifiedRigState } from '../components/unifiedEngineTypes';
import {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DInkLines,
  type SoraPintura3DLayerEntry,
  type SoraPintura3DLayerId,
  type SoraPintura3DRigSmoothState,
} from './soraPintura3DBuilder';
import {
  buildSoraV13BodyCage,
  buildSoraV13BoneLayout,
  clamp,
  clamp01,
  evalSoraV13SharedNeckCollarNormal,
  hexLin,
  lerp,
  mixRgb,
  sampleFrontTorsoHalfW,
  smoothstep,
  SORA_V13_NECK_WELD_Y_MM,
  SORA_V13_PALETTE,
  vCross,
  vSub,
  type RawSculptTri,
  type RgbLin,
  type Vec3,
} from './soraPintura3DV13BodyCage';
import { buildSoraV13HeadAndFaceCage } from './soraPintura3DV13HeadCage';
import { SORA_V13_METRICS_MM } from './soraV13MeasuredData';

export type {
  SoraPintura3DCharacter,
  SoraPintura3DColorMode,
  SoraPintura3DLayerEntry,
  SoraPintura3DLayerId,
  SoraPintura3DRigSmoothState,
};

export { createSoraPintura3DSmoothState };

const WORLD_SCALE = 0.001; // 1 mm = 0.001 m
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

function srgbByteToLin(v255: number): number {
  const s = clamp01(v255 / 255);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function sampleInfernoLinear(t: number): RgbLin {
  const v = clamp01(t);
  const stops: ReadonlyArray<readonly [number, number, number]> = [
    [14, 10, 34],
    [84, 20, 118],
    [165, 44, 102],
    [226, 86, 54],
    [251, 160, 20],
    [252, 248, 168],
  ];
  const f = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const frac = f - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [
    srgbByteToLin(lerp(a[0], b[0], frac)),
    srgbByteToLin(lerp(a[1], b[1], frac)),
    srgbByteToLin(lerp(a[2], b[2], frac)),
  ];
}

// ============================================================================
// 1. RIG ATTRIBUTE ASSIGNER CALIBRATED TO SORA V1.3 DUAL-POSE MEASUREMENTS
// ============================================================================
function makeSoraV13BodyRigAssigner(layout: ProceduralV2BoneLayout) {
  return (
    xMm: number,
    yMm: number,
    _zMm: number,
    group: number,
    bodyOut: [number, number, number, number],
    fingerOut: [number, number, number, number],
  ) => {
    const ax = Math.abs(xMm);
    const sgn = xMm < 0 ? -1 : 1;

    // Hip & armpit-safe arm envelope: below axilla (Y<1260), only GRP_ARM(2)/GRP_HAND(3) belong to arms
    const torsoHW = yMm >= 860 && yMm <= 1384 ? sampleFrontTorsoHalfW(yMm) : 163.5;
    const armStart =
      yMm < 1060
        ? lerp(225, 172, smoothstep(785, 1060, yMm))
        : yMm < 1265
          ? torsoHW + 5.0
          : lerp(torsoHW + 5.0, 108, smoothstep(1265, 1345, yMm));

    const isArmGroup = group === 2 || group === 3;
    if (isArmGroup || (yMm >= 1260 && yMm < 1384 && ax > armStart)) {
      const armW =
        isArmGroup && yMm < 1260
          ? Math.max(smoothstep(armStart - 4, armStart + 34, ax), smoothstep(1262, 1228, yMm))
          : smoothstep(armStart - 4, armStart + 34, ax);
      bodyOut[0] = sgn;
      bodyOut[1] = armW;

      if (ax > 306 && yMm < 952) {
        const fingers = sgn < 0 ? layout.fingersL : layout.fingersR;
        let bestId = 0;
        let bestDist = 1e9;
        let bestCurlT = 0;
        for (let fi = 0; fi < fingers.length; fi++) {
          const f = fingers[fi];
          const mx = f.mcp[0] * 1000;
          const my = f.mcp[1] * 1000;
          const tx = f.tip[0] * 1000;
          const ty = f.tip[1] * 1000;
          const vx = tx - mx;
          const vy = ty - my;
          const lenSq = vx * vx + vy * vy || 1;
          const proj = clamp01(((xMm - mx) * vx + (yMm - my) * vy) / lenSq);
          const d = Math.hypot(xMm - (mx + vx * proj), yMm - (my + vy * proj));
          if (d < bestDist) {
            bestDist = d;
            bestId = fi + 1;
            bestCurlT = proj;
          }
        }
        if (bestDist < 14.5 && bestCurlT > 0.03) {
          fingerOut[1] = bestId;
          fingerOut[2] = bestCurlT;
        }
      }
      return;
    }

    if (yMm < 912) {
      const upperLegW = smoothstep(912, 845, yMm);
      const lowerLegW = upperLegW * smoothstep(535, 455, yMm);
      bodyOut[2] = sgn;
      bodyOut[3] = upperLegW;
      fingerOut[0] = lowerLegW;
    }
  };
}

// ============================================================================
// 2. BODY FACET CAGE COMPILER (mm -> BufferGeometry + Crease Normals + Colors)
// ============================================================================
interface CompiledBodyShell {
  geometry: THREE.BufferGeometry;
  dogColors: Float32Array;
  depthColors: Float32Array;
  zoneColors: Float32Array;
}

function compileSoraV13BodyTrisToGeometry(
  tris: RawSculptTri[],
  layout: ProceduralV2BoneLayout,
): CompiledBodyShell {
  const triCount = tris.length;
  const cosThresh = Math.cos((56 * Math.PI) / 180);
  const assignRig = makeSoraV13BodyRigAssigner(layout);

  const faceUnit = new Float32Array(triCount * 3);
  const faceW = new Float32Array(triCount * 3);
  const posBucket = new Map<string, number[]>();
  const qKey = (p: Vec3) =>
    `${Math.round(p[0] * 10)}_${Math.round(p[1] * 10)}_${Math.round(p[2] * 10)}`;

  for (let t = 0; t < triCount; t++) {
    const tr = tris[t];
    const w = vCross(vSub(tr.b, tr.a), vSub(tr.c, tr.a));
    const len = Math.hypot(w[0], w[1], w[2]);
    faceW[t * 3] = w[0];
    faceW[t * 3 + 1] = w[1];
    faceW[t * 3 + 2] = w[2];
    if (len > 1e-8) {
      faceUnit[t * 3] = w[0] / len;
      faceUnit[t * 3 + 1] = w[1] / len;
      faceUnit[t * 3 + 2] = w[2] / len;
    } else {
      faceUnit[t * 3 + 2] = 1;
    }
    for (const p of [tr.a, tr.b, tr.c]) {
      const k = qKey(p);
      const list = posBucket.get(k);
      if (list) list.push(t);
      else posBucket.set(k, [t]);
    }
  }

  const skinLitLin = hexLin(SORA_V13_PALETTE.skinLit);
  const skinBaseLin = hexLin(SORA_V13_PALETTE.skinBase);
  const skinWarmLin = hexLin(SORA_V13_PALETTE.skinWarm);
  const skinShadeLin = hexLin(SORA_V13_PALETTE.skinShade);
  const skinBlushLin = hexLin(SORA_V13_PALETTE.skinBlush);
  const nailLin = hexLin(SORA_V13_PALETTE.nailBase);

  const zonePalette: Record<number, RgbLin> = {
    1: hexLin('#f59e0b'), // Torso
    2: hexLin('#38bdf8'), // Arms
    3: hexLin('#f43f5e'), // Hands & 10 Fingers
    4: hexLin('#10b981'), // Legs
    5: hexLin('#8b5cf6'), // Feet & 10 Toes
  };

  const positionsArr: number[] = [];
  const normalsArr: number[] = [];
  const paintedArr: number[] = [];
  const dogArr: number[] = [];
  const depthArr: number[] = [];
  const zoneArr: number[] = [];
  const bodyRigArr: number[] = [];
  const fingerRigArr: number[] = [];
  const faceMouthArr: number[] = [];
  const faceEyeArr: number[] = [];
  const indices = new Uint32Array(triCount * 3);

  const vertDedup = new Map<string, number>();
  const bodyTmp: [number, number, number, number] = [0, 0, 0, 0];
  const fingerTmp: [number, number, number, number] = [0, 0, 0, 0];

  const emitCorner = (p: Vec3, tIdx: number, group: number): number => {
    const isNeckWeld =
      Math.abs(p[1] - SORA_V13_NECK_WELD_Y_MM) < 0.35 && Math.abs(p[0]) < 48;

    let nx: number;
    let ny: number;
    let nz: number;

    if (isNeckWeld) {
      const cn = evalSoraV13SharedNeckCollarNormal(p[0], p[2]);
      nx = cn[0];
      ny = cn[1];
      nz = cn[2];
    } else {
      const rnx = faceUnit[tIdx * 3];
      const rny = faceUnit[tIdx * 3 + 1];
      const rnz = faceUnit[tIdx * 3 + 2];
      const incident = posBucket.get(qKey(p));
      let sx = 0;
      let sy = 0;
      let sz = 0;
      if (incident) {
        for (let j = 0; j < incident.length; j++) {
          const it = incident[j];
          const dot =
            rnx * faceUnit[it * 3] +
            rny * faceUnit[it * 3 + 1] +
            rnz * faceUnit[it * 3 + 2];
          if (dot >= cosThresh) {
            sx += faceW[it * 3];
            sy += faceW[it * 3 + 1];
            sz += faceW[it * 3 + 2];
          }
        }
      }
      const nl = Math.hypot(sx, sy, sz);
      nx = nl > 1e-8 ? sx / nl : rnx;
      ny = nl > 1e-8 ? sy / nl : rny;
      nz = nl > 1e-8 ? sz / nl : rnz;
    }

    const pk = qKey(p);
    const dedupKey = `${pk}|${group}|${Math.round(nx * 40)}_${Math.round(ny * 40)}_${Math.round(nz * 40)}`;
    const ex = vertDedup.get(dedupKey);
    if (ex !== undefined) return ex;

    const vIdx = positionsArr.length / 3;
    vertDedup.set(dedupKey, vIdx);

    const [xMm, yMm, zMm] = p;
    const ax = Math.abs(xMm);
    positionsArr.push(xMm, yMm, zMm);
    normalsArr.push(nx, ny, nz);

    // 1. Clean anime painted skin shading matching neck weld collar (`skinBaseLin`)
    let col = skinBaseLin;
    const isCollarBlend = yMm > 1360 && ax < 52;
    if (!isNeckWeld && !isCollarBlend) {
      if (ny > 0.35 && nz > 0.05) {
        col = mixRgb(col, skinLitLin, smoothstep(0.35, 0.92, ny) * 0.16);
      }
      if (nz < -0.22) {
        col = mixRgb(col, skinShadeLin, smoothstep(-0.22, -0.92, nz) * 0.14);
      }
      // Subtle warm flush on shoulders, knees, fingertips & toe tips
      if (group === 3 && ax > 345) {
        const tipT = smoothstep(345, 415, ax);
        col = mixRgb(col, skinBlushLin, tipT * 0.14);
        if (nz < -0.42 && ax > 382) {
          col = mixRgb(col, nailLin, smoothstep(382, 415, ax) * 0.25);
        }
      } else if (group === 5 && zMm > 136 && ny > 0.35) {
        col = mixRgb(col, nailLin, smoothstep(136, 166, zMm) * 0.24);
      } else if (group === 4 && Math.abs(yMm - 492) < 28 && nz > 0.45) {
        const kneeFlush = Math.exp(-Math.pow((yMm - 492) / 18, 2));
        col = mixRgb(col, skinBlushLin, kneeFlush * 0.12);
      } else if (group === 1) {
        const clavicleFlush = Math.exp(-Math.pow((yMm - 1344) / 14, 2)) * smoothstep(95, 22, ax) * smoothstep(20, 65, zMm);
        const bustPeakLit = Math.exp(-Math.pow((yMm - 1245) / 22, 2)) * smoothstep(115, 45, ax) * smoothstep(125, 168, zMm);
        col = mixRgb(col, skinWarmLin, clavicleFlush * 0.18);
        col = mixRgb(col, skinLitLin, bustPeakLit * 0.14);
      }
      if (yMm > 1350 && ax < 55) {
        col = mixRgb(skinBaseLin, col, smoothstep(1384, 1350, yMm));
      }
    }
    paintedArr.push(col[0], col[1], col[2]);

    // 2. Subtle anatomical AO matching `headFace` collar (`ao = 0.96` at neck weld)
    const underBustAO =
      Math.exp(-Math.pow((yMm - 1188) / 15, 2)) *
      smoothstep(108, 20, ax) *
      smoothstep(20, 128, zMm) *
      0.11;
    const underGluteAO =
      Math.exp(-Math.pow((yMm - 864) / 18, 2)) *
      smoothstep(145, 24, ax) *
      smoothstep(-20, -82, zMm) *
      0.11;
    const armpitAO =
      Math.exp(-Math.pow((yMm - 1236) / 22, 2)) *
      Math.exp(-Math.pow((ax - 128) / 20, 2)) *
      0.08;
    const innerCrotchAO =
      Math.exp(-Math.pow((yMm - 844) / 24, 2)) *
      smoothstep(52, 8, ax) *
      0.10;
    const ao =
      isNeckWeld || isCollarBlend
        ? 0.96
        : clamp(0.96 + ny * 0.03 - underBustAO - underGluteAO - armpitAO - innerCrotchAO, 0.78, 1.0);

    // 3. DoG / Silhouette line preview colors
    const edgeRim = clamp01(1 - Math.abs(nz));
    const dogShade = clamp(0.95 * (1 - edgeRim * 0.24) * ao, 0.08, 0.96);
    dogArr.push(dogShade, dogShade * 0.98, dogShade * 0.96);

    // 4. Depth heatmap (Inferno)
    const inf = sampleInfernoLinear(clamp01((zMm + 105) / 285));
    depthArr.push(inf[0], inf[1], inf[2]);

    // 5. Anatomical Zone colors
    const zc = zonePalette[group] ?? skinBaseLin;
    zoneArr.push(zc[0] * ao, zc[1] * ao, zc[2] * ao);

    bodyTmp[0] = 0;
    bodyTmp[1] = 0;
    bodyTmp[2] = 0;
    bodyTmp[3] = 0;
    fingerTmp[0] = 0;
    fingerTmp[1] = 0;
    fingerTmp[2] = 0;
    fingerTmp[3] = 0;
    assignRig(xMm, yMm, zMm, group, bodyTmp, fingerTmp);

    bodyRigArr.push(bodyTmp[0], bodyTmp[1], bodyTmp[2], bodyTmp[3]);
    fingerRigArr.push(fingerTmp[0], fingerTmp[1], fingerTmp[2], fingerTmp[3]);
    faceMouthArr.push(0, 0, 0, 0);
    faceEyeArr.push(0, 0, 0, ao);

    return vIdx;
  };

  for (let t = 0; t < triCount; t++) {
    const tr = tris[t];
    indices[t * 3] = emitCorner(tr.a, t, tr.group);
    indices[t * 3 + 1] = emitCorner(tr.b, t, tr.group);
    indices[t * 3 + 2] = emitCorner(tr.c, t, tr.group);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionsArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalsArr, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(paintedArr, 3));
  geometry.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(bodyRigArr, 4));
  geometry.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(fingerRigArr, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(faceMouthArr, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(faceEyeArr, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    dogColors: new Float32Array(dogArr),
    depthColors: new Float32Array(depthArr),
    zoneColors: new Float32Array(zoneArr),
  };
}

function buildEmptyLayerGeometryMm(): CompiledBodyShell {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('aBodyRig', new THREE.Float32BufferAttribute([], 4));
  geometry.setAttribute('aFingerRig', new THREE.Float32BufferAttribute([], 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute([], 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute([], 4));
  return {
    geometry,
    dogColors: new Float32Array(0),
    depthColors: new Float32Array(0),
    zoneColors: new Float32Array(0),
  };
}

// ============================================================================
// 3. UNIVERSAL 80-BONE SKELETON & DUAL-POSE SKIN WEIGHTS
// ============================================================================
function buildUniversal80BoneSkeleton(layout: ProceduralV2BoneLayout) {
  const bones: THREE.Bone[] = [];
  const boneIndexByName: Record<string, number> = {};
  const worldPositions: THREE.Vector3[] = [];

  const addBone = (
    name: string,
    parentName: string | null,
    wx: number,
    wy: number,
    wz: number,
  ) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const worldPos = new THREE.Vector3(wx, wy, wz);
    const idx = bones.length;
    bones.push(bone);
    boneIndexByName[name] = idx;
    worldPositions.push(worldPos);

    if (parentName !== null) {
      const pIdx = boneIndexByName[parentName];
      bones[pIdx].add(bone);
      bone.position.copy(worldPos).sub(worldPositions[pIdx]);
    } else {
      bone.position.copy(worldPos);
    }
  };

  addBone('root', null, 0, 0, 0);
  addBone('hips', 'root', ...layout.hips);
  addBone('pelvisCenter', 'hips', ...layout.pelvisCenter);
  addBone('spine', 'hips', ...layout.spine);
  addBone('spine1', 'spine', ...layout.spine1);
  addBone('chest', 'spine1', ...layout.chest);
  addBone('neck', 'chest', ...layout.neck);
  addBone('head', 'neck', ...layout.head);
  addBone('jaw', 'head', ...layout.jaw);
  addBone('eye_L', 'head', ...layout.eyeL);
  addBone('eye_R', 'head', ...layout.eyeR);
  addBone('eyelidUp_L', 'head', ...layout.eyelidUpL);
  addBone('eyelidUp_R', 'head', ...layout.eyelidUpR);
  addBone('eyelidLo_L', 'head', ...layout.eyelidLoL);
  addBone('eyelidLo_R', 'head', ...layout.eyelidLoR);
  addBone('upperLip', 'head', ...layout.upperLip);
  addBone('lowerLip', 'jaw', ...layout.lowerLip);
  addBone('mouthCorner_L', 'head', ...layout.mouthCornerL);
  addBone('mouthCorner_R', 'head', ...layout.mouthCornerR);
  addBone('crown', 'head', ...layout.crown);
  addBone('hairBack_mid', 'head', ...layout.hairBackMid);
  addBone('hairBack_tip', 'hairBack_mid', ...layout.hairBackTip);

  for (const [sfx, clav, sh, el, wr, fingers] of [
    ['L', layout.clavicleL, layout.shoulderL, layout.elbowL, layout.wristL, layout.fingersL],
    ['R', layout.clavicleR, layout.shoulderR, layout.elbowR, layout.wristR, layout.fingersR],
  ] as const) {
    addBone(`clavicle_${sfx}`, 'chest', ...clav);
    addBone(`upperArm_${sfx}`, `clavicle_${sfx}`, ...sh);
    addBone(`forearm_${sfx}`, `upperArm_${sfx}`, ...el);
    addBone(`hand_${sfx}`, `forearm_${sfx}`, ...wr);
    for (const f of fingers) {
      addBone(`${f.name}1_${sfx}`, `hand_${sfx}`, ...f.mcp);
      addBone(`${f.name}2_${sfx}`, `${f.name}1_${sfx}`, ...f.pip);
      addBone(`${f.name}3_${sfx}`, `${f.name}2_${sfx}`, ...f.dip);
    }
  }

  for (const [sfx, th, shn, ft, hl, tb] of [
    ['L', layout.thighL, layout.shinL, layout.footL, layout.heelL, layout.toeBaseL],
    ['R', layout.thighR, layout.shinR, layout.footR, layout.heelR, layout.toeBaseR],
  ] as const) {
    addBone(`thigh_${sfx}`, 'hips', ...th);
    addBone(`shin_${sfx}`, `thigh_${sfx}`, ...shn);
    addBone(`foot_${sfx}`, `shin_${sfx}`, ...ft);
    addBone(`heel_${sfx}`, `foot_${sfx}`, ...hl);
    addBone(`toeBase_${sfx}`, `foot_${sfx}`, ...tb);
    for (let t = 1; t <= 5; t++) {
      const offsetX = (t - 3) * 0.012;
      addBone(`toe${t}_${sfx}`, `toeBase_${sfx}`, tb[0] + offsetX, 0.015, tb[2] + 0.025);
    }
  }

  bones[0].updateMatrixWorld(true);
  const restTransforms = bones.map((b) => ({
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
  }));

  return { bones, boneIndexByName, restTransforms };
}

function projectAlongSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy || 1;
  return clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
}

function computeSoraV13SkinWeightsMm(
  geomMm: THREE.BufferGeometry,
  layerId: SoraPintura3DLayerId,
  boneMap: Record<string, number>,
): { skinIndex: Uint16Array; skinWeight: Float32Array } {
  const pos = geomMm.getAttribute('position') as THREE.BufferAttribute;
  const aBodyRig = geomMm.getAttribute('aBodyRig') as THREE.BufferAttribute | undefined;
  const aFingerRig = geomMm.getAttribute('aFingerRig') as THREE.BufferAttribute | undefined;
  const aFaceMouthRig = geomMm.getAttribute('aFaceMouthRig') as THREE.BufferAttribute | undefined;
  const aFaceEyeRig = geomMm.getAttribute('aFaceEyeRig') as THREE.BufferAttribute | undefined;

  const vCount = pos.count;
  const skinIndex = new Uint16Array(vCount * 4);
  const skinWeight = new Float32Array(vCount * 4);
  if (vCount === 0) return { skinIndex, skinWeight };

  const b = (name: string) => boneMap[name] ?? 0;

  const shX = SORA_V13_METRICS_MM.shoulderJointMm[0] + 2;
  const shY = 1294;
  const elX = SORA_V13_METRICS_MM.elbowJointMm[0];
  const elY = SORA_V13_METRICS_MM.elbowJointMm[1];
  const wrX = SORA_V13_METRICS_MM.wristJointMm[0];
  const wrY = SORA_V13_METRICS_MM.wristJointMm[1];
  const pmX = SORA_V13_METRICS_MM.palmCenterMm[0];
  const pmY = SORA_V13_METRICS_MM.palmCenterMm[1];

  for (let i = 0; i < vCount; i++) {
    const xMm = pos.getX(i);
    const yMm = pos.getY(i);
    const zMm = pos.getZ(i);
    const sfx = xMm < 0 ? 'L' : 'R';

    const armSide = aBodyRig ? aBodyRig.getX(i) : 0;
    const armW = aBodyRig ? aBodyRig.getY(i) : 0;
    const legSide = aBodyRig ? aBodyRig.getZ(i) : 0;
    const upperLegW = aBodyRig ? aBodyRig.getW(i) : 0;

    const lowerLegW = aFingerRig ? aFingerRig.getX(i) : 0;
    const fingerId = aFingerRig ? aFingerRig.getY(i) : 0;
    const fingerCurlW = aFingerRig ? aFingerRig.getZ(i) : 0;
    const irisTrackW = aFingerRig ? aFingerRig.getW(i) : 0;

    const jawW = aFaceMouthRig ? aFaceMouthRig.getX(i) : 0;
    const upperLipW = aFaceMouthRig ? aFaceMouthRig.getY(i) : 0;
    const lowerLipW = aFaceMouthRig ? aFaceMouthRig.getZ(i) : 0;
    const mouthCornerSide = aFaceMouthRig ? aFaceMouthRig.getW(i) : 0;

    const mouthCavW = aFaceEyeRig ? aFaceEyeRig.getX(i) : 0;
    const upperLidW = aFaceEyeRig ? aFaceEyeRig.getY(i) : 0;
    const lowerLidW = aFaceEyeRig ? aFaceEyeRig.getZ(i) : 0;

    const slots: Array<{ bone: number; weight: number }> = [];
    const addW = (boneIdx: number, w: number) => {
      if (w <= 0.0005) return;
      for (const s of slots) {
        if (s.bone === boneIdx) {
          s.weight += w;
          return;
        }
      }
      slots.push({ bone: boneIdx, weight: w });
    };

    if (layerId === 'headFace') {
      if (irisTrackW > 0.01) {
        addW(b(`eye_${sfx}`), irisTrackW);
        addW(b('head'), Math.max(0, 1 - irisTrackW));
      } else if (upperLidW > 0.01) {
        addW(b(`eyelidUp_${sfx}`), upperLidW);
        addW(b('head'), Math.max(0, 1 - upperLidW));
      } else if (lowerLidW > 0.01) {
        addW(b(`eyelidLo_${sfx}`), lowerLidW);
        addW(b('head'), Math.max(0, 1 - lowerLidW));
      } else if (Math.abs(mouthCornerSide) > 0.01) {
        const cw = clamp01(Math.abs(mouthCornerSide));
        addW(b(`mouthCorner_${mouthCornerSide < 0 ? 'L' : 'R'}`), cw);
        addW(b('head'), Math.max(0, 1 - cw));
      } else if (lowerLipW > 0.01) {
        addW(b('lowerLip'), lowerLipW);
        addW(b('jaw'), Math.max(0, 1 - lowerLipW));
      } else if (upperLipW > 0.01) {
        addW(b('upperLip'), upperLipW);
        addW(b('head'), Math.max(0, 1 - upperLipW));
      } else if (jawW > 0.01 || mouthCavW > 0.01) {
        const jw = clamp01(Math.max(jawW, mouthCavW * 0.72));
        addW(b('jaw'), jw);
        addW(b('head'), Math.max(0, 1 - jw));
      } else {
        // Exact 1:1 skinning parity at `Y = SORA_V13_NECK_WELD_Y_MM = 1384.0 mm`
        const headT = smoothstep(SORA_V13_NECK_WELD_Y_MM + 2, 1440, yMm);
        const chestT =
          smoothstep(SORA_V13_NECK_WELD_Y_MM + 8, SORA_V13_NECK_WELD_Y_MM - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
      }
    } else if (Math.abs(armSide) > 0.5 && armW > 0.001) {
      const sideTag = armSide < 0 ? 'L' : 'R';
      if (fingerId >= 1 && fingerId <= 5 && fingerCurlW > 0.01) {
        const fname = FINGER_NAMES[Math.round(fingerId) - 1] ?? 'index';
        const t = clamp01(fingerCurlW);
        if (t < 0.34) {
          addW(b(`hand_${sideTag}`), 1 - t / 0.34);
          addW(b(`${fname}1_${sideTag}`), t / 0.34);
        } else if (t < 0.68) {
          const u = (t - 0.34) / 0.34;
          addW(b(`${fname}1_${sideTag}`), 1 - u);
          addW(b(`${fname}2_${sideTag}`), u);
        } else {
          const u = (t - 0.68) / 0.32;
          addW(b(`${fname}2_${sideTag}`), 1 - u);
          addW(b(`${fname}3_${sideTag}`), u);
        }
      } else {
        const ax = Math.abs(xMm);
        const sUpper = projectAlongSegment2D(ax, yMm, shX, shY, elX, elY);
        const sFore = projectAlongSegment2D(ax, yMm, elX, elY, wrX, wrY);
        const sPalm = projectAlongSegment2D(ax, yMm, wrX, wrY, pmX, pmY);

        if (sUpper < 0.44) {
          const u = smoothstep(-0.22, 0.44, sUpper) * armW;
          addW(b('chest'), 1 - u);
          addW(b(`upperArm_${sideTag}`), u);
        } else if (sUpper < 0.84) {
          addW(b(`upperArm_${sideTag}`), armW);
          addW(b('chest'), 1 - armW);
        } else if (sFore < 0.18) {
          const u = smoothstep(0.84, 1.0, sUpper) * 0.5 + smoothstep(0.0, 0.18, sFore) * 0.5;
          addW(b(`upperArm_${sideTag}`), 1 - u);
          addW(b(`forearm_${sideTag}`), u);
        } else if (sFore < 0.86) {
          addW(b(`forearm_${sideTag}`), 1.0);
        } else {
          const u = smoothstep(0.86, 1.0, sFore) * 0.5 + smoothstep(0.0, 0.32, sPalm) * 0.5;
          addW(b(`forearm_${sideTag}`), 1 - clamp01(u));
          addW(b(`hand_${sideTag}`), clamp01(u));
        }
      }
    } else if (Math.abs(legSide) > 0.5 && upperLegW > 0.001) {
      const sideTag = legSide < 0 ? 'L' : 'R';
      if (yMm < 60 && zMm > 78) {
        const toeT = smoothstep(55, 22, yMm) * smoothstep(78, 128, zMm);
        addW(b(`foot_${sideTag}`), 1 - toeT);
        addW(b(`toeBase_${sideTag}`), toeT);
      } else if (lowerLegW > 0.01) {
        const ankleT = smoothstep(125, 76, yMm);
        const shinW = lowerLegW * (1 - ankleT);
        const footW = lowerLegW * ankleT;
        const thighW = Math.max(0, upperLegW - lowerLegW);
        const hipsW = Math.max(0, 1 - upperLegW);
        addW(b('hips'), hipsW);
        addW(b(`thigh_${sideTag}`), thighW);
        addW(b(`shin_${sideTag}`), shinW);
        addW(b(`foot_${sideTag}`), footW);
      } else {
        addW(b(`thigh_${sideTag}`), upperLegW);
        addW(b('hips'), Math.max(0, 1 - upperLegW));
      }
    } else {
      if (yMm >= SORA_V13_NECK_WELD_Y_MM - 2) {
        // Exact 1:1 skinning parity with `headFace` at `Y = 1384.0 mm`
        const headT = smoothstep(SORA_V13_NECK_WELD_Y_MM + 2, 1440, yMm);
        const chestT =
          smoothstep(SORA_V13_NECK_WELD_Y_MM + 8, SORA_V13_NECK_WELD_Y_MM - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
      } else if (yMm >= 1265) {
        const t = smoothstep(1285, SORA_V13_NECK_WELD_Y_MM, yMm);
        const neckW = t * 0.86;
        addW(b('neck'), neckW);
        addW(b('chest'), 1 - neckW);
      } else if (yMm >= 1148) {
        const t = smoothstep(1148, 1265, yMm);
        addW(b('chest'), t);
        addW(b('spine1'), 1 - t);
      } else if (yMm >= 1038) {
        const t = smoothstep(1038, 1148, yMm);
        addW(b('spine1'), t);
        addW(b('spine'), 1 - t);
      } else if (yMm >= 912) {
        const t = smoothstep(912, 1038, yMm);
        addW(b('spine'), t);
        addW(b('hips'), 1 - t);
      } else {
        addW(b('hips'), 1.0);
      }
    }

    slots.sort((a, c) => c.weight - a.weight);
    while (slots.length < 4) slots.push({ bone: 0, weight: 0 });
    const sum = slots[0].weight + slots[1].weight + slots[2].weight + slots[3].weight || 1;
    const i4 = i * 4;
    skinIndex[i4] = slots[0].bone;
    skinIndex[i4 + 1] = slots[1].bone;
    skinIndex[i4 + 2] = slots[2].bone;
    skinIndex[i4 + 3] = slots[3].bone;
    skinWeight[i4] = slots[0].weight / sum;
    skinWeight[i4 + 1] = slots[1].weight / sum;
    skinWeight[i4 + 2] = slots[2].weight / sum;
    skinWeight[i4 + 3] = slots[3].weight / sum;
  }

  return { skinIndex, skinWeight };
}

function buildEmptyInkLines(): SoraPintura3DInkLines {
  const restPositions = new Float32Array(0);
  const livePositions = new Float32Array(0);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(livePositions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const lineSegments = new THREE.LineSegments(geom, material);
  lineSegments.name = 'SoraPintura3DV13_EmptyInk';
  lineSegments.visible = false;
  lineSegments.frustumCulled = false;
  return {
    lineSegments,
    material,
    restPositions,
    livePositions,
    skinIndices: new Uint16Array(0),
    skinWeights: new Float32Array(0),
    segmentCount: 0,
  };
}

// ============================================================================
// 4. CEL-PAINTERLY ANIME SHADER (CRISP VOLUMES, NO RUBBERY PBR PLASTIC)
// ============================================================================
interface SoraV13ShaderUniforms {
  uKeyLightDir: { value: THREE.Vector3 };
  uShadowStrength: { value: number };
  uCelMode: { value: number };
}

function createSoraV13CelPainterlyMaterial(
  layerId: SoraPintura3DLayerId,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.10,
    side: THREE.FrontSide,
  });

  const customUniforms: SoraV13ShaderUniforms = {
    uKeyLightDir: { value: new THREE.Vector3(-0.48, 0.52, 0.71).normalize() },
    uShadowStrength: { value: 1.0 },
    uCelMode: { value: 1.0 },
  };
  mat.userData.v13Uniforms = customUniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKeyLightDir = customUniforms.uKeyLightDir;
    shader.uniforms.uShadowStrength = customUniforms.uShadowStrength;
    shader.uniforms.uCelMode = customUniforms.uCelMode;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aVertexAO;
        varying float vVertexAO;
        varying vec3 vWorldNormalV13;
        varying vec3 vWorldPosV13;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.68, 1.0);`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosV13 = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalV13 = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uKeyLightDir;
        uniform float uShadowStrength;
        uniform float uCelMode;
        varying float vVertexAO;
        varying vec3 vWorldNormalV13;
        varying vec3 vWorldPosV13;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uCelMode > 0.5) {
          vec3 Nw = normalize(vWorldNormalV13);
          vec3 Lw = normalize(uKeyLightDir);
          vec3 Vw = normalize(cameraPosition - vWorldPosV13);
          float ndotl = dot(Nw, Lw);
          float aoTerm = mix(1.0, vVertexAO, 0.62);

          float celLit = smoothstep(-0.14, 0.18, ndotl + (aoTerm - 0.88) * 0.52);
          float terminator = smoothstep(-0.14, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.22, ndotl));

          vec3 purePaint = diffuseColor.rgb;
          vec3 skinShadowTint = vec3(0.81, 0.67, 0.66);
          float shadowDepth = clamp(uShadowStrength * 0.34, 0.10, 0.52);

          vec3 celShadowCol = purePaint * mix(vec3(1.0), skinShadowTint, shadowDepth * 1.62);
          vec3 celCol = mix(celShadowCol, purePaint * 1.01, celLit);

          vec3 warmTermCol = purePaint * vec3(1.05, 0.84, 0.74);
          celCol = mix(celCol, warmTermCol, terminator * 0.18);

          float rim = 1.0 - max(0.0, dot(Nw, Vw));
          float rimStep = smoothstep(0.74, 0.90, rim) * smoothstep(-0.35, 0.25, Nw.y);
          celCol += purePaint * rimStep * 0.08;

          gl_FragColor = vec4(celCol * mix(1.0, vVertexAO, 0.36), diffuseColor.a);
        } else {
          gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.70);
        }`,
      );
  };

  mat.customProgramCacheKey = () => `sora_pintura3d_v13_painted_cel_${layerId}`;
  return mat;
}

const V13_LAYER_IDS: readonly SoraPintura3DLayerId[] = [
  'headFace',
  'bodySkin',
  'topOutfit',
  'skirtOutfit',
  'hair',
];

export function syncSoraPintura3DV13Lighting(
  char: SoraPintura3DCharacter,
  lighting: UnifiedLightingState,
  mode: SoraPintura3DColorMode,
): void {
  const azRad = (lighting.lightAngleDeg * Math.PI) / 180;
  const elevRad = (26 * Math.PI) / 180;
  const lx = Math.sin(azRad) * Math.cos(elevRad);
  const ly = Math.sin(elevRad);
  const lz = Math.cos(azRad) * Math.cos(elevRad);

  const celActive = mode === 'pintado' ? 1.0 : 0.0;

  for (let i = 0; i < V13_LAYER_IDS.length; i++) {
    const u = char.layers[V13_LAYER_IDS[i]].material.userData.v13Uniforms as
      | SoraV13ShaderUniforms
      | undefined;
    if (!u) continue;
    u.uKeyLightDir.value.set(lx, ly, lz).normalize();
    u.uShadowStrength.value = lighting.shadowStrength;
    u.uCelMode.value = celActive;
  }
}

export function applySoraPintura3DV13VisualMode(
  char: SoraPintura3DCharacter,
  mode: SoraPintura3DColorMode,
  _showHair: boolean,
  _showOutfit: boolean,
  showWireframe: boolean,
  _showDoGInk3D: boolean,
): void {
  // Sora v1.3 intentionally omits hair and outfit (`vertexCount === 0`)
  char.layers.hair.mesh.visible = false;
  char.layers.topOutfit.mesh.visible = false;
  char.layers.skirtOutfit.mesh.visible = false;
  char.inkLines.lineSegments.visible = false;

  const activeIds: SoraPintura3DLayerId[] = ['headFace', 'bodySkin'];
  for (const id of activeIds) {
    const entry = char.layers[id];
    const mat = entry.material;
    mat.wireframe = showWireframe;
    const u = mat.userData.v13Uniforms as SoraV13ShaderUniforms | undefined;
    if (u) {
      u.uCelMode.value = mode === 'pintado' ? 1.0 : 0.0;
    }

    if (mode === 'normal') {
      const norm = entry.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const col = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const arr = col.array as Float32Array;
      for (let i = 0; i < norm.count; i++) {
        const i3 = i * 3;
        arr[i3] = norm.getX(i) * 0.5 + 0.5;
        arr[i3 + 1] = norm.getY(i) * 0.5 + 0.5;
        arr[i3 + 2] = norm.getZ(i) * 0.5 + 0.5;
      }
      col.needsUpdate = true;
      mat.emissive.setRGB(0.10, 0.10, 0.10);
      mat.emissiveIntensity = 0.28;
    } else {
      const colKey = mode === 'dog' ? 'dog' : mode === 'depth' ? 'depth' : mode;
      const col = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      (col.array as Float32Array).set(entry.colorSets[colKey]);
      col.needsUpdate = true;
      if (mode === 'depth') {
        mat.emissive.setRGB(0.16, 0.12, 0.14);
        mat.emissiveIntensity = 0.24;
      } else {
        mat.emissive.setRGB(0, 0, 0);
        mat.emissiveIntensity = 0;
      }
    }
  }
}

export function stepSoraPintura3DV13Rig(
  char: SoraPintura3DCharacter,
  rig: UnifiedRigState,
  timeSec: number,
  smooth: SoraPintura3DRigSmoothState,
  dt: number,
): void {
  stepSoraPintura3DRig(char, rig, timeSec, smooth, dt);
}

// ============================================================================
// 5. MASTER ASSEMBLER — SORA V1.3 (DUAL-POSE FACET CAGE, BALD & NO OUTFIT)
// ============================================================================
export interface SoraV13BuildAuditInfo {
  headNonManifold: number;
  headOpenEdges: number;
  neckWeldMaxGapMm: number;
}

export function buildSoraPintura3DV13Character(
  auditOut?: SoraV13BuildAuditInfo,
): SoraPintura3DCharacter {
  const boneLayout = buildSoraV13BoneLayout();
  const { bones, boneIndexByName, restTransforms } = buildUniversal80BoneSkeleton(boneLayout);
  const skeleton = new THREE.Skeleton(bones);

  const zoneHead = hexLin('#fb7185');

  // ── LAYER 1: DUAL-POSE HEAD & FACE FACET CAGE ──
  const headRes = buildSoraV13HeadAndFaceCage();
  const headGeomMm = headRes.geometry;
  const hPos = headGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const hCol = headGeomMm.getAttribute('color') as THREE.BufferAttribute;
  const hEye = headGeomMm.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;
  const hCount = hPos.count;

  const headDog = new Float32Array(hCount * 3);
  const headDepth = new Float32Array(hCount * 3);
  const headZone = new Float32Array(hCount * 3);

  for (let i = 0; i < hCount; i++) {
    const zMm = hPos.getZ(i);
    const i3 = i * 3;
    const r = hCol.getX(i);
    const g = hCol.getY(i);
    const b = hCol.getZ(i);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const ink = lum < 0.14 ? 0.08 : 0.94;
    headDog[i3] = ink;
    headDog[i3 + 1] = ink * 0.98;
    headDog[i3 + 2] = ink * 0.96;

    const inf = sampleInfernoLinear(clamp01((zMm + 95) / 255));
    headDepth[i3] = inf[0];
    headDepth[i3 + 1] = inf[1];
    headDepth[i3 + 2] = inf[2];

    const ao = hEye ? clamp(hEye.getW(i), 0.72, 1.0) : 0.96;
    headZone[i3] = zoneHead[0] * ao;
    headZone[i3 + 1] = zoneHead[1] * ao;
    headZone[i3 + 2] = zoneHead[2] * ao;
  }

  // ── LAYER 2: DUAL-POSE BODY SKIN FACET CAGE (`bodySkin`) ──
  const bodyTris = buildSoraV13BodyCage();
  const bodyBuilt = compileSoraV13BodyTrisToGeometry(bodyTris, boneLayout);

  // Measure neck weld boundary coincidence at `Y = 1384.0 mm`
  if (auditOut) {
    const bPos = bodyBuilt.geometry.getAttribute('position') as THREE.BufferAttribute;
    const bodyCollarPts: Vec3[] = [];
    for (let i = 0; i < bPos.count; i++) {
      if (Math.abs(bPos.getY(i) - SORA_V13_NECK_WELD_Y_MM) < 0.35) {
        bodyCollarPts.push([bPos.getX(i), bPos.getY(i), bPos.getZ(i)]);
      }
    }
    let maxGap = 0;
    for (let i = 0; i < hCount; i++) {
      if (Math.abs(hPos.getY(i) - SORA_V13_NECK_WELD_Y_MM) < 0.35) {
        const hx = hPos.getX(i);
        const hy = hPos.getY(i);
        const hz = hPos.getZ(i);
        let best = 1e9;
        for (let j = 0; j < bodyCollarPts.length; j++) {
          const bp = bodyCollarPts[j];
          const d = Math.hypot(hx - bp[0], hy - bp[1], hz - bp[2]);
          if (d < best) best = d;
        }
        if (best > maxGap) maxGap = best;
      }
    }
    auditOut.headNonManifold = headRes.nonManifoldEdges;
    auditOut.headOpenEdges = headRes.openEdges;
    auditOut.neckWeldMaxGapMm = maxGap;
  }

  // ── LAYERS 3, 4, 5: CLEAN EMPTY LAYERS (NO OUTFIT, NO HAIR) ──
  const rawShells: Record<SoraPintura3DLayerId, CompiledBodyShell> = {
    headFace: {
      geometry: headGeomMm,
      dogColors: headDog,
      depthColors: headDepth,
      zoneColors: headZone,
    },
    bodySkin: bodyBuilt,
    topOutfit: buildEmptyLayerGeometryMm(),
    skirtOutfit: buildEmptyLayerGeometryMm(),
    hair: buildEmptyLayerGeometryMm(),
  };

  const layerIds: SoraPintura3DLayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'hair',
  ];

  const rawSkins = {} as Record<
    SoraPintura3DLayerId,
    { skinIndex: Uint16Array; skinWeight: Float32Array }
  >;

  for (const id of layerIds) {
    rawSkins[id] = computeSoraV13SkinWeightsMm(rawShells[id].geometry, id, boneIndexByName);
  }

  const inkLines = buildEmptyInkLines();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraPintura3DV13_Root';
  rootGroup.add(bones[0]);

  const layers = {} as Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of layerIds) {
    const shell = rawShells[id];
    const srcGeom = shell.geometry;
    const pos = srcGeom.getAttribute('position') as THREE.BufferAttribute;
    const norm = srcGeom.getAttribute('normal') as THREE.BufferAttribute;
    const col = srcGeom.getAttribute('color') as THREE.BufferAttribute;
    const eyeAttr = srcGeom.getAttribute('aFaceEyeRig') as THREE.BufferAttribute | undefined;
    const skin = rawSkins[id];

    const vCount = pos.count;
    const scaledPos = new Float32Array(vCount * 3);
    const paintedCols = new Float32Array(col.array as Float32Array);
    const clayCols = new Float32Array(vCount * 3);
    const aoArr = new Float32Array(vCount);

    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      scaledPos[i3] = pos.getX(i) * WORLD_SCALE;
      scaledPos[i3 + 1] = pos.getY(i) * WORLD_SCALE;
      scaledPos[i3 + 2] = pos.getZ(i) * WORLD_SCALE;
      const ao = clamp((eyeAttr ? eyeAttr.getW(i) : 0.95) || 0.95, 0.65, 1.0);
      aoArr[i] = ao;
      clayCols[i3] = 0.75 * ao;
      clayCols[i3 + 1] = 0.67 * ao;
      clayCols[i3 + 2] = 0.61 * ao;
    }

    const skinnedGeom = new THREE.BufferGeometry();
    skinnedGeom.setAttribute('position', new THREE.Float32BufferAttribute(scaledPos, 3));
    skinnedGeom.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(new Float32Array(norm.array as Float32Array), 3),
    );
    skinnedGeom.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(new Float32Array(paintedCols), 3),
    );
    skinnedGeom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(aoArr, 1));
    skinnedGeom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin.skinIndex, 4));
    skinnedGeom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skin.skinWeight, 4));
    const srcIndex = srcGeom.getIndex();
    if (srcIndex) skinnedGeom.setIndex(srcIndex.clone());
    if (vCount > 0) {
      skinnedGeom.computeBoundingBox();
      skinnedGeom.computeBoundingSphere();
    }

    const material = createSoraV13CelPainterlyMaterial(id);
    const triCount = vCount === 0 ? 0 : srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(skinnedGeom, material);
    mesh.name = `SoraPintura3DV13_${id}`;
    mesh.castShadow = vCount > 0;
    mesh.receiveShadow = vCount > 0;
    mesh.visible = vCount > 0;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    rootGroup.add(mesh);

    totalVertices += vCount;
    totalTriangles += triCount;

    layers[id] = {
      id,
      mesh,
      material,
      colorSets: {
        pintado: paintedCols,
        argila: clayCols,
        zonas: shell.zoneColors,
        dog: shell.dogColors,
        depth: shell.depthColors,
      },
      vertexCount: vCount,
      triangleCount: Math.round(triCount),
    };

    srcGeom.dispose();
  }

  rootGroup.add(inkLines.lineSegments);

  const dispose = () => {
    for (const id of layerIds) {
      layers[id].mesh.geometry.dispose();
      layers[id].material.dispose();
    }
    inkLines.lineSegments.geometry.dispose();
    inkLines.material.dispose();
  };

  return {
    rootGroup,
    skeleton,
    bones,
    boneIndexByName,
    restTransforms,
    layers,
    inkLines,
    stats: {
      boneCount: bones.length,
      totalVertices,
      totalTriangles: Math.round(totalTriangles),
      inkSegments: 0,
    },
    dispose,
  };
}
