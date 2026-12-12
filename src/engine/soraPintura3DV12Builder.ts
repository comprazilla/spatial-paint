import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  SORA_P3D_BODY_POLY_MM,
  SORA_P3D_DEPTH_GRIDS,
  SORA_P3D_DOG_STROKES_HAIR_BACK_MM,
  SORA_P3D_DOG_STROKES_HAIR_FRONT_MM,
  SORA_P3D_DOG_STROKES_OUTFIT_MM,
  SORA_P3D_HEAD_SIDE_HAIR_Z_MM,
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
import {
  SORA_V12_NECK_WELD_Y_MM,
  buildSoraV12CalibratedHeadAndNeck,
  clamp,
  clamp01,
  evalSoraV12SagittalProfileMm,
  evalSoraV12SharedNeckCollarNormal,
  getSoraV12SharedNeckCollarCoords8,
  hexLin,
  lerp,
  mixRgb,
  smoothstep,
  vAdd,
  vCross,
  vDot,
  vLerp,
  vNorm,
  vScale,
  vSub,
  type RgbLin,
  type Vec3,
} from './soraPintura3DV12HeadAndProfile';
import type { UnifiedLightingState } from '../components/unifiedEngineTypes';

export {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DLayerId,
};

/**
 * SORA V1.2 — "PINTURA ANTES DA MALHA" (TRIANGULAÇÃO IRREGULAR NASCIDA DAS PINCELADAS & DoG 360°)
 *  - ZERO Monster Mash (zero recorte 2D frente/costas achatado em costura de balão/almofada);
 *  - ZERO malha pré-montada com padrão/grade regular (zero remesher equilátero Botsch-Kobbelt no corpo,
 *    roupas ou cabelo — cada triângulo nasce diretamente dos contornos pintados, traços DoG e gradientes
 *    cromáticos/tonais extraídos das folhas de referência de 0°, 90° e 180°!);
 *  - Áreas pintadas lisas usam triângulos grandes e limpos; regiões com sombra, dobra, costura ou traço
 *    DoG concentram triângulos orgânicos irregulares seguindo exatamente as curvas da pintura;
 *  - Cabeça dedicada calibrada (`buildSoraV12CalibratedHeadAndNeck`) soldada a 0,00 mm no colar cervical
 *    (`Y = 1384.0 mm`), olhos âmbar côncavos Follow-Me, orelhas 3D expostas de perfil, 10 dedos 3D,
 *    pés descalços 3D apoiados em Y = 0 com 10 dedos, regata/shorts 360° abertos e 24 mechas 3D bob.
 */

type Pt2 = [number, number];

const WORLD_SCALE = 0.001; // 1 mm = 0.001 m
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

function srgbByteToLin(v255: number): number {
  const s = clamp01(v255 / 255);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

// ============================================================================
// 1. DECODED REFERENCE GRIDS & PAINT-GRADIENT FEATURE EXTRACTOR (SHEETS 1 & 2)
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

let _cachedV12Grids: {
  sprays: Record<keyof typeof SORA_P3D_SPRAY_GRIDS, DecodedSprayGrid>;
  depths: Record<keyof typeof SORA_P3D_DEPTH_GRIDS, DecodedByteGrid>;
} | null = null;

function getDecodedV12Grids() {
  if (_cachedV12Grids) return _cachedV12Grids;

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

  _cachedV12Grids = {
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
  return _cachedV12Grids;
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
 * Extracts irregular painting-feature points (`[xMm, yMm, strength]`) directly from a
 * painted spray grid & DoG/Depth map by finding local chromatic/tonal gradient ridges
 * (`|∇RGB| + |∇DoG|`) with adaptive Poisson-disc suppression — dense along brushstrokes
 * and shadow edges, sparse/absent on flat painted fills (ZERO uniform grid!).
 */
function extractPaintedGradientSeedsXY(opts: {
  spray: DecodedSprayGrid;
  dog?: DecodedByteGrid;
  depth?: DecodedByteGrid;
  xLo: number;
  xHi: number;
  yLo: number;
  yHi: number;
  minGrad: number;
  highGradSpacingMm: number;
  lowGradSpacingMm: number;
  maxPoints: number;
}): Array<[number, number, number]> {
  const {
    spray,
    dog,
    depth,
    xLo,
    xHi,
    yLo,
    yHi,
    minGrad,
    highGradSpacingMm,
    lowGradSpacingMm,
    maxPoints,
  } = opts;

  const candidates: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(spray.w / 68));
  const stepY = Math.max(1, Math.floor(spray.h / 96));

  for (let iy = 1; iy < spray.h - 1; iy += stepY) {
    const yMm = lerp(spray.maxY, spray.minY, iy / (spray.h - 1));
    if (yMm < yLo || yMm > yHi) continue;
    for (let ix = 1; ix < spray.w - 1; ix += stepX) {
      const xMm = lerp(spray.minX, spray.maxX, ix / (spray.w - 1));
      if (xMm < xLo || xMm > xHi) continue;

      const cIdx = (iy * spray.w + ix) * 3;
      const cr = spray.linRgb[cIdx];
      const cg = spray.linRgb[cIdx + 1];
      const cb = spray.linRgb[cIdx + 2];
      // Skip paper background
      if (cr > 0.85 && cg > 0.84 && cb > 0.80) continue;

      const lIdx = (iy * spray.w + (ix - 1)) * 3;
      const rIdx = (iy * spray.w + (ix + 1)) * 3;
      const uIdx = ((iy - 1) * spray.w + ix) * 3;
      const dIdx = ((iy + 1) * spray.w + ix) * 3;

      const gx =
        Math.abs(spray.linRgb[rIdx] - spray.linRgb[lIdx]) +
        Math.abs(spray.linRgb[rIdx + 1] - spray.linRgb[lIdx + 1]) +
        Math.abs(spray.linRgb[rIdx + 2] - spray.linRgb[lIdx + 2]);
      const gy =
        Math.abs(spray.linRgb[dIdx] - spray.linRgb[uIdx]) +
        Math.abs(spray.linRgb[dIdx + 1] - spray.linRgb[uIdx + 1]) +
        Math.abs(spray.linRgb[dIdx + 2] - spray.linRgb[uIdx + 2]);

      const dogVal = dog ? sampleByte01(dog, xMm, yMm) : 0;
      let depthGrad = 0;
      if (depth) {
        const dL = sampleByte01(depth, xMm - 6, yMm);
        const dR = sampleByte01(depth, xMm + 6, yMm);
        const dD = sampleByte01(depth, xMm, yMm - 6);
        const dU = sampleByte01(depth, xMm, yMm + 6);
        depthGrad = Math.hypot(dR - dL, dU - dD) * 1.45;
      }
      const strength = Math.hypot(gx, gy) + dogVal * 0.55 + depthGrad;
      if (strength >= minGrad) {
        // Sub-pixel deterministic brush jitter breaks any remaining pixel-lattice regularity!
        const hash = Math.sin(ix * 12.9898 + iy * 78.233) * 43758.5453;
        const jx = (hash - Math.floor(hash) - 0.5) * 3.4;
        const hash2 = Math.sin(ix * 39.346 + iy * 11.135) * 24634.6345;
        const jy = (hash2 - Math.floor(hash2) - 0.5) * 3.4;
        candidates.push([xMm + jx, yMm + jy, strength]);
      }
    }
  }

  // Sort strongest brushstroke / shadow edges first so painted contours win priority!
  candidates.sort((a, b) => b[2] - a[2]);

  const accepted: Array<[number, number, number]> = [];
  for (let i = 0; i < candidates.length && accepted.length < maxPoints; i++) {
    const [cx, cy, st] = candidates[i];
    const tStr = clamp01((st - minGrad) / Math.max(0.08, minGrad * 2.8));
    const minDist = lerp(lowGradSpacingMm, highGradSpacingMm, tStr);
    const minDistSq = minDist * minDist;

    let tooClose = false;
    for (let j = 0; j < accepted.length; j++) {
      const dx = cx - accepted[j][0];
      const dy = cy - accepted[j][1];
      if (dx * dx + dy * dy < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      accepted.push([cx, cy, st]);
    }
  }

  return accepted;
}

// ============================================================================
// 2. ORTHOGRAPHIC SILHOUETTE WIDTH MEASUREMENTS (REFERENCE ONLY — NEVER 2D EXTRUDED!)
// ============================================================================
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
    if (xs[k + 1] - xs[k] > 1.0) spans.push([xs[k], xs[k + 1]]);
  }
  return spans;
}

function measureTrunkHalfWidthMm(yMm: number, fallbackMm: number): number {
  if (yMm >= 1378) {
    return lerp(32.5, 98.0, clamp01((1384 - yMm) / 14));
  }
  const spans = measureFrontSilhouetteSpansAtY(yMm);
  for (const [xL, xR] of spans) {
    if (xL <= 12 && xR >= -12) {
      const hw = Math.min(Math.abs(xL), Math.abs(xR), (xR - xL) * 0.5);
      if (yMm > 1245) return clamp(hw, 32.5, 120);
      return clamp(hw, 32.5, 170);
    }
  }
  return fallbackMm;
}

function evalSmoothTrunkHalfWidthMm(yMm: number): number {
  // Directly calibrated to Sora's true hourglass silhouette (`SORA_P3D_BODY_POLY_MM`):
  // full 165 mm hips, slender 94 mm waist, sculpted 114.5 mm bust/ribcage, 32.5 mm neck weld.
  const anchors: ReadonlyArray<readonly [number, number]> = [
    [858, 163.5],
    [885, 165.5],
    [926, 159.5],
    [972, 145.5],
    [1015, 129.0],
    [1078, 98.0],
    [1122, 94.0],
    [1186, 102.0],
    [1238, 114.5],
    [1266, 112.0],
    [1318, 113.0],
    [1366, 114.0],
    [1377, 58.0],
    [1384, 32.5],
  ];
  const yc = clamp(yMm, anchors[0][0], anchors[anchors.length - 1][0]);
  let i = 0;
  while (i < anchors.length - 2 && anchors[i + 1][0] < yc) i++;
  const [y0, w0] = anchors[i];
  const [y1, w1] = anchors[i + 1];
  const t = smoothstep(y0, y1, yc);
  const smoothW = lerp(w0, w1, t);
  if (yc >= 1364) return smoothW;
  const measured = measureTrunkHalfWidthMm(yc, smoothW);
  return lerp(smoothW, measured, 0.62);
}

function measureLegInnerOuterXMm(
  yMm: number,
  fallbackIn: number,
  fallbackOut: number,
): { xIn: number; xOut: number } {
  const spans = measureFrontSilhouetteSpansAtY(yMm);
  for (const [xL, xR] of spans) {
    if (xL > 2 && xR > 25 && xR < 195) {
      return {
        xIn: clamp(xL, 8, 95),
        xOut: clamp(xR, Math.max(32, xL + 24), 172),
      };
    }
  }
  return { xIn: fallbackIn, xOut: fallbackOut };
}

function evalSmoothLegSpanMm(yMm: number): { xIn: number; xOut: number } {
  const anchors: ReadonlyArray<readonly [number, number, number]> = [
    [88, 38, 76],
    [135, 38, 80],
    [225, 35, 95],
    [345, 31, 116],
    [442, 35, 110],
    [492, 35, 109],
    [545, 32, 114],
    [645, 25, 134],
    [755, 19, 154],
    [846, 16, 162.5],
  ];
  const yc = clamp(yMm, anchors[0][0], anchors[anchors.length - 1][0]);
  let i = 0;
  while (i < anchors.length - 2 && anchors[i + 1][0] < yc) i++;
  const a = anchors[i];
  const b = anchors[i + 1];
  const t = smoothstep(a[0], b[0], yc);
  const fIn = lerp(a[1], b[1], t);
  const fOut = lerp(a[2], b[2], t);
  const meas = measureLegInnerOuterXMm(yc, fIn, fOut);
  return {
    xIn: lerp(fIn, meas.xIn, 0.45),
    xOut: lerp(fOut, meas.xOut, 0.50),
  };
}

// ============================================================================
// 3. PAINT-FEATURE-DRIVEN IRREGULAR 2D->3D SURFACE TRIANGULATOR
//    (Constrained `THREE.ShapeUtils.triangulateShape` Boundary + Incremental
//     Painting-Seed Insertion + Local Constrained Lawson Delaunay Flips!
//     ZERO Uniform Grid, ZERO Botsch-Kobbelt Regular Pattern, ZERO Monster Mash!)
// ============================================================================
interface PaintedDomainMesh2D {
  pts: Pt2[];
  tris: Array<[number, number, number]>;
}

function signedArea2D(a: Pt2, b: Pt2, c: Pt2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function inCircumcircle2D(a: Pt2, b: Pt2, c: Pt2, d: Pt2): boolean {
  // Assumes (a, b, c) is CCW (`signedArea2D(a, b, c) > 0`)
  const ax = a[0] - d[0];
  const ay = a[1] - d[1];
  const bx = b[0] - d[0];
  const by = b[1] - d[1];
  const cx = c[0] - d[0];
  const cy = c[1] - d[1];
  const det =
    (ax * ax + ay * ay) * (bx * cy - cx * by) -
    (bx * bx + by * by) * (ax * cy - cx * ay) +
    (cx * cx + cy * cy) * (ax * by - bx * ay);
  return det > 1e-6;
}

function distPointToSegSq2D(p: Pt2, a: Pt2, b: Pt2): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-10) {
    return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2;
  }
  const t = clamp01(((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / lenSq);
  const dx = p[0] - (a[0] + vx * t);
  const dy = p[1] - (a[1] + vy * t);
  return dx * dx + dy * dy;
}

function makeEdgeKey2D(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

/**
 * Triangulates an arbitrary 2D painting domain `(outerLoop, holes)` with exact constrained
 * boundary edges (`THREE.ShapeUtils.triangulateShape`), then incrementally inserts ONLY the
 * irregular painting seeds (DoG pencil strokes + spray color/shadow gradient edges + sparse
 * organic anchors) with local constrained Lawson Delaunay flips!
 *
 * Result:
 *  - 100% exact boundary parity along seams/collars/armholes/hems (zero T-junctions);
 *  - 100% irregular painting-driven wireframe (dense along painted strokes & shadows,
 *    big clean triangles across flat painted fills — ZERO regular grid pattern!).
 */
function triangulatePaintedDomain2D(opts: {
  outerLoop: Pt2[];
  holes?: Pt2[][];
  interiorSeeds: Pt2[];
  minSeedDist?: number;
  minBoundaryMargin?: number;
  /** Optional aspect scale `[sx, sy]` used ONLY for Delaunay circumcircle isotropy in mm! */
  metricScale?: [number, number];
}): PaintedDomainMesh2D {
  const { outerLoop, holes = [], interiorSeeds } = opts;
  const minSeedDist = opts.minSeedDist ?? 4.5;
  const minBoundaryMargin = opts.minBoundaryMargin ?? 3.0;
  const [sx, sy] = opts.metricScale ?? [1, 1];

  const toM = (p: Pt2): Pt2 => [p[0] * sx, p[1] * sy];

  const pts: Pt2[] = [];
  const metricPts: Pt2[] = [];
  const lockedEdges = new Set<string>();
  const boundarySegsM: Array<[Pt2, Pt2]> = [];

  const registerLoop = (loop: Pt2[]): THREE.Vector2[] => {
    const startIdx = pts.length;
    const vecs: THREE.Vector2[] = [];
    for (let i = 0; i < loop.length; i++) {
      pts.push([loop[i][0], loop[i][1]]);
      metricPts.push(toM(loop[i]));
      vecs.push(new THREE.Vector2(loop[i][0] * sx, loop[i][1] * sy));
    }
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const u = startIdx + i;
      const v = startIdx + ((i + 1) % n);
      lockedEdges.add(makeEdgeKey2D(u, v));
      boundarySegsM.push([metricPts[u], metricPts[v]]);
    }
    return vecs;
  };

  const outerVecs = registerLoop(outerLoop);
  const holeVecs = holes.map((h) => registerLoop(h));

  // Initial exact constrained triangulation of the painted boundary (zero boundary leakage!)
  const rawFaces = THREE.ShapeUtils.triangulateShape(outerVecs, holeVecs);

  interface DT {
    a: number;
    b: number;
    c: number;
    dead: boolean;
  }

  const dts: DT[] = [];
  for (let i = 0; i < rawFaces.length; i++) {
    let [a, b, c] = rawFaces[i];
    if (signedArea2D(metricPts[a], metricPts[b], metricPts[c]) < 0) {
      const tmp = b;
      b = c;
      c = tmp;
    }
    if (signedArea2D(metricPts[a], metricPts[b], metricPts[c]) > 1e-6) {
      dts.push({ a, b, c, dead: false });
    }
  }

  // Build dynamic edge -> adjacent triangles adjacency table for O(1) Lawson flips
  const edgeAdj = new Map<string, number[]>();
  const addEdgeRef = (u: number, v: number, ti: number) => {
    const k = makeEdgeKey2D(u, v);
    const arr = edgeAdj.get(k);
    if (arr) {
      if (!arr.includes(ti)) arr.push(ti);
    } else {
      edgeAdj.set(k, [ti]);
    }
  };
  const removeEdgeRef = (u: number, v: number, ti: number) => {
    const k = makeEdgeKey2D(u, v);
    const arr = edgeAdj.get(k);
    if (!arr) return;
    const idx = arr.indexOf(ti);
    if (idx >= 0) arr.splice(idx, 1);
    if (arr.length === 0) edgeAdj.delete(k);
  };
  const registerTri = (ti: number) => {
    const t = dts[ti];
    addEdgeRef(t.a, t.b, ti);
    addEdgeRef(t.b, t.c, ti);
    addEdgeRef(t.c, t.a, ti);
  };
  const unregisterTri = (ti: number) => {
    const t = dts[ti];
    removeEdgeRef(t.a, t.b, ti);
    removeEdgeRef(t.b, t.c, ti);
    removeEdgeRef(t.c, t.a, ti);
  };

  for (let ti = 0; ti < dts.length; ti++) {
    registerTri(ti);
  }

  const legalizeStack: Array<[number, number]> = [];
  const flushLawsonFlips = () => {
    let guard = 0;
    while (legalizeStack.length > 0 && guard++ < 64) {
      const [u, v] = legalizeStack.pop()!;
      const ek = makeEdgeKey2D(u, v);
      if (lockedEdges.has(ek)) continue;
      const adj = edgeAdj.get(ek);
      if (!adj || adj.length !== 2) continue;
      const i0 = adj[0];
      const i1 = adj[1];
      const t0 = dts[i0];
      const t1 = dts[i1];
      if (t0.dead || t1.dead) continue;

      const opp0 = t0.a !== u && t0.a !== v ? t0.a : t0.b !== u && t0.b !== v ? t0.b : t0.c;
      const opp1 = t1.a !== u && t1.a !== v ? t1.a : t1.b !== u && t1.b !== v ? t1.b : t1.c;
      if (opp0 === opp1) continue;

      // Orient (u, v) according to t0's CCW order
      const uBeforeV =
        (t0.a === u && t0.b === v) ||
        (t0.b === u && t0.c === v) ||
        (t0.c === u && t0.a === v);
      const eU = uBeforeV ? u : v;
      const eV = uBeforeV ? v : u;
      // t0 is CCW (eU, eV, opp0); t1 is CCW (eV, eU, opp1)
      if (!inCircumcircle2D(metricPts[eU], metricPts[eV], metricPts[opp0], metricPts[opp1])) {
        continue;
      }
      // Verify strict convexity of flipped quad `(eU, opp1, opp0)` and `(opp1, eV, opp0)`
      const areaA = signedArea2D(metricPts[eU], metricPts[opp1], metricPts[opp0]);
      const areaB = signedArea2D(metricPts[opp1], metricPts[eV], metricPts[opp0]);
      if (areaA <= 1e-4 || areaB <= 1e-4) continue;

      unregisterTri(i0);
      unregisterTri(i1);
      t0.a = eU;
      t0.b = opp1;
      t0.c = opp0;
      t1.a = opp1;
      t1.b = eV;
      t1.c = opp0;
      registerTri(i0);
      registerTri(i1);

      legalizeStack.push([eU, opp1], [opp1, eV], [eV, opp0], [opp0, eU]);
    }
    legalizeStack.length = 0;
  };

  // Run one initial Lawson flip pass on the boundary triangulation to eliminate sliver chords
  for (const ek of Array.from(edgeAdj.keys())) {
    if (lockedEdges.has(ek)) continue;
    const sep = ek.indexOf('_');
    legalizeStack.push([parseInt(ek.slice(0, sep), 10), parseInt(ek.slice(sep + 1), 10)]);
  }
  flushLawsonFlips();

  // Incrementally insert every irregular painting seed inside the domain!
  const minDistSq = minSeedDist * minSeedDist;
  const minBoundSq = minBoundaryMargin * minBoundaryMargin;

  for (let si = 0; si < interiorSeeds.length; si++) {
    const rawP = interiorSeeds[si];
    const mp = toM(rawP);

    // Reject seeds too close to boundary seams
    let nearBoundary = false;
    for (let bi = 0; bi < boundarySegsM.length; bi++) {
      if (distPointToSegSq2D(mp, boundarySegsM[bi][0], boundarySegsM[bi][1]) < minBoundSq) {
        nearBoundary = true;
        break;
      }
    }
    if (nearBoundary) continue;

    // Reject seeds too close to an already-inserted vertex
    let nearVert = false;
    for (let vi = 0; vi < metricPts.length; vi++) {
      const dx = mp[0] - metricPts[vi][0];
      const dy = mp[1] - metricPts[vi][1];
      if (dx * dx + dy * dy < minDistSq) {
        nearVert = true;
        break;
      }
    }
    if (nearVert) continue;

    // Find containing triangle
    let hostTi = -1;
    for (let ti = 0; ti < dts.length; ti++) {
      const t = dts[ti];
      if (t.dead) continue;
      const pa = metricPts[t.a];
      const pb = metricPts[t.b];
      const pc = metricPts[t.c];
      const a0 = signedArea2D(pa, pb, mp);
      const a1 = signedArea2D(pb, pc, mp);
      const a2 = signedArea2D(pc, pa, mp);
      if (a0 > 1e-4 && a1 > 1e-4 && a2 > 1e-4) {
        hostTi = ti;
        break;
      }
    }
    if (hostTi < 0) continue;

    const pIdx = pts.length;
    pts.push([rawP[0], rawP[1]]);
    metricPts.push(mp);

    const host = dts[hostTi];
    const { a, b, c } = host;
    unregisterTri(hostTi);
    host.dead = true;

    const t1Idx = dts.length;
    dts.push({ a, b, c: pIdx, dead: false });
    const t2Idx = dts.length;
    dts.push({ a: b, b: c, c: pIdx, dead: false });
    const t3Idx = dts.length;
    dts.push({ a: c, b: a, c: pIdx, dead: false });

    registerTri(t1Idx);
    registerTri(t2Idx);
    registerTri(t3Idx);

    legalizeStack.push([a, b], [b, c], [c, a]);
    flushLawsonFlips();
  }

  const tris: Array<[number, number, number]> = [];
  for (let ti = 0; ti < dts.length; ti++) {
    const t = dts[ti];
    if (!t.dead) tris.push([t.a, t.b, t.c]);
  }
  return { pts, tris };
}

// ============================================================================
// 4. RAW 3D PAINTED-TRIANGLE COLLECTOR & CREASE-AWARE BUFFERGEOMETRY COMPILER
// ============================================================================
interface RawPaintedTri3D {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  group: number;
}

function createPaintedTriCollector() {
  const tris: RawPaintedTri3D[] = [];

  const pushTri = (a: Vec3, b: Vec3, c: Vec3, group: number, outHint?: Vec3) => {
    const cross = vCross(vSub(b, a), vSub(c, a));
    if (Math.hypot(cross[0], cross[1], cross[2]) < 1e-5) return;
    if (outHint && vDot(cross, outHint) < 0) {
      tris.push({ a: [a[0], a[1], a[2]], b: [c[0], c[1], c[2]], c: [b[0], b[1], b[2]], group });
    } else {
      tris.push({ a: [a[0], a[1], a[2]], b: [b[0], b[1], b[2]], c: [c[0], c[1], c[2]], group });
    }
  };

  const pushQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, group: number, outHint: Vec3) => {
    const dAC = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const dBD = Math.hypot(d[0] - b[0], d[1] - b[1], d[2] - b[2]);
    if (dAC <= dBD) {
      pushTri(a, b, c, group, outHint);
      pushTri(a, c, d, group, outHint);
    } else {
      pushTri(a, b, d, group, outHint);
      pushTri(b, c, d, group, outHint);
    }
  };

  return { tris, pushTri, pushQuad };
}

interface BuiltPaintedShell {
  geometry: THREE.BufferGeometry;
  dogColors: Float32Array;
  depthColors: Float32Array;
  zoneColors: Float32Array;
}

function compilePaintedTrisToGeometry(opts: {
  tris: RawPaintedTri3D[];
  creaseAngleDeg: number;
  zoneColorLin: RgbLin;
  weldNeckCollar?: boolean;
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
}): BuiltPaintedShell {
  const { tris, creaseAngleDeg, zoneColorLin, weldNeckCollar = false } = opts;
  const triCount = tris.length;
  const cosThresh = Math.cos((creaseAngleDeg * Math.PI) / 180);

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
      weldNeckCollar &&
      Math.abs(p[1] - SORA_V12_NECK_WELD_Y_MM) < 0.35 &&
      Math.abs(p[0]) < 36;

    let nx: number;
    let ny: number;
    let nz: number;

    if (isNeckWeld) {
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
// 5. CONTINUOUS 360° MULTI-PLANE ANATOMICAL SURFACE LIFTS `(u ∈ [0, 1], y) -> Vec3`
//    (Maps the irregular painted 2D canvas `(u, y)` onto true 360° 3D volume
//     with real lateral flank Z-walls — ZERO Monster Mash 1D seam!)
// ============================================================================

/**
 * Evaluates a continuous 360° half-torso surface point at unwrapped arc `u ∈ [0, 1]`
 * (`0` = front midline `+Z`, `0.42..0.58` = real lateral flank wall `±X` with true Z thickness,
 * `1` = back midline `-Z`) and height `yMm ∈ [858, 1384]`, using Sora v1.2's calibrated
 * C² sagittal profile + twin breast & glute mounds, and matching `getSoraV12SharedNeckCollarCoords8`
 * with 0.00 mm tolerance at `yMm = 1384.0`!
 */
const NECK_COLLAR_U: ReadonlyArray<number> = [0, 0.14, 0.28, 0.43, 0.57, 0.72, 0.86, 1.0];

/**
 * Smooth C² Catmull-Rom 2D anatomical cross-section evaluator (pure cubic spline, zero sin/cos!).
 * Eliminates flat-walled octagon slabs along torso flanks, hips, bust, and legs.
 */
function evalOpenCrossSectionC2(
  knots: ReadonlyArray<readonly [number, number, number]>,
  u01: number,
  closedPeriodic = false,
): [number, number] {
  const n = knots.length;
  const u = clamp01(u01);
  let seg = 0;
  while (seg < n - 2 && knots[seg + 1][0] < u) seg++;
  const k1 = knots[seg];
  const k2 = knots[seg + 1];
  const t = clamp01((u - k1[0]) / Math.max(1e-5, k2[0] - k1[0]));
  const t2 = t * t;
  const t3 = t2 * t;

  let k0: readonly [number, number, number];
  let k3: readonly [number, number, number];
  if (closedPeriodic) {
    k0 = seg > 0 ? knots[seg - 1] : knots[n - 2];
    k3 = seg + 2 < n ? knots[seg + 2] : knots[1];
  } else {
    // Mirror across X = 0 midline for exact C¹ horizontal tangent at front (`u = 0`) & back (`u = 1`)!
    k0 = seg > 0 ? knots[seg - 1] : [-knots[1][0], -knots[1][1], knots[1][2]];
    k3 =
      seg + 2 < n
        ? knots[seg + 2]
        : [2 - knots[n - 2][0], -knots[n - 2][1], knots[n - 2][2]];
  }

  const evalC = (idx: 1 | 2) =>
    0.5 *
    (2 * k1[idx] +
      (-k0[idx] + k2[idx]) * t +
      (2 * k0[idx] - 5 * k1[idx] + 4 * k2[idx] - k3[idx]) * t2 +
      (-k0[idx] + 3 * k1[idx] - 3 * k2[idx] + k3[idx]) * t3);

  return [evalC(1), evalC(2)];
}

function evalHalfTorso360Surface(
  sgn: -1 | 1,
  u01: number,
  yMm: number,
  opts?: {
    clearanceMm?: number;
    bridgeCleavage?: boolean;
    bridgeGluteCleft?: boolean;
  },
): Vec3 {
  const u = clamp01(u01);
  const clr = opts?.clearanceMm ?? 0;

  // Exact weld lock onto `getSoraV12SharedNeckCollarCoords8(sgn)` at `Y = 1384.0 mm` when skin
  if (clr === 0 && Math.abs(yMm - SORA_V12_NECK_WELD_Y_MM) < 0.08) {
    const collar = getSoraV12SharedNeckCollarCoords8(sgn);
    for (let k = 0; k < 7; k++) {
      if (u <= NECK_COLLAR_U[k + 1] + 1e-5) {
        const t = clamp01((u - NECK_COLLAR_U[k]) / (NECK_COLLAR_U[k + 1] - NECK_COLLAR_U[k]));
        return vLerp(collar[k], collar[k + 1], t);
      }
    }
    return collar[7];
  }

  const side = evalSoraV12SagittalProfileMm(yMm);
  const hw = evalSmoothTrunkHalfWidthMm(yMm) + clr * 0.92;
  const zC = side.zCenter;
  const hF = side.halfFront + clr;
  const hB = side.halfBack + clr;

  // Region-adaptive C² rounded anatomical cross-section (lush rounded hips/trochanters,
  // graceful oval waist, full rounded ribcage & lateral flank — zero flat octagon walls!)
  const hipFullness = smoothstep(1045, 910, yMm);
  const waistOval = Math.exp(-Math.pow((yMm - 1090) / 72, 2));
  const ribFullness = Math.exp(-Math.pow((yMm - 1236) / 88, 2));

  const antLatX = lerp(0.79, 0.85, hipFullness) + ribFullness * 0.03 - waistOval * 0.02;
  const antLatZ = lerp(0.74, 0.81, hipFullness) + ribFullness * 0.03;
  const postLatX = lerp(0.78, 0.86, hipFullness) - waistOval * 0.02;
  const postLatZ = -lerp(0.76, 0.84, hipFullness);
  const flankFrontZ = lerp(0.36, 0.42, hipFullness);
  const flankBackZ = -lerp(0.38, 0.44, hipFullness);

  const knots: ReadonlyArray<readonly [number, number, number]> = [
    [0.0, 0.0, 1.0],
    [0.14, 0.44, 0.96],
    [0.28, antLatX, antLatZ],
    [0.42, 0.99, flankFrontZ],
    [0.50, 1.015, 0.0], // Smooth rounded lateral silhouette crest (never a flat slab!)
    [0.58, 0.99, flankBackZ],
    [0.72, postLatX, postLatZ],
    [0.86, 0.43, -0.97],
    [1.0, 0.0, -0.96],
  ];

  const [kxRaw, kzNorm] = evalOpenCrossSectionC2(knots, u, false);
  let kx = Math.max(0, kxRaw);
  let zBase = zC + (kzNorm >= 0 ? kzNorm * hF : kzNorm * hB);

  // Full sculpted twin teardrop anime breast mounds (`u ≈ 0.175`) + lateral fullness + inframammary crease
  if (side.bustMoundAdd > 0.01 && u < 0.48) {
    const moundU = Math.exp(-Math.pow((u - 0.178) / 0.138, 2));
    const latSweepU = Math.exp(-Math.pow((u - 0.305) / 0.105, 2));
    const sternumU = Math.exp(-Math.pow(u / 0.068, 2));
    // Crisp inframammary underbust tuck on bare skin (`Y = 1184..1195`)
    const underTuck = Math.exp(-Math.pow((yMm - 1186) / 11, 2)) * moundU;

    if (opts?.bridgeCleavage) {
      // Draped tank top bridges cleanly across sternum cleavage & maintains soft tension over underbust
      const underDrape = Math.exp(-Math.pow((yMm - 1186) / 18, 2)) * (moundU * 0.55 + sternumU * 0.40);
      zBase += side.bustMoundAdd * (moundU * 1.03 + sternumU * 0.58 + latSweepU * 0.14) + underDrape * 4.2;
      kx += latSweepU * (side.bustMoundAdd / Math.max(80, hw)) * 0.10;
    } else {
      zBase += side.bustMoundAdd * (moundU + latSweepU * 0.12) - side.sternumValleyDip * sternumU - underTuck * 3.2;
      kx += latSweepU * (side.bustMoundAdd / Math.max(80, hw)) * 0.09;
    }
  }

  // Subtle toned belly navel dimple (`Y ≈ 1068, u ≈ 0`)
  if (!opts?.bridgeCleavage && u < 0.09 && yMm > 1045 && yMm < 1095) {
    const navelG = Math.exp(-Math.pow((yMm - 1068) / 14, 2) - Math.pow(u / 0.045, 2));
    zBase -= navelG * 2.5;
  }

  // Full rounded twin gluteal mounds (`u ≈ 0.835`) + lateral hip rounding + dorsal/gluteal cleft (`u = 1.0`)
  if (u > 0.52) {
    const gluteU = Math.exp(-Math.pow((u - 0.835) / 0.140, 2));
    const latGluteU = Math.exp(-Math.pow((u - 0.69) / 0.115, 2));
    const cleftU = Math.exp(-Math.pow((1.0 - u) / 0.065, 2));
    const spineGroove = smoothstep(1372, 1320, yMm) * smoothstep(880, 960, yMm) * 3.0;
    const gluteCleft = smoothstep(980, 895, yMm) * 6.8;
    if (opts?.bridgeGluteCleft) {
      // Denim shorts bridge smoothly over the gluteal cleft while keeping full rear curve!
      zBase -= side.gluteMoundAdd * (gluteU * 1.03 + latGluteU * 0.18 + cleftU * 0.44);
    } else {
      zBase -= side.gluteMoundAdd * (gluteU + latGluteU * 0.16);
      zBase += (spineGroove + gluteCleft) * cleftU;
    }
  }

  // Smooth transition into exact neck collar (`Y = 1366..1384 mm`) so skin weld has 0.00 mm step
  if (clr === 0 && yMm > 1366) {
    const collar = getSoraV12SharedNeckCollarCoords8(sgn);
    let cPt: Vec3 = collar[7];
    for (let k = 0; k < 7; k++) {
      if (u <= NECK_COLLAR_U[k + 1] + 1e-5) {
        const t = clamp01((u - NECK_COLLAR_U[k]) / (NECK_COLLAR_U[k + 1] - NECK_COLLAR_U[k]));
        cPt = vLerp(collar[k], collar[k + 1], t);
        break;
      }
    }
    const wNeck = smoothstep(1366, SORA_V12_NECK_WELD_Y_MM, yMm);
    return [
      lerp(sgn * hw * kx, cPt[0], wNeck),
      yMm,
      lerp(zBase, cPt[2], wNeck),
    ];
  }

  return [sgn * hw * kx, yMm, zBase];
}

/**
 * Evaluates a smooth C² 360° leg surface point at unwrapped arc `u ∈ [0, 1]`
 * (`0` = anterior crest `+Z`, `0.25` = outer lateral wall, `0.5` = posterior calf `-Z`,
 * `0.75` = inner medial wall, `1.0` = anterior crest `+Z`) and `yMm ∈ [88, 846]`.
 */
function evalLeg360Surface(
  sgn: -1 | 1,
  u01: number,
  yMm: number,
  clearanceMm = 0,
): Vec3 {
  const u = ((u01 % 1) + 1) % 1;
  const span = evalSmoothLegSpanMm(yMm);
  const side = evalSoraV12SagittalProfileMm(yMm);
  const xIn = span.xIn - clearanceMm * 0.62;
  const xOut = span.xOut + clearanceMm * 0.94;
  const cx = sgn * (xIn + xOut) * 0.5;
  const hw = Math.max(14.5, (xOut - xIn) * 0.5);

  const zC = side.zCenter;
  const shinT = smoothstep(520, 320, yMm);
  const patellaG = Math.exp(-Math.pow((yMm - 492) / 36, 2));
  const calfG = Math.exp(-Math.pow((yMm - 345) / 88, 2));

  const hF = side.halfFront * lerp(0.95, 0.74, shinT) + patellaG * 3.6 + clearanceMm;
  const hB = side.halfBack * lerp(0.98, 0.86, shinT) + calfG * 5.2 + clearanceMm;

  const antW = lerp(0.56, 0.30, shinT);
  const knots: ReadonlyArray<readonly [number, number, number]> = [
    [0.0, 0.0, 1.0],
    [0.125, antW, 0.86],
    [0.25, 1.0, 0.0],
    [0.375, 0.76, -0.74],
    [0.50, 0.04 * calfG, -1.0],
    [0.625, -0.74, -0.74],
    [0.75, -0.99, 0.0],
    [0.875, -antW, 0.85],
    [1.0, 0.0, 1.0],
  ];

  const [kx, kz] = evalOpenCrossSectionC2(knots, u, true);

  return [
    cx + sgn * hw * kx,
    yMm,
    zC + (kz >= 0 ? kz * hF : kz * hB),
  ];
}

// ============================================================================
// 6. LAYER 2 BUILDER — PAINT-SEEDED 360° BODY (`bodySkin`)
//    (Zero Regular Grid, Zero Botsch-Kobbelt Pattern, Zero Monster Mash!)
// ============================================================================
function buildSoraV12PaintedBodyMesh(
  boneLayout: ProceduralV2BoneLayout,
): RawPaintedTri3D[] {
  const grids = getDecodedV12Grids();
  const c = createPaintedTriCollector();
  const GRP_TORSO = 1;
  const GRP_ARM = 2;
  const GRP_HAND = 3;
  const GRP_LEG = 4;
  const GRP_FOOT = 5;

  // Shared 3D Crotch / Perineal Saddle on X = 0 (matches deeper sculpted pelvis & glutes)
  const zPelC = evalSoraV12SagittalProfileMm(856).zCenter;
  const crotchAnt: Vec3 = [0, 858, zPelC + 36.0];
  const crotchApex: Vec3 = [0, 843, zPelC - 4.0];
  const crotchPost: Vec3 = [0, 858, zPelC - 42.0];

  for (const sgn of [-1, 1] as const) {
    // ── A. PAINT-SEEDED 360° HALF-TORSO CANVAS (`u ∈ [0, 1], y ∈ [858, 1384]`) WITH REAL GLENOID ARMHOLE ──
    const midlineStopsY = [
      1384, 1366, 1326, 1284, 1244, 1206, 1172, 1128, 1078, 1022, 968, 916, 858,
    ];
    const outerLoop: Pt2[] = [];
    for (let i = 0; i < midlineStopsY.length; i++) {
      outerLoop.push([0, midlineStopsY[i]]);
    }
    for (let k = 1; k < 7; k++) {
      outerLoop.push([NECK_COLLAR_U[k], 858]);
    }
    for (let i = midlineStopsY.length - 1; i >= 0; i--) {
      outerLoop.push([1, midlineStopsY[i]]);
    }
    for (let k = 6; k >= 1; k--) {
      outerLoop.push([NECK_COLLAR_U[k], SORA_V12_NECK_WELD_Y_MM]);
    }

    const glenoidHoleUV: Pt2[] = [
      [0.50, 1362], // 0: Superior Acromion crest
      [0.37, 1344], // 1: Anterosuperior clavicular-deltoid
      [0.32, 1312], // 2: Anterior pectoral-deltoid fold
      [0.36, 1278], // 3: Anteroinferior pectoral axilla
      [0.50, 1264], // 4: Axilla floor
      [0.64, 1278], // 5: Posteroinferior latissimus axilla
      [0.68, 1312], // 6: Posterior scapula-deltoid fold
      [0.63, 1344], // 7: Posterosuperior acromion
    ];

    // Collect IRREGULAR painting & curvature seeds directly from Sora's sheets (zero regular grid!)
    const torsoSeeds: Pt2[] = [];

    for (let si = 0; si < SORA_P3D_DOG_STROKES_OUTFIT_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_OUTFIT_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 2) {
        const [sxMm, syMm] = stroke[pi];
        if (syMm < 874 || syMm > 1362) continue;
        if (sgn * sxMm < 4) continue;
        const hw = evalSmoothTrunkHalfWidthMm(syMm);
        const rx = Math.abs(sxMm) / Math.max(24, hw);
        if (rx > 0.96) continue;
        const uProj = rx * 0.43;
        torsoSeeds.push([uProj, syMm]);
      }
    }

    const gradFront = extractPaintedGradientSeedsXY({
      spray: grids.sprays.bodySkinFront,
      dog: grids.depths.bodyDressedDog,
      depth: grids.depths.bodyDressedDepth,
      xLo: sgn < 0 ? -170 : 4,
      xHi: sgn < 0 ? -4 : 170,
      yLo: 874,
      yHi: 1368,
      minGrad: 0.09,
      highGradSpacingMm: 10.0,
      lowGradSpacingMm: 22.0,
      maxPoints: 195,
    });
    for (let i = 0; i < gradFront.length; i++) {
      const [gx, gy] = gradFront[i];
      const hw = evalSmoothTrunkHalfWidthMm(gy);
      const rx = Math.abs(gx) / Math.max(24, hw);
      if (rx > 0.97) continue;
      torsoSeeds.push([rx * 0.44, gy]);
    }

    // Organic irregular curvature seeds along bust teardrop, underbust crease, rounded lateral flank,
    // hourglass waist, trochanter hip curve, lumbar lordosis S-curve & full twin gluteal arcs!
    const organicCurvatureSeeds: Pt2[] = [
      // Sculpted teardrop bust & underbust crease (staggered irregular contours)
      [0.09, 1286], [0.21, 1294], [0.14, 1262], [0.24, 1258], [0.33, 1252],
      [0.08, 1236], [0.18, 1238], [0.28, 1230], [0.11, 1212], [0.21, 1208],
      [0.32, 1202], [0.16, 1188], [0.26, 1184], [0.37, 1192],
      // Toned midriff & anterior hip sweep
      [0.14, 1146], [0.29, 1138], [0.12, 1084], [0.28, 1074],
      [0.16, 1018], [0.31, 1008], [0.18, 956], [0.33, 944], [0.22, 896],
      // Rich rounded lateral flank wall (`u = 0.37..0.64`) — eliminates flat jagged side slabs!
      [0.41, 1234], [0.51, 1226], [0.61, 1228],
      [0.43, 1186], [0.53, 1172], [0.62, 1180],
      [0.40, 1132], [0.50, 1122], [0.60, 1128],
      [0.42, 1076], [0.52, 1068], [0.61, 1074],
      [0.39, 1022], [0.50, 1014], [0.60, 1020],
      [0.41, 968], [0.51, 958], [0.61, 964],
      [0.39, 916], [0.49, 906], [0.59, 912],
      [0.44, 878], [0.56, 876],
      // Scapula, upper back & deep lumbar S-curve
      [0.74, 1344], [0.85, 1332], [0.76, 1288], [0.88, 1274],
      [0.72, 1232], [0.84, 1222], [0.75, 1174], [0.87, 1164],
      [0.73, 1114], [0.86, 1104], [0.76, 1066], [0.89, 1058],
      [0.72, 1016], [0.85, 1004],
      // Full twin rounded gluteal mounds (`Y = 874..974`)
      [0.70, 962], [0.82, 958], [0.92, 952],
      [0.68, 926], [0.79, 922], [0.89, 916],
      [0.71, 892], [0.83, 888], [0.92, 882],
    ];
    for (const a of organicCurvatureSeeds) torsoSeeds.push(a);

    const trunkMesh = triangulatePaintedDomain2D({
      outerLoop,
      holes: [glenoidHoleUV],
      interiorSeeds: torsoSeeds,
      minSeedDist: 8.5,
      minBoundaryMargin: 6.0,
      metricScale: [320, 1], // 1.0 in u ≈ 320 mm half-circumference
    });

    const trunk3D = trunkMesh.pts.map(([u, y]) => evalHalfTorso360Surface(sgn, u, y));
    for (let ti = 0; ti < trunkMesh.tris.length; ti++) {
      const [ia, ib, ic] = trunkMesh.tris[ti];
      const pA = trunk3D[ia];
      const pB = trunk3D[ib];
      const pC = trunk3D[ic];
      // Deterministic parametric outward winding (`sgn = +1`: CCW in (u, y) -> outward; `sgn = -1`: reversed)
      if (sgn === 1) c.pushTri(pA, pB, pC, GRP_TORSO);
      else c.pushTri(pA, pC, pB, GRP_TORSO);
    }

    // ── B. PAINT-SEEDED 360° A-POSE ARM -> SCULPTED 3D PALM & 5 INDIVIDUAL 3D FINGERS ──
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

    const glenoid3D: Vec3[] = glenoidHoleUV.map(([u, y]) => evalHalfTorso360Surface(sgn, u, y));

    const evalArmAxisAndRadii = (s01: number): {
      center: Vec3;
      dir: Vec3;
      rSup: number;
      rAnt: number;
      rPost: number;
    } => {
      const s = clamp01(s01);
      if (s <= 0.48) {
        const t = s / 0.48;
        const center = vLerp(shJoint, elJoint, t);
        const deltBump = Math.exp(-Math.pow((t - 0.18) / 0.22, 2));
        return {
          center: [center[0], center[1] + deltBump * 3.5, center[2]],
          dir: vSub(elJoint, shJoint),
          rSup: lerp(33.0, 23.0, t) + deltBump * 2.5,
          rAnt: lerp(28.5, 20.5, t) + deltBump * 2.0,
          rPost: lerp(27.5, 24.0, t) + deltBump * 1.8,
        };
      } else {
        const t = (s - 0.48) / 0.52;
        const center = vLerp(elJoint, wrJoint, t);
        const foreBelly = Math.exp(-Math.pow((t - 0.22) / 0.28, 2));
        return {
          center,
          dir: vSub(wrJoint, elJoint),
          rSup: lerp(23.0, 18.8, t) + foreBelly * 2.2,
          rAnt: lerp(20.5, 11.2, t) + foreBelly * 1.8,
          rPost: lerp(24.0, 10.8, t) + foreBelly * 1.2,
        };
      }
    };

    const evalArmCrossSectionPoint = (u01: number, s01: number): Vec3 => {
      const u = ((u01 % 1) + 1) % 1;
      const s = clamp01(s01);
      // At `s = 0`, snap 1:1 onto the exact 8-vertex glenoid hole ring!
      const glenoidAtU = (): Vec3 => {
        const f = u * 8;
        const i0 = Math.floor(f) % 8;
        const i1 = (i0 + 1) % 8;
        return vLerp(glenoid3D[i0], glenoid3D[i1], f - Math.floor(f));
      };
      if (s < 1e-4) return glenoidAtU();

      const { center, dir, rSup, rAnt, rPost } = evalArmAxisAndRadii(s);
      const tUnit = vNorm(dir);
      const rawAnt: Vec3 = [0, 0, 1];
      const antUnit = vNorm(vSub(rawAnt, vScale(tUnit, vDot(rawAnt, tUnit))));
      const supUnit = vScale(vNorm(vCross(antUnit, tUnit)), sgn);

      // 8-knot continuous anatomical arm cross-section (0: Sup, 0.25: Ant, 0.50: Inf, 0.75: Post, 1.0: Sup)
      const knots: ReadonlyArray<readonly [number, number, number]> = [
        [0.0, 1.0, 0.0],
        [0.125, 0.72, 0.72],
        [0.25, 0.0, 1.0],
        [0.375, -0.72, 0.70],
        [0.50, -1.0, 0.0],
        [0.625, -0.72, -0.72],
        [0.75, 0.0, -1.0],
        [0.875, 0.72, -0.72],
        [1.0, 1.0, 0.0],
      ];
      let seg = 0;
      while (seg < knots.length - 2 && knots[seg + 1][0] < u) seg++;
      const k0 = knots[seg];
      const k1 = knots[seg + 1];
      const lt = clamp01((u - k0[0]) / Math.max(1e-5, k1[0] - k0[0]));
      const ku = lerp(k0[1], k1[1], lt);
      const kv = lerp(k0[2], k1[2], lt);
      const hv = kv >= 0 ? rAnt : rPost;
      const pTube: Vec3 = [
        center[0] + supUnit[0] * (ku * rSup) + antUnit[0] * (kv * hv),
        center[1] + supUnit[1] * (ku * rSup) + antUnit[1] * (kv * hv),
        center[2] + supUnit[2] * (ku * rSup) + antUnit[2] * (kv * hv),
      ];

      if (s < 0.16) {
        return vLerp(glenoidAtU(), pTube, smoothstep(0, 0.16, s));
      }
      return pTube;
    };

    // Unwrap arm in 2 continuous painted halves (`u ∈ [0, 0.5]` Front/Anterior, `u ∈ [0.5, 1.0]` Back/Posterior)
    // sharing exact superior (`u = 0`) & inferior (`u = 0.5`) boundary stops!
    const armSeamS = [0, 0.12, 0.28, 0.48, 0.68, 0.86, 1.0];
    const armSeedsFront: Pt2[] = [];
    const armSeedsBack: Pt2[] = [];

    // Seed arm interior from real DoG outline/crease strokes & `bodySkinFront` gradients!
    const armSpanX = Math.max(40, Math.abs(wrJoint[0] - shJoint[0]));
    for (let si = 0; si < SORA_P3D_DOG_STROKES_OUTFIT_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_OUTFIT_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 2) {
        const [sxMm, syMm] = stroke[pi];
        if (sgn * sxMm < 122 || Math.abs(sxMm) > 335 || syMm < 925 || syMm > 1365) continue;
        const sEst = clamp01((Math.abs(sxMm) - Math.abs(shJoint[0])) / armSpanX);
        if (sEst < 0.06 || sEst > 0.94) continue;
        const axY = lerp(shJoint[1], wrJoint[1], sEst);
        const dy = clamp((syMm - axY) / 36, -0.85, 0.85);
        const uFront = clamp(0.25 - dy * 0.22, 0.05, 0.45);
        armSeedsFront.push([uFront, sEst]);
      }
    }
    const armGrad = extractPaintedGradientSeedsXY({
      spray: grids.sprays.bodySkinFront,
      dog: grids.depths.bodyDressedDog,
      xLo: sgn < 0 ? -330 : 128,
      xHi: sgn < 0 ? -128 : 330,
      yLo: 935,
      yHi: 1360,
      minGrad: 0.14,
      highGradSpacingMm: 13.0,
      lowGradSpacingMm: 28.0,
      maxPoints: 55,
    });
    for (const [gx, gy] of armGrad) {
      const sEst = clamp01((Math.abs(gx) - Math.abs(shJoint[0])) / armSpanX);
      if (sEst < 0.08 || sEst > 0.92) continue;
      const axY = lerp(shJoint[1], wrJoint[1], sEst);
      const dy = clamp((gy - axY) / 34, -0.8, 0.8);
      armSeedsFront.push([clamp(0.25 - dy * 0.20, 0.06, 0.44), sEst]);
    }
    // Sparse organic posterior triceps/olecranon/forearm curve seeds
    armSeedsBack.push(
      [0.74, 0.18], [0.68, 0.36], [0.76, 0.49], [0.72, 0.68], [0.77, 0.86],
      [0.62, 0.24], [0.88, 0.56],
    );

    for (const halfIdx of [0, 1] as const) {
      const uStart = halfIdx === 0 ? 0.0 : 0.5;
      const uEnd = halfIdx === 0 ? 0.5 : 1.0;
      const loop: Pt2[] = [];
      for (let i = 0; i < armSeamS.length; i++) loop.push([uStart, armSeamS[i]]);
      for (let k = 1; k < 4; k++) loop.push([lerp(uStart, uEnd, k / 4), 1.0]);
      for (let i = armSeamS.length - 1; i >= 0; i--) loop.push([uEnd, armSeamS[i]]);
      for (let k = 3; k >= 1; k--) loop.push([lerp(uStart, uEnd, k / 4), 0.0]);

      const m2 = triangulatePaintedDomain2D({
        outerLoop: loop,
        interiorSeeds: halfIdx === 0 ? armSeedsFront : armSeedsBack,
        minSeedDist: 10.5,
        minBoundaryMargin: 6.0,
        metricScale: [155, 470],
      });

      const lifted = m2.pts.map(([u, s]) => evalArmCrossSectionPoint(u, s));
      for (let ti = 0; ti < m2.tris.length; ti++) {
        const [ia, ib, ic] = m2.tris[ti];
        const pA = lifted[ia];
        const pB = lifted[ib];
        const pC = lifted[ic];
        // Deterministic parametric outward winding across the full arm including glenoid collar weld
        if (sgn === 1) c.pushTri(pA, pB, pC, GRP_ARM);
        else c.pushTri(pA, pC, pB, GRP_ARM);
      }
    }

    // ── C. ZERO-TWIST SCULPTED 3D ANATOMICAL HAND PALM & 10-SIDED 7-STATION 3D FINGERS ──
    const handFingers = sgn < 0 ? boneLayout.fingersL : boneLayout.fingersR;
    const toMm = (v: [number, number, number]): Vec3 => [v[0] * 1000, v[1] * 1000, v[2] * 1000];
    const mcpThumb = toMm(handFingers[0].mcp);
    const mcpIndex = toMm(handFingers[1].mcp);
    const mcpMiddle = toMm(handFingers[2].mcp);
    const mcpRing = toMm(handFingers[3].mcp);
    const mcpPinky = toMm(handFingers[4].mcp);

    // Exact 8-vertex wrist ring indexed `(0=Sup/Radial, 1=RadPalm, 2=Palm/+Z, 3=UlnPalm,
    // 4=Inf/Ulnar, 5=UlnDors, 6=Dors/-Z, 7=RadDors)` matching `evalArmCrossSectionPoint`!
    const wristRing8: Vec3[] = [0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
      evalArmCrossSectionPoint(k / 8, 1.0),
    );
    const cKnuckle: Vec3 = [
      (mcpIndex[0] + mcpMiddle[0] + mcpRing[0] + mcpPinky[0]) * 0.25,
      (mcpIndex[1] + mcpMiddle[1] + mcpRing[1] + mcpPinky[1]) * 0.25,
      (mcpIndex[2] + mcpMiddle[2] + mcpRing[2] + mcpPinky[2]) * 0.25,
    ];

    // Build exact local hand frame `(distalAx, radialAx, palmAx)` aligned 1:1 to `wristRing8` (ZERO twist!)
    const distalAx = vNorm(vSub(cKnuckle, wrJoint));
    const rawRad = vSub(mcpIndex, mcpPinky);
    const radialAx = vNorm(vSub(rawRad, vScale(distalAx, vDot(rawRad, distalAx))));
    const rawPalm = vNorm(vSub([0, 0, 1], vScale(distalAx, distalAx[2])));
    const palmAx = vNorm(vSub(rawPalm, vScale(radialAx, vDot(rawPalm, radialAx))));

    const palmPt = (cPos: Vec3, kRad: number, kPalm: number, kDist = 0): Vec3 => [
      cPos[0] + radialAx[0] * kRad + palmAx[0] * kPalm + distalAx[0] * kDist,
      cPos[1] + radialAx[1] * kRad + palmAx[1] * kPalm + distalAx[1] * kDist,
      cPos[2] + radialAx[2] * kRad + palmAx[2] * kPalm + distalAx[2] * kDist,
    ];

    const cHeel = vLerp(wrJoint, cKnuckle, 0.28);
    const cPalmMid = vLerp(wrJoint, cKnuckle, 0.62);
    const spanHalfW = Math.max(21.5, Math.hypot(mcpIndex[0] - mcpPinky[0], mcpIndex[1] - mcpPinky[1]) * 0.56);

    // Station 1: Heel of palm — fleshy thenar eminence (radial/thumb pad) & hypothenar pad (ulnar heel)
    const heelPalm8: Vec3[] = [
      palmPt(cHeel, spanHalfW * 0.94, 2.2, 2.0), // 0: Radial base of thumb (thenar edge)
      palmPt(cHeel, spanHalfW * 0.62, 12.6, 3.0), // 1: Fleshy thenar muscle pad (+palm!)
      palmPt(cHeel, 0.0, 9.2, 0.5), // 2: Carpal tunnel center
      palmPt(cHeel, -spanHalfW * 0.62, 11.4, 0.0), // 3: Hypothenar heel pad
      palmPt(cHeel, -spanHalfW * 0.86, 1.2, -1.5), // 4: Ulnar heel border
      palmPt(cHeel, -spanHalfW * 0.60, -8.2, -1.0), // 5: Ulnar dorsal wrist
      palmPt(cHeel, 0.0, -9.8, 0.0), // 6: Dorsal carpal arch
      palmPt(cHeel, spanHalfW * 0.64, -8.0, 1.5), // 7: Radial dorsal snuffbox
    ];

    // Station 2: Mid-palm — concave palmar hollow, broad metacarpal span, thenar web flare
    const midPalm8: Vec3[] = [
      palmPt(cPalmMid, spanHalfW * 1.12, 2.6, 3.0), // 0: Radial thumb-web border
      palmPt(cPalmMid, spanHalfW * 0.72, 10.8, 2.5), // 1: Distal thenar fullness
      palmPt(cPalmMid, 0.0, 7.6, 0.5), // 2: Soft concave palm cup!
      palmPt(cPalmMid, -spanHalfW * 0.68, 10.2, -1.0), // 3: Hypothenar side cushion
      palmPt(cPalmMid, -spanHalfW * 0.98, 1.0, -3.5), // 4: Ulnar blade of hand
      palmPt(cPalmMid, -spanHalfW * 0.68, -8.0, -2.0), // 5: Dorsal 5th metacarpal
      palmPt(cPalmMid, 0.0, -9.6, 1.0), // 6: Arched dorsal metacarpals
      palmPt(cPalmMid, spanHalfW * 0.70, -7.8, 2.0), // 7: Dorsal 2nd metacarpal
    ];

    // Station 3: Sculpted MCP knuckle arch closely wrapping the 4 real finger MCP joints!
    const knuckleArch8: Vec3[] = [
      palmPt(mcpIndex, 6.2, 1.4, -1.0), // 0: Radial edge of index MCP
      palmPt(vLerp(mcpIndex, mcpMiddle, 0.32), 0.0, 8.8, 1.8), // 1: Palmar index-middle pad
      palmPt(vLerp(mcpMiddle, mcpRing, 0.42), 0.0, 8.6, 2.6), // 2: Palmar central sub-knuckle pad
      palmPt(vLerp(mcpRing, mcpPinky, 0.66), 0.0, 8.0, 0.5), // 3: Palmar ring-pinky pad
      palmPt(mcpPinky, -5.8, 0.8, -1.8), // 4: Ulnar edge of pinky MCP
      palmPt(vLerp(mcpRing, mcpPinky, 0.62), 0.0, -6.8, -0.5), // 5: Dorsal ring-pinky knuckle
      palmPt(vLerp(mcpMiddle, mcpRing, 0.38), 0.0, -8.2, 1.8), // 6: Dorsal middle knuckle crown
      palmPt(vLerp(mcpIndex, mcpMiddle, 0.30), 0.0, -7.6, 1.0), // 7: Dorsal index knuckle
    ];

    const stitchClosedContour8 = (up: Vec3[], lo: Vec3[], cUp: Vec3, cLo: Vec3, grp: number) => {
      const midC = vLerp(cUp, cLo, 0.5);
      for (let k = 0; k < 8; k++) {
        const nk = (k + 1) % 8;
        const qm: Vec3 = [
          (up[k][0] + up[nk][0] + lo[nk][0] + lo[k][0]) * 0.25,
          (up[k][1] + up[nk][1] + lo[nk][1] + lo[k][1]) * 0.25,
          (up[k][2] + up[nk][2] + lo[nk][2] + lo[k][2]) * 0.25,
        ];
        c.pushQuad(up[k], up[nk], lo[nk], lo[k], grp, vSub(qm, midC));
      }
    };
    stitchClosedContour8(wristRing8, heelPalm8, wrJoint, cHeel, GRP_HAND);
    stitchClosedContour8(heelPalm8, midPalm8, cHeel, cPalmMid, GRP_HAND);
    stitchClosedContour8(midPalm8, knuckleArch8, cPalmMid, cKnuckle, GRP_HAND);

    // Sculpted curved interdigital web dome closing the distal knuckle arch (never a flat box!)
    const knWebRad = palmPt(vLerp(mcpIndex, mcpMiddle, 0.35), 0.0, 0.6, 5.2);
    const knWebMid = palmPt(vLerp(mcpMiddle, mcpRing, 0.45), 0.0, 0.8, 5.8);
    const knWebUln = palmPt(vLerp(mcpRing, mcpPinky, 0.65), 0.0, 0.4, 3.8);
    c.pushTri(knuckleArch8[0], knuckleArch8[1], knWebRad, GRP_HAND, distalAx);
    c.pushTri(knuckleArch8[7], knuckleArch8[0], knWebRad, GRP_HAND, distalAx);
    c.pushQuad(knuckleArch8[1], knuckleArch8[2], knWebMid, knWebRad, GRP_HAND, distalAx);
    c.pushQuad(knuckleArch8[6], knuckleArch8[7], knWebRad, knWebMid, GRP_HAND, distalAx);
    c.pushQuad(knuckleArch8[2], knuckleArch8[3], knWebUln, knWebMid, GRP_HAND, distalAx);
    c.pushQuad(knuckleArch8[5], knuckleArch8[6], knWebMid, knWebUln, GRP_HAND, distalAx);
    c.pushTri(knuckleArch8[3], knuckleArch8[4], knWebUln, GRP_HAND, distalAx);
    c.pushTri(knuckleArch8[4], knuckleArch8[5], knWebUln, GRP_HAND, distalAx);

    // Constant 10-point anatomical phalanx profile (rounded dorsal arch + fuller palmar pad, zero sin/cos!)
    const FINGER_PROF_10: ReadonlyArray<readonly [number, number]> = [
      [0.0, 1.0], // 0: Dorsal crown / nail center
      [0.56, 0.86], // 1: Dorsolateral A
      [0.92, 0.42], // 2: Side dorsal A
      [1.0, -0.14], // 3: Side palmar A
      [0.64, -0.82], // 4: Palmar pad edge A
      [0.0, -1.0], // 5: Palmar fingerpad crest
      [-0.64, -0.82], // 6: Palmar pad edge B
      [-1.0, -0.14], // 7: Side palmar B
      [-0.92, 0.42], // 8: Side dorsal B
      [-0.56, 0.86], // 9: Dorsolateral B
    ];

    const buildFingerRing10 = (
      center: Vec3,
      sideAx: Vec3,
      dorsAx: Vec3,
      hw: number,
      hDors: number,
      hPalm: number,
    ): Vec3[] =>
      FINGER_PROF_10.map(([ks, kd]) => {
        const hd = kd >= 0 ? hDors : hPalm;
        return [
          center[0] + sideAx[0] * (ks * hw) + dorsAx[0] * (kd * hd),
          center[1] + sideAx[1] * (ks * hw) + dorsAx[1] * (kd * hd),
          center[2] + sideAx[2] * (ks * hw) + dorsAx[2] * (kd * hd),
        ];
      });

    const stitchClosedContour10 = (up: Vec3[], lo: Vec3[], cUp: Vec3, cLo: Vec3, grp: number) => {
      const midC = vLerp(cUp, cLo, 0.5);
      for (let k = 0; k < 10; k++) {
        const nk = (k + 1) % 10;
        const qm: Vec3 = [
          (up[k][0] + up[nk][0] + lo[nk][0] + lo[k][0]) * 0.25,
          (up[k][1] + up[nk][1] + lo[nk][1] + lo[k][1]) * 0.25,
          (up[k][2] + up[nk][2] + lo[nk][2] + lo[k][2]) * 0.25,
        ];
        c.pushQuad(up[k], up[nk], lo[nk], lo[k], grp, vSub(qm, midC));
      }
    };

    // Keep legacy `buildHex6` / `stitchClosedHex6` helper for the approved grounded bare toes below
    const buildHex6 = (
      center: Vec3,
      sideAx: Vec3,
      dorsAx: Vec3,
      hw: number,
      hDors: number,
      hPalm: number,
    ): Vec3[] => {
      const mk = (ks: number, kd: number): Vec3 => {
        const hd = kd >= 0 ? hDors : hPalm;
        return [
          center[0] + sideAx[0] * (ks * hw) + dorsAx[0] * (kd * hd),
          center[1] + sideAx[1] * (ks * hw) + dorsAx[1] * (kd * hd),
          center[2] + sideAx[2] * (ks * hw) + dorsAx[2] * (kd * hd),
        ];
      };
      return [
        mk(-0.62, 1.0),
        mk(0.62, 1.0),
        mk(1.0, 0.16),
        mk(0.58, -1.0),
        mk(-0.58, -1.0),
        mk(-1.0, 0.16),
      ];
    };
    const stitchClosedHex6 = (up: Vec3[], lo: Vec3[], cUp: Vec3, cLo: Vec3, grp: number) => {
      const midC = vLerp(cUp, cLo, 0.5);
      for (let k = 0; k < 6; k++) {
        const nk = (k + 1) % 6;
        const qm: Vec3 = [
          (up[k][0] + up[nk][0] + lo[nk][0] + lo[k][0]) * 0.25,
          (up[k][1] + up[nk][1] + lo[nk][1] + lo[k][1]) * 0.25,
          (up[k][2] + up[nk][2] + lo[nk][2] + lo[k][2]) * 0.25,
        ];
        c.pushQuad(up[k], up[nk], lo[nk], lo[k], grp, vSub(qm, midC));
      }
    };

    // Graceful slender anime female finger proportions (7 sculpted stations per digit!)
    const fingerHalfW = [6.4, 5.2, 5.4, 5.0, 4.3];
    for (let fi = 0; fi < handFingers.length; fi++) {
      const f = handFingers[fi];
      const j0 = toMm(f.mcp);
      const j1 = toMm(f.pip);
      const j2 = toMm(f.dip);
      const j3 = toMm(f.tip);
      // Thumb roots deep inside the thenar web (`cHeel`) for an organic anatomical saddle!
      const root0 = fi === 0 ? vLerp(cHeel, j0, 0.45) : vLerp(j0, j1, -0.26);
      const mid01 = vLerp(j0, j1, 0.52);
      const mid12 = vLerp(j1, j2, 0.52);
      const preTip = vLerp(j2, j3, 0.72);
      const tipDome = vLerp(j2, j3, 0.92);
      const bhw = fingerHalfW[fi] ?? 5.1;

      const mkDigit10 = (pos: Vec3, dir: Vec3, sw: number, sd: number, sp: number): Vec3[] => {
        const dUnit = vNorm(dir);
        // Dorsum faces `-palmAx` (outward back of hand), rotated slightly radially for the thumb
        const rawDors: Vec3 =
          fi === 0
            ? vNorm(vAdd(vScale(palmAx, -0.74), vScale(radialAx, 0.67)))
            : vScale(palmAx, -1);
        const dors = vNorm(vSub(rawDors, vScale(dUnit, vDot(rawDors, dUnit))));
        const side = vNorm(vCross(dUnit, dors));
        return buildFingerRing10(pos, side, dors, bhw * sw, bhw * 0.80 * sd, bhw * 0.90 * sp);
      };

      const dR0 = vSub(j0, root0);
      const d01 = vSub(j1, j0);
      const d12 = vSub(j2, j1);
      const d23 = vSub(j3, j2);

      const stations: Array<{ cPos: Vec3; ring: Vec3[] }> = [
        { cPos: root0, ring: mkDigit10(root0, dR0, fi === 0 ? 1.38 : 1.12, fi === 0 ? 1.24 : 1.06, fi === 0 ? 1.32 : 1.10) },
        { cPos: j0, ring: mkDigit10(j0, vAdd(dR0, d01), 1.04, 1.02, 1.04) },
        { cPos: mid01, ring: mkDigit10(mid01, d01, 0.93, 0.90, 0.94) },
        { cPos: j1, ring: mkDigit10(j1, vAdd(d01, d12), 0.90, 0.90, 0.88) }, // subtle PIP joint definition
        { cPos: mid12, ring: mkDigit10(mid12, d12, 0.82, 0.78, 0.82) },
        { cPos: j2, ring: mkDigit10(j2, vAdd(d12, d23), 0.78, 0.74, 0.80) }, // DIP joint
        { cPos: preTip, ring: mkDigit10(preTip, d23, 0.68, 0.58, 0.74) }, // fleshy palmar fingerpad + flat nail plate!
        { cPos: tipDome, ring: mkDigit10(tipDome, d23, 0.42, 0.36, 0.44) },
      ];

      // Close buried proximal socket root
      for (let k = 0; k < 10; k++) {
        c.pushTri(root0, stations[0].ring[(k + 1) % 10], stations[0].ring[k], GRP_HAND, vScale(vNorm(dR0), -1));
      }
      for (let s = 0; s < stations.length - 1; s++) {
        stitchClosedContour10(stations[s].ring, stations[s + 1].ring, stations[s].cPos, stations[s + 1].cPos, GRP_HAND);
      }
      // Smooth rounded fingertip apex
      const lastRing = stations[stations.length - 1].ring;
      for (let k = 0; k < 10; k++) {
        c.pushTri(lastRing[k], lastRing[(k + 1) % 10], j3, GRP_HAND, vNorm(d23));
      }
    }

    // ── D. 3D PELVIC CROTCH SADDLE + PAINT-SEEDED 360° LEG (`Y = 88..846 mm`) ──
    const pPel: Vec3[] = NECK_COLLAR_U.map((u) => evalHalfTorso360Surface(sgn, u, 858));
    // Exact 8-vertex thigh root ring at `Y = 846 mm` (`u = k / 8`)
    const thighRootU = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
    const q: Vec3[] = thighRootU.map((u) => evalLeg360Surface(sgn, u, 846));
    // Mapping of `q`: 0=Ant, 1=AntLat, 2=OuterLat, 3=PostLat, 4=Post, 5=PostMed, 6=InnerMed, 7=AntMed

    // Weld lower pelvis `pPel[0..7]` + 3D crotch saddle cleanly onto `q[0..7]`!
    c.pushQuad(pPel[0], pPel[1], q[7], crotchAnt, GRP_TORSO, [0, -0.25, 0.95]);
    c.pushTri(pPel[1], q[0], q[7], GRP_TORSO, [0, -0.15, 0.96]);
    c.pushQuad(pPel[1], pPel[2], q[1], q[0], GRP_TORSO, [sgn * 0.25, -0.15, 0.95]);
    c.pushQuad(pPel[2], pPel[3], q[2], q[1], GRP_TORSO, [sgn * 0.72, -0.1, 0.68]);
    c.pushQuad(pPel[3], pPel[4], q[3], q[2], GRP_TORSO, [sgn, 0, 0]);
    c.pushQuad(pPel[4], pPel[5], q[4], q[3], GRP_TORSO, [sgn * 0.72, -0.15, -0.68]);
    c.pushTri(pPel[5], pPel[6], q[4], GRP_TORSO, [sgn * 0.25, -0.2, -0.95]);
    c.pushTri(pPel[6], q[5], q[4], GRP_TORSO, [0, -0.25, -0.95]);
    c.pushQuad(pPel[6], pPel[7], crotchPost, q[5], GRP_TORSO, [0, -0.3, -0.95]);

    c.pushTri(crotchAnt, q[7], q[6], GRP_TORSO, [-sgn * 0.5, -0.5, 0.7]);
    c.pushQuad(crotchAnt, q[6], q[5], crotchApex, GRP_TORSO, [-sgn * 0.7, -0.7, 0]);
    c.pushTri(crotchApex, q[5], crotchPost, GRP_TORSO, [-sgn * 0.5, -0.5, -0.7]);

    // Unwrap Leg in 2 painted halves (`u ∈ [0, 0.5]` Outer/Front-to-Back, `u ∈ [0.5, 1.0]` Inner/Back-to-Front)
    // sharing exact anterior (`u = 0`) & posterior (`u = 0.5`) boundary stops!
    const legSeamY = [846, 756, 650, 545, 492, 438, 345, 225, 136, 88];
    const legSeedsOuter: Pt2[] = [];
    const legSeedsInner: Pt2[] = [];

    // Seed leg interior from DoG leg strokes & `bodySkinFront` knee/shin/thigh gradients!
    for (let si = 0; si < SORA_P3D_DOG_STROKES_OUTFIT_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_OUTFIT_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 2) {
        const [sxMm, syMm] = stroke[pi];
        if (syMm < 102 || syMm > 830 || sgn * sxMm < 8 || Math.abs(sxMm) > 172) continue;
        const sp = evalSmoothLegSpanMm(syMm);
        const cx = (sp.xIn + sp.xOut) * 0.5;
        const hw = Math.max(14, (sp.xOut - sp.xIn) * 0.5);
        const rel = clamp((Math.abs(sxMm) - cx) / hw, -0.92, 0.92);
        if (rel >= 0) {
          legSeedsOuter.push([clamp(rel * 0.24, 0.04, 0.24), syMm]);
        } else {
          legSeedsInner.push([clamp(1.0 + rel * 0.24, 0.76, 0.96), syMm]);
        }
      }
    }

    const legGrad = extractPaintedGradientSeedsXY({
      spray: grids.sprays.bodySkinFront,
      dog: grids.depths.bodyDressedDog,
      xLo: sgn < 0 ? -170 : 8,
      xHi: sgn < 0 ? -8 : 170,
      yLo: 102,
      yHi: 830,
      minGrad: 0.11,
      highGradSpacingMm: 13.0,
      lowGradSpacingMm: 28.0,
      maxPoints: 105,
    });
    for (const [gx, gy] of legGrad) {
      const sp = evalSmoothLegSpanMm(gy);
      const cx = (sp.xIn + sp.xOut) * 0.5;
      const hw = Math.max(14, (sp.xOut - sp.xIn) * 0.5);
      const rel = clamp((Math.abs(gx) - cx) / hw, -0.92, 0.92);
      if (rel >= 0) {
        legSeedsOuter.push([clamp(rel * 0.24, 0.04, 0.24), gy]);
      } else {
        legSeedsInner.push([clamp(1.0 + rel * 0.24, 0.76, 0.96), gy]);
      }
    }

    // Organic lateral/posterior thigh, hamstring, knee & calf curvature seeds (smooth 360° leg silhouette!)
    legSeedsOuter.push(
      [0.24, 795], [0.36, 770], [0.25, 705], [0.35, 670], [0.26, 595], [0.36, 560],
      [0.24, 492], [0.37, 492], [0.26, 415], [0.34, 345], [0.24, 340], [0.36, 250], [0.27, 175],
    );
    legSeedsInner.push(
      [0.76, 795], [0.64, 770], [0.75, 705], [0.65, 670], [0.74, 595], [0.64, 560],
      [0.76, 492], [0.63, 492], [0.74, 415], [0.66, 345], [0.76, 340], [0.64, 250], [0.73, 175],
    );

    for (const halfIdx of [0, 1] as const) {
      const uStart = halfIdx === 0 ? 0.0 : 0.5;
      const uEnd = halfIdx === 0 ? 0.5 : 1.0;
      const loop: Pt2[] = [];
      for (let i = 0; i < legSeamY.length; i++) loop.push([uStart, legSeamY[i]]);
      for (let k = 1; k < 4; k++) loop.push([lerp(uStart, uEnd, k / 4), 88]);
      for (let i = legSeamY.length - 1; i >= 0; i--) loop.push([uEnd, legSeamY[i]]);
      for (let k = 3; k >= 1; k--) loop.push([lerp(uStart, uEnd, k / 4), 846]);

      const m2 = triangulatePaintedDomain2D({
        outerLoop: loop,
        interiorSeeds: halfIdx === 0 ? legSeedsOuter : legSeedsInner,
        minSeedDist: 12.0,
        minBoundaryMargin: 7.0,
        metricScale: [240, 1],
      });

      const lifted = m2.pts.map(([u, y]) => evalLeg360Surface(sgn, u, y));
      for (let ti = 0; ti < m2.tris.length; ti++) {
        const [ia, ib, ic] = m2.tris[ti];
        const yMid = (m2.pts[ia][1] + m2.pts[ib][1] + m2.pts[ic][1]) / 3;
        const sp = evalSmoothLegSpanMm(yMid);
        const legC: Vec3 = [
          sgn * (sp.xIn + sp.xOut) * 0.5,
          yMid,
          evalSoraV12SagittalProfileMm(yMid).zCenter,
        ];
        const pA = lifted[ia];
        const pB = lifted[ib];
        const pC = lifted[ic];
        const qm: Vec3 = [
          (pA[0] + pB[0] + pC[0]) / 3,
          (pA[1] + pB[1] + pC[1]) / 3,
          (pA[2] + pB[2] + pC[2]) / 3,
        ];
        c.pushTri(pA, pB, pC, GRP_LEG, vSub(qm, legC));
      }
    }

    // ── E. TRUE 3D FORWARD-PROJECTING BARE FOOT (GROUNDED ON Y = 0) + 5 INDIVIDUAL 3D TOES ──
    const ankleRing8: Vec3[] = thighRootU.map((u) => evalLeg360Surface(sgn, u, 88));
    const ankleC: Vec3 = [sgn * 55, 88, evalSoraV12SagittalProfileMm(88).zCenter];

    // Order matches `ankleRing8`: 0=AntInstep, 1=AntLat, 2=Lat, 3=PostLat, 4=PostHeel/Sole, 5=PostMed, 6=MedArch, 7=AntMed
    const buildFootRing8 = (
      xMedAbs: number,
      xLatAbs: number,
      yDors: number,
      zDors: number,
      yPlant: number,
      zPlant: number,
      archLift: number,
      obliqueLatZ: number,
    ): { center: Vec3; pts: Vec3[] } => {
      const cx = sgn * (xMedAbs + xLatAbs) * 0.5;
      const xLat = sgn * xLatAbs;
      const xMed = sgn * xMedAbs;
      const yMid = (yDors + yPlant) * 0.5;
      const zMid = (zDors + zPlant) * 0.5;
      const yMedSole = Math.max(0, yPlant + archLift);
      const yLatSole = Math.max(0, yPlant);
      const pts: Vec3[] = [
        [cx, yDors, zDors + obliqueLatZ * 0.20], // 0: Central Instep Crest
        [lerp(cx, xLat, 0.56), lerp(yMid, yDors, 0.84), lerp(zMid, zDors, 0.88) + obliqueLatZ * 0.55], // 1: Dorsum-Lat
        [xLat, lerp(yPlant, yDors, 0.52), lerp(zPlant, zDors, 0.55) + obliqueLatZ], // 2: Lateral-Dorsal
        [lerp(cx, xLat, 0.88), yLatSole, lerp(zPlant, zDors, 0.40) + obliqueLatZ * 0.8], // 3: Lateral-Plantar
        [cx, Math.max(0, yPlant), zPlant + obliqueLatZ * 0.25], // 4: Central Plantar / Calcaneus
        [lerp(cx, xMed, 0.86), yMedSole, lerp(zPlant, zDors, 0.42)], // 5: Medial-Plantar Arch
        [xMed, lerp(yMedSole, yDors, 0.56), lerp(zPlant, zDors, 0.62)], // 6: Medial-Dorsal
        [lerp(cx, xMed, 0.56), lerp(yMid, yDors, 0.90), lerp(zMid, zDors, 0.92)], // 7: Dorsum-Med
      ];
      return { center: [cx, yMid, zMid], pts };
    };

    const fHeelApex = buildFootRing8(37, 73, 56, 25, 16, -44, 0, 0);
    const fHeelSole = buildFootRing8(36, 74, 43, 42, 0, -32, 2.5, -1.5);
    const fArchMid = buildFootRing8(35, 78, 31, 58, 0, 6, 7.5, -4.5);
    const fMetatarsal = buildFootRing8(32, 85, 20, 74, 0, 56, 0.5, -11.0);

    stitchClosedContour8(ankleRing8, fHeelApex.pts, ankleC, fHeelApex.center, GRP_FOOT);
    stitchClosedContour8(fHeelApex.pts, fHeelSole.pts, fHeelApex.center, fHeelSole.center, GRP_FOOT);
    stitchClosedContour8(fHeelSole.pts, fArchMid.pts, fHeelSole.center, fArchMid.center, GRP_FOOT);
    stitchClosedContour8(fArchMid.pts, fMetatarsal.pts, fArchMid.center, fMetatarsal.center, GRP_FOOT);

    const metaCap: Vec3 = [fMetatarsal.center[0], 9.5, 65.0];
    for (let k = 0; k < 8; k++) {
      c.pushTri(fMetatarsal.pts[k], fMetatarsal.pts[(k + 1) % 8], metaCap, GRP_FOOT, [0, 0, 1]);
    }

    const toeSpecs = [
      { xBase: 38.5, xTip: 39.2, zBase: 69.0, zTip: 102.0, hw: 6.5, hTop: 14.2 },
      { xBase: 50.5, xTip: 50.8, zBase: 68.0, zTip: 98.5, hw: 4.5, hTop: 12.0 },
      { xBase: 60.2, xTip: 59.8, zBase: 65.5, zTip: 93.0, hw: 4.2, hTop: 11.2 },
      { xBase: 69.4, xTip: 68.5, zBase: 62.0, zTip: 86.5, hw: 4.0, hTop: 10.4 },
      { xBase: 78.0, xTip: 76.4, zBase: 58.0, zTip: 78.5, hw: 3.7, hTop: 9.4 },
    ];
    for (const ts of toeSpecs) {
      const mkToe = (tFrac: number, sw: number, sh: number) => {
        const cx = sgn * lerp(ts.xBase, ts.xTip, tFrac);
        const cz = lerp(ts.zBase, ts.zTip, tFrac);
        const hTop = ts.hTop * sh;
        const cy = Math.max(4.0, hTop * 0.52);
        return {
          center: [cx, cy, cz] as Vec3,
          hex: buildHex6([cx, cy, cz], [1, 0, 0], [0, 1, 0], ts.hw * sw, hTop - cy, cy - 0.3),
        };
      };
      const tR = mkToe(-0.18, 1.04, 1.04);
      const tM = mkToe(0.45, 0.94, 0.92);
      const tP = mkToe(0.80, 0.74, 0.74);
      const tApex: Vec3 = [sgn * ts.xTip, ts.hTop * 0.36, ts.zTip];
      for (let k = 0; k < 6; k++) {
        c.pushTri(tR.center, tR.hex[(k + 1) % 6], tR.hex[k], GRP_FOOT, [0, 0, -1]);
      }
      stitchClosedHex6(tR.hex, tM.hex, tR.center, tM.center, GRP_FOOT);
      stitchClosedHex6(tM.hex, tP.hex, tM.center, tP.center, GRP_FOOT);
      for (let k = 0; k < 6; k++) {
        c.pushTri(tP.hex[k], tP.hex[(k + 1) % 6], tApex, GRP_FOOT, [0, 0, 1]);
      }
    }
  }

  return c.tris;
}

// ============================================================================
// 7. LAYER 3 BUILDER — PAINT-SEEDED 360° ROYAL-BLUE CROPPED TANK TOP (`topOutfit`)
//    (Zero Grid, Zero Monster Mash! Triangles Born Directly from Painted Folds + DoG!)
// ============================================================================
function buildSoraV12PaintedTankTopMesh(): RawPaintedTri3D[] {
  const grids = getDecodedV12Grids();
  const c = createPaintedTriCollector();
  const GRP_TOP_MAIN = 10;
  const GRP_TOP_LIP = 11;

  for (const sgn of [-1, 1] as const) {
    // Upper neckline/armhole profile in unwrapped `(u ∈ [0, 1], y)` matching Sora's cropped tank top!
    const topProfileUV: Pt2[] = [
      [0.0, 1326], // 0: Front U-scoop center
      [0.10, 1334],
      [0.18, 1352], // 2: Front inner strap root
      [0.27, 1352], // 3: Front outer strap root
      [0.35, 1296], // 4: Front armhole curve
      [0.44, 1256], // 5: Under-armhole anterior
      [0.56, 1256], // 6: Under-armhole posterior
      [0.65, 1294], // 7: Back armhole curve
      [0.73, 1346], // 8: Back outer strap root
      [0.82, 1346], // 9: Back inner strap root
      [0.91, 1324],
      [1.0, 1316], // 11: Back scoop center
    ];

    const hemProfileUV: Pt2[] = [
      [0.0, 1113],
      [0.16, 1114],
      [0.32, 1117],
      [0.45, 1119],
      [0.56, 1119],
      [0.70, 1117],
      [0.85, 1115],
      [1.0, 1114],
    ];

    const outerLoop: Pt2[] = [
      [0.0, 1326],
      [0.0, 1278],
      [0.0, 1236],
      [0.0, 1190],
      [0.0, 1148],
      ...hemProfileUV,
      [1.0, 1152],
      [1.0, 1196],
      [1.0, 1244],
      [1.0, 1284],
      ...topProfileUV.slice().reverse().slice(0, topProfileUV.length - 1),
    ];

    // Seed interior directly from Sora's royal-blue tank-top DoG strokes & painted fold gradients!
    const topSeeds: Pt2[] = [];
    for (let si = 0; si < SORA_P3D_DOG_STROKES_OUTFIT_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_OUTFIT_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 2) {
        const [sxMm, syMm] = stroke[pi];
        if (syMm < 1122 || syMm > 1342 || sgn * sxMm < 4) continue;
        const hw = evalSmoothTrunkHalfWidthMm(syMm);
        const rx = Math.abs(sxMm) / Math.max(24, hw);
        if (rx > 0.96) continue;
        topSeeds.push([rx * 0.42, syMm]);
      }
    }

    const gradTop = extractPaintedGradientSeedsXY({
      spray: grids.sprays.tankTopFront,
      dog: grids.depths.bodyDressedDog,
      depth: grids.depths.bodyDressedDepth,
      xLo: sgn < 0 ? -136 : 4,
      xHi: sgn < 0 ? -4 : 136,
      yLo: 1122,
      yHi: 1344,
      minGrad: 0.04,
      highGradSpacingMm: 8.5,
      lowGradSpacingMm: 17.5,
      maxPoints: 165,
    });
    for (const [gx, gy] of gradTop) {
      const hw = evalSmoothTrunkHalfWidthMm(gy);
      const rx = Math.abs(gx) / Math.max(24, hw);
      if (rx > 0.96) continue;
      topSeeds.push([rx * 0.43, gy]);
    }
    // Rich irregular bust-drape, underbust, lateral flank & back curvature anchors (zero bust poke-through!)
    topSeeds.push(
      [0.08, 1292], [0.19, 1288], [0.28, 1282],
      [0.09, 1258], [0.18, 1256], [0.27, 1250], [0.36, 1244],
      [0.10, 1232], [0.19, 1234], [0.28, 1226], [0.37, 1222],
      [0.11, 1206], [0.21, 1202], [0.31, 1198], [0.39, 1196],
      [0.13, 1180], [0.24, 1176], [0.35, 1174],
      [0.16, 1146], [0.29, 1142], [0.40, 1144],
      [0.49, 1238], [0.58, 1234], [0.50, 1198], [0.59, 1194], [0.49, 1154], [0.59, 1152],
      [0.68, 1286], [0.80, 1278], [0.91, 1274], [0.71, 1232], [0.84, 1224],
      [0.73, 1176], [0.86, 1166], [0.75, 1138], [0.89, 1136],
    );

    const mesh2D = triangulatePaintedDomain2D({
      outerLoop,
      interiorSeeds: topSeeds,
      minSeedDist: 7.5,
      minBoundaryMargin: 5.0,
      metricScale: [280, 1],
    });

    const liftTop = (u: number, y: number, extraClear = 0): Vec3 => {
      // Generous bust & ribcage drape clearance (`+6.2..+9.0 mm`) over fuller teardrop bust -> zero skin poke-through!
      const bustExtra = Math.exp(-Math.pow((y - 1230) / 56, 2)) * smoothstep(0.54, 0.04, u) * 2.6;
      const drapeClr = lerp(7.0, 6.2, smoothstep(1113, 1215, y)) + bustExtra + extraClear;
      return evalHalfTorso360Surface(sgn, u, y, {
        clearanceMm: drapeClr,
        bridgeCleavage: true,
        bridgeGluteCleft: true,
      });
    };

    const lifted = mesh2D.pts.map(([u, y]) => liftTop(u, y));
    for (let ti = 0; ti < mesh2D.tris.length; ti++) {
      const [ia, ib, ic] = mesh2D.tris[ti];
      const pA = lifted[ia];
      const pB = lifted[ib];
      const pC = lifted[ic];
      if (sgn === 1) c.pushTri(pA, pB, pC, GRP_TOP_MAIN);
      else c.pushTri(pA, pC, pB, GRP_TOP_MAIN);
    }

    // Crisp inward 3D cloth thickness return lip along the free-hanging open cropped lower hem!
    for (let k = 0; k < hemProfileUV.length - 1; k++) {
      const [u0, y0] = hemProfileUV[k];
      const [u1, y1] = hemProfileUV[k + 1];
      const out0 = liftTop(u0, y0, 0);
      const out1 = liftTop(u1, y1, 0);
      const in0 = liftTop(u0, y0 + 1.2, -4.0);
      const in1 = liftTop(u1, y1 + 1.2, -4.0);
      c.pushQuad(out0, out1, in1, in0, GRP_TOP_LIP, [0, -1, 0]);
    }

    // True 3D Shoulder Straps arching over Clavicle & Trapezius directly from `topProfileUV[2..3]` -> `[9..8]`!
    const rootFIn = liftTop(0.18, 1352);
    const rootFOut = liftTop(0.27, 1352);
    const rootBIn = liftTop(0.82, 1346);
    const rootBOut = liftTop(0.73, 1346);
    const sClav = evalSoraV12SagittalProfileMm(1376);
    const sCrest = evalSoraV12SagittalProfileMm(1392);

    const strapStations: Array<[Vec3, Vec3, Vec3]> = [
      [rootFIn, rootFOut, [0, 0.42, 0.90]],
      [
        [sgn * 46.5, 1378, sClav.zCenter + sClav.halfFront * 0.92 + 5.6],
        [sgn * 69.0, 1376, sClav.zCenter + sClav.halfFront * 0.78 + 5.6],
        [0, 0.78, 0.62],
      ],
      [
        [sgn * 48.0, 1393, sCrest.zCenter + 1.0],
        [sgn * 70.5, 1388, sCrest.zCenter + 1.0],
        [0, 1.0, 0.0],
      ],
      [
        [sgn * 47.0, 1376, sClav.zCenter - sClav.halfBack * 0.92 - 5.6],
        [sgn * 69.0, 1374, sClav.zCenter - sClav.halfBack * 0.78 - 5.6],
        [0, 0.78, -0.62],
      ],
      [rootBIn, rootBOut, [0, 0.42, -0.90]],
    ];
    for (let s = 0; s < strapStations.length - 1; s++) {
      const [inA, outA, nA] = strapStations[s];
      const [inB, outB, nB] = strapStations[s + 1];
      c.pushQuad(inA, outA, outB, inB, GRP_TOP_MAIN, vAdd(nA, nB));
    }
  }

  return c.tris;
}

// ============================================================================
// 8. LAYER 4 BUILDER — PAINT-SEEDED 360° BIFURCATED DARK-NAVY DENIM SHORTS (`skirtOutfit`)
//    (Zero Grid, Zero Monster Mash! Triangles Born Directly from Painted Seams/Pockets/Cuffs!)
// ============================================================================
function buildSoraV12PaintedShortsMesh(): RawPaintedTri3D[] {
  const grids = getDecodedV12Grids();
  const c = createPaintedTriCollector();
  const GRP_SHORTS_MAIN = 20;
  const GRP_SHORTS_CUFF = 21;
  const GRP_SHORTS_LIP = 22;
  const GRP_SHORTS_POCKET = 23;

  const zDenimC = evalSoraV12SagittalProfileMm(854).zCenter;
  const denimCrotchAnt: Vec3 = [0, 855, zDenimC + 41.5];
  const denimCrotchApex: Vec3 = [0, 838, zDenimC - 4.0];
  const denimCrotchPost: Vec3 = [0, 855, zDenimC - 47.5];

  for (const sgn of [-1, 1] as const) {
    // Curved waistband profile in `(u ∈ [0, 1], y)`: dips at front center (`1006`), rises at side hip (`1032`)!
    const waistUV: Pt2[] = [
      [0.0, 1006],
      [0.15, 1012],
      [0.30, 1024],
      [0.44, 1032],
      [0.56, 1032],
      [0.72, 1026],
      [0.86, 1021],
      [1.0, 1019],
    ];
    const pelvisBotUV: Pt2[] = NECK_COLLAR_U.map((u) => [u, 868] as Pt2);

    const outerLoop: Pt2[] = [
      [0.0, 1006],
      [0.0, 964],
      [0.0, 916],
      ...pelvisBotUV,
      [1.0, 916],
      [1.0, 966],
      ...waistUV.slice().reverse().slice(0, waistUV.length - 1),
    ];

    const shortsSeeds: Pt2[] = [];
    for (let si = 0; si < SORA_P3D_DOG_STROKES_OUTFIT_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_OUTFIT_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 2) {
        const [sxMm, syMm] = stroke[pi];
        if (syMm < 874 || syMm > 1022 || sgn * sxMm < 4) continue;
        const hw = evalSmoothTrunkHalfWidthMm(syMm);
        const rx = Math.abs(sxMm) / Math.max(28, hw);
        if (rx > 0.96) continue;
        shortsSeeds.push([rx * 0.43, syMm]);
      }
    }

    const gradShorts = extractPaintedGradientSeedsXY({
      spray: grids.sprays.shortsFront,
      dog: grids.depths.bodyDressedDog,
      depth: grids.depths.bodyDressedDepth,
      xLo: sgn < 0 ? -174 : 4,
      xHi: sgn < 0 ? -4 : 174,
      yLo: 874,
      yHi: 1022,
      minGrad: 0.04,
      highGradSpacingMm: 8.5,
      lowGradSpacingMm: 18.0,
      maxPoints: 140,
    });
    for (const [gx, gy] of gradShorts) {
      const hw = evalSmoothTrunkHalfWidthMm(gy);
      const rx = Math.abs(gx) / Math.max(28, hw);
      if (rx > 0.96) continue;
      shortsSeeds.push([rx * 0.44, gy]);
    }
    // Rich irregular hip-flare, lateral trochanter & twin-glute arc seeds (zero hip/glute skin poke-through!)
    shortsSeeds.push(
      [0.13, 984], [0.27, 980], [0.39, 988],
      [0.17, 944], [0.32, 948], [0.42, 952],
      [0.21, 902], [0.35, 906], [0.43, 908],
      [0.50, 994], [0.59, 990], [0.51, 952], [0.60, 948], [0.50, 906], [0.59, 902], [0.51, 882],
      [0.70, 988], [0.83, 982], [0.92, 978],
      [0.69, 948], [0.80, 942], [0.91, 938],
      [0.70, 910], [0.82, 906], [0.91, 902],
      [0.73, 884], [0.86, 882],
    );

    const pelvisMesh = triangulatePaintedDomain2D({
      outerLoop,
      interiorSeeds: shortsSeeds,
      minSeedDist: 7.5,
      minBoundaryMargin: 5.0,
      metricScale: [320, 1],
    });

    const liftShortsPelvis = (u: number, y: number, clr = 6.8): Vec3 => {
      const gluteExtra = smoothstep(0.55, 0.85, u) * Math.exp(-Math.pow((y - 915) / 50, 2)) * 1.4;
      return evalHalfTorso360Surface(sgn, u, y, {
        clearanceMm: clr + gluteExtra,
        bridgeCleavage: true,
        bridgeGluteCleft: true,
      });
    };

    const liftedPelvis = pelvisMesh.pts.map(([u, y]) => liftShortsPelvis(u, y));
    for (let ti = 0; ti < pelvisMesh.tris.length; ti++) {
      const [ia, ib, ic] = pelvisMesh.tris[ti];
      const pA = liftedPelvis[ia];
      const pB = liftedPelvis[ib];
      const pC = liftedPelvis[ic];
      if (sgn === 1) c.pushTri(pA, pB, pC, GRP_SHORTS_MAIN);
      else c.pushTri(pA, pC, pB, GRP_SHORTS_MAIN);
    }

    // Top waistband thickness lip (`inner -> outer`)
    for (let k = 0; k < waistUV.length - 1; k++) {
      const [u0, y0] = waistUV[k];
      const [u1, y1] = waistUV[k + 1];
      c.pushQuad(
        liftShortsPelvis(u0, y0 - 0.8, 1.4),
        liftShortsPelvis(u1, y1 - 0.8, 1.4),
        liftShortsPelvis(u1, y1, 6.8),
        liftShortsPelvis(u0, y0, 6.8),
        GRP_SHORTS_LIP,
        [0, 1, 0],
      );
    }

    // Bifurcate pelvis into Left & Right 360° Thigh Legs + Stepped Folded Denim Cuffs (`Y = 817..858`)!
    const legU = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
    const legOuterWeight = [0.5, 0.85, 1.0, 0.85, 0.5, 0.15, 0.0, 0.15];
    const buildShortsLegRing = (yInner: number, yOuter: number, clr: number): { center: Vec3; pts: Vec3[] } => {
      const pts: Vec3[] = legU.map((u, idx) => {
        const yAt = lerp(yInner, yOuter, legOuterWeight[idx]);
        return evalLeg360Surface(sgn, u, yAt, clr);
      });
      const yMid = (yInner + yOuter) * 0.5;
      const sp = evalSmoothLegSpanMm(yMid);
      return {
        center: [sgn * (sp.xIn + sp.xOut) * 0.5, yMid, evalSoraV12SagittalProfileMm(yMid).zCenter],
        pts,
      };
    };

    const legTop = buildShortsLegRing(842, 860, 5.8);
    const cuffTopIn = buildShortsLegRing(835, 853, 5.6);
    const cuffTopOut = buildShortsLegRing(835, 853, 8.2);
    const cuffBotOut = buildShortsLegRing(817, 838, 8.0);
    const cuffBotIn = buildShortsLegRing(818, 839, 2.0);

    const pPel = pelvisBotUV.map(([u, y]) => liftShortsPelvis(u, y));
    const q = legTop.pts;
    c.pushQuad(pPel[0], pPel[1], q[7], denimCrotchAnt, GRP_SHORTS_MAIN, [0, -0.25, 0.95]);
    c.pushTri(pPel[1], q[0], q[7], GRP_SHORTS_MAIN, [0, -0.15, 0.96]);
    c.pushQuad(pPel[1], pPel[2], q[1], q[0], GRP_SHORTS_MAIN, [sgn * 0.25, -0.15, 0.95]);
    c.pushQuad(pPel[2], pPel[3], q[2], q[1], GRP_SHORTS_MAIN, [sgn * 0.72, -0.1, 0.68]);
    c.pushQuad(pPel[3], pPel[4], q[3], q[2], GRP_SHORTS_MAIN, [sgn, 0, 0]);
    c.pushQuad(pPel[4], pPel[5], q[4], q[3], GRP_SHORTS_MAIN, [sgn * 0.72, -0.15, -0.68]);
    c.pushTri(pPel[5], pPel[6], q[4], GRP_SHORTS_MAIN, [sgn * 0.25, -0.2, -0.95]);
    c.pushTri(pPel[6], q[5], q[4], GRP_SHORTS_MAIN, [0, -0.25, -0.95]);
    c.pushQuad(pPel[6], pPel[7], denimCrotchPost, q[5], GRP_SHORTS_MAIN, [0, -0.3, -0.95]);
    c.pushTri(denimCrotchAnt, q[7], q[6], GRP_SHORTS_MAIN, [-sgn * 0.5, -0.5, 0.7]);
    c.pushQuad(denimCrotchAnt, q[6], q[5], denimCrotchApex, GRP_SHORTS_MAIN, [-sgn * 0.7, -0.7, 0]);
    c.pushTri(denimCrotchApex, q[5], denimCrotchPost, GRP_SHORTS_MAIN, [-sgn * 0.5, -0.5, -0.7]);

    const stitchClosed8 = (
      up: Vec3[],
      lo: Vec3[],
      cUp: Vec3,
      cLo: Vec3,
      grp: number,
      fixedHint?: Vec3,
    ) => {
      const midC = vLerp(cUp, cLo, 0.5);
      for (let k = 0; k < 8; k++) {
        const nk = (k + 1) % 8;
        const qm: Vec3 = [
          (up[k][0] + up[nk][0] + lo[nk][0] + lo[k][0]) * 0.25,
          (up[k][1] + up[nk][1] + lo[nk][1] + lo[k][1]) * 0.25,
          (up[k][2] + up[nk][2] + lo[nk][2] + lo[k][2]) * 0.25,
        ];
        c.pushQuad(up[k], up[nk], lo[nk], lo[k], grp, fixedHint ?? vSub(qm, midC));
      }
    };

    stitchClosed8(legTop.pts, cuffTopIn.pts, legTop.center, cuffTopIn.center, GRP_SHORTS_MAIN);
    stitchClosed8(cuffTopIn.pts, cuffTopOut.pts, cuffTopIn.center, cuffTopOut.center, GRP_SHORTS_LIP, [0, 1, 0]);
    stitchClosed8(cuffTopOut.pts, cuffBotOut.pts, cuffTopOut.center, cuffBotOut.center, GRP_SHORTS_CUFF);
    stitchClosed8(cuffBotOut.pts, cuffBotIn.pts, cuffBotOut.center, cuffBotIn.center, GRP_SHORTS_LIP, [0, -1, 0]);

    // Sculpted 3D Pentagonal Back Patch Pocket seated cleanly on the fuller gluteal denim surface
    const pPk1 = liftShortsPelvis(0.90, 964, 7.6);
    const pPk2 = liftShortsPelvis(0.73, 968, 7.6);
    const pPk3 = liftShortsPelvis(0.74, 912, 7.6);
    const pPk4 = liftShortsPelvis(0.82, 894, 7.6);
    const pPk5 = liftShortsPelvis(0.90, 910, 7.6);
    c.pushQuad(pPk1, pPk2, pPk3, pPk5, GRP_SHORTS_POCKET, [sgn * 0.16, 0, -1]);
    c.pushTri(pPk5, pPk3, pPk4, GRP_SHORTS_POCKET, [sgn * 0.16, -0.1, -1]);
  }

  return c.tris;
}

// ============================================================================
// 9. LAYER 5 BUILDER — PAINT-SEEDED CRANIAL BOB VAULT + DARK LINER + 24 3D VOLUMETRIC HAIR LOCKS
//    (Zero Grid, Zero Monster Mash! Sculpted 3D Ears Stay Cleanly Visible in 90° Profile!)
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
  const ev = (k: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  return [ev(0), ev(1), ev(2)];
}

function appendPainted3DHairLock(
  c: ReturnType<typeof createPaintedTriCollector>,
  opts: {
    curve: ReadonlyArray<Vec3>;
    outHint: Vec3;
    halfWidthMm: number;
    outerRidgeMm: number;
    innerThickMm: number;
    steps: number;
    grpOuterL: number;
    grpOuterR: number;
    grpInner: number;
  },
): void {
  const { curve, outHint, halfWidthMm, outerRidgeMm, innerThickMm, steps, grpOuterL, grpOuterR, grpInner } = opts;
  const rings: Array<[Vec3, Vec3, Vec3, Vec3]> = [];
  const centers: Vec3[] = [];

  for (let s = 0; s < steps; s++) {
    const t = s / steps;
    const pos = evalCatmullRom3D(curve, t);
    const pPrev = evalCatmullRom3D(curve, Math.max(0, t - 0.04));
    const pNext = evalCatmullRom3D(curve, Math.min(1, t + 0.04));
    const tang = vNorm(vSub(pNext, pPrev));

    const rawOut = vNorm([outHint[0] + pos[0] * 0.0032, outHint[1], outHint[2]]);
    const outN = vNorm(vSub(rawOut, vScale(tang, vDot(rawOut, tang))));
    const latB = vNorm(vCross(tang, outN));

    const rootGrow = smoothstep(0.0, 0.16, t) * 0.30 + 0.70;
    const tipTaper = 1.0 - Math.pow(t, 1.85) * 0.84;
    const w = halfWidthMm * rootGrow * tipTaper;
    const hOut = outerRidgeMm * (0.48 + 0.52 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85)) * tipTaper;
    const hIn = innerThickMm * tipTaper;

    const pLeft: Vec3 = [pos[0] - latB[0] * w, pos[1] - latB[1] * w, pos[2] - latB[2] * w];
    const pRidge: Vec3 = [pos[0] + outN[0] * hOut, pos[1] + outN[1] * hOut, pos[2] + outN[2] * hOut];
    const pRight: Vec3 = [pos[0] + latB[0] * w, pos[1] + latB[1] * w, pos[2] + latB[2] * w];
    const pBelly: Vec3 = [pos[0] - outN[0] * hIn, pos[1] - outN[1] * hIn, pos[2] - outN[2] * hIn];
    rings.push([pLeft, pRidge, pRight, pBelly]);
    centers.push(pos);
  }

  const r0 = rings[0];
  const rootDir = vNorm(vSub(evalCatmullRom3D(curve, 0), evalCatmullRom3D(curve, 0.08)));
  c.pushQuad(r0[0], r0[3], r0[2], r0[1], grpInner, rootDir);

  for (let s = 0; s < rings.length - 1; s++) {
    const up = rings[s];
    const lo = rings[s + 1];
    const cMid = vLerp(centers[s], centers[s + 1], 0.5);
    const hint = (a: Vec3, b: Vec3, d: Vec3, e: Vec3): Vec3 =>
      vSub(
        [(a[0] + b[0] + d[0] + e[0]) * 0.25, (a[1] + b[1] + d[1] + e[1]) * 0.25, (a[2] + b[2] + d[2] + e[2]) * 0.25],
        cMid,
      );
    c.pushQuad(up[0], up[1], lo[1], lo[0], grpOuterL, hint(up[0], up[1], lo[1], lo[0]));
    c.pushQuad(up[1], up[2], lo[2], lo[1], grpOuterR, hint(up[1], up[2], lo[2], lo[1]));
    c.pushQuad(up[2], up[3], lo[3], lo[2], grpInner, hint(up[2], up[3], lo[3], lo[2]));
    c.pushQuad(up[3], up[0], lo[0], lo[3], grpInner, hint(up[3], up[0], lo[0], lo[3]));
  }

  const tip = evalCatmullRom3D(curve, 1.0);
  const last = rings[rings.length - 1];
  const lastC = centers[centers.length - 1];
  c.pushTri(last[0], last[1], tip, grpOuterL, vSub(last[1], lastC));
  c.pushTri(last[1], last[2], tip, grpOuterR, vSub(last[1], lastC));
  c.pushTri(last[2], last[3], tip, grpInner, vSub(last[3], lastC));
  c.pushTri(last[3], last[0], tip, grpInner, vSub(last[3], lastC));
}

function buildSoraV12PaintedBobHairMesh(
  evalSkullFrontZ: (xMm: number, yMm: number) => number,
  evalSkullBackZ: (xMm: number, yMm: number) => number,
): RawPaintedTri3D[] {
  const grids = getDecodedV12Grids();
  const c = createPaintedTriCollector();
  const GRP_CROWN = 30;
  const GRP_LINER = 31;
  const GRP_STRAND_L = 32;
  const GRP_STRAND_R = 33;

  // ── A. PAINT-SEEDED 3D CRANIAL VAULT + DARK CONCAVE INNER LINER (FITTED TO WIDER/DEEPER SORA HEAD!) ──
  const crownApexOut: Vec3 = [0, 1739, -10.0];
  const crownApexIn: Vec3 = [0, 1726, -10.0];

  const evalHalfBobCap = (sgn: -1 | 1, u01: number, yMm: number, inner = false): Vec3 => {
    const u = clamp01(u01);
    const backPeakZ = Math.min(evalSkullBackZ(0, yMm) - 16.0, sampleHeadSideHairBackZ(yMm) + 18.0);

    // Smooth continuous lateral bob width curve wrapping the wider 170 mm anime cranium cleanly!
    const wingKnots: ReadonlyArray<readonly [number, number]> = [
      [1432, 108],
      [1488, 140],
      [1546, 148],
      [1608, 136],
      [1664, 118],
      [1712, 80],
    ];
    const yc = clamp(yMm, 1432, 1712);
    let wi = 0;
    while (wi < wingKnots.length - 2 && wingKnots[wi + 1][0] < yc) wi++;
    const wingW = lerp(
      wingKnots[wi][1],
      wingKnots[wi + 1][1],
      smoothstep(wingKnots[wi][0], wingKnots[wi + 1][0], yc),
    );

    // Below `Y = 1650`, tuck the temple edge cleanly behind Sora's sculpted 3D ear (`|X| ≈ 84..94 mm, Z = -22..-4 mm`)
    // so the ear stays clearly visible in 90° profile while keeping zero skull poke-through!
    const isUpperCrown = yMm >= 1656;
    const frontSpanX = isUpperCrown
      ? 0
      : yMm >= 1605
        ? 84
        : yMm >= 1545
          ? 94
          : yMm >= 1485
            ? 96
            : 82;
    const zFrontEdge = isUpperCrown
      ? evalSkullFrontZ(sgn * frontSpanX, yMm) + 11.5
      : yMm >= 1605
        ? 22.0
        : yMm >= 1545
          ? -16.0
          : yMm >= 1485
            ? -24.0
            : -28.0;

    const xRaw =
      u <= 0.45
        ? lerp(frontSpanX, wingW, smoothstep(0, 0.45, u))
        : lerp(wingW, 0, smoothstep(0.45, 1.0, u));
    const zRaw =
      u <= 0.45
        ? lerp(zFrontEdge, -20.0, smoothstep(0, 0.45, u))
        : lerp(-20.0, backPeakZ, smoothstep(0.45, 1.0, u));

    if (!inner) return [sgn * xRaw, yMm, zRaw];
    const shrinkX = xRaw < 0.5 ? 0 : Math.max(0, xRaw - Math.min(8.5, xRaw * 0.13));
    const shiftZ = zRaw + (zRaw < -12 ? 8.5 : -5.5);
    return [sgn * shrinkX, yMm + (yMm < 1445 ? 3.5 : -1.5), shiftZ];
  };

  for (const sgn of [-1, 1] as const) {
    const capYStops = [1712, 1664, 1608, 1546, 1488, 1432];
    const outerLoop: Pt2[] = [];
    for (let i = 0; i < capYStops.length; i++) outerLoop.push([0, capYStops[i]]);
    for (let k = 1; k < 5; k++) outerLoop.push([k / 5, 1432]);
    for (let i = capYStops.length - 1; i >= 0; i--) outerLoop.push([1, capYStops[i]]);
    for (let k = 4; k >= 1; k--) outerLoop.push([k / 5, 1712]);

    const capSeeds: Pt2[] = [];
    for (let si = 0; si < SORA_P3D_DOG_STROKES_HAIR_BACK_MM.length; si++) {
      const stroke = SORA_P3D_DOG_STROKES_HAIR_BACK_MM[si];
      for (let pi = 0; pi < stroke.length; pi += 3) {
        const [sxMm, syMm] = stroke[pi];
        if (syMm < 1442 || syMm > 1702 || sgn * sxMm < 4) continue;
        const uEst = clamp(1.0 - (Math.abs(sxMm) / 155) * 0.55, 0.36, 0.94);
        capSeeds.push([uEst, syMm]);
      }
    }
    const gradHair = extractPaintedGradientSeedsXY({
      spray: grids.sprays.hairBackHD,
      xLo: sgn < 0 ? -155 : 4,
      xHi: sgn < 0 ? -4 : 155,
      yLo: 1442,
      yHi: 1702,
      minGrad: 0.11,
      highGradSpacingMm: 13.5,
      lowGradSpacingMm: 28.0,
      maxPoints: 58,
    });
    for (const [gx, gy] of gradHair) {
      const uEst = clamp(1.0 - (Math.abs(gx) / 155) * 0.55, 0.36, 0.94);
      capSeeds.push([uEst, gy]);
    }
    capSeeds.push(
      [0.24, 1654], [0.28, 1582], [0.30, 1514], [0.52, 1632], [0.54, 1554], [0.50, 1480],
      [0.74, 1648], [0.76, 1572], [0.72, 1492],
    );

    const capMesh = triangulatePaintedDomain2D({
      outerLoop,
      interiorSeeds: capSeeds,
      minSeedDist: 13.0,
      minBoundaryMargin: 8.0,
      metricScale: [240, 1],
    });

    const outLifted = capMesh.pts.map(([u, y]) => evalHalfBobCap(sgn, u, y, false));
    const inLifted = capMesh.pts.map(([u, y]) => evalHalfBobCap(sgn, u, y, true));

    for (let ti = 0; ti < capMesh.tris.length; ti++) {
      const [ia, ib, ic] = capMesh.tris[ti];
      const oA = outLifted[ia];
      const oB = outLifted[ib];
      const oC = outLifted[ic];
      if (sgn === 1) c.pushTri(oA, oB, oC, GRP_CROWN);
      else c.pushTri(oA, oC, oB, GRP_CROWN);

      const iA = inLifted[ia];
      const iB = inLifted[ib];
      const iC = inLifted[ic];
      if (sgn === 1) c.pushTri(iA, iC, iB, GRP_LINER);
      else c.pushTri(iA, iB, iC, GRP_LINER);
    }

    // Close top crown swirl to `y = 1712`
    for (let k = 0; k < 5; k++) {
      const u0 = k / 5;
      const u1 = (k + 1) / 5;
      c.pushTri(crownApexOut, evalHalfBobCap(sgn, u0, 1712, false), evalHalfBobCap(sgn, u1, 1712, false), GRP_CROWN, [0, 1, 0]);
      c.pushTri(crownApexIn, evalHalfBobCap(sgn, u1, 1712, true), evalHalfBobCap(sgn, u0, 1712, true), GRP_LINER, [0, -1, 0]);
    }
    for (let i = 1; i < capYStops.length - 1; i++) {
      c.pushQuad(
        evalHalfBobCap(sgn, 0, capYStops[i], false),
        evalHalfBobCap(sgn, 0, capYStops[i + 1], false),
        evalHalfBobCap(sgn, 0, capYStops[i + 1], true),
        evalHalfBobCap(sgn, 0, capYStops[i], true),
        GRP_LINER,
        [-sgn * 0.3, 0, 1],
      );
    }
    for (let k = 0; k < 5; k++) {
      const u0 = k / 5;
      const u1 = (k + 1) / 5;
      c.pushQuad(
        evalHalfBobCap(sgn, u0, 1432, false),
        evalHalfBobCap(sgn, u1, 1432, false),
        evalHalfBobCap(sgn, u1, 1432, true),
        evalHalfBobCap(sgn, u0, 1432, true),
        GRP_LINER,
        [0, -1, 0],
      );
    }
  }

  // ── B. 9 LAYERED 3D BACK & NAPE FEATHERY BOB STRANDS (FITTED TO FULL ROUNDED OCCIPUT) ──
  const backAngles = [-0.92, -0.68, -0.46, -0.23, 0.0, 0.23, 0.46, 0.68, 0.92];
  for (let i = 0; i < backAngles.length; i++) {
    const u = backAngles[i];
    const absU = Math.abs(u);
    const xCrown = u * 52;
    const xMid = u * 130;
    const xLo = u * 116;
    const xTip = u * 88;
    const yTip = 1403 + (i % 2 === 0 ? 0 : 12) + absU * 14;
    const zMid = Math.min(evalSkullBackZ(xMid * 0.68, 1595) - 18, sampleHeadSideHairBackZ(1595) + 20 + absU * 24);
    const zLo = Math.min(evalSkullBackZ(xLo * 0.68, 1495) - 16, -106 + absU * 30);
    const zTip = -78 + absU * 28;

    appendPainted3DHairLock(c, {
      curve: [
        [xCrown * 0.45, 1729, -22],
        [xMid * 0.86, 1662, zMid * 0.86],
        [xMid, 1580, zMid - 5.0],
        [xLo, 1490, zLo],
        [xTip, yTip, zTip],
      ],
      outHint: [u * 0.75, 0.06, -1.0],
      halfWidthMm: 24.5,
      outerRidgeMm: 7.8,
      innerThickMm: 3.8,
      steps: 8,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });
  }

  // ── C. FLARED LATERAL BOB WINGS (TUCKED BEHIND SCULPTED 3D EAR!) + CHEEK SIDEBURN LOCKS ──
  for (const sgn of [-1, 1] as const) {
    appendPainted3DHairLock(c, {
      curve: [
        [sgn * 40, 1728, -8],
        [sgn * 108, 1668, -14],
        [sgn * 146, 1588, -26],
        [sgn * 158, 1522, -30],
        [sgn * 144, 1484, -34],
      ],
      outHint: [sgn * 1.0, 0.10, -0.14],
      halfWidthMm: 22.5,
      outerRidgeMm: 7.5,
      innerThickMm: 4.0,
      steps: 8,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });

    appendPainted3DHairLock(c, {
      curve: [
        [sgn * 44, 1724, -18],
        [sgn * 116, 1654, -38],
        [sgn * 148, 1570, -54],
        [sgn * 152, 1500, -58],
        [sgn * 132, 1454, -60],
      ],
      outHint: [sgn * 0.86, 0.06, -0.50],
      halfWidthMm: 23.0,
      outerRidgeMm: 7.2,
      innerThickMm: 3.8,
      steps: 8,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });

    appendPainted3DHairLock(c, {
      curve: [
        [sgn * 94, 1624, -22],
        [sgn * 128, 1560, -32],
        [sgn * 136, 1502, -36],
        [sgn * 118, 1456, -40],
      ],
      outHint: [sgn * 0.92, -0.05, -0.28],
      halfWidthMm: 17.5,
      outerRidgeMm: 5.8,
      innerThickMm: 3.2,
      steps: 7,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });

    // Slender cheek-framing inward-curving sideburn lock IN FRONT of ear (`Z = +20..+42 mm`)!
    appendPainted3DHairLock(c, {
      curve: [
        [sgn * 70, 1684, evalSkullFrontZ(sgn * 70, 1684) + 10],
        [sgn * 94, 1624, evalSkullFrontZ(sgn * 86, 1624) + 10],
        [sgn * 92, 1560, evalSkullFrontZ(sgn * 82, 1560) + 9],
        [sgn * 80, 1508, evalSkullFrontZ(sgn * 74, 1508) + 8],
        [sgn * 62, 1474, evalSkullFrontZ(sgn * 58, 1474) + 6],
      ],
      outHint: [sgn * 0.72, 0.04, 0.68],
      halfWidthMm: 13.5,
      outerRidgeMm: 5.4,
      innerThickMm: 2.8,
      steps: 8,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });
  }

  // ── D. ASYMMETRIC FRONT BANGS (FITTED TO WIDER ANIME FOREHEAD & GOLDEN-AMBER EYES) ──
  const bangs: Array<{
    curve: Vec3[];
    outHint: Vec3;
    hw: number;
    ridge: number;
    steps: number;
  }> = [
    {
      curve: [
        [2, 1728, evalSkullFrontZ(2, 1712) + 10],
        [11, 1682, evalSkullFrontZ(11, 1682) + 12],
        [12, 1636, evalSkullFrontZ(12, 1636) + 12],
        [2, 1596, evalSkullFrontZ(2, 1596) + 10],
        [-10, 1564, evalSkullFrontZ(-10, 1564) + 7],
      ],
      outHint: [0.04, 0.14, 1.0],
      hw: 20.0,
      ridge: 6.8,
      steps: 8,
    },
    {
      curve: [
        [-16, 1724, evalSkullFrontZ(-16, 1710) + 10],
        [-30, 1678, evalSkullFrontZ(-30, 1678) + 11.5],
        [-40, 1632, evalSkullFrontZ(-40, 1632) + 11.0],
        [-49, 1598, evalSkullFrontZ(-49, 1598) + 9.2],
        [-56, 1575, evalSkullFrontZ(-56, 1575) + 6.5],
      ],
      outHint: [-0.24, 0.14, 0.96],
      hw: 17.5,
      ridge: 6.2,
      steps: 8,
    },
    {
      curve: [
        [-40, 1718, evalSkullFrontZ(-40, 1706) + 10],
        [-62, 1674, evalSkullFrontZ(-62, 1674) + 11.0],
        [-78, 1628, evalSkullFrontZ(-74, 1628) + 10.5],
        [-85, 1586, evalSkullFrontZ(-78, 1586) + 8.0],
      ],
      outHint: [-0.46, 0.14, 0.88],
      hw: 17.0,
      ridge: 5.8,
      steps: 7,
    },
    {
      curve: [
        [18, 1722, evalSkullFrontZ(18, 1710) + 10],
        [31, 1680, evalSkullFrontZ(31, 1680) + 11.2],
        [34, 1638, evalSkullFrontZ(34, 1638) + 10.0],
        [27, 1604, evalSkullFrontZ(27, 1604) + 7.2],
      ],
      outHint: [0.18, 0.14, 0.97],
      hw: 12.0,
      ridge: 5.2,
      steps: 7,
    },
    {
      curve: [
        [40, 1718, evalSkullFrontZ(40, 1706) + 10],
        [66, 1680, evalSkullFrontZ(66, 1680) + 11.0],
        [84, 1636, evalSkullFrontZ(78, 1636) + 10.8],
        [90, 1584, evalSkullFrontZ(80, 1584) + 8.0],
      ],
      outHint: [0.48, 0.14, 0.86],
      hw: 17.5,
      ridge: 6.2,
      steps: 7,
    },
  ];
  for (const bg of bangs) {
    appendPainted3DHairLock(c, {
      curve: bg.curve,
      outHint: bg.outHint,
      halfWidthMm: bg.hw,
      outerRidgeMm: bg.ridge,
      innerThickMm: 2.8,
      steps: bg.steps,
      grpOuterL: GRP_STRAND_L,
      grpOuterR: GRP_STRAND_R,
      grpInner: GRP_LINER,
    });
  }

  return c.tris;
}

// ============================================================================
// 10. CEL-PAINTERLY / FORTICHE MATERIAL (ZERO RUBBERY PBR BALLOON SHADING)
// ============================================================================
interface SoraV12ShaderUniforms {
  uKeyLightDir: { value: THREE.Vector3 };
  uShadowStrength: { value: number };
  uCelMode: { value: number };
  uIsHair: { value: number };
  uIsSkin: { value: number };
}

function createSoraV12CelPainterlyMaterial(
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

  const customUniforms: SoraV12ShaderUniforms = {
    uKeyLightDir: { value: new THREE.Vector3(-0.48, 0.52, 0.71).normalize() },
    uShadowStrength: { value: 1.05 },
    uCelMode: { value: 1.0 },
    uIsHair: { value: isHair ? 1.0 : 0.0 },
    uIsSkin: { value: isSkin ? 1.0 : 0.0 },
  };
  mat.userData.v12Uniforms = customUniforms;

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
        varying vec3 vWorldNormalV12;
        varying vec3 vWorldPosV12;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.68, 1.0);`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosV12 = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalV12 = normalize(mat3(modelMatrix) * objectNormal);`,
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
        varying vec3 vWorldNormalV12;
        varying vec3 vWorldPosV12;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uCelMode > 0.5) {
          vec3 Nw = normalize(vWorldNormalV12);
          vec3 Lw = normalize(uKeyLightDir);
          vec3 Vw = normalize(cameraPosition - vWorldPosV12);
          float ndotl = dot(Nw, Lw);
          float aoTerm = mix(1.0, vVertexAO, 0.62);

          float celLit = smoothstep(-0.14, 0.18, ndotl + (aoTerm - 0.88) * 0.52);
          float terminator = smoothstep(-0.14, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.22, ndotl));

          vec3 purePaint = diffuseColor.rgb;
          vec3 skinShadowTint = vec3(0.81, 0.67, 0.66);
          vec3 clothHairShadowTint = vec3(0.68, 0.68, 0.78);
          vec3 shadowMult = mix(clothHairShadowTint, skinShadowTint, uIsSkin);
          float shadowDepth = clamp(uShadowStrength * 0.34, 0.10, 0.52);

          vec3 celShadowCol = purePaint * mix(vec3(1.0), shadowMult, shadowDepth * 1.62);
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

          gl_FragColor = vec4(celCol * mix(1.0, vVertexAO, 0.36), diffuseColor.a);
        } else {
          gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.70);
        }`,
      );
  };

  mat.customProgramCacheKey = () => `sora_pintura3d_v12_painted_cel_${layerId}`;
  return mat;
}

export function syncSoraPintura3DV12Lighting(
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
    const u = char.layers[id].material.userData.v12Uniforms as SoraV12ShaderUniforms | undefined;
    if (!u) continue;
    u.uKeyLightDir.value.set(lx, ly, lz).normalize();
    u.uShadowStrength.value = lighting.shadowStrength;
    u.uCelMode.value = celActive;
  }
}

export function applySoraPintura3DV12VisualMode(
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
    const u = mat.userData.v12Uniforms as SoraV12ShaderUniforms | undefined;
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
  char.inkLines.material.opacity = mode === 'dog' ? 0.90 : 0.40;
}

// ============================================================================
// 11. 80-BONE SKELETON, WEIGHTS & SKINNED 3D DoG INK LINES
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

    // Hip-safe arm boundary: wide 165 mm hips (`Y = 858..1045`) NEVER get pulled by arm bones!
    const armStart =
      yMm < 1060
        ? lerp(248, 182, smoothstep(820, 1060, yMm))
        : lerp(182, 118, smoothstep(1060, 1280, yMm));
    if (yMm > 750 && yMm < 1388 && ax > armStart) {
      const armW = smoothstep(armStart, armStart + 34, ax);
      bodyOut[0] = sgn;
      bodyOut[1] = armW;

      if (ax > 316 && yMm < 968) {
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
        if (bestDist < 22 && bestCurlT > 0.04) {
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

function computeSoraV12SkinWeightsMm(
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
  const b = (name: string) => boneMap[name] ?? 0;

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
        // Exact 1:1 skinning match at the welded neck collar `Y = SORA_V12_NECK_WELD_Y_MM = 1384.0 mm`
        const headT = smoothstep(SORA_V12_NECK_WELD_Y_MM + 2, 1438, yMm);
        const chestT = smoothstep(SORA_V12_NECK_WELD_Y_MM + 8, SORA_V12_NECK_WELD_Y_MM - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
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
      if (yMm >= SORA_V12_NECK_WELD_Y_MM - 2) {
        // Exact 1:1 skinning match with `headFace` at `Y = 1384.0 mm`
        const headT = smoothstep(SORA_V12_NECK_WELD_Y_MM + 2, 1438, yMm);
        const chestT = smoothstep(SORA_V12_NECK_WELD_Y_MM + 8, SORA_V12_NECK_WELD_Y_MM - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
      } else if (yMm >= 1265) {
        const t = smoothstep(1285, SORA_V12_NECK_WELD_Y_MM, yMm);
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

function buildSoraV12SkinnedDoGInkSystem(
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
          if (d2 > 18.0) continue;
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

  emitChains(SORA_P3D_DOG_STROKES_OUTFIT_MM, outfitFrontMap, true, 1.5, hexLin('#1a2338'));
  emitChains(SORA_P3D_DOG_STROKES_HAIR_FRONT_MM, hairFrontMap, true, 1.4, hexLin('#211a38'));
  emitChains(SORA_P3D_DOG_STROKES_HAIR_BACK_MM, hairBackMap, false, 1.4, hexLin('#211a38'));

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
  lineSegments.name = 'SoraPintura3DV12_DoGInk3D';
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
// 12. MASTER ASSEMBLER — SORA V1.2 PINTURA 3D (PAINT-SEEDED 360°, ZERO REGULAR GRID)
// ============================================================================
export function buildSoraPintura3DV12Character(): SoraPintura3DCharacter {
  const grids = getDecodedV12Grids();
  const boneLayout = buildSoraPintura3DBoneLayout();
  const { bones, boneIndexByName, restTransforms } = buildUniversal80BoneSkeleton(boneLayout);
  const skeleton = new THREE.Skeleton(bones);
  const rigAssigner = makeBodyRigAssigner(boneLayout);

  const skinBaseLin = hexLin(SORA_P3D_PALETTE.skinBase);
  const skinShadeLin = hexLin(SORA_P3D_PALETTE.skinShade);
  const tankBaseLin = hexLin(SORA_P3D_PALETTE.tankTopBase);
  const tankMidLin = hexLin(SORA_P3D_PALETTE.tankTopLit);
  const tankShadeLin = hexLin(SORA_P3D_PALETTE.tankTopShadow);
  const shortsBaseLin = hexLin(SORA_P3D_PALETTE.shortsBase);
  const shortsMidLin = hexLin(SORA_P3D_PALETTE.shortsStitch);
  const shortsShadeLin = hexLin(SORA_P3D_PALETTE.shortsShadow);
  const hairBaseLin = hexLin(SORA_P3D_PALETTE.hairBase);
  const hairShadeLin = hexLin(SORA_P3D_PALETTE.hairShadow);
  const hairLinerLin = hexLin(SORA_P3D_PALETTE.hairDeep);

  const zoneHead = hexLin('#fb7185');
  const zoneSkin = hexLin('#f0c8a8');
  const zoneTop = hexLin('#285ef2');
  const zoneShorts = hexLin('#304c7d');
  const zoneHair = hexLin('#7e6ba8');

  // ── LAYER 1: DEDICATED CALIBRATED SORA V1.2 HEAD, CLEAN FACE & WELDED NECK (`Y = 1384.0 mm`) ──
  const headRes = buildSoraV12CalibratedHeadAndNeck();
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

    const inf = sampleInfernoLinear(clamp01((zMm + 85) / 172));
    headDepth[i3] = inf[0];
    headDepth[i3 + 1] = inf[1];
    headDepth[i3 + 2] = inf[2];

    const ao = hEye ? clamp(hEye.getW(i), 0.72, 1.0) : 0.96;
    headZone[i3] = zoneHead[0] * ao;
    headZone[i3 + 1] = zoneHead[1] * ao;
    headZone[i3 + 2] = zoneHead[2] * ao;
  }

  // ── LAYER 2: PAINT-SEEDED 360° BODY SKIN (`bodySkin`) ──
  const bodyTris = buildSoraV12PaintedBodyMesh(boneLayout);
  const bodyBuilt = compilePaintedTrisToGeometry({
    tris: bodyTris,
    creaseAngleDeg: 58,
    zoneColorLin: zoneSkin,
    weldNeckCollar: true,
    assignRigAttribs: rigAssigner,
    evalColorAndAO: (xMm, yMm, zMm, _nx, ny, nz, grp) => {
      const dog = sampleByte01(grids.depths.bodyDressedDog, xMm, yMm);
      const isCollarBlend = yMm > 1358 && Math.abs(xMm) < 52;
      const sprayCol =
        nz > -0.10 && Math.abs(xMm) < 330 && yMm > 88 && !isCollarBlend
          ? sampleSprayLin(grids.sprays.bodySkinFront, xMm, yMm, skinBaseLin, true)
          : skinBaseLin;
      // Clean harmonized skin tone (blends 1:1 to `skinBaseLin` at neck collar `Y = 1384.0 mm`!)
      const sprayMix = isCollarBlend ? 0.0 : 0.24;
      let col = mixRgb(skinBaseLin, sprayCol, sprayMix);
      if (nz < -0.25) {
        col = mixRgb(col, skinShadeLin, smoothstep(-0.25, -0.92, nz) * 0.14);
      }
      // Subtle rosy warmth on fingertips & knuckles (`grp === 3` hand)
      if (grp === 3 && Math.abs(xMm) > 350) {
        col = mixRgb(col, [0.95, 0.72, 0.66], smoothstep(350, 412, Math.abs(xMm)) * 0.14);
      }
      const underBustAO =
        Math.exp(-Math.pow((yMm - 1186) / 14, 2)) *
        smoothstep(108, 22, Math.abs(xMm)) *
        smoothstep(-10, 56, zMm) *
        0.11;
      const underGluteAO =
        Math.exp(-Math.pow((yMm - 868) / 18, 2)) *
        smoothstep(145, 28, Math.abs(xMm)) *
        smoothstep(-10, -68, zMm) *
        0.10;
      const ao = isCollarBlend
        ? 0.96
        : clamp(0.96 + ny * 0.03 - underBustAO - underGluteAO, 0.78, 1.0);
      return { paintedLin: col, dog01: dog, ao };
    },
  });

  // ── LAYER 3: PAINT-SEEDED 360° CROPPED ROYAL-BLUE TANK TOP (`topOutfit`) ──
  const topTris = buildSoraV12PaintedTankTopMesh();
  const topBuilt = compilePaintedTrisToGeometry({
    tris: topTris,
    creaseAngleDeg: 44,
    zoneColorLin: zoneTop,
    evalColorAndAO: (xMm, yMm, _zMm, _nx, ny, nz, grp) => {
      if (grp === 11) {
        return { paintedLin: tankShadeLin, dog01: 0.72, ao: 0.78 };
      }
      const dog = sampleByte01(grids.depths.bodyDressedDog, xMm, yMm);
      const spray = sampleSprayLin(grids.sprays.tankTopFront, xMm, yMm, tankBaseLin, true);
      const isValidBlue = spray[2] > spray[0] * 1.18;
      let col = isValidBlue ? mixRgb(tankBaseLin, spray, 0.62) : tankBaseLin;
      if (nz < -0.20) {
        col = mixRgb(col, tankShadeLin, smoothstep(-0.20, -0.90, nz) * 0.34);
      } else if (ny > 0.25) {
        col = mixRgb(col, tankMidLin, smoothstep(0.25, 0.85, ny) * 0.16);
      }
      const ao = clamp(0.96 + ny * 0.03, 0.82, 1.0);
      return { paintedLin: col, dog01: dog, ao };
    },
  });

  // ── LAYER 4: PAINT-SEEDED 360° BIFURCATED DARK-NAVY DENIM SHORTS (`skirtOutfit`) ──
  const shortsTris = buildSoraV12PaintedShortsMesh();
  const shortsBuilt = compilePaintedTrisToGeometry({
    tris: shortsTris,
    creaseAngleDeg: 40,
    zoneColorLin: zoneShorts,
    evalColorAndAO: (xMm, yMm, _zMm, _nx, ny, nz, grp) => {
      if (grp === 22) {
        return { paintedLin: shortsShadeLin, dog01: 0.76, ao: 0.76 };
      }
      const dog = sampleByte01(grids.depths.bodyDressedDog, xMm, yMm);
      const spray = sampleSprayLin(grids.sprays.shortsFront, xMm, yMm, shortsBaseLin, true);
      const isValidNavy = spray[2] >= spray[0] * 0.90 && spray[0] < 0.28;
      let col = isValidNavy ? mixRgb(shortsBaseLin, spray, 0.54) : shortsBaseLin;
      if (grp === 21) {
        col = mixRgb(col, shortsMidLin, 0.24);
      } else if (grp === 23) {
        col = mixRgb(col, shortsMidLin, 0.16);
      } else if (nz < -0.25) {
        col = mixRgb(col, shortsShadeLin, smoothstep(-0.25, -0.92, nz) * 0.26);
      }
      const ao = clamp(0.95 + ny * 0.03, 0.80, 1.0);
      return { paintedLin: col, dog01: dog, ao };
    },
  });

  // ── LAYER 5: PAINT-SEEDED CRANIAL CAP + DARK LINER + 24 3D VOLUMETRIC HAIR LOCKS (`hair`) ──
  const hairTris = buildSoraV12PaintedBobHairMesh(headRes.evalSkullFrontZ, headRes.evalSkullBackZ);
  const hairBuilt = compilePaintedTrisToGeometry({
    tris: hairTris,
    creaseAngleDeg: 32,
    zoneColorLin: zoneHair,
    evalColorAndAO: (xMm, yMm, _zMm, _nx, ny, nz, grp) => {
      if (grp === 31) {
        return { paintedLin: hairLinerLin, dog01: 0.84, ao: 0.72 };
      }
      const sprayGrid = nz >= 0 ? grids.sprays.hairFrontHD : grids.sprays.hairBackHD;
      const spray = sampleSprayLin(sprayGrid, xMm, yMm, hairBaseLin, true);
      const isIndigo = spray[2] >= spray[1] * 0.82 && spray[0] < 0.45;
      let col = isIndigo ? mixRgb(hairBaseLin, spray, 0.56) : hairBaseLin;
      if (grp === 33) col = mixRgb(col, hairShadeLin, 0.14);
      if (yMm < 1472) col = mixRgb(col, hairShadeLin, smoothstep(1472, 1403, yMm) * 0.28);
      const ao = clamp(0.95 + ny * 0.04, 0.80, 1.0);
      return { paintedLin: col, dog01: 0.28, ao };
    },
  });

  const rawShells: Record<SoraPintura3DLayerId, BuiltPaintedShell> = {
    headFace: {
      geometry: headGeomMm,
      dogColors: headDog,
      depthColors: headDepth,
      zoneColors: headZone,
    },
    bodySkin: bodyBuilt,
    topOutfit: topBuilt,
    skirtOutfit: shortsBuilt,
    hair: hairBuilt,
  };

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
    rawSkins[id] = computeSoraV12SkinWeightsMm(rawShells[id].geometry, id, boneIndexByName);
  }

  const inkLines = buildSoraV12SkinnedDoGInkSystem(rawGeomsMm, rawSkins);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraPintura3DV12_Root';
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
    skinnedGeom.computeBoundingBox();
    skinnedGeom.computeBoundingSphere();

    const material = createSoraV12CelPainterlyMaterial(id);
    const triCount = srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(skinnedGeom, material);
    mesh.name = `SoraPintura3DV12_${id}`;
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
      totalTriangles: Math.round(totalTriangles),
      inkSegments: inkLines.segmentCount,
    },
    dispose,
  };
}
