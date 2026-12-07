import {
  RAW_GENSHIN_VECTOR_PASSES,
  type VectorPassRole,
} from './genshin2dVectorData';
import type { Genshin2DLayerId } from './genshin2dPainter';
import {
  computeLoopBounds,
  decodeRawLoopString,
  resolveTrueLoopLayer,
  triangulateEvenOddCurvedLoops,
  type ArticulatedVertex3D,
  type CurvedFlowTriangle3D,
  type Pt2,
} from './genshinCurvedFlowFront3D';

/**
 * Peruca 3D Completa em 360° preservando 100% a Pintura Original das 3 Vistas (`front` + `side` + `back`).
 *
 * Princípio de Arquitetura (Zero perda de originalidade — pinta/fecha direto sobre o cabelo original):
 *  1. Mantém intactos todos os polígonos, franjas, mechas, brilhos, sombras e traços originais de
 *     `RAW_GENSHIN_VECTOR_PASSES` nas vistas Frente (`0°`), Lateral (`90°`) e Costas (`180°`).
 *  2. Envolve as 3 vistas sobre a MESMA superfície elíptica calibrada diretamente nas medidas reais
 *     das 3 pinturas (`R_x(y)` de frente/costas e `[Z_back(y), Z_front(y)]` da vista lateral):
 *      • Frente (`0°`): `frontHair` curvado sobre a abóbada anterior `+Z` até encontrar a costura lateral `Z_mid`,
 *        e `backHair` frontal recuado no fundo interno atrás do queixo;
 *      • Costas (`180°`): `frontHair` + `backHair` traseiros curvados sobre a abóbada posterior `-Z` até
 *        encontrar exatamente a mesma costura lateral `Z_mid`;
 *      • Laterais Esquerda e Direita (`±90°`): pintura original da vista `side` espelhada e curvada sobre os
 *        flancos laterais da mesma superfície, fechando os 360° em 45°/90°/135° sem nenhuma brecha!
 *  3. Adiciona apenas a tampa suave da coroa superior e o forro interno oco escuro ("estilo peruca")
 *     para que a peruca possa flutuar completa no ar ao lado da personagem pronta para ser inspecionada ou vestida.
 */

type Vec3 = [number, number, number];

const WIG_SEAM_Z = -14;
const SIDE_VIEW_CENTER_X = 604;
const SIDE_VIEW_Z_SCALE = 0.80;

// Tabela medida diretamente dos limites reais das 3 pinturas originais (`front`, `side`, `back`)
const WIG_ENVELOPE_SAMPLES: Array<{
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
}> = [
  { y: 138, rx: 48, rzFront: 42, rzBack: 50 },
  { y: 150, rx: 69, rzFront: 56, rzBack: 64 },
  { y: 180, rx: 91, rzFront: 75, rzBack: 80 },
  { y: 210, rx: 105, rzFront: 84, rzBack: 89 },
  { y: 240, rx: 114, rzFront: 88, rzBack: 96 },
  { y: 270, rx: 125, rzFront: 88, rzBack: 105 },
  { y: 300, rx: 129, rzFront: 80, rzBack: 106 },
  { y: 330, rx: 129, rzFront: 72, rzBack: 99 },
  { y: 360, rx: 106, rzFront: 62, rzBack: 78 },
  { y: 396, rx: 80, rzFront: 46, rzBack: 62 },
];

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

function evalWigEnvelope(yCanvas: number): {
  rx: number;
  rzFront: number;
  rzBack: number;
} {
  const samples = WIG_ENVELOPE_SAMPLES;
  if (yCanvas <= samples[0].y) {
    return {
      rx: samples[0].rx,
      rzFront: samples[0].rzFront,
      rzBack: samples[0].rzBack,
    };
  }
  const last = samples[samples.length - 1];
  if (yCanvas >= last.y) {
    return { rx: last.rx, rzFront: last.rzFront, rzBack: last.rzBack };
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (yCanvas >= a.y && yCanvas <= b.y) {
      const t = (yCanvas - a.y) / Math.max(1e-4, b.y - a.y);
      const s = t * t * (3 - 2 * t);
      return {
        rx: lerp(a.rx, b.rx, s),
        rzFront: lerp(a.rzFront, b.rzFront, s),
        rzBack: lerp(a.rzBack, b.rzBack, s),
      };
    }
  }
  return { rx: last.rx, rzFront: last.rzFront, rzBack: last.rzBack };
}

function getRoleRadialBias(role: VectorPassRole): number {
  if (role === 'base') return 0;
  if (role === 'shade') return 0.35;
  if (role === 'innerLine') return 0.68;
  return 0.95; // outerLine
}

function makeTriOriented(
  pa: Vec3,
  pb: Vec3,
  pc: Vec3,
  outHint: Vec3,
  layer: Genshin2DLayerId,
  role: VectorPassRole,
  colorLin: [number, number, number],
  parkedOffset3D: [number, number, number]
): CurvedFlowTriangle3D {
  const e1x = pb[0] - pa[0];
  const e1y = pb[1] - pa[1];
  const e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0];
  const e2y = pc[1] - pa[1];
  const e2z = pc[2] - pa[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const flip = nx * outHint[0] + ny * outHint[1] + nz * outHint[2] < 0;

  const va: ArticulatedVertex3D = { rest: [pa[0], pa[1], pa[2]] };
  const vb: ArticulatedVertex3D = {
    rest: flip ? [pc[0], pc[1], pc[2]] : [pb[0], pb[1], pb[2]],
  };
  const vc: ArticulatedVertex3D = {
    rest: flip ? [pb[0], pb[1], pb[2]] : [pc[0], pc[1], pc[2]],
  };

  return {
    a: va,
    b: vb,
    c: vc,
    layer,
    role,
    colorLin,
    explodeZ: layer === 'frontHair' ? 35 : -35,
    parkedOffset3D,
  };
}

/**
 * Envelope mínimo do crânio calvo 3D (usado exclusivamente para garantir folga positiva
 * da peruca/forro sem nunca encostar na testa, têmporas, orelhas ou occipital).
 */
function enforceSkullClearance(
  x: number,
  y: number,
  z: number,
  minScale: number,
  preserveXY = false
): Vec3 {
  const cy = 66;
  const cz = -9;
  const rx = 74.5;
  const ry = 85.0;
  const rz = z >= cz ? 71.0 : 71.5;

  const dx = x / rx;
  const dy = (y - cy) / ry;
  const dz = (z - cz) / rz;
  const d2 = dx * dx + dy * dy + dz * dz;
  const minD2 = minScale * minScale;

  if (d2 >= minD2) {
    return [x, y, z];
  }

  if (preserveXY) {
    // Mantém X e Y 100% fiéis à pintura frontal/traseira original, ajustando apenas Z para fora do crânio
    const rem = minD2 - dx * dx - dy * dy;
    if (rem > 0) {
      const signZ = z >= cz ? 1 : -1;
      const reqZ = cz + signZ * rz * Math.sqrt(rem);
      if ((signZ > 0 && reqZ > z) || (signZ < 0 && reqZ < z)) {
        return [x, y, reqZ];
      }
    }
    return [x, y, z];
  }

  const d = Math.sqrt(Math.max(1e-6, d2));
  const push = minScale / d;
  return [x * push, cy + (y - cy) * push, cz + (z - cz) * push];
}

/**
 * Mapeia um ponto 2D original das vistas Frente (`sideSign = +1`) ou Costas (`sideSign = -1`)
 * diretamente sobre a abóbada elíptica 3D da peruca, preservando 100% o desenho original!
 */
function mapFrontOrBackHairPt(
  p: Pt2,
  sideSign: 1 | -1,
  isFrontInnerCurtain: boolean,
  radialBias: number
): { pos: Vec3; outDir: Vec3 } {
  const X = p.x - 600;
  const Y = 320 - p.y;
  const { rx, rzFront, rzBack } = evalWigEnvelope(p.y);
  const rz = sideSign === 1 ? rzFront : rzBack;

  const u = clamp(Math.abs(X) / Math.max(20, rx), 0, 1);
  const dome = Math.sqrt(Math.max(0, 1 - u * u));

  // No topo da coroa (`y = 138..162`), fecha suavemente em arco para unir frente e costas sem degrau
  const crownT = clamp((p.y - 138) / 24, 0, 1);
  const crownDome = Math.sqrt(Math.max(0.06, crownT));

  let zBase: number;
  if (isFrontInnerCurtain) {
    // Camada `backHair` visível por dentro da abertura do rosto na vista frontal (fica atrás do pescoço!)
    zBase = WIG_SEAM_Z - rzBack * 0.72 * dome * crownDome;
  } else {
    zBase = WIG_SEAM_Z + sideSign * rz * dome * crownDome;
  }

  // Garante folga positiva sobre a testa/crânio/occipital e maçãs do rosto sem alterar o desenho original em (X, Y)
  if (!isFrontInnerCurtain && p.y <= 345) {
    const cleared = enforceSkullClearance(X, Y, zBase, 1.06, true);
    zBase = cleared[2];
    if (sideSign === 1 && Y >= -14 && Y <= 28 && Math.abs(X) >= 48 && Math.abs(X) <= 78) {
      const cheekBump = 2.6 * (1 - clamp(Math.abs(Y - 6) / 24, 0, 1));
      zBase = Math.max(zBase, 55.2 + cheekBump);
    }
  }

  // Normal horizontal externa da elipse para empurrar `shade`/`innerLine`/`outerLine` perpendicular à superfície
  const rawNx = X / (rx * rx);
  const rawNz = (zBase - WIG_SEAM_Z) / (rz * rz);
  const nl = Math.hypot(rawNx, rawNz) || 1;
  const outNx = rawNx / nl;
  const outNz = rawNz / nl;

  const pos: Vec3 = [
    X + outNx * radialBias,
    Y + (1 - crownT) * radialBias * 0.4,
    zBase + outNz * radialBias,
  ];
  const outDir: Vec3 = isFrontInnerCurtain
    ? [outNx * 0.3, 0, 0.95]
    : [outNx, (1 - crownT) * 0.55, outNz];

  return { pos, outDir };
}

/**
 * Mapeia um ponto 2D original da vista Lateral (`view === 'side'`) sobre os flancos esquerdo (`-1`)
 * e direito (`+1`) da MESMA superfície 3D da peruca — fechando 360° mantendo 100% da pintura lateral original!
 */
function mapSideHairPt(
  p: Pt2,
  lateralSign: -1 | 1,
  radialBias: number
): { pos: Vec3; outDir: Vec3; vNorm: number; sideDome: number } {
  const Y = 320 - p.y;
  const Z = WIG_SEAM_Z + (SIDE_VIEW_CENTER_X - p.x) * SIDE_VIEW_Z_SCALE;
  const { rx, rzFront, rzBack } = evalWigEnvelope(p.y);
  const rz = Z >= WIG_SEAM_Z ? rzFront : rzBack;

  const vNorm = clamp(Math.abs(Z - WIG_SEAM_Z) / Math.max(20, rz), 0, 1);
  const sideDome = Math.sqrt(Math.max(0, 1 - vNorm * vNorm));

  // Na lateral real (`sideDome > 0.58`), a pintura lateral original fica ligeiramente por fora (+0.45px)
  // e ao se aproximar do centro da franja/costas (`sideDome < 0.58`), recua suavemente (-0.9px) para
  // entregar o controle limpo às pinturas originais de Frente e Costas sem nenhum z-fighting!
  const seamBlendOffset = (sideDome - 0.56) * 2.1;
  const xBase = lateralSign * (rx * sideDome + seamBlendOffset);

  const rawNx = xBase / (rx * rx);
  const rawNz = (Z - WIG_SEAM_Z) / (rz * rz);
  const nl = Math.hypot(rawNx, rawNz) || 1;
  const outNx = rawNx / nl;
  const outNz = rawNz / nl;

  return {
    pos: [xBase + outNx * radialBias, Y, Z + outNz * radialBias],
    outDir: [outNx, 0, outNz],
    vNorm,
    sideDome,
  };
}

/**
 * Forro interno oco escuro ("estilo peruca") + fechamento suave da coroa superior,
 * calibrado estritamente POR FORA do crânio calvo 3D (zero interseção com testa, têmporas ou orelhas).
 */
function appendOriginalWigHollowInteriorAndCrown(
  out: CurvedFlowTriangle3D[],
  parkedOffset3D: [number, number, number]
): void {
  const innerDarkLin = hexToLinearRgb('#1b1630');
  const crownFillLin = hexToLinearRgb('#3c3460');
  const crownLitLin = hexToLinearRgb('#4b4275');

  const radialSegs = 24;
  const levels = 6;
  const apexOuter: Vec3 = [0, 183, WIG_SEAM_Z];
  const apexInner: Vec3 = [0, 176, WIG_SEAM_Z];

  const evalShellPt = (az: number, t: number, isInner: boolean): Vec3 => {
    const sinA = Math.sin(az);
    const cosA = Math.cos(az);
    const frontW = Math.max(0, cosA);
    const backW = Math.max(0, -cosA);
    const sideW = Math.abs(sinA);

    // Abertura natural da peruca: para acima da linha da testa na frente, arco sobre as orelhas e nuca atrás
    const yEnd =
      194 * frontW +
      276 * sideW * (1 - 0.38 * frontW) +
      352 * backW * backW;
    const yStart = 139;
    const yCanvas = lerp(yStart, yEnd, Math.pow(t, 0.88));

    const env = evalWigEnvelope(yCanvas);
    const scaleIn = isInner ? 0.91 : 0.955;
    const thetaMax = Math.PI * (0.50 + 0.14 * backW);
    const sT = Math.pow(Math.sin(t * thetaMax), 0.78);

    const rx = env.rx * scaleIn * sT;
    const rz = (cosA >= 0 ? env.rzFront : env.rzBack) * scaleIn * sT;

    const rawX = sinA * rx;
    const rawY = 320 - yCanvas - (isInner ? 3.0 * (1 - t) : 0);
    const rawZ = WIG_SEAM_Z + cosA * rz;

    // Garante estritamente que o forro oco e a tampa nunca penetrem a testa, crânio ou occipital
    return enforceSkullClearance(rawX, rawY, rawZ, isInner ? 1.03 : 1.055, false);
  };

  const outerRows: Vec3[][] = [];
  const innerRows: Vec3[][] = [];
  for (let lv = 1; lv <= levels; lv++) {
    const t = lv / levels;
    const oRow: Vec3[] = [];
    const iRow: Vec3[] = [];
    for (let ai = 0; ai < radialSegs; ai++) {
      const az = (ai / radialSegs) * Math.PI * 2;
      oRow.push(evalShellPt(az, t, false));
      iRow.push(evalShellPt(az, t, true));
    }
    outerRows.push(oRow);
    innerRows.push(iRow);
  }

  for (let ai = 0; ai < radialSegs; ai++) {
    const aj = (ai + 1) % radialSegs;
    const azMid = ((ai + 0.5) / radialSegs) * Math.PI * 2;
    const layer: 'frontHair' | 'backHair' = Math.cos(azMid) >= 0.15 ? 'frontHair' : 'backHair';

    // Tampa suave do topo da coroa (elimina qualquer fresta olhando de cima)
    out.push(
      makeTriOriented(
        apexOuter,
        outerRows[0][ai],
        outerRows[0][aj],
        [0, 1, 0],
        layer,
        'base',
        crownLitLin,
        parkedOffset3D
      )
    );
    out.push(
      makeTriOriented(
        apexInner,
        innerRows[0][aj],
        innerRows[0][ai],
        [0, -1, 0],
        layer,
        'base',
        innerDarkLin,
        parkedOffset3D
      )
    );

    for (let lv = 0; lv < levels - 1; lv++) {
      const a0 = outerRows[lv][ai];
      const a1 = outerRows[lv][aj];
      const b0 = outerRows[lv + 1][ai];
      const b1 = outerRows[lv + 1][aj];
      const outHint: Vec3 = [b0[0], 25, b0[2] - WIG_SEAM_Z];
      const cOuter = lv <= 1 ? crownFillLin : innerDarkLin;

      // Apenas o terço superior da casca interna fecha possíveis frestas da coroa; o restante fica escuro por dentro
      out.push(makeTriOriented(a0, b0, b1, outHint, layer, 'base', cOuter, parkedOffset3D));
      out.push(makeTriOriented(a0, b1, a1, outHint, layer, 'base', cOuter, parkedOffset3D));

      const ia0 = innerRows[lv][ai];
      const ia1 = innerRows[lv][aj];
      const ib0 = innerRows[lv + 1][ai];
      const ib1 = innerRows[lv + 1][aj];
      const inHint: Vec3 = [-outHint[0], -20, -outHint[2]];

      out.push(makeTriOriented(ia0, ib1, ib0, inHint, layer, 'base', innerDarkLin, parkedOffset3D));
      out.push(makeTriOriented(ia0, ia1, ib1, inHint, layer, 'base', innerDarkLin, parkedOffset3D));
    }

    // Fechamento inferior da borda da peruca oca
    const ro0 = outerRows[levels - 1][ai];
    const ro1 = outerRows[levels - 1][aj];
    const ri0 = innerRows[levels - 1][ai];
    const ri1 = innerRows[levels - 1][aj];
    out.push(makeTriOriented(ro0, ri0, ri1, [0, -1, 0], layer, 'base', innerDarkLin, parkedOffset3D));
    out.push(makeTriOriented(ro0, ri1, ro1, [0, -1, 0], layer, 'base', innerDarkLin, parkedOffset3D));
  }
}

/**
 * Monta a Peruca 3D Completa em 360° diretamente sobre a pintura original de Frente, Lateral e Costas!
 */
export function buildGenshinTrue3DWig(
  parkedOffset3D: [number, number, number]
): CurvedFlowTriangle3D[] {
  const triangles: CurvedFlowTriangle3D[] = [];

  // 1. Interior oco escuro da peruca + fechamento da coroa superior
  appendOriginalWigHollowInteriorAndCrown(triangles, parkedOffset3D);

  // 2. PINTURA ORIGINAL FRONTAL (`view === 'front'`, `frontHair` + `backHair` — 100% original!)
  let frontPassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if ((raw.view ?? 'front') !== 'front') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const loopsByLayer = new Map<'frontHair' | 'backHair', Pt2[][]>();
    for (let l = 0; l < rawLoops.length; l++) {
      const loop = rawLoops[l];
      const trueLayer = resolveTrueLoopLayer(raw.layer, loop);
      if (trueLayer !== 'frontHair' && trueLayer !== 'backHair') continue;
      let grp = loopsByLayer.get(trueLayer);
      if (!grp) {
        grp = [];
        loopsByLayer.set(trueLayer, grp);
      }
      grp.push(loop);
    }

    const colorLin = hexToLinearRgb(raw.color);
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + frontPassIdx * 0.004;

    for (const [trueLayer, groupLoops] of loopsByLayer.entries()) {
      const triPts = triangulateEvenOddCurvedLoops(groupLoops, epsilon, maxEdgePx);
      const isFrontInnerCurtain = trueLayer === 'backHair';

      for (let t = 0; t < triPts.length; t++) {
        const [p0, p1, p2] = triPts[t];
        // Remove o resquício 2D da sobrancelha que havia sido fundido à camada `frontHair` acima dos olhos
        // (mantém 100% da franja central `|X| < 19` e das mechas laterais `|X| > 55`!)
        if (!isFrontInnerCurtain) {
          const cx = (p0.x + p1.x + p2.x) / 3 - 600;
          const cy = 320 - (p0.y + p1.y + p2.y) / 3;
          const absX = Math.abs(cx);
          if (absX >= 18.5 && absX <= 54.5 && cy >= 53.5 && cy <= 67.5) {
            continue;
          }
        }
        const m0 = mapFrontOrBackHairPt(p0, 1, isFrontInnerCurtain, radialBias);
        const m1 = mapFrontOrBackHairPt(p1, 1, isFrontInnerCurtain, radialBias);
        const m2 = mapFrontOrBackHairPt(p2, 1, isFrontInnerCurtain, radialBias);
        const outHint: Vec3 = [
          m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
          m0.outDir[1] + m1.outDir[1] + m2.outDir[1],
          m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
        ];
        triangles.push(
          makeTriOriented(
            m0.pos,
            m1.pos,
            m2.pos,
            outHint,
            trueLayer,
            raw.role,
            colorLin,
            parkedOffset3D
          )
        );
      }
      frontPassIdx++;
    }
  }

  // 3. PINTURA ORIGINAL DAS COSTAS (`view === 'back'`, espelhada em X — 100% original!)
  let backPassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if (raw.view !== 'back') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const filteredLoops: Pt2[][] = [];
    for (let l = 0; l < rawLoops.length; l++) {
      const b = computeLoopBounds(rawLoops[l]);
      if (b.cx < 460 || b.cx > 740) continue;
      filteredLoops.push(rawLoops[l].map((p) => ({ x: 1200 - p.x, y: p.y })));
    }
    if (filteredLoops.length === 0) continue;

    const colorLin = hexToLinearRgb(raw.color);
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + backPassIdx * 0.004;

    const triPts = triangulateEvenOddCurvedLoops(filteredLoops, epsilon, maxEdgePx);
    for (let t = 0; t < triPts.length; t++) {
      const [p0, p1, p2] = triPts[t];
      const m0 = mapFrontOrBackHairPt(p0, -1, false, radialBias);
      const m1 = mapFrontOrBackHairPt(p1, -1, false, radialBias);
      const m2 = mapFrontOrBackHairPt(p2, -1, false, radialBias);
      const outHint: Vec3 = [
        m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
        m0.outDir[1] + m1.outDir[1] + m2.outDir[1],
        m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
      ];
      triangles.push(
        makeTriOriented(
          m0.pos,
          m1.pos,
          m2.pos,
          outHint,
          'backHair',
          raw.role,
          colorLin,
          parkedOffset3D
        )
      );
    }
    backPassIdx++;
  }

  // 4. PINTURA ORIGINAL LATERAL (`view === 'side'`, espelhada nos flancos Esquerdo `-X` e Direito `+X` — fecha os 360°!)
  let sidePassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if (raw.view !== 'side') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const hairLoops: Pt2[][] = [];
    for (let l = 0; l < rawLoops.length; l++) {
      const b = computeLoopBounds(rawLoops[l]);
      if (b.maxX <= 740) {
        hairLoops.push(rawLoops[l]);
      }
    }
    if (hairLoops.length === 0) continue;

    const colorLin = hexToLinearRgb(raw.color);
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + sidePassIdx * 0.004;
    // Evita que linhas de contorno da vista lateral cruzem o meio exato da franja (X=0) ou da espinha traseira
    const maxVLimit = raw.role === 'outerLine' ? 0.80 : 0.90;

    const triPts = triangulateEvenOddCurvedLoops(hairLoops, epsilon, maxEdgePx);
    for (const lateralSign of [-1, 1] as const) {
      for (let t = 0; t < triPts.length; t++) {
        const [p0, p1, p2] = triPts[t];
        const m0 = mapSideHairPt(p0, lateralSign, radialBias);
        const m1 = mapSideHairPt(p1, lateralSign, radialBias);
        const m2 = mapSideHairPt(p2, lateralSign, radialBias);

        const avgV = (m0.vNorm + m1.vNorm + m2.vNorm) / 3;
        if (avgV > maxVLimit) continue;

        const avgZ = (m0.pos[2] + m1.pos[2] + m2.pos[2]) / 3;
        const triLayer: 'frontHair' | 'backHair' =
          avgZ >= WIG_SEAM_Z ? 'frontHair' : 'backHair';
        const outHint: Vec3 = [
          m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
          0,
          m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
        ];
        triangles.push(
          makeTriOriented(
            m0.pos,
            m1.pos,
            m2.pos,
            outHint,
            triLayer,
            raw.role,
            colorLin,
            parkedOffset3D
          )
        );
      }
    }
    sidePassIdx++;
  }

  return triangles;
}
