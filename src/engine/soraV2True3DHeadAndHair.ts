import {
  SORA_P3D_HAIR_BACK_POLY_MM,
  SORA_P3D_HEAD_SIDE_HAIR_Z_MM,
  SORA_P3D_METRICS_MM,
} from './soraPintura3DExtractedData';
import { SORA_P3D_PALETTE } from './soraPintura3DLandmarker';

/**
 * SORA V2 (DO ZERO) — CONSTRUTOR 3D VERDADEIRO DA CABEÇA, ROSTO ANIME SUAVE,
 * OLHOS ÂMBAR AMENDOADOS CÔNCAVOS, SORRISO DELICADO, ORELHAS, PESCOÇO SOLDADO
 * E CABELO BOB EM CAMADAS DE ALTA DENSIDADE (32 CURVAS AZIMUTAIS + 32 MECHAS VOLUMÉTRICAS)
 *
 * 100% independente (ZERO importação de `genshin*`, ZERO cópia de base pronta, ZERO UV-sphere,
 * ZERO anéis trigonométricos empilhados, ZERO balão 2D).
 */

export type Vec3 = [number, number, number];
export type RgbLin = [number, number, number];

export const SORA_V2_NECK_WELD_Y_MM = 1392.0;

export interface SoraV2VertexRigMeta {
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  eyeGazeWeight?: number;
  /** True for crisp eyes/irises/lashes/brows/lips that distant airbrush mist must never blur */
  preserveCrispColor?: boolean;
  /** True for hair nape/tips that sway gently during walk */
  hairTipWeight?: number;
}

export interface SoraV2RawTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  ma: SoraV2VertexRigMeta;
  mb: SoraV2VertexRigMeta;
  mc: SoraV2VertexRigMeta;
  colorLin: RgbLin;
  /** 0=face, 1=eye/iris/lash, 2=cranium, 3=ear, 4=neck, 5=oral, 6=hair */
  zone: number;
  noRemesh?: boolean;
  isInkAccent?: boolean;
}

interface Pt3 {
  p: Vec3;
  m: SoraV2VertexRigMeta;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function srgbToLin(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function hexToLinRgb(hex: string): RgbLin {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [
    srgbToLin(((n >> 16) & 255) / 255),
    srgbToLin(((n >> 8) & 255) / 255),
    srgbToLin((n & 255) / 255),
  ];
}

function mixCol(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function triNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  return vNorm(vCross(vSub(b, a), vSub(c, a)));
}

function mkPt(x: number, y: number, z: number, m: SoraV2VertexRigMeta = {}): Pt3 {
  return { p: [x, y, z], m };
}

function mergeMeta(a: SoraV2VertexRigMeta, b: SoraV2VertexRigMeta, t = 0.5): SoraV2VertexRigMeta {
  return {
    jawWeight: lerp(a.jawWeight ?? 0, b.jawWeight ?? 0, t),
    upperLipWeight: lerp(a.upperLipWeight ?? 0, b.upperLipWeight ?? 0, t),
    lowerLipWeight: lerp(a.lowerLipWeight ?? 0, b.lowerLipWeight ?? 0, t),
    mouthCornerSide: a.mouthCornerSide || b.mouthCornerSide || 0,
    mouthCavityDepth: lerp(a.mouthCavityDepth ?? 0, b.mouthCavityDepth ?? 0, t),
    eyelidWeight: lerp(a.eyelidWeight ?? 0, b.eyelidWeight ?? 0, t),
    eyeGazeWeight: lerp(a.eyeGazeWeight ?? 0, b.eyeGazeWeight ?? 0, t),
    preserveCrispColor: Boolean(a.preserveCrispColor || b.preserveCrispColor),
    hairTipWeight: lerp(a.hairTipWeight ?? 0, b.hairTipWeight ?? 0, t),
  };
}

// ============================================================================
// 1. SORA V2 DEDICATED PALETTE (CALIBRATED TO SORA HD HEADSHEET)
// ============================================================================

const PAL = {
  skinLit: hexToLinRgb(SORA_P3D_PALETTE.skinLit),
  skinBase: hexToLinRgb(SORA_P3D_PALETTE.skinBase),
  skinWarm: hexToLinRgb('#fbdcc8'),
  skinShade: hexToLinRgb(SORA_P3D_PALETTE.skinShade),
  skinUnderChin: hexToLinRgb('#dfb099'),
  skullSide: hexToLinRgb('#f7d3be'),
  skullBack: hexToLinRgb('#eec5ad'),
  earLit: hexToLinRgb('#fbdcc8'),
  earConcha: hexToLinRgb('#e2b19a'),
  earDeep: hexToLinRgb('#cc947d'),
  socketDark: hexToLinRgb('#c6927f'),
  scleraLit: hexToLinRgb('#ffffff'),
  scleraShade: hexToLinRgb('#e0e5f2'),
  scleraDeep: hexToLinRgb('#c8d0e3'),
  irisTopUmber: hexToLinRgb('#4f2c12'),
  irisOuterAmber: hexToLinRgb('#965214'),
  irisMidAmber: hexToLinRgb(SORA_P3D_PALETTE.irisAmberMid),
  irisGoldBright: hexToLinRgb(SORA_P3D_PALETTE.irisGoldBright),
  irisLowerGlow: hexToLinRgb('#fff6b3'),
  pupilDark: hexToLinRgb('#22141a'),
  catchlight: hexToLinRgb('#ffffff'),
  lashInk: hexToLinRgb('#1d1522'),
  browInk: hexToLinRgb('#2e2540'),
  lidCrease: hexToLinRgb('#8d6054'),
  lipSoft: hexToLinRgb('#f3bfb2'),
  lipSeam: hexToLinRgb('#8b5349'),
  oralDark: hexToLinRgb('#49171f'),
  oralMid: hexToLinRgb('#702731'),
  tongue: hexToLinRgb('#c05865'),
  teeth: hexToLinRgb('#fffaf4'),
  hairBase: hexToLinRgb('#4c477c'),
  hairShade: hexToLinRgb('#373361'),
  hairDeep: hexToLinRgb('#252246'),
  hairHighlight: hexToLinRgb('#b9b1ee'),
  hairLining: hexToLinRgb('#1e1a36'),
};

// Precomputed 16-spoke unit circle directions for sculpted anime iris (zero trig loops!)
const IRIS_SPOKES_16: ReadonlyArray<readonly [number, number]> = [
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

// Precomputed 32-azimuth smooth bob profile directions (silky rounded anime bob, zero octagons!)
const BOB_AZ_32: ReadonlyArray<readonly [number, number]> = [
  [0.0, 1.0],
  [0.1951, 0.9808],
  [0.3827, 0.9239],
  [0.5556, 0.8315],
  [0.7071, 0.7071],
  [0.8315, 0.5556],
  [0.9239, 0.3827],
  [0.9808, 0.1951],
  [1.0, 0.0],
  [0.9808, -0.1951],
  [0.9239, -0.3827],
  [0.8315, -0.5556],
  [0.7071, -0.7071],
  [0.5556, -0.8315],
  [0.3827, -0.9239],
  [0.1951, -0.9808],
  [0.0, -1.0],
  [-0.1951, -0.9808],
  [-0.3827, -0.9239],
  [-0.5556, -0.8315],
  [-0.7071, -0.7071],
  [-0.8315, -0.5556],
  [-0.9239, -0.3827],
  [-0.9808, -0.1951],
  [-1.0, 0.0],
  [-0.9808, 0.1951],
  [-0.9239, 0.3827],
  [-0.8315, 0.5556],
  [-0.7071, 0.7071],
  [-0.5556, 0.8315],
  [-0.3827, 0.9239],
  [-0.1951, 0.9808],
];

// ============================================================================
// 2. SHARED 16-VERTEX NECK WELD COLLAR (0.00 mm EXACT MATCH WITH TORSO)
// ============================================================================

export function getSoraV2NeckWeldRing16(): Vec3[] {
  const y = SORA_V2_NECK_WELD_Y_MM;
  // Slender anatomical anime female neck matching Sora Sheet 1 & Sheet 2
  const halfCoords: ReadonlyArray<readonly [number, number]> = [
    [0.0, 32.0],
    [13.4, 30.0],
    [24.6, 23.0],
    [31.4, 12.2],
    [33.5, 0.5],
    [31.2, -11.5],
    [24.0, -21.5],
    [13.0, -27.5],
    [0.0, -29.5],
  ];

  const out: Vec3[] = [];
  for (let i = 0; i < halfCoords.length; i++) {
    out.push([halfCoords[i][0], y, halfCoords[i][1]]);
  }
  for (let i = halfCoords.length - 2; i >= 1; i--) {
    out.push([-halfCoords[i][0], y, halfCoords[i][1]]);
  }
  return out;
}

// ============================================================================
// 3. ANATOMICAL FACET BUILDER + SMOOTH ADAPTIVE PN-HERMITE REMESHING
// ============================================================================

function createFacetCollector() {
  const tris: SoraV2RawTri[] = [];

  const emitTri = (
    A: Pt3,
    B: Pt3,
    C: Pt3,
    colorLin: RgbLin,
    zone: number,
    outHint: Vec3,
    opts?: { noRemesh?: boolean; isInkAccent?: boolean },
  ) => {
    const n = triNormal(A.p, B.p, C.p);
    const dot = n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2];
    const pB = dot < 0 ? C : B;
    const pC = dot < 0 ? B : C;
    tris.push({
      a: [A.p[0], A.p[1], A.p[2]],
      b: [pB.p[0], pB.p[1], pB.p[2]],
      c: [pC.p[0], pC.p[1], pC.p[2]],
      ma: { ...A.m },
      mb: { ...pB.m },
      mc: { ...pC.m },
      colorLin,
      zone,
      noRemesh: opts?.noRemesh,
      isInkAccent: opts?.isInkAccent,
    });
  };

  const emitQuad = (
    A: Pt3,
    B: Pt3,
    C: Pt3,
    D: Pt3,
    color1: RgbLin,
    color2: RgbLin,
    zone: number,
    outHint: Vec3,
    opts?: { noRemesh?: boolean; isInkAccent?: boolean; altDiag?: boolean },
  ) => {
    if (opts?.altDiag) {
      emitTri(A, B, D, color1, zone, outHint, opts);
      emitTri(B, C, D, color2, zone, outHint, opts);
    } else {
      emitTri(A, B, C, color1, zone, outHint, opts);
      emitTri(A, C, D, color2, zone, outHint, opts);
    }
  };

  return { tris, emitTri, emitQuad };
}

interface AdaptiveVert {
  p: Vec3;
  m: SoraV2VertexRigMeta;
  zone: number;
  pinned: boolean;
}

interface AdaptiveTri {
  a: number;
  b: number;
  c: number;
  colorLin: RgbLin;
  zone: number;
}

function targetHeadEdgeMm(v: AdaptiveVert): number {
  if (v.zone === 3) return 5.8; // sculpted ears
  if (v.zone === 2) return v.p[2] < -10 || v.p[1] > 1650 ? 13.0 : 9.2; // smooth cranium
  if (v.zone === 4) return 8.8; // slender neck
  if (v.zone === 5) return 4.6; // oral cavity
  if ((v.m.upperLipWeight ?? 0) > 0.25 || (v.m.lowerLipWeight ?? 0) > 0.25) return 3.6;
  if ((v.m.eyelidWeight ?? 0) > 0.25) return 3.8;
  // Smooth porcelain cheeks, jaw, forehead & nose!
  if (v.p[2] > 28 && v.p[1] > 1440 && v.p[1] < 1630) return 5.4;
  return 6.8;
}

function refineHeadShellPN(rawTris: SoraV2RawTri[], passes = 3): SoraV2RawTri[] {
  if (rawTris.length === 0) return [];

  const verts: AdaptiveVert[] = [];
  let tris: AdaptiveTri[] = [];
  const vertMap = new Map<string, number>();

  const getVert = (p: Vec3, m: SoraV2VertexRigMeta, zone: number): number => {
    const slitTag = m.mouthCornerSide
      ? 0
      : (m.upperLipWeight ?? 0) > 0.85 && (m.lowerLipWeight ?? 0) < 0.1
        ? 1
        : (m.lowerLipWeight ?? 0) > 0.85 && (m.upperLipWeight ?? 0) < 0.1
          ? 2
          : 0;
    const key = `${slitTag}:${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
    const hit = vertMap.get(key);
    if (hit !== undefined) {
      verts[hit].m = mergeMeta(verts[hit].m, m, 0.5);
      return hit;
    }
    const isNeckCollar = Math.abs(p[1] - SORA_V2_NECK_WELD_Y_MM) < 1.2;
    const isDetailPin =
      isNeckCollar ||
      zone === 3 ||
      zone === 5 ||
      Boolean(m.preserveCrispColor) ||
      Boolean(m.mouthCornerSide) ||
      (m.eyelidWeight ?? 0) > 0.22 ||
      (m.upperLipWeight ?? 0) > 0.22 ||
      (m.lowerLipWeight ?? 0) > 0.22 ||
      (Math.abs(p[0]) < 12 && p[1] > 1502 && p[1] < 1532 && p[2] > 66);

    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      m: { ...m },
      zone,
      pinned: isDetailPin,
    });
    vertMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < rawTris.length; i++) {
    const t = rawTris[i];
    const ia = getVert(t.a, t.ma, t.zone);
    const ib = getVert(t.b, t.mb, t.zone);
    const ic = getVert(t.c, t.mc, t.zone);
    if (ia === ib || ib === ic || ic === ia) continue;
    tris.push({ a: ia, b: ib, c: ic, colorLin: t.colorLin, zone: t.zone });
  }

  for (let pass = 0; pass < passes; pass++) {
    const vNormAcc: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const pa = verts[t.a].p;
      const pb = verts[t.b].p;
      const pc = verts[t.c].p;
      const fn = vCross(vSub(pb, pa), vSub(pc, pa));
      for (const id of [t.a, t.b, t.c]) {
        vNormAcc[id][0] += fn[0];
        vNormAcc[id][1] += fn[1];
        vNormAcc[id][2] += fn[2];
      }
    }
    const vNormals: Vec3[] = vNormAcc.map((n) => vNorm(n));

    const edgeMid = new Map<string, number>();
    const eKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);

    const getMid = (u: number, v: number): number => {
      const k = eKey(u, v);
      const ex = edgeMid.get(k);
      if (ex !== undefined) return ex;

      const vu = verts[u];
      const vv = verts[v];
      const dx = vv.p[0] - vu.p[0];
      const dy = vv.p[1] - vu.p[1];
      const dz = vv.p[2] - vu.p[2];

      let mx = (vu.p[0] + vv.p[0]) * 0.5;
      let my = (vu.p[1] + vv.p[1]) * 0.5;
      let mz = (vu.p[2] + vv.p[2]) * 0.5;

      if (!vu.pinned || !vv.pinned) {
        const nu = vNormals[u];
        const nv = vNormals[v];
        const dotU = dx * nu[0] + dy * nu[1] + dz * nu[2];
        const dotV = -(dx * nv[0] + dy * nv[1] + dz * nv[2]);
        const curveScale = vu.zone === 2 ? 0.16 : 0.13;
        const bx = (-dotU * nu[0] - dotV * nv[0]) * curveScale;
        const by = (-dotU * nu[1] - dotV * nv[1]) * curveScale;
        const bz = (-dotU * nu[2] - dotV * nv[2]) * curveScale;
        const bLen = Math.hypot(bx, by, bz);
        const maxB = Math.hypot(dx, dy, dz) * 0.14;
        const s = bLen > maxB && bLen > 1e-6 ? maxB / bLen : 1;
        mx += bx * s;
        my += by * s;
        mz += bz * s;
      }

      const id = verts.length;
      verts.push({
        p: [mx, my, mz],
        m: mergeMeta(vu.m, vv.m, 0.5),
        zone: vu.zone,
        pinned: vu.pinned && vv.pinned,
      });
      edgeMid.set(k, id);
      return id;
    };

    const nextTris: AdaptiveTri[] = [];
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const va = verts[t.a];
      const vb = verts[t.b];
      const vc = verts[t.c];

      const lab = Math.hypot(vb.p[0] - va.p[0], vb.p[1] - va.p[1], vb.p[2] - va.p[2]);
      const lbc = Math.hypot(vc.p[0] - vb.p[0], vc.p[1] - vb.p[1], vc.p[2] - vb.p[2]);
      const lca = Math.hypot(va.p[0] - vc.p[0], va.p[1] - vc.p[1], va.p[2] - vc.p[2]);

      const tAb = (targetHeadEdgeMm(va) + targetHeadEdgeMm(vb)) * 0.5;
      const tBc = (targetHeadEdgeMm(vb) + targetHeadEdgeMm(vc)) * 0.5;
      const tCa = (targetHeadEdgeMm(vc) + targetHeadEdgeMm(va)) * 0.5;

      const sAb = lab > tAb * 1.16;
      const sBc = lbc > tBc * 1.16;
      const sCa = lca > tCa * 1.16;
      const count = (sAb ? 1 : 0) + (sBc ? 1 : 0) + (sCa ? 1 : 0);

      if (count === 0) {
        nextTris.push(t);
      } else if (count === 3) {
        const mab = getMid(t.a, t.b);
        const mbc = getMid(t.b, t.c);
        const mca = getMid(t.c, t.a);
        nextTris.push(
          { a: t.a, b: mab, c: mca, colorLin: t.colorLin, zone: t.zone },
          { a: mab, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
          { a: mca, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          { a: mab, b: mbc, c: mca, colorLin: t.colorLin, zone: t.zone },
        );
      } else if (count === 2) {
        if (!sAb) {
          const mbc = getMid(t.b, t.c);
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: mca, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mbc, c: mca, colorLin: t.colorLin, zone: t.zone },
          );
        } else if (!sBc) {
          const mab = getMid(t.a, t.b);
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: t.a, b: mab, c: mca, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.c, c: mca, colorLin: t.colorLin, zone: t.zone },
          );
        } else {
          const mab = getMid(t.a, t.b);
          const mbc = getMid(t.b, t.c);
          nextTris.push(
            { a: mab, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mab, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        }
      } else {
        if (sAb) {
          const mab = getMid(t.a, t.b);
          nextTris.push(
            { a: t.a, b: mab, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        } else if (sBc) {
          const mbc = getMid(t.b, t.c);
          nextTris.push(
            { a: t.a, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        } else {
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: t.a, b: t.b, c: mca, colorLin: t.colorLin, zone: t.zone },
            { a: mca, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        }
      }
    }
    tris = nextTris;

    // Two gentle tangential fairing iterations per pass for silky porcelain anime cheeks & jaw!
    for (let fIter = 0; fIter < 2; fIter++) {
      const nbrSum: Vec3[] = verts.map(() => [0, 0, 0]);
      const nbrCnt = new Int32Array(verts.length);
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const ids = [t.a, t.b, t.c];
        for (let k = 0; k < 3; k++) {
          const u = ids[k];
          const v = ids[(k + 1) % 3];
          nbrSum[u][0] += verts[v].p[0];
          nbrSum[u][1] += verts[v].p[1];
          nbrSum[u][2] += verts[v].p[2];
          nbrCnt[u]++;
          nbrSum[v][0] += verts[u].p[0];
          nbrSum[v][1] += verts[u].p[1];
          nbrSum[v][2] += verts[u].p[2];
          nbrCnt[v]++;
        }
      }
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        if (v.pinned || nbrCnt[i] < 3) continue;
        const ax = nbrSum[i][0] / nbrCnt[i];
        const ay = nbrSum[i][1] / nbrCnt[i];
        const az = nbrSum[i][2] / nbrCnt[i];
        const w = v.zone === 2 ? 0.36 : 0.28;
        const keepMidline = Math.abs(v.p[0]) < 0.4;
        v.p[0] = keepMidline ? 0 : lerp(v.p[0], ax, w);
        v.p[1] = lerp(v.p[1], ay, w);
        v.p[2] = lerp(v.p[2], az, w);
      }
    }
  }

  return tris.map((t) => ({
    a: [verts[t.a].p[0], verts[t.a].p[1], verts[t.a].p[2]],
    b: [verts[t.b].p[0], verts[t.b].p[1], verts[t.b].p[2]],
    c: [verts[t.c].p[0], verts[t.c].p[1], verts[t.c].p[2]],
    ma: { ...verts[t.a].m },
    mb: { ...verts[t.b].m },
    mc: { ...verts[t.c].m },
    colorLin: t.colorLin,
    zone: t.zone,
  }));
}

// ============================================================================
// 4. TRUE 3D SCULPTED ANIME HEAD, CALM ALMOND AMBER EYES, GENTLE SMILE & EARS
// ============================================================================

export function buildSoraV2True3DHead(): {
  headTris: SoraV2RawTri[];
} {
  const { eyeYMm, eyeOffXMm, chinYMm, crownYMm } = SORA_P3D_METRICS_MM;
  // Slightly softer, youthful anime vertical proportions calibrated directly to Sora Sheet 2!
  const chinY = chinYMm + 6.5; // 1450 mm (eliminates overly long chin seen in audit!)
  const mouthY = 1483.0;
  const noseTipY = 1514.0;
  const eyeY = eyeYMm - 2.0; // 1545.7 mm
  const exC = eyeOffXMm - 4.0; // 44.5 mm eye center (closer, softer anime balance)

  const skinCol = createFacetCollector();
  const detailCol = createFacetCollector();
  const neckRing16 = getSoraV2NeckWeldRing16();

  for (const sgn of [1, -1] as const) {
    const sx = (x: number) => sgn * x;

    // ── A. UNIFORM PORCELAIN ANIME FACE PLANES (NO FLAT PINK TRIANGLE PATCHES!) ──
    const mCrown = mkPt(0, crownYMm, 4);
    const mHairline = mkPt(0, 1654, 62);
    const mForeMid = mkPt(0, 1608, 72.5);
    const mGlabella = mkPt(0, eyeY + 21, 72.0);
    const mNoseBridge = mkPt(0, eyeY, 70.5);
    const mNoseTip = mkPt(0, noseTipY, 79.5);
    const mNoseBase = mkPt(0, noseTipY - 7.5, 72.5);
    const mPhiltrum = mkPt(0, mouthY + 11.0, 70.5);
    const mUpperLipTop = mkPt(0, mouthY + 4.8, 71.2, { upperLipWeight: 0.72 });
    const mUpperLipSeam = mkPt(0, mouthY + 0.3, 69.8, { upperLipWeight: 1.0 });
    const mLowerLipSeam = mkPt(0, mouthY - 0.3, 69.5, { lowerLipWeight: 1.0, jawWeight: 0.55 });
    const mLowerLipBot = mkPt(0, mouthY - 5.5, 70.2, { lowerLipWeight: 0.75, jawWeight: 0.65 });
    const mMentolabial = mkPt(0, chinY + 16.0, 67.2, { jawWeight: 0.8 });
    const mChinFront = mkPt(0, chinY + 2.5, 64.5, { jawWeight: 1.0 });
    const mChinUnder = mkPt(0, chinY - 4.0, 48.0, { jawWeight: 0.85 });
    const mThroat = mkPt(0, 1433.0, 32.0, { jawWeight: 0.2 });

    // Inner-face vertical line
    const fCrownIn = mkPt(sx(33), 1712, 14);
    const fHairIn = mkPt(sx(35), 1648, 57);
    const fForeIn = mkPt(sx(28), 1604, 68);
    const fBrowIn = mkPt(sx(22), eyeY + 21, 69.0);
    const fNoseSideHi = mkPt(sx(12.0), eyeY - 1, 67.2);
    const fNoseWing = mkPt(sx(11.0), noseTipY - 4.0, 71.0);
    const fCheekIn = mkPt(sx(22), mouthY + 17.5, 67.8);
    const fLipCupid = mkPt(sx(7.0), mouthY + 4.5, 70.4, { upperLipWeight: 0.65 });
    const fLipUpMid = mkPt(sx(8.2), mouthY + 0.6, 69.0, { upperLipWeight: 0.92 });
    const fLipLoMid = mkPt(sx(8.2), mouthY + 0.0, 68.7, { lowerLipWeight: 0.92, jawWeight: 0.52 });
    const fLipLoBot = mkPt(sx(7.5), mouthY - 5.2, 69.2, { lowerLipWeight: 0.68, jawWeight: 0.62 });
    // Gentle upturned anime smile corners (`+2.2 mm` higher than center seam!)
    const fMouthCorner = mkPt(sx(15.2), mouthY + 2.2, 65.5, {
      mouthCornerSide: sgn,
      upperLipWeight: 0.45,
      lowerLipWeight: 0.45,
      jawWeight: 0.35,
    });
    const fChinSide = mkPt(sx(22.5), chinY + 8.5, 60.5, { jawWeight: 0.92 });
    const fJawUnderIn = mkPt(sx(21.0), chinY - 1.0, 44.5, { jawWeight: 0.72 });

    // Calm Almond Anime Eye Socket Rim (wider & gently hooded at top so iris NEVER looks bug-eyed!)
    const eyeRimIn = mkPt(sx(exC - 21.0), eyeY - 2.0, 61.0, { eyelidWeight: 0.35 });
    const eyeRimUpIn = mkPt(sx(exC - 11.0), eyeY + 8.6, 63.0, { eyelidWeight: 0.85 });
    const eyeRimUpMid = mkPt(sx(exC + 2.0), eyeY + 10.6, 61.5, { eyelidWeight: 1.0 });
    const eyeRimUpOut = mkPt(sx(exC + 15.0), eyeY + 7.4, 56.2, { eyelidWeight: 0.78 });
    const eyeRimOut = mkPt(sx(exC + 22.0), eyeY - 1.2, 49.5, { eyelidWeight: 0.3 });
    const eyeRimLoOut = mkPt(sx(exC + 13.0), eyeY - 9.2, 55.2, { eyelidWeight: 0.25 });
    const eyeRimLoMid = mkPt(sx(exC + 0.0), eyeY - 10.2, 59.5, { eyelidWeight: 0.2 });
    const eyeRimLoIn = mkPt(sx(exC - 12.5), eyeY - 8.4, 60.8, { eyelidWeight: 0.2 });

    const recess = (pt: Pt3, dz = -11.5, shrink = 0.12): Pt3 =>
      mkPt(
        lerp(pt.p[0], sx(exC), shrink),
        lerp(pt.p[1], eyeY, shrink),
        pt.p[2] + dz,
        { eyelidWeight: (pt.m.eyelidWeight ?? 0) * 0.4, preserveCrispColor: true },
      );

    const eyeRimLoop = [
      eyeRimIn, eyeRimUpIn, eyeRimUpMid, eyeRimUpOut,
      eyeRimOut, eyeRimLoOut, eyeRimLoMid, eyeRimLoIn,
    ];
    const eyeDeepLoop = eyeRimLoop.map((p) => recess(p, -11.5, 0.14));

    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      const p0 = eyeRimLoop[k];
      const p1 = eyeRimLoop[kn];
      const d0 = eyeDeepLoop[k];
      const d1 = eyeDeepLoop[kn];
      const midX = (p0.p[0] + p1.p[0]) * 0.5;
      const midY = (p0.p[1] + p1.p[1]) * 0.5;
      skinCol.emitQuad(p0, p1, d1, d0, PAL.socketDark, PAL.socketDark, 0, [sx(exC) - midX, eyeY - midY, 8]);
    }

    // Softer, fuller anime cheekbones & youthful rounded jawline (matching Sora Sheet 2!)
    const fBrowMid = mkPt(sx(exC + 2.0), eyeY + 23.0, 63.5);
    const fBrowOut = mkPt(sx(exC + 24.0), eyeY + 16.5, 48.0);
    const fForeOut = mkPt(sx(66), 1608, 47.0);
    const fHairOut = mkPt(sx(70), 1648, 33.0);
    const fTemple = mkPt(sx(78.5), eyeY + 10.0, 23.0);
    const fZygoma = mkPt(sx(74.5), 1521.0, 40.5);
    const fCheekMid = mkPt(sx(50.5), 1515.0, 60.5);
    const fCheekLow = mkPt(sx(52.5), 1488.0, 51.5, { jawWeight: 0.25 });
    const fJawMid = mkPt(sx(44.5), chinY + 19.5, 46.5, { jawWeight: 0.65 });
    const fJawAngle = mkPt(sx(64.5), 1490.0, 16.0, { jawWeight: 0.45 });
    const fJawUnderMid = mkPt(sx(46.0), chinY + 12.5, 22.0, { jawWeight: 0.45 });

    // Full rounded anime cranium
    const cCrownSide = mkPt(sx(64), 1696, -8);
    const cParietalFront = mkPt(sx(81), 1640, 2);
    const cParietalMid = mkPt(sx(83), 1605, -24);
    const cEarFront = mkPt(sx(77.5), 1542, 4.0);
    const cEarBack = mkPt(sx(76.0), 1534, -22.0);
    const cMastoid = mkPt(sx(63.0), 1488, -24.0);
    const cOccipTopMid = mkPt(0, 1702, -54);
    const cOccipTopSide = mkPt(sx(50), 1682, -54);
    const cOccipHighMid = mkPt(0, 1635, -90);
    const cOccipHighSide = mkPt(sx(58), 1622, -76);
    const cOccipMid = mkPt(0, 1558, -96);
    const cOccipSide = mkPt(sx(56), 1552, -78);
    const cSubOccipMid = mkPt(0, 1486, -70);
    const cSubOccipSide = mkPt(sx(43), 1484, -56);
    const cNapeMid = mkPt(0, 1442, -36);
    const cNapeSide = mkPt(sx(28), 1440, -28);

    // Mid-neck station
    const nMid0 = mkPt(0, 1413, 30.0);
    const nMid1 = mkPt(sx(14.5), 1413, 27.2);
    const nMid2 = mkPt(sx(27.0), 1413, 14.2);
    const nMid3 = mkPt(sx(30.5), 1413, -2.5);
    const nMid4 = mkPt(sx(25.0), 1413, -19.5);
    const nMid5 = mkPt(0, 1413, -28.5);

    const getWeldPt = (halfIdx: number): Pt3 => {
      const ringIdx = sgn === 1 ? halfIdx : (16 - halfIdx) % 16;
      const p = neckRing16[ringIdx];
      return mkPt(p[0], p[1], p[2]);
    };
    const w0 = getWeldPt(0), w1 = getWeldPt(1), w2 = getWeldPt(2);
    const w3 = getWeldPt(3), w4 = getWeldPt(4), w5 = getWeldPt(5);
    const w6 = getWeldPt(6), w7 = getWeldPt(7), w8 = getWeldPt(8);

    const outFront: Vec3 = [sx(0.25), 0.1, 1.0];
    const outSide: Vec3 = [sx(1.0), 0.05, 0.25];
    const outTop: Vec3 = [sx(0.3), 1.0, 0.1];
    const outBack: Vec3 = [sx(0.35), 0.05, -1.0];
    const outDown: Vec3 = [sx(0.25), -0.9, 0.2];

    // Emit unified clean skin base across face (soft peach blush is applied smoothly per vertex later!)
    skinCol.emitQuad(mCrown, fCrownIn, fHairIn, mHairline, PAL.skinBase, PAL.skinBase, 2, outTop);
    skinCol.emitQuad(mHairline, fHairIn, fForeIn, mForeMid, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(mForeMid, fForeIn, fBrowIn, mGlabella, PAL.skinBase, PAL.skinBase, 0, outFront);

    skinCol.emitQuad(fCrownIn, cCrownSide, fHairOut, fHairIn, PAL.skinBase, PAL.skinBase, 2, outTop);
    skinCol.emitQuad(fHairIn, fHairOut, fForeOut, fForeIn, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fForeIn, fForeOut, fBrowMid, fBrowIn, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fForeOut, fTemple, fBrowOut, fBrowMid, PAL.skinBase, PAL.skinWarm, 0, outSide);

    // Orbital brow arch
    skinCol.emitQuad(fBrowIn, fBrowMid, eyeRimUpMid, eyeRimUpIn, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitTri(fBrowIn, eyeRimUpIn, eyeRimIn, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fBrowMid, fBrowOut, eyeRimUpOut, eyeRimUpMid, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitTri(fBrowOut, eyeRimOut, eyeRimUpOut, PAL.skinBase, 0, outSide);
    skinCol.emitQuad(fBrowOut, fTemple, fZygoma, eyeRimOut, PAL.skinBase, PAL.skinWarm, 0, outSide);

    // Delicate 3D anime nose
    skinCol.emitQuad(mGlabella, fBrowIn, fNoseSideHi, mNoseBridge, PAL.skinLit, PAL.skinBase, 0, outFront);
    skinCol.emitTri(fBrowIn, eyeRimIn, fNoseSideHi, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(mNoseBridge, fNoseSideHi, fNoseWing, mNoseTip, PAL.skinLit, PAL.skinBase, 0, outFront);
    skinCol.emitTri(mNoseTip, fNoseWing, mNoseBase, PAL.skinWarm, 0, outDown);
    skinCol.emitQuad(mNoseBase, fNoseWing, fCheekIn, mPhiltrum, PAL.skinBase, PAL.skinBase, 0, outFront);

    // Smooth seamless cheeks (same base skin color — zero flat pink triangle patches!)
    skinCol.emitTri(fNoseSideHi, eyeRimIn, eyeRimLoIn, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fNoseSideHi, eyeRimLoIn, fCheekIn, fNoseWing, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(eyeRimLoIn, eyeRimLoMid, fCheekMid, fCheekIn, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(eyeRimLoMid, eyeRimLoOut, fZygoma, fCheekMid, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitTri(eyeRimLoOut, eyeRimOut, fZygoma, PAL.skinBase, 0, outSide);

    // Subtle soft anime lips & rounded chin
    skinCol.emitQuad(mPhiltrum, fCheekIn, fLipCupid, mUpperLipTop, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(mUpperLipTop, fLipCupid, fLipUpMid, mUpperLipSeam, PAL.lipSoft, PAL.lipSoft, 0, outFront);
    skinCol.emitTri(fLipCupid, fMouthCorner, fLipUpMid, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fCheekIn, fCheekMid, fCheekLow, fMouthCorner, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitTri(fCheekIn, fMouthCorner, fLipCupid, PAL.skinBase, 0, outFront);

    skinCol.emitQuad(mLowerLipSeam, fLipLoMid, fLipLoBot, mLowerLipBot, PAL.lipSoft, PAL.lipSoft, 0, outFront);
    skinCol.emitTri(fLipLoMid, fMouthCorner, fLipLoBot, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(mLowerLipBot, fLipLoBot, fChinSide, mMentolabial, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitTri(fLipLoBot, fMouthCorner, fChinSide, PAL.skinBase, 0, outFront);
    skinCol.emitTri(mMentolabial, fChinSide, mChinFront, PAL.skinBase, 0, outFront);

    // Jawline & submental underside
    skinCol.emitQuad(fMouthCorner, fCheekLow, fJawMid, fChinSide, PAL.skinBase, PAL.skinBase, 0, outFront);
    skinCol.emitQuad(fCheekMid, fZygoma, fJawAngle, fCheekLow, PAL.skinBase, PAL.skinWarm, 0, outSide);
    skinCol.emitQuad(fCheekLow, fJawAngle, fJawUnderMid, fJawMid, PAL.skinWarm, PAL.skinShade, 0, outSide);

    skinCol.emitQuad(mChinFront, fChinSide, fJawUnderIn, mChinUnder, PAL.skinUnderChin, PAL.skinUnderChin, 0, outDown);
    skinCol.emitQuad(fChinSide, fJawMid, fJawUnderMid, fJawUnderIn, PAL.skinUnderChin, PAL.skinUnderChin, 0, outDown);
    skinCol.emitQuad(mChinUnder, fJawUnderIn, nMid1, mThroat, PAL.skinUnderChin, PAL.skinShade, 4, outDown);
    skinCol.emitQuad(fJawUnderIn, fJawUnderMid, nMid2, nMid1, PAL.skinUnderChin, PAL.skinShade, 4, outDown);
    skinCol.emitQuad(fJawUnderMid, fJawAngle, cMastoid, nMid3, PAL.skinShade, PAL.skinShade, 4, outSide);
    skinCol.emitTri(fJawUnderMid, nMid3, nMid2, PAL.skinShade, 4, outSide);

    // Complete 3D Oval Cranium
    skinCol.emitQuad(cCrownSide, cParietalFront, fTemple, fHairOut, PAL.skullSide, PAL.skullSide, 2, outSide);
    skinCol.emitTri(fHairOut, fTemple, fForeOut, PAL.skinBase, 2, outSide);
    skinCol.emitQuad(fTemple, cParietalFront, cEarFront, fZygoma, PAL.skullSide, PAL.skullSide, 2, outSide);
    skinCol.emitTri(fZygoma, cEarFront, fJawAngle, PAL.skullSide, 2, outSide);
    skinCol.emitQuad(cEarFront, cEarBack, cMastoid, fJawAngle, PAL.skullSide, PAL.skullBack, 2, outSide);

    skinCol.emitQuad(mCrown, cOccipTopMid, cOccipTopSide, fCrownIn, PAL.skullSide, PAL.skullBack, 2, outTop);
    skinCol.emitQuad(fCrownIn, cOccipTopSide, cParietalMid, cCrownSide, PAL.skullSide, PAL.skullBack, 2, outTop);
    skinCol.emitQuad(cCrownSide, cParietalMid, cEarBack, cParietalFront, PAL.skullSide, PAL.skullBack, 2, outSide);
    skinCol.emitTri(cParietalFront, cEarBack, cEarFront, PAL.skullSide, 2, outSide);

    skinCol.emitQuad(cOccipTopMid, cOccipHighMid, cOccipHighSide, cOccipTopSide, PAL.skullBack, PAL.skullBack, 2, outBack);
    skinCol.emitTri(cOccipTopSide, cOccipHighSide, cParietalMid, PAL.skullBack, 2, outBack);
    skinCol.emitQuad(cOccipHighMid, cOccipMid, cOccipSide, cOccipHighSide, PAL.skullBack, PAL.skullBack, 2, outBack);
    skinCol.emitQuad(cOccipHighSide, cOccipSide, cEarBack, cParietalMid, PAL.skullBack, PAL.skullBack, 2, outBack);
    skinCol.emitQuad(cOccipMid, cSubOccipMid, cSubOccipSide, cOccipSide, PAL.skullBack, PAL.skinShade, 2, outBack);
    skinCol.emitQuad(cOccipSide, cSubOccipSide, cMastoid, cEarBack, PAL.skullBack, PAL.skinShade, 2, outBack);
    skinCol.emitQuad(cSubOccipMid, cNapeMid, cNapeSide, cSubOccipSide, PAL.skinShade, PAL.skinShade, 4, outBack);
    skinCol.emitQuad(cSubOccipSide, cNapeSide, nMid4, cMastoid, PAL.skinShade, PAL.skinShade, 4, outBack);
    skinCol.emitTri(cMastoid, nMid4, nMid3, PAL.skinShade, 4, outSide);

    // Slender Neck -> Exact 16-Point Weld Collar
    skinCol.emitTri(mThroat, nMid1, nMid0, PAL.skinBase, 4, outFront);
    skinCol.emitQuad(nMid0, nMid1, w1, w0, PAL.skinBase, PAL.skinBase, 4, outFront);
    skinCol.emitQuad(nMid1, nMid2, w3, w2, PAL.skinBase, PAL.skinWarm, 4, outFront);
    skinCol.emitTri(nMid1, w2, w1, PAL.skinBase, 4, outFront);
    skinCol.emitQuad(nMid2, nMid3, w4, w3, PAL.skinWarm, PAL.skinShade, 4, outSide);
    skinCol.emitQuad(nMid3, nMid4, w6, w5, PAL.skinShade, PAL.skinShade, 4, outSide);
    skinCol.emitTri(nMid3, w5, w4, PAL.skinShade, 4, outSide);
    skinCol.emitQuad(nMid4, nMid5, w8, w7, PAL.skinShade, PAL.skinShade, 4, outBack);
    skinCol.emitTri(nMid4, w7, w6, PAL.skinShade, 4, outBack);
    skinCol.emitQuad(cNapeMid, cNapeSide, nMid4, nMid5, PAL.skinShade, PAL.skinShade, 4, outBack);

    // ── B. TRUE 3D INTERNAL ORAL CAVITY, UPPER TEETH & TONGUE ──
    const oralBackMid = mkPt(0, mouthY, 45.0, { mouthCavityDepth: 1.0, jawWeight: 0.35, preserveCrispColor: true });
    const oralBackUp = mkPt(0, mouthY + 6.0, 49.0, { mouthCavityDepth: 1.0, preserveCrispColor: true });
    const oralBackLo = mkPt(0, mouthY - 6.0, 49.0, { mouthCavityDepth: 1.0, jawWeight: 0.75, preserveCrispColor: true });
    const oralSide = mkPt(sx(13.5), mouthY + 1.0, 53.0, { mouthCavityDepth: 0.85, mouthCornerSide: sgn, preserveCrispColor: true });
    const teethMid = mkPt(0, mouthY + 1.2, 64.5, { preserveCrispColor: true });
    const teethSide = mkPt(sx(10.0), mouthY + 1.2, 61.5, { preserveCrispColor: true });
    const teethTopMid = mkPt(0, mouthY + 5.0, 65.5, { preserveCrispColor: true });
    const teethTopSide = mkPt(sx(10.0), mouthY + 4.8, 62.5, { preserveCrispColor: true });
    const tongueMid = mkPt(0, mouthY - 3.5, 59.0, { jawWeight: 0.72, preserveCrispColor: true });
    const tongueSide = mkPt(sx(9.0), mouthY - 3.5, 56.5, { jawWeight: 0.72, preserveCrispColor: true });

    const inOral: Vec3 = [sx(-0.2), 0, 1.0];
    detailCol.emitQuad(mUpperLipSeam, fLipUpMid, oralSide, oralBackUp, PAL.oralMid, PAL.oralDark, 5, inOral, { noRemesh: true });
    detailCol.emitTri(fLipUpMid, fMouthCorner, oralSide, PAL.oralMid, 5, inOral, { noRemesh: true });
    detailCol.emitQuad(mLowerLipSeam, oralBackLo, oralSide, fLipLoMid, PAL.oralMid, PAL.oralDark, 5, inOral, { noRemesh: true });
    detailCol.emitTri(fLipLoMid, oralSide, fMouthCorner, PAL.oralMid, 5, inOral, { noRemesh: true });
    detailCol.emitTri(oralBackUp, oralSide, oralBackMid, PAL.oralDark, 5, inOral, { noRemesh: true });
    detailCol.emitTri(oralBackMid, oralSide, oralBackLo, PAL.oralDark, 5, inOral, { noRemesh: true });
    detailCol.emitQuad(teethTopMid, teethTopSide, teethSide, teethMid, PAL.teeth, PAL.teeth, 5, outFront, { noRemesh: true });
    detailCol.emitQuad(tongueMid, tongueSide, oralSide, oralBackLo, PAL.tongue, PAL.tongue, 5, [0, 1, 0.5], { noRemesh: true });

    // ── C. TRUE 3D SCULPTED ANIME EAR ──
    const earAttachTop = mkPt(sx(77.0), 1562, -6.5);
    const earAttachMid = mkPt(sx(76.5), 1538, -4.5);
    const earAttachBot = mkPt(sx(75.0), 1515, -6.0);
    const earHelixTop = mkPt(sx(87.0), 1566, -15.0);
    const earHelixMid = mkPt(sx(88.0), 1543, -18.5);
    const earHelixLow = mkPt(sx(84.0), 1521, -14.5);
    const earLobe = mkPt(sx(79.5), 1510, -8.5);
    const earConcha = mkPt(sx(79.0), 1538, -10.5);
    const earBackMid = mkPt(sx(78.5), 1540, -21.0);

    const outEarFront: Vec3 = [sx(0.75), 0.1, 0.65];
    const outEarBack: Vec3 = [sx(0.35), 0, -1.0];
    skinCol.emitQuad(earAttachTop, earHelixTop, earConcha, earAttachMid, PAL.earLit, PAL.earConcha, 3, outEarFront);
    skinCol.emitTri(earHelixTop, earHelixMid, earConcha, PAL.earConcha, 3, outEarFront);
    skinCol.emitTri(earHelixMid, earHelixLow, earConcha, PAL.earDeep, 3, outEarFront);
    skinCol.emitQuad(earConcha, earHelixLow, earLobe, earAttachBot, PAL.earConcha, PAL.earLit, 3, outEarFront);
    skinCol.emitTri(earAttachMid, earConcha, earAttachBot, PAL.earDeep, 3, outEarFront);
    skinCol.emitQuad(earHelixTop, earAttachTop, earBackMid, earHelixMid, PAL.earConcha, PAL.earConcha, 3, outEarBack);
    skinCol.emitQuad(earHelixMid, earBackMid, earAttachBot, earHelixLow, PAL.earConcha, PAL.earLit, 3, outEarBack);
    skinCol.emitTri(earHelixLow, earAttachBot, earLobe, PAL.earLit, 3, outEarBack);

    // ── D. CALM ALMOND ANIME EYES (LARGE AMBER IRIS TUCKED UNDER BOLD UPPER LASH!) ──
    const eyeCx = sx(exC + 0.5);
    const eyeCy = eyeY + 0.2;
    const eyeCz = 42.0;
    const eyeRx = 22.0;
    const eyeRy = 14.5;
    const eyeRz = 19.2;

    const evalCornea = (u: number, v: number, zPush = 0): Pt3 => {
      const r2 = clamp(u * u + v * v, 0, 0.96);
      const zCurve = Math.pow(1 - r2, 0.54);
      return mkPt(
        eyeCx + u * eyeRx,
        eyeCy + v * eyeRy,
        eyeCz + zCurve * eyeRz + zPush,
        { eyeGazeWeight: r2 < 0.55 ? 1.0 : 0.0, preserveCrispColor: true },
      );
    };

    // Large, luminous Sora amber iris (`r = 0.72` fills top-to-bottom under upper lash -> calm & expressive!)
    const ringScales: ReadonlyArray<{ r: number; colTop: RgbLin; colBot: RgbLin; zAdd: number }> = [
      { r: 0.19, colTop: PAL.pupilDark, colBot: PAL.pupilDark, zAdd: 0.45 },
      { r: 0.40, colTop: PAL.irisTopUmber, colBot: PAL.irisLowerGlow, zAdd: 0.35 },
      { r: 0.58, colTop: PAL.irisTopUmber, colBot: PAL.irisGoldBright, zAdd: 0.22 },
      { r: 0.73, colTop: PAL.irisTopUmber, colBot: PAL.irisOuterAmber, zAdd: 0.12 },
      { r: 0.86, colTop: PAL.scleraShade, colBot: PAL.scleraLit, zAdd: -0.1 },
      { r: 0.98, colTop: PAL.scleraDeep, colBot: PAL.scleraShade, zAdd: -0.5 },
    ];

    const eyeCenterPt = evalCornea(0, 0.04, 0.52);
    const spokeRings: Pt3[][] = ringScales.map((rs, ri) =>
      IRIS_SPOKES_16.map(([cu, cv]) => {
        // Classic anime iris aspect: wide & tall enough to tuck gracefully beneath upper eyelash!
        const horizScale = ri <= 3 ? 0.68 : 1.0;
        const vertScale = ri <= 3 ? 1.02 : 1.0;
        const u = cu * rs.r * horizScale;
        const v = cv * rs.r * vertScale + (ri <= 3 ? 0.04 : 0);
        return evalCornea(u, v, rs.zAdd);
      }),
    );

    const eyeOut: Vec3 = [sx(0.18), 0, 1.0];
    const nSpokes = IRIS_SPOKES_16.length;
    for (let k = 0; k < nSpokes; k++) {
      const kn = (k + 1) % nSpokes;
      detailCol.emitTri(eyeCenterPt, spokeRings[0][k], spokeRings[0][kn], PAL.pupilDark, 1, eyeOut, { noRemesh: true });
    }
    for (let ri = 0; ri < ringScales.length - 1; ri++) {
      const inner = spokeRings[ri];
      const outer = spokeRings[ri + 1];
      const spec = ringScales[ri + 1];
      for (let k = 0; k < nSpokes; k++) {
        const kn = (k + 1) % nSpokes;
        const midV = (IRIS_SPOKES_16[k][1] + IRIS_SPOKES_16[kn][1]) * 0.5;
        const topFactor = clamp01(0.5 + 0.55 * midV);
        // Strong anime upper-lid cast shadow across top half of iris, glowing gold crescent at bottom!
        const bandCol = mixCol(spec.colBot, spec.colTop, Math.pow(topFactor, 0.72));
        detailCol.emitQuad(inner[k], outer[k], outer[kn], inner[kn], bandCol, bandCol, 1, eyeOut, { noRemesh: true });
      }
    }

    // Twin crisp anime specular catchlights (big upper-left highlight + delicate lower-right sparkle)
    const emitCatchlight = (cu: number, cv: number, ru: number, rv: number) => {
      const pT = evalCornea(cu, cv + rv, 0.95);
      const pR = evalCornea(cu + ru, cv, 0.95);
      const pB = evalCornea(cu, cv - rv, 0.95);
      const pL = evalCornea(cu - ru, cv, 0.95);
      detailCol.emitQuad(pT, pR, pB, pL, PAL.catchlight, PAL.catchlight, 1, eyeOut, { noRemesh: true });
    };
    emitCatchlight(-0.20 * sgn, 0.28, 0.135, 0.16);
    emitCatchlight(0.18 * sgn, -0.26, 0.065, 0.08);

    // Bold Curved Anime Upper Eyelash Arch (hoods upper iris smoothly + crisp outer cat-wing!)
    const lashBase: Pt3[] = [
      mkPt(sx(exC - 21.5), eyeY - 1.5, 62.2, { eyelidWeight: 0.4, preserveCrispColor: true }),
      mkPt(sx(exC - 11.5), eyeY + 8.0, 64.4, { eyelidWeight: 0.88, preserveCrispColor: true }),
      mkPt(sx(exC + 2.0), eyeY + 10.0, 63.0, { eyelidWeight: 1.0, preserveCrispColor: true }),
      mkPt(sx(exC + 15.5), eyeY + 7.2, 57.6, { eyelidWeight: 0.82, preserveCrispColor: true }),
      mkPt(sx(exC + 23.8), eyeY - 0.8, 50.5, { eyelidWeight: 0.45, preserveCrispColor: true }),
    ];
    const lashTop: Pt3[] = [
      mkPt(sx(exC - 20.5), eyeY + 1.5, 62.8, { eyelidWeight: 0.4, preserveCrispColor: true }),
      mkPt(sx(exC - 11.0), eyeY + 12.2, 64.9, { eyelidWeight: 0.88, preserveCrispColor: true }),
      mkPt(sx(exC + 2.5), eyeY + 14.5, 63.3, { eyelidWeight: 1.0, preserveCrispColor: true }),
      mkPt(sx(exC + 17.0), eyeY + 11.5, 57.6, { eyelidWeight: 0.82, preserveCrispColor: true }),
      mkPt(sx(exC + 27.5), eyeY + 3.0, 49.0, { eyelidWeight: 0.45, preserveCrispColor: true }),
    ];
    for (let k = 0; k < lashBase.length - 1; k++) {
      detailCol.emitQuad(
        lashBase[k], lashBase[k + 1], lashTop[k + 1], lashTop[k],
        PAL.lashInk, PAL.lashInk, 1, eyeOut,
        { noRemesh: true, isInkAccent: true },
      );
    }

    // Subtle double-eyelid fold line & delicate lower lash accent
    const creaseA = mkPt(sx(exC - 12.0), eyeY + 14.2, 64.6, { eyelidWeight: 0.6, preserveCrispColor: true });
    const creaseB = mkPt(sx(exC + 2.5), eyeY + 17.2, 63.0, { eyelidWeight: 0.7, preserveCrispColor: true });
    const creaseC = mkPt(sx(exC + 16.5), eyeY + 13.5, 57.2, { eyelidWeight: 0.55, preserveCrispColor: true });
    const creaseA2 = mkPt(creaseA.p[0], creaseA.p[1] + 1.2, creaseA.p[2] + 0.15, creaseA.m);
    const creaseB2 = mkPt(creaseB.p[0], creaseB.p[1] + 1.3, creaseB.p[2] + 0.15, creaseB.m);
    const creaseC2 = mkPt(creaseC.p[0], creaseC.p[1] + 1.1, creaseC.p[2] + 0.15, creaseC.m);
    detailCol.emitQuad(creaseA, creaseB, creaseB2, creaseA2, PAL.lidCrease, PAL.lidCrease, 1, eyeOut, { noRemesh: true });
    detailCol.emitQuad(creaseB, creaseC, creaseC2, creaseB2, PAL.lidCrease, PAL.lidCrease, 1, eyeOut, { noRemesh: true });

    const loLashA = mkPt(sx(exC - 5.0), eyeY - 10.4, 60.8, { preserveCrispColor: true });
    const loLashB = mkPt(sx(exC + 11.5), eyeY - 9.4, 56.6, { preserveCrispColor: true });
    const loLashA2 = mkPt(loLashA.p[0], loLashA.p[1] - 1.3, loLashA.p[2] - 0.1, loLashA.m);
    const loLashB2 = mkPt(loLashB.p[0], loLashB.p[1] - 1.3, loLashB.p[2] - 0.1, loLashB.m);
    detailCol.emitQuad(loLashA, loLashB, loLashB2, loLashA2, PAL.lidCrease, PAL.lashInk, 1, eyeOut, { noRemesh: true });

    // Gentle Sculpted Anime Eyebrows (soft indigo-brown arch matching Sora Sheet 2)
    const browBot: Pt3[] = [
      mkPt(sx(exC - 17.5), eyeY + 20.5, 69.2, { preserveCrispColor: true }),
      mkPt(sx(exC - 1.5), eyeY + 24.2, 65.2, { preserveCrispColor: true }),
      mkPt(sx(exC + 14.0), eyeY + 23.0, 57.5, { preserveCrispColor: true }),
      mkPt(sx(exC + 24.5), eyeY + 18.2, 48.2, { preserveCrispColor: true }),
    ];
    const browTop: Pt3[] = [
      mkPt(sx(exC - 17.0), eyeY + 23.0, 69.5, { preserveCrispColor: true }),
      mkPt(sx(exC - 1.0), eyeY + 26.8, 65.4, { preserveCrispColor: true }),
      mkPt(sx(exC + 14.5), eyeY + 25.2, 57.6, { preserveCrispColor: true }),
      mkPt(sx(exC + 25.5), eyeY + 19.6, 48.0, { preserveCrispColor: true }),
    ];
    for (let k = 0; k < browBot.length - 1; k++) {
      detailCol.emitQuad(browBot[k], browBot[k + 1], browTop[k + 1], browTop[k], PAL.browInk, PAL.browInk, 1, eyeOut, {
        noRemesh: true,
        isInkAccent: true,
      });
    }

    // Delicate Upturned Anime Smile Line (thin, warm, natural smile matching Sheet 2!)
    const s0 = mkPt(0, mouthY + 0.1, 70.6, { upperLipWeight: 0.9, preserveCrispColor: true });
    const s1 = mkPt(sx(7.8), mouthY + 0.6, 69.7, { upperLipWeight: 0.85, preserveCrispColor: true });
    const s2 = mkPt(sx(14.8), mouthY + 2.3, 66.2, { mouthCornerSide: sgn, preserveCrispColor: true });
    const s0b = mkPt(0, mouthY - 0.9, 70.5, { lowerLipWeight: 0.9, jawWeight: 0.5, preserveCrispColor: true });
    const s1b = mkPt(sx(7.8), mouthY - 0.3, 69.6, { lowerLipWeight: 0.85, jawWeight: 0.45, preserveCrispColor: true });
    detailCol.emitQuad(s0, s1, s1b, s0b, PAL.lipSeam, PAL.lipSeam, 1, outFront, { noRemesh: true, isInkAccent: true });
    detailCol.emitTri(s1, s2, s1b, PAL.lipSeam, 1, outFront, { noRemesh: true, isInkAccent: true });
  }

  // 3-pass smooth adaptive PN-Hermite subdivision for silky anime skin!
  const refinedSkin = refineHeadShellPN(skinCol.tris, 3);

  return {
    headTris: [...refinedSkin, ...detailCol.tris],
  };
}

// ============================================================================
// 5. HIGH-RES SILKY 3D LAYERED INDIGO-PURPLE BOB HAIR (32 AZIMUTHS + 32 LOCKS)
// ============================================================================

function sampleHeadSideHairZ(yMm: number): { zFront: number; zBack: number } {
  const tbl = SORA_P3D_HEAD_SIDE_HAIR_Z_MM;
  if (yMm <= tbl[0][0]) return { zFront: tbl[0][1], zBack: tbl[0][2] };
  if (yMm >= tbl[tbl.length - 1][0]) return { zFront: tbl[tbl.length - 1][1], zBack: tbl[tbl.length - 1][2] };
  let i = 0;
  while (i < tbl.length - 2 && tbl[i + 1][0] < yMm) i++;
  const a = tbl[i];
  const b = tbl[i + 1];
  const t = clamp01((yMm - a[0]) / Math.max(1e-5, b[0] - a[0]));
  return {
    zFront: lerp(a[1], b[1], t),
    zBack: lerp(a[2], b[2], t),
  };
}

/**
 * Evaluates Sora's signature smooth indigo-purple bob hair color with the curved
 * lavender-lilac anime halo highlight across crown/mid-upper bob (Sheet 2!).
 */
function evalSoraBobHairColor(xMm: number, yMm: number, zMm: number): RgbLin {
  const isBack = zMm < -10;
  const baseGrad = mixCol(PAL.hairDeep, PAL.hairBase, clamp01((yMm - 1420) / 185));
  const haloY = 1638 + Math.sin(xMm * 0.055) * 9.5 + (isBack ? 6.0 : -4.0);
  const dHalo = (yMm - haloY) / 19.0;
  // Crisp anime halo sheen band (stronger near crown curve, softer at very tips)
  const halo = Math.exp(-dHalo * dHalo) * (0.52 + 0.22 * Math.cos(xMm * 0.14));
  const rootShade = 0.22 * clamp01((yMm - 1695) / 42);
  let c = mixCol(baseGrad, PAL.hairShade, rootShade);
  c = mixCol(c, PAL.hairHighlight, clamp01(halo * 0.68));
  return c;
}

/**
 * Smooth Catmull-Rom subdivision of a control-point hair lock spine so EVERY lock bends
 * in silky, organic anime curves (zero rigid 4-segment jagged strips!).
 */
function subdivideHairSpine(
  ctrl: ReadonlyArray<{ pos: Vec3; normal: Vec3; width: number; thick: number; tipWeight: number }>,
  subPerSeg = 2,
): Array<{ pos: Vec3; normal: Vec3; width: number; thick: number; tipWeight: number }> {
  if (ctrl.length < 3 || subPerSeg <= 1) return [...ctrl];
  const out: Array<{ pos: Vec3; normal: Vec3; width: number; thick: number; tipWeight: number }> = [];
  const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  };

  for (let i = 0; i < ctrl.length - 1; i++) {
    const c0 = ctrl[Math.max(0, i - 1)];
    const c1 = ctrl[i];
    const c2 = ctrl[i + 1];
    const c3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const steps = i === ctrl.length - 2 ? subPerSeg + 1 : subPerSeg;
    for (let s = 0; s < steps; s++) {
      const t = s / subPerSeg;
      out.push({
        pos: [
          catmull(c0.pos[0], c1.pos[0], c2.pos[0], c3.pos[0], t),
          catmull(c0.pos[1], c1.pos[1], c2.pos[1], c3.pos[1], t),
          catmull(c0.pos[2], c1.pos[2], c2.pos[2], c3.pos[2], t),
        ],
        normal: vNorm([
          lerp(c1.normal[0], c2.normal[0], t),
          lerp(c1.normal[1], c2.normal[1], t),
          lerp(c1.normal[2], c2.normal[2], t),
        ]),
        width: lerp(c1.width, c2.width, t),
        thick: lerp(c1.thick, c2.thick, t),
        tipWeight: lerp(c1.tipWeight, c2.tipWeight, t),
      });
    }
  }
  return out;
}

/**
 * Emits a silky, curved 6-point rounded-crest volumetric anime hair lock along a Catmull-Rom spine!
 * Renders smoothly from 0°, 45°, 90° and 180° with rich indigo-lavender crown sheen & dark inner lining!
 */
function emitVolumetricHairLock(
  collector: ReturnType<typeof createFacetCollector>,
  rawSpine: ReadonlyArray<{
    pos: Vec3;
    normal: Vec3;
    width: number;
    thick: number;
    tipWeight: number;
  }>,
  subPerSeg = 2,
) {
  if (rawSpine.length < 2) return;
  const spine = subdivideHairSpine(rawSpine, subPerSeg);

  const sections: Array<{
    outer: Pt3;
    midL: Pt3;
    midR: Pt3;
    left: Pt3;
    right: Pt3;
    inner: Pt3;
    col: RgbLin;
  }> = [];

  for (let i = 0; i < spine.length; i++) {
    const st = spine[i];
    const prev = spine[Math.max(0, i - 1)].pos;
    const next = spine[Math.min(spine.length - 1, i + 1)].pos;
    const tang = vNorm(vSub(next, prev));
    const nrm = vNorm(st.normal);
    let side = vCross(tang, nrm);
    if (Math.hypot(side[0], side[1], side[2]) < 1e-4) {
      side = vCross(tang, [0, 0, 1]);
    }
    side = vNorm(side);

    const hw = st.width * 0.5;
    const thOut = st.thick * 0.62;
    const thMid = st.thick * 0.42;
    const thIn = st.thick * 0.36;
    const m: SoraV2VertexRigMeta = { hairTipWeight: st.tipWeight };

    const outer = mkPt(st.pos[0] + nrm[0] * thOut, st.pos[1] + nrm[1] * thOut, st.pos[2] + nrm[2] * thOut, m);
    const midL = mkPt(st.pos[0] - side[0] * hw * 0.58 + nrm[0] * thMid, st.pos[1] - side[1] * hw * 0.58 + nrm[1] * thMid, st.pos[2] - side[2] * hw * 0.58 + nrm[2] * thMid, m);
    const midR = mkPt(st.pos[0] + side[0] * hw * 0.58 + nrm[0] * thMid, st.pos[1] + side[1] * hw * 0.58 + nrm[1] * thMid, st.pos[2] + side[2] * hw * 0.58 + nrm[2] * thMid, m);
    const left = mkPt(st.pos[0] - side[0] * hw, st.pos[1] - side[1] * hw, st.pos[2] - side[2] * hw, m);
    const right = mkPt(st.pos[0] + side[0] * hw, st.pos[1] + side[1] * hw, st.pos[2] + side[2] * hw, m);
    const inner = mkPt(st.pos[0] - nrm[0] * thIn, st.pos[1] - nrm[1] * thIn, st.pos[2] - nrm[2] * thIn, m);

    const col = evalSoraBobHairColor(st.pos[0], st.pos[1], st.pos[2]);
    sections.push({ outer, midL, midR, left, right, inner, col });
  }

  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    const nHint = spine[i].normal;
    const invHint: Vec3 = [-nHint[0], -nHint[1], -nHint[2]];

    // Rounded 4-strip outer surface for smooth silky hair speculars!
    collector.emitQuad(a.left, a.midL, b.midL, b.left, a.col, b.col, 6, nHint);
    collector.emitQuad(a.midL, a.outer, b.outer, b.midL, a.col, b.col, 6, nHint);
    collector.emitQuad(a.outer, a.midR, b.midR, b.outer, a.col, b.col, 6, nHint);
    collector.emitQuad(a.midR, a.right, b.right, b.midR, a.col, b.col, 6, nHint);
    // Dark inner lining underside
    collector.emitQuad(a.right, a.inner, b.inner, b.right, PAL.hairLining, PAL.hairLining, 6, invHint);
    collector.emitQuad(a.inner, a.left, b.left, b.inner, PAL.hairLining, PAL.hairLining, 6, invHint);
  }

  // Tapered anime feather tip
  const last = sections[sections.length - 1];
  const tipPos = spine[spine.length - 1].pos;
  const prevPos = spine[spine.length - 2].pos;
  const dir = vNorm(vSub(tipPos, prevPos));
  const tipPt = mkPt(
    tipPos[0] + dir[0] * 6.5,
    tipPos[1] + dir[1] * 6.5,
    tipPos[2] + dir[2] * 6.5,
    { hairTipWeight: spine[spine.length - 1].tipWeight },
  );
  const tipHint = spine[spine.length - 1].normal;
  const invTip: Vec3 = [-tipHint[0], -tipHint[1], -tipHint[2]];
  collector.emitTri(last.left, last.midL, tipPt, last.col, 6, tipHint);
  collector.emitTri(last.midL, last.outer, tipPt, last.col, 6, tipHint);
  collector.emitTri(last.outer, last.midR, tipPt, last.col, 6, tipHint);
  collector.emitTri(last.midR, last.right, tipPt, last.col, 6, tipHint);
  collector.emitTri(last.right, last.inner, tipPt, PAL.hairLining, 6, invTip);
  collector.emitTri(last.inner, last.left, tipPt, PAL.hairLining, 6, invTip);
}

export function buildSoraV2SculptedBobHair(): SoraV2RawTri[] {
  const hairCol = createFacetCollector();
  const crownApex = mkPt(0, 1738.0, -4.0);
  const liningApex = mkPt(0, 1726.0, -4.0);

  // 1. Silky 32-Azimuth × 10-Elevation Sculpted Bob Dome + Inner Lining
  // Wraps 100% smoothly over crown, temples, sides & occiput — ZERO bald temple gap in 3/4 view!
  const bandSpecs: ReadonlyArray<{ y: number; rxSide: number; zFrontBase: number; zBackScale: number; tipW: number }> = [
    { y: 1724, rxSide: 52, zFrontBase: 36, zBackScale: 0.56, tipW: 0.0 },
    { y: 1702, rxSide: 84, zFrontBase: 58, zBackScale: 0.78, tipW: 0.0 },
    { y: 1672, rxSide: 106, zFrontBase: 72, zBackScale: 0.92, tipW: 0.0 },
    { y: 1636, rxSide: 120, zFrontBase: 78, zBackScale: 1.0, tipW: 0.04 },
    { y: 1596, rxSide: 132, zFrontBase: 76, zBackScale: 1.04, tipW: 0.12 },
    { y: 1554, rxSide: 141, zFrontBase: 68, zBackScale: 1.04, tipW: 0.24 },
    { y: 1514, rxSide: 142, zFrontBase: 54, zBackScale: 0.98, tipW: 0.44 },
    { y: 1478, rxSide: 124, zFrontBase: 36, zBackScale: 0.88, tipW: 0.66 },
    { y: 1446, rxSide: 98, zFrontBase: 20, zBackScale: 0.76, tipW: 0.84 },
    { y: 1422, rxSide: 74, zFrontBase: 8, zBackScale: 0.64, tipW: 0.94 },
  ];

  const evalBobPoint = (bi: number, ai: number, insetMm = 0): Pt3 => {
    const bs = bandSpecs[bi];
    const [dx, dz] = BOB_AZ_32[ai];
    const sideProf = sampleHeadSideHairZ(bs.y);
    let y = bs.y;
    let radX = bs.rxSide - insetMm;
    let radZ =
      dz >= 0
        ? bs.zFrontBase - insetMm
        : Math.max(48, Math.abs(sideProf.zBack) * bs.zBackScale) - insetMm;

    // Only lift the pure front forehead window (`dz > 0.72`) so temples (`dz ∈ [0.25..0.72]`) stay 100% covered!
    if (dz > 0.72 && bi >= 3) {
      const liftT = clamp01((dz - 0.72) / 0.28);
      y = lerp(bs.y, 1630, liftT * (bi >= 4 ? 0.96 : 0.45));
      radX = lerp(radX, 76 - insetMm, liftT * 0.7);
      radZ = lerp(radZ, 74 - insetMm, liftT * 0.65);
    }

    // Gentle organic bob strand wave along lower hem
    const hemWave = bi >= 6 ? Math.sin(ai * 0.95) * 4.5 + Math.cos(ai * 1.9) * 2.2 : 0;
    return mkPt(dx * radX, y + hemWave, dz * radZ, { hairTipWeight: bs.tipW });
  };

  const outerBands: Pt3[][] = bandSpecs.map((_, bi) => BOB_AZ_32.map((__, ai) => evalBobPoint(bi, ai, 3.5)));
  const innerBands: Pt3[][] = bandSpecs.map((_, bi) => BOB_AZ_32.map((__, ai) => evalBobPoint(bi, ai, 13.0)));

  const nAz = BOB_AZ_32.length;
  for (let ai = 0; ai < nAz; ai++) {
    const an = (ai + 1) % nAz;
    const [dx, dz] = BOB_AZ_32[ai];
    const cCrown = evalSoraBobHairColor(outerBands[0][ai].p[0], outerBands[0][ai].p[1], outerBands[0][ai].p[2]);
    hairCol.emitTri(crownApex, outerBands[0][ai], outerBands[0][an], cCrown, 6, [dx * 0.4, 1, dz * 0.4]);
    hairCol.emitTri(liningApex, innerBands[0][an], innerBands[0][ai], PAL.hairLining, 6, [-dx * 0.4, -1, -dz * 0.4]);
  }

  for (let bi = 0; bi < bandSpecs.length - 1; bi++) {
    for (let ai = 0; ai < nAz; ai++) {
      const an = (ai + 1) % nAz;
      const [dx, dz] = BOB_AZ_32[ai];
      const dzMid = (dz + BOB_AZ_32[an][1]) * 0.5;
      // Skip ONLY the true front face opening (`dzMid > 0.76`) below forehead hairline (`bi >= 3`)!
      if (bi >= 3 && dzMid > 0.76) continue;
      const pA = outerBands[bi][ai];
      const pB = outerBands[bi + 1][ai];
      const cA = evalSoraBobHairColor(pA.p[0], pA.p[1], pA.p[2]);
      const cB = evalSoraBobHairColor(pB.p[0], pB.p[1], pB.p[2]);
      hairCol.emitQuad(
        pA, pB, outerBands[bi + 1][an], outerBands[bi][an],
        cA, cB, 6, [dx, 0.12, dz],
      );
      hairCol.emitQuad(
        innerBands[bi][an], innerBands[bi + 1][an], innerBands[bi + 1][ai], innerBands[bi][ai],
        PAL.hairLining, PAL.hairLining, 6, [-dx, -0.1, -dz],
      );
    }
  }

  // Close bottom bob edge cleanly between outer & inner shells
  const lastBi = bandSpecs.length - 1;
  for (let ai = 0; ai < nAz; ai++) {
    const an = (ai + 1) % nAz;
    const dzMid = (BOB_AZ_32[ai][1] + BOB_AZ_32[an][1]) * 0.5;
    if (dzMid > 0.76) continue;
    hairCol.emitQuad(
      outerBands[lastBi][ai], innerBands[lastBi][ai], innerBands[lastBi][an], outerBands[lastBi][an],
      PAL.hairDeep, PAL.hairLining, 6, [0, -1, 0],
    );
  }

  // 2. Layered Asymmetric Sora Bangs, Temple Bridges, Ear Sideburns & Flared Cheek Wings!
  // Every lock uses Catmull-Rom smooth subdivision (3x smoother, silky curves matching Sheet 2!)
  const frontAndSideLocks: ReadonlyArray<ReadonlyArray<[number, number, number, number, number]>> = [
    // Signature center-left sweeping bang (from slight right part curving gracefully between eyes!)
    [
      [14, 1705, 42, 34, 12],
      [8, 1660, 74, 32, 11],
      [0, 1612, 83, 25, 9],
      [-7, 1572, 81, 14, 6],
      [-11, 1554, 78, 5, 3],
    ],
    // Right-inner sweeping forehead bang (arches softly over right eyebrow)
    [
      [22, 1704, 38, 30, 11],
      [25, 1658, 70, 28, 10],
      [24, 1612, 78, 22, 8],
      [19, 1578, 76, 12, 5],
      [14, 1564, 74, 4, 3],
    ],
    // Left-inner sweeping forehead bang (sweeps gracefully over left eyebrow)
    [
      [-6, 1705, 42, 30, 11],
      [-22, 1658, 70, 28, 10],
      [-32, 1612, 76, 22, 8],
      [-34, 1578, 72, 12, 5],
      [-31, 1564, 69, 4, 3],
    ],
    // Right upper-outer bang (bridges seamlessly from brow to right temple — ZERO bald gap!)
    [
      [34, 1700, 32, 32, 12],
      [48, 1652, 62, 30, 11],
      [56, 1604, 66, 24, 9],
      [58, 1566, 62, 14, 6],
      [54, 1546, 58, 5, 3],
    ],
    // Left upper-outer bang (bridges seamlessly from brow to left temple — ZERO bald gap!)
    [
      [-34, 1700, 32, 32, 12],
      [-48, 1652, 62, 30, 11],
      [-56, 1604, 66, 24, 9],
      [-58, 1566, 62, 14, 6],
      [-54, 1546, 58, 5, 3],
    ],
    // Right temple-to-cheek sideburn wisp (curves right in front of ear like Sheet 2 Panel 2!)
    [
      [50, 1692, 22, 34, 13],
      [72, 1636, 48, 32, 12],
      [82, 1576, 52, 26, 10],
      [82, 1524, 48, 18, 8],
      [74, 1486, 42, 7, 4],
    ],
    // Left temple-to-cheek sideburn wisp
    [
      [-50, 1692, 22, 34, 13],
      [-72, 1636, 48, 32, 12],
      [-82, 1576, 52, 26, 10],
      [-82, 1524, 48, 18, 8],
      [-74, 1486, 42, 7, 4],
    ],
    // Right plush flared bob cheek wing (curves smoothly outward then softly inward near chin!)
    [
      [58, 1690, 6, 44, 15],
      [104, 1628, 22, 46, 16],
      [134, 1564, 18, 44, 15],
      [142, 1508, 8, 34, 12],
      [118, 1460, -4, 18, 8],
      [96, 1438, -8, 6, 4],
    ],
    // Left plush flared bob cheek wing
    [
      [-58, 1690, 6, 44, 15],
      [-104, 1628, 22, 46, 16],
      [-134, 1564, 18, 44, 15],
      [-142, 1508, 8, 34, 12],
      [-118, 1460, -4, 18, 8],
      [-96, 1438, -8, 6, 4],
    ],
    // Right secondary outer bob wing (feathered tip tucking gently at neck/jaw)
    [
      [74, 1672, -14, 42, 15],
      [120, 1600, -10, 44, 15],
      [140, 1534, -18, 38, 13],
      [126, 1476, -28, 24, 9],
      [104, 1436, -34, 8, 5],
    ],
    // Left secondary outer bob wing
    [
      [-74, 1672, -14, 42, 15],
      [-120, 1600, -10, 44, 15],
      [-140, 1534, -18, 38, 13],
      [-126, 1476, -28, 24, 9],
      [-104, 1436, -34, 8, 5],
    ],
    // Right & left delicate lower nape flip wisps (signature Sheet 2 side/front silhouette!)
    [
      [76, 1560, -34, 28, 11],
      [88, 1492, -38, 24, 9],
      [82, 1446, -34, 14, 6],
      [94, 1424, -24, 5, 3],
    ],
    [
      [-76, 1560, -34, 28, 11],
      [-88, 1492, -38, 24, 9],
      [-82, 1446, -34, 14, 6],
      [-94, 1424, -24, 5, 3],
    ],
  ];

  for (const pts of frontAndSideLocks) {
    emitVolumetricHairLock(
      hairCol,
      pts.map(([x, y, z, width, thick], i) => {
        const t = i / (pts.length - 1);
        const nrm = vNorm([x * 0.72, 16, z + 38]);
        return { pos: [x, y, z], normal: nrm, width, thick, tipWeight: t * 0.55 };
      }),
      2,
    );
  }

  // 3. 16 High-Resolution Layered Back Occipital Bob Strands & Feathered Nape Tips (Sheet 2 Panel 3!)
  const sampleBackHemY = (xMm: number): number => {
    let bestY = 1418;
    let bestDx = 1e9;
    for (let i = 0; i < SORA_P3D_HAIR_BACK_POLY_MM.length; i++) {
      const [px, py] = SORA_P3D_HAIR_BACK_POLY_MM[i];
      if (py > 1510) continue;
      const dx = Math.abs(px - xMm);
      if (dx < bestDx) {
        bestDx = dx;
        bestY = py;
      }
    }
    return clamp(bestY, 1398, 1476);
  };

  const backStrandCount = 16;
  for (let i = 0; i < backStrandCount; i++) {
    const u = (i / (backStrandCount - 1)) * 2 - 1;
    const baseX = u * 112;
    const hemY = sampleBackHemY(baseX) + (i % 2 === 0 ? -4 : 6);
    const zBackPeak = -134 + Math.abs(u) * 48;
    const zNapeTip = -74 + Math.abs(u) * 34;
    const widthScale = 36 - Math.abs(u) * 8;

    emitVolumetricHairLock(
      hairCol,
      [
        { pos: [baseX * 0.40, 1712, -40], normal: [u * 0.35, 0.65, -0.68], width: widthScale * 0.85, thick: 13, tipWeight: 0.0 },
        { pos: [baseX * 0.84, 1644, zBackPeak * 0.90], normal: [u * 0.50, 0.25, -0.82], width: widthScale, thick: 15, tipWeight: 0.12 },
        { pos: [baseX * 1.06, 1564, zBackPeak], normal: [u * 0.62, 0.02, -0.78], width: widthScale * 0.96, thick: 14, tipWeight: 0.32 },
        { pos: [baseX * 0.96, 1492, lerp(zBackPeak, zNapeTip, 0.56)], normal: [u * 0.58, -0.10, -0.80], width: widthScale * 0.76, thick: 11, tipWeight: 0.62 },
        { pos: [baseX * 0.76, hemY + 14, lerp(zBackPeak, zNapeTip, 0.88)], normal: [u * 0.45, -0.18, -0.84], width: widthScale * 0.42, thick: 7, tipWeight: 0.86 },
        { pos: [baseX * 0.70, hemY, zNapeTip - (i % 3 === 0 ? 5 : 0)], normal: [u * 0.4, -0.22, -0.86], width: 8, thick: 4, tipWeight: 0.96 },
      ],
      2,
    );
  }

  return hairCol.tris;
}
