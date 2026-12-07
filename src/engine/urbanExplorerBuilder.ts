import type { CasualOutfitLayerState } from './proceduralCasualOutfit';
import { CASUAL_OUTFIT_PALETTES } from './proceduralCasualOutfit';
import type { SkeletonJoint3D, SkeletonRigSnapshot } from './miniStudioRigAndNodes';
import type {
  PackedMaterialEntry,
  PackedMaterialGroup,
  PackedMeshJSON,
  PackedTextureEntry,
} from './types';

/**
 * urbanExplorerBuilder.ts
 *
 * Purpose-built, 3-View Orthographic Silhouette-Measured 3D Character Generator
 * directly derived from the 4 attached turnaround PNGs:
 *   - frente_sem_capuz_rgba_a5d0f7d9.png  (Front silhouette X(y), A-pose arm & heroic leg stance)
 *   - de_lado_sem_capuz_rgba_44e4ce83.png (Side 90° profile Z(y): nose/lips/chin, folded hood, satchel, boots)
 *   - costa_sem_capuz_rgba_1ea8a682.png   (Back view: nape bob, cowl hood, back pockets, strap)
 *   - close_rosto_sem_capuz_rgba_10981302.png (Semi-realistic head/face ratios, almond eyes, layered dark bob)
 *
 * Construction follows the exact Blender half-mirror workflow:
 *   1. Sculpted anatomical body + clothing built in diagonal-diamond (losango) rings symmetric across X=0.
 *   2. Asymmetric crossbody messenger satchel + diagonal strap applied after mirror pass.
 *   3. Exact 33-joint anatomical skeleton + neckPivot + eyeball sockets emitted for live 60-FPS rigging & mouse-look.
 */

export interface UrbanExplorerSubMesh {
  id: string;
  materialKind: 'skin' | 'hair' | 'fabric' | 'leather' | 'metal' | 'eyeFeature';
  attachToHead: boolean; // moves rigidly with head/neck mouse-look!
  pos: Float32Array;
  colors: Float32Array; // 0..1 sRGB per vertex
  indices: Uint32Array;
  visible: boolean;
}

export interface UrbanExplorerCharacterResult {
  meshes: UrbanExplorerSubMesh[];
  skeleton: SkeletonRigSnapshot;
  eyeCenterL: [number, number, number];
  eyeRadiusXYZ: [number, number, number];
  floorY: number;
  crownY: number;
  totalVerts: number;
  totalTris: number;
}

class DiamondMesh {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  addV(x: number, y: number, z: number, rgb: [number, number, number], shade = 1.0): number {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.col.push(
      Math.max(0, Math.min(1, (rgb[0] / 255) * shade)),
      Math.max(0, Math.min(1, (rgb[1] / 255) * shade)),
      Math.max(0, Math.min(1, (rgb[2] / 255) * shade))
    );
    return id;
  }

  bridge(r0: number[], r1: number[], closed: boolean, rowIdx: number, flipWinding = false): void {
    const n = r0.length;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % n;
      const a = r0[i];
      const b = r0[ni];
      const c = r1[i];
      const d = r1[ni];
      if (((i + rowIdx) & 1) === 0) {
        if (flipWinding) {
          this.idx.push(a, c, b, b, c, d);
        } else {
          this.idx.push(a, b, c, b, d, c);
        }
      } else {
        if (flipWinding) {
          this.idx.push(a, c, d, a, d, b);
        } else {
          this.idx.push(a, d, c, a, b, d);
        }
      }
    }
  }

  addPocket(
    cx: number,
    cy: number,
    cz: number,
    nx: number,
    ny: number,
    nz: number,
    tx: number,
    ty: number,
    tz: number,
    ux: number,
    uy: number,
    uz: number,
    halfW: number,
    halfH: number,
    depth: number,
    rgb: [number, number, number],
    deepRgb: [number, number, number],
    withFlap = true
  ): void {
    const p = (st: number, su: number, sn: number): [number, number, number] => [
      cx + tx * st + ux * su + nx * sn,
      cy + ty * st + uy * su + ny * sn,
      cz + tz * st + uz * su + nz * sn,
    ];
    const perim: Array<[number, number]> = [
      [-1, -1],
      [0, -1.03],
      [1, -1],
      [1.03, 0],
      [1, 1],
      [0, 1.02],
      [-1, 1],
      [-1.03, 0],
    ];
    const layers: Array<[number, number, number, number]> = [
      [1.0, 1.0, -0.6, 0.76],
      [1.02, 1.0, depth * 0.78, 0.94],
      [0.88, 0.9, depth * 1.06, 1.05],
    ];
    const loops: number[][] = [];
    for (let li = 0; li < layers.length; li++) {
      const [sw, sh, dn, shd] = layers[li];
      const ring: number[] = [];
      for (const [pt, pu] of perim) {
        const [x, y, z] = p(pt * halfW * sw, pu * halfH * sh, dn);
        ring.push(this.addV(x, y, z, li === 0 ? deepRgb : rgb, shd));
      }
      loops.push(ring);
    }
    this.bridge(loops[0], loops[1], true, 0);
    this.bridge(loops[1], loops[2], true, 1);
    const [fcx, fcy, fcz] = p(0, 0, depth * 1.14);
    const mid = this.addV(fcx, fcy, fcz, rgb, 1.06);
    const top = loops[2];
    for (let i = 0; i < top.length; i++) {
      this.idx.push(mid, top[i], top[(i + 1) % top.length]);
    }
    if (withFlap) {
      const fTop = halfH * 1.05;
      const fBot = halfH * 0.34;
      const fW = halfW * 1.06;
      const fD = depth * 1.34;
      const pts: Array<[number, number, number, number]> = [
        [-fW, fTop, depth * 0.45, 0.92],
        [0, fTop + 0.5, depth * 0.5, 0.96],
        [fW, fTop, depth * 0.45, 0.92],
        [-fW, fBot, fD, 1.06],
        [0, fBot - 1.0, fD + 0.7, 1.10],
        [fW, fBot, fD, 1.06],
      ];
      const fv = pts.map(([st, su, sn, sh]) => {
        const [x, y, z] = p(st, su, sn);
        return this.addV(x, y, z, rgb, sh);
      });
      this.idx.push(fv[0], fv[3], fv[1], fv[1], fv[3], fv[4]);
      this.idx.push(fv[1], fv[4], fv[2], fv[2], fv[4], fv[5]);
      const s0 = this.addV(...p(-fW * 0.95, fBot - 0.9, depth * 0.88), deepRgb, 0.68);
      const s1 = this.addV(...p(0, fBot - 1.5, depth * 0.92), deepRgb, 0.65);
      const s2 = this.addV(...p(fW * 0.95, fBot - 0.9, depth * 0.88), deepRgb, 0.68);
      this.idx.push(fv[3], s0, fv[4], fv[4], s0, s1, fv[4], s1, fv[5], fv[5], s1, s2);
    }
  }

  toSubMesh(
    id: string,
    materialKind: UrbanExplorerSubMesh['materialKind'],
    attachToHead: boolean,
    visible: boolean
  ): UrbanExplorerSubMesh {
    return {
      id,
      materialKind,
      attachToHead,
      pos: new Float32Array(this.pos),
      colors: new Float32Array(this.col),
      indices: new Uint32Array(this.idx),
      visible,
    };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Evaluates a measured piecewise-linear table [(y, val), ...] sorted descending in y.
 */
function sampleTable(table: Array<[number, number]>, y: number): number {
  if (y >= table[0][0]) return table[0][1];
  const last = table.length - 1;
  if (y <= table[last][0]) return table[last][1];
  for (let i = 0; i < last; i++) {
    const [y0, v0] = table[i];
    const [y1, v1] = table[i + 1];
    if (y <= y0 && y >= y1) {
      const t = (y0 - y) / (y0 - y1 || 1);
      return v0 + (v1 - v0) * t;
    }
  }
  return table[last][1];
}

// ============================================================================
// EXACT MEASURED SILHOUETTE TABLES FROM THE 4 ORTHOGRAPHIC PNG REFERENCES
// Coordinate space: Crown = +44, Chin = -22, Waist = -146, Crotch = -198, Sole = -436
// ============================================================================

// Measured Torso Half-Width X(y) (Jacket / Midriff / Pelvis)
const TORSO_RX: Array<[number, number]> = [
  [-26, 11.2], // upper neck
  [-42, 13.0], // neck base
  [-52, 34.0], // inner shoulder / collarbone
  [-64, 42.0], // upper chest
  [-84, 39.5], // bust / hoodie chest
  [-108, 37.5], // ribs / open jacket
  [-128, 36.8], // waist / midriff
  [-148, 41.2], // waistband
  [-168, 46.8], // upper hip
  [-188, 48.8], // full hip
  [-202, 47.6], // crotch level
];

// Measured Torso Front Z+(y) (from de_lado_sem_capuz)
const TORSO_ZF: Array<[number, number]> = [
  [-26, 10.5],
  [-42, 11.5],
  [-52, 14.5],
  [-68, 22.0],
  [-88, 28.5], // bust apex
  [-108, 24.5], // underbust
  [-128, 22.8], // midriff/navel
  [-148, 24.6], // waistband
  [-172, 26.8], // lower abdomen
  [-198, 24.5],
];

// Measured Torso Back Z-(y) (negative values in world Z — natural female lumbar S-curve + glute apex!)
const TORSO_ZB: Array<[number, number]> = [
  [-26, -12.0],
  [-42, -13.8],
  [-52, -16.8],
  [-72, -23.0], // shoulder blades
  [-96, -21.0], // mid back
  [-128, -15.5], // natural inward lumbar curve (matches de_lado!)
  [-152, -21.8], // upper glute swell
  [-178, -30.2], // rounded glute apex (matches de_lado!)
  [-198, -24.5],
];

// Measured Heroic A-Stance Leg Center X(y) (positive side; mirrored for -X)
const LEG_CX: Array<[number, number]> = [
  [-196, 25.0],
  [-220, 27.6],
  [-256, 30.2],
  [-296, 33.8], // knee
  [-336, 38.6], // calf
  [-376, 43.2], // boot shaft
  [-416, 46.6], // boot sole
  [-436, 46.8],
];

// Measured Leg Center Z(y)
const LEG_CZ: Array<[number, number]> = [
  [-196, -2.5],
  [-228, -1.5],
  [-268, -2.5],
  [-296, -4.5], // knee
  [-336, -9.5], // calf sweeps slightly back (de_lado!)
  [-376, -9.0], // ankle
  [-416, -2.0], // foot forward
  [-436, 4.0],
];

// Measured Cargo Pant Leg Half-Width RX(y)
const LEG_RX: Array<[number, number]> = [
  [-196, 24.2],
  [-224, 22.8],
  [-256, 18.6],
  [-296, 16.6], // knee
  [-336, 16.2], // calf
  [-364, 13.4], // tucked into boot collar
];

// Measured Cargo Pant Leg Front/Back RZ(y)
const LEG_RZF: Array<[number, number]> = [
  [-196, 24.0],
  [-224, 22.5],
  [-256, 18.8],
  [-296, 15.8],
  [-336, 15.4],
  [-364, 12.8],
];

const LEG_RZB: Array<[number, number]> = [
  [-196, 24.5],
  [-224, 21.5],
  [-256, 18.2],
  [-296, 16.8],
  [-336, 17.6],
  [-364, 13.2],
];

// Measured A-Pose Arm Trajectory (positive X side, mirrored for -X):
// Starts nested cleanly inside deltoid shoulder (+32,-63,-3) -> rounded deltoid (+44,-68,-3) -> upper arm -> elbow -> forearm -> wrist
const ARM_POINTS_L: Array<{
  name: string;
  pos: [number, number, number];
  skinR: number;
  sleeveRx: number;
  sleeveRz: number;
}> = [
  { name: 'shIn', pos: [30, -64, -3], skinR: 12.2, sleeveRx: 15.2, sleeveRz: 16.4 },
  { name: 'shCap', pos: [43, -68, -3.5], skinR: 12.4, sleeveRx: 17.6, sleeveRz: 17.8 },
  { name: 'uaTop', pos: [53, -78, -4.5], skinR: 11.8, sleeveRx: 16.8, sleeveRz: 16.8 },
  { name: 'uaMid', pos: [62, -91, -5.5], skinR: 11.0, sleeveRx: 16.2, sleeveRz: 16.4 },
  { name: 'uaLow', pos: [69, -101, -6.0], skinR: 10.4, sleeveRx: 17.2, sleeveRz: 17.0 }, // accordion fold
  { name: 'elbow', pos: [76, -112, -6.0], skinR: 9.8, sleeveRx: 15.6, sleeveRz: 15.6 },
  { name: 'faPush', pos: [82, -123, -4.8], skinR: 9.4, sleeveRx: 16.4, sleeveRz: 16.2 }, // pushed-up bunching fold
  { name: 'cuffTop', pos: [86, -131, -3.6], skinR: 9.0, sleeveRx: 12.6, sleeveRz: 12.6 }, // ribbed cuff
  { name: 'cuffEnd', pos: [88.5, -137, -2.8], skinR: 8.5, sleeveRx: 11.4, sleeveRz: 11.4 }, // cuff end
  { name: 'faBare', pos: [93.5, -148, -1.2], skinR: 7.5, sleeveRx: 0, sleeveRz: 0 }, // bare forearm
  { name: 'wrist', pos: [97.5, -157, 0.0], skinR: 6.6, sleeveRx: 0, sleeveRz: 0 }, // glove strap
];

// Measured Bare A-Pose Arm Trajectory from `short_hair_turnaround_1796506621851.jpg` (1:1 overlap with 2D turnaround arms & hands):
const BARE_ARM_POINTS_L: Array<{
  name: string;
  pos: [number, number, number];
  skinR: number;
  sleeveRx: number;
  sleeveRz: number;
}> = [
  { name: 'shIn', pos: [26, -63, -2.5], skinR: 11.4, sleeveRx: 14.5, sleeveRz: 15.5 },
  { name: 'shCap', pos: [35, -68, -3.0], skinR: 11.6, sleeveRx: 16.5, sleeveRz: 16.8 },
  { name: 'uaTop', pos: [42, -80, -3.8], skinR: 10.8, sleeveRx: 15.8, sleeveRz: 15.8 },
  { name: 'uaMid', pos: [49, -93, -4.4], skinR: 10.0, sleeveRx: 15.2, sleeveRz: 15.4 },
  { name: 'uaLow', pos: [55, -105, -4.8], skinR: 9.4, sleeveRx: 16.2, sleeveRz: 16.0 },
  { name: 'elbow', pos: [61, -117, -4.8], skinR: 8.9, sleeveRx: 14.6, sleeveRz: 14.6 },
  { name: 'faPush', pos: [66, -128, -3.8], skinR: 8.5, sleeveRx: 15.4, sleeveRz: 15.2 },
  { name: 'cuffTop', pos: [70, -137, -2.8], skinR: 8.0, sleeveRx: 11.8, sleeveRz: 11.8 },
  { name: 'cuffEnd', pos: [73, -144, -2.0], skinR: 7.5, sleeveRx: 10.8, sleeveRz: 10.8 },
  { name: 'faBare', pos: [77, -154, -1.0], skinR: 6.7, sleeveRx: 0, sleeveRz: 0 },
  { name: 'wrist', pos: [81, -163, 0.0], skinR: 5.9, sleeveRx: 0, sleeveRz: 0 },
];

function computeArmFrames(side: 1 | -1, isBareArm = false) {
  const srcPts = isBareArm ? BARE_ARM_POINTS_L : ARM_POINTS_L;
  const pts = srcPts.map((p) => ({
    ...p,
    pos: [p.pos[0] * side, p.pos[1], p.pos[2]] as [number, number, number],
  }));
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)].pos;
    const next = pts[Math.min(pts.length - 1, i + 1)].pos;
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    let tz = next[2] - prev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;

    let ux = ty;
    let uy = -tx;
    let uz = 0;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    if (ux * side < 0) {
      ux = -ux;
      uy = -uy;
    }

    let fx = ty * uz - tz * uy;
    let fy = tz * ux - tx * uz;
    let fz = tx * uy - ty * ux;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    if (fz < 0) {
      fx = -fx;
      fy = -fy;
      fz = -fz;
    }
    return { ...p, t: [tx, ty, tz], u: [ux, uy, uz], f: [fx, fy, fz] };
  });
}

function evalCatmullRom(
  pts: Array<[number, number, number]>,
  tNorm: number
): [number, number, number] {
  const n = pts.length;
  const u = clamp(tNorm, 0, 1) * (n - 1);
  const i1 = Math.min(n - 2, Math.floor(u));
  const f = u - i1;
  const p0 = pts[Math.max(0, i1 - 1)];
  const p1 = pts[i1];
  const p2 = pts[Math.min(n - 1, i1 + 1)];
  const p3 = pts[Math.min(n - 1, i1 + 2)];
  const f2 = f * f;
  const f3 = f2 * f;
  const res: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    res[k] =
      0.5 *
      (2 * p1[k] +
        (-p0[k] + p2[k]) * f +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * f3);
  }
  return res;
}

/**
 * Builds the complete silhouette-measured Urban Explorer character directly from the 4 orthographic PNGs.
 */
export function buildUrbanExplorerCharacter(
  state: CasualOutfitLayerState,
  hairEnabled: boolean,
  hairColorRgb?: {
    root: [number, number, number];
    mid: [number, number, number];
    tip: [number, number, number];
  },
  mirrorHalfHighlight = false
): UrbanExplorerCharacterResult {
  const pal = CASUAL_OUTFIT_PALETTES[state.color] || CASUAL_OUTFIT_PALETTES.urbano;
  const isClay = state.color === 'argila';

  // Skin palette: natural warm semi-realistic game-character skin OR faithful clay sculpt in 'argila' mode
  const skinBase: [number, number, number] = isClay ? [174, 176, 180] : [238, 200, 178];
  const skinShadow: [number, number, number] = isClay ? [136, 138, 144] : [206, 158, 138];
  const lipUpperRgb: [number, number, number] = isClay ? [146, 148, 154] : [192, 114, 112];
  const lipLowerRgb: [number, number, number] = isClay ? [164, 166, 170] : [214, 134, 130];
  const lashRgb: [number, number, number] = isClay ? [66, 68, 74] : [36, 26, 28];
  const browRgb: [number, number, number] = isClay ? [96, 98, 104] : [58, 44, 40];

  const hairRoot = hairColorRgb?.root ?? (isClay ? [44, 44, 48] : [24, 20, 22]);
  const hairMid = hairColorRgb?.mid ?? (isClay ? [72, 72, 78] : [50, 44, 46]);
  const hairTip = hairColorRgb?.tip ?? (isClay ? [96, 96, 104] : [80, 72, 76]);

  const headSkin = new DiamondMesh();
  const headFeat = new DiamondMesh();
  const hairMesh = new DiamondMesh();
  const bodySkin = new DiamondMesh();
  const fabric = new DiamondMesh();
  const leather = new DiamondMesh();
  const metal = new DiamondMesh();

  const maybeMirrorCol = (
    x: number,
    rgb: [number, number, number]
  ): [number, number, number] => {
    if (!mirrorHalfHighlight || x >= -0.2) return rgb;
    return [
      Math.round(rgb[0] * 0.5 + 82 * 0.5),
      Math.round(rgb[1] * 0.5 + 174 * 0.5),
      Math.round(rgb[2] * 0.5 + 245 * 0.5),
    ];
  };

  // =========================================================================
  // 1. SEMI-REALISTIC SCULPTED HEAD & FACE (Natural 1:7.1 Proportions!)
  //    Calibrated to `close_rosto_sem_capuz_rgba_10981302.png` & `de_lado_sem_capuz`!
  //    Head lowered smoothly onto neck (`HEAD_Y = -12`), non-uniform front-dense
  //    64x46 mesh for silky-smooth cheeks, nose, Cupid's-bow lips & 3D eyelids!
  // =========================================================================
  const HEAD_Y = -12.0; // chin sits at -32, visible neck -32..-49 (~17u natural female neck!)
  const eyeCenterL: [number, number, number] = [9.8, 7.4 + HEAD_Y, 15.2];
  const eyeRadiusXYZ: [number, number, number] = [4.75, 4.35, 4.45];

  // Shared cranium envelope in LOCAL head coordinates (yl = y - HEAD_Y: crown +43 .. chin -20 .. neck base -40)
  const evalHeadBaseEnvelopeLocal = (
    yl: number
  ): { rx: number; rzF: number; rzB: number; cz: number } => {
    if (yl > 20.5) {
      const domeT = clamp((yl - 20.5) / 22.5, 0, 1);
      const s = Math.sqrt(Math.max(0.012, 1 - domeT * domeT * 0.968));
      return { rx: 22.2 * s, rzF: 23.8 * s, rzB: 26.2 * s, cz: -2.4 };
    }
    if (yl >= -20.0) {
      const ft = (20.5 - yl) / 40.5; // 0 at forehead, 1 at chin apex
      // Youthful soft heart-oval face matching `close_rosto_sem_capuz` (full cheeks tapering to a delicate chin!)
      const rx =
        22.4 * (1 - 0.62 * Math.pow(ft, 2.05)) +
        1.75 * Math.sin(ft * Math.PI * 0.82);
      const rzF = 24.0 * (1 - 0.22 * Math.pow(ft, 1.7));
      const rzB = 25.8 * (1 - 0.62 * Math.pow(ft, 1.35));
      const cz = lerp(-2.4, -0.4, ft);
      return { rx, rzF, rzB, cz };
    }
    if (yl >= -25.0) {
      // Smooth submental curve under chin into throat
      const st = (-20.0 - yl) / 5.0;
      return {
        rx: lerp(9.4, 11.2, st),
        rzF: lerp(16.2, 11.4, smoothstep(0, 1, st)),
        rzB: lerp(11.6, 12.2, st),
        cz: lerp(-1.2, -3.8, st),
      };
    }
    // Natural neck widening gently into trapezius & collarbones (yl = -25..-42 -> world y = -37..-54)
    const nt = clamp((-25.0 - yl) / 17.0, 0, 1);
    return {
      rx: lerp(11.2, 17.4, nt * nt),
      rzF: lerp(11.4, 14.2, nt),
      rzB: lerp(12.2, 14.8, nt),
      cz: lerp(-3.8, -4.6, nt),
    };
  };

  {
    const hCols = 64; // non-uniformly concentrated on front face -> silky smooth eyelids, nose & lips!
    const hRows = 46;
    const headRings: number[][] = [];
    const eyeLocalY = eyeCenterL[1] - HEAD_Y;

    // Non-uniform column angle warping: 2.1x denser around front face (ang = PI/2)!
    const warpFaceAngle = (u: number): number => {
      const a = u * Math.PI * 2;
      // Pull angles smoothly toward front (+PI/2) without losing back smoothness
      return a - 0.34 * Math.sin(a - Math.PI * 0.5);
    };

    for (let r = 0; r <= hRows; r++) {
      const v = r / hRows;
      let yl: number;
      if (v <= 0.14) {
        yl = lerp(42.8, 22.0, v / 0.14); // crown -> forehead
      } else if (v <= 0.78) {
        yl = lerp(22.0, -19.5, (v - 0.14) / 0.64); // ultra-dense loops across brows, eyelids, nose, lips & chin!
      } else if (v <= 0.87) {
        yl = lerp(-19.5, -25.0, (v - 0.78) / 0.09); // smooth under-chin -> throat
      } else {
        yl = lerp(-25.0, -40.5, (v - 0.87) / 0.13); // neck descending flush into collarbone/torso (-52.5)
      }

      const y = yl + HEAD_Y;
      const env = evalHeadBaseEnvelopeLocal(yl);
      const ring: number[] = [];

      for (let c = 0; c < hCols; c++) {
        const ang = warpFaceAngle(c / hCols);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        let x = ca * env.rx;
        let z = env.cz + sa * (sa >= 0 ? env.rzF : env.rzB);
        let shade = 1.0;
        let rgb: [number, number, number] = skinBase;

        // Subtle temple plane & smooth feminine jaw taper (NO gaunt hollow cheeks!)
        if (yl > -16 && yl < 18 && Math.abs(ca) > 0.65) {
          const templeT = smoothstep(2, 16, yl);
          x *= 1 - 0.03 * templeT;
        }
        if (yl < -7 && yl > -21 && sa > 0) {
          const jt = clamp((-7 - yl) / 14.0, 0, 1);
          x *= 1 - 0.08 * jt * jt * (1 - sa * 0.45);
        }

        // High-precision semi-realistic facial sculpting on front face
        if (sa > 0.2 && yl > -21.5 && yl < 24.5) {
          const ax = Math.abs(x);

          // 1. Subtle brow ridge
          const browG =
            Math.exp(-Math.pow((yl - 13.6) / 2.6, 2)) *
            Math.exp(-Math.pow((ax - 9.2) / 8.2, 2));
          z += browG * 1.15;

          // 2. Clean almond orbital aperture + smooth 3D sculpted upper/lower eyelid cushions!
          //    Eyeball center at (9.8, 7.4+HEAD_Y, 15.2), front apex at z = 19.65.
          //    Aperture smoothly recesses behind eyeball; eyelid rim rises cleanly to z = 20.15!
          const tiltY = yl - (eyeLocalY + (ax - eyeCenterL[0]) * 0.075);
          const eyeDx = (ax - eyeCenterL[0]) / 5.15;
          const eyeDy = tiltY / 2.45;
          const eyeR = Math.hypot(eyeDx, eyeDy);

          if (eyeR < 1.85) {
            if (eyeR < 0.94) {
              const sockDepth = smoothstep(0.97, 0.52, eyeR);
              z = lerp(z, eyeCenterL[2] - 1.2, sockDepth);
              shade *= 1 - sockDepth * 0.28;
            } else {
              const rimBell = Math.exp(-Math.pow((eyeR - 1.12) / 0.30, 2));
              const isUpper = eyeDy > 0;
              const lidTargetZ =
                eyeCenterL[2] + eyeRadiusXYZ[2] + (isUpper ? 0.85 : 0.28);
              z = Math.max(z, lerp(z, lidTargetZ, rimBell * 0.9)) + rimBell * (isUpper ? 0.65 : 0.25);
              // Gentle supratarsal upper eyelid fold crease
              const crease = isUpper ? Math.exp(-Math.pow((eyeR - 1.44) / 0.18, 2)) : 0;
              z -= crease * 0.55;
              shade *= 1 - crease * 0.09;
            }
          }

          // 3. Soft youthful apples of the cheeks (full & smooth like `close_rosto_sem_capuz`)
          const cheekG =
            Math.exp(-Math.pow((ax - 12.6) / 6.2, 2)) *
            Math.exp(-Math.pow((yl + 1.2) / 6.4, 2));
          z += cheekG * 2.05;
          x += Math.sign(x) * cheekG * 0.9;

          // 4. Delicate straight nose bridge, rounded tip, subtle alae & philtrum
          const bridgeG =
            Math.exp(-Math.pow(ax / 2.0, 2)) *
            smoothstep(-2.4, 1.0, yl) *
            (1 - smoothstep(8.2, 13.0, yl));
          const noseTipG =
            Math.exp(-Math.pow(ax / 2.35, 2)) *
            Math.exp(-Math.pow((yl + 1.5) / 1.9, 2));
          const nostrilWing =
            Math.exp(-Math.pow((ax - 3.0) / 1.35, 2)) *
            Math.exp(-Math.pow((yl + 2.2) / 1.25, 2));
          const underNose =
            Math.exp(-Math.pow(ax / 2.6, 2)) *
            Math.exp(-Math.pow((yl + 3.9) / 0.95, 2));
          const philtrum =
            Math.exp(-Math.pow(ax / 1.2, 2)) *
            Math.exp(-Math.pow((yl + 5.6) / 1.6, 2));
          z +=
            bridgeG * 2.95 +
            noseTipG * 3.55 +
            nostrilWing * 1.35 -
            underNose * 0.95 -
            philtrum * 0.45;
          shade *= 1 - underNose * 0.14;

          // 5. Crisp Cupid's-bow upper lip, delicate mouth parting line & soft full lower lip
          const mouthW = Math.exp(-Math.pow(ax / 5.7, 2.3));
          const cupidDip = 0.48 * Math.cos(clamp(ax / 2.3, 0, 1) * Math.PI);
          const upLipY = -7.6 + cupidDip * 0.42;
          const upLip = mouthW * Math.exp(-Math.pow((yl - upLipY) / 1.05, 2));
          const lipSeam = mouthW * Math.exp(-Math.pow((yl + 8.85) / 0.46, 2));
          const loLip =
            Math.exp(-Math.pow(ax / 4.9, 2.2)) *
            Math.exp(-Math.pow((yl + 10.2) / 1.28, 2));
          const mouthCorner =
            Math.exp(-Math.pow((ax - 5.6) / 1.2, 2)) *
            Math.exp(-Math.pow((yl + 8.8) / 0.85, 2));
          z += upLip * 1.95 + loLip * 2.2 - lipSeam * 1.25 - mouthCorner * 0.55;

          if (upLip > 0.16 || loLip > 0.16) {
            const upW = clamp(upLip * 1.3, 0, 1);
            const loW = clamp(loLip * 1.3, 0, 1);
            const lRgb = upW >= loW ? lipUpperRgb : lipLowerRgb;
            const mAmt = Math.max(upW, loW) * 0.72;
            rgb = [
              Math.round(lerp(skinBase[0], lRgb[0], mAmt)),
              Math.round(lerp(skinBase[1], lRgb[1], mAmt)),
              Math.round(lerp(skinBase[2], lRgb[2], mAmt)),
            ];
            shade *= 1 - lipSeam * 0.42;
          }

          // 6. Soft labiomental curve + gently rounded youthful chin
          const chinDimple =
            Math.exp(-Math.pow(ax / 4.8, 2)) *
            Math.exp(-Math.pow((yl + 13.0) / 1.5, 2));
          const chinApex =
            Math.exp(-Math.pow(ax / 5.5, 2)) *
            Math.exp(-Math.pow((yl + 16.6) / 3.2, 2));
          z += chinApex * 2.15 - chinDimple * 0.85;

          // Subtle natural warm blush on cheeks
          if (!isClay && cheekG > 0.25) {
            rgb = [
              Math.min(255, Math.round(rgb[0] + cheekG * 8)),
              Math.max(0, Math.round(rgb[1] - cheekG * 6)),
              Math.max(0, Math.round(rgb[2] - cheekG * 4)),
            ];
          }
        }

        // Soft gentle shadow under chin
        if (yl < -19.5 && yl > -28.0 && sa > -0.1) {
          const jawAO = Math.exp(-Math.pow((yl + 23.0) / 3.4, 2));
          shade *= 1 - jawAO * 0.12;
        }
        // Subtle neck collar tendons
        if (yl <= -26 && yl >= -39 && sa > 0.2) {
          const ax = Math.abs(x);
          const scm = Math.exp(-Math.pow((ax - 5.2) / 2.8, 2)) * clamp(sa, 0, 1);
          z += scm * 0.7;
          shade *= 0.96 + scm * 0.04;
        }

        const cRgb = maybeMirrorCol(x, shade < 0.88 ? skinShadow : rgb);
        ring.push(headSkin.addV(x, y, z, cRgb, shade));
      }
      headRings.push(ring);
    }

    for (let r = 0; r < hRows; r++) {
      headSkin.bridge(headRings[r], headRings[r + 1], true, r);
    }
    const crownCap = headSkin.addV(0, 43.0 + HEAD_Y, -2.4, skinBase, 0.98);
    for (let c = 0; c < hCols; c++) {
      headSkin.idx.push(crownCap, headRings[0][c], headRings[0][(c + 1) % hCols]);
    }

    // Soft Organic Ears tucked naturally at sides (matching `de_lado_sem_capuz`)
    for (const side of [1, -1] as const) {
      const earBaseX = side * 20.6;
      const earY = 2.6 + HEAD_Y;
      const earZ = -4.2;
      const eCols = 12;
      const eLoops: number[][] = [];
      const eSpec: Array<[number, number, number, number]> = [
        [0, 0.95, 0.95, 0.84],
        [2.2, 1.0, 0.92, 0.96],
        [3.1, 0.72, 0.74, 1.0],
      ];
      for (let li = 0; li < eSpec.length; li++) {
        const [dx, sy, sz, sh] = eSpec[li];
        const ring: number[] = [];
        for (let c = 0; c < eCols; c++) {
          const a = (c / eCols) * Math.PI * 2;
          const x = earBaseX + side * (dx - Math.cos(a) * 0.9);
          const y = earY + Math.sin(a) * 6.2 * sy;
          const z = earZ + Math.cos(a) * 3.8 * sz - dx * 0.35;
          ring.push(headSkin.addV(x, y, z, maybeMirrorCol(x, skinBase), sh));
        }
        eLoops.push(ring);
      }
      headSkin.bridge(eLoops[0], eLoops[1], true, 0);
      headSkin.bridge(eLoops[1], eLoops[2], true, 1);
      const earTip = headSkin.addV(
        earBaseX + side * 2.8,
        earY,
        earZ - 1.5,
        maybeMirrorCol(earBaseX, skinShadow),
        0.86
      );
      for (let c = 0; c < eCols; c++) {
        headSkin.idx.push(earTip, eLoops[2][c], eLoops[2][(c + 1) % eCols]);
      }
    }
  }

  // 1b. Semi-Realistic Almond Lash Rims & Natural Straight-Tapered Eyebrows (`close_rosto_sem_capuz`)
  for (const side of [1, -1] as const) {
    const segs = 12;
    const up0: number[] = [];
    const up1: number[] = [];
    const lo0: number[] = [];
    const lo1: number[] = [];
    const br0: number[] = [];
    const br1: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs; // 0 = inner corner -> 1 = outer corner
      const arch = Math.sin(t * Math.PI);
      const u = t * 2 - 1; // -1..+1

      // Crisp almond upper lash line with delicate outer wing!
      const lx = side * (eyeCenterL[0] + u * 5.25);
      const ly = eyeCenterL[1] + 0.25 + arch * 2.25 + u * 0.42;
      const lz = eyeCenterL[2] + eyeRadiusXYZ[2] + 0.92 - u * u * 1.45;
      const thick = 0.42 + arch * 0.52 + (t > 0.72 ? (t - 0.72) * 0.75 : 0);
      up0.push(headFeat.addV(lx, ly - thick * 0.32, lz, lashRgb, 0.95));
      up1.push(headFeat.addV(lx, ly + thick * 0.72, lz + 0.16, lashRgb, 0.85));

      // Delicate lower lash waterline shadow
      const lly = eyeCenterL[1] - 0.2 - arch * 1.85 + u * 0.25;
      const llz = eyeCenterL[2] + eyeRadiusXYZ[2] + 0.52 - u * u * 1.45;
      lo0.push(headFeat.addV(lx, lly - 0.22, llz, browRgb, 0.72));
      lo1.push(headFeat.addV(lx, lly + 0.16, llz + 0.08, browRgb, 0.72));

      // Natural soft straight-angled brow matching `close_rosto_sem_capuz` (NOT high surprised arches!)
      const bx = side * lerp(eyeCenterL[0] - 5.4, eyeCenterL[0] + 6.4, t);
      const bGentleArch =
        t < 0.68 ? lerp(0.0, 1.35, t / 0.68) : lerp(1.35, 0.2, (t - 0.68) / 0.32);
      const by = eyeCenterL[1] + 4.85 + bGentleArch;
      const envB = evalHeadBaseEnvelopeLocal(by - HEAD_Y);
      const bCos = clamp(Math.abs(bx) / Math.max(10, envB.rx), 0, 0.95);
      const bz = envB.cz + Math.sqrt(Math.max(0.05, 1 - bCos * bCos)) * envB.rzF + 1.35;
      const bThick = lerp(1.35, 0.42, Math.pow(t, 1.25));
      br0.push(headFeat.addV(bx, by - bThick * 0.5, bz, browRgb, 0.94));
      br1.push(headFeat.addV(bx, by + bThick * 0.5, bz + 0.15, browRgb, 1.02));
    }
    headFeat.bridge(up0, up1, false, 0);
    headFeat.bridge(lo0, lo1, false, 1);
    headFeat.bridge(br0, br1, false, 2);
  }

  // =========================================================================
  // 2. SMOOTH SCULPTED LAYERED CHIN-LENGTH BOB HAIR (100% Rounded Crown Dome!)
  //    Supports both Tucked-Behind-Ear Short Bob (`short_hair_turnaround`)
  //    and Cheek-Framing Urban Bob with ZERO boxy crown corners!
  // =========================================================================
  const isTuckedBob = state.tuckedHairBob !== false;
  if (hairEnabled) {
    // 2a. Continuous Smooth Rounded Bob Canopy (48 cols x 24 rows, organically grooved!)
    const bCols = 48;
    const bRows = 24;
    const bobRings: number[][] = [];

    for (let r = 0; r <= bRows; r++) {
      const t = r / bRows; // 0 = crown apex -> 1 = feathered chin/nape bob hem
      const ring: number[] = [];
      for (let c = 0; c < bCols; c++) {
        const ang = (c / bCols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        // Front forehead/face window (sa > 0.34): hem stops cleanly at forehead hairline (+18.8)
        // When isTuckedBob is active: ear window (sa in [-0.14, 0.34]) routes neatly OVER the ear root (+13.8)
        // so 100% of both ears (yl in [-4.5, +9.5], z in [-8.0, -0.4]) are completely exposed!
        const frontFaceMask = smoothstep(0.30, 0.68, sa);
        const earTuckMask = isTuckedBob
          ? smoothstep(-0.16, -0.02, sa) * (1 - smoothstep(0.32, 0.56, sa))
          : 0;
        const featherScallop =
          (1 - frontFaceMask) *
          (1 - earTuckMask) *
          (1.4 * Math.sin(ang * 13 + 0.4) + 0.85 * Math.cos(ang * 23));
        const backDip = clamp(-sa, 0, 1) * (isTuckedBob ? 1.8 : 4.2);
        const baseBobHemY = (isTuckedBob ? -21.2 : -24.5) - backDip + featherScallop;
        const tuckedHemY = lerp(baseBobHemY, 13.6, earTuckMask);
        const hemLocalY = lerp(tuckedHemY, 18.8, frontFaceMask);

        // Smooth rounded vertical distribution (denser curvature around crown top so dome is silky round!)
        const crownCurve = 1 - Math.cos(t * Math.PI * 0.5);
        const yl = lerp(45.5, hemLocalY, lerp(t, crownCurve, 0.48));
        const y = yl + HEAD_Y;

        // Smooth continuous egg-shaped hair volume envelope (ZERO flat plateau at crown!)
        let radX: number;
        let radZF: number;
        let radZB: number;
        let cz: number;
        if (yl >= 18.0) {
          const dt = clamp((yl - 18.0) / 27.65, 0, 1);
          const dome = Math.sqrt(Math.max(0.0025, 1 - dt * dt * 0.996));
          radX = 27.4 * dome;
          radZF = 26.4 * dome;
          radZB = 30.8 * dome;
          cz = -2.8;
        } else {
          // Graceful bob volume: gently full behind ears (yl = +18..0), curving softly INWARD at chin/nape (-22)
          const bt = clamp((18.0 - yl) / 42.0, 0, 1);
          const swell = Math.sin(bt * Math.PI * 0.85) * (isTuckedBob ? 2.1 : 1.35);
          const tuckIn = Math.pow(bt, 1.95) * (isTuckedBob ? 6.4 : 5.8);
          radX = 27.4 + swell - tuckIn;
          radZF = 26.4 - bt * 3.8;
          radZB = 30.8 + swell * 0.85 - tuckIn * 1.15;
          cz = lerp(-2.8, -3.8, bt);
        }

        // Subtle off-center part dip at crown (`x ≈ -5.2` on left side for tucked bob)
        const partTargetX = isTuckedBob ? -5.2 : 3.2;
        const partDip =
          yl > 28
            ? Math.exp(-Math.pow((ca * radX - partTargetX) / 3.4, 2)) *
              smoothstep(28, 43, yl) *
              1.15
            : 0;

        // Sculpted hair strand flow grooves carved directly into canopy
        const grooveFade = smoothstep(0.08, 0.28, t) * (1 - 0.35 * frontFaceMask);
        const strandGroove =
          grooveFade *
          (0.58 * Math.sin(ang * 24 + t * 0.8) + 0.32 * Math.cos(ang * 42 - t * 1.2));

        const tipPinch = r >= bRows - 1 ? 0.955 : 1.0;

        const envCheck = evalHeadBaseEnvelopeLocal(clamp(yl, -18, 41.8));
        const minClearTop = lerp(0.5, 2.3, smoothstep(0.0, 0.14, t));
        const finalRx = Math.max(
          envCheck.rx * (t < 0.06 ? 0.2 : 1.0) + minClearTop,
          (radX + strandGroove) * tipPinch
        );
        const finalRz = Math.max(
          (sa >= 0 ? envCheck.rzF : envCheck.rzB) * (t < 0.06 ? 0.2 : 1.0) + minClearTop,
          ((sa >= 0 ? radZF : radZB) + strandGroove) * tipPinch
        );

        const x = ca * finalRx;
        let z = cz + sa * finalRz;

        // Ensure hair behind ear tuck never clips forward into ear pinna (yl in [-5, +11])
        if (isTuckedBob && yl < 11.5 && yl > -5.5 && Math.abs(ca) > 0.72 && z > -5.6) {
          z = Math.min(z, -5.6);
        }

        const rgb: [number, number, number] =
          t < 0.32 ? hairRoot : t < 0.72 ? hairMid : hairTip;
        const sheenBand = 0.18 * Math.exp(-Math.pow((t - 0.26) / 0.12, 2));
        const shade =
          (0.86 + 0.14 * (1 - t * 0.42) + sheenBand + strandGroove * 0.1) *
          (1 - partDip * 0.08);
        ring.push(hairMesh.addV(x, y - partDip * 0.5, z, rgb, shade));
      }
      bobRings.push(ring);
    }
    for (let r = 0; r < bRows; r++) {
      hairMesh.bridge(bobRings[r], bobRings[r + 1], true, r);
    }
    const hairTopV = hairMesh.addV(isTuckedBob ? -0.8 : 0.8, 45.8 + HEAD_Y, -2.6, hairRoot, 0.92);
    for (let c = 0; c < bCols; c++) {
      hairMesh.idx.push(hairTopV, bobRings[0][c], bobRings[0][(c + 1) % bCols]);
    }

    // 2b. Sculpted Diagonal Swept Bangs + Tucked-Behind-Ear Jawline Feathered Locks
    const addConformalStrand = (
      rootAng: number,
      tipAngShift: number,
      startLocalY: number,
      tipLocalY: number,
      width: number,
      lift: number,
      flareTipX: number,
      seed: number,
      zBias = 0
    ) => {
      const segs = 11;
      const strandRings: number[][] = [];

      for (let r = 0; r <= segs; r++) {
        const t = r / segs;
        const ang = rootAng + tipAngShift * Math.pow(t, 1.15);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        const yl = lerp(startLocalY, tipLocalY, Math.pow(t, 1.05));
        const y = yl + HEAD_Y;
        const env = evalHeadBaseEnvelopeLocal(clamp(yl, -18, 41.8));

        const liftCurve = Math.sin(Math.pow(t, 0.9) * Math.PI) * lift;
        const clear = lerp(-0.6, 2.35, smoothstep(0.0, 0.34, t)) + liftCurve;
        const baseRx = Math.max(
          env.rx,
          yl < 4 ? lerp(22.2, 19.6, smoothstep(4, -24, yl)) : env.rx
        );
        const baseRz = sa >= 0 ? Math.max(env.rzF, 22.8) : Math.max(env.rzB, 25.0);

        const sx = ca * (baseRx + clear) + Math.pow(t, 2.2) * flareTipX;
        const sz = env.cz + sa * (baseRz + clear) + zBias * smoothstep(0.2, 1.0, t);

        const wNow =
          width *
          (0.32 + 0.68 * Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.85)) *
          (1 - Math.pow(t, 2.8) * 0.94);
        const ridge = (1.1 + lift * 0.15) * smoothstep(0.0, 0.25, t) * (1 - t * 0.72);
        const tx = -sa;
        const tz = ca;
        const ox = ca;
        const oz = sa;

        const rgb: [number, number, number] =
          t < 0.35 ? hairRoot : t < 0.74 ? hairMid : hairTip;
        const sheen =
          0.98 +
          0.18 * Math.exp(-Math.pow((t - 0.32) / 0.14, 2)) +
          0.03 * Math.sin(seed * 6.7);

        const vL = hairMesh.addV(sx - tx * wNow, y, sz - tz * wNow, rgb, sheen * 0.82);
        const vM = hairMesh.addV(sx + ox * ridge, y + 0.14, sz + oz * ridge, rgb, sheen * 1.06);
        const vR = hairMesh.addV(sx + tx * wNow, y, sz + tz * wNow, rgb, sheen * 0.82);
        strandRings.push([vL, vM, vR]);
      }
      for (let r = 0; r < segs; r++) {
        hairMesh.bridge(strandRings[r], strandRings[r + 1], false, r);
      }
    };

    if (isTuckedBob) {
      // Diagonal Swept Forehead Bangs matching `short_hair_turnaround`:
      // Part on left side (ang ~ PI*0.5 + 0.25), sweeping gently across upper forehead ABOVE eyebrows (yl = 13.8..16.5)
      // and tucking cleanly into the temples behind the ears!
      const tuckedBangSpecs: Array<[number, number, number, number, number]> = [
        [Math.PI * 0.5 + 0.22, -0.42, 35.0, 15.2, 4.4],
        [Math.PI * 0.5 + 0.10, -0.44, 35.2, 14.8, 4.5],
        [Math.PI * 0.5 - 0.04, -0.42, 35.0, 14.4, 4.5],
        [Math.PI * 0.5 - 0.20, -0.36, 34.4, 13.8, 4.4],
        [Math.PI * 0.5 - 0.38, -0.28, 33.4, 12.6, 4.2], // sweeps to right temple above right ear
        [Math.PI * 0.5 + 0.36, 0.24, 34.0, 13.6, 4.1], // left side part sweeping to left temple above left ear
        [Math.PI * 0.5 + 0.52, 0.22, 32.8, 12.4, 4.0],
      ];
      tuckedBangSpecs.forEach(([ang, shift, sy, ty, w], idx) => {
        addConformalStrand(ang, shift, sy, ty, w, 0.95, 0, idx + 1);
      });

      // Tucked-Behind-Ear Lower-Jaw Feathered Bob Locks (emerge BEHIND the ear, curve forward BELOW earlobe at yl = -6..-22!)
      // Gives the exact 2-pronged inward-flicked chin bob silhouette from `short_hair_turnaround` while leaving ears 100% exposed!
      addConformalStrand(Math.PI * 0.5 + 1.42, -0.22, 16.0, -21.2, 4.8, 1.4, -3.4, 21, 5.5);
      addConformalStrand(Math.PI * 0.5 - 1.42, 0.22, 16.0, -21.2, 4.8, 1.4, 3.4, 22, 5.5);
      addConformalStrand(Math.PI * 0.5 + 1.58, -0.18, 14.0, -21.8, 4.6, 1.3, -2.6, 23, 3.8);
      addConformalStrand(Math.PI * 0.5 - 1.58, 0.18, 14.0, -21.8, 4.6, 1.3, 2.6, 24, 3.8);
    } else {
      const bangSpecs: Array<[number, number, number, number, number]> = [
        [Math.PI * 0.5 + 0.06, -0.32, 34.5, 11.4, 4.0],
        [Math.PI * 0.5 + 0.18, -0.28, 35.0, 12.2, 4.2],
        [Math.PI * 0.5 + 0.30, -0.22, 35.0, 13.4, 4.2],
        [Math.PI * 0.5 + 0.44, -0.14, 34.0, 12.6, 4.3],
        [Math.PI * 0.5 + 0.62, -0.04, 32.5, 8.8, 4.5],
        [Math.PI * 0.5 - 0.10, -0.10, 34.5, 15.0, 3.8],
        [Math.PI * 0.5 - 0.24, 0.10, 34.5, 13.6, 4.1],
        [Math.PI * 0.5 - 0.40, 0.14, 34.0, 11.8, 4.3],
        [Math.PI * 0.5 - 0.60, 0.12, 32.5, 8.6, 4.5],
      ];
      bangSpecs.forEach(([ang, shift, sy, ty, w], idx) => {
        addConformalStrand(ang, shift, sy, ty, w, 1.15, 0, idx + 1);
      });
      addConformalStrand(Math.PI * 0.5 + 0.80, -0.06, 31.5, -24.0, 4.4, 1.35, -1.6, 21);
      addConformalStrand(Math.PI * 0.5 - 0.80, 0.06, 31.5, -24.0, 4.4, 1.35, 1.6, 22);
      addConformalStrand(Math.PI * 0.5 + 1.04, -0.04, 30.5, -26.5, 4.6, 1.5, -1.0, 23);
      addConformalStrand(Math.PI * 0.5 - 1.04, 0.04, 30.5, -26.5, 4.6, 1.5, 1.0, 24);
      addConformalStrand(Math.PI * 0.5 + 1.20, 0.04, 26.5, -9.5, 3.6, 1.2, 4.2, 25);
      addConformalStrand(Math.PI * 0.5 - 1.20, -0.04, 26.5, -9.5, 3.6, 1.2, -4.2, 26);
    }
  }

  // =========================================================================
  // 3. ANATOMICAL TORSO SKIN (Neck Base, Collarbone, Chest Scoop & Back)
  // =========================================================================
  {
    const tCols = 32;
    const tYs = [-48, -54, -62, -74, -88, -104, -120, -136, -150];
    const tRings: number[][] = [];
    const fullTankCover = state.enabled && state.cropTopEnabled && !state.hoodieEnabled;
    for (let r = 0; r < tYs.length; r++) {
      const y = tYs[r];
      // When full fitted tank top is active without hoodie, recess lower torso skin slightly inside tank top
      const underTank = fullTankCover && y <= -74 ? 0.82 : y < -60 ? 0.85 : 0.92;
      const rx = sampleTable(TORSO_RX, y) * underTank;
      const zf = sampleTable(TORSO_ZF, y) * (fullTankCover && y <= -74 ? 0.84 : 0.88);
      const zb = sampleTable(TORSO_ZB, y) * (fullTankCover && y <= -74 ? 0.84 : 0.88);
      const ring: number[] = [];
      for (let c = 0; c < tCols; c++) {
        const ang = (c / tCols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const x = ca * rx;
        let z = sa >= 0 ? sa * zf : sa * -zb;
        let shade = 1.0;

        if (y > -64 && sa > 0.3) {
          const clav =
            Math.exp(-Math.pow((y + 54) / 3.5, 2)) *
            Math.exp(-Math.pow((Math.abs(x) - 14) / 9, 2));
          z += clav * 1.2;
        }
        if (!fullTankCover && y < -114 && y > -146 && sa > 0.65) {
          const navel =
            Math.exp(-Math.pow(x / 2.6, 2)) *
            Math.exp(-Math.pow((y + 131) / 2.8, 2));
          z -= navel * 2.4;
          shade *= 1 - navel * 0.24;
          const linea = Math.exp(-Math.pow(x / 3.2, 2));
          z -= linea * 0.5;
        }
        ring.push(bodySkin.addV(x, y, z, maybeMirrorCol(x, skinBase), shade));
      }
      tRings.push(ring);
    }
    for (let r = 0; r < tRings.length - 1; r++) {
      bodySkin.bridge(tRings[r], tRings[r + 1], true, r);
    }
  }

  // =========================================================================
  // 4. FITTED BLUE SCOOP-NECK TANK TOP WITH SHOULDER STRAPS (`short_hair_turnaround`)
  //    OR CROPPED RIBBED TANK TOP (when worn under open hoodie)
  // =========================================================================
  if (state.enabled && state.cropTopEnabled) {
    if (!state.hoodieEnabled) {
      // 4a. Full Waist-Length Fitted Scoop-Neck Tank Top Body (y = -72 .. -152)
      //     Matches Front, Side & Back views of `short_hair_turnaround` pixel-for-pixel!
      const cCols = 36;
      const cYs = [-72, -82, -94, -108, -122, -134, -144, -149, -152];
      const cRings: number[][] = [];
      for (let r = 0; r < cYs.length; r++) {
        const yBase = cYs[r];
        const isHemBand = r >= cYs.length - 2;
        const rx = sampleTable(TORSO_RX, yBase) * 0.89 + (isHemBand ? 1.5 : 1.2);
        const zf = sampleTable(TORSO_ZF, yBase) * 0.92 + 1.4;
        const zb = sampleTable(TORSO_ZB, yBase) * 0.92 - 1.3;
        const ring: number[] = [];
        for (let c = 0; c < cCols; c++) {
          const ang = (c / cCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          let y = yBase;
          if (r === 0 || r === 1) {
            const wTop = r === 0 ? 1.0 : 0.42;
            // Front scoop dips to -76.5 at center (ca=0, sa=+1), back scoop dips to -64.5 (ca=0, sa=-1),
            // armholes curve down to -79.5 at outer deltoids (|ca|=1), while rising to -61.5 at strap roots (|ca|~0.58)!
            const frontScoop = sa > 0 ? Math.pow(1 - Math.abs(ca), 1.6) * 5.0 : 0;
            const backScoop = sa < 0 ? Math.pow(1 - Math.abs(ca), 1.5) * -6.5 : 0;
            const armholeDip = Math.pow(Math.abs(ca), 2.4) * 7.5;
            const strapPeak =
              Math.exp(-Math.pow((Math.abs(ca) - 0.56) / 0.16, 2)) * -10.5;
            y = yBase - wTop * (frontScoop + backScoop + armholeDip + strapPeak);
          }
          const x = ca * rx;
          let z = sa >= 0 ? sa * zf : sa * -zb;
          // Subtle back shoulder-blade contour lines & vertical front fold
          const backCrease =
            sa < -0.4 && yBase > -115 && yBase < -75
              ? Math.exp(-Math.pow((Math.abs(x) - 11.5) / 2.2, 2)) * 0.45
              : 0;
          z += backCrease;
          const isTrim = r === 0 || isHemBand;
          const col = maybeMirrorCol(x, isTrim ? pal.hoodieDeep : pal.cropTop);
          const shade = isTrim
            ? 0.90
            : (0.97 + 0.04 * Math.cos(ang * 2)) * (1 - backCrease * 0.18);
          ring.push(fabric.addV(x, y, z, col, shade));
        }
        cRings.push(ring);
      }
      for (let r = 0; r < cRings.length - 1; r++) {
        fabric.bridge(cRings[r], cRings[r + 1], true, r);
      }

      // 4b. Left & Right Contoured Shoulder Straps arching from Front Chest (-62) over Trapezius (-50.5) to Back (-61)
      for (const side of [1, -1] as const) {
        const strapPts: Array<[number, number, number]> = [
          [side * 17.8, -64.5, 16.4], // front chest strap root (merges flush into tank top peak!)
          [side * 19.2, -56.5, 11.8], // front collarbone climb
          [side * 20.4, -50.8, 3.2], // upper shoulder front
          [side * 20.6, -50.2, -2.5], // shoulder trapezius apex
          [side * 20.2, -52.2, -9.2], // upper shoulder back
          [side * 19.0, -57.5, -14.8], // upper scapula descent
          [side * 18.0, -63.5, -17.6], // back strap root (merges flush into tank top back peak!)
        ];
        const sSteps = 14;
        const sHalfW = 4.1;
        const sThick = 1.05;
        const sRings: number[][] = [];
        for (let i = 0; i <= sSteps; i++) {
          const u = i / sSteps;
          const p = evalCatmullRom(strapPts, u);
          const pPrev = evalCatmullRom(strapPts, Math.max(0, u - 0.04));
          const pNext = evalCatmullRom(strapPts, Math.min(1, u + 0.04));
          let tx = pNext[0] - pPrev[0];
          let ty = pNext[1] - pPrev[1];
          let tz = pNext[2] - pPrev[2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl;
          ty /= tl;
          tz /= tl;

          // Outward surface normal points up over shoulder at apex and outward in Z at front/back
          let nx = side * 0.18;
          let ny = Math.sin(u * Math.PI) * 0.92;
          let nz = Math.cos(u * Math.PI) * 0.85;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl;
          ny /= nl;
          nz /= nl;

          const vInTop = fabric.addV(
            p[0] - side * sHalfW + nx * sThick,
            p[1] + ny * sThick,
            p[2] + nz * sThick,
            maybeMirrorCol(p[0], pal.hoodieDeep),
            0.92
          );
          const vMidTop = fabric.addV(
            p[0] + nx * (sThick + 0.25),
            p[1] + ny * (sThick + 0.25),
            p[2] + nz * (sThick + 0.25),
            maybeMirrorCol(p[0], pal.cropTop),
            1.02
          );
          const vOutTop = fabric.addV(
            p[0] + side * sHalfW + nx * sThick,
            p[1] + ny * sThick,
            p[2] + nz * sThick,
            maybeMirrorCol(p[0], pal.hoodieDeep),
            0.92
          );
          const vOutBot = fabric.addV(
            p[0] + side * sHalfW - nx * sThick * 0.5,
            p[1] - ny * sThick * 0.5,
            p[2] - nz * sThick * 0.5,
            maybeMirrorCol(p[0], pal.hoodieDeep),
            0.78
          );
          const vInBot = fabric.addV(
            p[0] - side * sHalfW - nx * sThick * 0.5,
            p[1] - ny * sThick * 0.5,
            p[2] - nz * sThick * 0.5,
            maybeMirrorCol(p[0], pal.hoodieDeep),
            0.78
          );
          sRings.push([vInTop, vMidTop, vOutTop, vOutBot, vInBot]);
        }
        for (let i = 0; i < sSteps; i++) {
          fabric.bridge(sRings[i], sRings[i + 1], true, i);
        }
      }
    } else {
      // Cropped inner tank top when hoodie jacket is enabled
      const cCols = 28;
      const cYs = [-56, -68, -80, -92, -104, -114];
      const cRings: number[][] = [];
      for (let r = 0; r < cYs.length; r++) {
        const yBase = cYs[r];
        const rx = sampleTable(TORSO_RX, yBase) * 0.87 + 1.4;
        const zf = sampleTable(TORSO_ZF, yBase) * 0.91 + 1.6;
        const zb = sampleTable(TORSO_ZB, yBase) * 0.91 - 1.4;
        const ring: number[] = [];
        for (let c = 0; c < cCols; c++) {
          const ang = (c / cCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          let y = yBase;
          if (r === 0) {
            y =
              sa > 0
                ? yBase - 16.5 * Math.pow(sa, 1.45)
                : yBase - 6.0 * Math.pow(-sa, 1.2);
          }
          const x = ca * rx;
          const z = sa >= 0 ? sa * zf : sa * -zb;
          const shade = r === cYs.length - 1 ? 0.84 : 0.96 + 0.04 * Math.cos(ang * 4);
          ring.push(fabric.addV(x, y, z, maybeMirrorCol(x, pal.cropTop), shade));
        }
        cRings.push(ring);
      }
      for (let r = 0; r < cRings.length - 1; r++) {
        fabric.bridge(cRings[r], cRings[r + 1], true, r);
      }
    }
  }

  // =========================================================================
  // 5. OPEN ZIP-UP HOODIE JACKET + PLUSH COWL HOOD + SEAMLESS DELTOID SLEEVES
  // =========================================================================
  if (state.enabled && state.hoodieEnabled) {
    // 5a. Open-Front Jacket Torso with Rounded Shoulder Yoke (seamlessly meets sleeves!)
    const jCols = 30;
    const jYs = [-48, -54, -62, -72, -84, -98, -112, -126, -138, -148, -155];
    const startAng = Math.PI * 0.5 + 0.44;
    const endAng = Math.PI * 2.5 - 0.44;
    const jRings: number[][] = [];

    for (let r = 0; r < jYs.length; r++) {
      const yBase = jYs[r];
      const t = r / (jYs.length - 1);
      const isRibHem = r >= jYs.length - 2;
      const yokeBoost = Math.exp(-Math.pow((yBase + 60) / 11, 2)) * 4.2;
      const rx = sampleTable(TORSO_RX, yBase) + (isRibHem ? 0.5 : 3.2) + yokeBoost;
      const zf = sampleTable(TORSO_ZF, yBase) + (isRibHem ? 1.8 : 4.2);
      const zb = sampleTable(TORSO_ZB, yBase) - (isRibHem ? 1.6 : 4.0);
      const ring: number[] = [];

      for (let c = 0; c <= jCols; c++) {
        const u = c / jCols;
        const ang = startAng + (endAng - startAng) * u;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const edgeDist = Math.min(u, 1 - u);

        const fold =
          !isRibHem && t > 0.32 && t < 0.85
            ? 0.034 * Math.sin(t * 15 + u * 10) * Math.sin(t * Math.PI)
            : 0;
        const sq = 1.0 + 0.042 * Math.cos(4 * ang) + fold;
        const lapelThick = edgeDist < 0.07 ? 1.6 : 0;

        const x = ca * rx * sq;
        const z = sa >= 0 ? sa * (zf + lapelThick) * sq : sa * -zb * sq;
        const shSlope = r === 0 ? -Math.abs(ca) * 5.2 : r === 1 ? -Math.abs(ca) * 3.0 : 0;
        const y = yBase + shSlope;

        const shade = isRibHem ? 0.84 : 0.96 + fold * 2.4;
        const col = maybeMirrorCol(x, isRibHem ? pal.hoodieDeep : pal.hoodie);
        ring.push(fabric.addV(x, y, z, col, shade));
      }
      jRings.push(ring);
    }
    for (let r = 0; r < jRings.length - 1; r++) {
      fabric.bridge(jRings[r], jRings[r + 1], false, r);
    }

    // 5b. Metallic Zipper Track + Soft Front Hoodie Drawstrings
    for (const sideIdx of [0, jCols]) {
      const zStrip: number[][] = [];
      for (let r = 1; r < jRings.length; r++) {
        const vi = jRings[r][sideIdx];
        const px = fabric.pos[vi * 3];
        const py = fabric.pos[vi * 3 + 1];
        const pz = fabric.pos[vi * 3 + 2];
        const sgn = px >= 0 ? 1 : -1;
        zStrip.push([
          metal.addV(px - sgn * 1.3, py, pz + 0.8, pal.metal, 1.05),
          metal.addV(px + sgn * 0.4, py, pz + 1.1, pal.metal, 0.9),
        ]);
      }
      for (let r = 0; r < zStrip.length - 1; r++) {
        metal.bridge(zStrip[r], zStrip[r + 1], false, r);
      }
    }
    for (const side of [1, -1] as const) {
      const dSteps = 7;
      const dStrips: number[][] = [];
      for (let i = 0; i <= dSteps; i++) {
        const dt = i / dSteps;
        const y = lerp(-54, -96, dt);
        const x = side * lerp(15.2, 20.4, Math.pow(dt, 0.8));
        const z = sampleTable(TORSO_ZF, y) * 0.84 + 5.2;
        dStrips.push([
          fabric.addV(x - 1.1, y, z, pal.hoodieDeep, 0.95),
          fabric.addV(x + 1.1, y, z + 0.3, pal.hoodie, 1.04),
        ]);
      }
      for (let i = 0; i < dSteps; i++) fabric.bridge(dStrips[i], dStrips[i + 1], false, i);
    }

    // 5c. Soft Cushioned Rolled Resting Cowl Hood
    const hCols = 32;
    const hRows = 16;
    const hoodRings: number[][] = [];
    for (let r = 0; r <= hRows; r++) {
      const s = r / hRows;
      const ring: number[] = [];
      for (let c = 0; c <= hCols; c++) {
        const u = c / hCols;
        const ang = Math.PI * 0.5 + 0.44 + (Math.PI * 2 - 0.88) * u;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const backW = clamp(-sa, 0, 1);
        const sideW = Math.abs(ca);
        const frontW = clamp(sa, 0, 1);

        const tubeAngle = s * Math.PI * 1.15;
        const rollOut = Math.sin(s * Math.PI);
        const uRound = Math.pow(backW, 0.78);
        const pillowCrease = Math.sin(s * Math.PI * 2.0) * 1.6 * uRound;

        const radX =
          15.2 +
          rollOut * (8.8 * sideW + 15.8 * uRound) +
          (1 - s) * 1.6 -
          frontW * 2.2;
        const x = ca * radX;
        const y =
          -50.5 +
          Math.sin(Math.min(Math.PI, tubeAngle)) * (7.2 * sideW + 6.4 * uRound + 3.2 * frontW) -
          Math.pow(s, 1.38) * (34.5 * uRound + 9.2 * sideW);
        const z =
          -3.4 +
          sa * (13.4 + rollOut * 3.8) -
          Math.sin(Math.pow(s, 0.82) * Math.PI) * (20.5 * uRound + 4.2 * sideW) -
          pillowCrease;

        const isDeep = s < 0.14 || s > 0.80 || (s > 0.44 && s < 0.58 && uRound > 0.45);
        const shade = isDeep ? 0.78 : 0.98 + 0.08 * rollOut;
        ring.push(
          fabric.addV(x, y, z, maybeMirrorCol(x, isDeep ? pal.hoodieDeep : pal.hoodie), shade)
        );
      }
      hoodRings.push(ring);
    }
    for (let r = 0; r < hRows; r++) {
      fabric.bridge(hoodRings[r], hoodRings[r + 1], false, r);
    }

    // 5d. Seamless Deltoid-Blended A-Pose 3/4 Pushed-Up Sleeves
    for (const side of [1, -1] as const) {
      const frames = computeArmFrames(side);
      const sCols = 18;
      const sleeveRings: number[][] = [];
      for (let i = 0; i <= 8; i++) {
        const fr = frames[i];
        const isCuff = i >= 7;
        const isShoulderCap = i <= 1;
        const ring: number[] = [];
        for (let c = 0; c < sCols; c++) {
          const ang = (c / sCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);

          const fold = !isCuff && i >= 3 ? 1.0 + 0.072 * Math.sin(i * 2.5 + ang * 2.0) : 1.0;
          const rU = fr.sleeveRx * fold;
          const rF = fr.sleeveRz * fold;

          let vx: number;
          let vy: number;
          let vz: number;
          if (isShoulderCap) {
            const yTop = i === 0 ? -52.5 : -55.8;
            const yBot = i === 0 ? -82.5 : -85.0;
            const yMid = (yTop + yBot) * 0.5;
            const yHalf = (yTop - yBot) * 0.5;
            const xCenter = side * (i === 0 ? 31.5 : 42.5);
            const xBulge = i === 0 ? 5.5 : 8.2;
            vx = xCenter + side * Math.max(-0.2, ca) * xBulge;
            vy = yMid + ca * yHalf;
            vz = fr.pos[2] + sa * rF;
          } else {
            vx = fr.pos[0] + fr.u[0] * ca * rU + fr.f[0] * sa * rF;
            vy = fr.pos[1] + fr.u[1] * ca * rU + fr.f[1] * sa * rF;
            vz = fr.pos[2] + fr.u[2] * ca * rU + fr.f[2] * sa * rF;
          }

          const sh = isCuff ? 0.84 : 0.96 + 0.08 * Math.sin(i * 2.4 + ang);
          ring.push(
            fabric.addV(vx, vy, vz, maybeMirrorCol(vx, isCuff ? pal.hoodieDeep : pal.hoodie), sh)
          );
        }
        sleeveRings.push(ring);
      }
      for (let i = 0; i < sleeveRings.length - 1; i++) {
        fabric.bridge(sleeveRings[i], sleeveRings[i + 1], true, i, side < 0);
      }

      const uaFr = frames[2];
      const px = uaFr.pos[0] + uaFr.u[0] * (uaFr.sleeveRx - 0.8);
      const py = uaFr.pos[1] + uaFr.u[1] * (uaFr.sleeveRx - 0.8);
      const pz = uaFr.pos[2] + uaFr.u[2] * (uaFr.sleeveRx - 0.8);
      fabric.addPocket(
        px,
        py,
        pz,
        uaFr.u[0],
        uaFr.u[1],
        uaFr.u[2],
        uaFr.f[0],
        uaFr.f[1],
        uaFr.f[2],
        -uaFr.t[0],
        -uaFr.t[1],
        -uaFr.t[2],
        6.2,
        7.5,
        2.2,
        maybeMirrorCol(px, pal.hoodie),
        maybeMirrorCol(px, pal.hoodieDeep),
        true
      );
    }
  }

  // =========================================================================
  // 6. FULL BARE ANATOMICAL ARMS (when !hoodieEnabled) + SCULPTED 5-FINGER HANDS (A-Pose!)
  // =========================================================================
  for (const side of [1, -1] as const) {
    const hasSleeve = state.enabled && state.hoodieEnabled;
    const frames = computeArmFrames(side, !hasSleeve);
    const startArmIdx = hasSleeve ? 7 : 0;

    const fCols = 16;
    const foreRings: number[][] = [];
    for (let i = startArmIdx; i <= 10; i++) {
      const fr = frames[i];
      const ring: number[] = [];
      for (let c = 0; c < fCols; c++) {
        const ang = (c / fCols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        let vx: number;
        let vy: number;
        let vz: number;
        let sh = 0.97;
        if (!hasSleeve && i <= 1) {
          // Smooth anatomical deltoid shoulder blending directly out of the tank top armhole!
          const yTop = i === 0 ? -52.5 : -55.5;
          const yBot = i === 0 ? -76.5 : -79.0;
          const yMid = (yTop + yBot) * 0.5;
          const yHalf = (yTop - yBot) * 0.5;
          const xCenter = side * (i === 0 ? 23.5 : 32.5);
          const xBulge = i === 0 ? 5.8 : 7.4;
          vx = xCenter + side * Math.max(-0.35, ca) * xBulge;
          vy = yMid + ca * yHalf;
          vz = fr.pos[2] + sa * (fr.skinR * (i === 0 ? 1.05 : 1.02));
        } else {
          // Subtle anatomical muscle cross-section: slight biceps/brachioradialis fullness + elbow crease shading
          const isElbow = i === 5;
          const rU = fr.skinR * (isElbow ? 0.94 : 1.0);
          const rF = fr.skinR * (isElbow ? 1.04 : 0.98);
          vx = fr.pos[0] + (fr.u[0] * ca * rU + fr.f[0] * sa * rF);
          vy = fr.pos[1] + (fr.u[1] * ca * rU + fr.f[1] * sa * rF);
          vz = fr.pos[2] + (fr.u[2] * ca * rU + fr.f[2] * sa * rF);
          if (isElbow && sa > 0.35) {
            sh = 0.91; // subtle cubital elbow crease
          }
        }
        ring.push(bodySkin.addV(vx, vy, vz, maybeMirrorCol(vx, skinBase), sh));
      }
      foreRings.push(ring);
    }
    for (let i = 0; i < foreRings.length - 1; i++) {
      bodySkin.bridge(foreRings[i], foreRings[i + 1], true, i, side < 0);
    }

    const wristFr = frames[10];
    const handTarget = state.enabled && state.glovesEnabled ? leather : bodySkin;
    const handRgb = state.enabled && state.glovesEnabled ? pal.gloves : skinBase;

    const handCols = 12;
    const handStations: Array<[number, number, number, number]> = [
      [-2.0, 6.2, 6.4, 0.92],
      [3.0, 5.7, 7.2, 0.96],
      [9.2, 4.4, 8.8, 0.99],
      [15.2, 4.2, 9.6, 1.02],
      [19.2, 3.5, 8.8, 0.96],
    ];
    const hRings: number[][] = [];
    for (let si = 0; si < handStations.length; si++) {
      const [dist, rU, rF, sh] = handStations[si];
      const cx = wristFr.pos[0] + wristFr.t[0] * dist;
      const cy = wristFr.pos[1] + wristFr.t[1] * dist;
      const cz = wristFr.pos[2] + wristFr.t[2] * dist;
      const ring: number[] = [];
      for (let c = 0; c < handCols; c++) {
        const ang = (c / handCols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const knuck = si === 3 && ca > 0.2 ? 0.9 : 0;
        const vx = cx + wristFr.u[0] * ca * (rU + knuck) + wristFr.f[0] * sa * rF;
        const vy = cy + wristFr.u[1] * ca * (rU + knuck) + wristFr.f[1] * sa * rF;
        const vz = cz + wristFr.u[2] * ca * (rU + knuck) + wristFr.f[2] * sa * rF;
        ring.push(handTarget.addV(vx, vy, vz, maybeMirrorCol(vx, handRgb), sh));
      }
      hRings.push(ring);
    }
    for (let si = 0; si < hRings.length - 1; si++) {
      handTarget.bridge(hRings[si], hRings[si + 1], true, si, side < 0);
    }

    // 5 Separated Sculpted Fingers matching the open-palm A-pose turnaround (`short_hair_turnaround`)
    const fingers: Array<{
      fOff: number;
      fSpread: number;
      startDist: number;
      len: number;
      rad: number;
      curl: number;
    }> = [
      { fOff: 8.0, fSpread: 5.6, startDist: 8.2, len: 13.8, rad: 2.0, curl: 0.08 }, // thumb angled cleanly out
      { fOff: 5.4, fSpread: 2.4, startDist: 17.8, len: 16.2, rad: 1.65, curl: 0.08 }, // index
      { fOff: 1.5, fSpread: 0.4, startDist: 18.8, len: 17.6, rad: 1.72, curl: 0.09 }, // middle
      { fOff: -2.2, fSpread: -1.6, startDist: 18.3, len: 16.4, rad: 1.62, curl: 0.11 }, // ring
      { fOff: -5.8, fSpread: -3.8, startDist: 17.0, len: 13.5, rad: 1.44, curl: 0.13 }, // pinky
    ];
    for (const fg of fingers) {
      const fLoops: number[][] = [];
      const fSegs = 4;
      const fSides = 6;
      for (let s = 0; s <= fSegs; s++) {
        const ft = s / fSegs;
        const dist = fg.startDist + fg.len * ft;
        const fLat = fg.fOff + fg.fSpread * ft;
        const curlIn = -ft * ft * fg.len * fg.curl;
        const cx =
          wristFr.pos[0] + wristFr.t[0] * dist + wristFr.f[0] * fLat + wristFr.u[0] * curlIn;
        const cy =
          wristFr.pos[1] + wristFr.t[1] * dist + wristFr.f[1] * fLat + wristFr.u[1] * curlIn;
        const cz =
          wristFr.pos[2] + wristFr.t[2] * dist + wristFr.f[2] * fLat + wristFr.u[2] * curlIn;
        const rNow = fg.rad * (1 - ft * 0.36);
        const ring: number[] = [];
        for (let c = 0; c < fSides; c++) {
          const a = (c / fSides) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const vx = cx + (wristFr.u[0] * ca + wristFr.f[0] * sa) * rNow;
          const vy = cy + (wristFr.u[1] * ca + wristFr.f[1] * sa) * rNow;
          const vz = cz + (wristFr.u[2] * ca + wristFr.f[2] * sa) * rNow;
          ring.push(handTarget.addV(vx, vy, vz, maybeMirrorCol(vx, handRgb), 0.97 - ft * 0.06));
        }
        fLoops.push(ring);
      }
      for (let s = 0; s < fSegs; s++) {
        handTarget.bridge(fLoops[s], fLoops[s + 1], true, s, side < 0);
      }
      const last = fLoops[fLoops.length - 1];
      const fLatEnd = fg.fOff + fg.fSpread;
      const tipX =
        wristFr.pos[0] +
        wristFr.t[0] * (fg.startDist + fg.len + 1.1) +
        wristFr.f[0] * fLatEnd -
        wristFr.u[0] * fg.len * fg.curl;
      const tipY =
        wristFr.pos[1] +
        wristFr.t[1] * (fg.startDist + fg.len + 1.1) +
        wristFr.f[1] * fLatEnd -
        wristFr.u[1] * fg.len * fg.curl;
      const tipZ =
        wristFr.pos[2] +
        wristFr.t[2] * (fg.startDist + fg.len + 1.1) +
        wristFr.f[2] * fLatEnd -
        wristFr.u[2] * fg.len * fg.curl;
      const tipV = handTarget.addV(tipX, tipY, tipZ, maybeMirrorCol(tipX, handRgb), 0.90);
      for (let c = 0; c < fSides; c++) {
        if (side < 0) {
          handTarget.idx.push(tipV, last[c], last[(c + 1) % fSides]);
        } else {
          handTarget.idx.push(tipV, last[(c + 1) % fSides], last[c]);
        }
      }
    }
  }

  // =========================================================================
  // 7. CHARCOAL FITTED SHORTS (`short_hair_turnaround`) OR TACTICAL CARGO PANTS
  // =========================================================================
  const isShortsMode = state.shortsMode !== false || !state.bootsEnabled;
  // Natural straight leg stance when barefoot/shorts vs wide heroic combat-boot stance
  const STRAIGHT_LEG_CX: Array<[number, number]> = [
    [-196, 22.0],
    [-220, 21.8],
    [-256, 21.0],
    [-298, 20.2], // knee directly under hip
    [-338, 20.4], // calf
    [-382, 19.6], // lower shin
    [-408, 19.4], // ankle
    [-436, 19.8], // foot center
  ];
  const activeLegCxTable = isShortsMode ? STRAIGHT_LEG_CX : LEG_CX;

  if (state.enabled && state.cargoEnabled) {
    // 7a. Contoured Waistband & Pelvis Saddle (-150 .. -192)
    const pCols = 32;
    const pYs = [-150, -156, -165, -174, -183, -191];
    const pRings: number[][] = [];
    for (let r = 0; r < pYs.length; r++) {
      const yBase = pYs[r];
      const isBand = r <= 1;
      const rx = sampleTable(TORSO_RX, yBase) * (isShortsMode ? 0.94 : 1.0) + (isBand ? 0.6 : 0.2);
      const zf = sampleTable(TORSO_ZF, yBase) * (isShortsMode ? 0.95 : 1.0) + (isBand ? 1.1 : 0.7);
      const zb = sampleTable(TORSO_ZB, yBase) * (isShortsMode ? 0.95 : 1.0) - (isBand ? 1.0 : 0.7);
      const ring: number[] = [];
      for (let c = 0; c < pCols; c++) {
        const ang = (c / pCols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const centerFactor = Math.pow(Math.abs(sa), 1.8);
        const y =
          r >= 4
            ? yBase -
              centerFactor * (r === 5 ? 5.0 : 2.0) +
              (1 - centerFactor) * (r === 5 ? 3.5 : 1.2)
            : yBase;
        const tuckX = r === 5 ? lerp(0.95, 0.86, centerFactor) : 1.0;
        const tuckZ = r === 5 ? lerp(0.97, 0.88, centerFactor) : 1.0;
        const gluteCleft = !isBand && r >= 2 && sa < -0.72 ? Math.pow(-sa - 0.72, 2) * 24.0 : 0;
        const x = ca * rx * tuckX;
        const z = (sa >= 0 ? sa * zf : sa * -zb + gluteCleft) * tuckZ;

        // Center fly seam + diagonal front hip pocket seam matching `short_hair_turnaround`
        const flySeam = !isBand && Math.abs(ca) < 0.11 ? 0.88 : 1.0;
        const pocketLine =
          sa > 0.35 &&
          r >= 1 &&
          r <= 3 &&
          Math.abs(Math.abs(x) - (22.0 + r * 3.8)) < 2.2
            ? 0.86
            : 1.0;
        const shade = (isBand ? 0.88 : 0.98 - gluteCleft * 0.03) * flySeam * pocketLine;
        ring.push(
          fabric.addV(
            x,
            y,
            z,
            maybeMirrorCol(x, isBand || flySeam < 0.9 ? pal.cargoDeep : pal.cargo),
            shade
          )
        );
      }
      pRings.push(ring);
    }
    for (let r = 0; r < pRings.length - 1; r++) {
      fabric.bridge(pRings[r], pRings[r + 1], true, r);
    }

    if (isShortsMode) {
      // 7b. Fitted Upper-Thigh Charcoal Shorts Cuffs (-178 .. -214) matching `short_hair_turnaround`
      const shortYs = [-178, -186, -195, -205, -211, -214];
      for (const side of [1, -1] as const) {
        const lCols = 22;
        const lRings: number[][] = [];
        for (let r = 0; r < shortYs.length; r++) {
          const y = shortYs[r];
          const isHem = r >= shortYs.length - 2;
          const cx =
            y > -196
              ? side * lerp(20.6, 22.0, (-178 - y) / 18)
              : side * sampleTable(activeLegCxTable, y);
          const cz = y > -196 ? -2.2 : sampleTable(LEG_CZ, y);
          const rx = lerp(24.0, 22.0, r / (shortYs.length - 1));
          const rzf = lerp(23.6, 21.2, r / (shortYs.length - 1));
          const rzb = lerp(24.4, 22.0, r / (shortYs.length - 1));

          const ring: number[] = [];
          for (let c = 0; c < lCols; c++) {
            const ang = (c / lCols) * Math.PI * 2;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            let x = cx + ca * rx;
            if (y > -196 && side * x < -0.5) {
              x = -side * 0.5;
            }
            const topTaper = r === 0 ? 0.96 : 1.0;
            const z = cz + sa * (sa >= 0 ? rzf : rzb) * topTaper;
            const col = maybeMirrorCol(x, isHem ? pal.cargoDeep : pal.cargo);
            const sh = isHem ? 0.88 : 0.97 + 0.03 * Math.cos(ang * 2);
            ring.push(fabric.addV(x, y, z, col, sh));
          }
          lRings.push(ring);
        }
        for (let r = 0; r < lRings.length - 1; r++) {
          fabric.bridge(lRings[r], lRings[r + 1], true, r);
        }
      }
    } else {
      // Full Tactical Cargo Pants with Belt Button & 6 Pockets
      {
        const bz = sampleTable(TORSO_ZF, -150) + 1.8;
        const cV = metal.addV(0, -150, bz + 1.1, pal.metal, 1.12);
        const bR: number[] = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          bR.push(
            metal.addV(Math.cos(a) * 2.5, -150 + Math.sin(a) * 2.5, bz + 0.3, pal.metal, 0.94)
          );
        }
        for (let k = 0; k < 8; k++) metal.idx.push(cV, bR[k], bR[(k + 1) % 8]);
      }

      for (const side of [1, -1] as const) {
        const rx = sampleTable(TORSO_RX, -172);
        const zb = sampleTable(TORSO_ZB, -172);
        const px = side * (rx * 0.44);
        fabric.addPocket(
          px,
          -172,
          zb - 0.5,
          side * 0.25,
          -0.06,
          -0.96,
          side * 0.96,
          0,
          0.25,
          0,
          1,
          0,
          9.4,
          10.5,
          2.0,
          maybeMirrorCol(px, pal.cargo),
          maybeMirrorCol(px, pal.cargoDeep),
          false
        );
      }

      const legYs = [
        -174, -184, -196, -212, -230, -250, -270, -286, -298, -314, -330, -346, -356, -364,
      ];
      for (const side of [1, -1] as const) {
        const lCols = 20;
        const lRings: number[][] = [];
        for (let r = 0; r < legYs.length; r++) {
          const y = legYs[r];
          const t = r / (legYs.length - 1);
          const cx =
            y > -196
              ? side * lerp(22.2, 25.0, (-174 - y) / 22)
              : side * sampleTable(LEG_CX, y);
          const cz = y > -196 ? -2.2 : sampleTable(LEG_CZ, y);
          const rx =
            y > -196 ? lerp(26.2, 24.4, (-174 - y) / 22) : sampleTable(LEG_RX, y);
          const rzf =
            y > -196 ? lerp(25.8, 24.0, (-174 - y) / 22) : sampleTable(LEG_RZF, y);
          const rzb =
            y > -196 ? lerp(26.6, 24.5, (-174 - y) / 22) : sampleTable(LEG_RZB, y);
          const nearKnee = Math.exp(-Math.pow((y + 292) / 18, 2));
          const bunchBoot =
            r === legYs.length - 2 ? 1.12 : r === legYs.length - 1 ? 0.92 : 1.0;

          const ring: number[] = [];
          for (let c = 0; c < lCols; c++) {
            const ang = (c / lCols) * Math.PI * 2;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const crease =
              r >= 2 ? 0.044 * Math.sin(t * 20 + ca * 2.2) * (0.45 + nearKnee * 0.8) : 0;
            let x = cx + ca * rx * bunchBoot * (1 + crease);
            if (y > -196 && side * x < -0.6) {
              x = -side * 0.6;
            }
            const topTaper = r === 0 ? 0.96 : 1.0;
            const z = cz + sa * (sa >= 0 ? rzf : rzb) * bunchBoot * topTaper * (1 + crease);
            const kneeSeam = Math.abs(y + 286) < 4 ? 0.84 : 1.0;
            ring.push(
              fabric.addV(
                x,
                y,
                z,
                maybeMirrorCol(x, pal.cargo),
                kneeSeam * (0.96 + crease * 2.1)
              )
            );
          }
          lRings.push(ring);
        }
        for (let r = 0; r < lRings.length - 1; r++) {
          fabric.bridge(lRings[r], lRings[r + 1], true, r);
        }

        const ty = -244;
        const tcx = side * sampleTable(LEG_CX, ty);
        const trx = sampleTable(LEG_RX, ty);
        const tcz = sampleTable(LEG_CZ, ty);
        const tpx = tcx + side * (trx - 0.5);
        fabric.addPocket(
          tpx,
          ty,
          tcz + 0.5,
          side,
          0,
          0.05,
          0,
          0,
          -side,
          0,
          1,
          0,
          11.2,
          18.2,
          5.2,
          maybeMirrorCol(tpx, pal.cargo),
          maybeMirrorCol(tpx, pal.cargoDeep),
          true
        );

        const sy = -316;
        const scx = side * sampleTable(LEG_CX, sy);
        const srx = sampleTable(LEG_RX, sy);
        const scz = sampleTable(LEG_CZ, sy);
        const spx = scx + side * (srx - 0.5);
        fabric.addPocket(
          spx,
          sy,
          scz + 0.5,
          side,
          0,
          0.06,
          0,
          0,
          -side,
          0,
          1,
          0,
          8.2,
          11.5,
          3.6,
          maybeMirrorCol(spx, pal.cargo),
          maybeMirrorCol(spx, pal.cargoDeep),
          true
        );
      }
    }
  }

  // =========================================================================
  // 8. SCULPTED BARE ANATOMICAL LEGS & 5-TOE BAREFOOT FEET (`short_hair_turnaround`)
  //    OR GROUNDED LACE-UP COMBAT BOOTS (when bootsEnabled is true)
  // =========================================================================
  if (!state.enabled || !state.bootsEnabled) {
    // 8a. Sculpted Bare Anatomical Legs (Thigh -> Knee -> Calf -> Ankle, y = -208 .. -412)
    //     100% diagonal-diamond (losango) rings with anatomical muscle cross-sections!
    const bareLegSlices: Array<{
      y: number;
      rx: number;
      rzF: number;
      rzB: number;
      cz: number;
      kneeFront: number;
      calfAsym: number;
    }> = [
      { y: -208, rx: 19.6, rzF: 19.2, rzB: 20.0, cz: -2.0, kneeFront: 0, calfAsym: 0 },
      { y: -226, rx: 18.8, rzF: 18.6, rzB: 19.2, cz: -1.8, kneeFront: 0, calfAsym: 0 },
      { y: -248, rx: 17.2, rzF: 17.0, rzB: 17.6, cz: -2.0, kneeFront: 0, calfAsym: 0 },
      { y: -272, rx: 15.0, rzF: 14.8, rzB: 15.2, cz: -2.8, kneeFront: 0.2, calfAsym: 0 },
      { y: -290, rx: 13.4, rzF: 13.6, rzB: 13.4, cz: -3.8, kneeFront: 0.9, calfAsym: 0 }, // upper patella
      { y: -298, rx: 13.0, rzF: 13.8, rzB: 12.8, cz: -4.4, kneeFront: 1.35, calfAsym: 0 }, // knee patella apex
      { y: -308, rx: 12.6, rzF: 12.8, rzB: 13.2, cz: -5.4, kneeFront: 0.4, calfAsym: 0.3 }, // below knee
      { y: -326, rx: 14.0, rzF: 13.0, rzB: 15.6, cz: -7.6, kneeFront: 0, calfAsym: 1.1 }, // upper gastrocnemius calf
      { y: -344, rx: 14.4, rzF: 12.8, rzB: 16.2, cz: -8.6, kneeFront: 0, calfAsym: 1.35 }, // calf belly apex
      { y: -364, rx: 12.2, rzF: 11.4, rzB: 13.4, cz: -8.2, kneeFront: 0, calfAsym: 0.6 }, // mid shin taper
      { y: -384, rx: 9.8, rzF: 9.8, rzB: 10.6, cz: -7.8, kneeFront: 0, calfAsym: 0.1 }, // lower shin
      { y: -400, rx: 8.4, rzF: 8.8, rzB: 9.4, cz: -7.4, kneeFront: 0, calfAsym: 0 }, // narrow achilles above ankle
      { y: -408, rx: 9.2, rzF: 9.4, rzB: 9.8, cz: -7.0, kneeFront: 0, calfAsym: 0 }, // malleolus ankle bones
      { y: -414, rx: 8.8, rzF: 10.8, rzB: 10.2, cz: -6.2, kneeFront: 0, calfAsym: 0 }, // ankle-to-foot neck
    ];

    for (const side of [1, -1] as const) {
      const lCols = 22;
      const legRings: number[][] = [];
      for (let si = 0; si < bareLegSlices.length; si++) {
        const s = bareLegSlices[si];
        const cx = side * sampleTable(activeLegCxTable, s.y);
        const ring: number[] = [];
        for (let c = 0; c < lCols; c++) {
          const ang = (c / lCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);

          // Subtle outer/inner calf curve + patella projection + popliteal knee hollow
          const patella =
            s.kneeFront > 0 && sa > 0.35
              ? s.kneeFront * Math.exp(-Math.pow(ca / 0.45, 2))
              : 0;
          const popliteal =
            s.kneeFront > 0.5 && sa < -0.5 ? -0.9 * Math.exp(-Math.pow(ca / 0.5, 2)) : 0;
          const calfShiftX = s.calfAsym * side * (sa < 0 ? 0.65 : 0.25);
          const malleolus =
            s.y === -408 && Math.abs(sa) < 0.38 ? 0.85 * Math.pow(Math.abs(ca), 2) : 0;

          const x = cx + calfShiftX + ca * (s.rx + malleolus);
          const rz = sa >= 0 ? s.rzF : s.rzB;
          const z = s.cz + sa * rz + patella + popliteal;

          // Subtle anatomical knee & ankle contour shading matching `short_hair_turnaround`
          let sh = 0.98;
          if (s.kneeFront > 0.8 && sa > 0.2 && Math.abs(ca) > 0.32 && Math.abs(ca) < 0.72) {
            sh = 0.91; // subtle vertical patella side dimples
          } else if (s.kneeFront > 0.8 && sa < -0.55) {
            sh = 0.90; // back knee crease
          }
          ring.push(bodySkin.addV(x, s.y, z, maybeMirrorCol(x, skinBase), sh));
        }
        legRings.push(ring);
      }
      for (let si = 0; si < legRings.length - 1; si++) {
        bodySkin.bridge(legRings[si], legRings[si + 1], true, si);
      }

      // 8b. Sculpted Barefoot Foot (Heel -> Arch -> Instep -> Forefoot) + 5 Individual Toes on floorY = -436.0
      const footCx = side * 19.8;
      const footCols = 22;
      const footSlices: Array<{
        y: number;
        cz: number;
        rx: number;
        rzF: number;
        rzB: number;
        archLift: number;
        shade: number;
      }> = [
        { y: -414.0, cz: -6.2, rx: 8.8, rzF: 10.8, rzB: 10.2, archLift: 0, shade: 0.98 },
        { y: -421.0, cz: -4.0, rx: 9.4, rzF: 16.5, rzB: 12.6, archLift: 0, shade: 0.98 },
        { y: -427.5, cz: 0.2, rx: 10.4, rzF: 21.8, rzB: 16.8, archLift: 0.8, shade: 0.97 },
        { y: -432.5, cz: 2.2, rx: 11.2, rzF: 23.6, rzB: 18.4, archLift: 1.4, shade: 0.95 },
        { y: -435.8, cz: 2.2, rx: 10.8, rzF: 23.2, rzB: 18.0, archLift: 0.4, shade: 0.86 }, // grounded plantar sole
      ];
      const fRings: number[][] = [];
      for (let si = 0; si < footSlices.length; si++) {
        const s = footSlices[si];
        const ring: number[] = [];
        for (let c = 0; c < footCols; c++) {
          const ang = (c / footCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          // Natural foot asymmetry: slightly wider toward outer metatarsals in forefoot
          const forefootWiden = sa > 0.2 ? 1.0 + 0.08 * sa : 1.0;
          const x = footCx + ca * s.rx * forefootWiden;
          const rz = sa >= 0 ? s.rzF : s.rzB;
          const z = s.cz + sa * rz;
          // Medial arch lift on inner edge of foot (side * ca < -0.25 and sa near 0)
          const isInnerArch = side * ca < -0.25 && sa > -0.35 && sa < 0.45;
          const yLift = isInnerArch ? s.archLift * Math.abs(ca) : 0;
          ring.push(
            bodySkin.addV(x, Math.max(-436.0, s.y + yLift), z, maybeMirrorCol(x, skinBase), s.shade)
          );
        }
        fRings.push(ring);
      }
      for (let si = 0; si < fRings.length - 1; si++) {
        bodySkin.bridge(fRings[si], fRings[si + 1], true, si);
      }
      const soleCap = bodySkin.addV(
        footCx,
        -436.0,
        1.5,
        maybeMirrorCol(footCx, skinShadow),
        0.80
      );
      for (let c = 0; c < footCols; c++) {
        bodySkin.idx.push(
          soleCap,
          fRings[fRings.length - 1][(c + 1) % footCols],
          fRings[fRings.length - 1][c]
        );
      }

      // 5 Individual Sculpted Toes per Foot (Big toe / Hallux on inner side -> 5th toe on outer side)
      const toes: Array<{ latOff: number; zStart: number; len: number; rx: number; ry: number }> = [
        { latOff: -6.8, zStart: 22.8, len: 8.2, rx: 2.55, ry: 2.25 }, // Hallux (inner big toe)
        { latOff: -2.6, zStart: 23.4, len: 7.4, rx: 1.80, ry: 1.85 }, // 2nd toe
        { latOff: 1.0, zStart: 22.8, len: 6.8, rx: 1.72, ry: 1.75 }, // 3rd toe
        { latOff: 4.4, zStart: 21.6, len: 6.0, rx: 1.62, ry: 1.65 }, // 4th toe
        { latOff: 7.6, zStart: 19.8, len: 5.0, rx: 1.52, ry: 1.50 }, // 5th little toe
      ];
      for (const toe of toes) {
        const tSegs = 3;
        const tSides = 6;
        const tLoops: number[][] = [];
        const txCenter = footCx + side * toe.latOff;
        for (let s = 0; s <= tSegs; s++) {
          const ft = s / tSegs;
          const tz = toe.zStart + toe.len * ft;
          const tyBase = -433.6 - ft * 0.4;
          const rScale = 1 - ft * 0.25;
          const ring: number[] = [];
          for (let c = 0; c < tSides; c++) {
            const a = (c / tSides) * Math.PI * 2;
            const vx = txCenter + Math.cos(a) * toe.rx * rScale;
            const vy = Math.max(-436.0, tyBase + Math.sin(a) * toe.ry * rScale);
            ring.push(bodySkin.addV(vx, vy, tz, maybeMirrorCol(vx, skinBase), 0.96 - ft * 0.05));
          }
          tLoops.push(ring);
        }
        for (let s = 0; s < tSegs; s++) {
          bodySkin.bridge(tLoops[s], tLoops[s + 1], true, s);
        }
        const lastT = tLoops[tLoops.length - 1];
        const tipV = bodySkin.addV(
          txCenter,
          -434.2,
          toe.zStart + toe.len + 0.9,
          maybeMirrorCol(txCenter, skinBase),
          0.90
        );
        for (let c = 0; c < tSides; c++) {
          bodySkin.idx.push(tipV, lastT[c], lastT[(c + 1) % tSides]);
        }
      }
    }
  } else if (state.enabled && state.bootsEnabled) {
    for (const side of [1, -1] as const) {
      const bCols = 20;
      const bootSlices: Array<{
        y: number;
        cx: number;
        cz: number;
        rx: number;
        rzF: number;
        rzB: number;
        isSole: boolean;
        shade: number;
      }> = [
        { y: -436.0, cx: side * 47.0, cz: 7.5, rx: 14.8, rzF: 36.8, rzB: 30.8, isSole: true, shade: 0.72 },
        { y: -427.5, cx: side * 47.0, cz: 7.0, rx: 15.2, rzF: 37.2, rzB: 31.2, isSole: true, shade: 0.88 },
        { y: -425.0, cx: side * 46.8, cz: 6.0, rx: 13.6, rzF: 34.4, rzB: 28.4, isSole: false, shade: 0.82 },
        { y: -415.0, cx: side * 46.0, cz: 3.4, rx: 13.0, rzF: 29.8, rzB: 24.4, isSole: false, shade: 1.04 },
        { y: -402.0, cx: side * 45.0, cz: -4.8, rx: 12.6, rzF: 17.8, rzB: 19.6, isSole: false, shade: 0.96 },
        { y: -384.0, cx: side * 43.4, cz: -8.4, rx: 13.4, rzF: 16.4, rzB: 17.8, isSole: false, shade: 1.00 },
        { y: -367.0, cx: side * 41.8, cz: -9.0, rx: 14.2, rzF: 16.4, rzB: 17.6, isSole: false, shade: 0.98 },
        { y: -355.0, cx: side * 40.6, cz: -9.2, rx: 15.0, rzF: 17.0, rzB: 18.0, isSole: false, shade: 0.92 },
        { y: -355.0, cx: side * 40.6, cz: -9.2, rx: 11.8, rzF: 13.4, rzB: 14.0, isSole: false, shade: 0.64 },
      ];

      const bRings: number[][] = [];
      for (let si = 0; si < bootSlices.length; si++) {
        const s = bootSlices[si];
        const ring: number[] = [];
        for (let c = 0; c < bCols; c++) {
          const ang = (c / bCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const rz = sa >= 0 ? s.rzF : s.rzB;
          const lug = s.isSole && si === 0 ? 1.0 + 0.042 * Math.sin(c * 6.0) : 1.0;
          const archNotch =
            s.isSole && si === 0 && sa < 0.08 && sa > -0.45 ? 3.8 : 0;
          const x = s.cx + ca * s.rx * lug;
          const z = s.cz + sa * rz * lug;
          ring.push(
            leather.addV(
              x,
              s.y + archNotch,
              z,
              maybeMirrorCol(x, s.isSole ? pal.sole : pal.boots),
              s.shade
            )
          );
        }
        bRings.push(ring);
      }
      for (let si = 0; si < bRings.length - 1; si++) {
        leather.bridge(bRings[si], bRings[si + 1], true, si);
      }
      const sCap = leather.addV(side * 47.0, -435.5, 6.0, maybeMirrorCol(side * 47, pal.sole), 0.62);
      for (let c = 0; c < bCols; c++) {
        leather.idx.push(sCap, bRings[0][(c + 1) % bCols], bRings[0][c]);
      }

      const bootFrontZ = (y: number): number => {
        if (y <= -402) return lerp(33.2, 13.0, clamp((y + 415) / 13, 0, 1));
        if (y <= -384) return lerp(13.0, 8.0, clamp((y + 402) / 18, 0, 1));
        return lerp(8.0, 7.6, clamp((y + 384) / 29, 0, 1));
      };
      const laceCol: [number, number, number] = isClay
        ? [136, 138, 144]
        : [
            Math.max(24, pal.boots[0] - 18),
            Math.max(20, pal.boots[1] - 16),
            Math.max(18, pal.boots[2] - 14),
          ];
      for (let li = 0; li < 7; li++) {
        const lt = li / 6;
        const ly = lerp(-405, -361, lt);
        const lx = side * lerp(45.2, 41.0, lt);
        const lz = bootFrontZ(ly) + 0.35;
        const hw = 4.0;
        for (const dir of [1, -1] as const) {
          const v0 = leather.addV(lx - hw, ly - dir * 1.45, lz, laceCol, 1.22);
          const v1 = leather.addV(lx + hw, ly + dir * 1.45, lz, laceCol, 1.22);
          const v2 = leather.addV(lx + hw, ly + dir * 1.45 - 0.85, lz + 0.45, laceCol, 0.92);
          const v3 = leather.addV(lx - hw, ly - dir * 1.45 - 0.85, lz + 0.45, laceCol, 0.92);
          leather.idx.push(v0, v3, v1, v1, v3, v2);
        }
      }
    }
  }

  // =========================================================================
  // 9. ASYMMETRIC CROSSBODY MESSENGER SATCHEL + CONTINUOUS SHOULDER-HUGGING STRAP
  // =========================================================================
  if (state.enabled && state.bagEnabled) {
    const strapControlPts: Array<[number, number, number]> = [
      [-51.0, -150.0, -7.0],
      [-43.0, -138.0, 14.5],
      [-26.0, -118.0, 26.8],
      [-6.0, -96.0, 31.4],
      [14.0, -74.0, 27.2],
      [25.5, -56.5, 16.0],
      [29.5, -51.5, -1.5],
      [26.0, -58.0, -19.5],
      [14.0, -76.0, -27.2],
      [-4.0, -100.0, -25.2],
      [-24.0, -124.0, -22.2],
      [-42.0, -142.0, -25.0],
      [-51.0, -152.0, -22.5],
    ];

    const strapSteps = 44;
    const strapHalfW = 4.2;
    const strapHalfT = 1.1;
    const strapRings: number[][] = [];

    for (let i = 0; i <= strapSteps; i++) {
      const u = i / strapSteps;
      const p = evalCatmullRom(strapControlPts, u);
      const pPrev = evalCatmullRom(strapControlPts, Math.max(0, u - 0.02));
      const pNext = evalCatmullRom(strapControlPts, Math.min(1, u + 0.02));
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      let nx = p[0];
      let ny = u > 0.42 && u < 0.58 ? 22.0 : 0.0;
      let nz = p[2] + 2.0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      let sx = ty * nz - tz * ny;
      let sy = tz * nx - tx * nz;
      let sz = tx * ny - ty * nx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;

      const v0 = leather.addV(
        p[0] - sx * strapHalfW + nx * strapHalfT,
        p[1] - sy * strapHalfW + ny * strapHalfT,
        p[2] - sz * strapHalfW + nz * strapHalfT,
        pal.bag,
        1.04
      );
      const v1 = leather.addV(
        p[0] + sx * strapHalfW + nx * strapHalfT,
        p[1] + sy * strapHalfW + ny * strapHalfT,
        p[2] + sz * strapHalfW + nz * strapHalfT,
        pal.bag,
        1.08
      );
      const v2 = leather.addV(
        p[0] + sx * strapHalfW - nx * strapHalfT,
        p[1] + sy * strapHalfW - ny * strapHalfT,
        p[2] + sz * strapHalfW - nz * strapHalfT,
        pal.bag,
        0.74
      );
      const v3 = leather.addV(
        p[0] - sx * strapHalfW - nx * strapHalfT,
        p[1] - sy * strapHalfW - ny * strapHalfT,
        p[2] - sz * strapHalfW - nz * strapHalfT,
        pal.bag,
        0.74
      );
      strapRings.push([v0, v1, v2, v3]);
    }
    for (let i = 0; i < strapSteps; i++) {
      leather.bridge(strapRings[i], strapRings[i + 1], true, i);
    }

    const bagX = -57.5;
    const bagY = -168.0;
    const bagZ = -17.0;
    const bagCols = 20;
    const bagLayers: Array<[number, number, number, number, number]> = [
      [11.5, 0.64, 0.66, 0, 0.70],
      [7.5, 0.94, 0.96, 0, 0.88],
      [-1.0, 1.04, 1.05, -1.2, 1.00],
      [-11.0, 0.98, 0.98, -2.0, 1.06],
      [-16.5, 0.68, 0.70, -2.2, 0.98],
    ];
    const bagRings: number[][] = [];
    for (let li = 0; li < bagLayers.length; li++) {
      const [dx, sy, sz, ty, sh] = bagLayers[li];
      const ring: number[] = [];
      for (let c = 0; c < bagCols; c++) {
        const a = (c / bagCols) * Math.PI * 2;
        const rY = 25.5 * sy * (Math.sin(a) > 0 ? 0.84 : 1.06);
        const rZ = 23.0 * sz;
        ring.push(
          leather.addV(
            bagX + dx,
            bagY + ty + Math.sin(a) * rY,
            bagZ + Math.cos(a) * rZ,
            pal.bag,
            sh
          )
        );
      }
      bagRings.push(ring);
    }
    for (let li = 0; li < bagLayers.length - 1; li++) {
      leather.bridge(bagRings[li], bagRings[li + 1], true, li);
    }
    const cIn = leather.addV(bagX + 12.2, bagY, bagZ, pal.bag, 0.68);
    const cOut = leather.addV(bagX - 17.6, bagY - 2.2, bagZ, pal.bag, 1.04);
    for (let c = 0; c < bagCols; c++) {
      const nc = (c + 1) % bagCols;
      leather.idx.push(cIn, bagRings[0][nc], bagRings[0][c]);
      leather.idx.push(cOut, bagRings[bagRings.length - 1][c], bagRings[bagRings.length - 1][nc]);
    }

    const flapCols = 12;
    const flapRows = 5;
    const flapRings: number[][] = [];
    for (let r = 0; r <= flapRows; r++) {
      const ft = r / flapRows;
      const ring: number[] = [];
      for (let c = 0; c <= flapCols; c++) {
        const u = (c / flapCols) * 2 - 1;
        const arch = Math.sqrt(Math.max(0.05, 1 - u * u * 0.85));
        const fx = bagX - 10.0 - Math.sin(ft * Math.PI * 0.72) * 8.6 - arch * 1.4;
        const fy = lerp(bagY + 21.0, bagY - 12.5, ft) + (1 - arch) * 4.5 * ft;
        const fz = bagZ + u * 21.5 * (1 - ft * 0.14);
        const sh = r === flapRows ? 0.76 : 1.08;
        ring.push(leather.addV(fx, fy, fz, pal.bag, sh));
      }
      flapRings.push(ring);
    }
    for (let r = 0; r < flapRows; r++) {
      leather.bridge(flapRings[r], flapRings[r + 1], false, r);
    }

    const addMetalPlate = (cx: number, cy: number, cz: number, hw: number, hh: number) => {
      const m0 = metal.addV(cx, cy + hh, cz - hw, pal.metal, 1.12);
      const m1 = metal.addV(cx, cy + hh, cz + hw, pal.metal, 1.12);
      const m2 = metal.addV(cx, cy - hh, cz + hw, pal.metal, 0.90);
      const m3 = metal.addV(cx, cy - hh, cz - hw, pal.metal, 0.90);
      metal.idx.push(m0, m1, m2, m0, m2, m3);
    };
    addMetalPlate(bagX - 18.8, bagY - 10.0, bagZ, 3.2, 3.2);
    addMetalPlate(-51.8, -150.0, -7.0, 2.8, 2.4);
    addMetalPlate(-51.8, -152.0, -22.5, 2.8, 2.4);
  }

  // =========================================================================
  // 10. EXACT 33-JOINT ANATOMICAL SKELETON (Matches Measured A-Pose & Straight/Heroic Stance!)
  // =========================================================================
  const joints: SkeletonJoint3D[] = [];
  const idMap = new Map<string, number>();
  const addJ = (
    id: string,
    label: string,
    category: SkeletonJoint3D['category'],
    parentId: string | null,
    pos: [number, number, number],
    radius = 3.2
  ) => {
    idMap.set(id, joints.length);
    joints.push({ id, label, category, parentId, x: pos[0], y: pos[1], z: pos[2], radius });
  };

  const neckPivot: [number, number, number] = [0, -40, -3.5];
  addJ('pelvis', 'Cintura / Pelve', 'spine', null, [0, -174, -2], 4.4);
  addJ('waist', 'Lombar / Cintura', 'spine', 'pelvis', [0, -138, -2], 3.8);
  addJ('spineUpper', 'Costas / Tórax', 'spine', 'waist', [0, -88, -3], 4.0);
  addJ('neck', 'Pescoço', 'head', 'spineUpper', neckPivot, 3.4);
  addJ('head', 'Cabeça', 'head', 'neck', [0, 8 + HEAD_Y, -2], 4.0);
  addJ('eyeL', 'Olho Esq.', 'head', 'head', [eyeCenterL[0], eyeCenterL[1], eyeCenterL[2] + 2], 2.2);
  addJ('eyeR', 'Olho Dir.', 'head', 'head', [-eyeCenterL[0], eyeCenterL[1], eyeCenterL[2] + 2], 2.2);

  for (const side of [1, -1] as const) {
    const tag = side > 0 ? 'L' : 'R';
    const isBareArm = !(state.enabled && state.hoodieEnabled);
    addJ(`shoulder_${tag}`, `Ombro ${tag}`, 'arm', 'spineUpper', [side * (isBareArm ? 30 : 34), -61, -3], 3.8);
    addJ(`elbow_${tag}`, `Cotovelo ${tag}`, 'arm', `shoulder_${tag}`, [side * (isBareArm ? 61 : 76), isBareArm ? -117 : -112, -5], 3.2);
    addJ(`wrist_${tag}`, `Punho ${tag}`, 'hand', `elbow_${tag}`, [side * (isBareArm ? 81 : 97), isBareArm ? -163 : -157, 0], 2.8);
    addJ(`palm_${tag}`, `Mão ${tag}`, 'hand', `wrist_${tag}`, [side * (isBareArm ? 88 : 106), isBareArm ? -179 : -173, 2], 2.6);
    addJ(`finger_thumb_${tag}`, `Polegar ${tag}`, 'hand', `palm_${tag}`, [side * (isBareArm ? 85 : 102), isBareArm ? -184 : -179, 13], 1.6);
    addJ(`finger_index_${tag}`, `Indicador ${tag}`, 'hand', `palm_${tag}`, [side * (isBareArm ? 95 : 114), isBareArm ? -194 : -189, 8], 1.6);
    addJ(`finger_middle_${tag}`, `Médio ${tag}`, 'hand', `palm_${tag}`, [side * (isBareArm ? 96 : 116), isBareArm ? -197 : -192, 2], 1.6);
    addJ(`finger_ring_${tag}`, `Anelar ${tag}`, 'hand', `palm_${tag}`, [side * (isBareArm ? 95 : 114), isBareArm ? -195 : -190, -4], 1.6);
    addJ(`finger_pinky_${tag}`, `Mínimo ${tag}`, 'hand', `palm_${tag}`, [side * (isBareArm ? 92 : 110), isBareArm ? -191 : -186, -9], 1.6);

    const hipX = sampleTable(activeLegCxTable, -196);
    const kneeX = sampleTable(activeLegCxTable, -298);
    const ankleX = sampleTable(activeLegCxTable, -408);
    const footX = sampleTable(activeLegCxTable, -436);
    addJ(`hip_${tag}`, `Quadril ${tag}`, 'leg', 'pelvis', [side * hipX, -194, -2], 3.8);
    addJ(`knee_${tag}`, `Joelho ${tag}`, 'leg', `hip_${tag}`, [side * kneeX, -298, -4], 3.4);
    addJ(`ankle_${tag}`, `Tornozelo ${tag}`, 'leg', `knee_${tag}`, [side * ankleX, -408, -7], 3.0);
    addJ(`foot_${tag}`, `Pé ${tag}`, 'leg', `ankle_${tag}`, [side * footX, -432, 18], 2.8);
  }

  const bones: Array<[number, number]> = [];
  for (let i = 0; i < joints.length; i++) {
    const pid = joints[i].parentId;
    if (!pid) continue;
    const pIdx = idMap.get(pid);
    if (pIdx !== undefined) bones.push([pIdx, i]);
  }

  const meshes: UrbanExplorerSubMesh[] = [
    headSkin.toSubMesh('urbanHeadSkin', 'skin', true, true),
    headFeat.toSubMesh('urbanHeadFeatures', 'eyeFeature', true, true),
    hairMesh.toSubMesh('urbanHairBob', 'hair', true, hairEnabled),
    bodySkin.toSubMesh('urbanBodySkin', 'skin', false, true),
    fabric.toSubMesh('urbanFabric', 'fabric', false, state.enabled && fabric.idx.length > 0),
    leather.toSubMesh('urbanLeather', 'leather', false, state.enabled && leather.idx.length > 0),
    metal.toSubMesh('urbanMetal', 'metal', false, state.enabled && metal.idx.length > 0),
  ];

  let totalVerts = 0;
  let totalTris = 0;
  for (const m of meshes) {
    if (!m.visible) continue;
    totalVerts += Math.floor(m.pos.length / 3);
    totalTris += Math.floor(m.indices.length / 3);
  }

  return {
    meshes,
    skeleton: { joints, bones, neckPivot },
    eyeCenterL,
    eyeRadiusXYZ,
    floorY: -436.0,
    crownY: 36.0,
    totalVerts,
    totalTris,
  };
}

/**
 * Packs the complete silhouette-measured Urban Explorer character directly into
 * a self-contained Arcane-Base-V2-TexturedMesh JSON aligned flush at Studio ground Y = -412.0!
 */
export function packUrbanExplorerToStudioJSON(
  char: UrbanExplorerCharacterResult,
  sourceFile = 'exploradora_urbana_0_3d.json',
  eyeTextureDataUri: string | null = null
): PackedMeshJSON {
  const targetFloorY = -412.0;
  const targetHeight = 516.0;
  const normScale = targetHeight / Math.max(120, char.crownY - char.floorY);
  const scaleInt = 10;
  const uvScale = 10000;

  const outV: number[] = [];
  const outUV: number[] = [];
  const outVC: number[] = [];
  const outF: number[] = [];
  const textures: PackedTextureEntry[] = [];
  const materials: PackedMaterialEntry[] = [];
  const groups: PackedMaterialGroup[] = [];

  const pushCoord = (x: number, y: number, z: number) => {
    outV.push(
      Math.round(x * normScale * scaleInt),
      Math.round((targetFloorY + (y - char.floorY) * normScale) * scaleInt),
      Math.round(z * normScale * scaleInt)
    );
  };
  const b255 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  const matDefs: Record<UrbanExplorerSubMesh['materialKind'], PackedMaterialEntry> = {
    skin: {
      name: 'UrbanSkin',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.66,
      metalnessFactor: 0.0,
    },
    hair: {
      name: 'UrbanBobHair',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.42,
      metalnessFactor: 0.05,
    },
    fabric: {
      name: 'UrbanFabric',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.82,
      metalnessFactor: 0.02,
    },
    leather: {
      name: 'UrbanLeather',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.58,
      metalnessFactor: 0.06,
    },
    metal: {
      name: 'UrbanMetal',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.24,
      metalnessFactor: 0.82,
    },
    eyeFeature: {
      name: 'UrbanFaceFeatures',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.5,
      metalnessFactor: 0.0,
      unlit: true,
    },
  };

  for (const m of char.meshes) {
    if (!m.visible || m.indices.length < 3) continue;
    const matIdx = materials.length;
    materials.push({ ...matDefs[m.materialKind], name: m.id });
    const startTri = Math.floor(outF.length / 3);
    const baseV = Math.floor(outV.length / 3);
    const vCount = Math.floor(m.pos.length / 3);
    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      pushCoord(m.pos[i3], m.pos[i3 + 1], m.pos[i3 + 2]);
      outUV.push(0, 0);
      outVC.push(b255(m.colors[i3]), b255(m.colors[i3 + 1]), b255(m.colors[i3 + 2]));
    }
    for (let i = 0; i < m.indices.length; i++) {
      outF.push(baseV + m.indices[i]);
    }
    groups.push({
      startTri,
      triCount: Math.floor(outF.length / 3) - startTri,
      materialIndex: matIdx,
      name: m.id,
    });
  }

  // Add realistic eyeballs
  let eyeTexIdx = -1;
  if (eyeTextureDataUri) {
    textures.push({ mimeType: 'image/png', dataUri: eyeTextureDataUri, magFilter: 9729 });
    eyeTexIdx = textures.length - 1;
  }
  const eyeMatIdx = materials.length;
  materials.push({
    name: 'UrbanEyes',
    baseColorFactor: [1, 1, 1, 1],
    textureIndex: eyeTexIdx,
    alphaMode: 'OPAQUE',
    alphaCutoff: 0.5,
    doubleSided: false,
    roughnessFactor: 0.12,
    metalnessFactor: 0.0,
  });
  const eyeStartTri = Math.floor(outF.length / 3);
  const [ex, ey, ez] = char.eyeCenterL;
  const [erx, ery, erz] = char.eyeRadiusXYZ;
  for (const sgn of [1, -1]) {
    const segsU = 16;
    const segsV = 12;
    const baseV = Math.floor(outV.length / 3);
    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      const phi = v * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let iu = 0; iu <= segsU; iu++) {
        const u = iu / segsU;
        const theta = u * Math.PI * 2 - Math.PI * 0.5;
        const nx = -Math.cos(theta) * sinP;
        const ny = cosP;
        const nz = Math.sin(theta) * sinP;
        pushCoord(sgn * ex + nx * erx, ey + ny * ery, ez + nz * erz);
        outUV.push(Math.round(u * uvScale), Math.round((1 - v) * uvScale));
        if (eyeTexIdx >= 0) {
          outVC.push(255, 255, 255);
        } else {
          let r = 248, g = 248, b = 250;
          if (nz > 0.58) {
            const dist = Math.hypot(nx / 0.36, ny / 0.38);
            if (dist < 1.0) {
              if (dist > 0.85) { r = 38; g = 28; b = 24; }
              else if (dist < 0.38) { r = 22; g = 18; b = 18; }
              else { r = 112; g = 74; b = 46; }
            }
          }
          outVC.push(r, g, b);
        }
      }
    }
    const stride = segsU + 1;
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = baseV + iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        outF.push(a, c, b, b, c, d);
      }
    }
  }
  groups.push({
    startTri: eyeStartTri,
    triCount: Math.floor(outF.length / 3) - eyeStartTri,
    materialIndex: eyeMatIdx,
    name: 'UrbanEyes',
  });

  return {
    sourceFile,
    format: 'Arcane-Base-V2-TexturedMesh',
    mirrored: false,
    scale: scaleInt,
    uvScale,
    vertexCount: Math.floor(outV.length / 3),
    triangleCount: Math.floor(outF.length / 3),
    v: outV,
    f: outF,
    uv: outUV,
    vc: outVC,
    textures,
    materials,
    groups,
  };
}
