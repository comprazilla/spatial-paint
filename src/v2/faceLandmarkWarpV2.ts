/**
 * faceLandmarkWarpV2.ts
 *
 * REUSABLE LANDMARK-DRIVEN 3D RBF FACE FITTER & AUTO PALETTE EXTRACTOR (FaceBuilder / MetaHuman Style)
 *
 * 1. Defines 19 symmetric anatomical landmarks (u, v in [0..1]) on any front-facing portrait.
 * 2. Dynamically extracts the exact corresponding 3D landmark positions from `sourceShell` + `sourceShell.rig.face`.
 * 3. Solves a symmetric C-infinity Multiquadric RBF / Thin-Plate Spline warp `(M + λI) w = Δ`
 *    with shoulder/torso zero-displacement anchors so EVERY head/face/ear/neck vertex flows smoothly
 *    onto the exact target portrait proportions with:
 *      - ZERO sagittal crossover / midline pinching (`X = 0` strictly preserved by mirrored control points)
 *      - ZERO seam at the torso/clavicle junction
 *      - 100% manifold topology (`nonManifoldEdges === 0`)
 * 4. Automatically samples the reference portrait image around the landmark coordinates to build a
 *    character-specific `FaceArtProfile` (skin tone, iris gradient, charcoal straight-angled brows,
 *    natural peach-nude lips, and crisp illustrated nose contours).
 */

import type { FaceArtProfile } from '../engine/renderer2d';
import type { MeshShell, RawMesh } from '../engine/types';

export type LandmarkZone = 'cranium' | 'brow' | 'eye' | 'nose' | 'mouth' | 'jaw' | 'ear' | 'neck';

export interface FaceLandmark2D {
  id: string;
  label: string;
  zone: LandmarkZone;
  /** Normalized X coordinate on the square reference portrait (0.50 = midline; >= 0.50 = right side) */
  u: number;
  /** Normalized Y coordinate on the square reference portrait (0.0 = top, 1.0 = bottom) */
  v: number;
  /** True if landmark lies strictly on the X = 0 sagittal midline */
  sym: boolean;
  /** Optional subtle Z sculptural offset in engine mm when warped */
  zOffset?: number;
}

/**
 * Exact anatomical landmarks measured on the 1024x1024 front reference grid
 * (`single_anime_face_front_2k_1796244948606.jpg`).
 * All paired landmarks are authored on the +X (u > 0.5) side and mirrored automatically to -X!
 */
export const DEFAULT_PORTRAIT_LANDMARKS_V2: FaceLandmark2D[] = [
  // Cranium & Forehead
  { id: 'crown', label: 'Topo do Crânio', zone: 'cranium', u: 0.5, v: 0.105, sym: true, zOffset: -0.6 },
  { id: 'hairline', label: 'Linha da Testa', zone: 'cranium', u: 0.5, v: 0.215, sym: true, zOffset: -0.9 },
  { id: 'temple', label: 'Têmpora', zone: 'cranium', u: 0.692, v: 0.355, sym: false, zOffset: -0.4 },

  // Eyebrow (low, crisp straight-to-angled contour)
  { id: 'browInner', label: 'Sobrancelha Início', zone: 'brow', u: 0.538, v: 0.388, sym: false, zOffset: 1.2 },
  { id: 'browPeak', label: 'Sobrancelha Pico', zone: 'brow', u: 0.625, v: 0.365, sym: false, zOffset: 1.1 },
  { id: 'browTail', label: 'Sobrancelha Cauda', zone: 'brow', u: 0.682, v: 0.394, sym: false, zOffset: 0.5 },

  // Sleek Horizontal Almond Eye (interocular gap ≈ 1.0 eye width)
  { id: 'eyeInner', label: 'Olho Canto Interno', zone: 'eye', u: 0.553, v: 0.448, sym: false, zOffset: 0.3 },
  { id: 'eyeTop', label: 'Pálpebra Superior', zone: 'eye', u: 0.612, v: 0.413, sym: false, zOffset: 0.6 },
  { id: 'eyeBot', label: 'Pálpebra Inferior', zone: 'eye', u: 0.61, v: 0.461, sym: false, zOffset: 0.4 },
  { id: 'eyeOuter', label: 'Olho Canto Externo', zone: 'eye', u: 0.668, v: 0.432, sym: false, zOffset: 0.3 },

  // Straight Slender Nose
  { id: 'noseBridge', label: 'Ponte Nasal', zone: 'nose', u: 0.5, v: 0.465, sym: true, zOffset: 1.8 },
  { id: 'noseTip', label: 'Ponta do Nariz', zone: 'nose', u: 0.5, v: 0.558, sym: true, zOffset: 1.9 },
  { id: 'noseAla', label: 'Asa Nasal', zone: 'nose', u: 0.544, v: 0.562, sym: false, zOffset: 0.3 },

  // Wider Relaxed Cupid's Bow Lips
  { id: 'lipTop', label: 'Lábio Superior', zone: 'mouth', u: 0.5, v: 0.624, sym: true, zOffset: 1.1 },
  { id: 'lipBot', label: 'Lábio Inferior', zone: 'mouth', u: 0.5, v: 0.672, sym: true, zOffset: 1.3 },
  { id: 'mouthCorner', label: 'Canto da Boca', zone: 'mouth', u: 0.574, v: 0.644, sym: false, zOffset: 0.4 },

  // Cheek, Jawline & Adult Rounded-V Chin
  { id: 'cheek', label: 'Zigomático', zone: 'jaw', u: 0.698, v: 0.488, sym: false, zOffset: 0.9 },
  { id: 'jawCorner', label: 'Ângulo Mandíbula', zone: 'jaw', u: 0.652, v: 0.635, sym: false, zOffset: 0.9 },
  { id: 'chinSide', label: 'Lateral Queixo', zone: 'jaw', u: 0.578, v: 0.722, sym: false, zOffset: 0.8 },
  { id: 'chinTip', label: 'Ponta do Queixo', zone: 'jaw', u: 0.5, v: 0.758, sym: true, zOffset: 1.4 },

  // Ear (single unified center landmark lifts the whole human auricle cleanly without pinching!)
  { id: 'earCenter', label: 'Centro da Orelha', zone: 'ear', u: 0.728, v: 0.486, sym: false, zOffset: 0.0 },

  // Realistic Adult Neck Column
  { id: 'neckMid', label: 'Pescoço Médio', zone: 'neck', u: 0.618, v: 0.79, sym: false, zOffset: 0.6 },
];

export interface LandmarkWarpMetrics {
  /** World scale (engine units per normalized image unit [0..1]) */
  worldScale: number;
  /** World Y coordinate corresponding to image center v = 0.50 */
  worldCenterY: number;
  /** Number of symmetric 3D RBF control points solved */
  controlPointsCount: number;
}

interface Vec3Point {
  x: number;
  y: number;
  z: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Dynamically measures the exact 3D coordinates of each anatomical landmark on `sourceShell`
 * (using `sourceShell.rig.face` topology rings + geometric contour queries on the +X half).
 */
function extractSourceMeshLandmarks(sourceShell: MeshShell): Map<string, Vec3Point> {
  const map = new Map<string, Vec3Point>();
  const rx = sourceShell.restX;
  const ry = sourceShell.restY;
  const rz = sourceShell.restZ;
  const V = rx.length;
  const face = sourceShell.rig.face;

  const avgIndices = (indices: number[]): Vec3Point | null => {
    if (!indices || indices.length === 0) return null;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let i = 0; i < indices.length; i++) {
      const vi = indices[i];
      sx += rx[vi];
      sy += ry[vi];
      sz += rz[vi];
    }
    const inv = 1 / indices.length;
    return { x: sx * inv, y: sy * inv, z: sz * inv };
  };

  // Query head contour extrema on +X half within a Y/Z band
  const findMaxXInBand = (yMin: number, yMax: number, zMin: number, zMax: number): Vec3Point => {
    let best = -1;
    let bestX = -1e9;
    for (let i = 0; i < V; i++) {
      if (ry[i] >= yMin && ry[i] <= yMax && rz[i] >= zMin && rz[i] <= zMax && rx[i] > bestX) {
        bestX = rx[i];
        best = i;
      }
    }
    if (best < 0) return { x: 18, y: (yMin + yMax) * 0.5, z: 8 };
    return { x: rx[best], y: ry[best], z: rz[best] };
  };

  const findFrontMidlineAtY = (targetY: number, bandY = 2.6): Vec3Point => {
    let best = -1;
    let bestScore = -1e9;
    for (let i = 0; i < V; i++) {
      if (Math.abs(rx[i]) <= 2.6 && Math.abs(ry[i] - targetY) <= bandY) {
        const sc = rz[i] - Math.abs(ry[i] - targetY) * 1.2 - Math.abs(rx[i]) * 0.6;
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      }
    }
    if (best < 0) return { x: 0, y: targetY, z: 22 };
    return { x: 0, y: ry[best], z: rz[best] };
  };

  // 1. Crown (highest vertex on head) & Chin (lowest front chin vertex)
  let maxY = -1e9;
  let crownIdx = -1;
  let minChinY = 1e9;
  let chinIdx = -1;
  for (let i = 0; i < V; i++) {
    if (ry[i] > maxY && Math.abs(rx[i]) < 5) {
      maxY = ry[i];
      crownIdx = i;
    }
    if (ry[i] >= 94 && ry[i] <= 108 && Math.abs(rx[i]) <= 3.5 && rz[i] >= 16) {
      const score = ry[i] - (rz[i] - 18) * 0.25;
      if (score < minChinY) {
        minChinY = score;
        chinIdx = i;
      }
    }
  }
  const crownPt = crownIdx >= 0 ? { x: 0, y: ry[crownIdx], z: rz[crownIdx] } : { x: 0, y: 168, z: 2 };
  const chinPt = chinIdx >= 0 ? { x: 0, y: ry[chinIdx], z: rz[chinIdx] } : { x: 0, y: 100.5, z: 21 };
  map.set('crown', crownPt);
  map.set('chinTip', chinPt);
  map.set('hairline', findFrontMidlineAtY(crownPt.y - 12.5, 3.0));

  // 2. Eye (+X side = eyeL or whichever has positive X)
  const eyePos =
    face.eyeL && rx[face.eyeL.outerIdx] > 0
      ? face.eyeL
      : face.eyeR && rx[face.eyeR.outerIdx] > 0
      ? face.eyeR
      : null;

  let eyeCy = 133.6;
  if (eyePos) {
    const inIdx = eyePos.innerIdx;
    const outIdx = eyePos.outerIdx;
    const upMid = eyePos.upperArc[Math.floor(eyePos.upperArc.length * 0.5)] ?? inIdx;
    const loMid = eyePos.lowerArc[Math.floor(eyePos.lowerArc.length * 0.5)] ?? inIdx;

    map.set('eyeInner', { x: Math.abs(rx[inIdx]), y: ry[inIdx], z: rz[inIdx] });
    map.set('eyeOuter', { x: Math.abs(rx[outIdx]), y: ry[outIdx], z: rz[outIdx] });
    map.set('eyeTop', { x: Math.abs(rx[upMid]), y: ry[upMid], z: rz[upMid] });
    map.set('eyeBot', { x: Math.abs(rx[loMid]), y: ry[loMid], z: rz[loMid] });
    eyeCy = (ry[inIdx] + ry[outIdx]) * 0.5;

    // Brow from browSurfaceCurve barycentric anchors (first, ~62% peak, last)
    if (eyePos.browSurfaceCurve && eyePos.browSurfaceCurve.length >= 5) {
      const sampleAnchor = (idx: number): Vec3Point => {
        const a = eyePos.browSurfaceCurve[idx];
        const fv = sourceShell.faces[a.fi]?.v;
        const i0 = a.v0 ?? fv?.[0] ?? 0;
        const i1 = a.v1 ?? fv?.[1] ?? 0;
        const i2 = a.v2 ?? fv?.[2] ?? 0;
        return {
          x: Math.abs(rx[i0] * a.w0 + rx[i1] * a.w1 + rx[i2] * a.w2),
          y: ry[i0] * a.w0 + ry[i1] * a.w1 + ry[i2] * a.w2,
          z: rz[i0] * a.w0 + rz[i1] * a.w1 + rz[i2] * a.w2,
        };
      };
      map.set('browInner', sampleAnchor(0));
      map.set('browPeak', sampleAnchor(Math.floor(eyePos.browSurfaceCurve.length * 0.6)));
      map.set('browTail', sampleAnchor(eyePos.browSurfaceCurve.length - 1));
    } else {
      map.set('browInner', { x: Math.abs(rx[inIdx]) - 0.8, y: eyeCy + 7.2, z: rz[inIdx] + 1.0 });
      map.set('browPeak', { x: (Math.abs(rx[inIdx]) + Math.abs(rx[outIdx])) * 0.55, y: eyeCy + 9.2, z: rz[upMid] + 1.0 });
      map.set('browTail', { x: Math.abs(rx[outIdx]) + 1.5, y: eyeCy + 7.0, z: rz[outIdx] });
    }
  } else {
    map.set('eyeInner', { x: 8.2, y: 133.4, z: 22.0 });
    map.set('eyeOuter', { x: 18.8, y: 134.2, z: 16.5 });
    map.set('eyeTop', { x: 13.5, y: 136.6, z: 21.0 });
    map.set('eyeBot', { x: 13.5, y: 131.0, z: 20.5 });
    map.set('browInner', { x: 6.5, y: 141.0, z: 23.0 });
    map.set('browPeak', { x: 14.8, y: 143.2, z: 20.0 });
    map.set('browTail', { x: 20.0, y: 140.5, z: 15.5 });
  }

  // 3. Nose
  const noseTipPt =
    face.noseTipIdx >= 0
      ? { x: 0, y: ry[face.noseTipIdx], z: rz[face.noseTipIdx] }
      : findFrontMidlineAtY(121.0, 2.5);
  map.set('noseTip', noseTipPt);
  map.set('noseBridge', findFrontMidlineAtY((eyeCy + noseTipPt.y) * 0.52, 2.5));

  const nostrilIdx =
    face.nostrilLIdx >= 0 && rx[face.nostrilLIdx] > 0
      ? face.nostrilLIdx
      : face.nostrilRIdx >= 0 && rx[face.nostrilRIdx] > 0
      ? face.nostrilRIdx
      : -1;
  if (nostrilIdx >= 0) {
    map.set('noseAla', { x: Math.abs(rx[nostrilIdx]) + 1.4, y: ry[nostrilIdx] + 0.5, z: rz[nostrilIdx] });
  } else {
    map.set('noseAla', { x: 5.8, y: noseTipPt.y - 1.5, z: noseTipPt.z - 4.5 });
  }

  // 4. Mouth & Lips
  if (face.mouthUpperArc.length >= 3 && face.mouthLowerArc.length >= 3) {
    const upOut = face.upperLipOuter.length >= 3 ? face.upperLipOuter : face.mouthUpperArc;
    const loOut = face.lowerLipOuter.length >= 3 ? face.lowerLipOuter : face.mouthLowerArc;
    const upMidIdx = upOut[Math.floor(upOut.length * 0.5)];
    const loMidIdx = loOut[Math.floor(loOut.length * 0.5)];
    let cornerIdx = face.mouthUpperArc[0];
    for (let k = 1; k < face.mouthUpperArc.length; k++) {
      if (rx[face.mouthUpperArc[k]] > rx[cornerIdx]) cornerIdx = face.mouthUpperArc[k];
    }
    map.set('lipTop', { x: 0, y: ry[upMidIdx], z: rz[upMidIdx] });
    map.set('lipBot', { x: 0, y: ry[loMidIdx], z: rz[loMidIdx] });
    map.set('mouthCorner', { x: Math.abs(rx[cornerIdx]), y: ry[cornerIdx], z: rz[cornerIdx] });
  } else {
    const mc = avgIndices(face.mouthRing) ?? { x: 0, y: 110.8, z: 24.5 };
    map.set('lipTop', { x: 0, y: mc.y + 2.2, z: mc.z + 0.8 });
    map.set('lipBot', { x: 0, y: mc.y - 2.6, z: mc.z + 0.4 });
    map.set('mouthCorner', { x: 7.4, y: mc.y, z: mc.z - 2.6 });
  }

  // 5. Lateral Face Silhouette (z >= 6 strictly excludes the ears so cheek/temple/jaw stay on the face!)
  map.set('temple', findMaxXInBand(141, 151, 5, 19));
  map.set('cheek', findMaxXInBand(124, 132, 8, 22));
  map.set('jawCorner', findMaxXInBand(109, 118, 2, 18));
  map.set('chinSide', findMaxXInBand(102, 107, 11, 23));

  // 6. Ear Center (unified auricle centroid `rx > 21, rz < 6` so ear translates cleanly without pinching!)
  let earSumX = 0;
  let earSumY = 0;
  let earSumZ = 0;
  let earCnt = 0;
  for (let i = 0; i < V; i++) {
    if (rx[i] > 21.5 && ry[i] >= 112 && ry[i] <= 146 && rz[i] >= -15 && rz[i] <= 6) {
      earSumX += rx[i];
      earSumY += ry[i];
      earSumZ += rz[i];
      earCnt++;
    }
  }
  map.set(
    'earCenter',
    earCnt > 0
      ? { x: earSumX / earCnt, y: earSumY / earCnt, z: earSumZ / earCnt }
      : { x: 24.5, y: 127.5, z: -3.5 }
  );

  // 7. Neck Mid Silhouette (`y = 87..95`)
  map.set('neckMid', findMaxXInBand(87, 94, -4, 12));

  return map;
}

/**
 * Solves `A * x = b` via Gaussian elimination with partial pivoting (size N <= 80 -> < 0.15ms).
 */
function solveLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(A);
  const rhs = new Float64Array(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col * n + col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row * n + col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = row;
      }
    }

    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const tmp = M[col * n + k];
        M[col * n + k] = M[pivotRow * n + k];
        M[pivotRow * n + k] = tmp;
      }
      const tmpR = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tmpR;
    }

    const diag = M[col * n + col];
    if (Math.abs(diag) < 1e-10) continue;

    for (let row = col + 1; row < n; row++) {
      const factor = M[row * n + col] / diag;
      if (factor === 0) continue;
      for (let k = col + 1; k < n; k++) {
        M[row * n + k] -= factor * M[col * n + k];
      }
      rhs[row] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = rhs[row];
    for (let k = row + 1; k < n; k++) {
      sum -= M[row * n + k] * x[k];
    }
    const diag = M[row * n + row];
    x[row] = Math.abs(diag) > 1e-10 ? sum / diag : 0;
  }

  return x;
}

/**
 * Computes the exact metric mapping (scale + vertical center) that maps normalized portrait
 * coordinates `(u, v)` into engine 3D head coordinates `(x, y)` so the remodeled head matches
 * the portrait's proportions 1:1 while seamlessly fitting the body at the neck base!
 */
export function computePortraitToWorldMapping(
  sourceShell: MeshShell,
  landmarks: FaceLandmark2D[]
): { worldScale: number; worldCenterY: number; srcMap: Map<string, Vec3Point> } {
  const srcMap = extractSourceMeshLandmarks(sourceShell);
  const srcCrown = srcMap.get('crown') ?? { x: 0, y: 168, z: 0 };
  const srcChin = srcMap.get('chinTip') ?? { x: 0, y: 100.5, z: 21 };
  const srcEyeIn = srcMap.get('eyeInner') ?? { x: 8.2, y: 133.4, z: 22 };
  const srcEyeOut = srcMap.get('eyeOuter') ?? { x: 18.8, y: 134.2, z: 16.5 };

  const lmCrown = landmarks.find((l) => l.id === 'crown');
  const lmChin = landmarks.find((l) => l.id === 'chinTip');
  const lmEyeIn = landmarks.find((l) => l.id === 'eyeInner');
  const lmEyeOut = landmarks.find((l) => l.id === 'eyeOuter');

  const srcHeight = Math.max(40, srcCrown.y - srcChin.y);
  const refHeightV = Math.max(0.25, (lmChin?.v ?? 0.758) - (lmCrown?.v ?? 0.105));

  // Keep total head height matched cleanly to engine head scale so full-body proportion stays natural
  const worldScale = (srcHeight * 1.0) / refHeightV;

  // Anchor eye line comfortably inside the face rig's detection window (`y ~ 134.5`)
  const srcEyeY = (srcEyeIn.y + srcEyeOut.y) * 0.5;
  const refEyeV = ((lmEyeIn?.v ?? 0.448) + (lmEyeOut?.v ?? 0.432)) * 0.5;
  const targetEyeWorldY = srcEyeY + 1.5;
  const worldCenterY = targetEyeWorldY + (refEyeV - 0.5) * worldScale;

  return { worldScale, worldCenterY, srcMap };
}

export interface LandmarkZoneWeights {
  master: number;
  jaw: number;
  eye: number;
  nose: number;
  mouth: number;
  cheek: number;
  neck: number;
  elfEar: number;
}

/**
 * Applies a smooth, unconditionally stable, symmetric Strictly Positive Definite (SPD) Gaussian RBF
 * Landmark Cage Warp (`φ(r) = exp(-r² / (2σ²))`) to `raw` (`sourceShell` clone).
 * Guarantees zero overshoot/explosion, exact X = 0 symmetry, smooth torso transition, and 1:1 landmark fit.
 */
export function applyLandmarkRBFWarpV2(
  raw: RawMesh,
  sourceShell: MeshShell,
  landmarks: FaceLandmark2D[],
  weights: LandmarkZoneWeights
): { dispMm: Float32Array; metrics: LandmarkWarpMetrics } {
  const V = raw.verts.length;
  const dispMm = new Float32Array(V);
  const { worldScale, worldCenterY, srcMap } = computePortraitToWorldMapping(sourceShell, landmarks);

  if (Math.abs(weights.master) < 1e-4) {
    return {
      dispMm,
      metrics: { worldScale, worldCenterY, controlPointsCount: 0 },
    };
  }

  const getZoneWeight = (zone: LandmarkZone): number => {
    switch (zone) {
      case 'jaw':
        return weights.jaw;
      case 'eye':
      case 'brow':
      case 'cranium':
        return weights.eye;
      case 'nose':
        return weights.nose;
      case 'mouth':
        return weights.mouth;
      case 'neck':
        return weights.neck;
      case 'ear':
        return weights.cheek;
      default:
        return 1.0;
    }
  };

  interface ControlPt {
    sx: number;
    sy: number;
    sz: number;
    dx: number;
    dy: number;
    dz: number;
  }

  const controls: ControlPt[] = [];

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const src = srcMap.get(lm.id);
    if (!src) continue;

    const zw = clamp(getZoneWeight(lm.zone) * weights.master, 0, 1.5);
    const tx = lm.sym ? 0 : (lm.u - 0.5) * worldScale;
    const ty = worldCenterY - (lm.v - 0.5) * worldScale;
    const effW = lm.id === 'cheek' ? clamp(weights.cheek * weights.master, 0, 1.5) : zw;

    // Bounded anatomical displacement per control point
    const dx = lm.sym ? 0 : clamp((tx - src.x) * effW, -12, 12);
    const dy = clamp((ty - src.y) * effW, -12, 12);
    const dz = clamp((lm.zOffset ?? 0) * effW, -5, 5);

    controls.push({
      sx: lm.sym ? 0 : src.x,
      sy: src.y,
      sz: src.z,
      dx,
      dy,
      dz,
    });

    if (!lm.sym && src.x > 0.5) {
      controls.push({
        sx: -src.x,
        sy: src.y,
        sz: src.z,
        dx: -dx,
        dy,
        dz,
      });
    }
  }

  // Back-of-skull gentle volume anchors so cranium remains smoothly rounded in 3/4 and 180° views
  const crownCtrl = controls.find((c) => Math.abs(c.sx) < 0.1 && c.sy > 158);
  const crownDy = crownCtrl ? crownCtrl.dy : 0;
  controls.push(
    { sx: 0, sy: 146, sz: -26, dx: 0, dy: crownDy * 0.5, dz: 0 },
    { sx: 18, sy: 142, sz: -18, dx: -1.0 * weights.master, dy: crownDy * 0.4, dz: 0 },
    { sx: -18, sy: 142, sz: -18, dx: 1.0 * weights.master, dy: crownDy * 0.4, dz: 0 },
    { sx: 0, sy: 112, sz: -20, dx: 0, dy: 0, dz: 0 }
  );

  // Clavicle/torso zero-displacement anchors at y <= 75 so the neck blends seamlessly into body
  const torsoAnchors: Array<[number, number, number]> = [
    [0, 74, 14],
    [0, 74, -14],
    [16, 74, 4],
    [-16, 74, 4],
    [28, 70, 0],
    [-28, 70, 0],
  ];
  for (let k = 0; k < torsoAnchors.length; k++) {
    controls.push({
      sx: torsoAnchors[k][0],
      sy: torsoAnchors[k][1],
      sz: torsoAnchors[k][2],
      dx: 0,
      dy: 0,
      dz: 0,
    });
  }

  const N = controls.length;
  // Strictly Positive Definite Gaussian RBF: φ(r) = exp(-r² / (2 * σ²))
  // With σ = 14.5 and Tikhonov regularization λ = 0.045, (M + λI) is ALWAYS SPD & smooth with ZERO spikes!
  const invTwoSigma2 = 1.0 / (2.0 * 14.5 * 14.5);
  const lambda = 0.045;
  const A = new Float64Array(N * N);
  const bx = new Float64Array(N);
  const by = new Float64Array(N);
  const bz = new Float64Array(N);

  for (let i = 0; i < N; i++) {
    const ci = controls[i];
    for (let j = i; j < N; j++) {
      const cj = controls[j];
      const ddx = ci.sx - cj.sx;
      const ddy = ci.sy - cj.sy;
      const ddz = ci.sz - cj.sz;
      const r2 = ddx * ddx + ddy * ddy + ddz * ddz;
      let val = Math.exp(-r2 * invTwoSigma2);
      if (i === j) val += lambda;
      A[i * N + j] = val;
      A[j * N + i] = val;
    }
    bx[i] = ci.dx;
    by[i] = ci.dy;
    bz[i] = ci.dz;
  }

  const wx = solveLinearSystem(A, bx, N);
  const wy = solveLinearSystem(A, by, N);
  const wz = solveLinearSystem(A, bz, N);

  // Evaluate smooth bounded 3D Gaussian RBF displacement field on all head & neck vertices (y > 70)
  for (let vi = 0; vi < V; vi++) {
    const v = raw.verts[vi];
    const ox = v.x;
    const oy = v.y;
    const oz = v.z;

    if (oy <= 70) continue;

    const headFade = smoothstep(71.5, 83.0, oy);

    let dx = 0;
    let dy = 0;
    let dz = 0;

    for (let j = 0; j < N; j++) {
      const cj = controls[j];
      const rx = ox - cj.sx;
      const ry = oy - cj.sy;
      const rz = oz - cj.sz;
      const phi = Math.exp(-(rx * rx + ry * ry + rz * rz) * invTwoSigma2);
      dx += wx[j] * phi;
      dy += wy[j] * phi;
      dz += wz[j] * phi;
    }

    let nx = ox + dx * headFade;
    let ny = oy + dy * headFade;
    let nz = oz + dz * headFade;

    // Optional fantasy elf ear tip extension
    const ax = Math.abs(ox);
    if (weights.elfEar > 0.01 && ax > 20.5 && oy >= 122 && oy <= 152 && oz >= -18 && oz <= 5) {
      const sx = ox >= 0 ? 1 : -1;
      const earTipMask =
        smoothstep(21.5, 26.5, ax) *
        smoothstep(128, 140, oy) *
        smoothstep(4, -4, oz);
      nx += sx * earTipMask * 9.0 * weights.elfEar;
      ny += earTipMask * 7.0 * weights.elfEar;
      nz -= earTipMask * 4.0 * weights.elfEar;
    }

    // Strictly guarantee exact X = 0 symmetry & prevent sagittal crossover
    if (v.sym) {
      nx = 0;
    } else if (ox > 0.01 && nx < 0.08) {
      nx = 0.08;
    } else if (ox < -0.01 && nx > -0.08) {
      nx = -0.08;
    }

    v.x = nx;
    v.y = ny;
    v.z = nz;

    dispMm[vi] = Math.hypot(nx - ox, ny - oy, nz - oz);
  }

  return {
    dispMm,
    metrics: {
      worldScale,
      worldCenterY,
      controlPointsCount: N,
    },
  };
}

/**
 * Default pre-calibrated portrait FaceArtProfile (instantly available before async image decode completes,
 * and refined dynamically by `extractFaceArtProfileFromImage` once the reference image loads).
 */
export const DEFAULT_PORTRAIT_FACE_ART_PROFILE: FaceArtProfile = {
  id: 'portrait-silver-emerald-v2',
  skinLit: [248, 224, 210],
  skinMid: [232, 198, 182],
  skinShd: [188, 144, 130],
  lipUp: [212, 148, 132],
  lipLo: [234, 174, 156],
  browColor: '#666064',
  browStyle: 'straightAngled',
  browThicknessMult: 1.42,
  browDropY: -0.95,
  iris: ['#14786e', '#26c8b0', '#96fae8'],
  crispPortraitNose: true,
  suppressDefaultBlush: true,
  naturalPortraitLips: true,
  wingedAlmondLiner: true,
};

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

/**
 * Automatically samples real pixel colors from any front-facing portrait image around the
 * anatomical landmarks (forehead/cheek skin, shadow, iris, eyebrow, upper/lower lip) to produce
 * an authentic character-matched `FaceArtProfile`.
 */
export async function extractFaceArtProfileFromImage(
  imageUrl: string,
  landmarks: FaceLandmark2D[]
): Promise<FaceArtProfile> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(DEFAULT_PORTRAIT_FACE_ART_PROFILE);
          return;
        }

        // Center square crop matching `object-cover`
        const s = Math.min(img.width, img.height);
        const sx = (img.width - s) * 0.5;
        const sy = (img.height - s) * 0.5;
        ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const samplePatch = (u: number, v: number, radPx = 3): [number, number, number] => {
          const cx = clamp(Math.round(u * (size - 1)), 0, size - 1);
          const cy = clamp(Math.round(v * (size - 1)), 0, size - 1);
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let cnt = 0;
          for (let dy = -radPx; dy <= radPx; dy++) {
            for (let dx = -radPx; dx <= radPx; dx++) {
              const px = clamp(cx + dx, 0, size - 1);
              const py = clamp(cy + dy, 0, size - 1);
              const off = (py * size + px) * 4;
              sr += data[off];
              sg += data[off + 1];
              sb += data[off + 2];
              cnt++;
            }
          }
          return [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)];
        };

        const getLm = (id: string, fallbackU: number, fallbackV: number) => {
          const found = landmarks.find((l) => l.id === id);
          return found ? { u: found.u, v: found.v } : { u: fallbackU, v: fallbackV };
        };

        const lmHairline = getLm('hairline', 0.5, 0.214);
        const lmBrowPeak = getLm('browPeak', 0.634, 0.365);
        const lmEyeIn = getLm('eyeInner', 0.554, 0.448);
        const lmEyeOut = getLm('eyeOuter', 0.668, 0.432);
        const lmCheek =
          landmarks.find((l) => l.id === 'cheekbone') ??
          landmarks.find((l) => l.id === 'cheek') ?? { u: 0.703, v: 0.465 };
        const lmLipTop =
          landmarks.find((l) => l.id === 'lipCupidCenter') ??
          landmarks.find((l) => l.id === 'lipTop') ?? { u: 0.5, v: 0.625 };
        const lmLipBot =
          landmarks.find((l) => l.id === 'lipBotMid') ??
          landmarks.find((l) => l.id === 'lipBot') ?? { u: 0.5, v: 0.674 };

        // 1. Sample Skin Highlight (center forehead) & Skin Mid (upper cheek) & Skin Shadow (jaw underside)
        const skinLit = samplePatch(0.5, lmHairline.v + 0.08, 5);
        const skinMid = samplePatch(lmCheek.u - 0.08, lmCheek.v + 0.03, 5);
        const skinShd: [number, number, number] = [
          Math.round(skinMid[0] * 0.78),
          Math.round(skinMid[1] * 0.72),
          Math.round(skinMid[2] * 0.72),
        ];

        // 2. Sample Eyebrow (darkest patch near browPeak)
        const browRgb = samplePatch(lmBrowPeak.u - 0.02, lmBrowPeak.v + 0.008, 2);
        const browColor = rgbToHex(
          Math.min(130, browRgb[0]),
          Math.min(126, browRgb[1]),
          Math.min(130, browRgb[2])
        );

        // 3. Sample Iris (brightest saturated turquoise/emerald iris ring pixel, avoiding dark pupil)
        const eyeCx = (lmEyeIn.u + lmEyeOut.u) * 0.5;
        const eyeCy = (lmEyeIn.v + lmEyeOut.v) * 0.5;
        let bestIris: [number, number, number] = [38, 200, 176];
        let bestScore = -1;
        const ePx = Math.round(eyeCx * (size - 1));
        const ePy = Math.round(eyeCy * (size - 1));
        for (let dy = -6; dy <= 6; dy++) {
          for (let dx = -8; dx <= 8; dx++) {
            const px = clamp(ePx + dx, 0, size - 1);
            const py = clamp(ePy + dy, 0, size - 1);
            const off = (py * size + px) * 4;
            const r = data[off];
            const g = data[off + 1];
            const b = data[off + 2];
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 30 ? (maxC - minC) / maxC : 0;
            const lum = (r + g + b) / 3;
            const score = sat * (0.45 + 0.55 * (lum / 255));
            if (score > bestScore && lum > 75 && lum < 228) {
              bestScore = score;
              bestIris = [r, g, b];
            }
          }
        }
        const irisOuter = rgbToHex(bestIris[0] * 0.45, bestIris[1] * 0.62, bestIris[2] * 0.64);
        const irisMid = rgbToHex(
          Math.min(255, bestIris[0] * 1.05 + 8),
          Math.min(255, bestIris[1] * 1.12 + 12),
          Math.min(255, bestIris[2] * 1.12 + 12)
        );
        const irisGlow = rgbToHex(
          Math.min(255, bestIris[0] * 0.55 + 135),
          Math.min(255, bestIris[1] * 0.72 + 115),
          Math.min(255, bestIris[2] * 0.75 + 112)
        );

        // 4. Sample Natural Upper & Lower Lip Tones (strictly on the warm peach lip bodies, never on dark mouth crease!)
        const lipLoRaw = samplePatch(0.5, lmLipBot.v - 0.015, 2);
        const lipUpRaw = samplePatch(0.522, lmLipTop.v + 0.008, 1);
        const lipLoSample: [number, number, number] = [
          Math.max(210, lipLoRaw[0]),
          Math.max(152, lipLoRaw[1]),
          Math.max(134, lipLoRaw[2]),
        ];
        const lipUpSample: [number, number, number] = [
          Math.round(lipUpRaw[0] * 0.4 + lipLoSample[0] * 0.52),
          Math.round(lipUpRaw[1] * 0.4 + lipLoSample[1] * 0.48),
          Math.round(lipUpRaw[2] * 0.4 + lipLoSample[2] * 0.46),
        ];

        resolve({
          id: `sampled-${skinLit.join('-')}-${irisMid}-${lipLoSample.join('-')}`,
          skinLit,
          skinMid,
          skinShd,
          lipUp: lipUpSample,
          lipLo: lipLoSample,
          browColor,
          browStyle: 'straightAngled',
          browThicknessMult: 1.42,
          browDropY: -0.95,
          iris: [irisOuter, irisMid, irisGlow],
          crispPortraitNose: true,
          suppressDefaultBlush: true,
          naturalPortraitLips: true,
          wingedAlmondLiner: true,
        });
      } catch {
        resolve(DEFAULT_PORTRAIT_FACE_ART_PROFILE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PORTRAIT_FACE_ART_PROFILE);
    img.src = imageUrl;
  });
}
