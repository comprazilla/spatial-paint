import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  buildGenshinCurvedFlowFront3D,
  type ArticulatedVertex3D,
  type CurvedFlowTriangle3D,
} from './genshinCurvedFlowFront3D';
import {
  SORA_P3D_DEPTH_GRIDS,
  SORA_P3D_SPRAY_GRIDS,
  type SoraP3DByteGrid,
  type SoraP3DSprayGrid,
} from './soraPintura3DExtractedData';
import { SORA_P3D_PALETTE } from './soraPintura3DLandmarker';
import {
  createSoraPintura3DSmoothState,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DInkLines,
  type SoraPintura3DLayerEntry,
  type SoraPintura3DLayerId,
  type SoraPintura3DRigSmoothState,
} from './soraPintura3DBuilder';
import type { UnifiedLightingState, UnifiedRigState } from '../components/unifiedEngineTypes';

/**
 * ÍNDIGO V2 — PROCESSO ÍNDIGO 360° + PINTURA DE SPRAY AÉREO À DISTÂNCIA + DoG + DEPTH 3D
 *
 * Evolução direta da Índigo 360° original (`buildGenshinCurvedFlowFront3D`: cabeça esculpida com
 * órbitas oculares côncavas reais, olhos dourados, boca 3D articulada, corpo curvo 360°, 10 dedos
 * com unhas, 10 dedos dos pés apoiados no chão, bob índigo 360°, regata azul royal e shorts jeans),
 * enriquecida com:
 *  1. Pintura de Spray Aéreo à Distância (aerógrafo uniforme de bico aberto com kernel Gaussiano
 *     multi-amostra + névoa fina no shader para uniformidade aveludada sem manchas);
 *  2. DoG (Difference-of-Gaussians: linhas de contorno 3D reais extraídas da malha e skinnadas nos
 *     80 ossos + modo visual DoG);
 *  3. Depth 3D (micro-relevo guiado pelos mapas de profundidade das vistas + modo visual Depth 3D Inferno).
 */

type RgbLin = [number, number, number];

// Exact metric conversion from Indigo 3D units (floor = -1214.0, hair apex = +185.5) -> Sora meters (0.000..1.735 m)
const INDIGO_FLOOR_Y = -1214.0;
const INDIGO_TOP_Y = 185.5;
const TARGET_HEIGHT_MM = 1735.0;
const INDIGO_TO_MM = TARGET_HEIGHT_MM / (INDIGO_TOP_Y - INDIGO_FLOOR_Y);
const MM_TO_M = 0.001;

const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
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

function hexLin(hex: string): RgbLin {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [
    srgbToLin(((n >> 16) & 255) / 255),
    srgbToLin(((n >> 8) & 255) / 255),
    srgbToLin((n & 255) / 255),
  ];
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function indigoToMm(pos: readonly [number, number, number]): [number, number, number] {
  return [
    pos[0] * INDIGO_TO_MM,
    (pos[1] - INDIGO_FLOOR_Y) * INDIGO_TO_MM,
    pos[2] * INDIGO_TO_MM,
  ];
}

function indigoToMeters(x: number, y: number, z: number): [number, number, number] {
  return [
    x * INDIGO_TO_MM * MM_TO_M,
    (y - INDIGO_FLOOR_Y) * INDIGO_TO_MM * MM_TO_M,
    z * INDIGO_TO_MM * MM_TO_M,
  ];
}

// ============================================================================
// 1. DECODED SPRAY, DoG & DEPTH 3D GRIDS + DISTANT AIRBRUSH SPRAY PROJECTOR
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

interface DecodedAirbrushMaps {
  sprays: Record<keyof typeof SORA_P3D_SPRAY_GRIDS, DecodedSpray>;
  depths: Record<keyof typeof SORA_P3D_DEPTH_GRIDS, DecodedScalar>;
}

let _cachedMaps: DecodedAirbrushMaps | null = null;

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function getDecodedAirbrushMaps(): DecodedAirbrushMaps {
  if (_cachedMaps) return _cachedMaps;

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

  _cachedMaps = {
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
  return _cachedMaps;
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
  const gr = lerp(
    lerp(g.linRgb[i00 + 1], g.linRgb[i10 + 1], tx),
    lerp(g.linRgb[i01 + 1], g.linRgb[i11 + 1], tx),
    ty,
  );
  const b = lerp(
    lerp(g.linRgb[i00 + 2], g.linRgb[i10 + 2], tx),
    lerp(g.linRgb[i01 + 2], g.linRgb[i11 + 2], tx),
    ty,
  );

  // Reject sheet white background bleed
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

/**
 * DISTANT AIRBRUSH SPRAY PROJECTOR ("Pintura de Spray Aéreo à Distância"):
 * Uses a wide-cone 7-tap Gaussian distant-nozzle footprint (`radiusMm = 18 mm`) so the sprayed
 * paint mist settles uniformly and velvet-smoothly across the 3D surface — ZERO sharp blotches,
 * ZERO harsh patch seams, keeping color tone cohesive from every angle!
 */
const AIRBRUSH_NOZZLE_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0.28],
  [1.0, 0.0, 0.12],
  [-1.0, 0.0, 0.12],
  [0.5, 0.866, 0.12],
  [-0.5, 0.866, 0.12],
  [0.5, -0.866, 0.12],
  [-0.5, -0.866, 0.12],
];

function sampleDistantAirbrushSpray(
  grid: DecodedSpray,
  xMm: number,
  yMm: number,
  radiusMm: number,
  acceptFilter: (rgb: RgbLin) => boolean,
): RgbLin | null {
  let accR = 0;
  let accG = 0;
  let accB = 0;
  let wSum = 0;

  for (let i = 0; i < AIRBRUSH_NOZZLE_OFFSETS.length; i++) {
    const [ox, oy, w] = AIRBRUSH_NOZZLE_OFFSETS[i];
    const s = sampleSprayRaw(grid, xMm + ox * radiusMm, yMm + oy * radiusMm);
    if (s && acceptFilter(s)) {
      accR += s[0] * w;
      accG += s[1] * w;
      accB += s[2] * w;
      wSum += w;
    }
  }
  if (wSum < 0.24) return null;
  const inv = 1 / wSum;
  return [accR * inv, accG * inv, accB * inv];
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

const SKIN_LIT = hexLin(SORA_P3D_PALETTE.skinLit);
const SKIN_BASE = hexLin(SORA_P3D_PALETTE.skinBase);
const SKIN_SHADE = hexLin(SORA_P3D_PALETTE.skinShade);
const SKIN_BLUSH = hexLin(SORA_P3D_PALETTE.skinBlush);
const TANK_LIT = hexLin(SORA_P3D_PALETTE.tankTopLit);
const TANK_BASE = hexLin(SORA_P3D_PALETTE.tankTopBase);
const TANK_SHADE = hexLin(SORA_P3D_PALETTE.tankTopShadow);
const SHORTS_BASE = hexLin(SORA_P3D_PALETTE.shortsBase);
const SHORTS_SHADE = hexLin(SORA_P3D_PALETTE.shortsShadow);
const HAIR_BASE = hexLin(SORA_P3D_PALETTE.hairBase);
const HAIR_LIT = hexLin(SORA_P3D_PALETTE.hairHighlightLavender);
const HAIR_SHADE = hexLin(SORA_P3D_PALETTE.hairShadow);

/**
 * Applies Sora's Distant Airbrush Spray pass onto an Indigo-architecture triangle vertex color.
 * Preserves 100% razor clarity on eyes, irises, catchlights, lashes, eyebrows, lips, teeth, nails
 * and dark ink lines while giving skin, clothes & bob hair a silky-uniform airbrushed finish!
 */
function applyDistantAirbrushToVertex(
  baseLin: RgbLin,
  layerId: SoraPintura3DLayerId,
  srcLayer: CurvedFlowTriangle3D['layer'],
  role: CurvedFlowTriangle3D['role'],
  xMm: number,
  yMm: number,
  zMm: number,
  nx: number,
  ny: number,
  nz: number,
  vMeta: ArticulatedVertex3D,
  maps: DecodedAirbrushMaps,
): RgbLin {
  // NEVER wash out eyes, irises, lashes, eyebrows, mouth interior, lips, or dark ink outlines!
  if (srcLayer === 'eyes') return baseLin;
  if (role === 'innerLine' || role === 'outerLine') return baseLin;
  if (
    (vMeta.upperLipWeight ?? 0) > 0.12 ||
    (vMeta.lowerLipWeight ?? 0) > 0.12 ||
    (vMeta.mouthCavityDepth ?? 0) > 0.05 ||
    (vMeta.eyelidWeight ?? 0) > 0.25
  ) {
    return baseLin;
  }
  const luma = baseLin[0] * 0.299 + baseLin[1] * 0.587 + baseLin[2] * 0.114;
  if (luma < 0.09) return baseLin; // preserve dark structural ink/lash/shadow crevices

  const ax = Math.abs(xMm);
  let col: RgbLin = [baseLin[0], baseLin[1], baseLin[2]];

  if (layerId === 'headFace' || layerId === 'bodySkin') {
    // Soft uniform airbrush leveling toward Sora's warm peach palette
    const airbrushWarm = mixRgb(SKIN_SHADE, SKIN_LIT, clamp01(0.54 + ny * 0.22 + nz * 0.16));
    col = mixRgb(col, SKIN_BASE, 0.22);
    col = mixRgb(col, airbrushWarm, 0.18);

    // Distant 18 mm airbrush mist from Sora's front reference sheet
    const sprayGrid = layerId === 'headFace' ? maps.sprays.hairFrontHD : maps.sprays.bodySkinFront;
    const mist = sampleDistantAirbrushSpray(
      sprayGrid,
      xMm,
      yMm,
      18.0,
      (c) => c[0] > c[2] * 1.12 && c[0] > 0.34 && c[1] > 0.22,
    );
    if (mist) {
      col = mixRgb(col, mist, 0.20 * smoothstep(-0.35, 0.55, nz));
    }

    // Velvety distant airbrush peach blush on cheeks & knees
    if (layerId === 'headFace') {
      const cheekMist = 0.22 * gauss(ax - 41, 22) * gauss(yMm - 1516, 16) * smoothstep(0.1, 0.7, nz);
      col = mixRgb(col, SKIN_BLUSH, cheekMist);
    } else {
      const kneeMist = 0.16 * gauss(yMm - 515, 28) * smoothstep(0.1, 0.7, nz);
      const clavicleMist = 0.14 * gauss(yMm - 1358, 18) * smoothstep(0.2, 0.8, nz);
      col = mixRgb(col, SKIN_BLUSH, kneeMist);
      col = mixRgb(col, SKIN_LIT, clavicleMist);
    }
    return col;
  }

  if (layerId === 'topOutfit') {
    const mist = sampleDistantAirbrushSpray(
      maps.sprays.tankTopFront,
      xMm,
      yMm,
      18.0,
      (c) => c[2] > c[0] * 1.15,
    );
    col = mixRgb(col, TANK_BASE, 0.24);
    if (mist) col = mixRgb(col, mist, 0.34 * smoothstep(-0.4, 0.6, nz));
    // Soft uniform airbrush bust light & underbust mist
    const topLight = 0.20 * gauss(yMm - 1275, 48) * smoothstep(-0.2, 0.7, nz);
    const underShadow = 0.22 * gauss(yMm - 1192, 22) * smoothstep(-0.1, 0.6, nz);
    col = mixRgb(col, TANK_LIT, topLight);
    col = mixRgb(col, TANK_SHADE, underShadow);
    return col;
  }

  if (layerId === 'skirtOutfit') {
    const mist = sampleDistantAirbrushSpray(
      maps.sprays.shortsFront,
      xMm,
      yMm,
      18.0,
      (c) => c[2] > c[0] * 1.04 && c[0] < 0.35,
    );
    col = mixRgb(col, SHORTS_BASE, 0.22);
    if (mist) col = mixRgb(col, mist, 0.30 * smoothstep(-0.4, 0.6, nz));
    const hemMist = 0.18 * smoothstep(875, 815, yMm) + 0.12 * smoothstep(0.2, -0.7, nz);
    col = mixRgb(col, SHORTS_SHADE, clamp01(hemMist));
    return col;
  }

  if (layerId === 'hair') {
    const isBack = nz < -0.15;
    const mist = sampleDistantAirbrushSpray(
      isBack ? maps.sprays.hairBackHD : maps.sprays.hairFrontHD,
      xMm,
      yMm,
      20.0,
      (c) => c[2] > c[0] * 1.04 && c[2] > 0.04,
    );
    col = mixRgb(col, HAIR_BASE, 0.20);
    if (mist) col = mixRgb(col, mist, 0.30);

    // Uniform distant-airbrush lavender crown halo band (signature Indigo/Sora anime sheen!)
    const haloY = 1648 + Math.sin(xMm * 0.045) * 9.0 + (isBack ? 6.0 : -6.0);
    const haloMist = 0.34 * gauss(yMm - haloY, 20.0) * smoothstep(1545, 1615, yMm);
    const tipShade = 0.32 * smoothstep(1520, 1410, yMm);
    col = mixRgb(col, HAIR_SHADE, tipShade);
    col = mixRgb(col, HAIR_LIT, haloMist);
    return col;
  }

  // Fallback keeps subtle ambient uniformity
  return mixRgb(col, baseLin, 0.5 + 0.5 * Math.abs(nx));
}

// ============================================================================
// 2. 80-BONE UNIVERSAL SKELETON CALIBRATED TO INDIGO/SORA V-POSE JOINTS
// ============================================================================

function buildSoraV2IndigoBoneLayout(): ProceduralV2BoneLayout {
  // Hand finger chains calibrated directly along Indigo's V-Pose raised palms (wrist ~ ±415, +43)
  const buildVPoseFingers = (sgn: -1 | 1) => [
    {
      name: 'thumb',
      mcp: indigoToMeters(sgn * 432, 62, 6),
      pip: indigoToMeters(sgn * 448, 84, 10),
      dip: indigoToMeters(sgn * 458, 102, 12),
      tip: indigoToMeters(sgn * 468, 118, 14),
    },
    {
      name: 'index',
      mcp: indigoToMeters(sgn * 444, 72, 4),
      pip: indigoToMeters(sgn * 462, 92, 6),
      dip: indigoToMeters(sgn * 476, 108, 7),
      tip: indigoToMeters(sgn * 488, 124, 8),
    },
    {
      name: 'middle',
      mcp: indigoToMeters(sgn * 448, 60, 2),
      pip: indigoToMeters(sgn * 468, 76, 3),
      dip: indigoToMeters(sgn * 482, 90, 4),
      tip: indigoToMeters(sgn * 494, 104, 5),
    },
    {
      name: 'ring',
      mcp: indigoToMeters(sgn * 446, 46, 0),
      pip: indigoToMeters(sgn * 464, 60, 1),
      dip: indigoToMeters(sgn * 476, 72, 2),
      tip: indigoToMeters(sgn * 486, 84, 3),
    },
    {
      name: 'pinky',
      mcp: indigoToMeters(sgn * 440, 34, -2),
      pip: indigoToMeters(sgn * 455, 44, -1),
      dip: indigoToMeters(sgn * 465, 53, 0),
      tip: indigoToMeters(sgn * 474, 62, 1),
    },
  ];

  return {
    hips: indigoToMeters(0, -478, 0),
    pelvisCenter: indigoToMeters(0, -502, 0),
    spine: indigoToMeters(0, -372, 4),
    spine1: indigoToMeters(0, -280, 6),
    chest: indigoToMeters(0, -182, 4),
    neck: indigoToMeters(0, -76, 0),
    head: indigoToMeters(0, -28, 2),
    jaw: indigoToMeters(0, -19, 30),
    eyeL: indigoToMeters(-37, 31, 44),
    eyeR: indigoToMeters(37, 31, 44),
    eyelidUpL: indigoToMeters(-37, 39, 48),
    eyelidUpR: indigoToMeters(37, 39, 48),
    eyelidLoL: indigoToMeters(-37, 23, 46),
    eyelidLoR: indigoToMeters(37, 23, 46),
    upperLip: indigoToMeters(0, -16, 54),
    lowerLip: indigoToMeters(0, -22, 53),
    mouthCornerL: indigoToMeters(-14, -19, 48),
    mouthCornerR: indigoToMeters(14, -19, 48),
    crown: indigoToMeters(0, 148, 0),
    hairBackMid: indigoToMeters(0, 18, -86),
    hairBackTip: indigoToMeters(0, -68, -68),
    clavicleL: indigoToMeters(-42, -96, 6),
    clavicleR: indigoToMeters(42, -96, 6),
    // Exact Indigo deltoid pivot: shX = ±84, shY = -105!
    shoulderL: indigoToMeters(-84, -105, 0),
    shoulderR: indigoToMeters(84, -105, 0),
    elbowL: indigoToMeters(-270, -43, -4),
    elbowR: indigoToMeters(270, -43, -4),
    wristL: indigoToMeters(-415, 43, -4),
    wristR: indigoToMeters(415, 43, -4),
    fingersL: buildVPoseFingers(-1),
    fingersR: buildVPoseFingers(1),
    thighL: indigoToMeters(-66, -525, 0),
    thighR: indigoToMeters(66, -525, 0),
    shinL: indigoToMeters(-56, -825, 6),
    shinR: indigoToMeters(56, -825, 6),
    footL: indigoToMeters(-48, -1140, -6),
    footR: indigoToMeters(48, -1140, -6),
    heelL: indigoToMeters(-48, -1196, -34),
    heelR: indigoToMeters(48, -1196, -34),
    toeBaseL: indigoToMeters(-50, -1194, 48),
    toeBaseR: indigoToMeters(50, -1194, 48),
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
  const skeleton = new THREE.Skeleton(bones);
  return { bones, boneIndexByName, restTransforms, skeleton };
}

/**
 * Exact 80-bone skinning weights built directly from Indigo's native per-vertex anatomical
 * metadata (`jawWeight`, `upperLipWeight`, `lowerLipWeight`, `mouthCornerSide`, `eyelidWeight`,
 * `armSide`, `armWeight`, `fingerSide`, `fingerIdx`, `phalanxWeight`)!
 */
function computeSoraV2IndigoSkinWeights(
  xMm: number,
  yMm: number,
  zMm: number,
  layerId: SoraPintura3DLayerId,
  vMeta: ArticulatedVertex3D,
  boneIndexByName: Record<string, number>,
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

  // 1. Facial micro-rigging (3D mouth, jaw, lips, eyelids, eyes!)
  if (layerId === 'headFace') {
    const sfx = xMm < 0 ? 'L' : 'R';
    if ((vMeta.eyelidWeight ?? 0) > 0.05) {
      const ew = clamp01(vMeta.eyelidWeight ?? 0);
      assign([
        [`eyelidUp_${sfx}`, ew],
        ['head', 1 - ew],
      ]);
      return { idx: outIdx, w: outW };
    }
    if (vMeta.mouthCornerSide) {
      const cs = vMeta.mouthCornerSide < 0 ? 'L' : 'R';
      assign([
        [`mouthCorner_${cs}`, 0.85],
        ['head', 0.15],
      ]);
      return { idx: outIdx, w: outW };
    }
    if ((vMeta.upperLipWeight ?? 0) > 0.05) {
      const uw = clamp01(vMeta.upperLipWeight ?? 0);
      assign([
        ['upperLip', uw],
        ['head', 1 - uw],
      ]);
      return { idx: outIdx, w: outW };
    }
    if ((vMeta.lowerLipWeight ?? 0) > 0.05) {
      const lw = clamp01(vMeta.lowerLipWeight ?? 0);
      assign([
        ['lowerLip', lw],
        ['jaw', (1 - lw) * 0.6],
        ['head', (1 - lw) * 0.4],
      ]);
      return { idx: outIdx, w: outW };
    }
    if ((vMeta.jawWeight ?? 0) > 0.05) {
      const jw = clamp01(vMeta.jawWeight ?? 0);
      assign([
        ['jaw', jw],
        ['head', 1 - jw],
      ]);
      return { idx: outIdx, w: outW };
    }
    if (yMm < 1475) {
      const tHead = smoothstep(1408, 1472, yMm);
      assign([
        ['head', tHead],
        ['neck', 1 - tHead],
      ]);
      return { idx: outIdx, w: outW };
    }
    assign([['head', 1]]);
    return { idx: outIdx, w: outW };
  }

  // 2. Indigo Bob Hair (follows head + gentle back bob swing during walk!)
  if (layerId === 'hair') {
    const backTip = smoothstep(1540, 1415, yMm) * smoothstep(-25, -75, zMm);
    assign([
      ['head', 1 - backTip * 0.45],
      ['hairBack_mid', backTip * 0.45],
    ]);
    return { idx: outIdx, w: outW };
  }

  // 3. Arms, Hands & All 10 Fingers (strictly driven by Indigo's exact `armSide`/`armWeight` & `fingerIdx`!)
  if (layerId === 'bodySkin' && vMeta.armSide && (vMeta.armWeight ?? 0) > 0.01) {
    const sfx = vMeta.armSide < 0 ? 'L' : 'R';
    const aw = clamp01(vMeta.armWeight ?? 0);
    const ax = Math.abs(xMm);

    if (vMeta.fingerSide && vMeta.fingerIdx !== undefined && (vMeta.phalanxWeight ?? 0) > 0.02) {
      const fn = FINGER_NAMES[vMeta.fingerIdx] ?? 'middle';
      const pt = clamp01(vMeta.phalanxWeight ?? 0);
      const boneName = pt < 0.36 ? `${fn}1_${sfx}` : pt < 0.7 ? `${fn}2_${sfx}` : `${fn}3_${sfx}`;
      assign([
        [boneName, 0.88],
        [`hand_${sfx}`, 0.12],
      ]);
      return { idx: outIdx, w: outW };
    }

    if (ax > 495) {
      const tHand = smoothstep(495, 530, ax);
      assign([
        [`hand_${sfx}`, tHand],
        [`forearm_${sfx}`, 1 - tHand],
      ]);
      return { idx: outIdx, w: outW };
    }

    if (ax > 315) {
      const tFore = smoothstep(315, 360, ax);
      assign([
        [`forearm_${sfx}`, tFore],
        [`upperArm_${sfx}`, 1 - tFore],
      ]);
      return { idx: outIdx, w: outW };
    }

    assign([
      [`upperArm_${sfx}`, aw],
      [`clavicle_${sfx}`, (1 - aw) * 0.55],
      ['chest', (1 - aw) * 0.45],
    ]);
    return { idx: outIdx, w: outW };
  }

  // 4. Legs & Grounded Bare Feet (Y <= 865 mm)
  const sfx = xMm < 0 ? 'L' : 'R';
  const ax = Math.abs(xMm);
  if (yMm <= 865) {
    if (yMm < 95) {
      const tFoot = smoothstep(105, 68, yMm);
      const tToe = smoothstep(42, 74, zMm) * smoothstep(36, 18, yMm);
      if (tToe > 0.15) {
        assign([
          [`toeBase_${sfx}`, tToe * 0.8],
          [`foot_${sfx}`, 1 - tToe * 0.8],
        ]);
      } else {
        assign([
          [`foot_${sfx}`, tFoot],
          [`shin_${sfx}`, 1 - tFoot],
        ]);
      }
    } else if (yMm < 515) {
      const tKnee = smoothstep(465, 545, yMm);
      assign([
        [`thigh_${sfx}`, tKnee],
        [`shin_${sfx}`, 1 - tKnee],
      ]);
    } else {
      const tHip = smoothstep(765, 865, yMm);
      const centerMix = 1 - smoothstep(12, 48, ax);
      assign([
        ['hips', clamp01(tHip + centerMix * 0.55)],
        [`thigh_${sfx}`, Math.max(0.05, 1 - tHip) * (1 - centerMix * 0.45)],
      ]);
    }
    return { idx: outIdx, w: outW };
  }

  // 5. Torso Spine Chain (Hips -> Spine -> Chest -> Neck)
  if (yMm < 1030) {
    const tSp = smoothstep(955, 1030, yMm);
    assign([
      ['spine', tSp],
      ['hips', 1 - tSp],
    ]);
  } else if (yMm < 1190) {
    const tCh = smoothstep(1070, 1190, yMm);
    assign([
      ['chest', tCh],
      ['spine', 1 - tCh],
    ]);
  } else if (yMm < 1375) {
    assign([['chest', 1]]);
  } else {
    const tNeck = smoothstep(1375, 1418, yMm);
    assign([
      ['neck', tNeck],
      ['chest', 1 - tNeck],
    ]);
  }
  return { idx: outIdx, w: outW };
}

// ============================================================================
// 3. GEOMETRY COMPILER (DEPTH 3D RELIEF + DISTANT AIRBRUSH SPRAY + DoG EXTRACTION)
// ============================================================================

interface ExtractedDogSegment {
  p0: [number, number, number];
  p1: [number, number, number];
  col: RgbLin;
  sw0: { idx: [number, number, number, number]; w: [number, number, number, number] };
  sw1: { idx: [number, number, number, number]; w: [number, number, number, number] };
}

function compileIndigoLayerToSoraV2(opts: {
  layerId: SoraPintura3DLayerId;
  tris: ReadonlyArray<CurvedFlowTriangle3D>;
  boneIndexByName: Record<string, number>;
  maps: DecodedAirbrushMaps;
  outDogSegs: ExtractedDogSegment[];
}): {
  geometry: THREE.BufferGeometry;
  colorsPainted: Float32Array;
  colorsClay: Float32Array;
  colorsDoG: Float32Array;
  colorsDepth: Float32Array;
} {
  const { layerId, tris, boneIndexByName, maps, outDogSegs } = opts;

  const vCount = tris.length * 3;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colorsPainted = new Float32Array(vCount * 3);
  const colorsClay = new Float32Array(vCount * 3);
  const colorsDoG = new Float32Array(vCount * 3);
  const colorsDepth = new Float32Array(vCount * 3);
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  // Pass 1: Smooth vertex normals by spatial position (0.4 mm bucket) so airbrush & cel shading glide smoothly!
  const smoothNormMap = new Map<string, [number, number, number]>();
  const triVertMm: Array<[[number, number, number], [number, number, number], [number, number, number]]> =
    new Array(tris.length);
  const triFaceNorm: Array<[number, number, number]> = new Array(tris.length);

  // Also track shared edges to extract real geometric 3D DoG crease/silhouette lines!
  const edgeFirstFace = new Map<
    string,
    {
      nx: number;
      ny: number;
      nz: number;
      p0: [number, number, number];
      p1: [number, number, number];
      v0: ArticulatedVertex3D;
      v1: ArticulatedVertex3D;
      isInkTri: boolean;
    }
  >();

  const posKey = (p: [number, number, number]) =>
    `${Math.round(p[0] * 2.5)},${Math.round(p[1] * 2.5)},${Math.round(p[2] * 2.5)}`;

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const pA = indigoToMm(tri.a.rest);
    const pB = indigoToMm(tri.b.rest);
    const pC = indigoToMm(tri.c.rest);
    triVertMm[t] = [pA, pB, pC];

    const abx = pB[0] - pA[0];
    const aby = pB[1] - pA[1];
    const abz = pB[2] - pA[2];
    const acx = pC[0] - pA[0];
    const acy = pC[1] - pA[1];
    const acz = pC[2] - pA[2];

    const fnx = aby * acz - abz * acy;
    const fny = abz * acx - abx * acz;
    const fnz = abx * acy - aby * acx;
    const fLen = Math.hypot(fnx, fny, fnz) || 1;
    triFaceNorm[t] = [fnx / fLen, fny / fLen, fnz / fLen];

    for (const p of [pA, pB, pC]) {
      const k = posKey(p);
      const acc = smoothNormMap.get(k);
      if (acc) {
        acc[0] += fnx;
        acc[1] += fny;
        acc[2] += fnz;
      } else {
        smoothNormMap.set(k, [fnx, fny, fnz]);
      }
    }
  }

  const clayBase = hexLin('#d8d2c7');
  const clayShade = hexLin('#a89f92');
  const dogPaper = hexLin('#f7f4ec');
  const dogInk = hexLin(SORA_P3D_PALETTE.dogInk);
  const hairInk = hexLin('#201c38');
  const dogLineCap = layerId === 'hair' ? 900 : layerId === 'headFace' ? 500 : 700;
  let addedDogLines = 0;

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const [pA, pB, pC] = triVertMm[t];
    const [fnx, fny, fnz] = triFaceNorm[t];
    const verts: ReadonlyArray<{ p: [number, number, number]; meta: ArticulatedVertex3D }> = [
      { p: pA, meta: tri.a },
      { p: pB, meta: tri.b },
      { p: pC, meta: tri.c },
    ];

    const baseCol: RgbLin = [tri.colorLin[0], tri.colorLin[1], tri.colorLin[2]];
    const isInkRole = tri.role === 'innerLine' || tri.role === 'outerLine';

    // Real 3D DoG edge extraction from dihedral creases & painted ink strokes!
    if (addedDogLines < dogLineCap && tri.layer !== 'eyes') {
      const edgePairs: ReadonlyArray<[number, number]> = [
        [0, 1],
        [1, 2],
        [2, 0],
      ];
      for (let e = 0; e < 3; e++) {
        const [i0, i1] = edgePairs[e];
        const q0 = verts[i0].p;
        const q1 = verts[i1].p;
        const k0 = posKey(q0);
        const k1 = posKey(q1);
        const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        const prev = edgeFirstFace.get(ek);
        if (!prev) {
          edgeFirstFace.set(ek, {
            nx: fnx,
            ny: fny,
            nz: fnz,
            p0: q0,
            p1: q1,
            v0: verts[i0].meta,
            v1: verts[i1].meta,
            isInkTri: isInkRole,
          });
        } else {
          const edgeLen = Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]);
          const dihedralDot = prev.nx * fnx + prev.ny * fny + prev.nz * fnz;
          const isSharpCrease = dihedralDot < 0.56 && edgeLen > 2.8 && edgeLen < 38;
          const isSilhouetteInk = (isInkRole || prev.isInkTri) && edgeLen > 3.5 && edgeLen < 32 && (t % 3 === 0);
          if ((isSharpCrease || isSilhouetteInk) && addedDogLines < dogLineCap) {
            const lift = 0.85;
            const avgNx = (prev.nx + fnx) * 0.5;
            const avgNy = (prev.ny + fny) * 0.5;
            const avgNz = (prev.nz + fnz) * 0.5;
            const aLen = Math.hypot(avgNx, avgNy, avgNz) || 1;
            const ox = (avgNx / aLen) * lift;
            const oy = (avgNy / aLen) * lift;
            const oz = (avgNz / aLen) * lift;

            const l0: [number, number, number] = [q0[0] + ox, q0[1] + oy, q0[2] + oz];
            const l1: [number, number, number] = [q1[0] + ox, q1[1] + oy, q1[2] + oz];
            outDogSegs.push({
              p0: l0,
              p1: l1,
              col: layerId === 'hair' ? hairInk : dogInk,
              sw0: computeSoraV2IndigoSkinWeights(l0[0], l0[1], l0[2], layerId, verts[i0].meta, boneIndexByName),
              sw1: computeSoraV2IndigoSkinWeights(l1[0], l1[1], l1[2], layerId, verts[i1].meta, boneIndexByName),
            });
            addedDogLines++;
          }
        }
      }
    }

    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k;
      const i3 = vi * 3;
      const i4 = vi * 4;
      const [rawX, rawY, rawZ] = verts[k].p;
      const vMeta = verts[k].meta;

      // Smooth normal (keep face normal for sharp ink lines / eyes so crisp details stay sharp!)
      let nx = fnx;
      let ny = fny;
      let nz = fnz;
      if (!isInkRole && tri.layer !== 'eyes') {
        const acc = smoothNormMap.get(posKey(verts[k].p));
        if (acc) {
          const al = Math.hypot(acc[0], acc[1], acc[2]);
          if (al > 1e-6) {
            nx = acc[0] / al;
            ny = acc[1] / al;
            nz = acc[2] / al;
          }
        }
      }

      // UPGRADE: Subtle Depth 3D relief guided by Sora's Depth maps (never touches eyes, mouth or nails!)
      let x = rawX;
      let y = rawY;
      let z = rawZ;
      const depthSample =
        layerId === 'hair' || layerId === 'headFace'
          ? sampleScalar(nz < -0.1 ? maps.depths.headBackDepthHD : maps.depths.headFrontDepthHD, rawX, rawY)
          : sampleScalar(maps.depths.bodyDressedDepth, rawX, rawY);

      const allowDepthPush =
        !isInkRole &&
        tri.layer !== 'eyes' &&
        (vMeta.eyelidWeight ?? 0) < 0.05 &&
        (vMeta.upperLipWeight ?? 0) < 0.05 &&
        (vMeta.lowerLipWeight ?? 0) < 0.05 &&
        (vMeta.jawWeight ?? 0) < 0.05 &&
        rawY > 28; // keep grounded soles strictly at Y = 0.000 m!

      if (allowDepthPush) {
        const reliefMm = (depthSample - 0.5) * (layerId === 'hair' ? 2.4 : 1.4);
        x += nx * reliefMm;
        y += ny * reliefMm * 0.35;
        z += nz * reliefMm;
      }

      positions[i3] = x * MM_TO_M;
      positions[i3 + 1] = y * MM_TO_M;
      positions[i3 + 2] = z * MM_TO_M;
      normals[i3] = nx;
      normals[i3 + 1] = ny;
      normals[i3 + 2] = nz;

      // 1. Pintado (Indigo 360° + Uniform Distant Airbrush Spray!)
      const painted = applyDistantAirbrushToVertex(
        baseCol,
        layerId,
        tri.layer,
        tri.role,
        x,
        y,
        z,
        nx,
        ny,
        nz,
        vMeta,
        maps,
      );
      colorsPainted[i3] = painted[0];
      colorsPainted[i3 + 1] = painted[1];
      colorsPainted[i3 + 2] = painted[2];

      // 2. Argila (Warm sculptural clay)
      const clayK = clamp01(0.5 - ny * 0.26 - nz * 0.14);
      const cClay = mixRgb(clayBase, clayShade, clayK);
      colorsClay[i3] = cClay[0];
      colorsClay[i3 + 1] = cClay[1];
      colorsClay[i3 + 2] = cClay[2];

      // 3. Traço DoG (Difference-of-Gaussians map + 3D Fresnel curvature ink!)
      const dogSample = sampleScalar(maps.depths.bodyDressedDog, x, y);
      const rimDoG = smoothstep(0.45, 0.10, Math.abs(nz));
      const strokeBoost = isInkRole ? 0.85 : 0;
      const cDog = mixRgb(dogPaper, dogInk, clamp01(dogSample * 1.15 + rimDoG * 0.56 + strokeBoost));
      colorsDoG[i3] = cDog[0];
      colorsDoG[i3 + 1] = cDog[1];
      colorsDoG[i3 + 2] = cDog[2];

      // 4. Mapa Depth 3D (True world-Z + Depth map fused into Inferno colormap!)
      const zNorm = clamp01((z + 145) / 280);
      const cDepth = sampleInfernoLin(clamp01(zNorm * 0.82 + depthSample * 0.18));
      colorsDepth[i3] = cDepth[0];
      colorsDepth[i3 + 1] = cDepth[1];
      colorsDepth[i3 + 2] = cDepth[2];

      // 5. 80-Bone Skinning
      const sw = computeSoraV2IndigoSkinWeights(x, y, z, layerId, vMeta, boneIndexByName);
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

// ============================================================================
// 4. INDIGO-INSPIRED DISTANT AIRBRUSH SPRAY MATERIAL (DoubleSide + Uniform Mist)
// ============================================================================

function createSoraV2AirbrushMaterial(
  layerId: SoraPintura3DLayerId,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: layerId === 'hair' ? 0.58 : 0.78,
    metalness: 0.0,
    // Match Indigo's DoubleSide + fragment normal flip so ZERO dark backfaces ever appear!
    side: THREE.DoubleSide,
  });

  const celUniforms = {
    uCelLightDir: { value: new THREE.Vector3(-0.45, 0.55, 0.7).normalize() },
    uCelShadowStrength: { value: 0.45 },
    uCelRimStrength: { value: 0.22 },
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
        varying vec3 vAirWorldNorm;
        varying vec3 vAirWorldPos;
        varying vec3 vAirViewDir;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vAirWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        vec4 airWp = modelMatrix * vec4(transformed, 1.0);
        vAirWorldPos = airWp.xyz;
        vAirViewDir = normalize(cameraPosition - airWp.xyz);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCelLightDir;
        uniform float uCelShadowStrength;
        uniform float uCelRimStrength;
        uniform float uCelEnabled;
        varying vec3 vAirWorldNorm;
        varying vec3 vAirWorldPos;
        varying vec3 vAirViewDir;

        float airHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uCelEnabled > 0.5) {
          vec3 N = normalize(vAirWorldNorm);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vAirViewDir);
          vec3 L = normalize(uCelLightDir);

          float ndl = dot(N, L);
          float wrapLight = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);
          float ndv = clamp(dot(N, V), 0.0, 1.0);

          vec3 baseCol = vColor.rgb;
          float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
          float isDarkInk = 1.0 - smoothstep(0.018, 0.09, luma);

          // Fine distant-airbrush aerosol uniformity mist (silky smooth, zero blotches!)
          float mistA = airHash(floor(vAirWorldPos.xy * 420.0 + vAirWorldPos.z * 210.0));
          float mistB = airHash(floor(vAirWorldPos.zy * 260.0 + 19.3));
          float aerosolUniform = ((mistA * 0.6 + mistB * 0.4) - 0.5) * 0.022 * (1.0 - isDarkInk);

          // Indigo-style smooth wrap shading + warm terminator + soft Fresnel rim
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
          // Argila / Zonas / DoG / Depth 3D modes stay razor clean and readable!
          vec3 N = normalize(vAirWorldNorm);
          if (!gl_FrontFacing) N = -N;
          float ndl = clamp((dot(N, normalize(uCelLightDir)) + 0.55) / 1.55, 0.0, 1.0);
          gl_FragColor.rgb = vColor.rgb * mix(0.84, 1.08, ndl);
        }
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `indigo_v2_airbrush_${layerId}`;
  return mat;
}

// ============================================================================
// 5. 3D SKINNED DoG INK LINES BUILDER
// ============================================================================

function compileSoraV2DoGInkLines(segs: ReadonlyArray<ExtractedDogSegment>): SoraPintura3DInkLines {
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
    opacity: 0.44,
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
// 6. UNIVERSAL 80-BONE RIG STEPPING (V-POSE CALIBRATED: ANDAR, FALAR, BRAÇOS)
// ============================================================================

const _skinMat = new THREE.Matrix4();
const _vRest = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _vTmp = new THREE.Vector3();

export function stepIndigoV2Rig(
  char: SoraPintura3DCharacter,
  rig: UnifiedRigState,
  timeSec: number,
  smooth: SoraPintura3DRigSmoothState,
  dt: number,
): void {
  const { bones, boneIndexByName, restTransforms, skeleton, inkLines } = char;
  const damp = 1 - Math.exp(-9.0 * Math.min(0.05, dt));

  const isWalking = rig.action === 'walk';
  const isTalking = rig.expression === 'falando' || rig.mouthOpen > 0.08;

  // Indigo/Sora v2 starts in clean raised V-Pose (+28°):
  // - `armsUp` / `armPose = 1`: raises high & expressive (+0.32 rad);
  // - `walk`: lowers smoothly to natural walking sides (-1.18 rad) with stride swing;
  // - `idle` (`armPose = 0`): keeps clean V-Pose (`0.0 rad`) or scrubs smoothly if slider moves!
  const targetArmRad =
    rig.action === 'armsUp'
      ? 0.30
      : isWalking
        ? -1.18
        : rig.armPose > 0.01
          ? lerp(-1.05, 0.30, rig.armPose)
          : 0.0;

  smooth.walkMix = lerp(smooth.walkMix, isWalking ? 1 : 0, damp);
  smooth.talkMix = lerp(smooth.talkMix, isTalking ? 1 : 0, damp);
  smooth.armElevRad = lerp(smooth.armElevRad, targetArmRad, damp);
  smooth.smileMix = lerp(
    smooth.smileMix,
    rig.expression === 'sorrir' ? Math.max(0.45, rig.smile) : rig.smile,
    damp,
  );
  smooth.blinkMix = lerp(
    smooth.blinkMix,
    rig.expression === 'piscar' ? 1 : rig.blink,
    damp * 1.5,
  );

  for (let i = 0; i < bones.length; i++) {
    bones[i].position.copy(restTransforms[i].pos);
    bones[i].quaternion.copy(restTransforms[i].quat);
    bones[i].rotation.set(0, 0, 0);
  }

  const getB = (name: string): THREE.Bone => bones[boneIndexByName[name] ?? 0];

  if (!rig.paused) {
    const breath = Math.sin(timeSec * 2.1);
    getB('chest').position.y += breath * 0.0018;
    getB('head').rotation.x += Math.sin(timeSec * 1.1) * 0.012;
  }

  getB('head').rotation.y += rig.headYaw * 0.35;
  getB('head').rotation.x += rig.headPitch * 0.25;

  // 1. Abaixar / Subir os Braços
  if (Math.abs(smooth.armElevRad) > 0.001) {
    const a = smooth.armElevRad;
    getB('clavicle_L').rotation.z = -a * 0.14;
    getB('clavicle_R').rotation.z = a * 0.14;
    getB('upperArm_L').rotation.z = -a;
    getB('upperArm_R').rotation.z = a;
    getB('forearm_L').rotation.z = -a * 0.08;
    getB('forearm_R').rotation.z = a * 0.08;
  }

  // 10-Finger curl
  if (rig.fingerCurl > 0.005) {
    const c = rig.fingerCurl * 0.85;
    for (const sfx of ['L', 'R'] as const) {
      const sgn = sfx === 'L' ? 1 : -1;
      for (const fn of FINGER_NAMES) {
        const mult = fn === 'thumb' ? 0.55 : 1.0;
        getB(`${fn}1_${sfx}`).rotation.z = sgn * c * 0.5 * mult;
        getB(`${fn}2_${sfx}`).rotation.z = sgn * c * 0.78 * mult;
        getB(`${fn}3_${sfx}`).rotation.z = sgn * c * 0.65 * mult;
      }
    }
  }

  // 2. Andar (Walk cycle across hips, legs, bare feet, lowered swinging arms & bob hair)
  const wMix = smooth.walkMix;
  if (wMix > 0.001) {
    const phase = rig.paused ? rig.poseScrub * Math.PI * 2 : timeSec * 5.2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * 0.017;

    getB('hips').position.y += bob * wMix;
    getB('hips').rotation.y = stride * 0.06 * wMix;
    getB('spine').rotation.y = -stride * 0.04 * wMix;
    getB('chest').rotation.y = -stride * 0.05 * wMix;
    getB('chest').rotation.x = 0.025 * wMix;

    const hipL = stride * 0.42 * wMix;
    const hipR = -stride * 0.42 * wMix;
    const kneeL = Math.max(0, -Math.cos(phase)) * 0.55 * wMix;
    const kneeR = Math.max(0, Math.cos(phase)) * 0.55 * wMix;

    getB('thigh_L').rotation.x = -hipL;
    getB('thigh_R').rotation.x = -hipR;
    getB('shin_L').rotation.x = kneeL;
    getB('shin_R').rotation.x = kneeR;
    getB('foot_L').rotation.x = -kneeL * 0.34 + stride * 0.12 * wMix;
    getB('foot_R').rotation.x = -kneeR * 0.34 - stride * 0.12 * wMix;

    getB('upperArm_L').rotation.x = stride * 0.32 * wMix;
    getB('upperArm_R').rotation.x = -stride * 0.32 * wMix;
    getB('forearm_L').rotation.x = -Math.max(0, -stride) * 0.22 * wMix;
    getB('forearm_R').rotation.x = -Math.max(0, stride) * 0.22 * wMix;

    getB('hairBack_mid').rotation.x = 0.04 * wMix + Math.sin(phase * 2) * 0.025 * wMix;
  }

  // 3. Falar (3D Jaw + Upper/Lower Lips + Mouth Corners) & Auto-Blink
  if (Math.abs(smooth.smileMix) > 0.001) {
    const s = smooth.smileMix;
    getB('mouthCorner_L').position.x -= 0.0034 * s;
    getB('mouthCorner_L').position.y += 0.0030 * s;
    getB('mouthCorner_R').position.x += 0.0034 * s;
    getB('mouthCorner_R').position.y += 0.0030 * s;
  }

  if (smooth.talkMix > 0.001 || rig.mouthOpen > 0.01) {
    const wave = rig.paused
      ? 0.65
      : 0.5 + 0.34 * Math.sin(timeSec * 11.4) + 0.22 * Math.sin(timeSec * 17.8);
    const openAmt = clamp01(Math.max(rig.mouthOpen, wave * smooth.talkMix));
    getB('jaw').position.y -= 0.0095 * openAmt;
    getB('jaw').position.z -= 0.0022 * openAmt;
    getB('upperLip').position.y += 0.0018 * openAmt;
    getB('lowerLip').position.y -= 0.0044 * openAmt;
  }

  const autoBlink = rig.paused ? 0 : Math.pow(Math.max(0, Math.sin(timeSec * 0.68)), 52);
  const blinkAmt = clamp01(Math.max(smooth.blinkMix, autoBlink));
  if (blinkAmt > 0.001) {
    getB('eyelidUp_L').position.y -= 0.0145 * blinkAmt;
    getB('eyelidUp_L').position.z += 0.0012 * blinkAmt;
    getB('eyelidUp_R').position.y -= 0.0145 * blinkAmt;
    getB('eyelidUp_R').position.z += 0.0012 * blinkAmt;
  }

  bones[0].updateMatrixWorld(true);
  skeleton.update();

  // Zero-GC skinning of 3D DoG Ink Lines
  if (inkLines.lineSegments.visible && inkLines.segmentCount > 0) {
    const boneInverses = skeleton.boneInverses;
    const boneMats = skeleton.bones;
    const restPos = inkLines.restPositions;
    const livePos = inkLines.livePositions;
    const sIdx = inkLines.skinIndices;
    const sW = inkLines.skinWeights;
    const vertCount = restPos.length / 3;

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      _vRest.set(restPos[i3], restPos[i3 + 1], restPos[i3 + 2]);
      _vOut.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = sW[i4 + k];
        if (w < 1e-5) continue;
        const bI = sIdx[i4 + k];
        _skinMat.multiplyMatrices(boneMats[bI].matrixWorld, boneInverses[bI]);
        _vTmp.copy(_vRest).applyMatrix4(_skinMat).multiplyScalar(w);
        _vOut.add(_vTmp);
      }
      livePos[i3] = _vOut.x;
      livePos[i3 + 1] = _vOut.y;
      livePos[i3 + 2] = _vOut.z;
    }
    const posAttr = inkLines.lineSegments.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
  }
}

// ============================================================================
// 7. PUBLIC EXPORTS: BUILD, LIGHTING SYNC & VISUAL MODE
// ============================================================================

export function syncIndigoV2Lighting(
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
    u.uCelRimStrength.value = 0.22;
    u.uCelEnabled.value = enableCel;
  }
}

export function applyIndigoV2VisualMode(
  char: SoraPintura3DCharacter,
  mode: SoraPintura3DColorMode,
  showHair: boolean,
  showOutfit: boolean,
  showWireframe: boolean,
  showDoGInk3D: boolean,
): void {
  const layerIds: SoraPintura3DLayerId[] = [
    'bodySkin',
    'headFace',
    'topOutfit',
    'skirtOutfit',
    'hair',
  ];

  for (const id of layerIds) {
    const entry = char.layers[id];
    const vis =
      id === 'hair'
        ? showHair
        : id === 'topOutfit' || id === 'skirtOutfit'
          ? showOutfit
          : true;

    entry.mesh.visible = vis;
    const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
    if (wireMesh) {
      wireMesh.visible = vis && showWireframe;
    }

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

export function buildIndigoV2Character(): SoraPintura3DCharacter {
  const layout = buildSoraV2IndigoBoneLayout();
  const { bones, boneIndexByName, restTransforms, skeleton } = buildUniversal80BoneSkeleton(layout);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'IndigoV2Root';
  rootGroup.add(bones[0]);

  // 1. Build Indigo's battle-tested 360° procedural character mesh (complete head, concave eyes,
  //    3D mouth, body, 10 fingers w/ nails, 10 grounded bare toes, indigo bob wig, tank & denim shorts!)
  const indigoMesh = buildGenshinCurvedFlowFront3D('blue_genshin');
  const maps = getDecodedAirbrushMaps();

  const bucketByLayer: Record<SoraPintura3DLayerId, CurvedFlowTriangle3D[]> = {
    bodySkin: [],
    headFace: [],
    topOutfit: [],
    skirtOutfit: [],
    hair: [],
  };

  for (let i = 0; i < indigoMesh.triangles.length; i++) {
    const tri = indigoMesh.triangles[i];
    if (tri.isSideHairCutout) continue;
    if (tri.layer === 'headFace' || tri.layer === 'eyes') {
      bucketByLayer.headFace.push(tri);
    } else if (tri.layer === 'bodySkin') {
      bucketByLayer.bodySkin.push(tri);
    } else if (tri.layer === 'cropTop') {
      bucketByLayer.topOutfit.push(tri);
    } else if (tri.layer === 'shorts') {
      bucketByLayer.skirtOutfit.push(tri);
    } else if (tri.layer === 'frontHair' || tri.layer === 'backHair') {
      bucketByLayer.hair.push(tri);
    }
  }

  const zoneTintByLayer: Record<SoraPintura3DLayerId, RgbLin> = {
    bodySkin: hexLin('#f0b695'),
    headFace: hexLin('#ffd0b2'),
    topOutfit: hexLin('#3b74e0'),
    skirtOutfit: hexLin('#2f4c73'),
    hair: hexLin('#695ec2'),
  };

  const extractedDogSegs: ExtractedDogSegment[] = [];
  const layers = {} as Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    const compiled = compileIndigoLayerToSoraV2({
      layerId: id,
      tris: bucketByLayer[id],
      boneIndexByName,
      maps,
      outDogSegs: extractedDogSegs,
    });

    const material = createSoraV2AirbrushMaterial(id);
    const mesh = new THREE.SkinnedMesh(compiled.geometry, material);
    mesh.name = `indigo_v2_${id}`;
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

  const inkLines = compileSoraV2DoGInkLines(extractedDogSegs);
  rootGroup.add(inkLines.lineSegments);

  const dispose = () => {
    for (const entry of Object.values(layers)) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
      if (wireMesh) {
        (wireMesh.material as THREE.Material).dispose();
      }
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
