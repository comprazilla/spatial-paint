import * as THREE from 'three';
import { SORA_P3D_PALETTE } from './soraPintura3DLandmarker';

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
// 1. CALIBRATED C² SAGITTAL PROFILE FROM SORA'S REAL 3-VIEW SHEETS
//    (`sora_datasheet_3views_1797003051879.jpg` middle 90° bald profile +
//     `sora_hair_headsheet_3views_1797003054452.jpg`: full teardrop anime bust,
//     flat toned midriff, deep lumbar lordosis S-curve, full rounded glutes)
// ============================================================================
export interface SoraV12SagittalSample {
  /** Sagittal spine/limb midline Z (mm) */
  zCenter: number;
  /** Base anterior half-depth along X=0 / sternum / shin (mm, before twin bust mound offset) */
  halfFront: number;
  /** Base posterior half-depth along X=0 / scapula / calf (mm, before twin glute mound offset) */
  halfBack: number;
  /** Additional anterior projection on twin breast mounds (`|X| ≈ 44..56 mm`) */
  bustMoundAdd: number;
  /** Sternum cleavage valley recess at `X = 0` across bust zone */
  sternumValleyDip: number;
  /** Additional posterior projection on twin gluteal mounds (`|X| ≈ 50..68 mm`) */
  gluteMoundAdd: number;
}

/**
 * Piecewise Hermite C¹/C² control table `[yMm, zFrontMid, zBackMid]` calibrated directly
 * to Sora's real 90° side profile (`sora_datasheet_3views_1797003051879.jpg` middle panel):
 *  - Plumb line `Z = 0` passes through ear canal (`Z ≈ -4`), neck (`+1`), hip (`-2`), and ankle (`-4`).
 *  - Neck collar at `Y = 1384 mm` sits at `Z_front = +30.0, Z_back = -28.0` (`zCenter = +1.0`)
 *    and flows cleanly into clavicle (`Y = 1364: +38.5 / -38.5`), upper chest (`Y = 1316: +54.5 / -56.5`),
 *    and solid 3D ribcage (`Y = 1244: sternum +68.0 / scapula -64.0`, with twin teardrop anime breasts
 *    projecting +38 mm forward to `Z_apex = +106.0 mm` — +52 mm ahead of the toned midriff!).
 *  - Crisp rounded lower breast pole (`Y = 1212 -> 1188`) tucking into inframammary crease (`+54.5 mm`),
 *    slender flat midriff (`Y = 1130..1030: +53.5..+56.5 mm`), deep graceful lumbar lordosis (`Y = 1072: -41.0 mm`),
 *    and full rounded sculpted glutes (`Y = 908: pelvis midline -76.0, twin glute peaks -95.5 mm` — a 54.5 mm S-curve!).
 */
const V12_SAGITTAL_TABLE: ReadonlyArray<readonly [number, number, number]> = [
  [60, 26.0, -32.0],
  [88, 24.5, -28.5],
  [145, 25.5, -30.5],
  [225, 30.0, -38.0],
  [345, 36.5, -56.5], // Sculpted calf gastrocnemius curve
  [442, 40.5, -41.0],
  [492, 45.5, -38.0], // Patella knee & popliteal hollow
  [560, 50.0, -45.0],
  [665, 57.5, -56.5], // Mid-thigh quadriceps & hamstring fullness
  [775, 61.5, -65.5],
  [845, 59.5, -69.5], // Sub-gluteal fold / upper thigh root
  [885, 58.0, -74.5],
  [916, 57.2, -76.0], // Pelvis / glute max station (twin glute mounds reach -95.5 mm!)
  [975, 56.8, -64.0],
  [1025, 55.8, -49.5], // Iliac / lower abdomen soft curve
  [1074, 53.6, -41.0], // Slender waist & deep graceful lumbar lordosis hollow!
  [1135, 53.8, -46.5], // Toned upper midriff
  [1188, 54.8, -54.5], // Crisp inframammary underbust crease
  [1214, 62.5, -59.5], // Lower breast pole rounding
  [1242, 68.0, -64.0], // Bust apex station (sternum +68.0, twin teardrop mounds +106.0 mm!)
  [1284, 61.5, -63.5], // Upper breast slope (graceful C² ramp from clavicle)
  [1326, 51.5, -56.5], // Upper pectoral / sub-clavicular ramp
  [1366, 38.5, -39.5], // Clavicle & suprasternal notch
  [1384, 30.0, -28.0], // Shared Head-Body Weld Collar (`zCenter = +1.0 mm`)
  [1412, 26.5, -26.5], // Mid-cervical slender C-curve
  [1438, 25.0, -26.0], // Submental throat junction -> chin (`+64 mm`)
];

function sampleCatmullTable(yMm: number): { zFront: number; zBack: number } {
  const tbl = V12_SAGITTAL_TABLE;
  const n = tbl.length;
  if (yMm <= tbl[0][0]) return { zFront: tbl[0][1], zBack: tbl[0][2] };
  if (yMm >= tbl[n - 1][0]) return { zFront: tbl[n - 1][1], zBack: tbl[n - 1][2] };

  let i = 0;
  while (i < n - 2 && tbl[i + 1][0] < yMm) i++;

  const p0 = tbl[Math.max(0, i - 1)];
  const p1 = tbl[i];
  const p2 = tbl[i + 1];
  const p3 = tbl[Math.min(n - 1, i + 2)];

  const span = Math.max(1e-4, p2[0] - p1[0]);
  const u = clamp01((yMm - p1[0]) / span);
  const u2 = u * u;
  const u3 = u2 * u;

  // Monotone-safe Centripetal/Hermite tangents so bust & underbust never overshoot
  const evalCol = (col: 1 | 2): number => {
    const m1 =
      ((p2[col] - p1[col]) / span +
        (p1[col] - p0[col]) / Math.max(1, p1[0] - p0[0])) *
      0.5 *
      span;
    const m2 =
      ((p3[col] - p2[col]) / Math.max(1, p3[0] - p2[0]) +
        (p2[col] - p1[col]) / span) *
      0.5 *
      span;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    return h00 * p1[col] + h10 * m1 + h01 * p2[col] + h11 * m2;
  };

  return { zFront: evalCol(1), zBack: evalCol(2) };
}

export function evalSoraV12SagittalProfileMm(yMm: number): SoraV12SagittalSample {
  const { zFront, zBack } = sampleCatmullTable(yMm);
  const zCenter = (zFront + zBack) * 0.5;
  const halfDepth = Math.max(18.0, (zFront - zBack) * 0.5);

  // Full teardrop anime breast mound envelope matching Sora's middle 90° bald profile:
  // gradual upper slope (`sigmaUp = 62 mm` up toward clavicle) and full rounded lower pole
  // (`sigmaDown = 32 mm`) tucking cleanly into the inframammary crease (`Y = 1184..1192`)!
  const dyBust = yMm - 1236.0;
  const bustSigma = dyBust >= 0 ? 62.0 : 32.0;
  const bustEnv =
    yMm > 1172 && yMm < 1362
      ? Math.exp(-(dyBust * dyBust) / (bustSigma * bustSigma)) *
        smoothstep(1172, 1192, yMm) *
        smoothstep(1362, 1318, yMm)
      : 0;

  // Full rounded gluteal twin mound envelope (`Y = 832..1015`, lush lifted peak at `Y = 910`)
  const dyGlute = yMm - 910.0;
  const gluteSigma = dyGlute >= 0 ? 62.0 : 48.0;
  const gluteEnv =
    yMm > 828 && yMm < 1025
      ? Math.exp(-(dyGlute * dyGlute) / (gluteSigma * gluteSigma)) *
        smoothstep(828, 850, yMm)
      : 0;

  return {
    zCenter,
    halfFront: halfDepth,
    halfBack: halfDepth,
    bustMoundAdd: bustEnv * 38.0, // Twin teardrop breast mounds project to +68 + 38 = +106 mm (+52 mm over midriff!)
    sternumValleyDip: bustEnv * 7.8,
    gluteMoundAdd: gluteEnv * 19.5, // Twin sculpted glutes project to -76 - 19.5 = -95.5 mm!
  };
}

/**
 * Exact shared 8-point Half-Neck Weld Collar at `Y = 1384.0 mm` (`sgn = -1` Left, `+1` Right).
 * Both `headFace` (bottom collar of neck) and `bodySkin` (top open collar of torso) use these
 * EXACT 3D coordinates `[x, y, z]` and shared analytical collar normal, guaranteeing a 0.00 mm
 * geometric weld, 0 normal step, and 0 color seam!
 */
export const SORA_V12_NECK_WELD_Y_MM = 1384.0;

export function getSoraV12SharedNeckCollarCoords8(sgn: -1 | 1): [
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
  Vec3,
] {
  const y = SORA_V12_NECK_WELD_Y_MM;
  const side = evalSoraV12SagittalProfileMm(y);
  const zC = side.zCenter; // +1.0 mm
  const hF = side.halfFront; // 29.0 mm -> Z_front = +30.0 mm
  const hB = side.halfBack; // 29.0 mm -> Z_back  = -28.0 mm
  const hw = 32.5; // Slender anime female neck base half-width (total width 65 mm)

  return [
    [0, y, zC + hF * 0.98], // 0: Anterior throat midline (suprasternal entrance)
    [sgn * hw * 0.42, y, zC + hF * 0.95], // 1: SCM medial ridge
    [sgn * hw * 0.80, y, zC + hF * 0.72], // 2: SCM anterolateral
    [sgn * hw * 1.00, y, zC + hF * 0.32], // 3: Lateral neck anterior wall
    [sgn * hw * 0.99, y, zC - hB * 0.34], // 4: Lateral neck posterior wall
    [sgn * hw * 0.78, y, zC - hB * 0.76], // 5: Posterolateral trapezius slope
    [sgn * hw * 0.40, y, zC - hB * 0.98], // 6: Paraspinal neck back
    [0, y, zC - hB * 0.94], // 7: Posterior cervical midline
  ];
}

/**
 * Shared analytical smooth normal for vertices on the neck weld collar (`Y ∈ [1382.5, 1385.5]`),
 * tilting slightly upward-forward (`ny = +0.16`) along the clavicular-cervical C-curve so
 * `headFace` and `bodySkin` have identical lighting across the join!
 */
export function evalSoraV12SharedNeckCollarNormal(xMm: number, zMm: number): Vec3 {
  const zC = 1.0;
  const rx = 32.5;
  const rz = 29.0;
  return vNorm([xMm / (rx * rx), 0.0058, (zMm - zC) / (rz * rz)]);
}

// ============================================================================
// 2. DEDICATED CALIBRATED SORA V1.2 HEAD, CLEAN ANIME FACE, CONCAVE FOLLOW-ME
//    GOLDEN-AMBER EYES, SCULPTED 3D EARS & SEAMLESS WELDED NECK
// ============================================================================

/**
 * Pure constant 16-point unit polygon table `[ux, uy]` (octadec/hexadecagon directions)
 * for the concave Follow-Me anime iris/pupil/sclera dish & glassy catchlights —
 * ZERO `Math.sin` / `Math.cos` / `2 * Math.PI` ring loops!
 */
const UNIT_POLYGON_16: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.9238795, 0.3826834],
  [0.7071068, 0.7071068],
  [0.3826834, 0.9238795],
  [0.0, 1.0],
  [-0.3826834, 0.9238795],
  [-0.7071068, 0.7071068],
  [-0.9238795, 0.3826834],
  [-1.0, 0.0],
  [-0.9238795, -0.3826834],
  [-0.7071068, -0.7071068],
  [-0.3826834, -0.9238795],
  [0.0, -1.0],
  [0.3826834, -0.9238795],
  [0.7071068, -0.7071068],
  [0.9238795, -0.3826834],
];

const UNIT_OCTAGON_8: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.7071068, 0.7071068],
  [0.0, 1.0],
  [-0.7071068, 0.7071068],
  [-1.0, 0.0],
  [-0.7071068, -0.7071068],
  [0.0, -1.0],
  [0.7071068, -0.7071068],
];

interface HeadRigWeights {
  sideSign?: number;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: number;
  mouthCavityDepth?: number;
  upperLidWeight?: number;
  lowerLidWeight?: number;
  irisTrackWeight?: number;
}

interface HeadPt {
  p: Vec3;
  w: HeadRigWeights;
  pin?: boolean;
}

interface RawV12HeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: HeadRigWeights;
  wb: HeadRigWeights;
  wc: HeadRigWeights;
  pinA?: boolean;
  pinB?: boolean;
  pinC?: boolean;
  hex: string;
  zone: number; // 0: face, 1: eye/lash, 2: cranium, 3: ear, 4: neck, 5: oral
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

function hpt(
  x: number,
  y: number,
  z: number,
  w: HeadRigWeights = {},
  pin = false,
): HeadPt {
  return { p: [x, y, z], w, pin };
}

function lerpHeadWeights(a: HeadRigWeights, b: HeadRigWeights, t: number): HeadRigWeights {
  const lv = (va?: number, vb?: number) => {
    const x = (va ?? 0) * (1 - t) + (vb ?? 0) * t;
    return Math.abs(x) < 1e-4 ? undefined : x;
  };
  return {
    sideSign: Math.abs(a.sideSign ?? 0) >= Math.abs(b.sideSign ?? 0) ? a.sideSign : b.sideSign,
    jawWeight: lv(a.jawWeight, b.jawWeight),
    upperLipWeight: lv(a.upperLipWeight, b.upperLipWeight),
    lowerLipWeight: lv(a.lowerLipWeight, b.lowerLipWeight),
    mouthCornerSide: lv(a.mouthCornerSide, b.mouthCornerSide),
    mouthCavityDepth: lv(a.mouthCavityDepth, b.mouthCavityDepth),
    upperLidWeight: lv(a.upperLidWeight, b.upperLidWeight),
    lowerLidWeight: lv(a.lowerLidWeight, b.lowerLidWeight),
    irisTrackWeight: lv(a.irisTrackWeight, b.irisTrackWeight),
  };
}

function createV12HeadBuilder() {
  const tris: RawV12HeadTri[] = [];

  const paintTri = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    },
  ) => {
    const cross = vCross(vSub(B.p, A.p), vSub(C.p, A.p));
    if (Math.hypot(cross[0], cross[1], cross[2]) < 1e-5) return;
    const flip = vDot(cross, outHint) < 0;
    const pB = flip ? C : B;
    const pC = flip ? B : C;
    tris.push({
      a: [A.p[0], A.p[1], A.p[2]],
      b: [pB.p[0], pB.p[1], pB.p[2]],
      c: [pC.p[0], pC.p[1], pC.p[2]],
      wa: { ...A.w },
      wb: { ...pB.w },
      wc: { ...pC.w },
      pinA: A.pin,
      pinB: pB.pin,
      pinC: pC.pin,
      hex,
      zone,
      isBrow: opts?.isBrow,
      isSocket: opts?.isSocket,
      isLip: opts?.isLip,
      noRemesh: opts?.noRemesh,
    });
  };

  const paintFacet = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    D: HeadPt,
    hex1: string,
    hex2: string,
    zone: number,
    diagAC: boolean,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    },
  ) => {
    if (diagAC) {
      paintTri(A, B, C, hex1, zone, outHint, opts);
      paintTri(A, C, D, hex2, zone, outHint, opts);
    } else {
      paintTri(A, B, D, hex1, zone, outHint, opts);
      paintTri(B, C, D, hex2, zone, outHint, opts);
    }
  };

  return { tris, paintTri, paintFacet };
}

function evalV12HeadTargetEdgeMm(
  p: Vec3,
  w: HeadRigWeights,
  zone: number,
  isSocket: boolean,
  isLip: boolean,
): number {
  if (isSocket || isLip || (w.upperLidWeight ?? 0) > 0.15) return 3.8;
  if (zone === 3) return 4.6; // Sculpted 3D ear
  const ax = Math.abs(p[0]);
  // Fine triangles around nose, lips, eyes, and V-jawline
  if (zone === 0) {
    if (ax < 22 && p[1] > 1460 && p[1] < 1540 && p[2] > 52) return 4.4;
    if (p[1] < 1585 && p[2] > 28) return 6.4;
    return 8.5;
  }
  if (zone === 4) return 8.2; // Slender neck
  return 11.8; // Oval cranial dome
}

function remeshV12HeadShell(rawTris: RawV12HeadTri[], iterations = 3): RawV12HeadTri[] {
  const remeshInput: RawV12HeadTri[] = [];
  const passthrough: RawV12HeadTri[] = [];
  for (let i = 0; i < rawTris.length; i++) {
    if (rawTris[i].noRemesh) passthrough.push(rawTris[i]);
    else remeshInput.push(rawTris[i]);
  }
  if (remeshInput.length === 0) return passthrough;

  interface HVert {
    p: Vec3;
    w: HeadRigWeights;
    zone: number;
    pin: boolean;
    isSeam: boolean;
    isCorner: boolean;
    isSocket: boolean;
  }
  interface HTri {
    a: number;
    b: number;
    c: number;
    hex: string;
    zone: number;
    isBrow?: boolean;
    isSocket?: boolean;
    isLip?: boolean;
    dead?: boolean;
  }

  const verts: HVert[] = [];
  const tris: HTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddV = (
    p: Vec3,
    w: HeadRigWeights,
    zone: number,
    pin: boolean,
    isSocket: boolean,
    isLip: boolean,
  ): number => {
    // Keep upper and lower lip seam separable when jaw/lips open during `Falar`!
    const lipTag =
      w.mouthCornerSide
        ? 0
        : (w.upperLipWeight ?? 0) > 0.86 && (w.lowerLipWeight ?? 0) < 0.1
          ? 1
          : (w.lowerLipWeight ?? 0) > 0.86 && (w.upperLipWeight ?? 0) < 0.1
            ? 2
            : 0;
    const key = `${lipTag}:${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const ex = vMap.get(key);
    if (ex !== undefined) {
      const ev = verts[ex];
      ev.w = {
        sideSign: ev.w.sideSign || w.sideSign,
        jawWeight: Math.max(ev.w.jawWeight ?? 0, w.jawWeight ?? 0) || undefined,
        upperLipWeight: Math.max(ev.w.upperLipWeight ?? 0, w.upperLipWeight ?? 0) || undefined,
        lowerLipWeight: Math.max(ev.w.lowerLipWeight ?? 0, w.lowerLipWeight ?? 0) || undefined,
        mouthCornerSide: ev.w.mouthCornerSide || w.mouthCornerSide,
        mouthCavityDepth: Math.max(ev.w.mouthCavityDepth ?? 0, w.mouthCavityDepth ?? 0) || undefined,
        upperLidWeight: Math.max(ev.w.upperLidWeight ?? 0, w.upperLidWeight ?? 0) || undefined,
        lowerLidWeight: Math.max(ev.w.lowerLidWeight ?? 0, w.lowerLidWeight ?? 0) || undefined,
        irisTrackWeight: Math.max(ev.w.irisTrackWeight ?? 0, w.irisTrackWeight ?? 0) || undefined,
      };
      if (pin || isSocket || isLip) ev.pin = true;
      if (isSocket) ev.isSocket = true;
      return ex;
    }
    const isNoseTip = zone === 0 && Math.abs(p[0]) < 13 && p[1] > 1498 && p[1] < 1532 && p[2] > 64;
    const lockFeature =
      pin ||
      isSocket ||
      isLip ||
      zone === 3 ||
      isNoseTip ||
      (w.upperLidWeight ?? 0) > 0.18 ||
      (w.upperLipWeight ?? 0) > 0.25 ||
      (w.lowerLipWeight ?? 0) > 0.25 ||
      Boolean(w.mouthCornerSide);

    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      w: { ...w },
      zone,
      pin: lockFeature,
      isSeam: false,
      isCorner: false,
      isSocket,
    });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < remeshInput.length; i++) {
    const tr = remeshInput[i];
    const a = getOrAddV(tr.a, tr.wa, tr.zone, Boolean(tr.pinA), Boolean(tr.isSocket), Boolean(tr.isLip));
    const b = getOrAddV(tr.b, tr.wb, tr.zone, Boolean(tr.pinB), Boolean(tr.isSocket), Boolean(tr.isLip));
    const c = getOrAddV(tr.c, tr.wc, tr.zone, Boolean(tr.pinC), Boolean(tr.isSocket), Boolean(tr.isLip));
    if (a === b || b === c || c === a) continue;
    tris.push({
      a,
      b,
      c,
      hex: tr.hex,
      zone: tr.zone,
      isBrow: tr.isBrow,
      isSocket: tr.isSocket,
      isLip: tr.isLip,
    });
  }

  const analyze = () => {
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
      if (!t.isSocket) {
        for (const iv of [t.a, t.b, t.c]) {
          vNorms[iv][0] += wn[0];
          vNorms[iv][1] += wn[1];
          vNorms[iv][2] += wn[2];
        }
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
        // Smooth seamlessly across Face (0) <-> Cranium (2) <-> Submental/Neck (4)!
        const smoothSkinJoin =
          (t0.zone === 0 || t0.zone === 2 || t0.zone === 4) &&
          (t1.zone === 0 || t1.zone === 2 || t1.zone === 4);
        if (
          (!smoothSkinJoin && t0.zone !== t1.zone) ||
          Boolean(t0.isSocket) !== Boolean(t1.isSocket) ||
          Boolean(t0.isBrow) !== Boolean(t1.isBrow) ||
          Boolean(t0.isLip) !== Boolean(t1.isLip)
        ) {
          seam = true;
        } else if (t0.zone === 3 && t1.zone === 3) {
          const n0 = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
          const n1 = triUnitNormal(verts[t1.a].p, verts[t1.b].p, verts[t1.c].p);
          if (vDot(n0, n1) < 0.35) seam = true;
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
    // Pass A: Manifold PN-Hermite Edge Split (all 7 masks -> zero T-junctions)
    {
      const { edgeTris, vNorms, seamEdges } = analyze();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((list, key) => {
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const pu = verts[u].p;
        const pv = verts[v].p;
        // Keep the bottom neck weld collar (`Y = 1384 mm`) at exact 1:1 vertex parity with `bodySkin`
        // on iter 0..1, or split identically if targetEdgeMm matches! Actually `bodySkin` uses target=13.5mm
        // on torso so 8-pt half-collar edges (~13..15mm) don't split! Let's never split pinned weld collar edges!
        if (
          verts[u].pin &&
          verts[v].pin &&
          Math.abs(pu[1] - SORA_V12_NECK_WELD_Y_MM) < 0.25 &&
          Math.abs(pv[1] - SORA_V12_NECK_WELD_Y_MM) < 0.25
        ) {
          return;
        }

        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const midP: Vec3 = [
          (pu[0] + pv[0]) * 0.5,
          (pu[1] + pv[1]) * 0.5,
          (pu[2] + pv[2]) * 0.5,
        ];
        const midW = lerpHeadWeights(verts[u].w, verts[v].w, 0.5);
        const zone = Math.min(verts[u].zone, verts[v].zone);
        const isLipEdge = list.some((ti) => Boolean(tris[ti].isLip));
        const target = evalV12HeadTargetEdgeMm(
          midP,
          midW,
          zone,
          verts[u].isSocket || verts[v].isSocket,
          isLipEdge,
        );
        if (len <= target * 1.32) return;

        const isHard = seamEdges.has(key) || (verts[u].pin && verts[v].pin);
        const cScale = isHard ? 0.0 : 0.076;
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
          w: midW,
          zone,
          pin: verts[u].pin && verts[v].pin,
          isSeam: seamEdges.has(key),
          isCorner: false,
          isSocket: verts[u].isSocket && verts[v].isSocket,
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
            tris.push({
              a,
              b,
              c,
              hex: t.hex,
              zone: t.zone,
              isBrow: t.isBrow,
              isSocket: t.isSocket,
              isLip: t.isLip,
            });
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

    // Pass B: Winding-Safe Equilateral Edge Flip (ZERO inward-flipped triangles!)
    {
      const { edgeTris, seamEdges } = analyze();
      const flipped = new Set<number>();
      const created = new Set<string>();

      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const i0 = list[0];
        const i1 = list[1];
        if (flipped.has(i0) || flipped.has(i1)) return;
        const t0 = tris[i0];
        const t1 = tris[i1];
        if (
          t0.dead ||
          t1.dead ||
          Boolean(t0.isBrow) !== Boolean(t1.isBrow) ||
          Boolean(t0.isLip) !== Boolean(t1.isLip) ||
          Boolean(t0.isSocket) !== Boolean(t1.isSocket)
        ) {
          return;
        }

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

        const qBefore = Math.min(
          triEquilateralQuality(pu, pv, p0),
          triEquilateralQuality(pv, pu, p1),
        );
        const qAfter = Math.min(
          triEquilateralQuality(p0, p1, pu),
          triEquilateralQuality(p1, p0, pv),
        );
        if (qAfter <= qBefore + 0.06) return;

        const uBeforeV =
          (t0.a === u && t0.b === v) ||
          (t0.b === u && t0.c === v) ||
          (t0.c === u && t0.a === v);
        // Winding-preserving flip formula (`a0 = uBeforeV ? opp1 : opp0`)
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

    // Pass C: Tangential + Gentle Organic Cranial/Cheek Fairing (preserves V-jaw, nose, lips, eyes & weld collar!)
    {
      const { vNorms, seamEdges } = analyze();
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
        if (v.pin || v.isSeam || v.isCorner || v.isSocket || cnt[vi] < 3) continue;
        const midline = Math.abs(v.p[0]) < 0.14;
        const dx = sumX[vi] / cnt[vi] - v.p[0];
        const dy = sumY[vi] / cnt[vi] - v.p[1];
        const dz = sumZ[vi] / cnt[vi] - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];
        const tangW = 0.40;
        const normW = v.zone === 2 ? 0.14 : 0.08;
        v.p[0] = midline ? 0 : v.p[0] + tx * tangW + n[0] * dotN * normW;
        v.p[1] += ty * tangW + n[1] * dotN * normW;
        v.p[2] += tz * tangW + n[2] * dotN * normW;
      }
    }
  }

  const out: RawV12HeadTri[] = [];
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
      wa: { ...va.w },
      wb: { ...vb.w },
      wc: { ...vc.w },
      hex: t.hex,
      zone: t.zone,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }
  return out.concat(passthrough);
}

export interface BuiltSoraV12HeadResult {
  geometry: THREE.BufferGeometry;
  evalSkullFrontZ: (xMm: number, yMm: number) => number;
  evalSkullBackZ: (xMm: number, yMm: number) => number;
}

/**
 * Builds Sora v1.2's dedicated True 3D Head, Clean Anime Face, Concave Follow-Me Golden-Amber Eyes,
 * Visible Sculpted 3D Ears, and Seamless Welded Neck Collar (`Y = 1384.0 mm`), calibrated directly
 * to `src/assets/images/genshin_vpose_side_1796651268247.jpg` + `sora_hair_headsheet_3views_1797003054452.jpg`:
 *  - Uniform luminous skin palette harmonized 1:1 with `bodySkin` (ZERO airbrush blotches on face!);
 *  - Crisp V-taper anime jawline & chin (`Y = 1445.5, Z = +56.5 mm`), delicate nose (`Y = 1511.5, Z = +79.5 mm`),
 *    gentle lips (`Y = 1478.0, Z = +63.5 mm`), forehead (`Z = +62.5 mm`), full oval occiput (`Z = -75.5 mm`);
 *  - Sculpted 3D ears (`|X| = 72..83.5 mm, Y = 1491..1551 mm, Z = -20..+2 mm`) cleanly exposed in 90° profile;
 *  - Exact 8-point bilateral neck collar weld at `Y = 1384.0 mm` matching `getSoraV12SharedNeckCollarCoords8(sgn)`!
 */
export function buildSoraV12CalibratedHeadAndNeck(): BuiltSoraV12HeadResult {
  const b = createV12HeadBuilder();

  // Harmonized 1:1 with `SORA_P3D_PALETTE` bodySkin so face <-> neck <-> chest have zero color mismatch!
  const PAL = {
    skinBase: SORA_P3D_PALETTE.skinBase, // '#fbe2d1'
    skinLit: SORA_P3D_PALETTE.skinLit, // '#fff0e4'
    skinWarm: '#f6d5c1', // Subtle 3% warm transition (NO dark blotches!)
    skinShadow: SORA_P3D_PALETTE.skinShade, // '#e8bfa8'
    skinUnderChin: '#dfaf97',
    earConcha: '#e4b39b',
    earDeep: '#d49d85',
    lipUpper: '#e69788',
    lipLower: '#f0aba0',
    lipSeam: '#8c433e',
    oralDark: '#4a1b20',
    oralMid: '#7c2e34',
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
    irisTopDark: SORA_P3D_PALETTE.irisUmberTop, // '#4e2a0e'
    irisMid: SORA_P3D_PALETTE.irisAmberMid, // '#c8831c'
    irisBright: '#e8a938',
    irisGlow: SORA_P3D_PALETTE.irisGoldBright, // '#f6cf58'
    catchlight: '#ffffff',
    catchlightWarm: '#fff7dc',
  };

  // Calibrated 1:1 to Sora's real 3-view head sheets (`sora_datasheet_3views` + `sora_hair_headsheet_3views`):
  //  - True wide rounded anime cranium (`|X| = 84..86 mm`, total width ~170 mm — NOT narrow egg!)
  //  - True deep rounded bald side profile (`Z_forehead = +71 mm`, `Z_nose = +88.5 mm`, `Z_occiput = -99 mm`,
  //    total skull depth ~170 mm front-to-back, ~187.5 mm nose-to-occiput!)
  //  - Large, expressive wide-set golden-amber anime eyes (`|X| = 46.2 mm`, `Y = 1548 mm`, width ~37 mm!)
  //  - Soft cute anime cheeks tapering smoothly into gentle V-chin (`Y = 1444 mm`, `Z = +63 mm`)
  const OX = 1.21;
  const OY_ORIGIN = 1505.5;
  const SY_FACE = 1.35;
  const SY_CRANIUM = 1.38;
  const OZ_ORIGIN = 1.5;
  const SZ_FRONT = 1.18;
  const SZ_BACK = 1.30;
  const SZ = SZ_FRONT;

  const mapPt = (
    lx: number,
    ly: number,
    lz: number,
    w: HeadRigWeights = {},
    pin = false,
  ): HeadPt => {
    const sy = ly >= 0 ? SY_CRANIUM : SY_FACE;
    const sz = lz >= 0 ? SZ_FRONT : SZ_BACK;
    return hpt(lx * OX, OY_ORIGIN + ly * sy, OZ_ORIGIN + lz * sz, w, pin);
  };

  const zHairline = 54.0;
  const zForehead = 59.5;
  const zGlabella = 58.0;
  const zNoseTip = 73.8;
  const zLips = 60.0;
  const zChin = 54.2;
  const zThroat = 20.5;
  const zCrownTop = -5.5;
  const zParietal = -44.5;
  const zOcciputHi = -70.0;
  const zOcciput = -77.5;
  const zOcciputLo = -66.5;
  const zSubOcciput = -43.0;
  const zNape = -21.5;
  const zEarBase = -7.5;

  // Central facial spine (`X = 0`)
  const pHairlineMid = mapPt(0, 108, zHairline);
  const pForeheadMid = mapPt(0, 79, zForehead);
  const pBrowCenter = mapPt(0, 54, zGlabella + 1.0);
  const pNoseRadix = mapPt(0, 38, zGlabella - 1.5);
  const pNoseBridge = mapPt(0, 21, lerp(zGlabella, zNoseTip, 0.44));
  const pNoseTip = mapPt(0, 6.2, zNoseTip, {}, true);
  const pNoseUnderTip = mapPt(0, 2.2, zNoseTip - 5.2);
  const pNoseBase = mapPt(0, -2.2, zLips + 2.2);
  const pPhiltrum = mapPt(0, -10.6, zLips + 0.9, { upperLipWeight: 0.25 });

  // Articulated 3D anime mouth (`X = 0`)
  const pCupidMid = mapPt(0, -15.6, zLips + 2.0, { upperLipWeight: 0.85 }, true);
  const pMouthSeamUp = mapPt(0, -19.0, zLips + 1.5, { upperLipWeight: 1.0 }, true);
  const pMouthSeamLo = mapPt(0, -19.4, zLips + 1.3, { lowerLipWeight: 1.0, jawWeight: 0.72 }, true);
  const pLipLoMid = mapPt(0, -23.0, zLips + 1.0, { lowerLipWeight: 0.85, jawWeight: 0.85 }, true);
  const pSubLabial = mapPt(0, -28.0, zChin - 1.4, { jawWeight: 0.92 });
  const pChinFront = mapPt(0, -34.2, zChin + 1.2, { jawWeight: 0.98 });
  const pChinTip = mapPt(0, -42.0, zChin - 2.6, { jawWeight: 1.0 });
  const pUnderChin = mapPt(0, -38.5, zChin - 21.0, { jawWeight: 0.52 });

  // Central 360° full round anime cranial spine (`X = 0`)
  const pCrownFront = mapPt(0, 135.0, 31.5);
  const pCrownTop = mapPt(0, 153.5, zCrownTop);
  const pParietalMid = mapPt(0, 136.5, zParietal);
  const pOcciputHiMid = mapPt(0, 98.0, zOcciputHi);
  const pOcciputMid = mapPt(0, 48.0, zOcciput);
  const pOcciputLoMid = mapPt(0, 8.0, zOcciputLo);
  const pSubOcciputMid = mapPt(0, -17.5, zSubOcciput);
  const pNapeMid = mapPt(0, -31.0, zNape);

  // Wide-set large Sora anime eye centers (`38.2 * 1.21 = 46.2 mm` X, `1548 mm` Y!)
  const eyeCenterLocZ = zGlabella - 18.8;
  const eyeCenterLocY = 30.8;
  const eyeCenterLocX = 38.2;

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
    const backHint: Vec3 = [sgn * 0.32, 0.10, -0.92];
    const ecPt = mapPt(sgn * eyeCenterLocX, eyeCenterLocY, eyeCenterLocZ);
    const ec = ecPt.p;

    // Soft rounded anime jawline -> cute fuller cheeks -> wide rounded temples/forehead
    const chinSide = mapPt(sgn * 19.0, -37.0, zChin - 7.5, { jawWeight: 0.96, sideSign: sgn });
    const jawLow = mapPt(sgn * 41.5, -24.5, zChin - 17.5, { jawWeight: 0.82, sideSign: sgn });
    const jawAngle = mapPt(sgn * 59.0, -8.5, zEarBase + 16.5, { jawWeight: 0.50, sideSign: sgn });
    const cheekLow = mapPt(sgn * 67.5, 11.5, zEarBase + 30.0, { jawWeight: 0.20, sideSign: sgn });
    const cheekZygo = mapPt(sgn * 70.5, 29.5, zEarBase + 39.5, { sideSign: sgn });
    const templeLow = mapPt(sgn * 70.8, 49.5, zEarBase + 40.5, { sideSign: sgn });
    const templeHigh = mapPt(sgn * 68.5, 76.5, zEarBase + 42.5, { sideSign: sgn });
    const foreheadCorner = mapPt(sgn * 55.5, 103.0, zHairline - 6.5, { sideSign: sgn });

    const foreheadMidSide = mapPt(
      sgn * 37.5,
      78.5,
      zForehead - 4.0,
      { sideSign: sgn },
    );

    // Sculpted anime eyebrows (wide arched matching Sora's headsheet)
    const browInBot = mapPt(sgn * 20.5, 51.5, zGlabella + 1.0, { sideSign: sgn });
    const browInTop = mapPt(sgn * 21.0, 54.4, zGlabella + 0.9, { sideSign: sgn });
    const browMidBot = mapPt(sgn * 38.2, 55.2, zGlabella - 1.8, { sideSign: sgn });
    const browMidTop = mapPt(sgn * 38.6, 58.0, zGlabella - 2.0, { sideSign: sgn });
    const browArchTop = mapPt(sgn * 53.0, 55.6, zGlabella - 7.2, { sideSign: sgn });
    const browArchBot = mapPt(sgn * 52.0, 53.0, zGlabella - 7.4, { sideSign: sgn });
    const browTail = mapPt(sgn * 61.5, 49.8, zEarBase + 47.0, { sideSign: sgn });

    // Large, expressive almond-round Sora anime eyelid opening (`|X| = 25..68 mm`, taller & wider!)
    const eyeIn = mapPt(sgn * 20.8, 29.0, eyeCenterLocZ + 7.8, { upperLidWeight: 0.12, sideSign: sgn }, true);
    const eyeUpIn = mapPt(sgn * 29.0, 39.8, eyeCenterLocZ + 12.2, { upperLidWeight: 0.85, sideSign: sgn }, true);
    const eyeUpMid = mapPt(sgn * 39.8, 41.4, eyeCenterLocZ + 14.0, { upperLidWeight: 1.0, sideSign: sgn }, true);
    const eyeUpOut = mapPt(sgn * 51.0, 38.6, eyeCenterLocZ + 9.2, { upperLidWeight: 0.85, sideSign: sgn }, true);
    const eyeOut = mapPt(sgn * 56.6, 29.2, eyeCenterLocZ + 0.5, { upperLidWeight: 0.20, sideSign: sgn }, true);
    const eyeWing = mapPt(sgn * 61.6, 33.4, eyeCenterLocZ - 1.5, { upperLidWeight: 0.30, sideSign: sgn }, true);
    const eyeLoOut = mapPt(sgn * 49.8, 21.4, eyeCenterLocZ + 7.8, { lowerLidWeight: 0.70, sideSign: sgn }, true);
    const eyeLoMid = mapPt(sgn * 39.2, 20.0, eyeCenterLocZ + 12.4, { lowerLidWeight: 0.90, sideSign: sgn }, true);
    const eyeLoIn = mapPt(sgn * 28.8, 21.6, eyeCenterLocZ + 10.6, { lowerLidWeight: 0.65, sideSign: sgn }, true);

    const creaseIn = mapPt(sgn * 20.8, 45.2, eyeCenterLocZ + 8.8, { upperLidWeight: 0.36, sideSign: sgn });
    const creaseMid = mapPt(sgn * 39.4, 48.0, eyeCenterLocZ + 11.2, { upperLidWeight: 0.42, sideSign: sgn });
    const creaseOut = mapPt(sgn * 51.5, 45.2, eyeCenterLocZ + 6.4, { upperLidWeight: 0.32, sideSign: sgn });

    const lidFoldIn = mapPt(sgn * 25.0, 42.4, eyeCenterLocZ + 11.4, { upperLidWeight: 0.72, sideSign: sgn });
    const lidFoldMid = mapPt(sgn * 39.6, 44.6, eyeCenterLocZ + 13.0, { upperLidWeight: 0.80, sideSign: sgn });
    const lidFoldOut = mapPt(sgn * 51.2, 41.8, eyeCenterLocZ + 8.6, { upperLidWeight: 0.70, sideSign: sgn });

    const underEyeIn = mapPt(sgn * 28.8, 15.2, eyeCenterLocZ + 12.6, { sideSign: sgn });
    const underEyeMid = mapPt(sgn * 39.2, 13.0, eyeCenterLocZ + 12.8, { sideSign: sgn });
    const underEyeOut = mapPt(sgn * 51.2, 15.8, eyeCenterLocZ + 7.2, { sideSign: sgn });

    // Delicate sculpted 3D anime nose
    const noseSideMid = mapPt(sgn * 6.0, 22.0, lerp(zGlabella, zNoseTip, 0.40) - 3.0, { sideSign: sgn });
    const noseTipSide = mapPt(sgn * 3.3, 6.8, zNoseTip - 3.0, { sideSign: sgn }, true);
    const noseAlarTop = mapPt(sgn * 6.8, 3.0, zLips + 6.4, { sideSign: sgn });
    const noseWing = mapPt(sgn * 8.4, 0.0, zLips + 4.8, { sideSign: sgn });
    const noseNostrilOut = mapPt(sgn * 5.2, -0.8, zLips + 4.8, { sideSign: sgn });
    const noseNostrilDeep = mapPt(sgn * 4.5, 0.2, zLips + 1.8, { sideSign: sgn });

    // Smooth fuller anime cheek & nasolabial transition
    const cheekHi = mapPt(sgn * 43.0, 4.5, zLips - 7.5, { sideSign: sgn });
    const cheekHollow = mapPt(sgn * 46.8, -14.0, zLips - 13.5, { jawWeight: 0.38, sideSign: sgn });
    const nasoLabial = mapPt(sgn * 23.0, -8.5, zLips - 3.2, { sideSign: sgn });

    // Delicate 3D anime lips (soft cute smile)
    const cupidPeak = mapPt(sgn * 4.8, -15.5, zLips + 1.5, { upperLipWeight: 0.90, sideSign: sgn }, true);
    const lipUpSide = mapPt(sgn * 9.8, -17.2, zLips - 1.4, { upperLipWeight: 0.72, sideSign: sgn }, true);
    const mouthCorner = mapPt(
      sgn * 13.6,
      -18.0,
      zLips - 5.6,
      {
        mouthCornerSide: sgn,
        upperLipWeight: 0.42,
        lowerLipWeight: 0.42,
        jawWeight: 0.35,
        sideSign: sgn,
      },
      true,
    );
    const mouthSeamSideUp = mapPt(sgn * 7.4, -18.8, zLips + 0.5, { upperLipWeight: 0.92, sideSign: sgn }, true);
    const mouthSeamSideLo = mapPt(sgn * 7.4, -19.2, zLips + 0.3, { lowerLipWeight: 0.92, jawWeight: 0.68, sideSign: sgn }, true);
    const lipLoSide = mapPt(sgn * 9.0, -21.8, zLips - 2.0, { lowerLipWeight: 0.76, jawWeight: 0.80, sideSign: sgn }, true);
    const chinMidSide = mapPt(sgn * 11.8, -32.8, zChin - 2.8, { jawWeight: 0.94, sideSign: sgn });

    // 1A. Clean luminous forehead & brow ridge
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, PAL.skinBase, PAL.skinWarm, 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, PAL.skinBase, 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, PAL.skinBase, 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);

    // 1B. Sculpted eyebrows
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, PAL.inkBrow, PAL.inkBrow, 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, PAL.inkBrow, PAL.inkDark, 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, PAL.inkDark, 0, outHint, { isBrow: true });

    // Glabella & supraorbital skin (uniform clean skinBase — zero blotches!)
    b.paintTri(pBrowCenter, browInTop, browInBot, PAL.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, PAL.skinBase, 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);

    // 1C. Upper eyelid 2-level fold + sealed orbital socket
    b.paintTri(pNoseRadix, browInBot, creaseIn, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, PAL.skinWarm, PAL.skinWarm, 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, PAL.skinWarm, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, PAL.skinWarm, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, PAL.skinBase, 0, outHint);

    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      hpt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.14 : 0.08),
        lerp(lp.p[1], ec[1], 0.08),
        lp.p[2] - 8.8,
        lp.w,
        true,
      ),
    );
    const sockBackApex = hpt(ec[0], ec[1], ec[2] - 13.0, { sideSign: sgn }, true);
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(lidLoop[i], lidLoop[ni], sockLoop[ni], sockLoop[i], PAL.skinShadow, PAL.skinWarm, 0, true, [0, 0, 1], { isSocket: true });
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, PAL.skinShadow, 1, [0, 0, 1], { noRemesh: true });
    }
    const caruncleTip = hpt(lerp(eyeIn.p[0], ec[0], 0.14), eyeIn.p[1], eyeIn.p[2] - 1.6, eyeIn.w, true);
    b.paintTri(eyeIn, sockLoop[1], caruncleTip, PAL.caruncle, 1, [0, 0, 1], { noRemesh: true });
    b.paintTri(eyeIn, caruncleTip, sockLoop[7], PAL.caruncle, 1, [0, 0, 1], { noRemesh: true });

    // Expressive winged upper lashes + delicate upper eyelid crease + subtle outer lower lash
    const lashB0 = hpt(eyeIn.p[0] + sgn * 0.4, eyeIn.p[1] + 0.2, eyeIn.p[2] + 2.0, eyeIn.w, true);
    const lashB1 = hpt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.7, eyeUpIn.p[2] + 2.4, eyeUpIn.w, true);
    const lashB2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] - 0.9, eyeUpMid.p[2] + 2.7, eyeUpMid.w, true);
    const lashB3 = hpt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.6, eyeUpOut.p[2] + 2.4, eyeUpOut.w, true);
    const lashB4 = hpt(eyeOut.p[0] + sgn * 0.6, eyeOut.p[1] + 0.2, eyeOut.p[2] + 2.0, eyeOut.w, true);

    const lashT0 = hpt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 1.8, eyeIn.p[2] + 2.1, eyeIn.w, true);
    const lashT1 = hpt(eyeUpIn.p[0] - sgn * 0.4, eyeUpIn.p[1] + 3.1, eyeUpIn.p[2] + 2.6, eyeUpIn.w, true);
    const lashT2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 3.6, eyeUpMid.p[2] + 3.0, eyeUpMid.w, true);
    const lashT3 = hpt(eyeUpOut.p[0] + sgn * 0.8, eyeUpOut.p[1] + 3.6, eyeUpOut.p[2] + 2.6, eyeUpOut.w, true);
    const lashWing = hpt(eyeWing.p[0] + sgn * 1.8, eyeWing.p[1] + 2.6, eyeWing.p[2] + 1.9, eyeWing.w, true);
    const noRem = { noRemesh: true };

    b.paintFacet(lashB0, lashB1, lashT1, lashT0, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB1, lashB2, lashT2, lashT1, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB2, lashB3, lashT3, lashT2, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB3, lashB4, lashWing, lashT3, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);

    const crA0 = hpt(eyeUpIn.p[0] - sgn * 1.5, eyeUpIn.p[1] + 5.2, eyeUpIn.p[2] + 1.8, lidFoldIn.w, true);
    const crA1 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 5.8, eyeUpMid.p[2] + 2.0, lidFoldMid.w, true);
    const crA2 = hpt(eyeUpOut.p[0] + sgn * 2.2, eyeUpOut.p[1] + 4.4, eyeUpOut.p[2] + 1.6, lidFoldOut.w, true);
    const crB0 = hpt(crA0.p[0], crA0.p[1] + 0.9, crA0.p[2], crA0.w, true);
    const crB1 = hpt(crA1.p[0], crA1.p[1] + 1.0, crA1.p[2], crA1.w, true);
    const crB2 = hpt(crA2.p[0], crA2.p[1] + 0.9, crA2.p[2], crA2.w, true);
    b.paintFacet(crA0, crA1, crB1, crB0, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, noRem);
    b.paintFacet(crA1, crA2, crB2, crB1, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, noRem);

    const loA0 = hpt(eyeLoMid.p[0], eyeLoMid.p[1] - 0.1, eyeLoMid.p[2] + 1.5, eyeLoMid.w, true);
    const loA1 = hpt(eyeLoOut.p[0], eyeLoOut.p[1] - 0.1, eyeLoOut.p[2] + 1.5, eyeLoOut.w, true);
    const loA2 = hpt(eyeOut.p[0], eyeOut.p[1] - 0.2, eyeOut.p[2] + 1.6, eyeOut.w, true);
    const loB0 = hpt(loA0.p[0], loA0.p[1] - 0.85, loA0.p[2], loA0.w, true);
    const loB1 = hpt(loA1.p[0], loA1.p[1] - 1.05, loA1.p[2], loA1.w, true);
    const loB2 = hpt(loA2.p[0], loA2.p[1] - 0.90, loA2.p[2], loA2.w, true);
    b.paintFacet(loA0, loA1, loB1, loB0, PAL.inkSoft, PAL.inkSoft, 1, true, outHint, noRem);
    b.paintFacet(loA1, loA2, loB2, loB1, PAL.inkDark, PAL.inkSoft, 1, true, outHint, noRem);

    // 1D. Concave "Follow-Me" Golden-Amber Anime Eye (using constant `UNIT_POLYGON_16`, zero sin/cos!)
    const evalEyePlaneZ = (uOffMm: number, vOffMm: number): number => {
      const uOut = uOffMm * sgn;
      const latCurve =
        uOut >= 0
          ? -0.022 * uOut * uOut - 0.125 * uOut
          : -0.013 * uOut * uOut + 0.038 * uOut;
      const vertCurve = -0.0085 * vOffMm * vOffMm;
      return ec[2] + 10.9 + latCurve + vertCurve;
    };

    const animeEyePt = (uOffMm: number, vOffMm: number, zRecessMm: number, trackW = 0): HeadPt =>
      hpt(
        ec[0] + uOffMm,
        ec[1] + vOffMm,
        evalEyePlaneZ(uOffMm, vOffMm) + zRecessMm,
        {
          sideSign: sgn,
          irisTrackWeight: trackW > 0.001 ? trackW : undefined,
        },
        true,
      );

    const makePoly16Loop = (
      radMm: number,
      xStretch: number,
      yStretch: number,
      yShiftMm: number,
      zRecessMm: number,
      trackW: number,
    ): HeadPt[] =>
      UNIT_POLYGON_16.map(([ux, uy]) =>
        animeEyePt(ux * radMm * xStretch, uy * radMm * yStretch + yShiftMm, zRecessMm, trackW),
      );

    const irisXS = 0.96;
    const irisYS = 1.24;
    const irisYC = 0.55;
    const pEyeCenter = animeEyePt(0, irisYC, -5.8, 1.0);
    const rpPupil = makePoly16Loop(3.6, irisXS * 0.90, irisYS * 1.04, irisYC + 0.15, -5.4, 1.0);
    const rpPupilRim = makePoly16Loop(4.6, irisXS * 0.93, irisYS * 1.03, irisYC + 0.10, -4.8, 0.96);
    const rpIrisIn = makePoly16Loop(7.9, irisXS, irisYS, irisYC, -3.4, 0.84);
    const rpIrisOut = makePoly16Loop(10.6, irisXS * 1.02, irisYS * 1.01, irisYC, -2.0, 0.58);
    const rpLimbal = makePoly16Loop(11.6, irisXS * 1.03, irisYS * 1.01, irisYC, -1.2, 0.28);
    const rpSclera = makePoly16Loop(18.2, 1.20, 1.04, 0.0, -0.55, 0);
    const rpScleraWrap = makePoly16Loop(23.0, 1.34, 1.14, 0.0, -2.9, 0);

    for (let i = 0; i < 16; i++) {
      const ni = (i + 1) % 16;
      const uyMid = (UNIT_POLYGON_16[i][1] + UNIT_POLYGON_16[ni][1]) * 0.5;
      const isTopShadow = uyMid > 0.34;
      const isUpperMid = uyMid > 0.02 && uyMid <= 0.34;
      const isLowerCrescent = uyMid < -0.24;
      const isBottomGlow = uyMid < -0.56;

      const irisInnerCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisMid
          : isBottomGlow
            ? PAL.irisGlow
            : isLowerCrescent
              ? PAL.irisBright
              : PAL.irisMid;
      const irisOuterCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisMid
          : isLowerCrescent
            ? PAL.irisBright
            : PAL.irisMid;

      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], PAL.pupil, 1, [0, 0, 1], noRem);
      const pupilRimCol = isTopShadow ? PAL.pupil : isUpperMid ? PAL.irisTopDark : PAL.pupilRim;
      b.paintFacet(rpPupil[i], rpPupilRim[i], rpPupilRim[ni], rpPupil[ni], pupilRimCol, pupilRimCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerCol, irisInnerCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterCol, irisOuterCol, 1, false, [0, 0, 1], noRem);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], PAL.irisTopDark, PAL.inkDark, 1, true, [0, 0, 1], noRem);

      const scleraCol = uyMid > 0.30 ? PAL.scleraShade : PAL.scleraLit;
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraCol, scleraCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], PAL.scleraShade, PAL.scleraShade, 1, true, [0, 0, 1], noRem);
    }

    // 3 Glassy Sora Catchlights (constant `UNIT_OCTAGON_8`, zero sin/cos!)
    const emitCatchOct = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      hex: string,
      zBoost: number,
      trackW: number,
    ) => {
      const center = animeEyePt(cx, cy, zBoost, trackW);
      const ring = UNIT_OCTAGON_8.map(([ux, uy]) =>
        animeEyePt(cx + ux * rx, cy + uy * ry, zBoost, trackW),
      );
      for (let k = 0; k < 8; k++) {
        b.paintTri(center, ring[k], ring[(k + 1) % 8], hex, 1, [0, 0, 1], noRem);
      }
    };
    emitCatchOct(-4.0, 4.2, 2.75, 2.35, PAL.catchlight, -1.40, 0.55);
    emitCatchOct(4.0, -4.0, 1.55, 1.30, PAL.catchlightWarm, -1.60, 0.62);
    emitCatchOct(4.6, 3.2, 0.88, 0.82, PAL.catchlight, -1.50, 0.50);

    // 1E. Infraorbital & zygomatic cheek planes (uniform clean skin!)
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, PAL.skinBase, 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, PAL.skinBase, PAL.skinWarm, 0, true, outHint);

    // 1F. Sculpted 3D Anime Nose
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, PAL.skinBase, 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, PAL.skinLit, PAL.skinBase, 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, PAL.skinWarm, 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, PAL.skinShadow, 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, PAL.skinShadow, 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, PAL.skinWarm, 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, PAL.skinShadow, 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, PAL.skinWarm, 0, [0, -0.4, 0.9]);

    // 1G. Cheeks, V-taper jawline & chin
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, PAL.skinBase, 0, outHint);
    b.paintFacet(underEyeMid, underEyeOut, cheekZygo, cheekHi, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekZygo, cheekLow, cheekHollow, cheekHi, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, PAL.skinWarm, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, PAL.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, PAL.skinBase, 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, PAL.skinWarm, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, PAL.skinBase, 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, PAL.skinBase, PAL.skinWarm, 0, true, outHint);

    // Philtrum & perioral skin
    b.paintTri(pNoseBase, noseWing, nasoLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, PAL.skinBase, 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1H. Delicate 3D Anime Lips + Smile Seam Line + Recessed Oral Cavity/Teeth
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, PAL.lipUpper, PAL.lipUpper, 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, PAL.lipLower, PAL.lipLower, 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, PAL.lipLower, 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, PAL.skinWarm, 0, outHint);

    const slOpts = { isLip: true, noRemesh: true };
    const slT0 = hpt(0, pMouthSeamUp.p[1] + 0.55, pMouthSeamUp.p[2] + 0.65, pMouthSeamUp.w, true);
    const slB0 = hpt(0, pMouthSeamUp.p[1] - 0.55, pMouthSeamUp.p[2] + 0.65, pMouthSeamUp.w, true);
    const slT1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] + 0.48, mouthSeamSideUp.p[2] + 0.65, mouthSeamSideUp.w, true);
    const slB1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] - 0.42, mouthSeamSideUp.p[2] + 0.65, mouthSeamSideUp.w, true);
    const slTip = hpt(mouthCorner.p[0] * 0.96, mouthCorner.p[1] + 0.60, mouthCorner.p[2] + 0.68, mouthCorner.w, true);
    b.paintFacet(slT0, slT1, slB1, slB0, PAL.lipSeam, PAL.lipSeam, 0, true, outHint, slOpts);
    b.paintTri(slT1, slTip, slB1, PAL.lipSeam, 0, outHint, slOpts);

    const innerMouthZ = OZ_ORIGIN + (zLips - 12.2) * SZ;
    const innerUpMid = hpt(0, pMouthSeamUp.p[1] + 3.2, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 }, true);
    const innerUpSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 2.2, innerMouthZ - 2.0, { sideSign: sgn, mouthCavityDepth: 1 }, true);
    const innerLoMid = hpt(0, pMouthSeamLo.p[1] - 5.0, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 }, true);
    const innerLoSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 3.8, innerMouthZ - 2.0, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 }, true);
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, PAL.oralDark, PAL.oralMid, 5, true, [0, 0, 1], noRem);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, PAL.oralMid, PAL.oralDark, 5, true, [0, -0.8, 0.6], noRem);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, PAL.oralDark, 5, [0, -0.6, 0.8], noRem);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, PAL.oralMid, PAL.tongue, 5, true, [0, 0.8, 0.6], noRem);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, PAL.oralDark, 5, [0, 0.6, 0.8], noRem);

    const teethZ = OZ_ORIGIN + (zLips - 7.0) * SZ;
    const tUp0 = hpt(0, pMouthSeamUp.p[1] + 2.2, teethZ, { mouthCavityDepth: 1 }, true);
    const tUp1 = hpt(sgn * 6.4, pMouthSeamUp.p[1] + 1.9, teethZ - 1.5, { mouthCavityDepth: 1 }, true);
    const tLo0 = hpt(0, pMouthSeamUp.p[1] - 1.4, teethZ - 0.2, { mouthCavityDepth: 1 }, true);
    const tLo1 = hpt(sgn * 6.2, pMouthSeamUp.p[1] - 1.2, teethZ - 1.6, { mouthCavityDepth: 1 }, true);
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, PAL.teethLit, PAL.teethLit, 5, true, [0, 0, 1], noRem);

    // ==================== 2. 360° OVAL CRANIAL VAULT & OCCIPUT ====================
    const pFrontDome = mapPt(sgn * 38.0, 129.0, 25.5, { sideSign: sgn });
    const pTopLateral = mapPt(sgn * 42.0, 139.0, -6.0, { sideSign: sgn });
    const pParietalUpSide = mapPt(sgn * 36.5, 128.0, -37.5, { sideSign: sgn });

    const pTempleUpper = mapPt(sgn * 65.5, 96.5, 12.0, { sideSign: sgn });
    const pParietalBoss = mapPt(sgn * 64.5, 94.5, -24.0, { sideSign: sgn });
    const pOcciputHiSide = mapPt(sgn * 44.0, 95.5, -54.5, { sideSign: sgn });

    const pTemporalMid = mapPt(sgn * 69.0, 56.0, 0.0, { sideSign: sgn });
    const pTemporalBack = mapPt(sgn * 64.0, 52.0, -35.5, { sideSign: sgn });
    const pOcciputSide = mapPt(sgn * 42.0, 49.0, -63.5, { sideSign: sgn });

    const pMastoidMid = mapPt(sgn * 55.5, 11.0, -31.5, { sideSign: sgn });
    const pOcciputLoSide = mapPt(sgn * 36.0, 9.0, -56.0, { sideSign: sgn });

    const pMastoid = mapPt(sgn * 45.0, -13.5, -18.5, { sideSign: sgn });
    const pSubOcciputSide = mapPt(sgn * 27.5, -17.0, -37.5, { sideSign: sgn });
    const pNapeSide = mapPt(sgn * 20.5, -30.5, zNape + 4.0, { sideSign: sgn });

    b.paintFacet(pHairlineMid, foreheadCorner, pFrontDome, pCrownFront, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.3, 0.78, 0.52]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, PAL.skinBase, PAL.skinWarm, 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pFrontDome, PAL.skinBase, 2, [sgn * 0.72, 0.45, 0.5]);
    b.paintFacet(pFrontDome, pTempleUpper, pParietalBoss, pTopLateral, PAL.skinBase, PAL.skinWarm, 2, true, [sgn * 0.82, 0.55, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputHiSide, pParietalUpSide, PAL.skinWarm, PAL.skinWarm, 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputHiSide, pOcciputHiMid, pParietalMid, PAL.skinWarm, PAL.skinShadow, 2, false, [sgn * 0.3, 0.5, -0.82]);

    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, PAL.skinBase, PAL.skinWarm, 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, PAL.skinWarm, PAL.skinWarm, 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, PAL.skinWarm, PAL.skinShadow, 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, PAL.skinShadow, PAL.skinShadow, 2, false, backHint);

    const earRootTop = mapPt(sgn * 69.0, 32.5, zEarBase + 6.5, { sideSign: sgn });
    const earRootMid = mapPt(sgn * 68.8, 14.0, zEarBase + 6.0, { sideSign: sgn });
    const earRootBot = mapPt(sgn * 60.4, -5.0, zEarBase + 3.0, { sideSign: sgn });
    const earRootBackTop = mapPt(sgn * 69.0, 30.5, zEarBase - 5.0, { sideSign: sgn });
    const earRootBackBot = mapPt(sgn * 58.6, -4.5, zEarBase - 6.0, { sideSign: sgn });

    b.paintTri(templeHigh, templeLow, pTemporalMid, PAL.skinWarm, 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, PAL.skinWarm, 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, PAL.skinWarm, PAL.skinWarm, 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, PAL.skinWarm, PAL.skinShadow, 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, PAL.skinShadow, 2, [sgn * 0.85, -0.25, 0.25]);

    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, PAL.skinWarm, 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, PAL.skinWarm, 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, PAL.skinWarm, PAL.skinShadow, 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, PAL.skinShadow, PAL.skinShadow, 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, PAL.skinShadow, PAL.skinShadow, 2, true, [sgn * 0.25, -0.18, -0.95]);

    b.paintTri(jawAngle, pMastoid, earRootBot, PAL.skinShadow, 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, PAL.skinShadow, 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, PAL.skinShadow, 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, PAL.skinShadow, PAL.skinUnderChin, 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, PAL.skinShadow, PAL.skinUnderChin, 2, true, [sgn * 0.2, -0.58, -0.78]);

    // ==================== 3. SCULPTED 3D EARS (EXPOSED IN 90° PROFILE) ====================
    const earTop = mapPt(sgn * 74.5, 38.0, zEarBase - 5.2, { sideSign: sgn }, true);
    const earOuterHi = mapPt(sgn * 79.0, 29.0, zEarBase - 9.5, { sideSign: sgn }, true);
    const earOuterMid = mapPt(sgn * 78.0, 14.5, zEarBase - 10.2, { sideSign: sgn }, true);
    const earOuterLo = mapPt(sgn * 74.0, 1.5, zEarBase - 6.8, { sideSign: sgn }, true);
    const earLobe = mapPt(sgn * 66.8, -9.5, zEarBase - 1.5, { sideSign: sgn }, true);

    const earAntiHi = mapPt(sgn * 74.4, 32.8, zEarBase - 2.8, { sideSign: sgn }, true);
    const earAntiLo = mapPt(sgn * 68.0, 2.8, zEarBase - 1.8, { sideSign: sgn }, true);
    const earConcha = mapPt(sgn * 71.8, 13.7, zEarBase - 6.2, { sideSign: sgn }, true);
    const earTragus = mapPt(sgn * 71.0, 13.0, zEarBase + 4.8, { sideSign: sgn }, true);
    const earBackMid = mapPt(sgn * 73.2, 14.5, zEarBase - 13.2, { sideSign: sgn }, true);

    b.paintTri(earRootTop, earTop, earAntiHi, PAL.skinLit, 3, [sgn * 0.4, 0.25, 0.88]);
    b.paintTri(earTop, earOuterHi, earAntiHi, PAL.skinLit, 3, [sgn * 0.45, 0.18, 0.88]);
    b.paintTri(earOuterHi, earOuterMid, earAntiHi, PAL.skinLit, 3, [sgn * 0.48, 0.08, 0.88]);
    b.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, PAL.skinLit, PAL.skinWarm, 3, true, [sgn * 0.45, 0.0, 0.88]);
    b.paintTri(earRootTop, earAntiHi, earConcha, PAL.earConcha, 3, [sgn * 0.3, 0.05, 0.95]);
    b.paintTri(earRootTop, earConcha, earTragus, PAL.earDeep, 3, [sgn * 0.3, 0.0, 0.95]);
    b.paintTri(earRootTop, earTragus, earRootMid, PAL.skinBase, 3, [sgn * 0.4, 0.05, 0.9]);
    b.paintTri(earAntiHi, earAntiLo, earConcha, PAL.earConcha, 3, [sgn * 0.35, 0.0, 0.92]);
    b.paintTri(earTragus, earConcha, earAntiLo, PAL.earDeep, 3, [sgn * 0.3, -0.05, 0.95]);
    b.paintTri(earRootMid, earTragus, earRootBot, PAL.skinWarm, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintTri(earTragus, earAntiLo, earRootBot, PAL.earConcha, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, PAL.skinBase, PAL.skinWarm, 3, true, [sgn * 0.4, -0.2, 0.88]);

    b.paintTri(earRootTop, earRootBackTop, earTop, PAL.skinShadow, 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earTop, earRootBackTop, earBackMid, PAL.skinShadow, 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earTop, earBackMid, earOuterHi, PAL.skinShadow, 3, [sgn * 0.45, 0.15, -0.88]);
    b.paintTri(earOuterHi, earBackMid, earOuterMid, PAL.skinShadow, 3, [sgn * 0.46, 0.05, -0.88]);
    b.paintTri(earOuterMid, earBackMid, earOuterLo, PAL.skinUnderChin, 3, [sgn * 0.45, -0.05, -0.88]);
    b.paintTri(earOuterLo, earBackMid, earLobe, PAL.skinUnderChin, 3, [sgn * 0.4, -0.15, -0.88]);
    b.paintTri(earLobe, earBackMid, earRootBackBot, PAL.skinUnderChin, 3, [sgn * 0.35, -0.2, -0.88]);
    b.paintTri(earLobe, earRootBackBot, earRootBot, PAL.skinUnderChin, 3, [sgn * 0.3, -0.25, -0.88]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, PAL.skinUnderChin, 3, [sgn * 0.35, 0.0, -0.92]);

    // ==================== 4. SLENDER C-CURVE NECK -> EXACT 8-PT WELD COLLAR (`Y = 1384.0 mm`) ====================
    // Upper submental/nape junction ring (`Y ≈ 1446..1450 mm`)
    const neckUp0 = hpt(0, pUnderChin.p[1] - 1.5, OZ_ORIGIN + (zThroat + 1.5) * SZ);
    const neckUp1 = mapPt(sgn * 13.5, -40.5, zThroat - 1.0, { sideSign: sgn });
    const neckUp2 = mapPt(sgn * 22.8, -38.0, zThroat - 8.5, { sideSign: sgn });
    const neckUp3 = mapPt(sgn * 24.5, -34.5, -3.5, { sideSign: sgn });
    const neckUp4 = mapPt(sgn * 23.5, -32.5, -13.0, { sideSign: sgn });
    const neckUp5 = pNapeSide;
    const neckUp7 = pNapeMid;
    const neckUp6 = hpt(lerp(0, pNapeSide.p[0], 0.52), pNapeMid.p[1], lerp(pNapeMid.p[2], pNapeSide.p[2], 0.45), { sideSign: sgn });

    // Connect submental floor & mastoid/nape cleanly into `neckUp0..neckUp7`
    b.paintTri(pChinTip, chinSide, pUnderChin, PAL.skinUnderChin, 4, [0, -0.95, 0.25]);
    b.paintTri(pUnderChin, chinSide, neckUp1, PAL.skinUnderChin, 4, [sgn * 0.25, -0.85, 0.45]);
    b.paintTri(pUnderChin, neckUp1, neckUp0, PAL.skinUnderChin, 4, [0, -0.80, 0.60]);
    b.paintFacet(chinSide, jawLow, neckUp2, neckUp1, PAL.skinShadow, PAL.skinUnderChin, 4, true, [sgn * 0.45, -0.75, 0.45]);
    b.paintFacet(jawLow, jawAngle, neckUp3, neckUp2, PAL.skinShadow, PAL.skinUnderChin, 4, true, [sgn * 0.72, -0.60, 0.25]);
    b.paintFacet(jawAngle, pMastoid, neckUp4, neckUp3, PAL.skinShadow, PAL.skinUnderChin, 2, true, [sgn * 0.82, -0.50, -0.15]);
    b.paintTri(pMastoid, pNapeSide, neckUp4, PAL.skinShadow, 2, [sgn * 0.68, -0.55, -0.48]);
    b.paintTri(pSubOcciputSide, pMastoid, pNapeSide, PAL.skinUnderChin, 2, [sgn * 0.48, -0.60, -0.65]);
    b.paintTri(pSubOcciputMid, pSubOcciputSide, neckUp6, PAL.skinUnderChin, 2, [sgn * 0.22, -0.65, -0.72]);
    b.paintTri(pSubOcciputSide, pNapeSide, neckUp6, PAL.skinUnderChin, 2, [sgn * 0.30, -0.62, -0.72]);
    b.paintTri(pSubOcciputMid, neckUp6, neckUp7, PAL.skinUnderChin, 2, [0.05 * sgn, -0.65, -0.74]);

    // Mid-cervical C-curve ring (`Y = 1413.0 mm`) interpolated smoothly from sagittal profile
    const sMidNeck = evalSoraV12SagittalProfileMm(1413.0);
    const zCM = sMidNeck.zCenter;
    const hFM = sMidNeck.halfFront;
    const hBM = sMidNeck.halfBack;
    const hwM = 28.0;
    const neckMid8: HeadPt[] = [
      hpt(0, 1413.0, zCM + hFM * 0.98),
      hpt(sgn * hwM * 0.42, 1413.0, zCM + hFM * 0.94, { sideSign: sgn }),
      hpt(sgn * hwM * 0.80, 1413.0, zCM + hFM * 0.70, { sideSign: sgn }),
      hpt(sgn * hwM * 1.00, 1413.0, zCM + hFM * 0.30, { sideSign: sgn }),
      hpt(sgn * hwM * 0.99, 1413.0, zCM - hBM * 0.32, { sideSign: sgn }),
      hpt(sgn * hwM * 0.78, 1413.0, zCM - hBM * 0.75, { sideSign: sgn }),
      hpt(sgn * hwM * 0.40, 1413.0, zCM - hBM * 0.97, { sideSign: sgn }),
      hpt(0, 1413.0, zCM - hBM * 0.94),
    ];

    // Bottom Weld Collar Ring at `Y = 1384.0 mm` — EXACT coordinates shared with `bodySkin`!
    const weldCoords = getSoraV12SharedNeckCollarCoords8(sgn);
    const neckWeld8: HeadPt[] = weldCoords.map((c, idx) =>
      hpt(c[0], c[1], c[2], idx === 0 || idx === 7 ? {} : { sideSign: sgn }, true),
    );

    const neckUp8: HeadPt[] = [
      neckUp0,
      neckUp1,
      neckUp2,
      neckUp3,
      neckUp4,
      neckUp5,
      neckUp6,
      neckUp7,
    ];

    const connectNeckBand = (
      up: HeadPt[],
      lo: HeadPt[],
      cUp: Vec3,
      cLo: Vec3,
      colTop: string,
      colBot: string,
    ) => {
      for (let k = 0; k < 7; k++) {
        const A = up[k];
        const B = up[k + 1];
        const C = lo[k + 1];
        const D = lo[k];
        const qm: Vec3 = [
          (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
          (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
          (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
        ];
        const hint = vSub(qm, vLerp(cUp, cLo, 0.5));
        b.paintFacet(A, B, C, D, colTop, colBot, 4, true, hint);
      }
    };

    connectNeckBand(neckUp8, neckMid8, [0, 1445, 0], [0, 1413, zCM], PAL.skinShadow, PAL.skinBase);
    connectNeckBand(neckMid8, neckWeld8, [0, 1413, zCM], [0, SORA_V12_NECK_WELD_Y_MM, 1.0], PAL.skinBase, PAL.skinBase);
  }

  // Adaptive remesh (3 iterations -> silky smooth anime head & round cranium, crisp eyes/nose/lips/ears, untouched weld collar!)
  const allTris = remeshV12HeadShell(b.tris, 3);

  // Compile indexed BufferGeometry with crease-aware normals + exact analytical collar normals at `Y = 1384.0 mm`!
  const triCount = allTris.length;
  const cosThresh = Math.cos((56 * Math.PI) / 180);
  const faceUnit = new Float32Array(triCount * 3);
  const faceW = new Float32Array(triCount * 3);
  const posBucket = new Map<string, number[]>();
  const qKey = (p: Vec3) =>
    `${Math.round(p[0] * 10)}_${Math.round(p[1] * 10)}_${Math.round(p[2] * 10)}`;

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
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

  const positionsArr: number[] = [];
  const normalsArr: number[] = [];
  const colorsArr: number[] = [];
  const bodyRigArr: number[] = [];
  const fingerRigArr: number[] = [];
  const faceMouthArr: number[] = [];
  const faceEyeArr: number[] = [];
  const indices = new Uint32Array(triCount * 3);
  const vertDedup = new Map<string, number>();

  const skinBaseLin = hexLin(PAL.skinBase);
  const blushLin = hexLin(SORA_P3D_PALETTE.skinBlush);

  const emitHeadCorner = (
    p: Vec3,
    w: HeadRigWeights,
    tIdx: number,
    tr: RawV12HeadTri,
  ): number => {
    const isWeldCollar = Math.abs(p[1] - SORA_V12_NECK_WELD_Y_MM) < 0.35;
    let nx: number;
    let ny: number;
    let nz: number;

    if (isWeldCollar) {
      const cn = evalSoraV12SharedNeckCollarNormal(p[0], p[2]);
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
          const ot = allTris[it];
          if (Boolean(ot.isBrow) !== Boolean(tr.isBrow)) continue;
          if (Boolean(ot.isLip) !== Boolean(tr.isLip)) continue;
          if ((ot.zone === 1) !== (tr.zone === 1)) continue;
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
    const dedupKey = `${pk}|${tr.hex}|${Math.round(nx * 40)}_${Math.round(ny * 40)}_${Math.round(nz * 40)}`;
    const ex = vertDedup.get(dedupKey);
    if (ex !== undefined) return ex;

    const vIdx = positionsArr.length / 3;
    vertDedup.set(dedupKey, vIdx);

    positionsArr.push(p[0], p[1], p[2]);
    normalsArr.push(nx, ny, nz);

    let col = isWeldCollar ? skinBaseLin : hexLin(tr.hex);
    // Delicate continuous anime cheek blush gradient (only on outer cheek skin, ZERO hard polygon blotches!)
    if ((tr.zone === 0 || tr.zone === 2) && !tr.isBrow && !tr.isLip && !tr.isSocket && !isWeldCollar) {
      const ax = Math.abs(p[0]);
      const blushG =
        Math.exp(-(Math.pow((ax - 44.0) / 15.0, 2) + Math.pow((p[1] - 1519.0) / 11.5, 2))) *
        smoothstep(18, 42, p[2]) *
        0.16;
      if (blushG > 0.002) {
        col = mixRgb(col, blushLin, blushG);
      }
      // Smooth blend to exact `skinBaseLin` across lower neck (`Y = 1384..1416`) for 100% invisible weld!
      if (p[1] < 1418) {
        col = mixRgb(skinBaseLin, col, smoothstep(SORA_V12_NECK_WELD_Y_MM, 1418, p[1]));
      }
    }
    colorsArr.push(col[0], col[1], col[2]);

    bodyRigArr.push(0, 0, 0, 0);
    fingerRigArr.push(0, 0, 0, w.irisTrackWeight ?? 0);
    faceMouthArr.push(
      w.jawWeight ?? 0,
      w.upperLipWeight ?? 0,
      w.lowerLipWeight ?? 0,
      w.mouthCornerSide ?? 0,
    );
    const ao = isWeldCollar
      ? 0.96
      : tr.zone === 5
        ? 0.72
        : tr.isSocket
          ? 0.84
          : clamp(0.95 + ny * 0.03, 0.84, 1.0);
    faceEyeArr.push(
      w.mouthCavityDepth ?? 0,
      w.upperLidWeight ?? 0,
      w.lowerLidWeight ?? 0,
      ao,
    );

    return vIdx;
  };

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
    indices[t * 3] = emitHeadCorner(tr.a, tr.wa, t, tr);
    indices[t * 3 + 1] = emitHeadCorner(tr.b, tr.wb, t, tr);
    indices[t * 3 + 2] = emitHeadCorner(tr.c, tr.wc, t, tr);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionsArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalsArr, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colorsArr, 3));
  geometry.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(bodyRigArr, 4));
  geometry.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(fingerRigArr, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(faceMouthArr, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(faceEyeArr, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Analytical cranial surface depth queries calibrated to the wider/deeper Sora anime cranium
  // so the 3D bob hair cap & framing bangs clear forehead, temples, and full occiput cleanly!
  const evalSkullFrontZ = (xMm: number, yMm: number): number => {
    const ux = clamp01(Math.abs(xMm) / 86.0);
    const uy = clamp((yMm - 1568.0) / 148.0, -1.0, 1.0);
    const baseZ = OZ_ORIGIN + zForehead * SZ_FRONT; // ~71.7 mm
    return baseZ - ux * ux * 36.0 - Math.max(0, uy) * Math.max(0, uy) * 32.0;
  };

  const evalSkullBackZ = (xMm: number, yMm: number): number => {
    const ux = clamp01(Math.abs(xMm) / 86.0);
    const dy = (yMm - 1570.0) / 142.0;
    const peakBack = OZ_ORIGIN + zOcciput * SZ_BACK; // ~-99.3 mm
    return peakBack + ux * ux * 40.0 + dy * dy * 38.0;
  };

  return { geometry, evalSkullFrontZ, evalSkullBackZ };
}
