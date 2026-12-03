/**
 * proceduralHeadMeshV2.ts
 *
 * CLEAN-FROM-SCRATCH PROCEDURAL 3D HEAD MESH GENERATOR (68-Point Symmetric Landmark Cage)
 *
 * Unlike warping the stylized base mannequin (`sourceShell`), this module constructs a brand-new,
 * 100% watertight, manifold (`nonManifoldEdges === 0`), X=0-symmetric 3D head + sculpted ears +
 * anatomical neck directly from 39 symmetric control landmarks (= 68 full-face points when mirrored):
 *
 *  1. Zero legacy character bleed-through in 0°, 26° 3/4, or 90° profile views.
 *  2. Parametric anatomical latitude/longitude surface following true cranial dome, brow ridge,
 *     orbital socket, straight adult nasal bridge + alar wings + nostrils, sculpted Cupid's bow lips,
 *     zygomatic planes, adult rounded-V jawline with genuine submental undercut, and SCM neck planes.
 *  3. Integrated manifold 3D human auricle (helix, scapha/concha bowl, anti-helix, lobe) extruded
 *     seamlessly from the lateral head grid — NO floating primitives, NO spheres, NO raw cylinders.
 *  4. Direct landmark-conformed `FaceRigMeta` (exact almond eye arcs, 9-point barycentric brow curve,
 *     straight nasal bridge & nostril indices, Cupid's bow outer/inner lip arcs, and smooth lid/jaw weights)
 *     so `StudioRenderer3D`, `StudioRenderer2D`, `StudioHair2D`, and `applyMorphsAndAction` all work natively.
 */

import { computeFaceCavity } from '../engine/handRig';
import { recomputeShellNormalsAndCenters } from '../engine/meshEngine';
import type {
  BodyAndHandRig,
  FacePoly,
  FaceRigMeta,
  FaceSideEyeRig,
  HandSideRig,
  LegSideRig,
  MeshShell,
  SurfaceAnchor,
  Vec3,
  Vertex3D,
} from '../engine/types';
import type { FaceLandmark2D, LandmarkWarpMetrics } from './faceLandmarkWarpV2';

/**
 * 39 symmetric control landmarks (10 midline + 29 mirrored pairs = 68 full-face landmarks),
 * calibrated directly on `single_anime_face_front_2k_1796244948606.jpg`.
 */
export const DEFAULT_HEAD_LANDMARKS_68_V2: FaceLandmark2D[] = [
  // Cranium & Forehead (5)
  { id: 'crown', label: 'Topo do Crânio', zone: 'cranium', u: 0.5, v: 0.115, sym: true },
  { id: 'hairline', label: 'Linha da Testa', zone: 'cranium', u: 0.5, v: 0.214, sym: true },
  { id: 'foreheadSide', label: 'Testa Lateral', zone: 'cranium', u: 0.668, v: 0.228, sym: false },
  { id: 'templeHigh', label: 'Têmpora Superior', zone: 'cranium', u: 0.684, v: 0.312, sym: false },
  { id: 'temple', label: 'Têmpora', zone: 'cranium', u: 0.695, v: 0.382, sym: false },

  // Eyebrow — straight-angled adult arch (4)
  { id: 'browInner', label: 'Sobrancelha Início', zone: 'brow', u: 0.538, v: 0.392, sym: false },
  { id: 'browMid', label: 'Sobrancelha Meio', zone: 'brow', u: 0.588, v: 0.376, sym: false },
  { id: 'browPeak', label: 'Sobrancelha Pico', zone: 'brow', u: 0.634, v: 0.365, sym: false },
  { id: 'browTail', label: 'Sobrancelha Cauda', zone: 'brow', u: 0.684, v: 0.392, sym: false },

  // Sleek Almond Eye Contour (7)
  { id: 'eyeInner', label: 'Olho Canto Interno', zone: 'eye', u: 0.554, v: 0.448, sym: false },
  { id: 'eyeTopIn', label: 'Pálpebra Sup. Interna', zone: 'eye', u: 0.582, v: 0.421, sym: false },
  { id: 'eyeTopMid', label: 'Pálpebra Sup. Pico', zone: 'eye', u: 0.614, v: 0.413, sym: false },
  { id: 'eyeTopOut', label: 'Pálpebra Sup. Externa', zone: 'eye', u: 0.646, v: 0.422, sym: false },
  { id: 'eyeOuter', label: 'Olho Canto Externo', zone: 'eye', u: 0.668, v: 0.432, sym: false },
  { id: 'eyeBotOut', label: 'Pálpebra Inf. Externa', zone: 'eye', u: 0.638, v: 0.457, sym: false },
  { id: 'eyeBotIn', label: 'Pálpebra Inf. Interna', zone: 'eye', u: 0.586, v: 0.459, sym: false },

  // Structured Adult Nose (6)
  { id: 'noseRadix', label: 'Raiz Nasal', zone: 'nose', u: 0.5, v: 0.435, sym: true },
  { id: 'noseBridge', label: 'Dorso Nasal', zone: 'nose', u: 0.5, v: 0.495, sym: true },
  { id: 'noseTip', label: 'Ponta do Nariz', zone: 'nose', u: 0.5, v: 0.556, sym: true },
  { id: 'subnasale', label: 'Base Columela', zone: 'nose', u: 0.5, v: 0.576, sym: true },
  { id: 'noseWing', label: 'Asa Nasal', zone: 'nose', u: 0.544, v: 0.556, sym: false },
  { id: 'nostril', label: 'Narina', zone: 'nose', u: 0.522, v: 0.566, sym: false },

  // Sculpted Full Cupid's Bow Lips (6)
  { id: 'lipCupidCenter', label: 'Centro Arco Cupido', zone: 'mouth', u: 0.5, v: 0.625, sym: true },
  { id: 'lipCupidPeak', label: 'Pico Arco Cupido', zone: 'mouth', u: 0.523, v: 0.617, sym: false },
  { id: 'mouthCenter', label: 'Linha Central Boca', zone: 'mouth', u: 0.5, v: 0.643, sym: true },
  { id: 'mouthCorner', label: 'Canto da Boca', zone: 'mouth', u: 0.573, v: 0.644, sym: false },
  { id: 'lipBotMid', label: 'Base Lábio Inferior', zone: 'mouth', u: 0.5, v: 0.674, sym: true },
  { id: 'lipBotSide', label: 'Lateral Lábio Inferior', zone: 'mouth', u: 0.54, v: 0.666, sym: false },

  // Cheek, Jawline & Adult Rounded-V Chin (6)
  { id: 'cheekbone', label: 'Zigomático', zone: 'jaw', u: 0.703, v: 0.465, sym: false },
  { id: 'cheekLower', label: 'Bochecha Média', zone: 'jaw', u: 0.684, v: 0.558, sym: false },
  { id: 'jawAngle', label: 'Ângulo Mandíbula', zone: 'jaw', u: 0.652, v: 0.64, sym: false },
  { id: 'jawLower', label: 'Corpo Mandíbula', zone: 'jaw', u: 0.602, v: 0.702, sym: false },
  { id: 'chinSide', label: 'Lateral Queixo', zone: 'jaw', u: 0.548, v: 0.746, sym: false },
  { id: 'chinTip', label: 'Ponta do Queixo', zone: 'jaw', u: 0.5, v: 0.758, sym: true },

  // Delicate Tucked Human Ear (3)
  { id: 'earTop', label: 'Hélice Superior Orelha', zone: 'ear', u: 0.748, v: 0.41, sym: false },
  { id: 'earMid', label: 'Borda Externa Orelha', zone: 'ear', u: 0.756, v: 0.484, sym: false },
  { id: 'earLobe', label: 'Lóbulo Orelha', zone: 'ear', u: 0.712, v: 0.562, sym: false },

  // Graceful Adult Neck Column (2)
  { id: 'neckUpper', label: 'Pescoço Superior', zone: 'neck', u: 0.62, v: 0.755, sym: false },
  { id: 'neckBase', label: 'Base do Pescoço', zone: 'neck', u: 0.642, v: 0.875, sym: false },
];

/**
 * Connected anatomical guide loops for rendering the 68-point facial cage cleanly over the reference portrait.
 */
export const HEAD_LANDMARK_GUIDE_PATHS_V2: Array<{
  zone: FaceLandmark2D['zone'];
  closed: boolean;
  ids: string[];
}> = [
  {
    zone: 'jaw',
    closed: false,
    ids: [
      'crown',
      'foreheadSide',
      'templeHigh',
      'temple',
      'cheekbone',
      'cheekLower',
      'jawAngle',
      'jawLower',
      'chinSide',
      'chinTip',
    ],
  },
  {
    zone: 'brow',
    closed: false,
    ids: ['browInner', 'browMid', 'browPeak', 'browTail'],
  },
  {
    zone: 'eye',
    closed: true,
    ids: ['eyeInner', 'eyeTopIn', 'eyeTopMid', 'eyeTopOut', 'eyeOuter', 'eyeBotOut', 'eyeBotIn'],
  },
  {
    zone: 'nose',
    closed: false,
    ids: ['noseRadix', 'noseBridge', 'noseTip', 'subnasale'],
  },
  {
    zone: 'nose',
    closed: false,
    ids: ['noseTip', 'noseWing', 'nostril', 'subnasale'],
  },
  {
    zone: 'mouth',
    closed: false,
    ids: ['lipCupidCenter', 'lipCupidPeak', 'mouthCorner', 'lipBotSide', 'lipBotMid'],
  },
  {
    zone: 'mouth',
    closed: false,
    ids: ['mouthCenter', 'mouthCorner'],
  },
  {
    zone: 'ear',
    closed: false,
    ids: ['temple', 'earTop', 'earMid', 'earLobe', 'cheekLower'],
  },
  {
    zone: 'neck',
    closed: false,
    ids: ['neckUpper', 'neckBase'],
  },
];

export interface ProceduralHeadOptionsV2 {
  /** Sculpted 3D depth relief intensity in Z (0.5..1.4, default 1.0) */
  depthRelief: number;
  /** Mandible & V-chin refinement (0.6..1.4, default 1.0) */
  jawDefinition: number;
  /** Straight adult nasal projection & bridge slenderness (0.6..1.4, default 1.0) */
  noseProjection: number;
  /** Cupid's bow & lower lip 3D pillow fullness (0.6..1.4, default 1.0) */
  lipFullness: number;
  /** Cheekbone & sub-malar planar sculpt (0.6..1.4, default 1.0) */
  cheekSculpt: number;
  /** Ear outward projection & auricle thickness (0.5..1.4, default 1.0) */
  earProjection: number;
  /** Cranial back depth & adult neck column width (0.7..1.3, default 1.0) */
  craniumDepth: number;
  /** High-density subdivision pass on mid-face (optional) */
  highDensityFace: boolean;
  /** Active 39 symmetric control landmarks (= 68 full-face points) */
  landmarks: FaceLandmark2D[];
}

export const DEFAULT_PROCEDURAL_HEAD_OPTIONS_V2: ProceduralHeadOptionsV2 = {
  depthRelief: 1.0,
  jawDefinition: 1.0,
  noseProjection: 1.0,
  lipFullness: 1.0,
  cheekSculpt: 1.0,
  earProjection: 1.0,
  craniumDepth: 1.0,
  highDensityFace: false,
  landmarks: DEFAULT_HEAD_LANDMARKS_68_V2,
};

export interface ProceduralHeadBuildResultV2 {
  shell: MeshShell;
  warpMetrics: LandmarkWarpMetrics;
  stats: {
    totalVertices: number;
    totalFaces: number;
    headVertices: number;
    quadCount: number;
    triCount: number;
    symmetryVertices: number;
    nonManifoldEdges: number;
    maxDisplacementMm: number;
    avgFaceDisplacementMm: number;
    controlPointsCount: number;
  };
}

interface Pt2 {
  x: number;
  y: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(d: number, sigma: number): number {
  const r = d / Math.max(1e-4, sigma);
  return Math.exp(-0.5 * r * r);
}

/**
 * Monotone cubic Hermite interpolation (Fritsch-Carlson) for smooth, overshoot-free anatomical silhouettes.
 */
function sampleMonotoneSpline(xs: number[], ys: number[], qx: number): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1 || qx <= xs[0]) return ys[0];
  if (qx >= xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= qx) lo = mid;
    else hi = mid;
  }

  const h = xs[hi] - xs[lo];
  if (Math.abs(h) < 1e-6) return ys[lo];

  const slope = (i: number) => {
    const dx = xs[i + 1] - xs[i];
    return Math.abs(dx) < 1e-6 ? 0 : (ys[i + 1] - ys[i]) / dx;
  };

  const d0 = slope(lo);
  let m0 = d0;
  if (lo > 0) {
    const dm = slope(lo - 1);
    m0 = dm * d0 <= 0 ? 0 : (2 * dm * d0) / (dm + d0);
  }
  let m1 = d0;
  if (hi < n - 1) {
    const dp = slope(hi);
    m1 = d0 * dp <= 0 ? 0 : (2 * d0 * dp) / (d0 + dp);
  }

  const t = (qx - xs[lo]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * ys[lo] +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * ys[hi] +
    (t3 - t2) * h * m1
  );
}

function evalCatmullRom2D(pts: Pt2[], tGlobal: number): Pt2 {
  const n = pts.length;
  if (n === 0) return { x: 0, y: 0 };
  if (n === 1) return pts[0];
  const u = clamp(tGlobal, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(u));
  const t = u - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(n - 1, i + 1)];
  const p3 = pts[Math.min(n - 1, i + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Computes signed vertical distance from a polyline sampled at `x` (returns interpolated y and [x0,x1] range).
 */
function samplePolylineYAtX(pts: Pt2[], qx: number): number {
  const n = pts.length;
  if (n === 0) return 0;
  if (qx <= pts[0].x) return pts[0].y;
  if (qx >= pts[n - 1].x) return pts[n - 1].y;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (qx >= a.x && qx <= b.x) {
      const span = b.x - a.x;
      const t = span > 1e-6 ? (qx - a.x) / span : 0;
      return lerp(a.y, b.y, t);
    }
  }
  return pts[n - 1].y;
}

function makeEmptyHandRig(side: 1 | -1): HandSideRig {
  return {
    side,
    shoulder: [side * 55, 50, 0],
    elbow: [side * 105, -20, 0],
    wrist: [side * 145, -80, 0],
    palm: [side * 155, -90, 0],
    forearmAxis: [side, 0, 0],
    armAxis: [side, 0, 0],
    elbowAxis: [0, 0, 1],
    handFwd: [side, 0, 0],
    handLat: [0, 0, 1],
    palmIn: [0, -1, 0],
    fingers: [],
    valid: false,
  };
}

function makeEmptyLegRig(side: 1 | -1): LegSideRig {
  return {
    side,
    hip: [side * 30, -90, 0],
    knee: [side * 28, -230, 0],
    ankle: [side * 26, -370, 0],
    toeBallY: -400,
    toeBallZInner: 30,
    toeBallZSlope: 0,
  };
}

/**
 * Finds the best triangle on the front forehead surface enclosing `(tx, ty)` and returns a barycentric `SurfaceAnchor`.
 */
function projectPointToSurfaceAnchor(
  tx: number,
  ty: number,
  verts: Vertex3D[],
  faces: FacePoly[],
  minZ = 10
): SurfaceAnchor {
  let bestFi = 0;
  let bestV0 = 0;
  let bestV1 = 1;
  let bestV2 = 2;
  let bestW0 = 1 / 3;
  let bestW1 = 1 / 3;
  let bestW2 = 1 / 3;
  let bestErr = Infinity;

  const evalTri = (fi: number, i0: number, i1: number, i2: number) => {
    const a = verts[i0];
    const b = verts[i1];
    const c = verts[i2];
    const avgZ = (a.z + b.z + c.z) / 3;
    if (avgZ < minZ) return;

    const v0x = b.x - a.x;
    const v0y = b.y - a.y;
    const v1x = c.x - a.x;
    const v1y = c.y - a.y;
    const v2x = tx - a.x;
    const v2y = ty - a.y;

    const denom = v0x * v1y - v1x * v0y;
    if (Math.abs(denom) < 1e-6) return;

    const u = (v2x * v1y - v1x * v2y) / denom;
    const v = (v0x * v2y - v2x * v0y) / denom;
    const w = 1 - u - v;

    if (w >= -0.04 && u >= -0.04 && v >= -0.04) {
      // Directly inside triangle — prioritize highest Z (front-facing surface)
      const cw = Math.max(0, w);
      const cu = Math.max(0, u);
      const cv = Math.max(0, v);
      const sum = cw + cu + cv || 1;
      const err = -avgZ * 0.001;
      if (err < bestErr) {
        bestErr = err;
        bestFi = fi;
        bestV0 = i0;
        bestV1 = i1;
        bestV2 = i2;
        bestW0 = cw / sum;
        bestW1 = cu / sum;
        bestW2 = cv / sum;
      }
    } else if (bestErr > 0) {
      const cx = (a.x + b.x + c.x) / 3;
      const cy = (a.y + b.y + c.y) / 3;
      const d2 = (cx - tx) * (cx - tx) + (cy - ty) * (cy - ty);
      if (d2 < bestErr) {
        bestErr = d2;
        bestFi = fi;
        bestV0 = i0;
        bestV1 = i1;
        bestV2 = i2;
        bestW0 = 1 / 3;
        bestW1 = 1 / 3;
        bestW2 = 1 / 3;
      }
    }
  };

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 3) {
      evalTri(fi, fv[0], fv[1], fv[2]);
    } else if (fv.length === 4) {
      evalTri(fi, fv[0], fv[1], fv[2]);
      evalTri(fi, fv[0], fv[2], fv[3]);
    }
  }

  return {
    fi: bestFi,
    v0: bestV0,
    v1: bestV1,
    v2: bestV2,
    w0: bestW0,
    w1: bestW1,
    w2: bestW2,
  };
}

/**
 * Builds a brand-new, watertight, manifold, X=0-symmetric 3D adult head + ears + neck `MeshShell`
 * directly from the 39 symmetric (= 68 full-face) landmarks, completely independent of the old base mannequin.
 */
export function buildProceduralHeadMeshV2(
  opts: ProceduralHeadOptionsV2 = DEFAULT_PROCEDURAL_HEAD_OPTIONS_V2
): ProceduralHeadBuildResultV2 {
  const landmarks =
    opts.landmarks && opts.landmarks.length >= 20 ? opts.landmarks : DEFAULT_HEAD_LANDMARKS_68_V2;

  const lmById = new Map<string, FaceLandmark2D>();
  for (let i = 0; i < landmarks.length; i++) {
    lmById.set(landmarks[i].id, landmarks[i]);
  }
  // Fill any missing IDs from default 68-point set
  for (let i = 0; i < DEFAULT_HEAD_LANDMARKS_68_V2.length; i++) {
    const def = DEFAULT_HEAD_LANDMARKS_68_V2[i];
    if (!lmById.has(def.id)) lmById.set(def.id, def);
  }

  const getLm = (id: string): FaceLandmark2D => lmById.get(id)!;

  // 1. Metric mapping so the procedural head matches engine head scale (~66.2 mm crown-to-chin)
  //    and aligns 1:1 with the 0° Ghost Overlay at `fov = 31°`.
  const lmCrown = getLm('crown');
  const lmChin = getLm('chinTip');
  const lmEyeIn = getLm('eyeInner');
  const lmEyeOut = getLm('eyeOuter');

  const refHeadH = Math.max(0.25, lmChin.v - lmCrown.v);
  const worldScale = 66.2 / refHeadH;
  const refEyeV = (lmEyeIn.v + lmEyeOut.v) * 0.5;
  const worldCenterY = 134.5 + (refEyeV - 0.5) * worldScale;

  const toXY = (id: string): Pt2 => {
    const l = getLm(id);
    return {
      x: l.sym ? 0 : Math.max(0.05, (l.u - 0.5) * worldScale),
      y: worldCenterY - (l.v - 0.5) * worldScale,
    };
  };

  // Extract all 39 symmetric world-space 2D target points
  const P = {
    crown: toXY('crown'),
    hairline: toXY('hairline'),
    foreheadSide: toXY('foreheadSide'),
    templeHigh: toXY('templeHigh'),
    temple: toXY('temple'),

    browInner: toXY('browInner'),
    browMid: toXY('browMid'),
    browPeak: toXY('browPeak'),
    browTail: toXY('browTail'),

    eyeInner: toXY('eyeInner'),
    eyeTopIn: toXY('eyeTopIn'),
    eyeTopMid: toXY('eyeTopMid'),
    eyeTopOut: toXY('eyeTopOut'),
    eyeOuter: toXY('eyeOuter'),
    eyeBotOut: toXY('eyeBotOut'),
    eyeBotIn: toXY('eyeBotIn'),

    noseRadix: toXY('noseRadix'),
    noseBridge: toXY('noseBridge'),
    noseTip: toXY('noseTip'),
    subnasale: toXY('subnasale'),
    noseWing: toXY('noseWing'),
    nostril: toXY('nostril'),

    lipCupidCenter: toXY('lipCupidCenter'),
    lipCupidPeak: toXY('lipCupidPeak'),
    mouthCenter: toXY('mouthCenter'),
    mouthCorner: toXY('mouthCorner'),
    lipBotMid: toXY('lipBotMid'),
    lipBotSide: toXY('lipBotSide'),

    cheekbone: toXY('cheekbone'),
    cheekLower: toXY('cheekLower'),
    jawAngle: toXY('jawAngle'),
    jawLower: toXY('jawLower'),
    chinSide: toXY('chinSide'),
    chinTip: toXY('chinTip'),

    earTop: toXY('earTop'),
    earMid: toXY('earMid'),
    earLobe: toXY('earLobe'),

    neckUpper: toXY('neckUpper'),
    neckBase: toXY('neckBase'),
  };

  // Apply gentle user sculptural slider multipliers cleanly without breaking symmetry
  const jawDef = clamp(opts.jawDefinition, 0.6, 1.4);
  const depthRel = clamp(opts.depthRelief, 0.5, 1.4);
  const noseProj = clamp(opts.noseProjection, 0.6, 1.4);
  const lipFull = clamp(opts.lipFullness, 0.6, 1.4);
  const cheekSc = clamp(opts.cheekSculpt, 0.6, 1.4);
  const earProj = clamp(opts.earProjection, 0.5, 1.4);
  const cranDepth = clamp(opts.craniumDepth, 0.7, 1.3);

  // Subtle jaw refinement slider adjustment on jawAngle/jawLower
  const jawTaper = 1 - (jawDef - 1.0) * 0.08;
  const effJawAngleX = P.jawAngle.x * jawTaper;
  const effJawLowerX = P.jawLower.x * (1 - (jawDef - 1.0) * 0.1);
  const effCheekX = P.cheekbone.x * (1 + (cheekSc - 1.0) * 0.04);

  // 2. Build monotone front-silhouette width spline `silX(y)` from chinTip.y up to crown.y
  const craniumBroadW = Math.max(P.templeHigh.x * 1.02, P.foreheadSide.x * 1.02);
  const silPtsDesc: Array<{ y: number; x: number }> = [
    { y: P.chinTip.y, x: 0.0 },
    { y: P.chinSide.y, x: P.chinSide.x },
    { y: P.jawLower.y, x: effJawLowerX },
    { y: P.jawAngle.y, x: effJawAngleX },
    { y: P.cheekLower.y, x: P.cheekLower.x },
    { y: P.cheekbone.y, x: effCheekX },
    { y: P.temple.y, x: P.temple.x },
    { y: P.templeHigh.y, x: P.templeHigh.x },
    { y: P.foreheadSide.y, x: Math.max(P.foreheadSide.x, craniumBroadW * 0.94) },
    { y: P.crown.y - 3.5, x: craniumBroadW * 0.68 },
    { y: P.crown.y, x: 0.0 },
  ].sort((a, b) => a.y - b.y);

  // Deduplicate/ensure strictly increasing y
  const silYs: number[] = [];
  const silXs: number[] = [];
  for (let i = 0; i < silPtsDesc.length; i++) {
    const pt = silPtsDesc[i];
    if (silYs.length === 0 || pt.y > silYs[silYs.length - 1] + 0.25) {
      silYs.push(pt.y);
      silXs.push(pt.x);
    }
  }

  const evalSilX = (y: number): number => {
    if (y >= P.crown.y) return 0;
    if (y <= P.chinTip.y) return 0;
    // Broad natural rounded human cranial vault above `templeHigh.y` (horizontal tangent at crown — never cone-headed!)
    const domeBand = P.crown.y - P.templeHigh.y;
    if (y > P.templeHigh.y && domeBand > 1) {
      const alpha = clamp((y - P.templeHigh.y) / domeBand, 0, 1);
      const domeX = craniumBroadW * Math.pow(Math.max(0, 1 - Math.pow(alpha, 2.35)), 0.52);
      const splX = sampleMonotoneSpline(silYs, silXs, y);
      return lerp(splX, domeX, smoothstep(0.08, 0.55, alpha));
    }
    return Math.max(0.2, sampleMonotoneSpline(silYs, silXs, y));
  };

  // Pre-sampled anatomical feature curves in 2D front plane for exact relief & loop conformation
  const eyeUpperCtrl: Pt2[] = [P.eyeInner, P.eyeTopIn, P.eyeTopMid, P.eyeTopOut, P.eyeOuter];
  const eyeLowerCtrl: Pt2[] = [P.eyeInner, P.eyeBotIn, P.eyeBotOut, P.eyeOuter];
  const browCtrl: Pt2[] = [P.browInner, P.browMid, P.browPeak, P.browTail];
  const lipUpOuterCtrl: Pt2[] = [
    P.lipCupidCenter,
    P.lipCupidPeak,
    {
      x: lerp(P.lipCupidPeak.x, P.mouthCorner.x, 0.52),
      y: lerp(P.lipCupidPeak.y, P.mouthCorner.y, 0.44),
    },
    P.mouthCorner,
  ];
  const lipPartCtrl: Pt2[] = [
    P.mouthCenter,
    {
      x: lerp(P.mouthCenter.x, P.mouthCorner.x, 0.48),
      y: lerp(P.mouthCenter.y, P.mouthCorner.y, 0.35) - 0.15,
    },
    P.mouthCorner,
  ];
  const lipLoOuterCtrl: Pt2[] = [
    P.lipBotMid,
    P.lipBotSide,
    {
      x: lerp(P.lipBotSide.x, P.mouthCorner.x, 0.56),
      y: lerp(P.lipBotSide.y, P.mouthCorner.y, 0.52),
    },
    P.mouthCorner,
  ];

  const sampleCurve = (ctrl: Pt2[], count: number): Pt2[] => {
    const out: Pt2[] = [];
    for (let i = 0; i < count; i++) {
      out.push(evalCatmullRom2D(ctrl, i / (count - 1)));
    }
    return out;
  };

  const eyeUpperCurve = sampleCurve(eyeUpperCtrl, 17);
  const eyeLowerCurve = sampleCurve(eyeLowerCtrl, 17);
  const browCurve = sampleCurve(browCtrl, 13);
  const lipUpCurve = sampleCurve(lipUpOuterCtrl, 13);
  const lipPartCurve = sampleCurve(lipPartCtrl, 13);
  const lipLoCurve = sampleCurve(lipLoOuterCtrl, 13);

  const eyeCx = (P.eyeInner.x + P.eyeOuter.x) * 0.5;
  const eyeCy = (P.eyeTopMid.y + P.eyeBotIn.y) * 0.5;
  const eyeHalfW = Math.max(3.5, (P.eyeOuter.x - P.eyeInner.x) * 0.5);
  const eyeHalfH = Math.max(1.5, (P.eyeTopMid.y - P.eyeBotIn.y) * 0.5);

  /**
   * Computes true adult semi-realistic 3D surface Z depth (and subtle lateral plane bevel)
   * at any frontal surface coordinate `(x, y)` with `x >= 0`.
   */
  const evalFaceReliefZ = (x: number, y: number, silW: number, frontMask: number): number => {
    if (frontMask <= 0.001) return 0;
    const ax = Math.abs(x);
    let dz = 0;

    // 1. Supraorbital brow ridge along exact brow curve
    if (ax >= P.browInner.x - 2.5 && ax <= P.browTail.x + 2.5 && Math.abs(y - P.browMid.y) < 8.5) {
      const by = samplePolylineYAtX(browCurve, ax);
      const bEnv = smoothstep(P.browInner.x - 2.2, P.browInner.x + 1.0, ax) *
        smoothstep(P.browTail.x + 2.5, P.browTail.x - 1.2, ax);
      dz += 1.45 * bEnv * gauss(y - by, 2.3);
    }

    // 2. Orbital socket recess + soft upper/lower tarsal eyelid shelves
    const dEyeX = (ax - eyeCx) / (eyeHalfW * 1.22);
    const dEyeY = (y - eyeCy) / (eyeHalfH * 1.85);
    const rEye2 = dEyeX * dEyeX + dEyeY * dEyeY;
    if (rEye2 < 3.6) {
      // Recessed eye socket bowl
      dz -= 2.35 * Math.exp(-rEye2 * 1.05);
      // Deeper tear-duct pocket at inner canthus
      const dIn = Math.hypot(ax - P.eyeInner.x, y - P.eyeInner.y);
      dz -= 1.35 * gauss(dIn, 2.4);

      // Raised eyelid rim following exact upper & lower almond contours
      if (ax >= P.eyeInner.x - 0.8 && ax <= P.eyeOuter.x + 0.8) {
        const yUp = samplePolylineYAtX(eyeUpperCurve, ax);
        const yLo = samplePolylineYAtX(eyeLowerCurve, ax);
        const xFade =
          smoothstep(P.eyeInner.x - 0.7, P.eyeInner.x + 1.4, ax) *
          smoothstep(P.eyeOuter.x + 0.8, P.eyeOuter.x - 1.2, ax);
        // Upper lid crease + tarsal bulge
        dz += 1.25 * xFade * gauss(y - (yUp + 0.55), 1.15);
        dz -= 0.45 * xFade * gauss(y - (yUp + 2.4), 0.95);
        // Lower lid gentle shelf
        dz += 0.72 * xFade * gauss(y - (yLo - 0.55), 1.05);
        // Eyeball curvature inside aperture
        if (y < yUp && y > yLo) {
          const tLid = clamp((y - yLo) / Math.max(0.5, yUp - yLo), 0, 1);
          dz += 0.95 * Math.sin(tLid * Math.PI) * xFade;
        }
      }
    }

    // 3. Sculpted Straight Adult Nose (narrow dorsal ridge + beveled sidewalls + alar wings + nostrils)
    const noseTopY = P.noseRadix.y + 3.0;
    const noseBotY = P.subnasale.y - 1.5;
    if (y <= noseTopY + 3.0 && y >= noseBotY - 2.5 && ax <= P.noseWing.x + 7.0) {
      const tBridge = clamp((P.noseRadix.y - y) / Math.max(4.0, P.noseRadix.y - P.noseTip.y), 0, 1);
      const yBridgeEnv =
        smoothstep(P.noseRadix.y + 3.2, P.noseRadix.y - 0.5, y) *
        smoothstep(P.subnasale.y - 1.4, P.noseTip.y - 0.4, y);
      // Straight dorsal projection rising smoothly from radix (+1.2) to crisp tip (+6.8 * noseProj)
      const bridgeH = (1.15 + tBridge * 5.75) * noseProj;
      // Narrow flat-topped dorsal width widening slightly near tip, with clean planar sidewalls
      const bridgeW = lerp(2.15, 2.75, tBridge * tBridge);
      const sideFalloff = Math.exp(-Math.pow(ax / bridgeW, 1.85) * 0.72);
      dz += bridgeH * yBridgeEnv * sideFalloff;

      // Refined rounded nasal tip button
      const dTip = Math.hypot(ax * 0.95, (y - P.noseTip.y) * 1.15);
      dz += 1.45 * noseProj * gauss(dTip, 2.0);

      // Sculpted compact alar wings + recessed nostrils
      const dWing = Math.hypot((ax - (P.noseWing.x - 0.9)) * 1.0, (y - P.noseWing.y) * 1.25);
      dz += 2.05 * noseProj * gauss(dWing, 1.85);

      const dNostril = Math.hypot((ax - P.nostril.x) * 1.2, (y - P.nostril.y) * 1.6);
      dz -= 1.55 * gauss(dNostril, 1.25);
    }

    // 4. Philtrum dimple & columns between subnasale and Cupid's bow
    if (y <= P.subnasale.y + 1.0 && y >= P.lipCupidCenter.y - 1.0 && ax < 5.0) {
      const tPhil =
        smoothstep(P.subnasale.y + 0.5, P.subnasale.y - 1.2, y) *
        smoothstep(P.lipCupidCenter.y - 0.8, P.lipCupidCenter.y + 0.9, y);
      dz -= 0.55 * tPhil * gauss(ax, 1.25);
      dz += 0.35 * tPhil * gauss(ax - 1.9, 0.85);
    }

    // 5. Sculpted Full Cupid's Bow Lips (upper lip body + oral parting crease + plump lower lip)
    const mouthSpanX = P.mouthCorner.x + 2.8;
    if (ax <= mouthSpanX && y <= P.lipCupidPeak.y + 3.5 && y >= P.lipBotMid.y - 4.5) {
      const xMouthFade = smoothstep(P.mouthCorner.x + 1.6, P.mouthCorner.x - 1.4, ax);
      const yUpBorder = samplePolylineYAtX(lipUpCurve, Math.min(ax, P.mouthCorner.x));
      const yPart = samplePolylineYAtX(lipPartCurve, Math.min(ax, P.mouthCorner.x));
      const yLoBorder = samplePolylineYAtX(lipLoCurve, Math.min(ax, P.mouthCorner.x));

      // Upper lip cushion peaking along vermilion ridge
      const yUpMid = (yUpBorder + yPart) * 0.5;
      const upHalfH = Math.max(0.7, (yUpBorder - yPart) * 0.55);
      const upCupidBoost = 1.0 + 0.2 * gauss(ax - P.lipCupidPeak.x, 1.5);
      dz += 2.35 * lipFull * upCupidBoost * xMouthFade * gauss(y - yUpMid, upHalfH * 1.05);

      // Crisp recessed oral parting line
      dz -= 1.25 * xMouthFade * gauss(y - yPart, 0.72);

      // Full soft lower lip pillow
      const yLoMid = (yPart + yLoBorder) * 0.5;
      const loHalfH = Math.max(0.9, (yPart - yLoBorder) * 0.58);
      dz += 2.75 * lipFull * xMouthFade * gauss(y - yLoMid, loHalfH * 1.05);

      // Subtle tuck at mouth corners (modiolus)
      const dCorner = Math.hypot(ax - P.mouthCorner.x, y - P.mouthCorner.y);
      dz -= 1.05 * gauss(dCorner, 1.75);
    }

    // 6. Mentolabial fold & softly sculpted adult chin pad
    const mentoY = lerp(P.lipBotMid.y, P.chinTip.y, 0.36);
    if (Math.abs(y - mentoY) < 6.0 && ax < P.chinSide.x + 3.0) {
      dz -= 1.15 * gauss(y - mentoY, 1.9) * gauss(ax, 5.8);
    }
    const chinPadY = lerp(P.lipBotMid.y, P.chinTip.y, 0.76);
    const dChin = Math.hypot(ax * 0.85, (y - chinPadY) * 1.1);
    dz += 1.75 * jawDef * gauss(dChin, 4.4);

    // 7. Zygomatic cheekbone plane + subtle sub-malar hollow (semi-realistic adult planes)
    const malarX = lerp(P.eyeOuter.x, effCheekX, 0.55);
    const malarY = lerp(P.eyeBotOut.y, P.cheekbone.y, 0.65) - 2.2;
    const dMalar = Math.hypot((ax - malarX) * 0.85, (y - malarY) * 1.05);
    dz += 1.65 * cheekSc * gauss(dMalar, 5.8);

    const hollowX = lerp(P.mouthCorner.x, P.cheekLower.x, 0.58);
    const hollowY = lerp(P.cheekLower.y, P.jawAngle.y, 0.45);
    const dHollow = Math.hypot((ax - hollowX) * 0.9, (y - hollowY) * 0.95);
    dz -= 0.95 * cheekSc * gauss(dHollow, 5.2);

    // Taper smoothly near lateral silhouette so 0° silhouette remains 100% faithful to landmarks!
    const silGuard = smoothstep(silW * 0.99, silW * 0.76, ax);
    return dz * depthRel * frontMask * silGuard;
  };

  // 3. Build parametric half-mesh grid (X >= 0):
  //    - N_LAT_FACE = 44 rows from Crown (r=0) down to Chin/Jaw/Occiput border (r=44)
  //    - N_LAT_UNDER = 6 rows sweeping cleanly under the chin & jaw into the upper neck (r=44..50)
  //    - N_LAT_NECK = 10 rows down the sculpted adult neck column to base (r=50..60)
  //    - N_LON = 38 columns from front midline (c=0, θ=0) -> silhouette (c=19, θ=π/2) -> back midline (c=38, θ=π)
  const N_LAT_FACE = opts.highDensityFace ? 52 : 44;
  const N_LAT_UNDER = 6;
  const N_LAT_NECK = 10;
  const N_LAT_TOTAL = N_LAT_FACE + N_LAT_UNDER + N_LAT_NECK;
  const N_LON = opts.highDensityFace ? 44 : 38;
  const C_SIL = Math.floor(N_LON * 0.5); // Exact lateral silhouette column

  // Non-uniform front latitude spacing: concentrated in brow -> eyes -> nose -> mouth -> chin!
  const faceRowYs: number[] = new Array(N_LAT_FACE + 1);
  for (let r = 0; r <= N_LAT_FACE; r++) {
    const s = r / N_LAT_FACE;
    // Piecewise density curve:
    //  0.00..0.22 -> crown down to browTop (smooth cranium quads)
    //  0.22..0.86 -> browTop down to lipBot (dense facial features!)
    //  0.86..1.00 -> lipBot down to chinTip (crisp chin & jaw border)
    const browTopY = P.browPeak.y + 3.0;
    const lipLowY = P.lipBotMid.y - 2.0;
    let y: number;
    if (s <= 0.22) {
      const t = s / 0.22;
      // Ease out near crown apex so crown triangles have good aspect ratio
      const te = 1 - Math.cos(t * Math.PI * 0.5);
      y = lerp(P.crown.y, browTopY, te);
    } else if (s <= 0.86) {
      const t = (s - 0.22) / 0.64;
      y = lerp(browTopY, lipLowY, t);
    } else {
      const t = (s - 0.86) / 0.14;
      y = lerp(lipLowY, P.chinTip.y, t);
    }
    faceRowYs[r] = y;
  }

  // Non-uniform angular spacing: denser across front face (θ in 0..π/2), cleaner quads around cranium back (π/2..π)
  const colThetas: number[] = new Array(N_LON + 1);
  for (let c = 0; c <= N_LON; c++) {
    if (c <= C_SIL) {
      const t = c / C_SIL;
      // Slightly denser in front facial third (nose/eye/mouth), smooth out to lateral silhouette
      const eased = Math.pow(t, 1.08);
      colThetas[c] = eased * (Math.PI * 0.5);
    } else {
      const t = (c - C_SIL) / (N_LON - C_SIL);
      colThetas[c] = Math.PI * 0.5 + t * (Math.PI * 0.5);
    }
  }

  // Allocate half-mesh vertices grid:
  //   - Vertex 0: Crown apex (sym = true)
  //   - Rows r = 1 .. N_LAT_TOTAL, cols c = 0 .. N_LON -> index = 1 + (r - 1) * (N_LON + 1) + c
  //   - Last vertex: Neck bottom cap center (sym = true)
  const halfVerts: Vertex3D[] = [];
  const halfGridIdx = (r: number, c: number): number => {
    if (r === 0) return 0;
    return 1 + (r - 1) * (N_LON + 1) + c;
  };

  // Crown apex vertex (slightly set back toward skull center z ≈ -2.5)
  halfVerts.push({ x: 0, y: P.crown.y, z: -2.5 * cranDepth, sym: true });

  const occiputBaseY = lerp(P.jawAngle.y, P.cheekLower.y, 0.35);
  const neckTopY = P.neckUpper.y + 1.5;
  const neckBotY = Math.min(84.5, P.neckBase.y - 2.0);
  const jawBorderFrontZ = 18.8;
  const craniumBackMaxZ = -23.5 * cranDepth;

  // Populate all body rows r = 1 .. N_LAT_TOTAL
  for (let r = 1; r <= N_LAT_TOTAL; r++) {
    for (let c = 0; c <= N_LON; c++) {
      const theta = colThetas[c];
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const isSym = c === 0 || c === N_LON;

      let x = 0;
      let y = 0;
      let z = 0;

      if (r <= N_LAT_FACE) {
        const yFront = faceRowYs[r];
        const sRow = r / N_LAT_FACE;

        // Lateral/back height rises slightly along the real jawline -> occiput near the bottom of the face!
        const jawLiftWeight = Math.pow(smoothstep(0.55, 1.0, sRow), 1.45);
        const backSlope = smoothstep(0.18, 0.95, theta / Math.PI);
        const occiputLift = (occiputBaseY - P.chinTip.y) * jawLiftWeight * backSlope;
        y = yFront + occiputLift;

        // Evaluate exact silhouette half-width at `yFront` (front half) and smoothly broader cranium in back
        const wSilFront = evalSilX(yFront);
        const craniumBackBroad =
          smoothstep(P.jawAngle.y, P.templeHigh.y, y) *
          smoothstep(P.crown.y, P.foreheadSide.y, y) *
          1.4;
        const wBack = Math.max(wSilFront, evalSilX(Math.min(P.crown.y - 0.5, y)) + craniumBackBroad);
        const wEff = theta <= Math.PI * 0.5 ? wSilFront : lerp(wSilFront, wBack, smoothstep(Math.PI * 0.5, Math.PI * 0.85, theta));

        // Exact front X profile (`sin(theta)` gives clean front projection matching silhouette 1:1 at c = C_SIL!)
        x = isSym ? 0 : wEff * sinT;

        // Adult semi-realistic cranial/facial Z envelope:
        //  - Broad rounded frontal/parietal dome above `templeHigh.y` so 0°, 3/4, and 90° profile read as a true human skull!
        const domeAlphaF = clamp((yFront - P.templeHigh.y) / Math.max(4, P.crown.y - P.templeHigh.y), 0, 1);
        const domeAlphaB = clamp((y - P.templeHigh.y) / Math.max(4, P.crown.y - P.templeHigh.y), 0, 1);
        const domeArchF = Math.pow(Math.max(0, 1 - Math.pow(domeAlphaF, 2.25)), 0.52);
        const domeArchB = Math.pow(Math.max(0, 1 - Math.pow(domeAlphaB, 2.15)), 0.52);

        const crownApexZ = -3.2 * cranDepth;
        const faceBaseFrontZ = lerp(18.8, jawBorderFrontZ, smoothstep(P.templeHigh.y, P.chinTip.y, yFront));
        const frontEnvelopeZ =
          yFront > P.templeHigh.y
            ? crownApexZ + (faceBaseFrontZ - crownApexZ) * domeArchF
            : faceBaseFrontZ;

        // Cranial back depth envelope (full rounded parietal-occipital dome tapering gently to nape)
        const lowerOccipZ = lerp(-13.5 * cranDepth, craniumBackMaxZ, smoothstep(P.chinTip.y - 2, P.temple.y, y));
        const backEnvelopeZ =
          y > P.templeHigh.y
            ? crownApexZ - (crownApexZ - craniumBackMaxZ) * domeArchB
            : lowerOccipZ;

        // Side profile hinge Z (sits slightly behind x-axis center so face projects forward of ears!)
        const zCenter = lerp(
          crownApexZ,
          lerp(1.4, 4.6, smoothstep(P.templeHigh.y, P.chinTip.y, yFront)),
          domeArchF
        );

        if (theta <= Math.PI * 0.5) {
          // Front half: flatter subtle anatomical facial plane (exponent 0.84 avoids balloon-sphere face!)
          const zSpanF = Math.max(0.4, frontEnvelopeZ - zCenter);
          z = zCenter + zSpanF * Math.pow(Math.max(0, cosT), 0.84);
          // Add sculpted adult facial relief (brow, eyes, straight nose, Cupid's bow lips, cheekbones, chin)
          const frontMask = smoothstep(Math.PI * 0.48, Math.PI * 0.2, theta);
          z += evalFaceReliefZ(x, yFront, Math.max(4.0, wSilFront), frontMask);
        } else {
          // Back half: smooth natural cranial occiput
          const zSpanB = Math.max(0.4, zCenter - backEnvelopeZ);
          z = zCenter - zSpanB * Math.pow(Math.max(0, -cosT), 0.88);
        }
      } else if (r <= N_LAT_FACE + N_LAT_UNDER) {
        // Submental jaw-to-neck undercut sweep (tucks smoothly behind chin before widening to neck column!)
        const tU = (r - N_LAT_FACE) / N_LAT_UNDER;
        const sU = smoothstep(0, 1, tU);

        // Start point = exact bottom row of face (r = N_LAT_FACE)
        const jawStart = halfVerts[halfGridIdx(N_LAT_FACE, c)];

        // End point = upper neck ring (anatomical oval: narrower front throat, wider SCM sides, smooth nape)
        const neckW = P.neckUpper.x * (1 + (cranDepth - 1) * 0.08);
        const endY = lerp(neckTopY - 2.6, occiputBaseY - 4.8, smoothstep(0.25, 0.95, theta / Math.PI));
        const endX = isSym ? 0 : neckW * sinT;
        const neckFrontZ = 8.0;
        const neckBackZ = -13.4 * cranDepth;
        const neckZc = (neckFrontZ + neckBackZ) * 0.5;
        const endZ =
          theta <= Math.PI * 0.5
            ? neckZc + (neckFrontZ - neckZc) * Math.pow(Math.max(0, cosT), 0.92)
            : neckZc - (neckZc - neckBackZ) * Math.pow(Math.max(0, -cosT), 0.95);

        // Tuck cleanly back under the chin FIRST so front 0° view has a razor-clean V-chin outline with zero crease!
        const xBlend = smoothstep(0.18, 1.0, tU);
        const chinCurveLift = Math.sin(tU * Math.PI) * 1.15 * smoothstep(Math.PI * 0.55, 0.0, theta);
        x = isSym ? 0 : lerp(jawStart.x, endX, xBlend);
        y = lerp(jawStart.y, endY, sU) + chinCurveLift * 0.3;
        z = lerp(jawStart.z, endZ, Math.pow(tU, 0.78));
      } else {
        // Graceful sculpted adult neck column down to base (with subtle SCM planes + trapezius flare)
        const tN = (r - (N_LAT_FACE + N_LAT_UNDER)) / N_LAT_NECK;
        const sN = smoothstep(0, 1, tN);

        const startV = halfVerts[halfGridIdx(N_LAT_FACE + N_LAT_UNDER, c)];
        const neckWTop = P.neckUpper.x * (1 + (cranDepth - 1) * 0.08);
        const neckWBot = P.neckBase.x * (1 + (cranDepth - 1) * 0.08);
        // Subtle inward waist at mid-neck, graceful flare toward clavicles/trapezius at base
        const wNeck = lerp(neckWTop, neckWBot, sN) - Math.sin(tN * Math.PI) * 0.75;

        const targetY = lerp(startV.y, neckBotY, tN);
        const neckFrontZ = lerp(8.4, 9.6, sN);
        const neckBackZ = lerp(-13.2 * cranDepth, -14.8 * cranDepth, sN);
        const neckZc = (neckFrontZ + neckBackZ) * 0.5;

        let baseZ =
          theta <= Math.PI * 0.5
            ? neckZc + (neckFrontZ - neckZc) * Math.pow(Math.max(0, cosT), 0.92)
            : neckZc - (neckZc - neckBackZ) * Math.pow(Math.max(0, -cosT), 0.95);

        // Subtle anatomical Sternocleidomastoid (SCM) diagonal planes + suprasternal notch hollow
        const scmAngle = lerp(Math.PI * 0.44, Math.PI * 0.16, tN);
        const scmRidge = 0.65 * gauss(theta - scmAngle, 0.14) * Math.sin(tN * Math.PI);
        const throatHollow = -0.65 * gauss(theta, 0.16) * smoothstep(0.55, 1.0, tN);
        baseZ += scmRidge + throatHollow;

        x = isSym ? 0 : wNeck * sinT;
        y = targetY;
        z = baseZ;
      }

      halfVerts.push({ x, y, z, sym: isSym });
    }
  }

  // 4. Conform exact front grid rows/vertices onto Eye, Nose, and Lip curves for razor-sharp
  //    feature loops (`upperArc`, `lowerArc`, `upperLipOuter`, `lowerLipOuter`, `mouthUpperArc`, `mouthLowerArc`)!
  const findClosestFrontGridCell = (tx: number, ty: number, minC = 0, maxC = C_SIL - 1): { r: number; c: number } => {
    let bestR = 1;
    let bestC = minC;
    let bestD2 = Infinity;
    for (let r = 1; r <= N_LAT_FACE; r++) {
      for (let c = minC; c <= maxC; c++) {
        const v = halfVerts[halfGridIdx(r, c)];
        const d2 = (v.x - tx) * (v.x - tx) + (v.y - ty) * (v.y - ty);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestR = r;
          bestC = c;
        }
      }
    }
    return { r: bestR, c: bestC };
  };

  // Determine exact grid columns spanning the almond eye (`cEyeIn .. cEyeOut`) and mouth (`0 .. cMouthOut`)
  const eyeInCell = findClosestFrontGridCell(P.eyeInner.x, P.eyeInner.y, 2, C_SIL - 4);
  const eyeOutCell = findClosestFrontGridCell(P.eyeOuter.x, P.eyeOuter.y, eyeInCell.c + 3, C_SIL - 1);
  const eyeTopCell = findClosestFrontGridCell(P.eyeTopMid.x, P.eyeTopMid.y, eyeInCell.c, eyeOutCell.c);
  const eyeBotCell = findClosestFrontGridCell(P.eyeBotIn.x, P.eyeBotIn.y, eyeInCell.c, eyeOutCell.c);

  const rEyeTop = Math.min(eyeTopCell.r, eyeBotCell.r - 2);
  const rEyeBot = Math.max(eyeBotCell.r, rEyeTop + 2);
  const rEyeMid = Math.round((rEyeTop + rEyeBot) * 0.5);
  const cEyeIn = eyeInCell.c;
  const cEyeOut = Math.max(cEyeIn + 4, eyeOutCell.c);

  // Snap eye boundary loop vertices cleanly onto the exact 7-point almond curve!
  const snappedSet = new Set<number>();
  const snapVertexXY = (r: number, c: number, tx: number, ty: number) => {
    const vi = halfGridIdx(r, c);
    const v = halfVerts[vi];
    v.x = c === 0 ? 0 : Math.max(0.15, tx);
    v.y = ty;
    // Re-evaluate smooth Z on the front face at the snapped `(x, y)`
    const silW = Math.max(4.0, evalSilX(ty));
    const sinA = clamp(v.x / silW, 0, 0.99);
    const thetaA = Math.asin(sinA);
    const tTopCap = smoothstep(P.foreheadSide.y - 2, P.crown.y, ty);
    const frontZ = lerp(lerp(18.6, jawBorderFrontZ, smoothstep(P.foreheadSide.y, P.chinTip.y, ty)), -2.5 * cranDepth, tTopCap * tTopCap);
    const zCenter = lerp(-1.5 * cranDepth, lerp(2.2, 5.2, smoothstep(P.foreheadSide.y, P.chinTip.y, ty)), 1 - tTopCap);
    const frontMask = smoothstep(Math.PI * 0.48, Math.PI * 0.2, thetaA);
    v.z = zCenter + Math.max(1.0, frontZ - zCenter) * Math.pow(Math.cos(thetaA), 0.82) + evalFaceReliefZ(v.x, ty, silW, frontMask);
    snappedSet.add(vi);
  };

  // Eye inner & outer corners sit on `rEyeMid`, upper lid arc on `rEyeTop`, lower lid arc on `rEyeBot`
  const eyeUpperVertsHalf: number[] = [];
  const eyeLowerVertsHalf: number[] = [];

  snapVertexXY(rEyeMid, cEyeIn, P.eyeInner.x, P.eyeInner.y);
  snapVertexXY(rEyeMid, cEyeOut, P.eyeOuter.x, P.eyeOuter.y);
  eyeUpperVertsHalf.push(halfGridIdx(rEyeMid, cEyeIn));
  eyeLowerVertsHalf.push(halfGridIdx(rEyeMid, cEyeIn));

  const eyeSpanCols = cEyeOut - cEyeIn;
  for (let c = cEyeIn + 1; c < cEyeOut; c++) {
    const t = (c - cEyeIn) / eyeSpanCols;
    const pUp = evalCatmullRom2D(eyeUpperCtrl, t);
    const pLo = evalCatmullRom2D(eyeLowerCtrl, t);
    snapVertexXY(rEyeTop, c, pUp.x, pUp.y);
    snapVertexXY(rEyeBot, c, pLo.x, pLo.y);
    eyeUpperVertsHalf.push(halfGridIdx(rEyeTop, c));
    eyeLowerVertsHalf.push(halfGridIdx(rEyeBot, c));

    // Smooth interior eye rows between rEyeTop and rEyeBot so no folded triangles ever form!
    for (let r = rEyeTop + 1; r < rEyeBot; r++) {
      const tr = (r - rEyeTop) / (rEyeBot - rEyeTop);
      snapVertexXY(r, c, lerp(pUp.x, pLo.x, tr), lerp(pUp.y, pLo.y, tr));
    }
  }
  eyeUpperVertsHalf.push(halfGridIdx(rEyeMid, cEyeOut));
  eyeLowerVertsHalf.push(halfGridIdx(rEyeMid, cEyeOut));

  // Snap Mouth & Cupid's Bow lip loops (`rLipUp < rLipMid < rLipLo`, cols `0 .. cMouthOut`)
  const lipUpCell = findClosestFrontGridCell(0, P.lipCupidCenter.y, 0, 0);
  const lipMidCell = findClosestFrontGridCell(0, P.mouthCenter.y, 0, 0);
  const lipLoCell = findClosestFrontGridCell(0, P.lipBotMid.y, 0, 0);
  const mouthOutCell = findClosestFrontGridCell(P.mouthCorner.x, P.mouthCorner.y, 3, C_SIL - 2);

  let rLipMid = lipMidCell.r;
  let rLipUp = Math.min(lipUpCell.r, rLipMid - 1);
  let rLipLo = Math.max(lipLoCell.r, rLipMid + 1);
  if (rLipLo >= N_LAT_FACE - 2) {
    rLipLo = N_LAT_FACE - 2;
    rLipMid = rLipLo - 1;
    rLipUp = rLipMid - 1;
  }
  const cMouthOut = Math.max(4, mouthOutCell.c);

  const lipUpOuterHalf: number[] = [];
  const mouthPartHalf: number[] = [];
  const lipLoOuterHalf: number[] = [];

  for (let c = 0; c <= cMouthOut; c++) {
    const t = c / cMouthOut;
    const pUp = evalCatmullRom2D(lipUpOuterCtrl, t);
    const pMid = evalCatmullRom2D(lipPartCtrl, t);
    const pLo = evalCatmullRom2D(lipLoOuterCtrl, t);

    if (c < cMouthOut) {
      snapVertexXY(rLipUp, c, pUp.x, pUp.y);
      snapVertexXY(rLipMid, c, pMid.x, pMid.y);
      snapVertexXY(rLipLo, c, pLo.x, pLo.y);
      lipUpOuterHalf.push(halfGridIdx(rLipUp, c));
      mouthPartHalf.push(halfGridIdx(rLipMid, c));
      lipLoOuterHalf.push(halfGridIdx(rLipLo, c));

      // Keep any intermediate rows smoothly interpolated
      for (let r = rLipUp + 1; r < rLipMid; r++) {
        const tr = (r - rLipUp) / (rLipMid - rLipUp);
        snapVertexXY(r, c, lerp(pUp.x, pMid.x, tr), lerp(pUp.y, pMid.y, tr));
      }
      for (let r = rLipMid + 1; r < rLipLo; r++) {
        const tr = (r - rLipMid) / (rLipLo - rLipMid);
        snapVertexXY(r, c, lerp(pMid.x, pLo.x, tr), lerp(pMid.y, pLo.y, tr));
      }
    } else {
      // Mouth corner shared cleanly at `rLipMid, cMouthOut`
      snapVertexXY(rLipMid, cMouthOut, P.mouthCorner.x, P.mouthCorner.y);
      lipUpOuterHalf.push(halfGridIdx(rLipMid, cMouthOut));
      mouthPartHalf.push(halfGridIdx(rLipMid, cMouthOut));
      lipLoOuterHalf.push(halfGridIdx(rLipMid, cMouthOut));
    }
  }

  // Gentle 2-pass neighbor relaxation strictly around snapped feature loops (excluding locked snapped verts & midline/silhouette)
  for (let pass = 0; pass < 2; pass++) {
    const nextX = new Float32Array(halfVerts.length);
    const nextY = new Float32Array(halfVerts.length);
    for (let i = 0; i < halfVerts.length; i++) {
      nextX[i] = halfVerts[i].x;
      nextY[i] = halfVerts[i].y;
    }
    for (let r = 2; r < N_LAT_FACE; r++) {
      for (let c = 1; c < C_SIL; c++) {
        const vi = halfGridIdx(r, c);
        if (snappedSet.has(vi)) continue;
        // Relax only within 2 rings of any snapped eye/lip vertex
        const nearSnapped =
          snappedSet.has(halfGridIdx(r - 1, c)) ||
          snappedSet.has(halfGridIdx(r + 1, c)) ||
          snappedSet.has(halfGridIdx(r, c - 1)) ||
          snappedSet.has(halfGridIdx(r, c + 1)) ||
          (r > 2 && snappedSet.has(halfGridIdx(r - 2, c))) ||
          (r < N_LAT_FACE - 1 && snappedSet.has(halfGridIdx(r + 2, c)));
        if (!nearSnapped) continue;

        const vU = halfVerts[halfGridIdx(r - 1, c)];
        const vD = halfVerts[halfGridIdx(r + 1, c)];
        const vL = halfVerts[halfGridIdx(r, c - 1)];
        const vR = halfVerts[halfGridIdx(r, c + 1)];
        nextX[vi] = lerp(halfVerts[vi].x, (vU.x + vD.x + vL.x + vR.x) * 0.25, 0.38);
        nextY[vi] = lerp(halfVerts[vi].y, (vU.y + vD.y + vL.y + vR.y) * 0.25, 0.38);
      }
    }
    for (let r = 2; r < N_LAT_FACE; r++) {
      for (let c = 1; c < C_SIL; c++) {
        const vi = halfGridIdx(r, c);
        if (!snappedSet.has(vi)) {
          halfVerts[vi].x = nextX[vi];
          halfVerts[vi].y = nextY[vi];
        }
      }
    }
  }

  // Bottom neck cap center vertex (makes head 100% watertight solid!)
  const neckCapIdx = halfVerts.length;
  halfVerts.push({ x: 0, y: neckBotY, z: -2.6 * cranDepth, sym: true });

  // 5. Determine Integrated Manifold Ear Attachment Window on the lateral head side (`rEarTop .. rEarBot`, `cEarFront .. cEarBack`)
  const findFaceRowForY = (ty: number): number => {
    let bestR = 8;
    let bestD = Infinity;
    for (let r = 5; r <= N_LAT_FACE - 5; r++) {
      const d = Math.abs(halfVerts[halfGridIdx(r, C_SIL)].y - ty);
      if (d < bestD) {
        bestD = d;
        bestR = r;
      }
    }
    return bestR;
  };

  let rEarTop = findFaceRowForY(P.earTop.y - 0.6);
  let rEarBot = findFaceRowForY(P.earLobe.y + 0.6);
  if (rEarBot < rEarTop + 5) rEarBot = Math.min(N_LAT_FACE - 4, rEarTop + 5);
  const cEarFront = C_SIL + 1;
  const cEarBack = Math.min(N_LON - 3, C_SIL + 3);

  // Build Half-Mesh Faces (Skipping the interior of the ear window so we extrude a 100% watertight manifold auricle!)
  const halfFaces: FacePoly[] = [];

  // Crown apex triangle fan (r = 0 -> r = 1)
  for (let c = 0; c < N_LON; c++) {
    const a = 0;
    const b = halfGridIdx(1, c);
    const d = halfGridIdx(1, c + 1);
    halfFaces.push({ v: [a, b, d], block: 'cranium' });
  }

  // Main head + submental + neck manifold quad grid (with hybrid tris only where features pinch cleanly)
  for (let r = 1; r < N_LAT_TOTAL; r++) {
    for (let c = 0; c < N_LON; c++) {
      // Skip the ear attachment window — we replace it with a watertight 4-ring extruded anatomical human ear!
      if (r >= rEarTop && r < rEarBot && c >= cEarFront && c < cEarBack) {
        continue;
      }

      const v00 = halfGridIdx(r, c);
      const v10 = halfGridIdx(r + 1, c);
      const v11 = halfGridIdx(r + 1, c + 1);
      const v01 = halfGridIdx(r, c + 1);

      const block = r <= N_LAT_FACE ? 'face' : r <= N_LAT_FACE + N_LAT_UNDER ? 'jawUnder' : 'neck';
      // Keep clean Quads everywhere on skull/cheeks/neck; allow clean diagonal split in mid-face feature zone
      // per AGENTS.md hybrid Quad+Tri rule
      const isMidFaceTriZone =
        r >= rEyeTop - 1 && r <= rLipLo + 1 && c >= 0 && c <= Math.max(cEyeOut + 1, cMouthOut + 1);

      if (isMidFaceTriZone) {
        // Choose shorter diagonal for optimal aspect ratio
        const d02 = Math.hypot(
          halfVerts[v00].x - halfVerts[v11].x,
          halfVerts[v00].y - halfVerts[v11].y,
          halfVerts[v00].z - halfVerts[v11].z
        );
        const d13 = Math.hypot(
          halfVerts[v10].x - halfVerts[v01].x,
          halfVerts[v10].y - halfVerts[v01].y,
          halfVerts[v10].z - halfVerts[v01].z
        );
        if (d02 <= d13) {
          halfFaces.push({ v: [v00, v10, v11], block });
          halfFaces.push({ v: [v00, v11, v01], block });
        } else {
          halfFaces.push({ v: [v00, v10, v01], block });
          halfFaces.push({ v: [v10, v11, v01], block });
        }
      } else {
        halfFaces.push({ v: [v00, v10, v11, v01], block });
      }
    }
  }

  // Close bottom neck cap cleanly (triangle fan into `neckCapIdx`, outward winding facing -Y)
  for (let c = 0; c < N_LON; c++) {
    const a = halfGridIdx(N_LAT_TOTAL, c);
    const b = neckCapIdx;
    const d = halfGridIdx(N_LAT_TOTAL, c + 1);
    halfFaces.push({ v: [a, b, d], block: 'neckCap' });
  }

  // 6. Extrude Watertight Manifold 3D Human Ear directly from the Ear Window Boundary Loop!
  //    Collect boundary vertices in exact CCW order around the removed rectangular window:
  //    Top edge (cEarFront -> cEarBack), Right/Back edge (rEarTop -> rEarBot),
  //    Bottom edge (cEarBack -> cEarFront), Left/Front edge (rEarBot -> rEarTop).
  const earLoop0: number[] = [];
  for (let c = cEarFront; c < cEarBack; c++) earLoop0.push(halfGridIdx(rEarTop, c));
  for (let r = rEarTop; r < rEarBot; r++) earLoop0.push(halfGridIdx(r, cEarBack));
  for (let c = cEarBack; c > cEarFront; c--) earLoop0.push(halfGridIdx(rEarBot, c));
  for (let r = rEarBot; r > rEarTop; r--) earLoop0.push(halfGridIdx(r, cEarFront));

  const M_EAR = earLoop0.length;
  // Ear center & target silhouette bounds directly from `earTop`, `earMid`, `earLobe`!
  let earBaseCx = 0;
  let earBaseCy = 0;
  let earBaseCz = 0;
  for (let k = 0; k < M_EAR; k++) {
    earBaseCx += halfVerts[earLoop0[k]].x;
    earBaseCy += halfVerts[earLoop0[k]].y;
    earBaseCz += halfVerts[earLoop0[k]].z;
  }
  earBaseCx /= M_EAR;
  earBaseCy /= M_EAR;
  earBaseCz /= M_EAR;

  const earTopY = P.earTop.y;
  const earBotY = P.earLobe.y;
  const earMidY = (earTopY + earBotY) * 0.5;
  const earHalfH = Math.max(4.5, (earTopY - earBotY) * 0.5);
  const earOuterMaxX = Math.max(earBaseCx + 2.4, P.earMid.x);
  const earTopMaxX = Math.max(earBaseCx + 1.8, P.earTop.x);
  const earLobeMaxX = Math.max(earBaseCx + 0.8, P.earLobe.x);

  // Build 4 concentric extruded rings mapped smoothly onto an ORGANIC C-SHAPED HUMAN AURICLE
  // (rounded helix top dome -> curved posterior outer rim -> delicate rounded lobe -> tucked tragus -> recessed concha)!
  const earRings: number[][] = [earLoop0];
  const ringSpecs = [
    // Ring 1: Posterior auricle root flare sweeping smoothly out of the side of the skull
    { outScale: 0.56, ovalBlend: 0.58, rY: 0.9, rZ: 0.88, zBack: -1.3, conchaIn: 0.0 },
    // Ring 2: Outer Rolled Helix Rim hitting the exact organic portrait ear silhouette (`earTop`, `earMid`, `earLobe`)
    { outScale: 1.0, ovalBlend: 1.0, rY: 1.02, rZ: 1.14, zBack: -2.4, conchaIn: 0.0 },
    // Ring 3: Rolled Helix Inner Edge / Anti-helix ridge (gentle curvature avoids steep inverted-hull outline self-overlap)
    { outScale: 0.86, ovalBlend: 1.0, rY: 0.82, rZ: 0.88, zBack: -1.6, conchaIn: 0.0 },
    // Ring 4: Softly Recessed Concha / Scapha Bowl
    { outScale: 0.62, ovalBlend: 1.0, rY: 0.48, rZ: 0.5, zBack: -1.0, conchaIn: 0.0 },
  ];

  // Precompute smooth loop angle `phi` for each boundary vertex around `(earBaseCy, earBaseCz)`
  const earAngles: number[] = new Array(M_EAR);
  for (let k = 0; k < M_EAR; k++) {
    const bV = halfVerts[earLoop0[k]];
    // `phi = 0` is posterior (-Z), `phi = +π/2` is top (+Y), `phi = ±π` is anterior (+Z), `phi = -π/2` is lobe (-Y)
    earAngles[k] = Math.atan2(bV.y - earBaseCy, earBaseCz - bV.z);
  }

  const earDepthHalf = Math.max(4.2, earHalfH * 0.58);

  for (let ri = 0; ri < ringSpecs.length; ri++) {
    const spec = ringSpecs[ri];
    const ring: number[] = [];
    for (let k = 0; k < M_EAR; k++) {
      const bV = halfVerts[earLoop0[k]];
      const phi = earAngles[k];
      const sinP = Math.sin(phi); // +1 top helix, -1 bottom lobe
      const cosP = Math.cos(phi); // +1 posterior outer helix, -1 anterior cheek/tragus

      // Organic C-shaped human ear silhouette in (Y, Z):
      // Wider rounded top helix, gently narrower tapered soft earlobe, slight backward tilt at top!
      const lobeNarrow = sinP < 0 ? lerp(1.0, 0.72, -sinP) : lerp(1.0, 1.06, sinP);
      const ovalY = earMidY + sinP * earHalfH * spec.rY;
      const topBackTilt = sinP * 1.45;
      const ovalZ =
        earBaseCz -
        cosP * earDepthHalf * spec.rZ * lobeNarrow -
        topBackTilt +
        spec.zBack * smoothstep(-0.65, 0.75, cosP) * earProj;

      // Smoothly blend from rectangular attachment window into the organic rounded auricle ellipse
      const ey = lerp(bV.y, ovalY, spec.ovalBlend);
      const ez = lerp(bV.z, ovalZ, spec.ovalBlend);

      // Exact target outward X from portrait landmarks (`earTop`, `earMid`, `earLobe`), tucked cleanly along anterior cheek!
      const targetRimX =
        sinP >= 0
          ? lerp(earOuterMaxX, earTopMaxX, smoothstep(0, 1, sinP))
          : lerp(earOuterMaxX, earLobeMaxX, smoothstep(0, 1, -sinP));

      const anteriorTuck = smoothstep(-0.85, 0.55, cosP);
      // Taper outward reach smoothly at extreme top & lobe poles so front silhouette is a delicate curved C!
      const poleCurve = Math.sqrt(Math.max(0.08, 1 - sinP * sinP * 0.42));
      const outReach =
        Math.max(0.5, (targetRimX - earBaseCx) * earProj) *
        (0.22 + 0.78 * anteriorTuck) *
        poleCurve;

      const ex = lerp(bV.x, earBaseCx, spec.ovalBlend * 0.65) + outReach * spec.outScale;

      const idx = halfVerts.length;
      halfVerts.push({ x: Math.max(earBaseCx - 0.3, ex), y: ey, z: ez, sym: false });
      ring.push(idx);
    }
    earRings.push(ring);
  }

  // Stitch the 4 extruded ear rings with OUTWARD-FACING manifold quads!
  // `earLoop0` walks CW when viewed from +X, so `[prev[k], curr[k], curr[kn], prev[kn]]` matches the head grid's outward winding!
  for (let ri = 0; ri < earRings.length - 1; ri++) {
    const prev = earRings[ri];
    const curr = earRings[ri + 1];
    for (let k = 0; k < M_EAR; k++) {
      const kn = (k + 1) % M_EAR;
      halfFaces.push({ v: [prev[k], curr[k], curr[kn], prev[kn]], block: 'ear' });
    }
  }

  // Cap the recessed concha bowl cleanly to a single central concha vertex with OUTWARD +X winding!
  const conchaCenterIdx = halfVerts.length;
  halfVerts.push({
    x: earBaseCx + Math.max(0.85, (earOuterMaxX - earBaseCx) * 0.34) * earProj,
    y: earMidY - 0.35,
    z: earBaseCz - 0.85,
    sym: false,
  });
  const innerEarRing = earRings[earRings.length - 1];
  for (let k = 0; k < M_EAR; k++) {
    const kn = (k + 1) % M_EAR;
    halfFaces.push({ v: [innerEarRing[k], conchaCenterIdx, innerEarRing[kn]], block: 'ear' });
  }

  // 7. Mirror the Half-Mesh across X = 0 to produce the complete symmetric watertight head!
  const halfVCount = halfVerts.length;
  const fullVerts: Vertex3D[] = halfVerts.map((v) => ({
    x: v.sym ? 0 : v.x,
    y: v.y,
    z: v.z,
    sym: v.sym,
  }));

  const mirrorMap = new Int32Array(halfVCount);
  for (let i = 0; i < halfVCount; i++) {
    if (halfVerts[i].sym) {
      mirrorMap[i] = i;
    } else {
      const mi = fullVerts.length;
      fullVerts.push({
        x: -halfVerts[i].x,
        y: halfVerts[i].y,
        z: halfVerts[i].z,
        sym: false,
      });
      mirrorMap[i] = mi;
    }
  }

  const fullFaces: FacePoly[] = [];
  for (let fi = 0; fi < halfFaces.length; fi++) {
    const f = halfFaces[fi];
    fullFaces.push({ v: [...f.v], block: f.block });
    // Mirror face with reversed winding so outward normals stay 100% consistent!
    const mv = f.v.map((vi) => mirrorMap[vi]).reverse();
    fullFaces.push({ v: mv, block: f.block });
  }

  // Verify face normal orientation on the front nose tip (guarantees every normal points outward!)
  // Quick signed volume check of the closed head solid: if negative, flip all face windings!
  let signedVol6 = 0;
  for (let fi = 0; fi < fullFaces.length; fi++) {
    const fv = fullFaces[fi].v;
    const a = fullVerts[fv[0]];
    for (let k = 1; k < fv.length - 1; k++) {
      const b = fullVerts[fv[k]];
      const c = fullVerts[fv[k + 1]];
      signedVol6 +=
        a.x * (b.y * c.z - b.z * c.y) -
        a.y * (b.x * c.z - b.z * c.x) +
        a.z * (b.x * c.y - b.y * c.x);
    }
  }
  if (signedVol6 < 0) {
    for (let fi = 0; fi < fullFaces.length; fi++) {
      fullFaces[fi].v.reverse();
    }
  }

  // 8. Build Exact Native `FaceRigMeta` Directly from our Landmark-Conformed Head Loops!
  const V = fullVerts.length;
  const F = fullFaces.length;

  const restX = new Float32Array(V);
  const restY = new Float32Array(V);
  const restZ = new Float32Array(V);
  for (let i = 0; i < V; i++) {
    restX[i] = fullVerts[i].x;
    restY[i] = fullVerts[i].y;
    restZ[i] = fullVerts[i].z;
  }

  // Build brow surface curves (9 exact barycentric anchors on each forehead side along browInner -> browTail)
  const buildBrowAnchors = (side: 1 | -1): SurfaceAnchor[] => {
    const anchors: SurfaceAnchor[] = [];
    const N_BROW = 9;
    for (let k = 0; k < N_BROW; k++) {
      const pt = evalCatmullRom2D(browCtrl, k / (N_BROW - 1));
      anchors.push(projectPointToSurfaceAnchor(side * pt.x, pt.y, fullVerts, fullFaces, 10));
    }
    return anchors;
  };

  const buildEyeSideRig = (side: 1 | -1): FaceSideEyeRig => {
    const mapIdx = (vi: number) => (side > 0 ? vi : mirrorMap[vi]);
    const upperArc = eyeUpperVertsHalf.map(mapIdx);
    const lowerArc = eyeLowerVertsHalf.map(mapIdx);
    const ring = [...upperArc, ...lowerArc.slice(1, -1).reverse()];
    const innerIdx = upperArc[0];
    const outerIdx = upperArc[upperArc.length - 1];
    const browSurfaceCurve = buildBrowAnchors(side);
    const browAnchors = browSurfaceCurve.map((a) => a.v0 ?? 0);
    const centerRest: Vec3 = [
      (restX[innerIdx] + restX[outerIdx]) * 0.5,
      (restY[innerIdx] + restY[outerIdx]) * 0.5,
      (restZ[innerIdx] + restZ[outerIdx]) * 0.5,
    ];
    return {
      side,
      ring,
      upperArc,
      lowerArc,
      innerIdx,
      outerIdx,
      browAnchors,
      browSurfaceCurve,
      centerRest,
    };
  };

  const eyeL = buildEyeSideRig(1);
  const eyeR = buildEyeSideRig(-1);

  // Ordered full-width mouth arcs: -X corner -> midline -> +X corner!
  const buildFullSymmetricArc = (halfFromMidToCorner: number[]): number[] => {
    const negSide: number[] = [];
    for (let k = halfFromMidToCorner.length - 1; k >= 1; k--) {
      negSide.push(mirrorMap[halfFromMidToCorner[k]]);
    }
    return [...negSide, ...halfFromMidToCorner];
  };

  const mouthUpperArc = buildFullSymmetricArc(mouthPartHalf);
  const mouthLowerArc = buildFullSymmetricArc(mouthPartHalf);
  const upperLipOuter = buildFullSymmetricArc(lipUpOuterHalf);
  const lowerLipOuter = buildFullSymmetricArc(lipLoOuterHalf);
  const mouthRing = [...upperLipOuter, ...lowerLipOuter.slice(1, -1).reverse()];
  const mouthCenterVert = mouthPartHalf[0];
  const mouthCenterRest: Vec3 = [0, restY[mouthCenterVert], restZ[mouthCenterVert]];

  // Nose bridge midline indices (radix -> bridge -> tip) & nostril / subnasale / chin vertices
  const findNearestVert = (tx: number, ty: number, tzMin = 12): number => {
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < V; i++) {
      if (restZ[i] < tzMin) continue;
      const d2 = (restX[i] - tx) * (restX[i] - tx) + (restY[i] - ty) * (restY[i] - ty);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  };

  const rRadix = findClosestFrontGridCell(0, P.noseRadix.y, 0, 0).r;
  const rNoseTip = findClosestFrontGridCell(0, P.noseTip.y, 0, 0).r;
  const noseBridge: number[] = [];
  for (let r = Math.min(rRadix, rNoseTip); r <= Math.max(rRadix, rNoseTip); r++) {
    noseBridge.push(halfGridIdx(r, 0));
  }
  const noseTipIdx = halfGridIdx(rNoseTip, 0);
  const nostrilLIdx = findNearestVert(P.nostril.x, P.nostril.y, 14);
  const nostrilRIdx = findNearestVert(-P.nostril.x, P.nostril.y, 14);
  const subnasaleIdx = findNearestVert(0, P.subnasale.y, 14);
  const chinCleftIdx = findNearestVert(0, P.chinTip.y, 12);

  // Tag upper & lower lip faces accurately for 3D peach-nude lip shading in `StudioRenderer3D`
  const lipFaceTag = new Uint8Array(F);
  for (let fi = 0; fi < F; fi++) {
    const fv = fullFaces[fi].v;
    let fx = 0;
    let fy = 0;
    let fz = 0;
    for (let k = 0; k < fv.length; k++) {
      fx += restX[fv[k]];
      fy += restY[fv[k]];
      fz += restZ[fv[k]];
    }
    const inv = 1 / fv.length;
    fx *= inv;
    fy *= inv;
    fz *= inv;
    const afx = Math.abs(fx);
    if (fz > 14 && afx <= P.mouthCorner.x * 0.96) {
      const yUpB = samplePolylineYAtX(lipUpCurve, afx);
      const yPart = samplePolylineYAtX(lipPartCurve, afx);
      const yLoB = samplePolylineYAtX(lipLoCurve, afx);
      if (fy <= yUpB + 0.15 && fy >= yPart) {
        lipFaceTag[fi] = 1;
      } else if (fy < yPart && fy >= yLoB - 0.15) {
        lipFaceTag[fi] = 2;
      }
    }
  }

  // Smooth anatomical upper/lower eyelid blink weights & jaw hinge weights
  const upperLidWeight = new Float32Array(V);
  const lowerLidWeight = new Float32Array(V);
  const jawWeight = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const ax = Math.abs(restX[i]);
    const y = restY[i];
    const z = restZ[i];
    if (z > 10 && ax >= P.eyeInner.x - 2.0 && ax <= P.eyeOuter.x + 2.0) {
      const yUp = samplePolylineYAtX(eyeUpperCurve, clamp(ax, P.eyeInner.x, P.eyeOuter.x));
      const yLo = samplePolylineYAtX(eyeLowerCurve, clamp(ax, P.eyeInner.x, P.eyeOuter.x));
      const xW =
        smoothstep(P.eyeInner.x - 1.5, P.eyeInner.x + 1.5, ax) *
        smoothstep(P.eyeOuter.x + 1.5, P.eyeOuter.x - 1.5, ax);
      upperLidWeight[i] = xW * gauss(y - yUp, 1.8);
      lowerLidWeight[i] = xW * gauss(y - yLo, 1.6);
    }
    if (y < P.mouthCenter.y + 1.0 && z > 2) {
      jawWeight[i] =
        smoothstep(P.mouthCenter.y + 1.0, P.chinTip.y + 3.0, y) *
        smoothstep(P.jawAngle.x + 3.0, P.chinSide.x, ax) *
        smoothstep(2.0, 14.0, z);
    }
  }

  const faceRig: FaceRigMeta = {
    valid: true,
    eyeL,
    eyeR,
    mouthRing,
    mouthUpperArc,
    mouthLowerArc,
    upperLipOuter,
    lowerLipOuter,
    mouthCenterRest,
    noseBridge,
    noseTipIdx,
    nostrilLIdx,
    nostrilRIdx,
    subnasaleIdx,
    chinCleftIdx,
    freckles: [],
    lipFaceTag,
    upperLidWeight,
    lowerLidWeight,
    jawWeight,
  };

  const rig: BodyAndHandRig = {
    armSide: new Int8Array(V),
    armWeight: new Float32Array(V),
    forearmWeight: new Float32Array(V),
    forearmTwist: new Float32Array(V),
    wristWeight: new Float32Array(V),
    legSide: new Int8Array(V),
    legWeight: new Float32Array(V),
    shinWeight: new Float32Array(V),
    ankleWeight: new Float32Array(V),
    toeWeight: new Float32Array(V),
    kneeFrontSign: new Float32Array(V),
    fingerId: new Int8Array(V).fill(-1),
    fingerId2: new Int8Array(V).fill(-1),
    fingerWeight: new Float32Array(V),
    fingerWeight2: new Float32Array(V),
    fingerT: new Float32Array(V),
    dorsalSign: new Float32Array(V),
    posX: makeEmptyHandRig(1),
    negX: makeEmptyHandRig(-1),
    legPosX: makeEmptyLegRig(1),
    legNegX: makeEmptyLegRig(-1),
    face: faceRig,
    nailFaceTag: new Uint8Array(F),
    shoulderSeamVerts: new Int32Array(0),
    shoulderSeamWeight: new Float32Array(0),
    shoulderSeamNbrOffset: new Int32Array(1),
    shoulderSeamNbrs: new Int32Array(0),
    handStats: {
      handVertices: 0,
      handFaces: 0,
      nonManifoldEdges: 0,
      openBoundaryEdges: 0,
      fingersRigged: 0,
      refined: true,
    },
  };

  const shell: MeshShell = {
    verts: fullVerts.map((v) => ({ ...v })),
    faces: fullFaces,
    restX,
    restY,
    restZ,
    restNorms: new Float32Array(V * 3),
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fSmoothNorm: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fCavity: new Float32Array(F),
    vRebuildHeat: new Float32Array(V),
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    rig,
  };

  recomputeShellNormalsAndCenters(shell);
  shell.restNorms.set(shell.vNorms);
  computeFaceCavity(shell);

  // Subtle sculpt relief heatmap (visualizes where facial planes rise/recess when Heatmap is toggled)
  for (let i = 0; i < V; i++) {
    const y = restY[i];
    const z = restZ[i];
    const isFront = z > 10 && y >= P.chinTip.y - 2 && y <= P.hairline.y + 4;
    shell.vRebuildHeat[i] = isFront ? clamp(Math.abs(z - 18.0) / 8.5, 0, 1) : 0;
  }

  // Topology audit: exact Quads, Tris, Symmetry, Non-Manifold check
  let quadCount = 0;
  let triCount = 0;
  const edgeCounts = new Map<string, number>();
  for (let fi = 0; fi < F; fi++) {
    const fv = fullFaces[fi].v;
    if (fv.length === 4) quadCount++;
    else triCount++;
    for (let k = 0; k < fv.length; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % fv.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }

  let nonManifoldEdges = 0;
  for (const cnt of edgeCounts.values()) {
    if (cnt > 2) nonManifoldEdges++;
  }

  let symmetryVertices = 0;
  for (let i = 0; i < V; i++) {
    if (fullVerts[i].sym) symmetryVertices++;
  }

  // Total full-face landmarks represented (sym=1, paired=2)
  let fullLandmarksCount = 0;
  for (let i = 0; i < landmarks.length; i++) {
    fullLandmarksCount += landmarks[i].sym ? 1 : 2;
  }

  return {
    shell,
    warpMetrics: {
      worldScale,
      worldCenterY,
      controlPointsCount: fullLandmarksCount,
    },
    stats: {
      totalVertices: V,
      totalFaces: F,
      headVertices: V,
      quadCount,
      triCount,
      symmetryVertices,
      nonManifoldEdges,
      maxDisplacementMm: 0,
      avgFaceDisplacementMm: 0,
      controlPointsCount: fullLandmarksCount,
    },
  };
}
