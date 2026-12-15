import * as THREE from 'three';
import {
  clamp,
  clamp01,
  hexLin,
  lerp,
  mixRgb,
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
import {
  MALE_VERTICAL_METRICS,
  sampleMaleLegSpan,
  sampleMaleSideProfile90,
  sampleMaleTorsoHalfW,
} from './maleAthleticBody';
import type { CompiledAccessoryLayer } from './morphoMagneticOutfitAndHair';

/**
 * MALE CASUAL MAGNETIC OUTFIT & SCULPTED 3D HAIR + FLIP-FLOPS
 *
 * Uses the official Showroom Magnetic Barycentric Cloth methodology (`clothLayer.ts` + `shortsLayer.ts`):
 *  1. Crisp White T-Shirt (`camiseta branca` — `gymTop` slot):
 *     - Exact triangle-by-triangle barycentric clipping across BOTH torso (`group === 1`) AND
 *       upper-arm short sleeves (`group === 2`) with 1:1 inherited GPU `skinIndex`/`skinWeight`.
 *     - Ribbed crew-neck collar, natural relaxed cotton chest-to-waist drape, short sleeves to
 *       mid-bicep, and 3D rolled rim bevel lips along collar, sleeve cuffs & bottom hem.
 *  2. Relaxed Heather-Gray Sweatpants (`calça de moletom` — `sweatpants` slot):
 *     - Same Showroom Magnetic Barycentric Sweatpants methodology adapted to male hip/leg curves
 *       (`group === 1 || group === 4`), elastic waistband + 3D drawstring cords + pocket seams +
 *       inner-thigh `X = 0` safety guard + tapered elastic ankle cuffs.
 *  3. Sculpted 3D Male Flip-Flops (`flipFlops` slot):
 *     - Contoured charcoal/slate soles sized 1:1 to male feet + 3D Y-straps clearing the toes.
 *  4. Sculpted Textured Short-Medium Dark-Espresso Male Hair (`blondeHair` slot):
 *     - Magnetic fitted cranial hair dome + sculpted curved 3D tousled bangs, crown tufts,
 *       temple sideburns, and tapered nape (ZERO spheres, ZERO trig cylinders).
 */

export const MALE_CHAR_PALETTE = {
  hairRoot: '#201510',
  hairDeep: '#2e1f18',
  hairBase: '#3f2b22',
  hairLit: '#5a3f32',
  hairHalo: '#775645',
  teeBase: '#eef1f6',
  teeLit: '#fafbfd',
  teeShade: '#d6dce6',
  teeSeam: '#bec6d4',
  pantsBase: '#7e8695',
  pantsLit: '#9aa2b2',
  pantsShade: '#5b6270',
  pantsSeam: '#454b57',
  drawstring: '#eceae4',
  soleTop: '#242832',
  soleMid: '#525968',
  soleBot: '#14171e',
  strapBase: '#1d212a',
  strapLit: '#363d4d',
} as const;

interface ClipVert {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  w0: number;
  w1: number;
  w2: number;
  edgeTag: number;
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
  minClearanceMm?: number;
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

function buildMaleMagneticGarmentShell(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  spec: MagneticClothSpec,
): RawMeshBuffers {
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
    rimTag: number;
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

  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    const d = spec.displaceVertex(v.rx, v.ry, v.rz, v.nx, v.ny, v.nz, v.rimTag);
    v.x = d[0];
    v.y = d[1];
    v.z = d[2];
  }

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

    const minClr = spec.minClearanceMm ?? 2.6;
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
        let candY = lerp(v.y, sy * inv, fBlend * 0.55);
        let candZ = lerp(v.z, sz * inv, fBlend);

        const dotOut =
          (candX - v.rx) * v.nx + (candY - v.ry) * v.ny + (candZ - v.rz) * v.nz;
        if (dotOut < minClr) {
          const push = minClr - dotOut;
          candX += v.nx * push;
          candY += v.ny * push;
          candZ += v.nz * push;
        }
        if (spec.clampInnerLegX && v.ry < 875 && Math.abs(v.rx) > 2.0) {
          const sgn = v.rx < 0 ? -1 : 1;
          if (candX * sgn < 4.0) candX = sgn * 4.0;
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

  // Final strict post-smooth outward clearance guarantee so convex shoulders never poke through cloth
  if (spec.minClearanceMm !== undefined) {
    const reqClr = spec.minClearanceMm;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      if (v.rimTag > 0) continue;
      const dotOut = (v.x - v.rx) * v.nx + (v.y - v.ry) * v.ny + (v.z - v.rz) * v.nz;
      if (dotOut < reqClr) {
        const push = reqClr - dotOut;
        v.x += v.nx * push;
        v.y += v.ny * push;
        v.z += v.nz * push;
      }
    }
  }

  const rimInnerMap = new Map<string, number>();
  const getRimInner = (vIdx: number, tag: number): number => {
    const key = `${vIdx}_${tag}`;
    const ex = rimInnerMap.get(key);
    if (ex !== undefined) return ex;
    const v = verts[vIdx];
    const depth = spec.rimDepthByTag[tag] ?? 3.0;
    const id = verts.length;
    const tuckedX = lerp(v.x, v.rx, 0.62) + v.nx * Math.max(0.8, 1.4 - depth * 0.1);
    const tuckedY = lerp(v.y, v.ry, 0.62) + v.ny * Math.max(0.8, 1.4 - depth * 0.1);
    const tuckedZ = lerp(v.z, v.rz, 0.62) + v.nz * Math.max(0.8, 1.4 - depth * 0.1);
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
    faces.push([a, bIn, b]);
    faces.push([a, aIn, bIn]);
  }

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

function emitSculptedBeveledStrip(
  dst: RawMeshBuffers,
  stations: RibbonStation[],
  zoneColor: RgbLin,
  capStart = true,
  capEnd = true,
): void {
  if (stations.length < 2) return;
  const baseV = dst.positions.length / 3;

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
      const kn = k + 1 < K ? k + 1 : 0;
      const a = o0 + k;
      const b = o0 + kn;
      const c = o1 + kn;
      const d = o1 + k;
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
      const kn = k + 1 < K ? k + 1 : 0;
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
      const kn = k + 1 < K ? k + 1 : 0;
      const cross = vCross(vSub(pts[oE + k], pts[cIdx]), vSub(pts[oE + kn], pts[cIdx]));
      if (vDot(cross, dir) >= 0) localTris.push([cIdx, oE + k, oE + kn]);
      else localTris.push([cIdx, oE + kn, oE + k]);
    }
  }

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

// ============================================================================
// 1. CRISP WHITE COTTON T-SHIRT (`camiseta branca` — Showroom Magnetic Cloth)
//    Watertight barycentric clipping across Torso (`group 1`) + Short Sleeves (`group 2`)
// ============================================================================
export function buildMaleMagneticWhiteTShirt(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
): CompiledAccessoryLayer {
  const cBase = hexLin(MALE_CHAR_PALETTE.teeBase);
  const cLit = hexLin(MALE_CHAR_PALETTE.teeLit);
  const cShade = hexLin(MALE_CHAR_PALETTE.teeShade);
  const cSeam = hexLin(MALE_CHAR_PALETTE.teeSeam);
  const zoneCol = hexLin('#e2e8f0');

  const M = MALE_VERTICAL_METRICS;
  const shX = M.shoulderPt[0];
  const shY = M.shoulderPt[1];
  const elX = M.elbowPt[0];
  const elY = M.elbowPt[1];
  const armDx = elX - shX;
  const armDy = elY - shY;
  const armLen = Math.hypot(armDx, armDy) || 1;
  const armUx = armDx / armLen;
  const armUy = armDy / armLen;

  // Classic rounded crew-neck collar opening (`ax < 92 mm`, smooth U curve at center)
  const evalCrewNeck = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const frontBias = smoothstep(-26, 42, v.z);
    const uCurve = clamp01(1 - Math.pow(Math.min(1, ax / 74), 2));
    const collarFront = 1456 - 40 * Math.pow(uCurve, 0.80);
    const collarBack = 1468 - 10 * smoothstep(24, 78, ax);
    const collarY = lerp(collarBack, collarFront, frontBias);
    const neckMask = 1 - smoothstep(68, 92, ax);
    const maxY = lerp(1520, collarY, neckMask);
    return maxY - v.y;
  };

  // Relaxed hip-length T-shirt hem sitting cleanly OUTSIDE sweatpants waistband (`Y = 1044..1052`)
  const evalTeeHem = (v: ClipVert): number => {
    const frontBias = smoothstep(-30, 40, v.z);
    const minY = lerp(1050, 1042, frontBias);
    return v.y - minY;
  };

  // Clean upper-arm short sleeve cutoff (`proj <= 150 mm`), leaving torso untouched
  const evalSleeveCuff = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const proj = (ax - shX) * armUx + (v.y - shY) * armUy;
    const torsoGuard = 186.0 - ax;
    return Math.max(torsoGuard, 150.0 - proj);
  };

  const teeBuf = buildMaleMagneticGarmentShell(bodyGeomMm, bodySkinIdx, bodySkinW, {
    allowedGroups: new Set([1, 2]),
    clipFns: [
      { fn: evalCrewNeck, tag: 1 },
      { fn: evalTeeHem, tag: 2 },
      { fn: evalSleeveCuff, tag: 3 },
    ],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      const ax = Math.abs(rx);
      const frontMask = smoothstep(32, 110, rz);
      // Clean straight athletic cotton bridge across sternum without exaggerating pec depth
      const pecYMask =
        smoothstep(1260, 1298, ry) * (1 - smoothstep(1348, 1396, ry));
      const sternumCenter = Math.exp(-Math.pow(ax / 40, 2));
      const sternumBridgeZ = frontMask * pecYMask * sternumCenter * 4.0;

      // Drape smoothly straight down over abs/waist (`Y = 1042..1260`)
      const waistMask = smoothstep(1275, 1065, ry) * smoothstep(1300, 1220, ry);
      const absBridgeZ = frontMask * waistMask * Math.exp(-Math.pow(ax / 92, 2)) * 5.2;

      const hemT = 1 - smoothstep(1042, 1098, ry);
      const sleeveT = smoothstep(184, 218, ax);
      const sleeveProj = (ax - shX) * armUx + (ry - shY) * armUy;
      const cuffFlare = sleeveT * smoothstep(82, 150, sleeveProj) * 2.4;

      const armpitGuard = smoothstep(1296, 1364, ry) * smoothstep(140, 194, ax);
      const rawFold =
        (Math.sin(ry * 0.055 + ax * 0.04) * 1.1 + Math.cos(ax * 0.075 - ry * 0.03) * 0.8) *
        (1 - smoothstep(1290, 1380, ry)) *
        (rimTag > 0 ? 0.15 : 1.0);
      const drapeFold = lerp(rawFold, Math.max(0, rawFold), armpitGuard);

      const collarT = smoothstep(1408, 1468, ry) * (1 - sleeveT);
      const underarmAtten = ny < 0 ? lerp(1.0, 0.55, smoothstep(0.0, -0.8, ny) * armpitGuard) : 1.0;
      const shoulderCapClear =
        smoothstep(1320, 1404, ry) * smoothstep(142, 206, ax) * smoothstep(-0.2, 0.4, ny) * 2.2;
      const baseClr =
        lerp(7.2, 5.0, collarT) +
        hemT * 5.2 +
        sleeveT * 2.4 +
        cuffFlare +
        armpitGuard * 1.8 * underarmAtten +
        shoulderCapClear +
        drapeFold;

      return [
        rx + nx * baseClr,
        ry + ny * Math.min(baseClr, 6.8) * (0.86 * underarmAtten),
        rz + nz * baseClr + sternumBridgeZ + absBridgeZ,
      ];
    },
    smoothPasses: 2,
    smoothFactor: 0.24,
    minClearanceMm: 6.8,
    rimDepthByTag: { 1: 3.4, 2: 3.8, 3: 3.6 },
    shadeVertex: (x, y, z, nx, ny, nz, isRim, rimTag) => {
      const ax = Math.abs(x);
      const frontBias = smoothstep(-26, 42, z);
      const uCurve = clamp01(1 - Math.pow(Math.min(1, ax / 74), 2));
      const collarEdgeY = lerp(
        1468 - 10 * smoothstep(24, 78, ax),
        1456 - 40 * Math.pow(uCurve, 0.80),
        frontBias,
      );
      const neckDist = collarEdgeY - y;
      const inCollarBand =
        (1 - smoothstep(11, 16, neckDist)) * (1 - smoothstep(68, 90, ax));
      const collarSeam =
        Math.exp(-Math.pow((neckDist - 13.5) / 1.9, 2)) * (1 - smoothstep(68, 90, ax));

      const proj = (ax - shX) * armUx + (y - shY) * armUy;
      const armholeSeam =
        smoothstep(174, 192, ax) *
        Math.exp(-Math.pow((proj - 16.0) / 3.2, 2)) *
        0.45;
      const sleeveCuffStitch =
        smoothstep(182, 212, ax) *
        Math.exp(-Math.pow((proj - 134.0) / 2.2, 2)) *
        0.48;

      const hemEdgeY = lerp(1050, 1042, frontBias);
      const hemStitch = Math.exp(-Math.pow((y - (hemEdgeY + 12.0)) / 2.0, 2)) * 0.45;

      const litT = smoothstep(-0.28, 0.84, ny * 0.48 + nz * 0.52);
      const weave = 0.5 + 0.5 * Math.cos(ax * 0.72 + y * 0.35);
      let rgb = mixRgb(cShade, cBase, 0.52 + litT * 0.48);
      rgb = mixRgb(rgb, cLit, smoothstep(0.42, 0.92, litT) * 0.45 + weave * 0.04);
      if (inCollarBand > 0.2) rgb = mixRgb(rgb, cShade, inCollarBand * 0.16);
      rgb = mixRgb(
        rgb,
        cSeam,
        clamp01(collarSeam * 0.55 + armholeSeam + sleeveCuffStitch + hemStitch),
      );
      if (isRim || rimTag > 0) rgb = mixRgb(rgb, cSeam, 0.24);

      const armpitAO =
        Math.exp(-Math.pow((y - 1322) / 22, 2)) *
        Math.exp(-Math.pow((ax - 168) / 20, 2)) *
        0.12;
      const ao = clamp(
        0.96 + Math.abs(nx) * 0.01 - armpitAO - (isRim ? 0.10 : 0),
        0.78,
        1.0,
      );
      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  return finalizeAccessoryBuffer(teeBuf, 'gymTop', 0.88, 0.0);
}

// ============================================================================
// 2. RELAXED HEATHER-GRAY MALE SWEATPANTS (`calça de moletom` — Showroom Magnetic)
// ============================================================================
export function buildMaleMagneticSweatpants(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cBase = hexLin(MALE_CHAR_PALETTE.pantsBase);
  const cLit = hexLin(MALE_CHAR_PALETTE.pantsLit);
  const cShade = hexLin(MALE_CHAR_PALETTE.pantsShade);
  const cSeam = hexLin(MALE_CHAR_PALETTE.pantsSeam);
  const cCord = hexLin(MALE_CHAR_PALETTE.drawstring);
  const zoneCol = hexLin('#64748b');

  // Waistband sits slightly tucked (`Y = 1068..1076`) underneath the white tee hem (`Y = 1042..1050`)
  const evalWaistTop = (v: ClipVert): number => {
    const frontBias = smoothstep(-30, 45, v.z);
    const maxY = lerp(1078, 1068, frontBias);
    return maxY - v.y;
  };

  const evalAnkleBot = (v: ClipVert): number => {
    return v.y - 120.0;
  };

  const pantsBuf = buildMaleMagneticGarmentShell(bodyGeomMm, bodySkinIdx, bodySkinW, {
    allowedGroups: new Set([1, 4]),
    clipFns: [
      { fn: evalWaistTop, tag: 1 },
      { fn: evalAnkleBot, tag: 2 },
    ],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      const ax = Math.abs(rx);
      const sgn = rx < 0 ? -1 : 1;

      const waistSnug = smoothstep(1028, 1068, ry);
      const cuffSnug = 1 - smoothstep(124, 158, ry);
      const joggerBlouse =
        Math.exp(-Math.pow((ry - 196) / 54, 2)) * (1 - cuffSnug * 0.72);

      const thighEase = smoothstep(1035, 875, ry) * (1 - cuffSnug);
      const lowerLegEase = smoothstep(680, 270, ry) * (1 - cuffSnug);
      const baseEase =
        lerp(5.2, 16.0, thighEase) * (1 - waistSnug * 0.56) +
        lowerLegEase * 5.8 +
        joggerBlouse * 10.0 -
        cuffSnug * 2.0;

      const foldWave =
        (Math.sin(ry * 0.044 + ax * 0.060) * 2.2 + Math.cos(ry * 0.085 - rz * 0.05) * 1.5) *
        thighEase *
        (1 - cuffSnug) *
        (rimTag > 0 ? 0.12 : 1.0);

      const gluteCleftMask =
        smoothstep(868, 922, ry) *
        (1 - smoothstep(965, 1030, ry)) *
        smoothstep(-28, -90, rz) *
        Math.exp(-Math.pow(ax / 52, 2));
      const frontGroinMask =
        smoothstep(868, 910, ry) *
        (1 - smoothstep(960, 1020, ry)) *
        smoothstep(20, 88, rz) *
        Math.exp(-Math.pow(ax / 46, 2));

      let xDispScale = 1.0;
      if (ry < 884) {
        const span = sampleMaleLegSpan(clamp(ry, 90, 874));
        const legMid = (span.xIn + span.xOut) * 0.5;
        if (ax < legMid && nx * sgn < 0) {
          const maxInward = Math.max(2.6, (ax - 5.2) * 0.58);
          const wantedInward = Math.abs(nx * (baseEase + foldWave));
          if (wantedInward > maxInward) {
            xDispScale = maxInward / Math.max(0.01, wantedInward);
          }
        }
      }

      const crotchDrop =
        smoothstep(54, 0, ax) *
        smoothstep(926, 874, ry) *
        smoothstep(838, 876, ry) *
        Math.exp(-Math.pow(rz / 38, 2)) *
        10.0;
      const dTotal = Math.max(4.8, baseEase + foldWave + crotchDrop * 0.45);
      let outX = rx + nx * dTotal * xDispScale;
      const outY = ry + ny * Math.min(dTotal, 6.0) * 0.35 - crotchDrop;
      const outZ =
        rz +
        nz * dTotal -
        gluteCleftMask * 9.5 +
        frontGroinMask * 9.5;

      if (ry < 874 && ax > 2.5) {
        if (outX * sgn < 4.0) outX = sgn * 4.0;
      }

      return [outX, outY, outZ];
    },
    smoothPasses: 3,
    smoothFactor: 0.34,
    minClearanceMm: 4.6,
    clampInnerLegX: true,
    rimDepthByTag: { 1: 4.2, 2: 4.4 },
    shadeVertex: (x, y, z, nx, ny, nz, isRim, rimTag) => {
      const ax = Math.abs(x);
      const inWaist = smoothstep(1034, 1044, y);
      const waistLine1 = Math.exp(-Math.pow((y - 1038) / 2.2, 2));
      const waistLine2 = Math.exp(-Math.pow((y - 1054) / 1.8, 2));

      const inCuff = 1 - smoothstep(150, 158, y);
      const cuffSeam = Math.exp(-Math.pow((y - 154) / 2.4, 2));
      const cuffRib = inCuff * (0.5 + 0.5 * Math.cos(ax * 0.65 + z * 0.65));

      const sideSeam =
        smoothstep(0.76, 0.96, Math.abs(nx)) *
        (1 - Math.abs(nz)) *
        smoothstep(155, 190, y) *
        (1 - smoothstep(1015, 1038, y));

      const litT = smoothstep(-0.25, 0.82, ny * 0.48 + nz * 0.52);
      let rgb = mixRgb(cShade, cBase, 0.52 + litT * 0.48);
      rgb = mixRgb(rgb, cLit, smoothstep(0.45, 0.92, litT) * 0.35 + cuffRib * 0.08);
      rgb = mixRgb(
        rgb,
        cSeam,
        clamp01(waistLine1 * 0.55 + waistLine2 * 0.32 + cuffSeam * 0.58 + sideSeam * 0.25),
      );
      if (inWaist > 0.3) rgb = mixRgb(rgb, cShade, inWaist * 0.14);
      if (inCuff > 0.3) rgb = mixRgb(rgb, cShade, inCuff * 0.16);
      if (isRim || rimTag > 0) rgb = mixRgb(rgb, cSeam, 0.28);

      const crotchAO =
        Math.exp(-Math.pow((y - 874) / 36, 2)) * smoothstep(55, 8, ax) * 0.16;
      const underKneeAO =
        Math.exp(-Math.pow((y - 492) / 32, 2)) * smoothstep(-25, -82, z) * 0.10;
      const cuffShadowAO = Math.exp(-Math.pow((y - 158) / 14, 2)) * 0.10;
      const ao = clamp(0.96 - crotchAO - underKneeAO - cuffShadowAO - (isRim ? 0.10 : 0), 0.72, 1.0);

      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  // 3D athletic drawstring cords peeking cleanly below the T-shirt front hem (`Y = 1044 -> 974`)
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
  const hemFrontZ = sampleMaleSideProfile90(1042).zFront + 11.5;
  const pantsFrontZ = sampleMaleSideProfile90(985).zFront + 7.5;
  for (const sgn of [-1, 1] as const) {
    const stations: RibbonStation[] = [];
    const steps = 7;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = sgn * (4.5 + t * 14.0 + Math.sin(t * Math.PI) * 3.0);
      const cy = lerp(1044, 976, t);
      const cz = lerp(hemFrontZ, pantsFrontZ + 3.5, smoothstep(0.0, 0.7, t)) + Math.sin(t * Math.PI) * 2.5;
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
        skinW: [0.58, 0.42, 0, 0],
      });
    }
    emitSculptedBeveledStrip(cordBuf, stations, zoneCol, true, true);
  }
  appendBuffers(pantsBuf, cordBuf);

  return finalizeAccessoryBuffer(pantsBuf, 'sweatpants', 0.92, 0.0);
}

// ============================================================================
// 3. SCULPTED 3D MALE FLIP-FLOPS (`chinelos de dedo` — Contoured to Male Feet)
// ============================================================================
export function buildMaleFlipFlops3D(
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cTop = hexLin(MALE_CHAR_PALETTE.soleTop);
  const cMid = hexLin(MALE_CHAR_PALETTE.soleMid);
  const cBot = hexLin(MALE_CHAR_PALETTE.soleBot);
  const cStrap = hexLin(MALE_CHAR_PALETTE.strapBase);
  const cStrapLit = hexLin(MALE_CHAR_PALETTE.strapLit);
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

  const ankleSpan = sampleMaleLegSpan(92);
  const ankleCx = (ankleSpan.xIn + ankleSpan.xOut) * 0.5; // ~80 mm
  const ankleZ = sampleMaleSideProfile90(92).zCenter; // ~-16 mm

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

    // Larger male sole outline matched 1:1 to `maleAthleticBody.ts` foot (`ankleCx = 80 mm`)
    const outline: ReadonlyArray<readonly [number, number]> = [
      [0.0, -60.0],
      [20.0, -55.0],
      [33.5, -36.0],
      [38.0, -4.0],
      [42.5, 44.0],
      [46.5, 94.0],
      [45.0, 134.0],
      [34.5, 158.0],
      [13.0, 178.0],
      [-13.0, 188.0],
      [-31.5, 187.0],
      [-44.5, 168.0],
      [-46.0, 128.0],
      [-40.5, 68.0],
      [-35.5, 12.0],
      [-29.0, -40.0],
    ];
    const M = outline.length;

    const yTopBase = -0.85;
    const yMidBase = -6.2;
    const yBotBase = -11.8;

    const topRing: number[] = [];
    const midRing: number[] = [];
    const botRing: number[] = [];

    for (let i = 0; i < M; i++) {
      const [dx, dz] = outline[i];
      const wx = sgn * (ankleCx + dx);
      const wz = ankleZ + dz;
      const toeRocker = smoothstep(134, 188, dz) * 2.8;
      const heelRocker = smoothstep(-34, -60, dz) * 1.4;
      const toeW = smoothstep(82, 144, dz) * 0.85;

      const out2d = vNorm([sgn * dx, 0, dz - 56]);
      topRing.push(pushVert([wx, yTopBase + toeRocker * 0.14, wz], [out2d[0] * 0.25, 0.96, out2d[2] * 0.25], cTop, 0.96, footIdx, toeIdx, toeW));
      midRing.push(pushVert([wx + out2d[0] * 1.1, yMidBase + toeRocker * 0.7, wz + out2d[2] * 1.1], out2d, cMid, 0.92, footIdx, toeIdx, toeW));
      botRing.push(pushVert([wx - out2d[0] * 0.8, yBotBase + toeRocker + heelRocker, wz - out2d[2] * 0.8], [out2d[0] * 0.3, -0.95, out2d[2] * 0.3], cBot, 0.82, footIdx, toeIdx, toeW));
    }

    const topCenter = pushVert([sgn * ankleCx, yTopBase - 0.5, ankleZ + 56], [0, 1, 0], cTop, 0.90, footIdx, toeIdx, 0.15);
    const botCenter = pushVert([sgn * ankleCx, yBotBase, ankleZ + 56], [0, -1, 0], cBot, 0.76, footIdx, toeIdx, 0.15);

    for (let i = 0; i < M; i++) {
      const ni = i + 1 < M ? i + 1 : 0;
      const [dx, dz] = outline[i];
      const sideHint = vNorm([sgn * dx, 0, dz - 56]);
      addOrientedTri(topCenter, topRing[i], topRing[ni], [0, 1, 0]);
      addOrientedTri(botCenter, botRing[ni], botRing[i], [0, -1, 0]);
      addOrientedTri(topRing[i], midRing[i], midRing[ni], sideHint);
      addOrientedTri(topRing[i], midRing[ni], topRing[ni], sideHint);
      addOrientedTri(midRing[i], botRing[i], botRing[ni], sideHint);
      addOrientedTri(midRing[i], botRing[ni], midRing[ni], sideHint);
    }

    // Hallux dx=-29.0 (hw=8.2 -> -20.8), 2nd toe dx=-11.5 (hw=5.4 -> -16.9) => cleft at dx=-18.8, dz=+146
    const cleftX = sgn * (ankleCx - 18.8);
    const cleftZ = ankleZ + 146.0;
    const apexX = sgn * (ankleCx - 17.5);
    const apexY = 36.5;
    const apexZ = ankleZ + 134.0;

    const postStations: RibbonStation[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      postStations.push({
        center: [lerp(cleftX, apexX, t), lerp(-1.5, apexY, t), lerp(cleftZ, apexZ, t)],
        sideAxis: [1, 0, 0],
        outAxis: [0, 0, 1],
        halfW: lerp(2.3, 5.4, t),
        thickOut: lerp(2.4, 3.5, t),
        thickIn: lerp(2.4, 3.2, t),
        rgbTop: cStrapLit,
        rgbEdge: cStrap,
        ao: 0.94,
        skinIdx: [footIdx, toeIdx, 0, 0],
        skinW: [0.45, 0.55, 0, 0],
      });
    }
    emitSculptedBeveledStrip(buf, postStations, zoneCol, true, true);

    for (const wingLat of [false, true] as const) {
      const wingCtrl: Vec3[] = wingLat
        ? [
            [apexX, apexY, apexZ],
            [sgn * (ankleCx + 4.5), 50.0, ankleZ + 120.0],
            [sgn * (ankleCx + 30.0), 56.0, ankleZ + 98.0],
            [sgn * (ankleCx + 43.5), 33.0, ankleZ + 72.0],
            [sgn * (ankleCx + 42.5), -1.5, ankleZ + 48.0],
          ]
        : [
            [apexX, apexY, apexZ],
            [sgn * (ankleCx - 30.0), 49.0, ankleZ + 122.0],
            [sgn * (ankleCx - 39.0), 53.5, ankleZ + 96.0],
            [sgn * (ankleCx - 42.5), 31.0, ankleZ + 72.0],
            [sgn * (ankleCx - 40.0), -1.5, ankleZ + 52.0],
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
          halfW: lerp(6.0, 8.8, Math.sin(t * Math.PI * 0.72)),
          thickOut: 2.7,
          thickIn: 2.1,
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
// 4. SCULPTED SHORT-MEDIUM TEXTURED MALE HAIR (`cabelo masculino 3D`)
//    Magnetic Fitted Cranial Scalp + Layered Tousled Bangs, Crown Tufts & Nape
// ============================================================================
interface MaleHairLockSpec {
  pts: Vec3[];
  halfWStart: number;
  halfWMid: number;
  halfWTip: number;
  thickOut: number;
  thickIn: number;
  outDirHint: Vec3;
  shadeBias: number;
}

export function buildMaleTexturedHair3D(
  headGeomMm: THREE.BufferGeometry,
  headSkinIdx: Uint16Array,
  headSkinW: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const cRoot = hexLin(MALE_CHAR_PALETTE.hairRoot);
  const cDeep = hexLin(MALE_CHAR_PALETTE.hairDeep);
  const cBase = hexLin(MALE_CHAR_PALETTE.hairBase);
  const cLit = hexLin(MALE_CHAR_PALETTE.hairLit);
  const cHalo = hexLin(MALE_CHAR_PALETTE.hairHalo);
  const zoneCol = hexLin('#78350f');

  const headIdx = boneMap['head'] ?? 7;
  const neckIdx = boneMap['neck'] ?? 6;
  const hairMidIdx = boneMap['hairBack_mid'] ?? headIdx;

  // ── A. WATERTIGHT MAGNETIC CRANIAL SCALP DOME (100% clipped above both sculpted 3D ears!) ──
  const xPart = -14.0;
  const evalMaleHairlineBound = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const frontMask = smoothstep(8, 52, v.z);
    const backMask = smoothstep(-30, -60, v.z);
    const frontLine = 1696 - 38 * smoothstep(42, 88, ax);
    const overEarArch = 1650 + 22 * Math.exp(-Math.pow((v.z + 14) / 24, 2));
    const backLine = 1546;
    const minY = lerp(lerp(overEarArch, backLine, backMask), frontLine, frontMask);
    return v.y - minY;
  };

  const buf = buildMaleMagneticGarmentShell(headGeomMm, headSkinIdx, headSkinW, {
    allowedGroups: new Set([0]),
    clipFns: [{ fn: evalMaleHairlineBound, tag: 1 }],
    displaceVertex: (rx, ry, rz, nx, ny, nz, rimTag) => {
      const crownFull = smoothstep(1635, 1775, ry);
      const backFull = smoothstep(12, -78, rz) * smoothstep(1548, 1665, ry);
      const frontHairlineFeather =
        smoothstep(10, 56, rz) * smoothstep(1736, 1690, ry);
      const rimTaper = rimTag > 0 ? lerp(0.50, 0.22, frontHairlineFeather) : 1.0;
      const lift =
        (5.5 + crownFull * 9.5 + backFull * 5.0) *
        rimTaper *
        lerp(1.0, 0.24, frontHairlineFeather);
      const partDist = Math.abs(rx - xPart);
      const partGroove =
        Math.exp(-Math.pow(partDist / 8.0, 2)) * smoothstep(1730, 1785, ry) * 2.5;
      const minLift = frontHairlineFeather > 0.25 ? 1.1 : 3.2;
      const effLift = Math.max(minLift, lift - partGroove);
      return [rx + nx * effLift, ry + ny * effLift, rz + nz * effLift];
    },
    smoothPasses: 3,
    smoothFactor: 0.44,
    minClearanceMm: 1.0,
    rimDepthByTag: { 1: 1.4 },
    shadeVertex: (x, y, z, _nx, ny, nz, isRim) => {
      const partDist = Math.abs(x - xPart);
      const partDark = Math.exp(-Math.pow(partDist / 10.0, 2)) * smoothstep(1715, 1785, y) * 0.45;
      const haloBand =
        Math.exp(-Math.pow((y - 1742) / 28, 2)) * smoothstep(-0.1, 0.72, ny * 0.5 + nz * 0.5);
      const strandTex = 0.5 + 0.5 * Math.sin(x * 0.28 + z * 0.22);
      const rimShade = isRim && z < 24 ? 0.22 : 0.0;
      let rgb = mixRgb(cBase, cLit, 0.25 + strandTex * 0.25 + smoothstep(0.1, 0.9, ny) * 0.25);
      rgb = mixRgb(rgb, cHalo, haloBand * 0.36);
      rgb = mixRgb(rgb, cRoot, partDark + rimShade);
      const ao = clamp(0.95 - partDark * 0.14 - rimShade * 0.30, 0.78, 1.0);
      return { rgb, ao };
    },
    zoneColor: zoneCol,
  });

  const emitLock = (spec: MaleHairLockSpec, samples = 11) => {
    const stations: RibbonStation[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const p = evalCatmullRom(spec.pts, t);
      const pPrev = evalCatmullRom(spec.pts, Math.max(0, t - 0.04));
      const pNext = evalCatmullRom(spec.pts, Math.min(1, t + 0.04));
      const tang = vNorm(vSub(pNext, pPrev));

      const radialOut = vNorm([p[0] * 0.9, Math.max(0, p[1] - 1665) * 0.7, p[2] * 0.95]);
      const rawOut = vNorm([
        lerp(radialOut[0], spec.outDirHint[0], smoothstep(0.0, 0.42, t)),
        lerp(radialOut[1], spec.outDirHint[1], smoothstep(0.0, 0.42, t)),
        lerp(radialOut[2], spec.outDirHint[2], smoothstep(0.0, 0.42, t)),
      ]);
      const sideAxis = vNorm(vCross(rawOut, tang));
      const outAxis = vNorm(vCross(tang, sideAxis));

      let hw: number;
      if (t < 0.38) {
        hw = lerp(spec.halfWStart, spec.halfWMid, smoothstep(0.0, 0.38, t));
      } else {
        hw = lerp(spec.halfWMid, spec.halfWTip, Math.pow((t - 0.38) / 0.62, 1.30));
      }
      const rootTuck = smoothstep(0.0, 0.18, t);
      const tipFade = lerp(1.0, 0.34, smoothstep(0.70, 1.0, t));
      const thickFade = lerp(0.54, 1.0, rootTuck) * tipFade;

      const rootT = 1 - smoothstep(0.0, 0.22, t);
      const haloBand =
        Math.exp(-Math.pow((p[1] - 1744) / 28, 2)) *
        smoothstep(-0.3, 0.6, spec.shadeBias + 0.5);
      const tipSun = smoothstep(0.55, 1.0, t) * (0.24 + 0.22 * spec.shadeBias);

      let rgbTop = mixRgb(cBase, cLit, 0.30 + 0.34 * clamp01(spec.shadeBias + 0.5));
      if (spec.shadeBias < -0.25) {
        rgbTop = mixRgb(rgbTop, cDeep, Math.abs(spec.shadeBias) * 0.48);
      }
      rgbTop = mixRgb(rgbTop, cRoot, rootT * 0.50);
      rgbTop = mixRgb(rgbTop, cHalo, clamp01(haloBand * 0.44 + tipSun * 0.32));
      const rgbEdge = mixRgb(rgbTop, cDeep, 0.38);

      const neckW = p[1] < 1590 && p[2] < -40 ? smoothstep(1590, 1525, p[1]) * 0.24 : 0;
      const midW = p[1] < 1610 && p[2] < -45 ? smoothstep(1610, 1540, p[1]) * 0.22 : 0;
      const headW = Math.max(0.5, 1 - neckW - midW);

      stations.push({
        center: p,
        sideAxis,
        outAxis,
        halfW: hw,
        thickOut: spec.thickOut * thickFade,
        thickIn: spec.thickIn * thickFade,
        rgbTop,
        rgbEdge,
        ao: clamp(0.95 - rootT * 0.08 + spec.shadeBias * 0.03, 0.80, 1.0),
        skinIdx: [headIdx, neckIdx, hairMidIdx, 0],
        skinW: [headW, neckW, midW, 0],
      });
    }
    emitSculptedBeveledStrip(buf, stations, zoneCol, true, true);
  };

  // ── B. TEXTURED ASYMMETRIC SWEPT FOREHEAD BANGS (frame forehead cleanly above brows!) ──
  const frontBangs: MaleHairLockSpec[] = [
    // Swept right-to-center tousled locks from off-center part (`X = -14`)
    {
      pts: [[-10, 1782, 46], [-4, 1756, 98], [8, 1712, 122], [18, 1674, 127], [24, 1656, 125]],
      halfWStart: 13, halfWMid: 16, halfWTip: 1.5, thickOut: 7.5, thickIn: 4.5,
      outDirHint: [0.12, 0.28, 0.95], shadeBias: 0.72,
    },
    {
      pts: [[-4, 1784, 38], [14, 1756, 94], [34, 1708, 118], [46, 1670, 121], [52, 1654, 117]],
      halfWStart: 14, halfWMid: 16, halfWTip: 1.6, thickOut: 7.2, thickIn: 4.5,
      outDirHint: [0.30, 0.25, 0.92], shadeBias: 0.56,
    },
    {
      pts: [[8, 1780, 26], [36, 1750, 82], [60, 1704, 106], [70, 1666, 106], [74, 1652, 100]],
      halfWStart: 13, halfWMid: 14, halfWTip: 1.5, thickOut: 6.5, thickIn: 4.2,
      outDirHint: [0.55, 0.20, 0.80], shadeBias: 0.34,
    },
    // Left-swept textured locks framing left brow & temple
    {
      pts: [[-18, 1782, 42], [-28, 1754, 96], [-32, 1710, 121], [-24, 1674, 126], [-14, 1658, 124]],
      halfWStart: 13, halfWMid: 15, halfWTip: 1.5, thickOut: 7.4, thickIn: 4.5,
      outDirHint: [-0.15, 0.26, 0.95], shadeBias: 0.65,
    },
    {
      pts: [[-24, 1778, 32], [-46, 1748, 88], [-58, 1704, 112], [-58, 1666, 114], [-52, 1652, 110]],
      halfWStart: 13, halfWMid: 15, halfWTip: 1.5, thickOut: 6.8, thickIn: 4.2,
      outDirHint: [-0.45, 0.22, 0.86], shadeBias: 0.42,
    },
    {
      pts: [[-28, 1770, 20], [-62, 1738, 72], [-78, 1696, 94], [-80, 1662, 92], [-78, 1648, 86]],
      halfWStart: 12, halfWMid: 13, halfWTip: 1.4, thickOut: 6.0, thickIn: 4.0,
      outDirHint: [-0.68, 0.18, 0.70], shadeBias: 0.22,
    },
  ];
  for (const s of frontBangs) emitLock(s, 10);

  // ── C. LAYERED CROWN & PARIETAL VOLUME TUFTS (dynamic modern athletic texture!) ──
  const crownTufts: MaleHairLockSpec[] = [
    {
      pts: [[-8, 1788, -6], [-2, 1796, 36], [10, 1774, 78], [16, 1734, 108]],
      halfWStart: 16, halfWMid: 18, halfWTip: 2.0, thickOut: 8.5, thickIn: 5.0,
      outDirHint: [0.08, 0.85, 0.52], shadeBias: 0.88,
    },
    {
      pts: [[8, 1786, -12], [28, 1792, 26], [48, 1764, 68], [56, 1726, 96]],
      halfWStart: 15, halfWMid: 17, halfWTip: 2.0, thickOut: 8.0, thickIn: 4.8,
      outDirHint: [0.35, 0.80, 0.48], shadeBias: 0.74,
    },
    {
      pts: [[-20, 1786, -14], [-40, 1788, 22], [-56, 1758, 64], [-60, 1720, 90]],
      halfWStart: 15, halfWMid: 17, halfWTip: 2.0, thickOut: 8.0, thickIn: 4.8,
      outDirHint: [-0.38, 0.80, 0.46], shadeBias: 0.72,
    },
    // Upper crown sweeping smoothly back into occiput
    {
      pts: [[0, 1794, 4], [2, 1790, -34], [4, 1762, -76], [2, 1712, -104], [0, 1664, -108]],
      halfWStart: 18, halfWMid: 22, halfWTip: 3.0, thickOut: 8.2, thickIn: 5.0,
      outDirHint: [0.0, 0.55, -0.82], shadeBias: 0.52,
    },
    {
      pts: [[-22, 1788, 0], [-42, 1780, -34], [-54, 1748, -72], [-56, 1698, -96], [-50, 1648, -96]],
      halfWStart: 16, halfWMid: 19, halfWTip: 2.5, thickOut: 7.4, thickIn: 4.6,
      outDirHint: [-0.45, 0.45, -0.76], shadeBias: 0.36,
    },
    {
      pts: [[22, 1788, 0], [42, 1780, -34], [54, 1748, -72], [56, 1698, -96], [50, 1648, -96]],
      halfWStart: 16, halfWMid: 19, halfWTip: 2.5, thickOut: 7.4, thickIn: 4.6,
      outDirHint: [0.45, 0.45, -0.76], shadeBias: 0.36,
    },
  ];
  for (const s of crownTufts) emitLock(s, 10);

  // ── D. TEMPLE SIDEBURNS & TAPERED NAPE LAYERS (360° seamless silhouette!) ──
  for (const sgn of [-1, 1] as const) {
    // Tapered clean sideburn seated cleanly outside the temple wall strictly in front of the ear
    emitLock(
      {
        pts: [
          [sgn * 79, 1732, 36],
          [sgn * 94.5, 1692, 28],
          [sgn * 95.8, 1654, 22],
          [sgn * 94.2, 1622, 16],
        ],
        halfWStart: 10, halfWMid: 7.5, halfWTip: 1.3, thickOut: 3.6, thickIn: 1.8,
        outDirHint: [sgn * 0.96, 0.08, 0.25], shadeBias: 0.14,
      },
      9,
    );
    // Clean tapered parietal-to-nape lock tucked flush behind ear (`no stray spikes below lobe!`)
    emitLock(
      {
        pts: [
          [sgn * 72, 1730, -24],
          [sgn * 79, 1684, -44],
          [sgn * 74, 1632, -58],
          [sgn * 60, 1584, -62],
          [sgn * 48, 1554, -58],
        ],
        halfWStart: 14, halfWMid: 12, halfWTip: 2.2, thickOut: 5.2, thickIn: 3.8,
        outDirHint: [sgn * 0.65, -0.05, -0.75], shadeBias: -0.05,
      },
      9,
    );
    // Occiput-to-nape tapered lock
    emitLock(
      {
        pts: [
          [sgn * 44, 1712, -78],
          [sgn * 50, 1664, -96],
          [sgn * 44, 1608, -94],
          [sgn * 34, 1564, -78],
          [sgn * 26, 1532, -68],
        ],
        halfWStart: 17, halfWMid: 16, halfWTip: 2.0, thickOut: 6.0, thickIn: 4.0,
        outDirHint: [sgn * 0.35, -0.10, -0.92], shadeBias: -0.15,
      },
      9,
    );
  }

  // Center nape finishing lock
  emitLock(
    {
      pts: [[0, 1710, -96], [0, 1656, -109], [0, 1602, -98], [0, 1558, -76], [0, 1528, -66]],
      halfWStart: 18, halfWMid: 17, halfWTip: 2.2, thickOut: 6.2, thickIn: 4.2,
      outDirHint: [0, -0.12, -0.98], shadeBias: -0.20,
    },
    9,
  );

  return finalizeAccessoryBuffer(buf, 'blondeHair', 0.66, 0.0);
}
