import * as THREE from 'three';
import {
  dedupePoly,
  fastSignedDist,
  sampleCatmullRom,
  triangulateContinuousPolygon,
  type Pt2,
} from './mayaOilBrushPainting';
import {
  buildCapturedTrue3DHeadAndFace,
  type ProceduralV2HeadMetrics,
} from './proceduralV2HeadBuilder';
import type {
  ProceduralV2BoneLayout,
  ProceduralV2LayerId,
} from './proceduralV2DatasheetBuilder';
import {
  SORA_P3D_BODY_POLY_MM,
  SORA_P3D_DEPTH_GRIDS,
  SORA_P3D_DOG_STROKES_HAIR_BACK_MM,
  SORA_P3D_DOG_STROKES_HAIR_FRONT_MM,
  SORA_P3D_DOG_STROKES_OUTFIT_MM,
  SORA_P3D_HAIR_BACK_POLY_MM,
  SORA_P3D_HEAD_SIDE_HAIR_Z_MM,
  SORA_P3D_METRICS_MM,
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
import type { UnifiedRigState, UnifiedStyleMode } from '../components/unifiedEngineTypes';

export type SoraPintura3DLayerId =
  | 'headFace'
  | 'bodySkin'
  | 'topOutfit'
  | 'skirtOutfit'
  | 'hair';

export type SoraPintura3DColorMode =
  | UnifiedStyleMode
  | 'dog'
  | 'depth';

export interface SoraPintura3DLayerEntry {
  id: SoraPintura3DLayerId;
  mesh: THREE.SkinnedMesh;
  material: THREE.MeshStandardMaterial;
  colorSets: Record<'pintado' | 'argila' | 'zonas' | 'dog' | 'depth', Float32Array>;
  vertexCount: number;
  triangleCount: number;
}

export interface SoraPintura3DInkLines {
  lineSegments: THREE.LineSegments;
  material: THREE.LineBasicMaterial;
  restPositions: Float32Array;
  livePositions: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  segmentCount: number;
}

export interface SoraPintura3DCharacter {
  rootGroup: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  boneIndexByName: Record<string, number>;
  restTransforms: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion }>;
  layers: Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  inkLines: SoraPintura3DInkLines;
  stats: {
    boneCount: number;
    totalVertices: number;
    totalTriangles: number;
    inkSegments: number;
  };
  dispose: () => void;
}

type RgbLin = [number, number, number];

const WORLD_SCALE = 0.001; // 1 mm = 0.001 m
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

const _tmpColor = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _mTmp = new THREE.Matrix4();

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

/** Smooth C2 dome profile (0 at boundary -> 1 at interior ridge, non-pillow modulation) */
function smoothDomeProfile(edgeDist01: number): number {
  const u = clamp01(edgeDist01);
  return Math.sqrt(Math.max(0, u * (2.0 - u)));
}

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

let _cachedGrids: {
  sprays: Record<keyof typeof SORA_P3D_SPRAY_GRIDS, DecodedSprayGrid>;
  depths: Record<keyof typeof SORA_P3D_DEPTH_GRIDS, DecodedByteGrid>;
} | null = null;

function getDecodedGrids() {
  if (_cachedGrids) return _cachedGrids;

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

  _cachedGrids = {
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
  return _cachedGrids;
}

function sampleSprayLin(
  g: DecodedSprayGrid,
  xMm: number,
  yMm: number,
  fallback: RgbLin,
  rejectPaperBg = true,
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
    if (rejectPaperBg && r > 0.87 && gr > 0.86 && b > 0.83) {
      return fallback;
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
 * Adaptive boundary decimator/resampler: keeps tight detail on fingers, toes & feathery hair tips,
 * while using clean wide segments on smooth limbs and torso (Rule A.1).
 */
function resampleAdaptiveBoundary(
  rawPts: ReadonlyArray<readonly [number, number]>,
  isDetailZone: (x: number, y: number) => boolean,
  smoothStepMm: number,
  detailStepMm: number,
  smoothPasses = 2,
): Pt2[] {
  let pts: Pt2[] = rawPts.map((p) => [p[0], p[1]]);
  if (pts.length < 6) return pts;

  // Gentle tangential smoothing outside detail zones to remove pixel stair-stepping
  for (let pass = 0; pass < smoothPasses; pass++) {
    const n = pts.length;
    const next: Pt2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const detail = isDetailZone(p1[0], p1[1]);
      const wc = detail ? 0.78 : 0.50;
      const wn = (1 - wc) * 0.5;
      next[i] = [
        p0[0] * wn + p1[0] * wc + p2[0] * wn,
        p0[1] * wn + p1[1] * wc + p2[1] * wn,
      ];
    }
    pts = next;
  }

  const out: Pt2[] = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const seg = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    acc += seg;
    const detail = isDetailZone(cur[0], cur[1]);
    const minStep = detail ? detailStepMm : smoothStepMm;
    if (acc >= minStep) {
      out.push(cur);
      acc = 0;
    }
  }
  return dedupePoly(out, 1.2);
}

function polygonSignedArea(poly: Pt2[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function computeWeldedNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const vCount = positions.length / 3;
  const normals = new Float32Array(vCount * 3);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i];
    const ib = indices[i + 1];
    const ic = indices[i + 2];
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    normals[ia * 3] += nx; normals[ia * 3 + 1] += ny; normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx; normals[ib * 3 + 1] += ny; normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx; normals[ic * 3 + 1] += ny; normals[ic * 3 + 2] += nz;
  }

  const posSums = new Map<string, [number, number, number]>();
  const keys = new Array<string>(vCount);
  for (let v = 0; v < vCount; v++) {
    const k = `${Math.round(positions[v * 3] * 5)}_${Math.round(positions[v * 3 + 1] * 5)}_${Math.round(positions[v * 3 + 2] * 5)}`;
    keys[v] = k;
    const cur = posSums.get(k);
    if (cur) {
      cur[0] += normals[v * 3];
      cur[1] += normals[v * 3 + 1];
      cur[2] += normals[v * 3 + 2];
    } else {
      posSums.set(k, [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]);
    }
  }

  for (let v = 0; v < vCount; v++) {
    const s = posSums.get(keys[v])!;
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    normals[v * 3] = s[0] / len;
    normals[v * 3 + 1] = s[1] / len;
    normals[v * 3 + 2] = s[2] / len;
  }
  return normals;
}

/**
 * Samples Sora's real orthographic 90° Side Z profile (Panel B2) normalized onto her
 * anatomical spinal axis so the neck collar welds 1:1 with the 3D head while preserving
 * exact bust, waist, lumbar lordosis, glutes, knees, calves, ankles, and forward feet.
 */
function evalSoraSideZAnatomy(yMm: number): {
  zCenter: number;
  halfFront: number;
  halfBack: number;
} {
  const bands = SORA_P3D_SIDE_Z_BANDS_MM;
  const n = bands.length;
  const yClamped = clamp(yMm, bands[0][0], bands[n - 1][0]);
  let idx = 0;
  while (idx < n - 2 && bands[idx + 1][0] < yClamped) idx++;
  const b0 = bands[idx];
  const b1 = bands[idx + 1];
  const t = clamp01((yClamped - b0[0]) / Math.max(1e-4, b1[0] - b0[0]));
  const rawFront = lerp(b0[1], b1[1], t);
  const rawBack = lerp(b0[2], b1[2], t);
  const rawDepth = clamp(rawFront - rawBack, 48, 224);

  // Clean anatomical S-curve spinal center (removes side-view hanging arm overlap at Y=820..1290)
  const neckBlend = smoothstep(1310, 1392, yMm);
  const bustCurve = Math.exp(-Math.pow((yMm - 1242) / 72, 2));
  const waistCurve = Math.exp(-Math.pow((yMm - 1085) / 78, 2));
  const gluteCurve = Math.exp(-Math.pow((yMm - 895) / 82, 2));
  const kneeCurve = Math.exp(-Math.pow((yMm - 495) / 88, 2));
  const calfCurve = Math.exp(-Math.pow((yMm - 335) / 84, 2));

  const zCenter = lerp(
    4.0 + waistCurve * 10.0 + bustCurve * 8.0 - gluteCurve * 8.0 + kneeCurve * 6.0 - calfCurve * 5.0,
    4.0,
    neckBlend,
  );

  // Calibrated half-depths preserving Panel B2's true thickness proportions
  let halfFront = clamp(rawDepth * 0.44, 26, 86);
  let halfBack = clamp(rawDepth * 0.44, 26, 86);

  // Feminine bust projection (+Z), lumbar arch, glute projection (-Z), calf curve (-Z)
  halfFront = halfFront * (1 - 0.14 * waistCurve) + bustCurve * 16.0;
  halfBack = halfBack * (1 - 0.22 * waistCurve) + gluteCurve * 22.0 + calfCurve * 10.0;

  // Smooth weld into head neck collar (Y = 1392 mm -> radius ~36 mm)
  halfFront = lerp(halfFront, 35.0, neckBlend);
  halfBack = lerp(halfBack, 36.0, neckBlend);

  return { zCenter, halfFront, halfBack };
}

/**
 * Evaluates Sora's 360° anatomical skin front & back Z surfaces at any (xMm, yMm, edgeDistMm)
 * so both `bodySkin` and conformal garments (`topOutfit`, `skirtOutfit`) share exact curvature!
 */
function evalSoraBodySurfaceZ(
  xMm: number,
  yMm: number,
  edgeDistMm: number,
  depthRelief01: number,
): { zFront: number; zBack: number; aoFront: number; aoBack: number } {
  const ax = Math.abs(xMm);
  const side = evalSoraSideZAnatomy(yMm);

  // Detect arm & hand region (A-pose arms extend outward from |X| > 122 mm)
  const armMask =
    yMm > 760 && yMm < 1388
      ? smoothstep(116, 152, ax - Math.max(0, (1040 - yMm) * 0.12))
      : 0;

  // Detect leg & bare foot region (Y < 865 mm)
  const legMask = 1 - smoothstep(835, 895, yMm);

  // Characteristic chord radius for dome cross-section
  const refRadius =
    armMask > 0.5
      ? ax > 318
        ? 11.5 // fingers & palm
        : lerp(36.0, 24.0, smoothstep(145, 315, ax))
      : legMask > 0.5
        ? lerp(58.0, 32.0, smoothstep(780, 110, yMm))
        : lerp(96.0, 38.0, smoothstep(1260, 1392, yMm));

  const dome = smoothDomeProfile(edgeDistMm / Math.max(4.5, refRadius));

  if (armMask > 0.5) {
    // 3D rounded arm, forearm, palm & 10 spread fingers
    const isHand = smoothstep(302, 340, ax);
    const isFinger = smoothstep(348, 378, ax);
    const armHalfZ = lerp(33.0, 13.5, isHand) * lerp(1.0, 0.58, isFinger);
    const armZCenter = lerp(6.0, 12.0, isHand);
    const relief = (depthRelief01 - 0.45) * (isHand > 0.5 ? 2.2 : 3.5) * dome;
    return {
      zFront: armZCenter + dome * armHalfZ + relief,
      zBack: armZCenter - dome * armHalfZ * 0.94 - relief * 0.5,
      aoFront: clamp(0.88 + dome * 0.12, 0.76, 1.0),
      aoBack: clamp(0.84 + dome * 0.14, 0.74, 1.0),
    };
  }

  // Forward-projecting 3D bare feet & 5 sculpted toes (Y = 0..95 mm, matching Panel B2 toes +Z!)
  if (yMm < 98) {
    const footT = smoothstep(96, 14, yMm);
    const soleFlat = smoothstep(18, 2, yMm);
    // Panel B2 shows bare foot projecting forward to Z = +112 mm at Y = 12..34 mm, heel at Z = -44 mm
    const footCenterX = xMm < 0 ? -62 : 62;
    const relFootX = Math.abs(xMm - footCenterX);
    const archDome = smoothDomeProfile(edgeDistMm / 26.0);
    // Big toe (inner, closer to X=0) projects slightly further forward than pinky toe
    const bigToeBias = clamp01(1 - (ax - 24) / 84);
    // 5 subtle dorsal toe ridges near Y = 6..34 mm
    const toeWave =
      Math.cos(((ax - 28) / 15.5) * Math.PI * 2) *
      2.1 *
      smoothstep(42, 16, yMm) *
      (1 - soleFlat * 0.5);

    const ankleFront = side.zCenter + dome * 31.0;
    const ankleBack = side.zCenter - dome * 36.0;
    const dorsumFront =
      18.0 +
      footT * (68.0 + bigToeBias * 18.0) * Math.max(0.35, archDome) +
      toeWave;
    const heelBack = -12.0 - archDome * (32.0 - soleFlat * 8.0) + relFootX * 0.08;

    return {
      zFront: lerp(ankleFront, dorsumFront, footT),
      zBack: lerp(ankleBack, heelBack, footT),
      aoFront: clamp(0.84 + archDome * 0.16 - soleFlat * 0.08, 0.72, 1.0),
      aoBack: clamp(0.80 + archDome * 0.15 - soleFlat * 0.10, 0.70, 1.0),
    };
  }

  // Torso, midriff, pelvis & legs
  // Natural twin bust fullness at Y = 1235 mm, X = ±48 mm (visible under royal-blue cropped tank top)
  const bustMound =
    (Math.exp(-(Math.pow((xMm - 47) / 44, 2) + Math.pow((yMm - 1236) / 56, 2))) +
      Math.exp(-(Math.pow((xMm + 47) / 44, 2) + Math.pow((yMm - 1236) / 56, 2)))) *
    13.5;
  const sternumDip =
    Math.exp(-(Math.pow(xMm / 18, 2) + Math.pow((yMm - 1236) / 52, 2))) * 5.2;
  // Navel dimple on exposed midriff (Panel B3 navel at Y ≈ 1068 mm)
  const navelDip =
    Math.exp(-(Math.pow(xMm / 8.5, 2) + Math.pow((yMm - 1068) / 11, 2))) * 3.8;
  // Twin glutes + intergluteal cleft on -Z (Y ≈ 895 mm)
  const gluteMound =
    (Math.exp(-(Math.pow((xMm - 50) / 46, 2) + Math.pow((yMm - 895) / 62, 2))) +
      Math.exp(-(Math.pow((xMm + 50) / 46, 2) + Math.pow((yMm - 895) / 62, 2)))) *
    11.0;
  const spineGrooveBack =
    Math.exp(-(Math.pow(xMm / 16, 2) + Math.pow((yMm - 1160) / 145, 2))) * 4.5;

  const frontHalf = lerp(side.halfFront, Math.min(side.halfFront, 48.0), legMask * 0.35);
  const backHalf = lerp(side.halfBack, Math.min(side.halfBack, 48.0), legMask * 0.35);
  const depthMod = (depthRelief01 - 0.45) * 4.8 * dome;

  const zFront =
    side.zCenter +
    dome * frontHalf +
    (bustMound - sternumDip - navelDip) * dome +
    depthMod;
  const zBack =
    side.zCenter -
    dome * backHalf -
    (gluteMound - spineGrooveBack) * dome -
    depthMod * 0.35;

  // Soft anatomical AO in inner thighs, under-bust, and navel
  const innerThighAO =
    legMask * Math.exp(-Math.pow(ax / 24, 2)) * smoothstep(520, 855, yMm) * 0.16;
  const underBustAO =
    Math.exp(-Math.pow((yMm - 1184) / 22, 2)) * smoothstep(95, 20, ax) * 0.10;

  return {
    zFront,
    zBack,
    aoFront: clamp(0.86 + dome * 0.14 - innerThighAO - underBustAO, 0.68, 1.0),
    aoBack: clamp(0.84 + dome * 0.16 - innerThighAO, 0.68, 1.0),
  };
}

interface BuiltWatertightShell {
  geometry: THREE.BufferGeometry;
  dogColors: Float32Array;
  depthColors: Float32Array;
  zoneColors: Float32Array;
}

/**
 * Builds a 100% watertight 360° curved-flow mesh (0 open edges) by triangulating a
 * captured silhouette polygon with Delaunay + interior Steiner nodes and welding front & back
 * along the shared silhouette rim!
 */
function buildWatertightCurvedShell(opts: {
  outline: Pt2[];
  interiorSpacingMm: number;
  zoneColorLin: RgbLin;
  evalVertex: (
    xMm: number,
    yMm: number,
    edgeDistMm: number,
    isFront: boolean,
  ) => {
    zMm: number;
    paintedLin: RgbLin;
    dog01: number;
    ao: number;
  };
  assignRigAttribs?: (
    xMm: number,
    yMm: number,
    zMm: number,
    bodyRigOut: [number, number, number, number],
    fingerRigOut: [number, number, number, number],
  ) => void;
}): BuiltWatertightShell {
  const poly = opts.outline.map((p) => [p[0], p[1]] as Pt2);
  if (polygonSignedArea(poly) < 0) poly.reverse();

  const triRes = triangulateContinuousPolygon(
    poly,
    (mx, my) =>
      (Math.abs(mx) > 312 && my > 775 && my < 975) || my < 102
        ? Math.min(opts.interiorSpacingMm, 6.4)
        : opts.interiorSpacingMm,
    4,
  );
  const pts2D = triRes.verts;
  const tris2D = triRes.indices;
  const isBound = triRes.isBoundaryVert;
  const n2D = pts2D.length;

  // All boundary vertices (including adaptive boundary subdivisions) are shared between front (+Z) and back (-Z) -> 0 open edges!
  const backIdxMap = new Int32Array(n2D);
  let totalVerts = n2D;
  for (let i = 0; i < n2D; i++) {
    if (isBound[i]) {
      backIdxMap[i] = i;
    } else {
      backIdxMap[i] = totalVerts++;
    }
  }

  const positions = new Float32Array(totalVerts * 3);
  const paintedColors = new Float32Array(totalVerts * 3);
  const dogColors = new Float32Array(totalVerts * 3);
  const depthColors = new Float32Array(totalVerts * 3);
  const zoneColors = new Float32Array(totalVerts * 3);
  const aBodyRig = new Float32Array(totalVerts * 4);
  const aFingerRig = new Float32Array(totalVerts * 4);
  const aFaceMouthRig = new Float32Array(totalVerts * 4);
  const aFaceEyeRig = new Float32Array(totalVerts * 4);

  const edgeDists = new Float32Array(n2D);
  for (let i = 0; i < n2D; i++) {
    edgeDists[i] = isBound[i]
      ? 0
      : Math.max(0, fastSignedDist(pts2D[i][0], pts2D[i][1], triRes.idx));
  }

  const bodyTmp: [number, number, number, number] = [0, 0, 0, 0];
  const fingerTmp: [number, number, number, number] = [0, 0, 0, 0];

  const writeVert = (vIdx: number, xMm: number, yMm: number, edgeDist: number, isFront: boolean) => {
    const ev = opts.evalVertex(xMm, yMm, edgeDist, isFront);
    const v3 = vIdx * 3;
    const v4 = vIdx * 4;
    positions[v3] = xMm;
    positions[v3 + 1] = yMm;
    positions[v3 + 2] = ev.zMm;

    paintedColors[v3] = ev.paintedLin[0];
    paintedColors[v3 + 1] = ev.paintedLin[1];
    paintedColors[v3 + 2] = ev.paintedLin[2];

    const paperShade = clamp(0.94 * (1 - ev.dog01 * 0.84) * ev.ao, 0.04, 0.96);
    dogColors[v3] = paperShade;
    dogColors[v3 + 1] = paperShade * 0.98;
    dogColors[v3 + 2] = paperShade * 0.96;

    const depthT = clamp01((ev.zMm + 110) / 225);
    const inf = sampleInfernoLinear(depthT);
    depthColors[v3] = inf[0];
    depthColors[v3 + 1] = inf[1];
    depthColors[v3 + 2] = inf[2];

    zoneColors[v3] = opts.zoneColorLin[0] * ev.ao;
    zoneColors[v3 + 1] = opts.zoneColorLin[1] * ev.ao;
    zoneColors[v3 + 2] = opts.zoneColorLin[2] * ev.ao;

    bodyTmp[0] = 0; bodyTmp[1] = 0; bodyTmp[2] = 0; bodyTmp[3] = 0;
    fingerTmp[0] = 0; fingerTmp[1] = 0; fingerTmp[2] = 0; fingerTmp[3] = 0;
    if (opts.assignRigAttribs) {
      opts.assignRigAttribs(xMm, yMm, ev.zMm, bodyTmp, fingerTmp);
    }
    aBodyRig[v4] = bodyTmp[0];
    aBodyRig[v4 + 1] = bodyTmp[1];
    aBodyRig[v4 + 2] = bodyTmp[2];
    aBodyRig[v4 + 3] = bodyTmp[3];

    aFingerRig[v4] = fingerTmp[0];
    aFingerRig[v4 + 1] = fingerTmp[1];
    aFingerRig[v4 + 2] = fingerTmp[2];
    aFingerRig[v4 + 3] = fingerTmp[3];

    aFaceEyeRig[v4 + 3] = ev.ao;
  };

  for (let i = 0; i < n2D; i++) {
    const [x, y] = pts2D[i];
    const d = edgeDists[i];
    if (isBound[i]) {
      // Rim vertex sits cleanly on shared medial seam between front and back
      const fEv = opts.evalVertex(x, y, 0, true);
      const bEv = opts.evalVertex(x, y, 0, false);
      const v3 = i * 3;
      const v4 = i * 4;
      const zMid = (fEv.zMm + bEv.zMm) * 0.5;
      const colMid = mixRgb(fEv.paintedLin, bEv.paintedLin, 0.35);
      const aoMid = (fEv.ao + bEv.ao) * 0.5;
      positions[v3] = x;
      positions[v3 + 1] = y;
      positions[v3 + 2] = zMid;
      paintedColors[v3] = colMid[0];
      paintedColors[v3 + 1] = colMid[1];
      paintedColors[v3 + 2] = colMid[2];

      const paperShade = clamp(0.88 * (1 - fEv.dog01 * 0.85) * aoMid, 0.04, 0.94);
      dogColors[v3] = paperShade;
      dogColors[v3 + 1] = paperShade * 0.98;
      dogColors[v3 + 2] = paperShade * 0.96;

      const inf = sampleInfernoLinear(clamp01((zMid + 110) / 225));
      depthColors[v3] = inf[0];
      depthColors[v3 + 1] = inf[1];
      depthColors[v3 + 2] = inf[2];

      zoneColors[v3] = opts.zoneColorLin[0] * aoMid;
      zoneColors[v3 + 1] = opts.zoneColorLin[1] * aoMid;
      zoneColors[v3 + 2] = opts.zoneColorLin[2] * aoMid;

      bodyTmp[0] = 0; bodyTmp[1] = 0; bodyTmp[2] = 0; bodyTmp[3] = 0;
      fingerTmp[0] = 0; fingerTmp[1] = 0; fingerTmp[2] = 0; fingerTmp[3] = 0;
      if (opts.assignRigAttribs) {
        opts.assignRigAttribs(x, y, zMid, bodyTmp, fingerTmp);
      }
      aBodyRig[v4] = bodyTmp[0];
      aBodyRig[v4 + 1] = bodyTmp[1];
      aBodyRig[v4 + 2] = bodyTmp[2];
      aBodyRig[v4 + 3] = bodyTmp[3];
      aFingerRig[v4] = fingerTmp[0];
      aFingerRig[v4 + 1] = fingerTmp[1];
      aFingerRig[v4 + 2] = fingerTmp[2];
      aFingerRig[v4 + 3] = fingerTmp[3];
      aFaceEyeRig[v4 + 3] = aoMid;
    } else {
      writeVert(i, x, y, d, true);
      writeVert(backIdxMap[i], x, y, d, false);
    }
  }

  const triCount = tris2D.length / 3;
  const indices = new Uint32Array(triCount * 6);
  let ptr = 0;
  for (let t = 0; t < tris2D.length; t += 3) {
    const a = tris2D[t];
    const b = tris2D[t + 1];
    const c = tris2D[t + 2];
    // Front (+Z) CCW
    indices[ptr++] = a;
    indices[ptr++] = b;
    indices[ptr++] = c;
    // Back (-Z) reversed winding -> outward normal along -Z!
    indices[ptr++] = backIdxMap[a];
    indices[ptr++] = backIdxMap[c];
    indices[ptr++] = backIdxMap[b];
  }

  const normals = computeWeldedNormals(positions, indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(paintedColors, 3));
  geometry.setAttribute('aBodyRig', new THREE.BufferAttribute(aBodyRig, 4));
  geometry.setAttribute('aFingerRig', new THREE.BufferAttribute(aFingerRig, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.BufferAttribute(aFaceMouthRig, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.BufferAttribute(aFaceEyeRig, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return { geometry, dogColors, depthColors, zoneColors };
}

function mergeShells(shells: BuiltWatertightShell[]): BuiltWatertightShell {
  let totalV = 0;
  let totalI = 0;
  for (const s of shells) {
    const p = s.geometry.getAttribute('position') as THREE.BufferAttribute;
    const idx = s.geometry.getIndex()!;
    totalV += p.count;
    totalI += idx.count;
  }

  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const colors = new Float32Array(totalV * 3);
  const dogColors = new Float32Array(totalV * 3);
  const depthColors = new Float32Array(totalV * 3);
  const zoneColors = new Float32Array(totalV * 3);
  const aBodyRig = new Float32Array(totalV * 4);
  const aFingerRig = new Float32Array(totalV * 4);
  const aFaceMouthRig = new Float32Array(totalV * 4);
  const aFaceEyeRig = new Float32Array(totalV * 4);
  const indices = new Uint32Array(totalI);

  let vOff = 0;
  let iOff = 0;
  for (const s of shells) {
    const g = s.geometry;
    const vCnt = (g.getAttribute('position') as THREE.BufferAttribute).count;
    positions.set((g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array, vOff * 3);
    normals.set((g.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array, vOff * 3);
    colors.set((g.getAttribute('color') as THREE.BufferAttribute).array as Float32Array, vOff * 3);
    dogColors.set(s.dogColors, vOff * 3);
    depthColors.set(s.depthColors, vOff * 3);
    zoneColors.set(s.zoneColors, vOff * 3);
    aBodyRig.set((g.getAttribute('aBodyRig') as THREE.BufferAttribute).array as Float32Array, vOff * 4);
    aFingerRig.set((g.getAttribute('aFingerRig') as THREE.BufferAttribute).array as Float32Array, vOff * 4);
    aFaceMouthRig.set((g.getAttribute('aFaceMouthRig') as THREE.BufferAttribute).array as Float32Array, vOff * 4);
    aFaceEyeRig.set((g.getAttribute('aFaceEyeRig') as THREE.BufferAttribute).array as Float32Array, vOff * 4);

    const srcIdx = g.getIndex()!.array;
    for (let k = 0; k < srcIdx.length; k++) {
      indices[iOff + k] = srcIdx[k] + vOff;
    }
    vOff += vCnt;
    iOff += srcIdx.length;
    g.dispose();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aBodyRig', new THREE.BufferAttribute(aBodyRig, 4));
  geometry.setAttribute('aFingerRig', new THREE.BufferAttribute(aFingerRig, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.BufferAttribute(aFaceMouthRig, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.BufferAttribute(aFaceEyeRig, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return { geometry, dogColors, depthColors, zoneColors };
}

/**
 * Classifies body/garment vertices into Sora's 80-bone rig influence channels
 * (arms + 10 spread fingers, thighs/shins/ankles/bare toes, and central spine).
 */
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

    // 1. Arms & 10 spread fingers
    const armStart = 114 + Math.max(0, (1080 - yMm) * 0.10);
    if (yMm > 765 && yMm < 1390 && ax > armStart) {
      const armW = smoothstep(armStart, armStart + 36, ax);
      bodyOut[0] = sgn;
      bodyOut[1] = armW;

      // Classify closest finger ray when past palm/knuckles (ax > 322 mm, yMm < 955 mm)
      if (ax > 322 && yMm < 955) {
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

    // 2. Legs, knees, shins & bare feet
    if (yMm < 915) {
      const upperLegW = smoothstep(915, 845, yMm);
      const lowerLegW = upperLegW * smoothstep(535, 455, yMm);
      bodyOut[2] = sgn;
      bodyOut[3] = upperLegW;
      fingerOut[0] = lowerLegW;
    }
  };
}

// ============================================================================
// 1. UNIVERSAL 80-BONE SKELETON & SKINNING (SHARED ARCHITECTURE FROM DOCS/00)
// ============================================================================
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
          const u = smoothstep(114, 152, ax);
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
        const toeT = smoothstep(55, 22, yMm) * smoothstep(28, 72, zMm);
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

function createSoraPinturaMaterial(layerId: SoraPintura3DLayerId): THREE.MeshStandardMaterial {
  const isHair = layerId === 'hair';
  const isFace = layerId === 'headFace';
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isHair ? 0.52 : isFace ? 0.72 : 0.78,
    metalness: 0.02,
    envMapIntensity: isHair ? 0.50 : 0.34,
    side: THREE.FrontSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aVertexAO;
        varying float vVertexAO;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.62, 1.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vVertexAO;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.72);
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `sora_pintura3d_${layerId}`;
  return mat;
}

// ============================================================================
// 2. 3D SURFACE-PROJECTED & 80-BONE SKINNED DoG INK LINES
// ============================================================================
function buildSkinnedDoGInkSystem(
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
          if (d2 > 14.5) continue;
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
      x: (wx * 0.72 + best.x * 0.28) * WORLD_SCALE,
      y: (wy * 0.72 + best.y * 0.28) * WORLD_SCALE,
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
    1.6,
    hexLin('#1a2338'),
  );
  emitChains(
    SORA_P3D_DOG_STROKES_HAIR_FRONT_MM,
    hairFrontMap,
    true,
    1.5,
    hexLin('#211a38'),
  );
  emitChains(
    SORA_P3D_DOG_STROKES_HAIR_BACK_MM,
    hairBackMap,
    false,
    1.5,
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
    opacity: 0.48,
    depthWrite: false,
  });

  const lineSegments = new THREE.LineSegments(geom, material);
  lineSegments.name = 'SoraPintura3D_DoGInk3D';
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
// 3. MAIN SORA PINTURA 3D BUILDER (6-VIEW + DoG + DEPTH + LANDMARKER + 80 BONES)
// ============================================================================
export function buildSoraPintura3DCharacter(): SoraPintura3DCharacter {
  const { sprays, depths } = getDecodedGrids();
  const boneLayout = buildSoraPintura3DBoneLayout();
  const assignRig = makeBodyRigAssigner(boneLayout);

  const skinBaseLin = hexLin(SORA_P3D_PALETTE.skinBase);
  const skinShadeLin = hexLin(SORA_P3D_PALETTE.skinShade);
  const skinLitLin = hexLin(SORA_P3D_PALETTE.skinLit);
  const topBaseLin = hexLin(SORA_P3D_PALETTE.tankTopBase);
  const topShadowLin = hexLin(SORA_P3D_PALETTE.tankTopShadow);
  const shortsBaseLin = hexLin(SORA_P3D_PALETTE.shortsBase);
  const shortsShadowLin = hexLin(SORA_P3D_PALETTE.shortsShadow);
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
    headRxMm: 79.0,
    eyeRadXMm: 19.6,
    eyeRadYMm: 14.4,
    mouthHalfWMm: 16.8,
    headCenterZMm: 4.0,
    headHalfFrontZMm: 76.0,
    headHalfBackZMm: 78.0,
    neckZCenterMm: 4.0,
  };

  const headBuilt = buildCapturedTrue3DHeadAndFace(headMetrics, {
    skin: SORA_P3D_PALETTE.skinBase,
    blush: SORA_P3D_PALETTE.skinBlush,
    lip: SORA_P3D_PALETTE.lip,
    iris: SORA_P3D_PALETTE.irisAmberMid,
    hair: SORA_P3D_PALETTE.hairShadow,
  });

  // ── LAYER 2: 360° Body Skin (A-Pose, 10 Spread Fingers, Midriff & 3D Bare Feet) ──
  const bodyOutline = resampleAdaptiveBoundary(
    SORA_P3D_BODY_POLY_MM,
    (x, y) => (Math.abs(x) > 304 && y < 982) || y < 94 || y > 1378,
    15.5,
    4.6,
    2,
  );
  const bodyZoneLin = hexLin('#f59e0b');
  const bodyShell = buildWatertightCurvedShell({
    outline: bodyOutline,
    interiorSpacingMm: 13.5,
    zoneColorLin: bodyZoneLin,
    assignRigAttribs: assignRig,
    evalVertex: (xMm, yMm, edgeDistMm, isFront) => {
      const depth01 = sampleByte01(depths.bodyDressedDepth, xMm, yMm);
      const dog01 = sampleByte01(depths.bodyDressedDog, xMm, yMm);
      const surf = evalSoraBodySurfaceZ(xMm, yMm, edgeDistMm, depth01);

      if (isFront) {
        const sampled = sampleSprayLin(sprays.bodySkinFront, xMm, yMm, skinBaseLin);
        // Blend sampled sheet tone with clean anatomical skin shade for streak-free velvet finish
        const rimT = 1 - smoothDomeProfile(edgeDistMm / 34);
        const paintedLin = mixRgb(
          mixRgb(sampled, skinBaseLin, 0.25),
          skinShadeLin,
          rimT * 0.28,
        );
        return {
          zMm: surf.zFront,
          paintedLin,
          dog01,
          ao: surf.aoFront,
        };
      } else {
        const rimT = 1 - smoothDomeProfile(edgeDistMm / 36);
        const spineShade = Math.exp(-Math.pow(xMm / 20, 2)) * 0.16;
        const backSkin = mixRgb(skinBaseLin, skinShadeLin, clamp01(0.18 + rimT * 0.30 + spineShade));
        return {
          zMm: surf.zBack,
          paintedLin: mixRgb(backSkin, skinLitLin, 0.06),
          dog01: dog01 * 0.35,
          ao: surf.aoBack,
        };
      }
    },
  });

  // ── LAYER 3: Conformal 360° Royal-Blue Cropped Tank Top (`topOutfit`) ──
  const topOutline = resampleAdaptiveBoundary(
    SORA_P3D_TANK_TOP_POLY_MM,
    (_x, y) => y > 1320 || y < 1128,
    11.0,
    5.5,
    1,
  );
  const topShell = buildWatertightCurvedShell({
    outline: topOutline,
    interiorSpacingMm: 10.5,
    zoneColorLin: hexLin('#2563eb'),
    assignRigAttribs: assignRig,
    evalVertex: (xMm, yMm, edgeDistMm, isFront) => {
      // Evaluate underlying torso skin Z so garment wraps conformally (+3.2 mm clearance!)
      const bodyEdgeApprox = Math.max(4, edgeDistMm + 6.5);
      const depth01 = sampleByte01(depths.bodyDressedDepth, xMm, yMm);
      const dog01 = sampleByte01(depths.bodyDressedDog, xMm, yMm);
      const bodySurf = evalSoraBodySurfaceZ(xMm, yMm, bodyEdgeApprox, depth01);
      const seamTaper = smoothDomeProfile(edgeDistMm / 8.5);
      const hemRib = yMm < 1126 ? 1.1 : 0.0;
      const foldRelief = (depth01 - 0.5) * 3.4 * seamTaper;

      if (isFront) {
        const sampled = sampleSprayLin(sprays.tankTopFront, xMm, yMm, topBaseLin);
        const underBustFold =
          Math.exp(-Math.pow((yMm - 1192) / 22, 2)) * smoothstep(92, 18, Math.abs(xMm));
        const paintedLin = mixRgb(sampled, topShadowLin, underBustFold * 0.22);
        return {
          zMm: bodySurf.zFront + 1.4 + seamTaper * (2.6 + hemRib) + foldRelief,
          paintedLin,
          dog01,
          ao: clamp(bodySurf.aoFront * (1 - underBustFold * 0.08), 0.72, 1.0),
        };
      } else {
        // Scoop-back royal blue tank top with clean cel-shaded shoulder blade folds
        const rimT = 1 - smoothDomeProfile(edgeDistMm / 28);
        const backFold =
          Math.exp(-Math.pow(xMm / 24, 2)) * smoothstep(1130, 1310, yMm) * 0.28;
        const backCol = mixRgb(topBaseLin, topShadowLin, clamp01(0.16 + rimT * 0.34 + backFold));
        return {
          zMm: bodySurf.zBack - 1.4 - seamTaper * (2.6 + hemRib) - foldRelief * 0.4,
          paintedLin: backCol,
          dog01: dog01 * 0.4,
          ao: bodySurf.aoBack,
        };
      }
    },
  });

  // ── LAYER 4: Conformal 360° Dark Navy Denim Shorts (`skirtOutfit`) ──
  const shortsOutline = resampleAdaptiveBoundary(
    SORA_P3D_SHORTS_POLY_MM,
    (x, y) => y < 848 || y > 1014 || Math.abs(x) < 36,
    11.5,
    5.5,
    1,
  );
  const shortsShell = buildWatertightCurvedShell({
    outline: shortsOutline,
    interiorSpacingMm: 10.5,
    zoneColorLin: hexLin('#0ea5e9'),
    assignRigAttribs: assignRig,
    evalVertex: (xMm, yMm, edgeDistMm, isFront) => {
      const bodyEdgeApprox = Math.max(5, edgeDistMm + 7.5);
      const depth01 = sampleByte01(depths.bodyDressedDepth, xMm, yMm);
      const dog01 = sampleByte01(depths.bodyDressedDog, xMm, yMm);
      const bodySurf = evalSoraBodySurfaceZ(xMm, yMm, bodyEdgeApprox, depth01);
      const seamTaper = smoothDomeProfile(edgeDistMm / 9.0);
      // Folded denim cuff hem (Y < 846 mm) & waistband (Y > 1008 mm)
      const isCuff = 1 - smoothstep(836, 852, yMm);
      const isWaistband = smoothstep(1004, 1018, yMm);
      const denimThickness = 2.0 + seamTaper * (2.8 + isCuff * 1.9 + isWaistband * 1.3);
      const creaseRelief = (depth01 - 0.48) * 3.2 * seamTaper;

      if (isFront) {
        const sampled = sampleSprayLin(sprays.shortsFront, xMm, yMm, shortsBaseLin);
        const paintedLin = mixRgb(sampled, shortsShadowLin, isCuff * 0.18);
        return {
          zMm: bodySurf.zFront + denimThickness + creaseRelief,
          paintedLin,
          dog01,
          ao: clamp(bodySurf.aoFront * (1 - isCuff * 0.06), 0.70, 1.0),
        };
      } else {
        // Sculpted denim back yoke + twin back patch pockets
        const ax = Math.abs(xMm);
        const pocketEdge =
          ax > 26 &&
          ax < 86 &&
          yMm > 888 &&
          yMm < 968 &&
          (Math.abs(ax - 26) < 4.5 || Math.abs(ax - 86) < 4.5 || Math.abs(yMm - 888) < 4.5 || Math.abs(yMm - 968) < 4.5)
            ? 1.0
            : 0.0;
        const inPocket = ax > 26 && ax < 86 && yMm > 888 && yMm < 968 ? 1.2 : 0.0;
        const centerSeam = Math.exp(-Math.pow(xMm / 6.5, 2)) * 1.8;
        const rimT = 1 - smoothDomeProfile(edgeDistMm / 30);
        let backCol = mixRgb(
          shortsBaseLin,
          shortsShadowLin,
          clamp01(0.16 + rimT * 0.30 + isCuff * 0.25 + (centerSeam > 0.6 ? 0.25 : 0)),
        );
        if (pocketEdge > 0.5) {
          backCol = mixRgb(backCol, hexLin(SORA_P3D_PALETTE.shortsStitch), 0.35);
        }
        return {
          zMm: bodySurf.zBack - denimThickness - inPocket + centerSeam,
          paintedLin: backCol,
          dog01: Math.max(dog01 * 0.35, pocketEdge * 0.7),
          ao: bodySurf.aoBack,
        };
      }
    },
  });

  // ── LAYER 5: 360° Multi-Lock HD Purple-Indigo Bob Hair (`hair`) ──
  // Helper: sample Panel H2 (HD Side 90°) hair back Z envelope
  const sampleHeadSideHairBackZ = (yMm: number): number => {
    const bands = SORA_P3D_HEAD_SIDE_HAIR_Z_MM;
    const n = bands.length;
    const yc = clamp(yMm, bands[0][0], bands[n - 1][0]);
    let idx = 0;
    while (idx < n - 2 && bands[idx + 1][0] < yc) idx++;
    const b0 = bands[idx];
    const b1 = bands[idx + 1];
    const t = clamp01((yc - b0[0]) / Math.max(1e-4, b1[0] - b0[0]));
    return lerp(b0[2], b1[2], t);
  };

  // 5A. Main 360° Back & Crown Bob Shell (from HD Panel H3 + H2, open in front of face!)
  const hairBackOutline = resampleAdaptiveBoundary(
    SORA_P3D_HAIR_BACK_POLY_MM,
    (_x, y) => y < 1495,
    10.5,
    4.2,
    1,
  );
  const hairZoneLin = hexLin('#9333ea');

  const mainBobBackShell = buildWatertightCurvedShell({
    outline: hairBackOutline,
    interiorSpacingMm: 9.5,
    zoneColorLin: hairZoneLin,
    evalVertex: (xMm, yMm, edgeDistMm, isFront) => {
      const ax = Math.abs(xMm);
      const dome = smoothDomeProfile(edgeDistMm / 56.0);
      const skullBack = headBuilt.evalSkullBackZ(xMm, yMm);
      const skullFront = headBuilt.evalSkullFrontZ(xMm, yMm);
      const sideBackPeak = sampleHeadSideHairBackZ(yMm);
      const backDepthHD = sampleByte01(depths.headBackDepthHD, xMm, yMm);
      const frontDepthHD = sampleByte01(depths.headFrontDepthHD, xMm, yMm);

      // Back surface (-Z): wraps deeply behind cranium & flares into feathery nape tips!
      const targetBackPeak = Math.min(skullBack - 16.0, sideBackPeak + 14.0);
      const strandGroove = (backDepthHD - 0.5) * 5.2 * dome;
      const zBack = lerp(-12.0, targetBackPeak, Math.max(0.22, dome)) - strandGroove;

      // Front surface (+Z) of the back bob shell:
      // Above Y = 1650 mm (upper crown dome), wraps forward over top of skull;
      // Below Y = 1650 mm, stays behind the face/ears (`Z <= -6 mm`) so face & neck stay 100% clear!
      const crownWrap = smoothstep(1632, 1708, yMm);
      const sideWingFlare = smoothstep(76, 118, ax) * (1 - crownWrap);
      const openFaceZ = Math.max(zBack + 7.5 + dome * 11.0, -18.0 + sideWingFlare * 26.0);
      const crownFrontZ = Math.max(skullFront + 7.5 + dome * 7.0, openFaceZ);
      const zFront = lerp(openFaceZ, crownFrontZ, crownWrap);

      if (!isFront) {
        // Sample real HD Panel H3 Back 180° (captures lavender zigzag highlight band & dark strand grooves!)
        const sampledBack = sampleSprayLin(sprays.hairBackHD, xMm, yMm, hairBaseLin);
        return {
          zMm: zBack,
          paintedLin: sampledBack,
          dog01: clamp01(Math.abs(backDepthHD - 0.5) * 1.8),
          ao: clamp(0.84 + dome * 0.16, 0.72, 1.0),
        };
      } else {
        const sampledFront =
          crownWrap > 0.35 || sideWingFlare > 0.35
            ? sampleSprayLin(sprays.hairFrontHD, xMm, yMm, hairBaseLin)
            : mixRgb(hairShadowLin, hairDeepLin, 0.55);
        return {
          zMm: zFront,
          paintedLin: sampledFront,
          dog01: clamp01(Math.abs(frontDepthHD - 0.5) * 1.6),
          ao: clamp(0.76 + crownWrap * 0.22, 0.68, 1.0),
        };
      }
    },
  });

  // 5B. Helper to build sculpted curved-flow 3D front bangs & cheek-framing locks draped over skullFrontZ
  const buildDrapedHairLock = (
    controlPts: ReadonlyArray<Pt2>,
    zClearanceMm: number,
    thicknessMm: number,
    highlightBoost = 0,
  ): BuiltWatertightShell => {
    const smoothLoop = dedupePoly(sampleCatmullRom(controlPts as Pt2[], 5, true), 1.4);
    return buildWatertightCurvedShell({
      outline: smoothLoop,
      interiorSpacingMm: 6.5,
      zoneColorLin: hairZoneLin,
      evalVertex: (xMm, yMm, edgeDistMm, isFront) => {
        const dome = smoothDomeProfile(edgeDistMm / 13.5);
        const skullZ = headBuilt.evalSkullFrontZ(xMm, yMm);
        const depthHD = sampleByte01(depths.headFrontDepthHD, xMm, yMm);
        const strandRidge = (depthHD - 0.48) * 2.6 * dome;
        // Gently curve lock tips slightly inward toward face/cheek
        const baseZ = skullZ + zClearanceMm;
        const sampled = sampleSprayLin(sprays.hairFrontHD, xMm, yMm, hairBaseLin);
        const haloBand =
          Math.exp(-Math.pow((yMm - 1656) / 24, 2)) * highlightBoost * dome;
        const frontCol = mixRgb(sampled, hairLavenderLin, clamp01(haloBand));

        if (isFront) {
          return {
            zMm: baseZ + dome * thicknessMm + strandRidge,
            paintedLin: frontCol,
            dog01: clamp01(Math.abs(depthHD - 0.5) * 1.9),
            ao: clamp(0.88 + dome * 0.12, 0.78, 1.0),
          };
        } else {
          return {
            zMm: baseZ + 0.8 - dome * 1.4,
            paintedLin: mixRgb(frontCol, hairDeepLin, 0.45),
            dog01: 0.25,
            ao: 0.76,
          };
        }
      },
    });
  };

  // Measured 1:1 from HD Panel H1 (asymmetric part at X=+36, right forehead window open at X=+32..+56,
  // central lock sweeping down-left to X=-10, Y=1563 right above eye level Y=1547.7, left slit at X=-25)
  const lockCenterBang = buildDrapedHairLock(
    [
      [-18, 1716],
      [12, 1718],
      [35, 1706],
      [33, 1664],
      [25, 1618],
      [11, 1586],
      [-8, 1563],
      [-21, 1572],
      [-21, 1608],
      [-18, 1652],
    ],
    5.8,
    7.6,
    0.26,
  );

  const lockLeftBang = buildDrapedHairLock(
    [
      [-76, 1696],
      [-42, 1714],
      [-14, 1712],
      [-20, 1654],
      [-29, 1616],
      [-44, 1586],
      [-64, 1574],
      [-82, 1588],
      [-88, 1638],
    ],
    5.2,
    7.2,
    0.24,
  );

  const lockRightTemple = buildDrapedHairLock(
    [
      [34, 1708],
      [64, 1702],
      [94, 1676],
      [104, 1624],
      [96, 1578],
      [74, 1576],
      [61, 1606],
      [53, 1646],
      [38, 1674],
    ],
    5.4,
    7.2,
    0.24,
  );

  // Left & Right inward-curving cheek locks framing jawline (Panel H1 & H2)
  const lockLeftCheek = buildDrapedHairLock(
    [
      [-104, 1648],
      [-76, 1636],
      [-70, 1584],
      [-69, 1534],
      [-60, 1496],
      [-48, 1476],
      [-68, 1474],
      [-88, 1502],
      [-104, 1554],
      [-110, 1606],
    ],
    4.6,
    6.8,
    0.12,
  );

  const lockRightCheek = buildDrapedHairLock(
    [
      [76, 1636],
      [104, 1648],
      [110, 1606],
      [104, 1554],
      [88, 1502],
      [68, 1474],
      [50, 1478],
      [62, 1498],
      [70, 1536],
      [71, 1586],
    ],
    4.6,
    6.8,
    0.12,
  );

  // Left & Right outer flared feathery wing locks
  const lockLeftOuterWing = buildDrapedHairLock(
    [
      [-118, 1656],
      [-94, 1642],
      [-98, 1576],
      [-102, 1516],
      [-116, 1480],
      [-140, 1488],
      [-148, 1524],
      [-140, 1574],
      [-130, 1618],
    ],
    -6.0,
    8.5,
    0.16,
  );

  const lockRightOuterWing = buildDrapedHairLock(
    [
      [94, 1642],
      [118, 1656],
      [130, 1618],
      [140, 1574],
      [148, 1524],
      [140, 1488],
      [116, 1480],
      [102, 1516],
      [98, 1576],
    ],
    -6.0,
    8.5,
    0.16,
  );

  const hairMerged = mergeShells([
    mainBobBackShell,
    lockLeftOuterWing,
    lockRightOuterWing,
    lockLeftCheek,
    lockRightCheek,
    lockLeftBang,
    lockRightTemple,
    lockCenterBang,
  ]);

  // Assemble color sets for headFace to match BuiltWatertightShell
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
    const gShade = clamp(Math.min(lum * 1.15, 0.94 - Math.abs(d01 - 0.5) * 0.45) * ao, 0.03, 0.96);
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

  const rawShells: Record<SoraPintura3DLayerId, BuiltWatertightShell> = {
    headFace: {
      geometry: headBuilt.geometry,
      dogColors: headDogCols,
      depthColors: headDepthCols,
      zoneColors: headZoneCols,
    },
    bodySkin: bodyShell,
    topOutfit: topShell,
    skirtOutfit: shortsShell,
    hair: hairMerged,
  };

  // Build Universal 80-Bone Skeleton & SkinnedMeshes
  const { bones, boneIndexByName, restTransforms } = buildUniversal80BoneSkeleton(boneLayout);
  const skeleton = new THREE.Skeleton(bones);
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraPintura3D_Root';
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

  // Project & skin 3D DoG Ink Lines onto the 80-bone mesh surfaces before scaling/disposing rawGeomsMm
  const inkLines = buildSkinnedDoGInkSystem(rawGeomsMm, rawSkins);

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
      const ao = clamp(eyeAttr.getW(i) || 1.0, 0.62, 1.0);
      aoArr[i] = ao;
      clayCols[i3] = 0.74 * ao;
      clayCols[i3 + 1] = 0.66 * ao;
      clayCols[i3 + 2] = 0.60 * ao;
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

    const material = createSoraPinturaMaterial(id);
    const triCount = srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(skinnedGeom, material);
    mesh.name = `SoraPintura3D_${id}`;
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

// ============================================================================
// 4. COLOR / MATERIAL INSPECTION & UNIVERSAL RIG STEPPER (ANDAR · FALAR · BRAÇOS)
// ============================================================================
export function applySoraPintura3DVisualMode(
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

    if (mode === 'normal') {
      // Encode RGB world/local normal preview into vertex colors cleanly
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
      mat.emissive.setRGB(0.08, 0.08, 0.08);
      mat.emissiveIntensity = 0.25;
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
  char.inkLines.material.opacity = mode === 'dog' ? 0.90 : 0.44;
}

export interface SoraPintura3DRigSmoothState {
  walkMix: number;
  talkMix: number;
  armElevRad: number;
  smileMix: number;
  blinkMix: number;
}

export function createSoraPintura3DSmoothState(): SoraPintura3DRigSmoothState {
  return {
    walkMix: 0,
    talkMix: 0,
    armElevRad: 0,
    smileMix: 0.12,
    blinkMix: 0,
  };
}

export function stepSoraPintura3DRig(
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
  // Sora rest pose is A-Pose (~35°). `armsUp` raises arms (+1.35 rad), `armPose` slider (0..1)
  // smoothly sweeps between lowered sides (-0.42 rad at 0 when walking, 0 at rest, up to +1.35 rad at 1)
  const targetArmRad =
    rig.action === 'armsUp'
      ? 1.32
      : rig.armPose > 0.01
        ? rig.armPose * 1.32
        : isWalking
          ? -0.34
          : 0;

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

  // Subtle idle breathing (paused = zero motion for 1:1 Papel Vegetal inspection!)
  if (!rig.paused) {
    const breath = Math.sin(timeSec * 2.1);
    getB('chest').position.y += breath * 0.0018;
    getB('head').rotation.x += Math.sin(timeSec * 1.1) * 0.012;
  }

  // Head orientation
  getB('head').rotation.y += rig.headYaw * 0.35;
  getB('head').rotation.x += rig.headPitch * 0.25;

  // 1. Universal Control: Abaixar / Subir os Braços (around shoulders & clavicles)
  if (Math.abs(smooth.armElevRad) > 0.001) {
    const a = smooth.armElevRad;
    getB('clavicle_L').rotation.z = -a * 0.14;
    getB('clavicle_R').rotation.z = a * 0.14;
    getB('upperArm_L').rotation.z = -a;
    getB('upperArm_R').rotation.z = a;
    getB('forearm_L').rotation.z = -a * 0.12;
    getB('forearm_R').rotation.z = a * 0.12;
  }

  // Optional 10-finger curl
  if (rig.fingerCurl > 0.005) {
    const c = rig.fingerCurl * 0.85;
    for (const sfx of ['L', 'R'] as const) {
      const sgn = sfx === 'L' ? 1 : -1;
      for (const fn of FINGER_NAMES) {
        const mult = fn === 'thumb' ? 0.55 : 1.0;
        getB(`${fn}1_${sfx}`).rotation.z = sgn * c * 0.55 * mult;
        getB(`${fn}2_${sfx}`).rotation.z = sgn * c * 0.85 * mult;
        getB(`${fn}3_${sfx}`).rotation.z = sgn * c * 0.70 * mult;
      }
    }
  }

  // 2. Universal Control: Andar (Walk cycle across 80-bone hips, spine, legs, bare feet, arms & bob hair)
  const wMix = smooth.walkMix;
  if (wMix > 0.001) {
    const phase = rig.paused ? rig.poseScrub * Math.PI * 2 : timeSec * 5.2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * 0.017;

    getB('hips').position.y += bob * wMix;
    getB('hips').rotation.y = stride * 0.06 * wMix;
    getB('spine').rotation.y = -stride * 0.04 * wMix;
    getB('chest').rotation.y = -stride * 0.05 * wMix;
    getB('chest').rotation.x = 0.028 * wMix;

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
    getB('forearm_L').rotation.x = -Math.max(0, -stride) * 0.24 * wMix;
    getB('forearm_R').rotation.x = -Math.max(0, stride) * 0.24 * wMix;

    getB('hairBack_mid').rotation.x = 0.04 * wMix + Math.sin(phase * 2) * 0.025 * wMix;
  }

  // 3. Universal Control: Falar (3D Jaw + Upper/Lower Lips + Oral Cavity) & Gentle Smile/Blink
  if (Math.abs(smooth.smileMix) > 0.001) {
    const s = smooth.smileMix;
    getB('mouthCorner_L').position.x -= 0.0038 * s;
    getB('mouthCorner_L').position.y += 0.0036 * s;
    getB('mouthCorner_R').position.x += 0.0038 * s;
    getB('mouthCorner_R').position.y += 0.0036 * s;
  }

  if (smooth.talkMix > 0.001 || rig.mouthOpen > 0.01) {
    const wave = rig.paused
      ? 0.65
      : 0.5 + 0.34 * Math.sin(timeSec * 11.4) + 0.22 * Math.sin(timeSec * 17.8);
    const openAmt = clamp01(Math.max(rig.mouthOpen, wave * smooth.talkMix));
    getB('jaw').position.y -= 0.0115 * openAmt;
    getB('jaw').position.z -= 0.0026 * openAmt;
    getB('upperLip').position.y += 0.0022 * openAmt;
    getB('lowerLip').position.y -= 0.0052 * openAmt;
  }

  const autoBlink = rig.paused ? 0 : Math.pow(Math.max(0, Math.sin(timeSec * 0.68)), 52);
  const blinkAmt = clamp01(Math.max(smooth.blinkMix, autoBlink));
  if (blinkAmt > 0.001) {
    getB('eyelidUp_L').position.y -= 0.0135 * blinkAmt;
    getB('eyelidUp_L').position.z += 0.0016 * blinkAmt;
    getB('eyelidUp_R').position.y -= 0.0135 * blinkAmt;
    getB('eyelidUp_R').position.z += 0.0016 * blinkAmt;
    getB('eyelidLo_L').position.y += 0.0035 * blinkAmt;
    getB('eyelidLo_R').position.y += 0.0035 * blinkAmt;
  }

  bones[0].updateMatrixWorld(true);
  skeleton.update();

  // Zero-GC skinning of 3D DoG Ink Lines
  const bMats = skeleton.boneMatrices;
  if (inkLines.lineSegments.visible && bMats) {
    const rest = inkLines.restPositions;
    const live = inkLines.livePositions;
    const sIdx = inkLines.skinIndices;
    const sW = inkLines.skinWeights;
    const vCnt = rest.length / 3;
    for (let v = 0; v < vCnt; v++) {
      const v3 = v * 3;
      const v4 = v * 4;
      _vA.set(rest[v3], rest[v3 + 1], rest[v3 + 2]);
      _vOut.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = sW[v4 + k];
        if (w <= 0.0001) continue;
        _mTmp.fromArray(bMats, sIdx[v4 + k] * 16);
        _vB.copy(_vA).applyMatrix4(_mTmp).multiplyScalar(w);
        _vOut.add(_vB);
      }
      live[v3] = _vOut.x;
      live[v3 + 1] = _vOut.y;
      live[v3 + 2] = _vOut.z;
    }
    (inkLines.lineSegments.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate =
      true;
  }
}

export type { ProceduralV2LayerId };
