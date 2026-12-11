import * as THREE from 'three';
import {
  buildCapturedTrue3DHeadAndFace,
  type ProceduralV2HeadMetrics,
} from './proceduralV2HeadBuilder';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  SORA_P3D_BODY_POLY_MM,
  SORA_P3D_DEPTH_GRIDS,
  SORA_P3D_DOG_STROKES_HAIR_BACK_MM,
  SORA_P3D_DOG_STROKES_HAIR_FRONT_MM,
  SORA_P3D_DOG_STROKES_OUTFIT_MM,
  SORA_P3D_HEAD_SIDE_HAIR_Z_MM,
  SORA_P3D_METRICS_MM,
  SORA_P3D_SIDE_Z_BANDS_MM,
  SORA_P3D_SPRAY_GRIDS,
  type SoraP3DByteGrid,
  type SoraP3DSprayGrid,
} from './soraPintura3DExtractedData';
import {
  SORA_P3D_PALETTE,
  buildSoraPintura3DBoneLayout,
} from './soraPintura3DLandmarker';
import {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DInkLines,
  type SoraPintura3DLayerEntry,
  type SoraPintura3DLayerId,
} from './soraPintura3DBuilder';
import type { UnifiedLightingState } from '../components/unifiedEngineTypes';

export {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DLayerId,
};

/**
 * SORA V1.1 — 100% TRUE 3D MULTI-PLANE ANATOMICAL FACET CAGE + PN-HERMITE BOTSCH-KOBBELT REMESHING
 * (ZERO MONSTER MASH / ZERO 2D CUTOUT INFLATION / ZERO STACKED TRIG RINGS / ZERO PRIMTIVES)
 *
 * Why v1.0 looked like a Monster-Mash balloon and how v1.1 eliminates it completely:
 *  - v1.0 triangulated 2D front cutouts (`triangulateContinuousPolygon`) and extruded +Z / -Z welded
 *    along a 1D perimeter wire in the XY plane (Monster Mash cushion inflation), collapsing flanks,
 *    arms, hands/fingers, legs, bare feet, garments, and hair locks into lenticular pillow seams.
 *  - v1.1 removes 100% of 2D silhouette extrusion (`triangulateContinuousPolygon` / `fastSignedDist`
 *    are completely gone!) and builds every part directly in 3D `(X, Y, Z)` via explicit multi-plane
 *    anatomical facet cages (`createSculptCageBuilder` -> `paintTri` / `paintFacet`) refined with
 *    adaptive PN-Hermite Botsch-Kobbelt remeshing & volume-preserving tangential smoothing:
 *      1. `headFace`: True 3D Botsch-Kobbelt head, concave amber eyes, 3D nose, ears & oral cavity.
 *      2. `bodySkin`: True 8-plane 3D torso with real lateral flank walls in Z, 3D glenoid/axilla
 *         shoulder sockets branching into 8-plane A-pose arms, sculpted 3D palms + 10 individual
 *         6-plane 3D fingers, 3D pelvic crotch saddle branching into 8-plane thighs/knees/shins,
 *         and true 3D forward-projecting bare feet grounded on Y=0 with heel, arch & 10 sculpted 3D toes!
 *      3. `topOutfit`: True 360° 3D cropped royal-blue tank top with clavicle/trapezius shoulder straps,
 *         sternum bust bridge, free-hanging lower hem drape, and inward 3D cloth thickness return lips.
 *      4. `skirtOutfit`: True 360° 3D bifurcated dark-navy denim shorts with structured waistband,
 *         3D crotch saddle, twin back patch pockets, and cylindrical-planar folded denim thigh cuffs.
 *      5. `hair`: True 3D cranial vault + dark inner liner + 24 overlapping 3D volumetric diamond/wedge
 *         hair strands wrapping 360° around the skull (feathery nape bob, flared side wings, cheek locks,
 *         and asymmetric front bangs with right forehead window).
 */

type Vec3 = [number, number, number];
type RgbLin = [number, number, number];

const WORLD_SCALE = 0.001; // 1 mm = 0.001 m
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

const _tmpColor = new THREE.Color();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1));
  return t * t * (3 - 2 * t);
}

function srgbByteToLin(v255: number): number {
  const s = clamp01(v255 / 255);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexLin(hex: string): RgbLin {
  _tmpColor.set(hex);
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function vLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function triUnitNormal(pa: Vec3, pb: Vec3, pc: Vec3): Vec3 {
  return vNorm(vCross(vSub(pb, pa), vSub(pc, pa)));
}

function triEquilateralQuality(pa: Vec3, pb: Vec3, pc: Vec3): number {
  const l1 = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  const l2 = Math.hypot(pc[0] - pb[0], pc[1] - pb[1], pc[2] - pb[2]);
  const l3 = Math.hypot(pa[0] - pc[0], pa[1] - pc[1], pa[2] - pc[2]);
  const sumSq = l1 * l1 + l2 * l2 + l3 * l3;
  if (sumSq < 1e-9) return 0;
  const c = vCross(vSub(pb, pa), vSub(pc, pa));
  const area2 = Math.hypot(c[0], c[1], c[2]);
  return (1.7320508 * area2) / sumSq;
}

function edgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

// ============================================================================
// 1. DECODED REFERENCE GRIDS & ORTHOGRAPHIC SPAN CALIBRATORS (SHEETS 1 & 2)
// ============================================================================
function decodeBase64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

interface DecodedSprayGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  linRgb: Float32Array;
}

interface DecodedByteGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  vals01: Float32Array;
}

let _cachedV11Grids: {
  sprays: Record<keyof typeof SORA_P3D_SPRAY_GRIDS, DecodedSprayGrid>;
  depths: Record<keyof typeof SORA_P3D_DEPTH_GRIDS, DecodedByteGrid>;
} | null = null;

function getDecodedV11Grids() {
  if (_cachedV11Grids) return _cachedV11Grids;

  const decodeSpray = (g: SoraP3DSprayGrid): DecodedSprayGrid => {
    const raw = decodeBase64Bytes(g.rgbBase64);
    const linRgb = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      linRgb[i] = srgbByteToLin(raw[i]);
    }
    return {
      w: g.w,
      h: g.h,
      minX: g.minX,
      maxX: g.maxX,
      minY: g.minY,
      maxY: g.maxY,
      linRgb,
    };
  };

  const decodeByte = (g: SoraP3DByteGrid): DecodedByteGrid => {
    const raw = decodeBase64Bytes(g.u8Base64);
    const vals01 = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      vals01[i] = raw[i] / 255;
    }
    return {
      w: g.w,
      h: g.h,
      minX: g.minX,
      maxX: g.maxX,
      minY: g.minY,
      maxY: g.maxY,
      vals01,
    };
  };

  _cachedV11Grids = {
    sprays: {
      bodySkinFront: decodeSpray(SORA_P3D_SPRAY_GRIDS.bodySkinFront),
      tankTopFront: decodeSpray(SORA_P3D_SPRAY_GRIDS.tankTopFront),
      shortsFront: decodeSpray(SORA_P3D_SPRAY_GRIDS.shortsFront),
      hairFrontHD: decodeSpray(SORA_P3D_SPRAY_GRIDS.hairFrontHD),
      hairBackHD: decodeSpray(SORA_P3D_SPRAY_GRIDS.hairBackHD),
    },
    depths: {
      bodyDressedDepth: decodeByte(SORA_P3D_DEPTH_GRIDS.bodyDressedDepth),
      bodyDressedDog: decodeByte(SORA_P3D_DEPTH_GRIDS.bodyDressedDog),
      headFrontDepthHD: decodeByte(SORA_P3D_DEPTH_GRIDS.headFrontDepthHD),
      headBackDepthHD: decodeByte(SORA_P3D_DEPTH_GRIDS.headBackDepthHD),
    },
  };
  return _cachedV11Grids;
}

function sampleSprayLin(
  g: DecodedSprayGrid,
  xMm: number,
  yMm: number,
  fallback: RgbLin,
  rejectOutlineAndPaper = true,
): RgbLin {
  const u = clamp01((xMm - g.minX) / Math.max(1e-5, g.maxX - g.minX));
  const v = clamp01((g.maxY - yMm) / Math.max(1e-5, g.maxY - g.minY));
  const fx = u * (g.w - 1);
  const fy = v * (g.h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(g.w - 1, x0 + 1);
  const y1 = Math.min(g.h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const read = (ix: number, iy: number): RgbLin => {
    const idx = (iy * g.w + ix) * 3;
    const r = g.linRgb[idx];
    const gr = g.linRgb[idx + 1];
    const b = g.linRgb[idx + 2];
    if (rejectOutlineAndPaper) {
      // Reject white paper background or dark 2D ink outline bleed
      if (r > 0.84 && gr > 0.83 && b > 0.79) return fallback;
      if (r < 0.025 && gr < 0.022 && b < 0.032) return fallback;
    }
    return [r, gr, b];
  };

  const c00 = read(x0, y0);
  const c10 = read(x1, y0);
  const c01 = read(x0, y1);
  const c11 = read(x1, y1);
  return mixRgb(mixRgb(c00, c10, tx), mixRgb(c01, c11, tx), ty);
}

function sampleByte01(g: DecodedByteGrid, xMm: number, yMm: number): number {
  const u = clamp01((xMm - g.minX) / Math.max(1e-5, g.maxX - g.minX));
  const v = clamp01((g.maxY - yMm) / Math.max(1e-5, g.maxY - g.minY));
  const fx = u * (g.w - 1);
  const fy = v * (g.h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(g.w - 1, x0 + 1);
  const y1 = Math.min(g.h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const v00 = g.vals01[y0 * g.w + x0] ?? 0;
  const v10 = g.vals01[y0 * g.w + x1] ?? 0;
  const v01 = g.vals01[y1 * g.w + x0] ?? 0;
  const v11 = g.vals01[y1 * g.w + x1] ?? 0;
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

function sampleInfernoLinear(t: number): RgbLin {
  const v = clamp01(t);
  const stops: Array<[number, number, number]> = [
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

/**
 * Queries Sora's measured front silhouette X-spans directly from `SORA_P3D_BODY_POLY_MM`
 * (used purely as orthographic reference measurements — NEVER extruded as a 2D cutout!).
 */
function measureFrontSilhouetteSpansAtY(yMm: number): Array<[number, number]> {
  const poly = SORA_P3D_BODY_POLY_MM;
  const n = poly.length;
  const y = yMm + 0.0173;
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
      const t = (y - a[1]) / (b[1] - a[1]);
      xs.push(a[0] + (b[0] - a[0]) * t);
    }
  }
  xs.sort((p, q) => p - q);
  const spans: Array<[number, number]> = [];
  for (let k = 0; k + 1 < xs.length; k += 2) {
    if (xs[k + 1] - xs[k] > 1.0) {
      spans.push([xs[k], xs[k + 1]]);
    }
  }
  return spans;
}

function measureTrunkHalfWidthMm(yMm: number, fallbackMm: number): number {
  const spans = measureFrontSilhouetteSpansAtY(yMm);
  // Pick the central span straddling X = 0
  for (const [xL, xR] of spans) {
    if (xL <= 12 && xR >= -12) {
      const hw = Math.min(Math.abs(xL), Math.abs(xR), (xR - xL) * 0.5);
      // Above Y = 1245 the A-pose arms merge with the silhouette in 2D front view, so cap to torso width
      if (yMm > 1245) return clamp(hw, 26, 114);
      return clamp(hw, 26, 146);
    }
  }
  return fallbackMm;
}

function measureLegInnerOuterXMm(
  yMm: number,
  fallbackIn: number,
  fallbackOut: number,
): { xIn: number; xOut: number } {
  const spans = measureFrontSilhouetteSpansAtY(yMm);
  let bestIn = fallbackIn;
  let bestOut = fallbackOut;
  for (const [xL, xR] of spans) {
    if (xL > 2 && xR > 25 && xR < 185) {
      bestIn = clamp(xL, 8, 95);
      bestOut = clamp(xR, bestIn + 24, 152);
      break;
    }
  }
  return { xIn: bestIn, xOut: bestOut };
}

/**
 * Calibrated 90° side profile sagittal anatomy from Panel B2 (`SORA_P3D_SIDE_Z_BANDS_MM`).
 */
function evalSideProfileZ(yMm: number): {
  zCenter: number;
  halfFront: number;
  halfBack: number;
} {
  const bands = SORA_P3D_SIDE_Z_BANDS_MM;
  const n = bands.length;
  const yc = clamp(yMm, bands[0][0], bands[n - 1][0]);
  let idx = 0;
  while (idx < n - 2 && bands[idx + 1][0] < yc) idx++;
  const b0 = bands[idx];
  const b1 = bands[idx + 1];
  const t = clamp01((yc - b0[0]) / Math.max(1e-4, b1[0] - b0[0]));
  const rawFront = lerp(b0[1], b1[1], t);
  const rawBack = lerp(b0[2], b1[2], t);
  const rawDepth = clamp(rawFront - rawBack, 44, 196);

  const neckT = smoothstep(1315, 1396, yMm);
  const bustG = Math.exp(-Math.pow((yMm - 1240) / 64, 2));
  const waistG = Math.exp(-Math.pow((yMm - 1084) / 74, 2));
  const gluteG = Math.exp(-Math.pow((yMm - 896) / 72, 2));
  const kneeG = Math.exp(-Math.pow((yMm - 492) / 80, 2));
  const calfG = Math.exp(-Math.pow((yMm - 342) / 78, 2));

  const zCenter = lerp(
    4.0 + waistG * 8.5 + bustG * 7.0 - gluteG * 7.5 + kneeG * 5.0 - calfG * 4.5,
    4.0,
    neckT,
  );

  let halfFront = clamp(rawDepth * 0.36, 21, 66);
  let halfBack = clamp(rawDepth * 0.36, 21, 68);
  halfFront = halfFront * (1 - 0.18 * waistG) + bustG * 13.0;
  halfBack = halfBack * (1 - 0.24 * waistG) + gluteG * 17.5 + calfG * 8.0;

  halfFront = lerp(halfFront, 25.0, neckT);
  halfBack = lerp(halfBack, 26.0, neckT);

  return { zCenter, halfFront, halfBack };
}

// ============================================================================
// 2. TRUE 3D FACET-CAGE BUILDER & PN-HERMITE BOTSCH-KOBBELT REMESHER
//    (Sibling of `proceduralV2HeadBuilder.ts` — ZERO 2D Cutouts, ZERO Trig Rings!)
// ============================================================================
interface SculptPt3 {
  p: Vec3;
  /** Pin sharp anatomical/cloth edges (cuffs, hems, fingertips, strand tips) during fairing */
  pin?: boolean;
}

interface RawSculptTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  pinA?: boolean;
  pinB?: boolean;
  pinC?: boolean;
  /** Crease/surface group — edges across different groups stay razor-crisp and never smooth across! */
  group: number;
  noRemesh?: boolean;
}

function sp(x: number, y: number, z: number, pin = false): SculptPt3 {
  return { p: [x, y, z], pin };
}

function createSculptCageBuilder() {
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

  /**
   * Connects two open 3D anatomical point chains `upperChain` and `lowerChain` (same length)
   * using outward normal hints computed from the local 3D section centroid `centerUpper -> centerLower`.
   */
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
      // Choose shorter diagonal for clean symmetric triangulation
      const dAC = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]);
      const dBD = Math.hypot(D.p[0] - B.p[0], D.p[1] - B.p[1], D.p[2] - B.p[2]);
      paintFacet(A, B, C, D, group, hint, dAC <= dBD);
    }
  };

  /**
   * Connects two closed 8-plane or 6-plane anatomical octant contours (`upperOct` and `lowerOct`)
   * around a 3D bone segment `centerUpper -> centerLower` using explicit facet pairs.
   */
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

  return {
    tris,
    paintTri,
    paintFacet,
    paintOpenChainBand,
    paintClosedContourBand,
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

/**
 * Adaptive Botsch-Kobbelt 3D Surface Remesher:
 *  - Welds 3D cage vertices at 0.05 mm precision;
 *  - Splits edges longer than `targetEdgeMm(midPt, group)` via curved PN-Hermite interpolation
 *    with all 7 triangle split masks (100% manifold, ZERO T-junctions);
 *  - Flips interior edges to maximize equilateral triangle quality;
 *  - Applies volume-preserving tangential relaxation (`delta - (delta · N) * N`) so flat
 *    sculptural planes never shrink or puff into balloons!
 */
function remeshSculptCageAdaptive(
  rawTris: RawSculptTri[],
  targetEdgeMm: (p: Vec3, group: number) => number,
  iterations = 2,
  hermiteCurveScale = 0.075,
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
      const pa = verts[t.a].p;
      const pb = verts[t.b].p;
      const pc = verts[t.c].p;
      const wn = vCross(vSub(pb, pa), vSub(pc, pa));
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
        const arr = edgeTris.get(key);
        if (arr) arr.push(ti);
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
          if (vDot(n0, n1) < 0.34) seam = true;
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
    // Pass A: Manifold PN-Hermite Edge Split (all 7 bitmasks -> zero T-junctions)
    {
      const { edgeTris, vNorms, seamEdges } = analyzeTopology();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((list, key) => {
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const pu = verts[u].p;
        const pv = verts[v].p;
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const midP: Vec3 = [
          (pu[0] + pv[0]) * 0.5,
          (pu[1] + pv[1]) * 0.5,
          (pu[2] + pv[2]) * 0.5,
        ];
        const grp = tris[list[0]]?.group ?? 0;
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
          p: [
            Math.abs(pu[0]) < 0.12 && Math.abs(pv[0]) < 0.12 ? 0 : cx,
            cy,
            cz,
          ],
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

    // Pass B: Safe Equilateral Edge Flipping on Smooth Interior Edges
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

        const qBefore = Math.min(
          triEquilateralQuality(pu, pv, p0),
          triEquilateralQuality(pv, pu, p1),
        );
        const qAfter = Math.min(
          triEquilateralQuality(p0, p1, pu),
          triEquilateralQuality(p1, p0, pv),
        );
        if (qAfter <= qBefore + 0.08) return;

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

    // Pass C: Volume-Preserving Tangential Fairing (zero shrinkage, zero balloon rounding!)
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
        const midline = Math.abs(v.p[0]) < 0.12;
        const dx = sumX[vi] / cnt[vi] - v.p[0];
        const dy = sumY[vi] / cnt[vi] - v.p[1];
        const dz = sumZ[vi] / cnt[vi] - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        // Pure tangential component + tiny 10% normal damping keeps sculptural flat planes crisp!
        const tx = dx - dotN * n[0] * 0.90;
        const ty = dy - dotN * n[1] * 0.90;
        const tz = dz - dotN * n[2] * 0.90;
        v.p[0] = midline ? 0 : v.p[0] + tx * 0.36;
        v.p[1] += ty * 0.36;
        v.p[2] += tz * 0.36;
      }
    }
  }

  const out: RawSculptTri[] = [...passthrough];
  for (let ti = 0; ti < tris.length; ti++) {
    const t = tris[ti];
    if (t.dead) continue;
    out.push({
      a: [verts[t.a].p[0], verts[t.a].p[1], verts[t.a].p[2]],
      b: [verts[t.b].p[0], verts[t.b].p[1], verts[t.b].p[2]],
      c: [verts[t.c].p[0], verts[t.c].p[1], verts[t.c].p[2]],
      group: t.group,
    });
  }
  return out;
}

// ============================================================================
// 3. CREASE-AWARE BUFFERGEOMETRY COMPILER FOR 3D SCULPTED SHELLS
// ============================================================================
interface BuiltSculptedShell {
  geometry: THREE.BufferGeometry;
  dogColors: Float32Array;
  depthColors: Float32Array;
  zoneColors: Float32Array;
}

function compileSculptedShellToGeometry(opts: {
  tris: RawSculptTri[];
  creaseAngleDeg: number;
  zoneColorLin: RgbLin;
  evalColorAndAO: (
    xMm: number,
    yMm: number,
    zMm: number,
    nx: number,
    ny: number,
    nz: number,
    group: number,
  ) => { paintedLin: RgbLin; dog01: number; ao: number };
  assignRigAttribs?: (
    xMm: number,
    yMm: number,
    zMm: number,
    bodyRigOut: [number, number, number, number],
    fingerRigOut: [number, number, number, number],
  ) => void;
}): BuiltSculptedShell {
  const { tris, creaseAngleDeg, zoneColorLin } = opts;
  const triCount = tris.length;
  const cosThresh = Math.cos((creaseAngleDeg * Math.PI) / 180);

  // Precompute face unit & area-weighted normals and bucket incident faces by quantized 3D position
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

  // Build indexed vertices welded ONLY when 3D position AND smooth normal cluster match!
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
    const rnx = faceUnit[tIdx * 3];
    const rny = faceUnit[tIdx * 3 + 1];
    const rnz = faceUnit[tIdx * 3 + 2];
    const pk = qKey(p);
    const incident = posBucket.get(pk);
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
    const nx = nl > 1e-8 ? sx / nl : rnx;
    const ny = nl > 1e-8 ? sy / nl : rny;
    const nz = nl > 1e-8 ? sz / nl : rnz;

    const dedupKey = `${pk}|${group}|${Math.round(nx * 40)}_${Math.round(ny * 40)}_${Math.round(nz * 40)}`;
    const existing = vertDedup.get(dedupKey);
    if (existing !== undefined) return existing;

    const vIdx = positionsArr.length / 3;
    vertDedup.set(dedupKey, vIdx);

    const [xMm, yMm, zMm] = p;
    positionsArr.push(xMm, yMm, zMm);
    normalsArr.push(nx, ny, nz);

    const { paintedLin, dog01, ao } = opts.evalColorAndAO(
      xMm,
      yMm,
      zMm,
      nx,
      ny,
      nz,
      group,
    );
    paintedArr.push(paintedLin[0], paintedLin[1], paintedLin[2]);

    const paperShade = clamp(0.94 * (1 - dog01 * 0.82) * ao, 0.04, 0.96);
    dogArr.push(paperShade, paperShade * 0.98, paperShade * 0.96);

    const inf = sampleInfernoLinear(clamp01((zMm + 110) / 225));
    depthArr.push(inf[0], inf[1], inf[2]);

    zoneArr.push(zoneColorLin[0] * ao, zoneColorLin[1] * ao, zoneColorLin[2] * ao);

    bodyTmp[0] = 0;
    bodyTmp[1] = 0;
    bodyTmp[2] = 0;
    bodyTmp[3] = 0;
    fingerTmp[0] = 0;
    fingerTmp[1] = 0;
    fingerTmp[2] = 0;
    fingerTmp[3] = 0;
    if (opts.assignRigAttribs) {
      opts.assignRigAttribs(xMm, yMm, zMm, bodyTmp, fingerTmp);
    }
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

// ============================================================================
// 4. LAYER 2 BUILDER — TRUE 3D MULTI-PLANE ANATOMICAL BODY (`bodySkin`)
//    (Torso + Glenoid/Axilla Arms + 3D Palms & 10 Fingers + Crotch Saddle + Legs + 3D Bare Feet & 10 Toes)
// ============================================================================
interface HalfTorsoSection8 {
  y: number;
  zCenter: number;
  /** 8 points from front midline (p0) around true lateral flank wall (p3..p4) to back midline (p7) */
  pts: [
    SculptPt3,
    SculptPt3,
    SculptPt3,
    SculptPt3,
    SculptPt3,
    SculptPt3,
    SculptPt3,
    SculptPt3,
  ];
}

function makeHalfTorsoSection8(
  sgn: -1 | 1,
  yMm: number,
  halfWMm: number,
  opts?: {
    bustAddMm?: number;
    sternumDipMm?: number;
    navelDipMm?: number;
    gluteAddMm?: number;
    gluteCleftMm?: number;
    spineGrooveMm?: number;
    flankWallRatio?: number;
    pin?: boolean;
  },
): HalfTorsoSection8 {
  const side = evalSideProfileZ(yMm);
  const zC = side.zCenter;
  const hF = side.halfFront;
  const hB = side.halfBack;
  const pin = Boolean(opts?.pin);

  const bust = opts?.bustAddMm ?? 0;
  const sternDip = opts?.sternumDipMm ?? 0;
  const navelDip = opts?.navelDipMm ?? 0;
  const glute = opts?.gluteAddMm ?? 0;
  const cleft = opts?.gluteCleftMm ?? 0;
  const groove = opts?.spineGrooveMm ?? 3.2;
  const wallR = opts?.flankWallRatio ?? 0.36;

  // p0..p7: explicit sculptural planes with real Z depth across the lateral flank wall (p3 <-> p4)!
  const p0 = sp(0, yMm, zC + hF * 0.98 - sternDip - navelDip, pin);
  const p1 = sp(sgn * halfWMm * 0.40, yMm, zC + hF * 1.0 + bust, pin);
  const p2 = sp(sgn * halfWMm * 0.78, yMm, zC + hF * 0.76 + bust * 0.38, pin);
  const p3 = sp(sgn * halfWMm * 1.00, yMm, zC + hF * wallR, pin);
  const p4 = sp(sgn * halfWMm * 0.99, yMm, zC - hB * (wallR + 0.02), pin);
  const p5 = sp(sgn * halfWMm * 0.76, yMm, zC - hB * 0.78 - glute * 0.42, pin);
  const p6 = sp(sgn * halfWMm * 0.40, yMm, zC - hB * 1.0 - glute, pin);
  const p7 = sp(0, yMm, zC - hB * 0.95 + groove + cleft, pin);

  return { y: yMm, zCenter: zC, pts: [p0, p1, p2, p3, p4, p5, p6, p7] };
}

/**
 * Builds an 8-plane sculptural cross-section perpendicular to an arbitrary 3D bone frame
 * `(center, rightAxis, upFrontAxis)` — pure 3D vector algebra, ZERO trigonometry (`sin`/`cos`)!
 */
function makeOrientedOctant8(
  center: Vec3,
  axisU: Vec3, // medial -> lateral or radial -> ulnar
  axisV: Vec3, // posterior/palmar -> anterior/dorsal
  halfU: number,
  halfVFront: number,
  halfVBack: number,
  opts?: {
    flatFront?: number; // 0..1 widens anterior/dorsal flat plateau
    flatBack?: number;
    pin?: boolean;
  },
): SculptPt3[] {
  const pin = Boolean(opts?.pin);
  const fF = opts?.flatFront ?? 0.44;
  const fB = opts?.flatBack ?? 0.42;

  const mk = (ku: number, kv: number): SculptPt3 => {
    const hv = kv >= 0 ? halfVFront : halfVBack;
    return sp(
      center[0] + axisU[0] * (ku * halfU) + axisV[0] * (kv * hv),
      center[1] + axisU[1] * (ku * halfU) + axisV[1] * (kv * hv),
      center[2] + axisU[2] * (ku * halfU) + axisV[2] * (kv * hv),
      pin,
    );
  };

  // 8 ordered landmarks around the 3D limb perimeter:
  // 0: Top/Lateral +U crest (anterior bevel)
  // 1: Anterolateral / Dorsal-lateral plane
  // 2: Anterior / Dorsal center crest (+V)
  // 3: Anteromedial / Dorsal-medial plane
  // 4: Medial/Bottom -U anterior edge
  // 5: Medial/Bottom -U posterior edge (true medial/ventral wall!)
  // 6: Posterior / Palmar / Calf center crest (-V)
  // 7: Posterolateral plane (true lateral wall closes 7 -> 0!)
  return [
    mk(1.0, 0.34),
    mk(fF + 0.24, 0.88),
    mk(0.0, 1.0),
    mk(-(fF + 0.24), 0.88),
    mk(-1.0, 0.32),
    mk(-0.98, -0.34),
    mk(0.0, -1.0),
    mk(fB + 0.46, -0.52),
  ];
}

/**
 * Builds a 6-plane sculptural phalanx cross-section for individual 3D fingers & toes
 * (flat dorsal nail/phalanx plane, left/right lateral walls, soft convex palmar/plantar pad).
 */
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

  // 0: Dorsal-Left ridge, 1: Dorsal-Right ridge (flat dorsal plate!),
  // 2: Right Lateral wall, 3: Palmar-Right pad, 4: Palmar-Left pad, 5: Left Lateral wall
  return [
    mk(-0.62, 1.0),
    mk(0.62, 1.0),
    mk(1.0, 0.16),
    mk(0.58, -1.0),
    mk(-0.58, -1.0),
    mk(-1.0, 0.16),
  ];
}

function buildTrue3DAnatomicalBodyCage(
  boneLayout: ProceduralV2BoneLayout,
): RawSculptTri[] {
  const b = createSculptCageBuilder();
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  // Calibrate torso widths directly from Sora's front reference sheet (`SORA_P3D_BODY_POLY_MM`)
  const wNeckTop = 27.5;
  const wNeckBase = 36.5;
  const wClav = measureTrunkHalfWidthMm(1372, 108.0);
  const wGlenoid = measureTrunkHalfWidthMm(1318, 104.0);
  const wAxilla = measureTrunkHalfWidthMm(1262, 99.0);
  const wBust = measureTrunkHalfWidthMm(1232, 97.5);
  const wUnderBust = measureTrunkHalfWidthMm(1182, 91.5);
  const wRibLow = measureTrunkHalfWidthMm(1132, 87.5);
  const wWaist = measureTrunkHalfWidthMm(1078, 86.0);
  const wIliac = measureTrunkHalfWidthMm(1002, 108.5);
  const wHip = measureTrunkHalfWidthMm(926, 132.5);
  const wPelvisLow = measureTrunkHalfWidthMm(878, 133.5);

  // Shared 3D Crotch / Perineal Saddle Ridge on X = 0 (cleanly splits torso into Left & Right 3D thighs!)
  const zPelvisC = evalSideProfileZ(860).zCenter;
  const crotchAntMid = sp(0, 858, zPelvisC + 25.0);
  const crotchApex = sp(0, 845, zPelvisC - 2.0, true);
  const crotchPostMid = sp(0, 858, zPelvisC - 30.0);

  for (const sgn of [-1, 1] as const) {
    // ── A. 360° MULTI-PLANE TORSO & PELVIS (WITH REAL LATERAL FLANK WALLS + GLENOID SOCKET) ──
    const sNeckTop = makeHalfTorsoSection8(sgn, 1399, wNeckTop, {
      flankWallRatio: 0.42,
      spineGrooveMm: 1.0,
      pin: true,
    });
    const sNeckBase = makeHalfTorsoSection8(sgn, 1384, wNeckBase, {
      flankWallRatio: 0.40,
      spineGrooveMm: 1.5,
    });
    const sClav = makeHalfTorsoSection8(sgn, 1372, wClav, {
      sternumDipMm: 2.0,
      spineGrooveMm: 2.8,
      flankWallRatio: 0.34,
    });
    const sGlenoid = makeHalfTorsoSection8(sgn, 1318, wGlenoid, {
      bustAddMm: 3.5,
      sternumDipMm: 2.6,
      spineGrooveMm: 3.8,
    });
    const sAxilla = makeHalfTorsoSection8(sgn, 1262, wAxilla, {
      bustAddMm: 9.5,
      sternumDipMm: 4.2,
      spineGrooveMm: 4.2,
    });
    const sBust = makeHalfTorsoSection8(sgn, 1230, wBust, {
      bustAddMm: 12.2,
      sternumDipMm: 4.8,
      spineGrooveMm: 4.4,
    });
    const sUnderBust = makeHalfTorsoSection8(sgn, 1182, wUnderBust, {
      bustAddMm: 2.2,
      sternumDipMm: 1.8,
      spineGrooveMm: 4.0,
    });
    const sRibLow = makeHalfTorsoSection8(sgn, 1132, wRibLow, {
      sternumDipMm: 1.5,
      spineGrooveMm: 3.8,
    });
    const sWaist = makeHalfTorsoSection8(sgn, 1076, wWaist, {
      navelDipMm: 3.2,
      spineGrooveMm: 4.4,
    });
    const sIliac = makeHalfTorsoSection8(sgn, 1002, wIliac, {
      gluteAddMm: 3.0,
      spineGrooveMm: 3.4,
    });
    const sHip = makeHalfTorsoSection8(sgn, 926, wHip, {
      gluteAddMm: 11.5,
      gluteCleftMm: 5.5,
      spineGrooveMm: 2.5,
    });
    const sPelvisLow = makeHalfTorsoSection8(sgn, 878, wPelvisLow, {
      gluteAddMm: 10.5,
      gluteCleftMm: 7.0,
      spineGrooveMm: 2.0,
    });

    // Close top neck collar cap cleanly inside head neck root (`Y = 1399 mm`)
    const neckCapCenter = sp(0, 1399, sNeckTop.zCenter, true);
    for (let k = 0; k < 7; k++) {
      b.paintTri(
        neckCapCenter,
        sNeckTop.pts[k],
        sNeckTop.pts[k + 1],
        GRP_TORSO,
        [0, 1, 0],
      );
    }

    // Connect continuous bands above shoulder socket (NeckTop -> NeckBase -> Clavicle)
    const connectFullHalfTorso = (up: HalfTorsoSection8, lo: HalfTorsoSection8) => {
      b.paintOpenChainBand(
        up.pts,
        lo.pts,
        [0, up.y, up.zCenter],
        [0, lo.y, lo.zCenter],
        GRP_TORSO,
      );
    };
    connectFullHalfTorso(sNeckTop, sNeckBase);
    connectFullHalfTorso(sNeckBase, sClav);

    // Across the Glenoid / Axilla Shoulder Zone (`sClav -> sGlenoid -> sAxilla`):
    // Medial chest facets (0..2) and medial back facets (5..7) continue straight down the torso,
    // while lateral flank window (`p2..p5` across `sClav..sGlenoid..sAxilla`) forms a welded 8-point 3D Arm Socket!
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

    // Connect full 360° torso bands from Axilla down to Lower Pelvis
    const lowerTorsoBands = [
      sAxilla,
      sBust,
      sUnderBust,
      sRibLow,
      sWaist,
      sIliac,
      sHip,
      sPelvisLow,
    ];
    for (let i = 0; i < lowerTorsoBands.length - 1; i++) {
      connectFullHalfTorso(lowerTorsoBands[i], lowerTorsoBands[i + 1]);
    }

    // ── B. 3D GLENOID SHOULDER SOCKET -> 8-PLANE A-POSE ARM -> 3D HAND PALM & 5 FINGERS ──
    // Exact 8-vertex 3D Glenoid Ring welded directly around the torso's lateral shoulder window:
    const acromionTop = sp(
      sgn * (wClav + 12.0),
      1368,
      sClav.zCenter + 2.0,
    );
    const glenoidRing8: SculptPt3[] = [
      acromionTop, // 0: Superior Acromion Crest
      sClav.pts[2], // 1: Anterosuperior Clavicle-Deltoid
      sGlenoid.pts[2], // 2: Anterior Pectoral-Deltoid Fold
      sAxilla.pts[2], // 3: Anteroinferior Pectoral Axilla
      sp(sgn * (wAxilla + 2.5), 1260, sAxilla.zCenter), // 4: Axilla Hollow Floor
      sAxilla.pts[5], // 5: Posteroinferior Latissimus Axilla
      sGlenoid.pts[5], // 6: Posterior Scapula-Deltoid Fold
      sClav.pts[5], // 7: Posterosuperior Acromion
    ];

    // Weld top trapezius/clavicle bridge (`sClav.p2..p3..p4..p5 -> acromionTop`) and axilla floor (`sAxilla.p2..p3..p4..p5 -> glenoidRing8[4]`)
    b.paintTri(sClav.pts[2], sClav.pts[3], acromionTop, GRP_TORSO, [sgn * 0.4, 0.85, 0.3]);
    b.paintTri(sClav.pts[3], sClav.pts[4], acromionTop, GRP_TORSO, [sgn * 0.6, 0.80, 0]);
    b.paintTri(sClav.pts[4], sClav.pts[5], acromionTop, GRP_TORSO, [sgn * 0.4, 0.85, -0.3]);

    const axFloor = glenoidRing8[4];
    b.paintTri(sAxilla.pts[2], axFloor, sAxilla.pts[3], GRP_TORSO, [sgn * 0.2, -0.9, 0.3]);
    b.paintTri(sAxilla.pts[3], axFloor, sAxilla.pts[4], GRP_TORSO, [sgn * 0.2, -0.95, 0]);
    b.paintTri(sAxilla.pts[4], axFloor, sAxilla.pts[5], GRP_TORSO, [sgn * 0.2, -0.9, -0.3]);

    // Extract exact 3D A-Pose arm joints in mm from Sora's calibrated bone layout
    const shJoint: Vec3 = [
      boneLayout.shoulderR[0] * 1000 * sgn,
      boneLayout.shoulderR[1] * 1000,
      boneLayout.shoulderR[2] * 1000,
    ];
    const elJoint: Vec3 = [
      boneLayout.elbowR[0] * 1000 * sgn,
      boneLayout.elbowR[1] * 1000,
      boneLayout.elbowR[2] * 1000,
    ];
    const wrJoint: Vec3 = [
      boneLayout.wristR[0] * 1000 * sgn,
      boneLayout.wristR[1] * 1000,
      boneLayout.wristR[2] * 1000,
    ];

    // Orthonormal 3D frame perpendicular to the A-pose arm axis:
    // `armSuperior` points up-and-outward toward the deltoid crest (`0`), `armAnterior` points `+Z` (`2`)!
    const buildArmOctant = (
      center: Vec3,
      alongDir: Vec3,
      halfThickSupInf: number,
      halfAntZ: number,
      halfPostZ: number,
      flatFront = 0.42,
      pin = false,
    ): SculptPt3[] => {
      const tUnit = vNorm(alongDir);
      // Forward (+Z) orthogonalized against arm axis
      const rawAnt: Vec3 = [0, 0, 1];
      const antUnit = vNorm(vSub(rawAnt, vScale(tUnit, vDot(rawAnt, tUnit))));
      // Superior-outer crest = sgn * (antUnit x tUnit) -> points upward/outward on both L & R!
      const supUnit = vScale(vNorm(vCross(antUnit, tUnit)), sgn);

      // Map 8 vertices in exact winding agreement with `glenoidRing8` (0: Sup, 2: Ant, 4: Inf/Axilla, 6: Post)!
      const raw = makeOrientedOctant8(
        center,
        supUnit,
        antUnit,
        halfThickSupInf,
        halfAntZ,
        halfPostZ,
        { flatFront, flatBack: 0.38, pin },
      );
      return raw;
    };

    const upperArmDir = vSub(elJoint, shJoint);
    const forearmDir = vSub(wrJoint, elJoint);
    const midArmDir = vNorm(vAdd(vNorm(upperArmDir), vNorm(forearmDir)));

    const cDeltBelly: Vec3 = [
      lerp(shJoint[0], elJoint[0], 0.22),
      lerp(shJoint[1], elJoint[1], 0.22) + 4.0,
      lerp(shJoint[2], elJoint[2], 0.22),
    ];
    const cBicepMid: Vec3 = vLerp(shJoint, elJoint, 0.62);
    const cForearmHi: Vec3 = vLerp(elJoint, wrJoint, 0.26);
    const cForearmLo: Vec3 = vLerp(elJoint, wrJoint, 0.68);

    const armDelt = buildArmOctant(cDeltBelly, upperArmDir, 33.5, 29.0, 28.0, 0.40);
    const armBicep = buildArmOctant(cBicepMid, upperArmDir, 26.5, 25.5, 24.5, 0.42);
    // Elbow: sculpted posterior olecranon prominence (-Z) & flat cubital crease (+Z)
    const armElbow = buildArmOctant(elJoint, midArmDir, 23.5, 21.0, 24.5, 0.48);
    const armForeHi = buildArmOctant(cForearmHi, forearmDir, 24.5, 22.0, 21.5, 0.44);
    const armForeLo = buildArmOctant(cForearmLo, forearmDir, 18.5, 16.5, 16.0, 0.50);
    // Slender rectangular-oval wrist (`20.5 mm` wide x `13.5 mm` thick — ZERO puffy balloon cuff!)
    const armWrist = buildArmOctant(wrJoint, forearmDir, 19.5, 11.5, 11.0, 0.58);

    const glenoidCenter: Vec3 = [
      glenoidRing8.reduce((acc, q) => acc + q.p[0], 0) / 8,
      glenoidRing8.reduce((acc, q) => acc + q.p[1], 0) / 8,
      glenoidRing8.reduce((acc, q) => acc + q.p[2], 0) / 8,
    ];
    b.paintClosedContourBand(glenoidRing8, armDelt, glenoidCenter, cDeltBelly, GRP_ARM);
    b.paintClosedContourBand(armDelt, armBicep, cDeltBelly, cBicepMid, GRP_ARM);
    b.paintClosedContourBand(armBicep, armElbow, cBicepMid, elJoint, GRP_ARM);
    b.paintClosedContourBand(armElbow, armForeHi, elJoint, cForearmHi, GRP_ARM);
    b.paintClosedContourBand(armForeHi, armForeLo, cForearmHi, cForearmLo, GRP_ARM);
    b.paintClosedContourBand(armForeLo, armWrist, cForearmLo, wrJoint, GRP_ARM);

    // ── C. TRUE 3D SCULPTED HAND PALM BOX & 5 INDIVIDUAL 6-PLANE 3D FINGERS ──
    const handFingers = sgn < 0 ? boneLayout.fingersL : boneLayout.fingersR;
    const fThumb = handFingers[0];
    const fIndex = handFingers[1];
    const fMiddle = handFingers[2];
    const fRing = handFingers[3];
    const fPinky = handFingers[4];

    const toMm = (v: [number, number, number]): Vec3 => [v[0] * 1000, v[1] * 1000, v[2] * 1000];
    const mcpThumb = toMm(fThumb.mcp);
    const mcpIndex = toMm(fIndex.mcp);
    const mcpMiddle = toMm(fMiddle.mcp);
    const mcpRing = toMm(fRing.mcp);
    const mcpPinky = toMm(fPinky.mcp);

    // Mid-metacarpal palm station (flat dorsal metacarpal plane `±9.0 mm` thick, widening to knuckle fan)
    const cPalmMid: Vec3 = [
      lerp(wrJoint[0], (mcpIndex[0] + mcpPinky[0]) * 0.5, 0.52),
      lerp(wrJoint[1], (mcpIndex[1] + mcpPinky[1]) * 0.5, 0.48),
      lerp(wrJoint[2], (mcpIndex[2] + mcpPinky[2]) * 0.5, 0.50),
    ];
    const palmDir = vSub(
      [(mcpIndex[0] + mcpMiddle[0]) * 0.5, (mcpIndex[1] + mcpMiddle[1]) * 0.5, mcpMiddle[2]],
      wrJoint,
    );
    const palmMid8 = buildArmOctant(cPalmMid, palmDir, 27.5, 8.8, 8.6, 0.64);
    // Stretch radial border (0, 1, 7) slightly toward thumb base (`thenar eminence`)
    palmMid8[0] = sp(
      lerp(palmMid8[0].p[0], mcpThumb[0], 0.52),
      lerp(palmMid8[0].p[1], mcpThumb[1], 0.52) + 4.0,
      lerp(palmMid8[0].p[2], mcpThumb[2], 0.55),
    );
    palmMid8[1] = sp(
      lerp(palmMid8[1].p[0], mcpThumb[0], 0.36),
      lerp(palmMid8[1].p[1], mcpThumb[1], 0.35),
      palmMid8[1].p[2] + 2.2,
    );

    b.paintClosedContourBand(armWrist, palmMid8, wrJoint, cPalmMid, GRP_HAND);

    // Distal Metacarpal Knuckle Box (`knuckle8`) closing around the 4 finger roots (`index..pinky`)
    const cKnuckleMid: Vec3 = [
      (mcpIndex[0] + mcpMiddle[0] + mcpRing[0] + mcpPinky[0]) * 0.25,
      (mcpIndex[1] + mcpMiddle[1] + mcpRing[1] + mcpPinky[1]) * 0.25,
      (mcpIndex[2] + mcpMiddle[2] + mcpRing[2] + mcpPinky[2]) * 0.25,
    ];
    const knuckle8: SculptPt3[] = [
      sp(mcpIndex[0] + sgn * 5.0, mcpIndex[1] + 5.5, mcpIndex[2] + 2.5), // 0: Radial Index border
      sp(mcpIndex[0], mcpIndex[1] + 1.5, mcpIndex[2] + 7.2), // 1: Dorsal Index-Middle
      sp(mcpMiddle[0], mcpMiddle[1] + 1.0, mcpMiddle[2] + 7.4), // 2: Dorsal Middle-Ring
      sp(mcpRing[0], mcpRing[1] + 0.5, mcpRing[2] + 6.8), // 3: Dorsal Ring-Pinky
      sp(mcpPinky[0] - sgn * 4.5, mcpPinky[1] - 1.0, mcpPinky[2] + 2.2), // 4: Ulnar Pinky dorsal edge
      sp(mcpPinky[0] - sgn * 4.5, mcpPinky[1] - 1.5, mcpPinky[2] - 4.8), // 5: Ulnar Pinky palmar edge
      sp(mcpMiddle[0], mcpMiddle[1] - 1.0, mcpMiddle[2] - 6.8), // 6: Palmar Hollow pad
      sp(mcpIndex[0] + sgn * 3.0, mcpIndex[1] + 3.5, mcpIndex[2] - 5.8), // 7: Palmar Thenar crease
    ];
    b.paintClosedContourBand(palmMid8, knuckle8, cPalmMid, cKnuckleMid, GRP_HAND);

    // Cap the distal metacarpal knuckle ridge cleanly so the 5 individual 3D fingers emerge cleanly
    const knuckleCapC = sp(cKnuckleMid[0], cKnuckleMid[1] - 1.5, cKnuckleMid[2], true);
    for (let k = 0; k < 8; k++) {
      b.paintTri(
        knuckle8[k],
        knuckle8[(k + 1) % 8],
        knuckleCapC,
        GRP_HAND,
        vNorm(palmDir),
      );
    }

    // Helper: Build each of the 5 individual 3D 6-plane articulated fingers (`mcp -> pip -> dip -> tip`)!
    const fingerHalfWidths = [6.4, 5.6, 5.8, 5.4, 4.7];
    for (let fi = 0; fi < handFingers.length; fi++) {
      const fSpec = handFingers[fi];
      const j0 = toMm(fSpec.mcp);
      const j1 = toMm(fSpec.pip);
      const j2 = toMm(fSpec.dip);
      const j3 = toMm(fSpec.tip);
      // Slight overlap (-18%) into the palm metacarpal socket guarantees 100% gap-free flexion during curl!
      const root0 = vLerp(j0, j1, -0.22);
      const baseHW = fingerHalfWidths[fi] ?? 5.4;

      const buildDigitHexAt = (
        pos: Vec3,
        dir: Vec3,
        scaleW: number,
        scaleThick: number,
        pin = false,
      ): SculptPt3[] => {
        const dUnit = vNorm(dir);
        // Dorsal normal points forward (+Z, tilted slightly outward for thumb)
        const rawDors: Vec3 = fi === 0 ? [sgn * 0.25, 0.18, 0.95] : [0, 0.08, 0.99];
        const dorsUnit = vNorm(vSub(rawDors, vScale(dUnit, vDot(rawDors, dUnit))));
        const sideUnit = vNorm(vCross(dUnit, dorsUnit));
        return makePhalanxHex6(
          pos,
          sideUnit,
          dorsUnit,
          baseHW * scaleW,
          baseHW * 0.78 * scaleThick,
          baseHW * 0.84 * scaleThick,
          pin,
        );
      };

      const d01 = vSub(j1, root0);
      const d12 = vSub(j2, j1);
      const d23 = vSub(j3, j2);

      const hexRoot = buildDigitHexAt(root0, d01, 1.06, 1.04, true);
      const hexMcp = buildDigitHexAt(j0, d01, 1.00, 1.00);
      const hexPip = buildDigitHexAt(j1, vAdd(d01, d12), 0.91, 0.90);
      const hexDip = buildDigitHexAt(j2, vAdd(d12, d23), 0.80, 0.78);
      const preTipPos = vLerp(j2, j3, 0.76);
      const hexPreTip = buildDigitHexAt(preTipPos, d23, 0.62, 0.58, true);

      // Close proximal root cap inside palm (remeshed together with hexRoot -> 0 open edges!)
      const rootCap = sp(root0[0], root0[1], root0[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(
          rootCap,
          hexRoot[(k + 1) % 6],
          hexRoot[k],
          GRP_HAND,
          vScale(vNorm(d01), -1),
        );
      }

      b.paintClosedContourBand(hexRoot, hexMcp, root0, j0, GRP_HAND);
      b.paintClosedContourBand(hexMcp, hexPip, j0, j1, GRP_HAND);
      b.paintClosedContourBand(hexPip, hexDip, j1, j2, GRP_HAND);
      b.paintClosedContourBand(hexDip, hexPreTip, j2, preTipPos, GRP_HAND);

      // Sculpted rounded 3D distal fingertip apex
      const tipApex = sp(j3[0], j3[1], j3[2], true);
      for (let k = 0; k < 6; k++) {
        b.paintTri(
          hexPreTip[k],
          hexPreTip[(k + 1) % 6],
          tipApex,
          GRP_HAND,
          vNorm(d23),
        );
      }
    }

    // ── D. 3D PELVIC CROTCH SADDLE -> 8-PLANE SCULPTED LEG (THIGH, PATELLA KNEE, TIBIA/CALF, ANKLE) ──
    const buildLegOctantAtY = (
      yMm: number,
      fbIn: number,
      fbOut: number,
      zFrontScale: number,
      zBackScale: number,
      opts?: {
        patellaAddMm?: number;
        tibialSharpness?: number;
        calfShiftLatMm?: number;
        pin?: boolean;
      },
    ): { center: Vec3; pts: SculptPt3[] } => {
      const span = measureLegInnerOuterXMm(yMm, fbIn, fbOut);
      const side = evalSideProfileZ(yMm);
      const cx = sgn * (span.xIn + span.xOut) * 0.5;
      const hw = Math.max(14.0, (span.xOut - span.xIn) * 0.5);
      const zC = side.zCenter;
      const hF = side.halfFront * zFrontScale;
      const hB = side.halfBack * zBackScale;
      const pat = opts?.patellaAddMm ?? 0;
      const tib = opts?.tibialSharpness ?? 0; // narrows anterior crest on shin!
      const calfLat = opts?.calfShiftLatMm ?? 0;
      const pin = Boolean(opts?.pin);

      const antPlateW = lerp(0.52, 0.24, tib);
      // Same topological winding around vertical limb axis:
      // 0: Lateral-Ant, 1: Anterolateral, 2: Anterior Crest (Patella/Tibia), 3: Anteromedial,
      // 4: Medial-Ant (inner leg wall), 5: Medial-Post (inner leg wall), 6: Posterior (Hamstring/Calf), 7: Posterolateral
      const pts: SculptPt3[] = [
        sp(cx + sgn * hw, yMm, zC + hF * 0.30, pin), // 0: Lateral Ant
        sp(cx + sgn * hw * antPlateW, yMm, zC + hF * 0.88 + pat * 0.5, pin), // 1: Anterolateral
        sp(cx, yMm, zC + hF + pat, pin), // 2: Anterior Crest
        sp(cx - sgn * hw * antPlateW, yMm, zC + hF * 0.86 + pat * 0.5, pin), // 3: Anteromedial
        sp(cx - sgn * hw * 0.98, yMm, zC + hF * 0.30, pin), // 4: Medial Ant wall
        sp(cx - sgn * hw * 0.98, yMm, zC - hB * 0.34, pin), // 5: Medial Post wall
        sp(cx + sgn * calfLat, yMm, zC - hB, pin), // 6: Posterior Calf/Hamstring peak
        sp(cx + sgn * hw * 0.98, yMm, zC - hB * 0.36, pin), // 7: Lateral Post wall
      ];
      return { center: [cx, yMm, zC], pts };
    };

    const legThighRoot = buildLegOctantAtY(842, 16, 132, 0.94, 0.98);
    const legThighHi = buildLegOctantAtY(752, 19, 125, 0.92, 0.95);
    const legThighLo = buildLegOctantAtY(636, 26, 112, 0.86, 0.88);
    const legSupraKnee = buildLegOctantAtY(538, 33, 102, 0.78, 0.78);
    const legKnee = buildLegOctantAtY(492, 35, 99, 0.76, 0.74, {
      patellaAddMm: 3.6,
      tibialSharpness: 0.35,
    });
    const legInfraKnee = buildLegOctantAtY(442, 35, 98, 0.74, 0.78, {
      tibialSharpness: 0.65,
    });
    const legCalfPeak = buildLegOctantAtY(345, 31, 101, 0.72, 0.92, {
      tibialSharpness: 0.82,
      calfShiftLatMm: 3.0,
    });
    const legShinLo = buildLegOctantAtY(215, 35, 86, 0.64, 0.72, {
      tibialSharpness: 0.85,
    });
    const legSupraAnkle = buildLegOctantAtY(130, 38, 75, 0.56, 0.60, {
      tibialSharpness: 0.70,
    });
    const legAnkle = buildLegOctantAtY(88, 38, 72, 0.52, 0.56, {
      tibialSharpness: 0.50,
    });

    // Weld `sPelvisLow` (`Y = 878`) + 3D Crotch Saddle (`X = 0, Y = 845..858`) cleanly onto `legThighRoot` (`Y = 842`)!
    // Outer hip & anterior/posterior pelvis wrap directly onto thigh outer/front/back:
    const q = legThighRoot.pts;
    const pPel = sPelvisLow.pts;
    // Anterior pelvis -> anterior thigh & crotch saddle
    b.paintFacet(pPel[0], pPel[1], q[3], crotchAntMid, GRP_TORSO, [0, -0.25, 0.95]);
    b.paintFacet(pPel[1], pPel[2], q[1], q[2], GRP_TORSO, [sgn * 0.2, -0.15, 0.95]);
    b.paintTri(pPel[1], q[2], q[3], GRP_TORSO, [0, -0.15, 0.96]);
    b.paintFacet(pPel[2], pPel[3], q[0], q[1], GRP_TORSO, [sgn * 0.7, -0.1, 0.7]);
    // True lateral hip wall -> lateral thigh wall (`p3..p4 -> q0..q7`)
    b.paintFacet(pPel[3], pPel[4], q[7], q[0], GRP_TORSO, [sgn, 0, 0]);
    // Posterior glutes -> posterior thigh & crotch saddle
    b.paintFacet(pPel[4], pPel[5], q[6], q[7], GRP_TORSO, [sgn * 0.7, -0.15, -0.7]);
    b.paintTri(pPel[5], pPel[6], q[6], GRP_TORSO, [sgn * 0.25, -0.2, -0.95]);
    b.paintFacet(pPel[6], pPel[7], crotchPostMid, q[5], GRP_TORSO, [0, -0.3, -0.95]);
    b.paintTri(pPel[6], q[5], q[6], GRP_TORSO, [0, -0.25, -0.95]);
    // Inner thigh medial wall (`q4..q5`) welded to 3D Crotch Saddle (`crotchAntMid -> crotchApex -> crotchPostMid`)!
    b.paintTri(crotchAntMid, q[3], q[4], GRP_TORSO, [-sgn * 0.5, -0.5, 0.7]);
    b.paintFacet(crotchAntMid, q[4], q[5], crotchApex, GRP_TORSO, [-sgn * 0.7, -0.7, 0]);
    b.paintTri(crotchApex, q[5], crotchPostMid, GRP_TORSO, [-sgn * 0.5, -0.5, -0.7]);

    const legStations = [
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
    for (let i = 0; i < legStations.length - 1; i++) {
      b.paintClosedContourBand(
        legStations[i].pts,
        legStations[i + 1].pts,
        legStations[i].center,
        legStations[i + 1].center,
        GRP_LEG,
      );
    }

    // ── E. TRUE 3D FORWARD-PROJECTING BARE FOOT (GROUNDED ON Y = 0) + 5 INDIVIDUAL 3D TOES ──
    // Bends the 8-plane ankle collar (`Y = 88`) continuously around the L-curve into a real 3D foot:
    //  0: Lateral-Dorsal, 1: Anterolateral Dorsum, 2: Central Instep Crest, 3: Anteromedial Dorsum,
    //  4: Medial-Dorsal, 5: Medial-Plantar (with elevated Medial Arch!), 6: Central Sole / Heel, 7: Lateral-Plantar
    const buildFootStation8 = (
      xMedAbs: number,
      xLatAbs: number,
      yDorsal: number,
      zDorsal: number,
      yPlantar: number,
      zPlantar: number,
      medialArchLiftMm: number,
      obliqueLatZMm: number,
      soleFlat = false,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const cx = sgn * (xMedAbs + xLatAbs) * 0.5;
      const xLat = sgn * xLatAbs;
      const xMed = sgn * xMedAbs;
      const yMid = (yDorsal + yPlantar) * 0.5;
      const zMid = (zDorsal + zPlantar) * 0.5;
      const yMedSole = Math.max(0, yPlantar + medialArchLiftMm);
      const yLatSole = Math.max(0, yPlantar);

      const pts: SculptPt3[] = [
        sp(xLat, lerp(yPlantar, yDorsal, 0.52), lerp(zPlantar, zDorsal, 0.55) + obliqueLatZMm, soleFlat), // 0: Lateral-Dorsal
        sp(lerp(cx, xLat, 0.56), lerp(yMid, yDorsal, 0.84), lerp(zMid, zDorsal, 0.88) + obliqueLatZMm * 0.55), // 1: Dorsum-Lat
        sp(cx, yDorsal, zDorsal + obliqueLatZMm * 0.20), // 2: Central Instep Crest
        sp(lerp(cx, xMed, 0.56), lerp(yMid, yDorsal, 0.90), lerp(zMid, zDorsal, 0.92)), // 3: Dorsum-Med (higher talus!)
        sp(xMed, lerp(yMedSole, yDorsal, 0.56), lerp(zPlantar, zDorsal, 0.62)), // 4: Medial-Dorsal
        sp(lerp(cx, xMed, 0.86), yMedSole, lerp(zPlantar, zDorsal, 0.42), soleFlat), // 5: Medial-Plantar Arch
        sp(cx, Math.max(0, yPlantar), zPlantar + obliqueLatZMm * 0.25, soleFlat), // 6: Central Plantar Sole / Calcaneus
        sp(lerp(cx, xLat, 0.88), yLatSole, lerp(zPlantar, zDorsal, 0.40) + obliqueLatZMm * 0.8, soleFlat), // 7: Lateral-Plantar Sole
      ];
      return { center: [cx, yMid, zMid], pts };
    };

    // Station F1: Talus / Calcaneus Heel Apex (`Z = -44 mm` posterior heel, `Z = +24 mm` anterior ankle bend)
    const footHeelApex = buildFootStation8(37, 73, 56, 25, 16, -44, 0.0, 0.0);
    // Station F2: Grounded Plantar Heel (`Y = 0` at `Z = -32 mm`) & Sloping Upper Instep (`Y = 44, Z = +42 mm`)
    const footHeelSole = buildFootStation8(36, 74, 43, 42, 0, -32, 2.5, -1.5, true);
    // Station F3: Midfoot & Elevated Medial Plantar Arch (`+7.5 mm` arch lift on medial side, lateral sole flat on `Y = 0`!)
    const footArchMid = buildFootStation8(35, 78, 31, 58, 0, 6, 7.5, -4.5, true);
    // Station F4: Forefoot Metatarsal Ball (`Y = 0` grounded flat, oblique metatarsal bridge `Z = +74 mm` medial -> `+63 mm` lateral)
    const footMetatarsal = buildFootStation8(32, 85, 20, 74, 0, 56, 0.5, -11.0, true);

    b.paintClosedContourBand(legAnkle.pts, footHeelApex.pts, legAnkle.center, footHeelApex.center, GRP_FOOT);
    b.paintClosedContourBand(footHeelApex.pts, footHeelSole.pts, footHeelApex.center, footHeelSole.center, GRP_FOOT);
    b.paintClosedContourBand(footHeelSole.pts, footArchMid.pts, footHeelSole.center, footArchMid.center, GRP_FOOT);
    b.paintClosedContourBand(footArchMid.pts, footMetatarsal.pts, footArchMid.center, footMetatarsal.center, GRP_FOOT);

    // Close distal metatarsal face cleanly behind the 5 sculpted 3D toes
    const metaCap = sp(footMetatarsal.center[0], 9.5, 65.0, true);
    for (let k = 0; k < 8; k++) {
      b.paintTri(
        footMetatarsal.pts[k],
        footMetatarsal.pts[(k + 1) % 8],
        metaCap,
        GRP_FOOT,
        [0, 0, 1],
      );
    }

    // 5 Individual 3D Sculpted Toes (`Hallux` medial -> `5th Toe` lateral, grounded at `Y = 0`)
    const toeSpecs: Array<{
      xBase: number;
      xTip: number;
      zBase: number;
      zTip: number;
      hw: number;
      hTop: number;
    }> = [
      { xBase: 38.5, xTip: 39.2, zBase: 69.0, zTip: 102.0, hw: 6.6, hTop: 14.5 }, // Hallux
      { xBase: 50.5, xTip: 50.8, zBase: 68.0, zTip: 98.5, hw: 4.6, hTop: 12.2 }, // 2nd toe
      { xBase: 60.2, xTip: 59.8, zBase: 65.5, zTip: 93.0, hw: 4.3, hTop: 11.4 }, // 3rd toe
      { xBase: 69.4, xTip: 68.5, zBase: 62.0, zTip: 86.5, hw: 4.1, hTop: 10.6 }, // 4th toe
      { xBase: 78.0, xTip: 76.4, zBase: 58.0, zTip: 78.5, hw: 3.8, hTop: 9.6 }, // 5th pinky toe
    ];

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const sideAx: Vec3 = [1, 0, 0];
      const dorsAx: Vec3 = [0, 1, 0];

      const mkToeHex = (tFrac: number, scaleW: number, scaleH: number, pin = false) => {
        const cx = sgn * lerp(ts.xBase, ts.xTip, tFrac);
        const cz = lerp(ts.zBase, ts.zTip, tFrac);
        const hTop = ts.hTop * scaleH;
        const cy = Math.max(4.0, hTop * 0.52);
        const hex = makePhalanxHex6(
          [cx, cy, cz],
          sideAx,
          dorsAx,
          ts.hw * scaleW,
          hTop - cy,
          cy - 0.3,
          pin,
        );
        return { center: [cx, cy, cz] as Vec3, hex };
      };

      const tRoot = mkToeHex(-0.18, 1.04, 1.04, true);
      const tMid = mkToeHex(0.44, 0.94, 0.92);
      const tPreTip = mkToeHex(0.80, 0.74, 0.74, true);
      const tApex = sp(sgn * ts.xTip, ts.hTop * 0.36, ts.zTip, true);
      const tRootCap = sp(tRoot.center[0], tRoot.center[1], tRoot.center[2], true);

      for (let k = 0; k < 6; k++) {
        b.paintTri(tRootCap, tRoot.hex[(k + 1) % 6], tRoot.hex[k], GRP_FOOT, [0, 0, -1]);
      }
      b.paintClosedContourBand(tRoot.hex, tMid.hex, tRoot.center, tMid.center, GRP_FOOT);
      b.paintClosedContourBand(tMid.hex, tPreTip.hex, tMid.center, tPreTip.center, GRP_FOOT);
      for (let k = 0; k < 6; k++) {
        b.paintTri(tPreTip.hex[k], tPreTip.hex[(k + 1) % 6], tApex, GRP_FOOT, [0, 0, 1]);
      }
    }
  }

  // Adaptive PN-Hermite Botsch-Kobbelt Remeshing across the 3D body sculpture!
  return remeshSculptCageAdaptive(
    b.tris,
    (p, grp) => {
      if (grp === GRP_HAND) return Math.abs(p[0]) > 350 ? 6.5 : 8.5;
      if (grp === GRP_FOOT) return p[2] > 55 ? 6.5 : 9.5;
      if (grp === GRP_ARM) return 12.5;
      if (grp === GRP_LEG) return p[1] > 440 && p[1] < 545 ? 11.5 : 15.0;
      return 14.5;
    },
    2,
    0.075,
  );
}

// ============================================================================
// 5. LAYER 3 BUILDER — TRUE 3D ROYAL-BLUE CROPPED TANK TOP (`topOutfit`)
//    (360° Draped Bodice + Clavicle/Trapezius Shoulder Straps + Open Cropped Hem Lip)
// ============================================================================
function buildTrue3DCroppedTankTopCage(): RawSculptTri[] {
  const b = createSculptCageBuilder();
  const GRP_TOP_MAIN = 10;
  const GRP_TOP_LIP = 11;

  // Build 360° draped tank-top bodice from under-armhole (`Y = 1266`) down to free-hanging cropped hem (`Y = 1113`)
  // with sternum bust-bridge tension, gentle midriff drape flare, and real lateral flank walls!
  const makeHalfTankRow8 = (
    sgn: -1 | 1,
    yFrontCenter: number,
    yFlank: number,
    yBackCenter: number,
    halfW: number,
    clearanceMm: number,
    bustAddMm: number,
    sternumBridgeMm: number,
    pin = false,
  ): SculptPt3[] => {
    const y0 = yFrontCenter;
    const y1 = lerp(yFrontCenter, yFlank, 0.25);
    const y2 = lerp(yFrontCenter, yFlank, 0.72);
    const y3 = yFlank;
    const y4 = yFlank;
    const y5 = lerp(yBackCenter, yFlank, 0.72);
    const y6 = lerp(yBackCenter, yFlank, 0.25);
    const y7 = yBackCenter;

    const s0 = evalSideProfileZ(y0);
    const s1 = evalSideProfileZ(y1);
    const s2 = evalSideProfileZ(y2);
    const s3 = evalSideProfileZ(y3);
    const s5 = evalSideProfileZ(y5);
    const s6 = evalSideProfileZ(y6);
    const s7 = evalSideProfileZ(y7);

    const w = halfW + clearanceMm * 0.85;
    return [
      sp(0, y0, s0.zCenter + s0.halfFront + clearanceMm + sternumBridgeMm, pin),
      sp(sgn * w * 0.41, y1, s1.zCenter + s1.halfFront + bustAddMm + clearanceMm, pin),
      sp(sgn * w * 0.79, y2, s2.zCenter + s2.halfFront * 0.77 + bustAddMm * 0.38 + clearanceMm, pin),
      sp(sgn * w * 1.00, y3, s3.zCenter + s3.halfFront * 0.36 + clearanceMm * 0.45, pin),
      sp(sgn * w * 0.99, y4, s3.zCenter - s3.halfBack * 0.38 - clearanceMm * 0.45, pin),
      sp(sgn * w * 0.77, y5, s5.zCenter - s5.halfBack * 0.79 - clearanceMm, pin),
      sp(sgn * w * 0.41, y6, s6.zCenter - s6.halfBack - clearanceMm, pin),
      sp(0, y7, s7.zCenter - s7.halfBack * 0.95 + 1.4 - clearanceMm, pin),
    ];
  };

  for (const sgn of [-1, 1] as const) {
    // Upper neckline / armhole rim (`rTopOuter`: front U-scoop at `Y = 1326`, strap root `[1..2]` at `Y = 1352`, curved armhole dip at `Y = 1258`, back strap `[5..6]` at `Y = 1346`, back scoop at `Y = 1316`)
    const sF0 = evalSideProfileZ(1326);
    const sStrapF = evalSideProfileZ(1352);
    const sArmhole = evalSideProfileZ(1258);
    const sStrapB = evalSideProfileZ(1346);
    const sB0 = evalSideProfileZ(1316);

    const wArm = measureTrunkHalfWidthMm(1258, 99.0) + 3.6;
    const rTopOuter: SculptPt3[] = [
      sp(0, 1326, sF0.zCenter + sF0.halfFront + 4.4, true), // 0: Front U-scoop center
      sp(sgn * 46.0, 1352, sStrapF.zCenter + sStrapF.halfFront * 0.96 + 4.6, true), // 1: Front inner strap root
      sp(sgn * 68.5, 1352, sStrapF.zCenter + sStrapF.halfFront * 0.80 + 4.6, true), // 2: Front outer strap root
      sp(sgn * wArm, 1258, sArmhole.zCenter + sArmhole.halfFront * 0.36 + 2.6, true), // 3: Under-armhole ant
      sp(sgn * wArm * 0.99, 1258, sArmhole.zCenter - sArmhole.halfBack * 0.38 - 2.6, true), // 4: Under-armhole post
      sp(sgn * 68.5, 1346, sStrapB.zCenter - sStrapB.halfBack * 0.80 - 4.6, true), // 5: Back outer strap root
      sp(sgn * 46.0, 1346, sStrapB.zCenter - sStrapB.halfBack * 0.96 - 4.6, true), // 6: Back inner strap root
      sp(0, 1316, sB0.zCenter - sB0.halfBack * 0.95 - 4.2, true), // 7: Back scoop center
    ];

    const rUpperChest = makeHalfTankRow8(
      sgn,
      1282,
      1244,
      1278,
      measureTrunkHalfWidthMm(1254, 98.5),
      4.4,
      6.8,
      3.4,
    );
    const rBust = makeHalfTankRow8(
      sgn,
      1232,
      1222,
      1230,
      measureTrunkHalfWidthMm(1230, 97.5),
      4.2,
      12.6,
      5.4,
    );
    const rUnderBust = makeHalfTankRow8(
      sgn,
      1180,
      1180,
      1180,
      measureTrunkHalfWidthMm(1182, 91.5),
      4.4,
      3.8,
      2.2,
    );
    const rMidriff = makeHalfTankRow8(
      sgn,
      1144,
      1146,
      1144,
      measureTrunkHalfWidthMm(1144, 88.0),
      4.8,
      1.0,
      0.8,
    );
    // Free-hanging open cropped lower hem (`Y = 1113` front/back, `1118` side lift matching Panel B3!)
    const rHemOuter = makeHalfTankRow8(
      sgn,
      1113,
      1118,
      1114,
      measureTrunkHalfWidthMm(1118, 87.5),
      5.2,
      0.4,
      0.4,
      true,
    );
    const rHemInner = makeHalfTankRow8(
      sgn,
      1114,
      1119,
      1115,
      measureTrunkHalfWidthMm(1118, 87.5),
      1.2,
      0.2,
      0.0,
      true,
    );

    const rows = [rTopOuter, rUpperChest, rBust, rUnderBust, rMidriff, rHemOuter];
    for (let r = 0; r < rows.length - 1; r++) {
      const yA = rows[r][3].p[1];
      const yB = rows[r + 1][3].p[1];
      b.paintOpenChainBand(rows[r], rows[r + 1], [0, yA, 4], [0, yB, 4], GRP_TOP_MAIN);
    }

    // Crisp inward 3D cloth thickness return lip along the free-hanging cropped bottom hem!
    for (let k = 0; k < 7; k++) {
      b.paintFacet(
        rHemOuter[k],
        rHemOuter[k + 1],
        rHemInner[k + 1],
        rHemInner[k],
        GRP_TOP_LIP,
        [0, -1, 0],
        true,
        true,
      );
    }

    // True 3D Shoulder Straps arching over Clavicle & Trapezius directly from `rTopOuter[1..2]` -> `rTopOuter[6..5]`!
    const sClav = evalSideProfileZ(1378);
    const sCrest = evalSideProfileZ(1396);
    const strapInClav = sp(sgn * 47.5, 1380, sClav.zCenter + sClav.halfFront * 0.92 + 4.8, true);
    const strapOutClav = sp(sgn * 69.5, 1378, sClav.zCenter + sClav.halfFront * 0.76 + 4.8, true);
    const strapInCrest = sp(sgn * 48.5, 1397, sCrest.zCenter + 2.0, true);
    const strapOutCrest = sp(sgn * 70.5, 1392, sCrest.zCenter + 2.0, true);
    const strapInTrap = sp(sgn * 47.5, 1378, sClav.zCenter - sClav.halfBack * 0.92 - 4.8, true);
    const strapOutTrap = sp(sgn * 69.5, 1376, sClav.zCenter - sClav.halfBack * 0.76 - 4.8, true);

    const strapStations: Array<[SculptPt3, SculptPt3, Vec3]> = [
      [rTopOuter[1], rTopOuter[2], [0, 0.42, 0.90]],
      [strapInClav, strapOutClav, [0, 0.78, 0.62]],
      [strapInCrest, strapOutCrest, [0, 1.0, 0.0]],
      [strapInTrap, strapOutTrap, [0, 0.78, -0.62]],
      [rTopOuter[6], rTopOuter[5], [0, 0.42, -0.90]],
    ];
    for (let s = 0; s < strapStations.length - 1; s++) {
      const [inA, outA, nA] = strapStations[s];
      const [inB, outB, nB] = strapStations[s + 1];
      b.paintFacet(inA, outA, outB, inB, GRP_TOP_MAIN, vAdd(nA, nB));
    }
  }

  return remeshSculptCageAdaptive(
    b.tris,
    (_p, grp) => (grp === GRP_TOP_LIP ? 9.5 : 10.5),
    2,
    0.05,
  );
}

// ============================================================================
// 6. LAYER 4 BUILDER — TRUE 3D BIFURCATED DARK-NAVY DENIM SHORTS (`skirtOutfit`)
//    (360° Waistband + Denim Gluteal Bridge + 3D Crotch Saddle + 360° Folded Thigh Cuffs)
// ============================================================================
function buildTrue3DDenimShortsCage(): RawSculptTri[] {
  const b = createSculptCageBuilder();
  const GRP_SHORTS_MAIN = 20;
  const GRP_SHORTS_CUFF = 21;
  const GRP_SHORTS_LIP = 22;
  const GRP_SHORTS_POCKET = 23;

  const makeHalfPelvisDenim8 = (
    sgn: -1 | 1,
    yCenterF: number,
    ySideHip: number,
    yCenterB: number,
    baseHalfW: number,
    clearanceMm: number,
    gluteAddMm: number,
    pin = false,
  ): HalfTorsoSection8 => {
    const yMid = (yCenterF + ySideHip + yCenterB) / 3;
    const sec = makeHalfTorsoSection8(sgn, yMid, baseHalfW + clearanceMm * 0.88, {
      gluteAddMm,
      // Real denim bridges smoothly across the gluteal cleft instead of vacuum-sucking into it!
      gluteCleftMm: 0.8,
      spineGrooveMm: 1.2,
      flankWallRatio: 0.37,
      pin,
    });
    // Tilt front/side/back heights accurately to match Sora's curved waistband (`Y = 1004` center -> `1032` side hip!)
    sec.pts[0].p[1] = yCenterF;
    sec.pts[1].p[1] = lerp(yCenterF, ySideHip, 0.28);
    sec.pts[2].p[1] = lerp(yCenterF, ySideHip, 0.74);
    sec.pts[3].p[1] = ySideHip;
    sec.pts[4].p[1] = ySideHip;
    sec.pts[5].p[1] = lerp(yCenterB, ySideHip, 0.74);
    sec.pts[6].p[1] = lerp(yCenterB, ySideHip, 0.28);
    sec.pts[7].p[1] = yCenterB;

    // Expand Z clearance outside the underlying body skin
    for (let k = 0; k < 4; k++) sec.pts[k].p[2] += clearanceMm * (k === 3 ? 0.55 : 1.0);
    for (let k = 4; k < 8; k++) sec.pts[k].p[2] -= clearanceMm * (k === 4 ? 0.55 : 1.0);
    return sec;
  };

  // Shared 3D Denim Crotch Saddle on X = 0 (`Y = 838..856 mm`)
  const zDenimC = evalSideProfileZ(852).zCenter;
  const denimCrotchAnt = sp(0, 855, zDenimC + 30.0);
  const denimCrotchApex = sp(0, 839, zDenimC - 2.0, true);
  const denimCrotchPost = sp(0, 855, zDenimC - 35.0);

  for (const sgn of [-1, 1] as const) {
    const wWaistTop = measureTrunkHalfWidthMm(1018, 104.5);
    const wWaistSeam = measureTrunkHalfWidthMm(992, 112.0);
    const wHipMid = measureTrunkHalfWidthMm(935, 131.5);
    const wHipLow = measureTrunkHalfWidthMm(880, 134.0);

    const dWaistIn = makeHalfPelvisDenim8(sgn, 1005, 1031, 1018, wWaistTop, 1.0, 2.0, true);
    const dWaistTop = makeHalfPelvisDenim8(sgn, 1006, 1032, 1019, wWaistTop, 4.4, 2.5, true);
    const dWaistBot = makeHalfPelvisDenim8(sgn, 980, 1004, 992, wWaistSeam, 4.0, 5.0, true);
    const dHipMid = makeHalfPelvisDenim8(sgn, 926, 938, 930, wHipMid, 4.0, 11.8);
    const dHipLow = makeHalfPelvisDenim8(sgn, 878, 886, 880, wHipLow, 4.2, 11.0);

    // Top waistband thickness lip (`dWaistIn -> dWaistTop`)
    for (let k = 0; k < 7; k++) {
      b.paintFacet(
        dWaistIn.pts[k],
        dWaistIn.pts[k + 1],
        dWaistTop.pts[k + 1],
        dWaistTop.pts[k],
        GRP_SHORTS_LIP,
        [0, 1, 0],
        true,
        true,
      );
    }

    const pelvisRows = [dWaistTop, dWaistBot, dHipMid, dHipLow];
    for (let r = 0; r < pelvisRows.length - 1; r++) {
      b.paintOpenChainBand(
        pelvisRows[r].pts,
        pelvisRows[r + 1].pts,
        [0, pelvisRows[r].y, pelvisRows[r].zCenter],
        [0, pelvisRows[r + 1].y, pelvisRows[r + 1].zCenter],
        GRP_SHORTS_MAIN,
      );
    }

    // Bifurcate into Left & Right 360° Cylindrical-Planar Thigh Legs + Folded Denim Cuffs (`Y = 818..856 mm`)!
    const buildShortsLegRing8 = (
      yInner: number,
      yOuter: number,
      clearanceMm: number,
      pin = false,
    ): { center: Vec3; pts: SculptPt3[] } => {
      const yMid = (yInner + yOuter) * 0.5;
      const span = measureLegInnerOuterXMm(yMid, 16, 132);
      const side = evalSideProfileZ(yMid);
      const xIn = span.xIn - clearanceMm * 0.65;
      const xOut = span.xOut + clearanceMm * 0.95;
      const cx = sgn * (xIn + xOut) * 0.5;
      const hw = (xOut - xIn) * 0.5;
      const zC = side.zCenter;
      const hF = side.halfFront * 0.95 + clearanceMm;
      const hB = side.halfBack * 0.99 + clearanceMm;

      // Slanted anime shorts cuff angle: slightly higher at outer hip (`yOuter`), lower at inner thigh (`yInner`)!
      const yAt = (tOuter01: number) => lerp(yInner, yOuter, tOuter01);

      const pts: SculptPt3[] = [
        sp(cx + sgn * hw, yAt(1.0), zC + hF * 0.32, pin), // 0: Outer Lateral-Ant
        sp(cx + sgn * hw * 0.52, yAt(0.76), zC + hF * 0.89, pin), // 1: Anterolateral
        sp(cx, yAt(0.50), zC + hF, pin), // 2: Anterior Thigh Crest
        sp(cx - sgn * hw * 0.52, yAt(0.24), zC + hF * 0.87, pin), // 3: Anteromedial
        sp(cx - sgn * hw * 0.98, yAt(0.0), zC + hF * 0.32, pin), // 4: Inner Thigh Ant
        sp(cx - sgn * hw * 0.98, yAt(0.0), zC - hB * 0.35, pin), // 5: Inner Thigh Post
        sp(cx, yAt(0.50), zC - hB, pin), // 6: Posterior Sub-Glute Thigh
        sp(cx + sgn * hw * 0.99, yAt(1.0), zC - hB * 0.37, pin), // 7: Outer Lateral-Post
      ];
      return { center: [cx, yMid, zC], pts };
    };

    const legTop = buildShortsLegRing8(840, 860, 4.3);
    // Stepped folded denim cuff ledge (`+2.2 mm` extra radial thickness, `GRP_SHORTS_CUFF` keeps crisp crease!)
    const cuffTopIn = buildShortsLegRing8(834, 854, 4.2, true);
    const cuffTopOut = buildShortsLegRing8(834, 854, 6.4, true);
    const cuffBotOut = buildShortsLegRing8(817, 839, 6.3, true);
    const cuffBotIn = buildShortsLegRing8(818, 840, 1.2, true);

    // Weld `dHipLow` + 3D Denim Crotch Saddle onto `legTop` (100% closed manifold bifurcation!)
    const pPel = dHipLow.pts;
    const q = legTop.pts;
    b.paintFacet(pPel[0], pPel[1], q[3], denimCrotchAnt, GRP_SHORTS_MAIN, [0, -0.25, 0.95]);
    b.paintFacet(pPel[1], pPel[2], q[1], q[2], GRP_SHORTS_MAIN, [sgn * 0.2, -0.15, 0.95]);
    b.paintTri(pPel[1], q[2], q[3], GRP_SHORTS_MAIN, [0, -0.15, 0.96]);
    b.paintFacet(pPel[2], pPel[3], q[0], q[1], GRP_SHORTS_MAIN, [sgn * 0.7, -0.1, 0.7]);
    b.paintFacet(pPel[3], pPel[4], q[7], q[0], GRP_SHORTS_MAIN, [sgn, 0, 0]);
    b.paintFacet(pPel[4], pPel[5], q[6], q[7], GRP_SHORTS_MAIN, [sgn * 0.7, -0.15, -0.7]);
    b.paintTri(pPel[5], pPel[6], q[6], GRP_SHORTS_MAIN, [sgn * 0.25, -0.2, -0.95]);
    b.paintFacet(pPel[6], pPel[7], denimCrotchPost, q[5], GRP_SHORTS_MAIN, [0, -0.3, -0.95]);
    b.paintTri(pPel[6], q[5], q[6], GRP_SHORTS_MAIN, [0, -0.25, -0.95]);

    b.paintTri(denimCrotchAnt, q[3], q[4], GRP_SHORTS_MAIN, [-sgn * 0.5, -0.5, 0.7]);
    b.paintFacet(denimCrotchAnt, q[4], q[5], denimCrotchApex, GRP_SHORTS_MAIN, [-sgn * 0.7, -0.7, 0]);
    b.paintTri(denimCrotchApex, q[5], denimCrotchPost, GRP_SHORTS_MAIN, [-sgn * 0.5, -0.5, -0.7]);

    // Upper leg -> crisp cuff ledge -> folded denim cuff -> bottom cuff inward thickness return wall!
    b.paintClosedContourBand(legTop.pts, cuffTopIn.pts, legTop.center, cuffTopIn.center, GRP_SHORTS_MAIN);
    b.paintClosedContourBand(cuffTopIn.pts, cuffTopOut.pts, cuffTopIn.center, cuffTopOut.center, GRP_SHORTS_LIP);
    b.paintClosedContourBand(cuffTopOut.pts, cuffBotOut.pts, cuffTopOut.center, cuffBotOut.center, GRP_SHORTS_CUFF);
    b.paintClosedContourBand(cuffBotOut.pts, cuffBotIn.pts, cuffBotOut.center, cuffBotIn.center, GRP_SHORTS_LIP);

    // Sculpted 3D Pentagonal Back Patch Pocket (`|X| = 28..84 mm`, `Y = 890..966 mm`)
    const zBackHi = evalSideProfileZ(964).zCenter - evalSideProfileZ(964).halfBack - 13.8;
    const zBackLo = evalSideProfileZ(894).zCenter - evalSideProfileZ(894).halfBack - 15.2;
    const pkTopIn = sp(sgn * 28, 964, zBackHi + 1.5, true);
    const pkTopOut = sp(sgn * 84, 968, zBackHi + 7.5, true);
    const pkBotOut = sp(sgn * 82, 910, zBackLo + 7.2, true);
    const pkTip = sp(sgn * 55, 892, zBackLo - 0.6, true);
    const pkBotIn = sp(sgn * 28, 908, zBackLo + 1.5, true);
    b.paintFacet(pkTopIn, pkTopOut, pkBotOut, pkBotIn, GRP_SHORTS_POCKET, [sgn * 0.18, 0, -1], true, true);
    b.paintTri(pkBotIn, pkBotOut, pkTip, GRP_SHORTS_POCKET, [sgn * 0.18, -0.1, -1], true);
  }

  return remeshSculptCageAdaptive(
    b.tris,
    (_p, grp) => (grp === GRP_SHORTS_CUFF ? 9.0 : 10.5),
    2,
    0.05,
  );
}

// ============================================================================
// 7. LAYER 5 BUILDER — TRUE 3D CRANIAL CAP + 3D VOLUMETRIC DIAMOND/WEDGE BOB STRANDS (`hair`)
//    (Zero Monster Mash! Cranial Vault + Dark Inner Liner + 24 Sculpted 3D Space-Curve Strands)
// ============================================================================
function sampleHeadSideHairBackZ(yMm: number): number {
  const bands = SORA_P3D_HEAD_SIDE_HAIR_Z_MM;
  const n = bands.length;
  const yc = clamp(yMm, bands[0][0], bands[n - 1][0]);
  let idx = 0;
  while (idx < n - 2 && bands[idx + 1][0] < yc) idx++;
  const b0 = bands[idx];
  const b1 = bands[idx + 1];
  const t = clamp01((yc - b0[0]) / Math.max(1e-4, b1[0] - b0[0]));
  return lerp(b0[2], b1[2], t);
}

function evalCatmullRom3D(pts: ReadonlyArray<Vec3>, t01: number): Vec3 {
  const n = pts.length;
  if (n === 0) return [0, 0, 0];
  if (n === 1) return [pts[0][0], pts[0][1], pts[0][2]];
  const f = clamp01(t01) * (n - 1);
  const i1 = Math.min(n - 2, Math.floor(f));
  const u = f - i1;
  const p0 = pts[Math.max(0, i1 - 1)];
  const p1 = pts[i1];
  const p2 = pts[i1 + 1];
  const p3 = pts[Math.min(n - 1, i1 + 2)];

  const u2 = u * u;
  const u3 = u2 * u;
  const evalAxis = (k: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);

  return [evalAxis(0), evalAxis(1), evalAxis(2)];
}

/**
 * Appends a genuine 3D Volumetric Anime Hair Strand along a 3D space curve `controlCurve`
 * with a crisp 4-plane diamond/wedge cross-section (`outerRidge` crest, `leftEdge` blade,
 * `rightEdge` blade, `innerBelly` skull-facing facet), tapering to a single razor-sharp 3D point!
 */
function appendTrue3DVolumetricHairStrand(
  b: ReturnType<typeof createSculptCageBuilder>,
  opts: {
    controlCurve: ReadonlyArray<Vec3>;
    outwardHint: Vec3;
    halfWidthMm: number;
    outerRidgeMm: number;
    innerThicknessMm: number;
    segments: number;
    groupOuter: number;
    groupInner: number;
  },
): void {
  const {
    controlCurve,
    outwardHint,
    halfWidthMm,
    outerRidgeMm,
    innerThicknessMm,
    segments,
    groupOuter,
    groupInner,
  } = opts;

  const stationRings: Array<[SculptPt3, SculptPt3, SculptPt3, SculptPt3]> = [];
  const stationCenters: Vec3[] = [];

  for (let s = 0; s < segments; s++) {
    const t = s / segments; // 0 at root -> <1 before sharp tip
    const pos = evalCatmullRom3D(controlCurve, t);
    const pPrev = evalCatmullRom3D(controlCurve, Math.max(0, t - 0.04));
    const pNext = evalCatmullRom3D(controlCurve, Math.min(1, t + 0.04));
    const tang = vNorm(vSub(pNext, pPrev));

    // Local outward normal N & lateral binormal B along the 3D hair lock
    const rawOut = vNorm([
      outwardHint[0] + pos[0] * 0.0035,
      outwardHint[1],
      outwardHint[2],
    ]);
    const outN = vNorm(vSub(rawOut, vScale(tang, vDot(rawOut, tang))));
    const latB = vNorm(vCross(tang, outN));

    // Anime lock width profile: narrower at crown root, full in mid-body, sharp taper near tip
    const rootGrow = smoothstep(0.0, 0.16, t) * 0.32 + 0.68;
    const tipTaper = 1.0 - Math.pow(t, 1.85) * 0.82;
    const w = halfWidthMm * rootGrow * tipTaper;
    const hOut = outerRidgeMm * (0.45 + 0.55 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85)) * tipTaper;
    const hIn = innerThicknessMm * tipTaper;

    const pOuterRidge = sp(
      pos[0] + outN[0] * hOut,
      pos[1] + outN[1] * hOut,
      pos[2] + outN[2] * hOut,
      true, // Pin central hair strand ridge so it stays razor-crisp!
    );
    const pRightBlade = sp(
      pos[0] + latB[0] * w,
      pos[1] + latB[1] * w,
      pos[2] + latB[2] * w,
      true,
    );
    const pInnerBelly = sp(
      pos[0] - outN[0] * hIn,
      pos[1] - outN[1] * hIn,
      pos[2] - outN[2] * hIn,
    );
    const pLeftBlade = sp(
      pos[0] - latB[0] * w,
      pos[1] - latB[1] * w,
      pos[2] - latB[2] * w,
      true,
    );

    stationRings.push([pLeftBlade, pOuterRidge, pRightBlade, pInnerBelly]);
    stationCenters.push(pos);
  }

  // Close root cap at crown (`s = 0`)
  const r0 = stationRings[0];
  const rootDir = vNorm(vSub(evalCatmullRom3D(controlCurve, 0), evalCatmullRom3D(controlCurve, 0.08)));
  b.paintFacet(r0[0], r0[3], r0[2], r0[1], groupInner, rootDir, true, true);

  // Connect 4 sculpted planes along the strand (`LeftOuterPlane`, `RightOuterPlane`, `RightInnerPlane`, `LeftInnerPlane`)
  for (let s = 0; s < stationRings.length - 1; s++) {
    const up = stationRings[s];
    const lo = stationRings[s + 1];
    const cMid = vLerp(stationCenters[s], stationCenters[s + 1], 0.5);

    const hintFor = (A: SculptPt3, B: SculptPt3, C: SculptPt3, D: SculptPt3): Vec3 => {
      const qm: Vec3 = [
        (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
        (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
        (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
      ];
      return vSub(qm, cMid);
    };

    // Two crisp outer anime blade planes meeting at `pOuterRidge` (`up[1] -> lo[1]`)!
    b.paintFacet(up[0], up[1], lo[1], lo[0], groupOuter, hintFor(up[0], up[1], lo[1], lo[0]), true);
    b.paintFacet(up[1], up[2], lo[2], lo[1], groupOuter + 1, hintFor(up[1], up[2], lo[2], lo[1]), true);
    // Two dark inner skull-facing planes
    b.paintFacet(up[2], up[3], lo[3], lo[2], groupInner, hintFor(up[2], up[3], lo[3], lo[2]), true);
    b.paintFacet(up[3], up[0], lo[0], lo[3], groupInner, hintFor(up[3], up[0], lo[0], lo[3]), true);
  }

  // Taper to a single razor-sharp 3D anime strand tip at `t = 1.0`!
  const tipPos = evalCatmullRom3D(controlCurve, 1.0);
  const tipVert = sp(tipPos[0], tipPos[1], tipPos[2], true);
  const last = stationRings[stationRings.length - 1];
  const lastC = stationCenters[stationCenters.length - 1];
  b.paintTri(last[0], last[1], tipVert, groupOuter, vSub(last[1].p, lastC), true);
  b.paintTri(last[1], last[2], tipVert, groupOuter + 1, vSub(last[1].p, lastC), true);
  b.paintTri(last[2], last[3], tipVert, groupInner, vSub(last[3].p, lastC), true);
  b.paintTri(last[3], last[0], tipVert, groupInner, vSub(last[3].p, lastC), true);
}

function buildTrue3DBobHairCage(
  evalSkullFrontZ: (xMm: number, yMm: number) => number,
  evalSkullBackZ: (xMm: number, yMm: number) => number,
): RawSculptTri[] {
  const b = createSculptCageBuilder();
  const GRP_CROWN_OUTER = 30;
  const GRP_HAIR_LINER = 31; // Dark inner concave wig liner (prevents hollow gaps from below!)
  const GRP_STRAND_OUT = 32; // +33 for right facet of blade ridge

  // ── 7A. TRUE 3D 360° CRANIAL BOB DOME + DARK CONCAVE INNER WIG LINER ──
  // Wraps the upper cranium, temples, occiput, and lower back nape curtain (`Y = 1426..1728 mm`)
  // with outer hair shell + inner dark lining shell welded along the open facial/nape perimeter!
  const crownApexOut = sp(0, 1729, -4.0, true);
  const crownApexIn = sp(0, 1719, -4.0, true);

  interface HairDomeLevel {
    y: number;
    /** 6 bilateral half-dome landmarks from front hairline (`0`) around lateral wing (`2..3`) to back center (`5`) */
    outPts: SculptPt3[];
    inPts: SculptPt3[];
  }

  const buildHalfHairDome = (sgn: -1 | 1): void => {
    const yLevels = [1704, 1666, 1612, 1548, 1488, 1432];
    const levels: HairDomeLevel[] = [];

    for (let li = 0; li < yLevels.length; li++) {
      const y = yLevels[li];
      const backPeakZ = Math.min(evalSkullBackZ(0, y) - 14.0, sampleHeadSideHairBackZ(y) + 12.0);
      const isUpperCrown = y >= 1650;
      // Lateral bob wing flares gracefully out to `|X| = 140 mm` around `Y = 1520..1560`, then tapers inward at `Y = 1432`!
      const wingW =
        y >= 1695
          ? 64
          : y >= 1655
            ? 98
            : y >= 1600
              ? 122
              : y >= 1540
                ? 138
                : y >= 1480
                  ? 134
                  : 102;

      // Below `Y = 1645`, the front face window opens cleanly around the temples/ears (`zFrontEdge` recedes behind face!)
      const frontSpanX = isUpperCrown ? 0 : y >= 1600 ? 74 : y >= 1540 ? 92 : y >= 1480 ? 96 : 78;
      const zFrontHair = isUpperCrown
        ? evalSkullFrontZ(sgn * frontSpanX, y) + 7.5
        : y >= 1600
          ? 36.0
          : y >= 1540
            ? 16.0
            : y >= 1480
              ? 4.0
              : -18.0;

      const outPts: SculptPt3[] = [
        sp(sgn * frontSpanX, y, zFrontHair, !isUpperCrown || li === yLevels.length - 1),
        sp(sgn * lerp(frontSpanX, wingW, 0.58), y, lerp(zFrontHair, -6.0, 0.45)),
        sp(sgn * wingW, y, -8.0),
        sp(sgn * wingW * 0.94, y, lerp(-12.0, backPeakZ, 0.46)),
        sp(sgn * wingW * 0.54, y, lerp(-12.0, backPeakZ, 0.86)),
        sp(0, y, backPeakZ, li === yLevels.length - 1),
      ];

      // Inner dark concave liner sitting 6..10 mm inside the outer bob dome (clear of skull!)
      const inPts: SculptPt3[] = outPts.map((ptOut, ki) => {
        const px = ptOut.p[0];
        const pz = ptOut.p[2];
        const shrinkX = px === 0 ? 0 : px - sgn * Math.min(7.5, Math.abs(px) * 0.14);
        const shiftZ = ki === 0 && !isUpperCrown ? pz - 3.5 : pz + (pz < 0 ? 7.5 : -5.5);
        return sp(shrinkX, y + (li === yLevels.length - 1 ? 3.0 : -1.5), shiftZ, true);
      });

      levels.push({ y, outPts, inPts });
    }

    // Close top crown swirl to `levels[0]`
    for (let k = 0; k < 5; k++) {
      b.paintTri(crownApexOut, levels[0].outPts[k], levels[0].outPts[k + 1], GRP_CROWN_OUTER, [0, 1, 0]);
      b.paintTri(crownApexIn, levels[0].inPts[k + 1], levels[0].inPts[k], GRP_HAIR_LINER, [0, -1, 0], true);
    }

    // Outer bob dome & inner dark wig liner bands
    for (let li = 0; li < levels.length - 1; li++) {
      const up = levels[li];
      const lo = levels[li + 1];
      b.paintOpenChainBand(up.outPts, lo.outPts, [0, up.y, -15], [0, lo.y, -15], GRP_CROWN_OUTER);
      // Reverse normal hint for concave inner liner (faces inward toward head/neck so zero backface hollow gap!)
      for (let k = 0; k < 5; k++) {
        const A = up.inPts[k];
        const B = up.inPts[k + 1];
        const C = lo.inPts[k + 1];
        const D = lo.inPts[k];
        const qm: Vec3 = [
          (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
          (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
          (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
        ];
        const inwardHint = vSub([0, (up.y + lo.y) * 0.5, -10], qm);
        b.paintFacet(A, B, C, D, GRP_HAIR_LINER, inwardHint, true, true);
      }
    }

    // Weld open facial/temple edge (`k = 0` for `li >= 1`) and bottom nape hem (`li = last`) between outer dome & inner liner!
    for (let li = 1; li < levels.length - 1; li++) {
      b.paintFacet(
        levels[li].outPts[0],
        levels[li + 1].outPts[0],
        levels[li + 1].inPts[0],
        levels[li].inPts[0],
        GRP_HAIR_LINER,
        [-sgn * 0.3, 0, 1],
        true,
        true,
      );
    }
    // Bridge forehead step between `levels[0]` (`Y=1704`, closed midline) and `levels[1]` (`Y=1666`, open temple)
    b.paintFacet(
      levels[0].outPts[0],
      levels[0].outPts[1],
      levels[1].outPts[0],
      levels[1].inPts[0],
      GRP_HAIR_LINER,
      [0, -0.4, 0.9],
      true,
      true,
    );

    const bot = levels[levels.length - 1];
    for (let k = 0; k < 5; k++) {
      b.paintFacet(
        bot.outPts[k],
        bot.outPts[k + 1],
        bot.inPts[k + 1],
        bot.inPts[k],
        GRP_HAIR_LINER,
        [0, -1, 0],
        true,
        true,
      );
    }
  };

  buildHalfHairDome(-1);
  buildHalfHairDome(1);

  // ── 7B. 9 LAYERED 3D BACK & NAPE FEATHERY BOB STRANDS (180° BACK & 90° PROFILE VOLUME) ──
  const backStrandAngles = [-0.92, -0.68, -0.46, -0.23, 0.0, 0.23, 0.46, 0.68, 0.92];
  for (let i = 0; i < backStrandAngles.length; i++) {
    const u = backStrandAngles[i];
    const absU = Math.abs(u);
    const xCrown = u * 46;
    const xMid = u * 116;
    const xLo = u * 106;
    const xTip = u * 82;
    const yTip = 1403 + (i % 2 === 0 ? 0 : 12) + absU * 14;

    const zMid = Math.min(evalSkullBackZ(xMid * 0.7, 1595) - 18, sampleHeadSideHairBackZ(1595) + 14 + absU * 22);
    const zLo = Math.min(evalSkullBackZ(xLo * 0.7, 1495) - 16, -98 + absU * 28);
    const zTip = -74 + absU * 26;

    appendTrue3DVolumetricHairStrand(b, {
      controlCurve: [
        [xCrown * 0.45, 1720, -16],
        [xMid * 0.86, 1656, zMid * 0.84],
        [xMid, 1578, zMid - 4.5],
        [xLo, 1488, zLo],
        [xTip, yTip, zTip],
      ],
      outwardHint: [u * 0.75, 0.06, -1.0],
      halfWidthMm: 22.5,
      outerRidgeMm: 7.5,
      innerThicknessMm: 3.5,
      segments: 9,
      groupOuter: GRP_STRAND_OUT,
      groupInner: GRP_HAIR_LINER,
    });
  }

  // ── 7C. FLARED LATERAL 3D BOB WINGS & INWARD-CURVING CHEEK SIDEBURN LOCKS (LEFT & RIGHT) ──
  for (const sgn of [-1, 1] as const) {
    // Upper-outer flared wing lock (creates Sora's signature flared silhouette at `|X| = 149 mm, Y = 1520 mm`!)
    appendTrue3DVolumetricHairStrand(b, {
      controlCurve: [
        [sgn * 34, 1718, -2],
        [sgn * 96, 1666, 4],
        [sgn * 136, 1590, 2],
        [sgn * 150, 1524, -6],
        [sgn * 141, 1486, -12],
      ],
      outwardHint: [sgn * 1.0, 0.12, 0.05],
      halfWidthMm: 21.0,
      outerRidgeMm: 7.2,
      innerThicknessMm: 4.0,
      segments: 9,
      groupOuter: GRP_STRAND_OUT,
      groupInner: GRP_HAIR_LINER,
    });

    // Mid-posterior wing lock bridging lateral wing to back bob curtain (eliminates any 90° profile flat spot!)
    appendTrue3DVolumetricHairStrand(b, {
      controlCurve: [
        [sgn * 38, 1715, -10],
        [sgn * 104, 1652, -26],
        [sgn * 138, 1572, -38],
        [sgn * 142, 1502, -42],
        [sgn * 124, 1456, -46],
      ],
      outwardHint: [sgn * 0.88, 0.08, -0.48],
      halfWidthMm: 21.5,
      outerRidgeMm: 7.0,
      innerThicknessMm: 3.8,
      segments: 9,
      groupOuter: GRP_STRAND_OUT,
      groupInner: GRP_HAIR_LINER,
    });

    // Lower tucked sub-wing feather
    appendTrue3DVolumetricHairStrand(b, {
      controlCurve: [
        [sgn * 84, 1628, -8],
        [sgn * 118, 1564, -14],
        [sgn * 126, 1504, -18],
        [sgn * 110, 1458, -22],
      ],
      outwardHint: [sgn * 0.94, -0.05, -0.22],
      halfWidthMm: 16.5,
      outerRidgeMm: 5.6,
      innerThicknessMm: 3.2,
      segments: 7,
      groupOuter: GRP_STRAND_OUT,
      groupInner: GRP_HAIR_LINER,
    });

    // Cheek-framing inward-curving sideburn lock hugging Sora's jawline (`|X| = 54..92 mm`, `Y = 1474..1658 mm`)
    appendTrue3DVolumetricHairStrand(b, {
      controlCurve: [
        [sgn * 62, 1682, evalSkullFrontZ(sgn * 62, 1682) + 8],
        [sgn * 90, 1626, evalSkullFrontZ(sgn * 84, 1626) + 9],
        [sgn * 88, 1562, evalSkullFrontZ(sgn * 80, 1562) + 8],
        [sgn * 76, 1508, evalSkullFrontZ(sgn * 70, 1508) + 8],
        [sgn * 57, 1474, evalSkullFrontZ(sgn * 55, 1474) + 5],
      ],
      outwardHint: [sgn * 0.72, 0.04, 0.68],
      halfWidthMm: 15.5,
      outerRidgeMm: 5.8,
      innerThicknessMm: 3.0,
      segments: 9,
      groupOuter: GRP_STRAND_OUT,
      groupInner: GRP_HAIR_LINER,
    });
  }

  // ── 7D. ASYMMETRIC 3D FRONT BANGS (MATCHING PANEL H1: CENTRAL SWEEP + LEFT SPLIT + RIGHT FOREHEAD WINDOW) ──
  // 1. Hero central sweeping bang lock (`crown (4, 1718)` -> curves gently right -> tapers to `(-9, 1563)`)
  appendTrue3DVolumetricHairStrand(b, {
    controlCurve: [
      [2, 1720, evalSkullFrontZ(2, 1712) + 8],
      [10, 1680, evalSkullFrontZ(10, 1680) + 10],
      [11, 1636, evalSkullFrontZ(11, 1636) + 10],
      [2, 1596, evalSkullFrontZ(2, 1596) + 8.5],
      [-9, 1563, evalSkullFrontZ(-9, 1563) + 5.5],
    ],
    outwardHint: [0.04, 0.14, 1.0],
    halfWidthMm: 18.5,
    outerRidgeMm: 6.4,
    innerThicknessMm: 2.8,
    segments: 9,
    groupOuter: GRP_STRAND_OUT,
    groupInner: GRP_HAIR_LINER,
  });

  // 2. Left inner brow-grazing bang lock (`(-16, 1714)` -> `(-44, 1580)`)
  appendTrue3DVolumetricHairStrand(b, {
    controlCurve: [
      [-14, 1718, evalSkullFrontZ(-14, 1710) + 8],
      [-26, 1676, evalSkullFrontZ(-26, 1676) + 9.5],
      [-35, 1632, evalSkullFrontZ(-35, 1632) + 9.0],
      [-43, 1598, evalSkullFrontZ(-43, 1598) + 7.5],
      [-49, 1575, evalSkullFrontZ(-49, 1575) + 5.0],
    ],
    outwardHint: [-0.24, 0.14, 0.96],
    halfWidthMm: 16.0,
    outerRidgeMm: 5.8,
    innerThicknessMm: 2.6,
    segments: 8,
    groupOuter: GRP_STRAND_OUT,
    groupInner: GRP_HAIR_LINER,
  });

  // 3. Left outer temple bang sweep (`(-38, 1706)` -> `(-74, 1584)`)
  appendTrue3DVolumetricHairStrand(b, {
    controlCurve: [
      [-34, 1712, evalSkullFrontZ(-34, 1706) + 8],
      [-54, 1672, evalSkullFrontZ(-54, 1672) + 9.0],
      [-68, 1628, evalSkullFrontZ(-66, 1628) + 8.5],
      [-75, 1586, evalSkullFrontZ(-70, 1586) + 6.0],
    ],
    outwardHint: [-0.46, 0.14, 0.88],
    halfWidthMm: 15.5,
    outerRidgeMm: 5.4,
    innerThicknessMm: 2.6,
    segments: 8,
    groupOuter: GRP_STRAND_OUT,
    groupInner: GRP_HAIR_LINER,
  });

  // 4. Right asymmetric part accent lock (frames the LEFT edge of the open right forehead window!)
  appendTrue3DVolumetricHairStrand(b, {
    controlCurve: [
      [16, 1716, evalSkullFrontZ(16, 1710) + 8],
      [27, 1678, evalSkullFrontZ(27, 1678) + 9.2],
      [29, 1638, evalSkullFrontZ(29, 1638) + 8.2],
      [23, 1604, evalSkullFrontZ(23, 1604) + 5.8],
    ],
    outwardHint: [0.18, 0.14, 0.97],
    halfWidthMm: 11.0,
    outerRidgeMm: 4.8,
    innerThicknessMm: 2.2,
    segments: 7,
    groupOuter: GRP_STRAND_OUT,
    groupInner: GRP_HAIR_LINER,
  });

  // 5. Right temple sweep lock (frames the RIGHT edge of the open right forehead window `X = +36..+58`!)
  appendTrue3DVolumetricHairStrand(b, {
    controlCurve: [
      [34, 1712, evalSkullFrontZ(34, 1706) + 8],
      [58, 1680, evalSkullFrontZ(58, 1680) + 9.0],
      [76, 1636, evalSkullFrontZ(72, 1636) + 8.8],
      [81, 1584, evalSkullFrontZ(74, 1584) + 6.2],
    ],
    outwardHint: [0.48, 0.14, 0.86],
    halfWidthMm: 16.5,
    outerRidgeMm: 5.8,
    innerThicknessMm: 2.8,
    segments: 8,
    groupOuter: GRP_STRAND_OUT,
    groupInner: GRP_HAIR_LINER,
  });

  return remeshSculptCageAdaptive(
    b.tris,
    (_p, grp) => (grp === GRP_CROWN_OUTER ? 12.0 : 10.5),
    1,
    0.04,
  );
}

// ============================================================================
// 8. CEL-PAINTERLY / FORTICHE ANIME MATERIAL (ZERO RUBBERY PBR BALLOON SHADING)
// ============================================================================
interface SoraV11ShaderUniforms {
  uKeyLightDir: { value: THREE.Vector3 };
  uShadowStrength: { value: number };
  uCelMode: { value: number };
  uIsHair: { value: number };
  uIsSkin: { value: number };
}

function createSoraV11CelPainterlyMaterial(
  layerId: SoraPintura3DLayerId,
): THREE.MeshStandardMaterial {
  const isHair = layerId === 'hair';
  const isSkin = layerId === 'bodySkin' || layerId === 'headFace';

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.10,
    side: THREE.FrontSide,
  });

  const customUniforms: SoraV11ShaderUniforms = {
    uKeyLightDir: { value: new THREE.Vector3(-0.48, 0.52, 0.71).normalize() },
    uShadowStrength: { value: 1.05 },
    uCelMode: { value: 1.0 },
    uIsHair: { value: isHair ? 1.0 : 0.0 },
    uIsSkin: { value: isSkin ? 1.0 : 0.0 },
  };
  mat.userData.v11Uniforms = customUniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKeyLightDir = customUniforms.uKeyLightDir;
    shader.uniforms.uShadowStrength = customUniforms.uShadowStrength;
    shader.uniforms.uCelMode = customUniforms.uCelMode;
    shader.uniforms.uIsHair = customUniforms.uIsHair;
    shader.uniforms.uIsSkin = customUniforms.uIsSkin;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aVertexAO;
        varying float vVertexAO;
        varying vec3 vWorldNormalV11;
        varying vec3 vWorldPosV11;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.65, 1.0);`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosV11 = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalV11 = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uKeyLightDir;
        uniform float uShadowStrength;
        uniform float uCelMode;
        uniform float uIsHair;
        uniform float uIsSkin;
        varying float vVertexAO;
        varying vec3 vWorldNormalV11;
        varying vec3 vWorldPosV11;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uCelMode > 0.5) {
          vec3 Nw = normalize(vWorldNormalV11);
          vec3 Lw = normalize(uKeyLightDir);
          vec3 Vw = normalize(cameraPosition - vWorldPosV11);
          float ndotl = dot(Nw, Lw);
          float aoTerm = mix(1.0, vVertexAO, 0.65);

          float celLit = smoothstep(-0.14, 0.18, ndotl + (aoTerm - 0.88) * 0.55);
          float terminator = smoothstep(-0.14, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.22, ndotl));

          vec3 purePaint = diffuseColor.rgb;
          vec3 skinShadowTint = vec3(0.80, 0.66, 0.65);
          vec3 clothHairShadowTint = vec3(0.68, 0.68, 0.78);
          vec3 shadowMult = mix(clothHairShadowTint, skinShadowTint, uIsSkin);
          float shadowDepth = clamp(uShadowStrength * 0.34, 0.10, 0.52);

          vec3 celShadowCol = purePaint * mix(vec3(1.0), shadowMult, shadowDepth * 1.65);
          vec3 celCol = mix(celShadowCol, purePaint * 1.01, celLit);

          vec3 warmTermCol = purePaint * vec3(1.05, 0.84, 0.74);
          celCol = mix(celCol, warmTermCol, terminator * uIsSkin * 0.18);

          if (uIsHair > 0.5) {
            vec3 Hw = normalize(Lw + Vw);
            float nh = max(0.0, dot(Nw, Hw));
            float hairHalo = smoothstep(0.76, 0.86, nh) * celLit;
            celCol = mix(celCol, purePaint + vec3(0.09, 0.07, 0.14), hairHalo * 0.42);
          }

          float rim = 1.0 - max(0.0, dot(Nw, Vw));
          float rimStep = smoothstep(0.74, 0.90, rim) * smoothstep(-0.35, 0.25, Nw.y);
          celCol += purePaint * rimStep * 0.08;

          gl_FragColor = vec4(celCol * mix(1.0, vVertexAO, 0.38), diffuseColor.a);
        } else {
          gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.70);
        }`,
      );
  };

  mat.customProgramCacheKey = () => `sora_pintura3d_v11_true3d_cel_${layerId}`;
  return mat;
}

export function syncSoraPintura3DV11Lighting(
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
  const layerIds: SoraPintura3DLayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'hair',
  ];

  for (const id of layerIds) {
    const u = char.layers[id].material.userData.v11Uniforms as SoraV11ShaderUniforms | undefined;
    if (!u) continue;
    u.uKeyLightDir.value.set(lx, ly, lz).normalize();
    u.uShadowStrength.value = lighting.shadowStrength;
    u.uCelMode.value = celActive;
  }
}

export function applySoraPintura3DV11VisualMode(
  char: SoraPintura3DCharacter,
  mode: SoraPintura3DColorMode,
  showHair: boolean,
  showOutfit: boolean,
  showWireframe: boolean,
  showDoGInk3D: boolean,
): void {
  char.layers.hair.mesh.visible = showHair;
  char.layers.topOutfit.mesh.visible = showOutfit;
  char.layers.skirtOutfit.mesh.visible = showOutfit;

  const layerIds: SoraPintura3DLayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'hair',
  ];

  for (const id of layerIds) {
    const entry = char.layers[id];
    const mat = entry.material;
    mat.wireframe = showWireframe;
    const u = mat.userData.v11Uniforms as SoraV11ShaderUniforms | undefined;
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

  char.inkLines.lineSegments.visible =
    showDoGInk3D && showOutfit && mode !== 'depth' && mode !== 'normal';
  char.inkLines.material.opacity = mode === 'dog' ? 0.90 : 0.42;
}

// ============================================================================
// 9. 80-BONE SKELETON, WEIGHTS & SKINNED 3D DoG INK LINES
// ============================================================================
function makeBodyRigAssigner(layout: ProceduralV2BoneLayout) {
  return (
    xMm: number,
    yMm: number,
    _zMm: number,
    bodyOut: [number, number, number, number],
    fingerOut: [number, number, number, number],
  ) => {
    const ax = Math.abs(xMm);
    const sgn = xMm < 0 ? -1 : 1;

    const armStart = 112 + Math.max(0, (1080 - yMm) * 0.10);
    if (yMm > 760 && yMm < 1390 && ax > armStart) {
      const armW = smoothstep(armStart, armStart + 36, ax);
      bodyOut[0] = sgn;
      bodyOut[1] = armW;

      if (ax > 322 && yMm < 958) {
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
        if (bestDist < 24 && bestCurlT > 0.04) {
          fingerOut[1] = bestId;
          fingerOut[2] = bestCurlT;
        }
      }
      return;
    }

    if (yMm < 915) {
      const upperLegW = smoothstep(915, 845, yMm);
      const lowerLegW = upperLegW * smoothstep(535, 455, yMm);
      bodyOut[2] = sgn;
      bodyOut[3] = upperLegW;
      fingerOut[0] = lowerLegW;
    }
  };
}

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

function computeSkinWeightsForGeometry(
  geom: THREE.BufferGeometry,
  layerId: SoraPintura3DLayerId,
  boneMap: Record<string, number>,
): { skinIndex: Uint16Array; skinWeight: Float32Array } {
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const aBodyRig = geom.getAttribute('aBodyRig') as THREE.BufferAttribute;
  const aFingerRig = geom.getAttribute('aFingerRig') as THREE.BufferAttribute;
  const aFaceMouthRig = geom.getAttribute('aFaceMouthRig') as THREE.BufferAttribute;
  const aFaceEyeRig = geom.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;

  const vCount = pos.count;
  const skinIndex = new Uint16Array(vCount * 4);
  const skinWeight = new Float32Array(vCount * 4);
  const b = (name: string) => boneMap[name] ?? 0;

  for (let i = 0; i < vCount; i++) {
    const xMm = pos.getX(i);
    const yMm = pos.getY(i);
    const zMm = pos.getZ(i);
    const sfx = xMm < 0 ? 'L' : 'R';

    const armSide = aBodyRig.getX(i);
    const armW = aBodyRig.getY(i);
    const legSide = aBodyRig.getZ(i);
    const upperLegW = aBodyRig.getW(i);

    const lowerLegW = aFingerRig.getX(i);
    const fingerId = aFingerRig.getY(i);
    const fingerCurlW = aFingerRig.getZ(i);
    const irisTrackW = aFingerRig.getW(i);

    const jawW = aFaceMouthRig.getX(i);
    const upperLipW = aFaceMouthRig.getY(i);
    const lowerLipW = aFaceMouthRig.getZ(i);
    const mouthCornerSide = aFaceMouthRig.getW(i);

    const mouthCavW = aFaceEyeRig.getX(i);
    const upperLidW = aFaceEyeRig.getY(i);
    const lowerLidW = aFaceEyeRig.getZ(i);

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
        const headT = smoothstep(1388, 1438, yMm);
        addW(b('head'), headT);
        addW(b('neck'), 1 - headT);
      }
    } else if (layerId === 'hair') {
      const tipBlend = (1 - smoothstep(1395, 1495, yMm)) * smoothstep(25, -45, zMm);
      addW(b('head'), 1 - tipBlend * 0.36);
      addW(b('hairBack_mid'), tipBlend * 0.36);
    } else if (layerId !== 'skirtOutfit' && Math.abs(armSide) > 0.5 && armW > 0.001) {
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
        if (ax < 152) {
          const u = smoothstep(112, 152, ax);
          addW(b('chest'), 1 - u * armW);
          addW(b(`upperArm_${sideTag}`), u * armW);
        } else if (ax < 236) {
          const u = smoothstep(198, 240, ax);
          addW(b(`upperArm_${sideTag}`), 1 - u);
          addW(b(`forearm_${sideTag}`), u);
        } else if (ax < 328) {
          const u = smoothstep(294, 330, ax);
          addW(b(`forearm_${sideTag}`), 1 - u);
          addW(b(`hand_${sideTag}`), u);
        } else {
          addW(b(`hand_${sideTag}`), 1.0);
        }
      }
    } else if (Math.abs(legSide) > 0.5 && upperLegW > 0.001) {
      const sideTag = legSide < 0 ? 'L' : 'R';
      if (yMm < 65) {
        const toeT = smoothstep(55, 22, yMm) * smoothstep(42, 74, zMm);
        addW(b(`foot_${sideTag}`), 1 - toeT);
        addW(b(`toeBase_${sideTag}`), toeT);
      } else if (lowerLegW > 0.01) {
        const ankleT = smoothstep(125, 72, yMm);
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
      if (yMm >= 1392) {
        const t = smoothstep(1388, 1435, yMm);
        addW(b('head'), t);
        addW(b('neck'), 1 - t);
      } else if (yMm >= 1265) {
        const t = smoothstep(1285, 1395, yMm);
        addW(b('neck'), t);
        addW(b('chest'), 1 - t);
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

function buildSkinnedDoGInkSystemV11(
  rawGeomsMm: Record<SoraPintura3DLayerId, THREE.BufferGeometry>,
  rawSkins: Record<SoraPintura3DLayerId, { skinIndex: Uint16Array; skinWeight: Float32Array }>,
): SoraPintura3DInkLines {
  const CELL = 18;
  interface GridVertexRef {
    x: number;
    y: number;
    z: number;
    sIdx: [number, number, number, number];
    sW: [number, number, number, number];
  }

  const indexLayer = (layerIds: SoraPintura3DLayerId[], frontSide: boolean) => {
    const map = new Map<string, GridVertexRef[]>();
    for (const lid of layerIds) {
      const pos = rawGeomsMm[lid].getAttribute('position') as THREE.BufferAttribute;
      const norm = rawGeomsMm[lid].getAttribute('normal') as THREE.BufferAttribute;
      const sk = rawSkins[lid];
      for (let i = 0; i < pos.count; i++) {
        const nz = norm.getZ(i);
        if (frontSide ? nz < -0.15 : nz > 0.15) continue;
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const key = `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`;
        const i4 = i * 4;
        const item: GridVertexRef = {
          x,
          y,
          z,
          sIdx: [sk.skinIndex[i4], sk.skinIndex[i4 + 1], sk.skinIndex[i4 + 2], sk.skinIndex[i4 + 3]],
          sW: [sk.skinWeight[i4], sk.skinWeight[i4 + 1], sk.skinWeight[i4 + 2], sk.skinWeight[i4 + 3]],
        };
        const arr = map.get(key);
        if (arr) arr.push(item);
        else map.set(key, [item]);
      }
    }
    return map;
  };

  const outfitFrontMap = indexLayer(['topOutfit', 'skirtOutfit', 'bodySkin'], true);
  const hairFrontMap = indexLayer(['hair'], true);
  const hairBackMap = indexLayer(['hair'], false);

  const projectPoint = (
    map: Map<string, GridVertexRef[]>,
    wx: number,
    wy: number,
    frontSide: boolean,
    zOffsetMm: number,
  ): GridVertexRef | null => {
    const gx = Math.floor(wx / CELL);
    const gy = Math.floor(wy / CELL);
    let best: GridVertexRef | null = null;
    let bestScore = 1e9;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = map.get(`${gx + dx}_${gy + dy}`);
        if (!bucket) continue;
        for (const cand of bucket) {
          const d2 = Math.hypot(cand.x - wx, cand.y - wy);
          if (d2 > 16.5) continue;
          const zBias = frontSide ? -cand.z * 0.08 : cand.z * 0.08;
          const score = d2 + zBias;
          if (score < bestScore) {
            bestScore = score;
            best = cand;
          }
        }
      }
    }
    if (!best) return null;
    return {
      x: (wx * 0.68 + best.x * 0.32) * WORLD_SCALE,
      y: (wy * 0.68 + best.y * 0.32) * WORLD_SCALE,
      z: (best.z + (frontSide ? zOffsetMm : -zOffsetMm)) * WORLD_SCALE,
      sIdx: best.sIdx,
      sW: best.sW,
    };
  };

  const restPos: number[] = [];
  const skinIdx: number[] = [];
  const skinW: number[] = [];
  const colors: number[] = [];
  let segmentCount = 0;

  const emitChains = (
    chains: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
    map: Map<string, GridVertexRef[]>,
    frontSide: boolean,
    zOffsetMm: number,
    inkCol: RgbLin,
  ) => {
    for (const chain of chains) {
      let prev: GridVertexRef | null = null;
      for (const [wx, wy] of chain) {
        const hit = projectPoint(map, wx, wy, frontSide, zOffsetMm);
        if (prev && hit) {
          const dist = Math.hypot(hit.x - prev.x, hit.y - prev.y, hit.z - prev.z);
          if (dist >= 0.001 && dist <= 0.048) {
            restPos.push(prev.x, prev.y, prev.z, hit.x, hit.y, hit.z);
            skinIdx.push(...prev.sIdx, ...hit.sIdx);
            skinW.push(...prev.sW, ...hit.sW);
            colors.push(...inkCol, ...inkCol);
            segmentCount++;
          }
        }
        prev = hit;
      }
    }
  };

  emitChains(
    SORA_P3D_DOG_STROKES_OUTFIT_MM,
    outfitFrontMap,
    true,
    1.5,
    hexLin('#1a2338'),
  );
  emitChains(
    SORA_P3D_DOG_STROKES_HAIR_FRONT_MM,
    hairFrontMap,
    true,
    1.4,
    hexLin('#211a38'),
  );
  emitChains(
    SORA_P3D_DOG_STROKES_HAIR_BACK_MM,
    hairBackMap,
    false,
    1.4,
    hexLin('#211a38'),
  );

  const restPositions = new Float32Array(restPos);
  const livePositions = new Float32Array(restPos);
  const geom = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(livePositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute('position', posAttr);
  geom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));

  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const lineSegments = new THREE.LineSegments(geom, material);
  lineSegments.name = 'SoraPintura3DV11_DoGInk3D';
  lineSegments.frustumCulled = false;
  lineSegments.renderOrder = 3;

  return {
    lineSegments,
    material,
    restPositions,
    livePositions,
    skinIndices: new Uint16Array(skinIdx),
    skinWeights: new Float32Array(skinW),
    segmentCount,
  };
}

// ============================================================================
// 10. MAIN SORA V1.1 CHARACTER ASSEMBLER (ZERO MONSTER MASH — 100% TRUE 3D)
// ============================================================================
export function buildSoraPintura3DV11Character(): SoraPintura3DCharacter {
  const { sprays, depths } = getDecodedV11Grids();
  const boneLayout = buildSoraPintura3DBoneLayout();
  const assignRig = makeBodyRigAssigner(boneLayout);

  const skinBaseLin = hexLin(SORA_P3D_PALETTE.skinBase);
  const skinShadeLin = hexLin(SORA_P3D_PALETTE.skinShade);
  const skinLitLin = hexLin(SORA_P3D_PALETTE.skinLit);
  const skinBlushLin = hexLin(SORA_P3D_PALETTE.skinBlush);
  const nailPinkLin = mixRgb(skinLitLin, skinBlushLin, 0.22);

  const topBaseLin = hexLin(SORA_P3D_PALETTE.tankTopBase);
  const topLitLin = hexLin(SORA_P3D_PALETTE.tankTopLit);
  const topShadowLin = hexLin(SORA_P3D_PALETTE.tankTopShadow);

  const shortsBaseLin = hexLin(SORA_P3D_PALETTE.shortsBase);
  const shortsShadowLin = hexLin(SORA_P3D_PALETTE.shortsShadow);
  const shortsStitchLin = hexLin(SORA_P3D_PALETTE.shortsStitch);

  const hairBaseLin = hexLin(SORA_P3D_PALETTE.hairBase);
  const hairShadowLin = hexLin(SORA_P3D_PALETTE.hairShadow);
  const hairDeepLin = hexLin(SORA_P3D_PALETTE.hairDeep);
  const hairLavenderLin = hexLin(SORA_P3D_PALETTE.hairHighlightLavender);

  // ── LAYER 1: HD True 3D Head, Golden-Amber Eyes, Nose, Ears & Articulated Mouth ──
  const headMetrics: ProceduralV2HeadMetrics = {
    headCenterXMm: 0,
    eyeOffXMm: SORA_P3D_METRICS_MM.eyeOffXMm,
    eyeYMm: SORA_P3D_METRICS_MM.eyeYMm,
    noseYMm: 1511.0,
    mouthYMm: 1478.5,
    chinYMm: SORA_P3D_METRICS_MM.chinYMm,
    crownYMm: 1716.0,
    neckYMm: 1392.0,
    headRxMm: 78.0,
    eyeRadXMm: 19.6,
    eyeRadYMm: 14.4,
    mouthHalfWMm: 16.8,
    headCenterZMm: 4.0,
    headHalfFrontZMm: 74.0,
    headHalfBackZMm: 76.0,
    neckZCenterMm: 4.0,
  };

  const headBuilt = buildCapturedTrue3DHeadAndFace(headMetrics, {
    skin: SORA_P3D_PALETTE.skinBase,
    blush: SORA_P3D_PALETTE.skinBlush,
    lip: SORA_P3D_PALETTE.lip,
    iris: SORA_P3D_PALETTE.irisAmberMid,
    hair: SORA_P3D_PALETTE.hairShadow,
  });

  // ── LAYER 2: True 3D Multi-Plane Anatomical Body (`bodySkin`) ──
  const bodyTris = buildTrue3DAnatomicalBodyCage(boneLayout);
  const bodyShell = compileSculptedShellToGeometry({
    tris: bodyTris,
    creaseAngleDeg: 58,
    zoneColorLin: hexLin('#f59e0b'),
    assignRigAttribs: assignRig,
    evalColorAndAO: (xMm, yMm, zMm, _nx, ny, nz, grp) => {
      const ax = Math.abs(xMm);
      const frontBlend = smoothstep(-0.18, 0.42, nz);
      // Inset X lookup slightly from silhouette edge so 2D outline ink never bleeds onto lateral 3D walls!
      const xSample = xMm * 0.90;
      const sampled = sampleSprayLin(sprays.bodySkinFront, xSample, yMm, skinBaseLin);
      const dog01 = sampleByte01(depths.bodyDressedDog, xSample, yMm) * frontBlend;

      const cleanFront = mixRgb(sampled, skinBaseLin, 0.34);
      const spineShade = nz < -0.2 && ax < 22 && yMm > 880 ? Math.exp(-Math.pow(xMm / 16, 2)) * 0.14 : 0;
      const kneeWarm =
        Math.exp(-(Math.pow((ax - 66) / 28, 2) + Math.pow((yMm - 492) / 36, 2))) *
        Math.max(0, nz) *
        0.10;
      const elbowWarm =
        Math.exp(-(Math.pow((ax - 222) / 26, 2) + Math.pow((yMm - 1168) / 32, 2))) *
        Math.max(0, -nz) *
        0.12;

      let col = mixRgb(
        mixRgb(skinBaseLin, skinShadeLin, clamp01(0.14 + spineShade)),
        cleanFront,
        frontBlend,
      );
      col = mixRgb(col, skinBlushLin, clamp01(kneeWarm + elbowWarm));

      // Subtle delicate nail tone on dorsal distal fingertips & toe tips
      if ((grp === 3 && ax > 372 && nz > 0.4) || (grp === 5 && zMm > 76 && ny > 0.45)) {
        col = mixRgb(col, nailPinkLin, 0.35);
      }

      const underBustAO =
        Math.exp(-Math.pow((yMm - 1182) / 22, 2)) * smoothstep(90, 20, ax) * Math.max(0, nz) * 0.08;
      const crotchAO =
        Math.exp(-(Math.pow(ax / 34, 2) + Math.pow((yMm - 852) / 26, 2))) * 0.14;
      const soleAO = grp === 5 && yMm < 6 ? 0.12 : 0;
      const ao = clamp(0.95 - underBustAO - crotchAO - soleAO + ny * 0.03, 0.74, 1.0);

      return { paintedLin: col, dog01, ao };
    },
  });

  // ── LAYER 3: True 3D Cropped Royal-Blue Tank Top (`topOutfit`) ──
  const topTris = buildTrue3DCroppedTankTopCage();
  const topShell = compileSculptedShellToGeometry({
    tris: topTris,
    creaseAngleDeg: 46,
    zoneColorLin: hexLin('#2563eb'),
    assignRigAttribs: assignRig,
    evalColorAndAO: (xMm, yMm, _zMm, _nx, ny, nz, grp) => {
      if (grp === 11) {
        return {
          paintedLin: mixRgb(topShadowLin, hexLin('#0c1e4a'), 0.48),
          dog01: 0.65,
          ao: 0.78,
        };
      }
      const frontBlend = smoothstep(-0.15, 0.45, nz);
      const xSample = xMm * 0.88;
      const sampled = sampleSprayLin(sprays.tankTopFront, xSample, yMm, topBaseLin);
      const dog01 = sampleByte01(depths.bodyDressedDog, xSample, yMm) * frontBlend;

      const bustHighlight =
        Math.exp(-Math.pow((yMm - 1254) / 34, 2)) * Math.max(0, nz) * 0.14;
      const underBustShade =
        Math.exp(-Math.pow((yMm - 1182) / 26, 2)) * Math.max(0, nz) * 0.22;
      const backCol = mixRgb(topBaseLin, topShadowLin, 0.16 + Math.exp(-Math.pow(xMm / 26, 2)) * 0.14);

      let col = mixRgb(backCol, mixRgb(sampled, topBaseLin, 0.20), frontBlend);
      col = mixRgb(col, topLitLin, bustHighlight);
      col = mixRgb(col, topShadowLin, underBustShade);

      const ao = clamp(0.94 - underBustShade * 0.35 + ny * 0.04, 0.76, 1.0);
      return { paintedLin: col, dog01, ao };
    },
  });

  // ── LAYER 4: True 3D Bifurcated Dark-Navy Denim Shorts (`skirtOutfit`) ──
  const shortsTris = buildTrue3DDenimShortsCage();
  const shortsShell = compileSculptedShellToGeometry({
    tris: shortsTris,
    creaseAngleDeg: 44,
    zoneColorLin: hexLin('#0ea5e9'),
    assignRigAttribs: assignRig,
    evalColorAndAO: (xMm, yMm, _zMm, _nx, ny, nz, grp) => {
      if (grp === 22) {
        return {
          paintedLin: mixRgb(shortsShadowLin, hexLin('#0b111c'), 0.48),
          dog01: 0.65,
          ao: 0.78,
        };
      }
      const ax = Math.abs(xMm);
      const frontBlend = smoothstep(-0.15, 0.45, nz);
      const xSample = xMm * 0.90;
      const sampled = sampleSprayLin(sprays.shortsFront, xSample, yMm, shortsBaseLin);
      const dog01 = sampleByte01(depths.bodyDressedDog, xSample, yMm) * frontBlend;

      const flySeam = nz > 0.3 && ax < 3.4 && yMm > 882 && yMm < 1002 ? 0.30 : 0;
      const backSeam = nz < -0.3 && ax < 3.8 && yMm > 872 ? 0.26 : 0;
      const backCol = mixRgb(shortsBaseLin, shortsShadowLin, clamp01(0.14 + backSeam));

      let col = mixRgb(backCol, mixRgb(sampled, shortsBaseLin, 0.22), frontBlend);
      col = mixRgb(col, shortsShadowLin, flySeam);

      // Crisp turned-up denim cuff tint (`GRP_SHORTS_CUFF === 21`) & back pocket stitch (`GRP_SHORTS_POCKET === 23`)
      if (grp === 21) {
        col = mixRgb(col, shortsStitchLin, 0.22);
      } else if (grp === 23) {
        col = mixRgb(shortsBaseLin, shortsShadowLin, 0.22);
      }

      const crotchAO = Math.exp(-(Math.pow(ax / 32, 2) + Math.pow((yMm - 848) / 24, 2))) * 0.16;
      const ao = clamp(0.95 - crotchAO + ny * 0.03, 0.75, 1.0);
      return { paintedLin: col, dog01, ao };
    },
  });

  // ── LAYER 5: True 3D Cranial Cap + 3D Volumetric Diamond/Wedge Bob Hair (`hair`) ──
  const hairTris = buildTrue3DBobHairCage(
    headBuilt.evalSkullFrontZ,
    headBuilt.evalSkullBackZ,
  );
  const hairShell = compileSculptedShellToGeometry({
    tris: hairTris,
    creaseAngleDeg: 40,
    zoneColorLin: hexLin('#9333ea'),
    evalColorAndAO: (xMm, yMm, zMm, _nx, ny, nz, grp) => {
      // Dark concave inner wig liner (`GRP_HAIR_LINER === 31`)
      if (grp === 31) {
        return {
          paintedLin: mixRgb(hairDeepLin, hairShadowLin, 0.28),
          dog01: 0.45,
          ao: 0.74,
        };
      }

      const frontSample = sampleSprayLin(sprays.hairFrontHD, xMm * 0.94, yMm, hairBaseLin);
      const backSample = sampleSprayLin(sprays.hairBackHD, xMm * 0.94, yMm, hairBaseLin);
      const frontBlend = smoothstep(-28, 22, zMm);
      let col = mixRgb(backSample, frontSample, frontBlend);

      // Subtle facet contrast between left/right blade planes of each 3D strand (`32` vs `33`)
      if (grp === 33) {
        col = mixRgb(col, hairShadowLin, 0.10);
      }
      // Signature anime lavender-lilac crown halo band (`Y ≈ 1625..1665`)
      const haloBand =
        Math.exp(-Math.pow((yMm - 1642) / 26, 2)) * smoothstep(145, 25, Math.abs(xMm)) * 0.16;
      col = mixRgb(col, hairLavenderLin, haloBand);

      const depthVal =
        frontBlend > 0.5
          ? sampleByte01(depths.headFrontDepthHD, xMm, yMm)
          : sampleByte01(depths.headBackDepthHD, xMm, yMm);
      const dog01 = clamp01(Math.abs(depthVal - 0.5) * 1.8);
      const ao = clamp(0.90 + ny * 0.06 + Math.abs(nz) * 0.04, 0.76, 1.0);

      return { paintedLin: col, dog01, ao };
    },
  });

  // Assemble head inspection color sets
  const headPos = headBuilt.geometry.getAttribute('position') as THREE.BufferAttribute;
  const headCol = headBuilt.geometry.getAttribute('color') as THREE.BufferAttribute;
  const headEye = headBuilt.geometry.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;
  const headVCnt = headPos.count;
  const headDogCols = new Float32Array(headVCnt * 3);
  const headDepthCols = new Float32Array(headVCnt * 3);
  const headZoneCols = new Float32Array(headVCnt * 3);
  const headZoneLin = hexLin('#fb7185');

  for (let i = 0; i < headVCnt; i++) {
    const i3 = i * 3;
    const x = headPos.getX(i);
    const y = headPos.getY(i);
    const z = headPos.getZ(i);
    const ao = headEye.getW(i) || 1;
    const lum =
      headCol.getX(i) * 0.2126 + headCol.getY(i) * 0.7152 + headCol.getZ(i) * 0.0722;
    const d01 = sampleByte01(depths.headFrontDepthHD, x, y);
    const gShade = clamp(
      Math.min(lum * 1.15, 0.94 - Math.abs(d01 - 0.5) * 0.45) * ao,
      0.03,
      0.96,
    );
    headDogCols[i3] = gShade;
    headDogCols[i3 + 1] = gShade * 0.98;
    headDogCols[i3 + 2] = gShade * 0.96;

    const inf = sampleInfernoLinear(clamp01((z + 110) / 225));
    headDepthCols[i3] = inf[0];
    headDepthCols[i3 + 1] = inf[1];
    headDepthCols[i3 + 2] = inf[2];

    headZoneCols[i3] = headZoneLin[0] * ao;
    headZoneCols[i3 + 1] = headZoneLin[1] * ao;
    headZoneCols[i3 + 2] = headZoneLin[2] * ao;
  }

  const rawShells: Record<SoraPintura3DLayerId, BuiltSculptedShell> = {
    headFace: {
      geometry: headBuilt.geometry,
      dogColors: headDogCols,
      depthColors: headDepthCols,
      zoneColors: headZoneCols,
    },
    bodySkin: bodyShell,
    topOutfit: topShell,
    skirtOutfit: shortsShell,
    hair: hairShell,
  };

  const { bones, boneIndexByName, restTransforms } = buildUniversal80BoneSkeleton(boneLayout);
  const skeleton = new THREE.Skeleton(bones);
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraPintura3DV11_Root';
  rootGroup.add(bones[0]);

  const layerIds: SoraPintura3DLayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'hair',
  ];

  const rawGeomsMm = {} as Record<SoraPintura3DLayerId, THREE.BufferGeometry>;
  const rawSkins = {} as Record<
    SoraPintura3DLayerId,
    { skinIndex: Uint16Array; skinWeight: Float32Array }
  >;

  for (const id of layerIds) {
    rawGeomsMm[id] = rawShells[id].geometry;
    rawSkins[id] = computeSkinWeightsForGeometry(rawShells[id].geometry, id, boneIndexByName);
  }

  const inkLines = buildSkinnedDoGInkSystemV11(rawGeomsMm, rawSkins);

  const layers = {} as Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of layerIds) {
    const shell = rawShells[id];
    const srcGeom = shell.geometry;
    const pos = srcGeom.getAttribute('position') as THREE.BufferAttribute;
    const norm = srcGeom.getAttribute('normal') as THREE.BufferAttribute;
    const col = srcGeom.getAttribute('color') as THREE.BufferAttribute;
    const eyeAttr = srcGeom.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;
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
      const ao = clamp(eyeAttr.getW(i) || 1.0, 0.65, 1.0);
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
    skinnedGeom.computeBoundingBox();
    skinnedGeom.computeBoundingSphere();

    const material = createSoraV11CelPainterlyMaterial(id);
    const triCount = srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(skinnedGeom, material);
    mesh.name = `SoraPintura3DV11_${id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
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
      triangleCount: triCount,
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
      totalTriangles,
      inkSegments: inkLines.segmentCount,
    },
    dispose,
  };
}
