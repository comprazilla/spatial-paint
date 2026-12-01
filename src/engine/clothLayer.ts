import { clamp, gauss, lerp, smoothstep } from './deform';
import type {
  ActionType,
  ClothingColorId,
  ClothingLayerState,
  FacePoly,
  MeshShell,
  MorphState,
  NecklineStyleId,
  SkinLayerState,
  Vertex3D,
} from './types';

export const DEFAULT_CLOTHING_LAYER: ClothingLayerState = {
  enabled: true,
  color: 'linho',
  looseness: 0.45,
  breeze: 0.0, // Calm by default: idle moves ONLY with breathing!
  necklineStyle: 'redondo',
  necklineDepth: 0.42,
  showMagneticPins: false,
};

export interface ClothPalette {
  label: string;
  swatch: string;
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  inner: [number, number, number];
  trim: [number, number, number];
}

export const CLOTH_PALETTES: Record<ClothingColorId, ClothPalette> = {
  linho: {
    label: 'Linho Off-White',
    swatch: '#f2ebe0',
    lit: [252, 248, 240],
    mid: [232, 224, 212],
    shd: [184, 174, 162],
    deep: [128, 120, 114],
    inner: [108, 102, 98],
    trim: [204, 195, 182],
  },
  carvao: {
    label: 'Grafite Leve',
    swatch: '#3a414d',
    lit: [118, 128, 144],
    mid: [70, 78, 92],
    shd: [42, 48, 58],
    deep: [22, 26, 34],
    inner: [16, 19, 26],
    trim: [92, 102, 118],
  },
  terracota: {
    label: 'Terracota',
    swatch: '#c96f55',
    lit: [238, 152, 124],
    mid: [202, 110, 84],
    shd: [148, 70, 52],
    deep: [96, 40, 32],
    inner: [78, 32, 26],
    trim: [176, 88, 64],
  },
  azul: {
    label: 'Azul Névoa',
    swatch: '#7d9db8',
    lit: [182, 208, 232],
    mid: [130, 162, 190],
    shd: [84, 112, 140],
    deep: [52, 72, 96],
    inner: [42, 58, 78],
    trim: [108, 138, 168],
  },
  rosa: {
    label: 'Rosa Pétala',
    swatch: '#dfb0b6',
    lit: [250, 216, 222],
    mid: [222, 172, 180],
    shd: [174, 122, 134],
    deep: [124, 80, 94],
    inner: [102, 64, 78],
    trim: [198, 146, 156],
  },
};

export interface MagneticPin {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  zone: 'ombro' | 'busto' | 'costas' | 'cava';
}

const N_THETA = 48; // 7.5-degree angular steps for silky neckline, armhole & pleats
const ROW_T: readonly number[] = [
  0.0,
  0.032,
  0.095,
  0.175,
  0.265,
  0.36,
  0.46,
  0.56,
  0.66,
  0.76,
  0.85,
  0.925,
  0.968,
  1.0,
];
const N_ROWS = ROW_T.length; // 14 rows -> 13 vertical bands
const N_STRAP_W = 3; // 3 vertices across strap width (2 quads wide)
const N_STRAP_S = 12; // 12 segments wrapping tightly & smoothly over collarbone & trapezius

// Column indices on 48-step torso ring where front/back straps attach seamlessly (7.5 deg/step)
const STRAP_POS_FRONT = [5, 6, 7];
const STRAP_POS_BACK = [19, 18, 17];
const STRAP_NEG_FRONT = [43, 42, 41];
const STRAP_NEG_BACK = [29, 30, 31];

const Y_BAND_MIN = -114;
const Y_BAND_MAX = 94;
const Y_BAND_COUNT = 16;
const Y_BAND_STEP = (Y_BAND_MAX - Y_BAND_MIN) / Y_BAND_COUNT;

interface CachedBodyTorso {
  shell: MeshShell;
  /** Flattened triangle vertex indices [a0,b0,c0, a1,b1,c1, ...] for torso raycasting */
  torsoTris: Int32Array;
  /** Flattened triangle vertex indices for shoulder-top downward raycasting */
  shoulderTris: Int32Array;
  /** Unique torso vertex indices needing local upright coordinate copy per frame */
  usedVerts: Int32Array;
}

export interface TankTopShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** 0 = main fabric, 1 = narrow neckline/armhole/hem stitched rib trim */
  fTrimTag: Uint8Array;
  /** 0 = lower/main torso (two-sided hem), 1 = upper magnetic rim / straps (front-only to avoid slivers) */
  fSingleSided: Uint8Array;
  /** Live 3D magnetic anchor points on shoulders, upper bust, upper back & armholes */
  magneticPins: MagneticPin[];
  /** Projected 2D screen coords filled per viewport */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  /** Reusable buffers (zero per-frame heap churn) */
  _cache: CachedBodyTorso | null;
  _locX: Float32Array;
  _locY: Float32Array;
  _locZ: Float32Array;
  _yBuckets: number[][];
  _upperSupportR: Float32Array;
  _hemTargetR: Float32Array;
  _surfR: Float32Array;
  _strapVertsPos: number[][];
  _strapVertsNeg: number[][];
}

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

/**
 * Spine center Z axis in upright local torso space.
 * Follows the real S-curve of the female_base_1650v torso so horizontal radial rays hit cleanly at all heights.
 */
function spineCenterZ(y: number): number {
  if (y > 46) return lerp(2.0, -14.0, smoothstep(46, 82, y));
  if (y > -20) return lerp(4.5, 2.0, smoothstep(-20, 46, y));
  return lerp(-9.5, 4.5, smoothstep(-98, -20, y));
}

/**
 * Computes top neckline & curved armhole height yTop(theta) according to the active Neckline System
 * (Decote Redondo / Em V / Reto / Alto + continuous depth slider).
 * Because row 0 is magnetically snapped onto the real torso mesh, ANY neckline shape & depth
 * glides flush along her upper bust, sternum, collarbone & upper back with ZERO air gap!
 */
function tankTopUpperY(
  theta: number,
  style: NecklineStyleId,
  depth: number
): number {
  let a = theta;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  const absA = Math.abs(a); // 0 = front center, PI/2 = underarm, PI = back center
  const d = clamp(depth, 0, 1);

  const strapRootFrontY = 63.0;
  const strapRootBackY = 63.0;

  // 1. Front Neckline (0 .. 0.655 rad / 0..37.5 deg)
  if (absA < 0.66) {
    const t = clamp(absA / 0.66, 0, 1); // 0 at center sternum -> 1 at strap root
    if (style === 'v') {
      // Crisp graceful V-neck plunge sliding directly along sternum/upper bust
      const vBottom = lerp(55.5, 29.0, d);
      return lerp(vBottom, strapRootFrontY, Math.pow(t, 1.08));
    }
    if (style === 'quadrado') {
      // Square / straight neckline: flat across upper bust, curving sharply up into the straps
      const sqY = lerp(56.5, 36.5, d);
      return lerp(sqY, strapRootFrontY, Math.pow(smoothstep(0.55, 1.0, t), 1.3));
    }
    if (style === 'alto') {
      // High-neck / boat-neck modern tank sitting near collarbones
      const hiY = lerp(67.5, 57.5, d);
      return lerp(hiY, strapRootFrontY, t * t);
    }
    // Default 'redondo': classic U-scoop neckline
    const uBottom = lerp(56.5, 33.5, d);
    return lerp(uBottom, strapRootFrontY, Math.pow(t, 1.85));
  }

  // 2. Front strap root crest (37.5..52.5 deg)
  if (absA < 0.94) {
    const t = (absA - 0.66) / (0.94 - 0.66);
    return lerp(strapRootFrontY, 60.5, smoothstep(0.35, 1.0, t));
  }

  // 3. Curved armhole dipping smoothly below armpit (52.5..127.5 deg)
  if (absA < 2.22) {
    const dSide = Math.abs(absA - Math.PI * 0.5) / 0.65;
    const u = clamp(dSide, 0, 1);
    return lerp(25.5, 60.8, u * u * (3 - 2 * u));
  }

  // 4. Back strap root crest (127.5..142.5 deg)
  if (absA < 2.5) {
    const t = (absA - 2.22) / (2.5 - 2.22);
    return lerp(60.8, strapRootBackY, smoothstep(0, 0.5, t));
  }

  // 5. Back neckline (142.5..180 deg) — adapts gently with neckline style & depth
  const tBack = clamp((Math.PI - absA) / (Math.PI - 2.5), 0, 1); // 0 at spine -> 1 at back strap root
  if (style === 'alto') {
    const hiBack = lerp(66.5, 59.0, d);
    return lerp(hiBack, strapRootBackY, tBack * tBack);
  }
  const backBottom = lerp(59.0, 40.5, d * 0.85);
  return lerp(backBottom, strapRootBackY, Math.pow(tBack, 1.65));
}

function tankTopHemY(theta: number): number {
  const sideLift = Math.pow(Math.sin(theta), 2) * 8.0;
  return -82.0 + sideLift;
}

/**
 * Creates the independent 3D Tank Top quad garment mesh (Camada 2).
 */
export function createTankTopShell(): TankTopShell {
  const verts: Vertex3D[] = [];
  const faces: FacePoly[] = [];
  const trimFlags: number[] = [];
  const singleSidedFlags: number[] = [];

  const torsoIdx = (r: number, j: number) =>
    r * N_THETA + (((j % N_THETA) + N_THETA) % N_THETA);

  for (let r = 0; r < N_ROWS; r++) {
    for (let j = 0; j < N_THETA; j++) {
      verts.push({ x: 0, y: 0, z: 0, sym: j === 0 || j === N_THETA / 2 });
    }
  }

  const isStrapRootCol = (j: number) =>
    j === 5 || j === 6 || j === 17 || j === 18 || j === 29 || j === 30 || j === 41 || j === 42;

  for (let r = 0; r < N_ROWS - 1; r++) {
    const isBotTrim = r === N_ROWS - 2;
    // Upper magnetic-locked rows (r <= 4) sit flush on skin -> single-sided prevents ugly interior slivers!
    // Lower waist & flowing hem (r >= 5) stay two-sided so the dark interior hem underside is visible!
    const isSingle = r <= 4 ? 1 : 0;
    for (let j = 0; j < N_THETA; j++) {
      const jNext = (j + 1) % N_THETA;
      const a = torsoIdx(r, j);
      const b = torsoIdx(r + 1, j);
      const c = torsoIdx(r + 1, jNext);
      const d = torsoIdx(r, jNext);
      faces.push({ v: [a, b, c, d], block: 'cloth_tank' });
      const isTopTrim = r === 0 && !isStrapRootCol(j);
      trimFlags.push(isTopTrim || isBotTrim ? 1 : 0);
      singleSidedFlags.push(isSingle);
    }
  }

  const buildStrap = (
    frontCols: number[],
    backCols: number[],
    flipWinding: boolean
  ): number[][] => {
    const grid: number[][] = [];
    for (let s = 0; s <= N_STRAP_S; s++) {
      const row: number[] = [];
      for (let k = 0; k < N_STRAP_W; k++) {
        if (s === 0) {
          row.push(torsoIdx(0, frontCols[k]));
        } else if (s === N_STRAP_S) {
          row.push(torsoIdx(0, backCols[k]));
        } else {
          row.push(verts.length);
          verts.push({ x: 0, y: 0, z: 0, sym: false });
        }
      }
      grid.push(row);
    }

    for (let s = 0; s < N_STRAP_S; s++) {
      for (let k = 0; k < N_STRAP_W - 1; k++) {
        const a = grid[s][k];
        const b = grid[s][k + 1];
        const c = grid[s + 1][k + 1];
        const d = grid[s + 1][k];
        faces.push({
          v: flipWinding ? [a, d, c, b] : [a, b, c, d],
          block: 'cloth_strap',
        });
        trimFlags.push(0);
        // Straps are magnetically locked flush to the collarbone & trapezius -> always single-sided!
        singleSidedFlags.push(1);
      }
    }
    return grid;
  };

  const _strapVertsPos = buildStrap(STRAP_POS_FRONT, STRAP_POS_BACK, false);
  const _strapVertsNeg = buildStrap(STRAP_NEG_FRONT, STRAP_NEG_BACK, true);

  const V = verts.length;
  const F = faces.length;
  const fTrimTag = new Uint8Array(F);
  const fSingleSided = new Uint8Array(F);
  for (let i = 0; i < F; i++) {
    fTrimTag[i] = trimFlags[i];
    fSingleSided[i] = singleSidedFlags[i];
  }

  const _yBuckets: number[][] = [];
  for (let b = 0; b < Y_BAND_COUNT; b++) _yBuckets.push([]);

  return {
    verts,
    faces,
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fTrimTag,
    fSingleSided,
    magneticPins: [],
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    _cache: null,
    _locX: new Float32Array(0),
    _locY: new Float32Array(0),
    _locZ: new Float32Array(0),
    _yBuckets,
    _upperSupportR: new Float32Array(N_THETA),
    _hemTargetR: new Float32Array(N_THETA),
    _surfR: new Float32Array(N_ROWS * N_THETA),
    _strapVertsPos,
    _strapVertsNeg,
  };
}

function ensureTorsoCache(cloth: TankTopShell, bodyShell: MeshShell): CachedBodyTorso {
  if (cloth._cache && cloth._cache.shell === bodyShell) return cloth._cache;

  const armSide = bodyShell.rig.armSide;
  const legW = bodyShell.rig.legWeight;
  const rx = bodyShell.restX;
  const ry = bodyShell.restY;
  const faces = bodyShell.faces;

  const torsoList: number[] = [];
  const shoulderList: number[] = [];
  const usedSet = new Uint8Array(bodyShell.verts.length);

  const addTri = (a: number, b: number, c: number) => {
    if (armSide[a] !== 0 || armSide[b] !== 0 || armSide[c] !== 0) return;
    if (legW[a] > 0.65 || legW[b] > 0.65 || legW[c] > 0.65) return;

    const minY = Math.min(ry[a], ry[b], ry[c]);
    const maxY = Math.max(ry[a], ry[b], ry[c]);
    if (maxY < Y_BAND_MIN - 4 || minY > Y_BAND_MAX + 4) return;

    const maxAbsX = Math.max(Math.abs(rx[a]), Math.abs(rx[b]), Math.abs(rx[c]));
    if (maxAbsX > 76) return;

    torsoList.push(a, b, c);
    usedSet[a] = 1;
    usedSet[b] = 1;
    usedSet[c] = 1;

    if (maxY >= 46 && maxAbsX >= 14 && Math.min(Math.abs(rx[a]), Math.abs(rx[b]), Math.abs(rx[c])) <= 52) {
      shoulderList.push(a, b, c);
    }
  };

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 3) {
      addTri(fv[0], fv[1], fv[2]);
    } else if (fv.length >= 4) {
      for (let k = 1; k < fv.length - 1; k++) {
        addTri(fv[0], fv[k], fv[k + 1]);
      }
    }
  }

  const usedArr: number[] = [];
  for (let i = 0; i < usedSet.length; i++) {
    if (usedSet[i]) usedArr.push(i);
  }

  const cache: CachedBodyTorso = {
    shell: bodyShell,
    torsoTris: new Int32Array(torsoList),
    shoulderTris: new Int32Array(shoulderList),
    usedVerts: new Int32Array(usedArr),
  };
  cloth._cache = cache;

  if (cloth._locX.length < bodyShell.verts.length) {
    cloth._locX = new Float32Array(bodyShell.verts.length);
    cloth._locY = new Float32Array(bodyShell.verts.length);
    cloth._locZ = new Float32Array(bodyShell.verts.length);
  }
  return cache;
}

/**
 * Updates the 3D Tank Top using EXACT 3D triangle-surface magnetic snapping on the shoulders,
 * upper bust, neckline, upper back, and armholes, combined with natural waist/hem drape and
 * calm breathing-only idle motion (optional breeze + lively motion on walk/sit/jump/lie).
 */
export function updateTankTopPose(
  cloth: TankTopShell,
  bodyShell: MeshShell,
  action: ActionType,
  t: number,
  morphs: MorphState,
  skinLayer: SkinLayerState,
  clothState: ClothingLayerState,
  shortsEnabled = false
): void {
  if (!clothState.enabled) return;

  const cache = ensureTorsoCache(cloth, bodyShell);
  const locX = cloth._locX;
  const locY = cloth._locY;
  const locZ = cloth._locZ;
  const bVerts = bodyShell.verts;

  // Action timing constants matching deform.ts exactly
  const walkPhase = t * 5.2;
  const walkSin = Math.sin(walkPhase);
  const walkCos = Math.cos(walkPhase);
  const jumpPhase = Math.abs(Math.sin(t * 3.4));
  const globalWalkY = action === 'walk' ? Math.abs(walkCos) * 5.5 - 3.5 : 0;
  const globalSitY = action === 'sit' ? -108 : 0;
  const globalJumpY = action === 'jump' ? jumpPhase * 68 : 0;
  const breath = Math.sin(t * 2.05);

  // 1. Copy live deformed torso vertices into upright local space (undo global vertical/lie shift)
  const usedVerts = cache.usedVerts;
  for (let i = 0; i < usedVerts.length; i++) {
    const vi = usedVerts[i];
    const bv = bVerts[vi];
    locX[vi] = bv.x;
    if (action === 'lie') {
      const [uy, uz] = rotAroundPivotX(bv.y + 150, bv.z, -115, 0, Math.PI * 0.5);
      locY[vi] = uy;
      locZ[vi] = uz;
    } else {
      locY[vi] = bv.y - (globalWalkY + globalSitY + globalJumpY);
      locZ[vi] = bv.z;
    }
  }

  // Build fast 16-band Y bucket index over live torso triangles for exact raycasting
  const yBuckets = cloth._yBuckets;
  for (let b = 0; b < Y_BAND_COUNT; b++) yBuckets[b].length = 0;

  const tTris = cache.torsoTris;
  const nTorsoTris = tTris.length / 3;
  for (let ti = 0; ti < nTorsoTris; ti++) {
    const i3 = ti * 3;
    const y0 = locY[tTris[i3]];
    const y1 = locY[tTris[i3 + 1]];
    const y2 = locY[tTris[i3 + 2]];
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    const b0 = clamp(Math.floor((minY - Y_BAND_MIN) / Y_BAND_STEP), 0, Y_BAND_COUNT - 1);
    const b1 = clamp(Math.floor((maxY - Y_BAND_MIN) / Y_BAND_STEP), 0, Y_BAND_COUNT - 1);
    for (let b = b0; b <= b1; b++) yBuckets[b].push(i3);
  }

  // Exact Möller–Trumbore horizontal radial raycast from spine axis (0, y, cz) along (sinT, 0, cosT)
  const raycastTorsoR = (y: number, sinT: number, cosT: number): number => {
    const cz = spineCenterZ(y);
    const band = clamp(Math.floor((y - Y_BAND_MIN) / Y_BAND_STEP), 0, Y_BAND_COUNT - 1);
    const bucket = yBuckets[band];
    let bestT = -1;
    const eps = 0.03;

    for (let k = 0; k < bucket.length; k++) {
      const i3 = bucket[k];
      const a = tTris[i3];
      const b = tTris[i3 + 1];
      const c = tTris[i3 + 2];

      const y0 = locY[a];
      const y1 = locY[b];
      const y2 = locY[c];
      if ((y0 < y - 0.15 && y1 < y - 0.15 && y2 < y - 0.15) || (y0 > y + 0.15 && y1 > y + 0.15 && y2 > y + 0.15)) {
        continue;
      }

      const x0 = locX[a];
      const z0 = locZ[a];
      const e1x = locX[b] - x0;
      const e1y = y1 - y0;
      const e1z = locZ[b] - z0;
      const e2x = locX[c] - x0;
      const e2y = y2 - y0;
      const e2z = locZ[c] - z0;

      // h = D x e2 where D = (sinT, 0, cosT)
      const hx = -cosT * e2y;
      const hy = cosT * e2x - sinT * e2z;
      const hz = sinT * e2y;

      const det = e1x * hx + e1y * hy + e1z * hz;
      if (Math.abs(det) < 1e-6) continue;
      const invDet = 1 / det;

      const sx = -x0;
      const sy = y - y0;
      const sz = cz - z0;
      const u = (sx * hx + sy * hy + sz * hz) * invDet;
      if (u < -eps || u > 1 + eps) continue;

      const qx = sy * e1z - sz * e1y;
      const qy = sz * e1x - sx * e1z;
      const qz = sx * e1y - sy * e1x;
      const v = (sinT * qx + cosT * qz) * invDet;
      if (v < -eps || u + v > 1 + eps) continue;

      const tHit = (e2x * qx + e2y * qy + e2z * qz) * invDet;
      if (tHit > 4 && tHit > bestT) {
        bestT = tHit;
      }
    }
    return bestT;
  };

  // Exact vertical downward raycast onto shoulder/collarbone/trapezius triangles at (x, z)
  const sTris = cache.shoulderTris;
  const nShoulderTris = sTris.length / 3;
  const raycastShoulderDown = (x: number, z: number): { y: number; nx: number; ny: number; nz: number; hit: boolean } => {
    let bestY = -1e9;
    let bnx = 0;
    let bny = 1;
    let bnz = 0;
    const eps = 0.045;

    for (let ti = 0; ti < nShoulderTris; ti++) {
      const i3 = ti * 3;
      const a = sTris[i3];
      const b = sTris[i3 + 1];
      const c = sTris[i3 + 2];

      const x0 = locX[a];
      const x1 = locX[b];
      const x2 = locX[c];
      if ((x0 < x - 1 && x1 < x - 1 && x2 < x - 1) || (x0 > x + 1 && x1 > x + 1 && x2 > x + 1)) continue;

      const z0 = locZ[a];
      const z1 = locZ[b];
      const z2 = locZ[c];
      if ((z0 < z - 1 && z1 < z - 1 && z2 < z - 1) || (z0 > z + 1 && z1 > z + 1 && z2 > z + 1)) continue;

      const area = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
      if (Math.abs(area) < 1e-4) continue;
      const invA = 1 / area;

      const w0 = ((x1 - x) * (z2 - z) - (x2 - x) * (z1 - z)) * invA;
      if (w0 < -eps || w0 > 1 + eps) continue;
      const w1 = ((x2 - x) * (z0 - z) - (x0 - x) * (z2 - z)) * invA;
      if (w1 < -eps || w1 > 1 + eps) continue;
      const w2 = 1 - w0 - w1;
      if (w2 < -eps || w2 > 1 + eps) continue;

      const y0 = locY[a];
      const y1 = locY[b];
      const y2 = locY[c];
      const hitY = w0 * y0 + w1 * y1 + w2 * y2;
      if (hitY > bestY) {
        bestY = hitY;
        const e1x = x1 - x0;
        const e1y = y1 - y0;
        const e1z = z1 - z0;
        const e2x = x2 - x0;
        const e2y = y2 - y0;
        const e2z = z2 - z0;
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        if (ny < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const nl = Math.hypot(nx, ny, nz) || 1;
        bnx = nx / nl;
        bny = ny / nl;
        bnz = nz / nl;
      }
    }
    return { y: bestY, nx: bnx, ny: bny, nz: bnz, hit: bestY > -1e8 };
  };

  // 2. Raycast exact live body radius for every cloth grid point (r, j)
  const looseness = clamp(clothState.looseness, 0, 1);
  const breeze = clamp(clothState.breeze, 0, 1);
  const fitTight = 1 - looseness;
  const neckStyle = clothState.necklineStyle ?? 'redondo';
  const neckDepth = clamp(clothState.necklineDepth ?? 0.42, 0, 1);

  const surfR = cloth._surfR;
  const yTopArr = new Float32Array(N_THETA);
  const yBotArr = new Float32Array(N_THETA);

  for (let j = 0; j < N_THETA; j++) {
    const theta = (j / N_THETA) * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const yTop = tankTopUpperY(theta, neckStyle, neckDepth);
    const yBot = tankTopHemY(theta);
    yTopArr[j] = yTop;
    yBotArr[j] = yBot;

    for (let r = 0; r < N_ROWS; r++) {
      const vRow = ROW_T[r];
      const y = lerp(yTop, yBot, vRow);
      let rad = raycastTorsoR(y, sinT, cosT);

      // Local micro-convexity probe on body surface (keeps convex bust/scapula facets from poking through
      // WITHOUT smearing bust apex upward into the neckline!)
      if (r >= 1 && rad > 0) {
        const isBustZone = r >= 2 && cosT > 0.35 && y >= 14 && y <= 42;
        const dyProbe = isBustZone ? 3.4 : r === 1 ? 0.9 : r === 2 ? 1.4 : 2.2;
        const rUp = raycastTorsoR(y + dyProbe, sinT, cosT);
        const rDn = raycastTorsoR(y - dyProbe, sinT, cosT);
        const wUp = isBustZone ? 0.72 : r === 1 ? 0.25 : 0.5;
        const wDn = isBustZone ? 0.78 : r === 1 ? 0.35 : r === 2 ? 0.45 : 0.6;
        if (rUp > rad) rad = lerp(rad, rUp, wUp);
        if (rDn > rad) rad = lerp(rad, rDn, wDn);
      }

      surfR[r * N_THETA + j] = rad;
    }
  }

  // Fill any rare raycast miss cleanly from immediate neighbors
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 0; r < N_ROWS; r++) {
      for (let j = 0; j < N_THETA; j++) {
        const idx = r * N_THETA + j;
        if (surfR[idx] > 4) continue;
        let sum = 0;
        let cnt = 0;
        const jl = (j + N_THETA - 1) % N_THETA;
        const jr = (j + 1) % N_THETA;
        if (surfR[r * N_THETA + jl] > 4) {
          sum += surfR[r * N_THETA + jl];
          cnt++;
        }
        if (surfR[r * N_THETA + jr] > 4) {
          sum += surfR[r * N_THETA + jr];
          cnt++;
        }
        if (r > 0 && surfR[(r - 1) * N_THETA + j] > 4) {
          sum += surfR[(r - 1) * N_THETA + j];
          cnt++;
        }
        if (r < N_ROWS - 1 && surfR[(r + 1) * N_THETA + j] > 4) {
          sum += surfR[(r + 1) * N_THETA + j];
          cnt++;
        }
        if (cnt > 0) surfR[idx] = sum / cnt;
      }
    }
  }

  // Non-mutating 1-neighbor angular chord safety (reads from row snapshot so it NEVER cascades around the ring!)
  const rowSnap = new Float32Array(N_THETA);
  for (let r = 1; r < N_ROWS; r++) {
    const rowOff = r * N_THETA;
    for (let j = 0; j < N_THETA; j++) rowSnap[j] = surfR[rowOff + j];
    const chordFactor = r === 1 ? 0.985 : 0.992;
    for (let j = 0; j < N_THETA; j++) {
      const jl = (j + N_THETA - 1) % N_THETA;
      const jr = (j + 1) % N_THETA;
      surfR[rowOff + j] = Math.max(rowSnap[j], Math.max(rowSnap[jl], rowSnap[jr]) * chordFactor);
    }
  }

  // 3. Precompute upper-body drape support (bust apex & shoulder blades) & hem targets
  const upperSupportR = cloth._upperSupportR;
  const hemTargetR = cloth._hemTargetR;
  const skinExtra = clamp(skinLayer.thickness, 0, 1) * 0.35;
  const baseBodyClearance = lerp(2.55, 3.25, looseness) + skinExtra;
  const magneticRimClearance = 2.15 + skinExtra * 0.4; // Flush magnetic lock on neckline, upper bust & upper back without skin poke-through!

  // Measure bust peak radius directly at y = 26..30, j = 4..6 (30..45 deg)
  const bustPeakR = Math.max(
    raycastTorsoR(28, Math.sin((4 / N_THETA) * Math.PI * 2), Math.cos((4 / N_THETA) * Math.PI * 2)),
    raycastTorsoR(26, Math.sin((5 / N_THETA) * Math.PI * 2), Math.cos((5 / N_THETA) * Math.PI * 2)),
    raycastTorsoR(28, Math.sin((6 / N_THETA) * Math.PI * 2), Math.cos((6 / N_THETA) * Math.PI * 2))
  );

  for (let j = 0; j < N_THETA; j++) {
    const theta = (j / N_THETA) * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const isFront = cosT > 0;

    const rBust = Math.max(raycastTorsoR(28, sinT, cosT), raycastTorsoR(22, sinT, cosT));
    const rBlade = Math.max(raycastTorsoR(36, sinT, cosT), raycastTorsoR(26, sinT, cosT));
    const rHip = surfR[(N_ROWS - 1) * N_THETA + j];

    let a = theta > Math.PI ? theta - Math.PI * 2 : theta;
    const absA = Math.abs(a);
    let rSupport = isFront ? rBust : rBlade;
    if (absA < 0.48 && bustPeakR > 10) {
      const bridgeW = smoothstep(0.48, 0.0, absA);
      const bridgeAmt = lerp(0.4, 0.72, looseness);
      rSupport = Math.max(rSupport, lerp(rSupport, bustPeakR * 0.96, bridgeW * bridgeAmt));
    }

    upperSupportR[j] = rSupport + baseBodyClearance;
    const flare = lerp(0.3, 11.2, looseness) + looseness * (isFront ? 1.0 : 2.0);
    const hipSlack = lerp(0.15, 2.4, looseness);
    hemTargetR[j] = Math.max(
      rHip + baseBodyClearance + hipSlack,
      lerp(rHip + baseBodyClearance + hipSlack, rSupport * 0.94 + flare, Math.pow(looseness, 0.75))
    );
  }

  // 4. Motion physics:
  //    - When IDLE with breeze=0: ZERO artificial waving or swaying! Moves ONLY with real breathing!
  //    - When WALK/JUMP/SIT/LIE or breeze > 0: responsive lightweight fabric sway & ripple!
  const isIdle = action === 'idle';
  const idleBreeze = isIdle ? breeze : Math.max(breeze, 0.45);
  const motionLooseScale = lerp(0.16, 1.0, Math.pow(looseness, 0.7));
  const swayPhase = walkPhase - 0.85;

  const swayX = isIdle
    ? breeze > 0.001
      ? Math.sin(t * 1.45) * (breeze * 2.1) * motionLooseScale
      : 0
    : action === 'walk'
    ? Math.sin(swayPhase) * (3.6 + looseness * 3.2) * (0.45 + breeze * 0.65) * motionLooseScale
    : 0;

  const swayZ = isIdle
    ? breeze > 0.001
      ? Math.cos(t * 1.15 + 0.5) * (breeze * 1.55) * motionLooseScale
      : 0
    : action === 'walk'
    ? Math.cos(swayPhase * 2) * (1.8 + looseness * 1.7) * motionLooseScale
    : 0;

  // 5. Populate Main Torso Cloth Grid (N_ROWS x N_THETA)
  const verts = cloth.verts;
  const torsoIdx = (r: number, j: number) => r * N_THETA + j;

  for (let j = 0; j < N_THETA; j++) {
    const theta = (j / N_THETA) * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    let a = theta > Math.PI ? theta - Math.PI * 2 : theta;
    const absA = Math.abs(a);

    const yTop = yTopArr[j];
    const yBot = yBotArr[j];

    for (let r = 0; r < N_ROWS; r++) {
      const vRow = ROW_T[r];
      let y = lerp(yTop, yBot, vRow);
      const cz = spineCenterZ(y);

      let rBody = surfR[r * N_THETA + j];

      // Magnetic Surface-Anchor Lock weight:
      // Locks neckline (r=0,1), upper bust slope, upper back & armhole rim FLUSH onto real skin!
      const rimMag = r === 0 ? 1.0 : r === 1 ? 0.88 : r === 2 ? 0.48 : 0.0;
      const upperBackMag = cosT < -0.25 ? smoothstep(32, 54, y) * 0.88 : 0.0;
      const armholeMag = Math.abs(sinT) > 0.68 ? smoothstep(0.24, 0.0, vRow) * 0.92 : 0.0;
      const magW = clamp(Math.max(rimMag, upperBackMag, armholeMag), 0, 1);

      // Gentle cleavage bridge strictly BELOW the magnetic neckline rim (so neckline itself sits flush on skin!)
      if (absA < 0.46 && y >= 4 && y <= 44 && r >= 2 && bustPeakR > 10) {
        const valleyW =
          smoothstep(0.46, 0.0, absA) *
          smoothstep(4, 18, y) *
          smoothstep(44, 30, y) *
          (1 - magW * 0.88);
        const bridgeAmt = lerp(0.38, 0.72, looseness);
        rBody = Math.max(rBody, lerp(rBody, bustPeakR * 0.96, valleyW * bridgeAmt));
      }

      // Clearance interpolates from razor-flush 1.15 on magnetic anchors to safe body clearance below;
      // gently lifts over shorts waistband when both garments are worn together.
      const shortsClearance = shortsEnabled ? smoothstep(-34, -50, y) * 1.55 : 0;
      const localClearance = lerp(baseBodyClearance, magneticRimClearance, magW) + shortsClearance;
      const minSafeR = rBody + localClearance;

      // Gravity drape envelope below bust / shoulder blades (strictly suppressed where magW > 0!)
      const hangStartY = cosT > 0 ? 22 : 32;
      const hangT = smoothstep(hangStartY, yBot, y);
      const rDrape = lerp(upperSupportR[j], hemTargetR[j], Math.pow(hangT, 0.82));

      const drapeInfluence = hangT * Math.pow(looseness, 0.85) * 0.95 * (1 - magW);
      let rCloth = Math.max(minSafeR, lerp(minSafeR, rDrape, drapeInfluence));

      // Organic symmetric static drape pleats (tailored vertical folds below bust/blades, zero distortion on magnetic rim)
      const foldGrow = Math.pow(smoothstep(0.18, 1.0, vRow), 1.25) * (1 - magW);
      const staticPleats =
        Math.cos(theta * 6.0) * 1.25 +
        Math.cos(theta * 4.0) * 0.72 +
        Math.cos(theta * 8.0) * 0.45;

      // Dynamic wind/movement ripple: STRICTLY ZERO when idle with breeze = 0!
      let dynamicRipple = 0;
      if (!isIdle || breeze > 0.001) {
        const wavePhase1 = t * (1.85 + idleBreeze * 1.3);
        const wavePhase2 = t * (2.7 + idleBreeze * 1.45);
        const rippleAmp = isIdle
          ? breeze * 1.05
          : (0.28 + breeze * 0.95) * (action === 'walk' ? 1.45 : action === 'jump' ? 1.8 : 0.75);
        dynamicRipple =
          (Math.sin(theta * 3.0 - wavePhase1 + vRow * 2.4) * 1.2 +
            Math.cos(theta * 5.0 + wavePhase2 - vRow * 3.2) * 0.68) *
          rippleAmp *
          lerp(0.2, 1.0, Math.pow(looseness, 0.75));
      }

      const waistCrease =
        fitTight * gauss(y, -18, 20) * Math.sin(y * 0.48 + theta * 1.5) * 0.28 * (1 - magW);
      const pleatScale = lerp(0.12, 1.35, looseness);
      const pleatDelta = (staticPleats * pleatScale + dynamicRipple) * foldGrow + waistCrease;
      rCloth = Math.max(minSafeR, rCloth + pleatDelta);

      // Subtle sympathetic settling of hanging hem in sync with real breathing (only tiny 0.25 unit settle)
      if (isIdle && looseness > 0.15) {
        rCloth += breath * 0.22 * foldGrow * looseness;
      }

      // Jump airflow flare
      if (action === 'jump') {
        rCloth += jumpPhase * foldGrow * lerp(1.4, 8.8, looseness);
        y += jumpPhase * foldGrow * lerp(1.8, 4.8, looseness);
      }

      // Seated lap drape
      let sitLiftY = 0;
      let sitPushZ = 0;
      if (action === 'sit' && cosT > -0.1) {
        const frontW = smoothstep(-0.1, 0.75, cosT);
        const lapHemW = smoothstep(lerp(0.74, 0.66, looseness), 1.0, vRow);
        sitLiftY = frontW * lapHemW * lerp(9.5, 12.2, looseness);
        sitPushZ = frontW * lapHemW * lerp(6.5, 11.5, looseness);
        rCloth += frontW * Math.sin(lapHemW * Math.PI) * lerp(0.7, 1.5, looseness);
      }

      // Walking thigh kick clearance
      let stridePushZ = 0;
      let strideLiftY = 0;
      if (action === 'walk') {
        const lowerW = smoothstep(0.56, 1.0, vRow);
        const sideLegKick = (sinT >= 0 ? walkSin : -walkSin) * Math.abs(sinT);
        const frontKick = Math.max(0, sideLegKick) * Math.max(0, cosT);
        const backKick = Math.max(0, -sideLegKick) * Math.max(0, -cosT);
        stridePushZ =
          (frontKick * lerp(6.8, 9.5, looseness) - backKick * lerp(5.5, 8.0, looseness)) * lowerW;
        strideLiftY = (frontKick + backKick) * lerp(2.2, 3.6, looseness) * lowerW;
        rCloth +=
          (Math.abs(walkCos) * 0.6 + Math.abs(sideLegKick) * 1.6) *
          lowerW *
          lerp(0.45, 1.0, looseness);
      }

      // Hem vertical flutter (STRICTLY ZERO when idle & breeze=0!)
      let hemFlutterY = 0;
      if (!isIdle || breeze > 0.001) {
        const wavePhase1 = t * (1.85 + idleBreeze * 1.3);
        const amp = isIdle ? breeze * 1.4 : (0.45 + breeze * 1.2) * (action === 'walk' ? 1.4 : 0.8);
        hemFlutterY = Math.sin(theta * 3.0 - wavePhase1 * 1.15) * foldGrow * amp * motionLooseScale;
      }

      const inertiaW = Math.pow(smoothstep(0.28, 1.0, vRow), 1.45) * (1 - magW);
      let x = sinT * rCloth + swayX * inertiaW;
      let z = cz + cosT * rCloth + swayZ * inertiaW + sitPushZ + stridePushZ;
      y = y + sitLiftY + strideLiftY + hemFlutterY;

      if (action === 'lie') {
        const [ly, lz] = rotAroundPivotX(y, z, -115, 0, -Math.PI * 0.5);
        y = ly - 150;
        z = lz;
      } else {
        y += globalWalkY + globalSitY + globalJumpY;
      }

      const vi = torsoIdx(r, j);
      verts[vi].x = x;
      verts[vi].y = y;
      verts[vi].z = z;
    }
  }

  // 6. Populate Two Magnetically Snapped Shoulder Straps hugging collarbone & trapezius with ZERO gap!
  const updateStrapSide = (strapGrid: number[][], sideSign: 1 | -1) => {
    const shScale = lerp(1, morphs.shoulders, 0.55);
    const crestWidths = [23.8, 28.4, 33.0];

    for (let k = 0; k < N_STRAP_W; k++) {
      const vFront = verts[strapGrid[0][k]];
      const vBack = verts[strapGrid[N_STRAP_S][k]];

      const toLocal = (v: Vertex3D): [number, number, number] => {
        if (action === 'lie') {
          const [uy, uz] = rotAroundPivotX(v.y + 150, v.z, -115, 0, Math.PI * 0.5);
          return [v.x, uy, uz];
        }
        return [v.x, v.y - (globalWalkY + globalSitY + globalJumpY), v.z];
      };

      const [fx, fy, fz] = toLocal(vFront);
      const [bx, by, bz] = toLocal(vBack);
      const crestX = sideSign * crestWidths[k] * shScale;

      const tmpX = new Float32Array(N_STRAP_S + 1);
      const tmpY = new Float32Array(N_STRAP_S + 1);
      const tmpZ = new Float32Array(N_STRAP_S + 1);
      const minSurfaceY = new Float32Array(N_STRAP_S + 1);
      tmpX[0] = fx;
      tmpY[0] = fy;
      tmpZ[0] = fz;
      tmpX[N_STRAP_S] = bx;
      tmpY[N_STRAP_S] = by;
      tmpZ[N_STRAP_S] = bz;

      for (let s = 1; s < N_STRAP_S; s++) {
        const u = s / N_STRAP_S; // 0 = front neckline root -> 1 = back neckline root
        const arch = Math.sin(u * Math.PI);
        const szBase = lerp(fz, bz, u);
        const sxBase = lerp(lerp(fx, bx, u), crestX, arch * 0.8);

        // Exact vertical magnetic raycast straight onto the real shoulder/collarbone/trapezius mesh!
        const down = raycastShoulderDown(sxBase, szBase);
        let sx = sxBase;
        let sy: number;
        let sz = szBase;

        if (down.hit) {
          // Sit razor-flush along exact skin surface normal (Painter zBias keeps strap 100% clean over collarbone/trapezius!)
          sx = sxBase + down.nx * 1.45;
          sy = down.y + Math.max(1.3, down.ny * 1.65);
          sz = szBase + down.nz * 1.45;
          minSurfaceY[s] = down.y + 1.25;
        } else {
          // Smooth radial fallback on steep front/back shoulder transitions
          const estY = lerp(fy, by, u) + arch * 12.0;
          const cz = spineCenterZ(estY);
          const ang = Math.atan2(sxBase, szBase - cz);
          const rad = raycastTorsoR(estY, Math.sin(ang), Math.cos(ang));
          if (rad > 4) {
            sx = Math.sin(ang) * (rad + 1.75);
            sz = cz + Math.cos(ang) * (rad + 1.75);
          }
          sy = estY;
          minSurfaceY[s] = estY - 2;
        }

        // Also enforce radial skin clearance on steep front/back ends (u < 0.36 or u > 0.64)
        if (u < 0.36 || u > 0.64) {
          const cz = spineCenterZ(sy);
          const dx = sx;
          const dz = sz - cz;
          const rCur = Math.hypot(dx, dz);
          if (rCur > 4) {
            const rSkin = raycastTorsoR(sy, dx / rCur, dz / rCur);
            if (rSkin > 4 && rCur < rSkin + 1.65) {
              const targetR = rSkin + 1.75;
              sx = (dx / rCur) * targetR;
              sz = cz + (dz / rCur) * targetR;
            }
          }
        }

        tmpX[s] = sx;
        tmpY[s] = sy;
        tmpZ[s] = sz;
      }

      // 2 gentle smoothing passes along the strap while strictly staying outside the skin surface
      for (let pass = 0; pass < 2; pass++) {
        for (let s = 1; s < N_STRAP_S; s++) {
          tmpX[s] = (tmpX[s - 1] + tmpX[s] * 2 + tmpX[s + 1]) * 0.25;
          tmpZ[s] = (tmpZ[s - 1] + tmpZ[s] * 2 + tmpZ[s + 1]) * 0.25;
          const avgY = (tmpY[s - 1] + tmpY[s] * 2 + tmpY[s + 1]) * 0.25;
          tmpY[s] = Math.max(minSurfaceY[s], avgY);
        }
      }

      for (let s = 1; s < N_STRAP_S; s++) {
        const sx = tmpX[s];
        let sy = tmpY[s];
        let sz = tmpZ[s];

        if (action === 'lie') {
          const [ly, lz] = rotAroundPivotX(sy, sz, -115, 0, -Math.PI * 0.5);
          sy = ly - 150;
          sz = lz;
        } else {
          sy += globalWalkY + globalSitY + globalJumpY;
        }

        const vi = strapGrid[s][k];
        verts[vi].x = sx;
        verts[vi].y = sy;
        verts[vi].z = sz;
      }
    }
  };

  updateStrapSide(cloth._strapVertsPos, 1);
  updateStrapSide(cloth._strapVertsNeg, -1);

  // 7. Recompute smooth outward vertex normals & face centers
  recomputeClothNormals(cloth);

  // 8. Update live 3D Magnetic Anchor Pin positions (for visual inspection & debugging)
  const pins = cloth.magneticPins;
  pins.length = 0;
  const pushPin = (vi: number, zone: MagneticPin['zone']) => {
    const v = verts[vi];
    const v3 = vi * 3;
    pins.push({
      x: v.x,
      y: v.y,
      z: v.z,
      nx: cloth.vNorms[v3],
      ny: cloth.vNorms[v3 + 1],
      nz: cloth.vNorms[v3 + 2],
      zone,
    });
  };
  // Upper-bust neckline pins (center + left/right upper bust)
  pushPin(torsoIdx(0, 0), 'busto');
  pushPin(torsoIdx(0, 3), 'busto');
  pushPin(torsoIdx(0, N_THETA - 3), 'busto');
  // Shoulder strap crest & collarbone magnetic pins
  pushPin(cloth._strapVertsPos[0][1], 'ombro');
  pushPin(cloth._strapVertsPos[Math.floor(N_STRAP_S * 0.5)][1], 'ombro');
  pushPin(cloth._strapVertsPos[N_STRAP_S][1], 'ombro');
  pushPin(cloth._strapVertsNeg[0][1], 'ombro');
  pushPin(cloth._strapVertsNeg[Math.floor(N_STRAP_S * 0.5)][1], 'ombro');
  pushPin(cloth._strapVertsNeg[N_STRAP_S][1], 'ombro');
  // Upper back neckline & shoulder-blade pins
  pushPin(torsoIdx(0, N_THETA / 2), 'costas');
  pushPin(torsoIdx(0, N_THETA / 2 - 3), 'costas');
  pushPin(torsoIdx(0, N_THETA / 2 + 3), 'costas');
  // Armhole cradle pins
  pushPin(torsoIdx(0, N_THETA / 4), 'cava');
  pushPin(torsoIdx(0, (N_THETA * 3) / 4), 'cava');
}

function recomputeClothNormals(cloth: TankTopShell): void {
  const verts = cloth.verts;
  const faces = cloth.faces;
  const V = verts.length;
  const F = faces.length;
  const vNorms = cloth.vNorms;
  const fNorms = cloth.fNorms;
  const fCenters = cloth.fCenters;

  vNorms.fill(0);

  for (let fi = 0; fi < F; fi++) {
    const fv = faces[fi].v;
    const a = verts[fv[0]];
    const b = verts[fv[1]];
    const c = verts[fv[2]];
    const d = verts[fv[3]];

    const ux = c.x - a.x;
    const uy = c.y - a.y;
    const uz = c.z - a.z;
    const vx = d.x - b.x;
    const vy = d.y - b.y;
    const vz = d.z - b.z;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const f3 = fi * 3;
    fNorms[f3] = nx;
    fNorms[f3 + 1] = ny;
    fNorms[f3 + 2] = nz;
    fCenters[f3] = (a.x + b.x + c.x + d.x) * 0.25;
    fCenters[f3 + 1] = (a.y + b.y + c.y + d.y) * 0.25;
    fCenters[f3 + 2] = (a.z + b.z + c.z + d.z) * 0.25;

    for (let k = 0; k < 4; k++) {
      const v3 = fv[k] * 3;
      vNorms[v3] += nx;
      vNorms[v3 + 1] += ny;
      vNorms[v3 + 2] += nz;
    }
  }

  for (let i = 0; i < V; i++) {
    const v3 = i * 3;
    const l = Math.hypot(vNorms[v3], vNorms[v3 + 1], vNorms[v3 + 2]) || 1;
    vNorms[v3] /= l;
    vNorms[v3 + 1] /= l;
    vNorms[v3 + 2] /= l;
  }
}
