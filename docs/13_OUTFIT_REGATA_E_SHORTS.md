# 13 — OUTFIT: Camiseta Regata Solta + Shorts (Showroom)

## `src/engine/clothLayer.ts` (linhas 1–1626)

```ts
import {
  WALK_OMEGA,
  applyPelvisTransform3D,
  applySpineTransform3D,
  clamp,
  computeArmChoreoKinematics,
  computeJumpKinematics,
  computeJumpingJackLegKinematics,
  computeLie2Kinematics,
  computeLieKinematics,
  computeWalkTorsoKinematics,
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
  color: 'azul',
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
    label: 'Azul Ardósia (Regata)',
    swatch: '#36547a',
    lit: [102, 142, 186],
    mid: [62, 96, 140],
    shd: [38, 62, 96],
    deep: [22, 38, 64],
    inner: [16, 28, 48],
    trim: [78, 114, 158],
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
  /** Real body mesh vertex indices acting as live 3D magnetic anchors (never depend on action math!) */
  sternumVert: number;
  bustPosVert: number;
  bustNegVert: number;
  backUpperVert: number;
  backMidVert: number;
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
  /** Magnetic spring-damper elastic state tracked directly from the live bust & back anchor vertices */
  _lastAnchorY: number;
  _lastTime: number;
  _elasticSlideY: number;
  _elasticOffsetY: number;
  _elasticVelY: number;
  _elasticFlare: number;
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
    _lastAnchorY: Number.NaN,
    _lastTime: Number.NaN,
    _elasticSlideY: 0,
    _elasticOffsetY: 0,
    _elasticVelY: 0,
    _elasticFlare: 0,
  };
}

function findClosestTorsoVert(
  rx: Float32Array,
  ry: Float32Array,
  rz: Float32Array,
  armSide: Int8Array,
  tx: number,
  ty: number,
  tz: number
): number {
  let bestIdx = 0;
  let bestD2 = 1e18;
  for (let i = 0; i < rx.length; i++) {
    if (armSide[i] !== 0) continue;
    const dx = rx[i] - tx;
    const dy = ry[i] - ty;
    const dz = rz[i] - tz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function ensureTorsoCache(cloth: TankTopShell, bodyShell: MeshShell): CachedBodyTorso {
  if (cloth._cache && cloth._cache.shell === bodyShell) return cloth._cache;

  const armSide = bodyShell.rig.armSide;
  const legW = bodyShell.rig.legWeight;
  const rx = bodyShell.restX;
  const ry = bodyShell.restY;
  const rz = bodyShell.restZ;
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

  // Locate real 3D magnetic anchor vertices directly on the bust tips, sternum, and upper back!
  const sternumVert = findClosestTorsoVert(rx, ry, rz, armSide, 0, 56, 22);
  const bustPosVert = findClosestTorsoVert(rx, ry, rz, armSide, 22, 27, 36);
  const bustNegVert = findClosestTorsoVert(rx, ry, rz, armSide, -22, 27, 36);
  const backUpperVert = findClosestTorsoVert(rx, ry, rz, armSide, 0, 52, -26);
  const backMidVert = findClosestTorsoVert(rx, ry, rz, armSide, 0, 26, -28);

  usedSet[sternumVert] = 1;
  usedSet[bustPosVert] = 1;
  usedSet[bustNegVert] = 1;
  usedSet[backUpperVert] = 1;
  usedSet[backMidVert] = 1;

  const usedArr: number[] = [];
  for (let i = 0; i < usedSet.length; i++) {
    if (usedSet[i]) usedArr.push(i);
  }

  const cache: CachedBodyTorso = {
    shell: bodyShell,
    torsoTris: new Int32Array(torsoList),
    shoulderTris: new Int32Array(shoulderList),
    usedVerts: new Int32Array(usedArr),
    sternumVert,
    bustPosVert,
    bustNegVert,
    backUpperVert,
    backMidVert,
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
 * Updates the 3D Tank Top using DIRECT 3D magnetic vertex anchors on the bust tips, sternum,
 * and upper back with a realistic magnetic tether distance (`[-8.5u .. +16.5u]` whole-garment
 * slosh along the torso + `+24.5u` waist/hem float above the waistline during high jump hang-time
 * and descent), simulating that the character's body is heavier than the lightweight linen tank top!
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

  const isChild = Boolean(bodyShell.isChildProportion);
  const bVerts = bodyShell.verts;
  if (isChild) {
    const invS = 1 / CHILD_STATURE_SCALE;
    for (let i = 0; i < bVerts.length; i++) {
      const v = bVerts[i];
      v.x *= invS;
      v.y = CHILD_FLOOR_Y + (v.y - CHILD_FLOOR_Y) * invS;
      v.z *= invS;
    }
  }

  const cache = ensureTorsoCache(cloth, bodyShell);
  const locX = cloth._locX;
  const locY = cloth._locY;
  const locZ = cloth._locZ;
  const ry = bodyShell.restY;

  const walkPhase = t * WALK_OMEGA;
  const walkSin = Math.sin(walkPhase);
  const walkCos = Math.cos(walkPhase);
  const walkTorso = action === 'walk' ? computeWalkTorsoKinematics(walkPhase) : null;
  const isJump = action === 'jump' || action === 'jump2';
  const jumpK = isJump ? computeJumpKinematics(t, action) : null;
  const lieK = action === 'lie' ? computeLieKinematics(t) : null;
  const lie2K = action === 'lie2' ? computeLie2Kinematics(t) : null;
  const armK = isArmAction(action) ? computeArmChoreoKinematics(action, t) : null;
  const isLieAny = action === 'lie' || action === 'lie2';
  const isJJ = action === 'jumpingJack';
  const jjK = isJJ ? computeJumpingJackLegKinematics(t) : null;
  const jumpWave = jumpK
    ? jumpK.clothAirWave
    : jjK
    ? jjK.clothAirWave
    : t * 6.28;
  const breath = Math.sin(t * 2.05);
  const tmpCloth3: [number, number, number] = [0, 0, 0];

  // 1. Measure exact live vertical displacement directly from the magnetic anchor vertices on
  //    the bust tips, sternum, and upper back (or exact jjK.pelvisY / walkTorso.pelvisY so spinePitch
  //    never contaminates the vertical offset!).
  const anchorVerts = [
    cache.sternumVert,
    cache.bustPosVert,
    cache.bustNegVert,
    cache.backUpperVert,
    cache.backMidVert,
  ];
  let liveShiftY = 0;
  if (jjK) {
    liveShiftY = jjK.pelvisY;
  } else if (walkTorso) {
    liveShiftY = walkTorso.pelvisY;
  } else if (!isLieAny && !armK) {
    let sumDy = 0;
    for (let k = 0; k < anchorVerts.length; k++) {
      const vi = anchorVerts[k];
      sumDy += bVerts[vi].y - ry[vi];
    }
    liveShiftY = sumDy / anchorVerts.length;
  }

  // 1b. Magnetic-Tethered Whole-Garment Slosh + Waist/Hem Air Float:
  //     - Works deterministically for both real-time playback AND manual timeline scrubbing (ir e voltar)!
  //     - Whole garment slides within the magnetic tether [-8.5u .. +16.0u] while the midsection,
  //       waist, and hem float up an additional +24.5u above the waistline and billow outward during
  //       jump hang-time and descent (simulating that her body is heavier than the light linen shirt).
  const rawDt = Number.isFinite(cloth._lastTime) ? t - cloth._lastTime : 0;
  const dt = clamp(Math.abs(rawDt), 0, 0.05);
  cloth._lastTime = t;
  if (action === 'idle' || action === 'sit') {
    cloth._lastAnchorY = liveShiftY;
    cloth._elasticSlideY *= 0.82;
    cloth._elasticOffsetY *= 0.82;
    cloth._elasticVelY *= 0.75;
    cloth._elasticFlare *= 0.82;
  } else {
    const bodyVelY =
      rawDt > 1e-4 && rawDt < 0.1 && Number.isFinite(cloth._lastAnchorY)
        ? (liveShiftY - cloth._lastAnchorY) / rawDt
        : 0;
    cloth._lastAnchorY = liveShiftY;

    const targetSlideY = jumpK
      ? jumpK.clothSlideY
      : lieK
      ? lieK.clothSlideY
      : lie2K
      ? lie2K.clothSlideY
      : armK
      ? armK.clothSlideY
      : action === 'walk'
      ? Math.sin(walkPhase * 2 - 0.65) * 0.55
      : 0;
    const targetWaistLiftY = jumpK
      ? jumpK.clothWaistLiftY
      : lieK
      ? lieK.clothWaistLiftY
      : lie2K
      ? lie2K.clothWaistLiftY
      : armK
      ? armK.clothWaistLiftY
      : action === 'walk'
      ? Math.sin(walkPhase * 2 - 0.75) * 2.1
      : 0;
    const targetFlare = jumpK
      ? jumpK.clothBillowR
      : lieK
      ? lieK.clothBillowR
      : lie2K
      ? lie2K.clothBillowR
      : armK
      ? armK.clothBillowR
      : action === 'walk'
      ? (0.5 + 0.5 * Math.sin(walkPhase * 2 - 0.5)) * 1.1
      : 0;

    if (rawDt > 1e-4 && rawDt < 0.08) {
      const velNudge = isLieAny || (armK && !isJJ) ? 0 : clamp(-bodyVelY * 0.012, -2.0, 2.8);
      const desiredSlide = clamp(targetSlideY + velNudge * 0.3, -8.5, 16.5);
      cloth._elasticSlideY = lerp(cloth._elasticSlideY, desiredSlide, clamp(dt * 18, 0, 1));

      const desiredWaist = clamp(targetWaistLiftY + velNudge * 0.4, -6.0, 26.0);
      cloth._elasticOffsetY = lerp(cloth._elasticOffsetY, desiredWaist, clamp(dt * 16, 0, 1));
      cloth._elasticFlare = lerp(cloth._elasticFlare, targetFlare, clamp(dt * 16, 0, 1));
    } else {
      // Direct deterministic evaluation when paused or scrubbing backward/forward (ir e voltar)!
      cloth._elasticSlideY = clamp(targetSlideY, -8.5, 16.5);
      cloth._elasticOffsetY = clamp(targetWaistLiftY, -6.0, 26.0);
      cloth._elasticFlare = targetFlare;
    }
  }

  // 2. Copy live deformed torso vertices into the true anatomical body frame
  //    so raycastTorsoR and raycastShoulderDown ALWAYS hit the exact collarbone & torso triangles
  //    with ZERO strap or neckline distortion!
  const usedVerts = cache.usedVerts;
  for (let i = 0; i < usedVerts.length; i++) {
    const vi = usedVerts[i];
    const bv = bVerts[vi];
    if (action === 'lie2' && lie2K) {
      invertPelvisTransform3D(
        bv.x,
        bv.y,
        bv.z,
        lie2K.bodyRoll,
        lie2K.bodyPitch,
        lie2K.bodyYaw,
        lie2K.pelvisX,
        lie2K.pelvisY,
        lie2K.pelvisZ,
        tmpCloth3
      );
      const spineW = smoothstep(-96, 16, bodyShell.restY[vi]);
      invertSpineTransform3D(
        tmpCloth3[0],
        tmpCloth3[1],
        tmpCloth3[2],
        lie2K.spineRoll,
        lie2K.spinePitch,
        lie2K.spineYaw,
        spineW,
        tmpCloth3
      );
      locX[vi] = tmpCloth3[0];
      locY[vi] = tmpCloth3[1];
      locZ[vi] = tmpCloth3[2];
    } else if (action === 'lie' && lieK) {
      const [uy, uz] = rotAroundPivotX(
        bv.y - lieK.pelvisY,
        bv.z - lieK.pelvisZ,
        -115,
        0,
        -lieK.bodyPitch
      );
      locX[vi] = bv.x;
      locY[vi] = uy;
      locZ[vi] = uz;
    } else if (armK && Math.abs(armK.spinePitch) > 1e-4) {
      const spineW = smoothstep(-96, 16, bodyShell.restY[vi]);
      invertSpineTransform3D(bv.x, bv.y - liveShiftY, bv.z, 0, armK.spinePitch, 0, spineW, tmpCloth3);
      locX[vi] = tmpCloth3[0];
      locY[vi] = tmpCloth3[1];
      locZ[vi] = tmpCloth3[2];
    } else if (walkTorso) {
      const spineW = smoothstep(-96, 16, bodyShell.restY[vi]);
      invertSpineTransform3D(
        bv.x - walkTorso.pelvisX,
        bv.y - liveShiftY,
        bv.z,
        walkTorso.spineRoll,
        walkTorso.spinePitch,
        walkTorso.spineYaw,
        spineW,
        tmpCloth3
      );
      locX[vi] = tmpCloth3[0];
      locY[vi] = tmpCloth3[1];
      locZ[vi] = tmpCloth3[2];
    } else {
      locX[vi] = bv.x;
      locY[vi] = bv.y - liveShiftY;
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

      // Local micro-convexity probe on body surface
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

  // Non-mutating 1-neighbor angular chord safety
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
  const magneticRimClearance = 2.15 + skinExtra * 0.4;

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
  //    - When WALK/JUMP/JUMP2/SIT/LIE or breeze > 0: responsive lightweight fabric sway & ripple!
  const isIdle = action === 'idle';
  const idleBreeze = isIdle ? breeze : Math.max(breeze, 0.45);
  const motionLooseScale = lerp(0.16, 1.0, Math.pow(looseness, 0.7));
  const swayPhase = walkPhase - 0.85;
  const jumpAirAmt = jumpK ? clamp((jumpK.clothSlideY + 4) / 20, 0, 1) : 0;

  const swayX = isIdle
    ? breeze > 0.001
      ? Math.sin(t * 1.45) * (breeze * 2.1) * motionLooseScale
      : 0
    : action === 'walk'
    ? Math.sin(swayPhase) * (3.6 + looseness * 3.2) * (0.45 + breeze * 0.65) * motionLooseScale
    : isJump
    ? Math.sin(jumpWave * 1.2) * (2.6 + looseness * 2.8) * motionLooseScale
    : 0;

  const swayZ = isIdle
    ? breeze > 0.001
      ? Math.cos(t * 1.15 + 0.5) * (breeze * 1.55) * motionLooseScale
      : 0
    : action === 'walk'
    ? Math.cos(swayPhase * 2) * (1.8 + looseness * 1.7) * motionLooseScale
    : isJump && jumpK
    ? (jumpK.clothSlideY * 0.25) * (0.65 + looseness * 0.65)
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

      let rBody = surfR[r * N_THETA + j];

      // Strong Magnetic Surface-Anchor Lock weight:
      // Firmly locks the neckline (r=0..2), full bust cup & sternum (y=12..46), upper back,
      // and armhole cradle so the tank top NEVER detaches or bounces off the bust during
      // walking, jumping, or Polichinelo — while the midriff, waist, and hem below the underbust
      // remain free to sway and float naturally!
      const rimMag = r === 0 ? 1.0 : r === 1 ? 0.95 : r === 2 ? 0.80 : r === 3 ? 0.52 : 0.0;
      const bustCupMag =
        cosT > 0.12 && y >= 10 && y <= 48
          ? smoothstep(0.12, 0.42, cosT) *
            smoothstep(10, 20, y) *
            smoothstep(48, 36, y) *
            0.96
          : 0.0;
      const upperBackMag = cosT < -0.20 ? smoothstep(18, 46, y) * 0.90 : 0.0;
      const armholeMag = Math.abs(sinT) > 0.62 ? smoothstep(0.26, 0.0, vRow) * 0.94 : 0.0;
      const magW = clamp(Math.max(rimMag, bustCupMag, upperBackMag, armholeMag), 0, 1);

      // Whole-shirt magnetic tether vertical slide:
      // Heavily damped across the magnetically locked neckline & bust cup (<= 10% micro-give)
      // and smoothly ramps to 100% below the underbust so the hem & waist glide freely!
      const slideW = lerp(0.08, 1.0, smoothstep(0.14, 0.44, vRow)) * (1 - magW * 0.88);
      const wholeGarmentSlideY = cloth._elasticSlideY * slideW;

      // Midriff, waist, and hem float profile:
      // Starts cleanly below the underbust (vRow >= 0.24 in front, 0.16 in back) and respects magW
      // at 96% strength so the bust NEVER separates from the body!
      const floatStart = cosT > 0.15 ? 0.24 : 0.14;
      const torsoFloatW =
        (smoothstep(floatStart, 0.56, vRow) * 0.62 + smoothstep(0.36, 1.0, vRow) * 0.38) *
        (1 - magW * 0.96);

      const waveY =
        isJump
          ? (Math.cos(theta * 3.0 - jumpWave * 1.6) * 2.8 +
              (cosT > 0 ? 1.8 : 1.2) * Math.sin(jumpWave)) *
            jumpAirAmt
          : 0;
      const elasticY =
        wholeGarmentSlideY +
        (cloth._elasticOffsetY + waveY) * torsoFloatW * lerp(0.78, 1.20, looseness);

      // Seated lap drape (also active during the sitting/kneeling phases of Deitar 1 & Deitar 2)
      let sitLiftY = 0;
      let sitPushZ = 0;
      const sitScale = action === 'sit' ? 1 : lieK ? lieK.lapBend : lie2K ? lie2K.lapBend : 0;
      if (sitScale > 0.01 && cosT > -0.1) {
        const frontW = smoothstep(-0.1, 0.75, cosT) * sitScale;
        const lapHemW = smoothstep(lerp(0.74, 0.66, looseness), 1.0, vRow);
        sitLiftY = frontW * lapHemW * lerp(9.5, 12.2, looseness);
        sitPushZ = frontW * lapHemW * lerp(6.5, 11.5, looseness);
      }

      // Walking thigh kick clearance
      let stridePushZ = 0;
      let strideLiftY = 0;
      let strideRadialBoost = 0;
      if (action === 'walk') {
        const lowerW = smoothstep(0.56, 1.0, vRow);
        const sideLegKick = (sinT >= 0 ? walkSin : -walkSin) * Math.abs(sinT);
        const frontKick = Math.max(0, sideLegKick) * Math.max(0, cosT);
        const backKick = Math.max(0, -sideLegKick) * Math.max(0, -cosT);
        stridePushZ =
          (frontKick * lerp(6.8, 9.5, looseness) - backKick * lerp(5.5, 8.0, looseness)) * lowerW;
        strideLiftY = (frontKick + backKick) * lerp(2.2, 3.6, looseness) * lowerW;
        strideRadialBoost =
          (Math.abs(walkCos) * 0.6 + Math.abs(sideLegKick) * 1.6) *
          lowerW *
          lerp(0.45, 1.0, looseness);
      }

      // Hem vertical flutter (STRICTLY ZERO when idle & breeze=0!)
      const foldGrow = Math.pow(smoothstep(0.12, 1.0, vRow), 1.12) * (1 - magW * 0.82);
      let hemFlutterY = 0;
      if (!isIdle || breeze > 0.001) {
        const wavePhase1 = t * (1.85 + idleBreeze * 1.3);
        const amp = isIdle
          ? breeze * 1.4
          : (0.65 + breeze * 1.3) * (action === 'walk' ? 1.5 : isJump ? 2.6 : 0.8);
        hemFlutterY = Math.sin(theta * 3.0 - wavePhase1 * 1.25) * foldGrow * amp * motionLooseScale;
      }

      const yLifted = y + sitLiftY + strideLiftY + hemFlutterY + elasticY;

      // Re-probe the torso radius at the lifted height yProbe (strictly clamped below yTop - 3.5 and <= 36.0
      // so it checks the ribs/bust as the waist lifts up, WITHOUT ever probing the armholes or shoulders!)
      if (r >= 2 && Math.abs(yLifted - y) > 0.8) {
        const maxSafeProbeY = Math.min(yTop - 3.5, 36.0);
        const yProbe = clamp(yLifted, yBot, maxSafeProbeY);
        const rAtLifted = raycastTorsoR(yProbe, sinT, cosT);
        if (rAtLifted > rBody) {
          rBody = rAtLifted;
        }
        const rMid = raycastTorsoR(clamp(0.5 * (y + yProbe), yBot, maxSafeProbeY), sinT, cosT);
        if (rMid > rBody) {
          rBody = lerp(rBody, rMid, 0.85);
        }
      }

      // Gentle cleavage bridge strictly BELOW the magnetic neckline rim
      if (absA < 0.46 && yLifted >= 4 && yLifted <= 44 && r >= 2 && bustPeakR > 10) {
        const valleyW =
          smoothstep(0.46, 0.0, absA) *
          smoothstep(4, 18, yLifted) *
          smoothstep(44, 30, yLifted) *
          (1 - magW * 0.88);
        const bridgeAmt = lerp(0.38, 0.72, looseness);
        rBody = Math.max(rBody, lerp(rBody, bustPeakR * 0.96, valleyW * bridgeAmt));
      }

      // Clearance interpolates from magnetic rim to body clearance below + lifts over shorts waistband
      const shortsClearance = shortsEnabled ? smoothstep(-24, -50, yLifted) * 1.85 : 0;
      // Air unstick strictly below the magnetically anchored bust cup (zero outward detachment on bust!)
      const tetherAirUnstick =
        cloth._elasticFlare * 0.58 * smoothstep(0.22, 0.62, vRow) * (1 - magW * 0.96);
      const localClearance =
        lerp(baseBodyClearance, magneticRimClearance, magW) + shortsClearance + tetherAirUnstick;
      const minSafeR = rBody + localClearance;

      // Gravity drape envelope below bust / shoulder blades
      const hangStartY = cosT > 0 ? 22 : 32;
      const hangT = smoothstep(hangStartY, yBot, y);
      const rDrape = lerp(upperSupportR[j], hemTargetR[j], Math.pow(hangT, 0.82));

      const drapeInfluence = hangT * Math.pow(looseness, 0.85) * 0.95 * (1 - magW);
      let rCloth = Math.max(minSafeR, lerp(minSafeR, rDrape, drapeInfluence));

      if (sitScale > 0.01 && cosT > -0.1) {
        const frontW = smoothstep(-0.1, 0.75, cosT) * sitScale;
        const lapHemW = smoothstep(lerp(0.74, 0.66, looseness), 1.0, vRow);
        rCloth += frontW * Math.sin(lapHemW * Math.PI) * lerp(0.7, 1.5, looseness);
      }
      rCloth += strideRadialBoost;

      // Organic symmetric static drape pleats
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
          : (0.35 + breeze * 0.95) * (action === 'walk' ? 1.55 : isJump ? 2.85 : 0.75);
        dynamicRipple =
          (Math.sin(theta * 3.0 - wavePhase1 + vRow * 2.4) * 1.25 +
            Math.cos(theta * 5.0 + wavePhase2 - vRow * 3.2) * 0.78) *
          rippleAmp *
          lerp(0.28, 1.0, Math.pow(looseness, 0.7));
      }

      const waistCrease =
        fitTight * gauss(y, -18, 20) * Math.sin(y * 0.48 + theta * 1.5) * 0.28 * (1 - magW);
      const pleatScale = lerp(0.12, 1.35, looseness);
      const pleatDelta = (staticPleats * pleatScale + dynamicRipple) * foldGrow + waistCrease;
      rCloth = Math.max(minSafeR, rCloth + pleatDelta);

      // Subtle sympathetic settling of hanging hem in sync with real breathing
      if (isIdle && looseness > 0.15) {
        rCloth += breath * 0.22 * foldGrow * looseness;
      }

      // Parachute air billow across the midriff, waist, and hem during jump & free-fall descent!
      const waveBillow =
        isJump
          ? (0.82 + 0.34 * Math.cos(theta * 4.0 + jumpWave * 1.7)) * cloth._elasticFlare
          : cloth._elasticFlare;
      rCloth += waveBillow * torsoFloatW * lerp(0.68, 1.30, looseness);

      const inertiaW = Math.pow(smoothstep(0.24, 1.0, vRow), 1.18) * (1 - magW * 0.95);
      const czLifted = spineCenterZ(clamp(yLifted, yBot, yTop));
      let x = sinT * rCloth + swayX * inertiaW;
      let z = czLifted + cosT * rCloth + swayZ * inertiaW + sitPushZ + stridePushZ;
      y = yLifted;

      if (action === 'lie2' && lie2K) {
        const spineW = smoothstep(-96, 16, y);
        applySpineTransform3D(
          x,
          y,
          z,
          lie2K.spineRoll,
          lie2K.spinePitch,
          lie2K.spineYaw,
          spineW,
          tmpCloth3
        );
        applyPelvisTransform3D(
          tmpCloth3[0],
          tmpCloth3[1],
          tmpCloth3[2],
          lie2K.bodyRoll,
          lie2K.bodyPitch,
          lie2K.bodyYaw,
          lie2K.pelvisX,
          lie2K.pelvisY,
          lie2K.pelvisZ,
          tmpCloth3
        );
        x = tmpCloth3[0];
        y = tmpCloth3[1];
        z = tmpCloth3[2];
      } else if (action === 'lie' && lieK) {
        const [ly, lz] = rotAroundPivotX(y, z, -115, 0, lieK.bodyPitch);
        y = ly + lieK.pelvisY;
        z = lz + lieK.pelvisZ;
      } else if (armK && Math.abs(armK.spinePitch) > 1e-4) {
        const spineW = smoothstep(-96, 16, y);
        applySpineTransform3D(x, y, z, 0, armK.spinePitch, 0, spineW, tmpCloth3);
        x = tmpCloth3[0];
        y = tmpCloth3[1] + liveShiftY;
        z = tmpCloth3[2];
      } else if (walkTorso) {
        const spineW = smoothstep(-96, 16, y);
        applySpineTransform3D(
          x,
          y,
          z,
          walkTorso.spineRoll,
          walkTorso.spinePitch,
          walkTorso.spineYaw,
          spineW,
          tmpCloth3
        );
        x = tmpCloth3[0] + walkTorso.pelvisX;
        y = tmpCloth3[1] + liveShiftY;
        z = tmpCloth3[2];
      } else {
        y += liveShiftY;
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
        if (action === 'lie2' && lie2K) {
          invertPelvisTransform3D(
            v.x,
            v.y,
            v.z,
            lie2K.bodyRoll,
            lie2K.bodyPitch,
            lie2K.bodyYaw,
            lie2K.pelvisX,
            lie2K.pelvisY,
            lie2K.pelvisZ,
            tmpCloth3
          );
          invertSpineTransform3D(
            tmpCloth3[0],
            tmpCloth3[1],
            tmpCloth3[2],
            lie2K.spineRoll,
            lie2K.spinePitch,
            lie2K.spineYaw,
            1.0,
            tmpCloth3
          );
          return [tmpCloth3[0], tmpCloth3[1], tmpCloth3[2]];
        }
        if (action === 'lie' && lieK) {
          const [uy, uz] = rotAroundPivotX(
            v.y - lieK.pelvisY,
            v.z - lieK.pelvisZ,
            -115,
            0,
            -lieK.bodyPitch
          );
          return [v.x, uy, uz];
        }
        if (armK && Math.abs(armK.spinePitch) > 1e-4) {
          invertSpineTransform3D(v.x, v.y - liveShiftY, v.z, 0, armK.spinePitch, 0, 1.0, tmpCloth3);
          return [tmpCloth3[0], tmpCloth3[1], tmpCloth3[2]];
        }
        if (walkTorso) {
          invertSpineTransform3D(
            v.x - walkTorso.pelvisX,
            v.y - liveShiftY,
            v.z,
            walkTorso.spineRoll,
            walkTorso.spinePitch,
            walkTorso.spineYaw,
            1.0,
            tmpCloth3
          );
          return [tmpCloth3[0], tmpCloth3[1], tmpCloth3[2]];
        }
        return [v.x, v.y - liveShiftY, v.z];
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
          // Sit razor-flush along exact skin surface normal (plus subtle upward air-float on descent,
          // strictly clamped >= 0 so the strap NEVER sinks into the collarbone during squat or launch!)
          const strapAirLift = clamp(cloth._elasticSlideY * 0.16, 0, 2.8) * arch;
          sx = sxBase + down.nx * 1.45;
          sy = down.y + Math.max(1.3, down.ny * 1.65) + strapAirLift;
          sz = szBase + down.nz * 1.45;
          minSurfaceY[s] = down.y + 1.25;
        } else {
          // Smooth arch fallback
          const estY = lerp(fy, by, u) + arch * 12.0;
          sy = estY;
          minSurfaceY[s] = estY - 2;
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
        let sx = tmpX[s];
        let sy = tmpY[s];
        let sz = tmpZ[s];

        if (action === 'lie2' && lie2K) {
          applySpineTransform3D(
            sx,
            sy,
            sz,
            lie2K.spineRoll,
            lie2K.spinePitch,
            lie2K.spineYaw,
            1.0,
            tmpCloth3
          );
          applyPelvisTransform3D(
            tmpCloth3[0],
            tmpCloth3[1],
            tmpCloth3[2],
            lie2K.bodyRoll,
            lie2K.bodyPitch,
            lie2K.bodyYaw,
            lie2K.pelvisX,
            lie2K.pelvisY,
            lie2K.pelvisZ,
            tmpCloth3
          );
          sx = tmpCloth3[0];
          sy = tmpCloth3[1];
          sz = tmpCloth3[2];
        } else if (action === 'lie' && lieK) {
          const [ly, lz] = rotAroundPivotX(sy, sz, -115, 0, lieK.bodyPitch);
          sy = ly + lieK.pelvisY;
          sz = lz + lieK.pelvisZ;
        } else if (armK && Math.abs(armK.spinePitch) > 1e-4) {
          applySpineTransform3D(sx, sy, sz, 0, armK.spinePitch, 0, 1.0, tmpCloth3);
          sx = tmpCloth3[0];
          sy = tmpCloth3[1] + liveShiftY;
          sz = tmpCloth3[2];
        } else if (walkTorso) {
          applySpineTransform3D(
            sx,
            sy,
            sz,
            walkTorso.spineRoll,
            walkTorso.spinePitch,
            walkTorso.spineYaw,
            1.0,
            tmpCloth3
          );
          sx = tmpCloth3[0] + walkTorso.pelvisX;
          sy = tmpCloth3[1] + liveShiftY;
          sz = tmpCloth3[2];
        } else {
          sy += liveShiftY;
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

  if (isChild) {
    const s = CHILD_STATURE_SCALE;
    const fy = CHILD_FLOOR_Y;
    for (let i = 0; i < bVerts.length; i++) {
      const v = bVerts[i];
      v.x *= s;
      v.y = fy + (v.y - fy) * s;
      v.z *= s;
    }
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      v.x *= s;
      v.y = fy + (v.y - fy) * s;
      v.z *= s;
    }
  }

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
  // Upper-bust neckline + bust-tip magnetic locks (center + left/right bust apex)
  pushPin(torsoIdx(0, 0), 'busto');
  pushPin(torsoIdx(0, 3), 'busto');
  pushPin(torsoIdx(0, N_THETA - 3), 'busto');
  pushPin(torsoIdx(3, 5), 'busto');
  pushPin(torsoIdx(3, N_THETA - 5), 'busto');
  // Shoulder strap crest & collarbone magnetic pins
  pushPin(cloth._strapVertsPos[0][1], 'ombro');
  pushPin(cloth._strapVertsPos[Math.floor(N_STRAP_S * 0.5)][1], 'ombro');
  pushPin(cloth._strapVertsPos[N_STRAP_S][1], 'ombro');
  pushPin(cloth._strapVertsNeg[0][1], 'ombro');
  pushPin(cloth._strapVertsNeg[Math.floor(N_STRAP_S * 0.5)][1], 'ombro');
  pushPin(cloth._strapVertsNeg[N_STRAP_S][1], 'ombro');
  // Upper & mid-back magnetic pins (shoulder-blades + thoracic spine)
  pushPin(torsoIdx(0, N_THETA / 2), 'costas');
  pushPin(torsoIdx(0, N_THETA / 2 - 3), 'costas');
  pushPin(torsoIdx(0, N_THETA / 2 + 3), 'costas');
  pushPin(torsoIdx(3, N_THETA / 2 - 2), 'costas');
  pushPin(torsoIdx(3, N_THETA / 2 + 2), 'costas');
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
```

## `src/engine/shortsLayer.ts` (linhas 1–732)

```ts
import { clamp, gauss, lerp, smoothstep } from './deform';
import { CHILD_STATURE_SCALE } from './meshEngine';
import type {
  ActionType,
  FacePoly,
  MeshShell,
  ShortsColorId,
  ShortsLayerState,
  Vertex3D,
} from './types';

export const DEFAULT_SHORTS_LAYER: ShortsLayerState = {
  enabled: true,
  color: 'jeans',
  length: 0.36,
  rise: 0.62,
  fit: 0.35,
};

export interface ShortsPalette {
  label: string;
  swatch: string;
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  inner: [number, number, number];
  stitch: [number, number, number];
  roughness: number;
  sheen: number;
}

export const SHORTS_PALETTES: Record<ShortsColorId, ShortsPalette> = {
  jeans: {
    label: 'Jeans Azul',
    swatch: '#3c5f8a',
    lit: [118, 156, 202],
    mid: [70, 108, 156],
    shd: [42, 68, 104],
    deep: [22, 38, 64],
    inner: [28, 40, 58],
    stitch: [214, 168, 96],
    roughness: 0.88,
    sheen: 0.25,
  },
  jeansClaro: {
    label: 'Jeans Claro',
    swatch: '#7da5cc',
    lit: [182, 212, 238],
    mid: [130, 168, 206],
    shd: [86, 120, 158],
    deep: [52, 76, 106],
    inner: [64, 82, 102],
    stitch: [226, 192, 132],
    roughness: 0.86,
    sheen: 0.28,
  },
  preto: {
    label: 'Preto Sarja',
    swatch: '#272c36',
    lit: [82, 90, 104],
    mid: [48, 54, 64],
    shd: [28, 32, 40],
    deep: [15, 18, 24],
    inner: [12, 14, 18],
    stitch: [96, 104, 118],
    roughness: 0.9,
    sheen: 0.2,
  },
  caqui: {
    label: 'Caqui Sarja',
    swatch: '#bda382',
    lit: [228, 206, 176],
    mid: [190, 164, 132],
    shd: [142, 118, 92],
    deep: [96, 78, 60],
    inner: [82, 68, 54],
    stitch: [238, 224, 198],
    roughness: 0.85,
    sheen: 0.34,
  },
  vinho: {
    label: 'Vinho Sarja',
    swatch: '#722c3c',
    lit: [168, 78, 98],
    mid: [122, 46, 64],
    shd: [82, 26, 40],
    deep: [48, 14, 24],
    inner: [36, 12, 20],
    stitch: [198, 118, 132],
    roughness: 0.86,
    sheen: 0.3,
  },
};

export interface ShortsShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** Seamless tiled twill UVs (length = V * 2) */
  uvs: Float32Array;
  /** Per-vertex shade multiplier (0.72..1.14) for waistband, yoke, wash & cuff depth */
  vShade: Float32Array;
  /** Per-vertex stitch highlight weight (0..1) for waistband, fly & cuff topstitching */
  vStitch: Float32Array;
  /** 0 = main outer/cuff faces (render BackSide lining on cuffs), 1 = rim thickness cap */
  fIsRimCap: Uint8Array;
  /** Projected 2D screen coords filled per viewport in 2D Salvo mode */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  /** Incremented whenever clipped topology rebuilds (GPU buffers reallocate cleanly) */
  topologyVersion: number;

  // Barycentric binding to parent bodyShell (zero raycasting, exact 5-bone LBS deformation!)
  _parentShell: MeshShell | null;
  _topoSig: string;
  _triA: Int32Array;
  _triB: Int32Array;
  _triC: Int32Array;
  _wA: Float32Array;
  _wB: Float32Array;
  _wC: Float32Array;
  _restX: Float32Array;
  _restY: Float32Array;
  _restZ: Float32Array;
  /** Distance below top waistband contour (in rest units) */
  _distTop: Float32Array;
  /** Distance above bottom leg hem contour (in rest units) */
  _distBot: Float32Array;
  /** 0 = outer shell, 1 = waistband inner lip, 2 = leg cuff inner lip */
  _lipKind: Uint8Array;
}

interface ClipPolyVert {
  a: number;
  b: number;
  c: number;
  wa: number;
  wb: number;
  wc: number;
  rx: number;
  ry: number;
  rz: number;
  /** 0 = interior, 1 = on waistband boundary, 2 = on leg cuff boundary */
  edgeTag: number;
}

/**
 * Smooth waistband top contour yTop(rx, rz, rise) in rest-space coordinates.
 * Gently dips at the front navel and rises smoothly across the lower back lumbar curve.
 */
function shortsTopY(rx: number, rz: number, rise: number): number {
  const r = clamp(rise, 0, 1);
  const baseY = lerp(-63.0, -37.5, r);
  const frontDip = smoothstep(4, 28, rz) * gauss(rx, 0, 26) * -2.2;
  const backLift = smoothstep(-4, -28, rz) * gauss(rx, 0, 34) * 3.2;
  return baseY + frontDip + backLift;
}

/**
 * Smooth short-shorts leg cuff contour yBot(rx, rz, length) in rest-space coordinates.
 * Features a flattering outer-thigh curve (side-cut) and modest under-glute coverage,
 * while guaranteeing full continuous crotch coverage near x = 0.
 */
function shortsBotY(rx: number, rz: number, length: number): number {
  const l = clamp(length, 0, 1);
  const baseY = lerp(-125.0, -176.0, l);
  const ax = Math.abs(rx);
  // Subtle athletic/denim side curve lifting slightly at outer thighs (stronger on shorter cuts)
  const outerSideLift = smoothstep(26, 56, ax) * lerp(11.5, 4.0, l);
  // Modest back under-glute dip so cheeks are smoothly covered
  const backCoverDip = smoothstep(-4, -24, rz) * lerp(-5.5, -2.5, l);
  let y = baseY + outerSideLift + backCoverDip;
  // Guarantee complete crotch gusset coverage near center midline (crotch apex is at y ≈ -110.7)
  const crotchGuard = smoothstep(20, 4, ax);
  const maxCrotchY = lerp(-118.5, -126.0, l);
  if (crotchGuard > 0.01) {
    y = lerp(y, Math.min(y, maxCrotchY), crotchGuard);
  }
  return y;
}

function clipPolyAgainstFn(
  poly: ClipPolyVert[],
  evalFn: (p: ClipPolyVert) => number,
  boundaryTag: number
): ClipPolyVert[] {
  const n = poly.length;
  if (n < 3) return [];
  const out: ClipPolyVert[] = [];
  const vals = new Array<number>(n);
  for (let i = 0; i < n; i++) vals[i] = evalFn(poly[i]);

  const EPS = 1e-5;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = poly[i];
    const p1 = poly[j];
    const f0 = vals[i];
    const f1 = vals[j];
    const in0 = f0 >= -EPS;
    const in1 = f1 >= -EPS;

    if (in0) {
      out.push(Math.abs(f0) <= 0.04 ? { ...p0, edgeTag: boundaryTag } : p0);
    }
    if (in0 !== in1) {
      const denom = f0 - f1;
      const t = Math.abs(denom) > 1e-8 ? clamp(f0 / denom, 0, 1) : 0.5;
      out.push({
        a: p0.a,
        b: p0.b,
        c: p0.c,
        wa: lerp(p0.wa, p1.wa, t),
        wb: lerp(p0.wb, p1.wb, t),
        wc: lerp(p0.wc, p1.wc, t),
        rx: lerp(p0.rx, p1.rx, t),
        ry: lerp(p0.ry, p1.ry, t),
        rz: lerp(p0.rz, p1.rz, t),
        edgeTag: boundaryTag,
      });
    }
  }
  return out.length >= 3 ? out : [];
}

export function createShortsShell(): ShortsShell {
  return {
    verts: [],
    faces: [],
    vNorms: new Float32Array(0),
    fNorms: new Float32Array(0),
    fCenters: new Float32Array(0),
    uvs: new Float32Array(0),
    vShade: new Float32Array(0),
    vStitch: new Float32Array(0),
    fIsRimCap: new Uint8Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    topologyVersion: 0,
    _parentShell: null,
    _topoSig: '',
    _triA: new Int32Array(0),
    _triB: new Int32Array(0),
    _triC: new Int32Array(0),
    _wA: new Float32Array(0),
    _wB: new Float32Array(0),
    _wC: new Float32Array(0),
    _restX: new Float32Array(0),
    _restY: new Float32Array(0),
    _restZ: new Float32Array(0),
    _distTop: new Float32Array(0),
    _distBot: new Float32Array(0),
    _lipKind: new Uint8Array(0),
  };
}

/**
 * Rebuilds the clean contour-clipped shorts topology bound via exact barycentric coordinates
 * to `bodyShell`. Runs ONLY when mesh resolution, rise, or length changes (~1-2 ms).
 */
function rebuildShortsTopology(
  shorts: ShortsShell,
  bodyShell: MeshShell,
  rise: number,
  length: number
) {
  const rxArr = bodyShell.restX;
  const ryArr = bodyShell.restY;
  const rzArr = bodyShell.restZ;
  const armSide = bodyShell.rig.armSide;
  const faces = bodyShell.faces;

  const vertMap = new Map<string, number>();
  const vTriA: number[] = [];
  const vTriB: number[] = [];
  const vTriC: number[] = [];
  const vWA: number[] = [];
  const vWB: number[] = [];
  const vWC: number[] = [];
  const vRX: number[] = [];
  const vRY: number[] = [];
  const vRZ: number[] = [];
  const vEdgeTag: number[] = [];
  const vLipKind: number[] = [];

  const getOrAddVert = (p: ClipPolyVert): number => {
    const kx = Math.round(p.rx * 25);
    const ky = Math.round(p.ry * 25);
    const kz = Math.round(p.rz * 25);
    const key = `${kx}_${ky}_${kz}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) {
      if (p.edgeTag > 0 && vEdgeTag[existing] === 0) {
        vEdgeTag[existing] = p.edgeTag;
      }
      return existing;
    }
    const idx = vRX.length;
    vertMap.set(key, idx);
    vTriA.push(p.a);
    vTriB.push(p.b);
    vTriC.push(p.c);
    vWA.push(p.wa);
    vWB.push(p.wb);
    vWC.push(p.wc);
    vRX.push(p.rx);
    vRY.push(p.ry);
    vRZ.push(p.rz);
    vEdgeTag.push(p.edgeTag);
    vLipKind.push(0);
    return idx;
  };

  const outFaces: FacePoly[] = [];
  const fIsRimFlags: number[] = [];
  const evalTop = (p: ClipPolyVert) => shortsTopY(p.rx, p.rz, rise) - p.ry;
  const evalBot = (p: ClipPolyVert) => p.ry - shortsBotY(p.rx, p.rz, length);

  const processBodyTri = (a: number, b: number, c: number) => {
    // Exclude arms/hands cleanly
    if (armSide[a] !== 0 || armSide[b] !== 0 || armSide[c] !== 0) return;

    const ya = ryArr[a];
    const yb = ryArr[b];
    const yc = ryArr[c];
    const maxY = Math.max(ya, yb, yc);
    const minY = Math.min(ya, yb, yc);
    if (maxY < -195 || minY > -28) return;

    const poly0: ClipPolyVert[] = [
      { a, b, c, wa: 1, wb: 0, wc: 0, rx: rxArr[a], ry: ya, rz: rzArr[a], edgeTag: 0 },
      { a, b, c, wa: 0, wb: 1, wc: 0, rx: rxArr[b], ry: yb, rz: rzArr[b], edgeTag: 0 },
      { a, b, c, wa: 0, wb: 0, wc: 1, rx: rxArr[c], ry: yc, rz: rzArr[c], edgeTag: 0 },
    ];

    const poly1 = clipPolyAgainstFn(poly0, evalTop, 1);
    if (poly1.length < 3) return;
    const poly2 = clipPolyAgainstFn(poly1, evalBot, 2);
    if (poly2.length < 3) return;

    const ids: number[] = [];
    for (let i = 0; i < poly2.length; i++) {
      const id = getOrAddVert(poly2[i]);
      if (ids.length === 0 || ids[ids.length - 1] !== id) {
        ids.push(id);
      }
    }
    if (ids.length > 2 && ids[ids.length - 1] === ids[0]) ids.pop();
    if (ids.length < 3) return;

    for (let k = 1; k < ids.length - 1; k++) {
      const i0 = ids[0];
      const i1 = ids[k];
      const i2 = ids[k + 1];
      if (i0 === i1 || i1 === i2 || i2 === i0) continue;
      outFaces.push({ v: [i0, i1, i2], block: 'shorts' });
      fIsRimFlags.push(0);
    }
  };

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 3) {
      processBodyTri(fv[0], fv[1], fv[2]);
    } else if (fv.length >= 4) {
      for (let k = 1; k < fv.length - 1; k++) {
        processBodyTri(fv[0], fv[k], fv[k + 1]);
      }
    }
  }

  // Detect open directed boundary edges along waistband (edgeTag=1) and leg cuffs (edgeTag=2)
  // to add crisp 3D fabric-thickness rim bevels (waistband lip + turned-under leg cuff rim).
  const dirEdgeSet = new Set<string>();
  for (let fi = 0; fi < outFaces.length; fi++) {
    const fv = outFaces[fi].v;
    for (let k = 0; k < 3; k++) {
      const u = fv[k];
      const v = fv[(k + 1) % 3];
      dirEdgeSet.add(`${u}_${v}`);
    }
  }

  const outerToInnerLip = new Map<number, number>();
  const getInnerLipVert = (u: number, lipKind: number): number => {
    const key = u * 4 + lipKind;
    const existing = outerToInnerLip.get(key);
    if (existing !== undefined) return existing;
    const idx = vRX.length;
    outerToInnerLip.set(key, idx);
    vTriA.push(vTriA[u]);
    vTriB.push(vTriB[u]);
    vTriC.push(vTriC[u]);
    vWA.push(vWA[u]);
    vWB.push(vWB[u]);
    vWC.push(vWC[u]);
    vRX.push(vRX[u]);
    vRY.push(vRY[u]);
    vRZ.push(vRZ[u]);
    vEdgeTag.push(vEdgeTag[u]);
    vLipKind.push(lipKind);
    return idx;
  };

  const mainFaceCount = outFaces.length;
  for (let fi = 0; fi < mainFaceCount; fi++) {
    const fv = outFaces[fi].v;
    for (let k = 0; k < 3; k++) {
      const u = fv[k];
      const v = fv[(k + 1) % 3];
      // Only open boundary edges (no twin edge v->u)
      if (dirEdgeSet.has(`${v}_${u}`)) continue;
      const tu = vEdgeTag[u];
      const tv = vEdgeTag[v];
      if (tu === 0 || tu !== tv) continue;

      const uIn = getInnerLipVert(u, tu);
      const vIn = getInnerLipVert(v, tu);
      // Outward CCW rim cap quad: (u -> uIn -> vIn -> v)
      outFaces.push({ v: [u, uIn, vIn], block: 'shorts_rim' });
      fIsRimFlags.push(1);
      outFaces.push({ v: [u, vIn, v], block: 'shorts_rim' });
      fIsRimFlags.push(1);
    }
  }

  const V = vRX.length;
  const F = outFaces.length;

  shorts.verts = Array.from({ length: V }, (_, i) => ({
    x: vRX[i],
    y: vRY[i],
    z: vRZ[i],
    sym: Math.abs(vRX[i]) < 0.25,
  }));
  shorts.faces = outFaces;
  shorts.vNorms = new Float32Array(V * 3);
  shorts.fNorms = new Float32Array(F * 3);
  shorts.fCenters = new Float32Array(F * 3);
  shorts.fIsRimCap = new Uint8Array(fIsRimFlags);
  shorts.px = new Float32Array(V);
  shorts.py = new Float32Array(V);
  shorts.pz = new Float32Array(V);

  shorts._triA = new Int32Array(vTriA);
  shorts._triB = new Int32Array(vTriB);
  shorts._triC = new Int32Array(vTriC);
  shorts._wA = new Float32Array(vWA);
  shorts._wB = new Float32Array(vWB);
  shorts._wC = new Float32Array(vWC);
  shorts._restX = new Float32Array(vRX);
  shorts._restY = new Float32Array(vRY);
  shorts._restZ = new Float32Array(vRZ);
  shorts._lipKind = new Uint8Array(vLipKind);

  const distTop = new Float32Array(V);
  const distBot = new Float32Array(V);
  const uvs = new Float32Array(V * 2);
  const vShade = new Float32Array(V);
  const vStitch = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const rx = vRX[i];
    const ry = vRY[i];
    const rz = vRZ[i];
    const dTop = Math.max(0, shortsTopY(rx, rz, rise) - ry);
    const dBot = Math.max(0, ry - shortsBotY(rx, rz, length));
    distTop[i] = dTop;
    distBot[i] = dBot;

    // Seamless continuous UVs for diagonal twill/denim weave
    uvs[i * 2] = (rx + rz * 0.42) * 0.036;
    uvs[i * 2 + 1] = ry * 0.036;

    // Tailored fabric shading: structured waistband, front fly, back yoke, soft thigh wash & cuff hem
    let shade = 1.0;
    let stitch = 0.0;

    // 1. Structured waistband band (top ~11 units)
    if (dTop < 11.5) {
      shade *= 0.93;
      const bandStitch = Math.max(gauss(dTop, 10.2, 1.15), gauss(dTop, 1.8, 1.1));
      stitch = Math.max(stitch, bandStitch * 0.85);
    }

    // 2. Front center fly & subtle J-stitch
    if (rz > 8 && dTop >= 9 && dTop <= 42) {
      const flyLine = gauss(rx, 0, 1.45) * smoothstep(42, 34, dTop);
      shade *= 1 - flyLine * 0.14;
      const jStitch = gauss(rx - 4.8, 0, 1.25) * smoothstep(40, 32, dTop);
      stitch = Math.max(stitch, jStitch * 0.55);
    }

    // 3. Back denim yoke V-seam across upper glutes
    if (rz < -8) {
      const yokeY = 16.5 + Math.max(0, 34 - Math.abs(rx)) * 0.22;
      const yokeLine = gauss(dTop, yokeY, 1.35) * smoothstep(-8, -18, rz);
      shade *= 1 - yokeLine * 0.1;
      stitch = Math.max(stitch, yokeLine * 0.6);
    }

    // 4. Subtle front-thigh natural wash highlight
    if (rz > 6 && dTop > 18 && dBot > 6) {
      const thighGlow = gauss(Math.abs(rx), 28, 15) * smoothstep(6, 22, rz) * 0.09;
      shade += thighGlow;
    }

    // 5. Turned-up leg cuff hem seam & contrast
    if (dBot < 6.8) {
      shade *= lerp(0.9, 0.97, smoothstep(0, 6.8, dBot));
      stitch = Math.max(stitch, gauss(dBot, 4.8, 1.1) * 0.72);
    }

    // 6. Subtle inner lip darkening for 3D depth
    if (vLipKind[i] !== 0) {
      shade *= 0.72;
      stitch = 0;
    }

    vShade[i] = clamp(shade, 0.65, 1.14);
    vStitch[i] = clamp(stitch, 0, 1);
  }

  shorts._distTop = distTop;
  shorts._distBot = distBot;
  shorts.uvs = uvs;
  shorts.vShade = vShade;
  shorts.vStitch = vStitch;
  shorts._parentShell = bodyShell;
  shorts.topologyVersion += 1;
}

/**
 * Evaluates live deformed 3D vertices & smooth normals of the short shorts.
 * Inheriting exact 5-bone LBS deformation directly from `bodyShell` guarantees
 * zero clipping across ALL 5 actions (Parada, Andar, Sentar, Pular, Deitar) and ALL morphs!
 */
export function updateShortsPose(
  shorts: ShortsShell,
  bodyShell: MeshShell,
  action: ActionType,
  t: number,
  shortsState: ShortsLayerState
): void {
  if (!shortsState.enabled) return;

  const rise = clamp(shortsState.rise, 0, 1);
  const length = clamp(shortsState.length, 0, 1);
  const fit = clamp(shortsState.fit, 0, 1);

  const topoSig = `${rise.toFixed(2)}_${length.toFixed(2)}`;
  if (shorts._parentShell !== bodyShell || shorts._topoSig !== topoSig) {
    rebuildShortsTopology(shorts, bodyShell, rise, length);
    shorts._topoSig = topoSig;
  }

  const V = shorts.verts.length;
  if (V === 0) return;

  const bVerts = bodyShell.verts;
  const bNorms = bodyShell.vNorms;
  const triA = shorts._triA;
  const triB = shorts._triB;
  const triC = shorts._triC;
  const wA = shorts._wA;
  const wB = shorts._wB;
  const wC = shorts._wC;
  const restX = shorts._restX;
  const restY = shorts._restY;
  const restZ = shorts._restZ;
  const distTop = shorts._distTop;
  const distBot = shorts._distBot;
  const lipKind = shorts._lipKind;
  const outVerts = shorts.verts;

  // Subtle walk/jump cuff inertia on loose hems (zero motion when idle!)
  const walkSwing =
    action === 'walk'
      ? Math.sin(t * 4.2 - 0.6) * (0.45 + fit * 0.85)
      : action === 'jump' || action === 'jump2' || action === 'jumpingJack'
      ? Math.sin(t * 4.2) * (0.55 + fit * 0.9)
      : 0;

  for (let i = 0; i < V; i++) {
    const a = triA[i];
    const b = triB[i];
    const c = triC[i];
    const wa = wA[i];
    const wb = wB[i];
    const wc = wC[i];

    const va = bVerts[a];
    const vb = bVerts[b];
    const vc = bVerts[c];

    const px = va.x * wa + vb.x * wb + vc.x * wc;
    const py = va.y * wa + vb.y * wb + vc.y * wc;
    const pz = va.z * wa + vb.z * wb + vc.z * wc;

    const a3 = a * 3;
    const b3 = b * 3;
    const c3 = c * 3;
    let nx = bNorms[a3] * wa + bNorms[b3] * wb + bNorms[c3] * wc;
    let ny = bNorms[a3 + 1] * wa + bNorms[b3 + 1] * wb + bNorms[c3 + 1] * wc;
    let nz = bNorms[a3 + 2] * wa + bNorms[b3 + 2] * wb + bNorms[c3 + 2] * wc;

    const rx = restX[i];
    const ry = restY[i];
    const rz = restZ[i];
    const ax = Math.abs(rx);

    // Prevent inward normal crossing inside the intergluteal cleft or inner-thigh crease
    const inBackCleft = rz < -8 && ax < 12 && ry > -116 && ry < -62;
    const inFrontGroin = rz > 4 && ax < 10 && ry > -115 && ry < -75;
    if (inBackCleft || inFrontGroin) {
      if (rx > 0.35 && nx < 0) nx *= 0.15;
      else if (rx < -0.35 && nx > 0) nx *= 0.15;
    }

    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    const dTop = distTop[i];
    const dBot = distBot[i];
    const lip = lipKind[i];

    // Base tailored fabric clearance over skin
    let thick = 1.25 + fit * 0.55;

    // 1. Structured waistband ridge along top 11 units (clean physical silhouette step)
    const waistRidge = smoothstep(12.5, 9.0, dTop) * 0.52;
    thick += waistRidge;

    // 2. Smooth fabric bridging across intergluteal cleft & front groin valley
    //    (real denim/twill shorts span across midline creases instead of vacuum-sealing!)
    const backValley =
      smoothstep(-6, -18, rz) *
      gauss(rx, 0, 8.2) *
      smoothstep(-116, -98, ry) *
      smoothstep(-58, -74, ry);
    const frontValley =
      smoothstep(4, 16, rz) *
      gauss(rx, 0, 7.2) *
      smoothstep(-115, -96, ry) *
      smoothstep(-70, -86, ry);
    thick += backValley * (2.6 + fit * 1.4) + frontValley * (1.25 + fit * 0.8);

    // 3. Natural relaxed leg cuff opening around thighs (stronger near hem edge)
    const cuffZone = smoothstep(26, 0, dBot) * smoothstep(-94, -112, ry);
    const cuffFlare = cuffZone * (1.05 + fit * 3.4);
    thick += cuffFlare;

    // Inner-lip tuck for 3D edge thickness (waistband top cap + leg cuff bottom rim)
    let dyExtra = 0;
    if (lip === 1) {
      thick = 0.18;
    } else if (lip === 2) {
      thick = Math.max(0.45, thick * 0.42);
      dyExtra = 0.75;
    }

    const swingZ = cuffZone * walkSwing * (rx >= 0 ? 1 : -1) * (lip === 0 ? 1 : 0.7);
    const propScale = bodyShell.isChildProportion ? CHILD_STATURE_SCALE : 1;
    const effThick = thick * propScale;
    const vt = outVerts[i];
    vt.x = px + nx * effThick;
    vt.y = py + ny * effThick + dyExtra * propScale;
    vt.z = pz + nz * effThick + swingZ * propScale;
  }

  // Recompute smooth vertex normals & face centers for crisp PBR & 2D shading
  const faces = shorts.faces;
  const F = faces.length;
  const vNorms = shorts.vNorms;
  const fNorms = shorts.fNorms;
  const fCenters = shorts.fCenters;
  vNorms.fill(0);

  for (let fi = 0; fi < F; fi++) {
    const fv = faces[fi].v;
    const v0 = outVerts[fv[0]];
    const v1 = outVerts[fv[1]];
    const v2 = outVerts[fv[2]];

    const ux = v1.x - v0.x;
    const uy = v1.y - v0.y;
    const uz = v1.z - v0.z;
    const wx = v2.x - v0.x;
    const wy = v2.y - v0.y;
    const wz = v2.z - v0.z;

    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const f3 = fi * 3;
    fNorms[f3] = nx;
    fNorms[f3 + 1] = ny;
    fNorms[f3 + 2] = nz;
    fCenters[f3] = (v0.x + v1.x + v2.x) / 3;
    fCenters[f3 + 1] = (v0.y + v1.y + v2.y) / 3;
    fCenters[f3 + 2] = (v0.z + v1.z + v2.z) / 3;

    // Only accumulate main outer faces into smooth vertex normals so rim caps stay crisp
    const weight = shorts.fIsRimCap[fi] ? 0.25 : 1.0;
    for (let k = 0; k < 3; k++) {
      const k3 = fv[k] * 3;
      vNorms[k3] += nx * weight;
      vNorms[k3 + 1] += ny * weight;
      vNorms[k3 + 2] += nz * weight;
    }
  }

  for (let i = 0; i < V; i++) {
    const i3 = i * 3;
    const nl = Math.hypot(vNorms[i3], vNorms[i3 + 1], vNorms[i3 + 2]) || 1;
    vNorms[i3] /= nl;
    vNorms[i3 + 1] /= nl;
    vNorms[i3 + 2] /= nl;
  }
}
```

## `src/engine/types.ts` (linhas 476–492 e 526–537)

```ts
export type ClothingColorId = 'linho' | 'carvao' | 'terracota' | 'azul' | 'rosa';
export type NecklineStyleId = 'redondo' | 'v' | 'quadrado' | 'alto';

export interface ClothingLayerState {
  enabled: boolean;
  color: ClothingColorId;
  /** Fabric looseness & airy waist/hem drape (0 = fitted, 1 = breezy loose) */
  looseness: number;
  /** Optional breeze intensity when idle/moving (0 = calm breathing only when idle) */
  breeze: number;
  /** Neckline cut driven along magnetic upper-bust & collarbone anchors */
  necklineStyle: NecklineStyleId;
  /** Continuous neckline depth (0 = modest high, 1 = deep plunge) */
  necklineDepth: number;
  /** Visualize magnetic surface-anchor points on shoulders, upper bust, back & armholes */
  showMagneticPins: boolean;
}

export type ShortsColorId = 'jeans' | 'jeansClaro' | 'preto' | 'caqui' | 'vinho';

export interface ShortsLayerState {
  enabled: boolean;
  color: ShortsColorId;
  /** Short length along thighs (0 = hotpants, 0.36 = casual short shorts, 1 = mid-thigh) */
  length: number;
  /** Waistband rise (0 = low-rise, 0.62 = mid-high rise, 1 = high-waisted) */
  rise: number;
  /** Thigh & hem relaxation (0 = fitted, 0.35 = natural casual, 1 = relaxed flare) */
  fit: number;
}
```

## `src/engine/renderer3d.ts` (texturas, materiais, geometria e sync WebGL)

### Texturas (`src/engine/renderer3d.ts`, linhas 70–140)

```ts
export function createLinenWeaveTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, size, size);
    // Subtle cross-hatch linen/cotton weave micro-texture
    for (let y = 0; y < size; y += 2) {
      const v = 242 + ((y * 7) % 10);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 2) {
      const v = 236 + ((x * 5) % 12);
      ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
      ctx.fillRect(x, 0, 1, size);
    }
    // Delicate slub threads
    ctx.fillStyle = 'rgba(218, 214, 208, 0.25)';
    for (let i = 0; i < 42; i++) {
      const sx = (i * 37) % size;
      const sy = (i * 53) % size;
      ctx.fillRect(sx, sy, 8 + (i % 10), 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createDenimTwillTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#efefef';
    ctx.fillRect(0, 0, size, size);
    // Subtle 45-degree diagonal denim/twill weave ribs
    ctx.strokeStyle = 'rgba(210, 214, 220, 0.45)';
    ctx.lineWidth = 1.25;
    for (let k = -size; k < size * 2; k += 4) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + size, size);
      ctx.stroke();
    }
    // Fine horizontal weft grain
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(186,192,200,0.16)';
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}
```

### Campos GPU e Materiais (`src/engine/renderer3d.ts`, linhas 716–751 e 1338–1416)

```ts
  // Dynamic Cloth (Camada 2 · Regata Leve) GPU Resources
  private clothShellRef: TankTopShell | null = null;
  private clothPosAttr: THREE.BufferAttribute | null = null;
  private clothNormAttr: THREE.BufferAttribute | null = null;
  private clothUpperGeo: THREE.BufferGeometry | null = null;
  private clothLowerGeo: THREE.BufferGeometry | null = null;
  private clothWireGeo: THREE.BufferGeometry | null = null;
  private clothWeaveTex: THREE.CanvasTexture;
  private clothUpperMat: THREE.MeshPhysicalMaterial;
  private clothLowerOuterMat: THREE.MeshPhysicalMaterial;
  private clothLowerInnerMat: THREE.MeshStandardMaterial;
  private clothWireMat: THREE.LineBasicMaterial;
  private clothUpperMesh: THREE.Mesh | null = null;
  private clothLowerOuterMesh: THREE.Mesh | null = null;
  private clothLowerInnerMesh: THREE.Mesh | null = null;
  private clothOutlineUpperMesh: THREE.Mesh | null = null;
  private clothOutlineLowerMesh: THREE.Mesh | null = null;
  private clothWireLines: THREE.LineSegments | null = null;

  // Dynamic Shorts (Camada 2 · Shorts Curto) GPU Resources
  private shortsShellRef: ShortsShell | null = null;
  private shortsTopoVer = -1;
  private shortsLastColorSig = '';
  private shortsPosAttr: THREE.BufferAttribute | null = null;
  private shortsNormAttr: THREE.BufferAttribute | null = null;
  private shortsColorAttr: THREE.BufferAttribute | null = null;
  private shortsGeo: THREE.BufferGeometry | null = null;
  private shortsWireGeo: THREE.BufferGeometry | null = null;
  private shortsTwillTex: THREE.CanvasTexture;
  private shortsOuterMat: THREE.MeshPhysicalMaterial;
  private shortsInnerMat: THREE.MeshStandardMaterial;
  private shortsWireMat: THREE.LineBasicMaterial;
  private shortsOuterMesh: THREE.Mesh | null = null;
  private shortsInnerMesh: THREE.Mesh | null = null;
  private shortsOutlineMesh: THREE.Mesh | null = null;
  private shortsWireLines: THREE.LineSegments | null = null;

    // Cloth Materials (PBR Linen/Cotton with soft sheen + weave texture + GPU polygonOffset)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.clothWeaveTex = createLinenWeaveTexture(maxAniso);

    this.clothUpperMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2ebe0,
      map: this.clothWeaveTex,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.5,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.clothLowerOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2ebe0,
      map: this.clothWeaveTex,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.5,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.clothLowerInnerMat = new THREE.MeshStandardMaterial({
      color: 0x6c6662,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.25,
      side: THREE.BackSide,
    });

    this.clothWireMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.58,
      depthTest: true,
    });

    // Shorts Materials (Diagonal Denim/Twill PBR + tailored per-vertex shading & stitching)
    this.shortsTwillTex = createDenimTwillTexture(maxAniso);
    this.shortsOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.shortsTwillTex,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(0xdbeafe),
      envMapIntensity: 0.45,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.shortsInnerMat = new THREE.MeshStandardMaterial({
      color: 0x1c283a,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.BackSide,
    });
    this.shortsWireMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.55,
      depthTest: true,
    });
```

### Geometria & Dispose (`src/engine/renderer3d.ts`, linhas 2707–2917)

```ts
  private disposeClothMeshes() {
    const meshes = [
      this.clothUpperMesh,
      this.clothLowerOuterMesh,
      this.clothLowerInnerMesh,
      this.clothOutlineUpperMesh,
      this.clothOutlineLowerMesh,
      this.clothWireLines,
    ];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m) this.scene.remove(m);
    }
    this.clothUpperMesh = null;
    this.clothLowerOuterMesh = null;
    this.clothLowerInnerMesh = null;
    this.clothOutlineUpperMesh = null;
    this.clothOutlineLowerMesh = null;
    this.clothWireLines = null;

    this.clothUpperGeo?.dispose();
    this.clothLowerGeo?.dispose();
    this.clothWireGeo?.dispose();
    this.clothUpperGeo = null;
    this.clothLowerGeo = null;
    this.clothWireGeo = null;
  }

  private ensureClothGeometry(cloth: TankTopShell) {
    if (this.clothShellRef === cloth && this.clothUpperGeo && this.clothLowerGeo) return;
    this.disposeClothMeshes();
    this.clothShellRef = cloth;

    const V = cloth.verts.length;
    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const uvArr = new Float32Array(V * 2);

    // Assign clean cylindrical UVs for linen micro-weave texture
    for (let i = 0; i < V; i++) {
      const col = i % 48;
      const row = Math.floor(i / 48);
      uvArr[i * 2] = col / 48;
      uvArr[i * 2 + 1] = row / 14;
    }

    this.clothPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.clothPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.clothNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.clothNormAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uvArr, 2);

    const upperTris: number[] = [];
    const lowerTris: number[] = [];
    const wireEdges: number[] = [];

    for (let fi = 0; fi < cloth.faces.length; fi++) {
      const fv = cloth.faces[fi].v;
      const target = cloth.fSingleSided[fi] === 1 ? upperTris : lowerTris;
      for (let k = 1; k < fv.length - 1; k++) {
        target.push(fv[0], fv[k], fv[k + 1]);
      }
      for (let k = 0; k < fv.length; k++) {
        wireEdges.push(fv[k], fv[(k + 1) % fv.length]);
      }
    }

    this.clothUpperGeo = new THREE.BufferGeometry();
    this.clothUpperGeo.setAttribute('position', this.clothPosAttr);
    this.clothUpperGeo.setAttribute('normal', this.clothNormAttr);
    this.clothUpperGeo.setAttribute('uv', uvAttr);
    this.clothUpperGeo.setIndex(upperTris);

    this.clothLowerGeo = new THREE.BufferGeometry();
    this.clothLowerGeo.setAttribute('position', this.clothPosAttr);
    this.clothLowerGeo.setAttribute('normal', this.clothNormAttr);
    this.clothLowerGeo.setAttribute('uv', uvAttr);
    this.clothLowerGeo.setIndex(lowerTris);

    this.clothWireGeo = new THREE.BufferGeometry();
    this.clothWireGeo.setAttribute('position', this.clothPosAttr);
    this.clothWireGeo.setIndex(wireEdges);

    this.clothUpperMesh = new THREE.Mesh(this.clothUpperGeo, this.clothUpperMat);
    this.clothUpperMesh.castShadow = !this.isSoftwareGl;
    this.clothUpperMesh.receiveShadow = !this.isSoftwareGl;
    this.clothUpperMesh.frustumCulled = false;
    this.scene.add(this.clothUpperMesh);

    this.clothLowerOuterMesh = new THREE.Mesh(this.clothLowerGeo, this.clothLowerOuterMat);
    this.clothLowerOuterMesh.castShadow = !this.isSoftwareGl;
    this.clothLowerOuterMesh.receiveShadow = !this.isSoftwareGl;
    this.clothLowerOuterMesh.frustumCulled = false;
    this.scene.add(this.clothLowerOuterMesh);

    this.clothLowerInnerMesh = new THREE.Mesh(this.clothLowerGeo, this.clothLowerInnerMat);
    this.clothLowerInnerMesh.receiveShadow = !this.isSoftwareGl;
    this.clothLowerInnerMesh.frustumCulled = false;
    this.scene.add(this.clothLowerInnerMesh);

    this.clothOutlineUpperMesh = new THREE.Mesh(this.clothUpperGeo, this.outlineMat);
    this.clothOutlineUpperMesh.frustumCulled = false;
    this.scene.add(this.clothOutlineUpperMesh);

    this.clothOutlineLowerMesh = new THREE.Mesh(this.clothLowerGeo, this.outlineMat);
    this.clothOutlineLowerMesh.frustumCulled = false;
    this.scene.add(this.clothOutlineLowerMesh);

    this.clothWireLines = new THREE.LineSegments(this.clothWireGeo, this.clothWireMat);
    this.clothWireLines.frustumCulled = false;
    this.clothWireLines.visible = false;
    this.clothWireLines.renderOrder = 11;
    this.scene.add(this.clothWireLines);
  }

  private disposeShortsMeshes() {
    const meshes = [
      this.shortsOuterMesh,
      this.shortsInnerMesh,
      this.shortsOutlineMesh,
      this.shortsWireLines,
    ];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m) this.scene.remove(m);
    }
    this.shortsOuterMesh = null;
    this.shortsInnerMesh = null;
    this.shortsOutlineMesh = null;
    this.shortsWireLines = null;

    this.shortsGeo?.dispose();
    this.shortsWireGeo?.dispose();
    this.shortsGeo = null;
    this.shortsWireGeo = null;
    this.shortsPosAttr = null;
    this.shortsNormAttr = null;
    this.shortsColorAttr = null;
  }

  private ensureShortsGeometry(shorts: ShortsShell) {
    if (
      this.shortsShellRef === shorts &&
      this.shortsTopoVer === shorts.topologyVersion &&
      this.shortsGeo
    ) {
      return;
    }
    this.disposeShortsMeshes();
    this.shortsShellRef = shorts;
    this.shortsTopoVer = shorts.topologyVersion;
    this.shortsLastColorSig = '';

    const V = shorts.verts.length;
    if (V === 0 || shorts.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const colArr = new Float32Array(V * 3);
    colArr.fill(1);

    this.shortsPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.shortsPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.shortsNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.shortsNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.shortsColorAttr = new THREE.BufferAttribute(colArr, 3);
    this.shortsColorAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(new Float32Array(shorts.uvs), 2);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < shorts.faces.length; fi++) {
      const fv = shorts.faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
      if (shorts.fIsRimCap[fi] === 0) {
        wireEdges.push(fv[0], fv[1], fv[1], fv[2], fv[2], fv[0]);
      }
    }

    this.shortsGeo = new THREE.BufferGeometry();
    this.shortsGeo.setAttribute('position', this.shortsPosAttr);
    this.shortsGeo.setAttribute('normal', this.shortsNormAttr);
    this.shortsGeo.setAttribute('color', this.shortsColorAttr);
    this.shortsGeo.setAttribute('uv', uvAttr);
    this.shortsGeo.setIndex(triIndices);

    this.shortsWireGeo = new THREE.BufferGeometry();
    this.shortsWireGeo.setAttribute('position', this.shortsPosAttr);
    this.shortsWireGeo.setIndex(wireEdges);

    this.shortsOuterMesh = new THREE.Mesh(this.shortsGeo, this.shortsOuterMat);
    this.shortsOuterMesh.castShadow = !this.isSoftwareGl;
    this.shortsOuterMesh.receiveShadow = !this.isSoftwareGl;
    this.shortsOuterMesh.frustumCulled = false;
    this.scene.add(this.shortsOuterMesh);

    this.shortsInnerMesh = new THREE.Mesh(this.shortsGeo, this.shortsInnerMat);
    this.shortsInnerMesh.receiveShadow = !this.isSoftwareGl;
    this.shortsInnerMesh.frustumCulled = false;
    this.scene.add(this.shortsInnerMesh);

    this.shortsOutlineMesh = new THREE.Mesh(this.shortsGeo, this.outlineMat);
    this.shortsOutlineMesh.frustumCulled = false;
    this.scene.add(this.shortsOutlineMesh);

    this.shortsWireLines = new THREE.LineSegments(this.shortsWireGeo, this.shortsWireMat);
    this.shortsWireLines.frustumCulled = false;
    this.shortsWireLines.visible = false;
    this.shortsWireLines.renderOrder = 11;
    this.scene.add(this.shortsWireLines);
  }
```

### Sync de Buffers por Frame e Chamada no Render (`src/engine/renderer3d.ts`, linhas 3455–3585 e 4069–4091)

```ts
  private syncClothBuffers(cloth: TankTopShell, opts: RenderOptions) {
    if (!this.clothPosAttr || !this.clothNormAttr) return;

    const V = cloth.verts.length;
    const pArr = this.clothPosAttr.array as Float32Array;
    const nArr = this.clothNormAttr.array as Float32Array;
    const verts = cloth.verts;
    const vNorms = cloth.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.clothPosAttr.needsUpdate = true;
    this.clothNormAttr.needsUpdate = true;

    const clothState = opts.clothState ?? DEFAULT_CLOTHING_LAYER;
    const cPal = CLOTH_PALETTES[clothState.color] || CLOTH_PALETTES.linho;
    const outerRgb: [number, number, number] = [
      Math.round(cPal.lit[0] * 0.68 + cPal.mid[0] * 0.32),
      Math.round(cPal.lit[1] * 0.68 + cPal.mid[1] * 0.32),
      Math.round(cPal.lit[2] * 0.68 + cPal.mid[2] * 0.32),
    ];

    setRgbSrgb(this.clothUpperMat.color, outerRgb);
    setRgbSrgb(this.clothLowerOuterMat.color, outerRgb);
    setRgbSrgb(this.clothLowerInnerMat.color, cPal.inner);

    const showCloth = Boolean(clothState.enabled);
    if (this.clothUpperMesh) this.clothUpperMesh.visible = showCloth;
    if (this.clothLowerOuterMesh) this.clothLowerOuterMesh.visible = showCloth;
    if (this.clothLowerInnerMesh) this.clothLowerInnerMesh.visible = showCloth;
    // Skip BackSide outline on thin single-sided upper straps/neckline to avoid interior ink artifacts;
    // keep crisp outline on the lower draped cloth silhouette.
    if (this.clothOutlineUpperMesh) this.clothOutlineUpperMesh.visible = false;
    if (this.clothOutlineLowerMesh) this.clothOutlineLowerMesh.visible = showCloth && opts.showInk;
    if (this.clothWireLines) this.clothWireLines.visible = showCloth && opts.showQuadsOverlay;

    // Update 3D Magnetic Anchor Pins
    const showPins = showCloth && Boolean(clothState.showMagneticPins) && cloth.magneticPins.length > 0;
    if (showPins) {
      const nPins = Math.min(24, cloth.magneticPins.length);
      this.pinMesh.count = nPins;
      this.pinRingMesh.count = nPins;
      for (let i = 0; i < nPins; i++) {
        const pin = cloth.magneticPins[i];
        _tmpPos.set(pin.x + pin.nx * 0.9, pin.y + pin.ny * 0.9, pin.z + pin.nz * 0.9);
        _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.pinMesh.setMatrixAt(i, _tmpMat4);
        this.pinRingMesh.setMatrixAt(i, _tmpMat4);
        _tmpColor.setHex(PIN_ZONE_COLORS[pin.zone] || 0x38bdf8);
        this.pinMesh.setColorAt(i, _tmpColor);
      }
      this.pinMesh.instanceMatrix.needsUpdate = true;
      this.pinRingMesh.instanceMatrix.needsUpdate = true;
      if (this.pinMesh.instanceColor) this.pinMesh.instanceColor.needsUpdate = true;
      this.pinMesh.visible = true;
      this.pinRingMesh.visible = true;
    } else {
      this.pinMesh.visible = false;
      this.pinRingMesh.visible = false;
    }
  }

  private syncShortsBuffers(shorts: ShortsShell, opts: RenderOptions) {
    if (!this.shortsPosAttr || !this.shortsNormAttr || !this.shortsColorAttr) return;

    const V = shorts.verts.length;
    const pArr = this.shortsPosAttr.array as Float32Array;
    const nArr = this.shortsNormAttr.array as Float32Array;
    const verts = shorts.verts;
    const vNorms = shorts.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.shortsPosAttr.needsUpdate = true;
    this.shortsNormAttr.needsUpdate = true;

    const sState = opts.shortsState ?? DEFAULT_SHORTS_LAYER;
    const sPal = SHORTS_PALETTES[sState.color] || SHORTS_PALETTES.jeans;
    this.shortsOuterMat.roughness = sPal.roughness;
    this.shortsOuterMat.sheen = sPal.sheen;
    setRgbSrgb(this.shortsInnerMat.color, sPal.inner);

    const colorSig = `${sState.color}|${shorts.topologyVersion}`;
    if (colorSig !== this.shortsLastColorSig) {
      this.shortsLastColorSig = colorSig;
      const cArr = this.shortsColorAttr.array as Float32Array;
      const baseRgb: [number, number, number] = [
        Math.round(sPal.lit[0] * 0.56 + sPal.mid[0] * 0.44),
        Math.round(sPal.lit[1] * 0.56 + sPal.mid[1] * 0.44),
        Math.round(sPal.lit[2] * 0.56 + sPal.mid[2] * 0.44),
      ];
      const vShade = shorts.vShade;
      const vStitch = shorts.vStitch;

      for (let i = 0; i < V; i++) {
        setRgbSrgb(_tmpColor, baseRgb);
        _tmpColor.multiplyScalar(vShade[i]);
        if (vStitch[i] > 0.02) {
          setRgbSrgb(_tmpColor2, sPal.stitch);
          _tmpColor.lerp(_tmpColor2, vStitch[i] * 0.55);
        }
        const i3 = i * 3;
        cArr[i3] = _tmpColor.r;
        cArr[i3 + 1] = _tmpColor.g;
        cArr[i3 + 2] = _tmpColor.b;
      }
      this.shortsColorAttr.needsUpdate = true;
    }

    const showShorts = Boolean(sState.enabled);
    if (this.shortsOuterMesh) this.shortsOuterMesh.visible = showShorts;
    if (this.shortsInnerMesh) this.shortsInnerMesh.visible = showShorts;
    if (this.shortsOutlineMesh) this.shortsOutlineMesh.visible = showShorts && opts.showInk;
    if (this.shortsWireLines) this.shortsWireLines.visible = showShorts && opts.showQuadsOverlay;
  }

    if (isFull && !hairOnlyView && opts.cloth && opts.clothState?.enabled) {
      this.ensureClothGeometry(opts.cloth);
      this.syncClothBuffers(opts.cloth, opts);
    } else {
      if (this.clothUpperMesh) this.clothUpperMesh.visible = false;
      if (this.clothLowerOuterMesh) this.clothLowerOuterMesh.visible = false;
      if (this.clothLowerInnerMesh) this.clothLowerInnerMesh.visible = false;
      if (this.clothOutlineUpperMesh) this.clothOutlineUpperMesh.visible = false;
      if (this.clothOutlineLowerMesh) this.clothOutlineLowerMesh.visible = false;
      if (this.clothWireLines) this.clothWireLines.visible = false;
      this.pinMesh.visible = false;
      this.pinRingMesh.visible = false;
    }

    if (isFull && !hairOnlyView && opts.shorts && opts.shortsState?.enabled && opts.shorts.verts.length > 0) {
      this.ensureShortsGeometry(opts.shorts);
      this.syncShortsBuffers(opts.shorts, opts);
    } else {
      if (this.shortsOuterMesh) this.shortsOuterMesh.visible = false;
      if (this.shortsInnerMesh) this.shortsInnerMesh.visible = false;
      if (this.shortsOutlineMesh) this.shortsOutlineMesh.visible = false;
      if (this.shortsWireLines) this.shortsWireLines.visible = false;
    }
```

## `src/App.tsx` (linhas 438–439 e 760–778)

```ts
  const clothShellRef = useRef<TankTopShell>(createTankTopShell());
  const shortsShellRef = useRef<ShortsShell>(createShortsShell());

    const cloth = clothShellRef.current;
    if (isFull && cloth && st.clothingLayer.enabled) {
      const clothTime = st.action === 'idle' && st.breathEnabled ? st.breathTime : st.animTime;
      updateTankTopPose(
        cloth,
        shell,
        st.action,
        clothTime,
        st.morphs,
        st.skinLayer,
        st.clothingLayer,
        st.shortsLayer.enabled
      );
    }

    const shorts = shortsShellRef.current;
    if (isFull && shorts && st.shortsLayer.enabled) {
      updateShortsPose(shorts, shell, st.action, st.animTime, st.shortsLayer);
    }
```

## `src/engine/deform.ts` (drivers cinemáticos de movimento do tecido)

```ts
// computeLieKinematics (linhas 792–797)
  // Gentle tank top motion as she lowers and reclines onto her back
  const motionBell = Math.sin(smoothstep(0.05, 0.88, u) * Math.PI);
  const clothSlideY = 4.2 * motionBell + 2.4 * reclineT;
  const clothWaistLiftY = 5.5 * motionBell + 2.8 * reclineT;
  const clothBillowR = 3.6 * motionBell + 1.8 * reclineT;


// computeLie2Kinematics (linhas 1647–1652)
  const reclineFactor = clamp(-bodyPitch / (Math.PI * 0.5), 0, 1);
  const motionBell = Math.sin(smoothstep(0.04, 0.88, u) * Math.PI);
  const clothSlideY = 3.8 * motionBell + 2.2 * reclineFactor;
  const clothWaistLiftY = 4.8 * motionBell + 2.6 * reclineFactor;
  const clothBillowR = 3.2 * motionBell + 1.6 * reclineFactor;


// computeJumpKinematics (linhas 1744–1753 e 1775–1834)
    // Phase-lagged lightweight shirt displacement (lags down on launch, floats up above the waist on descent!)
    const descendFloat = smoothstep(0.15, 0.48, u) * smoothstep(0.68, 0.45, u);
    const lagWave = Math.sin(jumpArg - 0.58);
    const clothSlideY = clamp(lagWave * 9.5 + descendFloat * 6.5 - jumpCos * 3.5, -7.5, 13.5);
    const clothWaistLiftY = clamp(
      Math.max(0, lagWave) * 12.5 + descendFloat * 9.5 - Math.max(0, jumpCos) * 3.5,
      -4.5,
      20.0
    );
    const clothBillowR = 3.2 + Math.max(0, lagWave) * 7.5 + descendFloat * 5.5;

  const period = 2.0; // 2.0s cycle: ~0.56s squat anticipation + ~1.10s high flight + ~0.34s landing recovery
  const u = ((t / period) % 1 + 1) % 1;

  let crouch = 0;
  let pushExt = 0;
  let airH = 0;
  let airTuck = 0;
  let clothSlideY = 0;
  let clothWaistLiftY = 0;
  let clothBillowR = 0;

  if (u < 0.28) {
    // 1. Pre-jump anticipation squat (feet stay planted on ground!)
    const s = u / 0.28;
    crouch = Math.sin(s * Math.PI * 0.5);
    crouch = crouch * crouch * (3 - 2 * crouch);
    // As she drops into the squat, the light shirt trails slightly upward (+5.5u)
    clothSlideY = Math.sin(s * Math.PI) * 5.5;
    clothWaistLiftY = Math.sin(s * Math.PI) * 5.0;
    clothBillowR = Math.sin(s * Math.PI) * 3.8;
  } else if (u < 0.37) {
    // 2. Explosive upward launch from deep squat to takeoff
    const s = (u - 0.28) / 0.09;
    const ease = s * s * (3 - 2 * s);
    crouch = 1 - ease;
    pushExt = Math.sin(s * Math.PI);
    airH = Math.pow(s, 1.7) * 26;
    // Strong upward acceleration pulls the shirt DOWN to its lower magnetic stop (-7.8u)
    clothSlideY = lerp(2.5, -7.8, Math.sin(s * Math.PI * 0.5));
    clothWaistLiftY = -3.8 * Math.sin(s * Math.PI);
    clothBillowR = 3.2 + pushExt * 3.8;
  } else if (u < 0.82) {
    // 3. High parabolic flight (+114u apex) + hang-time + free-fall descent
    const s = (u - 0.37) / 0.45; // 0 = takeoff, 0.48 = high apex, 1.0 = touchdown
    const arch = Math.sin(Math.pow(s, 0.92) * Math.PI);
    airH = 26 + 88 * Math.pow(arch, 0.85); // Reaches +114u high!
    airTuck = Math.sin(s * Math.PI);
    pushExt = Math.max(0, 1 - s * 2.4) * 0.75;

    // From upper climb through apex and all the way down the fall, the body is heavier than the shirt,
    // so the entire shirt floats upward along the torso within the magnetic tether (+15.5u slide + +24.5u waist lift!)
    const floatIn = smoothstep(0.12, 0.42, s);
    const fallBoost = smoothstep(0.36, 0.82, s);
    const floatEnvelope = floatIn * (0.74 + 0.36 * fallBoost) * smoothstep(1.0, 0.91, s);
    const takeoffPull = (1 - smoothstep(0.0, 0.22, s)) * -7.8;

    clothSlideY = takeoffPull + floatEnvelope * 15.5;
    clothWaistLiftY = floatEnvelope * 24.5;
    clothBillowR = 4.8 + floatEnvelope * 15.0;
  } else {
    // 4. Touchdown impact absorption squat & smooth return to standing
    const s = (u - 0.82) / 0.18;
    const absorb = Math.sin(s * Math.PI);
    crouch = absorb * 0.68;
    const whipDown = Math.sin(s * Math.PI * 1.35) * -6.8 * (1 - s * 0.45);
    const residualFloat = Math.max(0, 1 - s * 3.2) * 9.5;
    clothSlideY = residualFloat + whipDown;
    clothWaistLiftY = Math.max(0, 1 - s * 2.6) * 11.5 + Math.max(0, -whipDown) * 0.5;
    clothBillowR = Math.sin(s * Math.PI) * 8.5;
  }

// computeJumpingJackLegKinematics (linhas 2679–2687)
  // Two-hop cloth float & hem billow (phase-lagged behind each hop apex so hem floats naturally on descent
  // while bust & neckline stay firmly anchored to the chest)
  const airWave = u * Math.PI * 4;
  const hopLag = Math.sin(airWave - 1.35);
  const armRaiseBonus = smoothstep(0.20, 0.46, u) * smoothstep(0.80, 0.52, u);
  const clothSlideY = clamp(hopLag * 3.4 + armRaiseBonus * 1.4, -2.5, 5.2);
  const clothWaistLiftY = clamp(Math.max(0, hopLag) * 7.2 + armRaiseBonus * 2.0, -2.0, 10.5);
  const clothBillowR = 1.0 + Math.max(0, hopLag) * 3.6 + armRaiseBonus * 0.8;


// computeArmChoreoKinematics (linhas 2785–2790)
  const elevFactor = clamp(clavElevZ / 0.44, 0, 1);
  const jjCloth = action === 'jumpingJack' ? computeJumpingJackLegKinematics(t) : null;
  const clothSlideY = jjCloth ? jjCloth.clothSlideY : elevFactor * 2.1 - bustPress * 0.45;
  const clothWaistLiftY = jjCloth ? jjCloth.clothWaistLiftY : elevFactor * 2.8;
  const clothBillowR = jjCloth ? jjCloth.clothBillowR : elevFactor * 1.4 + scapExpand * 0.8;

```
