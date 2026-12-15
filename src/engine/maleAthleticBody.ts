import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  clamp,
  clamp01,
  createManifoldCageBuilder,
  lerp,
  remeshManifoldBodyAdaptive,
  smoothstep,
  sp,
  vAdd,
  vCross,
  vDot,
  vLerp,
  vNorm,
  vScale,
  vSub,
  type RawSculptTri,
  type SculptPt3,
  type Vec3,
} from './morphoMannequinBody';

/**
 * MALE ATHLETIC MANNEQUIN BODY — BUILT 100% FROM SCRATCH (NO REFERENCE IMAGE)
 *
 * Distinct adult male proportions (`1790.0 mm` standing height):
 *  - Broad square shoulders (`204.0 mm` shoulder pivot) & sculpted V-taper lats (`196 mm -> 142.5 mm` waist)
 *  - Muscular chest with sculpted pectoral plates + sternum notch (ZERO female bust!)
 *  - Defined abdomen & obliques, narrower athletic pelvis (`157.5 mm` hip), tighter glutes
 *  - Thicker masculine neck (`53.0 mm` half-width at welded collar `Y = 1492.0 mm`)
 *  - Stronger A-pose arms, thicker forearms, broader palms & 5 articulated fingers
 *  - Straighter muscular legs, calves & larger grounded male bare feet with 5 welded toes
 *  - 100% watertight 2-manifold sculpted cage remeshed with Botsch-Kobbelt equilateral flips
 */

export const MALE_PALETTE = {
  skinLit: '#f2d3ba',
  skinBase: '#e4b998',
  skinWarm: '#cfa07e',
  skinShade: '#b58463',
  skinBlush: '#daa88c',
  nailBase: '#ecc6b4',
  inkDark: '#17100e',
  inkBrow: '#261710',
  inkCrease: '#8a5d47',
  inkSoft: '#5c3b2c',
  caruncle: '#cf937e',
  scleraLit: '#fbfcff',
  scleraShade: '#e2e4ec',
  pupil: '#0c161b',
  pupilRim: '#152e38',
  irisTopDark: '#1b3842',
  irisMid: '#366473',
  irisBright: '#5c91a3',
  irisGlow: '#99ccd9',
  catchlight: '#ffffff',
  catchlightWarm: '#eef9ff',
  lipUpper: '#d1a38c',
  lipLower: '#deb39b',
  lipSeam: '#7d5243',
  oralDark: '#36131a',
  oralMid: '#4d1e27',
  tongue: '#944a54',
  teethLit: '#f2efe9',
} as const;

export const MALE_NECK_WELD_Y_MM = 1492.0;
const MALE_NECK_COLLAR_ZC = -12.0;
const MALE_NECK_COLLAR_HW = 53.0;
const MALE_NECK_COLLAR_HF = 49.0;
const MALE_NECK_COLLAR_HB = 52.0;

export const MALE_VERTICAL_METRICS = {
  totalHeightMm: 1790.0,
  neckWeldYMm: MALE_NECK_WELD_Y_MM,
  armpitYMm: 1326.0,
  crotchYMm: 874.0,
  eyeCenterMm: [43.0, 1626.0] as readonly [number, number],
  shoulderPt: [194.0, 1388.0] as readonly [number, number],
  elbowPt: [358.0, 1178.0] as readonly [number, number],
  wristPt: [494.0, 1012.0] as readonly [number, number],
  palmCenter: [534.0, 964.0] as readonly [number, number],
  footMidX: 82.0,
} as const;

// Unmistakable athletic V-taper: broad shoulders/chest (184 mm) -> trim waist (141 mm) -> narrower male pelvis (156 mm)
const MALE_TORSO_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [874, 154.0],
  [906, 155.5],
  [945, 152.5],
  [985, 148.0],
  [1028, 144.0],
  [1070, 141.5],
  [1105, 141.0],
  [1155, 145.5],
  [1215, 154.0],
  [1270, 163.5],
  [1336, 174.0],
  [1384, 184.0],
  [1414, 170.0],
  [1444, 122.0],
  [1468, 74.0],
  [1492, MALE_NECK_COLLAR_HW],
];

// Lean chiseled masculine skull & squared jawline widths
const MALE_HEAD_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [1492, MALE_NECK_COLLAR_HW],
  [1518, 52.0],
  [1538, 54.0],
  [1554, 65.0],
  [1574, 80.5],
  [1594, 87.5],
  [1624, 93.5],
  [1665, 94.5],
  [1705, 92.0],
  [1732, 85.0],
  [1752, 72.0],
  [1770, 54.0],
  [1784, 33.0],
  [1790, 18.0],
];

// Muscular male leg width span (`xIn`, `xOut` in mm from midline)
const MALE_LEG_SPAN: ReadonlyArray<readonly [number, number, number]> = [
  [10, 38.0, 128.0],
  [40, 40.0, 130.0],
  [70, 43.0, 118.0],
  [92, 46.0, 114.0],
  [130, 47.0, 112.0],
  [170, 48.0, 113.0],
  [215, 47.0, 118.0],
  [265, 43.0, 124.0],
  [315, 38.0, 131.0],
  [355, 34.0, 134.5],
  [395, 34.0, 133.5],
  [440, 34.5, 131.0],
  [485, 33.0, 129.0],
  [520, 31.0, 128.5],
  [570, 26.5, 133.0],
  [625, 22.5, 139.0],
  [685, 18.0, 146.5],
  [745, 14.0, 153.5],
  [805, 10.5, 157.5],
  [874, 7.5, 156.5],
];

// Full sagittal Z profile (`zFront`, `zBack`) calibrated for athletic adult male posture
const MALE_SIDE_PROFILE_90: ReadonlyArray<readonly [number, number, number]> = [
  [0, 146.0, -82.0],
  [22, 145.0, -84.0],
  [46, 120.0, -86.0],
  [70, 72.0, -83.0],
  [92, 46.0, -78.0],
  [125, 16.0, -75.0],
  [165, 8.0, -73.5],
  [215, 7.0, -75.0],
  [265, 10.0, -83.0],
  [315, 14.0, -90.0],
  [360, 18.0, -98.0],
  [405, 21.0, -95.0],
  [455, 29.0, -84.0],
  [500, 48.0, -72.0],
  [545, 53.0, -68.0],
  [595, 62.0, -70.0],
  [650, 74.0, -75.0],
  [710, 84.0, -81.0],
  [770, 90.0, -88.0],
  [830, 92.0, -96.0],
  [874, 94.0, -104.0],
  [906, 98.0, -109.0],
  [945, 103.0, -106.0],
  [985, 108.0, -98.0],
  [1035, 110.0, -84.0],
  [1090, 111.0, -72.0],
  [1145, 113.5, -70.0],
  [1205, 116.5, -78.0],
  [1265, 120.0, -90.0],
  [1315, 121.5, -98.0],
  [1365, 116.5, -100.0],
  [1408, 96.0, -94.0],
  [1444, 68.0, -84.0],
  [1472, 48.0, -72.0],
  [1492, 37.0, -64.0],
  [1518, 42.0, -60.0],
  [1544, 104.0, -56.0],
  [1570, 113.0, -58.0],
  [1598, 133.0, -72.0],
  [1624, 118.0, -88.0],
  [1652, 117.0, -98.0],
  [1684, 118.0, -105.0],
  [1714, 114.0, -102.0],
  [1738, 104.0, -94.0],
  [1758, 88.0, -80.0],
  [1774, 68.0, -58.0],
  [1790, 26.0, -28.0],
];

function sampleMaleCurve1D(table: ReadonlyArray<readonly number[]>, y: number): number {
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

function sampleMaleCurve2D(table: ReadonlyArray<readonly number[]>, y: number): [number, number] {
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

export function sampleMaleTorsoHalfW(yMm: number): number {
  const raw = sampleMaleCurve1D(MALE_TORSO_HALF_W, clamp(yMm, 874, MALE_NECK_WELD_Y_MM));
  if (yMm >= 1435) {
    return lerp(raw, MALE_NECK_COLLAR_HW, smoothstep(1435, MALE_NECK_WELD_Y_MM, yMm));
  }
  return clamp(raw, MALE_NECK_COLLAR_HW, 198);
}

export function sampleMaleHeadHalfW(yMm: number): number {
  return sampleMaleCurve1D(MALE_HEAD_HALF_W, clamp(yMm, MALE_NECK_WELD_Y_MM, 1790));
}

export function sampleMaleSideProfile90(yMm: number): {
  zFront: number;
  zBack: number;
  zCenter: number;
} {
  const [zF, zB] = sampleMaleCurve2D(MALE_SIDE_PROFILE_90, clamp(yMm, 0, 1790));
  return { zFront: zF, zBack: zB, zCenter: (zF + zB) * 0.5 };
}

export function sampleMaleLegSpan(yMm: number): { xIn: number; xOut: number } {
  const [xIn, xOut] = sampleMaleCurve2D(MALE_LEG_SPAN, clamp(yMm, 10, 874));
  const mid = (xIn + xOut) * 0.5;
  const hw = clamp((xOut - xIn) * 0.5, 31.0, 78.0);
  return { xIn: Math.max(5.5, mid - hw), xOut: mid + hw };
}

export function getMaleNeckCollarCoords8(sgn: -1 | 1): Vec3[] {
  const y = MALE_NECK_WELD_Y_MM;
  const zC = MALE_NECK_COLLAR_ZC;
  const hw = MALE_NECK_COLLAR_HW;
  const hF = MALE_NECK_COLLAR_HF;
  const hB = MALE_NECK_COLLAR_HB;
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

export function evalMaleNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const dx = xMm / MALE_NECK_COLLAR_HW;
  const dz = (zMm - MALE_NECK_COLLAR_ZC) / ((MALE_NECK_COLLAR_HF + MALE_NECK_COLLAR_HB) * 0.5);
  return vNorm([dx, 0.08, dz]);
}

export interface MaleFingerSpecMm {
  name: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
  mcp: Vec3;
  pip: Vec3;
  dip: Vec3;
  tip: Vec3;
  halfW: number;
}

export function buildMaleHandFingerSpecsMm(sgn: -1 | 1): MaleFingerSpecMm[] {
  const M = MALE_VERTICAL_METRICS;
  const wrX = M.wristPt[0]; // 294
  const wrY = M.wristPt[1]; // 912
  const pmX = M.palmCenter[0]; // 314
  const pmY = M.palmCenter[1]; // 854
  const palmZ = 6.0;

  const axisX = pmX - wrX;
  const axisY = pmY - wrY;
  const axisLen = Math.hypot(axisX, axisY) || 1;
  const ax = axisX / axisLen;
  const ay = axisY / axisLen;
  const radX = -ay;
  const radY = ax;

  const mkFinger = (
    name: MaleFingerSpecMm['name'],
    mcpAlong: number,
    mcpRad: number,
    mcpZ: number,
    lengthMm: number,
    splayDeg: number,
    tipZ: number,
    halfW: number,
    zArc: number,
  ): MaleFingerSpecMm => {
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

  // Stronger, broader adult male hand & fingers with natural relaxed cascade
  return [
    mkFinger('thumb', 40.0, 23.0, 6.2, 56.5, 46.0, 11.2, 8.3, 2.4),
    mkFinger('index', 74.5, 18.0, 1.8, 77.5, 15.0, 5.2, 6.6, 2.0),
    mkFinger('middle', 79.5, 4.5, 0.8, 86.5, 3.5, 4.8, 6.7, 2.3),
    mkFinger('ring', 75.0, -9.5, 0.2, 78.5, -8.0, 4.4, 6.2, 2.5),
    mkFinger('pinky', 68.0, -21.5, -0.5, 61.5, -18.5, 3.6, 5.5, 2.4),
  ];
}

export function buildMaleBoneLayout(): ProceduralV2BoneLayout {
  const M = MALE_VERTICAL_METRICS;
  const mm3 = (x: number, y: number, z: number): [number, number, number] => [
    x * 0.001,
    y * 0.001,
    z * 0.001,
  ];

  const toRigFingers = (sgn: -1 | 1) =>
    buildMaleHandFingerSpecsMm(sgn).map((f) => ({
      name: f.name,
      mcp: mm3(f.mcp[0], f.mcp[1], f.mcp[2]),
      pip: mm3(f.pip[0], f.pip[1], f.pip[2]),
      dip: mm3(f.dip[0], f.dip[1], f.dip[2]),
      tip: mm3(f.tip[0], f.tip[1], f.tip[2]),
    }));

  const pelvisZ = sampleMaleSideProfile90(910).zCenter;
  const spineZ = sampleMaleSideProfile90(1090).zCenter;
  const chestZ = sampleMaleSideProfile90(1310).zCenter;
  const kneeZ = sampleMaleSideProfile90(505).zCenter;
  const ankleZ = sampleMaleSideProfile90(92).zCenter;

  const kneeSpan = sampleMaleLegSpan(505);
  const kneeMidX = (kneeSpan.xIn + kneeSpan.xOut) * 0.5;
  const ankleSpan = sampleMaleLegSpan(92);
  const ankleMidX = (ankleSpan.xIn + ankleSpan.xOut) * 0.5;

  const eyeX = M.eyeCenterMm[0]; // 44.5
  const eyeY = M.eyeCenterMm[1]; // 1624.0
  const eyeZ = 98.0;

  return {
    hips: mm3(0, 935, pelvisZ),
    pelvisCenter: mm3(0, 905, pelvisZ),
    spine: mm3(0, 1085, spineZ),
    spine1: mm3(0, 1195, spineZ),
    chest: mm3(0, 1315, chestZ * 0.55),
    neck: mm3(0, MALE_NECK_WELD_Y_MM + 12, MALE_NECK_COLLAR_ZC),
    head: mm3(0, 1554, 4.0),
    jaw: mm3(0, 1564, 44.0),
    eyeL: mm3(-eyeX, eyeY, eyeZ),
    eyeR: mm3(eyeX, eyeY, eyeZ),
    eyelidUpL: mm3(-eyeX, eyeY + 10, eyeZ + 11),
    eyelidUpR: mm3(eyeX, eyeY + 10, eyeZ + 11),
    eyelidLoL: mm3(-eyeX, eyeY - 9, eyeZ + 9),
    eyelidLoR: mm3(eyeX, eyeY - 9, eyeZ + 9),
    upperLip: mm3(0, 1573, 114),
    lowerLip: mm3(0, 1567, 113),
    mouthCornerL: mm3(-19.5, 1570, 106),
    mouthCornerR: mm3(19.5, 1570, 106),
    crown: mm3(0, 1790, -2),
    hairBackMid: mm3(0, 1630, -96),
    hairBackTip: mm3(0, 1518, -88),
    clavicleL: mm3(-62, 1418, -6),
    clavicleR: mm3(62, 1418, -6),
    shoulderL: mm3(-M.shoulderPt[0], M.shoulderPt[1], -9),
    shoulderR: mm3(M.shoulderPt[0], M.shoulderPt[1], -9),
    elbowL: mm3(-M.elbowPt[0], M.elbowPt[1], -12),
    elbowR: mm3(M.elbowPt[0], M.elbowPt[1], -12),
    wristL: mm3(-M.wristPt[0], M.wristPt[1], 4),
    wristR: mm3(M.wristPt[0], M.wristPt[1], 4),
    fingersL: toRigFingers(-1),
    fingersR: toRigFingers(1),
    thighL: mm3(-86, 882, pelvisZ),
    thighR: mm3(86, 882, pelvisZ),
    shinL: mm3(-kneeMidX, 505, kneeZ),
    shinR: mm3(kneeMidX, 505, kneeZ),
    footL: mm3(-ankleMidX, 92, ankleZ),
    footR: mm3(ankleMidX, 92, ankleZ),
    heelL: mm3(-ankleMidX, 18, -72),
    heelR: mm3(ankleMidX, 18, -72),
    toeBaseL: mm3(-ankleMidX, 14, 102),
    toeBaseR: mm3(ankleMidX, 14, 102),
  };
}

interface MaleHalfTorsoSection8 {
  y: number;
  zCenter: number;
  pts: [SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3];
}

function makeMaleHalfTorsoSection8(
  sgn: -1 | 1,
  yMm: number,
  opts?: {
    halfWOverride?: number;
    pecPlateAddMm?: number;
    sternumValleyDipMm?: number;
    lineaAlbaDipMm?: number;
    glutePeakAddMm?: number;
    gluteCleftMm?: number;
    spineGrooveMm?: number;
    flankWallRatio?: number;
    lateralZCenter?: number;
    pin?: boolean;
  },
): MaleHalfTorsoSection8 {
  const halfW = opts?.halfWOverride ?? sampleMaleTorsoHalfW(yMm);
  const side = sampleMaleSideProfile90(yMm);
  const pin = Boolean(opts?.pin);

  const sternDip = opts?.sternumValleyDipMm ?? 0;
  const pecAdd = opts?.pecPlateAddMm ?? 0;
  const lineaDip = opts?.lineaAlbaDipMm ?? 0;
  const gluteAdd = opts?.glutePeakAddMm ?? 0;
  const gluteCleft = opts?.gluteCleftMm ?? 0;
  const spineGroove = opts?.spineGrooveMm ?? 3.8;
  const wallR = opts?.flankWallRatio ?? 0.38;

  const zFBase = side.zFront - sternDip;
  const zBBase = side.zBack + gluteAdd * 0.25;
  const zC = (zFBase + zBBase) * 0.5;
  const latZC = opts?.lateralZCenter ?? zC;
  const hF = Math.max(26, zFBase - zC);
  const hB = Math.max(26, zC - zBBase);

  // Broad square pectoral plane & full axillary wall (`0.80` / `0.82` -> zero shoulder/axilla pinch!)
  const p0 = sp(0, yMm, zFBase - lineaDip, pin);
  const p1 = sp(sgn * halfW * 0.44, yMm, zFBase + pecAdd, pin);
  const p2 = sp(sgn * halfW * 0.80, yMm, lerp(latZC, zFBase + pecAdd * 0.72, 0.78), pin);
  const p3 = sp(sgn * halfW * 1.00, yMm, latZC + hF * wallR, pin);
  const p4 = sp(sgn * halfW * 0.99, yMm, latZC - hB * (wallR + 0.02), pin);
  const p5 = sp(sgn * halfW * 0.82, yMm, lerp(latZC, side.zBack, 0.78) - gluteAdd * 0.22, pin);
  const p6 = sp(sgn * halfW * 0.44, yMm, side.zBack - gluteAdd * 0.40, pin);
  const p7 = sp(0, yMm, side.zBack + spineGroove + gluteCleft, pin);

  return { y: yMm, zCenter: zC, pts: [p0, p1, p2, p3, p4, p5, p6, p7] };
}

function makeMaleOrientedOctant8(
  center: Vec3,
  axisU: Vec3,
  axisV: Vec3,
  halfU: number,
  halfVFront: number,
  halfVBack: number,
  opts?: { flatFront?: number; flatBack?: number; pin?: boolean },
): SculptPt3[] {
  const pin = Boolean(opts?.pin);
  const diagF = clamp(0.68 + ((opts?.flatFront ?? 0.46) - 0.46) * 0.25, 0.64, 0.76);
  const diagB = clamp(0.68 + ((opts?.flatBack ?? 0.42) - 0.42) * 0.25, 0.64, 0.76);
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

function makeMalePhalanxHex6(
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
    mk(-0.64, 1.0),
    mk(0.64, 1.0),
    mk(1.0, 0.16),
    mk(0.60, -1.0),
    mk(-0.60, -1.0),
    mk(-1.0, 0.16),
  ];
}

export function buildMaleBodyCage(): RawSculptTri[] {
  const b = createManifoldCageBuilder();
  const M = MALE_VERTICAL_METRICS;
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  const pelvisSide = sampleMaleSideProfile90(886);
  const crotchAntMid = sp(0, 888, pelvisSide.zCenter + 32.0);
  const crotchApex = sp(0, 878, pelvisSide.zCenter + 2.0, true);
  const crotchPostMid = sp(0, 888, pelvisSide.zCenter - 36.0);

  for (const sgn of [-1, 1] as const) {
    // ── A. NECK WELD COLLAR (Y=1492) -> TRAPEZIUS -> PECTORAL CHEST -> V-TAPER WAIST -> PELVIS ──
    const collarCoords = getMaleNeckCollarCoords8(sgn);
    const sNeckWeld: MaleHalfTorsoSection8 = {
      y: MALE_NECK_WELD_Y_MM,
      zCenter: MALE_NECK_COLLAR_ZC,
      pts: collarCoords.map((c) => sp(c[0], c[1], c[2], true)) as MaleHalfTorsoSection8['pts'],
    };

    const sTrap = makeMaleHalfTorsoSection8(sgn, 1448, {
      halfWOverride: 122,
      sternumValleyDipMm: 1.5,
      spineGrooveMm: 3.4,
      flankWallRatio: 0.36,
    });
    const sClav = makeMaleHalfTorsoSection8(sgn, 1418, {
      halfWOverride: 168,
      sternumValleyDipMm: 2.0,
      pecPlateAddMm: 1.6,
      spineGrooveMm: 4.0,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sGlenoid = makeMaleHalfTorsoSection8(sgn, 1378, {
      halfWOverride: 180,
      sternumValleyDipMm: 2.2,
      pecPlateAddMm: 2.4,
      spineGrooveMm: 4.8,
      flankWallRatio: 0.36,
      lateralZCenter: -8.0,
    });
    // Broad flat athletic male pectoral plate (`Y = 1278..1345`) — continuous width, ZERO inward pinch & ZERO bust!
    const sPecPeak = makeMaleHalfTorsoSection8(sgn, 1326, {
      halfWOverride: 168,
      sternumValleyDipMm: 2.2,
      pecPlateAddMm: 2.6,
      spineGrooveMm: 5.2,
      flankWallRatio: 0.32,
      lateralZCenter: -8.0,
    });
    const sPecEdge = makeMaleHalfTorsoSection8(sgn, 1278, {
      halfWOverride: 162,
      sternumValleyDipMm: 1.8,
      pecPlateAddMm: 1.8,
      spineGrooveMm: 5.0,
    });
    const sRibAbsHi = makeMaleHalfTorsoSection8(sgn, 1220, {
      lineaAlbaDipMm: 3.2,
      pecPlateAddMm: 1.5,
      spineGrooveMm: 4.8,
    });
    const sAbsMid = makeMaleHalfTorsoSection8(sgn, 1155, {
      lineaAlbaDipMm: 3.6,
      pecPlateAddMm: 1.8,
      spineGrooveMm: 5.0,
    });
    const sWaist = makeMaleHalfTorsoSection8(sgn, 1090, {
      lineaAlbaDipMm: 3.2,
      spineGrooveMm: 4.8,
    });
    const sIliac = makeMaleHalfTorsoSection8(sgn, 1015, {
      lineaAlbaDipMm: 1.5,
      glutePeakAddMm: 2.5,
      spineGrooveMm: 3.8,
    });
    const sHip = makeMaleHalfTorsoSection8(sgn, 950, {
      glutePeakAddMm: 4.5,
      gluteCleftMm: 4.5,
      spineGrooveMm: 2.8,
    });
    const sGlute = makeMaleHalfTorsoSection8(sgn, 912, {
      glutePeakAddMm: 4.8,
      gluteCleftMm: 5.2,
      spineGrooveMm: 2.0,
    });
    const sPelvisLow = makeMaleHalfTorsoSection8(sgn, 888, {
      glutePeakAddMm: 0.5,
      gluteCleftMm: 2.5,
      spineGrooveMm: 1.5,
    });

    const connectTorso = (up: MaleHalfTorsoSection8, lo: MaleHalfTorsoSection8) => {
      b.paintOpenChainBand(up.pts, lo.pts, [0, up.y, up.zCenter], [0, lo.y, lo.zCenter], GRP_TORSO);
    };
    connectTorso(sNeckWeld, sTrap);
    connectTorso(sTrap, sClav);

    // Anterior pectoral chest & posterior upper back cover [0..3] and [4..7] strictly off the glenoid socket
    for (const [up, lo] of [[sClav, sGlenoid], [sGlenoid, sPecPeak]] as const) {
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

    const lowerTorso = [
      sPecPeak,
      sPecEdge,
      sRibAbsHi,
      sAbsMid,
      sWaist,
      sIliac,
      sHip,
      sGlute,
      sPelvisLow,
    ];
    for (let i = 0; i < lowerTorso.length - 1; i++) {
      connectTorso(lowerTorso[i], lowerTorso[i + 1]);
    }

    // ── B. BROAD CONTINUOUS GLENOID -> MUSCULAR DELTOID HOOD -> OPEN 38° A-POSE ARMS -> MANIFOLD MALE PALM & 5 FINGERS ──
    const acromionTop = sp(sgn * 188.0, 1424.0, -8.0);
    const axFloor = sp(sgn * 182.0, 1329.5, -8.0);
    const glenoidLoop8: SculptPt3[] = [
      acromionTop,
      sClav.pts[3],
      sGlenoid.pts[3],
      sPecPeak.pts[3],
      axFloor,
      sPecPeak.pts[4],
      sGlenoid.pts[4],
      sClav.pts[4],
    ];

    b.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, GRP_TORSO, [sgn * 0.55, 0.84, 0]);
    b.paintTri(sPecPeak.pts[3], axFloor, sPecPeak.pts[4], GRP_TORSO, [sgn * 0.20, -0.98, 0]);

    const glenoidCenter: Vec3 = [
      glenoidLoop8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];

    const shPt: Vec3 = [sgn * M.shoulderPt[0], M.shoulderPt[1], -9.0];
    const elPt: Vec3 = [sgn * M.elbowPt[0], M.elbowPt[1], -12.0];
    const wrPt: Vec3 = [sgn * M.wristPt[0], M.wristPt[1], 4.0];

    // Monotonically outward glenoid collar -> broad muscular deltoid dome -> insertion -> bicep (ZERO inward axilla fold!)
    const stShoulderCap: Vec3 = [sgn * (M.shoulderPt[0] + 20.0), M.shoulderPt[1] - 14.0, -9.0];
    const stDelt: Vec3 = vLerp(shPt, elPt, 0.28);
    stDelt[2] = -10.5;
    const stDeltInsert: Vec3 = vLerp(shPt, elPt, 0.48);
    stDeltInsert[2] = -11.5;
    const stBicep: Vec3 = vLerp(shPt, elPt, 0.72);
    stBicep[2] = -12.0;
    const stElbow: Vec3 = elPt;
    const stForeHi: Vec3 = vLerp(elPt, wrPt, 0.34);
    const stForeLo: Vec3 = vLerp(elPt, wrPt, 0.72);
    const stWrist: Vec3 = wrPt;

    const buildArmOct = (
      center: Vec3,
      alongDir: Vec3,
      halfThickSupInf: number,
      halfAntZ: number,
      halfPostZ: number,
      flatFront = 0.46,
    ): SculptPt3[] => {
      const tUnit = vNorm(alongDir);
      const rawAnt: Vec3 = [0, 0, 1];
      const antUnit = vNorm(vSub(rawAnt, vScale(tUnit, vDot(rawAnt, tUnit))));
      const supUnit = vScale(vNorm(vCross(antUnit, tUnit)), sgn);
      return makeMaleOrientedOctant8(center, supUnit, antUnit, halfThickSupInf, halfAntZ, halfPostZ, {
        flatFront,
        flatBack: 0.40,
      });
    };

    const upDir = vSub(stElbow, stShoulderCap);
    const capDir: Vec3 = vNorm([sgn * 0.88, -0.47, -0.02]);
    const deltDir: Vec3 = vNorm([sgn * 0.72, -0.69, -0.02]);
    const loDir = vSub(stWrist, stElbow);
    const midDir = vNorm(vAdd(vNorm(upDir), vNorm(loDir)));

    const armShoulderCap = buildArmOct(stShoulderCap, capDir, 48.0, 46.0, 46.0, 0.44);
    const armDelt = buildArmOct(stDelt, deltDir, 44.5, 43.0, 42.5, 0.44);
    const armDeltInsert = buildArmOct(stDeltInsert, upDir, 39.5, 39.5, 38.5, 0.44);
    const armBicep = buildArmOct(stBicep, upDir, 38.0, 38.5, 37.5, 0.44);
    const armElbow = buildArmOct(stElbow, midDir, 32.0, 31.0, 32.0, 0.48);
    const armForeHi = buildArmOct(stForeHi, loDir, 35.0, 33.5, 32.0, 0.46);
    const armForeLo = buildArmOct(stForeLo, loDir, 26.0, 23.5, 23.0, 0.52);
    const armWrist = buildArmOct(stWrist, loDir, 21.5, 15.0, 14.5, 0.58);

    b.paintClosedContourBand(glenoidLoop8, armShoulderCap, glenoidCenter, stShoulderCap, GRP_ARM);
    b.paintClosedContourBand(armShoulderCap, armDelt, stShoulderCap, stDelt, GRP_ARM);
    b.paintClosedContourBand(armDelt, armDeltInsert, stDelt, stDeltInsert, GRP_ARM);
    b.paintClosedContourBand(armDeltInsert, armBicep, stDeltInsert, stBicep, GRP_ARM);
    b.paintClosedContourBand(armBicep, armElbow, stBicep, stElbow, GRP_ARM);
    b.paintClosedContourBand(armElbow, armForeHi, stElbow, stForeHi, GRP_ARM);
    b.paintClosedContourBand(armForeHi, armForeLo, stForeHi, stForeLo, GRP_ARM);
    b.paintClosedContourBand(armForeLo, armWrist, stForeLo, stWrist, GRP_ARM);

    // ── C. 100% WATERTIGHT MALE PALM + ZERO-FOLD THUMB SPLIT + SLOPED WEBS + 5 WELDED FINGERS ──
    const fingers = buildMaleHandFingerSpecsMm(sgn);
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
      mkPalmPt(cPalmCarpal, 1.00, 0.00, 24.4, 12.2, 11.4),
      mkPalmPt(cPalmCarpal, 0.80, 0.68, 24.4, 12.8, 11.4),
      mkPalmPt(cPalmCarpal, 0.28, 0.98, 24.4, 12.0, 11.4),
      mkPalmPt(cPalmCarpal, -0.32, 0.98, 24.4, 11.8, 11.4),
      mkPalmPt(cPalmCarpal, -0.82, 0.68, 24.4, 11.8, 11.4),
      mkPalmPt(cPalmCarpal, -1.00, 0.00, 24.4, 11.4, 11.4),
      mkPalmPt(cPalmCarpal, -0.80, -0.70, 24.4, 11.4, 11.2),
      mkPalmPt(cPalmCarpal, -0.28, -0.98, 24.4, 11.4, 11.4),
      mkPalmPt(cPalmCarpal, 0.32, -0.96, 24.4, 11.4, 11.4),
      mkPalmPt(cPalmCarpal, 0.82, -0.66, 24.4, 11.4, 11.2),
    ];
    b.paintStepContourBand(armWrist, palmCarpal10, stWrist, cPalmCarpal, GRP_HAND);

    const cPalmMid = vLerp(stWrist, cKnuckleMid, 0.40);
    // Smooth, strictly convex proximal-mid palm contour (strictly proximal to thumb bifurcation -> zero fold!)
    const palmMid12: SculptPt3[] = [
      mkPalmPt(cPalmMid, 0.64, -0.76, 26.5, 11.4, 10.8),
      mkPalmPt(cPalmMid, 0.96, -0.36, 26.5, 11.6, 10.8),
      mkPalmPt(cPalmMid, 1.06, 0.14, 26.5, 12.2, 10.8),
      mkPalmPt(cPalmMid, 0.96, 0.64, 26.5, 12.8, 10.8),
      mkPalmPt(cPalmMid, 0.62, 0.92, 26.5, 12.2, 10.8),
      mkPalmPt(cPalmMid, 0.18, 0.98, 26.5, 11.0, 10.8),
      mkPalmPt(cPalmMid, -0.38, 0.94, 26.5, 11.4, 10.8),
      mkPalmPt(cPalmMid, -0.92, 0.50, 26.5, 11.4, 10.8),
      mkPalmPt(cPalmMid, -0.96, -0.28, 26.5, 11.0, 10.8),
      mkPalmPt(cPalmMid, -0.68, -0.84, 26.5, 11.0, 11.0),
      mkPalmPt(cPalmMid, -0.14, -0.98, 26.5, 11.0, 11.0),
      mkPalmPt(cPalmMid, 0.34, -0.94, 26.5, 11.0, 11.0),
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
    const thBaseHex = makeMalePhalanxHex6(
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
      mkPalmPt(cDistalPalmWeb, 0.42, 0.92, 26.2, 9.8, 10.0),
      mkPalmPt(cDistalPalmWeb, -0.14, 0.94, 26.2, 9.6, 10.0),
      mkPalmPt(cDistalPalmWeb, -0.72, 0.72, 26.2, 9.6, 9.8),
      mkPalmPt(cDistalPalmWeb, -0.98, 0.10, 26.2, 9.6, 9.8),
      mkPalmPt(cDistalPalmWeb, -0.84, -0.64, 26.2, 9.6, 9.8),
      mkPalmPt(cDistalPalmWeb, -0.26, -0.96, 26.2, 9.6, 10.0),
      mkPalmPt(cDistalPalmWeb, 0.36, -0.94, 26.2, 9.6, 10.0),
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
      f: MaleFingerSpecMm,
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
      return makeMalePhalanxHex6(
        pos,
        ulnarUnit,
        dorsUnit,
        f.halfW * scaleW,
        f.halfW * 0.80 * scaleT,
        f.halfW * 0.86 * scaleT,
        pin,
      );
    };

    {
      const d01 = vSub(fThumb.pip, fThumb.mcp);
      const d12 = vSub(fThumb.dip, fThumb.pip);
      const d23 = vSub(fThumb.tip, fThumb.dip);
      const thMcpHex = mkDigitHex(fThumb, fThumb.mcp, d01, 1.0, 0.98, false, true);
      const thPipHex = mkDigitHex(fThumb, fThumb.pip, vAdd(d01, d12), 0.93, 0.93, false, true);
      const thDipHex = mkDigitHex(fThumb, fThumb.dip, vAdd(d12, d23), 0.85, 0.85, false, true);
      const thPre1Pos = vLerp(fThumb.dip, fThumb.tip, 0.68);
      const thPre1Hex = mkDigitHex(fThumb, thPre1Pos, d23, 0.76, 0.72, false, true);
      thPre1Hex[0] = sp(thPre1Hex[0].p[0] - palmDorsal[0] * 0.8, thPre1Hex[0].p[1] - palmDorsal[1] * 0.8, thPre1Hex[0].p[2] - palmDorsal[2] * 0.8);
      thPre1Hex[1] = sp(thPre1Hex[1].p[0] - palmDorsal[0] * 0.8, thPre1Hex[1].p[1] - palmDorsal[1] * 0.8, thPre1Hex[1].p[2] - palmDorsal[2] * 0.8);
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

    const distalPalmClosed9: SculptPt3[] = [...distalPalmArc9, w01Web];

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
      mkKnucklePt(kIdx, 5.2, 6.0),
      mkKnucklePt(kIdx, 0.0, 7.6),
      mkKnucklePt(kMid, 0.0, 7.8),
      mkKnucklePt(kRng, 0.0, 7.4),
      mkKnucklePt(kPnk, -4.2, 6.2),
      mkKnucklePt(kPnk, -8.6, 0.2),
      mkKnucklePt(kPnk, -4.8, -7.0),
      mkKnucklePt(kRng, 0.0, -8.0),
      mkKnucklePt(kMid, 0.0, -8.4),
      mkKnucklePt(kIdx, 0.0, -8.2),
      mkKnucklePt(kIdx, 5.2, -6.4),
      mkKnucklePt(kIdx, 7.4, -0.2),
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
      hex[2] = sp(hex[2].p[0] + dn[0] * 2.2, hex[2].p[1] + dn[1] * 2.2, hex[2].p[2] + dn[2] * 2.2);
      hex[5] = sp(hex[5].p[0] + dn[0] * 2.2, hex[5].p[1] + dn[1] * 2.2, hex[5].p[2] + dn[2] * 2.2);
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
      alignPairAlongAxis(hA[2], hB[5], palmAxis, 1.2);
      alignPairAlongAxis(hA[1], hB[0], palmAxis, -1.4);
      alignPairAlongAxis(hA[3], hB[4], palmAxis, -1.0);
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

      const hPip = mkDigitHex(f, f.pip, vAdd(d01, d12), 0.93, 0.92);
      const hDip = mkDigitHex(f, f.dip, vAdd(d12, d23), 0.84, 0.83);
      const pre1Pos = vLerp(f.dip, f.tip, 0.68);
      const hPre1 = mkDigitHex(f, pre1Pos, d23, 0.74, 0.70, false);
      // Subtle flattened dorsal nail plate before the rounded U-dome fingertip
      hPre1[0] = sp(hPre1[0].p[0], hPre1[0].p[1], hPre1[0].p[2] + 0.7);
      hPre1[1] = sp(hPre1[1].p[0], hPre1[1].p[1], hPre1[1].p[2] + 0.7);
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

    // ── D. PELVIC CROTCH SADDLE -> MUSCULAR MALE LEGS ──
    const buildLegOctAtY = (
      yMm: number,
      zFScale: number,
      zBScale: number,
      patellaAddMm = 0,
      tibSharp = 0,
      calfShiftLat = 0,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const span = sampleMaleLegSpan(yMm);
      const side = sampleMaleSideProfile90(yMm);
      const cx = sgn * (span.xIn + span.xOut) * 0.5;
      const hw = Math.max(28.0, (span.xOut - span.xIn) * 0.5);
      const zC = side.zCenter;
      const hF = Math.max(26.0, (side.zFront - zC) * zFScale);
      const hB = Math.max(26.0, (zC - side.zBack) * zBScale);
      const antW = lerp(0.54, 0.27, tibSharp);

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

    const legThighRoot = buildLegOctAtY(872, 0.94, 0.98);
    const legThighHi = buildLegOctAtY(775, 0.95, 0.96);
    const legThighLo = buildLegOctAtY(650, 0.93, 0.94);
    const legSupraKnee = buildLegOctAtY(555, 0.92, 0.92);
    const legKnee = buildLegOctAtY(500, 0.95, 0.92, 4.5, 0.35);
    const legInfraKnee = buildLegOctAtY(445, 0.94, 0.94, 0, 0.65);
    const legCalfPeak = buildLegOctAtY(355, 0.94, 1.00, 0, 0.82, 3.2);
    const legShinLo = buildLegOctAtY(225, 0.95, 0.96, 0, 0.84);
    const legSupraAnkle = buildLegOctAtY(138, 0.96, 0.96, 0, 0.65);
    const legAnkle = buildLegOctAtY(92, 0.98, 0.98, 0, 0.45);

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

    // ── E. SCULPTED MALE BARE FOOT (MALLEOLI + MEDIAL ARCH + ROUNDED HEEL + 5 U-DOME TOES) ──
    const ankleSpan = sampleMaleLegSpan(92);
    const ankleMed = ankleSpan.xIn;
    const ankleLat = ankleSpan.xOut;
    const ankleCx = (ankleMed + ankleLat) * 0.5; // ~80 mm
    const ankleZ = legAnkle.center[2]; // ~ -16 mm

    // Talus collar includes medial/lateral malleolus contour + tapered posterior Achilles hollows
    const footTalus8: SculptPt3[] = [
      sp(sgn * (ankleLat + 1.5), 42.0, ankleZ + 38.0),
      sp(sgn * (ankleCx + 22.0), 50.0, ankleZ + 88.0),
      sp(sgn * (ankleCx - 1.0), 55.0, ankleZ + 106.0),
      sp(sgn * (ankleCx - 23.0), 50.0, ankleZ + 88.0),
      sp(sgn * (ankleMed - 1.5), 46.5, ankleZ + 42.0),
      sp(sgn * (ankleMed + 12.5), 40.0, ankleZ - 38.0),
      sp(sgn * ankleCx, 38.0, ankleZ - 52.0),
      sp(sgn * (ankleLat - 13.5), 40.0, ankleZ - 38.0),
    ];
    const cFootTalus: Vec3 = [sgn * ankleCx, 46.0, ankleZ + 24.0];
    b.paintClosedContourBand(legAnkle.pts, footTalus8, legAnkle.center, cFootTalus, GRP_FOOT);

    const midMed = ankleCx - 35.0;
    const midLat = ankleCx + 35.0;
    const midCx = ankleCx;
    // Sculpted medial longitudinal arch (`8.5 mm` lift on medial border while lateral edge rests at `Y = 0`)
    const footMid8: SculptPt3[] = [
      sp(sgn * midLat, 24.0, ankleZ + 72.0),
      sp(sgn * (midCx + 22.5), 40.0, ankleZ + 108.0),
      sp(sgn * midCx, 45.0, ankleZ + 122.0),
      sp(sgn * (midCx - 22.5), 41.0, ankleZ + 108.0),
      sp(sgn * midMed, 26.5, ankleZ + 72.0),
      sp(sgn * (midMed + 9.0), 8.5, ankleZ + 56.0),
      sp(sgn * midCx, 3.2, ankleZ + 54.0),
      sp(sgn * (midLat - 9.0), 0.0, ankleZ + 54.0, true),
    ];
    const cFootMid: Vec3 = [sgn * midCx, 24.0, ankleZ + 82.0];
    b.paintOpenChainBand(footTalus8.slice(0, 5), footMid8.slice(0, 5), cFootTalus, cFootMid, GRP_FOOT);

    const heelLoop10: SculptPt3[] = [
      footMid8[4], footTalus8[4], footTalus8[5], footTalus8[6], footTalus8[7],
      footTalus8[0], footMid8[0], footMid8[7], footMid8[6], footMid8[5],
    ];
    // Strictly convex rounded heel bevel -> grounded heel pad (zero collinear sole crease!)
    const heelGround10: SculptPt3[] = [
      sp(sgn * (midMed + 7.0), 5.0, ankleZ + 32.0),
      sp(sgn * (ankleMed + 6.0), 7.0, ankleZ - 2.0),
      sp(sgn * (ankleMed + 10.0), 7.5, ankleZ - 34.0),
      sp(sgn * ankleCx, 7.5, ankleZ - 46.0),
      sp(sgn * (ankleLat - 11.0), 7.5, ankleZ - 34.0),
      sp(sgn * (ankleLat - 7.0), 7.0, ankleZ - 2.0),
      sp(sgn * (midLat - 6.0), 3.5, ankleZ + 32.0),
      sp(sgn * (midLat - 14.0), 0.0, ankleZ + 38.0, true),
      sp(sgn * ankleCx, 0.8, ankleZ + 40.0),
      sp(sgn * (midMed + 14.0), 3.2, ankleZ + 38.0),
    ];
    b.paintClosedContourBand(heelLoop10, heelGround10, [sgn * ankleCx, 22, ankleZ + 4], [sgn * ankleCx, 5.5, ankleZ - 4], GRP_FOOT);
    const heelPadCenter = sp(sgn * ankleCx, 0.0, ankleZ - 14.0, true);
    for (let k = 0; k < 10; k++) {
      b.paintTri(heelGround10[(k + 1) % 10], heelGround10[k], heelPadCenter, GRP_FOOT, [0, -1, 0]);
    }

    const ballMed = ankleCx - 38.5;
    const ballLat = ankleCx + 38.5;
    const ballCx = ankleCx;
    const footBall8: SculptPt3[] = [
      sp(sgn * ballLat, 12.0, ankleZ + 114.0),
      sp(sgn * (ballCx + 22.5), 23.0, ankleZ + 124.0),
      sp(sgn * ballCx, 27.5, ankleZ + 134.0),
      sp(sgn * (ballCx - 22.5), 26.0, ankleZ + 136.0),
      sp(sgn * ballMed, 13.5, ankleZ + 132.0),
      sp(sgn * (ballMed + 9.5), 0.0, ankleZ + 128.0, true),
      sp(sgn * ballCx, 0.0, ankleZ + 122.0, true),
      sp(sgn * (ballLat - 9.0), 0.0, ankleZ + 112.0, true),
    ];
    const cFootBall: Vec3 = [sgn * ballCx, 14.0, ankleZ + 122.0];
    b.paintClosedContourBand(footMid8, footBall8, cFootMid, cFootBall, GRP_FOOT);

    const toeZTipMax = Math.max(ankleZ + 174.0, sampleMaleSideProfile90(18).zFront);
    const toeSpecs: Array<{
      dxBase: number;
      dxTip: number;
      zBase: number;
      zTip: number;
      hw: number;
      hTop: number;
    }> = [
      { dxBase: -29.0, dxTip: -29.2, zBase: ankleZ + 146.0, zTip: toeZTipMax, hw: 8.2, hTop: 22.5 },
      { dxBase: -11.5, dxTip: -11.2, zBase: ankleZ + 144.0, zTip: toeZTipMax - 4.0, hw: 5.4, hTop: 18.8 },
      { dxBase: 2.0, dxTip: 2.4, zBase: ankleZ + 140.0, zTip: toeZTipMax - 10.5, hw: 5.0, hTop: 17.5 },
      { dxBase: 15.0, dxTip: 15.8, zBase: ankleZ + 134.0, zTip: toeZTipMax - 18.5, hw: 4.8, hTop: 16.0 },
      { dxBase: 30.0, dxTip: 30.6, zBase: ankleZ + 128.0, zTip: toeZTipMax - 28.5, hw: 4.9, hTop: 14.4 },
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
        const cy = Math.max(4.6, hTop * 0.50);
        const hex = makeMalePhalanxHex6(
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
      tBase.hex[0] = sp(tBase.hex[0].p[0], tBase.hex[0].p[1], tBase.hex[0].p[2] - 1.4);
      tBase.hex[1] = sp(tBase.hex[1].p[0], tBase.hex[1].p[1], tBase.hex[1].p[2] - 1.4);
      tBase.hex[2] = sp(tBase.hex[2].p[0], tBase.hex[2].p[1], tBase.hex[2].p[2] + 2.0);
      tBase.hex[5] = sp(tBase.hex[5].p[0], tBase.hex[5].p[1], tBase.hex[5].p[2] + 2.0);
      tBase.hex[3] = sp(tBase.hex[3].p[0], 0.0, tBase.hex[3].p[2] - 1.0, true);
      tBase.hex[4] = sp(tBase.hex[4].p[0], 0.0, tBase.hex[4].p[2] - 1.0, true);
      const tMid = mkToeHex(0.46, 0.93, 0.92, false);
      tMid.hex[3] = sp(tMid.hex[3].p[0], 0.0, tMid.hex[3].p[2], true);
      tMid.hex[4] = sp(tMid.hex[4].p[0], 0.0, tMid.hex[4].p[2], true);
      const tPre1 = mkToeHex(0.72, 0.78, 0.76, false);
      tPre1.hex[0] = sp(tPre1.hex[0].p[0], Math.max(0.5, tPre1.hex[0].p[1] - 0.7), tPre1.hex[0].p[2]);
      tPre1.hex[1] = sp(tPre1.hex[1].p[0], Math.max(0.5, tPre1.hex[1].p[1] - 0.7), tPre1.hex[1].p[2]);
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
      const zWeb = (hLat[2].p[2] + hMed[5].p[2]) * 0.5 + 1.0;
      const zDors = (hLat[1].p[2] + hMed[0].p[2]) * 0.5 - 1.6;
      const zPlant = (hLat[3].p[2] + hMed[4].p[2]) * 0.5 - 1.2;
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
    b.paintStepContourBand(footBall8, toeLoop22, cFootBall, [sgn * ballCx, 12.0, ankleZ + 142.0], GRP_FOOT);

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
      if (grp === GRP_HAND) return Math.abs(p[0]) > 530 ? 4.6 : 6.4;
      if (grp === GRP_FOOT) return p[2] > 60 ? 5.2 : 8.4;
      if (grp === GRP_ARM) {
        if (Math.abs(p[0]) < 258 && p[1] > 1280) return 9.4;
        if (Math.hypot(Math.abs(p[0]) - M.elbowPt[0], p[1] - M.elbowPt[1]) < 60) return 10.0;
        return 13.0;
      }
      if (grp === GRP_LEG) {
        if (p[1] > 790) return 13.0;
        if (Math.abs(p[1] - 500) < 60) return 11.5;
        return 15.5;
      }
      if (p[1] > 1295 && Math.abs(p[0]) > 105) return 9.5;
      return 15.5;
    },
    2,
    0.09,
    MALE_NECK_WELD_Y_MM,
  );
}
