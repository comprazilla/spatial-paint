import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  SORA_V13_FRONT_ARM_STATIONS_MM,
  SORA_V13_FRONT_LEG_SPAN_MM,
  SORA_V13_FRONT_TORSO_HALFW_MM,
  SORA_V13_METRICS_MM,
  SORA_V13_SIDE_FOOT_PROFILE_MM,
  SORA_V13_SIDE_PROFILE_90_MM,
} from './soraV13MeasuredData';

export type Vec3 = [number, number, number];
export type RgbLin = [number, number, number];

const _tmpCol = new THREE.Color();

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1));
  return t * t * (3 - 2 * t);
}

export function hexLin(hex: string): RgbLin {
  _tmpCol.set(hex);
  return [_tmpCol.r, _tmpCol.g, _tmpCol.b];
}

export function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

export function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function vLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function triUnitNormal(pa: Vec3, pb: Vec3, pc: Vec3): Vec3 {
  return vNorm(vCross(vSub(pb, pa), vSub(pc, pa)));
}

export function triEquilateralQuality(pa: Vec3, pb: Vec3, pc: Vec3): number {
  const l1 = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  const l2 = Math.hypot(pc[0] - pb[0], pc[1] - pb[1], pc[2] - pb[2]);
  const l3 = Math.hypot(pa[0] - pc[0], pa[1] - pc[1], pa[2] - pc[2]);
  const sumSq = l1 * l1 + l2 * l2 + l3 * l3;
  if (sumSq < 1e-9) return 0;
  const c = vCross(vSub(pb, pa), vSub(pc, pa));
  const area2 = Math.hypot(c[0], c[1], c[2]);
  return (1.7320508 * area2) / sumSq;
}

export function edgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

// ============================================================================
// 1. CALIBRATED DUAL-POSE (PANEL 1 FRONTAL 0° + PANEL 2 LATERAL 90°) QUERIES
// ============================================================================
export const SORA_V13_NECK_WELD_Y_MM = SORA_V13_METRICS_MM.neckWeldYMm; // 1384.0 mm

export const SORA_V13_PALETTE = {
  skinLit: '#fff0e4',
  skinBase: SORA_V13_METRICS_MM.sampledPalette.skinChest, // '#fadfca'
  skinWarm: '#f6cfba',
  skinShade: '#e3b298',
  skinUnderChin: '#dca58c',
  skinBlush: '#ec9688',
  nailBase: '#fde4dc',
  lipUpper: '#e7998a',
  lipLower: '#f0ada2',
  lipSeam: '#8e4540',
  oralDark: '#4a1b20',
  oralMid: '#7d2f36',
  tongue: '#cc6468',
  teethLit: '#fbf7f4',
  inkBrow: '#322645',
  inkDark: '#1c1528',
  inkCrease: '#8a6258',
  inkSoft: '#5e4552',
  caruncle: '#e8a296',
  scleraLit: '#fcfbfa',
  scleraShade: '#dde2ee',
  pupil: '#1d1418',
  pupilRim: '#5a3216',
  irisTopDark: '#4e2a0e',
  irisMid: '#c8831c',
  irisBright: '#e8a938',
  irisGlow: '#f6cf58',
  catchlight: '#ffffff',
  catchlightWarm: '#fff7dc',
} as const;

export function sampleFrontTorsoHalfW(yMm: number): number {
  const tbl = SORA_V13_FRONT_TORSO_HALFW_MM;
  if (yMm <= tbl[0][0]) return tbl[0][1];
  const last = tbl[tbl.length - 1];
  if (yMm >= last[0]) return last[1];
  let idx = 0;
  while (idx < tbl.length - 2 && tbl[idx + 1][0] < yMm) idx++;
  const a = tbl[idx];
  const b = tbl[idx + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-4, b[0] - a[0]));
  return lerp(a[1], b[1], t);
}

export function sampleFrontLegSpan(yMm: number): { xIn: number; xOut: number } {
  const tbl = SORA_V13_FRONT_LEG_SPAN_MM;
  if (yMm <= tbl[0][0]) return { xIn: tbl[0][1], xOut: tbl[0][2] };
  const last = tbl[tbl.length - 1];
  if (yMm >= last[0]) return { xIn: last[1], xOut: last[2] };
  let idx = 0;
  while (idx < tbl.length - 2 && tbl[idx + 1][0] < yMm) idx++;
  const a = tbl[idx];
  const b = tbl[idx + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-4, b[0] - a[0]));
  return { xIn: lerp(a[1], b[1], t), xOut: lerp(a[2], b[2], t) };
}

export function sampleFrontArmStation(t01: number): {
  cx: number;
  cy: number;
  halfW: number;
} {
  const tbl = SORA_V13_FRONT_ARM_STATIONS_MM;
  const tc = clamp01(t01);
  if (tc <= tbl[0][0]) return { cx: tbl[0][1], cy: tbl[0][2], halfW: tbl[0][3] };
  const last = tbl[tbl.length - 1];
  if (tc >= last[0]) return { cx: last[1], cy: last[2], halfW: last[3] };
  let idx = 0;
  while (idx < tbl.length - 2 && tbl[idx + 1][0] < tc) idx++;
  const a = tbl[idx];
  const b = tbl[idx + 1];
  const u = clamp01((tc - a[0]) / Math.max(1e-4, b[0] - a[0]));
  return {
    cx: lerp(a[1], b[1], u),
    cy: lerp(a[2], b[2], u),
    halfW: lerp(a[3], b[3], u),
  };
}

export function sampleSideProfile90(yMm: number): {
  zFront: number;
  zBack: number;
  zCenter: number;
} {
  const tbl = SORA_V13_SIDE_PROFILE_90_MM;
  if (yMm <= tbl[0][0]) {
    return {
      zFront: tbl[0][1],
      zBack: tbl[0][2],
      zCenter: (tbl[0][1] + tbl[0][2]) * 0.5,
    };
  }
  const last = tbl[tbl.length - 1];
  if (yMm >= last[0]) {
    return {
      zFront: last[1],
      zBack: last[2],
      zCenter: (last[1] + last[2]) * 0.5,
    };
  }
  let idx = 0;
  while (idx < tbl.length - 2 && tbl[idx + 1][0] < yMm) idx++;
  const a = tbl[idx];
  const b = tbl[idx + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-4, b[0] - a[0]));
  const zFront = lerp(a[1], b[1], t);
  const zBack = lerp(a[2], b[2], t);
  return { zFront, zBack, zCenter: (zFront + zBack) * 0.5 };
}

export function sampleSideFootProfile90(yMm: number): {
  zFront: number;
  zBack: number;
} {
  const tbl = SORA_V13_SIDE_FOOT_PROFILE_MM;
  if (yMm <= tbl[0][0]) return { zFront: tbl[0][1], zBack: tbl[0][2] };
  const last = tbl[tbl.length - 1];
  if (yMm >= last[0]) return { zFront: last[1], zBack: last[2] };
  let idx = 0;
  while (idx < tbl.length - 2 && tbl[idx + 1][0] < yMm) idx++;
  const a = tbl[idx];
  const b = tbl[idx + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-4, b[0] - a[0]));
  return { zFront: lerp(a[1], b[1], t), zBack: lerp(a[2], b[2], t) };
}

/**
 * Shared 8-point bilateral neck weld collar at `Y = 1384.0 mm` calibrated directly
 * to Panel 1 neck-trapezius width + Panel 2 cervical depth (`Y = 1384..1405 mm`).
 * Both `headFace` and `bodySkin` share these exact vertices and analytical normal!
 */
const V13_NECK_COLLAR_HW = 45.0;
const V13_NECK_COLLAR_ZF = 56.0;
const V13_NECK_COLLAR_ZB = -47.0;
const V13_NECK_COLLAR_ZC = (V13_NECK_COLLAR_ZF + V13_NECK_COLLAR_ZB) * 0.5; // +4.5 mm

export function getSoraV13SharedNeckCollarCoords8(sgn: -1 | 1): [
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
] {
  const y = SORA_V13_NECK_WELD_Y_MM;
  const hw = V13_NECK_COLLAR_HW;
  const zC = V13_NECK_COLLAR_ZC;
  const hF = V13_NECK_COLLAR_ZF - zC;
  const hB = zC - V13_NECK_COLLAR_ZB;

  return [
    [0, y, zC + hF * 0.98], // 0: Anterior throat midline
    [sgn * hw * 0.42, y, zC + hF * 0.94], // 1: SCM medial ridge
    [sgn * hw * 0.80, y, zC + hF * 0.72], // 2: SCM anterolateral
    [sgn * hw * 1.00, y, zC + hF * 0.30], // 3: Lateral neck anterior wall
    [sgn * hw * 0.99, y, zC - hB * 0.34], // 4: Lateral neck posterior wall
    [sgn * hw * 0.78, y, zC - hB * 0.75], // 5: Posterolateral trapezius slope
    [sgn * hw * 0.40, y, zC - hB * 0.97], // 6: Paraspinal neck back
    [0, y, zC - hB * 0.94], // 7: Posterior cervical midline
  ];
}

export function evalSoraV13SharedNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const rx = V13_NECK_COLLAR_HW;
  const rz = (V13_NECK_COLLAR_ZF - V13_NECK_COLLAR_ZB) * 0.5;
  return vNorm([xMm / (rx * rx), 0.0042, (zMm - V13_NECK_COLLAR_ZC) / (rz * rz)]);
}

// ============================================================================
// 2. UNIVERSAL 80-BONE LAYOUT CALIBRATED TO V1.3 DUAL-POSE MEASUREMENTS
// ============================================================================
function mm3ToM(x: number, y: number, z: number): [number, number, number] {
  return [x * 0.001, y * 0.001, z * 0.001];
}

export interface FingerSpecMm {
  name: string;
  mcp: Vec3;
  pip: Vec3;
  dip: Vec3;
  tip: Vec3;
  halfW: number;
}

export function buildSoraV13HandFingerSpecsMm(sgn: -1 | 1): FingerSpecMm[] {
  const palmZ = 24.5;

  // Slender, graceful anime hand proportions calibrated to Panel 1 (`wr` ~ [309, 960]):
  // Compact palm (~74 mm wrist-to-MCP, ~52 mm knuckle width) + tapered articulated digits.
  const mkCurvedFinger = (
    name: string,
    mcpAbs: Vec3,
    tipAbs: Vec3,
    halfW: number,
    archZMm: number,
  ): FingerSpecMm => {
    const mcp: Vec3 = [sgn * mcpAbs[0], mcpAbs[1], mcpAbs[2]];
    const tip: Vec3 = [sgn * tipAbs[0], tipAbs[1], tipAbs[2]];
    return {
      name,
      mcp,
      pip: [lerp(mcp[0], tip[0], 0.41), lerp(mcp[1], tip[1], 0.41), lerp(mcp[2], tip[2], 0.42) + archZMm],
      dip: [lerp(mcp[0], tip[0], 0.72), lerp(mcp[1], tip[1], 0.72), lerp(mcp[2], tip[2], 0.74) + archZMm * 0.55],
      tip,
      halfW,
    };
  };

  // Thumb branches smoothly from radial-palmar thenar eminence (`~55 mm` MCP-to-tip)
  const thMcp: Vec3 = [sgn * 358.0, 922.0, palmZ + 3.2];
  const thTip: Vec3 = [sgn * 408.0, 898.0, palmZ + 6.4];
  const thPip: Vec3 = [lerp(thMcp[0], thTip[0], 0.45), lerp(thMcp[1], thTip[1], 0.45) + 1.2, lerp(thMcp[2], thTip[2], 0.46) + 1.4];
  const thDip: Vec3 = [lerp(thMcp[0], thTip[0], 0.74), lerp(thMcp[1], thTip[1], 0.74) + 0.6, lerp(thMcp[2], thTip[2], 0.75) + 0.8];

  return [
    {
      name: 'thumb',
      mcp: thMcp,
      pip: thPip,
      dip: thDip,
      tip: thTip,
      halfW: 5.1,
    },
    mkCurvedFinger('index', [365.0, 895.0, palmZ + 1.2], [408.0, 833.0, palmZ + 3.6], 4.7, 1.4),
    mkCurvedFinger('middle', [352.0, 886.0, palmZ + 0.6], [390.0, 812.0, palmZ + 2.4], 4.8, 1.5),
    mkCurvedFinger('ring', [339.0, 880.0, palmZ - 0.2], [363.0, 814.0, palmZ + 1.2], 4.5, 1.4),
    mkCurvedFinger('pinky', [327.0, 876.0, palmZ - 1.4], [335.0, 822.0, palmZ + 0.0], 4.1, 1.1),
  ];
}

export function buildSoraV13BoneLayout(): ProceduralV2BoneLayout {
  const m = SORA_V13_METRICS_MM;
  const eyeX = m.eyeFrontCenterMm[0];
  const eyeY = m.eyeFrontCenterMm[1];
  const eyeZ = m.headSideLandmarksMm.glabella[1] - 16.0;
  const lipY = m.mouthSlitFrontYMm;
  const lipZ = m.headSideLandmarksMm.lips[1];
  const chinY = m.chinFrontYMm;
  const sh = m.shoulderJointMm;
  const el = m.elbowJointMm;
  const wr = m.wristJointMm;

  const toRigFingers = (sgn: -1 | 1) =>
    buildSoraV13HandFingerSpecsMm(sgn).map((f) => ({
      name: f.name,
      mcp: mm3ToM(f.mcp[0], f.mcp[1], f.mcp[2]),
      pip: mm3ToM(f.pip[0], f.pip[1], f.pip[2]),
      dip: mm3ToM(f.dip[0], f.dip[1], f.dip[2]),
      tip: mm3ToM(f.tip[0], f.tip[1], f.tip[2]),
    }));

  const pelvisZ = sampleSideProfile90(900).zCenter;
  const spineZ = sampleSideProfile90(1050).zCenter;
  const chestZ = sampleSideProfile90(1255).zCenter;
  const kneeZ = sampleSideProfile90(490).zCenter;
  const ankleZ = sampleSideProfile90(100).zCenter;

  return {
    hips: mm3ToM(0, 910, pelvisZ),
    pelvisCenter: mm3ToM(0, 882, pelvisZ),
    spine: mm3ToM(0, 1045, spineZ),
    spine1: mm3ToM(0, 1148, spineZ),
    chest: mm3ToM(0, 1260, chestZ * 0.55),
    neck: mm3ToM(0, 1396, V13_NECK_COLLAR_ZC),
    head: mm3ToM(0, 1456, 22),
    jaw: mm3ToM(0, chinY + 18, 54),
    eyeL: mm3ToM(-eyeX, eyeY, eyeZ),
    eyeR: mm3ToM(eyeX, eyeY, eyeZ),
    eyelidUpL: mm3ToM(-eyeX, eyeY + 12, eyeZ + 8),
    eyelidUpR: mm3ToM(eyeX, eyeY + 12, eyeZ + 8),
    eyelidLoL: mm3ToM(-eyeX, eyeY - 11, eyeZ + 7),
    eyelidLoR: mm3ToM(eyeX, eyeY - 11, eyeZ + 7),
    upperLip: mm3ToM(0, lipY + 3, lipZ),
    lowerLip: mm3ToM(0, lipY - 4, lipZ - 1),
    mouthCornerL: mm3ToM(-m.mouthHalfWMm, lipY + 1, lipZ - 5),
    mouthCornerR: mm3ToM(m.mouthHalfWMm, lipY + 1, lipZ - 5),
    crown: mm3ToM(0, m.headSideLandmarksMm.crown[0], m.headSideLandmarksMm.crown[1]),
    hairBackMid: mm3ToM(0, 1540, m.headSideLandmarksMm.occiput[1]),
    hairBackTip: mm3ToM(0, 1420, -68),
    clavicleL: mm3ToM(-56, 1356, 24),
    clavicleR: mm3ToM(56, 1356, 24),
    shoulderL: mm3ToM(-(sh[0] + 2), 1294, 10),
    shoulderR: mm3ToM(sh[0] + 2, 1294, 10),
    elbowL: mm3ToM(-el[0], el[1], 8),
    elbowR: mm3ToM(el[0], el[1], 8),
    wristL: mm3ToM(-308, 960, 22),
    wristR: mm3ToM(308, 960, 22),
    fingersL: toRigFingers(-1),
    fingersR: toRigFingers(1),
    thighL: mm3ToM(-84, 855, pelvisZ),
    thighR: mm3ToM(84, 855, pelvisZ),
    shinL: mm3ToM(-65, 490, kneeZ),
    shinR: mm3ToM(65, 490, kneeZ),
    footL: mm3ToM(-54, 92, ankleZ),
    footR: mm3ToM(54, 92, ankleZ),
    heelL: mm3ToM(-54, 18, -42),
    heelR: mm3ToM(54, 18, -42),
    toeBaseL: mm3ToM(-55, 14, 120),
    toeBaseR: mm3ToM(55, 14, 120),
  };
}

// ============================================================================
// 3. TRUE 3D FACET-CAGE BUILDER & ADAPTIVE PN-HERMITE BOTSCH-KOBBELT REMESHER
// ============================================================================
export interface SculptPt3 {
  p: Vec3;
  pin?: boolean;
}

export interface RawSculptTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  pinA?: boolean;
  pinB?: boolean;
  pinC?: boolean;
  group: number;
  noRemesh?: boolean;
}

export function sp(x: number, y: number, z: number, pin = false): SculptPt3 {
  return { p: [x, y, z], pin };
}

export function createSculptCageBuilder() {
  const tris: RawSculptTri[] = [];

  const paintTri = (
    A: SculptPt3,
    B: SculptPt3,
    C: SculptPt3,
    group: number,
    outHint: Vec3,
    noRemesh = false,
  ) => {
    const d1 = vSub(B.p, A.p);
    const d2 = vSub(C.p, A.p);
    const cross = vCross(d1, d2);
    const area2 = Math.hypot(cross[0], cross[1], cross[2]);
    if (area2 < 1e-5) return;
    const flip = vDot(cross, outHint) < 0;
    const pB = flip ? C : B;
    const pC = flip ? B : C;
    tris.push({
      a: [A.p[0], A.p[1], A.p[2]],
      b: [pB.p[0], pB.p[1], pB.p[2]],
      c: [pC.p[0], pC.p[1], pC.p[2]],
      pinA: A.pin,
      pinB: pB.pin,
      pinC: pC.pin,
      group,
      noRemesh,
    });
  };

  const paintFacet = (
    A: SculptPt3,
    B: SculptPt3,
    C: SculptPt3,
    D: SculptPt3,
    group: number,
    outHint: Vec3,
    diagAC = true,
    noRemesh = false,
  ) => {
    if (diagAC) {
      paintTri(A, B, C, group, outHint, noRemesh);
      paintTri(A, C, D, group, outHint, noRemesh);
    } else {
      paintTri(A, B, D, group, outHint, noRemesh);
      paintTri(B, C, D, group, outHint, noRemesh);
    }
  };

  const paintOpenChainBand = (
    upperChain: ReadonlyArray<SculptPt3>,
    lowerChain: ReadonlyArray<SculptPt3>,
    centerUpper: Vec3,
    centerLower: Vec3,
    group: number,
  ) => {
    const count = Math.min(upperChain.length, lowerChain.length);
    for (let k = 0; k < count - 1; k++) {
      const A = upperChain[k];
      const B = upperChain[k + 1];
      const C = lowerChain[k + 1];
      const D = lowerChain[k];
      const quadMid: Vec3 = [
        (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
        (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
        (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
      ];
      const axisMid = vLerp(centerUpper, centerLower, 0.5);
      let hint = vSub(quadMid, axisMid);
      if (Math.hypot(hint[0], hint[1], hint[2]) < 1e-3) {
        hint = [0, 0, 1];
      }
      const dAC = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]);
      const dBD = Math.hypot(D.p[0] - B.p[0], D.p[1] - B.p[1], D.p[2] - B.p[2]);
      paintFacet(A, B, C, D, group, hint, dAC <= dBD);
    }
  };

  const paintClosedContourBand = (
    upperOct: ReadonlyArray<SculptPt3>,
    lowerOct: ReadonlyArray<SculptPt3>,
    centerUpper: Vec3,
    centerLower: Vec3,
    group: number,
  ) => {
    const n = Math.min(upperOct.length, lowerOct.length);
    if (n < 3) return;
    const closedUp = [...upperOct.slice(0, n), upperOct[0]];
    const closedLo = [...lowerOct.slice(0, n), lowerOct[0]];
    paintOpenChainBand(closedUp, closedLo, centerUpper, centerLower, group);
  };

  const paintStepContourBand = (
    upperRing: ReadonlyArray<SculptPt3>,
    lowerRing: ReadonlyArray<SculptPt3>,
    centerUpper: Vec3,
    centerLower: Vec3,
    group: number,
  ) => {
    const m = upperRing.length;
    const n = lowerRing.length;
    if (m < 3 || n < 3) return;
    if (m === n) {
      paintClosedContourBand(upperRing, lowerRing, centerUpper, centerLower, group);
      return;
    }
    const axisMid = vLerp(centerUpper, centerLower, 0.5);
    const hintOf = (pts: SculptPt3[]): Vec3 => {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let i = 0; i < pts.length; i++) {
        sx += pts[i].p[0];
        sy += pts[i].p[1];
        sz += pts[i].p[2];
      }
      const inv = 1 / pts.length;
      const h = vSub([sx * inv, sy * inv, sz * inv], axisMid);
      return Math.hypot(h[0], h[1], h[2]) > 1e-3 ? h : [0, 0, 1];
    };

    if (n > m) {
      for (let i = 0; i < m; i++) {
        const A0 = upperRing[i];
        const A1 = upperRing[(i + 1) % m];
        const j0 = Math.round((i * n) / m);
        const j1 = Math.round(((i + 1) * n) / m);
        if (j1 <= j0) {
          const B0 = lowerRing[j0 % n];
          paintTri(A0, A1, B0, group, hintOf([A0, A1, B0]));
        } else {
          for (let k = j0; k < j1 - 1; k++) {
            const B0 = lowerRing[k % n];
            const B1 = lowerRing[(k + 1) % n];
            paintTri(A0, B1, B0, group, hintOf([A0, B0, B1]));
          }
          const Bprev = lowerRing[(j1 - 1) % n];
          const Bnext = lowerRing[j1 % n];
          const dAC = Math.hypot(Bnext.p[0] - A0.p[0], Bnext.p[1] - A0.p[1], Bnext.p[2] - A0.p[2]);
          const dBD = Math.hypot(Bprev.p[0] - A1.p[0], Bprev.p[1] - A1.p[1], Bprev.p[2] - A1.p[2]);
          paintFacet(A0, A1, Bnext, Bprev, group, hintOf([A0, A1, Bnext, Bprev]), dAC <= dBD);
        }
      }
    } else {
      for (let j = 0; j < n; j++) {
        const B0 = lowerRing[j];
        const B1 = lowerRing[(j + 1) % n];
        const i0 = Math.round((j * m) / n);
        const i1 = Math.round(((j + 1) * m) / n);
        if (i1 <= i0) {
          const A0 = upperRing[i0 % m];
          paintTri(A0, B1, B0, group, hintOf([A0, B0, B1]));
        } else {
          for (let k = i0; k < i1 - 1; k++) {
            const A0 = upperRing[k % m];
            const A1 = upperRing[(k + 1) % m];
            paintTri(A0, A1, B0, group, hintOf([A0, A1, B0]));
          }
          const Aprev = upperRing[(i1 - 1) % m];
          const Anext = upperRing[i1 % m];
          const dAC = Math.hypot(B1.p[0] - Aprev.p[0], B1.p[1] - Aprev.p[1], B1.p[2] - Aprev.p[2]);
          const dBD = Math.hypot(B0.p[0] - Anext.p[0], B0.p[1] - Anext.p[1], B0.p[2] - Anext.p[2]);
          paintFacet(Aprev, Anext, B1, B0, group, hintOf([Aprev, Anext, B1, B0]), dAC <= dBD);
        }
      }
    }
  };

  return {
    tris,
    paintTri,
    paintFacet,
    paintOpenChainBand,
    paintClosedContourBand,
    paintStepContourBand,
  };
}

interface CageRemeshVert {
  p: Vec3;
  pin: boolean;
  isSeam: boolean;
  isCorner: boolean;
}

interface CageRemeshTri {
  a: number;
  b: number;
  c: number;
  group: number;
  dead?: boolean;
}

export function remeshSculptCageAdaptive(
  rawTris: RawSculptTri[],
  targetEdgeMm: (p: Vec3, group: number) => number,
  iterations = 2,
  hermiteCurveScale = 0.075,
  preserveNeckWeldY?: number,
): RawSculptTri[] {
  if (rawTris.length === 0) return [];

  const remeshSet: RawSculptTri[] = [];
  const passthrough: RawSculptTri[] = [];
  for (let i = 0; i < rawTris.length; i++) {
    if (rawTris[i].noRemesh) passthrough.push(rawTris[i]);
    else remeshSet.push(rawTris[i]);
  }
  if (remeshSet.length === 0) return passthrough;

  const verts: CageRemeshVert[] = [];
  const tris: CageRemeshTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddV = (p: Vec3, pin: boolean): number => {
    const key = `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const ex = vMap.get(key);
    if (ex !== undefined) {
      if (pin) verts[ex].pin = true;
      return ex;
    }
    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      pin,
      isSeam: false,
      isCorner: false,
    });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < remeshSet.length; i++) {
    const tr = remeshSet[i];
    const a = getOrAddV(tr.a, Boolean(tr.pinA));
    const b = getOrAddV(tr.b, Boolean(tr.pinB));
    const c = getOrAddV(tr.c, Boolean(tr.pinC));
    if (a === b || b === c || c === a) continue;
    tris.push({ a, b, c, group: tr.group });
  }

  const analyzeTopology = () => {
    const edgeTris = new Map<string, number[]>();
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let vi = 0; vi < verts.length; vi++) {
      verts[vi].isSeam = false;
      verts[vi].isCorner = false;
    }

    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti];
      if (t.dead) continue;
      const wn = vCross(vSub(verts[t.b].p, verts[t.a].p), vSub(verts[t.c].p, verts[t.a].p));
      for (const iv of [t.a, t.b, t.c]) {
        vNorms[iv][0] += wn[0];
        vNorms[iv][1] += wn[1];
        vNorms[iv][2] += wn[2];
      }
      const pairs: Array<[number, number]> = [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ];
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(pairs[k][0], pairs[k][1]);
        const list = edgeTris.get(key);
        if (list) list.push(ti);
        else edgeTris.set(key, [ti]);
      }
    }

    for (let vi = 0; vi < verts.length; vi++) {
      const n = vNorms[vi];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n[0] /= l;
      n[1] /= l;
      n[2] /= l;
    }

    const seamEdges = new Set<string>();
    const seamDeg = new Int32Array(verts.length);
    edgeTris.forEach((list, key) => {
      let seam = list.length !== 2;
      if (!seam) {
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        if (t0.group !== t1.group) {
          seam = true;
        } else {
          const n0 = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
          const n1 = triUnitNormal(verts[t1.a].p, verts[t1.b].p, verts[t1.c].p);
          if (vDot(n0, n1) < 0.30) seam = true;
        }
      }
      if (seam) {
        seamEdges.add(key);
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        verts[u].isSeam = true;
        verts[v].isSeam = true;
        seamDeg[u]++;
        seamDeg[v]++;
      }
    });

    for (let vi = 0; vi < verts.length; vi++) {
      if (seamDeg[vi] >= 3) verts[vi].isCorner = true;
    }
    return { edgeTris, vNorms, seamEdges };
  };

  for (let iter = 0; iter < iterations; iter++) {
    // 1. PN-Hermite Split (7 masks -> 0 T-junctions)
    {
      const { edgeTris, vNorms, seamEdges } = analyzeTopology();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((list, key) => {
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const pu = verts[u].p;
        const pv = verts[v].p;
        if (
          preserveNeckWeldY !== undefined &&
          verts[u].pin &&
          verts[v].pin &&
          Math.abs(pu[1] - preserveNeckWeldY) < 0.25 &&
          Math.abs(pv[1] - preserveNeckWeldY) < 0.25
        ) {
          return;
        }
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const midP: Vec3 = [
          (pu[0] + pv[0]) * 0.5,
          (pu[1] + pv[1]) * 0.5,
          (pu[2] + pv[2]) * 0.5,
        ];
        let grp = 1;
        for (let k = 0; k < list.length; k++) grp = Math.max(grp, tris[list[k]].group);
        const target = targetEdgeMm(midP, grp);
        if (len <= target * 1.32) return;

        const isHard = seamEdges.has(key) || (verts[u].pin && verts[v].pin);
        const cScale = isHard ? 0.0 : hermiteCurveScale;
        const nu = vNorms[u];
        const nv = vNorms[v];
        const d = vSub(pv, pu);
        const dotU = vDot(d, nu);
        const dotV = vDot(d, nv);

        const cx = midP[0] + cScale * (dotV * nv[0] - dotU * nu[0]) * 0.5;
        const cy = midP[1] + cScale * (dotV * nv[1] - dotU * nu[1]) * 0.5;
        const cz = midP[2] + cScale * (dotV * nv[2] - dotU * nu[2]) * 0.5;

        const mIdx = verts.length;
        verts.push({
          p: [Math.abs(pu[0]) < 0.12 && Math.abs(pv[0]) < 0.12 ? 0 : cx, cy, cz],
          pin: verts[u].pin && verts[v].pin,
          isSeam: seamEdges.has(key),
          isCorner: false,
        });
        splitMid.set(key, mIdx);
      });

      if (splitMid.size > 0) {
        const baseLen = tris.length;
        for (let ti = 0; ti < baseLen; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          const mAB = splitMid.get(edgeKey(t.a, t.b));
          const mBC = splitMid.get(edgeKey(t.b, t.c));
          const mCA = splitMid.get(edgeKey(t.c, t.a));
          const mask =
            (mAB !== undefined ? 1 : 0) |
            (mBC !== undefined ? 2 : 0) |
            (mCA !== undefined ? 4 : 0);
          if (mask === 0) continue;

          t.dead = true;
          const emit = (a: number, b: number, c: number) => {
            tris.push({ a, b, c, group: t.group });
          };
          if (mask === 7) {
            emit(t.a, mAB!, mCA!);
            emit(mAB!, t.b, mBC!);
            emit(mCA!, mBC!, t.c);
            emit(mAB!, mBC!, mCA!);
          } else if (mask === 1) {
            emit(t.a, mAB!, t.c);
            emit(mAB!, t.b, t.c);
          } else if (mask === 2) {
            emit(t.a, t.b, mBC!);
            emit(t.a, mBC!, t.c);
          } else if (mask === 4) {
            emit(t.a, t.b, mCA!);
            emit(mCA!, t.b, t.c);
          } else if (mask === 3) {
            emit(mAB!, t.b, mBC!);
            emit(t.a, mAB!, mBC!);
            emit(t.a, mBC!, t.c);
          } else if (mask === 5) {
            emit(t.a, mAB!, mCA!);
            emit(mAB!, t.b, mCA!);
            emit(mCA!, t.b, t.c);
          } else if (mask === 6) {
            emit(mCA!, mBC!, t.c);
            emit(t.a, t.b, mBC!);
            emit(t.a, mBC!, mCA!);
          }
        }
      }
    }

    // 2. Winding-safe equilateral edge flip
    {
      const { edgeTris, seamEdges } = analyzeTopology();
      const flipped = new Set<number>();
      const created = new Set<string>();

      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const i0 = list[0];
        const i1 = list[1];
        if (flipped.has(i0) || flipped.has(i1)) return;
        const t0 = tris[i0];
        const t1 = tris[i1];
        if (t0.dead || t1.dead || t0.group !== t1.group) return;

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const opp0 = t0.a !== u && t0.a !== v ? t0.a : t0.b !== u && t0.b !== v ? t0.b : t0.c;
        const opp1 = t1.a !== u && t1.a !== v ? t1.a : t1.b !== u && t1.b !== v ? t1.b : t1.c;
        const nKey = edgeKey(opp0, opp1);
        if (opp0 === opp1 || edgeTris.has(nKey) || created.has(nKey)) return;

        const pu = verts[u].p;
        const pv = verts[v].p;
        const p0 = verts[opp0].p;
        const p1 = verts[opp1].p;

        const qBefore = Math.min(triEquilateralQuality(pu, pv, p0), triEquilateralQuality(pv, pu, p1));
        const qAfter = Math.min(triEquilateralQuality(p0, p1, pu), triEquilateralQuality(p1, p0, pv));
        if (qAfter <= qBefore + 0.06) return;

        const uBeforeV =
          (t0.a === u && t0.b === v) ||
          (t0.b === u && t0.c === v) ||
          (t0.c === u && t0.a === v);
        const a0 = uBeforeV ? opp1 : opp0;
        const b0 = uBeforeV ? opp0 : opp1;

        const nBefore = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
        const nAfter0 = triUnitNormal(verts[a0].p, verts[b0].p, pu);
        const nAfter1 = triUnitNormal(verts[b0].p, verts[a0].p, pv);
        if (vDot(nBefore, nAfter0) < 0.78 || vDot(nBefore, nAfter1) < 0.78) return;

        t0.a = a0;
        t0.b = b0;
        t0.c = u;
        t1.a = b0;
        t1.b = a0;
        t1.c = v;
        flipped.add(i0);
        flipped.add(i1);
        created.add(nKey);
      });
    }

    // 3. Volume-preserving tangential relaxation
    {
      const { vNorms, seamEdges } = analyzeTopology();
      const sumX = new Float64Array(verts.length);
      const sumY = new Float64Array(verts.length);
      const sumZ = new Float64Array(verts.length);
      const cnt = new Int32Array(verts.length);

      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        const pairs: Array<[number, number]> = [
          [t.a, t.b],
          [t.b, t.c],
          [t.c, t.a],
        ];
        for (let k = 0; k < 3; k++) {
          const u = pairs[k][0];
          const v = pairs[k][1];
          if (seamEdges.has(edgeKey(u, v))) continue;
          sumX[u] += verts[v].p[0];
          sumY[u] += verts[v].p[1];
          sumZ[u] += verts[v].p[2];
          cnt[u]++;
          sumX[v] += verts[u].p[0];
          sumY[v] += verts[u].p[1];
          sumZ[v] += verts[u].p[2];
          cnt[v]++;
        }
      }

      for (let vi = 0; vi < verts.length; vi++) {
        const v = verts[vi];
        if (v.pin || v.isSeam || v.isCorner || cnt[vi] < 3) continue;
        const midline = Math.abs(v.p[0]) < 0.14;
        const dx = sumX[vi] / cnt[vi] - v.p[0];
        const dy = sumY[vi] / cnt[vi] - v.p[1];
        const dz = sumZ[vi] / cnt[vi] - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];
        v.p[0] = midline ? 0 : v.p[0] + tx * 0.44;
        v.p[1] += ty * 0.44;
        v.p[2] += tz * 0.44;
      }
    }
  }

  const out: RawSculptTri[] = [];
  for (let ti = 0; ti < tris.length; ti++) {
    const t = tris[ti];
    if (t.dead) continue;
    const va = verts[t.a];
    const vb = verts[t.b];
    const vc = verts[t.c];
    out.push({
      a: [va.p[0], va.p[1], va.p[2]],
      b: [vb.p[0], vb.p[1], vb.p[2]],
      c: [vc.p[0], vc.p[1], vc.p[2]],
      group: t.group,
    });
  }
  return out.concat(passthrough);
}

// ============================================================================
// 4. SORA V1.3 DUAL-POSE BODY FACET CAGE (TORSO + BUST + PELVIS + ARMS +
//    PALMS + 10 ARTICULATED FINGERS + LEGS + GROUNDED FEET + 10 3D TOES)
// ============================================================================
interface HalfTorsoSection8 {
  y: number;
  zCenter: number;
  pts: [SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3];
}

function makeV13HalfTorsoSection8(
  sgn: -1 | 1,
  yMm: number,
  opts?: {
    halfWOverride?: number;
    bustApexAddMm?: number;
    sternumValleyDipMm?: number;
    navelDipMm?: number;
    glutePeakAddMm?: number;
    gluteCleftMm?: number;
    spineGrooveMm?: number;
    flankWallRatio?: number;
    pin?: boolean;
  },
): HalfTorsoSection8 {
  const halfW = opts?.halfWOverride ?? sampleFrontTorsoHalfW(yMm);
  const side = sampleSideProfile90(yMm);
  const pin = Boolean(opts?.pin);

  // Panel 2 `zFront` traces the anterior bust apex (+171.3 mm) across Y = 1190..1310.
  // Subtract `sternumValleyDipMm` at X = 0 so the twin teardrop breasts protrude cleanly to Panel 2's profile!
  const sternDip = opts?.sternumValleyDipMm ?? 0;
  const bustAdd = opts?.bustApexAddMm ?? 0;
  const navelDip = opts?.navelDipMm ?? 0;
  const gluteAdd = opts?.glutePeakAddMm ?? 0;
  const gluteCleft = opts?.gluteCleftMm ?? 0;
  const spineGroove = opts?.spineGrooveMm ?? 3.2;
  const wallR = opts?.flankWallRatio ?? 0.36;

  const zFBase = side.zFront - sternDip;
  const zBBase = side.zBack + gluteAdd * 0.35; // Base spine/glute rim before bilateral glute fullness
  const zC = (zFBase + zBBase) * 0.5;
  const hF = Math.max(22, zFBase - zC);
  const hB = Math.max(22, zC - zBBase);

  const p0 = sp(0, yMm, zFBase - navelDip, pin);
  const p1 = sp(sgn * halfW * 0.40, yMm, zFBase + bustAdd, pin);
  const p2 = sp(sgn * halfW * 0.78, yMm, lerp(zC, zFBase + bustAdd * 0.42, 0.76), pin);
  const p3 = sp(sgn * halfW * 1.00, yMm, zC + hF * wallR, pin);
  const p4 = sp(sgn * halfW * 0.99, yMm, zC - hB * (wallR + 0.03), pin);
  const p5 = sp(sgn * halfW * 0.76, yMm, lerp(zC, side.zBack, 0.78) - gluteAdd * 0.25, pin);
  const p6 = sp(sgn * halfW * 0.40, yMm, side.zBack - gluteAdd * 0.45, pin);
  const p7 = sp(0, yMm, side.zBack + spineGroove + gluteCleft, pin);

  return { y: yMm, zCenter: zC, pts: [p0, p1, p2, p3, p4, p5, p6, p7] };
}

function makeOrientedOctant8(
  center: Vec3,
  axisU: Vec3,
  axisV: Vec3,
  halfU: number,
  halfVFront: number,
  halfVBack: number,
  opts?: { flatFront?: number; flatBack?: number; pin?: boolean },
): SculptPt3[] {
  const pin = Boolean(opts?.pin);
  const fF = opts?.flatFront ?? 0.44;
  const fB = opts?.flatBack ?? 0.40;

  const mk = (ku: number, kv: number): SculptPt3 => {
    const hv = kv >= 0 ? halfVFront : halfVBack;
    return sp(
      center[0] + axisU[0] * (ku * halfU) + axisV[0] * (kv * hv),
      center[1] + axisU[1] * (ku * halfU) + axisV[1] * (kv * hv),
      center[2] + axisU[2] * (ku * halfU) + axisV[2] * (kv * hv),
      pin,
    );
  };

  return [
    mk(1.0, 0.34),
    mk(fF + 0.24, 0.88),
    mk(0.0, 1.0),
    mk(-(fF + 0.24), 0.88),
    mk(-1.0, 0.32),
    mk(-0.98, -0.34),
    mk(0.0, -1.0),
    mk(fB + 0.44, -0.52),
  ];
}

function makePhalanxHex6(
  center: Vec3,
  axisSide: Vec3,
  axisDorsal: Vec3,
  halfW: number,
  halfDorsal: number,
  halfPalmar: number,
  pin = false,
): SculptPt3[] {
  const mk = (ks: number, kd: number): SculptPt3 => {
    const hd = kd >= 0 ? halfDorsal : halfPalmar;
    return sp(
      center[0] + axisSide[0] * (ks * halfW) + axisDorsal[0] * (kd * hd),
      center[1] + axisSide[1] * (ks * halfW) + axisDorsal[1] * (kd * hd),
      center[2] + axisSide[2] * (ks * halfW) + axisDorsal[2] * (kd * hd),
      pin,
    );
  };

  return [
    mk(-0.62, 1.0),
    mk(0.62, 1.0),
    mk(1.0, 0.16),
    mk(0.58, -1.0),
    mk(-0.58, -1.0),
    mk(-1.0, 0.16),
  ];
}

export function buildSoraV13BodyCage(): RawSculptTri[] {
  const b = createSculptCageBuilder();
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  const legTopSpan = sampleFrontLegSpan(855);
  const pelvisSide = sampleSideProfile90(858);
  const crotchAntMid = sp(0, 858, pelvisSide.zCenter + 32.0);
  const crotchApex = sp(0, 845, pelvisSide.zCenter + 2.0, true);
  const crotchPostMid = sp(0, 858, pelvisSide.zCenter - 34.0);

  for (const sgn of [-1, 1] as const) {
    // ── A. NECK WELD COLLAR (Y = 1384.0) -> TORSO -> BUST -> WAIST -> PELVIS ──
    const collarCoords = getSoraV13SharedNeckCollarCoords8(sgn);
    const sNeckWeld: HalfTorsoSection8 = {
      y: SORA_V13_NECK_WELD_Y_MM,
      zCenter: V13_NECK_COLLAR_ZC,
      pts: collarCoords.map((c) => sp(c[0], c[1], c[2], true)) as HalfTorsoSection8['pts'],
    };

    const sClav = makeV13HalfTorsoSection8(sgn, 1362, {
      sternumValleyDipMm: 4.0,
      spineGrooveMm: 3.0,
      flankWallRatio: 0.34,
    });
    const sGlenoid = makeV13HalfTorsoSection8(sgn, 1318, {
      sternumValleyDipMm: 7.5,
      bustApexAddMm: 4.5,
      spineGrooveMm: 4.0,
    });
    const sAxilla = makeV13HalfTorsoSection8(sgn, 1265, {
      sternumValleyDipMm: 16.5,
      bustApexAddMm: 17.0,
      spineGrooveMm: 4.2,
    });
    const sBust = makeV13HalfTorsoSection8(sgn, 1236, {
      sternumValleyDipMm: 22.5,
      bustApexAddMm: 22.5,
      spineGrooveMm: 4.4,
    });
    const sUnderBust = makeV13HalfTorsoSection8(sgn, 1184, {
      sternumValleyDipMm: 6.0,
      bustApexAddMm: 0.0,
      spineGrooveMm: 4.0,
    });
    const sRibLow = makeV13HalfTorsoSection8(sgn, 1134, {
      spineGrooveMm: 3.8,
    });
    const sWaist = makeV13HalfTorsoSection8(sgn, 1080, {
      navelDipMm: 3.5,
      spineGrooveMm: 4.5,
    });
    const sIliac = makeV13HalfTorsoSection8(sgn, 1005, {
      glutePeakAddMm: 3.5,
      spineGrooveMm: 3.4,
    });
    const sHip = makeV13HalfTorsoSection8(sgn, 932, {
      glutePeakAddMm: 6.5,
      gluteCleftMm: 5.5,
      spineGrooveMm: 2.6,
    });
    const sGlutePeak = makeV13HalfTorsoSection8(sgn, 898, {
      glutePeakAddMm: 7.5,
      gluteCleftMm: 7.0,
      spineGrooveMm: 2.2,
    });
    const sPelvisLow = makeV13HalfTorsoSection8(sgn, 866, {
      glutePeakAddMm: 0.5,
      gluteCleftMm: 3.0,
      spineGrooveMm: 1.5,
    });

    const connectTorso = (up: HalfTorsoSection8, lo: HalfTorsoSection8) => {
      b.paintOpenChainBand(up.pts, lo.pts, [0, up.y, up.zCenter], [0, lo.y, lo.zCenter], GRP_TORSO);
    };
    connectTorso(sNeckWeld, sClav);

    // Anterior chest & posterior back span across shoulder window (`sClav -> sGlenoid -> sAxilla`)
    for (const [up, lo] of [
      [sClav, sGlenoid],
      [sGlenoid, sAxilla],
    ] as const) {
      b.paintOpenChainBand(
        [up.pts[0], up.pts[1], up.pts[2]],
        [lo.pts[0], lo.pts[1], lo.pts[2]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        GRP_TORSO,
      );
      b.paintOpenChainBand(
        [up.pts[5], up.pts[6], up.pts[7]],
        [lo.pts[5], lo.pts[6], lo.pts[7]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        GRP_TORSO,
      );
    }

    const lowerTorso = [sAxilla, sBust, sUnderBust, sRibLow, sWaist, sIliac, sHip, sGlutePeak, sPelvisLow];
    for (let i = 0; i < lowerTorso.length - 1; i++) {
      connectTorso(lowerTorso[i], lowerTorso[i + 1]);
    }

    // ── B. GLENOID SOCKET -> 8-PLANE A-POSE ARM -> PALM & 5 ARTICULATED FINGERS ──
    const wClav = sampleFrontTorsoHalfW(1362);
    const wAxilla = sampleFrontTorsoHalfW(1265);
    const acromionTop = sp(sgn * (wClav + 15.0), 1358, sClav.zCenter + 3.0);
    const axFloor = sp(sgn * (wAxilla + 3.0), 1262, sAxilla.zCenter);
    const glenoidRing8: SculptPt3[] = [
      acromionTop,
      sClav.pts[2],
      sGlenoid.pts[2],
      sAxilla.pts[2],
      axFloor,
      sAxilla.pts[5],
      sGlenoid.pts[5],
      sClav.pts[5],
    ];

    b.paintTri(sClav.pts[2], sClav.pts[3], acromionTop, GRP_TORSO, [sgn * 0.4, 0.85, 0.3]);
    b.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, GRP_TORSO, [sgn * 0.6, 0.80, 0]);
    b.paintTri(sClav.pts[4], sClav.pts[5], acromionTop, GRP_TORSO, [sgn * 0.4, 0.85, -0.3]);
    b.paintTri(sAxilla.pts[2], axFloor, sAxilla.pts[3], GRP_TORSO, [sgn * 0.2, -0.9, 0.3]);
    b.paintTri(sAxilla.pts[3], axFloor, sAxilla.pts[4], GRP_TORSO, [sgn * 0.2, -0.95, 0]);
    b.paintTri(sAxilla.pts[4], axFloor, sAxilla.pts[5], GRP_TORSO, [sgn * 0.2, -0.9, -0.3]);

    const glenoidCenter: Vec3 = [
      glenoidRing8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidRing8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidRing8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];

    const armFrontStation = (t01: number, zMm: number): { center: Vec3; halfW: number } => {
      const st = sampleFrontArmStation(t01);
      return { center: [sgn * st.cx, st.cy, zMm], halfW: st.halfW };
    };

    const stDelt = armFrontStation(0.16, 15.0);
    const stBicep = armFrontStation(0.36, 11.0);
    const stElbow = armFrontStation(0.50, 8.0);
    const stForeHi = armFrontStation(0.66, 12.5);
    const stForeLo = armFrontStation(0.84, 17.5);
    const stWristCenter: Vec3 = [sgn * 308.0, 960.0, 22.0];

    const buildArmOct = (
      center: Vec3,
      alongDir: Vec3,
      halfThickSupInf: number,
      halfAntZ: number,
      halfPostZ: number,
      flatFront = 0.44,
    ): SculptPt3[] => {
      const tUnit = vNorm(alongDir);
      const rawAnt: Vec3 = [0, 0, 1];
      const antUnit = vNorm(vSub(rawAnt, vScale(tUnit, vDot(rawAnt, tUnit))));
      const supUnit = vScale(vNorm(vCross(antUnit, tUnit)), sgn);
      return makeOrientedOctant8(center, supUnit, antUnit, halfThickSupInf, halfAntZ, halfPostZ, {
        flatFront,
        flatBack: 0.38,
      });
    };

    const upDir = vSub(stElbow.center, stDelt.center);
    const loDir = vSub(stWristCenter, stElbow.center);
    const midDir = vNorm(vAdd(vNorm(upDir), vNorm(loDir)));

    const armDelt = buildArmOct(stDelt.center, upDir, stDelt.halfW, 29.0, 28.0, 0.40);
    const armBicep = buildArmOct(stBicep.center, upDir, stBicep.halfW, 26.5, 25.5, 0.42);
    const armElbow = buildArmOct(stElbow.center, midDir, stElbow.halfW, 22.5, 25.5, 0.48);
    const armForeHi = buildArmOct(stForeHi.center, loDir, stForeHi.halfW, 24.0, 23.0, 0.44);
    const armForeLo = buildArmOct(stForeLo.center, loDir, stForeLo.halfW, 18.0, 17.5, 0.50);
    const armWrist = buildArmOct(
      stWristCenter,
      loDir,
      17.4,
      11.0,
      10.4,
      0.56,
    );

    b.paintClosedContourBand(glenoidRing8, armDelt, glenoidCenter, stDelt.center, GRP_ARM);
    b.paintClosedContourBand(armDelt, armBicep, stDelt.center, stBicep.center, GRP_ARM);
    b.paintClosedContourBand(armBicep, armElbow, stBicep.center, stElbow.center, GRP_ARM);
    b.paintClosedContourBand(armElbow, armForeHi, stElbow.center, stForeHi.center, GRP_ARM);
    b.paintClosedContourBand(armForeHi, armForeLo, stForeHi.center, stForeLo.center, GRP_ARM);
    b.paintClosedContourBand(armForeLo, armWrist, stForeLo.center, stWristCenter, GRP_ARM);

    // ── C. 100% WATERTIGHT 2-MANIFOLD SCULPTED PALM + THENAR + 4 INTERDIGITAL WEBS + 5 TAPERED FINGERS ──
    const fingers = buildSoraV13HandFingerSpecsMm(sgn);
    const fThumb = fingers[0];
    const fIndex = fingers[1];
    const fMiddle = fingers[2];
    const fRing = fingers[3];
    const fPinky = fingers[4];

    const cKnuckleMid: Vec3 = [
      (fIndex.mcp[0] + fMiddle.mcp[0] + fRing.mcp[0] + fPinky.mcp[0]) * 0.25,
      (fIndex.mcp[1] + fMiddle.mcp[1] + fRing.mcp[1] + fPinky.mcp[1]) * 0.25,
      24.5,
    ];
    const palmAxis = vNorm(vSub(cKnuckleMid, stWristCenter));
    const palmRawAnt: Vec3 = [0, 0, 1]; // Palmar side faces +Z in Panel 1 A-pose
    const palmPalmar = vNorm(vSub(palmRawAnt, vScale(palmAxis, vDot(palmRawAnt, palmAxis))));
    const palmDorsal = vScale(palmPalmar, -1);
    const palmRadial = vScale(vNorm(vCross(palmPalmar, palmAxis)), sgn);
    const palmUlnar = vScale(palmRadial, -1);

    // 1) Carpal heel-of-palm station (10-pt ring aligned with armWrist[0] = radial edge)
    const cPalmCarpal = vLerp(stWristCenter, cKnuckleMid, 0.28);
    const mkPalmPt = (base: Vec3, kRad: number, kPalm: number, hw: number, hp: number, hd: number, pin = false): SculptPt3 => {
      const kp = kPalm >= 0 ? hp : hd;
      return sp(
        base[0] + palmRadial[0] * (kRad * hw) + palmPalmar[0] * (kPalm * kp),
        base[1] + palmRadial[1] * (kRad * hw) + palmPalmar[1] * (kPalm * kp),
        base[2] + palmRadial[2] * (kRad * hw) + palmPalmar[2] * (kPalm * kp),
        pin,
      );
    };
    const palmCarpal10: SculptPt3[] = [
      mkPalmPt(cPalmCarpal, 1.04, 0.24, 21.5, 10.6, 9.8),  // 0: radial edge (thenar start)
      mkPalmPt(cPalmCarpal, 0.82, 0.78, 21.5, 11.4, 9.8),  // 1: radial-palmar thenar swell
      mkPalmPt(cPalmCarpal, 0.25, 0.98, 21.5, 10.5, 9.8),  // 2: palmar hollow medial
      mkPalmPt(cPalmCarpal, -0.35, 0.98, 21.5, 10.2, 9.8), // 3: palmar hollow ulnar
      mkPalmPt(cPalmCarpal, -0.84, 0.76, 21.5, 10.4, 9.8), // 4: hypothenar
      mkPalmPt(cPalmCarpal, -1.00, 0.12, 21.5, 9.8, 9.8),  // 5: ulnar edge
      mkPalmPt(cPalmCarpal, -0.82, -0.68, 21.5, 9.8, 9.6), // 6: ulnar dorsal
      mkPalmPt(cPalmCarpal, -0.28, -0.98, 21.5, 9.8, 9.8), // 7: mid-dorsal ulnar
      mkPalmPt(cPalmCarpal, 0.34, -0.96, 21.5, 9.8, 9.8),  // 8: mid-dorsal radial
      mkPalmPt(cPalmCarpal, 0.86, -0.58, 21.5, 9.8, 9.6),  // 9: radial dorsal
    ];
    b.paintStepContourBand(armWrist, palmCarpal10, stWristCenter, cPalmCarpal, GRP_HAND);

    // 2) Mid-palm 12-pt ring ordered [0=dorsal-web -> 1..4 around radial thumb/thenar -> 5=palmar-web -> 6..11 around palm]
    const cPalmMid = vLerp(stWristCenter, cKnuckleMid, 0.56);
    const cPalmThenar = vLerp(cPalmMid, fThumb.mcp, 0.36);
    const palmMid12: SculptPt3[] = [
      mkPalmPt(cPalmMid, 0.96, -0.44, 24.5, 9.5, 9.2),     // 0: dorsal thumb-index ridge
      mkPalmPt(cPalmThenar, 1.02, -0.18, 12.0, 9.0, 8.6),  // 1: thumb metacarpal dorsal-rad
      mkPalmPt(cPalmThenar, 1.24, 0.22, 12.0, 9.4, 8.6),   // 2: thumb radial outer
      mkPalmPt(cPalmThenar, 0.95, 0.82, 12.0, 10.6, 8.6),  // 3: thenar palmar prominence
      mkPalmPt(cPalmThenar, 0.38, 1.02, 12.0, 10.2, 8.6),  // 4: thenar palmar-ulnar
      mkPalmPt(cPalmMid, 0.84, 0.82, 24.5, 9.8, 9.2),      // 5: palmar thumb-index crease
      mkPalmPt(cPalmMid, 0.24, 0.92, 24.5, 9.0, 9.2),      // 6: palm hollow center
      mkPalmPt(cPalmMid, -0.42, 0.92, 24.5, 9.4, 9.2),     // 7: hypothenar mid
      mkPalmPt(cPalmMid, -0.96, 0.44, 24.5, 9.5, 9.2),     // 8: ulnar palmar edge
      mkPalmPt(cPalmMid, -0.96, -0.36, 24.5, 9.5, 9.2),    // 9: ulnar dorsal edge
      mkPalmPt(cPalmMid, -0.32, -0.98, 24.5, 9.5, 9.4),    // 10: mid dorsal ulnar
      mkPalmPt(cPalmMid, 0.38, -0.96, 24.5, 9.5, 9.4),     // 11: mid dorsal radial
    ];
    // Rotate palmCarpal10 by 9 (starts at radial-dorsal 9 -> 0,1,2,3,4,5,6,7,8) to align seamlessly with palmMid12[0]
    const palmCarpalRot = [
      palmCarpal10[9],
      palmCarpal10[0],
      palmCarpal10[1],
      palmCarpal10[1],
      palmCarpal10[2],
      palmCarpal10[3],
      palmCarpal10[4],
      palmCarpal10[5],
      palmCarpal10[6],
      palmCarpal10[7],
      palmCarpal10[8],
    ];
    void palmCarpalRot;
    const palmCarpalAligned = [
      palmCarpal10[9],
      palmCarpal10[0],
      palmCarpal10[1],
      palmCarpal10[2],
      palmCarpal10[3],
      palmCarpal10[4],
      palmCarpal10[5],
      palmCarpal10[6],
      palmCarpal10[7],
      palmCarpal10[8],
    ];
    b.paintStepContourBand(palmCarpalAligned, palmMid12, cPalmCarpal, cPalmMid, GRP_HAND);

    // 3) Manifold Y-bifurcation at Thumb-Index Web (`W01_d`, `W01_p`) splitting Thumb(6) + DistalPalm(8)!
    const w01Mid: Vec3 = [sgn * 349.5, 913.0, 25.0];
    const w01Dors = sp(
      w01Mid[0] + palmDorsal[0] * 4.4,
      w01Mid[1] + palmDorsal[1] * 4.4,
      w01Mid[2] + palmDorsal[2] * 4.4,
    );
    const w01Palm = sp(
      w01Mid[0] + palmPalmar[0] * 4.6,
      w01Mid[1] + palmPalmar[1] * 4.6,
      w01Mid[2] + palmPalmar[2] * 4.6,
    );

    // Thumb base 6-ring oriented with `makePhalanxHex6` (`dors -> ulnar -> palmar -> radial`)
    const thDir0 = vSub(fThumb.pip, fThumb.mcp);
    const thDUnit0 = vNorm(thDir0);
    const thDors0 = vNorm(vSub(palmDorsal, vScale(thDUnit0, vDot(palmDorsal, thDUnit0))));
    const thUln0 = vScale(vNorm(vCross(thDors0, thDUnit0)), sgn); // Toward +Z x palm -> ulnar/index web side
    const thBaseCenter = vLerp(cPalmThenar, fThumb.mcp, 0.72);
    const thBaseHex = makePhalanxHex6(
      thBaseCenter,
      thUln0,
      thDors0,
      fThumb.halfW * 1.18,
      fThumb.halfW * 0.92,
      fThumb.halfW * 1.02,
    );
    // Thumb loop sharing `w01Dors -> w01Palm` along the web cleft:
    // Order: [w01Dors, thBaseHex[0], thBaseHex[5], thBaseHex[4], thBaseHex[3], w01Palm]
    // Let's verify: palmMid12[0..5] goes dorsal-web -> radial -> thenar -> palmar-web,
    // which matches [w01Dors, thDorsRad(0), thRadEdge(5), thPalmRad(4), thPalmUln(3), w01Palm]!
    const thumbSplitRing6: SculptPt3[] = [
      w01Dors,
      thBaseHex[0],
      thBaseHex[5],
      thBaseHex[4],
      thBaseHex[3],
      w01Palm,
    ];

    const cDistalPalmWeb = vLerp(cPalmMid, cKnuckleMid, 0.36);
    const distalPalmAfterWeb8: SculptPt3[] = [
      w01Palm,                                              // 0: radial-palmar web
      mkPalmPt(cDistalPalmWeb, 0.34, 0.92, 23.0, 8.4, 8.6), // 1: radial-mid palm
      mkPalmPt(cDistalPalmWeb, -0.36, 0.90, 23.0, 8.2, 8.6),// 2: ulnar-mid palm
      mkPalmPt(cDistalPalmWeb, -0.96, 0.42, 23.0, 8.2, 8.4),// 3: ulnar palmar edge
      mkPalmPt(cDistalPalmWeb, -0.96, -0.36, 23.0, 8.2, 8.4),// 4: ulnar dorsal edge
      mkPalmPt(cDistalPalmWeb, -0.34, -0.96, 23.0, 8.2, 8.6),// 5: ulnar-mid dorsal
      mkPalmPt(cDistalPalmWeb, 0.36, -0.96, 23.0, 8.2, 8.6), // 6: radial-mid dorsal
      w01Dors,                                              // 7: radial-dorsal web
    ];

    // Connect palmMid12[0..5] -> thumbSplitRing6[0..5] (5 quads)
    b.paintOpenChainBand(palmMid12.slice(0, 6), thumbSplitRing6, cPalmMid, thBaseCenter, GRP_HAND);
    // Connect palmMid12[5..11, 0] -> distalPalmAfterWeb8[0..7] (7 quads)
    b.paintOpenChainBand(
      [...palmMid12.slice(5, 12), palmMid12[0]],
      distalPalmAfterWeb8,
      cPalmMid,
      cDistalPalmWeb,
      GRP_HAND,
    );

    // 4) Helper to orient a finger's 6-pt hex (`[Dr, Du, Eu, Pu, Pr, Er]`)
    const mkDigitHex = (
      f: FingerSpecMm,
      pos: Vec3,
      dir: Vec3,
      scaleW: number,
      scaleT: number,
      pin = false,
      isThumb = false,
    ): SculptPt3[] => {
      const dUnit = vNorm(dir);
      const rawDors: Vec3 = isThumb ? palmDorsal : [0, 0.06, -0.998];
      const dorsUnit = vNorm(vSub(rawDors, vScale(dUnit, vDot(rawDors, dUnit))));
      const ulnarUnit = vScale(vNorm(vCross(dorsUnit, dUnit)), sgn);
      return makePhalanxHex6(
        pos,
        ulnarUnit,
        dorsUnit,
        f.halfW * scaleW,
        f.halfW * 0.80 * scaleT,
        f.halfW * 0.86 * scaleT,
        pin,
      );
    };

    // 5) Build Thumb from `thumbSplitRing6` (re-ordered to `makePhalanxHex6` order `[Dr, Du, Eu, Pu, Pr, Er]`)
    {
      const thSplitAsHex: SculptPt3[] = [
        thumbSplitRing6[1], // Dr
        thumbSplitRing6[0], // Du (w01Dors)
        thumbSplitRing6[5], // Eu (w01Palm)
        thumbSplitRing6[4], // Pu
        thumbSplitRing6[3], // Pr
        thumbSplitRing6[2], // Er
      ];
      const d01 = vSub(fThumb.pip, fThumb.mcp);
      const d12 = vSub(fThumb.dip, fThumb.pip);
      const d23 = vSub(fThumb.tip, fThumb.dip);
      const thMcpHex = mkDigitHex(fThumb, fThumb.mcp, d01, 1.0, 0.98, false, true);
      const thPipHex = mkDigitHex(fThumb, fThumb.pip, vAdd(d01, d12), 0.90, 0.90, false, true);
      const thDipHex = mkDigitHex(fThumb, fThumb.dip, vAdd(d12, d23), 0.82, 0.82, false, true);
      const thPreTipPos = vLerp(fThumb.dip, fThumb.tip, 0.80);
      const thPreTipHex = mkDigitHex(fThumb, thPreTipPos, d23, 0.68, 0.66, true, true);

      b.paintClosedContourBand(thSplitAsHex, thMcpHex, thBaseCenter, fThumb.mcp, GRP_HAND);
      b.paintClosedContourBand(thMcpHex, thPipHex, fThumb.mcp, fThumb.pip, GRP_HAND);
      b.paintClosedContourBand(thPipHex, thDipHex, fThumb.pip, fThumb.dip, GRP_HAND);
      b.paintClosedContourBand(thDipHex, thPreTipHex, fThumb.dip, thPreTipPos, GRP_HAND);
      const thTipApex = sp(fThumb.tip[0], fThumb.tip[1], fThumb.tip[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(thPreTipHex[k], thPreTipHex[(k + 1) % 6], thTipApex, GRP_HAND, vNorm(d23));
      }
    }

    // 6) Metacarpal Knuckle Arch (12-pt ring) -> 4-Finger Continuous Perimeter (18-pt) + 3 Recessed Web Saddles!
    const knuckleArch12: SculptPt3[] = [
      sp(lerp(w01Palm.p[0], fIndex.mcp[0], 0.52) + palmRadial[0] * 3.5, lerp(w01Palm.p[1], fIndex.mcp[1], 0.52) + palmRadial[1] * 3.5, fIndex.mcp[2] + 4.4),
      sp(lerp(cDistalPalmWeb[0], fIndex.mcp[0], 0.56), lerp(cDistalPalmWeb[1], fIndex.mcp[1], 0.56), fIndex.mcp[2] + 6.4),
      sp(lerp(cDistalPalmWeb[0], fMiddle.mcp[0], 0.58), lerp(cDistalPalmWeb[1], fMiddle.mcp[1], 0.58), fMiddle.mcp[2] + 6.6),
      sp(lerp(cDistalPalmWeb[0], fRing.mcp[0], 0.58), lerp(cDistalPalmWeb[1], fRing.mcp[1], 0.58), fRing.mcp[2] + 6.2),
      sp(lerp(cDistalPalmWeb[0], fPinky.mcp[0], 0.56) + palmUlnar[0] * 3.8, lerp(cDistalPalmWeb[1], fPinky.mcp[1], 0.56) + palmUlnar[1] * 3.8, fPinky.mcp[2] + 5.2),
      sp(lerp(cDistalPalmWeb[0], fPinky.mcp[0], 0.56) + palmUlnar[0] * 7.8, lerp(cDistalPalmWeb[1], fPinky.mcp[1], 0.56) + palmUlnar[1] * 7.8, fPinky.mcp[2] + 0.4),
      sp(lerp(cDistalPalmWeb[0], fPinky.mcp[0], 0.56) + palmUlnar[0] * 4.2, lerp(cDistalPalmWeb[1], fPinky.mcp[1], 0.56) + palmUlnar[1] * 4.2, fPinky.mcp[2] - 5.4),
      sp(lerp(cDistalPalmWeb[0], fRing.mcp[0], 0.58), lerp(cDistalPalmWeb[1], fRing.mcp[1], 0.58), fRing.mcp[2] - 6.2),
      sp(lerp(cDistalPalmWeb[0], fMiddle.mcp[0], 0.58), lerp(cDistalPalmWeb[1], fMiddle.mcp[1], 0.58), fMiddle.mcp[2] - 6.8),
      sp(lerp(cDistalPalmWeb[0], fIndex.mcp[0], 0.56), lerp(cDistalPalmWeb[1], fIndex.mcp[1], 0.56), fIndex.mcp[2] - 6.6),
      sp(lerp(w01Dors.p[0], fIndex.mcp[0], 0.52) + palmRadial[0] * 3.8, lerp(w01Dors.p[1], fIndex.mcp[1], 0.52) + palmRadial[1] * 3.8, fIndex.mcp[2] - 4.8),
      sp(lerp(w01Mid[0], fIndex.mcp[0], 0.50) + palmRadial[0] * 5.2, lerp(w01Mid[1], fIndex.mcp[1], 0.50) + palmRadial[1] * 5.2, fIndex.mcp[2] - 0.2),
    ];
    const cKnuckleArch = vLerp(cDistalPalmWeb, cKnuckleMid, 0.58);
    b.paintStepContourBand(distalPalmAfterWeb8, knuckleArch12, cDistalPalmWeb, cKnuckleArch, GRP_HAND);

    const fourFingers = [fIndex, fMiddle, fRing, fPinky];
    const fourBaseHexes: SculptPt3[][] = [];
    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const d01 = vSub(f.pip, f.mcp);
      const hex = mkDigitHex(f, f.mcp, d01, 1.04, 1.02);
      // Sloped anatomical interdigital web: palmar web sits ~2.5 mm further distal than dorsal knuckles
      hex[3] = sp(hex[3].p[0] + vNorm(d01)[0] * 2.4, hex[3].p[1] + vNorm(d01)[1] * 2.4, hex[3].p[2] + vNorm(d01)[2] * 2.4);
      hex[4] = sp(hex[4].p[0] + vNorm(d01)[0] * 2.4, hex[4].p[1] + vNorm(d01)[1] * 2.4, hex[4].p[2] + vNorm(d01)[2] * 2.4);
      fourBaseHexes.push(hex);
    }

    // Weld the 3 recessed interdigital web saddles (`Index-Middle`, `Middle-Ring`, `Ring-Pinky`)
    for (let i = 0; i < 3; i++) {
      const hA = fourBaseHexes[i];
      const hB = fourBaseHexes[i + 1];
      const dFinger = vNorm(vSub(fourFingers[i].pip, fourFingers[i].mcp));
      b.paintFacet(hA[1], hB[0], hB[5], hA[2], GRP_HAND, vAdd(palmDorsal, vScale(dFinger, 0.4)), true);
      b.paintFacet(hA[2], hB[5], hB[4], hA[3], GRP_HAND, vAdd(palmPalmar, vScale(dFinger, 0.4)), true);
    }

    // 18-vertex perimeter around all 4 fingers aligned directly with knuckleArch12[0..11]
    const fingerLoop18: SculptPt3[] = [
      fourBaseHexes[0][4], // 0: Index Pr
      fourBaseHexes[0][3], // 1: Index Pu
      fourBaseHexes[1][4], // 2: Middle Pr
      fourBaseHexes[1][3], // 3: Middle Pu
      fourBaseHexes[2][4], // 4: Ring Pr
      fourBaseHexes[2][3], // 5: Ring Pu
      fourBaseHexes[3][4], // 6: Pinky Pr
      fourBaseHexes[3][3], // 7: Pinky Pu
      fourBaseHexes[3][2], // 8: Pinky Eu
      fourBaseHexes[3][1], // 9: Pinky Du
      fourBaseHexes[3][0], // 10: Pinky Dr
      fourBaseHexes[2][1], // 11: Ring Du
      fourBaseHexes[2][0], // 12: Ring Dr
      fourBaseHexes[1][1], // 13: Middle Du
      fourBaseHexes[1][0], // 14: Middle Dr
      fourBaseHexes[0][1], // 15: Index Du
      fourBaseHexes[0][0], // 16: Index Dr
      fourBaseHexes[0][5], // 17: Index Er
    ];
    b.paintStepContourBand(knuckleArch12, fingerLoop18, cKnuckleArch, cKnuckleMid, GRP_HAND);

    // 7) Grow each of the 4 welded fingers cleanly with slender anime taper (MCP -> PIP -> DIP -> PreTip -> TipApex)
    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const hMcp = fourBaseHexes[i];
      const d01 = vSub(f.pip, f.mcp);
      const d12 = vSub(f.dip, f.pip);
      const d23 = vSub(f.tip, f.dip);

      const hPip = mkDigitHex(f, f.pip, vAdd(d01, d12), 0.90, 0.90);
      const hDip = mkDigitHex(f, f.dip, vAdd(d12, d23), 0.81, 0.80);
      const preTipPos = vLerp(f.dip, f.tip, 0.82);
      const hPreTip = mkDigitHex(f, preTipPos, d23, 0.69, 0.66, true);

      b.paintClosedContourBand(hMcp, hPip, f.mcp, f.pip, GRP_HAND);
      b.paintClosedContourBand(hPip, hDip, f.pip, f.dip, GRP_HAND);
      b.paintClosedContourBand(hDip, hPreTip, f.dip, preTipPos, GRP_HAND);

      const tipApex = sp(f.tip[0], f.tip[1], f.tip[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(hPreTip[k], hPreTip[(k + 1) % 6], tipApex, GRP_HAND, vNorm(d23));
      }
    }

    // ── D. PELVIC CROTCH WELD -> 8-PLANE LEGS (PANEL 1 X × PANEL 2 Z) ──
    const buildLegOctAtY = (
      yMm: number,
      zFScale: number,
      zBScale: number,
      patellaAddMm = 0,
      tibSharp = 0,
      calfShiftLat = 0,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const span = sampleFrontLegSpan(yMm);
      const side = sampleSideProfile90(yMm);
      const cx = sgn * (span.xIn + span.xOut) * 0.5;
      const hw = Math.max(16.0, (span.xOut - span.xIn) * 0.5);
      const zC = side.zCenter;
      const hF = Math.max(18.0, (side.zFront - zC) * zFScale);
      const hB = Math.max(18.0, (zC - side.zBack) * zBScale);
      const antW = lerp(0.52, 0.25, tibSharp);

      const pts: SculptPt3[] = [
        sp(cx + sgn * hw, yMm, zC + hF * 0.30),
        sp(cx + sgn * hw * antW, yMm, zC + hF * 0.88 + patellaAddMm * 0.5),
        sp(cx, yMm, zC + hF + patellaAddMm),
        sp(cx - sgn * hw * antW, yMm, zC + hF * 0.86 + patellaAddMm * 0.5),
        sp(cx - sgn * hw * 0.98, yMm, zC + hF * 0.30),
        sp(cx - sgn * hw * 0.98, yMm, zC - hB * 0.34),
        sp(cx + sgn * calfShiftLat, yMm, zC - hB),
        sp(cx + sgn * hw * 0.98, yMm, zC - hB * 0.36),
      ];
      return { center: [cx, yMm, zC], pts };
    };

    const legThighRoot = buildLegOctAtY(844, 0.94, 0.98);
    const legThighHi = buildLegOctAtY(752, 0.94, 0.96);
    const legThighLo = buildLegOctAtY(636, 0.92, 0.94);
    const legSupraKnee = buildLegOctAtY(540, 0.92, 0.92);
    const legKnee = buildLegOctAtY(492, 0.94, 0.92, 3.5, 0.35);
    const legInfraKnee = buildLegOctAtY(442, 0.94, 0.94, 0, 0.65);
    const legCalfPeak = buildLegOctAtY(345, 0.94, 1.00, 0, 0.80, 2.8);
    const legShinLo = buildLegOctAtY(215, 0.95, 0.96, 0, 0.82);
    const legSupraAnkle = buildLegOctAtY(130, 0.96, 0.96, 0, 0.65);
    const legAnkle = buildLegOctAtY(88, 0.98, 0.98, 0, 0.45);

    const q = legThighRoot.pts;
    const pPel = sPelvisLow.pts;
    // Clamp inner thigh gap slightly above legTopSpan if needed
    void legTopSpan;
    b.paintFacet(pPel[0], pPel[1], q[3], crotchAntMid, GRP_TORSO, [0, -0.25, 0.95]);
    b.paintFacet(pPel[1], pPel[2], q[1], q[2], GRP_TORSO, [sgn * 0.2, -0.15, 0.95]);
    b.paintTri(pPel[1], q[2], q[3], GRP_TORSO, [0, -0.15, 0.96]);
    b.paintFacet(pPel[2], pPel[3], q[0], q[1], GRP_TORSO, [sgn * 0.7, -0.1, 0.7]);
    b.paintFacet(pPel[3], pPel[4], q[7], q[0], GRP_TORSO, [sgn, 0, 0]);
    b.paintFacet(pPel[4], pPel[5], q[6], q[7], GRP_TORSO, [sgn * 0.7, -0.15, -0.7]);
    b.paintTri(pPel[5], pPel[6], q[6], GRP_TORSO, [sgn * 0.25, -0.2, -0.95]);
    b.paintFacet(pPel[6], pPel[7], crotchPostMid, q[5], GRP_TORSO, [0, -0.3, -0.95]);
    b.paintTri(pPel[6], q[5], q[6], GRP_TORSO, [0, -0.25, -0.95]);
    b.paintTri(crotchAntMid, q[3], q[4], GRP_TORSO, [-sgn * 0.5, -0.5, 0.7]);
    b.paintFacet(crotchAntMid, q[4], q[5], crotchApex, GRP_TORSO, [-sgn * 0.7, -0.7, 0]);
    b.paintTri(crotchApex, q[5], crotchPostMid, GRP_TORSO, [-sgn * 0.5, -0.5, -0.7]);

    const legs = [
      legThighRoot,
      legThighHi,
      legThighLo,
      legSupraKnee,
      legKnee,
      legInfraKnee,
      legCalfPeak,
      legShinLo,
      legSupraAnkle,
      legAnkle,
    ];
    for (let i = 0; i < legs.length - 1; i++) {
      b.paintClosedContourBand(legs[i].pts, legs[i + 1].pts, legs[i].center, legs[i + 1].center, GRP_LEG);
    }

    // ── E. SMOOTH GROUNDED 3D BARE FOOT (ZERO CALOMBO) + 5 MANIFOLD WELDED TOES ──
    const fProf20 = sampleSideFootProfile90(20);
    const ankleMed = sampleFrontLegSpan(88).xIn;
    const ankleLat = sampleFrontLegSpan(88).xOut;
    const ankleCx = (ankleMed + ankleLat) * 0.5;

    // 1) Foot Talus collar transitioning smoothly from vertical ankle (Y=88) onto upper instep & heel
    const footTalus8: SculptPt3[] = [
      sp(sgn * (ankleLat - 3.5), 42.0, 26.0),     // 0: lateral below malleolus (smoothly tucked!)
      sp(sgn * (ankleCx + 20.0), 48.0, 76.0),     // 1: anterolateral instep
      sp(sgn * (ankleCx - 1.0), 52.0, 96.0),      // 2: anterior dorsal instep crest
      sp(sgn * (ankleCx - 21.0), 48.0, 76.0),     // 3: anteromedial instep
      sp(sgn * (ankleMed + 3.0), 42.0, 26.0),     // 4: medial below malleolus
      sp(sgn * (ankleMed + 10.5), 38.0, -40.0),   // 5: posteromedial heel
      sp(sgn * ankleCx, 36.0, -52.5),             // 6: posterior calcaneus peak
      sp(sgn * (ankleLat - 11.5), 38.0, -40.0),   // 7: posterolateral heel
    ];
    const cFootTalus: Vec3 = [sgn * ankleCx, 44.0, 22.0];
    b.paintClosedContourBand(legAnkle.pts, footTalus8, legAnkle.center, cFootTalus, GRP_FOOT);

    // 2) Clean Midfoot Arch cross-section (sleek lateral contour + gentle medial arch lift, ZERO lateral lump)
    const midMed = 24.5;
    const midLat = 84.0;
    const midCx = (midMed + midLat) * 0.5;
    const footMid8: SculptPt3[] = [
      sp(sgn * midLat, 22.0, 56.0),               // 0: lateral midfoot (smooth curve from 84.5 -> 84 -> 87)
      sp(sgn * (midCx + 19.5), 38.5, 92.0),       // 1: dorsal-lateral instep
      sp(sgn * midCx, 43.0, 108.0),               // 2: dorsal-mid instep
      sp(sgn * (midCx - 19.5), 39.5, 92.0),       // 3: dorsal-medial instep
      sp(sgn * midMed, 23.5, 56.0),               // 4: medial midfoot
      sp(sgn * (midMed + 8.0), 6.5, 44.0),        // 5: medial plantar arch lift
      sp(sgn * midCx, 2.2, 42.0),                 // 6: central plantar arch
      sp(sgn * (midLat - 8.5), 0.0, 42.0, true),  // 7: lateral plantar border grounded at Y=0
    ];
    const cFootMid: Vec3 = [sgn * midCx, 22.0, 68.0];

    // Connect anterior 5 pts of Talus (0..4) across dorsal instep to Midfoot (0..4)
    b.paintOpenChainBand(footTalus8.slice(0, 5), footMid8.slice(0, 5), cFootTalus, cFootMid, GRP_FOOT);

    // 3) Watertight Rounded Heel Cup closing the 10-vertex loop [footMid8[4], footTalus8[4..7,0], footMid8[0,7,6,5]]
    const heelLoop10: SculptPt3[] = [
      footMid8[4],
      footTalus8[4],
      footTalus8[5],
      footTalus8[6],
      footTalus8[7],
      footTalus8[0],
      footMid8[0],
      footMid8[7],
      footMid8[6],
      footMid8[5],
    ];
    const heelGround10: SculptPt3[] = [
      sp(sgn * (midMed + 5.5), 2.5, 22.0),         // 0: anteromedial heel
      sp(sgn * (ankleMed + 7.5), 5.2, -8.0),      // 1: medial heel curve
      sp(sgn * (ankleMed + 9.5), 5.0, -35.0),     // 2: posteromedial calcaneus
      sp(sgn * ankleCx, 5.2, -48.0),              // 3: posterior calcaneus curve
      sp(sgn * (ankleLat - 10.5), 5.0, -35.0),    // 4: posterolateral calcaneus
      sp(sgn * (ankleLat - 8.5), 5.0, -8.0),      // 5: lateral heel curve
      sp(sgn * (midLat - 6.0), 0.0, 20.0, true),  // 6: anterolateral heel pad
      sp(sgn * (midLat - 12.0), 0.0, 12.0, true), // 7: lateral plantar heel
      sp(sgn * ankleCx, 0.0, 8.0, true),          // 8: mid plantar heel
      sp(sgn * (midMed + 11.0), 2.8, 12.0),       // 9: medial arch-heel merge
    ];
    const cHeelLoop: Vec3 = [sgn * ankleCx, 18.0, -4.0];
    const cHeelGround: Vec3 = [sgn * ankleCx, 2.5, -20.0];
    b.paintClosedContourBand(heelLoop10, heelGround10, cHeelLoop, cHeelGround, GRP_FOOT);
    const heelPadCenter = sp(sgn * ankleCx, 0.0, -28.0, true);
    for (let k = 0; k < 10; k++) {
      b.paintTri(heelGround10[(k + 1) % 10], heelGround10[k], heelPadCenter, GRP_FOOT, [0, -1, 0]);
    }

    // 4) Forefoot / Metatarsal Ball (flush outer edge = 87.5 mm matching pinky toe outer edge = 86.8 mm!)
    const ballMed = 21.5;
    const ballLat = 87.5;
    const ballCx = (ballMed + ballLat) * 0.5;
    const footBall8: SculptPt3[] = [
      sp(sgn * ballLat, 11.2, 108.0),             // 0: lateral 5th-metatarsal edge (ZERO calombo!)
      sp(sgn * (ballCx + 19.0), 21.5, 116.0),     // 1: dorsal-lateral metatarsal
      sp(sgn * ballCx, 26.0, 124.0),              // 2: dorsal-mid metatarsal
      sp(sgn * (ballCx - 20.0), 24.5, 124.0),     // 3: dorsal-medial metatarsal
      sp(sgn * ballMed, 13.0, 118.0),             // 4: medial 1st-metatarsal edge
      sp(sgn * (ballMed + 8.5), 0.0, 115.0, true),// 5: medial ball pad (grounded Y=0)
      sp(sgn * ballCx, 0.0, 112.0, true),         // 6: central ball pad (grounded Y=0)
      sp(sgn * (ballLat - 8.0), 0.0, 104.0, true),// 7: lateral ball pad (grounded Y=0)
    ];
    const cFootBall: Vec3 = [sgn * ballCx, 13.0, 115.0];
    b.paintClosedContourBand(footMid8, footBall8, cFootMid, cFootBall, GRP_FOOT);

    // 5) 5 Welded Manifold 3D Toes (`T0` big toe .. `T4` pinky toe) with recessed interdigital webs!
    const toeSpecs: Array<{
      xBase: number;
      xTip: number;
      zBase: number;
      zTip: number;
      hw: number;
      hTop: number;
    }> = [
      { xBase: 29.2, xTip: 29.0, zBase: 129.0, zTip: fProf20.zFront, hw: 7.4, hTop: 21.0 },
      { xBase: 44.5, xTip: 44.8, zBase: 127.0, zTip: fProf20.zFront - 3.2, hw: 4.7, hTop: 17.5 },
      { xBase: 56.6, xTip: 57.0, zBase: 123.0, zTip: fProf20.zFront - 9.2, hw: 4.4, hTop: 16.2 },
      { xBase: 68.2, xTip: 69.0, zBase: 118.0, zTip: fProf20.zFront - 16.8, hw: 4.2, hTop: 14.8 },
      { xBase: 82.0, xTip: 82.5, zBase: 111.0, zTip: fProf20.zFront - 26.5, hw: 4.3, hTop: 13.5 },
    ];

    const toeBaseHexes: SculptPt3[][] = [];
    const toeMids: Array<{ center: Vec3; hex: SculptPt3[] }> = [];
    const toePreTips: Array<{ center: Vec3; hex: SculptPt3[] }> = [];
    const toeApices: SculptPt3[] = [];

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const mkToeHex = (tFrac: number, scaleW: number, scaleH: number, pin = false) => {
        const cx = sgn * lerp(ts.xBase, ts.xTip, tFrac);
        const cz = lerp(ts.zBase, ts.zTip, tFrac);
        const hTop = ts.hTop * scaleH;
        const cy = Math.max(4.6, hTop * 0.50);
        const hex = makePhalanxHex6(
          [cx, cy, cz],
          [-sgn, 0, 0], // Lateral -> Medial so adjacent toes weld cleanly without crossing!
          [0, 1, 0],
          ts.hw * scaleW,
          hTop - cy,
          cy - 0.1,
          pin,
        );
        return { center: [cx, cy, cz] as Vec3, hex };
      };
      const tBase = mkToeHex(0.0, 1.0, 1.02, false);
      // Ground bottom pad of toe base cleanly at Y=0
      tBase.hex[3] = sp(tBase.hex[3].p[0], 0.0, tBase.hex[3].p[2], true);
      tBase.hex[4] = sp(tBase.hex[4].p[0], 0.0, tBase.hex[4].p[2], true);
      const tMid = mkToeHex(0.50, 0.93, 0.92, false);
      tMid.hex[3] = sp(tMid.hex[3].p[0], 0.0, tMid.hex[3].p[2], true);
      tMid.hex[4] = sp(tMid.hex[4].p[0], 0.0, tMid.hex[4].p[2], true);
      const tPre = mkToeHex(0.84, 0.78, 0.76, true);
      const tApex = sp(sgn * ts.xTip, ts.hTop * 0.38, ts.zTip, true);

      toeBaseHexes.push(tBase.hex);
      toeMids.push(tMid);
      toePreTips.push(tPre);
      toeApices.push(tApex);
    }

    // Weld the 4 recessed interdigital toe webs (Pinky->4th->3rd->2nd->Big)
    for (let ti = 4; ti >= 1; ti--) {
      const hLat = toeBaseHexes[ti];
      const hMed = toeBaseHexes[ti - 1];
      b.paintFacet(hLat[1], hMed[0], hMed[5], hLat[2], GRP_FOOT, [0, 0.92, 0.38], true);
      b.paintFacet(hLat[2], hMed[5], hMed[4], hLat[3], GRP_FOOT, [0, -0.92, 0.38], true);
    }

    // 22-vertex closed toe perimeter aligned directly with footBall8[0..7]
    const toeLoop22: SculptPt3[] = [
      toeBaseHexes[4][5], // 0: Pinky lateral edge
      toeBaseHexes[4][0], // 1: Pinky Dl
      toeBaseHexes[4][1], // 2: Pinky Dm
      toeBaseHexes[3][0], // 3: 4th Dl
      toeBaseHexes[3][1], // 4: 4th Dm
      toeBaseHexes[2][0], // 5: 3rd Dl
      toeBaseHexes[2][1], // 6: 3rd Dm
      toeBaseHexes[1][0], // 7: 2nd Dl
      toeBaseHexes[1][1], // 8: 2nd Dm
      toeBaseHexes[0][0], // 9: Big Dl
      toeBaseHexes[0][1], // 10: Big Dm
      toeBaseHexes[0][2], // 11: Big medial edge
      toeBaseHexes[0][3], // 12: Big Pm
      toeBaseHexes[0][4], // 13: Big Pl
      toeBaseHexes[1][3], // 14: 2nd Pm
      toeBaseHexes[1][4], // 15: 2nd Pl
      toeBaseHexes[2][3], // 16: 3rd Pm
      toeBaseHexes[2][4], // 17: 3rd Pl
      toeBaseHexes[3][3], // 18: 4th Pm
      toeBaseHexes[3][4], // 19: 4th Pl
      toeBaseHexes[4][3], // 20: Pinky Pm
      toeBaseHexes[4][4], // 21: Pinky Pl
    ];
    b.paintStepContourBand(footBall8, toeLoop22, cFootBall, [sgn * ballCx, 11.0, 124.0], GRP_FOOT);

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const basePos: Vec3 = [sgn * ts.xBase, ts.hTop * 0.50, ts.zBase];
      b.paintClosedContourBand(toeBaseHexes[ti], toeMids[ti].hex, basePos, toeMids[ti].center, GRP_FOOT);
      b.paintClosedContourBand(toeMids[ti].hex, toePreTips[ti].hex, toeMids[ti].center, toePreTips[ti].center, GRP_FOOT);
      for (let k = 0; k < 6; k++) {
        b.paintTri(toePreTips[ti].hex[k], toePreTips[ti].hex[(k + 1) % 6], toeApices[ti], GRP_FOOT, [0, 0, 1]);
      }
    }
  }

  return remeshSculptCageAdaptive(
    b.tris,
    (p, grp) => {
      if (grp === GRP_HAND) return Math.abs(p[0]) > 325 ? 4.4 : 6.4;
      if (grp === GRP_FOOT) return p[2] > 85 ? 5.0 : 8.0;
      if (grp === GRP_ARM) return 12.2;
      if (grp === GRP_LEG) return p[1] > 440 && p[1] < 545 ? 11.5 : 14.5;
      return 14.5;
    },
    2,
    0.075,
    SORA_V13_NECK_WELD_Y_MM,
  );
}
