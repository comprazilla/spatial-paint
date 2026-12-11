import * as THREE from 'three';
import {
  fastSignedDist,
  triangulateContinuousPolygon,
  type Pt2,
} from '../engine/mayaOilBrushPainting';
import { traceMaskContours } from './referenceCapture3D';
import type {
  BuiltPlaygroundCharacter,
  CapturedFingerLandmark,
  CapturedImageLandmarks,
  CapturedViewGrid,
  CharacterDNA,
  MeasuredCharacterLandmarks,
  ReferenceCaptureResult,
} from './types';

type Vec3 = [number, number, number];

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

function parseHexRgb255(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return fallback;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return [r, g, b];
}

/**
 * Natural sculpted anatomical bevel profile (NOT a vertical-tangent cushion swell!).
 * Rises smoothly from 0 at the silhouette into cleaner anatomical planes across the interior.
 */
function sculptedAnatomicalProfile(u01: number): number {
  const u = clamp01(u01);
  return Math.pow(u, 0.72) * (1.10 - 0.10 * u);
}

function sampleMaxDogWindow(
  dogField: Float32Array | undefined,
  w: number,
  h: number,
  pxX: number,
  pxY: number
): number {
  if (!dogField) return 0;
  const cx = clamp(Math.round(pxX), 1, w - 2);
  const cy = clamp(Math.round(pxY), 1, h - 2);
  let mx = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const row = (cy + dy) * w;
    for (let dx = -1; dx <= 1; dx++) {
      const v = dogField[row + cx + dx];
      if (v > mx) mx = v;
    }
  }
  return mx;
}

function sampleFieldBilinear(
  field: Float32Array | undefined,
  w: number,
  h: number,
  pxX: number,
  pxY: number
): number {
  if (!field) return 0;
  const x = clamp(pxX, 0, w - 1.001);
  const y = clamp(pxY, 0, h - 1.001);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const v00 = field[y0 * w + x0];
  const v10 = field[y0 * w + x1];
  const v01 = field[y1 * w + x0];
  const v11 = field[y1 * w + x1];
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

/**
 * REAL 90° SIDE PROFILE Z-CURVE EXTRACTOR
 * Reads Panel 2 (`capture.views.side`) pixel-by-pixel from feet (`v=0`) to crown (`v=1`)
 * and extracts true anatomical front (+Z) and back (-Z) depth profiles in meters.
 */
interface SideViewZProfile {
  hasRealSide: boolean;
  sample: (yMeters: number) => {
    zFront: number;
    zBack: number;
    zCenter: number;
    halfFront: number;
    halfBack: number;
  };
}

function extractSideViewZProfile(
  side: CapturedViewGrid | undefined,
  targetH: number
): SideViewZProfile {
  if (!side || side.maxY <= side.minY + 16) {
    return {
      hasRealSide: false,
      sample: () => ({
        zFront: 0.045,
        zBack: -0.045,
        zCenter: 0,
        halfFront: 0.045,
        halfBack: 0.045,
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
    const v = k / (N - 1); // 0 = feet (maxY), 1 = crown (minY)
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

  // Fill any tiny empty edge bands from nearest valid band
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
        zFront: 0.045,
        zBack: -0.045,
        zCenter: 0,
        halfFront: 0.045,
        halfBack: 0.045,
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

  // Determine vertical balance axis (median of torso/pelvis centerline v = 0.42..0.72)
  const mids: number[] = [];
  for (let k = Math.floor(N * 0.42); k <= Math.floor(N * 0.72); k++) {
    if (valid[k]) mids.push((xMins[k] + xMaxs[k]) * 0.5);
  }
  mids.sort((a, b) => a - b);
  const sideAxisX = mids.length > 0 ? mids[Math.floor(mids.length * 0.5)] : (side.minX + side.maxX) * 0.5;

  // Detect facing direction from foot protrusion at bottom (v = 0.01..0.06):
  // Toes extend further from axis than heel! If foot extends toward smaller X -> faces LEFT (+Z = sideAxisX - x).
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
  const metersPerPx = targetH / fgH;

  for (let k = 0; k < N; k++) {
    const fRaw = facesLeft ? (sideAxisX - xMins[k]) * metersPerPx : (xMaxs[k] - sideAxisX) * metersPerPx;
    const bRaw = facesLeft ? (sideAxisX - xMaxs[k]) * metersPerPx : (xMins[k] - sideAxisX) * metersPerPx;
    frontZ[k] = clamp(fRaw, -0.02, 0.165);
    backZ[k] = clamp(bRaw, -0.165, 0.02);
    // Ensure positive front-to-back thickness everywhere
    if (frontZ[k] - backZ[k] < 0.022) {
      const mid = (frontZ[k] + backZ[k]) * 0.5;
      frontZ[k] = mid + 0.011;
      backZ[k] = mid - 0.011;
    }
  }

  // 3-pass gentle smoothing to eliminate single-pixel staircasing while preserving nose/bust/glutes/toes!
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
    sample: (yMeters: number) => {
      const v = clamp01(yMeters / Math.max(0.5, targetH));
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
        halfFront: Math.max(0.010, zF - zC),
        halfBack: Math.max(0.010, zC - zB),
      };
    },
  };
}

function computeSmoothAreaNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const norms = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    norms[a] += nx; norms[a + 1] += ny; norms[a + 2] += nz;
    norms[b] += nx; norms[b + 1] += ny; norms[b + 2] += nz;
    norms[c] += nx; norms[c + 1] += ny; norms[c + 2] += nz;
  }
  for (let i = 0; i < norms.length; i += 3) {
    const len = Math.hypot(norms[i], norms[i + 1], norms[i + 2]);
    if (len > 1e-7) {
      norms[i] /= len;
      norms[i + 1] /= len;
      norms[i + 2] /= len;
    } else {
      norms[i] = 0;
      norms[i + 1] = 0;
      norms[i + 2] = 1;
    }
  }
  return norms;
}

type PolyDistIndex = ReturnType<typeof triangulateContinuousPolygon>['idx'];

interface BodyMoldSurface360 {
  evalSignedDistMm: (mx: number, my: number) => number;
  evalZCenter: (mx: number, my: number) => number;
  evalZFront: (mx: number, my: number) => number;
  evalZBack: (mx: number, my: number) => number;
}

interface WatertightMoldSpec {
  mask: Uint8Array;
  simplifyEps: number;
  minAreaPx: number;
  maxLoops: number;
  baseEdgeWorldMm: number;
  dogFineEdgeWorldMm: number;
  maxPasses: number;
  evalEdgeOverride?: (mx: number, my: number, currentTarget: number) => number;
  evalSurface: (
    mx: number,
    my: number,
    sd: number,
    maxSd: number,
    isBoundary: boolean
  ) => { zCenter: number; zFront: number; zBack: number };
  recordBodyIndex?: boolean;
  /** Tight lateral wrap expansion (mm) on rim vertices for separated clothes/hair */
  rimExpandMm?: number;
  contourSmoothPasses?: number;
  meshSmoothPasses?: number;
  /** When true, splits UV seam along boundary while keeping welded positions & smooth normals */
  splitFrontBackUvAtlas?: boolean;
  /** Optional world-space Y/X offset in mm to align dressed Panel 3 onto bald Panel 1 */
  alignOffsetMm?: [number, number];
  alignScaleXY?: [number, number];
}

interface WatertightBuiltMesh {
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  triangleCount: number;
  primaryIdx: PolyDistIndex | null;
  primaryMaxSd: number;
}

/**
 * Shrink-free Laplacian contour smoother (removes 2D pixel staircases while keeping jawline & fingers crisp).
 */
function smoothClosedPolyline(pts: Pt2[], passes = 3): Pt2[] {
  const n = pts.length;
  if (n < 6 || passes <= 0) return pts;
  let cur: Pt2[] = pts.map(([x, y]) => [x, y]);
  const step = (factor: number) => {
    const next: Pt2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const self = cur[i];
      const nxt = cur[(i + 1) % n];
      const ax = (prev[0] + nxt[0]) * 0.5;
      const ay = (prev[1] + nxt[1]) * 0.5;
      next[i] = [self[0] + (ax - self[0]) * factor, self[1] + (ay - self[1]) * factor];
    }
    cur = next;
  };
  for (let p = 0; p < passes; p++) {
    step(0.40);
    step(-0.37);
  }
  return cur;
}

/**
 * Shrink-free 3D Taubin smoothing on a welded watertight mesh:
 * removes surface lumps and softens silhouette transitions without shrinking volume.
 */
function taubinSmoothWatertightMesh(
  pos: Float32Array,
  idx: Uint32Array,
  passes = 3,
  lambda = 0.28
): void {
  const vCount = pos.length / 3;
  if (vCount < 4 || passes <= 0) return;

  const nbrs: number[][] = Array.from({ length: vCount }, () => []);
  const addEdge = (a: number, b: number) => {
    const la = nbrs[a];
    if (!la.includes(b)) la.push(b);
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    addEdge(a, b); addEdge(b, a);
    addEdge(b, c); addEdge(c, b);
    addEdge(c, a); addEdge(a, c);
  }

  const tmp = new Float32Array(pos.length);
  const applyStep = (factor: number) => {
    for (let i = 0; i < vCount; i++) {
      const list = nbrs[i];
      const i3 = i * 3;
      if (list.length === 0) {
        tmp[i3] = pos[i3];
        tmp[i3 + 1] = pos[i3 + 1];
        tmp[i3 + 2] = pos[i3 + 2];
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < list.length; k++) {
        const j3 = list[k] * 3;
        ax += pos[j3];
        ay += pos[j3 + 1];
        az += pos[j3 + 2];
      }
      const inv = 1 / list.length;
      tmp[i3] = pos[i3] + (ax * inv - pos[i3]) * factor;
      tmp[i3 + 1] = pos[i3 + 1] + (ay * inv - pos[i3 + 1]) * factor;
      tmp[i3 + 2] = pos[i3 + 2] + (az * inv - pos[i3 + 2]) * factor;
    }
    pos.set(tmp);
  };

  for (let p = 0; p < passes; p++) {
    applyStep(lambda);
    applyStep(-lambda * 0.94);
  }
}

/**
 * WATERTIGHT 360° CONTINUOUS MESH BUILDER WITH CLEAN FRONT|BACK UV ATLAS SEAM
 */
function buildWatertight360Shell(
  front: CapturedViewGrid,
  lm: CapturedImageLandmarks,
  dogField: Float32Array | undefined,
  targetH: number,
  spec: WatertightMoldSpec
): WatertightBuiltMesh {
  const { w, h, maxY, minY } = front;
  const fgH = Math.max(1, maxY - minY);
  const cxPx = lm.centerX * w;
  const mmScale = (targetH * 1000) / fgH;
  const mPerMm = 0.001;
  const [offX, offY] = spec.alignOffsetMm ?? [0, 0];
  const [scX, scY] = spec.alignScaleXY ?? [1, 1];

  const pxToMm = (px: number, py: number): Pt2 => [
    (px - cxPx) * mmScale * scX + offX,
    (maxY - py) * mmScale * scY + offY,
  ];
  const mmToPx = (mx: number, my: number): [number, number] => [
    cxPx + (mx - offX) / (mmScale * scX || 1),
    maxY - (my - offY) / (mmScale * scY || 1),
  ];

  const rawLoops = traceMaskContours(spec.mask, w, h, spec.simplifyEps, spec.minAreaPx);
  const outerLoops = rawLoops.filter((lp) => !lp.isHole).slice(0, spec.maxLoops);

  const weldedPos: number[] = [];
  const weldedUvBase: Array<[number, number]> = [];
  const weldedIndices: number[] = [];
  const frontTrisWelded: Array<[number, number, number]> = [];
  const backTrisWelded: Array<[number, number, number]> = [];

  let primaryIdx: PolyDistIndex | null = null;
  let primaryMaxSd = 48;

  for (const loop of outerLoops) {
    if (loop.points.length < 6) continue;
    const rawPolyMm: Pt2[] = loop.points.map(([px, py]) => pxToMm(px, py));
    const polyMm = smoothClosedPolyline(rawPolyMm, spec.contourSmoothPasses ?? 3);

    const edgeTargetFn = (mx: number, my: number): number => {
      const [px, py] = mmToPx(mx, my);
      const dog = sampleMaxDogWindow(dogField, w, h, px, py);
      let target = lerp(spec.baseEdgeWorldMm, spec.dogFineEdgeWorldMm, smoothstep(0.18, 0.58, dog));
      if (spec.evalEdgeOverride) {
        target = spec.evalEdgeOverride(mx, my, target);
      }
      return target;
    };

    const { verts, indices: tri2D, idx, isBoundaryVert } = triangulateContinuousPolygon(
      polyMm,
      edgeTargetFn,
      spec.maxPasses
    );
    if (verts.length < 3 || tri2D.length < 3) continue;

    let maxSd = 14;
    const sds = new Float32Array(verts.length);
    for (let i = 0; i < verts.length; i++) {
      if (isBoundaryVert[i]) {
        sds[i] = 0;
      } else {
        const sd = Math.max(0, fastSignedDist(verts[i][0], verts[i][1], idx));
        sds[i] = sd;
        if (sd > maxSd) maxSd = sd;
      }
    }

    if (spec.recordBodyIndex && !primaryIdx) {
      primaryIdx = idx;
      primaryMaxSd = maxSd;
    }

    const frontMap = new Int32Array(verts.length);
    const backMap = new Int32Array(verts.length);
    const rimExp = spec.rimExpandMm ?? 0;

    for (let i = 0; i < verts.length; i++) {
      const [mx, my] = verts[i];
      const [px, py] = mmToPx(mx, my);
      const bnd = isBoundaryVert[i];
      const sd = sds[i];
      const surf = spec.evalSurface(mx, my, sd, maxSd, bnd);
      const uImg = clamp01(px / Math.max(1, w - 1));
      const vImg = clamp01(py / Math.max(1, h - 1));

      if (bnd) {
        const vId = weldedPos.length / 3;
        frontMap[i] = vId;
        backMap[i] = vId;
        const outX = rimExp > 0 && Math.abs(mx) > 12 ? mx + Math.sign(mx) * rimExp : mx;
        weldedPos.push(outX * mPerMm, my * mPerMm, surf.zCenter);
        weldedUvBase.push([uImg, vImg]);
      } else {
        const nearRimFactor = rimExp > 0 ? Math.max(0, 1 - sd / 26) : 0;
        const intX =
          nearRimFactor > 0 && Math.abs(mx) > 14
            ? mx + Math.sign(mx) * rimExp * nearRimFactor * 0.65
            : mx;

        const fId = weldedPos.length / 3;
        frontMap[i] = fId;
        weldedPos.push(intX * mPerMm, my * mPerMm, surf.zFront);
        weldedUvBase.push([uImg, vImg]);

        const bId = weldedPos.length / 3;
        backMap[i] = bId;
        weldedPos.push(intX * mPerMm, my * mPerMm, surf.zBack);
        weldedUvBase.push([uImg, vImg]);
      }
    }

    for (let t = 0; t < tri2D.length; t += 3) {
      const a = tri2D[t];
      const b = tri2D[t + 1];
      const c = tri2D[t + 2];
      const fa = frontMap[a], fb = frontMap[b], fc = frontMap[c];
      const ba = backMap[a], bb = backMap[b], bc = backMap[c];
      weldedIndices.push(fa, fb, fc, ba, bc, bb);
      frontTrisWelded.push([fa, fb, fc]);
      backTrisWelded.push([ba, bc, bb]);
    }
  }

  const weldedPosArr = new Float32Array(weldedPos);
  const weldedIdxArr = new Uint32Array(weldedIndices);
  taubinSmoothWatertightMesh(weldedPosArr, weldedIdxArr, spec.meshSmoothPasses ?? 3, 0.28);
  const weldedNormArr = computeSmoothAreaNormals(weldedPosArr, weldedIdxArr);

  const useAtlas = spec.splitFrontBackUvAtlas !== false;
  const wVertCount = weldedPosArr.length / 3;
  const finalPos: number[] = [];
  const finalNorm: number[] = [];
  const finalUv: number[] = [];
  const finalSkinIdx: number[] = [];
  const finalSkinW: number[] = [];
  const finalIdx: number[] = [];

  const frontOutMap = new Int32Array(wVertCount).fill(-1);
  const backOutMap = new Int32Array(wVertCount).fill(-1);

  const emitVertex = (wId: number, isBack: boolean): number => {
    const map = isBack ? backOutMap : frontOutMap;
    if (map[wId] >= 0) return map[wId];
    const outId = finalPos.length / 3;
    map[wId] = outId;
    const i3 = wId * 3;
    finalPos.push(weldedPosArr[i3], weldedPosArr[i3 + 1], weldedPosArr[i3 + 2]);
    finalNorm.push(weldedNormArr[i3], weldedNormArr[i3 + 1], weldedNormArr[i3 + 2]);
    const [uBase, vBase] = weldedUvBase[wId];
    const uFinal = useAtlas
      ? isBack
        ? 0.502 + uBase * 0.496
        : 0.002 + uBase * 0.496
      : uBase;
    finalUv.push(uFinal, vBase);
    finalSkinIdx.push(0, 0, 0, 0);
    finalSkinW.push(1, 0, 0, 0);
    return outId;
  };

  for (const [a, b, c] of frontTrisWelded) {
    finalIdx.push(emitVertex(a, false), emitVertex(b, false), emitVertex(c, false));
  }
  for (const [a, b, c] of backTrisWelded) {
    finalIdx.push(emitVertex(a, true), emitVertex(b, true), emitVertex(c, true));
  }

  const posArr = new Float32Array(finalPos);
  const normArr = new Float32Array(finalNorm);
  const uvArr = new Float32Array(finalUv);
  const idxArr = new Uint32Array(finalIdx);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(finalSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(finalSkinW, 4));
  geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  return {
    geometry: geo,
    vertexCount: posArr.length / 3,
    triangleCount: idxArr.length / 3,
    primaryIdx,
    primaryMaxSd,
  };
}

/**
 * HIGH-RESOLUTION UV PROJECTION ATLAS WITH MASK-AWARE EDGE INPAINTING + BACK SYNTHESIS
 */
function buildProjectedLayerAtlasTexture(
  front: CapturedViewGrid,
  lm: CapturedImageLandmarks,
  sourceMask: Uint8Array,
  fillBaseRgb: [number, number, number],
  layerKind: 'body' | 'top' | 'shorts' | 'hair',
  highlightRgb?: [number, number, number]
): THREE.DataTexture {
  const { w, h, rgba } = front;
  const atlasW = w * 2;
  const data = new Uint8Array(atlasW * h * 4);

  const fR = new Float32Array(w * h);
  const fG = new Float32Array(w * h);
  const fB = new Float32Array(w * h);
  const known = new Uint8Array(w * h);

  const isBg = front.isBg;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (!sourceMask[idx] || isBg[idx]) continue;
      const touchesOutside =
        x <= 0 ||
        x >= w - 1 ||
        y <= 0 ||
        y >= h - 1 ||
        isBg[idx - 1] ||
        isBg[idx + 1] ||
        isBg[idx - w] ||
        isBg[idx + w] ||
        (layerKind !== 'body' &&
          (!sourceMask[idx - 1] || !sourceMask[idx + 1] || !sourceMask[idx - w] || !sourceMask[idx + w]));
      if (touchesOutside && layerKind !== 'body') continue;

      const i4 = idx * 4;
      fR[idx] = rgba[i4];
      fG[idx] = rgba[i4 + 1];
      fB[idx] = rgba[i4 + 2];
      known[idx] = 1;
    }
  }

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (!sourceMask[idx] || isBg[idx] || known[idx]) continue;
      const hasKnownNbr =
        (x > 0 && known[idx - 1]) ||
        (x < w - 1 && known[idx + 1]) ||
        (y > 0 && known[idx - w]) ||
        (y < h - 1 && known[idx + w]);
      if (!hasKnownNbr) {
        const i4 = idx * 4;
        fR[idx] = rgba[i4];
        fG[idx] = rgba[i4 + 1];
        fB[idx] = rgba[i4 + 2];
        known[idx] = 1;
      }
    }
  }

  const nextKnown = new Uint8Array(w * h);
  const nextR = new Float32Array(w * h);
  const nextG = new Float32Array(w * h);
  const nextB = new Float32Array(w * h);
  const dilatePasses = layerKind === 'body' ? 28 : 18;

  for (let pass = 0; pass < dilatePasses; pass++) {
    nextKnown.set(known);
    nextR.set(fR);
    nextG.set(fG);
    nextB.set(fB);
    const pullBase = layerKind === 'body' && pass >= 4 ? 0.14 : 0.0;

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (known[idx]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        const n0 = idx - 1, n1 = idx + 1, n2 = idx - w, n3 = idx + w;
        if (known[n0]) { sr += fR[n0]; sg += fG[n0]; sb += fB[n0]; cnt++; }
        if (known[n1]) { sr += fR[n1]; sg += fG[n1]; sb += fB[n1]; cnt++; }
        if (known[n2]) { sr += fR[n2]; sg += fG[n2]; sb += fB[n2]; cnt++; }
        if (known[n3]) { sr += fR[n3]; sg += fG[n3]; sb += fB[n3]; cnt++; }
        if (cnt > 0) {
          const inv = 1 / cnt;
          nextR[idx] = lerp(sr * inv, fillBaseRgb[0], pullBase);
          nextG[idx] = lerp(sg * inv, fillBaseRgb[1], pullBase);
          nextB[idx] = lerp(sb * inv, fillBaseRgb[2], pullBase);
          nextKnown[idx] = 1;
        }
      }
    }
    known.set(nextKnown);
    fR.set(nextR);
    fG.set(nextG);
    fB.set(nextB);
  }

  for (let i = 0; i < w * h; i++) {
    if (!known[i]) {
      fR[i] = fillBaseRgb[0];
      fG[i] = fillBaseRgb[1];
      fB[i] = fillBaseRgb[2];
    }
  }

  const rowAvgR = new Float32Array(h).fill(fillBaseRgb[0]);
  const rowAvgG = new Float32Array(h).fill(fillBaseRgb[1]);
  const rowAvgB = new Float32Array(h).fill(fillBaseRgb[2]);
  for (let y = 0; y < h; y++) {
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (sourceMask[idx] && !isBg[idx]) {
        const i4 = idx * 4;
        sr += rgba[i4];
        sg += rgba[i4 + 1];
        sb += rgba[i4 + 2];
        cnt++;
      }
    }
    if (cnt >= 4) {
      rowAvgR[y] = lerp(fillBaseRgb[0], sr / cnt, 0.55);
      rowAvgG[y] = lerp(fillBaseRgb[1], sg / cnt, 0.55);
      rowAvgB[y] = lerp(fillBaseRgb[2], sb / cnt, 0.55);
    }
  }

  const cxPx = lm.centerX * w;
  const fgH = Math.max(1, front.maxY - front.minY);
  const crownPxY = lm.crownY * h;
  const hiRgb = highlightRgb ?? [
    Math.min(255, fillBaseRgb[0] + 34),
    Math.min(255, fillBaseRgb[1] + 32),
    Math.min(255, fillBaseRgb[2] + 38),
  ];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const atlasRow = y * atlasW;
    const nyFg = (y - front.minY) / fgH;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const oF = (atlasRow + x) * 4;
      data[oF] = clamp(Math.round(fR[idx]), 0, 255);
      data[oF + 1] = clamp(Math.round(fG[idx]), 0, 255);
      data[oF + 2] = clamp(Math.round(fB[idx]), 0, 255);
      data[oF + 3] = 255;

      let br = fillBaseRgb[0];
      let bg = fillBaseRgb[1];
      let bb = fillBaseRgb[2];
      const dxNorm = (x - cxPx) / Math.max(20, fgH * 0.14);

      if (layerKind === 'body') {
        const spineShade =
          1 -
          Math.exp(-dxNorm * dxNorm * 18) *
            0.045 *
            smoothstep(0.18, 0.28, nyFg) *
            (1 - smoothstep(0.45, 0.56, nyFg));
        const edgeWarmth = 1 - clamp01(Math.abs(dxNorm) * 0.45) * 0.03;
        br = fillBaseRgb[0] * spineShade * edgeWarmth;
        bg = fillBaseRgb[1] * spineShade * edgeWarmth * 0.992;
        bb = fillBaseRgb[2] * spineShade * edgeWarmth * 0.985;
      } else if (layerKind === 'top') {
        const shade = 0.96 - clamp01(Math.abs(dxNorm) * 0.5) * 0.08;
        br = rowAvgR[y] * shade;
        bg = rowAvgG[y] * shade;
        bb = rowAvgB[y] * shade;
      } else if (layerKind === 'shorts') {
        const seam = 1 - Math.exp(-dxNorm * dxNorm * 45) * 0.10;
        const sideShade = 0.96 - clamp01(Math.abs(dxNorm) * 0.45) * 0.08;
        br = rowAvgR[y] * seam * sideShade;
        bg = rowAvgG[y] * seam * sideShade;
        bb = rowAvgB[y] * seam * sideShade;
      } else if (layerKind === 'hair') {
        const strandWave = Math.sin(x * 0.42 + Math.sin(y * 0.06) * 1.4) * 0.5 + 0.5;
        const crownBandY = crownPxY + fgH * 0.062 + dxNorm * dxNorm * fgH * 0.014;
        const halo =
          Math.exp(-Math.pow((y - crownBandY) / Math.max(4, fgH * 0.015), 2)) *
          (0.45 + 0.55 * strandWave);
        const napeDark = 1 - smoothstep(0.14, 0.24, nyFg) * 0.14;
        const strandTint = (0.93 + strandWave * 0.10) * napeDark;
        br = lerp(rowAvgR[y] * strandTint, hiRgb[0], halo * 0.55);
        bg = lerp(rowAvgG[y] * strandTint, hiRgb[1], halo * 0.55);
        bb = lerp(rowAvgB[y] * strandTint, hiRgb[2], halo * 0.55);
      }

      const oB = (atlasRow + w + x) * 4;
      data[oB] = clamp(Math.round(br), 0, 255);
      data[oB + 1] = clamp(Math.round(bg), 0, 255);
      data[oB + 2] = clamp(Math.round(bb), 0, 255);
      data[oB + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, atlasW, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

function createSoftSssSkinMaterial(map: THREE.DataTexture): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color('#ffffff'),
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.26,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#ffdfd2'),
    clearcoat: 0.08,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.34,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 sssViewDir = normalize(vViewPosition);
      vec3 sssNorm = normalize(normal);
      float sssFresnel = pow(1.0 - max(dot(sssNorm, sssViewDir), 0.0), 2.4);
      vec3 warmSss = vec3(1.0, 0.58, 0.46);
      gl_FragColor.rgb += diffuseColor.rgb * warmSss * (0.045 + sssFresnel * 0.09);
      #include <dithering_fragment>
      `
    );
  };
  return mat;
}

function createTexturedClothMaterial(map: THREE.DataTexture, roughness = 0.78): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map,
    color: new THREE.Color('#ffffff'),
    roughness,
    metalness: 0.02,
    envMapIntensity: 0.28,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

function createTexturedHairMaterial(map: THREE.DataTexture): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color('#ffffff'),
    roughness: 0.42,
    metalness: 0.03,
    clearcoat: 0.22,
    clearcoatRoughness: 0.36,
    envMapIntensity: 0.38,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

function attachWireframeOverlay(
  mesh: THREE.Mesh,
  colorHex: string,
  opacity = 0.38,
  defaultVisible = false
): { line: THREE.LineSegments; geo: THREE.WireframeGeometry; mat: THREE.LineBasicMaterial } {
  const geo = new THREE.WireframeGeometry(mesh.geometry);
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const line = new THREE.LineSegments(geo, mat);
  line.name = `${mesh.name}_Wire`;
  line.visible = defaultVisible;
  line.userData.isWireframeOverlay = true;
  mesh.add(line);
  return { line, geo, mat };
}

/**
 * REAL 80-BONE ARTICULATED SKELETON BUILT DIRECTLY INSIDE HER GENERATED MESH
 * (PERSONAGEM -> MALHA -> ESTRUTURA — ZERO 1650v!)
 */
interface Built80BoneRig {
  rootBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  bones: Map<string, THREE.Bone>;
  boneIndexByName: Map<string, number>;
  worldPosByName: Map<string, THREE.Vector3>;
  restBoneQuats: Map<string, THREE.Quaternion>;
  restBonePos: Map<string, THREE.Vector3>;
  armAngleL: number;
  armAngleR: number;
  fingerChainsL: Array<{ joints: THREE.Vector3[]; names: [string, string, string] }>;
  fingerChainsR: Array<{ joints: THREE.Vector3[]; names: [string, string, string] }>;
}

function buildProcedural80BoneRig(
  lm: CapturedImageLandmarks,
  toWorldM: (nx: number, ny: number, z: number) => THREE.Vector3,
  evalZCenterM: (mxMm: number, myMm: number) => number,
  evalZFrontM: (mxMm: number, myMm: number) => number,
  headCenterXM: number,
  chinYM: number,
  eyeRadYM: number
): Built80BoneRig {
  const boneList: THREE.Bone[] = [];
  const bones = new Map<string, THREE.Bone>();
  const boneIndexByName = new Map<string, number>();
  const worldPosByName = new Map<string, THREE.Vector3>();
  const restBoneQuats = new Map<string, THREE.Quaternion>();
  const restBonePos = new Map<string, THREE.Vector3>();

  const addBone = (name: string, parentName: string | null, worldPos: THREE.Vector3): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    if (parentName) {
      const parent = bones.get(parentName)!;
      const pWorld = worldPosByName.get(parentName)!;
      b.position.copy(worldPos).sub(pWorld);
      parent.add(b);
    } else {
      b.position.copy(worldPos);
    }
    b.quaternion.identity();
    boneIndexByName.set(name, boneList.length);
    boneList.push(b);
    bones.set(name, b);
    worldPosByName.set(name, worldPos.clone());
    restBoneQuats.set(name, b.quaternion.clone());
    restBonePos.set(name, b.position.clone());
    return b;
  };

  const zAt = (xM: number, yM: number) => evalZCenterM(xM * 1000, yM * 1000);
  const zFrontAt = (xM: number, yM: number) => evalZFrontM(xM * 1000, yM * 1000);

  const pelvisP = toWorldM(lm.centerX, lm.pelvisY, 0);
  pelvisP.z = zAt(pelvisP.x, pelvisP.y);
  const waistP = toWorldM(lm.centerX, lm.waistY, 0);
  waistP.z = zAt(waistP.x, waistP.y);
  const bustP = toWorldM(lm.centerX, lm.bustY, 0);
  bustP.z = zAt(bustP.x, bustP.y);
  const shoulderMidY = (lm.shoulderL[1] + lm.shoulderR[1]) * 0.5;
  const shoulderCenterP = toWorldM(lm.centerX, shoulderMidY, 0);
  shoulderCenterP.z = zAt(shoulderCenterP.x, shoulderCenterP.y);
  const neckP = toWorldM(lm.centerX, lm.neckY, 0);
  neckP.z = zAt(neckP.x, neckP.y);

  const headPivotY = lerp(neckP.y, chinYM, 0.55);
  const headP = new THREE.Vector3(headCenterXM, headPivotY, zAt(headCenterXM, headPivotY));

  const eyeLP = toWorldM(lm.eyeL[0], lm.eyeL[1], 0);
  eyeLP.z = zFrontAt(eyeLP.x, eyeLP.y) - 0.012;
  const eyeRP = toWorldM(lm.eyeR[0], lm.eyeR[1], 0);
  eyeRP.z = zFrontAt(eyeRP.x, eyeRP.y) - 0.012;

  const mouthP = toWorldM(lm.mouthCenter[0], lm.mouthCenter[1], 0);
  const jawY = lerp(chinYM, mouthP.y, 0.55);
  const jawP = new THREE.Vector3(headCenterXM, jawY, zAt(headCenterXM, jawY) + 0.008);

  // 1. Core 14 Bones
  const rootBone = addBone('root', null, new THREE.Vector3(0, 0, 0));
  addBone('hips', 'root', pelvisP);
  addBone('spine', 'hips', new THREE.Vector3(0, lerp(pelvisP.y, waistP.y, 0.72), zAt(0, lerp(pelvisP.y, waistP.y, 0.72))));
  addBone('spine1', 'spine', new THREE.Vector3(0, lerp(waistP.y, bustP.y, 0.58), zAt(0, lerp(waistP.y, bustP.y, 0.58))));
  addBone('chest', 'spine1', new THREE.Vector3(0, lerp(bustP.y, shoulderCenterP.y, 0.58), zAt(0, lerp(bustP.y, shoulderCenterP.y, 0.58))));
  addBone('neck', 'chest', neckP);
  addBone('head', 'neck', headP);
  addBone('jaw', 'head', jawP);
  addBone('eyeL', 'head', eyeLP);
  addBone('eyeR', 'head', eyeRP);
  addBone('eyelidUpL', 'head', new THREE.Vector3(eyeLP.x, eyeLP.y + eyeRadYM * 0.35, eyeLP.z + 0.006));
  addBone('eyelidUpR', 'head', new THREE.Vector3(eyeRP.x, eyeRP.y + eyeRadYM * 0.35, eyeRP.z + 0.006));
  addBone('eyelidLoL', 'head', new THREE.Vector3(eyeLP.x, eyeLP.y - eyeRadYM * 0.35, eyeLP.z + 0.006));
  addBone('eyelidLoR', 'head', new THREE.Vector3(eyeRP.x, eyeRP.y - eyeRadYM * 0.35, eyeRP.z + 0.006));

  // 2. Arms + 30 Individual Finger Bones (38 bones total)
  const buildArmAndFingers = (
    side: 'L' | 'R',
    shLm: [number, number],
    elLm: [number, number],
    wrLm: [number, number],
    fList: CapturedFingerLandmark[]
  ) => {
    const s = side === 'L' ? 1 : -1;
    const shP = toWorldM(shLm[0], shLm[1], 0);
    shP.z = zAt(shP.x, shP.y);
    const elP = toWorldM(elLm[0], elLm[1], 0);
    elP.z = zAt(elP.x, elP.y);
    const wrP = toWorldM(wrLm[0], wrLm[1], 0);
    wrP.z = zAt(wrP.x, wrP.y);

    const clavP = new THREE.Vector3(lerp(0, shP.x, 0.30), lerp(neckP.y, shP.y, 0.55), lerp(neckP.z, shP.z, 0.45));
    addBone(`clavicle${side}`, 'chest', clavP);
    addBone(`upperArm${side}`, `clavicle${side}`, shP);
    addBone(`forearm${side}`, `upperArm${side}`, elP);
    addBone(`wrist${side}`, `forearm${side}`, wrP);

    // Direction along forearm -> hand for fallback finger fan if any landmark is missing
    const handDir = wrP.clone().sub(elP);
    if (handDir.lengthSq() < 1e-5) handDir.set(s * 0.65, -0.76, 0);
    handDir.normalize();
    const handPerp = new THREE.Vector3(-handDir.y * s, handDir.x * s, 0).normalize();

    const chains: Array<{ joints: THREE.Vector3[]; names: [string, string, string] }> = [];
    const latOffsets = [0.026, 0.016, 0.004, -0.008, -0.020];
    const fingerLens = [0.044, 0.058, 0.064, 0.058, 0.046];

    for (let f = 0; f < 5; f++) {
      const fName = FINGER_NAMES[f];
      const found = fList.find((item) => item.id === f);
      let pMcp: THREE.Vector3;
      let pPip: THREE.Vector3;
      let pDip: THREE.Vector3;
      let pTip: THREE.Vector3;

      if (found) {
        pMcp = toWorldM(found.mcp[0], found.mcp[1], wrP.z);
        pPip = toWorldM(found.pip[0], found.pip[1], wrP.z);
        pDip = toWorldM(found.dip[0], found.dip[1], wrP.z);
        pTip = toWorldM(found.tip[0], found.tip[1], wrP.z);
      } else {
        const palmDist = f === 0 ? 0.026 : 0.056;
        const spreadAngle = (2 - f) * 0.12 * s;
        const fDir = handDir.clone().addScaledVector(handPerp, Math.sin(spreadAngle) * 0.45).normalize();
        const fLen = fingerLens[f];
        pMcp = wrP.clone().addScaledVector(handDir, palmDist).addScaledVector(handPerp, latOffsets[f]);
        pPip = pMcp.clone().addScaledVector(fDir, fLen * 0.44);
        pDip = pMcp.clone().addScaledVector(fDir, fLen * 0.76);
        pTip = pMcp.clone().addScaledVector(fDir, fLen);
      }

      const b1 = `${fName}1${side}`;
      const b2 = `${fName}2${side}`;
      const b3 = `${fName}3${side}`;
      addBone(b1, `wrist${side}`, pMcp);
      addBone(b2, b1, pPip);
      addBone(b3, b2, pDip);
      chains.push({ joints: [pMcp, pPip, pDip, pTip], names: [b1, b2, b3] });
    }

    const armAngle = Math.atan2(wrP.y - shP.y, Math.max(0.04, (wrP.x - shP.x) * s));
    return { armAngle, chains };
  };

  const armL = buildArmAndFingers('L', lm.shoulderL, lm.elbowL, lm.wristL, lm.fingersL || []);
  const armR = buildArmAndFingers('R', lm.shoulderR, lm.elbowR, lm.wristR, lm.fingersR || []);

  // 3. Legs + 20 Toe Bones (28 bones total)
  const buildLegAndToes = (
    side: 'L' | 'R',
    hipLm: [number, number],
    knLm: [number, number],
    anLm: [number, number],
    fb: { minX: number; maxX: number; minY: number; maxY: number }
  ) => {
    const s = side === 'L' ? 1 : -1;
    const hP = toWorldM(hipLm[0], hipLm[1], 0);
    hP.z = zAt(hP.x, hP.y);
    const kP = toWorldM(knLm[0], knLm[1], 0);
    kP.z = zAt(kP.x, kP.y);
    const aP = toWorldM(anLm[0], anLm[1], 0);
    aP.z = zAt(aP.x, aP.y);
    const fP = new THREE.Vector3(aP.x, Math.max(0.022, aP.y * 0.44), aP.z + 0.036);

    addBone(`thigh${side}`, 'hips', hP);
    addBone(`shin${side}`, `thigh${side}`, kP);
    addBone(`ankle${side}`, `shin${side}`, aP);
    addBone(`foot${side}`, `ankle${side}`, fP);

    const fMinX = toWorldM(fb.minX, fb.maxY, 0).x;
    const fMaxX = toWorldM(fb.maxX, fb.maxY, 0).x;
    const spanX = Math.max(0.045, Math.abs(fMaxX - fMinX));
    for (let toe = 0; toe < 5; toe++) {
      const u = toe / 4; // 0 = big toe (inner), 4 = little toe (outer)
      const tx = fP.x + s * lerp(-spanX * 0.34, spanX * 0.38, u);
      const t1 = new THREE.Vector3(tx, 0.018, fP.z + 0.038 - u * 0.008);
      const t2 = new THREE.Vector3(tx, 0.015, fP.z + 0.056 - u * 0.010);
      addBone(`toe${toe}_1${side}`, `foot${side}`, t1);
      addBone(`toe${toe}_2${side}`, `toe${toe}_1${side}`, t2);
    }
  };

  buildLegAndToes('L', lm.hipL, lm.kneeL, lm.ankleL, lm.footBoundsL);
  buildLegAndToes('R', lm.hipR, lm.kneeR, lm.ankleR, lm.footBoundsR);

  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);

  return {
    rootBone,
    skeleton,
    bones,
    boneIndexByName,
    worldPosByName,
    restBoneQuats,
    restBonePos,
    armAngleL: armL.armAngle,
    armAngleR: armR.armAngle,
    fingerChainsL: armL.chains,
    fingerChainsR: armR.chains,
  };
}

function pointSegDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
  return { dist: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}

/**
 * Clean, zero-bleed 4-bone anatomical skinning weights for every generated procedural mesh:
 *  - Body: strict partition for head/jaw/eyelids, left/right arms + 5 individual fingers, torso spine, left/right legs + feet!
 *  - Clothes & Hair: bound cleanly to the exact same 80-bone skeleton so clothes & hair move in lockstep!
 */
function skinProceduralGeometry(
  geo: THREE.BufferGeometry,
  rig: Built80BoneRig,
  meta: {
    layer: 'body' | 'top' | 'shorts' | 'hair';
    crotchY: number;
    pelvisY: number;
    waistY: number;
    bustY: number;
    shoulderY: number;
    neckY: number;
    chinY: number;
    mouthY: number;
    mouthHalfW: number;
    eyeY: number;
    eyeLX: number;
    eyeRX: number;
    eyeRadX: number;
    eyeRadY: number;
    headCenterX: number;
    headRx: number;
    headMidZ: number;
  }
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const vCount = posAttr.count;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const idxOf = (name: string) => rig.boneIndexByName.get(name) ?? 0;
  const posOf = (name: string) => rig.worldPosByName.get(name)!;

  const shL = posOf('upperArmL'), elL = posOf('forearmL'), wrL = posOf('wristL');
  const shR = posOf('upperArmR'), elR = posOf('forearmR'), wrR = posOf('wristR');
  const hipL = posOf('thighL'), knL = posOf('shinL'), anL = posOf('ankleL');
  const hipR = posOf('thighR'), knR = posOf('shinR'), anR = posOf('ankleR');
  const chestP = posOf('chest'), spine1P = posOf('spine1'), spineP = posOf('spine'), hipsP = posOf('hips');

  const tmpIds = [0, 0, 0, 0];
  const tmpWs = [0, 0, 0, 0];

  const writeWeights = (vIdx: number, pairs: Array<[string, number]>) => {
    // Accumulate duplicate bone names, keep top 4, normalize to 1.0
    let count = 0;
    for (let k = 0; k < 4; k++) {
      tmpIds[k] = 0;
      tmpWs[k] = 0;
    }
    const merged = new Map<number, number>();
    for (const [bName, w] of pairs) {
      if (w <= 1e-5) continue;
      const bi = idxOf(bName);
      merged.set(bi, (merged.get(bi) ?? 0) + w);
    }
    const sorted = Array.from(merged.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = 0;
    for (const [bi, w] of sorted) {
      tmpIds[count] = bi;
      tmpWs[count] = w;
      sum += w;
      count++;
    }
    if (sum <= 1e-6) {
      tmpIds[0] = idxOf('hips');
      tmpWs[0] = 1;
      sum = 1;
    }
    const base = vIdx * 4;
    for (let k = 0; k < 4; k++) {
      skinIndices[base + k] = tmpIds[k];
      skinWeights[base + k] = tmpWs[k] / sum;
    }
  };

  for (let i = 0; i < vCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);

    // 1. HAIR LAYER — locks cleanly to head (+ subtle nape blend to neck below chin)
    if (meta.layer === 'hair') {
      const neckBlend = (1 - smoothstep(meta.chinY - 0.04, meta.chinY + 0.02, vy)) * 0.22;
      writeWeights(i, [
        ['head', 1 - neckBlend],
        ['neck', neckBlend],
      ]);
      continue;
    }

    // 2. SHORTS LAYER — strictly hips + left/right thigh (zero cross-leg bleed!)
    if (meta.layer === 'shorts') {
      const side = vx >= 0 ? 'L' : 'R';
      const thighT = 1 - smoothstep(meta.crotchY - 0.025, meta.pelvisY + 0.02, vy);
      const legSep = smoothstep(0.008, 0.032, Math.abs(vx));
      const tw = thighT * (0.45 + 0.55 * legSep);
      writeWeights(i, [
        ['hips', 1 - tw],
        [`thigh${side}`, tw],
      ]);
      continue;
    }

    // 3. TOP LAYER — torso spine chain + subtle shoulder sleeve blend
    if (meta.layer === 'top') {
      const side = vx >= 0 ? 'L' : 'R';
      const sh = side === 'L' ? shL : shR;
      const armBlend =
        smoothstep(Math.abs(sh.x) * 0.72, Math.abs(sh.x) * 1.15, Math.abs(vx)) *
        smoothstep(meta.bustY - 0.05, meta.shoulderY, vy);
      const wChest = smoothstep(meta.waistY, meta.shoulderY, vy);
      const wSpine1 = 1 - Math.abs(vy - spine1P.y) / Math.max(0.06, chestP.y - spineP.y);
      const wSpine = 1 - smoothstep(meta.waistY - 0.02, meta.bustY, vy);
      const torsoScale = 1 - armBlend * 0.65;
      writeWeights(i, [
        ['chest', Math.max(0.05, wChest) * torsoScale],
        ['spine1', Math.max(0.05, wSpine1) * torsoScale],
        ['spine', Math.max(0.02, wSpine) * torsoScale],
        [`upperArm${side}`, armBlend * 0.65],
      ]);
      continue;
    }

    // 4. BODY LAYER — Strictly partitioned into Head/Face, Arms+5Fingers, Legs+Feet, and Torso Spine!
    const ax = Math.abs(vx);
    const side: 'L' | 'R' = vx >= 0 ? 'L' : 'R';
    const sh = side === 'L' ? shL : shR;
    const el = side === 'L' ? elL : elR;
    const wr = side === 'L' ? wrL : wrR;

    // 4a. Check Arm & 5-Finger Partition
    const dUpper = pointSegDist2D(vx, vy, sh.x, sh.y, el.x, el.y);
    const dFore = pointSegDist2D(vx, vy, el.x, el.y, wr.x, wr.y);
    const dArmMin = Math.min(dUpper.dist, dFore.dist);
    const distWrist = Math.hypot(vx - wr.x, vy - wr.y);
    const isPastShoulderX = ax > Math.abs(sh.x) * 0.80;
    const isArmRegion =
      vy > meta.crotchY - 0.06 &&
      (isPastShoulderX || distWrist < 0.14) &&
      (dArmMin < 0.095 || distWrist < 0.15) &&
      !(vy > meta.neckY + 0.01 && Math.abs(vx - meta.headCenterX) < meta.headRx * 1.15);

    if (isArmRegion) {
      // Check if in Hand / 5-Finger zone (beyond wrist along forearm->wrist vector)
      const armDirX = wr.x - el.x;
      const armDirY = wr.y - el.y;
      const armLen = Math.hypot(armDirX, armDirY) || 1;
      const projPastWrist = ((vx - wr.x) * armDirX + (vy - wr.y) * armDirY) / armLen;

      if (projPastWrist > -0.018 && distWrist < 0.155) {
        // Bind cleanly to closest of the 5 individual finger chains (thumb..pinky)!
        const chains = side === 'L' ? rig.fingerChainsL : rig.fingerChainsR;
        let bestChainIdx = 0;
        let bestDist = Infinity;
        let bestSeg = 0;
        let bestT = 0;
        for (let f = 0; f < chains.length; f++) {
          const j = chains[f].joints;
          for (let seg = 0; seg < 3; seg++) {
            const d = pointSegDist2D(vx, vy, j[seg].x, j[seg].y, j[seg + 1].x, j[seg + 1].y);
            if (d.dist < bestDist) {
              bestDist = d.dist;
              bestChainIdx = f;
              bestSeg = seg;
              bestT = d.t;
            }
          }
        }
        const ch = chains[bestChainIdx];
        const mcpDist = Math.hypot(vx - ch.joints[0].x, vy - ch.joints[0].y);
        const fingerMask = smoothstep(-0.008, 0.022, projPastWrist) * (1 - smoothstep(0.018, 0.055, bestDist));
        if (fingerMask > 0.12 && (projPastWrist > 0.018 || mcpDist < 0.032)) {
          if (bestSeg === 0) {
            const wB1 = lerp(0.45, 0.92, bestT) * fingerMask;
            const wB2 = Math.max(0, bestT - 0.65) * 0.45 * fingerMask;
            writeWeights(i, [
              [`wrist${side}`, 1 - wB1 - wB2],
              [ch.names[0], wB1],
              [ch.names[1], wB2],
            ]);
          } else if (bestSeg === 1) {
            writeWeights(i, [
              [ch.names[0], (1 - bestT) * 0.35],
              [ch.names[1], lerp(0.65, 0.30, bestT)],
              [ch.names[2], Math.max(0, bestT - 0.35) * 0.70],
            ]);
          } else {
            writeWeights(i, [
              [ch.names[1], (1 - bestT) * 0.25],
              [ch.names[2], 0.75 + bestT * 0.25],
            ]);
          }
          continue;
        }
        // Palm / Wrist transition
        const wrW = smoothstep(-0.03, 0.012, projPastWrist);
        writeWeights(i, [
          [`forearm${side}`, 1 - wrW],
          [`wrist${side}`, wrW],
        ]);
        continue;
      }

      // Upper arm / Elbow / Forearm smooth blend
      if (dUpper.dist <= dFore.dist) {
        const shBlend = 1 - smoothstep(0.0, 0.24, dUpper.t);
        const elBlend = smoothstep(0.76, 1.0, dUpper.t);
        const upW = Math.max(0.05, 1 - shBlend * 0.55 - elBlend * 0.48);
        writeWeights(i, [
          [`clavicle${side}`, shBlend * 0.35],
          ['chest', shBlend * 0.20],
          [`upperArm${side}`, upW],
          [`forearm${side}`, elBlend * 0.48],
        ]);
      } else {
        const elBlend = 1 - smoothstep(0.0, 0.24, dFore.t);
        const wrBlend = smoothstep(0.78, 1.0, dFore.t);
        const faW = Math.max(0.05, 1 - elBlend * 0.45 - wrBlend * 0.45);
        writeWeights(i, [
          [`upperArm${side}`, elBlend * 0.45],
          [`forearm${side}`, faW],
          [`wrist${side}`, wrBlend * 0.45],
        ]);
      }
      continue;
    }

    // 4b. Head, Neck, Articulated 3D Jaw & Blinking Eyelids!
    if (vy >= meta.neckY - 0.012 && Math.abs(vx - meta.headCenterX) <= meta.headRx * 1.45) {
      const headT = smoothstep(meta.neckY - 0.012, meta.chinY + 0.018, vy);
      const isFrontFace = vz > meta.headMidZ + 0.004;

      if (isFrontFace && headT > 0.45) {
        // Articulated 3D Jaw / Lower Mouth (opens smoothly for Talk / Smile / Happy / Surprised / Mouth slider!)
        const fx = vx - meta.headCenterX;
        const jawYGate =
          smoothstep(meta.chinY - 0.018, meta.chinY + 0.006, vy) *
          (1 - smoothstep(meta.mouthY - 0.004, meta.mouthY + 0.008, vy));
        const jawXGate = 1 - smoothstep(meta.mouthHalfW * 0.85, meta.mouthHalfW * 1.95, Math.abs(fx));
        const jawW = jawYGate * jawXGate * 0.88;
        if (jawW > 0.03) {
          writeWeights(i, [
            ['jaw', jawW],
            ['head', (1 - jawW) * headT],
            ['neck', (1 - jawW) * (1 - headT)],
          ]);
          continue;
        }

        // Articulated 3D Blinking Eyelids (upper & lower eyelid arcs!)
        const eyeSide: 'L' | 'R' = fx >= 0 ? 'L' : 'R';
        const eyeX = eyeSide === 'L' ? meta.eyeLX : meta.eyeRX;
        const dxE = Math.abs(vx - eyeX) / Math.max(0.012, meta.eyeRadX * 1.35);
        const dyE = (vy - meta.eyeY) / Math.max(0.008, meta.eyeRadY * 1.45);
        if (dxE < 1 && dyE >= -0.05 && dyE < 1.15) {
          const lidW = (1 - dxE * dxE) * (1 - Math.abs(dyE - 0.45) / 0.72) * 0.68;
          if (lidW > 0.03) {
            writeWeights(i, [
              [`eyelidUp${eyeSide}`, clamp(lidW, 0, 0.72)],
              ['head', 1 - clamp(lidW, 0, 0.72)],
            ]);
            continue;
          }
        }
        if (dxE < 1 && dyE < -0.05 && dyE > -1.05) {
          const loW = (1 - dxE * dxE) * (1 - Math.abs(dyE + 0.5) / 0.65) * 0.32;
          if (loW > 0.03) {
            writeWeights(i, [
              [`eyelidLo${eyeSide}`, clamp(loW, 0, 0.36)],
              ['head', 1 - clamp(loW, 0, 0.36)],
            ]);
            continue;
          }
        }
      }

      const chestT = 1 - smoothstep(meta.shoulderY - 0.02, meta.neckY + 0.018, vy);
      writeWeights(i, [
        ['head', headT],
        ['neck', Math.max(0.02, (1 - headT) * (1 - chestT))],
        ['chest', (1 - headT) * chestT],
      ]);
      continue;
    }

    // 4c. Legs & Feet Partition (strictly Left vx>=0 vs Right vx<0 — ZERO leg sticking!)
    if (vy < meta.crotchY + 0.032) {
      const hip = side === 'L' ? hipL : hipR;
      const kn = side === 'L' ? knL : knR;
      const an = side === 'L' ? anL : anR;

      if (vy >= kn.y) {
        // Upper thigh -> Hip transition
        const hipBlend = smoothstep(meta.crotchY - 0.035, meta.pelvisY + 0.01, vy);
        const knBlend = 1 - smoothstep(kn.y, kn.y + 0.055, vy);
        const thW = Math.max(0.05, 1 - hipBlend * 0.75 - knBlend * 0.45);
        writeWeights(i, [
          ['hips', hipBlend * 0.75],
          [`thigh${side}`, thW],
          [`shin${side}`, knBlend * 0.45],
        ]);
      } else if (vy >= an.y) {
        // Knee -> Shin -> Ankle
        const knBlend = smoothstep(kn.y - 0.055, kn.y, vy);
        const anBlend = 1 - smoothstep(an.y, an.y + 0.045, vy);
        const shW = Math.max(0.05, 1 - knBlend * 0.45 - anBlend * 0.45);
        writeWeights(i, [
          [`thigh${side}`, knBlend * 0.45],
          [`shin${side}`, shW],
          [`ankle${side}`, anBlend * 0.45],
        ]);
      } else {
        // Ankle -> Foot -> Toes
        const toeBlend = smoothstep(an.z + 0.025, an.z + 0.070, vz) * (1 - smoothstep(0.015, 0.042, vy));
        const anBlend = smoothstep(an.y * 0.45, an.y, vy);
        const footW = Math.max(0.05, 1 - anBlend * 0.50 - toeBlend * 0.65);
        writeWeights(i, [
          [`ankle${side}`, anBlend * 0.50],
          [`foot${side}`, footW],
          [`toe2_1${side}`, toeBlend * 0.65],
        ]);
      }
      void hip;
      continue;
    }

    // 4d. Central Torso Spine Chain (hips -> spine -> spine1 -> chest -> neck)
    const nodes: Array<[string, number]> = [
      ['hips', hipsP.y],
      ['spine', spineP.y],
      ['spine1', spine1P.y],
      ['chest', chestP.y],
      ['neck', meta.neckY],
    ];
    let segIdx = 0;
    for (let k = 0; k < nodes.length - 1; k++) {
      if (vy >= nodes[k][1]) segIdx = k;
    }
    const [bA, yA] = nodes[segIdx];
    const [bB, yB] = nodes[Math.min(nodes.length - 1, segIdx + 1)];
    const tSeg = smoothstep(yA, yB, vy);
    const pairs: Array<[string, number]> = [
      [bA, 1 - tSeg],
      [bB, tSeg],
    ];
    // Blend near shoulder joint smoothly into clavicle/upperArm
    const shoulderEdge = smoothstep(Math.abs(sh.x) * 0.55, Math.abs(sh.x) * 0.95, ax) * smoothstep(meta.bustY - 0.02, meta.shoulderY + 0.02, vy);
    if (shoulderEdge > 0.04) {
      pairs.push([`clavicle${side}`, shoulderEdge * 0.45]);
    }
    writeWeights(i, pairs);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * PERSONAGEM -> MALHA -> ESTRUTURA (ZERO 1650v!)
 *
 * 1. Reads Panel 1 (Bald Front Mannequin) + Panel 2 (Bald Side 90° Real Z Profile) + Panel 3 (Dressed Hair/Blusa/Shorts)
 *    along with Matte + DoG + Depth + Landmarks.
 * 2. Preserves 100% of her real captured bald silhouette, anime face, ears, A-pose arms, 5 spread fingers, and legs
 *    with true 90° side-view depth + DoG/Depth micro-relief + shrink-free Taubin Smooth + high-res UV projection.
 * 3. Builds a REAL 80-bone articulated skeleton (`root`, spine, neck, head, jaw, eyes, eyelids, arms, 30 finger bones,
 *    legs, 20 toe bones) INSIDE her own generated mesh and skins body, hair, top, and shorts directly to it!
 */
export async function buildReferenceProceduralCharacter(
  dna: CharacterDNA,
  capture: ReferenceCaptureResult
): Promise<BuiltPlaygroundCharacter> {
  const targetH = Math.max(1.48, Math.min(1.85, dna.height || 1.64));
  const front = capture.views.front;
  const { w, h, minY, maxY } = front;
  const fgH = Math.max(1, maxY - minY);
  const gd = capture.geometryData;
  const lm = gd.landmarks;
  const isMale = dna.gender === 'male';
  const bustFactor = isMale ? 0.16 : clamp(dna.bustVolume || 0.88, 0.35, 1.30);

  // Detect 3-panel bald mannequin datasheet mode (Panel 1 = Bald Front, Panel 2 = Bald Side 90°, Panel 3 = Dressed Front)
  const dressedCap = capture.dressedCapture;
  const isBaldMannequin = Boolean(dressedCap);

  // Extract REAL 90° Side Profile Z-depth curve from Panel 2 (`capture.views.side`)!
  const sideProf = extractSideViewZProfile(capture.views.side, targetH);

  // 1. Real anatomical landmarks in mm & meters (world space X, Y)
  const mmScale = (targetH * 1000) / fgH;
  const cxPx = lm.centerX * w;
  const toWorldX = (nx: number) => (nx * w - cxPx) * mmScale;
  const toWorldY = (ny: number) => (maxY - ny * h) * mmScale;
  const toPxX = (mx: number) => cxPx + mx / mmScale;
  const toPxY = (my: number) => maxY - my / mmScale;
  const toWorldM = (nx: number, ny: number, z = 0): THREE.Vector3 =>
    new THREE.Vector3(toWorldX(nx) * 0.001, toWorldY(ny) * 0.001, z);

  const hairTopYMm = toWorldY(lm.crownY);
  const chinYMm = toWorldY(lm.chinY);
  const neckYMm = toWorldY(lm.neckY);
  const shoulderYMm = toWorldY((lm.shoulderL[1] + lm.shoulderR[1]) * 0.5);
  const bustYMm = toWorldY(lm.bustY);
  const waistYMm = toWorldY(lm.waistY);
  const pelvisYMm = toWorldY(lm.pelvisY);
  const crotchYMm = toWorldY(lm.crotchY);
  const kneeYMm = toWorldY((lm.kneeL[1] + lm.kneeR[1]) * 0.5);
  const ankleYMm = toWorldY((lm.ankleL[1] + lm.ankleR[1]) * 0.5);

  const eyeLXMm = toWorldX(lm.eyeL[0]);
  const eyeRXMm = toWorldX(lm.eyeR[0]);
  const eyeYMm = (toWorldY(lm.eyeL[1]) + toWorldY(lm.eyeR[1])) * 0.5;
  const noseYMm = toWorldY(lm.noseTip[1]);
  const mouthYMm = toWorldY(lm.mouthCenter[1]);
  const shoulderHalfXMm = Math.max(105, (Math.abs(toWorldX(lm.shoulderL[0])) + Math.abs(toWorldX(lm.shoulderR[0]))) * 0.5);
  const wristLXMm = toWorldX(lm.wristL[0]);
  const wristLYMm = toWorldY(lm.wristL[1]);
  const wristRXMm = toWorldX(lm.wristR[0]);
  const wristRYMm = toWorldY(lm.wristR[1]);
  const elbowLXMm = toWorldX(lm.elbowL[0]);
  const elbowLYMm = toWorldY(lm.elbowL[1]);
  const elbowRXMm = toWorldX(lm.elbowR[0]);
  const elbowRYMm = toWorldY(lm.elbowR[1]);
  const shoulderLXMm = toWorldX(lm.shoulderL[0]);
  const shoulderLYMm = toWorldY(lm.shoulderL[1]);
  const shoulderRXMm = toWorldX(lm.shoulderR[0]);
  const shoulderRYMm = toWorldY(lm.shoulderR[1]);

  // Measure REAL captured head/face width directly from Panel 1
  const eyePxY = clamp(Math.round(toPxY(eyeYMm)), 1, h - 2);
  let measuredFaceMinX = w;
  let measuredFaceMaxX = 0;
  for (let y = Math.max(0, eyePxY - 6); y <= Math.min(h - 1, eyePxY + 12); y++) {
    for (let x = 0; x < w; x++) {
      const hit = isBaldMannequin ? !front.isBg[y * w + x] : Boolean(gd.faceMask[y * w + x]);
      if (hit) {
        if (x < measuredFaceMinX) measuredFaceMinX = x;
        if (x > measuredFaceMaxX) measuredFaceMaxX = x;
      }
    }
  }
  const realFaceHalfWMm =
    measuredFaceMaxX > measuredFaceMinX + 8
      ? ((measuredFaceMaxX - measuredFaceMinX) * 0.5) * mmScale
      : clamp(Math.abs(eyeLXMm - eyeRXMm) * 0.92, 52, 84);

  const rawHeadHMm = Math.max(145, hairTopYMm - chinYMm);
  const lowerFaceHMm = clamp(eyeYMm - chinYMm, rawHeadHMm * 0.34, rawHeadHMm * 0.54);
  const skullCrownYMm = isBaldMannequin
    ? hairTopYMm
    : Math.min(hairTopYMm - rawHeadHMm * 0.14, eyeYMm + lowerFaceHMm * (isMale ? 0.88 : 0.78));
  const headHMm = Math.max(130, skullCrownYMm - chinYMm);
  const headCyMm = (skullCrownYMm + chinYMm) * 0.5;
  const headCenterXMm = clamp((eyeLXMm + eyeRXMm) * 0.5 * 0.25, -8, 8);
  const eyeOffXMm = clamp(Math.abs(eyeLXMm - eyeRXMm) * 0.5, headHMm * 0.16, headHMm * 0.26);
  const headRxMm = isBaldMannequin
    ? clamp(realFaceHalfWMm, 64, 108)
    : clamp(Math.max(realFaceHalfWMm * 1.24, headHMm * 0.42), 58, 88);
  const eyeRadXMm = clamp(lm.eyeRadiusNorm * targetH * 1000 * 0.95, headHMm * 0.072, eyeOffXMm * 0.68);
  const eyeRadYMm = clamp(eyeRadXMm * (isMale ? 0.52 : 0.68), headHMm * 0.044, lowerFaceHMm * 0.28);
  const mouthHalfWMm = clamp(lm.mouthWidthNorm * targetH * 1000 * 0.44, headHMm * 0.062, headRxMm * 0.36);

  // 2. Build UNIFIED BODY+HEAD MASK
  const fullHairMaskFront =
    gd.hairMask ||
    (() => {
      const m = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        if (gd.hairFrontMask[i] || gd.hairBackMask[i]) m[i] = 1;
      }
      return m;
    })();

  const unifiedBodyMask = new Uint8Array(w * h);
  if (isBaldMannequin) {
    // EXACT UNOBSTRUCTED BALD MANNEQUIN SILHOUETTE FROM PANEL 1 (ZERO synthetic head replacement!)
    for (let i = 0; i < w * h; i++) {
      if (!front.isBg[i]) unifiedBodyMask[i] = 1;
    }
  } else {
    const srcSkinBody = gd.skinBodyMask ?? gd.bodyOutfitMask;
    const headCenterPxX = toPxX(headCenterXMm);
    const headCyPxY = toPxY(headCyMm);
    const chinPxY = toPxY(chinYMm);
    const neckPxY = toPxY(neckYMm);
    const shoulderPxY = toPxY(shoulderYMm);
    const headRxPx = headRxMm / mmScale;
    const headRyPx = Math.max(8, (headHMm * 0.50) / mmScale);
    const neckHalfWPx = Math.max(4.5, headRxPx * (isMale ? 0.36 : 0.29));

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const dxHead = x - headCenterPxX;
        if (y >= eyePxY && gd.faceMask[idx]) {
          unifiedBodyMask[idx] = 1;
          continue;
        }
        const ny = (y - headCyPxY) / headRyPx;
        const crownFullness = ny < 0.05 ? 1.08 + smoothstep(-1.0, -0.30, ny) * 0.06 : 1.08;
        const jawTaper = ny > 0.05 ? 1.08 - clamp01((ny - 0.05) / 0.95) * (isMale ? 0.28 : 0.46) : crownFullness;
        const nx = dxHead / Math.max(6, headRxPx * jawTaper);
        const pExp = ny < 0 ? 2.35 : 2.0;
        if (ny >= -1.0 && ny <= 1.0 && Math.pow(Math.abs(nx), pExp) + Math.pow(Math.abs(ny), pExp) <= 1.0) {
          unifiedBodyMask[idx] = 1;
          continue;
        }
        const trapT = smoothstep(chinPxY + 4, Math.max(neckPxY + 8, shoulderPxY + 12), y);
        const neckSlopeW = neckHalfWPx * (1 + trapT * trapT * 1.48);
        if (y >= chinPxY - 4 && y <= Math.max(neckPxY + 10, shoulderPxY + 14) && Math.abs(dxHead) <= neckSlopeW) {
          unifiedBodyMask[idx] = 1;
          continue;
        }
        if (!srcSkinBody[idx]) continue;
        const inHairSideZone = y <= Math.max(neckPxY + 20, shoulderPxY + 4) && Math.abs(dxHead) < headRxPx * 1.75;
        if (inHairSideZone && fullHairMaskFront[idx]) continue;
        if (y < chinPxY - 2 && Math.abs(dxHead) < headRxPx * 1.45) continue;
        unifiedBodyMask[idx] = 1;
      }
    }
  }

  // Helper to evaluate how strongly a point belongs to the lateral arm/hand limbs vs central torso column
  const evalArmHandWeights = (mx: number, my: number): { inArm: number; inHand: number } => {
    const ax = Math.abs(mx);
    const isL = mx >= 0;
    const shX = isL ? shoulderLXMm : shoulderRXMm;
    const shY = isL ? shoulderLYMm : shoulderRYMm;
    const elX = isL ? elbowLXMm : elbowRXMm;
    const elY = isL ? elbowLYMm : elbowRYMm;
    const wrX = isL ? wristLXMm : wristRXMm;
    const wrY = isL ? wristLYMm : wristRYMm;

    const dUp = pointSegDist2D(mx, my, shX, shY, elX, elY).dist;
    const dFo = pointSegDist2D(mx, my, elX, elY, wrX, wrY).dist;
    const dWrist = Math.hypot(mx - wrX, my - wrY);
    const nearArmLine = 1 - smoothstep(42, 82, Math.min(dUp, dFo, dWrist));
    const outsideTorso = smoothstep(shoulderHalfXMm * 0.78, shoulderHalfXMm * 1.12, ax);
    const aboveCrotch = smoothstep(crotchYMm - 120, crotchYMm + 10, my);
    const notHead = 1 - smoothstep(neckYMm + 10, chinYMm + 20, my) * (1 - smoothstep(headRxMm * 0.95, headRxMm * 1.4, Math.abs(mx - headCenterXMm)));
    const inArm = clamp01(nearArmLine * outsideTorso * aboveCrotch * notHead);

    // Past wrist along forearm direction -> sleek flat palm & thin 5 spread fingers!
    const fdx = wrX - elX;
    const fdy = wrY - elY;
    const fLen = Math.hypot(fdx, fdy) || 1;
    const pastWrist = ((mx - wrX) * fdx + (my - wrY) * fdy) / fLen;
    const inHand = clamp01(smoothstep(-16, 22, pastWrist) * (1 - smoothstep(95, 165, dWrist)) * outsideTorso);
    return { inArm, inHand };
  };

  // 3. Real Spine Center Z driven by Panel 2 (90° Side Profile) when available!
  const evalSpineZCenterM = (mx: number, my: number): number => {
    const ax = Math.abs(mx);
    const { inArm, inHand } = evalArmHandWeights(mx, my);
    if (sideProf.hasRealSide) {
      const sp = sideProf.sample(my * 0.001);
      // Central body follows real 90° side balance curve; lateral arms settle near shoulder Z plane
      const armZ = sideProf.sample(shoulderYMm * 0.001).zCenter;
      return lerp(sp.zCenter, armZ, clamp01(Math.max(inArm, inHand) * 0.85));
    }
    let z = 0.002;
    const torsoCore = 1 - smoothstep(135, 210, ax);
    if (torsoCore > 0.001) {
      const thoracicCurve =
        smoothstep(waistYMm, bustYMm, my) * (1 - smoothstep(shoulderYMm - 10, neckYMm + 10, my));
      const lumbarCurve =
        smoothstep(crotchYMm, waistYMm, my) * (1 - smoothstep(waistYMm, bustYMm, my));
      const gluteShift =
        smoothstep(kneeYMm + 80, crotchYMm, my) * (1 - smoothstep(pelvisYMm, waistYMm, my));
      z += torsoCore * (-0.011 * thoracicCurve + 0.009 * lumbarCurve - 0.007 * gluteShift);
    }
    const footGate = (1 - smoothstep(38, 105, my)) * (1 - smoothstep(120, 185, ax));
    z += footGate * 0.032;
    return z;
  };

  // 4. REAL 3-VIEW + DoG + DEPTH + FACE LANDMARKER ANATOMICAL SURFACE EVALUATOR
  const evalBodyThicknessesM = (
    mx: number,
    my: number,
    sd: number,
    maxSd: number,
    isBoundary: boolean
  ): { zCenter: number; zFront: number; zBack: number } => {
    const zCenter = evalSpineZCenterM(mx, my);
    if (isBoundary || sd <= 0) {
      return { zCenter, zFront: zCenter, zBack: zCenter };
    }

    const ax = Math.abs(mx);
    const { inArm, inHand } = evalArmHandWeights(mx, my);
    const inHead =
      smoothstep(neckYMm - 6, chinYMm + 14, my) *
      (1 - smoothstep(headRxMm * 1.05, headRxMm * 1.48, Math.abs(mx - headCenterXMm)));
    const inNeck =
      smoothstep(shoulderYMm - 8, neckYMm, my) *
      (1 - smoothstep(chinYMm - 4, chinYMm + 18, my)) *
      (1 - smoothstep(46, 86, Math.abs(mx - headCenterXMm)));
    const inLegs = (1 - smoothstep(crotchYMm - 26, pelvisYMm + 10, my)) * (1 - inArm);
    const inFoot = (1 - smoothstep(38, 92, my)) * (1 - inArm);

    // Local cross-section profile (smaller local reference radius on limbs & fingers so they stay slim!)
    const localRefMm = lerp(
      lerp(Math.max(26, Math.min(maxSd * 0.78, 90)), 32, inArm),
      10,
      inHand
    );
    const localU = clamp01(sd / Math.max(8, localRefMm));
    const prof = sculptedAnatomicalProfile(localU);

    // Sample REAL captured Depth & DoG fields from front capture to enrich subtle 3D shading planes!
    const px = toPxX(mx);
    const py = toPxY(my);
    const depthVal = sampleFieldBilinear(gd.depthField, w, h, px, py);
    const dogVal = sampleMaxDogWindow(gd.dogField, w, h, px, py);

    let baseFront: number;
    let baseBack: number;

    if (sideProf.hasRealSide) {
      // DRIVE CENTRAL DEPTH DIRECTLY FROM PANEL 2 (90° SIDE PROFILE)!
      const sp = sideProf.sample(my * 0.001);
      // Scale gently so central silhouette matches Panel 2 while avoiding arm-width over-thickening
      baseFront = clamp(sp.halfFront * 0.96, 0.016, 0.095);
      baseBack = clamp(sp.halfBack * 0.96, 0.016, 0.095);

      // Keep legs slightly rounder in profile relative to combined side-silhouette
      baseFront = lerp(baseFront, clamp(sp.halfFront * 0.86, 0.022, 0.064), inLegs * (1 - inFoot));
      baseBack = lerp(baseBack, clamp(sp.halfBack * 0.86, 0.022, 0.068), inLegs * (1 - inFoot));
      // Keep neck slender & head matching real Panel 2 cranium/face depth
      baseFront = lerp(baseFront, clamp(sp.halfFront * 0.78, 0.024, 0.044), inNeck * (1 - inHead));
      baseBack = lerp(baseBack, clamp(sp.halfBack * 0.78, 0.026, 0.046), inNeck * (1 - inHead));
      // Arms & 5 spread fingers always use slim local limb thickness (NOT torso side depth!)
      baseFront = lerp(baseFront, 0.021, inArm);
      baseBack = lerp(baseBack, 0.022, inArm);
      baseFront = lerp(baseFront, 0.0072, inHand);
      baseBack = lerp(baseBack, 0.0072, inHand);
    } else {
      baseFront = lerp(0.036, 0.019, inArm);
      baseBack = lerp(0.042, 0.020, inArm);
      baseFront = lerp(baseFront, 0.007, inHand);
      baseBack = lerp(baseBack, 0.007, inHand);
      baseFront = lerp(baseFront, 0.033, inLegs);
      baseBack = lerp(baseBack, 0.036, inLegs);
      baseFront = lerp(baseFront, 0.024, inFoot);
      baseBack = lerp(baseBack, 0.017, inFoot);
      baseFront = lerp(baseFront, 0.025, inNeck * (1 - inHead));
      baseBack = lerp(baseBack, 0.027, inNeck * (1 - inHead));
      baseFront = lerp(baseFront, clamp(headRxMm * 0.00072, 0.038, 0.056), inHead);
      baseBack = lerp(baseBack, clamp(headRxMm * 0.00086, 0.046, 0.066), inHead);
    }

    let thickF = prof * baseFront;
    let thickB = prof * baseBack;
    const interiorFade = smoothstep(0, 12, sd);

    // Subtle real Depth-field & DoG micro-relief across torso/face/limbs (zero ballooning, crisp sculptural planes!)
    if (gd.depthField) {
      const depthBoost = (depthVal - 0.5) * 0.0065 * (1 - inHand);
      thickF += interiorFade * depthBoost;
    }
    if (gd.dogField && inHead < 0.5) {
      // Subtle crease indent along real captured structural DoG contours (clavicle, ribcage, knees)
      thickF -= interiorFade * smoothstep(0.32, 0.78, dogVal) * 0.0018 * (1 - inHand);
    }

    // --- FACE LANDMARKER 3D SCULPTING (delicate anime facial planes matching her landmarks!) ---
    if (inHead > 0.01) {
      const fx = mx - headCenterXMm;
      const afx = Math.abs(fx);

      // 1. Subtle concave orbital eye hollows
      const dEye = Math.hypot((afx - eyeOffXMm) / (eyeRadXMm * 1.15), (my - eyeYMm) / (eyeRadYMm * 1.22));
      if (dEye < 1) {
        const k = 1 - dEye * dEye;
        thickF -= inHead * interiorFade * k * k * 0.0065;
      }

      // 2. Soft brow arch
      const browY = eyeYMm + eyeRadYMm * 1.45;
      const dBrow = Math.hypot((afx - eyeOffXMm) / (eyeRadXMm * 1.32), (my - browY) / (eyeRadYMm * 0.72));
      if (dBrow < 1) {
        thickF += inHead * interiorFade * (1 - dBrow * dBrow) * 0.0028;
      }

      // 3. Delicate sculpted 3D nose bridge & tip
      const noseBridgeY = lerp(eyeYMm, noseYMm, 0.45);
      const dNoseBridge = Math.hypot(
        afx / (eyeOffXMm * 0.26),
        (my - noseBridgeY) / Math.max(10, (eyeYMm - noseYMm) * 0.82)
      );
      if (dNoseBridge < 1) {
        thickF += inHead * interiorFade * (1 - dNoseBridge * dNoseBridge) * 0.0048;
      }
      const dNoseTip = Math.hypot(afx / (eyeOffXMm * 0.32), (my - noseYMm) / (headHMm * 0.066));
      if (dNoseTip < 1) {
        const nt = 1 - dNoseTip * dNoseTip;
        thickF += inHead * interiorFade * nt * nt * 0.0125;
      }

      // 4. Gentle lip cushion & soft oral seam
      const dLipPad = Math.hypot(afx / (mouthHalfWMm * 1.12), (my - mouthYMm) / (headHMm * 0.054));
      if (dLipPad < 1) {
        thickF += inHead * interiorFade * (1 - dLipPad * dLipPad) * 0.0038;
      }
      const dMouthLine = Math.hypot(afx / (mouthHalfWMm * 0.92), (my - mouthYMm) / (headHMm * 0.015));
      if (dMouthLine < 1) {
        thickF -= inHead * interiorFade * (1 - dMouthLine * dMouthLine) * 0.0022;
      }

      // 5. Soft anime cheek fullness
      const dCheek = Math.hypot(
        (afx - eyeOffXMm * 1.08) / (headRxMm * 0.42),
        (my - lerp(eyeYMm, noseYMm, 0.72)) / (headHMm * 0.14)
      );
      if (dCheek < 1) {
        thickF += inHead * interiorFade * (1 - dCheek * dCheek) * 0.0034;
      }
    }

    // --- ANATOMICAL PLANES (subtle modulation when side view already gives macro profile!) ---
    const macroScale = sideProf.hasRealSide ? 0.55 : 1.0;

    const bustGate =
      (1 - smoothstep(neckYMm - 12, neckYMm + 18, my)) *
      smoothstep(waistYMm - 16, waistYMm + 22, my) *
      (1 - smoothstep(115, 160, ax)) *
      (1 - inArm);
    if (bustGate > 0.001) {
      const bustPeakX = isMale ? 56 : 48;
      const dBust = Math.hypot((ax - bustPeakX) / 58, (my - bustYMm) / 64);
      if (dBust < 1) {
        thickF += interiorFade * bustGate * sculptedAnatomicalProfile(1 - dBust) * (0.025 * bustFactor * macroScale);
      }
      const sternumGate = bustGate * (1 - smoothstep(0, 24, ax));
      thickF -= interiorFade * sternumGate * 0.005 * bustFactor;

      const dScapula = Math.hypot((ax - 50) / 54, (my - (bustYMm + 32)) / 74);
      if (dScapula < 1) thickB += interiorFade * bustGate * (1 - dScapula * dScapula) * 0.008;
      const spineFurrow = 1 - smoothstep(0, 20, ax);
      thickB -= interiorFade * bustGate * spineFurrow * 0.006;
    }

    const gluteGate =
      (1 - smoothstep(waistYMm - 12, waistYMm + 20, my)) *
      smoothstep(crotchYMm - 80, crotchYMm - 10, my) *
      (1 - smoothstep(120, 170, ax)) *
      (1 - inArm);
    if (gluteGate > 0.001) {
      const dGlute = Math.hypot((ax - 50) / 64, (my - (crotchYMm + 24)) / 82);
      if (dGlute < 1) {
        thickB += interiorFade * gluteGate * sculptedAnatomicalProfile(1 - dGlute) * (isMale ? 0.012 : 0.022) * macroScale;
      }
      const cleft = 1 - smoothstep(0, 15, ax);
      thickB -= interiorFade * gluteGate * cleft * 0.008;
    }

    const kneeGate =
      (1 - smoothstep(crotchYMm - 40, crotchYMm + 10, my)) * (1 - smoothstep(115, 165, ax)) * (1 - inArm);
    if (kneeGate > 0.001) {
      const dKnee = Math.abs(my - kneeYMm) / 44;
      if (dKnee < 1) thickF += interiorFade * kneeGate * (1 - dKnee * dKnee) * 0.0055;
    }

    const calfY = lerp(ankleYMm, kneeYMm, 0.62);
    const dCalf = Math.abs(my - calfY) / 90;
    if (dCalf < 1 && ax < 145 && inArm < 0.3) {
      thickB += interiorFade * (1 - dCalf * dCalf) * 0.008 * macroScale;
    }

    return {
      zCenter,
      zFront: zCenter + Math.max(0.0025, thickF),
      zBack: zCenter - Math.max(0.0025, thickB),
    };
  };

  // 5. Build ONE SEAMLESS 360° BODY+HEAD MESH WITH FINE JOINT, FACE & 5-FINGER TOPOLOGY!
  const bodyBuilt = buildWatertight360Shell(front, lm, gd.dogField, targetH, {
    mask: unifiedBodyMask,
    simplifyEps: 0.95,
    minAreaPx: 40,
    maxLoops: 1,
    baseEdgeWorldMm: 28.0,
    dogFineEdgeWorldMm: 18.0,
    maxPasses: 3,
    contourSmoothPasses: 2,
    meshSmoothPasses: 3,
    recordBodyIndex: true,
    splitFrontBackUvAtlas: true,
    evalEdgeOverride: (mx, my, cur) => {
      let target = cur;
      const fx = Math.abs(mx - headCenterXMm);
      // High detail on face, eyes, nose, mouth/jawline for smooth talking & blinking!
      if (my > chinYMm - 14 && fx < headRxMm * 1.25) {
        target = Math.min(target, 12.5);
        if (my >= chinYMm - 8 && my <= eyeYMm + eyeRadYMm * 1.9 && fx < headRxMm * 0.88) {
          target = Math.min(target, 8.2);
        }
      }
      // High detail on wrists & 5 spread fingers for individual finger bending!
      const dWrL = Math.hypot(mx - wristLXMm, my - wristLYMm);
      const dWrR = Math.hypot(mx - wristRXMm, my - wristRYMm);
      if (Math.min(dWrL, dWrR) < 125) {
        target = Math.min(target, 8.5);
      }
      // Clean bending rings at knees, elbows, shoulders & hips
      if (
        Math.abs(my - kneeYMm) < 42 ||
        Math.abs(my - elbowLYMm) < 38 ||
        Math.abs(my - crotchYMm) < 48 ||
        my < 110
      ) {
        target = Math.min(target, 14.5);
      }
      return target;
    },
    evalSurface: evalBodyThicknessesM,
  });

  // Shared 360° Body+Head surface reference so separated Hair, Blusa & Shorts hug tightly!
  const bodyIdx = bodyBuilt.primaryIdx;
  const bodyMaxSd = bodyBuilt.primaryMaxSd;
  const bodySurface: BodyMoldSurface360 = {
    evalSignedDistMm: (mx, my) => (bodyIdx ? fastSignedDist(mx, my, bodyIdx) : -10),
    evalZCenter: (mx, my) => evalSpineZCenterM(mx, my),
    evalZFront: (mx, my) => {
      const sd = bodyIdx ? Math.max(0, fastSignedDist(mx, my, bodyIdx)) : 0;
      return evalBodyThicknessesM(mx, my, sd, bodyMaxSd, sd <= 0).zFront;
    },
    evalZBack: (mx, my) => {
      const sd = bodyIdx ? Math.max(0, fastSignedDist(mx, my, bodyIdx)) : 0;
      return evalBodyThicknessesM(mx, my, sd, bodyMaxSd, sd <= 0).zBack;
    },
  };

  // 6. Select source capture for Separated Wardrobe & Hair (Panel 3 `dressedCapture` if 3-view datasheet!)
  const wCap = dressedCap ?? capture;
  const wFront = wCap.views.front;
  const wGd = wCap.geometryData;
  const wLm = wGd.landmarks;
  const wFullHairMask =
    wGd.hairMask ||
    (() => {
      const m = new Uint8Array(wFront.w * wFront.h);
      for (let i = 0; i < wFront.w * wFront.h; i++) {
        if (wGd.hairFrontMask[i] || wGd.hairBackMask[i]) m[i] = 1;
      }
      return m;
    })();

  // Align Panel 3 dressed proportions onto Panel 1 bald mannequin's exact chin & pelvis height!
  let wardrobeAlignOffsetMm: [number, number] = [0, 0];
  let wardrobeAlignScaleXY: [number, number] = [1, 1];
  if (dressedCap) {
    const wFgH = Math.max(1, wFront.maxY - wFront.minY);
    const wMmScale = (targetH * 1000) / wFgH;
    const wChinY = (wFront.maxY - wLm.chinY * wFront.h) * wMmScale;
    const wCrotchY = (wFront.maxY - wLm.crotchY * wFront.h) * wMmScale;
    const srcSpan = Math.max(200, wChinY - wCrotchY);
    const dstSpan = Math.max(200, chinYMm - crotchYMm);
    const scY = clamp(dstSpan / srcSpan, 0.90, 1.12);
    const offY = clamp(chinYMm - wChinY * scY, -65, 65);
    wardrobeAlignScaleXY = [1.0, scY];
    wardrobeAlignOffsetMm = [0, offY];
  }

  // 7. Build Tight-Fitting Separated 360° Blusa, Shorts & Cabelo Meshes!
  const topBuilt = buildWatertight360Shell(wFront, wLm, wGd.dogField, targetH, {
    mask: wGd.topMask,
    simplifyEps: 0.95,
    minAreaPx: 24,
    maxLoops: 2,
    baseEdgeWorldMm: 22.0,
    dogFineEdgeWorldMm: 13.5,
    maxPasses: 2,
    contourSmoothPasses: 3,
    meshSmoothPasses: 2,
    rimExpandMm: 4.5,
    splitFrontBackUvAtlas: true,
    alignOffsetMm: wardrobeAlignOffsetMm,
    alignScaleXY: wardrobeAlignScaleXY,
    evalSurface: (mx, my, sd, maxSd, isBoundary) => {
      const zC = bodySurface.evalZCenter(mx, my);
      const bF = bodySurface.evalZFront(mx, my);
      const bB = bodySurface.evalZBack(mx, my);
      const localDome = isBoundary ? 0 : sculptedAnatomicalProfile(clamp01(sd / Math.max(16, maxSd * 0.70)));
      const clearance = 0.0085 + localDome * 0.0040;
      return {
        zCenter: zC,
        zFront: Math.max(zC + 0.009, bF + clearance),
        zBack: Math.min(zC - 0.009, bB - clearance),
      };
    },
  });

  const bottomBuilt = buildWatertight360Shell(wFront, wLm, wGd.dogField, targetH, {
    mask: wGd.bottomMask,
    simplifyEps: 0.95,
    minAreaPx: 24,
    maxLoops: 2,
    baseEdgeWorldMm: 22.0,
    dogFineEdgeWorldMm: 13.5,
    maxPasses: 2,
    contourSmoothPasses: 3,
    meshSmoothPasses: 2,
    rimExpandMm: 5.0,
    splitFrontBackUvAtlas: true,
    alignOffsetMm: wardrobeAlignOffsetMm,
    alignScaleXY: wardrobeAlignScaleXY,
    evalSurface: (mx, my, sd, maxSd, isBoundary) => {
      const zC = bodySurface.evalZCenter(mx, my);
      const bF = bodySurface.evalZFront(mx, my);
      const bB = bodySurface.evalZBack(mx, my);
      const localDome = isBoundary ? 0 : sculptedAnatomicalProfile(clamp01(sd / Math.max(16, maxSd * 0.70)));
      const clearance = 0.0095 + localDome * 0.0042;
      return {
        zCenter: zC,
        zFront: Math.max(zC + 0.010, bF + clearance),
        zBack: Math.min(zC - 0.010, bB - clearance),
      };
    },
  });

  const hairFrontBuilt = buildWatertight360Shell(wFront, wLm, wGd.dogField, targetH, {
    mask: wFullHairMask,
    simplifyEps: 0.90,
    minAreaPx: 22,
    maxLoops: 3,
    baseEdgeWorldMm: 18.5,
    dogFineEdgeWorldMm: 11.5,
    maxPasses: 2,
    contourSmoothPasses: 3,
    meshSmoothPasses: 2,
    splitFrontBackUvAtlas: true,
    alignOffsetMm: wardrobeAlignOffsetMm,
    alignScaleXY: wardrobeAlignScaleXY,
    evalSurface: (mx, my, sd, maxSd, isBoundary) => {
      const bodySd = bodySurface.evalSignedDistMm(mx, my);
      const localDome = isBoundary ? 0 : sculptedAnatomicalProfile(clamp01(sd / Math.max(14, maxSd * 0.65)));
      if (bodySd > 0) {
        const bF = bodySurface.evalZFront(mx, my);
        const frontZ = bF + 0.006 + localDome * 0.007;
        const innerBackZ = bF + 0.0018;
        return {
          zCenter: (frontZ + innerBackZ) * 0.5,
          zFront: frontZ,
          zBack: innerBackZ,
        };
      }
      const zMid = bodySurface.evalZCenter(mx, my) - 0.002;
      const thick = 0.011 + localDome * 0.016;
      return {
        zCenter: zMid,
        zFront: zMid + thick,
        zBack: zMid - thick * 1.15,
      };
    },
  });

  const hairBackBuilt = buildWatertight360Shell(wFront, wLm, wGd.dogField, targetH, {
    mask: wGd.hairBackMask,
    simplifyEps: 1.0,
    minAreaPx: 24,
    maxLoops: 2,
    baseEdgeWorldMm: 21.0,
    dogFineEdgeWorldMm: 13.0,
    maxPasses: 2,
    contourSmoothPasses: 3,
    meshSmoothPasses: 2,
    rimExpandMm: 3.2,
    splitFrontBackUvAtlas: true,
    alignOffsetMm: wardrobeAlignOffsetMm,
    alignScaleXY: wardrobeAlignScaleXY,
    evalSurface: (mx, my, sd, maxSd, isBoundary) => {
      const bodySd = bodySurface.evalSignedDistMm(mx, my);
      const localDome = isBoundary ? 0 : sculptedAnatomicalProfile(clamp01(sd / Math.max(18, maxSd * 0.65)));
      const behindEarZ = bodySurface.evalZCenter(mx, my) - 0.014;
      const bB = bodySd > 0 ? bodySurface.evalZBack(mx, my) : behindEarZ;
      const innerZ = Math.min(bB + 0.003, behindEarZ);
      const outerBackZ = Math.min(innerZ, bB) - (0.010 + localDome * 0.014);
      return {
        zCenter: (innerZ + outerBackZ) * 0.5,
        zFront: innerZ,
        zBack: outerBackZ,
      };
    },
  });

  // 8. High-Res UV Projection Textures with Mask-Aware Inpainting!
  const pal = wCap.palette;
  const skinRgb = parseHexRgb255(capture.palette.skin, [236, 195, 180]);
  const topRgb = parseHexRgb255(pal.top, [56, 92, 179]);
  const shortsRgb = parseHexRgb255(pal.bottom, [58, 83, 108]);
  const hairRgb = parseHexRgb255(pal.hair, [84, 82, 119]);
  const hairHiRgb = parseHexRgb255(pal.hairHighlight, [120, 116, 149]);

  // Body UV projection: 100% full sharp Panel 1 pixels in bald mannequin mode!
  let exposedBodyMask: Uint8Array;
  if (isBaldMannequin) {
    exposedBodyMask = unifiedBodyMask;
  } else {
    const browTopPxY = Math.round(eyePxY - (eyeRadYMm * 1.65) / mmScale);
    exposedBodyMask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (!unifiedBodyMask[i]) continue;
        if (fullHairMaskFront[i] || gd.topMask[i] || gd.bottomMask[i]) continue;
        if (y <= browTopPxY) {
          let nearHair = false;
          for (let dy = -2; dy <= 2 && !nearHair; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -2; dx <= 2; dx++) {
              const xx = x + dx;
              if (xx >= 0 && xx < w && fullHairMaskFront[yy * w + xx]) {
                nearHair = true;
                break;
              }
            }
          }
          const i4 = i * 4;
          const r = front.rgba[i4], g = front.rgba[i4 + 1], b = front.rgba[i4 + 2];
          const isHairTone = b >= r * 0.90 && r < 165 && r + g + b < 480;
          if (nearHair || isHairTone) continue;
        }
        exposedBodyMask[i] = 1;
      }
    }
  }

  const bodyAtlasTex = buildProjectedLayerAtlasTexture(front, lm, exposedBodyMask, skinRgb, 'body');
  const topAtlasTex = buildProjectedLayerAtlasTexture(wFront, wLm, wGd.topMask, topRgb, 'top');
  const shortsAtlasTex = buildProjectedLayerAtlasTexture(wFront, wLm, wGd.bottomMask, shortsRgb, 'shorts');
  const hairAtlasTex = buildProjectedLayerAtlasTexture(wFront, wLm, wFullHairMask, hairRgb, 'hair', hairHiRgb);

  // 9. BUILD THE REAL 80-BONE ARTICULATED SKELETON INSIDE HER GENERATED MESH!
  const rig = buildProcedural80BoneRig(
    lm,
    toWorldM,
    (mxMm, myMm) => bodySurface.evalZCenter(mxMm, myMm),
    (mxMm, myMm) => bodySurface.evalZFront(mxMm, myMm),
    headCenterXMm * 0.001,
    chinYMm * 0.001,
    eyeRadYMm * 0.001
  );

  const skinMetaBase = {
    crotchY: crotchYMm * 0.001,
    pelvisY: pelvisYMm * 0.001,
    waistY: waistYMm * 0.001,
    bustY: bustYMm * 0.001,
    shoulderY: shoulderYMm * 0.001,
    neckY: neckYMm * 0.001,
    chinY: chinYMm * 0.001,
    mouthY: mouthYMm * 0.001,
    mouthHalfW: mouthHalfWMm * 0.001,
    eyeY: eyeYMm * 0.001,
    eyeLX: eyeLXMm * 0.001,
    eyeRX: eyeRXMm * 0.001,
    eyeRadX: eyeRadXMm * 0.001,
    eyeRadY: eyeRadYMm * 0.001,
    headCenterX: headCenterXMm * 0.001,
    headRx: headRxMm * 0.001,
    headMidZ: bodySurface.evalZCenter(headCenterXMm, eyeYMm),
  };

  skinProceduralGeometry(bodyBuilt.geometry, rig, { ...skinMetaBase, layer: 'body' });
  skinProceduralGeometry(topBuilt.geometry, rig, { ...skinMetaBase, layer: 'top' });
  skinProceduralGeometry(bottomBuilt.geometry, rig, { ...skinMetaBase, layer: 'shorts' });
  skinProceduralGeometry(hairFrontBuilt.geometry, rig, { ...skinMetaBase, layer: 'hair' });
  skinProceduralGeometry(hairBackBuilt.geometry, rig, { ...skinMetaBase, layer: 'hair' });

  // 10. Assemble 80-Bone Skinned Procedural Character + Wireframe Overlays
  const bodyMat = createSoftSssSkinMaterial(bodyAtlasTex);
  const topMat = createTexturedClothMaterial(topAtlasTex, 0.76);
  const bottomMat = createTexturedClothMaterial(shortsAtlasTex, 0.82);
  const hairMat = createTexturedHairMaterial(hairAtlasTex);

  const wireResources: Array<{ geo: THREE.WireframeGeometry; mat: THREE.LineBasicMaterial }> = [];

  const bodyMesh = new THREE.SkinnedMesh(bodyBuilt.geometry, bodyMat);
  bodyMesh.name = `UnifiedBody360_${dna.id}`;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.frustumCulled = false;
  bodyMesh.add(rig.rootBone);
  bodyMesh.bind(rig.skeleton);
  wireResources.push(attachWireframeOverlay(bodyMesh, '#2b323c', 0.36, false));

  const topMesh = new THREE.SkinnedMesh(topBuilt.geometry, topMat);
  topMesh.name = `MoldTop360_${dna.id}`;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  topMesh.frustumCulled = false;
  topMesh.bind(rig.skeleton);
  wireResources.push(attachWireframeOverlay(topMesh, '#1c3048', 0.40, false));

  const shortsMesh = new THREE.SkinnedMesh(bottomBuilt.geometry, bottomMat);
  shortsMesh.name = `MoldShorts360_${dna.id}`;
  shortsMesh.castShadow = true;
  shortsMesh.receiveShadow = true;
  shortsMesh.frustumCulled = false;
  shortsMesh.bind(rig.skeleton);
  wireResources.push(attachWireframeOverlay(shortsMesh, '#172330', 0.40, false));

  const hairGroup = new THREE.Group();
  hairGroup.name = `MoldHair360_${dna.id}`;

  const hairFrontMesh = new THREE.SkinnedMesh(hairFrontBuilt.geometry, hairMat);
  hairFrontMesh.name = `MoldHairFront_${dna.id}`;
  hairFrontMesh.castShadow = true;
  hairFrontMesh.receiveShadow = true;
  hairFrontMesh.frustumCulled = false;
  hairFrontMesh.bind(rig.skeleton);
  wireResources.push(attachWireframeOverlay(hairFrontMesh, '#2d2944', 0.38, false));

  const hairBackMesh = new THREE.SkinnedMesh(hairBackBuilt.geometry, hairMat);
  hairBackMesh.name = `MoldHairBack_${dna.id}`;
  hairBackMesh.castShadow = true;
  hairBackMesh.receiveShadow = true;
  hairBackMesh.frustumCulled = false;
  hairBackMesh.bind(rig.skeleton);
  wireResources.push(attachWireframeOverlay(hairBackMesh, '#2d2944', 0.38, false));

  hairGroup.add(hairFrontMesh, hairBackMesh);

  const skeletonHelper = new THREE.SkeletonHelper(rig.rootBone);
  skeletonHelper.visible = false;

  const rootGroup = new THREE.Group();
  rootGroup.name = `ProceduralRig80Mesh360_${dna.id}`;
  rootGroup.add(bodyMesh);
  rootGroup.add(topMesh);
  rootGroup.add(shortsMesh);
  rootGroup.add(hairGroup);
  rootGroup.add(skeletonHelper);

  // World-space landmarks for camera framing
  const toWorld = (nx: number, ny: number, z = 0.04): Vec3 => [
    ((nx * w - lm.centerX * w) / fgH) * targetH,
    ((maxY - ny * h) / fgH) * targetH,
    z,
  ];
  const yWorld = (ny: number) => ((maxY - ny * h) / fgH) * targetH;

  const crownY = yWorld(lm.crownY);
  const chinY = chinYMm * 0.001;
  const headCenterY = headCyMm * 0.001;
  const headRzFront = bodySurface.evalZFront(headCenterXMm, eyeYMm);
  const headRzBack = bodySurface.evalZBack(headCenterXMm, eyeYMm);
  const eyeLPos = toWorld(lm.eyeL[0], lm.eyeL[1], headRzFront);
  const eyeRPos = toWorld(lm.eyeR[0], lm.eyeR[1], headRzFront);

  const landmarks: MeasuredCharacterLandmarks = {
    scale: targetH,
    floorY: 0,
    totalHeight: targetH,
    pelvisY: yWorld(lm.pelvisY),
    waistY: yWorld(lm.waistY),
    bustY: yWorld(lm.bustY),
    shoulderY: yWorld((lm.shoulderL[1] + lm.shoulderR[1]) * 0.5),
    neckBaseY: yWorld(lm.neckY),
    headCenterY,
    crownY,
    eyeL: eyeLPos,
    eyeR: eyeRPos,
    eyeRadius: Math.max(0.012, lm.eyeRadiusNorm * targetH),
    noseTip: toWorld(lm.noseTip[0], lm.noseTip[1], headRzFront + 0.011),
    mouthCenter: toWorld(lm.mouthCenter[0], lm.mouthCenter[1], headRzFront),
    mouthWidth: Math.max(0.025, lm.mouthWidthNorm * targetH),
    chinPos: [headCenterXMm * 0.001, chinY, headRzFront - 0.01],
    browL: [eyeLPos, eyeLPos],
    browR: [eyeRPos, eyeRPos],
    upperEyeArcL: [eyeLPos, eyeLPos],
    upperEyeArcR: [eyeRPos, eyeRPos],
    lowerEyeArcL: [eyeLPos, eyeLPos],
    lowerEyeArcR: [eyeRPos, eyeRPos],
    shoulderL: toWorld(lm.shoulderL[0], lm.shoulderL[1], 0.01),
    shoulderR: toWorld(lm.shoulderR[0], lm.shoulderR[1], 0.01),
    elbowL: toWorld(lm.elbowL[0], lm.elbowL[1], 0.01),
    elbowR: toWorld(lm.elbowR[0], lm.elbowR[1], 0.01),
    wristL: toWorld(lm.wristL[0], lm.wristL[1], 0.01),
    wristR: toWorld(lm.wristR[0], lm.wristR[1], 0.01),
    hipL: toWorld(lm.hipL[0], lm.hipL[1], 0.01),
    hipR: toWorld(lm.hipR[0], lm.hipR[1], 0.01),
    kneeL: toWorld(lm.kneeL[0], lm.kneeL[1], 0.01),
    kneeR: toWorld(lm.kneeR[0], lm.kneeR[1], 0.01),
    ankleL: toWorld(lm.ankleL[0], lm.ankleL[1], 0.01),
    ankleR: toWorld(lm.ankleR[0], lm.ankleR[1], 0.01),
    footBoundsL: { minX: 0.02, maxX: 0.10, minY: 0, maxY: 0.06, minZ: -0.02, maxZ: 0.08 },
    footBoundsR: { minX: -0.10, maxX: -0.02, minY: 0, maxY: 0.06, minZ: -0.02, maxZ: 0.08 },
    headBounds: {
      minX: -headRxMm * 0.001,
      maxX: headRxMm * 0.001,
      minY: chinY,
      maxY: crownY,
      minZ: headRzBack,
      maxZ: headRzFront,
    },
    restPoseInfo: {
      isReferenceProcedural: true,
      armAngleL: rig.armAngleL,
      armAngleR: rig.armAngleR,
    },
  };

  const emptyGrp = () => new THREE.Group();
  const totalTriangles =
    bodyBuilt.triangleCount +
    topBuilt.triangleCount +
    bottomBuilt.triangleCount +
    hairFrontBuilt.triangleCount +
    hairBackBuilt.triangleCount;

  return {
    rootGroup,
    bodyMesh,
    skeleton: rig.skeleton,
    bones: rig.bones,
    restBoneQuats: rig.restBoneQuats,
    restBonePos: rig.restBonePos,
    skeletonHelper,
    landmarks,
    wardrobeMeshes: [topMesh, shortsMesh, hairGroup],
    faceParts: {
      eyeLGroup: emptyGrp(),
      eyeRGroup: emptyGrp(),
      upperLashL: emptyGrp(),
      upperLashR: emptyGrp(),
      browL: emptyGrp(),
      browR: emptyGrp(),
      teethUpper: emptyGrp(),
      teethLower: emptyGrp(),
      tongue: emptyGrp(),
    },
    stats: {
      boneCount: rig.skeleton.bones.length,
      bodyVertices: bodyBuilt.vertexCount,
      bodyTriangles: bodyBuilt.triangleCount,
      totalTriangles,
    },
    dispose: () => {
      bodyBuilt.geometry.dispose();
      bodyMat.dispose();
      bodyAtlasTex.dispose();
      topBuilt.geometry.dispose();
      topMat.dispose();
      topAtlasTex.dispose();
      bottomBuilt.geometry.dispose();
      bottomMat.dispose();
      shortsAtlasTex.dispose();
      hairFrontBuilt.geometry.dispose();
      hairBackBuilt.geometry.dispose();
      hairMat.dispose();
      hairAtlasTex.dispose();
      for (const wr of wireResources) {
        wr.geo.dispose();
        wr.mat.dispose();
      }
      skeletonHelper.dispose();
    },
  };
}
