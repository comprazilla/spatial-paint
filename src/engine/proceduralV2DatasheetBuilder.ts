import * as THREE from 'three';
import {
  dedupePoly,
  fastSignedDist,
  sampleCatmullRom,
  triangulateContinuousPolygon,
  type Pt2,
} from './mayaOilBrushPainting';
import { traceMaskContours } from '../playground/referenceCapture3D';
import type {
  CapturedImageLandmarks,
  CapturedViewGrid,
  ReferenceCaptureResult,
} from '../playground/types';
import {
  buildCapturedTrue3DHeadAndFace,
  type ProceduralV2HeadMetrics,
} from './proceduralV2HeadBuilder';

export type ProceduralV2LayerId =
  | 'headFace'
  | 'bodySkin'
  | 'topOutfit'
  | 'skirtOutfit'
  | 'boots'
  | 'hair';

export interface ProceduralV2PencilStroke {
  id: string;
  group: 'pose1_face' | 'pose1_body' | 'pose1_outfit' | 'pose1_hair';
  weight: number;
  points: ReadonlyArray<readonly [number, number]>;
}

export interface ProceduralV2BoneLayout {
  hips: [number, number, number];
  pelvisCenter: [number, number, number];
  spine: [number, number, number];
  spine1: [number, number, number];
  chest: [number, number, number];
  neck: [number, number, number];
  head: [number, number, number];
  jaw: [number, number, number];
  eyeL: [number, number, number];
  eyeR: [number, number, number];
  eyelidUpL: [number, number, number];
  eyelidUpR: [number, number, number];
  eyelidLoL: [number, number, number];
  eyelidLoR: [number, number, number];
  upperLip: [number, number, number];
  lowerLip: [number, number, number];
  mouthCornerL: [number, number, number];
  mouthCornerR: [number, number, number];
  crown: [number, number, number];
  hairBackMid: [number, number, number];
  hairBackTip: [number, number, number];
  clavicleL: [number, number, number];
  clavicleR: [number, number, number];
  shoulderL: [number, number, number];
  shoulderR: [number, number, number];
  elbowL: [number, number, number];
  elbowR: [number, number, number];
  wristL: [number, number, number];
  wristR: [number, number, number];
  fingersL: Array<{
    name: string;
    mcp: [number, number, number];
    pip: [number, number, number];
    dip: [number, number, number];
    tip: [number, number, number];
  }>;
  fingersR: Array<{
    name: string;
    mcp: [number, number, number];
    pip: [number, number, number];
    dip: [number, number, number];
    tip: [number, number, number];
  }>;
  thighL: [number, number, number];
  thighR: [number, number, number];
  shinL: [number, number, number];
  shinR: [number, number, number];
  footL: [number, number, number];
  footR: [number, number, number];
  heelL: [number, number, number];
  heelR: [number, number, number];
  toeBaseL: [number, number, number];
  toeBaseR: [number, number, number];
}

export interface Datasheet3DBuildResult {
  layerMeshes: Record<ProceduralV2LayerId, THREE.BufferGeometry>;
  boneLayout: ProceduralV2BoneLayout;
  armsRaisedVPose: boolean;
  structuralStrokes: ProceduralV2PencilStroke[];
  targetHeightMm: number;
  floorPy: number;
  centerX: number;
  fgHeightPx: number;
  wardrobeTransform: {
    scaleY: number;
    offsetY: number;
  };
  stats: {
    openBoundaryEdges: Record<ProceduralV2LayerId, number>;
  };
}

type Vec3 = [number, number, number];
type RgbLin = [number, number, number];

const _tmpColor = new THREE.Color();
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

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1));
  return t * t * (3 - 2 * t);
}

function srgbToLin(c255: number): number {
  const s = clamp01(c255 / 255);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexLin(hex: string | undefined, fallback: RgbLin): RgbLin {
  if (!hex || !hex.startsWith('#')) return fallback;
  _tmpColor.set(hex);
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

/**
 * Circular C2 anatomical silhouette profile (0 at shared rim -> 1 at midline),
 * matching Procedural V1's clean curved 360° limb/torso cross-sections.
 */
function smoothDomeProfile(edgeDist01: number): number {
  const u = clamp01(edgeDist01);
  return Math.sqrt(Math.max(0, u * (2.0 - u)));
}

function pointSegDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function polygonSignedArea2D(pts: Pt2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function pointInPoly2D(px: number, py: number, poly: Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function smoothBodyOutlinePreservingFingers(
  pts: Pt2[],
  isDetailPoint: (x: number, y: number) => boolean,
  passes = 3,
): Pt2[] {
  let cur: Pt2[] = pts.map((p) => [p[0], p[1]]);
  const n = cur.length;
  if (n < 8) return cur;
  for (let pass = 0; pass < passes; pass++) {
    const next: Pt2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const p0 = cur[(i - 1 + n) % n];
      const p1 = cur[i];
      const p2 = cur[(i + 1) % n];
      const detail = isDetailPoint(p1[0], p1[1]);
      if (detail && pass > 0) {
        next[i] = [p1[0], p1[1]];
      } else {
        const wCenter = detail ? 0.78 : 0.52;
        const wNbr = (1.0 - wCenter) * 0.5;
        next[i] = [
          p0[0] * wNbr + p1[0] * wCenter + p2[0] * wNbr,
          p0[1] * wNbr + p1[1] * wCenter + p2[1] * wNbr,
        ];
      }
    }
    cur = next;
  }
  return cur;
}

// ============================================================================
// 1. REAL 90° SIDE PROFILE Z EXTRACTOR (PANEL 2 -> MILLIMETERS)
// ============================================================================
interface SideZProfileMm {
  hasRealSide: boolean;
  sample: (yMm: number) => {
    zFront: number;
    zBack: number;
    zCenter: number;
    halfFront: number;
    halfBack: number;
  };
}

function extractSideZProfileMm(
  side: CapturedViewGrid | undefined,
  targetHMm: number,
): SideZProfileMm {
  if (!side || side.maxY <= side.minY + 16) {
    return {
      hasRealSide: false,
      sample: () => ({
        zFront: 45,
        zBack: -45,
        zCenter: 0,
        halfFront: 45,
        halfBack: 45,
      }),
    };
  }

  const N = 128;
  const { w, h, minY, maxY, isBg } = side;
  const fgH = Math.max(1, maxY - minY);
  const xMins = new Float32Array(N);
  const xMaxs = new Float32Array(N);
  const valid = new Uint8Array(N);

  for (let k = 0; k < N; k++) {
    const v = k / (N - 1);
    const py = clamp(Math.round(maxY - v * fgH), 0, h - 1);
    const yLo = Math.max(0, py - 1);
    const yHi = Math.min(h - 1, py + 1);
    let lo = w;
    let hi = -1;
    for (let y = yLo; y <= yHi; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (!isBg[row + x]) {
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
      }
    }
    if (hi > lo) {
      xMins[k] = lo;
      xMaxs[k] = hi;
      valid[k] = 1;
    }
  }

  let firstValid = -1;
  for (let k = 0; k < N; k++) {
    if (valid[k]) {
      firstValid = k;
      break;
    }
  }
  if (firstValid < 0) {
    return {
      hasRealSide: false,
      sample: () => ({
        zFront: 45,
        zBack: -45,
        zCenter: 0,
        halfFront: 45,
        halfBack: 45,
      }),
    };
  }
  for (let k = 0; k < firstValid; k++) {
    xMins[k] = xMins[firstValid];
    xMaxs[k] = xMaxs[firstValid];
  }
  for (let k = firstValid + 1; k < N; k++) {
    if (!valid[k]) {
      xMins[k] = xMins[k - 1];
      xMaxs[k] = xMaxs[k - 1];
    }
  }

  const mids: number[] = [];
  for (let k = Math.floor(N * 0.42); k <= Math.floor(N * 0.72); k++) {
    if (valid[k]) mids.push((xMins[k] + xMaxs[k]) * 0.5);
  }
  mids.sort((a, b) => a - b);
  const sideAxisX =
    mids.length > 0
      ? mids[Math.floor(mids.length * 0.5)]
      : (side.minX + side.maxX) * 0.5;

  let footMinSum = 0;
  let footMaxSum = 0;
  let footCnt = 0;
  for (let k = 1; k <= Math.min(N - 1, Math.floor(N * 0.06)); k++) {
    if (valid[k]) {
      footMinSum += sideAxisX - xMins[k];
      footMaxSum += xMaxs[k] - sideAxisX;
      footCnt++;
    }
  }
  const facesLeft = footCnt > 0 ? footMinSum >= footMaxSum * 0.85 : true;

  const frontZ = new Float32Array(N);
  const backZ = new Float32Array(N);
  const mmPerPx = targetHMm / fgH;

  for (let k = 0; k < N; k++) {
    const fRaw = facesLeft
      ? (sideAxisX - xMins[k]) * mmPerPx
      : (xMaxs[k] - sideAxisX) * mmPerPx;
    const bRaw = facesLeft
      ? (sideAxisX - xMaxs[k]) * mmPerPx
      : (xMins[k] - sideAxisX) * mmPerPx;
    frontZ[k] = clamp(fRaw, -20, 165);
    backZ[k] = clamp(bRaw, -165, 20);
    if (frontZ[k] - backZ[k] < 22) {
      const mid = (frontZ[k] + backZ[k]) * 0.5;
      frontZ[k] = mid + 11;
      backZ[k] = mid - 11;
    }
  }

  const tmpF = new Float32Array(N);
  const tmpB = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < N; k++) {
      const km = Math.max(0, k - 1);
      const kp = Math.min(N - 1, k + 1);
      tmpF[k] = frontZ[km] * 0.25 + frontZ[k] * 0.5 + frontZ[kp] * 0.25;
      tmpB[k] = backZ[km] * 0.25 + backZ[k] * 0.5 + backZ[kp] * 0.25;
    }
    frontZ.set(tmpF);
    backZ.set(tmpB);
  }

  return {
    hasRealSide: true,
    sample: (yMm: number) => {
      const v = clamp01(yMm / Math.max(500, targetHMm));
      const fIdx = v * (N - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(N - 1, i0 + 1);
      const t = fIdx - i0;
      const zF = lerp(frontZ[i0], frontZ[i1], t);
      const zB = lerp(backZ[i0], backZ[i1], t);
      const zC = (zF + zB) * 0.5;
      return {
        zFront: zF,
        zBack: zB,
        zCenter: zC,
        halfFront: Math.max(10, zF - zC),
        halfBack: Math.max(10, zC - zB),
      };
    },
  };
}

// ============================================================================
// 2. COLOR / FIELD SAMPLING HELPERS
// ============================================================================
function sampleCleanZoneColor(
  grid: CapturedViewGrid,
  mask: Uint8Array | undefined,
  pxX: number,
  pxY: number,
  fallback: RgbLin,
  maxDistSq = 0.16,
): RgbLin {
  const { w, h, rgba, isBg } = grid;
  const cx = clamp(Math.round(pxX), 0, w - 1);
  const cy = clamp(Math.round(pxY), 0, h - 1);

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let wSum = 0;

  for (let dy = -3; dy <= 3; dy++) {
    const yy = cy + dy;
    if (yy < 0 || yy >= h) continue;
    for (let dx = -3; dx <= 3; dx++) {
      const xx = cx + dx;
      if (xx < 0 || xx >= w) continue;
      const idx = yy * w + xx;
      if (isBg[idx]) continue;
      if (mask && !mask[idx]) continue;
      const i4 = idx * 4;
      const r = srgbToLin(rgba[i4]);
      const g = srgbToLin(rgba[i4 + 1]);
      const b = srgbToLin(rgba[i4 + 2]);
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      // Reject dark ink outline lines & pale background bleed
      if (lum < 0.055 || lum > 0.90) continue;
      const dSq =
        (r - fallback[0]) * (r - fallback[0]) +
        (g - fallback[1]) * (g - fallback[1]) +
        (b - fallback[2]) * (b - fallback[2]);
      if (dSq > maxDistSq) continue;
      const wt = 1 / (1 + dx * dx + dy * dy);
      rSum += r * wt;
      gSum += g * wt;
      bSum += b * wt;
      wSum += wt;
    }
  }

  if (wSum > 0.05) {
    return [rSum / wSum, gSum / wSum, bSum / wSum];
  }
  return fallback;
}

function extractRobustRegionPaletteColor(
  grid: CapturedViewGrid,
  mask: Uint8Array | undefined,
  fallback: RgbLin,
): RgbLin {
  if (!mask) return fallback;
  const { w, h, rgba, isBg } = grid;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let y = 1; y < h - 1; y += 2) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 2) {
      const idx = row + x;
      if (isBg[idx] || !mask[idx]) continue;
      // Require 4-neighbor interior pixel so boundary outline ink is excluded
      if (!mask[idx - 1] || !mask[idx + 1] || !mask[idx - w] || !mask[idx + w]) continue;
      const i4 = idx * 4;
      const r = srgbToLin(rgba[i4]);
      const g = srgbToLin(rgba[i4 + 1]);
      const b = srgbToLin(rgba[i4 + 2]);
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum < 0.045 || lum > 0.88) continue;
      rSum += r;
      gSum += g;
      bSum += b;
      count++;
    }
  }

  if (count < 12) return fallback;
  const avg: RgbLin = [rSum / count, gSum / count, bSum / count];
  return mixRgb(avg, fallback, 0.35);
}

function sampleFieldAtPx(
  field: Float32Array | undefined,
  w: number,
  h: number,
  pxX: number,
  pxY: number,
): number {
  if (!field || w < 2 || h < 2) return 0;
  const fx = clamp(pxX, 0, w - 1.001);
  const fy = clamp(pxY, 0, h - 1.001);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  return lerp(
    lerp(field[y0 * w + x0] ?? 0, field[y0 * w + x1] ?? 0, tx),
    lerp(field[y1 * w + x0] ?? 0, field[y1 * w + x1] ?? 0, tx),
    ty,
  );
}

function countOpenEdges(indices: number[]): number {
  const edgeCounts = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t];
    const b = indices[t + 1];
    const c = indices[t + 2];
    const pairs: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const c of edgeCounts.values()) {
    if (c === 1) open++;
  }
  return open;
}

// ============================================================================
// 3. WATERTIGHT PAINT-FIRST VECTOR LAYER ACCUMULATOR (SHARED RIM VERTICES)
// ============================================================================
interface RigAttrs {
  armSide: number;
  armWeight: number;
  legSide: number;
  upperLegWeight: number;
  lowerLegWeight: number;
  fingerId: number;
  fingerCurlWeight: number;
  irisTrackWeight: number;
  jawWeight: number;
  upperLipWeight: number;
  lowerLipWeight: number;
  mouthCornerSide: number;
  mouthCavityDepth: number;
  upperEyelidWeight: number;
  lowerEyelidWeight: number;
}

class PaintFirstLayerAcc {
  pos: number[] = [];
  col: number[] = [];
  aBodyRig: number[] = [];
  aFingerRig: number[] = [];
  aFaceMouthRig: number[] = [];
  aFaceEyeRig: number[] = [];
  indices: number[] = [];

  pushVertex(v: Vec3, c: RgbLin, ao: number, r?: Partial<RigAttrs>): number {
    const idx = this.pos.length / 3;
    this.pos.push(v[0], v[1], v[2]);
    this.col.push(c[0], c[1], c[2]);
    this.aBodyRig.push(
      r?.armSide ?? 0,
      r?.armWeight ?? 0,
      r?.legSide ?? 0,
      r?.upperLegWeight ?? 0,
    );
    this.aFingerRig.push(
      r?.lowerLegWeight ?? 0,
      r?.fingerId ?? 0,
      r?.fingerCurlWeight ?? 0,
      r?.irisTrackWeight ?? 0,
    );
    this.aFaceMouthRig.push(
      r?.jawWeight ?? 0,
      r?.upperLipWeight ?? 0,
      r?.lowerLipWeight ?? 0,
      r?.mouthCornerSide ?? 0,
    );
    this.aFaceEyeRig.push(
      r?.mouthCavityDepth ?? 0,
      r?.upperEyelidWeight ?? 0,
      r?.lowerEyelidWeight ?? 0,
      clamp(ao, 0.56, 1.0),
    );
    return idx;
  }

  pushTri(a: number, b: number, c: number): void {
    if (a !== b && b !== c && c !== a) {
      this.indices.push(a, b, c);
    }
  }

  buildGeometry(): { geometry: THREE.BufferGeometry; openEdges: number } {
    const geom = new THREE.BufferGeometry();
    if (this.pos.length === 0 || this.indices.length === 0) {
      geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
      geom.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(new Float32Array(0), 4));
      geom.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(new Float32Array(0), 4));
      geom.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(new Float32Array(0), 4));
      geom.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(new Float32Array(0), 4));
      geom.setIndex([]);
      return { geometry: geom, openEdges: 0 };
    }

    const posArr = new Float32Array(this.pos);
    const colArr = new Float32Array(this.col);
    const idxArr = new Uint32Array(this.indices);

    geom.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    geom.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(new Float32Array(this.aBodyRig), 4));
    geom.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(new Float32Array(this.aFingerRig), 4));
    geom.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(new Float32Array(this.aFaceMouthRig), 4));
    geom.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(new Float32Array(this.aFaceEyeRig), 4));
    geom.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();

    return { geometry: geom, openEdges: countOpenEdges(this.indices) };
  }
}

interface PaintedVectorPartSpec {
  poly: Pt2[];
  holes?: Pt2[][];
  edgeTargetFn: (mx: number, my: number) => number;
  maxPasses: number;
  evalZCenter: (mx: number, my: number, sd: number) => number;
  evalZFront: (mx: number, my: number, sd: number) => number;
  evalZBack: (mx: number, my: number, sd: number) => number;
  evalFrontColorAO: (mx: number, my: number, sd: number, isBnd: boolean) => { rgb: RgbLin; ao: number };
  evalBackColorAO: (mx: number, my: number, sd: number) => { rgb: RgbLin; ao: number };
  evalRigAttrs: (mx: number, my: number, z: number) => Partial<RigAttrs>;
}

function addWatertightPaintedPart(
  acc: PaintFirstLayerAcc,
  spec: PaintedVectorPartSpec,
): { idx: ReturnType<typeof triangulateContinuousPolygon>['idx'] } {
  const ccw = polygonSignedArea2D(spec.poly) >= 0 ? spec.poly : [...spec.poly].reverse();
  const tri2d = triangulateContinuousPolygon(ccw, spec.edgeTargetFn, spec.maxPasses);
  const n2d = tri2d.verts.length;
  if (n2d < 3 || tri2d.indices.length < 3) {
    return { idx: tri2d.idx };
  }

  const holes = spec.holes ?? [];
  const tris: Array<[number, number, number]> = [];
  for (let t = 0; t < tri2d.indices.length; t += 3) {
    const a = tri2d.indices[t];
    const b = tri2d.indices[t + 1];
    const c = tri2d.indices[t + 2];
    if (holes.length > 0) {
      const cx = (tri2d.verts[a][0] + tri2d.verts[b][0] + tri2d.verts[c][0]) / 3;
      const cy = (tri2d.verts[a][1] + tri2d.verts[b][1] + tri2d.verts[c][1]) / 3;
      let inHole = false;
      for (let hi = 0; hi < holes.length; hi++) {
        if (holes[hi].length >= 3 && pointInPoly2D(cx, cy, holes[hi])) {
          inHole = true;
          break;
        }
      }
      if (inHole) continue;
    }
    tris.push([a, b, c]);
  }
  if (tris.length === 0) return { idx: tri2d.idx };

  const edgeUse = new Map<string, number>();
  for (const [a, b, c] of tris) {
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      edgeUse.set(k, (edgeUse.get(k) ?? 0) + 1);
    }
  }
  const isBnd = new Uint8Array(n2d);
  for (const [a, b, c] of tris) {
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      if ((edgeUse.get(k) ?? 0) === 1) {
        isBnd[u] = 1;
        isBnd[v] = 1;
      }
    }
  }

  const frontIds = new Int32Array(n2d).fill(-1);
  const backIds = new Int32Array(n2d).fill(-1);

  for (let i = 0; i < n2d; i++) {
    const [mx, my] = tri2d.verts[i];
    const bnd = Boolean(isBnd[i]);
    const sd = bnd ? 0 : Math.max(0, fastSignedDist(mx, my, tri2d.idx));
    const zC = spec.evalZCenter(mx, my, sd);
    const zF = bnd ? 0 : Math.max(0.45, spec.evalZFront(mx, my, sd));
    const paintF = spec.evalFrontColorAO(mx, my, sd, bnd);
    const rigF = spec.evalRigAttrs(mx, my, zC + zF);
    const vid = acc.pushVertex([mx, my, zC + zF], paintF.rgb, paintF.ao, rigF);
    frontIds[i] = vid;
    if (bnd) {
      backIds[i] = vid;
    } else {
      const zB = Math.max(0.45, spec.evalZBack(mx, my, sd));
      const paintB = spec.evalBackColorAO(mx, my, sd);
      const rigB = spec.evalRigAttrs(mx, my, zC - zB);
      backIds[i] = acc.pushVertex([mx, my, zC - zB], paintB.rgb, paintB.ao, rigB);
    }
  }

  for (const [ia, ib, ic] of tris) {
    acc.pushTri(frontIds[ia], frontIds[ib], frontIds[ic]);
    acc.pushTri(backIds[ia], backIds[ic], backIds[ib]);
  }

  return { idx: tri2d.idx };
}

/**
 * Watertight Conformal Fitted Shell for garments & scalp hair caps:
 * Keeps outer front & back layers strictly outside the underlying body/skull
 * (never pinching horizontal collars, hems, waistbands, or leg cuffs down to Z=0!)
 * while stitching a crisp 0-open-edge beveled hem rim all around.
 */
function addWatertightConformalShell(
  acc: PaintFirstLayerAcc,
  spec: PaintedVectorPartSpec,
): { idx: ReturnType<typeof triangulateContinuousPolygon>['idx'] } {
  const ccw = polygonSignedArea2D(spec.poly) >= 0 ? spec.poly : [...spec.poly].reverse();
  const tri2d = triangulateContinuousPolygon(ccw, spec.edgeTargetFn, spec.maxPasses);
  const n2d = tri2d.verts.length;
  if (n2d < 3 || tri2d.indices.length < 3) {
    return { idx: tri2d.idx };
  }

  const tris: Array<[number, number, number]> = [];
  for (let t = 0; t < tri2d.indices.length; t += 3) {
    tris.push([tri2d.indices[t], tri2d.indices[t + 1], tri2d.indices[t + 2]]);
  }
  if (tris.length === 0) return { idx: tri2d.idx };

  const edgeUse = new Map<string, number>();
  const dirEdges: Array<[number, number]> = [];
  for (const [a, b, c] of tris) {
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      edgeUse.set(k, (edgeUse.get(k) ?? 0) + 1);
      dirEdges.push([u, v]);
    }
  }
  const isBnd = new Uint8Array(n2d);
  const bndEdges: Array<[number, number]> = [];
  for (const [u, v] of dirEdges) {
    const k = u < v ? `${u}_${v}` : `${v}_${u}`;
    if ((edgeUse.get(k) ?? 0) === 1) {
      isBnd[u] = 1;
      isBnd[v] = 1;
      bndEdges.push([u, v]);
    }
  }

  const frontIds = new Int32Array(n2d).fill(-1);
  const backIds = new Int32Array(n2d).fill(-1);

  for (let i = 0; i < n2d; i++) {
    const [mx, my] = tri2d.verts[i];
    const bnd = Boolean(isBnd[i]);
    const sd = bnd ? 0 : Math.max(0, fastSignedDist(mx, my, tri2d.idx));
    const zC = spec.evalZCenter(mx, my, sd);
    const zF = Math.max(1.8, spec.evalZFront(mx, my, sd));
    const zB = Math.max(1.8, spec.evalZBack(mx, my, sd));
    const paintF = spec.evalFrontColorAO(mx, my, sd, bnd);
    const paintB = spec.evalBackColorAO(mx, my, sd);
    frontIds[i] = acc.pushVertex([mx, my, zC + zF], paintF.rgb, paintF.ao, spec.evalRigAttrs(mx, my, zC + zF));
    backIds[i] = acc.pushVertex([mx, my, zC - zB], paintB.rgb, paintB.ao, spec.evalRigAttrs(mx, my, zC - zB));
  }

  for (const [ia, ib, ic] of tris) {
    acc.pushTri(frontIds[ia], frontIds[ib], frontIds[ic]);
    acc.pushTri(backIds[ia], backIds[ic], backIds[ib]);
  }
  for (const [u, v] of bndEdges) {
    const fu = frontIds[u];
    const fv = frontIds[v];
    const bu = backIds[u];
    const bv = backIds[v];
    acc.pushTri(fv, fu, bu);
    acc.pushTri(fv, bu, bv);
  }

  return { idx: tri2d.idx };
}

// ============================================================================
// 4. MEASURE REFERENCE WIDTHS & COVERAGE PROFILES (FOR PAINTED CONTOURS)
// ============================================================================
function measureRowBoundsMm(
  grid: CapturedViewGrid,
  cxPx: number,
  maxY: number,
  mmScale: number,
  yMm: number,
  mask?: Uint8Array,
  minXMm = -220,
  maxXMm = 220,
): { leftMm: number; rightMm: number; widthMm: number; found: boolean } {
  const py = clamp(Math.round(maxY - yMm / mmScale), 0, grid.h - 1);
  const y0 = Math.max(0, py - 2);
  const y1 = Math.min(grid.h - 1, py + 2);
  let lo = Infinity;
  let hi = -Infinity;
  for (let y = y0; y <= y1; y++) {
    const row = y * grid.w;
    for (let x = 0; x < grid.w; x++) {
      const idx = row + x;
      if (grid.isBg[idx]) continue;
      if (mask && !mask[idx]) continue;
      const mx = (x - cxPx) * mmScale;
      if (mx < minXMm || mx > maxXMm) continue;
      if (mx < lo) lo = mx;
      if (mx > hi) hi = mx;
    }
  }
  if (hi > lo) {
    return { leftMm: lo, rightMm: hi, widthMm: hi - lo, found: true };
  }
  return { leftMm: -60, rightMm: 60, widthMm: 120, found: false };
}

function measureCentralTorsoHalfWMm(
  grid: CapturedViewGrid,
  cxPx: number,
  maxY: number,
  mmScale: number,
  yMm: number,
  mask?: Uint8Array,
  maxHalfMm = 158,
): { halfW: number; found: boolean } {
  const py = clamp(Math.round(maxY - yMm / mmScale), 0, grid.h - 1);
  const cx = clamp(Math.round(cxPx), 0, grid.w - 1);
  const isSolid = (x: number, y: number): boolean => {
    if (x < 0 || x >= grid.w || y < 0 || y >= grid.h) return false;
    const idx = y * grid.w + x;
    if (grid.isBg[idx]) return false;
    if (mask && !mask[idx]) return false;
    return true;
  };
  const maxStepPx = Math.max(4, Math.round(maxHalfMm / mmScale));
  let bestHalf = 0;
  let foundAny = false;
  for (let dy = -1; dy <= 1; dy++) {
    const y = clamp(py + dy, 0, grid.h - 1);
    if (!isSolid(cx, y) && !isSolid(cx - 2, y) && !isSolid(cx + 2, y)) continue;
    let lPx = cx;
    let gap = 0;
    for (let dx = 1; dx <= maxStepPx; dx++) {
      if (isSolid(cx - dx, y)) {
        lPx = cx - dx;
        gap = 0;
      } else if (++gap > 2) {
        break;
      }
    }
    let rPx = cx;
    gap = 0;
    for (let dx = 1; dx <= maxStepPx; dx++) {
      if (isSolid(cx + dx, y)) {
        rPx = cx + dx;
        gap = 0;
      } else if (++gap > 2) {
        break;
      }
    }
    const hw = ((rPx - lPx) * 0.5) * mmScale;
    if (hw > 10) {
      bestHalf = Math.max(bestHalf, hw);
      foundAny = true;
    }
  }
  return {
    halfW: foundAny ? clamp(bestHalf, 24, maxHalfMm) : 65,
    found: foundAny,
  };
}

function measureLegEnvelopeMm(
  grid: CapturedViewGrid,
  cxPx: number,
  maxY: number,
  mmScale: number,
  yMm: number,
): { outerAbsX: number; innerAbsX: number; halfW: number; midAbsX: number } {
  const py = clamp(Math.round(maxY - yMm / mmScale), 0, grid.h - 1);
  const row = py * grid.w;
  let lOut = 115;
  let lIn = 12;
  let lCount = 0;
  let lMin = Infinity;
  let lMax = -Infinity;
  let rMin = Infinity;
  let rMax = -Infinity;

  for (let x = 0; x < grid.w; x++) {
    const idx = row + x;
    if (grid.isBg[idx]) continue;
    const mx = (x - cxPx) * mmScale;
    if (Math.abs(mx) > 195) continue;
    if (mx < -2) {
      if (mx < lMin) lMin = mx;
      if (mx > lMax) lMax = mx;
      lCount++;
    } else if (mx > 2) {
      if (mx < rMin) rMin = mx;
      if (mx > rMax) rMax = mx;
    }
  }
  if (lCount > 0 && lMax > lMin) {
    lOut = Math.abs(lMin);
    lIn = Math.abs(lMax);
  }
  if (rMax > rMin) {
    const rOut = Math.abs(rMax);
    const rIn = Math.abs(rMin);
    lOut = lCount > 0 ? (lOut + rOut) * 0.5 : rOut;
    lIn = lCount > 0 ? (lIn + rIn) * 0.5 : rIn;
  }
  const halfW = clamp((lOut - lIn) * 0.5, 18, 76);
  return { outerAbsX: lOut, innerAbsX: lIn, halfW, midAbsX: (lOut + lIn) * 0.5 };
}

function scanHairContiguousExtentMm(
  grid: CapturedViewGrid,
  mask: Uint8Array,
  cxPx: number,
  maxY: number,
  mmScale: number,
  scaleY: number,
  offY: number,
  chinYMm: number,
  crownYMm: number,
  minBottomYMm: number,
  maxAbsX = 185,
): { minY: number; maxY: number; maxAbsX: number; count: number } {
  const bandStepMm = 6;
  const maxScanY = crownYMm + 55;
  const minScanY = Math.max(20, minBottomYMm);
  const numBands = Math.max(1, Math.floor((maxScanY - minScanY) / bandStepMm));
  const bandCounts = new Int32Array(numBands);
  const bandMaxAbsX = new Float32Array(numBands);

  for (let py = 0; py < grid.h; py++) {
    const my = (maxY - py) * mmScale * scaleY + offY;
    if (my < minScanY || my > maxScanY) continue;
    const bIdx = clamp(Math.floor((maxScanY - my) / bandStepMm), 0, numBands - 1);
    const row = py * grid.w;
    for (let px = 0; px < grid.w; px++) {
      const idx = row + px;
      if (grid.isBg[idx] || !mask[idx]) continue;
      const ax = Math.abs((px - cxPx) * mmScale);
      if (ax > maxAbsX) continue;
      bandCounts[bIdx]++;
      if (ax > bandMaxAbsX[bIdx]) bandMaxAbsX[bIdx] = ax;
    }
  }

  let loY = crownYMm;
  let hiY = -Infinity;
  let hiX = 0;
  let count = 0;
  let emptyStreakMm = 0;

  for (let b = 0; b < numBands; b++) {
    const yHi = maxScanY - b * bandStepMm;
    const yLo = yHi - bandStepMm;
    const c = bandCounts[b];
    if (c >= 4) {
      if (yHi > hiY) hiY = yHi;
      loY = yLo;
      if (bandMaxAbsX[b] > hiX) hiX = bandMaxAbsX[b];
      count += c;
      emptyStreakMm = 0;
    } else if (yLo < chinYMm - 12 && count > 15) {
      emptyStreakMm += bandStepMm;
      if (emptyStreakMm >= 24) break;
    }
  }

  return {
    minY: Number.isFinite(loY) ? loY : chinYMm - 20,
    maxY: Number.isFinite(hiY) ? hiY : crownYMm + 18,
    maxAbsX: hiX,
    count,
  };
}

// ============================================================================
// 5. MAIN PAINT-FIRST PROCEDURAL V2 BUILDER (DATASHEET OR SINGLE-IMAGE CAPTURE)
// ============================================================================
export function buildDatasheetCurved3DLayers(
  capture: ReferenceCaptureResult,
): Datasheet3DBuildResult {
  const targetHMm = 1640;
  const front = capture.views.front;
  const { w, h, minY, maxY } = front;
  const fgH = Math.max(1, maxY - minY);
  const mmScale = targetHMm / fgH;
  const gd = capture.geometryData;
  const lm = gd.landmarks;
  const cxPx = lm.centerX * w;

  const toMmX = (nx: number) => (nx * w - cxPx) * mmScale;
  const toMmY = (ny: number) => (maxY - ny * h) * mmScale;
  const toPxX = (mx: number) => cxPx + mx / mmScale;
  const toPxY = (my: number) => maxY - my / mmScale;

  const dressedCap = capture.dressedCapture;
  const sideProf = extractSideZProfileMm(capture.views.side, targetHMm);

  // Landmarks in character mm
  const crownYMm = toMmY(lm.crownY);
  const chinYMm = toMmY(lm.chinY);
  const neckYMm = toMmY(lm.neckY);
  const shoulderYMm = toMmY((lm.shoulderL[1] + lm.shoulderR[1]) * 0.5);
  const bustYMm = toMmY(lm.bustY);
  const waistYMm = toMmY(lm.waistY);
  const pelvisYMm = toMmY(lm.pelvisY);
  const crotchYMm = toMmY(lm.crotchY);
  const kneeYMm = toMmY((lm.kneeL[1] + lm.kneeR[1]) * 0.5);
  const ankleYMm = toMmY((lm.ankleL[1] + lm.ankleR[1]) * 0.5);

  const eyeLXMm = toMmX(lm.eyeL[0]);
  const eyeRXMm = toMmX(lm.eyeR[0]);
  const eyeYMm = (toMmY(lm.eyeL[1]) + toMmY(lm.eyeR[1])) * 0.5;
  const noseYMm = toMmY(lm.noseTip[1]);
  const mouthYMm = toMmY(lm.mouthCenter[1]);
  const mouthXMm = clamp(toMmX(lm.mouthCenter[0]), -6, 6);
  const headCenterXMm = clamp((eyeLXMm + eyeRXMm) * 0.5 * 0.25, -6, 6);
  const eyeOffXMm = clamp(Math.abs(eyeLXMm - eyeRXMm) * 0.5, 24, 46);
  const eyeRadXMm = clamp(lm.eyeRadiusNorm * targetHMm * 0.95, 11.5, 17.5);
  const eyeRadYMm = clamp(eyeRadXMm * 0.72, 8.2, 13.0);
  const mouthHalfWMm = clamp(lm.mouthWidthNorm * targetHMm * 0.44, 11, 18);

  // Measure clean temple/cheekbone head half-width (proceduralV2HeadBuilder adds protruding ears +13% outward)
  const templeBounds = measureRowBoundsMm(front, cxPx, maxY, mmScale, lerp(eyeYMm, crownYMm, 0.36), undefined, -112, 112);
  const headRowBounds = measureRowBoundsMm(front, cxPx, maxY, mmScale, lerp(noseYMm, eyeYMm, 0.5), undefined, -118, 118);
  const rawHeadHalfW = templeBounds.found
    ? templeBounds.widthMm * 0.45
    : headRowBounds.found
      ? headRowBounds.widthMm * 0.41
      : eyeOffXMm * 1.65;
  const headRxMm = clamp(rawHeadHalfW, Math.max(60, eyeOffXMm * 1.48), 80);

  const shoulderLXMm = toMmX(lm.shoulderL[0]);
  const shoulderLYMm = toMmY(lm.shoulderL[1]);
  const shoulderRXMm = toMmX(lm.shoulderR[0]);
  const shoulderRYMm = toMmY(lm.shoulderR[1]);
  const elbowLXMm = toMmX(lm.elbowL[0]);
  const elbowLYMm = toMmY(lm.elbowL[1]);
  const elbowRXMm = toMmX(lm.elbowR[0]);
  const elbowRYMm = toMmY(lm.elbowR[1]);
  const wristLXMm = toMmX(lm.wristL[0]);
  const wristLYMm = toMmY(lm.wristL[1]);
  const wristRXMm = toMmX(lm.wristR[0]);
  const wristRYMm = toMmY(lm.wristR[1]);
  const shoulderHalfXMm = Math.max(96, (Math.abs(shoulderLXMm) + Math.abs(shoulderRXMm)) * 0.5);

  const wCap = dressedCap ?? capture;
  const wFront = wCap.views.front;
  const wGd = wCap.geometryData;
  const wLm = wGd.landmarks;
  const wFgH = Math.max(1, wFront.maxY - wFront.minY);
  const wMmScale = targetHMm / wFgH;
  const wCxPx = wLm.centerX * wFront.w;

  let alignOffY = 0;
  let alignScaleY = 1;
  if (dressedCap) {
    const wChinY = (wFront.maxY - wLm.chinY * wFront.h) * wMmScale;
    const wCrotchY = (wFront.maxY - wLm.crotchY * wFront.h) * wMmScale;
    const srcSpan = Math.max(200, wChinY - wCrotchY);
    const dstSpan = Math.max(200, chinYMm - crotchYMm);
    alignScaleY = clamp(dstSpan / srcSpan, 0.90, 1.12);
    alignOffY = clamp(chinYMm - wChinY * alignScaleY, -65, 65);
  }

  // Palette colors in linear space (refined from clean interior mask pixels to reject dark outline ink)
  const skinBaseLin = hexLin(capture.palette.skin, [0.90, 0.68, 0.56]);
  const skinLitLin = mixRgb(skinBaseLin, [1.0, 0.96, 0.92], 0.22);
  const skinShadeLin = mixRgb(skinBaseLin, [0.48, 0.24, 0.19], 0.22);
  const blushLin = hexLin(capture.palette.blush, [0.85, 0.42, 0.35]);
  const wCapRef = wCap;
  const topBaseClean = extractRobustRegionPaletteColor(
    wCapRef.views.front,
    wCapRef.geometryData.topMask,
    hexLin(wCapRef.palette.top, [0.06, 0.16, 0.48]),
  );
  const shortsBaseClean = extractRobustRegionPaletteColor(
    wCapRef.views.front,
    wCapRef.geometryData.bottomMask,
    hexLin(wCapRef.palette.bottom, [0.05, 0.09, 0.16]),
  );
  const hairBaseClean = extractRobustRegionPaletteColor(
    wCapRef.views.front,
    wCapRef.geometryData.hairMask,
    hexLin(wCapRef.palette.hair, [0.11, 0.09, 0.22]),
  );
  const topFallbackLin = topBaseClean;
  const shortsFallbackLin = shortsBaseClean;
  const hairFallbackLin = hairBaseClean;
  const hairHiLin = mixRgb(hairFallbackLin, hexLin(wCapRef.palette.hairHighlight, [0.34, 0.31, 0.52]), 0.65);

  // Arm & hand classification helper (returns smooth armT 0..1 shoulder->wrist + finger reach)
  const evalArmHand = (mx: number, my: number): { inArm: number; inHand: number; armT: number } => {
    const ax = Math.abs(mx);
    const isPosSide = mx >= 0;
    const useL = isPosSide ? shoulderLXMm >= 0 : shoulderLXMm < 0;
    const shX = useL ? shoulderLXMm : shoulderRXMm;
    const shY = useL ? shoulderLYMm : shoulderRYMm;
    const elX = useL ? elbowLXMm : elbowRXMm;
    const elY = useL ? elbowLYMm : elbowRYMm;
    const wrX = useL ? wristLXMm : wristRXMm;
    const wrY = useL ? wristLYMm : wristRYMm;
    const fingersSide = useL
      ? (lm.fingersL.length ? lm.fingersL : lm.fingersR)
      : (lm.fingersR.length ? lm.fingersR : lm.fingersL);

    let dFing = 1e9;
    for (let fi = 0; fi < fingersSide.length; fi++) {
      const f = fingersSide[fi];
      const d = pointSegDist2D(mx, my, toMmX(f.mcp[0]), toMmY(f.mcp[1]), toMmX(f.tip[0]), toMmY(f.tip[1]));
      if (d < dFing) dFing = d;
    }

    const dUp = pointSegDist2D(mx, my, shX, shY, elX, elY);
    const dFo = pointSegDist2D(mx, my, elX, elY, wrX, wrY);
    const dWr = Math.hypot(mx - wrX, my - wrY);
    const nearArm = 1 - smoothstep(42, 85, Math.min(dUp, dFo, dWr, dFing));
    const outTorso = smoothstep(shoulderHalfXMm * 0.72, shoulderHalfXMm * 1.02, ax);
    const aboveCrotch =
      (dWr < 115 && ax > shoulderHalfXMm * 1.15) || dFing < 55
        ? 1.0
        : smoothstep(crotchYMm - 120, crotchYMm + 10, my);
    const notHead =
      1 -
      smoothstep(neckYMm + 10, chinYMm + 20, my) *
        (1 - smoothstep(headRxMm * 0.95, headRxMm * 1.4, Math.abs(mx - headCenterXMm)));
    const inArm = clamp01(nearArm * outTorso * aboveCrotch * notHead);

    const spanX = Math.abs(wrX - shX) || 1;
    const armT = clamp01((ax - Math.abs(shX)) / spanX);

    const fdx = wrX - elX;
    const fdy = wrY - elY;
    const fLen = Math.hypot(fdx, fdy) || 1;
    const pastWrist = ((mx - wrX) * fdx + (my - wrY) * fdy) / fLen;
    const palmReach = smoothstep(-10, 26, pastWrist) * (1 - smoothstep(135, 200, dWr));
    const fingerReach = 1 - smoothstep(26, 55, dFing);
    const inHand = clamp01(Math.max(palmReach, fingerReach) * outTorso);
    return { inArm, inHand, armT };
  };

  // Shared anatomical 3D Spine Z curve (damped against Panel 2 hanging-arm bias!)
  const evalSpineZCenter = (mx: number, my: number): number => {
    const ax = Math.abs(mx);
    const { inArm, inHand } = evalArmHand(mx, my);
    const torsoCore = 1 - smoothstep(135, 210, ax);
    const th = smoothstep(waistYMm, bustYMm, my) * (1 - smoothstep(shoulderYMm - 10, neckYMm + 10, my));
    const lu = smoothstep(crotchYMm, waistYMm, my) * (1 - smoothstep(waistYMm, bustYMm, my));
    let z = 2 + torsoCore * (-8 * th + 6 * lu);
    const footGate = (1 - smoothstep(38, 105, my)) * (1 - smoothstep(120, 185, ax));
    z += footGate * 30;

    if (sideProf.hasRealSide) {
      const sp = sideProf.sample(my);
      const armZ = sideProf.sample(shoulderYMm).zCenter * 0.45;
      const sideSpine = clamp(sp.zCenter * 0.48, -16, 18) + footGate * 22;
      z = lerp(z, lerp(sideSpine, armZ, clamp01(Math.max(inArm, inHand) * 0.75)), 0.55);
    }
    return z;
  };

  // ============================================================================
  // STAGE 1: TRUE 3D BOTSCH-KOBBELT SCULPTED & AIRBRUSH-PAINTED HEAD (`headFace`)
  // ============================================================================
  const sideAtHeadMid = sideProf.sample(lerp(noseYMm, eyeYMm, 0.5));
  const sideAtNeck = sideProf.sample(neckYMm);
  const headMetrics: ProceduralV2HeadMetrics = {
    headCenterXMm,
    eyeOffXMm,
    eyeYMm,
    noseYMm,
    mouthYMm,
    chinYMm,
    crownYMm,
    neckYMm,
    headRxMm,
    eyeRadXMm,
    eyeRadYMm,
    mouthHalfWMm,
    headCenterZMm: sideProf.hasRealSide ? clamp(sideAtHeadMid.zCenter * 0.45, -14, 14) : -4.0,
    headHalfFrontZMm: sideProf.hasRealSide ? clamp(sideAtHeadMid.halfFront * 0.72, 58, 74) : clamp(headRxMm * 0.92, 60, 74),
    headHalfBackZMm: sideProf.hasRealSide ? clamp(sideAtHeadMid.halfBack * 0.72, 62, 78) : clamp(headRxMm * 0.98, 64, 78),
    neckZCenterMm: sideProf.hasRealSide ? clamp(sideAtNeck.zCenter * 0.45, -12, 12) : -4.0,
  };

  const headBuilt = buildCapturedTrue3DHeadAndFace(headMetrics, {
    skin: capture.palette.skin,
    blush: capture.palette.blush,
    lip: capture.palette.lip,
    iris: capture.palette.iris || wCap.palette.iris,
    hair: wCap.palette.hair || capture.palette.hair,
  });

  // ============================================================================
  // STAGE 2: PAINT-FIRST 360° BODY BELOW NECK (`bodySkin` — SLIM ANATOMY, ZERO BALLOON!)
  // ============================================================================
  const torsoHalfWTable = new Float32Array(256);
  const torsoBaseMask = new Uint8Array(w * h);
  const neckCapY = neckYMm + 20;

  for (let py = 0; py < h; py++) {
    const my = (maxY - py) * mmScale;
    const row = py * w;
    for (let px = 0; px < w; px++) {
      const idx = row + px;
      if (front.isBg[idx]) continue;
      const mx = (px - cxPx) * mmScale;
      const isHeadCorridor = my > neckCapY && Math.abs(mx - headCenterXMm) < headRxMm * 1.28;
      if (isHeadCorridor) {
        const armH = evalArmHand(mx, my);
        if (Math.max(armH.inArm, armH.inHand) < 0.15) continue;
      }
      if (!dressedCap && my > shoulderYMm + 10 && gd.hairMask?.[idx] && Math.abs(mx) < headRxMm * 1.15) {
        continue;
      }
      torsoBaseMask[idx] = 1;
    }
  }

  const neckCollarPxY = clamp(Math.round(toPxY(neckCapY)), 2, h - 3);
  for (let py = Math.max(0, neckCollarPxY - 3); py <= Math.min(h - 1, neckCollarPxY + 3); py++) {
    for (let mx = -36; mx <= 36; mx += 2) {
      const px = clamp(Math.round(toPxX(headCenterXMm + mx)), 0, w - 1);
      torsoBaseMask[py * w + px] = 1;
    }
  }

  for (let k = 0; k < 256; k++) {
    const yMm = (k / 255) * targetHMm;
    const bnd = measureCentralTorsoHalfWMm(front, cxPx, maxY, mmScale, yMm, torsoBaseMask, 158);
    torsoHalfWTable[k] = bnd.found ? bnd.halfW : 65;
  }
  const tmpTorsoW = new Float32Array(256);
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 256; k++) {
      const km = Math.max(0, k - 1);
      const kp = Math.min(255, k + 1);
      tmpTorsoW[k] = torsoHalfWTable[km] * 0.25 + torsoHalfWTable[k] * 0.5 + torsoHalfWTable[kp] * 0.25;
    }
    torsoHalfWTable.set(tmpTorsoW);
  }

  const evalTorsoHalfW = (yMm: number): number => {
    const idx = clamp(Math.round((yMm / targetHMm) * 255), 0, 255);
    return torsoHalfWTable[idx];
  };

  const legHalfWTable = new Float32Array(128);
  const legOutTable = new Float32Array(128);
  const legInTable = new Float32Array(128);
  for (let k = 0; k < 128; k++) {
    const yMm = (k / 127) * (crotchYMm + 30);
    const leg = measureLegEnvelopeMm(front, cxPx, maxY, mmScale, yMm);
    legHalfWTable[k] = leg.halfW;
    legOutTable[k] = leg.outerAbsX;
    legInTable[k] = leg.innerAbsX;
  }
  const evalLegHalfW = (yMm: number): number => {
    const idx = clamp(Math.round((yMm / Math.max(100, crotchYMm + 30)) * 127), 0, 127);
    return legHalfWTable[idx];
  };
  const evalLegOuterX = (yMm: number): number => {
    const idx = clamp(Math.round((yMm / Math.max(100, crotchYMm + 30)) * 127), 0, 127);
    return legOutTable[idx];
  };
  const evalLegInnerX = (yMm: number): number => {
    const idx = clamp(Math.round((yMm / Math.max(100, crotchYMm + 30)) * 127), 0, 127);
    return legInTable[idx];
  };

  const isDetailFingerPoint = (mx: number, my: number): boolean => {
    const dWrL = Math.hypot(mx - wristLXMm, my - wristLYMm);
    const dWrR = Math.hypot(mx - wristRXMm, my - wristRYMm);
    return Math.min(dWrL, dWrR) < 135;
  };

  const rawBodyLoops = traceMaskContours(torsoBaseMask, w, h, 1.0, 40).filter(
    (l) => !l.isHole && l.points.length >= 6,
  );
  const bodyAcc = new PaintFirstLayerAcc();

  const evalBodyRigAttrs = (mx: number, my: number): Partial<RigAttrs> => {
    const { inArm, inHand } = evalArmHand(mx, my);
    const armCombined = Math.max(inArm, inHand);
    if (armCombined > 0.15) {
      const armSide = mx < 0 ? -1 : 1;
      let fingerId = 0;
      let fingerCurlWeight = 0;
      if (inHand > 0.25) {
        const fingers =
          mx < 0
            ? (lm.fingersL.length ? lm.fingersL : lm.fingersR)
            : (lm.fingersR.length ? lm.fingersR : lm.fingersL);
        let bestDist = 52;
        for (let fi = 0; fi < fingers.length; fi++) {
          const f = fingers[fi];
          const kx = toMmX(f.mcp[0]);
          const ky = toMmY(f.mcp[1]);
          const tx = toMmX(f.tip[0]);
          const ty = toMmY(f.tip[1]);
          const d = pointSegDist2D(mx, my, kx, ky, tx, ty);
          if (d < bestDist) {
            bestDist = d;
            fingerId = f.id + 1;
            const flen = Math.hypot(tx - kx, ty - ky) || 1;
            const proj = ((mx - kx) * (tx - kx) + (my - ky) * (ty - ky)) / (flen * flen);
            fingerCurlWeight = clamp01(proj);
          }
        }
      }
      return { armSide, armWeight: clamp01(armCombined), fingerId, fingerCurlWeight };
    }
    if (my < crotchYMm + 35 && Math.abs(mx) < shoulderHalfXMm * 1.35) {
      const centerSplitGate = my > crotchYMm - 22 ? smoothstep(5, 28, Math.abs(mx)) : 1.0;
      return {
        legSide: mx < 0 ? -1 : 1,
        upperLegWeight: smoothstep(crotchYMm + 35, crotchYMm - 40, my) * centerSplitGate,
        lowerLegWeight: smoothstep(kneeYMm + 45, kneeYMm - 40, my),
      };
    }
    return {};
  };

  const evalBodySurface = (mx: number, my: number, sd: number): { zCenter: number; zFront: number; zBack: number } => {
    const zCenter = evalSpineZCenter(mx, my);
    if (sd <= 0.001) return { zCenter, zFront: zCenter, zBack: zCenter };

    const ax = Math.abs(mx);
    const { inArm, inHand, armT } = evalArmHand(mx, my);
    const inNeck = smoothstep(shoulderYMm - 8, neckYMm, my) * (1 - inArm);
    const inLegs = (1 - smoothstep(crotchYMm - 26, pelvisYMm + 10, my)) * (1 - inArm);
    const inFoot = (1 - smoothstep(42, 95, my)) * (1 - inArm);

    const armCrossHalfW = lerp(24.0, 14.5, armT);
    let localRef = evalTorsoHalfW(my);
    localRef = lerp(localRef, evalLegHalfW(my), inLegs * (1 - inFoot));
    localRef = lerp(localRef, 28, inNeck);
    localRef = lerp(localRef, armCrossHalfW, inArm);
    localRef = lerp(localRef, 6.2, inHand);

    const dome = smoothDomeProfile(sd / Math.max(5.5, localRef));
    const interiorSoft = smoothstep(5, 26, sd);

    // Slim sculpted anime torso elliptical cross-sections (never ballooned by Panel 2 arm overlap!)
    const waistPinch = Math.exp(-Math.pow((my - waistYMm) / 68, 2));
    const chestFull = smoothstep(waistYMm, bustYMm, my) * (1 - smoothstep(shoulderYMm - 12, neckYMm + 10, my));
    const hipFull = Math.exp(-Math.pow((my - pelvisYMm) / 78, 2));

    let frontR = 44.0 + chestFull * 5.0 + hipFull * 4.5 - waistPinch * 6.5;
    let backR = 43.0 + chestFull * 3.5 + hipFull * 5.5 - waistPinch * 6.5;

    // Legs: smooth anatomical taper from upper thigh -> knee -> sculpted calf -> slim ankle
    const legT = smoothstep(crotchYMm - 10, kneeYMm + 45, my);
    const kneeFactor = Math.exp(-Math.pow((my - kneeYMm) / 38, 2));
    const calfFactor = Math.exp(-Math.pow((my - lerp(ankleYMm, kneeYMm, 0.62)) / 88, 2));
    const ankleT = smoothstep(kneeYMm - 30, ankleYMm + 15, my);
    const legFrontR = lerp(45.0, 35.0, legT) * (1 - ankleT * 0.34) + kneeFactor * 3.0;
    const legBackR = lerp(46.0, 34.0, legT) * (1 - ankleT * 0.36) + calfFactor * 14.0;
    frontR = lerp(frontR, legFrontR, inLegs * (1 - inFoot));
    backR = lerp(backR, legBackR, inLegs * (1 - inFoot));
    frontR = lerp(frontR, 38.0, inFoot);
    backR = lerp(backR, 21.0, inFoot);

    if (sideProf.hasRealSide) {
      const sp = sideProf.sample(my);
      const sideTorsoF = clamp(sp.halfFront * 0.56, 35, 52);
      const sideTorsoB = clamp(sp.halfBack * 0.56, 35, 50);
      const sideLegF = clamp(sp.halfFront * 0.58, 22, 49);
      const sideLegB = clamp(sp.halfBack * 0.58, 22, 52);
      const targetF = lerp(sideTorsoF, sideLegF, inLegs * (1 - inFoot));
      const targetB = lerp(sideTorsoB, sideLegB, inLegs * (1 - inFoot));
      frontR = lerp(frontR, targetF, 0.35 * (1 - inFoot));
      backR = lerp(backR, targetB, 0.35 * (1 - inFoot));
    }

    // Neck top tucks cleanly inside headFace's neck collar (Y = neckYMm..neckCapY)
    if (inNeck > 0.01) {
      const neckTuck = smoothstep(neckYMm - 4, neckCapY, my);
      frontR = lerp(frontR, lerp(29, 13, neckTuck), inNeck);
      backR = lerp(backR, lerp(29, 13, neckTuck), inNeck);
    }
    frontR = lerp(frontR, armCrossHalfW * 0.96, inArm);
    backR = lerp(backR, armCrossHalfW * 0.94, inArm);
    frontR = lerp(frontR, 6.0, inHand);
    backR = lerp(backR, 6.0, inHand);

    const px = toPxX(mx);
    const py = toPxY(my);
    const depthVal = sampleFieldAtPx(gd.depthField, w, h, px, py);
    const dogVal = sampleFieldAtPx(gd.dogField, w, h, px, py);

    // Sculpted bust, spine groove, glutes + subtle captured depth relief
    const bustGate =
      (1 - smoothstep(neckYMm - 12, neckYMm + 18, my)) *
      smoothstep(waistYMm - 12, waistYMm + 24, my) *
      (1 - smoothstep(104, 146, ax)) *
      (1 - inArm);
    if (bustGate > 0.001) {
      const dBust = Math.hypot((ax - 38) / 48, (my - bustYMm) / 56);
      if (dBust < 1) {
        frontR += interiorSoft * bustGate * smoothDomeProfile(1 - dBust) * 26.0;
      }
      frontR -= interiorSoft * bustGate * (1 - smoothstep(0, 18, ax)) * 4.5;
      backR -= interiorSoft * bustGate * (1 - smoothstep(0, 16, ax)) * 4.5;
    }

    const gluteGate =
      (1 - smoothstep(waistYMm - 12, waistYMm + 20, my)) *
      smoothstep(crotchYMm - 76, crotchYMm - 8, my) *
      (1 - smoothstep(115, 160, ax)) *
      (1 - inArm);
    if (gluteGate > 0.001) {
      const dGlute = Math.hypot((ax - 44) / 56, (my - (crotchYMm + 24)) / 74);
      if (dGlute < 1) {
        backR += interiorSoft * gluteGate * smoothDomeProfile(1 - dGlute) * 25.0;
      }
      backR -= interiorSoft * gluteGate * (1 - smoothstep(0, 14, ax)) * 6.5;
    }

    if (gd.depthField) {
      frontR += interiorSoft * (depthVal - 0.48) * 3.8 * (1 - inHand);
    }
    if (gd.dogField) {
      frontR -= interiorSoft * smoothstep(0.35, 0.80, dogVal) * 1.2 * (1 - inHand);
    }

    return {
      zCenter,
      zFront: Math.max(2.0, frontR * dome),
      zBack: Math.max(2.0, backR * dome),
    };
  };

  let bodyTriIdx: ReturnType<typeof triangulateContinuousPolygon>['idx'] | null = null;
  if (rawBodyLoops.length > 0) {
    const worldBody = smoothBodyOutlinePreservingFingers(
      rawBodyLoops[0].points.map(([px, py]): Pt2 => [(px - cxPx) * mmScale, (maxY - py) * mmScale]),
      isDetailFingerPoint,
      3,
    );
    const bodyPoly = dedupePoly(worldBody, 1.5);
    const bodyHoles = traceMaskContours(torsoBaseMask, w, h, 1.0, 24)
      .filter((l) => l.isHole && l.points.length >= 4)
      .map((hl) =>
        dedupePoly(
          smoothBodyOutlinePreservingFingers(
            hl.points.map(([px, py]): Pt2 => [(px - cxPx) * mmScale, (maxY - py) * mmScale]),
            isDetailFingerPoint,
            2,
          ),
          1.5,
        ),
      );

    const res = addWatertightPaintedPart(bodyAcc, {
      poly: bodyPoly,
      holes: bodyHoles,
      edgeTargetFn: (mx, my) => {
        if (isDetailFingerPoint(mx, my)) return 5.8;
        if (my > shoulderYMm - 20) return 15.0;
        if (Math.abs(my - kneeYMm) < 42 || Math.abs(my - crotchYMm) < 46 || my < 100) return 14.0;
        return 19.0;
      },
      maxPasses: 3,
      evalZCenter: (mx, my) => evalSpineZCenter(mx, my),
      evalZFront: (mx, my, sd) => evalBodySurface(mx, my, sd).zFront,
      evalZBack: (mx, my, sd) => evalBodySurface(mx, my, sd).zBack,
      evalFrontColorAO: (mx, my) => {
        const ax = Math.abs(mx);
        const px = toPxX(mx);
        const py = toPxY(my);
        const sampled = sampleCleanZoneColor(front, torsoBaseMask, px, py, skinBaseLin, 0.08);
        let rgb = mixRgb(skinBaseLin, sampled, 0.25);

        const clavicleGlow = Math.exp(-(Math.pow(ax / 64, 2) + Math.pow((my - (shoulderYMm - 12)) / 24, 2)));
        const kneeGlow = Math.exp(-(Math.pow((ax - 60) / 34, 2) + Math.pow((my - kneeYMm) / 34, 2)));
        const shoulderGlow = Math.exp(-(Math.pow((ax - 76) / 48, 2) + Math.pow((my - shoulderYMm) / 34, 2)));
        const handGlow = isDetailFingerPoint(mx, my) ? 0.16 : 0;
        rgb = mixRgb(rgb, skinLitLin, clamp01(clavicleGlow * 0.25));
        rgb = mixRgb(rgb, blushLin, clamp01(kneeGlow * 0.22 + shoulderGlow * 0.14 + handGlow));

        let ao = 1.0;
        ao *= 1.0 - 0.11 * Math.exp(-(Math.pow(ax / 30, 2) + Math.pow((my - neckYMm) / 22, 2)));
        ao *= 1.0 - 0.14 * Math.exp(-(Math.pow((ax - 88) / 28, 2) + Math.pow((my - (shoulderYMm - 52)) / 32, 2)));
        ao *= 1.0 - 0.12 * Math.exp(-(Math.pow(ax / 12, 2) + Math.pow((my - waistYMm) / 14, 2)));
        ao *= 1.0 - 0.16 * Math.exp(-(Math.pow(ax / 24, 2) + Math.pow((my - (crotchYMm - 24)) / 52, 2)));
        return { rgb, ao: clamp(ao, 0.72, 1.0) };
      },
      evalBackColorAO: (mx, my) => {
        const ax = Math.abs(mx);
        const px = toPxX(mx);
        const py = toPxY(my);
        const sampled = sampleCleanZoneColor(front, torsoBaseMask, px, py, skinBaseLin, 0.08);
        let rgb = mixRgb(mixRgb(skinBaseLin, skinShadeLin, 0.22), sampled, 0.20);

        let ao = 0.94;
        ao *= 1.0 - 0.12 * Math.exp(-Math.pow(ax / 15, 2)) * smoothstep(crotchYMm + 80, shoulderYMm - 40, my);
        ao *= 1.0 - 0.15 * Math.exp(-(Math.pow((ax - 42) / 44, 2) + Math.pow((my - crotchYMm) / 26, 2)));
        return { rgb, ao: clamp(ao, 0.72, 1.0) };
      },
      evalRigAttrs: (mx, my) => evalBodyRigAttrs(mx, my),
    });
    bodyTriIdx = res.idx;
  }

  const bodyBuilt = bodyAcc.buildGeometry();

  // Continuous surface queries across head + body for clean garment/hair draping
  const evalSurfaceFrontZ = (mx: number, my: number): number => {
    if (my > neckYMm + 10 && Math.abs(mx - headCenterXMm) < headRxMm * 1.15) {
      return headBuilt.evalSkullFrontZ(mx, my);
    }
    const sd = bodyTriIdx ? Math.max(0, fastSignedDist(mx, my, bodyTriIdx)) : 0;
    const s = evalBodySurface(mx, my, sd);
    return s.zCenter + s.zFront;
  };
  const evalSurfaceBackZ = (mx: number, my: number): number => {
    if (my > neckYMm + 10 && Math.abs(mx - headCenterXMm) < headRxMm * 1.15) {
      return headBuilt.evalSkullBackZ(mx, my);
    }
    const sd = bodyTriIdx ? Math.max(0, fastSignedDist(mx, my, bodyTriIdx)) : 0;
    const s = evalBodySurface(mx, my, sd);
    return s.zCenter - s.zBack;
  };

  // Helper to sample Panel 3 / Wardrobe capture colors safely using wCxPx & wMmScale
  const sampleWardrobeColor = (
    mx: number,
    my: number,
    mask: Uint8Array | undefined,
    fallback: RgbLin,
    maxDistSq = 0.12,
  ): RgbLin => {
    const px = wCxPx + mx / wMmScale;
    const py = wFront.maxY - (my - alignOffY) / (wMmScale * alignScaleY);
    return sampleCleanZoneColor(wFront, mask, px, py, fallback, maxDistSq);
  };

  // ============================================================================
  // STAGE 3: PAINT-FIRST CONFORMAL TANK TOP / CROP TOP (`topOutfit`)
  // ============================================================================
  const topAcc = new PaintFirstLayerAcc();
  const topStats = scanHairContiguousExtentMm(
    wFront,
    wGd.topMask,
    wCxPx,
    wFront.maxY,
    wMmScale,
    alignScaleY,
    alignOffY,
    waistYMm - 60,
    shoulderYMm + 42,
    waistYMm - 70,
    Math.min(165, shoulderHalfXMm * 1.04),
  );
  const topHemY = clamp(topStats.minY, waistYMm - 26, bustYMm - 28);
  const topShoulderY = clamp(Math.max(topStats.maxY, shoulderYMm + 8), neckYMm - 36, shoulderYMm + 22);
  const hasStraps =
    scanHairContiguousExtentMm(
      wFront,
      wGd.topMask,
      wCxPx,
      wFront.maxY,
      wMmScale,
      alignScaleY,
      alignOffY,
      bustYMm + 35,
      topShoulderY + 14,
      bustYMm + 30,
      115,
    ).count > 10;

  const topBustW = clamp(evalTorsoHalfW(bustYMm) + 8.0, 84, 142);
  const topWaistW = clamp(evalTorsoHalfW(topHemY) + 7.5, 72, 130);
  const topUnderarmW = clamp(evalTorsoHalfW(bustYMm + 42) + 7.5, 88, 144);
  const scoopY = clamp(lerp(bustYMm + 24, shoulderYMm - 10, 0.42), bustYMm + 20, shoulderYMm - 4);
  const armholeY = lerp(bustYMm, shoulderYMm, 0.32);

  const topCtrl: Pt2[] = hasStraps
    ? [
        [0, topHemY],
        [topWaistW * 0.58, topHemY + 2],
        [topWaistW, topHemY + 14],
        [topBustW, bustYMm],
        [topUnderarmW * 0.96, armholeY],
        [clamp(shoulderHalfXMm * 0.80, 74, 102), topShoulderY - 6],
        [clamp(shoulderHalfXMm * 0.64, 58, 86), topShoulderY],
        [clamp(shoulderHalfXMm * 0.52, 46, 72), lerp(scoopY, topShoulderY, 0.55)],
        [24, scoopY + 8],
        [0, scoopY],
        [-24, scoopY + 8],
        [-clamp(shoulderHalfXMm * 0.52, 46, 72), lerp(scoopY, topShoulderY, 0.55)],
        [-clamp(shoulderHalfXMm * 0.64, 58, 86), topShoulderY],
        [-clamp(shoulderHalfXMm * 0.80, 74, 102), topShoulderY - 6],
        [-topUnderarmW * 0.96, armholeY],
        [-topBustW, bustYMm],
        [-topWaistW, topHemY + 14],
        [-topWaistW * 0.58, topHemY + 2],
      ]
    : [
        [0, topHemY],
        [topWaistW * 0.60, topHemY + 2],
        [topWaistW, topHemY + 16],
        [topBustW, bustYMm],
        [topBustW * 0.94, scoopY],
        [40, scoopY + 8],
        [0, scoopY - 4],
        [-40, scoopY + 8],
        [-topBustW * 0.94, scoopY],
        [-topBustW, bustYMm],
        [-topWaistW, topHemY + 16],
        [-topWaistW * 0.60, topHemY + 2],
      ];

  const topPoly = dedupePoly(sampleCatmullRom(topCtrl, 3, true), 2.2);
  addWatertightConformalShell(topAcc, {
    poly: topPoly,
    edgeTargetFn: (_mx, my) => (my > bustYMm + 20 ? 11.5 : 14.5),
    maxPasses: 3,
    evalZCenter: (mx, my) => evalSpineZCenter(mx, my),
    evalZFront: (mx, my, sd) => {
      const zC = evalSpineZCenter(mx, my);
      const bF = Math.max(0, evalSurfaceFrontZ(mx, my) - zC);
      return bF > 0.5 ? bF + 5.8 + smoothstep(0, 24, sd) * 2.2 : 2.8 + smoothstep(0, 14, sd) * 3.5;
    },
    evalZBack: (mx, my, sd) => {
      const zC = evalSpineZCenter(mx, my);
      const bB = Math.max(0, zC - evalSurfaceBackZ(mx, my));
      return bB > 0.5 ? bB + 5.5 + smoothstep(0, 24, sd) * 2.0 : 2.8 + smoothstep(0, 14, sd) * 3.5;
    },
    evalFrontColorAO: (mx, my) => {
      const ax = Math.abs(mx);
      const sampled = sampleWardrobeColor(mx, my, wGd.topMask, topFallbackLin, 0.08);
      let rgb = mixRgb(topFallbackLin, sampled, 0.22);
      const chestHighlight = Math.exp(-(Math.pow((ax - 36) / 42, 2) + Math.pow((my - bustYMm) / 36, 2)));
      rgb = mixRgb(rgb, mixRgb(topFallbackLin, [0.58, 0.72, 1.0], 0.28), chestHighlight * 0.45);
      const underBust = Math.exp(-Math.pow((my - (bustYMm - 42)) / 20, 2));
      const hemEdge = smoothstep(topHemY + 24, topHemY, my);
      const ribShade = Math.sin(mx * 0.28) * 0.025;
      rgb = mixRgb(rgb, [0.02, 0.05, 0.16], clamp01(underBust * 0.22 - ribShade));
      return { rgb, ao: clamp(1.0 - underBust * 0.14 - hemEdge * 0.10, 0.74, 1.0) };
    },
    evalBackColorAO: (mx, my) => {
      const sampled = sampleWardrobeColor(mx, my, wGd.topMask, topFallbackLin, 0.08);
      const rgb = mixRgb(mixRgb(topFallbackLin, sampled, 0.18), [0.02, 0.04, 0.14], 0.22);
      const hemEdge = smoothstep(topHemY + 24, topHemY, my);
      return { rgb, ao: clamp(0.90 - hemEdge * 0.08, 0.74, 1.0) };
    },
    evalRigAttrs: (mx, my) => evalBodyRigAttrs(mx, my),
  });
  const topBuilt = topAcc.buildGeometry();

  // ============================================================================
  // STAGE 4: PAINT-FIRST CONFORMAL SPLIT-LEG DENIM SHORTS (`skirtOutfit`)
  // ============================================================================
  const shortsAcc = new PaintFirstLayerAcc();
  const botStats = scanHairContiguousExtentMm(
    wFront,
    wGd.bottomMask,
    wCxPx,
    wFront.maxY,
    wMmScale,
    alignScaleY,
    alignOffY,
    waistYMm,
    waistYMm + 38,
    kneeYMm + 24,
    180,
  );
  const waistTopY = clamp(Math.max(botStats.maxY, pelvisYMm + 44), pelvisYMm + 28, waistYMm + 36);
  const shortsHemY = clamp(Math.min(botStats.minY, crotchYMm - 64), kneeYMm + 45, crotchYMm - 36);
  const crotchArchY = crotchYMm - 18;

  const waistBandW = clamp(evalTorsoHalfW(waistTopY) + 10.5, 90, 162);
  const hipOuterW = clamp(Math.max(evalTorsoHalfW(pelvisYMm), evalTorsoHalfW(pelvisYMm - 26)) + 13.0, 105, 172);
  const cuffOutX = clamp(Math.max(evalLegOuterX(shortsHemY) + 12.5, hipOuterW * 0.90), 86, hipOuterW * 1.04);
  const cuffInX = clamp(Math.max(2.0, evalLegInnerX(shortsHemY) - 6.5), 2.0, cuffOutX - 42);

  const shortsCtrl: Pt2[] = [
    [0, waistTopY],
    [waistBandW * 0.55, waistTopY - 2],
    [waistBandW, waistTopY - 6],
    [hipOuterW, pelvisYMm],
    [cuffOutX, shortsHemY + 12],
    [cuffOutX - 2, shortsHemY],
    [(cuffOutX + cuffInX) * 0.5, shortsHemY - 4],
    [cuffInX, shortsHemY + 2],
    [cuffInX * 0.55, lerp(shortsHemY, crotchArchY, 0.58)],
    [0, crotchArchY],
    [-cuffInX * 0.55, lerp(shortsHemY, crotchArchY, 0.58)],
    [-cuffInX, shortsHemY + 2],
    [-(cuffOutX + cuffInX) * 0.5, shortsHemY - 4],
    [-(cuffOutX - 2), shortsHemY],
    [-cuffOutX, shortsHemY + 12],
    [-hipOuterW, pelvisYMm],
    [-waistBandW, waistTopY - 6],
    [-waistBandW * 0.55, waistTopY - 2],
  ];

  const shortsPoly = dedupePoly(sampleCatmullRom(shortsCtrl, 3, true), 2.2);
  addWatertightConformalShell(shortsAcc, {
    poly: shortsPoly,
    edgeTargetFn: (_mx, my) => (my < crotchArchY + 24 ? 11.0 : 14.0),
    maxPasses: 3,
    evalZCenter: (mx, my) => evalSpineZCenter(mx, my),
    evalZFront: (mx, my, sd) => {
      const zC = evalSpineZCenter(mx, my);
      const bF = Math.max(0, evalSurfaceFrontZ(mx, my) - zC);
      const crotchBoost = (1 - smoothstep(crotchArchY, crotchYMm + 28, my)) * 3.5;
      return bF > 0.5 ? bF + 9.5 + crotchBoost + smoothstep(0, 22, sd) * 3.0 : 8.5 + crotchBoost + smoothstep(0, 14, sd) * 3.5;
    },
    evalZBack: (mx, my, sd) => {
      const zC = evalSpineZCenter(mx, my);
      const bB = Math.max(0, zC - evalSurfaceBackZ(mx, my));
      const centerBoost = (1 - smoothstep(10, 36, Math.abs(mx))) * 4.5;
      return bB > 0.5 ? bB + 11.5 + centerBoost + smoothstep(0, 22, sd) * 3.0 : 10.5 + centerBoost + smoothstep(0, 14, sd) * 3.5;
    },
    evalFrontColorAO: (mx, my) => {
      const ax = Math.abs(mx);
      const sampled = sampleWardrobeColor(mx, my, wGd.bottomMask, shortsFallbackLin, 0.06);
      let rgb = mixRgb(shortsFallbackLin, sampled, 0.20);
      const thighHighlight = Math.exp(-(Math.pow((ax - 55) / 36, 2) + Math.pow((my - lerp(crotchYMm, shortsHemY, 0.5)) / 36, 2)));
      rgb = mixRgb(rgb, mixRgb(shortsFallbackLin, [0.35, 0.48, 0.64], 0.35), thighHighlight * 0.42);
      const waistband = smoothstep(waistTopY - 22, waistTopY, my);
      const cuffCrease = Math.exp(-Math.pow((my - (shortsHemY + 12)) / 10, 2));
      const centerSeam = Math.exp(-Math.pow(ax / 10, 2)) * smoothstep(waistTopY - 12, crotchArchY, my);
      return { rgb, ao: clamp(1.0 - waistband * 0.09 - cuffCrease * 0.14 - centerSeam * 0.13, 0.72, 1.0) };
    },
    evalBackColorAO: (mx, my) => {
      const ax = Math.abs(mx);
      const sampled = sampleWardrobeColor(mx, my, wGd.bottomMask, shortsFallbackLin, 0.06);
      const rgb = mixRgb(mixRgb(shortsFallbackLin, sampled, 0.18), [0.015, 0.025, 0.06], 0.22);
      const centerSeam = Math.exp(-Math.pow(ax / 10, 2)) * smoothstep(waistTopY - 12, crotchArchY, my);
      return { rgb, ao: clamp(0.90 - centerSeam * 0.14, 0.70, 1.0) };
    },
    evalRigAttrs: (mx, my) => evalBodyRigAttrs(mx, my),
  });
  const shortsBuilt = shortsAcc.buildGeometry();

  // ============================================================================
  // STAGE 5: FOOTWEAR CHECK (`boots` — empty if barefoot, painted sneakers if clothed)
  // ============================================================================
  const bootsAcc = new PaintFirstLayerAcc();
  const footBounds = measureRowBoundsMm(wFront, wCxPx, wFront.maxY, wMmScale, 42, undefined, -180, 180);
  if (footBounds.found && !dressedCap) {
    const midFootX = (footBounds.leftMm + footBounds.rightMm) * 0.25;
    const footSampleTop = sampleWardrobeColor(midFootX, 58, undefined, skinBaseLin);
    const footSampleMid = sampleWardrobeColor(midFootX, 34, undefined, skinBaseLin);
    const skinDistTop = Math.hypot(
      footSampleTop[0] - skinBaseLin[0],
      footSampleTop[1] - skinBaseLin[1],
      footSampleTop[2] - skinBaseLin[2],
    );
    const skinDistMid = Math.hypot(
      footSampleMid[0] - skinBaseLin[0],
      footSampleMid[1] - skinBaseLin[1],
      footSampleMid[2] - skinBaseLin[2],
    );
    if (Math.min(skinDistTop, skinDistMid) > 0.28) {
      const footMask = new Uint8Array(wFront.w * wFront.h);
      for (let py = 0; py < wFront.h; py++) {
        const my = (wFront.maxY - py) * wMmScale * alignScaleY + alignOffY;
        if (my > ankleYMm + 18) continue;
        const row = py * wFront.w;
        for (let px = 0; px < wFront.w; px++) {
          const idx = row + px;
          if (!wFront.isBg[idx]) footMask[idx] = 1;
        }
      }
      const shoeLoops = traceMaskContours(footMask, wFront.w, wFront.h, 1.0, 24).filter(
        (l) => !l.isHole && l.points.length >= 6,
      );
      for (const sl of shoeLoops.slice(0, 2)) {
        const sPoly = dedupePoly(
          smoothBodyOutlinePreservingFingers(
            sl.points.map(([px, py]): Pt2 => [(px - wCxPx) * wMmScale, (wFront.maxY - py) * wMmScale * alignScaleY + alignOffY]),
            () => false,
            2,
          ),
          2.0,
        );
        addWatertightPaintedPart(bootsAcc, {
          poly: sPoly,
          edgeTargetFn: () => 12.0,
          maxPasses: 2,
          evalZCenter: (_mx, my) => lerp(2.0, 28.0, smoothstep(ankleYMm, 18, my)),
          evalZFront: (_mx, my, sd) => (32.0 + smoothstep(ankleYMm, 26, my) * 24.0) * smoothDomeProfile(sd / 34),
          evalZBack: (_mx, my, sd) => (26.0 + smoothstep(ankleYMm - 12, 38, my) * 8.0) * smoothDomeProfile(sd / 34),
          evalFrontColorAO: (mx, my) => ({
            rgb: sampleWardrobeColor(mx, my, footMask, [0.85, 0.85, 0.88]),
            ao: clamp(1.0 - smoothstep(32, 12, my) * 0.14, 0.72, 1.0),
          }),
          evalBackColorAO: (mx, my) => ({
            rgb: mixRgb(sampleWardrobeColor(mx, my, footMask, [0.82, 0.82, 0.85]), [0.1, 0.1, 0.14], 0.15),
            ao: 0.88,
          }),
          evalRigAttrs: (mx, my) => evalBodyRigAttrs(mx, my),
        });
      }
    }
  }
  const bootsBuilt = bootsAcc.buildGeometry();

  // ============================================================================
  // STAGE 6: PAINT-FIRST SLEEK ANIME HAIR (`hair` — ZERO HELMET BALLOON, ZERO HOLES!)
  // (1. Full Skull/Forehead Base Cap + 2. Snug Rear Bob/Cascade + 3. Sleek Bangs + 4. Cheek Wisps)
  // ============================================================================
  const hairAcc = new PaintFirstLayerAcc();
  const fullHairMask = new Uint8Array(wFront.w * wFront.h);
  for (let i = 0; i < fullHairMask.length; i++) {
    if (wGd.hairMask?.[i] || wGd.hairFrontMask[i] || wGd.hairBackMask[i]) {
      fullHairMask[i] = 1;
    }
  }

  const hairStats = scanHairContiguousExtentMm(
    wFront,
    fullHairMask,
    wCxPx,
    wFront.maxY,
    wMmScale,
    alignScaleY,
    alignOffY,
    chinYMm,
    crownYMm,
    waistYMm - 240,
    185,
  );
  const rawHairBotY = clamp(hairStats.minY, waistYMm - 200, chinYMm - 12);
  const isLongCascade = rawHairBotY < shoulderYMm - 75;
  const hairTopY = isLongCascade
    ? clamp(Math.max(hairStats.maxY, crownYMm + 8), crownYMm + 6, crownYMm + 18)
    : clamp(Math.max(hairStats.maxY, crownYMm + 6), crownYMm + 5, crownYMm + 9.5);
  const hairBackBotY = isLongCascade
    ? rawHairBotY
    : clamp(rawHairBotY, chinYMm - 30, chinYMm - 12);
  const hairMaxW = isLongCascade
    ? clamp(Math.max(hairStats.maxAbsX, headRxMm + 18), headRxMm + 15, headRxMm + 34)
    : clamp(Math.max(hairStats.maxAbsX, headRxMm + 15), headRxMm + 14, headRxMm + 23);
  const bangSafeBotY = clamp(eyeYMm + eyeRadYMm * 2.48, eyeYMm + 26, crownYMm - 16);

  const evalHairColorAO = (mx: number, my: number, isBack: boolean, wavePhase: number): { rgb: RgbLin; ao: number } => {
    const baseTarget = mixRgb(hairFallbackLin, hairHiLin, isBack ? 0.12 : 0.26);
    const sampled = sampleWardrobeColor(mx, my, fullHairMask, baseTarget, 0.06);
    let rgb = mixRgb(baseTarget, sampled, 0.16);

    const crownBand = Math.exp(-Math.pow((my - lerp(eyeYMm, hairTopY, 0.52)) / 20, 2));
    const strandMod = Math.max(0, Math.sin(wavePhase)) * 0.16;
    rgb = mixRgb(rgb, hairHiLin, clamp01(crownBand * (isBack ? 0.18 : 0.45) + strandMod));

    const deepStrand = Math.max(0, -Math.sin(wavePhase)) * 0.14;
    const underNape = smoothstep(chinYMm + 16, hairBackBotY - 6, my) * (isBack ? 0.24 : 0.10);
    rgb = mixRgb(rgb, [0.03, 0.025, 0.08], clamp01(deepStrand + underNape + (isBack ? 0.10 : 0.0)));

    const ao = clamp(1.0 - deepStrand * 0.30 - underNape * 0.20, 0.74, 1.0);
    return { rgb, ao };
  };

  // Query exact remeshed skull front/back envelope within cranial span
  const evalClampedSkullFrontZ = (mx: number, my: number): number =>
    headBuilt.evalSkullFrontZ(
      clamp(mx, headCenterXMm - headRxMm * 1.06, headCenterXMm + headRxMm * 1.06),
      clamp(my, eyeYMm - 8, crownYMm + 4),
    );
  const evalClampedSkullBackZ = (mx: number, my: number): number =>
    headBuilt.evalSkullBackZ(
      clamp(mx, headCenterXMm - headRxMm * 1.06, headCenterXMm + headRxMm * 1.06),
      clamp(my, chinYMm - 4, crownYMm + 4),
    );

  // 6.1 Rounded Cranial Scalp & Temple Cap (seals full forehead + temples cleanly behind parted bangs — ZERO bald holes!)
  const capPartCenterY = clamp(lerp(bangSafeBotY, hairTopY, 0.42), bangSafeBotY + 12, hairTopY - 22);
  const capTempleBotY = eyeYMm - 2;
  const crownCapCtrl: Pt2[] = [
    [headCenterXMm, hairTopY],
    [headCenterXMm + hairMaxW * 0.58, lerp(eyeYMm, hairTopY, 0.91)],
    [headCenterXMm + hairMaxW * 0.88, lerp(eyeYMm, hairTopY, 0.64)],
    [headCenterXMm + hairMaxW * 0.96, eyeYMm + 28],
    [headCenterXMm + hairMaxW * 0.94, capTempleBotY],
    [headCenterXMm + headRxMm * 0.88, eyeYMm + 10],
    [headCenterXMm + headRxMm * 0.56, bangSafeBotY + 6],
    [headCenterXMm, capPartCenterY],
    [headCenterXMm - headRxMm * 0.56, bangSafeBotY + 6],
    [headCenterXMm - headRxMm * 0.88, eyeYMm + 10],
    [headCenterXMm - hairMaxW * 0.94, capTempleBotY],
    [headCenterXMm - hairMaxW * 0.96, eyeYMm + 28],
    [headCenterXMm - hairMaxW * 0.88, lerp(eyeYMm, hairTopY, 0.64)],
    [headCenterXMm - hairMaxW * 0.58, lerp(eyeYMm, hairTopY, 0.91)],
  ];
  const crownCapPoly = dedupePoly(sampleCatmullRom(crownCapCtrl, 3, true), 2.0);
  addWatertightConformalShell(hairAcc, {
    poly: crownCapPoly,
    edgeTargetFn: () => 10.5,
    maxPasses: 3,
    evalZCenter: (mx, my) => {
      const skF = evalClampedSkullFrontZ(mx, my);
      const skB = evalClampedSkullBackZ(mx, my);
      const ax = Math.abs(mx - headCenterXMm);
      const sidePull = smoothstep(headRxMm * 0.96, hairMaxW, ax) * 18.0;
      return (skF + skB) * 0.5 - sidePull;
    },
    evalZFront: (mx, my, sd) => {
      const skF = evalClampedSkullFrontZ(mx, my);
      const skB = evalClampedSkullBackZ(mx, my);
      const ax = Math.abs(mx - headCenterXMm);
      const sidePull = smoothstep(headRxMm * 0.96, hairMaxW, ax) * 18.0;
      const zC = (skF + skB) * 0.5 - sidePull;
      const inSkull = 1.0 - smoothstep(headRxMm * 0.95, hairMaxW, ax);
      const topArch = smoothstep(hairTopY, bangSafeBotY, my);
      const scalpOffset = lerp(6.0, 4.8, topArch);
      const targetFrontZ = skF + scalpOffset;
      const neededFront = Math.max(4.5, targetFrontZ - zC);
      return lerp(4.0 + smoothstep(0, 12, sd) * 3.5, neededFront, inSkull);
    },
    evalZBack: (mx, my, sd) => {
      const skF = evalClampedSkullFrontZ(mx, my);
      const skB = evalClampedSkullBackZ(mx, my);
      const ax = Math.abs(mx - headCenterXMm);
      const sidePull = smoothstep(headRxMm * 0.96, hairMaxW, ax) * 18.0;
      const zC = (skF + skB) * 0.5 - sidePull;
      const inSkull = 1.0 - smoothstep(headRxMm * 0.96, hairMaxW, ax);
      const neededBack = Math.max(5.5, zC - (skB - 7.5));
      return lerp(4.5 + smoothstep(0, 12, sd) * 3.5, neededBack, inSkull);
    },
    evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, mx * 0.10 + my * 0.02),
    evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, mx * 0.10 - my * 0.02),
    evalRigAttrs: () => ({}),
  });

  // 6.2 Snug Rear Bob / Cascade Hair Wrap (continuous nape hem, inward curve — ZERO balloon, ZERO nape holes!)
  const cascadeTopY = lerp(eyeYMm, hairTopY, 0.72);
  const cascadeMidY = isLongCascade ? lerp(hairBackBotY, cascadeTopY, 0.52) : lerp(chinYMm, eyeYMm, 0.12);
  const cascadeBotHalfW = isLongCascade ? hairMaxW * 1.00 : headRxMm * 0.94;
  const cascadeCtrl: Pt2[] = [
    [headCenterXMm, cascadeTopY],
    [headCenterXMm + hairMaxW * 0.86, lerp(eyeYMm, hairTopY, 0.44)],
    [headCenterXMm + hairMaxW * 0.98, eyeYMm - 12],
    [headCenterXMm + cascadeBotHalfW, cascadeMidY],
    [headCenterXMm + cascadeBotHalfW * 0.80, hairBackBotY + 12],
    [headCenterXMm + cascadeBotHalfW * 0.38, hairBackBotY],
    [headCenterXMm, hairBackBotY - 2],
    [headCenterXMm - cascadeBotHalfW * 0.38, hairBackBotY],
    [headCenterXMm - cascadeBotHalfW * 0.80, hairBackBotY + 12],
    [headCenterXMm - cascadeBotHalfW, cascadeMidY],
    [headCenterXMm - hairMaxW * 0.98, eyeYMm - 12],
    [headCenterXMm - hairMaxW * 0.86, lerp(eyeYMm, hairTopY, 0.44)],
  ];
  const cascadePoly = dedupePoly(sampleCatmullRom(cascadeCtrl, 3, true), 2.0);
  addWatertightConformalShell(hairAcc, {
    poly: cascadePoly,
    edgeTargetFn: (_mx, my) => (my > chinYMm ? 12.5 : 14.0),
    maxPasses: 3,
    evalZCenter: (mx, my) => {
      const ax = Math.abs(mx - headCenterXMm);
      const skB = evalClampedSkullBackZ(mx, my);
      const baseBackZ = my >= chinYMm - 10 ? skB - 4.5 : evalSurfaceBackZ(mx, my) - 9.5;
      const sideCurve = smoothstep(headRxMm * 0.78, hairMaxW, ax) * 22.0;
      const waveS = Math.sin(my * 0.025 + ax * 0.03) * 2.0;
      return Math.min(headMetrics.headCenterZMm - 7.0, baseBackZ + sideCurve + waveS);
    },
    evalZFront: (mx, my, sd) => {
      const ax = Math.abs(mx - headCenterXMm);
      const dome = smoothDomeProfile(sd / 30.0);
      const sideHug = smoothstep(headRxMm * 0.78, hairMaxW, ax) * smoothstep(neckYMm, eyeYMm + 15, my) * 5.0;
      return (6.0 + sideHug) * dome + 1.5;
    },
    evalZBack: (mx, my, sd) => {
      const dome = smoothDomeProfile(sd / 34.0);
      const crownFull = smoothstep(neckYMm - 10, eyeYMm + 20, my) * 5.0;
      const zC = Math.min(
        headMetrics.headCenterZMm - 7.0,
        (my >= chinYMm - 10 ? evalClampedSkullBackZ(mx, my) - 4.5 : evalSurfaceBackZ(mx, my) - 9.5) +
          smoothstep(headRxMm * 0.78, hairMaxW, Math.abs(mx - headCenterXMm)) * 22.0,
      );
      const surfB = my >= chinYMm - 10 ? evalClampedSkullBackZ(mx, my) : evalSurfaceBackZ(mx, my);
      const neededBack = Math.max(7.5, zC - (surfB - 8.5));
      return Math.max(neededBack, (9.0 + crownFull) * dome);
    },
    evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, mx * 0.08 + my * 0.015),
    evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, mx * 0.08 - my * 0.015),
    evalRigAttrs: () => ({}),
  });

  // 6.3 Feathered Parted Curtain Bangs + Cheek Framing Bob Locks (Panel 3 silhouette, lifted cleanly above eyebrows)
  const eyeOuterGuardX = Math.max(headRxMm * 0.82, eyeOffXMm + eyeRadXMm * 1.18);
  for (const side of [-1, 1] as const) {
    // Swept parted upper bangs framing brows & sealing temples cleanly without hiding eyebrows
    const bangCtrl: Pt2[] = [
      [headCenterXMm + side * 2, lerp(bangSafeBotY, hairTopY, 0.56)],
      [headCenterXMm + side * (headRxMm * 0.44), lerp(bangSafeBotY, hairTopY, 0.48)],
      [headCenterXMm + side * (headRxMm * 0.86), lerp(bangSafeBotY, hairTopY, 0.30)],
      [headCenterXMm + side * (hairMaxW * 0.94), eyeYMm + 18],
      [headCenterXMm + side * (hairMaxW * 0.95), eyeYMm + 4],
      [headCenterXMm + side * eyeOuterGuardX, eyeYMm + 6],
      [headCenterXMm + side * (headRxMm * 0.66), bangSafeBotY + 2],
      [headCenterXMm + side * (headRxMm * 0.34), bangSafeBotY + 4],
      [headCenterXMm + side * 14, bangSafeBotY + 6],
      [headCenterXMm + side * 2, lerp(bangSafeBotY, hairTopY, 0.36)],
    ];
    const bangPoly = dedupePoly(sampleCatmullRom(bangCtrl, 3, true), 1.8);
    addWatertightPaintedPart(hairAcc, {
      poly: bangPoly,
      edgeTargetFn: () => 9.5,
      maxPasses: 2,
      evalZCenter: (mx, my) => headBuilt.evalSkullFrontZ(mx, my) + 2.8,
      evalZFront: (_mx, _my, sd) => 3.8 * smoothDomeProfile(sd / 11.0),
      evalZBack: (_mx, _my, sd) => 2.6 * smoothDomeProfile(sd / 11.0),
      evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, mx * 0.12 + my * 0.03),
      evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, mx * 0.12 - my * 0.03),
      evalRigAttrs: () => ({}),
    });

    // Tapered wispy side-bang accent sleekly hugging the temple & outer cheek
    const wispCtrl: Pt2[] = [
      [headCenterXMm + side * (eyeOuterGuardX - 1), bangSafeBotY + 4],
      [headCenterXMm + side * (hairMaxW * 0.89), eyeYMm + 14],
      [headCenterXMm + side * (hairMaxW * 0.90), eyeYMm - 2],
      [headCenterXMm + side * (eyeOuterGuardX + 2), eyeYMm - 10],
      [headCenterXMm + side * eyeOuterGuardX, eyeYMm + 6],
    ];
    const wispPoly = dedupePoly(sampleCatmullRom(wispCtrl, 3, true), 1.6);
    addWatertightPaintedPart(hairAcc, {
      poly: wispPoly,
      edgeTargetFn: () => 8.5,
      maxPasses: 2,
      evalZCenter: (mx, my) => evalClampedSkullFrontZ(mx, my) + 4.5,
      evalZFront: (_mx, _my, sd) => 3.4 * smoothDomeProfile(sd / 8.0),
      evalZBack: (_mx, _my, sd) => 2.2 * smoothDomeProfile(sd / 8.0),
      evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, mx * 0.14 + my * 0.04),
      evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, mx * 0.14 - my * 0.04),
      evalRigAttrs: () => ({}),
    });

    // 6.4 Sleek Inward-Curving Bob Cheek Locks (tapered anime tips beside chin — NEVER on tank-top straps!)
    const lockTipY = clamp(hairBackBotY + (isLongCascade ? 190 : 4), neckYMm + 10, chinYMm - 4);
    const lockCtrl: Pt2[] = [
      [headCenterXMm + side * (headRxMm * 0.92), eyeYMm + 14],
      [headCenterXMm + side * (hairMaxW * 0.99), eyeYMm - 10],
      [headCenterXMm + side * (hairMaxW * 0.96), noseYMm - 10],
      [headCenterXMm + side * (headRxMm * 0.94), chinYMm + 10],
      [headCenterXMm + side * (headRxMm * 0.72), lockTipY + 8],
      [headCenterXMm + side * (headRxMm * 0.56), lockTipY],
      [headCenterXMm + side * (headRxMm * 0.66), lockTipY + 22],
      [headCenterXMm + side * (headRxMm * 0.84), noseYMm - 2],
    ];
    const lockPoly = dedupePoly(sampleCatmullRom(lockCtrl, 3, true), 1.8);
    addWatertightPaintedPart(hairAcc, {
      poly: lockPoly,
      edgeTargetFn: () => 9.5,
      maxPasses: 2,
      evalZCenter: (_mx, my) => {
        const chinCurve = smoothstep(eyeYMm, lockTipY, my) * 16.0;
        return headMetrics.headCenterZMm + 5.0 + chinCurve;
      },
      evalZFront: (_mx, my, sd) => 4.2 * lerp(0.55, 1.0, smoothstep(lockTipY, eyeYMm, my)) * smoothDomeProfile(sd / 12.0),
      evalZBack: (_mx, my, sd) => 3.5 * lerp(0.50, 1.0, smoothstep(lockTipY, eyeYMm, my)) * smoothDomeProfile(sd / 12.0),
      evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, my * 0.04),
      evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, my * 0.04),
      evalRigAttrs: () => ({}),
    });
  }

  // Slender center curtain lock dipping softly between eyebrows (clears eyes & brows cleanly)
  const midLockCtrl: Pt2[] = [
    [headCenterXMm - 5.0, lerp(bangSafeBotY, hairTopY, 0.54)],
    [headCenterXMm + 5.0, lerp(bangSafeBotY, hairTopY, 0.54)],
    [headCenterXMm + 6.2, bangSafeBotY + 3],
    [headCenterXMm + 1.0, eyeYMm + eyeRadYMm * 1.60],
    [headCenterXMm - 2.6, eyeYMm + eyeRadYMm * 1.78],
    [headCenterXMm - 6.2, bangSafeBotY + 4],
  ];
  const midLockPoly = dedupePoly(sampleCatmullRom(midLockCtrl, 3, true), 1.6);
  addWatertightPaintedPart(hairAcc, {
    poly: midLockPoly,
    edgeTargetFn: () => 8.0,
    maxPasses: 2,
    evalZCenter: (mx, my) => headBuilt.evalSkullFrontZ(mx, my) + 3.4,
    evalZFront: (_mx, _my, sd) => 3.0 * smoothDomeProfile(sd / 7.5),
    evalZBack: (_mx, _my, sd) => 2.0 * smoothDomeProfile(sd / 7.5),
    evalFrontColorAO: (mx, my) => evalHairColorAO(mx, my, false, mx * 0.14 + my * 0.03),
    evalBackColorAO: (mx, my) => evalHairColorAO(mx, my, true, mx * 0.14 - my * 0.03),
    evalRigAttrs: () => ({}),
  });

  const hairBuilt = hairAcc.buildGeometry();

  // ============================================================================
  // STAGE 7: DYNAMIC 80-BONE SKELETON & STRUCTURAL LÁPIS 3D STROKES
  // ============================================================================
  const M = 0.001;
  const toBoneM = (nx: number, ny: number, zOffMm = 0): [number, number, number] => {
    const mx = toMmX(nx);
    const my = toMmY(ny);
    return [mx * M, my * M, (evalSpineZCenter(mx, my) + zOffMm) * M];
  };

  const fMap = (
    src: CapturedImageLandmarks['fingersL'],
    signX: number,
  ): ProceduralV2BoneLayout['fingersL'] => {
    const out: ProceduralV2BoneLayout['fingersL'] = [];
    for (let i = 0; i < 5; i++) {
      const name = FINGER_NAMES[i];
      const f = src.find((x) => x.id === i) ?? src[i];
      if (f) {
        out.push({
          name,
          mcp: toBoneM(f.mcp[0], f.mcp[1], 0),
          pip: toBoneM(f.pip[0], f.pip[1], 0),
          dip: toBoneM(f.dip[0], f.dip[1], 0),
          tip: toBoneM(f.tip[0], f.tip[1], 0),
        });
      } else {
        const wr = signX < 0 ? lm.wristL : lm.wristR;
        const wx = toMmX(wr[0]);
        const wy = toMmY(wr[1]);
        const wz = evalSpineZCenter(wx, wy);
        const spread = (i - 2) * 14;
        out.push({
          name,
          mcp: [(wx + signX * 26) * M, (wy - 18 + spread * 0.4) * M, wz * M],
          pip: [(wx + signX * 42) * M, (wy - 36 + spread * 0.6) * M, wz * M],
          dip: [(wx + signX * 56) * M, (wy - 52 + spread * 0.8) * M, wz * M],
          tip: [(wx + signX * 68) * M, (wy - 66 + spread) * M, wz * M],
        });
      }
    }
    return out;
  };

  const lIsLmL = toMmX(lm.shoulderL[0]) < toMmX(lm.shoulderR[0]);
  const pickL = <T>(a: T, b: T): T => (lIsLmL ? a : b);
  const pickR = <T>(a: T, b: T): T => (lIsLmL ? b : a);

  const eyeLPos = pickL(lm.eyeL, lm.eyeR);
  const eyeRPos = pickR(lm.eyeL, lm.eyeR);
  const eyeLFrontZ = headBuilt.evalSkullFrontZ(toMmX(eyeLPos[0]), toMmY(eyeLPos[1]));
  const eyeRFrontZ = headBuilt.evalSkullFrontZ(toMmX(eyeRPos[0]), toMmY(eyeRPos[1]));
  const mouthFrontZ = headBuilt.evalSkullFrontZ(mouthXMm, mouthYMm);
  const headZ = headMetrics.headCenterZMm;

  const hipLM = toBoneM(...pickL(lm.hipL, lm.hipR));
  const hipRM = toBoneM(...pickR(lm.hipL, lm.hipR));
  const kneeLM = toBoneM(...pickL(lm.kneeL, lm.kneeR));
  const kneeRM = toBoneM(...pickR(lm.kneeL, lm.kneeR));
  const ankleLM = toBoneM(...pickL(lm.ankleL, lm.ankleR));
  const ankleRM = toBoneM(...pickR(lm.ankleL, lm.ankleR));

  const shLPos = pickL(lm.shoulderL, lm.shoulderR);
  const shRPos = pickR(lm.shoulderL, lm.shoulderR);
  const wrLPos = pickL(lm.wristL, lm.wristR);
  const wrRPos = pickR(lm.wristL, lm.wristR);
  const shLM = toBoneM(...shLPos);
  const shRM = toBoneM(...shRPos);

  const boneLayout: ProceduralV2BoneLayout = {
    hips: [0, pelvisYMm * M, evalSpineZCenter(0, pelvisYMm) * M],
    pelvisCenter: [0, (pelvisYMm - 20) * M, evalSpineZCenter(0, pelvisYMm - 20) * M],
    spine: [0, waistYMm * M, evalSpineZCenter(0, waistYMm) * M],
    spine1: [0, lerp(waistYMm, bustYMm, 0.55) * M, evalSpineZCenter(0, lerp(waistYMm, bustYMm, 0.55)) * M],
    chest: [0, shoulderYMm * M, evalSpineZCenter(0, shoulderYMm) * M],
    neck: [0, neckYMm * M, evalSpineZCenter(0, neckYMm) * M],
    head: [headCenterXMm * M, lerp(chinYMm, eyeYMm, 0.35) * M, headZ * M],
    jaw: [headCenterXMm * M, lerp(chinYMm, mouthYMm, 0.45) * M, (headZ + 26) * M],
    eyeL: [toMmX(eyeLPos[0]) * M, toMmY(eyeLPos[1]) * M, (eyeLFrontZ - 4) * M],
    eyeR: [toMmX(eyeRPos[0]) * M, toMmY(eyeRPos[1]) * M, (eyeRFrontZ - 4) * M],
    eyelidUpL: [toMmX(eyeLPos[0]) * M, (toMmY(eyeLPos[1]) + eyeRadYMm * 0.9) * M, (eyeLFrontZ + 3) * M],
    eyelidUpR: [toMmX(eyeRPos[0]) * M, (toMmY(eyeRPos[1]) + eyeRadYMm * 0.9) * M, (eyeRFrontZ + 3) * M],
    eyelidLoL: [toMmX(eyeLPos[0]) * M, (toMmY(eyeLPos[1]) - eyeRadYMm * 0.85) * M, (eyeLFrontZ + 2) * M],
    eyelidLoR: [toMmX(eyeRPos[0]) * M, (toMmY(eyeRPos[1]) - eyeRadYMm * 0.85) * M, (eyeRFrontZ + 2) * M],
    upperLip: [mouthXMm * M, (mouthYMm + 1.5) * M, (mouthFrontZ + 2) * M],
    lowerLip: [mouthXMm * M, (mouthYMm - 3.0) * M, (mouthFrontZ + 2) * M],
    mouthCornerL: [(mouthXMm - mouthHalfWMm * 0.95) * M, mouthYMm * M, (mouthFrontZ + 1.5) * M],
    mouthCornerR: [(mouthXMm + mouthHalfWMm * 0.95) * M, mouthYMm * M, (mouthFrontZ + 1.5) * M],
    crown: [headCenterXMm * M, crownYMm * M, headZ * M],
    hairBackMid: [headCenterXMm * M, lerp(hairBackBotY, eyeYMm, 0.48) * M, (headBuilt.evalSkullBackZ(0, eyeYMm) - 18) * M],
    hairBackTip: [headCenterXMm * M, hairBackBotY * M, (evalSurfaceBackZ(0, hairBackBotY) - 22) * M],
    clavicleL: [shLM[0] * 0.35, shLM[1] - 0.012, shLM[2]],
    clavicleR: [shRM[0] * 0.35, shRM[1] - 0.012, shRM[2]],
    shoulderL: shLM,
    shoulderR: shRM,
    elbowL: toBoneM(...pickL(lm.elbowL, lm.elbowR)),
    elbowR: toBoneM(...pickR(lm.elbowL, lm.elbowR)),
    wristL: toBoneM(...wrLPos),
    wristR: toBoneM(...wrRPos),
    fingersL: fMap(pickL(lm.fingersL, lm.fingersR), -1),
    fingersR: fMap(pickR(lm.fingersL, lm.fingersR), 1),
    thighL: hipLM,
    thighR: hipRM,
    shinL: kneeLM,
    shinR: kneeRM,
    footL: ankleLM,
    footR: ankleRM,
    heelL: [ankleLM[0], 0.024, ankleLM[2] - 0.026],
    heelR: [ankleRM[0], 0.024, ankleRM[2] - 0.026],
    toeBaseL: [ankleLM[0], 0.024, ankleLM[2] + 0.036],
    toeBaseR: [ankleRM[0], 0.024, ankleRM[2] + 0.036],
  };

  // Structural facial, hair & garment contour strokes in mm for Lápis 3D
  const structuralStrokes: ProceduralV2PencilStroke[] = [
    {
      id: 'face_brow_l',
      group: 'pose1_face',
      weight: 0.9,
      points: [
        [headCenterXMm - eyeOffXMm - 14, eyeYMm + 18],
        [headCenterXMm - eyeOffXMm, eyeYMm + 22],
        [headCenterXMm - eyeOffXMm + 16, eyeYMm + 18],
      ],
    },
    {
      id: 'face_brow_r',
      group: 'pose1_face',
      weight: 0.9,
      points: [
        [headCenterXMm + eyeOffXMm - 16, eyeYMm + 18],
        [headCenterXMm + eyeOffXMm, eyeYMm + 22],
        [headCenterXMm + eyeOffXMm + 14, eyeYMm + 18],
      ],
    },
    {
      id: 'face_smile_ds',
      group: 'pose1_face',
      weight: 1.0,
      points: [
        [mouthXMm - mouthHalfWMm, mouthYMm + 0.5],
        [mouthXMm - mouthHalfWMm * 0.45, mouthYMm - 1.2],
        [mouthXMm, mouthYMm - 1.6],
        [mouthXMm + mouthHalfWMm * 0.45, mouthYMm - 1.2],
        [mouthXMm + mouthHalfWMm, mouthYMm + 0.5],
      ],
    },
    {
      id: 'face_jaw_ds',
      group: 'pose1_face',
      weight: 0.85,
      points: [
        [headCenterXMm - headRxMm * 0.86, eyeYMm - 12],
        [headCenterXMm - headRxMm * 0.60, lerp(chinYMm, mouthYMm, 0.3)],
        [headCenterXMm, chinYMm],
        [headCenterXMm + headRxMm * 0.60, lerp(chinYMm, mouthYMm, 0.3)],
        [headCenterXMm + headRxMm * 0.86, eyeYMm - 12],
      ],
    },
    {
      id: 'tube_top_neckline',
      group: 'pose1_outfit',
      weight: 0.8,
      points: [
        [-45, lerp(scoopY, topShoulderY, 0.55)],
        [-22, scoopY + 6],
        [0, scoopY],
        [22, scoopY + 6],
        [45, lerp(scoopY, topShoulderY, 0.55)],
      ],
    },
    {
      id: 'shorts_waist',
      group: 'pose1_outfit',
      weight: 0.8,
      points: [
        [-waistBandW * 0.9, waistTopY - 4],
        [0, waistTopY],
        [waistBandW * 0.9, waistTopY - 4],
      ],
    },
    {
      id: 'hair_crown_arc',
      group: 'pose1_hair',
      weight: 0.85,
      points: [
        [headCenterXMm - hairMaxW * 0.90, eyeYMm + 18],
        [headCenterXMm - hairMaxW * 0.72, lerp(eyeYMm, hairTopY, 0.76)],
        [headCenterXMm, hairTopY - 2],
        [headCenterXMm + hairMaxW * 0.72, lerp(eyeYMm, hairTopY, 0.76)],
        [headCenterXMm + hairMaxW * 0.90, eyeYMm + 18],
      ],
    },
    {
      id: 'hair_bang_l',
      group: 'pose1_hair',
      weight: 0.85,
      points: [
        [headCenterXMm - 4, lerp(bangSafeBotY, hairTopY, 0.48)],
        [headCenterXMm - headRxMm * 0.44, bangSafeBotY + 3],
        [headCenterXMm - headRxMm * 0.84, eyeYMm - 4],
      ],
    },
    {
      id: 'hair_bang_r',
      group: 'pose1_hair',
      weight: 0.85,
      points: [
        [headCenterXMm + 4, lerp(bangSafeBotY, hairTopY, 0.48)],
        [headCenterXMm + headRxMm * 0.44, bangSafeBotY + 3],
        [headCenterXMm + headRxMm * 0.84, eyeYMm - 4],
      ],
    },
    {
      id: 'hair_bob_l',
      group: 'pose1_hair',
      weight: 0.8,
      points: [
        [headCenterXMm - hairMaxW * 0.95, eyeYMm - 2],
        [headCenterXMm - hairMaxW * 0.92, noseYMm - 10],
        [headCenterXMm - headRxMm * 0.76, hairBackBotY + 8],
      ],
    },
    {
      id: 'hair_bob_r',
      group: 'pose1_hair',
      weight: 0.8,
      points: [
        [headCenterXMm + hairMaxW * 0.95, eyeYMm - 2],
        [headCenterXMm + hairMaxW * 0.92, noseYMm - 10],
        [headCenterXMm + headRxMm * 0.76, hairBackBotY + 8],
      ],
    },
  ];

  return {
    layerMeshes: {
      headFace: headBuilt.geometry,
      bodySkin: bodyBuilt.geometry,
      topOutfit: topBuilt.geometry,
      skirtOutfit: shortsBuilt.geometry,
      boots: bootsBuilt.geometry,
      hair: hairBuilt.geometry,
    },
    boneLayout,
    armsRaisedVPose: capture.armsRaisedVPose,
    structuralStrokes,
    targetHeightMm: targetHMm,
    floorPy: maxY,
    centerX: cxPx,
    fgHeightPx: fgH,
    wardrobeTransform: { scaleY: alignScaleY, offsetY: alignOffY },
    stats: {
      openBoundaryEdges: {
        headFace: headBuilt.openEdges,
        bodySkin: bodyBuilt.openEdges,
        topOutfit: topBuilt.openEdges,
        skirtOutfit: shortsBuilt.openEdges,
        boots: bootsBuilt.openEdges,
        hair: hairBuilt.openEdges,
      },
    },
  };
}
