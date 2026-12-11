import * as THREE from 'three';
import soraDatasheetUrl from '../assets/images/sora_datasheet_3views_1797003051879.jpg';
import { captureReferenceImage } from '../playground/imageCapture';
import type { ReferenceCaptureResult } from '../playground/types';
import {
  buildDatasheetCurved3DLayers,
  type ProceduralV2BoneLayout,
  type ProceduralV2LayerId,
  type ProceduralV2PencilStroke,
} from './proceduralV2DatasheetBuilder';

export const PROCEDURAL_V2_DATASHEET_URL = soraDatasheetUrl;
export const PROCEDURAL_V2_ELIANA_URL =
  '/assets/aistudio/princela_eliana_3d_teste_a7744d0b.webp';

export type ProceduralV2ViewMode = 'painted' | 'dogPencil' | 'depth3d' | 'clay';

export interface ProceduralV2RigControls {
  action: 'refPose' | 'walk' | 'lowerArms';
  smile: boolean;
  talk: boolean;
  blink: boolean;
}

export const DEFAULT_PROCEDURAL_V2_RIG: ProceduralV2RigControls = {
  action: 'refPose',
  smile: false,
  talk: false,
  blink: false,
};

export interface ProceduralV2LayerBuffers {
  id: ProceduralV2LayerId;
  mesh: THREE.SkinnedMesh;
  colorSets: Record<ProceduralV2ViewMode, Float32Array>;
  vertexCount: number;
  triangleCount: number;
}

export interface ProceduralV2PencilSystem {
  lineSegments: THREE.LineSegments;
  material: THREE.LineBasicMaterial;
  restPositions: Float32Array;
  livePositions: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  colorsPainted: Float32Array;
  colorsDog: Float32Array;
  segmentCount: number;
  landmarkSegments: number;
  capturedDogSegments: number;
}

export interface ProceduralV2Character {
  rootGroup: THREE.Group;
  skeleton: THREE.Skeleton;
  skeletonHelper: THREE.SkeletonHelper;
  bones: THREE.Bone[];
  boneIndexByName: Record<string, number>;
  restTransforms: Array<{
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
  }>;
  armsRaisedVPose: boolean;
  isDatasheetMode: boolean;
  layers: Record<ProceduralV2LayerId, ProceduralV2LayerBuffers>;
  materials: THREE.MeshStandardMaterial[];
  pencil: ProceduralV2PencilSystem;
  capture: ReferenceCaptureResult;
  stats: {
    boneCount: number;
    totalVertices: number;
    totalTriangles: number;
    pencilSegments: number;
    landmarkSegments: number;
    capturedDogSegments: number;
    openBoundaryEdges: Record<ProceduralV2LayerId, number>;
    depthDisplacedVertices: number;
  };
  dispose: () => void;
}

/** 1 Eliana unit = 1 mm -> 0.001 m (standing height ~1.75 m) */
const WORLD_SCALE = 0.001;

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _mTmp = new THREE.Matrix4();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

function sampleFieldBilinear(
  field: Float32Array | undefined,
  w: number,
  h: number,
  u: number,
  v: number,
): number {
  if (!field || w < 2 || h < 2) return 0;
  const fx = clamp(u, 0, 1) * (w - 1);
  const fy = clamp(v, 0, 1) * (h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const v00 = field[y0 * w + x0] ?? 0;
  const v10 = field[y0 * w + x1] ?? 0;
  const v01 = field[y1 * w + x0] ?? 0;
  const v11 = field[y1 * w + x1] ?? 0;
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

function sampleInfernoLinear(t: number): [number, number, number] {
  const v = clamp01(t);
  const stops: Array<[number, number, number]> = [
    [10, 7, 26],
    [76, 15, 110],
    [156, 40, 102],
    [221, 81, 58],
    [251, 154, 16],
    [252, 250, 164],
  ];
  const f = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const frac = f - i;
  const a = stops[i];
  const b = stops[i + 1];
  const toLin = (s255: number) => {
    const s = s255 / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [
    toLin(lerp(a[0], b[0], frac)),
    toLin(lerp(a[1], b[1], frac)),
    toLin(lerp(a[2], b[2], frac)),
  ];
}

// ============================================================================
// 1. ESQUELETO DE 80 OSSOS PRONTO PARA RIG PROCEDURAL (LANDMARKS CAPTURADOS)
// ============================================================================
function buildProcedural80BoneRig(layout: ProceduralV2BoneLayout): {
  bones: THREE.Bone[];
  boneIndexByName: Record<string, number>;
  restTransforms: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion }>;
} {
  const bones: THREE.Bone[] = [];
  const boneIndexByName: Record<string, number> = {};
  const worldPositions: THREE.Vector3[] = [];

  const addBone = (
    name: string,
    parentName: string | null,
    wx: number,
    wy: number,
    wz: number,
  ): number => {
    const bone = new THREE.Bone();
    bone.name = name;
    const worldPos = new THREE.Vector3(wx, wy, wz);
    const idx = bones.length;
    bones.push(bone);
    boneIndexByName[name] = idx;
    worldPositions.push(worldPos);

    if (parentName !== null) {
      const pIdx = boneIndexByName[parentName];
      const pBone = bones[pIdx];
      const pWorld = worldPositions[pIdx];
      pBone.add(bone);
      bone.position.copy(worldPos).sub(pWorld);
    } else {
      bone.position.copy(worldPos);
    }
    return idx;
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
      const offsetX = (t - 3) * 0.011;
      addBone(`toe${t}_${sfx}`, `toeBase_${sfx}`, tb[0] + offsetX, 0.022, tb[2] + 0.026);
    }
  }

  bones[0].updateMatrixWorld(true);
  const restTransforms = bones.map((b) => ({
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
  }));

  return { bones, boneIndexByName, restTransforms };
}

interface SkinWeightsResult {
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
}

const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

interface SkinHeightCfg {
  neckY: number;
  chestY: number;
  spine1Y: number;
  spineY: number;
  hipsY: number;
  crownY: number;
  crotchY: number;
  kneeY: number;
  ankleY: number;
  armShoulderX: number;
  armElbowX: number;
  armWristX: number;
  isShortHair: boolean;
}

function skinCfgFromBoneLayout(l: ProceduralV2BoneLayout): SkinHeightCfg {
  const shX = (Math.abs(l.shoulderL[0]) + Math.abs(l.shoulderR[0])) * 500;
  const elX = (Math.abs(l.elbowL[0]) + Math.abs(l.elbowR[0])) * 500;
  const wrX = (Math.abs(l.wristL[0]) + Math.abs(l.wristR[0])) * 500;
  return {
    neckY: l.neck[1] * 1000,
    chestY: l.chest[1] * 1000,
    spine1Y: l.spine1[1] * 1000,
    spineY: l.spine[1] * 1000,
    hipsY: l.hips[1] * 1000,
    crownY: (l.crown[1] - 0.025) * 1000,
    crotchY: (l.hips[1] - 0.04) * 1000,
    kneeY: ((l.shinL[1] + l.shinR[1]) * 0.5) * 1000,
    ankleY: ((l.footL[1] + l.footR[1]) * 0.5) * 1000,
    armShoulderX: Math.max(105, shX * 1.15),
    armElbowX: Math.max(185, elX),
    armWristX: Math.max(270, wrX),
    isShortHair: l.hairBackTip[1] * 1000 > l.spine1[1] * 1000,
  };
}

function computeVertexSkinInfluence(
  xEliana: number,
  yEliana: number,
  zEliana: number,
  layerId: ProceduralV2LayerId,
  armSide: number,
  armWeight: number,
  legSide: number,
  upperLegWeight: number,
  lowerLegWeight: number,
  fingerId: number,
  fingerCurlWeight: number,
  irisTrackWeight: number,
  jawWeight: number,
  upperLipWeight: number,
  lowerLipWeight: number,
  mouthCornerSide: number,
  mouthCavityDepth: number,
  upperEyelidWeight: number,
  lowerEyelidWeight: number,
  boneMap: Record<string, number>,
  cfg: SkinHeightCfg,
): { idx: [number, number, number, number]; w: [number, number, number, number] } {
  const b = (name: string): number => boneMap[name] ?? 0;
  const sfx = xEliana < 0 ? 'L' : 'R';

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

  // 1. Facial micro-rigging (true 3D iris, eyelids, jaw, lips, smile corners)
  if (layerId === 'headFace') {
    if (irisTrackWeight > 0.01) {
      addW(b(`eye_${sfx}`), irisTrackWeight);
      addW(b('head'), Math.max(0, 1 - irisTrackWeight));
    } else if (upperEyelidWeight > 0.01) {
      addW(b(`eyelidUp_${sfx}`), upperEyelidWeight);
      addW(b('head'), Math.max(0, 1 - upperEyelidWeight));
    } else if (lowerEyelidWeight > 0.01) {
      addW(b(`eyelidLo_${sfx}`), lowerEyelidWeight);
      addW(b('head'), Math.max(0, 1 - lowerEyelidWeight));
    } else if (Math.abs(mouthCornerSide) > 0.01) {
      const cw = clamp01(Math.abs(mouthCornerSide));
      const mcSfx = mouthCornerSide < 0 ? 'L' : 'R';
      addW(b(`mouthCorner_${mcSfx}`), cw);
      addW(b('head'), Math.max(0, 1 - cw));
    } else if (lowerLipWeight > 0.01) {
      addW(b('lowerLip'), lowerLipWeight);
      addW(b('jaw'), Math.max(0, 1 - lowerLipWeight));
    } else if (upperLipWeight > 0.01) {
      addW(b('upperLip'), upperLipWeight);
      addW(b('head'), Math.max(0, 1 - upperLipWeight));
    } else if (jawWeight > 0.01 || mouthCavityDepth > 0.01) {
      const jw = clamp01(Math.max(jawWeight, mouthCavityDepth * 0.72));
      addW(b('jaw'), jw);
      addW(b('head'), Math.max(0, 1 - jw));
    } else {
      const headT = smoothstep(cfg.neckY - 3, cfg.neckY + 45, yEliana);
      addW(b('head'), headT);
      addW(b('neck'), 1 - headT);
    }
  } else if (layerId === 'hair') {
    if (cfg.isShortHair) {
      // Short bob hair hugs skull/head with soft nape blend at bottom tips
      const tipBlend = 1 - smoothstep(cfg.neckY - 55, cfg.neckY + 25, yEliana);
      addW(b('head'), 1 - tipBlend * 0.35);
      addW(b('hairBack_mid'), tipBlend * 0.35);
    } else {
      const isCrown = yEliana > cfg.crownY && Math.abs(xEliana) < 82 && zEliana > 6;
      if (isCrown) {
        addW(b('crown'), 1.0);
      } else if (yEliana >= cfg.neckY + 20) {
        addW(b('head'), 1.0);
      } else if (zEliana > 10) {
        const headW = smoothstep(1150, 1340, yEliana);
        addW(b('head'), headW * 0.65);
        addW(b('chest'), 1 - headW * 0.65);
      } else {
        const headW = smoothstep(1160, 1335, yEliana);
        const tipW = smoothstep(1060, 740, yEliana) * (1 - headW);
        const midW = Math.max(0, 1 - headW - tipW);
        addW(b('head'), headW);
        addW(b('hairBack_mid'), midW);
        addW(b('hairBack_tip'), tipW);
      }
    }
  } else if (
    layerId !== 'skirtOutfit' &&
    layerId !== 'boots' &&
    Math.abs(armSide) > 0.5 &&
    armWeight > 0.001
  ) {
    // Arms & 10 fingers
    const sideSfx = armSide < 0 ? 'L' : 'R';
    if (fingerId >= 1 && fingerId <= 5 && fingerCurlWeight > 0.01) {
      const fname = FINGER_NAMES[Math.round(fingerId) - 1] ?? 'index';
      const t = clamp01(fingerCurlWeight);
      if (t < 0.35) {
        addW(b(`hand_${sideSfx}`), 1 - t / 0.35);
        addW(b(`${fname}1_${sideSfx}`), t / 0.35);
      } else if (t < 0.7) {
        const u = (t - 0.35) / 0.35;
        addW(b(`${fname}1_${sideSfx}`), 1 - u);
        addW(b(`${fname}2_${sideSfx}`), u);
      } else {
        const u = (t - 0.7) / 0.3;
        addW(b(`${fname}2_${sideSfx}`), 1 - u);
        addW(b(`${fname}3_${sideSfx}`), u);
      }
    } else {
      const ax = Math.abs(xEliana);
      if (ax < cfg.armShoulderX) {
        const u = smoothstep(cfg.armShoulderX * 0.56, cfg.armShoulderX, ax);
        addW(b('chest'), 1 - u * armWeight);
        addW(b(`upperArm_${sideSfx}`), u * armWeight);
      } else if (ax < cfg.armElbowX) {
        const u = smoothstep(cfg.armElbowX - 55, cfg.armElbowX + 20, ax);
        addW(b(`upperArm_${sideSfx}`), 1 - u);
        addW(b(`forearm_${sideSfx}`), u);
      } else if (ax < cfg.armWristX) {
        const u = smoothstep(cfg.armWristX - 35, cfg.armWristX + 8, ax);
        addW(b(`forearm_${sideSfx}`), 1 - u);
        addW(b(`hand_${sideSfx}`), u);
      } else {
        addW(b(`hand_${sideSfx}`), 1.0);
      }
    }
  } else if (Math.abs(legSide) > 0.5 && upperLegWeight > 0.001) {
    // Legs, knees, ankles & shoes
    const sideSfx = legSide < 0 ? 'L' : 'R';
    if (yEliana < cfg.ankleY - 30) {
      const toeT = smoothstep(cfg.ankleY - 45, 22, yEliana) * smoothstep(10, 52, zEliana);
      addW(b(`foot_${sideSfx}`), 1 - toeT);
      addW(b(`toeBase_${sideSfx}`), toeT);
    } else if (lowerLegWeight > 0.01) {
      const ankleT = smoothstep(cfg.ankleY + 45, cfg.ankleY - 10, yEliana);
      const shinW = lowerLegWeight * (1 - ankleT);
      const footW = lowerLegWeight * ankleT;
      const thighW = Math.max(0, upperLegWeight - lowerLegWeight);
      const hipsW = Math.max(0, 1 - upperLegWeight);
      addW(b('hips'), hipsW);
      addW(b(`thigh_${sideSfx}`), thighW);
      addW(b(`shin_${sideSfx}`), shinW);
      addW(b(`foot_${sideSfx}`), footW);
    } else {
      addW(b(`thigh_${sideSfx}`), upperLegWeight);
      addW(b('hips'), Math.max(0, 1 - upperLegWeight));
    }
  } else {
    // Central spine / torso / neck / head crown
    if (yEliana >= cfg.neckY) {
      const headT = smoothstep(cfg.neckY - 3, cfg.neckY + 45, yEliana);
      addW(b('head'), headT);
      addW(b('neck'), 1 - headT);
    } else if (yEliana >= cfg.chestY) {
      const neckT = smoothstep(cfg.chestY + 25, cfg.neckY + 10, yEliana);
      addW(b('neck'), neckT);
      addW(b('chest'), 1 - neckT);
    } else if (yEliana >= cfg.spine1Y) {
      const t = smoothstep(cfg.spine1Y, cfg.chestY, yEliana);
      addW(b('chest'), t);
      addW(b('spine1'), 1 - t);
    } else if (yEliana >= cfg.spineY) {
      const t = smoothstep(cfg.spineY, cfg.spine1Y, yEliana);
      addW(b('spine1'), t);
      addW(b('spine'), 1 - t);
    } else if (yEliana >= cfg.hipsY) {
      const t = smoothstep(cfg.hipsY, cfg.spineY, yEliana);
      addW(b('spine'), t);
      addW(b('hips'), 1 - t);
    } else {
      addW(b('hips'), 1.0);
    }
  }

  slots.sort((a, b2) => b2.weight - a.weight);
  const top4 = slots.slice(0, 4);
  while (top4.length < 4) top4.push({ bone: 0, weight: 0 });
  const sum =
    top4[0].weight + top4[1].weight + top4[2].weight + top4[3].weight || 1;
  return {
    idx: [top4[0].bone, top4[1].bone, top4[2].bone, top4[3].bone],
    w: [
      top4[0].weight / sum,
      top4[1].weight / sum,
      top4[2].weight / sum,
      top4[3].weight / sum,
    ],
  };
}

function buildSkinAttributesFromGeom(
  geom: THREE.BufferGeometry,
  layerId: ProceduralV2LayerId,
  boneMap: Record<string, number>,
  cfg: SkinHeightCfg,
): SkinWeightsResult {
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const aBodyRig = geom.getAttribute('aBodyRig') as THREE.BufferAttribute;
  const aFingerRig = geom.getAttribute('aFingerRig') as THREE.BufferAttribute;
  const aFaceMouthRig = geom.getAttribute(
    'aFaceMouthRig',
  ) as THREE.BufferAttribute;
  const aFaceEyeRig = geom.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;

  const vCount = pos.count;
  const skinIndex = new Uint16Array(vCount * 4);
  const skinWeight = new Float32Array(vCount * 4);

  for (let i = 0; i < vCount; i++) {
    const xE = pos.getX(i);
    const yE = pos.getY(i);
    const zE = pos.getZ(i);

    const res = computeVertexSkinInfluence(
      xE,
      yE,
      zE,
      layerId,
      aBodyRig.getX(i),
      aBodyRig.getY(i),
      aBodyRig.getZ(i),
      aBodyRig.getW(i),
      aFingerRig.getX(i),
      aFingerRig.getY(i),
      aFingerRig.getZ(i),
      aFingerRig.getW(i),
      aFaceMouthRig.getX(i),
      aFaceMouthRig.getY(i),
      aFaceMouthRig.getZ(i),
      aFaceMouthRig.getW(i),
      aFaceEyeRig.getX(i),
      aFaceEyeRig.getY(i),
      aFaceEyeRig.getZ(i),
      boneMap,
      cfg,
    );

    const i4 = i * 4;
    skinIndex[i4] = res.idx[0];
    skinIndex[i4 + 1] = res.idx[1];
    skinIndex[i4 + 2] = res.idx[2];
    skinIndex[i4 + 3] = res.idx[3];
    skinWeight[i4] = res.w[0];
    skinWeight[i4 + 1] = res.w[1];
    skinWeight[i4 + 2] = res.w[2];
    skinWeight[i4 + 3] = res.w[3];
  }

  return { skinIndex, skinWeight };
}

// ============================================================================
// 2. SISTEMA AUTOMÁTICO DE LÁPIS 3D (LANDMARKS + DoG CAPTURADO PROJETADO NA MALHA)
// ============================================================================
interface SurfaceTriangle {
  layerId: ProceduralV2LayerId;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
  ia: number;
  ib: number;
  ic: number;
}

class SpatialSurfaceProjector {
  private readonly cols = 52;
  private readonly rows = 72;
  private readonly minX = -620;
  private readonly maxX = 620;
  private readonly minY = -20;
  private readonly maxY = 1780;
  private readonly buckets: SurfaceTriangle[][];
  private readonly layerSkin: Record<ProceduralV2LayerId, SkinWeightsResult>;

  constructor(
    rawGeoms: Record<ProceduralV2LayerId, THREE.BufferGeometry>,
    layerSkin: Record<ProceduralV2LayerId, SkinWeightsResult>,
  ) {
    this.layerSkin = layerSkin;
    this.buckets = Array.from({ length: this.cols * this.rows }, () => []);

    const layerOrder: ProceduralV2LayerId[] = [
      'headFace',
      'topOutfit',
      'skirtOutfit',
      'boots',
      'hair',
      'bodySkin',
    ];

    for (const layerId of layerOrder) {
      const geom = rawGeoms[layerId];
      const pos = geom.getAttribute('position') as THREE.BufferAttribute;
      const idx = geom.getIndex();
      const triCount = idx ? idx.count / 3 : pos.count / 3;

      for (let t = 0; t < triCount; t++) {
        const ia = idx ? idx.getX(t * 3) : t * 3;
        const ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

        const ax = pos.getX(ia);
        const ay = pos.getY(ia);
        const az = pos.getZ(ia);
        const bx = pos.getX(ib);
        const by = pos.getY(ib);
        const bz = pos.getZ(ib);
        const cx = pos.getX(ic);
        const cy = pos.getY(ic);
        const cz = pos.getZ(ic);

        const e1x = bx - ax;
        const e1y = by - ay;
        const e1z = bz - az;
        const e2x = cx - ax;
        const e2y = cy - ay;
        const e2z = cz - az;
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen < 1e-6) continue;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        const tri: SurfaceTriangle = {
          layerId,
          ax,
          ay,
          az,
          bx,
          by,
          bz,
          cx,
          cy,
          cz,
          nx,
          ny,
          nz,
          ia,
          ib,
          ic,
        };

        const tMinX = Math.min(ax, bx, cx);
        const tMaxX = Math.max(ax, bx, cx);
        const tMinY = Math.min(ay, by, cy);
        const tMaxY = Math.max(ay, by, cy);

        const c0 = clamp(
          Math.floor(((tMinX - this.minX) / (this.maxX - this.minX)) * this.cols),
          0,
          this.cols - 1,
        );
        const c1 = clamp(
          Math.floor(((tMaxX - this.minX) / (this.maxX - this.minX)) * this.cols),
          0,
          this.cols - 1,
        );
        const r0 = clamp(
          Math.floor(((tMinY - this.minY) / (this.maxY - this.minY)) * this.rows),
          0,
          this.rows - 1,
        );
        const r1 = clamp(
          Math.floor(((tMaxY - this.minY) / (this.maxY - this.minY)) * this.rows),
          0,
          this.rows - 1,
        );

        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            this.buckets[r * this.cols + c].push(tri);
          }
        }
      }
    }
  }

  projectXY(
    x: number,
    y: number,
    allowedLayers: Set<ProceduralV2LayerId> | null,
    preferFront: boolean,
    normalOffset = 1.9,
  ): {
    pos: [number, number, number];
    layerId: ProceduralV2LayerId;
    skinIdx: [number, number, number, number];
    skinW: [number, number, number, number];
  } | null {
    const c = clamp(
      Math.floor(((x - this.minX) / (this.maxX - this.minX)) * this.cols),
      0,
      this.cols - 1,
    );
    const r = clamp(
      Math.floor(((y - this.minY) / (this.maxY - this.minY)) * this.rows),
      0,
      this.rows - 1,
    );
    const candidates = this.buckets[r * this.cols + c];
    if (candidates.length === 0) return null;

    let bestHit: {
      tri: SurfaceTriangle;
      u: number;
      v: number;
      w: number;
      z: number;
    } | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const tri = candidates[i];
      if (allowedLayers && !allowedLayers.has(tri.layerId)) continue;
      if (preferFront && tri.nz < 0.04) continue;
      if (!preferFront && tri.nz > -0.04) continue;

      const v0x = tri.cx - tri.ax;
      const v0y = tri.cy - tri.ay;
      const v1x = tri.bx - tri.ax;
      const v1y = tri.by - tri.ay;
      const v2x = x - tri.ax;
      const v2y = y - tri.ay;

      const d00 = v0x * v0x + v0y * v0y;
      const d01 = v0x * v1x + v0y * v1y;
      const d11 = v1x * v1x + v1y * v1y;
      const denom = d00 * d11 - d01 * d01;
      if (Math.abs(denom) < 1e-6) continue;

      const d20 = v2x * v0x + v2y * v0y;
      const d21 = v2x * v1x + v2y * v1y;
      const wC = (d11 * d20 - d01 * d21) / denom;
      const wB = (d00 * d21 - d01 * d20) / denom;
      const wA = 1 - wB - wC;

      if (wA >= -0.04 && wB >= -0.04 && wC >= -0.04) {
        const z = wA * tri.az + wB * tri.bz + wC * tri.cz;
        if (!bestHit || (preferFront ? z > bestHit.z : z < bestHit.z)) {
          bestHit = { tri, u: wA, v: wB, w: wC, z };
        }
      }
    }

    if (!bestHit) return null;
    const { tri, u, v, w } = bestHit;
    const px = u * tri.ax + v * tri.bx + w * tri.cx + tri.nx * normalOffset;
    const py = u * tri.ay + v * tri.by + w * tri.cy + tri.ny * normalOffset;
    const pz = u * tri.az + v * tri.bz + w * tri.cz + tri.nz * normalOffset;

    // Pick vertex with highest barycentric weight for clean bone indices + blend weights
    const skin = this.layerSkin[tri.layerId];
    const domVert = u >= v && u >= w ? tri.ia : v >= w ? tri.ib : tri.ic;
    const d4 = domVert * 4;
    const skinIdx: [number, number, number, number] = [
      skin.skinIndex[d4],
      skin.skinIndex[d4 + 1],
      skin.skinIndex[d4 + 2],
      skin.skinIndex[d4 + 3],
    ];
    const skinW: [number, number, number, number] = [
      skin.skinWeight[d4],
      skin.skinWeight[d4 + 1],
      skin.skinWeight[d4 + 2],
      skin.skinWeight[d4 + 3],
    ];

    return {
      pos: [px * WORLD_SCALE, py * WORLD_SCALE, pz * WORLD_SCALE],
      layerId: tri.layerId,
      skinIdx,
      skinW,
    };
  }
}

/**
 * Extrai cadeias reais de contorno DoG da captura (somente picos internos e dobras visuais)
 * para provar a integração direta Captura -> DoG -> Lápis 3D em cima da geometria 3D.
 */
function extractCapturedDoGRidgePolylines(
  capture: ReferenceCaptureResult,
  pxToWorldXY: (px: number, py: number, w: number, h: number) => [number, number],
  maxChains = 220,
): Array<Array<[number, number]>> {
  const front = capture.views.front;
  const dogField = capture.geometryData.dogField;
  if (!dogField || front.w < 32 || front.h < 32) return [];

  const w = front.w;
  const h = front.h;
  const isRidge = new Uint8Array(w * h);

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      if (front.isBg[idx]) continue;
      const d = dogField[idx];
      if (d < 0.30) continue;
      const isHorizPeak = d >= dogField[idx - 1] && d >= dogField[idx + 1];
      const isVertPeak = d >= dogField[idx - w] && d >= dogField[idx + w];
      if (isHorizPeak || isVertPeak) {
        isRidge[idx] = 1;
      }
    }
  }

  const visited = new Uint8Array(w * h);
  const chains: Array<Array<[number, number]>> = [];
  const dirs = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];

  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const start = y * w + x;
      if (!isRidge[start] || visited[start]) continue;

      const ptsPx: Array<[number, number]> = [[x, y]];
      visited[start] = 1;
      let cx = x;
      let cy = y;

      for (let step = 0; step < 36; step++) {
        let bestNx = -1;
        let bestNy = -1;
        let bestScore = -1;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 2 || nx >= w - 2 || ny < 2 || ny >= h - 2) continue;
          const nIdx = ny * w + nx;
          if (!isRidge[nIdx] || visited[nIdx]) continue;
          const score = dogField[nIdx];
          if (score > bestScore) {
            bestScore = score;
            bestNx = nx;
            bestNy = ny;
          }
        }
        if (bestNx < 0) break;
        visited[bestNy * w + bestNx] = 1;
        ptsPx.push([bestNx, bestNy]);
        cx = bestNx;
        cy = bestNy;
      }

      if (ptsPx.length >= 4) {
        const worldChain: Array<[number, number]> = [];
        for (let i = 0; i < ptsPx.length; i += 2) {
          worldChain.push(pxToWorldXY(ptsPx[i][0], ptsPx[i][1], w, h));
        }
        const last = ptsPx[ptsPx.length - 1];
        if ((ptsPx.length - 1) % 2 !== 0) {
          worldChain.push(pxToWorldXY(last[0], last[1], w, h));
        }
        if (worldChain.length >= 2) {
          chains.push(worldChain);
        }
      }
      if (chains.length >= maxChains) break;
    }
    if (chains.length >= maxChains) break;
  }

  return chains;
}

function classifyStrokeAllowedLayers(
  strokeId: string,
  avgY: number,
): Set<ProceduralV2LayerId> {
  if (strokeId.startsWith('face_')) return new Set(['headFace', 'bodySkin']);
  if (strokeId.startsWith('crown_')) return new Set(['hair']);
  if (strokeId.includes('hair') || strokeId.includes('lock')) {
    return new Set(['hair']);
  }
  if (strokeId.startsWith('tube_top')) return new Set(['topOutfit']);
  if (strokeId.startsWith('shorts')) return new Set(['skirtOutfit']);
  if (strokeId.includes('sneaker')) return new Set(['boots']);
  if (avgY > 1330 && strokeId.includes('hand')) return new Set(['bodySkin']);
  return new Set([
    'headFace',
    'topOutfit',
    'skirtOutfit',
    'boots',
    'hair',
    'bodySkin',
  ]);
}

function buildAutoPencil3DSystem(
  rawGeoms: Record<ProceduralV2LayerId, THREE.BufferGeometry>,
  layerSkin: Record<ProceduralV2LayerId, SkinWeightsResult>,
  capture: ReferenceCaptureResult,
  structuralStrokes: ReadonlyArray<ProceduralV2PencilStroke>,
  hasDressedPanel: boolean,
  pxToWorldFront: (px: number, py: number, w: number, h: number) => [number, number],
  pxToWorldDressed?: (px: number, py: number, w: number, h: number) => [number, number],
): ProceduralV2PencilSystem {
  const projector = new SpatialSurfaceProjector(rawGeoms, layerSkin);

  const restPosArr: number[] = [];
  const skinIdxArr: number[] = [];
  const skinWArr: number[] = [];
  const colPaintedArr: number[] = [];
  const colDogArr: number[] = [];

  let landmarkSegments = 0;
  let capturedDogSegments = 0;

  const pushSegment = (
    p0: NonNullable<ReturnType<SpatialSurfaceProjector['projectXY']>>,
    p1: NonNullable<ReturnType<SpatialSurfaceProjector['projectXY']>>,
    cPainted: [number, number, number],
    cDog: [number, number, number],
    isLandmark: boolean,
  ) => {
    const dx = p1.pos[0] - p0.pos[0];
    const dy = p1.pos[1] - p0.pos[1];
    const dz = p1.pos[2] - p0.pos[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.0005 || dist > 0.085) return;

    restPosArr.push(
      p0.pos[0],
      p0.pos[1],
      p0.pos[2],
      p1.pos[0],
      p1.pos[1],
      p1.pos[2],
    );
    skinIdxArr.push(...p0.skinIdx, ...p1.skinIdx);
    skinWArr.push(...p0.skinW, ...p1.skinW);
    colPaintedArr.push(...cPainted, ...cPainted);
    colDogArr.push(...cDog, ...cDog);
    if (isLandmark) landmarkSegments++;
    else capturedDogSegments++;
  };

  const inkDark: [number, number, number] = [0.055, 0.032, 0.025];
  const inkSoft: [number, number, number] = [0.16, 0.09, 0.07];
  const graphiteDark: [number, number, number] = [0.02, 0.018, 0.022];
  const graphiteMid: [number, number, number] = [0.14, 0.13, 0.16];

  // A) Project structured anatomical pencil strokes (in mm) onto true 3D surface
  for (const stroke of structuralStrokes) {
    if (stroke.points.length < 2) continue;
    let avgY = 0;
    const worldPts: Array<[number, number]> = stroke.points.map(([px, py]) => {
      avgY += py;
      return [px, py];
    });
    avgY /= worldPts.length;

    const allowed = classifyStrokeAllowedLayers(stroke.id, avgY);
    const isFaceFeature = stroke.group === 'pose1_face';

    const projectedFront: Array<ReturnType<SpatialSurfaceProjector['projectXY']>> =
      [];
    for (const [wx, wy] of worldPts) {
      const hit = projector.projectXY(wx, wy, allowed, true, isFaceFeature ? 1.4 : 2.1);
      projectedFront.push(hit);
    }

    for (let i = 0; i < projectedFront.length - 1; i++) {
      const a = projectedFront[i];
      const b = projectedFront[i + 1];
      if (!a || !b) continue;
      pushSegment(
        a,
        b,
        isFaceFeature ? inkDark : inkSoft,
        isFaceFeature ? graphiteDark : graphiteMid,
        true,
      );
    }

    if (!isFaceFeature) {
      const projectedBack: Array<ReturnType<SpatialSurfaceProjector['projectXY']>> =
        [];
      for (const [wx, wy] of worldPts) {
        projectedBack.push(projector.projectXY(wx, wy, allowed, false, 2.1));
      }
      for (let i = 0; i < projectedBack.length - 1; i++) {
        const a = projectedBack[i];
        const b = projectedBack[i + 1];
        if (!a || !b) continue;
        pushSegment(a, b, inkSoft, graphiteMid, true);
      }
    }
  }

  // B) Project real runtime-captured DoG ridges onto body/face (+ dressed panel hair/outfit when present)
  const frontDogLayers = hasDressedPanel
    ? new Set<ProceduralV2LayerId>(['bodySkin', 'headFace'])
    : null;
  const frontDogChains = extractCapturedDoGRidgePolylines(
    capture,
    pxToWorldFront,
    hasDressedPanel ? 150 : 220,
  );
  for (const chain of frontDogChains) {
    let prev: ReturnType<SpatialSurfaceProjector['projectXY']> = null;
    for (const [wx, wy] of chain) {
      const hit = projector.projectXY(wx, wy, frontDogLayers, true, 1.8);
      if (prev && hit) {
        pushSegment(prev, hit, inkSoft, graphiteDark, false);
      }
      prev = hit;
    }
  }

  if (capture.dressedCapture && pxToWorldDressed) {
    const dressedLayers = new Set<ProceduralV2LayerId>([
      'hair',
      'topOutfit',
      'skirtOutfit',
    ]);
    const dressedChains = extractCapturedDoGRidgePolylines(
      capture.dressedCapture,
      pxToWorldDressed,
      160,
    );
    for (const chain of dressedChains) {
      let prev: ReturnType<SpatialSurfaceProjector['projectXY']> = null;
      for (const [wx, wy] of chain) {
        const hit = projector.projectXY(wx, wy, dressedLayers, true, 2.0);
        if (prev && hit) {
          pushSegment(prev, hit, inkDark, graphiteDark, false);
        }
        prev = hit;
      }
    }
  }

  const restPositions = new Float32Array(restPosArr);
  const livePositions = new Float32Array(restPosArr);
  const skinIndices = new Uint16Array(skinIdxArr);
  const skinWeights = new Float32Array(skinWArr);
  const colorsPainted = new Float32Array(colPaintedArr);
  const colorsDog = new Float32Array(colDogArr);

  const geom = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(livePositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute('position', posAttr);
  const colAttr = new THREE.BufferAttribute(new Float32Array(colorsPainted), 3);
  geom.setAttribute('color', colAttr);

  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  const lineSegments = new THREE.LineSegments(geom, material);
  lineSegments.name = 'ProceduralV2_Lapis3D';
  lineSegments.frustumCulled = false;
  lineSegments.renderOrder = 3;

  return {
    lineSegments,
    material,
    restPositions,
    livePositions,
    skinIndices,
    skinWeights,
    colorsPainted,
    colorsDog,
    segmentCount: landmarkSegments + capturedDogSegments,
    landmarkSegments,
    capturedDogSegments,
  };
}

// ============================================================================
// 3. INTEGRAÇÃO PAINT-FIRST V2 + CAPTURA + DEPTH + DoG + SKINNED MESH 80 OSSOS
// ============================================================================
function createForticheV2Material(
  layerId: ProceduralV2LayerId,
): THREE.MeshStandardMaterial {
  const isHair = layerId === 'hair';
  const isFace = layerId === 'headFace';
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isHair ? 0.54 : isFace ? 0.72 : 0.78,
    metalness: 0.02,
    envMapIntensity: isHair ? 0.55 : 0.36,
    side: THREE.FrontSide,
  });

  // Extend Standard PBR shader with baked AO + soft warm subsurface terminator (zero plastic shine)
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aVertexAO;
        varying float vVertexAO;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.58, 1.0);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vVertexAO;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `// Velvety studio AO + subtle warm skin/fabric shadow cohesion
        gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.75);
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `proc_v2_${layerId}`;
  return mat;
}

export async function buildProceduralV2Character(
  customRefUrl?: string,
): Promise<ProceduralV2Character> {
  const refUrl = customRefUrl || PROCEDURAL_V2_DATASHEET_URL;

  // Step 1: Run REAL Capture first (3-panel datasheet split OR single-view + Matte + DoG + Depth + Landmarks)
  const capture = await captureReferenceImage(refUrl);
  return buildProceduralV2CharacterFromCapture(capture);
}

export function buildProceduralV2CharacterFromCapture(
  capture: ReferenceCaptureResult,
): ProceduralV2Character {
  const hasDressedPanel = Boolean(capture.dressedCapture);
  const isDatasheetMode = Boolean(capture.dressedCapture || capture.views.side);

  // Step 2: Build Paint-First Procedural V2 multi-layer 3D character from Capture (zero V1 cloning, zero balloon extrusion)
  const dsBuilt = buildDatasheetCurved3DLayers(capture);
  const layerMeshes = dsBuilt.layerMeshes;
  const openBoundaryEdges = dsBuilt.stats.openBoundaryEdges;
  const boneLayout = dsBuilt.boneLayout;
  const skinCfg = skinCfgFromBoneLayout(boneLayout);
  const armsRaisedVPose = dsBuilt.armsRaisedVPose;
  const structuralStrokes = dsBuilt.structuralStrokes;

  const fScale = dsBuilt.targetHeightMm / Math.max(1, dsBuilt.fgHeightPx);
  const pxToWorldFront = (px: number, py: number): [number, number] => [
    (px - dsBuilt.centerX) * fScale,
    (dsBuilt.floorPy - py) * fScale,
  ];

  const dCap = capture.dressedCapture;
  let pxToWorldDressed:
    | ((px: number, py: number, w: number, h: number) => [number, number])
    | undefined;
  if (dCap) {
    const df = dCap.views.front;
    const dCx = dCap.geometryData.landmarks.centerX * df.w;
    const dFgH = Math.max(1, df.maxY - df.minY);
    const dScale = dsBuilt.targetHeightMm / dFgH;
    const { scaleY, offsetY } = dsBuilt.wardrobeTransform;
    pxToWorldDressed = (px, py) => [
      (px - dCx) * dScale,
      (df.maxY - py) * dScale * scaleY + offsetY,
    ];
  }

  const worldToLayerCapture = (
    xE: number,
    yE: number,
    id: ProceduralV2LayerId,
  ) => {
    const useDressed =
      Boolean(dCap) &&
      (id === 'topOutfit' || id === 'skirtOutfit' || id === 'hair');
    const cap = useDressed && dCap ? dCap : capture;
    const grid = cap.views.front;
    const cCx = useDressed
      ? cap.geometryData.landmarks.centerX * grid.w
      : dsBuilt.centerX;
    const cFgH = Math.max(1, grid.maxY - grid.minY);
    const sc = dsBuilt.targetHeightMm / cFgH;
    const { scaleY, offsetY } = useDressed
      ? dsBuilt.wardrobeTransform
      : { scaleY: 1, offsetY: 0 };
    const px = cCx + xE / sc;
    const py = grid.maxY - (yE - offsetY) / (sc * scaleY);
    return {
      grid,
      dogField: cap.geometryData.dogField,
      depthField: cap.geometryData.depthField,
      edtField: cap.geometryData.edtField,
      u: clamp01(px / Math.max(1, grid.w - 1)),
      v: clamp01(py / Math.max(1, grid.h - 1)),
    };
  };

  // Step 3: Build full 80-bone procedural Skeleton ready for rigging
  const { bones, boneIndexByName, restTransforms } =
    buildProcedural80BoneRig(boneLayout);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const rootGroup = new THREE.Group();
  rootGroup.name = 'ProceduralV2_CharacterRoot';
  rootGroup.add(bones[0]);

  const layerIds: ProceduralV2LayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'boots',
    'hair',
  ];

  const rawSkinData = {} as Record<ProceduralV2LayerId, SkinWeightsResult>;
  const layers = {} as Record<ProceduralV2LayerId, ProceduralV2LayerBuffers>;
  const materials: THREE.MeshStandardMaterial[] = [];

  let totalVertices = 0;
  let totalTriangles = 0;
  let depthDisplacedVertices = 0;

  // Step 4: Enhance layers with Captured Depth relief, DoG pencil vertex map, & 80-bone skinning
  for (const id of layerIds) {
    const srcGeom = layerMeshes[id];
    const pos = srcGeom.getAttribute('position') as THREE.BufferAttribute;
    const norm = srcGeom.getAttribute('normal') as THREE.BufferAttribute;
    const col = srcGeom.getAttribute('color') as THREE.BufferAttribute;
    const aFaceEyeRig = srcGeom.getAttribute(
      'aFaceEyeRig',
    ) as THREE.BufferAttribute;

    const vCount = pos.count;
    const skinData = buildSkinAttributesFromGeom(
      srcGeom,
      id,
      boneIndexByName,
      skinCfg,
    );
    rawSkinData[id] = skinData;

    const scaledPositions = new Float32Array(vCount * 3);
    const aoValues = new Float32Array(vCount);
    const paintedCols = new Float32Array(vCount * 3);
    const dogPencilCols = new Float32Array(vCount * 3);
    const depthCols = new Float32Array(vCount * 3);
    const clayCols = new Float32Array(vCount * 3);

    for (let i = 0; i < vCount; i++) {
      let xE = pos.getX(i);
      let yE = pos.getY(i);
      let zE = pos.getZ(i);
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);

      const capSample = worldToLayerCapture(xE, yE, id);
      const { grid, dogField, depthField, edtField, u, v } = capSample;
      const dogVal = sampleFieldBilinear(dogField, grid.w, grid.h, u, v);
      const depthVal = sampleFieldBilinear(depthField, grid.w, grid.h, u, v);
      const edtVal = sampleFieldBilinear(edtField, grid.w, grid.h, u, v);

      // Apply subtle captured Depth relief on clothing folds, hair waves & sneakers (never sink garments inside bodySkin)
      if (
        (id === 'topOutfit' ||
          id === 'skirtOutfit' ||
          id === 'boots' ||
          id === 'hair') &&
        edtVal > 0.05
      ) {
        const reliefAmp =
          id === 'hair' ? 3.2 : id === 'boots' ? 2.4 : 2.8;
        const depthOffset =
          id === 'topOutfit' || id === 'skirtOutfit'
            ? Math.max(-0.04, depthVal - 0.45)
            : depthVal - 0.45;
        const delta = depthOffset * reliefAmp * clamp01(edtVal * 1.4);
        xE += nx * delta * 0.25;
        yE += ny * delta * 0.20;
        zE += nz * delta;
        depthDisplacedVertices++;
      }

      const i3 = i * 3;
      scaledPositions[i3] = xE * WORLD_SCALE;
      scaledPositions[i3 + 1] = yE * WORLD_SCALE;
      scaledPositions[i3 + 2] = zE * WORLD_SCALE;

      const ao = clamp(aFaceEyeRig ? aFaceEyeRig.getW(i) : 1.0, 0.62, 1.0);
      aoValues[i] = ao;

      // View 1: Painted (Clean Procedural + Pintura vertex colors + subtle DoG crease nuance)
      const r0 = col.getX(i);
      const g0 = col.getY(i);
      const b0 = col.getZ(i);
      const dogShade = 1.0 - (id === 'headFace' ? 0 : dogVal * 0.035);
      paintedCols[i3] = r0 * dogShade;
      paintedCols[i3 + 1] = g0 * dogShade;
      paintedCols[i3 + 2] = b0 * dogShade;

      // View 2: Lápis 3D (DoG Sketch over ivory sculptural paper)
      const paperBase = 0.88 - dogVal * 0.58;
      const lum = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;
      const tone = lerp(paperBase, lum * 0.55 + 0.35, 0.24);
      dogPencilCols[i3] = clamp01(tone);
      dogPencilCols[i3 + 1] = clamp01(tone * 0.98);
      dogPencilCols[i3 + 2] = clamp01(tone * 0.95);

      // View 3: Captured Depth 3D (Inferno colormap from real captured depthField + 3D Z prominence)
      const zDepthNorm = clamp01(
        depthVal * 0.72 + clamp01((zE + 82) / 164) * 0.28,
      );
      const [dr, dg, db] = sampleInfernoLinear(zDepthNorm);
      depthCols[i3] = dr;
      depthCols[i3 + 1] = dg;
      depthCols[i3 + 2] = db;

      // View 4: Warm Sculptural Clay
      clayCols[i3] = 0.74 * ao;
      clayCols[i3 + 1] = 0.65 * ao;
      clayCols[i3 + 2] = 0.59 * ao;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(scaledPositions, 3),
    );
    geom.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        new Float32Array(norm.array as ArrayLike<number>),
        3,
      ),
    );
    geom.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(new Float32Array(paintedCols), 3),
    );
    geom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(aoValues, 1));
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinData.skinIndex, 4));
    geom.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(skinData.skinWeight, 4),
    );
    const srcIndex = srcGeom.getIndex();
    if (srcIndex) {
      geom.setIndex(srcIndex.clone());
    }
    if (vCount > 0) {
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
    }

    const mat = createForticheV2Material(id);
    materials.push(mat);

    const triCount = srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(geom, mat);
    mesh.name = `ProceduralV2_${id}`;
    mesh.castShadow = triCount > 0;
    mesh.receiveShadow = triCount > 0;
    mesh.visible = triCount > 0;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    rootGroup.add(mesh);
    totalVertices += vCount;
    totalTriangles += triCount;

    layers[id] = {
      id,
      mesh,
      colorSets: {
        painted: paintedCols,
        dogPencil: dogPencilCols,
        depth3d: depthCols,
        clay: clayCols,
      },
      vertexCount: vCount,
      triangleCount: triCount,
    };
  }

  // Step 5: Build Automatic Lápis 3D System (Surface-Projected + Skinned to the 80 Bones!)
  const pencil = buildAutoPencil3DSystem(
    layerMeshes,
    rawSkinData,
    capture,
    structuralStrokes,
    hasDressedPanel,
    pxToWorldFront,
    pxToWorldDressed,
  );
  rootGroup.add(pencil.lineSegments);

  // Dispose temporary unskinned geometries now that V2 SkinnedMeshes own their cloned buffers
  for (const id of layerIds) {
    layerMeshes[id].dispose();
  }

  const skeletonHelper = new THREE.SkeletonHelper(bones[0]);
  skeletonHelper.name = 'ProceduralV2_SkeletonHelper';
  skeletonHelper.visible = false;
  rootGroup.add(skeletonHelper);

  const dispose = () => {
    for (const id of layerIds) {
      layers[id].mesh.geometry.dispose();
    }
    for (const m of materials) {
      m.dispose();
    }
    pencil.lineSegments.geometry.dispose();
    pencil.material.dispose();
    skeletonHelper.dispose();
  };

  return {
    rootGroup,
    skeleton,
    skeletonHelper,
    bones,
    boneIndexByName,
    restTransforms,
    armsRaisedVPose,
    isDatasheetMode,
    layers,
    materials,
    pencil,
    capture,
    stats: {
      boneCount: bones.length,
      totalVertices,
      totalTriangles,
      pencilSegments: pencil.segmentCount,
      landmarkSegments: pencil.landmarkSegments,
      capturedDogSegments: pencil.capturedDogSegments,
      openBoundaryEdges,
      depthDisplacedVertices,
    },
    dispose,
  };
}

export function setProceduralV2ViewMode(
  char: ProceduralV2Character,
  mode: ProceduralV2ViewMode,
  showWireframe: boolean,
  showSkeleton: boolean,
  showPencil3D: boolean,
): void {
  const layerIds: ProceduralV2LayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'boots',
    'hair',
  ];

  for (const id of layerIds) {
    const layer = char.layers[id];
    const colAttr = layer.mesh.geometry.getAttribute(
      'color',
    ) as THREE.BufferAttribute;
    (colAttr.array as Float32Array).set(layer.colorSets[mode]);
    colAttr.needsUpdate = true;

    const mat = layer.mesh.material as THREE.MeshStandardMaterial;
    mat.wireframe = showWireframe;
    if (mode === 'depth3d') {
      mat.emissive.setRGB(0.18, 0.14, 0.14);
      mat.emissiveIntensity = 0.25;
    } else {
      mat.emissive.setRGB(0, 0, 0);
      mat.emissiveIntensity = 0;
    }
  }

  // Update Lápis 3D visibility & graphite/ink style
  char.pencil.lineSegments.visible = showPencil3D && mode !== 'depth3d';
  if (char.pencil.lineSegments.visible) {
    const pCol = char.pencil.lineSegments.geometry.getAttribute(
      'color',
    ) as THREE.BufferAttribute;
    (pCol.array as Float32Array).set(
      mode === 'dogPencil' ? char.pencil.colorsDog : char.pencil.colorsPainted,
    );
    pCol.needsUpdate = true;
    char.pencil.material.opacity = mode === 'dogPencil' ? 0.94 : 0.56;
  }

  char.skeletonHelper.visible = showSkeleton;
}

// ============================================================================
// 4. STEP RIG LIMITADO (SOMENTE ANDAR, BAIXAR BRAÇO + SORRIR, FALAR, PISCAR)
// ============================================================================
export function stepProceduralV2Rig(
  char: ProceduralV2Character,
  controls: ProceduralV2RigControls,
  timeSec: number,
  smoothState: {
    armLowerMix: number;
    walkMix: number;
    smileMix: number;
    talkMix: number;
    blinkMix: number;
  },
  dt: number,
): void {
  const { bones, boneIndexByName, restTransforms, skeleton, pencil } = char;

  const dampRate = 1 - Math.exp(-8.5 * Math.min(0.05, dt));
  const targetArmLower = controls.action === 'lowerArms' ? 1 : 0;
  const targetWalk = controls.action === 'walk' ? 1 : 0;
  const targetSmile = controls.smile ? 1 : 0;
  const targetTalk = controls.talk ? 1 : 0;
  const targetBlink = controls.blink ? 1 : 0;

  smoothState.armLowerMix = lerp(smoothState.armLowerMix, targetArmLower, dampRate);
  smoothState.walkMix = lerp(smoothState.walkMix, targetWalk, dampRate);
  smoothState.smileMix = lerp(smoothState.smileMix, targetSmile, dampRate);
  smoothState.talkMix = lerp(smoothState.talkMix, targetTalk, dampRate);
  smoothState.blinkMix = lerp(smoothState.blinkMix, targetBlink, dampRate * 1.6);

  // 1. Reset all 80 bones to bind-pose transforms cleanly
  for (let i = 0; i < bones.length; i++) {
    bones[i].position.copy(restTransforms[i].pos);
    bones[i].quaternion.copy(restTransforms[i].quat);
    bones[i].rotation.set(0, 0, 0);
  }

  const getB = (name: string): THREE.Bone => bones[boneIndexByName[name] ?? 0];

  // Subtle idle breathing
  const breath = Math.sin(timeSec * 2.1);
  getB('chest').position.y += breath * 0.0022;
  getB('head').rotation.x = Math.sin(timeSec * 1.1) * 0.015;

  // 2. Rig 1: Baixar Braço (V-pose ~1.38 rad vs A-pose datasheet ~0.15 rad)
  const armDropAngle = char.armsRaisedVPose ? 1.38 : 0.15;
  const armDrop =
    smoothState.armLowerMix +
    smoothState.walkMix * (char.armsRaisedVPose ? 0.88 : 0.22);
  if (armDrop > 0.001) {
    const clavAngle = (char.armsRaisedVPose ? 0.08 : 0.015) * armDrop;
    getB('clavicle_L').rotation.z = clavAngle;
    getB('clavicle_R').rotation.z = -clavAngle;
    getB('upperArm_L').rotation.z = armDropAngle * armDrop;
    getB('upperArm_R').rotation.z = -armDropAngle * armDrop;
    getB('forearm_L').rotation.z = (char.armsRaisedVPose ? 0.14 : 0.03) * armDrop;
    getB('forearm_R').rotation.z = -(char.armsRaisedVPose ? 0.14 : 0.03) * armDrop;
    getB('hand_L').rotation.z = (char.armsRaisedVPose ? 0.08 : 0.02) * armDrop;
    getB('hand_R').rotation.z = -(char.armsRaisedVPose ? 0.08 : 0.02) * armDrop;
  }

  // 3. Rig 2: Andar (Walk cycle across hips, spine, thighs, shins, feet, arms, back hair)
  const wMix = smoothState.walkMix;
  if (wMix > 0.001) {
    const phase = timeSec * 5.2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * 0.018;

    getB('hips').position.y += bob * wMix;
    getB('hips').rotation.y = stride * 0.06 * wMix;
    getB('spine').rotation.y = -stride * 0.04 * wMix;
    getB('chest').rotation.y = -stride * 0.05 * wMix;
    getB('chest').rotation.x = 0.03 * wMix;

    // Legs
    const hipL = stride * 0.42 * wMix;
    const hipR = -stride * 0.42 * wMix;
    const kneeL = Math.max(0, -Math.cos(phase)) * 0.56 * wMix;
    const kneeR = Math.max(0, Math.cos(phase)) * 0.56 * wMix;

    getB('thigh_L').rotation.x = -hipL;
    getB('thigh_R').rotation.x = -hipR;
    getB('shin_L').rotation.x = kneeL;
    getB('shin_R').rotation.x = kneeR;
    getB('foot_L').rotation.x = -kneeL * 0.35 + stride * 0.12 * wMix;
    getB('foot_R').rotation.x = -kneeR * 0.35 - stride * 0.12 * wMix;

    // Opposite arm swing
    getB('upperArm_L').rotation.x = stride * 0.34 * wMix;
    getB('upperArm_R').rotation.x = -stride * 0.34 * wMix;
    getB('forearm_L').rotation.x = -Math.max(0, -stride) * 0.25 * wMix;
    getB('forearm_R').rotation.x = -Math.max(0, stride) * 0.25 * wMix;

    // Hair cascade trailing sway
    getB('hairBack_mid').rotation.x = 0.05 * wMix + Math.sin(phase * 2) * 0.03 * wMix;
    getB('hairBack_tip').rotation.z = Math.cos(phase) * 0.045 * wMix;
  }

  // 4. Expressão: Sorrir, Falar & Piscar (via facial bones inside the 80-bone skeleton!)
  if (smoothState.smileMix > 0.001) {
    const s = smoothState.smileMix;
    getB('mouthCorner_L').position.x -= 0.0046 * s;
    getB('mouthCorner_L').position.y += 0.0042 * s;
    getB('mouthCorner_L').position.z -= 0.0012 * s;
    getB('mouthCorner_R').position.x += 0.0046 * s;
    getB('mouthCorner_R').position.y += 0.0042 * s;
    getB('mouthCorner_R').position.z -= 0.0012 * s;
    getB('upperLip').position.y += 0.0012 * s;
  }

  if (smoothState.talkMix > 0.001) {
    const speech =
      (0.5 + 0.5 * Math.sin(timeSec * 11.5) * 0.65 + 0.35 * Math.sin(timeSec * 18.2)) *
      smoothState.talkMix;
    const openAmt = clamp01(speech);
    getB('jaw').position.y -= 0.012 * openAmt;
    getB('jaw').position.z -= 0.0028 * openAmt;
    getB('upperLip').position.y += 0.0024 * openAmt;
    getB('lowerLip').position.y -= 0.0055 * openAmt;
  }

  // Automatic gentle micro-blink when idle/talk OR full blink toggle
  const autoBlinkPulse = Math.pow(Math.max(0, Math.sin(timeSec * 0.72)), 48);
  const blinkAmt = clamp01(Math.max(smoothState.blinkMix, autoBlinkPulse));
  if (blinkAmt > 0.001) {
    getB('eyelidUp_L').position.y -= 0.0138 * blinkAmt;
    getB('eyelidUp_L').position.z += 0.0018 * blinkAmt;
    getB('eyelidUp_R').position.y -= 0.0138 * blinkAmt;
    getB('eyelidUp_R').position.z += 0.0018 * blinkAmt;
    getB('eyelidLo_L').position.y += 0.0038 * blinkAmt;
    getB('eyelidLo_R').position.y += 0.0038 * blinkAmt;
  }

  // Update skeleton world & skinning matrices
  bones[0].updateMatrixWorld(true);
  skeleton.update();

  // Skin the Lápis 3D contours using the exact same 80-bone matrices (zero allocations!)
  const bMats = skeleton.boneMatrices;
  if (pencil.lineSegments.visible && bMats) {
    const rest = pencil.restPositions;
    const live = pencil.livePositions;
    const sIdx = pencil.skinIndices;
    const sW = pencil.skinWeights;
    const vCount = rest.length / 3;

    for (let v = 0; v < vCount; v++) {
      const v3 = v * 3;
      const v4 = v * 4;
      _vA.set(rest[v3], rest[v3 + 1], rest[v3 + 2]);
      _vOut.set(0, 0, 0);

      for (let k = 0; k < 4; k++) {
        const w = sW[v4 + k];
        if (w <= 0.0001) continue;
        const bIdx = sIdx[v4 + k];
        _mTmp.fromArray(bMats, bIdx * 16);
        _vB.copy(_vA).applyMatrix4(_mTmp).multiplyScalar(w);
        _vOut.add(_vB);
      }

      live[v3] = _vOut.x;
      live[v3 + 1] = _vOut.y;
      live[v3 + 2] = _vOut.z;
    }

    (
      pencil.lineSegments.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute
    ).needsUpdate = true;
  }
}
