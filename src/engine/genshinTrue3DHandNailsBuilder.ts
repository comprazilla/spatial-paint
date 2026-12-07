import type {
  ArticulatedVertex3D,
  CurvedFlowTriangle3D,
} from './genshinCurvedFlowFront3D';

/**
 * Construtor Procedural 3D das 10 Falanges Distais Esculpidas + Leitos Ungueais Rebaixados
 * + 10 Unhas Anatômicas Integradas na Malha (5 dedos × 2 mãos) da Personagem Genshin V-Pose.
 *
 * Arquitetura 100% Manifold Esculpida (ZERO unhas coladas/flutuando por cima da pele!):
 *  1. A malha `bodySkin` das pontas dos 10 dedos é recortada exatamente no plano transversal da
 *     falange distal (`clipBodyTriangleOutsideFingerTips`), removendo completamente a pele antiga
 *     sob a unha.
 *  2. Cada ponta de dedo é reconstruída como uma superfície 3D contínua e fechada (`R0..R5` +
 *     calota arredondada em U `5×5`), soldada tangencialmente em `R0` à seção transversal real
 *     do dedo (`evalFrontZ` dorsal `+Z` e `evalBackZ` palmar `-Z`).
 *  3. No dorso da falange distal (`R2..R5`, colunas `14, 15, 0, 1`), as faces de pele são
 *     REMOVIDAS e substituídas diretamente por:
 *       - Borda cuticular proximal em U (eponíquio) e pregas laterais acolchoadas (paroníquio),
 *       - Cavidade / sulco ungueal côncavo REBAIXADO PARA DENTRO do dedo (`border -> trench`),
 *       - Lâmina ungueal curva 3D (`trench -> platePerim -> plateGrid`) emergindo DE DENTRO da
 *         cavidade esculpida e assentada RENTE às pregas laterais (sem degrau colado por cima!).
 *  4. Cada vértice recebe os pesos exatos de articulação do dedo correspondente (`fingerIdx`,
 *     `fingerSide`, `phalanxWeight`, `knucklePivot`, `curlAxis`, `armSide`, `armWeight`).
 */

type Vec3 = [number, number, number];

export interface Pt2Like {
  x: number;
  y: number;
}

export interface FingerDepthSamplers {
  evalFrontZ: (x2d: number, y2d: number) => number;
  evalBackZ: (x2d: number, y2d: number) => number;
  evalSeamZ: (x2d: number, y2d: number) => number;
  makeFingerVertex: (
    x3: number,
    y3: number,
    z3: number,
    side: -1 | 1,
    fingerIdx: 0 | 1 | 2 | 3 | 4
  ) => ArticulatedVertex3D;
}

export interface FingerTipCutSpec {
  fingerIdx: 0 | 1 | 2 | 3 | 4;
  name: string;
  /** Ponto da borda lateral esquerda do corte na mão esquerda (`x < 600`) */
  cutL: Pt2Like;
  /** Ponto da borda lateral direita do corte na mão esquerda (`x < 600`) */
  cutR: Pt2Like;
  /** Extremidade exata da ponta do dedo na mão esquerda */
  tip: Pt2Like;
}

/**
 * Planos de corte anatômicos exatos na falange distal dos 5 dedos da mão esquerda
 * (calibrados exatamente sobre as arestas laterais de `buildSeparatedLeftHandFingersChain()`).
 * A mão direita é espelhada em X via `xRight = 1200 - xLeft`.
 */
export const LEFT_FINGER_TIP_CUT_SPECS: FingerTipCutSpec[] = [
  // 0. Polegar
  {
    fingerIdx: 0,
    name: 'thumb',
    cutL: { x: 116.0, y: 284.0 },
    cutR: { x: 118.5, y: 271.2 },
    tip: { x: 104.5, y: 275.5 },
  },
  // 1. Indicador
  {
    fingerIdx: 1,
    name: 'index',
    cutL: { x: 114.55, y: 212.2 },
    cutR: { x: 123.84, y: 209.36 },
    tip: { x: 114.0, y: 197.5 },
  },
  // 2. Dedo Médio
  {
    fingerIdx: 2,
    name: 'middle',
    cutL: { x: 121.08, y: 199.15 },
    cutR: { x: 129.49, y: 196.22 },
    tip: { x: 121.0, y: 186.0 },
  },
  // 3. Dedo Anelar
  {
    fingerIdx: 3,
    name: 'ring',
    cutL: { x: 134.3, y: 202.42 },
    cutR: { x: 140.71, y: 199.63 },
    tip: { x: 132.5, y: 189.5 },
  },
  // 4. Dedo Mínimo
  {
    fingerIdx: 4,
    name: 'pinky',
    cutL: { x: 155.65, y: 208.28 },
    cutR: { x: 165.88, y: 207.84 },
    tip: { x: 160.0, y: 196.5 },
  },
];

interface ResolvedFingerCut2D {
  side: -1 | 1;
  fingerIdx: 0 | 1 | 2 | 3 | 4;
  cutL: Pt2Like;
  cutR: Pt2Like;
  cx: number;
  cy: number;
  tipX: number;
  tipY: number;
  fwdX: number;
  fwdY: number;
  latX: number;
  latY: number;
  halfW: number;
  len: number;
}

function resolveFingerCut2D(
  spec: FingerTipCutSpec,
  mirrorRight: boolean
): ResolvedFingerCut2D {
  const cutL = mirrorRight
    ? { x: 1200 - spec.cutR.x, y: spec.cutR.y }
    : { x: spec.cutL.x, y: spec.cutL.y };
  const cutR = mirrorRight
    ? { x: 1200 - spec.cutL.x, y: spec.cutL.y }
    : { x: spec.cutR.x, y: spec.cutR.y };
  const tipX = mirrorRight ? 1200 - spec.tip.x : spec.tip.x;
  const tipY = spec.tip.y;

  const cx = (cutL.x + cutR.x) * 0.5;
  const cy = (cutL.y + cutR.y) * 0.5;
  const lx = cutR.x - cutL.x;
  const ly = cutR.y - cutL.y;
  const width = Math.hypot(lx, ly) || 1;
  const latX = lx / width;
  const latY = ly / width;
  const halfW = width * 0.5;

  const dx = tipX - cx;
  const dy = tipY - cy;
  const len = Math.hypot(dx, dy) || 1;
  const fwdX = dx / len;
  const fwdY = dy / len;

  return {
    side: mirrorRight ? 1 : -1,
    fingerIdx: spec.fingerIdx,
    cutL,
    cutR,
    cx,
    cy,
    tipX,
    tipY,
    fwdX,
    fwdY,
    latX,
    latY,
    halfW,
    len,
  };
}

const ALL_RESOLVED_FINGER_CUTS: ResolvedFingerCut2D[] = (() => {
  const list: ResolvedFingerCut2D[] = [];
  for (const spec of LEFT_FINGER_TIP_CUT_SPECS) {
    list.push(resolveFingerCut2D(spec, false));
    list.push(resolveFingerCut2D(spec, true));
  }
  return list;
})();

/**
 * Recorta um triângulo 2D da malha `bodySkin` contra os 10 planos de corte das falanges distais
 * dos dedos, preservando 100% da espessura da haste até a linha de solda e removendo toda a
 * pele antiga das pontas para que as unhas esculpidas fiquem integradas à malha (sem sobreposição!).
 */
export function clipBodyTriangleOutsideFingerTips(
  a: Pt2Like,
  b: Pt2Like,
  c: Pt2Like
): Array<[Pt2Like, Pt2Like, Pt2Like]> {
  // Fast reject fora da caixa das duas mãos
  const maxY = Math.max(a.y, b.y, c.y);
  const minY = Math.min(a.y, b.y, c.y);
  if (minY > 292 || maxY < 180) return [[a, b, c]];
  const maxAbsX = Math.max(Math.abs(a.x - 600), Math.abs(b.x - 600), Math.abs(c.x - 600));
  if (maxAbsX < 420) return [[a, b, c]];

  const midX = (a.x + b.x + c.x) / 3;
  const midY = (a.y + b.y + c.y) / 3;

  // Identifica se o triângulo pertence à zona distal de algum dos 10 dedos
  let matchedCut: ResolvedFingerCut2D | null = null;
  for (let i = 0; i < ALL_RESOLVED_FINGER_CUTS.length; i++) {
    const fc = ALL_RESOLVED_FINGER_CUTS[i];
    const dmx = midX - fc.cx;
    const dmy = midY - fc.cy;
    const uMid = dmx * fc.fwdX + dmy * fc.fwdY;
    const wMid = dmx * fc.latX + dmy * fc.latY;
    const minU = fc.fingerIdx === 0 ? -16 : -9;
    const wPad = fc.fingerIdx === 0 ? 1.8 : 0.55;
    if (uMid < minU || uMid > fc.len + 4 || Math.abs(wMid) > fc.halfW + wPad) {
      continue;
    }
    const ua = (a.x - fc.cx) * fc.fwdX + (a.y - fc.cy) * fc.fwdY;
    const ub = (b.x - fc.cx) * fc.fwdX + (b.y - fc.cy) * fc.fwdY;
    const uc = (c.x - fc.cx) * fc.fwdX + (c.y - fc.cy) * fc.fwdY;
    if (ua > 0 || ub > 0 || uc > 0) {
      matchedCut = fc;
      break;
    }
  }

  if (!matchedCut) return [[a, b, c]];

  const fc = matchedCut;
  const evalU = (p: Pt2Like) => (p.x - fc.cx) * fc.fwdX + (p.y - fc.cy) * fc.fwdY;
  const ua = evalU(a);
  const ub = evalU(b);
  const uc = evalU(c);
  if (ua <= 0 && ub <= 0 && uc <= 0) return [[a, b, c]];
  if (ua >= 0 && ub >= 0 && uc >= 0) return [];

  const poly = [a, b, c];
  const uVals = [ua, ub, uc];
  const clipped: Pt2Like[] = [];
  for (let k = 0; k < 3; k++) {
    const cur = poly[k];
    const nxt = poly[(k + 1) % 3];
    const uCur = uVals[k];
    const uNxt = uVals[(k + 1) % 3];
    const curIn = uCur <= 0;
    const nxtIn = uNxt <= 0;
    if (curIn) clipped.push(cur);
    if (curIn !== nxtIn) {
      const frac = -uCur / (uNxt - uCur || 1e-6);
      clipped.push({
        x: cur.x + (nxt.x - cur.x) * frac,
        y: cur.y + (nxt.y - cur.y) * frac,
      });
    }
  }
  if (clipped.length === 3) return [[clipped[0], clipped[1], clipped[2]]];
  if (clipped.length === 4) {
    return [
      [clipped[0], clipped[1], clipped[2]],
      [clipped[0], clipped[2], clipped[3]],
    ];
  }
  return [];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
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

const FINGER_PAL = {
  skinFront: hexToLinearRgb('#fde2cf'),
  skinSide: hexToLinearRgb('#fcdcc7'),
  skinBack: hexToLinearRgb('#fbdac5'),
  cuticleWall: hexToLinearRgb('#f4cab6'),
  trenchCrevice: hexToLinearRgb('#e6b69f'),
  lunula: hexToLinearRgb('#fdf2ec'),
  nailBed: hexToLinearRgb('#f8d6cd'),
  nailMid: hexToLinearRgb('#fae0d8'),
  nailHighlight: hexToLinearRgb('#fcebe4'),
  nailFreeEdge: hexToLinearRgb('#fff8f3'),
};

function pushOrientedTri(
  out: CurvedFlowTriangle3D[],
  a: ArticulatedVertex3D,
  b: ArticulatedVertex3D,
  c: ArticulatedVertex3D,
  colorLin: [number, number, number],
  outHint: Vec3
): void {
  const pa = a.rest;
  const pb = b.rest;
  const pc = c.rest;
  const e1x = pb[0] - pa[0],
    e1y = pb[1] - pa[1],
    e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0],
    e2y = pc[1] - pa[1],
    e2z = pc[2] - pa[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const dot = nx * outHint[0] + ny * outHint[1] + nz * outHint[2];
  if (dot >= 0) {
    out.push({
      a,
      b,
      c,
      layer: 'bodySkin',
      role: 'base',
      colorLin,
      explodeZ: 0,
      parkedOffset3D: [0, 0, 0],
    });
  } else {
    out.push({
      a,
      b: c,
      c: b,
      layer: 'bodySkin',
      role: 'base',
      colorLin,
      explodeZ: 0,
      parkedOffset3D: [0, 0, 0],
    });
  }
}

function pushOrientedQuad(
  out: CurvedFlowTriangle3D[],
  p00: ArticulatedVertex3D,
  p10: ArticulatedVertex3D,
  p11: ArticulatedVertex3D,
  p01: ArticulatedVertex3D,
  colorLin: [number, number, number],
  outHint: Vec3
): void {
  pushOrientedTri(out, p00, p10, p11, colorLin, outHint);
  pushOrientedTri(out, p00, p11, p01, colorLin, outHint);
}

/**
 * Constrói uma falange distal 3D completa com ponta arredondada em U, cavidade cuticular
 * côncava esculpida PARA DENTRO da pele dorsal (`border -> trench`) e lâmina ungueal curva
 * 3D assentada RENTE dentro da cavidade (100% manifold, zero sobreposição de pele!).
 */
function buildSculptedDistalPhalanxAndNail(
  fc: ResolvedFingerCut2D,
  samplers: FingerDepthSamplers,
  out: CurvedFlowTriangle3D[]
): void {
  // Referencial local 3D da falange distal (em coordenadas 3D: X = x2d - 600, Y = 320 - y2d)
  const origin3: Vec3 = [
    fc.cx - 600,
    320 - fc.cy,
    samplers.evalSeamZ(fc.cx, fc.cy),
  ];

  // Vetor para frente (em direção à ponta do dedo) em 3D
  const fwd3: Vec3 = [fc.fwdX, -fc.fwdY, 0];
  // Vetor transversal lateral em 3D
  const lat3: Vec3 = [fc.latX, -fc.latY, 0];
  // Vetor dorsal (+Z na pose V com dorso voltado para a frente!)
  const dorsal3: Vec3 = [0, 0, 1];

  // Mede a meia-espessura real da seção transversal do dedo no plano de corte (`u = 0`)
  const frontCenterZ = samplers.evalFrontZ(fc.cx, fc.cy);
  const backCenterZ = samplers.evalBackZ(fc.cx, fc.cy);
  const centerMidZ = (frontCenterZ + backCenterZ) * 0.5;
  origin3[2] = centerMidZ;
  const baseHalfH = Math.max(3.6, (frontCenterZ - backCenterZ) * 0.5);
  const baseHalfW = fc.halfW;
  const span = fc.len;

  const makePt = (u: number, w: number, h: number): ArticulatedVertex3D => {
    const x3 = origin3[0] + fwd3[0] * u + lat3[0] * w + dorsal3[0] * h;
    const y3 = origin3[1] + fwd3[1] * u + lat3[1] * w + dorsal3[1] * h;
    const z3 = origin3[2] + fwd3[2] * u + lat3[2] * w + dorsal3[2] * h;
    return samplers.makeFingerVertex(x3, y3, z3, fc.side, fc.fingerIdx);
  };

  // 16 colunas perimetrais com distribuição idêntica à `appendSmoothUTipAndNail`:
  // c = 0 é o topo dorsal (+Z), cols 14,15,0,1,2 formam a janela dorsal do leito ungueal (±40°).
  const N = 16;
  const baseAnglesDeg = [
    0, 19, 39, 62, 90, 114, 136, 158, 180, -158, -136, -114, -90, -62, -39, -19,
  ];
  const colAngles = baseAnglesDeg.map((deg) => (deg * Math.PI) / 180);

  // 6 anéis longitudinais: R0 (solda exata na haste) -> R1 (prega DIP) -> R2 (cutícula em U)
  // -> R3..R4 (paredes laterais da unha) -> R5 (borda distal arredondada antes da calota U)
  const ringS = [0.0, 0.16, 0.30, 0.50, 0.70, 0.86];
  const ringWScale = [1.0, 0.96, 0.92, 0.88, 0.82, 0.70];
  const ringHScale = [1.0, 0.94, 0.87, 0.80, 0.72, 0.60];

  const rings: ArticulatedVertex3D[][] = [];
  const ringUW: Array<Array<{ u: number; w: number; h: number }>> = [];

  for (let ri = 0; ri < ringS.length; ri++) {
    const s = ringS[ri];
    const rx = baseHalfW * ringWScale[ri];
    const ry = baseHalfH * ringHScale[ri];
    const rVerts: ArticulatedVertex3D[] = new Array(N);
    const rData: Array<{ u: number; w: number; h: number }> = new Array(N);

    for (let c = 0; c < N; c++) {
      const ang = colAngles[c];
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);

      if (ri === 0) {
        // R0 solda EXATAMENTE na seção transversal do plano de corte da haste do dedo (`u = -0.15`
        // sub-milimétrico para costura 100% invisível sem fresta)!
        const w = baseHalfW * sinA;
        const p2x = fc.cx + fc.latX * w;
        const p2y = fc.cy + fc.latY * w;
        const zCut =
          cosA >= 0
            ? samplers.evalFrontZ(p2x, p2y)
            : samplers.evalBackZ(p2x, p2y);
        const h = zCut - origin3[2];
        const u = -0.15;
        rData[c] = { u, w, h };
        rVerts[c] = makePt(u, w, h);
        continue;
      }

      // Polpa palmar levemente mais macia e cheia sob a falange distal (`cosA < 0`)
      const padSwell =
        cosA < 0 && ri >= 2 && ri <= 4 ? Math.abs(cosA) * 0.08 * baseHalfH : 0;
      const w = rx * sinA;
      let h = ry * cosA - padSwell;
      let u = span * s;

      // Arco cuticular em U orgânico e arredondado na borda proximal da unha (`R2`, colunas 14, 15, 0, 1, 2)
      if (ri === 2 && (c <= 2 || c >= 14)) {
        const wFrac = Math.abs(sinA) / Math.sin((39 * Math.PI) / 180);
        u -= span * 0.085 * (1 - wFrac * wFrac);
        h += baseHalfH * 0.032; // lábio cuticular sutil abraçando a base da unha
      }
      // Almofadas laterais de pele (paroníquio) abraçando suavemente a cavidade ungueal (`R3..R4`)
      if ((ri === 3 || ri === 4) && (c === 2 || c === 3 || c === 13 || c === 14)) {
        h += baseHalfH * (c === 2 || c === 14 ? 0.028 : 0.014);
      }
      // Avanço em U suave em R5 para ponta do dedo arredondada e feminina
      if (ri === 5) {
        const centerFactor = 1 - sinA * sinA;
        u += span * 0.055 * centerFactor;
      }

      rData[c] = { u, w, h };
      rVerts[c] = makePt(u, w, h);
    }

    rings.push(rVerts);
    ringUW.push(rData);
  }

  // 1. Corpo cilíndrico-anatômico da falange distal (`R0 -> R5`), PULANDO a janela dorsal
  //    do leito ungueal (`ri >= 2` e `c ∈ {14, 15, 0, 1}`) — ZERO pele sob a unha!
  const isNailDorsalCol = (c: number) => c === 14 || c === 15 || c === 0 || c === 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const rA = rings[ri];
    const rB = rings[ri + 1];
    const uMid = (ringS[ri] + ringS[ri + 1]) * 0.5 * span;
    const cRef: Vec3 = [
      origin3[0] + fwd3[0] * uMid,
      origin3[1] + fwd3[1] * uMid,
      origin3[2],
    ];
    for (let c = 0; c < N; c++) {
      if (ri >= 2 && isNailDorsalCol(c)) continue;
      const cn = (c + 1) % N;
      const p00 = rA[c];
      const p10 = rA[cn];
      const p11 = rB[cn];
      const p01 = rB[c];

      const mx = (p00.rest[0] + p10.rest[0] + p11.rest[0] + p01.rest[0]) * 0.25;
      const my = (p00.rest[1] + p10.rest[1] + p11.rest[1] + p01.rest[1]) * 0.25;
      const mz = (p00.rest[2] + p10.rest[2] + p11.rest[2] + p01.rest[2]) * 0.25;
      const outHint: Vec3 = [mx - cRef[0], my - cRef[1], mz - cRef[2]];

      const cosMid = (Math.cos(colAngles[c]) + Math.cos(colAngles[cn])) * 0.5;
      const col =
        cosMid > 0.2
          ? FINGER_PAL.skinFront
          : cosMid < -0.2
            ? FINGER_PAL.skinBack
            : FINGER_PAL.skinSide;
      pushOrientedQuad(out, p00, p10, p11, p01, col, outHint);
    }
  }

  // 2. Calota 5×5 toda em quads arredondada em U na ponta do dedo, costurada 1-para-1 em `R5[0..15]`
  const capGrid: ArticulatedVertex3D[][] = Array.from({ length: 5 }, () => new Array(5));
  const r5 = rings[5];
  // Topo dorsal (gj = 4): c = 14, 15, 0, 1, 2
  capGrid[0][4] = r5[14];
  capGrid[1][4] = r5[15];
  capGrid[2][4] = r5[0];
  capGrid[3][4] = r5[1];
  capGrid[4][4] = r5[2];
  // Lateral direita (gi = 4): c = 3, 4, 5, 6
  capGrid[4][3] = r5[3];
  capGrid[4][2] = r5[4];
  capGrid[4][1] = r5[5];
  capGrid[4][0] = r5[6];
  // Base palmar (gj = 0): c = 7, 8, 9, 10
  capGrid[3][0] = r5[7];
  capGrid[2][0] = r5[8];
  capGrid[1][0] = r5[9];
  capGrid[0][0] = r5[10];
  // Lateral esquerda (gi = 0): c = 11, 12, 13
  capGrid[0][1] = r5[11];
  capGrid[0][2] = r5[12];
  capGrid[0][3] = r5[13];

  const capW = baseHalfW * ringWScale[5];
  const capH = baseHalfH * ringHScale[5];
  const domeDepth = span * 0.14;
  for (let gi = 1; gi <= 3; gi++) {
    for (let gj = 1; gj <= 3; gj++) {
      const nx = (gi - 2) / 2;
      const ny = (gj - 2) / 2;
      const rSq = Math.min(0.92, (nx * nx + ny * ny) * 0.72);
      const sqircle = 1.0 - 0.12 * nx * nx * ny * ny;
      const w = nx * capW * sqircle;
      const h = ny * capH * sqircle;
      const u =
        span * 0.85 +
        span * 0.05 * (1 - nx * nx) +
        domeDepth * Math.sqrt(Math.max(0.05, 1.0 - rSq));
      capGrid[gi][gj] = makePt(u, w, h);
    }
  }

  for (let gi = 0; gi < 4; gi++) {
    for (let gj = 0; gj < 4; gj++) {
      const col = gj >= 2 ? FINGER_PAL.skinFront : FINGER_PAL.skinSide;
      pushOrientedQuad(
        out,
        capGrid[gi][gj],
        capGrid[gi + 1][gj],
        capGrid[gi + 1][gj + 1],
        capGrid[gi][gj + 1],
        col,
        fwd3
      );
    }
  }

  // 3. CAVIDADE UNGUEAL CÔNCAVA REBAIXADA (`borderV -> trenchV`) + LÂMINA UNGUEAL ESCULPIDA RENTE (`plateV`)
  //    Perímetro exato de 14 vértices da abertura dorsal (`R2..R5`, colunas `14, 15, 0, 1, 2`):
  const bCols = [14, 15, 0, 1, 2];
  const borderV: ArticulatedVertex3D[] = [
    rings[2][bCols[0]],
    rings[2][bCols[1]],
    rings[2][bCols[2]],
    rings[2][bCols[3]],
    rings[2][bCols[4]],
    rings[3][bCols[4]],
    rings[4][bCols[4]],
    rings[5][bCols[4]],
    rings[5][bCols[3]],
    rings[5][bCols[2]],
    rings[5][bCols[1]],
    rings[5][bCols[0]],
    rings[4][bCols[0]],
    rings[3][bCols[0]],
  ];
  const borderUW: Array<{ u: number; w: number; h: number }> = [
    ringUW[2][bCols[0]],
    ringUW[2][bCols[1]],
    ringUW[2][bCols[2]],
    ringUW[2][bCols[3]],
    ringUW[2][bCols[4]],
    ringUW[3][bCols[4]],
    ringUW[4][bCols[4]],
    ringUW[5][bCols[4]],
    ringUW[5][bCols[3]],
    ringUW[5][bCols[2]],
    ringUW[5][bCols[1]],
    ringUW[5][bCols[0]],
    ringUW[4][bCols[0]],
    ringUW[3][bCols[0]],
  ];

  let uMid = 0;
  for (let k = 0; k < 14; k++) uMid += borderUW[k].u;
  uMid /= 14;

  const uSpan = Math.max(2.0, borderUW[9].u - borderUW[2].u);
  const wSpan = Math.max(1.2, Math.abs(borderUW[5].w));

  // Sulco / cavidade cuticular T[0..13] ESCULPIDO PARA DENTRO DA PELE (`-trenchDepth` em Z dorsal!)
  const trenchV: ArticulatedVertex3D[] = new Array(14);
  const trenchDepth = baseHalfH * 0.14;
  for (let k = 0; k < 14; k++) {
    const bp = borderUW[k];
    const isDistalEdge = k >= 7 && k <= 11;
    const insetU = isDistalEdge ? 0.035 : 0.095;
    const insetW = isDistalEdge ? 0.07 : 0.105;
    const tu = bp.u + (uMid - bp.u) * insetU;
    const tw = bp.w * (1 - insetW);
    const th = bp.h - trenchDepth * (isDistalEdge ? 0.45 : 1.0);
    trenchV[k] = makePt(tu, tw, th);
  }

  // Lâmina ungueal curva 5×5 (`plateV[r][c]`, 4 faixas longitudinais com ponta livre fina de 16%!)
  // Perímetro 14 vértices (`r=0`, `r=1`, `r=2`, `r=4` nas laterais? Melhor: 5 colunas × 4 faixas com
  // interpolação exata no perímetro lateral: `platePerim` usa r=0, 1, 2/3, 4 — ou mantemos 5 linhas com
  // divisão limpa na ponta livre!). Para casar 1-para-1 com 14 vértices de `trenchV`, usamos 4 linhas
  // estruturais no perímetro (`r = 0..3`) com `rFracs = [0.0, 0.28, 0.80, 1.0]`!
  // Assim `r=0..1` (0..28%) = lúnula/base, `r=1..2` (28..80%) = corpo rosado, `r=2..3` (80..100%) = borda livre delicada!
  const plateV: ArticulatedVertex3D[][] = Array.from({ length: 4 }, () => new Array(5));
  const rFracs = [0.0, 0.28, 0.80, 1.0];
  const cFracs = [-1.0, -0.48, 0.0, 0.48, 1.0];
  // Estritamente contido DENTRO de `trenchV[7..11]` para ZERO dobra/serrilhado na ponta!
  const uNailStart = borderUW[2].u + uSpan * 0.085;
  const uNailEnd = borderUW[9].u - uSpan * 0.075;
  const wNailHalf = wSpan * 0.84;

  const hProxCenter = borderUW[2].h;
  const hDistCenter = borderUW[9].h;
  const hProxSide = borderUW[0].h;
  const hDistSide = borderUW[7].h;

  for (let r = 0; r < 4; r++) {
    const rf = rFracs[r];
    const skinCrownH = hProxCenter + (hDistCenter - hProxCenter) * rf;
    const skinEdgeH = hProxSide + (hDistSide - hProxSide) * rf;

    for (let c = 0; c < 5; c++) {
      const cf = cFracs[c];
      const absC = Math.abs(cf);
      let u = uNailStart + (uNailEnd - uNailStart) * rf;
      let w = wNailHalf * cf;

      if (r === 0) {
        // Cutícula proximal em U suave e orgânica mergulhando sob o eponíquio
        u += uSpan * 0.105 * (absC * absC - 0.15);
        w *= 1 - 0.16 * absC;
      } else if (r === 3) {
        // Borda livre delicada arredondada em U, estritamente atrás da pele da ponta (zero dobra!)
        u += uSpan * 0.045 * (1 - absC * absC);
        w *= 1 - 0.14 * absC;
      } else if (r === 2) {
        u += uSpan * 0.03 * (1 - absC * absC);
        w *= 1 - 0.05 * absC;
      } else {
        w *= 1 - 0.03 * absC;
      }

      // Curvatura transversal anatômica RENTE à superfície do dedo:
      //  - Laterais (`absC = 1`) encaixam dentro do sulco lateral (`-0.045 * baseHalfH`),
      //  - Centro (`absC = 0`) acompanha rente a curva natural do dedo (`+0.02 * baseHalfH`)!
      const arch = Math.cos(clamp(absC, 0, 1) * Math.PI * 0.5);
      const localSkinH = skinEdgeH + (skinCrownH - skinEdgeH) * arch;
      const edgeEmbed = -baseHalfH * 0.045 * (1 - arch);
      const centerFlush = baseHalfH * 0.02 * arch;
      const cuticleDip = r === 0 ? -baseHalfH * 0.045 : 0;
      const tipLift = r === 3 ? baseHalfH * 0.008 : 0;
      const h = localSkinH + edgeEmbed + centerFlush + cuticleDip + tipLift;

      plateV[r][c] = makePt(u, w, h);
    }
  }

  const platePerim: ArticulatedVertex3D[] = [
    plateV[0][0],
    plateV[0][1],
    plateV[0][2],
    plateV[0][3],
    plateV[0][4],
    plateV[1][4],
    plateV[2][4],
    plateV[3][4],
    plateV[3][3],
    plateV[3][2],
    plateV[3][1],
    plateV[3][0],
    plateV[2][0],
    plateV[1][0],
  ];

  // Costura 100% manifold da cavidade ungueal:
  //   pele (`borderV`) -> parede interna descendo ao fundo do sulco (`trenchV`) -> borda da unha (`platePerim`)!
  for (let k = 0; k < 14; k++) {
    const kn = (k + 1) % 14;
    const isDistal = k >= 7 && k <= 10;
    pushOrientedQuad(
      out,
      borderV[k],
      borderV[kn],
      trenchV[kn],
      trenchV[k],
      isDistal ? FINGER_PAL.skinFront : FINGER_PAL.cuticleWall,
      dorsal3
    );
    pushOrientedQuad(
      out,
      trenchV[k],
      trenchV[kn],
      platePerim[kn],
      platePerim[k],
      isDistal ? FINGER_PAL.cuticleWall : FINGER_PAL.trenchCrevice,
      dorsal3
    );
  }

  // Lâmina ungueal esculpida (4×3 quads curvos: lúnula sutil 0..28% -> leito rosado 28..80% -> ponta livre delicada 80..100%)
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const isCenter = c === 1 || c === 2;
      let col: [number, number, number];
      if (r === 2) {
        col = FINGER_PAL.nailFreeEdge;
      } else if (r === 0) {
        col = isCenter ? FINGER_PAL.lunula : FINGER_PAL.nailBed;
      } else {
        col = isCenter ? FINGER_PAL.nailHighlight : FINGER_PAL.nailMid;
      }
      pushOrientedQuad(
        out,
        plateV[r][c],
        plateV[r][c + 1],
        plateV[r + 1][c + 1],
        plateV[r + 1][c],
        col,
        dorsal3
      );
    }
  }
}

/**
 * Constrói as 10 falanges distais 3D esculpidas com cavidades cuticulares rebaixadas
 * e 10 unhas integradas à malha (5 esquerda + 5 direita espelhadas).
 */
export function buildGenshinTrue3DHandNails(
  samplers: FingerDepthSamplers
): CurvedFlowTriangle3D[] {
  const triangles: CurvedFlowTriangle3D[] = [];
  for (let i = 0; i < ALL_RESOLVED_FINGER_CUTS.length; i++) {
    buildSculptedDistalPhalanxAndNail(ALL_RESOLVED_FINGER_CUTS[i], samplers, triangles);
  }
  return triangles;
}
