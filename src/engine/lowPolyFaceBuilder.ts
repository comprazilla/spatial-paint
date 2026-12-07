import { bakeSmoothShell } from './meshEngine';
import type {
  EyeColorId,
  FacePoly,
  FacePoseState,
  MeshShell,
  RawMesh,
  SkinToneId,
  Vertex3D,
} from './types';

export interface LowPolyTopoAudit {
  vertices: number;
  faces: number;
  quads: number;
  triangles: number;
  nonManifoldEdges: number;
  openBoundaryEdges: number;
  symVertices: number;
}

export interface LowPolyFaceBustAsset {
  shell: MeshShell;
  facePaintCanvas: HTMLCanvasElement;
  audit: LowPolyTopoAudit;
}

export interface LowPolyFeatureDrawOpts {
  gazeX?: number;
  fierce?: boolean;
  gender?: 'male' | 'female';
  expression?:
    | 'stoic'
    | 'happy'
    | 'sad'
    | 'battle'
    | 'surprised'
    | 'worried'
    | 'determined'
    | 'shy'
    | 'glance'
    | 'blink';
}

const EYE_PALETTES: Record<
  EyeColorId,
  { top: string; mid: string; glow: string; rim: string }
> = {
  ambar: { top: '#4a2414', mid: '#a55b1e', glow: '#f2b750', rim: '#2c150e' },
  safira: { top: '#14294a', mid: '#2563a8', glow: '#6cc4f5', rim: '#0d1b30' },
  esmeralda: { top: '#123828', mid: '#1f7a55', glow: '#6ce0a8', rim: '#0b2419' },
  violeta: { top: '#2b1647', mid: '#6d39a8', glow: '#c48cf7', rim: '#1a0c2b' },
  castanho: { top: '#2d1912', mid: '#6b3e2b', glow: '#b87852', rim: '#1c0f0a' },
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes seam-free 360° top-pole front-weighted radial UV coordinates across the head & neck
 * (`y >= 56`). Vertices on the lower torso/limbs receive `mask = 0` so pixel-art directional
 * shading on the body quads comes purely from genuine 3D light on flat repeating quads.
 */
export function computeLowPolyFaceUV(rx: number, ry: number, rz: number): [number, number, number] {
  const mask = smoothstep(56.0, 82.0, ry);
  const tY = clamp((180.6 - ry) / (180.6 - 56.0), 0, 1);
  let rUV: number;
  if (tY <= 0.18) {
    rUV = (tY / 0.18) * 0.095;
  } else if (tY <= 0.62) {
    // High texel density across forehead, eyes, nose, cheeks, lips & chin
    rUV = 0.095 + ((tY - 0.18) / 0.44) * 0.255;
  } else {
    rUV = 0.350 + ((tY - 0.62) / 0.38) * 0.140;
  }

  const dz = rz + 4.0;
  const rXZ = Math.hypot(rx, dz);
  if (rXZ < 1e-4) {
    return [0.5, 0.5, mask];
  }
  const ang = Math.atan2(rx, dz); // [-PI, +PI], 0 = front (+Z)
  const absAng = Math.abs(ang);
  const sgn = ang >= 0 ? 1 : -1;
  const wAng = sgn * Math.PI * Math.pow(absAng / Math.PI, 0.65);
  const dirX = Math.sin(wAng);
  const dirY = -Math.cos(wAng);
  const u = clamp(0.5 + dirX * rUV, 0.01, 0.99);
  const v = clamp(0.5 - dirY * rUV, 0.01, 0.99);
  return [u, v, mask];
}

/**
 * Audits manifoldness and symmetry of any RawMesh/MeshShell.
 */
export function auditMeshTopology(verts: Vertex3D[], faces: FacePoly[]): LowPolyTopoAudit {
  const edgeCounts = new Map<string, number>();
  let quads = 0;
  let triangles = 0;

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 4) quads++;
    else triangles++;
    for (let k = 0; k < fv.length; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % fv.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    }
  }

  let nonManifoldEdges = 0;
  let openBoundaryEdges = 0;
  edgeCounts.forEach((cnt) => {
    if (cnt === 1) openBoundaryEdges++;
    else if (cnt > 2) nonManifoldEdges++;
  });

  let symVertices = 0;
  for (let i = 0; i < verts.length; i++) {
    if (verts[i].sym) symVertices++;
  }

  return {
    vertices: verts.length,
    faces: faces.length,
    quads,
    triangles,
    nonManifoldEdges,
    openBoundaryEdges,
    symVertices,
  };
}

/**
 * Models a complete, 100% watertight, symmetric (`X = 0`) Full-Body Stylized Masculine Low-Poly Mesh
 * built intentionally out of repeating planar quad rings (`y ∈ [-412.0, +180.6]`) so directional
 * light catches each square quad naturally like Pixel Art (and smoothly morphs into a feminine
 * hourglass silhouette via `Medidas` sliders!):
 *  - Masculine Head & Integrated Athletic Neck (`r=0..13`) + manifold 6-edge inset Ears.
 *  - Flat Masculine Chest & V-Taper Torso (`r=14..23`): clavicles, flat pectorals, athletic waist, sleek pelvis.
 *  - Manifold 2×2 Arm Sockets -> A-pose upper arms, elbows, forearms, wrists (`a=6`),
 *    16-vert quad-subdivided Palm (`a=7..8`) -> **5 separate articulated 3-segment Quad Fingers**
 *    (Thumb + Index + Middle + Ring + Pinky) with clean inter-finger webbing (`100%` manifold).
 *  - Pelvic Crotch Bifurcation -> 14-quad repeating Legs (quads, patella knee, calf, slim ankle, sculpted foot).
 */
export function buildLowPolyPlanarFaceRawMesh(gender: 'male' | 'female' = 'male'): RawMesh {
  const isFemale = gender === 'female';
  const rings: Array<Array<[number, number, number]>> = [
    // r=0: Crown perimeter
    [
      [0.0, 176.4, 11.8],
      [4.5, 176.2, 11.0],
      [9.0, 175.8, 8.4],
      [12.6, 175.4, 4.0],
      [14.8, 175.0, -1.8],
      [15.0, 175.0, -7.8],
      [13.6, 175.2, -13.8],
      [11.0, 175.5, -18.8],
      [7.6, 175.8, -22.4],
      [3.9, 176.0, -24.4],
      [0.0, 176.1, -25.2],
    ],
    // r=1: Upper forehead & hairline plane
    [
      [0.0, 165.5, 23.2],
      [5.8, 165.5, 22.5],
      [12.4, 165.0, 20.0],
      [18.2, 164.2, 14.2],
      [22.4, 164.0, 6.2],
      [24.2, 164.2, -3.5],
      [22.8, 164.5, -13.2],
      [18.8, 165.0, -22.2],
      [13.2, 165.5, -28.4],
      [6.8, 166.0, -32.0],
      [0.0, 166.2, -33.2],
    ],
    // r=2: Mid forehead & temporal crest
    [
      [0.0, 155.2, 27.2],
      [5.6, 155.2, 26.8],
      [12.4, 154.8, 24.6],
      [18.8, 154.2, 19.0],
      [23.2, 154.0, 9.2],
      [25.6, 154.5, -2.5],
      [24.6, 155.0, -14.2],
      [20.4, 155.5, -24.4],
      [14.4, 156.0, -31.0],
      [7.4, 156.2, -34.4],
      [0.0, 156.5, -35.4],
    ],
    // r=3: Masculine brow ridge & glabella
    [
      [0.0, 147.2, 29.4],
      [5.0, 147.0, 28.6],
      [12.2, 147.0, 27.4],
      [19.0, 146.2, 22.0],
      [22.8, 146.0, 11.2],
      [25.5, 146.5, -1.5],
      [24.4, 147.0, -13.5],
      [20.4, 147.2, -24.0],
      [14.4, 147.2, -30.6],
      [7.4, 147.2, -34.0],
      [0.0, 147.2, -35.0],
    ],
    // r=4: Upper orbital socket & nasal radix
    [
      [0.0, 141.2, 26.8],
      [4.6, 140.8, 24.6],
      [11.6, 141.0, 24.2],
      [18.6, 140.4, 20.6],
      [22.8, 140.8, 10.5],
      [25.2, 141.0, -1.5],
      [24.0, 141.0, -12.8],
      [19.8, 141.0, -22.2],
      [14.0, 141.0, -28.6],
      [7.2, 141.0, -31.8],
      [0.0, 141.0, -32.8],
    ],
    // r=5: Mid eye level / nasal bridge / ear top boundary
    [
      [0.0, 134.8, 29.2],
      [4.5, 135.2, 25.0],
      [11.6, 135.4, 24.6],
      [19.0, 135.2, 20.8],
      [23.8, 135.0, 10.5],
      [25.2, 135.2, -1.5],
      [23.4, 135.2, -11.5],
      [19.0, 135.2, -20.2],
      [13.4, 135.2, -26.2],
      [6.8, 135.2, -29.4],
      [0.0, 135.2, -30.4],
    ],
    // r=6: Angular cheekbone + crisp nose tip + mid-ear
    [
      [0.0, 125.0, 33.8],
      [4.8, 126.2, 26.8],
      [12.0, 129.0, 25.6],
      [20.2, 129.6, 20.6],
      [24.2, 129.8, 9.8],
      [24.8, 129.5, -1.8],
      [22.6, 129.5, -10.8],
      [17.8, 129.5, -18.8],
      [12.6, 129.5, -24.2],
      [6.4, 129.5, -27.0],
      [0.0, 129.5, -28.0],
    ],
    // r=7: Subnasale + lean masculine cheek plane + ear bottom boundary
    [
      [0.0, 120.2, 26.8],
      [4.4, 120.0, 26.2],
      [11.0, 120.6, 23.8],
      [18.4, 121.4, 17.8],
      [22.4, 122.0, 7.6],
      [23.0, 122.0, -2.0],
      [21.0, 122.0, -9.8],
      [16.2, 122.6, -16.8],
      [11.4, 123.5, -21.8],
      [5.8, 124.2, -24.2],
      [0.0, 124.5, -25.0],
    ],
    // r=8: Firm mouth plane + defined masculine jaw ramus
    [
      [0.0, 114.8, 27.4],
      [4.8, 115.0, 26.0],
      [10.2, 115.4, 22.8],
      [16.8, 115.8, 16.0],
      [21.2, 116.4, 5.2],
      [20.6, 116.8, -3.5],
      [17.2, 117.4, -9.8],
      [13.8, 118.0, -14.8],
      [10.0, 118.8, -18.4],
      [5.2, 119.5, -20.4],
      [0.0, 119.8, -21.2],
    ],
    // r=9: Squarer masculine chin + sharper gonial jawline corner
    [
      [0.0, 103.6, 24.4],
      [5.6, 104.2, 23.0],
      [12.0, 107.0, 17.0],
      [17.4, 110.2, 8.8],
      [20.0, 112.8, -0.5],
      [17.6, 113.4, -6.8],
      [15.0, 113.6, -11.2],
      [12.4, 113.8, -14.6],
      [9.2, 114.2, -17.2],
      [4.8, 114.6, -18.6],
      [0.0, 114.8, -19.2],
    ],
    // r=10: Submental under-chin plane
    [
      [0.0, 101.6, 15.6],
      [5.0, 102.0, 14.4],
      [9.4, 103.8, 10.2],
      [12.6, 106.0, 4.2],
      [14.0, 108.0, -2.5],
      [14.0, 109.0, -7.4],
      [12.8, 109.4, -11.4],
      [11.0, 109.6, -14.4],
      [8.4, 110.0, -16.6],
      [4.4, 110.2, -17.8],
      [0.0, 110.4, -18.4],
    ],
    // r=11: Strong upper neck
    [
      [0.0, 96.2, 9.6],
      [4.4, 96.3, 8.8],
      [9.2, 96.6, 5.6],
      [12.6, 97.2, 0.8],
      [13.4, 98.0, -4.6],
      [13.0, 98.6, -9.0],
      [11.8, 99.2, -12.4],
      [10.2, 99.6, -14.8],
      [7.8, 100.0, -16.6],
      [4.0, 100.2, -17.6],
      [0.0, 100.4, -18.0],
    ],
    // r=12: Athletic mid neck (sternocleidomastoid silhouette)
    [
      [0.0, 83.5, 9.2],
      [4.5, 83.6, 8.5],
      [8.8, 83.8, 6.2],
      [12.6, 84.4, 1.2],
      [13.6, 85.2, -4.2],
      [13.2, 86.0, -8.8],
      [12.0, 86.6, -12.2],
      [10.2, 87.2, -14.6],
      [7.8, 87.6, -16.2],
      [4.0, 87.8, -17.2],
      [0.0, 88.0, -17.6],
    ],
    // r=13: Neck base / clavicular notch / muscular trapezius slope
    [
      [0.0, 70.5, 11.4],
      [5.5, 71.6, 12.0],
      [12.5, 72.2, 9.4],
      [21.0, 73.2, 3.2],
      [30.5, 73.5, -2.5],
      [31.5, 73.8, -8.8],
      [28.0, 74.2, -15.0],
      [21.0, 74.8, -18.8],
      [13.8, 75.2, -20.2],
      [7.0, 75.6, -20.8],
      [0.0, 75.8, -21.0],
    ],
    // r=14: Broad Masculine Clavicles & Top of Arm Socket (c=4,5,6 bound upper shoulder opening)
    [
      [0.0, 58.5, 19.2],
      [9.5, 59.8, 19.0],
      [20.5, 61.2, 16.0],
      [32.5, 62.2, 10.2],
      [43.0, 62.0, 3.8],
      [48.5, 62.5, -6.5],
      [43.0, 61.5, -16.5],
      [32.0, 61.0, -22.2],
      [21.0, 60.5, -24.2],
      [10.5, 60.0, -24.8],
      [0.0, 60.0, -25.0],
    ],
    // r=15: Flat Upper Pectorals & Arm Socket Rim (c=5 omitted inside 2x2 arm window)
    [
      [0.0, 45.0, 24.4],
      [10.5, 45.5, 25.6],
      [21.5, 45.5, 24.8],
      [33.5, 45.5, 16.5],
      [45.5, 45.5, 4.8],
      [48.5, 45.0, -6.5], // omitted (arm socket window)
      [45.5, 45.0, -17.2],
      [33.5, 45.5, -25.5],
      [22.0, 45.0, -27.8],
      [11.0, 45.0, -27.2],
      [0.0, 45.0, -25.2],
    ],
    // r=16: FLAT MASCULINE LOWER PECTORALS & axilla floor (c=4,5,6 bound lower shoulder opening)
    [
      [0.0, 31.0, 25.4],
      [11.0, 31.0, 26.8],
      [22.0, 31.5, 25.6],
      [34.0, 31.0, 18.0],
      [43.0, 29.5, 5.0],
      [46.0, 27.5, -6.5],
      [43.0, 28.5, -16.2],
      [33.5, 30.5, -24.5],
      [22.0, 31.0, -27.2],
      [11.0, 31.0, -26.4],
      [0.0, 31.0, -24.4],
    ],
    // r=17: Athletic Ribcage / Sub-pectoral Taper
    [
      [0.0, 15.0, 24.0],
      [10.5, 15.0, 24.4],
      [21.0, 15.5, 22.8],
      [32.0, 15.5, 16.0],
      [40.0, 15.5, 4.4],
      [42.2, 15.5, -6.2],
      [39.2, 15.5, -15.8],
      [31.0, 15.5, -22.5],
      [20.5, 15.5, -24.4],
      [10.5, 15.5, -23.4],
      [0.0, 15.5, -21.4],
    ],
    // r=18: Upper Abdomen / Oblique V-Taper
    [
      [0.0, -2.0, 23.2],
      [10.0, -2.0, 23.4],
      [19.8, -2.0, 21.2],
      [29.5, -2.0, 14.4],
      [36.8, -2.0, 3.6],
      [38.8, -2.0, -5.8],
      [36.2, -2.0, -14.2],
      [28.8, -2.0, -20.0],
      [19.2, -2.0, -21.5],
      [9.8, -2.0, -20.5],
      [0.0, -2.0, -18.8],
    ],
    // r=19: Athletic Masculine Waist (firm obliques, ready to cinch via Waist morph)
    [
      [0.0, -20.0, 22.6],
      [10.0, -20.0, 22.6],
      [19.6, -20.0, 20.4],
      [29.2, -20.0, 13.8],
      [36.2, -20.0, 3.4],
      [38.2, -20.0, -5.8],
      [35.8, -20.0, -14.0],
      [28.5, -20.0, -19.4],
      [19.0, -20.0, -21.0],
      [9.6, -20.0, -20.0],
      [0.0, -20.0, -18.4],
    ],
    // r=20: Iliac Crest
    [
      [0.0, -42.0, 24.4],
      [11.0, -42.0, 24.4],
      [21.6, -42.0, 21.4],
      [31.5, -42.0, 14.0],
      [39.0, -42.0, 3.2],
      [41.2, -42.0, -6.4],
      [38.5, -42.0, -15.6],
      [30.8, -42.0, -21.6],
      [20.5, -42.0, -23.4],
      [10.4, -42.0, -22.4],
      [0.0, -42.0, -20.2],
    ],
    // r=21: Male Hips / Pelvis (compact lateral flare; expands smoothly via Hips morph!)
    [
      [0.0, -66.0, 25.0],
      [12.2, -66.0, 25.0],
      [23.5, -66.0, 21.8],
      [34.0, -66.0, 14.2],
      [41.8, -66.0, 2.8],
      [44.2, -66.0, -6.8],
      [41.2, -66.0, -17.2],
      [32.8, -66.0, -24.2],
      [21.8, -66.0, -26.8],
      [11.0, -66.0, -25.6],
      [0.0, -66.0, -23.0],
    ],
    // r=22: Lower Hip / Trochanter
    [
      [0.0, -82.0, 24.0],
      [12.4, -82.0, 24.0],
      [23.6, -82.0, 20.8],
      [33.8, -82.0, 13.6],
      [41.4, -82.0, 2.4],
      [43.8, -82.0, -6.8],
      [40.6, -82.0, -16.8],
      [32.4, -82.0, -23.4],
      [21.6, -82.0, -25.8],
      [10.8, -82.0, -24.5],
      [0.0, -82.0, -21.8],
    ],
    // r=23: Pelvic Leg Bifurcation Rim
    [
      [0.0, -93.0, 21.2],
      [13.6, -93.0, 21.2],
      [25.2, -93.0, 18.4],
      [34.5, -93.0, 12.0],
      [41.2, -93.0, 1.8],
      [43.4, -93.0, -6.5],
      [40.2, -93.0, -16.0],
      [32.0, -93.0, -21.8],
      [21.4, -93.0, -23.8],
      [10.8, -93.0, -22.6],
      [0.0, -93.0, -19.8],
    ],
  ];

  // Sculpt dedicated feminine hourglass proportions directly across rings when gender === 'female'
  // following the studied 3D Quad table (sternum valley c=0, under-bust recess r=17, cinched waist r=19,
  // and monotonic S-curve across r=20 -> r=21 -> r=22 -> r=23 -> L1 with ZERO hip kinks!)
  if (isFemale) {
    // Softer jawline, tapered chin & slimmer neck
    for (let r = 8; r <= 10; r++) {
      for (let c = 1; c < rings[r].length; c++) {
        rings[r][c][0] *= r === 9 ? 0.90 : 0.93;
      }
      if (r === 9) {
        rings[r][0][1] -= 1.0;
        rings[r][1][1] -= 0.8;
      }
    }
    for (let r = 11; r <= 13; r++) {
      for (let c = 1; c < rings[r].length; c++) {
        rings[r][c][0] *= r === 13 ? 0.88 : 0.87;
      }
    }

    // Narrower feminine clavicles & shoulder frame (keeps arm socket inside handRig detection band!)
    for (let r = 14; r <= 16; r++) {
      for (let c = 1; c < rings[r].length; c++) {
        rings[r][c][0] *= c >= 3 && c <= 7 ? 0.90 : 0.92;
      }
    }

    // Natural feminine bust volume on pectoral rings (recess sternum c=0 slightly so flat-quad lighting casts natural cleavage!)
    rings[14][1][2] += 1.8;
    rings[14][2][2] += 2.2;

    rings[15][0][2] -= 0.6;
    rings[15][1][2] += 7.5;
    rings[15][2][2] += 10.2;
    rings[15][3][2] += 5.0;
    rings[15][1][1] -= 0.8;
    rings[15][2][1] -= 1.0;

    rings[16][0][2] -= 1.2;
    rings[16][1][2] += 8.8;
    rings[16][2][2] += 11.8;
    rings[16][3][2] += 5.6;
    rings[16][1][1] -= 1.8;
    rings[16][2][1] -= 2.2;

    // Under-bust ribcage tuck (r=17) so directional light creates a crisp natural shadow under the bust
    rings[17][0][2] -= 0.8;
    rings[17][1][2] += 0.6;
    rings[17][2][2] += 0.8;

    // Cinched feminine waist (r=17..19: 35.5 -> 31.8 -> 30.5)
    for (let c = 1; c < rings[17].length; c++) rings[17][c][0] *= 0.84;
    for (let c = 1; c < rings[18].length; c++) {
      rings[18][c][0] *= 0.82;
      rings[18][c][2] *= 0.90;
    }
    for (let c = 1; c < rings[19].length; c++) {
      rings[19][c][0] *= 0.80;
      rings[19][c][2] *= 0.88;
    }

    // True continuous hourglass hip, glute & trochanter curve (r=20: 38.5 -> r=21: 47.0 -> r=22: 50.0 -> r=23: 48.8)
    for (let c = 1; c < rings[20].length; c++) {
      rings[20][c][0] *= 0.94;
    }
    for (let c = 7; c <= 10; c++) rings[20][c][2] -= 1.4;

    for (let c = 1; c < rings[21].length; c++) {
      rings[21][c][0] *= c >= 2 && c <= 7 ? 1.07 : 1.03;
    }
    for (let c = 6; c <= 10; c++) rings[21][c][2] -= c >= 8 ? 4.2 : 2.8;

    for (let c = 1; c < rings[22].length; c++) {
      rings[22][c][0] *= c >= 2 && c <= 7 ? 1.145 : 1.08;
    }
    rings[22][0][2] += 1.0;
    rings[22][1][2] += 1.2;
    rings[22][2][2] += 1.0;
    for (let c = 6; c <= 10; c++) rings[22][c][2] -= c >= 8 ? 6.2 : 4.0;

    for (let c = 1; c < rings[23].length; c++) {
      rings[23][c][0] *= c >= 2 && c <= 7 ? 1.135 : 1.06;
    }
    for (let c = 6; c <= 10; c++) rings[23][c][2] -= c >= 8 ? 4.8 : 3.2;
  }

  const R = rings.length; // 24
  const C = 11;
  const verts: Vertex3D[] = [];
  const halfGrid: number[][] = Array.from({ length: R }, () => new Array(C).fill(-1));

  const addVert = (x: number, y: number, z: number): number => {
    const sym = Math.abs(x) < 1e-4;
    const idx = verts.length;
    verts.push({ x: sym ? 0 : x, y, z, sym });
    return idx;
  };

  // Crown midline pole (sym: true)
  const topPole = addVert(0, 180.6, -4.5);

  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      // Omit interior vertex of skipped 2x2 arm window so mesh has zero orphan vertices
      if (r === 15 && c === 5) continue;
      const [x, y, z] = rings[r][c];
      halfGrid[r][c] = addVert(x, y, z);
    }
  }

  // Integrated sculpted low-poly ear vertices on +X (inset into r=5..7, c=5..6 boundary)
  const earRimCoords: Array<[number, number, number]> = [
    [26.5, 136.6, -2.5],
    [25.6, 130.0, -2.7],
    [25.5, 122.0, -3.6],
    [27.4, 123.6, -8.8],
    [28.6, 131.5, -10.4],
    [27.8, 138.0, -8.3],
  ];
  const earRimIdx = earRimCoords.map(([x, y, z]) => addVert(x, y, z));
  const earConchaIdx = addVert(24.0, 129.8, -5.8);

  // -------------------------------------------------------------------------
  // A-Pose +X Arm -> Wrist (8-vert) -> 16-vert Palm -> 5 Articulated Fingers!
  // -------------------------------------------------------------------------
  // Base 8-vertex shoulder loop matches opposite winding of torso hole (r=14..15, c=4..5):
  // k: 0=dorsal-ulnar, 1=dorsal-mid-ulnar, 2=dorsal-mid-radial, 3=dorsal-radial,
  //    4=palmar-radial, 5=palmar-mid-radial, 6=palmar-mid-ulnar, 7=palmar-ulnar
  const armS0 = [
    halfGrid[14][6], // 0: dorsal-ulnar
    halfGrid[14][5], // 1: dorsal-mid
    halfGrid[14][4], // 2: dorsal-radial
    halfGrid[15][4], // 3: mid-radial
    halfGrid[16][4], // 4: palmar-radial
    halfGrid[16][5], // 5: palmar-mid
    halfGrid[16][6], // 6: palmar-ulnar
    halfGrid[15][6], // 7: mid-ulnar
  ];

  // Octagonal cross-section profile aligned cleanly from deltoid down to flat dorsal/palmar wrist!
  const armProfile: Array<[number, number, number]> = [
    [0.0, 0.72, -0.84], // 0: dorsal-ulnar
    [0.0, 1.00, -0.32], // 1: dorsal-mid-ulnar
    [0.0, 1.00, 0.32],  // 2: dorsal-mid-radial
    [0.0, 0.72, 0.84],  // 3: dorsal-radial
    [0.0, -0.72, 0.84], // 4: palmar-radial
    [0.0, -1.00, 0.32], // 5: palmar-mid-radial
    [0.0, -1.00, -0.32], // 6: palmar-mid-ulnar
    [0.0, -0.72, -0.84], // 7: palmar-ulnar
  ];

  interface ArmStation {
    cx: number;
    cy: number;
    cz: number;
    rY: number;
    rZ: number;
    dX: number;
  }
  const armStations: ArmStation[] = isFemale
    ? [
        { cx: 53.5, cy: 44.5, cz: -6.5, rY: 12.6, rZ: 10.8, dX: 3.0 }, // a=1 sleeker deltoid
        { cx: 74.5, cy: 20.5, cz: -11.2, rY: 9.8, rZ: 9.5, dX: 3.4 }, // a=2 upper arm
        { cx: 93.0, cy: 0.0, cz: -14.8, rY: 8.8, rZ: 8.6, dX: 3.4 }, // a=3 distal biceps
        { cx: 109.5, cy: -18.0, cz: -16.5, rY: 8.2, rZ: 8.2, dX: 3.1 }, // a=4 elbow joint
        { cx: 129.0, cy: -45.0, cz: -5.5, rY: 7.8, rZ: 8.0, dX: 2.9 }, // a=5 forearm
        { cx: 148.5, cy: -75.0, cz: 5.5, rY: 5.8, rZ: 8.2, dX: 1.8 }, // a=6 wrist ring
      ]
    : [
        { cx: 56.0, cy: 45.5, cz: -6.5, rY: 14.8, rZ: 12.6, dX: 3.4 }, // a=1 muscular deltoid cap
        { cx: 76.0, cy: 21.0, cz: -11.2, rY: 11.4, rZ: 11.0, dX: 3.8 }, // a=2 upper arm mid
        { cx: 94.0, cy: 0.0, cz: -14.8, rY: 10.2, rZ: 10.0, dX: 3.8 }, // a=3 distal biceps
        { cx: 110.0, cy: -18.0, cz: -16.5, rY: 9.4, rZ: 9.4, dX: 3.5 }, // a=4 elbow joint (bakeBodyAndHandRig!)
        { cx: 129.5, cy: -45.0, cz: -5.5, rY: 9.0, rZ: 9.2, dX: 3.2 }, // a=5 mid forearm
        { cx: 148.5, cy: -75.0, cz: 5.5, rY: 6.4, rZ: 8.6, dX: 1.8 }, // a=6 wrist ring (all verts inside sx=[145..152]!)
      ];

  const armRings: number[][] = [armS0];
  for (let s = 0; s < armStations.length; s++) {
    const st = armStations[s];
    const ring: number[] = [];
    for (let k = 0; k < 8; k++) {
      const [, py, pz] = armProfile[k];
      ring.push(
        addVert(
          st.cx + py * st.dX,
          st.cy + py * st.rY,
          st.cz + pz * st.rZ
        )
      );
    }
    armRings.push(ring);
  }

  // -------------------------------------------------------------------------
  // 16-Vertex Manifold Palm Rings (a=7 proximal palm, a=8 distal MCP knuckles)
  // Bridges cleanly from the 8-vert wrist (`armRings[6]`) using pure 1-to-3 quad tiles!
  // Order 0..15 CCW:
  //  0..1: Pinky dorsal   (u, r)
  //  2..3: Ring dorsal    (u, r)
  //  4..5: Middle dorsal  (u, r)
  //  6..7: Index dorsal   (u, r)
  //  8..9: Index palmar   (r, u)
  // 10..11: Middle palmar (r, u)
  // 12..13: Ring palmar   (r, u)
  // 14..15: Pinky palmar  (r, u)
  // -------------------------------------------------------------------------
  // Normalized Z offsets across the palm breadth (ulnar = -1.0 -> radial = +1.0)
  const palmZNorm = [
    -1.00, -0.71, // 0, 1: Pinky
    -0.46, -0.17, // 2, 3: Ring
    0.13, 0.43,   // 4, 5: Middle
    0.70, 1.00,   // 6, 7: Index
  ];
  const buildPalm16Ring = (
    cx: number,
    cy: number,
    cz: number,
    halfZ: number,
    halfY: number,
    archY: number,
    dX: number,
    knuckleDrop = 0
  ): number[] => {
    const ring = new Array<number>(16);
    for (let s = 0; s < 8; s++) {
      const zn = palmZNorm[s];
      const arch = (1 - zn * zn) * archY;
      const z = cz + zn * halfZ;
      const yD = cy + halfY + arch - (s <= 1 ? knuckleDrop : 0);
      const yP = cy - halfY + arch * 0.35 - (s <= 1 ? knuckleDrop : 0);
      // Dorsal index s=0..7 -> ring[0..7]
      ring[s] = addVert(cx + dX, yD, z);
      // Palmar index reversed: s=7 -> ring[8], s=6 -> ring[9], ..., s=0 -> ring[15]
      ring[15 - s] = addVert(cx - dX, yP, z);
    }
    return ring;
  };

  const palmProxRing = buildPalm16Ring(159.5, -86.5, 5.8, 10.6, 5.2, 1.1, 2.2, 0.5);
  const palmMcpRing = buildPalm16Ring(171.5, -98.0, 5.6, 11.8, 4.4, 1.3, 1.8, 1.2);

  // Quad-tile intermediate bridge vertices (two 1-to-3 tiles on dorsal [0->1, 2->3] + two on palmar [4->5, 6->7])
  const wristMidPos = (a: number, b: number, frac: number, outwardY: number, outwardX: number): number => {
    const va = verts[a];
    const vb = verts[b];
    const pMidX = lerp(va.x, vb.x, frac);
    const pMidY = lerp(va.y, vb.y, frac);
    const pMidZ = lerp(va.z, vb.z, frac);
    const tPalm = 0.45;
    // Blend gently toward proximal palm plane
    return addVert(pMidX + outwardX + 4.5 * tPalm, pMidY + outwardY - 4.8 * tPalm, pMidZ);
  };

  const wRing = armRings[6]; // 8-vert wrist
  const tileDorU_0 = wristMidPos(wRing[0], wRing[1], 0.34, 0.2, 0.4);
  const tileDorU_1 = wristMidPos(wRing[0], wRing[1], 0.72, 0.2, 0.4);
  const tileDorR_0 = wristMidPos(wRing[2], wRing[3], 0.28, 0.2, 0.4);
  const tileDorR_1 = wristMidPos(wRing[2], wRing[3], 0.66, 0.2, 0.4);

  const tilePalR_0 = wristMidPos(wRing[4], wRing[5], 0.34, -0.2, -0.4);
  const tilePalR_1 = wristMidPos(wRing[4], wRing[5], 0.72, -0.2, -0.4);
  const tilePalU_0 = wristMidPos(wRing[6], wRing[7], 0.28, -0.2, -0.4);
  const tilePalU_1 = wristMidPos(wRing[6], wRing[7], 0.66, -0.2, -0.4);

  // Extruded 3-Segment Quad Thumb branching cleanly off radial palm quad [palmProxRing[7], palmProxRing[8], palmMcpRing[8], palmMcpRing[7]]
  const thBaseRing = [
    palmProxRing[8], // palmar-prox
    palmProxRing[7], // dorsal-prox
    palmMcpRing[7],  // dorsal-dist
    palmMcpRing[8],  // palmar-dist
  ];
  const thumbOffsets: Array<[number, number, number, number]> = [
    [166.5, -98.0, 21.8, 3.6], // Metacarpal / TMJ
    [172.0, -104.5, 26.8, 3.0], // Proximal phalanx / IP
    [176.5, -110.2, 30.2, 2.4], // Distal tip
  ];
  const thumbRings: number[][] = [thBaseRing];
  for (let t = 0; t < thumbOffsets.length; t++) {
    const [tx, ty, tz, rad] = thumbOffsets[t];
    thumbRings.push([
      addVert(tx - rad * 0.7, ty - rad * 0.85, tz - rad * 0.25), // 0: palmar-prox
      addVert(tx - rad * 0.7, ty + rad * 0.85, tz + rad * 0.35), // 1: dorsal-prox
      addVert(tx + rad * 0.8, ty + rad * 0.85, tz + rad * 0.35), // 2: dorsal-dist
      addVert(tx + rad * 0.8, ty - rad * 0.85, tz - rad * 0.25), // 3: palmar-dist
    ]);
  }

  // Extruded 4 Separate 3-Segment Articulated Quad Fingers (Pinky, Ring, Middle, Index)
  // Natural anatomical length + slight A-pose splay (`euclid >= 7.5u` tip-to-tip for clean 5-finger rig!)
  interface FingerSpec {
    baseLoop: [number, number, number, number]; // [dorsalU, dorsalR, palmarR, palmarU]
    baseCenter: [number, number, number];
    dir: [number, number, number];
    length: number;
    rWidth: number;
    rThick: number;
  }

  const fingerRingVertAvg = (i0: number, i1: number, i2: number, i3: number): [number, number, number] => [
    (verts[i0].x + verts[i1].x + verts[i2].x + verts[i3].x) * 0.25,
    (verts[i0].y + verts[i1].y + verts[i2].y + verts[i3].y) * 0.25,
    (verts[i0].z + verts[i1].z + verts[i2].z + verts[i3].z) * 0.25,
  ];
  const norm3 = (vx: number, vy: number, vz: number): [number, number, number] => {
    const l = Math.hypot(vx, vy, vz) || 1;
    return [vx / l, vy / l, vz / l];
  };

  const fingerSpecs: FingerSpec[] = [
    // Pinky (palmMcpRing[0, 1, 14, 15])
    {
      baseLoop: [palmMcpRing[0], palmMcpRing[1], palmMcpRing[14], palmMcpRing[15]],
      baseCenter: fingerRingVertAvg(palmMcpRing[0], palmMcpRing[1], palmMcpRing[14], palmMcpRing[15]),
      dir: norm3(0.74, -0.64, -0.21),
      length: 23.0,
      rWidth: 2.35,
      rThick: 2.25,
    },
    // Ring (palmMcpRing[2, 3, 12, 13])
    {
      baseLoop: [palmMcpRing[2], palmMcpRing[3], palmMcpRing[12], palmMcpRing[13]],
      baseCenter: fingerRingVertAvg(palmMcpRing[2], palmMcpRing[3], palmMcpRing[12], palmMcpRing[13]),
      dir: norm3(0.75, -0.66, -0.04),
      length: 29.0,
      rWidth: 2.6,
      rThick: 2.5,
    },
    // Middle (palmMcpRing[4, 5, 10, 11])
    {
      baseLoop: [palmMcpRing[4], palmMcpRing[5], palmMcpRing[10], palmMcpRing[11]],
      baseCenter: fingerRingVertAvg(palmMcpRing[4], palmMcpRing[5], palmMcpRing[10], palmMcpRing[11]),
      dir: norm3(0.76, -0.64, 0.11),
      length: 32.5,
      rWidth: 2.75,
      rThick: 2.65,
    },
    // Index (palmMcpRing[6, 7, 8, 9])
    {
      baseLoop: [palmMcpRing[6], palmMcpRing[7], palmMcpRing[8], palmMcpRing[9]],
      baseCenter: fingerRingVertAvg(palmMcpRing[6], palmMcpRing[7], palmMcpRing[8], palmMcpRing[9]),
      dir: norm3(0.71, -0.64, 0.29),
      length: 29.0,
      rWidth: 2.65,
      rThick: 2.55,
    },
  ];

  const fingerChains: number[][][] = [];
  const phalanxFracs = [0.43, 0.74, 1.0];
  const phalanxScales = [0.90, 0.80, 0.64];

  for (let f = 0; f < fingerSpecs.length; f++) {
    const spec = fingerSpecs[f];
    const [dx, dy, dz] = spec.dir;
    // Compute dorsal-palmar ortho axis perpendicular to finger dir and Z-width
    const dAxis = norm3(0.65, 0.76, 0.0);
    const chain: number[][] = [spec.baseLoop.slice()];

    for (let seg = 0; seg < phalanxFracs.length; seg++) {
      const dist = spec.length * phalanxFracs[seg];
      const sc = phalanxScales[seg];
      const rw = spec.rWidth * sc;
      const rt = spec.rThick * sc;
      // Subtle natural relaxed curve toward palmar face at distal phalanges
      const relaxDip = seg === 0 ? 0.0 : seg === 1 ? -1.1 : -2.6;
      const cx = spec.baseCenter[0] + dx * dist + dAxis[0] * relaxDip;
      const cy = spec.baseCenter[1] + dy * dist + dAxis[1] * relaxDip;
      const cz = spec.baseCenter[2] + dz * dist + dAxis[2] * relaxDip;

      chain.push([
        addVert(cx + dAxis[0] * rt, cy + dAxis[1] * rt, cz - rw), // 0: dorsal-ulnar
        addVert(cx + dAxis[0] * rt, cy + dAxis[1] * rt, cz + rw), // 1: dorsal-radial
        addVert(cx - dAxis[0] * rt, cy - dAxis[1] * rt, cz + rw), // 2: palmar-radial
        addVert(cx - dAxis[0] * rt, cy - dAxis[1] * rt, cz - rw), // 3: palmar-ulnar
      ]);
    }
    fingerChains.push(chain);
  }

  // -------------------------------------------------------------------------
  // Pelvis Centerline Bifurcation & Repeating-Quad +X Leg + Sculpted Foot
  // -------------------------------------------------------------------------
  const crotchF = addVert(0.0, -98.5, 11.2); // sym: true
  const crotchM = addVert(0.0, -103.0, -1.0); // sym: true
  const crotchB = addVert(0.0, -98.5, -12.0); // sym: true

  const legL0 = [
    halfGrid[23][10],
    halfGrid[23][9],
    halfGrid[23][8],
    halfGrid[23][7],
    halfGrid[23][6],
    halfGrid[23][5],
    halfGrid[23][4],
    halfGrid[23][3],
    halfGrid[23][2],
    halfGrid[23][1],
    halfGrid[23][0],
    crotchF,
    crotchM,
    crotchB,
  ];

  // 14-vertex CCW perimeter directions around leg center in (X, Z) from back -> outer -> front -> medial
  const legDirs: Array<[number, number]> = [
    [-0.32, -0.95], // 0 back-medial
    [0.24, -0.97], // 1 back-center
    [0.62, -0.78], // 2 back-outer 1
    [0.88, -0.47], // 3 back-outer 2
    [0.99, -0.15], // 4 outer-back
    [0.99, 0.20], // 5 outer-front
    [0.86, 0.51], // 6 front-outer 2
    [0.58, 0.81], // 7 front-outer 1
    [0.24, 0.97], // 8 front-center
    [-0.18, 0.98], // 9 front-medial 1
    [-0.56, 0.83], // 10 front-medial 2
    [-0.88, 0.47], // 11 inner-front
    [-1.00, 0.0], // 12 inner-mid
    [-0.82, -0.57], // 13 inner-back
  ];

  interface LegStation {
    cx: number;
    y: number;
    cz: number;
    rxOut: number;
    rxIn: number;
    rzFront: number;
    rzBack: number;
    toePinchX?: number;
  }
  const legStations: LegStation[] = isFemale
    ? [
        { cx: 26.8, y: -115.0, cz: -1.8, rxOut: 22.6, rxIn: 20.4, rzFront: 22.8, rzBack: 24.8 }, // L1 smooth feminine upper thigh & sub-glute
        { cx: 26.6, y: -152.0, cz: -1.2, rxOut: 19.6, rxIn: 18.2, rzFront: 20.6, rzBack: 20.6 }, // L2 full mid thigh
        { cx: 26.5, y: -192.0, cz: -3.5, rxOut: 15.8, rxIn: 14.8, rzFront: 17.2, rzBack: 16.8 }, // L3 tapered lower thigh
        { cx: 26.5, y: -230.0, cz: -9.5, rxOut: 13.4, rxIn: 13.0, rzFront: 15.0, rzBack: 13.4 }, // L4 knee
        { cx: 27.5, y: -264.0, cz: -13.0, rxOut: 14.0, rxIn: 13.4, rzFront: 13.6, rzBack: 16.0 }, // L5 upper calf
        { cx: 28.5, y: -298.0, cz: -15.5, rxOut: 14.4, rxIn: 13.6, rzFront: 13.0, rzBack: 17.4 }, // L6 sculpted calf
        { cx: 29.0, y: -338.0, cz: -19.0, rxOut: 10.6, rxIn: 10.2, rzFront: 11.2, rzBack: 12.6 }, // L7 lower shin
        { cx: 29.5, y: -376.0, cz: -21.5, rxOut: 8.6, rxIn: 8.4, rzFront: 10.2, rzBack: 9.8 }, // L8 slim ankle
        { cx: 30.6, y: -395.0, cz: -6.5, rxOut: 11.0, rxIn: 10.2, rzFront: 20.8, rzBack: 18.0, toePinchX: 0.88 }, // L9 instep & heel
        { cx: 31.8, y: -412.0, cz: -2.0, rxOut: 11.4, rxIn: 10.4, rzFront: 25.0, rzBack: 19.8, toePinchX: 0.78 }, // L10 slender sole
      ]
    : [
        { cx: 23.8, y: -115.0, cz: -1.5, rxOut: 19.6, rxIn: 19.0, rzFront: 21.8, rzBack: 21.6 }, // L1 athletic upper thigh
        { cx: 25.5, y: -152.0, cz: -1.0, rxOut: 17.8, rxIn: 17.2, rzFront: 19.8, rzBack: 19.2 }, // L2 mid thigh quadriceps
        { cx: 26.2, y: -192.0, cz: -3.5, rxOut: 15.2, rxIn: 14.6, rzFront: 17.0, rzBack: 16.4 }, // L3 lower thigh
        { cx: 26.5, y: -230.0, cz: -9.5, rxOut: 13.8, rxIn: 13.4, rzFront: 15.4, rzBack: 13.6 }, // L4 knee (patella plane)
        { cx: 27.5, y: -264.0, cz: -13.0, rxOut: 14.8, rxIn: 14.0, rzFront: 14.0, rzBack: 16.8 }, // L5 upper calf
        { cx: 28.5, y: -298.0, cz: -15.5, rxOut: 15.6, rxIn: 14.4, rzFront: 13.4, rzBack: 18.6 }, // L6 gastrocnemius peak
        { cx: 29.0, y: -338.0, cz: -19.0, rxOut: 11.4, rxIn: 10.8, rzFront: 11.6, rzBack: 13.2 }, // L7 lower shin
        { cx: 29.5, y: -376.0, cz: -21.5, rxOut: 9.2, rxIn: 8.8, rzFront: 10.6, rzBack: 10.2 }, // L8 slim ankle (detected by handRig!)
        { cx: 30.6, y: -395.0, cz: -6.5, rxOut: 11.6, rxIn: 10.6, rzFront: 21.8, rzBack: 18.8, toePinchX: 0.90 }, // L9 instep & heel
        { cx: 31.8, y: -412.0, cz: -2.0, rxOut: 12.0, rxIn: 10.8, rzFront: 26.2, rzBack: 20.5, toePinchX: 0.80 }, // L10 flat tapered sole
      ];

  const legRings: number[][] = [legL0];
  for (let s = 0; s < legStations.length; s++) {
    const st = legStations[s];
    const ring: number[] = [];
    for (let k = 0; k < 14; k++) {
      const [ux, uz] = legDirs[k];
      let rx = ux >= 0 ? st.rxOut : st.rxIn;
      if (st.toePinchX && uz > 0.35) {
        rx *= lerp(1.0, st.toePinchX, (uz - 0.35) / 0.65);
      }
      const rz = uz >= 0 ? st.rzFront : st.rzBack;
      ring.push(addVert(st.cx + ux * rx, st.y, st.cz + uz * rz));
    }
    legRings.push(ring);
  }

  // Mirror every non-symmetry vertex cleanly across X = 0
  const halfCount = verts.length;
  const mirrorMap = new Int32Array(halfCount);
  for (let i = 0; i < halfCount; i++) {
    const v = verts[i];
    if (v.sym) {
      mirrorMap[i] = i;
    } else {
      mirrorMap[i] = verts.length;
      verts.push({ x: -v.x, y: v.y, z: v.z, sym: false });
    }
  }

  const faces: FacePoly[] = [];
  const pushTri = (a: number, b: number, c: number) => {
    faces.push({ v: [a, b, c], block: 'body' });
    const ma = mirrorMap[a];
    const mb = mirrorMap[b];
    const mc = mirrorMap[c];
    faces.push({ v: [mc, mb, ma], block: 'body' });
  };
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    faces.push({ v: [a, b, c, d], block: 'body' });
    const ma = mirrorMap[a];
    const mb = mirrorMap[b];
    const mc = mirrorMap[c];
    const md = mirrorMap[d];
    faces.push({ v: [md, mc, mb, ma], block: 'body' });
  };

  // 1. Crown Fan (outward +Y)
  for (let c = 0; c < C - 1; c++) {
    pushTri(topPole, halfGrid[0][c], halfGrid[0][c + 1]);
  }

  // 2. Head, Neck & Torso Quad Strips (omitting ear window & 2x2 arm socket window)
  for (let r = 0; r < R - 1; r++) {
    for (let c = 0; c < C - 1; c++) {
      if ((r === 5 || r === 6) && c === 5) continue; // integrated ear
      if ((r === 14 || r === 15) && (c === 4 || c === 5)) continue; // 2x2 arm socket window
      pushQuad(
        halfGrid[r][c],
        halfGrid[r + 1][c],
        halfGrid[r + 1][c + 1],
        halfGrid[r][c + 1]
      );
    }
  }

  // 3. Integrated Manifold Ear (6 boundary vertices)
  const earB = [
    halfGrid[5][5],
    halfGrid[6][5],
    halfGrid[7][5],
    halfGrid[7][6],
    halfGrid[6][6],
    halfGrid[5][6],
  ];
  for (let k = 0; k < 6; k++) {
    const kn = (k + 1) % 6;
    pushQuad(earB[k], earB[kn], earRimIdx[kn], earRimIdx[k]);
    pushTri(earRimIdx[k], earRimIdx[kn], earConchaIdx);
  }

  // 4. Arm Repeating Quads down to Wrist (a=0..6)
  for (let a = 0; a < armRings.length - 1; a++) {
    const A = armRings[a];
    const B = armRings[a + 1];
    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      pushQuad(A[k], A[kn], B[kn], B[k]);
    }
  }

  // 4b. Wrist (8-vert) -> Proximal Palm (16-vert) Pure-Quad Manifold Bridge
  const push1to3QuadTile = (
    b0: number,
    b1: number,
    m0: number,
    m1: number,
    t0: number,
    t1: number,
    t2: number,
    t3: number
  ) => {
    pushQuad(b0, m0, t1, t0);
    pushQuad(b0, b1, m1, m0);
    pushQuad(m1, b1, t3, t2);
    pushQuad(m0, m1, t2, t1);
  };

  // Dorsal spans:
  // wRing[0]->wRing[1] => palmProxRing[0..3] (1-to-3)
  push1to3QuadTile(
    wRing[0],
    wRing[1],
    tileDorU_0,
    tileDorU_1,
    palmProxRing[0],
    palmProxRing[1],
    palmProxRing[2],
    palmProxRing[3]
  );
  // wRing[1]->wRing[2] => palmProxRing[3..4] (1-to-1)
  pushQuad(wRing[1], wRing[2], palmProxRing[4], palmProxRing[3]);
  // wRing[2]->wRing[3] => palmProxRing[4..7] (1-to-3)
  push1to3QuadTile(
    wRing[2],
    wRing[3],
    tileDorR_0,
    tileDorR_1,
    palmProxRing[4],
    palmProxRing[5],
    palmProxRing[6],
    palmProxRing[7]
  );
  // Radial edge: wRing[3]->wRing[4] => palmProxRing[7..8] (1-to-1)
  pushQuad(wRing[3], wRing[4], palmProxRing[8], palmProxRing[7]);
  // Palmar spans:
  // wRing[4]->wRing[5] => palmProxRing[8..11] (1-to-3)
  push1to3QuadTile(
    wRing[4],
    wRing[5],
    tilePalR_0,
    tilePalR_1,
    palmProxRing[8],
    palmProxRing[9],
    palmProxRing[10],
    palmProxRing[11]
  );
  // wRing[5]->wRing[6] => palmProxRing[11..12] (1-to-1)
  pushQuad(wRing[5], wRing[6], palmProxRing[12], palmProxRing[11]);
  // wRing[6]->wRing[7] => palmProxRing[12..15] (1-to-3)
  push1to3QuadTile(
    wRing[6],
    wRing[7],
    tilePalU_0,
    tilePalU_1,
    palmProxRing[12],
    palmProxRing[13],
    palmProxRing[14],
    palmProxRing[15]
  );
  // Ulnar edge: wRing[7]->wRing[0] => palmProxRing[15..0] (1-to-1)
  pushQuad(wRing[7], wRing[0], palmProxRing[0], palmProxRing[15]);

  // 4c. Proximal Palm -> Distal MCP Knuckle Ring (16-vert -> 16-vert, skipping radial thumb socket k=7!)
  for (let k = 0; k < 16; k++) {
    if (k === 7) continue; // thumb socket hole [palmProxRing[7], palmProxRing[8], palmMcpRing[8], palmMcpRing[7]]
    const kn = (k + 1) % 16;
    pushQuad(palmProxRing[k], palmProxRing[kn], palmMcpRing[kn], palmMcpRing[k]);
  }

  // 4d. Inter-Finger Webbing Quads at MCP Ring (3 webbing faces sealing all gaps cleanly!)
  // Web Pinky-Ring: [1, 2, 13, 14]
  pushQuad(palmMcpRing[1], palmMcpRing[2], palmMcpRing[13], palmMcpRing[14]);
  // Web Ring-Middle: [3, 4, 11, 12]
  pushQuad(palmMcpRing[3], palmMcpRing[4], palmMcpRing[11], palmMcpRing[12]);
  // Web Middle-Index: [5, 6, 9, 10]
  pushQuad(palmMcpRing[5], palmMcpRing[6], palmMcpRing[9], palmMcpRing[10]);

  // 4e. Extrude All 4 Fingers (Pinky, Ring, Middle, Index) — 3 Phalanx Quad Segments + 1-Quad Tip Cap!
  for (let f = 0; f < fingerChains.length; f++) {
    const chain = fingerChains[f];
    for (let seg = 0; seg < chain.length - 1; seg++) {
      const A = chain[seg];
      const B = chain[seg + 1];
      for (let k = 0; k < 4; k++) {
        const kn = (k + 1) % 4;
        pushQuad(A[k], A[kn], B[kn], B[k]);
      }
    }
    const tip = chain[chain.length - 1];
    pushQuad(tip[0], tip[1], tip[2], tip[3]);
  }

  // 5. Extruded 3-Segment Quad Thumb + 1-Quad Cap
  for (let t = 0; t < thumbRings.length - 1; t++) {
    const A = thumbRings[t];
    const B = thumbRings[t + 1];
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      pushQuad(A[k], A[kn], B[kn], B[k]);
    }
  }
  const tipThumb = thumbRings[thumbRings.length - 1];
  pushQuad(tipThumb[0], tipThumb[1], tipThumb[2], tipThumb[3]);

  // 6. Repeating-Quad Legs & Feet (14-quad perimeter)
  for (let l = 0; l < legRings.length - 1; l++) {
    const A = legRings[l];
    const B = legRings[l + 1];
    for (let k = 0; k < 14; k++) {
      const kn = (k + 1) % 14;
      pushQuad(A[k], A[kn], B[kn], B[k]);
    }
  }

  // Close flat sole with 6 manifold quads (zero non-manifold edges, downward normal)
  const sole = legRings[legRings.length - 1];
  pushQuad(sole[0], sole[1], sole[12], sole[13]);
  pushQuad(sole[1], sole[2], sole[11], sole[12]);
  pushQuad(sole[2], sole[3], sole[10], sole[11]);
  pushQuad(sole[3], sole[4], sole[9], sole[10]);
  pushQuad(sole[4], sole[5], sole[8], sole[9]);
  pushQuad(sole[5], sole[6], sole[7], sole[8]);

  return { verts, faces };
}

type RGB = [number, number, number];

interface SkinPixelRamp {
  hi: RGB;
  lit: RGB;
  mid: RGB;
  warm: RGB;
  shd: RGB;
  deep: RGB;
  ink: RGB;
  blush: RGB;
}

const SKIN_PIXEL_RAMPS: Record<SkinToneId, SkinPixelRamp> = {
  clara: {
    hi: [255, 241, 230],
    lit: [255, 224, 204],
    mid: [244, 193, 166],
    warm: [230, 152, 134],
    shd: [184, 114, 124],
    deep: [120, 68, 86],
    ink: [44, 22, 34],
    blush: [242, 126, 132],
  },
  dourada: {
    hi: [255, 236, 208],
    lit: [246, 208, 170],
    mid: [228, 174, 134],
    warm: [204, 132, 104],
    shd: [158, 92, 92],
    deep: [100, 54, 66],
    ink: [40, 20, 28],
    blush: [228, 116, 110],
  },
  oliva: {
    hi: [248, 228, 198],
    lit: [230, 198, 160],
    mid: [206, 166, 126],
    warm: [178, 126, 98],
    shd: [134, 88, 82],
    deep: [84, 52, 58],
    ink: [36, 22, 26],
    blush: [206, 112, 106],
  },
  bronze: {
    hi: [240, 202, 168],
    lit: [214, 164, 128],
    mid: [184, 128, 98],
    warm: [152, 92, 76],
    shd: [112, 62, 66],
    deep: [70, 36, 46],
    ink: [30, 14, 22],
    blush: [192, 94, 90],
  },
  ebano: {
    hi: [194, 148, 126],
    lit: [158, 112, 94],
    mid: [126, 82, 72],
    warm: [102, 60, 58],
    shd: [74, 42, 50],
    deep: [44, 24, 34],
    ink: [22, 10, 18],
    blush: [152, 72, 76],
  },
};

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

interface LowPolySurfaceBake {
  size: number;
  valid: Uint8Array;
  posX: Float32Array;
  posY: Float32Array;
  posZ: Float32Array;
  normX: Float32Array;
  normY: Float32Array;
  normZ: Float32Array;
  baseSkinRgbaCache: Map<string, Uint8ClampedArray>;
}

const PIXEL_ART_SIZE = 320;
let cachedSurfaceBake: LowPolySurfaceBake | null = null;

function getLowPolySurfaceBake(): LowPolySurfaceBake {
  if (cachedSurfaceBake) return cachedSurfaceBake;
  const S = PIXEL_ART_SIZE;
  const raw = buildLowPolyPlanarFaceRawMesh();
  const shell = bakeSmoothShell(raw, { preserveRestGeometry: true });
  const V = shell.verts.length;

  const uvs = new Float32Array(V * 2);
  for (let i = 0; i < V; i++) {
    const [u, v] = computeLowPolyFaceUV(shell.restX[i], shell.restY[i], shell.restZ[i]);
    uvs[i * 2] = u * S;
    uvs[i * 2 + 1] = v * S;
  }

  const N = S * S;
  const valid = new Uint8Array(N);
  const posX = new Float32Array(N);
  const posY = new Float32Array(N);
  const posZ = new Float32Array(N).fill(-999);
  const normX = new Float32Array(N);
  const normY = new Float32Array(N);
  const normZ = new Float32Array(N);

  const rasterTri = (i0: number, i1: number, i2: number) => {
    const x0 = uvs[i0 * 2], y0 = uvs[i0 * 2 + 1];
    const x1 = uvs[i1 * 2], y1 = uvs[i1 * 2 + 1];
    const x2 = uvs[i2 * 2], y2 = uvs[i2 * 2 + 1];

    const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(denom) < 1e-4) return;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1);
    const maxX = Math.min(S - 1, Math.ceil(Math.max(x0, x1, x2)) + 1);
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1);
    const maxY = Math.min(S - 1, Math.ceil(Math.max(y0, y1, y2)) + 1);

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        const w0 = ((y1 - y2) * (cx - x2) + (x2 - x1) * (cy - y2)) / denom;
        const w1 = ((y2 - y0) * (cx - x2) + (x0 - x2) * (cy - y2)) / denom;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
          const rz = w0 * shell.restZ[i0] + w1 * shell.restZ[i1] + w2 * shell.restZ[i2];
          const idx = py * S + px;
          if (!valid[idx] || rz > posZ[idx]) {
            valid[idx] = 1;
            posX[idx] = w0 * shell.restX[i0] + w1 * shell.restX[i1] + w2 * shell.restX[i2];
            posY[idx] = w0 * shell.restY[i0] + w1 * shell.restY[i1] + w2 * shell.restY[i2];
            posZ[idx] = rz;
            const nx = w0 * shell.vNorms[i0 * 3] + w1 * shell.vNorms[i1 * 3] + w2 * shell.vNorms[i2 * 3];
            const ny = w0 * shell.vNorms[i0 * 3 + 1] + w1 * shell.vNorms[i1 * 3 + 1] + w2 * shell.vNorms[i2 * 3 + 1];
            const nz = w0 * shell.vNorms[i0 * 3 + 2] + w1 * shell.vNorms[i1 * 3 + 2] + w2 * shell.vNorms[i2 * 3 + 2];
            const nLen = Math.hypot(nx, ny, nz) || 1;
            normX[idx] = nx / nLen;
            normY[idx] = ny / nLen;
            normZ[idx] = nz / nLen;
          }
        }
      }
    }
  };

  for (let fi = 0; fi < raw.faces.length; fi++) {
    const fv = raw.faces[fi].v;
    let minY = 1e9;
    for (let k = 0; k < fv.length; k++) {
      if (shell.restY[fv[k]] < minY) minY = shell.restY[fv[k]];
    }
    // Only rasterize head & upper neck rings onto the 320x320 face pixel atlas
    if (minY < 56.0) continue;
    for (let k = 1; k < fv.length - 1; k++) {
      rasterTri(fv[0], fv[k], fv[k + 1]);
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const prevValid = new Uint8Array(valid);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const idx = py * S + px;
        if (prevValid[idx]) continue;
        let cnt = 0;
        let sx = 0, sy = 0, sz = 0, snx = 0, sny = 0, snz = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= S) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx;
            if (nx < 0 || nx >= S) continue;
            const ni = ny * S + nx;
            if (prevValid[ni]) {
              cnt++;
              sx += posX[ni];
              sy += posY[ni];
              sz += posZ[ni];
              snx += normX[ni];
              sny += normY[ni];
              snz += normZ[ni];
            }
          }
        }
        if (cnt > 0) {
          valid[idx] = 1;
          posX[idx] = sx / cnt;
          posY[idx] = sy / cnt;
          posZ[idx] = sz / cnt;
          const nl = Math.hypot(snx, sny, snz) || 1;
          normX[idx] = snx / nl;
          normY[idx] = sny / nl;
          normZ[idx] = snz / nl;
        }
      }
    }
  }

  cachedSurfaceBake = {
    size: S,
    valid,
    posX,
    posY,
    posZ,
    normX,
    normY,
    normZ,
    baseSkinRgbaCache: new Map(),
  };
  return cachedSurfaceBake;
}

function getBasePixelArtSkinBuffer(
  skinTone: SkinToneId,
  gender: 'male' | 'female' = 'male'
): Uint8ClampedArray {
  const bake = getLowPolySurfaceBake();
  const key = `${skinTone}|${gender}`;
  const existing = bake.baseSkinRgbaCache.get(key);
  if (existing) return existing;

  const S = bake.size;
  const ramp = SKIN_PIXEL_RAMPS[skinTone] || SKIN_PIXEL_RAMPS.clara;
  const stops: RGB[] = [ramp.deep, ramp.shd, ramp.warm, ramp.mid, ramp.lit, ramp.hi];
  const rgba = new Uint8ClampedArray(S * S * 4);
  const isMale = gender === 'male';

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const idx = py * S + px;
      const o = idx * 4;
      if (!bake.valid[idx]) {
        rgba[o] = ramp.mid[0];
        rgba[o + 1] = ramp.mid[1];
        rgba[o + 2] = ramp.mid[2];
        rgba[o + 3] = 255;
        continue;
      }

      const x = bake.posX[idx];
      const y = bake.posY[idx];
      const z = bake.posZ[idx];
      const ny = bake.normY[idx];
      const ax = Math.abs(x);

      let tone = 0.76;

      // Subtle anatomical ambient occlusion accents (orbital dip, glabella, nose bridge, chin shadow, ear concha)
      if (ax < 18.0 && z > 18) {
        const orbShd = Math.exp(-Math.pow((y - 139.8) / 3.2, 2)) * smoothstep(3.5, 8.5, ax);
        tone -= (isMale ? 0.11 : 0.08) * orbShd;
      }
      if (isMale && ax < 4.5 && z > 22 && y > 138 && y < 146) {
        const glabella = Math.exp(-Math.pow((y - 141.6) / 2.2, 2)) * (1 - smoothstep(1.2, 4.2, ax));
        tone -= 0.09 * glabella;
      }
      if (z > 23 && y > 120 && y < 141) {
        const ridgeHi = Math.exp(-Math.pow(x / 1.35, 2)) * smoothstep(123, 127, y) * (1 - smoothstep(137, 141, y));
        tone += 0.10 * ridgeHi;
        const underTip = Math.exp(-Math.pow((y - 122.4) / 1.7, 2)) * (1 - smoothstep(2.0, 4.2, ax));
        tone -= (isMale ? 0.21 : 0.18) * underTip;
      }
      // Subtle angular cheekbone plane shadow for masculine face
      if (isMale && z > 12 && y > 116 && y < 127 && ax > 10.5 && ax < 20.5) {
        const cheekHollow = Math.exp(-Math.pow((y - 121.2) / 3.8, 2)) * Math.exp(-Math.pow((ax - 15.2) / 3.8, 2));
        tone -= 0.09 * cheekHollow;
      }
      if (y < 107 && y > 86 && z > 2) {
        const chinFrontMask = 1 - smoothstep(10.5, 19.0, ax);
        const dropEdge = 92.0 + smoothstep(0, 16, ax) * 7.5;
        const jawShadow = smoothstep(dropEdge - 2.0, dropEdge + 3.5, y) * (1 - smoothstep(103.5, 107.0, y));
        tone -= (isMale ? 0.16 : 0.14) * jawShadow * (0.45 + 0.55 * chinFrontMask);
      }
      if (y >= 58 && y <= 98 && z > 0) {
        const throatHollow = Math.exp(-Math.pow(ax / 3.2, 2)) * Math.exp(-Math.pow((y - 70.5) / 4.2, 2));
        tone -= 0.14 * throatHollow;
      }
      if (ax > 22.2 && y > 119 && y < 141 && z > -13 && z < 1) {
        const concha = Math.exp(-Math.pow((y - 130) / 4.2, 2)) * Math.exp(-Math.pow((z + 5.8) / 2.6, 2)) * (1 - smoothstep(24.5, 26.8, ax));
        tone -= 0.24 * concha;
      }

      const bayer = BAYER_4X4[(py & 3) * 4 + (px & 3)] / 16.0 - 0.46875;
      const bandScaled = clamp(tone, 0, 1) * (stops.length - 1) + bayer * 0.55;
      const bandIdx = clamp(Math.round(bandScaled), 0, stops.length - 1);
      let col: RGB = stops[bandIdx];

      // Feminine warm Bayer blush (muted/omitted on masculine face!)
      if (!isMale) {
        let blushAmt = 0;
        if (z > 17 && y > 121 && y < 133) {
          const cheekL = Math.exp(-((x + 14.5) * (x + 14.5) / 22.0 + (y - 127.5) * (y - 127.5) / 10.5));
          const cheekR = Math.exp(-((x - 14.5) * (x - 14.5) / 22.0 + (y - 127.5) * (y - 127.5) / 10.5));
          const noseBlush = z > 27 ? Math.exp(-(x * x / 8.0 + (y - 126.5) * (y - 126.5) / 4.5)) * 0.55 : 0;
          blushAmt = Math.max(cheekL, cheekR, noseBlush);
        }
        if (blushAmt > 0.28) {
          const ditherCheck = (BAYER_4X4[(py & 3) * 4 + (px & 3)] + 0.5) / 16.0;
          if (blushAmt > 0.72 || blushAmt > ditherCheck + 0.16) {
            col = [
              Math.round(col[0] * 0.62 + ramp.blush[0] * 0.38),
              Math.round(col[1] * 0.62 + ramp.blush[1] * 0.38),
              Math.round(col[2] * 0.62 + ramp.blush[2] * 0.38),
            ];
          }
        }
      }

      if (z > 14 && y > 99 && y < 105 && ax < 8.5) {
        const jawY = 101.4 + smoothstep(0, 8.5, ax) * 1.8;
        if (Math.abs(y - jawY) < 0.65 && ny < -0.35) {
          col = ramp.shd;
        }
      }

      rgba[o] = col[0];
      rgba[o + 1] = col[1];
      rgba[o + 2] = col[2];
      rgba[o + 3] = 255;
    }
  }

  bake.baseSkinRgbaCache.set(key, rgba);
  return rgba;
}

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

/**
 * Paints crisp 320x320 Pixel Art HD facial features directly onto the UV atlas.
 * Defaults to a sharp masculine anime face (straight intense brows, Levi-style hooded eyes,
 * defined nose bridge & restrained mouth), and switches to feminine styling when `gender === 'female'`.
 */
export function drawLowPolyFaceFeaturesCanvas(
  canvas: HTMLCanvasElement,
  facePose: FacePoseState,
  autoBlinkAmount: number,
  eyeColor: EyeColorId = 'safira',
  skinTone: SkinToneId = 'clara',
  opts?: LowPolyFeatureDrawOpts
): void {
  const S = PIXEL_ART_SIZE;
  if (canvas.width !== S) canvas.width = S;
  if (canvas.height !== S) canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const gender: 'male' | 'female' = opts?.gender ?? 'male';
  const isMale = gender === 'male';
  const baseSkin = getBasePixelArtSkinBuffer(skinTone, gender);
  const img = new ImageData(new Uint8ClampedArray(baseSkin), S, S);
  const data = img.data;
  const bake = getLowPolySurfaceBake();
  const ramp = SKIN_PIXEL_RAMPS[skinTone] || SKIN_PIXEL_RAMPS.clara;
  const eyePal = EYE_PALETTES[eyeColor] || EYE_PALETTES.safira;
  const eyeTopRgb = hexToRgb(eyePal.top);
  const eyeMidRgb = hexToRgb(eyePal.mid);
  const eyeGlowRgb = hexToRgb(eyePal.glow);
  const eyeRimRgb = hexToRgb(eyePal.rim);
  const eyeSparkRgb: RGB = [254, 240, 178];
  const effBlink = clamp(facePose.blink + autoBlinkAmount, 0, 1);

  const lashCore: RGB = [20, 13, 22];
  const lashSelout: RGB = [80, 44, 62];
  const creaseCol: RGB = blendRgb(ramp.shd, ramp.deep, 0.55);
  const scleraLit: RGB = [252, 253, 255];
  const scleraShd: RGB = [196, 208, 232];
  const pupilCol: RGB = [20, 12, 18];
  const browCore: RGB = isMale ? [30, 22, 26] : [58, 36, 34];
  const browSoft: RGB = isMale ? [74, 52, 50] : [108, 70, 62];
  const lipCore: RGB = isMale ? [78, 38, 40] : [104, 44, 50];
  const lipTint = isMale
    ? blendRgb(ramp.warm, ramp.shd, 0.35)
    : blendRgb(ramp.warm, [224, 114, 118], 0.58);

  const expr = opts?.expression ?? (opts?.fierce ? 'battle' : 'stoic');
  const fierce = Boolean(opts?.fierce) || expr === 'battle';
  const isSad = expr === 'sad';
  const isHappy = expr === 'happy';
  const isSurprised = expr === 'surprised';
  const isWorried = expr === 'worried';
  const isDetermined = expr === 'determined';
  const isShy = expr === 'shy';

  const gazeX =
    opts?.gazeX ??
    (expr === 'glance' ? 2.2 : isShy ? 1.45 : isWorried ? 0.75 : 0);

  const openMod =
    fierce
      ? 0.80
      : isSurprised
        ? 1.14
        : isSad || isShy
          ? 0.86
          : isDetermined
            ? 0.92
            : 1.0;
  const openY = clamp((1 - effBlink * 0.92) * openMod, 0.08, 1.18);

  const exprBrowLift =
    fierce
      ? -1.1
      : isSurprised
        ? 1.55
        : isHappy
          ? 0.65
          : isWorried
            ? 0.45
            : isDetermined
              ? -0.45
              : 0;
  const browLift = facePose.brow * 1.4 + exprBrowLift;

  // Positive = inner brow down (angry/determined), Negative = inner brow raised (sad/worried/shy)
  const browTilt =
    fierce
      ? 1.05
      : isDetermined
        ? 0.78
        : isSad
          ? -1.15
          : isWorried
            ? -0.95
            : isShy
              ? -0.55
              : 0;

  const exprSmile =
    isHappy
      ? 0.95
      : isSad
        ? -0.82
        : fierce
          ? -0.68
          : isWorried
            ? -0.62
            : isDetermined
              ? 0.32
              : isShy
                ? 0.42
                : !isMale
                  ? 0.24
                  : 0;
  const smileLift = facePose.smile * 1.1 + exprSmile;

  const exprMouthOpen =
    isHappy
      ? 1.38
      : isSurprised
        ? 1.55
        : fierce && !isMale
          ? 0.45
          : 0;
  const mouthOpen3D = Math.max(facePose.mouthOpen * 1.8, exprMouthOpen);

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const idx = py * S + px;
      if (!bake.valid[idx]) continue;
      const z = bake.posZ[idx];
      if (z < 16.0) continue;

      const x = bake.posX[idx];
      const y = bake.posY[idx];
      const ax = Math.abs(x);
      const sx = x >= 0 ? 1 : -1;
      const o = idx * 4;

      const writeCol = (col: RGB, alpha = 1) => {
        if (alpha >= 0.999) {
          data[o] = col[0];
          data[o + 1] = col[1];
          data[o + 2] = col[2];
        } else {
          data[o] = Math.round(data[o] * (1 - alpha) + col[0] * alpha);
          data[o + 1] = Math.round(data[o + 1] * (1 - alpha) + col[1] * alpha);
          data[o + 2] = Math.round(data[o + 2] * (1 - alpha) + col[2] * alpha);
        }
      };

      // 0A. Shy / Blushing Diagonal Pixel Hash Lines across cheeks (`///`)
      if (isShy && z > 20.0 && ax > 9.2 && ax < 17.6 && y > 123.5 && y < 129.8) {
        const blushEnv =
          Math.exp(-Math.pow((ax - 13.4) / 3.4, 2)) *
          Math.exp(-Math.pow((y - 126.6) / 2.4, 2));
        if (blushEnv > 0.22) {
          writeCol([244, 118, 128], blushEnv * 0.55);
          const diagPhase = ((x * sx * 1.25 + y * 0.95) % 2.4 + 2.4) % 2.4;
          if (diagPhase < 0.65 && blushEnv > 0.38) {
            writeCol([226, 78, 96], 0.86);
          }
        }
      }

      // 0B. Worried Temple / Cheek Sweat Drop (`worried` expression)
      if (isWorried && x > 15.8 && x < 19.6 && y > 132.5 && y < 139.5 && z > 17.5) {
        const tDrop = clamp((139.2 - y) / 6.2, 0, 1); // 0 = pointed top, 1 = rounded bottom
        const halfW = 0.25 + Math.sin(tDrop * Math.PI * 0.82) * 1.25;
        const dropDist = Math.abs(x - 17.7) / halfW;
        if (tDrop >= 0.0 && tDrop <= 1.0 && dropDist <= 1.0) {
          if (dropDist > 0.74) {
            writeCol([62, 134, 186], 0.92);
          } else if (x < 17.55 && tDrop > 0.42 && tDrop < 0.78) {
            writeCol([255, 255, 255]);
          } else {
            writeCol([164, 232, 255], 0.95);
          }
          continue;
        }
      }

      // 1. 3D-aligned Anime Eyes (Masculine: sharper hooded aperture | Feminine: fuller expressive)
      if (ax > 4.6 && ax < 19.2 && y > 128.4 && y < 142.8 && z > 18.0) {
        const eyeCy = isMale ? 135.4 : 135.2;
        const eyeRx = isMale ? 5.8 : 5.5;
        const eyeRy = (isMale ? 3.55 : 4.55) * openY;
        const ex = (ax - (isMale ? 11.6 : 11.4)) / eyeRx;
        const ey = (y - eyeCy) / eyeRy;

        // Glistening Tear Droplets at outer/lower eyelid corners for `sad` expression
        if (isSad && ax > 13.0 && ax < 16.6 && y > 128.8 && y < 132.6) {
          const td = Math.hypot((ax - 14.8) / 1.45, (y - 130.6) / 1.35);
          if (td <= 1.0) {
            if (td < 0.45 && y > 130.7) {
              writeCol([255, 255, 255]);
            } else if (td < 0.82) {
              writeCol([148, 224, 255], 0.94);
            } else {
              writeCol([68, 138, 194], 0.88);
            }
            continue;
          }
        }

        if (effBlink > 0.85) {
          const blinkCurve = isMale ? -0.18 + 0.30 * ex * ex : -0.35 + 0.55 * ex * ex;
          const distBlink = Math.abs((y - 134.8) - blinkCurve);
          if (ax > 5.6 && ax < 17.4 && distBlink < 0.55) {
            writeCol(distBlink < 0.36 ? lashCore : lashSelout);
          }
        } else {
          const sadLidSlant = isSad || isWorried ? -0.16 * ex : fierce ? 0.14 * ex : 0;
          const topLid = isMale
            ? 0.96 - 0.36 * ex * ex - 0.08 * ex + sadLidSlant
            : 1.04 - 0.52 * ex * ex + 0.09 * ex + sadLidSlant;
          const botLid = isMale
            ? -0.82 + 0.34 * ex * ex + 0.10 * ex
            : -0.88 + 0.44 * ex * ex + 0.04 * ex + (isHappy ? 0.14 * (1 - ex * ex) : 0);

          const creaseY = eyeCy + (topLid + (isMale ? 0.38 : 0.30)) * eyeRy;
          if (ax > 6.2 && ax < 16.4 && Math.abs(y - creaseY) < 0.32) {
            writeCol(creaseCol, 0.80);
          }

          const topLidWorldY = eyeCy + topLid * eyeRy;
          const lashThick = isMale ? 0.80 : ex > 0.15 ? 0.78 : 0.62;
          if (ax > 5.5 && ax < 17.8 && y >= topLidWorldY - 0.18 && y <= topLidWorldY + lashThick) {
            writeCol(y <= topLidWorldY + lashThick * 0.80 ? lashCore : lashSelout);
            continue;
          }
          // Upturned winged lash ONLY on female styling
          if (!isMale && ax >= 17.0 && ax <= 18.6) {
            const wingY = eyeCy + (0.58 + (ax - 17.0) * 0.24) * eyeRy;
            if (Math.abs(y - wingY) < 0.40) {
              writeCol(ax < 18.0 ? lashCore : lashSelout);
              continue;
            }
          }

          const botLidWorldY = eyeCy + botLid * eyeRy;
          if (ax > 7.2 && ax < 16.4 && Math.abs(y - (botLidWorldY - 0.16)) < (isMale ? 0.32 : 0.28)) {
            writeCol(isMale ? lashCore : lashSelout, isMale ? 0.82 : 0.88);
            continue;
          }
          // Intense Levi under-eye accent line for male character
          if (isMale && ax > 8.0 && ax < 15.6 && Math.abs(y - (botLidWorldY - 1.15)) < 0.24) {
            writeCol(creaseCol, 0.56);
          }

          if (ex >= -0.96 && ex <= 1.0 && ey <= topLid && ey >= botLid) {
            let col: RGB = ey > topLid - (isMale ? 0.44 : 0.36) ? scleraShd : scleraLit;
            if (ex < -0.82 && Math.abs(ey) < 0.45) {
              col = blendRgb(scleraShd, ramp.warm, 0.48);
            }

            const irisScale = isSurprised ? 0.84 : 1.0;
            const irisCenterX = sx * (isMale ? 11.4 : 11.0) + gazeX;
            const ix = (x - irisCenterX) / ((isMale ? 2.95 : 3.25) * irisScale);
            const iy = (y - (eyeCy - 0.15)) / ((isMale ? 3.25 : 3.95) * irisScale * Math.max(0.32, Math.min(1.0, openY)));
            const iDist = Math.hypot(ix, iy);
            if (iDist <= 1.0) {
              if (iDist > 0.82) {
                col = eyeRimRgb;
              } else {
                const vIris = clamp((0.92 - iy) / 1.82, 0, 1);
                const bayer = (BAYER_4X4[(py & 3) * 4 + (px & 3)] / 16.0 - 0.5) * 0.16;
                const vDith = vIris + bayer;
                if (vDith < 0.28) col = eyeTopRgb;
                else if (vDith < 0.58) col = eyeMidRgb;
                else if (vDith < 0.82) col = eyeGlowRgb;
                else col = eyeSparkRgb;

                const pDist = Math.hypot(ix * 2.1, (iy - 0.04) * 1.9);
                if (pDist < 0.94) {
                  col = pupilCol;
                }
              }

              if (openY > 0.35) {
                const hl1 = Math.hypot(
                  (x - (irisCenterX - 1.05)) / (isMale ? 0.72 : 0.85),
                  (y - (eyeCy + 0.95 * Math.min(1.0, openY))) / ((isMale ? 0.68 : 0.80) * Math.min(1.0, openY))
                );
                const hl2 = Math.hypot(
                  (x - (irisCenterX + 1.0)) / 0.42,
                  (y - (eyeCy - 1.05 * Math.min(1.0, openY))) / (0.42 * Math.min(1.0, openY))
                );
                if (hl1 < 1.0) col = [255, 255, 255];
                else if (!isMale && hl2 < 1.0) col = [255, 248, 224];
              }
            }

            writeCol(col);
            continue;
          }
        }
      }

      // 2. Eyebrows (Masculine: thicker, straight/lower | Feminine: slim curved arch, reacts to all 8 expressions!)
      if (ax > 4.6 && ax < 17.6 && y > 139.2 && y < 149.2 && z > 20.0) {
        const bx = (ax - (isMale ? 11.0 : 10.8)) / (isMale ? 6.0 : 5.5);
        const tiltY = browTilt * bx * 1.15;
        const archShape = isSad || isWorried ? -0.35 * bx * bx : isSurprised ? -1.15 * bx * bx : -0.85 * bx * bx;
        const browCenterY = isMale
          ? 143.2 + browLift + tiltY + 0.55 * bx - 0.52 * bx * bx
          : 144.2 + browLift + tiltY + archShape + 0.18 * bx;
        const distBrow = Math.abs(y - browCenterY);
        const thick = (isMale ? 0.88 : 0.72) * (1 - 0.42 * bx * bx);
        if (distBrow < thick) {
          writeCol(distBrow < thick * 0.72 ? browCore : browSoft, 0.96);
          continue;
        }
      }

      // 3. Nose Bridge & Nostril Accents
      if (z > 27.0 && y > 122.0 && y < 134.0 && ax < 3.4) {
        if (isMale && x > -2.0 && x < -0.7 && y > 125.6 && y < 133.5) {
          writeCol(ramp.shd, 0.52);
        }
        const tipDist = Math.hypot(x / 0.85, (y - 125.4) / 0.85);
        if (tipDist < 1.0) {
          writeCol(ramp.hi);
          continue;
        }
        const nostDist = Math.hypot((ax - 1.75) / 0.58, (y - 123.5) / 0.36);
        if (nostDist < 1.0) {
          writeCol(ramp.deep, 0.78);
          continue;
        }
      }

      // 4. Anime Mouth (Reacts to Happy open smile, Surprised oval 'O', Sad/Worried/Angry frown, Determined/Neutral smile)
      if (z > 22.0 && y > 109.6 && y < 119.2 && ax < 5.8) {
        const mx = x / (isMale ? 4.4 : 4.2);
        const wavyOffset = isWorried ? Math.sin(x * 1.45) * 0.26 : 0;
        const mouthBaseY = isMale
          ? 115.2 + (0.14 + smileLift * 0.65) * mx * mx + wavyOffset
          : 115.6 - 0.18 * (1 - mx * mx) + (0.28 + smileLift * 0.85) * mx * mx + wavyOffset;

        if (mouthOpen3D > 0.2 && ax < 4.4) {
          const mCy = mouthBaseY - mouthOpen3D * (isSurprised ? 0.52 : 0.35);
          const mRx = isSurprised ? 2.45 : isHappy ? 3.85 : 3.4;
          const mRy = Math.max(0.45, mouthOpen3D * (isSurprised ? 0.92 : 0.72));
          const mDist = Math.hypot(x / mRx, (y - mCy) / mRy);
          if (mDist <= 1.0) {
            const relY = (y - mCy) / mRy;
            if (mDist > 0.82) {
              writeCol(lipCore);
            } else if (!isSurprised && relY > 0.36 && ax < mRx * 0.72) {
              writeCol([255, 250, 246]);
            } else if (relY < -0.22 && ax < mRx * 0.65) {
              writeCol([218, 98, 108]);
            } else {
              writeCol([82, 28, 38]);
            }
            continue;
          }
        }

        if (!isMale && !isSurprised) {
          const lipDist = Math.hypot(x / 4.0, (y - (mouthBaseY - 0.45 - mouthOpen3D * 0.25)) / 1.35);
          if (lipDist < 1.0) {
            writeCol(lipTint, 0.34);
          }
        }

        if (!isSurprised) {
          const mDist = Math.abs(y - mouthBaseY);
          const mHalf = ax < 2.8 ? 0.50 : 0.36;
          const maxMouthW = isSad || isWorried ? 3.3 : isMale ? 4.5 : 4.2;
          if (ax < maxMouthW && mDist < mHalf) {
            const colM = mDist < mHalf * 0.65 && ax < 3.4 ? lipCore : blendRgb(lipCore, ramp.warm, 0.55);
            writeCol(colM, ax < 3.8 ? 0.94 : 0.70);
            continue;
          }
        }

        const loY = mouthBaseY - 1.35 - mouthOpen3D * 0.55;
        if (!isMale && ax < 1.7 && Math.abs(y - (loY + 0.35)) < 0.30) {
          writeCol(ramp.hi, 0.90);
        } else if (ax < 2.5 && Math.abs(y - (loY - 0.45)) < 0.30) {
          writeCol(ramp.shd, isMale ? 0.78 : 0.68);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

/**
 * Builds the complete Three.js-ready Full-Body Repeating-Quad MeshShell + aligned 320x320 Pixel Art HD face canvas.
 */
export function buildLowPolyPlanarFaceBust(
  facePose: FacePoseState,
  eyeColor: EyeColorId = 'safira',
  skinTone: SkinToneId = 'clara',
  gender: 'male' | 'female' = 'male'
): LowPolyFaceBustAsset {
  const raw = buildLowPolyPlanarFaceRawMesh(gender);
  const audit = auditMeshTopology(raw.verts, raw.faces);
  const shell = bakeSmoothShell(raw);

  const V = shell.verts.length;
  const atlasUv = new Float32Array(V * 2);
  const atlasMask = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const [u, v, mask] = computeLowPolyFaceUV(
      shell.restX[i],
      shell.restY[i],
      shell.restZ[i]
    );
    atlasUv[i * 2] = u;
    atlasUv[i * 2 + 1] = v;
    atlasMask[i] = mask;
  }

  shell.customPaintId = 'lowpoly_planar_face';
  shell.customSoloBust = false;
  shell.customFlatQuads = true;
  shell.customAtlasUv = atlasUv;
  shell.customAtlasMask = atlasMask;
  shell.customPixelArtTex = true;

  const facePaintCanvas = document.createElement('canvas');
  drawLowPolyFaceFeaturesCanvas(facePaintCanvas, facePose, 0, eyeColor, skinTone, { gender });

  return { shell, facePaintCanvas, audit };
}
