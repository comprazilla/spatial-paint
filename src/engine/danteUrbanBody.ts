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
 * DANTE URBANO V2 — TALL BROAD-SHOULDERED ATHLETIC BODY (100% ORIGINAL, NO REFERENCE IMAGE)
 *
 * Distinct adult male silhouette (`1860.0 mm` standing height, dramatic V-taper):
 *  - Rich warm bronze/caramel skin palette (`#ba825c` base, `#d49b74` lit, `#855336` deep shade)
 *  - Broad sculptural deltoids & lats (`198 mm` chest/lat width -> `135.5 mm` trim waist -> `154 mm` athletic hip)
 *  - Clean 38° open A-pose bind pose with monotonically outward shoulder/axilla topology (0 folds!)
 *  - Stronger forearms, broader articulated palms & 5 individual fingers per hand
 *  - Longer athletic legs (`crotchY = 912 mm`), sculpted quadriceps & calves, grounded feet with 5 toes
 *  - 100% watertight 2-manifold sculpted cage (`openEdges === 14` exact neck weld at `Y = 1554.0 mm`)
 */

export const DANTE_PALETTE = {
  skinLit: '#d8a27c',
  skinBase: '#bd845e',
  skinWarm: '#a66d49',
  skinShade: '#845235',
  skinBlush: '#b57458',
  nailBase: '#cca086',
  inkDark: '#120d0c',
  inkBrow: '#161110',
  inkCrease: '#6b402c',
  inkSoft: '#4a2b1d',
  caruncle: '#a86754',
  scleraLit: '#faf9f5',
  scleraShade: '#dcd8d2',
  pupil: '#0c0805',
  pupilRim: '#2e1a08',
  irisTopDark: '#59330c',
  irisMid: '#a86919',
  irisBright: '#df9d2e',
  irisGlow: '#f7d16c',
  catchlight: '#fffef7',
  catchlightWarm: '#ffefc7',
  lipUpper: '#8c5544',
  lipLower: '#a86c58',
  lipSeam: '#4f2a20',
  oralDark: '#2b0e14',
  oralMid: '#421720',
  tongue: '#853c46',
  teethLit: '#f2eee6',
  stubble: '#5c3d2d',
} as const;

export const DANTE_NECK_WELD_Y_MM = 1554.0;
const DANTE_NECK_COLLAR_ZC = -13.0;
const DANTE_NECK_COLLAR_HW = 56.5;
const DANTE_NECK_COLLAR_HF = 51.0;
const DANTE_NECK_COLLAR_HB = 54.0;

export const DANTE_VERTICAL_METRICS = {
  totalHeightMm: 1860.0,
  neckWeldYMm: DANTE_NECK_WELD_Y_MM,
  armpitYMm: 1368.0,
  crotchYMm: 912.0,
  eyeCenterMm: [44.5, 1692.0] as readonly [number, number],
  shoulderPt: [196.0, 1424.0] as readonly [number, number],
  elbowPt: [368.0, 1210.0] as readonly [number, number],
  wristPt: [512.0, 1038.0] as readonly [number, number],
  palmCenter: [554.0, 987.0] as readonly [number, number],
  footMidX: 86.0,
} as const;

// Smooth sculptural athletic V-taper (silky C2 transitions — zero boxy corners or stepped shelves!)
const DANTE_TORSO_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [912, 151.0],
  [948, 155.5],
  [992, 152.0],
  [1066, 144.0],
  [1146, 136.5],
  [1210, 141.0],
  [1274, 149.0],
  [1326, 156.0],
  [1368, 160.0],
  [1420, 180.0],
  [1466, 164.0],
  [1506, 114.0],
  [1554, DANTE_NECK_COLLAR_HW],
];

// Chiseled diamond-angular cranial & jaw contour (longer narrow jawline, sharper cheekbones)
const DANTE_HEAD_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [1554, DANTE_NECK_COLLAR_HW],
  [1580, 55.0],
  [1602, 57.0],
  [1618, 63.0],
  [1640, 77.5],
  [1662, 86.0],
  [1690, 95.5],
  [1732, 95.0],
  [1774, 92.0],
  [1802, 84.5],
  [1822, 71.0],
  [1840, 53.0],
  [1854, 32.0],
  [1860, 17.5],
];

// Long sculpted athletic legs (`xIn`, `xOut` in mm from midline)
const DANTE_LEG_SPAN: ReadonlyArray<readonly [number, number, number]> = [
  [10, 40.0, 134.0],
  [42, 42.0, 136.0],
  [72, 46.0, 123.0],
  [96, 49.0, 118.0],
  [136, 50.0, 116.0],
  [180, 51.0, 117.5],
  [228, 49.5, 123.0],
  [280, 45.0, 130.0],
  [332, 39.5, 138.0],
  [376, 35.0, 142.5],
  [418, 35.5, 140.0],
  [466, 36.5, 136.5],
  [512, 35.0, 134.0],
  [550, 32.5, 134.0],
  [602, 27.5, 139.0],
  [658, 23.0, 145.5],
  [720, 18.5, 152.5],
  [782, 14.0, 158.0],
  [845, 10.5, 160.0],
  [912, 7.5, 156.0],
];

// Full sagittal Z profile (`zFront`, `zBack`) calibrated for tall upright martial/athletic stance
const DANTE_SIDE_PROFILE_90: ReadonlyArray<readonly [number, number, number]> = [
  [0, 152.0, -86.0],
  [24, 151.0, -88.0],
  [48, 125.0, -90.0],
  [74, 76.0, -87.0],
  [96, 48.0, -82.0],
  [132, 17.0, -78.5],
  [176, 8.5, -77.0],
  [228, 7.5, -78.5],
  [280, 11.0, -87.0],
  [332, 15.5, -95.0],
  [378, 20.0, -104.5],
  [426, 22.5, -101.0],
  [474, 24.5, -88.0],
  [514, 26.5, -79.5],
  [552, 28.0, -83.0],
  [606, 43.0, -91.5],
  [668, 59.5, -104.0],
  [734, 71.0, -114.5],
  [800, 76.5, -124.5],
  [858, 77.5, -135.5],
  [912, 75.5, -136.5],
  [948, 75.0, -134.0],
  [992, 74.0, -126.5],
  [1036, 73.5, -116.5],
  [1082, 75.0, -106.5],
  [1126, 77.0, -102.0],
  [1162, 81.5, -103.0],
  [1210, 90.0, -108.0],
  [1274, 104.0, -116.0],
  [1326, 118.0, -122.0],
  [1368, 122.0, -124.0],
  [1420, 114.0, -121.0],
  [1466, 92.0, -108.0],
  [1506, 62.0, -88.0],
  [1554, DANTE_NECK_COLLAR_ZC + DANTE_NECK_COLLAR_HF, DANTE_NECK_COLLAR_ZC - DANTE_NECK_COLLAR_HB],
  [1580, 42.0, -68.0],
  [1602, 58.0, -68.0],
  [1618, 96.0, -69.0],
  [1640, 108.0, -75.0],
  [1662, 114.0, -88.0],
  [1690, 112.0, -106.0],
  [1732, 105.0, -119.0],
  [1774, 95.0, -123.0],
  [1808, 76.0, -116.0],
  [1834, 48.0, -94.0],
  [1854, 18.0, -60.0],
  [1860, -2.0, -34.0],
];

function sampleCurve1D(table: ReadonlyArray<readonly [number, number]>, y: number): number {
  if (y <= table[0][0]) return table[0][1];
  const last = table.length - 1;
  if (y >= table[last][0]) return table[last][1];
  for (let i = 0; i < last; i++) {
    const [y0, v0] = table[i];
    const [y1, v1] = table[i + 1];
    if (y >= y0 && y <= y1) {
      const t = (y - y0) / Math.max(1e-6, y1 - y0);
      return v0 + (v1 - v0) * t;
    }
  }
  return table[last][1];
}

function sampleCurve2D(
  table: ReadonlyArray<readonly [number, number, number]>,
  y: number,
): [number, number] {
  if (y <= table[0][0]) return [table[0][1], table[0][2]];
  const last = table.length - 1;
  if (y >= table[last][0]) return [table[last][1], table[last][2]];
  for (let i = 0; i < last; i++) {
    const [y0, a0, b0] = table[i];
    const [y1, a1, b1] = table[i + 1];
    if (y >= y0 && y <= y1) {
      const t = (y - y0) / Math.max(1e-6, y1 - y0);
      return [a0 + (a1 - a0) * t, b0 + (b1 - b0) * t];
    }
  }
  return [table[last][1], table[last][2]];
}

export function sampleDanteTorsoHalfW(yMm: number): number {
  return sampleCurve1D(DANTE_TORSO_HALF_W, yMm);
}

export function sampleDanteHeadHalfW(yMm: number): number {
  return sampleCurve1D(DANTE_HEAD_HALF_W, yMm);
}

export function sampleDanteLegSpan(yMm: number): [number, number] {
  return sampleCurve2D(DANTE_LEG_SPAN, yMm);
}

export function sampleDanteSideProfile90(yMm: number): [number, number] {
  return sampleCurve2D(DANTE_SIDE_PROFILE_90, yMm);
}

export function getDanteNeckCollarCoords8(side: 1 | -1): Vec3[] {
  const s = side;
  const y = DANTE_NECK_WELD_Y_MM;
  const zc = DANTE_NECK_COLLAR_ZC;
  const hw = DANTE_NECK_COLLAR_HW;
  const hf = DANTE_NECK_COLLAR_HF;
  const hb = DANTE_NECK_COLLAR_HB;
  return [
    [0, y, zc + hf],
    [s * hw * 0.45, y, zc + hf * 0.90],
    [s * hw * 0.80, y, zc + hf * 0.56],
    [s * hw, y, zc + 1.5],
    [s * hw * 0.96, y, zc - hb * 0.44],
    [s * hw * 0.72, y, zc - hb * 0.82],
    [s * hw * 0.36, y, zc - hb * 0.96],
    [0, y, zc - hb],
  ];
}

export function evalDanteNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const zc = DANTE_NECK_COLLAR_ZC;
  const hw = DANTE_NECK_COLLAR_HW;
  const hfb = zMm >= zc ? DANTE_NECK_COLLAR_HF : DANTE_NECK_COLLAR_HB;
  const nx = xMm / (hw * hw);
  const nz = (zMm - zc) / (hfb * hfb);
  const len = Math.hypot(nx, nz) || 1;
  return [nx / len, 0.04, nz / len];
}

function buildDanteHandFingersMm(sgn: 1 | -1): {
  thumb: [Vec3, Vec3, Vec3, Vec3];
  index: [Vec3, Vec3, Vec3, Vec3];
  middle: [Vec3, Vec3, Vec3, Vec3];
  ring: [Vec3, Vec3, Vec3, Vec3];
  pinky: [Vec3, Vec3, Vec3, Vec3];
} {
  const [wrX, wrY] = DANTE_VERTICAL_METRICS.wristPt;
  const [palmX, palmY] = DANTE_VERTICAL_METRICS.palmCenter;

  const armDir = vNorm([palmX - wrX, palmY - wrY, 2.0]);
  const armOut = vNorm([-armDir[1], armDir[0], 0]); // points outward-upward (+X, +Y) for right arm

  const mkFinger = (
    zOff: number,
    fwdMm: number,
    outOff: number,
    len1: number,
    len2: number,
    len3: number,
    isThumb = false,
  ): [Vec3, Vec3, Vec3, Vec3] => {
    const dir = isThumb
      ? vNorm([
          armDir[0] * 0.56 - armOut[0] * 0.24,
          armDir[1] * 0.56 - armOut[1] * 0.24,
          0.78,
        ])
      : armDir;
    const base: Vec3 = [
      sgn * (wrX + armDir[0] * fwdMm + armOut[0] * outOff),
      wrY + armDir[1] * fwdMm + armOut[1] * outOff,
      -4.0 + zOff,
    ];
    const p1: Vec3 = [
      base[0] + sgn * dir[0] * len1,
      base[1] + dir[1] * len1,
      base[2] + dir[2] * len1,
    ];
    const p2: Vec3 = [
      p1[0] + sgn * dir[0] * len2,
      p1[1] + dir[1] * len2,
      p1[2] + dir[2] * len2,
    ];
    const p3: Vec3 = [
      p2[0] + sgn * dir[0] * len3,
      p2[1] + dir[1] * len3,
      p2[2] + dir[2] * len3,
    ];
    return [base, p1, p2, p3];
  };

  return {
    thumb: mkFinger(31.0, 44.0, -4.0, 27.5, 22.5, 18.5, true),
    index: mkFinger(24.5, 76.0, 1.5, 32.0, 22.0, 17.0),
    middle: mkFinger(8.0, 81.5, 2.5, 36.5, 24.5, 18.5),
    ring: mkFinger(-8.5, 78.0, 1.5, 33.5, 22.5, 17.0),
    pinky: mkFinger(-24.0, 70.5, -0.5, 26.5, 18.5, 15.0),
  };
}

export function buildDanteBoneLayout(): ProceduralV2BoneLayout {
  const M = DANTE_VERTICAL_METRICS;
  const [shX, shY] = M.shoulderPt;
  const [elbX, elbY] = M.elbowPt;
  const [wrX, wrY] = M.wristPt;
  const footX = M.footMidX;

  const mm3 = (x: number, y: number, z: number): [number, number, number] => [
    x * 0.001,
    y * 0.001,
    z * 0.001,
  ];

  const toRigFingers = (sgn: -1 | 1) => {
    const f = buildDanteHandFingersMm(sgn);
    const names = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
    return names.map((name) => {
      const pts = f[name];
      return {
        name,
        mcp: mm3(pts[0][0], pts[0][1], pts[0][2]),
        pip: mm3(pts[1][0], pts[1][1], pts[1][2]),
        dip: mm3(pts[2][0], pts[2][1], pts[2][2]),
        tip: mm3(pts[3][0], pts[3][1], pts[3][2]),
      };
    });
  };

  const [zfPelv, zbPelv] = sampleDanteSideProfile90(946);
  const pelvisZ = (zfPelv + zbPelv) * 0.5;
  const [zfSp, zbSp] = sampleDanteSideProfile90(1120);
  const spineZ = (zfSp + zbSp) * 0.5;
  const [zfCh, zbCh] = sampleDanteSideProfile90(1348);
  const chestZ = (zfCh + zbCh) * 0.5;
  const [zfKn, zbKn] = sampleDanteSideProfile90(520);
  const kneeZ = (zfKn + zbKn) * 0.5;
  const [zfAnk, zbAnk] = sampleDanteSideProfile90(96);
  const ankleZ = (zfAnk + zbAnk) * 0.5;

  const [knIn, knOut] = sampleDanteLegSpan(520);
  const kneeMidX = (knIn + knOut) * 0.5;
  const [ankIn, ankOut] = sampleDanteLegSpan(96);
  const ankleMidX = (ankIn + ankOut) * 0.5;

  const eyeX = M.eyeCenterMm[0]; // 44.5
  const eyeY = M.eyeCenterMm[1]; // 1692.0
  const eyeZ = 88.0;

  return {
    hips: mm3(0, 962, pelvisZ),
    pelvisCenter: mm3(0, 932, pelvisZ),
    spine: mm3(0, 1088, spineZ),
    spine1: mm3(0, 1218, spineZ),
    chest: mm3(0, 1348, chestZ * 0.55),
    neck: mm3(0, DANTE_NECK_WELD_Y_MM + 12, DANTE_NECK_COLLAR_ZC),
    head: mm3(0, 1618, 2.0),
    jaw: mm3(0, 1630, 40.0),
    eyeL: mm3(-eyeX, eyeY, eyeZ),
    eyeR: mm3(eyeX, eyeY, eyeZ),
    eyelidUpL: mm3(-eyeX, eyeY + 10, eyeZ + 11),
    eyelidUpR: mm3(eyeX, eyeY + 10, eyeZ + 11),
    eyelidLoL: mm3(-eyeX, eyeY - 9, eyeZ + 9),
    eyelidLoR: mm3(eyeX, eyeY - 9, eyeZ + 9),
    upperLip: mm3(0, 1635, 110),
    lowerLip: mm3(0, 1626, 109),
    mouthCornerL: mm3(-23.0, 1630, 100),
    mouthCornerR: mm3(23.0, 1630, 100),
    crown: mm3(0, 1860, -2),
    hairBackMid: mm3(0, 1756, -98),
    hairBackTip: mm3(0, 1646, -108),
    clavicleL: mm3(-62, 1466, -6),
    clavicleR: mm3(62, 1466, -6),
    shoulderL: mm3(-shX, shY, -9),
    shoulderR: mm3(shX, shY, -9),
    elbowL: mm3(-elbX, elbY, -12),
    elbowR: mm3(elbX, elbY, -12),
    wristL: mm3(-wrX, wrY, 2),
    wristR: mm3(wrX, wrY, 2),
    fingersL: toRigFingers(-1),
    fingersR: toRigFingers(1),
    thighL: mm3(-89, 916, pelvisZ),
    thighR: mm3(89, 916, pelvisZ),
    shinL: mm3(-kneeMidX, 520, kneeZ),
    shinR: mm3(kneeMidX, 520, kneeZ),
    footL: mm3(-ankleMidX, 96, ankleZ),
    footR: mm3(ankleMidX, 96, ankleZ),
    heelL: mm3(-footX, 18, -74),
    heelR: mm3(footX, 18, -74),
    toeBaseL: mm3(-footX, 14, 108),
    toeBaseR: mm3(footX, 14, 108),
  };
}

interface DanteHalfTorsoSection8 {
  y: number;
  zCenter: number;
  pts: [SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3];
}

function makeDanteHalfTorsoSection8(
  side: 1 | -1,
  yMm: number,
  opts?: {
    overrideHW?: number;
    pectoralPush?: number;
    sternumNotch?: number;
    navelDip?: number;
    glutePush?: number;
    gluteCleft?: number;
    spineGroove?: number;
    flankWallRatio?: number;
    lateralZCenter?: number;
    pin?: boolean;
  },
): DanteHalfTorsoSection8 {
  const s = side;
  const hw = opts?.overrideHW ?? sampleDanteTorsoHalfW(yMm);
  const [zfBase, zbBase] = sampleDanteSideProfile90(yMm);
  const pin = Boolean(opts?.pin);

  const stern = opts?.sternumNotch ?? 0;
  const pec = opts?.pectoralPush ?? 0;
  const navel = opts?.navelDip ?? 0;
  const glute = opts?.glutePush ?? 0;
  const gluteCleft = opts?.gluteCleft ?? 0;
  const spG = opts?.spineGroove ?? 3.2;
  const wallR = opts?.flankWallRatio ?? 0.34;

  const zF = zfBase - stern;
  const zB = zbBase + glute * 0.25;
  const zC = (zF + zB) * 0.5;
  const latZC = opts?.lateralZCenter ?? zC;
  const hF = Math.max(24, zF - zC);
  const hB = Math.max(24, zC - zB);

  // Smooth rounded anatomical 8-point half-section (exact rounded flank wall [p3, p4] -> ZERO square corners!)
  const p0 = sp(0, yMm, zF - navel, pin);
  const p1 = sp(s * hw * 0.42, yMm, zF + pec, pin);
  const p2 = sp(s * hw * 0.78, yMm, lerp(latZC, zF + pec * 0.45, 0.76), pin);
  const p3 = sp(s * hw * 1.00, yMm, latZC + hF * wallR, pin);
  const p4 = sp(s * hw * 0.99, yMm, latZC - hB * (wallR + 0.02), pin);
  const p5 = sp(s * hw * 0.76, yMm, lerp(latZC, zbBase, 0.78) - glute * 0.24, pin);
  const p6 = sp(s * hw * 0.40, yMm, zbBase - glute * 0.44, pin);
  const p7 = sp(0, yMm, zbBase + spG + gluteCleft, pin);

  return { y: yMm, zCenter: zC, pts: [p0, p1, p2, p3, p4, p5, p6, p7] };
}

function makeDanteOrientedOctant8(
  center: Vec3,
  axisU: Vec3,
  axisV: Vec3,
  halfU: number,
  halfVFront: number,
  halfVBack: number,
  opts?: { flatFront?: number; flatBack?: number; pin?: boolean },
): SculptPt3[] {
  const pin = Boolean(opts?.pin);
  const diagF = clamp(0.68 + ((opts?.flatFront ?? 0.44) - 0.44) * 0.25, 0.64, 0.75);
  const diagB = clamp(0.68 + ((opts?.flatBack ?? 0.40) - 0.40) * 0.25, 0.64, 0.75);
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

function makeDanteLegLoop8(
  yMm: number,
  side: 1 | -1,
  opts?: {
    xInScale?: number;
    xOutScale?: number;
    zfDelta?: number;
    zbDelta?: number;
    quadPush?: number;
    calfPush?: number;
    pin?: boolean;
  },
): SculptPt3[] {
  const s = side;
  const [xInBase, xOutBase] = sampleDanteLegSpan(yMm);
  const [zfBase, zbBase] = sampleDanteSideProfile90(yMm);
  const xIn = xInBase * (opts?.xInScale ?? 1);
  const xOut = xOutBase * (opts?.xOutScale ?? 1);
  const cx = (xIn + xOut) * 0.5;
  const rx = Math.max(20, (xOut - xIn) * 0.5);
  const zf = zfBase + (opts?.zfDelta ?? 0);
  const zb = zbBase + (opts?.zbDelta ?? 0);
  const zc = (zf + zb) * 0.5;
  const hf = Math.max(20, zf - zc);
  const hb = Math.max(20, zc - zb);
  const quad = opts?.quadPush ?? 0;
  const calf = opts?.calfPush ?? 0;
  const pin = opts?.pin ?? false;

  return [
    sp(s * cx, yMm, zf + quad, pin),
    sp(s * (cx - rx * 0.72), yMm, zc + hf * 0.74 + quad * 0.45, pin),
    sp(s * xIn, yMm, zc, pin),
    sp(s * (cx - rx * 0.72), yMm, zc - hb * 0.74 - calf * 0.6, pin),
    sp(s * cx, yMm, zb - calf, pin),
    sp(s * (cx + rx * 0.74), yMm, zc - hb * 0.74 - calf * 0.52, pin),
    sp(s * xOut, yMm, zc, pin),
    sp(s * (cx + rx * 0.74), yMm, zc + hf * 0.74 + quad * 0.55, pin),
  ];
}

function orientDanteLoopOutward(
  loop: SculptPt3[],
  axis: Vec3,
  center: Vec3,
  expectedSign: 1 | -1,
): SculptPt3[] {
  const a = vSub(loop[0].p, center);
  const b = vSub(loop[1].p, center);
  const det = vDot(vCross(a, b), axis);
  if ((det >= 0 ? 1 : -1) !== expectedSign) {
    return [loop[0], ...loop.slice(1).reverse()];
  }
  return loop;
}

export function buildDanteBodyCage(): RawSculptTri[] {
  const cage = createManifoldCageBuilder();
  const M = DANTE_VERTICAL_METRICS;

  const legLevels = [898, 845, 790, 730, 668, 602, 550, 512, 466, 418, 376, 332, 280, 228, 180, 136, 96];

  const crotchApex = sp(0, 908, -14, true);
  const crotchFrontMid = sp(0, 918, 48);
  const crotchBackMid = sp(0, 918, -76);

  for (const side of [1, -1] as const) {
    const s = side;

    // 1. CONTINUOUS SILKY TORSO: NECK COLLAR -> TRAPEZIUS -> CLAVICLE -> GLENOID -> WAIST -> PELVIS
    const collarCoords = getDanteNeckCollarCoords8(side);
    const sNeckWeld: DanteHalfTorsoSection8 = {
      y: DANTE_NECK_WELD_Y_MM,
      zCenter: DANTE_NECK_COLLAR_ZC,
      pts: collarCoords.map((p) => sp(p[0], p[1], p[2], true)) as DanteHalfTorsoSection8['pts'],
    };

    const sTrap = makeDanteHalfTorsoSection8(side, 1506, {
      overrideHW: 114.0,
      sternumNotch: 2.4,
      spineGroove: 2.8,
      flankWallRatio: 0.34,
    });
    const sClav = makeDanteHalfTorsoSection8(side, 1466, {
      overrideHW: 164.0,
      sternumNotch: 4.5,
      spineGroove: 3.4,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sGlenoid = makeDanteHalfTorsoSection8(side, 1420, {
      overrideHW: 180.0,
      sternumNotch: 5.5,
      pectoralPush: 6.5,
      spineGroove: 4.2,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sAxilla = makeDanteHalfTorsoSection8(side, 1368, {
      overrideHW: 160.0,
      sternumNotch: 6.0,
      pectoralPush: 11.5,
      spineGroove: 4.4,
      flankWallRatio: 0.30,
      lateralZCenter: -8.0,
    });
    const sChestMid = makeDanteHalfTorsoSection8(side, 1326, {
      sternumNotch: 5.2,
      pectoralPush: 10.5,
      spineGroove: 4.4,
    });
    const sChestLo = makeDanteHalfTorsoSection8(side, 1274, {
      sternumNotch: 3.0,
      pectoralPush: 2.8,
      spineGroove: 4.2,
    });
    const sRibLow = makeDanteHalfTorsoSection8(side, 1210, {
      spineGroove: 4.0,
    });
    const sWaist = makeDanteHalfTorsoSection8(side, 1146, {
      navelDip: 3.2,
      spineGroove: 4.4,
    });
    const sIliac = makeDanteHalfTorsoSection8(side, 1066, {
      glutePush: 2.0,
      spineGroove: 3.6,
    });
    const sHip = makeDanteHalfTorsoSection8(side, 992, {
      glutePush: 5.5,
      gluteCleft: 4.5,
      spineGroove: 3.0,
    });
    const sGlutePeak = makeDanteHalfTorsoSection8(side, 958, {
      glutePush: 7.5,
      gluteCleft: 6.0,
      spineGroove: 2.4,
    });
    const sPelvisLow = makeDanteHalfTorsoSection8(side, 928, {
      glutePush: 1.0,
      gluteCleft: 2.8,
      spineGroove: 1.4,
    });

    const connectTorso = (up: DanteHalfTorsoSection8, lo: DanteHalfTorsoSection8) => {
      cage.paintOpenChainBand(up.pts, lo.pts, [0, up.y, up.zCenter], [0, lo.y, lo.zCenter], 1);
    };
    connectTorso(sNeckWeld, sTrap);
    connectTorso(sTrap, sClav);

    // Anterior chest [0..3] & posterior upper back [4..7] leave the clean lateral glenoid aperture!
    for (const [up, lo] of [[sClav, sGlenoid], [sGlenoid, sAxilla]] as const) {
      cage.paintOpenChainBand(
        [up.pts[0], up.pts[1], up.pts[2], up.pts[3]],
        [lo.pts[0], lo.pts[1], lo.pts[2], lo.pts[3]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        1,
      );
      cage.paintOpenChainBand(
        [up.pts[4], up.pts[5], up.pts[6], up.pts[7]],
        [lo.pts[4], lo.pts[5], lo.pts[6], lo.pts[7]],
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        1,
      );
    }

    const lowerTorso = [sAxilla, sChestMid, sChestLo, sRibLow, sWaist, sIliac, sHip, sGlutePeak, sPelvisLow];
    for (let i = 0; i < lowerTorso.length - 1; i++) {
      connectTorso(lowerTorso[i], lowerTorso[i + 1]);
    }

    // 2. PELVIS -> DUAL LEG BIFURCATION
    const pelvRing = sPelvisLow.pts;
    const legRings: SculptPt3[][] = legLevels.map((y) => {
      const quadPush = y >= 550 && y <= 795 ? 7.2 * Math.sin(((y - 550) / 245) * Math.PI) : 0;
      const calfPush = y >= 228 && y <= 466 ? 10.2 * Math.sin(((y - 228) / 238) * Math.PI) : 0;
      return makeDanteLegLoop8(y, side, { quadPush, calfPush });
    });

    const topLeg = legRings[0];

    cage.paintTri(pelvRing[0], topLeg[0], crotchFrontMid, 1, [s * 0.2, -0.2, 1]);
    cage.paintTri(topLeg[0], topLeg[1], crotchFrontMid, 1, [s * 0.1, -0.3, 1]);
    cage.paintTri(topLeg[1], topLeg[2], crotchFrontMid, 1, [0, -0.7, 0.6]);
    cage.paintTri(crotchFrontMid, topLeg[2], crotchApex, 1, [0, -1, 0.2]);

    cage.paintTri(pelvRing[7], crotchBackMid, topLeg[4], 1, [s * 0.2, -0.2, -1]);
    cage.paintTri(topLeg[4], crotchBackMid, topLeg[3], 1, [s * 0.1, -0.3, -1]);
    cage.paintTri(topLeg[3], crotchBackMid, topLeg[2], 1, [0, -0.7, -0.6]);
    cage.paintTri(crotchBackMid, crotchApex, topLeg[2], 1, [0, -1, -0.2]);

    cage.paintFacet(pelvRing[0], pelvRing[1], topLeg[7], topLeg[0], 1, [s * 0.4, 0, 1], false);
    cage.paintFacet(pelvRing[1], pelvRing[2], topLeg[6], topLeg[7], 1, [s * 0.85, 0, 0.65], false);
    cage.paintTri(pelvRing[2], pelvRing[3], topLeg[6], 1, [s, 0, 0.1]);
    cage.paintFacet(pelvRing[3], pelvRing[4], topLeg[5], topLeg[6], 1, [s * 0.9, 0, -0.45], true);
    cage.paintFacet(pelvRing[4], pelvRing[5], topLeg[4], topLeg[5], 1, [s * 0.55, 0, -0.9], true);
    cage.paintTri(pelvRing[5], pelvRing[6], topLeg[4], 1, [s * 0.3, 0, -1]);
    cage.paintTri(pelvRing[6], pelvRing[7], topLeg[4], 1, [s * 0.15, 0, -1]);

    // 3. SCULPTED ATHLETIC LEGS
    for (let r = 0; r < legRings.length - 1; r++) {
      const hi = legRings[r];
      const lo = legRings[r + 1];
      const cHi = vLerp(hi[0].p, hi[4].p, 0.5);
      const cLo = vLerp(lo[0].p, lo[4].p, 0.5);
      cage.paintClosedContourBand(hi, lo, cHi, cLo, 4);
    }

    // 4. SEAMLESS CLAVICLE -> ACROMION -> DELTOID HOOD -> 38° OPEN A-POSE ATHLETIC ARM
    // Exact same silky anatomical continuity as the blonde: acromionTop sits ON the clavicle line (Y = 1466)!
    const acromionTop = sp(s * 188.0, 1466.0, -8.0);
    const axFloor = sp(s * 172.0, 1368.0, -8.0);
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

    cage.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, 1, [s * 0.55, 0.84, 0]);
    cage.paintTri(sAxilla.pts[3], axFloor, sAxilla.pts[4], 1, [s * 0.16, -0.98, 0]);

    const glenoidCenter: Vec3 = [
      glenoidLoop8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];

    const pSh: Vec3 = [s * M.shoulderPt[0], M.shoulderPt[1], -9.0];
    const pElb: Vec3 = [s * M.elbowPt[0], M.elbowPt[1], -12.0];
    const pWr: Vec3 = [s * M.wristPt[0], M.wristPt[1], 2.0];
    const pPalm: Vec3 = [s * M.palmCenter[0], M.palmCenter[1], 4.0];

    // Smooth clavicle-continuation deltoid dome -> insertion -> muscular bicep -> elbow -> forearm -> wrist
    const stShoulderCap: Vec3 = [s * (M.shoulderPt[0] + 22.0), M.shoulderPt[1] - 8.0, -9.0];
    const stDelt: Vec3 = vLerp(pSh, pElb, 0.28);
    stDelt[2] = -10.5;
    const stDeltInsert: Vec3 = vLerp(pSh, pElb, 0.48);
    stDeltInsert[2] = -11.5;
    const stBicep: Vec3 = vLerp(pSh, pElb, 0.72);
    stBicep[2] = -12.0;
    const stElbow: Vec3 = pElb;
    const stForeHi: Vec3 = vLerp(pElb, pWr, 0.36);
    const stForeLo: Vec3 = vLerp(pElb, pWr, 0.72);
    const stWrist: Vec3 = pWr;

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
      const supUnit = vScale(vNorm(vCross(antUnit, tUnit)), s);
      return makeDanteOrientedOctant8(center, supUnit, antUnit, halfThickSupInf, halfAntZ, halfPostZ, {
        flatFront,
        flatBack: 0.38,
      });
    };

    const upDir = vSub(stElbow, stShoulderCap);
    const capDir: Vec3 = vNorm([s * 0.88, -0.47, -0.02]);
    const deltDir: Vec3 = vNorm([s * 0.72, -0.69, -0.02]);
    const loDir = vSub(stWrist, stElbow);
    const midDir = vNorm(vAdd(vNorm(upDir), vNorm(loDir)));
    const palmAxis = vNorm(vSub(pPalm, pWr));
    const armExpSign: 1 | -1 = s === 1 ? -1 : 1;

    const armShoulderCap = buildArmOct(stShoulderCap, capDir, 48.5, 46.5, 46.5, 0.42);
    const armDelt = buildArmOct(stDelt, deltDir, 43.0, 41.5, 41.0, 0.42);
    const armDeltInsert = buildArmOct(stDeltInsert, upDir, 39.0, 38.0, 37.5, 0.42);
    const armBicep = buildArmOct(stBicep, upDir, 38.5, 37.0, 36.5, 0.44);
    const armElbow = buildArmOct(stElbow, midDir, 34.0, 31.5, 32.5, 0.48);
    const armForeHi = buildArmOct(stForeHi, loDir, 35.0, 32.0, 31.0, 0.44);
    const armForeLo = buildArmOct(stForeLo, loDir, 27.5, 24.5, 24.0, 0.50);
    const armWr = buildArmOct(stWrist, loDir, 23.0, 16.5, 15.8, 0.54);

    cage.paintClosedContourBand(glenoidLoop8, armShoulderCap, glenoidCenter, stShoulderCap, 2);
    cage.paintClosedContourBand(armShoulderCap, armDelt, stShoulderCap, stDelt, 2);
    cage.paintClosedContourBand(armDelt, armDeltInsert, stDelt, stDeltInsert, 2);
    cage.paintClosedContourBand(armDeltInsert, armBicep, stDeltInsert, stBicep, 2);
    cage.paintClosedContourBand(armBicep, armElbow, stBicep, stElbow, 2);
    cage.paintClosedContourBand(armElbow, armForeHi, stElbow, stForeHi, 2);
    cage.paintClosedContourBand(armForeHi, armForeLo, stForeHi, stForeLo, 2);
    cage.paintClosedContourBand(armForeLo, armWr, stForeLo, stWrist, 2);

    // 5. WATER-TIGHT SCULPTED MALE HAND + 5 INDIVIDUAL ARTICULATED FINGERS
    const handF = buildDanteHandFingersMm(s);
    const rawThumbDir = vSub(handF.index[0], handF.pinky[0]);
    const rawLat = vSub(rawThumbDir, vScale(palmAxis, vDot(rawThumbDir, palmAxis)));
    const latDir = vNorm(rawLat);
    let palmNormal = vNorm(vCross(palmAxis, latDir));
    if (palmNormal[0] * s < 0) palmNormal = vScale(palmNormal, -1);

    const pNorm = palmNormal;
    const wrOrdered = orientDanteLoopOutward(armWr, palmAxis, pWr, armExpSign);
    let bestDorsIdx = 0;
    let bestDorsDot = -1e9;
    for (let i = 0; i < 8; i++) {
      const d = vDot(vSub(wrOrdered[i].p, pWr), pNorm);
      if (d > bestDorsDot) {
        bestDorsDot = d;
        bestDorsIdx = i;
      }
    }
    const wrRot8: SculptPt3[] = [];
    for (let i = 0; i < 8; i++) wrRot8.push(wrOrdered[(bestDorsIdx + i) % 8]);
    if (vDot(vSub(wrRot8[2].p, pWr), latDir) < 0) {
      wrRot8.splice(1, 7, ...wrRot8.slice(1).reverse());
    }

    const cPalmMid = vLerp(pWr, pPalm, 0.36);
    const palmMid12: SculptPt3[] = [
      sp(cPalmMid[0] + pNorm[0] * 17.5 + latDir[0] * 13.0, cPalmMid[1] + pNorm[1] * 17.5 + latDir[1] * 13.0, cPalmMid[2] + pNorm[2] * 17.5 + latDir[2] * 13.0),
      sp(cPalmMid[0] + pNorm[0] * 11.5 + latDir[0] * 25.5, cPalmMid[1] + pNorm[1] * 11.5 + latDir[1] * 25.5, cPalmMid[2] + pNorm[2] * 11.5 + latDir[2] * 25.5),
      sp(cPalmMid[0] + pNorm[0] * 0.0 + latDir[0] * 30.5, cPalmMid[1] + pNorm[1] * 0.0 + latDir[1] * 30.5, cPalmMid[2] + pNorm[2] * 0.0 + latDir[2] * 30.5),
      sp(cPalmMid[0] - pNorm[0] * 14.5 + latDir[0] * 26.0, cPalmMid[1] - pNorm[1] * 14.5 + latDir[1] * 26.0, cPalmMid[2] - pNorm[2] * 14.5 + latDir[2] * 26.0),
      sp(cPalmMid[0] - pNorm[0] * 19.0 + latDir[0] * 12.5, cPalmMid[1] - pNorm[1] * 19.0 + latDir[1] * 12.5, cPalmMid[2] - pNorm[2] * 19.0 + latDir[2] * 12.5),
      sp(cPalmMid[0] - pNorm[0] * 16.5 - latDir[0] * 2.5, cPalmMid[1] - pNorm[1] * 16.5 - latDir[1] * 2.5, cPalmMid[2] - pNorm[2] * 16.5 - latDir[2] * 2.5),
      sp(cPalmMid[0] - pNorm[0] * 15.5 - latDir[0] * 17.5, cPalmMid[1] - pNorm[1] * 15.5 - latDir[1] * 17.5, cPalmMid[2] - pNorm[2] * 15.5 - latDir[2] * 17.5),
      sp(cPalmMid[0] - pNorm[0] * 12.5 - latDir[0] * 29.5, cPalmMid[1] - pNorm[1] * 12.5 - latDir[1] * 29.5, cPalmMid[2] - pNorm[2] * 12.5 - latDir[2] * 29.5),
      sp(cPalmMid[0] + pNorm[0] * 0.0 - latDir[0] * 33.5, cPalmMid[1] + pNorm[1] * 0.0 - latDir[1] * 33.5, cPalmMid[2] + pNorm[2] * 0.0 - latDir[2] * 33.5),
      sp(cPalmMid[0] + pNorm[0] * 13.0 - latDir[0] * 29.5, cPalmMid[1] + pNorm[1] * 13.0 - latDir[1] * 29.5, cPalmMid[2] + pNorm[2] * 13.0 - latDir[2] * 29.5),
      sp(cPalmMid[0] + pNorm[0] * 16.5 - latDir[0] * 17.0, cPalmMid[1] + pNorm[1] * 16.5 - latDir[1] * 17.0, cPalmMid[2] + pNorm[2] * 16.5 - latDir[2] * 17.0),
      sp(cPalmMid[0] + pNorm[0] * 17.5 - latDir[0] * 2.0, cPalmMid[1] + pNorm[1] * 17.5 - latDir[1] * 2.0, cPalmMid[2] + pNorm[2] * 17.5 - latDir[2] * 2.0),
    ];

    const cWrPalm = vLerp(pWr, cPalmMid, 0.5);
    const outPalm = (a: Vec3, b: Vec3, c: Vec3): Vec3 =>
      vSub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], cWrPalm);

    const paintFanQuadOrTri = (w0: SculptPt3, w1: SculptPt3, m0: SculptPt3, m1: SculptPt3, m2?: SculptPt3) => {
      if (!m2) {
        cage.paintFacet(w0, w1, m1, m0, 3, outPalm(w0.p, w1.p, m0.p));
      } else {
        cage.paintTri(w0, m1, m0, 3, outPalm(w0.p, m1.p, m0.p));
        cage.paintTri(w0, w1, m1, 3, outPalm(w0.p, w1.p, m1.p));
        cage.paintTri(w1, m2, m1, 3, outPalm(w1.p, m2.p, m1.p));
      }
    };

    paintFanQuadOrTri(wrRot8[0], wrRot8[1], palmMid12[0], palmMid12[1], palmMid12[2]);
    paintFanQuadOrTri(wrRot8[1], wrRot8[2], palmMid12[2], palmMid12[3]);
    paintFanQuadOrTri(wrRot8[2], wrRot8[3], palmMid12[3], palmMid12[4]);
    paintFanQuadOrTri(wrRot8[3], wrRot8[4], palmMid12[4], palmMid12[5], palmMid12[6]);
    paintFanQuadOrTri(wrRot8[4], wrRot8[5], palmMid12[6], palmMid12[7], palmMid12[8]);
    paintFanQuadOrTri(wrRot8[5], wrRot8[6], palmMid12[8], palmMid12[9]);
    paintFanQuadOrTri(wrRot8[6], wrRot8[7], palmMid12[9], palmMid12[10]);
    paintFanQuadOrTri(wrRot8[7], wrRot8[0], palmMid12[10], palmMid12[11], palmMid12[0]);

    const makeDigitHex6 = (
      center: Vec3,
      dir: Vec3,
      dors: Vec3,
      radLat: number,
      radThick: number,
    ): SculptPt3[] => {
      const d = vNorm(dir);
      const lat = vNorm(vCross(dors, d));
      const dn = vNorm(vCross(d, lat));
      const mk = (dnC: number, latC: number) =>
        sp(
          center[0] + dn[0] * dnC * radThick + lat[0] * latC * radLat,
          center[1] + dn[1] * dnC * radThick + lat[1] * latC * radLat,
          center[2] + dn[2] * dnC * radThick + lat[2] * latC * radLat,
        );
      return [
        mk(1.0, 0.0),
        mk(0.55, 0.86),
        mk(-0.55, 0.86),
        mk(-1.0, 0.0),
        mk(-0.55, -0.86),
        mk(0.55, -0.86),
      ];
    };

    const buildFingerTube = (
      baseHex6: SculptPt3[],
      pts: [Vec3, Vec3, Vec3, Vec3],
      radBaseLat: number,
      radBaseThick: number,
      dorsRef: Vec3,
    ) => {
      const fDir = vNorm(vSub(pts[3], pts[0]));
      const baseC: Vec3 = [
        (baseHex6[0].p[0] + baseHex6[3].p[0]) * 0.5,
        (baseHex6[0].p[1] + baseHex6[3].p[1]) * 0.5,
        (baseHex6[0].p[2] + baseHex6[3].p[2]) * 0.5,
      ];
      const baseRefVec = vSub(baseHex6[1].p, baseC);
      const matchWinding = (hx: SculptPt3[], c: Vec3) => {
        if (vDot(vSub(hx[1].p, c), baseRefVec) < 0) {
          hx.splice(1, 5, ...hx.slice(1).reverse());
        }
        return hx;
      };
      const h1 = matchWinding(makeDigitHex6(pts[1], fDir, dorsRef, radBaseLat * 0.90, radBaseThick * 0.90), pts[1]);
      const h2 = matchWinding(makeDigitHex6(pts[2], fDir, dorsRef, radBaseLat * 0.78, radBaseThick * 0.78), pts[2]);
      const p3c = vLerp(pts[2], pts[3], 0.80);
      const h3 = matchWinding(
        makeDigitHex6(p3c, fDir, dorsRef, radBaseLat * 0.62, radBaseThick * 0.56),
        p3c,
      );
      const tipPt = sp(pts[3][0], pts[3][1], pts[3][2]);

      const rings: Array<{ ring: SculptPt3[]; c: Vec3 }> = [
        { ring: baseHex6, c: pts[0] },
        { ring: h1, c: pts[1] },
        { ring: h2, c: pts[2] },
        { ring: h3, c: vLerp(pts[2], pts[3], 0.80) },
      ];
      for (let r = 0; r < rings.length - 1; r++) {
        cage.paintClosedContourBand(rings[r].ring, rings[r + 1].ring, rings[r].c, rings[r + 1].c, 3);
      }
      for (let k = 0; k < 6; k++) {
        const kn = (k + 1) % 6;
        cage.paintTri(h3[k], h3[kn], tipPt, 3, fDir);
      }
    };

    // Thumb bifurcation (watertight 2-manifold)
    const thDir = vNorm(vSub(handF.thumb[3], handF.thumb[0]));
    const thDors = vNorm(vAdd(vScale(pNorm, 0.72), vScale(latDir, 0.69)));
    const thBaseCenter = vLerp(cPalmMid, handF.thumb[0], 0.78);
    const thBaseHex = makeDigitHex6(thBaseCenter, thDir, thDors, 12.2, 11.4);
    const thLatAxis = vNorm(vCross(thDors, thDir));
    if (vDot(thLatAxis, palmAxis) < 0) {
      thBaseHex.splice(1, 5, ...thBaseHex.slice(1).reverse());
    }

    const cThumbPort = vLerp(cPalmMid, thBaseCenter, 0.5);
    const outTh = (a: Vec3, b: Vec3, c: Vec3): Vec3 =>
      vSub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], cThumbPort);
    cage.paintFacet(palmMid12[0], palmMid12[1], thBaseHex[5], thBaseHex[0], 3, outTh(palmMid12[0].p, palmMid12[1].p, thBaseHex[0].p));
    cage.paintFacet(palmMid12[1], palmMid12[2], thBaseHex[4], thBaseHex[5], 3, outTh(palmMid12[1].p, palmMid12[2].p, thBaseHex[5].p));
    cage.paintFacet(palmMid12[2], palmMid12[3], thBaseHex[3], thBaseHex[4], 3, outTh(palmMid12[2].p, palmMid12[3].p, thBaseHex[4].p));
    cage.paintTri(palmMid12[3], palmMid12[4], thBaseHex[3], 3, outTh(palmMid12[3].p, palmMid12[4].p, thBaseHex[3].p));

    buildFingerTube(thBaseHex, handF.thumb, 11.0, 10.2, thDors);

    // 4 Distal Fingers
    const fSpecs: Array<{
      pts: [Vec3, Vec3, Vec3, Vec3];
      latR: number;
      thR: number;
    }> = [
      { pts: handF.index, latR: 7.4, thR: 8.2 },
      { pts: handF.middle, latR: 7.7, thR: 8.5 },
      { pts: handF.ring, latR: 7.3, thR: 8.1 },
      { pts: handF.pinky, latR: 6.5, thR: 7.2 },
    ];

    const fingerBaseHexes: SculptPt3[][] = fSpecs.map((fs) => {
      const fDir = vNorm(vSub(fs.pts[3], fs.pts[0]));
      const hx = makeDigitHex6(fs.pts[0], fDir, pNorm, fs.latR, fs.thR);
      if (vDot(vSub(hx[1].p, fs.pts[0]), latDir) > 0) {
        hx.splice(1, 5, ...hx.slice(1).reverse());
      }
      return hx;
    });

    const w01Dors = thBaseHex[1];
    const w01Web = thBaseHex[2];
    const w01Palm = thBaseHex[3];

    const alignWebPair = (a: SculptPt3, b: SculptPt3, tBias: number): [SculptPt3, SculptPt3] => {
      const mid = vLerp(a.p, b.p, 0.5);
      const halfSpan = vScale(vSub(b.p, a.p), 0.5);
      const axComp = vDot(halfSpan, palmAxis);
      const latOnly = vSub(halfSpan, vScale(palmAxis, axComp));
      const c = vAdd(mid, vScale(palmAxis, -tBias));
      return [
        sp(c[0] - latOnly[0], c[1] - latOnly[1], c[2] - latOnly[2]),
        sp(c[0] + latOnly[0], c[1] + latOnly[1], c[2] + latOnly[2]),
      ];
    };

    const webSaddles: Array<{ dors: SculptPt3; palm: SculptPt3 }> = [];
    for (let i = 0; i < 3; i++) {
      const [hA1, hB5] = alignWebPair(fingerBaseHexes[i][1], fingerBaseHexes[i + 1][5], 1.5);
      const [hA2, hB4] = alignWebPair(fingerBaseHexes[i][2], fingerBaseHexes[i + 1][4], 1.5);
      fingerBaseHexes[i][1] = hA1;
      fingerBaseHexes[i + 1][5] = hB5;
      fingerBaseHexes[i][2] = hA2;
      fingerBaseHexes[i + 1][4] = hB4;
      const dMid = vAdd(vLerp(hA1.p, hB5.p, 0.5), vAdd(vScale(palmAxis, -4.5), vScale(pNorm, 1.5)));
      const pMid = vAdd(vLerp(hA2.p, hB4.p, 0.5), vAdd(vScale(palmAxis, -4.5), vScale(pNorm, -1.5)));
      webSaddles.push({
        dors: sp(dMid[0], dMid[1], dMid[2]),
        palm: sp(pMid[0], pMid[1], pMid[2]),
      });
    }

    const pkLatP = vAdd(vLerp(fingerBaseHexes[3][1].p, fingerBaseHexes[3][2].p, 0.5), vScale(palmAxis, -5.0));
    const pkEdge = sp(pkLatP[0], pkLatP[1], pkLatP[2]);

    const cPalmDist = vLerp(cPalmMid, pPalm, 0.85);

    const distalPalmArc9: SculptPt3[] = [
      w01Palm,
      fingerBaseHexes[0][3],
      webSaddles[0].palm,
      fingerBaseHexes[1][3],
      webSaddles[1].palm,
      fingerBaseHexes[2][3],
      webSaddles[2].palm,
      fingerBaseHexes[3][3],
      pkEdge,
    ];
    const distalDorsArc9: SculptPt3[] = [
      pkEdge,
      fingerBaseHexes[3][0],
      webSaddles[2].dors,
      fingerBaseHexes[2][0],
      webSaddles[1].dors,
      fingerBaseHexes[1][0],
      webSaddles[0].dors,
      fingerBaseHexes[0][0],
      w01Dors,
    ];

    const midPalmArc9: SculptPt3[] = [...palmMid12.slice(4, 12), palmMid12[0]];
    const palmIn = vScale(pNorm, -1);
    const palmUlnar = vScale(latDir, -1);
    cage.paintOpenChainBand(midPalmArc9.slice(0, 5), distalPalmArc9.slice(0, 5), cPalmMid, cPalmDist, 3);
    cage.paintTri(midPalmArc9[4], distalPalmArc9[5], distalPalmArc9[4], 3, palmIn);
    cage.paintTri(midPalmArc9[4], distalPalmArc9[6], distalPalmArc9[5], 3, palmIn);
    cage.paintTri(midPalmArc9[4], distalPalmArc9[7], distalPalmArc9[6], 3, palmIn);
    cage.paintTri(midPalmArc9[4], distalPalmArc9[8], distalPalmArc9[7], 3, vNorm(vAdd(palmIn, palmUlnar)));

    cage.paintTri(midPalmArc9[4], midPalmArc9[5], distalDorsArc9[0], 3, palmUlnar);
    cage.paintTri(midPalmArc9[5], distalDorsArc9[1], distalDorsArc9[0], 3, vNorm(vAdd(pNorm, palmUlnar)));
    cage.paintTri(midPalmArc9[5], distalDorsArc9[2], distalDorsArc9[1], 3, pNorm);
    cage.paintTri(midPalmArc9[5], midPalmArc9[6], distalDorsArc9[2], 3, pNorm);
    cage.paintTri(midPalmArc9[6], distalDorsArc9[3], distalDorsArc9[2], 3, pNorm);
    cage.paintTri(midPalmArc9[6], distalDorsArc9[4], distalDorsArc9[3], 3, pNorm);
    cage.paintTri(midPalmArc9[6], midPalmArc9[7], distalDorsArc9[4], 3, pNorm);
    cage.paintTri(midPalmArc9[7], distalDorsArc9[5], distalDorsArc9[4], 3, pNorm);
    cage.paintTri(midPalmArc9[7], distalDorsArc9[6], distalDorsArc9[5], 3, pNorm);
    cage.paintTri(midPalmArc9[7], midPalmArc9[8], distalDorsArc9[6], 3, pNorm);
    cage.paintTri(midPalmArc9[8], distalDorsArc9[7], distalDorsArc9[6], 3, pNorm);
    cage.paintTri(midPalmArc9[8], distalDorsArc9[8], distalDorsArc9[7], 3, pNorm);
    cage.paintTri(midPalmArc9[8], thBaseHex[0], distalDorsArc9[8], 3, vNorm(vAdd(pNorm, latDir)));

    const idxH = fingerBaseHexes[0];
    cage.paintTri(w01Dors, idxH[0], idxH[5], 3, pNorm);
    cage.paintTri(w01Dors, idxH[5], w01Web, 3, latDir);
    cage.paintTri(w01Web, idxH[5], idxH[4], 3, latDir);
    cage.paintTri(w01Web, idxH[4], w01Palm, 3, latDir);
    cage.paintTri(w01Palm, idxH[4], idxH[3], 3, vScale(pNorm, -1));

    const pkH = fingerBaseHexes[3];
    cage.paintTri(pkEdge, pkH[0], pkH[1], 3, pNorm);
    cage.paintTri(pkEdge, pkH[1], pkH[2], 3, vScale(latDir, -1));
    cage.paintTri(pkEdge, pkH[2], pkH[3], 3, vScale(pNorm, -1));

    for (let i = 0; i < 3; i++) {
      const hA = fingerBaseHexes[i];
      const hB = fingerBaseHexes[i + 1];
      const wb = webSaddles[i];
      cage.paintTri(wb.dors, hA[0], hA[1], 3, pNorm);
      cage.paintTri(wb.dors, hA[1], hB[5], 3, pNorm);
      cage.paintTri(wb.dors, hB[5], hB[0], 3, pNorm);
      cage.paintFacet(hA[1], hB[5], hB[4], hA[2], 3, palmAxis);
      cage.paintTri(wb.palm, hA[2], hA[3], 3, vScale(pNorm, -1));
      cage.paintTri(wb.palm, hB[4], hA[2], 3, vScale(pNorm, -1));
      cage.paintTri(wb.palm, hB[3], hB[4], 3, vScale(pNorm, -1));
    }

    for (let i = 0; i < 4; i++) {
      buildFingerTube(fingerBaseHexes[i], fSpecs[i].pts, fSpecs[i].latR, fSpecs[i].thR, pNorm);
    }

    // 6. WATER-TIGHT GROUNDED MALE BARE FOOT + 5 INDIVIDUAL TOES (CONVEX ROUNDED HEEL BEVEL)
    const ankleLoop8 = legRings[legRings.length - 1];
    const footMidX = DANTE_VERTICAL_METRICS.footMidX;

    const heelLoop10: SculptPt3[] = [
      sp(s * (footMidX - 18), 54, 48),
      sp(s * (footMidX - 38), 36, 18),
      sp(s * (footMidX - 42), 24, -28),
      sp(s * (footMidX - 33), 24, -68),
      sp(s * (footMidX - 14), 26, -86),
      sp(s * (footMidX + 14), 26, -86),
      sp(s * (footMidX + 33), 24, -68),
      sp(s * (footMidX + 42), 24, -28),
      sp(s * (footMidX + 38), 36, 18),
      sp(s * (footMidX + 18), 54, 48),
    ];

    const cFootHeel: Vec3 = [s * footMidX, 46, -24];
    const outF = (a: Vec3, b: Vec3, c: Vec3): Vec3 =>
      vSub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], cFootHeel);

    cage.paintTri(ankleLoop8[0], heelLoop10[9], heelLoop10[0], 5, outF(ankleLoop8[0].p, heelLoop10[9].p, heelLoop10[0].p));
    cage.paintFacet(ankleLoop8[0], ankleLoop8[1], heelLoop10[1], heelLoop10[0], 5, outF(ankleLoop8[0].p, ankleLoop8[1].p, heelLoop10[0].p));
    cage.paintFacet(ankleLoop8[1], ankleLoop8[2], heelLoop10[2], heelLoop10[1], 5, outF(ankleLoop8[1].p, ankleLoop8[2].p, heelLoop10[1].p));
    cage.paintFacet(ankleLoop8[2], ankleLoop8[3], heelLoop10[3], heelLoop10[2], 5, outF(ankleLoop8[2].p, ankleLoop8[3].p, heelLoop10[2].p));
    cage.paintFacet(ankleLoop8[3], ankleLoop8[4], heelLoop10[4], heelLoop10[3], 5, outF(ankleLoop8[3].p, ankleLoop8[4].p, heelLoop10[3].p));
    cage.paintTri(ankleLoop8[4], heelLoop10[5], heelLoop10[4], 5, outF(ankleLoop8[4].p, heelLoop10[5].p, heelLoop10[4].p));
    cage.paintFacet(ankleLoop8[4], ankleLoop8[5], heelLoop10[6], heelLoop10[5], 5, outF(ankleLoop8[4].p, ankleLoop8[5].p, heelLoop10[5].p));
    cage.paintFacet(ankleLoop8[5], ankleLoop8[6], heelLoop10[7], heelLoop10[6], 5, outF(ankleLoop8[5].p, ankleLoop8[6].p, heelLoop10[6].p));
    cage.paintFacet(ankleLoop8[6], ankleLoop8[7], heelLoop10[8], heelLoop10[7], 5, outF(ankleLoop8[6].p, ankleLoop8[7].p, heelLoop10[7].p));
    cage.paintFacet(ankleLoop8[7], ankleLoop8[0], heelLoop10[9], heelLoop10[8], 5, outF(ankleLoop8[7].p, ankleLoop8[0].p, heelLoop10[8].p));

    const midFoot10: SculptPt3[] = [
      sp(s * (footMidX - 19), 34, 92),
      sp(s * (footMidX - 42), 20, 90),
      sp(s * (footMidX - 24), 3.0, 82),
      sp(s * (footMidX - 24), 4.0, 32),
      sp(s * (footMidX - 18), 3.0, -34),
      sp(s * (footMidX + 18), 3.0, -34),
      sp(s * (footMidX + 24), 3.0, 32),
      sp(s * (footMidX + 20), 3.0, 82),
      sp(s * (footMidX + 44), 20, 90),
      sp(s * (footMidX + 19), 34, 92),
    ];

    const heelGround10: SculptPt3[] = [
      sp(s * (footMidX - 36), 11, 16),
      sp(s * (footMidX - 37), 8, -26),
      sp(s * (footMidX - 28), 7, -62),
      sp(s * (footMidX - 12), 7, -78),
      sp(s * (footMidX + 12), 7, -78),
      sp(s * (footMidX + 28), 7, -62),
      sp(s * (footMidX + 37), 8, -26),
      sp(s * (footMidX + 36), 11, 16),
    ];
    const heelPadCenter = sp(s * footMidX, 3.0, -56);

    cage.paintFacet(heelLoop10[1], heelLoop10[2], heelGround10[1], heelGround10[0], 5, [-s, -0.45, 0]);
    cage.paintFacet(heelLoop10[2], heelLoop10[3], heelGround10[2], heelGround10[1], 5, [-s * 0.85, -0.45, -0.5]);
    cage.paintFacet(heelLoop10[3], heelLoop10[4], heelGround10[3], heelGround10[2], 5, [-s * 0.45, -0.45, -0.85]);
    cage.paintFacet(heelLoop10[4], heelLoop10[5], heelGround10[4], heelGround10[3], 5, [0, -0.45, -1]);
    cage.paintFacet(heelLoop10[5], heelLoop10[6], heelGround10[5], heelGround10[4], 5, [s * 0.45, -0.45, -0.85]);
    cage.paintFacet(heelLoop10[6], heelLoop10[7], heelGround10[6], heelGround10[5], 5, [s * 0.85, -0.45, -0.5]);
    cage.paintFacet(heelLoop10[7], heelLoop10[8], heelGround10[7], heelGround10[6], 5, [s, -0.45, 0]);

    cage.paintTri(heelGround10[1], heelGround10[2], heelPadCenter, 5, [0, -1, 0]);
    cage.paintTri(heelGround10[2], heelGround10[3], heelPadCenter, 5, [0, -1, 0]);
    cage.paintTri(heelGround10[3], heelGround10[4], heelPadCenter, 5, [0, -1, 0]);
    cage.paintTri(heelGround10[4], heelGround10[5], heelPadCenter, 5, [0, -1, 0]);
    cage.paintTri(heelGround10[5], heelGround10[6], heelPadCenter, 5, [0, -1, 0]);
    cage.paintTri(heelGround10[1], heelPadCenter, midFoot10[4], 5, [0, -1, 0]);
    cage.paintTri(heelPadCenter, midFoot10[5], midFoot10[4], 5, [0, -1, 0]);
    cage.paintTri(heelGround10[6], midFoot10[5], heelPadCenter, 5, [0, -1, 0]);

    cage.paintFacet(heelLoop10[9], heelLoop10[0], midFoot10[0], midFoot10[9], 5, [0, 1, 0.35]);
    cage.paintFacet(heelLoop10[0], heelLoop10[1], midFoot10[1], midFoot10[0], 5, [-s * 0.7, 0.75, 0.3]);
    cage.paintFacet(heelLoop10[8], heelLoop10[9], midFoot10[9], midFoot10[8], 5, [s * 0.7, 0.75, 0.3]);
    cage.paintTri(heelLoop10[1], heelGround10[0], midFoot10[1], 5, [-s, 0.05, 0.2]);
    cage.paintTri(heelGround10[0], midFoot10[3], midFoot10[1], 5, [-s, -0.15, 0.2]);
    cage.paintTri(midFoot10[1], midFoot10[3], midFoot10[2], 5, [-s, -0.35, 0.2]);
    cage.paintTri(heelLoop10[8], midFoot10[8], heelGround10[7], 5, [s, 0.05, 0.2]);
    cage.paintTri(heelGround10[7], midFoot10[8], midFoot10[6], 5, [s, -0.15, 0.2]);
    cage.paintTri(midFoot10[8], midFoot10[7], midFoot10[6], 5, [s, -0.35, 0.2]);

    cage.paintFacet(heelGround10[0], heelGround10[1], midFoot10[4], midFoot10[3], 5, [0, -1, 0]);
    cage.paintFacet(heelGround10[6], heelGround10[7], midFoot10[6], midFoot10[5], 5, [0, -1, 0]);
    cage.paintFacet(midFoot10[3], midFoot10[4], midFoot10[5], midFoot10[6], 5, [0, -1, 0]);
    cage.paintFacet(midFoot10[2], midFoot10[3], midFoot10[6], midFoot10[7], 5, [0, -1, 0]);

    const toeSpecs: Array<{ xOff: number; zBase: number; len: number; rX: number; rY: number }> = [
      { xOff: -28.0, zBase: 112.0, len: 39.0, rX: 11.4, rY: 9.8 },
      { xOff: -9.0, zBase: 115.0, len: 36.5, rX: 7.4, rY: 7.6 },
      { xOff: 7.5, zBase: 113.0, len: 32.5, rX: 6.9, rY: 7.1 },
      { xOff: 22.5, zBase: 109.0, len: 27.5, rX: 6.4, rY: 6.6 },
      { xOff: 36.0, zBase: 103.5, len: 22.5, rX: 6.0, rY: 6.1 },
    ];

    const makeToeHex6 = (xOff: number, z: number, rX: number, rY: number): SculptPt3[] => {
      const cy = rY + 2.4;
      const mk = (dy: number, dx: number) =>
        sp(s * (footMidX + xOff + dx * rX), Math.max(2.2, cy + dy * rY), z);
      return [
        mk(1.0, 0.0),
        mk(0.45, 0.90),
        mk(-0.55, 0.85),
        mk(-1.0, 0.0),
        mk(-0.55, -0.85),
        mk(0.45, -0.90),
      ];
    };

    const toeBases: SculptPt3[][] = toeSpecs.map((ts) =>
      makeToeHex6(ts.xOff, ts.zBase, ts.rX, ts.rY),
    );

    const toeWebs: Array<{ dors: SculptPt3; sole: SculptPt3 }> = [];
    for (let i = 0; i < 4; i++) {
      const zAvg = 0.5 * (toeBases[i][1].p[2] + toeBases[i + 1][5].p[2]);
      toeBases[i][1].p[2] = zAvg;
      toeBases[i + 1][5].p[2] = zAvg;
      toeBases[i][2].p[2] = zAvg;
      toeBases[i + 1][4].p[2] = zAvg;
      const dMid = vLerp(toeBases[i][1].p, toeBases[i + 1][5].p, 0.5);
      const sMid = vLerp(toeBases[i][2].p, toeBases[i + 1][4].p, 0.5);
      toeWebs.push({
        dors: sp(dMid[0], dMid[1] + 2.0, dMid[2] - 4.0),
        sole: sp(sMid[0], 3.0, sMid[2] - 2.5),
      });
    }

    const bigToeMed = sp(s * (footMidX - 44), 10, 105);
    const pinkToeLat = sp(s * (footMidX + 45), 9, 98);

    const foreTopArc: SculptPt3[] = [
      bigToeMed,
      toeBases[0][0],
      toeWebs[0].dors,
      toeBases[1][0],
      toeWebs[1].dors,
      toeBases[2][0],
      toeWebs[2].dors,
      toeBases[3][0],
      toeWebs[3].dors,
      toeBases[4][0],
      pinkToeLat,
    ];
    const foreBotArc: SculptPt3[] = [
      bigToeMed,
      toeBases[0][3],
      toeWebs[0].sole,
      toeBases[1][3],
      toeWebs[1].sole,
      toeBases[2][3],
      toeWebs[2].sole,
      toeBases[3][3],
      toeWebs[3].sole,
      toeBases[4][3],
      pinkToeLat,
    ];

    cage.paintTri(midFoot10[1], foreTopArc[0], midFoot10[0], 5, [-s * 0.4, 0.85, 0.4]);
    cage.paintTri(midFoot10[0], foreTopArc[0], foreTopArc[1], 5, [-s * 0.2, 0.9, 0.4]);
    cage.paintTri(midFoot10[0], foreTopArc[1], foreTopArc[2], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[0], foreTopArc[2], foreTopArc[3], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[0], foreTopArc[3], foreTopArc[4], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[0], foreTopArc[4], foreTopArc[5], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[0], foreTopArc[5], midFoot10[9], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[9], foreTopArc[5], foreTopArc[6], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[9], foreTopArc[6], foreTopArc[7], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[9], foreTopArc[7], foreTopArc[8], 5, [0, 0.95, 0.3]);
    cage.paintTri(midFoot10[9], foreTopArc[8], foreTopArc[9], 5, [s * 0.2, 0.9, 0.4]);
    cage.paintTri(midFoot10[9], foreTopArc[9], foreTopArc[10], 5, [s * 0.4, 0.85, 0.4]);
    cage.paintTri(midFoot10[9], foreTopArc[10], midFoot10[8], 5, [s * 0.6, 0.7, 0.3]);

    cage.paintTri(midFoot10[1], midFoot10[2], foreBotArc[0], 5, [-s, -0.2, 0.3]);
    cage.paintTri(midFoot10[2], foreBotArc[1], foreBotArc[0], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[2], foreBotArc[2], foreBotArc[1], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[2], foreBotArc[3], foreBotArc[2], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[2], foreBotArc[4], foreBotArc[3], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[2], foreBotArc[5], foreBotArc[4], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[2], midFoot10[7], foreBotArc[5], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], foreBotArc[6], foreBotArc[5], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], foreBotArc[7], foreBotArc[6], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], foreBotArc[8], foreBotArc[7], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], foreBotArc[9], foreBotArc[8], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], foreBotArc[10], foreBotArc[9], 5, [0, -1, 0]);
    cage.paintTri(midFoot10[7], midFoot10[8], foreBotArc[10], 5, [s, -0.2, 0.3]);

    cage.paintTri(bigToeMed, toeBases[0][0], toeBases[0][5], 5, [-s * 0.5, 0.7, 0.5]);
    cage.paintTri(bigToeMed, toeBases[0][5], toeBases[0][4], 5, [-s, 0, 0.4]);
    cage.paintTri(bigToeMed, toeBases[0][4], toeBases[0][3], 5, [-s * 0.5, -0.8, 0.3]);

    cage.paintTri(pinkToeLat, toeBases[4][0], toeBases[4][1], 5, [s * 0.5, 0.7, 0.5]);
    cage.paintTri(pinkToeLat, toeBases[4][1], toeBases[4][2], 5, [s, 0, 0.4]);
    cage.paintTri(pinkToeLat, toeBases[4][2], toeBases[4][3], 5, [s * 0.5, -0.8, 0.3]);

    for (let i = 0; i < 4; i++) {
      const tA = toeBases[i];
      const tB = toeBases[i + 1];
      const wb = toeWebs[i];
      cage.paintTri(wb.dors, tA[0], tA[1], 5, [0, 1, 0.3]);
      cage.paintTri(wb.dors, tA[1], tB[5], 5, [0, 1, 0.3]);
      cage.paintTri(wb.dors, tB[5], tB[0], 5, [0, 1, 0.3]);
      cage.paintFacet(tA[1], tB[5], tB[4], tA[2], 5, [0, 0, 1]);
      cage.paintTri(wb.sole, tA[2], tA[3], 5, [0, -1, 0.2]);
      cage.paintTri(wb.sole, tB[4], tA[2], 5, [0, -1, 0.2]);
      cage.paintTri(wb.sole, tB[3], tB[4], 5, [0, -1, 0.2]);
    }

    for (let i = 0; i < 5; i++) {
      const ts = toeSpecs[i];
      const h0 = toeBases[i];
      const h1 = makeToeHex6(ts.xOff, ts.zBase + ts.len * 0.52, ts.rX * 0.88, ts.rY * 0.86);
      const h2 = makeToeHex6(ts.xOff, ts.zBase + ts.len * 0.86, ts.rX * 0.68, ts.rY * 0.64);
      const tip = sp(s * (footMidX + ts.xOff), Math.max(4.8, ts.rY * 0.70), ts.zBase + ts.len);
      const c0: Vec3 = [s * (footMidX + ts.xOff), ts.rY + 2, ts.zBase];
      const c1: Vec3 = [s * (footMidX + ts.xOff), ts.rY + 2, ts.zBase + ts.len * 0.52];
      const c2: Vec3 = [s * (footMidX + ts.xOff), ts.rY + 1.5, ts.zBase + ts.len * 0.86];

      const tRings: Array<{ ring: SculptPt3[]; c: Vec3 }> = [
        { ring: h0, c: c0 },
        { ring: h1, c: c1 },
        { ring: h2, c: c2 },
      ];
      for (let r = 0; r < tRings.length - 1; r++) {
        cage.paintClosedContourBand(tRings[r].ring, tRings[r + 1].ring, tRings[r].c, tRings[r + 1].c, 5);
      }
      for (let k = 0; k < 6; k++) {
        const kn = (k + 1) % 6;
        cage.paintTri(h2[k], h2[kn], tip, 5, [0, 0.1, 1]);
      }
    }
  }

  return remeshManifoldBodyAdaptive(
    cage.tris,
    (p, grp) => {
      if (grp === 3) return Math.abs(p[0]) > 540 ? 4.8 : 6.6;
      if (grp === 5) return p[2] > 60 ? 5.4 : 8.6;
      if (grp === 2) {
        if (Math.abs(p[0]) < 268 && p[1] > 1325) return 9.4;
        if (Math.hypot(Math.abs(p[0]) - M.elbowPt[0], p[1] - M.elbowPt[1]) < 62) return 10.2;
        return 13.0;
      }
      if (grp === 4) {
        if (p[1] > 815) return 13.0;
        if (Math.abs(p[1] - 515) < 62) return 11.5;
        return 15.5;
      }
      if (p[1] > 1340 && Math.abs(p[0]) > 102) return 9.5;
      return 15.5;
    },
    2,
    0.09,
    DANTE_NECK_WELD_Y_MM,
  );
}

export const _danteMathReady = [clamp, clamp01, lerp, smoothstep].length;
