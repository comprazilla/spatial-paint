import {
  applyPelvisTransform3D,
  applySpineTransform3D,
  clamp,
  computeArmChoreoKinematics,
  computeJumpKinematics,
  computeJumpingJackLegKinematics,
  computeLie2Kinematics,
  computeLieKinematics,
  gauss,
  invertPelvisTransform3D,
  invertSpineTransform3D,
  isArmAction,
  lerp,
  smoothstep,
} from './deform';
import { CHILD_FLOOR_Y, CHILD_STATURE_SCALE } from './meshEngine';
import type {
  ActionType,
  FacePoseState,
  HairLayerState,
  MageOutfitColorId,
  MageOutfitLayerState,
  MeshShell,
  MorphState,
  SkinLayerState,
  Vec3,
} from './types';

export const DEFAULT_MAGE_OUTFIT_LAYER: MageOutfitLayerState = {
  enabled: false,
  color: 'ametista',
  dressEnabled: true,
  capeEnabled: true,
  hatEnabled: true,
  pouchesEnabled: true,
  staffEnabled: true,
  flow: 0.62,
  volume: 0.58,
};

export interface MageOutfitPalette {
  label: string;
  swatch: string;
  fabricLit: [number, number, number];
  fabricMid: [number, number, number];
  fabricDeep: [number, number, number];
  innerNavy: [number, number, number];
  chemiseWhite: [number, number, number];
  chemiseShade: [number, number, number];
  goldTrim: [number, number, number];
  leatherDark: [number, number, number];
  pouchLeather: [number, number, number];
  potionA: [number, number, number];
  potionB: [number, number, number];
  woodBark: [number, number, number];
  woodWarm: [number, number, number];
  crystalCore: [number, number, number];
  crystalEmissive: [number, number, number];
}

export const MAGE_OUTFIT_PALETTES: Record<MageOutfitColorId, MageOutfitPalette> = {
  ametista: {
    label: 'Ametista Real',
    swatch: '#6d3fa8',
    fabricLit: [132, 86, 198],
    fabricMid: [98, 56, 158],
    fabricDeep: [54, 28, 98],
    innerNavy: [34, 42, 92],
    chemiseWhite: [248, 245, 253],
    chemiseShade: [206, 198, 228],
    goldTrim: [232, 186, 92],
    leatherDark: [62, 42, 40],
    pouchLeather: [148, 52, 74],
    potionA: [236, 72, 168],
    potionB: [96, 172, 252],
    woodBark: [112, 74, 52],
    woodWarm: [146, 102, 72],
    crystalCore: [158, 174, 255],
    crystalEmissive: [94, 108, 242],
  },
  astral: {
    label: 'Índigo Astral',
    swatch: '#2c3d82',
    fabricLit: [78, 104, 194],
    fabricMid: [44, 62, 134],
    fabricDeep: [20, 28, 72],
    innerNavy: [18, 22, 54],
    chemiseWhite: [244, 248, 255],
    chemiseShade: [192, 204, 232],
    goldTrim: [236, 198, 112],
    leatherDark: [44, 46, 62],
    pouchLeather: [88, 56, 128],
    potionA: [56, 210, 238],
    potionB: [192, 132, 252],
    woodBark: [96, 70, 56],
    woodWarm: [132, 98, 76],
    crystalCore: [132, 232, 255],
    crystalEmissive: [56, 168, 235],
  },
  carmesi: {
    label: 'Rubi Arcano',
    swatch: '#8b2646',
    fabricLit: [176, 62, 96],
    fabricMid: [134, 34, 64],
    fabricDeep: [74, 16, 36],
    innerNavy: [38, 18, 38],
    chemiseWhite: [252, 244, 246],
    chemiseShade: [224, 194, 204],
    goldTrim: [238, 190, 96],
    leatherDark: [56, 34, 34],
    pouchLeather: [118, 66, 48],
    potionA: [250, 176, 52],
    potionB: [244, 63, 110],
    woodBark: [104, 64, 46],
    woodWarm: [142, 92, 64],
    crystalCore: [255, 172, 204],
    crystalEmissive: [225, 64, 128],
  },
  marfim: {
    label: 'Alvorada',
    swatch: '#dfd6ea',
    fabricLit: [244, 240, 248],
    fabricMid: [216, 206, 232],
    fabricDeep: [152, 136, 178],
    innerNavy: [78, 66, 124],
    chemiseWhite: [255, 253, 255],
    chemiseShade: [222, 214, 236],
    goldTrim: [224, 178, 86],
    leatherDark: [84, 58, 52],
    pouchLeather: [164, 98, 114],
    potionA: [192, 118, 252],
    potionB: [250, 192, 96],
    woodBark: [124, 86, 62],
    woodWarm: [164, 120, 86],
    crystalCore: [196, 184, 255],
    crystalEmissive: [138, 118, 246],
  },
};

export type MagePartName =
  | 'dress'
  | 'petticoat'
  | 'cape'
  | 'hat'
  | 'metal'
  | 'leatherWood'
  | 'crystal';

export interface MagePartBuffer {
  name: MagePartName;
  vertCount: number;
  pos: Float32Array;
  norms: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  innerIndices?: Uint16Array;
  wireIndices: Uint16Array;
  doubleSided: boolean;
  visible: boolean;
}

interface CachedMageBody {
  shell: MeshShell;
  torsoTris: Int32Array;
  shoulderTris: Int32Array;
  usedVerts: Int32Array;
  headVerts: Int32Array;
  headCenterRest: Vec3;
  headTopRest: Vec3;
  headWidthRest: number;
  headDepthRest: number;
  sternumVert: number;
  bustPosVert: number;
  bustNegVert: number;
  backUpperVert: number;
}

export interface MageOutfitShell {
  parts: Record<MagePartName, MagePartBuffer>;
  partOrder: MagePartName[];
  lastColorSig: string;
  _cache: CachedMageBody | null;
  _locX: Float32Array;
  _locY: Float32Array;
  _locZ: Float32Array;
  _yBuckets: number[][];
  _dressSurfR: Float32Array;
  _dressYTop: Float32Array;
  _dressWaistR: Float32Array;
  _dressHipR: Float32Array;
  _capeShoulderY: Float32Array;
  _capeShoulderR: Float32Array;
  _staffBasePos: Float32Array;
  _staffMetalBasePos: Float32Array;
  _staffCrystalBasePos: Float32Array;
  _lastTime: number;
  _lastAnchorY: number;
  _elasticSwayX: number;
  _elasticSwayZ: number;
  _elasticLiftY: number;
  _hatLagYaw: number;
  _lastHeadYaw: number;
}

// Grid dimensions (dense curved silhouette matching clothLayer/shortsLayer quality)
const DRESS_COLS = 52;
const DRESS_ROWS = 24;
const PETTI_COLS = 52;
const PETTI_ROWS = 7;
const CAPE_COLS = 48;
const CAPE_ROWS = 20;
const HAT_COLS = 52;
const HAT_ROWS = 28;
const BELT_COLS = 48;
const BELT_ROWS = 3;

const Y_BAND_MIN = -148;
const Y_BAND_MAX = 96;
const Y_BAND_COUNT = 18;
const Y_BAND_STEP = (Y_BAND_MAX - Y_BAND_MIN) / Y_BAND_COUNT;

// Reusable scratch vectors (zero per-frame allocations)
const _tmp3A: [number, number, number] = [0, 0, 0];
const _tmp3B: [number, number, number] = [0, 0, 0];
const _pouchPos1: Vec3 = [0, 0, 0];
const _pouchPos2: Vec3 = [0, 0, 0];
const _pouchPos3: Vec3 = [0, 0, 0];
const _pouchDir1: Vec3 = [0, 0, 1];
const _pouchDir2: Vec3 = [-1, 0, 0];
const _pouchDir3: Vec3 = [0, 0, 1];

function rotAroundPivotX(
  y: number,
  z: number,
  py: number,
  pz: number,
  ang: number
): [number, number] {
  const dy = y - py;
  const dz = z - pz;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [py + dy * c - dz * s, pz + dy * s + dz * c];
}

function spineCenterZ(y: number): number {
  if (y > 46) return lerp(2.0, -14.0, smoothstep(46, 82, y));
  if (y > -20) return lerp(4.5, 2.0, smoothstep(-20, 46, y));
  return lerp(-9.5, 4.5, smoothstep(-98, -20, y));
}

function setRgb01(arr: Float32Array, idx: number, rgb: [number, number, number], mult = 1.0): void {
  const i3 = idx * 3;
  arr[i3] = clamp((rgb[0] / 255) * mult, 0, 1);
  arr[i3 + 1] = clamp((rgb[1] / 255) * mult, 0, 1);
  arr[i3 + 2] = clamp((rgb[2] / 255) * mult, 0, 1);
}

function mixRgb255(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function buildGridIndices(
  cols: number,
  rows: number,
  closedCols: boolean,
  flipWinding: boolean,
  singleSidedRowsCutoff = -1
): { outer: Uint16Array; inner?: Uint16Array; wire: Uint16Array } {
  const outerList: number[] = [];
  const innerList: number[] = [];
  const wireList: number[] = [];
  const cLimit = closedCols ? cols : cols - 1;

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cLimit; c++) {
      const cNext = closedCols ? (c + 1) % cols : c + 1;
      const a = r * cols + c;
      const b = r * cols + cNext;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + cNext;
      const flipDiag = ((r + c) & 1) === 1;

      const pushTri = (i0: number, i1: number, i2: number) => {
        if (flipWinding) {
          outerList.push(i0, i2, i1);
          if (singleSidedRowsCutoff >= 0 && r >= singleSidedRowsCutoff) innerList.push(i0, i2, i1);
        } else {
          outerList.push(i0, i1, i2);
          if (singleSidedRowsCutoff >= 0 && r >= singleSidedRowsCutoff) innerList.push(i0, i1, i2);
        }
      };

      if (!flipDiag) {
        pushTri(a, b, e);
        pushTri(a, e, d);
        wireList.push(a, b, b, e, e, d, d, a);
      } else {
        pushTri(a, b, d);
        pushTri(b, e, d);
        wireList.push(a, b, b, d, d, a, b, e, e, d);
      }
    }
  }

  return {
    outer: new Uint16Array(outerList),
    inner: singleSidedRowsCutoff >= 0 ? new Uint16Array(innerList) : undefined,
    wire: new Uint16Array(wireList),
  };
}

/** Recomputes smooth vertex normals from `indices` (zero allocation). */
export function recomputePartNormals(part: MagePartBuffer): void {
  const pos = part.pos;
  const norms = part.norms;
  const idx = part.indices;
  norms.fill(0);

  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i] * 3;
    const i1 = idx[i + 1] * 3;
    const i2 = idx[i + 2] * 3;

    const ax = pos[i0];
    const ay = pos[i0 + 1];
    const az = pos[i0 + 2];
    const ux = pos[i1] - ax;
    const uy = pos[i1 + 1] - ay;
    const uz = pos[i1 + 2] - az;
    const vx = pos[i2] - ax;
    const vy = pos[i2 + 1] - ay;
    const vz = pos[i2 + 2] - az;

    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    norms[i0] += nx;
    norms[i0 + 1] += ny;
    norms[i0 + 2] += nz;
    norms[i1] += nx;
    norms[i1 + 1] += ny;
    norms[i1 + 2] += nz;
    norms[i2] += nx;
    norms[i2 + 1] += ny;
    norms[i2 + 2] += nz;
  }

  const V = part.vertCount;
  for (let i = 0; i < V; i++) {
    const i3 = i * 3;
    const l = Math.hypot(norms[i3], norms[i3 + 1], norms[i3 + 2]) || 1;
    norms[i3] /= l;
    norms[i3 + 1] /= l;
    norms[i3 + 2] /= l;
  }
}

/** Helper builder to pack small sculptural sub-parts (pouches, buckles, star studs, wings, crystal, wood vines). */
class SubMeshCollector {
  positions: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];
  wireIndices: number[] = [];
  tags: number[] = []; // custom integer material/color tag per vertex

  addVertex(x: number, y: number, z: number, u: number, v: number, tag: number): number {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.uvs.push(u, v);
    this.tags.push(tag);
    return idx;
  }

  addTri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
    this.wireIndices.push(a, b, b, c, c, a);
  }

  addQuad(a: number, b: number, c: number, d: number, flipDiag = false): void {
    if (!flipDiag) {
      this.indices.push(a, b, c, a, c, d);
    } else {
      this.indices.push(a, b, d, b, c, d);
    }
    this.wireIndices.push(a, b, b, c, c, d, d, a);
  }

  /** Appends an extruded 3D prism/gem/beveled shape from a 2D polygon on local XY with front/back Z peak */
  addFacetedDiamond(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    depth: number,
    tag: number
  ): number {
    const start = this.positions.length / 3;
    const vF = this.addVertex(cx, cy, cz + depth, 0.5, 0.5, tag);
    const vB = this.addVertex(cx, cy, cz - depth * 0.45, 0.5, 0.5, tag);
    const vT = this.addVertex(cx, cy + ry, cz, 0.5, 0, tag);
    const vR = this.addVertex(cx + rx, cy, cz, 1, 0.5, tag);
    const vD = this.addVertex(cx, cy - ry, cz, 0.5, 1, tag);
    const vL = this.addVertex(cx - rx, cy, cz, 0, 0.5, tag);
    this.addTri(vF, vR, vT);
    this.addTri(vF, vD, vR);
    this.addTri(vF, vL, vD);
    this.addTri(vF, vT, vL);
    this.addTri(vB, vT, vR);
    this.addTri(vB, vR, vD);
    this.addTri(vB, vD, vL);
    this.addTri(vB, vL, vT);
    return start;
  }

  /** Appends a tube along a 3D spine curve `pts` with per-point radius `radii` */
  addTube(
    pts: Array<[number, number, number]>,
    radii: number[],
    radialSegs: number,
    tag: number,
    closeCaps = true
  ): number {
    const start = this.positions.length / 3;
    const n = pts.length;
    if (n < 2) return start;

    let prevNx = 1;
    let prevNy = 0;
    let prevNz = 0;

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(n - 1, i + 1)];
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      // Parallel transport normal
      let dot = prevNx * tx + prevNy * ty + prevNz * tz;
      if (Math.abs(dot) > 0.94) {
        const ax = Math.abs(tx) < 0.7 ? 1 : 0;
        const ay = ax === 0 ? 1 : 0;
        prevNx = ay * tz;
        prevNy = -ax * tz;
        prevNz = ax * ty - ay * tx;
        const pl = Math.hypot(prevNx, prevNy, prevNz) || 1;
        prevNx /= pl;
        prevNy /= pl;
        prevNz /= pl;
        dot = prevNx * tx + prevNy * ty + prevNz * tz;
      }
      let nx = prevNx - tx * dot;
      let ny = prevNy - ty * dot;
      let nz = prevNz - tz * dot;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      prevNx = nx;
      prevNy = ny;
      prevNz = nz;

      const bx = ty * nz - tz * ny;
      const by = tz * nx - tx * nz;
      const bz = tx * ny - ty * nx;
      const rad = radii[i];
      const vCoord = i / (n - 1);

      for (let j = 0; j < radialSegs; j++) {
        const a = (j / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this.addVertex(
          p[0] + (nx * ca + bx * sa) * rad,
          p[1] + (ny * ca + by * sa) * rad,
          p[2] + (nz * ca + bz * sa) * rad,
          j / radialSegs,
          vCoord,
          tag
        );
      }
    }

    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const jn = (j + 1) % radialSegs;
        const a = start + i * radialSegs + j;
        const b = start + i * radialSegs + jn;
        const c = start + (i + 1) * radialSegs + jn;
        const d = start + (i + 1) * radialSegs + j;
        this.addQuad(a, b, c, d, ((i + j) & 1) === 1);
      }
    }

    if (closeCaps) {
      const capStart = this.addVertex(pts[0][0], pts[0][1], pts[0][2], 0.5, 0, tag);
      for (let j = 0; j < radialSegs; j++) {
        const jn = (j + 1) % radialSegs;
        this.addTri(capStart, start + jn, start + j);
      }
      const lastRow = start + (n - 1) * radialSegs;
      const capEnd = this.addVertex(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2], 0.5, 1, tag);
      for (let j = 0; j < radialSegs; j++) {
        const jn = (j + 1) % radialSegs;
        this.addTri(capEnd, lastRow + j, lastRow + jn);
      }
    }

    return start;
  }

  /** Builds a plump round potion flask or gathered pouch at local origin (0,0,0), hanging along -Y */
  addRoundPotionItem(
    radius: number,
    isGlassFlask: boolean,
    bodyTag: number,
    collarTag: number,
    corkTag: number,
    onlyGlassBody: boolean
  ): { start: number; count: number } {
    const start = this.positions.length / 3;
    const segs = 14;
    const rings = 11;

    if (onlyGlassBody) {
      // Plump bulbous crystal/glass potion body + subtle meniscus neck
      for (let r = 0; r < rings; r++) {
        const t = r / (rings - 1); // 0 = bottom (-radius*1.9) -> 1 = bottle shoulder
        const ang = lerp(-Math.PI * 0.48, Math.PI * 0.44, t);
        const radScale = t > 0.86 ? lerp(Math.cos(ang), 0.36, (t - 0.86) / 0.14) : Math.cos(ang);
        const rad = Math.max(0.28, radius * radScale);
        const y = -radius * 1.32 + Math.sin(ang) * radius * 0.96 + (t > 0.86 ? (t - 0.86) * radius * 2.2 : 0);
        // Slightly squashed back-to-front so it sits cleanly against the skirt
        const zSquash = 0.86;
        for (let j = 0; j < segs; j++) {
          const theta = (j / segs) * Math.PI * 2;
          this.addVertex(Math.cos(theta) * rad, y, Math.sin(theta) * rad * zSquash, j / segs, t, bodyTag);
        }
      }
      for (let r = 0; r < rings - 1; r++) {
        for (let j = 0; j < segs; j++) {
          const jn = (j + 1) % segs;
          const a = start + r * segs + j;
          const b = start + r * segs + jn;
          const c = start + (r + 1) * segs + jn;
          const d = start + (r + 1) * segs + j;
          this.addQuad(a, d, c, b, ((r + j) & 1) === 1);
        }
      }
      const vBot = this.addVertex(0, -radius * 2.30, 0, 0.5, 0, bodyTag);
      const vTop = this.addVertex(0, -radius * 0.08, 0, 0.5, 1, bodyTag);
      for (let j = 0; j < segs; j++) {
        const jn = (j + 1) % segs;
        this.addTri(vBot, start + j, start + jn);
        const topRow = start + (rings - 1) * segs;
        this.addTri(vTop, topRow + jn, topRow + j);
      }
    } else {
      // Leather strap loop + collar / gathered bag / cork stopper
      // Belt attachment strap at top (y = +3.5..-1.5)
      const strapPts: Array<[number, number, number]> = [
        [0, 5.2, -1.6],
        [0, 2.2, 0.8],
        [0, -1.4, 0.6],
      ];
      this.addTube(strapPts, [1.9, 1.85, 2.1], 6, collarTag, true);

      if (isGlassFlask) {
        // Cork stopper + leather neck wrap (glass belly lives in crystal mesh!)
        const corkPts: Array<[number, number, number]> = [
          [0, 1.4, 0],
          [0, -1.8, 0],
          [0, -4.0, 0],
        ];
        this.addTube(corkPts, [radius * 0.34, radius * 0.28, radius * 0.31], 8, corkTag, true);
        // Leather cradle ring around neck
        this.addTube(
          [
            [0, -2.5, 0],
            [0, -4.6, 0],
          ],
          [radius * 0.44, radius * 0.46],
          10,
          collarTag,
          true
        );
      } else {
        // Plump round gathered leather alchemist pouch (pouch body + gathered neck ruffle)
        const pStart = this.positions.length / 3;
        for (let r = 0; r < rings; r++) {
          const t = r / (rings - 1);
          let rad = 1;
          let y = 0;
          if (t < 0.72) {
            const st = t / 0.72;
            const ang = lerp(-Math.PI * 0.46, Math.PI * 0.42, st);
            rad = Math.max(0.35, radius * Math.cos(ang));
            y = -radius * 1.38 + Math.sin(ang) * radius * 0.96;
          } else if (t < 0.85) {
            // Cinched drawstring waist
            rad = radius * 0.38;
            y = -radius * 0.34;
          } else {
            // Flared gathered leather top crown
            const ft = (t - 0.85) / 0.15;
            rad = radius * lerp(0.40, 0.62, ft);
            y = lerp(-radius * 0.32, radius * 0.08, ft);
          }
          for (let j = 0; j < segs; j++) {
            const theta = (j / segs) * Math.PI * 2;
            const gather = 1 + (t > 0.68 ? Math.sin(theta * 7) * 0.12 : Math.cos(theta * 5) * 0.035);
            this.addVertex(
              Math.cos(theta) * rad * gather,
              y,
              Math.sin(theta) * rad * gather * 0.85,
              j / segs,
              t,
              bodyTag
            );
          }
        }
        for (let r = 0; r < rings - 1; r++) {
          for (let j = 0; j < segs; j++) {
            const jn = (j + 1) % segs;
            const a = pStart + r * segs + j;
            const b = pStart + r * segs + jn;
            const c = pStart + (r + 1) * segs + jn;
            const d = pStart + (r + 1) * segs + j;
            this.addQuad(a, d, c, b, ((r + j) & 1) === 1);
          }
        }
        const vBot = this.addVertex(0, -radius * 2.34, 0, 0.5, 0, bodyTag);
        const vTop = this.addVertex(0, radius * 0.08, 0, 0.5, 1, bodyTag);
        for (let j = 0; j < segs; j++) {
          const jn = (j + 1) % segs;
          this.addTri(vBot, pStart + j, pStart + jn);
          const topRow = pStart + (rings - 1) * segs;
          this.addTri(vTop, topRow + jn, topRow + j);
        }
      }
    }

    const end = this.positions.length / 3;
    return { start, count: end - start };
  }

  toPartBuffer(
    name: MagePartName,
    colorForTag: (tag: number) => [number, number, number],
    doubleSided: boolean
  ): MagePartBuffer {
    const V = this.positions.length / 3;
    const colors = new Float32Array(V * 3);
    for (let i = 0; i < V; i++) {
      setRgb01(colors, i, colorForTag(this.tags[i]));
    }
    return {
      name,
      vertCount: V,
      pos: new Float32Array(this.positions),
      norms: new Float32Array(V * 3),
      colors,
      uvs: new Float32Array(this.uvs),
      indices: new Uint16Array(this.indices),
      wireIndices: new Uint16Array(this.wireIndices),
      doubleSided,
      visible: true,
    };
  }
}

/** Builds the gnarled twisted wooden shaft + heart vine frame, twin golden wings & faceted crystal heart in local space (grip = 0,0,0). */
function buildStaticStaffGeometry(pal: MageOutfitPalette): {
  wood: { pos: Float32Array; uvs: Float32Array; indices: Uint16Array; wireIndices: Uint16Array; tags: number[] };
  gold: { pos: Float32Array; uvs: Float32Array; indices: Uint16Array; wireIndices: Uint16Array; tags: number[] };
  crystal: { pos: Float32Array; uvs: Float32Array; indices: Uint16Array; wireIndices: Uint16Array; tags: number[] };
} {
  const woodCol = new SubMeshCollector();
  const goldCol = new SubMeshCollector();
  const crysCol = new SubMeshCollector();

  // 1. Twin intertwined twisted wooden strands running from floor-kissing base (-324) up to heart collar (+164)
  const shaftSteps = 44;
  const strandA: Array<[number, number, number]> = [];
  const strandB: Array<[number, number, number]> = [];
  const radA: number[] = [];
  const radB: number[] = [];

  for (let i = 0; i < shaftSteps; i++) {
    const t = i / (shaftSteps - 1);
    const y = lerp(-324, 164, t);
    const twistAngle = t * Math.PI * 2 * 5.0;
    // Slight organic gnarl bend along shaft
    const bendX = Math.sin(t * Math.PI * 2.1) * 2.8 * Math.sin(t * Math.PI);
    const bendZ = Math.cos(t * Math.PI * 1.7) * 1.8 * Math.sin(t * Math.PI);
    // Strands merge softly right at the hand grip (y ~ 0) and flare slightly at collar (+164)
    const gripPinch = 1 - gauss(y, 0, 26) * 0.62;
    const sep = lerp(1.05, 3.35, Math.pow(t, 0.72)) * gripPinch;
    const rMain = lerp(2.15, 3.45, Math.pow(t, 0.55));
    const rSec = lerp(1.55, 2.85, Math.pow(t, 0.65));

    strandA.push([
      bendX + Math.cos(twistAngle) * sep,
      y,
      bendZ + Math.sin(twistAngle) * sep,
    ]);
    strandB.push([
      bendX - Math.cos(twistAngle) * sep,
      y,
      bendZ - Math.sin(twistAngle) * sep,
    ]);
    radA.push(rMain);
    radB.push(rSec);
  }
  woodCol.addTube(strandA, radA, 8, 1, true);
  woodCol.addTube(strandB, radB, 8, 2, true);

  // 2. Heart-shaped wooden vine loop (+162 .. +244) with expressive spiral scroll at top
  const heartRight: Array<[number, number, number]> = [
    [1.8, 162, 0.4],
    [14.5, 174, 1.2],
    [26.5, 192, 0.8],
    [25.5, 211, -0.5],
    [15.2, 221, -0.8],
    [3.5, 215, -0.2],
    [-2.5, 224, 0.4],
    [-9.5, 238, 0.8],
    [-19.5, 244, 0.5],
    [-25.5, 236, 0.2],
    [-21.0, 228, 0.0],
  ];
  const radHR = [3.1, 2.9, 2.75, 2.6, 2.45, 2.25, 2.1, 1.9, 1.65, 1.35, 0.95];
  woodCol.addTube(heartRight, radHR, 8, 1, true);

  const heartLeft: Array<[number, number, number]> = [
    [-1.8, 162, -0.4],
    [-14.8, 174, -1.0],
    [-26.8, 192, -0.5],
    [-25.0, 212, 0.6],
    [-14.2, 221, 0.8],
    [-3.0, 213, 0.3],
    [2.5, 206, 0.0],
  ];
  const radHL = [3.0, 2.8, 2.65, 2.5, 2.3, 2.0, 1.45];
  woodCol.addTube(heartLeft, radHL, 8, 2, true);

  // 3. Twin Golden Feathered Wings on the outer flanks of the heart loop
  const addWingBlade = (sideSign: number, baseY: number, spanX: number, liftY: number, thick: number) => {
    const base: [number, number, number] = [sideSign * 22.0, baseY, 0];
    const mid: [number, number, number] = [sideSign * (22.0 + spanX * 0.52), baseY + liftY * 0.42, -1.2];
    const tip: [number, number, number] = [sideSign * (22.0 + spanX), baseY + liftY, -2.4];
    const pts = [base, mid, tip];
    // Flattened diamond-cross-section feather blade
    const s = goldCol.positions.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const w = i === 0 ? thick * 0.85 : i === 1 ? thick : 0.45;
      const d = i === 2 ? 0.35 : 1.6;
      goldCol.addVertex(p[0], p[1] + w, p[2], i / 2, 0, 10);
      goldCol.addVertex(p[0], p[1], p[2] + d, i / 2, 0.5, 10);
      goldCol.addVertex(p[0], p[1] - w, p[2], i / 2, 1, 10);
      goldCol.addVertex(p[0], p[1], p[2] - d, i / 2, 0.5, 10);
    }
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 4; j++) {
        const jn = (j + 1) % 4;
        const a = s + i * 4 + j;
        const b = s + i * 4 + jn;
        const c = s + (i + 1) * 4 + jn;
        const d = s + (i + 1) * 4 + j;
        if (sideSign > 0) {
          goldCol.addQuad(a, b, c, d);
        } else {
          goldCol.addQuad(a, d, c, b);
        }
      }
    }
    const tipPt = goldCol.addVertex(tip[0] + sideSign * 2.5, tip[1] + 1.2, tip[2], 1, 0.5, 10);
    const r2 = s + 8;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      if (sideSign > 0) {
        goldCol.addTri(tipPt, r2 + j, r2 + jn);
      } else {
        goldCol.addTri(tipPt, r2 + jn, r2 + j);
      }
    }
  };
  for (const sideSign of [-1, 1]) {
    addWingBlade(sideSign, 186, 26, 22, 4.4);
    addWingBlade(sideSign, 180, 21, 10, 3.6);
    addWingBlade(sideSign, 174, 15, 1, 2.8);
    // Gold wing socket clasp
    goldCol.addFacetedDiamond(sideSign * 23.0, 182, 0.4, 3.2, 4.2, 2.6, 10);
  }

  // 4. Faceted Luminous Crystal Heart suspended at (0, 195, 0)
  const hCx = 0;
  const hCy = 195;
  const heartProfile: Array<[number, number]> = [
    [0, -14.5], // bottom point
    [10.2, -4.5],
    [13.4, 4.2],
    [9.8, 10.6],
    [3.8, 10.2],
    [0, 5.4], // center cleft
    [-3.8, 10.2],
    [-9.8, 10.6],
    [-13.4, 4.2],
    [-10.2, -4.5],
  ];
  const nRim = heartProfile.length;
  const cFront = crysCol.addVertex(hCx, hCy + 1.0, 6.8, 0.5, 0.5, 20);
  const cBack = crysCol.addVertex(hCx, hCy + 1.0, -6.8, 0.5, 0.5, 20);
  const rimF: number[] = [];
  const rimB: number[] = [];
  for (let i = 0; i < nRim; i++) {
    const [px, py] = heartProfile[i];
    rimF.push(crysCol.addVertex(hCx + px, hCy + py, 1.8, i / nRim, 0.25, 20));
    rimB.push(crysCol.addVertex(hCx + px, hCy + py, -1.8, i / nRim, 0.75, 20));
  }
  for (let i = 0; i < nRim; i++) {
    const inx = (i + 1) % nRim;
    crysCol.addTri(cFront, rimF[i], rimF[inx]);
    crysCol.addTri(cBack, rimB[inx], rimB[i]);
    crysCol.addQuad(rimF[i], rimB[i], rimB[inx], rimF[inx]);
  }

  void pal;
  return {
    wood: {
      pos: new Float32Array(woodCol.positions),
      uvs: new Float32Array(woodCol.uvs),
      indices: new Uint16Array(woodCol.indices),
      wireIndices: new Uint16Array(woodCol.wireIndices),
      tags: woodCol.tags,
    },
    gold: {
      pos: new Float32Array(goldCol.positions),
      uvs: new Float32Array(goldCol.uvs),
      indices: new Uint16Array(goldCol.indices),
      wireIndices: new Uint16Array(goldCol.wireIndices),
      tags: goldCol.tags,
    },
    crystal: {
      pos: new Float32Array(crysCol.positions),
      uvs: new Float32Array(crysCol.uvs),
      indices: new Uint16Array(crysCol.indices),
      wireIndices: new Uint16Array(crysCol.wireIndices),
      tags: crysCol.tags,
    },
  };
}

function makeEmptyBuffer(
  name: MagePartName,
  vertCount: number,
  uvs: Float32Array,
  indices: Uint16Array,
  wireIndices: Uint16Array,
  doubleSided: boolean,
  innerIndices?: Uint16Array
): MagePartBuffer {
  return {
    name,
    vertCount,
    pos: new Float32Array(vertCount * 3),
    norms: new Float32Array(vertCount * 3),
    colors: new Float32Array(vertCount * 3),
    uvs,
    indices,
    innerIndices,
    wireIndices,
    doubleSided,
    visible: true,
  };
}

function applyPaletteColors(shell: MageOutfitShell, colorId: MageOutfitColorId): void {
  if (shell.lastColorSig === colorId) return;
  shell.lastColorSig = colorId;
  const pal = MAGE_OUTFIT_PALETTES[colorId] || MAGE_OUTFIT_PALETTES.ametista;

  // 1. Dress Colors (Chemise White bust + Violet Corset + Gold Piping + Pleated Skirt + Gold Scalloped Hem & Leaves)
  const dCol = shell.parts.dress.colors;
  for (let r = 0; r < DRESS_ROWS; r++) {
    const v = r / (DRESS_ROWS - 1);
    for (let c = 0; c < DRESS_COLS; c++) {
      const idx = r * DRESS_COLS + c;
      const theta = (c / DRESS_COLS) * Math.PI * 2;
      let a = theta > Math.PI ? theta - Math.PI * 2 : theta;
      const absA = Math.abs(a);

      // Chemise upper bust & neckline ruffle (rows 0..2, wider in front sweetheart)
      const isChemiseRow = r <= 1 || (r === 2 && absA < 0.72);
      if (isChemiseRow) {
        const shade = r === 0 ? 1.0 : 0.94;
        setRgb01(dCol, idx, pal.chemiseWhite, shade);
        continue;
      }

      // Base violet fabric with vertical pleat shading on skirt
      const pleatShade = r >= 9 ? 0.92 + Math.cos(theta * 10) * 0.08 : 0.96;
      let baseRgb =
        r < 9
          ? mixRgb255(pal.fabricMid, pal.fabricDeep, 0.22)
          : mixRgb255(pal.fabricMid, pal.fabricLit, 0.35 + (r - 9) * 0.03);

      // Gold corset princess seams & sweetheart collar piping
      const isBustPiping = r === 2 || (r === 3 && absA < 0.76);
      const isPrincessSeam =
        r >= 3 && r <= 8 && (Math.abs(absA - 0.34) < 0.075 || Math.abs(absA - 0.85) < 0.075);
      const isWaistPiping = r === 9;

      // Gold scalloped hem trim & golden petal motifs at pleat peaks
      const pleatCrest = Math.pow(Math.max(0, Math.cos(theta * 10)), 2.5);
      const isHemTrim = r >= DRESS_ROWS - 2 || (r === DRESS_ROWS - 3 && pleatCrest > 0.45);
      const isLeafMotif = r >= DRESS_ROWS - 5 && r <= DRESS_ROWS - 3 && pleatCrest > 0.72;

      const goldMix = isHemTrim
        ? 0.95
        : isLeafMotif || isBustPiping || isWaistPiping
        ? 0.88
        : isPrincessSeam
        ? 0.82
        : 0;

      if (goldMix > 0) {
        baseRgb = mixRgb255(baseRgb, pal.goldTrim, goldMix);
      }

      setRgb01(dCol, idx, baseRgb, pleatShade);
    }
  }

  // 2. Petticoat Colors (Snowy ruffled white with subtle lavender tuck shade at top)
  const pCol = shell.parts.petticoat.colors;
  for (let r = 0; r < PETTI_ROWS; r++) {
    const t = r / (PETTI_ROWS - 1);
    for (let c = 0; c < PETTI_COLS; c++) {
      const idx = r * PETTI_COLS + c;
      const theta = (c / PETTI_COLS) * Math.PI * 2;
      const ruffle = Math.cos(theta * 18) * 0.05;
      const rgb = mixRgb255(pal.chemiseShade, pal.chemiseWhite, smoothstep(0.0, 0.55, t) + ruffle);
      setRgb01(pCol, idx, rgb);
    }
  }

  // 3. Cape & Open Shoulder Capelet Colors (Clean royal fabric + crisp narrow gold trim edges)
  const cCol = shell.parts.cape.colors;
  for (let r = 0; r < CAPE_ROWS; r++) {
    const tDown = r >= 3 ? (r - 3) / (CAPE_ROWS - 4) : 0;
    for (let c = 0; c < CAPE_COLS; c++) {
      const idx = r * CAPE_COLS + c;
      const u = c / (CAPE_COLS - 1); // 0 = front-right lapel -> 0.5 = center back -> 1 = front-left lapel
      const edgeDist = Math.min(u, 1 - u);
      const isCollarRim = r === 0;
      const isCapeHem = r === CAPE_ROWS - 1;
      const isLapelEdge = c === 0 || c === CAPE_COLS - 1 || (r <= 5 && edgeDist < 0.025);
      const isYokeStitch = r === 7 && edgeDist > 0.08;

      const baseRgb =
        r <= 3
          ? mixRgb255(pal.fabricMid, pal.fabricLit, 0.22)
          : mixRgb255(pal.fabricLit, pal.fabricDeep, Math.pow(tDown, 0.85) * 0.55);
      const pleatShade = r >= 6 ? 0.92 + Math.sin(u * Math.PI * 10) * 0.07 : 0.98;
      let finalRgb = baseRgb;
      if (isCollarRim || isCapeHem || isLapelEdge) {
        finalRgb = mixRgb255(baseRgb, pal.goldTrim, 0.92);
      } else if (isYokeStitch) {
        finalRgb = mixRgb255(baseRgb, pal.goldTrim, 0.42);
      }
      setRgb01(cCol, idx, finalRgb, pleatShade);
    }
  }

  // 4. Malleable Crumpled Witch Hat Colors (Navy Underside + Gold Edge + Royal Violet Top + Two-Tone Hatband + Crumpled Crown)
  const hCol = shell.parts.hat.colors;
  for (let r = 0; r < HAT_ROWS; r++) {
    for (let c = 0; c < HAT_COLS; c++) {
      const idx = r * HAT_COLS + c;
      const theta = (c / HAT_COLS) * Math.PI * 2;
      let rgb: [number, number, number];
      let mult = 1.0;

      if (r <= 4) {
        // Dark midnight-navy brim underside
        rgb = r <= 1 ? mixRgb255(pal.innerNavy, pal.goldTrim, r === 0 ? 0.92 : 0.35) : pal.innerNavy;
      } else if (r === 5) {
        // Gold outer brim piping lip
        rgb = pal.goldTrim;
      } else if (r <= 10) {
        // Upper sweeping violet brim
        const brimT = (r - 6) / 4;
        rgb = mixRgb255(pal.fabricLit, pal.fabricMid, brimT * 0.65);
        if (r === 6) rgb = mixRgb255(rgb, pal.goldTrim, 0.68);
      } else if (r <= 13) {
        // Two-tone layered hatband (lower violet ribbon, upper navy band + gold borders)
        rgb = r === 11 ? pal.fabricLit : r === 12 ? pal.innerNavy : mixRgb255(pal.innerNavy, pal.goldTrim, 0.72);
      } else {
        // Crumpled crooked crown with subtle fold darkening inside pinch creases
        const s = (r - 14) / (HAT_ROWS - 15);
        const creaseShade = 1.0 - 0.14 * Math.pow(Math.sin(s * Math.PI * 2.5 + Math.cos(theta) * 0.4), 2);
        rgb = mixRgb255(pal.fabricMid, pal.fabricDeep, s * 0.48);
        mult = creaseShade;
      }
      setRgb01(hCol, idx, rgb, mult);
    }
  }
}

export function createMageOutfitShell(): MageOutfitShell {
  // 1. Dress (52 x 24, closed radial loop; upper bodice r < 9 single-sided, skirt r >= 9 double-sided)
  const dressIdx = buildGridIndices(DRESS_COLS, DRESS_ROWS, true, true, 9);
  const dressUvs = new Float32Array(DRESS_COLS * DRESS_ROWS * 2);
  for (let r = 0; r < DRESS_ROWS; r++) {
    for (let c = 0; c < DRESS_COLS; c++) {
      const i = r * DRESS_COLS + c;
      dressUvs[i * 2] = c / DRESS_COLS;
      dressUvs[i * 2 + 1] = r / (DRESS_ROWS - 1);
    }
  }
  const dressBuf = makeEmptyBuffer(
    'dress',
    DRESS_COLS * DRESS_ROWS,
    dressUvs,
    dressIdx.outer,
    dressIdx.wire,
    true,
    dressIdx.inner
  );

  // 2. White Ruffled Petticoat (52 x 7, closed radial loop, double-sided)
  const pettiIdx = buildGridIndices(PETTI_COLS, PETTI_ROWS, true, true, 0);
  const pettiUvs = new Float32Array(PETTI_COLS * PETTI_ROWS * 2);
  for (let r = 0; r < PETTI_ROWS; r++) {
    for (let c = 0; c < PETTI_COLS; c++) {
      const i = r * PETTI_COLS + c;
      pettiUvs[i * 2] = c / PETTI_COLS;
      pettiUvs[i * 2 + 1] = r / (PETTI_ROWS - 1);
    }
  }
  const pettiBuf = makeEmptyBuffer(
    'petticoat',
    PETTI_COLS * PETTI_ROWS,
    pettiUvs,
    pettiIdx.outer,
    pettiIdx.wire,
    true,
    pettiIdx.inner
  );

  // 3. Cape + Semi-Rigid Ombreira + High Collar (48 x 20 open arc around front clasp, double-sided)
  const capeIdx = buildGridIndices(CAPE_COLS, CAPE_ROWS, false, true, 0);
  const capeUvs = new Float32Array(CAPE_COLS * CAPE_ROWS * 2);
  for (let r = 0; r < CAPE_ROWS; r++) {
    for (let c = 0; c < CAPE_COLS; c++) {
      const i = r * CAPE_COLS + c;
      capeUvs[i * 2] = c / (CAPE_COLS - 1);
      capeUvs[i * 2 + 1] = r / (CAPE_ROWS - 1);
    }
  }
  const capeBuf = makeEmptyBuffer(
    'cape',
    CAPE_COLS * CAPE_ROWS,
    capeUvs,
    capeIdx.outer,
    capeIdx.wire,
    true,
    capeIdx.inner
  );

  // 4. Crumpled Witch Hat (52 x 28 closed loop from inner underside brim -> brim edge -> top -> crown -> tip)
  const hatIdx = buildGridIndices(HAT_COLS, HAT_ROWS, true, false, -1);
  const hatUvs = new Float32Array(HAT_COLS * HAT_ROWS * 2);
  for (let r = 0; r < HAT_ROWS; r++) {
    for (let c = 0; c < HAT_COLS; c++) {
      const i = r * HAT_COLS + c;
      hatUvs[i * 2] = c / HAT_COLS;
      hatUvs[i * 2 + 1] = r / (HAT_ROWS - 1);
    }
  }
  // Close crown tip pole cap cleanly
  const hatVCount = HAT_COLS * HAT_ROWS + 1;
  const hatUvsWithTip = new Float32Array(hatVCount * 2);
  hatUvsWithTip.set(hatUvs);
  hatUvsWithTip[HAT_COLS * HAT_ROWS * 2] = 0.5;
  hatUvsWithTip[HAT_COLS * HAT_ROWS * 2 + 1] = 1.0;
  const tipPole = HAT_COLS * HAT_ROWS;
  const lastHatRow = (HAT_ROWS - 1) * HAT_COLS;
  const hatOuterList = Array.from(hatIdx.outer);
  for (let c = 0; c < HAT_COLS; c++) {
    const cn = (c + 1) % HAT_COLS;
    hatOuterList.push(tipPole, lastHatRow + c, lastHatRow + cn);
  }
  const hatBuf = makeEmptyBuffer(
    'hat',
    hatVCount,
    hatUvsWithTip,
    new Uint16Array(hatOuterList),
    hatIdx.wire,
    false
  );

  // 5-7. Pre-build template sub-meshes for Metal, Leather/Wood, and Crystal/Potions
  const pal = MAGE_OUTFIT_PALETTES.ametista;
  const staffGeo = buildStaticStaffGeometry(pal);

  // Metal Collector:
  // - Clasp diamond brooch on collar (v 0..5)
  // - Belt buckle (v 6..11)
  // - Hatband front lozenge + 3 brim star studs
  // - Staff twin golden wings
  const metalCol = new SubMeshCollector();
  metalCol.addFacetedDiamond(0, 0, 0, 4.2, 5.8, 2.4, 1); // Collar brooch (slot 0)
  metalCol.addFacetedDiamond(0, 0, 0, 4.6, 3.6, 2.2, 1); // Belt buckle (slot 1)
  metalCol.addFacetedDiamond(0, 0, 0, 4.2, 5.4, 2.0, 1); // Hatband lozenge (slot 2)
  metalCol.addFacetedDiamond(0, 0, 0, 2.3, 2.3, 1.2, 1); // Hat brim star 1 (slot 3)
  metalCol.addFacetedDiamond(0, 0, 0, 1.8, 1.8, 1.0, 1); // Hat brim star 2 (slot 4)
  metalCol.addFacetedDiamond(0, 0, 0, 2.2, 2.2, 1.1, 1); // Hatband side diamond (slot 5)
  const metalStaffStart = metalCol.positions.length / 3;
  for (let i = 0; i < staffGeo.gold.pos.length; i += 3) {
    metalCol.addVertex(
      staffGeo.gold.pos[i],
      staffGeo.gold.pos[i + 1],
      staffGeo.gold.pos[i + 2],
      staffGeo.gold.uvs[(i / 3) * 2],
      staffGeo.gold.uvs[(i / 3) * 2 + 1],
      1
    );
  }
  for (let i = 0; i < staffGeo.gold.indices.length; i += 3) {
    metalCol.addTri(
      metalStaffStart + staffGeo.gold.indices[i],
      metalStaffStart + staffGeo.gold.indices[i + 1],
      metalStaffStart + staffGeo.gold.indices[i + 2]
    );
  }
  const metalBuf = metalCol.toPartBuffer('metal', () => pal.goldTrim, false);

  // Leather & Wood Collector:
  // - Waist Belt grid (BELT_COLS * BELT_ROWS)
  // - 3 Pouch leather/strap components (Pouch 1 flask neck/cork, Pouch 2 gathered leather bag, Pouch 3 flask neck/cork)
  // - Twisted Wooden Staff
  const lwCol = new SubMeshCollector();
  for (let r = 0; r < BELT_ROWS; r++) {
    for (let c = 0; c < BELT_COLS; c++) {
      lwCol.addVertex(0, 0, 0, c / BELT_COLS, r / (BELT_ROWS - 1), 10); // tag 10 = dark leather belt
    }
  }
  for (let r = 0; r < BELT_ROWS - 1; r++) {
    for (let c = 0; c < BELT_COLS; c++) {
      const cn = (c + 1) % BELT_COLS;
      const a = r * BELT_COLS + c;
      const b = r * BELT_COLS + cn;
      const d = (r + 1) * BELT_COLS + c;
      const e = (r + 1) * BELT_COLS + cn;
      lwCol.addQuad(a, d, e, b, ((r + c) & 1) === 1);
    }
  }
  // Pouch straps/corks/gathered leather bag (positions stamped in local pouch coords, transformed per frame)
  const p1LeatherMeta = lwCol.addRoundPotionItem(7.2, true, 11, 10, 12, false);
  const p2LeatherMeta = lwCol.addRoundPotionItem(7.6, false, 11, 10, 12, false);
  const p3LeatherMeta = lwCol.addRoundPotionItem(6.8, true, 11, 10, 12, false);

  const lwStaffStart = lwCol.positions.length / 3;
  for (let i = 0; i < staffGeo.wood.pos.length; i += 3) {
    const vi = i / 3;
    lwCol.addVertex(
      staffGeo.wood.pos[i],
      staffGeo.wood.pos[i + 1],
      staffGeo.wood.pos[i + 2],
      staffGeo.wood.uvs[vi * 2],
      staffGeo.wood.uvs[vi * 2 + 1],
      staffGeo.wood.tags[vi] === 1 ? 20 : 21
    );
  }
  for (let i = 0; i < staffGeo.wood.indices.length; i += 3) {
    lwCol.addTri(
      lwStaffStart + staffGeo.wood.indices[i],
      lwStaffStart + staffGeo.wood.indices[i + 1],
      lwStaffStart + staffGeo.wood.indices[i + 2]
    );
  }
  const lwBuf = lwCol.toPartBuffer(
    'leatherWood',
    (tag) => {
      if (tag === 10) return pal.leatherDark;
      if (tag === 11) return pal.pouchLeather;
      if (tag === 12) return pal.woodWarm;
      if (tag === 20) return pal.woodBark;
      return pal.woodWarm;
    },
    false
  );

  // Crystal & Potion Glass Collector:
  // - Round Glass Potion Bulb 1 (magenta)
  // - Round Glass Potion Bulb 3 (sky-cyan/lavender)
  // - Staff Heart Crystal Gem
  const crysCol = new SubMeshCollector();
  const p1GlassMeta = crysCol.addRoundPotionItem(7.2, true, 30, 30, 30, true);
  const p3GlassMeta = crysCol.addRoundPotionItem(6.8, true, 31, 31, 31, true);
  const crysStaffStart = crysCol.positions.length / 3;
  for (let i = 0; i < staffGeo.crystal.pos.length; i += 3) {
    const vi = i / 3;
    crysCol.addVertex(
      staffGeo.crystal.pos[i],
      staffGeo.crystal.pos[i + 1],
      staffGeo.crystal.pos[i + 2],
      staffGeo.crystal.uvs[vi * 2],
      staffGeo.crystal.uvs[vi * 2 + 1],
      32
    );
  }
  for (let i = 0; i < staffGeo.crystal.indices.length; i += 3) {
    crysCol.addTri(
      crysStaffStart + staffGeo.crystal.indices[i],
      crysStaffStart + staffGeo.crystal.indices[i + 1],
      crysStaffStart + staffGeo.crystal.indices[i + 2]
    );
  }
  const crysBuf = crysCol.toPartBuffer(
    'crystal',
    (tag) => {
      if (tag === 30) return pal.potionA;
      if (tag === 31) return pal.potionB;
      return pal.crystalCore;
    },
    false
  );

  // Store local rest templates cleanly on internal symbol via typed arrays on shell
  const shell: MageOutfitShell = {
    parts: {
      dress: dressBuf,
      petticoat: pettiBuf,
      cape: capeBuf,
      hat: hatBuf,
      metal: metalBuf,
      leatherWood: lwBuf,
      crystal: crysBuf,
    },
    partOrder: ['dress', 'petticoat', 'cape', 'hat', 'metal', 'leatherWood', 'crystal'],
    lastColorSig: '',
    _cache: null,
    _locX: new Float32Array(0),
    _locY: new Float32Array(0),
    _locZ: new Float32Array(0),
    _yBuckets: Array.from({ length: Y_BAND_COUNT }, () => []),
    _dressSurfR: new Float32Array(DRESS_COLS * 10),
    _dressYTop: new Float32Array(DRESS_COLS),
    _dressWaistR: new Float32Array(DRESS_COLS),
    _dressHipR: new Float32Array(DRESS_COLS),
    _capeShoulderY: new Float32Array(CAPE_COLS),
    _capeShoulderR: new Float32Array(CAPE_COLS),
    _staffBasePos: staffGeo.wood.pos,
    _staffMetalBasePos: staffGeo.gold.pos,
    _staffCrystalBasePos: staffGeo.crystal.pos,
    _lastTime: NaN,
    _lastAnchorY: NaN,
    _elasticSwayX: 0,
    _elasticSwayZ: 0,
    _elasticLiftY: 0,
    _hatLagYaw: 0,
    _lastHeadYaw: 0,
  };

  // Attach sub-mesh local coordinate templates for pouches & diamonds so zero GC per frame!
  (shell as MageOutfitShellInternal)._templates = {
    metalDiamondBase: new Float32Array(metalCol.positions.slice(0, metalStaffStart * 3)),
    metalStaffStart,
    p1LeatherBase: new Float32Array(lwCol.positions.slice(p1LeatherMeta.start * 3, (p1LeatherMeta.start + p1LeatherMeta.count) * 3)),
    p1LeatherStart: p1LeatherMeta.start,
    p1LeatherCount: p1LeatherMeta.count,
    p2LeatherBase: new Float32Array(lwCol.positions.slice(p2LeatherMeta.start * 3, (p2LeatherMeta.start + p2LeatherMeta.count) * 3)),
    p2LeatherStart: p2LeatherMeta.start,
    p2LeatherCount: p2LeatherMeta.count,
    p3LeatherBase: new Float32Array(lwCol.positions.slice(p3LeatherMeta.start * 3, (p3LeatherMeta.start + p3LeatherMeta.count) * 3)),
    p3LeatherStart: p3LeatherMeta.start,
    p3LeatherCount: p3LeatherMeta.count,
    lwStaffStart,
    p1GlassBase: new Float32Array(crysCol.positions.slice(p1GlassMeta.start * 3, (p1GlassMeta.start + p1GlassMeta.count) * 3)),
    p1GlassStart: p1GlassMeta.start,
    p1GlassCount: p1GlassMeta.count,
    p3GlassBase: new Float32Array(crysCol.positions.slice(p3GlassMeta.start * 3, (p3GlassMeta.start + p3GlassMeta.count) * 3)),
    p3GlassStart: p3GlassMeta.start,
    p3GlassCount: p3GlassMeta.count,
    crysStaffStart,
  };

  applyPaletteColors(shell, 'ametista');
  return shell;
}

export function getMageOutfitSubmeshLayout(shell: MageOutfitShell): {
  dressCols: number;
  dressRows: number;
  pettiCols: number;
  pettiRows: number;
  capeCols: number;
  capeRows: number;
  beltVertCount: number;
  pouchLeatherRanges: Array<[number, number]>;
  pouchGlassRanges: Array<[number, number]>;
  metalStaffStart: number;
  lwStaffStart: number;
  crysStaffStart: number;
} {
  const tpl = (shell as MageOutfitShellInternal)._templates!;
  return {
    dressCols: DRESS_COLS,
    dressRows: DRESS_ROWS,
    pettiCols: PETTI_COLS,
    pettiRows: PETTI_ROWS,
    capeCols: CAPE_COLS,
    capeRows: CAPE_ROWS,
    beltVertCount: BELT_COLS * BELT_ROWS,
    pouchLeatherRanges: [
      [tpl.p1LeatherStart, tpl.p1LeatherCount],
      [tpl.p2LeatherStart, tpl.p2LeatherCount],
      [tpl.p3LeatherStart, tpl.p3LeatherCount],
    ],
    pouchGlassRanges: [
      [tpl.p1GlassStart, tpl.p1GlassCount],
      [tpl.p3GlassStart, tpl.p3GlassCount],
    ],
    metalStaffStart: tpl.metalStaffStart,
    lwStaffStart: tpl.lwStaffStart,
    crysStaffStart: tpl.crysStaffStart,
  };
}

interface MageOutfitShellInternal extends MageOutfitShell {
  _templates?: {
    metalDiamondBase: Float32Array;
    metalStaffStart: number;
    p1LeatherBase: Float32Array;
    p1LeatherStart: number;
    p1LeatherCount: number;
    p2LeatherBase: Float32Array;
    p2LeatherStart: number;
    p2LeatherCount: number;
    p3LeatherBase: Float32Array;
    p3LeatherStart: number;
    p3LeatherCount: number;
    lwStaffStart: number;
    p1GlassBase: Float32Array;
    p1GlassStart: number;
    p1GlassCount: number;
    p3GlassBase: Float32Array;
    p3GlassStart: number;
    p3GlassCount: number;
    crysStaffStart: number;
  };
}

function getOrBuildBodyCache(shell: MageOutfitShell, bodyShell: MeshShell): CachedMageBody {
  if (shell._cache && shell._cache.shell === bodyShell) return shell._cache;

  const V = bodyShell.verts.length;
  const armSide = bodyShell.rig.armSide;
  const legWeight = bodyShell.rig.legWeight;
  const rx = bodyShell.restX;
  const ry = bodyShell.restY;
  const rz = bodyShell.restZ;
  const faces = bodyShell.faces;

  const torsoTris: number[] = [];
  const shoulderTris: number[] = [];
  const usedSet = new Set<number>();
  const headSet = new Set<number>();

  let hMinX = 1e9, hMaxX = -1e9, hMinZ = 1e9, hMaxZ = -1e9, hMaxY = -1e9;
  let hSumY = 0, hCnt = 0;

  for (let i = 0; i < V; i++) {
    if (armSide[i] === 0 && ry[i] > 98) {
      headSet.add(i);
      if (rx[i] < hMinX) hMinX = rx[i];
      if (rx[i] > hMaxX) hMaxX = rx[i];
      if (rz[i] < hMinZ) hMinZ = rz[i];
      if (rz[i] > hMaxZ) hMaxZ = rz[i];
      if (ry[i] > hMaxY) hMaxY = ry[i];
      hSumY += ry[i];
      hCnt++;
    }
  }

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length < 3) continue;
    let isBodyTorso = true;
    let maxY = -1e9;
    let minY = 1e9;
    let maxX = 0;
    for (let k = 0; k < fv.length; k++) {
      const vi = fv[k];
      if (armSide[vi] !== 0 || legWeight[vi] > 0.72) {
        isBodyTorso = false;
        break;
      }
      if (ry[vi] > maxY) maxY = ry[vi];
      if (ry[vi] < minY) minY = ry[vi];
      if (Math.abs(rx[vi]) > maxX) maxX = Math.abs(rx[vi]);
    }
    if (!isBodyTorso || maxY < -148 || minY > 98) continue;

    for (let k = 1; k < fv.length - 1; k++) {
      const a = fv[0], b = fv[k], c = fv[k + 1];
      torsoTris.push(a, b, c);
      usedSet.add(a); usedSet.add(b); usedSet.add(c);
      if (maxY > 44 && maxX < 74) {
        shoulderTris.push(a, b, c);
      }
    }
  }

  const pickBestVert = (tx: number, ty: number, tz: number) => {
    let best = 0;
    let bestD = 1e9;
    for (const vi of usedSet) {
      const d = (rx[vi] - tx) ** 2 + (ry[vi] - ty) ** 2 + (rz[vi] - tz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = vi;
      }
    }
    return best;
  };

  if (shell._locX.length < V) {
    shell._locX = new Float32Array(V);
    shell._locY = new Float32Array(V);
    shell._locZ = new Float32Array(V);
  }

  const cache: CachedMageBody = {
    shell: bodyShell,
    torsoTris: new Int32Array(torsoTris),
    shoulderTris: new Int32Array(shoulderTris),
    usedVerts: Int32Array.from(usedSet),
    headVerts: Int32Array.from(headSet),
    headCenterRest: [0, hCnt > 0 ? hSumY / hCnt : 134, Number.isFinite(hMinZ) ? (hMinZ + hMaxZ) * 0.5 : -2],
    headTopRest: [0, Number.isFinite(hMaxY) ? hMaxY : 178, -2],
    headWidthRest: Number.isFinite(hMaxX - hMinX) ? (hMaxX - hMinX) * 0.5 : 22,
    headDepthRest: Number.isFinite(hMaxZ - hMinZ) ? (hMaxZ - hMinZ) * 0.5 : 25,
    sternumVert: pickBestVert(0, 34, 18),
    bustPosVert: pickBestVert(18, 28, 24),
    bustNegVert: pickBestVert(-18, 28, 24),
    backUpperVert: pickBestVert(0, 44, -22),
  };
  shell._cache = cache;
  return cache;
}

/** Stamps a local template buffer into `dst` at `dstStart` using a world origin + orthonormal basis (X, Y, Z) */
function stampOrientedTemplate(
  base: Float32Array,
  dst: Float32Array,
  dstStart: number,
  ox: number,
  oy: number,
  oz: number,
  ax: [number, number, number],
  ay: [number, number, number],
  az: [number, number, number],
  scale = 1.0
): void {
  const count = base.length / 3;
  for (let i = 0; i < count; i++) {
    const bx = base[i * 3] * scale;
    const by = base[i * 3 + 1] * scale;
    const bz = base[i * 3 + 2] * scale;
    const o3 = (dstStart + i) * 3;
    dst[o3] = ox + ax[0] * bx + ay[0] * by + az[0] * bz;
    dst[o3 + 1] = oy + ax[1] * bx + ay[1] * by + az[1] * bz;
    dst[o3 + 2] = oz + ax[2] * bx + ay[2] * by + az[2] * bz;
  }
}

export function updateMageOutfitPose(
  outfit: MageOutfitShell,
  bodyShell: MeshShell,
  action: ActionType,
  t: number,
  morphs: MorphState,
  skinLayer: SkinLayerState,
  hairLayer: HairLayerState,
  facePose: FacePoseState,
  state: MageOutfitLayerState
): void {
  if (!state.enabled || bodyShell.preserveRestGeometry || bodyShell.customSoloBust) {
    for (const k of outfit.partOrder) outfit.parts[k].visible = false;
    return;
  }

  // Update palette vertex colors only when color choice changes
  const palId = state.color;
  if (outfit.lastColorSig !== palId) {
    applyPaletteColors(outfit, palId);
    // Also refresh potion & leather & gold color arrays
    const pal = MAGE_OUTFIT_PALETTES[palId] || MAGE_OUTFIT_PALETTES.ametista;
    const mCol = outfit.parts.metal.colors;
    for (let i = 0; i < outfit.parts.metal.vertCount; i++) setRgb01(mCol, i, pal.goldTrim);
    const tpl = (outfit as MageOutfitShellInternal)._templates;
    if (tpl) {
      const lwCol = outfit.parts.leatherWood.colors;
      for (let i = 0; i < tpl.p1LeatherStart; i++) setRgb01(lwCol, i, pal.leatherDark);
      for (let i = tpl.p1LeatherStart; i < tpl.p1LeatherStart + tpl.p1LeatherCount; i++) {
        setRgb01(lwCol, i, pal.leatherDark);
      }
      for (let i = tpl.p2LeatherStart; i < tpl.p2LeatherStart + tpl.p2LeatherCount; i++) {
        setRgb01(lwCol, i, pal.pouchLeather);
      }
      for (let i = tpl.p3LeatherStart; i < tpl.p3LeatherStart + tpl.p3LeatherCount; i++) {
        setRgb01(lwCol, i, pal.leatherDark);
      }
      for (let i = tpl.lwStaffStart; i < outfit.parts.leatherWood.vertCount; i++) {
        setRgb01(lwCol, i, i % 2 === 0 ? pal.woodBark : pal.woodWarm);
      }
      const cCol = outfit.parts.crystal.colors;
      for (let i = 0; i < tpl.p3GlassStart; i++) setRgb01(cCol, i, pal.potionA);
      for (let i = tpl.p3GlassStart; i < tpl.crysStaffStart; i++) setRgb01(cCol, i, pal.potionB);
      for (let i = tpl.crysStaffStart; i < outfit.parts.crystal.vertCount; i++) setRgb01(cCol, i, pal.crystalCore);
    }
  }

  const tpl = (outfit as MageOutfitShellInternal)._templates!;
  const cache = getOrBuildBodyCache(outfit, bodyShell);
  const bVerts = bodyShell.verts;
  const ry = bodyShell.restY;
  const isChild = Boolean(bodyShell.isChildProportion);
  const childScale = isChild ? CHILD_STATURE_SCALE : 1.0;
  const invChildScale = 1.0 / childScale;

  const isWalk = action === 'walk';
  const walkPhase = t * 5.0;
  const isJump = action === 'jump' || action === 'jump2';
  const jumpK = isJump ? computeJumpKinematics(t, action) : null;
  const lieK = action === 'lie' ? computeLieKinematics(t) : null;
  const lie2K = action === 'lie2' ? computeLie2Kinematics(t) : null;
  const armK = isArmAction(action) ? computeArmChoreoKinematics(action, t) : null;
  const isJJ = action === 'jumpingJack';
  const jjK = isJJ ? computeJumpingJackLegKinematics(t) : null;
  const isIdle = action === 'idle';
  const isLieAny = action === 'lie' || action === 'lie2';

  // Compute live anchor displacement (in adult unscaled coordinates)
  let liveShiftY = 0;
  if (jjK) {
    liveShiftY = jjK.pelvisY;
  } else if (!isLieAny && !armK) {
    const anchors = [cache.sternumVert, cache.bustPosVert, cache.bustNegVert, cache.backUpperVert];
    let sumDy = 0;
    for (let k = 0; k < anchors.length; k++) {
      const vi = anchors[k];
      const byAdult = isChild ? CHILD_FLOOR_Y + (bVerts[vi].y - CHILD_FLOOR_Y) * invChildScale : bVerts[vi].y;
      sumDy += byAdult - ry[vi];
    }
    liveShiftY = sumDy / anchors.length;
  }

  // Smooth action sway physics (CALM in idle: only natural breathing!)
  const rawDt = Number.isFinite(outfit._lastTime) ? t - outfit._lastTime : 0;
  const dt = clamp(Math.abs(rawDt), 0, 0.05);
  outfit._lastTime = t;
  const flowAmt = clamp(state.flow, 0, 1);
  const volAmt = clamp(state.volume, 0, 1);

  let targetSwayX = 0;
  let targetSwayZ = 0;
  let targetLiftY = 0;
  if (isWalk) {
    targetSwayX = Math.sin(walkPhase - 0.85) * (4.8 + flowAmt * 4.5);
    targetSwayZ = Math.cos(walkPhase * 2 - 0.6) * (2.2 + flowAmt * 2.0) - 2.6;
    targetLiftY = Math.abs(Math.sin(walkPhase)) * 2.2;
  } else if (jumpK) {
    targetSwayX = Math.sin(jumpK.clothAirWave * 1.1) * (3.2 + flowAmt * 3.0);
    targetSwayZ = -3.8 - Math.max(0, jumpK.clothSlideY) * (0.45 + flowAmt * 0.4);
    targetLiftY = Math.max(0, jumpK.clothWaistLiftY * 0.65);
  } else if (jjK) {
    targetSwayX = Math.sin(jjK.clothAirWave * 0.5) * 3.0;
    targetSwayZ = -2.5 - Math.max(0, jjK.clothSlideY) * 0.45;
    targetLiftY = Math.max(0, jjK.clothWaistLiftY * 0.55);
  } else if (action === 'staffSpin') {
    const spU = ((t / 4.6) % 1 + 1) % 1;
    targetSwayX = Math.sin(spU * Math.PI * 2) * (3.5 + flowAmt * 3.5);
    targetSwayZ = Math.cos(spU * Math.PI * 2) * (2.5 + flowAmt * 2.5);
    targetLiftY = 1.6;
  }

  if (rawDt > 1e-4 && rawDt < 0.08 && !isIdle) {
    const alpha = clamp(dt * 12, 0, 1);
    outfit._elasticSwayX = lerp(outfit._elasticSwayX, targetSwayX, alpha);
    outfit._elasticSwayZ = lerp(outfit._elasticSwayZ, targetSwayZ, alpha);
    outfit._elasticLiftY = lerp(outfit._elasticLiftY, targetLiftY, alpha);
  } else {
    outfit._elasticSwayX = targetSwayX;
    outfit._elasticSwayZ = targetSwayZ;
    outfit._elasticLiftY = targetLiftY;
  }

  // Copy torso vertices into upright unscaled local space for crisp radial/shoulder raycasts
  const locX = outfit._locX;
  const locY = outfit._locY;
  const locZ = outfit._locZ;
  const usedVerts = cache.usedVerts;
  for (let i = 0; i < usedVerts.length; i++) {
    const vi = usedVerts[i];
    const bv = bVerts[vi];
    let bx = isChild ? bv.x * invChildScale : bv.x;
    let by = isChild ? CHILD_FLOOR_Y + (bv.y - CHILD_FLOOR_Y) * invChildScale : bv.y;
    let bz = isChild ? bv.z * invChildScale : bv.z;

    if (action === 'lie2' && lie2K) {
      invertPelvisTransform3D(
        bx, by, bz,
        lie2K.bodyRoll, lie2K.bodyPitch, lie2K.bodyYaw,
        lie2K.pelvisX, lie2K.pelvisY, lie2K.pelvisZ,
        _tmp3A
      );
      const spineW = smoothstep(-96, 16, ry[vi]);
      invertSpineTransform3D(
        _tmp3A[0], _tmp3A[1], _tmp3A[2],
        lie2K.spineRoll, lie2K.spinePitch, lie2K.spineYaw,
        spineW,
        _tmp3A
      );
      locX[vi] = _tmp3A[0]; locY[vi] = _tmp3A[1]; locZ[vi] = _tmp3A[2];
    } else if (action === 'lie' && lieK) {
      const [uy, uz] = rotAroundPivotX(by - lieK.pelvisY, bz - lieK.pelvisZ, -115, 0, -lieK.bodyPitch);
      locX[vi] = bx; locY[vi] = uy; locZ[vi] = uz;
    } else if (armK && Math.abs(armK.spinePitch) > 1e-4) {
      const spineW = smoothstep(-96, 16, ry[vi]);
      invertSpineTransform3D(bx, by - liveShiftY, bz, 0, armK.spinePitch, 0, spineW, _tmp3A);
      locX[vi] = _tmp3A[0]; locY[vi] = _tmp3A[1]; locZ[vi] = _tmp3A[2];
    } else {
      locX[vi] = bx; locY[vi] = by - liveShiftY; locZ[vi] = bz;
    }
  }

  // Bucket torso triangles by Y band for fast raycasting
  const buckets = outfit._yBuckets;
  for (let b = 0; b < Y_BAND_COUNT; b++) buckets[b].length = 0;
  const tris = cache.torsoTris;
  for (let ti = 0; ti < tris.length; ti += 3) {
    const a = tris[ti], b = tris[ti + 1], c = tris[ti + 2];
    const minY = Math.min(locY[a], locY[b], locY[c]);
    const maxY = Math.max(locY[a], locY[b], locY[c]);
    const b0 = Math.max(0, Math.floor((minY - Y_BAND_MIN) / Y_BAND_STEP));
    const b1 = Math.min(Y_BAND_COUNT - 1, Math.floor((maxY - Y_BAND_MIN) / Y_BAND_STEP));
    for (let bi = b0; bi <= b1; bi++) buckets[bi].push(ti);
  }

  const raycastTorsoR = (y: number, sinT: number, cosT: number): number => {
    const cz = spineCenterZ(y);
    const bi = clamp(Math.floor((y - Y_BAND_MIN) / Y_BAND_STEP), 0, Y_BAND_COUNT - 1);
    const bucket = buckets[bi];
    let bestT = 0;
    for (let k = 0; k < bucket.length; k++) {
      const ti = bucket[k];
      const ia = tris[ti], ib = tris[ti + 1], ic = tris[ti + 2];
      const ay = locY[ia], by = locY[ib], cy = locY[ic];
      const yMin = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy;
      const yMax = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
      if (y < yMin - 0.1 || y > yMax + 0.1) continue;

      const ax = locX[ia], az = locZ[ia] - cz;
      const bx = locX[ib], bz = locZ[ib] - cz;
      const cx = locX[ic], czv = locZ[ic] - cz;

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = czv - az;
      const px = -e2z * 0 + 0; // ray dir (sinT, 0, cosT)
      void px;
      const hX = -cosT * e2y;
      const hY = cosT * e2x - sinT * e2z;
      const hZ = sinT * e2y;
      const det = e1x * hX + e1y * hY + e1z * hZ;
      if (Math.abs(det) < 1e-6) continue;
      const invDet = 1 / det;
      const sx = -ax, sy = y - ay, sz = -az;
      const u = (sx * hX + sy * hY + sz * hZ) * invDet;
      if (u < -0.02 || u > 1.02) continue;
      const qx = sy * e1z - sz * e1y;
      const qy = sz * e1x - sx * e1z;
      const qz = sx * e1y - sy * e1x;
      const v = (sinT * qx + cosT * qz) * invDet;
      if (v < -0.02 || u + v > 1.04) continue;
      const tHit = (e2x * qx + e2y * qy + e2z * qz) * invDet;
      if (tHit > bestT && tHit < 140) bestT = tHit;
    }
    return bestT;
  };

  const shTris = cache.shoulderTris;
  const raycastShoulderDown = (qx: number, qz: number): number => {
    let bestY = -1e9;
    for (let ti = 0; ti < shTris.length; ti += 3) {
      const ia = shTris[ti], ib = shTris[ti + 1], ic = shTris[ti + 2];
      const ax = locX[ia], az = locZ[ia];
      const bx = locX[ib], bz = locZ[ib];
      const cx = locX[ic], cz = locZ[ic];
      const v0x = cx - ax, v0z = cz - az;
      const v1x = bx - ax, v1z = bz - az;
      const v2x = qx - ax, v2z = qz - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-6) continue;
      const invD = 1 / denom;
      const u = (dot11 * dot02 - dot01 * dot12) * invD;
      const v = (dot00 * dot12 - dot01 * dot02) * invD;
      if (u >= -0.06 && v >= -0.06 && u + v <= 1.12) {
        const yHit = locY[ia] * (1 - u - v) + locY[ib] * v + locY[ic] * u;
        if (yHit > bestY) bestY = yHit;
      }
    }
    return bestY > -1e8 ? bestY : 58;
  };

  // Transform a vertex from upright adult local space back into deformed world space
  const toWorld = (lx: number, ly: number, lz: number, spineW: number, out: [number, number, number]) => {
    let x = lx, y = ly, z = lz;
    if (action === 'lie2' && lie2K) {
      applySpineTransform3D(x, y, z, lie2K.spineRoll, lie2K.spinePitch, lie2K.spineYaw, spineW, _tmp3A);
      applyPelvisTransform3D(
        _tmp3A[0], _tmp3A[1], _tmp3A[2],
        lie2K.bodyRoll, lie2K.bodyPitch, lie2K.bodyYaw,
        lie2K.pelvisX, lie2K.pelvisY, lie2K.pelvisZ,
        _tmp3A
      );
      x = _tmp3A[0]; y = _tmp3A[1]; z = _tmp3A[2];
    } else if (action === 'lie' && lieK) {
      const [ny, nz] = rotAroundPivotX(y, z, -115, 0, lieK.bodyPitch);
      y = ny + lieK.pelvisY;
      z = nz + lieK.pelvisZ;
    } else if (armK && Math.abs(armK.spinePitch) > 1e-4) {
      applySpineTransform3D(x, y, z, 0, armK.spinePitch, 0, spineW, _tmp3A);
      x = _tmp3A[0]; y = _tmp3A[1] + liveShiftY; z = _tmp3A[2];
    } else {
      y += liveShiftY;
    }

    if (isChild) {
      x *= childScale;
      y = CHILD_FLOOR_Y + (y - CHILD_FLOOR_Y) * childScale;
      z *= childScale;
    }
    out[0] = x; out[1] = y; out[2] = z;
  };

  const skinPad = clamp(skinLayer.thickness, 0, 1) * 0.25 + 1.45;

  // Compute live unscaled thigh lines for skirt anti-clipping clearance during sit / walk / jump
  const liveRig = bodyShell.liveRigPose;
  const getUnscaledJoint = (pt: Vec3 | undefined, fallback: Vec3): Vec3 => {
    if (!pt) return fallback;
    if (!isChild) return pt;
    return [pt[0] * invChildScale, CHILD_FLOOR_Y + (pt[1] - CHILD_FLOOR_Y) * invChildScale, pt[2] * invChildScale];
  };
  const hipL = getUnscaledJoint(liveRig?.hipL, [24, -104, -4]);
  const kneeL = getUnscaledJoint(liveRig?.kneeL, [24, -228, -8]);
  const hipR = getUnscaledJoint(liveRig?.hipR, [-24, -104, -4]);
  const kneeR = getUnscaledJoint(liveRig?.kneeR, [-24, -228, -8]);

  const thighPushOut = (x: number, y: number, z: number, hip: Vec3, knee: Vec3, out: [number, number, number]) => {
    const abx = knee[0] - hip[0], aby = knee[1] - hip[1], abz = knee[2] - hip[2];
    const ab2 = abx * abx + aby * aby + abz * abz || 1;
    const tSeg = clamp(((x - hip[0]) * abx + (y - hip[1]) * aby + (z - hip[2]) * abz) / ab2, 0.05, 0.85);
    const cx = hip[0] + abx * tSeg;
    const cy = hip[1] + aby * tSeg;
    const cz = hip[2] + abz * tSeg;
    const dx = x - cx, dy = y - cy, dz = z - cz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const thighRadius = lerp(21.5, 16.5, tSeg) * clamp(morphs.thighs, 0.85, 1.35);
    if (dist < thighRadius) {
      const push = thighRadius - dist;
      out[0] = x + (dx / dist) * push * 0.72;
      out[1] = y + Math.max(0, dy / dist) * push * 0.88 + push * 0.25;
      out[2] = z + (dz / dist) * push * 0.92;
    } else {
      out[0] = x; out[1] = y; out[2] = z;
    }
  };

  // =========================================================================
  // 1. DRESS + WAIST BELT + PETTICOAT + 3 ROUND POTION POUCHES
  // =========================================================================
  const showDress = Boolean(state.dressEnabled);
  outfit.parts.dress.visible = showDress;
  outfit.parts.petticoat.visible = showDress;

  const waistY = -33.0;
  const skirtHemY = -146.0 - flowAmt * 18.0;
  const bustApexR = Math.max(
    raycastTorsoR(28, Math.sin(0.5), Math.cos(0.5)),
    raycastTorsoR(26, Math.sin(0.65), Math.cos(0.65))
  );

  // Sample torso radii across upper corset rows (r = 0..9)
  const surfR = outfit._dressSurfR;
  const yTopArr = outfit._dressYTop;
  for (let c = 0; c < DRESS_COLS; c++) {
    const theta = (c / DRESS_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    let a = theta > Math.PI ? theta - Math.PI * 2 : theta;
    const absA = Math.abs(a);
    // Sweetheart neckline curving gently under the collar/brooch
    const yTop =
      absA < 0.72
        ? lerp(39.0, 52.5, Math.pow(absA / 0.72, 1.25))
        : absA < 1.6
        ? lerp(52.5, 45.0, (absA - 0.72) / 0.88)
        : lerp(45.0, 48.0, (absA - 1.6) / (Math.PI - 1.6));
    yTopArr[c] = yTop;

    for (let r = 0; r <= 9; r++) {
      const y = lerp(yTop, waistY, r / 9);
      let rad = raycastTorsoR(y, sinT, cosT);
      if (rad < 6) rad = 24;
      // Cleavage bridge for tailored corset front
      if (absA < 0.45 && y > 12 && y < 44 && bustApexR > 12) {
        rad = Math.max(rad, lerp(rad, bustApexR * 0.94, smoothstep(0.45, 0, absA) * 0.65));
      }
      surfR[r * DRESS_COLS + c] = rad + skinPad;
    }
  }

  // Smooth missing/chord anomalies on bodice surface
  for (let r = 0; r <= 9; r++) {
    for (let c = 0; c < DRESS_COLS; c++) {
      const cl = (c + DRESS_COLS - 1) % DRESS_COLS;
      const cr = (c + 1) % DRESS_COLS;
      const idx = r * DRESS_COLS + c;
      surfR[idx] = Math.max(surfR[idx], (surfR[r * DRESS_COLS + cl] + surfR[r * DRESS_COLS + cr]) * 0.495);
    }
  }

  // Measure waist & hip radii for skirt flare + belt
  const waistRadii = outfit._dressWaistR;
  const hipRadii = outfit._dressHipR;
  for (let c = 0; c < DRESS_COLS; c++) {
    const theta = (c / DRESS_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    waistRadii[c] = surfR[9 * DRESS_COLS + c];
    const hSample = Math.max(raycastTorsoR(-78, sinT, cosT), raycastTorsoR(-94, sinT, cosT), waistRadii[c] + 10);
    hipRadii[c] = hSample + skinPad;
  }

  const dressPos = outfit.parts.dress.pos;
  const pettiPos = outfit.parts.petticoat.pos;
  const lwPos = outfit.parts.leatherWood.pos;

  // Populate Dress vertices
  for (let c = 0; c < DRESS_COLS; c++) {
    const theta = (c / DRESS_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const yTop = yTopArr[c];
    const wR = waistRadii[c];
    const hR = hipRadii[c];
    const pleatWave = Math.cos(theta * 10);
    const scallopDrop = pleatWave * 3.8;

    for (let r = 0; r < DRESS_ROWS; r++) {
      const idx = r * DRESS_COLS + c;
      let y = 0;
      let rad = 0;
      let swX = 0, swZ = 0, liftY = 0;

      if (r <= 9) {
        const bt = r / 9;
        y = lerp(yTop, waistY, bt);
        rad = surfR[idx] + (r === 0 ? Math.sin(theta * 14) * 1.2 + 0.8 : 0);
      } else {
        const st = (r - 9) / (DRESS_ROWS - 10); // 0..1 along flared skirt
        const sCurve = Math.pow(st, 0.84);
        y = lerp(waistY, skirtHemY + scallopDrop * smoothstep(0.7, 1.0, st), st);
        const targetHemR = Math.max(hR + 28.0 + volAmt * 18.0, wR + 46.0 + volAmt * 18.0);
        const pleatOut = pleatWave * (1.2 + st * (4.2 + volAmt * 2.2));
        rad = lerp(wR + 1.2, targetHemR, sCurve) + pleatOut;

        swX = outfit._elasticSwayX * Math.pow(st, 1.35);
        swZ = outfit._elasticSwayZ * Math.pow(st, 1.35);
        liftY = outfit._elasticLiftY * Math.pow(st, 1.25);
        rad += outfit._elasticLiftY * st * 0.45;
      }

      const cz = spineCenterZ(clamp(y, -98, 64));
      let lx = sinT * rad + swX;
      let ly = y + liftY;
      let lz = cz + cosT * rad + swZ;

      if (r >= 10) {
        thighPushOut(lx, ly, lz, hipL, kneeL, _tmp3B);
        thighPushOut(_tmp3B[0], _tmp3B[1], _tmp3B[2], hipR, kneeR, _tmp3B);
        lx = _tmp3B[0]; ly = _tmp3B[1]; lz = _tmp3B[2];
      }

      const spineW = r <= 9 ? smoothstep(-96, 16, y) : lerp(smoothstep(-96, 16, waistY), 0.12, (r - 9) / (DRESS_ROWS - 10));
      toWorld(lx, ly, lz, spineW, _tmp3A);
      dressPos[idx * 3] = _tmp3A[0];
      dressPos[idx * 3 + 1] = _tmp3A[1];
      dressPos[idx * 3 + 2] = _tmp3A[2];
    }
  }

  // Populate White Ruffled Petticoat (tucked under purple skirt, peeking beneath hem!)
  const pettiTopY = lerp(waistY, skirtHemY, 0.72);
  const pettiHemY = skirtHemY - (7.5 + volAmt * 4.5);
  for (let c = 0; c < PETTI_COLS; c++) {
    const theta = (c / PETTI_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const wR = waistRadii[c];
    const hR = hipRadii[c];
    const outerSkirtHemR = Math.max(hR + 28.0 + volAmt * 18.0, wR + 46.0 + volAmt * 18.0);
    const ruffleWave = Math.cos(theta * 18) * (2.6 + volAmt * 1.4) + Math.sin(theta * 9) * 1.4;

    for (let r = 0; r < PETTI_ROWS; r++) {
      const pt = r / (PETTI_ROWS - 1);
      const stSkirt = lerp(0.72, 1.04, pt);
      const y = lerp(pettiTopY, pettiHemY + Math.cos(theta * 18) * 2.2 * pt, pt);
      const rad =
        lerp(outerSkirtHemR * 0.76, outerSkirtHemR * (0.97 + volAmt * 0.04), pt) +
        ruffleWave * smoothstep(0.15, 1.0, pt);
      const cz = spineCenterZ(-98);
      let lx = sinT * rad + outfit._elasticSwayX * Math.pow(stSkirt, 1.35);
      let ly = y + outfit._elasticLiftY * Math.pow(stSkirt, 1.25);
      let lz = cz + cosT * rad + outfit._elasticSwayZ * Math.pow(stSkirt, 1.35);

      thighPushOut(lx, ly, lz, hipL, kneeL, _tmp3B);
      thighPushOut(_tmp3B[0], _tmp3B[1], _tmp3B[2], hipR, kneeR, _tmp3B);
      lx = _tmp3B[0]; ly = _tmp3B[1]; lz = _tmp3B[2];

      toWorld(lx, ly, lz, 0.14, _tmp3A);
      const idx = r * PETTI_COLS + c;
      pettiPos[idx * 3] = _tmp3A[0];
      pettiPos[idx * 3 + 1] = _tmp3A[1];
      pettiPos[idx * 3 + 2] = _tmp3A[2];
    }
  }

  // Populate Leather Waist Belt (BELT_COLS x BELT_ROWS) + Buckle + 3 Round Potion Pouches
  const beltActive = showDress;
  const pouchesActive = showDress && Boolean(state.pouchesEnabled);
  for (let c = 0; c < BELT_COLS; c++) {
    const theta = (c / BELT_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const dressC = Math.round((c / BELT_COLS) * DRESS_COLS) % DRESS_COLS;
    const bR = waistRadii[dressC] + 2.35;
    const cz = spineCenterZ(waistY);

    for (let r = 0; r < BELT_ROWS; r++) {
      const bt = r / (BELT_ROWS - 1);
      const y = lerp(waistY + 4.0, waistY - 4.5, bt);
      const rad = bR + (r === 1 ? 0.55 : 0);
      toWorld(sinT * rad, y, cz + cosT * rad, smoothstep(-96, 16, y), _tmp3A);
      const idx = r * BELT_COLS + c;
      lwPos[idx * 3] = beltActive ? _tmp3A[0] : 0;
      lwPos[idx * 3 + 1] = beltActive ? _tmp3A[1] : -9999;
      lwPos[idx * 3 + 2] = beltActive ? _tmp3A[2] : 0;
    }
  }

  // Stamp Belt Buckle & 3 Round Potion Pouches/Flasks on hips
  const metalPos = outfit.parts.metal.pos;
  const crysPos = outfit.parts.crystal.pos;

  // Belt buckle at theta = 0, waistY
  {
    const cz = spineCenterZ(waistY);
    const buckleR = waistRadii[0] + 3.4;
    toWorld(0, waistY - 0.2, cz + buckleR, smoothstep(-96, 16, waistY), _tmp3A);
    if (beltActive) {
      stampOrientedTemplate(
        tpl.metalDiamondBase.subarray(6 * 3, 12 * 3),
        metalPos,
        6,
        _tmp3A[0], _tmp3A[1], _tmp3A[2],
        [childScale, 0, 0],
        [0, childScale, 0],
        [0, 0, childScale],
        1.0
      );
    } else {
      for (let k = 6 * 3; k < 12 * 3; k++) metalPos[k] = 0;
    }
  }

  // 3 Round Potion Pouches anchored at belt-to-hip skirt angles (-0.70, -1.24, +0.72 rad)
  const placeRoundPouch = (
    theta: number,
    outPos: Vec3,
    outDir: Vec3,
    leatherBase: Float32Array,
    leatherStart: number,
    glassBase: Float32Array | null,
    glassStart: number,
    swayBias: number
  ) => {
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const dressC = ((Math.round((theta / (Math.PI * 2)) * DRESS_COLS) % DRESS_COLS) + DRESS_COLS) % DRESS_COLS;
    const pR = waistRadii[dressC] + 6.2;
    const cz = spineCenterZ(waistY);
    const lx = sinT * pR;
    const ly = waistY - 2.0;
    const lz = cz + cosT * pR;
    toWorld(lx, ly, lz, smoothstep(-96, 16, waistY), _tmp3A);
    outPos[0] = _tmp3A[0]; outPos[1] = _tmp3A[1]; outPos[2] = _tmp3A[2];
    outDir[0] = sinT; outDir[1] = 0; outDir[2] = cosT;

    // Outward skirt-clearing tilt (~35 deg): since pouch hangs along local -Y, +ay tilts inward (-sinT, -cosT)
    // so -ay pushes the round bottle & pouch belly cleanly OUTWARD (+sinT, +cosT) outside the flared skirt!
    const pendX = outfit._elasticSwayX * 0.015 * swayBias;
    const tiltOut = 0.58 + volAmt * 0.14 + flowAmt * 0.06 + Math.max(0, -outfit._elasticSwayZ) * 0.015;
    // Right tangent around waist
    const tx = cosT, ty = pendX, tz = -sinT;
    const tl = Math.hypot(tx, ty, tz) || 1;
    const ax: Vec3 = [(tx / tl) * childScale, (ty / tl) * childScale, (tz / tl) * childScale];
    const uy = Math.cos(tiltOut);
    const ur = Math.sin(tiltOut);
    const ay: Vec3 = [(-sinT * ur) * childScale, uy * childScale, (-cosT * ur) * childScale];
    const az: Vec3 = [
      (ay[1] * ax[2] - ay[2] * ax[1]) * invChildScale,
      (ay[2] * ax[0] - ay[0] * ax[2]) * invChildScale,
      (ay[0] * ax[1] - ay[1] * ax[0]) * invChildScale,
    ];

    if (pouchesActive) {
      stampOrientedTemplate(leatherBase, lwPos, leatherStart, outPos[0], outPos[1], outPos[2], ax, ay, az, 1.0);
      if (glassBase) {
        stampOrientedTemplate(glassBase, crysPos, glassStart, outPos[0], outPos[1], outPos[2], ax, ay, az, 1.0);
      }
    } else {
      for (let i = 0; i < leatherBase.length; i += 3) {
        const o3 = (leatherStart + i / 3) * 3;
        lwPos[o3] = 0; lwPos[o3 + 1] = -9999; lwPos[o3 + 2] = 0;
      }
      if (glassBase) {
        for (let i = 0; i < glassBase.length; i += 3) {
          const o3 = (glassStart + i / 3) * 3;
          crysPos[o3] = 0; crysPos[o3 + 1] = -9999; crysPos[o3 + 2] = 0;
        }
      }
    }
  };

  placeRoundPouch(-0.68, _pouchPos1, _pouchDir1, tpl.p1LeatherBase, tpl.p1LeatherStart, tpl.p1GlassBase, tpl.p1GlassStart, 1.0);
  placeRoundPouch(-1.26, _pouchPos2, _pouchDir2, tpl.p2LeatherBase, tpl.p2LeatherStart, null, 0, 1.25);
  placeRoundPouch(+0.72, _pouchPos3, _pouchDir3, tpl.p3LeatherBase, tpl.p3LeatherStart, tpl.p3GlassBase, tpl.p3GlassStart, 0.9);

  // =========================================================================
  // 2. LIGHT OPEN SHOULDER CAPELET + HIGH COLLAR + SWAYING BACK CAPE
  //    Continuous high-low cloth sheet (zero folded lampshade shelf, zero closed underside!)
  // =========================================================================
  const showCape = Boolean(state.capeEnabled);
  outfit.parts.cape.visible = showCape;
  const capePos = outfit.parts.cape.pos;
  const clavLift = armK ? Math.max(0, armK.clavElevZ) * 28.0 : 0;

  // Measure live neck-to-shoulder profile
  const shYArr = outfit._capeShoulderY;
  const shRArr = outfit._capeShoulderR;
  for (let c = 0; c < CAPE_COLS; c++) {
    const u = c / (CAPE_COLS - 1); // 0 = front-right V lapel -> 0.5 = center back -> 1 = front-left V lapel
    const theta = lerp(0.16, Math.PI * 2 - 0.16, u);
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const absSin = Math.abs(sinT);
    const probeR = lerp(17.5, 40.0, absSin);
    const czNeck = spineCenterZ(64);
    const hitShY = raycastShoulderDown(sinT * probeR, czNeck + cosT * probeR);
    const torsoR = Math.max(raycastTorsoR(52, sinT, cosT), raycastTorsoR(60, sinT, cosT), 17);
    shYArr[c] = clamp(hitShY, 48, 72) + clavLift * smoothstep(0.28, 0.72, absSin);
    shRArr[c] = Math.max(torsoR + skinPad + 1.6, absSin * 36.0 + 18.0);
  }

  const minCapeHemY = -72.0; // hip / upper skirt level
  const maxCapeHemY = -132.0; // flows down along lower skirt
  const capeHemY = lerp(minCapeHemY, maxCapeHemY, Math.pow(flowAmt, 0.88));

  for (let c = 0; c < CAPE_COLS; c++) {
    const u = c / (CAPE_COLS - 1);
    const theta = lerp(0.16, Math.PI * 2 - 0.16, u);
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    const absSin = Math.abs(sinT);

    // Smooth column-based garment zones (100% continuous from chest V -> shoulder cap -> back cape!)
    const distFromBack = Math.abs(u - 0.5) * 2; // 0 at center back, 1 at front brooch edges
    const backSpan = Math.pow(smoothstep(0.74, 0.18, distFromBack), 1.25);
    const shoulderArch = Math.exp(-Math.pow((distFromBack - 0.50) / 0.22, 2));
    const frontV = smoothstep(-0.42, 0.78, -cosT + absSin * 0.22);

    const baseShY = shYArr[c];
    const baseShR = shRArr[c];
    const collarTopY = lerp(58.0, 84.0, frontV) + clavLift * 0.22;
    const pleatBack = Math.sin(u * Math.PI * 10);
    const scallopWave = Math.cos(u * Math.PI * 6) * 3.0;

    // Continuous hem Y per column: short over upper chest/clavicles, draping softly over shoulder cap, sweeping long down back!
    const shortChestHemY = baseShY - lerp(16.0, 24.0, shoulderArch);
    const colHemY = lerp(shortChestHemY, capeHemY - scallopWave, backSpan);

    const neckRootR = lerp(15.5, 23.0, absSin) + skinPad * 0.65;

    // Query exact skirt radius at this column's angle theta
    const dressC = ((Math.round((theta / (Math.PI * 2)) * DRESS_COLS) % DRESS_COLS) + DRESS_COLS) % DRESS_COLS;
    const wR = waistRadii[dressC];
    const hR = hipRadii[dressC];
    const targetHemR = Math.max(hR + 28.0 + volAmt * 18.0, wR + 46.0 + volAmt * 18.0);

    for (let r = 0; r < CAPE_ROWS; r++) {
      let lx = 0, ly = 0, lz = 0;
      if (r <= 3) {
        // High stand-up flared collar framing neck/jaw cleanly
        const ct = r / 3;
        const collarBaseR = lerp(neckRootR + 1.4, baseShR * 0.72, 0.32);
        const collarOutR = lerp(neckRootR + 7.6 * (0.38 + 0.62 * frontV), collarBaseR, ct);
        const cz = spineCenterZ(lerp(collarTopY, baseShY, ct));
        ly = lerp(collarTopY, baseShY + 3.6, ct);
        lx = sinT * collarOutR;
        lz = cz + cosT * collarOutR;
      } else {
        // Continuous gravity-draped light capelet -> shoulder cape -> flowing back cape
        const tDown = (r - 3) / (CAPE_ROWS - 4); // 0..1 continuously!
        const yEase = Math.pow(tDown, lerp(0.84, 0.96, backSpan));
        ly = lerp(baseShY + 3.6, colHemY, yEase) + outfit._elasticLiftY * tDown * backSpan * 0.8;

        // Skirt radius at current height ly:
        const skirtT = clamp((waistY - ly) / (waistY - skirtHemY || 1), 0, 1);
        const skirtRAtY = ly <= waistY
          ? lerp(wR + 1.2, targetHemR, Math.pow(skirtT, 0.84))
          : lerp(baseShR, wR + 1.2, clamp((baseShY - ly) / (baseShY - waistY || 1), 0, 1));

        const skirtAirClearance = 3.6 + volAmt * 2.5;
        const targetCapeR = Math.max(baseShR + 3.2, skirtRAtY + skirtAirClearance);

        const collarBaseR = lerp(neckRootR + 1.4, baseShR * 0.72, 0.32);
        const shoulderCurve = Math.sin(Math.min(1, tDown * 1.35) * Math.PI * 0.5);
        const baseRad = lerp(collarBaseR, targetCapeR, shoulderCurve);

        const minRequiredRad = skirtRAtY + skirtAirClearance;
        const rad = (ly <= waistY
          ? Math.max(minRequiredRad, baseRad)
          : baseRad) + Math.max(0, pleatBack * (1.2 + tDown * 2.8)) * backSpan;

        const cz = spineCenterZ(clamp(ly, -98, 72));

        lx = sinT * rad + outfit._elasticSwayX * Math.pow(tDown, 1.3) * backSpan;
        const backClearanceZ = (outfit._elasticSwayZ - 2.0 * backSpan) * Math.pow(tDown, 1.15);
        lz = cz + cosT * rad + backClearanceZ;
      }

      const spineW = r <= 7 ? smoothstep(-96, 16, ly) : lerp(0.85, 0.18, (r - 7) / (CAPE_ROWS - 8));
      toWorld(lx, ly, lz, spineW, _tmp3A);
      const idx = r * CAPE_COLS + c;
      capePos[idx * 3] = _tmp3A[0];
      capePos[idx * 3 + 1] = _tmp3A[1];
      capePos[idx * 3 + 2] = _tmp3A[2];
    }
  }

  // Stamp Collar Diamond Brooch at front V-clasp (theta = 0, y ~ 55)
  {
    const cz = spineCenterZ(56);
    const broochR = Math.max(raycastTorsoR(56, 0, 1), 16) + skinPad + 5.2;
    toWorld(0, 54.5, cz + broochR, 1.0, _tmp3A);
    if (showCape) {
      stampOrientedTemplate(
        tpl.metalDiamondBase.subarray(0, 6 * 3),
        metalPos,
        0,
        _tmp3A[0], _tmp3A[1], _tmp3A[2],
        [childScale, 0, 0],
        [0, childScale, 0],
        [0, 0, childScale],
        1.0
      );
    } else {
      for (let k = 0; k < 6 * 3; k++) metalPos[k] = 0;
    }
  }

  // =========================================================================
  // 3. MALLEABLE CRUMPLED WITCH HAT (Anchored to live Head Frame)
  // =========================================================================
  const showHat = Boolean(state.hatEnabled);
  outfit.parts.hat.visible = showHat;
  const hatPos = outfit.parts.hat.pos;

  // Compute live head orientation from liveRigPose (neck -> head -> headTop + facePose.headYaw)
  const hHead = liveRig?.head ?? [0, 128, -4];
  const hNeck = liveRig?.neck ?? [0, 84, -8];
  const hTop = liveRig?.headTop ?? [0, 178, -2];
  let upX = hTop[0] - hNeck[0];
  let upY = hTop[1] - hNeck[1];
  let upZ = hTop[2] - hNeck[2];
  const upLen = Math.hypot(upX, upY, upZ) || 1;
  upX /= upLen; upY /= upLen; upZ /= upLen;

  const headYawRad = (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180;
  const fwdRawX = Math.sin(headYawRad);
  const fwdRawZ = Math.cos(headYawRad);
  // Gram-Schmidt right & forward axes orthogonal to head up vector
  let rX = upY * fwdRawZ - upZ * 0;
  let rY = upZ * fwdRawX - upX * fwdRawZ;
  let rZ = upX * 0 - upY * fwdRawX;
  const rLen = Math.hypot(rX, rY, rZ) || 1;
  rX /= rLen; rY /= rLen; rZ /= rLen;
  const fX = rY * upZ - rZ * upY;
  const fY = rZ * upX - rX * upZ;
  const fZ = rX * upY - rY * upX;

  // Inertia tip lag on head yaw changes
  const headYawDelta = facePose.headYaw - outfit._lastHeadYaw;
  outfit._lastHeadYaw = facePose.headYaw;
  outfit._hatLagYaw = lerp(outfit._hatLagYaw, clamp(headYawDelta * 0.45, -8, 8), 0.25);

  const hairPad = hairLayer.enabled ? 2.5 + hairLayer.volume * 3.5 : 0.6;
  const hatScale = childScale * clamp(morphs.head, 0.82, 1.28);
  const crownBaseX = hHead[0] + upX * (22.0 + hairPad * 0.4) * hatScale;
  const crownBaseY = hHead[1] + upY * (22.0 + hairPad * 0.4) * hatScale;
  const crownBaseZ = hHead[2] + upZ * (22.0 + hairPad * 0.4) * hatScale;

  // Helper to convert hat-local coords (x, y, z) -> world coords
  const hatToWorld = (hx: number, hy: number, hz: number, out: [number, number, number]) => {
    // Tilt the hat gently backward (-10 deg) and slightly left (-6 deg) so her eyes & face shine clearly!
    const tiltB = -0.18;
    const cb = Math.cos(tiltB), sb = Math.sin(tiltB);
    const ty = hy * cb - hz * sb;
    const tz = hy * sb + hz * cb;
    const sx = hx * hatScale;
    const sy = ty * hatScale;
    const sz = tz * hatScale;
    out[0] = crownBaseX + rX * sx + upX * sy + fX * sz;
    out[1] = crownBaseY + rY * sx + upY * sy + fY * sz;
    out[2] = crownBaseZ + rZ * sx + upZ * sy + fZ * sz;
  };

  const brimR = 54.0 + volAmt * 8.0;
  const crownBaseR = Math.max(cache.headWidthRest, 22.0) + hairPad + 1.8;

  for (let c = 0; c < HAT_COLS; c++) {
    const theta = (c / HAT_COLS) * Math.PI * 2;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    // Undulating organic sweeping brim wave (high front-right, soft dip left-back)
    const brimWaveY =
      Math.sin(theta - 0.65) * 4.2 +
      Math.cos(theta * 2 + 0.4) * 2.2 -
      Math.max(0, -sinT) * 2.4;

    for (let r = 0; r < HAT_ROWS; r++) {
      let hx = 0, hy = 0, hz = 0;

      if (r <= 4) {
        // Underside of brim (navy): goes from inner crown root (r=4 -> r=0 outer lip)
        // Wait: to keep clean continuous winding from underside inner -> underside outer lip -> top outer -> crown:
        // Let's make r=0 inner underside root, r=4 outer underside edge, r=5 gold lip, r=6..10 top brim outer->inner!
        const bt = r / 4; // 0 inner -> 1 outer lip
        const rad = lerp(crownBaseR, brimR - 0.6, bt);
        const arch = -Math.sin(bt * Math.PI) * 1.4 - bt * 4.2 + brimWaveY * bt;
        hx = sinT * rad;
        hy = arch - 1.1;
        hz = cosT * rad * 0.96;
      } else if (r === 5) {
        // Gold brim outer edge lip
        hx = sinT * (brimR + 0.4);
        hy = -4.2 + brimWaveY;
        hz = cosT * (brimR + 0.4) * 0.96;
      } else if (r <= 10) {
        // Upper royal-violet brim (r=6 outer -> r=10 inner crown root)
        const bt = (r - 6) / 4; // 0 outer -> 1 inner
        const rad = lerp(brimR - 0.5, crownBaseR, bt);
        const invBt = 1 - bt;
        const arch = -Math.sin(invBt * Math.PI) * 1.1 - invBt * 4.2 + brimWaveY * invBt;
        hx = sinT * rad;
        hy = arch + 0.5;
        hz = cosT * rad * 0.96;
      } else if (r <= 13) {
        // Stepped layered hatband (ribbon wraps with soft pinch fold)
        const bt = (r - 11) / 2;
        const pinch = 1 + Math.sin(theta * 3 + 0.8) * 0.025;
        const rad = lerp(crownBaseR + 0.8, crownBaseR - 1.2, bt) * pinch;
        hx = sinT * rad;
        hy = 0.8 + bt * 10.5;
        hz = cosT * rad * 0.98;
      } else {
        // Malleable Crumpled Crown (rows 14..27): bent sideways & back with accordion cloth collapse creases!
        const s = (r - 14) / (HAT_ROWS - 15); // 0..1
        const crumple = 0.55 + volAmt * 0.75;
        // Curved organic spine centerline bending to -X and curling back/up at the floppy tip
        const spineX =
          -Math.pow(s, 1.55) * (25.0 + crumple * 10.0) +
          Math.sin(s * Math.PI * 1.65) * 4.5 -
          outfit._hatLagYaw * s * 0.65;
        const spineY =
          11.3 +
          s * 44.0 -
          Math.pow(Math.max(0, s - 0.52), 1.6) * (24.0 + crumple * 6.0) +
          outfit._elasticLiftY * s * 0.35;
        const spineZ =
          -Math.pow(s, 1.65) * 14.0 +
          Math.sin(s * Math.PI * 2.1) * 3.0;

        // Radius tapers with 3 realistic soft fabric pinch creases (ZERO smooth rigid cones!)
        const crease1 = gauss(s, 0.28, 0.085) * (2.6 * crumple);
        const crease2 = gauss(s, 0.58, 0.095) * (2.2 * crumple);
        const slouchSide = Math.max(0, -sinT) * gauss(s, 0.35, 0.18) * (3.2 * crumple);
        const lobeMod =
          1 +
          Math.cos(theta * 3 + s * 2.4) * 0.075 * crumple +
          Math.sin(theta * 2 - s * 4.8) * 0.065 * crumple;

        const baseRad = lerp(crownBaseR - 1.5, 1.4, Math.pow(s, 0.92));
        const rad = Math.max(0.8, (baseRad - crease1 - crease2 - slouchSide) * lobeMod);

        // Tilt ring cross-section smoothly along the curved crown tangent
        const bendTiltZ = s * (0.58 + crumple * 0.18);
        const lxLocal = sinT * rad;
        const lzLocal = cosT * rad * 0.95;
        const lyCrease =
          Math.sin(s * Math.PI * 3.0) * sinT * 1.8 * crumple +
          Math.cos(theta * 2) * gauss(s, 0.42, 0.15) * 1.4;

        hx = spineX + lxLocal * Math.cos(bendTiltZ) - lyCrease * Math.sin(bendTiltZ);
        hy = spineY + lxLocal * Math.sin(bendTiltZ) + lyCrease * Math.cos(bendTiltZ);
        hz = spineZ + lzLocal;
      }

      hatToWorld(hx, hy, hz, _tmp3A);
      const idx = r * HAT_COLS + c;
      hatPos[idx * 3] = _tmp3A[0];
      hatPos[idx * 3 + 1] = _tmp3A[1];
      hatPos[idx * 3 + 2] = _tmp3A[2];
    }
  }

  // Final tip pole of the floppy crumpled hat
  {
    const crumple = 0.55 + volAmt * 0.75;
    const tipX = -(25.0 + crumple * 10.0) - 3.2 - outfit._hatLagYaw * 0.65;
    const tipY = 11.3 + 44.0 - Math.pow(0.48, 1.6) * (24.0 + crumple * 6.0) - 2.2;
    const tipZ = -14.0 - 1.5;
    hatToWorld(tipX, tipY, tipZ, _tmp3A);
    const tipIdx = HAT_COLS * HAT_ROWS;
    hatPos[tipIdx * 3] = _tmp3A[0];
    hatPos[tipIdx * 3 + 1] = _tmp3A[1];
    hatPos[tipIdx * 3 + 2] = _tmp3A[2];
  }

  // Stamp Gold Hatband Lozenge & Brim Star Studs on the Hat
  {
    const axHat: Vec3 = [rX * hatScale, rY * hatScale, rZ * hatScale];
    const ayHat: Vec3 = [upX * hatScale, upY * hatScale, upZ * hatScale];
    const azHat: Vec3 = [fX * hatScale, fY * hatScale, fZ * hatScale];
    const zeroHatStuds = (startVert: number, countVert: number) => {
      for (let k = startVert * 3; k < (startVert + countVert) * 3; k++) metalPos[k] = 0;
    };

    if (showHat) {
      // Front hatband diamond lozenge (slot 2: verts 12..17)
      hatToWorld(0, 6.2, crownBaseR + 1.2, _tmp3A);
      stampOrientedTemplate(tpl.metalDiamondBase.subarray(12 * 3, 18 * 3), metalPos, 12, _tmp3A[0], _tmp3A[1], _tmp3A[2], axHat, ayHat, azHat);
      // Brim star 1 on front-right brim (slot 3: verts 18..23)
      hatToWorld(-24, -1.6, 36, _tmp3A);
      stampOrientedTemplate(tpl.metalDiamondBase.subarray(18 * 3, 24 * 3), metalPos, 18, _tmp3A[0], _tmp3A[1], _tmp3A[2], axHat, ayHat, azHat);
      // Brim star 2 (slot 4: verts 24..29)
      hatToWorld(-31, -2.4, 30, _tmp3A);
      stampOrientedTemplate(tpl.metalDiamondBase.subarray(24 * 3, 30 * 3), metalPos, 24, _tmp3A[0], _tmp3A[1], _tmp3A[2], axHat, ayHat, azHat);
      // Side hatband diamond (slot 5: verts 30..35)
      hatToWorld(-14.5, 6.4, crownBaseR * 0.72, _tmp3A);
      stampOrientedTemplate(tpl.metalDiamondBase.subarray(30 * 3, 36 * 3), metalPos, 30, _tmp3A[0], _tmp3A[1], _tmp3A[2], axHat, ayHat, azHat);
    } else {
      zeroHatStuds(12, 24);
    }
  }

  // =========================================================================
  // 4. TWISTED WOODEN HEART-CRYSTAL MAGE STAFF (Anchored to Right Hand Grip)
  // =========================================================================
  const showStaff = Boolean(state.staffEnabled);
  outfit.parts.crystal.visible = showStaff || pouchesActive;
  outfit.parts.leatherWood.visible = showStaff || beltActive;
  outfit.parts.metal.visible = showCape || showDress || showHat || showStaff;

  const grip = liveRig?.handR ?? [-176 * childScale, -100 * childScale, 10 * childScale];
  const wrist = liveRig?.wrR ?? [-149 * childScale, -72 * childScale, 4 * childScale];

  // Build clean staff orientation frame in right hand:
  // In idle/walk/etc., gentle outward magic-staff stance with shaft tip near ground & crystal framing shoulder/hat
  let sxDir = -0.14;
  let syDir = 0.98;
  let szDir = 0.14;
  let spinTilt = 0;

  if (action === 'staffSpin') {
    const spU = ((t / 4.6) % 1 + 1) % 1;
    // Smooth dramatic twirl synced to ARM_STAFF_SPIN_KFS
    const twirlAngle = spU * Math.PI * 2 * 2.0;
    const handVecX = grip[0] - wrist[0];
    const handVecY = grip[1] - wrist[1];
    const handVecZ = grip[2] - wrist[2];
    const hl = Math.hypot(handVecX, handVecY, handVecZ) || 1;
    // Perpendicular plane to forearm/hand for crisp twirl arc
    sxDir = Math.sin(twirlAngle) * 0.65 - 0.12;
    syDir = Math.cos(twirlAngle) * 0.78 + 0.18;
    szDir = Math.sin(twirlAngle * 0.5) * 0.35 + 0.18 + (handVecZ / hl) * 0.15;
    spinTilt = twirlAngle * 0.35;
  } else if (action === 'walk') {
    const stepSwing = Math.sin(walkPhase) * 0.16;
    sxDir = -0.16;
    syDir = 0.96;
    szDir = 0.18 + stepSwing;
  } else if (action === 'sit') {
    sxDir = -0.18;
    syDir = 0.95;
    szDir = 0.24;
  } else {
    // Follow right hand subtle swing on arm actions (armT, heartHead, etc.)
    const hx = grip[0] - wrist[0];
    const hy = grip[1] - wrist[1];
    const hz = grip[2] - wrist[2];
    const hl = Math.hypot(hx, hy, hz) || 1;
    if (armK && action !== 'idle') {
      // Cross perpendicular to hand forward direction so staff stays cradled nicely in palm
      sxDir = -hy / hl * 0.35 - 0.12;
      syDir = Math.abs(hx / hl) * 0.85 + 0.35;
      szDir = 0.22 + (hz / hl) * 0.25;
    }
  }

  const dl = Math.hypot(sxDir, syDir, szDir) || 1;
  const sUp: Vec3 = [(sxDir / dl) * childScale, (syDir / dl) * childScale, (szDir / dl) * childScale];
  // Construct right & forward orthogonal vectors around sUp
  const refFx = Math.sin(spinTilt);
  const refFz = Math.cos(spinTilt);
  let rSx = (sUp[1] * refFz - sUp[2] * 0) * invChildScale;
  let rSy = (sUp[2] * refFx - sUp[0] * refFz) * invChildScale;
  let rSz = (sUp[0] * 0 - sUp[1] * refFx) * invChildScale;
  const rSL = Math.hypot(rSx, rSy, rSz) || 1;
  rSx /= rSL; rSy /= rSL; rSz /= rSL;
  const sRight: Vec3 = [rSx * childScale, rSy * childScale, rSz * childScale];
  const sFwd: Vec3 = [
    (sRight[1] * sUp[2] - sRight[2] * sUp[1]) * invChildScale,
    (sRight[2] * sUp[0] - sRight[0] * sUp[2]) * invChildScale,
    (sRight[0] * sUp[1] - sRight[1] * sUp[0]) * invChildScale,
  ];

  // Scale staff gracefully so bottom kisses ground in standing idle (~300u below handR) and heart crowns nicely
  const staffLengthScale = 0.96;
  const floorY = CHILD_FLOOR_Y + 2.0;
  let gripLiftAlongStaff = 0;
  if (action === 'sit' || action === 'walk' || action === 'idle') {
    const projectedTipY = grip[1] + sUp[1] * (-324 * staffLengthScale);
    if (projectedTipY < floorY) {
      const upComp = Math.max(0.3, sUp[1] * invChildScale);
      gripLiftAlongStaff = Math.min(135, (floorY - projectedTipY) / (upComp * childScale));
    }
  }
  const staffAnchorX = grip[0] + sUp[0] * gripLiftAlongStaff;
  const staffAnchorY = grip[1] + sUp[1] * gripLiftAlongStaff;
  const staffAnchorZ = grip[2] + sUp[2] * gripLiftAlongStaff;

  if (showStaff) {
    stampOrientedTemplate(
      outfit._staffBasePos,
      lwPos,
      tpl.lwStaffStart,
      staffAnchorX, staffAnchorY, staffAnchorZ,
      sRight, sUp, sFwd,
      staffLengthScale
    );
    stampOrientedTemplate(
      outfit._staffMetalBasePos,
      metalPos,
      tpl.metalStaffStart,
      staffAnchorX, staffAnchorY, staffAnchorZ,
      sRight, sUp, sFwd,
      staffLengthScale
    );
    stampOrientedTemplate(
      outfit._staffCrystalBasePos,
      crysPos,
      tpl.crysStaffStart,
      staffAnchorX, staffAnchorY, staffAnchorZ,
      sRight, sUp, sFwd,
      staffLengthScale
    );
  } else {
    for (let k = tpl.lwStaffStart * 3; k < lwPos.length; k++) lwPos[k] = 0;
    for (let k = tpl.metalStaffStart * 3; k < metalPos.length; k++) metalPos[k] = 0;
    for (let k = tpl.crysStaffStart * 3; k < crysPos.length; k++) crysPos[k] = 0;
  }

  // Recompute smooth outward normals for every visible sub-mesh
  for (const partName of outfit.partOrder) {
    const p = outfit.parts[partName];
    if (p.visible) recomputePartNormals(p);
  }
}
