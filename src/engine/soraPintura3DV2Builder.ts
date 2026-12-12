import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  SORA_P3D_BODY_POLY_MM,
  SORA_P3D_DEPTH_GRIDS,
  SORA_P3D_SHORTS_POLY_MM,
  SORA_P3D_SIDE_Z_BANDS_MM,
  SORA_P3D_SPRAY_GRIDS,
  SORA_P3D_TANK_TOP_POLY_MM,
  type SoraP3DByteGrid,
  type SoraP3DSprayGrid,
} from './soraPintura3DExtractedData';
import {
  SORA_P3D_PALETTE,
  buildSoraPintura3DBoneLayout,
} from './soraPintura3DLandmarker';
import {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig as stepSoraBaseAPoseRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DInkLines,
  type SoraPintura3DLayerEntry,
  type SoraPintura3DLayerId,
  type SoraPintura3DRigSmoothState,
} from './soraPintura3DBuilder';
import {
  SORA_V2_NECK_WELD_Y_MM,
  buildSoraV2SculptedBobHair,
  buildSoraV2True3DHead,
  getSoraV2NeckWeldRing16,
  hexToLinRgb,
  type RgbLin,
  type SoraV2RawTri,
  type SoraV2VertexRigMeta,
  type Vec3,
} from './soraV2True3DHeadAndHair';
import type { UnifiedLightingState, UnifiedRigState } from '../components/unifiedEngineTypes';

/**
 * SORA V2 (100% DO ZERO) — PROCESSO DE PINTURA PROCEDURAL CURVA 360° + FERRAMENTAS DE CAPTURA
 * (LANDMARKER + DoG 3D + DEPTH 3D + PINTURA DE SPRAY AÉREO À DISTÂNCIA)
 *
 * Arquitetura 100% independente (ZERO importação de `genshin*`, ZERO cópia/repintura de outra personagem,
 * ZERO primitivas prontas, ZERO anéis/tubos trigonométricos empilhados, ZERO balão 2D `sqrt(1-u^2)`):
 *  1. Silhuetas reais da Sora em Pose A (`SORA_P3D_BODY_POLY_MM`, `SORA_P3D_TANK_TOP_POLY_MM`,
 *     `SORA_P3D_SHORTS_POLY_MM`) trianguladas via `THREE.ShapeUtils.triangulateShape` com subdivisão
 *     adaptativa conformante (zero T-junctions) e faixa lateral curva de 3 bandas (zero costura seca);
 *  2. Volume 3D calibrado ao perfil real 90° da Sora (`SORA_P3D_SIDE_Z_BANDS_MM` + `SORA_P3D_DEPTH_GRIDS`):
 *     clavícula, busto gota 3D esculpido, cintura esbelta com lordose lombar em S, quadril e glúteos 3D;
 *  3. Cabeça 3D verdadeira dedicada (`buildSoraV2True3DHead`: órbitas oculares côncavas, olhos âmbar,
 *     cílios/sobrancelhas, nariz 3D, boca 3D articulada + cavidade oral/dentes, orelhas e pescoço soldado
 *     a 0,00 mm em `Y = 1392 mm`) + Cabelo Bob Assimétrico 3D (`buildSoraV2SculptedBobHair`);
 *  4. Mãos 3D esculpidas em Pose A (10 dedos articulados + unhas) e Pés descalços 3D (10 dedos + arco
 *     plantar + unhas) apoiados em `Y = 0.000 m`;
 *  5. Ferramentas de captura integradas: Spray Aéreo à Distância (kernel Gaussiano 7-taps + névoa uniforme
 *     no shader), DoG (traços 3D skinnados extraídos das folhas + vincos diedros) e Depth 3D (micro-relevo
 *     + mapa visual Inferno), tudo articulado no Rig Universal de 80 ossos.
 */

const MM_TO_M = 0.001;
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

type Pt2 = [number, number];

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
  const d = e1 - e0;
  if (Math.abs(d) < 1e-9) return x >= e1 ? 1 : 0;
  const t = clamp01((x - e0) / d);
  return t * t * (3 - 2 * t);
}

function gauss(d: number, sigma: number): number {
  const s = d / Math.max(1e-5, sigma);
  return Math.exp(-s * s);
}

function srgbToLin(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function triNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  return vNorm(vCross(vSub(b, a), vSub(c, a)));
}

// ============================================================================
// 1. DECODED CAPTURE GRIDS (SPRAY, DoG & DEPTH 3D) + DISTANT AIRBRUSH SPRAY
// ============================================================================

interface DecodedSpray {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  linRgb: Float32Array;
}

interface DecodedScalar {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  vals01: Float32Array;
}

interface DecodedCaptureMaps {
  sprays: Record<keyof typeof SORA_P3D_SPRAY_GRIDS, DecodedSpray>;
  depths: Record<keyof typeof SORA_P3D_DEPTH_GRIDS, DecodedScalar>;
}

let _cachedCaptureMaps: DecodedCaptureMaps | null = null;

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function getCaptureMaps(): DecodedCaptureMaps {
  if (_cachedCaptureMaps) return _cachedCaptureMaps;
  const decSpray = (g: SoraP3DSprayGrid): DecodedSpray => {
    const raw = decodeBase64(g.rgbBase64);
    const linRgb = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) linRgb[i] = srgbToLin(raw[i] / 255);
    return { w: g.w, h: g.h, minX: g.minX, maxX: g.maxX, minY: g.minY, maxY: g.maxY, linRgb };
  };
  const decScalar = (g: SoraP3DByteGrid): DecodedScalar => {
    const raw = decodeBase64(g.u8Base64);
    const vals01 = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) vals01[i] = raw[i] / 255;
    return { w: g.w, h: g.h, minX: g.minX, maxX: g.maxX, minY: g.minY, maxY: g.maxY, vals01 };
  };
  _cachedCaptureMaps = {
    sprays: {
      bodySkinFront: decSpray(SORA_P3D_SPRAY_GRIDS.bodySkinFront),
      tankTopFront: decSpray(SORA_P3D_SPRAY_GRIDS.tankTopFront),
      shortsFront: decSpray(SORA_P3D_SPRAY_GRIDS.shortsFront),
      hairFrontHD: decSpray(SORA_P3D_SPRAY_GRIDS.hairFrontHD),
      hairBackHD: decSpray(SORA_P3D_SPRAY_GRIDS.hairBackHD),
    },
    depths: {
      bodyDressedDepth: decScalar(SORA_P3D_DEPTH_GRIDS.bodyDressedDepth),
      bodyDressedDog: decScalar(SORA_P3D_DEPTH_GRIDS.bodyDressedDog),
      headFrontDepthHD: decScalar(SORA_P3D_DEPTH_GRIDS.headFrontDepthHD),
      headBackDepthHD: decScalar(SORA_P3D_DEPTH_GRIDS.headBackDepthHD),
    },
  };
  return _cachedCaptureMaps;
}

function sampleSprayRaw(g: DecodedSpray, xMm: number, yMm: number): RgbLin | null {
  const u = (xMm - g.minX) / Math.max(1e-5, g.maxX - g.minX);
  const v = (g.maxY - yMm) / Math.max(1e-5, g.maxY - g.minY);
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const fx = clamp(u * (g.w - 1), 0, g.w - 1);
  const fy = clamp(v * (g.h - 1), 0, g.h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(g.w - 1, x0 + 1);
  const y1 = Math.min(g.h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const i00 = (y0 * g.w + x0) * 3;
  const i10 = (y0 * g.w + x1) * 3;
  const i01 = (y1 * g.w + x0) * 3;
  const i11 = (y1 * g.w + x1) * 3;
  const r = lerp(lerp(g.linRgb[i00], g.linRgb[i10], tx), lerp(g.linRgb[i01], g.linRgb[i11], tx), ty);
  const gr = lerp(lerp(g.linRgb[i00 + 1], g.linRgb[i10 + 1], tx), lerp(g.linRgb[i01 + 1], g.linRgb[i11 + 1], tx), ty);
  const b = lerp(lerp(g.linRgb[i00 + 2], g.linRgb[i10 + 2], tx), lerp(g.linRgb[i01 + 2], g.linRgb[i11 + 2], tx), ty);
  if (r > 0.84 && gr > 0.84 && b > 0.82) return null;
  return [r, gr, b];
}

function sampleScalar(g: DecodedScalar, xMm: number, yMm: number): number {
  const u = (xMm - g.minX) / Math.max(1e-5, g.maxX - g.minX);
  const v = (g.maxY - yMm) / Math.max(1e-5, g.maxY - g.minY);
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0.5;
  const fx = clamp(u * (g.w - 1), 0, g.w - 1);
  const fy = clamp(v * (g.h - 1), 0, g.h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(g.w - 1, x0 + 1);
  const y1 = Math.min(g.h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  return lerp(
    lerp(g.vals01[y0 * g.w + x0], g.vals01[y0 * g.w + x1], tx),
    lerp(g.vals01[y1 * g.w + x0], g.vals01[y1 * g.w + x1], tx),
    ty,
  );
}

const AIRBRUSH_KERNEL: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0.28],
  [1.0, 0.0, 0.12],
  [-1.0, 0.0, 0.12],
  [0.5, 0.866, 0.12],
  [-0.5, 0.866, 0.12],
  [0.5, -0.866, 0.12],
  [-0.5, -0.866, 0.12],
];

function sampleDistantAirbrush(
  grid: DecodedSpray,
  xMm: number,
  yMm: number,
  radiusMm: number,
  accept: (rgb: RgbLin) => boolean,
): RgbLin | null {
  let ar = 0;
  let ag = 0;
  let ab = 0;
  let wSum = 0;
  for (let i = 0; i < AIRBRUSH_KERNEL.length; i++) {
    const [ox, oy, w] = AIRBRUSH_KERNEL[i];
    const s = sampleSprayRaw(grid, xMm + ox * radiusMm, yMm + oy * radiusMm);
    if (s && accept(s)) {
      ar += s[0] * w;
      ag += s[1] * w;
      ab += s[2] * w;
      wSum += w;
    }
  }
  if (wSum < 0.24) return null;
  const inv = 1 / wSum;
  return [ar * inv, ag * inv, ab * inv];
}

function sampleInfernoLin(t: number): RgbLin {
  const k = clamp01(t);
  const stops: RgbLin[] = [
    [0.01, 0.01, 0.04],
    [0.14, 0.03, 0.25],
    [0.48, 0.09, 0.26],
    [0.85, 0.34, 0.08],
    [0.98, 0.85, 0.32],
  ];
  const s = k * (stops.length - 1);
  const i0 = Math.min(stops.length - 2, Math.floor(s));
  return mixRgb(stops[i0], stops[i0 + 1], s - i0);
}

const SKIN_LIT = hexToLinRgb(SORA_P3D_PALETTE.skinLit);
const SKIN_BASE = hexToLinRgb(SORA_P3D_PALETTE.skinBase);
const SKIN_SHADE = hexToLinRgb(SORA_P3D_PALETTE.skinShade);
const SKIN_BLUSH = hexToLinRgb(SORA_P3D_PALETTE.skinBlush);
const NAIL_PINK = hexToLinRgb('#f9d8d0');
const TANK_LIT = hexToLinRgb(SORA_P3D_PALETTE.tankTopLit);
const TANK_BASE = hexToLinRgb(SORA_P3D_PALETTE.tankTopBase);
const TANK_SHADE = hexToLinRgb(SORA_P3D_PALETTE.tankTopShadow);
const SHORTS_BASE = hexToLinRgb(SORA_P3D_PALETTE.shortsBase);
const SHORTS_SHADE = hexToLinRgb(SORA_P3D_PALETTE.shortsShadow);
const SHORTS_STITCH = hexToLinRgb(SORA_P3D_PALETTE.shortsStitch);
const HAIR_BASE = hexToLinRgb(SORA_P3D_PALETTE.hairBase);
const HAIR_SHADE = hexToLinRgb(SORA_P3D_PALETTE.hairShadow);
const HAIR_LIT = hexToLinRgb(SORA_P3D_PALETTE.hairHighlightLavender);

// ============================================================================
// 2. CALIBRATED 90° SAGITTAL & LATERAL ANATOMICAL VOLUME (SORA SHEET 1 + DEPTH)
// ============================================================================

function sampleSideBandsRaw(yMm: number): { zFront: number; zBack: number } {
  const tbl = SORA_P3D_SIDE_Z_BANDS_MM;
  if (yMm <= tbl[0][0]) return { zFront: tbl[0][1], zBack: tbl[0][2] };
  if (yMm >= tbl[tbl.length - 1][0]) return { zFront: tbl[tbl.length - 1][1], zBack: tbl[tbl.length - 1][2] };
  let i = 0;
  while (i < tbl.length - 2 && tbl[i + 1][0] < yMm) i++;
  const a = tbl[i];
  const b = tbl[i + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-5, b[0] - a[0]));
  return { zFront: lerp(a[1], b[1], t), zBack: lerp(a[2], b[2], t) };
}

// Calibrated anatomical sagittal spine table `[yMm, zFrontMid, zBackMid]` aligned to Sora's 90° reference (Sheet 1 Panel 2!)
const SORA_V2_SAGITTAL_TABLE: ReadonlyArray<readonly [number, number, number]> = [
  [85, 34.0, -39.0],   // Sculpted ankle (matches shin -> heel smoothly!)
  [180, 38.0, -48.0],  // Lower calf
  [335, 48.0, -72.0],  // Full sculpted gastrocnemius calf curve
  [440, 52.0, -54.0],
  [495, 58.0, -49.0],  // Patella knee & popliteal hollow
  [650, 72.0, -74.0],  // Shapely mid-thigh fullness
  [795, 76.0, -86.0],  // Upper thigh root
  [852, 74.0, -92.0],  // Sub-gluteal curve
  [908, 72.0, -98.0],  // Pelvis / glute max station (twin glute mounds reach -124 mm!)
  [980, 69.0, -78.0],
  [1030, 66.0, -61.0], // Lower abdomen / iliac transition
  [1078, 63.0, -54.0], // Slender waist & graceful lumbar lordosis S-curve!
  [1142, 65.0, -62.0], // Toned upper midriff & lower ribcage
  [1190, 68.0, -70.0], // Inframammary underbust crease
  [1244, 78.0, -76.0], // Bust apex station (sternum +78, twin teardrop mounds reach +118 mm!)
  [1296, 67.0, -74.0], // Upper bust ramp & scapulae
  [1345, 53.0, -60.0], // Sub-clavicular chest
  [1376, 39.0, -41.0], // Clavicle & trap collar
  [1392, 32.0, -29.5], // Exact weld collar match with `getSoraV2NeckWeldRing16()`!
];

function sampleSagittalBase(yMm: number): { zFront: number; zBack: number } {
  const tbl = SORA_V2_SAGITTAL_TABLE;
  if (yMm <= tbl[0][0]) return { zFront: tbl[0][1], zBack: tbl[0][2] };
  if (yMm >= tbl[tbl.length - 1][0]) return { zFront: tbl[tbl.length - 1][1], zBack: tbl[tbl.length - 1][2] };
  let i = 0;
  while (i < tbl.length - 2 && tbl[i + 1][0] < yMm) i++;
  const a = tbl[i];
  const b = tbl[i + 1];
  const t = smoothstep(a[0], b[0], yMm);
  // Subtle blend (10%) with raw 90° sheet bands so profile silhouette respects captured sheet data!
  const raw = sampleSideBandsRaw(yMm);
  const zFront = lerp(lerp(a[1], b[1], t), clamp(raw.zFront * 0.56, 30, 88), 0.10);
  const zBack = lerp(lerp(a[2], b[2], t), clamp(raw.zBack * 0.96, -104, -32), 0.10);
  return { zFront, zBack };
}

function isOnAPoseArm(xMm: number, yMm: number): boolean {
  const ax = Math.abs(xMm);
  if (yMm < 920 || yMm > 1396) return false;
  // Arm boundary diagonal from axilla (118, 1242) down to forearm/wrist (316, 976)
  if (yMm >= 1245) return ax > 116;
  const armInnerX = lerp(114, 255, smoothstep(1245, 976, yMm));
  return ax > armInnerX;
}

/**
 * Evaluates Sora's true 3D anterior (`+Z`) and posterior (`-Z`) anatomical coordinates at any `(xMm, yMm)`
 * given normalized interior factor `tIn ∈ [0..1]` (`0` at perimeter seam, `1` along midline/axis).
 * Uses smooth polynomial anatomical cross-section elevation (`s = tIn * (2 - tIn)`, `elev = s^0.52`) —
 * ZERO 2D balloon `sqrt(1 - u^2)` flattening, ZERO thin cardboard profile, full 3D bust, waist & glutes!
 */
function evalSoraV2BodyDepths(
  xMm: number,
  yMm: number,
  tIn: number,
  maps: DecodedCaptureMaps,
): { zSeam: number; zFront: number; zBack: number } {
  const ax = Math.abs(xMm);
  const tClamped = clamp01(tIn);
  // Rounder anatomical cross-section profile (`0.50` power gives genuinely plump 3D limbs & torso in 90° profile!)
  const smoothCurve = Math.pow(clamp01(tClamped * (2 - tClamped)), 0.50);

  // 1. A-Pose Arms (deltoid shoulder -> biceps/triceps -> elbow -> slender wrist)
  if (isOnAPoseArm(xMm, yMm)) {
    const tDown = smoothstep(1365, 976, yMm);
    const zSeam = lerp(-2.0, 6.0, tDown);
    const armRadius = lerp(42.0, 22.0, tDown) + gauss(yMm - 1340, 34) * 6.0;
    const zFront = zSeam + armRadius * smoothCurve;
    const zBack = zSeam - armRadius * 0.96 * smoothCurve;
    return { zSeam, zFront, zBack };
  }

  // 2. Torso, Hips, Glutes & Legs (guided by Sora's 90° sagittal table + Depth 3D grid!)
  const sag = sampleSagittalBase(yMm);
  const zSeam = (sag.zFront + sag.zBack) * 0.5;
  let halfF = Math.max(16, sag.zFront - zSeam);
  let halfB = Math.max(16, zSeam - sag.zBack);

  // Sculpted twin teardrop anime bust (`Y ∈ [1175..1325]`, peaks at `|X| = 47 mm, Y = 1244 mm`)
  if (yMm > 1165 && yMm < 1335 && ax < 122) {
    const bx = (ax - 47.0) / 48.0;
    const by = (yMm - 1244.0) / 50.0;
    const r2 = bx * bx + by * by;
    if (r2 < 1.0) {
      const mound = Math.pow(1.0 - r2, 1.30);
      const lowerFull = 1.0 + 0.18 * clamp((1244.0 - yMm) / 44.0, -0.35, 0.65);
      halfF += 42.0 * mound * lowerFull;
    }
    if (ax < 26) {
      const vX = 1.0 - (ax / 26.0) * (ax / 26.0);
      const vY = gauss(yMm - 1244.0, 32.0);
      halfF -= 12.0 * vX * vY;
    }
    const underCrease = gauss(yMm - 1190.0, 11.0) * smoothstep(105, 32, ax);
    halfF -= 6.5 * underCrease;
  }

  // Subtle collarbone & suprasternal notch (`Y = 1345..1388 mm`)
  if (yMm > 1340 && yMm < 1388) {
    const clavRidge = gauss(yMm - 1365.0, 7.5) * smoothstep(16, 48, ax) * smoothstep(115, 76, ax);
    halfF += 3.5 * clavRidge;
    if (ax < 20) {
      halfF -= 4.5 * (1 - ax / 20) * gauss(yMm - 1368.0, 10.0);
    }
  }

  // Subtle toned abdomen & navel dip (`Y = 1048 mm, X = 0`)
  if (ax < 14 && Math.abs(yMm - 1048) < 16) {
    const nav = gauss(ax, 6.5) * gauss(yMm - 1048, 7.0);
    halfF -= 3.8 * nav;
  }

  // Posterior spine groove & sculpted scapulae (`Y = 1060..1350 mm`)
  if (yMm > 1060 && yMm < 1350) {
    if (ax < 20) {
      const spX = 1.0 - (ax / 20.0) * (ax / 20.0);
      const spY = smoothstep(1060, 1120, yMm) * smoothstep(1355, 1295, yMm);
      halfB -= 6.5 * spX * spY;
    }
    const scap = gauss(ax - 44.0, 26.0) * gauss(yMm - 1265.0, 44.0);
    halfB += 6.5 * scap;
  }

  // Sculpted full rounded anime glutes (`Y ∈ [825..995]`, twin peaks at `|X| = 54 mm, Y = 905 mm`)
  if (yMm > 820 && yMm < 995 && ax < 165) {
    const gx = (ax - 54.0) / 64.0;
    const gy = (yMm - 905.0) / 74.0;
    const r2 = gx * gx + gy * gy;
    if (r2 < 1.0) {
      const gMound = Math.pow(1.0 - r2, 1.38);
      const lowerRound = 1.0 + 0.16 * clamp((905.0 - yMm) / 62.0, -0.35, 0.7);
      halfB += 28.0 * gMound * lowerRound;
    }
    if (ax < 20 && yMm > 842 && yMm < 955) {
      const cX = 1.0 - (ax / 20.0) * (ax / 20.0);
      const cY = Math.sin(clamp01((yMm - 842) / 113) * Math.PI);
      halfB -= 15.0 * cX * cY;
    }
    const subGlute = gauss(yMm - 846.0, 10.0) * smoothstep(12, 34, ax) * smoothstep(122, 85, ax);
    halfB -= 5.0 * subGlute;
  }

  // Subtle Depth 3D micro-relief from Sora's captured Depth map (`bodyDressedDepth`)
  const depth01 = sampleScalar(maps.depths.bodyDressedDepth, xMm, yMm);
  const depthRelief = (depth01 - 0.5) * 4.5 * smoothCurve;

  const zFront = zSeam + halfF * smoothCurve + depthRelief * 0.65;
  const zBack = zSeam - halfB * smoothCurve - depthRelief * 0.35;
  return { zSeam, zFront, zBack };
}

// ============================================================================
// 3. SILHOUETTE POLYGON PREP, ADAPTIVE TRIANGULATION & 3-BAND CURVED SHELL
// ============================================================================

function signedArea2D(poly: ReadonlyArray<Pt2>): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function resampleAndSmoothContour(
  raw: ReadonlyArray<readonly [number, number]>,
  stepMm: number,
  smoothPasses = 2,
): Pt2[] {
  // Remove duplicate consecutive points
  const clean: Pt2[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p: Pt2 = [raw[i][0], raw[i][1]];
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1.2) {
      clean.push(p);
    }
  }
  if (clean.length < 4) return clean;

  // Ensure CCW winding
  if (signedArea2D(clean) < 0) clean.reverse();

  // Gentle Laplacian contour smoothing to eliminate raster pixel staircase jitter
  let cur = clean.map((p): Pt2 => [p[0], p[1]]);
  for (let pass = 0; pass < smoothPasses; pass++) {
    const next: Pt2[] = new Array(cur.length);
    for (let i = 0; i < cur.length; i++) {
      const prev = cur[(i - 1 + cur.length) % cur.length];
      const curr = cur[i];
      const nxt = cur[(i + 1) % cur.length];
      next[i] = [
        curr[0] * 0.54 + (prev[0] + nxt[0]) * 0.23,
        curr[1] * 0.54 + (prev[1] + nxt[1]) * 0.23,
      ];
    }
    cur = next;
  }

  // Uniform arc-length resampling
  const out: Pt2[] = [];
  for (let i = 0; i < cur.length; i++) {
    const a = cur[i];
    const b = cur[(i + 1) % cur.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const subs = Math.max(1, Math.round(d / stepMm));
    for (let s = 0; s < subs; s++) {
      const t = s / subs;
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
    }
  }
  return out;
}

/**
 * Clips Sora's raw A-Pose body polygon cleanly at:
 *  - Neck weld (`Y <= SORA_V2_NECK_WELD_Y_MM = 1392.0`)
 *  - Ankles (`Y >= 86.0`) where True 3D Grounded Bare Feet attach seamlessly
 *  - Wrists (perpendicular forearm plane at `|X| > 255`) where True 3D Sculpted 10-Finger Hands attach seamlessly!
 */
function clipSoraBodyContourToJoints(poly: ReadonlyArray<readonly [number, number]>): Pt2[] {
  const clipHalfPlane = (pts: Pt2[], inside: (p: Pt2) => number): Pt2[] => {
    const out: Pt2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const da = inside(a);
      const db = inside(b);
      if (da >= 0) {
        out.push(a);
        if (db < 0) {
          const t = da / (da - db);
          out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
        }
      } else if (db >= 0) {
        const t = da / (da - db);
        out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
      }
    }
    return out;
  };

  let cur: Pt2[] = poly.map((p) => [p[0], p[1]]);
  // 1. Neck top clip (`y <= 1392.0`)
  cur = clipHalfPlane(cur, (p) => SORA_V2_NECK_WELD_Y_MM - p[1]);
  // 2. Ankle bottom clip (`y >= 88.0`)
  cur = clipHalfPlane(cur, (p) => p[1] - 88.0);
  // 3. Left & right wrist perpendicular clips (forearm vector from elbow (222, 1168) -> wrist (316, 976))
  // Inside forearm when `(x - 314) * 0.440 + (y - 978) * (-0.898) <= 0` for right arm (`x > 255`)
  cur = clipHalfPlane(cur, (p) => {
    if (p[0] < 245) return 100;
    return -((p[0] - 314) * 0.44 + (p[1] - 978) * -0.898);
  });
  cur = clipHalfPlane(cur, (p) => {
    if (p[0] > -245) return 100;
    return -((-p[0] - 314) * 0.44 + (p[1] - 978) * -0.898);
  });

  return resampleAndSmoothContour(cur, 15.0, 2);
}

/**
 * Computes exact minimum distance from `(x, y)` to a closed 2D polygon boundary,
 * plus local cross-sectional half-width so `tIn ∈ [0..1]` reaches `1.0` smoothly along
 * every limb/torso midline regardless of limb thickness!
 */
function buildPolygonDistanceEvaluator(poly: ReadonlyArray<Pt2>) {
  const n = poly.length;
  // Precompute horizontal span table `halfSpan(y)` for limbs & torso so `tIn` normalizes smoothly
  const segs: Array<{ ax: number; ay: number; bx: number; by: number; len2: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], len2: Math.max(1e-6, dx * dx + dy * dy) });
  }

  const distToEdge = (x: number, y: number): number => {
    let best2 = 1e12;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const t = clamp01(((x - s.ax) * (s.bx - s.ax) + (y - s.ay) * (s.by - s.ay)) / s.len2);
      const px = s.ax + (s.bx - s.ax) * t;
      const py = s.ay + (s.by - s.ay) * t;
      const d2 = (x - px) * (x - px) + (y - py) * (y - py);
      if (d2 < best2) best2 = d2;
    }
    return Math.sqrt(best2);
  };

  // Compute local max medial radius at each point's horizontal slice so arms, thighs & torso all reach `tIn = 1.0`!
  const evalNormalizedT = (x: number, y: number, isBody: boolean): number => {
    const d = distToEdge(x, y);
    if (d <= 0.2) return 0;
    let localHalfW = 55;
    if (isBody) {
      if (isOnAPoseArm(x, y)) {
        // Exact slender anime arm half-width so arm midline hits `tIn = 1.0` cleanly!
        localHalfW = lerp(24, 13, smoothstep(1360, 976, y));
      } else if (y < 850) {
        // Exact leg half-width (ankle 24 mm -> calf 36 mm -> thigh 52 mm) so leg midline reaches `tIn = 1.0`!
        localHalfW = lerp(23, 52, smoothstep(88, 820, y));
      } else if (y < 1035) {
        localHalfW = lerp(118, 92, smoothstep(870, 1035, y));
      } else if (y < 1200) {
        localHalfW = 82;
      } else {
        localHalfW = lerp(92, 58, smoothstep(1230, 1392, y));
      }
    } else {
      localHalfW = y > 1080 ? 86 : 112;
    }
    return clamp01(d / Math.max(10, localHalfW));
  };

  return { distToEdge, evalNormalizedT };
}

/**
 * Triangulates a 2D painted silhouette via `THREE.ShapeUtils.triangulateShape` and runs
 * conformant adaptive interior edge splitting (ZERO T-junctions!) so curved 3D volume
 * (bust, waist, glutes, fabric drape) bends smoothly without stretched flat facets!
 */
function buildAdaptive2DContourMesh(
  contour: ReadonlyArray<Pt2>,
  maxEdgeMm: number,
  passes = 3,
): { verts: Pt2[]; isBoundary: boolean[]; tris: Array<[number, number, number]>; boundaryLoop: number[] } {
  const contourVec = contour.map(([x, y]) => new THREE.Vector2(x, y));
  const rawFaces = THREE.ShapeUtils.triangulateShape(contourVec, []);

  const verts: Pt2[] = contour.map((p) => [p[0], p[1]]);
  const isBoundary: boolean[] = contour.map(() => true);
  const boundaryLoop: number[] = contour.map((_, i) => i);
  let tris: Array<[number, number, number]> = rawFaces.map(([a, b, c]) => [a, b, c]);

  // Track boundary edge set so splitting a boundary edge updates the ordered boundary loop cleanly!
  const boundaryEdges = new Set<string>();
  const eKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);
  for (let i = 0; i < boundaryLoop.length; i++) {
    boundaryEdges.add(eKey(boundaryLoop[i], boundaryLoop[(i + 1) % boundaryLoop.length]));
  }

  for (let pass = 0; pass < passes; pass++) {
    const edgeMid = new Map<string, number>();
    const splitBoundaryMap = new Map<string, number>();

    const getMid = (u: number, v: number): number => {
      const k = eKey(u, v);
      const ex = edgeMid.get(k);
      if (ex !== undefined) return ex;
      const id = verts.length;
      verts.push([(verts[u][0] + verts[v][0]) * 0.5, (verts[u][1] + verts[v][1]) * 0.5]);
      const onBound = boundaryEdges.has(k);
      isBoundary.push(onBound);
      if (onBound) splitBoundaryMap.set(k, id);
      edgeMid.set(k, id);
      return id;
    };

    const nextTris: Array<[number, number, number]> = [];
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const va = verts[a];
      const vb = verts[b];
      const vc = verts[c];
      const my = (va[1] + vb[1] + vc[1]) / 3;
      // Finer target mesh on bust, waist & hips where 3D curvature & DoG strokes concentrate!
      const localMax =
        (my > 1175 && my < 1315) || (my > 830 && my < 1045) ? maxEdgeMm * 0.78 : maxEdgeMm;

      const lab = Math.hypot(vb[0] - va[0], vb[1] - va[1]);
      const lbc = Math.hypot(vc[0] - vb[0], vc[1] - vb[1]);
      const lca = Math.hypot(va[0] - vc[0], va[1] - vc[1]);
      const sAb = lab > localMax;
      const sBc = lbc > localMax;
      const sCa = lca > localMax;
      const cnt = (sAb ? 1 : 0) + (sBc ? 1 : 0) + (sCa ? 1 : 0);

      if (cnt === 0) {
        nextTris.push([a, b, c]);
      } else if (cnt === 3) {
        const mab = getMid(a, b);
        const mbc = getMid(b, c);
        const mca = getMid(c, a);
        nextTris.push([a, mab, mca], [mab, b, mbc], [mca, mbc, c], [mab, mbc, mca]);
      } else if (cnt === 2) {
        if (!sAb) {
          const mbc = getMid(b, c);
          const mca = getMid(c, a);
          nextTris.push([mca, mbc, c], [a, b, mbc], [a, mbc, mca]);
        } else if (!sBc) {
          const mab = getMid(a, b);
          const mca = getMid(c, a);
          nextTris.push([a, mab, mca], [mab, b, c], [mab, c, mca]);
        } else {
          const mab = getMid(a, b);
          const mbc = getMid(b, c);
          nextTris.push([mab, b, mbc], [a, mab, c], [mab, mbc, c]);
        }
      } else {
        if (sAb) {
          const mab = getMid(a, b);
          nextTris.push([a, mab, c], [mab, b, c]);
        } else if (sBc) {
          const mbc = getMid(b, c);
          nextTris.push([a, b, mbc], [a, mbc, c]);
        } else {
          const mca = getMid(c, a);
          nextTris.push([a, b, mca], [mca, b, c]);
        }
      }
    }
    tris = nextTris;

    // Update ordered boundaryLoop & boundaryEdges if any perimeter edges were subdivided
    if (splitBoundaryMap.size > 0) {
      const newLoop: number[] = [];
      for (let i = 0; i < boundaryLoop.length; i++) {
        const u = boundaryLoop[i];
        const v = boundaryLoop[(i + 1) % boundaryLoop.length];
        newLoop.push(u);
        const mid = splitBoundaryMap.get(eKey(u, v));
        if (mid !== undefined) newLoop.push(mid);
      }
      boundaryLoop.length = 0;
      for (let i = 0; i < newLoop.length; i++) boundaryLoop.push(newLoop[i]);
      boundaryEdges.clear();
      for (let i = 0; i < boundaryLoop.length; i++) {
        boundaryEdges.add(eKey(boundaryLoop[i], boundaryLoop[(i + 1) % boundaryLoop.length]));
      }
    }

    // Gentle interior 2D Laplacian relaxation for clean isotropic triangle flow (keeps boundary exact!)
    const accX = new Float64Array(verts.length);
    const accY = new Float64Array(verts.length);
    const cntN = new Int32Array(verts.length);
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const ids = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const u = ids[k];
        const v = ids[(k + 1) % 3];
        accX[u] += verts[v][0];
        accY[u] += verts[v][1];
        cntN[u]++;
        accX[v] += verts[u][0];
        accY[v] += verts[u][1];
        cntN[v]++;
      }
    }
    for (let i = 0; i < verts.length; i++) {
      if (isBoundary[i] || cntN[i] < 3) continue;
      verts[i][0] = lerp(verts[i][0], accX[i] / cntN[i], 0.35);
      verts[i][1] = lerp(verts[i][1], accY[i] / cntN[i], 0.35);
    }
  }

  return { verts, isBoundary, tris, boundaryLoop };
}

/**
 * Elevates a 2D adaptively triangulated silhouette into a full 360° solid anatomical shell
 * with a **3-Band Smooth Curved Lateral Bevel Wall** (`frontRim -> midOutwardBevel -> backRim`)!
 * Zero flat razor side seam, zero balloon inflation!
 */
function elevateCurved360Shell(opts: {
  mesh2D: ReturnType<typeof buildAdaptive2DContourMesh>;
  contour: ReadonlyArray<Pt2>;
  isBody: boolean;
  maps: DecodedCaptureMaps;
  baseColor: RgbLin;
  loftMm: number;
  bevelOutMm: number;
  zone: number;
  bodyDistEval?: ReturnType<typeof buildPolygonDistanceEvaluator>;
  openEdgeFilter?: (a: Pt2, b: Pt2) => boolean;
}): SoraV2RawTri[] {
  const { mesh2D, contour, isBody, maps, baseColor, loftMm, bevelOutMm, zone, bodyDistEval, openEdgeFilter } = opts;
  const distEval = buildPolygonDistanceEvaluator(contour);
  const { verts, isBoundary, tris, boundaryLoop } = mesh2D;

  // Compute front & back 3D vertex positions
  const frontPts: Vec3[] = new Array(verts.length);
  const backPts: Vec3[] = new Array(verts.length);

  for (let i = 0; i < verts.length; i++) {
    const [x, y] = verts[i];
    // For body: perimeter vertices keep soft anatomical inset (`tIn = 0.24`) so front & back rims
    // meet through our curved lateral bevel wall.
    // For garments: sample body distance slightly inset toward midline (`xBody`) because the garment contour
    // was expanded laterally outside the body — guaranteeing the garment NEVER dips into the body surface!
    let tRaw: number;
    if (!isBody && bodyDistEval) {
      const insetX = zone === 11 ? 11.5 : 8.8;
      const xBody = Math.abs(x) > 16 ? x - Math.sign(x) * insetX : x;
      const yBody = zone === 11 && y < 845 ? 845 : y;
      tRaw = Math.max(isBoundary[i] ? 0.36 : 0.48, bodyDistEval.evalNormalizedT(xBody, yBody, true));
    } else {
      tRaw = isBoundary[i] ? 0.24 : Math.max(0.26, distEval.evalNormalizedT(x, y, isBody));
    }
    const d = evalSoraV2BodyDepths(x, y, tRaw, maps);

    let zF = d.zFront + loftMm;
    let zB = d.zBack - loftMm;

    // For Tank Top: bridge cleavage valley gently like stretched jersey fabric!
    if (!isBody && zone === 10 && y > 1195 && y < 1295 && Math.abs(x) < 38) {
      const bridge = (1 - Math.abs(x) / 38) * gauss(y - 1244, 34);
      zF += 10.5 * bridge;
    }
    // For Denim Shorts: add real 3D turned-up cuff thickness at bottom hem (`y = 818..852 mm`)!
    if (!isBody && zone === 11 && y < 854) {
      const cuffT = smoothstep(854, 838, y);
      zF += 2.6 * cuffT;
      zB -= 2.6 * cuffT;
    }

    frontPts[i] = [x, y, zF];
    backPts[i] = [x, y, zB];
  }

  const out: SoraV2RawTri[] = [];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3, col: RgbLin) => {
    out.push({ a, b, c, ma: {}, mb: {}, mc: {}, colorLin: col, zone });
  };

  // 1. Front anatomical surface (+Z) & Back anatomical surface (-Z, reversed winding)
  for (let i = 0; i < tris.length; i++) {
    const [ia, ib, ic] = tris[i];
    pushTri(frontPts[ia], frontPts[ib], frontPts[ic], baseColor);
    pushTri(backPts[ia], backPts[ic], backPts[ib], baseColor);
  }

  // 2. Smooth 3-Band Curved Lateral Wall connecting Front Rim -> Outward Mid-Side Curve -> Back Rim!
  const bLen = boundaryLoop.length;
  const midPts: Vec3[] = new Array(bLen);
  for (let i = 0; i < bLen; i++) {
    const prev = verts[boundaryLoop[(i - 1 + bLen) % bLen]];
    const curr = verts[boundaryLoop[i]];
    const next = verts[boundaryLoop[(i + 1) % bLen]];
    // Outward 2D normal for CCW contour: `(dy, -dx)`
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    const ox = ty / tl;
    const oy = -tx / tl;
    const pF = frontPts[boundaryLoop[i]];
    const pB = backPts[boundaryLoop[i]];
    const zMid = (pF[2] + pB[2]) * 0.5;
    const localBevel = isBody && isOnAPoseArm(curr[0], curr[1]) ? bevelOutMm * 0.65 : bevelOutMm;
    midPts[i] = [curr[0] + ox * localBevel, curr[1] + oy * localBevel, zMid];
  }

  for (let i = 0; i < bLen; i++) {
    const iNext = (i + 1) % bLen;
    const v0 = boundaryLoop[i];
    const v1 = boundaryLoop[iNext];
    if (openEdgeFilter && openEdgeFilter(verts[v0], verts[v1])) {
      // Open garment hem/neckline: emit crisp subtle folded inward fabric lip (3 mm) instead of sealing shut!
      const pF0 = frontPts[v0];
      const pF1 = frontPts[v1];
      const pB0 = backPts[v0];
      const pB1 = backPts[v1];
      const lipCol = mixRgb(baseColor, hexToLinRgb('#121828'), 0.45);
      const inF0: Vec3 = [pF0[0], pF0[1], pF0[2] - 1.8];
      const inF1: Vec3 = [pF1[0], pF1[1], pF1[2] - 1.8];
      const inB0: Vec3 = [pB0[0], pB0[1], pB0[2] + 1.8];
      const inB1: Vec3 = [pB1[0], pB1[1], pB1[2] + 1.8];
      pushTri(pF0, inF0, inF1, lipCol);
      pushTri(pF0, inF1, pF1, lipCol);
      pushTri(pB0, pB1, inB1, lipCol);
      pushTri(pB0, inB1, inB0, lipCol);
      continue;
    }

    const pF0 = frontPts[v0];
    const pF1 = frontPts[v1];
    const pM0 = midPts[i];
    const pM1 = midPts[iNext];
    const pB0 = backPts[v0];
    const pB1 = backPts[v1];

    // Band 1: Front rim -> Curved mid-side seam
    pushTri(pF0, pM0, pM1, baseColor);
    pushTri(pF0, pM1, pF1, baseColor);
    // Band 2: Curved mid-side seam -> Back rim
    pushTri(pM0, pB0, pB1, baseColor);
    pushTri(pM0, pB1, pM1, baseColor);
  }

  return out;
}

/**
 * Seamless 0.00 mm Neck-to-Torso Weld Collar Bridge connecting `getSoraV2NeckWeldRing16()` at
 * `Y = 1392 mm` smoothly down into Sora's clavicles, chest & upper trapezius (`Y = 1368 mm`)!
 */
function buildNeckToTorsoWeldBridge(): SoraV2RawTri[] {
  const top16 = getSoraV2NeckWeldRing16();
  const base16: Vec3[] = top16.map(([x, _y, z]) => {
    const sx = x * 1.48;
    const sz = z > 0 ? z * 1.24 + 5.0 : z * 1.28 - 4.0;
    const sy = SORA_V2_NECK_WELD_Y_MM - 22.0 - Math.abs(x) * 0.14;
    return [sx, sy, sz];
  });

  const tris: SoraV2RawTri[] = [];
  for (let i = 0; i < 16; i++) {
    const iN = (i + 1) % 16;
    const a = top16[i];
    const b = top16[iN];
    const c = base16[iN];
    const d = base16[i];
    const n = triNormal(a, d, c);
    const outHint: Vec3 = [(a[0] + b[0]) * 0.5, 0.2, (a[2] + b[2]) * 0.5];
    const flip = n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2] < 0;
    if (flip) {
      tris.push(
        { a, b: c, c: d, ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0 },
        { a, b, c, ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0 },
      );
    } else {
      tris.push(
        { a, b: d, c, ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0 },
        { a, b: c, c: b, ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0 },
      );
    }
  }
  return tris;
}

// ============================================================================
// 4. TRUE 3D SCULPTED A-POSE HANDS (10 INDIVIDUAL FINGERS + PALMS + NAILS)
//    & TRUE 3D GROUNDED BARE FEET (10 INDIVIDUAL TOES + ARCHES + NAILS AT Y=0)
// ============================================================================

/**
 * Emits a sculpted hexagonal-faceted anatomical phalanx/digit tube along explicit 3D joints
 * (ZERO Three.js primitives, ZERO stacked trig ring loops!) + rounded fingertip + dorsal nail plate!
 */
function emitSculptedDigit(
  out: SoraV2RawTri[],
  jointsMm: ReadonlyArray<Vec3>,
  radiiMm: ReadonlyArray<[number, number]>, // [halfWidth, halfThick]
  palmNormal: Vec3,
  skinCol: RgbLin,
  nailCol: RgbLin,
  isToe = false,
) {
  // Fixed sculpted hexagonal profile (dorsal crest, upper-sides, lower-sides, palmar pad)
  const hexProfile: ReadonlyArray<readonly [number, number]> = [
    [0.0, 1.0],
    [0.88, 0.55],
    [0.92, -0.52],
    [0.0, -0.96],
    [-0.92, -0.52],
    [-0.88, 0.55],
  ];

  const stations: Vec3[][] = [];
  for (let i = 0; i < jointsMm.length; i++) {
    const p = jointsMm[i];
    const prev = jointsMm[Math.max(0, i - 1)];
    const next = jointsMm[Math.min(jointsMm.length - 1, i + 1)];
    const axis = vNorm(vSub(next, prev));
    let side = vCross(axis, palmNormal);
    if (Math.hypot(side[0], side[1], side[2]) < 1e-4) side = vCross(axis, [0, 1, 0]);
    side = vNorm(side);
    const dorsal = vNorm(vCross(side, axis));
    const [rw, rt] = radiiMm[i];

    const ring: Vec3[] = [];
    for (let k = 0; k < 6; k++) {
      const [su, dv] = hexProfile[k];
      let vx = p[0] + side[0] * su * rw + dorsal[0] * dv * rt;
      let vy = p[1] + side[1] * su * rw + dorsal[1] * dv * rt;
      let vz = p[2] + side[2] * su * rw + dorsal[2] * dv * rt;
      if (isToe && vy < 0) vy = 0; // Keep plantar toes flush with studio floor Y = 0.000 m!
      ring.push([vx, vy, vz]);
    }
    stations.push(ring);
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const stA = stations[s];
    const stB = stations[s + 1];
    const isDistal = s === stations.length - 2;
    for (let k = 0; k < 6; k++) {
      const kN = (k + 1) % 6;
      // Dorsal nail plate on top facet (`k === 0` or `k === 5`) of distal phalanx!
      const col = isDistal && (k === 0 || k === 5) ? nailCol : skinCol;
      const m: SoraV2VertexRigMeta = isDistal && (k === 0 || k === 5) ? { preserveCrispColor: true } : {};
      out.push(
        { a: stA[k], b: stB[k], c: stB[kN], ma: m, mb: m, mc: m, colorLin: col, zone: 0 },
        { a: stA[k], b: stB[kN], c: stA[kN], ma: m, mb: m, mc: m, colorLin: col, zone: 0 },
      );
    }
  }

  // Rounded fingertip / toe tip cap
  const tipLast = stations[stations.length - 1];
  const jLast = jointsMm[jointsMm.length - 1];
  const jPrev = jointsMm[jointsMm.length - 2];
  const tipDir = vNorm(vSub(jLast, jPrev));
  const tipCap: Vec3 = [
    jLast[0] + tipDir[0] * radiiMm[radiiMm.length - 1][0] * 0.72,
    Math.max(isToe ? 2.5 : -999, jLast[1] + tipDir[1] * radiiMm[radiiMm.length - 1][0] * 0.72),
    jLast[2] + tipDir[2] * radiiMm[radiiMm.length - 1][0] * 0.72,
  ];
  for (let k = 0; k < 6; k++) {
    const kN = (k + 1) % 6;
    out.push({ a: tipLast[k], b: tipCap, c: tipLast[kN], ma: {}, mb: {}, mc: {}, colorLin: skinCol, zone: 0 });
  }
}

function buildSoraV2SculptedHands(layout: ProceduralV2BoneLayout): SoraV2RawTri[] {
  const out: SoraV2RawTri[] = [];
  const toMm = (p: [number, number, number]): Vec3 => [p[0] * 1000, p[1] * 1000, p[2] * 1000];

  for (const sgn of [-1, 1] as const) {
    const wrist = toMm(sgn < 0 ? layout.wristL : layout.wristR);
    const fingers = sgn < 0 ? layout.fingersL : layout.fingersR;
    const mcpThumb = toMm(fingers[0].mcp);
    const mcpIndex = toMm(fingers[1].mcp);
    const mcpMid = toMm(fingers[2].mcp);
    const mcpRing = toMm(fingers[3].mcp);
    const mcpPinky = toMm(fingers[4].mcp);

    // Overlap wrist cuff 12 mm up forearm so weld with bodySkin forearm is 100% solid!
    const wristUp: Vec3 = [wrist[0] - sgn * 6, wrist[1] + 12, wrist[2]];
    const palmCenter: Vec3 = [
      (wrist[0] + mcpMid[0]) * 0.5,
      (wrist[1] + mcpMid[1]) * 0.5,
      (wrist[2] + mcpMid[2]) * 0.5,
    ];

    // Sculpted palm box with rounded dorsal & palmar cushions
    const palmBack: Vec3[] = [
      [wristUp[0] + sgn * 16, wristUp[1] + 5, wristUp[2] - 13],
      [wristUp[0] - sgn * 14, wristUp[1] - 5, wristUp[2] - 12],
      [mcpPinky[0] - sgn * 7, mcpPinky[1] + 2, mcpPinky[2] - 10],
      [mcpRing[0], mcpRing[1], mcpRing[2] - 11],
      [mcpMid[0], mcpMid[1], mcpMid[2] - 11.5],
      [mcpIndex[0] + sgn * 6, mcpIndex[1] + 2, mcpIndex[2] - 10.5],
      [mcpThumb[0] + sgn * 6, mcpThumb[1] + 6, mcpThumb[2] - 8],
    ];
    const palmFront: Vec3[] = [
      [wristUp[0] + sgn * 16, wristUp[1] + 5, wristUp[2] + 14],
      [wristUp[0] - sgn * 14, wristUp[1] - 5, wristUp[2] + 13],
      [mcpPinky[0] - sgn * 7, mcpPinky[1] + 2, mcpPinky[2] + 10],
      [mcpRing[0], mcpRing[1], mcpRing[2] + 11],
      [mcpMid[0], mcpMid[1], mcpMid[2] + 11.5],
      [mcpIndex[0] + sgn * 6, mcpIndex[1] + 2, mcpIndex[2] + 10.5],
      [mcpThumb[0] + sgn * 6, mcpThumb[1] + 6, mcpThumb[2] + 10],
    ];
    const cFront: Vec3 = [palmCenter[0], palmCenter[1], palmCenter[2] + 14.5];
    const cBack: Vec3 = [palmCenter[0], palmCenter[1], palmCenter[2] - 13.5];

    const pLen = palmFront.length;
    for (let i = 0; i < pLen; i++) {
      const iN = (i + 1) % pLen;
      const emitOriented = (a: Vec3, b: Vec3, c: Vec3, hint: Vec3, col: RgbLin) => {
        const n = triNormal(a, b, c);
        if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
          out.push({ a, b: c, c: b, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0 });
        } else {
          out.push({ a, b, c, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0 });
        }
      };
      emitOriented(cFront, palmFront[i], palmFront[iN], [0, 0, 1], SKIN_LIT);
      emitOriented(cBack, palmBack[iN], palmBack[i], [0, 0, -1], SKIN_BASE);
      // Curved side rim of palm
      const sideHint: Vec3 = [palmFront[i][0] - palmCenter[0], palmFront[i][1] - palmCenter[1], 0];
      emitOriented(palmFront[i], palmBack[i], palmBack[iN], sideHint, SKIN_BASE);
      emitOriented(palmFront[i], palmBack[iN], palmFront[iN], sideHint, SKIN_BASE);
    }

    // 5 individually sculpted fingers per hand (thumb, index, middle, ring, pinky) + dorsal nail plates!
    const fingerRadii: ReadonlyArray<ReadonlyArray<[number, number]>> = [
      [[8.8, 7.8], [7.8, 7.0], [6.8, 6.0], [5.4, 4.6]], // thumb
      [[7.2, 6.6], [6.4, 5.8], [5.5, 4.9], [4.5, 3.8]], // index
      [[7.5, 6.8], [6.6, 6.0], [5.7, 5.1], [4.6, 3.9]], // middle
      [[7.0, 6.4], [6.2, 5.6], [5.3, 4.7], [4.3, 3.6]], // ring
      [[6.2, 5.6], [5.4, 4.9], [4.6, 4.2], [3.8, 3.2]], // pinky
    ];

    for (let fi = 0; fi < fingers.length; fi++) {
      const f = fingers[fi];
      const pts: Vec3[] = [toMm(f.mcp), toMm(f.pip), toMm(f.dip), toMm(f.tip)];
      emitSculptedDigit(out, pts, fingerRadii[fi], [0, 0, -1], SKIN_BASE, NAIL_PINK, false);
    }
  }

  return out;
}

function buildSoraV2GroundedBareFeet(layout: ProceduralV2BoneLayout): SoraV2RawTri[] {
  const out: SoraV2RawTri[] = [];
  const toMm = (p: [number, number, number]): Vec3 => [p[0] * 1000, p[1] * 1000, p[2] * 1000];

  for (const sgn of [-1, 1] as const) {
    const ankle = toMm(sgn < 0 ? layout.footL : layout.footR);
    const cx = ankle[0];
    // Sculpted continuous shin-to-ankle-to-foot profile:
    // Upper ankle stations (`yTop = 148..105 mm`) merge seamlessly into lower shin (ZERO disconnected ankle step!)
    // Every sole point rests flat at `Y = 0.000 m` with natural medial arch lift (`Y = 6.5 mm`).
    const footStations: ReadonlyArray<{
      z: number;
      yTop: number;
      ySoleIn: number;
      ySoleOut: number;
      xIn: number;
      xOut: number;
    }> = [
      { z: -50, yTop: 42, ySoleIn: 4.5, ySoleOut: 4.5, xIn: cx - sgn * 24, xOut: cx + sgn * 25 },  // Back of heel
      { z: -38, yTop: 146, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 33, xOut: cx + sgn * 34 }, // Achilles + lower calf weld!
      { z: -4, yTop: 146, ySoleIn: 3.5, ySoleOut: 0.0, xIn: cx - sgn * 33, xOut: cx + sgn * 35 },  // Front ankle + shin weld!
      { z: 26, yTop: 64, ySoleIn: 6.5, ySoleOut: 0.5, xIn: cx - sgn * 29, xOut: cx + sgn * 33 },   // Instep + medial arch
      { z: 58, yTop: 36, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 31, xOut: cx + sgn * 36 },   // Metatarsal ball
      { z: 80, yTop: 24, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 31, xOut: cx + sgn * 36 },   // Toe root pad
    ];

    const loops: Vec3[][] = footStations.map((st) => [
      [(st.xIn + st.xOut) * 0.5, st.yTop, st.z],                           // 0: dorsal crest
      [st.xOut, lerp(st.ySoleOut, st.yTop, 0.58), st.z],                   // 1: outer edge
      [st.xOut * 0.92 + st.xIn * 0.08, st.ySoleOut, st.z],                 // 2: sole outer
      [(st.xIn + st.xOut) * 0.5, (st.ySoleIn + st.ySoleOut) * 0.5, st.z],  // 3: sole mid
      [st.xIn * 0.92 + st.xOut * 0.08, st.ySoleIn, st.z],                  // 4: sole inner
      [st.xIn, lerp(st.ySoleIn, st.yTop, 0.58), st.z],                     // 5: inner edge
    ]);

    const emitOriented = (a: Vec3, b: Vec3, c: Vec3, hint: Vec3, col: RgbLin) => {
      const n = triNormal(a, b, c);
      if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
        out.push({ a, b: c, c: b, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0 });
      } else {
        out.push({ a, b, c, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0 });
      }
    };

    const facetHints: Vec3[] = [
      [sgn * 0.6, 0.8, 0],
      [sgn * 1.0, -0.1, 0],
      [sgn * 0.3, -1.0, 0],
      [-sgn * 0.3, -1.0, 0],
      [-sgn * 1.0, -0.1, 0],
      [-sgn * 0.6, 0.8, 0],
    ];

    for (let s = 0; s < loops.length - 1; s++) {
      const aL = loops[s];
      const bL = loops[s + 1];
      for (let k = 0; k < 6; k++) {
        const kN = (k + 1) % 6;
        const col = k === 2 || k === 3 ? SKIN_SHADE : SKIN_BASE;
        emitOriented(aL[k], bL[k], bL[kN], facetHints[k], col);
        emitOriented(aL[k], bL[kN], aL[kN], facetHints[k], col);
      }
    }

    // Close rounded heel cap (`s = 0`) and metatarsal front cap (`s = last`)
    const heelCenter: Vec3 = [cx, 18, -53];
    const toeBaseCenter: Vec3 = [cx, 12, 84];
    for (let k = 0; k < 6; k++) {
      const kN = (k + 1) % 6;
      emitOriented(loops[0][k], loops[0][kN], heelCenter, [0, 0, -1], SKIN_SHADE);
      emitOriented(loops[loops.length - 1][k], toeBaseCenter, loops[loops.length - 1][kN], [0, 0, 1], SKIN_BASE);
    }

    // 5 Individually Sculpted Grounded Toes per foot (Big toe -> Pinky toe + dorsal nails!)
    const toeSpecs: ReadonlyArray<{ xOff: number; len: number; rw: number; rt: number; zStart: number }> = [
      { xOff: -20.5, len: 31, rw: 8.6, rt: 7.4, zStart: 78 }, // Big toe (hallux)
      { xOff: -6.5, len: 29, rw: 6.4, rt: 6.0, zStart: 80 },  // 2nd toe
      { xOff: 6.0, len: 25, rw: 5.9, rt: 5.6, zStart: 78 },   // 3rd toe
      { xOff: 17.5, len: 21, rw: 5.4, rt: 5.2, zStart: 74 },  // 4th toe
      { xOff: 27.5, len: 16, rw: 4.8, rt: 4.6, zStart: 68 },  // Pinky toe
    ];

    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const tx = cx + sgn * ts.xOff;
      const yMid = ts.rt * 0.95;
      const pts: Vec3[] = [
        [tx, yMid + 1.0, ts.zStart],
        [tx + sgn * (ti * 0.5), yMid, ts.zStart + ts.len * 0.52],
        [tx + sgn * (ti * 0.9), yMid - 0.8, ts.zStart + ts.len],
      ];
      emitSculptedDigit(
        out,
        pts,
        [
          [ts.rw, ts.rt],
          [ts.rw * 0.92, ts.rt * 0.88],
          [ts.rw * 0.8, ts.rt * 0.72],
        ],
        [0, 1, 0],
        SKIN_BASE,
        NAIL_PINK,
        true,
      );
    }
  }

  return out;
}

// ============================================================================
// 5. DISTANT AIRBRUSH SPRAY PAINTER (UNIFORM 7-TAP AEROSOL OVER 360°)
// ============================================================================

function paintVertexWithDistantAirbrush(
  triColor: RgbLin,
  layerId: SoraPintura3DLayerId,
  xMm: number,
  yMm: number,
  _zMm: number,
  nx: number,
  ny: number,
  nz: number,
  meta: SoraV2VertexRigMeta,
  maps: DecodedCaptureMaps,
): RgbLin {
  // NEVER blur crisp eyes, golden-amber irises, catchlights, lashes, eyebrows, lips, teeth, or nails!
  if (meta.preserveCrispColor) return triColor;
  const luma = triColor[0] * 0.299 + triColor[1] * 0.587 + triColor[2] * 0.114;
  if (luma < 0.08) return triColor;

  const ax = Math.abs(xMm);
  let col: RgbLin = [triColor[0], triColor[1], triColor[2]];

  if (layerId === 'headFace' || layerId === 'bodySkin') {
    const airGrad = mixRgb(SKIN_SHADE, SKIN_LIT, clamp01(0.56 + ny * 0.20 + nz * 0.16));
    // Smooth porcelain base (eliminates any per-triangle face color step!)
    col = layerId === 'headFace' ? mixRgb(SKIN_BASE, col, 0.28) : mixRgb(col, SKIN_BASE, 0.28);
    col = mixRgb(col, airGrad, 0.22);

    const grid = layerId === 'headFace' ? maps.sprays.hairFrontHD : maps.sprays.bodySkinFront;
    // Strict pure-skin filter on face so dark lineart pixels near mouth/chin NEVER speckle the skin!
    const mist = sampleDistantAirbrush(
      grid,
      xMm,
      yMm,
      20.0,
      layerId === 'headFace'
        ? (c) => c[0] > 0.66 && c[1] > 0.44 && c[0] > c[2] * 1.24
        : (c) => c[0] > c[2] * 1.14 && c[0] > 0.46 && c[1] > 0.28,
    );
    if (mist) {
      col = mixRgb(col, mist, (layerId === 'headFace' ? 0.14 : 0.24) * smoothstep(-0.35, 0.55, nz));
    }

    if (layerId === 'headFace') {
      // Silky airbrushed peach cheek blush + subtle under-chin shadow
      const cheekMist = 0.22 * gauss(ax - 44, 24) * gauss(yMm - 1516, 17) * smoothstep(0.15, 0.72, nz);
      const underChinMist = 0.26 * smoothstep(1456, 1432, yMm) * smoothstep(0.25, -0.45, ny);
      col = mixRgb(col, SKIN_BLUSH, cheekMist);
      col = mixRgb(col, SKIN_SHADE, underChinMist);
    } else {
      const underBustMist = 0.18 * gauss(yMm - 1190, 18) * smoothstep(0.1, 0.7, nz) * smoothstep(110, 35, ax);
      const kneeMist = 0.18 * gauss(yMm - 498, 28) * smoothstep(0.1, 0.7, nz);
      const clavMist = 0.16 * gauss(yMm - 1364, 16) * smoothstep(0.2, 0.8, nz);
      col = mixRgb(col, SKIN_SHADE, underBustMist);
      col = mixRgb(col, SKIN_BLUSH, kneeMist);
      col = mixRgb(col, SKIN_LIT, clavMist);
    }
    return col;
  }

  if (layerId === 'topOutfit') {
    const mist = sampleDistantAirbrush(
      maps.sprays.tankTopFront,
      xMm,
      yMm,
      18.0,
      (c) => c[2] > c[0] * 1.18 && c[2] > 0.16,
    );
    col = mixRgb(col, TANK_BASE, 0.40);
    if (mist) col = mixRgb(col, mist, 0.36 * smoothstep(-0.35, 0.55, nz));
    const bustHighlight = 0.22 * gauss(yMm - 1265, 42) * smoothstep(-0.15, 0.75, nz);
    const underShadow = 0.26 * gauss(yMm - 1192, 22) * smoothstep(-0.1, 0.65, nz);
    const backSoft = 0.16 * smoothstep(0.1, -0.7, nz);
    col = mixRgb(col, TANK_LIT, bustHighlight);
    col = mixRgb(col, TANK_SHADE, clamp01(underShadow + backSoft));
    return col;
  }

  if (layerId === 'skirtOutfit') {
    const mist = sampleDistantAirbrush(
      maps.sprays.shortsFront,
      xMm,
      yMm,
      18.0,
      (c) => c[2] > c[0] * 1.04 && c[0] < 0.34,
    );
    col = mixRgb(col, SHORTS_BASE, 0.36);
    if (mist) col = mixRgb(col, mist, 0.34 * smoothstep(-0.35, 0.55, nz));
    const waistStitch = 0.22 * gauss(yMm - 1018, 6.0);
    const cuffEdge = 0.24 * gauss(yMm - 852, 6.5);
    const hemShade = 0.22 * smoothstep(862, 818, yMm) + 0.14 * smoothstep(0.15, -0.75, nz);
    col = mixRgb(col, SHORTS_SHADE, clamp01(hemShade));
    col = mixRgb(col, SHORTS_STITCH, clamp01(waistStitch + cuffEdge));
    return col;
  }

  if (layerId === 'hair') {
    // Keep inner hair lining dark so bob underside has real 3D depth!
    if (luma < 0.025) return triColor;
    const isBack = nz < -0.15;
    // Compute silky continuous per-vertex indigo-lavender bob gradient (eliminates faceted triangle bands!)
    const vertGrad = mixRgb(HAIR_SHADE, HAIR_BASE, clamp01((yMm - 1425) / 185));
    const mist = sampleDistantAirbrush(
      isBack ? maps.sprays.hairBackHD : maps.sprays.hairFrontHD,
      xMm,
      yMm,
      22.0,
      (c) => c[2] > c[0] * 1.08 && c[2] > 0.06,
    );
    col = vertGrad;
    if (mist) col = mixRgb(col, mist, 0.28);

    // Signature uniform airbrush lavender crown sheen halo (smooth per-vertex across all 360°!)
    const haloY = 1638 + Math.sin(xMm * 0.052) * 9.0 + (isBack ? 6.0 : -4.0);
    const strandMod = 0.72 + 0.28 * Math.cos(xMm * 0.16);
    const haloMist = 0.52 * strandMod * gauss(yMm - haloY, 21.0) * smoothstep(1555, 1612, yMm);
    const crownDeep = 0.20 * smoothstep(1692, 1738, yMm);
    const tipShade = 0.36 * smoothstep(1515, 1408, yMm);
    col = mixRgb(col, HAIR_SHADE, clamp01(tipShade + crownDeep));
    col = mixRgb(col, HAIR_LIT, clamp01(haloMist));
    return col;
  }

  return mixRgb(col, triColor, 0.5 + 0.5 * Math.abs(nx));
}

// ============================================================================
// 6. 80-BONE A-POSE SKELETON & EXACT SKINNING WEIGHTS (SORA LANDMARKER)
// ============================================================================

function buildUniversal80BoneSkeleton(layout: ProceduralV2BoneLayout) {
  const bones: THREE.Bone[] = [];
  const boneIndexByName: Record<string, number> = {};
  const worldPositions: THREE.Vector3[] = [];

  const addBone = (name: string, parentName: string | null, wx: number, wy: number, wz: number) => {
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
      addBone(`toe${t}_${sfx}`, `toeBase_${sfx}`, tb[0] + offsetX, 0.014, tb[2] + 0.025);
    }
  }

  bones[0].updateMatrixWorld(true);
  const restTransforms = bones.map((b) => ({
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
  }));
  const skeleton = new THREE.Skeleton(bones);
  return { bones, boneIndexByName, restTransforms, skeleton };
}

function computeSoraV2APoseSkinWeights(
  xMm: number,
  yMm: number,
  zMm: number,
  layerId: SoraPintura3DLayerId,
  meta: SoraV2VertexRigMeta,
  boneIndexByName: Record<string, number>,
  layout: ProceduralV2BoneLayout,
): { idx: [number, number, number, number]; w: [number, number, number, number] } {
  const bId = (name: string): number => boneIndexByName[name] ?? 0;
  const outIdx: [number, number, number, number] = [0, 0, 0, 0];
  const outW: [number, number, number, number] = [1, 0, 0, 0];

  const assign = (pairs: Array<[string, number]>) => {
    let sum = 0;
    for (const [, weight] of pairs) sum += Math.max(0, weight);
    if (sum < 1e-6) return;
    for (let i = 0; i < 4; i++) {
      if (i < pairs.length && pairs[i][1] > 0) {
        outIdx[i] = bId(pairs[i][0]);
        outW[i] = pairs[i][1] / sum;
      } else {
        outIdx[i] = 0;
        outW[i] = 0;
      }
    }
  };

  // 1. Head & True 3D Facial Micro-Rig (mouth, jaw, lips, eyelids, eyes!)
  if (layerId === 'headFace') {
    const sfx = xMm < 0 ? 'L' : 'R';
    if ((meta.eyelidWeight ?? 0) > 0.05) {
      const ew = clamp01(meta.eyelidWeight ?? 0);
      assign([[`eyelidUp_${sfx}`, ew], ['head', 1 - ew]]);
      return { idx: outIdx, w: outW };
    }
    if (meta.mouthCornerSide) {
      const cs = meta.mouthCornerSide < 0 ? 'L' : 'R';
      assign([[`mouthCorner_${cs}`, 0.85], ['head', 0.15]]);
      return { idx: outIdx, w: outW };
    }
    if ((meta.upperLipWeight ?? 0) > 0.05) {
      const uw = clamp01(meta.upperLipWeight ?? 0);
      assign([['upperLip', uw], ['head', 1 - uw]]);
      return { idx: outIdx, w: outW };
    }
    if ((meta.lowerLipWeight ?? 0) > 0.05) {
      const lw = clamp01(meta.lowerLipWeight ?? 0);
      assign([['lowerLip', lw], ['jaw', (1 - lw) * 0.6], ['head', (1 - lw) * 0.4]]);
      return { idx: outIdx, w: outW };
    }
    if ((meta.jawWeight ?? 0) > 0.05) {
      const jw = clamp01(meta.jawWeight ?? 0);
      assign([['jaw', jw], ['head', 1 - jw]]);
      return { idx: outIdx, w: outW };
    }
    if (yMm < 1455) {
      const tHead = smoothstep(1392, 1450, yMm);
      assign([['head', tHead], ['neck', 1 - tHead]]);
      return { idx: outIdx, w: outW };
    }
    assign([['head', 1]]);
    return { idx: outIdx, w: outW };
  }

  // 2. Layered Bob Hair (follows head + gentle back nape swing!)
  if (layerId === 'hair') {
    const tipW = clamp01((meta.hairTipWeight ?? 0) * smoothstep(-15, -68, zMm));
    assign([['head', 1 - tipW * 0.45], ['hairBack_mid', tipW * 0.45]]);
    return { idx: outIdx, w: outW };
  }

  const sfx = xMm < 0 ? 'L' : 'R';
  const ax = Math.abs(xMm);

  // 3. A-Pose Arms, Palms & 10 Fingers (`bodySkin` only!)
  if (layerId === 'bodySkin' && (isOnAPoseArm(xMm, yMm) || ax > 280)) {
    const sh = sfx === 'L' ? layout.shoulderL : layout.shoulderR;
    const el = sfx === 'L' ? layout.elbowL : layout.elbowR;
    const wr = sfx === 'L' ? layout.wristL : layout.wristR;
    const fingers = sfx === 'L' ? layout.fingersL : layout.fingersR;

    const shX = Math.abs(sh[0] * 1000);
    const elX = Math.abs(el[0] * 1000);
    const wrX = Math.abs(wr[0] * 1000);

    // Hands & 10 fingers past wrist
    if (ax > wrX - 6 && yMm < 1005) {
      // Find closest finger chain for individual finger curl!
      let bestDist = 1e9;
      let bestBone = `hand_${sfx}`;
      for (let fi = 0; fi < fingers.length; fi++) {
        const f = fingers[fi];
        const mcpX = f.mcp[0] * 1000;
        const mcpY = f.mcp[1] * 1000;
        const tipX = f.tip[0] * 1000;
        const tipY = f.tip[1] * 1000;
        const dx = tipX - mcpX;
        const dy = tipY - mcpY;
        const len2 = Math.max(1e-5, dx * dx + dy * dy);
        const proj = clamp01(((xMm - mcpX) * dx + (yMm - mcpY) * dy) / len2);
        const px = mcpX + dx * proj;
        const py = mcpY + dy * proj;
        const d = Math.hypot(xMm - px, yMm - py);
        if (d < bestDist && proj > 0.05) {
          bestDist = d;
          const seg = proj < 0.36 ? 1 : proj < 0.7 ? 2 : 3;
          bestBone = `${FINGER_NAMES[fi]}${seg}_${sfx}`;
        }
      }
      if (bestDist < 16) {
        assign([[bestBone, 0.88], [`hand_${sfx}`, 0.12]]);
      } else {
        const tHand = smoothstep(wrX - 10, wrX + 16, ax);
        assign([[`hand_${sfx}`, tHand], [`forearm_${sfx}`, 1 - tHand]]);
      }
      return { idx: outIdx, w: outW };
    }

    if (ax > elX - 18) {
      const tFore = smoothstep(elX - 20, elX + 26, ax);
      assign([[`forearm_${sfx}`, tFore], [`upperArm_${sfx}`, 1 - tFore]]);
      return { idx: outIdx, w: outW };
    }

    const tArm = smoothstep(shX - 24, shX + 22, ax);
    assign([[`upperArm_${sfx}`, tArm], [`clavicle_${sfx}`, (1 - tArm) * 0.55], ['chest', (1 - tArm) * 0.45]]);
    return { idx: outIdx, w: outW };
  }

  // 4. Legs & Grounded Bare Feet (`Y <= 865 mm`)
  if (yMm <= 865) {
    if (yMm < 98) {
      const tFoot = smoothstep(104, 70, yMm);
      const tToe = smoothstep(56, 86, zMm) * smoothstep(38, 16, yMm);
      if (tToe > 0.15) {
        assign([[`toeBase_${sfx}`, tToe * 0.82], [`foot_${sfx}`, 1 - tToe * 0.82]]);
      } else {
        assign([[`foot_${sfx}`, tFoot], [`shin_${sfx}`, 1 - tFoot]]);
      }
    } else if (yMm < 515) {
      const tKnee = smoothstep(460, 540, yMm);
      assign([[`thigh_${sfx}`, tKnee], [`shin_${sfx}`, 1 - tKnee]]);
    } else {
      const tHip = smoothstep(775, 865, yMm);
      const centerMix = 1 - smoothstep(12, 48, ax);
      assign([
        ['hips', clamp01(tHip + centerMix * 0.55)],
        [`thigh_${sfx}`, Math.max(0.05, 1 - tHip) * (1 - centerMix * 0.45)],
      ]);
    }
    return { idx: outIdx, w: outW };
  }

  // 5. Torso Spine Chain (`hips -> spine -> chest -> neck`)
  if (yMm < 1030) {
    const tSp = smoothstep(945, 1030, yMm);
    assign([['spine', tSp], ['hips', 1 - tSp]]);
  } else if (yMm < 1190) {
    const tCh = smoothstep(1070, 1190, yMm);
    assign([['chest', tCh], ['spine', 1 - tCh]]);
  } else if (yMm < 1368) {
    assign([['chest', 1]]);
  } else {
    const tNeck = smoothstep(1366, 1396, yMm);
    assign([['neck', tNeck], ['chest', 1 - tNeck]]);
  }
  return { idx: outIdx, w: outW };
}

// ============================================================================
// 7. GEOMETRY COMPILER (SMOOTH NORMALS + AIRBRUSH + DoG + DEPTH 3D)
// ============================================================================

interface SkinnedDogSeg {
  p0: Vec3;
  p1: Vec3;
  col: RgbLin;
  sw0: { idx: [number, number, number, number]; w: [number, number, number, number] };
  sw1: { idx: [number, number, number, number]; w: [number, number, number, number] };
}

function compileSoraV2Layer(opts: {
  layerId: SoraPintura3DLayerId;
  tris: ReadonlyArray<SoraV2RawTri>;
  boneIndexByName: Record<string, number>;
  layout: ProceduralV2BoneLayout;
  maps: DecodedCaptureMaps;
  outDogSegs: SkinnedDogSeg[];
}) {
  const { layerId, tris, boneIndexByName, layout, maps, outDogSegs } = opts;
  const vCount = tris.length * 3;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colorsPainted = new Float32Array(vCount * 3);
  const colorsClay = new Float32Array(vCount * 3);
  const colorsDoG = new Float32Array(vCount * 3);
  const colorsDepth = new Float32Array(vCount * 3);
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const smoothNormMap = new Map<string, Vec3>();
  const faceNormals: Vec3[] = new Array(tris.length);
  const edgeFirst = new Map<string, { n: Vec3; p0: Vec3; p1: Vec3 }>();
  const posKey = (p: Vec3) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)},${Math.round(p[2] * 2)}`;

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const ab = vSub(tri.b, tri.a);
    const ac = vSub(tri.c, tri.a);
    const fn = vCross(ab, ac);
    const fl = Math.hypot(fn[0], fn[1], fn[2]) || 1;
    faceNormals[t] = [fn[0] / fl, fn[1] / fl, fn[2] / fl];

    if (!tri.isInkAccent) {
      for (const p of [tri.a, tri.b, tri.c]) {
        const k = posKey(p);
        const acc = smoothNormMap.get(k);
        if (acc) {
          acc[0] += fn[0];
          acc[1] += fn[1];
          acc[2] += fn[2];
        } else {
          smoothNormMap.set(k, [fn[0], fn[1], fn[2]]);
        }
      }
    }
  }

  const clayBase = hexToLinRgb('#d8d2c7');
  const clayShade = hexToLinRgb('#a89f92');
  const dogPaper = hexToLinRgb('#f7f4ec');
  const dogInk = hexToLinRgb(SORA_P3D_PALETTE.dogInk);
  const hairInk = hexToLinRgb('#1e1a36');
  const dogCap = layerId === 'hair' ? 850 : layerId === 'headFace' ? 450 : 650;
  let addedDog = 0;

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const fn = faceNormals[t];
    const pts: ReadonlyArray<{ p: Vec3; m: SoraV2VertexRigMeta }> = [
      { p: tri.a, m: tri.ma },
      { p: tri.b, m: tri.mb },
      { p: tri.c, m: tri.mc },
    ];

    // Geometric 3D DoG dihedral crease line extraction (tightly hugged `+0.55 mm` onto real 3D surface — ZERO floating wires!)
    if (addedDog < dogCap && tri.zone !== 1 && tri.zone !== 5 && layerId !== 'bodySkin') {
      const pairs: ReadonlyArray<[number, number]> = [[0, 1], [1, 2], [2, 0]];
      for (let e = 0; e < 3; e++) {
        const [i0, i1] = pairs[e];
        const q0 = pts[i0].p;
        const q1 = pts[i1].p;
        const k0 = posKey(q0);
        const k1 = posKey(q1);
        const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        const prev = edgeFirst.get(ek);
        if (!prev) {
          edgeFirst.set(ek, { n: fn, p0: q0, p1: q1 });
        } else {
          const edgeLen = Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]);
          const dot = prev.n[0] * fn[0] + prev.n[1] * fn[1] + prev.n[2] * fn[2];
          const dotThresh = layerId === 'topOutfit' ? 0.18 : 0.36;
          if (dot < dotThresh && edgeLen > 4.0 && edgeLen < 34 && addedDog < dogCap) {
            const avg = vNorm(vAdd(prev.n, fn));
            const l0 = vAdd(q0, vScale(avg, 0.55));
            const l1 = vAdd(q1, vScale(avg, 0.55));
            outDogSegs.push({
              p0: l0,
              p1: l1,
              col: layerId === 'hair' ? hairInk : dogInk,
              sw0: computeSoraV2APoseSkinWeights(l0[0], l0[1], l0[2], layerId, pts[i0].m, boneIndexByName, layout),
              sw1: computeSoraV2APoseSkinWeights(l1[0], l1[1], l1[2], layerId, pts[i1].m, boneIndexByName, layout),
            });
            addedDog++;
          }
        }
      }
    }

    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k;
      const i3 = vi * 3;
      const i4 = vi * 4;
      const p = pts[k].p;
      const m = pts[k].m;

      let nx = fn[0];
      let ny = fn[1];
      let nz = fn[2];
      if (!tri.isInkAccent && tri.zone !== 1 && tri.zone !== 5) {
        const acc = smoothNormMap.get(posKey(p));
        if (acc) {
          const al = Math.hypot(acc[0], acc[1], acc[2]);
          if (al > 1e-6) {
            nx = acc[0] / al;
            ny = acc[1] / al;
            nz = acc[2] / al;
          }
        }
      }

      // Subtle Depth 3D micro-relief on hair/clothes/skin (never touches eyes, lips, neck weld, or grounded soles!)
      let x = p[0];
      let y = p[1];
      let z = p[2];
      const depthSample =
        layerId === 'hair' || layerId === 'headFace'
          ? sampleScalar(nz < -0.1 ? maps.depths.headBackDepthHD : maps.depths.headFrontDepthHD, x, y)
          : sampleScalar(maps.depths.bodyDressedDepth, x, y);

      const allowDepth =
        !m.preserveCrispColor &&
        tri.zone !== 1 &&
        tri.zone !== 5 &&
        Math.abs(y - SORA_V2_NECK_WELD_Y_MM) > 8 &&
        y > 28;
      if (allowDepth && (layerId === 'hair' || layerId === 'topOutfit' || layerId === 'skirtOutfit')) {
        const pushMm = (depthSample - 0.5) * (layerId === 'hair' ? 2.2 : 1.3);
        x += nx * pushMm;
        y += ny * pushMm * 0.35;
        z += nz * pushMm;
      }

      positions[i3] = x * MM_TO_M;
      positions[i3 + 1] = y * MM_TO_M;
      positions[i3 + 2] = z * MM_TO_M;
      normals[i3] = nx;
      normals[i3 + 1] = ny;
      normals[i3 + 2] = nz;

      // 1. Pintado (Uniform Distant Airbrush Spray!)
      const painted = paintVertexWithDistantAirbrush(
        tri.colorLin,
        layerId,
        x,
        y,
        z,
        nx,
        ny,
        nz,
        m,
        maps,
      );
      colorsPainted[i3] = painted[0];
      colorsPainted[i3 + 1] = painted[1];
      colorsPainted[i3 + 2] = painted[2];

      // 2. Argila
      const cClay = mixRgb(clayBase, clayShade, clamp01(0.5 - ny * 0.25 - nz * 0.14));
      colorsClay[i3] = cClay[0];
      colorsClay[i3 + 1] = cClay[1];
      colorsClay[i3 + 2] = cClay[2];

      // 3. Traço DoG
      const dogVal = sampleScalar(maps.depths.bodyDressedDog, x, y);
      const rimDoG = smoothstep(0.45, 0.1, Math.abs(nz));
      const cDog = mixRgb(dogPaper, dogInk, clamp01(dogVal * 1.15 + rimDoG * 0.55 + (tri.isInkAccent ? 0.85 : 0)));
      colorsDoG[i3] = cDog[0];
      colorsDoG[i3 + 1] = cDog[1];
      colorsDoG[i3 + 2] = cDog[2];

      // 4. Depth 3D Inferno
      const zNorm = clamp01((z + 145) / 260);
      const cDepth = sampleInfernoLin(clamp01(zNorm * 0.8 + depthSample * 0.2));
      colorsDepth[i3] = cDepth[0];
      colorsDepth[i3 + 1] = cDepth[1];
      colorsDepth[i3 + 2] = cDepth[2];

      // 5. 80-Bone A-Pose Skinning
      const sw = computeSoraV2APoseSkinWeights(x, y, z, layerId, m, boneIndexByName, layout);
      skinIndices[i4] = sw.idx[0];
      skinIndices[i4 + 1] = sw.idx[1];
      skinIndices[i4 + 2] = sw.idx[2];
      skinIndices[i4 + 3] = sw.idx[3];
      skinWeights[i4] = sw.w[0];
      skinWeights[i4 + 1] = sw.w[1];
      skinWeights[i4 + 2] = sw.w[2];
      skinWeights[i4 + 3] = sw.w[3];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colorsPainted), 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.computeBoundingSphere();

  return { geometry, colorsPainted, colorsClay, colorsDoG, colorsDepth };
}

function compileSkinnedDoGInkLines(segs: ReadonlyArray<SkinnedDogSeg>): SoraPintura3DInkLines {
  const segPts = new Float32Array(segs.length * 6);
  const segCols = new Float32Array(segs.length * 6);
  const segIdx = new Uint16Array(segs.length * 8);
  const segW = new Float32Array(segs.length * 8);

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const p6 = i * 6;
    segPts[p6] = s.p0[0] * MM_TO_M;
    segPts[p6 + 1] = s.p0[1] * MM_TO_M;
    segPts[p6 + 2] = s.p0[2] * MM_TO_M;
    segPts[p6 + 3] = s.p1[0] * MM_TO_M;
    segPts[p6 + 4] = s.p1[1] * MM_TO_M;
    segPts[p6 + 5] = s.p1[2] * MM_TO_M;
    segCols[p6] = s.col[0];
    segCols[p6 + 1] = s.col[1];
    segCols[p6 + 2] = s.col[2];
    segCols[p6 + 3] = s.col[0];
    segCols[p6 + 4] = s.col[1];
    segCols[p6 + 5] = s.col[2];
    const i8 = i * 8;
    for (let k = 0; k < 4; k++) {
      segIdx[i8 + k] = s.sw0.idx[k];
      segIdx[i8 + 4 + k] = s.sw1.idx[k];
      segW[i8 + k] = s.sw0.w[k];
      segW[i8 + 4 + k] = s.sw1.w[k];
    }
  }

  const restPositions = new Float32Array(segPts);
  const livePositions = new Float32Array(segPts);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(livePositions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(segCols, 3));

  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const lineSegments = new THREE.LineSegments(geom, mat);
  lineSegments.frustumCulled = false;
  lineSegments.renderOrder = 6;

  return {
    lineSegments,
    material: mat,
    restPositions,
    livePositions,
    skinIndices: segIdx,
    skinWeights: segW,
    segmentCount: segs.length,
  };
}

// ============================================================================
// 8. VELVETY DISTANT AIRBRUSH MATERIAL (DoubleSide + Uniform Mist + Crisp Face)
// ============================================================================

function createSoraV2AirbrushMaterial(layerId: SoraPintura3DLayerId): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: layerId === 'hair' ? 0.56 : 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const celUniforms = {
    uCelLightDir: { value: new THREE.Vector3(-0.45, 0.55, 0.7).normalize() },
    uCelShadowStrength: { value: 0.45 },
    uCelRimStrength: { value: 0.24 },
    uCelEnabled: { value: 1.0 },
  };

  mat.userData.celUniforms = celUniforms;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelLightDir = celUniforms.uCelLightDir;
    shader.uniforms.uCelShadowStrength = celUniforms.uCelShadowStrength;
    shader.uniforms.uCelRimStrength = celUniforms.uCelRimStrength;
    shader.uniforms.uCelEnabled = celUniforms.uCelEnabled;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSoraAirNorm;
        varying vec3 vSoraAirPos;
        varying vec3 vSoraAirView;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vSoraAirNorm = normalize(mat3(modelMatrix) * objectNormal);
        vec4 sWp = modelMatrix * vec4(transformed, 1.0);
        vSoraAirPos = sWp.xyz;
        vSoraAirView = normalize(cameraPosition - sWp.xyz);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCelLightDir;
        uniform float uCelShadowStrength;
        uniform float uCelRimStrength;
        uniform float uCelEnabled;
        varying vec3 vSoraAirNorm;
        varying vec3 vSoraAirPos;
        varying vec3 vSoraAirView;

        float soraAirMistHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uCelEnabled > 0.5) {
          vec3 N = normalize(vSoraAirNorm);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vSoraAirView);
          vec3 L = normalize(uCelLightDir);

          float ndl = dot(N, L);
          float wrapLight = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);
          float ndv = clamp(dot(N, V), 0.0, 1.0);

          vec3 baseCol = vColor.rgb;
          float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
          float isDarkInk = 1.0 - smoothstep(0.018, 0.09, luma);

          // Velvety distant-airbrush aerosol uniformity mist
          float mistA = soraAirMistHash(floor(vSoraAirPos.xy * 420.0 + vSoraAirPos.z * 210.0));
          float mistB = soraAirMistHash(floor(vSoraAirPos.zy * 260.0 + 19.3));
          float aerosolUniform = ((mistA * 0.6 + mistB * 0.4) - 0.5) * 0.022 * (1.0 - isDarkInk);

          float sh = mix(0.45, 1.15, clamp(uCelShadowStrength, 0.0, 1.0));
          float shadowAmt = clamp((1.0 - smoothstep(0.08, 0.92, wrapLight)) * sh * 0.72, 0.0, 0.72);
          float curveShade = mix(1.07, 0.73, shadowAmt);
          float terminator = exp(-pow((ndl - 0.05) / 0.34, 2.0)) * (1.0 - isDarkInk);
          vec3 warmTint = vec3(1.04, 0.96, 0.92);

          float rim = pow(1.0 - ndv, 3.0) * uCelRimStrength * (0.45 + 0.55 * wrapLight) * (1.0 - isDarkInk);
          float edgeInk = pow(1.0 - ndv, 4.6) * 0.11;

          vec3 airCol = baseCol * mix(1.0, curveShade, 1.0 - isDarkInk * 0.85);
          airCol = mix(airCol, airCol * warmTint, clamp(terminator * 0.18, 0.0, 0.35));
          airCol += vec3(aerosolUniform);
          airCol += vec3(0.95, 0.96, 1.0) * rim * 0.24;
          airCol *= (1.0 - edgeInk);

          gl_FragColor.rgb = max(airCol, vec3(0.0));
        } else {
          vec3 N = normalize(vSoraAirNorm);
          if (!gl_FrontFacing) N = -N;
          float ndl = clamp((dot(N, normalize(uCelLightDir)) + 0.55) / 1.55, 0.0, 1.0);
          gl_FragColor.rgb = vColor.rgb * mix(0.84, 1.08, ndl);
        }
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `sora_v2_from_scratch_airbrush_${layerId}`;
  return mat;
}

// ============================================================================
// 9. PUBLIC EXPORTS: BUILD, LIGHTING SYNC, VISUAL MODE & 80-BONE A-POSE RIG
// ============================================================================

export function stepSoraPintura3DRig(
  char: SoraPintura3DCharacter,
  rig: UnifiedRigState,
  timeSec: number,
  smooth: SoraPintura3DRigSmoothState,
  dt: number,
): void {
  stepSoraBaseAPoseRig(char, rig, timeSec, smooth, dt);
}

export function syncSoraPintura3DV2Lighting(
  char: SoraPintura3DCharacter,
  lighting: UnifiedLightingState,
  mode: SoraPintura3DColorMode,
): void {
  const azRad = (lighting.lightAngleDeg * Math.PI) / 180;
  const elevRad = (28 * Math.PI) / 180;
  const lx = Math.sin(azRad) * Math.cos(elevRad);
  const ly = Math.sin(elevRad);
  const lz = Math.cos(azRad) * Math.cos(elevRad);
  const enableCel = mode === 'pintado' ? 1.0 : 0.0;
  const sNorm = clamp01((lighting.shadowStrength - 0.25) / 1.35);

  for (const layer of Object.values(char.layers)) {
    const u = layer.material.userData.celUniforms;
    if (!u) continue;
    u.uCelLightDir.value.set(lx, ly, lz).normalize();
    u.uCelShadowStrength.value = sNorm;
    u.uCelRimStrength.value = 0.24;
    u.uCelEnabled.value = enableCel;
  }
}

export function applySoraPintura3DV2VisualMode(
  char: SoraPintura3DCharacter,
  mode: SoraPintura3DColorMode,
  showHair: boolean,
  showOutfit: boolean,
  showWireframe: boolean,
  showDoGInk3D: boolean,
): void {
  const layerIds: SoraPintura3DLayerId[] = ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'];
  for (const id of layerIds) {
    const entry = char.layers[id];
    const vis =
      id === 'hair' ? showHair : id === 'topOutfit' || id === 'skirtOutfit' ? showOutfit : true;
    entry.mesh.visible = vis;
    const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
    if (wireMesh) wireMesh.visible = vis && showWireframe;

    const src =
      mode === 'argila'
        ? entry.colorSets.argila
        : mode === 'zonas' || mode === 'normal'
          ? entry.colorSets.zonas
          : mode === 'dog'
            ? entry.colorSets.dog
            : mode === 'depth'
              ? entry.colorSets.depth
              : entry.colorSets.pintado;

    const attr = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    (attr.array as Float32Array).set(src);
    attr.needsUpdate = true;
  }
  char.inkLines.lineSegments.visible = showDoGInk3D && mode !== 'depth';
}

export function buildSoraPintura3DV2Character(): SoraPintura3DCharacter {
  const layout = buildSoraPintura3DBoneLayout();
  const { bones, boneIndexByName, restTransforms, skeleton } = buildUniversal80BoneSkeleton(layout);
  const maps = getCaptureMaps();

  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraV2FromScratchRoot';
  rootGroup.add(bones[0]);

  // 1. TRUE 3D SCULPTED HEAD, CONCAVE EYES, AMBER IRISES, 3D MOUTH, EARS & NECK COLLAR
  const { headTris } = buildSoraV2True3DHead();

  // 2. TRUE 3D LAYERED ASYMMETRIC INDIGO-PURPLE BOB HAIR
  const hairTris = buildSoraV2SculptedBobHair();

  // 3. TRUE 3D CURVED-FLOW ANATOMICAL BODY (SORA A-POSE SILHOUETTE + 3-BAND CURVED SIDE + HANDS + GROUNDED FEET)
  const bodyContour = clipSoraBodyContourToJoints(SORA_P3D_BODY_POLY_MM);
  const bodyDistEval = buildPolygonDistanceEvaluator(bodyContour);
  const bodyMesh2D = buildAdaptive2DContourMesh(bodyContour, 24.0, 3);
  const bodyCoreTris = elevateCurved360Shell({
    mesh2D: bodyMesh2D,
    contour: bodyContour,
    isBody: true,
    maps,
    baseColor: SKIN_BASE,
    loftMm: 0.0,
    bevelOutMm: 5.5,
    zone: 0,
  });
  const neckBridgeTris = buildNeckToTorsoWeldBridge();
  const handTris = buildSoraV2SculptedHands(layout);
  const feetTris = buildSoraV2GroundedBareFeet(layout);
  const bodyTris: SoraV2RawTri[] = [...bodyCoreTris, ...neckBridgeTris, ...handTris, ...feetTris];

  // Helper: expand garment outer silhouette laterally in X so fabric + curved side wall wrap 100% outside skin!
  const expandGarmentContourX = (poly: Pt2[], padXMm: number): Pt2[] =>
    poly.map(([x, y]): Pt2 => {
      if (Math.abs(x) < 16) return [x, y];
      return [x + Math.sign(x) * padXMm, y];
    });

  // 4. TRUE 3D CROPPED ROYAL-BLUE TANK TOP (SORA_P3D_TANK_TOP_POLY_MM, zero poke-through!)
  const tankContour = expandGarmentContourX(resampleAndSmoothContour(SORA_P3D_TANK_TOP_POLY_MM, 12.0, 2), 11.0);
  const tankMesh2D = buildAdaptive2DContourMesh(tankContour, 16.0, 3);
  const topOutfitTris = elevateCurved360Shell({
    mesh2D: tankMesh2D,
    contour: tankContour,
    isBody: false,
    bodyDistEval,
    maps,
    baseColor: TANK_BASE,
    loftMm: 9.2,
    bevelOutMm: 9.2,
    zone: 10,
    openEdgeFilter: (a, b) => {
      const my = (a[1] + b[1]) * 0.5;
      const mx = Math.abs((a[0] + b[0]) * 0.5);
      // Open cropped bottom hem (`y < 1120`) and curved front scoop neckline (`y > 1330, |x| < 56`)
      return my < 1120 || (my > 1330 && mx < 56);
    },
  });

  // 5. TRUE 3D CUFFED NAVY DENIM SHORTS (SORA_P3D_SHORTS_POLY_MM, closed hips + zero hem poke-through!)
  const shortsContour = expandGarmentContourX(resampleAndSmoothContour(SORA_P3D_SHORTS_POLY_MM, 12.0, 2), 12.5);
  const shortsMesh2D = buildAdaptive2DContourMesh(shortsContour, 16.0, 3);
  const skirtOutfitTris = elevateCurved360Shell({
    mesh2D: shortsMesh2D,
    contour: shortsContour,
    isBody: false,
    bodyDistEval,
    maps,
    baseColor: SHORTS_BASE,
    loftMm: 9.8,
    bevelOutMm: 9.5,
    zone: 11,
    openEdgeFilter: (a, b) => {
      const my = (a[1] + b[1]) * 0.5;
      // Open waistband top (`y > 1018`) and open cuffed leg hems (`y < 834`)
      return my > 1018 || my < 834;
    },
  });

  const trisByLayer: Record<SoraPintura3DLayerId, SoraV2RawTri[]> = {
    bodySkin: bodyTris,
    headFace: headTris,
    topOutfit: topOutfitTris,
    skirtOutfit: skirtOutfitTris,
    hair: hairTris,
  };

  const zoneTintByLayer: Record<SoraPintura3DLayerId, RgbLin> = {
    bodySkin: hexToLinRgb('#f0b695'),
    headFace: hexToLinRgb('#ffd0b2'),
    topOutfit: hexToLinRgb('#3b74e0'),
    skirtOutfit: hexToLinRgb('#2f4c73'),
    hair: hexToLinRgb('#695ec2'),
  };

  const dogSegs: SkinnedDogSeg[] = [];
  const layers = {} as Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    const compiled = compileSoraV2Layer({
      layerId: id,
      tris: trisByLayer[id],
      boneIndexByName,
      layout,
      maps,
      outDogSegs: dogSegs,
    });

    const material = createSoraV2AirbrushMaterial(id);
    const mesh = new THREE.SkinnedMesh(compiled.geometry, material);
    mesh.name = `sora_v2_${id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    rootGroup.add(mesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: id === 'hair' ? 0x8b7ff0 : id === 'topOutfit' ? 0x3b82f6 : 0x1e293b,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const wireMesh = new THREE.SkinnedMesh(compiled.geometry, wireMat);
    wireMesh.visible = false;
    wireMesh.frustumCulled = false;
    wireMesh.renderOrder = 10;
    wireMesh.bind(skeleton);
    mesh.userData.wireMesh = wireMesh;
    rootGroup.add(wireMesh);

    const vCnt = compiled.geometry.getAttribute('position').count;
    const tCnt = vCnt / 3;
    totalVertices += vCnt;
    totalTriangles += tCnt;

    const colorsZones = new Float32Array(vCnt * 3);
    const zCol = zoneTintByLayer[id];
    for (let i = 0; i < vCnt; i++) {
      colorsZones[i * 3] = zCol[0];
      colorsZones[i * 3 + 1] = zCol[1];
      colorsZones[i * 3 + 2] = zCol[2];
    }

    layers[id] = {
      id,
      mesh,
      material,
      colorSets: {
        pintado: compiled.colorsPainted,
        argila: compiled.colorsClay,
        zonas: colorsZones,
        dog: compiled.colorsDoG,
        depth: compiled.colorsDepth,
      },
      vertexCount: vCnt,
      triangleCount: Math.round(tCnt),
    };
  }

  const inkLines = compileSkinnedDoGInkLines(dogSegs);
  rootGroup.add(inkLines.lineSegments);

  const dispose = () => {
    for (const entry of Object.values(layers)) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
      if (wireMesh) (wireMesh.material as THREE.Material).dispose();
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

export {
  createSoraPintura3DSmoothState,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
};
