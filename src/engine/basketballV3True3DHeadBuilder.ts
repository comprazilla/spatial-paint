/**
 * Construtor 3D Verdadeiro da Cabeça, Rosto Pintado, Olhos Anime/Comic "Follow-Me",
 * Orelhas Esculpidas e Pescoço Cilíndrico-C Rotacionável — Basquete V3 (Estilo Índigo).
 *
 * Arquitetura idêntica ao pipeline da Índigo (`genshinTrue3DHeadBuilder.ts`):
 *  - ZERO Marching Cubes e ZERO primitivas SDF ("boneco de massinha");
 *  - Pintura direta de facetas anatômicas (`paintFacet` / `paintTri`) com cores de base,
 *    sombra cel (lateral do nariz, abaixo do lábio, zigomático, submento) e traços (`innerLine`);
 *  - Remalhagem Isotrópica Adaptativa Botsch-Kobbelt + PN-Hermite (`remeshHeadShellAdaptive`)
 *    com Edge Flip equilátero e relaxamento tangencial (zero T-junctions, malha limpa igual à Índigo);
 *  - Olhos em prato côncavo "Follow-Me" com íris castanho-âmbar em camadas, pupila, brilhos especulares,
 *    cílios superiores/inferiores e cavidade orbital selada;
 *  - Transição occipital -> suboccipital -> nuca -> coluna cervical cilíndrica-C 100% contínua
 *    (sem degrau horizontal na nuca), permitindo rotação humana real do pescoço (`headYaw` / `headPitch`).
 */

export type HeadV3Vec3 = [number, number, number];
type Vec3 = HeadV3Vec3;

export type BasketballV3LayerId =
  | 'bodySkin'
  | 'headFace'
  | 'eyes'
  | 'headband'
  | 'hairAfro'
  | 'jersey'
  | 'shorts'
  | 'wristband'
  | 'socks'
  | 'sneakers';

export type BasketballV3PassRole = 'base' | 'shade' | 'innerLine' | 'outerLine';

export interface HeadV3RigMeta {
  sideSign?: -1 | 0 | 1;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  lowerLidWeight?: number;
  eyeGazeWeight?: number;
  /** Peso de rotação da cabeça/pescoço (0 na base da clavícula Y=1005 -> 1.0 no crânio Y>=1052) */
  headRotWeight?: number;
}

export interface HeadV3Point3D {
  p: Vec3;
  w: HeadV3RigMeta;
}

export interface RawHeadV3Tri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: HeadV3RigMeta;
  wb: HeadV3RigMeta;
  wc: HeadV3RigMeta;
  hex: string;
  /** 0 = face, 1 = eye/socket, 2 = cranium, 3 = ear, 4 = neck/collar, 5 = oral interior */
  zone: number;
  layer: BasketballV3LayerId;
  role: BasketballV3PassRole;
  isBrow?: boolean;
  isSocket?: boolean;
  isLash?: boolean;
  isLip?: boolean;
  noRemesh?: boolean;
}

export interface ArticulatedV3Vertex3D {
  rest: [number, number, number];
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  lowerLidWeight?: number;
  eyeGazeWeight?: number;
  headRotWeight?: number;
  armSide?: -1 | 0 | 1;
  armWeight?: number;
  fingerSide?: -1 | 0 | 1;
  fingerIdx?: 0 | 1 | 2 | 3 | 4;
  phalanxWeight?: number;
  knucklePivot?: [number, number, number];
  curlAxis?: [number, number, number];
  legSide?: -1 | 0 | 1;
  legWeight?: number;
  shinWeight?: number;
  clothDrapeWeight?: number;
}

export interface CurvedFlowV3Triangle3D {
  a: ArticulatedV3Vertex3D;
  b: ArticulatedV3Vertex3D;
  c: ArticulatedV3Vertex3D;
  layer: BasketballV3LayerId;
  role: BasketballV3PassRole;
  colorLin: [number, number, number];
}

export const BASKETBALL_V3_HEAD_PAL = {
  skinHighlight: '#d19264',
  skinLit: '#c9895b',
  skinBase: '#c28153',
  skinWarm: '#b77548',
  skinCheekShade: '#a6653b',
  skinShadow: '#985a33',
  skinDeepShadow: '#824926',
  skinUnderChin: '#784221',
  skullCrown: '#b77548',
  skullFront: '#c28153',
  skullSide: '#b47245',
  skullOcciput: '#a16137',
  skullBase: '#8b4f29',
  earLit: '#c07e50',
  earAnti: '#a8673c',
  earConcha: '#8f522b',
  earDeep: '#743e1c',
  eyeSocketDark: '#7a4424',
  caruncle: '#c97b63',
  scleraLit: '#f8f6f2',
  scleraShade: '#d8d4ce',
  scleraDeep: '#bab5ae',
  irisTopDark: '#241208',
  irisOuter: '#4a2611',
  irisMid: '#7c431e',
  irisBright: '#a85f2c',
  irisGlow: '#c9783b',
  pupilRim: '#2d160a',
  pupil: '#120a07',
  catchlight: '#ffffff',
  catchlightWarm: '#fff8e8',
  inkDark: '#1c120d',
  inkBrow: '#23160f',
  inkBrowDark: '#180f0a',
  inkCrease: '#5c341d',
  inkSoft: '#4a2916',
  lipUpper: '#965537',
  lipUpperDark: '#82472c',
  lipLowerLit: '#b56e4c',
  lipLower: '#a35f3f',
  lipSeam: '#381c11',
  oralDark: '#3d1518',
  oralMid: '#5e2227',
  tongue: '#a84c54',
  teethLit: '#faf6f0',
  teethShade: '#e2dad0',
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hexToLinearRgbV3(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const sr = ((n >> 16) & 255) / 255;
  const sg = ((n >> 8) & 255) / 255;
  const sb = (n & 255) / 255;
  const toLin = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return [toLin(sr), toLin(sg), toLin(sb)];
}

function computeAutoHeadRotWeight(y: number): number {
  // Rotação suave do pescoço: 0 na base clavicular (Y=1005) -> 0.5 no meio do pescoço (Y=1035) -> 1.0 na cabeça (Y>=1054)
  return smoothstep(1006, 1054, y);
}

function pt(x: number, y: number, z: number, w: HeadV3RigMeta = {}): HeadV3Point3D {
  return {
    p: [x, y, z],
    w: {
      ...w,
      headRotWeight: w.headRotWeight ?? computeAutoHeadRotWeight(y),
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

function lerpRigMeta(a: HeadV3RigMeta, b: HeadV3RigMeta, t = 0.5): HeadV3RigMeta {
  return {
    sideSign: a.sideSign || b.sideSign || 0,
    jawWeight: lerp(a.jawWeight ?? 0, b.jawWeight ?? 0, t),
    upperLipWeight: lerp(a.upperLipWeight ?? 0, b.upperLipWeight ?? 0, t),
    lowerLipWeight: lerp(a.lowerLipWeight ?? 0, b.lowerLipWeight ?? 0, t),
    mouthCornerSide: a.mouthCornerSide || b.mouthCornerSide || 0,
    mouthCavityDepth: lerp(a.mouthCavityDepth ?? 0, b.mouthCavityDepth ?? 0, t),
    eyelidWeight: lerp(a.eyelidWeight ?? 0, b.eyelidWeight ?? 0, t),
    lowerLidWeight: lerp(a.lowerLidWeight ?? 0, b.lowerLidWeight ?? 0, t),
    headRotWeight: lerp(a.headRotWeight ?? 1, b.headRotWeight ?? 1, t),
  };
}

export function createHeadV3FacetBuilder() {
  const tris: RawHeadV3Tri[] = [];

  const paintTri = (
    A: HeadV3Point3D,
    B: HeadV3Point3D,
    C: HeadV3Point3D,
    hex: string,
    zone: number,
    outHint: Vec3,
    opts?: {
      layer?: BasketballV3LayerId;
      role?: BasketballV3PassRole;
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
      layer: opts?.layer ?? (zone === 1 ? 'eyes' : zone === 4 ? 'bodySkin' : 'headFace'),
      role: opts?.role ?? 'base',
      isBrow: opts?.isBrow,
      isSocket: opts?.isSocket,
      isLash: opts?.isLash,
      isLip: opts?.isLip,
      noRemesh: opts?.noRemesh,
    });
  };

  const paintFacet = (
    A: HeadV3Point3D,
    B: HeadV3Point3D,
    C: HeadV3Point3D,
    D: HeadV3Point3D,
    hex1: string,
    hex2: string,
    zone: number,
    diagAC: boolean,
    outHint: Vec3,
    opts?: {
      layer?: BasketballV3LayerId;
      role?: BasketballV3PassRole;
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
 * Comprimento-alvo adaptativo das arestas na Remalhagem Botsch-Kobbelt (escala Y=1005..1225):
 *  - Triângulos amplos e suaves no crânio (10–13 unidades) e pescoço (8.5–10.5 unidades);
 *  - Triângulos médios na testa e bochechas (6–8.5 unidades);
 *  - Triângulos finos nos olhos, nariz, lábios e linha da mandíbula (3.2–4.8 unidades).
 */
function evalHeadV3AdaptiveEdgeLen(
  p: Vec3,
  w: HeadV3RigMeta,
  zone: number,
  isSocket: boolean,
  isLip: boolean
): number {
  if (isSocket) return 4.2;
  if (zone === 3) return 5.8; // orelhas esculpidas
  if (zone === 2) {
    const isBack = p[2] < -12 || p[1] > 1175;
    return isBack ? 12.5 : 9.5;
  }
  if (zone === 4) {
    return p[1] < 1025 ? 10.5 : 8.2;
  }
  if (isLip || (w.upperLipWeight ?? 0) > 0.3 || (w.lowerLipWeight ?? 0) > 0.3) {
    return 3.4;
  }
  if ((w.eyelidWeight ?? 0) > 0.25) {
    return 3.8;
  }
  // Nariz 3D central (Y = 1096..1142)
  if (Math.abs(p[0]) < 13 && p[1] > 1094 && p[1] < 1142 && p[2] > 48) {
    return 3.7;
  }
  // Testa
  if (p[1] > 1152) return 8.8;
  // Bochecha e mandíbula
  return 6.2;
}

interface RemeshV3Vert {
  p: Vec3;
  w: HeadV3RigMeta;
  isBoundary: boolean;
  isCorner: boolean;
  noFairing: boolean;
  zone: number;
  isSocket: boolean;
}

interface RemeshV3Tri {
  a: number;
  b: number;
  c: number;
  zone: number;
  hex: string;
  layer: BasketballV3LayerId;
  role: BasketballV3PassRole;
  isBrow?: boolean;
  isSocket?: boolean;
  isLip?: boolean;
  dead?: boolean;
}

/**
 * Remalhagem Isotrópica Adaptativa Botsch-Kobbelt em 3D real (idêntica à da Índigo):
 *  - Passo A: Divisão curva PN-Hermite das arestas longas (zero T-junctions)
 *  - Passo B: Edge Flip por qualidade equilátera
 *  - Passo C: Relaxamento tangencial + suavização orgânica preservando olhos, lábios, nariz e orelha
 */
export function remeshHeadV3ShellAdaptive(shellTris: RawHeadV3Tri[], iterations = 3): RawHeadV3Tri[] {
  if (shellTris.length === 0) return [];

  const verts: RemeshV3Vert[] = [];
  const tris: RemeshV3Tri[] = [];
  const vMap = new Map<string, number>();

  const getOrAddVert = (
    p: Vec3,
    w: HeadV3RigMeta,
    zone: number,
    isSocket: boolean,
    isLip: boolean
  ): number => {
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
        lowerLidWeight: Math.max(ev.w.lowerLidWeight ?? 0, w.lowerLidWeight ?? 0),
        headRotWeight: Math.max(ev.w.headRotWeight ?? 0, w.headRotWeight ?? 0),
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
      zone === 0 && Math.abs(p[0]) < 12 && p[1] > 1098 && p[1] < 1126 && p[2] > 58;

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
        const isSmoothZoneJoin =
          (t0.zone === 0 && t1.zone === 2) ||
          (t0.zone === 2 && t1.zone === 0) ||
          (t0.zone === 2 && t1.zone === 4) ||
          (t0.zone === 4 && t1.zone === 2) ||
          (t0.zone === 0 && t1.zone === 4) ||
          (t0.zone === 4 && t1.zone === 0);
        if (
          (t0.zone !== t1.zone && !isSmoothZoneJoin) ||
          t0.hex !== t1.hex ||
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
    // PASSO A: Divisão curva PN-Hermite (sem T-junctions)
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
        const targetL = evalHeadV3AdaptiveEdgeLen(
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
        const nextTris: RemeshV3Tri[] = [];
        const cloneTri = (base: RemeshV3Tri, a: number, b: number, c: number): RemeshV3Tri => ({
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

    // PASSO B: Edge Flip para máxima qualidade equilátera (preservando fronteiras de cor pintada!)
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
          t0.hex !== t1.hex ||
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

    // PASSO C: Relaxamento Tangencial + Fairing Orgânico Suave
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

  const out: RawHeadV3Tri[] = [];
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
 * Constrói a Cabeça 3D, Rosto Pintado, Olhos Castanho-Âmbar "Follow-Me", Orelhas Esculpidas
 * e Pescoço Cilíndrico-C Rotacionável 1:1 com a referência frontal do Jogador de Basquete.
 */
export function buildBasketballV3True3DHeadAndNeck(): {
  triangles: CurvedFlowV3Triangle3D[];
} {
  const b = createHeadV3FacetBuilder();
  const PAL = BASKETBALL_V3_HEAD_PAL;

  // ==================== ÂNCORAS SAGITAIS 3D (Calibradas 1:1 no Rosto Y=1055..1212 + +22% Volume Z) ====================
  const zHairline = 50.5;
  const zForehead = 56.5;
  const zGlabella = 56.0;
  const zNoseTip = 72.5;
  const zLips = 59.5;
  const zChin = 54.0;
  const zThroat = 29.0;
  const zCrownTop = -5.0;
  const zParietal = -38.0;
  const zOcciputHi = -58.5;
  const zOcciput = -64.0;
  const zOcciputLo = -54.0;
  const zSubOcciput = -37.0;
  const zNape = -29.0;
  const zNeckBack = -31.5;
  const zEarBase = -8.0;

  // Espinha facial central (`X = 0`, 1:1 com o scan da vista frontal)
  const pHairlineMid = pt(0, 1175.0, zHairline);
  const pForeheadMid = pt(0, 1162.0, zForehead);
  const pBrowCenter = pt(0, 1148.5, zGlabella + 1.0);
  const pNoseRadix = pt(0, 1139.0, zGlabella - 1.2);
  const pNoseBridge = pt(0, 1122.5, lerp(zGlabella, zNoseTip, 0.52));
  const pNoseTip = pt(0, 1106.5, zNoseTip);
  const pNoseUnderTip = pt(0, 1102.5, zNoseTip - 5.5);
  const pNoseBase = pt(0, 1098.8, zLips + 2.2);
  const pPhiltrum = pt(0, 1093.0, zLips + 1.0, { upperLipWeight: 0.25 });

  // Boca masculina definida + cavidade oral articulada (`Y = 1085`)
  const pCupidMid = pt(0, 1089.2, zLips + 2.2, { upperLipWeight: 0.85 });
  const pMouthSeamUp = pt(0, 1085.2, zLips + 1.5, { upperLipWeight: 1.0 });
  const pMouthSeamLo = pt(0, 1084.8, zLips + 1.3, { lowerLipWeight: 1.0, jawWeight: 0.72 });
  const pLipLoMid = pt(0, 1080.2, zLips + 1.4, { lowerLipWeight: 0.85, jawWeight: 0.85 });
  const pSubLabial = pt(0, 1074.5, zChin - 1.5, { jawWeight: 0.92 });
  const pChinFront = pt(0, 1063.5, zChin + 1.5, { jawWeight: 0.98 });
  const pChinTip = pt(0, 1055.0, zChin - 3.5, { jawWeight: 1.0 });
  // Plano submentoniano limpo entrando sob o queixo até a garganta (`Y = 1055 -> 1054`)
  const pUnderChin = pt(0, 1055.5, zThroat + 2.5, { jawWeight: 0.45 });

  // Espinha craniana anatômica 360° (embutida sob o cabelo afro Y=1175..1212 e descendo suavemente até a nuca sem degrau!)
  const crownY = 1210.0;
  const parietalY = 1198.0;
  const occiputHiY = 1168.0;
  const occiputY = 1132.0;
  const occiputLoY = 1096.0;
  const subOcciputY = 1072.0;
  const napeY = 1054.0;

  const pCrownFront = pt(0, 1198.0, 24.0);
  const pCrownTop = pt(0, crownY, zCrownTop);
  const pParietalMid = pt(0, parietalY, zParietal);
  const pOcciputHiMid = pt(0, occiputHiY, zOcciputHi);
  const pOcciputMid = pt(0, occiputY, zOcciput);
  const pOcciputLoMid = pt(0, occiputLoY, zOcciputLo);
  const pSubOcciputMid = pt(0, subOcciputY, zSubOcciput);
  const pNapeMid = pt(0, napeY, zNape);

  // Centros ópticos dos olhos castanho-âmbar ("Follow-Me", calibrados em X=±22.5, Y=1138.0)
  const eyeCenterZ = zGlabella - 15.5;
  const eyeCenterY = 1138.0;
  const eyeCenterXAbs = 22.5;

  for (const sgn of [1, -1] as const) {
    const outHint: Vec3 = [sgn * 0.25, 0.05, 1.0];
    const sideHint: Vec3 = [sgn * 0.72, 0.25, -0.35];
    const backHint: Vec3 = [sgn * 0.32, 0.1, -0.92];
    const ec: Vec3 = [sgn * eyeCenterXAbs, eyeCenterY, eyeCenterZ];

    // Perímetro facial 1:1 com a referência frontal (mandíbula atlética afilando para o queixo)
    const chinSide = pt(sgn * 14.5, 1056.8, zChin - 6.8, { jawWeight: 0.95, sideSign: sgn });
    const jawLow = pt(sgn * 31.0, 1067.5, zChin - 19.5, { jawWeight: 0.78, sideSign: sgn });
    const jawAngle = pt(sgn * 41.2, 1086.0, zEarBase + 14.0, { jawWeight: 0.45, sideSign: sgn });
    const cheekLow = pt(sgn * 43.2, 1104.0, zEarBase + 25.0, { jawWeight: 0.18, sideSign: sgn });
    const cheekZygo = pt(sgn * 45.0, 1122.0, zEarBase + 34.5, { sideSign: sgn });
    const templeLow = pt(sgn * 46.0, 1139.0, zEarBase + 36.0, { sideSign: sgn });
    const templeHigh = pt(sgn * 47.2, 1156.0, zEarBase + 37.0, { sideSign: sgn });
    const foreheadCorner = pt(sgn * 41.0, 1173.0, zHairline - 8.5, { sideSign: sgn });

    const foreheadMidSide = pt(
      lerp(0, templeHigh.p[0], 0.52),
      lerp(pForeheadMid.p[1], templeHigh.p[1], 0.35),
      zForehead - 7.8,
      { sideSign: sgn }
    );

    // Sobrancelhas masculinas firmes e expressivas (`Y = 1147..1152, X = ±9.5..38.5`)
    const browInBot = pt(sgn * 9.5, 1146.8, zGlabella + 1.0, { sideSign: sgn });
    const browInTop = pt(sgn * 9.8, 1150.2, zGlabella + 0.9, { sideSign: sgn });
    const browMidBot = pt(sgn * 22.5, 1149.2, zGlabella - 1.2, { sideSign: sgn });
    const browMidTop = pt(sgn * 22.8, 1152.6, zGlabella - 1.4, { sideSign: sgn });
    const browArchTop = pt(sgn * 33.5, 1151.4, zGlabella - 5.5, { sideSign: sgn });
    const browArchBot = pt(sgn * 32.8, 1148.5, zGlabella - 5.7, { sideSign: sgn });
    const browTail = pt(sgn * 39.2, 1145.8, zEarBase + 41.0, { sideSign: sgn });

    // Anel palpebral masculino amendoado (`X = ±12.5..33.8, Y = 1133..1143`)
    const eyeIn = pt(sgn * 12.6, 1136.8, eyeCenterZ + 8.2, { eyelidWeight: 0.12, sideSign: sgn });
    const eyeUpIn = pt(sgn * 17.5, 1141.8, eyeCenterZ + 11.4, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeUpMid = pt(sgn * 23.2, 1142.6, eyeCenterZ + 12.6, { eyelidWeight: 1.0, sideSign: sgn });
    const eyeUpOut = pt(sgn * 29.5, 1141.2, eyeCenterZ + 9.2, { eyelidWeight: 0.85, sideSign: sgn });
    const eyeOut = pt(sgn * 33.8, 1137.2, eyeCenterZ + 4.8, { eyelidWeight: 0.2, sideSign: sgn });
    const eyeWing = pt(sgn * 35.6, 1138.6, eyeCenterZ + 3.4, { eyelidWeight: 0.3, sideSign: sgn });
    const eyeLoOut = pt(sgn * 29.0, 1133.8, eyeCenterZ + 8.4, { lowerLidWeight: 0.78, sideSign: sgn });
    const eyeLoMid = pt(sgn * 22.8, 1133.0, eyeCenterZ + 11.4, { lowerLidWeight: 1.0, sideSign: sgn });
    const eyeLoIn = pt(sgn * 17.2, 1133.8, eyeCenterZ + 10.2, { lowerLidWeight: 0.72, sideSign: sgn });

    // Prega palpebral superior em 2 níveis
    const creaseIn = pt(lerp(eyeIn.p[0], browInBot.p[0], 0.44), lerp(eyeUpIn.p[1], browInBot.p[1], 0.45), eyeCenterZ + 9.2, { eyelidWeight: 0.36, sideSign: sgn });
    const creaseMid = pt(sgn * 23.0, 1145.8, eyeCenterZ + 10.8, { eyelidWeight: 0.42, sideSign: sgn });
    const creaseOut = pt(lerp(eyeUpOut.p[0], browArchBot.p[0], 0.45), lerp(eyeUpOut.p[1], browArchBot.p[1], 0.45), eyeCenterZ + 7.2, { eyelidWeight: 0.32, sideSign: sgn });
    const lidFoldIn = pt(lerp(creaseIn.p[0], eyeUpIn.p[0], 0.52), lerp(creaseIn.p[1], eyeUpIn.p[1], 0.52), eyeCenterZ + 10.8, { eyelidWeight: 0.72, sideSign: sgn });
    const lidFoldMid = pt(lerp(creaseMid.p[0], eyeUpMid.p[0], 0.52), lerp(creaseMid.p[1], eyeUpMid.p[1], 0.52), eyeCenterZ + 12.0, { eyelidWeight: 0.8, sideSign: sgn });
    const lidFoldOut = pt(lerp(creaseOut.p[0], eyeUpOut.p[0], 0.52), lerp(creaseOut.p[1], eyeUpOut.p[1], 0.52), eyeCenterZ + 8.8, { eyelidWeight: 0.7, sideSign: sgn });

    // Região infraorbital
    const underEyeIn = pt(eyeLoIn.p[0], eyeLoIn.p[1] - 4.6, eyeCenterZ + 11.4, { lowerLidWeight: 0.32, sideSign: sgn });
    const underEyeMid = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 5.2, eyeCenterZ + 11.6, { lowerLidWeight: 0.42, sideSign: sgn });
    const underEyeOut = pt(eyeLoOut.p[0] + sgn * 1.2, eyeLoOut.p[1] - 4.4, eyeCenterZ + 7.6, { lowerLidWeight: 0.32, sideSign: sgn });

    // Pirâmide nasal masculina 3D esculpida + sombra pintada lateral/inferior como na referência!
    const noseSideMid = pt(sgn * 6.2, 1123.0, lerp(zGlabella, zNoseTip, 0.42) - 3.5, { sideSign: sgn });
    const noseTipSide = pt(sgn * 4.2, pNoseTip.p[1] + 0.4, zNoseTip - 3.2, { sideSign: sgn });
    const noseAlarTop = pt(sgn * 8.2, 1104.2, zLips + 6.5, { sideSign: sgn });
    const noseWing = pt(sgn * 10.2, 1100.5, zLips + 4.8, { sideSign: sgn });
    const noseNostrilOut = pt(sgn * 6.4, 1099.6, zLips + 4.8, { sideSign: sgn });
    const noseNostrilDeep = pt(sgn * 5.2, 1100.4, zLips + 1.6, { sideSign: sgn });

    // Bochecha e plano mandibular masculino
    const cheekHi = pt(sgn * 29.5, 1108.0, zLips - 7.5, { sideSign: sgn });
    const cheekHollow = pt(sgn * 32.0, 1088.0, zLips - 14.5, { jawWeight: 0.35, sideSign: sgn });
    const nasoLabial = pt(lerp(noseWing.p[0], cheekHi.p[0], 0.42), 1094.0, zLips - 3.2, { sideSign: sgn });

    // Lábios masculinos definidos + cantos articulados (`Y = 1085, X = ±14.5`)
    const cupidPeak = pt(sgn * 5.2, 1089.4, zLips + 1.5, { upperLipWeight: 0.9, sideSign: sgn });
    const lipUpSide = pt(sgn * 10.4, 1087.2, zLips - 1.2, { upperLipWeight: 0.72, sideSign: sgn });
    const mouthCorner = pt(sgn * 14.5, 1085.2, zLips - 5.5, {
      mouthCornerSide: sgn,
      upperLipWeight: 0.42,
      lowerLipWeight: 0.42,
      jawWeight: 0.35,
      sideSign: sgn,
    });
    const mouthSeamSideUp = pt(sgn * 7.8, 1085.3, zLips + 0.5, { upperLipWeight: 0.92, sideSign: sgn });
    const mouthSeamSideLo = pt(sgn * 7.8, 1084.7, zLips + 0.3, { lowerLipWeight: 0.92, jawWeight: 0.68, sideSign: sgn });
    const lipLoSide = pt(sgn * 9.8, 1081.0, zLips - 1.8, { lowerLipWeight: 0.76, jawWeight: 0.8, sideSign: sgn });
    const chinMidSide = pt(lerp(0, chinSide.p[0], 0.62), lerp(pSubLabial.p[1], chinSide.p[1], 0.56), zChin - 2.8, {
      jawWeight: 0.94,
      sideSign: sgn,
    });

    // Coluna Cervical Masculina Cilíndrica-C (`Y = 1054 -> 1005`, mais estreita que a mandíbula `X = ±29.0..38.0` como na referência!)
    const neckTop = pt(sgn * 28.8, 1054.0, 1.5, { sideSign: sgn });
    const neckMid = pt(sgn * 31.2, 1038.0, -1.0, { sideSign: sgn });
    const neckBase = pt(sgn * 34.8, 1020.0, -2.0, { sideSign: sgn });
    const neckRootSide = pt(sgn * 39.5, 1005.0, -3.0, { sideSign: sgn });

    // ==================== 1. FACETAS PINTADAS DO ROSTO (SUPERFÍCIE UNIFORME ESTILO ÍNDIGO + SOMBRAS CEL INTENCIONAIS) ====================
    // 1A. Testa uniforme (sem xadrez de triângulos!)
    b.paintFacet(pHairlineMid, foreheadCorner, foreheadMidSide, pForeheadMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(foreheadCorner, templeHigh, browArchTop, foreheadMidSide, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(pForeheadMid, foreheadMidSide, browMidTop, browInTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(pForeheadMid, browInTop, pBrowCenter, PAL.skinBase, 0, outHint);
    b.paintTri(foreheadMidSide, browArchTop, browMidTop, PAL.skinBase, 0, outHint);
    b.paintFacet(templeHigh, templeLow, browTail, browArchTop, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1B. Sobrancelha pintada diretamente na malha
    b.paintFacet(browInTop, browMidTop, browMidBot, browInBot, PAL.inkBrow, PAL.inkBrow, 0, true, outHint, { isBrow: true });
    b.paintFacet(browMidTop, browArchTop, browArchBot, browMidBot, PAL.inkBrow, PAL.inkBrowDark, 0, true, outHint, { isBrow: true });
    b.paintTri(browArchTop, browTail, browArchBot, PAL.inkBrowDark, 0, outHint, { isBrow: true });

    // Glabela e arco supraorbital
    b.paintTri(pBrowCenter, browInTop, browInBot, PAL.skinBase, 0, outHint);
    b.paintTri(pBrowCenter, browInBot, pNoseRadix, PAL.skinBase, 0, outHint);
    b.paintFacet(browInBot, browMidBot, creaseMid, creaseIn, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(browMidBot, browArchBot, creaseOut, creaseMid, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(browArchBot, browTail, templeLow, creaseOut, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1C. Pálpebra superior sombreada cel e órbita selada
    b.paintTri(pNoseRadix, browInBot, creaseIn, PAL.skinShadow, 0, outHint);
    b.paintTri(pNoseRadix, creaseIn, eyeIn, PAL.skinShadow, 0, outHint);
    b.paintFacet(creaseIn, creaseMid, lidFoldMid, lidFoldIn, PAL.skinShadow, PAL.skinShadow, 0, true, outHint);
    b.paintFacet(creaseMid, creaseOut, lidFoldOut, lidFoldMid, PAL.skinWarm, PAL.skinWarm, 0, false, outHint);
    b.paintFacet(lidFoldIn, lidFoldMid, eyeUpMid, eyeUpIn, PAL.skinWarm, PAL.skinWarm, 0, true, outHint);
    b.paintFacet(lidFoldMid, lidFoldOut, eyeUpOut, eyeUpMid, PAL.skinWarm, PAL.skinWarm, 0, false, outHint);
    b.paintTri(creaseIn, lidFoldIn, eyeIn, PAL.skinShadow, 0, outHint);
    b.paintTri(lidFoldIn, eyeUpIn, eyeIn, PAL.skinWarm, 0, outHint);
    b.paintTri(creaseOut, eyeOut, lidFoldOut, PAL.skinWarm, 0, outHint);
    b.paintTri(lidFoldOut, eyeOut, eyeUpOut, PAL.skinWarm, 0, outHint);
    b.paintTri(creaseOut, templeLow, eyeOut, PAL.skinBase, 0, outHint);

    const lidLoop = [eyeIn, eyeUpIn, eyeUpMid, eyeUpOut, eyeOut, eyeLoOut, eyeLoMid, eyeLoIn];
    const sockLoop = lidLoop.map((lp, idx) =>
      pt(
        lerp(lp.p[0], ec[0], idx === 0 || idx === 4 ? 0.14 : 0.08),
        lerp(lp.p[1], ec[1], 0.08),
        lp.p[2] - 7.5,
        lp.w
      )
    );
    const sockBackApex = pt(ec[0], ec[1], ec[2] - 11.0, { sideSign: sgn });
    for (let i = 0; i < lidLoop.length; i++) {
      const ni = (i + 1) % lidLoop.length;
      b.paintFacet(lidLoop[i], lidLoop[ni], sockLoop[ni], sockLoop[i], PAL.skinShadow, PAL.skinDeepShadow, 0, true, [0, 0, 1], { isSocket: true });
      b.paintTri(sockLoop[i], sockLoop[ni], sockBackApex, PAL.skinDeepShadow, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });
    }
    const caruncleTip = pt(lerp(eyeIn.p[0], ec[0], 0.14), eyeIn.p[1], eyeIn.p[2] - 1.4, eyeIn.w);
    b.paintTri(eyeIn, sockLoop[1], caruncleTip, PAL.caruncle, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });
    b.paintTri(eyeIn, caruncleTip, sockLoop[7], PAL.caruncle, 1, [0, 0, 1], { layer: 'eyes', noRemesh: true });

    // Cílios superiores e linha palpebral pintados com precisão
    const lashBase0 = pt(eyeIn.p[0] + sgn * 0.2, eyeIn.p[1] + 0.1, eyeIn.p[2] + 1.5, eyeIn.w);
    const lashBase1 = pt(eyeUpIn.p[0], eyeUpIn.p[1] - 0.4, eyeUpIn.p[2] + 1.8, eyeUpIn.w);
    const lashBase2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] - 0.5, eyeUpMid.p[2] + 2.0, eyeUpMid.w);
    const lashBase3 = pt(eyeUpOut.p[0], eyeUpOut.p[1] - 0.4, eyeUpOut.p[2] + 1.8, eyeUpOut.w);
    const lashBase4 = pt(eyeOut.p[0] + sgn * 0.4, eyeOut.p[1] + 0.1, eyeOut.p[2] + 1.5, eyeOut.w);

    const lashTop0 = pt(eyeIn.p[0] + sgn * 0.1, eyeIn.p[1] + 1.1, eyeIn.p[2] + 1.6, eyeIn.w);
    const lashTop1 = pt(eyeUpIn.p[0] - sgn * 0.2, eyeUpIn.p[1] + 1.7, eyeUpIn.p[2] + 2.0, eyeUpIn.w);
    const lashTop2 = pt(eyeUpMid.p[0], eyeUpMid.p[1] + 2.0, eyeUpMid.p[2] + 2.2, eyeUpMid.w);
    const lashTop3 = pt(eyeUpOut.p[0] + sgn * 0.5, eyeUpOut.p[1] + 1.9, eyeUpOut.p[2] + 2.0, eyeUpOut.w);
    const lashWingTip = pt(eyeWing.p[0] + sgn * 0.6, eyeWing.p[1] + 1.2, eyeWing.p[2] + 1.5, eyeWing.w);
    const lashOpts = { layer: 'eyes' as BasketballV3LayerId, role: 'innerLine' as BasketballV3PassRole, isLash: true, noRemesh: true };

    b.paintFacet(lashBase0, lashBase1, lashTop1, lashTop0, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase1, lashBase2, lashTop2, lashTop1, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase2, lashBase3, lashTop3, lashTop2, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);
    b.paintFacet(lashBase3, lashBase4, lashWingTip, lashTop3, PAL.inkDark, PAL.inkDark, 1, true, outHint, lashOpts);

    // Delineado inferior
    const loLashA0 = pt(eyeLoMid.p[0], eyeLoMid.p[1] - 0.1, eyeLoMid.p[2] + 1.2, eyeLoMid.w);
    const loLashA1 = pt(eyeLoOut.p[0], eyeLoOut.p[1] - 0.1, eyeLoOut.p[2] + 1.2, eyeLoOut.w);
    const loLashA2 = pt(eyeOut.p[0], eyeOut.p[1] - 0.2, eyeOut.p[2] + 1.3, eyeOut.w);
    const loLashB0 = pt(loLashA0.p[0], loLashA0.p[1] - 0.6, loLashA0.p[2], loLashA0.w);
    const loLashB1 = pt(loLashA1.p[0], loLashA1.p[1] - 0.7, loLashA1.p[2], loLashA1.w);
    const loLashB2 = pt(loLashA2.p[0], loLashA2.p[1] - 0.6, loLashA2.p[2], loLashA2.w);
    b.paintFacet(loLashA0, loLashA1, loLashB1, loLashB0, PAL.inkSoft, PAL.inkSoft, 1, true, outHint, lashOpts);
    b.paintFacet(loLashA1, loLashA2, loLashB2, loLashB1, PAL.inkDark, PAL.inkSoft, 1, true, outHint, lashOpts);

    // 1D. Olho Côncavo Pintado "Follow-Me" (contido 100% dentro da abertura palpebral X=12.6..33.8!)
    const evalEyePlaneZ = (uOff: number, vOff: number): number => {
      const uOutward = uOff * sgn;
      const lateralCurve =
        uOutward >= 0
          ? -0.048 * uOutward * uOutward - 0.22 * uOutward
          : -0.022 * uOutward * uOutward + 0.03 * uOutward;
      const vertCurve = -0.020 * vOff * vOff;
      return ec[2] + 9.2 + lateralCurve + vertCurve;
    };

    const SECS = 28;
    const irisXScale = 0.90;
    const irisYScale = 0.98;
    const irisYCenter = 0.15;
    const rPupil = 1.75;
    const rPupilRim = 2.28;
    const rIrisIn = 3.70;
    const rIrisOut = 4.85;
    const rLimbal = 5.35;
    const rSclera = 7.4;
    const rScleraWrap = 8.9;

    const animeEyePt = (
      uOff: number,
      vOff: number,
      zRecess: number,
      gazeWeight = 0
    ): HeadV3Point3D => {
      const zPlane = evalEyePlaneZ(uOff, vOff);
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
    ): HeadV3Point3D[] => {
      const arr: HeadV3Point3D[] = [];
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

    const pEyeCenter = animeEyePt(0, irisYCenter, -3.6, 1.0);
    const rpPupil = makeAnimeEyeLoop(rPupil, irisXScale * 0.92, irisYScale * 1.02, irisYCenter + 0.1, -3.3, 1.0);
    const rpPupilRim = makeAnimeEyeLoop(rPupilRim, irisXScale * 0.95, irisYScale * 1.01, irisYCenter + 0.05, -2.9, 0.96);
    const rpIrisIn = makeAnimeEyeLoop(rIrisIn, irisXScale, irisYScale, irisYCenter, -2.2, 0.84);
    const rpIrisOut = makeAnimeEyeLoop(rIrisOut, irisXScale * 1.02, irisYScale * 1.01, irisYCenter, -1.4, 0.58);
    const rpLimbal = makeAnimeEyeLoop(rLimbal, irisXScale * 1.03, irisYScale * 1.01, irisYCenter, -0.8, 0.28);
    const rpSclera = makeAnimeEyeLoop(rSclera, 1.12, 0.72, 0.0, -0.5, 0);
    const rpScleraWrap = makeAnimeEyeLoop(rScleraWrap, 1.15, 0.76, 0.0, -2.6, 0);
    const eyeOpts = { layer: 'eyes' as BasketballV3LayerId, role: 'base' as BasketballV3PassRole, noRemesh: true };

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

      b.paintTri(pEyeCenter, rpPupil[i], rpPupil[ni], PAL.pupil, 1, [0, 0, 1], eyeOpts);
      const pupilRimCol = isTopShadow ? PAL.pupil : isUpperMid ? PAL.irisTopDark : PAL.pupilRim;
      b.paintFacet(rpPupil[i], rpPupilRim[i], rpPupilRim[ni], rpPupil[ni], pupilRimCol, pupilRimCol, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpPupilRim[i], rpIrisIn[i], rpIrisIn[ni], rpPupilRim[ni], irisInnerCol, irisInnerCol, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisIn[i], rpIrisOut[i], rpIrisOut[ni], rpIrisIn[ni], irisOuterCol, irisOuterCol, 1, false, [0, 0, 1], eyeOpts);
      b.paintFacet(rpIrisOut[i], rpLimbal[i], rpLimbal[ni], rpIrisOut[ni], PAL.irisTopDark, PAL.inkDark, 1, true, [0, 0, 1], eyeOpts);

      const scleraCol = sinA > 0.28 ? PAL.scleraShade : PAL.scleraLit;
      b.paintFacet(rpLimbal[i], rpSclera[i], rpSclera[ni], rpLimbal[ni], scleraCol, scleraCol, 1, true, [0, 0, 1], eyeOpts);
      b.paintFacet(rpSclera[i], rpScleraWrap[i], rpScleraWrap[ni], rpSclera[ni], PAL.scleraShade, PAL.scleraDeep, 1, true, [0, 0, 1], eyeOpts);
    }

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
      const ring: HeadV3Point3D[] = [];
      for (let k = 0; k < O_SECS; k++) {
        const a = (k / O_SECS) * Math.PI * 2;
        ring.push(animeEyePt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, zBoost, gazeW));
      }
      for (let k = 0; k < O_SECS; k++) {
        const nk = (k + 1) % O_SECS;
        b.paintTri(center, ring[k], ring[nk], hex, 1, [0, 0, 1], eyeOpts);
      }
    };
    makeCatchOval(-1.8, 1.7, 1.15, 0.95, PAL.catchlight, -0.85, 0.55);
    makeCatchOval(1.9, -1.5, 0.65, 0.55, PAL.catchlightWarm, -1.00, 0.62);

    // 1E. Planos infraorbitais e zigomáticos uniformes (sem xadrez de triângulos!)
    b.paintFacet(eyeIn, eyeLoIn, underEyeIn, noseSideMid, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoIn, eyeLoMid, underEyeMid, underEyeIn, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(eyeLoMid, eyeLoOut, underEyeOut, underEyeMid, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintTri(eyeLoOut, eyeOut, underEyeOut, PAL.skinBase, 0, outHint);
    b.paintFacet(eyeOut, templeLow, cheekZygo, underEyeOut, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1F. Nariz 3D Esculpido com SOMBRA CEL PINTADA (lado direito +X sombreado + base inferior sombreada + traço das narinas fiel à referência 2D!)
    const noseWallCol = sgn === 1 ? PAL.skinShadow : PAL.skinBase;
    const noseBridgeCol = sgn === 1 ? PAL.skinWarm : PAL.skinLit;
    b.paintTri(pNoseRadix, eyeIn, noseSideMid, noseWallCol, 0, outHint);
    b.paintTri(pNoseRadix, noseSideMid, pNoseBridge, noseBridgeCol, 0, outHint);
    b.paintFacet(pNoseBridge, noseSideMid, noseTipSide, pNoseTip, noseBridgeCol, noseBridgeCol, 0, true, outHint);
    b.paintFacet(noseSideMid, underEyeIn, noseAlarTop, noseTipSide, noseWallCol, noseWallCol, 0, false, outHint);
    b.paintTri(underEyeIn, noseWing, noseAlarTop, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseTip, noseTipSide, pNoseUnderTip, PAL.skinShadow, 0, outHint);
    b.paintTri(noseTipSide, noseAlarTop, noseNostrilOut, noseWallCol, 0, outHint);
    b.paintTri(noseAlarTop, noseWing, noseNostrilOut, noseWallCol, 0, outHint);
    b.paintTri(noseTipSide, noseNostrilOut, pNoseUnderTip, PAL.skinDeepShadow, 0, outHint);
    b.paintTri(pNoseUnderTip, noseNostrilOut, noseNostrilDeep, PAL.inkSoft, 0, [0, -0.6, 0.8]);
    b.paintTri(noseNostrilOut, noseWing, noseNostrilDeep, PAL.skinShadow, 0, [0, -0.6, 0.8]);
    b.paintTri(pNoseUnderTip, noseNostrilDeep, pNoseBase, PAL.skinDeepShadow, 0, [0, -0.5, 0.85]);
    b.paintTri(noseNostrilDeep, noseWing, pNoseBase, PAL.skinShadow, 0, [0, -0.4, 0.9]);

    // Traço pintado da asa nasal e base do nariz (fiel ao traço de contorno da referência 2D!)
    const noseLineOpts = { layer: 'headFace' as BasketballV3LayerId, role: 'innerLine' as BasketballV3PassRole, noRemesh: true };
    const nl0 = pt(0, pNoseUnderTip.p[1] - 0.3, pNoseUnderTip.p[2] + 0.7);
    const nl0Up = pt(0, pNoseUnderTip.p[1] + 0.4, pNoseUnderTip.p[2] + 0.7);
    const nl1 = pt(noseNostrilOut.p[0], noseNostrilOut.p[1] - 0.2, noseNostrilOut.p[2] + 0.7);
    const nl1Up = pt(noseNostrilOut.p[0], noseNostrilOut.p[1] + 0.5, noseNostrilOut.p[2] + 0.7);
    const nl2 = pt(noseWing.p[0], noseWing.p[1], noseWing.p[2] + 0.7);
    const nl2Up = pt(noseAlarTop.p[0] * 1.05, noseAlarTop.p[1], noseAlarTop.p[2] + 0.7);
    b.paintFacet(nl0, nl1, nl1Up, nl0Up, PAL.inkCrease, PAL.inkCrease, 0, true, outHint, noseLineOpts);
    b.paintTri(nl1, nl2, nl2Up, PAL.inkCrease, 0, outHint, noseLineOpts);

    // 1G. Bochechas uniformes (estilo Índigo!), mandíbula definida e sombra pintada abaixo do lábio
    b.paintFacet(underEyeIn, underEyeMid, cheekHi, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(underEyeIn, nasoLabial, noseWing, PAL.skinBase, 0, outHint);
    b.paintFacet(underEyeMid, underEyeOut, cheekZygo, cheekHi, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekZygo, cheekLow, cheekHollow, cheekHi, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekHi, cheekHollow, mouthCorner, nasoLabial, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintFacet(cheekLow, jawAngle, jawLow, cheekHollow, PAL.skinBase, PAL.skinBase, 0, false, outHint);
    b.paintFacet(cheekHollow, jawLow, chinSide, chinMidSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);
    b.paintTri(cheekHollow, chinMidSide, mouthCorner, PAL.skinBase, 0, outHint);
    b.paintTri(mouthCorner, chinMidSide, lipLoSide, PAL.skinBase, 0, outHint);
    // Sombra cel nítida pintada abaixo do lábio inferior (como na referência!)
    b.paintTri(lipLoSide, chinMidSide, pSubLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pSubLabial, chinMidSide, pChinFront, PAL.skinBase, 0, outHint);
    b.paintFacet(pChinFront, chinMidSide, chinSide, pChinTip, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // Filtro nasal e pele perioral limpos (sem triângulos serrilhados!)
    b.paintTri(pNoseBase, noseWing, nasoLabial, PAL.skinBase, 0, outHint);
    b.paintTri(pNoseBase, nasoLabial, pPhiltrum, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, nasoLabial, cupidPeak, PAL.skinBase, 0, outHint);
    b.paintTri(pPhiltrum, cupidPeak, pCupidMid, PAL.skinBase, 0, outHint);
    b.paintFacet(cupidPeak, nasoLabial, mouthCorner, lipUpSide, PAL.skinBase, PAL.skinBase, 0, true, outHint);

    // 1H. Lábios Masculinos Pintados + Traço Labial + Sombra Sublabial Contínua + Cavidade Oral Interna
    b.paintFacet(pCupidMid, cupidPeak, mouthSeamSideUp, pMouthSeamUp, PAL.lipUpper, PAL.lipUpper, 0, true, outHint, { isLip: true });
    b.paintTri(cupidPeak, lipUpSide, mouthSeamSideUp, PAL.lipUpper, 0, outHint, { isLip: true });
    b.paintTri(lipUpSide, mouthCorner, mouthSeamSideUp, PAL.lipUpperDark, 0, outHint, { isLip: true });
    b.paintFacet(pMouthSeamLo, mouthSeamSideLo, lipLoSide, pLipLoMid, PAL.lipLowerLit, PAL.lipLowerLit, 0, false, outHint, { isLip: true });
    b.paintTri(mouthSeamSideLo, mouthCorner, lipLoSide, PAL.lipLower, 0, outHint, { isLip: true });
    b.paintTri(pLipLoMid, lipLoSide, pSubLabial, PAL.skinShadow, 0, outHint);

    const smileLineOpts = { layer: 'headFace' as BasketballV3LayerId, role: 'innerLine' as BasketballV3PassRole, isLip: true, noRemesh: true };
    const slTop0 = pt(0, pMouthSeamUp.p[1] + 0.38, pMouthSeamUp.p[2] + 0.55, pMouthSeamUp.w);
    const slBot0 = pt(0, pMouthSeamUp.p[1] - 0.38, pMouthSeamUp.p[2] + 0.55, pMouthSeamUp.w);
    const slTop1 = pt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] + 0.35, mouthSeamSideUp.p[2] + 0.55, mouthSeamSideUp.w);
    const slBot1 = pt(mouthSeamSideUp.p[0], mouthSeamSideUp.p[1] - 0.32, mouthSeamSideUp.p[2] + 0.55, mouthSeamSideUp.w);
    const slTip = pt(mouthCorner.p[0] * 0.96, mouthCorner.p[1] + 0.35, mouthCorner.p[2] + 0.6, mouthCorner.w);
    b.paintFacet(slTop0, slTop1, slBot1, slBot0, PAL.lipSeam, PAL.lipSeam, 0, true, outHint, smileLineOpts);
    b.paintTri(slTop1, slTip, slBot1, PAL.lipSeam, 0, outHint, smileLineOpts);

    // Traço de contorno mandibular pintado (destaca o queixo e a mandíbula à frente do pescoço!)
    const jawLineOpts = { layer: 'headFace' as BasketballV3LayerId, role: 'innerLine' as BasketballV3PassRole, noRemesh: true };
    const jl0 = pt(0, pChinTip.p[1] - 0.3, pChinTip.p[2] + 0.6, pChinTip.w);
    const jl0In = pt(0, pChinTip.p[1] + 0.5, pChinTip.p[2] + 0.6, pChinTip.w);
    const jl1 = pt(chinSide.p[0], chinSide.p[1] - 0.3, chinSide.p[2] + 0.6, chinSide.w);
    const jl1In = pt(chinSide.p[0] * 0.96, chinSide.p[1] + 0.5, chinSide.p[2] + 0.6, chinSide.w);
    const jl2 = pt(jawLow.p[0], jawLow.p[1] - 0.2, jawLow.p[2] + 0.6, jawLow.w);
    const jl2In = pt(jawLow.p[0] * 0.97, jawLow.p[1] + 0.6, jawLow.p[2] + 0.6, jawLow.w);
    const jl3 = pt(jawAngle.p[0], jawAngle.p[1], jawAngle.p[2] + 0.6, jawAngle.w);
    const jl3In = pt(jawAngle.p[0] * 0.97, jawAngle.p[1] + 0.6, jawAngle.p[2] + 0.6, jawAngle.w);
    b.paintFacet(jl0, jl1, jl1In, jl0In, PAL.inkCrease, PAL.inkCrease, 0, true, outHint, jawLineOpts);
    b.paintFacet(jl1, jl2, jl2In, jl1In, PAL.inkCrease, PAL.inkCrease, 0, true, outHint, jawLineOpts);
    b.paintFacet(jl2, jl3, jl3In, jl2In, PAL.inkCrease, PAL.inkCrease, 0, true, outHint, jawLineOpts);

    // Cavidade oral interna + dentes recuados
    const innerMouthZ = zLips - 10.5;
    const innerUpMid = pt(0, pMouthSeamUp.p[1] + 2.2, innerMouthZ, { upperLipWeight: 0.2, mouthCavityDepth: 1 });
    const innerUpSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamUp.p[1] + 1.5, innerMouthZ - 1.8, { sideSign: sgn, mouthCavityDepth: 1 });
    const innerLoMid = pt(0, pMouthSeamLo.p[1] - 3.4, innerMouthZ, { jawWeight: 0.75, mouthCavityDepth: 1 });
    const innerLoSide = pt(mouthCorner.p[0] * 0.85, pMouthSeamLo.p[1] - 2.6, innerMouthZ - 1.8, { jawWeight: 0.65, sideSign: sgn, mouthCavityDepth: 1 });
    const oralOpts = { layer: 'headFace' as BasketballV3LayerId, role: 'shade' as BasketballV3PassRole, noRemesh: true };
    b.paintFacet(innerUpMid, innerUpSide, innerLoSide, innerLoMid, PAL.oralDark, PAL.oralMid, 5, true, [0, 0, 1], oralOpts);
    b.paintFacet(pMouthSeamUp, mouthSeamSideUp, innerUpSide, innerUpMid, PAL.oralMid, PAL.oralDark, 5, true, [0, -0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideUp, mouthCorner, innerUpSide, PAL.oralDark, 5, [0, -0.6, 0.8], oralOpts);
    b.paintFacet(pMouthSeamLo, innerLoMid, innerLoSide, mouthSeamSideLo, PAL.oralMid, PAL.tongue, 5, true, [0, 0.8, 0.6], oralOpts);
    b.paintTri(mouthSeamSideLo, innerLoSide, mouthCorner, PAL.oralDark, 5, [0, 0.6, 0.8], oralOpts);

    const teethZ = zLips - 6.0;
    const tUp0 = pt(0, pMouthSeamUp.p[1] + 1.5, teethZ, { mouthCavityDepth: 1 });
    const tUp1 = pt(sgn * 5.8, pMouthSeamUp.p[1] + 1.3, teethZ - 1.2, { mouthCavityDepth: 1 });
    const tLo0 = pt(0, pMouthSeamUp.p[1] - 1.0, teethZ - 0.2, { mouthCavityDepth: 1 });
    const tLo1 = pt(sgn * 5.5, pMouthSeamUp.p[1] - 0.8, teethZ - 1.4, { mouthCavityDepth: 1 });
    b.paintFacet(tUp0, tUp1, tLo1, tLo0, PAL.teethLit, PAL.teethShade, 5, true, [0, 0, 1], oralOpts);

    // ==================== 2. CALOTA CRANIANA OVAL ANATÔMICA 360° (ZERO DEGRAU NA NUCA!) ====================
    const pFrontDome = pt(sgn * 28.0, 1192.0, 21.0, { sideSign: sgn });
    const pTopLateral = pt(sgn * 31.0, 1200.0, -5.0, { sideSign: sgn });
    const pParietalUpSide = pt(sgn * 27.0, 1191.0, -32.0, { sideSign: sgn });

    const pTempleUpper = pt(sgn * 45.5, 1170.0, 10.0, { sideSign: sgn });
    const pParietalBoss = pt(sgn * 45.0, 1168.0, -21.0, { sideSign: sgn });
    const pOcciputHiSide = pt(sgn * 32.0, 1168.0, -46.0, { sideSign: sgn });

    const pTemporalMid = pt(sgn * 46.5, 1142.0, 0.0, { sideSign: sgn });
    const pTemporalBack = pt(sgn * 44.5, 1138.0, -30.0, { sideSign: sgn });
    const pOcciputSide = pt(sgn * 31.0, 1132.0, -53.5, { sideSign: sgn });

    const pMastoidMid = pt(sgn * 41.0, 1102.0, -27.5, { sideSign: sgn });
    const pOcciputLoSide = pt(sgn * 28.0, 1096.0, -47.0, { sideSign: sgn });

    // Transição suave suboccipital -> nuca (`Y = 1072 -> 1054`, sem prateleira nem degrau!)
    const pMastoid = pt(sgn * 35.5, 1076.0, -16.0, { sideSign: sgn });
    const pSubOcciputSide = pt(sgn * 24.5, 1072.0, -32.5, { sideSign: sgn });
    const pNapeSide = pt(sgn * 22.0, napeY, zNape + 4.5, { sideSign: sgn });

    b.paintFacet(pHairlineMid, foreheadCorner, pFrontDome, pCrownFront, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.3, 0.78, 0.52]);
    b.paintFacet(pCrownFront, pFrontDome, pTopLateral, pCrownTop, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.25, 0.94, 0.15]);
    b.paintFacet(pCrownTop, pTopLateral, pParietalUpSide, pParietalMid, PAL.skinBase, PAL.skinWarm, 2, true, [sgn * 0.28, 0.82, -0.5]);

    b.paintTri(foreheadCorner, pTempleUpper, pFrontDome, PAL.skinBase, 2, [sgn * 0.72, 0.45, 0.5]);
    b.paintFacet(pFrontDome, pTempleUpper, pParietalBoss, pTopLateral, PAL.skinBase, PAL.skinWarm, 2, true, [sgn * 0.82, 0.55, 0.05]);
    b.paintFacet(pTopLateral, pParietalBoss, pOcciputHiSide, pParietalUpSide, PAL.skinWarm, PAL.skinWarm, 2, true, [sgn * 0.65, 0.52, -0.55]);
    b.paintFacet(pParietalUpSide, pOcciputHiSide, pOcciputHiMid, pParietalMid, PAL.skinWarm, PAL.skullOcciput, 2, false, [sgn * 0.3, 0.5, -0.82]);

    b.paintFacet(foreheadCorner, templeHigh, pTemporalMid, pTempleUpper, PAL.skinBase, PAL.skinBase, 2, false, [sgn * 0.9, 0.2, 0.38]);
    b.paintFacet(pTempleUpper, pTemporalMid, pTemporalBack, pParietalBoss, PAL.skinBase, PAL.skinWarm, 2, true, [sgn * 0.94, 0.18, -0.25]);
    b.paintFacet(pParietalBoss, pTemporalBack, pOcciputSide, pOcciputHiSide, PAL.skinWarm, PAL.skullOcciput, 2, true, sideHint);
    b.paintFacet(pOcciputHiSide, pOcciputSide, pOcciputMid, pOcciputHiMid, PAL.skullOcciput, PAL.skullOcciput, 2, false, backHint);

    // Anel de encaixe da orelha soldado na têmpora (`Y = 1106..1136`)
    const earRootTop = pt(lerp(templeLow.p[0], pTemporalMid.p[0], 0.48), 1134.0, zEarBase + 5.5, { sideSign: sgn });
    const earRootMid = pt(lerp(cheekZygo.p[0], pTemporalMid.p[0], 0.45), 1120.0, zEarBase + 5.0, { sideSign: sgn });
    const earRootBot = pt(lerp(cheekLow.p[0], pMastoid.p[0], 0.26), 1105.0, zEarBase + 2.5, { sideSign: sgn });
    const earRootBackTop = pt(lerp(earRootTop.p[0], pTemporalMid.p[0], 0.46), 1132.5, zEarBase - 4.5, { sideSign: sgn });
    const earRootBackBot = pt(lerp(earRootBot.p[0], pMastoidMid.p[0], 0.38), 1105.5, zEarBase - 5.5, { sideSign: sgn });

    b.paintTri(templeHigh, templeLow, pTemporalMid, PAL.skinBase, 2, [sgn * 0.92, 0.1, 0.3]);
    b.paintTri(templeLow, earRootTop, pTemporalMid, PAL.skinBase, 2, [sgn * 0.92, 0.05, 0.25]);
    b.paintFacet(templeLow, cheekZygo, earRootMid, earRootTop, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.92, 0, 0.3]);
    b.paintFacet(cheekZygo, cheekLow, earRootBot, earRootMid, PAL.skinBase, PAL.skinBase, 2, true, [sgn * 0.9, -0.1, 0.3]);
    b.paintTri(cheekLow, jawAngle, earRootBot, PAL.skinBase, 2, [sgn * 0.85, -0.25, 0.25]);

    b.paintTri(pTemporalMid, earRootTop, earRootBackTop, PAL.skinBase, 2, [sgn * 0.92, 0.05, -0.15]);
    b.paintTri(pTemporalMid, earRootBackTop, pTemporalBack, PAL.skinWarm, 2, [sgn * 0.92, 0.02, -0.35]);
    b.paintFacet(earRootBackTop, earRootBackBot, pMastoidMid, pTemporalBack, PAL.skinWarm, PAL.skullOcciput, 2, true, [sgn * 0.88, -0.08, -0.45]);
    b.paintFacet(pTemporalBack, pMastoidMid, pOcciputLoSide, pOcciputSide, PAL.skullOcciput, PAL.skullOcciput, 2, true, [sgn * 0.65, -0.15, -0.74]);
    b.paintFacet(pOcciputSide, pOcciputLoSide, pOcciputLoMid, pOcciputMid, PAL.skullOcciput, PAL.skullOcciput, 2, true, [sgn * 0.25, -0.18, -0.95]);

    b.paintTri(jawAngle, pMastoid, earRootBot, PAL.skinWarm, 2, [sgn * 0.85, -0.28, 0.05]);
    b.paintTri(earRootBot, pMastoid, earRootBackBot, PAL.skullOcciput, 2, [sgn * 0.88, -0.22, -0.2]);
    b.paintTri(earRootBackBot, pMastoid, pMastoidMid, PAL.skullOcciput, 2, [sgn * 0.85, -0.25, -0.42]);
    b.paintFacet(pMastoidMid, pMastoid, pSubOcciputSide, pOcciputLoSide, PAL.skullOcciput, PAL.skullBase, 2, true, [sgn * 0.58, -0.52, -0.62]);
    b.paintFacet(pOcciputLoSide, pSubOcciputSide, pSubOcciputMid, pOcciputLoMid, PAL.skullOcciput, PAL.skullBase, 2, true, [sgn * 0.2, -0.58, -0.78]);

    b.paintTri(pMastoid, jawAngle, neckTop, PAL.skinShadow, 2, [sgn * 0.72, -0.55, 0.15]);
    b.paintTri(pMastoid, neckTop, pNapeSide, PAL.skullBase, 2, [sgn * 0.65, -0.5, -0.55]);
    b.paintTri(pSubOcciputSide, pMastoid, pNapeSide, PAL.skullBase, 2, [sgn * 0.48, -0.6, -0.65]);
    b.paintFacet(pSubOcciputMid, pSubOcciputSide, pNapeSide, pNapeMid, PAL.skullBase, PAL.skinShadow, 2, true, [sgn * 0.2, -0.65, -0.72]);

    // Plano submentoniano sombreado sob o queixo conectando ao pescoço (sombra triangular abaixo da mandíbula!)
    b.paintTri(pChinTip, chinSide, pUnderChin, PAL.skinUnderChin, 4, [0, -0.95, 0.25]);
    b.paintFacet(chinSide, jawLow, neckTop, pUnderChin, PAL.skinUnderChin, PAL.skinUnderChin, 4, true, [sgn * 0.35, -0.88, 0.25]);
    b.paintTri(jawLow, jawAngle, neckTop, PAL.skinUnderChin, 4, [sgn * 0.6, -0.75, 0.1]);

    // ==================== 3. ORELHAS 3D ESCULPIDAS SOLDADAS SEM FRESTAS (X = ±46..57.5, Y = 1105..1136) ====================
    const earTop = pt(sgn * 53.5, 1136.5, zEarBase - 4.5, { sideSign: sgn });
    const earOuterHi = pt(sgn * 57.5, 1129.0, zEarBase - 8.2, { sideSign: sgn });
    const earOuterMid = pt(sgn * 57.0, 1118.5, zEarBase - 8.8, { sideSign: sgn });
    const earOuterLo = pt(sgn * 54.0, 1109.5, zEarBase - 6.0, { sideSign: sgn });
    const earLobe = pt(sgn * 48.5, 1102.5, zEarBase - 1.5, { sideSign: sgn });

    const earAntiHi = pt(lerp(earRootTop.p[0], earOuterHi.p[0], 0.55), lerp(earTop.p[1], earOuterHi.p[1], 0.58), zEarBase - 2.5, { sideSign: sgn });
    const earAntiLo = pt(lerp(earRootBot.p[0], earOuterLo.p[0], 0.56), lerp(earOuterMid.p[1], earLobe.p[1], 0.48), zEarBase - 1.8, { sideSign: sgn });
    const earConcha = pt(lerp(earRootMid.p[0], earOuterMid.p[0], 0.34), earOuterMid.p[1] - 0.6, zEarBase - 5.5, { sideSign: sgn });
    const earTragus = pt(earRootMid.p[0] + sgn * 1.8, earRootMid.p[1] - 0.8, earRootMid.p[2] - 1.0, { sideSign: sgn });
    const earBackMid = pt(lerp(earRootBackTop.p[0], earOuterMid.p[0], 0.46), earOuterMid.p[1], zEarBase - 11.2, { sideSign: sgn });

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

    b.paintTri(earRootTop, earRootBackTop, earTop, PAL.skinShadow, 3, [sgn * 0.35, 0.25, -0.88]);
    b.paintTri(earTop, earRootBackTop, earBackMid, PAL.skinShadow, 3, [sgn * 0.4, 0.2, -0.88]);
    b.paintTri(earTop, earBackMid, earOuterHi, PAL.skinShadow, 3, [sgn * 0.45, 0.15, -0.88]);
    b.paintTri(earOuterHi, earBackMid, earOuterMid, PAL.skinShadow, 3, [sgn * 0.46, 0.05, -0.88]);
    b.paintTri(earOuterMid, earBackMid, earOuterLo, PAL.skinDeepShadow, 3, [sgn * 0.45, -0.05, -0.88]);
    b.paintTri(earOuterLo, earBackMid, earLobe, PAL.skinDeepShadow, 3, [sgn * 0.4, -0.15, -0.88]);
    b.paintTri(earLobe, earBackMid, earRootBackBot, PAL.skinDeepShadow, 3, [sgn * 0.35, -0.2, -0.88]);
    b.paintTri(earLobe, earRootBackBot, earRootBot, PAL.skinDeepShadow, 3, [sgn * 0.3, -0.25, -0.88]);
    b.paintTri(earRootBackTop, earRootBackBot, earBackMid, PAL.skinDeepShadow, 3, [sgn * 0.35, 0.0, -0.92]);

    // ==================== 4. COLUNA CERVICAL CILÍNDRICA-C ROTACIONÁVEL (Y = 1054 -> 1005) ====================
    const throatUpper = pt(0, 1054.5, zThroat + 3.0);
    const throatMid = pt(0, 1038.0, zThroat + 4.5);
    const throatBase = pt(0, 1020.0, zThroat + 8.5);
    const neckRootFront = pt(0, 1005.0, zThroat + 11.0);

    const scmTop = pt(neckTop.p[0] * 0.62, 1052.0, zThroat - 1.5, { sideSign: sgn });
    const scmMid = pt(neckMid.p[0] * 0.54, 1038.0, zThroat + 0.5, { sideSign: sgn });
    const scmBot = pt(neckBase.p[0] * 0.52, 1020.0, zThroat + 4.0, { sideSign: sgn });
    const neckRootFrontSide = pt(sgn * 22.0, 1005.0, zThroat + 5.0, { sideSign: sgn });

    const neckUpperY = lerp(pNapeMid.p[1], neckMid.p[1], 0.48);
    const neckUpperSide = pt(lerp(neckTop.p[0], neckMid.p[0], 0.48), neckUpperY, lerp(neckTop.p[2], neckMid.p[2], 0.48), { sideSign: sgn });
    const neckBackUpperMid = pt(0, neckUpperY, zNape - 1.0);
    const neckBackUpperSide = pt(sgn * 22.5, neckUpperY, zNape + 4.0, { sideSign: sgn });
    const neckBackMid = pt(0, 1038.0, zNeckBack);
    const neckBackSide = pt(neckMid.p[0] * 0.84, 1038.0, zNeckBack + 6.0, { sideSign: sgn });
    const neckBackBaseMid = pt(0, 1020.0, -35.5);
    const neckBackBaseSide = pt(neckBase.p[0] * 0.84, 1020.0, -28.0, { sideSign: sgn });
    const neckRootBackMid = pt(0, 1005.0, -38.0);
    const neckRootBackSide = pt(sgn * 28.0, 1005.0, -30.0, { sideSign: sgn });

    const neckOpts = { layer: 'bodySkin' as BasketballV3LayerId };
    // Sombra triangular projetada pelo queixo no topo do pescoço (fiel ao desenho 2D!)
    b.paintFacet(pUnderChin, neckTop, scmTop, throatUpper, PAL.skinUnderChin, PAL.skinUnderChin, 4, true, [sgn * 0.2, -0.15, 0.95], neckOpts);
    b.paintFacet(throatUpper, scmTop, scmMid, throatMid, PAL.skinShadow, PAL.skinShadow, 4, true, [sgn * 0.15, 0, 0.98], neckOpts);
    b.paintFacet(neckTop, neckUpperSide, scmMid, scmTop, PAL.skinShadow, PAL.skinBase, 4, false, [sgn * 0.7, 0, 0.7], neckOpts);
    b.paintTri(neckUpperSide, neckMid, scmMid, PAL.skinBase, 4, [sgn * 0.72, 0, 0.68], neckOpts);
    b.paintFacet(throatMid, scmMid, scmBot, throatBase, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.15, 0, 0.98], neckOpts);
    b.paintFacet(neckMid, neckBase, scmBot, scmMid, PAL.skinBase, PAL.skinBase, 4, false, [sgn * 0.72, 0, 0.68], neckOpts);

    b.paintFacet(throatBase, scmBot, neckRootFrontSide, neckRootFront, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.15, 0.1, 0.98], neckOpts);
    b.paintFacet(scmBot, neckBase, neckRootSide, neckRootFrontSide, PAL.skinBase, PAL.skinBase, 4, false, [sgn * 0.65, 0.15, 0.74], neckOpts);

    // Nuca e coluna cervical posterior lisa (sem nenhum degrau horizontal!)
    b.paintFacet(pNapeMid, pNapeSide, neckBackUpperSide, neckBackUpperMid, PAL.skinShadow, PAL.skinBase, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(pNapeSide, neckTop, neckUpperSide, neckBackUpperSide, PAL.skinShadow, PAL.skinBase, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackUpperMid, neckBackUpperSide, neckBackSide, neckBackMid, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(neckBackUpperSide, neckUpperSide, neckMid, neckBackSide, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackMid, neckBackSide, neckBackBaseSide, neckBackBaseMid, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.2, 0, -0.96], neckOpts);
    b.paintFacet(neckBackSide, neckMid, neckBase, neckBackBaseSide, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.8, 0, -0.55], neckOpts);
    b.paintFacet(neckBackBaseMid, neckBackBaseSide, neckRootBackSide, neckRootBackMid, PAL.skinBase, PAL.skinBase, 4, true, [sgn * 0.2, 0.1, -0.97], neckOpts);
    b.paintFacet(neckBackBaseSide, neckBase, neckRootSide, neckRootBackSide, PAL.skinBase, PAL.skinBase, 4, false, [sgn * 0.7, 0.15, -0.68], neckOpts);

    // Traços anatômicos internos pintados do músculo esternocleidomastoideo (SCM) no pescoço (como na folha 2D!)
    const scmLineOpts = { layer: 'bodySkin' as BasketballV3LayerId, role: 'innerLine' as BasketballV3PassRole, noRemesh: true };
    const scmA0 = pt(sgn * 17.5, 1045.0, zThroat + 2.2, { sideSign: sgn });
    const scmA1 = pt(sgn * 9.5, 1018.0, zThroat + 9.2, { sideSign: sgn });
    const scmB0 = pt(sgn * 18.6, 1045.0, zThroat + 2.0, { sideSign: sgn });
    const scmB1 = pt(sgn * 10.6, 1018.0, zThroat + 9.0, { sideSign: sgn });
    b.paintFacet(scmA0, scmB0, scmB1, scmA1, PAL.inkCrease, PAL.inkCrease, 4, true, outHint, scmLineOpts);
  }

  // ==================== 5. REMALHAGEM ADAPTATIVA BOTSCH-KOBBELT ====================
  const remeshInput: RawHeadV3Tri[] = [];
  const directOutput: RawHeadV3Tri[] = [];
  for (let i = 0; i < b.tris.length; i++) {
    if (b.tris[i].noRemesh) directOutput.push(b.tris[i]);
    else remeshInput.push(b.tris[i]);
  }

  const remeshedShell = remeshHeadV3ShellAdaptive(remeshInput, 3);
  const allHeadTris = remeshedShell.concat(directOutput);

  const triangles: CurvedFlowV3Triangle3D[] = [];
  const toArtVert = (pos: Vec3, w: HeadV3RigMeta): ArticulatedV3Vertex3D => ({
    rest: [pos[0], pos[1], pos[2]],
    jawWeight: w.jawWeight,
    upperLipWeight: w.upperLipWeight,
    lowerLipWeight: w.lowerLipWeight,
    mouthCornerSide: w.mouthCornerSide,
    mouthCavityDepth: w.mouthCavityDepth,
    eyelidWeight: w.eyelidWeight,
    lowerLidWeight: w.lowerLidWeight,
    eyeGazeWeight: w.eyeGazeWeight,
    headRotWeight: w.headRotWeight,
  });

  for (let i = 0; i < allHeadTris.length; i++) {
    const tr = allHeadTris[i];
    triangles.push({
      a: toArtVert(tr.a, tr.wa),
      b: toArtVert(tr.b, tr.wb),
      c: toArtVert(tr.c, tr.wc),
      layer: tr.layer,
      role: tr.role,
      colorLin: hexToLinearRgbV3(tr.hex),
    });
  }

  return { triangles };
}
