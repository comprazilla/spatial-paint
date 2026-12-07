import type {
  ArticulatedVertex3D,
  CurvedFlowTriangle3D,
  LandmarkWireSegment3D,
} from './genshinCurvedFlowFront3D';
import type { Genshin2DLayerId } from './genshin2dPainter';
import type { VectorPassRole } from './genshin2dVectorData';

/**
 * Construtor 3D Verdadeiro da Cabeça, Rosto, Olhos Dourados, Orelhas e Pescoço Esbelto (`Genshin Impact` Casual V-Pose).
 *
 * Arquitetura 100% Procedural 3D (Zero inflagem 2.5D, Zero primitivas prontas, Zero malha pré-fabricada):
 *  - Constrói a anatomia real em 3D (X, Y, Z) espelhada em X (Blender Mirror X):
 *      • Calota craniana oval completa (coroa, parietal, têmporas, occipital, suboccipital e nuca);
 *      • Planos faciais esculpidos (testa, arcos superciliares, pálpebras em 2 níveis, órbitas oculares profundas);
 *      • Globos oculares 3D facetados com íris dourada-âmbar Genshin, anel limbal e brilhos especulares;
 *      • Nariz anime 3D (raiz, dorso, paredes laterais, ponta, asas nasais e narinas);
 *      • Lábios superior/inferior articulados + cavidade oral 3D interna + dentes;
 *      • Plano submentoniano real (queixo -> sob o queixo -> garganta) e pescoço feminino esbelto em curva C;
 *      • Orelhas 3D esculpidas (hélice, anti-hélice, concha, tragus, lóbulo e dorso) soldadas sem frestas à têmpora.
 *  - Aplica Remalhagem Isotrópica Adaptativa Botsch-Kobbelt com subdivisão curva PN-Hermite, Edge Flip equilátero
 *    e relaxamento tangencial: triângulos amplos e suaves no crânio, triângulos finos no rosto (olhos, nariz, boca).
 */

type Vec3 = [number, number, number];

interface HeadRigMeta {
  sideSign?: -1 | 0 | 1;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  /** Peso do acompanhamento óptico do olhar anime ("Follow-Me"): 1.0 na pupila/íris, 0.0 na esclera */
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
  layer: Genshin2DLayerId;
  role: VectorPassRole;
  isBrow?: boolean;
  isSocket?: boolean;
  isLash?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

const GENSHIN_HEAD_PAL = {
  // Pele anime Genshin limpa e luminosa (ZERO mosaico/camuflagem de triângulos contrastantes!)
  skinHighlight: '#fde8d9',
  skinLit: '#fde7d7',
  skinBase: '#fde6d6',
  skinWarm: '#fce2d0',
  skinRosy: '#f9d3c3',
  skinShadow: '#f5d2be',
  skinDeepShadow: '#e8bca5',
  skinUnderChin: '#dfae96',
  skullCrown: '#fde6d6',
  skullFront: '#fde6d6',
  skullSide: '#fae0ce',
  skullOcciput: '#f4d3be',
  skullBase: '#e8bea8',
  earLit: '#fde4d3',
  earAnti: '#f5d0bc',
  earConcha: '#e6b69e',
  earDeep: '#d59d84',
  eyeSocketDark: '#c99782',
  caruncle: '#f2b7aa',
  scleraLit: '#ffffff',
  scleraShade: '#dce1ee',
  scleraDeep: '#c2cadc',
  // Íris dourada-âmbar estilo anime Genshin (gradiente de joia luminoso com crescente inferior brilhante)
  irisTopDark: '#3f1c0a',
  irisOuter: '#934c13',
  irisMid: '#e69b22',
  irisBright: '#ffd54e',
  irisGlow: '#fff19c',
  pupilRim: '#4d2412',
  pupil: '#1a101b',
  catchlight: '#ffffff',
  catchlightWarm: '#fffbe0',
  inkDark: '#1c1421',
  inkBrow: '#2c223b',
  inkBrowDark: '#231b31',
  inkCrease: '#9c7264',
  inkSoft: '#6f443b',
  // Lábios anime delicados (integram suavemente com a pele — sem "boca de salsicha" realista!)
  lipUpper: '#fad8c7',
  lipUpperDark: '#f3c6b4',
  lipLowerLit: '#fde5d6',
  lipLower: '#f6cfbe',
  lipSeam: '#6f433a',
  oralDark: '#4a181e',
  oralMid: '#6e252e',
  tongue: '#b85662',
  teethLit: '#fffaf5',
  teethShade: '#ebe1d8',
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const sr = ((n >> 16) & 255) / 255;
  const sg = ((n >> 8) & 255) / 255;
  const sb = (n & 255) / 255;
  const toLin = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return [toLin(sr), toLin(sg), toLin(sb)];
}

function pt(x: number, y: number, z: number, w: HeadRigMeta = {}): HeadPoint3D {
  return { p: [x, y, z], w };
}

function ptMid(a: HeadPoint3D, b: HeadPoint3D, t = 0.5, dz = 0): HeadPoint3D {
  return {
    p: [
      lerp(a.p[0], b.p[0], t),
      lerp(a.p[1], b.p[1], t),
      lerp(a.p[2], b.p[2], t) + dz,
    ],
    w: {
      sideSign: a.w.sideSign || b.w.sideSign || 0,
      jawWeight: lerp(a.w.jawWeight ?? 0, b.w.jawWeight ?? 0, t),
      upperLipWeight: lerp(a.w.upperLipWeight ?? 0, b.w.upperLipWeight ?? 0, t),
      lowerLipWeight: lerp(a.w.lowerLipWeight ?? 0, b.w.lowerLipWeight ?? 0, t),
      mouthCornerSide: a.w.mouthCornerSide || b.w.mouthCornerSide || 0,
      mouthCavityDepth: lerp(a.w.mouthCavityDepth ?? 0, b.w.mouthCavityDepth ?? 0, t),
      eyelidWeight: lerp(a.w.eyelidWeight ?? 0, b.w.eyelidWeight ?? 0, t),
    },
  };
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
    e1x * e2y - e1y * e2x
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
      layer?: Genshin2DLayerId;
      role?: VectorPassRole;
      isBrow?: boolean;
      isSocket?: boolean;
      isLash?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    }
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
      layer: opts?.layer ?? (zone === 1 ? 'eyes' : 'headFace'),
      role: opts?.role ?? 'base',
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
      layer?: Genshin2DLayerId;
      role?: VectorPassRole;
      isBrow?: boolean;
      isSocket?: boolean;
      isLash?: boolean;
      isLip?: boolean;
      noRemesh?: boolean;
    }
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
 * Comprimento-alvo adaptativo das arestas na Remalhagem Botsch-Kobbelt:
 *  - Triângulos amplos e econômicos na abóbada craniana (13–17 px) e pescoço (10–13 px);
 *  - Triângulos médios na testa e bochechas (8–11 px);
 *  - Triângulos finos nos olhos, pálpebras, nariz, lábios e linha da mandíbula (4–6.5 px).
 */
function evalHeadAdaptiveEdgeLen(
  p: Vec3,
  w: HeadRigMeta,
  zone: number,
  isSocket: boolean,
  isLip: boolean
): number {
  if (isSocket) return 5.5;
  if (zone === 3) return 7.5; // orelhas esculpidas
  if (zone === 2) {
    // Crânio oval: grande e suave na coroa/occipital, mais fino perto das têmporas
    const isBack = p[2] < -15 || p[1] > 95;
    return isBack ? 15.5 : 11.5;
  }
  if (zone === 4) {
    // Pescoço e base cervical
    return p[1] < -78 ? 13.0 : 10.2;
  }
  if (isLip || (w.upperLipWeight ?? 0) > 0.3 || (w.lowerLipWeight ?? 0) > 0.3) {
    return 4.2;
  }
  if ((w.eyelidWeight ?? 0) > 0.25) {
    return 4.8;
  }
  // Nariz 3D central
  if (Math.abs(p[0]) < 16 && p[1] > -12 && p[1] < 38 && p[2] > 50) {
    return 4.6;
  }
  // Testa ampla
  if (p[1] > 62) return 11.5;
  // Bochecha e mandíbula
  return 7.8;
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
  layer: Genshin2DLayerId;
  role: VectorPassRole;
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  dead?: boolean;
}

/**
 * Remalhagem Isotrópica Adaptativa Botsch-Kobbelt em 3D real:
 *  - Passo A: Divisão curva PN-Hermite das arestas longas (arredonda o crânio e rosto organicamente, zero T-junctions!)
 *  - Passo B: Edge Flip por qualidade equilátera (elimina triângulos agudos/espetos)
 *  - Passo C: Relaxamento tangencial + suavização orgânica leve nas zonas internas (preservando olhos, lábios, nariz e orelha)
 */
function remeshHeadShellAdaptive(shellTris: RawHeadTri[], iterations = 3): RawHeadTri[] {
  if (shellTris.length === 0) return [];

  const verts: RemeshVert[] = [];
  const tris: RemeshTri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddVert = (
    p: Vec3,
    w: HeadRigMeta,
    zone: number,
    isSocket: boolean,
    isLip: boolean
  ): number => {
    // Mantém a fenda labial superior e inferior separadas para abrir a boca em 3D sem rasgar
    const lipSeamTag =
      w.mouthCornerSide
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
      zone === 0 && Math.abs(p[0]) < 14 && p[1] > -6 && p[1] < 24 && p[2] > 60;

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
      hex: tr.hex,
      layer: tr.layer,
      role: tr.role,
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
        vNorms[t.a][0] += nx; vNorms[t.a][1] += ny; vNorms[t.a][2] += nz;
        vNorms[t.b][0] += nx; vNorms[t.b][1] += ny; vNorms[t.b][2] += nz;
        vNorms[t.c][0] += nx; vNorms[t.c][1] += ny; vNorms[t.c][2] += nz;
      }

      const pairs: [number, number][] = [[t.a, t.b], [t.b, t.c], [t.c, t.a]];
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
      n[0] /= l; n[1] /= l; n[2] /= l;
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
        const isLipEdge = list.some((ti) => Boolean(tris[ti].isLip));
        const targetL = evalHeadAdaptiveEdgeLen(
          midP,
          midW,
          zone,
          verts[u].isSocket || verts[v].isSocket,
          isLipEdge
        );

        if (len > targetL * 1.32) {
          const nu = vNorms[u];
          const nv = vNorms[v];
          const dx = pv[0] - pu[0];
          const dy = pv[1] - pu[1];
          const dz = pv[2] - pu[2];
          const wu = dx * nu[0] + dy * nu[1] + dz * nu[2];
          const wv = -(dx * nv[0] + dy * nv[1] + dz * nv[2]);
          const damp = verts[u].isSocket || verts[v].isSocket ? 0.0 : 0.42;
          const mx = midP[0] - damp * (wu * nu[0] + wv * nv[0]) * 0.18;
          const my = midP[1] - damp * (wu * nu[1] + wv * nv[1]) * 0.18;
          const mz = midP[2] - damp * (wu * nu[2] + wv * nv[2]) * 0.18;
          const newIdx = verts.length;
          verts.push({
            p: [mx, my, mz],
            w: midW,
            isBoundary: verts[u].isBoundary && verts[v].isBoundary,
            isCorner: false,
            noFairing: verts[u].noFairing && verts[v].noFairing,
            zone,
            isSocket: verts[u].isSocket && verts[v].isSocket,
          });
          splitMid.set(key, newIdx);
        }
      });

      if (splitMid.size > 0) {
        const nextTris: RemeshTri[] = [];
        const cloneTri = (base: RemeshTri, a: number, b: number, c: number): RemeshTri => ({
          a,
          b,
          c,
          zone: base.zone,
          hex: base.hex,
          layer: base.layer,
          role: base.role,
          isBrow: base.isBrow,
          isSocket: base.isSocket,
          isLip: base.isLip,
        });

        for (let ti = 0; ti < tris.length; ti++) {
          const t = tris[ti];
          if (t.dead) continue;
          const mAB = splitMid.get(edgeKey(t.a, t.b));
          const mBC = splitMid.get(edgeKey(t.b, t.c));
          const mCA = splitMid.get(edgeKey(t.c, t.a));
          const cnt =
            (mAB !== undefined ? 1 : 0) +
            (mBC !== undefined ? 1 : 0) +
            (mCA !== undefined ? 1 : 0);

          if (cnt === 0) {
            nextTris.push(t);
          } else if (cnt === 3) {
            nextTris.push(cloneTri(t, t.a, mAB!, mCA!));
            nextTris.push(cloneTri(t, mAB!, t.b, mBC!));
            nextTris.push(cloneTri(t, mCA!, mBC!, t.c));
            nextTris.push(cloneTri(t, mAB!, mBC!, mCA!));
          } else if (cnt === 2) {
            let v0 = t.a, v1 = t.b, v2 = t.c, m01 = mAB, m20 = mCA;
            if (mAB === undefined) {
              v0 = t.c; v1 = t.a; v2 = t.b; m01 = mCA; m20 = mBC;
            } else if (mCA === undefined) {
              v0 = t.b; v1 = t.c; v2 = t.a; m01 = mBC; m20 = mAB;
            }
            nextTris.push(cloneTri(t, v0, m01!, m20!));
            const d1 = Math.hypot(
              verts[m01!].p[0] - verts[v2].p[0],
              verts[m01!].p[1] - verts[v2].p[1],
              verts[m01!].p[2] - verts[v2].p[2]
            );
            const d2 = Math.hypot(
              verts[m20!].p[0] - verts[v1].p[0],
              verts[m20!].p[1] - verts[v1].p[1],
              verts[m20!].p[2] - verts[v1].p[2]
            );
            if (d1 <= d2) {
              nextTris.push(cloneTri(t, m01!, v1, v2));
              nextTris.push(cloneTri(t, m01!, v2, m20!));
            } else {
              nextTris.push(cloneTri(t, m01!, v1, m20!));
              nextTris.push(cloneTri(t, v1, v2, m20!));
            }
          } else {
            if (mAB !== undefined) {
              nextTris.push(cloneTri(t, t.a, mAB, t.c));
              nextTris.push(cloneTri(t, mAB, t.b, t.c));
            } else if (mBC !== undefined) {
              nextTris.push(cloneTri(t, t.b, mBC, t.a));
              nextTris.push(cloneTri(t, mBC, t.c, t.a));
            } else {
              nextTris.push(cloneTri(t, t.c, mCA!, t.b));
              nextTris.push(cloneTri(t, mCA!, t.a, t.b));
            }
          }
        }
        tris.length = 0;
        for (let i = 0; i < nextTris.length; i++) tris.push(nextTris[i]);
      }
    }

    // PASSO B: Edge Flip para máxima qualidade equilátera
    {
      const { edgeTris, seamEdges } = computeTopologyAndNormals();
      const existingEdges = new Set<string>(edgeTris.keys());

      edgeTris.forEach((list, key) => {
        if (list.length !== 2 || seamEdges.has(key)) return;
        const t0 = tris[list[0]];
        const t1 = tris[list[1]];
        if (t0.dead || t1.dead) return;
        if (
          t0.zone !== t1.zone ||
          Boolean(t0.isSocket) !== Boolean(t1.isSocket) ||
          Boolean(t0.isBrow) !== Boolean(t1.isBrow) ||
          Boolean(t0.isLip) !== Boolean(t1.isLip)
        ) {
          return;
        }

        const sep = key.indexOf('_');
        const u = parseInt(key.slice(0, sep), 10);
        const v = parseInt(key.slice(sep + 1), 10);

        let a = -1, b = -1, c = -1;
        if ((t0.a === u && t0.b === v) || (t0.a === v && t0.b === u)) {
          a = t0.a; b = t0.b; c = t0.c;
        } else if ((t0.b === u && t0.c === v) || (t0.b === v && t0.c === u)) {
          a = t0.b; b = t0.c; c = t0.a;
        } else if ((t0.c === u && t0.a === v) || (t0.c === v && t0.a === u)) {
          a = t0.c; b = t0.a; c = t0.b;
        } else {
          return;
        }

        let d = -1;
        if (t1.a !== a && t1.a !== b) d = t1.a;
        else if (t1.b !== a && t1.b !== b) d = t1.b;
        else if (t1.c !== a && t1.c !== b) d = t1.c;
        else return;

        if (c === d) return;
        const newKey = edgeKey(c, d);
        if (existingEdges.has(newKey)) return;

        const n0 = triUnitNormal(verts[a].p, verts[b].p, verts[c].p);
        const n1 = triUnitNormal(verts[b].p, verts[a].p, verts[d].p);
        if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.35) return;

        const nf0 = triUnitNormal(verts[a].p, verts[d].p, verts[c].p);
        const nf1 = triUnitNormal(verts[d].p, verts[b].p, verts[c].p);
        const avgNx = n0[0] + n1[0], avgNy = n0[1] + n1[1], avgNz = n0[2] + n1[2];
        const avgL = Math.hypot(avgNx, avgNy, avgNz) || 1;
        const ax = avgNx / avgL, ay = avgNy / avgL, az = avgNz / avgL;
        if (nf0[0] * ax + nf0[1] * ay + nf0[2] * az < 0.44) return;
        if (nf1[0] * ax + nf1[1] * ay + nf1[2] * az < 0.44) return;

        const oldMinQ = Math.min(
          triEquilateralQuality(verts[a].p, verts[b].p, verts[c].p),
          triEquilateralQuality(verts[b].p, verts[a].p, verts[d].p)
        );
        const newMinQ = Math.min(
          triEquilateralQuality(verts[a].p, verts[d].p, verts[c].p),
          triEquilateralQuality(verts[d].p, verts[b].p, verts[c].p)
        );

        if (newMinQ > oldMinQ + 0.035) {
          t0.a = a; t0.b = d; t0.c = c;
          t1.a = d; t1.b = b; t1.c = c;
          existingEdges.delete(key);
          existingEdges.add(newKey);
        }
      });
    }

    // PASSO C: Relaxamento Tangencial + Fairing Orgânico Suave (arredonda a calota craniana e bochechas!)
    {
      const { vNorms, seamEdges } = computeTopologyAndNormals();
      const nbrSumX = new Float64Array(verts.length);
      const nbrSumY = new Float64Array(verts.length);
      const nbrSumZ = new Float64Array(verts.length);
      const nbrCnt = new Float64Array(verts.length);

      const seamNbrX = new Float64Array(verts.length);
      const seamNbrY = new Float64Array(verts.length);
      const seamNbrZ = new Float64Array(verts.length);
      const seamNbrCnt = new Float64Array(verts.length);

      const seenEdge = new Set<string>();
      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        if (t.dead) continue;
        const pairs: [number, number][] = [[t.a, t.b], [t.b, t.c], [t.c, t.a]];
        for (let k = 0; k < 3; k++) {
          const u = pairs[k][0], v = pairs[k][1];
          const ek = edgeKey(u, v);
          if (seenEdge.has(ek)) continue;
          seenEdge.add(ek);
          nbrSumX[u] += verts[v].p[0]; nbrSumY[u] += verts[v].p[1]; nbrSumZ[u] += verts[v].p[2]; nbrCnt[u]++;
          nbrSumX[v] += verts[u].p[0]; nbrSumY[v] += verts[u].p[1]; nbrSumZ[v] += verts[u].p[2]; nbrCnt[v]++;
          if (seamEdges.has(ek)) {
            seamNbrX[u] += verts[v].p[0]; seamNbrY[u] += verts[v].p[1]; seamNbrZ[u] += verts[v].p[2]; seamNbrCnt[u]++;
            seamNbrX[v] += verts[u].p[0]; seamNbrY[v] += verts[u].p[1]; seamNbrZ[v] += verts[u].p[2]; seamNbrCnt[v]++;
          }
        }
      }

      for (let vi = 0; vi < verts.length; vi++) {
        const v = verts[vi];
        if (v.isCorner || v.isSocket) continue;
        const isMidline = Math.abs(v.p[0]) < 0.15;

        if (v.isBoundary) {
          if (v.zone === 3) continue;
          if (seamNbrCnt[vi] === 2) {
            const cx = seamNbrX[vi] * 0.5;
            const cy = seamNbrY[vi] * 0.5;
            const cz = seamNbrZ[vi] * 0.5;
            const dx = cx - v.p[0], dy = cy - v.p[1], dz = cz - v.p[2];
            const n = vNorms[vi];
            const dotN = dx * n[0] + dy * n[1] + dz * n[2];
            const tx = dx - dotN * n[0];
            const ty = dy - dotN * n[1];
            const tz = dz - dotN * n[2];
            const alpha = v.noFairing ? 0.14 : 0.25;
            if (!isMidline) v.p[0] += tx * alpha;
            v.p[1] += ty * alpha;
            v.p[2] += tz * alpha;
          }
          continue;
        }

        if (nbrCnt[vi] < 3) continue;
        const cx = nbrSumX[vi] / nbrCnt[vi];
        const cy = nbrSumY[vi] / nbrCnt[vi];
        const cz = nbrSumZ[vi] / nbrCnt[vi];
        const dx = cx - v.p[0], dy = cy - v.p[1], dz = cz - v.p[2];
        const n = vNorms[vi];
        const dotN = dx * n[0] + dy * n[1] + dz * n[2];
        const tx = dx - dotN * n[0];
        const ty = dy - dotN * n[1];
        const tz = dz - dotN * n[2];

        const tangWeight = 0.42;
        const fairWeight = v.noFairing ? 0.0 : 0.12;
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
      layer: t.layer,
      role: t.role,
      isBrow: t.isBrow,
      isSocket: t.isSocket,
      isLip: t.isLip,
    });
  }
  return out;
}

/**
 * Constrói a Cabeça 3D completa da personagem Genshin Impact (Rosto + Olhos Dourados + Crânio Oval +
 * Orelhas 3D + Pescoço Esbelto com Colarinho Clavicular) já no sistema de coordenadas 3D da personagem
 * (`X = x_2d - 600`, `Y = 320 - y_2d`).
 */
export function buildGenshinTrue3DHeadAndNeck(): {
  triangles: CurvedFlowTriangle3D[];
  landmarkPoints3D: Array<{ id: string; pos: [number, number, number]; color: string }>;
  landmarkWireSegments3D: LandmarkWireSegment3D[];
} {
  const b = createHeadFacetBuilder();
  const PAL = GENSHIN_HEAD_PAL;

  // ==================== ÂNCORAS SAGITAIS 3D (Calibradas nas referências Frente 0° + Lateral 90°) ====================
  const zHairline = 53;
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

  // Espinha facial central (`X = 0`)
  const pHairlineMid = pt(0, 108, zHairline);
  const pForeheadMid = pt(0, 79, zForehead);
  const pBrowCenter = pt(0, 54, zGlabella + 1.2);
  const pNoseRadix = pt(0, 38, zGlabella - 1.5);
  const pNoseBridge = pt(0, 21, lerp(zGlabella, zNoseTip, 0.48));
  const pNoseTip = pt(0, 6.5, zNoseTip);
  const pNoseUnderTip = pt(0, 2.5, zNoseTip - 5.2);
  const pNoseBase = pt(0, -2.0, zLips + 2.5);
  const pPhiltrum = pt(0, -10.5, zLips + 1.0, { upperLipWeight: 0.25 });

  // Boca central (articulada para falar/sorrir em 3D!)
  const pCupidMid = pt(0, -15.5, zLips + 2.4, { upperLipWeight: 0.85 });
  const pMouthSeamUp = pt(0, -19.0, zLips + 1.8, { upperLipWeight: 1.0 });
  const pMouthSeamLo = pt(0, -19.4, zLips + 1.5, { lowerLipWeight: 1.0, jawWeight: 0.72 });
  const pLipLoMid = pt(0, -23.0, zLips + 1.2, { lowerLipWeight: 0.85, jawWeight: 0.85 });
  const pSubLabial = pt(0, -28.0, zChin - 1.8, { jawWeight: 0.92 });
  const pChinFront = pt(0, -34.0, zChin + 1.4, { jawWeight: 0.98 });
  const pChinTip = pt(0, -40.0, zChin - 4.2, { jawWeight: 1.0 });
  // Plano submentoniano limpo (sobe levemente sob o queixo em direção à garganta — zero papada!)
  const pUnderChin = pt(0, -37.2, zChin - 21.5, { jawWeight: 0.55 });

  // Espinha craniana anatômica real (`X = 0`): coroa oval suave, occipital cheio descendo atrás da orelha e dobra suboccipital entrando na nuca!
  const crownY = 149;
  const parietalY = 134;
  const occiputHiY = 96;
  const occiputY = 48;
  const occiputLoY = 8;
  const subOcciputY = -17.5;
  const napeY = -30;

  const pCrownFront = pt(0, 134.5, 30.5);
  const pCrownTop = pt(0, crownY, zCrownTop);
  const pParietalMid = pt(0, parietalY, zParietal);
  const pOcciputHiMid = pt(0, occiputHiY, zOcciputHi);
  const pOcciputMid = pt(0, occiputY, zOcciput);
  const pOcciputLoMid = pt(0, occiputLoY, zOcciputLo);
  const pSubOcciputMid = pt(0, subOcciputY, zSubOcciput);
  const pNapeMid = pt(0, napeY, zNape);

  // Centros ópticos dos olhos anime côncavos ("Follow-Me", encaixados anatomicamente dentro da órbita!)
  const eyeCenterZ = zGlabella - 19.5;
  const eyeCenterY = 30.5;
  const eyeCenterXAbs = 35.5;

  // ==================== CONSTRUÇÃO ESPELHADA EM X (BLENDER MIRROR X: sgn = +1 e -1) ====================
  const landmarkPoints3D: Array<{ id: string; pos: [number, number, number]; color: string }> = [];
  const landmarkWireSegments3D: LandmarkWireSegment3D[] = [];

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
    const backHint: Vec3 = [sgn * 0.32, 0.1, -0.92];
    const ec: Vec3 = [sgn * eyeCenterXAbs, eyeCenterY, eyeCenterZ];

    // Perímetro facial (mandíbula em V anime -> zigomático -> têmpora -> testa)
    const chinSide = pt(sgn * 17.5, -36.0, zChin - 9.5, { jawWeight: 0.96, sideSign: sgn });
    const jawLow = pt(sgn * 38.5, -24.5, zChin - 22.0, { jawWeight: 0.82, sideSign: sgn });
    const jawAngle = pt(sgn * 56.5, -9.5, zEarBase + 13.5, { jawWeight: 0.52, sideSign: sgn });
    const cheekLow = pt(sgn * 65.5, 11.0, zEarBase + 27.5, { jawWeight: 0.22, sideSign: sgn });
    const cheekZygo = pt(sgn * 69.0, 29.0, zEarBase + 38.0, { sideSign: sgn });
    const templeLow = pt(sgn * 69.5, 49.0, zEarBase + 39.5, { sideSign: sgn });
    const templeHigh = pt(sgn * 66.5, 76.0, zEarBase + 41.5, { sideSign: sgn });
    const foreheadCorner = pt(sgn * 53.0, 102.0, zHairline - 7.5, { sideSign: sgn });

    const foreheadMidSide = pt(
      lerp(0, templeHigh.p[0], 0.54),
      lerp(pForeheadMid.p[1], templeHigh.p[1], 0.35),
      zForehead - 4.5,
      { sideSign: sgn }
    );

    // Sobrancelhas anime arqueadas e limpas
    const browInBot = pt(sgn * 19.0, 50.5, zGlabella + 1.1, { sideSign: sgn });
    const browInTop = pt(sgn * 19.5, 53.0, zGlabella + 1.0, { sideSign: sgn });
    const browMidBot = pt(sgn * 35.5, 53.5, zGlabella - 1.8, { sideSign: sgn });
    const browMidTop = pt(sgn * 36.0, 56.2, zGlabella - 2.0, { sideSign: sgn });
    const browArchTop = pt(sgn * 50.0, 54.4, zGlabella - 7.2, { sideSign: sgn });
    const browArchBot = pt(sgn * 49.0, 52.0, zGlabella - 7.4, { sideSign: sgn });
    const browTail = pt(sgn * 58.5, 49.0, zEarBase + 46.5, { sideSign: sgn });

    // Anel palpebral 3D amendoado e expressivo estilo Genshin (cobre o topo da íris — zero olhar arregalado!)
    const eyeIn = pt(sgn * 19.0, 29.0, eyeCenterZ + 7.8, { eyelidWeight: 0.12, sideSign: sgn });
    const eyeUpIn = pt(sgn * 27.0, 38.0, eyeCenterZ + 12.2, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeUpMid = pt(sgn * 37.5, 39.4, eyeCenterZ + 14.0, { eyelidWeight: 1.0, sideSign: sgn });
    const eyeUpOut = pt(sgn * 48.0, 37.0, eyeCenterZ + 9.2, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeOut = pt(sgn * 53.5, 29.2, eyeCenterZ + 0.5, { eyelidWeight: 0.2, sideSign: sgn });
    const eyeWing = pt(sgn * 58.5, 32.8, eyeCenterZ - 1.5, { eyelidWeight: 0.3, sideSign: sgn });
    const eyeLoOut = pt(sgn * 47.0, 22.8, eyeCenterZ + 7.8, { sideSign: sgn });
    const eyeLoMid = pt(sgn * 36.8, 21.6, eyeCenterZ + 12.4, { sideSign: sgn });
    const eyeLoIn = pt(sgn * 26.8, 22.8, eyeCenterZ + 10.6, { sideSign: sgn });

    // Prega palpebral superior suave em 2 níveis (recuada levemente atrás do cílio para nunca engolir a linha!)
    const creaseIn = pt(lerp(eyeIn.p[0], browInBot.p[0], 0.46), lerp(eyeUpIn.p[1], browInBot.p[1], 0.45), eyeCenterZ + 8.8, { eyelidWeight: 0.36, sideSign: sgn });
    const creaseMid = pt(sgn * 37.0, 46.2, eyeCenterZ + 11.2, { eyelidWeight: 0.42, sideSign: sgn });
    const creaseOut = pt(lerp(eyeUpOut.p[0], browArchBot.p[0], 0.45), lerp(eyeUpOut.p[1], browArchBot.p[1], 0.45), eyeCenterZ + 6.4, { eyelidWeight: 0.32, sideSign: sgn });
    const lidFoldIn = pt(lerp(creaseIn.p[0], eyeUpIn.p[0], 0.52), lerp(creaseIn.p[1], eyeUpIn.p[1], 0.52), eyeCenterZ + 11.4, { eyelidWeight: 0.72, sideSign: sgn });
    const lidFoldMid = pt(lerp(creaseMid.p[0], eyeUpMid.p[0], 0.52), lerp(creaseMid.p[1], eyeUpMid.p[1], 0.52), eyeCenterZ + 13.0, { eyelidWeight: 0.8, sideSign: sgn });
    const lidFoldOut = pt(lerp(creaseOut.p[0], eyeUpOut.p[0], 0.52), lerp(creaseOut.p[1], eyeUpOut.p[1], 0.52), eyeCenterZ + 8.6, { eyelidWeight: 0.7, sideSign: sgn });

    // Região infraorbital
    const underEyeIn = pt(eyeLoIn.p[0], eyeLoIn.p[1] - 6.2, eyeCenterZ + 12.6, { sideSign: sgn });
    const underEyeMid = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 7.2, eyeCenterZ + 12.8, { sideSign: sgn });
    const underEyeOut = pt(eyeLoOut.p[0] + sgn * 1.5, eyeLoOut.p[1] - 5.8, eyeCenterZ + 7.2, { sideSign: sgn });

    // Nariz 3D delicado (paredes laterais, ponta, asa nasal delicada e narina)
    const noseSideMid = pt(sgn * 6.5, 22.0, lerp(zGlabella, zNoseTip, 0.42) - 3.0, { sideSign: sgn });
    const noseTipSide = pt(sgn * 3.6, pNoseTip.p[1] + 0.5, zNoseTip - 3.0, { sideSign: sgn });
    const noseAlarTop = pt(sgn * 7.4, 3.2, zLips + 6.8, { sideSign: sgn });
    const noseWing = pt(sgn * 9.2, 0.2, zLips + 5.2, { sideSign: sgn });
    const noseNostrilOut = pt(sgn * 5.8, -0.8, zLips + 5.2, { sideSign: sgn });
    const noseNostrilDeep = pt(sgn * 5.0, 0.2, zLips + 1.8, { sideSign: sgn });

    // Bochecha e sulco nasolabial
    const cheekHi = pt(sgn * 41.0, 4.0, zLips - 9.5, { sideSign: sgn });
    const cheekHollow = pt(sgn * 45.0, -14.5, zLips - 16.5, { jawWeight: 0.38, sideSign: sgn });
    const nasoLabial = pt(lerp(noseWing.p[0], cheekHi.p[0], 0.42), -8.5, zLips - 4.0, { sideSign: sgn });

    // Lábios anime delicados + cantos articulados
    const cupidPeak = pt(sgn * 4.5, -15.4, zLips + 1.6, { upperLipWeight: 0.9, sideSign: sgn });
    const lipUpSide = pt(sgn * 9.2, -17.2, zLips - 1.5, { upperLipWeight: 0.72, sideSign: sgn });
    const mouthCorner = pt(sgn * 12.2, -18.5, zLips - 6.4, {
      mouthCornerSide: sgn,
      upperLipWeight: 0.42,
      lowerLipWeight: 0.42,
      jawWeight: 0.35,
      sideSign: sgn,
    });
    const mouthSeamSideUp = pt(sgn * 6.8, -18.9, zLips + 0.5, { upperLipWeight: 0.92, sideSign: sgn });
    const mouthSeamSideLo = pt(sgn * 6.8, -19.2, zLips + 0.3, { lowerLipWeight: 0.92, jawWeight: 0.68, sideSign: sgn });
    const lipLoSide = pt(sgn * 8.4, -21.8, zLips - 2.2, { lowerLipWeight: 0.76, jawWeight: 0.8, sideSign: sgn });
    const chinMidSide = pt(lerp(0, chinSide.p[0], 0.62), lerp(pSubLabial.p[1], chinSide.p[1], 0.56), zChin - 3.5, {
      jawWeight: 0.94,
      sideSign: sgn,
    });

    // Pescoço feminino esbelto calibrado no perfil Genshin (`X = ±22..29`, `Z_front = +16..+23`, `Z_back = -24..-28`)
    const neckTop = pt(sgn * 22.0, -37.2, zThroat - 8.5, { sideSign: sgn });
    const neckMid = pt(sgn * 22.5, -59.0, zThroat - 14.0, { sideSign: sgn });
    const neckBase = pt(sgn * 28.5, -82.0, zThroat - 14.0, { sideSign: sgn });
    const neckRootSide = pt(sgn * 30.0, -88.0, -6.0, { sideSign: sgn });

    // ==================== 1. FACETAS FRONTAIS DO ROSTO (PELE LIMPA E LUMINOSA GENSHIN!) ====================
    // 1A. Testa ampla e limpa
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, PAL.skinBase, PAL.skinWarm, 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, PAL.skinBase, 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, PAL.skinBase, 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);

    // 1B. Sobrancelha esculpida (sem fita flutuante!)
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, PAL.inkBrow, PAL.inkBrowDark, 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, PAL.inkBrow, PAL.inkBrowDark, 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, PAL.inkBrowDark, 0, outHint, { isBrow: true });

    // Glabela e zona supraorbital (tom uniforme limpo!)
    b.paintTri(pBrowCenter, browInTop, browInBot, PAL.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, PAL.skinBase, 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);

    // 1C. Pálpebra superior curva em 2 níveis + cavidade ocular limpa
    b.paintTri(pNoseRadix, browInBot, creaseIn, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, PAL.skinWarm, 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, PAL.skinWarm, PAL.skinBase, 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, PAL.skinWarm, PAL.skinWarm, 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, PAL.skinWarm, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, PAL.skinBase, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, PAL.skinWarm, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, PAL.skinWarm, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, PAL.skinBase, 0, outHint);

    // Borda interna da órbita + fundo selado recuado para acomodar o prato côncavo anime "Follow-Me" sem clipping
    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      pt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.14 : 0.08),
        lerp(lp.p[1], ec[1], 0.08),
        lp.p[2] - 8.5,
        lp.w
      )
    );
    const sockBackApex = pt(ec[0], ec[1], ec[2] - 12.5, { sideSign: sgn });
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(lidLoop[i], lidLoop[ni], sockLoop[ni], sockLoop[i], PAL.skinShadow, PAL.skinWarm, 0, true, [0, 0, 1], { isSocket: true });
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, PAL.skinShadow, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });
    }
    // Carúncula medial suave
    const caruncleTip = pt(lerp(eyeIn.p[0], ec[0], 0.14), eyeIn.p[1], eyeIn.p[2] - 1.6, eyeIn.w);
    b.paintTri(eyeIn, sockLoop[1], caruncleTip, PAL.caruncle, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });
    b.paintTri(eyeIn, caruncleTip, sockLoop[7], PAL.caruncle, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });

    // Cílios superiores anime 3D CONTÍNUOS E EXPRESSIVOS na frente da pálpebra (zero cílio escondido!)
    const lashBase0 = pt(eyeIn.p[0] + sgn * 0.4, eyeIn.p[1] + 0.2, eyeIn.p[2] + 2.0, eyeIn.w);
    const lashBase1 = pt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.6, eyeUpIn.p[2] + 2.4, eyeUpIn.w);
    const lashBase2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] - 0.8, eyeUpMid.p[2] + 2.6, eyeUpMid.w);
    const lashBase3 = pt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.5, eyeUpOut.p[2] + 2.4, eyeUpOut.w);
    const lashBase4 = pt(eyeOut.p[0] + sgn * 0.6, eyeOut.p[1] + 0.2, eyeOut.p[2] + 2.0, eyeOut.w);

    const lashTop0 = pt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 1.5, eyeIn.p[2] + 2.1, eyeIn.w);
    const lashTop1 = pt(eyeUpIn.p[0] - sgn * 0.4, eyeUpIn.p[1] + 2.6, eyeUpIn.p[2] + 2.6, eyeUpIn.w);
    const lashTop2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] + 3.0, eyeUpMid.p[2] + 2.9, eyeUpMid.w);
    const lashTop3 = pt(eyeUpOut.p[0] + sgn * 0.8, eyeUpOut.p[1] + 3.0, eyeUpOut.p[2] + 2.6, eyeUpOut.w);
    const lashWingTip = pt(eyeWing.p[0] + sgn * 1.6, eyeWing.p[1] + 2.4, eyeWing.p[2] + 1.8, eyeWing.w);
    const lashOpts = { layer: 'eyes' as Genshin2DLayerId, role: 'innerLine' as VectorPassRole, isLash: true, noRemesh: true };

    b.paintFacet(lashBase0, lashBase1, lashTop1, lashTop0, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase1, lashBase2, lashTop2, lashTop1, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase2, lashBase3, lashTop3, lashTop2, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase3, lashBase4, lashWingTip, lashTop3, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);

    // Prega palpebral delicada (traço fino acima dos cílios — estilo Genshin)
    const crA0 = pt(eyeUpIn.p[0] - sgn * 1.5, eyeUpIn.p[1] + 4.4, eyeUpIn.p[2] + 1.8, lidFoldIn.w);
    const crA1 = pt(eyeUpMid.p[0], eyeUpMid.p[1] + 5.0, eyeUpMid.p[2] + 2.0, lidFoldMid.w);
    const crA2 = pt(eyeUpOut.p[0] + sgn * 2.2, eyeUpOut.p[1] + 3.8, eyeUpOut.p[2] + 1.6, lidFoldOut.w);
    const crB0 = pt(crA0.p[0], crA0.p[1] + 0.75, crA0.p[2], crA0.w);
    const crB1 = pt(crA1.p[0], crA1.p[1] + 0.85, crA1.p[2], crA1.w);
    const crB2 = pt(crA2.p[0], crA2.p[1] + 0.75, crA2.p[2], crA2.w);
    b.paintFacet(crA0, crA1, crB1, crB0, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, lashOpts);
    b.paintFacet(crA1, crA2, crB2, crB1, PAL.inkCrease, PAL.inkCrease, 1, true, outHint, lashOpts);

    // Delineado inferior delicado no canto externo do olho
    const loLashA0 = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 0.1, eyeLoMid.p[2] + 1.5, eyeLoMid.w);
    const loLashA1 = pt(eyeLoOut.p[0], eyeLoOut.p[1] - 0.1, eyeLoOut.p[2] + 1.5, eyeLoOut.w);
    const loLashA2 = pt(eyeOut.p[0], eyeOut.p[1] - 0.2, eyeOut.p[2] + 1.6, eyeOut.w);
    const loLashB0 = pt(loLashA0.p[0], loLashA0.p[1] - 0.7, loLashA0.p[2], loLashA0.w);
    const loLashB1 = pt(loLashA1.p[0], loLashA1.p[1] - 0.9, loLashA1.p[2], loLashA1.w);
    const loLashB2 = pt(loLashA2.p[0], loLashA2.p[1] - 0.8, loLashA2.p[2], loLashA2.w);
    b.paintFacet(loLashA0, loLashA1, loLashB1, loLashB0, PAL.inkSoft, PAL.inkSoft, 1, true, outHint, lashOpts);
    b.paintFacet(loLashA1, loLashA2, loLashB2, loLashB1, PAL.inkDark, PAL.inkSoft, 1, true, outHint, lashOpts);

    // 1D. Olho Estilo Anime Côncavo "Follow-Me" (SEM globo ocular humano estufado!)
    //   • Esclera acompanha suavemente o plano facial anime (zero bola saliente de perfil!)
    //   • Íris e pupila recuadas em prato côncavo (-5.4px no centro) = ilusão óptica 3D "Follow-Me":
    //     a paralaxe natural + micro-deslocamento `eyeGazeWeight` fazem a personagem olhar para quem
    //     a observa de qualquer ângulo (frente, 3/4, cima, baixo ou perfil)!
    const evalAnimeEyePlaneZ = (uOff: number, vOff: number): number => {
      // uOutward < 0 vai para o nariz; uOutward > 0 vai para a têmpora/canto externo
      const uOutward = uOff * sgn;
      const lateralCurve =
        uOutward >= 0
          ? -0.025 * uOutward * uOutward - 0.13 * uOutward
          : -0.014 * uOutward * uOutward + 0.04 * uOutward;
      const vertCurve = -0.011 * vOff * vOff;
      return ec[2] + 10.6 + lateralCurve + vertCurve;
    };

    const SECS = 28;
    const irisXScale = 0.86;
    const irisYScale = 1.10;
    const irisYCenter = 0.35;
    const rPupil = 2.85;
    const rPupilRim = 3.65;
    const rIrisIn = 6.2;
    const rIrisOut = 8.4;
    const rLimbal = 9.25;
    const rSclera = 14.5;
    const rScleraWrap = 18.2;

    const animeEyePt = (
      uOff: number,
      vOff: number,
      zRecess: number,
      gazeWeight = 0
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
      gazeWeight: number
    ): HeadPoint3D[] => {
      const arr: HeadPoint3D[] = [];
      for (let i = 0; i < SECS; i++) {
        const a = (i / SECS) * Math.PI * 2;
        arr.push(
          animeEyePt(
            Math.cos(a) * rad * xStretch,
            Math.sin(a) * rad * yStretch + yShift,
            zRecess,
            gazeWeight
          )
        );
      }
      return arr;
    };

    // Prato côncavo Follow-Me: pupila no ponto mais recuado (-5.4px), íris subindo até a borda limbal (-1.2px)
    // e esclera nivelada com o plano anime da pálpebra (-0.6px -> -2.8px nas extremidades da órbita).
    const pEyeCenter = animeEyePt(0, irisYCenter, -5.4, 1.0);
    const rpPupil = makeAnimeEyeLoop(rPupil, irisXScale * 0.90, irisYScale * 1.04, irisYCenter + 0.15, -5.0, 1.0);
    const rpPupilRim = makeAnimeEyeLoop(rPupilRim, irisXScale * 0.93, irisYScale * 1.03, irisYCenter + 0.1, -4.4, 0.96);
    const rpIrisIn = makeAnimeEyeLoop(rIrisIn, irisXScale, irisYScale, irisYCenter, -3.2, 0.84);
    const rpIrisOut = makeAnimeEyeLoop(rIrisOut, irisXScale * 1.02, irisYScale * 1.01, irisYCenter, -1.9, 0.58);
    const rpLimbal = makeAnimeEyeLoop(rLimbal, irisXScale * 1.03, irisYScale * 1.01, irisYCenter, -1.1, 0.28);
    const rpSclera = makeAnimeEyeLoop(rSclera, 1.18, 0.88, 0.0, -0.55, 0);
    const rpScleraWrap = makeAnimeEyeLoop(rScleraWrap, 1.32, 0.96, 0.0, -2.6, 0);
    const eyeOpts = { layer: 'eyes' as Genshin2DLayerId, role: 'base' as VectorPassRole, noRemesh: true };

    for (let i = 0; i < SECS; i++) {
      const ni = (i + 1) % SECS;
      const aMid = ((i + 0.5) / SECS) * Math.PI * 2;
      const sinA = Math.sin(aMid);
      const isTopShadow = sinA > 0.34;
      const isUpperMid = sinA > 0.02 && sinA <= 0.34;
      const isLowerCrescent = sinA < -0.26;
      const isBottomGlow = sinA < -0.58;

      const irisInnerCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisOuter
          : isBottomGlow
            ? PAL.irisGlow
            : isLowerCrescent
              ? PAL.irisBright
              : PAL.irisMid;
      const irisOuterCol = isTopShadow
        ? PAL.irisTopDark
        : isUpperMid
          ? PAL.irisOuter
          : isLowerCrescent
            ? PAL.irisBright
            : PAL.irisMid;

      // Pupila oval vertical anime + anel quente suave ao redor da pupila (cor uniforme por setor -> zero zigue-zague!)
      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], PAL.pupil, 1, [0, 0, 1], eyeOpts);
      const pupilRimCol = isTopShadow ? PAL.pupil : isUpperMid ? PAL.irisTopDark : PAL.pupilRim;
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
        eyeOpts
      );
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerCol, irisInnerCol, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterCol, irisOuterCol, 1, false, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], PAL.irisTopDark, PAL.inkDark, 1, true, [0, 0, 1], eyeOpts);

      // Esclera limpa anime com sombra fria suave projetada sob os cílios superiores
      const scleraCol = sinA > 0.30 ? PAL.scleraShade : PAL.scleraLit;
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraCol, scleraCol, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], PAL.scleraShade, PAL.scleraDeep, 1, true, [0, 0, 1], eyeOpts);
    }

    // Brilhos especulares anime ovais suaves (8 setores) flutuando no plano da córnea -> efeito vítreo HoYoverse!
    const makeCatchOval = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      hex: string,
      zBoost: number,
      gazeW: number
    ) => {
      const center = animeEyePt(cx, cy, zBoost, gazeW);
      const O_SECS = 8;
      const ring: HeadPoint3D[] = [];
      for (let k = 0; k < O_SECS; k++) {
        const a = (k / O_SECS) * Math.PI * 2;
        ring.push(animeEyePt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, zBoost, gazeW));
      }
      for (let k = 0; k < O_SECS; k++) {
        const nk = (k + 1) % O_SECS;
        b.paintTri(center, ring[k], ring[nk], hex, 1, [0, 0, 1], eyeOpts);
      }
    };
    // Brilho principal oval superior-esquerdo + brilho secundário inferior-direito + pontinho vítreo superior
    makeCatchOval(-3.1, 3.0, 2.05, 1.65, PAL.catchlight, -1.35, 0.55);
    makeCatchOval(3.2, -3.0, 1.10, 0.90, PAL.catchlightWarm, -1.55, 0.62);
    makeCatchOval(3.6, 2.3, 0.62, 0.58, PAL.catchlight, -1.45, 0.50);

    // 1E. Planos infraorbitais e zigomáticos (tom limpo contínuo!)
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, PAL.skinBase, 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, PAL.skinBase, PAL.skinWarm, 0, true, outHint);

    // 1F. Nariz 3D Esculpido Limpo (mesmo tom luminoso da pele + sombra delicada sob a ponta!)
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, PAL.skinBase, 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, PAL.skinWarm, 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, PAL.skinBase, 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, PAL.skinShadow, 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, PAL.skinShadow, 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, PAL.skinWarm, 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, PAL.skinShadow, 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, PAL.skinWarm, 0, [0, -0.4, 0.9]);

    // 1G. Bochechas, mandíbula e queixo (pele anime uniforme e limpa!)
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, PAL.skinBase, 0, outHint);
    b.paintFacet(underEyeMid, underEyeOut, cheekZygo, cheekHi, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekZygo, cheekLow, cheekHollow, cheekHi, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, PAL.skinWarm, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, PAL.skinBase, PAL.skinWarm, 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, PAL.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, PAL.skinBase, 0, outHint);
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, PAL.skinWarm, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, PAL.skinBase, 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, PAL.skinBase, PAL.skinWarm, 0, true, outHint);

    // Filtro nasal e pele ao redor dos lábios
    b.paintTri(pNoseBase, noseWing, nasoLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, PAL.skinBase, 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1H. Boca Anime 3D Delicada + Traço de Sorriso Suave + Cavidade Oral Interna (dentes recuados sem vazar!)
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, PAL.lipUpper, PAL.lipUpperDark, 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, PAL.lipLowerLit, PAL.lipLower, 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, PAL.lipLowerLit, 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, PAL.skinWarm, 0, outHint);

    // Linha delicada da boca fechada/sorriso anime (move junto com upperLipWeight e mouthCornerSide!)
    const smileLineOpts = { layer: 'headFace' as Genshin2DLayerId, role: 'innerLine' as VectorPassRole, isLip: true, noRemesh: true };
    const slTop0 = pt(0, pMouthSeamUp.p[1] + 0.45, pMouthSeamUp.p[2] + 0.65, pMouthSeamUp.w);
    const slBot0 = pt(0, pMouthSeamUp.p[1] - 0.45, pMouthSeamUp.p[2] + 0.65, pMouthSeamUp.w);
    const slTop1 = pt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] + 0.4, mouthSeamSideUp.p[2] + 0.65, mouthSeamSideUp.w);
    const slBot1 = pt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] - 0.35, mouthSeamSideUp.p[2] + 0.65, mouthSeamSideUp.w);
    const slTip = pt(mouthCorner.p[0] * 0.96, mouthCorner.p[1] + 0.55, mouthCorner.p[2] + 0.7, mouthCorner.w);
    b.paintFacet(slTop0, slTop1, slBot1, slBot0, PAL.lipSeam, PAL.lipSeam, 0, true, outHint, smileLineOpts);
    b.paintTri(slTop1, slTip, slBot1, PAL.lipSeam, 0, outHint, smileLineOpts);

    // Cavidade oral interna (revelada somente ao abrir a boca com `Boca 3D`!)
    const innerMouthZ = zLips - 12.0;
    const innerUpMid = pt(0, pMouthSeamUp.p[1] + 2.6, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 });
    const innerUpSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 1.8, innerMouthZ - 2.0, { sideSign: sgn, mouthCavityDepth: 1 });
    const innerLoMid = pt(0, pMouthSeamLo.p[1] - 4.0, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 });
    const innerLoSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 3.0, innerMouthZ - 2.0, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 });
    const oralOpts = { layer: 'headFace' as Genshin2DLayerId, role: 'shade' as VectorPassRole, noRemesh: true };
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, PAL.oralDark, PAL.oralMid, 5, true, [0, 0, 1], oralOpts);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, PAL.oralMid, PAL.oralDark, 5, true, [0, -0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, PAL.oralDark, 5, [0, -0.6, 0.8], oralOpts);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, PAL.oralMid, PAL.tongue, 5, true, [0, 0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, PAL.oralDark, 5, [0, 0.6, 0.8], oralOpts);

    // Dentes recuados atrás dos lábios fechados (`zLips - 6.8` — zero pixel branco vazando em repouso!)
    const teethZ = zLips - 6.8;
    const tUp0 = pt(0, pMouthSeamUp.p[1] + 1.8, teethZ, { mouthCavityDepth: 1 });
    const tUp1 = pt(sgn * 6.0, pMouthSeamUp.p[1] + 1.6, teethZ - 1.5, { mouthCavityDepth: 1 });
    const tLo0 = pt(0, pMouthSeamUp.p[1] - 1.2, teethZ - 0.2, { mouthCavityDepth: 1 });
    const tLo1 = pt(sgn * 5.8, pMouthSeamUp.p[1] - 1.0, teethZ - 1.6, { mouthCavityDepth: 1 });
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, PAL.teethLit, PAL.teethShade, 5, true, [0, 0, 1], oralOpts);

    // ==================== 2. CALOTA CRANIANA OVAL ANATÔMICA 360° (OVAL DE CIMA, OCCIPITAL DESCENDO ATRÁS DA ORELHA E NUCA!) ====================
    // Anel 1 — Cúpula superior arredondada (ZERO quina quadrada vista de cima ou de costas!)
    const pFrontDome = pt(sgn * 38.0, 128.5, 25.5, { sideSign: sgn });
    const pTopLateral = pt(sgn * 42.0, 138.0, -6.0, { sideSign: sgn });
    const pParietalUpSide = pt(sgn * 36.5, 127.0, -37.5, { sideSign: sgn });

    // Anel 2 — Parietal / Têmpora superior (elipse suave anatômica — maior largura atrás das têmporas)
    const pTempleUpper = pt(sgn * 65.5, 96.0, 12.0, { sideSign: sgn });
    const pParietalBoss = pt(sgn * 64.5, 94.0, -24.0, { sideSign: sgn });
    const pOcciputHiSide = pt(sgn * 44.0, 95.0, -54.0, { sideSign: sgn });

    // Anel 3 — Temporal médio / Protuberância Occipital (na altura dos olhos/topo da orelha!)
    const pTemporalMid = pt(sgn * 69.0, 56.0, 0.0, { sideSign: sgn });
    const pTemporalBack = pt(sgn * 64.0, 52.0, -35.5, { sideSign: sgn });
    const pOcciputSide = pt(sgn * 42.0, 49.0, -63.5, { sideSign: sgn });

    // Anel 4 — Volume Occipital Inferior + Região Mastoide (desce cheio atrás da orelha até o lóbulo!)
    const pMastoidMid = pt(sgn * 55.5, 11.0, -31.5, { sideSign: sgn });
    const pOcciputLoSide = pt(sgn * 36.0, 9.0, -56.0, { sideSign: sgn });

    // Anel 5 — Base Suboccipital / Mastoide Inferior (dobra anatômica por baixo do crânio até a nuca!)
    const pMastoid = pt(sgn * 45.0, -13.5, -18.5, { sideSign: sgn });
    const pSubOcciputSide = pt(sgn * 27.5, -17.0, -37.5, { sideSign: sgn });
    const pNapeSide = pt(sgn * 20.5, napeY, zNape + 4.0, { sideSign: sgn });

    // Cúpula superior + transição parietal oval (0 quinas!)
    b.paintFacet(pHairlineMid, foreheadCorner, pFrontDome, pCrownFront, PAL.skullFront, PAL.skullCrown, 2, true, [sgn * 0.3, 0.78, 0.52]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, PAL.skullCrown, PAL.skullCrown, 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, PAL.skullCrown, PAL.skullSide, 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pFrontDome, PAL.skullFront, 2, [sgn * 0.72, 0.45, 0.5]);
    b.paintFacet(pFrontDome, pTempleUpper, pParietalBoss, pTopLateral, PAL.skullCrown, PAL.skullSide, 2, true, [sgn * 0.82, 0.55, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputHiSide, pParietalUpSide, PAL.skullSide, PAL.skullSide, 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputHiSide, pOcciputHiMid, pParietalMid, PAL.skullSide, PAL.skullOcciput, 2, false, [sgn * 0.3, 0.5, -0.82]);

    // Faixa temporal -> boss occipital
    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, PAL.skullFront, PAL.skullSide, 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, PAL.skullSide, PAL.skullSide, 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, PAL.skullSide, PAL.skullOcciput, 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, PAL.skullOcciput, PAL.skullOcciput, 2, false, backHint);

    // Anel de encaixe da orelha soldado diretamente na parede lateral cheia do crânio!
    const earRootTop = pt(lerp(templeLow.p[0], pTemporalMid.p[0], 0.45), 32.5, zEarBase + 6.5, { sideSign: sgn });
    const earRootMid = pt(lerp(cheekZygo.p[0], pTemporalMid.p[0], 0.42), 14.0, zEarBase + 6.0, { sideSign: sgn });
    const earRootBot = pt(lerp(cheekLow.p[0], pMastoid.p[0], 0.24), -5.0, zEarBase + 3.0, { sideSign: sgn });
    const earRootBackTop = pt(lerp(earRootTop.p[0], pTemporalMid.p[0], 0.45), 30.5, zEarBase - 5.0, { sideSign: sgn });
    const earRootBackBot = pt(lerp(earRootBot.p[0], pMastoidMid.p[0], 0.36), -4.5, zEarBase - 6.0, { sideSign: sgn });

    b.paintTri(templeHigh, templeLow, pTemporalMid, PAL.skullSide, 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, PAL.skullSide, 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, PAL.skinWarm, PAL.skinWarm, 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, PAL.skinWarm, PAL.skinShadow, 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, PAL.skinShadow, 2, [sgn * 0.85, -0.25, 0.25]);

    // Faixa atrás da orelha + volume cheio do occipital inferior (`pMastoidMid -> pOcciputLoSide -> pOcciputLoMid`)
    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, PAL.skullSide, 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, PAL.skullSide, 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, PAL.skullSide, PAL.skullOcciput, 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, PAL.skullOcciput, PAL.skullOcciput, 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, PAL.skullOcciput, PAL.skullOcciput, 2, true, [sgn * 0.25, -0.18, -0.95]);

    // Dobra suboccipital anatômica por baixo do crânio entrando na nuca (`pMastoid -> pSubOcciputSide -> pSubOcciputMid -> pNape`)
    b.paintTri(jawAngle, pMastoid, earRootBot, PAL.skinShadow, 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, PAL.skullOcciput, 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, PAL.skullOcciput, 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, PAL.skullOcciput, PAL.skullBase, 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, PAL.skullOcciput, PAL.skullBase, 2, true, [sgn * 0.2, -0.58, -0.78]);

    b.paintTri(pMastoid, jawAngle, neckTop, PAL.skinUnderChin, 2, [sgn * 0.72, -0.55, 0.15]);
    b.paintTri(pMastoid, neckTop, pNapeSide, PAL.skullBase, 2, [sgn * 0.65, -0.5, -0.55]);
    b.paintTri(pSubOcciputSide, pMastoid, pNapeSide, PAL.skullBase, 2, [sgn * 0.48, -0.6, -0.65]);
    b.paintFacet(pSubOcciputMid, pSubOcciputSide, pNapeSide, pNapeMid, PAL.skullBase, PAL.skinUnderChin, 2, true, [sgn * 0.2, -0.65, -0.72]);

    // Plano submentoniano (piso horizontal real sob o queixo/mandíbula conectando ao pescoço!)
    b.paintTri(pChinTip, chinSide, pUnderChin, PAL.skinUnderChin, 4, [0, -0.95, 0.25]);
    b.paintFacet(chinSide, jawLow, neckTop, pUnderChin, PAL.skinShadow, PAL.skinUnderChin, 4, true, [sgn * 0.35, -0.88, 0.25]);
    b.paintTri(jawLow, jawAngle, neckTop, PAL.skinUnderChin, 4, [sgn * 0.6, -0.75, 0.1]);

    // ==================== 3. ORELHAS 3D ESCULPIDAS SOLDADAS SEM FRESTAS ====================
    const earTop = pt(sgn * 74.0, 38.0, zEarBase - 5.5, { sideSign: sgn });
    const earOuterHi = pt(sgn * 78.5, 29.0, zEarBase - 9.8, { sideSign: sgn });
    const earOuterMid = pt(sgn * 77.5, 14.5, zEarBase - 10.5, { sideSign: sgn });
    const earOuterLo = pt(sgn * 73.5, 1.5, zEarBase - 7.0, { sideSign: sgn });
    const earLobe = pt(sgn * 66.5, -9.5, zEarBase - 1.5, { sideSign: sgn });

    const earAntiHi = pt(lerp(earRootTop.p[0], earOuterHi.p[0], 0.55), lerp(earTop.p[1], earOuterHi.p[1], 0.58), zEarBase - 3.0, { sideSign: sgn });
    const earAntiLo = pt(lerp(earRootBot.p[0], earOuterLo.p[0], 0.56), lerp(earOuterMid.p[1], earLobe.p[1], 0.48), zEarBase - 2.0, { sideSign: sgn });
    const earConcha = pt(lerp(earRootMid.p[0], earOuterMid.p[0], 0.34), earOuterMid.p[1] - 0.8, zEarBase - 6.5, { sideSign: sgn });
    const earTragus = pt(earRootMid.p[0] + sgn * 2.2, earRootMid.p[1] - 1.0, earRootMid.p[2] - 1.2, { sideSign: sgn });
    const earBackMid = pt(lerp(earRootBackTop.p[0], earOuterMid.p[0], 0.46), earOuterMid.p[1], zEarBase - 13.5, { sideSign: sgn });

    // Face anterior da orelha (hélice, anti-hélice, concha, tragus e lóbulo)
    b.paintTri(earRootTop, earTop, earAntiHi, PAL.earLit, 3, [sgn * 0.4, 0.25, 0.88]);
    b.paintTri(earTop, earOuterHi, earAntiHi, PAL.earLit, 3, [sgn * 0.45, 0.18, 0.88]);
    b.paintTri(earOuterHi, earOuterMid, earAntiHi, PAL.earLit, 3, [sgn * 0.48, 0.08, 0.88]);
    b.paintFacet(earOuterMid, earOuterLo, earAntiLo, earAntiHi, PAL.earLit, PAL.earAnti, 3, true, [sgn * 0.45, 0.0, 0.88]);
    b.paintTri(earRootTop, earAntiHi, earConcha, PAL.earConcha, 3, [sgn * 0.3, 0.05, 0.95]);
    b.paintTri(earRootTop, earConcha, earTragus, PAL.earDeep, 3, [sgn * 0.3, 0.0, 0.95]);
    b.paintTri(earRootTop, earTragus, earRootMid, PAL.earLit, 3, [sgn * 0.4, 0.05, 0.9]);
    b.paintTri(earAntiHi, earAntiLo, earConcha, PAL.earConcha, 3, [sgn * 0.35, 0.0, 0.92]);
    b.paintTri(earTragus, earConcha, earAntiLo, PAL.earDeep, 3, [sgn * 0.3, -0.05, 0.95]);
    b.paintTri(earRootMid, earTragus, earRootBot, PAL.earAnti, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintTri(earTragus, earAntiLo, earRootBot, PAL.earConcha, 3, [sgn * 0.35, -0.1, 0.92]);
    b.paintFacet(earOuterLo, earLobe, earRootBot, earAntiLo, PAL.earLit, PAL.earAnti, 3, true, [sgn * 0.4, -0.2, 0.88]);

    // Dorso da orelha soldado à parede craniana
    b.paintTri(earRootTop, earRootBackTop, earTop, PAL.skinShadow, 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earTop, earRootBackTop, earBackMid, PAL.skinShadow, 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earTop, earBackMid, earOuterHi, PAL.skinShadow, 3, [sgn * 0.45, 0.15, -0.88]);
    b.paintTri(earOuterHi, earBackMid, earOuterMid, PAL.skinShadow, 3, [sgn * 0.46, 0.05, -0.88]);
    b.paintTri(earOuterMid, earBackMid, earOuterLo, PAL.skinDeepShadow, 3, [sgn * 0.45, -0.05, -0.88]);
    b.paintTri(earOuterLo, earBackMid, earLobe, PAL.skinDeepShadow, 3, [sgn * 0.4, -0.15, -0.88]);
    b.paintTri(earLobe, earBackMid, earRootBackBot, PAL.skinDeepShadow, 3, [sgn * 0.35, -0.2, -0.88]);
    b.paintTri(earLobe, earRootBackBot, earRootBot, PAL.skinDeepShadow, 3, [sgn * 0.3, -0.25, -0.88]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, PAL.skinDeepShadow, 3, [sgn * 0.35, 0.0, -0.92]);

    // ==================== 4. PESCOÇO FEMININO ESBELTO EM CURVA C (ENCAIXE LIMPO NA FOSSA CLAVICULAR) ====================
    const throatUpper = pt(0, -37.2, zThroat + 2.0);
    const throatMid = pt(0, -59.0, zThroat);
    const throatBase = pt(0, -82.0, zThroat + 7.0); // (0, -82 / y=402, Z=+23.0) — casa tangencialmente com a fossa clavicular!
    const neckRootFront = pt(0, -90.0, 24.5);       // Recuado dentro do tórax (+29.8 em y=410) — zero bloco sobre a clavícula!

    const scmTop = pt(neckTop.p[0] * 0.62, -41.0, zThroat - 1.5, { sideSign: sgn });
    const scmMid = pt(neckMid.p[0] * 0.52, -59.5, zThroat - 0.5, { sideSign: sgn });
    const scmBot = pt(neckBase.p[0] * 0.50, -82.0, zThroat + 3.0, { sideSign: sgn });
    const neckRootFrontSide = pt(sgn * 19.0, -90.0, 15.5, { sideSign: sgn });

    const neckUpperY = lerp(pNapeMid.p[1], neckMid.p[1], 0.48);
    const neckUpperSide = pt(lerp(neckTop.p[0], neckMid.p[0], 0.48), neckUpperY, lerp(neckTop.p[2], neckMid.p[2], 0.48), { sideSign: sgn });
    const neckBackUpperMid = pt(0, neckUpperY, zNape + 1.5);
    const neckBackUpperSide = pt(sgn * 18.5, neckUpperY, zNape + 4.5, { sideSign: sgn });
    const neckBackMid = pt(0, -59.0, zNeckBack);
    const neckBackSide = pt(neckMid.p[0] * 0.86, -59.0, zNeckBack + 4.5, { sideSign: sgn });
    const neckBackBaseMid = pt(0, -82.0, -28.0);    // Casa tangencialmente com a base cervical posterior (-27.6 em y=402)!
    const neckBackBaseSide = pt(neckBase.p[0] * 0.86, -82.0, -22.5, { sideSign: sgn });
    const neckRootBackMid = pt(0, -90.0, -28.2);    // Recuado dentro das costas superiores (-30.2 em y=410)
    const neckRootBackSide = pt(sgn * 22.0, -90.0, -21.5, { sideSign: sgn });

    // Frente e laterais do pescoço esbelto (camada bodySkin na metade inferior para harmonia com o tronco)
    const neckOpts = { layer: 'bodySkin' as Genshin2DLayerId };
    b.paintFacet(pUnderChin, neckTop, scmTop, throatUpper, PAL.skinUnderChin, PAL.skinShadow, 4, true, [sgn * 0.2, -0.15, 0.95], neckOpts);
    b.paintFacet(throatUpper, scmTop, scmMid, throatMid, PAL.skinShadow, PAL.skinWarm, 4, true, [sgn * 0.15, 0, 0.98], neckOpts);
    b.paintFacet(neckTop, neckUpperSide, scmMid, scmTop, PAL.skinShadow, PAL.skinWarm, 4, false, [sgn * 0.7, 0, 0.7], neckOpts);
    b.paintTri(neckUpperSide, neckMid, scmMid, PAL.skinWarm, 4, [sgn * 0.72, 0, 0.68], neckOpts);
    b.paintFacet(throatMid, scmMid, scmBot, throatBase, PAL.skinLit, PAL.skinBase, 4, true, [sgn * 0.15, 0, 0.98], neckOpts);
    b.paintFacet(neckMid, neckBase, scmBot, scmMid, PAL.skinWarm, PAL.skinBase, 4, false, [sgn * 0.72, 0, 0.68], neckOpts);

    // Raiz compacta da base do pescoço entrando suavemente na fossa clavicular (`Y = -82..-90`, zero saia sobre as clavículas!)
    b.paintFacet(throatBase, scmBot, neckRootFrontSide, neckRootFront, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.15, 0.1, 0.98], neckOpts);
    b.paintFacet(scmBot, neckBase, neckRootSide, neckRootFrontSide, PAL.skinBase, PAL.skinWarm, 4, false, [sgn * 0.65, 0.15, 0.74], neckOpts);

    // Costas do pescoço em curva cervical C suave -> base do trapézio
    b.paintFacet(pNapeMid, pNapeSide, neckBackUpperSide, neckBackUpperMid, PAL.skinShadow, PAL.skinWarm, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(pNapeSide, neckTop, neckUpperSide, neckBackUpperSide, PAL.skinShadow, PAL.skinWarm, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackUpperMid, neckBackUpperSide, neckBackSide, neckBackMid, PAL.skinWarm, PAL.skinBase, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(neckBackUpperSide, neckUpperSide, neckMid, neckBackSide, PAL.skinWarm, PAL.skinBase, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackMid, neckBackSide, neckBackBaseSide, neckBackBaseMid, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(neckBackSide, neckMid, neckBase, neckBackBaseSide, PAL.skinWarm, PAL.skinBase, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackBaseMid, neckBackBaseSide, neckRootBackSide, neckRootBackMid, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.2, 0.1, -0.97], neckOpts);
    b.paintFacet(neckBackBaseSide, neckBase, neckRootSide, neckRootBackSide, PAL.skinBase, PAL.skinWarm, 4, false, [sgn * 0.7, 0.15, -0.68], neckOpts);

    // Guias das aberturas funcionais (olhos e boca) para o botão `4. Aberturas (Olhos/Boca)`
    const eyeGuideLoop = lidLoop.map((lp) => lp.p);
    for (let i = 0; i < eyeGuideLoop.length; i++) {
      const a = eyeGuideLoop[i];
      const c = eyeGuideLoop[(i + 1) % eyeGuideLoop.length];
      landmarkPoints3D.push({ id: `eye_${sgn}_${i}`, pos: [a[0], a[1], a[2] + 1.2], color: 'eyes' });
      landmarkWireSegments3D.push({
        a: [a[0], a[1], a[2] + 1.2],
        b: [c[0], c[1], c[2] + 1.2],
      });
    }
    const mouthGuide = [pMouthSeamUp.p, mouthSeamSideUp.p, mouthCorner.p, mouthSeamSideLo.p, pMouthSeamLo.p];
    for (let i = 0; i < mouthGuide.length - 1; i++) {
      const a = mouthGuide[i];
      const c = mouthGuide[i + 1];
      landmarkPoints3D.push({ id: `mouth_${sgn}_${i}`, pos: [a[0], a[1], a[2] + 1.4], color: 'mouth' });
      landmarkWireSegments3D.push({
        a: [a[0], a[1], a[2] + 1.4],
        b: [c[0], c[1], c[2] + 1.4],
      });
    }
  }

  // ==================== 5. REMALHAGEM ADAPTATIVA BOTSCH-KOBBELT (CRÂNIO + ROSTO + ORELHAS + PESCOÇO) ====================
  const remeshInput: RawHeadTri[] = [];
  const directOutput: RawHeadTri[] = [];
  for (let i = 0; i < b.tris.length; i++) {
    if (b.tris[i].noRemesh) directOutput.push(b.tris[i]);
    else remeshInput.push(b.tris[i]);
  }

  const remeshedShell = remeshHeadShellAdaptive(remeshInput, 3);
  const allHeadTris = remeshedShell.concat(directOutput);

  const triangles: CurvedFlowTriangle3D[] = [];
  const toArtVert = (pos: Vec3, w: HeadRigMeta): ArticulatedVertex3D => ({
    rest: [pos[0], pos[1], pos[2]],
    jawWeight: w.jawWeight,
    upperLipWeight: w.upperLipWeight,
    lowerLipWeight: w.lowerLipWeight,
    mouthCornerSide: w.mouthCornerSide,
    mouthCavityDepth: w.mouthCavityDepth,
    eyelidWeight: w.eyelidWeight,
    eyeGazeWeight: w.eyeGazeWeight,
  });

  for (let i = 0; i < allHeadTris.length; i++) {
    const tr = allHeadTris[i];
    triangles.push({
      a: toArtVert(tr.a, tr.wa),
      b: toArtVert(tr.b, tr.wb),
      c: toArtVert(tr.c, tr.wc),
      layer: tr.layer,
      role: tr.role,
      colorLin: hexToLinearRgb(tr.hex),
      explodeZ: tr.layer === 'eyes' ? 35 : 0,
      parkedOffset3D: [0, 0, 0],
    });
  }

  return {
    triangles,
    landmarkPoints3D,
    landmarkWireSegments3D,
  };
}
