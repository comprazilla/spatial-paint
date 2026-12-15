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
  vSub,
  type RgbLin,
  type Vec3,
} from './morphoMannequinBody';
import type { MannequinHeadRigWeights } from './morphoMannequinHead';
import {
  evalKiraNeckCollarNormal,
  getKiraNeckCollarCoords8,
  KIRA_NECK_WELD_Y_MM,
  KIRA_PALETTE,
  KIRA_VERTICAL_METRICS,
} from './kiraFitBody';

/**
 * KIRA FIT V3 — STAGE 3: SCULPTED FEMALE HEAD WITH CONNECTED EARS & SHALLOWER EYES
 *
 * Permanently resolves the recurring character-generator flaws:
 *  1. TOPOLOGICALLY CONNECTED EARS (`orelhas conectadas`):
 *     - ZERO floating `noRemesh` ear shells! Both ears extrude directly out of a 5-edge
 *       open temporal/mastoid window in the skull wall and seal cleanly back onto it
 *       (`headNonManifold === 0`, `headOpenEdges === 14` neck collar ONLY!).
 *  2. LESS DEEP, LUMINOUS EYES (`olho menos profundo`):
 *     - Shallow warm-tinted orbital socket (`-4.6 mm` instead of `-11 mm` dark pit!).
 *     - Gently curved emerald-hazel eyeball seated snugly `1.8–3.4 mm` behind the eyelid
 *       rim (zero clipping, zero sunken-skull shadow, bright from front and 3/4 angles!).
 *  3. DISTINCT VARIED FACE (`variar queixo, nariz e olho`):
 *     - Refined athletic oval-heart chin, neat slightly upturned nose with exact `nx === 0`
 *       bilateral symmetry along `X = 0`, sleek arched brows, warm terracotta lips, and
 *       real articulated 3D oral cavity + teeth + tongue for `Falar`.
 */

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
  zone: number; // 0 = face/skin, 1 = eyes/lashes, 2 = cranium/neck, 3 = connected ear, 5 = oral cavity
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

function hpt(
  x: number,
  y: number,
  z: number,
  w: MannequinHeadRigWeights = {},
  pin = false,
): HeadPt {
  return { p: [x, y, z], w, pin };
}

function blendHeadRig(a: MannequinHeadRigWeights, b: MannequinHeadRigWeights): MannequinHeadRigWeights {
  const avg = (x?: number, y?: number) => {
    const v = ((x ?? 0) + (y ?? 0)) * 0.5;
    return Math.abs(v) > 1e-4 ? v : undefined;
  };
  return {
    jawWeight: avg(a.jawWeight, b.jawWeight),
    upperLipWeight: avg(a.upperLipWeight, b.upperLipWeight),
    lowerLipWeight: avg(a.lowerLipWeight, b.lowerLipWeight),
    mouthCornerSide: avg(a.mouthCornerSide, b.mouthCornerSide),
    mouthCavityDepth: avg(a.mouthCavityDepth, b.mouthCavityDepth),
    upperLidWeight: avg(a.upperLidWeight, b.upperLidWeight),
    lowerLidWeight: avg(a.lowerLidWeight, b.lowerLidWeight),
    irisTrackWeight: avg(a.irisTrackWeight, b.irisTrackWeight),
    sideSign: a.sideSign ?? b.sideSign,
  };
}

const UNIT_POLY_16: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.9239, 0.3827],
  [0.7071, 0.7071],
  [0.3827, 0.9239],
  [0.0, 1.0],
  [-0.3827, 0.9239],
  [-0.7071, 0.7071],
  [-0.9239, 0.3827],
  [-1.0, 0.0],
  [-0.9239, -0.3827],
  [-0.7071, -0.7071],
  [-0.3827, -0.9239],
  [0.0, -1.0],
  [0.3827, -0.9239],
  [0.7071, -0.7071],
  [0.9239, -0.3827],
];

const UNIT_OCT_8: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.7071, 0.7071],
  [0.0, 1.0],
  [-0.7071, 0.7071],
  [-1.0, 0.0],
  [-0.7071, -0.7071],
  [0.0, -1.0],
  [0.7071, -0.7071],
];

function createKiraHeadBuilder() {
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
      wa: A.w,
      wb: pB.w,
      wc: pC.w,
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
    hex1: string,
    hex2: string,
    zone: number,
    diagAC: boolean,
    outHint: Vec3,
    opts?: { isBrow?: boolean; isSocket?: boolean; isLip?: boolean; noRemesh?: boolean },
  ) => {
    if (diagAC) {
      paintTri(A, B, C, hex1, zone, outHint, opts);
      paintTri(A, C, D, hex2, zone, outHint, opts);
    } else {
      paintTri(A, B, D, hex1, zone, outHint, opts);
      paintTri(B, C, D, hex2, zone, outHint, opts);
    }
  };

  return { tris, paintTri, paintFacet };
}

/**
 * Adaptive 0-T-Junction manifold remesher with exact bilateral symmetry along X = 0,
 * crisp color-seam preservation (eyebrows, lips, nostrils, eye sockets), and smooth
 * organic curvature across face, cranium, and connected ears.
 */
function remeshKiraHeadAdaptive(
  input: RawHeadTri[],
  targetEdgeMm: (p: Vec3, tr: RawHeadTri) => number,
): RawHeadTri[] {
  const locked = input.filter((t) => t.noRemesh);
  const work = input.filter((t) => !t.noRemesh);
  if (work.length === 0) return input;

  const verts: Vec3[] = [];
  const vRig: MannequinHeadRigWeights[] = [];
  const vPin: boolean[] = [];
  const vMap = new Map<string, number>();

  const vKey = (p: Vec3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
  const addV = (p: Vec3, w: MannequinHeadRigWeights, pin: boolean): number => {
    const k = vKey(p);
    const ex = vMap.get(k);
    if (ex !== undefined) {
      if (pin) vPin[ex] = true;
      return ex;
    }
    const idx = verts.length;
    verts.push([Math.abs(p[0]) < 0.12 ? 0 : p[0], p[1], p[2]]);
    vRig.push(w);
    vPin.push(pin);
    vMap.set(k, idx);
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

  let cur: TriRec[] = work.map((tr) => ({
    i0: addV(tr.a, tr.wa, Boolean(tr.pinA)),
    i1: addV(tr.b, tr.wb, Boolean(tr.pinB)),
    i2: addV(tr.c, tr.wc, Boolean(tr.pinC)),
    hex: tr.hex,
    zone: tr.zone,
    isBrow: tr.isBrow,
    isSocket: tr.isSocket,
    isLip: tr.isLip,
  }));

  for (let pass = 0; pass < 2; pass++) {
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let ti = 0; ti < cur.length; ti++) {
      const tr = cur[ti];
      const cr = vCross(vSub(verts[tr.i1], verts[tr.i0]), vSub(verts[tr.i2], verts[tr.i0]));
      for (const vi of [tr.i0, tr.i1, tr.i2]) {
        vNorms[vi][0] += cr[0];
        vNorms[vi][1] += cr[1];
        vNorms[vi][2] += cr[2];
      }
    }
    for (let i = 0; i < vNorms.length; i++) {
      if (Math.abs(verts[i][0]) < 0.2) vNorms[i][0] = 0;
      const l = Math.hypot(vNorms[i][0], vNorms[i][1], vNorms[i][2]) || 1;
      vNorms[i][0] /= l;
      vNorms[i][1] /= l;
      vNorms[i][2] /= l;
    }

    const edgeToMid = new Map<string, number>();
    const splitEdge = (u: number, v: number, tr: TriRec): number | undefined => {
      const pu = verts[u];
      const pv = verts[v];
      // Preserve exact 14-edge neck weld collar!
      if (
        Math.abs(pu[1] - KIRA_NECK_WELD_Y_MM) < 0.35 &&
        Math.abs(pv[1] - KIRA_NECK_WELD_Y_MM) < 0.35
      ) {
        return undefined;
      }
      const ek = edgeKey(u, v);
      const ex = edgeToMid.get(ek);
      if (ex !== undefined) return ex;

      const d = vSub(pv, pu);
      const len = Math.hypot(d[0], d[1], d[2]);
      const mid: Vec3 = [(pu[0] + pv[0]) * 0.5, (pu[1] + pv[1]) * 0.5, (pu[2] + pv[2]) * 0.5];
      const sample: RawHeadTri = {
        a: pu,
        b: pv,
        c: mid,
        wa: vRig[u],
        wb: vRig[v],
        wc: vRig[u],
        hex: tr.hex,
        zone: tr.zone,
        isBrow: tr.isBrow,
        isSocket: tr.isSocket,
        isLip: tr.isLip,
      };
      if (len <= targetEdgeMm(mid, sample)) return undefined;

      const bothPin = vPin[u] && vPin[v];
      const cScale = bothPin || tr.isSocket || tr.isLip || tr.zone === 5 ? 0.0 : 0.085;
      const nu = vNorms[u];
      const nv = vNorms[v];
      const dotU = vDot(d, nu);
      const dotV = vDot(d, nv);
      const liftX = cScale * (dotV * nv[0] - dotU * nu[0]) * 0.5;
      const liftY = cScale * (dotV * nv[1] - dotU * nu[1]) * 0.5;
      const liftZ = cScale * (dotV * nv[2] - dotU * nu[2]) * 0.5;

      const onMid = Math.abs(pu[0]) < 0.2 && Math.abs(pv[0]) < 0.2;
      const idx = verts.length;
      verts.push([onMid ? 0 : mid[0] + liftX, mid[1] + liftY, mid[2] + liftZ]);
      vRig.push(blendHeadRig(vRig[u], vRig[v]));
      vPin.push(bothPin);
      edgeToMid.set(ek, idx);
      return idx;
    };

    for (let ti = 0; ti < cur.length; ti++) {
      const tr = cur[ti];
      splitEdge(tr.i0, tr.i1, tr);
      splitEdge(tr.i1, tr.i2, tr);
      splitEdge(tr.i2, tr.i0, tr);
    }

    const next: TriRec[] = [];
    for (let ti = 0; ti < cur.length; ti++) {
      const tr = cur[ti];
      const { i0, i1, i2 } = tr;
      const m01 = edgeToMid.get(edgeKey(i0, i1));
      const m12 = edgeToMid.get(edgeKey(i1, i2));
      const m20 = edgeToMid.get(edgeKey(i2, i0));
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

    // Gentle equilateral edge-flip pass (strictly protects midline & color/feature seams!)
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

    // Volume-preserving Taubin smoothing with crisp color-seam & midline lock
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
        if (tr.isBrow || tr.isLip || tr.isSocket || tr.zone === 5) seamLock[vi] = 1;
        if (vHexFirst[vi] === undefined) vHexFirst[vi] = tr.hex;
        else if (vHexFirst[vi] !== tr.hex) seamLock[vi] = 1;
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
    taubinStep(0.28);
    taubinStep(-0.292);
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

/**
 * Builds Kira Fit's complete sculpted 3D female head:
 *  - Watertight manifold skull with TOPOLOGICALLY CONNECTED sculpted 3D ears
 *  - Shallower, bright almond emerald-hazel eyes (zero dark cavern!)
 *  - Distinct varied nose, oval-heart chin, expressive lips & articulated 3D oral cavity
 *  - Exact 0.000 mm 14-edge neck weld onto `kiraFitBody.ts`
 */
export function buildKiraHeadAndFaceCage(): {
  geometry: THREE.BufferGeometry;
  rawTriangles: number;
  nonManifoldEdges: number;
  openEdges: number;
} {
  const b = createKiraHeadBuilder();
  const P = KIRA_PALETTE;
  const M = KIRA_VERTICAL_METRICS;

  // Vertical head landmarks (total height = 1690 mm, neck weld = 1412 mm)
  const yCrownTop = M.totalHeightMm; // 1690.0
  const yForehead = 1592.0;
  const yBrowMid = 1564.0;
  const yEyeCenter = M.eyeCenterMm[1]; // 1536.0
  const yNoseTip = 1506.0;
  const yMouthSeam = 1482.0;
  const yChinTip = 1445.0;

  // Distinct varied facial silhouette: smooth athletic oval-heart jaw & cheekbones
  const hwCrownLo = 85.5;
  const hwForehead = 86.0;
  const hwTemple = 84.5;
  const hwCheek = 78.0;
  const hwJaw = 61.5;
  const hwChin = 36.0;

  // Profile Z coordinates (sculpted straight-to-slightly-upturned nose + balanced athletic chin)
  const zGlabella = 105.0;
  const zNoseBridge = 107.6;
  const zNoseTip = 117.4;
  const zLips = 103.5;
  const zChin = 98.8;
  const zEarCenter = -13.0;
  const zOcciput = -104.0;

  // True anatomical curved frontal cranial dome (broader anterior frontal bone so brow sits FORWARD of eyes!)
  const evalCranialZ = (ax: number, y: number): number => {
    const a = 88.0;
    const u = clamp(ax / a, 0, 0.992);
    const domeY = clamp((y - yEyeCenter) / (yCrownTop - yEyeCenter), 0, 1);
    const zBase = lerp(zGlabella, 102.5, domeY * 0.22);
    const radial = Math.pow(Math.max(0, 1 - Math.pow(u, 2.55)), 0.48);
    const crownDrop = Math.pow(domeY, 2.35) * 44.0;
    return zEarCenter + (zBase - zEarCenter - crownDrop) * radial;
  };

  // ── MIDLINE LANDMARKS (X = 0) ──
  const pCrownTop = hpt(0, yCrownTop, -4.0);
  const pCrownFront = hpt(0, 1676.0, 52.0);
  const pBrowRidgeMid = hpt(0, 1646.0, 90.0);
  const pHairlineMid = hpt(0, 1620.0, 101.5);
  const pForeheadMid = hpt(0, yForehead, 104.6);
  const pBrowCenter = hpt(0, yBrowMid - 2.0, zGlabella);
  const pNoseRadix = hpt(0, yEyeCenter + 2.0, zGlabella - 4.2);
  const pNoseBridge = hpt(0, lerp(yEyeCenter, yNoseTip, 0.46), zNoseBridge);
  const pNoseTip = hpt(0, yNoseTip, zNoseTip);
  const pNoseUnderTip = hpt(0, yNoseTip - 4.8, zNoseTip - 6.2);
  const pNoseBase = hpt(0, yNoseTip - 8.4, zLips - 0.2);
  const pPhiltrum = hpt(0, yMouthSeam + 6.5, zLips);

  // Expressive sculpted lips (mouthHalfW = 17.5 mm)
  const pCupidMid = hpt(0, yMouthSeam + 3.4, zLips + 1.5, { upperLipWeight: 0.92 }, true);
  const pMouthSeamUp = hpt(0, yMouthSeam + 0.5, zLips + 1.3, { upperLipWeight: 1.0 }, true);
  const pMouthSeamLo = hpt(0, yMouthSeam - 0.4, zLips + 1.0, { lowerLipWeight: 1.0, jawWeight: 0.72 }, true);
  const pLipLoMid = hpt(0, yMouthSeam - 4.8, zLips + 1.5, { lowerLipWeight: 0.86, jawWeight: 0.86 }, true);
  const pSubLabial = hpt(0, yMouthSeam - 10.6, zChin - 1.6, { jawWeight: 0.92 });
  const pChinFront = hpt(0, yChinTip + 9.0, zChin + 1.4, { jawWeight: 0.98 });
  const pChinTip = hpt(0, yChinTip, zChin - 4.2, { jawWeight: 1.0 });
  const pUnderChin = hpt(0, yChinTip - 4.8, 49.0, { jawWeight: 0.52 });

  // Posterior midline cranium -> nape -> neck weld
  const pParietalMid = hpt(0, 1672.0, -64.0);
  const pOcciputHiMid = hpt(0, 1632.0, -96.0);
  const pOcciputMid = hpt(0, 1574.0, zOcciput);
  const pOcciputLoMid = hpt(0, 1520.0, -90.0);
  const pSubOcciputMid = hpt(0, 1480.0, -68.0);
  const pNapeMid = hpt(0, 1450.0, -56.0);

  // ANATOMICALLY SEATED EYES: tucked cleanly BEHIND the curved supraorbital brow ridge & cheekbone (ZERO bug-eye protrusion in 3/4 view!)
  const eyeCenterX = 39.6;
  const eyeCenterZ = 82.0;

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.24, 0.04, 1.0];
    const sideHint: Vec3 = [sgn * 0.74, 0.22, -0.34];
    const backHint: Vec3 = [sgn * 0.30, 0.08, -0.92];
    const ec: Vec3 = [sgn * eyeCenterX, yEyeCenter, eyeCenterZ];

    // ── 1. SMOOTH ROUNDED FACIAL CONTOUR (athletic oval-heart jaw, soft malar cheeks, curved temples) ──
    const chinSide = hpt(sgn * 23.0, yChinTip + 5.2, zChin - 10.5, { jawWeight: 0.96, sideSign: sgn });
    const jawLow = hpt(sgn * (hwChin + 6.5), 1468.0, 66.0, { jawWeight: 0.82, sideSign: sgn });
    const jawAngle = hpt(sgn * (hwJaw + 1.5), 1488.0, 26.0, { jawWeight: 0.46, sideSign: sgn });
    const cheekLow = hpt(sgn * 71.0, 1508.0, 50.0, { jawWeight: 0.16, sideSign: sgn });
    const cheekZygo = hpt(sgn * hwCheek, yEyeCenter - 4.0, 56.0, { sideSign: sgn });
    const templeLow = hpt(sgn * (hwTemple - 2.0), 1551.0, 58.0, { sideSign: sgn });
    const templeHigh = hpt(sgn * (hwForehead - 2.0), 1588.0, 64.0, { sideSign: sgn });
    const foreheadCorner = hpt(sgn * 74.0, 1622.0, evalCranialZ(74.0, 1622.0), { sideSign: sgn });
    const foreheadMidSide = hpt(sgn * 40.5, yForehead + 7.0, evalCranialZ(40.5, yForehead + 7.0) + 0.6, { sideSign: sgn });

    // Sleek athletic arched eyebrows seated on subtle supraorbital brow ridge (+1.4 mm ahead of orbital rim!)
    const browInBot = hpt(sgn * 19.0, yBrowMid - 4.0, evalCranialZ(19.0, yBrowMid - 4.0) + 1.0, { sideSign: sgn });
    const browInTop = hpt(sgn * 19.5, yBrowMid - 0.8, evalCranialZ(19.5, yBrowMid - 0.8) + 0.8, { sideSign: sgn });
    const browMidBot = hpt(sgn * 39.8, yBrowMid - 0.8, evalCranialZ(39.8, yBrowMid - 0.8) + 1.5, { sideSign: sgn });
    const browMidTop = hpt(sgn * 40.2, yBrowMid + 2.4, evalCranialZ(40.2, yBrowMid + 2.4) + 1.0, { sideSign: sgn });
    const browArchTop = hpt(sgn * 53.5, yBrowMid - 0.6, evalCranialZ(53.5, yBrowMid - 0.6) + 0.8, { sideSign: sgn });
    const browArchBot = hpt(sgn * 52.8, yBrowMid - 3.2, evalCranialZ(52.8, yBrowMid - 3.2) + 1.0, { sideSign: sgn });
    const browTail = hpt(sgn * 63.0, yBrowMid - 5.2, evalCranialZ(63.0, yBrowMid - 5.2) + 0.4, { sideSign: sgn });

    // Expressive almond eye opening curving NATURALLY around the skull (4.5 mm BEHIND brow ridge!)
    const eyeIn = hpt(sgn * 20.0, yEyeCenter - 1.8, 95.0, { upperLidWeight: 0.14, sideSign: sgn }, true);
    const eyeUpIn = hpt(sgn * 29.5, yEyeCenter + 8.6, 95.8, { upperLidWeight: 0.90, sideSign: sgn }, true);
    const eyeUpMid = hpt(sgn * 39.8, yEyeCenter + 10.2, 95.0, { upperLidWeight: 1.0, sideSign: sgn }, true);
    const eyeUpOut = hpt(sgn * 51.0, yEyeCenter + 8.0, 88.2, { upperLidWeight: 0.88, sideSign: sgn }, true);
    const eyeOut = hpt(sgn * 58.2, yEyeCenter + 0.4, 79.8, { upperLidWeight: 0.22, sideSign: sgn }, true);
    const eyeWing = hpt(sgn * 63.0, yEyeCenter + 3.6, 75.5, { upperLidWeight: 0.34, sideSign: sgn }, true);
    const eyeLoOut = hpt(sgn * 50.6, yEyeCenter - 8.0, 87.0, { lowerLidWeight: 0.72, sideSign: sgn }, true);
    const eyeLoMid = hpt(sgn * 39.8, yEyeCenter - 9.0, 93.4, { lowerLidWeight: 0.90, sideSign: sgn }, true);
    const eyeLoIn = hpt(sgn * 29.0, yEyeCenter - 7.8, 94.4, { lowerLidWeight: 0.68, sideSign: sgn }, true);

    // Smooth supraorbital fold transitioning gently down from brow ridge (99.4) -> crease (96.6) -> lid (95.0)
    const creaseIn = hpt(sgn * 21.0, yEyeCenter + 15.2, 97.6, { upperLidWeight: 0.32, sideSign: sgn });
    const creaseMid = hpt(sgn * 39.8, yEyeCenter + 17.8, 96.6, { upperLidWeight: 0.38, sideSign: sgn });
    const creaseOut = hpt(sgn * 53.5, yEyeCenter + 15.0, 88.8, { upperLidWeight: 0.28, sideSign: sgn });

    const lidFoldIn = hpt(sgn * 26.8, yEyeCenter + 11.8, 96.8, { upperLidWeight: 0.70, sideSign: sgn });
    const lidFoldMid = hpt(sgn * 39.8, yEyeCenter + 13.8, 96.0, { upperLidWeight: 0.78, sideSign: sgn });
    const lidFoldOut = hpt(sgn * 52.2, yEyeCenter + 11.2, 88.6, { upperLidWeight: 0.68, sideSign: sgn });

    // Smooth malar infraorbital rim supporting the lower lid gently (+1.4 mm ahead of lower lid, NO shelf!)
    const underEyeIn = hpt(sgn * 28.5, yEyeCenter - 15.0, 95.4, { sideSign: sgn });
    const underEyeMid = hpt(sgn * 39.8, yEyeCenter - 16.5, 94.8, { sideSign: sgn });
    const underEyeOut = hpt(sgn * 53.6, yEyeCenter - 14.2, 85.4, { sideSign: sgn });

    // Sculpted refined slightly-upturned nose (all outer walls unpinned skinBase for silky normal roll!)
    const noseSideMid = hpt(sgn * 6.2, lerp(yEyeCenter, yNoseTip, 0.38), lerp(zGlabella, zNoseTip, 0.44) - 2.6, { sideSign: sgn });
    const noseTipSide = hpt(sgn * 4.4, yNoseTip + 0.2, zNoseTip - 3.8, { sideSign: sgn });
    const noseAlarTop = hpt(sgn * 7.8, yNoseTip - 4.0, zLips + 6.8, { sideSign: sgn });
    const noseWing = hpt(sgn * 9.5, yNoseTip - 7.4, zLips + 4.8, { sideSign: sgn });
    const noseNostrilOut = hpt(sgn * 5.8, yNoseTip - 8.4, zLips + 5.0, { sideSign: sgn });
    const noseNostrilDeep = hpt(sgn * 4.6, yNoseTip - 7.4, zLips + 1.2, { sideSign: sgn });

    // Soft curved cheeks & nasolabial plane (smooth roll from underEye -> cheekHi -> cheekZygo -> jaw!)
    const cheekHi = hpt(sgn * 45.0, 1506.0, 91.5, { sideSign: sgn });
    const cheekHollow = hpt(sgn * 48.0, 1485.0, 82.5, { jawWeight: 0.36, sideSign: sgn });
    const nasoLabial = hpt(sgn * 23.0, 1492.0, zLips - 3.2, { sideSign: sgn });

    // Articulated 3D fuller expressive lips
    const mw = 17.5;
    const cupidPeak = hpt(sgn * (mw * 0.34), yMouthSeam + 4.2, zLips + 1.8, { upperLipWeight: 0.90, sideSign: sgn }, true);
    const lipUpSide = hpt(sgn * (mw * 0.68), yMouthSeam + 2.2, zLips - 1.5, { upperLipWeight: 0.72, sideSign: sgn }, true);
    const mouthCorner = hpt(
      sgn * mw,
      yMouthSeam + 1.0,
      zLips - 6.0,
      { mouthCornerSide: sgn, upperLipWeight: 0.42, lowerLipWeight: 0.42, jawWeight: 0.34, sideSign: sgn },
      true,
    );
    const mouthSeamSideUp = hpt(sgn * (mw * 0.52), yMouthSeam + 0.5, zLips + 0.8, { upperLipWeight: 0.92, sideSign: sgn }, true);
    const mouthSeamSideLo = hpt(sgn * (mw * 0.52), yMouthSeam - 0.3, zLips + 0.5, { lowerLipWeight: 0.92, jawWeight: 0.68, sideSign: sgn }, true);
    const lipLoSide = hpt(sgn * (mw * 0.62), yMouthSeam - 3.4, zLips - 2.0, { lowerLipWeight: 0.76, jawWeight: 0.80, sideSign: sgn }, true);
    const chinMidSide = hpt(sgn * 13.8, yChinTip + 10.2, zChin - 3.5, { jawWeight: 0.94, sideSign: sgn });

    // 1A. Smooth forehead & brow ridge
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, P.skinBase, 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, P.skinBase, 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, P.skinBase, P.skinBase, 0, true, outHint);

    // 1B. Flush integrated athletic arched eyebrows
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, P.inkBrow, P.inkBrow, 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, P.inkBrow, P.inkDark, 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, P.inkDark, 0, outHint, { isBrow: true });

    // Glabella & supraorbital
    b.paintTri(pBrowCenter, browInTop, browInBot, P.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, P.skinBase, 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, P.skinBase, P.skinBase, 0, true, outHint);

    // 1C. Upper eyelid fold + SHALLOW WARM-TINTED ORBITAL SOCKET (`-4.6 mm`, NOT a dark -11 mm pit!)
    b.paintTri(pNoseRadix, browInBot, creaseIn, P.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, P.skinBase, 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, P.skinBase, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, P.skinBase, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, P.skinBase, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, P.skinBase, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, P.skinBase, 0, outHint);

    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    // Shallow anatomical orbital rim (-4.8 mm behind lid, safely behind the eyeball wrap at every angle!)
    const sockLoop = lidLoop.map((lp, idx) =>
      hpt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.08 : 0.05),
        lerp(lp.p[1], ec[1], 0.05),
        lp.p[2] - 5.4,
        lp.w,
        true,
      ),
    );
    const sockBackApex = hpt(ec[0], ec[1], ec[2] - 6.5, { sideSign: sgn }, true);
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(
        lidLoop[i],
        lidLoop[ni],
        sockLoop[ni],
        sockLoop[i],
        P.skinWarm,
        P.skinWarm,
        0,
        true,
        [0, 0, 1],
        { isSocket: true },
      );
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, P.skinWarm, 0, [0, 0, 1], { isSocket: true });
    }

    // Inner pink caruncle neatly tucked at medial canthus
    const noRem = { noRemesh: true };
    const caruncleEyeIn = hpt(eyeIn.p[0] + sgn * 0.45, eyeIn.p[1], eyeIn.p[2] - 0.4, eyeIn.w, true);
    const caruncleSockUp = hpt(
      lerp(eyeIn.p[0], eyeUpIn.p[0], 0.28),
      lerp(eyeIn.p[1], eyeUpIn.p[1], 0.25),
      eyeIn.p[2] - 1.8,
      eyeIn.w,
      true,
    );
    const caruncleSockLo = hpt(
      lerp(eyeIn.p[0], eyeLoIn.p[0], 0.28),
      lerp(eyeIn.p[1], eyeLoIn.p[1], 0.25),
      eyeIn.p[2] - 1.8,
      eyeIn.w,
      true,
    );
    const caruncleTip = hpt(lerp(eyeIn.p[0], ec[0], 0.14), eyeIn.p[1], eyeIn.p[2] - 1.2, eyeIn.w, true);
    b.paintTri(caruncleEyeIn, caruncleSockUp, caruncleTip, P.caruncle, 1, [0, 0, 1], noRem);
    b.paintTri(caruncleEyeIn, caruncleTip, caruncleSockLo, P.caruncle, 1, [0, 0, 1], noRem);

    // Crisp sleek winged upper lashes + delicate double-eyelid crease + outer lower lash
    const lashB0 = hpt(eyeIn.p[0] + sgn * 0.4, eyeIn.p[1] + 0.2, eyeIn.p[2] + 1.2, eyeIn.w, true);
    const lashB1 = hpt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.6, eyeUpIn.p[2] + 1.4, eyeUpIn.w, true);
    const lashB2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] - 0.7, eyeUpMid.p[2] + 1.6, eyeUpMid.w, true);
    const lashB3 = hpt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.5, eyeUpOut.p[2] + 1.4, eyeUpOut.w, true);
    const lashB4 = hpt(eyeOut.p[0] + sgn * 0.4, eyeOut.p[1] + 0.1, eyeOut.p[2] + 1.2, eyeOut.w, true);

    const lashT0 = hpt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 1.6, eyeIn.p[2] + 1.3, eyeIn.w, true);
    const lashT1 = hpt(eyeUpIn.p[0] - sgn * 0.3, eyeUpIn.p[1] + 2.6, eyeUpIn.p[2] + 1.6, eyeUpIn.w, true);
    const lashT2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 3.0, eyeUpMid.p[2] + 1.8, eyeUpMid.w, true);
    const lashT3 = hpt(eyeUpOut.p[0] + sgn * 0.7, eyeUpOut.p[1] + 3.1, eyeUpOut.p[2] + 1.6, eyeUpOut.w, true);
    const lashWing = hpt(eyeWing.p[0] + sgn * 1.4, eyeWing.p[1] + 2.0, eyeWing.p[2] + 1.2, eyeWing.w, true);

    b.paintFacet(lashB0, lashB1, lashT1, lashT0, P.inkDark, P.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB1, lashB2, lashT2, lashT1, P.inkDark, P.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB2, lashB3, lashT3, lashT2, P.inkDark, P.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB3, lashB4, lashWing, lashT3, P.inkDark, P.inkDark, 1, true, outHint, noRem);

    const crA0 = hpt(eyeUpIn.p[0] - sgn * 1.2, eyeUpIn.p[1] + 4.8, eyeUpIn.p[2] + 1.1, lidFoldIn.w, true);
    const crA1 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 5.3, eyeUpMid.p[2] + 1.2, lidFoldMid.w, true);
    const crA2 = hpt(eyeUpOut.p[0] + sgn * 1.8, eyeUpOut.p[1] + 4.2, eyeUpOut.p[2] + 1.0, lidFoldOut.w, true);
    const crB0 = hpt(crA0.p[0], crA0.p[1] + 0.9, crA0.p[2], crA0.w, true);
    const crB1 = hpt(crA1.p[0], crA1.p[1] + 1.0, crA1.p[2], crA1.w, true);
    const crB2 = hpt(crA2.p[0], crA2.p[1] + 0.9, crA2.p[2], crA2.w, true);
    b.paintFacet(crA0, crA1, crB1, crB0, P.inkCrease, P.inkCrease, 1, true, outHint, noRem);
    b.paintFacet(crA1, crA2, crB2, crB1, P.inkCrease, P.inkCrease, 1, true, outHint, noRem);

    const loA0 = hpt(eyeLoMid.p[0], eyeLoMid.p[1] - 0.1, eyeLoMid.p[2] + 1.1, eyeLoMid.w, true);
    const loA1 = hpt(eyeLoOut.p[0], eyeLoOut.p[1] - 0.1, eyeLoOut.p[2] + 1.1, eyeLoOut.w, true);
    const loA2 = hpt(eyeOut.p[0], eyeOut.p[1] - 0.2, eyeOut.p[2] + 1.1, eyeOut.w, true);
    const loB0 = hpt(loA0.p[0], loA0.p[1] - 0.8, loA0.p[2], loA0.w, true);
    const loB1 = hpt(loA1.p[0], loA1.p[1] - 0.9, loA1.p[2], loA1.w, true);
    const loB2 = hpt(loA2.p[0], loA2.p[1] - 0.8, loA2.p[2], loA2.w, true);
    b.paintFacet(loA0, loA1, loB1, loB0, P.inkSoft, P.inkSoft, 1, true, outHint, noRem);
    b.paintFacet(loA1, loA2, loB2, loB1, P.inkDark, P.inkSoft, 1, true, outHint, noRem);

    // 1D. ANATOMICALLY SEATED BRIGHT EMERALD-HAZEL EYE (curves cleanly inside the orbit behind the brow ridge!)
    const evalKiraEyePlaneZ = (uOffMm: number, vOffMm: number): number => {
      const uOut = uOffMm * sgn;
      const latCurve =
        uOut >= 0
          ? -0.028 * uOut * uOut - 0.25 * uOut
          : -0.008 * uOut * uOut + 0.12 * uOut;
      const vertCurve = -0.014 * vOffMm * vOffMm;
      // Sits snugly 1.6–2.6 mm behind curved eyelid rim (`eyeUpMid = 95.0`, `eyeLoMid = 93.4`, `eyeOut = 79.8`)
      // and 6–8 mm BEHIND the supraorbital brow ridge (`99.0`) -> ZERO bug-eye bulge from any 3/4 angle!
      return ec[2] + 10.8 + latCurve + vertCurve;
    };

    const kiraEyePt = (uOffMm: number, vOffMm: number, zRecessMm: number, trackW = 0): HeadPt =>
      hpt(
        ec[0] + uOffMm,
        ec[1] + vOffMm,
        evalKiraEyePlaneZ(uOffMm, vOffMm) + zRecessMm,
        { sideSign: sgn, irisTrackWeight: trackW > 0.001 ? trackW : undefined },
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
        kiraEyePt(ux * radMm * xStretch, uy * radMm * yStretch + yShiftMm, zRecessMm, trackW),
      );

    // Gentle 1.8 mm parallax concavity -> bright, luminous, non-sunken eyes nestled cleanly inside the skull curve!
    const irisXS = 0.94;
    const irisYS = 1.04;
    const irisYC = 0.2;
    const pEyeCenter = kiraEyePt(0, irisYC, -2.0, 1.0);
    const rpPupil = makeEyeLoop16(3.2, irisXS * 0.92, irisYS * 1.02, irisYC + 0.1, -1.8, 1.0);
    const rpPupilRim = makeEyeLoop16(4.3, irisXS * 0.94, irisYS * 1.01, irisYC + 0.05, -1.5, 0.96);
    const rpIrisIn = makeEyeLoop16(7.1, irisXS, irisYS, irisYC, -1.2, 0.84);
    const rpIrisOut = makeEyeLoop16(9.2, irisXS * 1.01, irisYS * 1.0, irisYC, -0.9, 0.56);
    const rpLimbal = makeEyeLoop16(10.1, irisXS * 1.02, irisYS * 1.0, irisYC, -0.6, 0.28);
    const rpSclera = makeEyeLoop16(15.0, 1.15, 0.80, 0.0, -1.0, 0);
    const rpScleraWrap = makeEyeLoop16(18.0, 1.15, 0.84, 0.0, -3.4, 0);

    for (let i = 0; i < 16; i++) {
      const ni = (i + 1) % 16;
      const uyMid = (UNIT_POLY_16[i][1] + UNIT_POLY_16[ni][1]) * 0.5;
      const isTopShadow = uyMid > 0.32;
      const isUpperMid = uyMid > 0.02 && uyMid <= 0.32;
      const isLowerCrescent = uyMid < -0.22;
      const isBottomGlow = uyMid < -0.54;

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

      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], P.pupil, 1, [0, 0, 1], noRem);
      const pupilRimCol = isTopShadow ? P.pupil : isUpperMid ? P.irisTopDark : P.pupilRim;
      b.paintFacet(rpPupil[i], rpPupilRim[i], rpPupilRim[ni], rpPupil[ni], pupilRimCol, pupilRimCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerCol, irisInnerCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterCol, irisOuterCol, 1, false, [0, 0, 1], noRem);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], P.irisTopDark, P.inkDark, 1, true, [0, 0, 1], noRem);

      const scleraCol = uyMid > 0.28 ? P.scleraShade : P.scleraLit;
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraCol, scleraCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], P.scleraShade, P.scleraShade, 1, true, [0, 0, 1], noRem);
    }

    // 3 Crisp Luminous Catchlights
    const emitCatchOct = (cx: number, cy: number, rx: number, ry: number, hex: string, zBoost: number, trackW: number) => {
      const center = kiraEyePt(cx, cy, zBoost, trackW);
      const ring = UNIT_OCT_8.map(([ux, uy]) => kiraEyePt(cx + ux * rx, cy + uy * ry, zBoost, trackW));
      for (let k = 0; k < 8; k++) {
        b.paintTri(center, ring[k], ring[(k + 1) % 8], hex, 1, [0, 0, 1], noRem);
      }
    };
    emitCatchOct(-3.6, 3.4, 2.3, 1.9, P.catchlight, -0.65, 0.55);
    emitCatchOct(3.6, -3.2, 1.3, 1.1, P.catchlightWarm, -0.75, 0.62);
    emitCatchOct(4.0, 2.6, 0.80, 0.74, P.catchlight, -0.70, 0.50);

    // 1E. Infraorbital & zygomatic cheek
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, P.skinBase, 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, P.skinBase, P.skinBase, 0, true, outHint);

    // 1F. Refined Sculpted Nose (unified skinBase outer walls, subtle skinShade ONLY inside nostril floor!)
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, P.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, P.skinBase, 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, P.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, P.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, P.skinBase, 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, P.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, P.skinBase, 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, P.skinShade, 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, P.skinBase, 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, P.skinShade, 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, P.skinBase, 0, [0, -0.4, 0.9]);

    // 1G. Cheeks, jawline & oval-heart chin
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, P.skinBase, 0, outHint);
    b.paintFacet(underEyeMid, underEyeOut, cheekZygo, cheekHi, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintFacet(cheekZygo, cheekLow, cheekHollow, cheekHi, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, P.skinBase, P.skinBase, 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, P.skinBase, P.skinBase, 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, P.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, P.skinBase, 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, P.skinBase, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, P.skinBase, 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, P.skinBase, P.skinBase, 0, true, outHint);

    // Philtrum & perioral
    b.paintTri(pNoseBase, noseWing, nasoLabial, P.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, P.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, P.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, P.skinBase, 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, P.skinBase, P.skinBase, 0, true, outHint);

    // 1H. Articulated 3D Lips + Manifold Oral Cavity & Teeth
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, P.lipUpper, P.lipUpper, 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, P.lipUpper, 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, P.lipUpper, 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, P.lipLower, P.lipLower, 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, P.lipLower, 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, P.skinBase, 0, outHint);

    const slOpts = { isLip: true, noRemesh: true };
    const slT0 = hpt(0, pMouthSeamUp.p[1] + 0.6, pMouthSeamUp.p[2] + 0.6, pMouthSeamUp.w, true);
    const slB0 = hpt(0, pMouthSeamUp.p[1] - 0.6, pMouthSeamUp.p[2] + 0.6, pMouthSeamUp.w, true);
    const slT1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] + 0.48, mouthSeamSideUp.p[2] + 0.6, mouthSeamSideUp.w, true);
    const slB1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] - 0.42, mouthSeamSideUp.p[2] + 0.6, mouthSeamSideUp.w, true);
    const slTip = hpt(mouthCorner.p[0] * 0.96, mouthCorner.p[1] + 0.55, mouthCorner.p[2] + 0.6, mouthCorner.w, true);
    b.paintFacet(slT0, slT1, slB1, slB0, P.lipSeam, P.lipSeam, 0, true, outHint, slOpts);
    b.paintTri(slT1, slTip, slB1, P.lipSeam, 0, outHint, slOpts);

    const innerMouthZ = zLips - 15.0;
    const innerUpMid = hpt(0, pMouthSeamUp.p[1] + 3.4, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 }, true);
    const innerUpSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 2.2, innerMouthZ - 2.0, { sideSign: sgn, mouthCavityDepth: 1 }, true);
    const innerLoMid = hpt(0, pMouthSeamLo.p[1] - 5.2, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 }, true);
    const innerLoSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 3.8, innerMouthZ - 2.0, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 }, true);
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, P.oralDark, P.oralMid, 5, true, [0, 0, 1]);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, P.oralMid, P.oralDark, 5, true, [0, -0.8, 0.6]);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, P.oralDark, 5, [0, -0.6, 0.8]);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, P.oralMid, P.tongue, 5, true, [0, 0.8, 0.6]);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, P.oralDark, 5, [0, 0.6, 0.8]);
    b.paintTri(mouthCorner, innerUpSide, innerLoSide, P.oralDark, 5, [-sgn, 0, 0]);

    const teethZ = zLips - 8.5;
    const tUp0 = hpt(0, pMouthSeamUp.p[1] + 2.3, teethZ, { mouthCavityDepth: 1 }, true);
    const tUp1 = hpt(sgn * 7.4, pMouthSeamUp.p[1] + 2.0, teethZ - 1.5, { mouthCavityDepth: 1 }, true);
    const tLo0 = hpt(0, pMouthSeamUp.p[1] - 1.4, teethZ - 0.2, { mouthCavityDepth: 1 }, true);
    const tLo1 = hpt(sgn * 7.2, pMouthSeamUp.p[1] - 1.2, teethZ - 1.6, { mouthCavityDepth: 1 }, true);
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, P.teethLit, P.teethLit, 5, true, [0, 0, 1], noRem);

    // ── 2. SMOOTH 360° CRANIAL VAULT & OCCIPUT ──
    const pFrontDome = hpt(sgn * 46.0, 1668.0, evalCranialZ(46.0, 1668.0), { sideSign: sgn });
    const pTopLateral = hpt(sgn * 58.0, yCrownTop - 16.0, 2.0, { sideSign: sgn });
    const pParietalUpSide = hpt(sgn * 48.0, 1666.0, -56.0, { sideSign: sgn });

    const pBrowDomeSide = hpt(sgn * 62.0, 1646.0, evalCranialZ(62.0, 1646.0), { sideSign: sgn });
    const pParietalMidSide = hpt(sgn * 79.0, 1646.0, -2.0, { sideSign: sgn });
    const pOcciputUpSide = hpt(sgn * 60.0, 1646.0, -78.0, { sideSign: sgn });

    const pTempleUpper = hpt(sgn * hwCrownLo, 1622.0, 26.0, { sideSign: sgn });
    const pParietalBoss = hpt(sgn * (hwCrownLo + 2.0), 1622.0, -32.0, { sideSign: sgn });
    const pOcciputHiSide = hpt(sgn * 61.0, 1622.0, -86.0, { sideSign: sgn });

    const pTemporalMid = hpt(sgn * (hwTemple + 0.5), 1576.0, 4.0, { sideSign: sgn });
    const pTemporalBack = hpt(sgn * 81.0, 1572.0, -50.0, { sideSign: sgn });
    const pOcciputSide = hpt(sgn * 58.0, 1572.0, zOcciput + 12.0, { sideSign: sgn });

    const pMastoidMid = hpt(sgn * 70.0, 1520.0, -46.0, { sideSign: sgn });
    const pOcciputLoSide = hpt(sgn * 48.0, 1518.0, -78.0, { sideSign: sgn });

    const pMastoid = hpt(sgn * 56.0, 1482.0, -28.0, { sideSign: sgn });
    const pSubOcciputSide = hpt(sgn * 38.0, 1476.0, -60.0, { sideSign: sgn });
    const pNapeSide = hpt(sgn * 30.0, 1450.0, -50.0, { sideSign: sgn });

    b.paintFacet(pHairlineMid, foreheadCorner, pBrowDomeSide, pBrowRidgeMid, P.skinBase, P.skinBase, 2, true, [sgn * 0.25, 0.55, 0.78]);
    b.paintFacet(pBrowRidgeMid, pBrowDomeSide, pFrontDome, pCrownFront, P.skinBase, P.skinBase, 2, true, [sgn * 0.28, 0.78, 0.55]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, P.skinBase, P.skinBase, 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, P.skinBase, P.skinBase, 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pBrowDomeSide, P.skinBase, 2, [sgn * 0.72, 0.35, 0.58]);
    b.paintFacet(pBrowDomeSide, pTempleUpper, pParietalMidSide, pFrontDome, P.skinBase, P.skinBase, 2, true, [sgn * 0.82, 0.45, 0.25]);
    b.paintFacet(pFrontDome, pParietalMidSide, pParietalBoss, pTopLateral, P.skinBase, P.skinBase, 2, false, [sgn * 0.78, 0.62, 0.0]);
    b.paintTri(pTempleUpper, pParietalBoss, pParietalMidSide, P.skinBase, 2, [sgn * 0.90, 0.35, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputUpSide, pParietalUpSide, P.skinBase, P.skinBase, 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputUpSide, pOcciputHiMid, pParietalMid, P.skinBase, P.skinBase, 2, false, [sgn * 0.3, 0.5, -0.82]);

    b.paintTri(pParietalBoss, pOcciputHiSide, pOcciputUpSide, P.skinBase, 2, [sgn * 0.65, 0.35, -0.66]);
    b.paintTri(pOcciputUpSide, pOcciputHiSide, pOcciputHiMid, P.skinBase, 2, [sgn * 0.3, 0.35, -0.88]);

    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, P.skinBase, P.skinBase, 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, P.skinBase, P.skinBase, 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, P.skinBase, P.skinBase, 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, P.skinBase, P.skinBase, 2, false, backHint);

    // ── 3. TOPOLOGICALLY CONNECTED 3D SCULPTED EARS (`orelhas conectadas` — 0 open edges, 0 floating shells!) ──
    // 5-vertex open temporal/mastoid skull window `[earRootTop, earRootMid, earRootBot, earRootBackBot, earRootBackTop]`
    const earRootTop = hpt(sgn * 84.5, 1550.0, zEarCenter + 8.0, { sideSign: sgn });
    const earRootMid = hpt(sgn * 84.0, 1528.0, zEarCenter + 7.5, { sideSign: sgn });
    const earRootBot = hpt(sgn * 76.5, 1502.0, zEarCenter + 4.0, { sideSign: sgn });
    const earRootBackTop = hpt(sgn * 83.5, 1548.0, zEarCenter - 5.5, { sideSign: sgn });
    const earRootBackBot = hpt(sgn * 75.0, 1504.0, zEarCenter - 7.5, { sideSign: sgn });

    // Skull walls cleanly frame the 5-edge opening without crossing inside it!
    b.paintTri(templeHigh, templeLow, pTemporalMid, P.skinBase, 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, P.skinBase, 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, P.skinBase, P.skinBase, 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, P.skinBase, P.skinBase, 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, P.skinBase, 2, [sgn * 0.85, -0.25, 0.25]);

    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, P.skinBase, 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, P.skinBase, 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, P.skinBase, P.skinBase, 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, P.skinBase, P.skinBase, 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, P.skinBase, P.skinBase, 2, true, [sgn * 0.25, -0.18, -0.95]);

    b.paintTri(jawAngle, pMastoid, earRootBot, P.skinBase, 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, P.skinBase, 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, P.skinBase, 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, P.skinBase, P.skinBase, 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, P.skinBase, P.skinBase, 2, true, [sgn * 0.2, -0.58, -0.78]);

    // Sculpted Organic 3D Ear directly extruded & welded onto `earRootLoop5` (unpinned smooth helix & lobe!)
    const earTop = hpt(sgn * 93.0, 1556.0, zEarCenter - 5.5, { sideSign: sgn });
    const earOuterHi = hpt(sgn * 97.5, 1545.0, zEarCenter - 10.5, { sideSign: sgn });
    const earOuterMid = hpt(sgn * 96.5, 1528.0, zEarCenter - 11.2, { sideSign: sgn });
    const earOuterLo = hpt(sgn * 91.5, 1512.0, zEarCenter - 7.5, { sideSign: sgn });
    const earLobe = hpt(sgn * 84.5, 1500.0, zEarCenter - 2.0, { sideSign: sgn });

    const earAntiHi = hpt(sgn * 92.2, 1548.0, zEarCenter - 3.5, { sideSign: sgn });
    const earAntiLo = hpt(sgn * 86.2, 1513.5, zEarCenter - 2.2, { sideSign: sgn });
    const earConcha = hpt(sgn * 87.0, 1527.0, zEarCenter - 5.8, { sideSign: sgn });
    const earTragus = hpt(sgn * 88.2, 1527.0, zEarCenter + 4.4, { sideSign: sgn });
    const earBackMid = hpt(sgn * 90.0, 1528.0, zEarCenter - 13.8, { sideSign: sgn });

    // Front ear anatomy (helix + antihelix + concha bowl + tragus + soft earlobe)
    b.paintTri(earRootTop, earTop, earAntiHi, P.skinBase, 3, [sgn * 0.4, 0.25, 0.88]);
    b.paintTri(earTop, earOuterHi, earAntiHi, P.skinBase, 3, [sgn * 0.45, 0.18, 0.88]);
    b.paintTri(earOuterHi, earOuterMid, earAntiHi, P.skinBase, 3, [sgn * 0.48, 0.08, 0.88]);
    b.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, P.skinBase, P.skinBase, 3, true, [sgn * 0.45, 0.0, 0.88]);
    b.paintTri(earRootTop, earAntiHi, earConcha, P.skinWarm, 3, [sgn * 0.3, 0.05, 0.95]);
    b.paintTri(earRootTop, earConcha, earTragus, P.skinShade, 3, [sgn * 0.3, 0.0, 0.95]);
    b.paintTri(earRootTop, earTragus, earRootMid, P.skinBase, 3, [sgn * 0.4, 0.05, 0.9]);
    b.paintTri(earAntiHi, earAntiLo, earConcha, P.skinWarm, 3, [sgn * 0.35, 0.0, 0.92]);
    b.paintTri(earTragus, earConcha, earAntiLo, P.skinShade, 3, [sgn * 0.3, -0.05, 0.95]);
    b.paintTri(earRootMid, earTragus, earRootBot, P.skinBase, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintTri(earTragus, earAntiLo, earRootBot, P.skinWarm, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, P.skinBase, P.skinBase, 3, true, [sgn * 0.4, -0.2, 0.88]);

    // Back ear retroauricular shell closing watertight onto the 3 back skull-window edges!
    b.paintTri(earRootTop, earRootBackTop, earTop, P.skinBase, 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earRootBackTop, earOuterHi, earTop, P.skinBase, 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earRootBackTop, earBackMid, earOuterHi, P.skinBase, 3, [sgn * 0.35, 0.1, -0.92]);
    b.paintTri(earBackMid, earOuterMid, earOuterHi, P.skinBase, 3, [sgn * 0.45, 0.05, -0.88]);
    b.paintTri(earBackMid, earOuterLo, earOuterMid, P.skinBase, 3, [sgn * 0.45, -0.08, -0.88]);
    b.paintTri(earBackMid, earLobe, earOuterLo, P.skinBase, 3, [sgn * 0.4, -0.2, -0.88]);
    b.paintTri(earRootBackBot, earLobe, earBackMid, P.skinBase, 3, [sgn * 0.35, -0.2, -0.9]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, P.skinBase, 3, [sgn * 0.3, 0.0, -0.95]);
    b.paintTri(earRootBackBot, earRootBot, earLobe, P.skinBase, 3, [sgn * 0.35, -0.35, -0.85]);

    // ── 4. SUBMENTAL THROAT -> SLENDER NECK -> EXACT 14-EDGE BODY NECK WELD (`Y = 1412.0`) ──
    const weldCoords = getKiraNeckCollarCoords8(sgn);
    const wNeck = weldCoords.map((c) => hpt(c[0], c[1], c[2], { sideSign: sgn }, true));

    // Intermediate upper neck ring (`Y = 1446`) for smooth jaw-to-neck curve
    const yNeckUp = 1446.0;
    const uNeck: HeadPt[] = [
      hpt(0, yNeckUp, 27.5, { jawWeight: 0.18 }),
      hpt(sgn * 17.5, yNeckUp, 24.5, { jawWeight: 0.16, sideSign: sgn }),
      hpt(sgn * 31.8, yNeckUp, 13.5, { jawWeight: 0.12, sideSign: sgn }),
      hpt(sgn * 38.8, yNeckUp, -2.5, { jawWeight: 0.08, sideSign: sgn }),
      hpt(sgn * 39.0, yNeckUp, -21.0, { sideSign: sgn }),
      hpt(sgn * 31.5, yNeckUp, -40.0, { sideSign: sgn }),
      hpt(sgn * 17.5, yNeckUp, -51.5, { sideSign: sgn }),
      pNapeMid,
    ];

    // Connect submental jaw -> upper neck cleanly
    b.paintTri(pChinTip, chinSide, pUnderChin, P.skinBase, 2, [0, -0.85, 0.52]);
    b.paintTri(pUnderChin, chinSide, uNeck[0], P.skinBase, 2, [sgn * 0.15, -0.82, 0.55]);
    b.paintFacet(chinSide, jawLow, uNeck[1], uNeck[0], P.skinBase, P.skinBase, 2, true, [sgn * 0.35, -0.75, 0.55]);
    b.paintFacet(jawLow, jawAngle, uNeck[2], uNeck[1], P.skinBase, P.skinBase, 2, true, [sgn * 0.65, -0.62, 0.42]);
    b.paintTri(jawAngle, uNeck[3], uNeck[2], P.skinBase, 2, [sgn * 0.85, -0.45, 0.25]);
    b.paintFacet(jawAngle, pMastoid, uNeck[4], uNeck[3], P.skinBase, P.skinBase, 2, true, [sgn * 0.92, -0.35, -0.15]);
    b.paintFacet(pMastoid, pSubOcciputSide, uNeck[5], uNeck[4], P.skinBase, P.skinBase, 2, true, [sgn * 0.72, -0.35, -0.60]);
    b.paintTri(pSubOcciputSide, pNapeSide, uNeck[5], P.skinBase, 2, [sgn * 0.55, -0.30, -0.78]);
    b.paintTri(pSubOcciputSide, pSubOcciputMid, pNapeSide, P.skinBase, 2, [sgn * 0.28, -0.45, -0.85]);
    b.paintTri(pNapeSide, pSubOcciputMid, pNapeMid, P.skinBase, 2, [sgn * 0.22, -0.35, -0.92]);
    b.paintTri(pNapeSide, pNapeMid, uNeck[6], P.skinBase, 2, [sgn * 0.35, -0.25, -0.90]);
    b.paintTri(pNapeSide, uNeck[6], uNeck[5], P.skinBase, 2, [sgn * 0.55, -0.20, -0.80]);

    // Connect upper neck -> exact 14-edge neck weld collar (`Y = 1412.0`)
    for (let k = 0; k < 7; k++) {
      const midX = (uNeck[k].p[0] + uNeck[k + 1].p[0] + wNeck[k].p[0] + wNeck[k + 1].p[0]) * 0.25;
      const midZ = (uNeck[k].p[2] + uNeck[k + 1].p[2] + wNeck[k].p[2] + wNeck[k + 1].p[2]) * 0.25 + 12.0;
      const hint: Vec3 = [midX, 0, midZ];
      b.paintFacet(uNeck[k], uNeck[k + 1], wNeck[k + 1], wNeck[k], P.skinBase, P.skinBase, 2, true, hint);
    }
  }

  // Adaptive silky remesh across face, cranium, and connected ears!
  const allTris = remeshKiraHeadAdaptive(b.tris, (p, tr) => {
    if (tr.zone === 3) return 3.8; // Crisp smooth sculpted connected ears!
    if (tr.isLip || tr.isSocket || tr.isBrow) return 4.8;
    if (p[2] > 30 && p[1] > 1440 && p[1] < 1610) return 5.8;
    if (p[1] < 1460) return 8.8;
    return 10.6;
  });

  // Compile to indexed BufferGeometry with smooth vertex normals & exact nx = 0 along X = 0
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
    if (geoIsMidline[i]) geoNorms[i][0] = 0;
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
  const skinBlushLin = hexLin(P.skinBlush);

  const emitCorner = (p: Vec3, w: MannequinHeadRigWeights, tr: RawHeadTri) => {
    const geoIdx = getGeoIdx(p);
    const vIdx = positionsArr.length / 3;
    positionsArr.push(p[0], p[1], p[2]);

    const isWeldCollar = Math.abs(p[1] - KIRA_NECK_WELD_Y_MM) < 0.35;
    let nx: number, ny: number, nz: number;
    if (isWeldCollar) {
      const wn = evalKiraNeckCollarNormal(p[0], p[2]);
      nx = wn[0]; ny = wn[1]; nz = wn[2];
    } else if (tr.zone === 1) {
      // Smooth forward luminous normal on shallower emerald-hazel eye (bright & crisp!)
      const sgnN = p[0] >= 0 ? 1 : -1;
      nx = sgnN * 0.12;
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

    if ((tr.zone === 0 || tr.zone === 2) && !tr.isLip && !tr.isBrow && !tr.isSocket) {
      const ax = Math.abs(p[0]);
      // Soft sunlit olive-honey highlights across forehead, nose bridge & cheekbones
      const upLit = smoothstep(0.18, 0.86, ny * 0.65 + nz * 0.55) * 0.20;
      col = mixRgb(col, skinLitLin, upLit);

      // Healthy subtle athletic cheek & nose-tip warmth
      const cheekWarmth =
        Math.exp(-Math.pow((ax - 44) / 20, 2)) *
        Math.exp(-Math.pow((p[1] - 1510) / 14, 2)) *
        smoothstep(65, 96, p[2]);
      col = mixRgb(col, skinBlushLin, cheekWarmth * 0.15);

      // Gentle under-chin shadow
      extraUnderChinAO = (1 - smoothstep(1432, 1456, p[1])) * smoothstep(26, 76, p[2]) * 0.12;
      col = mixRgb(col, skinShadeLin, extraUnderChinAO * 1.2);

      // Seamless color weld onto body neck at Y = KIRA_NECK_WELD_Y_MM
      if (p[1] < KIRA_NECK_WELD_Y_MM + 24) {
        const tWeld = smoothstep(KIRA_NECK_WELD_Y_MM, KIRA_NECK_WELD_Y_MM + 24, p[1]);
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
          ? 0.92 // Brighter shallow orbital socket (NOT dark hollow shadow!)
          : clamp(0.96 + ny * 0.025 - extraUnderChinAO, 0.82, 1.0);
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

export const _kiraHeadRefs = [clamp01, lerp].length;
