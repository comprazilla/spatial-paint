import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';

export type Vec3 = [number, number, number];
export type RgbLin = [number, number, number];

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

function srgbToLin(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function hexLin(hex: string): RgbLin {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [
    srgbToLin(((n >> 16) & 255) / 255),
    srgbToLin(((n >> 8) & 255) / 255),
    srgbToLin((n & 255) / 255),
  ];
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
// 1. SHEET 1 VERTICAL MANNEQUIN PALETTE & DUAL-VIEW CALIBRATED QUERIES
//    Extracted directly from `src/assets/images/maya_v2_sheet1_mannequin_vertical.png`
//    (864×1152 crisp vertical datasheet: FRONT 0° + SIDE 90° NO ARM + FACE 0°)
// ============================================================================
export const MANNEQUIN_PALETTE = {
  skinLit: '#fde8d6',
  skinBase: '#f8dcc6',
  skinWarm: '#eab89a',
  skinShade: '#d69c7e',
  skinBlush: '#f4a49c',
  nailBase: '#fce4da',
  inkDark: '#1c1010',
  inkBrow: '#4c2516',
  inkCrease: '#8e5a49',
  inkSoft: '#6d3e34',
  caruncle: '#e4928e',
  scleraLit: '#ffffff',
  scleraShade: '#e5e3ec',
  pupil: '#150d0a',
  pupilRim: '#4d280b',
  irisTopDark: '#6b3b0e',
  irisMid: '#c67e1c',
  irisBright: '#f0b238',
  irisGlow: '#fae072',
  catchlight: '#ffffff',
  catchlightWarm: '#fff8de',
  lipUpper: '#dc857c',
  lipLower: '#f0b6aa',
  lipSeam: '#82403a',
  oralDark: '#47151f',
  oralMid: '#7d2638',
  tongue: '#df6c7d',
  teethLit: '#fdfaf6',
} as const;

export const MANNEQUIN_NECK_WELD_Y_MM = 1434.0;
const NECK_COLLAR_ZC = -14.0;
const NECK_COLLAR_HW = 43.0;
const NECK_COLLAR_HF = 42.0;
const NECK_COLLAR_HB = 46.0;

/**
 * Exact pixel-calibrated metrics extracted from `maya_v2_sheet1_mannequin_vertical.png`
 * (normalized to 1720 mm standing height, 1.7462 mm/px).
 */
export const MAYA_V2_VERTICAL_METRICS = {
  totalHeightMm: 1720.0,
  neckWeldYMm: MANNEQUIN_NECK_WELD_Y_MM,
  armpitYMm: 1278.0,
  crotchYMm: 842.0,
  eyeCenterMm: [43.0, 1560.0] as readonly [number, number],
  shoulderPt: [158.0, 1326.0] as readonly [number, number],
  elbowPt: [306.0, 1136.0] as readonly [number, number],
  wristPt: [428.0, 986.0] as readonly [number, number],
  palmCenter: [464.0, 942.0] as readonly [number, number],
  footMidX: 82.0,
} as const;

const VERTICAL_TORSO_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [850, 173.5],
  [870, 172.0],
  [898, 169.5],
  [932, 162.5],
  [970, 154.0],
  [1005, 145.0],
  [1050, 126.0],
  [1088, 109.0],
  [1116, 102.5],
  [1146, 107.0],
  [1190, 118.0],
  [1244, 124.5],
  [1280, 128.0],
  [1326, 146.0],
  [1368, 144.0],
  [1400, 114.0],
  [1420, 68.0],
  [1434, NECK_COLLAR_HW],
];

const VERTICAL_HEAD_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [1434, NECK_COLLAR_HW],
  [1460, 42.8],
  [1480, 45.5],
  [1495, 55.0],
  [1515, 71.0],
  [1536, 85.5],
  [1560, 93.0],
  [1600, 93.5],
  [1635, 93.0],
  [1660, 87.0],
  [1680, 74.0],
  [1700, 56.0],
  [1714, 34.0],
  [1720, 18.0],
];

const VERTICAL_LEG_SPAN: ReadonlyArray<readonly [number, number, number]> = [
  [10, 38.0, 126.0],
  [40, 38.5, 128.0],
  [70, 40.0, 116.0],
  [100, 40.0, 104.0],
  [130, 41.5, 102.0],
  [160, 44.0, 100.0],
  [190, 46.5, 103.5],
  [220, 46.5, 108.5],
  [250, 45.0, 113.5],
  [280, 40.5, 117.5],
  [310, 36.5, 124.0],
  [340, 34.0, 130.5],
  [370, 30.0, 134.0],
  [400, 30.0, 133.0],
  [430, 31.0, 131.5],
  [460, 30.5, 126.0],
  [490, 27.5, 123.5],
  [520, 22.0, 121.0],
  [560, 21.0, 125.0],
  [610, 20.5, 131.5],
  [660, 17.5, 141.5],
  [700, 14.0, 151.0],
  [750, 10.0, 161.5],
  [800, 8.5, 169.0],
  [845, 6.5, 173.0],
];

const VERTICAL_SIDE_PROFILE_90: ReadonlyArray<readonly [number, number, number]> = [
  [0, 136.0, -78.0],
  [20, 136.0, -80.0],
  [40, 113.0, -83.0],
  [60, 65.0, -80.0],
  [80, 40.0, -76.0],
  [110, 10.0, -74.0],
  [140, 2.0, -72.5],
  [180, -1.0, -73.0],
  [220, 3.5, -81.0],
  [260, 5.5, -85.0],
  [300, 10.5, -93.5],
  [340, 14.0, -98.5],
  [370, 16.0, -98.5],
  [400, 21.0, -93.5],
  [440, 28.0, -82.0],
  [480, 46.5, -70.5],
  [520, 49.5, -65.5],
  [560, 55.0, -65.5],
  [600, 63.5, -70.5],
  [640, 72.5, -76.0],
  [680, 79.5, -81.0],
  [720, 84.0, -85.0],
  [760, 88.0, -88.5],
  [800, 89.5, -99.0],
  [840, 89.0, -116.0],
  [870, 93.0, -125.0],
  [898, 101.0, -130.0],
  [932, 108.5, -121.0],
  [970, 115.0, -104.0],
  [1005, 121.5, -86.0],
  [1045, 118.5, -66.0],
  [1088, 117.5, -46.5],
  [1120, 121.5, -51.5],
  [1155, 125.5, -59.0],
  [1190, 134.0, -72.0],
  [1220, 146.5, -81.0],
  [1244, 152.0, -87.5],
  [1278, 143.5, -98.0],
  [1326, 104.0, -103.5],
  [1368, 67.0, -98.5],
  [1400, 46.0, -85.0],
  [1434, 34.0, -64.0],
  [1460, 38.0, -59.5],
  [1480, 102.0, -56.0],
  [1506, 109.0, -56.0],
  [1536, 129.0, -69.0],
  [1560, 115.0, -84.0],
  [1585, 113.5, -94.0],
  [1610, 116.0, -101.0],
  [1640, 113.5, -98.5],
  [1665, 105.0, -91.5],
  [1685, 91.0, -79.5],
  [1702, 71.0, -59.5],
  [1720, 28.0, -28.0],
];

function sampleCurve1D(table: ReadonlyArray<readonly number[]>, y: number): number {
  if (table.length === 0) return 50;
  if (y <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (y >= last[0]) return last[1];
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i];
    const b = table[i + 1];
    if (y >= a[0] && y <= b[0]) {
      const t = (y - a[0]) / Math.max(1e-5, b[0] - a[0]);
      return lerp(a[1], b[1], t);
    }
  }
  return last[1];
}

function sampleCurve2D(table: ReadonlyArray<readonly number[]>, y: number): [number, number] {
  if (table.length === 0) return [40, -40];
  if (y <= table[0][0]) return [table[0][1], table[0][2]];
  const last = table[table.length - 1];
  if (y >= last[0]) return [last[1], last[2]];
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i];
    const b = table[i + 1];
    if (y >= a[0] && y <= b[0]) {
      const t = (y - a[0]) / Math.max(1e-5, b[0] - a[0]);
      return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    }
  }
  return [last[1], last[2]];
}

export function sampleMannequinTorsoHalfW(yMm: number): number {
  const raw = sampleCurve1D(VERTICAL_TORSO_HALF_W, clamp(yMm, 850, MANNEQUIN_NECK_WELD_Y_MM));
  if (yMm >= 1385) {
    return lerp(raw, NECK_COLLAR_HW, smoothstep(1385, MANNEQUIN_NECK_WELD_Y_MM, yMm));
  }
  return clamp(raw, NECK_COLLAR_HW, 175);
}

export function sampleMannequinHeadHalfW(yMm: number): number {
  return sampleCurve1D(VERTICAL_HEAD_HALF_W, clamp(yMm, MANNEQUIN_NECK_WELD_Y_MM, 1720));
}

export function sampleMannequinSideProfile90(yMm: number): {
  zFront: number;
  zBack: number;
  zCenter: number;
} {
  const [zF, zB] = sampleCurve2D(VERTICAL_SIDE_PROFILE_90, clamp(yMm, 0, 1720));
  return { zFront: zF, zBack: zB, zCenter: (zF + zB) * 0.5 };
}

export function sampleMannequinLegSpan(yMm: number): { xIn: number; xOut: number } {
  const [xIn, xOut] = sampleCurve2D(VERTICAL_LEG_SPAN, clamp(yMm, 10, 845));
  const mid = (xIn + xOut) * 0.5;
  const hw = clamp((xOut - xIn) * 0.5, 27.0, 84.0);
  return { xIn: Math.max(4.5, mid - hw), xOut: mid + hw };
}

/**
 * Shared 8-point watertight neck weld collar between Body (`bodySkin`) and Head (`headFace`)
 * at `Y = MANNEQUIN_NECK_WELD_Y_MM = 1434.0 mm`. Guarantees 0.000 mm seam gap & 1:1 normals.
 */
export function getMannequinNeckCollarCoords8(sgn: -1 | 1): Vec3[] {
  const y = MANNEQUIN_NECK_WELD_Y_MM;
  const zC = NECK_COLLAR_ZC;
  const hw = NECK_COLLAR_HW;
  const hF = NECK_COLLAR_HF;
  const hB = NECK_COLLAR_HB;
  return [
    [0, y, zC + hF * 0.98],
    [sgn * hw * 0.42, y, zC + hF * 0.93],
    [sgn * hw * 0.80, y, zC + hF * 0.68],
    [sgn * hw * 1.00, y, zC + hF * 0.28],
    [sgn * hw * 0.99, y, zC - hB * 0.30],
    [sgn * hw * 0.78, y, zC - hB * 0.74],
    [sgn * hw * 0.40, y, zC - hB * 0.95],
    [0, y, zC - hB * 0.96],
  ];
}

export function evalMannequinNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const dx = xMm / NECK_COLLAR_HW;
  const dz = (zMm - NECK_COLLAR_ZC) / ((NECK_COLLAR_HF + NECK_COLLAR_HB) * 0.5);
  return vNorm([dx, 0.08, dz]);
}

// ============================================================================
// 2. SHEET 1 A-POSE HAND & 5 ARTICULATED FINGERS SPECIFICATION (MM)
// ============================================================================
export interface FingerSpecMm {
  name: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
  mcp: Vec3;
  pip: Vec3;
  dip: Vec3;
  tip: Vec3;
  halfW: number;
}

export function buildMannequinHandFingerSpecsMm(sgn: -1 | 1): FingerSpecMm[] {
  const M = MAYA_V2_VERTICAL_METRICS;
  const wrX = M.wristPt[0]; // 264.0
  const wrY = M.wristPt[1]; // 922.0
  const pmX = M.palmCenter[0]; // 292.0
  const pmY = M.palmCenter[1]; // 868.0
  const palmZ = 6.0;

  // Steeper natural ~26° A-pose forearm/hand axis directly from FRONT 0° of vertical sheet
  const axisX = pmX - wrX;
  const axisY = pmY - wrY;
  const axisLen = Math.hypot(axisX, axisY) || 1;
  const ax = axisX / axisLen; // +0.460
  const ay = axisY / axisLen; // -0.888
  // Radial (lateral / thumb side) perpendicular in XY
  const radX = -ay; // +0.888
  const radY = ax; // +0.460

  const mkFinger = (
    name: FingerSpecMm['name'],
    mcpAlong: number,
    mcpRad: number,
    mcpZ: number,
    lengthMm: number,
    splayDeg: number,
    tipZ: number,
    halfW: number,
    zArc: number,
  ): FingerSpecMm => {
    const mcp: Vec3 = [
      sgn * (wrX + ax * mcpAlong + radX * mcpRad),
      wrY + ay * mcpAlong + radY * mcpRad,
      palmZ + mcpZ,
    ];
    const ang = (splayDeg * Math.PI) / 180;
    const dx = ax * Math.cos(ang) + radX * Math.sin(ang);
    const dy = ay * Math.cos(ang) + radY * Math.sin(ang);
    const tip: Vec3 = [
      mcp[0] + sgn * dx * lengthMm,
      mcp[1] + dy * lengthMm,
      palmZ + tipZ,
    ];
    const pip = vLerp(mcp, tip, 0.45);
    pip[2] += zArc * 0.65;
    const dip = vLerp(mcp, tip, 0.75);
    dip[2] += zArc;
    return { name, mcp, pip, dip, tip, halfW };
  };

  // Exact splayed 5-finger silhouette with natural relaxed cascade (`X = 252..364 mm`, `Y = 755..865 mm`)
  return [
    mkFinger('thumb', 38.0, 21.0, 5.5, 52.5, 47.0, 10.2, 7.1, 2.2),
    mkFinger('index', 70.5, 16.5, 1.6, 72.5, 16.5, 4.8, 5.7, 1.9),
    mkFinger('middle', 75.5, 4.0, 0.8, 80.5, 4.0, 4.4, 5.8, 2.2),
    mkFinger('ring', 71.0, -8.5, 0.2, 72.5, -8.0, 4.0, 5.4, 2.4),
    mkFinger('pinky', 64.0, -19.5, -0.5, 56.5, -19.0, 3.2, 4.8, 2.2),
  ];
}

export function buildMannequinBoneLayout(): ProceduralV2BoneLayout {
  const M = MAYA_V2_VERTICAL_METRICS;
  const mm3 = (x: number, y: number, z: number): [number, number, number] => [
    x * 0.001,
    y * 0.001,
    z * 0.001,
  ];

  const toRigFingers = (sgn: -1 | 1) =>
    buildMannequinHandFingerSpecsMm(sgn).map((f) => ({
      name: f.name,
      mcp: mm3(f.mcp[0], f.mcp[1], f.mcp[2]),
      pip: mm3(f.pip[0], f.pip[1], f.pip[2]),
      dip: mm3(f.dip[0], f.dip[1], f.dip[2]),
      tip: mm3(f.tip[0], f.tip[1], f.tip[2]),
    }));

  const pelvisZ = sampleMannequinSideProfile90(900).zCenter;
  const spineZ = sampleMannequinSideProfile90(1065).zCenter;
  const chestZ = sampleMannequinSideProfile90(1245).zCenter;
  const kneeZ = sampleMannequinSideProfile90(490).zCenter;
  const ankleZ = sampleMannequinSideProfile90(95).zCenter;

  const kneeSpan = sampleMannequinLegSpan(490);
  const kneeMidX = (kneeSpan.xIn + kneeSpan.xOut) * 0.5;
  const ankleSpan = sampleMannequinLegSpan(95);
  const ankleMidX = (ankleSpan.xIn + ankleSpan.xOut) * 0.5;

  const eyeX = M.eyeCenterMm[0]; // 43.0
  const eyeY = M.eyeCenterMm[1]; // 1560.0
  const eyeZ = 94.0;

  return {
    hips: mm3(0, 910, pelvisZ),
    pelvisCenter: mm3(0, 882, pelvisZ),
    spine: mm3(0, 1055, spineZ),
    spine1: mm3(0, 1158, spineZ),
    chest: mm3(0, 1265, chestZ * 0.55),
    neck: mm3(0, MANNEQUIN_NECK_WELD_Y_MM + 12, NECK_COLLAR_ZC),
    head: mm3(0, 1492, 4.0),
    jaw: mm3(0, 1500, 44.0),
    eyeL: mm3(-eyeX, eyeY, eyeZ),
    eyeR: mm3(eyeX, eyeY, eyeZ),
    eyelidUpL: mm3(-eyeX, eyeY + 12, eyeZ + 11),
    eyelidUpR: mm3(eyeX, eyeY + 12, eyeZ + 11),
    eyelidLoL: mm3(-eyeX, eyeY - 11, eyeZ + 9),
    eyelidLoR: mm3(eyeX, eyeY - 11, eyeZ + 9),
    upperLip: mm3(0, 1509, 110),
    lowerLip: mm3(0, 1503, 109),
    mouthCornerL: mm3(-16.5, 1506, 102),
    mouthCornerR: mm3(16.5, 1506, 102),
    crown: mm3(0, 1720, -2),
    hairBackMid: mm3(0, 1570, -94),
    hairBackTip: mm3(0, 1440, -88),
    clavicleL: mm3(-54, 1368, -6),
    clavicleR: mm3(54, 1368, -6),
    shoulderL: mm3(-M.shoulderPt[0], M.shoulderPt[1], -9),
    shoulderR: mm3(M.shoulderPt[0], M.shoulderPt[1], -9),
    elbowL: mm3(-M.elbowPt[0], M.elbowPt[1], -12),
    elbowR: mm3(M.elbowPt[0], M.elbowPt[1], -12),
    wristL: mm3(-M.wristPt[0], M.wristPt[1], 4),
    wristR: mm3(M.wristPt[0], M.wristPt[1], 4),
    fingersL: toRigFingers(-1),
    fingersR: toRigFingers(1),
    thighL: mm3(-86, 855, pelvisZ),
    thighR: mm3(86, 855, pelvisZ),
    shinL: mm3(-kneeMidX, 490, kneeZ),
    shinR: mm3(kneeMidX, 490, kneeZ),
    footL: mm3(-ankleMidX, 95, ankleZ),
    footR: mm3(ankleMidX, 95, ankleZ),
    heelL: mm3(-ankleMidX, 18, -68),
    heelR: mm3(ankleMidX, 18, -68),
    toeBaseL: mm3(-ankleMidX, 14, 96),
    toeBaseR: mm3(ankleMidX, 14, 96),
  };
}

// ============================================================================
// 3. MANIFOLD FACET-CAGE BUILDER & BOTSCH-KOBBELT EQUILATERAL REMESHER
//    (PN-Hermite Split + Winding-Safe Equilateral Edge Flip + Taubin Relax)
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
  /** Optional micro-surface tag: 0 = skin, 1 = recessed U-contour nail sulcus, 2 = integrated nail plate */
  surfaceTag?: number;
}

export function sp(x: number, y: number, z: number, pin = false): SculptPt3 {
  return { p: [x, y, z], pin };
}

export function createManifoldCageBuilder() {
  const tris: RawSculptTri[] = [];

  const paintTri = (
    A: SculptPt3,
    B: SculptPt3,
    C: SculptPt3,
    group: number,
    outHint: Vec3,
    noRemesh = false,
    surfaceTag?: number,
  ) => {
    const d1 = vSub(B.p, A.p);
    const d2 = vSub(C.p, A.p);
    const cross = vCross(d1, d2);
    if (Math.hypot(cross[0], cross[1], cross[2]) < 1e-5) return;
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
      surfaceTag,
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
    surfaceTag?: number,
  ) => {
    if (diagAC) {
      paintTri(A, B, C, group, outHint, noRemesh, surfaceTag);
      paintTri(A, C, D, group, outHint, noRemesh, surfaceTag);
    } else {
      paintTri(A, B, D, group, outHint, noRemesh, surfaceTag);
      paintTri(B, C, D, group, outHint, noRemesh, surfaceTag);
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
      if (Math.hypot(hint[0], hint[1], hint[2]) < 1e-3) hint = [0, 0, 1];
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
    paintOpenChainBand(
      [...upperOct.slice(0, n), upperOct[0]],
      [...lowerOct.slice(0, n), lowerOct[0]],
      centerUpper,
      centerLower,
      group,
    );
  };

  const paintStepContourBand = (
    upperLoop: ReadonlyArray<SculptPt3>,
    lowerLoop: ReadonlyArray<SculptPt3>,
    centerUpper: Vec3,
    centerLower: Vec3,
    group: number,
  ) => {
    const m = upperLoop.length;
    const n = lowerLoop.length;
    if (m < 3 || n < 3) return;
    if (m === n) {
      paintClosedContourBand(upperLoop, lowerLoop, centerUpper, centerLower, group);
      return;
    }
    const axisMid = vLerp(centerUpper, centerLower, 0.5);
    const hintOf = (pts: SculptPt3[]): Vec3 => {
      let sx = 0, sy = 0, sz = 0;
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
        const A0 = upperLoop[i];
        const A1 = upperLoop[(i + 1) % m];
        const j0 = Math.round((i * n) / m);
        const j1 = Math.round(((i + 1) * n) / m);
        if (j1 <= j0) {
          const B0 = lowerLoop[j0 % n];
          paintTri(A0, A1, B0, group, hintOf([A0, A1, B0]));
        } else {
          for (let k = j0; k < j1 - 1; k++) {
            const B0 = lowerLoop[k % n];
            const B1 = lowerLoop[(k + 1) % n];
            paintTri(A0, B1, B0, group, hintOf([A0, B0, B1]));
          }
          const Bprev = lowerLoop[(j1 - 1) % n];
          const Bnext = lowerLoop[j1 % n];
          const dAC = Math.hypot(Bnext.p[0] - A0.p[0], Bnext.p[1] - A0.p[1], Bnext.p[2] - A0.p[2]);
          const dBD = Math.hypot(Bprev.p[0] - A1.p[0], Bprev.p[1] - A1.p[1], Bprev.p[2] - A1.p[2]);
          paintFacet(A0, A1, Bnext, Bprev, group, hintOf([A0, A1, Bnext, Bprev]), dAC <= dBD);
        }
      }
    } else {
      for (let j = 0; j < n; j++) {
        const B0 = lowerLoop[j];
        const B1 = lowerLoop[(j + 1) % n];
        const i0 = Math.round((j * m) / n);
        const i1 = Math.round(((j + 1) * m) / n);
        if (i1 <= i0) {
          const A0 = upperLoop[i0 % m];
          paintTri(A0, B1, B0, group, hintOf([A0, B0, B1]));
        } else {
          for (let k = i0; k < i1 - 1; k++) {
            const A0 = upperLoop[k % m];
            const A1 = upperLoop[(k + 1) % m];
            paintTri(A0, A1, B0, group, hintOf([A0, A1, B0]));
          }
          const Aprev = upperLoop[(i1 - 1) % m];
          const Anext = upperLoop[i1 % m];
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

interface RemeshVert {
  p: Vec3;
  pin: boolean;
  isSeam: boolean;
  isCorner: boolean;
}

interface RemeshTri {
  a: number;
  b: number;
  c: number;
  group: number;
  surfaceTag?: number;
  dead?: boolean;
}

/**
 * Full Botsch-Kobbelt Adaptive Isotropic Remesher:
 *  1) 7-mask PN-Hermite edge split (0 T-junctions)
 *  2) Winding-safe equilateral edge flip (destroys all horizontal stacked bands!)
 *  3) Volume-preserving tangential + Taubin smoothing
 */
export function remeshManifoldBodyAdaptive(
  rawTris: RawSculptTri[],
  targetEdgeMm: (p: Vec3, group: number) => number,
  iterations = 3,
  hermiteCurveScale = 0.08,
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

  const verts: RemeshVert[] = [];
  const tris: RemeshTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddV = (p: Vec3, pin: boolean): number => {
    const key = `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const ex = vMap.get(key);
    if (ex !== undefined) {
      if (pin) verts[ex].pin = true;
      return ex;
    }
    const idx = verts.length;
    verts.push({ p: [p[0], p[1], p[2]], pin, isSeam: false, isCorner: false });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < remeshSet.length; i++) {
    const tr = remeshSet[i];
    const a = getOrAddV(tr.a, Boolean(tr.pinA));
    const b = getOrAddV(tr.b, Boolean(tr.pinB));
    const c = getOrAddV(tr.c, Boolean(tr.pinC));
    if (a === b || b === c || c === a) continue;
    tris.push({ a, b, c, group: tr.group, surfaceTag: tr.surfaceTag });
  }

  // Enforce consistent outward 2-manifold winding across every connected component
  {
    const edgeToTris = new Map<string, number[]>();
    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti];
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
        const key = edgeKey(u, v);
        const list = edgeToTris.get(key);
        if (list) list.push(ti);
        else edgeToTris.set(key, [ti]);
      }
    }

    const dirMatch = (t: RemeshTri, u: number, v: number): boolean =>
      (t.a === u && t.b === v) || (t.b === u && t.c === v) || (t.c === u && t.a === v);

    const visited = new Uint8Array(tris.length);
    for (let start = 0; start < tris.length; start++) {
      if (visited[start]) continue;
      visited[start] = 1;
      const comp: number[] = [start];
      const queue: number[] = [start];

      for (let qh = 0; qh < queue.length; qh++) {
        const curIdx = queue[qh];
        const tCur = tris[curIdx];
        for (const [u, v] of [[tCur.a, tCur.b], [tCur.b, tCur.c], [tCur.c, tCur.a]] as const) {
          const neighbors = edgeToTris.get(edgeKey(u, v));
          if (!neighbors || neighbors.length !== 2) continue;
          const nbIdx = neighbors[0] === curIdx ? neighbors[1] : neighbors[0];
          if (visited[nbIdx]) continue;
          const tNb = tris[nbIdx];
          // Consistent manifold neighbors MUST traverse the shared edge in opposite directions
          if (dirMatch(tNb, u, v)) {
            const tmp = tNb.b;
            tNb.b = tNb.c;
            tNb.c = tmp;
          }
          visited[nbIdx] = 1;
          comp.push(nbIdx);
          queue.push(nbIdx);
        }
      }

      // Check outward orientation of the connected component using signed volume around its centroid
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let i = 0; i < comp.length; i++) {
        const t = tris[comp[i]];
        const pa = verts[t.a].p;
        const pb = verts[t.b].p;
        const pc = verts[t.c].p;
        cx += (pa[0] + pb[0] + pc[0]) / 3;
        cy += (pa[1] + pb[1] + pc[1]) / 3;
        cz += (pa[2] + pb[2] + pc[2]) / 3;
      }
      cx /= comp.length;
      cy /= comp.length;
      cz /= comp.length;

      let signedVol = 0;
      for (let i = 0; i < comp.length; i++) {
        const t = tris[comp[i]];
        const pa = verts[t.a].p;
        const pb = verts[t.b].p;
        const pc = verts[t.c].p;
        const cross = vCross(vSub(pb, pa), vSub(pc, pa));
        const mx = (pa[0] + pb[0] + pc[0]) / 3 - cx;
        const my = (pa[1] + pb[1] + pc[1]) / 3 - cy;
        const mz = (pa[2] + pb[2] + pc[2]) / 3 - cz;
        signedVol += mx * cross[0] + my * cross[1] + mz * cross[2];
      }
      if (signedVol < 0) {
        for (let i = 0; i < comp.length; i++) {
          const t = tris[comp[i]];
          const tmp = t.b;
          t.b = t.c;
          t.c = tmp;
        }
      }
    }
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
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
        const key = edgeKey(u, v);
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
        if ((t0.surfaceTag ?? 0) !== (t1.surfaceTag ?? 0)) {
          seam = true;
        } else {
          const n0 = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
          const n1 = triUnitNormal(verts[t1.a].p, verts[t1.b].p, verts[t1.c].p);
          if (vDot(n0, n1) < -0.15) seam = true;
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
    // 1. PN-Hermite Adaptive Split (7 masks -> 0 T-junctions)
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
        const midP: Vec3 = [(pu[0] + pv[0]) * 0.5, (pu[1] + pv[1]) * 0.5, (pu[2] + pv[2]) * 0.5];
        let grp = 1;
        for (let k = 0; k < list.length; k++) grp = Math.max(grp, tris[list[k]].group);
        const target = targetEdgeMm(midP, grp);
        if (len <= target * 1.30) return;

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
          const emit = (a: number, b: number, c: number) =>
            tris.push({ a, b, c, group: t.group, surfaceTag: t.surfaceTag });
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

    // 2. Winding-safe equilateral edge flips (2 passes per iter -> breaks EVERY horizontal band!)
    for (let fPass = 0; fPass < 2; fPass++) {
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
        if (t0.dead || t1.dead) return;

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        // Never flip across the X=0 symmetry plane
        if (Math.abs(verts[u].p[0]) < 0.14 && Math.abs(verts[v].p[0]) < 0.14) return;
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
        if (qAfter <= qBefore + 0.04) return;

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

    // 3. Volume-preserving tangential relaxation + Taubin surface smoothing
    {
      const { vNorms, seamEdges } = analyzeTopology();
      const sumX = new Float64Array(verts.length);
      const sumY = new Float64Array(verts.length);
      const sumZ = new Float64Array(verts.length);
      const cnt = new Int32Array(verts.length);

      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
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
        // Pure tangential slide to make equilateral triangles without shrinking volume
        v.p[0] = midline ? 0 : v.p[0] + (dx - dotN * n[0]) * 0.48;
        v.p[1] += (dy - dotN * n[1]) * 0.48;
        v.p[2] += (dz - dotN * n[2]) * 0.48;
      }

      // Gentle volume-preserving Taubin pass (+0.34 / -0.32) for silky anime anatomy
      const passTaubin = (lambda: number) => {
        const nx = new Float64Array(verts.length);
        const ny = new Float64Array(verts.length);
        const nz = new Float64Array(verts.length);
        const sx = new Float64Array(verts.length);
        const sy = new Float64Array(verts.length);
        const sz = new Float64Array(verts.length);
        const c = new Int32Array(verts.length);
        for (let ti = 0; ti < tris.length; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const) {
            sx[u] += verts[v].p[0]; sy[u] += verts[v].p[1]; sz[u] += verts[v].p[2]; c[u]++;
            sx[v] += verts[u].p[0]; sy[v] += verts[u].p[1]; sz[v] += verts[u].p[2]; c[v]++;
          }
        }
        for (let vi = 0; vi < verts.length; vi++) {
          const v = verts[vi];
          if (v.pin || v.isSeam || v.isCorner || c[vi] < 3) {
            nx[vi] = v.p[0]; ny[vi] = v.p[1]; nz[vi] = v.p[2];
            continue;
          }
          const midline = Math.abs(v.p[0]) < 0.14;
          nx[vi] = midline ? 0 : v.p[0] + (sx[vi] / c[vi] - v.p[0]) * lambda;
          ny[vi] = v.p[1] + (sy[vi] / c[vi] - v.p[1]) * lambda;
          nz[vi] = v.p[2] + (sz[vi] / c[vi] - v.p[2]) * lambda;
        }
        for (let vi = 0; vi < verts.length; vi++) {
          verts[vi].p[0] = nx[vi];
          verts[vi].p[1] = ny[vi];
          verts[vi].p[2] = nz[vi];
        }
      };
      // True volume-preserving Taubin (1995) filter (lambda + mu < 0 -> zero shoulder/limb/digit shrinkage!)
      passTaubin(0.30);
      passTaubin(-0.318);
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
      surfaceTag: t.surfaceTag,
    });
  }
  return out.concat(passthrough);
}

// ============================================================================
// 4. SHEET 1 BALD MANNEQUIN WATERTIGHT 2-MANIFOLD BODY CAGE
//    (Torso + Bust + Pelvis + Glenoid Welded A-Pose Arms + 10 Welded Fingers
//     + Pelvic Saddle Welded Legs + Grounded Bare Feet + 10 Welded Toes)
// ============================================================================
interface HalfTorsoSection8 {
  y: number;
  zCenter: number;
  pts: [SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3];
}

function makeMannequinHalfTorsoSection8(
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
    lateralZCenter?: number;
    pin?: boolean;
  },
): HalfTorsoSection8 {
  const halfW = opts?.halfWOverride ?? sampleMannequinTorsoHalfW(yMm);
  const side = sampleMannequinSideProfile90(yMm);
  const pin = Boolean(opts?.pin);

  const sternDip = opts?.sternumValleyDipMm ?? 0;
  const bustAdd = opts?.bustApexAddMm ?? 0;
  const navelDip = opts?.navelDipMm ?? 0;
  const gluteAdd = opts?.glutePeakAddMm ?? 0;
  const gluteCleft = opts?.gluteCleftMm ?? 0;
  const spineGroove = opts?.spineGrooveMm ?? 3.2;
  const wallR = opts?.flankWallRatio ?? 0.36;

  const zFBase = side.zFront - sternDip;
  const zBBase = side.zBack + gluteAdd * 0.30;
  const zC = (zFBase + zBBase) * 0.5;
  const latZC = opts?.lateralZCenter ?? zC;
  const hF = Math.max(24, zFBase - zC);
  const hB = Math.max(24, zC - zBBase);

  const p0 = sp(0, yMm, zFBase - navelDip, pin);
  const p1 = sp(sgn * halfW * 0.42, yMm, zFBase + bustAdd, pin);
  const p2 = sp(sgn * halfW * 0.79, yMm, lerp(latZC, zFBase + bustAdd * 0.44, 0.76), pin);
  const p3 = sp(sgn * halfW * 1.00, yMm, latZC + hF * wallR, pin);
  const p4 = sp(sgn * halfW * 0.99, yMm, latZC - hB * (wallR + 0.02), pin);
  const p5 = sp(sgn * halfW * 0.76, yMm, lerp(latZC, side.zBack, 0.78) - gluteAdd * 0.25, pin);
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
  const diagF = clamp(0.68 + ((opts?.flatFront ?? 0.44) - 0.44) * 0.25, 0.64, 0.76);
  const diagB = clamp(0.68 + ((opts?.flatBack ?? 0.40) - 0.40) * 0.25, 0.64, 0.76);
  const mk = (ku: number, kv: number): SculptPt3 => {
    const hv = kv >= 0 ? halfVFront : halfVBack;
    return sp(
      center[0] + axisU[0] * (ku * halfU) + axisV[0] * (kv * hv),
      center[1] + axisU[1] * (ku * halfU) + axisV[1] * (kv * hv),
      center[2] + axisU[2] * (ku * halfU) + axisV[2] * (kv * hv),
      pin,
    );
  };
  // Zero-twist anatomical 8-point contour aligned 1-to-1 with glenoidLoop8[0..7]
  return [
    mk(1.0, 0.0),
    mk(diagF, diagF),
    mk(0.0, 1.0),
    mk(-diagF, diagF),
    mk(-1.0, 0.0),
    mk(-diagB, -diagB),
    mk(0.0, -1.0),
    mk(diagB, -diagB),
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

export function buildMannequinBodyCage(): RawSculptTri[] {
  const b = createManifoldCageBuilder();
  const M = MAYA_V2_VERTICAL_METRICS;
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  const pelvisSide = sampleMannequinSideProfile90(858);
  const crotchAntMid = sp(0, 858, pelvisSide.zCenter + 34.0);
  const crotchApex = sp(0, 850, pelvisSide.zCenter + 2.0, true);
  const crotchPostMid = sp(0, 858, pelvisSide.zCenter - 38.0);

  for (const sgn of [-1, 1] as const) {
    // ── A. NECK WELD COLLAR (Y=1434) -> CLAVICLES -> BUST -> WAIST -> PELVIS ──
    const collarCoords = getMannequinNeckCollarCoords8(sgn);
    const sNeckWeld: HalfTorsoSection8 = {
      y: MANNEQUIN_NECK_WELD_Y_MM,
      zCenter: NECK_COLLAR_ZC,
      pts: collarCoords.map((c) => sp(c[0], c[1], c[2], true)) as HalfTorsoSection8['pts'],
    };

    const sTrap = makeMannequinHalfTorsoSection8(sgn, 1396, {
      halfWOverride: 108,
      sternumValleyDipMm: 2.5,
      spineGrooveMm: 2.8,
      flankWallRatio: 0.34,
    });
    const sClav = makeMannequinHalfTorsoSection8(sgn, 1366, {
      halfWOverride: 142,
      sternumValleyDipMm: 5.0,
      spineGrooveMm: 3.4,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sGlenoid = makeMannequinHalfTorsoSection8(sgn, 1324, {
      halfWOverride: 152,
      sternumValleyDipMm: 8.0,
      bustApexAddMm: 5.5,
      spineGrooveMm: 4.2,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sAxilla = makeMannequinHalfTorsoSection8(sgn, 1278, {
      halfWOverride: 138,
      sternumValleyDipMm: 14.0,
      bustApexAddMm: 16.5,
      spineGrooveMm: 4.4,
      flankWallRatio: 0.30,
      lateralZCenter: -8.0,
    });
    const sBust = makeMannequinHalfTorsoSection8(sgn, 1244, {
      sternumValleyDipMm: 20.0,
      bustApexAddMm: 21.0,
      spineGrooveMm: 4.6,
    });
    const sUnderBust = makeMannequinHalfTorsoSection8(sgn, 1192, {
      sternumValleyDipMm: 5.5,
      bustApexAddMm: 0.0,
      spineGrooveMm: 4.2,
    });
    const sRibLow = makeMannequinHalfTorsoSection8(sgn, 1142, {
      spineGrooveMm: 4.2,
    });
    const sWaist = makeMannequinHalfTorsoSection8(sgn, 1088, {
      navelDipMm: 4.2,
      spineGrooveMm: 5.0,
    });
    const sIliac = makeMannequinHalfTorsoSection8(sgn, 1005, {
      glutePeakAddMm: 4.0,
      spineGrooveMm: 3.6,
    });
    const sHip = makeMannequinHalfTorsoSection8(sgn, 932, {
      glutePeakAddMm: 7.5,
      gluteCleftMm: 6.0,
      spineGrooveMm: 2.8,
    });
    const sGlutePeak = makeMannequinHalfTorsoSection8(sgn, 898, {
      glutePeakAddMm: 8.5,
      gluteCleftMm: 7.5,
      spineGrooveMm: 2.2,
    });
    const sPelvisLow = makeMannequinHalfTorsoSection8(sgn, 864, {
      glutePeakAddMm: 0.8,
      gluteCleftMm: 3.2,
      spineGrooveMm: 1.5,
    });

    const connectTorso = (up: HalfTorsoSection8, lo: HalfTorsoSection8) => {
      b.paintOpenChainBand(up.pts, lo.pts, [0, up.y, up.zCenter], [0, lo.y, lo.zCenter], GRP_TORSO);
    };
    connectTorso(sNeckWeld, sTrap);
    connectTorso(sTrap, sClav);

    // Anterior bust/chest & posterior upper back cover [0..3] and [4..7] cleanly off the glenoid socket
    for (const [up, lo] of [[sClav, sGlenoid], [sGlenoid, sAxilla]] as const) {
      b.paintOpenChainBand(
        [up.pts[0], up.pts[1], up.pts[2], up.pts[3]],
        [lo.pts[0], lo.pts[1], lo.pts[2], lo.pts[3]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        GRP_TORSO,
      );
      b.paintOpenChainBand(
        [up.pts[4], up.pts[5], up.pts[6], up.pts[7]],
        [lo.pts[4], lo.pts[5], lo.pts[6], lo.pts[7]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        GRP_TORSO,
      );
    }

    const lowerTorso = [sAxilla, sBust, sUnderBust, sRibLow, sWaist, sIliac, sHip, sGlutePeak, sPelvisLow];
    for (let i = 0; i < lowerTorso.length - 1; i++) {
      connectTorso(lowerTorso[i], lowerTorso[i + 1]);
    }

    // ── B. CLEAN CONTINUOUS GLENOID -> DELTOID HOOD -> OPEN 38° A-POSE ARMS -> MANIFOLD PALM & 5 FINGERS ──
    const acromionTop = sp(sgn * 160.0, 1366.0, -8.0);
    const axFloor = sp(sgn * 149.0, 1279.0, -8.0);
    const glenoidLoop8: SculptPt3[] = [
      acromionTop,
      sClav.pts[3],
      sGlenoid.pts[3],
      sAxilla.pts[3],
      axFloor,
      sAxilla.pts[4],
      sGlenoid.pts[4],
      sClav.pts[4],
    ];

    b.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, GRP_TORSO, [sgn * 0.55, 0.84, 0]);
    b.paintTri(sAxilla.pts[3], axFloor, sAxilla.pts[4], GRP_TORSO, [sgn * 0.16, -0.98, 0]);

    const glenoidCenter: Vec3 = [
      glenoidLoop8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];

    const shPt: Vec3 = [sgn * M.shoulderPt[0], M.shoulderPt[1], -9.0];
    const elPt: Vec3 = [sgn * M.elbowPt[0], M.elbowPt[1], -12.0];
    const wrPt: Vec3 = [sgn * M.wristPt[0], M.wristPt[1], 4.0];

    // Monotonically outward glenoid collar -> deltoid dome -> insertion -> bicep (ZERO inward axilla fold!)
    const stShoulderCap: Vec3 = [sgn * (M.shoulderPt[0] + 20.0), M.shoulderPt[1] - 10.0, -9.0];
    const stDelt: Vec3 = vLerp(shPt, elPt, 0.28);
    stDelt[2] = -10.5;
    const stDeltInsert: Vec3 = vLerp(shPt, elPt, 0.48);
    stDeltInsert[2] = -11.5;
    const stBicep: Vec3 = vLerp(shPt, elPt, 0.72);
    stBicep[2] = -12.0;
    const stElbow: Vec3 = elPt;
    const stForeHi: Vec3 = vLerp(elPt, wrPt, 0.36);
    const stForeLo: Vec3 = vLerp(elPt, wrPt, 0.72);
    const stWrist: Vec3 = wrPt;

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

    const upDir = vSub(stElbow, stShoulderCap);
    const capDir: Vec3 = vNorm([sgn * 0.88, -0.47, -0.02]);
    const deltDir: Vec3 = vNorm([sgn * 0.72, -0.69, -0.02]);
    const loDir = vSub(stWrist, stElbow);
    const midDir = vNorm(vAdd(vNorm(upDir), vNorm(loDir)));

    const armShoulderCap = buildArmOct(stShoulderCap, capDir, 41.0, 39.5, 39.5, 0.42);
    const armDelt = buildArmOct(stDelt, deltDir, 36.5, 35.0, 34.5, 0.42);
    const armDeltInsert = buildArmOct(stDeltInsert, upDir, 32.5, 31.5, 31.0, 0.42);
    const armBicep = buildArmOct(stBicep, upDir, 31.5, 30.0, 29.5, 0.44);
    const armElbow = buildArmOct(stElbow, midDir, 28.0, 26.0, 27.0, 0.48);
    const armForeHi = buildArmOct(stForeHi, loDir, 28.0, 25.5, 24.5, 0.44);
    const armForeLo = buildArmOct(stForeLo, loDir, 22.0, 19.5, 19.0, 0.50);
    const armWrist = buildArmOct(stWrist, loDir, 18.0, 12.2, 11.6, 0.56);

    b.paintClosedContourBand(glenoidLoop8, armShoulderCap, glenoidCenter, stShoulderCap, GRP_ARM);
    b.paintClosedContourBand(armShoulderCap, armDelt, stShoulderCap, stDelt, GRP_ARM);
    b.paintClosedContourBand(armDelt, armDeltInsert, stDelt, stDeltInsert, GRP_ARM);
    b.paintClosedContourBand(armDeltInsert, armBicep, stDeltInsert, stBicep, GRP_ARM);
    b.paintClosedContourBand(armBicep, armElbow, stBicep, stElbow, GRP_ARM);
    b.paintClosedContourBand(armElbow, armForeHi, stElbow, stForeHi, GRP_ARM);
    b.paintClosedContourBand(armForeHi, armForeLo, stForeHi, stForeLo, GRP_ARM);
    b.paintClosedContourBand(armForeLo, armWrist, stForeLo, stWrist, GRP_ARM);

    // ── C. 100% WATERTIGHT 2-MANIFOLD PALM + ZERO-FOLD THUMB SPLIT + SLOPED WEBS + 5 FINGERS ──
    const fingers = buildMannequinHandFingerSpecsMm(sgn);
    const [fThumb, fIndex, fMiddle, fRing, fPinky] = fingers;

    const cKnuckleMid: Vec3 = [
      (fIndex.mcp[0] + fMiddle.mcp[0] + fRing.mcp[0] + fPinky.mcp[0]) * 0.25,
      (fIndex.mcp[1] + fMiddle.mcp[1] + fRing.mcp[1] + fPinky.mcp[1]) * 0.25,
      6.5,
    ];
    const palmAxis = vNorm(vSub(cKnuckleMid, stWrist));
    const palmRawAnt: Vec3 = [0, 0, 1];
    const palmPalmar = vNorm(vSub(palmRawAnt, vScale(palmAxis, vDot(palmRawAnt, palmAxis))));
    const palmDorsal = vScale(palmPalmar, -1);
    const palmRadial = vScale(vNorm(vCross(palmPalmar, palmAxis)), sgn);
    const palmUlnar = vScale(palmRadial, -1);

    const cPalmCarpal = vLerp(stWrist, cKnuckleMid, 0.22);
    const mkPalmPt = (base: Vec3, kRad: number, kPalm: number, hw: number, hp: number, hd: number, pin = false): SculptPt3 => {
      const kp = kPalm >= 0 ? hp : hd;
      return sp(
        base[0] + palmRadial[0] * (kRad * hw) + palmPalmar[0] * (kPalm * kp),
        base[1] + palmRadial[1] * (kRad * hw) + palmPalmar[1] * (kPalm * kp),
        base[2] + palmRadial[2] * (kRad * hw) + palmPalmar[2] * (kPalm * kp),
        pin,
      );
    };

    // Index [0] = radial (+1, 0) aligned 1:1 with armWrist[0] -> zero wrist twist
    const palmCarpal10: SculptPt3[] = [
      mkPalmPt(cPalmCarpal, 1.00, 0.00, 21.2, 10.4, 9.6),
      mkPalmPt(cPalmCarpal, 0.80, 0.68, 21.2, 11.0, 9.6),
      mkPalmPt(cPalmCarpal, 0.28, 0.98, 21.2, 10.2, 9.6),
      mkPalmPt(cPalmCarpal, -0.32, 0.98, 21.2, 10.0, 9.6),
      mkPalmPt(cPalmCarpal, -0.82, 0.68, 21.2, 10.0, 9.6),
      mkPalmPt(cPalmCarpal, -1.00, 0.00, 21.2, 9.6, 9.6),
      mkPalmPt(cPalmCarpal, -0.80, -0.70, 21.2, 9.6, 9.4),
      mkPalmPt(cPalmCarpal, -0.28, -0.98, 21.2, 9.6, 9.6),
      mkPalmPt(cPalmCarpal, 0.32, -0.96, 21.2, 9.6, 9.6),
      mkPalmPt(cPalmCarpal, 0.82, -0.66, 21.2, 9.6, 9.4),
    ];
    b.paintStepContourBand(armWrist, palmCarpal10, stWrist, cPalmCarpal, GRP_HAND);

    const cPalmMid = vLerp(stWrist, cKnuckleMid, 0.40);
    // Smooth, strictly convex proximal-mid palm contour (strictly proximal to thumb bifurcation -> zero fold!)
    const palmMid12: SculptPt3[] = [
      mkPalmPt(cPalmMid, 0.64, -0.76, 23.2, 9.5, 9.1),
      mkPalmPt(cPalmMid, 0.96, -0.36, 23.2, 9.7, 9.1),
      mkPalmPt(cPalmMid, 1.06, 0.14, 23.2, 10.2, 9.1),
      mkPalmPt(cPalmMid, 0.96, 0.64, 23.2, 10.8, 9.1),
      mkPalmPt(cPalmMid, 0.62, 0.92, 23.2, 10.2, 9.1),
      mkPalmPt(cPalmMid, 0.18, 0.98, 23.2, 9.2, 9.1),
      mkPalmPt(cPalmMid, -0.38, 0.94, 23.2, 9.4, 9.1),
      mkPalmPt(cPalmMid, -0.92, 0.50, 23.2, 9.4, 9.1),
      mkPalmPt(cPalmMid, -0.96, -0.28, 23.2, 9.2, 9.1),
      mkPalmPt(cPalmMid, -0.68, -0.84, 23.2, 9.2, 9.3),
      mkPalmPt(cPalmMid, -0.14, -0.98, 23.2, 9.2, 9.3),
      mkPalmPt(cPalmMid, 0.34, -0.94, 23.2, 9.2, 9.3),
    ];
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

    // Exact 2-manifold thumb-palm bifurcation: thBaseHex[1..3] IS the shared thumb-index web seam (monotonically distal -> zero fold!)
    const thDir0 = vSub(fThumb.pip, fThumb.mcp);
    const thDUnit0 = vNorm(thDir0);
    const thDors0 = vNorm(vSub(palmDorsal, vScale(thDUnit0, vDot(palmDorsal, thDUnit0))));
    const thUln0 = vScale(vNorm(vCross(thDors0, thDUnit0)), sgn);
    const thBaseCenter = vLerp(cPalmMid, fThumb.mcp, 0.78);
    const thBaseHex = makePhalanxHex6(
      thBaseCenter,
      thUln0,
      thDors0,
      fThumb.halfW * 1.04,
      fThumb.halfW * 0.86,
      fThumb.halfW * 0.92,
    );
    const w01Dors = thBaseHex[1];
    const w01Web = thBaseHex[2];
    const w01Palm = thBaseHex[3];
    const thumbOuterArc5: SculptPt3[] = [
      w01Dors,
      thBaseHex[0],
      thBaseHex[5],
      thBaseHex[4],
      w01Palm,
    ];

    const cDistalPalmWeb = vLerp(cPalmMid, cKnuckleMid, 0.50);
    // Exact 9-point chain matching [...palmMid12.slice(4, 12), palmMid12[0]] (length 9 -> 0 dropped quads!)
    const distalPalmArc9: SculptPt3[] = [
      w01Palm,
      mkPalmPt(cDistalPalmWeb, 0.42, 0.92, 22.8, 8.4, 8.6),
      mkPalmPt(cDistalPalmWeb, -0.14, 0.94, 22.8, 8.2, 8.6),
      mkPalmPt(cDistalPalmWeb, -0.72, 0.72, 22.8, 8.2, 8.4),
      mkPalmPt(cDistalPalmWeb, -0.98, 0.10, 22.8, 8.2, 8.4),
      mkPalmPt(cDistalPalmWeb, -0.84, -0.64, 22.8, 8.2, 8.4),
      mkPalmPt(cDistalPalmWeb, -0.26, -0.96, 22.8, 8.2, 8.6),
      mkPalmPt(cDistalPalmWeb, 0.36, -0.94, 22.8, 8.2, 8.6),
      w01Dors,
    ];

    b.paintOpenChainBand(palmMid12.slice(0, 5), thumbOuterArc5, cPalmMid, thBaseCenter, GRP_HAND);
    b.paintOpenChainBand(
      [...palmMid12.slice(4, 12), palmMid12[0]],
      distalPalmArc9,
      cPalmMid,
      cDistalPalmWeb,
      GRP_HAND,
    );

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
      const rawDors: Vec3 = isThumb ? palmDorsal : palmDorsal;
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

    // Thumb welded chain: exact 1:1 index alignment `[0..5]` with `thMcpHex[0..5]`
    {
      const d01 = vSub(fThumb.pip, fThumb.mcp);
      const d12 = vSub(fThumb.dip, fThumb.pip);
      const d23 = vSub(fThumb.tip, fThumb.dip);
      const thMcpHex = mkDigitHex(fThumb, fThumb.mcp, d01, 1.0, 0.98, false, true);
      const thPipHex = mkDigitHex(fThumb, fThumb.pip, vAdd(d01, d12), 0.93, 0.92, false, true);
      const thDipHex = mkDigitHex(fThumb, fThumb.dip, vAdd(d12, d23), 0.85, 0.84, false, true);
      const thPre1Pos = vLerp(fThumb.dip, fThumb.tip, 0.70);
      const thPre1Hex = mkDigitHex(fThumb, thPre1Pos, d23, 0.75, 0.71, false, true);
      thPre1Hex[0] = sp(thPre1Hex[0].p[0] - palmDorsal[0] * 0.6, thPre1Hex[0].p[1] - palmDorsal[1] * 0.6, thPre1Hex[0].p[2] - palmDorsal[2] * 0.6);
      thPre1Hex[1] = sp(thPre1Hex[1].p[0] - palmDorsal[0] * 0.6, thPre1Hex[1].p[1] - palmDorsal[1] * 0.6, thPre1Hex[1].p[2] - palmDorsal[2] * 0.6);
      const thPre2Pos = vLerp(fThumb.dip, fThumb.tip, 0.92);
      const thPre2Hex = mkDigitHex(fThumb, thPre2Pos, d23, 0.44, 0.40, true, true);

      b.paintClosedContourBand(thBaseHex, thMcpHex, thBaseCenter, fThumb.mcp, GRP_HAND);
      b.paintClosedContourBand(thMcpHex, thPipHex, fThumb.mcp, fThumb.pip, GRP_HAND);
      b.paintClosedContourBand(thPipHex, thDipHex, fThumb.pip, fThumb.dip, GRP_HAND);
      b.paintClosedContourBand(thDipHex, thPre1Hex, fThumb.dip, thPre1Pos, GRP_HAND);
      b.paintClosedContourBand(thPre1Hex, thPre2Hex, thPre1Pos, thPre2Pos, GRP_HAND);
      const thTipApex = sp(fThumb.tip[0], fThumb.tip[1], fThumb.tip[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(thPre2Hex[k], thPre2Hex[(k + 1) % 6], thTipApex, GRP_HAND, vNorm(d23));
      }
    }

    // Closed distal palm loop (shares exact 2 edges w01Dors->w01Web->w01Palm with thumb!)
    const distalPalmClosed9: SculptPt3[] = [...distalPalmArc9, w01Web];

    // Metacarpal Knuckle Arch -> 4 Welded Fingers + 3 Sloped Interdigital Web Saddles
    const mkKnucklePt = (base: Vec3, radOff: number, palmOff: number): SculptPt3 =>
      sp(
        base[0] + palmRadial[0] * radOff + palmPalmar[0] * palmOff,
        base[1] + palmRadial[1] * radOff + palmPalmar[1] * palmOff,
        base[2] + palmRadial[2] * radOff + palmPalmar[2] * palmOff,
      );
    const kIdx = vLerp(cDistalPalmWeb, fIndex.mcp, 0.56);
    const kMid = vLerp(cDistalPalmWeb, fMiddle.mcp, 0.58);
    const kRng = vLerp(cDistalPalmWeb, fRing.mcp, 0.58);
    const kPnk = vLerp(cDistalPalmWeb, fPinky.mcp, 0.56);
    const knuckleArch12: SculptPt3[] = [
      mkKnucklePt(kIdx, 4.8, 5.4),
      mkKnucklePt(kIdx, 0.0, 6.8),
      mkKnucklePt(kMid, 0.0, 7.0),
      mkKnucklePt(kRng, 0.0, 6.6),
      mkKnucklePt(kPnk, -3.8, 5.4),
      mkKnucklePt(kPnk, -7.8, 0.2),
      mkKnucklePt(kPnk, -4.2, -6.2),
      mkKnucklePt(kRng, 0.0, -7.0),
      mkKnucklePt(kMid, 0.0, -7.4),
      mkKnucklePt(kIdx, 0.0, -7.2),
      mkKnucklePt(kIdx, 4.8, -5.6),
      mkKnucklePt(kIdx, 6.8, -0.2),
    ];
    const cKnuckleArch = vLerp(cDistalPalmWeb, cKnuckleMid, 0.58);
    b.paintStepContourBand(distalPalmClosed9, knuckleArch12, cDistalPalmWeb, cKnuckleArch, GRP_HAND);

    const fourFingers = [fIndex, fMiddle, fRing, fPinky];
    const fourBaseHexes: SculptPt3[][] = [];
    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const d01 = vSub(f.pip, f.mcp);
      const hex = mkDigitHex(f, f.mcp, d01, 1.02, 1.00);
      const dn = vNorm(d01);
      // Gently sloped anatomical interdigital webs
      hex[2] = sp(hex[2].p[0] + dn[0] * 2.0, hex[2].p[1] + dn[1] * 2.0, hex[2].p[2] + dn[2] * 2.0);
      hex[5] = sp(hex[5].p[0] + dn[0] * 2.0, hex[5].p[1] + dn[1] * 2.0, hex[5].p[2] + dn[2] * 2.0);
      fourBaseHexes.push(hex);
    }

    const alignPairAlongAxis = (a: SculptPt3, bPt: SculptPt3, axis: Vec3, shiftMm: number) => {
      const da = vDot(a.p, axis);
      const db = vDot(bPt.p, axis);
      const target = (da + db) * 0.5 + shiftMm;
      const sa = target - da;
      const sb = target - db;
      a.p[0] += axis[0] * sa; a.p[1] += axis[1] * sa; a.p[2] += axis[2] * sa;
      bPt.p[0] += axis[0] * sb; bPt.p[1] += axis[1] * sb; bPt.p[2] += axis[2] * sb;
    };

    for (let i = 0; i < 3; i++) {
      const hA = fourBaseHexes[i];
      const hB = fourBaseHexes[i + 1];
      const dFinger = vNorm(vSub(fourFingers[i].pip, fourFingers[i].mcp));
      alignPairAlongAxis(hA[2], hB[5], palmAxis, 1.1);
      alignPairAlongAxis(hA[1], hB[0], palmAxis, -1.3);
      alignPairAlongAxis(hA[3], hB[4], palmAxis, -0.9);
      b.paintFacet(hA[1], hB[0], hB[5], hA[2], GRP_HAND, vAdd(palmDorsal, vScale(dFinger, 0.8)), true);
      b.paintFacet(hA[2], hB[5], hB[4], hA[3], GRP_HAND, vAdd(palmPalmar, vScale(dFinger, 0.8)), true);
    }

    const fingerLoop18: SculptPt3[] = [
      fourBaseHexes[0][4], fourBaseHexes[0][3],
      fourBaseHexes[1][4], fourBaseHexes[1][3],
      fourBaseHexes[2][4], fourBaseHexes[2][3],
      fourBaseHexes[3][4], fourBaseHexes[3][3],
      fourBaseHexes[3][2],
      fourBaseHexes[3][1], fourBaseHexes[3][0],
      fourBaseHexes[2][1], fourBaseHexes[2][0],
      fourBaseHexes[1][1], fourBaseHexes[1][0],
      fourBaseHexes[0][1], fourBaseHexes[0][0],
      fourBaseHexes[0][5],
    ];
    b.paintStepContourBand(knuckleArch12, fingerLoop18, cKnuckleArch, cKnuckleMid, GRP_HAND);

    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const hMcp = fourBaseHexes[i];
      const d01 = vSub(f.pip, f.mcp);
      const d12 = vSub(f.dip, f.pip);
      const d23 = vSub(f.tip, f.dip);

      const hPip = mkDigitHex(f, f.pip, vAdd(d01, d12), 0.92, 0.92);
      const hDip = mkDigitHex(f, f.dip, vAdd(d12, d23), 0.83, 0.82);
      const pre1Pos = vLerp(f.dip, f.tip, 0.70);
      const hPre1 = mkDigitHex(f, pre1Pos, d23, 0.74, 0.70, false);
      hPre1[0] = sp(hPre1[0].p[0], hPre1[0].p[1], hPre1[0].p[2] + 0.6);
      hPre1[1] = sp(hPre1[1].p[0], hPre1[1].p[1], hPre1[1].p[2] + 0.6);
      const pre2Pos = vLerp(f.dip, f.tip, 0.92);
      const hPre2 = mkDigitHex(f, pre2Pos, d23, 0.44, 0.40, true);

      b.paintClosedContourBand(hMcp, hPip, f.mcp, f.pip, GRP_HAND);
      b.paintClosedContourBand(hPip, hDip, f.pip, f.dip, GRP_HAND);
      b.paintClosedContourBand(hDip, hPre1, f.dip, pre1Pos, GRP_HAND);
      b.paintClosedContourBand(hPre1, hPre2, pre1Pos, pre2Pos, GRP_HAND);
      const tipApex = sp(f.tip[0], f.tip[1], f.tip[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(hPre2[k], hPre2[(k + 1) % 6], tipApex, GRP_HAND, vNorm(d23));
      }
    }

    // ── D. PELVIC CROTCH SADDLE -> MANIFOLD LEGS (SHEET 1 X × SHEET 1 Z) ──
    const buildLegOctAtY = (
      yMm: number,
      zFScale: number,
      zBScale: number,
      patellaAddMm = 0,
      tibSharp = 0,
      calfShiftLat = 0,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const span = sampleMannequinLegSpan(yMm);
      const side = sampleMannequinSideProfile90(yMm);
      const cx = sgn * (span.xIn + span.xOut) * 0.5;
      const hw = Math.max(24.0, (span.xOut - span.xIn) * 0.5);
      const zC = side.zCenter;
      const hF = Math.max(24.0, (side.zFront - zC) * zFScale);
      const hB = Math.max(24.0, (zC - side.zBack) * zBScale);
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
    const legSupraKnee = buildLegOctAtY(530, 0.92, 0.92);
    const legKnee = buildLegOctAtY(475, 0.94, 0.92, 4.0, 0.35);
    const legInfraKnee = buildLegOctAtY(425, 0.94, 0.94, 0, 0.65);
    const legCalfPeak = buildLegOctAtY(335, 0.94, 1.00, 0, 0.80, 2.8);
    const legShinLo = buildLegOctAtY(210, 0.95, 0.96, 0, 0.82);
    const legSupraAnkle = buildLegOctAtY(130, 0.96, 0.96, 0, 0.65);
    const legAnkle = buildLegOctAtY(88, 0.98, 0.98, 0, 0.45);

    const q = legThighRoot.pts;
    const pPel = sPelvisLow.pts;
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
      legThighRoot, legThighHi, legThighLo, legSupraKnee, legKnee,
      legInfraKnee, legCalfPeak, legShinLo, legSupraAnkle, legAnkle,
    ];
    for (let i = 0; i < legs.length - 1; i++) {
      b.paintClosedContourBand(legs[i].pts, legs[i + 1].pts, legs[i].center, legs[i + 1].center, GRP_LEG);
    }

    // ── E. SMOOTH GROUNDED BARE FOOT (Y = 0) + MALLEOLI + ARCH + 5 U-DOME WELDED TOES ──
    const ankleSpan = sampleMannequinLegSpan(88);
    const ankleMed = ankleSpan.xIn;
    const ankleLat = ankleSpan.xOut;
    const ankleCx = (ankleMed + ankleLat) * 0.5;
    const ankleZ = legAnkle.center[2]; // ~ -33 mm in Sheet 1 sideProfile

    const footTalus8: SculptPt3[] = [
      sp(sgn * (ankleLat + 0.5), 40.0, ankleZ + 36.0),
      sp(sgn * (ankleCx + 20.0), 48.0, ankleZ + 84.0),
      sp(sgn * (ankleCx - 1.0), 52.0, ankleZ + 100.0),
      sp(sgn * (ankleCx - 21.0), 48.0, ankleZ + 84.0),
      sp(sgn * (ankleMed - 0.5), 44.5, ankleZ + 40.0),
      sp(sgn * (ankleMed + 12.0), 38.0, ankleZ - 36.0),
      sp(sgn * ankleCx, 36.0, ankleZ - 48.0),
      sp(sgn * (ankleLat - 13.0), 38.0, ankleZ - 36.0),
    ];
    const cFootTalus: Vec3 = [sgn * ankleCx, 44.0, ankleZ + 22.0];
    b.paintClosedContourBand(legAnkle.pts, footTalus8, legAnkle.center, cFootTalus, GRP_FOOT);

    const midMed = ankleCx - 31.0;
    const midLat = ankleCx + 31.0;
    const midCx = ankleCx;
    const footMid8: SculptPt3[] = [
      sp(sgn * midLat, 22.0, ankleZ + 66.0),
      sp(sgn * (midCx + 20.0), 38.0, ankleZ + 100.0),
      sp(sgn * midCx, 42.0, ankleZ + 114.0),
      sp(sgn * (midCx - 20.0), 39.0, ankleZ + 100.0),
      sp(sgn * midMed, 24.5, ankleZ + 66.0),
      sp(sgn * (midMed + 8.0), 8.0, ankleZ + 52.0),
      sp(sgn * midCx, 3.0, ankleZ + 50.0),
      sp(sgn * (midLat - 8.5), 0.0, ankleZ + 50.0, true),
    ];
    const cFootMid: Vec3 = [sgn * midCx, 22.0, ankleZ + 76.0];
    b.paintOpenChainBand(footTalus8.slice(0, 5), footMid8.slice(0, 5), cFootTalus, cFootMid, GRP_FOOT);

    const heelLoop10: SculptPt3[] = [
      footMid8[4], footTalus8[4], footTalus8[5], footTalus8[6], footTalus8[7],
      footTalus8[0], footMid8[0], footMid8[7], footMid8[6], footMid8[5],
    ];
    // Strictly convex rounded heel bevel -> grounded heel pad (zero collinear sole crease!)
    const heelGround10: SculptPt3[] = [
      sp(sgn * (midMed + 6.5), 4.8, ankleZ + 30.0),
      sp(sgn * (ankleMed + 6.0), 6.8, ankleZ - 2.0),
      sp(sgn * (ankleMed + 9.5), 7.2, ankleZ - 31.0),
      sp(sgn * ankleCx, 7.2, ankleZ - 42.0),
      sp(sgn * (ankleLat - 10.5), 7.2, ankleZ - 31.0),
      sp(sgn * (ankleLat - 7.0), 6.8, ankleZ - 2.0),
      sp(sgn * (midLat - 5.5), 3.2, ankleZ + 30.0),
      sp(sgn * (midLat - 13.0), 0.0, ankleZ + 36.0, true),
      sp(sgn * ankleCx, 0.8, ankleZ + 38.0),
      sp(sgn * (midMed + 13.0), 3.0, ankleZ + 36.0),
    ];
    b.paintClosedContourBand(heelLoop10, heelGround10, [sgn * ankleCx, 21, ankleZ + 4], [sgn * ankleCx, 5.2, ankleZ - 4], GRP_FOOT);
    const heelPadCenter = sp(sgn * ankleCx, 0.0, ankleZ - 14.0, true);
    for (let k = 0; k < 10; k++) {
      b.paintTri(heelGround10[(k + 1) % 10], heelGround10[k], heelPadCenter, GRP_FOOT, [0, -1, 0]);
    }

    const ballMed = ankleCx - 34.0;
    const ballLat = ankleCx + 34.0;
    const ballCx = ankleCx;
    const footBall8: SculptPt3[] = [
      sp(sgn * ballLat, 11.0, ankleZ + 106.0),
      sp(sgn * (ballCx + 20.0), 21.0, ankleZ + 114.0),
      sp(sgn * ballCx, 25.5, ankleZ + 124.0),
      sp(sgn * (ballCx - 20.0), 24.0, ankleZ + 126.0),
      sp(sgn * ballMed, 12.5, ankleZ + 122.0),
      sp(sgn * (ballMed + 8.5), 0.0, ankleZ + 118.0, true),
      sp(sgn * ballCx, 0.0, ankleZ + 114.0, true),
      sp(sgn * (ballLat - 8.0), 0.0, ankleZ + 104.0, true),
    ];
    const cFootBall: Vec3 = [sgn * ballCx, 13.0, ankleZ + 114.0];
    b.paintClosedContourBand(footMid8, footBall8, cFootMid, cFootBall, GRP_FOOT);

    const toeZTipMax = Math.max(ankleZ + 162.0, sampleMannequinSideProfile90(18).zFront);
    const toeSpecs: Array<{
      dxBase: number;
      dxTip: number;
      zBase: number;
      zTip: number;
      hw: number;
      hTop: number;
    }> = [
      { dxBase: -26.0, dxTip: -26.2, zBase: ankleZ + 136.0, zTip: toeZTipMax, hw: 7.2, hTop: 20.5 },
      { dxBase: -10.5, dxTip: -10.2, zBase: ankleZ + 134.0, zTip: toeZTipMax - 3.5, hw: 4.7, hTop: 17.2 },
      { dxBase: 1.8, dxTip: 2.2, zBase: ankleZ + 130.0, zTip: toeZTipMax - 9.5, hw: 4.4, hTop: 16.0 },
      { dxBase: 13.5, dxTip: 14.2, zBase: ankleZ + 125.0, zTip: toeZTipMax - 17.0, hw: 4.2, hTop: 14.6 },
      { dxBase: 27.0, dxTip: 27.5, zBase: ankleZ + 120.0, zTip: toeZTipMax - 26.5, hw: 4.3, hTop: 13.2 },
    ];

    const toeBaseHexes: SculptPt3[][] = [];
    const toeMids: Array<{ center: Vec3; hex: SculptPt3[] }> = [];
    const toePre1s: Array<{ center: Vec3; hex: SculptPt3[] }> = [];
    const toePre2s: Array<{ center: Vec3; hex: SculptPt3[] }> = [];
    const toeApices: SculptPt3[] = [];

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const mkToeHex = (tFrac: number, scaleW: number, scaleH: number, pin = false) => {
        const cx = sgn * (ankleCx + lerp(ts.dxBase, ts.dxTip, tFrac));
        const cz = lerp(ts.zBase, ts.zTip, tFrac);
        const hTop = ts.hTop * scaleH;
        const cy = Math.max(4.4, hTop * 0.50);
        const hex = makePhalanxHex6(
          [cx, cy, cz],
          [-sgn, 0, 0],
          [0, 1, 0],
          ts.hw * scaleW,
          hTop - cy,
          Math.max(0.5, cy - 0.1),
          pin,
        );
        return { center: [cx, cy, cz] as Vec3, hex };
      };
      const tBase = mkToeHex(0.0, 1.0, 1.02, false);
      // Gently sloped anatomical inter-toe webs (zero crease fold!)
      tBase.hex[0] = sp(tBase.hex[0].p[0], tBase.hex[0].p[1], tBase.hex[0].p[2] - 1.3);
      tBase.hex[1] = sp(tBase.hex[1].p[0], tBase.hex[1].p[1], tBase.hex[1].p[2] - 1.3);
      tBase.hex[2] = sp(tBase.hex[2].p[0], tBase.hex[2].p[1], tBase.hex[2].p[2] + 1.8);
      tBase.hex[5] = sp(tBase.hex[5].p[0], tBase.hex[5].p[1], tBase.hex[5].p[2] + 1.8);
      tBase.hex[3] = sp(tBase.hex[3].p[0], 0.0, tBase.hex[3].p[2] - 0.9, true);
      tBase.hex[4] = sp(tBase.hex[4].p[0], 0.0, tBase.hex[4].p[2] - 0.9, true);
      const tMid = mkToeHex(0.46, 0.93, 0.92, false);
      tMid.hex[3] = sp(tMid.hex[3].p[0], 0.0, tMid.hex[3].p[2], true);
      tMid.hex[4] = sp(tMid.hex[4].p[0], 0.0, tMid.hex[4].p[2], true);
      const tPre1 = mkToeHex(0.72, 0.78, 0.76, false);
      tPre1.hex[0] = sp(tPre1.hex[0].p[0], Math.max(0.5, tPre1.hex[0].p[1] - 0.6), tPre1.hex[0].p[2]);
      tPre1.hex[1] = sp(tPre1.hex[1].p[0], Math.max(0.5, tPre1.hex[1].p[1] - 0.6), tPre1.hex[1].p[2]);
      const tPre2 = mkToeHex(0.93, 0.44, 0.46, true);
      const tApex = sp(sgn * (ankleCx + ts.dxTip), ts.hTop * 0.36, ts.zTip, true);

      toeBaseHexes.push(tBase.hex);
      toeMids.push(tMid);
      toePre1s.push(tPre1);
      toePre2s.push(tPre2);
      toeApices.push(tApex);
    }

    for (let ti = 4; ti >= 1; ti--) {
      const hLat = toeBaseHexes[ti];
      const hMed = toeBaseHexes[ti - 1];
      // Align paired inter-toe web saddle Z so the web faces smoothly forward instead of skewing sharply into the lateral toe wall
      const zWeb = (hLat[2].p[2] + hMed[5].p[2]) * 0.5 + 0.9;
      const zDors = (hLat[1].p[2] + hMed[0].p[2]) * 0.5 - 1.5;
      const zPlant = (hLat[3].p[2] + hMed[4].p[2]) * 0.5 - 1.1;
      hLat[2].p[2] = zWeb;
      hMed[5].p[2] = zWeb;
      hLat[1].p[2] = zDors;
      hMed[0].p[2] = zDors;
      hLat[3].p[2] = zPlant;
      hMed[4].p[2] = zPlant;
      b.paintFacet(hLat[1], hMed[0], hMed[5], hLat[2], GRP_FOOT, [0, 0.72, 0.69], true);
      b.paintFacet(hLat[2], hMed[5], hMed[4], hLat[3], GRP_FOOT, [0, -0.72, 0.69], true);
    }

    const toeLoop22: SculptPt3[] = [
      toeBaseHexes[4][5], toeBaseHexes[4][0], toeBaseHexes[4][1],
      toeBaseHexes[3][0], toeBaseHexes[3][1],
      toeBaseHexes[2][0], toeBaseHexes[2][1],
      toeBaseHexes[1][0], toeBaseHexes[1][1],
      toeBaseHexes[0][0], toeBaseHexes[0][1], toeBaseHexes[0][2],
      toeBaseHexes[0][3], toeBaseHexes[0][4],
      toeBaseHexes[1][3], toeBaseHexes[1][4],
      toeBaseHexes[2][3], toeBaseHexes[2][4],
      toeBaseHexes[3][3], toeBaseHexes[3][4],
      toeBaseHexes[4][3], toeBaseHexes[4][4],
    ];
    b.paintStepContourBand(footBall8, toeLoop22, cFootBall, [sgn * ballCx, 11.0, ankleZ + 132.0], GRP_FOOT);

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const basePos: Vec3 = [sgn * (ankleCx + ts.dxBase), ts.hTop * 0.50, ts.zBase];
      b.paintClosedContourBand(toeBaseHexes[ti], toeMids[ti].hex, basePos, toeMids[ti].center, GRP_FOOT);
      b.paintClosedContourBand(toeMids[ti].hex, toePre1s[ti].hex, toeMids[ti].center, toePre1s[ti].center, GRP_FOOT);
      b.paintClosedContourBand(toePre1s[ti].hex, toePre2s[ti].hex, toePre1s[ti].center, toePre2s[ti].center, GRP_FOOT);
      for (let k = 0; k < 6; k++) {
        b.paintTri(toePre2s[ti].hex[k], toePre2s[ti].hex[(k + 1) % 6], toeApices[ti], GRP_FOOT, [0, 0, 1]);
      }
    }
  }

  return remeshManifoldBodyAdaptive(
    b.tris,
    (p, grp) => {
      if (grp === GRP_HAND) return Math.abs(p[0]) > 462 ? 4.6 : 6.2;
      if (grp === GRP_FOOT) return p[2] > 55 ? 5.0 : 8.0;
      if (grp === GRP_ARM) {
        if (Math.abs(p[0]) < 220 && p[1] > 1230) return 9.2;
        if (Math.hypot(Math.abs(p[0]) - M.elbowPt[0], p[1] - M.elbowPt[1]) < 56) return 9.8;
        return 12.8;
      }
      if (grp === GRP_LEG) {
        if (p[1] > 760) return 12.5;
        if (Math.abs(p[1] - 475) < 58) return 11.2;
        return 15.0;
      }
      if (p[1] > 1245 && Math.abs(p[0]) > 92) return 9.5;
      return 15.0;
    },
    2,
    0.09,
    MANNEQUIN_NECK_WELD_Y_MM,
  );
}
