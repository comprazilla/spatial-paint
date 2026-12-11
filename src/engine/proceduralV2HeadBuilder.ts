import * as THREE from 'three';

export interface ProceduralV2HeadMetrics {
  headCenterXMm: number;
  eyeOffXMm: number;
  eyeYMm: number;
  noseYMm: number;
  mouthYMm: number;
  chinYMm: number;
  crownYMm: number;
  neckYMm: number;
  headRxMm: number;
  eyeRadXMm: number;
  eyeRadYMm: number;
  mouthHalfWMm: number;
  headCenterZMm: number;
  headHalfFrontZMm: number;
  headHalfBackZMm: number;
  neckZCenterMm: number;
}

export interface ProceduralV2HeadPalette {
  skin: string;
  blush: string;
  lip: string;
  iris: string;
  hair: string;
}

export interface ProceduralV2HeadResult {
  geometry: THREE.BufferGeometry;
  openEdges: number;
  evalSkullFrontZ: (xMm: number, yMm: number) => number;
  evalSkullBackZ: (xMm: number, yMm: number) => number;
}

type Vec3 = [number, number, number];
type RgbLin = [number, number, number];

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

type HeadColorTag =
  | 'skinHighlight'
  | 'skinLit'
  | 'skinBase'
  | 'skinWarm'
  | 'skinBlush'
  | 'skinShade'
  | 'skinDeepShadow'
  | 'brow'
  | 'inkDark'
  | 'scleraLit'
  | 'scleraShade'
  | 'scleraDeep'
  | 'pupil'
  | 'irisTopDark'
  | 'irisOuter'
  | 'irisMid'
  | 'irisBright'
  | 'irisGlow'
  | 'catchlight'
  | 'lipUpper'
  | 'lipLower'
  | 'oralDark'
  | 'oralMid'
  | 'tongue'
  | 'teethLit';

interface RawHeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: HeadRigMeta;
  wb: HeadRigMeta;
  wc: HeadRigMeta;
  tag: HeadColorTag;
  /** 0 = face, 1 = eye/socket, 2 = cranium, 3 = ear, 4 = neck/collar, 5 = oral interior */
  zone: number;
  isBrow?: boolean;
  isSocket?: boolean;
  isLash?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

const _tmpC = new THREE.Color();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1));
  return t * t * (3 - 2 * t);
}

function hexLin(hex: string | undefined, fallback: RgbLin): RgbLin {
  if (!hex || !hex.startsWith('#')) return fallback;
  _tmpC.set(hex);
  return [_tmpC.r, _tmpC.g, _tmpC.b];
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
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
    tag: HeadColorTag,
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
      tag,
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
    tag1: HeadColorTag,
    tag2: HeadColorTag,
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
      paintTri(A, B, C, tag1, zone, outHint, opts);
      paintTri(A, C, D, tag2, zone, outHint, opts);
    } else {
      paintTri(A, B, D, tag1, zone, outHint, opts);
      paintTri(B, C, D, tag2, zone, outHint, opts);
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
  tag: HeadColorTag;
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  dead?: boolean;
}

/**
 * Adaptive Botsch-Kobbelt Remeshing with curved PN-Hermite edge splitting,
 * equilateral edge flipping, and tangential smoothing (preserving lip & socket seams).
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
        upperLipWeight: Math.max(ev.w.upperLipWeight ?? 0, w.upperLipWeight ?? 0),
        lowerLipWeight: Math.max(ev.w.lowerLipWeight ?? 0, w.lowerLipWeight ?? 0),
        mouthCornerSide: ev.w.mouthCornerSide || w.mouthCornerSide || 0,
        mouthCavityDepth: Math.max(ev.w.mouthCavityDepth ?? 0, w.mouthCavityDepth ?? 0),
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
    const a = getOrAddVert(tr.a, tr.wa, tr.zone, Boolean(tr.isSocket), Boolean(tr.isLip));
    const b = getOrAddVert(tr.b, tr.wb, tr.zone, Boolean(tr.isSocket), Boolean(tr.isLip));
    const c = getOrAddVert(tr.c, tr.wc, tr.zone, Boolean(tr.isSocket), Boolean(tr.isLip));
    if (a === b || b === c || c === a) continue;
    tris.push({
      a,
      b,
      c,
      zone: tr.zone,
      tag: tr.tag,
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
          const n0 = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
          const n1 = triUnitNormal(verts[t1.a].p, verts[t1.b].p, verts[t1.c].p);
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
    // A: Curved PN-Hermite split (zero T-junctions)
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
        const cx = midP[0] + curveScale * (dotV * nv[0] - dotU * nu[0]) * 0.5;
        const cy = midP[1] + curveScale * (dotV * nv[1] - dotU * nu[1]) * 0.5;
        const cz = midP[2] + curveScale * (dotV * nv[2] - dotU * nu[2]) * 0.5;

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
              tag: t.tag,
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

    // B: Safe equilateral edge flip (never re-flip triangles mutated earlier in this pass)
    {
      const { edgeTris, seamEdges } = computeTopologyAndNormals();
      const flippedTris = new Set<number>();
      const createdEdges = new Set<string>();
      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const idx0 = list[0];
        const idx1 = list[1];
        if (flippedTris.has(idx0) || flippedTris.has(idx1)) return;
        const t0 = tris[idx0];
        const t1 = tris[idx1];
        if (t0.dead || t1.dead || t0.tag !== t1.tag) return;

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);
        const hasUV0 = (t0.a === u || t0.b === u || t0.c === u) && (t0.a === v || t0.b === v || t0.c === v);
        const hasUV1 = (t1.a === u || t1.b === u || t1.c === u) && (t1.a === v || t1.b === v || t1.c === v);
        if (!hasUV0 || !hasUV1) return;

        const opp0 = t0.a !== u && t0.a !== v ? t0.a : t0.b !== u && t0.b !== v ? t0.b : t0.c;
        const opp1 = t1.a !== u && t1.a !== v ? t1.a : t1.b !== u && t1.b !== v ? t1.b : t1.c;
        const newKey = edgeKey(opp0, opp1);
        if (opp0 === opp1 || edgeTris.has(newKey) || createdEdges.has(newKey)) return;

        const pu = verts[u].p;
        const pv = verts[v].p;
        const p0 = verts[opp0].p;
        const p1 = verts[opp1].p;

        const qBefore = Math.min(triEquilateralQuality(pu, pv, p0), triEquilateralQuality(pv, pu, p1));
        const qAfter = Math.min(triEquilateralQuality(p0, p1, pu), triEquilateralQuality(p1, p0, pv));
        if (qAfter <= qBefore + 0.08) return;

        // Preserve consistent winding with t0's directed edge orientation
        const uBeforeVInT0 =
          (t0.a === u && t0.b === v) || (t0.b === u && t0.c === v) || (t0.c === u && t0.a === v);
        const a0 = uBeforeVInT0 ? opp0 : opp1;
        const b0 = uBeforeVInT0 ? opp1 : opp0;

        const nBefore = triUnitNormal(verts[t0.a].p, verts[t0.b].p, verts[t0.c].p);
        const nAfter0 = triUnitNormal(verts[a0].p, verts[b0].p, pu);
        const nAfter1 = triUnitNormal(verts[b0].p, verts[a0].p, pv);
        if (
          nBefore[0] * nAfter0[0] + nBefore[1] * nAfter0[1] + nBefore[2] * nAfter0[2] < 0.78 ||
          nBefore[0] * nAfter1[0] + nBefore[1] * nAfter1[1] + nBefore[2] * nAfter1[2] < 0.78
        ) {
          return;
        }

        t0.a = a0;
        t0.b = b0;
        t0.c = u;
        t1.a = b0;
        t1.b = a0;
        t1.c = v;
        flippedTris.add(idx0);
        flippedTris.add(idx1);
        createdEdges.add(newKey);
      });
    }

    // C: Tangential smoothing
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
      tag: t.tag,
      zone: t.zone,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }
  return out;
}

function buildEyePerimeterVerts(
  evalPt: (uOff: number, vOff: number, zRecess: number, gazeWeight: number) => HeadPoint3D,
  secs: number,
  rad: number,
  xStretch: number,
  yStretch: number,
  yShift: number,
  zRecess: number,
  gazeWeight: number,
): HeadPoint3D[] {
  const arr: HeadPoint3D[] = [];
  for (let i = 0; i < secs; i++) {
    const a = (i / secs) * Math.PI * 2;
    arr.push(
      evalPt(
        Math.cos(a) * rad * xStretch,
        Math.sin(a) * rad * yStretch + yShift,
        zRecess,
        gazeWeight,
      ),
    );
  }
  return arr;
}

function computeWeldedNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const vCount = positions.length / 3;
  const normals = new Float32Array(vCount * 3);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i];
    const ib = indices[i + 1];
    const ic = indices[i + 2];
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    normals[ia * 3] += nx; normals[ia * 3 + 1] += ny; normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx; normals[ib * 3 + 1] += ny; normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx; normals[ic * 3 + 1] += ny; normals[ic * 3 + 2] += nz;
  }

  const posSums = new Map<string, [number, number, number]>();
  const vKeys: string[] = new Array(vCount);
  for (let v = 0; v < vCount; v++) {
    const k = `${Math.round(positions[v * 3] * 10)}_${Math.round(positions[v * 3 + 1] * 10)}_${Math.round(positions[v * 3 + 2] * 10)}`;
    vKeys[v] = k;
    const cur = posSums.get(k);
    if (cur) {
      cur[0] += normals[v * 3];
      cur[1] += normals[v * 3 + 1];
      cur[2] += normals[v * 3 + 2];
    } else {
      posSums.set(k, [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]);
    }
  }
  for (let v = 0; v < vCount; v++) {
    const s = posSums.get(vKeys[v])!;
    const len = Math.hypot(s[0], s[1], s[2]);
    if (len > 1e-7) {
      normals[v * 3] = s[0] / len;
      normals[v * 3 + 1] = s[1] / len;
      normals[v * 3 + 2] = s[2] / len;
    } else {
      normals[v * 3] = 0;
      normals[v * 3 + 1] = 0;
      normals[v * 3 + 2] = 1;
    }
  }
  return normals;
}

/**
 * Builds Procedural V2's True 3D Botsch-Kobbelt Sculpted & Airbrush-Painted Head:
 * - Full 360° anatomical skull (crown, parietal, occiput, ears, jawline, chin, submental collar, slender neck).
 * - Concave 3D eye orbits + Follow-Me layered 3D anime eyes (sclera, iris gradient, pupil, catchlights).
 * - Articulated upper eyelids, winged lashes, arched brows, 3D sculpted nose, 3D lips + teeth + oral cavity.
 * - Driven 100% by captured image landmarks, Panel 2 side profile, and sampled reference colors.
 */
export function buildCapturedTrue3DHeadAndFace(
  m: ProceduralV2HeadMetrics,
  pal: ProceduralV2HeadPalette,
): ProceduralV2HeadResult {
  const b = createHeadFacetBuilder();

  // Sagittal cranial & facial anchors in local canonical mm space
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

  // Facial midline spine (X = 0)
  const pHairlineMid = pt(0, 108, zHairline);
  const pForeheadMid = pt(0, 79, zForehead);
  const pBrowCenter = pt(0, 54, zGlabella + 1.2);
  const pNoseRadix = pt(0, 38, zGlabella - 1.5);
  const pNoseBridge = pt(0, 21, lerp(zGlabella, zNoseTip, 0.48));
  const pNoseTip = pt(0, 6.5, zNoseTip);
  const pNoseUnderTip = pt(0, 2.5, zNoseTip - 5.2);
  const pNoseBase = pt(0, -2.0, zLips + 2.5);
  const pPhiltrum = pt(0, -10.5, zLips + 1.0, { upperLipWeight: 0.25 });

  // Articulated 3D mouth & soft oval anime chin (seam closed cleanly at rest!)
  const pCupidMid = pt(0, -15.6, zLips + 1.5, { upperLipWeight: 0.85 });
  const pMouthSeamUp = pt(0, -17.4, zLips + 1.3, { upperLipWeight: 1.0 });
  const pMouthSeamLo = pt(0, -17.4, zLips + 1.1, { lowerLipWeight: 1.0, jawWeight: 0.72 });
  const pLipLoMid = pt(0, -21.2, zLips + 0.9, { lowerLipWeight: 0.85, jawWeight: 0.85 });
  const pSubLabial = pt(0, -26.8, zChin - 0.6, { jawWeight: 0.92 });
  const pChinFront = pt(0, -32.8, zChin + 0.8, { jawWeight: 0.98 });
  const pChinTip = pt(0, -38.0, zChin - 1.5, { jawWeight: 1.0 });
  const pUnderChin = pt(0, -36.5, zChin - 19.0, { jawWeight: 0.55 });

  // Cranial vault midline (crown -> parietal -> occiput -> nape)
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

  // Follow-Me concave anime eye optical centers (mapped smoothly to captured eye separation)
  const canonScaleX = clamp(m.headRxMm / 70.0, 0.84, 1.32);
  const localEyeXAbs = clamp(m.eyeOffXMm / canonScaleX, 26.5, 44.0);
  const eyeScaleRatio = clamp((m.eyeRadXMm / Math.max(0.5, canonScaleX)) / 14.5, 0.82, 1.24);
  const eyeCenterZ = zGlabella - 19.2;
  const eyeCenterY = 31.0;

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
    const backHint: Vec3 = [sgn * 0.32, 0.1, -0.92];
    const ec: Vec3 = [sgn * localEyeXAbs, eyeCenterY, eyeCenterZ];

    const chinSide = pt(sgn * 20.0, -31.8, zChin - 3.8, { jawWeight: 0.94, sideSign: sgn });
    const jawLow = pt(sgn * 42.0, -21.8, zChin - 9.5, { jawWeight: 0.80, sideSign: sgn });
    const jawAngle = pt(sgn * 57.5, -6.5, zEarBase + 23.0, { jawWeight: 0.50, sideSign: sgn });
    const cheekLow = pt(sgn * 66.5, 11.5, zEarBase + 34.5, { jawWeight: 0.22, sideSign: sgn });
    const cheekZygo = pt(sgn * 69.5, 29.0, zEarBase + 40.5, { sideSign: sgn });
    const templeLow = pt(sgn * 70.0, 49.0, zEarBase + 39.5, { sideSign: sgn });
    const templeHigh = pt(sgn * 67.0, 76.0, zEarBase + 41.5, { sideSign: sgn });
    const foreheadCorner = pt(sgn * 53.5, 102.0, zHairline - 7.5, { sideSign: sgn });

    const foreheadMidSide = pt(
      lerp(0, templeHigh.p[0], 0.54),
      lerp(pForeheadMid.p[1], templeHigh.p[1], 0.35),
      zForehead - 4.5,
      { sideSign: sgn },
    );

    const browInBot = pt(sgn * Math.max(14.5, localEyeXAbs - 18.5), 52.0, zGlabella + 1.1, { sideSign: sgn });
    const browInTop = pt(sgn * Math.max(15.0, localEyeXAbs - 18.0), 55.2, zGlabella + 1.0, { sideSign: sgn });
    const browMidBot = pt(sgn * localEyeXAbs, 56.0, zGlabella - 1.8, { sideSign: sgn });
    const browMidTop = pt(sgn * localEyeXAbs, 59.2, zGlabella - 2.0, { sideSign: sgn });
    const browArchTop = pt(sgn * Math.min(58.0, localEyeXAbs + 14.2), 56.6, zGlabella - 7.2, { sideSign: sgn });
    const browArchBot = pt(sgn * Math.min(57.0, localEyeXAbs + 13.2), 53.8, zGlabella - 7.4, { sideSign: sgn });
    const browTail = pt(sgn * 60.5, 50.2, zEarBase + 46.5, { sideSign: sgn });

    const eyeInX = Math.max(15.0, localEyeXAbs - 18.6 * eyeScaleRatio);
    const eyeOutX = Math.min(61.0, localEyeXAbs + 18.4 * eyeScaleRatio);

    const eyeIn = pt(sgn * eyeInX, 29.0, eyeCenterZ + 8.0, { eyelidWeight: 0.12, sideSign: sgn });
    const eyeUpIn = pt(sgn * lerp(eyeInX, localEyeXAbs, 0.48), 40.4, eyeCenterZ + 12.2, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeUpMid = pt(sgn * (localEyeXAbs + 1.2), 42.4, eyeCenterZ + 14.0, { eyelidWeight: 1.0, sideSign: sgn });
    const eyeUpOut = pt(sgn * lerp(localEyeXAbs, eyeOutX, 0.68), 39.4, eyeCenterZ + 9.2, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeOut = pt(sgn * eyeOutX, 29.4, eyeCenterZ + 0.5, { eyelidWeight: 0.2, sideSign: sgn });
    const eyeWing = pt(sgn * (eyeOutX + 5.2), 33.4, eyeCenterZ - 1.5, { eyelidWeight: 0.3, sideSign: sgn });
    const eyeLoOut = pt(sgn * lerp(localEyeXAbs, eyeOutX, 0.62), 20.6, eyeCenterZ + 7.8, { sideSign: sgn });
    const eyeLoMid = pt(sgn * (localEyeXAbs + 0.5), 19.2, eyeCenterZ + 12.4, { sideSign: sgn });
    const eyeLoIn = pt(sgn * lerp(eyeInX, localEyeXAbs, 0.46), 21.0, eyeCenterZ + 10.6, { sideSign: sgn });

    const creaseIn = pt(
      lerp(eyeIn.p[0], browInBot.p[0], 0.46),
      lerp(eyeUpIn.p[1], browInBot.p[1], 0.45),
      eyeCenterZ + 8.8,
      { eyelidWeight: 0.36, sideSign: sgn },
    );
    const creaseMid = pt(sgn * (localEyeXAbs + 1.0), 47.0, eyeCenterZ + 11.2, { eyelidWeight: 0.42, sideSign: sgn });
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

    const underEyeIn = pt(eyeLoIn.p[0], eyeLoIn.p[1] - 6.2, eyeCenterZ + 12.6, { sideSign: sgn });
    const underEyeMid = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 7.2, eyeCenterZ + 12.8, { sideSign: sgn });
    const underEyeOut = pt(eyeLoOut.p[0] + sgn * 1.5, eyeLoOut.p[1] - 5.8, eyeCenterZ + 7.2, { sideSign: sgn });

    const noseSideMid = pt(sgn * 6.8, 22.0, lerp(zGlabella, zNoseTip, 0.42) - 3.0, { sideSign: sgn });
    const noseTipSide = pt(sgn * 3.8, pNoseTip.p[1] + 0.5, zNoseTip - 3.0, { sideSign: sgn });
    const noseAlarTop = pt(sgn * 7.8, 3.2, zLips + 6.8, { sideSign: sgn });
    const noseWing = pt(sgn * 9.6, 0.2, zLips + 5.2, { sideSign: sgn });
    const noseNostrilOut = pt(sgn * 6.0, -0.8, zLips + 5.2, { sideSign: sgn });
    const noseNostrilDeep = pt(sgn * 5.2, 0.2, zLips + 1.8, { sideSign: sgn });

    const cheekHi = pt(sgn * 42.0, 6.0, zLips - 4.5, { sideSign: sgn });
    const cheekHollow = pt(sgn * 43.5, -11.5, zLips - 5.2, { jawWeight: 0.36, sideSign: sgn });
    const nasoLabial = pt(lerp(noseWing.p[0], cheekHi.p[0], 0.42), -8.0, zLips - 2.2, { sideSign: sgn });

    const lipWScale = clamp((m.mouthHalfWMm / Math.max(0.5, canonScaleX)) / 18.0, 0.72, 1.04);
    const cupidPeak = pt(sgn * 4.6 * lipWScale, -15.5, zLips + 1.3, { upperLipWeight: 0.9, sideSign: sgn });
    const lipUpSide = pt(sgn * 10.6 * lipWScale, -15.8, zLips - 0.5, { upperLipWeight: 0.72, sideSign: sgn });
    const mouthCorner = pt(sgn * 15.2 * lipWScale, -16.5, zLips - 3.6, {
      mouthCornerSide: sgn,
      upperLipWeight: 0.42,
      lowerLipWeight: 0.42,
      jawWeight: 0.35,
      sideSign: sgn,
    });
    const mouthSeamSideUp = pt(sgn * 8.4 * lipWScale, -17.2, zLips + 0.5, { upperLipWeight: 0.92, sideSign: sgn });
    const mouthSeamSideLo = pt(sgn * 8.4 * lipWScale, -17.2, zLips + 0.1, {
      lowerLipWeight: 0.92,
      jawWeight: 0.68,
      sideSign: sgn,
    });
    const lipLoSide = pt(sgn * 10.2 * lipWScale, -20.6, zLips - 1.2, {
      lowerLipWeight: 0.76,
      jawWeight: 0.8,
      sideSign: sgn,
    });
    const chinMidSide = pt(
      lerp(0, chinSide.p[0], 0.62),
      lerp(pSubLabial.p[1], chinSide.p[1], 0.54),
      zChin - 2.6,
      { jawWeight: 0.94, sideSign: sgn },
    );

    const neckTop = pt(sgn * 23.0, -37.5, zThroat - 8.5, { sideSign: sgn });
    const neckMid = pt(sgn * 24.0, -59.0, zThroat - 14.0, { sideSign: sgn });
    const neckBase = pt(sgn * 29.5, -82.0, zThroat - 14.0, { sideSign: sgn });
    const neckRootSide = pt(sgn * 31.0, -88.0, -6.0, { sideSign: sgn });

    // 1. Forehead, Brows, Upper Eyelids
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, 'skinBase', 'skinLit', 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, 'skinBase', 'skinWarm', 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, 'skinLit', 'skinBase', 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, 'skinLit', 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, 'skinBase', 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, 'skinWarm', 'skinWarm', 0, true, outHint);

    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, 'brow', 'brow', 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, 'brow', 'brow', 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, 'brow', 0, outHint, { isBrow: true });

    b.paintTri(pBrowCenter, browInTop, browInBot, 'skinBase', 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, 'skinBase', 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, 'skinBase', 'skinBase', 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, 'skinBase', 'skinBase', 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, 'skinWarm', 'skinWarm', 0, true, outHint);

    b.paintTri(pNoseRadix, browInBot, creaseIn, 'skinBase', 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, 'skinWarm', 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, 'skinBase', 'skinWarm', 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, 'skinWarm', 'skinBase', 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, 'skinBase', 'skinWarm', 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, 'skinWarm', 'skinWarm', 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, 'skinWarm', 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, 'skinBase', 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, 'skinWarm', 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, 'skinWarm', 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, 'skinBase', 0, outHint);

    // Concave 3D Orbital Socket
    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      pt(lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.14 : 0.08), lerp(lp.p[1], ec[1], 0.08), lp.p[2] - 8.5, lp.w),
    );
    const sockBackApex = pt(ec[0], ec[1], ec[2] - 12.5, { sideSign: sgn });
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(lidLoop[i], lidLoop[ni], sockLoop[ni], sockLoop[i], 'skinShade', 'skinWarm', 0, true, [0, 0, 1], { isSocket: true });
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, 'skinShade', 1, [0, 0, 1], { noRemesh: true });
    }

    // Thick Curved 3D Upper Eyelashes
    const lashBase0 = pt(eyeIn.p[0] + sgn * 0.4, eyeIn.p[1] + 0.2, eyeIn.p[2] + 2.0, eyeIn.w);
    const lashBase1 = pt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.6, eyeUpIn.p[2] + 2.4, eyeUpIn.w);
    const lashBase2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] - 0.8, eyeUpMid.p[2] + 2.6, eyeUpMid.w);
    const lashBase3 = pt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.5, eyeUpOut.p[2] + 2.4, eyeUpOut.w);
    const lashBase4 = pt(eyeOut.p[0] + sgn * 0.6, eyeOut.p[1] + 0.2, eyeOut.p[2] + 2.0, eyeOut.w);

    const lashTop0 = pt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 1.8, eyeIn.p[2] + 2.1, eyeIn.w);
    const lashTop1 = pt(eyeUpIn.p[0] - sgn * 0.4, eyeUpIn.p[1] + 3.0, eyeUpIn.p[2] + 2.6, eyeUpIn.w);
    const lashTop2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] + 3.5, eyeUpMid.p[2] + 2.9, eyeUpMid.w);
    const lashTop3 = pt(eyeUpOut.p[0] + sgn * 0.8, eyeUpOut.p[1] + 3.4, eyeUpOut.p[2] + 2.6, eyeUpOut.w);
    const lashWingTip = pt(eyeWing.p[0] + sgn * 1.6, eyeWing.p[1] + 2.6, eyeWing.p[2] + 1.8, eyeWing.w);
    const lashOpts = { isLash: true, noRemesh: true };

    b.paintFacet(lashBase0, lashBase1, lashTop1, lashTop0, 'inkDark', 'inkDark', 1, true, outHint, lashOpts);
    b.paintFacet(lashBase1, lashBase2, lashTop2, lashTop1, 'inkDark', 'inkDark', 1, true, outHint, lashOpts);
    b.paintFacet(lashBase2, lashBase3, lashTop3, lashTop2, 'inkDark', 'inkDark', 1, true, outHint, lashOpts);
    b.paintFacet(lashBase3, lashBase4, lashWingTip, lashTop3, 'inkDark', 'inkDark', 1, true, outHint, lashOpts);

    // Follow-Me Concave Layered 3D Eye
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
    const irisXScale = 1.00 * eyeScaleRatio;
    const irisYScale = 1.18 * eyeScaleRatio;
    const irisYCenter = 0.20;

    const animeEyePt = (uOff: number, vOff: number, zRecess: number, gazeWeight = 0): HeadPoint3D => {
      const zPlane = evalAnimeEyePlaneZ(uOff, vOff);
      return pt(ec[0] + uOff, ec[1] + vOff, zPlane + zRecess, {
        sideSign: sgn,
        eyeGazeWeight: gazeWeight > 0.001 ? gazeWeight : undefined,
      });
    };

    const pEyeCenter = animeEyePt(0, irisYCenter, -5.0, 1.0);
    const rpPupil = buildEyePerimeterVerts(animeEyePt, SECS, 3.3, irisXScale * 0.9, irisYScale * 1.04, irisYCenter + 0.15, -4.6, 1.0);
    const rpPupilRim = buildEyePerimeterVerts(animeEyePt, SECS, 4.2, irisXScale * 0.93, irisYScale * 1.03, irisYCenter + 0.1, -4.0, 0.96);
    const rpIrisIn = buildEyePerimeterVerts(animeEyePt, SECS, 7.1, irisXScale, irisYScale, irisYCenter, -2.9, 0.84);
    const rpIrisOut = buildEyePerimeterVerts(animeEyePt, SECS, 9.6, irisXScale * 1.02, irisYScale * 1.01, irisYCenter, -1.6, 0.58);
    const rpLimbal = buildEyePerimeterVerts(animeEyePt, SECS, 10.5, irisXScale * 1.03, irisYScale * 1.01, irisYCenter, -0.9, 0.28);
    const rpSclera = buildEyePerimeterVerts(animeEyePt, SECS, 13.8, 0.98 * eyeScaleRatio, 0.72 * eyeScaleRatio, 0.0, -2.2, 0);
    const rpScleraWrap = buildEyePerimeterVerts(animeEyePt, SECS, 14.5, 0.94 * eyeScaleRatio, 0.69 * eyeScaleRatio, 0.0, -8.2, 0);
    const eyeOpts = { noRemesh: true };

    for (let i = 0; i < SECS; i++) {
      const ni = (i + 1) % SECS;
      const aMid = ((i + 0.5) / SECS) * Math.PI * 2;
      const sinA = Math.sin(aMid);
      const isTopShadow = sinA > 0.34;
      const isUpperMid = sinA > 0.02 && sinA <= 0.34;
      const isLowerCrescent = sinA < -0.26;
      const isBottomGlow = sinA < -0.58;

      const irisInnerTag: HeadColorTag = isTopShadow
        ? 'irisTopDark'
        : isUpperMid
          ? 'irisOuter'
          : isBottomGlow
            ? 'irisGlow'
            : isLowerCrescent
              ? 'irisBright'
              : 'irisMid';
      const irisOuterTag: HeadColorTag = isTopShadow
        ? 'irisTopDark'
        : isUpperMid
          ? 'irisOuter'
          : isLowerCrescent
            ? 'irisBright'
            : 'irisMid';

      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], 'pupil', 1, [0, 0, 1], eyeOpts);
      const pupilRimTag: HeadColorTag = isTopShadow ? 'pupil' : 'irisTopDark';
      b.paintFacet(rpPupil[i], rpPupilRim[i], rpPupilRim[ni], rpPupil[ni], pupilRimTag, pupilRimTag, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerTag, irisInnerTag, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterTag, irisOuterTag, 1, false, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], 'irisTopDark', 'inkDark', 1, true, [0, 0, 1], eyeOpts);

      const scleraTag: HeadColorTag = sinA > 0.3 ? 'scleraShade' : 'scleraLit';
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraTag, scleraTag, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], 'scleraShade', 'scleraDeep', 1, true, [0, 0, 1], eyeOpts);
    }

    // Twin glassy specular catchlights inside the iris
    const addCatchOval = (cx: number, cy: number, rx: number, ry: number, zBoost: number, gazeW: number) => {
      const center = animeEyePt(cx, cy, zBoost, gazeW);
      const verts = buildEyePerimeterVerts(
        (u, v, z, g) => animeEyePt(cx + u, cy + v, z, g),
        8,
        1.0,
        rx,
        ry,
        0,
        zBoost,
        gazeW,
      );
      for (let k = 0; k < 8; k++) {
        b.paintTri(center, verts[k], verts[(k + 1) % 8], 'catchlight', 1, [0, 0, 1], eyeOpts);
      }
    };
    addCatchOval(-3.4 * eyeScaleRatio, 3.3 * eyeScaleRatio, 2.3 * eyeScaleRatio, 1.9 * eyeScaleRatio, -1.25, 0.55);
    addCatchOval(3.5 * eyeScaleRatio, -3.2 * eyeScaleRatio, 1.25 * eyeScaleRatio, 1.0 * eyeScaleRatio, -1.45, 0.62);

    // Infraorbital & Cheekbone planes
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, 'skinBase', 'skinBase', 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, 'skinBase', 'skinBlush', 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, 'skinBlush', 'skinBlush', 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, 'skinBase', 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, 'skinBase', 'skinWarm', 0, true, outHint);

    // Sculpted 3D Anime Nose
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, 'skinBase', 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, 'skinLit', 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, 'skinHighlight', 'skinLit', 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, 'skinBase', 'skinBase', 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, 'skinBase', 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, 'skinWarm', 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, 'skinBase', 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, 'skinBase', 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, 'skinShade', 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, 'skinDeepShadow', 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, 'skinWarm', 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, 'skinShade', 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, 'skinWarm', 0, [0, -0.4, 0.9]);

    // Cheeks, Jawline & Chin
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, 'skinBlush', 'skinBlush', 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, 'skinBase', 0, outHint);
    b.paintTri(underEyeMid, underEyeOut, cheekHi, 'skinBlush', 0, outHint);
    b.paintTri(underEyeOut, cheekZygo, cheekLow, 'skinBase', 0, outHint);
    b.paintFacet(underEyeOut, cheekLow, cheekHollow, cheekHi, 'skinBase', 'skinWarm', 0, false, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, 'skinBase', 'skinBase', 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, 'skinWarm', 'skinBase', 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, 'skinBase', 'skinWarm', 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, 'skinBase', 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, 'skinBase', 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, 'skinWarm', 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, 'skinBase', 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, 'skinBase', 'skinWarm', 0, true, outHint);

    // Philtrum & Perioral skin (diagAC = false prevents upper-lip quad folding over lipUpSide!)
    b.paintTri(pNoseBase, noseWing, nasoLabial, 'skinBase', 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, 'skinBase', 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, 'skinBase', 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, 'skinBase', 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, 'skinBase', 'skinBase', 0, false, outHint);

    // Articulated 3D Lips + Oral Cavity + Upper Teeth
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, 'lipUpper', 'lipUpper', 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, 'lipUpper', 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, 'lipUpper', 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, 'lipLower', 'lipLower', 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, 'lipLower', 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, 'skinWarm', 0, outHint);

    const innerMouthZ = zLips - 15.0;
    const innerUpMid = pt(0, pMouthSeamUp.p[1] - 0.1, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 });
    const innerUpSide = pt(mouthCorner.p[0] * 0.60, pMouthSeamUp.p[1] - 0.2, innerMouthZ - 1.5, { sideSign: sgn, mouthCavityDepth: 1 });
    const innerLoMid = pt(0, pMouthSeamLo.p[1] - 1.8, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 });
    const innerLoSide = pt(mouthCorner.p[0] * 0.60, pMouthSeamLo.p[1] - 1.4, innerMouthZ - 1.5, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 });
    const oralOpts = { noRemesh: true };
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, 'oralDark', 'tongue', 5, true, [0, 0, 1], oralOpts);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, 'oralMid', 'oralDark', 5, true, [0, -0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, 'oralDark', 5, [0, -0.6, 0.8], oralOpts);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, 'tongue', 'oralMid', 5, true, [0, 0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, 'oralDark', 5, [0, 0.6, 0.8], oralOpts);

    const teethZ = zLips - 7.5;
    const tUp0 = pt(0, pMouthSeamUp.p[1] - 0.2, teethZ, { upperLipWeight: 0.6 });
    const tUp1 = pt(sgn * 7.8 * lipWScale, mouthSeamSideUp.p[1] - 0.2, teethZ - 1.5, { upperLipWeight: 0.5 });
    const tLo0 = pt(0, pMouthSeamUp.p[1] - 2.0, teethZ - 0.1, { upperLipWeight: 0.4 });
    const tLo1 = pt(sgn * 7.4 * lipWScale, mouthSeamSideUp.p[1] - 1.6, teethZ - 1.6, { upperLipWeight: 0.35 });
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, 'teethLit', 'teethLit', 5, true, [0, 0, 1], oralOpts);

    // 2. Full 360° Cranial Vault & Occiput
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

    b.paintFacet(pHairlineMid, foreheadCorner, pFrontDome, pCrownFront, 'skinBase', 'skinLit', 2, true, [sgn * 0.3, 0.78, 0.52]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, 'skinLit', 'skinBase', 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, 'skinBase', 'skinWarm', 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pFrontDome, 'skinBase', 2, [sgn * 0.72, 0.45, 0.5]);
    b.paintFacet(pFrontDome, pTempleUpper, pParietalBoss, pTopLateral, 'skinBase', 'skinWarm', 2, true, [sgn * 0.82, 0.55, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputHiSide, pParietalUpSide, 'skinWarm', 'skinWarm', 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputHiSide, pOcciputHiMid, pParietalMid, 'skinWarm', 'skinShade', 2, false, [sgn * 0.3, 0.5, -0.82]);

    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, 'skinBase', 'skinWarm', 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, 'skinWarm', 'skinWarm', 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, 'skinWarm', 'skinShade', 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, 'skinShade', 'skinShade', 2, false, backHint);

    // Ear root welded to temporal skull wall
    const earRootTop = pt(lerp(templeLow.p[0], pTemporalMid.p[0], 0.45), 32.5, zEarBase + 6.5, { sideSign: sgn });
    const earRootMid = pt(lerp(cheekZygo.p[0], pTemporalMid.p[0], 0.42), 14.0, zEarBase + 6.0, { sideSign: sgn });
    const earRootBot = pt(lerp(cheekLow.p[0], pMastoid.p[0], 0.24), -5.0, zEarBase + 3.0, { sideSign: sgn });
    const earRootBackTop = pt(lerp(earRootTop.p[0], pTemporalMid.p[0], 0.45), 30.5, zEarBase - 5.0, { sideSign: sgn });
    const earRootBackBot = pt(lerp(earRootBot.p[0], pMastoidMid.p[0], 0.36), -4.5, zEarBase - 6.0, { sideSign: sgn });

    b.paintTri(templeHigh, templeLow, pTemporalMid, 'skinWarm', 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, 'skinWarm', 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, 'skinWarm', 'skinWarm', 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, 'skinWarm', 'skinShade', 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, 'skinShade', 2, [sgn * 0.85, -0.25, 0.25]);

    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, 'skinWarm', 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, 'skinWarm', 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, 'skinWarm', 'skinShade', 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, 'skinShade', 'skinShade', 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, 'skinShade', 'skinShade', 2, true, [sgn * 0.25, -0.18, -0.95]);

    // Suboccipital & submental planes
    b.paintTri(jawAngle, pMastoid, earRootBot, 'skinShade', 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, 'skinShade', 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, 'skinShade', 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, 'skinShade', 'skinDeepShadow', 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, 'skinShade', 'skinDeepShadow', 2, true, [sgn * 0.2, -0.58, -0.78]);

    b.paintTri(pMastoid, jawAngle, neckTop, 'skinDeepShadow', 2, [sgn * 0.72, -0.55, 0.15]);
    b.paintTri(pMastoid, neckTop, pNapeSide, 'skinDeepShadow', 2, [sgn * 0.65, -0.5, -0.55]);
    b.paintTri(pSubOcciputSide, pMastoid, pNapeSide, 'skinDeepShadow', 2, [sgn * 0.48, -0.6, -0.65]);
    b.paintFacet(pSubOcciputMid, pSubOcciputSide, pNapeSide, pNapeMid, 'skinDeepShadow', 'skinDeepShadow', 2, true, [sgn * 0.2, -0.65, -0.72]);

    b.paintTri(pChinTip, chinSide, pUnderChin, 'skinDeepShadow', 4, [0, -0.95, 0.25]);
    b.paintFacet(chinSide, jawLow, neckTop, pUnderChin, 'skinShade', 'skinDeepShadow', 4, true, [sgn * 0.35, -0.88, 0.25]);
    b.paintTri(jawLow, jawAngle, neckTop, 'skinDeepShadow', 4, [sgn * 0.6, -0.75, 0.1]);

    // 3. Sculpted 3D Ears
    const earTop = pt(sgn * 74.5, 38.0, zEarBase - 5.5, { sideSign: sgn });
    const earOuterHi = pt(sgn * 79.0, 29.0, zEarBase - 9.8, { sideSign: sgn });
    const earOuterMid = pt(sgn * 78.0, 14.5, zEarBase - 10.5, { sideSign: sgn });
    const earOuterLo = pt(sgn * 74.0, 1.5, zEarBase - 7.0, { sideSign: sgn });
    const earLobe = pt(sgn * 67.0, -9.5, zEarBase - 1.5, { sideSign: sgn });

    const earAntiHi = pt(lerp(earRootTop.p[0], earOuterHi.p[0], 0.55), lerp(earTop.p[1], earOuterHi.p[1], 0.58), zEarBase - 3.0, { sideSign: sgn });
    const earAntiLo = pt(lerp(earRootBot.p[0], earOuterLo.p[0], 0.56), lerp(earOuterMid.p[1], earLobe.p[1], 0.48), zEarBase - 2.0, { sideSign: sgn });
    const earConcha = pt(lerp(earRootMid.p[0], earOuterMid.p[0], 0.34), earOuterMid.p[1] - 0.8, zEarBase - 6.5, { sideSign: sgn });
    const earTragus = pt(earRootMid.p[0] + sgn * 2.2, earRootMid.p[1] - 1.0, earRootMid.p[2] - 1.2, { sideSign: sgn });
    const earBackMid = pt(lerp(earRootBackTop.p[0], earOuterMid.p[0], 0.46), earOuterMid.p[1], zEarBase - 13.5, { sideSign: sgn });

    b.paintTri(earRootTop, earTop, earAntiHi, 'skinLit', 3, [sgn * 0.4, 0.25, 0.88]);
    b.paintTri(earTop, earOuterHi, earAntiHi, 'skinLit', 3, [sgn * 0.45, 0.18, 0.88]);
    b.paintTri(earOuterHi, earOuterMid, earAntiHi, 'skinLit', 3, [sgn * 0.48, 0.08, 0.88]);
    b.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, 'skinLit', 'skinWarm', 3, true, [sgn * 0.45, 0.0, 0.88]);
    b.paintTri(earRootTop, earAntiHi, earConcha, 'skinShade', 3, [sgn * 0.3, 0.05, 0.95]);
    b.paintTri(earRootTop, earConcha, earTragus, 'skinDeepShadow', 3, [sgn * 0.3, 0.0, 0.95]);
    b.paintTri(earRootTop, earTragus, earRootMid, 'skinLit', 3, [sgn * 0.4, 0.05, 0.9]);
    b.paintTri(earAntiHi, earAntiLo, earConcha, 'skinShade', 3, [sgn * 0.35, 0.0, 0.92]);
    b.paintTri(earTragus, earConcha, earAntiLo, 'skinDeepShadow', 3, [sgn * 0.3, -0.05, 0.95]);
    b.paintTri(earRootMid, earTragus, earRootBot, 'skinWarm', 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintTri(earTragus, earAntiLo, earRootBot, 'skinShade', 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, 'skinLit', 'skinWarm', 3, true, [sgn * 0.4, -0.2, 0.88]);

    b.paintTri(earRootTop, earRootBackTop, earTop, 'skinShade', 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earTop, earRootBackTop, earBackMid, 'skinShade', 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earTop, earBackMid, earOuterHi, 'skinShade', 3, [sgn * 0.45, 0.15, -0.88]);
    b.paintTri(earOuterHi, earBackMid, earOuterMid, 'skinShade', 3, [sgn * 0.46, 0.05, -0.88]);
    b.paintTri(earOuterMid, earBackMid, earOuterLo, 'skinDeepShadow', 3, [sgn * 0.45, -0.05, -0.88]);
    b.paintTri(earOuterLo, earBackMid, earLobe, 'skinDeepShadow', 3, [sgn * 0.4, -0.15, -0.88]);
    b.paintTri(earLobe, earBackMid, earRootBackBot, 'skinDeepShadow', 3, [sgn * 0.35, -0.2, -0.88]);
    b.paintTri(earLobe, earRootBackBot, earRootBot, 'skinDeepShadow', 3, [sgn * 0.3, -0.25, -0.88]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, 'skinDeepShadow', 3, [sgn * 0.35, 0.0, -0.92]);

    // 4. Slender C-Curve Neck (tucking cleanly inside body neck collar)
    const throatUpper = pt(0, -37.5, zThroat + 2.0);
    const throatMid = pt(0, -59.0, zThroat);
    const throatBase = pt(0, -82.0, zThroat + 7.0);
    const neckRootFront = pt(0, -90.0, 24.5);

    const scmTop = pt(neckTop.p[0] * 0.62, -41.0, zThroat - 1.5, { sideSign: sgn });
    const scmMid = pt(neckMid.p[0] * 0.52, -59.5, zThroat - 0.5, { sideSign: sgn });
    const scmBot = pt(neckBase.p[0] * 0.5, -82.0, zThroat + 3.0, { sideSign: sgn });
    const neckRootFrontSide = pt(sgn * 19.0, -90.0, 15.5, { sideSign: sgn });

    const neckUpperY = lerp(pNapeMid.p[1], neckMid.p[1], 0.48);
    const neckUpperSide = pt(lerp(neckTop.p[0], neckMid.p[0], 0.48), neckUpperY, lerp(neckTop.p[2], neckMid.p[2], 0.48), { sideSign: sgn });
    const neckBackUpperMid = pt(0, neckUpperY, zNape + 1.5);
    const neckBackUpperSide = pt(sgn * 18.5, neckUpperY, zNape + 4.5, { sideSign: sgn });
    const neckBackMid = pt(0, -59.0, zNeckBack);
    const neckBackSide = pt(neckMid.p[0] * 0.86, -59.0, zNeckBack + 4.5, { sideSign: sgn });
    const neckBackBaseMid = pt(0, -82.0, -28.0);
    const neckBackBaseSide = pt(neckBase.p[0] * 0.86, -82.0, -22.5, { sideSign: sgn });
    const neckRootBackMid = pt(0, -90.0, -28.2);
    const neckRootBackSide = pt(sgn * 22.0, -90.0, -21.5, { sideSign: sgn });

    b.paintFacet(pUnderChin, neckTop, scmTop, throatUpper, 'skinDeepShadow', 'skinShade', 4, true, [sgn * 0.2, -0.15, 0.95]);
    b.paintFacet(throatUpper, scmTop, scmMid, throatMid, 'skinShade', 'skinWarm', 4, true, [sgn * 0.15, 0, 0.98]);
    b.paintFacet(neckTop, neckUpperSide, scmMid, scmTop, 'skinShade', 'skinWarm', 4, false, [sgn * 0.7, 0, 0.7]);
    b.paintTri(neckUpperSide, neckMid, scmMid, 'skinWarm', 4, [sgn * 0.72, 0, 0.68]);
    b.paintFacet(throatMid, scmMid, scmBot, throatBase, 'skinLit', 'skinBase', 4, true, [sgn * 0.15, 0, 0.98]);
    b.paintFacet(neckMid, neckBase, scmBot, scmMid, 'skinWarm', 'skinBase', 4, false, [sgn * 0.72, 0, 0.68]);
    b.paintFacet(throatBase, scmBot, neckRootFrontSide, neckRootFront, 'skinBase', 'skinBase', 4, true, [sgn * 0.15, 0.1, 0.98]);
    b.paintFacet(scmBot, neckBase, neckRootSide, neckRootFrontSide, 'skinBase', 'skinWarm', 4, false, [sgn * 0.65, 0.15, 0.74]);

    b.paintFacet(pNapeMid, pNapeSide, neckBackUpperSide, neckBackUpperMid, 'skinShade', 'skinWarm', 4, true, [sgn * 0.2, 0, -0.96]);
    b.paintFacet(pNapeSide, neckTop, neckUpperSide, neckBackUpperSide, 'skinShade', 'skinWarm', 4, true, [sgn * 0.8, 0, -0.55]);
    b.paintFacet(neckBackUpperMid, neckBackUpperSide, neckBackSide, neckBackMid, 'skinWarm', 'skinBase', 4, true, [sgn * 0.2, 0, -0.96]);
    b.paintFacet(neckBackUpperSide, neckUpperSide, neckMid, neckBackSide, 'skinWarm', 'skinBase', 4, true, [sgn * 0.8, 0, -0.55]);
    b.paintFacet(neckBackMid, neckBackSide, neckBackBaseSide, neckBackBaseMid, 'skinBase', 'skinBase', 4, true, [sgn * 0.2, 0, -0.96]);
    b.paintFacet(neckBackSide, neckMid, neckBase, neckBackBaseSide, 'skinWarm', 'skinBase', 4, true, [sgn * 0.8, 0, -0.55]);
    b.paintFacet(neckBackBaseMid, neckBackBaseSide, neckRootBackSide, neckRootBackMid, 'skinBase', 'skinBase', 4, true, [sgn * 0.2, 0.1, -0.97]);
    b.paintFacet(neckBackBaseSide, neckBase, neckRootSide, neckRootBackSide, 'skinBase', 'skinWarm', 4, false, [sgn * 0.7, 0.15, -0.68]);
  }

  // Adaptive Botsch-Kobbelt remeshing on skin/cranium/ears/neck
  const remeshInput: RawHeadTri[] = [];
  const directOutput: RawHeadTri[] = [];
  for (let i = 0; i < b.tris.length; i++) {
    if (b.tris[i].noRemesh) directOutput.push(b.tris[i]);
    else remeshInput.push(b.tris[i]);
  }
  const remeshedShell = remeshHeadShellAdaptive(remeshInput, 3);
  const allHeadTris = remeshedShell.concat(directOutput);

  // Piecewise landmark mapping from local head space to world character mm space
  const mapLocalY = (ly: number): number => {
    const chinY = m.chinYMm;
    const mouthY = m.mouthYMm;
    const noseY = m.noseYMm;
    const eyeY = m.eyeYMm;
    const crownY = m.crownYMm;
    const neckRootY = m.neckYMm - 12.0;

    if (ly <= -40.5) {
      const t = clamp((ly - -90.0) / (-40.5 - -90.0), -0.35, 1.0);
      return lerp(neckRootY, chinY, t);
    }
    if (ly <= -18.5) {
      const t = (ly - -40.5) / (-18.5 - -40.5);
      return lerp(chinY, mouthY, t);
    }
    if (ly <= 6.5) {
      const t = (ly - -18.5) / (6.5 - -18.5);
      return lerp(mouthY, noseY, t);
    }
    if (ly <= 31.0) {
      const t = (ly - 6.5) / (31.0 - 6.5);
      return lerp(noseY, eyeY, t);
    }
    const t = clamp((ly - 31.0) / (146.0 - 31.0), 0, 1.12);
    return lerp(eyeY, crownY, t);
  };

  const zScaleFront = clamp(m.headHalfFrontZMm / 74.5, 0.78, 1.28);
  const zScaleBack = clamp(m.headHalfBackZMm / 76.5, 0.78, 1.28);

  const mapLocalPoint = (pos: Vec3): Vec3 => {
    const wx = m.headCenterXMm + pos[0] * canonScaleX;
    let wy = mapLocalY(pos[1]);
    const zScale = pos[2] >= 0 ? zScaleFront : zScaleBack;
    let wz = m.headCenterZMm + pos[2] * zScale;

    // Smoothly tuck bottom neck root inside bodySkin neck collar (eliminates horizontal neck seam!)
    if (wy < m.neckYMm + 14) {
      const tuck = smoothstep(m.neckYMm + 14, m.neckYMm - 14, wy);
      const nx = m.headCenterXMm + (wx - m.headCenterXMm) * lerp(1.0, 0.88, tuck);
      wz = lerp(wz, m.neckZCenterMm + (wz - m.neckZCenterMm) * 0.78, tuck);
      wy = wy - tuck * 2.0;
      return [nx, wy, wz];
    }
    return [wx, wy, wz];
  };

  // Color palette in linear space derived directly from captured reference colors
  const skinBaseLin = hexLin(pal.skin, [0.85, 0.62, 0.50]);
  const blushLin = hexLin(pal.blush, [0.82, 0.40, 0.34]);
  const lipLin = hexLin(pal.lip, [0.74, 0.34, 0.30]);
  const irisLin = hexLin(pal.iris, [0.42, 0.24, 0.08]);
  const hairLin = hexLin(pal.hair, [0.14, 0.12, 0.24]);
  const whiteLin: RgbLin = [0.99, 0.98, 0.96];
  const inkDarkLin: RgbLin = hexLin('#241418', [0.02, 0.01, 0.012]);

  const colorMap: Record<HeadColorTag, RgbLin> = {
    skinHighlight: mixRgb(skinBaseLin, whiteLin, 0.30),
    skinLit: mixRgb(skinBaseLin, whiteLin, 0.14),
    skinBase: skinBaseLin,
    skinWarm: mixRgb(skinBaseLin, blushLin, 0.11),
    skinBlush: mixRgb(skinBaseLin, blushLin, 0.32),
    skinShade: mixRgb(skinBaseLin, [0.36, 0.18, 0.16], 0.16),
    skinDeepShadow: mixRgb(skinBaseLin, [0.24, 0.10, 0.10], 0.30),
    brow: mixRgb(hairLin, inkDarkLin, 0.45),
    inkDark: inkDarkLin,
    scleraLit: hexLin('#fbf8f4', [0.96, 0.94, 0.91]),
    scleraShade: hexLin('#d0c4d4', [0.62, 0.56, 0.67]),
    scleraDeep: hexLin('#a89eb4', [0.38, 0.34, 0.45]),
    pupil: hexLin('#160a06', [0.01, 0.004, 0.002]),
    irisTopDark: mixRgb(irisLin, inkDarkLin, 0.70),
    irisOuter: mixRgb(irisLin, inkDarkLin, 0.32),
    irisMid: irisLin,
    irisBright: mixRgb(irisLin, [1.0, 0.72, 0.22], 0.48),
    irisGlow: mixRgb(irisLin, [1.0, 0.88, 0.36], 0.72),
    catchlight: [1.0, 0.995, 0.985],
    lipUpper: mixRgb(skinBaseLin, lipLin, 0.42),
    lipLower: mixRgb(skinBaseLin, lipLin, 0.22),
    oralDark: hexLin('#56181c', [0.09, 0.012, 0.015]),
    oralMid: hexLin('#7c2428', [0.20, 0.025, 0.028]),
    tongue: hexLin('#a8464c', [0.38, 0.075, 0.085]),
    teethLit: hexLin('#f7f3ee', [0.93, 0.90, 0.86]),
  };

  const SKIN_TAGS = new Set<HeadColorTag>([
    'skinHighlight',
    'skinLit',
    'skinBase',
    'skinWarm',
    'skinBlush',
    'skinShade',
    'skinDeepShadow',
  ]);

  const cheekY = lerp(m.eyeYMm, m.mouthYMm, 0.62);
  const foreheadY = lerp(m.eyeYMm, m.crownYMm, 0.44);
  const underChinY = m.chinYMm - 6.0;

  // Continuous airbrush skin shading & orbital/under-chin AO on skin vertices
  const evalHeadVertexColorAO = (
    wx: number,
    wy: number,
    wz: number,
    tag: HeadColorTag,
  ): { col: RgbLin; ao: number } => {
    if (!SKIN_TAGS.has(tag)) {
      return { col: colorMap[tag], ao: 1.0 };
    }

    const ax = Math.abs(wx - m.headCenterXMm);
    const relZ = wz - m.headCenterZMm;
    let col = mixRgb(colorMap[tag], skinBaseLin, relZ > 10 ? 0.56 : 0.68);
    let ao = 1.0;

    if (relZ > 10 && wy > m.chinYMm - 6) {
      const cheekBlush = Math.exp(
        -(Math.pow((ax - m.eyeOffXMm * 1.04) / 22.0, 2) + Math.pow((wy - cheekY) / 16.0, 2)),
      );
      const noseTipBlush = Math.exp(
        -(Math.pow(ax / 11.0, 2) + Math.pow((wy - m.noseYMm) / 11.0, 2)),
      );
      const foreheadGlow =
        Math.exp(-(Math.pow(ax / 40.0, 2) + Math.pow((wy - foreheadY) / 28.0, 2))) *
        smoothstep(30, 56, relZ);
      const chinGlow =
        Math.exp(-(Math.pow(ax / 16.0, 2) + Math.pow((wy - (m.chinYMm + 10)) / 12.0, 2))) *
        smoothstep(28, 48, relZ);

      col = mixRgb(col, blushLin, clamp01(cheekBlush * 0.24 + noseTipBlush * 0.14));
      col = mixRgb(col, colorMap.skinLit, clamp01(foreheadGlow * 0.22 + chinGlow * 0.16));

      const orbitAO = Math.exp(
        -(Math.pow((ax - m.eyeOffXMm) / 18.0, 2) + Math.pow((wy - m.eyeYMm) / 13.0, 2)),
      );
      const underNoseAO = Math.exp(
        -(Math.pow(ax / 12.0, 2) + Math.pow((wy - (m.noseYMm - 8)) / 6.5, 2)),
      );
      ao *= 1.0 - orbitAO * 0.06 - underNoseAO * 0.07;
    }

    const underChinAO =
      Math.exp(-(Math.pow(ax / 30.0, 2) + Math.pow((wy - underChinY) / 18.0, 2))) *
      smoothstep(-10, 34, relZ);
    ao *= 1.0 - underChinAO * 0.14;

    if (ax > m.headRxMm * 0.86 && wy > m.chinYMm + 18 && wy < m.eyeYMm + 14) {
      col = mixRgb(col, blushLin, 0.08);
    }
    if (relZ < -10) {
      col = mixRgb(col, colorMap.skinShade, 0.07);
    }

    return { col, ao: clamp(ao, 0.72, 1.0) };
  };

  const triCount = allHeadTris.length;
  const vCount = triCount * 3;
  const positions = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const aBodyRig = new Float32Array(vCount * 4);
  const aFingerRig = new Float32Array(vCount * 4);
  const aFaceMouthRig = new Float32Array(vCount * 4);
  const aFaceEyeRig = new Float32Array(vCount * 4);
  const indices = new Uint32Array(vCount);

  let vi = 0;
  const pushHeadVertex = (pLocal: Vec3, w: HeadRigMeta, tag: HeadColorTag) => {
    const [wx, wy, wz] = mapLocalPoint(pLocal);
    const { col, ao } = evalHeadVertexColorAO(wx, wy, wz, tag);
    const v3 = vi * 3;
    const v4 = vi * 4;
    positions[v3] = wx;
    positions[v3 + 1] = wy;
    positions[v3 + 2] = wz;
    colors[v3] = col[0];
    colors[v3 + 1] = col[1];
    colors[v3 + 2] = col[2];

    const ew = clamp01(w.eyelidWeight ?? 0);
    aBodyRig[v4] = 0;
    aBodyRig[v4 + 1] = 0;
    aBodyRig[v4 + 2] = 0;
    aBodyRig[v4 + 3] = 0;

    aFingerRig[v4] = 0;
    aFingerRig[v4 + 1] = 0;
    aFingerRig[v4 + 2] = 0;
    aFingerRig[v4 + 3] = w.eyeGazeWeight ?? 0;

    aFaceMouthRig[v4] = w.jawWeight ?? 0;
    aFaceMouthRig[v4 + 1] = w.upperLipWeight ?? 0;
    aFaceMouthRig[v4 + 2] = w.lowerLipWeight ?? 0;
    aFaceMouthRig[v4 + 3] = w.mouthCornerSide ?? 0;

    aFaceEyeRig[v4] = w.mouthCavityDepth ?? 0;
    aFaceEyeRig[v4 + 1] = ew;
    aFaceEyeRig[v4 + 2] = ew * 0.25;
    aFaceEyeRig[v4 + 3] = ao;

    indices[vi] = vi;
    vi++;
  };

  for (let i = 0; i < triCount; i++) {
    const tr = allHeadTris[i];
    pushHeadVertex(tr.a, tr.wa, tr.tag);
    pushHeadVertex(tr.b, tr.wb, tr.tag);
    pushHeadVertex(tr.c, tr.wc, tr.tag);
  }

  const normals = computeWeldedNormals(positions, indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aBodyRig', new THREE.BufferAttribute(aBodyRig, 4));
  geometry.setAttribute('aFingerRig', new THREE.BufferAttribute(aFingerRig, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.BufferAttribute(aFaceMouthRig, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.BufferAttribute(aFaceEyeRig, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Exact cranial surface Z-envelope grid baked directly from actual 3D skull vertices
  const ENV_N = 28;
  const envMinX = m.headCenterXMm - m.headRxMm * 1.18;
  const envMaxX = m.headCenterXMm + m.headRxMm * 1.18;
  const envMinY = m.chinYMm - 6;
  const envMaxY = m.crownYMm + 10;
  const envFront = new Float32Array(ENV_N * ENV_N).fill(-1e9);
  const envBack = new Float32Array(ENV_N * ENV_N).fill(1e9);

  for (let i = 0; i < positions.length; i += 3) {
    const px = positions[i];
    const py = positions[i + 1];
    const pz = positions[i + 2];
    if (py < envMinY || py > envMaxY) continue;
    const fx = clamp01((px - envMinX) / (envMaxX - envMinX)) * (ENV_N - 1);
    const fy = clamp01((py - envMinY) / (envMaxY - envMinY)) * (ENV_N - 1);
    const ix = Math.round(fx);
    const iy = Math.round(fy);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = clamp(ix + dx, 0, ENV_N - 1);
        const cy = clamp(iy + dy, 0, ENV_N - 1);
        const idx = cy * ENV_N + cx;
        if (pz > envFront[idx]) envFront[idx] = pz;
        if (pz < envBack[idx]) envBack[idx] = pz;
      }
    }
  }

  const skullMidY = (m.chinYMm + m.crownYMm) * 0.5 + 8;
  const skullRy = Math.max(60, (m.crownYMm - m.chinYMm) * 0.54);
  const skullRx = Math.max(58, m.headRxMm * 1.08);

  const evalSkullFallbackFrontZ = (xMm: number, yMm: number): number => {
    const nx = clamp((xMm - m.headCenterXMm) / skullRx, -1, 1);
    const ny = clamp((yMm - skullMidY) / skullRy, -1, 1);
    const r = clamp01(Math.hypot(nx, ny));
    return m.headCenterZMm + Math.cos(r * Math.PI * 0.5) * Math.max(54, m.headHalfFrontZMm * 0.96);
  };

  const evalSkullFallbackBackZ = (xMm: number, yMm: number): number => {
    const nx = clamp((xMm - m.headCenterXMm) / skullRx, -1, 1);
    const ny = clamp((yMm - skullMidY) / skullRy, -1, 1);
    const r = clamp01(Math.hypot(nx, ny));
    return m.headCenterZMm - Math.cos(r * Math.PI * 0.5) * Math.max(62, m.headHalfBackZMm * 1.02);
  };

  const evalSkullFrontZ = (xMm: number, yMm: number): number => {
    const fallbackZ = evalSkullFallbackFrontZ(xMm, yMm);

    const fx = clamp01((xMm - envMinX) / (envMaxX - envMinX)) * (ENV_N - 1);
    const fy = clamp01((yMm - envMinY) / (envMaxY - envMinY)) * (ENV_N - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(ENV_N - 1, x0 + 1);
    const y1 = Math.min(ENV_N - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const s00 = envFront[y0 * ENV_N + x0];
    const s10 = envFront[y0 * ENV_N + x1];
    const s01 = envFront[y1 * ENV_N + x0];
    const s11 = envFront[y1 * ENV_N + x1];
    const maxSample = Math.max(s00, s10, s01, s11);
    if (maxSample < -1e8) return fallbackZ;
    const v00 = s00 > -1e8 ? s00 : fallbackZ;
    const v10 = s10 > -1e8 ? s10 : fallbackZ;
    const v01 = s01 > -1e8 ? s01 : fallbackZ;
    const v11 = s11 > -1e8 ? s11 : fallbackZ;
    const bilinear = lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
    return Math.max(fallbackZ, bilinear, maxSample - 1.5);
  };

  const evalSkullBackZ = (xMm: number, yMm: number): number => {
    const fallbackZ = evalSkullFallbackBackZ(xMm, yMm);

    const fx = clamp01((xMm - envMinX) / (envMaxX - envMinX)) * (ENV_N - 1);
    const fy = clamp01((yMm - envMinY) / (envMaxY - envMinY)) * (ENV_N - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(ENV_N - 1, x0 + 1);
    const y1 = Math.min(ENV_N - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const s00 = envBack[y0 * ENV_N + x0];
    const s10 = envBack[y0 * ENV_N + x1];
    const s01 = envBack[y1 * ENV_N + x0];
    const s11 = envBack[y1 * ENV_N + x1];
    const minSample = Math.min(s00, s10, s01, s11);
    if (minSample > 1e8) return fallbackZ;
    const v00 = s00 < 1e8 ? s00 : fallbackZ;
    const v10 = s10 < 1e8 ? s10 : fallbackZ;
    const v01 = s01 < 1e8 ? s01 : fallbackZ;
    const v11 = s11 < 1e8 ? s11 : fallbackZ;
    const bilinear = lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
    return Math.min(fallbackZ, bilinear, minSample + 1.5);
  };

  return {
    geometry,
    openEdges: 0,
    evalSkullFrontZ,
    evalSkullBackZ,
  };
}
