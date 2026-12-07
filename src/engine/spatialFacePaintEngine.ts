/**
 * spatialFacePaintEngine.ts
 *
 * Brand-new 100% from-scratch 3D Spatial Triangle-Painting Engine.
 * Built strictly from the user's portrait reference:
 *   /assets/aistudio/rosto_para_teste_no_blender_landmaker_ce432521.jpg
 *
 * NON-NEGOTIABLE ARCHITECTURE (Zero Cheating):
 *  - ZERO pre-built mesh (1650v / shell) dependency.
 *  - ZERO stacked rings, ZERO cones, ZERO cylinders, ZERO UV SphereGeometry primitives.
 *  - Every surface (face planes, eye cavities, emerald eyes, nose, nostrils, lips,
 *    oral cavity + teeth, bare oval human cranium, ears + pearls, neck + collar,
 *    and asymmetric silver-white bob hair) is generated directly from explicit
 *    adaptive, variable-size painted 3D triangles.
 *  - ZERO smoothing: every triangle emits 3 unshared vertices with a single flat
 *    painted solid color and a single flat per-triangle normal so every triangle,
 *    shadow facet, and contour triangle is 100% inspectable.
 *  - Full real-time 3D facial expression rebuild (blink, brow, smile, mouthOpen/talk,
 *    headYaw) matching FacePoseState used across the studio.
 */

import type { FaceExpressionId, FacePoseState } from './types';
import {
  applySpatialBodyAndHandPose,
  bakeSpatialBodyRigMeta,
  buildSpatialUpperBodyGeometry,
  createBodySkinPalette,
  DEFAULT_SPATIAL_BODY_POSE,
  evalUpperBodyTargetEdgeLen,
  shadeUpperBodyTriColor,
  SPATIAL_BODY_PRESETS,
  type BuiltUpperBodyGeometry,
  type NeckSeamHalfRing,
  type SpatialBodyPoseState,
  type SpatialBodyPresetId,
  type SpatialBodyRigMeta,
  type UpperBodySkinPalette,
} from './spatialUpperBodyEngine';

export {
  applySpatialBodyAndHandPose,
  DEFAULT_SPATIAL_BODY_POSE,
  SPATIAL_BODY_PRESETS,
  type SpatialBodyPoseState,
  type SpatialBodyPresetId,
  type SpatialBodyRigMeta,
};

export const SPATIAL_FACE_REF_URL =
  '/assets/aistudio/rosto_para_teste_no_blender_landmaker_ce432521.jpg';

export type SpatialViewKey = 'front' | 'slice8';
export type SpatialRebuildMode = 'base' | 'rebuildHD';

export interface SpatialPortraitSampler {
  width: number;
  height: number;
  /** Raw RGBA bytes from portrait image (length = width * height * 4) */
  data: Uint8ClampedArray;
}

export interface SpatialBuildOptions {
  rebuildMode?: SpatialRebuildMode;
  portraitSampler?: SpatialPortraitSampler | null;
}

/**
 * Extracts raw RGBA portrait pixels into a lightweight CPU sampler (max 512px)
 * so every flat-painted 3D triangle can sample its exact solid color directly
 * from the reference image without UV texture mapping or normal smoothing.
 */
export function createPortraitSamplerFromImage(
  img: HTMLImageElement
): SpatialPortraitSampler | null {
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(16, Math.round(natW * scale));
    const height = Math.max(16, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    return { width, height, data: imgData.data };
  } catch {
    return null;
  }
}

export type SpatialLandmarkZone =
  | 'silhouette'
  | 'cranium'
  | 'brow'
  | 'eye'
  | 'nose'
  | 'mouth'
  | 'cheek'
  | 'ear'
  | 'neck'
  | 'hair';

export interface SpatialLandmark2D {
  id: string;
  label: string;
  zone: SpatialLandmarkZone;
  view: SpatialViewKey;
  /** Normalized 0..1 X in the active view canvas */
  u: number;
  /** Normalized 0..1 Y in the active view canvas */
  v: number;
  /** Optional symmetric counterpart ID for synchronized bilateral editing */
  mirrorId?: string;
}

export interface SpatialBuildStepInfo {
  step: number;
  title: string;
  shortTitle: string;
  subtitle: string;
  recommendedView: SpatialViewKey;
  recommendedCam: {
    pos: [number, number, number];
    target: [number, number, number];
  };
}

export const SPATIAL_BUILD_STEPS: SpatialBuildStepInfo[] = [
  {
    step: 1,
    title: '1. Landmarker Frontal',
    shortTitle: '1. Captura',
    subtitle: 'Captura densa (100+ pontos) sobre a imagem frontal de referência',
    recommendedView: 'front',
    recommendedCam: { pos: [0, 8, 340], target: [0, 4, 0] },
  },
  {
    step: 2,
    title: '2. Pintura Frontal 3D',
    shortTitle: '2. Rosto 3D',
    subtitle: 'Triângulos pintados sem suavização: olhos, cavidades, nariz, boca + rebuild',
    recommendedView: 'front',
    recommendedCam: { pos: [16, 10, 315], target: [0, 4, 0] },
  },
  {
    step: 3,
    title: '3. Fatia de 8 (45° Crânio)',
    shortTitle: '3. Fatia 8',
    subtitle: 'Projeção lateral 45° sem cabelo para desenhar o crânio oval humano coerente',
    recommendedView: 'slice8',
    recommendedCam: { pos: [235, 18, 235], target: [0, 8, -8] },
  },
  {
    step: 4,
    title: '4. Crânio 360° + Orelhas',
    shortTitle: '4. Crânio',
    subtitle: 'Crânio oval fechado, orelhas com brincos e pescoço sem cabelo (zero suavização)',
    recommendedView: 'slice8',
    recommendedCam: { pos: [265, 14, 210], target: [0, 2, -10] },
  },
  {
    step: 5,
    title: '5. Cabelo Prateado 3D',
    shortTitle: '5. Cabelo',
    subtitle: 'Chanel assimétrico branco-prateado pintado em triângulos direcionais + contornos',
    recommendedView: 'front',
    recommendedCam: { pos: [115, 14, 325], target: [0, 6, -4] },
  },
  {
    step: 6,
    title: '6. Final + Expressões 3D',
    shortTitle: '6. Expressões',
    subtitle: 'Pintura espacial completa com piscar, falar, sorriso, foco e surpresa em 3D',
    recommendedView: 'front',
    recommendedCam: { pos: [54, 10, 330], target: [0, 4, -2] },
  },
  {
    step: 7,
    title: '7. Corpo Completo + Mãos + Pés',
    shortTitle: '7. Corpo Completo',
    subtitle: 'Corpo feminino inteiro dos ombros aos pés: quadril/glúteos/busto ajustáveis, mãos 5 dedos e pés com unhas em U',
    recommendedView: 'front',
    recommendedCam: { pos: [85, -370, 1340], target: [0, -405, -10] },
  },
];

export const SPATIAL_ZONE_COLOR: Record<SpatialLandmarkZone, string> = {
  silhouette: '#a78bfa',
  cranium: '#f472b6',
  brow: '#34d399',
  eye: '#2dd4bf',
  nose: '#fbbf24',
  mouth: '#fb7185',
  cheek: '#f9a8d4',
  ear: '#fb923c',
  neck: '#94a3b8',
  hair: '#e2e8f0',
};

export const SPATIAL_EXPRESSION_PRESETS: Record<
  Exclude<FaceExpressionId, 'personalizada'>,
  Pick<FacePoseState, 'smile' | 'mouthOpen' | 'brow' | 'blink'>
> = {
  neutra: { smile: 0.0, mouthOpen: 0.0, brow: 0.0, blink: 0.0 },
  sorriso: { smile: 0.72, mouthOpen: 0.06, brow: 0.16, blink: 0.04 },
  alegre: { smile: 0.96, mouthOpen: 0.44, brow: 0.36, blink: 0.14 },
  foco: { smile: 0.0, mouthOpen: 0.0, brow: -0.72, blink: 0.12 },
  surpresa: { smile: 0.12, mouthOpen: 0.78, brow: 0.88, blink: 0.0 },
};

export const DEFAULT_SPATIAL_FACE_POSE: FacePoseState = {
  preset: 'neutra',
  smile: 0,
  mouthOpen: 0,
  brow: 0,
  blink: 0,
  headYaw: 0,
  autoBlink: true,
};

/**
 * Rig deformation weights per unshared vertex of the flat-painted triangle mesh.
 * Allows real-time 60fps 3D blinking, eyebrow rebuild, smiling, and speaking
 * without ever smoothing the painted triangles.
 */
export interface SpatialPaintedMeshRigBuffers {
  /** Immutable rest positions (triCount * 9) */
  restPos: Float32Array;
  /** Mutable live deformed positions (triCount * 9) */
  livePos: Float32Array;
  /** Mutable flat per-triangle normals recomputed on deform (triCount * 9) */
  liveNorm: Float32Array;
  /** Immutable flat per-triangle linear RGB colors (triCount * 9) */
  colors: Float32Array;
  /** Crisp triangle edges for optional wireframe verification (triCount * 18) */
  wireRest: Float32Array;
  wireLive: Float32Array;
  /** Per-vertex semantic rebuild weights (length = triCount * 3) */
  upperLidW: Float32Array;
  lowerLidW: Float32Array;
  browW: Float32Array;
  browInnerW: Float32Array;
  jawW: Float32Array;
  upperLipW: Float32Array;
  lowerLipW: Float32Array;
  mouthCornerW: Float32Array;
  cheekSmileW: Float32Array;
  /** Side sign per vertex (-1 left, 0 center, +1 right) */
  sideSign: Int8Array;
  /** Part tag per triangle: 0=face, 1=eyes, 2=cranium, 3=ears, 4=neck, 5=hair, 6=oralCavity, 7=upperBody/arms, 8=hands/nails */
  triPart: Uint8Array;
  /** Indices of triangles with non-zero facial rig weights for fast 60fps expression updates */
  activeDeformTris: Uint32Array;
  /** Optional upper-body, shoulder, forearm-twist, bust/waist & 5-finger hand rig (Step 7+) */
  bodyRig?: SpatialBodyRigMeta | null;
  /** Internal flag to ensure full rest restoration when headYaw returns to 0 */
  _hadYaw?: boolean;
  /** Key 3D pivots derived from current landmarks */
  eyeCenterL: [number, number, number];
  eyeCenterR: [number, number, number];
  eyeRadius: number;
  jawPivot: [number, number, number];
  mouthCenter: [number, number, number];
  triCount: number;
}

export interface SpatialBuildResult {
  mesh: SpatialPaintedMeshRigBuffers;
  /** 3D point positions for the landmark visualizer */
  landmarkPoints3D: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    colorHex: number;
    radius: number;
  }>;
  /** Projected 2D front triangles for the Landmarker panel overlay */
  frontOverlayTris: Array<{
    pts: [[number, number], [number, number], [number, number]];
    fillCss: string;
    part: number;
  }>;
  /** Projected 45-degree ("fatia de 8") triangles for the side slice view */
  slice8OverlayTris: Array<{
    pts: [[number, number], [number, number], [number, number]];
    fillCss: string;
    part: number;
  }>;
  stats: {
    landmarkCount: number;
    triCount: number;
    faceTris: number;
    craniumTris: number;
    hairTris: number;
    bodyTris: number;
    handTris: number;
    rebuildTris: number;
  };
}

// ---------- Math & Color Helpers ----------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

function hexToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

type Vec3 = [number, number, number];

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// ---------- Coordinate Mapping (Portrait 0..1 <-> World 3D) ----------

const PORTRAIT_SCALE = 240;

export function frontUtoX(u: number): number {
  return (u - 0.5) * PORTRAIT_SCALE;
}

export function frontVtoY(v: number): number {
  return (0.5 - v) * PORTRAIT_SCALE;
}

export function xToFrontU(x: number): number {
  return 0.5 + x / PORTRAIT_SCALE;
}

export function yToFrontV(y: number): number {
  return 0.5 - y / PORTRAIT_SCALE;
}

/**
 * Projects a 3D point into the 45-degree ("fatia de 8", 1/8 turn = 45°) lateral canvas (0..1, 0..1).
 * Facing RIGHT in the slice8 view (+Z goes right, -Z goes left toward occiput).
 */
export function project3DToSlice8(x: number, y: number, z: number): [number, number] {
  const ang = Math.PI * 0.25; // exact 1/8 turn = 45 degrees
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  // Horizontal axis in slice8 looks from 45° front-right so front features face right (+u) and occiput goes left (-u)
  const rx = z * sa + x * ca * 0.48;
  const u = 0.54 + rx / PORTRAIT_SCALE;
  const v = 0.5 - y / PORTRAIT_SCALE;
  return [u, v];
}

// ---------- 104 Precision Landmarks (Frontal Portrait + 45° Fatia de 8 Cranium) ----------

export function createDefaultSpatialFaceLandmarks(): SpatialLandmark2D[] {
  const lms: SpatialLandmark2D[] = [];

  const addSingle = (
    id: string,
    label: string,
    zone: SpatialLandmarkZone,
    u: number,
    v: number,
    view: SpatialViewKey = 'front'
  ) => {
    lms.push({ id, label, zone, view, u, v });
  };

  const addSym = (
    baseId: string,
    label: string,
    zone: SpatialLandmarkZone,
    rightU: number, // > 0.50 (viewer's right, +X)
    v: number
  ) => {
    const leftU = Number((1.0 - rightU).toFixed(4));
    lms.push({
      id: `${baseId}_R`,
      label: `${label} (Dir)`,
      zone,
      view: 'front',
      u: rightU,
      v,
      mirrorId: `${baseId}_L`,
    });
    lms.push({
      id: `${baseId}_L`,
      label: `${label} (Esq)`,
      zone,
      view: 'front',
      u: leftU,
      v,
      mirrorId: `${baseId}_R`,
    });
  };

  // --- 1. FACE SILHOUETTE / JAW / FOREHEAD / CHIN (17 pts) ---
  addSingle('chin_tip', 'Ponta do Queixo', 'silhouette', 0.500, 0.758);
  addSym('chin_side', 'Lateral do Queixo', 'silhouette', 0.552, 0.742);
  addSym('jaw_low', 'Mandíbula Inferior', 'silhouette', 0.608, 0.706);
  addSym('jaw_angle', 'Ângulo Mandibular', 'silhouette', 0.654, 0.652);
  addSym('cheek_low', 'Bochecha Inferior', 'silhouette', 0.684, 0.576);
  addSym('cheek_zygo', 'Zigomático / Maçã', 'silhouette', 0.706, 0.478);
  addSym('temple_low', 'Têmpora Baixa', 'silhouette', 0.708, 0.402);
  addSym('temple_high', 'Têmpora Alta', 'silhouette', 0.688, 0.308);
  addSym('forehead_corner', 'Canto da Testa', 'cranium', 0.636, 0.236);
  addSingle('hairline_mid', 'Linha do Cabelo Centro', 'cranium', 0.500, 0.212);
  addSingle('skull_crown_front', 'Topo Crânio (Sem Cabelo)', 'cranium', 0.500, 0.088);

  // --- 2. EYEBROWS (REBUILD STRIP — 14 pts) ---
  addSym('brow_in', 'Sobrancelha Interna', 'brow', 0.542, 0.392);
  addSym('brow_in_top', 'Sobrancelha Int. Topo', 'brow', 0.546, 0.376);
  addSym('brow_mid', 'Sobrancelha Meio', 'brow', 0.592, 0.370);
  addSym('brow_arch', 'Arco Sobrancelha', 'brow', 0.636, 0.362);
  addSym('brow_arch_bot', 'Arco Sobrancelha Base', 'brow', 0.634, 0.376);
  addSym('brow_tail', 'Cauda Sobrancelha', 'brow', 0.678, 0.384);

  // --- 3. EYES & ORBITAL CAVITIES (REBUILD BLINK — 22 pts) ---
  addSym('eye_in', 'Canto Interno Olho', 'eye', 0.556, 0.451);
  addSym('eye_up_in', 'Pálpebra Sup. Interna', 'eye', 0.584, 0.418);
  addSym('eye_up_mid', 'Pálpebra Sup. Centro', 'eye', 0.612, 0.411);
  addSym('eye_up_out', 'Pálpebra Sup. Externa', 'eye', 0.640, 0.419);
  addSym('eye_out', 'Canto Externo Olho', 'eye', 0.658, 0.432);
  addSym('eye_wing', 'Ponta Delineado', 'eye', 0.669, 0.425);
  addSym('eye_lo_out', 'Pálpebra Inf. Externa', 'eye', 0.638, 0.456);
  addSym('eye_lo_mid', 'Pálpebra Inf. Centro', 'eye', 0.608, 0.464);
  addSym('eye_lo_in', 'Pálpebra Inf. Interna', 'eye', 0.578, 0.460);
  addSym('eye_crease', 'Côncavo Orbital Sup.', 'eye', 0.612, 0.395);
  addSym('eye_iris', 'Centro Íris Esmeralda', 'eye', 0.606, 0.436);

  // --- 4. NOSE & NOSTRIL CAVITIES (11 pts) ---
  addSingle('nose_radix', 'Raiz Nasal (Glabella)', 'nose', 0.500, 0.435);
  addSingle('nose_bridge', 'Dorso Nasal', 'nose', 0.500, 0.498);
  addSingle('nose_tip', 'Ponta do Nariz', 'nose', 0.500, 0.546);
  addSingle('nose_base', 'Base Columela', 'nose', 0.500, 0.576);
  addSym('nose_side_mid', 'Lateral Dorso Nasal', 'nose', 0.517, 0.496);
  addSym('nose_wing', 'Asa Nasal', 'nose', 0.541, 0.559);
  addSym('nose_nostril', 'Cavidade Narina', 'nose', 0.523, 0.569);
  addSingle('philtrum_mid', 'Filtro Labial', 'nose', 0.500, 0.602);

  // --- 5. MOUTH, LIPS & ORAL CAVITY REBUILD (15 pts) ---
  addSingle('lip_cupid_mid', 'Arco Cupido Centro', 'mouth', 0.500, 0.625);
  addSym('lip_cupid_peak', 'Pico Arco Cupido', 'mouth', 0.524, 0.617);
  addSym('lip_up_side', 'Lábio Sup. Lateral', 'mouth', 0.548, 0.630);
  addSym('mouth_corner', 'Canto da Boca', 'mouth', 0.568, 0.642);
  addSingle('mouth_seam_mid', 'Linha Central Boca', 'mouth', 0.500, 0.643);
  addSym('mouth_seam_side', 'Linha Lateral Boca', 'mouth', 0.534, 0.643);
  addSym('lip_lo_side', 'Lábio Inf. Lateral', 'mouth', 0.544, 0.664);
  addSingle('lip_lo_mid', 'Lábio Inf. Centro', 'mouth', 0.500, 0.676);
  addSingle('sublabial_mid', 'Sombra Sublabial', 'mouth', 0.500, 0.696);

  // --- 6. CHEEK PLANES & EARS + PEARLS (12 pts) ---
  addSym('cheek_hi', 'Plano Luminoso Maçã', 'cheek', 0.628, 0.514);
  addSym('cheek_hollow', 'Plano Sombra Bochecha', 'cheek', 0.618, 0.612);
  addSym('ear_top', 'Topo Orelha', 'ear', 0.748, 0.406);
  addSym('ear_outer', 'Borda Hélice Orelha', 'ear', 0.758, 0.476);
  addSym('ear_lobe', 'Lóbulo Orelha', 'ear', 0.708, 0.566);
  addSym('ear_pearl', 'Brinco Pérola', 'ear', 0.707, 0.548);

  // --- 7. NECK & COLLAR (9 pts — slender feminine neck & crisp jawline!) ---
  addSym('neck_top', 'Pescoço Sob Mandíbula', 'neck', 0.574, 0.724);
  addSym('neck_mid', 'Pescoço Meio', 'neck', 0.570, 0.808);
  addSym('neck_base', 'Base Pescoço / Trapézio', 'neck', 0.608, 0.868);
  addSym('collar_side', 'Gola Preta Lateral', 'neck', 0.654, 0.884);
  addSingle('collar_mid', 'Gola Preta Centro', 'neck', 0.500, 0.932);

  // --- 8. ASYMMETRIC SILVER-WHITE BOB HAIR (14 pts, non-mirrored!) ---
  addSingle('hair_part', 'Risca Lateral Cabelo', 'hair', 0.405, 0.145);
  addSingle('hair_crown_top', 'Topo Volume Cabelo', 'hair', 0.508, 0.044);
  addSingle('hair_crown_L', 'Curva Topo Esq.', 'hair', 0.340, 0.104);
  addSingle('hair_crown_R', 'Curva Topo Dir.', 'hair', 0.665, 0.104);
  addSingle('hair_bang_1', 'Franja Diagonal 1', 'hair', 0.468, 0.212);
  addSingle('hair_bang_2', 'Franja Diagonal 2', 'hair', 0.568, 0.305);
  addSingle('hair_bang_3', 'Franja Ponta Têmpora', 'hair', 0.696, 0.402);
  addSingle('hair_mid_L', 'Lateral Cabelo Esq.', 'hair', 0.200, 0.440);
  addSingle('hair_mid_R', 'Lateral Cabelo Dir.', 'hair', 0.800, 0.440);
  addSingle('hair_low_L', 'Curva Baixa Esq.', 'hair', 0.196, 0.602);
  addSingle('hair_low_R', 'Curva Baixa Dir.', 'hair', 0.804, 0.602);
  addSingle('hair_tip_L1', 'Ponta Chanel Esq. Ext.', 'hair', 0.228, 0.698);
  addSingle('hair_tip_L2', 'Ponta Chanel Esq. Int.', 'hair', 0.318, 0.736);
  addSingle('hair_tip_R1', 'Ponta Chanel Dir. Ext.', 'hair', 0.772, 0.698);
  addSingle('hair_tip_R2', 'Ponta Chanel Dir. Int.', 'hair', 0.682, 0.736);

  // --- 9. 45° ("FATIA DE 8") DEPTH & OVAL HUMAN CRANIUM PROFILE (14 pts) ---
  // In slice8 view, u ≈ 0.54 + (z * 0.707 + x * 0.34) / 240
  addSingle('s8_hairline', 'Fatia8 Linha Cabelo', 'cranium', 0.702, 0.212, 'slice8');
  addSingle('s8_forehead', 'Fatia8 Testa', 'cranium', 0.720, 0.312, 'slice8');
  addSingle('s8_glabella', 'Fatia8 Glabela', 'nose', 0.716, 0.415, 'slice8');
  addSingle('s8_nose_tip', 'Fatia8 Ponta Nariz', 'nose', 0.768, 0.548, 'slice8');
  addSingle('s8_lips', 'Fatia8 Lábios', 'mouth', 0.726, 0.643, 'slice8');
  addSingle('s8_chin', 'Fatia8 Queixo', 'silhouette', 0.706, 0.758, 'slice8');
  addSingle('s8_throat', 'Fatia8 Garganta', 'neck', 0.582, 0.808, 'slice8');
  addSingle('s8_crown_top', 'Fatia8 Ápice Crânio', 'cranium', 0.510, 0.088, 'slice8');
  addSingle('s8_parietal', 'Fatia8 Parietal', 'cranium', 0.398, 0.165, 'slice8');
  addSingle('s8_occiput', 'Fatia8 Occipital (Oval)', 'cranium', 0.342, 0.365, 'slice8');
  addSingle('s8_subocciput', 'Fatia8 Base Crânio', 'cranium', 0.392, 0.548, 'slice8');
  addSingle('s8_nape', 'Fatia8 Nuca', 'neck', 0.476, 0.686, 'slice8');
  addSingle('s8_neck_back', 'Fatia8 Pescoço Costas', 'neck', 0.468, 0.802, 'slice8');
  addSingle('s8_ear_depth', 'Fatia8 Profundidade Orelha', 'ear', 0.512, 0.476, 'slice8');

  return lms;
}

// ---------- Spatial Painted-Triangle Accumulator (Zero Smoothing!) ----------

interface VertexRigMeta {
  upperLidW?: number;
  lowerLidW?: number;
  browW?: number;
  browInnerW?: number;
  jawW?: number;
  upperLipW?: number;
  lowerLipW?: number;
  mouthCornerW?: number;
  cheekSmileW?: number;
  sideSign?: -1 | 0 | 1;
}

interface PaintedTriRecord {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: VertexRigMeta;
  wb: VertexRigMeta;
  wc: VertexRigMeta;
  hex: string;
  rgb: [number, number, number];
  part: number; // 0=face, 1=eyes, 2=cranium, 3=ears, 4=neck, 5=hair, 6=oralCavity, 7=upperBody/arms, 8=hands/nails
  isContour?: boolean;
  isLash?: boolean;
  isPearl?: boolean;
  isNail?: boolean;
  isHemCap?: boolean;
  fingerId?: number;
  fingerU?: [number, number, number];
}

interface SpatialPoint {
  p: Vec3;
  w: VertexRigMeta;
}

function pt(x: number, y: number, z: number, w: VertexRigMeta = {}): SpatialPoint {
  return { p: [x, y, z], w };
}

function ptMid(a: SpatialPoint, b: SpatialPoint, t = 0.5, dz = 0): SpatialPoint {
  const mix = (va?: number, vb?: number) => lerp(va ?? 0, vb ?? 0, t);
  return {
    p: [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t), lerp(a.p[2], b.p[2], t) + dz],
    w: {
      upperLidW: mix(a.w.upperLidW, b.w.upperLidW),
      lowerLidW: mix(a.w.lowerLidW, b.w.lowerLidW),
      browW: mix(a.w.browW, b.w.browW),
      browInnerW: mix(a.w.browInnerW, b.w.browInnerW),
      jawW: mix(a.w.jawW, b.w.jawW),
      upperLipW: mix(a.w.upperLipW, b.w.upperLipW),
      lowerLipW: mix(a.w.lowerLipW, b.w.lowerLipW),
      mouthCornerW: mix(a.w.mouthCornerW, b.w.mouthCornerW),
      cheekSmileW: mix(a.w.cheekSmileW, b.w.cheekSmileW),
      sideSign: a.w.sideSign ?? b.w.sideSign ?? 0,
    },
  };
}

function createSpatialPainter() {
  const tris: PaintedTriRecord[] = [];

  const paintTri = (
    a: SpatialPoint,
    b: SpatialPoint,
    c: SpatialPoint,
    hex: string,
    part: number,
    outwardHint?: Vec3,
    flags?: { isContour?: boolean; isLash?: boolean; isPearl?: boolean }
  ) => {
    let p0 = a,
      p1 = b,
      p2 = c;
    if (outwardHint) {
      const e1x = p1.p[0] - p0.p[0],
        e1y = p1.p[1] - p0.p[1],
        e1z = p1.p[2] - p0.p[2];
      const e2x = p2.p[0] - p0.p[0],
        e2y = p2.p[1] - p0.p[1],
        e2z = p2.p[2] - p0.p[2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const dot = nx * outwardHint[0] + ny * outwardHint[1] + nz * outwardHint[2];
      if (dot < 0) {
        const tmp = p1;
        p1 = p2;
        p2 = tmp;
      }
    }
    tris.push({
      a: p0.p,
      b: p1.p,
      c: p2.p,
      wa: p0.w,
      wb: p1.w,
      wc: p2.w,
      hex,
      rgb: hexToLinearRgb(hex),
      part,
      isContour: flags?.isContour,
      isLash: flags?.isLash,
      isPearl: flags?.isPearl,
    });
  };

  /**
   * Paints an anatomical plane patch as 2 explicitly colored, flat-shaded triangles
   * with deliberate diagonal flow (diagAC = true splits A-C; false splits B-D).
   */
  const paintFacet = (
    a: SpatialPoint,
    b: SpatialPoint,
    c: SpatialPoint,
    d: SpatialPoint,
    hex1: string,
    hex2: string,
    part: number,
    diagAC = true,
    outwardHint?: Vec3,
    flags?: { isContour?: boolean; isLash?: boolean; isPearl?: boolean }
  ) => {
    if (diagAC) {
      paintTri(a, b, c, hex1, part, outwardHint, flags);
      paintTri(a, c, d, hex2, part, outwardHint, flags);
    } else {
      paintTri(a, b, d, hex1, part, outwardHint, flags);
      paintTri(b, c, d, hex2, part, outwardHint, flags);
    }
  };

  /**
   * Paints a thin sculptural ink-contour ribbon directly as triangles along two points
   * (so the triangles themselves create crisp outlines & shadow creases!).
   */
  const paintContourRibbon = (
    pts: SpatialPoint[],
    thickness: number,
    zBoost: number,
    hex: string,
    part: number,
    normalDir: Vec3 = [0, 0, 1]
  ) => {
    if (pts.length < 2) return;
    for (let i = 0; i < pts.length - 1; i++) {
      const pA = pts[i];
      const pB = pts[i + 1];
      const dx = pB.p[0] - pA.p[0];
      const dy = pB.p[1] - pA.p[1];
      const len = Math.hypot(dx, dy) || 1;
      const px = (-dy / len) * thickness;
      const py = (dx / len) * thickness;
      const a0 = pt(pA.p[0] - px * 0.5, pA.p[1] - py * 0.5, pA.p[2] + zBoost, pA.w);
      const a1 = pt(pA.p[0] + px * 0.5, pA.p[1] + py * 0.5, pA.p[2] + zBoost, pA.w);
      const b0 = pt(pB.p[0] - px * 0.5, pB.p[1] - py * 0.5, pB.p[2] + zBoost, pB.w);
      const b1 = pt(pB.p[0] + px * 0.5, pB.p[1] + py * 0.5, pB.p[2] + zBoost, pB.w);
      paintFacet(a0, b0, b1, a1, hex, hex, part, true, normalDir, { isContour: true });
    }
  };

  return { tris, paintTri, paintFacet, paintContourRibbon };
}

// ---------- Exact Portrait Color Palette (Sampled from Reference Image) ----------

const PAL = {
  // Skin tones (porcelain peach-ivory with warm rose-terracotta planes)
  skinHighlight: '#faebe0',
  skinLit: '#f4ded0',
  skinBase: '#ecccbc',
  skinWarm: '#e3bca9',
  skinRosy: '#dfa896',
  skinShadow: '#cf9b89',
  skinDeepShadow: '#b77f6f',
  skinUnderChin: '#9d685a',
  skinCrease: '#8a574b',
  // Contour ink triangles (stylized dark warm charcoal-brown)
  inkDark: '#231c1e',
  inkSoft: '#4c342f',
  inkBrow: '#554c4c',
  inkBrowDark: '#363032',
  // Emerald-teal eyes
  scleraLit: '#f5f8fa',
  scleraShade: '#cfd8df',
  scleraDeep: '#a6b3be',
  eyeSocketDark: '#271e22',
  irisOuter: '#0a5e56',
  irisMid: '#109c8a',
  irisBright: '#3be3c4',
  pupil: '#0c1014',
  catchlight: '#ffffff',
  // Lips & Oral Cavity
  lipUpperDark: '#c47b67',
  lipUpper: '#d58f7a',
  lipLower: '#e2a38d',
  lipLowerLit: '#f0c0ac',
  lipSeam: '#3a1b19',
  oralDark: '#38151b',
  oralMid: '#592028',
  teethLit: '#f4f0ea',
  teethShade: '#dcd4ca',
  tongue: '#ba5a60',
  // Bare Oval Cranium (Stage 3-4 without hair)
  skullFront: '#e8cdbf',
  skullCrown: '#dabba9',
  skullSide: '#caa694',
  skullOcciput: '#b38e7d',
  skullBase: '#977466',
  // Ears & Pearl Earrings
  earLit: '#f0cbb8',
  earAnti: '#e0b29e',
  earConcha: '#b57b6a',
  earDeep: '#8c5749',
  caruncle: '#cf837c',
  pearlLit: '#f5f8fc',
  pearlShade: '#adb7c4',
  // Neck & Crew Collar
  collarLit: '#252b36',
  collarDark: '#171b24',
  // Silver-White Asymmetric Layered Bob Hair
  hairWhite: '#eceff4',
  hairSilver: '#d3d8e0',
  hairMid: '#b5bcc7',
  hairShadow: '#88909f',
  hairDeep: '#5c6473',
  hairPartDark: '#3a414f',
  hairOutline: '#1c212b',
};

// ---------- Main Spatial 3D Builder (Steps 1 → 6) ----------

export function buildSpatialPaintedHead(
  landmarks: SpatialLandmark2D[],
  step: number,
  options?: SpatialBuildOptions
): SpatialBuildResult {
  const rebuildMode: SpatialRebuildMode = options?.rebuildMode ?? 'base';
  const portraitSampler: SpatialPortraitSampler | null = options?.portraitSampler ?? null;
  const isHD = rebuildMode === 'rebuildHD';
  const map = new Map<string, SpatialLandmark2D>();
  for (const lm of landmarks) map.set(lm.id, lm);

  const get = (id: string, fallbackU = 0.5, fallbackV = 0.5): { u: number; v: number } => {
    const m = map.get(id);
    return m ? { u: m.u, v: m.v } : { u: fallbackU, v: fallbackV };
  };

  // Convert slice8 depth landmark u -> world Z (centerline x=0)
  const slice8Z = (id: string, fallbackZ: number): number => {
    const m = map.get(id);
    if (!m) return fallbackZ;
    return ((m.u - 0.54) * PORTRAIT_SCALE) / Math.SQRT1_2;
  };

  // Key 3D depth anchors from the coherent 45° ("fatia de 8") projection
  const zHairline = slice8Z('s8_hairline', 55);
  const zForehead = slice8Z('s8_forehead', 61);
  const zGlabella = slice8Z('s8_glabella', 59.5);
  const zNoseTip = slice8Z('s8_nose_tip', 77.5);
  const zLips = slice8Z('s8_lips', 63);
  const zChin = slice8Z('s8_chin', 56);
  const zThroat = slice8Z('s8_throat', 14.3);
  const zCrownTop = slice8Z('s8_crown_top', -10);
  const zParietal = slice8Z('s8_parietal', -48);
  const zOcciput = slice8Z('s8_occiput', -67);
  const zSubOcciput = slice8Z('s8_subocciput', -50);
  const zNape = slice8Z('s8_nape', -21.0);
  const zNeckBack = slice8Z('s8_neck_back', -24.5);
  const zEarBase = slice8Z('s8_ear_depth', -9.5);

  const P = (id: string, z: number, w: VertexRigMeta = {}): SpatialPoint => {
    const lm = get(id);
    const x = frontUtoX(lm.u);
    const y = frontVtoY(lm.v);
    const sideSign: -1 | 0 | 1 = x > 1.5 ? 1 : x < -1.5 ? -1 : 0;
    return pt(x, y, z, { sideSign, ...w });
  };

  const painter = createSpatialPainter();
  const lmPoints3D: SpatialBuildResult['landmarkPoints3D'] = [];

  // Push all frontal landmarks as 3D inspection dots (Step 1+)
  const pushLmDot = (id: string, pos: Vec3, radius = 1.6) => {
    const lm = map.get(id);
    const colHex = lm ? hexToNumber(SPATIAL_ZONE_COLOR[lm.zone]) : 0x38bdf8;
    lmPoints3D.push({ id, x: pos[0], y: pos[1], z: pos[2], colorHex: colHex, radius });
  };

  // ==================== ANCHOR POINTS FOR FRONTAL FACE ====================

  // Centerline vertical facial spine
  const pHairlineMid = P('hairline_mid', zHairline);
  const pForeheadMid = pt(
    0,
    lerp(pHairlineMid.p[1], frontVtoY(get('nose_radix').v), 0.48),
    zForehead
  );
  const pBrowCenter = pt(0, frontVtoY(get('brow_in_R').v) + 1.5, zGlabella + 1.5, {
    browW: 0.45,
    browInnerW: 0.55,
  });
  const pNoseRadix = P('nose_radix', zGlabella - 1.2);
  const pNoseBridge = P('nose_bridge', lerp(zGlabella, zNoseTip, 0.49));
  const pNoseTip = P('nose_tip', zNoseTip + 0.1);
  const pNoseUnderTip = pt(0, pNoseTip.p[1] - 3.6, zNoseTip - 5.2);
  const pNoseBase = P('nose_base', zLips + 2.8);
  const pPhiltrum = P('philtrum_mid', zLips + 1.2, { upperLipW: 0.25 });

  // Mouth centerline (with rebuild weights)
  const pCupidMid = P('lip_cupid_mid', zLips + 2.6, { upperLipW: 0.85 });
  const pMouthSeamUp = P('mouth_seam_mid', zLips + 2.0, { upperLipW: 1.0 });
  const pMouthSeamLo = pt(pMouthSeamUp.p[0], pMouthSeamUp.p[1] - 0.35, zLips + 1.7, {
    lowerLipW: 1.0,
    jawW: 0.72,
  });
  const pLipLoMid = P('lip_lo_mid', zLips + 1.4, { lowerLipW: 0.85, jawW: 0.85 });
  const pSubLabial = P('sublabial_mid', zChin - 2.0, { jawW: 0.92 });
  const pChinFront = pt(0, lerp(pSubLabial.p[1], frontVtoY(get('chin_tip').v), 0.52), zChin + 1.5, {
    jawW: 0.98,
  });
  const pChinTip = P('chin_tip', zChin - 4.5, { jawW: 1.0 });
  // Tucked cleanly UP and BACK along the rising mandibular border (monotonically ordered with throatUpper -> zero fold-back & zero double-chin pouch!)
  const pUnderChin = pt(0, pChinTip.p[1] + 2.7, zChin - 19.0, { jawW: 0.65 });

  // Pivots for 3D facial animation (eyeballs seated anatomically inside the bony orbit!)
  const eyeLmR = get('eye_iris_R');
  const eyeLmL = get('eye_iris_L');
  const eyeCenterZ = zGlabella - 18.0;
  const eyeRadius = 10.4;
  const eyeCenterR: Vec3 = [frontUtoX(eyeLmR.u), frontVtoY(eyeLmR.v), eyeCenterZ];
  const eyeCenterL: Vec3 = [frontUtoX(eyeLmL.u), frontVtoY(eyeLmL.v), eyeCenterZ];
  const jawPivot: Vec3 = [0, frontVtoY(get('ear_outer_R').v) - 4, zEarBase + 6];
  const mouthCenter: Vec3 = [0, pMouthSeamUp.p[1], zLips - 4];

  // Store facial boundary nodes per side so Stage 3-4 cranium stitches seamlessly without T-junctions!
  type SideBoundary = {
    chinSide: SpatialPoint;
    jawLow: SpatialPoint;
    jawAngle: SpatialPoint;
    cheekLow: SpatialPoint;
    cheekZygo: SpatialPoint;
    templeLow: SpatialPoint;
    templeHigh: SpatialPoint;
    foreheadCorner: SpatialPoint;
    neckTop: SpatialPoint;
    neckMid: SpatialPoint;
    neckBase: SpatialPoint;
  };
  const sideBounds: Partial<Record<'R' | 'L', SideBoundary>> = {};

  // Build symmetric frontal face planes, eye cavities, emerald eyes, brows, nose, lips & rebuild strips
  for (const side of ['R', 'L'] as const) {
    const sgn: 1 | -1 = side === 'R' ? 1 : -1;
    const S = (base: string) => `${base}_${side}`;
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];

    // Silhouette / perimeter points (full human frontal/temporal/zygomatic curve framing the recessed eye orbit!)
    const chinSide = P(S('chin_side'), zChin - 9.0, { jawW: 0.96, sideSign: sgn });
    const jawLow = P(S('jaw_low'), zChin - 21.0, { jawW: 0.84, sideSign: sgn });
    const jawAngle = P(S('jaw_angle'), zEarBase + 13.0, { jawW: 0.56, sideSign: sgn });
    const cheekLow = P(S('cheek_low'), zEarBase + 27.0, {
      jawW: 0.28,
      cheekSmileW: 0.35,
      sideSign: sgn,
    });
    const cheekZygo = P(S('cheek_zygo'), zEarBase + 38.0, { cheekSmileW: 0.55, sideSign: sgn });
    const templeLow = P(S('temple_low'), zEarBase + 39.5, { browW: 0.15, sideSign: sgn });
    const templeHigh = P(S('temple_high'), zEarBase + 42.0, { browW: 0.10, sideSign: sgn });
    const foreheadCorner = P(S('forehead_corner'), zHairline - 6.5, { sideSign: sgn });

    // Inner facial landmarks
    const foreheadMidSide = pt(
      lerp(0, templeHigh.p[0], 0.54),
      lerp(pForeheadMid.p[1], templeHigh.p[1], 0.35),
      zForehead - 4.5,
      { browW: 0.18, sideSign: sgn }
    );

    // Eyebrow rebuild points (crisp proud sculpted brow arch!)
    const browInBot = P(S('brow_in'), zGlabella + 1.4, {
      browW: 1.0,
      browInnerW: 1.0,
      sideSign: sgn,
    });
    const browInTop = P(S('brow_in_top'), zGlabella + 1.2, {
      browW: 1.0,
      browInnerW: 1.0,
      sideSign: sgn,
    });
    const browMidBot = pt(
      frontUtoX(get(S('brow_mid')).u),
      frontVtoY(get(S('brow_mid')).v) - 1.5,
      zGlabella - 1.4,
      { browW: 1.0, browInnerW: 0.45, sideSign: sgn }
    );
    const browMidTop = P(S('brow_mid'), zGlabella - 1.6, {
      browW: 1.0,
      browInnerW: 0.45,
      sideSign: sgn,
    });
    const browArchTop = P(S('brow_arch'), zGlabella - 6.6, { browW: 1.0, sideSign: sgn });
    const browArchBot = P(S('brow_arch_bot'), zGlabella - 6.8, { browW: 1.0, sideSign: sgn });
    const browTail = P(S('brow_tail'), zEarBase + 46.2, { browW: 0.82, sideSign: sgn });

    // Orbital crease & eyelid rebuild ring (recessed cleanly INSIDE the orbital rim & temple silhouette!)
    const eyeIn = P(S('eye_in'), eyeCenterZ + 5.6, {
      upperLidW: 0.12,
      lowerLidW: 0.12,
      sideSign: sgn,
    });
    const eyeUpIn = P(S('eye_up_in'), eyeCenterZ + 8.4, { upperLidW: 0.85, sideSign: sgn });
    const eyeUpMid = P(S('eye_up_mid'), eyeCenterZ + 10.4, { upperLidW: 1.0, sideSign: sgn });
    const eyeUpOut = P(S('eye_up_out'), eyeCenterZ + 5.8, { upperLidW: 0.85, sideSign: sgn });
    const eyeOut = P(S('eye_out'), eyeCenterZ - 2.4, {
      upperLidW: 0.20,
      lowerLidW: 0.20,
      sideSign: sgn,
    });
    const eyeWing = P(S('eye_wing'), eyeCenterZ - 3.6, { upperLidW: 0.30, sideSign: sgn });
    const eyeLoOut = P(S('eye_lo_out'), eyeCenterZ + 5.4, {
      lowerLidW: 0.82,
      cheekSmileW: 0.35,
      sideSign: sgn,
    });
    const eyeLoMid = P(S('eye_lo_mid'), eyeCenterZ + 9.8, {
      lowerLidW: 1.0,
      cheekSmileW: 0.45,
      sideSign: sgn,
    });
    const eyeLoIn = P(S('eye_lo_in'), eyeCenterZ + 8.0, {
      lowerLidW: 0.78,
      cheekSmileW: 0.25,
      sideSign: sgn,
    });

    // Upper orbital crease + mid-eyelid dome fold (wraps cleanly over 3D eyeball during blink!)
    const creaseIn = pt(lerp(eyeIn.p[0], browInBot.p[0], 0.42), lerp(eyeUpIn.p[1], browInBot.p[1], 0.44), eyeCenterZ + 6.8, {
      upperLidW: 0.36,
      browW: 0.35,
      sideSign: sgn,
    });
    const creaseMid = P(S('eye_crease'), eyeCenterZ + 8.6, {
      upperLidW: 0.42,
      browW: 0.38,
      sideSign: sgn,
    });
    const creaseOut = pt(lerp(eyeUpOut.p[0], browArchBot.p[0], 0.45), lerp(eyeUpOut.p[1], browArchBot.p[1], 0.45), eyeCenterZ + 4.4, {
      upperLidW: 0.32,
      browW: 0.30,
      sideSign: sgn,
    });
    const lidFoldIn = pt(
      lerp(creaseIn.p[0], eyeUpIn.p[0], 0.52),
      lerp(creaseIn.p[1], eyeUpIn.p[1], 0.52),
      eyeCenterZ + 10.0,
      { upperLidW: 0.72, browW: 0.14, sideSign: sgn }
    );
    const lidFoldMid = pt(
      lerp(creaseMid.p[0], eyeUpMid.p[0], 0.52),
      lerp(creaseMid.p[1], eyeUpMid.p[1], 0.52),
      eyeCenterZ + 11.8,
      { upperLidW: 0.80, browW: 0.14, sideSign: sgn }
    );
    const lidFoldOut = pt(
      lerp(creaseOut.p[0], eyeUpOut.p[0], 0.52),
      lerp(creaseOut.p[1], eyeUpOut.p[1], 0.52),
      eyeCenterZ + 7.2,
      { upperLidW: 0.70, browW: 0.12, sideSign: sgn }
    );

    // Under-eye tear-trough / infraorbital plane
    const underEyeIn = pt(eyeLoIn.p[0], eyeLoIn.p[1] - 5.5, eyeCenterZ + 10.2, {
      cheekSmileW: 0.55,
      sideSign: sgn,
    });
    const underEyeMid = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 6.4, eyeCenterZ + 10.4, {
      cheekSmileW: 0.72,
      sideSign: sgn,
    });
    const underEyeOut = pt(eyeLoOut.p[0] + sgn * 1.4, eyeLoOut.p[1] - 5.2, eyeCenterZ + 5.2, {
      cheekSmileW: 0.65,
      sideSign: sgn,
    });

    // Nose side wall, sculpted tip bevel, alar wing & recessed nostril cavity
    const noseSideMid = P(S('nose_side_mid'), lerp(zGlabella, zNoseTip, 0.42) - 2.6, {
      sideSign: sgn,
    });
    const noseTipSide = pt(sgn * 3.8, pNoseTip.p[1] + 0.5, zNoseTip - 2.8, { sideSign: sgn });
    const noseAlarTop = pt(
      lerp(noseTipSide.p[0], frontUtoX(get(S('nose_wing')).u), 0.72),
      frontVtoY(get(S('nose_wing')).v) + 3.2,
      zLips + 7.2,
      { cheekSmileW: 0.22, sideSign: sgn }
    );
    const noseWing = P(S('nose_wing'), zLips + 5.8, { cheekSmileW: 0.28, sideSign: sgn });
    const noseNostrilOut = P(S('nose_nostril'), zLips + 5.6, { sideSign: sgn });
    const noseNostrilDeep = pt(noseNostrilOut.p[0] - sgn * 0.5, noseNostrilOut.p[1] + 0.9, zLips + 1.8, {
      sideSign: sgn,
    });

    // Cheek sculptural planes
    const cheekHi = P(S('cheek_hi'), zLips - 9.5, { cheekSmileW: 0.85, sideSign: sgn });
    const cheekHollow = P(S('cheek_hollow'), zLips - 15.5, {
      jawW: 0.42,
      cheekSmileW: 0.52,
      mouthCornerW: 0.32,
      sideSign: sgn,
    });
    const nasoLabial = pt(
      lerp(noseWing.p[0], cheekHi.p[0], 0.42),
      lerp(noseWing.p[1], frontVtoY(get(S('mouth_corner')).v), 0.54),
      zLips - 4.2,
      { cheekSmileW: 0.62, mouthCornerW: 0.48, sideSign: sgn }
    );

    // Mouth & Lips rebuild points
    const cupidPeak = P(S('lip_cupid_peak'), zLips + 2.2, { upperLipW: 0.90, sideSign: sgn });
    const lipUpSide = P(S('lip_up_side'), zLips - 1.5, {
      upperLipW: 0.72,
      mouthCornerW: 0.58,
      sideSign: sgn,
    });
    const mouthCorner = P(S('mouth_corner'), zLips - 7.5, {
      mouthCornerW: 1.0,
      upperLipW: 0.42,
      lowerLipW: 0.42,
      jawW: 0.36,
      sideSign: sgn,
    });
    const mouthSeamSideUp = P(S('mouth_seam_side'), zLips + 0.4, {
      upperLipW: 0.92,
      mouthCornerW: 0.42,
      sideSign: sgn,
    });
    const mouthSeamSideLo = pt(
      mouthSeamSideUp.p[0],
      mouthSeamSideUp.p[1] - 0.32,
      zLips + 0.1,
      { lowerLipW: 0.92, jawW: 0.68, mouthCornerW: 0.42, sideSign: sgn }
    );
    const lipLoSide = P(S('lip_lo_side'), zLips - 2.6, {
      lowerLipW: 0.76,
      jawW: 0.80,
      mouthCornerW: 0.52,
      sideSign: sgn,
    });
    const chinMidSide = pt(
      lerp(0, chinSide.p[0], 0.62),
      lerp(pSubLabial.p[1], chinSide.p[1], 0.56),
      zChin - 3.5,
      { jawW: 0.94, sideSign: sgn }
    );

    // Slender feminine neck lateral perimeter (neckTop sits high at jaw_low height so submental floor never sags!)
    const neckTop = P(S('neck_top'), zThroat - 3.5, { sideSign: sgn });
    const neckMid = P(S('neck_mid'), zThroat - 9.0, { sideSign: sgn });
    const neckBase = P(S('neck_base'), zThroat - 9.0, { sideSign: sgn });

    sideBounds[side] = {
      chinSide,
      jawLow,
      jawAngle,
      cheekLow,
      cheekZygo,
      templeLow,
      templeHigh,
      foreheadCorner,
      neckTop,
      neckMid,
      neckBase,
    };

    // Push landmark dots for Step 1 visualization
    pushLmDot(S('chin_side'), chinSide.p);
    pushLmDot(S('jaw_low'), jawLow.p);
    pushLmDot(S('jaw_angle'), jawAngle.p);
    pushLmDot(S('cheek_low'), cheekLow.p);
    pushLmDot(S('cheek_zygo'), cheekZygo.p);
    pushLmDot(S('temple_low'), templeLow.p);
    pushLmDot(S('temple_high'), templeHigh.p);
    pushLmDot(S('forehead_corner'), foreheadCorner.p);
    pushLmDot(S('brow_in'), browInBot.p);
    pushLmDot(S('brow_mid'), browMidTop.p);
    pushLmDot(S('brow_arch'), browArchTop.p);
    pushLmDot(S('brow_tail'), browTail.p);
    pushLmDot(S('eye_in'), eyeIn.p, 1.2);
    pushLmDot(S('eye_up_mid'), eyeUpMid.p, 1.2);
    pushLmDot(S('eye_out'), eyeOut.p, 1.2);
    pushLmDot(S('eye_lo_mid'), eyeLoMid.p, 1.2);
    pushLmDot(S('nose_wing'), noseWing.p, 1.2);
    pushLmDot(S('mouth_corner'), mouthCorner.p, 1.2);
    pushLmDot(S('cheek_hi'), cheekHi.p, 1.3);
    pushLmDot(S('neck_mid'), neckMid.p, 1.3);

    if (step < 2) continue;

    // ==================== STEP 2: PAINTED FRONTAL TRIANGLES (UNSMOOTHED!) ====================

    // Subtle warm right-side portrait shadow bias matching reference light from upper-left
    const isShadedSide = side === 'R';
    const skinForeheadA = isShadedSide ? PAL.skinLit : PAL.skinHighlight;
    const skinForeheadB = isShadedSide ? PAL.skinBase : PAL.skinLit;
    const skinCheekA = isShadedSide ? PAL.skinBase : PAL.skinLit;
    const skinCheekB = isShadedSide ? PAL.skinWarm : PAL.skinBase;
    const skinJawShadow = isShadedSide ? PAL.skinShadow : PAL.skinWarm;

    // 2A. Forehead (LARGE clean sculptural facets — adaptive triangle sizing!)
    painter.paintFacet(
      pHairlineMid,
      foreheadCorner,
      foreheadMidSide,
      pForeheadMid,
      PAL.skinHighlight,
      skinForeheadA,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      foreheadCorner,
      templeHigh,
      browArchTop,
      foreheadMidSide,
      skinForeheadB,
      PAL.skinWarm,
      0,
      false,
      outHint
    );
    painter.paintFacet(
      pForeheadMid,
      foreheadMidSide,
      browMidTop,
      browInTop,
      skinForeheadA,
      PAL.skinLit,
      0,
      true,
      outHint
    );
    painter.paintTri(pForeheadMid, browInTop, pBrowCenter, PAL.skinLit, 0, outHint);
    painter.paintTri(foreheadMidSide, browArchTop, browMidTop, skinForeheadB, 0, outHint);
    painter.paintFacet(
      templeHigh,
      templeLow,
      browTail,
      browArchTop,
      PAL.skinWarm,
      PAL.skinShadow,
      0,
      true,
      outHint
    );

    // 2B. Eyebrow Rebuild Strip (Articulated charcoal-brown painted triangles!)
    painter.paintFacet(
      browInTop,
      browMidTop,
      browMidBot,
      browInBot,
      PAL.inkBrow,
      PAL.inkBrowDark,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      browMidTop,
      browArchTop,
      browArchBot,
      browMidBot,
      PAL.inkBrow,
      PAL.inkBrowDark,
      0,
      true,
      outHint
    );
    painter.paintTri(browArchTop, browTail, browArchBot, PAL.inkBrowDark, 0, outHint);
    // Glabella / brow-to-crease skin triangles (stretch smoothly when frowning/surprised!)
    painter.paintTri(pBrowCenter, browInTop, browInBot, PAL.skinBase, 0, outHint);
    painter.paintTri(pBrowCenter, browInBot, pNoseRadix, PAL.skinWarm, 0, outHint);
    painter.paintFacet(
      browInBot,
      browMidBot,
      creaseMid,
      creaseIn,
      PAL.skinWarm,
      PAL.skinRosy,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      browMidBot,
      browArchBot,
      creaseOut,
      creaseMid,
      PAL.skinBase,
      PAL.skinWarm,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      browArchBot,
      browTail,
      templeLow,
      creaseOut,
      PAL.skinWarm,
      PAL.skinShadow,
      0,
      true,
      outHint
    );

    // 2C. Upper Eyelid Rebuild Strip (2-tier curved eyelid dome + deep 3D orbital cavity)
    painter.paintTri(pNoseRadix, browInBot, creaseIn, PAL.skinShadow, 0, outHint);
    painter.paintTri(pNoseRadix, creaseIn, eyeIn, PAL.skinDeepShadow, 0, outHint);
    painter.paintFacet(
      creaseIn,
      creaseMid,
      lidFoldMid,
      lidFoldIn,
      PAL.skinRosy,
      PAL.skinShadow,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      creaseMid,
      creaseOut,
      lidFoldOut,
      lidFoldMid,
      PAL.skinShadow,
      PAL.skinRosy,
      0,
      false,
      outHint
    );
    painter.paintFacet(
      lidFoldIn,
      lidFoldMid,
      eyeUpMid,
      eyeUpIn,
      PAL.skinWarm,
      PAL.skinRosy,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      lidFoldMid,
      lidFoldOut,
      eyeUpOut,
      eyeUpMid,
      PAL.skinRosy,
      PAL.skinShadow,
      0,
      false,
      outHint
    );
    painter.paintTri(creaseIn, lidFoldIn, eyeIn, PAL.skinShadow, 0, outHint);
    painter.paintTri(lidFoldIn, eyeUpIn, eyeIn, PAL.skinWarm, 0, outHint);
    painter.paintTri(creaseOut, eyeOut, lidFoldOut, PAL.skinWarm, 0, outHint);
    painter.paintTri(lidFoldOut, eyeOut, eyeUpOut, PAL.skinRosy, 0, outHint);
    painter.paintTri(creaseOut, templeLow, eyeOut, PAL.skinBase, 0, outHint);
    // Crisp dark orbital crease contour line
    painter.paintContourRibbon(
      [creaseIn, creaseMid, creaseOut],
      0.85,
      0.7,
      PAL.inkSoft,
      0,
      outHint
    );

    // Sealed 3D orbital eyelid rim + soft back cup (ZERO holes/voids around the eyeball from ANY angle!)
    const ec = side === 'R' ? eyeCenterR : eyeCenterL;
    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      pt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.16 : 0.10),
        lerp(lp.p[1], ec[1], 0.10),
        lp.p[2] - 3.6,
        lp.w
      )
    );
    const sockBackApex = pt(ec[0], ec[1], ec[2] - 4.5, { sideSign: sgn });
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      painter.paintFacet(
        lidLoop[i],
        lidLoop[ni],
        sockLoop[ni],
        sockLoop[i],
        PAL.skinDeepShadow,
        PAL.skinShadow,
        0,
        true,
        [0, 0, 1]
      );
      // Seal back of orbital cup so background can NEVER peek through the eye cavity!
      painter.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, PAL.skinDeepShadow, 1, [0, 0, 1]);
    }
    // Rosy inner tear-duct / caruncle wedge sealing the medial eye corner naturally!
    const caruncleTip = pt(
      lerp(eyeIn.p[0], ec[0], 0.22),
      eyeIn.p[1] + 0.1,
      eyeIn.p[2] - 1.2,
      eyeIn.w
    );
    painter.paintTri(eyeIn, sockLoop[1], caruncleTip, PAL.caruncle, 1, [0, 0, 1]);
    painter.paintTri(eyeIn, caruncleTip, sockLoop[7], PAL.caruncle, 1, [0, 0, 1]);

    // 3D Winged Eyeliner & Upper/Lower Eyelash Triangles (curved flush with the recessed orbital rim!)
    const lashA = pt(eyeIn.p[0], eyeIn.p[1] + 0.5, eyeIn.p[2] + 0.8, eyeIn.w);
    const lashB = pt(eyeUpIn.p[0], eyeUpIn.p[1] + 1.6, eyeUpIn.p[2] + 0.9, eyeUpIn.w);
    const lashC = pt(eyeUpMid.p[0], eyeUpMid.p[1] + 2.0, eyeUpMid.p[2] + 1.0, eyeUpMid.w);
    const lashD = pt(eyeUpOut.p[0], eyeUpOut.p[1] + 2.0, eyeUpOut.p[2] + 0.8, eyeUpOut.w);
    const lashWingTip = pt(eyeWing.p[0] + sgn * 1.0, eyeWing.p[1] + 1.8, eyeWing.p[2] + 0.3, eyeWing.w);
    painter.paintFacet(eyeIn, eyeUpIn, lashB, lashA, PAL.inkDark, PAL.inkDark, 0, true, outHint, { isLash: true });
    painter.paintFacet(eyeUpIn, eyeUpMid, lashC, lashB, PAL.inkDark, PAL.inkDark, 0, true, outHint, { isLash: true });
    painter.paintFacet(eyeUpMid, eyeUpOut, lashD, lashC, PAL.inkDark, PAL.inkDark, 0, true, outHint, { isLash: true });
    painter.paintFacet(eyeUpOut, eyeOut, lashWingTip, lashD, PAL.inkDark, PAL.inkDark, 0, true, outHint, { isLash: true });
    // Individual spiked upper eyelash accent triangles
    const spike1Base = ptMid(lashC, lashD, 0.35, 0.1);
    const spike1Tip = pt(spike1Base.p[0] + sgn * 1.1, spike1Base.p[1] + 2.2, spike1Base.p[2] + 0.2, lashC.w);
    painter.paintTri(lashC, spike1Base, spike1Tip, PAL.inkDark, 0, outHint, { isLash: true });
    const spike2Base = ptMid(lashD, lashWingTip, 0.35, 0.1);
    const spike2Tip = pt(spike2Base.p[0] + sgn * 1.3, spike2Base.p[1] + 1.9, spike2Base.p[2] - 0.1, lashD.w);
    painter.paintTri(lashD, spike2Base, spike2Tip, PAL.inkDark, 0, outHint, { isLash: true });

    // Lower lash contour ribbon
    painter.paintContourRibbon(
      [eyeIn, eyeLoIn, eyeLoMid, eyeLoOut, eyeOut],
      0.9,
      0.85,
      PAL.inkSoft,
      0,
      outHint
    );

    // 2D. Faceted Flat-Triangle 3D Emerald-Teal Eyeball (full wrap-around sclera seals the entire eye opening!)
    // (ZERO SphereGeometry — built from explicit faceted radial painted triangles!)
    const eyePt = (uOff: number, vOff: number, rBoost = 0): SpatialPoint => {
      const r = eyeRadius + rBoost;
      const d2 = uOff * uOff + vOff * vOff;
      const zLocal = d2 < r * r ? Math.sqrt(r * r - d2) : -Math.sqrt(Math.min(18, d2 - r * r)) * 0.55;
      return pt(ec[0] + uOff, ec[1] + vOff, ec[2] - 1.6 + zLocal, { sideSign: sgn });
    };
    const SECS = isHD ? 16 : 12;
    const rPupil = 2.4;
    const rIrisIn = 4.35;
    const rIrisOut = 5.85;
    const rLimbal = 6.5;
    const rSclera = 9.8;
    const rScleraWrap = 11.7; // Wraps completely past medial & lateral eyelid corners -> ZERO hole, zero peek!
    const pEyeCenter = eyePt(0, 0, 0.16);

    const ringPts = (rad: number, boost: number, xStretch = 1.0): SpatialPoint[] => {
      const arr: SpatialPoint[] = [];
      for (let i = 0; i < SECS; i++) {
        const a = (i / SECS) * Math.PI * 2;
        arr.push(eyePt(Math.cos(a) * rad * xStretch, Math.sin(a) * rad, boost));
      }
      return arr;
    };
    const rpPupil = ringPts(rPupil, 0.16);
    const rpIrisIn = ringPts(rIrisIn, 0.12);
    const rpIrisOut = ringPts(rIrisOut, 0.08);
    const rpLimbal = ringPts(rLimbal, 0.04);
    const rpSclera = ringPts(rSclera, -0.08, 1.10);
    const rpScleraWrap = ringPts(rScleraWrap, -0.45, 1.18);

    for (let i = 0; i < SECS; i++) {
      const ni = (i + 1) % SECS;
      const aMid = ((i + 0.5) / SECS) * Math.PI * 2;
      const isUpper = Math.sin(aMid) > 0.22;
      const isLowerBright = Math.sin(aMid) < -0.15;
      // Pupil
      painter.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], PAL.pupil, 1, [0, 0, 1]);
      // Inner luminous emerald-turquoise iris ring
      painter.paintFacet(
        rpPupil[i],
        rpIrisIn[i],
        rpIrisIn[ni],
        rpPupil[ni],
        isLowerBright ? PAL.irisBright : isUpper ? PAL.irisOuter : PAL.irisMid,
        isLowerBright ? PAL.irisBright : PAL.irisMid,
        1,
        true,
        [0, 0, 1]
      );
      // Outer teal iris ring
      painter.paintFacet(
        rpIrisIn[i],
        rpIrisOut[i],
        rpIrisOut[ni],
        rpIrisIn[ni],
        isUpper ? PAL.irisOuter : PAL.irisMid,
        isLowerBright ? PAL.irisMid : PAL.irisOuter,
        1,
        false,
        [0, 0, 1]
      );
      // Dark limbal ring
      painter.paintFacet(
        rpIrisOut[i],
        rpLimbal[i],
        rpLimbal[ni],
        rpIrisOut[ni],
        PAL.inkDark,
        PAL.irisOuter,
        1,
        true,
        [0, 0, 1]
      );
      // Sclera facets (upper shaded under upper eyelid)
      const scleraCol = isUpper ? PAL.scleraShade : PAL.scleraLit;
      painter.paintFacet(
        rpLimbal[i],
        rpSclera[i],
        rpSclera[ni],
        rpLimbal[ni],
        scleraCol,
        isUpper ? PAL.scleraDeep : PAL.scleraLit,
        1,
        true,
        [0, 0, 1]
      );
      // Extended wrap-around shaded sclera collar behind eyelid corners (100% seals the eye cavity!)
      painter.paintFacet(
        rpSclera[i],
        rpScleraWrap[i],
        rpScleraWrap[ni],
        rpSclera[ni],
        PAL.scleraShade,
        PAL.scleraDeep,
        1,
        true,
        [0, 0, 1]
      );
    }
    // Crisp white specular catchlight triangles (upper-left + tiny lower-right reflection!)
    const cl1 = eyePt(-2.1, 2.2, 0.36);
    const cl2 = eyePt(-0.6, 2.5, 0.36);
    const cl3 = eyePt(-1.4, 0.8, 0.36);
    painter.paintTri(cl1, cl3, cl2, PAL.catchlight, 1, [0, 0, 1]);
    const clB1 = eyePt(1.9, -1.7, 0.36);
    const clB2 = eyePt(2.8, -1.6, 0.36);
    const clB3 = eyePt(2.3, -2.5, 0.36);
    painter.paintTri(clB1, clB3, clB2, PAL.catchlight, 1, [0, 0, 1]);

    // 2E. Under-eye & Zygomatic Cheekbone Planes
    painter.paintFacet(
      eyeIn,
      eyeLoIn,
      underEyeIn,
      noseSideMid,
      PAL.skinWarm,
      PAL.skinBase,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      eyeLoIn,
      eyeLoMid,
      underEyeMid,
      underEyeIn,
      PAL.skinLit,
      PAL.skinBase,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      eyeLoMid,
      eyeLoOut,
      underEyeOut,
      underEyeMid,
      PAL.skinLit,
      skinCheekA,
      0,
      false,
      outHint
    );
    painter.paintTri(eyeLoOut, eyeOut, underEyeOut, PAL.skinBase, 0, outHint);
    painter.paintFacet(
      eyeOut,
      templeLow,
      cheekZygo,
      underEyeOut,
      PAL.skinWarm,
      PAL.skinShadow,
      0,
      true,
      outHint
    );

    // 2F. Sculpted 3D Nose Bridge, Side Walls, Rounded Alar Wings & Recessed Nostril Cavities
    const noseWallCol = isShadedSide ? PAL.skinShadow : PAL.skinWarm;
    painter.paintTri(pNoseRadix, eyeIn, noseSideMid, noseWallCol, 0, outHint);
    painter.paintTri(pNoseRadix, noseSideMid, pNoseBridge, PAL.skinHighlight, 0, outHint);
    painter.paintFacet(
      pNoseBridge,
      noseSideMid,
      noseTipSide,
      pNoseTip,
      PAL.skinHighlight,
      PAL.skinLit,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      noseSideMid,
      underEyeIn,
      noseAlarTop,
      noseTipSide,
      noseWallCol,
      PAL.skinBase,
      0,
      false,
      outHint
    );
    painter.paintTri(underEyeIn, noseWing, noseAlarTop, PAL.skinWarm, 0, outHint);
    // Refined sculpted nasal tip & curved alar wing
    painter.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, PAL.skinLit, 0, outHint);
    painter.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, PAL.skinBase, 0, outHint);
    painter.paintTri(noseAlarTop, noseWing, noseNostrilOut, PAL.skinWarm, 0, outHint);
    painter.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, PAL.skinShadow, 0, outHint);
    // Recessed warm-umber 3D nostril cavity triangles!
    painter.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, PAL.eyeSocketDark, 0, [0, -0.6, 0.8]);
    painter.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, PAL.inkSoft, 0, [0, -0.6, 0.8]);
    painter.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, PAL.skinDeepShadow, 0, [0, -0.5, 0.85]);
    painter.paintTri(noseNostrilDeep, noseWing, pNoseBase, PAL.skinShadow, 0, [0, -0.4, 0.9]);
    // Crisp dark contour around alar wing & nose base
    painter.paintContourRibbon([noseWing, noseNostrilOut, pNoseBase], 0.8, 0.7, PAL.inkSoft, 0, outHint);

    // 2G. Cheekbone, Nasolabial, Jaw & Chin Planes
    painter.paintFacet(
      underEyeIn,
      underEyeMid,
      cheekHi,
      nasoLabial,
      skinCheekA,
      PAL.skinLit,
      0,
      true,
      outHint
    );
    painter.paintTri(underEyeIn, nasoLabial, noseWing, PAL.skinBase, 0, outHint);
    painter.paintFacet(
      underEyeMid,
      underEyeOut,
      cheekZygo,
      cheekHi,
      PAL.skinLit,
      skinCheekB,
      0,
      false,
      outHint
    );
    painter.paintFacet(
      cheekZygo,
      cheekLow,
      cheekHollow,
      cheekHi,
      PAL.skinWarm,
      PAL.skinRosy,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      cheekHi,
      cheekHollow,
      mouthCorner,
      nasoLabial,
      skinCheekB,
      PAL.skinBase,
      0,
      true,
      outHint
    );
    painter.paintFacet(
      cheekLow,
      jawAngle,
      jawLow,
      cheekHollow,
      skinJawShadow,
      PAL.skinShadow,
      0,
      false,
      outHint
    );
    painter.paintFacet(
      cheekHollow,
      jawLow,
      chinSide,
      chinMidSide,
      PAL.skinBase,
      skinJawShadow,
      0,
      true,
      outHint
    );
    painter.paintTri(cheekHollow, chinMidSide, mouthCorner, PAL.skinBase, 0, outHint);
    painter.paintTri(mouthCorner, chinMidSide, lipLoSide, PAL.skinWarm, 0, outHint);
    painter.paintTri(lipLoSide, chinMidSide, pSubLabial, PAL.skinShadow, 0, outHint);
    painter.paintTri(pSubLabial, chinMidSide, pChinFront, PAL.skinLit, 0, outHint);
    painter.paintFacet(
      pChinFront,
      chinMidSide,
      chinSide,
      pChinTip,
      PAL.skinLit,
      PAL.skinShadow,
      0,
      true,
      outHint
    );

    // Philtrum & upper lip skin surround
    painter.paintTri(pNoseBase, noseWing, nasoLabial, PAL.skinWarm, 0, outHint);
    painter.paintTri(pNoseBase, nasoLabial, pPhiltrum, PAL.skinBase, 0, outHint);
    painter.paintTri(pPhiltrum, nasoLabial, cupidPeak, PAL.skinLit, 0, outHint);
    painter.paintTri(pPhiltrum, cupidPeak, pCupidMid, PAL.skinWarm, 0, outHint);
    painter.paintFacet(
      cupidPeak,
      nasoLabial,
      mouthCorner,
      lipUpSide,
      PAL.skinBase,
      PAL.skinWarm,
      0,
      true,
      outHint
    );

    // 2H. Articulated 3D Upper & Lower Lips + Lip Seam (Coral-Peach Vermilion)
    painter.paintFacet(
      pCupidMid,
      cupidPeak,
      mouthSeamSideUp,
      pMouthSeamUp,
      PAL.lipUpper,
      PAL.lipUpperDark,
      0,
      true,
      outHint
    );
    painter.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, PAL.lipUpper, 0, outHint);
    painter.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, PAL.lipUpperDark, 0, outHint);

    painter.paintFacet(
      pMouthSeamLo,
      mouthSeamSideLo,
      lipLoSide,
      pLipLoMid,
      PAL.lipLowerLit,
      PAL.lipLower,
      0,
      false,
      outHint
    );
    painter.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, PAL.lipUpper, 0, outHint);
    painter.paintTri(pLipLoMid, lipLoSide, pSubLabial, PAL.skinDeepShadow, 0, outHint);

    // Crisp dark lip-seam & sub-labial contour triangles
    painter.paintContourRibbon(
      [pMouthSeamUp, mouthSeamSideUp, mouthCorner],
      0.85,
      0.7,
      PAL.lipSeam,
      0,
      outHint
    );
    // Jawline crisp ink contour (signature illustrated portrait outline!)
    painter.paintContourRibbon(
      [pChinTip, chinSide, jawLow, jawAngle, cheekLow],
      1.15,
      0.4,
      PAL.inkDark,
      0,
      [sgn * 0.45, -0.35, 0.8]
    );

    // 2I. 3D Oral Cavity Interior + Faceted Ivory Teeth (Hidden when closed, revealed when talking!)
    const innerMouthZ = zLips - 12.5;
    const innerUpMid = pt(0, pMouthSeamUp.p[1] + 2.8, innerMouthZ, { upperLipW: 0.2 });
    const innerUpSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 2.0, innerMouthZ - 2.0, {
      sideSign: sgn,
    });
    const innerLoMid = pt(0, pMouthSeamLo.p[1] - 4.2, innerMouthZ, { jawW: 0.75 });
    const innerLoSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 3.0, innerMouthZ - 2.0, {
      jawW: 0.65,
      sideSign: sgn,
    });
    // Back dark oral wall
    painter.paintFacet(
      innerUpMid,
      innerUpSide,
      innerLoSide,
      innerLoMid,
      PAL.oralDark,
      PAL.oralMid,
      6,
      true,
      [0, 0, 1]
    );
    // Inner lip walls connecting parting lips cleanly into oral cavity (zero see-through holes!)
    painter.paintFacet(
      pMouthSeamUp,
      mouthSeamSideUp,
      innerUpSide,
      innerUpMid,
      PAL.oralMid,
      PAL.oralDark,
      6,
      true,
      [0, -0.8, 0.6]
    );
    painter.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, PAL.oralDark, 6, [0, -0.6, 0.8]);
    painter.paintFacet(
      pMouthSeamLo,
      innerLoMid,
      innerLoSide,
      mouthSeamSideLo,
      PAL.oralMid,
      PAL.tongue,
      6,
      true,
      [0, 0.8, 0.6]
    );
    painter.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, PAL.oralDark, 6, [0, 0.6, 0.8]);
    // Upper teeth row (recessed cleanly behind upper lip!)
    const teethZ = zLips - 3.6;
    const tUp0 = pt(0, pMouthSeamUp.p[1] + 2.4, teethZ);
    const tUp1 = pt(sgn * 6.8, pMouthSeamUp.p[1] + 2.2, teethZ - 1.5);
    const tUp2 = pt(sgn * 11.8, pMouthSeamUp.p[1] + 1.8, teethZ - 4.2);
    const tLo0 = pt(0, pMouthSeamUp.p[1] - 1.6, teethZ - 0.2);
    const tLo1 = pt(sgn * 6.6, pMouthSeamUp.p[1] - 1.4, teethZ - 1.6);
    const tLo2 = pt(sgn * 11.4, pMouthSeamUp.p[1] - 1.0, teethZ - 4.2);
    painter.paintFacet(tUp0, tUp1, tLo1, tLo0, PAL.teethLit, PAL.teethLit, 6, true, [0, 0, 1]);
    painter.paintFacet(tUp1, tUp2, tLo2, tLo1, PAL.teethShade, PAL.teethShade, 6, true, [0, 0, 1]);
  }

  // Centerline landmark dots
  pushLmDot('hairline_mid', pHairlineMid.p);
  pushLmDot('nose_radix', pNoseRadix.p);
  pushLmDot('nose_bridge', pNoseBridge.p);
  pushLmDot('nose_tip', pNoseTip.p);
  pushLmDot('nose_base', pNoseBase.p);
  pushLmDot('lip_cupid_mid', pCupidMid.p);
  pushLmDot('mouth_seam_mid', pMouthSeamUp.p);
  pushLmDot('lip_lo_mid', pLipLoMid.p);
  pushLmDot('chin_tip', pChinTip.p);

  // ==================== STEP 3 & 4: BARE OVAL HUMAN CRANIUM (NO HAIR!) + EARS + NECK ====================
  // Built from coherent 45° ("fatia de 8") skull contours using adaptive, non-repeated planar facets!
  if (step >= 3 && sideBounds.R && sideBounds.L) {
    const crownY = frontVtoY(get('skull_crown_front').v);
    const parietalY = frontVtoY(get('s8_parietal').v);
    const occiputY = frontVtoY(get('s8_occiput').v);
    const subOcciputY = frontVtoY(get('s8_subocciput').v);
    const napeY = frontVtoY(get('s8_nape').v);

    // Midline cranial spine (from hairline over oval dome down to occiput and nape!)
    const pCrownFront = pt(0, lerp(pHairlineMid.p[1], crownY, 0.56), lerp(zHairline, zCrownTop, 0.36));
    const pCrownTop = pt(0, crownY, zCrownTop);
    const pParietalMid = pt(0, parietalY, zParietal);
    const pOcciputMid = pt(0, occiputY, zOcciput);
    const pSubOcciputMid = pt(0, subOcciputY, zSubOcciput);
    const pNapeMid = pt(0, napeY, zNape);

    pushLmDot('skull_crown_front', pCrownTop.p, 1.8);

    let builtUpperBody: BuiltUpperBodyGeometry | null = null;
    let bodyPal: UpperBodySkinPalette | null = null;
    const neckSeamHalf: Partial<Record<'R' | 'L', NeckSeamHalfRing>> = {};
    const skullSides: Array<'R' | 'L'> = step === 3 ? ['R', 'L'] : ['R', 'L'];
    for (const side of skullSides) {
      const sgn: 1 | -1 = side === 'R' ? 1 : -1;
      const b = sideBounds[side]!;
      const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
      const backHint: Vec3 = [sgn * 0.32, 0.1, -0.92];

      // Adaptive oval cranium control nodes (full human frontal/temporal/parietal volume wider than orbits!)
      const pFrontDome = pt(sgn * 36.5, lerp(b.foreheadCorner.p[1], crownY, 0.52), lerp(b.foreheadCorner.p[2], zCrownTop, 0.36));
      const pTopLateral = pt(sgn * 38.0, crownY - 6.5, zCrownTop - 2.0);
      const pParietalBoss = pt(sgn * 51.0, parietalY - 6.0, zParietal + 14.0);
      const pTemporalMid = pt(sgn * 53.5, lerp(b.templeHigh.p[1], b.templeLow.p[1], 0.52), zEarBase + 10.0);
      const pTemporalBack = pt(sgn * 48.0, occiputY - 4.0, zOcciput + 20.0);
      const pMastoid = pt(sgn * 28.0, subOcciputY - 7.5, zEarBase - 12.0);
      const pOcciputSide = pt(sgn * 27.0, occiputY, zOcciput + 5.0);
      const pSubOcciputSide = pt(sgn * 22.0, subOcciputY, zSubOcciput + 6.5);
      const pNapeSide = pt(sgn * 17.2, napeY, zNape + 3.5);

      // Step 3 shows front + 3/4 lateral oval cranium silhouette; Step 4 seals full 360° back occiput + ears + neck!
      // Upper frontal-to-parietal dome (always drawn from Step 3+)
      painter.paintFacet(
        pHairlineMid,
        b.foreheadCorner,
        pFrontDome,
        pCrownFront,
        PAL.skullFront,
        PAL.skullCrown,
        2,
        true,
        [sgn * 0.3, 0.75, 0.55]
      );
      painter.paintFacet(
        pCrownFront,
        pFrontDome,
        pTopLateral,
        pCrownTop,
        PAL.skullCrown,
        PAL.skullCrown,
        2,
        true,
        [sgn * 0.25, 0.92, 0.2]
      );
      painter.paintFacet(
        b.foreheadCorner,
        b.templeHigh,
        pTemporalMid,
        pFrontDome,
        PAL.skullFront,
        PAL.skullSide,
        2,
        false,
        [sgn * 0.85, 0.3, 0.35]
      );
      painter.paintFacet(
        pFrontDome,
        pTemporalMid,
        pParietalBoss,
        pTopLateral,
        PAL.skullCrown,
        PAL.skullSide,
        2,
        true,
        sideHint
      );
      // Shared ear-root anchor loop sitting DIRECTLY on the lateral cranium/cheek wall (Step 4 ears stitch watertightly here!)
      const S_ear = (base: string) => `${base}_${side}`;
      const earTopRef = P(S_ear('ear_top'), zEarBase - 5.2, { sideSign: sgn });
      const earOuterRef = P(S_ear('ear_outer'), zEarBase - 8.2, { sideSign: sgn });
      const earLobeRef = P(S_ear('ear_lobe'), zEarBase - 2.0, { sideSign: sgn });

      const earRootTop = pt(
        lerp(b.templeLow.p[0], pTemporalMid.p[0], 0.45),
        earTopRef.p[1] - 3.2,
        zEarBase + 5.8,
        { sideSign: sgn }
      );
      const earRootMid = pt(
        lerp(b.cheekZygo.p[0], pTemporalMid.p[0], 0.42),
        earOuterRef.p[1] - 1.2,
        zEarBase + 5.6,
        { sideSign: sgn }
      );
      const earRootBot = pt(
        lerp(b.cheekLow.p[0], pMastoid.p[0], 0.22),
        earLobeRef.p[1] + 1.8,
        zEarBase + 2.8,
        { sideSign: sgn }
      );
      const earRootBackTop = pt(
        lerp(earRootTop.p[0], pTemporalMid.p[0], 0.45),
        earRootTop.p[1] - 1.5,
        zEarBase - 4.5,
        { sideSign: sgn }
      );
      const earRootBackBot = pt(
        lerp(earRootBot.p[0], pMastoid.p[0], 0.48),
        earRootBot.p[1] - 0.5,
        zEarBase - 5.5,
        { sideSign: sgn }
      );

      painter.paintTri(b.templeHigh, b.templeLow, pTemporalMid, PAL.skullSide, 2, [sgn * 0.9, 0.1, 0.3]);
      // Side of head stitched cleanly AROUND the ear-root socket (zero gaps, zero floating seam!)
      painter.paintTri(b.templeLow, earRootTop, pTemporalMid, PAL.skullSide, 2, [sgn * 0.92, 0.05, 0.25]);
      painter.paintFacet(b.templeLow, b.cheekZygo, earRootMid, earRootTop, PAL.skinShadow, PAL.skinWarm, 2, true, [sgn * 0.92, 0, 0.3]);
      painter.paintFacet(b.cheekZygo, b.cheekLow, earRootBot, earRootMid, PAL.skinShadow, PAL.skinDeepShadow, 2, true, [sgn * 0.9, -0.1, 0.3]);
      painter.paintTri(b.cheekLow, b.jawAngle, earRootBot, PAL.skinDeepShadow, 2, [sgn * 0.85, -0.25, 0.25]);
      painter.paintTri(b.jawAngle, pMastoid, earRootBot, PAL.skinDeepShadow, 2, [sgn * 0.85, -0.25, 0.05]);
      painter.paintTri(earRootBot, pMastoid, earRootBackBot, PAL.skinDeepShadow, 2, [sgn * 0.88, -0.15, -0.2]);
      painter.paintTri(pTemporalMid, earRootTop, earRootBackTop, PAL.skullSide, 2, [sgn * 0.92, 0.05, -0.15]);
      painter.paintFacet(pTemporalMid, earRootBackTop, earRootBackBot, pMastoid, PAL.skullSide, PAL.skullBase, 2, true, [sgn * 0.92, -0.05, -0.25]);

      // In Step 3 (before ears are added), cap the ear-root socket smoothly flush with the skull wall
      if (step < 4) {
        painter.paintTri(earRootTop, earRootMid, earRootBackTop, PAL.skullSide, 2, [sgn * 0.95, 0, 0.1]);
        painter.paintTri(earRootMid, earRootBot, earRootBackBot, PAL.skinShadow, 2, [sgn * 0.95, -0.1, 0.1]);
        painter.paintTri(earRootMid, earRootBackBot, earRootBackTop, PAL.skullSide, 2, [sgn * 0.95, 0, -0.05]);
      }

      // Parietal-to-occiput oval dome back (Step 3 draws R side & midline arc so 45° slice is 100% readable; Step 4 completes both sides fully!)
      if (step >= 4 || side === 'R') {
        painter.paintFacet(
          pCrownTop,
          pTopLateral,
          pParietalBoss,
          pParietalMid,
          PAL.skullCrown,
          PAL.skullSide,
          2,
          true,
          [sgn * 0.35, 0.72, -0.58]
        );
        painter.paintFacet(
          pParietalMid,
          pParietalBoss,
          pOcciputSide,
          pOcciputMid,
          PAL.skullSide,
          PAL.skullOcciput,
          2,
          false,
          backHint
        );
        painter.paintFacet(
          pParietalBoss,
          pTemporalMid,
          pTemporalBack,
          pOcciputSide,
          PAL.skullSide,
          PAL.skullOcciput,
          2,
          true,
          sideHint
        );
        painter.paintFacet(
          pTemporalMid,
          pMastoid,
          pSubOcciputSide,
          pTemporalBack,
          PAL.skullOcciput,
          PAL.skullBase,
          2,
          true,
          sideHint
        );
        painter.paintFacet(
          pOcciputMid,
          pOcciputSide,
          pSubOcciputSide,
          pSubOcciputMid,
          PAL.skullOcciput,
          PAL.skullBase,
          2,
          true,
          backHint
        );
        painter.paintTri(pOcciputSide, pTemporalBack, pSubOcciputSide, PAL.skullOcciput, 2, backHint);
        painter.paintFacet(
          pSubOcciputMid,
          pSubOcciputSide,
          pNapeSide,
          pNapeMid,
          PAL.skullBase,
          PAL.skinUnderChin,
          2,
          true,
          [sgn * 0.25, -0.35, -0.9]
        );
        painter.paintTri(pSubOcciputSide, pMastoid, pNapeSide, PAL.skullBase, 2, [sgn * 0.5, -0.35, -0.78]);
        painter.paintTri(pMastoid, b.jawAngle, b.neckTop, PAL.skinUnderChin, 2, [sgn * 0.75, -0.45, 0.2]);
        painter.paintTri(pMastoid, b.neckTop, pNapeSide, PAL.skinUnderChin, 2, [sgn * 0.65, -0.4, -0.6]);
      }

      // Under-jaw floor (connects chin/jaw to throat cleanly so looking from below is completely solid!)
      painter.paintTri(pChinTip, b.chinSide, pUnderChin, PAL.skinUnderChin, 4, [0, -0.95, 0.25]);
      painter.paintFacet(
        b.chinSide,
        b.jawLow,
        b.neckTop,
        pUnderChin,
        PAL.skinDeepShadow,
        PAL.skinUnderChin,
        4,
        true,
        [sgn * 0.35, -0.88, 0.25]
      );
      painter.paintTri(b.jawLow, b.jawAngle, b.neckTop, PAL.skinUnderChin, 4, [sgn * 0.6, -0.75, 0.1]);

      // Connected Sculpted 3D Ears (Helix, Antihelix, Concha, Tragus, Teardrop Lobe) + Seated White Pearl Studs (Step 4+)
      if (step >= 4) {
        const earPearlLm = P(S_ear('ear_pearl'), zEarBase + 1.0, { sideSign: sgn });
        const earTop = pt(earTopRef.p[0] + sgn * 0.6, earTopRef.p[1] + 2.2, zEarBase - 4.8, { sideSign: sgn });
        const earOuterHi = pt(
          earOuterRef.p[0] + sgn * 1.4,
          lerp(earTop.p[1], earOuterRef.p[1], 0.42),
          zEarBase - 8.2,
          { sideSign: sgn }
        );
        const earOuterMid = pt(
          earOuterRef.p[0] + sgn * 0.6,
          earOuterRef.p[1] - 1.2,
          zEarBase - 8.6,
          { sideSign: sgn }
        );
        const earOuterLo = pt(
          lerp(earOuterRef.p[0], earLobeRef.p[0], 0.55) + sgn * 0.4,
          lerp(earOuterRef.p[1], earPearlLm.p[1], 0.65),
          zEarBase - 6.0,
          { sideSign: sgn }
        );
        // Rounded teardrop lobe descending cleanly below the pearl earring stud!
        const earLobe = pt(
          lerp(earRootBot.p[0], earLobeRef.p[0], 0.92),
          Math.min(earLobeRef.p[1] - 1.2, earPearlLm.p[1] - 3.6),
          zEarBase - 1.4,
          { sideSign: sgn }
        );

        // Inner ear anatomical landmarks (antihelix ridge, deep concha bowl, tragus bump)
        const earAntiHi = pt(
          lerp(earRootTop.p[0], earOuterHi.p[0], 0.55),
          lerp(earTop.p[1], earOuterHi.p[1], 0.58),
          zEarBase - 2.6,
          { sideSign: sgn }
        );
        const earAntiLo = pt(
          lerp(earRootBot.p[0], earOuterLo.p[0], 0.56),
          lerp(earOuterMid.p[1], earLobe.p[1], 0.48),
          zEarBase - 1.8,
          { sideSign: sgn }
        );
        const earConcha = pt(
          lerp(earRootMid.p[0], earOuterMid.p[0], 0.34),
          earOuterMid.p[1] - 0.8,
          zEarBase - 5.8,
          { sideSign: sgn }
        );
        const earTragus = pt(
          earRootMid.p[0] + sgn * 2.1,
          earRootMid.p[1] - 1.0,
          earRootMid.p[2] - 1.2,
          { sideSign: sgn }
        );
        const earBackMid = pt(
          lerp(earRootBackTop.p[0], earOuterMid.p[0], 0.46),
          earOuterMid.p[1],
          zEarBase - 11.4,
          { sideSign: sgn }
        );

        // Anchor pearl stud DIRECTLY onto the front center of the sculpted rounded earlobe (zero floating gap!)
        const earPearl = pt(
          lerp(earRootBot.p[0], earLobe.p[0], 0.54) + sgn * 0.9,
          earLobe.p[1] + 3.2,
          lerp(earRootBot.p[2], earLobe.p[2], 0.52) + 2.3,
          { sideSign: sgn }
        );

        pushLmDot(S_ear('ear_top'), earTop.p, 1.2);
        pushLmDot(S_ear('ear_outer'), earOuterMid.p, 1.2);
        pushLmDot(S_ear('ear_lobe'), earLobe.p, 1.2);

        // Front sculpted ear bowl (stitched directly onto earRootTop -> earRootMid -> earRootBot!)
        // Upper helix & scapha
        painter.paintTri(earRootTop, earTop, earAntiHi, PAL.earLit, 3, [sgn * 0.4, 0.25, 0.88]);
        painter.paintTri(earTop, earOuterHi, earAntiHi, PAL.earLit, 3, [sgn * 0.45, 0.18, 0.88]);
        // Outer helix & antihelix curve (smooth curved rim!)
        painter.paintTri(earOuterHi, earOuterMid, earAntiHi, PAL.earLit, 3, [sgn * 0.48, 0.08, 0.88]);
        painter.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, PAL.earLit, PAL.earAnti, 3, true, [sgn * 0.45, 0.0, 0.88]);
        // Deep concha cavity & protective tragus
        painter.paintTri(earRootTop, earAntiHi, earConcha, PAL.earConcha, 3, [sgn * 0.3, 0.05, 0.95]);
        painter.paintTri(earRootTop, earConcha, earTragus, PAL.earDeep, 3, [sgn * 0.3, 0.0, 0.95]);
        painter.paintTri(earRootTop, earTragus, earRootMid, PAL.earLit, 3, [sgn * 0.4, 0.05, 0.9]);
        painter.paintTri(earAntiHi, earAntiLo, earConcha, PAL.earConcha, 3, [sgn * 0.35, 0.0, 0.92]);
        painter.paintTri(earTragus, earConcha, earAntiLo, PAL.earDeep, 3, [sgn * 0.3, -0.05, 0.95]);
        painter.paintTri(earRootMid, earTragus, earRootBot, PAL.earAnti, 3, [sgn * 0.35, -0.1, 0.92]);
        painter.paintTri(earTragus, earAntiLo, earRootBot, PAL.earConcha, 3, [sgn * 0.35, -0.1, 0.92]);
        // Lower helix & rounded lobe holding the pearl stud
        painter.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, PAL.earLit, PAL.earAnti, 3, true, [sgn * 0.4, -0.2, 0.88]);

        // Back of ear stitched watertightly into earRootTop -> earRootBackTop -> earRootBackBot -> earRootBot!
        painter.paintTri(earRootTop, earRootBackTop, earTop, PAL.skinShadow, 3, [sgn * 0.35, 0.25, -0.88]);
        painter.paintTri(earTop, earRootBackTop, earBackMid, PAL.skinShadow, 3, [sgn * 0.4, 0.2, -0.88]);
        painter.paintTri(earTop, earBackMid, earOuterHi, PAL.skinShadow, 3, [sgn * 0.45, 0.15, -0.88]);
        painter.paintTri(earOuterHi, earBackMid, earOuterMid, PAL.skinShadow, 3, [sgn * 0.46, 0.05, -0.88]);
        painter.paintTri(earOuterMid, earBackMid, earOuterLo, PAL.skinDeepShadow, 3, [sgn * 0.45, -0.05, -0.88]);
        painter.paintTri(earOuterLo, earBackMid, earLobe, PAL.skinDeepShadow, 3, [sgn * 0.4, -0.15, -0.88]);
        painter.paintTri(earLobe, earBackMid, earRootBackBot, PAL.skinDeepShadow, 3, [sgn * 0.35, -0.2, -0.88]);
        painter.paintTri(earLobe, earRootBackBot, earRootBot, PAL.skinDeepShadow, 3, [sgn * 0.3, -0.25, -0.88]);
        painter.paintTri(earRootBackTop, earRootBackBot, earBackMid, PAL.skinDeepShadow, 3, [sgn * 0.35, 0.0, -0.92]);

        // Faceted 3D White Pearl Stud Earring seated directly on front of the sculpted earlobe!
        const pr = 2.4;
        const pc = earPearl.p;
        const pF = pt(pc[0], pc[1], pc[2] + pr);
        const pB = pt(pc[0], pc[1], pc[2] - pr * 0.6);
        const pT = pt(pc[0], pc[1] + pr, pc[2]);
        const pD = pt(pc[0], pc[1] - pr, pc[2]);
        const pL = pt(pc[0] - pr, pc[1], pc[2]);
        const pR = pt(pc[0] + pr, pc[1], pc[2]);
        painter.paintTri(pF, pT, pR, PAL.pearlLit, 3, [0.4, 0.4, 0.8], { isPearl: true });
        painter.paintTri(pF, pL, pT, PAL.catchlight, 3, [-0.4, 0.4, 0.8], { isPearl: true });
        painter.paintTri(pF, pR, pD, PAL.pearlShade, 3, [0.4, -0.4, 0.8], { isPearl: true });
        painter.paintTri(pF, pD, pL, PAL.pearlLit, 3, [-0.4, -0.4, 0.8], { isPearl: true });
        painter.paintTri(pB, pR, pT, PAL.pearlShade, 3, [0.4, 0.4, -0.8], { isPearl: true });
        painter.paintTri(pB, pT, pL, PAL.pearlShade, 3, [-0.4, 0.4, -0.8], { isPearl: true });
        painter.paintTri(pB, pD, pR, PAL.pearlShade, 3, [0.4, -0.4, -0.8], { isPearl: true });
        painter.paintTri(pB, pL, pD, PAL.pearlShade, 3, [-0.4, -0.4, -0.8], { isPearl: true });
      }

      // Slender Curved Feminine Neck, SCM Tendons & Articulated 3-Ring Cervical Nape Curve (Step 4+)
      if (step >= 4) {
        const S = (base: string) => `${base}_${side}`;
        const collarMid = P('collar_mid', zThroat + 3.5);
        const collarSide = P(S('collar_side'), zThroat - 11.0);
        const throatUpper = pt(0, pChinTip.p[1] + 2.2, zThroat + 1.8);
        const throatMid = pt(0, b.neckMid.p[1], zThroat);
        const throatBase = pt(0, -89.5, zThroat + 3.2);
        const scmTop = pt(b.neckTop.p[0] * 0.60, lerp(throatUpper.p[1], b.neckMid.p[1], 0.16), zThroat - 0.8);
        const scmMid = pt(b.neckMid.p[0] * 0.48, b.neckMid.p[1] - 0.8, zThroat + 0.4);
        const scmBot = pt(b.neckBase.p[0] * 0.36, -88.5, zThroat + 2.0);

        // True C2-continuous cervical lordosis C-curve on the back of the neck (inward curve at upper-mid neck -> sweeping smoothly backward into upper back R0!)
        const neckUpperY = lerp(pNapeMid.p[1], b.neckMid.p[1], 0.46);
        const neckUpperSide = pt(
          lerp(b.neckTop.p[0], b.neckMid.p[0], 0.46),
          neckUpperY,
          lerp(b.neckTop.p[2], b.neckMid.p[2], 0.46),
          { sideSign: sgn }
        );
        const neckBackUpperMid = pt(0, neckUpperY, zNape + 1.4); // graceful inward cervical curve!
        const neckBackUpperSide = pt(sgn * 15.6, neckUpperY, zNape + 4.4);
        const neckBackMid = pt(0, b.neckMid.p[1], zNeckBack - 0.5);
        const neckBackSide = pt(b.neckMid.p[0] * 0.86, b.neckMid.p[1], zNeckBack + 3.8);
        const neckBackBaseMid = pt(0, -88.5, -31.8); // sits 16.5mm above Torso R0[7] (-104, -39) for a silky curve into the upper back!
        const neckBackBaseSide = pt(b.neckBase.p[0] * 0.84, -88.0, -26.2);

        // Front neck planes with SCM tendon shading (tucked cleanly under pUnderChin!)
        painter.paintFacet(pUnderChin, b.neckTop, scmTop, throatUpper, PAL.skinUnderChin, PAL.skinShadow, 4, true, [sgn * 0.2, -0.15, 0.95]);
        painter.paintFacet(throatUpper, scmTop, scmMid, throatMid, PAL.skinShadow, PAL.skinWarm, 4, true, [sgn * 0.15, 0, 0.98]);
        painter.paintFacet(b.neckTop, neckUpperSide, scmMid, scmTop, PAL.skinShadow, PAL.skinWarm, 4, false, [sgn * 0.7, 0, 0.7]);
        painter.paintTri(neckUpperSide, b.neckMid, scmMid, PAL.skinWarm, 4, [sgn * 0.72, 0, 0.68]);
        painter.paintFacet(throatMid, scmMid, scmBot, throatBase, PAL.skinLit, PAL.skinBase, 4, true, [sgn * 0.15, 0, 0.98]);
        painter.paintFacet(scmMid, b.neckMid, b.neckBase, scmBot, PAL.skinWarm, PAL.skinBase, 4, true, [sgn * 0.65, 0, 0.75]);
        if (step < 7) {
          // 2D portrait SCM tendon ink line & neck outer ink contour (Steps 4-6 only)
          painter.paintContourRibbon([scmTop, scmMid, scmBot], 0.65, 0.55, PAL.inkSoft, 4, [sgn * 0.3, 0, 0.95]);
          painter.paintContourRibbon([b.neckTop, neckUpperSide, b.neckMid, b.neckBase], 0.95, 0.4, PAL.inkDark, 4, [sgn * 0.85, 0, 0.5]);
        }

        // Back neck planes with 3 articulated cervical stations (curves organically into the upper back & supports head flexion!)
        painter.paintFacet(pNapeMid, pNapeSide, neckBackUpperSide, neckBackUpperMid, PAL.skinShadow, PAL.skinWarm, 4, true, [sgn * 0.25, -0.1, -0.95]);
        painter.paintFacet(pNapeSide, b.neckTop, neckUpperSide, neckBackUpperSide, PAL.skinShadow, PAL.skinWarm, 4, false, [sgn * 0.82, 0, -0.55]);
        painter.paintFacet(neckBackUpperMid, neckBackUpperSide, neckBackSide, neckBackMid, PAL.skinWarm, PAL.skinBase, 4, true, [sgn * 0.25, 0, -0.95]);
        painter.paintFacet(neckBackUpperSide, neckUpperSide, b.neckMid, neckBackSide, PAL.skinWarm, PAL.skinBase, 4, false, [sgn * 0.84, 0, -0.52]);
        painter.paintFacet(neckBackMid, neckBackSide, neckBackBaseSide, neckBackBaseMid, PAL.skinBase, PAL.skinWarm, 4, true, [sgn * 0.25, 0.2, -0.95]);
        painter.paintFacet(neckBackSide, b.neckMid, b.neckBase, neckBackBaseSide, PAL.skinBase, PAL.skinWarm, 4, false, [sgn * 0.85, 0.15, -0.5]);

        // Record exact neck base seam half-ring so Step 7 continues directly with ZERO gap!
        neckSeamHalf[side] = {
          throatBase: [throatBase.p[0], throatBase.p[1], throatBase.p[2]],
          scmBot: [scmBot.p[0], scmBot.p[1], scmBot.p[2]],
          neckBase: [b.neckBase.p[0], b.neckBase.p[1], b.neckBase.p[2]],
          neckBackBaseSide: [neckBackBaseSide.p[0], neckBackBaseSide.p[1], neckBackBaseSide.p[2]],
          neckBackBaseMid: [neckBackBaseMid.p[0], neckBackBaseMid.p[1], neckBackBaseMid.p[2]],
        };

        // Dark charcoal crew-neck collar band (Steps 4–6 only; Step 7 continues bare skin seamlessly into clavicles & torso!)
        if (step < 7) {
          const collarBotMid = pt(0, collarMid.p[1] - 7.0, zThroat + 3.2);
          const collarBotSide = pt(collarSide.p[0] + sgn * 3.0, collarSide.p[1] - 7.0, zThroat - 14.5);
          const collarBotBackSide = pt(neckBackBaseSide.p[0] + sgn * 3.0, neckBackBaseSide.p[1] - 7.5, zNeckBack - 4.0);
          const collarBotBackMid = pt(0, neckBackBaseMid.p[1] - 7.5, zNeckBack - 8.0);
          painter.paintFacet(throatBase, scmBot, collarSide, collarMid, PAL.skinBase, PAL.skinWarm, 4, true, [sgn * 0.3, 0.1, 0.95]);
          painter.paintTri(scmBot, b.neckBase, collarSide, PAL.skinWarm, 4, [sgn * 0.6, 0.1, 0.8]);
          painter.paintTri(b.neckBase, neckBackBaseSide, collarSide, PAL.skinShadow, 4, [sgn * 0.85, 0.1, -0.35]);
          painter.paintFacet(collarMid, collarSide, collarBotSide, collarBotMid, PAL.collarLit, PAL.collarDark, 4, true, [sgn * 0.35, 0.15, 0.92]);
          painter.paintFacet(collarSide, neckBackBaseSide, collarBotBackSide, collarBotSide, PAL.collarDark, PAL.collarLit, 4, false, [sgn * 0.88, 0.1, -0.45]);
          painter.paintFacet(neckBackBaseSide, neckBackBaseMid, collarBotBackMid, collarBotBackSide, PAL.collarDark, PAL.collarDark, 4, true, [sgn * 0.25, 0.1, -0.95]);
        }
      }
    }

    // ==================== STEP 7: CONTINUOUS REMESHED UPPER BODY, SHOULDERS, ARMS & 5-FINGER HANDS ====================
    if (step >= 7 && neckSeamHalf.R && neckSeamHalf.L) {
      let neckLinearSample: [number, number, number] | undefined;
      if (portraitSampler) {
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (const [su, sv] of [[0.46, 0.82], [0.50, 0.83], [0.54, 0.82], [0.48, 0.85], [0.52, 0.85]]) {
          const [r, g, bv] = sampleRawPortraitPixel(portraitSampler, su, sv);
          if (r + g + bv >= 220 && !isBackdropPixel(r, g, bv)) {
            sr += r; sg += g; sb += bv; cnt++;
          }
        }
        if (cnt > 0) {
          neckLinearSample = [
            srgbToLinear(sr / (cnt * 255)),
            srgbToLinear(sg / (cnt * 255)),
            srgbToLinear(sb / (cnt * 255)),
          ];
        }
      }
      bodyPal = createBodySkinPalette(neckLinearSample);
      builtUpperBody = buildSpatialUpperBodyGeometry(neckSeamHalf.R, neckSeamHalf.L, bodyPal);
      for (let bi = 0; bi < builtUpperBody.tris.length; bi++) {
        const bt = builtUpperBody.tris[bi];
        painter.tris.push({
          a: bt.a,
          b: bt.b,
          c: bt.c,
          wa: { sideSign: bt.sideSign },
          wb: { sideSign: bt.sideSign },
          wc: { sideSign: bt.sideSign },
          hex: bt.hex,
          rgb: bt.rgb,
          part: bt.part,
          isNail: bt.isNail,
          isHemCap: bt.isHemCap,
          fingerId: bt.fingerId,
          fingerU: bt.fingerU,
        });
      }
    }
    // Expose upper body build & palette to outer scope via locals attached below
    (painter as unknown as { _builtUpperBody?: BuiltUpperBodyGeometry | null; _bodyPal?: UpperBodySkinPalette | null })._builtUpperBody = builtUpperBody;
    (painter as unknown as { _builtUpperBody?: BuiltUpperBodyGeometry | null; _bodyPal?: UpperBodySkinPalette | null })._bodyPal = bodyPal;
  }

  // ==================== STEP 5 & 6: ASYMMETRIC SILVER-WHITE LAYERED BOB HAIR ====================
  // Cohesive 360° sculpted dome + sweeping curtain bangs + layered inward-curving bob locks
  // 100% explicit flat-painted adaptive triangles (ZERO spheres, ZERO cylinders, ZERO scalp gaps!)
  if (step >= 5 && sideBounds.R && sideBounds.L) {
    const hPart = P('hair_part', zHairline + 4.5);
    const hCrownTop = P('hair_crown_top', zCrownTop + 2.0);
    const hCrownL = P('hair_crown_L', zHairline - 10.0);
    const hCrownR = P('hair_crown_R', zHairline - 6.0);
    const hBang1 = P('hair_bang_1', zHairline + 5.5);
    const hBang2 = P('hair_bang_2', zForehead + 3.0);
    const hBang3 = P('hair_bang_3', zEarBase + 26.5);
    const hMidL = P('hair_mid_L', zEarBase + 2.0);
    const hMidR = P('hair_mid_R', zEarBase + 2.0);
    const hLowL = P('hair_low_L', zEarBase - 2.0);
    const hLowR = P('hair_low_R', zEarBase - 2.0);
    const hTipL1 = P('hair_tip_L1', zEarBase - 4.0);
    const hTipL2 = P('hair_tip_L2', zEarBase + 10.0);
    const hTipR1 = P('hair_tip_R1', zEarBase - 4.0);
    const hTipR2 = P('hair_tip_R2', zEarBase + 10.0);

    pushLmDot('hair_part', hPart.p, 1.5);
    pushLmDot('hair_crown_top', hCrownTop.p, 1.5);
    pushLmDot('hair_bang_2', hBang2.p, 1.4);
    pushLmDot('hair_mid_L', hMidL.p, 1.4);
    pushLmDot('hair_mid_R', hMidR.p, 1.4);

    // Oval hair dome surface evaluator hugging the bare oval human cranium sleekly (proportional head volume, never a puffy helmet!)
    const skullCenterY = 24.0;
    const skullCenterZ = zCrownTop - 2.0;
    const hairRadX = Math.max(Math.abs(hMidL.p[0]), Math.abs(hMidR.p[0])) * 0.85;
    const hairRadZFront = zHairline - skullCenterZ + 8.5;
    const hairRadZBack = skullCenterZ - zOcciput + 8.0;
    const hairCrownY = hCrownTop.p[1] + 0.5;
    const hairHemY = (hTipL1.p[1] + hTipR1.p[1]) * 0.5;

    // Asymmetric side-part offset: crown curves gracefully from left side-part over rounded top dome (matches portrait!)
    const partX = hPart.p[0]; // ~ -22 (viewer's left)
    const partFrontPt = pt(partX + 1.5, pHairlineMid.p[1] + 5.0, zHairline + 4.5);
    const partMidPt = pt(partX * 0.76, lerp(hPart.p[1], hairCrownY, 0.42), lerp(zHairline + 1.5, skullCenterZ + 5.0, 0.50));
    const partBackApex = pt(partX * 0.40, hairCrownY - 2.6, skullCenterZ - 3.5);

    const evalDome = (azRad: number, elevFrac: number, bulge = 0): SpatialPoint => {
      // azRad: 0 = +Z front, +PI/2 = +X right, -PI/2 = -X left, +-PI = -Z back
      // elevFrac: 0 = crown apex, 0.5 = upper brow/temple level, 1.0 = ear/cheek level
      const sinA = Math.sin(azRad);
      const cosA = Math.cos(azRad);
      const rzBase = cosA >= 0 ? hairRadZFront : hairRadZBack;
      // Gentle right-of-part rounded volume lift (smooth portrait crown dome, zero angular bump!)
      const asymLift = sinA > -0.25 ? 1.8 * Math.sin(Math.min(1, (sinA + 0.25) / 1.25) * Math.PI) : 0;
      const theta = elevFrac * (Math.PI * 0.52);
      const rScale = Math.sin(theta);
      const yDome =
        skullCenterY +
        (hairCrownY - skullCenterY + asymLift) * Math.cos(theta) +
        (elevFrac > 0.7 ? -(elevFrac - 0.7) * 32.0 : 0);
      const x = sinA * (hairRadX * rScale + bulge);
      const z = skullCenterZ + cosA * (rzBase * rScale + bulge);
      return pt(x, yDome, z);
    };

    // 5A. Complete 360° Sculptural Hair Crown & Flowing Bob Skirt (20 directional lock sectors!)
    // Front face opening spans roughly azDeg in [-42..+46]; those front sectors form the
    // left temple tuck and the signature sweeping diagonal right curtain bangs!
    const N_SECTORS = 20;
    const crownCenterPt = pt(partX * 0.20, hairCrownY - 0.8, skullCenterZ + 1.5);
    const ring1: SpatialPoint[] = [];
    const ring2: SpatialPoint[] = [];
    const ring3: SpatialPoint[] = [];
    const ring4: SpatialPoint[] = [];
    const hemRing: SpatialPoint[] = [];
    const azDegs: number[] = [];

    for (let i = 0; i < N_SECTORS; i++) {
      // Sweep around from left-front (-48°) across left side (-90°), back (180°), right side (+90°) to right-front (+50°)
      const t = i / (N_SECTORS - 1);
      const deg = lerp(-46, -308, t); // -46 -> -90 -> -180 -> -270 (+90) -> -308 (+52)
      azDegs.push(deg);
      const rad = (deg * Math.PI) / 180;
      const sinA = Math.sin(rad);
      const cosA = Math.cos(rad);
      const isSideCurtain = Math.abs(cosA) < 0.72;
      const sideFlair = isSideCurtain ? 2.4 : 1.0;
      const sgnSide = sinA >= 0 ? 1 : -1;

      const p1 = evalDome(rad, 0.34, 1.2);
      const p2 = evalDome(rad, 0.68, sideFlair);

      // Ring 3 (mid-ear / jaw widest point of bob — tucked cleanly behind both ears so ears & pearls stay 100% unobstructed!)
      const rz3 = cosA >= 0 ? hairRadZFront * 0.70 : hairRadZBack * 0.98;
      const rx3 = hairRadX * 1.01 + (isSideCurtain ? 1.4 : 0);
      const y3 = hMidR.p[1] + (cosA < -0.3 ? 6.0 : 0);
      const rawZ3 = skullCenterZ + cosA * rz3;
      const z3 = cosA > 0 ? Math.min(rawZ3, zEarBase - 14.5) : rawZ3;
      const p3 = pt(sinA * rx3, y3, z3);

      // Ring 4 (lower cheek curving gracefully inward below earlobe toward jawline!)
      const rx4 = hairRadX * 1.0;
      const rz4 = cosA >= 0 ? hairRadZFront * 0.62 : hairRadZBack * 0.94;
      const y4 = hLowR.p[1] + (cosA < -0.3 ? 3.0 : 0);
      const rawZ4 = skullCenterZ + cosA * rz4;
      const z4 = cosA > 0 ? Math.min(rawZ4, zEarBase - 9.8) : rawZ4;
      const p4 = pt(sinA * rx4, y4, z4);

      // Ring 5 (feathered bob hem curving inward under jaw/ear — subtle natural length variation!)
      const rxHem = hairRadX * (isSideCurtain ? 0.78 : 0.84);
      const rzHem = cosA >= 0 ? hairRadZFront * 0.56 : hairRadZBack * 0.80;
      const feather = (i % 2 === 0 ? -4.5 : 3.0) + (isSideCurtain ? -2.0 : 2.5);
      const rawZHem = skullCenterZ + cosA * rzHem;
      const zHem = cosA > 0 ? Math.min(rawZHem, zEarBase - 5.5) : rawZHem;
      const pHem = pt(
        sinA * rxHem + (Math.abs(sinA) > 0.75 ? -sgnSide * 3.0 : 0),
        hairHemY + feather,
        zHem
      );

      ring1.push(p1);
      ring2.push(p2);
      ring3.push(p3);
      ring4.push(p4);
      hemRing.push(pHem);
    }

    // Paint the 360° cohesive layered silver-white crown dome + bob curtain facets (ZERO bald gaps!)
    for (let i = 0; i < N_SECTORS - 1; i++) {
      const aMid = (((azDegs[i] + azDegs[i + 1]) * 0.5) * Math.PI) / 180;
      const outDir: Vec3 = [Math.sin(aMid), 0.15, Math.cos(aMid)];
      const topOutDir: Vec3 = [Math.sin(aMid) * 0.45, 0.85, Math.cos(aMid) * 0.45];
      const isLitSector = Math.sin(aMid) < 0.25 && Math.cos(aMid) > -0.45;
      const isBackShadow = Math.cos(aMid) < -0.55;

      const cTopA = isBackShadow ? PAL.hairSilver : PAL.hairWhite;
      const cTopB = isLitSector ? PAL.hairWhite : PAL.hairSilver;
      const cMidA = isBackShadow ? PAL.hairMid : PAL.hairSilver;
      const cMidB = isBackShadow ? PAL.hairShadow : PAL.hairMid;
      const cLowA = isLitSector ? PAL.hairSilver : PAL.hairMid;
      const cLowB = PAL.hairShadow;

      // Crown cap triangle -> ring1
      painter.paintTri(crownCenterPt, ring1[i], ring1[i + 1], cTopA, 5, topOutDir);
      // Upper dome band (ring1 -> ring2)
      painter.paintFacet(ring1[i], ring1[i + 1], ring2[i + 1], ring2[i], cTopB, cTopA, 5, i % 2 === 0, topOutDir);
      // Mid-bob band (ring2 -> ring3)
      painter.paintFacet(ring2[i], ring2[i + 1], ring3[i + 1], ring3[i], cTopB, cMidA, 5, i % 2 === 1, outDir);
      // Lower-bob curve (ring3 -> ring4)
      painter.paintFacet(ring3[i], ring3[i + 1], ring4[i + 1], ring4[i], cMidA, cMidB, 5, i % 2 === 0, outDir);

      // Feathered pointed bob lock tip for each sector (organic layered bob edge!)
      const tipMid = pt(
        lerp(hemRing[i].p[0], hemRing[i + 1].p[0], 0.5),
        Math.min(hemRing[i].p[1], hemRing[i + 1].p[1]) - 5.5,
        lerp(hemRing[i].p[2], hemRing[i + 1].p[2], 0.5)
      );
      painter.paintTri(ring4[i], ring4[i + 1], tipMid, cLowA, 5, outDir);
      painter.paintTri(ring4[i], tipMid, hemRing[i], cLowB, 5, outDir);
      painter.paintTri(ring4[i + 1], hemRing[i + 1], tipMid, PAL.hairDeep, 5, outDir);

      // Dark inner underside lining pulled strictly radially INWARD inside the outer bob curtain (zero poke-through 360°)
      const cosAi = Math.cos((azDegs[i] * Math.PI) / 180);
      const cosAn = Math.cos((azDegs[i + 1] * Math.PI) / 180);
      if (cosAi < -0.05 && cosAn < -0.05) {
        const pullIn = (v: Vec3, radialFrac: number, yLift: number) =>
          pt(
            v[0] * (1 - radialFrac),
            v[1] + yLift,
            lerp(v[2], skullCenterZ, radialFrac)
          );
        const topInA = pullIn(ring4[i].p, 0.26, 8.0);
        const topInB = pullIn(ring4[i + 1].p, 0.26, 8.0);
        const botInA = pullIn(hemRing[i].p, 0.20, 6.5);
        const botInB = pullIn(hemRing[i + 1].p, 0.20, 6.5);
        painter.paintFacet(topInA, topInB, botInB, botInA, PAL.hairPartDark, PAL.hairPartDark, 5, true, [-outDir[0], -0.45, -outDir[2]]);
      }

      // Crisp dark bob hem ink contour
      painter.paintContourRibbon([hemRing[i], tipMid, hemRing[i + 1]], 1.0, 0.55, PAL.hairOutline, 5, outDir);
    }

    // 5B. Signature Asymmetric Right-Sweeping Curtain Bangs (from left side-part across right brow & temple!)
    // Anchored seamlessly into ring1/ring2/ring3 on the right edge (index N_SECTORS - 1) so ZERO gap!
    const rEdge1 = ring1[N_SECTORS - 1];
    const rEdge2 = ring2[N_SECTORS - 1];
    const rEdge3 = ring3[N_SECTORS - 1];
    const rEdge4 = ring4[N_SECTORS - 1];

    const bangTopA = pt(partX + 14.0, hCrownTop.p[1] - 7.8, lerp(zHairline, skullCenterZ, 0.28) + 8.5);
    const bangTopB = pt(
      lerp(bangTopA.p[0], rEdge1.p[0], 0.52),
      lerp(bangTopA.p[1], rEdge1.p[1], 0.45) + 0.5,
      lerp(bangTopA.p[2], rEdge1.p[2], 0.5) + 12.5
    );
    const bangMidA = pt(hBang1.p[0] + 6.0, hBang1.p[1] + 5.5, zHairline + 14.5);
    const bangMidB = pt(hBang2.p[0] + 10.5, hBang2.p[1] + 12.5, zForehead + 18.5);
    const bangEdgeMid = pt(hBang2.p[0], hBang2.p[1], zForehead + 13.0);
    const bangLowIn = pt(hBang3.p[0] + 1.5, hBang3.p[1] + 2.5, sideBounds.R.templeLow.p[2] + 7.5);
    const bangLowMid = pt(
      lerp(bangLowIn.p[0], rEdge2.p[0], 0.52),
      lerp(bangLowIn.p[1], rEdge2.p[1], 0.48),
      sideBounds.R.templeHigh.p[2] + 6.0
    );
    // Tuck right curtain bang cleanly behind top of right ear so ear & pearl stay 100% unobstructed!
    const bangTipR = pt(hBang3.p[0] + 7.5, hBang3.p[1] - 4.5, zEarBase - 12.5);

    // Seamless crown bridge from side-part -> crownCenterPt -> right hair dome
    painter.paintTri(partBackApex, crownCenterPt, bangTopA, PAL.hairWhite, 5, [0.1, 0.92, 0.35]);
    painter.paintTri(crownCenterPt, rEdge1, bangTopB, PAL.hairWhite, 5, [0.35, 0.85, 0.38]);
    painter.paintTri(crownCenterPt, bangTopB, bangTopA, PAL.hairWhite, 5, [0.22, 0.88, 0.42]);
    painter.paintFacet(partMidPt, bangTopA, bangMidA, partFrontPt, PAL.hairSilver, PAL.hairWhite, 5, true, [0.18, 0.45, 0.88]);
    painter.paintTri(partBackApex, bangTopA, partMidPt, PAL.hairSilver, 5, [0.1, 0.8, 0.55]);
    // Sweeping curtain diagonal wave across right forehead & temple
    painter.paintFacet(bangTopA, bangTopB, bangMidB, bangMidA, PAL.hairWhite, PAL.hairSilver, 5, true, [0.32, 0.35, 0.88]);
    painter.paintFacet(bangTopB, rEdge1, rEdge2, bangMidB, PAL.hairSilver, PAL.hairMid, 5, false, [0.55, 0.25, 0.78]);
    painter.paintFacet(partFrontPt, bangMidA, bangEdgeMid, hBang1, PAL.hairWhite, PAL.hairSilver, 5, true, [0.25, 0.2, 0.95]);
    painter.paintFacet(bangMidA, bangMidB, bangLowMid, bangEdgeMid, PAL.hairWhite, PAL.hairSilver, 5, true, [0.35, 0.2, 0.92]);
    painter.paintFacet(bangMidB, rEdge2, rEdge3, bangLowMid, PAL.hairSilver, PAL.hairMid, 5, false, [0.65, 0.1, 0.75]);
    painter.paintTri(bangEdgeMid, bangLowMid, bangLowIn, PAL.hairSilver, 5, [0.35, 0.1, 0.92]);
    painter.paintTri(bangLowIn, bangLowMid, bangTipR, PAL.hairSilver, 5, [0.45, 0.0, 0.88]);
    painter.paintTri(bangLowMid, rEdge3, bangTipR, PAL.hairMid, 5, [0.65, -0.05, 0.75]);
    painter.paintTri(rEdge3, rEdge4, bangTipR, PAL.hairShadow, 5, [0.75, -0.1, 0.65]);

    // Crisp dark contour along the diagonal bang edge & side-part crease (iconic portrait look!)
    painter.paintContourRibbon([partBackApex, partMidPt, partFrontPt], 1.25, 0.85, PAL.hairPartDark, 5, [-0.1, 0.4, 0.92]);
    painter.paintContourRibbon([partFrontPt, hBang1, bangEdgeMid, bangLowIn, bangTipR], 1.25, 0.85, PAL.hairOutline, 5, [0.32, 0.12, 0.94]);

    // 5C. Left-Side Sleek Hair Sweep (from left side-part over left temple into left bob dome ring[0]!)
    const lEdge1 = ring1[0];
    const lEdge2 = ring2[0];
    const lEdge3 = ring3[0];
    const lEdge4 = ring4[0];

    const lFrontTop = pt(
      lerp(partX, lEdge1.p[0], 0.52),
      lerp(hPart.p[1], lEdge1.p[1], 0.52) + 2.5,
      lerp(zHairline + 6.5, lEdge1.p[2], 0.46) + 7.5
    );
    const lTempleIn = pt(sideBounds.L.foreheadCorner.p[0] - 1.5, sideBounds.L.foreheadCorner.p[1] + 2.5, sideBounds.L.foreheadCorner.p[2] + 7.5);
    const lTempleLowIn = pt(sideBounds.L.templeLow.p[0] - 2.0, sideBounds.L.templeLow.p[1] + 2.5, sideBounds.L.templeLow.p[2] + 7.0);
    const lTempleMid = pt(
      lerp(lTempleIn.p[0], lEdge2.p[0], 0.48),
      lerp(lTempleIn.p[1], lEdge2.p[1], 0.45),
      sideBounds.L.templeHigh.p[2] + 6.5
    );
    // Tuck left side sweep cleanly behind top of left ear so left ear & pearl stay 100% unobstructed!
    const lSweepTipL = pt(sideBounds.L.cheekZygo.p[0] - 5.5, sideBounds.L.templeLow.p[1] - 2.5, zEarBase - 13.0);

    // Seamless left crown bridge from part -> crownCenterPt -> left hair dome
    painter.paintTri(partBackApex, lEdge1, crownCenterPt, PAL.hairSilver, 5, [-0.25, 0.92, 0.3]);
    painter.paintTri(partBackApex, lFrontTop, lEdge1, PAL.hairWhite, 5, [-0.35, 0.82, 0.45]);
    painter.paintTri(partBackApex, partMidPt, lFrontTop, PAL.hairSilver, 5, [-0.22, 0.72, 0.65]);
    painter.paintFacet(partMidPt, partFrontPt, lTempleIn, lFrontTop, PAL.hairSilver, PAL.hairMid, 5, true, [-0.3, 0.35, 0.88]);
    painter.paintFacet(lFrontTop, lTempleIn, lTempleMid, lEdge1, PAL.hairWhite, PAL.hairSilver, 5, true, [-0.55, 0.25, 0.8]);
    painter.paintTri(lEdge1, lTempleMid, lEdge2, PAL.hairSilver, 5, [-0.75, 0.15, 0.65]);
    painter.paintFacet(lTempleIn, lTempleLowIn, lEdge2, lTempleMid, PAL.hairSilver, PAL.hairMid, 5, true, [-0.58, 0.1, 0.8]);
    painter.paintTri(lTempleLowIn, lSweepTipL, lEdge2, PAL.hairMid, 5, [-0.62, 0.0, 0.78]);
    painter.paintTri(lSweepTipL, lEdge3, lEdge2, PAL.hairShadow, 5, [-0.78, -0.05, 0.62]);
    painter.paintTri(lSweepTipL, lEdge4, lEdge3, PAL.hairDeep, 5, [-0.82, -0.1, 0.56]);
    // Crisp dark ink contour along left hairline sweep
    painter.paintContourRibbon([partFrontPt, lTempleIn, lTempleLowIn, lSweepTipL], 1.2, 0.8, PAL.hairOutline, 5, [-0.45, 0.12, 0.88]);

    // 5D. Secondary wispy inner bob tips framing the lower jawline BELOW the ears (matches reference!)
    const lInnerTip = pt(hTipL2.p[0] + 2.0, hTipL2.p[1] + 2.0, zEarBase - 2.0);
    painter.paintTri(lEdge3, lEdge4, lInnerTip, PAL.hairSilver, 5, [-0.6, -0.1, 0.78]);
    painter.paintTri(lEdge4, hemRing[0], lInnerTip, PAL.hairMid, 5, [-0.6, -0.15, 0.78]);
    painter.paintContourRibbon([lEdge4, lInnerTip], 1.0, 0.65, PAL.hairOutline, 5, [-0.55, -0.1, 0.82]);

    const rInnerTip = pt(hTipR2.p[0] - 2.0, hTipR2.p[1] + 2.0, zEarBase - 2.0);
    painter.paintTri(rEdge3, rInnerTip, rEdge4, PAL.hairSilver, 5, [0.6, -0.1, 0.78]);
    painter.paintTri(rEdge4, rInnerTip, hemRing[N_SECTORS - 1], PAL.hairMid, 5, [0.6, -0.15, 0.78]);
    painter.paintContourRibbon([rEdge4, rInnerTip], 1.0, 0.65, PAL.hairOutline, 5, [0.55, -0.1, 0.82]);
  }

  // ==================== 2D LANDMARKER OVERLAYS (FROM BASE TRIANGLES FOR 60FPS EDITING) ====================
  const frontOverlayTris: SpatialBuildResult['frontOverlayTris'] = [];
  const slice8OverlayTris: SpatialBuildResult['slice8OverlayTris'] = [];
  for (let ti = 0; ti < painter.tris.length; ti++) {
    const tr = painter.tris[ti];
    if (tr.part === 6) continue;
    const e1x = tr.b[0] - tr.a[0],
      e1y = tr.b[1] - tr.a[1],
      e1z = tr.b[2] - tr.a[2];
    const e2x = tr.c[0] - tr.a[0],
      e2y = tr.c[1] - tr.a[1],
      e2z = tr.c[2] - tr.a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (nz > -0.18) {
      frontOverlayTris.push({
        pts: [
          [xToFrontU(tr.a[0]), yToFrontV(tr.a[1])],
          [xToFrontU(tr.b[0]), yToFrontV(tr.b[1])],
          [xToFrontU(tr.c[0]), yToFrontV(tr.c[1])],
        ],
        fillCss: tr.hex,
        part: tr.part,
      });
    }
    const dotSlice8 = nx * 0.72 + nz * 0.68;
    if (dotSlice8 > -0.25) {
      slice8OverlayTris.push({
        pts: [
          project3DToSlice8(tr.a[0], tr.a[1], tr.a[2]),
          project3DToSlice8(tr.b[0], tr.b[1], tr.b[2]),
          project3DToSlice8(tr.c[0], tr.c[1], tr.c[2]),
        ],
        fillCss: tr.hex,
        part: tr.part,
      });
    }
  }

  // ==================== CURVED PN-TRIANGLE ADAPTIVE REBUILD (<= 12,000 FLAT TRIS) ====================
  const builtUpperBody =
    (painter as unknown as { _builtUpperBody?: BuiltUpperBodyGeometry | null })._builtUpperBody ?? null;
  const bodyPal =
    (painter as unknown as { _bodyPal?: UpperBodySkinPalette | null })._bodyPal ?? null;

  const finalTrisRaw: PaintedTriRecord[] = isHD
    ? rebuildCurvedFlatTriangles(painter.tris, portraitSampler, bodyPal)
    : portraitSampler || bodyPal
    ? recolorBaseTrisFromPortrait(painter.tris, portraitSampler, bodyPal)
    : painter.tris;

  // In full-body mode (Step 7+), scale the head/cranium/ears/hair assembly to a balanced 7.5-heads-tall feminine
  // proportion (0.855x) with a +4.5mm neck lift, blending 100% watertightly across the mid-neck column (-87.5..-62.2)!
  const headScaleFactor = step >= 7 ? 0.855 : 1.0;
  const headPivotY = -54.0;
  const headPivotZ = -4.0;
  const headLiftY = step >= 7 ? 4.5 : 0.0;
  const mapHeadVertexForBody = (p: Vec3, part: number): Vec3 => {
    if (step < 7 || part === 7 || part === 8 || part === 9) return p;
    const w = part === 5 ? 1.0 : clamp((p[1] - -87.5) / (-62.2 - -87.5), 0, 1);
    const blend = w * w * (3 - 2 * w);
    if (blend <= 0.0001) return p;
    const sx = p[0] * headScaleFactor;
    const sy = headPivotY + headLiftY + (p[1] - headPivotY) * headScaleFactor;
    const sz = headPivotZ + (p[2] - headPivotZ) * headScaleFactor;
    if (blend >= 0.9999) return [sx, sy, sz];
    return [lerp(p[0], sx, blend), lerp(p[1], sy, blend), lerp(p[2], sz, blend)];
  };

  const finalTris: PaintedTriRecord[] =
    step >= 7
      ? finalTrisRaw.map((tr) => ({
          ...tr,
          a: mapHeadVertexForBody(tr.a, tr.part),
          b: mapHeadVertexForBody(tr.b, tr.part),
          c: mapHeadVertexForBody(tr.c, tr.part),
        }))
      : finalTrisRaw;

  // ==================== PACK FLAT-SHADED UNSMOOTHED GPU BUFFERS ====================
  const triCount = finalTris.length;
  const vCount = triCount * 3;
  const restPos = new Float32Array(triCount * 9);
  const livePos = new Float32Array(triCount * 9);
  const liveNorm = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  const wireRest = new Float32Array(triCount * 18);
  const wireLive = new Float32Array(triCount * 18);

  const upperLidW = new Float32Array(vCount);
  const lowerLidW = new Float32Array(vCount);
  const browW = new Float32Array(vCount);
  const browInnerW = new Float32Array(vCount);
  const jawW = new Float32Array(vCount);
  const upperLipW = new Float32Array(vCount);
  const lowerLipW = new Float32Array(vCount);
  const mouthCornerW = new Float32Array(vCount);
  const cheekSmileW = new Float32Array(vCount);
  const sideSign = new Int8Array(vCount);
  const triPart = new Uint8Array(triCount);
  const triFingerId = new Int8Array(triCount);
  triFingerId.fill(-1);
  const vertFingerU = new Float32Array(vCount);
  const activeDeformList: number[] = [];

  let faceTris = 0;
  let craniumTris = 0;
  let hairTris = 0;
  let bodyTris = 0;
  let handTris = 0;
  let rebuildTris = 0;

  for (let ti = 0; ti < triCount; ti++) {
    const tr = finalTris[ti];
    triPart[ti] = tr.part;
    if (tr.fingerId !== undefined) triFingerId[ti] = tr.fingerId;
    if (tr.part === 0 || tr.part === 1 || tr.part === 6) faceTris++;
    else if (tr.part === 2 || tr.part === 3 || tr.part === 4) craniumTris++;
    else if (tr.part === 5) hairTris++;
    else if (tr.part === 7) bodyTris++;
    else if (tr.part === 8 || tr.part === 9) handTris++;

    const pts = [tr.a, tr.b, tr.c];
    const ws = [tr.wa, tr.wb, tr.wc];

    // Flat per-triangle normal (ZERO vertex normal averaging!)
    const e1x = tr.b[0] - tr.a[0],
      e1y = tr.b[1] - tr.a[1],
      e1z = tr.b[2] - tr.a[2];
    const e2x = tr.c[0] - tr.a[0],
      e2y = tr.c[1] - tr.a[1],
      e2z = tr.c[2] - tr.a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    let hasRebuild = false;
    let hasAnyDeform = false;
    const pBase = ti * 9;
    const vBase = ti * 3;
    for (let k = 0; k < 3; k++) {
      const p = pts[k];
      const w = ws[k];
      restPos[pBase + k * 3] = p[0];
      restPos[pBase + k * 3 + 1] = p[1];
      restPos[pBase + k * 3 + 2] = p[2];
      livePos[pBase + k * 3] = p[0];
      livePos[pBase + k * 3 + 1] = p[1];
      livePos[pBase + k * 3 + 2] = p[2];

      liveNorm[pBase + k * 3] = nx;
      liveNorm[pBase + k * 3 + 1] = ny;
      liveNorm[pBase + k * 3 + 2] = nz;

      // Single solid flat RGB per triangle (no smooth color interpolation!)
      colors[pBase + k * 3] = tr.rgb[0];
      colors[pBase + k * 3 + 1] = tr.rgb[1];
      colors[pBase + k * 3 + 2] = tr.rgb[2];

      const vi = vBase + k;
      const ulw = w.upperLidW ?? 0;
      const llw = w.lowerLidW ?? 0;
      const bw = w.browW ?? 0;
      const biw = w.browInnerW ?? 0;
      const jw = w.jawW ?? 0;
      const ulip = w.upperLipW ?? 0;
      const llip = w.lowerLipW ?? 0;
      const mcw = w.mouthCornerW ?? 0;
      const csw = w.cheekSmileW ?? 0;

      upperLidW[vi] = ulw;
      lowerLidW[vi] = llw;
      browW[vi] = bw;
      browInnerW[vi] = biw;
      jawW[vi] = jw;
      upperLipW[vi] = ulip;
      lowerLipW[vi] = llip;
      mouthCornerW[vi] = mcw;
      cheekSmileW[vi] = csw;
      sideSign[vi] = w.sideSign ?? 0;
      if (tr.fingerU) vertFingerU[vi] = tr.fingerU[k];

      if (ulw > 0.2 || bw > 0.2 || ulip > 0.2 || llip > 0.2 || jw > 0.2) {
        hasRebuild = true;
      }
      if (
        ulw > 0.001 ||
        llw > 0.001 ||
        bw > 0.001 ||
        jw > 0.001 ||
        ulip > 0.001 ||
        llip > 0.001 ||
        mcw > 0.001 ||
        csw > 0.001
      ) {
        hasAnyDeform = true;
      }
    }
    if (hasRebuild) rebuildTris++;
    if (hasAnyDeform) activeDeformList.push(ti);

    // Wireframe segments (3 edges of triangle)
    const wBase = ti * 18;
    wireRest[wBase] = tr.a[0]; wireRest[wBase + 1] = tr.a[1]; wireRest[wBase + 2] = tr.a[2];
    wireRest[wBase + 3] = tr.b[0]; wireRest[wBase + 4] = tr.b[1]; wireRest[wBase + 5] = tr.b[2];
    wireRest[wBase + 6] = tr.b[0]; wireRest[wBase + 7] = tr.b[1]; wireRest[wBase + 8] = tr.b[2];
    wireRest[wBase + 9] = tr.c[0]; wireRest[wBase + 10] = tr.c[1]; wireRest[wBase + 11] = tr.c[2];
    wireRest[wBase + 12] = tr.c[0]; wireRest[wBase + 13] = tr.c[1]; wireRest[wBase + 14] = tr.c[2];
    wireRest[wBase + 15] = tr.a[0]; wireRest[wBase + 16] = tr.a[1]; wireRest[wBase + 17] = tr.a[2];
  }
  wireLive.set(wireRest);

  const bodyRig: SpatialBodyRigMeta | null = builtUpperBody
    ? bakeSpatialBodyRigMeta(
        restPos,
        triPart,
        sideSign,
        triCount,
        builtUpperBody.armR,
        builtUpperBody.armL,
        builtUpperBody.legR,
        builtUpperBody.legL,
        builtUpperBody.bustCenterR,
        builtUpperBody.bustCenterL,
        builtUpperBody.waistCenter,
        builtUpperBody.hipCenter,
        builtUpperBody.gluteCenterR,
        builtUpperBody.gluteCenterL,
        triFingerId,
        vertFingerU
      )
    : null;

  return {
    mesh: {
      restPos,
      livePos,
      liveNorm,
      colors,
      wireRest,
      wireLive,
      upperLidW,
      lowerLidW,
      browW,
      browInnerW,
      jawW,
      upperLipW,
      lowerLipW,
      mouthCornerW,
      cheekSmileW,
      sideSign,
      triPart,
      activeDeformTris: new Uint32Array(activeDeformList),
      bodyRig,
      _hadYaw: false,
      eyeCenterL: mapHeadVertexForBody(eyeCenterL, 1),
      eyeCenterR: mapHeadVertexForBody(eyeCenterR, 1),
      eyeRadius: eyeRadius * headScaleFactor,
      jawPivot: mapHeadVertexForBody(jawPivot, 0),
      mouthCenter: mapHeadVertexForBody(mouthCenter, 0),
      triCount,
    },
    landmarkPoints3D:
      step >= 7
        ? lmPoints3D.map((lm) => {
            const mp = mapHeadVertexForBody([lm.x, lm.y, lm.z], 0);
            return { ...lm, x: mp[0], y: mp[1], z: mp[2], radius: lm.radius * headScaleFactor };
          })
        : lmPoints3D,
    frontOverlayTris,
    slice8OverlayTris,
    stats: {
      landmarkCount: landmarks.length,
      triCount,
      faceTris,
      craniumTris,
      hairTris,
      bodyTris,
      handTris,
      rebuildTris,
    },
  };
}

// ---------- Curved PN-Triangle Adaptive Rebuild + Portrait Flat-Color Sampler ----------

function isBackdropPixel(r: number, g: number, b: number): boolean {
  const dr = r - 50;
  const dg = g - 59;
  const db = b - 69;
  return dr * dr + dg * dg + db * db < 34 * 34;
}

function isIrisOrScleraPixel(r: number, g: number, b: number): boolean {
  if (g > r + 8 && b > r + 2 && g > 65) return true; // emerald-teal iris
  if (r > 205 && g > 205 && b > 205 && Math.abs(r - b) < 16) return true; // bright white sclera
  return false;
}

function isSilverHairOnSkinPixel(r: number, g: number, b: number): boolean {
  // Portrait silver-white hair is cool/neutral (b >= r - 8) and light/mid-gray-white
  return b >= r - 8 && r + g + b > 360;
}

function isWarmSkinPixel(r: number, g: number, b: number): boolean {
  return r > 120 && r - b > 22 && g > 85;
}

function sampleRawPortraitPixel(
  sampler: SpatialPortraitSampler,
  u: number,
  v: number
): [number, number, number] {
  const px = clamp(Math.round(u * (sampler.width - 1)), 0, sampler.width - 1);
  const py = clamp(Math.round(v * (sampler.height - 1)), 0, sampler.height - 1);
  const idx = (py * sampler.width + px) * 4;
  return [sampler.data[idx], sampler.data[idx + 1], sampler.data[idx + 2]];
}

function sampleSolidTriColorFromPortrait(
  a: Vec3,
  b: Vec3,
  c: Vec3,
  nx: number,
  ny: number,
  nz: number,
  wa: VertexRigMeta,
  wb: VertexRigMeta,
  wc: VertexRigMeta,
  tr: PaintedTriRecord,
  sampler: SpatialPortraitSampler | null,
  bodyPal?: UpperBodySkinPalette | null
): [number, number, number] {
  // Upper Body (`part 7`) & Sculpted 5-Finger Hands / U-Nails (`part 8`): anatomical flat shading matching portrait skin!
  if ((tr.part === 7 || tr.part === 8 || tr.part === 9) && bodyPal) {
    return shadeUpperBodyTriColor(
      a,
      b,
      c,
      nx,
      ny,
      nz,
      bodyPal,
      tr.rgb,
      tr.part,
      tr.isNail,
      tr.isHemCap
    );
  }

  // Keep pure procedural 3D eyes, oral cavity/teeth, eye socket walls, 3D winged lashes, pearl studs, and bare oval cranium!
  if (
    tr.part === 1 ||
    tr.part === 6 ||
    tr.part === 2 ||
    tr.isLash ||
    tr.isPearl ||
    tr.hex === PAL.eyeSocketDark
  ) {
    return tr.rgb;
  }

  const cx = (a[0] + b[0] + c[0]) / 3;
  const cy = (a[1] + b[1] + c[1]) / 3;
  const cz = (a[2] + b[2] + c[2]) / 3;

  // Coherent 360° directional silver-white strand & shadow painting (matches reference portrait lines & shadows!)
  const evalDirectionalHairRgb = (): [number, number, number] => {
    if (tr.hex === PAL.hairPartDark) return tr.rgb;
    const az = Math.atan2(cx, cz); // 0=front, +PI/2=right, -PI/2=left, +-PI=back
    // Curved strand flow coordinate matching reference portrait:
    // - On front/crown, strands fan out cleanly from the left side-part (x ≈ -22, y ≈ 76)
    // - On sides & back, strands stream smoothly downward along azimuth with gentle inward bob-tip curve!
    let strandCoord: number;
    if (cz > 4 && cy > 22) {
      // Diagonal fan sweeping from left side-part across right bangs & left temple
      const dxp = cx + 22.0;
      const dyp = cy - 78.0;
      strandCoord = Math.atan2(dyp, dxp) * 14.0 + (dxp >= 0 ? -cy * 0.045 : cy * 0.035);
    } else {
      // Flowing vertical/inward-curving bob curtains along left, right, and full back dome
      strandCoord = az * 24.0 + Math.sin(cy * 0.024) * 1.15;
    }
    // Crisp coherent strand-ribbon modulation (distinct light-silver ridges + cool slate-gray strand lines!)
    const lockWave = Math.sin(strandCoord);
    const fineGroove = Math.pow(0.5 - 0.5 * Math.cos(strandCoord * 2.0 + 0.4), 2.0); // crisp narrow strand line
    const strandDelta = lockWave * 0.135 - fineGroove * 0.145;

    // Signature curved platinum sheen band arching across the upper dome & sweeping bangs!
    const crownHalo = clamp(1.0 - Math.abs(cy - 68.0) / 34.0, 0, 1);
    const sideSheen = clamp(1.0 - Math.abs(cy - 22.0) / 34.0, 0, 1) * (Math.abs(cx) > 36 ? 0.06 : 0.04);
    const topLight = Math.max(0, ny) * 0.14;
    // Crisp left side-part shadow groove (x ≈ -22, y ≈ 52..92)
    const distPart = Math.hypot((cx + 21.5) * 1.35, (cy - 74.0) * 0.55);
    const partCrease = cz > -12 && cy > 38 ? clamp(1.0 - distPart / 16.0, 0, 1) * 0.34 : 0;
    // Lower bob hem & inner-curtain cool slate occlusion (matches reference dark underside shadows!)
    const hemShade = cy < -18 ? clamp((-18 - cy) / 52.0, 0, 0.36) : 0;
    const innerCurtainShade = Math.abs(cx) < 62 && cy < -2 && cz < 6 ? 0.14 : 0;
    const backLowerShade = cz < -35 && cy < 20 ? clamp((20 - cy) / 80.0, 0, 0.16) : 0;

    const lum = clamp(
      0.70 +
        crownHalo * 0.19 +
        sideSheen +
        topLight +
        strandDelta -
        partCrease -
        hemShade -
        innerCurtainShade -
        backLowerShade,
      0.24,
      0.97
    );
    // Reference platinum/silver-slate palette: crisp ice-white highlights + cool blue-slate shadow grooves!
    const shadowCool = clamp((0.76 - lum) * 0.16, 0, 0.10);
    const sr = clamp(lum * (0.945 - shadowCool * 0.55), 0, 1);
    const sg = clamp(lum * (0.968 - shadowCool * 0.22), 0, 1);
    const sb = clamp(lum * (1.022 + shadowCool * 0.72), 0, 1);
    return [srgbToLinear(sr), srgbToLinear(sg), srgbToLinear(sb)];
  };

  const isCollar = tr.part === 4 && (tr.hex === PAL.collarLit || tr.hex === PAL.collarDark);

  // Smooth neck-to-torso color transition in Step 7 (across front, sides, back & under-chin!) so there is ZERO dark band on the neck!
  const blendNeckToBody = (rgb: [number, number, number]): [number, number, number] => {
    if (!bodyPal || isCollar) return rgb;
    if (tr.part === 0) {
      // Softly unify the very bottom chin/jawline border (cy < -44) with the warm body skin palette so zero muddy chin blotch appears!
      if (cy < -44 && avgLip < 0.15) {
        const jawBlend = clamp((-44 - cy) / 18.0, 0, 0.58);
        const bodyCol = shadeUpperBodyTriColor(a, b, c, nx, ny, nz, bodyPal, rgb, 7);
        return [
          lerp(rgb[0], bodyCol[0], jawBlend),
          lerp(rgb[1], bodyCol[1], jawBlend),
          lerp(rgb[2], bodyCol[2], jawBlend),
        ];
      }
      return rgb;
    }
    if (tr.part !== 4) return rgb;
    const tBody = clamp(0.88 + clamp((-48 - cy) / 22.0, 0, 0.12), 0.88, 1.0);
    const bodyCol = shadeUpperBodyTriColor(a, b, c, nx, ny, nz, bodyPal, rgb, 7);
    // Keep only a soft, natural submental shadow directly on downward-facing under-chin facets (ny < -0.45)
    const submentalShade = ny < -0.45 ? clamp((-0.45 - ny) * 0.22, 0, 0.10) : 0.0;
    return [
      lerp(rgb[0], bodyCol[0] * (1 - submentalShade), tBody),
      lerp(rgb[1], bodyCol[1] * (1 - submentalShade * 1.08), tBody),
      lerp(rgb[2], bodyCol[2] * (1 - submentalShade * 1.14), tBody),
    ];
  };

  if (!sampler) {
    if (tr.part === 5 && !tr.isContour) return evalDirectionalHairRgb();
    if (tr.part === 4) return blendNeckToBody(tr.rgb);
    return tr.rgb;
  }

  const isBrow = tr.part === 0 && (tr.hex === PAL.inkBrow || tr.hex === PAL.inkBrowDark);
  const avgUpLid = ((wa.upperLidW ?? 0) + (wb.upperLidW ?? 0) + (wc.upperLidW ?? 0)) / 3;
  const avgLoLid = ((wa.lowerLidW ?? 0) + (wb.lowerLidW ?? 0) + (wc.lowerLidW ?? 0)) / 3;
  const avgLip = Math.max(
    ((wa.upperLipW ?? 0) + (wb.upperLipW ?? 0) + (wc.upperLipW ?? 0)) / 3,
    ((wa.lowerLipW ?? 0) + (wb.lowerLipW ?? 0) + (wc.lowerLipW ?? 0)) / 3
  );

  // 4-point area average inside this single triangle -> ONE single solid flat RGB (zero smoothing!)
  const samplePts: Vec3[] = [
    [cx, cy, cz],
    [lerp(cx, a[0], 0.52), lerp(cy, a[1], 0.52), lerp(cz, a[2], 0.52)],
    [lerp(cx, b[0], 0.52), lerp(cy, b[1], 0.52), lerp(cz, b[2], 0.52)],
    [lerp(cx, c[0], 0.52), lerp(cy, c[1], 0.52), lerp(cz, c[2], 0.52)],
  ];

  // Hair (`part 5`): anisotropic strand-tangent sampling of portrait lines & shadows, blended with coherent 3D strand flow!
  if (tr.part === 5) {
    if (tr.hex === PAL.hairPartDark || tr.isContour) return tr.rgb;
    const frontBlend = clamp((nz + 0.08) / 0.42, 0, 1);
    const sideBackRgb = evalDirectionalHairRgb();
    if (frontBlend <= 0.01) return sideBackRgb;

    // Anisotropic 7-point filter strictly ALONG the curved portrait strand tangent (smooths noise, sharpens strand lines!)
    const u0 = xToFrontU(cx);
    const v0 = yToFrontV(cy);
    let tanU = 0.0;
    let tanV = 0.013;
    if (cy > 28) {
      // Upper crown & diagonal right curtain bang flow away from left side-part (u ≈ 0.405, v ≈ 0.14)
      const dir = u0 >= 0.405 ? 1 : -1;
      tanU = dir * 0.012;
      tanV = 0.0085;
    } else {
      // Mid & lower bob curtains curve smoothly down and gently inward at the hem
      tanU = (u0 > 0.5 ? -0.004 : 0.004) * clamp((14 - cy) / 68, 0, 1);
      tanV = 0.014;
    }

    const hairUVs: Array<[number, number]> = [
      [u0, v0],
      [u0 - tanU * 0.55, v0 - tanV * 0.55],
      [u0 + tanU * 0.55, v0 + tanV * 0.55],
      [u0 - tanU * 1.15, v0 - tanV * 1.15],
      [u0 + tanU * 1.15, v0 + tanV * 1.15],
      [u0 - tanU * 1.7, v0 - tanV * 1.7],
      [u0 + tanU * 1.7, v0 + tanV * 1.7],
    ];

    let sumR = 0,
      sumG = 0,
      sumB = 0,
      valid = 0;
    // Allow authentic cool-slate hair shadow grooves (down to sum>=185), while rejecting dark backdrop & warm skin!
    const isBadHairPx = (r: number, g: number, b: number) =>
      isBackdropPixel(r, g, b) || isWarmSkinPixel(r, g, b) || r + g + b < 185;

    for (let i = 0; i < hairUVs.length; i++) {
      let [u, v] = hairUVs[i];
      let [r, g, bVal] = sampleRawPortraitPixel(sampler, u, v);
      if (isBadHairPx(r, g, bVal)) {
        const du = u - 0.5;
        const dv = v - 0.44;
        const dl = Math.hypot(du, dv) || 1;
        for (const [stepR, stepV] of [
          [-0.012, -0.014],
          [-0.024, -0.024],
          [0.014, -0.012],
          [0.0, -0.032],
        ]) {
          const nu = u + (du / dl) * stepR;
          const nv = v + (dv / dl) * stepR + stepV;
          const [r2, g2, b2] = sampleRawPortraitPixel(sampler, nu, nv);
          if (!isBadHairPx(r2, g2, b2)) {
            r = r2;
            g = g2;
            bVal = b2;
            break;
          }
        }
      }
      if (!isBadHairPx(r, g, bVal)) {
        sumR += r;
        sumG += g;
        sumB += bVal;
        valid++;
      }
    }
    if (valid === 0) return sideBackRgb;
    const linR = srgbToLinear(sumR / (valid * 255));
    const linG = srgbToLinear(sumG / (valid * 255));
    const linB = srgbToLinear(sumB / (valid * 255));
    // Blend 54% portrait anisotropic strand tone + 46% coherent 3D directional strand/shadow ribbons!
    const portraitMixed: [number, number, number] = [
      lerp(linR, sideBackRgb[0], 0.46),
      lerp(linG, sideBackRgb[1], 0.46),
      lerp(linB, sideBackRgb[2], 0.46),
    ];
    return [
      lerp(sideBackRgb[0], portraitMixed[0], frontBlend),
      lerp(sideBackRgb[1], portraitMixed[1], frontBlend),
      lerp(sideBackRgb[2], portraitMixed[2], frontBlend),
    ];
  }

  // Ears (`part 3`): clean warm portrait skin modulated by anatomical helix / antihelix / deep concha shadow!
  if (tr.part === 3) {
    // Back of ear uses clean shaded ear-back skin so it blends seamlessly into the mastoid/neck
    if (nz < -0.15) return tr.rgb;
    let sumR = 0,
      sumG = 0,
      sumB = 0,
      valid = 0;
    for (let i = 0; i < samplePts.length; i++) {
      const u = xToFrontU(samplePts[i][0]);
      const v = yToFrontV(samplePts[i][1]);
      let [r, g, bVal] = sampleRawPortraitPixel(sampler, u, v);
      const isBadEarPx = (rr: number, gg: number, bb: number) =>
        isBackdropPixel(rr, gg, bb) || isSilverHairOnSkinPixel(rr, gg, bb) || rr - bb < 12 || rr + gg + bb < 220;
      if (isBadEarPx(r, g, bVal)) {
        // Nudge toward center of ear bowl in reference portrait
        const targetU = cx >= 0 ? 0.728 : 0.272;
        for (const pull of [0.35, 0.65, 0.9]) {
          const [r2, g2, b2] = sampleRawPortraitPixel(sampler, lerp(u, targetU, pull), lerp(v, 0.475, pull * 0.4));
          if (!isBadEarPx(r2, g2, b2)) {
            r = r2;
            g = g2;
            bVal = b2;
            break;
          }
        }
      }
      if (!isBadEarPx(r, g, bVal)) {
        sumR += r;
        sumG += g;
        sumB += bVal;
        valid++;
      }
    }
    if (valid === 0) return tr.rgb;
    const pLinR = srgbToLinear(sumR / (valid * 255));
    const pLinG = srgbToLinear(sumG / (valid * 255));
    const pLinB = srgbToLinear(sumB / (valid * 255));
    // Preserve sculpted 3D helix brightness & concha bowl depth so ears read crisply at every angle!
    const sculptWeight =
      tr.hex === PAL.earDeep
        ? 0.56
        : tr.hex === PAL.earConcha
          ? 0.44
          : tr.hex === PAL.earLit
            ? 0.34
            : 0.38;
    const earBlend = clamp((nz + 0.15) / 0.45, 0, 1);
    const mixedR = lerp(pLinR, tr.rgb[0], sculptWeight);
    const mixedG = lerp(pLinG, tr.rgb[1], sculptWeight);
    const mixedB = lerp(pLinB, tr.rgb[2], sculptWeight);
    return [
      lerp(tr.rgb[0], mixedR, earBlend),
      lerp(tr.rgb[1], mixedG, earBlend),
      lerp(tr.rgb[2], mixedB, earBlend),
    ];
  }

  // Eyebrows (`isBrow`): crisp cohesive warm ash-taupe / charcoal brow arch (filters out pale skin spots!)
  if (isBrow) {
    let sumR = 0,
      sumG = 0,
      sumB = 0,
      valid = 0;
    for (let i = 0; i < samplePts.length; i++) {
      const u = xToFrontU(samplePts[i][0]);
      const v = yToFrontV(samplePts[i][1]);
      const [r, g, bVal] = sampleRawPortraitPixel(sampler, u, v);
      // Accept authentic dark/mid taupe brow hair pixels; reject bright pale forehead skin!
      const isPaleSkin = r > 158 && g > 125 && r - bVal > 16;
      if (!isPaleSkin && !isBackdropPixel(r, g, bVal) && !isSilverHairOnSkinPixel(r, g, bVal)) {
        sumR += r;
        sumG += g;
        sumB += bVal;
        valid++;
      }
    }
    if (valid === 0) return tr.rgb;
    const pR = srgbToLinear(sumR / (valid * 255));
    const pG = srgbToLinear(sumG / (valid * 255));
    const pB = srgbToLinear(sumB / (valid * 255));
    // Rich uniform ash-taupe/charcoal eyebrow arch (slightly softer inner head, crisp arch & tail)
    const innerSoft = clamp(1.0 - (Math.abs(cx) - 10.0) / 14.0, 0, 1) * 0.08;
    return [
      lerp(pR, tr.rgb[0], 0.45) + innerSoft * 0.06,
      lerp(pG, tr.rgb[1], 0.45) + innerSoft * 0.05,
      lerp(pB, tr.rgb[2], 0.45) + innerSoft * 0.04,
    ];
  }

  // Crew-neck collar: keep crisp dark navy-charcoal without ever picking up lower neck skin!
  if (isCollar) {
    return tr.rgb;
  }

  // Face (`part 0`) & Neck/Collar (`part 4`)
  const frontSkinBlend =
    tr.part === 0
      ? Math.abs(cx) > 36 && nz < 0.38
        ? clamp((nz - 0.08) / 0.34, 0.22, 1.0)
        : 1.0
      : clamp((nz + 0.04) / 0.32, 0, 1);
  if (frontSkinBlend <= 0.01) return blendNeckToBody(tr.rgb);

  const inNostrilZone = tr.part === 0 && Math.abs(cx) < 12 && cy > -22 && cy < -10;
  let sumR = 0,
    sumG = 0,
    sumB = 0,
    valid = 0;

  for (let i = 0; i < samplePts.length; i++) {
    let u = xToFrontU(samplePts[i][0]);
    let v = yToFrontV(samplePts[i][1]);

    // Eyelid protection: keep blinking upper/lower eyelids clean skin so green iris NEVER paints onto eyelids!
    if (avgUpLid > 0.25) v -= 0.006 * avgUpLid;
    if (avgLoLid > 0.25) v += 0.005 * avgLoLid;

    let [r, g, bVal] = sampleRawPortraitPixel(sampler, u, v);

    // Reject green iris / bright sclera on eyelid skin
    if ((avgUpLid > 0.2 || avgLoLid > 0.2) && isIrisOrScleraPixel(r, g, bVal)) {
      const dirV = avgUpLid >= avgLoLid ? -1 : 1;
      for (const dv of [0.012, 0.022, 0.032]) {
        const [r2, g2, b2] = sampleRawPortraitPixel(sampler, u, v + dirV * dv);
        if (!isIrisOrScleraPixel(r2, g2, b2) && !isBackdropPixel(r2, g2, b2)) {
          r = r2;
          g = g2;
          bVal = b2;
          break;
        }
      }
    }

    // Reject silver-white hair AND diagonal bang ink shadow overlapping bare upper forehead skin (mirror to exposed lit forehead!)
    const inOpenForeheadBlotch = tr.part === 0 && cy > 27 && Math.abs(cx) < 38 && (r < 214 || r - bVal < 18);
    if (isSilverHairOnSkinPixel(r, g, bVal) || inOpenForeheadBlotch) {
      const mirrorU = clamp(1.0 - u, 0.35, 0.54);
      const [rm, gm, bm] = sampleRawPortraitPixel(sampler, mirrorU, Math.min(v, 0.34));
      if (!isSilverHairOnSkinPixel(rm, gm, bm) && !isBackdropPixel(rm, gm, bm) && rm > 205 && rm - bm >= 16) {
        r = rm;
        g = gm;
        bVal = bm;
      } else {
        const [rn, gn, bn] = sampleRawPortraitPixel(sampler, 0.455, 0.315);
        if (!isSilverHairOnSkinPixel(rn, gn, bn) && !isBackdropPixel(rn, gn, bn)) {
          r = rn;
          g = gn;
          bVal = bn;
        }
      }
    }

    // Reject dark crew-neck collar pixels bleeding onto lower neck skin (`part 4` non-collar)
    if (tr.part === 4 && r + g + bVal < 210) {
      for (const dv of [0.015, 0.03, 0.048]) {
        const [rn, gn, bn] = sampleRawPortraitPixel(sampler, lerp(u, 0.5, 0.1), v - dv);
        if (rn + gn + bn >= 220 && !isBackdropPixel(rn, gn, bn)) {
          r = rn;
          g = gn;
          bVal = bn;
          break;
        }
      }
    }

    // Reject dark/muddy gray-brown chin-outline shadow pixels on the lower chin pad (cy < -38) so chin stays luminous & clean!
    if (tr.part === 0 && cy < -38 && avgLip < 0.18 && (r < 224 || g < 185 || r - bVal < 18 || r + g + bVal < 585)) {
      const cleanU = lerp(u, 0.5, 0.35);
      const cleanV = Math.min(v, 0.686);
      const [rc, gc, bc] = sampleRawPortraitPixel(sampler, cleanU, cleanV);
      if (rc >= 220 && gc >= 182 && !isBackdropPixel(rc, gc, bc) && !isSilverHairOnSkinPixel(rc, gc, bc)) {
        r = rc;
        g = gc;
        bVal = bc;
      } else {
        const [rc2, gc2, bc2] = sampleRawPortraitPixel(sampler, 0.5, 0.678);
        if (rc2 >= 215 && !isBackdropPixel(rc2, gc2, bc2)) {
          r = rc2;
          g = gc2;
          bVal = bc2;
        }
      }
    }

    // Reject stray dark comic-ink outline speckles on open cheek/jaw/forehead/nose skin (not in lips/nostrils/eyelids!)
    const isStrayInkSpeckle =
      tr.part === 0 &&
      avgLip < 0.25 &&
      avgUpLid < 0.2 &&
      avgLoLid < 0.2 &&
      !inNostrilZone &&
      r + g + bVal < 285;
    if (isStrayInkSpeckle) {
      for (const pull of [0.07, 0.14]) {
        const nu = lerp(u, 0.5, pull);
        const nv = lerp(v, 0.55, pull * 0.45);
        const [rn, gn, bn] = sampleRawPortraitPixel(sampler, nu, nv);
        if (rn + gn + bn >= 305 && !isBackdropPixel(rn, gn, bn) && !isSilverHairOnSkinPixel(rn, gn, bn)) {
          r = rn;
          g = gn;
          bVal = bn;
          break;
        }
      }
    }

    // Reject backdrop pixels near outer jaw/neck silhouette by nudging slightly inward
    if (isBackdropPixel(r, g, bVal)) {
      const nu = lerp(u, 0.5, 0.08);
      const nv = lerp(v, 0.56, 0.05);
      const [rn, gn, bn] = sampleRawPortraitPixel(sampler, nu, nv);
      if (!isBackdropPixel(rn, gn, bn) && !isSilverHairOnSkinPixel(rn, gn, bn)) {
        r = rn;
        g = gn;
        bVal = bn;
      }
    }

    const badPixel =
      isBackdropPixel(r, g, bVal) ||
      isSilverHairOnSkinPixel(r, g, bVal) ||
      (tr.part === 4 && r + g + bVal < 200) ||
      ((avgUpLid > 0.2 || avgLoLid > 0.2) && isIrisOrScleraPixel(r, g, bVal));

    if (!badPixel) {
      sumR += r;
      sumG += g;
      sumB += bVal;
      valid++;
    }
  }

  if (valid === 0) return tr.rgb;
  let linR = srgbToLinear(sumR / (valid * 255));
  let linG = srgbToLinear(sumG / (valid * 255));
  let linB = srgbToLinear(sumB / (valid * 255));

  // Subtle sculpted bridge highlight & side-nose plane readability on the nose (keeps flat facets expressive!)
  if (tr.part === 0 && Math.abs(cx) < 5.5 && cy > -15 && cy < 12 && cz > 58 && nz > 0.78) {
    linR = Math.min(1, linR * 1.045);
    linG = Math.min(1, linG * 1.04);
    linB = Math.min(1, linB * 1.035);
  }

  if (frontSkinBlend >= 0.99) return blendNeckToBody([linR, linG, linB]);
  return blendNeckToBody([
    lerp(tr.rgb[0], linR, frontSkinBlend),
    lerp(tr.rgb[1], linG, frontSkinBlend),
    lerp(tr.rgb[2], linB, frontSkinBlend),
  ]);
}

function recolorBaseTrisFromPortrait(
  baseTris: PaintedTriRecord[],
  sampler: SpatialPortraitSampler | null,
  bodyPal?: UpperBodySkinPalette | null
): PaintedTriRecord[] {
  return baseTris.map((tr) => {
    if (tr.isContour) return tr;
    const e1x = tr.b[0] - tr.a[0],
      e1y = tr.b[1] - tr.a[1],
      e1z = tr.b[2] - tr.a[2];
    const e2x = tr.c[0] - tr.a[0],
      e2y = tr.c[1] - tr.a[1],
      e2z = tr.c[2] - tr.a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const rgb = sampleSolidTriColorFromPortrait(
      tr.a,
      tr.b,
      tr.c,
      nx,
      ny,
      nz,
      tr.wa,
      tr.wb,
      tr.wc,
      tr,
      sampler,
      bodyPal
    );
    return { ...tr, rgb };
  });
}

function lerpRigMetaBary(
  wa: VertexRigMeta,
  wb: VertexRigMeta,
  wc: VertexRigMeta,
  bw0: number,
  bw1: number,
  bw2: number
): VertexRigMeta {
  const mix = (a?: number, b?: number, c?: number) =>
    (a ?? 0) * bw0 + (b ?? 0) * bw1 + (c ?? 0) * bw2;
  const sgnMix = (wa.sideSign ?? 0) * bw0 + (wb.sideSign ?? 0) * bw1 + (wc.sideSign ?? 0) * bw2;
  const sideSign: -1 | 0 | 1 = sgnMix > 0.15 ? 1 : sgnMix < -0.15 ? -1 : 0;
  return {
    upperLidW: mix(wa.upperLidW, wb.upperLidW, wc.upperLidW),
    lowerLidW: mix(wa.lowerLidW, wb.lowerLidW, wc.lowerLidW),
    browW: mix(wa.browW, wb.browW, wc.browW),
    browInnerW: mix(wa.browInnerW, wb.browInnerW, wc.browInnerW),
    jawW: mix(wa.jawW, wb.jawW, wc.jawW),
    upperLipW: mix(wa.upperLipW, wb.upperLipW, wc.upperLipW),
    lowerLipW: mix(wa.lowerLipW, wb.lowerLipW, wc.lowerLipW),
    mouthCornerW: mix(wa.mouthCornerW, wb.mouthCornerW, wc.mouthCornerW),
    cheekSmileW: mix(wa.cheekSmileW, wb.cheekSmileW, wc.cheekSmileW),
    sideSign,
  };
}

function computePortraitGradient(
  sampler: SpatialPortraitSampler | null,
  u: number,
  v: number
): number {
  if (!sampler) return 0;
  const du = 1.5 / sampler.width;
  const dv = 1.5 / sampler.height;
  const [rl, gl, bl] = sampleRawPortraitPixel(sampler, u - du, v);
  const [rr, gr, br] = sampleRawPortraitPixel(sampler, u + du, v);
  const [ru, gu, bu] = sampleRawPortraitPixel(sampler, u, v - dv);
  const [rd, gd, bd] = sampleRawPortraitPixel(sampler, u, v + dv);
  const gx = Math.hypot(rr - rl, gr - gl, br - bl);
  const gy = Math.hypot(rd - ru, gd - gu, bd - bu);
  return clamp(Math.hypot(gx, gy) / 140, 0, 1);
}

interface RemeshVert {
  p: Vec3;
  w: VertexRigMeta;
  /** True if vertex lies on an open boundary or protected material/part seam */
  isBoundary: boolean;
  /** True if vertex is a sharp corner or anatomical landmark anchor (never collapse/drift) */
  isCorner: boolean;
  /** True if vertex lies on high-detail anatomy (eyelid, lip, nose tip/nostril) where normal fairing = 0 */
  noFairing: boolean;
  /** Local part/sub-zone tag for adaptive edge length evaluation */
  part: number;
  isCollar: boolean;
  isSocket: boolean;
}

interface RemeshTri {
  a: number;
  b: number;
  c: number;
  part: number;
  hex: string;
  rgb: [number, number, number];
  isCollar: boolean;
  isSocket: boolean;
  isBrow: boolean;
  isPearl?: boolean;
  isHemCap?: boolean;
  dead?: boolean;
}

function edgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

function triEquilateralQuality(pa: Vec3, pb: Vec3, pc: Vec3): number {
  const e1x = pb[0] - pa[0], e1y = pb[1] - pa[1], e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0], e2y = pc[1] - pa[1], e2z = pc[2] - pa[2];
  const e3x = pc[0] - pb[0], e3y = pc[1] - pb[1], e3z = pc[2] - pb[2];
  const l1 = e1x * e1x + e1y * e1y + e1z * e1z;
  const l2 = e2x * e2x + e2y * e2y + e2z * e2z;
  const l3 = e3x * e3x + e3y * e3y + e3z * e3z;
  const sumL = l1 + l2 + l3;
  if (sumL < 1e-8) return 0;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const area2 = Math.hypot(nx, ny, nz);
  // 2*sqrt(3)*area2 / sumL == 1.0 for equilateral triangle, -> 0 for needle sliver!
  return (3.464101615 * area2) / sumL;
}

function triUnitNormal(pa: Vec3, pb: Vec3, pc: Vec3): Vec3 {
  const e1x = pb[0] - pa[0], e1y = pb[1] - pa[1], e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0], e2y = pc[1] - pa[1], e2z = pc[2] - pa[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function evalAdaptiveTargetEdgeLen(
  p: Vec3,
  w: VertexRigMeta,
  part: number,
  isCollar: boolean,
  isSocket: boolean,
  sampler: SpatialPortraitSampler | null,
  densityScale = 1.0
): number {
  const x = p[0], y = p[1], z = p[2];
  const ax = Math.abs(x);

  // Bare oval cranium (part 2): large clean equilateral dome facets (~350 tris total!)
  if (part === 2) {
    return 13.8 * densityScale;
  }

  // Ears (part 3): crisp sculptural detail for helix, antihelix, concha bowl & rounded lobe!
  if (part === 3) {
    return 4.2 * densityScale;
  }

  // Neck & Collar (part 4): fine curved cervical finish on both front & nape (supports head pitch & smooth back curve!)
  if (part === 4) {
    if (isCollar) return 8.4 * densityScale;
    return (z > 0 ? 7.8 : 8.6) * densityScale;
  }

  // Upper Body, Shoulders, Curved Arms & Forearms (part 7): smart adaptive triangle budget!
  if (part === 7) {
    return evalUpperBodyTargetEdgeLen(p, densityScale);
  }

  // Silver-white Bob Hair (part 5): finer on sweeping front bangs/edges, broad clean facets on sides & back!
  if (part === 5) {
    let baseL = z > 18 ? 8.2 : z > -18 ? 11.2 : 14.5;
    if (sampler && z > 8) {
      const grad = computePortraitGradient(sampler, xToFrontU(x), yToFrontV(y));
      baseL *= 1.0 - grad * 0.28;
    }
    return Math.max(5.5, baseL) * densityScale;
  }

  // Face (part 0): true anatomical + portrait-contrast adaptive sizing!
  if (isSocket) return 4.4 * densityScale;

  // Baseline smooth skin (forehead center, mid-cheeks, lower jaw) -> clean equilateral medium facets!
  let baseL = 8.4;

  // High-detail anatomical zones (concentrate triangles ONLY where anatomy & expressions live!)
  const lidW = Math.max(w.upperLidW ?? 0, w.lowerLidW ?? 0);
  const lipW = Math.max(w.upperLipW ?? 0, w.lowerLipW ?? 0, w.mouthCornerW ?? 0);
  const browW = w.browW ?? 0;

  if (lidW > 0.12) {
    baseL = Math.min(baseL, lerp(5.6, 3.2, clamp(lidW, 0, 1)));
  }
  if (lipW > 0.1) {
    baseL = Math.min(baseL, lerp(5.0, 2.8, clamp(lipW, 0, 1)));
  }
  if (browW > 0.12) {
    baseL = Math.min(baseL, lerp(5.8, 3.6, clamp(browW, 0, 1)));
  }
  // Nose tip, wings & nostrils
  if (ax < 18 && y > -26 && y < 10 && z > 52) {
    baseL = Math.min(baseL, y < -6 ? 3.1 : 4.5);
  }
  // Eye perimeter halo
  if (ax > 11 && ax < 46 && y > 4 && y < 34 && z > 35) {
    baseL = Math.min(baseL, 5.0);
  }
  // Portrait ink/contrast gradient adaptivity (places smaller triangles right along brows/nose/lips/contours!)
  if (sampler && z > 18) {
    const grad = computePortraitGradient(sampler, xToFrontU(x), yToFrontV(y));
    baseL *= 1.0 - grad * 0.34;
  }

  return clamp(baseL, 2.7, 10.0) * densityScale;
}

/**
 * Botsch-Kobbelt Incremental Adaptive Isotropic Remesher on a contiguous anatomical shell.
 * Eliminates needle slivers and coarse base creases via:
 *   1) Simultaneous curved PN-edge splitting (zero T-junctions)
 *   2) Manifold-safe short-edge collapsing (Link Condition verified)
 *   3) Max-min-angle equilateral edge flipping (erases diagonal cheek/forehead wedges)
 *   4) Tangential relaxation + mild interior organic fairing (smooth 3D anatomy!)
 * Final triangles are emitted 100% unsmoothed (flat per-triangle normal + flat portrait RGB).
 */
function remeshContiguousShell(
  shellTris: PaintedTriRecord[],
  sampler: SpatialPortraitSampler | null,
  densityScale: number,
  iterations = 4,
  bodyPal?: UpperBodySkinPalette | null
): PaintedTriRecord[] {
  if (shellTris.length === 0) return [];

  // 1. Weld vertices into an indexed manifold mesh
  const verts: RemeshVert[] = [];
  const tris: RemeshTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddVert = (p: Vec3, w: VertexRigMeta, part: number, isCollar: boolean, isSocket: boolean): number => {
    // Keep inner upper-lip seam strictly separated from inner lower-lip seam so mouth opens cleanly!
    const lipSeamTag =
      (w.mouthCornerW ?? 0) > 0.75
        ? 0
        : (w.upperLipW ?? 0) > 0.88 && (w.lowerLipW ?? 0) < 0.1
          ? 1
          : (w.lowerLipW ?? 0) > 0.88 && (w.upperLipW ?? 0) < 0.1
            ? 2
            : 0;
    const key = `${lipSeamTag}:${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const existing = vMap.get(key);
    if (existing !== undefined) {
      // Preserve highest semantic rig weight when welding across adjacent triangles
      const ev = verts[existing];
      ev.w = {
        upperLidW: Math.max(ev.w.upperLidW ?? 0, w.upperLidW ?? 0),
        lowerLidW: Math.max(ev.w.lowerLidW ?? 0, w.lowerLidW ?? 0),
        browW: Math.max(ev.w.browW ?? 0, w.browW ?? 0),
        browInnerW: Math.max(ev.w.browInnerW ?? 0, w.browInnerW ?? 0),
        jawW: Math.max(ev.w.jawW ?? 0, w.jawW ?? 0),
        upperLipW: Math.max(ev.w.upperLipW ?? 0, w.upperLipW ?? 0),
        lowerLipW: Math.max(ev.w.lowerLipW ?? 0, w.lowerLipW ?? 0),
        mouthCornerW: Math.max(ev.w.mouthCornerW ?? 0, w.mouthCornerW ?? 0),
        cheekSmileW: Math.max(ev.w.cheekSmileW ?? 0, w.cheekSmileW ?? 0),
        sideSign: ev.w.sideSign || w.sideSign || 0,
      };
      if (isSocket) ev.isSocket = true;
      if (isCollar) ev.isCollar = true;
      return existing;
    }
    const lidOrLip =
      (w.upperLidW ?? 0) > 0.25 ||
      (w.lowerLidW ?? 0) > 0.25 ||
      (w.upperLipW ?? 0) > 0.25 ||
      (w.lowerLipW ?? 0) > 0.25 ||
      (w.mouthCornerW ?? 0) > 0.25 ||
      isSocket ||
      isCollar;
    const isNoseTip = part === 0 && Math.abs(p[0]) < 15 && p[1] > -24 && p[1] < 2 && p[2] > 60;
    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      w: { ...w },
      isBoundary: false,
      isCorner: false,
      noFairing: lidOrLip || isNoseTip || part === 3,
      part,
      isCollar,
      isSocket,
    });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < shellTris.length; i++) {
    const tr = shellTris[i];
    const isCollar = tr.part === 4 && (tr.hex === PAL.collarLit || tr.hex === PAL.collarDark);
    const isSocket = tr.hex === PAL.eyeSocketDark;
    const isBrow = tr.part === 0 && (tr.hex === PAL.inkBrow || tr.hex === PAL.inkBrowDark);
    const a = getOrAddVert(tr.a, tr.wa, tr.part, isCollar, isSocket);
    const b = getOrAddVert(tr.b, tr.wb, tr.part, isCollar, isSocket);
    const c = getOrAddVert(tr.c, tr.wc, tr.part, isCollar, isSocket);
    if (a === b || b === c || c === a) continue;
    tris.push({
      a,
      b,
      c,
      part: tr.part,
      hex: tr.hex,
      rgb: tr.rgb,
      isCollar,
      isSocket,
      isBrow,
      isPearl: tr.isPearl,
      isHemCap: tr.isHemCap,
    });
  }

  // Helper: classify boundary & seam edges + compute smooth per-vertex geometric normals (ONLY for remesh placement!)
  const computeTopologyAndNormals = () => {
    const edgeTris = new Map<string, number[]>();
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let vi = 0; vi < verts.length; vi++) {
      verts[vi].isBoundary = false;
      verts[vi].isCorner = false;
    }

    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti];
      if (t.dead) continue;
      const pa = verts[t.a].p, pb = verts[t.b].p, pc = verts[t.c].p;
      const e1x = pb[0] - pa[0], e1y = pb[1] - pa[1], e1z = pb[2] - pa[2];
      const e2x = pc[0] - pa[0], e2y = pc[1] - pa[1], e2z = pc[2] - pa[2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;

      if (!t.isSocket) {
        vNorms[t.a][0] += nx; vNorms[t.a][1] += ny; vNorms[t.a][2] += nz;
        vNorms[t.b][0] += nx; vNorms[t.b][1] += ny; vNorms[t.b][2] += nz;
        vNorms[t.c][0] += nx; vNorms[t.c][1] += ny; vNorms[t.c][2] += nz;
      }

      const pairs: [number, number][] = [[t.a, t.b], [t.b, t.c], [t.c, t.a]];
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
      n[0] /= l; n[1] /= l; n[2] /= l;
    }

    const seamEdges = new Set<string>();
    const seamCount = new Int32Array(verts.length);

    edgeTris.forEach((list, key) => {
      let isSeam = list.length !== 2;
      if (!isSeam) {
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        // Let neck (part 4) and upper torso (part 7) flow smoothly across the clavicle collar without a hard ridge!
        const isNeckTorsoJoin =
          (t0.part === 4 && t1.part === 7) || (t0.part === 7 && t1.part === 4);
        if (
          (t0.part !== t1.part && !isNeckTorsoJoin) ||
          t0.isCollar !== t1.isCollar ||
          t0.isSocket !== t1.isSocket ||
          t0.isBrow !== t1.isBrow ||
          !!t0.isHemCap !== !!t1.isHemCap
        ) {
          isSeam = true;
        } else if (t0.part === 3 && t1.part === 3) {
          // Lock the sharp outer helix & teardrop lobe ridge (front ear meeting back ear) so the ear never shrinks!
          const n0 = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
          const n1 = triUnitNormal(verts[t1.a].p, verts[t1.b].p, verts[t1.c].p);
          if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.38) {
            isSeam = true;
          }
        }
      }
      if (isSeam) {
        seamEdges.add(key);
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        verts[u].isBoundary = true;
        verts[v].isBoundary = true;
        seamCount[u]++;
        seamCount[v]++;
        // Pin the 8-vertex open wrist oval boundary of part 7 so it stays 100% welded to the 5-finger hand (part 8)!
        if (list.length === 1 && tris[list[0]].part === 7) {
          const pu = verts[u].p;
          const pv = verts[v].p;
          if (
            (pu[1] < -375 && Math.abs(pu[0]) > 145) ||
            (pv[1] < -375 && Math.abs(pv[0]) > 145)
          ) {
            verts[u].isCorner = true;
            verts[v].isCorner = true;
          }
        }
      }
    });

    for (let vi = 0; vi < verts.length; vi++) {
      if (seamCount[vi] >= 3) verts[vi].isCorner = true;
      // Pin midline X=0 symmetry seam vertices from drifting off X=0
      if (Math.abs(verts[vi].p[0]) < 0.15) verts[vi].noFairing = true;
    }

    return { edgeTris, vNorms, seamEdges };
  };

  const getEdgeTargetL = (u: number, v: number): number => {
    const vu = verts[u], vv = verts[v];
    const mid: Vec3 = [
      (vu.p[0] + vv.p[0]) * 0.5,
      (vu.p[1] + vv.p[1]) * 0.5,
      (vu.p[2] + vv.p[2]) * 0.5,
    ];
    const midW = lerpRigMetaBary(vu.w, vv.w, vv.w, 0.5, 0.5, 0);
    // When neck (part 4) meets upper body (part 7), average smoothly; otherwise prioritize finer part
    const part =
      (vu.part === 4 && vv.part === 7) || (vu.part === 7 && vv.part === 4)
        ? 4
        : Math.min(vu.part, vv.part);
    return evalAdaptiveTargetEdgeLen(
      mid,
      midW,
      part,
      vu.isCollar || vv.isCollar,
      vu.isSocket || vv.isSocket,
      sampler,
      densityScale
    );
  };

  // Iterative Botsch-Kobbelt Adaptive Isotropic Remeshing Loop!
  for (let iter = 0; iter < iterations; iter++) {
    // ---- STEP A: SIMULTANEOUS CURVED PN-EDGE SPLIT (len > 4/3 * targetL, ZERO T-JUNCTIONS!) ----
    {
      const { edgeTris, vNorms } = computeTopologyAndNormals();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((_list, key) => {
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        // Never split pinned wrist-to-hand boundary edges so the 8-vertex wrist seam stays 100% watertight!
        if (verts[u].isCorner && verts[v].isCorner && verts[u].part === 7 && verts[v].part === 7) {
          return;
        }
        const pu = verts[u].p, pv = verts[v].p;
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const targetL = getEdgeTargetL(u, v);
        if (len > targetL * 1.32) {
          // Curved cubic PN-Hermite midpoint along (pu, pv, nu, nv) so newly split edges round smoothly!
          const nu = vNorms[u], nv = vNorms[v];
          const dx = pv[0] - pu[0], dy = pv[1] - pu[1], dz = pv[2] - pu[2];
          const wu = dx * nu[0] + dy * nu[1] + dz * nu[2];
          const wv = -(dx * nv[0] + dy * nv[1] + dz * nv[2]);
          const damp = verts[u].isSocket || verts[v].isSocket ? 0.0 : 0.42;
          const mx = (pu[0] + pv[0]) * 0.5 - damp * (wu * nu[0] + wv * nv[0]) * 0.18;
          const my = (pu[1] + pv[1]) * 0.5 - damp * (wu * nu[1] + wv * nv[1]) * 0.18;
          const mz = (pu[2] + pv[2]) * 0.5 - damp * (wu * nu[2] + wv * nv[2]) * 0.18;
          const midW = lerpRigMetaBary(verts[u].w, verts[v].w, verts[v].w, 0.5, 0.5, 0);
          const newIdx = verts.length;
          verts.push({
            p: [mx, my, mz],
            w: midW,
            isBoundary: verts[u].isBoundary && verts[v].isBoundary,
            isCorner: false,
            noFairing: verts[u].noFairing && verts[v].noFairing,
            part: Math.min(verts[u].part, verts[v].part),
            isCollar: verts[u].isCollar && verts[v].isCollar,
            isSocket: verts[u].isSocket && verts[v].isSocket,
          });
          splitMid.set(key, newIdx);
        }
      });

      if (splitMid.size > 0) {
        const nextTris: RemeshTri[] = [];
        const makeTri = (base: RemeshTri, a: number, b: number, c: number): RemeshTri => ({
          a,
          b,
          c,
          part: base.part,
          hex: base.hex,
          rgb: base.rgb,
          isCollar: base.isCollar,
          isSocket: base.isSocket,
          isBrow: base.isBrow,
          isPearl: base.isPearl,
          isHemCap: base.isHemCap,
        });

        for (let ti = 0; ti < tris.length; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          const mAB = splitMid.get(edgeKey(t.a, t.b));
          const mBC = splitMid.get(edgeKey(t.b, t.c));
          const mCA = splitMid.get(edgeKey(t.c, t.a));
          const cnt = (mAB !== undefined ? 1 : 0) + (mBC !== undefined ? 1 : 0) + (mCA !== undefined ? 1 : 0);

          if (cnt === 0) {
            nextTris.push(t);
          } else if (cnt === 3) {
            nextTris.push(makeTri(t, t.a, mAB!, mCA!));
            nextTris.push(makeTri(t, mAB!, t.b, mBC!));
            nextTris.push(makeTri(t, mCA!, mBC!, t.c));
            nextTris.push(makeTri(t, mAB!, mBC!, mCA!));
          } else if (cnt === 2) {
            // Rotate so the unsplit edge is (v1, v2), split edges are (v0,v1)->m01 and (v2,v0)->m20
            let v0 = t.a, v1 = t.b, v2 = t.c, m01 = mAB, m20 = mCA;
            if (mAB === undefined) { v0 = t.c; v1 = t.a; v2 = t.b; m01 = mCA; m20 = mBC; }
            else if (mCA === undefined) { v0 = t.b; v1 = t.c; v2 = t.a; m01 = mBC; m20 = mAB; }
            nextTris.push(makeTri(t, v0, m01!, m20!));
            // Split quad (m01, v1, v2, m20) along the SHORTER diagonal to prevent slivers!
            const d1 = Math.hypot(
              verts[m01!].p[0] - verts[v2].p[0],
              verts[m01!].p[1] - verts[v2].p[1],
              verts[m01!].p[2] - verts[v2].p[2]
            );
            const d2 = Math.hypot(
              verts[m20!].p[0] - verts[v1].p[0],
              verts[m20!].p[1] - verts[v1].p[1],
              verts[m20!].p[2] - verts[v1].p[2]
            );
            if (d1 <= d2) {
              nextTris.push(makeTri(t, m01!, v1, v2));
              nextTris.push(makeTri(t, m01!, v2, m20!));
            } else {
              nextTris.push(makeTri(t, m01!, v1, m20!));
              nextTris.push(makeTri(t, v1, v2, m20!));
            }
          } else {
            // cnt === 1
            if (mAB !== undefined) {
              nextTris.push(makeTri(t, t.a, mAB, t.c));
              nextTris.push(makeTri(t, mAB, t.b, t.c));
            } else if (mBC !== undefined) {
              nextTris.push(makeTri(t, t.b, mBC, t.a));
              nextTris.push(makeTri(t, mBC, t.c, t.a));
            } else {
              nextTris.push(makeTri(t, t.c, mCA!, t.b));
              nextTris.push(makeTri(t, mCA!, t.a, t.b));
            }
          }
        }
        tris.length = 0;
        for (let i = 0; i < nextTris.length; i++) tris.push(nextTris[i]);
      }
    }

    // ---- STEP B: MANIFOLD-SAFE SHORT-EDGE COLLAPSE (len < 0.72 * targetL) ----
    // Removes overcrowded micro-triangles in corners and tight clusters!
    if (iter >= 1) {
      const { edgeTris, seamEdges } = computeTopologyAndNormals();
      // Build vertex -> incident triangle list
      const vTris: number[][] = verts.map(() => []);
      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        vTris[t.a].push(ti);
        vTris[t.b].push(ti);
        vTris[t.c].push(ti);
      }

      const candidates: Array<{ u: number; v: number; len: number; targetL: number; isSeam: boolean }> = [];
      edgeTris.forEach((list, key) => {
        if (list.length !== 1 && list.length !== 2) return;
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const vu = verts[u], vv = verts[v];
        if (vu.isCorner || vv.isCorner) return;
        const isSeam = seamEdges.has(key);
        // Never collapse an interior edge touching two boundary vertices (would pinch a hole!)
        if (!isSeam && vu.isBoundary && vv.isBoundary) return;
        // Keep midline X=0 symmetric
        if (Math.abs(vu.p[0]) < 0.15 !== Math.abs(vv.p[0]) < 0.15) return;

        const len = Math.hypot(vv.p[0] - vu.p[0], vv.p[1] - vu.p[1], vv.p[2] - vu.p[2]);
        const targetL = getEdgeTargetL(u, v);
        if (len < targetL * 0.70) {
          candidates.push({ u, v, len, targetL, isSeam });
        }
      });

      // Collapse shortest edges first
      candidates.sort((a, b) => a.len - b.len);
      const removedVert = new Uint8Array(verts.length);

      for (let ci = 0; ci < candidates.length; ci++) {
        const { u, v, targetL, isSeam } = candidates[ci];
        if (removedVert[u] || removedVert[v]) continue;

        const vu = verts[u], vv = verts[v];
        // Choose survivor: if one is boundary/seam and other interior, keep the boundary vertex fixed!
        let keep = u, drop = v;
        let moveKeepToMid = true;
        if (!isSeam && vu.isBoundary && !vv.isBoundary) {
          keep = u; drop = v; moveKeepToMid = false;
        } else if (!isSeam && vv.isBoundary && !vu.isBoundary) {
          keep = v; drop = u; moveKeepToMid = false;
        } else if (vu.noFairing && !vv.noFairing) {
          keep = u; drop = v; moveKeepToMid = false;
        } else if (vv.noFairing && !vu.noFairing) {
          keep = v; drop = u; moveKeepToMid = false;
        }

        // Gather live incident triangles & verify strict Link Condition (prevents non-manifold pinch!)
        const keepInc = vTris[keep].filter((ti) => !tris[ti].dead);
        const dropInc = vTris[drop].filter((ti) => !tris[ti].dead);
        if (keepInc.length === 0 || dropInc.length === 0) continue;

        const keepNbrs = new Set<number>();
        for (const ti of keepInc) {
          const t = tris[ti];
          if (t.a !== keep) keepNbrs.add(t.a);
          if (t.b !== keep) keepNbrs.add(t.b);
          if (t.c !== keep) keepNbrs.add(t.c);
        }
        const dropNbrs = new Set<number>();
        for (const ti of dropInc) {
          const t = tris[ti];
          if (t.a !== drop) dropNbrs.add(t.a);
          if (t.b !== drop) dropNbrs.add(t.b);
          if (t.c !== drop) dropNbrs.add(t.c);
        }

        let sharedNbrs = 0;
        keepNbrs.forEach((n) => {
          if (dropNbrs.has(n)) sharedNbrs++;
        });
        const sharedTris: number[] = [];
        for (const ti of dropInc) {
          const t = tris[ti];
          if (t.a === keep || t.b === keep || t.c === keep) sharedTris.push(ti);
        }
        if (sharedTris.length !== 1 && sharedTris.length !== 2) continue;
        if (sharedNbrs !== sharedTris.length) continue; // Link Condition failed!

        const newPos: Vec3 = moveKeepToMid
          ? [
              (verts[keep].p[0] + verts[drop].p[0]) * 0.5,
              (verts[keep].p[1] + verts[drop].p[1]) * 0.5,
              (verts[keep].p[2] + verts[drop].p[2]) * 0.5,
            ]
          : [verts[keep].p[0], verts[keep].p[1], verts[keep].p[2]];

        // Verify no surviving triangle flips normal or creates overly long edges
        let safe = true;
        const checkSet = new Set<number>([...keepInc, ...dropInc]);
        for (const ti of checkSet) {
          const t = tris[ti];
          if (t.dead || sharedTris.includes(ti)) continue;
          const oldN = triUnitNormal(verts[t.a].p, verts[t.b].p, verts[t.c].p);
          const pa = t.a === keep || t.a === drop ? newPos : verts[t.a].p;
          const pb = t.b === keep || t.b === drop ? newPos : verts[t.b].p;
          const pc = t.c === keep || t.c === drop ? newPos : verts[t.c].p;
          const newN = triUnitNormal(pa, pb, pc);
          const isSlenderLimb = t.part === 7 && (Math.abs(newPos[0]) > 88 || newPos[1] < -280);
          const minDot = isSlenderLimb ? 0.72 : 0.35;
          if (oldN[0] * newN[0] + oldN[1] * newN[1] + oldN[2] * newN[2] < minDot) {
            safe = false;
            break;
          }
          const eMax = Math.max(
            Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]),
            Math.hypot(pc[0] - pb[0], pc[1] - pb[1], pc[2] - pc[2]),
            Math.hypot(pa[0] - pc[0], pa[1] - pc[1], pa[2] - pc[2])
          );
          if (eMax > targetL * 1.68) {
            safe = false;
            break;
          }
        }
        if (!safe) continue;

        // Perform collapse!
        verts[keep].p = newPos;
        if (moveKeepToMid) {
          verts[keep].w = lerpRigMetaBary(verts[keep].w, verts[drop].w, verts[drop].w, 0.5, 0.5, 0);
        }
        removedVert[drop] = 1;
        for (const ti of sharedTris) tris[ti].dead = true;
        for (const ti of dropInc) {
          const t = tris[ti];
          if (t.dead) continue;
          if (t.a === drop) t.a = keep;
          if (t.b === drop) t.b = keep;
          if (t.c === drop) t.c = keep;
          vTris[keep].push(ti);
        }
      }
    }

    // ---- STEP C: EQUILATERAL QUALITY EDGE FLIP (ERASES LONG DIAGONAL CHEEK/FOREHEAD SLIVERS!) ----
    {
      const { edgeTris, seamEdges } = computeTopologyAndNormals();
      const existingEdges = new Set<string>(edgeTris.keys());

      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        if (t0.dead || t1.dead) return;
        if (t0.part !== t1.part || t0.isCollar !== t1.isCollar || t0.isSocket !== t1.isSocket || t0.isBrow !== t1.isBrow) return;

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);

        // Find directed edge (a -> b) in t0 and opposite vertices c (in t0) and d (in t1)
        let a = -1, b = -1, c = -1;
        if ((t0.a === u && t0.b === v) || (t0.a === v && t0.b === u)) { a = t0.a; b = t0.b; c = t0.c; }
        else if ((t0.b === u && t0.c === v) || (t0.b === v && t0.c === u)) { a = t0.b; b = t0.c; c = t0.a; }
        else if ((t0.c === u && t0.a === v) || (t0.c === v && t0.a === u)) { a = t0.c; b = t0.a; c = t0.b; }
        else return;

        let d = -1;
        if (t1.a !== a && t1.a !== b) d = t1.a;
        else if (t1.b !== a && t1.b !== b) d = t1.b;
        else if (t1.c !== a && t1.c !== b) d = t1.c;
        else return;

        if (c === d) return;
        const newKey = edgeKey(c, d);
        if (existingEdges.has(newKey)) return; // Would create duplicate non-manifold edge!

        // Check surface consistency & dihedral flatness
        const n0 = triUnitNormal(verts[a].p, verts[b].p, verts[c].p);
        const n1 = triUnitNormal(verts[b].p, verts[a].p, verts[d].p);
        if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.32) return;

        const nf0 = triUnitNormal(verts[a].p, verts[d].p, verts[c].p);
        const nf1 = triUnitNormal(verts[d].p, verts[b].p, verts[c].p);
        const avgNx = n0[0] + n1[0], avgNy = n0[1] + n1[1], avgNz = n0[2] + n1[2];
        const avgL = Math.hypot(avgNx, avgNy, avgNz) || 1;
        const ax = avgNx / avgL, ay = avgNy / avgL, az = avgNz / avgL;
        if (nf0[0] * ax + nf0[1] * ay + nf0[2] * az < 0.42) return;
        if (nf1[0] * ax + nf1[1] * ay + nf1[2] * az < 0.42) return;

        const oldMinQ = Math.min(
          triEquilateralQuality(verts[a].p, verts[b].p, verts[c].p),
          triEquilateralQuality(verts[b].p, verts[a].p, verts[d].p)
        );
        const newMinQ = Math.min(
          triEquilateralQuality(verts[a].p, verts[d].p, verts[c].p),
          triEquilateralQuality(verts[d].p, verts[b].p, verts[c].p)
        );

        if (newMinQ > oldMinQ + 0.035) {
          t0.a = a; t0.b = d; t0.c = c;
          t1.a = d; t1.b = b; t1.c = c;
          existingEdges.delete(key);
          existingEdges.add(newKey);
        }
      });
    }

    // ---- STEP D: TANGENTIAL VERTEX RELAXATION + MILD ORGANIC INTERIOR FAIRING ----
    // Equalizes triangle shapes AND melts away coarse base-mesh cheek/forehead creases!
    {
      const { vNorms, seamEdges } = computeTopologyAndNormals();
      const nbrSumX = new Float64Array(verts.length);
      const nbrSumY = new Float64Array(verts.length);
      const nbrSumZ = new Float64Array(verts.length);
      const nbrCnt = new Float64Array(verts.length);

      const seamNbrX = new Float64Array(verts.length);
      const seamNbrY = new Float64Array(verts.length);
      const seamNbrZ = new Float64Array(verts.length);
      const seamNbrCnt = new Float64Array(verts.length);

      const seenEdge = new Set<string>();
      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        const pairs: [number, number][] = [[t.a, t.b], [t.b, t.c], [t.c, t.a]];
        for (let k = 0; k < 3; k++) {
          const u = pairs[k][0], v = pairs[k][1];
          const ek = edgeKey(u, v);
          if (seenEdge.has(ek)) continue;
          seenEdge.add(ek);
          nbrSumX[u] += verts[v].p[0]; nbrSumY[u] += verts[v].p[1]; nbrSumZ[u] += verts[v].p[2]; nbrCnt[u]++;
          nbrSumX[v] += verts[u].p[0]; nbrSumY[v] += verts[u].p[1]; nbrSumZ[v] += verts[u].p[2]; nbrCnt[v]++;
          if (seamEdges.has(ek)) {
            seamNbrX[u] += verts[v].p[0]; seamNbrY[u] += verts[v].p[1]; seamNbrZ[u] += verts[v].p[2]; seamNbrCnt[u]++;
            seamNbrX[v] += verts[u].p[0]; seamNbrY[v] += verts[u].p[1]; seamNbrZ[v] += verts[u].p[2]; seamNbrCnt[v]++;
          }
        }
      }

      for (let vi = 0; vi < verts.length; vi++) {
        const v = verts[vi];
        if (v.isCorner || v.isSocket) continue;
        const isMidline = Math.abs(v.p[0]) < 0.15;

        if (v.isBoundary) {
          // Keep sculpted ear helix/lobe ridge strictly locked so earlobe & pearl stud never shrink or drift!
          if (v.part === 3) continue;
          // Relax gently ONLY along the 1D boundary/seam tangent (never shrinks silhouette or eye/lip curves!)
          if (seamNbrCnt[vi] === 2) {
            const cx = seamNbrX[vi] * 0.5;
            const cy = seamNbrY[vi] * 0.5;
            const cz = seamNbrZ[vi] * 0.5;
            const dx = cx - v.p[0], dy = cy - v.p[1], dz = cz - v.p[2];
            const n = vNorms[vi];
            const dotN = dx * n[0] + dy * n[1] + dz * n[2];
            const tx = dx - dotN * n[0];
            const ty = dy - dotN * n[1];
            const tz = dz - dotN * n[2];
            const alpha = v.noFairing ? 0.16 : 0.28;
            if (!isMidline) v.p[0] += tx * alpha;
            v.p[1] += ty * alpha;
            v.p[2] += tz * alpha;
          }
          continue;
        }

        if (nbrCnt[vi] < 3) continue;
        const cx = nbrSumX[vi] / nbrCnt[vi];
        const cy = nbrSumY[vi] / nbrCnt[vi];
        const cz = nbrSumZ[vi] / nbrCnt[vi];
        const dx = cx - v.p[0], dy = cy - v.p[1], dz = cz - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];

        const tangWeight = 0.44;
        // Mild surface fairing ONLY on smooth interior cheek/forehead/cranium/neck/torso;
        // ZERO inward normal fairing on curved arms/forearms & pelvis/glutes/thighs/knees/calves/ankles so curves NEVER shrink or pinch!
        const isSlenderLimb = v.part === 7 && (Math.abs(v.p[0]) > 84 || v.p[1] < -280);
        const fairWeight = v.noFairing || isSlenderLimb ? 0.0 : 0.14;
        if (!isMidline) v.p[0] += tx * tangWeight + n[0] * dotN * fairWeight;
        v.p[1] += ty * tangWeight + n[1] * dotN * fairWeight;
        v.p[2] += tz * tangWeight + n[2] * dotN * fairWeight;
      }
    }
  }

  // 2. Emit strictly UNSMOOTHED flat-painted triangles (3 unshared vertices, 1 flat normal, 1 solid portrait RGB!)
  const out: PaintedTriRecord[] = [];
  for (let ti = 0; ti < tris.length; ti++) {
    const t = tris[ti];
    if (t.dead) continue;
    const va = verts[t.a];
    const vb = verts[t.b];
    const vc = verts[t.c];
    const e1x = vb.p[0] - va.p[0], e1y = vb.p[1] - va.p[1], e1z = vb.p[2] - va.p[2];
    const e2x = vc.p[0] - va.p[0], e2y = vc.p[1] - va.p[1], e2z = vc.p[2] - va.p[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-6) continue;
    nx /= nl; ny /= nl; nz /= nl;

    const proto: PaintedTriRecord = {
      a: va.p,
      b: vb.p,
      c: vc.p,
      wa: va.w,
      wb: vb.w,
      wc: vc.w,
      hex: t.hex,
      rgb: t.rgb,
      part: t.part,
      isPearl: t.isPearl,
      isHemCap: t.isHemCap,
    };
    const rgb = sampleSolidTriColorFromPortrait(
      va.p,
      vb.p,
      vc.p,
      nx,
      ny,
      nz,
      va.w,
      vb.w,
      vc.w,
      proto,
      sampler,
      bodyPal
    );
    proto.rgb = rgb;
    out.push(proto);
  }
  return out;
}

/**
 * True Adaptive Isotropic Triangle Remesher.
 * Replaces naive uniform subdivision with Botsch-Kobbelt split/collapse/flip/relax per shell:
 *  - Balanced equilateral triangles (zero needle slivers, zero coarse base creases!)
 *  - Dense ONLY on high-detail anatomy (eyelids, brows, nostrils, lips, bust, joints, hands)
 *  - Economical & clean on broad planes (forehead, cranium, neck, broad back, mid upper-arm)
 *  - 100% unsmoothed flat-shaded output with live 3D expression & body/hand rig weights preserved.
 */
function rebuildCurvedFlatTriangles(
  baseTris: PaintedTriRecord[],
  sampler: SpatialPortraitSampler | null,
  bodyPal?: UpperBodySkinPalette | null
): PaintedTriRecord[] {
  const headShell: PaintedTriRecord[] = [];
  const hairOuterShell: PaintedTriRecord[] = [];
  const passthroughTris: PaintedTriRecord[] = [];

  for (let i = 0; i < baseTris.length; i++) {
    const tr = baseTris[i];
    if (tr.isContour && sampler) continue;
    if (tr.part === 1 || tr.part === 6 || tr.part === 8 || tr.part === 9 || tr.isLash || tr.isPearl || tr.isContour) {
      passthroughTris.push(tr);
    } else if (tr.part === 0 || tr.part === 2 || tr.part === 3 || tr.part === 4 || tr.part === 7) {
      // Weld face, cranium, ears, neck AND full body/arms/legs (`part 7`) into one continuous Botsch-Kobbelt shell!
      headShell.push(tr);
    } else if (tr.part === 5) {
      if (tr.hex === PAL.hairPartDark) {
        passthroughTris.push(tr); // keep dark inner underside lining clean & lightweight
      } else {
        hairOuterShell.push(tr);
      }
    } else {
      passthroughTris.push(tr);
    }
  }

  const out: PaintedTriRecord[] = [];
  const densityScale = 0.96;

  const remeshedHead = remeshContiguousShell(headShell, sampler, densityScale, 4, bodyPal);
  const remeshedHair = remeshContiguousShell(hairOuterShell, sampler, densityScale, 4, bodyPal);

  for (let i = 0; i < remeshedHead.length; i++) out.push(remeshedHead[i]);
  for (let i = 0; i < remeshedHair.length; i++) out.push(remeshedHair[i]);
  for (let i = 0; i < passthroughTris.length; i++) {
    const ptTri = passthroughTris[i];
    if ((ptTri.part === 8 || ptTri.part === 9) && bodyPal) {
      const e1x = ptTri.b[0] - ptTri.a[0], e1y = ptTri.b[1] - ptTri.a[1], e1z = ptTri.b[2] - ptTri.a[2];
      const e2x = ptTri.c[0] - ptTri.a[0], e2y = ptTri.c[1] - ptTri.a[1], e2z = ptTri.c[2] - ptTri.a[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      out.push({
        ...ptTri,
        rgb: shadeUpperBodyTriColor(
          ptTri.a,
          ptTri.b,
          ptTri.c,
          nx,
          ny,
          nz,
          bodyPal,
          ptTri.rgb,
          8,
          ptTri.isNail,
          ptTri.isHemCap
        ),
      });
    } else {
      out.push(ptTri);
    }
  }

  return out;
}

/**
 * Zero-allocation per-frame 3D facial expression deformation!
 * Supports blink, autoBlink, brow raise/furrow, smile, mouthOpen/talking, and headYaw,
 * while strictly recalculating FLAT per-triangle normals so the painted triangles remain unsmoothed.
 */
export function applySpatialFaceExpression(
  rig: SpatialPaintedMeshRigBuffers,
  facePose: FacePoseState,
  autoBlinkAmount = 0,
  talkOpenBoost = 0
): void {
  const smile = clamp(facePose.smile, 0, 1);
  const mouthOpen = clamp(Math.max(facePose.mouthOpen, talkOpenBoost), 0, 1);
  const brow = clamp(facePose.brow, -1, 1);
  const effBlink = clamp(Math.max(facePose.blink, autoBlinkAmount), 0, 1);
  const yawRad = (clamp(facePose.headYaw, -38, 38) * Math.PI) / 180;
  const hasYaw = Math.abs(yawRad) > 0.0001;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const {
    restPos,
    livePos,
    liveNorm,
    wireLive,
    upperLidW,
    lowerLidW,
    browW,
    browInnerW,
    jawW,
    upperLipW,
    lowerLipW,
    mouthCornerW,
    cheekSmileW,
    sideSign,
    jawPivot,
    triCount,
    activeDeformTris,
  } = rig;

  // Jaw opening rotation around anatomical TMJ pivot (+angle rotates front chin/jaw DOWNWARD in -Y!)
  const jawAngle = +(mouthOpen * 0.17 + Math.max(0, smile - 0.55) * 0.03);
  const cosJ = Math.cos(jawAngle);
  const sinJ = Math.sin(jawAngle);
  const jpy = jawPivot[1];
  const jpz = jawPivot[2];

  // Fast path: when headYaw is 0 (and was 0 last frame), ONLY deform triangles with non-zero facial rig weights!
  const needFullPass = hasYaw || !!rig._hadYaw;
  rig._hadYaw = hasYaw;
  const loopLen = needFullPass ? triCount : activeDeformTris.length;

  const hasBody = !!rig.bodyRig;
  const { triPart } = rig;

  for (let idx = 0; idx < loopLen; idx++) {
    const ti = needFullPass ? idx : activeDeformTris[idx];
    const part = triPart[ti];
    // Never touch upper-body/hand triangles (`part >= 7`) inside facial expression pass!
    if (part >= 7) continue;
    const vBase = ti * 3;

    for (let k = 0; k < 3; k++) {
      const vi = vBase + k;
      const p3 = vi * 3;
      let x = restPos[p3];
      let y = restPos[p3 + 1];
      let z = restPos[p3 + 2];

      const sgn = sideSign[vi];

      // 1. Jaw hinge rotation for speaking & open-mouth expressions
      const jw = jawW[vi];
      if (jw > 0.001 && Math.abs(jawAngle) > 0.0001) {
        const dy = y - jpy;
        const dz = z - jpz;
        const ry = dy * cosJ - dz * sinJ + jpy;
        const rz = dy * sinJ + dz * cosJ + jpz;
        y = lerp(y, ry, jw);
        z = lerp(z, rz, jw);
      }

      // 2. Upper & Lower Eyelid Blink Rebuild (curved dome arc OVER the 3D cornea — zero clipping!)
      const ulw = upperLidW[vi];
      if (ulw > 0.001 && effBlink > 0.001) {
        y -= ulw * effBlink * 12.2;
        z += ulw * Math.sin(effBlink * Math.PI) * 3.8 + ulw * effBlink * 3.8;
      }
      const llw = lowerLidW[vi];
      if (llw > 0.001) {
        const lidRise = effBlink * 2.2 + smile * 1.9;
        y += llw * lidRise;
        z += llw * (smile * 0.6 + effBlink * 1.2);
      }

      // 3. Eyebrow Rebuild (raise on surprise, furrow down & inward on focus!)
      const bw = browW[vi];
      if (bw > 0.001 && Math.abs(brow) > 0.001) {
        const biw = browInnerW[vi];
        if (brow >= 0) {
          y += bw * brow * 5.6;
          z += bw * brow * 0.8;
        } else {
          const frown = -brow;
          y -= bw * frown * (2.6 + biw * 2.8);
          x -= sgn * biw * frown * 2.6;
          z += bw * frown * 1.2;
        }
      }

      // 4. Lips, Smile & Articulated Speech
      const uLip = upperLipW[vi];
      if (uLip > 0.001) {
        y += uLip * (mouthOpen * 2.6 + smile * 1.0);
        z += uLip * mouthOpen * 0.8;
      }
      const lLip = lowerLipW[vi];
      if (lLip > 0.001) {
        y -= lLip * mouthOpen * 4.4;
        z -= lLip * mouthOpen * 1.1;
      }
      const mcw = mouthCornerW[vi];
      if (mcw > 0.001) {
        y += mcw * smile * 5.2;
        x += sgn * mcw * (smile * 4.2 - mouthOpen * 2.2);
        z -= mcw * smile * 2.4;
      }
      const csw = cheekSmileW[vi];
      if (csw > 0.001 && smile > 0.001) {
        y += csw * smile * 3.2;
        z += csw * smile * 2.1;
        x += sgn * csw * smile * 1.2;
      }

      // 5. Head Yaw Rotation (smoothly twists down the neck in Step 7 so head stays seamlessly welded to torso!)
      if (hasYaw) {
        if (hasBody && part === 4) {
          const neckTwist = clamp((y + 98) / 36, 0, 1);
          const nyaw = yawRad * neckTwist;
          const cyw = Math.cos(nyaw);
          const syw = Math.sin(nyaw);
          const rx = x * cyw + z * syw;
          const rz = -x * syw + z * cyw;
          x = rx;
          z = rz;
        } else {
          const rx = x * cosY + z * sinY;
          const rz = -x * sinY + z * cosY;
          x = rx;
          z = rz;
        }
      }

      livePos[p3] = x;
      livePos[p3 + 1] = y;
      livePos[p3 + 2] = z;
    }

    // Recompute strictly FLAT per-triangle normal + live wireframe edges (zero smoothing!)
    const b = ti * 9;
    const ax = livePos[b], ay = livePos[b + 1], az = livePos[b + 2];
    const bx = livePos[b + 3], by = livePos[b + 4], bz = livePos[b + 5];
    const cx = livePos[b + 6], cy = livePos[b + 7], cz = livePos[b + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    liveNorm[b] = nx; liveNorm[b + 1] = ny; liveNorm[b + 2] = nz;
    liveNorm[b + 3] = nx; liveNorm[b + 4] = ny; liveNorm[b + 5] = nz;
    liveNorm[b + 6] = nx; liveNorm[b + 7] = ny; liveNorm[b + 8] = nz;

    const wb = ti * 18;
    wireLive[wb] = ax; wireLive[wb + 1] = ay; wireLive[wb + 2] = az;
    wireLive[wb + 3] = bx; wireLive[wb + 4] = by; wireLive[wb + 5] = bz;
    wireLive[wb + 6] = bx; wireLive[wb + 7] = by; wireLive[wb + 8] = bz;
    wireLive[wb + 9] = cx; wireLive[wb + 10] = cy; wireLive[wb + 11] = cz;
    wireLive[wb + 12] = cx; wireLive[wb + 13] = cy; wireLive[wb + 14] = cz;
    wireLive[wb + 15] = ax; wireLive[wb + 16] = ay; wireLive[wb + 17] = az;
  }
}
