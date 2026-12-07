import {
  createMageOutfitShell,
  getMageOutfitSubmeshLayout,
  recomputePartNormals,
  updateMageOutfitPose,
  type MageOutfitShell,
} from './mageOutfitLayer';
import {
  copyVerletToBuffer,
  createVerletClothGrid,
  stepVerletCloth,
  syncVerletClothAnchors,
  type ClothCapsuleCollider,
  type VerletClothGrid,
} from './verletCloth';
import type { HeadZone, ProceduralHeadParams, ProceduralHeadResult } from './proceduralHeadEngine';
import type {
  BodyAndHandRig,
  FacePoseState,
  FaceRigMeta,
  HairLayerState,
  HandSideRig,
  LegSideRig,
  LiveRigPoseSnapshot,
  MageOutfitLayerState,
  MeshShell,
  MorphState,
  SkinLayerState,
  Vec3,
  Vertex3D,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

const CANON_MORPHS: MorphState = {
  head: 1.0,
  shoulders: 1.0,
  bust: 1.0,
  waist: 1.0,
  hips: 1.0,
  thighs: 1.0,
};

const CANON_SKIN: SkinLayerState = {
  style: 'anime',
  thickness: 0.35,
  skinTone: 'clara',
  eyeColor: 'ambar',
  freckles: false,
};

const CANON_HAIR: HairLayerState = {
  enabled: false,
  style: 'medio',
  color: 'castanho',
  volume: 0.45,
  motion: 0,
};

const CANON_FACE_POSE: FacePoseState = {
  preset: 'neutra',
  smile: 0.4,
  mouthOpen: 0,
  brow: 0.1,
  blink: 0,
  headYaw: 0,
  autoBlink: false,
};

function createEmptyHandSideRig(side: 1 | -1): HandSideRig {
  return {
    side,
    shoulder: [side * 35, 56, -6],
    elbow: [side * 102, 48, -8],
    wrist: [side * 160, 40, -6],
    palm: [side * 175, 38, -5],
    forearmAxis: [side, 0, 0],
    armAxis: [side, 0, 0],
    elbowAxis: [0, 0, 1],
    handFwd: [side, 0, 0],
    handLat: [0, 0, 1],
    palmIn: [0, -1, 0],
    fingers: [],
    valid: false,
  };
}

function createEmptyLegSideRig(side: 1 | -1): LegSideRig {
  return {
    side,
    hip: [side * 22, -104, -4],
    knee: [side * 19, -228, -7],
    ankle: [side * 20, -385, -10],
    toeBallY: -412,
    toeBallZInner: 12,
    toeBallZSlope: 0,
  };
}

function createMinimalRig(V: number, F: number): BodyAndHandRig {
  const zero = new Float32Array(V);
  const zeroI8 = new Int8Array(V);
  const negI8 = new Int8Array(V).fill(-1);
  const emptyFace: FaceRigMeta = {
    valid: false,
    eyeL: null,
    eyeR: null,
    mouthRing: [],
    mouthUpperArc: [],
    mouthLowerArc: [],
    upperLipOuter: [],
    lowerLipOuter: [],
    mouthCenterRest: [0, 120, 26],
    noseBridge: [],
    noseTipIdx: 0,
    nostrilLIdx: 0,
    nostrilRIdx: 0,
    subnasaleIdx: 0,
    chinCleftIdx: 0,
    freckles: [],
    lipFaceTag: new Uint8Array(F),
    upperLidWeight: zero,
    lowerLidWeight: zero,
    jawWeight: zero,
  };
  return {
    armSide: new Int8Array(V),
    armWeight: zero,
    forearmWeight: zero,
    forearmTwist: zero,
    wristWeight: zero,
    legSide: zeroI8,
    legWeight: new Float32Array(V),
    shinWeight: zero,
    ankleWeight: zero,
    toeWeight: zero,
    kneeFrontSign: zero,
    fingerId: negI8,
    fingerId2: negI8,
    fingerWeight: zero,
    fingerWeight2: zero,
    fingerT: zero,
    dorsalSign: zero,
    posX: createEmptyHandSideRig(1),
    negX: createEmptyHandSideRig(-1),
    legPosX: createEmptyLegSideRig(1),
    legNegX: createEmptyLegSideRig(-1),
    face: emptyFace,
    nailFaceTag: new Uint8Array(F),
    shoulderSeamVerts: new Int32Array(0),
    shoulderSeamWeight: new Float32Array(0),
    shoulderSeamNbrOffset: new Int32Array(1),
    shoulderSeamNbrs: new Int32Array(0),
    handStats: {
      handVertices: 0,
      handFaces: 0,
      nonManifoldEdges: 0,
      openBoundaryEdges: 0,
      fingersRigged: 0,
      refined: false,
    },
  };
}

/**
 * Piecewise smooth landmark alignment between ProceduralHeadEngine world coords
 * and MageOutfitLayer canonical FEMALE_BASE coords.
 */
interface CoordWarp {
  procKnots: number[];
  canonKnots: number[];
  dzKnotsProcY: number[];
  dzKnotsVal: number[];
}

function createCoordWarp(
  crownProcY: number,
  eyeProcY: number,
  legLenScale: number
): CoordWarp {
  const headShift = 178.0 - crownProcY; // keeps head 1.0x uniform scale!
  const procKneeY = -196.0 - 112.0 * legLenScale;
  const procFloorY = -196.0 - 234.0 * legLenScale;
  return {
    // Strictly descending procedural Y -> canonical Y
    procKnots: [
      crownProcY,
      eyeProcY,
      -30.0,
      -42.0,
      -57.4,
      -92.8,
      -134.0,
      -182.0,
      -205.2,
      procKneeY,
      procFloorY,
    ],
    canonKnots: [
      178.0,
      eyeProcY + headShift,
      -30.0 + headShift,
      84.0,
      56.0,
      28.0,
      -33.0,
      -88.0,
      -106.0,
      -228.0,
      -412.0,
    ],
    dzKnotsProcY: [-28.0, -42.0, -57.4, -92.8, -134.0, -182.0],
    dzKnotsVal: [0.0, -6.5, 7.5, 1.5, 2.5, -1.0],
  };
}

function evalPiecewiseDesc(x: number, xs: number[], ys: number[]): number {
  const n = xs.length;
  if (x >= xs[0]) {
    const slope = (ys[0] - ys[1]) / (xs[0] - xs[1] || 1);
    return ys[0] + (x - xs[0]) * slope;
  }
  if (x <= xs[n - 1]) {
    const slope = (ys[n - 2] - ys[n - 1]) / (xs[n - 2] - xs[n - 1] || 1);
    return ys[n - 1] + (x - xs[n - 1]) * slope;
  }
  for (let i = 0; i < n - 1; i++) {
    if (x <= xs[i] && x >= xs[i + 1]) {
      const t = (x - xs[i]) / (xs[i + 1] - xs[i] || -1);
      return ys[i] + (ys[i + 1] - ys[i]) * t;
    }
  }
  return ys[n - 1];
}

const STATIC_DZ_KNOTS_Y = [-28.0, -42.0, -57.4, -92.8, -134.0, -182.0];
const STATIC_DZ_VALS = [0.0, -6.5, 7.5, 1.5, 2.5, -1.0];

function evalDzStatic(yProc: number): number {
  const ys = STATIC_DZ_KNOTS_Y;
  const vs = STATIC_DZ_VALS;
  if (yProc >= ys[0]) return vs[0];
  if (yProc <= ys[ys.length - 1]) return vs[vs.length - 1];
  for (let i = 0; i < ys.length - 1; i++) {
    if (yProc <= ys[i] && yProc >= ys[i + 1]) {
      const t = (yProc - ys[i]) / (ys[i + 1] - ys[i] || -1);
      return vs[i] + (vs[i + 1] - vs[i]) * t;
    }
  }
  return vs[vs.length - 1];
}

function evalDz(yProc: number, warp: CoordWarp): number {
  const ys = warp.dzKnotsProcY;
  const vs = warp.dzKnotsVal;
  if (yProc >= ys[0]) return vs[0];
  if (yProc <= ys[ys.length - 1]) return vs[vs.length - 1];
  for (let i = 0; i < ys.length - 1; i++) {
    if (yProc <= ys[i] && yProc >= ys[i + 1]) {
      const t = (yProc - ys[i]) / (ys[i + 1] - ys[i] || -1);
      return vs[i] + (vs[i + 1] - vs[i]) * t;
    }
  }
  return vs[vs.length - 1];
}

function enforceTorsoClearanceFlat(
  pos: Float32Array,
  startVert: number,
  endVert: number,
  minClear: number,
  samplesFlat: readonly number[],
  clothToSync?: VerletClothGrid
): void {
  const sLen = samplesFlat.length;
  for (let i = startVert; i < endVert; i++) {
    const i3 = i * 3;
    const vx = pos[i3];
    const vy = pos[i3 + 1];
    const vz = pos[i3 + 2];
    if (vy < -900 || vy > -46 || vy < -215) continue;
    const cz = -evalDzStatic(vy) + 1.2;
    const vr = Math.hypot(vx, vz - cz);
    if (vr < 1e-3) continue;
    const vAng = Math.atan2(vz - cz, vx);
    let reqR = vr;
    for (let s = 0; s < sLen; s += 3) {
      const sx = samplesFlat[s];
      const sy = samplesFlat[s + 1];
      const sz = samplesFlat[s + 2];
      const dy = Math.abs(sy - vy);
      if (dy > 13.5) continue;
      const sr = Math.hypot(sx, sz - cz);
      const sAng = Math.atan2(sz - cz, sx);
      let dAng = Math.abs(sAng - vAng);
      if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
      if (dAng > 0.34) continue;
      const w = (1 - dy / 13.5) * (1 - dAng / 0.34);
      const target = sr + minClear * (0.45 + 0.55 * w);
      if (target > reqR && dAng < 0.25 && dy < 10.5) {
        reqR = target;
      }
    }
    if (reqR > vr) {
      const sc = reqR / vr;
      const nx = vx * sc;
      const nz = cz + (vz - cz) * sc;
      pos[i3] = nx;
      pos[i3 + 2] = nz;
      if (clothToSync && i < clothToSync.vertCount) {
        clothToSync.pos[i3] = nx;
        clothToSync.pos[i3 + 2] = nz;
        clothToSync.prevPos[i3] = clothToSync.prevPos[i3] * 0.5 + nx * 0.5;
        clothToSync.prevPos[i3 + 2] = clothToSync.prevPos[i3 + 2] * 0.5 + nz * 0.5;
      }
    }
  }
}


function mapYProcToCanon(yProc: number, warp: CoordWarp): number {
  return evalPiecewiseDesc(yProc, warp.procKnots, warp.canonKnots);
}

function mapYCanonToProc(yCanon: number, warp: CoordWarp): number {
  return evalPiecewiseDesc(yCanon, warp.canonKnots, warp.procKnots);
}

function localSlopeCanonPerProc(yProc: number, warp: CoordWarp): number {
  const y0 = mapYProcToCanon(yProc - 0.5, warp);
  const y1 = mapYProcToCanon(yProc + 0.5, warp);
  return Math.max(0.5, y1 - y0);
}

export interface ProceduralMageOutfitContext {
  outfit: MageOutfitShell;
  layout: ReturnType<typeof getMageOutfitSubmeshLayout>;
  canonVerts: Vertex3D[];
  canonShell: MeshShell | null;
  capeCloth: VerletClothGrid;
  skirtCloth: VerletClothGrid;
  colliders: ClothCapsuleCollider[];
  torsoSkinSamplesFlat: number[];
  lastPoseSig: string;
  capeInvMass: Float32Array;
  capeTether: Float32Array;
  capeZoneTag: Uint8Array;
  skirtInvMass: Float32Array;
  skirtTether: Float32Array;
  skirtZoneTag: Uint8Array;
  skirtBaseY: number;
  skirtHemY: number;
}

export function createProceduralMageOutfitContext(): ProceduralMageOutfitContext {
  const outfit = createMageOutfitShell();
  const layout = getMageOutfitSubmeshLayout(outfit);
  const skirtRows = layout.dressRows - 9;
  const capeVerts = layout.capeCols * layout.capeRows;
  const skirtVerts = layout.dressCols * skirtRows;
  return {
    outfit,
    layout,
    canonVerts: [],
    canonShell: null,
    capeCloth: createVerletClothGrid(layout.capeCols, layout.capeRows, false),
    skirtCloth: createVerletClothGrid(layout.dressCols, skirtRows, true),
    colliders: [],
    torsoSkinSamplesFlat: [],
    lastPoseSig: '',
    capeInvMass: new Float32Array(capeVerts),
    capeTether: new Float32Array(capeVerts),
    capeZoneTag: new Uint8Array(capeVerts),
    skirtInvMass: new Float32Array(skirtVerts),
    skirtTether: new Float32Array(skirtVerts),
    skirtZoneTag: new Uint8Array(skirtVerts),
    skirtBaseY: -134,
    skirtHemY: -225,
  };
}

function isArmZone(z: HeadZone): boolean {
  return z === 'upperArm' || z === 'elbow' || z === 'forearm' || z === 'hand';
}

function isLegZone(z: HeadZone): boolean {
  return z === 'thigh' || z === 'calf' || z === 'foot';
}

/** Stamps a rigid local template into `dst` starting at `dstStart` */
function stampStaffTemplate(
  base: Float32Array,
  dst: Float32Array,
  dstStart: number,
  ox: number,
  oy: number,
  oz: number,
  ax: Vec3,
  ay: Vec3,
  az: Vec3,
  scale: number
): void {
  const count = base.length / 3;
  for (let i = 0; i < count; i++) {
    const bx = base[i * 3] * scale;
    const by = base[i * 3 + 1] * scale;
    const bz = base[i * 3 + 2] * scale;
    const o3 = (dstStart + i) * 3;
    dst[o3] = ox + ax[0] * bx + ay[0] * by + az[0] * bz;
    dst[o3 + 1] = oy + ax[1] * bx + ay[1] * by + az[1] * bz;
    dst[o3 + 2] = oz + ax[2] * bx + ay[2] * by + az[2] * bz;
  }
}

function compensateAccessoryRangeAspect(
  pos: Float32Array,
  startVert: number,
  vertCount: number,
  warp: CoordWarp
): void {
  if (vertCount <= 0) return;
  let sumY = 0;
  let valid = 0;
  for (let i = 0; i < vertCount; i++) {
    const y = pos[(startVert + i) * 3 + 1];
    if (y > -900) {
      sumY += y;
      valid++;
    }
  }
  if (valid === 0) return;
  const cy = sumY / valid;
  const slope = localSlopeCanonPerProc(cy, warp);
  if (Math.abs(slope - 1.0) < 0.02) return;
  for (let i = 0; i < vertCount; i++) {
    const o3 = (startVert + i) * 3 + 1;
    if (pos[o3] > -900) {
      pos[o3] = cy + (pos[o3] - cy) * slope;
    }
  }
}

/**
 * Generates and fits the adaptive Mage Outfit (`Outfit da Maga Leve`) onto the
 * procedurally sculpted character (`headData`) inside the Mini-Estúdio, matching
 * live proportions, arm poses, and build steps 1..20.
 */
export function updateProceduralMageOutfit(
  ctx: ProceduralMageOutfitContext,
  headData: ProceduralHeadResult,
  params: ProceduralHeadParams,
  step: number,
  state: MageOutfitLayerState
): MageOutfitShell {
  const { outfit, layout } = ctx;

  // Step-aware visibility gating so scrubbing Steps 1..20 reveals each piece logically
  const effectiveState: MageOutfitLayerState = {
    ...state,
    hatEnabled: state.enabled && state.hatEnabled && step >= 6,
    capeEnabled: state.enabled && state.capeEnabled && step >= 10,
    dressEnabled: state.enabled && state.dressEnabled && step >= 12,
    pouchesEnabled: state.enabled && state.dressEnabled && state.pouchesEnabled && step >= 12,
    staffEnabled: state.enabled && state.staffEnabled && step >= 20,
  };

  if (
    !effectiveState.enabled ||
    (!effectiveState.hatEnabled &&
      !effectiveState.capeEnabled &&
      !effectiveState.dressEnabled &&
      !effectiveState.staffEnabled)
  ) {
    for (const k of outfit.partOrder) outfit.parts[k].visible = false;
    return outfit;
  }

  // 1. Measure key procedural landmarks directly from headData
  const verts = headData.verts;
  const tris = headData.tris;
  const triZones = headData.triZones;
  const V = verts.length;
  const F = tris.length;

  let crownY = -Infinity;
  let floorY = Infinity;
  let headMinX = Infinity;
  let headMaxX = -Infinity;
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    if (v.y < floorY) floorY = v.y;
    if (Math.abs(v.x) < 28 && v.y < 52 && v.y > crownY) crownY = v.y;
  }
  if (!Number.isFinite(crownY)) crownY = 40.4;
  if (!Number.isFinite(floorY)) floorY = -430.0;

  const legLenScale = lerp(0.88, 1.14, params.legLength);
  const shScale = lerp(0.84, 1.16, params.shoulderWidth);
  const armScale = lerp(0.88, 1.14, params.armLength);
  const eyeY = headData.eyeCenterL[1];
  const warp = createCoordWarp(crownY, eyeY, legLenScale);

  // Classify vertices by zone so arms/legs never pollute torso/shoulder raycasts
  const vArmFlag = new Int8Array(V);
  const vTorsoFlag = new Uint8Array(V);
  const vLegFlag = new Uint8Array(V);

  // Centroids for live joints in procedural space
  let neckSumX = 0, neckSumY = 0, neckSumZ = 0, neckCnt = 0;
  let handLSumX = 0, handLSumY = 0, handLSumZ = 0, handLCnt = 0;
  let handRSumX = 0, handRSumY = 0, handRSumZ = 0, handRCnt = 0;
  let wristLSumX = 0, wristLSumY = 0, wristLSumZ = 0, wristLCnt = 0;
  let wristRSumX = 0, wristRSumY = 0, wristRSumZ = 0, wristRCnt = 0;
  let elbowLSumX = 0, elbowLSumY = 0, elbowLSumZ = 0, elbowLCnt = 0;
  let elbowRSumX = 0, elbowRSumY = 0, elbowRSumZ = 0, elbowRCnt = 0;
  let shLSumX = 0, shLSumY = 0, shLSumZ = 0, shLCnt = 0;
  let shRSumX = 0, shRSumY = 0, shRSumZ = 0, shRCnt = 0;
  let kneeLSumX = 0, kneeLSumY = 0, kneeLSumZ = 0, kneeLCnt = 0;
  let kneeRSumX = 0, kneeRSumY = 0, kneeRSumZ = 0, kneeRCnt = 0;
  let headZSum = 0, headZCnt = 0;

  for (let fi = 0; fi < F; fi++) {
    const z = triZones[fi];
    const [a, b, c] = tris[fi];
    const va = verts[a], vb = verts[b], vc = verts[c];
    const cx = (va.x + vb.x + vc.x) / 3;
    const cy = (va.y + vb.y + vc.y) / 3;
    const cz = (va.z + vb.z + vc.z) / 3;

    if (isArmZone(z)) {
      if (z === 'upperArm') {
        // Keep shoulder-to-upper-arm seam clean: vertices beyond lateral acromion are arm!
        for (const vi of [a, b, c]) {
          if (Math.abs(verts[vi].x) > 30.5 * shScale) {
            vArmFlag[vi] = verts[vi].x >= 0 ? 1 : -1;
          }
        }
      } else {
        for (const vi of [a, b, c]) {
          vArmFlag[vi] = verts[vi].x >= 0 ? 1 : -1;
        }
      }
    } else if (z === 'shoulder') {
      for (const vi of [a, b, c]) {
        if (Math.abs(verts[vi].x) > 30.5 * shScale) {
          vArmFlag[vi] = verts[vi].x >= 0 ? 1 : -1;
        } else {
          vTorsoFlag[vi] = 1;
        }
      }
      if (Math.abs(cx) > 22 * shScale) {
        if (cx >= 0) {
          shLSumX += cx; shLSumY += cy; shLSumZ += cz; shLCnt++;
        } else {
          shRSumX += cx; shRSumY += cy; shRSumZ += cz; shRCnt++;
        }
      }
    } else if (isLegZone(z)) {
      for (const vi of [a, b, c]) vLegFlag[vi] = 1;
    } else {
      for (const vi of [a, b, c]) vTorsoFlag[vi] = 1;
    }

    if (z === 'neck') {
      neckSumX += cx; neckSumY += cy; neckSumZ += cz; neckCnt++;
    } else if (z === 'cranium' || z === 'cheekJaw' || z === 'eyeLoop') {
      for (const vi of [a, b, c]) {
        if (verts[vi].x < headMinX) headMinX = verts[vi].x;
        if (verts[vi].x > headMaxX) headMaxX = verts[vi].x;
      }
      headZSum += cz; headZCnt++;
    } else if (z === 'elbow') {
      if (cx >= 0) { elbowLSumX += cx; elbowLSumY += cy; elbowLSumZ += cz; elbowLCnt++; }
      else { elbowRSumX += cx; elbowRSumY += cy; elbowRSumZ += cz; elbowRCnt++; }
    } else if (z === 'forearm' && Math.abs(cx) > (88 * armScale)) {
      if (cx >= 0) { wristLSumX += cx; wristLSumY += cy; wristLSumZ += cz; wristLCnt++; }
      else { wristRSumX += cx; wristRSumY += cy; wristRSumZ += cz; wristRCnt++; }
    } else if (z === 'hand') {
      // Weight palm region (closer to wrist than fingertips) cleanly for natural staff grip!
      if (cx >= 0) { handLSumX += cx; handLSumY += cy; handLSumZ += cz; handLCnt++; }
      else { handRSumX += cx; handRSumY += cy; handRSumZ += cz; handRCnt++; }
    } else if (z === 'thigh' && cy < -280) {
      if (cx >= 0) { kneeLSumX += cx; kneeLSumY += cy; kneeLSumZ += cz; kneeLCnt++; }
      else { kneeRSumX += cx; kneeRSumY += cy; kneeRSumZ += cz; kneeRCnt++; }
    }
  }

  // 2. Build / reuse canonical MeshShell mapped from procedural vertices
  let canonShell = ctx.canonShell;
  if (!canonShell || canonShell.verts.length !== V || canonShell.faces.length !== F) {
    const canonVerts: Vertex3D[] = new Array(V);
    for (let i = 0; i < V; i++) {
      canonVerts[i] = { x: 0, y: 0, z: 0, sym: verts[i].sym };
    }
    ctx.canonVerts = canonVerts;
    const zeroN = new Float32Array(V * 3);
    const zeroF = new Float32Array(F * 3);
    canonShell = {
      verts: canonVerts,
      faces: headData.rawMesh.faces,
      restX: new Float32Array(V),
      restY: new Float32Array(V),
      restZ: new Float32Array(V),
      restNorms: zeroN,
      vNorms: zeroN,
      fNorms: zeroF,
      fSmoothNorm: zeroF,
      fCenters: zeroF,
      fCavity: new Float32Array(F),
      vRebuildHeat: new Float32Array(V),
      px: new Float32Array(V),
      py: new Float32Array(V),
      pz: new Float32Array(V),
      rig: createMinimalRig(V, F),
      preserveRestGeometry: false,
      customSoloBust: false,
      isChildProportion: false,
    };
    ctx.canonShell = canonShell;
    // Invalidate outfit body cache when topology V/F changes across steps
    outfit._cache = null;
  } else {
    canonShell.faces = headData.rawMesh.faces;
  }

  // Populate mapped canonical vertex coordinates & rig weights
  const rig = canonShell.rig;
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const yc = mapYProcToCanon(v.y, warp);
    const zc = v.z + evalDz(v.y, warp);
    const cv = canonShell.verts[i];
    cv.x = v.x;
    cv.y = yc;
    cv.z = zc;
    cv.sym = v.sym;
    canonShell.restX[i] = v.x;
    canonShell.restY[i] = yc;
    canonShell.restZ[i] = zc;

    rig.armSide[i] = vArmFlag[i];
    rig.legWeight[i] = vLegFlag[i] === 1 && vTorsoFlag[i] === 0 ? 1.0 : 0.0;
  }

  // Populate liveRigPose in canonical coordinates
  const neckProc: Vec3 = neckCnt > 0
    ? [neckSumX / neckCnt, neckSumY / neckCnt, neckSumZ / neckCnt]
    : [0, -40, -7];
  // Slightly elevate headCenter & offset Z back so the crumpled hat seats cleanly over deep anime occiput & temples
  const headCenterProc: Vec3 = [0, eyeY + 6.6, headZCnt > 0 ? clamp(headZSum / headZCnt, -7.5, -2.0) : -4.8];
  const headTopProc: Vec3 = [0, crownY + 3.2, -2.5];
  const kneeLProc: Vec3 = kneeLCnt > 0
    ? [kneeLSumX / kneeLCnt, kneeLSumY / kneeLCnt, kneeLSumZ / kneeLCnt]
    : [19, -196 - 112 * legLenScale, -7];
  const kneeRProc: Vec3 = kneeRCnt > 0
    ? [kneeRSumX / kneeRCnt, kneeRSumY / kneeRCnt, kneeRSumZ / kneeRCnt]
    : [-19, -196 - 112 * legLenScale, -7];

  const toCanonVec = (pt: Vec3): Vec3 => [
    pt[0],
    mapYProcToCanon(pt[1], warp),
    pt[2] + evalDz(pt[1], warp),
  ];

  const shLProc: Vec3 = shLCnt > 0 ? [shLSumX / shLCnt, shLSumY / shLCnt, shLSumZ / shLCnt] : [35 * shScale, -68, -6];
  const shRProc: Vec3 = shRCnt > 0 ? [shRSumX / shRCnt, shRSumY / shRCnt, shRSumZ / shRCnt] : [-35 * shScale, -68, -6];
  const elLProc: Vec3 = elbowLCnt > 0 ? [elbowLSumX / elbowLCnt, elbowLSumY / elbowLCnt, elbowLSumZ / elbowLCnt] : [102, -79, -8];
  const elRProc: Vec3 = elbowRCnt > 0 ? [elbowRSumX / elbowRCnt, elbowRSumY / elbowRCnt, elbowRSumZ / elbowRCnt] : [-102, -79, -8];
  const handLProc: Vec3 = handLCnt > 0 ? [handLSumX / handLCnt, handLSumY / handLCnt, handLSumZ / handLCnt] : [182, -88, 4];
  const handRProc: Vec3 = handRCnt > 0 ? [handRSumX / handRCnt, handRSumY / handRCnt, handRSumZ / handRCnt] : [-182, -88, 4];
  const wrLProc: Vec3 = handLCnt > 0 && elbowLCnt > 0
    ? [lerp(elLProc[0], handLProc[0], 0.72), lerp(elLProc[1], handLProc[1], 0.72), lerp(elLProc[2], handLProc[2], 0.72)]
    : (wristLCnt > 0 ? [wristLSumX / wristLCnt, wristLSumY / wristLCnt, wristLSumZ / wristLCnt] : [160, -85, -5]);
  const wrRProc: Vec3 = handRCnt > 0 && elbowRCnt > 0
    ? [lerp(elRProc[0], handRProc[0], 0.72), lerp(elRProc[1], handRProc[1], 0.72), lerp(elRProc[2], handRProc[2], 0.72)]
    : (wristRCnt > 0 ? [wristRSumX / wristRCnt, wristRSumY / wristRCnt, wristRSumZ / wristRCnt] : [-160, -85, -5]);

  const hipWidthScale = lerp(0.88, 1.15, params.hipWidth);
  const hipLProc: Vec3 = [22 * hipWidthScale, -198, -4];
  const hipRProc: Vec3 = [-22 * hipWidthScale, -198, -4];

  const livePose: LiveRigPoseSnapshot = {
    pelvis: [0, mapYProcToCanon(-182, warp), -5],
    waist: [0, mapYProcToCanon(-134, warp), 0],
    chest: [0, mapYProcToCanon(-92.8, warp), 2],
    neck: toCanonVec(neckProc),
    head: toCanonVec(headCenterProc),
    headTop: toCanonVec(headTopProc),
    shL: toCanonVec(shLProc),
    elL: toCanonVec(elLProc),
    wrL: toCanonVec(wrLProc),
    handL: toCanonVec(handLProc),
    shR: toCanonVec(shRProc),
    elR: toCanonVec(elRProc),
    wrR: toCanonVec(wrRProc),
    handR: toCanonVec(handRProc),
    hipL: toCanonVec(hipLProc),
    kneeL: toCanonVec(kneeLProc),
    ankleL: [20, -385, -10],
    toeL: [21, -412, 16],
    hipR: toCanonVec(hipRProc),
    kneeR: toCanonVec(kneeRProc),
    ankleR: [-20, -385, -10],
    toeR: [-21, -412, 16],
    hasHat: false,
    hatDetached: false,
    hatPivot: [0, 178, -2],
    hasStaff: false,
    staffBase: [0, -412, 0],
    staffGrip: [0, -100, 0],
    staffTop: [0, 160, 0],
    fingersL: [],
    fingersR: [],
  };
  canonShell.liveRigPose = livePose;

  // Force body cache refresh with latest landmarks
  outfit._cache = null;

  // 3. Run the adaptive Mage Outfit solver in canonical space
  // Disable staff inside canonical pass so we can stamp it directly at the holding hand in procedural space
  const canonState: MageOutfitLayerState = {
    ...effectiveState,
    staffEnabled: false,
  };
  updateMageOutfitPose(
    outfit,
    canonShell,
    'idle',
    0,
    CANON_MORPHS,
    CANON_SKIN,
    CANON_HAIR,
    CANON_FACE_POSE,
    canonState
  );

  // 4. Inverse-map adaptive surfaces (dress, petticoat, cape, hat, belt, pouches, clasps) from canonical -> procedural space
  const mapBufCanonToProc = (pos: Float32Array, count: number) => {
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const yc = pos[i3 + 1];
      if (yc < -900) continue; // hidden sentinel (-9999)
      const yp = mapYCanonToProc(yc, warp);
      pos[i3 + 1] = yp;
      pos[i3 + 2] -= evalDz(yp, warp);
    }
  };

  // Helper: guarantee minimum radial clearance against live procedural torso vertices
  // Prevents bust apex, shoulder blades, clavicles, or hip curves from ever poking through fitted cloth!
  const torsoSkinSamplesFlat = ctx.torsoSkinSamplesFlat;
  torsoSkinSamplesFlat.length = 0;
  for (let i = 0; i < V; i++) {
    if (vTorsoFlag[i] === 1 && vArmFlag[i] === 0 && vLegFlag[i] === 0) {
      const vt = verts[i];
      if (vt.y <= -46 && vt.y >= -210) {
        torsoSkinSamplesFlat.push(vt.x, vt.y, vt.z);
      }
    }
  }

  if (effectiveState.dressEnabled) {
    mapBufCanonToProc(outfit.parts.dress.pos, outfit.parts.dress.vertCount);
    // Snug skin-hugging bodice & waist clearance matching clothLayer.ts
    enforceTorsoClearanceFlat(
      outfit.parts.dress.pos,
      0,
      Math.min(outfit.parts.dress.vertCount, layout.dressCols * 10),
      1.55,
      torsoSkinSamplesFlat
    );
    mapBufCanonToProc(outfit.parts.petticoat.pos, outfit.parts.petticoat.vertCount);
    // Belt + 3 Pouches inside leatherWood (before lwStaffStart)
    mapBufCanonToProc(outfit.parts.leatherWood.pos, layout.lwStaffStart);
    // Belt buckle (metal verts 6..11)
    mapBufCanonToProc(outfit.parts.metal.pos.subarray(6 * 3, 12 * 3), 6);
    compensateAccessoryRangeAspect(outfit.parts.metal.pos, 6, 6, warp);

    if (effectiveState.pouchesEnabled) {
      for (const [start, count] of layout.pouchLeatherRanges) {
        compensateAccessoryRangeAspect(outfit.parts.leatherWood.pos, start, count, warp);
      }
      for (const [start, count] of layout.pouchGlassRanges) {
        mapBufCanonToProc(
          outfit.parts.crystal.pos.subarray(start * 3, (start + count) * 3),
          count
        );
        compensateAccessoryRangeAspect(outfit.parts.crystal.pos, start, count, warp);
      }
    }
  }

  if (effectiveState.capeEnabled) {
    mapBufCanonToProc(outfit.parts.cape.pos, outfit.parts.cape.vertCount);
    enforceTorsoClearanceFlat(
      outfit.parts.cape.pos,
      layout.capeCols * 2,
      outfit.parts.cape.vertCount,
      2.9,
      torsoSkinSamplesFlat
    );
    // Collar brooch (metal verts 0..5)
    mapBufCanonToProc(outfit.parts.metal.pos.subarray(0, 6 * 3), 6);
    compensateAccessoryRangeAspect(outfit.parts.metal.pos, 0, 6, warp);
  }

  // Build live body, arm, bust & thigh capsule colliders in procedural world space
  // so light Verlet cloth (cape + skirt) wraps, slides, and folds around ALL limbs in ANY pose!
  const colliders = ctx.colliders;
  colliders.length = 0;

  const bustScale = lerp(0.75, 1.32, params.bustSize);
  const waistScale = lerp(1.12, 0.84, params.waistSlim);
  const thighScale = lerp(0.86, 1.24, params.thighFullness);
  const bustApexZ = lerp(16.0, 26.5, params.bustSize);
  const flowAmt = clamp(state.flow, 0, 1);

  // 1. Neck & Head capsules (collar stays clear of chin/jaw)
  colliders.push(
    { ax: neckProc[0], ay: neckProc[1] + 6, az: neckProc[2], bx: neckProc[0], by: neckProc[1] - 12, bz: neckProc[2], rA: 12.5, rB: 14.5, bias: 'none', tag: 'head' },
    { ax: 0, ay: eyeY + 8, az: -4, bx: 0, by: eyeY - 14, bz: -3, rA: 21.5, rB: 17.5, bias: 'none', tag: 'head' }
  );

  // 2. Torso, Chest, Clavicles, Scapulae, Waist & Pelvis colliders
  colliders.push(
    { ax: -22 * shScale, ay: -59, az: -4.0, bx: 22 * shScale, by: -59, bz: -4.0, rA: 14.5, rB: 14.5, bias: 'up', tag: 'torso' },
    // Front clavicle / upper-pectoral shelf capsules prevent capelet clipping at front shoulders
    { ax: 11 * shScale, ay: -66, az: 3.5, bx: 24 * shScale, by: -64, bz: -1.5, rA: 14.5, rB: 13.5, bias: 'up', tag: 'torso' },
    { ax: -11 * shScale, ay: -66, az: 3.5, bx: -24 * shScale, by: -64, bz: -1.5, rA: 14.5, rB: 13.5, bias: 'up', tag: 'torso' },
    { ax: 0, ay: -64, az: -0.5, bx: 0, by: -116, bz: -2.5, rA: 24.0 * shScale, rB: 19.5 * waistScale, bias: 'back', tag: 'torso' },
    { ax: 0, ay: -120, az: -3.5, bx: 0, by: -188, bz: -5.5, rA: 20.5 * waistScale, rB: 28.5 * hipWidthScale, bias: 'back', tag: 'torso' },
    // Left & Right Bust spheres keep front lapels/cloth clear of chest
    { ax: 13.5, ay: -91, az: bustApexZ - 6.0, bx: 13.5, by: -91, bz: bustApexZ - 6.0, rA: 13.5 * bustScale, rB: 13.5 * bustScale, bias: 'none', tag: 'torso' },
    { ax: -13.5, ay: -91, az: bustApexZ - 6.0, bx: -13.5, by: -91, bz: bustApexZ - 6.0, rA: 13.5 * bustScale, rB: 13.5 * bustScale, bias: 'none', tag: 'torso' }
  );

  // 3. Left & Right Arm Capsules (shoulder -> elbow -> wrist -> hand) active in ALL poses!
  //    Guarantees arms NEVER pierce the cape or skirt in T-pose, dual raise, or Palma Alto.
  const shCoreL: Vec3 = [lerp(shLProc[0], elLProc[0], 0.08), lerp(shLProc[1], elLProc[1], 0.08), lerp(shLProc[2], elLProc[2], 0.08)];
  const shCoreR: Vec3 = [lerp(shRProc[0], elRProc[0], 0.08), lerp(shRProc[1], elRProc[1], 0.08), lerp(shRProc[2], elRProc[2], 0.08)];
  colliders.push(
    { ax: shCoreL[0], ay: shCoreL[1], az: shCoreL[2], bx: elLProc[0], by: elLProc[1], bz: elLProc[2], rA: 11.2, rB: 10.6, bias: 'up', tag: 'arm' },
    { ax: elLProc[0], ay: elLProc[1], az: elLProc[2], bx: wrLProc[0], by: wrLProc[1], bz: wrLProc[2], rA: 10.4, rB: 8.6, bias: 'up', tag: 'arm' },
    { ax: wrLProc[0], ay: wrLProc[1], az: wrLProc[2], bx: handLProc[0], by: handLProc[1], bz: handLProc[2], rA: 8.4, rB: 9.2, bias: 'up', tag: 'arm' },
    { ax: shCoreR[0], ay: shCoreR[1], az: shCoreR[2], bx: elRProc[0], by: elRProc[1], bz: elRProc[2], rA: 11.2, rB: 10.6, bias: 'up', tag: 'arm' },
    { ax: elRProc[0], ay: elRProc[1], az: elRProc[2], bx: wrRProc[0], by: wrRProc[1], bz: wrRProc[2], rA: 10.4, rB: 8.6, bias: 'up', tag: 'arm' },
    { ax: wrRProc[0], ay: wrRProc[1], az: wrRProc[2], bx: handRProc[0], by: handRProc[1], bz: handRProc[2], rA: 8.4, rB: 9.2, bias: 'up', tag: 'arm' }
  );

  // 4. Left & Right Thigh Capsules (hip -> knee) for skirt & lower cape
  colliders.push(
    { ax: hipLProc[0], ay: hipLProc[1], az: hipLProc[2], bx: kneeLProc[0], by: kneeLProc[1], bz: kneeLProc[2], rA: 20.5 * thighScale, rB: 14.5, bias: 'none', tag: 'thigh' },
    { ax: hipRProc[0], ay: hipRProc[1], az: hipRProc[2], bx: kneeRProc[0], by: kneeRProc[1], bz: kneeRProc[2], rA: 20.5 * thighScale, rB: 14.5, bias: 'none', tag: 'thigh' }
  );

  // Detect major pose/topology jump vs smooth slider scrub
  const poseSig = `${step}_${params.leftArmRaise.toFixed(2)}_${params.rightArmRaise.toFixed(2)}_${params.leftElbowBend.toFixed(2)}_${params.rightElbowBend.toFixed(2)}_${params.shoulderWidth.toFixed(2)}_${params.bustSize.toFixed(2)}_${params.waistSlim.toFixed(2)}_${params.hipWidth.toFixed(2)}_${state.flow.toFixed(2)}_${state.volume.toFixed(2)}`;
  const prevSig = ctx.lastPoseSig;
  ctx.lastPoseSig = poseSig;
  const hardReset = prevSig === '' || Number(prevSig.split('_')[0]) !== step;

  // Populate Verlet weights & anchors for Cape (cols=48, rows=20)
  if (effectiveState.capeEnabled) {
    const { capeCols, capeRows } = layout;
    const invM = ctx.capeInvMass;
    const teth = ctx.capeTether;
    const zTag = ctx.capeZoneTag;

    for (let r = 0; r < capeRows; r++) {
      const tDown = r >= 3 ? (r - 3) / (capeRows - 4) : 0;
      for (let c = 0; c < capeCols; c++) {
        const idx = r * capeCols + c;
        const u = c / (capeCols - 1);
        const distBack = Math.abs(u - 0.5) * 2; // 0 = center back, 1 = front V edges
        const isFrontClasp = r <= 4 && distBack > 0.90;

        if (r <= 2 || isFrontClasp) {
          invM[idx] = 0;
          teth[idx] = 0;
        } else if (r === 3) {
          // Soft collar-base seam yields gently so shoulder capelet never pinches into a sharp ridge
          invM[idx] = 0.14;
          teth[idx] = 0.55;
        } else {
          // Light free cloth weight growing smoothly from collarbone/clavicle seam downward
          invM[idx] = lerp(0.28, 1.0, Math.pow(tDown, 0.72));
          // Shape memory holds short tailored flare off the skirt on low flow:
          const upperShape = r <= 6
            ? lerp(0.50, 0.22, r / 6)
            : lerp(0.26, 0.08, tDown) * (1 - flowAmt * 0.75) + 0.05;
          teth[idx] = upperShape;
        }

        // Zone tag guides collision normals: 1 = shoulder/front capelet (drape OVER arm), 2 = back cape (drape BEHIND arms/torso/skirt)
        zTag[idx] = distBack < 0.38 && r >= 6 ? 2 : 1;
      }
    }

    syncVerletClothAnchors(ctx.capeCloth, outfit.parts.cape.pos, 0, invM, teth, zTag, hardReset);

    // Warm-settle immediately so initial render & preset jumps have ZERO arm penetration on frame 1!
    const settleSteps = hardReset ? 34 : 14;
    const capeGravity = -lerp(360, 260, state.flow);
    for (let s = 0; s < settleSteps; s++) {
      stepVerletCloth(ctx.capeCloth, colliders, 0.016, {
        gravity: capeGravity,
        damping: hardReset ? 0.85 : 0.90,
        iterations: 7,
      });
    }
    copyVerletToBuffer(ctx.capeCloth, outfit.parts.cape.pos, 0);
    enforceTorsoClearanceFlat(
      outfit.parts.cape.pos,
      capeCols * 2,
      outfit.parts.cape.vertCount,
      2.9,
      torsoSkinSamplesFlat,
      ctx.capeCloth
    );
    ctx.capeCloth.awakeFrames = 14;
  }

  // Populate Verlet weights & anchors for Skirt (dress rows 9..23)
  if (effectiveState.dressEnabled) {
    const { dressCols, dressRows } = layout;
    const skirtStartRow = 9;
    const skirtRows = dressRows - skirtStartRow;
    const invM = ctx.skirtInvMass;
    const teth = ctx.skirtTether;
    const zTag = ctx.skirtZoneTag;

    ctx.skirtBaseY = outfit.parts.dress.pos[(skirtStartRow * dressCols) * 3 + 1];
    ctx.skirtHemY = outfit.parts.dress.pos[((dressRows - 1) * dressCols) * 3 + 1];

    for (let sr = 0; sr < skirtRows; sr++) {
      const st = sr / (skirtRows - 1);
      for (let c = 0; c < dressCols; c++) {
        const idx = sr * dressCols + c;
        if (sr <= 1) {
          invM[idx] = 0; // Pinned cleanly under waist belt
          teth[idx] = 0;
        } else {
          invM[idx] = lerp(0.25, 0.95, st);
          teth[idx] = lerp(0.22, 0.035, st); // Preserves pleated flared silhouette while letting cloth bounce & drape!
        }
        zTag[idx] = 0;
      }
    }

    syncVerletClothAnchors(
      ctx.skirtCloth,
      outfit.parts.dress.pos,
      skirtStartRow * dressCols,
      invM,
      teth,
      zTag,
      hardReset
    );
    const settleSteps = hardReset ? 22 : 10;
    for (let s = 0; s < settleSteps; s++) {
      stepVerletCloth(ctx.skirtCloth, colliders, 0.016, {
        gravity: -220,
        damping: 0.87,
        iterations: 5,
      });
    }
    copyVerletToBuffer(ctx.skirtCloth, outfit.parts.dress.pos, skirtStartRow * dressCols);
    ctx.skirtCloth.awakeFrames = 14;
  }

  if (effectiveState.hatEnabled) {
    mapBufCanonToProc(outfit.parts.hat.pos, outfit.parts.hat.vertCount);
    // Hat studs (metal verts 12..35)
    mapBufCanonToProc(outfit.parts.metal.pos.subarray(12 * 3, 36 * 3), 24);

    // Ensure cranium skull vertices never poke out of the witch hat crown or inner brim root
    const skullSamples: Array<{ x: number; y: number; z: number }> = [];
    for (let fi = 0; fi < F; fi++) {
      if (triZones[fi] !== 'cranium') continue;
      for (const vi of tris[fi]) {
        const vt = verts[vi];
        if (vt.y >= 12) skullSamples.push(vt);
      }
    }
    const hatPos = outfit.parts.hat.pos;
    const hatCols = 52;
    const hatRows = 28;
    const hatCenterZ = -3.8;
    for (let r = 0; r < hatRows - 3; r++) {
      // Skip outer floppy brim rim (r=2..8) which already extends well beyond head
      if (r >= 2 && r <= 8) continue;
      for (let c = 0; c < hatCols; c++) {
        const i3 = (r * hatCols + c) * 3;
        const hx = hatPos[i3];
        const hy = hatPos[i3 + 1];
        const hz = hatPos[i3 + 2];
        const hR = Math.hypot(hx, hz - hatCenterZ);
        if (hR < 1e-3) continue;
        const hAng = Math.atan2(hz - hatCenterZ, hx);
        let maxReqR = hR;
        for (let s = 0; s < skullSamples.length; s++) {
          const sv = skullSamples[s];
          const dy = Math.abs(sv.y - hy);
          if (dy > 8.5) continue;
          const sr = Math.hypot(sv.x, sv.z - hatCenterZ);
          const sAng = Math.atan2(sv.z - hatCenterZ, sv.x);
          let dAng = Math.abs(sAng - hAng);
          if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
          if (dAng > 0.36) continue;
          const target = sr + 2.8;
          if (target > maxReqR) maxReqR = target;
        }
        if (maxReqR > hR) {
          const sc = maxReqR / hR;
          hatPos[i3] = hx * sc;
          hatPos[i3 + 2] = hatCenterZ + (hz - hatCenterZ) * sc;
        }
      }
    }
  }

  // 5. Place the Twisted Wooden Heart-Crystal Staff directly in procedural hand space (Step 20)
  const lwPos = outfit.parts.leatherWood.pos;
  const metalPos = outfit.parts.metal.pos;
  const crysPos = outfit.parts.crystal.pos;

  if (effectiveState.staffEnabled) {
    // Prefer Left Hand (+X, screen right) matching Maga illustration & keeping clear of -X 3D reference!
    // If +X is raised overhead while -X is lowered, switch smoothly to Right Hand (-X).
    const useRightHand = params.leftArmRaise > 0.45 && params.rightArmRaise <= 0.45;
    const holdSide: 1 | -1 = useRightHand ? -1 : 1;
    const holdRaise = useRightHand ? params.rightArmRaise : params.leftArmRaise;
    const rawHand = useRightHand ? handRProc : handLProc;
    const rawWrist = useRightHand ? wrRProc : wrLProc;

    // Bias grip slightly back from fingertip average toward palm crease (-20% toward wrist, -2.5u palmar)
    const gripX = lerp(rawHand[0], rawWrist[0], 0.24);
    const gripY = lerp(rawHand[1], rawWrist[1], 0.24) - 2.2 * (1 - clamp(holdRaise, 0, 1));
    const gripZ = lerp(rawHand[2], rawWrist[2], 0.24) + 1.5;

    let sxDir = holdSide * 0.16;
    let syDir = 0.985;
    let szDir = 0.05;
    let staffScale = 1.03;

    if (holdRaise > 0.45) {
      // Palma Alto / both arms raised: cradle staff diagonally above shoulder like a triumphant cast pose
      sxDir = -holdSide * 0.72;
      syDir = 0.62;
      szDir = 0.30;
      staffScale = 0.88;
    }

    const dl = Math.hypot(sxDir, syDir, szDir) || 1;
    const sUp: Vec3 = [sxDir / dl, syDir / dl, szDir / dl];
    // Orthonormal sRight & sFwd
    let rSx = sUp[1] * 1 - sUp[2] * 0;
    let rSy = sUp[2] * 0 - sUp[0] * 1;
    let rSz = sUp[0] * 0 - sUp[1] * 0;
    const rLen = Math.hypot(rSx, rSy, rSz) || 1;
    rSx /= rLen; rSy /= rLen; rSz /= rLen;
    const sRight: Vec3 = [rSx, rSy, rSz];
    const sFwd: Vec3 = [
      sRight[1] * sUp[2] - sRight[2] * sUp[1],
      sRight[2] * sUp[0] - sRight[0] * sUp[2],
      sRight[0] * sUp[1] - sRight[1] * sUp[0],
    ];

    // Floor-kissing clamp when standing upright
    const floorTargetY = floorY + 2.0;
    let gripLift = 0;
    if (holdRaise <= 0.45) {
      const projectedBottomY = gripY + sUp[1] * (-324 * staffScale);
      if (projectedBottomY < floorTargetY) {
        gripLift = (floorTargetY - projectedBottomY) / Math.max(0.3, sUp[1]);
      } else if (projectedBottomY > floorTargetY + 18) {
        // Gently slide shaft slightly deeper in grip so base rests cleanly near ground
        gripLift = -Math.min(26, (projectedBottomY - (floorTargetY + 6)) / Math.max(0.3, sUp[1]));
      }
    }

    const anchorX = gripX + sUp[0] * gripLift;
    const anchorY = gripY + sUp[1] * gripLift;
    const anchorZ = gripZ + sUp[2] * gripLift;

    stampStaffTemplate(
      outfit._staffBasePos,
      lwPos,
      layout.lwStaffStart,
      anchorX, anchorY, anchorZ,
      sRight, sUp, sFwd,
      staffScale
    );
    stampStaffTemplate(
      outfit._staffMetalBasePos,
      metalPos,
      layout.metalStaffStart,
      anchorX, anchorY, anchorZ,
      sRight, sUp, sFwd,
      staffScale
    );
    stampStaffTemplate(
      outfit._staffCrystalBasePos,
      crysPos,
      layout.crysStaffStart,
      anchorX, anchorY, anchorZ,
      sRight, sUp, sFwd,
      staffScale
    );
  } else {
    for (let k = layout.lwStaffStart * 3; k < lwPos.length; k++) lwPos[k] = 0;
    for (let k = layout.metalStaffStart * 3; k < metalPos.length; k++) metalPos[k] = 0;
    for (let k = layout.crysStaffStart * 3; k < crysPos.length; k++) crysPos[k] = 0;
  }

  // Update part visibility accurately for the Three.js renderer
  outfit.parts.hat.visible = effectiveState.hatEnabled;
  outfit.parts.cape.visible = effectiveState.capeEnabled;
  outfit.parts.dress.visible = effectiveState.dressEnabled;
  outfit.parts.petticoat.visible = effectiveState.dressEnabled;
  outfit.parts.leatherWood.visible = effectiveState.dressEnabled || effectiveState.staffEnabled;
  outfit.parts.crystal.visible =
    effectiveState.staffEnabled || (effectiveState.dressEnabled && effectiveState.pouchesEnabled);
  outfit.parts.metal.visible =
    effectiveState.hatEnabled ||
    effectiveState.capeEnabled ||
    effectiveState.dressEnabled ||
    effectiveState.staffEnabled;

  // Recompute smooth vertex normals in procedural space for all visible parts
  for (const partName of outfit.partOrder) {
    const p = outfit.parts[partName];
    if (p.visible) recomputePartNormals(p);
  }

  return outfit;
}

/**
 * Advances live Verlet cloth physics for `cape` and `dress` skirt inside the RAF loop.
 * Returns true while cloth is still visibly settling (and updates vertex normals in-place),
 * or false once cloth energy drops cleanly to rest so SwiftShader/CPU sleeps at 0% overhead.
 */
export function stepProceduralMageOutfitCloth(
  ctx: ProceduralMageOutfitContext,
  dt: number,
  state: MageOutfitLayerState
): boolean {
  const { outfit, layout, capeCloth, skirtCloth, colliders } = ctx;
  if (!state.enabled) return false;

  let anyMoving = false;
  const flowAmt = clamp(state.flow, 0, 1);

  // 1. Step skirt cloth first so dress vertices are in their final simulated position
  if (outfit.parts.dress.visible && skirtCloth.initialized && skirtCloth.awakeFrames > 0) {
    const energy = stepVerletCloth(skirtCloth, colliders, dt, {
      gravity: -220,
      damping: 0.905,
      iterations: 5,
    });
    const skirtStartRow = 9;
    copyVerletToBuffer(skirtCloth, outfit.parts.dress.pos, skirtStartRow * layout.dressCols);
    recomputePartNormals(outfit.parts.dress);
    skirtCloth.awakeFrames -= 1;
    if (energy > 0.002 && skirtCloth.awakeFrames > 0) {
      anyMoving = true;
      // Keep cape cloth awake so cape drapes smoothly against swaying skirt
      if (capeCloth.awakeFrames < 4) capeCloth.awakeFrames = 4;
    } else if (energy <= 0.002) {
      skirtCloth.awakeFrames = 0;
    }
  }

  // 2. Step cape cloth and enforce clearance against the skirt
  if (outfit.parts.cape.visible && capeCloth.initialized && capeCloth.awakeFrames > 0) {
    const energy = stepVerletCloth(capeCloth, colliders, dt, {
      gravity: -lerp(360, 260, flowAmt),
      damping: 0.915,
      iterations: 6,
    });
    copyVerletToBuffer(capeCloth, outfit.parts.cape.pos, 0);
    enforceTorsoClearanceFlat(
      outfit.parts.cape.pos,
      layout.capeCols * 2,
      outfit.parts.cape.vertCount,
      2.9,
      ctx.torsoSkinSamplesFlat,
      capeCloth
    );
    recomputePartNormals(outfit.parts.cape);
    capeCloth.awakeFrames -= 1;
    if (energy > 0.002 && capeCloth.awakeFrames > 0) {
      anyMoving = true;
    } else if (energy <= 0.002) {
      capeCloth.awakeFrames = 0;
    }
  }

  return anyMoving;
}

