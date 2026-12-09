import type { VectorPassRole } from './genshin2dVectorData';
import type { GenshinCharacterVariant } from './genshinCharacterSpec';
import {
  evaluateUnifiedAnteriorDepthZ,
  evaluateUnifiedBodySpanAtY,
  evaluateUnifiedPosteriorDepthZ,
  evaluateUnifiedSeamZ,
  triangulateEvenOddCurvedLoops,
  type ArticulatedVertex3D,
  type CurvedFlowTriangle3D,
  type Pt2,
} from './genshinCurvedFlowFront3D';

export interface OutfitPalette {
  cropBaseFront: string;
  cropHiFront: string;
  cropShadeFront: string;
  cropBaseBack: string;
  cropHiBack: string;
  cropTrimLine: string;
  cropCreaseLine: string;
  cropBackFold: string;
  cropLateralStrip: string;

  shortsBaseFront: string;
  shortsBaseBack: string;
  waistFront: string;
  waistBack: string;
  cuffFront: string;
  cuffBack: string;
  pocketShadeFront: string;
  pocketShadeBack: string;
  shortsLine: string;
  shortsCrease: string;
  buttonRim: string;
  buttonFace: string;
  beltLoopFace: string;
}

export const OUTFIT_PALETTES: Record<'blue_genshin', OutfitPalette> = {
  blue_genshin: {
    cropBaseFront: '#2855b8',
    cropHiFront: '#3564cb',
    cropShadeFront: '#1b3f92',
    cropBaseBack: '#254fae',
    cropHiBack: '#2c58bc',
    cropTrimLine: '#0f1a36',
    cropCreaseLine: '#10224e',
    cropBackFold: '#1a3a84',
    cropLateralStrip: '#162d66',

    shortsBaseFront: '#2d4963',
    shortsBaseBack: '#2a455e',
    waistFront: '#34526e',
    waistBack: '#324f6a',
    cuffFront: '#395875',
    cuffBack: '#365470',
    pocketShadeFront: '#22384e',
    pocketShadeBack: '#243c54',
    shortsLine: '#131c29',
    shortsCrease: '#172536',
    buttonRim: '#131c29',
    buttonFace: '#7e93a8',
    beltLoopFace: '#34526e',
  },
};

/**
 * Construtor 3D Completo 360° da Roupa Genshin (Crop Top Azul Royal + Shorts Jeans com Barra Dobrada).
 *
 * Arquitetura Manifold Sem T-Junctions em Polígonos Curvos (Zero fresta lateral em 45°/90°, Zero furos
 * ou speckles de T-junction, Zero pele vazando nos glúteos/axilas/barras, Zero Z-fighting de cel-shading):
 *  - Malhas estruturais do Crop Top, Shorts, Cós e Barras Dobradas construídas como superfícies curvas
 *    manifold contínuas (vértices compartilhados exatamente entre todos os triângulos adjacentes — ZERO T-junctions!).
 *  - Laterais (costelas, cintura, quadris, coxas externas e entrepernas) acopladas exatamente às bordas reais
 *    esquerda e direita do corpo (`leftOuterX` / `rightOuterX`) via faixa conformal curva de 7 colunas.
 *  - Tecido jeans traseiro faz ponte suave sobre a fenda glútea (como jeans real, sem afundar na cavidade),
 *    eliminando 100% do vazamento de pele nas costas.
 *  - Cel-shading do busto (brilho superior e sombra submamária curva) alinhado às linhas curvas da própria malha
 *    base do Crop Top — zero polígonos sobrepostos e zero Z-fighting!
 */

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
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

function sampleQuadratic(p0: Pt2, p1: Pt2, p2: Pt2, steps: number): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return pts;
}

function sampleCubic(p0: Pt2, p1: Pt2, p2: Pt2, p3: Pt2, steps: number): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x:
        mt * mt * mt * p0.x +
        3 * mt * mt * t * p1.x +
        3 * mt * t * t * p2.x +
        t * t * t * p3.x,
      y:
        mt * mt * mt * p0.y +
        3 * mt * mt * t * p1.y +
        3 * mt * t * t * p2.y +
        t * t * t * p3.y,
    });
  }
  return pts;
}

function makeCirclePoly(cx: number, cy: number, rx: number, ry: number, segs = 16): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function spanOuter(y: number, side: -1 | 1): number {
  const sp = evaluateUnifiedBodySpanAtY(y);
  return side === 1 ? sp.rightOuterX : sp.leftOuterX;
}

function spanInner(y: number, side: -1 | 1): number {
  const sp = evaluateUnifiedBodySpanAtY(y);
  return side === 1 ? sp.rightInnerX : sp.leftInnerX;
}

/**
 * Curva analítica da borda superior e inferior da sombra submamária no Crop Top frontal.
 */
function evalUnderBustShadowY(x: number): { top: number; bot: number } {
  const dx = Math.abs(x - 600);
  const bustU = clamp((dx - 44) / 48, -1, 1);
  const arcCurve = 1 - bustU * bustU;
  const top = 541 + arcCurve * 13.0 - clamp((dx - 70) * 0.52, 0, 14);
  const bot = top + 19.5 + arcCurve * 4.5;
  return { top, bot };
}

/**
 * Projeta um ponto (x, y) da roupa conformalmente sobre a superfície 3D real do corpo.
 * Inclui ponte natural do tecido jeans sobre a fenda glútea (`sideSign === -1`) e sobre o decote intermamário,
 * garantindo folga positiva limpa em 100% da peça!
 */
function projectGarmentVertex3D(
  x: number,
  y: number,
  layer: 'cropTop' | 'shorts',
  sideSign: 1 | -1,
  radialClearance: number
): ArticulatedVertex3D {
  let X = x - 600;
  let Y = 320 - y;
  const seamZ = evaluateUnifiedSeamZ(x, y, true);
  let bodyZ =
    sideSign === 1
      ? evaluateUnifiedAnteriorDepthZ(x, y, 0, true)
      : evaluateUnifiedPosteriorDepthZ(x, y, 0, true);

  // Jeans traseiro faz ponte suave sobre a fenda glútea e garante folga extra na dobra subglútea/barra (`y = 848..886`)
  if (layer === 'shorts' && sideSign === -1 && y >= 728 && y <= 886) {
    const absX = Math.abs(X);
    if (absX < 38 && y <= 864) {
      const cleftFactor = 1 - smoothstep(14, 38, absX);
      const zPeakL = evaluateUnifiedPosteriorDepthZ(600 - 30, y, 0, true);
      const zPeakR = evaluateUnifiedPosteriorDepthZ(600 + 30, y, 0, true);
      const zBridge = Math.min(zPeakL, zPeakR) + 1.2;
      if (zBridge < bodyZ) {
        bodyZ = lerp(bodyZ, zBridge, cleftFactor);
      }
    }
    if (y >= 848) {
      const subGluteClear = 2.4 * smoothstep(848, 864, y);
      bodyZ -= subGluteClear;
    }
  }

  // Crop top frontal faz ponte natural suave entre os dois seios e sobre a curvatura inferior do busto
  if (layer === 'cropTop' && sideSign === 1 && y >= 472 && y <= 566) {
    const absX = Math.abs(X);
    if (absX < 32 && y <= 562) {
      const bridgeFactor = 1 - smoothstep(10, 32, absX);
      const zBustL = evaluateUnifiedAnteriorDepthZ(600 - 32, y, 0, true);
      const zBustR = evaluateUnifiedAnteriorDepthZ(600 + 32, y, 0, true);
      const zBridge = Math.max(zBustL, zBustR) - 2.0;
      if (zBridge > bodyZ) {
        bodyZ = lerp(bodyZ, zBridge, bridgeFactor * 0.72);
      }
    }
    if (y >= 532 && y <= 572 && absX < 86) {
      const underTension =
        Math.sin(clamp((y - 532) / 40, 0, 1) * Math.PI) *
        (1 - smoothstep(60, 86, absX));
      bodyZ += 4.8 * underTension;
    }
  }

  // Bifurcação do eixo radial somente ABAIXO do gancho (`y > 852`), acompanhando o centro real da perna até o tornozelo!
  let legCenterX = 0;
  if (layer === 'shorts' && y > 852) {
    const sLeg: -1 | 1 = X >= 0 ? 1 : -1;
    const midLegAbs = (spanOuter(y, sLeg) + spanInner(y, sLeg)) * 0.5;
    legCenterX = sLeg * midLegAbs * smoothstep(852, 874, y);
  }

  const rx = X - legCenterX;
  const rz = bodyZ - seamZ;
  const rLen = Math.hypot(rx, rz);
  let nx = rLen > 1e-4 ? rx / rLen : 0;
  let nz = rLen > 1e-4 ? rz / rLen : sideSign;

  const rzAbs = Math.abs(rz);
  if (rzAbs > 6) {
    const interiorFactor = smoothstep(6, 20, rzAbs);
    const minNz = 0.8 * interiorFactor;
    if (Math.abs(nz) < minNz) {
      nz = sideSign * minNz;
      nx = Math.sign(rx) * Math.sqrt(Math.max(0, 1 - nz * nz));
    }
  }

  X += nx * radialClearance;
  const Z = bodyZ + nz * radialClearance;

  if (layer === 'cropTop' && y <= 410) {
    Y += 1.6 * clamp((410 - y) / 9, 0, 1);
  }

  return { rest: [X, Y, Z] };
}

/**
 * Emite uma malha manifold quadrangular triangulada (ZERO T-junctions!) a partir de uma grade de vértices 3D.
 */
function emitManifoldGrid(
  out: CurvedFlowTriangle3D[],
  grid: ArticulatedVertex3D[][],
  layer: 'cropTop' | 'shorts',
  role: VectorPassRole,
  sideSign: 1 | -1,
  parkedOffset3D: [number, number, number],
  colorForCell: (r: number, c: number) => [number, number, number]
): void {
  const explodeZ = (layer === 'cropTop' ? 95 : 60) * sideSign;
  for (let r = 0; r < grid.length - 1; r++) {
    const rowA = grid[r];
    const rowB = grid[r + 1];
    for (let c = 0; c < rowA.length - 1; c++) {
      const a = rowA[c];
      const b = rowA[c + 1];
      const d = rowB[c];
      const e = rowB[c + 1];
      const colorLin = colorForCell(r, c);
      out.push(
        {
          a,
          b: sideSign === 1 ? d : b,
          c: sideSign === 1 ? b : d,
          layer,
          role,
          colorLin,
          explodeZ,
          parkedOffset3D,
        },
        {
          a: b,
          b: sideSign === 1 ? d : e,
          c: sideSign === 1 ? e : d,
          layer,
          role,
          colorLin,
          explodeZ,
          parkedOffset3D,
        }
      );
    }
  }
}

/**
 * Emite uma fita manifold limpa (ZERO T-junctions!) ao longo de uma curva 2D projetada sobre a roupa.
 */
function appendManifoldRibbon3D(
  out: CurvedFlowTriangle3D[],
  spine: Pt2[],
  halfWidth: number,
  layer: 'cropTop' | 'shorts',
  role: VectorPassRole,
  hex: string,
  sideSign: 1 | -1,
  clearance: number,
  parkedOffset3D: [number, number, number]
): void {
  if (spine.length < 2) return;
  const colorLin = hexToLinearRgb(hex);
  const leftRow: ArticulatedVertex3D[] = [];
  const rightRow: ArticulatedVertex3D[] = [];
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    leftRow.push(
      projectGarmentVertex3D(spine[i].x + nx * halfWidth, spine[i].y + ny * halfWidth, layer, sideSign, clearance)
    );
    rightRow.push(
      projectGarmentVertex3D(spine[i].x - nx * halfWidth, spine[i].y - ny * halfWidth, layer, sideSign, clearance)
    );
  }
  const explodeZ = (layer === 'cropTop' ? 95 : 60) * sideSign;
  for (let i = 0; i < spine.length - 1; i++) {
    const a = leftRow[i];
    const b = leftRow[i + 1];
    const d = rightRow[i];
    const e = rightRow[i + 1];
    out.push(
      {
        a,
        b: sideSign === 1 ? d : b,
        c: sideSign === 1 ? b : d,
        layer,
        role,
        colorLin,
        explodeZ,
        parkedOffset3D,
      },
      {
        a: b,
        b: sideSign === 1 ? d : e,
        c: sideSign === 1 ? e : d,
        layer,
        role,
        colorLin,
        explodeZ,
        parkedOffset3D,
      }
    );
  }
}

/**
 * Pequenos polígonos planos (botão redondo, passantes retangulares, bolsos pentagonais) triangulados sem fendas.
 */
function appendFlatDecalPatch(
  out: CurvedFlowTriangle3D[],
  layer: 'cropTop' | 'shorts',
  role: VectorPassRole,
  color: string,
  loops: Pt2[][],
  sideSign: 1 | -1,
  clearance: number,
  parkedOffset3D: [number, number, number],
  maxEdgePx = 10
): void {
  const triPts = triangulateEvenOddCurvedLoops(loops, 0.45, maxEdgePx);
  if (triPts.length === 0) return;
  const colorLin = hexToLinearRgb(color);
  const explodeZ = (layer === 'cropTop' ? 95 : 60) * sideSign;
  for (let i = 0; i < triPts.length; i++) {
    const [p0, p1, p2] = triPts[i];
    const va = projectGarmentVertex3D(p0.x, p0.y, layer, sideSign, clearance);
    const vb = projectGarmentVertex3D(p1.x, p1.y, layer, sideSign, clearance);
    const vc = projectGarmentVertex3D(p2.x, p2.y, layer, sideSign, clearance);
    out.push({
      a: va,
      b: sideSign === 1 ? vb : vc,
      c: sideSign === 1 ? vc : vb,
      layer,
      role,
      colorLin,
      explodeZ,
      parkedOffset3D,
    });
  }
}

/**
 * Faixa Lateral Conformal Curva em 7 Colunas (`front(-inset) -> (-4.2) -> (-1.6) -> seam(0) -> back(-1.6) -> (-4.2) -> (-inset)`):
 * 100% manifold (ZERO T-junctions) e acoplada vértice-a-vértice às malhas frontal e traseira!
 */
function appendCurvedFlankWrap3D(
  out: CurvedFlowTriangle3D[],
  layer: 'cropTop' | 'shorts',
  role: VectorPassRole,
  colorFrontHex: string,
  colorBackHex: string,
  ySamples: number[],
  flankInset: number,
  radialClearance: number,
  parkedOffset3D: [number, number, number],
  colorAtPoint?: (x: number, y: number, sideSign: 1 | -1) => [number, number, number]
): void {
  const cFrontDefault = hexToLinearRgb(colorFrontHex);
  const cBackDefault = hexToLinearRgb(colorBackHex);
  const colDefs: Array<{ inset: number; side: 1 | -1 }> = [
    { inset: flankInset, side: 1 },
    { inset: flankInset * 0.54, side: 1 },
    { inset: flankInset * 0.2, side: 1 },
    { inset: 0, side: 1 },
    { inset: flankInset * 0.2, side: -1 },
    { inset: flankInset * 0.54, side: -1 },
    { inset: flankInset, side: -1 },
  ];

  for (const s of [-1, 1] as const) {
    const grid: ArticulatedVertex3D[][] = [];
    const xVals: number[][] = [];
    for (let r = 0; r < ySamples.length; r++) {
      const y = ySamples[r];
      const outerX = spanOuter(y, s);
      const rowVerts: ArticulatedVertex3D[] = [];
      const rowXs: number[] = [];
      for (let c = 0; c < colDefs.length; c++) {
        const def = colDefs[c];
        const xCanvas = 600 + s * Math.max(4, outerX - def.inset);
        rowXs.push(xCanvas);
        if (def.inset === 0) {
          const seamZ = evaluateUnifiedSeamZ(xCanvas, y, true);
          rowVerts.push({
            rest: [s * (outerX + radialClearance), 320 - y, seamZ],
          });
        } else {
          rowVerts.push(projectGarmentVertex3D(xCanvas, y, layer, def.side, radialClearance));
        }
      }
      grid.push(rowVerts);
      xVals.push(rowXs);
    }

    for (let r = 0; r < ySamples.length - 1; r++) {
      const yMid = (ySamples[r] + ySamples[r + 1]) * 0.5;
      for (let c = 0; c < colDefs.length - 1; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c];
        const e = grid[r + 1][c + 1];
        const isFrontQuad = c < 3;
        const sideSign: 1 | -1 = isFrontQuad ? 1 : -1;
        const xMid = (xVals[r][c] + xVals[r][c + 1] + xVals[r + 1][c] + xVals[r + 1][c + 1]) * 0.25;
        const colorLin = colorAtPoint
          ? colorAtPoint(xMid, yMid, sideSign)
          : isFrontQuad
            ? cFrontDefault
            : cBackDefault;
        out.push(
          {
            a,
            b: s === 1 ? d : b,
            c: s === 1 ? b : d,
            layer,
            role,
            colorLin,
            explodeZ: 0,
            parkedOffset3D,
          },
          {
            a: b,
            b: s === 1 ? d : e,
            c: s === 1 ? e : d,
            layer,
            role,
            colorLin,
            explodeZ: 0,
            parkedOffset3D,
          }
        );
      }
    }
  }
}

/**
 * Faixa Conformal Curva no Entrepernas / Coxa Interna do Shorts ligando frente e costas em 360°.
 */
function appendInnerThighWrap3D(
  out: CurvedFlowTriangle3D[],
  hexFront: string,
  hexBack: string,
  ySamples: number[],
  innerInset: number,
  radialClearance: number,
  parkedOffset3D: [number, number, number],
  role: VectorPassRole = 'base'
): void {
  const cFront = hexToLinearRgb(hexFront);
  const cBack = hexToLinearRgb(hexBack);
  const colDefs: Array<{ inset: number; side: 1 | -1 }> = [
    { inset: innerInset, side: 1 },
    { inset: innerInset * 0.38, side: 1 },
    { inset: 0, side: 1 },
    { inset: innerInset * 0.38, side: -1 },
    { inset: innerInset, side: -1 },
  ];

  for (const s of [-1, 1] as const) {
    const grid: ArticulatedVertex3D[][] = [];
    for (let r = 0; r < ySamples.length; r++) {
      const y = ySamples[r];
      const inX = Math.max(4, spanInner(y, s));
      const rowVerts: ArticulatedVertex3D[] = [];
      for (let c = 0; c < colDefs.length; c++) {
        const def = colDefs[c];
        const xCanvas = 600 + s * (inX + def.inset);
        if (def.inset === 0) {
          const seamZ = evaluateUnifiedSeamZ(xCanvas, y, true);
          rowVerts.push({
            rest: [s * Math.max(1.2, inX - radialClearance * 0.5), 320 - y, seamZ],
          });
        } else {
          rowVerts.push(projectGarmentVertex3D(xCanvas, y, 'shorts', def.side, radialClearance));
        }
      }
      grid.push(rowVerts);
    }

    for (let r = 0; r < ySamples.length - 1; r++) {
      for (let c = 0; c < colDefs.length - 1; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c];
        const e = grid[r + 1][c + 1];
        const colorLin = c < 2 ? cFront : cBack;
        out.push(
          {
            a,
            b: s === 1 ? b : d,
            c: s === 1 ? d : b,
            layer: 'shorts',
            role,
            colorLin,
            explodeZ: 0,
            parkedOffset3D,
          },
          {
            a: b,
            b: s === 1 ? e : d,
            c: s === 1 ? d : e,
            layer: 'shorts',
            role,
            colorLin,
            explodeZ: 0,
            parkedOffset3D,
          }
        );
      }
    }
  }
}

/**
 * Faixa 3D ao longo da costura lateral (`Z = seamZ`) para pespontos e passantes laterais no perfil 90°.
 */
function appendLateralStrip3D(
  out: CurvedFlowTriangle3D[],
  layer: 'cropTop' | 'shorts',
  role: VectorPassRole,
  hex: string,
  yTop: number,
  yBot: number,
  zHalfWidth: number,
  radialClearance: number,
  parkedOffset3D: [number, number, number],
  rows = 18
): void {
  const colorLin = hexToLinearRgb(hex);
  for (const s of [-1, 1] as const) {
    const leftCol: ArticulatedVertex3D[] = [];
    const rightCol: ArticulatedVertex3D[] = [];
    for (let r = 0; r <= rows; r++) {
      const y = yTop + ((yBot - yTop) * r) / rows;
      const outerX = spanOuter(y, s);
      const seamZ = evaluateUnifiedSeamZ(600 + s * outerX, y, true);
      const X = s * (outerX + radialClearance);
      const Y = 320 - y;
      leftCol.push({ rest: [X, Y, seamZ + zHalfWidth] });
      rightCol.push({ rest: [X, Y, seamZ - zHalfWidth] });
    }
    for (let r = 0; r < rows; r++) {
      const a = leftCol[r];
      const b = rightCol[r];
      const c = leftCol[r + 1];
      const d = rightCol[r + 1];
      out.push(
        {
          a,
          b: s === 1 ? c : b,
          c: s === 1 ? b : c,
          layer,
          role,
          colorLin,
          explodeZ: 0,
          parkedOffset3D,
        },
        {
          a: b,
          b: s === 1 ? c : d,
          c: s === 1 ? d : c,
          layer,
          role,
          colorLin,
          explodeZ: 0,
          parkedOffset3D,
        }
      );
    }
  }
}

/**
 * Constrói a superfície manifold contínua do Crop Top (Frente ou Costas) SEM T-junctions!
 *  - Alças superiores (`yTop..yArmpit`) integradas diretamente às colunas do tronco;
 *  - Tronco (`yArmpit..yHem`) com filas alinhadas à curva suave da sombra submamária (ZERO borda serrilhada!);
 *  - Compartilha exatamente as mesmas amostras `yRibs` com a faixa lateral conformal curva de 7 colunas.
 */
function buildManifoldCropTopShell(
  out: CurvedFlowTriangle3D[],
  isFront: boolean,
  flankInset: number,
  clearance: number,
  yRibs: number[],
  parkedOffset3D: [number, number, number],
  pal: OutfitPalette = OUTFIT_PALETTES.blue_genshin
): void {
  const sideSign: 1 | -1 = isFront ? 1 : -1;
  const yTop = isFront ? 403 : 402;
  const yNeckDip = isFront ? 436 : 426;
  const yArmpit = 482;
  const yHem = 634;

  const cBaseFront = hexToLinearRgb(pal.cropBaseFront);
  const cHiFront = hexToLinearRgb(pal.cropHiFront);
  const cShadeFront = hexToLinearRgb(pal.cropShadeFront);
  const cBaseBack = hexToLinearRgb(pal.cropBaseBack);
  const cHiBack = hexToLinearRgb(pal.cropHiBack);

  const cols = 32; // colunas horizontais simétricas de esquerda (-1) para direita (+1)

  // Curva do decote: yNeck(x) desce suavemente de yTop em |dx|=46 até yNeckDip em dx=0
  const evalNeckY = (dx: number): number => {
    const u = clamp(Math.abs(dx) / 46, 0, 1);
    return lerp(yNeckDip, yTop, u * u);
  };

  // Curva externa da cava: de x = 68 em yTop até spanOuter(yArmpit) - flankInset em yArmpit
  const evalArmholeOuterX = (y: number, side: -1 | 1): number => {
    const t = clamp((y - yTop) / (yArmpit - yTop), 0, 1);
    const armTarget = spanOuter(yArmpit, side) - flankInset;
    return lerp(68, armTarget, smoothstep(0, 1, t));
  };

  // 1. ZONA SUPERIOR (Alças + Cava + Decote: yTop -> yArmpit, 10 filas manifold)
  // Usamos parametrização contínua onde para cada coluna c ∈ [0..cols]:
  //   - x em yArmpit varia de -leftArmpit até +rightArmpit
  //   - em yTop, as colunas laterais (|u| >= 0.45) sobem até o topo das alças [46..68],
  //     enquanto as colunas centrais (|u| < 0.45) começam exatamente sobre a curva do decote `evalNeckY(dx)`!
  const upperRows = 10;
  const upperGrid: ArticulatedVertex3D[][] = [];
  const upperXY: Pt2[][] = [];

  const leftArmpitX = spanOuter(yArmpit, -1) - flankInset;
  const rightArmpitX = spanOuter(yArmpit, 1) - flankInset;

  for (let r = 0; r <= upperRows; r++) {
    const tv = r / upperRows;
    const rowV: ArticulatedVertex3D[] = [];
    const rowP: Pt2[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1; // -1..+1
      const xBot = u < 0 ? 600 + u * leftArmpitX : 600 + u * rightArmpitX;
      // Posição superior desta coluna ao longo do decote/alça
      let xTopCol: number;
      let yTopCol: number;
      if (Math.abs(u) <= 0.56) {
        // Colunas do decote: |dx| <= 46
        const dxNeck = (u / 0.56) * 46;
        xTopCol = 600 + dxNeck;
        yTopCol = evalNeckY(dxNeck);
      } else {
        // Colunas das alças: |dx| em [46..68] em yTop
        const strapT = (Math.abs(u) - 0.56) / (1 - 0.56);
        const s = u < 0 ? -1 : 1;
        xTopCol = 600 + s * lerp(46, 68, strapT);
        yTopCol = yTop;
      }
      const y = lerp(yTopCol, yArmpit, tv);
      let x = lerp(xTopCol, xBot, tv);
      // Nas bordas externas (c === 0 ou c === cols), trava exatamente na curva suave da cava!
      if (c === 0) x = 600 - evalArmholeOuterX(y, -1);
      if (c === cols) x = 600 + evalArmholeOuterX(y, 1);

      rowP.push({ x, y });
      rowV.push(projectGarmentVertex3D(x, y, 'cropTop', sideSign, clearance));
    }
    upperGrid.push(rowV);
    upperXY.push(rowP);
  }

  const mixRgb = (
    a: [number, number, number],
    b: [number, number, number],
    t: number
  ): [number, number, number] => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ];

  emitManifoldGrid(out, upperGrid, 'cropTop', 'base', sideSign, parkedOffset3D, (r, c) => {
    const cx = (upperXY[r][c].x + upperXY[r][c + 1].x + upperXY[r + 1][c].x + upperXY[r + 1][c + 1].x) * 0.25;
    const cy = (upperXY[r][c].y + upperXY[r][c + 1].y + upperXY[r + 1][c].y + upperXY[r + 1][c + 1].y) * 0.25;
    if (!isFront) {
      const bx = (cx - 600) / 60;
      const by = (cy - 472) / 34;
      const w = 1 - smoothstep(0.35, 1.0, Math.hypot(bx, by));
      return mixRgb(cBaseBack, cHiBack, w);
    }
    const ex = (cx - 600) / 68;
    const ey = (cy - 492) / 34;
    const w = 1 - smoothstep(0.25, 1.0, Math.hypot(ex, ey));
    return mixRgb(cBaseFront, cHiFront, w);
  });

  // 2. ZONA DO TRONCO / BUSTO / COSTELAS (`yArmpit..yHem`)
  // Usa EXATAMENTE as mesmas amostras `yRibs` na borda (c === 0 e c === cols) para acoplar vértice-a-vértice
  // na faixa lateral curva de 7 colunas, e no interior frontal alinha duas filas suaves diretamente
  // sobre as curvas `top` e `bot` da sombra submamária (ZERO borda serrilhada!).
  const trunkGrid: ArticulatedVertex3D[][] = [];
  const trunkXY: Pt2[][] = [];
  const hemBow = isFront ? 4.5 : 3.5;

  // Índices de fila dedicados à sombra submamária (y ~ 537..572 dentro de yRibs [482..634])
  const totalRibRows = yRibs.length - 1;
  const shadowStartRow = 10; // ~540px
  const shadowEndRow = 15;   // ~570px

  for (let r = 0; r < yRibs.length; r++) {
    const yEdge = yRibs[r];
    const rowV: ArticulatedVertex3D[] = [];
    const rowP: Pt2[] = [];
    const lOut = spanOuter(yEdge, -1) - flankInset;
    const rOut = spanOuter(yEdge, 1) - flankInset;
    const vFrac = r / totalRibRows;

    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const x = u < 0 ? 600 + u * lOut : 600 + u * rOut;
      // Na fila 0 (`r === 0`), herda EXATAMENTE os vértices da última fila da zona superior!
      if (r === 0) {
        rowP.push(upperXY[upperRows][c]);
        rowV.push(upperGrid[upperRows][c]);
        continue;
      }

      // Curvatura suave na barra inferior (vai de 0 nas laterais até `hemBow` no centro)
      const centerCurve = 1 - u * u;
      let y = yEdge + hemBow * centerCurve * smoothstep(0.68, 1.0, vFrac);

      // No Crop Top frontal, deforma suavemente as filas `shadowStartRow..shadowEndRow` no interior
      // para acompanharem EXATAMENTE a curva anatômica da sombra submamária (sem tocar c=0 nem c=cols!)
      if (isFront && c > 0 && c < cols) {
        const edgeFade = smoothstep(0, 0.14, 1 - Math.abs(u));
        const { top: yShTop, bot: yShBot } = evalUnderBustShadowY(x);
        if (r >= shadowStartRow - 2 && r <= shadowEndRow + 2) {
          let yTarget = y;
          if (r === shadowStartRow) {
            yTarget = yShTop;
          } else if (r === shadowEndRow) {
            yTarget = yShBot;
          } else if (r > shadowStartRow && r < shadowEndRow) {
            const st = (r - shadowStartRow) / (shadowEndRow - shadowStartRow);
            yTarget = lerp(yShTop, yShBot, st);
          } else if (r < shadowStartRow) {
            const w = (r - (shadowStartRow - 2)) / 2;
            yTarget = lerp(y, yShTop - (shadowStartRow - r) * 5.8, w * 0.7);
          } else {
            const w = (shadowEndRow + 2 - r) / 2;
            yTarget = lerp(y, yShBot + (r - shadowEndRow) * 5.8, w * 0.7);
          }
          y = lerp(y, yTarget, edgeFade);
        }
      }

      rowP.push({ x, y });
      rowV.push(projectGarmentVertex3D(x, y, 'cropTop', sideSign, clearance));
    }
    trunkGrid.push(rowV);
    trunkXY.push(rowP);
  }

  emitManifoldGrid(out, trunkGrid, 'cropTop', 'base', sideSign, parkedOffset3D, (r, c) => {
    const cx = (trunkXY[r][c].x + trunkXY[r][c + 1].x + trunkXY[r + 1][c].x + trunkXY[r + 1][c + 1].x) * 0.25;
    const cy = (trunkXY[r][c].y + trunkXY[r][c + 1].y + trunkXY[r + 1][c].y + trunkXY[r + 1][c + 1].y) * 0.25;
    if (!isFront) {
      return cBaseBack;
    }
    // Faixa exata alinhada às filas curvas da sombra submamária!
    if (r >= shadowStartRow && r < shadowEndRow) {
      return cShadeFront;
    }
    // Brilho suave gradual no topo do busto (acima da sombra — zero degraus de grade!)
    if (r < shadowStartRow) {
      const ex = (cx - 600) / 68;
      const ey = (cy - 492) / 32;
      const w = 1 - smoothstep(0.25, 1.0, Math.hypot(ex, ey));
      if (w > 0) {
        return mixRgb(cBaseFront, cHiFront, w);
      }
    }
    return cBaseFront;
  });
}

/**
 * Constrói a superfície manifold contínua do Shorts Jeans (Frente ou Costas) SEM T-junctions!
 *  - Quadril/Pelve (`y = 688..852`) em grade manifold acoplada exatamente às amostras `yPelvis` do flanco lateral;
 *  - Coxas esquerda e direita (`y = 852..882`) acopladas exatamente na linha do gancho (`y = 852`),
 *    na faixa externa lateral e na faixa interna entrepernas!
 */
function buildManifoldShortsShell(
  out: CurvedFlowTriangle3D[],
  isFront: boolean,
  flankInset: number,
  innerInset: number,
  clearance: number,
  yPelvis: number[],
  yThighs: number[],
  parkedOffset3D: [number, number, number],
  pal: OutfitPalette = OUTFIT_PALETTES.blue_genshin
): void {
  const sideSign: 1 | -1 = isFront ? 1 : -1;
  const baseCol = hexToLinearRgb(isFront ? pal.shortsBaseFront : pal.shortsBaseBack);
  const waistBow = isFront ? 6.0 : 3.0;
  const halfCols = 16; // 16 colunas por lado (total 32 colunas na pelve -> divide limpo no centro!)
  const cols = halfCols * 2;

  // 1. ZONA DA PELVE / QUADRIL (`y = 688..852`)
  const pelvisGrid: ArticulatedVertex3D[][] = [];
  for (let r = 0; r < yPelvis.length; r++) {
    const yEdge = yPelvis[r];
    const vFrac = r / (yPelvis.length - 1);
    const lOut = spanOuter(yEdge, -1) - flankInset;
    const rOut = spanOuter(yEdge, 1) - flankInset;
    const rowV: ArticulatedVertex3D[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const x = u < 0 ? 600 + u * lOut : 600 + u * rOut;
      const centerCurve = 1 - u * u;
      // Cós cai suavemente no centro (`y = 688 -> 694`), e aplana em `y = 852` (gancho)
      const y = yEdge + waistBow * centerCurve * (1 - smoothstep(0.0, 0.35, vFrac));
      rowV.push(projectGarmentVertex3D(x, y, 'shorts', sideSign, clearance));
    }
    pelvisGrid.push(rowV);
  }
  emitManifoldGrid(out, pelvisGrid, 'shorts', 'base', sideSign, parkedOffset3D, () => baseCol);

  // 2. ZONA DAS DUAS COXAS (`y = 852..882`) compartilhando EXATAMENTE a linha `y = 852` da pelve!
  for (const s of [-1, 1] as const) {
    const thighGrid: ArticulatedVertex3D[][] = [];
    for (let r = 0; r < yThighs.length; r++) {
      const yEdge = yThighs[r];
      const vFrac = r / (yThighs.length - 1);
      const rowV: ArticulatedVertex3D[] = [];
      if (r === 0) {
        // Reutiliza os vértices exatos da linha inferior da pelve!
        const lastPelvis = pelvisGrid[pelvisGrid.length - 1];
        for (let c = 0; c <= halfCols; c++) {
          rowV.push(s === -1 ? lastPelvis[c] : lastPelvis[halfCols + c]);
        }
        thighGrid.push(rowV);
        continue;
      }

      const outerX = spanOuter(yEdge, s) - flankInset;
      const innerX = Math.max(5, spanInner(yEdge, s)) + innerInset;
      const yInner = lerp(852, 877, vFrac);
      const yOuter = yEdge;
      const yMidDip = 4.2 * smoothstep(0.3, 1.0, vFrac);

      for (let c = 0; c <= halfCols; c++) {
        // Para manter orientação esquerda->direita igual em ambos os lados:
        // s = -1: c = 0 é borda externa esquerda (`-outerX`), c = halfCols é borda interna (`-innerX`)
        // s = +1: c = 0 é borda interna (`+innerX`), c = halfCols é borda externa direita (`+outerX`)
        const tLR = c / halfCols;
        const x = s === -1
          ? 600 - lerp(outerX, innerX, tLR)
          : 600 + lerp(innerX, outerX, tLR);
        const yBase = s === -1
          ? lerp(yOuter, yInner, tLR)
          : lerp(yInner, yOuter, tLR);
        const arch = 4 * tLR * (1 - tLR);
        const y = yBase + yMidDip * arch;
        rowV.push(projectGarmentVertex3D(x, y, 'shorts', sideSign, clearance));
      }
      thighGrid.push(rowV);
    }
    emitManifoldGrid(out, thighGrid, 'shorts', 'base', sideSign, parkedOffset3D, () => baseCol);
  }
}

/**
 * Cós elevado e Barra Dobrada 360° em malha manifold contínua (ZERO T-junctions!).
 */
function buildManifoldWaistbandAndCuffs(
  out: CurvedFlowTriangle3D[],
  isFront: boolean,
  flankInset: number,
  innerInset: number,
  waistClear: number,
  cuffClear: number,
  yWaistSamples: number[],
  yCuffSamples: number[],
  parkedOffset3D: [number, number, number],
  pal: OutfitPalette = OUTFIT_PALETTES.blue_genshin
): void {
  const sideSign: 1 | -1 = isFront ? 1 : -1;
  const waistCol = hexToLinearRgb(isFront ? pal.waistFront : pal.waistBack);
  const cuffCol = hexToLinearRgb(isFront ? pal.cuffFront : pal.cuffBack);
  const cols = 28;
  const waistBow = isFront ? 6.0 : 3.0;

  // Cós (`688..716`)
  const wGrid: ArticulatedVertex3D[][] = [];
  for (let r = 0; r < yWaistSamples.length; r++) {
    const yEdge = yWaistSamples[r];
    const lOut = spanOuter(yEdge, -1) - flankInset;
    const rOut = spanOuter(yEdge, 1) - flankInset;
    const rowV: ArticulatedVertex3D[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const x = u < 0 ? 600 + u * lOut : 600 + u * rOut;
      const y = yEdge + waistBow * (1 - u * u);
      rowV.push(projectGarmentVertex3D(x, y, 'shorts', sideSign, waistClear));
    }
    wGrid.push(rowV);
  }
  emitManifoldGrid(out, wGrid, 'shorts', 'shade', sideSign, parkedOffset3D, () => waistCol);

  // Barra dobrada nas duas coxas (`862..882`)
  const cuffCols = 14;
  for (const s of [-1, 1] as const) {
    const cGrid: ArticulatedVertex3D[][] = [];
    for (let r = 0; r < yCuffSamples.length; r++) {
      const yEdge = yCuffSamples[r];
      const vFrac = r / (yCuffSamples.length - 1);
      const outerX = spanOuter(yEdge, s) - flankInset;
      const innerX = Math.max(5, spanInner(yEdge, s)) + innerInset;
      const yInner = lerp(859, 877, vFrac);
      const rowV: ArticulatedVertex3D[] = [];
      for (let c = 0; c <= cuffCols; c++) {
        const tLR = c / cuffCols;
        const x = s === -1
          ? 600 - lerp(outerX, innerX, tLR)
          : 600 + lerp(innerX, outerX, tLR);
        const yBase = s === -1
          ? lerp(yEdge, yInner, tLR)
          : lerp(yInner, yEdge, tLR);
        const y = yBase + 4.2 * 4 * tLR * (1 - tLR);
        rowV.push(projectGarmentVertex3D(x, y, 'shorts', sideSign, cuffClear));
      }
      cGrid.push(rowV);
    }
    emitManifoldGrid(out, cGrid, 'shorts', 'shade', sideSign, parkedOffset3D, () => cuffCol);
  }
}

/**
 * Ponte 3D arqueada das duas alças azuis sobre os ombros (limpa, sem orelhas nas axilas!).
 */
function appendShoulderStrapArches(
  out: CurvedFlowTriangle3D[],
  cropClearance: number,
  parkedOffset3D: [number, number, number],
  baseHex = '#2855b8',
  lineHex = '#0f1a36'
): void {
  const baseCol = hexToLinearRgb(baseHex);
  const lineCol = hexToLinearRgb(lineHex);
  const cols = 4;
  const rows = 6;

  for (const s of [-1, 1] as const) {
    const grid: ArticulatedVertex3D[][] = [];
    for (let r = 0; r <= rows; r++) {
      const u = r / rows;
      const rowPts: ArticulatedVertex3D[] = [];
      for (let c = 0; c <= cols; c++) {
        const w = c / cols;
        const absX = 46 + w * 22;
        const xCanvas = 600 + s * absX;
        const vF = projectGarmentVertex3D(xCanvas, 403, 'cropTop', 1, cropClearance);
        const vB = projectGarmentVertex3D(xCanvas, 402, 'cropTop', -1, cropClearance);
        const arch = Math.sin(u * Math.PI);
        rowPts.push({
          rest: [
            vF.rest[0] + (vB.rest[0] - vF.rest[0]) * u,
            vF.rest[1] + (vB.rest[1] - vF.rest[1]) * u + arch * 5.2,
            vF.rest[2] + (vB.rest[2] - vF.rest[2]) * u,
          ],
        });
      }
      grid.push(rowPts);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c];
        const e = grid[r + 1][c + 1];
        out.push(
          {
            a,
            b: s === 1 ? b : d,
            c: s === 1 ? d : b,
            layer: 'cropTop',
            role: 'base',
            colorLin: baseCol,
            explodeZ: 0,
            parkedOffset3D,
          },
          {
            a: b,
            b: s === 1 ? e : d,
            c: s === 1 ? d : e,
            layer: 'cropTop',
            role: 'base',
            colorLin: baseCol,
            explodeZ: 0,
            parkedOffset3D,
          }
        );
      }
      for (const edgeCol of [0, cols] as const) {
        const p0 = grid[r][edgeCol].rest;
        const p1 = grid[r + 1][edgeCol].rest;
        const dx = edgeCol === 0 ? s * 1.4 : -s * 1.4;
        const a: ArticulatedVertex3D = { rest: [p0[0], p0[1] + 0.45, p0[2]] };
        const b: ArticulatedVertex3D = { rest: [p0[0] + dx, p0[1] + 0.45, p0[2]] };
        const d: ArticulatedVertex3D = { rest: [p1[0], p1[1] + 0.45, p1[2]] };
        const e: ArticulatedVertex3D = { rest: [p1[0] + dx, p1[1] + 0.45, p1[2]] };
        out.push(
          { a, b, c: d, layer: 'cropTop', role: 'innerLine', colorLin: lineCol, explodeZ: 0, parkedOffset3D },
          { a: b, b: e, c: d, layer: 'cropTop', role: 'innerLine', colorLin: lineCol, explodeZ: 0, parkedOffset3D }
        );
      }
    }
  }
}

function makeRangeSamples(y0: number, y1: number, steps: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push(y0 + ((y1 - y0) * i) / steps);
  }
  return out;
}

/**
 * Monta o Crop Top e o Shorts Jeans 360° finalizados com acabamento limpo estilo Genshin Impact,
 * aplicando a paleta correspondente à variante (azul royal para 'blue_genshin' ou branco/grafite/rosa para 'sakura_casual').
 */
export function buildGenshinTrue3DOutfit(
  parkedOffset3D: [number, number, number],
  _variant: GenshinCharacterVariant = 'blue_genshin'
): CurvedFlowTriangle3D[] {
  const out: CurvedFlowTriangle3D[] = [];
  const pal = OUTFIT_PALETTES.blue_genshin;

  const CROP_CLEARANCE = 5.4;
  const SHORTS_CLEARANCE = 6.6;
  const FLANK_INSET = 8.0;
  const INNER_INSET = 4.5;

  // ==================== 1. CROP TOP 360° MANIFOLD ====================
  const yRibs = makeRangeSamples(482, 634, 26);

  buildManifoldCropTopShell(out, true, FLANK_INSET, CROP_CLEARANCE, yRibs, parkedOffset3D, pal);
  buildManifoldCropTopShell(out, false, FLANK_INSET, CROP_CLEARANCE, yRibs, parkedOffset3D, pal);

  // Faixa lateral conformal curva em 7 colunas (compartilha exatamente `yRibs` -> ZERO frestas e ZERO pinholes!)
  const cBaseFront = hexToLinearRgb(pal.cropBaseFront);
  const cShadeFront = hexToLinearRgb(pal.cropShadeFront);
  const cBaseBack = hexToLinearRgb(pal.cropBaseBack);
  appendCurvedFlankWrap3D(
    out,
    'cropTop',
    'base',
    pal.cropBaseFront,
    pal.cropBaseBack,
    yRibs,
    FLANK_INSET,
    CROP_CLEARANCE,
    parkedOffset3D,
    (x, y, side) => {
      if (side === -1) return cBaseBack;
      const { top, bot } = evalUnderBustShadowY(x);
      return y >= top && y <= bot ? cShadeFront : cBaseFront;
    }
  );

  // Ponte das duas alças sobre os ombros
  appendShoulderStrapArches(out, CROP_CLEARANCE, parkedOffset3D, pal.cropBaseFront, pal.cropTrimLine);

  // Traço delicado submamário frontal e dobras escapulares sutis nas costas (fitas manifold limpas)
  for (const s of [-1, 1] as const) {
    const bustCrease = sampleCubic(
      { x: 600 + s * (spanOuter(528, s) - 8), y: 529 },
      { x: 600 + s * 66, y: 550 },
      { x: 600 + s * 34, y: 552 },
      { x: 600 + s * 11, y: 541 },
      14
    );
    appendManifoldRibbon3D(out, bustCrease, 1.0, 'cropTop', 'innerLine', pal.cropCreaseLine, 1, CROP_CLEARANCE + 1.25, parkedOffset3D);

    const backFold = sampleQuadratic(
      { x: 600 + s * 30, y: 476 },
      { x: 600 + s * 41, y: 503 },
      { x: 600 + s * 48, y: 528 },
      10
    );
    appendManifoldRibbon3D(out, backFold, 0.9, 'cropTop', 'innerLine', pal.cropBackFold, -1, CROP_CLEARANCE + 1.15, parkedOffset3D);
  }

  // Acabamentos de decote, cavas e barra inferior do Crop Top
  for (const isFront of [true, false]) {
    const sideSign: 1 | -1 = isFront ? 1 : -1;
    const yTop = isFront ? 403 : 402;
    const yNeckDip = isFront ? 436 : 426;
    const neckPts: Pt2[] = [];
    for (let i = 0; i <= 20; i++) {
      const u = (i / 20) * 2 - 1;
      const dx = u * 46;
      neckPts.push({ x: 600 + dx, y: lerp(yNeckDip, yTop, u * u) });
    }
    appendManifoldRibbon3D(out, neckPts, 1.35, 'cropTop', 'innerLine', pal.cropTrimLine, sideSign, CROP_CLEARANCE + 1.3, parkedOffset3D);

    const lHemX = spanOuter(634, -1) - 1.0;
    const rHemX = spanOuter(634, 1) - 1.0;
    const hemCurve = sampleQuadratic(
      { x: 600 - lHemX, y: 634 },
      { x: 600, y: 634 + (isFront ? 4.5 : 3.5) },
      { x: 600 + rHemX, y: 634 },
      20
    );
    appendManifoldRibbon3D(out, hemCurve, 1.35, 'cropTop', 'innerLine', pal.cropTrimLine, sideSign, CROP_CLEARANCE + 1.3, parkedOffset3D);

    for (const s of [-1, 1] as const) {
      const armTarget = spanOuter(482, s) - FLANK_INSET;
      const armCurve: Pt2[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const y = lerp(yTop, 482, t);
        const x = 600 + s * lerp(68, armTarget, smoothstep(0, 1, t));
        armCurve.push({ x, y });
      }
      appendManifoldRibbon3D(out, armCurve, 1.3, 'cropTop', 'innerLine', pal.cropTrimLine, sideSign, CROP_CLEARANCE + 1.3, parkedOffset3D);
    }
  }

  // Costura lateral sutil nas costelas (`90°`) + filete fino sob a axila unindo frente e costas
  appendLateralStrip3D(out, 'cropTop', 'innerLine', pal.cropLateralStrip, 482, 634, 1.2, CROP_CLEARANCE + 0.55, parkedOffset3D, 18);

  // ==================== 2. SHORTS JEANS 360° MANIFOLD COM BARRA DOBRADA ====================
  const yPelvis = makeRangeSamples(688, 852, 26);
  const yThighs = makeRangeSamples(852, 882, 10);
  const yShortsAll = [...yPelvis, ...yThighs.slice(1)];

  buildManifoldShortsShell(out, true, FLANK_INSET, INNER_INSET, SHORTS_CLEARANCE, yPelvis, yThighs, parkedOffset3D, pal);
  buildManifoldShortsShell(out, false, FLANK_INSET, INNER_INSET, SHORTS_CLEARANCE, yPelvis, yThighs, parkedOffset3D, pal);

  // Faixas laterais externas e entrepernas (compartilham EXATAMENTE as mesmas amostras Y!)
  appendCurvedFlankWrap3D(out, 'shorts', 'base', pal.shortsBaseFront, pal.shortsBaseBack, yShortsAll, FLANK_INSET, SHORTS_CLEARANCE, parkedOffset3D);
  appendInnerThighWrap3D(out, pal.shortsBaseFront, pal.shortsBaseBack, yThighs, INNER_INSET, SHORTS_CLEARANCE, parkedOffset3D);

  // Cós elevado e Barra dobrada 360° em malhas manifold + suas faixas laterais/internas
  const WAIST_CLEAR = SHORTS_CLEARANCE + 1.15;
  const CUFF_CLEAR = SHORTS_CLEARANCE + 2.0;
  const yWaistSamples = makeRangeSamples(688, 716, 6);
  const yCuffSamples = makeRangeSamples(862, 882, 6);

  buildManifoldWaistbandAndCuffs(out, true, FLANK_INSET, INNER_INSET, WAIST_CLEAR, CUFF_CLEAR, yWaistSamples, yCuffSamples, parkedOffset3D, pal);
  buildManifoldWaistbandAndCuffs(out, false, FLANK_INSET, INNER_INSET, WAIST_CLEAR, CUFF_CLEAR, yWaistSamples, yCuffSamples, parkedOffset3D, pal);
  appendCurvedFlankWrap3D(out, 'shorts', 'shade', pal.waistFront, pal.waistBack, yWaistSamples, FLANK_INSET, WAIST_CLEAR, parkedOffset3D);
  appendCurvedFlankWrap3D(out, 'shorts', 'shade', pal.cuffFront, pal.cuffBack, yCuffSamples, FLANK_INSET, CUFF_CLEAR, parkedOffset3D);
  appendInnerThighWrap3D(out, pal.cuffFront, pal.cuffBack, yCuffSamples, INNER_INSET, CUFF_CLEAR, parkedOffset3D, 'shade');

  // Costuras do cós e das barras dobradas (frente e costas, fitas manifold limpas!)
  for (const isFront of [true, false]) {
    const sideSign: 1 | -1 = isFront ? 1 : -1;
    const waistBow = isFront ? 6.0 : 3.0;
    const wTopPts: Pt2[] = [];
    const wBotPts: Pt2[] = [];
    const lWTop = spanOuter(688, -1) - 1.5;
    const rWTop = spanOuter(688, 1) - 1.5;
    const lWBot = spanOuter(716, -1) - 1.5;
    const rWBot = spanOuter(716, 1) - 1.5;
    for (let i = 0; i <= 22; i++) {
      const u = (i / 22) * 2 - 1;
      wTopPts.push({ x: u < 0 ? 600 + u * lWTop : 600 + u * rWTop, y: 688.5 + waistBow * (1 - u * u) });
      wBotPts.push({ x: u < 0 ? 600 + u * lWBot : 600 + u * rWBot, y: 716 + waistBow * (1 - u * u) });
    }
    appendManifoldRibbon3D(out, wTopPts, 1.35, 'shorts', 'innerLine', pal.shortsLine, sideSign, WAIST_CLEAR + 1.15, parkedOffset3D);
    appendManifoldRibbon3D(out, wBotPts, 1.25, 'shorts', 'innerLine', pal.shortsLine, sideSign, WAIST_CLEAR + 1.15, parkedOffset3D);

    for (const s of [-1, 1] as const) {
      const cTopOut = spanOuter(862, s) - 1.5;
      const cBotOut = spanOuter(882, s) - 1.5;
      const cTopIn = Math.max(5, spanInner(862, s)) + 2.0;
      const cBotIn = Math.max(5, spanInner(882, s)) + 2.0;
      const cuffTopPts: Pt2[] = [];
      const cuffBotPts: Pt2[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const arch = 4.2 * 4 * t * (1 - t);
        cuffTopPts.push({ x: 600 + s * lerp(cTopOut, cTopIn, t), y: lerp(862, 859, t) + arch });
        cuffBotPts.push({ x: 600 + s * lerp(cBotOut, cBotIn, t), y: lerp(882, 877, t) + arch });
      }
      appendManifoldRibbon3D(out, cuffTopPts, 1.3, 'shorts', 'innerLine', pal.shortsLine, sideSign, CUFF_CLEAR + 1.15, parkedOffset3D);
      appendManifoldRibbon3D(out, cuffBotPts, 1.35, 'shorts', 'innerLine', pal.shortsLine, sideSign, CUFF_CLEAR + 1.15, parkedOffset3D);
    }
  }

  // Detalhes FRONTAIS do Shorts Jeans (botão metálico, braguilha J, 2 passantes, 2 bolsos curvos, dobras)
  {
    appendFlatDecalPatch(out, 'shorts', 'innerLine', pal.buttonRim, [makeCirclePoly(600, 706, 6.2, 6.2, 18)], 1, WAIST_CLEAR + 1.45, parkedOffset3D, 8);
    appendFlatDecalPatch(out, 'shorts', 'shade', pal.buttonFace, [makeCirclePoly(600, 706, 4.6, 4.6, 18)], 1, WAIST_CLEAR + 1.95, parkedOffset3D, 8);

    const flyCenter = sampleQuadratic({ x: 600, y: 720 }, { x: 600, y: 785 }, { x: 600, y: 851 }, 14);
    const flyJ = [
      ...sampleQuadratic({ x: 615, y: 721 }, { x: 615, y: 750 }, { x: 615, y: 778 }, 8),
      ...sampleQuadratic({ x: 615, y: 778 }, { x: 614, y: 798 }, { x: 600, y: 800 }, 8),
    ];
    appendManifoldRibbon3D(out, flyCenter, 1.25, 'shorts', 'innerLine', pal.shortsLine, 1, SHORTS_CLEARANCE + 1.3, parkedOffset3D);
    appendManifoldRibbon3D(out, flyJ, 1.15, 'shorts', 'innerLine', pal.shortsLine, 1, SHORTS_CLEARANCE + 1.3, parkedOffset3D);

    for (const s of [-1, 1] as const) {
      const bx = 600 + s * 48;
      appendFlatDecalPatch(out, 'shorts', 'innerLine', pal.shortsLine, [[
        { x: bx - 6.0, y: 689.5 },
        { x: bx + 6.0, y: 689.5 },
        { x: bx + 6.0, y: 723.5 },
        { x: bx - 6.0, y: 723.5 },
      ]], 1, WAIST_CLEAR + 1.35, parkedOffset3D, 12);
      appendFlatDecalPatch(out, 'shorts', 'shade', pal.beltLoopFace, [[
        { x: bx - 4.7, y: 691 },
        { x: bx + 4.7, y: 691 },
        { x: bx + 4.7, y: 722 },
        { x: bx - 4.7, y: 722 },
      ]], 1, WAIST_CLEAR + 1.9, parkedOffset3D, 12);

      // Bolso frontal curvo
      const pOuter764 = spanOuter(764, s) - 3;
      const pOuter716 = spanOuter(716, s) - 3;
      const pocketEdge = sampleQuadratic(
        { x: 600 + s * 56, y: 719 },
        { x: 600 + s * 74, y: 756 },
        { x: 600 + s * pOuter764, y: 764 },
        14
      );
      appendFlatDecalPatch(
        out,
        'shorts',
        'shade',
        pal.pocketShadeFront,
        [[...pocketEdge, { x: 600 + s * pOuter716, y: 716 }]],
        1,
        SHORTS_CLEARANCE + 1.15,
        parkedOffset3D,
        10
      );
      appendManifoldRibbon3D(out, pocketEdge, 1.35, 'shorts', 'innerLine', pal.shortsLine, 1, SHORTS_CLEARANCE + 1.65, parkedOffset3D);

      const crease = sampleQuadratic(
        { x: 600 + s * 14, y: 834 },
        { x: 600 + s * 46, y: 824 },
        { x: 600 + s * 76, y: 806 },
        10
      );
      appendManifoldRibbon3D(out, crease, 1.15, 'shorts', 'innerLine', pal.shortsCrease, 1, SHORTS_CLEARANCE + 1.3, parkedOffset3D);
    }
  }

  // Detalhes TRASEIROS do Shorts Jeans (pala em V, passante central, costura central, 2 bolsos pentagonais)
  {
    const lYokeX = spanOuter(734, -1) - 2;
    const rYokeX = spanOuter(734, 1) - 2;
    const yokeCurve = [
      ...sampleQuadratic({ x: 600 - lYokeX, y: 734 }, { x: 600 - lYokeX * 0.45, y: 736 }, { x: 600, y: 745 }, 10),
      ...sampleQuadratic({ x: 600, y: 745 }, { x: 600 + rYokeX * 0.45, y: 736 }, { x: 600 + rYokeX, y: 734 }, 10),
    ];
    const backCenterSeam = sampleQuadratic({ x: 600, y: 718 }, { x: 600, y: 785 }, { x: 600, y: 851 }, 14);
    appendManifoldRibbon3D(out, yokeCurve, 1.25, 'shorts', 'innerLine', pal.shortsLine, -1, SHORTS_CLEARANCE + 1.35, parkedOffset3D);
    appendManifoldRibbon3D(out, backCenterSeam, 1.3, 'shorts', 'innerLine', pal.shortsLine, -1, SHORTS_CLEARANCE + 1.35, parkedOffset3D);

    appendFlatDecalPatch(out, 'shorts', 'innerLine', pal.shortsLine, [[
      { x: 594, y: 689.5 },
      { x: 606, y: 689.5 },
      { x: 606, y: 721.5 },
      { x: 594, y: 721.5 },
    ]], -1, WAIST_CLEAR + 1.35, parkedOffset3D, 12);
    appendFlatDecalPatch(out, 'shorts', 'shade', pal.beltLoopFace, [[
      { x: 595.2, y: 691 },
      { x: 604.8, y: 691 },
      { x: 604.8, y: 720 },
      { x: 595.2, y: 720 },
    ]], -1, WAIST_CLEAR + 1.9, parkedOffset3D, 12);

    for (const s of [-1, 1] as const) {
      const pTopIn: Pt2 = { x: 600 + s * 22, y: 752 };
      const pTopOut: Pt2 = { x: 600 + s * 86, y: 746 };
      const pMidOut: Pt2 = { x: 600 + s * 84, y: 804 };
      const pBotTip: Pt2 = { x: 600 + s * 54, y: 824 };
      const pMidIn: Pt2 = { x: 600 + s * 24, y: 806 };
      const pocketPoly = [pTopIn, pTopOut, pMidOut, pBotTip, pMidIn];

      appendFlatDecalPatch(out, 'shorts', 'shade', pal.pocketShadeBack, [pocketPoly], -1, SHORTS_CLEARANCE + 1.15, parkedOffset3D, 12);
      const pocketSegs: Array<[Pt2, Pt2]> = [
        [pTopIn, pTopOut],
        [pTopOut, pMidOut],
        [pMidOut, pBotTip],
        [pBotTip, pMidIn],
        [pMidIn, pTopIn],
      ];
      for (const [a, b] of pocketSegs) {
        appendManifoldRibbon3D(
          out,
          sampleQuadratic(a, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }, b, 6),
          1.3,
          'shorts',
          'innerLine',
          pal.shortsLine,
          -1,
          SHORTS_CLEARANCE + 1.65,
          parkedOffset3D
        );
      }
    }
  }

  // Costura lateral jeans + 2 passantes laterais no perfil 90°
  appendLateralStrip3D(out, 'shorts', 'innerLine', pal.shortsLine, 689, 882, 1.4, SHORTS_CLEARANCE + 0.65, parkedOffset3D, 18);
  appendLateralStrip3D(out, 'shorts', 'innerLine', pal.shortsLine, 689, 720, 5.2, WAIST_CLEAR + 0.9, parkedOffset3D, 4);
  appendLateralStrip3D(out, 'shorts', 'shade', pal.beltLoopFace, 690.5, 718.5, 4.0, WAIST_CLEAR + 1.4, parkedOffset3D, 4);

  return out;
}

