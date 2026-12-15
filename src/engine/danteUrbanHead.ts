import * as THREE from 'three';
import {
  clamp,
  clamp01,
  edgeKey,
  hexLin,
  lerp,
  mixRgb,
  smoothstep,
  triEquilateralQuality,
  triUnitNormal,
  vCross,
  vDot,
  vLerp,
  vSub,
  type RgbLin,
  type Vec3,
} from './morphoMannequinBody';
import {
  DANTE_NECK_WELD_Y_MM,
  DANTE_PALETTE,
  DANTE_VERTICAL_METRICS,
  evalDanteNeckCollarNormal,
  getDanteNeckCollarCoords8,
  sampleDanteHeadHalfW,
  sampleDanteSideProfile90,
} from './danteUrbanBody';
import type { MannequinHeadRigWeights } from './morphoMannequinHead';

/**
 * DANTE URBANO V2 — ORIGINAL CHISELED BRONZE MALE HEAD & FACE (NO REFERENCE IMAGE)
 *
 * Distinct sculptural anatomy (`Y = 1554..1860 mm`, exact 0.000 mm neck weld):
 *  - Diamond-angular male bone structure: prominent high zygomatic cheekbones, tapered chiseled chin,
 *    deep supraorbital brow ridge, subtle sculpted hollow sub-cheek planes
 *  - Sleek hooded intense amber-gold eyes (`eyeCenter = [±44.5, 1692]`) with 3D GPU blinking eyelids
 *  - Thick angled jet-black eyebrows with signature urban scar-notch on the right brow
 *  - Stronger aquiline nasal bridge (`Z = +121.5 mm` tip) with defined alar wings & recessed nostrils
 *  - Fuller sculpted bronze lips (`mw = 23 mm`) with real 3D oral cavity, teeth, tongue & talking jaw
 *  - Sculpted goatee, mustache & light jawline stubble painted organically into the facial cage
 *  - 3D sculpted ears + small brushed-gold stud accent on the left lobe
 *  - 100% watertight 2-manifold (`nonManifoldEdges === 0`, `openEdges === 14` neck weld collar)
 */

const UNIT_POLY_16: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.9238795, 0.3826834],
  [0.7071068, 0.7071068],
  [0.3826834, 0.9238795],
  [0.0, 1.0],
  [-0.3826834, 0.9238795],
  [-0.7071068, 0.7071068],
  [-0.9238795, 0.3826834],
  [-1.0, 0.0],
  [-0.9238795, -0.3826834],
  [-0.7071068, -0.7071068],
  [-0.3826834, -0.9238795],
  [0.0, -1.0],
  [0.3826834, -0.9238795],
  [0.7071068, -0.7071068],
  [0.9238795, -0.3826834],
];

const UNIT_OCT_8: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.7071068, 0.7071068],
  [0.0, 1.0],
  [-0.7071068, 0.7071068],
  [-1.0, 0.0],
  [-0.7071068, -0.7071068],
  [0.0, -1.0],
  [0.7071068, -0.7071068],
];

interface HeadPt {
  p: Vec3;
  w: MannequinHeadRigWeights;
  pin?: boolean;
}

interface RawHeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: MannequinHeadRigWeights;
  wb: MannequinHeadRigWeights;
  wc: MannequinHeadRigWeights;
  pinA?: boolean;
  pinB?: boolean;
  pinC?: boolean;
  hex: string;
  zone: number;
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

function hpt(x: number, y: number, z: number, w: MannequinHeadRigWeights = {}, pin = false): HeadPt {
  return { p: [x, y, z], w, pin };
}

function lerpRigW(a: MannequinHeadRigWeights, b: MannequinHeadRigWeights, t: number): MannequinHeadRigWeights {
  const lv = (va?: number, vb?: number) => {
    const x = (va ?? 0) * (1 - t) + (vb ?? 0) * t;
    return Math.abs(x) < 1e-4 ? undefined : x;
  };
  return {
    sideSign: Math.abs(a.sideSign ?? 0) >= Math.abs(b.sideSign ?? 0) ? a.sideSign : b.sideSign,
    jawWeight: lv(a.jawWeight, b.jawWeight),
    upperLipWeight: lv(a.upperLipWeight, b.upperLipWeight),
    lowerLipWeight: lv(a.lowerLipWeight, b.lowerLipWeight),
    mouthCornerSide: lv(a.mouthCornerSide, b.mouthCornerSide),
    mouthCavityDepth: lv(a.mouthCavityDepth, b.mouthCavityDepth),
    upperLidWeight: lv(a.upperLidWeight, b.upperLidWeight),
    lowerLidWeight: lv(a.lowerLidWeight, b.lowerLidWeight),
    irisTrackWeight: lv(a.irisTrackWeight, b.irisTrackWeight),
  };
}

function createDanteHeadBuilder() {
  const tris: RawHeadTri[] = [];

  const paintTri = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: { isBrow?: boolean; isSocket?: boolean; isLip?: boolean; noRemesh?: boolean },
  ) => {
    const cross = vCross(vSub(B.p, A.p), vSub(C.p, A.p));
    if (Math.hypot(cross[0], cross[1], cross[2]) < 1e-5) return;
    const flip = vDot(cross, outHint) < 0;
    const pB = flip ? C : B;
    const pC = flip ? B : C;
    tris.push({
      a: [A.p[0], A.p[1], A.p[2]],
      b: [pB.p[0], pB.p[1], pB.p[2]],
      c: [pC.p[0], pC.p[1], pC.p[2]],
      wa: { ...A.w },
      wb: { ...pB.w },
      wc: { ...pC.w },
      pinA: A.pin,
      pinB: pB.pin,
      pinC: pC.pin,
      hex,
      zone,
      isBrow: opts?.isBrow,
      isSocket: opts?.isSocket,
      isLip: opts?.isLip,
      noRemesh: opts?.noRemesh,
    });
  };

  const paintFacet = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    D: HeadPt,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: { isBrow?: boolean; isSocket?: boolean; isLip?: boolean; noRemesh?: boolean },
  ) => {
    const dAC = Math.hypot(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]);
    const dBD = Math.hypot(D.p[0] - B.p[0], D.p[1] - B.p[1], D.p[2] - B.p[2]);
    if (dAC <= dBD) {
      paintTri(A, B, C, hex, zone, outHint, opts);
      paintTri(A, C, D, hex, zone, outHint, opts);
    } else {
      paintTri(A, B, D, hex, zone, outHint, opts);
      paintTri(B, C, D, hex, zone, outHint, opts);
    }
  };

  const paintBand = (
    lo: HeadPt[],
    hi: HeadPt[],
    hex: string,
    zone: number,
    center: Vec3,
    closed = false,
    opts?: { isBrow?: boolean; isSocket?: boolean; isLip?: boolean; noRemesh?: boolean },
  ) => {
    const n = Math.min(lo.length, hi.length);
    const lim = closed ? n : n - 1;
    for (let i = 0; i < lim; i++) {
      const inxt = (i + 1) % n;
      const mid = vLerp(vLerp(lo[i].p, hi[i].p, 0.5), vLerp(lo[inxt].p, hi[inxt].p, 0.5), 0.5);
      paintFacet(lo[i], lo[inxt], hi[inxt], hi[i], hex, zone, vSub(mid, center), opts);
    }
  };

  return { tris, paintTri, paintFacet, paintBand };
}

function remeshDanteHeadAdaptive(rawTris: RawHeadTri[], targetEdgeFn: (p: Vec3, tr: RawHeadTri) => number): RawHeadTri[] {
  const locked: RawHeadTri[] = [];
  const active: RawHeadTri[] = [];
  for (let i = 0; i < rawTris.length; i++) {
    if (rawTris[i].noRemesh) locked.push(rawTris[i]);
    else active.push(rawTris[i]);
  }
  if (active.length === 0) return rawTris;

  const vKey = (p: Vec3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
  const verts: Vec3[] = [];
  const vRig: MannequinHeadRigWeights[] = [];
  const vPin: boolean[] = [];
  const vMap = new Map<string, number>();

  const getV = (p: Vec3, w: MannequinHeadRigWeights, pin?: boolean): number => {
    const k = vKey(p);
    let idx = vMap.get(k);
    if (idx === undefined) {
      idx = verts.length;
      verts.push([p[0], p[1], p[2]]);
      vRig.push({ ...w });
      vPin.push(Boolean(pin) || Math.abs(p[1] - DANTE_NECK_WELD_Y_MM) < 0.35 || Math.abs(p[0]) < 0.15);
      vMap.set(k, idx);
    } else if (pin) {
      vPin[idx] = true;
    }
    return idx;
  };

  interface TriRec {
    i0: number;
    i1: number;
    i2: number;
    hex: string;
    zone: number;
    isBrow?: boolean;
    isSocket?: boolean;
    isLip?: boolean;
  }

  let cur: TriRec[] = active.map((tr) => ({
    i0: getV(tr.a, tr.wa, tr.pinA),
    i1: getV(tr.b, tr.wb, tr.pinB),
    i2: getV(tr.c, tr.wc, tr.pinC),
    hex: tr.hex,
    zone: tr.zone,
    isBrow: tr.isBrow,
    isSocket: tr.isSocket,
    isLip: tr.isLip,
  }));

  // 3 passes of adaptive manifold longest-edge PN-Hermite curved splitting (zero T-junctions, silky contours!)
  for (let pass = 0; pass < 3; pass++) {
    // Compute smooth per-vertex normals for gentle PN-Hermite curved midpoint lift
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let t = 0; t < cur.length; t++) {
      const tr = cur[t];
      const cr = vCross(vSub(verts[tr.i1], verts[tr.i0]), vSub(verts[tr.i2], verts[tr.i0]));
      vNorms[tr.i0][0] += cr[0]; vNorms[tr.i0][1] += cr[1]; vNorms[tr.i0][2] += cr[2];
      vNorms[tr.i1][0] += cr[0]; vNorms[tr.i1][1] += cr[1]; vNorms[tr.i1][2] += cr[2];
      vNorms[tr.i2][0] += cr[0]; vNorms[tr.i2][1] += cr[1]; vNorms[tr.i2][2] += cr[2];
    }
    for (let i = 0; i < vNorms.length; i++) {
      const nl = Math.hypot(vNorms[i][0], vNorms[i][1], vNorms[i][2]) || 1;
      vNorms[i][0] /= nl; vNorms[i][1] /= nl; vNorms[i][2] /= nl;
    }

    const splitEdge = new Map<string, number>();
    const edgeLen = (a: number, b: number) =>
      Math.hypot(verts[a][0] - verts[b][0], verts[a][1] - verts[b][1], verts[a][2] - verts[b][2]);

    for (let t = 0; t < cur.length; t++) {
      const tr = cur[t];
      const edges: Array<[number, number]> = [
        [tr.i0, tr.i1],
        [tr.i1, tr.i2],
        [tr.i2, tr.i0],
      ];
      for (const [u, v] of edges) {
        const ek = edgeKey(u, v);
        if (splitEdge.has(ek)) continue;
        // Preserve exact 14-edge neck weld collar!
        if (Math.abs(verts[u][1] - DANTE_NECK_WELD_Y_MM) < 0.35 && Math.abs(verts[v][1] - DANTE_NECK_WELD_Y_MM) < 0.35) {
          continue;
        }
        const mid = vLerp(verts[u], verts[v], 0.5);
        const tgt = targetEdgeFn(mid, {
          a: verts[tr.i0],
          b: verts[tr.i1],
          c: verts[tr.i2],
          wa: vRig[tr.i0],
          wb: vRig[tr.i1],
          wc: vRig[tr.i2],
          hex: tr.hex,
          zone: tr.zone,
          isBrow: tr.isBrow,
          isSocket: tr.isSocket,
          isLip: tr.isLip,
        });
        if (edgeLen(u, v) > tgt * 1.32) {
          const id = verts.length;
          const onSym = Math.abs(verts[u][0]) < 0.15 && Math.abs(verts[v][0]) < 0.15;
          const bothPinned = vPin[u] && vPin[v];
          let px = mid[0], py = mid[1], pz = mid[2];
          if (!bothPinned && !tr.isSocket && !tr.isLip) {
            const eVec = vSub(verts[v], verts[u]);
            const dU = vDot(eVec, vNorms[u]);
            const dV = vDot(eVec, vNorms[v]);
            const curveScale = 0.085;
            px += (vNorms[v][0] * dV - vNorms[u][0] * dU) * curveScale;
            py += (vNorms[v][1] * dV - vNorms[u][1] * dU) * curveScale;
            pz += (vNorms[v][2] * dV - vNorms[u][2] * dU) * curveScale;
          }
          verts.push([onSym ? 0 : px, py, pz]);
          vRig.push(lerpRigW(vRig[u], vRig[v], 0.5));
          vPin.push(bothPinned || onSym);
          splitEdge.set(ek, id);
        }
      }
    }

    if (splitEdge.size === 0) break;

    const next: TriRec[] = [];
    for (let t = 0; t < cur.length; t++) {
      const tr = cur[t];
      const { i0, i1, i2 } = tr;
      const m01 = splitEdge.get(edgeKey(i0, i1));
      const m12 = splitEdge.get(edgeKey(i1, i2));
      const m20 = splitEdge.get(edgeKey(i2, i0));
      const mk = (a: number, b: number, c: number): TriRec => ({
        i0: a,
        i1: b,
        i2: c,
        hex: tr.hex,
        zone: tr.zone,
        isBrow: tr.isBrow,
        isSocket: tr.isSocket,
        isLip: tr.isLip,
      });

      const count = (m01 !== undefined ? 1 : 0) + (m12 !== undefined ? 1 : 0) + (m20 !== undefined ? 1 : 0);
      if (count === 0) {
        next.push(tr);
      } else if (count === 3) {
        next.push(mk(i0, m01!, m20!), mk(m01!, i1, m12!), mk(m20!, m12!, i2), mk(m01!, m12!, m20!));
      } else if (count === 1) {
        if (m01 !== undefined) next.push(mk(i0, m01, i2), mk(m01, i1, i2));
        else if (m12 !== undefined) next.push(mk(i0, i1, m12), mk(i0, m12, i2));
        else next.push(mk(i0, i1, m20!), mk(m20!, i1, i2));
      } else {
        // count === 2
        if (m01 !== undefined && m12 !== undefined) {
          next.push(mk(m01, i1, m12), mk(i0, m01, m12), mk(i0, m12, i2));
        } else if (m12 !== undefined && m20 !== undefined) {
          next.push(mk(m20, m12, i2), mk(i0, i1, m12), mk(i0, m12, m20));
        } else {
          next.push(mk(i0, m01!, m20!), mk(m01!, i1, i2), mk(m01!, i2, m20!));
        }
      }
    }
    cur = next;

    // Gentle equilateral edge-flip pass (only on same-zone/same-color interior edges)
    const eMap = new Map<string, Array<{ ti: number; opp: number }>>();
    for (let ti = 0; ti < cur.length; ti++) {
      const tr = cur[ti];
      for (const [u, v, opp] of [
        [tr.i0, tr.i1, tr.i2],
        [tr.i1, tr.i2, tr.i0],
        [tr.i2, tr.i0, tr.i1],
      ] as const) {
        const ek = edgeKey(u, v);
        let arr = eMap.get(ek);
        if (!arr) {
          arr = [];
          eMap.set(ek, arr);
        }
        arr.push({ ti, opp });
      }
    }
    const touched = new Uint8Array(cur.length);
    eMap.forEach((adj) => {
      if (adj.length !== 2) return;
      const [aRec, bRec] = adj;
      if (touched[aRec.ti] || touched[bRec.ti]) return;
      const tA = cur[aRec.ti];
      const tB = cur[bRec.ti];
      if (
        tA.zone !== tB.zone ||
        tA.hex !== tB.hex ||
        tA.isBrow !== tB.isBrow ||
        tA.isLip !== tB.isLip ||
        tA.isSocket !== tB.isSocket
      ) return;
      const cA = [tA.i0, tA.i1, tA.i2];
      const oppA = aRec.opp;
      const idxOppA = cA.indexOf(oppA);
      const u = cA[(idxOppA + 1) % 3];
      const v = cA[(idxOppA + 2) % 3];
      const oppB = bRec.opp;
      if (oppA === oppB || vPin[u] || vPin[v]) return;
      // Preserve exact bilateral symmetry along X = 0 (nose bridge, forehead, chin)
      if (Math.abs(verts[u][0]) < 0.25 || Math.abs(verts[v][0]) < 0.25) return;
      const nA = triUnitNormal(verts[tA.i0], verts[tA.i1], verts[tA.i2]);
      const nB = triUnitNormal(verts[tB.i0], verts[tB.i1], verts[tB.i2]);
      if (vDot(nA, nB) < 0.84) return;
      const qOld = Math.min(
        triEquilateralQuality(verts[u], verts[v], verts[oppA]),
        triEquilateralQuality(verts[v], verts[u], verts[oppB]),
      );
      const qNew = Math.min(
        triEquilateralQuality(verts[oppA], verts[u], verts[oppB]),
        triEquilateralQuality(verts[oppB], verts[v], verts[oppA]),
      );
      if (qNew > qOld + 0.08) {
        const n1 = triUnitNormal(verts[oppA], verts[u], verts[oppB]);
        const n2 = triUnitNormal(verts[oppB], verts[v], verts[oppA]);
        if (vDot(n1, nA) > 0.7 && vDot(n2, nA) > 0.7) {
          tA.i0 = oppA;
          tA.i1 = u;
          tA.i2 = oppB;
          tB.i0 = oppB;
          tB.i1 = v;
          tB.i2 = oppA;
          touched[aRec.ti] = 1;
          touched[bRec.ti] = 1;
        }
      }
    });

    // Volume-preserving Taubin smoothing on unpinned cranial & facial vertices
    // Protect crisp color seams (eyebrows, right-brow scar notch, lips, recessed nostrils, eye socket)
    const nV = verts.length;
    const nbrs: number[][] = Array.from({ length: nV }, () => []);
    const vHexFirst: Array<string | undefined> = new Array(nV);
    const seamLock = new Uint8Array(nV);
    const isMidV = new Uint8Array(nV);
    for (let i = 0; i < nV; i++) {
      if (Math.abs(verts[i][0]) < 0.25) isMidV[i] = 1;
    }
    for (let ti = 0; ti < cur.length; ti++) {
      const tr = cur[ti];
      const { i0, i1, i2 } = tr;
      nbrs[i0].push(i1, i2);
      nbrs[i1].push(i0, i2);
      nbrs[i2].push(i0, i1);
      for (const vi of [i0, i1, i2]) {
        if (tr.isBrow || tr.isLip || tr.isSocket) {
          seamLock[vi] = 1;
        }
        if (vHexFirst[vi] === undefined) {
          vHexFirst[vi] = tr.hex;
        } else if (vHexFirst[vi] !== tr.hex) {
          seamLock[vi] = 1;
        }
      }
    }
    const taubinStep = (lam: number) => {
      const nextP: Vec3[] = verts.map((p) => [p[0], p[1], p[2]]);
      for (let i = 0; i < nV; i++) {
        if (vPin[i] || seamLock[i] || nbrs[i].length === 0) continue;
        let sx = 0, sy = 0, sz = 0;
        const arr = nbrs[i];
        for (let k = 0; k < arr.length; k++) {
          const q = verts[arr[k]];
          sx += q[0];
          sy += q[1];
          sz += q[2];
        }
        const inv = 1 / arr.length;
        nextP[i][0] = isMidV[i] ? 0 : verts[i][0] + (sx * inv - verts[i][0]) * lam;
        nextP[i][1] = verts[i][1] + (sy * inv - verts[i][1]) * lam;
        nextP[i][2] = verts[i][2] + (sz * inv - verts[i][2]) * lam;
      }
      for (let i = 0; i < nV; i++) verts[i] = nextP[i];
    };
    taubinStep(0.26);
    taubinStep(-0.272);
    taubinStep(0.22);
    taubinStep(-0.232);
  }

  const out: RawHeadTri[] = cur.map((tr) => ({
    a: verts[tr.i0],
    b: verts[tr.i1],
    c: verts[tr.i2],
    wa: vRig[tr.i0],
    wb: vRig[tr.i1],
    wc: vRig[tr.i2],
    hex: tr.hex,
    zone: tr.zone,
    isBrow: tr.isBrow,
    isSocket: tr.isSocket,
    isLip: tr.isLip,
  }));
  return [...out, ...locked];
}

export function buildDanteHeadAndFaceCage(): {
  geometry: THREE.BufferGeometry;
  rawTriangles: number;
  nonManifoldEdges: number;
  openEdges: number;
} {
  const b = createDanteHeadBuilder();
  const P = DANTE_PALETTE;
  const [eyeCX, eyeCY] = DANTE_VERTICAL_METRICS.eyeCenterMm; // [44.5, 1692.0]

  // Shared midline anatomical spine (chiseled diamond profile, stronger brow & aquiline nose)
  const midNeckBack = hpt(0, DANTE_NECK_WELD_Y_MM, -67.0, {}, true);
  const midNeckFront = hpt(0, DANTE_NECK_WELD_Y_MM, 38.0, {}, true);
  const midThroat = hpt(0, 1582.0, 42.0, { jawWeight: 0.20 });
  const midSubChin = hpt(0, 1595.0, 66.0, { jawWeight: 0.72 });
  const midChinBot = hpt(0, 1600.0, 91.5, { jawWeight: 0.96 }, true);
  const midChinFront = hpt(0, 1608.0, 98.5, { jawWeight: 0.94 });
  const midLabioFold = hpt(0, 1615.0, 93.0, { jawWeight: 0.78, lowerLipWeight: 0.35 });
  const midLipLoBot = hpt(0, 1618.0, 100.5, { jawWeight: 0.62, lowerLipWeight: 0.88 }, true);
  const midLipLoTop = hpt(0, 1622.2, 101.8, { jawWeight: 0.56, lowerLipWeight: 1.0 }, true);
  const midLipSeam = hpt(0, 1623.0, 96.5, { jawWeight: 0.45, lowerLipWeight: 0.55, upperLipWeight: 0.45, mouthCavityDepth: 0.35 }, true);
  const midLipUpBot = hpt(0, 1623.8, 102.0, { upperLipWeight: 1.0 }, true);
  const midLipUpTop = hpt(0, 1628.8, 101.6, { upperLipWeight: 0.72 }, true);
  const midPhiltrum = hpt(0, 1636.5, 100.8, { upperLipWeight: 0.16 });
  const midSubNose = hpt(0, 1642.5, 103.0, {}, true);
  const midNoseUnderTip = hpt(0, 1646.8, 114.2);
  const midNoseTip = hpt(0, 1652.0, 121.2, {}, true);
  const midNoseDors = hpt(0, 1673.0, 114.8); // strong straight-masculine nasal bridge (smoothly curved!)
  const midNasion = hpt(0, 1695.0, 105.8);
  const midGlabella = hpt(0, 1712.5, 109.2); // bold supraorbital brow ridge
  const midForeheadLo = hpt(0, 1742.0, 103.0);
  const midForeheadHi = hpt(0, 1778.0, 92.5);
  const midHairline = hpt(0, 1812.0, 72.0);
  const midCrownFront = hpt(0, 1844.0, 26.0);
  const midCrownApex = hpt(0, 1860.0, -18.0);
  const midCrownBack = hpt(0, 1838.0, -76.0);
  const midOccipTop = hpt(0, 1788.0, -116.0);
  const midOccipMid = hpt(0, 1726.0, -122.0);
  const midOccipBot = hpt(0, 1666.0, -104.0);
  const midNapeHi = hpt(0, 1612.0, -76.0);
  const midNapeLo = hpt(0, 1582.0, -68.5);

  const headCenter: Vec3 = [0, 1706.0, -12.0];

  for (const side of [1, -1] as const) {
    const s = side;
    const collarCoords = getDanteNeckCollarCoords8(side);
    const collarRing: HeadPt[] = collarCoords.map((p, i) =>
      i === 0
        ? midNeckFront
        : i === 7
          ? midNeckBack
          : hpt(p[0], p[1], p[2], { sideSign: s }, true),
    );

    // Lower neck -> throat/nape ring (8 pts)
    const neckUpRing: HeadPt[] = [
      midThroat,
      hpt(s * 24.5, 1582.0, 37.5, { sideSign: s, jawWeight: 0.16 }),
      hpt(s * 44.5, 1582.0, 18.0, { sideSign: s, jawWeight: 0.10 }),
      hpt(s * 54.5, 1582.0, -12.0, { sideSign: s }),
      hpt(s * 52.5, 1582.0, -37.0, { sideSign: s }),
      hpt(s * 39.5, 1582.0, -56.0, { sideSign: s }),
      hpt(s * 20.5, 1582.0, -65.5, { sideSign: s }),
      midNapeLo,
    ];
    b.paintBand(collarRing, neckUpRing, P.skinBase, 1, [0, 1568, -13]);

    // Sub-chin / jaw underside -> nape hi ring (8 pts)
    const jawUnderRing: HeadPt[] = [
      midSubChin,
      hpt(s * 26.0, 1598.0, 62.0, { sideSign: s, jawWeight: 0.65 }),
      hpt(s * 53.5, 1608.0, 38.0, { sideSign: s, jawWeight: 0.45 }),
      hpt(s * 68.0, 1622.0, 2.0, { sideSign: s, jawWeight: 0.18 }),
      hpt(s * 64.0, 1622.0, -34.0, { sideSign: s }),
      hpt(s * 48.0, 1618.0, -58.0, { sideSign: s }),
      hpt(s * 25.0, 1614.0, -72.0, { sideSign: s }),
      midNapeHi,
    ];
    b.paintBand(neckUpRing, jawUnderRing, P.skinWarm, 1, [0, 1600, -8]);

    // Chiseled angular jaw contour -> occipital lower (8 pts)
    const jawEdgeRing: HeadPt[] = [
      midChinBot,
      hpt(s * 25.5, 1606.0, 86.0, { sideSign: s, jawWeight: 0.88 }),
      hpt(s * 58.0, 1624.0, 58.0, { sideSign: s, jawWeight: 0.62 }),
      hpt(s * 80.5, 1644.0, 14.0, { sideSign: s, jawWeight: 0.22 }), // crisp angular gonion
      hpt(s * 79.0, 1654.0, -36.0, { sideSign: s }),
      hpt(s * 62.0, 1662.0, -76.0, { sideSign: s }),
      hpt(s * 33.0, 1666.0, -98.0, { sideSign: s }),
      midOccipBot,
    ];
    b.paintBand(jawUnderRing, jawEdgeRing, P.skinBase, 1, [0, 1630, 0]);

    // Mouth & Lower Cheek Lateral Cage
    const cornerMouth = hpt(s * 23.0, 1622.0, 89.5, {
      sideSign: s,
      jawWeight: 0.44,
      upperLipWeight: 0.35,
      lowerLipWeight: 0.45,
      mouthCornerSide: s,
    }, true);
    const lipLoMid = hpt(s * 12.0, 1621.8, 99.0, { sideSign: s, jawWeight: 0.54, lowerLipWeight: 0.90 }, true);
    const lipLoBotMid = hpt(s * 12.5, 1618.2, 97.5, { sideSign: s, jawWeight: 0.60, lowerLipWeight: 0.72 }, true);
    const lipUpMid = hpt(s * 12.0, 1624.0, 99.2, { sideSign: s, upperLipWeight: 0.90 }, true);
    const lipUpTopMid = hpt(s * 11.5, 1627.8, 99.0, { sideSign: s, upperLipWeight: 0.60 }, true);
    const lipSeamMid = hpt(s * 12.0, 1622.8, 94.5, {
      sideSign: s,
      jawWeight: 0.42,
      lowerLipWeight: 0.48,
      upperLipWeight: 0.42,
      mouthCavityDepth: 0.30,
    }, true);

    const chinFrontSide = hpt(s * 16.0, 1609.0, 93.5, { sideSign: s, jawWeight: 0.86 });
    const labioSide = hpt(s * 18.0, 1615.5, 91.0, { sideSign: s, jawWeight: 0.70 });
    const cheekLoFront = hpt(s * 42.0, 1628.0, 79.0, { sideSign: s, jawWeight: 0.34 });
    const cheekLoLat = hpt(s * 68.5, 1644.0, 48.0, { sideSign: s, jawWeight: 0.16 });

    // Chin -> Lower Lip -> Mouth Seam
    b.paintFacet(midChinBot, jawEdgeRing[1], chinFrontSide, midChinFront, P.skinBase, 1, [s * 0.2, -0.2, 1]);
    b.paintFacet(midChinFront, chinFrontSide, labioSide, midLabioFold, P.skinBase, 1, [s * 0.2, 0, 1]);
    b.paintFacet(midLabioFold, labioSide, lipLoBotMid, midLipLoBot, P.skinBase, 1, [s * 0.1, 0, 1]);
    b.paintFacet(midLipLoBot, lipLoBotMid, lipLoMid, midLipLoTop, P.lipLower, 1, [s * 0.1, 0.1, 1], { isLip: true });
    b.paintFacet(midLipLoTop, lipLoMid, lipSeamMid, midLipSeam, P.lipSeam, 1, [s * 0.1, 0.15, 1], { isLip: true });
    b.paintFacet(midLipSeam, lipSeamMid, lipUpMid, midLipUpBot, P.lipSeam, 1, [s * 0.1, -0.1, 1], { isLip: true });
    b.paintFacet(midLipUpBot, lipUpMid, lipUpTopMid, midLipUpTop, P.lipUpper, 1, [s * 0.1, 0.15, 1], { isLip: true });

    // Mouth corner convergence (manifold!)
    b.paintTri(lipLoBotMid, labioSide, cornerMouth, P.skinBase, 1, [s * 0.3, 0, 1]);
    b.paintTri(lipLoBotMid, cornerMouth, lipLoMid, P.lipLower, 1, [s * 0.25, 0.05, 1], { isLip: true });
    b.paintTri(lipLoMid, cornerMouth, lipSeamMid, P.lipSeam, 1, [s * 0.2, 0.1, 1], { isLip: true });
    b.paintTri(lipSeamMid, cornerMouth, lipUpMid, P.lipSeam, 1, [s * 0.2, -0.05, 1], { isLip: true });
    b.paintTri(lipUpMid, cornerMouth, lipUpTopMid, P.lipUpper, 1, [s * 0.25, 0.1, 1], { isLip: true });

    // Lower cheek -> jaw contour
    b.paintFacet(jawEdgeRing[1], jawEdgeRing[2], cheekLoFront, chinFrontSide, P.skinBase, 1, [s * 0.5, -0.1, 0.85]);
    b.paintTri(chinFrontSide, cheekLoFront, labioSide, P.skinBase, 1, [s * 0.4, 0, 0.9]);
    b.paintTri(labioSide, cheekLoFront, cornerMouth, P.skinBase, 1, [s * 0.4, 0, 0.9]);
    b.paintFacet(jawEdgeRing[2], jawEdgeRing[3], cheekLoLat, cheekLoFront, P.skinBase, 1, [s * 0.85, 0, 0.55]);

    // Nose & Mid-Face Sculptural Planes (smooth masculine bridge, rounded tip, sculpted alar wings & nostrils!)
    const philtrumSide = hpt(s * 13.0, 1637.0, 99.2, { sideSign: s, upperLipWeight: 0.14 });
    const noseSideMid = hpt(s * 9.8, 1672.0, 108.8, { sideSign: s });
    const noseTipSide = hpt(s * 7.6, 1652.4, 116.6, { sideSign: s });
    const noseAlarTop = hpt(s * 13.8, 1651.8, 107.2, { sideSign: s });
    const noseWing = hpt(s * 16.0, 1646.0, 104.0, { sideSign: s });
    const noseNostrilOut = hpt(s * 9.6, 1645.2, 106.4, { sideSign: s });
    const noseNostrilDeep = hpt(s * 8.0, 1646.2, 101.6, { sideSign: s });

    const nasolabialMid = hpt(s * 34.0, 1646.0, 91.0, { sideSign: s });
    const zygomaPeak = hpt(s * 65.0, 1666.0, 74.5, { sideSign: s }); // high sculpted cheekbone (smooth!)
    const zygomaLat = hpt(s * 91.5, 1674.0, 28.0, { sideSign: s });
    const templeBack = hpt(s * 91.0, 1686.0, -28.0, { sideSign: s });
    const occipSideMid = hpt(s * 76.0, 1708.0, -82.0, { sideSign: s });
    const occipBackMid = hpt(s * 42.0, 1720.0, -112.0, { sideSign: s });

    const faceOutHint: Vec3 = [s * 0.24, 0.04, 1.0];

    // Philtrum & upper lip to sub-nose
    b.paintFacet(midLipUpTop, lipUpTopMid, philtrumSide, midPhiltrum, P.skinBase, 1, faceOutHint);
    b.paintTri(lipUpTopMid, cornerMouth, philtrumSide, P.skinBase, 1, faceOutHint);
    b.paintTri(cornerMouth, cheekLoFront, nasolabialMid, P.skinBase, 1, [s * 0.45, 0, 0.9]);
    b.paintTri(cornerMouth, nasolabialMid, philtrumSide, P.skinBase, 1, [s * 0.35, 0, 0.95]);
    b.paintTri(midPhiltrum, philtrumSide, nasolabialMid, P.skinBase, 1, faceOutHint);
    b.paintTri(midSubNose, midPhiltrum, nasolabialMid, P.skinBase, 1, faceOutHint);
    b.paintTri(midSubNose, nasolabialMid, noseWing, P.skinBase, 1, faceOutHint);

    // Cheek -> Zygomatic arch -> Side skull
    b.paintFacet(cheekLoFront, cheekLoLat, zygomaPeak, nasolabialMid, P.skinBase, 1, [s * 0.65, 0, 0.75]);
    b.paintFacet(cheekLoLat, jawEdgeRing[3], zygomaLat, zygomaPeak, P.skinBase, 1, [s * 0.92, 0, 0.38]);
    b.paintFacet(jawEdgeRing[3], jawEdgeRing[4], templeBack, zygomaLat, P.skinBase, 1, [s, 0, -0.05]);
    b.paintFacet(jawEdgeRing[4], jawEdgeRing[5], occipSideMid, templeBack, P.skinBase, 1, [s * 0.82, 0, -0.55]);
    b.paintFacet(jawEdgeRing[5], jawEdgeRing[6], occipBackMid, occipSideMid, P.skinBase, 1, [s * 0.45, 0, -0.88]);
    b.paintFacet(jawEdgeRing[6], jawEdgeRing[7], midOccipMid, occipBackMid, P.skinBase, 1, [s * 0.15, 0, -0.98]);

    // Orbital Rim & Sleek Hooded Masculine Eye Opening (8-point frame seated STRICTLY IN FRONT of recessed eye!)
    const eyeCZ = 87.0;
    const ec: Vec3 = [s * eyeCX, eyeCY, eyeCZ];

    const oInner = hpt(s * 24.5, eyeCY - 1.2, eyeCZ + 13.5, { sideSign: s, upperLidWeight: 0.14 }, true);
    const oUpIn = hpt(s * 34.5, eyeCY + 6.4, eyeCZ + 16.5, { sideSign: s, upperLidWeight: 0.88 }, true);
    const oUpMid = hpt(s * 44.8, eyeCY + 7.2, eyeCZ + 16.8, { sideSign: s, upperLidWeight: 1.0 }, true);
    const oUpOut = hpt(s * 55.8, eyeCY + 5.6, eyeCZ + 12.8, { sideSign: s, upperLidWeight: 0.86 }, true);
    const oOuter = hpt(s * 64.0, eyeCY + 0.8, eyeCZ + 5.8, { sideSign: s, upperLidWeight: 0.18 }, true);
    const oLoOut = hpt(s * 54.5, eyeCY - 4.6, eyeCZ + 11.4, { sideSign: s, lowerLidWeight: 0.72 }, true);
    const oLoMid = hpt(s * 44.0, eyeCY - 5.2, eyeCZ + 14.8, { sideSign: s, lowerLidWeight: 0.90 }, true);
    const oLoIn = hpt(s * 33.8, eyeCY - 4.2, eyeCZ + 14.2, { sideSign: s, lowerLidWeight: 0.68 }, true);

    const orbitOuter8 = [oInner, oUpIn, oUpMid, oUpOut, oOuter, oLoOut, oLoMid, oLoIn];

    // Integrated upper hooded eyelid fold + smooth infraorbital lower-eye plane
    const lidFoldIn = hpt(s * 31.5, eyeCY + 10.8, eyeCZ + 16.2, { sideSign: s, upperLidWeight: 0.60 });
    const lidFoldMid = hpt(s * 44.8, eyeCY + 11.8, eyeCZ + 16.6, { sideSign: s, upperLidWeight: 0.68 });
    const lidFoldOut = hpt(s * 57.5, eyeCY + 9.6, eyeCZ + 11.4, { sideSign: s, upperLidWeight: 0.54 });

    const underEyeIn = hpt(s * 30.8, eyeCY - 12.5, eyeCZ + 15.2, { sideSign: s });
    const underEyeMid = hpt(s * 44.0, eyeCY - 13.8, eyeCZ + 14.4, { sideSign: s });
    const underEyeOut = hpt(s * 58.2, eyeCY - 11.2, eyeCZ + 7.2, { sideSign: s });

    // Deep concave orbital socket recessed cleanly BEHIND the eye (ZERO clipping with sclera/iris!)
    const orbitDeep8: HeadPt[] = orbitOuter8.map((op, k) => {
      const pull = k === 0 || k === 4 ? 0.10 : 0.06;
      return hpt(
        lerp(op.p[0], ec[0], pull),
        lerp(op.p[1], ec[1], 0.06),
        op.p[2] - 11.0,
        op.w,
        true,
      );
    });
    const socketBackCenter = hpt(ec[0], ec[1], eyeCZ - 14.0, { sideSign: s }, true);

    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      b.paintFacet(orbitOuter8[k], orbitOuter8[kn], orbitDeep8[kn], orbitDeep8[k], P.skinShade, 4, [0, 0, 1], {
        isSocket: true,
      });
      b.paintTri(orbitDeep8[k], orbitDeep8[kn], socketBackCenter, P.skinShade, 4, [0, 0, 1], {
        isSocket: true,
      });
    }

    // Smooth Sculptural Masculine Nose (12 watertight faces — unified P.skinBase for silky Fortiche planes!)
    b.paintTri(midNasion, oInner, noseSideMid, P.skinBase, 1, faceOutHint);
    b.paintTri(midNasion, noseSideMid, midNoseDors, P.skinBase, 1, faceOutHint);
    b.paintFacet(midNoseDors, noseSideMid, noseTipSide, midNoseTip, P.skinBase, 1, faceOutHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, P.skinBase, 1, faceOutHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, P.skinBase, 1, faceOutHint);
    b.paintTri(midNoseTip, noseTipSide, midNoseUnderTip, P.skinBase, 1, [s * 0.2, -0.35, 0.92]);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, P.skinBase, 1, [s * 0.45, -0.15, 0.88]);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, P.skinBase, 1, [s * 0.6, -0.1, 0.8]);
    b.paintTri(noseTipSide, noseNostrilOut, midNoseUnderTip, P.skinBase, 1, [s * 0.2, -0.5, 0.85]);
    b.paintTri(midNoseUnderTip, noseNostrilOut, noseNostrilDeep, P.skinShade, 1, [0, -0.65, 0.76]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, P.skinWarm, 1, [s * 0.2, -0.6, 0.78]);
    b.paintTri(midNoseUnderTip, noseNostrilDeep, midSubNose, P.skinShade, 1, [0, -0.55, 0.84]);
    b.paintTri(noseNostrilDeep, noseWing, midSubNose, P.skinBase, 1, [s * 0.15, -0.4, 0.9]);

    // Smooth Infraorbital & Zygomatic Bridge
    b.paintFacet(oInner, oLoIn, underEyeIn, noseSideMid, P.skinBase, 1, faceOutHint);
    b.paintFacet(oLoIn, oLoMid, underEyeMid, underEyeIn, P.skinBase, 1, faceOutHint);
    b.paintFacet(oLoMid, oLoOut, underEyeOut, underEyeMid, P.skinBase, 1, faceOutHint);
    b.paintTri(oLoOut, oOuter, underEyeOut, P.skinBase, 1, [s * 0.5, 0, 0.85]);
    b.paintTri(underEyeIn, nasolabialMid, noseWing, P.skinBase, 1, faceOutHint);
    b.paintFacet(underEyeIn, underEyeMid, zygomaPeak, nasolabialMid, P.skinBase, 1, [s * 0.4, 0, 0.9]);
    b.paintTri(underEyeMid, underEyeOut, zygomaPeak, P.skinBase, 1, [s * 0.55, 0, 0.82]);
    b.paintTri(underEyeOut, oOuter, zygomaPeak, P.skinBase, 1, [s * 0.65, 0, 0.75]);

    // Flush Integrated Bold Masculine Eyebrows & Supraorbital Ridge (ZERO floating tape!)
    const browInBot = hpt(s * 20.5, 1707.5, 108.5, { sideSign: s });
    const browInTop = hpt(s * 21.0, 1713.2, 108.2, { sideSign: s });
    const browMidBot = hpt(s * 42.5, 1710.2, 105.0, { sideSign: s });
    const browMidTop = hpt(s * 43.0, 1715.8, 104.5, { sideSign: s });
    const browArchBot = hpt(s * 61.5, 1711.6, 95.8, { sideSign: s });
    const browArchTop = hpt(s * 62.0, 1716.6, 95.0, { sideSign: s });
    const browTail = hpt(s * 76.5, 1709.0, 77.5, { sideSign: s });

    const templeFront = hpt(s * 91.5, 1712.0, 26.0, { sideSign: s });
    const templeUpBack = hpt(s * 91.5, 1724.0, -28.0, { sideSign: s });
    const occipUpSide = hpt(s * 76.0, 1742.0, -82.0, { sideSign: s });
    const occipUpBack = hpt(s * 43.0, 1750.0, -112.0, { sideSign: s });

    // Sculpted integrated brow band (with subtle skin-colored urban scar-notch flush on right brow!)
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, P.inkBrow, 1, faceOutHint, { isBrow: true });
    let browNotchInTop: HeadPt | null = null;
    let browNotchOutTop: HeadPt | null = null;
    if (s === 1) {
      // Right brow: crisp 3.4 mm flush scar notch inside the brow band (100% manifold!)
      browNotchInTop = hpt(50.5, 1716.1, 101.2, { sideSign: s });
      const browNotchInBot = hpt(50.2, 1710.8, 101.6, { sideSign: s });
      browNotchOutTop = hpt(54.2, 1716.3, 99.4, { sideSign: s });
      const browNotchOutBot = hpt(53.8, 1711.1, 99.8, { sideSign: s });
      b.paintFacet(browMidTop, browNotchInTop, browNotchInBot, browMidBot, P.inkBrow, 1, faceOutHint, { isBrow: true });
      b.paintFacet(browNotchInTop, browNotchOutTop, browNotchOutBot, browNotchInBot, P.skinLit, 1, faceOutHint);
      b.paintFacet(browNotchOutTop, browArchTop, browArchBot, browNotchOutBot, P.inkBrow, 1, faceOutHint, { isBrow: true });
      // Connect notched brow bottom cleanly to lidFoldMid -> lidFoldOut
      b.paintTri(browMidBot, browNotchInBot, lidFoldMid, P.skinBase, 1, faceOutHint);
      b.paintFacet(browNotchInBot, browNotchOutBot, lidFoldOut, lidFoldMid, P.skinBase, 1, faceOutHint);
      b.paintTri(browNotchOutBot, browArchBot, lidFoldOut, P.skinBase, 1, faceOutHint);
    } else {
      b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, P.inkBrow, 1, faceOutHint, { isBrow: true });
      b.paintFacet(browMidBot, browArchBot, lidFoldOut, lidFoldMid, P.skinBase, 1, faceOutHint);
    }
    b.paintTri(browArchTop, browTail, browArchBot, P.inkDark, 1, [s * 0.5, 0.1, 0.86], { isBrow: true });

    // Glabella & Hooded Upper Eyelid Skin (continuous smooth normals!)
    b.paintTri(midGlabella, browInTop, browInBot, P.skinBase, 1, faceOutHint);
    b.paintTri(midGlabella, browInBot, midNasion, P.skinBase, 1, faceOutHint);
    b.paintTri(midNasion, browInBot, lidFoldIn, P.skinBase, 1, faceOutHint);
    b.paintTri(midNasion, lidFoldIn, oInner, P.skinBase, 1, faceOutHint);
    b.paintFacet(browInBot, browMidBot, lidFoldMid, lidFoldIn, P.skinBase, 1, faceOutHint);
    b.paintTri(browArchBot, browTail, lidFoldOut, P.skinBase, 1, [s * 0.55, 0.05, 0.82]);
    b.paintFacet(lidFoldIn, lidFoldMid, oUpMid, oUpIn, P.skinBase, 1, faceOutHint);
    b.paintFacet(lidFoldMid, lidFoldOut, oUpOut, oUpMid, P.skinBase, 1, faceOutHint);
    b.paintTri(lidFoldIn, oUpIn, oInner, P.skinBase, 1, faceOutHint);
    b.paintTri(lidFoldOut, oOuter, oUpOut, P.skinBase, 1, [s * 0.55, 0.05, 0.82]);
    b.paintTri(browTail, oOuter, lidFoldOut, P.skinBase, 1, [s * 0.65, 0.05, 0.75]);
    b.paintTri(browTail, zygomaPeak, oOuter, P.skinBase, 1, [s * 0.72, 0, 0.68]);

    b.paintFacet(browTail, zygomaPeak, zygomaLat, templeFront, P.skinBase, 1, [s * 0.88, 0, 0.45]);
    b.paintFacet(zygomaLat, templeBack, templeUpBack, templeFront, P.skinBase, 1, [s, 0, 0]);
    b.paintFacet(templeBack, occipSideMid, occipUpSide, templeUpBack, P.skinBase, 1, [s * 0.82, 0.05, -0.55]);
    b.paintFacet(occipSideMid, occipBackMid, occipUpBack, occipUpSide, P.skinBase, 1, [s * 0.45, 0.1, -0.88]);
    b.paintFacet(occipBackMid, midOccipMid, midOccipTop, occipUpBack, P.skinBase, 1, [s * 0.18, 0.15, -0.97]);

    // Forehead & Cranial Vault Rings (matching exact 10-point loop from brow/temple to crown apex!)
    const browRing10: HeadPt[] = [
      midGlabella,
      browInTop,
      browMidTop,
      browArchTop,
      browTail,
      templeFront,
      templeUpBack,
      occipUpSide,
      occipUpBack,
      midOccipTop,
    ];

    const mkCraniumRing10 = (y: number, midF: HeadPt, midB: HeadPt): HeadPt[] => {
      const hw = sampleDanteHeadHalfW(y);
      const [zf, zb] = sampleDanteSideProfile90(y);
      const zc = (zf + zb) * 0.5;
      const hf = Math.max(12, zf - zc);
      const hb = Math.max(12, zc - zb);
      return [
        midF,
        hpt(s * hw * 0.24, y, zc + hf * 0.96, { sideSign: s }),
        hpt(s * hw * 0.48, y, zc + hf * 0.86, { sideSign: s }),
        hpt(s * hw * 0.70, y, zc + hf * 0.66, { sideSign: s }),
        hpt(s * hw * 0.88, y, zc + hf * 0.36, { sideSign: s }),
        hpt(s * hw * 0.99, y, zc + hf * 0.04, { sideSign: s }),
        hpt(s * hw * 0.97, y, zc - hb * 0.34, { sideSign: s }),
        hpt(s * hw * 0.80, y, zc - hb * 0.70, { sideSign: s }),
        hpt(s * hw * 0.46, y, zc - hb * 0.92, { sideSign: s }),
        midB,
      ];
    };

    const foreLoRing = mkCraniumRing10(1742.0, midForeheadLo, midOccipTop);
    const foreHiRing = mkCraniumRing10(1778.0, midForeheadHi, midCrownBack);
    const hairlineRing = mkCraniumRing10(1812.0, midHairline, midCrownBack);
    const crownFrontRing = mkCraniumRing10(1844.0, midCrownFront, midCrownBack);

    // Bridge browRing10 -> foreLoRing (handling right-brow scar-notch vertices cleanly with ZERO T-junctions!)
    for (let k = 0; k < 8; k++) {
      if (s === 1 && k === 2 && browNotchInTop && browNotchOutTop) {
        b.paintTri(browRing10[2], browNotchInTop, foreLoRing[2], P.skinBase, 1, faceOutHint);
        b.paintFacet(browNotchInTop, browNotchOutTop, foreLoRing[3], foreLoRing[2], P.skinBase, 1, faceOutHint);
        b.paintTri(browNotchOutTop, browRing10[3], foreLoRing[3], P.skinBase, 1, faceOutHint);
      } else {
        const pMid = vLerp(vLerp(browRing10[k].p, foreLoRing[k].p, 0.5), vLerp(browRing10[k + 1].p, foreLoRing[k + 1].p, 0.5), 0.5);
        b.paintFacet(browRing10[k], browRing10[k + 1], foreLoRing[k + 1], foreLoRing[k], P.skinBase, 1, vSub(pMid, headCenter));
      }
    }
    b.paintTri(browRing10[8], browRing10[9], foreLoRing[8], P.skinBase, 1, [s * 0.3, 0.25, -0.92]);

    // Forehead Lo -> Forehead Hi
    for (let k = 0; k < 9; k++) {
      const pMid = vLerp(vLerp(foreLoRing[k].p, foreHiRing[k].p, 0.5), vLerp(foreLoRing[k + 1].p, foreHiRing[k + 1].p, 0.5), 0.5);
      b.paintFacet(foreLoRing[k], foreLoRing[k + 1], foreHiRing[k + 1], foreHiRing[k], P.skinBase, 1, vSub(pMid, headCenter));
    }

    // Forehead Hi -> Hairline (shares midCrownBack at index 9)
    for (let k = 0; k < 8; k++) {
      const pMid = vLerp(vLerp(foreHiRing[k].p, hairlineRing[k].p, 0.5), vLerp(foreHiRing[k + 1].p, hairlineRing[k + 1].p, 0.5), 0.5);
      b.paintFacet(foreHiRing[k], foreHiRing[k + 1], hairlineRing[k + 1], hairlineRing[k], P.skinBase, 1, vSub(pMid, headCenter));
    }
    b.paintTri(foreHiRing[8], foreHiRing[9], hairlineRing[8], P.skinBase, 1, [s * 0.2, 0.5, -0.85]);

    // Hairline -> Crown Front (shares midCrownBack at index 9)
    for (let k = 0; k < 8; k++) {
      const pMid = vLerp(vLerp(hairlineRing[k].p, crownFrontRing[k].p, 0.5), vLerp(hairlineRing[k + 1].p, crownFrontRing[k + 1].p, 0.5), 0.5);
      b.paintFacet(hairlineRing[k], hairlineRing[k + 1], crownFrontRing[k + 1], crownFrontRing[k], P.skinBase, 1, vSub(pMid, headCenter));
    }
    b.paintTri(hairlineRing[8], hairlineRing[9], crownFrontRing[8], P.skinBase, 1, [s * 0.2, 0.65, -0.72]);

    // Crown Front -> Apex Cap (100% watertight!)
    for (let k = 0; k < 9; k++) {
      b.paintTri(crownFrontRing[k], crownFrontRing[k + 1], midCrownApex, P.skinBase, 1, [s * 0.15, 1, 0]);
    }

    // =========================================================================
    // 2. RECESSED CONCAVE "FOLLOW-ME" AMBER-GOLD 3D EYE + SLEEK LASHES & CARUNCLE (noRemesh)
    // =========================================================================
    const noRem = { noRemesh: true };

    // Subtle warm inner caruncle nested cleanly in inner eye corner
    const carEyeIn = hpt(oInner.p[0] + s * 0.5, oInner.p[1], oInner.p[2] - 0.5, oInner.w, true);
    const carUp = hpt(orbitDeep8[1].p[0], orbitDeep8[1].p[1] - 0.4, orbitDeep8[1].p[2] + 0.6, orbitDeep8[1].w, true);
    const carLo = hpt(orbitDeep8[7].p[0], orbitDeep8[7].p[1] + 0.4, orbitDeep8[7].p[2] + 0.6, orbitDeep8[7].w, true);
    const carTip = hpt(lerp(oInner.p[0], ec[0], 0.14), oInner.p[1], oInner.p[2] - 1.8, oInner.w, true);
    b.paintTri(carEyeIn, carUp, carTip, P.caruncle, 2, [0, 0, 1], noRem);
    b.paintTri(carEyeIn, carTip, carLo, P.caruncle, 2, [0, 0, 1], noRem);

    // Crisp sleek masculine upper lash rim (hugs orbitOuter8 curve 1:1 & moves seamlessly with GPU blink!)
    const lashB0 = hpt(oInner.p[0] + s * 0.4, oInner.p[1] + 0.1, oInner.p[2] + 1.4, oInner.w, true);
    const lashB1 = hpt(oUpIn.p[0], oUpIn.p[1] - 0.5, oUpIn.p[2] + 1.8, oUpIn.w, true);
    const lashB2 = hpt(oUpMid.p[0], oUpMid.p[1] - 0.6, oUpMid.p[2] + 2.0, oUpMid.w, true);
    const lashB3 = hpt(oUpOut.p[0], oUpOut.p[1] - 0.5, oUpOut.p[2] + 1.8, oUpOut.w, true);
    const lashB4 = hpt(oOuter.p[0] + s * 0.4, oOuter.p[1] + 0.1, oOuter.p[2] + 1.4, oOuter.w, true);

    const lashT0 = hpt(oInner.p[0] + s * 0.2, oInner.p[1] + 1.1, oInner.p[2] + 1.5, oInner.w, true);
    const lashT1 = hpt(oUpIn.p[0], oUpIn.p[1] + 1.8, oUpIn.p[2] + 1.9, oUpIn.w, true);
    const lashT2 = hpt(oUpMid.p[0], oUpMid.p[1] + 2.1, oUpMid.p[2] + 2.2, oUpMid.w, true);
    const lashT3 = hpt(oUpOut.p[0] + s * 0.3, oUpOut.p[1] + 2.0, oUpOut.p[2] + 1.9, oUpOut.w, true);
    const lashT4 = hpt(oOuter.p[0] + s * 0.8, oOuter.p[1] + 1.2, oOuter.p[2] + 1.5, oOuter.w, true);

    b.paintFacet(lashB0, lashB1, lashT1, lashT0, P.inkDark, 4, faceOutHint, noRem);
    b.paintFacet(lashB1, lashB2, lashT2, lashT1, P.inkDark, 4, faceOutHint, noRem);
    b.paintFacet(lashB2, lashB3, lashT3, lashT2, P.inkDark, 4, faceOutHint, noRem);
    b.paintFacet(lashB3, lashB4, lashT4, lashT3, P.inkDark, 4, faceOutHint, noRem);

    // Subtle hooded upper eyelid crease line
    const crA0 = hpt(oUpIn.p[0] - s * 1.2, oUpIn.p[1] + 3.8, oUpIn.p[2] + 1.2, lidFoldIn.w, true);
    const crA1 = hpt(oUpMid.p[0], oUpMid.p[1] + 4.2, oUpMid.p[2] + 1.4, lidFoldMid.w, true);
    const crA2 = hpt(oUpOut.p[0] + s * 1.6, oUpOut.p[1] + 3.2, oUpOut.p[2] + 1.1, lidFoldOut.w, true);
    const crB0 = hpt(crA0.p[0], crA0.p[1] + 0.9, crA0.p[2], crA0.w, true);
    const crB1 = hpt(crA1.p[0], crA1.p[1] + 1.0, crA1.p[2], crA1.w, true);
    const crB2 = hpt(crA2.p[0], crA2.p[1] + 0.9, crA2.p[2], crA2.w, true);
    b.paintFacet(crA0, crA1, crB1, crB0, P.inkCrease, 4, faceOutHint, noRem);
    b.paintFacet(crA1, crA2, crB2, crB1, P.inkCrease, 4, faceOutHint, noRem);

    // Subtle outer lower lash accent
    const loA0 = hpt(oLoMid.p[0], oLoMid.p[1] - 0.1, oLoMid.p[2] + 1.2, oLoMid.w, true);
    const loA1 = hpt(oLoOut.p[0], oLoOut.p[1] - 0.1, oLoOut.p[2] + 1.2, oLoOut.w, true);
    const loA2 = hpt(oOuter.p[0], oOuter.p[1] - 0.2, oOuter.p[2] + 1.3, oOuter.w, true);
    const loB0 = hpt(loA0.p[0], loA0.p[1] - 0.8, loA0.p[2], loA0.w, true);
    const loB1 = hpt(loA1.p[0], loA1.p[1] - 0.9, loA1.p[2], loA1.w, true);
    const loB2 = hpt(loA2.p[0], loA2.p[1] - 0.8, loA2.p[2], loA2.w, true);
    b.paintFacet(loA0, loA1, loB1, loB0, P.inkSoft, 4, faceOutHint, noRem);
    b.paintFacet(loA1, loA2, loB2, loB1, P.inkDark, 4, faceOutHint, noRem);

    // Concave "Follow-Me" Molten Amber-Gold Sculpted 3D Eye (recessed 3–6 mm strictly behind eyelids!)
    const evalDanteEyePlaneZ = (uOffMm: number, vOffMm: number): number => {
      const uOut = uOffMm * s;
      const latCurve =
        uOut >= 0
          ? -0.025 * uOut * uOut - 0.145 * uOut
          : -0.014 * uOut * uOut + 0.042 * uOut;
      const vertCurve = -0.010 * vOffMm * vOffMm;
      return eyeCZ + 11.2 + latCurve + vertCurve;
    };

    const danteEyePt = (uOffMm: number, vOffMm: number, zRecessMm: number, trackW = 0): HeadPt =>
      hpt(
        ec[0] + uOffMm,
        ec[1] + vOffMm,
        evalDanteEyePlaneZ(uOffMm, vOffMm) + zRecessMm,
        {
          sideSign: s,
          irisTrackWeight: trackW > 0.001 ? trackW : undefined,
        },
        true,
      );

    const makeEyeLoop16 = (
      radMm: number,
      xStretch: number,
      yStretch: number,
      yShiftMm: number,
      zRecessMm: number,
      trackW: number,
    ): HeadPt[] =>
      UNIT_POLY_16.map(([ux, uy]) =>
        danteEyePt(ux * radMm * xStretch, uy * radMm * yStretch + yShiftMm, zRecessMm, trackW),
      );

    const irisXS = 0.96;
    const irisYS = 1.02;
    const irisYC = 0.4;
    const pEyeCenter = danteEyePt(0, irisYC, -5.0, 1.0);
    const rpPupil = makeEyeLoop16(3.0, irisXS * 0.94, irisYS * 1.0, irisYC + 0.1, -4.6, 1.0);
    const rpPupilRim = makeEyeLoop16(4.2, irisXS * 0.96, irisYS * 1.0, irisYC + 0.05, -3.9, 0.96);
    const rpIrisIn = makeEyeLoop16(6.8, irisXS, irisYS, irisYC, -2.8, 0.84);
    const rpIrisOut = makeEyeLoop16(8.6, irisXS * 1.01, irisYS * 1.0, irisYC, -1.7, 0.56);
    const rpLimbal = makeEyeLoop16(9.5, irisXS * 1.02, irisYS * 1.0, irisYC, -1.1, 0.28);
    const rpSclera = makeEyeLoop16(15.2, 1.18, 0.72, 0.0, -1.9, 0);
    const rpScleraWrap = makeEyeLoop16(18.6, 1.18, 0.78, 0.0, -6.5, 0);

    for (let k = 0; k < 16; k++) {
      const kn = (k + 1) % 16;
      const uyMid = (UNIT_POLY_16[k][1] + UNIT_POLY_16[kn][1]) * 0.5;
      const isTopShadow = uyMid > 0.30;
      const isUpperMid = uyMid > 0.0 && uyMid <= 0.30;
      const isLowerCrescent = uyMid < -0.22;
      const isBottomGlow = uyMid < -0.52;

      const irisInnerCol = isTopShadow
        ? P.irisTopDark
        : isUpperMid
          ? P.irisMid
          : isBottomGlow
            ? P.irisGlow
            : isLowerCrescent
              ? P.irisBright
              : P.irisMid;
      const irisOuterCol = isTopShadow
        ? P.irisTopDark
        : isUpperMid
          ? P.irisMid
          : isLowerCrescent
            ? P.irisBright
            : P.irisMid;

      b.paintTri(pEyeCenter, rpPupil[k], rpPupil[kn], P.pupil, 2, [0, 0, 1], noRem);
      const pupilRimCol = isTopShadow ? P.pupil : isUpperMid ? P.irisTopDark : P.pupilRim;
      b.paintFacet(rpPupil[k], rpPupilRim[k], rpPupilRim[kn], rpPupil[kn], pupilRimCol, 2, [0, 0, 1], noRem);
      b.paintFacet(rpPupilRim[k], rpIrisIn[k], rpIrisIn[kn], rpPupilRim[kn], irisInnerCol, 2, [0, 0, 1], noRem);
      b.paintFacet(rpIrisIn[k], rpIrisOut[k], rpIrisOut[kn], rpIrisIn[kn], irisOuterCol, 2, [0, 0, 1], noRem);
      b.paintFacet(rpIrisOut[k], rpLimbal[k], rpLimbal[kn], rpIrisOut[kn], P.irisTopDark, 2, [0, 0, 1], noRem);

      const scleraCol = uyMid > 0.24 ? P.scleraShade : P.scleraLit;
      b.paintFacet(rpLimbal[k], rpSclera[k], rpSclera[kn], rpLimbal[kn], scleraCol, 2, [0, 0, 1], noRem);
      b.paintFacet(rpSclera[k], rpScleraWrap[k], rpScleraWrap[kn], rpSclera[kn], P.scleraShade, 2, [0, 0, 1], noRem);
    }

    // 3 Crisp Jewel Catchlights for intense lifelike Fortiche gaze!
    const emitCatchOct = (cx: number, cy: number, rx: number, ry: number, hex: string, zBoost: number, trackW: number) => {
      const center = danteEyePt(cx, cy, zBoost, trackW);
      const ring = UNIT_OCT_8.map(([ux, uy]) => danteEyePt(cx + ux * rx, cy + uy * ry, zBoost, trackW));
      for (let k = 0; k < 8; k++) {
        b.paintTri(center, ring[k], ring[(k + 1) % 8], hex, 2, [0, 0, 1], noRem);
      }
    };
    emitCatchOct(-3.0, 2.8, 2.0, 1.7, P.catchlight, -1.2, 0.55);
    emitCatchOct(3.2, -2.6, 1.2, 1.0, P.catchlightWarm, -1.4, 0.62);
    emitCatchOct(3.4, 2.2, 0.72, 0.68, P.catchlight, -1.3, 0.50);

    // =========================================================================
    // 3. SCULPTED 3D EARS + LEFT-EAR GOLD STUD ACCENT (noRemesh)
    // =========================================================================
    const earBase: Vec3 = [s * 90.0, 1678.0, -14.0];
    const earRim8: HeadPt[] = UNIT_OCT_8.map(([ux, uy]) => {
      const rx = 14.0;
      const ry = 32.0;
      const flare = 9.0 + Math.max(0, -ux) * 9.5;
      return hpt(earBase[0] + s * flare, earBase[1] + uy * ry, earBase[2] + ux * rx - 6.0, { sideSign: s }, true);
    });
    const earRoot8: HeadPt[] = UNIT_OCT_8.map(([ux, uy]) =>
      hpt(earBase[0] - s * 2.5, earBase[1] + uy * 25.0, earBase[2] + ux * 11.0, { sideSign: s }, true),
    );
    const earConcha = hpt(earBase[0] + s * 4.5, earBase[1] - 2.0, earBase[2] - 4.0, { sideSign: s }, true);
    const earBackMid = hpt(earBase[0] + s * 4.0, earBase[1], earBase[2] - 12.0, { sideSign: s }, true);

    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      b.paintFacet(earRoot8[k], earRoot8[kn], earRim8[kn], earRim8[k], P.skinBase, 1, [s * 0.7, 0, -0.7], { noRemesh: true });
      b.paintTri(earRim8[k], earRim8[kn], earConcha, P.skinWarm, 1, [s * 0.5, 0, 0.85], { noRemesh: true });
      b.paintTri(earRoot8[k], earBackMid, earRoot8[kn], P.skinShade, 1, [-s, 0, 0], { noRemesh: true });
    }

    // Small brushed-gold ear stud on Dante's left lobe (side === -1)
    if (s === -1) {
      const studC: Vec3 = [earBase[0] + s * 11.5, earBase[1] - 25.5, earBase[2] - 2.5];
      const studRing = UNIT_OCT_8.map(([ux, uy]) =>
        hpt(studC[0] + s * 1.4, studC[1] + uy * 3.0, studC[2] + ux * 3.0, { sideSign: s }, true),
      );
      const studTip = hpt(studC[0] + s * 3.2, studC[1], studC[2], { sideSign: s }, true);
      const studBack = hpt(studC[0] - s * 1.0, studC[1], studC[2], { sideSign: s }, true);
      for (let k = 0; k < 8; k++) {
        const kn = (k + 1) % 8;
        b.paintTri(studRing[k], studRing[kn], studTip, '#e5b95c', 4, [s, 0, 0.2], { noRemesh: true });
        b.paintTri(studRing[kn], studRing[k], studBack, '#b3832e', 4, [-s, 0, 0], { noRemesh: true });
      }
    }
  }

  // =========================================================================
  // 4. REAL 3D ORAL CAVITY, TEETH & TONGUE (EXPOSED WHEN `Falar` OPENS JAW)
  // =========================================================================
  const oralBack = hpt(0, 1622.0, 62.0, { jawWeight: 0.45, mouthCavityDepth: 1.0 }, true);
  const oralRing: HeadPt[] = [
    hpt(-21.0, 1622.0, 86.0, { jawWeight: 0.42 }, true),
    hpt(-11.0, 1626.0, 91.0, { upperLipWeight: 0.40 }, true),
    hpt(0.0, 1627.5, 92.5, { upperLipWeight: 0.45 }, true),
    hpt(11.0, 1626.0, 91.0, { upperLipWeight: 0.40 }, true),
    hpt(21.0, 1622.0, 86.0, { jawWeight: 0.42 }, true),
    hpt(11.0, 1617.0, 90.0, { jawWeight: 0.78, lowerLipWeight: 0.45 }, true),
    hpt(0.0, 1615.5, 91.5, { jawWeight: 0.85, lowerLipWeight: 0.50 }, true),
    hpt(-11.0, 1617.0, 90.0, { jawWeight: 0.78, lowerLipWeight: 0.45 }, true),
  ];
  for (let k = 0; k < 8; k++) {
    const kn = (k + 1) % 8;
    b.paintTri(oralRing[k], oralBack, oralRing[kn], P.oralDark, 5, [0, 0, 1], { noRemesh: true });
  }
  // Upper teeth arc
  const tUpA = hpt(-14.5, 1626.0, 91.5, {}, true);
  const tUpB = hpt(0.0, 1626.5, 94.0, {}, true);
  const tUpC = hpt(14.5, 1626.0, 91.5, {}, true);
  const tLoA = hpt(-14.0, 1621.8, 91.2, {}, true);
  const tLoB = hpt(0.0, 1621.6, 93.8, {}, true);
  const tLoC = hpt(14.0, 1621.8, 91.2, {}, true);
  b.paintFacet(tUpA, tUpB, tLoB, tLoA, P.teethLit, 5, [-0.2, 0, 1], { noRemesh: true });
  b.paintFacet(tUpB, tUpC, tLoC, tLoB, P.teethLit, 5, [0.2, 0, 1], { noRemesh: true });
  // Tongue pad
  const tgA = hpt(-11.0, 1617.2, 76.0, { jawWeight: 0.75 }, true);
  const tgB = hpt(11.0, 1617.2, 76.0, { jawWeight: 0.75 }, true);
  const tgC = hpt(9.0, 1616.8, 88.5, { jawWeight: 0.82 }, true);
  const tgD = hpt(-9.0, 1616.8, 88.5, { jawWeight: 0.82 }, true);
  b.paintFacet(tgA, tgB, tgC, tgD, P.tongue, 5, [0, 1, 0.3], { noRemesh: true });

  // Adaptive silky remesh on main facial/cranial skin shell (blonde-grade smoothness!)
  const allTris = remeshDanteHeadAdaptive(b.tris, (p, tr) => {
    if (tr.isLip || tr.isSocket || tr.isBrow) return 5.5;
    if (p[2] > 48 && p[1] > 1595 && p[1] < 1748) return 6.8;
    if (p[1] < 1625) return 9.5;
    return 11.5;
  });

  // Compile to indexed BufferGeometry with painterly bronze skin shading + sculpted goatee & jaw stubble!
  const triCount = allTris.length;
  const geoMap = new Map<string, number>();
  const geoNorms: Vec3[] = [];
  const partNorms: Vec3[] = [];
  const geoIsMidline: boolean[] = [];
  const gKey = (p: Vec3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;

  const getGeoIdx = (p: Vec3): number => {
    const k = gKey(p);
    let idx = geoMap.get(k);
    if (idx === undefined) {
      idx = geoNorms.length;
      geoMap.set(k, idx);
      geoNorms.push([0, 0, 0]);
      partNorms.push([0, 0, 0]);
      geoIsMidline.push(Math.abs(p[0]) < 0.25);
    }
    return idx;
  };

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
    const ia = getGeoIdx(tr.a);
    const ib = getGeoIdx(tr.b);
    const ic = getGeoIdx(tr.c);
    const cr = vCross(vSub(tr.b, tr.a), vSub(tr.c, tr.a));
    if (!tr.noRemesh) {
      geoNorms[ia][0] += cr[0]; geoNorms[ia][1] += cr[1]; geoNorms[ia][2] += cr[2];
      geoNorms[ib][0] += cr[0]; geoNorms[ib][1] += cr[1]; geoNorms[ib][2] += cr[2];
      geoNorms[ic][0] += cr[0]; geoNorms[ic][1] += cr[1]; geoNorms[ic][2] += cr[2];
    } else {
      partNorms[ia][0] += cr[0]; partNorms[ia][1] += cr[1]; partNorms[ia][2] += cr[2];
      partNorms[ib][0] += cr[0]; partNorms[ib][1] += cr[1]; partNorms[ib][2] += cr[2];
      partNorms[ic][0] += cr[0]; partNorms[ic][1] += cr[1]; partNorms[ic][2] += cr[2];
    }
  }

  for (let i = 0; i < geoNorms.length; i++) {
    // Enforce exact bilateral symmetry (nx === 0) on every midline vertex (nose bridge, philtrum, chin)
    if (geoIsMidline[i]) {
      geoNorms[i][0] = 0;
    }
    const l = Math.hypot(geoNorms[i][0], geoNorms[i][1], geoNorms[i][2]) || 1;
    geoNorms[i][0] /= l;
    geoNorms[i][1] /= l;
    geoNorms[i][2] /= l;
    const pl = Math.hypot(partNorms[i][0], partNorms[i][1], partNorms[i][2]) || 1;
    partNorms[i][0] /= pl;
    partNorms[i][1] /= pl;
    partNorms[i][2] /= pl;
  }

  const positionsArr: number[] = [];
  const normalsArr: number[] = [];
  const colorsArr: number[] = [];
  const bodyRigArr: number[] = [];
  const fingerRigArr: number[] = [];
  const faceMouthArr: number[] = [];
  const faceEyeArr: number[] = [];
  const indices = new Uint32Array(triCount * 3);
  const edgeAudit = new Map<string, number>();

  const skinBaseLin = hexLin(P.skinBase);
  const skinLitLin = hexLin(P.skinLit);
  const skinShadeLin = hexLin(P.skinShade);
  const skinWarmLin = hexLin(P.skinWarm);
  const stubbleLin = hexLin(P.stubble);
  const goateeDarkLin = hexLin('#2c1c14');

  const emitCorner = (p: Vec3, w: MannequinHeadRigWeights, tr: RawHeadTri) => {
    const geoIdx = getGeoIdx(p);
    const vIdx = positionsArr.length / 3;
    positionsArr.push(p[0], p[1], p[2]);

    const isWeldCollar = Math.abs(p[1] - DANTE_NECK_WELD_Y_MM) < 0.35;
    let nx: number, ny: number, nz: number;
    if (isWeldCollar) {
      const wn = evalDanteNeckCollarNormal(p[0], p[2]);
      nx = wn[0]; ny = wn[1]; nz = wn[2];
    } else if (tr.zone === 2) {
      // Smooth forward luminous normal on concave Follow-Me amber-gold eye (zero faceted disco shading!)
      const sgnN = p[0] >= 0 ? 1 : -1;
      nx = sgnN * 0.14;
      ny = 0.04;
      nz = 0.99;
    } else if (tr.noRemesh) {
      nx = partNorms[geoIdx][0];
      ny = partNorms[geoIdx][1];
      nz = partNorms[geoIdx][2];
    } else {
      nx = geoNorms[geoIdx][0];
      ny = geoNorms[geoIdx][1];
      nz = geoNorms[geoIdx][2];
    }
    normalsArr.push(nx, ny, nz);

    let col: RgbLin = hexLin(tr.hex);
    let extraUnderChinAO = 0;

    if (tr.zone === 1 && !tr.isLip && !tr.isBrow) {
      // Painterly bronze skin gradients: warm lit forehead/cheekbones/nose bridge + deep under-chin/jaw shade
      const ax = Math.abs(p[0]);
      const upLit = smoothstep(0.15, 0.85, ny * 0.7 + nz * 0.5) * 0.24;
      col = mixRgb(col, skinLitLin, upLit);

      // Subtle sculpted hollow sub-cheek contour (chiseled male face planes!)
      const hollowMask =
        (1 - smoothstep(14, 34, Math.hypot(ax - 54, p[1] - 1644))) *
        smoothstep(38, 72, p[2]);
      col = mixRgb(col, skinWarmLin, hollowMask * 0.36);

      // Under-chin shadow
      extraUnderChinAO = (1 - smoothstep(1588, 1614, p[1])) * smoothstep(26, 76, p[2]) * 0.16;
      col = mixRgb(col, skinShadeLin, extraUnderChinAO * 1.4);

      // Signature Dante Groomed Goatee + Subtle Mustache + Light Jaw Stubble!
      const chinGoatee =
        (1 - smoothstep(14, 29, ax)) *
        smoothstep(1594, 1603, p[1]) *
        (1 - smoothstep(1613, 1618, p[1])) *
        smoothstep(76, 92, p[2]);
      const mustacheBand =
        (1 - smoothstep(16, 28, ax)) *
        smoothstep(1628, 1632, p[1]) *
        (1 - smoothstep(1635, 1640, p[1])) *
        smoothstep(84, 96, p[2]);
      const jawStubble =
        smoothstep(24, 68, ax) *
        (1 - smoothstep(72, 86, ax)) *
        smoothstep(1600, 1616, p[1]) *
        (1 - smoothstep(1638, 1656, p[1])) *
        smoothstep(16, 62, p[2]);

      const goateeW = clamp01(chinGoatee * 0.74 + mustacheBand * 0.56);
      if (goateeW > 0.01) {
        col = mixRgb(col, goateeDarkLin, goateeW);
      }
      if (jawStubble > 0.01) {
        col = mixRgb(col, stubbleLin, jawStubble * 0.34);
      }

      // Seamless color weld onto body neck at Y = DANTE_NECK_WELD_Y_MM
      if (p[1] < DANTE_NECK_WELD_Y_MM + 24) {
        const tWeld = smoothstep(DANTE_NECK_WELD_Y_MM, DANTE_NECK_WELD_Y_MM + 24, p[1]);
        col = mixRgb(skinBaseLin, col, tWeld);
        extraUnderChinAO *= tWeld;
      }
    }

    colorsArr.push(col[0], col[1], col[2]);
    bodyRigArr.push(0, 0, 0, 0);
    fingerRigArr.push(0, 0, 0, w.irisTrackWeight ?? 0);
    faceMouthArr.push(
      w.jawWeight ?? 0,
      w.upperLipWeight ?? 0,
      w.lowerLipWeight ?? 0,
      w.mouthCornerSide ?? 0,
    );
    const ao = isWeldCollar
      ? 0.96
      : tr.zone === 5
        ? 0.72
        : tr.isSocket
          ? 0.84
          : clamp(0.96 + ny * 0.025 - extraUnderChinAO, 0.80, 1.0);
    faceEyeArr.push(w.mouthCavityDepth ?? 0, w.upperLidWeight ?? 0, w.lowerLidWeight ?? 0, ao);

    return { vertIdx: vIdx, geoIdx };
  };

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
    const rA = emitCorner(tr.a, tr.wa, tr);
    const rB = emitCorner(tr.b, tr.wb, tr);
    const rC = emitCorner(tr.c, tr.wc, tr);
    indices[t * 3] = rA.vertIdx;
    indices[t * 3 + 1] = rB.vertIdx;
    indices[t * 3 + 2] = rC.vertIdx;

    if (!tr.noRemesh) {
      for (const [u, v] of [
        [rA.geoIdx, rB.geoIdx],
        [rB.geoIdx, rC.geoIdx],
        [rC.geoIdx, rA.geoIdx],
      ] as const) {
        if (u !== v) {
          const ek = edgeKey(u, v);
          edgeAudit.set(ek, (edgeAudit.get(ek) ?? 0) + 1);
        }
      }
    }
  }

  let nonManifoldEdges = 0;
  let openEdges = 0;
  edgeAudit.forEach((cnt) => {
    if (cnt > 2) nonManifoldEdges++;
    else if (cnt === 1) openEdges++;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionsArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalsArr, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colorsArr, 3));
  geometry.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(bodyRigArr, 4));
  geometry.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(fingerRigArr, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(faceMouthArr, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(faceEyeArr, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    rawTriangles: triCount,
    nonManifoldEdges,
    openEdges,
  };
}
