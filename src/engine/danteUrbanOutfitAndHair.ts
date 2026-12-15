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
import {
  DANTE_VERTICAL_METRICS,
  sampleDanteLegSpan,
  sampleDanteSideProfile90,
  sampleDanteTorsoHalfW,
} from './danteUrbanBody';
import type { CompiledAccessoryLayer } from './morphoMagneticOutfitAndHair';

/**
 * DANTE URBANO V2 — ORIGINAL MAGNETIC URBAN OUTFIT, 3D SNEAKERS & SWEPT 3D LOCS
 *
 * 100% independent layers built with Showroom Magnetic Barycentric Skinning:
 *  1. Sleeveless Obsidian Street Tank (`gymTop` slot):
 *     - Exact barycentric clipping over torso (`group === 1`) with 1:1 GPU `skinIndex`/`skinWeight`
 *     - Deep obsidian-charcoal ribbed cotton + burnt-amber geometric chest stripe + scoop neck &
 *       muscular armhole cutout exposing Dante's broad deltoids & axilla cleanly in all poses
 *  2. Tapered Olive-Khaki Cargo Shorts (`sweatpants` slot):
 *     - Exact barycentric clipping over pelvis & thighs (`Y = 532..1018 mm`), dark utility belt +
 *       brushed-brass buckle, sculpted 3D lateral cargo pockets with beveled flaps, exposing
 *       athletic knees & calves during walk
 *  3. Sculpted 3D Low-Top Street Sneakers (`flipFlops` slot):
 *     - Chunky off-white midsole, dark tread outsole, obsidian upper, burnt-amber heel counter,
 *       padded collar, raised tongue & 3D crisscross shoelaces (foot + toeBase GPU skinned!)
 *  4. Tapered-Fade Swept 3D Locs / Twists (`blondeHair` slot):
 *     - Tapered buzzed scalp base + 28 sculpted directional curved 3D faceted loc ribbons sweeping
 *       diagonally across the crown & forehead + subtle brushed-gold loc cuffs on accent locks
 */

export const DANTE_OUTFIT_PALETTE = {
  tankBase: '#20252e',
  tankLit: '#323a48',
  tankShade: '#12161c',
  tankTrim: '#d8d4cb',
  amberBase: '#c76428',
  amberLit: '#e38846',
  amberShade: '#8c3f14',
  shortsBase: '#5d634d',
  shortsLit: '#757d62',
  shortsShade: '#3d4132',
  shortsSeam: '#2c3024',
  beltDark: '#1b1e24',
  brassLit: '#e5ba5e',
  brassDark: '#9e7528',
  sneakerUpper: '#232833',
  sneakerLit: '#373f50',
  sneakerMidsole: '#ece8df',
  sneakerOutsole: '#151820',
  sneakerLace: '#f4f1ea',
  hairRoot: '#0f1016',
  hairBase: '#1b1d26',
  hairLit: '#313647',
  hairRim: '#4a526b',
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
      const denom = dNxt - dCur;
      const t = Math.abs(denom) > 1e-8 ? clamp01(-dCur / denom) : 0.5;
      out.push(interpClipVert(cur, nxt, t, newTag));
      out.push(nxt);
    }
  }
  return out;
}

function blendTop4Skin(
  i0: number,
  i1: number,
  i2: number,
  w0: number,
  w1: number,
  w2: number,
  srcIdx: Uint16Array,
  srcW: Float32Array,
): { idx: [number, number, number, number]; w: [number, number, number, number] } {
  const accum = new Map<number, number>();
  const addVert = (vi: number, bary: number) => {
    if (bary <= 1e-5) return;
    const base = vi * 4;
    for (let k = 0; k < 4; k++) {
      const sw = srcW[base + k] * bary;
      if (sw <= 1e-5) continue;
      const bi = srcIdx[base + k];
      accum.set(bi, (accum.get(bi) ?? 0) + sw);
    }
  };
  addVert(i0, w0);
  addVert(i1, w1);
  addVert(i2, w2);

  const pairs = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
  let sum = 0;
  for (let i = 0; i < pairs.length; i++) sum += pairs[i][1];
  const idx: [number, number, number, number] = [0, 0, 0, 0];
  const w: [number, number, number, number] = [1, 0, 0, 0];
  if (sum > 1e-6) {
    for (let i = 0; i < 4; i++) {
      idx[i] = i < pairs.length ? pairs[i][0] : pairs[0][0];
      w[i] = i < pairs.length ? pairs[i][1] / sum : 0;
    }
  }
  return { idx, w };
}

class SculptAccBuilder {
  pos: number[] = [];
  col: number[] = [];
  dog: number[] = [];
  zone: number[] = [];
  ao: number[] = [];
  skinIdx: number[] = [];
  skinW: number[] = [];
  idx: number[] = [];

  addVertex(
    p: Vec3,
    rgb: RgbLin,
    dogRgb: RgbLin,
    zoneRgb: RgbLin,
    aoVal: number,
    sIdx: [number, number, number, number],
    sW: [number, number, number, number],
  ): number {
    const id = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.col.push(rgb[0], rgb[1], rgb[2]);
    this.dog.push(dogRgb[0], dogRgb[1], dogRgb[2]);
    this.zone.push(zoneRgb[0], zoneRgb[1], zoneRgb[2]);
    this.ao.push(aoVal);
    this.skinIdx.push(sIdx[0], sIdx[1], sIdx[2], sIdx[3]);
    this.skinW.push(sW[0], sW[1], sW[2], sW[3]);
    return id;
  }

  addTriOriented(a: number, b: number, c: number, outHint?: Vec3): void {
    const pa: Vec3 = [this.pos[a * 3], this.pos[a * 3 + 1], this.pos[a * 3 + 2]];
    const pb: Vec3 = [this.pos[b * 3], this.pos[b * 3 + 1], this.pos[b * 3 + 2]];
    const pc: Vec3 = [this.pos[c * 3], this.pos[c * 3 + 1], this.pos[c * 3 + 2]];
    const cr = vCross(vSub(pb, pa), vSub(pc, pa));
    if (Math.hypot(cr[0], cr[1], cr[2]) < 1e-6) return;
    if (outHint && vDot(cr, outHint) < 0) {
      this.idx.push(a, c, b);
    } else {
      this.idx.push(a, b, c);
    }
  }

  addQuadOriented(a: number, b: number, c: number, d: number, outHint?: Vec3): void {
    this.addTriOriented(a, b, c, outHint);
    this.addTriOriented(a, c, d, outHint);
  }

  compile(
    groupId: number,
    materialKind: CompiledAccessoryLayer['materialKind'],
    roughness: number,
  ): CompiledAccessoryLayer {
    const vCount = this.pos.length / 3;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(this.pos), 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(this.col), 3));
    geom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(new Float32Array(this.ao), 1));
    geom.setAttribute('aGroupId', new THREE.Float32BufferAttribute(new Float32Array(vCount).fill(groupId), 1));
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(this.skinIdx), 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(this.skinW), 4));
    geom.setIndex(this.idx);
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();

    return {
      geometry: geom,
      dogColors: new Float32Array(this.dog),
      zoneColors: new Float32Array(this.zone),
      roughness,
      metalness: 0.0,
      materialKind,
    };
  }
}

// ============================================================================
// 1. SHOWROOM MAGNETIC SLEEVELESS URBAN STREET TANK (`gymTop` slot)
// ============================================================================
export function buildDanteMagneticStreetTank(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
): CompiledAccessoryLayer {
  const posAttr = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grpAttr = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex()!;

  const b = new SculptAccBuilder();
  const P = DANTE_OUTFIT_PALETTE;
  const tankBase = hexLin(P.tankBase);
  const tankLit = hexLin(P.tankLit);
  const tankShade = hexLin(P.tankShade);
  const tankTrim = hexLin(P.tankTrim);
  const amberBase = hexLin(P.amberBase);
  const amberLit = hexLin(P.amberLit);
  const amberShade = hexLin(P.amberShade);
  const zoneCol = hexLin('#f97316');

  const hemY = 992.0;

  // Athletic scoop-neck collar curve aligned cleanly to Dante's smooth clavicle (Y = 1466 mm)
  const evalNeckCut = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const isFront = smoothstep(-25, 25, v.z);
    const neckFrontY = 1396.0 + smoothstep(0, 78, ax) * 74.0;
    const neckBackY = 1462.0 + smoothstep(0, 70, ax) * 26.0;
    const neckY = lerp(neckBackY, neckFrontY, isFront);
    return neckY - v.y;
  };

  // Sculpted muscular sleeveless armhole cutout hugging clavicle->trapezius cleanly without floating over deltoids
  const evalArmholeCut = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    const isBack = smoothstep(20, -45, v.z);
    const strapOuterX = lerp(138.0, 122.0, isBack) - smoothstep(1342, 1466, v.y) * 16.0;
    const lowerCut = smoothstep(1306, 1366, v.y);
    const maxAllowedX = lerp(228.0, strapOuterX, lowerCut);
    return maxAllowedX - ax;
  };

  const projectTankVert = (v: ClipVert, rimPull = 0): Vec3 => {
    const ax = Math.abs(v.x);
    // Natural tailored drape bridging chest-to-waist without suctioning into belly hollow
    const waistBridge =
      smoothstep(1000, 1135, v.y) *
      (1 - smoothstep(1235, 1340, v.y)) *
      smoothstep(18, 86, v.z);
    const chestClear = smoothstep(1265, 1395, v.y) * 1.4;
    const offMm = (5.2 + waistBridge * 4.8 + chestClear) - rimPull;
    const xPush = ax > 8 ? Math.sign(v.x) * (1.2 + waistBridge * 1.8) : 0;
    return [
      v.x + v.nx * offMm + xPush,
      v.y + v.ny * (offMm * 0.45),
      v.z + v.nz * offMm + waistBridge * 2.5,
    ];
  };

  const shadeTankVert = (v: ClipVert, isRim: boolean): { rgb: RgbLin; dog: RgbLin; ao: number } => {
    const ax = Math.abs(v.x);
    const upLit = smoothstep(-0.2, 0.75, v.ny * 0.65 + v.nz * 0.45);
    let col = mixRgb(tankShade, mixRgb(tankBase, tankLit, upLit), 0.78);

    // Bold geometric burnt-amber chest stripe & V-chevron across front/sides (Y = 1272..1314)
    const chevronShift = smoothstep(0, 145, ax) * 18.0;
    const stripeY = v.y + chevronShift;
    const inAmber = stripeY > 1284.0 && stripeY < 1322.0 && v.z > -38.0;
    const inPiping = Math.abs(stripeY - 1284.0) < 3.6 && v.z > -38.0;
    const inCollarTrim = v.edgeTag === 2 || v.edgeTag === 3;

    if (inAmber) {
      col = mixRgb(amberShade, mixRgb(amberBase, amberLit, upLit), 0.85);
    } else if (inPiping) {
      col = tankTrim;
    }

    // Subtle vertical athletic rib shading
    const ribWave = 0.5 + 0.5 * Math.sin(v.x * 0.34);
    col = mixRgb(col, tankShade, ribWave * 0.08);

    if (isRim || inCollarTrim) {
      col = mixRgb(col, inCollarTrim ? tankTrim : tankShade, inCollarTrim ? 0.28 : 0.42);
    }

    const dogVal = inAmber || inPiping || isRim ? 0.18 : 0.90;
    return {
      rgb: col,
      dog: [dogVal, dogVal * 0.98, dogVal * 0.96],
      ao: isRim ? 0.78 : clamp(0.95 - (1 - upLit) * 0.08, 0.82, 1.0),
    };
  };

  for (let t = 0; t < idxAttr.count; t += 3) {
    const i0 = idxAttr.getX(t);
    const i1 = idxAttr.getX(t + 1);
    const i2 = idxAttr.getX(t + 2);
    if (grpAttr.getX(i0) !== 1 && grpAttr.getX(i1) !== 1 && grpAttr.getX(i2) !== 1) continue;

    const yMax = Math.max(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    const yMin = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    if (yMax < hemY - 2 || yMin > 1515) continue;

    let poly: ClipVert[] = [
      {
        x: posAttr.getX(i0), y: posAttr.getY(i0), z: posAttr.getZ(i0),
        nx: normAttr.getX(i0), ny: normAttr.getY(i0), nz: normAttr.getZ(i0),
        w0: 1, w1: 0, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i1), y: posAttr.getY(i1), z: posAttr.getZ(i1),
        nx: normAttr.getX(i1), ny: normAttr.getY(i1), nz: normAttr.getZ(i1),
        w0: 0, w1: 1, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i2), y: posAttr.getY(i2), z: posAttr.getZ(i2),
        nx: normAttr.getX(i2), ny: normAttr.getY(i2), nz: normAttr.getZ(i2),
        w0: 0, w1: 0, w2: 1, edgeTag: 0,
      },
    ];

    poly = clipPolyMagnetic(poly, (v) => v.y - hemY, 1);
    poly = clipPolyMagnetic(poly, evalNeckCut, 2);
    poly = clipPolyMagnetic(poly, evalArmholeCut, 3);
    if (poly.length < 3) continue;

    const vIds: number[] = [];
    const rimIds: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const cv = poly[k];
      const pOut = projectTankVert(cv, 0);
      const sh = shadeTankVert(cv, false);
      const sk = blendTop4Skin(i0, i1, i2, cv.w0, cv.w1, cv.w2, bodySkinIdx, bodySkinW);
      vIds.push(b.addVertex(pOut, sh.rgb, sh.dog, zoneCol, sh.ao, sk.idx, sk.w));
      if (cv.edgeTag > 0) {
        const pIn = projectTankVert(cv, 3.8);
        const shR = shadeTankVert(cv, true);
        rimIds.push(b.addVertex(pIn, shR.rgb, shR.dog, zoneCol, shR.ao, sk.idx, sk.w));
      } else {
        rimIds.push(-1);
      }
    }

    for (let k = 1; k < vIds.length - 1; k++) {
      b.idx.push(vIds[0], vIds[k], vIds[k + 1]);
    }
    // 3D folded rim thickness along hem, collar & armholes
    for (let k = 0; k < poly.length; k++) {
      const kn = (k + 1) % poly.length;
      if (poly[k].edgeTag > 0 && poly[kn].edgeTag > 0 && poly[k].edgeTag === poly[kn].edgeTag) {
        b.idx.push(vIds[k], rimIds[k], rimIds[kn]);
        b.idx.push(vIds[k], rimIds[kn], vIds[kn]);
      }
    }
  }

  return b.compile(1, 'gymTop', 0.90);
}

// ============================================================================
// 2. SHOWROOM MAGNETIC TAPERED CARGO SHORTS (`sweatpants` slot)
// ============================================================================
export function buildDanteMagneticCargoShorts(
  bodyGeomMm: THREE.BufferGeometry,
  bodySkinIdx: Uint16Array,
  bodySkinW: Float32Array,
  boneIndexByName: Record<string, number>,
): CompiledAccessoryLayer {
  const posAttr = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grpAttr = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex()!;

  const b = new SculptAccBuilder();
  const P = DANTE_OUTFIT_PALETTE;
  const shBase = hexLin(P.shortsBase);
  const shLit = hexLin(P.shortsLit);
  const shShade = hexLin(P.shortsShade);
  const shSeam = hexLin(P.shortsSeam);
  const beltDark = hexLin(P.beltDark);
  const brassLit = hexLin(P.brassLit);
  const brassDark = hexLin(P.brassDark);
  const zoneCol = hexLin('#65a30d');

  const waistY = 1022.0;
  const hemY = 548.0; // clean tailored knee-grazing urban cargo shorts!

  const projectShortsVert = (v: ClipVert, rimPull = 0): Vec3 => {
    const ax = Math.abs(v.x);
    const tLeg = smoothstep(925, 620, v.y);
    const waistTight = smoothstep(968, waistY, v.y);
    let offMm = lerp(7.5 + tLeg * 7.8, 5.2, waistTight) - rimPull;

    // Inner-thigh X=0 safety guard so left & right shorts legs NEVER cross midline
    if (v.y < 916 && ax < 38) {
      const safeOut = Math.max(2.6, Math.min(offMm, ax - 3.5));
      offMm = safeOut;
    }

    const outX = v.x + v.nx * offMm;
    const safeX = v.y < 914 && Math.abs(v.x) > 1.5
      ? Math.sign(v.x) * Math.max(2.5, Math.abs(outX))
      : outX;
    return [safeX, v.y + v.ny * (offMm * 0.25), v.z + v.nz * offMm];
  };

  const shadeShortsVert = (v: ClipVert, isRim: boolean): { rgb: RgbLin; dog: RgbLin; ao: number } => {
    const upLit = smoothstep(-0.2, 0.8, v.ny * 0.55 + v.nz * 0.50);
    const inBelt = v.y > 982.0 && v.y < 1016.0;
    const isHemStitch = v.y < hemY + 14.0;
    const isSideSeam = Math.abs(v.z + 20) < 6.0 && Math.abs(v.x) > 105;

    let col = mixRgb(shShade, mixRgb(shBase, shLit, upLit), 0.80);
    if (inBelt) {
      col = mixRgb(beltDark, shSeam, upLit * 0.22);
    } else if (isHemStitch || isSideSeam) {
      col = mixRgb(col, shSeam, 0.42);
    }
    if (isRim) col = mixRgb(col, shSeam, 0.55);

    const dogVal = inBelt || isHemStitch || isRim ? 0.16 : 0.88;
    return {
      rgb: col,
      dog: [dogVal, dogVal * 0.98, dogVal * 0.95],
      ao: isRim ? 0.74 : clamp(0.95 - (1 - upLit) * 0.10, 0.80, 1.0),
    };
  };

  for (let t = 0; t < idxAttr.count; t += 3) {
    const i0 = idxAttr.getX(t);
    const i1 = idxAttr.getX(t + 1);
    const i2 = idxAttr.getX(t + 2);
    const g0 = grpAttr.getX(i0);
    const g1 = grpAttr.getX(i1);
    const g2 = grpAttr.getX(i2);
    if (g0 !== 1 && g0 !== 4 && g1 !== 1 && g1 !== 4 && g2 !== 1 && g2 !== 4) continue;

    const yMax = Math.max(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    const yMin = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    if (yMax < hemY - 2 || yMin > waistY + 2) continue;

    let poly: ClipVert[] = [
      {
        x: posAttr.getX(i0), y: posAttr.getY(i0), z: posAttr.getZ(i0),
        nx: normAttr.getX(i0), ny: normAttr.getY(i0), nz: normAttr.getZ(i0),
        w0: 1, w1: 0, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i1), y: posAttr.getY(i1), z: posAttr.getZ(i1),
        nx: normAttr.getX(i1), ny: normAttr.getY(i1), nz: normAttr.getZ(i1),
        w0: 0, w1: 1, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i2), y: posAttr.getY(i2), z: posAttr.getZ(i2),
        nx: normAttr.getX(i2), ny: normAttr.getY(i2), nz: normAttr.getZ(i2),
        w0: 0, w1: 0, w2: 1, edgeTag: 0,
      },
    ];

    poly = clipPolyMagnetic(poly, (v) => waistY - v.y, 1);
    poly = clipPolyMagnetic(poly, (v) => v.y - hemY, 2);
    if (poly.length < 3) continue;

    const vIds: number[] = [];
    const rimIds: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const cv = poly[k];
      const pOut = projectShortsVert(cv, 0);
      const sh = shadeShortsVert(cv, false);
      const sk = blendTop4Skin(i0, i1, i2, cv.w0, cv.w1, cv.w2, bodySkinIdx, bodySkinW);
      vIds.push(b.addVertex(pOut, sh.rgb, sh.dog, zoneCol, sh.ao, sk.idx, sk.w));
      if (cv.edgeTag > 0) {
        const pIn = projectShortsVert(cv, 4.5);
        const shR = shadeShortsVert(cv, true);
        rimIds.push(b.addVertex(pIn, shR.rgb, shR.dog, zoneCol, shR.ao, sk.idx, sk.w));
      } else {
        rimIds.push(-1);
      }
    }

    for (let k = 1; k < vIds.length - 1; k++) {
      b.idx.push(vIds[0], vIds[k], vIds[k + 1]);
    }
    for (let k = 0; k < poly.length; k++) {
      const kn = (k + 1) % poly.length;
      if (poly[k].edgeTag > 0 && poly[kn].edgeTag > 0 && poly[k].edgeTag === poly[kn].edgeTag) {
        b.idx.push(vIds[k], rimIds[k], rimIds[kn]);
        b.idx.push(vIds[k], rimIds[kn], vIds[kn]);
      }
    }
  }

  // Sculpted Curved & Beveled Brushed-Brass Front Utility Belt Buckle (hips bone — ZERO sharp 90° box!)
  const hipsBone = boneIndexByName['hips'] ?? 0;
  const buckleSkIdx: [number, number, number, number] = [hipsBone, 0, 0, 0];
  const buckleSkW: [number, number, number, number] = [1, 0, 0, 0];
  const [zfBelt] = sampleDanteSideProfile90(998);
  const dogBuckle: RgbLin = [0.22, 0.22, 0.22];

  {
    const cols = 5;
    const rows = 3;
    const halfW = 22.0;
    const yMid = 999.0;
    const halfH = 13.0;
    const evalBucklePt = (u: number, v: number, depthOff: number): Vec3 => {
      // u in [-1, 1], v in [-1, 1]
      const x = u * halfW;
      const y = yMid + v * halfH;
      const waistArcDrop = (u * u) * 3.8 + (v * v) * 0.9;
      const crownLift = (1 - u * u * 0.45) * (1 - v * v * 0.35) * 1.4;
      const z = zfBelt + 5.8 - waistArcDrop + depthOff + (depthOff > 1 ? crownLift : 0);
      return [x, y, z];
    };

    const frontGrid: number[][] = [];
    const backGrid: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const v = (r / (rows - 1)) * 2 - 1;
      const fRow: number[] = [];
      const bRow: number[] = [];
      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1;
        const bevelShrink = (Math.abs(u) > 0.85 || Math.abs(v) > 0.85) ? 0.86 : 1.0;
        const lit = clamp01(0.55 + v * 0.25 + (1 - Math.abs(u)) * 0.2);
        const fCol = mixRgb(brassDark, brassLit, lit);
        fRow.push(b.addVertex(evalBucklePt(u * bevelShrink, v * bevelShrink, 5.2), fCol, dogBuckle, zoneCol, 0.95, buckleSkIdx, buckleSkW));
        bRow.push(b.addVertex(evalBucklePt(u, v, 0.0), brassDark, dogBuckle, zoneCol, 0.82, buckleSkIdx, buckleSkW));
      }
      frontGrid.push(fRow);
      backGrid.push(bRow);
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        b.addQuadOriented(frontGrid[r][c], frontGrid[r][c + 1], frontGrid[r + 1][c + 1], frontGrid[r + 1][c], [0, 0, 1]);
      }
    }
    // Smooth beveled perimeter rim connecting front face to flush waist-hugging back
    for (let c = 0; c < cols - 1; c++) {
      b.addQuadOriented(backGrid[0][c], backGrid[0][c + 1], frontGrid[0][c + 1], frontGrid[0][c], [0, -1, 0.3]);
      b.addQuadOriented(frontGrid[rows - 1][c], frontGrid[rows - 1][c + 1], backGrid[rows - 1][c + 1], backGrid[rows - 1][c], [0, 1, 0.3]);
    }
    for (let r = 0; r < rows - 1; r++) {
      b.addQuadOriented(backGrid[r][0], frontGrid[r][0], frontGrid[r + 1][0], backGrid[r + 1][0], [-1, 0, 0.3]);
      b.addQuadOriented(frontGrid[r][cols - 1], backGrid[r][cols - 1], backGrid[r + 1][cols - 1], frontGrid[r + 1][cols - 1], [1, 0, 0.3]);
    }
  }

  // Smoothly Contoured, Thigh-Hugging Organic Cargo Pockets + Soft Curved Flaps (ZERO boxy cubes!)
  const dogPocket: RgbLin = [0.24, 0.24, 0.24];
  const buildConformalThighPatch = (
    side: 1 | -1,
    yLo: number,
    yHi: number,
    zSpanFrac: number,
    baseLiftMm: number,
    bulgeMm: number,
    colMain: RgbLin,
    colRim: RgbLin,
    sIdx: [number, number, number, number],
    sW: [number, number, number, number],
  ) => {
    const rows = 4;
    const cols = 5;
    const outGrid: number[][] = [];
    const baseGrid: number[][] = [];

    const evalThighSurf = (u: number, v: number, liftMm: number): Vec3 => {
      // u in [-1, 1] wraps along lateral Z curve of thigh; v in [0, 1] goes bottom->top
      const y = lerp(yLo, yHi, v);
      const [xIn, xOut] = sampleDanteLegSpan(y);
      const [zf, zb] = sampleDanteSideProfile90(y);
      const cx = (xIn + xOut) * 0.5;
      const rx = Math.max(24, (xOut - xIn) * 0.5);
      const zc = (zf + zb) * 0.5;
      const hz = Math.max(24, (zf - zb) * 0.5);

      // Wrap gently around outer thigh curve (cos/sin-free smooth quadratic arc!)
      const uClamped = u * zSpanFrac;
      const curvePull = 1.0 - 0.34 * uClamped * uClamped;
      const xSurf = cx + rx * curvePull;
      const zSurf = zc + hz * uClamped * 0.72;

      // Soft pillowed center bulge that feathers smoothly toward all 4 edges
      const edgeU = 1.0 - u * u;
      const edgeV = 4.0 * v * (1.0 - v);
      const softPillow = Math.pow(clamp01(edgeU * 0.72 + 0.28), 0.8) * Math.pow(clamp01(edgeV * 0.65 + 0.35), 0.7);
      const totalLift = liftMm + bulgeMm * softPillow;

      // Outward normal along curved lateral thigh
      const nx = side * curvePull;
      const nz = uClamped * 0.52;
      const nLen = Math.hypot(nx, nz) || 1;
      return [
        side * xSurf + (nx / nLen) * totalLift,
        y,
        zSurf + (nz / nLen) * totalLift,
      ];
    };

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const oRow: number[] = [];
      const bRow: number[] = [];
      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1;
        // Softly round pocket corners by pulling outer corner u/v slightly inward on raised face
        const isCorner = (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
        const uFace = isCorner ? u * 0.82 : u * 0.94;
        const vFace = r === 0 ? 0.04 : r === rows - 1 ? 0.96 : v;
        const lit = clamp01(0.45 + v * 0.35 + (u > 0 ? 0.16 : -0.08));
        const faceCol = mixRgb(colRim, colMain, 0.55 + lit * 0.45);
        oRow.push(b.addVertex(evalThighSurf(uFace, vFace, baseLiftMm), faceCol, dogPocket, zoneCol, 0.92, sIdx, sW));
        bRow.push(b.addVertex(evalThighSurf(u, v, baseLiftMm - 5.5), colRim, dogPocket, zoneCol, 0.78, sIdx, sW));
      }
      outGrid.push(oRow);
      baseGrid.push(bRow);
    }

    const outHint: Vec3 = [side, 0, 0.12];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        b.addQuadOriented(outGrid[r][c], outGrid[r][c + 1], outGrid[r + 1][c + 1], outGrid[r + 1][c], outHint);
      }
    }
    // Softly beveled side walls tucking cleanly into the curved cargo shorts leg
    for (let c = 0; c < cols - 1; c++) {
      b.addQuadOriented(baseGrid[0][c], baseGrid[0][c + 1], outGrid[0][c + 1], outGrid[0][c], [side * 0.4, -0.9, 0]);
      b.addQuadOriented(outGrid[rows - 1][c], outGrid[rows - 1][c + 1], baseGrid[rows - 1][c + 1], baseGrid[rows - 1][c], [side * 0.4, 0.9, 0]);
    }
    for (let r = 0; r < rows - 1; r++) {
      b.addQuadOriented(baseGrid[r][0], outGrid[r][0], outGrid[r + 1][0], baseGrid[r + 1][0], [side * 0.4, 0, -0.9]);
      b.addQuadOriented(outGrid[r][cols - 1], baseGrid[r][cols - 1], baseGrid[r + 1][cols - 1], outGrid[r + 1][cols - 1], [side * 0.4, 0, 0.9]);
    }
  };

  for (const side of [1, -1] as const) {
    const thighBone = boneIndexByName[side === 1 ? 'thigh_R' : 'thigh_L'] ?? hipsBone;
    const pSkIdx: [number, number, number, number] = [thighBone, 0, 0, 0];
    const pSkW: [number, number, number, number] = [1, 0, 0, 0];
    // Conformal sculpted main pouch hugging the outer thigh curve
    buildConformalThighPatch(side, 646, 762, 0.68, 12.0, 6.2, shBase, shShade, pSkIdx, pSkW);
    // Softly beveled curved overhanging flap tucked neatly over top of pouch
    buildConformalThighPatch(side, 742, 778, 0.72, 15.2, 4.2, shLit, shSeam, pSkIdx, pSkW);
  }

  return b.compile(4, 'sweatpants', 0.92);
}

// ============================================================================
// 3. SCULPTED 3D LOW-TOP STREET SNEAKERS (`flipFlops` slot)
// ============================================================================
export function buildDanteStreetSneakers3D(
  boneIndexByName: Record<string, number>,
): CompiledAccessoryLayer {
  const b = new SculptAccBuilder();
  const P = DANTE_OUTFIT_PALETTE;
  const upperCol = hexLin(P.sneakerUpper);
  const upperLit = hexLin(P.sneakerLit);
  const midsoleCol = hexLin(P.sneakerMidsole);
  const outsoleCol = hexLin(P.sneakerOutsole);
  const amberCol = hexLin(P.amberBase);
  const amberLit = hexLin(P.amberLit);
  const laceCol = hexLin(P.sneakerLace);
  const zoneCol = hexLin('#f59e0b');
  const dogMid: RgbLin = [0.85, 0.85, 0.85];
  const dogInk: RgbLin = [0.16, 0.16, 0.16];

  const footMidX = DANTE_VERTICAL_METRICS.footMidX;

  // Explicit 12-point contoured sneaker planform (ZERO trig loops!)
  const plan12: ReadonlyArray<readonly [number, number]> = [
    [-20, 166], // 0: toe front-inner
    [-46, 134], // 1: ball inner
    [-49, 76],  // 2: arch inner
    [-47, 16],  // 3: midfoot inner
    [-45, -48], // 4: heel inner
    [-26, -92], // 5: heel rear-inner
    [24, -92],  // 6: heel rear-outer
    [45, -48],  // 7: heel outer
    [49, 16],   // 8: midfoot outer
    [52, 76],   // 9: ball outer
    [48, 134],  // 10: toe outer
    [22, 166],  // 11: toe front-outer
  ];

  for (const side of [1, -1] as const) {
    const s = side;
    const shinB = boneIndexByName[s === 1 ? 'shin_R' : 'shin_L'] ?? 0;
    const footB = boneIndexByName[s === 1 ? 'foot_R' : 'foot_L'] ?? shinB;
    const toeB = boneIndexByName[s === 1 ? 'toeBase_R' : 'toeBase_L'] ?? footB;

    const skinForZ = (z: number): { idx: [number, number, number, number]; w: [number, number, number, number] } => {
      const tToe = smoothstep(82, 128, z);
      if (tToe > 0.02) {
        return { idx: [footB, toeB, 0, 0], w: [1 - tToe, tToe, 0, 0] };
      }
      return { idx: [footB, 0, 0, 0], w: [1, 0, 0, 0] };
    };

    const mkRing = (
      yFn: (i: number, z: number) => number,
      scaleXY: number,
      zShift: number,
      colFn: (i: number, z: number) => RgbLin,
      ao: number,
      dogC: RgbLin,
    ): number[] =>
      plan12.map(([px, pz], i) => {
        const x = s * (footMidX + px * scaleXY);
        const z = pz * scaleXY + zShift;
        const y = yFn(i, z);
        const sk = skinForZ(z);
        return b.addVertex([x, y, z], colFn(i, z), dogC, zoneCol, ao, sk.idx, sk.w);
      });

    // Layered sneaker contours: Tread Outsole (-12..-2 mm) -> Chunky Off-White Midsole -> Rounded Upper -> Ankle Collar
    const rOutBot = mkRing(() => -11.8, 0.99, 0, () => outsoleCol, 0.72, dogInk);
    const rOutTop = mkRing(() => -2.2, 1.03, 0, () => outsoleCol, 0.80, dogInk);
    const rMidTop = mkRing((_, z) => (z < 20 ? 23.0 : 17.0), 1.04, 0, () => midsoleCol, 0.96, dogMid);
    const rUpLow = mkRing((_, z) => (z < 20 ? 27.0 : 21.0), 1.00, 0, (_, z) => (z < -30 ? amberCol : upperCol), 0.92, dogMid);
    const rUpCurve = mkRing((_, z) => (z < -10 ? 52.0 : z < 75 ? 45.0 : 37.0), 0.97, -1, (_, z) => (z < -30 ? amberCol : upperCol), 0.93, dogMid);
    const rUpMid = mkRing((_, z) => (z < -10 ? 74.0 : z < 75 ? 64.0 : 48.0), 0.91, -2, (_, z) => (z < -30 ? amberLit : upperLit), 0.94, dogMid);
    const rCollar = mkRing((_, z) => (z < 10 ? 94.0 : z < 75 ? 74.0 : 44.0), 0.75, -8, (_, z) => (z < -30 ? amberCol : upperCol), 0.88, dogInk);

    const bands = [rOutBot, rOutTop, rMidTop, rUpLow, rUpCurve, rUpMid, rCollar];
    const center: Vec3 = [s * footMidX, 34, 24];
    for (let bi = 0; bi < bands.length - 1; bi++) {
      const lo = bands[bi];
      const hi = bands[bi + 1];
      for (let i = 0; i < 12; i++) {
        const inxt = (i + 1) % 12;
        const pa: Vec3 = [b.pos[lo[i] * 3], b.pos[lo[i] * 3 + 1], b.pos[lo[i] * 3 + 2]];
        const pb: Vec3 = [b.pos[hi[inxt] * 3], b.pos[hi[inxt] * 3 + 1], b.pos[hi[inxt] * 3 + 2]];
        const hint = vSub([(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5, (pa[2] + pb[2]) * 0.5], center);
        b.addQuadOriented(lo[i], lo[inxt], hi[inxt], hi[i], hint);
      }
    }

    // Flat tread outsole bottom cap (sits flush at Y = 0 once rootGroup lifts +11.8 mm)
    const botCtr = b.addVertex([s * footMidX, -11.8, 32], outsoleCol, dogInk, zoneCol, 0.68, [footB, 0, 0, 0], [1, 0, 0, 0]);
    for (let i = 0; i < 12; i++) {
      const inxt = (i + 1) % 12;
      b.addTriOriented(rOutBot[i], rOutBot[inxt], botCtr, [0, -1, 0]);
    }

    // Toe box & vamp top closure (connects front of collar over toes & instep)
    const vampTip = b.addVertex([s * footMidX, 45.0, 124.0], upperLit, dogMid, zoneCol, 0.96, [footB, toeB, 0, 0], [0.4, 0.6, 0, 0]);
    const vampMid = b.addVertex([s * footMidX, 74.0, 56.0], upperLit, dogMid, zoneCol, 0.96, [footB, 0, 0, 0], [1, 0, 0, 0]);
    b.addTriOriented(rCollar[0], rCollar[11], vampTip, [0, 1, 0.3]);
    b.addTriOriented(rCollar[1], rCollar[0], vampTip, [0, 1, 0.2]);
    b.addTriOriented(rCollar[11], rCollar[10], vampTip, [0, 1, 0.2]);
    b.addQuadOriented(rCollar[2], rCollar[1], vampTip, vampMid, [0, 1, 0.3]);
    b.addQuadOriented(vampMid, vampTip, rCollar[10], rCollar[9], [0, 1, 0.3]);

    // Padded sneaker tongue rising cleanly at the front of the ankle
    const tBaseL = b.addVertex([s * (footMidX - 24), 70, 52], amberCol, dogInk, zoneCol, 0.94, [footB, 0, 0, 0], [1, 0, 0, 0]);
    const tBaseR = b.addVertex([s * (footMidX + 24), 70, 52], amberCol, dogInk, zoneCol, 0.94, [footB, 0, 0, 0], [1, 0, 0, 0]);
    const tTopL = b.addVertex([s * (footMidX - 20), 106, 26], amberLit, dogInk, zoneCol, 0.96, [footB, shinB, 0, 0], [0.78, 0.22, 0, 0]);
    const tTopR = b.addVertex([s * (footMidX + 20), 106, 26], amberLit, dogInk, zoneCol, 0.96, [footB, shinB, 0, 0], [0.78, 0.22, 0, 0]);
    b.addQuadOriented(tBaseL, tBaseR, tTopR, tTopL, [0, 0.5, 1]);

    // 4 Crisp 3D Off-White Shoelace Straps across the vamp
    const laceSpecs: Array<[number, number, number]> = [
      [104, 52, 23],
      [86, 62, 25],
      [68, 72, 26],
      [50, 81, 25],
    ];
    for (const [lz, ly, halfW] of laceSpecs) {
      const sk = skinForZ(lz);
      const a0 = b.addVertex([s * (footMidX - halfW), ly, lz - 3.2], laceCol, dogInk, zoneCol, 0.98, sk.idx, sk.w);
      const a1 = b.addVertex([s * (footMidX + halfW), ly, lz - 3.2], laceCol, dogInk, zoneCol, 0.98, sk.idx, sk.w);
      const a2 = b.addVertex([s * (footMidX + halfW), ly + 3.8, lz + 3.2], laceCol, dogInk, zoneCol, 0.98, sk.idx, sk.w);
      const a3 = b.addVertex([s * (footMidX - halfW), ly + 3.8, lz + 3.2], laceCol, dogInk, zoneCol, 0.98, sk.idx, sk.w);
      b.addQuadOriented(a0, a1, a2, a3, [0, 0.85, 0.55]);
    }
  }

  return b.compile(5, 'flipFlops', 0.72);
}

// ============================================================================
// 4. SCULPTED 3D TAPERED-FADE SWEPT LOCS / TWISTS (`blondeHair` slot)
// ============================================================================
export function buildDanteSweptLocsHair3D(
  headGeomMm: THREE.BufferGeometry,
  headSkinIdx: Uint16Array,
  headSkinW: Float32Array,
  boneIndexByName: Record<string, number>,
): CompiledAccessoryLayer {
  const posAttr = headGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = headGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const idxAttr = headGeomMm.getIndex()!;

  const b = new SculptAccBuilder();
  const P = DANTE_OUTFIT_PALETTE;
  const hairRoot = hexLin(P.hairRoot);
  const hairBase = hexLin(P.hairBase);
  const hairLit = hexLin(P.hairLit);
  const hairRim = hexLin(P.hairRim);
  const brassLit = hexLin(P.brassLit);
  const brassDark = hexLin(P.brassDark);
  const zoneCol = hexLin('#6366f1');
  const dogInk: RgbLin = [0.14, 0.14, 0.16];
  const dogMid: RgbLin = [0.74, 0.76, 0.84];

  const headBone = boneIndexByName['head'] ?? 0;
  const hairMidBone = boneIndexByName['hairBack_mid'] ?? headBone;
  const hairTipBone = boneIndexByName['hairBack_tip'] ?? hairMidBone;

  // PART A: Magnetic Tapered Buzz-Fade Cranial Cap hugging upper skull (clean hairline & temple fade!)
  const evalFadeHairline = (v: ClipVert): number => {
    const ax = Math.abs(v.x);
    if (v.z > 20) {
      // Crisp masculine front hairline above forehead + sharp temple edge
      const frontLineY = 1766.0 - smoothstep(32, 76, ax) * 26.0;
      return v.y - frontLineY;
    }
    if (v.z > -50) {
      // High tapered fade along sides above ears
      const sideLineY = 1724.0 + smoothstep(-45, 20, v.z) * 16.0;
      return v.y - sideLineY;
    }
    // Clean tapered nape fade
    const napeLineY = 1666.0 + smoothstep(0, 62, ax) * 44.0;
    return v.y - napeLineY;
  };

  for (let t = 0; t < idxAttr.count; t += 3) {
    const i0 = idxAttr.getX(t);
    const i1 = idxAttr.getX(t + 1);
    const i2 = idxAttr.getX(t + 2);
    const yMax = Math.max(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    if (yMax < 1660) continue;

    let poly: ClipVert[] = [
      {
        x: posAttr.getX(i0), y: posAttr.getY(i0), z: posAttr.getZ(i0),
        nx: normAttr.getX(i0), ny: normAttr.getY(i0), nz: normAttr.getZ(i0),
        w0: 1, w1: 0, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i1), y: posAttr.getY(i1), z: posAttr.getZ(i1),
        nx: normAttr.getX(i1), ny: normAttr.getY(i1), nz: normAttr.getZ(i1),
        w0: 0, w1: 1, w2: 0, edgeTag: 0,
      },
      {
        x: posAttr.getX(i2), y: posAttr.getY(i2), z: posAttr.getZ(i2),
        nx: normAttr.getX(i2), ny: normAttr.getY(i2), nz: normAttr.getZ(i2),
        w0: 0, w1: 0, w2: 1, edgeTag: 0,
      },
    ];
    poly = clipPolyMagnetic(poly, evalFadeHairline, 1);
    if (poly.length < 3) continue;

    const vIds: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const cv = poly[k];
      const crownLift = smoothstep(1750, 1858, cv.y) * 5.2;
      const off = 2.6 + crownLift;
      const p: Vec3 = [cv.x + cv.nx * off, cv.y + cv.ny * off, cv.z + cv.nz * off];
      const lit = smoothstep(1720, 1855, cv.y) * 0.45;
      const col = mixRgb(hairRoot, hairBase, 0.55 + lit);
      const sk = blendTop4Skin(i0, i1, i2, cv.w0, cv.w1, cv.w2, headSkinIdx, headSkinW);
      vIds.push(b.addVertex(p, col, dogInk, zoneCol, 0.88, sk.idx, sk.w));
    }
    for (let k = 1; k < vIds.length - 1; k++) {
      b.idx.push(vIds[0], vIds[k], vIds[k + 1]);
    }
  }

  // PART B: 28 Sculpted Directional 3D Faceted Loc / Twist Ribbons (ZERO spheres, ZERO trig ring loops!)
  // Explicit 6-point hexagonal twist profile perpendicular to each spline tangent
  const hexProfile: ReadonlyArray<readonly [number, number]> = [
    [1.0, 0.0],
    [0.5, 0.866],
    [-0.5, 0.866],
    [-1.0, 0.0],
    [-0.5, -0.866],
    [0.5, -0.866],
  ];

  const evalCubic = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 => {
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    return [
      u2 * u * p0[0] + 3 * u2 * t * p1[0] + 3 * u * t2 * p2[0] + t2 * t * p3[0],
      u2 * u * p0[1] + 3 * u2 * t * p1[1] + 3 * u * t2 * p2[1] + t2 * t * p3[1],
      u2 * u * p0[2] + 3 * u2 * t * p1[2] + 3 * u * t2 * p2[2] + t2 * t * p3[2],
    ];
  };

  const addSculptedLoc = (
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    radBase: number,
    hasGoldCuff = false,
    backSway = 0,
  ) => {
    const segs = 7;
    const rings: number[][] = [];
    const centers: Vec3[] = [];

    let lastSkIdx: [number, number, number, number] = [headBone, 0, 0, 0];
    let lastSkW: [number, number, number, number] = [1, 0, 0, 0];

    for (let sIdx = 0; sIdx <= segs; sIdx++) {
      const t = sIdx / segs;
      const c = evalCubic(p0, p1, p2, p3, t);
      const cPrev = evalCubic(p0, p1, p2, p3, Math.max(0, t - 0.04));
      const cNext = evalCubic(p0, p1, p2, p3, Math.min(1, t + 0.04));
      const tang = vNorm(vSub(cNext, cPrev));
      const refUp: Vec3 = Math.abs(tang[1]) < 0.88 ? [0, 1, 0] : [0, 0, 1];
      const uDir = vNorm(vCross(refUp, tang));
      const vDir = vNorm(vCross(tang, uDir));

      // Subtle sculpted twist ridge modulation along length (organic braided/twisted rhythm!)
      const twistBump = 1.0 + 0.14 * (sIdx % 2 === 0 ? 1 : -0.6);
      const taper = t < 0.72 ? lerp(0.86, 1.08, t / 0.72) : lerp(1.08, 0.34, (t - 0.72) / 0.28);
      const isCuffSeg = hasGoldCuff && (sIdx === 4 || sIdx === 5);
      const rU = radBase * taper * twistBump * (isCuffSeg ? 1.16 : 1.0);
      const rV = radBase * 0.84 * taper * (isCuffSeg ? 1.16 : 0.96);

      // Subtle follow-through skinning on back-draping locks
      let skIdx: [number, number, number, number] = [headBone, 0, 0, 0];
      let skW: [number, number, number, number] = [1, 0, 0, 0];
      if (backSway > 0 && t > 0.35) {
        const wMid = clamp01(((t - 0.35) / 0.65) * backSway);
        const wTip = clamp01(((t - 0.65) / 0.35) * backSway * 0.55);
        const wH = Math.max(0.15, 1 - wMid - wTip);
        const sum = wH + wMid + wTip;
        skIdx = [headBone, hairMidBone, hairTipBone, 0];
        skW = [wH / sum, wMid / sum, wTip / sum, 0];
      }
      lastSkIdx = skIdx;
      lastSkW = skW;

      const ringIds: number[] = [];
      for (let k = 0; k < 6; k++) {
        // Rotate twist step slightly by permuting phase offset across segments without trig loops
        const kp = (k + (sIdx % 3)) % 6;
        const [hu, hv] = hexProfile[kp];
        const pt: Vec3 = [
          c[0] + uDir[0] * hu * rU + vDir[0] * hv * rV,
          c[1] + uDir[1] * hu * rU + vDir[1] * hv * rV,
          c[2] + uDir[2] * hu * rU + vDir[2] * hv * rV,
        ];
        const col = isCuffSeg
          ? (hv > 0 ? brassLit : brassDark)
          : mixRgb(
              hairRoot,
              mixRgb(hairBase, hv > 0.2 ? hairRim : hairLit, 0.45 + t * 0.42),
              0.42 + t * 0.55,
            );
        const ao = clamp(0.76 + t * 0.18 + (hv > 0 ? 0.06 : -0.04), 0.70, 1.0);
        ringIds.push(b.addVertex(pt, col, isCuffSeg ? dogInk : dogMid, zoneCol, ao, skIdx, skW));
      }
      rings.push(ringIds);
      centers.push(c);
    }

    for (let r = 0; r < rings.length - 1; r++) {
      const cMid = vLerp(centers[r], centers[r + 1], 0.5);
      for (let k = 0; k < 6; k++) {
        const kn = (k + 1) % 6;
        const pa: Vec3 = [b.pos[rings[r][k] * 3], b.pos[rings[r][k] * 3 + 1], b.pos[rings[r][k] * 3 + 2]];
        const pb: Vec3 = [b.pos[rings[r + 1][kn] * 3], b.pos[rings[r + 1][kn] * 3 + 1], b.pos[rings[r + 1][kn] * 3 + 2]];
        const hint = vSub([(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5, (pa[2] + pb[2]) * 0.5], cMid);
        b.addQuadOriented(rings[r][k], rings[r][kn], rings[r + 1][kn], rings[r + 1][k], hint);
      }
    }
    // Rounded closed tip cap inheriting exact tip skinning!
    const lastRing = rings[rings.length - 1];
    const tipDir = vNorm(vSub(p3, p2));
    const tipPos = vAdd(p3, vScale(tipDir, radBase * 0.65));
    const tipId = b.addVertex(tipPos, hairRim, dogInk, zoneCol, 0.94, lastSkIdx, lastSkW);
    for (let k = 0; k < 6; k++) {
      const kn = (k + 1) % 6;
      b.addTriOriented(lastRing[k], lastRing[kn], tipId, tipDir);
    }
  };

  // Dynamic asymmetric swept crown locs: sweeping boldly from left-crown across top & right-temple!
  const crownSpecs: Array<{
    p0: Vec3; p1: Vec3; p2: Vec3; p3: Vec3; r: number; cuff?: boolean; sway?: number;
  }> = [
    // Front swept diagonal locks framing upper forehead (clearing amber eyes & right-brow notch!)
    { p0: [-38, 1838, 36], p1: [-10, 1872, 76], p2: [42, 1838, 108], p3: [78, 1742, 94], r: 12.0, cuff: true },
    { p0: [-52, 1824, 48], p1: [-28, 1858, 92], p2: [12, 1822, 118], p3: [44, 1738, 112], r: 11.4 },
    { p0: [-22, 1848, 52], p1: [14, 1882, 86], p2: [64, 1844, 102], p3: [96, 1734, 72], r: 11.8 },
    { p0: [-64, 1810, 32], p1: [-56, 1842, 78], p2: [-32, 1806, 114], p3: [-16, 1744, 116], r: 10.6, cuff: true },
    { p0: [-74, 1796, 18], p1: [-82, 1816, 62], p2: [-78, 1776, 98], p3: [-68, 1726, 92], r: 10.2 },
    { p0: [6, 1854, 48], p1: [44, 1880, 74], p2: [88, 1838, 82], p3: [108, 1728, 42], r: 11.6 },
    { p0: [28, 1846, 34], p1: [66, 1868, 54], p2: [102, 1824, 58], p3: [112, 1716, 12], r: 11.2 },
    { p0: [48, 1834, 16], p1: [84, 1848, 32], p2: [110, 1802, 32], p3: [110, 1704, -18], r: 10.8 },

    // High volumetric mid-crown sculpted crest locs
    { p0: [-46, 1842, 4], p1: [-18, 1894, 24], p2: [42, 1886, 34], p3: [98, 1776, 26], r: 12.8 },
    { p0: [-34, 1852, -16], p1: [2, 1902, -4], p2: [58, 1888, 8], p3: [108, 1766, -12], r: 13.0 },
    { p0: [-58, 1826, -8], p1: [-38, 1882, 12], p2: [12, 1884, 28], p3: [68, 1784, 52], r: 12.2 },
    { p0: [-14, 1858, -28], p1: [24, 1902, -22], p2: [78, 1876, -18], p3: [114, 1742, -44], r: 12.4 },
    { p0: [12, 1854, -36], p1: [52, 1890, -34], p2: [96, 1854, -38], p3: [110, 1724, -68], r: 11.8 },
    { p0: [-70, 1812, -22], p1: [-64, 1858, -12], p2: [-34, 1866, 4], p3: [16, 1814, 34], r: 11.4 },
    { p0: [-64, 1816, -44], p1: [-48, 1868, -42], p2: [-12, 1878, -38], p3: [44, 1806, -42], r: 11.6 },
    { p0: [-42, 1834, -56], p1: [-14, 1882, -56], p2: [36, 1868, -62], p3: [88, 1756, -86], r: 12.0, sway: 0.35 },

    // Back-draping staggered occiput locs (gentle walk/breath sway!)
    { p0: [-26, 1836, -68], p1: [-8, 1868, -94], p2: [18, 1826, -126], p3: [38, 1696, -124], r: 12.0, sway: 0.55 },
    { p0: [0, 1838, -72], p1: [16, 1866, -100], p2: [38, 1822, -130], p3: [56, 1688, -122], r: 12.2, sway: 0.60 },
    { p0: [24, 1832, -66], p1: [44, 1858, -92], p2: [70, 1812, -120], p3: [84, 1686, -108], r: 11.8, sway: 0.55 },
    { p0: [46, 1818, -54], p1: [68, 1838, -78], p2: [92, 1790, -104], p3: [96, 1678, -94], r: 11.2, sway: 0.45 },
    { p0: [-48, 1820, -64], p1: [-44, 1848, -94], p2: [-30, 1804, -128], p3: [-16, 1684, -126], r: 11.8, sway: 0.58 },
    { p0: [-66, 1802, -52], p1: [-74, 1826, -84], p2: [-68, 1782, -118], p3: [-54, 1676, -116], r: 11.4, sway: 0.50 },
    { p0: [-78, 1782, -38], p1: [-92, 1798, -68], p2: [-92, 1756, -98], p3: [-80, 1672, -96], r: 10.6, sway: 0.40 },
    { p0: [-14, 1804, -92], p1: [-10, 1816, -122], p2: [-4, 1768, -138], p3: [4, 1662, -124], r: 11.6, sway: 0.65 },
    { p0: [16, 1802, -90], p1: [24, 1814, -120], p2: [32, 1764, -134], p3: [36, 1658, -118], r: 11.6, sway: 0.65 },
    { p0: [-42, 1788, -86], p1: [-44, 1798, -116], p2: [-40, 1750, -132], p3: [-34, 1656, -116], r: 11.2, sway: 0.60 },
    { p0: [44, 1786, -80], p1: [54, 1796, -108], p2: [58, 1748, -124], p3: [54, 1654, -108], r: 11.0, sway: 0.55 },
    { p0: [64, 1774, -64], p1: [80, 1782, -88], p2: [86, 1736, -106], p3: [78, 1656, -94], r: 10.4, sway: 0.45 },
  ];

  for (let i = 0; i < crownSpecs.length; i++) {
    const ls = crownSpecs[i];
    addSculptedLoc(ls.p0, ls.p1, ls.p2, ls.p3, ls.r, Boolean(ls.cuff), ls.sway ?? 0);
  }

  return b.compile(0, 'blondeHair', 0.68);
}

// Keep unused-import lint clean
export const _danteOutfitRef = [sampleDanteTorsoHalfW, clamp, lerp].length;
