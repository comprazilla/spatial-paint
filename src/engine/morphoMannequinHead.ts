import * as THREE from 'three';
import {
  clamp,
  clamp01,
  edgeKey,
  evalMannequinNeckCollarNormal,
  getMannequinNeckCollarCoords8,
  hexLin,
  lerp,
  MANNEQUIN_NECK_WELD_Y_MM,
  MANNEQUIN_PALETTE,
  MAYA_V2_VERTICAL_METRICS,
  mixRgb,
  sampleMannequinHeadHalfW,
  sampleMannequinSideProfile90,
  smoothstep,
  triEquilateralQuality,
  triUnitNormal,
  vCross,
  vDot,
  vLerp,
  vSub,
  type Vec3,
} from './morphoMannequinBody';

/**
 * MORPHOSPRAY V2 — PURE BALD MANNEQUIN 3D HEAD & FACE FACET CAGE
 *
 * Calibrated 1:1 from Sheet 1 (`maya_v2_sheet1_mannequin_vertical.png` — 0° Front + 90° Profile + Face 0°):
 *  - 100% watertight 2-manifold sculpted facet cage remeshed with Botsch-Kobbelt equilateral flips.
 *  - Welds 1:1 onto `bodySkin` via `getMannequinNeckCollarCoords8` at `Y = 1434.0 mm` (0.000 mm gap).
 *  - Zero temple/brow crease seam (continuous supraorbital superellipse + shared forehead/brow normals).
 *  - True 3D GPU blinking (`upperLidWeight`, `lowerLidWeight` rigged to `eyelidUp_L/R` & `eyelidLo_L/R`)
 *    with smooth closing eyelid skin + winged lashes over concave honey-amber anime eyes.
 *  - True 3D articulated talking lips + recessed oral cavity + upper teeth + tongue (`jaw`, `upperLip`, `lowerLip`).
 */

const UNIT_POLYGON_16: ReadonlyArray<readonly [number, number]> = [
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

const UNIT_OCTAGON_8: ReadonlyArray<readonly [number, number]> = [
  [1.0, 0.0],
  [0.7071068, 0.7071068],
  [0.0, 1.0],
  [-0.7071068, 0.7071068],
  [-1.0, 0.0],
  [-0.7071068, -0.7071068],
  [0.0, -1.0],
  [0.7071068, -0.7071068],
];

export interface MannequinHeadRigWeights {
  sideSign?: number;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: number;
  mouthCavityDepth?: number;
  upperLidWeight?: number;
  lowerLidWeight?: number;
  irisTrackWeight?: number;
}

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
  zone: number; // 0: face, 1: eye/lash, 2: cranium, 3: ear, 4: neck, 5: oral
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

function lerpHeadWeights(
  a: MannequinHeadRigWeights,
  b: MannequinHeadRigWeights,
  t: number,
): MannequinHeadRigWeights {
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

function createHeadCageBuilder() {
  const tris: RawHeadTri[] = [];

  const paintTri = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    },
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
    hex1: string,
    hex2: string,
    zone: number,
    diagAC: boolean,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    },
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

function evalHeadTargetEdgeMm(p: Vec3, zone: number): number {
  if (zone === 3) return 9.5; // Sculpted 3D ears
  if (zone === 4) return 12.5; // Slender neck
  if (zone === 2) {
    // Silky-smooth egg-round anime cranium
    if (p[1] > 1652) return 10.0;
    return 11.2;
  }
  const ax = Math.abs(p[0]);
  if (ax < 62 && p[1] > 1494 && p[1] < 1604 && p[2] > 55) return 8.6; // Eyes, nose, mouth
  return 10.6;
}

/**
 * Botsch-Kobbelt Adaptive Isotropic Remesher for Head & Face:
 *  - 7-mask PN-Hermite split (0 T-junctions, pins neck collar at Y = 1406 mm)
 *  - 2-pass winding-safe equilateral edge flip (smooth organic curved-flow mesh!)
 *  - Tangential + volume-preserving Taubin smoothing across cranium & temples
 */
function remeshMannequinHeadShell(rawTris: RawHeadTri[], iterations = 4): RawHeadTri[] {
  const passthrough: RawHeadTri[] = [];
  const remeshIn: RawHeadTri[] = [];
  for (let i = 0; i < rawTris.length; i++) {
    if (rawTris[i].noRemesh) passthrough.push(rawTris[i]);
    else remeshIn.push(rawTris[i]);
  }
  if (remeshIn.length === 0) return passthrough;

  interface RV {
    p: Vec3;
    w: MannequinHeadRigWeights;
    pin: boolean;
    isSeam: boolean;
    isCorner: boolean;
  }
  interface RT {
    a: number;
    b: number;
    c: number;
    hex: string;
    zone: number;
    isBrow?: boolean;
    isSocket?: boolean;
    isLip?: boolean;
    dead?: boolean;
  }

  const verts: RV[] = [];
  const tris: RT[] = [];
  const vMap = new Map<string, number>();

  const getV = (p: Vec3, w: MannequinHeadRigWeights, pin: boolean): number => {
    const key = `${Math.round(p[0] * 25)},${Math.round(p[1] * 25)},${Math.round(p[2] * 25)}`;
    const ex = vMap.get(key);
    if (ex !== undefined) {
      if (pin) verts[ex].pin = true;
      return ex;
    }
    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      w: { ...w },
      pin,
      isSeam: false,
      isCorner: false,
    });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < remeshIn.length; i++) {
    const t = remeshIn[i];
    const ia = getV(t.a, t.wa, Boolean(t.pinA));
    const ib = getV(t.b, t.wb, Boolean(t.pinB));
    const ic = getV(t.c, t.wc, Boolean(t.pinC));
    if (ia === ib || ib === ic || ic === ia) continue;
    tris.push({
      a: ia,
      b: ib,
      c: ic,
      hex: t.hex,
      zone: t.zone,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }

  const analyze = () => {
    const edgeTris = new Map<string, number[]>();
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let i = 0; i < verts.length; i++) {
      verts[i].isSeam = false;
      verts[i].isCorner = false;
    }

    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti];
      if (t.dead) continue;
      const wn = vCross(vSub(verts[t.b].p, verts[t.a].p), vSub(verts[t.c].p, verts[t.a].p));
      for (const iv of [t.a, t.b, t.c]) {
        vNorms[iv][0] += wn[0];
        vNorms[iv][1] += wn[1];
        vNorms[iv][2] += wn[2];
      }
      for (const [u, v] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ] as const) {
        const k = edgeKey(u, v);
        const l = edgeTris.get(k);
        if (l) l.push(ti);
        else edgeTris.set(k, [ti]);
      }
    }

    for (let i = 0; i < verts.length; i++) {
      const n = vNorms[i];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n[0] /= l;
      n[1] /= l;
      n[2] /= l;
    }

    const seamEdges = new Set<string>();
    const seamDeg = new Int32Array(verts.length);
    edgeTris.forEach((list, k) => {
      let seam = list.length !== 2;
      if (!seam) {
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        if (
          Boolean(t0.isBrow) !== Boolean(t1.isBrow) ||
          Boolean(t0.isLip) !== Boolean(t1.isLip) ||
          Boolean(t0.isSocket) !== Boolean(t1.isSocket) ||
          (t0.zone === 1) !== (t1.zone === 1) ||
          (t0.zone === 3) !== (t1.zone === 3) ||
          (t0.zone === 5) !== (t1.zone === 5)
        ) {
          seam = true;
        }
      }
      if (seam) {
        seamEdges.add(k);
        const sep = k.indexOf('_');
        const u = parseInt(k.slice(0, sep), 10);
        const v = parseInt(k.slice(sep + 1), 10);
        verts[u].isSeam = true;
        verts[v].isSeam = true;
        seamDeg[u]++;
        seamDeg[v]++;
      }
    });

    for (let i = 0; i < verts.length; i++) {
      if (seamDeg[i] >= 3) verts[i].isCorner = true;
    }
    return { edgeTris, vNorms, seamEdges };
  };

  for (let iter = 0; iter < iterations; iter++) {
    // 1. PN-Hermite edge split (preserves exact neck weld collar at Y = 1406.0 mm!)
    {
      const { edgeTris, vNorms, seamEdges } = analyze();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((list, k) => {
        const sep = k.indexOf('_');
        const u = parseInt(k.slice(0, sep), 10);
        const v = parseInt(k.slice(sep + 1), 10);
        const pu = verts[u].p;
        const pv = verts[v].p;
        if (
          verts[u].pin &&
          verts[v].pin &&
          Math.abs(pu[1] - MANNEQUIN_NECK_WELD_Y_MM) < 0.25 &&
          Math.abs(pv[1] - MANNEQUIN_NECK_WELD_Y_MM) < 0.25
        ) {
          return;
        }
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const midP: Vec3 = [
          (pu[0] + pv[0]) * 0.5,
          (pu[1] + pv[1]) * 0.5,
          (pu[2] + pv[2]) * 0.5,
        ];
        let minTarget = 1e9;
        let skipFeatureSplit = false;
        for (let m = 0; m < list.length; m++) {
          const tm = tris[list[m]];
          if (tm.zone === 1 || tm.zone === 5 || tm.isSocket) {
            skipFeatureSplit = true;
            break;
          }
          const tg = evalHeadTargetEdgeMm(midP, tm.zone);
          if (tg < minTarget) minTarget = tg;
        }
        if (skipFeatureSplit || len <= minTarget * 1.32) return;

        const isHard = seamEdges.has(k) || (verts[u].pin && verts[v].pin);
        const cScale = isHard ? 0.0 : 0.14;
        const nu = vNorms[u];
        const nv = vNorms[v];
        const d = vSub(pv, pu);
        const dotU = vDot(d, nu);
        const dotV = vDot(d, nv);

        const cx = midP[0] + cScale * (dotV * nv[0] - dotU * nu[0]) * 0.5;
        const cy = midP[1] + cScale * (dotV * nv[1] - dotU * nu[1]) * 0.5;
        const cz = midP[2] + cScale * (dotV * nv[2] - dotU * nu[2]) * 0.5;

        const mIdx = verts.length;
        verts.push({
          p: [Math.abs(pu[0]) < 0.12 && Math.abs(pv[0]) < 0.12 ? 0 : cx, cy, cz],
          w: lerpHeadWeights(verts[u].w, verts[v].w, 0.5),
          pin: verts[u].pin && verts[v].pin,
          isSeam: seamEdges.has(k),
          isCorner: false,
        });
        splitMid.set(k, mIdx);
      });

      if (splitMid.size > 0) {
        const baseLen = tris.length;
        for (let ti = 0; ti < baseLen; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          const mAB = splitMid.get(edgeKey(t.a, t.b));
          const mBC = splitMid.get(edgeKey(t.b, t.c));
          const mCA = splitMid.get(edgeKey(t.c, t.a));
          const mask =
            (mAB !== undefined ? 1 : 0) |
            (mBC !== undefined ? 2 : 0) |
            (mCA !== undefined ? 4 : 0);
          if (mask === 0) continue;

          t.dead = true;
          const emit = (a: number, b: number, c: number) => {
            tris.push({
              a,
              b,
              c,
              hex: t.hex,
              zone: t.zone,
              isBrow: t.isBrow,
              isSocket: t.isSocket,
              isLip: t.isLip,
            });
          };
          if (mask === 7) {
            emit(t.a, mAB!, mCA!);
            emit(mAB!, t.b, mBC!);
            emit(mCA!, mBC!, t.c);
            emit(mAB!, mBC!, mCA!);
          } else if (mask === 1) {
            emit(t.a, mAB!, t.c);
            emit(mAB!, t.b, t.c);
          } else if (mask === 2) {
            emit(t.a, t.b, mBC!);
            emit(t.a, mBC!, t.c);
          } else if (mask === 4) {
            emit(t.a, t.b, mCA!);
            emit(mCA!, t.b, t.c);
          } else if (mask === 3) {
            emit(mAB!, t.b, mBC!);
            emit(t.a, mAB!, mBC!);
            emit(t.a, mBC!, t.c);
          } else if (mask === 5) {
            emit(t.a, mAB!, mCA!);
            emit(mAB!, t.b, mCA!);
            emit(mCA!, t.b, t.c);
          } else if (mask === 6) {
            emit(mCA!, mBC!, t.c);
            emit(t.a, t.b, mBC!);
            emit(t.a, mBC!, mCA!);
          }
        }
      }
    }

    // 2. Winding-safe equilateral edge flips (2 passes -> smooth isotropic flow!)
    for (let fPass = 0; fPass < 2; fPass++) {
      const { edgeTris, seamEdges } = analyze();
      const flipped = new Set<number>();
      const created = new Set<string>();

      edgeTris.forEach((list, k) => {
        if (list.length !== 2 || seamEdges.has(k)) return;
        const i0 = list[0];
        const i1 = list[1];
        if (flipped.has(i0) || flipped.has(i1)) return;
        const t0 = tris[i0];
        const t1 = tris[i1];
        if (
          t0.dead ||
          t1.dead ||
          t0.hex !== t1.hex ||
          t0.isSocket ||
          t1.isSocket ||
          t0.zone === 5 ||
          t0.zone === 1
        ) {
          return;
        }
        // Allow smooth flipping across face/cranium skin (`zone 0 <-> zone 2`) to eliminate temple crease!
        const skin0 = t0.zone === 0 || t0.zone === 2;
        const skin1 = t1.zone === 0 || t1.zone === 2;
        if (t0.zone !== t1.zone && !(skin0 && skin1)) return;

        const sep = k.indexOf('_');
        const u = parseInt(k.slice(0, sep), 10);
        const v = parseInt(k.slice(sep + 1), 10);
        if (Math.abs(verts[u].p[0]) < 0.14 && Math.abs(verts[v].p[0]) < 0.14) return;
        const opp0 = t0.a !== u && t0.a !== v ? t0.a : t0.b !== u && t0.b !== v ? t0.b : t0.c;
        const opp1 = t1.a !== u && t1.a !== v ? t1.a : t1.b !== u && t1.b !== v ? t1.b : t1.c;
        const nKey = edgeKey(opp0, opp1);
        if (opp0 === opp1 || edgeTris.has(nKey) || created.has(nKey)) return;

        const pu = verts[u].p;
        const pv = verts[v].p;
        const p0 = verts[opp0].p;
        const p1 = verts[opp1].p;
        const qBefore = Math.min(triEquilateralQuality(pu, pv, p0), triEquilateralQuality(pv, pu, p1));
        const qAfter = Math.min(triEquilateralQuality(p0, p1, pu), triEquilateralQuality(p1, p0, pv));
        if (qAfter <= qBefore + 0.05) return;

        const uBeforeV =
          (t0.a === u && t0.b === v) ||
          (t0.b === u && t0.c === v) ||
          (t0.c === u && t0.a === v);
        const a0 = uBeforeV ? opp1 : opp0;
        const b0 = uBeforeV ? opp0 : opp1;
        const nBefore = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
        const nAfter0 = triUnitNormal(verts[a0].p, verts[b0].p, pu);
        const nAfter1 = triUnitNormal(verts[b0].p, verts[a0].p, pv);
        if (vDot(nBefore, nAfter0) < 0.78 || vDot(nBefore, nAfter1) < 0.78) return;

        t0.a = a0;
        t0.b = b0;
        t0.c = u;
        t1.a = b0;
        t1.b = a0;
        t1.c = v;
        flipped.add(i0);
        flipped.add(i1);
        created.add(nKey);
      });
    }

    // 3. Volume-preserving tangential relaxation + Taubin smoothing across cranium & temples
    {
      const { vNorms, seamEdges } = analyze();
      const sumX = new Float64Array(verts.length);
      const sumY = new Float64Array(verts.length);
      const sumZ = new Float64Array(verts.length);
      const cnt = new Int32Array(verts.length);

      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        for (const [u, v] of [
          [t.a, t.b],
          [t.b, t.c],
          [t.c, t.a],
        ] as const) {
          if (seamEdges.has(edgeKey(u, v))) continue;
          sumX[u] += verts[v].p[0];
          sumY[u] += verts[v].p[1];
          sumZ[u] += verts[v].p[2];
          cnt[u]++;
          sumX[v] += verts[u].p[0];
          sumY[v] += verts[u].p[1];
          sumZ[v] += verts[u].p[2];
          cnt[v]++;
        }
      }

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        if (v.pin || v.isSeam || v.isCorner || cnt[i] < 3) continue;
        const midline = Math.abs(v.p[0]) < 0.14;
        const dx = sumX[i] / cnt[i] - v.p[0];
        const dy = sumY[i] / cnt[i] - v.p[1];
        const dz = sumZ[i] / cnt[i] - v.p[2];
        const n = vNorms[i];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];
        v.p[0] = midline ? 0 : v.p[0] + tx * 0.44;
        v.p[1] += ty * 0.44;
        v.p[2] += tz * 0.44;
      }

      if (iter >= 1) {
        const isSmoothV = new Uint8Array(verts.length);
        for (let ti = 0; ti < tris.length; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          if (t.zone === 2) {
            isSmoothV[t.a] = Math.max(isSmoothV[t.a], 2);
            isSmoothV[t.b] = Math.max(isSmoothV[t.b], 2);
            isSmoothV[t.c] = Math.max(isSmoothV[t.c], 2);
          } else if (t.zone === 0 && !t.isBrow && !t.isLip && !t.isSocket) {
            for (const vi of [t.a, t.b, t.c]) {
              if (Math.abs(verts[vi].p[0]) > 14) {
                isSmoothV[vi] = Math.max(isSmoothV[vi], 1);
              }
            }
          }
        }
        const passTaubin = (lambda: number) => {
          const tSumX = new Float64Array(verts.length);
          const tSumY = new Float64Array(verts.length);
          const tSumZ = new Float64Array(verts.length);
          const tCnt = new Int32Array(verts.length);
          for (let ti = 0; ti < tris.length; ti++) {
            const t = tris[ti];
            if (t.dead) continue;
            for (const [u, v] of [
              [t.a, t.b],
              [t.b, t.c],
              [t.c, t.a],
            ] as const) {
              if (seamEdges.has(edgeKey(u, v))) continue;
              tSumX[u] += verts[v].p[0];
              tSumY[u] += verts[v].p[1];
              tSumZ[u] += verts[v].p[2];
              tCnt[u]++;
              tSumX[v] += verts[u].p[0];
              tSumY[v] += verts[u].p[1];
              tSumZ[v] += verts[u].p[2];
              tCnt[v]++;
            }
          }
          const nextX = new Float64Array(verts.length);
          const nextY = new Float64Array(verts.length);
          const nextZ = new Float64Array(verts.length);
          for (let i = 0; i < verts.length; i++) {
            const v = verts[i];
            nextX[i] = v.p[0];
            nextY[i] = v.p[1];
            nextZ[i] = v.p[2];
            if (!isSmoothV[i] || v.pin || v.isSeam || v.isCorner || tCnt[i] < 3) continue;
            const wFactor = isSmoothV[i] === 2 ? 1.0 : 0.50;
            const effLambda = lambda * wFactor;
            const midline = Math.abs(v.p[0]) < 0.14;
            const dx = tSumX[i] / tCnt[i] - v.p[0];
            const dy = tSumY[i] / tCnt[i] - v.p[1];
            const dz = tSumZ[i] / tCnt[i] - v.p[2];
            nextX[i] = midline ? 0 : v.p[0] + dx * effLambda;
            nextY[i] = v.p[1] + dy * effLambda;
            nextZ[i] = v.p[2] + dz * effLambda;
          }
          for (let i = 0; i < verts.length; i++) {
            verts[i].p[0] = nextX[i];
            verts[i].p[1] = nextY[i];
            verts[i].p[2] = nextZ[i];
          }
        };
        passTaubin(0.42);
        passTaubin(-0.38);
      }
    }
  }

  const out: RawHeadTri[] = [];
  for (let ti = 0; ti < tris.length; ti++) {
    const t = tris[ti];
    if (t.dead) continue;
    const va = verts[t.a];
    const vb = verts[t.b];
    const vc = verts[t.c];
    out.push({
      a: [va.p[0], va.p[1], va.p[2]],
      b: [vb.p[0], vb.p[1], vb.p[2]],
      c: [vc.p[0], vc.p[1], vc.p[2]],
      wa: va.w,
      wb: vb.w,
      wc: vc.w,
      hex: t.hex,
      zone: t.zone,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }
  return out.concat(passthrough);
}

/**
 * Builds the MorphoSpray V2 Bald Mannequin 360° Head & Face Facet Cage
 * calibrated 1:1 to `maya_v2_sheet1_mannequin_vertical.png`.
 */
export function buildMannequinHeadAndFaceCage(
  paletteOverride?: Partial<Record<keyof typeof MANNEQUIN_PALETTE, string>>,
): {
  geometry: THREE.BufferGeometry;
  rawTriangles: number;
  nonManifoldEdges: number;
  openEdges: number;
} {
  const b = createHeadCageBuilder();
  const PAL = paletteOverride ? { ...MANNEQUIN_PALETTE, ...paletteOverride } : MANNEQUIN_PALETTE;
  const M = MAYA_V2_VERTICAL_METRICS;

  // Dual-pose calibrated sagittal Z anchors directly from vertical Sheet 1 SIDE 90° (mm)
  const zCrownTop = 0.0;
  const zForehead = 115.0;
  const zGlabella = 112.0;
  const zNoseTip = 128.0; // crisp delicate anime nose tip
  const zLips = 109.0;
  const zChin = 100.0;
  const zOcciput = -101.0;
  const zEarCenter = -16.0;

  const sCrownFront90 = sampleMannequinSideProfile90(1700);
  const sCrownMid90 = sampleMannequinSideProfile90(1676);
  const sOcciputHiSide = sampleMannequinSideProfile90(1660);
  const sOcciputLoSide = sampleMannequinSideProfile90(1546);
  const sSubOcciputSide = sampleMannequinSideProfile90(1502);
  const sSubMentalSide = sampleMannequinSideProfile90(1474);

  // Calibrated Y stations harmonizing FRONT 0°, SIDE 90°, and FACE 0°
  const yChinTip = 1480.0;
  const yMouthSeam = 1506.0;
  const yNoseTip = 1536.0;
  const yEyeCenter = M.eyeCenterMm[1]; // 1560.0 mm
  const yBrowMid = 1588.5;
  const yForehead = 1618.0;
  const yCrownTop = 1720.0;

  // Sleek anime oval cranial widths from vertical Sheet 1
  const hwChin = Math.max(46, sampleMannequinHeadHalfW(1494));
  const hwJaw = sampleMannequinHeadHalfW(1518);
  const hwCheek = Math.min(93.5, sampleMannequinHeadHalfW(1556));
  const hwTemple = Math.min(93.5, sampleMannequinHeadHalfW(1588));
  const hwForehead = Math.min(93.5, sampleMannequinHeadHalfW(1618));
  const hwCrownLo = Math.min(89.5, sampleMannequinHeadHalfW(1652));

  // Smooth continuous cranial superellipse curve across forehead / brow / temple (zero crease!)
  const evalCranialSurfaceZ = (xAbs: number, yMm: number): number => {
    const zMid = sampleMannequinSideProfile90(yMm).zFront;
    const zLatMid = lerp(22.0, 0.0, smoothstep(1560, 1702, yMm));
    const rx =
      yMm < 1650
        ? lerp(94.0, 89.5, smoothstep(1596, 1650, yMm))
        : yMm < 1678
          ? lerp(89.5, 82.0, smoothstep(1650, 1678, yMm))
          : lerp(82.0, 62.0, smoothstep(1678, 1702, yMm));
    const ratio = clamp01(xAbs / Math.max(1, rx));
    const curveVal = Math.pow(Math.max(0, 1 - Math.pow(ratio, 2.15)), 0.5);
    return zLatMid + (zMid - zLatMid) * curveVal;
  };

  // Midline facial & cranial spine (`X = 0`)
  const pHairlineMid = hpt(0, 1652, sampleMannequinSideProfile90(1652).zFront);
  const pBrowRidgeMid = hpt(0, 1676, sCrownMid90.zFront);
  const pCrownFront = hpt(0, 1700, sCrownFront90.zFront);
  const pCrownTop = hpt(0, yCrownTop, zCrownTop);
  const pParietalMid = hpt(0, 1698, sCrownFront90.zBack - 4.0);
  const pOcciputHiMid = hpt(0, 1662, sOcciputHiSide.zBack - 2.0);
  const pOcciputMid = hpt(0, 1612, zOcciput);
  const pOcciputLoMid = hpt(0, 1546, sOcciputLoSide.zBack - 2.0);
  const pSubOcciputMid = hpt(0, 1502, sSubOcciputSide.zBack - 3.0);
  const pNapeMid = hpt(0, 1474, sSubMentalSide.zBack + 2.0);

  const pForeheadMid = hpt(0, yForehead, zForehead);
  const pBrowCenter = hpt(0, yBrowMid - 9.5, lerp(zForehead, zGlabella, 0.72));
  const pNoseRadix = hpt(0, yEyeCenter + 4.2, zGlabella);
  const pNoseBridge = hpt(
    0,
    lerp(yEyeCenter + 4.2, yNoseTip, 0.48),
    lerp(zGlabella, zNoseTip, 0.46),
  );
  const pNoseTip = hpt(0, yNoseTip, zNoseTip, {}, true);
  const pNoseUnderTip = hpt(0, yNoseTip - 5.6, zNoseTip - 7.0);
  const pNoseBase = hpt(0, yNoseTip - 11.0, zLips + 3.0);
  const pPhiltrum = hpt(
    0,
    lerp(yNoseTip - 11.0, yMouthSeam, 0.56),
    zLips + 1.5,
    { upperLipWeight: 0.25 },
  );

  // Articulated 3D anime mouth (`X = 0`)
  const pCupidMid = hpt(0, yMouthSeam + 3.8, zLips + 2.3, { upperLipWeight: 0.85 }, true);
  const pMouthSeamUp = hpt(0, yMouthSeam + 0.3, zLips + 1.7, { upperLipWeight: 1.0 }, true);
  const pMouthSeamLo = hpt(
    0,
    yMouthSeam - 0.3,
    zLips + 1.5,
    { lowerLipWeight: 1.0, jawWeight: 0.72 },
    true,
  );
  const pLipLoMid = hpt(
    0,
    yMouthSeam - 4.3,
    zLips + 1.1,
    { lowerLipWeight: 0.85, jawWeight: 0.85 },
    true,
  );
  const pSubLabial = hpt(0, yMouthSeam - 10.0, zChin - 1.0, { jawWeight: 0.92 });
  const pChinFront = hpt(0, yChinTip + 9.0, zChin + 1.2, { jawWeight: 0.98 });
  const pChinTip = hpt(0, yChinTip, zChin - 4.0, { jawWeight: 1.0 });
  const pUnderChin = hpt(0, yChinTip - 5.0, 50.0, { jawWeight: 0.52 });

  // Luminous honey-amber almond anime eyes (`eyeCenterMm = [43.0, 1560.0]`)
  const eyeCenterX = M.eyeCenterMm[0]; // 43.0 mm
  const eyeCenterZ = zGlabella - 18.0; // 94.0 mm (neatly nested in orbital socket!)

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.24, 0.04, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.24, -0.34];
    const backHint: Vec3 = [sgn * 0.30, 0.08, -0.92];
    const ec: Vec3 = [sgn * eyeCenterX, yEyeCenter, eyeCenterZ];

    // Smooth Front + Side facial contour — templeLow/templeHigh aligned on superellipse (ZERO crease!)
    const chinSide = hpt(sgn * 24.0, yChinTip + 4.5, zChin - 10.0, {
      jawWeight: 0.96,
      sideSign: sgn,
    });
    const jawLow = hpt(sgn * (hwChin + 4.5), 1497.0, lerp(zChin, zEarCenter, 0.38), {
      jawWeight: 0.82,
      sideSign: sgn,
    });
    const jawAngle = hpt(sgn * (hwJaw + 5.0), 1518.0, zEarCenter + 22.0, {
      jawWeight: 0.48,
      sideSign: sgn,
    });
    const cheekLow = hpt(sgn * (hwCheek - 7.0), 1536.0, zEarCenter + 48.0, {
      jawWeight: 0.18,
      sideSign: sgn,
    });
    const cheekZygo = hpt(sgn * hwCheek, yEyeCenter, zEarCenter + 54.0, { sideSign: sgn });
    // Strictly below browTail line (1581.7 mm) -> 100% convex temple/brow facets with zero backface flip!
    const templeLow = hpt(
      sgn * (hwTemple - 1.5),
      1573.0,
      evalCranialSurfaceZ(hwTemple - 9.5, 1573.0),
      { sideSign: sgn },
    );
    const templeHigh = hpt(
      sgn * (hwForehead - 1.0),
      1612.0,
      evalCranialSurfaceZ(hwForehead - 9.5, 1612.0),
      { sideSign: sgn },
    );
    const foreheadCorner = hpt(sgn * 80.5, 1646.0, evalCranialSurfaceZ(80.5, 1646.0), {
      sideSign: sgn,
    });
    const foreheadMidSide = hpt(
      sgn * 43.0,
      yForehead + 8.0,
      evalCranialSurfaceZ(43.0, yForehead + 8.0),
      { sideSign: sgn },
    );

    // Graceful arched eyebrows seated flush on smooth supraorbital curve
    const browInBot = hpt(sgn * 20.5, yBrowMid - 5.0, evalCranialSurfaceZ(20.5, yBrowMid - 5.0), {
      sideSign: sgn,
    });
    const browInTop = hpt(sgn * 21.0, yBrowMid - 2.2, evalCranialSurfaceZ(21.0, yBrowMid - 2.2), {
      sideSign: sgn,
    });
    const browMidBot = hpt(sgn * 42.0, yBrowMid - 1.6, evalCranialSurfaceZ(42.0, yBrowMid - 1.6), {
      sideSign: sgn,
    });
    const browMidTop = hpt(sgn * 42.4, yBrowMid + 1.1, evalCranialSurfaceZ(42.4, yBrowMid + 1.1), {
      sideSign: sgn,
    });
    const browArchTop = hpt(
      sgn * 56.5,
      yBrowMid - 2.0,
      evalCranialSurfaceZ(56.5, yBrowMid - 2.0),
      { sideSign: sgn },
    );
    const browArchBot = hpt(
      sgn * 55.8,
      yBrowMid - 4.4,
      evalCranialSurfaceZ(55.8, yBrowMid - 4.4),
      { sideSign: sgn },
    );
    const browTail = hpt(sgn * 66.5, yBrowMid - 6.8, evalCranialSurfaceZ(66.5, yBrowMid - 6.8), {
      sideSign: sgn,
    });

    // Sleek almond Sheet-1 eye opening with clean graduated upper/lower lid blink weights!
    const eyeIn = hpt(
      sgn * 21.0,
      yEyeCenter - 1.8,
      eyeCenterZ + 11.2,
      { upperLidWeight: 0.14, sideSign: sgn },
      true,
    );
    const eyeUpIn = hpt(
      sgn * 31.5,
      yEyeCenter + 11.2,
      eyeCenterZ + 15.0,
      { upperLidWeight: 0.90, sideSign: sgn },
      true,
    );
    const eyeUpMid = hpt(
      sgn * 43.5,
      yEyeCenter + 12.8,
      eyeCenterZ + 16.2,
      { upperLidWeight: 1.0, sideSign: sgn },
      true,
    );
    const eyeUpOut = hpt(
      sgn * 56.0,
      yEyeCenter + 9.8,
      eyeCenterZ + 10.2,
      { upperLidWeight: 0.88, sideSign: sgn },
      true,
    );
    const eyeOut = hpt(
      sgn * 63.0,
      yEyeCenter - 1.0,
      eyeCenterZ - 1.0,
      { upperLidWeight: 0.20, sideSign: sgn },
      true,
    );
    const eyeWing = hpt(
      sgn * 68.5,
      yEyeCenter + 4.0,
      eyeCenterZ - 3.5,
      { upperLidWeight: 0.34, sideSign: sgn },
      true,
    );
    const eyeLoOut = hpt(
      sgn * 55.2,
      yEyeCenter - 10.4,
      eyeCenterZ + 8.5,
      { lowerLidWeight: 0.72, sideSign: sgn },
      true,
    );
    const eyeLoMid = hpt(
      sgn * 43.0,
      yEyeCenter - 11.4,
      eyeCenterZ + 13.8,
      { lowerLidWeight: 0.90, sideSign: sgn },
      true,
    );
    const eyeLoIn = hpt(
      sgn * 30.8,
      yEyeCenter - 9.8,
      eyeCenterZ + 12.6,
      { lowerLidWeight: 0.68, sideSign: sgn },
      true,
    );

    const creaseIn = hpt(sgn * 22.0, yEyeCenter + 18.2, eyeCenterZ + 12.0, {
      upperLidWeight: 0.34,
      sideSign: sgn,
    });
    const creaseMid = hpt(sgn * 43.2, yEyeCenter + 21.2, eyeCenterZ + 14.0, {
      upperLidWeight: 0.40,
      sideSign: sgn,
    });
    const creaseOut = hpt(
      sgn * 58.0,
      yEyeCenter + 17.6,
      evalCranialSurfaceZ(58.0, yEyeCenter + 17.6) - 1.5,
      { upperLidWeight: 0.30, sideSign: sgn },
    );

    const lidFoldIn = hpt(sgn * 27.5, yEyeCenter + 14.4, eyeCenterZ + 14.2, {
      upperLidWeight: 0.72,
      sideSign: sgn,
    });
    const lidFoldMid = hpt(sgn * 43.5, yEyeCenter + 16.6, eyeCenterZ + 15.6, {
      upperLidWeight: 0.80,
      sideSign: sgn,
    });
    const lidFoldOut = hpt(sgn * 56.8, yEyeCenter + 13.2, eyeCenterZ + 9.6, {
      upperLidWeight: 0.70,
      sideSign: sgn,
    });

    const underEyeIn = hpt(sgn * 30.5, yEyeCenter - 17.5, eyeCenterZ + 14.2, { sideSign: sgn });
    const underEyeMid = hpt(sgn * 43.0, yEyeCenter - 19.6, eyeCenterZ + 14.8, { sideSign: sgn });
    const underEyeOut = hpt(sgn * 57.2, yEyeCenter - 16.5, eyeCenterZ + 8.0, { sideSign: sgn });

    // Sculpted anime nose matching vertical Sheet 1 Profile
    const noseSideMid = hpt(
      sgn * 6.2,
      lerp(yEyeCenter, yNoseTip, 0.35),
      lerp(zGlabella, zNoseTip, 0.42) - 3.2,
      { sideSign: sgn },
    );
    const noseTipSide = hpt(sgn * 3.8, yNoseTip + 0.6, zNoseTip - 4.0, { sideSign: sgn }, true);
    const noseAlarTop = hpt(sgn * 7.4, yNoseTip - 4.0, zLips + 8.5, { sideSign: sgn });
    const noseWing = hpt(sgn * 9.0, yNoseTip - 7.8, zLips + 6.5, { sideSign: sgn });
    const noseNostrilOut = hpt(sgn * 5.4, yNoseTip - 8.8, zLips + 6.5, { sideSign: sgn });
    const noseNostrilDeep = hpt(sgn * 4.5, yNoseTip - 7.6, zLips + 2.5, { sideSign: sgn });

    // Cheeks & nasolabial plane
    const cheekHi = hpt(sgn * 46.5, 1530.0, zLips - 9.0, { sideSign: sgn });
    const cheekHollow = hpt(sgn * 49.5, 1509.0, zLips - 16.0, { jawWeight: 0.38, sideSign: sgn });
    const nasoLabial = hpt(sgn * 24.5, 1515.0, zLips - 3.5, { sideSign: sgn });

    // Articulated 3D lips (`mouthHalfW = 16.5 mm`)
    const mw = 16.5;
    const cupidPeak = hpt(
      sgn * (mw * 0.34),
      yMouthSeam + 4.0,
      zLips + 1.8,
      { upperLipWeight: 0.90, sideSign: sgn },
      true,
    );
    const lipUpSide = hpt(
      sgn * (mw * 0.68),
      yMouthSeam + 2.0,
      zLips - 1.5,
      { upperLipWeight: 0.72, sideSign: sgn },
      true,
    );
    const mouthCorner = hpt(
      sgn * mw,
      yMouthSeam + 1.1,
      zLips - 6.2,
      {
        mouthCornerSide: sgn,
        upperLipWeight: 0.42,
        lowerLipWeight: 0.42,
        jawWeight: 0.35,
        sideSign: sgn,
      },
      true,
    );
    const mouthSeamSideUp = hpt(
      sgn * (mw * 0.52),
      yMouthSeam + 0.5,
      zLips + 0.8,
      { upperLipWeight: 0.92, sideSign: sgn },
      true,
    );
    const mouthSeamSideLo = hpt(
      sgn * (mw * 0.52),
      yMouthSeam - 0.3,
      zLips + 0.5,
      { lowerLipWeight: 0.92, jawWeight: 0.68, sideSign: sgn },
      true,
    );
    const lipLoSide = hpt(
      sgn * (mw * 0.62),
      yMouthSeam - 3.0,
      zLips - 2.2,
      { lowerLipWeight: 0.76, jawWeight: 0.80, sideSign: sgn },
      true,
    );
    const chinMidSide = hpt(sgn * 14.0, yChinTip + 10.5, zChin - 3.5, {
      jawWeight: 0.94,
      sideSign: sgn,
    });

    // 1A. Smooth forehead & brow ridge (unified PAL.skinBase, zero temple crease!)
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, PAL.skinBase, 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, PAL.skinBase, 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1B. Sculpted eyebrows (continuous normal across skin -> zero crease line!)
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, PAL.inkBrow, PAL.inkBrow, 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, PAL.inkBrow, PAL.inkDark, 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, PAL.inkDark, 0, outHint, { isBrow: true });

    // Glabella & supraorbital
    b.paintTri(pBrowCenter, browInTop, browInBot, PAL.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, PAL.skinBase, 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1C. Upper eyelid fold + sealed manifold concave orbital socket
    b.paintTri(pNoseRadix, browInBot, creaseIn, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, PAL.skinBase, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, PAL.skinBase, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, PAL.skinBase, 0, outHint);

    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      hpt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.10 : 0.06),
        lerp(lp.p[1], ec[1], 0.06),
        lp.p[2] - 10.5,
        lp.w,
        true,
      ),
    );
    const sockBackApex = hpt(ec[0], ec[1], ec[2] - 15.0, { sideSign: sgn }, true);
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(
        lidLoop[i],
        lidLoop[ni],
        sockLoop[ni],
        sockLoop[i],
        PAL.skinShade,
        PAL.skinWarm,
        0,
        true,
        [0, 0, 1],
        { isSocket: true },
      );
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, PAL.skinShade, 0, [0, 0, 1], {
        isSocket: true,
      });
    }

    const caruncleEyeIn = hpt(eyeIn.p[0] + sgn * 0.45, eyeIn.p[1], eyeIn.p[2] - 0.35, eyeIn.w, true);
    const caruncleSockUp = hpt(sockLoop[1].p[0], sockLoop[1].p[1] - 0.35, sockLoop[1].p[2] + 0.35, sockLoop[1].w, true);
    const caruncleSockLo = hpt(sockLoop[7].p[0], sockLoop[7].p[1] + 0.35, sockLoop[7].p[2] + 0.35, sockLoop[7].w, true);
    const caruncleTip = hpt(lerp(eyeIn.p[0], ec[0], 0.14), eyeIn.p[1], eyeIn.p[2] - 1.6, eyeIn.w, true);
    b.paintTri(caruncleEyeIn, caruncleSockUp, caruncleTip, PAL.caruncle, 1, [0, 0, 1], { noRemesh: true });
    b.paintTri(caruncleEyeIn, caruncleTip, caruncleSockLo, PAL.caruncle, 1, [0, 0, 1], { noRemesh: true });

    // Crisp winged upper eyelashes + double eyelid crease + subtle outer lower lash
    const noRem = { noRemesh: true };
    const lashB0 = hpt(eyeIn.p[0] + sgn * 0.4, eyeIn.p[1] + 0.2, eyeIn.p[2] + 1.8, eyeIn.w, true);
    const lashB1 = hpt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.8, eyeUpIn.p[2] + 2.2, eyeUpIn.w, true);
    const lashB2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] - 1.0, eyeUpMid.p[2] + 2.6, eyeUpMid.w, true);
    const lashB3 = hpt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.7, eyeUpOut.p[2] + 2.2, eyeUpOut.w, true);
    const lashB4 = hpt(eyeOut.p[0] + sgn * 0.5, eyeOut.p[1] + 0.2, eyeOut.p[2] + 1.8, eyeOut.w, true);

    const lashT0 = hpt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 1.8, eyeIn.p[2] + 1.9, eyeIn.w, true);
    const lashT1 = hpt(eyeUpIn.p[0] - sgn * 0.4, eyeUpIn.p[1] + 3.2, eyeUpIn.p[2] + 2.4, eyeUpIn.w, true);
    const lashT2 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 3.8, eyeUpMid.p[2] + 2.9, eyeUpMid.w, true);
    const lashT3 = hpt(eyeUpOut.p[0] + sgn * 0.8, eyeUpOut.p[1] + 3.8, eyeUpOut.p[2] + 2.4, eyeUpOut.w, true);
    const lashWing = hpt(eyeWing.p[0] + sgn * 1.8, eyeWing.p[1] + 2.8, eyeWing.p[2] + 1.8, eyeWing.w, true);

    b.paintFacet(lashB0, lashB1, lashT1, lashT0, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB1, lashB2, lashT2, lashT1, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB2, lashB3, lashT3, lashT2, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);
    b.paintFacet(lashB3, lashB4, lashWing, lashT3, PAL.inkDark, PAL.inkDark, 1, true, outHint, noRem);

    const crA0 = hpt(eyeUpIn.p[0] - sgn * 1.5, eyeUpIn.p[1] + 5.8, eyeUpIn.p[2] + 1.6, lidFoldIn.w, true);
    const crA1 = hpt(eyeUpMid.p[0], eyeUpMid.p[1] + 6.4, eyeUpMid.p[2] + 1.8, lidFoldMid.w, true);
    const crA2 = hpt(eyeUpOut.p[0] + sgn * 2.2, eyeUpOut.p[1] + 4.8, eyeUpOut.p[2] + 1.4, lidFoldOut.w, true);
    const crB0 = hpt(crA0.p[0], crA0.p[1] + 1.0, crA0.p[2], crA0.w, true);
    const crB1 = hpt(crA1.p[0], crA1.p[1] + 1.1, crA1.p[2], crA1.w, true);
    const crB2 = hpt(crA2.p[0], crA2.p[1] + 1.0, crA2.p[2], crA2.w, true);
    b.paintFacet(crA0, crA1, crB1, crB0, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, noRem);
    b.paintFacet(crA1, crA2, crB2, crB1, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, noRem);

    const loA0 = hpt(eyeLoMid.p[0], eyeLoMid.p[1] - 0.1, eyeLoMid.p[2] + 1.5, eyeLoMid.w, true);
    const loA1 = hpt(eyeLoOut.p[0], eyeLoOut.p[1] - 0.1, eyeLoOut.p[2] + 1.5, eyeLoOut.w, true);
    const loA2 = hpt(eyeOut.p[0], eyeOut.p[1] - 0.2, eyeOut.p[2] + 1.6, eyeOut.w, true);
    const loB0 = hpt(loA0.p[0], loA0.p[1] - 0.9, loA0.p[2], loA0.w, true);
    const loB1 = hpt(loA1.p[0], loA1.p[1] - 1.1, loA1.p[2], loA1.w, true);
    const loB2 = hpt(loA2.p[0], loA2.p[1] - 0.9, loA2.p[2], loA2.w, true);
    b.paintFacet(loA0, loA1, loB1, loB0, PAL.inkSoft, PAL.inkSoft, 1, true, outHint, noRem);
    b.paintFacet(loA1, loA2, loB2, loB1, PAL.inkDark, PAL.inkSoft, 1, true, outHint, noRem);

    // 1D. Concave "Follow-Me" Golden-Amber Anime Eye (recessed cleanly behind blinking eyelids!)
    const evalEyePlaneZ = (uOffMm: number, vOffMm: number): number => {
      const uOut = uOffMm * sgn;
      const latCurve =
        uOut >= 0
          ? -0.026 * uOut * uOut - 0.155 * uOut
          : -0.015 * uOut * uOut + 0.045 * uOut;
      const vertCurve = -0.009 * vOffMm * vOffMm;
      return ec[2] + 10.6 + latCurve + vertCurve;
    };

    const animeEyePt = (uOffMm: number, vOffMm: number, zRecessMm: number, trackW = 0): HeadPt =>
      hpt(
        ec[0] + uOffMm,
        ec[1] + vOffMm,
        evalEyePlaneZ(uOffMm, vOffMm) + zRecessMm,
        {
          sideSign: sgn,
          irisTrackWeight: trackW > 0.001 ? trackW : undefined,
        },
        true,
      );

    const makePoly16Loop = (
      radMm: number,
      xStretch: number,
      yStretch: number,
      yShiftMm: number,
      zRecessMm: number,
      trackW: number,
    ): HeadPt[] =>
      UNIT_POLYGON_16.map(([ux, uy]) =>
        animeEyePt(ux * radMm * xStretch, uy * radMm * yStretch + yShiftMm, zRecessMm, trackW),
      );

    const irisXS = 0.94;
    const irisYS = 1.12;
    const irisYC = 0.4;
    const pEyeCenter = animeEyePt(0, irisYC, -6.2, 1.0);
    const rpPupil = makePoly16Loop(3.8, irisXS * 0.90, irisYS * 1.04, irisYC + 0.15, -5.8, 1.0);
    const rpPupilRim = makePoly16Loop(5.0, irisXS * 0.93, irisYS * 1.03, irisYC + 0.10, -5.0, 0.96);
    const rpIrisIn = makePoly16Loop(8.4, irisXS, irisYS, irisYC, -3.6, 0.84);
    const rpIrisOut = makePoly16Loop(11.1, irisXS * 1.02, irisYS * 1.01, irisYC, -2.2, 0.58);
    const rpLimbal = makePoly16Loop(12.2, irisXS * 1.03, irisYS * 1.01, irisYC, -1.4, 0.28);
    const rpSclera = makePoly16Loop(16.0, 1.12, 0.94, 0.0, -2.2, 0);
    const rpScleraWrap = makePoly16Loop(18.8, 1.12, 0.95, 0.0, -7.2, 0);

    for (let i = 0; i < 16; i++) {
      const ni = (i + 1) % 16;
      const uyMid = (UNIT_POLYGON_16[i][1] + UNIT_POLYGON_16[ni][1]) * 0.5;
      const isTopShadow = uyMid > 0.34;
      const isUpperMid = uyMid > 0.02 && uyMid <= 0.34;
      const isLowerCrescent = uyMid < -0.24;
      const isBottomGlow = uyMid < -0.56;

      const irisInnerCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisMid
          : isBottomGlow
            ? PAL.irisGlow
            : isLowerCrescent
              ? PAL.irisBright
              : PAL.irisMid;
      const irisOuterCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisMid
          : isLowerCrescent
            ? PAL.irisBright
            : PAL.irisMid;

      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], PAL.pupil, 1, [0, 0, 1], noRem);
      const pupilRimCol = isTopShadow ? PAL.pupil : isUpperMid ? PAL.irisTopDark : PAL.pupilRim;
      b.paintFacet(rpPupil[i], rpPupilRim[i], rpPupilRim[ni], rpPupil[ni], pupilRimCol, pupilRimCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerCol, irisInnerCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterCol, irisOuterCol, 1, false, [0, 0, 1], noRem);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], PAL.irisTopDark, PAL.inkDark, 1, true, [0, 0, 1], noRem);

      const scleraCol = uyMid > 0.30 ? PAL.scleraShade : PAL.scleraLit;
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraCol, scleraCol, 1, true, [0, 0, 1], noRem);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], PAL.scleraShade, PAL.scleraShade, 1, true, [0, 0, 1], noRem);
    }

    const emitCatchOct = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      hex: string,
      zBoost: number,
      trackW: number,
    ) => {
      const center = animeEyePt(cx, cy, zBoost, trackW);
      const ring = UNIT_OCTAGON_8.map(([ux, uy]) =>
        animeEyePt(cx + ux * rx, cy + uy * ry, zBoost, trackW),
      );
      for (let k = 0; k < 8; k++) {
        b.paintTri(center, ring[k], ring[(k + 1) % 8], hex, 1, [0, 0, 1], noRem);
      }
    };
    emitCatchOct(-4.2, 4.2, 2.8, 2.3, PAL.catchlight, -1.6, 0.55);
    emitCatchOct(4.0, -4.0, 1.5, 1.3, PAL.catchlightWarm, -1.8, 0.62);
    emitCatchOct(4.6, 3.2, 0.90, 0.85, PAL.catchlight, -1.7, 0.50);

    // 1E. Infraorbital & zygomatic cheek
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, PAL.skinBase, 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1F. Sculpted 3D Anime Nose
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, PAL.skinBase, 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, PAL.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, PAL.skinShade, 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, PAL.skinBase, 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, PAL.skinShade, 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, PAL.skinBase, 0, [0, -0.4, 0.9]);

    // 1G. Cheeks, jawline & chin
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, PAL.skinBase, 0, outHint);
    b.paintFacet(underEyeMid, underEyeOut, cheekZygo, cheekHi, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekZygo, cheekLow, cheekHollow, cheekHi, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, PAL.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, PAL.skinBase, 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, PAL.skinBase, 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // Philtrum & perioral
    b.paintTri(pNoseBase, noseWing, nasoLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, PAL.skinBase, 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1H. Articulated 3D Anime Lips + Smile Seam + Manifold Recessed Oral Cavity/Teeth
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, PAL.lipUpper, PAL.lipUpper, 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, PAL.lipLower, PAL.lipLower, 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, PAL.lipLower, 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, PAL.skinBase, 0, outHint);

    const slOpts = { isLip: true, noRemesh: true };
    const slT0 = hpt(0, pMouthSeamUp.p[1] + 0.65, pMouthSeamUp.p[2] + 0.7, pMouthSeamUp.w, true);
    const slB0 = hpt(0, pMouthSeamUp.p[1] - 0.65, pMouthSeamUp.p[2] + 0.7, pMouthSeamUp.w, true);
    const slT1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] + 0.52, mouthSeamSideUp.p[2] + 0.7, mouthSeamSideUp.w, true);
    const slB1 = hpt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] - 0.45, mouthSeamSideUp.p[2] + 0.7, mouthSeamSideUp.w, true);
    const slTip = hpt(mouthCorner.p[0] * 0.96, mouthCorner.p[1] + 0.65, mouthCorner.p[2] + 0.7, mouthCorner.w, true);
    b.paintFacet(slT0, slT1, slB1, slB0, PAL.lipSeam, PAL.lipSeam, 0, true, outHint, slOpts);
    b.paintTri(slT1, slTip, slB1, PAL.lipSeam, 0, outHint, slOpts);

    const innerMouthZ = zLips - 15.0;
    const innerUpMid = hpt(0, pMouthSeamUp.p[1] + 3.6, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 }, true);
    const innerUpSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 2.4, innerMouthZ - 2.0, { sideSign: sgn, mouthCavityDepth: 1 }, true);
    const innerLoMid = hpt(0, pMouthSeamLo.p[1] - 5.5, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 }, true);
    const innerLoSide = hpt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 4.0, innerMouthZ - 2.0, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 }, true);
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, PAL.oralDark, PAL.oralMid, 5, true, [0, 0, 1]);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, PAL.oralMid, PAL.oralDark, 5, true, [0, -0.8, 0.6]);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, PAL.oralDark, 5, [0, -0.6, 0.8]);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, PAL.oralMid, PAL.tongue, 5, true, [0, 0.8, 0.6]);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, PAL.oralDark, 5, [0, 0.6, 0.8]);
    b.paintTri(mouthCorner, innerUpSide, innerLoSide, PAL.oralDark, 5, [-sgn, 0, 0]);

    const teethZ = zLips - 8.5;
    const tUp0 = hpt(0, pMouthSeamUp.p[1] + 2.4, teethZ, { mouthCavityDepth: 1 }, true);
    const tUp1 = hpt(sgn * 7.2, pMouthSeamUp.p[1] + 2.1, teethZ - 1.5, { mouthCavityDepth: 1 }, true);
    const tLo0 = hpt(0, pMouthSeamUp.p[1] - 1.5, teethZ - 0.2, { mouthCavityDepth: 1 }, true);
    const tLo1 = hpt(sgn * 7.0, pMouthSeamUp.p[1] - 1.3, teethZ - 1.6, { mouthCavityDepth: 1 }, true);
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, PAL.teethLit, PAL.teethLit, 5, true, [0, 0, 1], noRem);

    // ── 2. 360° EGG-ROUND ANIME CRANIAL VAULT & OCCIPUT (VERTICAL SHEET 1 PROFILE) ──
    const pFrontDome = hpt(sgn * 48.0, 1698.0, evalCranialSurfaceZ(48.0, 1698.0), { sideSign: sgn });
    const pTopLateral = hpt(sgn * 62.0, yCrownTop - 16.0, 4.0, { sideSign: sgn });
    const pParietalUpSide = hpt(sgn * 50.0, 1695.0, sCrownFront90.zBack + 6.0, { sideSign: sgn });

    const pBrowDomeSide = hpt(sgn * 65.0, 1674.0, evalCranialSurfaceZ(65.0, 1674.0), { sideSign: sgn });
    const pParietalMidSide = hpt(sgn * 83.0, 1674.0, 0.0, { sideSign: sgn });
    const pOcciputUpSide = hpt(sgn * 64.0, 1674.0, sCrownMid90.zBack + 12.0, { sideSign: sgn });

    const pTempleUpper = hpt(sgn * hwCrownLo, 1650.0, 30.0, { sideSign: sgn });
    const pParietalBoss = hpt(sgn * (hwCrownLo + 2.0), 1650.0, -32.0, { sideSign: sgn });
    const pOcciputHiSide = hpt(sgn * 64.0, 1650.0, sOcciputHiSide.zBack + 12.0, { sideSign: sgn });

    const pTemporalMid = hpt(sgn * (hwTemple + 0.5), 1600.0, 4.0, { sideSign: sgn });
    const pTemporalBack = hpt(sgn * 85.0, 1596.0, -52.0, { sideSign: sgn });
    const pOcciputSide = hpt(sgn * 60.0, 1596.0, zOcciput + 12.0, { sideSign: sgn });

    const pMastoidMid = hpt(sgn * 74.0, 1544.0, -48.0, { sideSign: sgn });
    const pOcciputLoSide = hpt(sgn * 50.0, 1542.0, sOcciputLoSide.zBack + 10.0, { sideSign: sgn });

    const pMastoid = hpt(sgn * 60.0, 1506.0, -30.0, { sideSign: sgn });
    const pSubOcciputSide = hpt(sgn * 40.0, 1500.0, sSubOcciputSide.zBack + 8.0, { sideSign: sgn });
    const pNapeSide = hpt(sgn * 32.0, 1474.0, sSubMentalSide.zBack + 7.0, { sideSign: sgn });

    b.paintFacet(pHairlineMid, foreheadCorner, pBrowDomeSide, pBrowRidgeMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.25, 0.55, 0.78]);
    b.paintFacet(pBrowRidgeMid, pBrowDomeSide, pFrontDome, pCrownFront, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.28, 0.78, 0.55]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pBrowDomeSide, PAL.skinBase, 2, [sgn * 0.72, 0.35, 0.58]);
    b.paintFacet(pBrowDomeSide, pTempleUpper, pParietalMidSide, pFrontDome, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.82, 0.45, 0.25]);
    b.paintFacet(pFrontDome, pParietalMidSide, pParietalBoss, pTopLateral, PAL.skinBase, PAL.skinBase, 2, false, [sgn * 0.78, 0.62, 0.0]);
    b.paintTri(pTempleUpper, pParietalBoss, pParietalMidSide, PAL.skinBase, 2, [sgn * 0.90, 0.35, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputUpSide, pParietalUpSide, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputUpSide, pOcciputHiMid, pParietalMid, PAL.skinBase, PAL.skinBase, 2, false, [sgn * 0.3, 0.5, -0.82]);

    b.paintTri(pParietalBoss, pOcciputHiSide, pOcciputUpSide, PAL.skinBase, 2, [sgn * 0.65, 0.35, -0.66]);
    b.paintTri(pOcciputUpSide, pOcciputHiSide, pOcciputHiMid, PAL.skinBase, 2, [sgn * 0.3, 0.35, -0.88]);

    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, PAL.skinBase, PAL.skinBase, 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, PAL.skinBase, PAL.skinBase, 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, PAL.skinBase, PAL.skinBase, 2, false, backHint);

    // Sculpted 3D ear root embedded on sleek temporal cheek wall around Z = zEarCenter (-16.0 mm)
    const earRootTop = hpt(sgn * 90.0, 1574.0, zEarCenter + 8.5, { sideSign: sgn });
    const earRootMid = hpt(sgn * 89.5, 1550.0, zEarCenter + 8.0, { sideSign: sgn });
    const earRootBot = hpt(sgn * 81.0, 1524.0, zEarCenter + 4.0, { sideSign: sgn });
    const earRootBackTop = hpt(sgn * 89.0, 1572.0, zEarCenter - 6.0, { sideSign: sgn });
    const earRootBackBot = hpt(sgn * 79.0, 1526.0, zEarCenter - 8.0, { sideSign: sgn });

    b.paintTri(templeHigh, templeLow, pTemporalMid, PAL.skinBase, 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, PAL.skinBase, 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, PAL.skinBase, 2, [sgn * 0.85, -0.25, 0.25]);

    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, PAL.skinBase, 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, PAL.skinBase, 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.25, -0.18, -0.95]);

    b.paintTri(jawAngle, pMastoid, earRootBot, PAL.skinBase, 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, PAL.skinBase, 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, PAL.skinBase, 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.2, -0.58, -0.78]);

    // ── 3. SCULPTED 3D ANIME EARS ──
    const earTop = hpt(sgn * 101.0, 1580.0, zEarCenter - 5.5, { sideSign: sgn }, true);
    const earOuterHi = hpt(sgn * 107.0, 1569.0, zEarCenter - 11.0, { sideSign: sgn }, true);
    const earOuterMid = hpt(sgn * 106.0, 1551.0, zEarCenter - 12.0, { sideSign: sgn }, true);
    const earOuterLo = hpt(sgn * 100.0, 1534.0, zEarCenter - 8.0, { sideSign: sgn }, true);
    const earLobe = hpt(sgn * 91.5, 1520.0, zEarCenter - 2.0, { sideSign: sgn }, true);

    const earAntiHi = hpt(sgn * 100.5, 1573.0, zEarCenter - 3.2, { sideSign: sgn }, true);
    const earAntiLo = hpt(sgn * 92.8, 1535.0, zEarCenter - 2.0, { sideSign: sgn }, true);
    const earConcha = hpt(sgn * 96.8, 1550.0, zEarCenter - 7.4, { sideSign: sgn }, true);
    const earTragus = hpt(sgn * 96.0, 1549.0, zEarCenter + 5.4, { sideSign: sgn }, true);
    const earBackMid = hpt(sgn * 99.0, 1551.0, zEarCenter - 15.2, { sideSign: sgn }, true);

    b.paintTri(earRootTop, earTop, earAntiHi, PAL.skinBase, 3, [sgn * 0.4, 0.25, 0.88]);
    b.paintTri(earTop, earOuterHi, earAntiHi, PAL.skinBase, 3, [sgn * 0.45, 0.18, 0.88]);
    b.paintTri(earOuterHi, earOuterMid, earAntiHi, PAL.skinBase, 3, [sgn * 0.48, 0.08, 0.88]);
    b.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, PAL.skinBase, PAL.skinBase, 3, true, [sgn * 0.45, 0.0, 0.88]);
    b.paintTri(earRootTop, earAntiHi, earConcha, PAL.skinWarm, 3, [sgn * 0.3, 0.05, 0.95]);
    b.paintTri(earRootTop, earConcha, earTragus, PAL.skinShade, 3, [sgn * 0.3, 0.0, 0.95]);
    b.paintTri(earRootTop, earTragus, earRootMid, PAL.skinBase, 3, [sgn * 0.4, 0.05, 0.9]);
    b.paintTri(earAntiHi, earAntiLo, earConcha, PAL.skinWarm, 3, [sgn * 0.35, 0.0, 0.92]);
    b.paintTri(earTragus, earConcha, earAntiLo, PAL.skinShade, 3, [sgn * 0.3, -0.05, 0.95]);
    b.paintTri(earRootMid, earTragus, earRootBot, PAL.skinBase, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintTri(earTragus, earAntiLo, earRootBot, PAL.skinWarm, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, PAL.skinBase, PAL.skinBase, 3, true, [sgn * 0.4, -0.2, 0.88]);

    b.paintTri(earRootTop, earRootBackTop, earTop, PAL.skinBase, 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earTop, earRootBackTop, earBackMid, PAL.skinBase, 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earTop, earBackMid, earOuterHi, PAL.skinBase, 3, [sgn * 0.45, 0.15, -0.88]);
    b.paintTri(earOuterHi, earBackMid, earOuterMid, PAL.skinBase, 3, [sgn * 0.46, 0.05, -0.88]);
    b.paintTri(earOuterMid, earBackMid, earOuterLo, PAL.skinBase, 3, [sgn * 0.45, -0.05, -0.88]);
    b.paintTri(earOuterLo, earBackMid, earLobe, PAL.skinBase, 3, [sgn * 0.4, -0.15, -0.88]);
    b.paintTri(earLobe, earBackMid, earRootBackBot, PAL.skinBase, 3, [sgn * 0.35, -0.2, -0.88]);
    b.paintTri(earLobe, earRootBackBot, earRootBot, PAL.skinBase, 3, [sgn * 0.3, -0.25, -0.88]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, PAL.skinBase, 3, [sgn * 0.35, 0.0, -0.92]);

    // ── 4. SLENDER NECK -> EXACT SHARED 8-PT NECK WELD COLLAR (`Y = 1434.0 mm`) ──
    const zThroatF = 30.0;
    const neckUp0 = hpt(0, pUnderChin.p[1] - 2.0, zThroatF + 3.0);
    const neckUp1 = hpt(sgn * 17.5, 1473.0, zThroatF, { sideSign: sgn });
    const neckUp2 = hpt(sgn * 31.5, 1474.0, zThroatF - 14.0, { sideSign: sgn });
    const neckUp3 = hpt(sgn * 38.0, 1475.0, -4.0, { sideSign: sgn });
    const neckUp4 = hpt(sgn * 37.0, 1474.0, -24.0, { sideSign: sgn });
    const neckUp5 = pNapeSide;
    const neckUp7 = pNapeMid;
    const neckUp6 = hpt(
      lerp(0, pNapeSide.p[0], 0.52),
      pNapeMid.p[1],
      lerp(pNapeMid.p[2], pNapeSide.p[2], 0.45),
      { sideSign: sgn },
    );

    b.paintTri(pChinTip, chinSide, pUnderChin, PAL.skinBase, 4, [0, -0.95, 0.25]);
    b.paintTri(pUnderChin, chinSide, neckUp1, PAL.skinBase, 4, [sgn * 0.25, -0.85, 0.45]);
    b.paintTri(pUnderChin, neckUp1, neckUp0, PAL.skinBase, 4, [0, -0.80, 0.60]);
    b.paintFacet(chinSide, jawLow, neckUp2, neckUp1, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.45, -0.75, 0.45]);
    b.paintFacet(jawLow, jawAngle, neckUp3, neckUp2, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.72, -0.60, 0.25]);
    b.paintFacet(jawAngle, pMastoid, neckUp4, neckUp3, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.82, -0.50, -0.15]);
    b.paintTri(pMastoid, pNapeSide, neckUp4, PAL.skinBase, 2, [sgn * 0.68, -0.55, -0.48]);
    b.paintTri(pSubOcciputSide, pMastoid, pNapeSide, PAL.skinBase, 2, [sgn * 0.48, -0.60, -0.65]);
    b.paintTri(pSubOcciputMid, pSubOcciputSide, neckUp6, PAL.skinBase, 2, [sgn * 0.22, -0.65, -0.72]);
    b.paintTri(pSubOcciputSide, pNapeSide, neckUp6, PAL.skinBase, 2, [sgn * 0.30, -0.62, -0.72]);
    b.paintTri(pSubOcciputMid, neckUp6, neckUp7, PAL.skinBase, 2, [0.05 * sgn, -0.65, -0.74]);

    // Mid-cervical section at Y = 1454 mm blending gracefully into Y = 1434.0 mm weld collar
    const zCM = -14.0;
    const hFM = 41.5;
    const hBM = 45.0;
    const hwM = 42.5;
    const neckMid8: HeadPt[] = [
      hpt(0, 1454.0, zCM + hFM * 0.98),
      hpt(sgn * hwM * 0.42, 1454.0, zCM + hFM * 0.93, { sideSign: sgn }),
      hpt(sgn * hwM * 0.80, 1454.0, zCM + hFM * 0.68, { sideSign: sgn }),
      hpt(sgn * hwM * 1.00, 1454.0, zCM + hFM * 0.28, { sideSign: sgn }),
      hpt(sgn * hwM * 0.99, 1454.0, zCM - hBM * 0.30, { sideSign: sgn }),
      hpt(sgn * hwM * 0.78, 1454.0, zCM - hBM * 0.74, { sideSign: sgn }),
      hpt(sgn * hwM * 0.40, 1454.0, zCM - hBM * 0.95, { sideSign: sgn }),
      hpt(0, 1454.0, zCM - hBM * 0.96),
    ];

    const weldCoords = getMannequinNeckCollarCoords8(sgn);
    const neckWeld8: HeadPt[] = weldCoords.map((c, idx) =>
      hpt(c[0], c[1], c[2], idx === 0 || idx === 7 ? {} : { sideSign: sgn }, true),
    );
    const neckUp8: HeadPt[] = [
      neckUp0,
      neckUp1,
      neckUp2,
      neckUp3,
      neckUp4,
      neckUp5,
      neckUp6,
      neckUp7,
    ];

    const connectNeckBand = (
      up: HeadPt[],
      lo: HeadPt[],
      cUp: Vec3,
      cLo: Vec3,
      colTop: string,
      colBot: string,
    ) => {
      for (let k = 0; k < 7; k++) {
        const A = up[k];
        const B = up[k + 1];
        const C = lo[k + 1];
        const D = lo[k];
        const qm: Vec3 = [
          (A.p[0] + B.p[0] + C.p[0] + D.p[0]) * 0.25,
          (A.p[1] + B.p[1] + C.p[1] + D.p[1]) * 0.25,
          (A.p[2] + B.p[2] + C.p[2] + D.p[2]) * 0.25,
        ];
        const hint = vSub(qm, vLerp(cUp, cLo, 0.5));
        b.paintFacet(A, B, C, D, colTop, colBot, 4, true, hint);
      }
    };

    connectNeckBand(neckUp8, neckMid8, [0, 1474, -12], [0, 1454, zCM], PAL.skinBase, PAL.skinBase);
    connectNeckBand(
      neckMid8,
      neckWeld8,
      [0, 1454, zCM],
      [0, MANNEQUIN_NECK_WELD_Y_MM, zCM],
      PAL.skinBase,
      PAL.skinBase,
    );
  }

  const allTris = remeshMannequinHeadShell(b.tris, 3);
  const triCount = allTris.length;
  const cosThresh = Math.cos((58 * Math.PI) / 180);
  const faceUnit = new Float32Array(triCount * 3);
  const faceW = new Float32Array(triCount * 3);
  const posBucket = new Map<string, number[]>();
  const edgeAudit = new Map<string, number>();
  const qKey = (p: Vec3) =>
    `${Math.round(p[0] * 10)}_${Math.round(p[1] * 10)}_${Math.round(p[2] * 10)}`;

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
    const w = vCross(vSub(tr.b, tr.a), vSub(tr.c, tr.a));
    const len = Math.hypot(w[0], w[1], w[2]);
    faceW[t * 3] = w[0];
    faceW[t * 3 + 1] = w[1];
    faceW[t * 3 + 2] = w[2];
    if (len > 1e-8) {
      faceUnit[t * 3] = w[0] / len;
      faceUnit[t * 3 + 1] = w[1] / len;
      faceUnit[t * 3 + 2] = w[2] / len;
    } else {
      faceUnit[t * 3 + 2] = 1;
    }
    for (const p of [tr.a, tr.b, tr.c]) {
      const k = qKey(p);
      const list = posBucket.get(k);
      if (list) list.push(t);
      else posBucket.set(k, [t]);
    }
  }

  const positionsArr: number[] = [];
  const normalsArr: number[] = [];
  const colorsArr: number[] = [];
  const bodyRigArr: number[] = [];
  const fingerRigArr: number[] = [];
  const faceMouthArr: number[] = [];
  const faceEyeArr: number[] = [];
  const indices = new Uint32Array(triCount * 3);
  const vertDedup = new Map<string, number>();
  const weldPosMap = new Map<string, number>();

  const skinBaseLin = hexLin(PAL.skinBase);
  const skinWarmLin = hexLin(PAL.skinWarm);
  const skinShadeLin = hexLin(PAL.skinShade);
  const skinLitLin = hexLin(PAL.skinLit);
  const blushLin = hexLin(PAL.skinBlush);

  const emitHeadCorner = (
    p: Vec3,
    w: MannequinHeadRigWeights,
    tIdx: number,
    tr: RawHeadTri,
  ): { vertIdx: number; geoIdx: number } => {
    const isWeldCollar = Math.abs(p[1] - MANNEQUIN_NECK_WELD_Y_MM) < 0.35;
    let nx: number;
    let ny: number;
    let nz: number;

    if (isWeldCollar) {
      const cn = evalMannequinNeckCollarNormal(p[0], p[2]);
      nx = cn[0];
      ny = cn[1];
      nz = cn[2];
    } else {
      const rnx = faceUnit[tIdx * 3];
      const rny = faceUnit[tIdx * 3 + 1];
      const rnz = faceUnit[tIdx * 3 + 2];
      const incident = posBucket.get(qKey(p));
      let sx = 0;
      let sy = 0;
      let sz = 0;
      if (incident) {
        for (let j = 0; j < incident.length; j++) {
          const it = incident[j];
          const ot = allTris[it];
          // Notice: eyebrows SHARE smooth normals with surrounding forehead skin -> ZERO brow/temple seam!
          if (Boolean(ot.isLip) !== Boolean(tr.isLip)) continue;
          if ((ot.zone === 1) !== (tr.zone === 1)) continue;
          const dot =
            rnx * faceUnit[it * 3] +
            rny * faceUnit[it * 3 + 1] +
            rnz * faceUnit[it * 3 + 2];
          if (dot >= cosThresh) {
            sx += faceW[it * 3];
            sy += faceW[it * 3 + 1];
            sz += faceW[it * 3 + 2];
          }
        }
      }
      const nl = Math.hypot(sx, sy, sz);
      nx = nl > 1e-8 ? sx / nl : rnx;
      ny = nl > 1e-8 ? sy / nl : rny;
      nz = nl > 1e-8 ? sz / nl : rnz;
    }

    const pk = qKey(p);
    let geoIdx = weldPosMap.get(pk);
    if (geoIdx === undefined) {
      geoIdx = weldPosMap.size;
      weldPosMap.set(pk, geoIdx);
    }

    const dedupKey = `${pk}|${tr.hex}|${Math.round(nx * 40)}_${Math.round(ny * 40)}_${Math.round(nz * 40)}`;
    const ex = vertDedup.get(dedupKey);
    if (ex !== undefined) return { vertIdx: ex, geoIdx };

    const vIdx = positionsArr.length / 3;
    vertDedup.set(dedupKey, vIdx);

    positionsArr.push(p[0], p[1], p[2]);
    normalsArr.push(nx, ny, nz);

    const ax = Math.abs(p[0]);
    let col = isWeldCollar ? skinBaseLin : hexLin(tr.hex);
    let extraUnderChinAO = 0;
    if (
      (tr.zone === 0 || tr.zone === 2 || tr.zone === 4) &&
      !tr.isBrow &&
      !tr.isLip &&
      !tr.isSocket &&
      !isWeldCollar
    ) {
      const blushG =
        Math.exp(-(Math.pow((ax - 48.0) / 16.0, 2) + Math.pow((p[1] - 1536.0) / 11.0, 2))) *
        smoothstep(32, 78, p[2]) *
        0.15;
      if (blushG > 0.002) {
        col = mixRgb(col, blushLin, blushG);
      }
      const noseHi =
        Math.exp(-(Math.pow(ax / 5.0, 2) + Math.pow((p[1] - 1540.0) / 12.0, 2))) *
        smoothstep(112, 127, p[2]) *
        0.14;
      if (noseHi > 0.002) {
        col = mixRgb(col, skinLitLin, noseHi);
      }
      const underChinShade =
        smoothstep(1486, 1464, p[1]) *
        smoothstep(1438, 1468, p[1]) *
        smoothstep(6, 58, p[2]) *
        0.22;
      extraUnderChinAO = underChinShade * 0.28;
      if (underChinShade > 0.002) {
        col = mixRgb(col, skinShadeLin, underChinShade);
      }
      if (p[2] < -25) {
        col = mixRgb(col, skinWarmLin, smoothstep(-25, -92, p[2]) * 0.10);
      }
      if (p[1] < MANNEQUIN_NECK_WELD_Y_MM + 24) {
        const tWeld = smoothstep(MANNEQUIN_NECK_WELD_Y_MM, MANNEQUIN_NECK_WELD_Y_MM + 24, p[1]);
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
          : clamp(0.96 + ny * 0.025 - extraUnderChinAO, 0.82, 1.0);
    faceEyeArr.push(
      w.mouthCavityDepth ?? 0,
      w.upperLidWeight ?? 0,
      w.lowerLidWeight ?? 0,
      ao,
    );

    return { vertIdx: vIdx, geoIdx };
  };

  for (let t = 0; t < triCount; t++) {
    const tr = allTris[t];
    const rA = emitHeadCorner(tr.a, tr.wa, t, tr);
    const rB = emitHeadCorner(tr.b, tr.wb, t, tr);
    const rC = emitHeadCorner(tr.c, tr.wc, t, tr);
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
