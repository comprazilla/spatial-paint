import { clamp, lerp, smoothstep } from './deform';
import { CHILD_FLOOR_Y, CHILD_STATURE_SCALE } from './meshEngine';
import type {
  ActionType,
  AstralCapeColorId,
  AstralCapeLayerState,
  FacePoly,
  MeshShell,
  Vertex3D,
} from './types';

/**
 * Procedural Astral-Style Flowing Mantle/Cape Layer (Barycentric Shoulder-Pinned Cloth)
 *
 * Anchors its upper collar & shoulder yoke directly onto the live deformed body triangles
 * via exact barycentric coordinates (just like clothLayer & shortsLayer), then drapes
 * a multi-row pleated diagonal-losango Astral cloak behind the shoulders & back with
 * real-time action physics, breathing sway, gold hem trim, and body collision clearance.
 */

export const DEFAULT_ASTRAL_CAPE_LAYER: AstralCapeLayerState = {
  enabled: false,
  color: 'astral',
  length: 0.72,
  flow: 0.55,
};

export interface AstralCapePalette {
  label: string;
  swatch: string;
  outerLit: [number, number, number];
  outerMid: [number, number, number];
  outerDeep: [number, number, number];
  innerMid: [number, number, number];
  innerDeep: [number, number, number];
  trimGold: [number, number, number];
  roughness: number;
  sheen: number;
}

export const ASTRAL_CAPE_PALETTES: Record<AstralCapeColorId, AstralCapePalette> = {
  astral: {
    label: 'Índigo Astral',
    swatch: '#1f2856',
    outerLit: [74, 88, 162],
    outerMid: [34, 44, 96],
    outerDeep: [16, 20, 52],
    innerMid: [86, 62, 138],
    innerDeep: [38, 24, 72],
    trimGold: [232, 194, 108],
    roughness: 0.76,
    sheen: 0.52,
  },
  obsidian: {
    label: 'Noite Estelar',
    swatch: '#1d202d',
    outerLit: [68, 74, 96],
    outerMid: [32, 36, 48],
    outerDeep: [14, 16, 24],
    innerMid: [54, 76, 118],
    innerDeep: [24, 34, 58],
    trimGold: [212, 222, 238],
    roughness: 0.78,
    sheen: 0.45,
  },
  crimson: {
    label: 'Rubi Real',
    swatch: '#6e1f30',
    outerLit: [166, 56, 78],
    outerMid: [112, 28, 46],
    outerDeep: [56, 12, 22],
    innerMid: [76, 22, 38],
    innerDeep: [36, 10, 18],
    trimGold: [236, 196, 104],
    roughness: 0.74,
    sheen: 0.56,
  },
  ivory: {
    label: 'Alvorada',
    swatch: '#e5dfd2',
    outerLit: [248, 244, 236],
    outerMid: [220, 212, 198],
    outerDeep: [164, 154, 140],
    innerMid: [108, 116, 168],
    innerDeep: [58, 66, 112],
    trimGold: [222, 180, 92],
    roughness: 0.80,
    sheen: 0.42,
  },
};

export interface AstralCapeShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  uvs: Float32Array;
  /** Per-vertex shade multiplier (0.76..1.12) for pleat shading & depth */
  vShade: Float32Array;
  /** Per-vertex trim highlight (0..1) for celestial gold hem, lapel border & clasp */
  vTrim: Float32Array;
  /** Projected 2D screen coords */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  cols: number;
  rows: number;

  // Barycentric anchors for the upper shoulder-yoke columns (bound dynamically to parent shell!)
  _parentShell: MeshShell | null;
  _anchorTriA: Int32Array;
  _anchorTriB: Int32Array;
  _anchorTriC: Int32Array;
  _anchorWA: Float32Array;
  _anchorWB: Float32Array;
  _anchorWC: Float32Array;
  _anchorOffN: Float32Array;
  _anchorLiftY: Float32Array;
  /** Back-spine anchor triangles for dynamic back-collision clearance */
  _spineTriA: Int32Array;
  _spineTriB: Int32Array;
  _spineTriC: Int32Array;
  _spineWA: Float32Array;
  _spineWB: Float32Array;
  _spineWC: Float32Array;
}

const CAPE_COLS = 21; // u = -1 (right front clasp) -> 0 (center back) -> +1 (left front clasp)
const CAPE_ROWS = 14; // v = 0 (collar) -> 1 (celestial scalloped hem)

export function createAstralCapeShell(): AstralCapeShell {
  const V = CAPE_COLS * CAPE_ROWS;
  const verts: Vertex3D[] = new Array(V);
  const uvs = new Float32Array(V * 2);
  const vShade = new Float32Array(V);
  const vTrim = new Float32Array(V);

  for (let r = 0; r < CAPE_ROWS; r++) {
    const v = r / (CAPE_ROWS - 1);
    for (let c = 0; c < CAPE_COLS; c++) {
      const idx = r * CAPE_COLS + c;
      const u = (c / (CAPE_COLS - 1)) * 2 - 1; // -1..+1
      const au = Math.abs(u);
      verts[idx] = { x: u * 45, y: 65 - v * 260, z: -26 - v * 20, sym: c === (CAPE_COLS - 1) / 2 };
      uvs[idx * 2] = (u + 1) * 0.5;
      uvs[idx * 2 + 1] = v;

      // Soft pleat contrast + collar depth shading
      const pleat = Math.cos(u * Math.PI * 5.0) * v * 0.08;
      vShade[idx] = clamp(1.0 + pleat - (1 - v) * 0.06, 0.78, 1.12);

      // Gold Astral trim along bottom hem, side lapels, upper collar rim & front clasp
      const hemTrim = smoothstep(0.87, 0.94, v);
      const sideTrim = smoothstep(0.86, 0.96, au) * smoothstep(0.06, 0.14, v);
      const collarTrim = smoothstep(0.10, 0.0, v);
      const claspTrim = smoothstep(0.82, 0.95, au) * smoothstep(0.18, 0.04, v);
      vTrim[idx] = clamp(Math.max(hemTrim, sideTrim * 0.85, collarTrim * 0.78, claspTrim), 0, 1);
    }
  }

  // Alternating Diagonal Losango triangulation (ZERO blocky orthogonal grid!)
  const faces: FacePoly[] = [];
  for (let r = 0; r < CAPE_ROWS - 1; r++) {
    for (let c = 0; c < CAPE_COLS - 1; c++) {
      const a = r * CAPE_COLS + c;
      const b = a + 1;
      const d = (r + 1) * CAPE_COLS + c;
      const e = d + 1;
      const flip = ((r + c) & 1) === 1;
      // Outward winding pointing away from the character's back (-Z) and sides
      if (!flip) {
        faces.push({ v: [a, b, e], block: 'cape' });
        faces.push({ v: [a, e, d], block: 'cape' });
      } else {
        faces.push({ v: [a, b, d], block: 'cape' });
        faces.push({ v: [b, e, d], block: 'cape' });
      }
    }
  }

  const F = faces.length;
  return {
    verts,
    faces,
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    uvs,
    vShade,
    vTrim,
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    cols: CAPE_COLS,
    rows: CAPE_ROWS,
    _parentShell: null,
    _anchorTriA: new Int32Array(CAPE_COLS),
    _anchorTriB: new Int32Array(CAPE_COLS),
    _anchorTriC: new Int32Array(CAPE_COLS),
    _anchorWA: new Float32Array(CAPE_COLS),
    _anchorWB: new Float32Array(CAPE_COLS),
    _anchorWC: new Float32Array(CAPE_COLS),
    _anchorOffN: new Float32Array(CAPE_COLS),
    _anchorLiftY: new Float32Array(CAPE_COLS),
    _spineTriA: new Int32Array(6),
    _spineTriB: new Int32Array(6),
    _spineTriC: new Int32Array(6),
    _spineWA: new Float32Array(6),
    _spineWB: new Float32Array(6),
    _spineWC: new Float32Array(6),
  };
}

/**
 * Closest point on triangle (A, B, C) to query point P, returning barycentric (wa, wb, wc) + dist^2.
 */
function closestPointOnTri(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): [number, number, number, number] {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    return [1, 0, 0, apx * apx + apy * apy + apz * apz];
  }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    return [0, 1, 0, bpx * bpx + bpy * bpy + bpz * bpz];
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const qx = ax + v * abx - px;
    const qy = ay + v * aby - py;
    const qz = az + v * abz - pz;
    return [1 - v, v, 0, qx * qx + qy * qy + qz * qz];
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    return [0, 0, 1, cpx * cpx + cpy * cpy + cpz * cpz];
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const qx = ax + w * acx - px;
    const qy = ay + w * acy - py;
    const qz = az + w * acz - pz;
    return [1 - w, 0, w, qx * qx + qy * qy + qz * qz];
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = bx + w * (cx - bx) - px;
    const qy = by + w * (cy - by) - py;
    const qz = bz + w * (cz - bz) - pz;
    return [0, 1 - w, w, qx * qx + qy * qy + qz * qz];
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const u = 1 - v - w;
  const qx = ax * u + bx * v + cx * w - px;
  const qy = ay * u + by * v + cy * w - py;
  const qz = az * u + bz * v + cz * w - pz;
  return [u, v, w, qx * qx + qy * qy + qz * qz];
}

/**
 * Binds the cape's collar/shoulder anchor columns and back-spine clearance probes
 * directly to the parent body mesh triangles using exact barycentric coordinates.
 */
function bindCapeToBody(cape: AstralCapeShell, body: MeshShell): void {
  const rx = body.restX;
  const ry = body.restY;
  const rz = body.restZ;
  const faces = body.faces;

  // Pre-filter upper-torso / shoulder / back triangles (excludes arms beyond deltoid & head above neck)
  const candTris: Array<[number, number, number]> = [];
  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length < 3) continue;
    for (let k = 1; k < fv.length - 1; k++) {
      const a = fv[0], b = fv[k], c = fv[k + 1];
      const avgY = (ry[a] + ry[b] + ry[c]) / 3;
      const avgAx = (Math.abs(rx[a]) + Math.abs(rx[b]) + Math.abs(rx[c])) / 3;
      if (avgY >= -115 && avgY <= 86 && avgAx <= 66) {
        candTris.push([a, b, c]);
      }
    }
  }
  if (candTris.length === 0) return;

  const findNearestTri = (qx: number, qy: number, qz: number) => {
    let bestD = Infinity;
    let bA = candTris[0][0], bB = candTris[0][1], bC = candTris[0][2];
    let bWA = 1, bWB = 0, bWC = 0;
    for (let i = 0; i < candTris.length; i++) {
      const [a, b, c] = candTris[i];
      const [wa, wb, wc, d2] = closestPointOnTri(
        qx, qy, qz,
        rx[a], ry[a], rz[a],
        rx[b], ry[b], rz[b],
        rx[c], ry[c], rz[c]
      );
      if (d2 < bestD) {
        bestD = d2;
        bA = a; bB = b; bC = c;
        bWA = wa; bWB = wb; bWC = wc;
      }
    }
    return { a: bA, b: bB, c: bC, wa: bWA, wb: bWB, wc: bWC };
  };

  // Bind 21 shoulder-yoke / collar columns wrapping around upper back -> shoulders -> front clavicle clasp
  for (let c = 0; c < CAPE_COLS; c++) {
    const u = (c / (CAPE_COLS - 1)) * 2 - 1; // -1 (right front clasp) -> 0 (nape/back) -> +1 (left front clasp)
    const au = Math.abs(u);
    const sign = u >= 0 ? 1 : -1;
    // Wrap angle from rear centerline (0) around shoulders (~PI/2) to front clavicle clasp (~0.88*PI)
    const ang = au * Math.PI * 0.88;
    const qx = sign * Math.sin(ang) * lerp(44.0, 22.0, smoothstep(0.55, 1.0, au));
    const qz = -Math.cos(ang) * lerp(24.0, 17.0, smoothstep(0.5, 1.0, au)) - 3.5;
    const qy = lerp(68.0, 62.0, smoothstep(0.5, 1.0, au));

    const hit = findNearestTri(qx, qy, qz);
    cape._anchorTriA[c] = hit.a;
    cape._anchorTriB[c] = hit.b;
    cape._anchorTriC[c] = hit.c;
    cape._anchorWA[c] = hit.wa;
    cape._anchorWB[c] = hit.wb;
    cape._anchorWC[c] = hit.wc;
    cape._anchorOffN[c] = lerp(4.2, 3.4, smoothstep(0.6, 1.0, au));
    cape._anchorLiftY[c] = lerp(5.2, 1.2, smoothstep(0.35, 1.0, au));
  }

  // Bind 6 dorsal spine clearance anchors (upper back -> waist -> sacrum/glutes)
  const spineYs = [46, 20, -10, -44, -76, -102];
  for (let s = 0; s < 6; s++) {
    const hit = findNearestTri(0, spineYs[s], -42);
    cape._spineTriA[s] = hit.a;
    cape._spineTriB[s] = hit.b;
    cape._spineTriC[s] = hit.c;
    cape._spineWA[s] = hit.wa;
    cape._spineWB[s] = hit.wb;
    cape._spineWC[s] = hit.wc;
  }

  cape._parentShell = body;
}

// Module-level scratch buffers for zero-allocation per-frame updates
const _ancX = new Float32Array(CAPE_COLS);
const _ancY = new Float32Array(CAPE_COLS);
const _ancZ = new Float32Array(CAPE_COLS);
const _ancNX = new Float32Array(CAPE_COLS);
const _ancNY = new Float32Array(CAPE_COLS);
const _ancNZ = new Float32Array(CAPE_COLS);
const _spY = new Float32Array(6);
const _spZ = new Float32Array(6);

/**
 * Updates the live deformed Astral Cape mesh every animation frame (zero allocations!).
 */
export function updateAstralCapePose(
  cape: AstralCapeShell,
  body: MeshShell,
  state: AstralCapeLayerState,
  t: number,
  action: ActionType
): void {
  if (!state.enabled) return;
  if (cape._parentShell !== body) {
    bindCapeToBody(cape, body);
  }

  const bVerts = body.verts;
  const bNorms = body.vNorms;
  const isChild = Boolean(body.isChildProportion);
  const scale = isChild ? CHILD_STATURE_SCALE : 1.0;

  // 1. Evaluate live barycentric shoulder/collar anchors
  for (let c = 0; c < CAPE_COLS; c++) {
    const a = cape._anchorTriA[c];
    const b = cape._anchorTriB[c];
    const d = cape._anchorTriC[c];
    const wa = cape._anchorWA[c];
    const wb = cape._anchorWB[c];
    const wc = cape._anchorWC[c];

    const px = bVerts[a].x * wa + bVerts[b].x * wb + bVerts[d].x * wc;
    const py = bVerts[a].y * wa + bVerts[b].y * wb + bVerts[d].y * wc;
    const pz = bVerts[a].z * wa + bVerts[b].z * wb + bVerts[d].z * wc;

    let nx = bNorms[a * 3] * wa + bNorms[b * 3] * wb + bNorms[d * 3] * wc;
    let ny = bNorms[a * 3 + 1] * wa + bNorms[b * 3 + 1] * wb + bNorms[d * 3 + 1] * wc;
    let nz = bNorms[a * 3 + 2] * wa + bNorms[b * 3 + 2] * wb + bNorms[d * 3 + 2] * wc;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    _ancX[c] = px;
    _ancY[c] = py;
    _ancZ[c] = pz;
    _ancNX[c] = nx;
    _ancNY[c] = ny;
    _ancNZ[c] = nz;
  }

  // 2. Evaluate live dorsal spine clearance profile so cape never clips back/glutes
  for (let s = 0; s < 6; s++) {
    const a = cape._spineTriA[s];
    const b = cape._spineTriB[s];
    const d = cape._spineTriC[s];
    const wa = cape._spineWA[s];
    const wb = cape._spineWB[s];
    const wc = cape._spineWC[s];
    _spY[s] = bVerts[a].y * wa + bVerts[b].y * wb + bVerts[d].y * wc;
    _spZ[s] = bVerts[a].z * wa + bVerts[b].z * wb + bVerts[d].z * wc;
  }

  // Action-driven dynamic drape & billow parameters (ZERO artificial wind in idle!)
  const flow = clamp(state.flow, 0, 1);
  const baseLength = lerp(155.0, 345.0, clamp(state.length, 0, 1)) * scale;
  const breath = Math.sin(t * 2.15) * 1.4 * scale;

  let billowBack = 0;
  let swaySide = 0;
  let waveAmp = 0;
  let waveFreq = 3.2;

  if (action === 'walk') {
    billowBack = (18.0 + Math.sin(t * 5.2 * 2) * 5.5) * flow * scale;
    swaySide = Math.sin(t * 5.2) * 10.5 * flow * scale;
    waveAmp = 6.5 * flow * scale;
    waveFreq = 5.2;
  } else if (action === 'jump' || action === 'jump2') {
    const jPhase = Math.sin(t * 3.8);
    billowBack = (30.0 + Math.max(0, jPhase) * 28.0) * flow * scale;
    waveAmp = 9.5 * flow * scale;
    waveFreq = 4.6;
  } else if (action === 'jumpingJack') {
    billowBack = (24.0 + Math.abs(Math.sin(t * 5.4)) * 22.0) * flow * scale;
    waveAmp = 8.0 * flow * scale;
    waveFreq = 5.4;
  } else if (action === 'staffSpin') {
    billowBack = 24.0 * flow * scale;
    swaySide = Math.sin(t * 4.0) * 22.0 * flow * scale;
    waveAmp = 8.5 * flow * scale;
    waveFreq = 4.2;
  } else if (action === 'sit') {
    billowBack = 14.0 * scale;
    waveAmp = 1.5 * scale;
  } else if (action === 'lie' || action === 'lie2') {
    billowBack = 8.0 * scale;
    waveAmp = 1.0 * scale;
  } else {
    // Idle: peaceful gravity drape + tiny breathing settle (no fake gale wind!)
    billowBack = 4.0 * scale;
    waveAmp = 1.2 * flow * scale;
    waveFreq = 2.15;
  }

  // Center back shoulder reference
  const midC = (CAPE_COLS - 1) >> 1;
  const centerBackY = _ancY[midC];
  const floorY = CHILD_FLOOR_Y + 8.0;

  // 3. Generate draped cape surface row by row
  for (let r = 0; r < CAPE_ROWS; r++) {
    const v = r / (CAPE_ROWS - 1); // 0 = collar, 1 = celestial hem
    const v2 = v * v;
    const drapeFlex = smoothstep(0.10, 0.92, v);

    for (let c = 0; c < CAPE_COLS; c++) {
      const idx = r * CAPE_COLS + c;
      const u = (c / (CAPE_COLS - 1)) * 2 - 1; // -1..+1
      const au = Math.abs(u);
      const sign = u >= 0 ? 1 : -1;

      const ax = _ancX[c];
      const ay = _ancY[c];
      const az = _ancZ[c];
      const nx = _ancNX[c];
      const ny = _ancNY[c];
      const nz = _ancNZ[c];

      // Astral scalloped & pointed mantle hem silhouette:
      // Longest graceful star-point at center back (u=0), curving elegantly shorter toward the open front lapels (au=1)
      const frontCut = Math.pow(au, 1.55);
      const astralScallop = Math.cos(u * Math.PI * 3.0) * 6.5 * scale * (1 - frontCut * 0.6);
      const colLength = baseLength * lerp(1.06, 0.44, frontCut) + astralScallop;

      const offN = cape._anchorOffN[c] * scale;
      const collarLift = cape._anchorLiftY[c] * scale * smoothstep(0.18, 0.0, v);

      // Start at live barycentric shoulder anchor + collar offset
      let x = ax + nx * offN;
      let y = ay + ny * offN + collarLift - v * colLength;
      let z = az + nz * offN;

      // Upper shoulder mantle hug (rows 0..2 stay snug over shoulders & clavicles; below, opens backward into flowing cloak)
      const lapelSweepBack = smoothstep(0.08, 0.72, v) * smoothstep(0.55, 1.0, au);
      // Sweep front lapel edges gracefully outward and backward behind the arms so arms move freely!
      z -= lapelSweepBack * 32.0 * scale;
      x += sign * lapelSweepBack * 14.0 * scale;

      // Flowing bell-flare width toward hem
      const flareX = sign * Math.sin(au * Math.PI * 0.72) * lerp(0, 36.0, Math.pow(v, 1.15)) * scale;
      x += flareX;

      // Natural pleated cloth folds (subtle vertical drapery flutes)
      const pleatWave = Math.cos(u * Math.PI * 5.0) * 4.2 * v * scale;
      const rearArch = (1 - au * au * 0.65) * (12.0 + 26.0 * v2) * scale;
      z -= rearArch + pleatWave;

      // Action-driven trailing billow & soft traveling wave down the cape
      const travelWave = Math.sin(t * waveFreq - v * 4.2 + u * 1.8) * waveAmp * drapeFlex;
      z -= billowBack * Math.pow(v, 1.35) * (1 - au * 0.35) + travelWave + breath * v * 0.4;
      x += swaySide * Math.pow(v, 1.4) + Math.cos(t * waveFreq - v * 3.4) * waveAmp * 0.35 * drapeFlex;

      // Spine / glute / calf collision clearance: push cape cleanly behind dorsal body profile!
      if (r >= 2) {
        let minClearZ = az - 4.0 * scale;
        for (let s = 0; s < 5; s++) {
          if (y <= _spY[s] && y >= _spY[s + 1]) {
            const st = clamp((_spY[s] - y) / Math.max(1, _spY[s] - _spY[s + 1]), 0, 1);
            minClearZ = lerp(_spZ[s], _spZ[s + 1], st);
            break;
          } else if (y < _spY[5]) {
            minClearZ = _spZ[5];
          }
        }
        const safeBackZ = minClearZ - (6.5 + 8.0 * (1 - au * 0.5)) * scale;
        if (au < 0.78 && z > safeBackZ) {
          z = lerp(z, safeBackZ, smoothstep(0.78, 0.45, au));
        }
      }

      // Clamp hem cleanly above floor
      if (y < floorY) {
        const excess = floorY - y;
        y = floorY;
        z -= excess * 0.55;
      }

      // Keep top-front clasp pinned gracefully near upper chest midline
      if (r === 0 && au > 0.92) {
        x = lerp(x, sign * 7.5 * scale, 0.55);
        y = lerp(y, centerBackY - 7.5 * scale, 0.35);
      }

      const vert = cape.verts[idx];
      vert.x = c === midC ? 0 : x;
      vert.y = y;
      vert.z = z;
    }
  }

  // 4. Recompute smooth vertex normals & face centers (zero allocations)
  const vNorms = cape.vNorms;
  const fNorms = cape.fNorms;
  const fCenters = cape.fCenters;
  vNorms.fill(0);

  const F = cape.faces.length;
  for (let fi = 0; fi < F; fi++) {
    const fv = cape.faces[fi].v;
    const va = cape.verts[fv[0]];
    const vb = cape.verts[fv[1]];
    const vc = cape.verts[fv[2]];
    const e1x = vb.x - va.x, e1y = vb.y - va.y, e1z = vb.z - va.z;
    const e2x = vc.x - va.x, e2y = vc.y - va.y, e2z = vc.z - va.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const f3 = fi * 3;
    fNorms[f3] = nx / nl;
    fNorms[f3 + 1] = ny / nl;
    fNorms[f3 + 2] = nz / nl;
    fCenters[f3] = (va.x + vb.x + vc.x) / 3;
    fCenters[f3 + 1] = (va.y + vb.y + vc.y) / 3;
    fCenters[f3 + 2] = (va.z + vb.z + vc.z) / 3;

    for (let k = 0; k < 3; k++) {
      const v3 = fv[k] * 3;
      vNorms[v3] += nx;
      vNorms[v3 + 1] += ny;
      vNorms[v3 + 2] += nz;
    }
  }

  for (let i = 0; i < cape.verts.length; i++) {
    const v3 = i * 3;
    const nl = Math.hypot(vNorms[v3], vNorms[v3 + 1], vNorms[v3 + 2]) || 1;
    vNorms[v3] /= nl;
    vNorms[v3 + 1] /= nl;
    vNorms[v3 + 2] /= nl;
  }
}
