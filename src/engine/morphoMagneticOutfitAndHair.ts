import * as THREE from 'three';
import {
  clamp,
  clamp01,
  hexLin,
  lerp,
  mixRgb,
  sampleMannequinLegSpan,
  sampleMannequinSideProfile90,
  sampleMannequinTorsoHalfW,
  smoothstep,
  vAdd,
  vCross,
  vDot,
  vNorm,
  vScale,
  vSub,
  type RgbLin,
  type Vec3,
} from './morphoMannequinBody';

/**
 * MORPHOSPRAY V2 — MAGNETIC BARYCENTRIC OUTFIT & SCULPTED 3D BLONDE HAIR + FLIP-FLOPS
 *
 * Implements the official Showroom Magnetic Cloth methodology (`clothLayer.ts` + `shortsLayer.ts`):
 *  1. Black Gym Sports Top (`gymTop`):
 *     - Exact triangle-by-triangle barycentric clipping directly from `bodySkin` (`group === 1`)
 *       with 1:1 inherited GPU `skinIndex`/`skinWeight` -> ZERO skin clipping in all 80-bone poses.
 *     - Smooth cleavage valley bridging + athletic scoop neckline + racerback + ribbed elastic
 *       underbust band + 3D rolled rim bevel lips along every cut boundary.
 *     - Over-shoulder magnetic straps snapped directly onto real `bodySkin` trapezius/shoulder
 *       triangles via vertical ray projection (`clothLayer.ts` style).
 *  2. Relaxed Heather-Gray Sweatpants (`sweatpants`):
 *     - Exact barycentric clipping from `bodySkin` (`group === 1 || group === 4`, waist to ankle)
 *       with inherited GPU `skinIndex`/`skinWeight` -> 1:1 locked during `Andar` with ZERO clipping.
 *     - Smooth intergluteal & groin valley bridging, relaxed jogger drape thickness safely clamped
 *       off the `X = 0` inner-thigh midline, gathered elastic waistband + 3D drawstring cords,
 *       tapered elastic ankle cuffs + 3D rolled rim bevel lips.
 *  3. Sculpted 3D Flip-Flops (`flipFlops`):
 *     - Contoured ergonomic foam soles matching the exact bare-foot silhouette (`ankleCx = 82 mm`),
 *       plus sculpted 3D Y-straps passing cleanly through the hallux/2nd-toe cleft and arching
 *       over the instep to anchor on the medial and lateral sole rims.
 *  4. Long Golden-Blonde 3D Hair (`blondeHair`):
 *     - 100% sculpted curved 3D tapered locks (diamond/beveled cross-section ribbons, ZERO spheres,
 *       ZERO trig cylinder stacks): fitted parted scalp dome, soft curtain bangs, cheek/clavicle
 *       face-framing locks, and multi-layered long back cascades rigged to `head` + `hairBack_mid`
 *       + `hairBack_tip`.
 */

export interface CompiledAccessoryLayer {
  geometry: THREE.BufferGeometry; // positions in mm, with skinIndex + skinWeight + aVertexAO + color + normal
  dogColors: Float32Array;
  zoneColors: Float32Array;
  roughness: number;
  metalness: number;
  materialKind: 'gymTop' | 'sweatpants' | 'flipFlops' | 'blondeHair';
}

export interface BlondeCharacterPalette {
  hairRoot: string;
  hairDeep: string;
  hairBase: string;
  hairLit: string;
  hairHalo: string;
  topBase: string;
  topLit: string;
  topBand: string;
  topSeam: string;
  pantsBase: string;
  pantsLit: string;
  pantsShade: string;
  pantsSeam: string;
  drawstring: string;
  soleTop: string;
  soleMid: string;
  soleBot: string;
  strapBase: string;
  strapLit: string;
}

export const BLONDE_CHAR_PALETTE: BlondeCharacterPalette = {
  hairRoot: '#a87b3b',
  hairDeep: '#8c612a',
  hairBase: '#e8ca78',
  hairLit: '#f6df9b',
  hairHalo: '#fff4cb',
  topBase: '#1f232c',
  topLit: '#323846',
  topBand: '#151820',
  topSeam: '#0f1117',
  pantsBase: '#9ea5b2',
  pantsLit: '#bac1ce',
  pantsShade: '#767e8d',
  pantsSeam: '#616876',
  drawstring: '#ece8df',
  soleTop: '#232730',
  soleMid: '#4f5664',
  soleBot: '#15181f',
  strapBase: '#1d2028',
  strapLit: '#353b4a',
};

// ============================================================================
// 1. SHOWROOM MAGNETIC BARYCENTRIC CLIPPER (adapted from shortsLayer.ts)
// ============================================================================
interface ClipVert {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  // Barycentric weights within source body triangle (i0, i1, i2)
  w0: number;
  w1: number;
  w2: number;
  edgeTag: number; // 0 = interior, 1 = topHem, 2 = botHem, 3 = armhole/side
}

function interpClipVert(a: ClipVert, b: ClipVert, t: number, tag: number): ClipVert {
  const nx = a.nx + (b.nx - a.nx) * t;
  const ny = a.ny + (b.ny - a.ny) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    nx: nx / nl,
    ny: ny / nl,
    nz: nz / nl,
    w0: a.w0 + (b.w0 - a.w0) * t,
    w1: a.w1 + (b.w1 - a.w1) * t,
    w2: a.w2 + (b.w2 - a.w2) * t,
    edgeTag: tag,
  };
}

/**
 * Clips a polygon keeping the region where `evalFn(v) >= 0`.
 * Newly created boundary edges inherit `newTag` for 3D rolled rim bevel extrusion.
 */
function clipPolyMagnetic(
  poly: ClipVert[],
  evalFn: (v: ClipVert) => number,
  newTag: number,
): ClipVert[] {
  if (poly.length < 3) return [];
  const out: ClipVert[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % n];
    const dCur = evalFn(cur);
    const dNxt = evalFn(nxt);
    const inCur = dCur >= 0;
    const inNxt = dNxt >= 0;
    if (inCur && inNxt) {
      out.push(nxt);
    } else if (inCur && !inNxt) {
      const denom = dCur - dNxt;
      const t = Math.abs(denom) > 1e-8 ? clamp01(dCur / denom) : 0.5;
      out.push(interpClipVert(cur, nxt, t, newTag));
    } else if (!inCur && inNxt) {
      const denom = dCur - dNxt;
      const t = Math.abs(denom) > 1e-8 ? clamp01(dCur / denom) : 0.5;
      const mid = interpClipVert(cur, nxt, t, cur.edgeTag);
      out.push(mid);
      out.push(nxt);
    }
  }
  return out.length >= 3 ? out : [];
}

/**
 * Blends 4-bone GPU skinning weights across 3 parent body vertices using exact barycentric coords.
 */
function blendTriSkinWeights(
  i0: number,
  i1: number,
  i2: number,
  w0: number,
  w1: number,
  w2: number,
  srcSkinIdx: Uint16Array,
  srcSkinW: Float32Array,
): { idx: [number, number, number, number]; w: [number, number, number, number] } {
  const accum = new Map<number, number>();
  const addVert = (vi: number, bw: number) => {
    if (bw <= 1e-5) return;
    const base = vi * 4;
    for (let k = 0; k < 4; k++) {
      const sw = srcSkinW[base + k] * bw;
      if (sw <= 1e-5) continue;
      const bi = srcSkinIdx[base + k];
      accum.set(bi, (accum.get(bi) ?? 0) + sw);
    }
  };
  addVert(i0, w0);
  addVert(i1, w1);
  addVert(i2, w2);

  const pairs = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]);
  while (pairs.length < 4) pairs.push([0, 0]);
  const sum = pairs[0][1] + pairs[1][1] + pairs[2][1] + pairs[3][1] || 1;
  return {
    idx: [pairs[0][0], pairs[1][0], pairs[2][0], pairs[3][0]],
    w: [pairs[0][1] / sum, pairs[1][1] / sum, pairs[2][1] / sum, pairs[3][1] / sum],
  };
}

interface MagneticClothSpec {
  allowedGroups: Set<number>;
  clipFns: Array<{ fn: (v: ClipVert) => number; tag: number }>;
  displaceVertex: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    rimTag: number,
  ) => Vec3;
  smoothPasses: number;
  smoothFactor: number;
  clampInnerLegX?: boolean;
  rimDepthByTag: Record<number, number>;
  shadeVertex: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    isRim: boolean,
    rimTag: number,
  ) => { rgb: RgbLin; ao: number };
  zoneColor: RgbLin;
}

/**
 * Shared Showroom Magnetic Barycentric Garment Builder:
 * Extracts exact surface-locked garment triangles from `bodySkin`, applies smooth organic
 * drape/valley-bridging + 3D rolled rim bevels, and inherits 1:1 GPU skinning weights.
 */
function buildMagneticGarmentShell(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  spec: MagneticClothSpec,
): {
  positions: number[];
  normals: number[];
  colors: number[];
  aoArr: number[];
  dogColors: number[];
  zoneColors: number[];
  skinIdx: number[];
  skinW: number[];
  indices: number[];
} {
  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grpAttr = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex();

  const triCount = idxAttr ? idxAttr.count / 3 : pos.count / 3;
  const getIdx = (k: number) => (idxAttr ? idxAttr.getX(k) : k);

  interface MVert {
    rx: number;
    ry: number;
    rz: number;
    nx: number;
    ny: number;
    nz: number;
    x: number;
    y: number;
    z: number;
    skinIdx: [number, number, number, number];
    skinW: [number, number, number, number];
    rimTag: number; // highest priority boundary tag touching this vertex
    isRimBack: boolean;
  }

  const verts: MVert[] = [];
  const faces: Array<[number, number, number]> = [];
  const rimEdges: Array<{ a: number; b: number; tag: number }> = [];
  const dedup = new Map<string, number>();

  const registerVert = (
    cv: ClipVert,
    i0: number,
    i1: number,
    i2: number,
    boundaryTag: number,
  ): number => {
    const key = `${Math.round(cv.x * 20)}_${Math.round(cv.y * 20)}_${Math.round(cv.z * 20)}`;
    const ex = dedup.get(key);
    if (ex !== undefined) {
      if (boundaryTag > 0 && verts[ex].rimTag === 0) {
        verts[ex].rimTag = boundaryTag;
      }
      return ex;
    }
    const sw = blendTriSkinWeights(i0, i1, i2, cv.w0, cv.w1, cv.w2, bodySkinIdx, bodySkinW);
    const id = verts.length;
    verts.push({
      rx: cv.x,
      ry: cv.y,
      rz: cv.z,
      nx: cv.nx,
      ny: cv.ny,
      nz: cv.nz,
      x: cv.x,
      y: cv.y,
      z: cv.z,
      skinIdx: sw.idx,
      skinW: sw.w,
      rimTag: boundaryTag,
      isRimBack: false,
    });
    dedup.set(key, id);
    return id;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = getIdx(t * 3);
    const i1 = getIdx(t * 3 + 1);
    const i2 = getIdx(t * 3 + 2);
    const g0 = Math.round(grpAttr.getX(i0));
    const g1 = Math.round(grpAttr.getX(i1));
    const g2 = Math.round(grpAttr.getX(i2));
    if (!spec.allowedGroups.has(g0) && !spec.allowedGroups.has(g1) && !spec.allowedGroups.has(g2)) {
      continue;
    }

    let poly: ClipVert[] = [
      {
        x: pos.getX(i0),
        y: pos.getY(i0),
        z: pos.getZ(i0),
        nx: norm.getX(i0),
        ny: norm.getY(i0),
        nz: norm.getZ(i0),
        w0: 1,
        w1: 0,
        w2: 0,
        edgeTag: 0,
      },
      {
        x: pos.getX(i1),
        y: pos.getY(i1),
        z: pos.getZ(i1),
        nx: norm.getX(i1),
        ny: norm.getY(i1),
        nz: norm.getZ(i1),
        w0: 0,
        w1: 1,
        w2: 0,
        edgeTag: 0,
      },
      {
        x: pos.getX(i2),
        y: pos.getY(i2),
        z: pos.getZ(i2),
        nx: norm.getX(i2),
        ny: norm.getY(i2),
        nz: norm.getZ(i2),
        w0: 0,
        w1: 0,
        w2: 1,
        edgeTag: 0,
      },
    ];

    for (let c = 0; c < spec.clipFns.length; c++) {
      poly = clipPolyMagnetic(poly, spec.clipFns[c].fn, spec.clipFns[c].tag);
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;

    // Register vertices and preserve boundary edge tags for 3D rolled rim bevels
    const n = poly.length;
    const pIds: number[] = new Array(n);
    for (let k = 0; k < n; k++) {
      const prevTag = poly[(k + n - 1) % n].edgeTag;
      const curTag = poly[k].edgeTag;
      pIds[k] = registerVert(poly[k], i0, i1, i2, curTag || prevTag);
    }

    for (let k = 0; k < n; k++) {
      const tag = poly[k].edgeTag;
      if (tag > 0) {
        const va = pIds[k];
        const vb = pIds[(k + 1) % n];
        if (va !== vb) rimEdges.push({ a: va, b: vb, tag });
      }
    }

    for (let k = 1; k < n - 1; k++) {
      const a = pIds[0];
      const b = pIds[k];
      const c = pIds[k + 1];
      if (a !== b && b !== c && c !== a) {
        faces.push([a, b, c]);
      }
    }
  }

  // 1. Apply magnetic surface displacement + valley bridging
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    const d = spec.displaceVertex(v.rx, v.ry, v.rz, v.nx, v.ny, v.nz, v.rimTag);
    v.x = d[0];
    v.y = d[1];
    v.z = d[2];
  }

  // 2. Smooth organic drape relaxation (keeps rims crisp & prevents inner-thigh crossing!)
  if (spec.smoothPasses > 0 && verts.length > 0) {
    const adj: number[][] = Array.from({ length: verts.length }, () => []);
    for (let f = 0; f < faces.length; f++) {
      const [a, b, c] = faces[f];
      adj[a].push(b, c);
      adj[b].push(a, c);
      adj[c].push(a, b);
    }
    const nxArr = new Float64Array(verts.length);
    const nyArr = new Float64Array(verts.length);
    const nzArr = new Float64Array(verts.length);

    for (let pass = 0; pass < spec.smoothPasses; pass++) {
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        const nb = adj[i];
        if (nb.length === 0 || v.rimTag > 0) {
          nxArr[i] = v.x;
          nyArr[i] = v.y;
          nzArr[i] = v.z;
          continue;
        }
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let j = 0; j < nb.length; j++) {
          const u = verts[nb[j]];
          sx += u.x;
          sy += u.y;
          sz += u.z;
        }
        const inv = 1 / nb.length;
        const fBlend = spec.smoothFactor;
        let candX = lerp(v.x, sx * inv, fBlend);
        const candY = lerp(v.y, sy * inv, fBlend * 0.55);
        let candZ = lerp(v.z, sz * inv, fBlend);

        // Enforce strict non-penetration over underlying body skin (magnetic cushion!)
        const dotOut =
          (candX - v.rx) * v.nx + (candY - v.ry) * v.ny + (candZ - v.rz) * v.nz;
        const minClr = 2.4;
        if (dotOut < minClr) {
          const push = minClr - dotOut;
          candX += v.nx * push;
          candZ += v.nz * push;
        }
        if (spec.clampInnerLegX && v.ry < 845 && Math.abs(v.rx) > 2.0) {
          const sgn = v.rx < 0 ? -1 : 1;
          if (candX * sgn < 3.5) candX = sgn * 3.5;
        }
        nxArr[i] = Math.abs(v.rx) < 0.15 ? 0 : candX;
        nyArr[i] = candY;
        nzArr[i] = candZ;
      }
      for (let i = 0; i < verts.length; i++) {
        verts[i].x = nxArr[i];
        verts[i].y = nyArr[i];
        verts[i].z = nzArr[i];
      }
    }
  }

  // 3. Add 3D rolled rim bevel lips along every cut edge (shortsLayer.ts style!)
  const rimInnerMap = new Map<string, number>();
  const getRimInner = (vIdx: number, tag: number): number => {
    const key = `${vIdx}_${tag}`;
    const ex = rimInnerMap.get(key);
    if (ex !== undefined) return ex;
    const v = verts[vIdx];
    const depth = spec.rimDepthByTag[tag] ?? 3.0;
    const id = verts.length;
    // Tuck cleanly back toward the real body surface (`rx, ry, rz`) + slight inward inset
    const tuckedX = lerp(v.x, v.rx, 0.72) - v.nx * Math.min(depth * 0.35, 1.2);
    const tuckedY = lerp(v.y, v.ry, 0.72) - v.ny * Math.min(depth * 0.35, 1.2);
    const tuckedZ = lerp(v.z, v.rz, 0.72) - v.nz * Math.min(depth * 0.35, 1.2);
    verts.push({
      rx: v.rx,
      ry: v.ry,
      rz: v.rz,
      nx: -v.nx * 0.35,
      ny: tag === 1 ? 0.85 : tag === 2 ? -0.85 : v.ny,
      nz: -v.nz * 0.35,
      x: tuckedX,
      y: tuckedY,
      z: tuckedZ,
      skinIdx: v.skinIdx,
      skinW: v.skinW,
      rimTag: tag,
      isRimBack: true,
    });
    rimInnerMap.set(key, id);
    return id;
  };

  for (let e = 0; e < rimEdges.length; e++) {
    const { a, b, tag } = rimEdges[e];
    const aIn = getRimInner(a, tag);
    const bIn = getRimInner(b, tag);
    // Winding faces outward along rim edge
    faces.push([a, bIn, b]);
    faces.push([a, aIn, bIn]);
  }

  // 4. Recompute smooth area-weighted vertex normals
  const snx = new Float64Array(verts.length);
  const sny = new Float64Array(verts.length);
  const snz = new Float64Array(verts.length);
  for (let f = 0; f < faces.length; f++) {
    const [ia, ib, ic] = faces[f];
    const va = verts[ia];
    const vb = verts[ib];
    const vc = verts[ic];
    const abx = vb.x - va.x;
    const aby = vb.y - va.y;
    const abz = vb.z - va.z;
    const acx = vc.x - va.x;
    const acy = vc.y - va.y;
    const acz = vc.z - va.z;
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    snx[ia] += cx; sny[ia] += cy; snz[ia] += cz;
    snx[ib] += cx; sny[ib] += cy; snz[ib] += cz;
    snx[ic] += cx; sny[ic] += cy; snz[ic] += cz;
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const aoArr: number[] = [];
  const dogColors: number[] = [];
  const zoneColors: number[] = [];
  const skinIdx: number[] = [];
  const skinW: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    const nl = Math.hypot(snx[i], sny[i], snz[i]) || 1;
    const fnx = snx[i] / nl;
    const fny = sny[i] / nl;
    const fnz = snz[i] / nl;

    positions.push(v.x, v.y, v.z);
    normals.push(fnx, fny, fnz);

    const shaded = spec.shadeVertex(v.x, v.y, v.z, fnx, fny, fnz, v.isRimBack, v.rimTag);
    colors.push(shaded.rgb[0], shaded.rgb[1], shaded.rgb[2]);
    aoArr.push(shaded.ao);

    const rimEdge = clamp01(1 - Math.abs(fnz));
    const dogShade = clamp(0.92 * (1 - rimEdge * 0.28) * shaded.ao, 0.12, 0.96);
    dogColors.push(dogShade, dogShade * 0.98, dogShade * 0.96);
    zoneColors.push(
      spec.zoneColor[0] * shaded.ao,
      spec.zoneColor[1] * shaded.ao,
      spec.zoneColor[2] * shaded.ao,
    );

    skinIdx.push(v.skinIdx[0], v.skinIdx[1], v.skinIdx[2], v.skinIdx[3]);
    skinW.push(v.skinW[0], v.skinW[1], v.skinW[2], v.skinW[3]);
  }

  for (let f = 0; f < faces.length; f++) {
    indices.push(faces[f][0], faces[f][1], faces[f][2]);
  }

  return {
    positions,
    normals,
    colors,
    aoArr,
    dogColors,
    zoneColors,
    skinIdx,
    skinW,
    indices,
  };
}

// ============================================================================
// 2. SIMPLE 3D RIBBON/MESH ACCUMULATOR FOR STRAPS, DRAWSTRING, FLIP-FLOPS & HAIR
// ============================================================================
interface RawMeshBuffers {
  positions: number[];
  normals: number[];
  colors: number[];
  aoArr: number[];
  dogColors: number[];
  zoneColors: number[];
  skinIdx: number[];
  skinW: number[];
  indices: number[];
}

function appendBuffers(dst: RawMeshBuffers, src: RawMeshBuffers): void {
  const baseV = dst.positions.length / 3;
  for (let i = 0; i < src.positions.length; i++) dst.positions.push(src.positions[i]);
  for (let i = 0; i < src.normals.length; i++) dst.normals.push(src.normals[i]);
  for (let i = 0; i < src.colors.length; i++) dst.colors.push(src.colors[i]);
  for (let i = 0; i < src.aoArr.length; i++) dst.aoArr.push(src.aoArr[i]);
  for (let i = 0; i < src.dogColors.length; i++) dst.dogColors.push(src.dogColors[i]);
  for (let i = 0; i < src.zoneColors.length; i++) dst.zoneColors.push(src.zoneColors[i]);
  for (let i = 0; i < src.skinIdx.length; i++) dst.skinIdx.push(src.skinIdx[i]);
  for (let i = 0; i < src.skinW.length; i++) dst.skinW.push(src.skinW[i]);
  for (let i = 0; i < src.indices.length; i++) dst.indices.push(src.indices[i] + baseV);
}

function finalizeAccessoryBuffer(
  buf: RawMeshBuffers,
  materialKind: CompiledAccessoryLayer['materialKind'],
  roughness: number,
  metalness = 0.0,
): CompiledAccessoryLayer {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(buf.aoArr, 1));
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(buf.skinIdx, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(buf.skinW, 4));
  geom.setIndex(buf.indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();

  return {
    geometry: geom,
    dogColors: new Float32Array(buf.dogColors),
    zoneColors: new Float32Array(buf.zoneColors),
    roughness,
    metalness,
    materialKind,
  };
}

interface RibbonStation {
  center: Vec3;
  sideAxis: Vec3;
  outAxis: Vec3;
  halfW: number;
  thickOut: number;
  thickIn: number;
  rgbTop: RgbLin;
  rgbEdge: RgbLin;
  ao: number;
  skinIdx: [number, number, number, number];
  skinW: [number, number, number, number];
}

/**
 * Emits a closed 3D sculpted beveled-diamond ribbon (`4-sided` or `6-sided` organic lock/strap)
 * with tapered start/end caps. Uses ZERO trig loops and ZERO cylinder/sphere primitives!
 */
function emitSculptedBeveledStrip(
  dst: RawMeshBuffers,
  stations: RibbonStation[],
  zoneColor: RgbLin,
  capStart = true,
  capEnd = true,
): void {
  if (stations.length < 2) return;
  const baseV = dst.positions.length / 3;

  // 6 profile offsets around each station: [leftEdge, topLeft, topCenter, topRight, rightEdge, bottomCenter]
  const profileOffsets: ReadonlyArray<readonly [number, number, boolean]> = [
    [-1.0, 0.0, true],
    [-0.52, 0.78, false],
    [0.0, 1.0, false],
    [0.52, 0.78, false],
    [1.0, 0.0, true],
    [0.0, -1.0, true],
  ];
  const K = profileOffsets.length;

  const pts: Vec3[] = [];
  const norms: Vec3[] = [];
  const cols: RgbLin[] = [];
  const aos: number[] = [];
  const sIdx: Array<[number, number, number, number]> = [];
  const sW: Array<[number, number, number, number]> = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    for (let k = 0; k < K; k++) {
      const [ku, kv, isEdge] = profileOffsets[k];
      const dOut = kv >= 0 ? kv * st.thickOut : kv * st.thickIn;
      const p: Vec3 = [
        st.center[0] + st.sideAxis[0] * (ku * st.halfW) + st.outAxis[0] * dOut,
        st.center[1] + st.sideAxis[1] * (ku * st.halfW) + st.outAxis[1] * dOut,
        st.center[2] + st.sideAxis[2] * (ku * st.halfW) + st.outAxis[2] * dOut,
      ];
      const nRaw: Vec3 = [
        st.sideAxis[0] * ku * 0.75 + st.outAxis[0] * (kv >= 0 ? kv + 0.25 : kv - 0.25),
        st.sideAxis[1] * ku * 0.75 + st.outAxis[1] * (kv >= 0 ? kv + 0.25 : kv - 0.25),
        st.sideAxis[2] * ku * 0.75 + st.outAxis[2] * (kv >= 0 ? kv + 0.25 : kv - 0.25),
      ];
      pts.push(p);
      norms.push(vNorm(nRaw));
      cols.push(isEdge ? st.rgbEdge : st.rgbTop);
      aos.push(k === 5 ? st.ao * 0.86 : st.ao);
      sIdx.push(st.skinIdx);
      sW.push(st.skinW);
    }
  }

  const localTris: Array<[number, number, number]> = [];
  for (let s = 0; s < stations.length - 1; s++) {
    const o0 = s * K;
    const o1 = (s + 1) * K;
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      const a = o0 + k;
      const b = o0 + kn;
      const c = o1 + kn;
      const d = o1 + k;
      // Ensure consistent outward winding relative to station outAxis
      const cross = vCross(vSub(pts[b], pts[a]), vSub(pts[c], pts[a]));
      const expectedN = vAdd(norms[a], norms[b]);
      if (vDot(cross, expectedN) >= 0) {
        localTris.push([a, b, c], [a, c, d]);
      } else {
        localTris.push([a, c, b], [a, d, c]);
      }
    }
  }

  if (capStart) {
    const st0 = stations[0];
    const cIdx = pts.length;
    pts.push([st0.center[0], st0.center[1], st0.center[2]]);
    const dir = vNorm(vSub(stations[0].center, stations[1].center));
    norms.push(dir);
    cols.push(st0.rgbEdge);
    aos.push(st0.ao * 0.9);
    sIdx.push(st0.skinIdx);
    sW.push(st0.skinW);
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      const cross = vCross(vSub(pts[k], pts[cIdx]), vSub(pts[kn], pts[cIdx]));
      if (vDot(cross, dir) >= 0) localTris.push([cIdx, k, kn]);
      else localTris.push([cIdx, kn, k]);
    }
  }

  if (capEnd) {
    const lastS = stations.length - 1;
    const stE = stations[lastS];
    const oE = lastS * K;
    const cIdx = pts.length;
    pts.push([stE.center[0], stE.center[1], stE.center[2]]);
    const dir = vNorm(vSub(stations[lastS].center, stations[lastS - 1].center));
    norms.push(dir);
    cols.push(stE.rgbTop);
    aos.push(stE.ao);
    sIdx.push(stE.skinIdx);
    sW.push(stE.skinW);
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      const cross = vCross(vSub(pts[oE + k], pts[cIdx]), vSub(pts[oE + kn], pts[cIdx]));
      if (vDot(cross, dir) >= 0) localTris.push([cIdx, oE + k, oE + kn]);
      else localTris.push([cIdx, oE + kn, oE + k]);
    }
  }

  // Smooth normals from actual emitted triangles
  const sn = pts.map(() => [0, 0, 0] as Vec3);
  for (let t = 0; t < localTris.length; t++) {
    const [ia, ib, ic] = localTris[t];
    const cr = vCross(vSub(pts[ib], pts[ia]), vSub(pts[ic], pts[ia]));
    sn[ia][0] += cr[0]; sn[ia][1] += cr[1]; sn[ia][2] += cr[2];
    sn[ib][0] += cr[0]; sn[ib][1] += cr[1]; sn[ib][2] += cr[2];
    sn[ic][0] += cr[0]; sn[ic][1] += cr[1]; sn[ic][2] += cr[2];
  }

  for (let i = 0; i < pts.length; i++) {
    const n = vNorm(sn[i]);
    const p = pts[i];
    const c = cols[i];
    const ao = aos[i];
    dst.positions.push(p[0], p[1], p[2]);
    dst.normals.push(n[0], n[1], n[2]);
    dst.colors.push(c[0], c[1], c[2]);
    dst.aoArr.push(ao);
    const rim = clamp01(1 - Math.abs(n[2]));
    const dog = clamp(0.92 * (1 - rim * 0.25) * ao, 0.14, 0.96);
    dst.dogColors.push(dog, dog * 0.98, dog * 0.96);
    dst.zoneColors.push(zoneColor[0] * ao, zoneColor[1] * ao, zoneColor[2] * ao);
    dst.skinIdx.push(sIdx[i][0], sIdx[i][1], sIdx[i][2], sIdx[i][3]);
    dst.skinW.push(sW[i][0], sW[i][1], sW[i][2], sW[i][3]);
  }
  for (let t = 0; t < localTris.length; t++) {
    dst.indices.push(baseV + localTris[t][0], baseV + localTris[t][1], baseV + localTris[t][2]);
  }
}

/**
 * Downward raycast onto real `bodySkin` shoulder triangles (`clothLayer.ts` pattern)
 * so over-shoulder sports top straps conform 1:1 to the real trapezius/clavicle ridge!
 */
function sampleShoulderSurfaceY(
  bodyGeomMm: THREE.BufferGeometry,
  qx: number,
  qz: number,
): { y: number; n: Vec3 } | null {
  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const grpAttr = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex();
  const triCount = idxAttr ? idxAttr.count / 3 : pos.count / 3;
  const getIdx = (k: number) => (idxAttr ? idxAttr.getX(k) : k);

  let bestY = -1e9;
  let bestN: Vec3 = [0, 1, 0];

  for (let t = 0; t < triCount; t++) {
    const i0 = getIdx(t * 3);
    const i1 = getIdx(t * 3 + 1);
    const i2 = getIdx(t * 3 + 2);
    if (Math.round(grpAttr.getX(i0)) !== 1) continue;

    const y0 = pos.getY(i0);
    const y1 = pos.getY(i1);
    const y2 = pos.getY(i2);
    if (Math.max(y0, y1, y2) < 1265 || Math.min(y0, y1, y2) > 1430) continue;

    const x0 = pos.getX(i0);
    const z0 = pos.getZ(i0);
    const x1 = pos.getX(i1);
    const z1 = pos.getZ(i1);
    const x2 = pos.getX(i2);
    const z2 = pos.getZ(i2);

    const minX = Math.min(x0, x1, x2) - 0.5;
    const maxX = Math.max(x0, x1, x2) + 0.5;
    const minZ = Math.min(z0, z1, z2) - 0.5;
    const maxZ = Math.max(z0, z1, z2) + 0.5;
    if (qx < minX || qx > maxX || qz < minZ || qz > maxZ) continue;

    // 2D barycentric in XZ plane
    const denom = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (Math.abs(denom) < 1e-6) continue;
    const a = ((z1 - z2) * (qx - x2) + (x2 - x1) * (qz - z2)) / denom;
    const b = ((z2 - z0) * (qx - x2) + (x0 - x2) * (qz - z2)) / denom;
    const c = 1 - a - b;
    if (a < -0.02 || b < -0.02 || c < -0.02) continue;

    const yHit = a * y0 + b * y1 + c * y2;
    const cr = vCross([x1 - x0, y1 - y0, z1 - z0], [x2 - x0, y2 - y0, z2 - z0]);
    const n = vNorm(cr);
    if (n[1] > 0.15 && yHit > bestY) {
      bestY = yHit;
      bestN = n;
    }
  }

  return bestY > -1e8 ? { y: bestY, n: bestN } : null;
}

// ============================================================================
// 3. BLACK GYM SPORTS TOP (`top de academia preto` — Showroom Magnetic Style)
// ============================================================================
export function buildMagneticGymTop(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cBase = hexLin(BLONDE_CHAR_PALETTE.topBase);
  const cLit = hexLin(BLONDE_CHAR_PALETTE.topLit);
  const cBand = hexLin(BLONDE_CHAR_PALETTE.topBand);
  const cSeam = hexLin(BLONDE_CHAR_PALETTE.topSeam);
  const zoneCol = hexLin('#334155');

  // Athletic cropped scoop-neck + racerback sports top boundary equations (mm)
  const evalTopBound = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const frontBias = smoothstep(-28, 34, v.z);
    // Front scoop neckline dips gracefully to 1296 at center chest, rises to 1352 at strap root
    const frontTop = 1296 + 56 * smoothstep(22, 86, ax) - 44 * smoothstep(104, 134, ax);
    // Sporty racerback / athletic back neckline dips to 1272 at spine, rises to 1354 at strap root
    const backTop = 1272 + 82 * smoothstep(18, 78, ax) - 52 * smoothstep(98, 132, ax);
    const maxY = lerp(backTop, frontTop, frontBias);
    return maxY - v.y;
  };

  const evalBotBound = (v: ClipVert): number => {
    const frontBias = smoothstep(-30, 40, v.z);
    const minY = lerp(1152, 1146, frontBias);
    return v.y - minY;
  };

  // Crisp lateral armhole keeps sports top 100% clear of upper arm / deltoid!
  const evalArmholeBound = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const torsoHW = sampleMannequinTorsoHalfW(clamp(v.y, 1130, 1410));
    const maxAx =
      v.y < 1218
        ? torsoHW + 10
        : lerp(torsoHW + 1, 84, smoothstep(1218, 1332, v.y));
    return maxAx - ax;
  };

  const bodyBuf = buildMagneticGarmentShell(bodyGeomMm, bodySkinIdx, bodySkinW, {
    allowedGroups: new Set([1]),
    clipFns: [
      { fn: evalTopBound, tag: 1 },
      { fn: evalBotBound, tag: 2 },
      { fn: evalArmholeBound, tag: 3 },
    ],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      const ax = Math.abs(rx);
      // Smooth compression bridge across sternum cleavage (`clothLayer.ts` style!)
      const frontMask = smoothstep(35, 118, rz);
      const bustYMask =
        smoothstep(1188, 1226, ry) * (1 - smoothstep(1272, 1316, ry));
      const cleavageCenter = Math.exp(-Math.pow(ax / 34, 2));
      const cleavageBridgeZ = frontMask * bustYMask * cleavageCenter * 15.5;

      // Slight snug elastic sports band at bottom (`Y = 1146..1170`) vs generous compression clearance over bust
      const bandT = 1 - smoothstep(1150, 1176, ry);
      const baseClear = lerp(4.2, 3.2, bandT) + (rimTag > 0 ? 0.6 : 0);

      return [
        rx + nx * baseClear,
        ry + ny * baseClear * 0.65,
        rz + nz * baseClear + cleavageBridgeZ,
      ];
    },
    smoothPasses: 2,
    smoothFactor: 0.36,
    rimDepthByTag: { 1: 3.4, 2: 3.8, 3: 3.2 },
    shadeVertex: (x, y, _z, _nx, ny, nz, isRim, rimTag) => {
      const ax = Math.abs(x);
      // Athletic underbust elastic sports band (`Y < 1174`)
      const inBand = 1 - smoothstep(1170, 1176, y);
      const bandSeam = Math.exp(-Math.pow((y - 1173) / 1.8, 2));
      // Subtle vertical sports jersey micro-rib sheen
      const rib = 0.5 + 0.5 * Math.cos(ax * 0.95);
      let rgb = mixRgb(cBase, cLit, smoothstep(0.08, 0.85, ny * 0.55 + nz * 0.45) * 0.48 + rib * 0.08);
      rgb = mixRgb(rgb, cBand, inBand * 0.68);
      rgb = mixRgb(rgb, cSeam, bandSeam * 0.72);
      if (isRim || rimTag > 0) rgb = mixRgb(rgb, cSeam, 0.32);

      const underBustAO =
        Math.exp(-Math.pow((y - 1182) / 14, 2)) * smoothstep(-10, 95, _z) * 0.14;
      const ao = clamp(0.95 - underBustAO - (isRim ? 0.10 : 0), 0.74, 1.0);
      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  // Keep sleeveless sports top bodice free of upperArm bone pull so T-pose / arm raises never stretch armpit spikes!
  const armL = boneMap['upperArm_L'] ?? -1;
  const armR = boneMap['upperArm_R'] ?? -1;
  const chestBoneIdx = boneMap['chest'] ?? 5;
  for (let i = 0; i < bodyBuf.skinIdx.length; i++) {
    if (bodyBuf.skinIdx[i] === armL || bodyBuf.skinIdx[i] === armR) {
      bodyBuf.skinIdx[i] = chestBoneIdx;
    }
  }

  // Over-shoulder magnetic straps snapped 1:1 onto real shoulder/trapezius triangles (`clothLayer.ts` style!)
  const chestIdx = chestBoneIdx;
  const neckIdx = boneMap['neck'] ?? 6;
  const strapBuf: RawMeshBuffers = {
    positions: [],
    normals: [],
    colors: [],
    aoArr: [],
    dogColors: [],
    zoneColors: [],
    skinIdx: [],
    skinW: [],
    indices: [],
  };

  for (const sgn of [-1, 1] as const) {
    const stations: RibbonStation[] = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = front neckline anchor -> 0.5 = shoulder crest -> 1 = racerback anchor
      const ax =
        t < 0.5
          ? lerp(74, 80, smoothstep(0, 0.5, t))
          : lerp(80, 64, smoothstep(0.5, 1.0, t));
      const qx = sgn * ax;
      const qz = lerp(92, -98, t);

      const hit = sampleShoulderSurfaceY(bodyGeomMm, qx, qz);
      const archCurve = 1 - Math.pow((t - 0.48) * 2.0, 2);
      const fallbackY = 1316 + Math.max(0, archCurve) * 62;
      const surfY = hit ? hit.y : fallbackY;
      const outAxis: Vec3 = hit
        ? hit.n
        : vNorm([sgn * 0.10, Math.max(0.28, archCurve), lerp(0.84, -0.84, t)]);

      const tang: Vec3 = vNorm([sgn * (t < 0.5 ? 0.06 : -0.18), (0.48 - t) * 1.15, -1.0]);
      const sideAxis = vNorm(vCross(outAxis, tang));
      // Slightly deeper tuck right at front/back ends so straps merge flush into the magnetic bodice!
      const endBlend = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.86, t);
      const lift = lerp(3.4, 5.2, endBlend);
      const center: Vec3 = [
        qx + outAxis[0] * lift,
        surfY + outAxis[1] * lift,
        qz + outAxis[2] * lift,
      ];

      const widthScale = 0.96 + 0.14 * Math.sin(t * Math.PI);
      const neckW = smoothstep(0.32, 0.65, 1 - Math.abs(t - 0.5) * 2) * 0.16;

      stations.push({
        center,
        sideAxis,
        outAxis,
        halfW: 13.8 * widthScale,
        thickOut: 2.3,
        thickIn: 2.2,
        rgbTop: mixRgb(cBase, cLit, 0.30),
        rgbEdge: cSeam,
        ao: 0.95,
        skinIdx: [chestIdx, neckIdx, 0, 0],
        skinW: [1 - neckW, neckW, 0, 0],
      });
    }
    emitSculptedBeveledStrip(strapBuf, stations, zoneCol, true, true);
  }

  appendBuffers(bodyBuf, strapBuf);
  return finalizeAccessoryBuffer(bodyBuf, 'gymTop', 0.84, 0.02);
}

// ============================================================================
// 4. RELAXED HEATHER-GRAY SWEATPANTS (`calça de moletom` — Showroom Magnetic Style)
// ============================================================================
export function buildMagneticSweatpants(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cBase = hexLin(BLONDE_CHAR_PALETTE.pantsBase);
  const cLit = hexLin(BLONDE_CHAR_PALETTE.pantsLit);
  const cShade = hexLin(BLONDE_CHAR_PALETTE.pantsShade);
  const cSeam = hexLin(BLONDE_CHAR_PALETTE.pantsSeam);
  const cCord = hexLin(BLONDE_CHAR_PALETTE.drawstring);
  const zoneCol = hexLin('#64748b');

  // High-waist jogger waistband (`Y ≈ 1044..1056`) down to tapered ankle cuffs (`Y ≈ 110`)
  const evalWaistTop = (v: ClipVert): number => {
    const frontBias = smoothstep(-30, 45, v.z);
    const maxY = lerp(1056, 1046, frontBias);
    return maxY - v.y;
  };

  const evalAnkleBot = (v: ClipVert): number => {
    return v.y - 110.0;
  };

  const pantsBuf = buildMagneticGarmentShell(bodyGeomMm, bodySkinIdx, bodySkinW, {
    allowedGroups: new Set([1, 4]),
    clipFns: [
      { fn: evalWaistTop, tag: 1 },
      { fn: evalAnkleBot, tag: 2 },
    ],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      const ax = Math.abs(rx);
      const sgn = rx < 0 ? -1 : 1;

      // 1. Elastic waistband snugness (`Y = 1014..1056`) vs relaxed hip/leg fleece drape
      const waistSnug = smoothstep(1004, 1042, ry);
      // 2. Tapered elastic ankle cuff (`Y = 110..146`) with soft jogger blousing just above (`Y = 146..260`)!
      const cuffSnug = 1 - smoothstep(114, 148, ry);
      const joggerBlouse =
        Math.exp(-Math.pow((ry - 186) / 52, 2)) * (1 - cuffSnug * 0.72);

      // 3. Relaxed thigh/knee/calf sweatpant clearance (clearly jogger fleece, not snug leggings!)
      const thighEase = smoothstep(1010, 845, ry) * (1 - cuffSnug);
      const lowerLegEase = smoothstep(660, 260, ry) * (1 - cuffSnug);
      const baseEase =
        lerp(6.0, 15.2, thighEase) * (1 - waistSnug * 0.52) +
        lowerLegEase * 5.2 +
        joggerBlouse * 9.5 -
        cuffSnug * 2.2;

      // 4. Organic soft fleece drape folds along lower legs & knee (subtle, natural, anti-clipping)
      const foldWave =
        (Math.sin(ry * 0.045 + ax * 0.062) * 2.1 + Math.cos(ry * 0.088 - rz * 0.05) * 1.4) *
        thighEase *
        (1 - cuffSnug) *
        (rimTag > 0 ? 0.12 : 1.0);

      // 5. Showroom `shortsLayer.ts` intergluteal cleft & front groin valley bridging!
      const gluteCleftMask =
        smoothstep(836, 895, ry) *
        (1 - smoothstep(940, 1005, ry)) *
        smoothstep(-28, -95, rz) *
        Math.exp(-Math.pow(ax / 52, 2));
      const frontGroinMask =
        smoothstep(835, 882, ry) *
        (1 - smoothstep(935, 995, ry)) *
        smoothstep(20, 88, rz) *
        Math.exp(-Math.pow(ax / 44, 2));

      // 6. CRITICAL inner-thigh safety guard: keep pant legs safely separated across `X = 0`!
      let xDispScale = 1.0;
      if (ry < 855) {
        const span = sampleMannequinLegSpan(clamp(ry, 80, 845));
        const legMid = (span.xIn + span.xOut) * 0.5;
        // Inner half of leg (`ax < legMid`): cap inward X expansion so inner legs stay cleanly separated!
        if (ax < legMid && nx * sgn < 0) {
          const maxInward = Math.max(2.6, (ax - 5.0) * 0.58);
          const wantedInward = Math.abs(nx * (baseEase + foldWave));
          if (wantedInward > maxInward) {
            xDispScale = maxInward / Math.max(0.01, wantedInward);
          }
        }
      }

      const dTotal = Math.max(3.4, baseEase + foldWave);
      let outX = rx + nx * dTotal * xDispScale;
      const outY = ry + ny * Math.min(dTotal, 6.0) * 0.35;
      const outZ =
        rz +
        nz * dTotal -
        gluteCleftMask * 11.5 +
        frontGroinMask * 7.5;

      // Hard clamp inner legs off midline `X = 0`
      if (ry < 842 && ax > 2.5) {
        if (outX * sgn < 3.6) outX = sgn * 3.6;
      }

      return [outX, outY, outZ];
    },
    smoothPasses: 3,
    smoothFactor: 0.42,
    clampInnerLegX: true,
    rimDepthByTag: { 1: 4.5, 2: 4.4 },
    shadeVertex: (x, y, z, nx, ny, nz, isRim, rimTag) => {
      const ax = Math.abs(x);
      // Subtle heather-fleece tonal shading + waistband channels + ankle cuff ribbing + side seams
      const inWaist = smoothstep(1012, 1020, y);
      const waistLine1 = Math.exp(-Math.pow((y - 1016) / 2.2, 2));
      const waistLine2 = Math.exp(-Math.pow((y - 1034) / 1.8, 2));

      const inCuff = 1 - smoothstep(140, 148, y);
      const cuffSeam = Math.exp(-Math.pow((y - 144) / 2.4, 2));
      const cuffRib = inCuff * (0.5 + 0.5 * Math.cos(ax * 0.65 + z * 0.65));

      // Diagonal side-pocket welt seam at upper hip (`Y = 890..985`, lateral-front)
      const pocketSeam =
        smoothstep(895, 920, y) *
        (1 - smoothstep(972, 992, y)) *
        smoothstep(10, 75, z) *
        Math.exp(-Math.pow((ax - lerp(128, 102, smoothstep(895, 985, y))) / 3.4, 2));

      // Outer lateral seam line running down the thigh/calf
      const sideSeam =
        smoothstep(0.76, 0.96, Math.abs(nx)) *
        (1 - Math.abs(nz)) *
        smoothstep(145, 180, y) *
        (1 - smoothstep(990, 1015, y));

      const litT = smoothstep(-0.25, 0.82, ny * 0.48 + nz * 0.52);
      let rgb = mixRgb(cShade, cBase, 0.52 + litT * 0.48);
      rgb = mixRgb(rgb, cLit, smoothstep(0.45, 0.92, litT) * 0.35 + cuffRib * 0.08);
      rgb = mixRgb(rgb, cSeam, clamp01(waistLine1 * 0.55 + waistLine2 * 0.32 + cuffSeam * 0.58 + pocketSeam * 0.45 + sideSeam * 0.25));
      if (inWaist > 0.3) rgb = mixRgb(rgb, cShade, inWaist * 0.14);
      if (inCuff > 0.3) rgb = mixRgb(rgb, cShade, inCuff * 0.16);
      if (isRim || rimTag > 0) rgb = mixRgb(rgb, cSeam, 0.28);

      // Soft inner-crotch & under-glute crease AO
      const crotchAO =
        Math.exp(-Math.pow((y - 842) / 36, 2)) * smoothstep(55, 8, ax) * 0.16;
      const underKneeAO =
        Math.exp(-Math.pow((y - 472) / 32, 2)) * smoothstep(-25, -82, z) * 0.10;
      const cuffShadowAO = Math.exp(-Math.pow((y - 148) / 14, 2)) * 0.10;
      const ao = clamp(0.96 - crotchAO - underKneeAO - cuffShadowAO - (isRim ? 0.10 : 0), 0.72, 1.0);

      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  // Sculpted 3D athletic drawstring cords at front waistband center!
  const spineIdx = boneMap['spine'] ?? 3;
  const hipsIdx = boneMap['hips'] ?? 1;
  const cordBuf: RawMeshBuffers = {
    positions: [],
    normals: [],
    colors: [],
    aoArr: [],
    dogColors: [],
    zoneColors: [],
    skinIdx: [],
    skinW: [],
    indices: [],
  };
  const waistFrontZ = sampleMannequinSideProfile90(1030).zFront + 8.5;
  for (const sgn of [-1, 1] as const) {
    const stations: RibbonStation[] = [];
    const steps = 7;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = sgn * (4.5 + t * 14.5 + Math.sin(t * Math.PI) * 3.5);
      const cy = lerp(1032, 962, t);
      const cz = waistFrontZ + 3.2 - t * 2.5 + Math.sin(t * Math.PI) * 3.4;
      const r = lerp(2.1, 1.85, t);
      stations.push({
        center: [cx, cy, cz],
        sideAxis: [1, 0, 0],
        outAxis: [0, 0, 1],
        halfW: r,
        thickOut: r,
        thickIn: r * 0.85,
        rgbTop: cCord,
        rgbEdge: mixRgb(cCord, cShade, 0.25),
        ao: 0.96,
        skinIdx: [spineIdx, hipsIdx, 0, 0],
        skinW: [0.62, 0.38, 0, 0],
      });
    }
    emitSculptedBeveledStrip(cordBuf, stations, zoneCol, true, true);
  }
  appendBuffers(pantsBuf, cordBuf);

  return finalizeAccessoryBuffer(pantsBuf, 'sweatpants', 0.92, 0.0);
}

// ============================================================================
// 5. SCULPTED 3D FLIP-FLOPS (`chinelos de dedo` — Sole + Y-Strap)
// ============================================================================
export function buildFlipFlops3D(
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cTop = hexLin(BLONDE_CHAR_PALETTE.soleTop);
  const cMid = hexLin(BLONDE_CHAR_PALETTE.soleMid);
  const cBot = hexLin(BLONDE_CHAR_PALETTE.soleBot);
  const cStrap = hexLin(BLONDE_CHAR_PALETTE.strapBase);
  const cStrapLit = hexLin(BLONDE_CHAR_PALETTE.strapLit);
  const zoneCol = hexLin('#0ea5e9');

  const buf: RawMeshBuffers = {
    positions: [],
    normals: [],
    colors: [],
    aoArr: [],
    dogColors: [],
    zoneColors: [],
    skinIdx: [],
    skinW: [],
    indices: [],
  };

  // Exact foot coordinate anchors from `morphoMannequinBody.ts`
  const ankleSpan = sampleMannequinLegSpan(88);
  const ankleCx = (ankleSpan.xIn + ankleSpan.xOut) * 0.5; // ~72 mm
  const ankleZ = sampleMannequinSideProfile90(88).zCenter; // ~-33 mm

  const pushVert = (
    p: Vec3,
    n: Vec3,
    rgb: RgbLin,
    ao: number,
    footIdx: number,
    toeIdx: number,
    toeW: number,
  ): number => {
    const id = buf.positions.length / 3;
    buf.positions.push(p[0], p[1], p[2]);
    buf.normals.push(n[0], n[1], n[2]);
    buf.colors.push(rgb[0], rgb[1], rgb[2]);
    buf.aoArr.push(ao);
    const rim = clamp01(1 - Math.abs(n[2]));
    const dog = clamp(0.92 * (1 - rim * 0.25) * ao, 0.14, 0.96);
    buf.dogColors.push(dog, dog * 0.98, dog * 0.96);
    buf.zoneColors.push(zoneCol[0] * ao, zoneCol[1] * ao, zoneCol[2] * ao);
    buf.skinIdx.push(footIdx, toeIdx, 0, 0);
    buf.skinW.push(1 - toeW, toeW, 0, 0);
    return id;
  };

  const addOrientedTri = (ia: number, ib: number, ic: number, hint: Vec3) => {
    const ax = buf.positions[ia * 3];
    const ay = buf.positions[ia * 3 + 1];
    const az = buf.positions[ia * 3 + 2];
    const bx = buf.positions[ib * 3];
    const by = buf.positions[ib * 3 + 1];
    const bz = buf.positions[ib * 3 + 2];
    const cx = buf.positions[ic * 3];
    const cy = buf.positions[ic * 3 + 1];
    const cz = buf.positions[ic * 3 + 2];
    const cr = vCross([bx - ax, by - ay, bz - az], [cx - ax, cy - ay, cz - az]);
    if (vDot(cr, hint) >= 0) buf.indices.push(ia, ib, ic);
    else buf.indices.push(ia, ic, ib);
  };

  for (const sgn of [-1, 1] as const) {
    const sfx = sgn < 0 ? 'L' : 'R';
    const footIdx = boneMap[`foot_${sfx}`] ?? 0;
    const toeIdx = boneMap[`toeBase_${sfx}`] ?? footIdx;

    // 1. Sculpted anatomical flip-flop footbed outline (16 control stations around the sole, zero trig loops!)
    // Local offsets relative to `(sgn * ankleCx, ankleZ)`: `[dxFromAnkleCx (positive = lateral), dzFromAnkleZ]`
    const outline: ReadonlyArray<readonly [number, number]> = [
      [0.0, -56.0],     // 0: Heel back apex
      [18.0, -51.0],    // 1: Heel lateral curve
      [30.5, -34.0],    // 2: Heel lateral
      [34.5, -4.0],     // 3: Midfoot lateral back
      [38.5, 40.0],     // 4: Midfoot lateral front
      [42.5, 86.0],     // 5: Ball lateral
      [41.0, 124.0],    // 6: Pinky toe outer
      [31.5, 146.0],    // 7: 4th/5th toe rim
      [12.0, 165.0],    // 8: Middle toe front
      [-12.0, 175.0],   // 9: 2nd toe front
      [-28.5, 174.0],   // 10: Big toe apex
      [-40.5, 156.0],   // 11: Big toe medial
      [-42.0, 118.0],   // 12: Ball medial
      [-37.0, 62.0],    // 13: Arch medial
      [-32.0, 10.0],    // 14: Midfoot medial back
      [-26.5, -38.0],   // 15: Heel medial curve
    ];
    const M = outline.length;

    const yTopBase = -0.85; // hugs bare foot sole cleanly without poking through toes!
    const yMidBase = -6.2;
    const yBotBase = -11.8;

    const topRing: number[] = [];
    const midRing: number[] = [];
    const botRing: number[] = [];

    for (let i = 0; i < M; i++) {
      const [dx, dz] = outline[i];
      const wx = sgn * (ankleCx + dx);
      const wz = ankleZ + dz;
      const toeRocker = smoothstep(125, 176, dz) * 2.8;
      const heelRocker = smoothstep(-32, -56, dz) * 1.4;
      const toeW = smoothstep(76, 136, dz) * 0.85;

      const out2d = vNorm([sgn * dx, 0, dz - 52]);
      topRing.push(pushVert([wx, yTopBase + toeRocker * 0.14, wz], [out2d[0] * 0.25, 0.96, out2d[2] * 0.25], cTop, 0.96, footIdx, toeIdx, toeW));
      midRing.push(pushVert([wx + out2d[0] * 1.1, yMidBase + toeRocker * 0.7, wz + out2d[2] * 1.1], out2d, cMid, 0.92, footIdx, toeIdx, toeW));
      botRing.push(pushVert([wx - out2d[0] * 0.8, yBotBase + toeRocker + heelRocker, wz - out2d[2] * 0.8], [out2d[0] * 0.3, -0.95, out2d[2] * 0.3], cBot, 0.82, footIdx, toeIdx, toeW));
    }

    // Center footbed & bottom sole fans
    const topCenter = pushVert([sgn * ankleCx, yTopBase - 0.5, ankleZ + 52], [0, 1, 0], cTop, 0.90, footIdx, toeIdx, 0.15);
    const botCenter = pushVert([sgn * ankleCx, yBotBase, ankleZ + 52], [0, -1, 0], cBot, 0.76, footIdx, toeIdx, 0.15);

    for (let i = 0; i < M; i++) {
      const ni = (i + 1) % M;
      const [dx, dz] = outline[i];
      const sideHint = vNorm([sgn * dx, 0, dz - 52]);
      addOrientedTri(topCenter, topRing[i], topRing[ni], [0, 1, 0]);
      addOrientedTri(botCenter, botRing[ni], botRing[i], [0, -1, 0]);
      // Upper beveled sidewall
      addOrientedTri(topRing[i], midRing[i], midRing[ni], sideHint);
      addOrientedTri(topRing[i], midRing[ni], topRing[ni], sideHint);
      // Lower beveled sidewall
      addOrientedTri(midRing[i], botRing[i], botRing[ni], sideHint);
      addOrientedTri(midRing[i], botRing[ni], midRing[ni], sideHint);
    }

    // 2. Sculpted 3D Y-Strap (`tira em Y` passing cleanly through the hallux/2nd-toe cleft!)
    // Hallux dx=-26 (hw=7.2 -> -18.8), 2nd toe dx=-10.5 (hw=4.7 -> -15.2) => cleft center at dx = -17.2, dz = +137
    const cleftX = sgn * (ankleCx - 17.2);
    const cleftZ = ankleZ + 137.0;
    const apexX = sgn * (ankleCx - 16.0);
    const apexY = 33.5; // safely clears hallux dorsal height (20.5 mm) & foot ball (25.5 mm)
    const apexZ = ankleZ + 126.0;

    // 2a. Toe-post rising cleanly from footbed up to the Y-strap apex
    const postStations: RibbonStation[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      postStations.push({
        center: [lerp(cleftX, apexX, t), lerp(-1.5, apexY, t), lerp(cleftZ, apexZ, t)],
        sideAxis: [1, 0, 0],
        outAxis: [0, 0, 1],
        halfW: lerp(2.1, 4.8, t),
        thickOut: lerp(2.3, 3.3, t),
        thickIn: lerp(2.3, 3.0, t),
        rgbTop: cStrapLit,
        rgbEdge: cStrap,
        ao: 0.94,
        skinIdx: [footIdx, toeIdx, 0, 0],
        skinW: [0.45, 0.55, 0, 0],
      });
    }
    emitSculptedBeveledStrip(buf, postStations, zoneCol, true, true);

    // 2b. Medial & Lateral curved Y-strap wings arching proudly OVER the dorsal instep (ZERO skin clipping!)
    // Foot midfoot reaches `Y = 44 mm` at `dz = 100..114`, width `dx = -34..+34`. Route proudly outside & above!
    for (const wingLat of [false, true] as const) {
      const wingCtrl: Vec3[] = wingLat
        ? [
            [apexX, apexY, apexZ],
            [sgn * (ankleCx + 4.0), 46.5, ankleZ + 112.0],
            [sgn * (ankleCx + 27.0), 53.0, ankleZ + 92.0],
            [sgn * (ankleCx + 39.5), 31.0, ankleZ + 66.0],
            [sgn * (ankleCx + 38.5), -1.5, ankleZ + 44.0],
          ]
        : [
            [apexX, apexY, apexZ],
            [sgn * (ankleCx - 27.5), 46.0, ankleZ + 114.0],
            [sgn * (ankleCx - 35.5), 50.5, ankleZ + 90.0],
            [sgn * (ankleCx - 38.5), 29.0, ankleZ + 66.0],
            [sgn * (ankleCx - 36.5), -1.5, ankleZ + 48.0],
          ];

      const stations: RibbonStation[] = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = evalCatmullRom(wingCtrl, t);
        const pPrev = evalCatmullRom(wingCtrl, Math.max(0, t - 0.04));
        const pNext = evalCatmullRom(wingCtrl, Math.min(1, t + 0.04));
        const tang = vNorm(vSub(pNext, pPrev));

        const outHint: Vec3 = vNorm([
          sgn * (wingLat ? 0.65 : -0.65) * smoothstep(0.18, 0.85, t),
          lerp(0.95, 0.25, t),
          lerp(0.32, -0.10, t),
        ]);
        const sideAxis = vNorm(vCross(outHint, tang));
        const outAxis = vNorm(vCross(tang, sideAxis));
        const toeW = lerp(0.55, 0.05, smoothstep(0.0, 0.65, t));

        stations.push({
          center: p,
          sideAxis,
          outAxis,
          halfW: lerp(5.4, 7.8, Math.sin(t * Math.PI * 0.72)),
          thickOut: 2.5,
          thickIn: 2.0,
          rgbTop: mixRgb(cStrap, cStrapLit, 0.58),
          rgbEdge: cStrap,
          ao: 0.95,
          skinIdx: [footIdx, toeIdx, 0, 0],
          skinW: [1 - toeW, toeW, 0, 0],
        });
      }
      emitSculptedBeveledStrip(buf, stations, zoneCol, true, true);
    }
  }

  return finalizeAccessoryBuffer(buf, 'flipFlops', 0.68, 0.04);
}

// ============================================================================
// 6. LONG GOLDEN-BLONDE 3D HAIR (`cabelos longos loira`)
//    100% Sculpted Layered Curved Locks + Fitted Cranial Dome (ZERO Spheres/Tubes)
// ============================================================================
interface HairStrandSpec {
  pts: Vec3[];
  halfWStart: number;
  halfWMid: number;
  halfWTip: number;
  thickOut: number;
  thickIn: number;
  outDirHint: Vec3;
  shadeBias: number; // -1 = deeper inner layer, 0 = base blonde, +1 = sunlit top layer
  skinMode: 'headOnly' | 'sideFlow' | 'backCascade';
}

function evalCatmullRom(pts: Vec3[], tGlobal: number): Vec3 {
  const n = pts.length - 1;
  const scaled = clamp(tGlobal, 0, 1) * n;
  const seg = Math.min(n - 1, Math.floor(scaled));
  const u = scaled - seg;
  const p0 = pts[Math.max(0, seg - 1)];
  const p1 = pts[seg];
  const p2 = pts[Math.min(n, seg + 1)];
  const p3 = pts[Math.min(n, seg + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  const eval1 = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * u +
      (2 * a - 5 * b + 4 * c - d) * u2 +
      (-a + 3 * b - 3 * c + d) * u3);
  return [
    eval1(p0[0], p1[0], p2[0], p3[0]),
    eval1(p0[1], p1[1], p2[1], p3[1]),
    eval1(p0[2], p1[2], p2[2], p3[2]),
  ];
}

export function buildLongBlondeHair3D(
  headGeomMm: THREE.BufferGeometry,
  headSkinIdx: Uint16Array,
  headSkinW: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cRoot = hexLin(BLONDE_CHAR_PALETTE.hairRoot);
  const cDeep = hexLin(BLONDE_CHAR_PALETTE.hairDeep);
  const cBase = hexLin(BLONDE_CHAR_PALETTE.hairBase);
  const cLit = hexLin(BLONDE_CHAR_PALETTE.hairLit);
  const cHalo = hexLin(BLONDE_CHAR_PALETTE.hairHalo);
  const zoneCol = hexLin('#eab308');

  const headIdx = boneMap['head'] ?? 7;
  const neckIdx = boneMap['neck'] ?? 6;
  const chestIdx = boneMap['chest'] ?? 5;
  const hairMidIdx = boneMap['hairBack_mid'] ?? headIdx;
  const hairTipIdx = boneMap['hairBack_tip'] ?? hairMidIdx;

  // ── A. WATERTIGHT MAGNETIC CRANIAL HAIR DOME (100% clipped from `headFace` -> ZERO bald spots!) ──
  const xPart = -10.0;
  const evalHairlineBound = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    // Natural hairline: forehead sits around Y=1628 at center, curving gently down at temples (`Y=1586`) and low nape (`Y=1482`)!
    const frontMask = smoothstep(-25, 55, v.z);
    const backMask = smoothstep(25, -45, v.z);
    const frontLine = 1628 - 44 * smoothstep(42, 92, ax);
    const sideLine = 1568 - 32 * smoothstep(-10, -45, v.z);
    const backLine = 1482;
    const minY = lerp(lerp(sideLine, backLine, backMask), frontLine, frontMask);
    return v.y - minY;
  };

  const buf = buildMagneticGarmentShell(headGeomMm, headSkinIdx, headSkinW, {
    allowedGroups: new Set([0]),
    clipFns: [{ fn: evalHairlineBound, tag: 1 }],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      // Soft voluminous crown cushion (`+9..14 mm` at crown/parietal/occiput, tapering smoothly at hairline)
      const crownFull = smoothstep(1560, 1705, ry);
      const backFull = smoothstep(15, -75, rz) * smoothstep(1485, 1590, ry);
      const rimTaper = rimTag > 0 ? 0.55 : 1.0;
      const lift = (6.8 + crownFull * 6.8 + backFull * 5.2) * rimTaper;
      // Subtle sculpted crown hair-strand ridges radiating gently from the part
      const partDist = Math.abs(rx - xPart);
      const partGroove = Math.exp(-Math.pow(partDist / 7.5, 2)) * smoothstep(1665, 1718, ry) * 3.2;
      const effLift = Math.max(4.5, lift - partGroove);
      return [rx + nx * effLift, ry + ny * effLift, rz + nz * effLift];
    },
    smoothPasses: 3,
    smoothFactor: 0.45,
    rimDepthByTag: { 1: 3.0 },
    shadeVertex: (x, y, _z, _nx, ny, nz, isRim) => {
      const partDist = Math.abs(x - xPart);
      const partDark = Math.exp(-Math.pow(partDist / 9.0, 2)) * smoothstep(1650, 1720, y) * 0.55;
      const haloBand =
        Math.exp(-Math.pow((y - 1668) / 26, 2)) * smoothstep(-0.15, 0.72, ny * 0.5 + nz * 0.5);
      const strandShade = 0.5 + 0.5 * Math.sin(x * 0.22 + _z * 0.16);
      let rgb = mixRgb(cBase, cLit, 0.32 + strandShade * 0.28 + smoothstep(0.1, 0.9, ny) * 0.25);
      rgb = mixRgb(rgb, cHalo, haloBand * 0.48);
      rgb = mixRgb(rgb, cRoot, partDark + (isRim ? 0.25 : 0));
      const ao = clamp(0.96 - partDark * 0.14 - (isRim ? 0.08 : 0), 0.78, 1.0);
      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  const emitHairStrand = (spec: HairStrandSpec, samples = 14) => {
    const stations: RibbonStation[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const p = evalCatmullRom(spec.pts, t);
      const pPrev = evalCatmullRom(spec.pts, Math.max(0, t - 0.03));
      const pNext = evalCatmullRom(spec.pts, Math.min(1, t + 0.03));
      const tang = vNorm(vSub(pNext, pPrev));

      // Blend outward normal from head center at top to spec.outDirHint down the shaft
      const radialOut = vNorm([p[0] * 0.9, Math.max(0, p[1] - 1605) * 0.65, p[2] * 0.95]);
      const rawOut = vNorm([
        lerp(radialOut[0], spec.outDirHint[0], smoothstep(0.0, 0.38, t)),
        lerp(radialOut[1], spec.outDirHint[1], smoothstep(0.0, 0.38, t)),
        lerp(radialOut[2], spec.outDirHint[2], smoothstep(0.0, 0.38, t)),
      ]);
      const sideAxis = vNorm(vCross(rawOut, tang));
      const outAxis = vNorm(vCross(tang, sideAxis));

      // Natural anime hair lock width profile: tucked root -> fuller body -> sculpted tapered point!
      let hw: number;
      if (t < 0.42) {
        hw = lerp(spec.halfWStart, spec.halfWMid, smoothstep(0.0, 0.42, t));
      } else {
        hw = lerp(spec.halfWMid, spec.halfWTip, Math.pow((t - 0.42) / 0.58, 1.35));
      }
      const rootTuck = smoothstep(0.0, 0.16, t);
      const tipFade = lerp(1.0, 0.32, smoothstep(0.72, 1.0, t));
      const thickFade = lerp(0.52, 1.0, rootTuck) * tipFade;

      // Multi-tone sunlit golden-blonde shading (warm honey root + angel-ring crown halo + sunlit tips!)
      const rootT = 1 - smoothstep(0.0, 0.18, t);
      const haloBand =
        Math.exp(-Math.pow((p[1] - 1664) / 28, 2)) *
        smoothstep(-0.3, 0.6, spec.shadeBias + 0.5);
      const lowerSun = smoothstep(0.35, 0.85, t) * 0.25;

      let rgbTop = mixRgb(cBase, cLit, clamp01(0.35 + spec.shadeBias * 0.38 + lowerSun));
      if (spec.shadeBias < -0.2) {
        rgbTop = mixRgb(rgbTop, cDeep, clamp01(-spec.shadeBias * 0.58));
      }
      rgbTop = mixRgb(rgbTop, cRoot, rootT * 0.48);
      rgbTop = mixRgb(rgbTop, cHalo, haloBand * 0.52);
      const rgbEdge = mixRgb(rgbTop, cRoot, 0.32);
      const ao = clamp(0.97 - rootT * 0.10 - (spec.shadeBias < 0 ? 0.08 : 0), 0.78, 1.0);

      // Smooth GPU skinning across head / hairBack_mid / hairBack_tip / chest
      let sIdx: [number, number, number, number] = [headIdx, 0, 0, 0];
      let sW: [number, number, number, number] = [1, 0, 0, 0];
      if (spec.skinMode === 'backCascade') {
        const wMid = smoothstep(1535, 1340, p[1]);
        const wTip = smoothstep(1345, 1135, p[1]);
        const wHead = Math.max(0, 1 - wMid);
        const wM = Math.max(0, wMid - wTip);
        const wT = wTip;
        const sum = wHead + wM + wT || 1;
        sIdx = [headIdx, hairMidIdx, hairTipIdx, 0];
        sW = [wHead / sum, wM / sum, wT / sum, 0];
      } else if (spec.skinMode === 'sideFlow') {
        const wLower = smoothstep(1475, 1320, p[1]) * 0.45;
        const wNeck = smoothstep(1510, 1410, p[1]) * (1 - wLower) * 0.25;
        const wHead = Math.max(0, 1 - wLower - wNeck);
        sIdx = [headIdx, neckIdx, chestIdx, 0];
        sW = [wHead, wNeck, wLower, 0];
      }

      stations.push({
        center: p,
        sideAxis,
        outAxis,
        halfW: Math.max(1.2, hw),
        thickOut: spec.thickOut * thickFade,
        thickIn: spec.thickIn * thickFade,
        rgbTop,
        rgbEdge,
        ao,
        skinIdx: sIdx,
        skinW: sW,
      });
    }
    emitSculptedBeveledStrip(buf, stations, zoneCol, true, true);
  };

  // ── B. SOFT LAYERED CURTAIN BANGS & FOREHEAD WISPS (roots tucked smoothly into magnetic dome!) ──
  const bangsSpecs: Array<{
    xRoot: number;
    xMid: number;
    xTip: number;
    yTip: number;
    zBoost: number;
    hwMid: number;
    bias: number;
  }> = [
    // Left curtain sweep
    { xRoot: -14, xMid: -50, xTip: -78, yTip: 1582, zBoost: 15.0, hwMid: 18.0, bias: 0.55 },
    { xRoot: -10, xMid: -30, xTip: -46, yTip: 1598, zBoost: 16.0, hwMid: 15.0, bias: 0.65 },
    { xRoot: -6, xMid: -10, xTip: -15, yTip: 1608, zBoost: 15.5, hwMid: 11.0, bias: 0.45 },
    // Center airy wisp
    { xRoot: 2, xMid: 9, xTip: 14, yTip: 1605, zBoost: 15.8, hwMid: 11.5, bias: 0.55 },
    // Right curtain sweep
    { xRoot: 6, xMid: 30, xTip: 48, yTip: 1594, zBoost: 16.2, hwMid: 16.0, bias: 0.68 },
    { xRoot: 12, xMid: 52, xTip: 80, yTip: 1578, zBoost: 15.0, hwMid: 18.5, bias: 0.52 },
    // Outer temple soft framing wisps (tucked cleanly into parietal dome — zero protruding corner!)
    { xRoot: -22, xMid: -78, xTip: -96, yTip: 1538, zBoost: 11.0, hwMid: 15.5, bias: 0.30 },
    { xRoot: 24, xMid: 80, xTip: 98, yTip: 1534, zBoost: 11.0, hwMid: 15.5, bias: 0.30 },
  ];
  for (const bg of bangsSpecs) {
    const zFore = sampleMannequinSideProfile90(1642).zFront;
    const zBrow = sampleMannequinSideProfile90(bg.yTip).zFront;
    const xRatioMid = clamp01(Math.abs(bg.xMid) / 96);
    const xRatioTip = clamp01(Math.abs(bg.xTip) / 96);
    const zMid = zFore * Math.pow(Math.max(0.05, 1 - xRatioMid * xRatioMid * 0.85), 0.5) + bg.zBoost;
    const zTip = zBrow * Math.pow(Math.max(0.05, 1 - xRatioTip * xRatioTip * 0.88), 0.5) + bg.zBoost * 0.82;
    emitHairStrand(
      {
        pts: [
          [bg.xRoot, 1718, 22],
          [lerp(bg.xRoot, bg.xMid, 0.52), 1682, zFore + bg.zBoost * 0.42],
          [bg.xMid, lerp(1656, bg.yTip, 0.45), zMid],
          [bg.xTip, bg.yTip, zTip],
        ],
        halfWStart: bg.hwMid * 0.42,
        halfWMid: bg.hwMid,
        halfWTip: 2.0,
        thickOut: 5.0,
        thickIn: 3.4,
        outDirHint: vNorm([bg.xTip * 0.008, 0.18, 1.0]),
        shadeBias: bg.bias,
        skinMode: 'headOnly',
      },
      10,
    );
  }

  // ── C. FACE-FRAMING SIDE LOCKS (sweeping gracefully past cheeks, jaw & collarbone!) ──
  for (const sgn of [-1, 1] as const) {
    // 1. Front cheek-to-clavicle framing lock (drapes lightly in front of shoulder)
    emitHairStrand(
      {
        pts: [
          [sgn * 34, 1712, 10],
          [sgn * 96, 1635, 36],
          [sgn * 102, 1552, 42],
          [sgn * 96, 1466, 56],
          [sgn * 92, 1388, 78],
          [sgn * 98, 1308, 96],
        ],
        halfWStart: 13.5,
        halfWMid: 16.0,
        halfWTip: 2.4,
        thickOut: 6.2,
        thickIn: 4.0,
        outDirHint: vNorm([sgn * 0.72, 0.05, 0.68]),
        shadeBias: 0.48,
        skinMode: 'sideFlow',
      },
      14,
    );
    // 2. Mid-temple layered lock (curls gently inward near jaw & neck side)
    emitHairStrand(
      {
        pts: [
          [sgn * 42, 1706, -12],
          [sgn * 104, 1618, 8],
          [sgn * 108, 1524, 12],
          [sgn * 106, 1425, 16],
          [sgn * 116, 1345, -18],
          [sgn * 124, 1245, -72],
        ],
        halfWStart: 15.0,
        halfWMid: 19.5,
        halfWTip: 3.0,
        thickOut: 7.4,
        thickIn: 4.8,
        outDirHint: vNorm([sgn * 0.88, 0.04, 0.12]),
        shadeBias: 0.25,
        skinMode: 'backCascade',
      },
      15,
    );
    // 3. Behind-ear lush side cascade sweeping smoothly around the shoulder to the back
    emitHairStrand(
      {
        pts: [
          [sgn * 48, 1702, -34],
          [sgn * 104, 1608, -32],
          [sgn * 106, 1495, -56],
          [sgn * 124, 1392, -96],
          [sgn * 134, 1265, -124],
          [sgn * 122, 1142, -118],
        ],
        halfWStart: 16.0,
        halfWMid: 23.0,
        halfWTip: 4.2,
        thickOut: 8.6,
        thickIn: 5.4,
        outDirHint: vNorm([sgn * 0.65, 0.04, -0.75]),
        shadeBias: 0.12,
        skinMode: 'backCascade',
      },
      16,
    );
  }

  // ── D. LONG FLOWING BACK CASCADES (inner volume curtain + outer layered sculpted locks down to waist!) ──
  // 1. Inner fullness curtain (deeper honey-blonde shadow layer directly behind neck/back, ZERO see-through gaps!)
  const innerCount = 7;
  for (let i = 0; i < innerCount; i++) {
    const u = (i / (innerCount - 1)) * 2 - 1; // -1 .. +1
    const absU = Math.abs(u);
    const waveX = Math.sin(u * 2.4 + 0.4) * 6.5;
    const tipY = lerp(1105, 1178, absU * absU);
    const zBackPeak = -114.0 - (1 - absU * 0.35) * 14.0;

    emitHairStrand(
      {
        pts: [
          [u * 48, 1702, -46],
          [u * 86, 1605, -104 + absU * 14],
          [u * 82, 1485, -106 + absU * 12],
          [u * 104, 1368, zBackPeak + absU * 10],
          [u * 112 + waveX, 1242, zBackPeak - 4.0 + absU * 14],
          [u * 104 + waveX * 1.4, tipY, zBackPeak + 14.0 + absU * 12],
        ],
        halfWStart: 20.0,
        halfWMid: 30.0,
        halfWTip: 12.0,
        thickOut: 8.5,
        thickIn: 5.5,
        outDirHint: vNorm([u * 0.42, 0.04, -0.92]),
        shadeBias: -0.45,
        skinMode: 'backCascade',
      },
      15,
    );
  }

  // 2. Outer sculpted layered golden-blonde anime locks (rich silhouette + soft S-wave + tapered pointed tips!)
  const outerCount = 11;
  for (let i = 0; i < outerCount; i++) {
    const u = (i / (outerCount - 1)) * 2 - 1; // -1 .. +1
    const absU = Math.abs(u);
    // Natural feathered V-cut long hair silhouette: longest at center back (~1068 mm), softly layered on sides (~1185 mm)
    const tipY = lerp(1068, 1185, Math.pow(absU, 1.55)) + ((i % 2 === 0 ? -1 : 1) * 14);
    const sWaveX = Math.sin(i * 1.35) * 9.0;
    const sWaveZ = Math.cos(i * 1.7) * 5.5;
    const zLayer = -124.0 - (1 - absU * 0.40) * 16.0;

    emitHairStrand(
      {
        pts: [
          [u * 42 + xPart * 0.25, 1726, -24 + absU * 8],
          [u * 88, 1632, -108 + absU * 18],
          [u * 94, 1508, -114 + absU * 16],
          [u * 116 + sWaveX * 0.4, 1380, zLayer + absU * 14],
          [u * 126 + sWaveX, 1246, zLayer - 8.0 + sWaveZ + absU * 16],
          [u * 118 + sWaveX * 1.35, tipY, zLayer + 6.0 - sWaveZ + absU * 18],
        ],
        halfWStart: 15.5,
        halfWMid: 23.5,
        halfWTip: 3.4,
        thickOut: 8.8,
        thickIn: 5.2,
        outDirHint: vNorm([u * 0.48, 0.05, -0.90]),
        shadeBias: 0.35 + (i % 2 === 0 ? 0.22 : -0.05),
        skinMode: 'backCascade',
      },
      16,
    );
  }

  // 3. Mid-length glossy top accent strands (adds natural anime layering & catchlight depth!)
  const accentU = [-0.72, -0.36, 0.04, 0.40, 0.74];
  for (let i = 0; i < accentU.length; i++) {
    const u = accentU[i];
    const absU = Math.abs(u);
    const tipY = lerp(1245, 1310, absU);
    emitHairStrand(
      {
        pts: [
          [u * 38, 1730, -14],
          [u * 84, 1646, -112 + absU * 18],
          [u * 96, 1525, -124 + absU * 18],
          [u * 118, 1395, -140 + absU * 18],
          [u * 124, tipY, -138 + absU * 20],
        ],
        halfWStart: 11.0,
        halfWMid: 14.5,
        halfWTip: 2.0,
        thickOut: 6.2,
        thickIn: 3.6,
        outDirHint: vNorm([u * 0.44, 0.08, -0.90]),
        shadeBias: 0.72,
        skinMode: 'backCascade',
      },
      13,
    );
  }

  return finalizeAccessoryBuffer(buf, 'blondeHair', 0.62, 0.04);
}
