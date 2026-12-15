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
  vLerp,
  vNorm,
  vScale,
  vSub,
  type RgbLin,
  type Vec3,
} from './morphoMannequinBody';
import type { CompiledAccessoryLayer } from './morphoMagneticOutfitAndHair';
import { sampleKiraSideProfile90, sampleKiraTorsoHalfW } from './kiraFitBody';

/**
 * KIRA FIT V3 — STAGE 4: SHORT LAYERED HAIR & ATHLETIC GYM TOP + GYM SHORTS (BAREFOOT)
 *
 *  1. Athletic Teal-Slate Gym Sports Top (`buildKiraMagneticGymTop`):
 *     - Exact triangle-by-triangle barycentric clipping from `bodySkin` (`group === 1`)
 *       with 1:1 inherited GPU skinning -> ZERO skin clipping in all 80-bone poses.
 *     - Scooped neckline, contoured racerback, ribbed elastic underbust band, over-shoulder
 *       snapped magnetic straps, and 3D rolled hem lips.
 *  2. High-Waist Athletic Charcoal Gym Shorts (`buildKiraMagneticGymShorts`):
 *     - Exact barycentric clipping from `bodySkin` (`group === 1 || group === 4`) from waist
 *       (`Y = 1054`) to mid-upper thigh (`Y = 678`), smooth glute/groin bridge, teal waist
 *       trim seam, and rolled thigh hem cuffs -> ZERO clipping in `Andar`.
 *  3. Barefoot (`buildKiraBarefootEmptyLayer`):
 *     - Empty 0-tri layer so Kira stands barefoot showing her sculpted feet & U-recessed toenails.
 *  4. Short Athletic Layered Bob / Crop Hair (`buildKiraShortHair3D`):
 *     - 100% sculpted curved 3D beveled ribbon strands (ZERO spheres, ZERO trig cylinders),
 *       asymmetrical side-swept bangs, airy layered crown, clean tapered nape, and ears visible!
 */

const KIRA_OUTFIT_PALETTE = {
  hairRoot: '#1b1210',
  hairDeep: '#261713',
  hairBase: '#3a231c',
  hairLit: '#613c2e',
  hairHalo: '#8d5d4a',
  topBase: '#1d555b',
  topLit: '#2e747c',
  topBand: '#12373b',
  topSeam: '#0c2427',
  topAccent: '#4fb0a6',
  shortsBase: '#1e242d',
  shortsLit: '#303947',
  shortsShade: '#13171e',
  shortsSeam: '#0d1016',
  shortsAccent: '#256c73',
} as const;

// ============================================================================
// 1. SHOWROOM MAGNETIC BARYCENTRIC CLIPPER (1:1 SKINNING INHERITANCE)
// ============================================================================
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
  edgeTag: number; // 0 = interior, 1 = topHem, 2 = botHem, 3 = side/armhole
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
      out.push(interpClipVert(cur, nxt, t, cur.edgeTag));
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

  const sorted = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
  while (sorted.length < 4) sorted.push([0, 0]);
  const sum = sorted[0][1] + sorted[1][1] + sorted[2][1] + sorted[3][1] || 1;
  return {
    idx: [sorted[0][0], sorted[1][0], sorted[2][0], sorted[3][0]],
    w: [sorted[0][1] / sum, sorted[1][1] / sum, sorted[2][1] / sum, sorted[3][1] / sum],
  };
}

interface ClothBuilder {
  positions: number[];
  normals: number[];
  colors: number[];
  dogColors: number[];
  zoneColors: number[];
  ao: number[];
  skinIdx: number[];
  skinW: number[];
  indices: number[];
  pushVert: (
    p: Vec3,
    n: Vec3,
    col: RgbLin,
    dogCol: RgbLin,
    zoneCol: RgbLin,
    aoVal: number,
    skIdx: [number, number, number, number],
    skW: [number, number, number, number],
  ) => number;
  pushTri: (a: number, b: number, c: number) => void;
  pushQuad: (a: number, b: number, c: number, d: number) => void;
  compile: (
    materialKind: CompiledAccessoryLayer['materialKind'],
    roughness: number,
    metalness: number,
  ) => CompiledAccessoryLayer;
}

function createClothBuilder(): ClothBuilder {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const dogColors: number[] = [];
  const zoneColors: number[] = [];
  const ao: number[] = [];
  const skinIdx: number[] = [];
  const skinW: number[] = [];
  const indices: number[] = [];

  const pushVert: ClothBuilder['pushVert'] = (p, n, col, dogCol, zoneCol, aoVal, skIdx, skW) => {
    const id = positions.length / 3;
    positions.push(p[0], p[1], p[2]);
    normals.push(n[0], n[1], n[2]);
    colors.push(col[0], col[1], col[2]);
    dogColors.push(dogCol[0], dogCol[1], dogCol[2]);
    zoneColors.push(zoneCol[0], zoneCol[1], zoneCol[2]);
    ao.push(aoVal);
    skinIdx.push(skIdx[0], skIdx[1], skIdx[2], skIdx[3]);
    skinW.push(skW[0], skW[1], skW[2], skW[3]);
    return id;
  };

  const pushTri = (a: number, b: number, c: number) => {
    indices.push(a, b, c);
  };
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };

  const compile: ClothBuilder['compile'] = (materialKind, roughness, metalness) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(ao, 1));
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    geom.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();

    return {
      geometry: geom,
      dogColors: new Float32Array(dogColors),
      zoneColors: new Float32Array(zoneColors),
      roughness,
      metalness,
      materialKind,
    };
  };

  return { positions, normals, colors, dogColors, zoneColors, ao, skinIdx, skinW, indices, pushVert, pushTri, pushQuad, compile };
}

function buildStrapSkinSnapper(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIndex: Uint16Array,
  bodySkinWeight: Float32Array,
  minY: number,
  maxY: number,
) {
  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grp = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex();
  const tris: Array<{
    i0: number;
    i1: number;
    i2: number;
    p0: Vec3;
    p1: Vec3;
    p2: Vec3;
    n0: Vec3;
    n1: Vec3;
    n2: Vec3;
  }> = [];

  if (idxAttr) {
    for (let t = 0; t < idxAttr.count; t += 3) {
      const i0 = idxAttr.getX(t);
      const i1 = idxAttr.getX(t + 1);
      const i2 = idxAttr.getX(t + 2);
      const g = grp ? grp.getX(i0) : 1;
      if (g !== 1 && g !== 2) continue;
      const y0 = pos.getY(i0), y1 = pos.getY(i1), y2 = pos.getY(i2);
      if (Math.max(y0, y1, y2) < minY || Math.min(y0, y1, y2) > maxY) continue;
      tris.push({
        i0, i1, i2,
        p0: [pos.getX(i0), y0, pos.getZ(i0)],
        p1: [pos.getX(i1), y1, pos.getZ(i1)],
        p2: [pos.getX(i2), y2, pos.getZ(i2)],
        n0: [norm.getX(i0), norm.getY(i0), norm.getZ(i0)],
        n1: [norm.getX(i1), norm.getY(i1), norm.getZ(i1)],
        n2: [norm.getX(i2), norm.getY(i2), norm.getZ(i2)],
      });
    }
  }

  return (
    x: number,
    y: number,
    z: number,
    fallbackBone: number,
  ): {
    p: Vec3;
    n: Vec3;
    sk: { idx: [number, number, number, number]; w: [number, number, number, number] };
  } => {
    let bestD2 = Infinity;
    let bestP: Vec3 = [x, y, z];
    let bestN: Vec3 = [0, 1, 0];
    let bestSk: { idx: [number, number, number, number]; w: [number, number, number, number] } = {
      idx: [fallbackBone, 0, 0, 0],
      w: [1, 0, 0, 0],
    };

    for (let k = 0; k < tris.length; k++) {
      const tr = tris[k];
      const cx = (tr.p0[0] + tr.p1[0] + tr.p2[0]) / 3;
      const cy = (tr.p0[1] + tr.p1[1] + tr.p2[1]) / 3;
      const cz = (tr.p0[2] + tr.p1[2] + tr.p2[2]) / 3;
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestP = [cx, cy, cz];
        bestN = vNorm([
          (tr.n0[0] + tr.n1[0] + tr.n2[0]) / 3,
          (tr.n0[1] + tr.n1[1] + tr.n2[1]) / 3,
          (tr.n0[2] + tr.n1[2] + tr.n2[2]) / 3,
        ]);
        bestSk = blendTriSkinWeights(tr.i0, tr.i1, tr.i2, 1 / 3, 1 / 3, 1 / 3, bodySkinIndex, bodySkinWeight);
      }
    }
    return { p: bestP, n: bestN, sk: bestSk };
  };
}

// ============================================================================
// 2. ATHLETIC GYM SPORTS TOP (`top de academia` — Barycentric Magnetic Fit)
// ============================================================================
export function buildKiraMagneticGymTop(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIndex: Uint16Array,
  bodySkinWeight: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const b = createClothBuilder();
  const P = KIRA_OUTFIT_PALETTE;
  const colBase = hexLin(P.topBase);
  const colLit = hexLin(P.topLit);
  const colBand = hexLin(P.topBand);
  const colSeam = hexLin(P.topSeam);
  const colAccent = hexLin(P.topAccent);
  const zoneCol = hexLin('#14b8a6');
  const dogMain: RgbLin = [0.22, 0.25, 0.28];
  const dogSeam: RgbLin = [0.06, 0.08, 0.10];

  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grp = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex();
  if (!idxAttr) return b.compile('gymTop', 0.80, 0.03);

  const botYOf = (x: number, z: number) => {
    const front = smoothstep(-25, 35, z);
    return lerp(1176, 1170, front) + smoothstep(64, 128, Math.abs(x)) * 3.0;
  };
  const topYOf = (x: number, z: number) => {
    const ax = Math.abs(x);
    const front = smoothstep(-24, 30, z);
    // Athletic scooped front neckline rising smoothly toward the shoulder straps
    const frontNeck = 1266 + 44 * smoothstep(28, 86, ax) - 34 * smoothstep(92, 134, ax);
    // Contoured racerback dipping gracefully at the shoulder blades
    const backNeck = 1286 - 30 * smoothstep(42, 108, ax);
    return lerp(backNeck, frontNeck, front);
  };

  const displaceTop = (v: ClipVert): { p: Vec3; n: Vec3; col: RgbLin; ao: number; isSeam: boolean } => {
    const ax = Math.abs(v.x);
    const botY = botYOf(v.x, v.z);
    const topY = topYOf(v.x, v.z);
    const bandT = 1 - smoothstep(botY, botY + 18, v.y);
    const accentStripe = Math.exp(-Math.pow((v.y - (botY + 18.5)) / 2.2, 2));
    const frontBias = smoothstep(5, 65, v.z);

    // Smooth cleavage bridge across the sternum valley (authentic taut compression fabric!)
    const valleyMask =
      (1 - smoothstep(10, 44, ax)) *
      smoothstep(botY + 14, botY + 34, v.y) *
      (1 - smoothstep(topY - 12, topY + 6, v.y)) *
      frontBias;
    const bridgeZ = valleyMask * 10.5;
    const thick = 3.2 + bandT * 1.1 + (v.edgeTag > 0 ? 0.5 : 0);

    const px = v.x + v.nx * thick;
    const py = v.y + v.ny * (thick * 0.55);
    const pz = v.z + v.nz * thick + bridgeZ;

    let col = mixRgb(colBase, colLit, smoothstep(0.15, 0.85, v.ny * 0.55 + v.nz * 0.45) * 0.36);
    if (bandT > 0.02) col = mixRgb(col, colBand, bandT * 0.82);
    if (accentStripe > 0.05) col = mixRgb(col, colAccent, accentStripe * 0.72);
    if (v.edgeTag > 0) col = mixRgb(col, colSeam, 0.45);

    const rib = bandT > 0.25 ? Math.sin(v.x * 0.65) * 0.035 : 0;
    const ao = clamp(0.95 + v.ny * 0.03 + rib - bandT * 0.05, 0.82, 1.0);
    return { p: [px, py, pz], n: [v.nx, v.ny, v.nz], col, ao, isSeam: v.edgeTag > 0 || accentStripe > 0.4 };
  };

  for (let t = 0; t < idxAttr.count; t += 3) {
    const i0 = idxAttr.getX(t);
    const i1 = idxAttr.getX(t + 1);
    const i2 = idxAttr.getX(t + 2);
    if (grp && grp.getX(i0) !== 1 && grp.getX(i1) !== 1 && grp.getX(i2) !== 1) continue;

    const y0 = pos.getY(i0), y1 = pos.getY(i1), y2 = pos.getY(i2);
    if (Math.max(y0, y1, y2) < 1164 || Math.min(y0, y1, y2) > 1330) continue;

    const mkV = (vi: number, w0: number, w1: number, w2: number): ClipVert => ({
      x: pos.getX(vi),
      y: pos.getY(vi),
      z: pos.getZ(vi),
      nx: norm.getX(vi),
      ny: norm.getY(vi),
      nz: norm.getZ(vi),
      w0, w1, w2,
      edgeTag: 0,
    });

    let poly: ClipVert[] = [mkV(i0, 1, 0, 0), mkV(i1, 0, 1, 0), mkV(i2, 0, 0, 1)];
    poly = clipPolyMagnetic(poly, (v) => v.y - botYOf(v.x, v.z), 2);
    if (poly.length < 3) continue;
    poly = clipPolyMagnetic(poly, (v) => topYOf(v.x, v.z) - v.y, 1);
    if (poly.length < 3) continue;
    poly = clipPolyMagnetic(poly, (v) => sampleKiraTorsoHalfW(v.y) + 8.0 - Math.abs(v.x), 3);
    if (poly.length < 3) continue;

    const vertsIdx: number[] = [];
    const dispList = poly.map((v) => {
      const d = displaceTop(v);
      const sk = blendTriSkinWeights(i0, i1, i2, v.w0, v.w1, v.w2, bodySkinIndex, bodySkinWeight);
      vertsIdx.push(b.pushVert(d.p, d.n, d.col, d.isSeam ? dogSeam : dogMain, zoneCol, d.ao, sk.idx, sk.w));
      return { v, d, sk };
    });

    for (let k = 1; k < vertsIdx.length - 1; k++) {
      b.pushTri(vertsIdx[0], vertsIdx[k], vertsIdx[k + 1]);
    }

    // 3D Rolled hem bevel lips along top & bottom cut boundaries
    for (let k = 0; k < poly.length; k++) {
      const kn = (k + 1) % poly.length;
      const aRec = dispList[k];
      const bRec = dispList[kn];
      if (aRec.v.edgeTag > 0 && bRec.v.edgeTag > 0 && aRec.v.edgeTag === bRec.v.edgeTag) {
        const inset = 2.8;
        const aIn: Vec3 = [aRec.d.p[0] - aRec.d.n[0] * inset, aRec.d.p[1] - aRec.d.n[1] * inset, aRec.d.p[2] - aRec.d.n[2] * inset];
        const bIn: Vec3 = [bRec.d.p[0] - bRec.d.n[0] * inset, bRec.d.p[1] - bRec.d.n[1] * inset, bRec.d.p[2] - bRec.d.n[2] * inset];
        const ia = b.pushVert(aIn, aRec.d.n, colSeam, dogSeam, zoneCol, 0.80, aRec.sk.idx, aRec.sk.w);
        const ib = b.pushVert(bIn, bRec.d.n, colSeam, dogSeam, zoneCol, 0.80, bRec.sk.idx, bRec.sk.w);
        b.pushQuad(vertsIdx[k], vertsIdx[kn], ib, ia);
      }
    }
  }

  // Over-shoulder athletic magnetic straps snapped directly onto Kira's smooth trapezius/clavicle triangles!
  const snapStrap = buildStrapSkinSnapper(bodyGeomMm, bodySkinIndex, bodySkinWeight, 1245, 1385);
  const chestBone = boneMap.chest ?? 4;
  for (const sgn of [-1, 1] as const) {
    const clavBone = boneMap[`clavicle_${sgn < 0 ? 'L' : 'R'}`] ?? chestBone;
    // Smooth strap centerline from front scoop -> over clavicle/trapezius -> contoured racerback!
    const anchors: Array<{ y: number; z: number; xMid: number; halfW: number }> = [
      { y: 1278, z: 96, xMid: 78, halfW: 11.0 },
      { y: 1304, z: 80, xMid: 82, halfW: 10.6 },
      { y: 1330, z: 54, xMid: 86, halfW: 10.2 },
      { y: 1352, z: 20, xMid: 86, halfW: 10.0 },
      { y: 1356, z: -12, xMid: 82, halfW: 10.0 },
      { y: 1344, z: -48, xMid: 72, halfW: 10.2 },
      { y: 1318, z: -76, xMid: 56, halfW: 11.0 },
      { y: 1284, z: -90, xMid: 42, halfW: 12.2 },
    ];

    const rings: Array<{ outL: number; outM: number; outR: number; inL: number; inR: number }> = [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const sL = snapStrap(sgn * (a.xMid - a.halfW), a.y, a.z, clavBone);
      const sM = snapStrap(sgn * a.xMid, a.y, a.z, clavBone);
      const sR = snapStrap(sgn * (a.xMid + a.halfW), a.y, a.z, clavBone);

      const liftOut = 3.8;
      const liftIn = 1.0;
      const pL: Vec3 = vAdd(sL.p, vScale(sL.n, liftOut));
      const pM: Vec3 = vAdd(sM.p, vScale(sM.n, liftOut + 0.8));
      const pR: Vec3 = vAdd(sR.p, vScale(sR.n, liftOut));
      const piL: Vec3 = vAdd(sL.p, vScale(sL.n, liftIn));
      const piR: Vec3 = vAdd(sR.p, vScale(sR.n, liftIn));

      const strapCol = mixRgb(colBase, colLit, smoothstep(0.1, 0.9, sM.n[1]) * 0.35);
      const outL = b.pushVert(pL, sL.n, colBand, dogSeam, zoneCol, 0.92, sL.sk.idx, sL.sk.w);
      const outM = b.pushVert(pM, sM.n, strapCol, dogMain, zoneCol, 0.96, sM.sk.idx, sM.sk.w);
      const outR = b.pushVert(pR, sR.n, colBand, dogSeam, zoneCol, 0.92, sR.sk.idx, sR.sk.w);
      const inL = b.pushVert(piL, sL.n, colSeam, dogSeam, zoneCol, 0.82, sL.sk.idx, sL.sk.w);
      const inR = b.pushVert(piR, sR.n, colSeam, dogSeam, zoneCol, 0.82, sR.sk.idx, sR.sk.w);
      rings.push({ outL, outM, outR, inL, inR });
    }

    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i];
      const r1 = rings[i + 1];
      if (sgn > 0) {
        b.pushQuad(r0.outL, r0.outM, r1.outM, r1.outL);
        b.pushQuad(r0.outM, r0.outR, r1.outR, r1.outM);
        b.pushQuad(r0.inL, r0.outL, r1.outL, r1.inL);
        b.pushQuad(r0.outR, r0.inR, r1.inR, r1.outR);
      } else {
        b.pushQuad(r0.outM, r0.outL, r1.outL, r1.outM);
        b.pushQuad(r0.outR, r0.outM, r1.outM, r1.outR);
        b.pushQuad(r0.outL, r0.inL, r1.inL, r1.outL);
        b.pushQuad(r0.inR, r0.outR, r1.outR, r1.inR);
      }
    }
  }

  return b.compile('gymTop', 0.80, 0.03);
}

// ============================================================================
// 3. HIGH-WAIST ATHLETIC GYM SHORTS (`shorts de academia` — Barycentric Fit)
// ============================================================================
export function buildKiraMagneticGymShorts(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIndex: Uint16Array,
  bodySkinWeight: Float32Array,
): CompiledAccessoryLayer {
  const b = createClothBuilder();
  const P = KIRA_OUTFIT_PALETTE;
  const colBase = hexLin(P.shortsBase);
  const colLit = hexLin(P.shortsLit);
  const colShade = hexLin(P.shortsShade);
  const colSeam = hexLin(P.shortsSeam);
  const colAccent = hexLin(P.shortsAccent);
  const zoneCol = hexLin('#6366f1');
  const dogMain: RgbLin = [0.24, 0.26, 0.30];
  const dogSeam: RgbLin = [0.07, 0.08, 0.11];

  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grp = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex();
  if (!idxAttr) return b.compile('sweatpants', 0.82, 0.02);

  // Contoured high-waist athletic shorts (waist Y=1052 -> mid-upper thigh Y=676..692)
  const topYOf = (x: number, z: number) => {
    const front = smoothstep(-25, 35, z);
    const vDip = (1 - smoothstep(0, 95, Math.abs(x))) * 10.0 * front;
    return 1054.0 - vDip;
  };
  const botYOf = (x: number) => {
    // Graceful athletic leg-hem curve (slightly higher on inner thigh, crisp mid-thigh outer cuff!)
    const innerLift = (1 - smoothstep(18, 92, Math.abs(x))) * 16.0;
    return 676.0 + innerLift;
  };

  const displaceShorts = (v: ClipVert): { p: Vec3; n: Vec3; col: RgbLin; ao: number; isSeam: boolean } => {
    const ax = Math.abs(v.x);
    const topY = topYOf(v.x, v.z);
    const botY = botYOf(v.x);
    const bandT = smoothstep(topY - 26, topY - 4, v.y);
    const accentPipe = Math.exp(-Math.pow((v.y - (topY - 26)) / 2.2, 2));
    const cuffT = 1 - smoothstep(botY, botY + 14, v.y);
    const sideStripe =
      Math.exp(-Math.pow((v.z - sampleKiraSideProfile90(v.y).zCenter) / 9.0, 2)) *
      smoothstep(86, 128, ax) *
      (1 - bandT);

    // Smooth fitted athletic compression thickness safely clamped off X=0 inner-thigh midline!
    let thick = 3.2 + bandT * 1.1 + cuffT * 0.7;
    const innerMidMask = (1 - smoothstep(10, 34, ax)) * (1 - smoothstep(835, 875, v.y));
    const safePushX = innerMidMask > 0.05 ? Math.max(0, ax - 2.0) : thick;
    const dx = Math.abs(v.nx * thick) > safePushX && v.x * v.nx < 0 ? Math.sign(v.nx) * safePushX : v.nx * thick;

    // Gentle intergluteal cleft smoothing so shorts look like real stretched athletic fabric
    const gluteBridge =
      (1 - smoothstep(12, 46, ax)) *
      smoothstep(855, 920, v.y) *
      (1 - smoothstep(945, 990, v.y)) *
      smoothstep(-50, -110, v.z) *
      6.0;

    const px = v.x + dx;
    const py = v.y + v.ny * (thick * 0.45);
    const pz = v.z + v.nz * thick - gluteBridge;

    let col = mixRgb(colBase, colLit, smoothstep(0.1, 0.85, v.ny * 0.5 + v.nz * 0.5) * 0.35);
    if (v.nz < -0.25) col = mixRgb(col, colShade, smoothstep(-0.25, -0.9, v.nz) * 0.25);
    if (bandT > 0.1) col = mixRgb(col, colShade, bandT * 0.35);
    if (accentPipe > 0.06) col = mixRgb(col, colAccent, accentPipe * 0.85);
    if (sideStripe > 0.15) col = mixRgb(col, colAccent, sideStripe * 0.42);
    if (v.edgeTag > 0) col = mixRgb(col, colSeam, 0.42);

    const ao = clamp(0.95 + v.ny * 0.03 - bandT * 0.04 - cuffT * 0.04, 0.80, 1.0);
    return { p: [px, py, pz], n: [v.nx, v.ny, v.nz], col, ao, isSeam: v.edgeTag > 0 || accentPipe > 0.4 };
  };

  for (let t = 0; t < idxAttr.count; t += 3) {
    const i0 = idxAttr.getX(t);
    const i1 = idxAttr.getX(t + 1);
    const i2 = idxAttr.getX(t + 2);
    const g0 = grp ? grp.getX(i0) : 1;
    const g1 = grp ? grp.getX(i1) : 1;
    const g2 = grp ? grp.getX(i2) : 1;
    if ((g0 !== 1 && g0 !== 4) && (g1 !== 1 && g1 !== 4) && (g2 !== 1 && g2 !== 4)) continue;

    const y0 = pos.getY(i0), y1 = pos.getY(i1), y2 = pos.getY(i2);
    if (Math.max(y0, y1, y2) < 670 || Math.min(y0, y1, y2) > 1062) continue;

    const mkV = (vi: number, w0: number, w1: number, w2: number): ClipVert => ({
      x: pos.getX(vi),
      y: pos.getY(vi),
      z: pos.getZ(vi),
      nx: norm.getX(vi),
      ny: norm.getY(vi),
      nz: norm.getZ(vi),
      w0, w1, w2,
      edgeTag: 0,
    });

    let poly: ClipVert[] = [mkV(i0, 1, 0, 0), mkV(i1, 0, 1, 0), mkV(i2, 0, 0, 1)];
    poly = clipPolyMagnetic(poly, (v) => v.y - botYOf(v.x), 2);
    if (poly.length < 3) continue;
    poly = clipPolyMagnetic(poly, (v) => topYOf(v.x, v.z) - v.y, 1);
    if (poly.length < 3) continue;

    const vertsIdx: number[] = [];
    const dispList = poly.map((v) => {
      const d = displaceShorts(v);
      const sk = blendTriSkinWeights(i0, i1, i2, v.w0, v.w1, v.w2, bodySkinIndex, bodySkinWeight);
      vertsIdx.push(b.pushVert(d.p, d.n, d.col, d.isSeam ? dogSeam : dogMain, zoneCol, d.ao, sk.idx, sk.w));
      return { v, d, sk };
    });

    for (let k = 1; k < vertsIdx.length - 1; k++) {
      b.pushTri(vertsIdx[0], vertsIdx[k], vertsIdx[k + 1]);
    }

    // 3D Rolled hem bevel lips at high waist & thigh cuffs
    for (let k = 0; k < poly.length; k++) {
      const kn = (k + 1) % poly.length;
      const aRec = dispList[k];
      const bRec = dispList[kn];
      if (aRec.v.edgeTag > 0 && bRec.v.edgeTag > 0 && aRec.v.edgeTag === bRec.v.edgeTag) {
        const inset = 2.6;
        const aIn: Vec3 = [aRec.d.p[0] - aRec.d.n[0] * inset, aRec.d.p[1] - aRec.d.n[1] * inset, aRec.d.p[2] - aRec.d.n[2] * inset];
        const bIn: Vec3 = [bRec.d.p[0] - bRec.d.n[0] * inset, bRec.d.p[1] - bRec.d.n[1] * inset, bRec.d.p[2] - bRec.d.n[2] * inset];
        const ia = b.pushVert(aIn, aRec.d.n, colSeam, dogSeam, zoneCol, 0.80, aRec.sk.idx, aRec.sk.w);
        const ib = b.pushVert(bIn, bRec.d.n, colSeam, dogSeam, zoneCol, 0.80, bRec.sk.idx, bRec.sk.w);
        b.pushQuad(vertsIdx[k], vertsIdx[kn], ib, ia);
      }
    }
  }

  return b.compile('sweatpants', 0.82, 0.02);
}

// ============================================================================
// 4. BAREFOOT EMPTY LAYER (`descalça` — 100% Bare Sculpted Feet + U-Nails!)
// ============================================================================
export function buildKiraBarefootEmptyLayer(): CompiledAccessoryLayer {
  const b = createClothBuilder();
  return b.compile('flipFlops', 0.75, 0.0);
}

// ============================================================================
// 5. SHORT ATHLETIC LAYERED BOB / CROP HAIR (`cabelo curto` — 3D Sculpted Locks)
// ============================================================================
export function buildKiraShortHair3D(
  headGeomMm: THREE.BufferGeometry,
  _headSkinIndex: Uint16Array,
  _headSkinWeight: Float32Array,
  boneMap: Record<string, number>,
): CompiledAccessoryLayer {
  const b = createClothBuilder();
  const P = KIRA_OUTFIT_PALETTE;
  const colRoot = hexLin(P.hairRoot);
  const colDeep = hexLin(P.hairDeep);
  const colBase = hexLin(P.hairBase);
  const colLit = hexLin(P.hairLit);
  const colHalo = hexLin(P.hairHalo);
  const zoneCol = hexLin('#b45309');
  const dogMain: RgbLin = [0.24, 0.18, 0.16];
  const dogDark: RgbLin = [0.09, 0.06, 0.05];

  const headBone = boneMap.head ?? 6;
  const headSk: { idx: [number, number, number, number]; w: [number, number, number, number] } = {
    idx: [headBone, 0, 0, 0],
    w: [1, 0, 0, 0],
  };

  // Pre-collect upper-head triangles for fast exact Möller-Trumbore conformal cranial projection
  const pos = headGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = headGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const idxAttr = headGeomMm.getIndex();
  const headCenter: Vec3 = [0, 1580, -14];

  interface HeadTri {
    ax: number; ay: number; az: number;
    e1x: number; e1y: number; e1z: number;
    e2x: number; e2y: number; e2z: number;
    n0x: number; n0y: number; n0z: number;
    n1x: number; n1y: number; n1z: number;
    n2x: number; n2y: number; n2z: number;
  }
  const cranialTris: HeadTri[] = [];
  if (idxAttr) {
    for (let t = 0; t < idxAttr.count; t += 3) {
      const i0 = idxAttr.getX(t);
      const i1 = idxAttr.getX(t + 1);
      const i2 = idxAttr.getX(t + 2);
      const yMax = Math.max(pos.getY(i0), pos.getY(i1), pos.getY(i2));
      if (yMax < 1455) continue;
      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
      cranialTris.push({
        ax, ay, az,
        e1x: bx - ax, e1y: by - ay, e1z: bz - az,
        e2x: cx - ax, e2y: cy - ay, e2z: cz - az,
        n0x: norm.getX(i0), n0y: norm.getY(i0), n0z: norm.getZ(i0),
        n1x: norm.getX(i1), n1y: norm.getY(i1), n1z: norm.getZ(i1),
        n2x: norm.getX(i2), n2y: norm.getY(i2), n2z: norm.getZ(i2),
      });
    }
  }

  // Exact ray projection from cranial center onto Kira's actual head surface (ZERO sawtooth clipping!)
  const projectOntoCranium = (targetPt: Vec3, liftMm: number): { p: Vec3; n: Vec3 } => {
    const dir = vNorm(vSub(targetPt, headCenter));
    const dx = dir[0], dy = dir[1], dz = dir[2];
    const ox = headCenter[0], oy = headCenter[1], oz = headCenter[2];
    let bestT = -1;
    let bestN: Vec3 = dir;

    for (let i = 0; i < cranialTris.length; i++) {
      const tr = cranialTris[i];
      // h = cross(dir, e2)
      const hx = dy * tr.e2z - dz * tr.e2y;
      const hy = dz * tr.e2x - dx * tr.e2z;
      const hz = dx * tr.e2y - dy * tr.e2x;
      const a = tr.e1x * hx + tr.e1y * hy + tr.e1z * hz;
      if (a > -1e-6 && a < 1e-6) continue;
      const f = 1 / a;
      const sx = ox - tr.ax, sy = oy - tr.ay, sz = oz - tr.az;
      const u = f * (sx * hx + sy * hy + sz * hz);
      if (u < -0.002 || u > 1.002) continue;
      const qx = sy * tr.e1z - sz * tr.e1y;
      const qy = sz * tr.e1x - sx * tr.e1z;
      const qz = sx * tr.e1y - sy * tr.e1x;
      const v = f * (dx * qx + dy * qy + dz * qz);
      if (v < -0.002 || u + v > 1.002) continue;
      const tHit = f * (tr.e2x * qx + tr.e2y * qy + tr.e2z * qz);
      if (tHit > 45 && tHit < 145 && tHit > bestT) {
        bestT = tHit;
        const w0 = 1 - u - v;
        bestN = vNorm([
          tr.n0x * w0 + tr.n1x * u + tr.n2x * v,
          tr.n0y * w0 + tr.n1y * u + tr.n2y * v,
          tr.n0z * w0 + tr.n1z * u + tr.n2z * v,
        ]);
      }
    }

    if (bestT > 0) {
      const hitP: Vec3 = [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT];
      const outDir = vNorm(vAdd(vScale(bestN, 0.72), vScale(dir, 0.28)));
      return { p: vAdd(hitP, vScale(outDir, liftMm)), n: outDir };
    }
    return { p: vAdd(targetPt, vScale(dir, liftMm)), n: dir };
  };

  // A. SMOOTH CONFORMAL SCULPTED BOB SHELL (Chaikin-smoothed hairline arching cleanly OVER & BEHIND connected ears!)
  // Ordered CCW when viewed from above (front -> right temple -> above right ear -> behind right ear -> nape -> left -> front)
  const hairlineControlRaw: Vec3[] = [
    [0, 1614, 96],      // Center forehead hairline
    [36, 1612, 88],     // Right brow arch hairline
    [66, 1602, 62],     // Right front temple
    [82, 1586, 26],     // Right pre-auricular arch (above & in front of ear)
    [84, 1584, -10],    // Right supra-auricular arch (strictly ABOVE connected ear!)
    [82, 1570, -44],    // Right retro-auricular drop (cleanly BEHIND connected ear!)
    [72, 1522, -62],    // Right lower mastoid bob line
    [46, 1486, -74],    // Right nape taper
    [0, 1474, -78],     // Center nape hem
    [-46, 1486, -74],   // Left nape taper
    [-72, 1522, -62],   // Left lower mastoid bob line
    [-82, 1570, -44],   // Left retro-auricular drop (cleanly BEHIND connected ear!)
    [-84, 1584, -10],   // Left supra-auricular arch (strictly ABOVE connected ear!)
    [-82, 1586, 26],    // Left pre-auricular arch
    [-66, 1602, 62],    // Left front temple
    [-36, 1612, 88],    // Left brow arch hairline
  ];

  // Two passes of closed Chaikin corner-cutting for a silky, razor-smooth hairline curve (64 smooth stations!)
  const chaikinClosed = (pts: Vec3[]): Vec3[] => {
    const out: Vec3[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const c = pts[(i + 1) % n];
      out.push(vLerp(a, c, 0.25));
      out.push(vLerp(a, c, 0.75));
    }
    return out;
  };
  const hairlineLoop = chaikinClosed(chaikinClosed(hairlineControlRaw));
  const crownApexCtrl: Vec3 = [-16, 1692, 6];
  const crownApexHit = projectOntoCranium(crownApexCtrl, 7.6);
  const crownCenterV = b.pushVert(
    crownApexHit.p,
    [0, 1, 0],
    mixRgb(colRoot, colBase, 0.58),
    dogMain,
    zoneCol,
    0.92,
    headSk.idx,
    headSk.w,
  );

  // Build 8 smooth concentric sculpted contours from crown apex down to the rolled hairline hem
  const ringTValues = [0.16, 0.34, 0.52, 0.68, 0.82, 0.93, 1.0, 1.0];
  const ringLifts = [8.2, 8.8, 9.0, 8.4, 7.2, 5.4, 3.8, 1.0]; // Last ring tucks gently inward to skull for solid hem!
  const shellRings: number[][] = [];
  const nPerim = hairlineLoop.length;

  for (let r = 0; r < ringTValues.length; r++) {
    const tv = ringTValues[r];
    const baseLift = ringLifts[r];
    const isTuck = r === ringTValues.length - 1;
    const ringIds: number[] = [];

    for (let i = 0; i < nPerim; i++) {
      const hPt = hairlineLoop[i];
      // Slerp-like radial blend over the dome from crown apex toward hairline
      const dCrown = vNorm(vSub(crownApexCtrl, headCenter));
      const dEdge = vNorm(vSub(hPt, headCenter));
      const dMix = vNorm(vLerp(dCrown, dEdge, tv));
      const targetRayPt = vAdd(headCenter, vScale(dMix, 108));

      // Extra plush bob volume over the back/occiput (`z < -10`), sleeker at forehead hairline
      const backVolume = smoothstep(-5, -75, hPt[2]) * smoothstep(0.15, 0.85, tv) * (isTuck ? 0.5 : 4.2);
      const liftMm = baseLift + backVolume;
      const proj = projectOntoCranium(targetRayPt, liftMm);

      // Painterly stylized hair gradient + soft crown glossy halo
      const halo = Math.exp(-Math.pow((tv - 0.38) / 0.16, 2));
      const rootDark = (1 - smoothstep(0.0, 0.25, tv)) * 0.42;
      const lowerShade = smoothstep(0.75, 1.0, tv) * 0.32;
      let col = mixRgb(colBase, colRoot, rootDark + (isTuck ? 0.45 : lowerShade));
      col = mixRgb(col, colLit, halo * 0.48);
      col = mixRgb(col, colHalo, halo * 0.28);

      const nOut = isTuck ? vScale(proj.n, -0.5) : proj.n;
      const ao = isTuck ? 0.72 : clamp(0.90 + halo * 0.08 - lowerShade * 0.10, 0.80, 1.0);
      ringIds.push(b.pushVert(proj.p, vNorm(nOut), col, isTuck ? dogDark : dogMain, zoneCol, ao, headSk.idx, headSk.w));
    }
    shellRings.push(ringIds);
  }

  // Stitch crown fan + concentric smooth quads (strictly outward-facing CCW winding!)
  for (let i = 0; i < nPerim; i++) {
    const ni = (i + 1) % nPerim;
    b.pushTri(crownCenterV, shellRings[0][i], shellRings[0][ni]);
  }
  for (let r = 0; r < shellRings.length - 1; r++) {
    const rA = shellRings[r];
    const rB = shellRings[r + 1];
    for (let i = 0; i < nPerim; i++) {
      const ni = (i + 1) % nPerim;
      b.pushQuad(rA[ni], rA[i], rB[i], rB[ni]);
    }
  }

  // B. LUSH 6-POINT ARCHED SOFT-FEATHERED BOB LOCKS (Broad overlapping painterly ribbons, ZERO needle spikes!)
  const addSculptedHairLock = (
    ctrlPts: Vec3[],
    baseHalfW: number,
    baseThick: number,
    opts?: { tipTaper?: number; sheenOffset?: number; rootDark?: number; tipExtend?: number },
  ) => {
    if (ctrlPts.length < 3) return;
    const tipTaper = opts?.tipTaper ?? 0.30;
    const sheenOff = opts?.sheenOffset ?? 0.36;
    const rootDark = opts?.rootDark ?? 0.40;
    const tipExtend = opts?.tipExtend ?? 0.28;

    // Double Chaikin smoothing along spine for fluid curved strands
    const refineOpen = (pts: Vec3[]): Vec3[] => {
      const out: Vec3[] = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        out.push(vLerp(pts[i], pts[i + 1], 0.25));
        out.push(vLerp(pts[i], pts[i + 1], 0.75));
      }
      out.push(pts[pts.length - 1]);
      return out;
    };
    const spine = refineOpen(ctrlPts);

    const rings: Array<[number, number, number, number, number, number]> = [];
    const nS = spine.length;
    for (let i = 0; i < nS; i++) {
      const t = i / (nS - 1);
      const p = spine[i];
      const tang = vNorm(
        i === 0
          ? vSub(spine[1], spine[0])
          : i === nS - 1
            ? vSub(spine[nS - 1], spine[nS - 2])
            : vSub(spine[i + 1], spine[i - 1]),
      );
      const radOut = vNorm(vSub(p, headCenter));
      const outN = vNorm(vSub(radOut, vScale(tang, vDot(radOut, tang))));
      const sideU = vNorm(vCross(tang, outN));

      // Smooth polynomial fullness (wide & lush through mid-length, soft rounded taper at tip — ZERO trig, ZERO needles!)
      const belly = 0.84 + 0.22 * (4 * t * (1 - t));
      const wScale = (1 - Math.pow(t, 2.2) * (1 - tipTaper)) * belly;
      const tScale = 1 - Math.pow(t, 1.8) * (1 - tipTaper * 0.75);
      const hw = baseHalfW * wScale;
      const ht = baseThick * tScale;

      // 6-point softly arched ribbon cross-section: [crestMid, crestRight, edgeRight, underMid, edgeLeft, crestLeft]
      const pMid: Vec3 = vAdd(p, vScale(outN, ht));
      const pCR: Vec3 = vAdd(vAdd(p, vScale(sideU, hw * 0.56)), vScale(outN, ht * 0.72));
      const pER: Vec3 = vAdd(vAdd(p, vScale(sideU, hw)), vScale(outN, -ht * 0.12));
      const pIn: Vec3 = vAdd(p, vScale(outN, -ht * 0.58));
      const pEL: Vec3 = vAdd(vAdd(p, vScale(sideU, -hw)), vScale(outN, -ht * 0.12));
      const pCL: Vec3 = vAdd(vAdd(p, vScale(sideU, -hw * 0.56)), vScale(outN, ht * 0.72));

      const nMid = outN;
      const nCR = vNorm(vAdd(vScale(outN, 0.84), vScale(sideU, 0.54)));
      const nER = vNorm(vAdd(vScale(sideU, 0.90), vScale(outN, 0.22)));
      const nIn = vScale(outN, -1);
      const nEL = vNorm(vAdd(vScale(sideU, -0.90), vScale(outN, 0.22)));
      const nCL = vNorm(vAdd(vScale(outN, 0.84), vScale(sideU, -0.54)));

      // Rich painterly auburn-espresso hair gradient + glossy crown halo band
      const haloBand = Math.exp(-Math.pow((t - sheenOff) / 0.16, 2));
      const rootMix = (1 - smoothstep(0.0, 0.24, t)) * rootDark;
      const tipWarm = smoothstep(0.55, 1.0, t) * 0.28;

      let cCrest = mixRgb(colBase, colRoot, rootMix);
      cCrest = mixRgb(cCrest, colLit, tipWarm + haloBand * 0.52);
      cCrest = mixRgb(cCrest, colHalo, haloBand * 0.38);
      const cShoulder = mixRgb(colDeep, cCrest, 0.78);
      const cSide = mixRgb(colDeep, cCrest, 0.52);
      const cUnder = colRoot;

      const aoOuter = clamp(0.92 + haloBand * 0.08 - rootMix * 0.08, 0.80, 1.0);
      rings.push([
        b.pushVert(pMid, nMid, cCrest, dogMain, zoneCol, aoOuter, headSk.idx, headSk.w),
        b.pushVert(pCR, nCR, cShoulder, dogMain, zoneCol, aoOuter * 0.97, headSk.idx, headSk.w),
        b.pushVert(pER, nER, cSide, dogDark, zoneCol, 0.88, headSk.idx, headSk.w),
        b.pushVert(pIn, nIn, cUnder, dogDark, zoneCol, 0.76, headSk.idx, headSk.w),
        b.pushVert(pEL, nEL, cSide, dogDark, zoneCol, 0.88, headSk.idx, headSk.w),
        b.pushVert(pCL, nCL, cShoulder, dogMain, zoneCol, aoOuter * 0.97, headSk.idx, headSk.w),
      ]);
    }

    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i];
      const c = rings[i + 1];
      for (let k = 0; k < 6; k++) {
        const nk = (k + 1) % 6;
        b.pushQuad(a[k], a[nk], c[nk], c[k]);
      }
    }
    // Soft feathered rounded tip cap (NOT a sharp needle spike!)
    const lastR = rings[rings.length - 1];
    const lastP = spine[nS - 1];
    const tipDir = vNorm(vSub(spine[nS - 1], spine[nS - 2]));
    const tipPt: Vec3 = vAdd(lastP, vScale(tipDir, baseHalfW * tipExtend));
    const tipCol = mixRgb(colBase, colLit, 0.42);
    const tipV = b.pushVert(tipPt, tipDir, tipCol, dogMain, zoneCol, 0.94, headSk.idx, headSk.w);
    for (let k = 0; k < 6; k++) {
      const nk = (k + 1) % 6;
      b.pushTri(lastR[k], lastR[nk], tipV);
    }
  };

  // 1. SIDE-PARTED SILKY SWEPT BANGS (part at X = -24 mm, sweeping cleanly ABOVE eyes `Y >= 1572` -> right temple!)
  addSculptedHairLock(
    [[-24, 1692, 34], [2, 1666, 84], [32, 1630, 96], [62, 1594, 80], [82, 1564, 50]],
    17.5, 6.2, { sheenOffset: 0.34, tipTaper: 0.24 },
  );
  addSculptedHairLock(
    [[-20, 1695, 22], [14, 1668, 78], [48, 1632, 86], [76, 1596, 66], [86, 1566, 36]],
    17.0, 6.0, { sheenOffset: 0.36, tipTaper: 0.28 },
  );
  addSculptedHairLock(
    [[-28, 1688, 44], [-8, 1656, 94], [18, 1622, 102], [44, 1592, 92]],
    14.0, 5.2, { tipTaper: 0.20, sheenOffset: 0.38 },
  );
  // Left temple soft side-sweep framing cheek cleanly IN FRONT of left connected ear (`Z >= 28`!)
  addSculptedHairLock(
    [[-26, 1690, 32], [-56, 1654, 68], [-78, 1612, 64], [-86, 1574, 42], [-80, 1542, 32]],
    15.5, 5.6, { sheenOffset: 0.36, tipTaper: 0.24 },
  );
  addSculptedHairLock(
    [[-24, 1694, 18], [-64, 1654, 52], [-84, 1610, 44], [-85, 1582, 28]],
    15.0, 5.4, { sheenOffset: 0.38, tipTaper: 0.30 },
  );

  // 2. CROWN & SUPRA-AURICULAR TUCKED BOB SIDES (arching smoothly ABOVE & BEHIND both connected ears!)
  const sideLocks: Array<{ xTop: number; zTop: number; xMid: number; yMid: number; zMid: number; xTip: number; yTip: number; zTip: number; w: number }> = [
    // Right side: pre-ear temple sweep + smooth tuck above & behind right ear
    { xTop: 12, zTop: 14, xMid: 88, yMid: 1628, zMid: 34, xTip: 84, yTip: 1582, zTip: 28, w: 16.5 },
    { xTop: 18, zTop: -2, xMid: 94, yMid: 1624, zMid: -6, xTip: 88, yTip: 1586, zTip: -44, w: 17.5 },
    { xTop: 22, zTop: -20, xMid: 94, yMid: 1606, zMid: -46, xTip: 80, yTip: 1516, zTip: -56, w: 19.0 },
    { xTop: 20, zTop: -38, xMid: 88, yMid: 1584, zMid: -68, xTip: 68, yTip: 1488, zTip: -68, w: 19.5 },
    // Left side: smooth tuck above & behind left ear
    { xTop: -22, zTop: 2, xMid: -94, yMid: 1624, zMid: -6, xTip: -88, yTip: 1586, zTip: -44, w: 17.5 },
    { xTop: -24, zTop: -18, xMid: -94, yMid: 1606, zMid: -46, xTip: -80, yTip: 1516, zTip: -56, w: 19.0 },
    { xTop: -22, zTop: -36, xMid: -88, yMid: 1584, zMid: -68, xTip: -68, yTip: 1488, zTip: -68, w: 19.5 },
  ];
  for (const lk of sideLocks) {
    addSculptedHairLock(
      [
        [lk.xTop, 1696, lk.zTop],
        [lerp(lk.xTop, lk.xMid, 0.56), 1672, lerp(lk.zTop, lk.zMid, 0.55)],
        [lk.xMid, lk.yMid, lk.zMid],
        [lerp(lk.xMid, lk.xTip, 0.55), lerp(lk.yMid, lk.yTip, 0.52), lerp(lk.zMid, lk.zTip, 0.55)],
        [lk.xTip, lk.yTip, lk.zTip],
      ],
      lk.w,
      6.8,
      { sheenOffset: 0.34, tipTaper: 0.32 },
    );
  }

  // 3. LUSH OVERLAPPING STACKED SHORT-BOB BACK (9 wide curved overlapping curtains curving gently inward at nape!)
  const backAngles = [-0.68, -0.51, -0.34, -0.17, 0.0, 0.17, 0.34, 0.51, 0.68];
  for (let i = 0; i < backAngles.length; i++) {
    const a = backAngles[i];
    const absA = Math.abs(a);
    const xCrown = a * 38;
    const xOcc = a * 96;
    const xNape = a * 64;
    const zOcc = -112 + absA * 44;
    const zNape = -84 + absA * 30;
    const yTip = 1468 + absA * 22;
    // Main plush curved-inward bob curtain
    addSculptedHairLock(
      [
        [xCrown, 1696, -16 + absA * 10],
        [xCrown * 1.48, 1670, -72 + absA * 24],
        [xOcc, 1598, zOcc],
        [lerp(xOcc, xNape, 0.56), 1530, lerp(zOcc, zNape, 0.54) - 4],
        [xNape, yTip, zNape + 8],
      ],
      20.5,
      7.4,
      { sheenOffset: 0.36, tipTaper: 0.36, tipExtend: 0.22 },
    );
    // Upper soft layered crown-bob dimension
    if (i % 2 === 0) {
      addSculptedHairLock(
        [
          [xCrown * 0.85, 1698, -6 + absA * 8],
          [xCrown * 1.38, 1674, -64 + absA * 20],
          [xOcc * 0.98, 1612, zOcc - 5],
          [xOcc * 0.88, 1548, zOcc + 6],
        ],
        17.0,
        5.8,
        { sheenOffset: 0.42, tipTaper: 0.32, tipExtend: 0.22 },
      );
    }
  }

  // 4. Sculpted crown parting crest locks for clean glossy silhouette from top & 3/4 views
  addSculptedHairLock(
    [[-22, 1696, 26], [-12, 1700, -8], [-6, 1684, -56], [-8, 1640, -98]],
    17.5, 6.4, { sheenOffset: 0.30, tipTaper: 0.34 },
  );
  addSculptedHairLock(
    [[-20, 1696, 24], [12, 1700, 0], [28, 1680, -48], [34, 1630, -92]],
    17.5, 6.4, { sheenOffset: 0.32, tipTaper: 0.34 },
  );

  return b.compile('blondeHair', 0.62, 0.02);
}

export const _kiraOutfitRefs = [clamp, clamp01, lerp].length;
