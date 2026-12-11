import * as THREE from 'three';
import { ELIANA_3D_TESTE_PALETTE } from './eliana3dTesteLandmarker';

export interface Eliana3DTesteHeadFaceRigOutputs {
  jawWeight: number[];
  upperLipWeight: number[];
  lowerLipWeight: number[];
  mouthCornerSide: number[];
  mouthCavityDepth: number[];
  upperEyelidWeight: number[];
  lowerEyelidWeight: number[];
  irisTrackWeight: number[];
}

export interface Eliana3DTestePt3 {
  x: number;
  y: number;
  z: number;
  c: string;
  jaw?: number;
  uLip?: number;
  lLip?: number;
  corner?: number;
  cavity?: number;
  uLid?: number;
  lLid?: number;
  iris?: number;
}

type Vec3 = [number, number, number];

interface HeadRigMeta {
  sideSign?: -1 | 0 | 1;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  eyeGazeWeight?: number;
}

interface HeadPoint3D {
  p: Vec3;
  w: HeadRigMeta;
}

interface RawHeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: HeadRigMeta;
  wb: HeadRigMeta;
  wc: HeadRigMeta;
  hex: string;
  /** 0 = face, 1 = eye/socket, 2 = cranium, 3 = ear, 4 = neck/collar, 5 = oral interior */
  zone: number;
  isBrow?: boolean;
  isSocket?: boolean;
  isLash?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToRgb01(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function pt(x: number, y: number, z: number, w: HeadRigMeta = {}): HeadPoint3D {
  return { p: [x, y, z], w };
}

function triUnitNormal(pa: Vec3, pb: Vec3, pc: Vec3): Vec3 {
  const e1x = pb[0] - pa[0];
  const e1y = pb[1] - pa[1];
  const e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0];
  const e2y = pc[1] - pa[1];
  const e2z = pc[2] - pa[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function triEquilateralQuality(pa: Vec3, pb: Vec3, pc: Vec3): number {
  const l1 = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  const l2 = Math.hypot(pc[0] - pb[0], pc[1] - pb[1], pc[2] - pb[2]);
  const l3 = Math.hypot(pa[0] - pc[0], pa[1] - pc[1], pa[2] - pc[2]);
  const sumSq = l1 * l1 + l2 * l2 + l3 * l3;
  if (sumSq < 1e-9) return 0;
  const e1x = pb[0] - pa[0];
  const e1y = pb[1] - pa[1];
  const e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0];
  const e2y = pc[1] - pa[1];
  const e2z = pc[2] - pa[2];
  const area2 = Math.hypot(
    e1y * e2z - e1z * e2y,
    e1z * e2x - e1x * e2z,
    e1x * e2y - e1y * e2x,
  );
  return (1.7320508 * area2) / sumSq;
}

function edgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

function lerpRigMeta(a: HeadRigMeta, b: HeadRigMeta, t = 0.5): HeadRigMeta {
  return {
    sideSign: a.sideSign || b.sideSign || 0,
    jawWeight: lerp(a.jawWeight ?? 0, b.jawWeight ?? 0, t),
    upperLipWeight: lerp(a.upperLipWeight ?? 0, b.upperLipWeight ?? 0, t),
    lowerLipWeight: lerp(a.lowerLipWeight ?? 0, b.lowerLipWeight ?? 0, t),
    mouthCornerSide: a.mouthCornerSide || b.mouthCornerSide || 0,
    mouthCavityDepth: lerp(a.mouthCavityDepth ?? 0, b.mouthCavityDepth ?? 0, t),
    eyelidWeight: lerp(a.eyelidWeight ?? 0, b.eyelidWeight ?? 0, t),
    eyeGazeWeight: lerp(a.eyeGazeWeight ?? 0, b.eyeGazeWeight ?? 0, t),
  };
}

function createHeadFacetBuilder() {
  const tris: RawHeadTri[] = [];

  const paintTri = (
    A: HeadPoint3D,
    B: HeadPoint3D,
    C: HeadPoint3D,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLash?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    },
  ) => {
    const n = triUnitNormal(A.p, B.p, C.p);
    const dot = n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2];
    const flip = dot < 0;
    const pB = flip ? C : B;
    const pC = flip ? B : C;
    tris.push({
      a: [A.p[0], A.p[1], A.p[2]],
      b: [pB.p[0], pB.p[1], pB.p[2]],
      c: [pC.p[0], pC.p[1], pC.p[2]],
      wa: { ...A.w },
      wb: { ...pB.w },
      wc: { ...pC.w },
      hex,
      zone,
      isBrow: opts?.isBrow,
      isSocket: opts?.isSocket,
      isLash: opts?.isLash,
      isLip: opts?.isLip,
      noRemesh: opts?.noRemesh,
    });
  };

  const paintFacet = (
    A: HeadPoint3D,
    B: HeadPoint3D,
    C: HeadPoint3D,
    D: HeadPoint3D,
    hex1: string,
    hex2: string,
    zone: number,
    diagAC: boolean,
    outHint: Vec3,
    opts?: {
      isBrow?: boolean;
      isSocket?: boolean;
      isLash?: boolean;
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

function evalHeadAdaptiveEdgeLen(
  p: Vec3,
  w: HeadRigMeta,
  zone: number,
  isSocket: boolean,
  isLip: boolean,
): number {
  if (isSocket) return 5.8;
  if (zone === 3) return 7.8;
  if (zone === 2) {
    const isBack = p[2] < -15 || p[1] > 95;
    return isBack ? 15.5 : 11.8;
  }
  if (zone === 4) {
    return p[1] < -78 ? 13.0 : 10.4;
  }
  if (isLip || (w.upperLipWeight ?? 0) > 0.3 || (w.lowerLipWeight ?? 0) > 0.3) {
    return 4.4;
  }
  if ((w.eyelidWeight ?? 0) > 0.25) {
    return 5.0;
  }
  if (Math.abs(p[0]) < 16 && p[1] > -12 && p[1] < 38 && p[2] > 50) {
    return 4.8;
  }
  if (p[1] > 62) return 11.5;
  return 8.0;
}

interface RemeshVert {
  p: Vec3;
  w: HeadRigMeta;
  isBoundary: boolean;
  isCorner: boolean;
  noFairing: boolean;
  zone: number;
  isSocket: boolean;
}

interface RemeshTri {
  a: number;
  b: number;
  c: number;
  zone: number;
  hex: string;
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  dead?: boolean;
}

/**
 * Remalhagem Isotrópica Adaptativa Botsch-Kobbelt com subdivisão curva PN-Hermite,
 * Edge Flip equilátero e relaxamento tangencial (mesmo motor de qualidade da Índigo).
 */
function remeshHeadShellAdaptive(
  shellTris: RawHeadTri[],
  iterations = 3,
): RawHeadTri[] {
  if (shellTris.length === 0) return [];

  const verts: RemeshVert[] = [];
  const tris: RemeshTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddVert = (
    p: Vec3,
    w: HeadRigMeta,
    zone: number,
    isSocket: boolean,
    isLip: boolean,
  ): number => {
    const lipSeamTag = w.mouthCornerSide
      ? 0
      : (w.upperLipWeight ?? 0) > 0.88 && (w.lowerLipWeight ?? 0) < 0.1
        ? 1
        : (w.lowerLipWeight ?? 0) > 0.88 && (w.upperLipWeight ?? 0) < 0.1
          ? 2
          : 0;
    const key = `${lipSeamTag}:${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const existing = vMap.get(key);
    if (existing !== undefined) {
      const ev = verts[existing];
      ev.w = {
        sideSign: ev.w.sideSign || w.sideSign || 0,
        jawWeight: Math.max(ev.w.jawWeight ?? 0, w.jawWeight ?? 0),
        upperLipWeight: Math.max(
          ev.w.upperLipWeight ?? 0,
          w.upperLipWeight ?? 0,
        ),
        lowerLipWeight: Math.max(
          ev.w.lowerLipWeight ?? 0,
          w.lowerLipWeight ?? 0,
        ),
        mouthCornerSide: ev.w.mouthCornerSide || w.mouthCornerSide || 0,
        mouthCavityDepth: Math.max(
          ev.w.mouthCavityDepth ?? 0,
          w.mouthCavityDepth ?? 0,
        ),
        eyelidWeight: Math.max(ev.w.eyelidWeight ?? 0, w.eyelidWeight ?? 0),
        eyeGazeWeight: Math.max(ev.w.eyeGazeWeight ?? 0, w.eyeGazeWeight ?? 0),
      };
      if (isSocket) ev.isSocket = true;
      return existing;
    }

    const pinDetail =
      (w.eyelidWeight ?? 0) > 0.2 ||
      (w.upperLipWeight ?? 0) > 0.25 ||
      (w.lowerLipWeight ?? 0) > 0.25 ||
      Boolean(w.mouthCornerSide) ||
      isSocket ||
      isLip ||
      zone === 3;
    const isNoseTip =
      zone === 0 &&
      Math.abs(p[0]) < 14 &&
      p[1] > -6 &&
      p[1] < 24 &&
      p[2] > 60;

    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      w: { ...w },
      isBoundary: false,
      isCorner: false,
      noFairing: pinDetail || isNoseTip,
      zone,
      isSocket,
    });
    vMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < shellTris.length; i++) {
    const tr = shellTris[i];
    const a = getOrAddVert(
      tr.a,
      tr.wa,
      tr.zone,
      Boolean(tr.isSocket),
      Boolean(tr.isLip),
    );
    const b = getOrAddVert(
      tr.b,
      tr.wb,
      tr.zone,
      Boolean(tr.isSocket),
      Boolean(tr.isLip),
    );
    const c = getOrAddVert(
      tr.c,
      tr.wc,
      tr.zone,
      Boolean(tr.isSocket),
      Boolean(tr.isLip),
    );
    if (a === b || b === c || c === a) continue;
    tris.push({
      a,
      b,
      c,
      zone: tr.zone,
      hex: tr.hex,
      isBrow: tr.isBrow,
      isSocket: tr.isSocket,
      isLip: tr.isLip,
    });
  }

  const computeTopologyAndNormals = () => {
    const edgeTris = new Map<string, number[]>();
    const vNorms: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let vi = 0; vi < verts.length; vi++) {
      verts[vi].isBoundary = false;
      verts[vi].isCorner = false;
    }

    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti];
      if (t.dead) continue;
      const pa = verts[t.a].p;
      const pb = verts[t.b].p;
      const pc = verts[t.c].p;
      const e1x = pb[0] - pa[0];
      const e1y = pb[1] - pa[1];
      const e1z = pb[2] - pa[2];
      const e2x = pc[0] - pa[0];
      const e2y = pc[1] - pa[1];
      const e2z = pc[2] - pa[2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;

      if (!t.isSocket) {
        vNorms[t.a][0] += nx;
        vNorms[t.a][1] += ny;
        vNorms[t.a][2] += nz;
        vNorms[t.b][0] += nx;
        vNorms[t.b][1] += ny;
        vNorms[t.b][2] += nz;
        vNorms[t.c][0] += nx;
        vNorms[t.c][1] += ny;
        vNorms[t.c][2] += nz;
      }

      const pairs: [number, number][] = [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ];
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(pairs[k][0], pairs[k][1]);
        const list = edgeTris.get(key);
        if (list) list.push(ti);
        else edgeTris.set(key, [ti]);
      }
    }

    for (let vi = 0; vi < verts.length; vi++) {
      const n = vNorms[vi];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n[0] /= l;
      n[1] /= l;
      n[2] /= l;
    }

    const seamEdges = new Set<string>();
    const seamCount = new Int32Array(verts.length);

    edgeTris.forEach((list, key) => {
      let isSeam = list.length !== 2;
      if (!isSeam) {
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        const isFaceCraniumJoin =
          (t0.zone === 0 && t1.zone === 2) || (t0.zone === 2 && t1.zone === 0);
        if (
          (t0.zone !== t1.zone && !isFaceCraniumJoin) ||
          Boolean(t0.isSocket) !== Boolean(t1.isSocket) ||
          Boolean(t0.isBrow) !== Boolean(t1.isBrow) ||
          Boolean(t0.isLip) !== Boolean(t1.isLip)
        ) {
          isSeam = true;
        } else if (t0.zone === 3 && t1.zone === 3) {
          const n0 = triUnitNormal(
            verts[t0.a].p,
            verts[t0.b].p,
            verts[t0.c].p,
          );
          const n1 = triUnitNormal(
            verts[t1.a].p,
            verts[t1.b].p,
            verts[t1.c].p,
          );
          if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.35) {
            isSeam = true;
          }
        }
      }
      if (isSeam) {
        seamEdges.add(key);
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        verts[u].isBoundary = true;
        verts[v].isBoundary = true;
        seamCount[u]++;
        seamCount[v]++;
      }
    });

    for (let vi = 0; vi < verts.length; vi++) {
      if (seamCount[vi] >= 3) verts[vi].isCorner = true;
      if (Math.abs(verts[vi].p[0]) < 0.15) verts[vi].noFairing = true;
    }

    return { edgeTris, vNorms, seamEdges };
  };

  for (let iter = 0; iter < iterations; iter++) {
    // PASSO A: Divisão curva PN-Hermite (sem T-junctions!)
    {
      const { edgeTris, vNorms } = computeTopologyAndNormals();
      const splitMid = new Map<string, number>();

      edgeTris.forEach((list, key) => {
        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const pu = verts[u].p;
        const pv = verts[v].p;
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1], pv[2] - pu[2]);
        const midP: Vec3 = [
          (pu[0] + pv[0]) * 0.5,
          (pu[1] + pv[1]) * 0.5,
          (pu[2] + pv[2]) * 0.5,
        ];
        const midW = lerpRigMeta(verts[u].w, verts[v].w, 0.5);
        const zone = Math.min(verts[u].zone, verts[v].zone);
        const isSock = verts[u].isSocket || verts[v].isSocket;
        const target = evalHeadAdaptiveEdgeLen(midP, midW, zone, isSock, false);

        if (len <= target * 1.33) return;

        const nu = vNorms[u];
        const nv = vNorms[v];
        const dx = pv[0] - pu[0];
        const dy = pv[1] - pu[1];
        const dz = pv[2] - pu[2];
        const dotU = dx * nu[0] + dy * nu[1] + dz * nu[2];
        const dotV = dx * nv[0] + dy * nv[1] + dz * nv[2];
        const curveScale =
          isSock || verts[u].noFairing || verts[v].noFairing ? 0.04 : 0.11;
        const cx =
          midP[0] +
          curveScale * (dotV * nv[0] - dotU * nu[0]) * 0.5;
        const cy =
          midP[1] +
          curveScale * (dotV * nv[1] - dotU * nu[1]) * 0.5;
        const cz =
          midP[2] +
          curveScale * (dotV * nv[2] - dotU * nu[2]) * 0.5;

        const mIdx = verts.length;
        verts.push({
          p: [
            Math.abs(pu[0]) < 0.15 && Math.abs(pv[0]) < 0.15 ? 0 : cx,
            cy,
            cz,
          ],
          w: midW,
          isBoundary: list.length !== 2,
          isCorner: false,
          noFairing: verts[u].noFairing && verts[v].noFairing,
          zone,
          isSocket: isSock,
        });
        splitMid.set(key, mIdx);
      });

      if (splitMid.size > 0) {
        const baseCount = tris.length;
        for (let ti = 0; ti < baseCount; ti++) {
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
          const pushSub = (a: number, b: number, c: number) => {
            tris.push({
              a,
              b,
              c,
              zone: t.zone,
              hex: t.hex,
              isBrow: t.isBrow,
              isSocket: t.isSocket,
              isLip: t.isLip,
            });
          };

          if (mask === 7) {
            pushSub(t.a, mAB!, mCA!);
            pushSub(mAB!, t.b, mBC!);
            pushSub(mCA!, mBC!, t.c);
            pushSub(mAB!, mBC!, mCA!);
          } else if (mask === 1) {
            pushSub(t.a, mAB!, t.c);
            pushSub(mAB!, t.b, t.c);
          } else if (mask === 2) {
            pushSub(t.a, t.b, mBC!);
            pushSub(t.a, mBC!, t.c);
          } else if (mask === 4) {
            pushSub(t.a, t.b, mCA!);
            pushSub(mCA!, t.b, t.c);
          } else if (mask === 3) {
            pushSub(mAB!, t.b, mBC!);
            pushSub(t.a, mAB!, mBC!);
            pushSub(t.a, mBC!, t.c);
          } else if (mask === 5) {
            pushSub(t.a, mAB!, mCA!);
            pushSub(mAB!, t.b, mCA!);
            pushSub(mCA!, t.b, t.c);
          } else if (mask === 6) {
            pushSub(mCA!, mBC!, t.c);
            pushSub(t.a, t.b, mBC!);
            pushSub(t.a, mBC!, mCA!);
          }
        }
      }
    }

    // PASSO B: Edge Flip por qualidade equilátera
    {
      const { edgeTris, seamEdges } = computeTopologyAndNormals();
      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        if (t0.dead || t1.dead || t0.hex !== t1.hex) return;

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const opp0 = t0.a !== u && t0.a !== v ? t0.a : t0.b !== u && t0.b !== v ? t0.b : t0.c;
        const opp1 = t1.a !== u && t1.a !== v ? t1.a : t1.b !== u && t1.b !== v ? t1.b : t1.c;
        if (opp0 === opp1 || edgeTris.has(edgeKey(opp0, opp1))) return;

        const pu = verts[u].p;
        const pv = verts[v].p;
        const p0 = verts[opp0].p;
        const p1 = verts[opp1].p;

        const qBefore = Math.min(
          triEquilateralQuality(pu, pv, p0),
          triEquilateralQuality(pv, pu, p1),
        );
        const qAfter = Math.min(
          triEquilateralQuality(p0, p1, pu),
          triEquilateralQuality(p1, p0, pv),
        );
        if (qAfter <= qBefore + 0.08) return;

        const nBefore = triUnitNormal(
          verts[t0.a].p,
          verts[t0.b].p,
          verts[t0.c].p,
        );
        const nAfter0 = triUnitNormal(p0, p1, pu);
        const nAfter1 = triUnitNormal(p1, p0, pv);
        if (
          nBefore[0] * nAfter0[0] +
            nBefore[1] * nAfter0[1] +
            nBefore[2] * nAfter0[2] <
            0.75 ||
          nBefore[0] * nAfter1[0] +
            nBefore[1] * nAfter1[1] +
            nBefore[2] * nAfter1[2] <
            0.75
        ) {
          return;
        }

        t0.a = opp0;
        t0.b = opp1;
        t0.c = u;
        t1.a = opp1;
        t1.b = opp0;
        t1.c = v;
      });
    }

    // PASSO C: Relaxamento Tangencial Suave
    {
      const { vNorms, seamEdges } = computeTopologyAndNormals();
      const nbrSumX = new Float64Array(verts.length);
      const nbrSumY = new Float64Array(verts.length);
      const nbrSumZ = new Float64Array(verts.length);
      const nbrCnt = new Int32Array(verts.length);

      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        const pairs: [number, number][] = [
          [t.a, t.b],
          [t.b, t.c],
          [t.c, t.a],
        ];
        for (let k = 0; k < 3; k++) {
          const u = pairs[k][0];
          const v = pairs[k][1];
          if (seamEdges.has(edgeKey(u, v))) continue;
          nbrSumX[u] += verts[v].p[0];
          nbrSumY[u] += verts[v].p[1];
          nbrSumZ[u] += verts[v].p[2];
          nbrCnt[u]++;
          nbrSumX[v] += verts[u].p[0];
          nbrSumY[v] += verts[u].p[1];
          nbrSumZ[v] += verts[u].p[2];
          nbrCnt[v]++;
        }
      }

      for (let vi = 0; vi < verts.length; vi++) {
        const v = verts[vi];
        if (v.isBoundary || v.isCorner || v.isSocket || nbrCnt[vi] < 3) continue;
        const isMidline = Math.abs(v.p[0]) < 0.15;
        const cx = nbrSumX[vi] / nbrCnt[vi];
        const cy = nbrSumY[vi] / nbrCnt[vi];
        const cz = nbrSumZ[vi] / nbrCnt[vi];
        const dx = cx - v.p[0];
        const dy = cy - v.p[1];
        const dz = cz - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];

        const tangWeight = 0.38;
        const fairWeight = v.noFairing ? 0.0 : 0.1;
        if (!isMidline) v.p[0] += tx * tangWeight + n[0] * dotN * fairWeight;
        v.p[1] += ty * tangWeight + n[1] * dotN * fairWeight;
        v.p[2] += tz * tangWeight + n[2] * dotN * fairWeight;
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
      wa: { ...va.w },
      wb: { ...vb.w },
      wc: { ...vc.w },
      hex: t.hex,
      zone: t.zone,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }
  return out;
}

/**
 * Constrói a CABEÇA ANATÔMICA 3D COMPLETA (Rosto + Crânio Oval 360° + Olhos Côncavos Âmbar +
 * Sardas + Boca Sorridente 3D + Orelhas 3D Esculpidas + Pescoço Esbelto em Curva C)
 * SEM o cabelo e SEM a coroa colados na cabeça (o cabelo e a coroa ficam separados para
 * poderem ser recortados e guardados ao lado, exatamente como na Índigo!).
 *
 * Sistema de coordenadas 1:1 com os 150 landmarks faciais de `princela_eliana_3d_teste_a7744d0b.webp`:
 * - Mapeamento local -> mundo:
 *   • Local Y = 0 corresponde a Y_world = 1396.5 (ponta do nariz = pxY 350.5)
 *   • Escala X = 1.15 (olhos em X = ±39.1 * 1.15 = ±45.0 -> pxX 650 / 740!)
 *   • Escala Y = 1.14 (queixo Y=-40 -> 1334.4, boca Y=-19 -> 1373, olhos Y=+33 -> 1434.5, coroa craniana Y=+138 -> 1554!)
 */
export function buildEliana3DTesteTrue3DHeadAndFace(
  pushTri: (
    a: Eliana3DTestePt3,
    b: Eliana3DTestePt3,
    c: Eliana3DTestePt3,
  ) => void,
  _pushQuad?: (
    a: Eliana3DTestePt3,
    b: Eliana3DTestePt3,
    c: Eliana3DTestePt3,
    d: Eliana3DTestePt3,
  ) => void,
): void {
  const b = createHeadFacetBuilder();
  const P = ELIANA_3D_TESTE_PALETTE;

  // Âncoras sagitais 3D do crânio oval e planos faciais
  const zHairline = 53.0;
  const zForehead = 59.5;
  const zGlabella = 58.0;
  const zNoseTip = 74.5;
  const zLips = 60.5;
  const zChin = 54.0;
  const zThroat = 16.0;
  const zCrownTop = -4.0;
  const zParietal = -43.0;
  const zOcciputHi = -68.5;
  const zOcciput = -76.5;
  const zOcciputLo = -65.5;
  const zSubOcciput = -42.5;
  const zNape = -24.5;
  const zNeckBack = -24.5;
  const zEarBase = -8.5;

  // Espinha facial central (X = 0)
  const pHairlineMid = pt(0, 108, zHairline);
  const pForeheadMid = pt(0, 79, zForehead);
  const pBrowCenter = pt(0, 54, zGlabella + 1.2);
  const pNoseRadix = pt(0, 38, zGlabella - 1.5);
  const pNoseBridge = pt(0, 21, lerp(zGlabella, zNoseTip, 0.48));
  const pNoseTip = pt(0, 6.5, zNoseTip);
  const pNoseUnderTip = pt(0, 2.5, zNoseTip - 5.2);
  const pNoseBase = pt(0, -2.0, zLips + 2.5);
  const pPhiltrum = pt(0, -10.5, zLips + 1.0, { upperLipWeight: 0.25 });

  // Boca central sorridente articulada em 3D
  const pCupidMid = pt(0, -14.8, zLips + 2.5, { upperLipWeight: 0.85 });
  const pMouthSeamUp = pt(0, -17.5, zLips + 1.9, { upperLipWeight: 1.0 });
  const pMouthSeamLo = pt(0, -21.2, zLips + 1.4, {
    lowerLipWeight: 1.0,
    jawWeight: 0.72,
  });
  const pLipLoMid = pt(0, -24.8, zLips + 1.2, {
    lowerLipWeight: 0.85,
    jawWeight: 0.85,
  });
  const pSubLabial = pt(0, -29.0, zChin - 1.8, { jawWeight: 0.92 });
  const pChinFront = pt(0, -34.5, zChin + 1.4, { jawWeight: 0.98 });
  const pChinTip = pt(0, -40.5, zChin - 4.2, { jawWeight: 1.0 });
  const pUnderChin = pt(0, -37.5, zChin - 21.5, { jawWeight: 0.55 });

  // Espinha craniana anatômica oval completa (coroa -> parietal -> occipital -> suboccipital -> nuca)
  const crownY = 146;
  const parietalY = 132;
  const occiputHiY = 95;
  const occiputY = 48;
  const occiputLoY = 8;
  const subOcciputY = -17.5;
  const napeY = -30;

  const pCrownFront = pt(0, 132.5, 30.5);
  const pCrownTop = pt(0, crownY, zCrownTop);
  const pParietalMid = pt(0, parietalY, zParietal);
  const pOcciputHiMid = pt(0, occiputHiY, zOcciputHi);
  const pOcciputMid = pt(0, occiputY, zOcciput);
  const pOcciputLoMid = pt(0, occiputLoY, zOcciputLo);
  const pSubOcciputMid = pt(0, subOcciputY, zSubOcciput);
  const pNapeMid = pt(0, napeY, zNape);

  // Centros ópticos dos olhos anime côncavos ("Follow-Me")
  const eyeCenterZ = zGlabella - 19.2;
  const eyeCenterY = 31.0;
  const eyeCenterXAbs = 37.8;

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
    const backHint: Vec3 = [sgn * 0.32, 0.1, -0.92];
    const ec: Vec3 = [sgn * eyeCenterXAbs, eyeCenterY, eyeCenterZ];

    // Perímetro facial (mandíbula oval suave -> zigomático -> têmpora -> testa)
    const chinSide = pt(sgn * 18.0, -36.5, zChin - 9.5, {
      jawWeight: 0.96,
      sideSign: sgn,
    });
    const jawLow = pt(sgn * 39.5, -24.5, zChin - 22.0, {
      jawWeight: 0.82,
      sideSign: sgn,
    });
    const jawAngle = pt(sgn * 57.5, -9.5, zEarBase + 13.5, {
      jawWeight: 0.52,
      sideSign: sgn,
    });
    const cheekLow = pt(sgn * 66.5, 11.0, zEarBase + 27.5, {
      jawWeight: 0.22,
      sideSign: sgn,
    });
    const cheekZygo = pt(sgn * 70.0, 29.0, zEarBase + 38.0, { sideSign: sgn });
    const templeLow = pt(sgn * 70.0, 49.0, zEarBase + 39.5, { sideSign: sgn });
    const templeHigh = pt(sgn * 67.0, 76.0, zEarBase + 41.5, { sideSign: sgn });
    const foreheadCorner = pt(sgn * 53.5, 102.0, zHairline - 7.5, {
      sideSign: sgn,
    });

    const foreheadMidSide = pt(
      lerp(0, templeHigh.p[0], 0.54),
      lerp(pForeheadMid.p[1], templeHigh.p[1], 0.35),
      zForehead - 4.5,
      { sideSign: sgn },
    );

    // Sobrancelhas ruivo-acobreadas arqueadas
    const browInBot = pt(sgn * 18.5, 51.0, zGlabella + 1.1, { sideSign: sgn });
    const browInTop = pt(sgn * 19.0, 54.2, zGlabella + 1.0, { sideSign: sgn });
    const browMidBot = pt(sgn * 37.0, 54.8, zGlabella - 1.8, { sideSign: sgn });
    const browMidTop = pt(sgn * 37.5, 58.2, zGlabella - 2.0, { sideSign: sgn });
    const browArchTop = pt(sgn * 52.0, 55.6, zGlabella - 7.2, {
      sideSign: sgn,
    });
    const browArchBot = pt(sgn * 51.0, 52.8, zGlabella - 7.4, {
      sideSign: sgn,
    });
    const browTail = pt(sgn * 60.5, 49.5, zEarBase + 46.5, { sideSign: sgn });

    // Anel palpebral 3D amendoado amplo (estilo Pixar/Anime da Princesa Eliana)
    const eyeIn = pt(sgn * 19.5, 29.2, eyeCenterZ + 7.8, {
      eyelidWeight: 0.12,
      sideSign: sgn,
    });
    const eyeUpIn = pt(sgn * 28.0, 39.2, eyeCenterZ + 12.2, {
      eyelidWeight: 0.85,
      sideSign: sgn,
    });
    const eyeUpMid = pt(sgn * 39.2, 40.8, eyeCenterZ + 14.0, {
      eyelidWeight: 1.0,
      sideSign: sgn,
    });
    const eyeUpOut = pt(sgn * 50.2, 38.2, eyeCenterZ + 9.2, {
      eyelidWeight: 0.85,
      sideSign: sgn,
    });
    const eyeOut = pt(sgn * 56.0, 29.5, eyeCenterZ + 0.5, {
      eyelidWeight: 0.2,
      sideSign: sgn,
    });
    const eyeWing = pt(sgn * 60.8, 33.2, eyeCenterZ - 1.5, {
      eyelidWeight: 0.3,
      sideSign: sgn,
    });
    const eyeLoOut = pt(sgn * 49.0, 22.0, eyeCenterZ + 7.8, { sideSign: sgn });
    const eyeLoMid = pt(sgn * 38.5, 20.6, eyeCenterZ + 12.4, { sideSign: sgn });
    const eyeLoIn = pt(sgn * 27.8, 22.2, eyeCenterZ + 10.6, { sideSign: sgn });

    // Prega palpebral superior em 2 níveis
    const creaseIn = pt(
      lerp(eyeIn.p[0], browInBot.p[0], 0.46),
      lerp(eyeUpIn.p[1], browInBot.p[1], 0.45),
      eyeCenterZ + 8.8,
      { eyelidWeight: 0.36, sideSign: sgn },
    );
    const creaseMid = pt(sgn * 38.8, 47.0, eyeCenterZ + 11.2, {
      eyelidWeight: 0.42,
      sideSign: sgn,
    });
    const creaseOut = pt(
      lerp(eyeUpOut.p[0], browArchBot.p[0], 0.45),
      lerp(eyeUpOut.p[1], browArchBot.p[1], 0.45),
      eyeCenterZ + 6.4,
      { eyelidWeight: 0.32, sideSign: sgn },
    );
    const lidFoldIn = pt(
      lerp(creaseIn.p[0], eyeUpIn.p[0], 0.52),
      lerp(creaseIn.p[1], eyeUpIn.p[1], 0.52),
      eyeCenterZ + 11.4,
      { eyelidWeight: 0.72, sideSign: sgn },
    );
    const lidFoldMid = pt(
      lerp(creaseMid.p[0], eyeUpMid.p[0], 0.52),
      lerp(creaseMid.p[1], eyeUpMid.p[1], 0.52),
      eyeCenterZ + 13.0,
      { eyelidWeight: 0.8, sideSign: sgn },
    );
    const lidFoldOut = pt(
      lerp(creaseOut.p[0], eyeUpOut.p[0], 0.52),
      lerp(creaseOut.p[1], eyeUpOut.p[1], 0.52),
      eyeCenterZ + 8.6,
      { eyelidWeight: 0.7, sideSign: sgn },
    );

    // Região infraorbital
    const underEyeIn = pt(
      eyeLoIn.p[0],
      eyeLoIn.p[1] - 6.2,
      eyeCenterZ + 12.6,
      { sideSign: sgn },
    );
    const underEyeMid = pt(
      eyeLoMid.p[0],
      eyeLoMid.p[1] - 7.2,
      eyeCenterZ + 12.8,
      { sideSign: sgn },
    );
    const underEyeOut = pt(
      eyeLoOut.p[0] + sgn * 1.5,
      eyeLoOut.p[1] - 5.8,
      eyeCenterZ + 7.2,
      { sideSign: sgn },
    );

    // Nariz 3D esculpido (dorso, ponta arrebitada, asas nasais e narinas)
    const noseSideMid = pt(
      sgn * 6.8,
      22.0,
      lerp(zGlabella, zNoseTip, 0.42) - 3.0,
      { sideSign: sgn },
    );
    const noseTipSide = pt(
      sgn * 3.8,
      pNoseTip.p[1] + 0.5,
      zNoseTip - 3.0,
      { sideSign: sgn },
    );
    const noseAlarTop = pt(sgn * 7.8, 3.2, zLips + 6.8, { sideSign: sgn });
    const noseWing = pt(sgn * 9.6, 0.2, zLips + 5.2, { sideSign: sgn });
    const noseNostrilOut = pt(sgn * 6.0, -0.8, zLips + 5.2, { sideSign: sgn });
    const noseNostrilDeep = pt(sgn * 5.2, 0.2, zLips + 1.8, { sideSign: sgn });

    // Bochecha com blush quente e sulco nasolabial
    const cheekHi = pt(sgn * 42.0, 4.5, zLips - 8.5, { sideSign: sgn });
    const cheekHollow = pt(sgn * 46.0, -14.0, zLips - 15.8, {
      jawWeight: 0.38,
      sideSign: sgn,
    });
    const nasoLabial = pt(
      lerp(noseWing.p[0], cheekHi.p[0], 0.42),
      -8.0,
      zLips - 3.6,
      { sideSign: sgn },
    );

    // Lábios sorridentes 3D (com cantos erguidos em sorriso radiante)
    const cupidPeak = pt(sgn * 5.2, -14.6, zLips + 1.8, {
      upperLipWeight: 0.9,
      sideSign: sgn,
    });
    const lipUpSide = pt(sgn * 12.5, -15.4, zLips - 1.2, {
      upperLipWeight: 0.72,
      sideSign: sgn,
    });
    const mouthCorner = pt(sgn * 19.5, -14.8, zLips - 6.2, {
      mouthCornerSide: sgn,
      upperLipWeight: 0.42,
      lowerLipWeight: 0.42,
      jawWeight: 0.35,
      sideSign: sgn,
    });
    const mouthSeamSideUp = pt(sgn * 10.2, -16.8, zLips + 0.6, {
      upperLipWeight: 0.92,
      sideSign: sgn,
    });
    const mouthSeamSideLo = pt(sgn * 10.2, -20.2, zLips + 0.3, {
      lowerLipWeight: 0.92,
      jawWeight: 0.68,
      sideSign: sgn,
    });
    const lipLoSide = pt(sgn * 11.8, -23.2, zLips - 2.0, {
      lowerLipWeight: 0.76,
      jawWeight: 0.8,
      sideSign: sgn,
    });
    const chinMidSide = pt(
      lerp(0, chinSide.p[0], 0.62),
      lerp(pSubLabial.p[1], chinSide.p[1], 0.56),
      zChin - 3.5,
      { jawWeight: 0.94, sideSign: sgn },
    );

    // Pescoço feminino esbelto em curva C
    const neckTop = pt(sgn * 23.0, -37.5, zThroat - 8.5, { sideSign: sgn });
    const neckMid = pt(sgn * 24.0, -59.0, zThroat - 14.0, { sideSign: sgn });
    const neckBase = pt(sgn * 29.5, -82.0, zThroat - 14.0, { sideSign: sgn });
    const neckRootSide = pt(sgn * 31.0, -88.0, -6.0, { sideSign: sgn });

    // ==================== 1. FACETAS FRONTAIS DO ROSTO ====================
    b.paintFacet(
      pHairlineMid,
      foreheadCorner,
      foreheadMidSide,
      pForeheadMid,
      P.skinBase,
      P.skinLit,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      foreheadCorner,
      templeHigh,
      browArchTop,
      foreheadMidSide,
      P.skinBase,
      P.skinWarm,
      0,
      false,
      outHint,
    );
    b.paintFacet(
      pForeheadMid,
      foreheadMidSide,
      browMidTop,
      browInTop,
      P.skinLit,
      P.skinBase,
      0,
      true,
      outHint,
    );
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, P.skinLit, 0, outHint);
    b.paintTri(
      foreheadMidSide,
      browArchTop,
      browMidTop,
      P.skinBase,
      0,
      outHint,
    );
    b.paintFacet(
      templeHigh,
      templeLow,
      browTail,
      browArchTop,
      P.skinWarm,
      P.skinWarm,
      0,
      true,
      outHint,
    );

    // Sobrancelha ruivo-acobreada esculpida na malha
    b.paintFacet(
      browInTop,
      browMidTop,
      browMidBot,
      browInBot,
      P.hairBase,
      P.hairShade,
      0,
      true,
      outHint,
      { isBrow: true },
    );
    b.paintFacet(
      browMidTop,
      browArchTop,
      browArchBot,
      browMidBot,
      P.hairBase,
      P.hairShade,
      0,
      true,
      outHint,
      { isBrow: true },
    );
    b.paintTri(browArchTop, browTail, browArchBot, P.hairShade, 0, outHint, {
      isBrow: true,
    });

    // Glabela e zona supraorbital
    b.paintTri(pBrowCenter, browInTop, browInBot, P.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, P.skinBase, 0, outHint);
    b.paintFacet(
      browInBot,
      browMidBot,
      creaseMid,
      creaseIn,
      P.skinBase,
      P.skinBase,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      browMidBot,
      browArchBot,
      creaseOut,
      creaseMid,
      P.skinBase,
      P.skinBase,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      browArchBot,
      browTail,
      templeLow,
      creaseOut,
      P.skinWarm,
      P.skinWarm,
      0,
      true,
      outHint,
    );

    // Pálpebra superior curva em 2 níveis
    b.paintTri(pNoseRadix, browInBot, creaseIn, P.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, P.skinWarm, 0, outHint);
    b.paintFacet(
      creaseIn,
      creaseMid,
      lidFoldMid,
      lidFoldIn,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      creaseMid,
      creaseOut,
      lidFoldOut,
      lidFoldMid,
      P.skinWarm,
      P.skinBase,
      0,
      false,
      outHint,
    );
    b.paintFacet(
      lidFoldIn,
      lidFoldMid,
      eyeUpMid,
      eyeUpIn,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      lidFoldMid,
      lidFoldOut,
      eyeUpOut,
      eyeUpMid,
      P.skinWarm,
      P.skinWarm,
      0,
      false,
      outHint,
    );
    b.paintTri(creaseIn, lidFoldIn, eyeIn, P.skinWarm, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, P.skinBase, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, P.skinWarm, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, P.skinWarm, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, P.skinBase, 0, outHint);

    // Cavidade orbital côncava 3D selada
    const lidLoop = [
      eyeIn,
      eyeUpIn,
      eyeUpMid,
      eyeUpOut,
      eyeOut,
      eyeLoOut,
      eyeLoMid,
      eyeLoIn,
    ];
    const sockLoop = lidLoop.map((lp, idx) =>
      pt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.14 : 0.08),
        lerp(lp.p[1], ec[1], 0.08),
        lp.p[2] - 8.5,
        lp.w,
      ),
    );
    const sockBackApex = pt(ec[0], ec[1], ec[2] - 12.5, { sideSign: sgn });
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(
        lidLoop[i],
        lidLoop[ni],
        sockLoop[ni],
        sockLoop[i],
        P.skinShade,
        P.skinWarm,
        0,
        true,
        [0, 0, 1],
        { isSocket: true },
      );
      b.paintTri(
        sockLoop[i],
        sockLoop[ni],
        sockBackApex,
        P.skinShade,
        1,
        [0, 0, 1],
        { noRemesh: true },
      );
    }

    // Cílios superiores anime 3D espessos e contínuos
    const lashBase0 = pt(
      eyeIn.p[0] + sgn * 0.4,
      eyeIn.p[1] + 0.2,
      eyeIn.p[2] + 2.0,
      eyeIn.w,
    );
    const lashBase1 = pt(
      eyeUpIn.p[0],
      eyeUpIn.p[1] - 0.6,
      eyeUpIn.p[2] + 2.4,
      eyeUpIn.w,
    );
    const lashBase2 = pt(
      eyeUpMid.p[0],
      eyeUpMid.p[1] - 0.8,
      eyeUpMid.p[2] + 2.6,
      eyeUpMid.w,
    );
    const lashBase3 = pt(
      eyeUpOut.p[0],
      eyeUpOut.p[1] - 0.5,
      eyeUpOut.p[2] + 2.4,
      eyeUpOut.w,
    );
    const lashBase4 = pt(
      eyeOut.p[0] + sgn * 0.6,
      eyeOut.p[1] + 0.2,
      eyeOut.p[2] + 2.0,
      eyeOut.w,
    );

    const lashTop0 = pt(
      eyeIn.p[0] + sgn * 0.2,
      eyeIn.p[1] + 1.8,
      eyeIn.p[2] + 2.1,
      eyeIn.w,
    );
    const lashTop1 = pt(
      eyeUpIn.p[0] - sgn * 0.4,
      eyeUpIn.p[1] + 3.0,
      eyeUpIn.p[2] + 2.6,
      eyeUpIn.w,
    );
    const lashTop2 = pt(
      eyeUpMid.p[0],
      eyeUpMid.p[1] + 3.5,
      eyeUpMid.p[2] + 2.9,
      eyeUpMid.w,
    );
    const lashTop3 = pt(
      eyeUpOut.p[0] + sgn * 0.8,
      eyeUpOut.p[1] + 3.4,
      eyeUpOut.p[2] + 2.6,
      eyeUpOut.w,
    );
    const lashWingTip = pt(
      eyeWing.p[0] + sgn * 1.6,
      eyeWing.p[1] + 2.6,
      eyeWing.p[2] + 1.8,
      eyeWing.w,
    );
    const lashOpts = { isLash: true, noRemesh: true };

    b.paintFacet(
      lashBase0,
      lashBase1,
      lashTop1,
      lashTop0,
      P.inkDark,
      P.inkDark,
      1,
      true,
      outHint,
      lashOpts,
    );
    b.paintFacet(
      lashBase1,
      lashBase2,
      lashTop2,
      lashTop1,
      P.inkDark,
      P.inkDark,
      1,
      true,
      outHint,
      lashOpts,
    );
    b.paintFacet(
      lashBase2,
      lashBase3,
      lashTop3,
      lashTop2,
      P.inkDark,
      P.inkDark,
      1,
      true,
      outHint,
      lashOpts,
    );
    b.paintFacet(
      lashBase3,
      lashBase4,
      lashWingTip,
      lashTop3,
      P.inkDark,
      P.inkDark,
      1,
      true,
      outHint,
      lashOpts,
    );

    // Olho Estilo Anime Côncavo "Follow-Me" Castanho-Âmbar Dourado (28 setores)
    const evalAnimeEyePlaneZ = (uOff: number, vOff: number): number => {
      const uOutward = uOff * sgn;
      const lateralCurve =
        uOutward >= 0
          ? -0.025 * uOutward * uOutward - 0.13 * uOutward
          : -0.014 * uOutward * uOutward + 0.04 * uOutward;
      const vertCurve = -0.011 * vOff * vOff;
      return ec[2] + 10.6 + lateralCurve + vertCurve;
    };

    const SECS = 28;
    const irisXScale = 0.92;
    const irisYScale = 1.12;
    const irisYCenter = 0.35;
    const rPupil = 3.2;
    const rPupilRim = 4.1;
    const rIrisIn = 6.9;
    const rIrisOut = 9.3;
    const rLimbal = 10.2;
    const rSclera = 15.6;
    const rScleraWrap = 19.2;

    const animeEyePt = (
      uOff: number,
      vOff: number,
      zRecess: number,
      gazeWeight = 0,
    ): HeadPoint3D => {
      const zPlane = evalAnimeEyePlaneZ(uOff, vOff);
      return pt(ec[0] + uOff, ec[1] + vOff, zPlane + zRecess, {
        sideSign: sgn,
        eyeGazeWeight: gazeWeight > 0.001 ? gazeWeight : undefined,
      });
    };

    const makeAnimeEyeLoop = (
      rad: number,
      xStretch: number,
      yStretch: number,
      yShift: number,
      zRecess: number,
      gazeWeight: number,
    ): HeadPoint3D[] => {
      const arr: HeadPoint3D[] = [];
      for (let i = 0; i < SECS; i++) {
        const a = (i / SECS) * Math.PI * 2;
        arr.push(
          animeEyePt(
            Math.cos(a) * rad * xStretch,
            Math.sin(a) * rad * yStretch + yShift,
            zRecess,
            gazeWeight,
          ),
        );
      }
      return arr;
    };

    const pEyeCenter = animeEyePt(0, irisYCenter, -5.4, 1.0);
    const rpPupil = makeAnimeEyeLoop(
      rPupil,
      irisXScale * 0.9,
      irisYScale * 1.04,
      irisYCenter + 0.15,
      -5.0,
      1.0,
    );
    const rpPupilRim = makeAnimeEyeLoop(
      rPupilRim,
      irisXScale * 0.93,
      irisYScale * 1.03,
      irisYCenter + 0.1,
      -4.4,
      0.96,
    );
    const rpIrisIn = makeAnimeEyeLoop(
      rIrisIn,
      irisXScale,
      irisYScale,
      irisYCenter,
      -3.2,
      0.84,
    );
    const rpIrisOut = makeAnimeEyeLoop(
      rIrisOut,
      irisXScale * 1.02,
      irisYScale * 1.01,
      irisYCenter,
      -1.9,
      0.58,
    );
    const rpLimbal = makeAnimeEyeLoop(
      rLimbal,
      irisXScale * 1.03,
      irisYScale * 1.01,
      irisYCenter,
      -1.1,
      0.28,
    );
    const rpSclera = makeAnimeEyeLoop(rSclera, 1.18, 0.88, 0.0, -0.55, 0);
    const rpScleraWrap = makeAnimeEyeLoop(
      rScleraWrap,
      1.32,
      0.96,
      0.0,
      -2.6,
      0,
    );
    const eyeOpts = { noRemesh: true };

    for (let i = 0; i < SECS; i++) {
      const ni = (i + 1) % SECS;
      const aMid = ((i + 0.5) / SECS) * Math.PI * 2;
      const sinA = Math.sin(aMid);
      const isTopShadow = sinA > 0.34;
      const isUpperMid = sinA > 0.02 && sinA <= 0.34;
      const isLowerCrescent = sinA < -0.26;
      const isBottomGlow = sinA < -0.58;

      const irisInnerCol = isTopShadow
        ? P.irisTopDark
        : isUpperMid
          ? P.irisOuter
          : isBottomGlow
            ? P.irisGlow
            : isLowerCrescent
              ? P.irisBright
              : P.irisMid;
      const irisOuterCol = isTopShadow
        ? P.irisTopDark
        : isUpperMid
          ? P.irisOuter
          : isLowerCrescent
            ? P.irisBright
            : P.irisMid;

      b.paintTri(
        pEyeCenter,
        rpPupil[i],
        rpPupil[ni],
        P.pupil,
        1,
        [0, 0, 1],
        eyeOpts,
      );
      const pupilRimCol = isTopShadow ? P.pupil : P.irisTopDark;
      b.paintFacet(
        rpPupil[i],
        rpPupilRim[i],
        rpPupilRim[ni],
        rpPupil[ni],
        pupilRimCol,
        pupilRimCol,
        1,
        true,
        [0, 0, 1],
        eyeOpts,
      );
      b.paintFacet(
        rpPupilRim[i],
        rpIrisIn[i],
        rpIrisIn[ni],
        rpPupilRim[ni],
        irisInnerCol,
        irisInnerCol,
        1,
        true,
        [0, 0, 1],
        eyeOpts,
      );
      b.paintFacet(
        rpIrisIn[i],
        rpIrisOut[i],
        rpIrisOut[ni],
        rpIrisIn[ni],
        irisOuterCol,
        irisOuterCol,
        1,
        false,
        [0, 0, 1],
        eyeOpts,
      );
      b.paintFacet(
        rpIrisOut[i],
        rpLimbal[i],
        rpLimbal[ni],
        rpIrisOut[ni],
        P.irisTopDark,
        P.inkDark,
        1,
        true,
        [0, 0, 1],
        eyeOpts,
      );

      const scleraCol = sinA > 0.3 ? P.scleraShade : P.scleraLit;
      b.paintFacet(
        rpLimbal[i],
        rpSclera[i],
        rpSclera[ni],
        rpLimbal[ni],
        scleraCol,
        scleraCol,
        1,
        true,
        [0, 0, 1],
        eyeOpts,
      );
      b.paintFacet(
        rpSclera[i],
        rpScleraWrap[i],
        rpScleraWrap[ni],
        rpSclera[ni],
        P.scleraShade,
        P.scleraDeep,
        1,
        true,
        [0, 0, 1],
        eyeOpts,
      );
    }

    // Catchlights especulares vítreos
    const makeCatchOval = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      hex: string,
      zBoost: number,
      gazeW: number,
    ) => {
      const center = animeEyePt(cx, cy, zBoost, gazeW);
      const O_SECS = 8;
      const ring: HeadPoint3D[] = [];
      for (let k = 0; k < O_SECS; k++) {
        const a = (k / O_SECS) * Math.PI * 2;
        ring.push(
          animeEyePt(
            cx + Math.cos(a) * rx,
            cy + Math.sin(a) * ry,
            zBoost,
            gazeW,
          ),
        );
      }
      for (let k = 0; k < O_SECS; k++) {
        const nk = (k + 1) % O_SECS;
        b.paintTri(center, ring[k], ring[nk], hex, 1, [0, 0, 1], eyeOpts);
      }
    };
    makeCatchOval(-3.4, 3.3, 2.3, 1.9, P.catchlight, -1.25, 0.55);
    makeCatchOval(3.5, -3.2, 1.25, 1.0, P.catchlight, -1.45, 0.62);

    // Planos infraorbitais e zigomáticos
    b.paintFacet(
      eyeIn,
      eyeLoIn,
      underEyeIn,
      noseSideMid,
      P.skinBase,
      P.skinBase,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      eyeLoIn,
      eyeLoMid,
      underEyeMid,
      underEyeIn,
      P.skinBase,
      P.skinBlush,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      eyeLoMid,
      eyeLoOut,
      underEyeOut,
      underEyeMid,
      P.skinBlush,
      P.skinBlush,
      0,
      false,
      outHint,
    );
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, P.skinBase, 0, outHint);
    b.paintFacet(
      eyeOut,
      templeLow,
      cheekZygo,
      underEyeOut,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );

    // Nariz 3D Esculpido Limpo
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, P.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, P.skinLit, 0, outHint);
    b.paintFacet(
      pNoseBridge,
      noseSideMid,
      noseTipSide,
      pNoseTip,
      P.skinHighlight,
      P.skinLit,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      noseSideMid,
      underEyeIn,
      noseAlarTop,
      noseTipSide,
      P.skinBase,
      P.skinBase,
      0,
      false,
      outHint,
    );
    b.paintTri(underEyeIn, noseWing, noseAlarTop, P.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, P.skinWarm, 0, outHint);
    b.paintTri(
      noseTipSide,
      noseAlarTop,
      noseNostrilOut,
      P.skinBase,
      0,
      outHint,
    );
    b.paintTri(
      noseAlarTop,
      noseWing,
      noseNostrilOut,
      P.skinBase,
      0,
      outHint,
    );
    b.paintTri(
      noseTipSide,
      noseNostrilOut,
      pNoseUnderTip,
      P.skinShade,
      0,
      outHint,
    );
    b.paintTri(
      pNoseUnderTip,
      noseNostrilOut,
      noseNostrilDeep,
      P.skinDeepShadow,
      0,
      [0, -0.6, 0.8],
    );
    b.paintTri(
      noseNostrilOut,
      noseWing,
      noseNostrilDeep,
      P.skinWarm,
      0,
      [0, -0.6, 0.8],
    );
    b.paintTri(
      pNoseUnderTip,
      noseNostrilDeep,
      pNoseBase,
      P.skinShade,
      0,
      [0, -0.5, 0.85],
    );
    b.paintTri(
      noseNostrilDeep,
      noseWing,
      pNoseBase,
      P.skinWarm,
      0,
      [0, -0.4, 0.9],
    );

    // Bochechas com blush quente, mandíbula e queixo
    b.paintFacet(
      underEyeIn,
      underEyeMid,
      cheekHi,
      nasoLabial,
      P.skinBlush,
      P.skinBlush,
      0,
      true,
      outHint,
    );
    b.paintTri(underEyeIn, nasoLabial, noseWing, P.skinBase, 0, outHint);
    b.paintFacet(
      underEyeMid,
      underEyeOut,
      cheekZygo,
      cheekHi,
      P.skinBlush,
      P.skinBase,
      0,
      false,
      outHint,
    );
    b.paintFacet(
      cheekZygo,
      cheekLow,
      cheekHollow,
      cheekHi,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      cheekHi,
      cheekHollow,
      mouthCorner,
      nasoLabial,
      P.skinBase,
      P.skinBase,
      0,
      true,
      outHint,
    );
    b.paintFacet(
      cheekLow,
      jawAngle,
      jawLow,
      cheekHollow,
      P.skinWarm,
      P.skinBase,
      0,
      false,
      outHint,
    );
    b.paintFacet(
      cheekHollow,
      jawLow,
      chinSide,
      chinMidSide,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, P.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, P.skinBase, 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, P.skinWarm, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, P.skinBase, 0, outHint);
    b.paintFacet(
      pChinFront,
      chinMidSide,
      chinSide,
      pChinTip,
      P.skinBase,
      P.skinWarm,
      0,
      true,
      outHint,
    );

    // Filtro nasal e pele ao redor dos lábios
    b.paintTri(pNoseBase, noseWing, nasoLabial, P.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, P.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, P.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, P.skinBase, 0, outHint);
    b.paintFacet(
      cupidPeak,
      nasoLabial,
      mouthCorner,
      lipUpSide,
      P.skinBase,
      P.skinBase,
      0,
      true,
      outHint,
    );

    // Boca Sorridente Aberta 3D + Arcada Dentária Superior + Cavidade Oral Interna
    b.paintFacet(
      pCupidMid,
      cupidPeak,
      mouthSeamSideUp,
      pMouthSeamUp,
      P.lipUpper,
      P.lipUpper,
      0,
      true,
      outHint,
      { isLip: true },
    );
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, P.lipUpper, 0, outHint, {
      isLip: true,
    });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, P.lipUpper, 0, outHint, {
      isLip: true,
    });
    b.paintFacet(
      pMouthSeamLo,
      mouthSeamSideLo,
      lipLoSide,
      pLipLoMid,
      P.lipLower,
      P.lipLower,
      0,
      false,
      outHint,
      { isLip: true },
    );
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, P.lipLower, 0, outHint, {
      isLip: true,
    });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, P.skinWarm, 0, outHint);

    // Cavidade oral interna e dentes brancos do sorriso aberto da Princesa Eliana
    const innerMouthZ = zLips - 9.5;
    const innerUpMid = pt(0, pMouthSeamUp.p[1] + 1.2, innerMouthZ, {
      upperLipWeight: 0.2,
      mouthCavityDepth: 1,
    });
    const innerUpSide = pt(
      mouthCorner.p[0] * 0.85,
      pMouthSeamUp.p[1] + 0.8,
      innerMouthZ - 1.5,
      { sideSign: sgn, mouthCavityDepth: 1 },
    );
    const innerLoMid = pt(0, pMouthSeamLo.p[1] - 2.2, innerMouthZ, {
      jawWeight: 0.75,
      mouthCavityDepth: 1,
    });
    const innerLoSide = pt(
      mouthCorner.p[0] * 0.85,
      pMouthSeamLo.p[1] - 1.5,
      innerMouthZ - 1.5,
      { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 },
    );
    const oralOpts = { noRemesh: true };
    b.paintFacet(
      innerUpMid,
      innerUpSide,
      innerLoSide,
      innerLoMid,
      P.oralDark,
      P.tongue,
      5,
      true,
      [0, 0, 1],
      oralOpts,
    );
    b.paintFacet(
      pMouthSeamUp,
      mouthSeamSideUp,
      innerUpSide,
      innerUpMid,
      P.oralMid,
      P.oralDark,
      5,
      true,
      [0, -0.8, 0.6],
      oralOpts,
    );
    b.paintTri(
      mouthSeamSideUp,
      mouthCorner,
      innerUpSide,
      P.oralDark,
      5,
      [0, -0.6, 0.8],
      oralOpts,
    );
    b.paintFacet(
      pMouthSeamLo,
      innerLoMid,
      innerLoSide,
      mouthSeamSideLo,
      P.tongue,
      P.oralMid,
      5,
      true,
      [0, 0.8, 0.6],
      oralOpts,
    );
    b.paintTri(
      mouthSeamSideLo,
      innerLoSide,
      mouthCorner,
      P.oralDark,
      5,
      [0, 0.6, 0.8],
      oralOpts,
    );

    // Fileira de dentes superiores brancos visível no sorriso aberto
    const teethZ = zLips - 2.2;
    const tUp0 = pt(0, pMouthSeamUp.p[1] + 0.2, teethZ, {
      upperLipWeight: 0.6,
    });
    const tUp1 = pt(sgn * 11.2, mouthSeamSideUp.p[1] + 0.3, teethZ - 1.4, {
      upperLipWeight: 0.5,
    });
    const tLo0 = pt(0, pMouthSeamUp.p[1] - 2.3, teethZ - 0.1, {
      upperLipWeight: 0.4,
    });
    const tLo1 = pt(sgn * 10.6, mouthSeamSideUp.p[1] - 1.7, teethZ - 1.5, {
      upperLipWeight: 0.35,
    });
    b.paintFacet(
      tUp0,
      tUp1,
      tLo1,
      tLo0,
      P.teethLit,
      P.teethLit,
      5,
      true,
      [0, 0, 1],
      oralOpts,
    );

    // ==================== 2. CALOTA CRANIANA OVAL ANATÔMICA 360° COMPLETA ====================
    const pFrontDome = pt(sgn * 38.0, 127.0, 25.5, { sideSign: sgn });
    const pTopLateral = pt(sgn * 42.0, 136.0, -6.0, { sideSign: sgn });
    const pParietalUpSide = pt(sgn * 36.5, 125.0, -37.5, { sideSign: sgn });

    const pTempleUpper = pt(sgn * 65.5, 96.0, 12.0, { sideSign: sgn });
    const pParietalBoss = pt(sgn * 64.5, 94.0, -24.0, { sideSign: sgn });
    const pOcciputHiSide = pt(sgn * 44.0, 95.0, -54.0, { sideSign: sgn });

    const pTemporalMid = pt(sgn * 69.0, 56.0, 0.0, { sideSign: sgn });
    const pTemporalBack = pt(sgn * 64.0, 52.0, -35.5, { sideSign: sgn });
    const pOcciputSide = pt(sgn * 42.0, 49.0, -63.5, { sideSign: sgn });

    const pMastoidMid = pt(sgn * 55.5, 11.0, -31.5, { sideSign: sgn });
    const pOcciputLoSide = pt(sgn * 36.0, 9.0, -56.0, { sideSign: sgn });

    const pMastoid = pt(sgn * 45.0, -13.5, -18.5, { sideSign: sgn });
    const pSubOcciputSide = pt(sgn * 27.5, -17.0, -37.5, { sideSign: sgn });
    const pNapeSide = pt(sgn * 20.5, napeY, zNape + 4.0, { sideSign: sgn });

    b.paintFacet(
      pHairlineMid,
      foreheadCorner,
      pFrontDome,
      pCrownFront,
      P.skinBase,
      P.skinLit,
      2,
      true,
      [sgn * 0.3, 0.78, 0.52],
    );
    b.paintFacet(
      pCrownFront,
      pFrontDome,
      pTopLateral,
      pCrownTop,
      P.skinLit,
      P.skinBase,
      2,
      true,
      [sgn * 0.25, 0.94, 0.15],
    );
    b.paintFacet(
      pCrownTop,
      pTopLateral,
      pParietalUpSide,
      pParietalMid,
      P.skinBase,
      P.skinWarm,
      2,
      true,
      [sgn * 0.28, 0.82, -0.5],
    );

    b.paintTri(
      foreheadCorner,
      pTempleUpper,
      pFrontDome,
      P.skinBase,
      2,
      [sgn * 0.72, 0.45, 0.5],
    );
    b.paintFacet(
      pFrontDome,
      pTempleUpper,
      pParietalBoss,
      pTopLateral,
      P.skinBase,
      P.skinWarm,
      2,
      true,
      [sgn * 0.82, 0.55, 0.05],
    );
    b.paintFacet(
      pTopLateral,
      pParietalBoss,
      pOcciputHiSide,
      pParietalUpSide,
      P.skinWarm,
      P.skinWarm,
      2,
      true,
      [sgn * 0.65, 0.52, -0.55],
    );
    b.paintFacet(
      pParietalUpSide,
      pOcciputHiSide,
      pOcciputHiMid,
      pParietalMid,
      P.skinWarm,
      P.skinShade,
      2,
      false,
      [sgn * 0.3, 0.5, -0.82],
    );

    b.paintFacet(
      foreheadCorner,
      templeHigh,
      pTemporalMid,
      pTempleUpper,
      P.skinBase,
      P.skinWarm,
      2,
      false,
      [sgn * 0.9, 0.2, 0.38],
    );
    b.paintFacet(
      pTempleUpper,
      pTemporalMid,
      pTemporalBack,
      pParietalBoss,
      P.skinWarm,
      P.skinWarm,
      2,
      true,
      [sgn * 0.94, 0.18, -0.25],
    );
    b.paintFacet(
      pParietalBoss,
      pTemporalBack,
      pOcciputSide,
      pOcciputHiSide,
      P.skinWarm,
      P.skinShade,
      2,
      true,
      sideHint,
    );
    b.paintFacet(
      pOcciputHiSide,
      pOcciputSide,
      pOcciputMid,
      pOcciputHiMid,
      P.skinShade,
      P.skinShade,
      2,
      false,
      backHint,
    );

    // Raiz da orelha soldada à parede lateral cheia do crânio
    const earRootTop = pt(
      lerp(templeLow.p[0], pTemporalMid.p[0], 0.45),
      32.5,
      zEarBase + 6.5,
      { sideSign: sgn },
    );
    const earRootMid = pt(
      lerp(cheekZygo.p[0], pTemporalMid.p[0], 0.42),
      14.0,
      zEarBase + 6.0,
      { sideSign: sgn },
    );
    const earRootBot = pt(
      lerp(cheekLow.p[0], pMastoid.p[0], 0.24),
      -5.0,
      zEarBase + 3.0,
      { sideSign: sgn },
    );
    const earRootBackTop = pt(
      lerp(earRootTop.p[0], pTemporalMid.p[0], 0.45),
      30.5,
      zEarBase - 5.0,
      { sideSign: sgn },
    );
    const earRootBackBot = pt(
      lerp(earRootBot.p[0], pMastoidMid.p[0], 0.36),
      -4.5,
      zEarBase - 6.0,
      { sideSign: sgn },
    );

    b.paintTri(
      templeHigh,
      templeLow,
      pTemporalMid,
      P.skinWarm,
      2,
      [sgn * 0.92, 0.1, 0.3],
    );
    b.paintTri(
      templeLow,
      earRootTop,
      pTemporalMid,
      P.skinWarm,
      2,
      [sgn * 0.92, 0.05, 0.25],
    );
    b.paintFacet(
      templeLow,
      cheekZygo,
      earRootMid,
      earRootTop,
      P.skinWarm,
      P.skinWarm,
      2,
      true,
      [sgn * 0.92, 0, 0.3],
    );
    b.paintFacet(
      cheekZygo,
      cheekLow,
      earRootBot,
      earRootMid,
      P.skinWarm,
      P.skinShade,
      2,
      true,
      [sgn * 0.9, -0.1, 0.3],
    );
    b.paintTri(
      cheekLow,
      jawAngle,
      earRootBot,
      P.skinShade,
      2,
      [sgn * 0.85, -0.25, 0.25],
    );

    b.paintTri(
      pTemporalMid,
      earRootTop,
      earRootBackTop,
      P.skinWarm,
      2,
      [sgn * 0.92, 0.05, -0.15],
    );
    b.paintTri(
      pTemporalMid,
      earRootBackTop,
      pTemporalBack,
      P.skinWarm,
      2,
      [sgn * 0.92, 0.02, -0.35],
    );
    b.paintFacet(
      earRootBackTop,
      earRootBackBot,
      pMastoidMid,
      pTemporalBack,
      P.skinWarm,
      P.skinShade,
      2,
      true,
      [sgn * 0.88, -0.08, -0.45],
    );
    b.paintFacet(
      pTemporalBack,
      pMastoidMid,
      pOcciputLoSide,
      pOcciputSide,
      P.skinShade,
      P.skinShade,
      2,
      true,
      [sgn * 0.65, -0.15, -0.74],
    );
    b.paintFacet(
      pOcciputSide,
      pOcciputLoSide,
      pOcciputLoMid,
      pOcciputMid,
      P.skinShade,
      P.skinShade,
      2,
      true,
      [sgn * 0.25, -0.18, -0.95],
    );

    // Dobra suboccipital e plano submentoniano
    b.paintTri(
      jawAngle,
      pMastoid,
      earRootBot,
      P.skinShade,
      2,
      [sgn * 0.85, -0.28, 0.05],
    );
    b.paintTri(
      earRootBot,
      pMastoid,
      earRootBackBot,
      P.skinShade,
      2,
      [sgn * 0.88, -0.22, -0.2],
    );
    b.paintTri(
      earRootBackBot,
      pMastoid,
      pMastoidMid,
      P.skinShade,
      2,
      [sgn * 0.85, -0.25, -0.42],
    );
    b.paintFacet(
      pMastoidMid,
      pMastoid,
      pSubOcciputSide,
      pOcciputLoSide,
      P.skinShade,
      P.skinDeepShadow,
      2,
      true,
      [sgn * 0.58, -0.52, -0.62],
    );
    b.paintFacet(
      pOcciputLoSide,
      pSubOcciputSide,
      pSubOcciputMid,
      pOcciputLoMid,
      P.skinShade,
      P.skinDeepShadow,
      2,
      true,
      [sgn * 0.2, -0.58, -0.78],
    );

    b.paintTri(
      pMastoid,
      jawAngle,
      neckTop,
      P.skinDeepShadow,
      2,
      [sgn * 0.72, -0.55, 0.15],
    );
    b.paintTri(
      pMastoid,
      neckTop,
      pNapeSide,
      P.skinDeepShadow,
      2,
      [sgn * 0.65, -0.5, -0.55],
    );
    b.paintTri(
      pSubOcciputSide,
      pMastoid,
      pNapeSide,
      P.skinDeepShadow,
      2,
      [sgn * 0.48, -0.6, -0.65],
    );
    b.paintFacet(
      pSubOcciputMid,
      pSubOcciputSide,
      pNapeSide,
      pNapeMid,
      P.skinDeepShadow,
      P.skinDeepShadow,
      2,
      true,
      [sgn * 0.2, -0.65, -0.72],
    );

    b.paintTri(
      pChinTip,
      chinSide,
      pUnderChin,
      P.skinDeepShadow,
      4,
      [0, -0.95, 0.25],
    );
    b.paintFacet(
      chinSide,
      jawLow,
      neckTop,
      pUnderChin,
      P.skinShade,
      P.skinDeepShadow,
      4,
      true,
      [sgn * 0.35, -0.88, 0.25],
    );
    b.paintTri(
      jawLow,
      jawAngle,
      neckTop,
      P.skinDeepShadow,
      4,
      [sgn * 0.6, -0.75, 0.1],
    );

    // ==================== 3. ORELHAS 3D ESCULPIDAS SOLDADAS ====================
    const earTop = pt(sgn * 74.5, 38.0, zEarBase - 5.5, { sideSign: sgn });
    const earOuterHi = pt(sgn * 79.0, 29.0, zEarBase - 9.8, { sideSign: sgn });
    const earOuterMid = pt(sgn * 78.0, 14.5, zEarBase - 10.5, {
      sideSign: sgn,
    });
    const earOuterLo = pt(sgn * 74.0, 1.5, zEarBase - 7.0, { sideSign: sgn });
    const earLobe = pt(sgn * 67.0, -9.5, zEarBase - 1.5, { sideSign: sgn });

    const earAntiHi = pt(
      lerp(earRootTop.p[0], earOuterHi.p[0], 0.55),
      lerp(earTop.p[1], earOuterHi.p[1], 0.58),
      zEarBase - 3.0,
      { sideSign: sgn },
    );
    const earAntiLo = pt(
      lerp(earRootBot.p[0], earOuterLo.p[0], 0.56),
      lerp(earOuterMid.p[1], earLobe.p[1], 0.48),
      zEarBase - 2.0,
      { sideSign: sgn },
    );
    const earConcha = pt(
      lerp(earRootMid.p[0], earOuterMid.p[0], 0.34),
      earOuterMid.p[1] - 0.8,
      zEarBase - 6.5,
      { sideSign: sgn },
    );
    const earTragus = pt(
      earRootMid.p[0] + sgn * 2.2,
      earRootMid.p[1] - 1.0,
      earRootMid.p[2] - 1.2,
      { sideSign: sgn },
    );
    const earBackMid = pt(
      lerp(earRootBackTop.p[0], earOuterMid.p[0], 0.46),
      earOuterMid.p[1],
      zEarBase - 13.5,
      { sideSign: sgn },
    );

    b.paintTri(
      earRootTop,
      earTop,
      earAntiHi,
      P.skinLit,
      3,
      [sgn * 0.4, 0.25, 0.88],
    );
    b.paintTri(
      earTop,
      earOuterHi,
      earAntiHi,
      P.skinLit,
      3,
      [sgn * 0.45, 0.18, 0.88],
    );
    b.paintTri(
      earOuterHi,
      earOuterMid,
      earAntiHi,
      P.skinLit,
      3,
      [sgn * 0.48, 0.08, 0.88],
    );
    b.paintFacet(
      earOuterMid,
      earOuterLo,
      earAntiLo,
      earAntiHi,
      P.skinLit,
      P.skinWarm,
      3,
      true,
      [sgn * 0.45, 0.0, 0.88],
    );
    b.paintTri(
      earRootTop,
      earAntiHi,
      earConcha,
      P.skinShade,
      3,
      [sgn * 0.3, 0.05, 0.95],
    );
    b.paintTri(
      earRootTop,
      earConcha,
      earTragus,
      P.skinDeepShadow,
      3,
      [sgn * 0.3, 0.0, 0.95],
    );
    b.paintTri(
      earRootTop,
      earTragus,
      earRootMid,
      P.skinLit,
      3,
      [sgn * 0.4, 0.05, 0.9],
    );
    b.paintTri(
      earAntiHi,
      earAntiLo,
      earConcha,
      P.skinShade,
      3,
      [sgn * 0.35, 0.0, 0.92],
    );
    b.paintTri(
      earTragus,
      earConcha,
      earAntiLo,
      P.skinDeepShadow,
      3,
      [sgn * 0.3, -0.05, 0.95],
    );
    b.paintTri(
      earRootMid,
      earTragus,
      earRootBot,
      P.skinWarm,
      3,
      [sgn * 0.35, -0.1, 0.92],
    );
    b.paintTri(
      earTragus,
      earAntiLo,
      earRootBot,
      P.skinShade,
      3,
      [sgn * 0.35, -0.1, 0.92],
    );
    b.paintFacet(
      earOuterLo,
      earLobe,
      earRootBot,
      earAntiLo,
      P.skinLit,
      P.skinWarm,
      3,
      true,
      [sgn * 0.4, -0.2, 0.88],
    );

    b.paintTri(
      earRootTop,
      earRootBackTop,
      earTop,
      P.skinShade,
      3,
      [sgn * 0.35, 0.25, -0.88],
    );
    b.paintTri(
      earTop,
      earRootBackTop,
      earBackMid,
      P.skinShade,
      3,
      [sgn * 0.4, 0.2, -0.88],
    );
    b.paintTri(
      earTop,
      earBackMid,
      earOuterHi,
      P.skinShade,
      3,
      [sgn * 0.45, 0.15, -0.88],
    );
    b.paintTri(
      earOuterHi,
      earBackMid,
      earOuterMid,
      P.skinShade,
      3,
      [sgn * 0.46, 0.05, -0.88],
    );
    b.paintTri(
      earOuterMid,
      earBackMid,
      earOuterLo,
      P.skinDeepShadow,
      3,
      [sgn * 0.45, -0.05, -0.88],
    );
    b.paintTri(
      earOuterLo,
      earBackMid,
      earLobe,
      P.skinDeepShadow,
      3,
      [sgn * 0.4, -0.15, -0.88],
    );
    b.paintTri(
      earLobe,
      earBackMid,
      earRootBackBot,
      P.skinDeepShadow,
      3,
      [sgn * 0.35, -0.2, -0.88],
    );
    b.paintTri(
      earLobe,
      earRootBackBot,
      earRootBot,
      P.skinDeepShadow,
      3,
      [sgn * 0.3, -0.25, -0.88],
    );
    b.paintTri(
      earRootBackTop,
      earRootBackBot,
      earBackMid,
      P.skinDeepShadow,
      3,
      [sgn * 0.35, 0.0, -0.92],
    );

    // ==================== 4. PESCOÇO FEMININO ESBELTO EM CURVA C ====================
    const throatUpper = pt(0, -37.5, zThroat + 2.0);
    const throatMid = pt(0, -59.0, zThroat);
    const throatBase = pt(0, -82.0, zThroat + 7.0);
    const neckRootFront = pt(0, -90.0, 24.5);

    const scmTop = pt(neckTop.p[0] * 0.62, -41.0, zThroat - 1.5, {
      sideSign: sgn,
    });
    const scmMid = pt(neckMid.p[0] * 0.52, -59.5, zThroat - 0.5, {
      sideSign: sgn,
    });
    const scmBot = pt(neckBase.p[0] * 0.5, -82.0, zThroat + 3.0, {
      sideSign: sgn,
    });
    const neckRootFrontSide = pt(sgn * 19.0, -90.0, 15.5, { sideSign: sgn });

    const neckUpperY = lerp(pNapeMid.p[1], neckMid.p[1], 0.48);
    const neckUpperSide = pt(
      lerp(neckTop.p[0], neckMid.p[0], 0.48),
      neckUpperY,
      lerp(neckTop.p[2], neckMid.p[2], 0.48),
      { sideSign: sgn },
    );
    const neckBackUpperMid = pt(0, neckUpperY, zNape + 1.5);
    const neckBackUpperSide = pt(sgn * 18.5, neckUpperY, zNape + 4.5, {
      sideSign: sgn,
    });
    const neckBackMid = pt(0, -59.0, zNeckBack);
    const neckBackSide = pt(neckMid.p[0] * 0.86, -59.0, zNeckBack + 4.5, {
      sideSign: sgn,
    });
    const neckBackBaseMid = pt(0, -82.0, -28.0);
    const neckBackBaseSide = pt(neckBase.p[0] * 0.86, -82.0, -22.5, {
      sideSign: sgn,
    });
    const neckRootBackMid = pt(0, -90.0, -28.2);
    const neckRootBackSide = pt(sgn * 22.0, -90.0, -21.5, { sideSign: sgn });

    b.paintFacet(
      pUnderChin,
      neckTop,
      scmTop,
      throatUpper,
      P.skinDeepShadow,
      P.skinShade,
      4,
      true,
      [sgn * 0.2, -0.15, 0.95],
    );
    b.paintFacet(
      throatUpper,
      scmTop,
      scmMid,
      throatMid,
      P.skinShade,
      P.skinWarm,
      4,
      true,
      [sgn * 0.15, 0, 0.98],
    );
    b.paintFacet(
      neckTop,
      neckUpperSide,
      scmMid,
      scmTop,
      P.skinShade,
      P.skinWarm,
      4,
      false,
      [sgn * 0.7, 0, 0.7],
    );
    b.paintTri(
      neckUpperSide,
      neckMid,
      scmMid,
      P.skinWarm,
      4,
      [sgn * 0.72, 0, 0.68],
    );
    b.paintFacet(
      throatMid,
      scmMid,
      scmBot,
      throatBase,
      P.skinLit,
      P.skinBase,
      4,
      true,
      [sgn * 0.15, 0, 0.98],
    );
    b.paintFacet(
      neckMid,
      neckBase,
      scmBot,
      scmMid,
      P.skinWarm,
      P.skinBase,
      4,
      false,
      [sgn * 0.72, 0, 0.68],
    );
    b.paintFacet(
      throatBase,
      scmBot,
      neckRootFrontSide,
      neckRootFront,
      P.skinBase,
      P.skinBase,
      4,
      true,
      [sgn * 0.15, 0.1, 0.98],
    );
    b.paintFacet(
      scmBot,
      neckBase,
      neckRootSide,
      neckRootFrontSide,
      P.skinBase,
      P.skinWarm,
      4,
      false,
      [sgn * 0.65, 0.15, 0.74],
    );

    b.paintFacet(
      pNapeMid,
      pNapeSide,
      neckBackUpperSide,
      neckBackUpperMid,
      P.skinShade,
      P.skinWarm,
      4,
      true,
      [sgn * 0.2, 0, -0.96],
    );
    b.paintFacet(
      pNapeSide,
      neckTop,
      neckUpperSide,
      neckBackUpperSide,
      P.skinShade,
      P.skinWarm,
      4,
      true,
      [sgn * 0.8, 0, -0.55],
    );
    b.paintFacet(
      neckBackUpperMid,
      neckBackUpperSide,
      neckBackSide,
      neckBackMid,
      P.skinWarm,
      P.skinBase,
      4,
      true,
      [sgn * 0.2, 0, -0.96],
    );
    b.paintFacet(
      neckBackUpperSide,
      neckUpperSide,
      neckMid,
      neckBackSide,
      P.skinWarm,
      P.skinBase,
      4,
      true,
      [sgn * 0.8, 0, -0.55],
    );
    b.paintFacet(
      neckBackMid,
      neckBackSide,
      neckBackBaseSide,
      neckBackBaseMid,
      P.skinBase,
      P.skinBase,
      4,
      true,
      [sgn * 0.2, 0, -0.96],
    );
    b.paintFacet(
      neckBackSide,
      neckMid,
      neckBase,
      neckBackBaseSide,
      P.skinWarm,
      P.skinBase,
      4,
      true,
      [sgn * 0.8, 0, -0.55],
    );
    b.paintFacet(
      neckBackBaseMid,
      neckBackBaseSide,
      neckRootBackSide,
      neckRootBackMid,
      P.skinBase,
      P.skinBase,
      4,
      true,
      [sgn * 0.2, 0.1, -0.97],
    );
    b.paintFacet(
      neckBackBaseSide,
      neckBase,
      neckRootSide,
      neckRootBackSide,
      P.skinBase,
      P.skinWarm,
      4,
      false,
      [sgn * 0.7, 0.15, -0.68],
    );
  }

  // ==================== 5. REMALHAGEM ADAPTATIVA BOTSCH-KOBBELT ====================
  const remeshInput: RawHeadTri[] = [];
  const directOutput: RawHeadTri[] = [];
  for (let i = 0; i < b.tris.length; i++) {
    if (b.tris[i].noRemesh) directOutput.push(b.tris[i]);
    else remeshInput.push(b.tris[i]);
  }

  const remeshedShell = remeshHeadShellAdaptive(remeshInput, 3);
  const allHeadTris = remeshedShell.concat(directOutput);

  // Transformação de escala/posição 1:1 para as coordenadas 3D da Princesa Eliana (1376 × 1824):
  // - Local (0, 6.5) -> Ponta do Nariz (0, 1396.5)
  // - Local (±37.8, 31.0) -> Centros dos Olhos (±45.0, 1434.5)
  // - Local (0, -40.5) -> Ponta do Queixo (0, 1334.4)
  // - Local (0, 146.0) -> Topo da Calota Craniana Oval (0, 1554.0)
  const scaleX = 1.16;
  const scaleY = 1.15;
  const scaleZ = 1.12;
  const offsetY = 1388.8;

  const toElianaPt3 = (pos: Vec3, w: HeadRigMeta, hex: string): Eliana3DTestePt3 => {
    const ew = clamp(w.eyelidWeight ?? 0, 0, 1);
    return {
      x: pos[0] * scaleX,
      y: offsetY + pos[1] * scaleY,
      z: pos[2] * scaleZ,
      c: hex,
      jaw: w.jawWeight ?? 0,
      uLip: w.upperLipWeight ?? 0,
      lLip: w.lowerLipWeight ?? 0,
      corner: w.mouthCornerSide ?? 0,
      cavity: w.mouthCavityDepth ?? 0,
      uLid: ew,
      lLid: ew * 0.25,
      iris: w.eyeGazeWeight ?? 0,
    };
  };

  for (let i = 0; i < allHeadTris.length; i++) {
    const tr = allHeadTris[i];
    pushTri(
      toElianaPt3(tr.a, tr.wa, tr.hex),
      toElianaPt3(tr.b, tr.wb, tr.hex),
      toElianaPt3(tr.c, tr.wc, tr.hex),
    );
  }

  // Sardas Delicadas 3D sobre as Maçãs do Rosto e Ponte Nasal (Y = 1398..1416)
  const freckleCoords: ReadonlyArray<readonly [number, number, number, number]> = [
    [-51, 1406, 51.5, 1.25],
    [-44, 1409, 55.2, 1.35],
    [-37, 1405, 58.0, 1.2],
    [-30, 1411, 59.8, 1.1],
    [-47, 1401, 53.0, 1.2],
    [-39, 1399, 56.8, 1.25],
    [-10, 1413, 66.2, 1.05],
    [0, 1415, 67.5, 1.05],
    [10, 1413, 66.2, 1.05],
    [30, 1411, 59.8, 1.1],
    [37, 1405, 58.0, 1.2],
    [44, 1409, 55.2, 1.35],
    [51, 1406, 51.5, 1.25],
    [39, 1399, 56.8, 1.25],
    [47, 1401, 53.0, 1.2],
  ];
  for (const [fx, fy, fz, fr] of freckleCoords) {
    const fc: Eliana3DTestePt3 = {
      x: fx,
      y: fy,
      z: fz,
      c: P.skinFreckle,
    };
    for (let i = 0; i < 5; i++) {
      const a0 = (i / 5) * Math.PI * 2;
      const a1 = ((i + 1) / 5) * Math.PI * 2;
      pushTri(
        fc,
        {
          x: fx + Math.cos(a0) * fr,
          y: fy + Math.sin(a0) * fr,
          z: fz,
          c: P.skinFreckle,
        },
        {
          x: fx + Math.cos(a1) * fr,
          y: fy + Math.sin(a1) * fr,
          z: fz,
          c: P.skinFreckle,
        },
      );
    }
  }
}

/**
 * Constrói a COROA REAL DOURADA 3D + JOIA RUBI CENTRAL FACETADA (Y = 1533..1625)
 * separada da cabeça (dentro do conjunto `hair` / peruca) para que ao clicar em
 * "Guardar Cabelo/Coroa do Lado", a coroa e o cabelo saiam juntos e deixem a
 * cabeça anatômica oval 100% limpa!
 */
export function buildEliana3DTesteRoyalCrown(
  pushTri: (
    a: Eliana3DTestePt3,
    b: Eliana3DTestePt3,
    c: Eliana3DTestePt3,
  ) => void,
  pushQuad: (
    a: Eliana3DTestePt3,
    b: Eliana3DTestePt3,
    c: Eliana3DTestePt3,
    d: Eliana3DTestePt3,
  ) => void,
): void {
  const crownNodes: ReadonlyArray<{
    x: number;
    yBot: number;
    yTop: number;
    z: number;
  }> = [
    { x: -73.0, yBot: 1546.0, yTop: 1581.0, z: 26.0 },
    { x: -62.0, yBot: 1541.0, yTop: 1564.0, z: 39.0 },
    { x: -50.0, yBot: 1537.5, yTop: 1597.0, z: 51.0 },
    { x: -35.0, yBot: 1535.0, yTop: 1568.0, z: 60.0 },
    { x: -21.0, yBot: 1534.0, yTop: 1595.0, z: 66.0 },
    { x: -10.5, yBot: 1533.5, yTop: 1583.0, z: 69.5 },
    { x: 0.0, yBot: 1532.0, yTop: 1625.0, z: 72.0 },
    { x: 10.5, yBot: 1533.5, yTop: 1583.0, z: 69.5 },
    { x: 21.0, yBot: 1534.0, yTop: 1595.0, z: 66.0 },
    { x: 35.0, yBot: 1535.0, yTop: 1568.0, z: 60.0 },
    { x: 50.0, yBot: 1537.5, yTop: 1597.0, z: 51.0 },
    { x: 62.0, yBot: 1541.0, yTop: 1564.0, z: 39.0 },
    { x: 73.0, yBot: 1546.0, yTop: 1581.0, z: 26.0 },
  ];

  const cFrontBot: Eliana3DTestePt3[] = [];
  const cFrontMid: Eliana3DTestePt3[] = [];
  const cFrontTop: Eliana3DTestePt3[] = [];
  const cBackBot: Eliana3DTestePt3[] = [];
  const cBackTop: Eliana3DTestePt3[] = [];

  for (let i = 0; i < crownNodes.length; i++) {
    const n = crownNodes[i];
    const isPeak = i % 2 === 0;
    const yMid = n.yBot + (n.yTop - n.yBot) * 0.42;

    cFrontBot.push({
      x: n.x,
      y: n.yBot,
      z: n.z + 1.5,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldShade,
    });
    cFrontMid.push({
      x: n.x,
      y: yMid,
      z: n.z + 4.2,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldLit,
    });
    cFrontTop.push({
      x: n.x,
      y: n.yTop,
      z: n.z + (isPeak ? 3.2 : 1.8),
      c: isPeak
        ? ELIANA_3D_TESTE_PALETTE.crownGoldHighlight
        : ELIANA_3D_TESTE_PALETTE.crownGoldBase,
    });
    cBackBot.push({
      x: n.x * 0.94,
      y: n.yBot,
      z: n.z - 8.5,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldShade,
    });
    cBackTop.push({
      x: n.x * 0.95,
      y: n.yTop - 1.5,
      z: n.z - 6.5,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldBase,
    });
  }

  for (let i = 0; i < crownNodes.length - 1; i++) {
    pushQuad(cFrontBot[i], cFrontBot[i + 1], cFrontMid[i + 1], cFrontMid[i]);
    pushQuad(cFrontMid[i], cFrontMid[i + 1], cFrontTop[i + 1], cFrontTop[i]);
    pushQuad(cBackBot[i + 1], cBackBot[i], cBackTop[i], cBackTop[i + 1]);
    pushQuad(cFrontTop[i], cFrontTop[i + 1], cBackTop[i + 1], cBackTop[i]);
  }

  // Aro Traseiro Fechado 360° da Coroa Real Dourada
  const backCrownSegs = 8;
  const backArcBot: Eliana3DTestePt3[] = [];
  const backArcTop: Eliana3DTestePt3[] = [];
  for (let i = 0; i <= backCrownSegs; i++) {
    const t = i / backCrownSegs;
    const ang = t * Math.PI;
    const cx = Math.cos(ang) * 71.0;
    const cz = 22.0 - Math.sin(ang) * 74.0;
    const cy = 1546.0 - Math.sin(ang) * 6.0;
    backArcBot.push({
      x: cx,
      y: cy,
      z: cz,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldShade,
    });
    backArcTop.push({
      x: cx,
      y: cy + 16.0,
      z: cz,
      c: ELIANA_3D_TESTE_PALETTE.crownGoldBase,
    });
  }
  for (let i = 0; i < backCrownSegs; i++) {
    pushQuad(backArcBot[i], backArcBot[i + 1], backArcTop[i + 1], backArcTop[i]);
    pushQuad(backArcTop[i + 1], backArcTop[i], backArcBot[i], backArcBot[i + 1]);
  }

  // Joia Rubi Central Facetada 3D (X = 0, Y = 1569, Z = +77.5)
  const rubyCx = 0.0;
  const rubyCy = 1569.0;
  const rubyRx = 11.2;
  const rubyRy = 14.8;
  const rubyBaseZ = 75.8;
  const rubySectors = 12;

  const bezelRing: Eliana3DTestePt3[] = [];
  const rubyOuterRing: Eliana3DTestePt3[] = [];
  const rubyInnerRing: Eliana3DTestePt3[] = [];
  const rubyCenter: Eliana3DTestePt3 = {
    x: rubyCx,
    y: rubyCy + 1.0,
    z: rubyBaseZ + 5.2,
    c: ELIANA_3D_TESTE_PALETTE.rubyLit,
  };

  for (let i = 0; i < rubySectors; i++) {
    const a = (i / rubySectors) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    bezelRing.push({
      x: rubyCx + ca * (rubyRx + 2.8),
      y: rubyCy + sa * (rubyRy + 2.8),
      z: rubyBaseZ + 0.6,
      c:
        sa > 0
          ? ELIANA_3D_TESTE_PALETTE.crownGoldHighlight
          : ELIANA_3D_TESTE_PALETTE.crownGoldBase,
    });

    rubyOuterRing.push({
      x: rubyCx + ca * rubyRx,
      y: rubyCy + sa * rubyRy,
      z: rubyBaseZ + 2.0,
      c:
        sa < -0.2
          ? ELIANA_3D_TESTE_PALETTE.rubyDeep
          : ELIANA_3D_TESTE_PALETTE.rubyBase,
    });

    rubyInnerRing.push({
      x: rubyCx + ca * (rubyRx * 0.56),
      y: rubyCy + sa * (rubyRy * 0.56),
      z: rubyBaseZ + 4.4,
      c:
        ca < 0.2 && sa > 0.1
          ? ELIANA_3D_TESTE_PALETTE.rubyHighlight
          : ELIANA_3D_TESTE_PALETTE.rubyLit,
    });
  }

  for (let i = 0; i < rubySectors; i++) {
    const ni = (i + 1) % rubySectors;
    pushQuad(bezelRing[i], bezelRing[ni], rubyOuterRing[ni], rubyOuterRing[i]);
    pushQuad(
      rubyOuterRing[i],
      rubyOuterRing[ni],
      rubyInnerRing[ni],
      rubyInnerRing[i],
    );
    pushTri(rubyCenter, rubyInnerRing[i], rubyInnerRing[ni]);
  }
}

export function createEliana3DTesteHeadStandalone(): {
  geometry: THREE.BufferGeometry;
  faceRig: Eliana3DTesteHeadFaceRigOutputs;
} {
  const positions: number[] = [];
  const colors: number[] = [];
  const jawWeight: number[] = [];
  const upperLipWeight: number[] = [];
  const lowerLipWeight: number[] = [];
  const mouthCornerSide: number[] = [];
  const mouthCavityDepth: number[] = [];
  const upperEyelidWeight: number[] = [];
  const lowerEyelidWeight: number[] = [];
  const irisTrackWeight: number[] = [];

  const pushVert = (p: Eliana3DTestePt3) => {
    positions.push(p.x, p.y, p.z);
    const [r, g, b] = hexToRgb01(p.c);
    colors.push(r, g, b);
    jawWeight.push(p.jaw ?? 0);
    upperLipWeight.push(p.uLip ?? 0);
    lowerLipWeight.push(p.lLip ?? 0);
    mouthCornerSide.push(p.corner ?? 0);
    mouthCavityDepth.push(p.cavity ?? 0);
    upperEyelidWeight.push(p.uLid ?? 0);
    lowerEyelidWeight.push(p.lLid ?? 0);
    irisTrackWeight.push(p.iris ?? 0);
  };

  const pushTri = (
    a: Eliana3DTestePt3,
    b: Eliana3DTestePt3,
    c: Eliana3DTestePt3,
  ) => {
    pushVert(a);
    pushVert(b);
    pushVert(c);
  };

  buildEliana3DTesteTrue3DHeadAndFace(pushTri);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  return {
    geometry,
    faceRig: {
      jawWeight,
      upperLipWeight,
      lowerLipWeight,
      mouthCornerSide,
      mouthCavityDepth,
      upperEyelidWeight,
      lowerEyelidWeight,
      irisTrackWeight,
    },
  };
}
