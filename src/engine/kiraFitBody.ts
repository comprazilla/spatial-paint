import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  clamp,
  clamp01,
  createManifoldCageBuilder,
  hexLin,
  lerp,
  mixRgb,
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
  type FingerSpecMm,
  type RawSculptTri,
  type SculptPt3,
  type Vec3,
} from './morphoMannequinBody';

/**
 * KIRA FIT V3 — STAGE 1 & STAGE 2: ORIGINAL ATHLETIC FEMALE BODY (100% FROM ZERO)
 *
 * Designed as the new flagship standard for the same-universe Character Generator:
 *  1. Sleek feminine neck -> graceful low-slope trapezius (ZERO giant rugby hump!)
 *     -> smooth curved clavicle -> rounded fluid deltoid shoulder (ZERO square corners / step-down!).
 *  2. Toned athletic female torso, curved waist, smooth pelvis-to-thigh transition (G1 folds = 0),
 *     sculpted knees, calves, and ankle malleoli.
 *  3. Grounded BARE FEET (`Y = 0.00 mm`) with rounded heel pad, medial plantar arch, sloped instep,
 *     and 5 cleanly separated individual toes.
 *  4. INTEGRATED 3D U-CONTOUR RECESSED NAIL BEDS sculpted DIRECTLY inside the watertight manifold
 *     mesh on ALL 10 fingers AND ALL 10 toes: raised cuticle/lateral skin walls + recessed U-groove
 *     (`surfaceTag = 1`) + gently arched nail plate (`surfaceTag = 2`) — ZERO floating nails pasted on top!
 */

export const KIRA_PALETTE = {
  skinLit: '#fadbc1',
  skinBase: '#ecc0a1',
  skinWarm: '#d79b78',
  skinShade: '#b87a5b',
  skinBlush: '#e39084',
  nailBase: '#f6dad3',
  nailGroove: '#c8886c',
  inkDark: '#1b1212',
  inkBrow: '#2f1c16',
  inkCrease: '#834f3f',
  inkSoft: '#5e3529',
  caruncle: '#de837b',
  scleraLit: '#ffffff',
  scleraShade: '#eae7ee',
  pupil: '#0c1814',
  pupilRim: '#123d30',
  irisTopDark: '#154e3c',
  irisMid: '#2f8d6a',
  irisBright: '#61c492',
  irisGlow: '#bdf3d2',
  catchlight: '#ffffff',
  catchlightWarm: '#fff8e2',
  lipUpper: '#c76e66',
  lipLower: '#df9188',
  lipSeam: '#773630',
  oralDark: '#44141d',
  oralMid: '#782534',
  tongue: '#d46674',
  teethLit: '#fcf9f5',
} as const;

export const KIRA_NECK_WELD_Y_MM = 1412.0;
const KIRA_NECK_ZC = -12.0;
const KIRA_NECK_HW = 39.0;
const KIRA_NECK_HF = 38.5;
const KIRA_NECK_HB = 42.0;

export const KIRA_VERTICAL_METRICS = {
  totalHeightMm: 1690.0,
  neckWeldYMm: KIRA_NECK_WELD_Y_MM,
  armpitYMm: 1266.0,
  crotchYMm: 832.0,
  eyeCenterMm: [39.6, 1536.0] as readonly [number, number],
  shoulderPt: [152.0, 1316.0] as readonly [number, number],
  elbowPt: [294.0, 1126.0] as readonly [number, number],
  wristPt: [406.0, 984.0] as readonly [number, number],
  palmCenter: [446.0, 934.0] as readonly [number, number],
  footMidX: 80.0,
} as const;

// Sleek athletic female torso half-widths (notice slim neck down to Y=1388 -> graceful low-slope trapezius!)
const KIRA_TORSO_HALF_W: ReadonlyArray<readonly [number, number]> = [
  [840, 166.0],
  [868, 167.0],
  [896, 165.5],
  [930, 159.0],
  [966, 150.0],
  [1002, 138.0],
  [1044, 116.0],
  [1078, 99.0],
  [1112, 101.5],
  [1146, 108.0],
  [1184, 114.5],
  [1232, 121.0],
  [1268, 126.5],
  [1316, 138.0],
  [1344, 122.0],
  [1368, 68.0],
  [1388, 41.0],
  [1412, KIRA_NECK_HW],
];

const KIRA_LEG_SPAN: ReadonlyArray<readonly [number, number, number]> = [
  [10, 38.0, 122.0],
  [40, 38.5, 124.0],
  [70, 41.0, 114.0],
  [100, 42.5, 103.5],
  [130, 44.0, 101.0],
  [165, 45.5, 101.5],
  [200, 46.5, 106.5],
  [240, 44.0, 113.5],
  [280, 39.0, 120.5],
  [330, 34.5, 129.0],
  [375, 31.5, 131.5],
  [425, 31.5, 127.0],
  [472, 28.5, 121.0],
  [520, 23.0, 120.5],
  [575, 20.5, 126.5],
  [640, 17.0, 138.0],
  [700, 13.0, 149.0],
  [760, 9.0, 159.0],
  [810, 8.5, 165.0],
  [840, 10.5, 166.5],
];

const KIRA_SIDE_PROFILE_90: ReadonlyArray<readonly [number, number, number]> = [
  [0, 134.0, -76.0],
  [20, 134.0, -78.0],
  [42, 110.0, -80.0],
  [64, 62.0, -77.0],
  [84, 36.0, -73.0],
  [115, 9.0, -71.0],
  [150, 2.0, -70.0],
  [195, 1.0, -74.0],
  [245, 5.0, -83.0],
  [300, 11.0, -93.0],
  [345, 14.5, -96.5],
  [390, 19.0, -91.0],
  [440, 28.0, -79.0],
  [475, 44.0, -68.0],
  [525, 48.0, -64.0],
  [580, 58.0, -67.5],
  [645, 70.0, -75.0],
  [715, 81.0, -83.0],
  [785, 86.0, -94.0],
  [840, 86.5, -114.0],
  [870, 90.0, -124.0],
  [900, 97.0, -126.5],
  [934, 103.5, -117.0],
  [975, 109.0, -99.0],
  [1015, 112.0, -81.0],
  [1078, 104.0, -68.0],
  [1146, 106.0, -76.0],
  [1184, 107.0, -84.0],
  [1232, 128.0, -92.0],
  [1268, 112.0, -95.0],
  [1316, 92.0, -90.0],
  [1344, 72.0, -78.0],
  [1368, 45.0, -64.0],
  [1388, 28.0, -56.0],
  [1412, KIRA_NECK_ZC + KIRA_NECK_HF, KIRA_NECK_ZC - KIRA_NECK_HB],
];

function sampleLinear1D(table: ReadonlyArray<readonly [number, number]>, y: number): number {
  if (y <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (y >= last[0]) return last[1];
  for (let i = 0; i < table.length - 1; i++) {
    const [y0, v0] = table[i];
    const [y1, v1] = table[i + 1];
    if (y >= y0 && y <= y1) {
      return lerp(v0, v1, (y - y0) / (y1 - y0 || 1));
    }
  }
  return last[1];
}

function sampleLinear2D(
  table: ReadonlyArray<readonly [number, number, number]>,
  y: number,
): [number, number] {
  if (y <= table[0][0]) return [table[0][1], table[0][2]];
  const last = table[table.length - 1];
  if (y >= last[0]) return [last[1], last[2]];
  for (let i = 0; i < table.length - 1; i++) {
    const [y0, a0, b0] = table[i];
    const [y1, a1, b1] = table[i + 1];
    if (y >= y0 && y <= y1) {
      const t = (y - y0) / (y1 - y0 || 1);
      return [lerp(a0, a1, t), lerp(b0, b1, t)];
    }
  }
  return [last[1], last[2]];
}

export function sampleKiraTorsoHalfW(yMm: number): number {
  return sampleLinear1D(KIRA_TORSO_HALF_W, yMm);
}

export function sampleKiraLegSpan(yMm: number): { xIn: number; xOut: number } {
  const [xIn, xOut] = sampleLinear2D(KIRA_LEG_SPAN, yMm);
  return { xIn, xOut };
}

export function sampleKiraSideProfile90(yMm: number): {
  zFront: number;
  zBack: number;
  zCenter: number;
} {
  const [zFront, zBack] = sampleLinear2D(KIRA_SIDE_PROFILE_90, yMm);
  return { zFront, zBack, zCenter: (zFront + zBack) * 0.5 };
}

/** Exact 14-edge slender neck weld collar shared 1:1 between Kira's body and head. */
export function getKiraNeckCollarCoords8(sgn: -1 | 1): Vec3[] {
  const y = KIRA_NECK_WELD_Y_MM;
  const hw = KIRA_NECK_HW;
  const hF = KIRA_NECK_HF;
  const hB = KIRA_NECK_HB;
  const zc = KIRA_NECK_ZC;
  return [
    [0, y, zc + hF],
    [sgn * hw * 0.44, y, zc + hF * 0.91],
    [sgn * hw * 0.80, y, zc + hF * 0.62],
    [sgn * hw * 0.99, y, zc + hF * 0.22],
    [sgn * hw * 0.99, y, zc - hB * 0.22],
    [sgn * hw * 0.80, y, zc - hB * 0.66],
    [sgn * hw * 0.44, y, zc - hB * 0.93],
    [0, y, zc - hB],
  ];
}

export function evalKiraNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const dz = zMm - KIRA_NECK_ZC;
  const hz = dz >= 0 ? KIRA_NECK_HF : KIRA_NECK_HB;
  const nx = xMm / (KIRA_NECK_HW * KIRA_NECK_HW);
  const nz = dz / (hz * hz);
  return vNorm([nx, 0, nz]);
}

export function buildKiraHandFingerSpecsMm(sgn: -1 | 1): FingerSpecMm[] {
  const wrX = KIRA_VERTICAL_METRICS.wristPt[0];
  const wrY = KIRA_VERTICAL_METRICS.wristPt[1];
  const pX = KIRA_VERTICAL_METRICS.palmCenter[0];
  const pY = KIRA_VERTICAL_METRICS.palmCenter[1];
  // Natural anatomical A-pose hand frame (matching 1650v neutral-pronated human posture):
  //   - u (handFwd): down-outward along forearm axis
  //   - p (palmIn):  PALM FACES INWARD toward the thigh/body (dorsal & nails face outward-up!)
  //   - r (handLat): RADIAL / THUMB SIDE POINTS FORWARD (+Z), PINKY SIDE POINTS BACKWARD (-Z)!
  const uVec = vNorm([sgn * (pX - wrX), pY - wrY, 5.5]);
  const rawPalmIn: Vec3 = [-sgn * 0.80, -0.60, 0.04];
  const pVec = vNorm(vSub(rawPalmIn, vScale(uVec, vDot(rawPalmIn, uVec))));
  const rVec = vScale(vNorm(vCross(pVec, uVec)), sgn); // +Z forward on BOTH left and right hands!

  const wrBase: Vec3 = [sgn * wrX, wrY, 4.0];
  const handPt = (along: number, rad: number, palmOff: number): Vec3 => [
    wrBase[0] + uVec[0] * along + rVec[0] * rad + pVec[0] * palmOff,
    wrBase[1] + uVec[1] * along + rVec[1] * rad + pVec[1] * palmOff,
    wrBase[2] + uVec[2] * along + rVec[2] * rad + pVec[2] * palmOff,
  ];

  // Builds a naturally relaxed articulated finger with progressive palmar flexion (MCP -> PIP -> DIP -> TIP!)
  const makeCurvedFinger = (
    name: FingerSpecMm['name'],
    mcpA: number,
    mcpR: number,
    mcpP: number,
    baseDirA: number,
    baseDirR: number,
    baseDirP: number,
    l1: number,
    l2: number,
    l3: number,
    curlPipRad: number,
    curlDipRad: number,
    halfW: number,
  ): FingerSpecMm => {
    const dl = Math.hypot(baseDirA, baseDirR, baseDirP) || 1;
    let dA = baseDirA / dl;
    let dR = baseDirR / dl;
    let dP = baseDirP / dl;

    const mcp = handPt(mcpA, mcpR, mcpP);

    // Rotate direction progressively into inward palmar flexion around the radial axis
    const flexDir = (a: number, r: number, p: number, ang: number): [number, number, number] => {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      return [a * ca - p * sa, r, a * sa + p * ca];
    };

    const pipA = mcpA + dA * l1;
    const pipR = mcpR + dR * l1;
    const pipP = mcpP + dP * l1;
    const pip = handPt(pipA, pipR, pipP);

    [dA, dR, dP] = flexDir(dA, dR, dP, curlPipRad);
    const dipA = pipA + dA * l2;
    const dipR = pipR + dR * l2;
    const dipP = pipP + dP * l2;
    const dip = handPt(dipA, dipR, dipP);

    [dA, dR, dP] = flexDir(dA, dR, dP, curlDipRad);
    const tipA = dipA + dA * l3;
    const tipR = dipR + dR * l3;
    const tipP = dipP + dP * l3;
    const tip = handPt(tipA, tipR, tipP);

    return { name, mcp, pip, dip, tip, halfW };
  };

  // True sculpted female hand proportions matching 1650v silhouette:
  // graceful trapezoidal palm (65..74 mm), smooth fleshy thumb angled naturally forward (~22° splay),
  // curved knuckle arch into pinky, and snug relaxed fingers with clean +0.8 mm positive webs (ZERO overlap folds!)
  return [
    makeCurvedFinger('thumb', 46, 26.8, 10.6, 0.87, 0.35, 0.34, 20, 15, 14, 0.14, 0.16, 8.0),
    makeCurvedFinger('index', 72, 21.6, 1.8, 0.985, 0.010, 0.14, 26, 18, 15, 0.14, 0.12, 6.9),
    makeCurvedFinger('middle', 74, 6.8, 0.6, 0.985, 0.000, 0.16, 29, 20, 17, 0.17, 0.14, 7.1),
    makeCurvedFinger('ring', 70, -8.0, 1.6, 0.985, -0.008, 0.19, 26, 18, 15, 0.21, 0.17, 6.7),
    makeCurvedFinger('pinky', 65, -21.6, 3.6, 0.980, -0.016, 0.22, 19, 14, 12, 0.26, 0.20, 5.8),
  ];
}

export function buildKiraBoneLayout(): ProceduralV2BoneLayout {
  const M = KIRA_VERTICAL_METRICS;
  const mm3 = (x: number, y: number, z: number): [number, number, number] => [
    x / 1000,
    y / 1000,
    z / 1000,
  ];
  const pelvisZ = sampleKiraSideProfile90(896).zCenter;
  const spineZ = sampleKiraSideProfile90(1078).zCenter;
  const chestZ = sampleKiraSideProfile90(1250).zCenter;
  const kneeSpan = sampleKiraLegSpan(472);
  const kneeMidX = (kneeSpan.xIn + kneeSpan.xOut) * 0.5;
  const kneeZ = sampleKiraSideProfile90(472).zCenter;
  const ankleSpan = sampleKiraLegSpan(84);
  const ankleMidX = (ankleSpan.xIn + ankleSpan.xOut) * 0.5;
  const ankleZ = sampleKiraSideProfile90(84).zCenter;

  const toRigFingers = (sgn: -1 | 1) =>
    buildKiraHandFingerSpecsMm(sgn).map((f) => ({
      name: f.name,
      mcp: mm3(f.mcp[0], f.mcp[1], f.mcp[2]),
      pip: mm3(f.pip[0], f.pip[1], f.pip[2]),
      dip: mm3(f.dip[0], f.dip[1], f.dip[2]),
      tip: mm3(f.tip[0], f.tip[1], f.tip[2]),
    }));

  const eyeX = M.eyeCenterMm[0];
  const eyeY = M.eyeCenterMm[1];
  const eyeZ = 82.0;

  return {
    hips: mm3(0, 896, pelvisZ),
    pelvisCenter: mm3(0, 872, pelvisZ),
    spine: mm3(0, 1044, spineZ),
    spine1: mm3(0, 1146, spineZ),
    chest: mm3(0, 1252, chestZ * 0.55),
    neck: mm3(0, KIRA_NECK_WELD_Y_MM + 12, KIRA_NECK_ZC),
    head: mm3(0, 1468, 4.0),
    jaw: mm3(0, 1478, 42.0),
    eyeL: mm3(-eyeX, eyeY, eyeZ),
    eyeR: mm3(eyeX, eyeY, eyeZ),
    eyelidUpL: mm3(-eyeX, eyeY + 11, eyeZ + 11),
    eyelidUpR: mm3(eyeX, eyeY + 11, eyeZ + 11),
    eyelidLoL: mm3(-eyeX, eyeY - 10, eyeZ + 9),
    eyelidLoR: mm3(eyeX, eyeY - 10, eyeZ + 9),
    upperLip: mm3(0, 1485, 104),
    lowerLip: mm3(0, 1479, 103),
    mouthCornerL: mm3(-16.5, 1482, 96),
    mouthCornerR: mm3(16.5, 1482, 96),
    crown: mm3(0, 1690, -2),
    hairBackMid: mm3(0, 1550, -90),
    hairBackTip: mm3(0, 1438, -82),
    clavicleL: mm3(-52, 1344, -6),
    clavicleR: mm3(52, 1344, -6),
    shoulderL: mm3(-M.shoulderPt[0], M.shoulderPt[1], -9),
    shoulderR: mm3(M.shoulderPt[0], M.shoulderPt[1], -9),
    elbowL: mm3(-M.elbowPt[0], M.elbowPt[1], -12),
    elbowR: mm3(M.elbowPt[0], M.elbowPt[1], -12),
    wristL: mm3(-M.wristPt[0], M.wristPt[1], 4),
    wristR: mm3(M.wristPt[0], M.wristPt[1], 4),
    fingersL: toRigFingers(-1),
    fingersR: toRigFingers(1),
    thighL: mm3(-83, 842, pelvisZ),
    thighR: mm3(83, 842, pelvisZ),
    shinL: mm3(-kneeMidX, 472, kneeZ),
    shinR: mm3(kneeMidX, 472, kneeZ),
    footL: mm3(-ankleMidX, 88, ankleZ),
    footR: mm3(ankleMidX, 88, ankleZ),
    heelL: mm3(-ankleMidX, 16, -65),
    heelR: mm3(ankleMidX, 16, -65),
    toeBaseL: mm3(-ankleMidX, 14, 96),
    toeBaseR: mm3(ankleMidX, 14, 96),
  };
}

// ============================================================================
// ANATOMICAL CROSS-SECTIONS & INTEGRATED U-CONTOUR RECESSED NAIL-BED BUILDER
// ============================================================================
interface HalfTorsoSection8 {
  y: number;
  zCenter: number;
  pts: [SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3, SculptPt3];
}

function makeKiraHalfTorsoSection8(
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
  const halfW = opts?.halfWOverride ?? sampleKiraTorsoHalfW(yMm);
  const side = sampleKiraSideProfile90(yMm);
  const pin = Boolean(opts?.pin);

  const sternDip = opts?.sternumValleyDipMm ?? 0;
  const bustAdd = opts?.bustApexAddMm ?? 0;
  const navelDip = opts?.navelDipMm ?? 0;
  const gluteAdd = opts?.glutePeakAddMm ?? 0;
  const gluteCleft = opts?.gluteCleftMm ?? 0;
  const spineGroove = opts?.spineGrooveMm ?? 3.0;
  const wallR = opts?.flankWallRatio ?? 0.34;

  const zFBase = side.zFront - sternDip;
  const zBBase = side.zBack + gluteAdd * 0.28;
  const zC = (zFBase + zBBase) * 0.5;
  const latZC = opts?.lateralZCenter ?? zC;
  const hF = Math.max(22, zFBase - zC);
  const hB = Math.max(22, zC - zBBase);

  const p0 = sp(0, yMm, zFBase - navelDip, pin);
  const p1 = sp(sgn * halfW * 0.42, yMm, zFBase + bustAdd, pin);
  const p2 = sp(sgn * halfW * 0.78, yMm, lerp(latZC, zFBase + bustAdd * 0.42, 0.76), pin);
  const p3 = sp(sgn * halfW * 1.00, yMm, latZC + hF * wallR, pin);
  const p4 = sp(sgn * halfW * 0.99, yMm, latZC - hB * (wallR + 0.02), pin);
  const p5 = sp(sgn * halfW * 0.76, yMm, lerp(latZC, side.zBack, 0.78) - gluteAdd * 0.24, pin);
  const p6 = sp(sgn * halfW * 0.40, yMm, side.zBack - gluteAdd * 0.42, pin);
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

/**
 * Builds the distal phalanx of a finger OR toe with a TRUE MESH-INTEGRATED U-CONTOUR RECESSED NAIL BED!
 *
 * Topology (100% 2-manifold watertight, ZERO floating nails pasted on top):
 *   6-pt shaft loop (`shaftHex6`)
 *     -> 12-pt proximal eponychium cuticle rim (`rCutRim`, U-shaped arc along digit axis)
 *     -> 12-pt recessed U-sulcus cuticle groove (`rCutGroove`, depressed -0.38 mm -> surfaceTag = 1!)
 *     -> 12-pt mid nail bed (`rNailMid`: raised lateral skin walls + depressed lateral U-grooves
 *        + smoothly convex arched nail plate nestled inside -> surfaceTag = 1 & 2!)
 *     -> 12-pt distal nail free edge (`rNailEnd`: curved rounded nail front edge -> surfaceTag = 2!)
 *     -> 12-pt rounded fingertip/toetip pad (`rTipPad`: all skin -> surfaceTag = 0!)
 *     -> `tipApex`
 */
function buildIntegratedUNailDistalPhalanx(
  b: ReturnType<typeof createManifoldCageBuilder>,
  opts: {
    group: number;
    shaftHex6: SculptPt3[];
    pStart: Vec3;
    pTip: Vec3;
    axisSide: Vec3;
    axisDorsal: Vec3;
    baseHalfW: number;
    baseHalfDors: number;
    baseHalfPalm: number;
    isToe?: boolean;
    isBigToe?: boolean;
    groundFloorY?: number;
  },
) {
  const {
    group,
    shaftHex6,
    pStart,
    pTip,
    axisSide,
    axisDorsal,
    baseHalfW,
    baseHalfDors,
    baseHalfPalm,
    isToe = false,
    isBigToe = false,
    groundFloorY,
  } = opts;

  const axisVec = vSub(pTip, pStart);
  const segLen = Math.hypot(axisVec[0], axisVec[1], axisVec[2]) || 1;
  const axisAlong = vScale(axisVec, 1 / segLen);

  // Proportional micro-sculpt depths (larger on big toe / thumb, delicate on pinky)
  const wallBoost = clamp(baseHalfDors * (isBigToe ? 0.11 : 0.095), 0.24, 0.56);
  const sulcusDepth = clamp(baseHalfDors * (isBigToe ? 0.15 : 0.13), 0.32, 0.68);
  const plateArch = clamp(baseHalfDors * (isBigToe ? 0.07 : 0.058), 0.15, 0.34);

  const makeDistalRing12 = (
    tBase: number,
    scaleW: number,
    scaleD: number,
    scaleP: number,
    mode: 'cutRim' | 'cutGroove' | 'nailMid' | 'nailEnd' | 'tipPad',
  ): { center: Vec3; pts: SculptPt3[] } => {
    const hw = baseHalfW * scaleW;
    const hd = baseHalfDors * scaleD;
    const hp = baseHalfPalm * scaleP;
    const baseC = vLerp(pStart, pTip, tBase);

    // Longitudinal U-curve shaping along the digit axis!
    // Cuticle curves backward (proximally) at center [3]; free nail tip curves forward (distally) at center [3].
    const uCurveCut = isBigToe ? 0.095 : isToe ? 0.08 : 0.075;
    const uCurveTip = isBigToe ? 0.065 : isToe ? 0.055 : 0.065;
    const padSwell = (mode === 'nailMid' || mode === 'nailEnd') ? baseHalfPalm * 0.09 : 0;

    const ptAt = (
      ks: number,
      kd: number,
      dorsOffsetMm: number,
      alongDeltaFrac: number,
      pinPt: boolean,
    ): SculptPt3 => {
      const alongMm = alongDeltaFrac * segLen;
      const radialD = kd >= 0 ? kd * hd + dorsOffsetMm : kd * hp - padSwell * Math.abs(kd);
      let px =
        baseC[0] +
        axisAlong[0] * alongMm +
        axisSide[0] * (ks * hw) +
        axisDorsal[0] * radialD;
      let py =
        baseC[1] +
        axisAlong[1] * alongMm +
        axisSide[1] * (ks * hw) +
        axisDorsal[1] * radialD;
      let pz =
        baseC[2] +
        axisAlong[2] * alongMm +
        axisSide[2] * (ks * hw) +
        axisDorsal[2] * radialD;
      if (groundFloorY !== undefined && kd < -0.5) {
        py = Math.max(groundFloorY, Math.min(py, groundFloorY + 0.6));
      } else if (groundFloorY !== undefined) {
        py = Math.max(groundFloorY, py);
      }
      return sp(px, py, pz, pinPt);
    };

    const isGroove = mode === 'cutGroove';
    const isMid = mode === 'nailMid';
    const isEnd = mode === 'nailEnd';
    const isRim = mode === 'cutRim';
    const isTip = mode === 'tipPad';

    // Dorsal micro-relief offsets for each of the 7 dorsal landmarks [0..6]
    const wWall = isRim ? wallBoost * 0.85 : isGroove ? wallBoost : isMid ? wallBoost * 0.95 : isEnd ? wallBoost * 0.35 : 0;
    const dSideSulcus = isRim
      ? wallBoost * 0.45
      : isGroove
        ? -sulcusDepth
        : isMid
          ? -sulcusDepth * 0.92
          : isEnd
            ? -sulcusDepth * 0.45
            : 0;
    const dMidPlate = isRim
      ? wallBoost * 0.80
      : isGroove
        ? -sulcusDepth * 0.96
        : isMid
          ? plateArch * 0.45
          : isEnd
            ? plateArch * 0.85
            : 0;
    const dCtrPlate = isRim
      ? wallBoost * 0.92
      : isGroove
        ? -sulcusDepth * 1.00
        : isMid
          ? plateArch * 0.85
          : isEnd
            ? plateArch * 1.15
            : 0;

    // Along-digit U-curve offsets for [0..6]
    const aSide = isRim || isGroove ? 0.0 : isEnd ? -uCurveTip * 0.7 : 0;
    const aSulc = isRim || isGroove ? -uCurveCut * 0.15 : isEnd ? -uCurveTip * 0.45 : 0;
    const aMid = isRim || isGroove ? -uCurveCut * 0.72 : isEnd ? uCurveTip * 0.45 : 0;
    const aCtr = isRim || isGroove ? -uCurveCut * 1.00 : isEnd ? uCurveTip * 0.85 : 0;

    const pinDors = !isTip;
    const pinPalm = isTip || (groundFloorY !== undefined);

    const pts: SculptPt3[] = [
      ptAt(-0.80, 0.82, wWall, aSide, pinDors),          // 0: left lateral skin wall crest
      ptAt(-0.58, 0.94, dSideSulcus, aSulc, pinDors),    // 1: left U-sulcus groove floor
      ptAt(-0.29, 0.99, dMidPlate, aMid, pinDors),       // 2: nail plate left-mid
      ptAt(0.00, 1.02, dCtrPlate, aCtr, pinDors),        // 3: nail plate center arch
      ptAt(0.29, 0.99, dMidPlate, aMid, pinDors),        // 4: nail plate right-mid
      ptAt(0.58, 0.94, dSideSulcus, aSulc, pinDors),     // 5: right U-sulcus groove floor
      ptAt(0.80, 0.82, wWall, aSide, pinDors),           // 6: right lateral skin wall crest
      ptAt(1.00, 0.14, 0, 0, isTip),                     // 7: right lateral skin wall
      ptAt(0.64, -0.84, 0, 0, pinPalm),                  // 8: palmar-right pad
      ptAt(0.00, -1.00, 0, 0, pinPalm),                  // 9: palmar pad center
      ptAt(-0.64, -0.84, 0, 0, pinPalm),                 // 10: palmar-left pad
      ptAt(-1.00, 0.14, 0, 0, isTip),                    // 11: left lateral skin wall
    ];

    return { center: baseC, pts };
  };

  // Big toe nail extends deeper proximally (~50% larger plate just like 1650v!)
  const tRim = isBigToe ? 0.12 : isToe ? 0.22 : 0.20;
  const tGroove = isBigToe ? 0.21 : isToe ? 0.31 : 0.29;
  const tMid = isBigToe ? 0.54 : isToe ? 0.60 : 0.58;
  const tEnd = isBigToe ? 0.82 : isToe ? 0.83 : 0.84;
  const tPad = 0.93;

  // Plump rounded 1650v-style U-dome fingertip/toetip profile (ZERO pointy tips!)
  const rCutRim = makeDistalRing12(tRim, 0.96, 0.97, 0.98, 'cutRim');
  const rCutGroove = makeDistalRing12(tGroove, 0.94, 0.95, 0.96, 'cutGroove');
  const rNailMid = makeDistalRing12(tMid, 0.89, 0.90, 0.94, 'nailMid');
  const rNailEnd = makeDistalRing12(tEnd, 0.77, 0.76, 0.83, 'nailEnd');
  const rTipPad = makeDistalRing12(tPad, 0.54, 0.52, 0.58, 'tipPad');

  // EXACT ZERO-TWIST 6-TO-12 TOPOLOGICAL BRIDGE (`shaftHex6` -> `rCutRim.pts`):
  // Maps dorsal-to-dorsal (`h[0..1] -> r[0..6]`), sides-to-sides (`h[2]->r[7], h[5]->r[11]`),
  // and palmar-to-palmar (`h[3..4] -> r[8..10]`) with 100% 2-manifold symmetry!
  const h = shaftHex6;
  const r = rCutRim.pts;
  const bridgeMid = vLerp(pStart, rCutRim.center, 0.5);
  const bTri = (A: SculptPt3, B: SculptPt3, C: SculptPt3) => {
    const cx = (A.p[0] + B.p[0] + C.p[0]) / 3;
    const cy = (A.p[1] + B.p[1] + C.p[1]) / 3;
    const cz = (A.p[2] + B.p[2] + C.p[2]) / 3;
    const hint = vSub([cx, cy, cz], bridgeMid);
    b.paintTri(A, B, C, group, Math.hypot(hint[0], hint[1], hint[2]) > 1e-4 ? hint : axisDorsal, false, 0);
  };
  const bFacet = (A: SculptPt3, B: SculptPt3, C: SculptPt3, D: SculptPt3) => {
    const cx = (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25;
    const cy = (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25;
    const cz = (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25;
    const hint = vSub([cx, cy, cz], bridgeMid);
    const dAC = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]);
    const dBD = Math.hypot(D.p[0] - B.p[0], D.p[1] - B.p[1], D.p[2] - B.p[2]);
    b.paintFacet(A, B, C, D, group, Math.hypot(hint[0], hint[1], hint[2]) > 1e-4 ? hint : axisDorsal, dAC <= dBD, false, 0);
  };
  // Dorsal fan: h[0] -> h[1] to r[0..6]
  bTri(h[0], r[1], r[0]);
  bTri(h[0], r[2], r[1]);
  bTri(h[0], r[3], r[2]);
  bTri(h[0], h[1], r[3]);
  bTri(h[1], r[4], r[3]);
  bTri(h[1], r[5], r[4]);
  bTri(h[1], r[6], r[5]);
  // Right lateral + right palmar
  bFacet(h[1], h[2], r[7], r[6]);
  bFacet(h[2], h[3], r[8], r[7]);
  // Palmar fan: h[3] -> h[4] to r[8..10]
  bTri(h[3], r[9], r[8]);
  bTri(h[3], h[4], r[9]);
  bTri(h[4], r[10], r[9]);
  // Left palmar + left lateral
  bFacet(h[4], h[5], r[11], r[10]);
  bFacet(h[5], h[0], r[0], r[11]);

  // Paint tagged 12-pt bands so U-groove = 1, integrated nail plate = 2, skin = 0
  const paintTaggedRing12 = (
    up: { center: Vec3; pts: SculptPt3[] },
    lo: { center: Vec3; pts: SculptPt3[] },
    tagForQuad: (k: number) => number,
  ) => {
    const axisMid = vLerp(up.center, lo.center, 0.5);
    for (let k = 0; k < 12; k++) {
      const kn = (k + 1) % 12;
      const A = up.pts[k];
      const B = up.pts[kn];
      const C = lo.pts[kn];
      const D = lo.pts[k];
      const qMid: Vec3 = [
        (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
        (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
        (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
      ];
      let hint = vSub(qMid, axisMid);
      if (Math.hypot(hint[0], hint[1], hint[2]) < 1e-4) hint = axisDorsal;
      const dAC = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]);
      const dBD = Math.hypot(D.p[0] - B.p[0], D.p[1] - B.p[1], D.p[2] - B.p[2]);
      b.paintFacet(A, B, C, D, group, hint, dAC <= dBD, false, tagForQuad(k));
    }
  };

  // Band 1: Proximal cuticle rim -> Recessed U-sulcus (bottom arc of the U contour!)
  paintTaggedRing12(rCutRim, rCutGroove, (k) => (k >= 1 && k <= 4 ? 1 : 0));
  // Band 2: Recessed U-sulcus -> Mid nail bed (sides [0, 5] = lateral U-grooves, [1..4] = integrated nail plate!)
  paintTaggedRing12(rCutGroove, rNailMid, (k) =>
    k === 0 || k === 5 ? 1 : k >= 1 && k <= 4 ? 2 : 0,
  );
  // Band 3: Mid nail bed -> Distal rounded nail free edge (sides [0, 5] = tapering lateral U-grooves, [1..4] = nail plate!)
  paintTaggedRing12(rNailMid, rNailEnd, (k) =>
    k === 0 || k === 5 ? 1 : k >= 1 && k <= 4 ? 2 : 0,
  );
  // Band 4: Distal nail free edge -> Rounded fingertip/toetip skin pad
  paintTaggedRing12(rNailEnd, rTipPad, () => 0);

  // Closed watertight tip apex
  const tipApex = sp(
    pTip[0],
    groundFloorY !== undefined ? Math.max(groundFloorY + 2.5, pTip[1]) : pTip[1],
    pTip[2],
    true,
  );
  for (let k = 0; k < 12; k++) {
    b.paintTri(rTipPad.pts[k], rTipPad.pts[(k + 1) % 12], tipApex, group, axisAlong, false, 0);
  }
}

export function buildKiraBodyCage(): RawSculptTri[] {
  const b = createManifoldCageBuilder();
  const M = KIRA_VERTICAL_METRICS;
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  const pelvisSide = sampleKiraSideProfile90(848);
  const crotchAntMid = sp(0, 848, pelvisSide.zCenter + 30.0);
  const crotchApex = sp(0, 839, pelvisSide.zCenter + 2.0, false);
  const crotchPostMid = sp(0, 848, pelvisSide.zCenter - 34.0);

  for (const sgn of [-1, 1] as const) {
    // ── A. SLENDER NECK COLLAR -> LOW-SLOPE FEMININE TRAPEZIUS -> CLAVICLE -> TONED TORSO ──
    const collarCoords = getKiraNeckCollarCoords8(sgn);
    const sNeckWeld: HalfTorsoSection8 = {
      y: KIRA_NECK_WELD_Y_MM,
      zCenter: KIRA_NECK_ZC,
      pts: collarCoords.map((c) => sp(c[0], c[1], c[2], true)) as HalfTorsoSection8['pts'],
    };

    // Keeps neck slender down to Y = 1388 (ZERO bulky trapezius shelf!)
    const sNeckBase = makeKiraHalfTorsoSection8(sgn, 1388, {
      halfWOverride: 41.0,
      sternumValleyDipMm: 1.5,
      spineGrooveMm: 2.0,
      flankWallRatio: 0.30,
      lateralZCenter: -11.5,
    });
    // Graceful low concave trapezius curve
    const sTrapSlope = makeKiraHalfTorsoSection8(sgn, 1368, {
      halfWOverride: 68.0,
      sternumValleyDipMm: 2.5,
      spineGrooveMm: 2.6,
      flankWallRatio: 0.32,
      lateralZCenter: -10.0,
    });
    // Smooth clavicle sweep flowing right into the rounded shoulder cap (ZERO corner!)
    const sClav = makeKiraHalfTorsoSection8(sgn, 1344, {
      halfWOverride: 122.0,
      sternumValleyDipMm: 4.5,
      spineGrooveMm: 3.2,
      flankWallRatio: 0.34,
      lateralZCenter: -8.5,
    });
    const sGlenoid = makeKiraHalfTorsoSection8(sgn, 1312, {
      halfWOverride: 138.0,
      sternumValleyDipMm: 7.0,
      bustApexAddMm: 4.5,
      spineGrooveMm: 3.8,
      flankWallRatio: 0.34,
      lateralZCenter: -8.0,
    });
    const sAxilla = makeKiraHalfTorsoSection8(sgn, 1266, {
      halfWOverride: 128.0,
      sternumValleyDipMm: 12.0,
      bustApexAddMm: 14.0,
      spineGrooveMm: 4.2,
      flankWallRatio: 0.31,
      lateralZCenter: -8.0,
    });
    const sBust = makeKiraHalfTorsoSection8(sgn, 1232, {
      sternumValleyDipMm: 17.5,
      bustApexAddMm: 18.0,
      spineGrooveMm: 4.4,
    });
    const sUnderBust = makeKiraHalfTorsoSection8(sgn, 1184, {
      sternumValleyDipMm: 4.8,
      bustApexAddMm: 0.0,
      spineGrooveMm: 4.0,
    });
    const sRibLow = makeKiraHalfTorsoSection8(sgn, 1138, {
      spineGrooveMm: 4.0,
    });
    const sWaist = makeKiraHalfTorsoSection8(sgn, 1078, {
      navelDipMm: 3.8,
      spineGrooveMm: 4.6,
    });
    const sIliac = makeKiraHalfTorsoSection8(sgn, 1002, {
      glutePeakAddMm: 3.5,
      spineGrooveMm: 3.4,
    });
    const sHip = makeKiraHalfTorsoSection8(sgn, 930, {
      glutePeakAddMm: 7.0,
      gluteCleftMm: 5.5,
      spineGrooveMm: 2.6,
    });
    const sGlutePeak = makeKiraHalfTorsoSection8(sgn, 896, {
      glutePeakAddMm: 8.0,
      gluteCleftMm: 7.0,
      spineGrooveMm: 2.0,
    });
    const sPelvisLow = makeKiraHalfTorsoSection8(sgn, 854, {
      glutePeakAddMm: 1.0,
      gluteCleftMm: 3.0,
      spineGrooveMm: 1.4,
    });

    const connectTorso = (up: HalfTorsoSection8, lo: HalfTorsoSection8) => {
      b.paintOpenChainBand(up.pts, lo.pts, [0, up.y, up.zCenter], [0, lo.y, lo.zCenter], GRP_TORSO);
    };
    connectTorso(sNeckWeld, sNeckBase);
    connectTorso(sNeckBase, sTrapSlope);
    connectTorso(sTrapSlope, sClav);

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

    // ── B. FLUID ROUNDED ACROMION -> DELTOID -> ATHLETIC ARMS (ZERO SQUARE SHOULDER!) ──
    // Acromion sits right on the gentle downward continuation of the clavicle curve (Y = 1340, X = 148)
    const acromionTop = sp(sgn * 148.0, 1340.0, -8.5);
    const axFloor = sp(sgn * 140.0, 1268.0, -8.0);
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

    b.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, GRP_TORSO, [sgn * 0.45, 0.89, 0]);
    b.paintTri(sAxilla.pts[3], axFloor, sAxilla.pts[4], GRP_TORSO, [sgn * 0.16, -0.98, 0]);

    const glenoidCenter: Vec3 = [
      glenoidLoop8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidLoop8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];

    const shPt: Vec3 = [sgn * M.shoulderPt[0], M.shoulderPt[1], -9.0];
    const elPt: Vec3 = [sgn * M.elbowPt[0], M.elbowPt[1], -12.0];
    const wrPt: Vec3 = [sgn * M.wristPt[0], M.wristPt[1], 4.0];

    // Smoothly curved rounded deltoid hood -> bicep -> forearm -> slender wrist (zero flat horizontal shoulder shelf!)
    const stShoulderCap: Vec3 = [sgn * (M.shoulderPt[0] + 19.0), M.shoulderPt[1] - 13.0, -9.0];
    const stDelt: Vec3 = vLerp(shPt, elPt, 0.27);
    stDelt[2] = -10.2;
    const stDeltInsert: Vec3 = vLerp(shPt, elPt, 0.48);
    stDeltInsert[2] = -11.2;
    const stBicep: Vec3 = vLerp(shPt, elPt, 0.72);
    stBicep[2] = -11.8;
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
    const capDir: Vec3 = vNorm([sgn * 0.84, -0.54, -0.02]);
    const deltDir: Vec3 = vNorm([sgn * 0.72, -0.69, -0.02]);
    const loDir = vSub(stWrist, stElbow);
    const midDir = vNorm(vAdd(vNorm(upDir), vNorm(loDir)));

    const armShoulderCap = buildArmOct(stShoulderCap, capDir, 35.5, 35.0, 35.0, 0.42);
    const armDelt = buildArmOct(stDelt, deltDir, 34.5, 33.0, 32.5, 0.42);
    const armDeltInsert = buildArmOct(stDeltInsert, upDir, 31.0, 29.8, 29.2, 0.42);
    const armBicep = buildArmOct(stBicep, upDir, 29.8, 28.5, 28.0, 0.44);
    const armElbow = buildArmOct(stElbow, midDir, 26.5, 24.5, 25.5, 0.48);
    const armForeHi = buildArmOct(stForeHi, loDir, 25.5, 24.0, 23.0, 0.44);
    // Natural anatomical neutral-pronation toward slender feminine wrist (graceful taper into palm flare!)
    const armForeLo = buildArmOct(stForeLo, loDir, 17.5, 20.5, 19.8, 0.48);
    const armWrist = buildArmOct(stWrist, loDir, 13.4, 18.6, 17.8, 0.54);

    b.paintClosedContourBand(glenoidLoop8, armShoulderCap, glenoidCenter, stShoulderCap, GRP_ARM);
    b.paintClosedContourBand(armShoulderCap, armDelt, stShoulderCap, stDelt, GRP_ARM);
    b.paintClosedContourBand(armDelt, armDeltInsert, stDelt, stDeltInsert, GRP_ARM);
    b.paintClosedContourBand(armDeltInsert, armBicep, stDeltInsert, stBicep, GRP_ARM);
    b.paintClosedContourBand(armBicep, armElbow, stBicep, stElbow, GRP_ARM);
    b.paintClosedContourBand(armElbow, armForeHi, stElbow, stForeHi, GRP_ARM);
    b.paintClosedContourBand(armForeHi, armForeLo, stForeHi, stForeLo, GRP_ARM);
    b.paintClosedContourBand(armForeLo, armWrist, stForeLo, stWrist, GRP_ARM);

    // ── C. TRUE ANATOMICAL FEMALE PALM + FLESHY THUMB + TAPERED SNUG FINGERS (MATCHING 1650v SILHOUETTE!) ──
    const fingers = buildKiraHandFingerSpecsMm(sgn);
    const [fThumb, fIndex, fMiddle, fRing, fPinky] = fingers;

    const cKnuckleMid: Vec3 = [
      (fIndex.mcp[0] + fMiddle.mcp[0] + fRing.mcp[0] + fPinky.mcp[0]) * 0.25,
      (fIndex.mcp[1] + fMiddle.mcp[1] + fRing.mcp[1] + fPinky.mcp[1]) * 0.25,
      (fIndex.mcp[2] + fMiddle.mcp[2] + fRing.mcp[2] + fPinky.mcp[2]) * 0.25,
    ];
    const palmAxis = vNorm(vSub(cKnuckleMid, stWrist));
    // Natural neutral-pronated human A-pose: PALM FACES INWARD toward thigh, THUMB FORWARD (+Z), DORSAL OUTWARD!
    const palmRawIn: Vec3 = [-sgn * 0.80, -0.60, 0.04];
    const palmPalmar = vNorm(vSub(palmRawIn, vScale(palmAxis, vDot(palmRawIn, palmAxis))));
    const palmDorsal = vScale(palmPalmar, -1);
    const palmRadial = vScale(vNorm(vCross(palmPalmar, palmAxis)), sgn); // +Z forward on both hands!

    // Asymmetric radial/ulnar palm builder (radial flares into fleshy thenar web; ulnar stays sleek & straight!)
    const mkPalmAsym = (
      base: Vec3,
      kRad: number,
      kPalm: number,
      hwRad: number,
      hwUln: number,
      hp: number,
      hd: number,
      pin = false,
    ): SculptPt3 => {
      const hw = kRad >= 0 ? hwRad : hwUln;
      const kp = kPalm >= 0 ? hp : hd;
      return sp(
        base[0] + palmRadial[0] * (kRad * hw) + palmPalmar[0] * (kPalm * kp),
        base[1] + palmRadial[1] * (kRad * hw) + palmPalmar[1] * (kPalm * kp),
        base[2] + palmRadial[2] * (kRad * hw) + palmPalmar[2] * (kPalm * kp),
        pin,
      );
    };

    // Align armWrist[2] (Radial +Z) directly with palmCarpal10[0] (Radial +Z) for ZERO wrist twist!
    const armWristAligned: SculptPt3[] = [...armWrist.slice(2), armWrist[0], armWrist[1]];

    // Carpal heel of palm (36 mm slender wrist -> 46 mm carpal flare: smooth feminine transition!)
    const cPalmCarpal = vLerp(stWrist, cKnuckleMid, 0.22);
    const palmCarpal10: SculptPt3[] = [
      mkPalmAsym(cPalmCarpal, 1.00, 0.06, 24.5, 21.8, 12.6, 10.6),
      mkPalmAsym(cPalmCarpal, 0.78, 0.76, 24.5, 21.8, 15.0, 10.6), // Thenar base
      mkPalmAsym(cPalmCarpal, 0.26, 0.96, 24.5, 21.8, 11.8, 10.6),
      mkPalmAsym(cPalmCarpal, -0.30, 0.96, 24.5, 21.8, 11.6, 10.6),
      mkPalmAsym(cPalmCarpal, -0.80, 0.72, 24.5, 21.8, 12.2, 10.6), // Hypothenar heel
      mkPalmAsym(cPalmCarpal, -1.00, 0.00, 24.5, 21.8, 10.6, 10.6),
      mkPalmAsym(cPalmCarpal, -0.78, -0.72, 24.5, 21.8, 10.6, 10.6),
      mkPalmAsym(cPalmCarpal, -0.26, -0.98, 24.5, 21.8, 10.6, 10.9),
      mkPalmAsym(cPalmCarpal, 0.30, -0.96, 24.5, 21.8, 10.6, 10.9),
      mkPalmAsym(cPalmCarpal, 0.80, -0.68, 24.5, 21.8, 10.6, 10.6),
    ];
    b.paintStepContourBand(armWristAligned, palmCarpal10, stWrist, cPalmCarpal, GRP_HAND);

    // Mid-palm (smooth radial thenar flare +27.5 mm flowing seamlessly into thumb base, sleek ulnar line -25.0 mm!)
    const cPalmMid = vLerp(stWrist, cKnuckleMid, 0.42);
    const palmMid12: SculptPt3[] = [
      mkPalmAsym(cPalmMid, 0.64, -0.78, 27.5, 25.0, 10.4, 10.2),
      mkPalmAsym(cPalmMid, 0.96, -0.34, 27.5, 25.0, 11.8, 10.2),
      mkPalmAsym(cPalmMid, 1.02, 0.22, 27.5, 25.0, 15.2, 10.2), // Smooth radial thenar flank (+Z)
      mkPalmAsym(cPalmMid, 0.88, 0.78, 27.5, 25.0, 16.8, 10.2), // Sculpted fleshy thenar pad!
      mkPalmAsym(cPalmMid, 0.54, 0.96, 27.5, 25.0, 14.0, 10.2),
      mkPalmAsym(cPalmMid, 0.12, 0.92, 27.5, 25.0, 9.2, 10.2),  // Concave central palm cup!
      mkPalmAsym(cPalmMid, -0.40, 0.92, 27.5, 25.0, 10.2, 10.2),
      mkPalmAsym(cPalmMid, -0.92, 0.54, 27.5, 25.0, 11.6, 10.2), // Sleek hypothenar edge
      mkPalmAsym(cPalmMid, -0.98, -0.22, 27.5, 25.0, 10.0, 10.2),
      mkPalmAsym(cPalmMid, -0.68, -0.84, 27.5, 25.0, 10.0, 10.3),
      mkPalmAsym(cPalmMid, -0.14, -0.98, 27.5, 25.0, 10.0, 10.8), // Dorsal metacarpal dome
      mkPalmAsym(cPalmMid, 0.34, -0.94, 27.5, 25.0, 10.0, 10.6),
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

    // Anatomically opposed fleshy thumb frame (aligned directly along thumb metacarpal axis — ZERO notch or fold!)
    const thumbRawDors = vNorm(vAdd(vScale(palmDorsal, 0.58), vScale(palmRadial, 0.81)));
    const getThumbFrame = (dir: Vec3) => {
      const dUnit = vNorm(dir);
      const dorsUnit = vNorm(vSub(thumbRawDors, vScale(dUnit, vDot(thumbRawDors, dUnit))));
      const ulnarUnit = vScale(vNorm(vCross(dorsUnit, dUnit)), sgn);
      return { dUnit, dorsUnit, ulnarUnit };
    };
    const thDir0 = vSub(fThumb.pip, fThumb.mcp);
    const thUnit0 = vNorm(thDir0);
    const { dorsUnit: thDors0, ulnarUnit: thUln0 } = getThumbFrame(thDir0);
    // Anchor thBaseCenter smoothly behind fThumb.mcp along the thumb ray so the radial contour & 1st-web have ZERO folds!
    const thBaseCenter = vAdd(fThumb.mcp, vScale(thUnit0, -6.0));
    const thBaseHex = makePhalanxHex6(
      thBaseCenter,
      thUln0,
      thDors0,
      fThumb.halfW * 1.15, // Smooth conical thenar-to-thumb transition (~18.4 mm wide, zero notch!)
      fThumb.halfW * 0.94,
      fThumb.halfW * 1.04,
    );
    const w01Dors = thBaseHex[1];
    const w01Web = thBaseHex[2];
    const w01Palm = thBaseHex[3];
    const thumbOuterArc5: SculptPt3[] = [w01Dors, thBaseHex[0], thBaseHex[5], thBaseHex[4], w01Palm];

    // Distal palm web (exact 55 mm smooth trapezoid aligned with 4-knuckle span — ZERO ulnar ledge!)
    const cDistalPalmWeb = vLerp(cPalmMid, cKnuckleMid, 0.44);
    const distalPalmArc9: SculptPt3[] = [
      w01Palm,
      mkPalmAsym(cDistalPalmWeb, 0.42, 0.90, 27.6, 26.8, 10.2, 9.2),
      mkPalmAsym(cDistalPalmWeb, -0.08, 0.90, 27.6, 26.8, 9.0, 9.2),
      mkPalmAsym(cDistalPalmWeb, -0.68, 0.72, 27.6, 26.8, 9.6, 9.0),
      mkPalmAsym(cDistalPalmWeb, -0.98, 0.10, 27.6, 26.8, 8.8, 8.8),
      mkPalmAsym(cDistalPalmWeb, -0.82, -0.66, 27.6, 26.8, 8.8, 8.8),
      mkPalmAsym(cDistalPalmWeb, -0.24, -0.98, 27.6, 26.8, 8.8, 9.4),
      mkPalmAsym(cDistalPalmWeb, 0.36, -0.94, 27.6, 26.8, 8.8, 9.2),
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

    const getDigitFrame = (dir: Vec3) => {
      const dUnit = vNorm(dir);
      const dorsUnit = vNorm(vSub(palmDorsal, vScale(dUnit, vDot(palmDorsal, dUnit))));
      const ulnarUnit = vScale(vNorm(vCross(dorsUnit, dUnit)), sgn);
      return { dUnit, dorsUnit, ulnarUnit };
    };

    const mkDigitHex = (
      f: FingerSpecMm,
      pos: Vec3,
      dir: Vec3,
      scaleW: number,
      scaleT: number,
      pin = false,
      customFrame?: { dorsUnit: Vec3; ulnarUnit: Vec3 },
    ): SculptPt3[] => {
      const { dorsUnit, ulnarUnit } = customFrame ?? getDigitFrame(dir);
      return makePhalanxHex6(
        pos,
        ulnarUnit,
        dorsUnit,
        f.halfW * scaleW,
        f.halfW * 0.72 * scaleT,
        f.halfW * 0.78 * scaleT,
        pin,
      );
    };

    // FLESHY CONICAL OPPOSED THUMB with natural taper + ZERO-TWIST integrated U-contour thumbnail!
    {
      const d01 = vSub(fThumb.pip, fThumb.mcp);
      const d12 = vSub(fThumb.dip, fThumb.pip);
      const d23 = vSub(fThumb.tip, fThumb.dip);
      const thMcpHex = mkDigitHex(fThumb, fThumb.mcp, d01, 1.06, 1.00, false, getThumbFrame(d01));
      const thMidProx = vLerp(fThumb.mcp, fThumb.pip, 0.52);
      const thMidProxHex = mkDigitHex(fThumb, thMidProx, d01, 0.94, 0.92, false, getThumbFrame(d01));
      const thPipHex = mkDigitHex(fThumb, fThumb.pip, vAdd(d01, d12), 0.90, 0.88, false, getThumbFrame(vAdd(d01, d12)));
      const thDipHex = mkDigitHex(fThumb, fThumb.dip, vAdd(d12, d23), 0.80, 0.80, false, getThumbFrame(vAdd(d12, d23)));

      b.paintClosedContourBand(thBaseHex, thMcpHex, thBaseCenter, fThumb.mcp, GRP_HAND);
      b.paintClosedContourBand(thMcpHex, thMidProxHex, fThumb.mcp, thMidProx, GRP_HAND);
      b.paintClosedContourBand(thMidProxHex, thPipHex, thMidProx, fThumb.pip, GRP_HAND);
      b.paintClosedContourBand(thPipHex, thDipHex, fThumb.pip, fThumb.dip, GRP_HAND);

      const { dorsUnit, ulnarUnit } = getThumbFrame(d23);
      buildIntegratedUNailDistalPhalanx(b, {
        group: GRP_HAND,
        shaftHex6: thDipHex,
        pStart: fThumb.dip,
        pTip: fThumb.tip,
        axisSide: ulnarUnit,
        axisDorsal: dorsUnit,
        baseHalfW: fThumb.halfW * 0.80,
        baseHalfDors: fThumb.halfW * 0.72 * 0.80,
        baseHalfPalm: fThumb.halfW * 0.78 * 0.80,
      });
    }

    const distalPalmClosed9: SculptPt3[] = [...distalPalmArc9, w01Web];
    const mkKnucklePt = (base: Vec3, radOff: number, palmOff: number): SculptPt3 =>
      sp(
        base[0] + palmRadial[0] * radOff + palmPalmar[0] * palmOff,
        base[1] + palmRadial[1] * radOff + palmPalmar[1] * palmOff,
        base[2] + palmRadial[2] * radOff + palmPalmar[2] * palmOff,
      );
    // Keep FULL radial width at each knuckle station (project back along palmAxis only, NEVER shrink toward centerline!)
    const pullBackAlongPalm = (mcp: Vec3, backMm: number): Vec3 => vAdd(mcp, vScale(palmAxis, -backMm));
    const kIdx = pullBackAlongPalm(fIndex.mcp, 10.0);
    const kMid = pullBackAlongPalm(fMiddle.mcp, 10.5);
    const kRng = pullBackAlongPalm(fRing.mcp, 10.0);
    const kPnk = pullBackAlongPalm(fPinky.mcp, 8.5);
    const knuckleArch12: SculptPt3[] = [
      mkKnucklePt(kIdx, 5.2, 6.2),
      mkKnucklePt(kIdx, 0.0, 8.6),
      mkKnucklePt(kMid, 0.0, 9.0),
      mkKnucklePt(kRng, 0.0, 8.4),
      mkKnucklePt(kPnk, -4.0, 6.6),
      mkKnucklePt(kPnk, -6.2, 0.4), // Matches pinky outer edge seamlessly (ZERO shelf/ledge!)
      mkKnucklePt(kPnk, -4.0, -6.2),
      mkKnucklePt(kRng, 0.0, -8.0),
      mkKnucklePt(kMid, 0.0, -8.6),
      mkKnucklePt(kIdx, 0.0, -8.2),
      mkKnucklePt(kIdx, 5.2, -6.0),
      mkKnucklePt(kIdx, 7.2, -0.2), // Matches index outer edge & thumb 1st-web seamlessly!
    ];
    const cKnuckleArch = pullBackAlongPalm(cKnuckleMid, 9.8);
    b.paintStepContourBand(distalPalmClosed9, knuckleArch12, cDistalPalmWeb, cKnuckleArch, GRP_HAND);

    // 4 Full-Base Gracefully Tapered Feminine Fingers sitting snugly side-by-side (ZERO fork gaps, ZERO web folds!)
    const fourFingers = [fIndex, fMiddle, fRing, fPinky];
    const fourBaseHexes: SculptPt3[][] = [];
    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const d01 = vSub(f.pip, f.mcp);
      const hex = mkDigitHex(f, f.mcp, d01, 1.00, 1.00);
      const dn = vNorm(d01);
      // Clean monotone sloped interdigital web: palmar base extends +2.0 mm more distal than dorsal knuckle!
      if (i < 3) hex[2] = sp(hex[2].p[0] + dn[0] * 1.2, hex[2].p[1] + dn[1] * 1.2, hex[2].p[2] + dn[2] * 1.2);
      if (i > 0) hex[5] = sp(hex[5].p[0] + dn[0] * 1.2, hex[5].p[1] + dn[1] * 1.2, hex[5].p[2] + dn[2] * 1.2);
      hex[3] = sp(hex[3].p[0] + dn[0] * 2.0, hex[3].p[1] + dn[1] * 2.0, hex[3].p[2] + dn[2] * 2.0);
      hex[4] = sp(hex[4].p[0] + dn[0] * 2.0, hex[4].p[1] + dn[1] * 2.0, hex[4].p[2] + dn[2] * 2.0);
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
      alignPairAlongAxis(hA[2], hB[5], palmAxis, 0.4);
      alignPairAlongAxis(hA[1], hB[0], palmAxis, -0.8);
      alignPairAlongAxis(hA[3], hB[4], palmAxis, 0.4);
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

    // INDEX, MIDDLE, RING, PINKY — full proximal phalanx tapering gracefully to rounded fingertips (1.00 -> 0.93 -> 0.89 -> 0.80 -> 0.74)!
    for (let i = 0; i < 4; i++) {
      const f = fourFingers[i];
      const hMcp = fourBaseHexes[i];
      const d01 = vSub(f.pip, f.mcp);
      const d12 = vSub(f.dip, f.pip);
      const d23 = vSub(f.tip, f.dip);

      const pMid1 = vLerp(f.mcp, f.pip, 0.52);
      const pMid2 = vLerp(f.pip, f.dip, 0.52);
      const hMid1 = mkDigitHex(f, pMid1, d01, 0.93, 0.92); // Full soft proximal phalanx (snug close webs!)
      const hPip = mkDigitHex(f, f.pip, vAdd(d01, d12), 0.89, 0.88); // Subtle PIP knuckle
      const hMid2 = mkDigitHex(f, pMid2, d12, 0.80, 0.82); // Gracefully tapered middle phalanx
      const hDip = mkDigitHex(f, f.dip, vAdd(d12, d23), 0.74, 0.76); // Smooth DIP joint before U-nail!

      b.paintClosedContourBand(hMcp, hMid1, f.mcp, pMid1, GRP_HAND);
      b.paintClosedContourBand(hMid1, hPip, pMid1, f.pip, GRP_HAND);
      b.paintClosedContourBand(hPip, hMid2, f.pip, pMid2, GRP_HAND);
      b.paintClosedContourBand(hMid2, hDip, pMid2, f.dip, GRP_HAND);

      const { dorsUnit, ulnarUnit } = getDigitFrame(d23);
      buildIntegratedUNailDistalPhalanx(b, {
        group: GRP_HAND,
        shaftHex6: hDip,
        pStart: f.dip,
        pTip: f.tip,
        axisSide: ulnarUnit,
        axisDorsal: dorsUnit,
        baseHalfW: f.halfW * 0.74,
        baseHalfDors: f.halfW * 0.72 * 0.76,
        baseHalfPalm: f.halfW * 0.78 * 0.76,
      });
    }

    // ── D. PELVIC CROTCH SADDLE -> TONED ATHLETIC LEGS (G1-SMOOTH) ──
    const buildLegOctAtY = (
      yMm: number,
      zFScale: number,
      zBScale: number,
      patellaAddMm = 0,
      tibSharp = 0,
      calfShiftLat = 0,
      malleolusMedAdd = 0,
      malleolusLatAdd = 0,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const span = sampleKiraLegSpan(yMm);
      const side = sampleKiraSideProfile90(yMm);
      const cx = sgn * (span.xIn + span.xOut) * 0.5;
      const hw = Math.max(23.5, (span.xOut - span.xIn) * 0.5);
      const zC = side.zCenter;
      const hF = Math.max(23.5, (side.zFront - zC) * zFScale);
      const hB = Math.max(23.5, (zC - side.zBack) * zBScale);
      const antW = lerp(0.52, 0.25, tibSharp);

      const pts: SculptPt3[] = [
        sp(cx + sgn * (hw + malleolusLatAdd), yMm, zC + hF * 0.26),
        sp(cx + sgn * hw * antW, yMm, zC + hF * 0.88 + patellaAddMm * 0.5),
        sp(cx, yMm, zC + hF + patellaAddMm),
        sp(cx - sgn * hw * antW, yMm, zC + hF * 0.86 + patellaAddMm * 0.5),
        sp(cx - sgn * (hw * 0.98 + malleolusMedAdd), yMm, zC + hF * 0.28),
        sp(cx - sgn * hw * 0.98, yMm, zC - hB * 0.34),
        sp(cx + sgn * calfShiftLat, yMm, zC - hB),
        sp(cx + sgn * hw * 0.98, yMm, zC - hB * 0.36),
      ];
      return { center: [cx, yMm, zC], pts };
    };

    const legThighRoot = buildLegOctAtY(838, 0.94, 0.98);
    const legThighHi = buildLegOctAtY(742, 0.94, 0.96);
    const legThighLo = buildLegOctAtY(630, 0.92, 0.94);
    const legSupraKnee = buildLegOctAtY(526, 0.92, 0.92);
    const legKnee = buildLegOctAtY(472, 0.94, 0.92, 3.8, 0.35);
    const legInfraKnee = buildLegOctAtY(422, 0.94, 0.94, 0, 0.65);
    const legCalfPeak = buildLegOctAtY(330, 0.94, 1.00, 0, 0.78, 2.8);
    const legShinLo = buildLegOctAtY(206, 0.95, 0.96, 0, 0.80);
    const legSupraAnkle = buildLegOctAtY(126, 0.96, 0.88, 0, 0.62);
    // Subtle anatomical inner/outer ankle malleoli + slender Achilles indent above heel!
    const legAnkle = buildLegOctAtY(84, 0.96, 0.84, 0, 0.44, 0, 2.4, 2.0);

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

    // ── E. SCULPTED BARE FEET (Y = 0.00 mm) — MATCHING 1650v ANATOMICAL INSTEP, ARCH & SNUGLY-PACKED TOES ──
    const ankleSpan = sampleKiraLegSpan(84);
    const ankleMed = ankleSpan.xIn;
    const ankleLat = ankleSpan.xOut;
    const ankleCx = (ankleMed + ankleLat) * 0.5;
    const ankleZ = legAnkle.center[2];

    const footTalus8: SculptPt3[] = [
      sp(sgn * (ankleLat + 1.8), 38.0, ankleZ + 38.0),
      sp(sgn * (ankleCx + 20.5), 46.0, ankleZ + 82.0),
      sp(sgn * (ankleCx - 4.0), 54.5, ankleZ + 96.0), // Asymmetric high medial talar instep ridge!
      sp(sgn * (ankleCx - 23.0), 49.0, ankleZ + 80.0),
      sp(sgn * (ankleMed - 1.5), 45.0, ankleZ + 38.0),
      sp(sgn * (ankleMed + 10.5), 37.0, ankleZ - 40.0),
      sp(sgn * ankleCx, 35.5, ankleZ - 54.0), // Full rounded anatomical calcaneus heel!
      sp(sgn * (ankleLat - 11.0), 37.0, ankleZ - 40.0),
    ];
    const cFootTalus: Vec3 = [sgn * ankleCx, 43.0, ankleZ + 20.0];
    b.paintClosedContourBand(legAnkle.pts, footTalus8, legAnkle.center, cFootTalus, GRP_FOOT);

    // Sculpted medial plantar arch (medial arch lifted cleanly to Y = 12.5 mm, lateral border grounded to Y = 0!)
    const midMed = ankleCx - 33.5;
    const midLat = ankleCx + 34.0;
    const midCx = ankleCx;
    const footMid8: SculptPt3[] = [
      sp(sgn * midLat, 19.5, ankleZ + 66.0),
      sp(sgn * (midCx + 21.0), 34.0, ankleZ + 96.0),
      sp(sgn * (midCx - 4.5), 43.5, ankleZ + 110.0), // Smooth diagonal medial instep crest
      sp(sgn * (midCx - 23.0), 40.5, ankleZ + 98.0),
      sp(sgn * midMed, 26.0, ankleZ + 68.0),
      sp(sgn * (midMed + 8.5), 12.5, ankleZ + 54.0), // True concave medial plantar arch!
      sp(sgn * midCx, 5.2, ankleZ + 52.0),
      sp(sgn * (midLat - 9.0), 0.0, ankleZ + 52.0, true),
    ];
    const cFootMid: Vec3 = [sgn * midCx, 22.0, ankleZ + 76.0];
    b.paintOpenChainBand(footTalus8.slice(0, 5), footMid8.slice(0, 5), cFootTalus, cFootMid, GRP_FOOT);

    const heelLoop10: SculptPt3[] = [
      footMid8[4], footTalus8[4], footTalus8[5], footTalus8[6], footTalus8[7],
      footTalus8[0], footMid8[0], footMid8[7], footMid8[6], footMid8[5],
    ];
    const heelGround10: SculptPt3[] = [
      sp(sgn * (midMed + 7.5), 7.5, ankleZ + 30.0),
      sp(sgn * (ankleMed + 5.5), 7.0, ankleZ - 4.0),
      sp(sgn * (ankleMed + 9.0), 7.2, ankleZ - 36.0),
      sp(sgn * ankleCx, 7.2, ankleZ - 48.0),
      sp(sgn * (ankleLat - 9.5), 7.2, ankleZ - 36.0),
      sp(sgn * (ankleLat - 6.5), 7.0, ankleZ - 4.0),
      sp(sgn * (midLat - 6.0), 3.0, ankleZ + 30.0),
      sp(sgn * (midLat - 13.0), 0.0, ankleZ + 36.0, true),
      sp(sgn * ankleCx, 1.2, ankleZ + 38.0),
      sp(sgn * (midMed + 13.0), 4.8, ankleZ + 36.0),
    ];
    b.paintClosedContourBand(heelLoop10, heelGround10, [sgn * ankleCx, 20, ankleZ + 2], [sgn * ankleCx, 5.0, ankleZ - 6], GRP_FOOT);
    const heelPadCenter = sp(sgn * ankleCx, 0.0, ankleZ - 16.0, true);
    for (let k = 0; k < 10; k++) {
      b.paintTri(heelGround10[(k + 1) % 10], heelGround10[k], heelPadCenter, GRP_FOOT, [0, -1, 0]);
    }

    // Asymmetric 78 mm forefoot ball (taller over 1st metatarsal / big toe, tapering down smoothly to pinky!)
    const ballMed = ankleCx - 39.0;
    const ballLat = ankleCx + 39.0;
    const ballCx = ankleCx;
    const footBall8: SculptPt3[] = [
      sp(sgn * ballLat, 9.5, ankleZ + 100.0),
      sp(sgn * (ballCx + 22.0), 18.5, ankleZ + 111.0),
      sp(sgn * (ballCx - 2.0), 25.5, ankleZ + 122.0),
      sp(sgn * (ballCx - 24.5), 26.5, ankleZ + 126.0),
      sp(sgn * ballMed, 13.0, ankleZ + 123.0),
      sp(sgn * (ballMed + 9.0), 0.0, ankleZ + 119.0, true),
      sp(sgn * ballCx, 0.0, ankleZ + 113.0, true),
      sp(sgn * (ballLat - 9.0), 0.0, ankleZ + 101.0, true),
    ];
    const cFootBall: Vec3 = [sgn * ballCx, 12.5, ankleZ + 112.0];
    b.paintClosedContourBand(footMid8, footBall8, cFootMid, cFootBall, GRP_FOOT);

    // 5 Compact, Plump, Tightly-Packed Anatomical Toes (~0.5 mm natural creases like 1650v — ZERO finger-toes!)
    const toeZTipMax = ankleZ + 172.0;
    const toeSpecs: Array<{
      dxBase: number;
      dxTip: number;
      zBase: number;
      zTip: number;
      hw: number;
      hTop: number;
      isBigToe?: boolean;
    }> = [
      // 1. Hallux (Big Toe) — plump ~22.8 mm wide, compact 31 mm length, deep broad U-contour big toenail!
      { dxBase: -25.8, dxTip: -26.0, zBase: ankleZ + 141.0, zTip: toeZTipMax, hw: 11.4, hTop: 21.0, isBigToe: true },
      // 2. Second Toe — snug 0.5 mm crease next to hallux
      { dxBase: -7.2, dxTip: -6.8, zBase: ankleZ + 139.0, zTip: toeZTipMax - 5.0, hw: 6.7, hTop: 17.0 },
      // 3. Third Toe
      { dxBase: 6.2, dxTip: 6.6, zBase: ankleZ + 133.0, zTip: toeZTipMax - 15.0, hw: 6.2, hTop: 15.5 },
      // 4. Fourth Toe
      { dxBase: 18.5, dxTip: 19.0, zBase: ankleZ + 126.0, zTip: toeZTipMax - 26.0, hw: 5.6, hTop: 14.0 },
      // 5. Little Toe (Pinky) — compact, naturally tucked along the diagonal forefoot curve (ZERO web fold!)
      { dxBase: 29.7, dxTip: 30.2, zBase: ankleZ + 121.0, zTip: toeZTipMax - 38.0, hw: 5.2, hTop: 12.2 },
    ];

    const toeBaseHexes: SculptPt3[][] = [];
    const toeMids: Array<{ center: Vec3; hex: SculptPt3[] }> = [];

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
      const tBase = mkToeHex(0.0, 0.98, 1.02, false);
      tBase.hex[0] = sp(tBase.hex[0].p[0], tBase.hex[0].p[1], tBase.hex[0].p[2] - 1.3);
      tBase.hex[1] = sp(tBase.hex[1].p[0], tBase.hex[1].p[1], tBase.hex[1].p[2] - 1.3);
      // Only push interdigital web sides forward; keep outer medial (hallux hex[2]) and outer lateral (pinky hex[5]) flush!
      tBase.hex[2] = sp(tBase.hex[2].p[0], tBase.hex[2].p[1], tBase.hex[2].p[2] + (ti === 0 ? -0.8 : 1.0));
      tBase.hex[5] = sp(tBase.hex[5].p[0], tBase.hex[5].p[1], tBase.hex[5].p[2] + (ti === 4 ? -0.8 : 1.0));
      tBase.hex[3] = sp(tBase.hex[3].p[0], 0.0, tBase.hex[3].p[2] - 0.9, true);
      tBase.hex[4] = sp(tBase.hex[4].p[0], 0.0, tBase.hex[4].p[2] - 0.9, true);

      const tMid = mkToeHex(0.42, 0.95, 0.95, false);
      tMid.hex[3] = sp(tMid.hex[3].p[0], 0.0, tMid.hex[3].p[2], true);
      tMid.hex[4] = sp(tMid.hex[4].p[0], 0.0, tMid.hex[4].p[2], true);

      toeBaseHexes.push(tBase.hex);
      toeMids.push(tMid);
    }

    for (let ti = 4; ti >= 1; ti--) {
      const hLat = toeBaseHexes[ti];
      const hMed = toeBaseHexes[ti - 1];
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
    b.paintStepContourBand(footBall8, toeLoop22, cFootBall, [sgn * ballCx, 10.5, ankleZ + 126.0], GRP_FOOT);

    // ALL 5 TOES PER FOOT (10 TOES TOTAL) WITH INTEGRATED U-CONTOUR RECESSED TOENAILS + DEEP BIG-TOENAIL!
    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const basePos: Vec3 = [sgn * (ankleCx + ts.dxBase), ts.hTop * 0.50, ts.zBase];
      b.paintClosedContourBand(toeBaseHexes[ti], toeMids[ti].hex, basePos, toeMids[ti].center, GRP_FOOT);

      const tipPos: Vec3 = [sgn * (ankleCx + ts.dxTip), ts.hTop * 0.36, ts.zTip];
      const hMid = ts.hTop * 0.95;
      const cyMid = Math.max(4.4, hMid * 0.50);
      buildIntegratedUNailDistalPhalanx(b, {
        group: GRP_FOOT,
        shaftHex6: toeMids[ti].hex,
        pStart: toeMids[ti].center,
        pTip: tipPos,
        axisSide: [-sgn, 0, 0],
        axisDorsal: [0, 1, 0],
        baseHalfW: ts.hw * 0.95,
        baseHalfDors: hMid - cyMid,
        baseHalfPalm: Math.max(0.5, cyMid - 0.1),
        isToe: true,
        isBigToe: ts.isBigToe,
        groundFloorY: 0.0,
      });
    }
  }

  return remeshManifoldBodyAdaptive(
    b.tris,
    (p, grp) => {
      if (grp === GRP_HAND) return Math.abs(p[0]) > 440 ? 3.5 : 5.6;
      if (grp === GRP_FOOT) return p[2] > 55 ? 3.4 : 7.2;
      if (grp === GRP_ARM) {
        if (Math.abs(p[0]) < 210 && p[1] > 1220) return 8.8;
        if (Math.hypot(Math.abs(p[0]) - M.elbowPt[0], p[1] - M.elbowPt[1]) < 54) return 9.4;
        return 12.2;
      }
      if (grp === GRP_LEG) {
        if (p[1] > 740) return 12.0;
        if (Math.abs(p[1] - 472) < 56) return 10.8;
        return 14.5;
      }
      if (p[1] > 1230 && Math.abs(p[0]) > 86) return 8.8;
      return 14.5;
    },
    2,
    0.09,
    KIRA_NECK_WELD_Y_MM,
  );
}

export const _kiraBodyRefs = [clamp01, hexLin, mixRgb, smoothstep].length;
