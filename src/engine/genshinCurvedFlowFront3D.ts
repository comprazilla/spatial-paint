import * as THREE from 'three';
import {
  RAW_GENSHIN_VECTOR_PASSES,
  type VectorPassRole,
} from './genshin2dVectorData';
import type { Genshin2DLayerId, Genshin2DViewMode } from './genshin2dPainter';
import { buildGenshinTrue3DHeadAndNeck } from './genshinTrue3DHeadBuilder';
import { buildGenshinTrue3DWig } from './genshinTrue3DWigBuilder';
import { buildGenshinTrue3DOutfit } from './genshinTrue3DOutfitBuilder';
import {
  buildGenshinTrue3DHandNails,
  clipBodyTriangleOutsideFingerTips,
} from './genshinTrue3DHandNailsBuilder';
import { buildGenshinTrue3DAnatomicalFeet } from './genshinTrue3DFootBuilder';

/**
 * Pipeline Procedural 360° em Curvas (`Genshin Impact` Casual V-Pose):
 *
 * Princípio de Arquitetura (Girar, Espelhar em X e Pintar Fechando 360° — Zero Balão, Zero Anéis Empilhados):
 *  1. Silhueta 100% Unificada e Soldada (Crânio Oval + Rosto + Queixo + Pescoço + Tronco + Braços/5 Dedos +
 *     Quadril + Pernas/Pés) em uma única malha contínua sem emenda entre cabeça e pescoço.
 *  2. Normalização Contínua pela Linha Sagital (`dMid(y)`): garante `dome === 1.0` ao longo de todo o perfil
 *     central (`x = 600`) da testa até os glúteos e `dome === 0` em toda a borda perimetral (fechamento 360°
 *     estanque sem quinas na lombar e sem achatamento no topo do crânio).
 *  3. Perfil Facial 3D calibrado na referência lateral (90°): abóbada craniana oval, testa, dorso/ponta do nariz,
 *     lábios superior/inferior, fenda oral articulada, queixo, plano submentoniano (abaixo do queixo) e pescoço
 *     esbelto na espessura exata do perfil.
 *  4. Linha Suave Contínua da Clavícula até a Ponta do Busto (zero topo chapado, zero efeito "2 peças" ou
 *     adesivos brancos soltos) e curva lombar C² suave sem quina antes do quadril.
 *  5. Zero fitas pretas `outerLine` serrilhadas na costura lateral 3D e zero sombra preta triangular entre
 *     os 5 dedos separados da mão.
 */

export interface Genshin3DArticulationPose {
  mouthOpen: number;  // 0..1 (padrão 0)
  smile: number;      // -0.5..1 (padrão 0)
  blink: number;      // 0..1 (padrão 0)
  fingerCurl: number; // -0.35..1 (padrão 0)
  thumbPose: number;  // -0.5..1 (padrão 0)
  armRaise: number;   // -0.5..0.5 (padrão 0 = pose V original intacta)
  /** Direção horizontal do olhar Follow-Me (-1 esquerda .. +1 direita) */
  eyeLookX?: number;
  /** Direção vertical do olhar Follow-Me (-1 baixo .. +1 cima) */
  eyeLookY?: number;
}

export interface ArticulatedVertex3D {
  rest: [number, number, number];
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  eyeGazeWeight?: number;
  armSide?: -1 | 0 | 1;
  armWeight?: number;
  fingerSide?: -1 | 0 | 1;
  fingerIdx?: 0 | 1 | 2 | 3 | 4;
  phalanxWeight?: number;
  knucklePivot?: [number, number, number];
  curlAxis?: [number, number, number];
}

export interface CurvedFlowTriangle3D {
  a: ArticulatedVertex3D;
  b: ArticulatedVertex3D;
  c: ArticulatedVertex3D;
  layer: Genshin2DLayerId;
  role: VectorPassRole;
  colorLin: [number, number, number];
  explodeZ: number;
  parkedOffset3D: [number, number, number];
  /** Quando true, pertence ao recorte de Cabelo Lateral guardado no ar como referência (só aparece com Cabelo ao Lado) */
  isSideHairCutout?: boolean;
}

export interface LandmarkWireSegment3D {
  a: [number, number, number];
  b: [number, number, number];
}

export interface GenshinCurvedFlowMesh {
  triangles: CurvedFlowTriangle3D[];
  landmarkPoints3D: Array<{ id: string; pos: [number, number, number]; color: string }>;
  landmarkWireSegments3D: LandmarkWireSegment3D[];
}

export interface Pt2 {
  x: number;
  y: number;
}

// Offsets para guardar a roupa (à direita no ar) e o cabelo (à esquerda no ar) dentro do canvas 2D
export const PARKED_CLOTHES_OFFSET_2D = { dx: 335, dy: 45 };
export const PARKED_HAIR_OFFSET_2D = { dx: -335, dy: 330 };
export const PARKED_SIDE_HAIR_OFFSET_2D = { dx: 245, dy: 210 };

// No 3D, recuamos as peças guardadas em Z (-180) para que nunca fiquem na frente do busto/rosto ao girar para 45° ou 90°
export const PARKED_CLOTHES_OFFSET_3D: [number, number, number] = [
  385,
  -PARKED_CLOTHES_OFFSET_2D.dy,
  -185,
];

export const PARKED_HAIR_OFFSET_3D: [number, number, number] = [
  -290,
  -295,
  0,
];

// Posição do Cabelo Lateral Recortado no plano YZ (visível em 45° e 90° ao lado sem obstruir a personagem)
export const PARKED_SIDE_HAIR_OFFSET_3D: [number, number, number] = [
  -55,
  -215,
  -335,
];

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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export function decodeRawLoopString(data: string): Pt2[][] {
  const loopStrs = data.split(';');
  const loops: Pt2[][] = [];
  for (let s = 0; s < loopStrs.length; s++) {
    const str = loopStrs[s];
    if (!str) continue;
    const parts = str.split(',');
    const count = parts.length;
    if (count < 6) continue;
    const pts: Pt2[] = [];
    let x = parseInt(parts[0], 10);
    let y = parseInt(parts[1], 10);
    pts.push({ x: x * 0.5, y: y * 0.5 });
    for (let i = 2; i < count; i += 2) {
      x += parseInt(parts[i], 10);
      y += parseInt(parts[i + 1], 10);
      const px = x * 0.5;
      const py = y * 0.5;
      const prev = pts[pts.length - 1];
      if (Math.hypot(px - prev.x, py - prev.y) > 0.25) {
        pts.push({ x: px, y: py });
      }
    }
    if (pts.length >= 3) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.35) {
        pts.pop();
      }
    }
    if (pts.length >= 3) {
      loops.push(pts);
    }
  }
  return loops;
}

export function computeLoopBounds(pts: Pt2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
  };
}

export function resolveTrueLoopLayer(
  declaredLayer: Genshin2DLayerId,
  loop: Pt2[]
): Genshin2DLayerId {
  if (
    declaredLayer === 'headFace' ||
    declaredLayer === 'frontHair' ||
    declaredLayer === 'backHair'
  ) {
    const b = computeLoopBounds(loop);
    if (b.cx < 460 || b.cx > 740) {
      return 'bodySkin';
    }
  }
  return declaredLayer;
}

interface CurveBuilder2D {
  pts: Pt2[];
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  quadTo(cx: number, cy: number, x: number, y: number, steps?: number): this;
  cubicTo(
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    x: number,
    y: number,
    steps?: number
  ): this;
}

function createCurveBuilder(): CurveBuilder2D {
  return {
    pts: [],
    moveTo(x: number, y: number) {
      this.pts.push({ x, y });
      return this;
    },
    lineTo(x: number, y: number) {
      this.pts.push({ x, y });
      return this;
    },
    quadTo(cx: number, cy: number, x: number, y: number, steps = 8) {
      const p0 = this.pts[this.pts.length - 1] ?? { x, y };
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        this.pts.push({
          x: u * u * p0.x + 2 * u * t * cx + t * t * x,
          y: u * u * p0.y + 2 * u * t * cy + t * t * y,
        });
      }
      return this;
    },
    cubicTo(
      c1x: number,
      c1y: number,
      c2x: number,
      c2y: number,
      x: number,
      y: number,
      steps = 10
    ) {
      const p0 = this.pts[this.pts.length - 1] ?? { x, y };
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        this.pts.push({
          x:
            u * u * u * p0.x +
            3 * u * u * t * c1x +
            3 * u * t * t * c2x +
            t * t * t * x,
          y:
            u * u * u * p0.y +
            3 * u * u * t * c1y +
            3 * u * t * t * c2y +
            t * t * t * y,
        });
      }
      return this;
    },
  };
}

function makeEllipsePolygon(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad = 0,
  segments = 14
): Pt2[] {
  const pts: Pt2[] = [];
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }
  return pts;
}

function makeStrokedRibbonPolygon(centerline: Pt2[], halfWidth: number): Pt2[] {
  if (centerline.length < 2) return [];
  const leftSide: Pt2[] = [];
  const rightSide: Pt2[] = [];
  for (let i = 0; i < centerline.length; i++) {
    const pPrev = centerline[Math.max(0, i - 1)];
    const pNext = centerline[Math.min(centerline.length - 1, i + 1)];
    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const taper = i === 0 || i === centerline.length - 1 ? 0.55 : 1.0;
    const w = halfWidth * taper;
    leftSide.push({ x: centerline[i].x + nx * w, y: centerline[i].y + ny * w });
    rightSide.push({ x: centerline[i].x - nx * w, y: centerline[i].y - ny * w });
  }
  rightSide.reverse();
  return leftSide.concat(rightSide);
}

/**
 * Contorno limpo e separado dos 5 dedos da Mão Esquerda (com fendas reais entre os dígitos).
 */
function buildSeparatedLeftHandFingersChain(): Pt2[] {
  return [
    { x: 239, y: 333.5 },
    { x: 221, y: 321.5 },
    { x: 199, y: 309 },
    { x: 178, y: 302.5 },
    { x: 154, y: 298 },
    { x: 134, y: 290 },
    // 1. Polegar
    { x: 116, y: 284 },
    { x: 105.5, y: 279 },
    { x: 104.5, y: 275.5 },
    { x: 108, y: 272 },
    { x: 121, y: 271 },
    { x: 137, y: 274 },
    { x: 142.5, y: 272.5 },
    // 2. Indicador
    { x: 135, y: 254 },
    { x: 124, y: 232 },
    { x: 113.5, y: 210 },
    { x: 111.5, y: 201.5 },
    { x: 114, y: 197.5 },
    { x: 119, y: 201 },
    { x: 130, y: 220 },
    { x: 142, y: 241 },
    // 3. Dedo Médio
    { x: 130, y: 217 },
    { x: 119.5, y: 196 },
    { x: 118, y: 188.5 },
    { x: 121, y: 186 },
    { x: 125.5, y: 189 },
    { x: 136, y: 208 },
    { x: 148, y: 231 },
    // 4. Dedo Anelar
    { x: 137, y: 208 },
    { x: 129.5, y: 192.5 },
    { x: 132.5, y: 189.5 },
    { x: 137, y: 193 },
    { x: 146.5, y: 210 },
    { x: 157.5, y: 231 },
    // 5. Dedo Mínimo
    { x: 155.5, y: 210 },
    { x: 156.5, y: 198.5 },
    { x: 160, y: 196.5 },
    { x: 163.5, y: 199 },
    { x: 167, y: 212 },
    { x: 174, y: 228 },
    { x: 185, y: 247 },
    // Palma e antebraço superior
    { x: 195, y: 262 },
    { x: 211, y: 278.5 },
    { x: 235, y: 292 },
    { x: 265, y: 304 },
    { x: 302, y: 317 },
    { x: 341, y: 336.5 },
  ];
}

/**
 * Espelhamento em X (`1200 - x`) da mão esquerda para a mão direita (Blender Mirror X).
 */
function buildSeparatedRightHandFingersChain(): Pt2[] {
  const leftChain = buildSeparatedLeftHandFingersChain();
  const rightChain: Pt2[] = [];
  for (let i = leftChain.length - 1; i >= 0; i--) {
    rightChain.push({
      x: 1200 - leftChain[i].x,
      y: leftChain[i].y,
    });
  }
  return rightChain;
}

/**
 * Cadeia contínua do Pescoço Soldado + Mandíbula + Abóbada Craniana Anatômica (`y = 165..402`),
 * 100% simétrica em X (`1200 - x`) para soldar o crânio e o rosto diretamente ao corpo sem emenda.
 */
function buildWeldedNeckAndAnatomicalCraniumChain(): Pt2[] {
  const chain: Pt2[] = [
    // Ombro esquerdo -> trapézio -> lateral esquerda do pescoço esbelto
    { x: 524, y: 399 },
    { x: 536, y: 402 },
    { x: 556, y: 398 },
    { x: 569, y: 389 },
    { x: 574.5, y: 374 },
    { x: 575.5, y: 353 },
    // Transição da mandíbula esquerda (gonion) até a têmpora esquerda
    { x: 563, y: 346 },
    { x: 552, y: 337 },
    { x: 541, y: 324 },
    { x: 533, y: 308 },
    { x: 528.5, y: 289 },
  ];

  // Abóbada craniana anatômica arredondada da têmpora esquerda (`268`) até a coroa (`165`) e têmpora direita (`268`)
  const domeSteps = 28;
  for (let k = 0; k <= domeSteps; k++) {
    const theta = (k / domeSteps) * Math.PI; // 0 (esq) -> PI/2 (coroa) -> PI (dir)
    const x = 600 - 73.5 * Math.cos(theta);
    const y = 268 - 103 * Math.pow(Math.sin(theta), 0.92);
    chain.push({ x, y });
  }

  // Transição espelhada (`1200 - x`) da têmpora direita até a mandíbula e lateral direita do pescoço
  chain.push(
    { x: 1200 - 528.5, y: 289 },
    { x: 1200 - 533, y: 308 },
    { x: 1200 - 541, y: 324 },
    { x: 1200 - 552, y: 337 },
    { x: 1200 - 563, y: 346 },
    { x: 1200 - 575.5, y: 353 },
    { x: 1200 - 574.5, y: 374 },
    { x: 1200 - 569, y: 389 },
    { x: 1200 - 556, y: 398 },
    { x: 1200 - 536, y: 402 },
    { x: 1200 - 524, y: 399 }
  );

  return chain;
}

let _cachedUnifiedBodyLoop2D: Pt2[] | null = null;
let _cachedUnifiedCraniumAndBodyLoop3D: Pt2[] | null = null;
let _cached3DBodyBelowNeckLoop: Pt2[] | null = null;

/**
 * Silhueta unificada do corpo para o Canvas 2D (`genshin2dPainter.ts`, onde `headFace` é pintado sobre `bodySkin`).
 */
export function buildUnifiedWeldedBodySilhouetteLoop(): Pt2[] {
  if (_cachedUnifiedBodyLoop2D) return _cachedUnifiedBodyLoop2D;

  const bodyBasePass = RAW_GENSHIN_VECTOR_PASSES.find(
    (p) => (p.view ?? 'front') === 'front' && p.layer === 'bodySkin' && p.role === 'base'
  );
  if (!bodyBasePass) return [];

  const bLoops = decodeRawLoopString(bodyBasePass.data);
  const b0 = bLoops[0];
  const b28 = bLoops[28];
  const b29 = bLoops[29];
  if (!b0 || !b28 || !b29) return b0 || [];

  const welded: Pt2[] = [];

  const leftHandChain = buildSeparatedLeftHandFingersChain();
  for (let i = 0; i < leftHandChain.length; i++) welded.push(leftHandChain[i]);

  for (let i = 3; i <= 76; i++) welded.push(b0[i]);

  const weldedNeckChain: Pt2[] = [
    { x: 524, y: 399 },
    { x: 536, y: 402 },
    { x: 556, y: 398 },
    { x: 569, y: 389 },
    { x: 574.5, y: 374 },
    { x: 575.5, y: 354 },
    { x: 600, y: 352 },
    { x: 624.5, y: 354 },
    { x: 625.5, y: 374 },
    { x: 631, y: 389 },
    { x: 644, y: 398 },
    { x: 664, y: 402 },
    { x: 676, y: 399 },
  ];
  for (let i = 0; i < weldedNeckChain.length; i++) welded.push(weldedNeckChain[i]);

  for (let i = 174; i <= 238; i++) welded.push(b0[i]);

  const rightHandChain = buildSeparatedRightHandFingersChain();
  for (let i = 0; i < rightHandChain.length; i++) welded.push(rightHandChain[i]);

  for (let i = 246; i <= 373; i++) welded.push(b0[i]);

  const rightTorsoAndHipChain: Pt2[] = [
    { x: 698, y: 524 },
    { x: 694, y: 548 },
    { x: 686, y: 578 },
    { x: 680, y: 612 },
    { x: 677, y: 642 },
    { x: 684, y: 672 },
    { x: 698, y: 700 },
    { x: 711, y: 726 },
    { x: 721.5, y: 752 },
    { x: 725.5, y: 765 },
    { x: 728.5, y: 778 },
    { x: 731.2, y: 793 },
    { x: 733.5, y: 808 },
    { x: 735.2, y: 823 },
    { x: 736.0, y: 836 },
    { x: 735.8, y: 848 },
    { x: 734.0, y: 860 },
    { x: 731.2, y: 874 },
  ];
  for (let i = 0; i < rightTorsoAndHipChain.length; i++) welded.push(rightTorsoAndHipChain[i]);

  for (let i = 14; i <= 311; i++) welded.push(b29[i]);

  welded.push(
    { x: 604.5, y: 872 },
    { x: 602.5, y: 858 },
    { x: 600, y: 854 },
    { x: 597.5, y: 858 },
    { x: 595.5, y: 872 }
  );

  for (let i = 7; i <= 273; i++) welded.push(b28[i]);

  const leftHipAndTorsoChain: Pt2[] = [
    { x: 469.4, y: 872 },
    { x: 466.4, y: 860 },
    { x: 464.4, y: 848 },
    { x: 464.0, y: 836 },
    { x: 464.8, y: 823 },
    { x: 466.5, y: 808 },
    { x: 468.8, y: 793 },
    { x: 471.5, y: 778 },
    { x: 474.5, y: 765 },
    { x: 478.5, y: 752 },
    { x: 489, y: 726 },
    { x: 502, y: 700 },
    { x: 516, y: 672 },
    { x: 523, y: 642 },
    { x: 520, y: 612 },
    { x: 514, y: 578 },
    { x: 506, y: 548 },
    { x: 502, y: 524 },
  ];
  for (let i = 0; i < leftHipAndTorsoChain.length; i++) welded.push(leftHipAndTorsoChain[i]);

  for (let i = 486; i <= 637; i++) welded.push(b0[i]);

  _cachedUnifiedBodyLoop2D = welded;
  return welded;
}

/**
 * Silhueta 3D 100% Unificada e Soldada (Abóbada Craniana + Rosto + Mandíbula + Pescoço + Braços/5 Dedos +
 * Tronco + Quadril Largo + Pernas/Pés) em um único contorno contínuo sem emenda no pescoço!
 */
export function buildUnifiedWeldedCraniumAndBodyLoop3D(): Pt2[] {
  if (_cachedUnifiedCraniumAndBodyLoop3D) return _cachedUnifiedCraniumAndBodyLoop3D;

  const bodyBasePass = RAW_GENSHIN_VECTOR_PASSES.find(
    (p) => (p.view ?? 'front') === 'front' && p.layer === 'bodySkin' && p.role === 'base'
  );
  if (!bodyBasePass) return [];

  const bLoops = decodeRawLoopString(bodyBasePass.data);
  const b0 = bLoops[0];
  const b28 = bLoops[28];
  const b29 = bLoops[29];
  if (!b0 || !b28 || !b29) return b0 || [];

  const welded: Pt2[] = [];

  const leftHandChain = buildSeparatedLeftHandFingersChain();
  for (let i = 0; i < leftHandChain.length; i++) welded.push(leftHandChain[i]);

  for (let i = 3; i <= 76; i++) welded.push(b0[i]);

  // Pescoço soldado diretamente à mandíbula e à abóbada craniana (`y = 165..402`)
  const craniumAndNeckChain = buildWeldedNeckAndAnatomicalCraniumChain();
  for (let i = 0; i < craniumAndNeckChain.length; i++) welded.push(craniumAndNeckChain[i]);

  for (let i = 174; i <= 238; i++) welded.push(b0[i]);

  const rightHandChain = buildSeparatedRightHandFingersChain();
  for (let i = 0; i < rightHandChain.length; i++) welded.push(rightHandChain[i]);

  for (let i = 246; i <= 373; i++) welded.push(b0[i]);

  const rightTorsoAndHipChain: Pt2[] = [
    { x: 698, y: 524 },
    { x: 694, y: 548 },
    { x: 686, y: 578 },
    { x: 680, y: 612 },
    { x: 677, y: 642 },
    { x: 684, y: 672 },
    { x: 698, y: 700 },
    { x: 711, y: 726 },
    { x: 721.5, y: 752 },
    { x: 725.5, y: 765 },
    { x: 728.5, y: 778 },
    { x: 731.2, y: 793 },
    { x: 733.5, y: 808 },
    { x: 735.2, y: 823 },
    { x: 736.0, y: 836 },
    { x: 735.8, y: 848 },
    { x: 734.0, y: 860 },
    { x: 731.2, y: 874 },
  ];
  for (let i = 0; i < rightTorsoAndHipChain.length; i++) welded.push(rightTorsoAndHipChain[i]);

  for (let i = 14; i <= 311; i++) welded.push(b29[i]);

  welded.push(
    { x: 604.5, y: 872 },
    { x: 602.5, y: 858 },
    { x: 600, y: 854 },
    { x: 597.5, y: 858 },
    { x: 595.5, y: 872 }
  );

  for (let i = 7; i <= 273; i++) welded.push(b28[i]);

  const leftHipAndTorsoChain: Pt2[] = [
    { x: 469.4, y: 872 },
    { x: 466.4, y: 860 },
    { x: 464.4, y: 848 },
    { x: 464.0, y: 836 },
    { x: 464.8, y: 823 },
    { x: 466.5, y: 808 },
    { x: 468.8, y: 793 },
    { x: 471.5, y: 778 },
    { x: 474.5, y: 765 },
    { x: 478.5, y: 752 },
    { x: 489, y: 726 },
    { x: 502, y: 700 },
    { x: 516, y: 672 },
    { x: 523, y: 642 },
    { x: 520, y: 612 },
    { x: 514, y: 578 },
    { x: 506, y: 548 },
    { x: 502, y: 524 },
  ];
  for (let i = 0; i < leftHipAndTorsoChain.length; i++) welded.push(leftHipAndTorsoChain[i]);

  for (let i = 486; i <= 637; i++) welded.push(b0[i]);

  _cachedUnifiedCraniumAndBodyLoop3D = welded;
  return welded;
}

/**
 * Silhueta 3D do Corpo abaixo do Pescoço (`y >= 399`, fechando suavemente sobre ombros e trapézio)
 * para acoplamento tangencial estanque com a Cabeça/Pescoço 3D verdadeiros (`buildGenshinTrue3DHeadAndNeck`).
 */
export function buildUnified3DBodyBelowNeckLoop(): Pt2[] {
  if (_cached3DBodyBelowNeckLoop) return _cached3DBodyBelowNeckLoop;

  const bodyBasePass = RAW_GENSHIN_VECTOR_PASSES.find(
    (p) => (p.view ?? 'front') === 'front' && p.layer === 'bodySkin' && p.role === 'base'
  );
  if (!bodyBasePass) return [];

  const bLoops = decodeRawLoopString(bodyBasePass.data);
  const b0 = bLoops[0];
  const b28 = bLoops[28];
  const b29 = bLoops[29];
  if (!b0 || !b28 || !b29) return b0 || [];

  const welded: Pt2[] = [];

  const leftHandChain = buildSeparatedLeftHandFingersChain();
  for (let i = 0; i < leftHandChain.length; i++) welded.push(leftHandChain[i]);

  for (let i = 3; i <= 76; i++) welded.push(b0[i]);

  // Contorno anatômico real do ombro -> fossa supraclavicular -> trapézio subindo até o interior da raiz do pescoço 3D
  const shoulderBridgeChain: Pt2[] = [
    { x: 524, y: 399 },
    { x: 536, y: 402 },
    { x: 556, y: 398 },
    { x: 570, y: 390 },
    { x: 576, y: 384 },
    { x: 600, y: 382 },
    { x: 624, y: 384 },
    { x: 630, y: 390 },
    { x: 644, y: 398 },
    { x: 664, y: 402 },
    { x: 676, y: 399 },
  ];
  for (let i = 0; i < shoulderBridgeChain.length; i++) welded.push(shoulderBridgeChain[i]);

  for (let i = 174; i <= 238; i++) welded.push(b0[i]);

  const rightHandChain = buildSeparatedRightHandFingersChain();
  for (let i = 0; i < rightHandChain.length; i++) welded.push(rightHandChain[i]);

  for (let i = 246; i <= 373; i++) welded.push(b0[i]);

  const rightTorsoAndHipChain: Pt2[] = [
    { x: 698, y: 524 },
    { x: 694, y: 548 },
    { x: 686, y: 578 },
    { x: 680, y: 612 },
    { x: 677, y: 642 },
    { x: 684, y: 672 },
    { x: 698, y: 700 },
    { x: 711, y: 726 },
    { x: 721.5, y: 752 },
    { x: 725.5, y: 765 },
    { x: 728.5, y: 778 },
    { x: 731.2, y: 793 },
    { x: 733.5, y: 808 },
    { x: 735.2, y: 823 },
    { x: 736.0, y: 836 },
    { x: 735.8, y: 848 },
    { x: 734.0, y: 860 },
    { x: 731.2, y: 874 },
  ];
  for (let i = 0; i < rightTorsoAndHipChain.length; i++) welded.push(rightTorsoAndHipChain[i]);

  for (let i = 14; i <= 311; i++) welded.push(b29[i]);

  welded.push(
    { x: 604.5, y: 872 },
    { x: 602.5, y: 858 },
    { x: 600, y: 854 },
    { x: 597.5, y: 858 },
    { x: 595.5, y: 872 }
  );

  for (let i = 7; i <= 273; i++) welded.push(b28[i]);

  const leftHipAndTorsoChain: Pt2[] = [
    { x: 469.4, y: 872 },
    { x: 466.4, y: 860 },
    { x: 464.4, y: 848 },
    { x: 464.0, y: 836 },
    { x: 464.8, y: 823 },
    { x: 466.5, y: 808 },
    { x: 468.8, y: 793 },
    { x: 471.5, y: 778 },
    { x: 474.5, y: 765 },
    { x: 478.5, y: 752 },
    { x: 489, y: 726 },
    { x: 502, y: 700 },
    { x: 516, y: 672 },
    { x: 523, y: 642 },
    { x: 520, y: 612 },
    { x: 514, y: 578 },
    { x: 506, y: 548 },
    { x: 502, y: 524 },
  ];
  for (let i = 0; i < leftHipAndTorsoChain.length; i++) welded.push(leftHipAndTorsoChain[i]);

  for (let i = 486; i <= 637; i++) welded.push(b0[i]);

  _cached3DBodyBelowNeckLoop = welded;
  return welded;
}

/**
 * Contorno do Crânio/Rosto para o Canvas 2D + 3 Aberturas Funcionais Automáticas:
 * Cavidade Ocular Esquerda, Cavidade Ocular Direita e Fenda Oral Articulada.
 */
export function buildPaintedHeadContourAndFunctionalHoles(): {
  outerHeadContour: Pt2[];
  leftEyeSocketHole: Pt2[];
  rightEyeSocketHole: Pt2[];
  mouthSlitHole: Pt2[];
} {
  const outerHeadContour = createCurveBuilder()
    .moveTo(546, 340)
    .quadTo(530, 316, 526.5, 268, 8)
    .cubicTo(524, 206, 554, 165, 600, 165, 14)
    .cubicTo(646, 165, 676, 206, 673.5, 268, 14)
    .quadTo(670, 316, 654, 340, 8)
    .quadTo(630, 355, 600, 358.5, 8)
    .quadTo(570, 355, 546, 340, 8).pts;

  const leftEyeSocketHole = makeEllipsePolygon(562.5, 289.5, 16.5, 10.5, 0.04, 14);
  const rightEyeSocketHole = makeEllipsePolygon(637.5, 289.5, 16.5, 10.5, -0.04, 14);
  const mouthSlitHole: Pt2[] = [
    { x: 589.5, y: 339.2 },
    { x: 594.8, y: 338.7 },
    { x: 600.0, y: 338.6 },
    { x: 605.2, y: 338.7 },
    { x: 610.5, y: 339.2 },
    { x: 605.2, y: 340.1 },
    { x: 600.0, y: 340.2 },
    { x: 594.8, y: 340.1 },
  ];

  return {
    outerHeadContour,
    leftEyeSocketHole,
    rightEyeSocketHole,
    mouthSlitHole,
  };
}

function pointLineSegmentDistance(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function rdpOpenChain(pts: Pt2[], epsilon: number): Pt2[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let index = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointLineSegmentDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpenChain(pts.slice(0, index + 1), epsilon);
    const right = rdpOpenChain(pts.slice(index), epsilon);
    return left.slice(0, left.length - 1).concat(right);
  }
  return [first, last];
}

function simplifyClosedLoopRDP(loop: Pt2[], epsilon: number): Pt2[] {
  if (loop.length <= 4 || epsilon <= 0) return loop;

  let iMin = 0;
  let iMax = 0;
  for (let i = 1; i < loop.length; i++) {
    if (
      loop[i].y < loop[iMin].y ||
      (loop[i].y === loop[iMin].y && loop[i].x < loop[iMin].x)
    ) {
      iMin = i;
    }
    if (
      loop[i].y > loop[iMax].y ||
      (loop[i].y === loop[iMax].y && loop[i].x > loop[iMax].x)
    ) {
      iMax = i;
    }
  }
  if (iMin === iMax) {
    iMax = Math.floor(loop.length / 2);
  }

  const chain1: Pt2[] = [];
  let idx = iMin;
  while (true) {
    chain1.push(loop[idx]);
    if (idx === iMax) break;
    idx = (idx + 1) % loop.length;
  }

  const chain2: Pt2[] = [];
  idx = iMax;
  while (true) {
    chain2.push(loop[idx]);
    if (idx === iMin) break;
    idx = (idx + 1) % loop.length;
  }

  const s1 = rdpOpenChain(chain1, epsilon);
  const s2 = rdpOpenChain(chain2, epsilon);
  const merged = s1.slice(0, s1.length - 1).concat(s2.slice(0, s2.length - 1));
  return merged.length >= 3 ? merged : loop;
}

function signedPolygonArea(pts: Pt2[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function pointInPolygon(pt: Pt2, poly: Pt2[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// ---------- Índice Rápido de Distância Exata à Borda Unificada (Fechamento Estanque 360°) ----------

interface BoundaryEdge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  lenSq: number;
}

function compileBoundaryEdges(loop: Pt2[]): BoundaryEdge[] {
  const edges: BoundaryEdge[] = [];
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) continue;
    edges.push({
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      minX: a.x < b.x ? a.x : b.x,
      maxX: a.x > b.x ? a.x : b.x,
      minY: a.y < b.y ? a.y : b.y,
      maxY: a.y > b.y ? a.y : b.y,
      lenSq,
    });
  }
  return edges;
}

function minDistanceToEdges(x: number, y: number, edges: BoundaryEdge[]): number {
  let bestSq = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const dxBox = x < e.minX ? e.minX - x : x > e.maxX ? x - e.maxX : 0;
    const dyBox = y < e.minY ? e.minY - y : y > e.maxY ? y - e.maxY : 0;
    if (dxBox * dxBox + dyBox * dyBox >= bestSq) continue;

    const ex = e.bx - e.ax;
    const ey = e.by - e.ay;
    let t = ((x - e.ax) * ex + (y - e.ay) * ey) / e.lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = e.ax + t * ex;
    const py = e.ay + t * ey;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

let _unified3DBoundaryEdges: BoundaryEdge[] | null = null;
let _bodyBelowNeckBoundaryEdges: BoundaryEdge[] | null = null;

function getUnified3DBoundaryEdges(): BoundaryEdge[] {
  if (!_unified3DBoundaryEdges) {
    const unifiedLoop = buildUnifiedWeldedCraniumAndBodyLoop3D();
    _unified3DBoundaryEdges = compileBoundaryEdges(
      simplifyClosedLoopRDP(unifiedLoop, 0.85)
    );
  }
  return _unified3DBoundaryEdges;
}

function getBodyBelowNeckBoundaryEdges(): BoundaryEdge[] {
  if (!_bodyBelowNeckBoundaryEdges) {
    const bodyLoop = buildUnified3DBodyBelowNeckLoop();
    _bodyBelowNeckBoundaryEdges = compileBoundaryEdges(
      simplifyClosedLoopRDP(bodyLoop, 0.85)
    );
  }
  return _bodyBelowNeckBoundaryEdges;
}

/**
 * Subdivisão adaptativa recursiva (longest-edge bisection baseada no ponto médio da maior aresta
 * para preservar conformidade entre triângulos vizinhos sem T-junctions):
 *  - Refinamento fino (`4.0 px`) na faixa sagital do rosto;
 *  - Refinamento suave (`6.5 px`) no colo/busto curvo para capturar a curva em S sem facetas;
 *  - Refinamento de arredondamento lateral (`4.8 px`) junto à costura lateral de tórax, cintura,
 *    quadril e coxas para eliminar qualquer quina/vinco na emenda entre frente e costas;
 *  - Refinamento (`9.8 px`) na cintura, lombar e glúteos.
 */
function subdivideWideCurvedTriangle(
  a: Pt2,
  b: Pt2,
  c: Pt2,
  maxEdgePx: number,
  level: number,
  out: Array<[Pt2, Pt2, Pt2]>
): void {
  const dab = Math.hypot(b.x - a.x, b.y - a.y);
  const dbc = Math.hypot(c.x - b.x, c.y - b.y);
  const dca = Math.hypot(a.x - c.x, a.y - c.y);

  let maxD = dab;
  let longest = 0;
  let mx = (a.x + b.x) * 0.5;
  let my = (a.y + b.y) * 0.5;
  if (dbc > maxD) {
    maxD = dbc;
    longest = 1;
    mx = (b.x + c.x) * 0.5;
    my = (b.y + c.y) * 0.5;
  }
  if (dca > maxD) {
    maxD = dca;
    longest = 2;
    mx = (c.x + a.x) * 0.5;
    my = (c.y + a.y) * 0.5;
  }

  const madx = Math.abs(mx - 600);

  let localLimit = maxEdgePx;
  if (my >= 265 && my <= 368 && madx < 24) {
    localLimit = Math.min(maxEdgePx, 4.0);
  } else if (my <= 405) {
    localLimit = Math.min(maxEdgePx, 9.5);
  } else if (my > 405 && my <= 572 && madx < 108) {
    // Colo superior e busto curvo em S (alta definição em perfil 90° e 3/4)
    localLimit = Math.min(maxEdgePx, 6.5);
  } else if (my > 572 && my <= 920) {
    // Cintura, curva lombar, quadril e glúteos
    localLimit = Math.min(maxEdgePx, 9.8);
  }

  // Arredondamento tangencial fino na borda lateral de tronco/quadril/coxas (elimina a quina da emenda!)
  if (my >= 475 && my <= 1120 && madx <= 152) {
    const sp = evaluateUnifiedBodySpanAtY(my);
    const sideOuterX = mx >= 600 ? sp.rightOuterX : sp.leftOuterX;
    const sideInnerX = mx >= 600 ? sp.rightInnerX : sp.leftInnerX;
    const dOuter = Math.abs(madx - sideOuterX);
    const dInner = my > 852 ? Math.abs(madx - sideInnerX) : 999;
    const dFlank = Math.min(dOuter, dInner);
    if (dFlank < 24) {
      const flankLimit = 4.8 + 5.0 * smoothstep(9, 24, dFlank);
      localLimit = Math.min(localLimit, flankLimit);
    }
  }

  if (level >= 8 || maxD <= localLimit) {
    out.push([a, b, c]);
    return;
  }

  const m: Pt2 = { x: mx, y: my };
  if (longest === 0) {
    subdivideWideCurvedTriangle(a, m, c, maxEdgePx, level + 1, out);
    subdivideWideCurvedTriangle(m, b, c, maxEdgePx, level + 1, out);
  } else if (longest === 1) {
    subdivideWideCurvedTriangle(a, b, m, maxEdgePx, level + 1, out);
    subdivideWideCurvedTriangle(a, m, c, maxEdgePx, level + 1, out);
  } else {
    subdivideWideCurvedTriangle(a, b, m, maxEdgePx, level + 1, out);
    subdivideWideCurvedTriangle(m, b, c, maxEdgePx, level + 1, out);
  }
}

export function triangulateEvenOddCurvedLoops(
  rawLoops: Pt2[][],
  epsilon: number,
  maxEdgePx: number
): Array<[Pt2, Pt2, Pt2]> {
  const cleaned: Array<{ pts: Pt2[]; absArea: number; sample: Pt2 }> = [];

  for (let i = 0; i < rawLoops.length; i++) {
    const simp = simplifyClosedLoopRDP(rawLoops[i], epsilon);
    if (simp.length < 3) continue;
    const area = signedPolygonArea(simp);
    const absArea = Math.abs(area);
    if (absArea < 0.65) continue;
    cleaned.push({
      pts: simp,
      absArea,
      sample: simp[0],
    });
  }

  if (cleaned.length === 0) return [];

  cleaned.sort((a, b) => b.absArea - a.absArea);

  const n = cleaned.length;
  const parentIdx = new Int32Array(n).fill(-1);
  const depth = new Int32Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    let bestParent = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(cleaned[i].sample, cleaned[j].pts)) {
        bestParent = j;
        break;
      }
    }
    parentIdx[i] = bestParent;
    depth[i] = bestParent >= 0 ? depth[bestParent] + 1 : 0;
  }

  const triangles: Array<[Pt2, Pt2, Pt2]> = [];

  for (let i = 0; i < n; i++) {
    if (depth[i] % 2 !== 0) continue;

    const contourPts = cleaned[i].pts.slice();
    if (signedPolygonArea(contourPts) < 0) {
      contourPts.reverse();
    }

    const holesPts: Pt2[][] = [];
    for (let k = i + 1; k < n; k++) {
      if (parentIdx[k] === i && depth[k] === depth[i] + 1) {
        const hPts = cleaned[k].pts.slice();
        if (signedPolygonArea(hPts) > 0) {
          hPts.reverse();
        }
        holesPts.push(hPts);
      }
    }

    const contourVec = contourPts.map((p) => new THREE.Vector2(p.x, p.y));
    const holesVec = holesPts.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
    const allPts: Pt2[] = contourPts.slice();
    for (let h = 0; h < holesPts.length; h++) {
      for (let p = 0; p < holesPts[h].length; p++) {
        allPts.push(holesPts[h][p]);
      }
    }

    const faceIndices = THREE.ShapeUtils.triangulateShape(contourVec, holesVec);
    for (let f = 0; f < faceIndices.length; f++) {
      const [ia, ib, ic] = faceIndices[f];
      const pa = allPts[ia];
      const pb = allPts[ib];
      const pc = allPts[ic];
      if (!pa || !pb || !pc) continue;
      if (maxEdgePx > 0) {
        subdivideWideCurvedTriangle(pa, pb, pc, maxEdgePx, 0, triangles);
      } else {
        triangles.push([pa, pb, pc]);
      }
    }
  }

  return triangles;
}

// ---------- Profundidade 360° Unificada e Contínua (Frente +Z, Costura Lateral e Costas -Z) ----------

function isPointOnRaisedArm(adx: number, y: number): boolean {
  if (y < 395) return adx > 74;
  if (y < 474) {
    const armStartX = 78 + 20 * smoothstep(395, 470, y);
    return adx > armStartX;
  }
  return false;
}

/**
 * Linha de costura lateral `Z_seam(x, y)` 100% contínua da coroa (`y=165`) até a ponta dos pés (`y=1530`).
 */
export function evaluateUnifiedSeamZ(x: number, y: number, useBodyBelowNeck = false): number {
  const adx = Math.abs(x - 600);

  // Braços erguidos em V e 5 Dedos
  if (isPointOnRaisedArm(adx, y)) {
    const tArm = clamp((adx - 74) / 400, 0, 1);
    return -10 - tArm * 14;
  }

  // No corpo abaixo do pescoço (`useBodyBelowNeck`), o plano lateral de costura dos ombros, trapézio e tronco é contínuo em Z = -10
  if (useBodyBelowNeck && y <= 880) {
    return -10;
  }

  // Crânio e têmporas (`y <= 320`): plano auricular em Z = -10
  if (y <= 320) {
    return -10;
  }
  // Transição suave da têmpora/orelha (`y=320, Z=-10`) para o eixo lateral do pescoço esbelto (`y=360, Z=+5`)
  if (y <= 360) {
    return -10 + 15 * smoothstep(320, 360, y);
  }
  // Transição do pescoço (`y=360, Z=+5`) para o ombro/tórax (`y=415, Z=-10`)
  if (y <= 415) {
    return 5 - 15 * smoothstep(360, 415, y);
  }
  // Tórax, cintura, lombar e quadril (`y = 415..880`)
  if (y <= 880) {
    return -10;
  }
  // Coxa até joelho (`y = 880..1105`)
  if (y <= 1105) {
    return -10 - 10 * smoothstep(880, 1105, y);
  }
  // Canela / panturrilha (`y = 1105..1395`: recuo natural da perna na vista lateral)
  if (y <= 1395) {
    return -20 - 24 * smoothstep(1105, 1395, y);
  }
  // Pé descalço (`y = 1395..1530`: avança do tornozelo até os dedos)
  return -44 + 52 * smoothstep(1395, 1528, y);
}

const SPAN_TABLE_MIN_Y = 380;
const SPAN_TABLE_MAX_Y = 1540;
let _cachedBodySpanTable: Float32Array | null = null;

function buildBodySpanTable(): Float32Array {
  const rows = SPAN_TABLE_MAX_Y - SPAN_TABLE_MIN_Y + 1;
  const table = new Float32Array(rows * 4);
  const edges = getBodyBelowNeckBoundaryEdges();
  const rightCrossings: number[] = [];
  const leftCrossings: number[] = [];

  for (let row = 0; row < rows; row++) {
    const y = SPAN_TABLE_MIN_Y + row;
    rightCrossings.length = 0;
    leftCrossings.length = 0;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if ((e.ay <= y && e.by > y) || (e.by <= y && e.ay > y)) {
        const t = (y - e.ay) / (e.by - e.ay);
        const xCross = e.ax + t * (e.bx - e.ax);
        if (xCross > 600.5 && xCross < 765) {
          rightCrossings.push(xCross - 600);
        } else if (xCross < 599.5 && xCross > 435) {
          leftCrossings.push(600 - xCross);
        }
      }
    }
    rightCrossings.sort((a, b) => a - b);
    leftCrossings.sort((a, b) => a - b);
    const rightOuterX =
      rightCrossings.length > 0 ? rightCrossings[rightCrossings.length - 1] : 90;
    const leftOuterX =
      leftCrossings.length > 0 ? leftCrossings[leftCrossings.length - 1] : rightOuterX;
    const rightInnerX = rightCrossings.length >= 2 && y > 845 ? rightCrossings[0] : 0;
    const leftInnerX = leftCrossings.length >= 2 && y > 845 ? leftCrossings[0] : rightInnerX;

    const base = row * 4;
    table[base] = leftOuterX;
    table[base + 1] = rightOuterX;
    table[base + 2] = leftInnerX;
    table[base + 3] = rightInnerX;
  }
  return table;
}

/**
 * Mede diretamente na silhueta real do corpo (`bodyBelowNeckLoop`) a meia-largura externa (`outerX`)
 * e a abertura interna entre as coxas (`innerX`) em qualquer altura `y`, usando tabela pré-calculada
 * com interpolação linear O(1).
 */
export function evaluateUnifiedBodySpanAtY(y: number): {
  outerX: number;
  innerX: number;
  leftOuterX: number;
  rightOuterX: number;
  leftInnerX: number;
  rightInnerX: number;
} {
  if (!_cachedBodySpanTable) {
    _cachedBodySpanTable = buildBodySpanTable();
  }
  const yc = clamp(y, SPAN_TABLE_MIN_Y, SPAN_TABLE_MAX_Y);
  const fIdx = yc - SPAN_TABLE_MIN_Y;
  const i0 = Math.min(SPAN_TABLE_MAX_Y - SPAN_TABLE_MIN_Y, Math.floor(fIdx));
  const i1 = Math.min(SPAN_TABLE_MAX_Y - SPAN_TABLE_MIN_Y, i0 + 1);
  const frac = fIdx - i0;
  const b0 = i0 * 4;
  const b1 = i1 * 4;

  const leftOuterX =
    _cachedBodySpanTable[b0] + (_cachedBodySpanTable[b1] - _cachedBodySpanTable[b0]) * frac;
  const rightOuterX =
    _cachedBodySpanTable[b0 + 1] +
    (_cachedBodySpanTable[b1 + 1] - _cachedBodySpanTable[b0 + 1]) * frac;
  const leftInnerX =
    _cachedBodySpanTable[b0 + 2] +
    (_cachedBodySpanTable[b1 + 2] - _cachedBodySpanTable[b0 + 2]) * frac;
  const rightInnerX =
    _cachedBodySpanTable[b0 + 3] +
    (_cachedBodySpanTable[b1 + 3] - _cachedBodySpanTable[b0 + 3]) * frac;

  return {
    outerX: Math.max(leftOuterX, rightOuterX),
    innerX: Math.min(leftInnerX, rightInnerX),
    leftOuterX,
    rightOuterX,
    leftInnerX,
    rightInnerX,
  };
}

/**
 * Coordenada normalizada `tIn ∈ [0, 1]` que vale EXATAMENTE `0` em toda a borda perimetral da silhueta
 * e transita de forma C² contínua da cintura para o quadril e coxas (sem colapsar o raio no vértice do
 * gancho em `y = 854`, eliminando 100% do calombo lateral no quadril!).
 */
function evaluateNormalizedInteriorT(
  x: number,
  y: number,
  minEdgeFloor = 0,
  useBodyBelowNeck = false
): number {
  const edges = useBodyBelowNeck
    ? getBodyBelowNeckBoundaryEdges()
    : getUnified3DBoundaryEdges();
  const rawDEdge = minDistanceToEdges(x, y, edges);
  const dEdge = minEdgeFloor > 0 ? Math.max(rawDEdge, minEdgeFloor) : rawDEdge;
  if (dEdge <= 1e-5) return 0;

  const adx = Math.abs(x - 600);
  if (isPointOnRaisedArm(adx, y)) {
    const armR = adx > 410 && y < 292 ? 12 : adx > 340 ? 20 : 28;
    return clamp(dEdge / armR, 0, 1);
  }

  // Pelve, quadril, glúteos, coxas, canelas e pés (`y > 730`):
  // Usa a meia-largura horizontal anatômica real (nunca a distância vertical ao gancho `y = 854`!)
  // misturando suavemente `pelvisR` (meia-largura total do quadril) -> `thighR` (meia-largura real da coxa)
  // entre `y = 770..885` para arredondamento lateral limpo, sem calombo e sem degrau!
  if (y > 730) {
    const sp = evaluateUnifiedBodySpanAtY(y);
    const sideOuterX = x >= 600 ? sp.rightOuterX : sp.leftOuterX;
    const sideInnerX = x >= 600 ? sp.rightInnerX : sp.leftInnerX;
    const pelvisR = Math.max(40, sideOuterX);

    const rawThighHalfW = Math.max(26, (sideOuterX - sideInnerX) * 0.5);
    let lowerLegR = rawThighHalfW;
    if (y > 1060) {
      let calfOrFootR = 38;
      if (y < 1410) {
        calfOrFootR = 38 - smoothstep(1105, 1410, y) * 14;
      } else {
        calfOrFootR = 24 + smoothstep(1410, 1510, y) * 4;
      }
      const lowerBlend = smoothstep(1060, 1135, y);
      lowerLegR = rawThighHalfW * (1 - lowerBlend) + calfOrFootR * lowerBlend;
    }

    const pelvisToLegT = smoothstep(770, 885, y);
    const localR = pelvisR * (1 - pelvisToLegT) + lowerLegR * pelvisToLegT;
    return clamp(dEdge / Math.max(18, localR), 0, 1);
  }

  // Cabeça, pescoço, clavícula, tórax e cintura (`y <= 730`): `dMid` está distante do gancho (> 124px)
  // Sem achatamento artificial na clavícula: o piso suave (`58px`) arredonda organicamente o ombro/clavícula
  // tanto na frente quanto nas costas, mantendo a transição contínua pescoço -> clavícula -> colo -> busto!
  const midEdges = useBodyBelowNeck ? getUnified3DBoundaryEdges() : edges;
  const dMid = minDistanceToEdges(600, y, midEdges);
  const clavicleFloor = useBodyBelowNeck ? 58 * (1 - smoothstep(445, 505, y)) : 0;
  const crownFloor = !useBodyBelowNeck ? 73.5 * (1 - smoothstep(165, 242, y)) : 0;
  const localR = Math.max(14, dMid, clavicleFloor, crownFloor);
  return clamp(dEdge / localR, 0, 1);
}

/**
 * Curva do contorno da mandíbula e queixo em V (`y_jaw(dx)`):
 * No centro (`dx = 0`), a ponta do queixo está em `y = 357.5`.
 * Na largura lateral do pescoço (`|dx| = 24.5`), cruza em `y = 348.5` e sobe até o gonion (`|dx| = 48, y = 337`).
 */
export function evaluateJawlineContourY(dx: number): number {
  const u = clamp(Math.abs(dx) / 48, 0, 1);
  return 357.5 - 20.5 * Math.pow(u, 1.35);
}

/**
 * Profundidade 3D Anterior (`+Z`) Unificada da Personagem Completa (Crânio + Rosto + Nariz + Boca +
 * Queixo + Plano Submentoniano + Pescoço Esbelto + Rampa Clavícula-Busto + Cintura + Quadril + Membros).
 */
export function evaluateUnifiedAnteriorDepthZ(
  x: number,
  y: number,
  minEdgeFloor = 0,
  useBodyBelowNeck = false
): number {
  const seamZ = evaluateUnifiedSeamZ(x, y, useBodyBelowNeck);
  const tIn = evaluateNormalizedInteriorT(x, y, minEdgeFloor, useBodyBelowNeck);
  if (tIn <= 1e-5) return seamZ;

  // Cúpula transversal elíptica verdadeira (tangente horizontal no centro e fechamento suave na borda)
  const dome = Math.sqrt(Math.max(0, 1 - (1 - tIn) * (1 - tIn)));

  const dx = x - 600;
  const adx = Math.abs(dx);

  // 1. Braços erguidos em V e 5 Dedos separados
  if (isPointOnRaisedArm(adx, y)) {
    const maxArmFront = adx > 410 && y < 292 ? 10.5 : adx > 340 ? 15 : 22;
    return seamZ + maxArmFront * dome;
  }

  // 2. Crânio, Rosto, Nariz, Boca, Queixo, Submento e Pescoço (usado apenas para referência de cabelo quando !useBodyBelowNeck)
  if (!useBodyBelowNeck && y <= 405) {
    // Perfil base do crânio/testa/face (`y = 165..358`)
    let faceMidZ = 54; // Testa e glabela em Z = +54 (dando 64 de raio frontal a partir de seamZ = -10)
    if (y > 266 && y <= 284) {
      // Leve recuo anatômico na raiz nasal (nasion em `y = 283`, `Z = +49`)
      faceMidZ = 54 - 5 * smoothstep(266, 283, y);
    } else if (y > 284) {
      // Plano base da face média até a ponta do queixo (`Z = +49 -> +54`)
      faceMidZ = 49 + 5 * smoothstep(284, 355, y);
    }

    let zFace = seamZ + (faceMidZ - seamZ) * dome;

    // Recuo suave das órbitas oculares 3D
    for (const s of [-1, 1] as const) {
      const ox = (x - (600 + s * 37.5)) / 21;
      const oy = (y - 289.5) / 14;
      const r2 = ox * ox + oy * oy;
      if (r2 < 1) {
        const w = (1 - r2) * (1 - r2);
        zFace -= 5.2 * w * dome;
      }
    }

    // Volume suave das maçãs do rosto (zigomático)
    for (const s of [-1, 1] as const) {
      const zx = (x - (600 + s * 36)) / 23;
      const zy = (y - 313) / 15;
      const r2 = zx * zx + zy * zy;
      if (r2 < 1) {
        zFace += 3.2 * (1 - r2) * (1 - r2) * dome;
      }
    }

    // Pirâmide nasal 3D esculpida na malha (dorso + ponta arrebitada anime em `y = 314.5`, `Z ≈ +68.5`)
    if (y >= 281 && y <= 324 && adx < 14) {
      const ny = (y - 281) / 43; // 0..1
      const noseProfile =
        ny < 0.78
          ? Math.pow(smoothstep(0, 0.78, ny), 0.85)
          : 1 - smoothstep(0.78, 1.0, ny);
      const halfW = 4.8 + ny * 7.5;
      if (adx < halfW) {
        const horiz = Math.pow(Math.cos((adx / halfW) * Math.PI * 0.5), 1.6);
        zFace += 17.5 * noseProfile * horiz * dome;
      }
    }

    // Lábio superior, fenda oral, lábio inferior, sulco mentolabial e ponta do queixo (`y = 324..358`)
    if (y >= 324 && y <= 359 && adx < 20) {
      const horiz = Math.pow(Math.cos(clamp(adx / 20, 0, 1) * Math.PI * 0.5), 1.4);
      // Lábio superior (`y = 334.5`)
      const dyUp = (y - 334.2) / 5.2;
      if (Math.abs(dyUp) < 1) {
        zFace += 6.2 * Math.pow(1 - dyUp * dyUp, 1.5) * horiz * dome;
      }
      // Fenda oral (`y = 339.2`: leve recuo entre os lábios)
      const dySlit = (y - 339.2) / 1.8;
      if (Math.abs(dySlit) < 1) {
        zFace -= 3.2 * (1 - dySlit * dySlit) * horiz * dome;
      }
      // Lábio inferior (`y = 343.2`)
      const dyLow = (y - 343.2) / 4.5;
      if (Math.abs(dyLow) < 1) {
        zFace += 5.4 * Math.pow(1 - dyLow * dyLow, 1.5) * horiz * dome;
      }
      // Sulco mentolabial (`y = 349.0`)
      const dySulcus = (y - 349.0) / 3.5;
      if (Math.abs(dySulcus) < 1) {
        zFace -= 2.4 * (1 - dySulcus * dySulcus) * horiz * dome;
      }
      // Proeminência arredondada do queixo (`y = 355.5`)
      const dyChin = (y - 355.5) / 5.5;
      if (Math.abs(dyChin) < 1) {
        zFace += 4.2 * Math.pow(1 - dyChin * dyChin, 1.5) * horiz * dome;
      }
    }

    // Transição Submentoniana (abaixo do queixo `y_jaw(dx)`) para a coluna anterior do Pescoço Esbelto!
    // No perfil lateral (90°), o queixo vai até Z ≈ +56 em y=357 e recua suavemente sob o queixo
    // para a frente do pescoço em Z = +32 (y=364), descendo até a clavícula em Z = +41 (y=405).
    const jawY = evaluateJawlineContourY(dx);
    const submentalBlend = smoothstep(jawY - 1.2, jawY + 7.2, y);
    if (submentalBlend <= 0) {
      return zFace;
    }

    const neckMidFrontZ = 31.5 + 9.5 * smoothstep(355, 405, y);
    const zNeck = seamZ + (neckMidFrontZ - seamZ) * dome;
    return zFace * (1 - submentalBlend) + zNeck * submentalBlend;
  }

  // 3. Tronco, Clavícula Orgânica, Busto Arredondado (Ref. Lateral), Cintura, Pelve e Coxas (`y < 1410`)
  // Transição C² 100% unificada da clavícula até o tornozelo (ZERO degrau na clavícula e ZERO bico no busto!)
  if (y < 1410) {
    let frontThick = 41;
    if (y <= 545) {
      // Base torácica contínua e suave: pescoço/clavícula (`y=382..420, thick=41..47`) -> esterno (`54.5`)
      // Sem degrau nem prateleira chapada na clavícula!
      frontThick =
        41 + 6.5 * smoothstep(382, 425, y) + 7.0 * smoothstep(425, 505, y);
    } else if (y <= 665) {
      // Leve recuo anatômico na cintura
      frontThick = 54.5 - 2.2 * Math.sin(clamp((y - 545) / 120, 0, 1) * Math.PI);
    } else if (y <= 1105) {
      // Abdômen inferior suave (`y=665..765`) -> transição C² contínua da pelve para a coxa anterior (`y=770..1105`)
      const bellyArch = 3.2 * smoothstep(665, 765, y);
      const pelvisToThigh = smoothstep(775, 920, y);
      const thighTaper = smoothstep(885, 1105, y);
      frontThick = 54.5 + bellyArch - 4.7 * pelvisToThigh - 8.0 * thighTaper;
    } else {
      // Joelho (`45px`) até o tornozelo (`31px`)
      frontThick = 45 - smoothstep(1105, 1410, y) * 14;
    }

    let z = seamZ + frontThick * dome;

    // BUSTO ANATÔMICO ARREDONDADO (Fiel à silhueta da referência lateral):
    //  - Parte suavemente abaixo da clavícula (`y = 434`) com derivada zero, sem bloco/degrau no topo;
    //  - Arco superior convexo cheio (`(1 - u²)^1.35` até `yApex = 516`) que já arredonda generosamente
    //    desde `y = 480` até o ápice amplo e macio (ZERO bico triangular!);
    //  - Polo inferior arredondado cheio (`(1 - d²)^0.72` de `y = 516` até o sulco submamário `y = 558`).
    if (y >= 434 && y <= 558) {
      const yApex = 516;
      let verticalBustProfile = 0;
      if (y <= yApex) {
        const u = clamp((yApex - y) / (yApex - 434), 0, 1);
        verticalBustProfile = Math.pow(Math.max(0, 1 - u * u), 1.45);
      } else {
        const d = clamp((y - yApex) / (558 - yApex), 0, 1);
        verticalBustProfile = Math.pow(Math.max(0, 1 - d * d), 0.72);
      }

      const chestWidthFactor = Math.pow(
        Math.cos(clamp(adx / 92, 0, 1) * Math.PI * 0.5),
        1.12
      );
      const cleavageSplitT =
        smoothstep(462, 514, y) * (1 - 0.35 * smoothstep(534, 558, y));
      const centralValley =
        adx < 28
          ? cleavageSplitT *
            0.36 *
            Math.pow(Math.cos((adx / 28) * Math.PI * 0.5), 2)
          : 0;

      // Volume arredondado bilateral amplo (expoente suave 0.95 para manter a frente redonda, nunca pontuda!)
      let twinMoundBoost = 0;
      for (const s of [-1, 1] as const) {
        const bx = (x - (600 + s * 41)) / 43;
        const by = (y - yApex) / 40;
        const r2 = bx * bx + by * by;
        if (r2 < 1) {
          twinMoundBoost += 0.16 * Math.pow(1 - r2, 0.95);
        }
      }

      const bustProjection =
        36.0 *
        verticalBustProfile *
        (chestWidthFactor * (1 - centralValley) + twinMoundBoost) *
        Math.min(1, dome * 1.12);

      z += bustProjection;
    }

    // Recuo anatômico suave da virilha frontal (`y = 790..872`)
    if (y > 790 && y < 878 && adx < 22) {
      const cleft =
        (1 - adx / 22) *
        smoothstep(790, 850, y) *
        (1 - smoothstep(856, 878, y));
      z -= 8.5 * cleft * dome;
    }

    return z;
  }

  // Peito do pé e dedos descalços
  const tFoot = smoothstep(1410, 1525, y);
  const footFrontThick =
    34 + Math.sin(clamp(tFoot * 0.9, 0, 1) * Math.PI * 0.72) * 56;
  return seamZ + footFrontThick * dome;
}

/**
 * Profundidade 3D Posterior (`-Z`) Unificada da Personagem Completa:
 *  - Abóbada craniana oval contínua desde a coroa (`y = 165`) até o occipital (`Z ≈ -82`);
 *  - Curva suave do occipital para a nuca esbelta (`y = 354, Z ≈ -20`) sem emenda no pescoço;
 *  - Costas superiores / escápulas (`Z ≈ -54` em `y = 485`);
 *  - Curva lombar C² suave entrando até `Z ≈ -32` na cintura (`y = 640`) e saindo monotonicamente
 *    para os glúteos (`Z ≈ -84` em `y = 795`) — ZERO quina para fora antes do quadril!
 */
export function evaluateUnifiedPosteriorDepthZ(
  x: number,
  y: number,
  minEdgeFloor = 0,
  useBodyBelowNeck = false
): number {
  const seamZ = evaluateUnifiedSeamZ(x, y, useBodyBelowNeck);
  const tIn = evaluateNormalizedInteriorT(x, y, minEdgeFloor, useBodyBelowNeck);
  if (tIn <= 1e-5) return seamZ;

  const dome = Math.sqrt(Math.max(0, 1 - (1 - tIn) * (1 - tIn)));

  const dx = x - 600;
  const adx = Math.abs(dx);

  // 1. Dorso dos braços em V e 5 dedos
  if (isPointOnRaisedArm(adx, y)) {
    const maxArmBack = adx > 410 && y < 292 ? 10.5 : adx > 340 ? 15 : 22;
    return seamZ - maxArmBack * dome;
  }

  // 2. Perfil Sagital Posterior C² Contínuo da Coroa (`y = 165`) até a Base dos Glúteos (`y = 880`)
  if (y <= 880) {
    let backMidZ = -80;

    if (useBodyBelowNeck && y <= 415) {
      // Base cervical posterior e trapézio contínuos em -36 (acoplando tangencialmente à nuca 3D sem degrau!)
      backMidZ = -36;
    } else if (y <= 258) {
      // Abóbada craniana superior e occipital (`y = 165..258`): raio constante para cúpula oval perfeita!
      backMidZ = -80;
    } else if (y <= 354) {
      // Occipital inferior curvando suavemente para a nuca esbelta (`y = 354, Z = -20`)
      const tNape = smoothstep(258, 354, y);
      backMidZ = -80 + 60 * tNape;
    } else if (y <= 415) {
      // Nuca (`Z = -20`) descendo pelo pescoço posterior até a base cervical (`y = 415, Z = -36`)
      const tNeck = smoothstep(354, 415, y);
      backMidZ = -20 - 16 * tNeck;
    } else if (y <= 485) {
      // Base cervical (`Z = -36`) até o dorso escapular (`y = 485, Z = -54`)
      const tScap = smoothstep(415, 485, y);
      backMidZ = -36 - 18 * tScap;
    } else if (y <= 642) {
      // Dorso escapular (`Z = -54`) entrando suavemente na lordose lombar (`y = 642, Z = -32`)
      const tLumbarIn = smoothstep(485, 642, y);
      backMidZ = -54 + 22 * tLumbarIn;
    } else {
      // Curva sacral e glútea C² 100% contínua da cintura (`y=642, Z=-32`) até a coxa (`y=880, Z=-52`),
      // com arco cheio e arredondado centrado em `y = 804` — ZERO bico ou quina em `y = 796`!
      const tToThigh = smoothstep(642, 880, y);
      const gluteBell = Math.pow(
        Math.sin(clamp((y - 660) / 225, 0, 1) * Math.PI),
        1.55
      );
      backMidZ = -32 - 20 * tToThigh - 11.5 * gluteBell;
    }

    let z = seamZ - (seamZ - backMidZ) * dome;

    // Escápulas simétricas e sulco suave da coluna vertebral (`y ∈ [425..680]`)
    if (y >= 425 && y <= 680) {
      if (adx < 18) {
        const sx = 1 - (adx / 18) * (adx / 18);
        const sy = Math.sin(clamp((y - 425) / 255, 0, 1) * Math.PI);
        z += 5.5 * sx * sy * dome;
      }
      if (y >= 435 && y <= 545) {
        for (const s of [-1, 1] as const) {
          const scx = (x - (600 + s * 42)) / 34;
          const scy = (y - 488) / 48;
          const r2 = scx * scx + scy * scy;
          if (r2 < 1) {
            z -= 4.5 * Math.pow(1 - r2, 1.5) * dome;
          }
        }
      }
    }

    // Glúteos 3D simétricos arredondados com perfil C² largo (`gcy = 804`, raio vertical `82px`)
    if (y >= 685 && y <= 880) {
      for (const s of [-1, 1] as const) {
        const gcx = 600 + s * 54;
        const gcy = 804;
        const gx = (x - gcx) / 64;
        const gy = (y - gcy) / 82;
        const r2 = gx * gx + gy * gy;
        if (r2 < 1) {
          const gDome = Math.pow(1 - r2, 1.65);
          const lowerFull = 1 + 0.14 * clamp((y - gcy) / 82, -0.35, 0.75);
          z -= 23.0 * gDome * lowerFull * Math.min(1, dome * 1.12);
        }
      }

      // Sulco glúteo vertical central (`X = 600`)
      if (adx < 18 && y >= 735 && y <= 872) {
        const cx = 1 - (adx / 18) * (adx / 18);
        const cy = Math.sin(clamp((y - 735) / 137, 0, 1) * Math.PI);
        z += 14.0 * cx * cy * dome;
      }

      // Dobra infraglútea suave (`y = 856..878`)
      if (y >= 855 && y <= 878 && adx > 10 && adx < 104) {
        const foldT = 1 - Math.abs(y - 867) / 12;
        if (foldT > 0) z += 3.8 * foldT * dome;
      }
    }

    return z;
  }

  // 3. Posterior das Coxas, Fossa Poplítea, Panturrilhas e Calcanhar (`y > 880`) — transição contínua C¹ (`42px` em `y = 880`)
  if (y < 1410) {
    let legBackThick = 42;
    if (y < 1105) {
      legBackThick = 42 - smoothstep(880, 1105, y) * 4;
    } else {
      const tCalf = smoothstep(1105, 1410, y);
      const calfBulge = Math.sin(clamp(tCalf * 1.35, 0, 1) * Math.PI);
      legBackThick = 38 + calfBulge * 15 - tCalf * 11;
    }
    return seamZ - legBackThick * dome;
  }

  const tHeel = smoothstep(1410, 1525, y);
  const heelBackThick =
    32 + Math.sin(clamp(tHeel * 0.95, 0, 1) * Math.PI * 0.78) * 32;
  return seamZ - heelBackThick * dome;
}

// Mantém exports compatíveis caso outros módulos consultem profundidades frontais/posteriores
export function evaluateHeadAnteriorDepthZ(x: number, y: number): number {
  return evaluateUnifiedAnteriorDepthZ(x, y);
}
export function evaluateHeadPosteriorDepthZ(x: number, y: number): number {
  return evaluateUnifiedPosteriorDepthZ(x, y);
}
export function evaluateBodyAnteriorDepthZ(x: number, y: number): number {
  return evaluateUnifiedAnteriorDepthZ(x, y);
}
export function evaluateBodyPosteriorDepthZ(x: number, y: number): number {
  return evaluateUnifiedPosteriorDepthZ(x, y);
}

function evaluateLayerDepthZ(
  x: number,
  y: number,
  layer: Genshin2DLayerId,
  role: VectorPassRole,
  sideSign: 1 | -1,
  extraBiasZ = 0
): number {
  // Para detalhes/sombras sobre a pele, garantimos `minEdgeFloor = 2.5` para nunca esticar até a costura lateral
  const minEdgeFloor =
    (layer === 'bodySkin' || layer === 'headFace') && role !== 'base' ? 2.5 : 0;

  const roleOffset =
    role === 'base'
      ? 0
      : role === 'shade'
        ? 0.22
        : role === 'innerLine'
          ? 0.35
          : 0.45;

  let baseZ = 0;

  switch (layer) {
    case 'headFace':
      baseZ =
        sideSign === 1
          ? evaluateUnifiedAnteriorDepthZ(x, y, minEdgeFloor, false)
          : evaluateUnifiedPosteriorDepthZ(x, y, minEdgeFloor, false);
      break;
    case 'bodySkin':
      baseZ =
        sideSign === 1
          ? evaluateUnifiedAnteriorDepthZ(x, y, minEdgeFloor, true)
          : evaluateUnifiedPosteriorDepthZ(x, y, minEdgeFloor, true);
      break;
    case 'eyes': {
      // Globo ocular 3D convexo (córnea arredondada) encaixado dentro da órbita ocular!
      const socketZ = evaluateUnifiedAnteriorDepthZ(x, y, 3.0, false);
      let eyeballDome = 0;
      for (const s of [-1, 1] as const) {
        const ex = (x - (600 + s * 37.5)) / 17.5;
        const ey = (y - 289.5) / 11.5;
        const r2 = ex * ex + ey * ey;
        if (r2 < 1) {
          eyeballDome = Math.max(eyeballDome, 3.6 * Math.sqrt(1 - r2));
        }
      }
      baseZ = socketZ + 0.55 + eyeballDome;
      break;
    }
    case 'frontHair': {
      if (sideSign === 1) {
        const headZ = evaluateUnifiedAnteriorDepthZ(x, Math.min(y, 355), 3.0, false);
        const bangArch =
          y < 325
            ? 8.0 * Math.cos(clamp((x - 600) / 95, -1, 1) * Math.PI * 0.42)
            : 5.5;
        baseZ = headZ + Math.max(4.5, bangArch);
      } else {
        baseZ = evaluateUnifiedPosteriorDepthZ(x, Math.min(y, 355), 3.0, false) - 6.0;
      }
      break;
    }
    case 'backHair': {
      const clampedY = Math.min(y, 355);
      const hairBack = evaluateUnifiedPosteriorDepthZ(x, clampedY, 3.0, false) - 8.0;
      const tipFall = y > 355 ? (y - 355) * 0.22 : 0;
      baseZ = hairBack + tipFall;
      break;
    }
    case 'cropTop':
      baseZ =
        sideSign === 1
          ? evaluateUnifiedAnteriorDepthZ(x, y, 2.0, true) + 4.2
          : evaluateUnifiedPosteriorDepthZ(x, y, 2.0, true) - 4.2;
      break;
    case 'shorts':
      baseZ =
        sideSign === 1
          ? evaluateUnifiedAnteriorDepthZ(x, y, 2.0, true) + 4.2
          : evaluateUnifiedPosteriorDepthZ(x, y, 2.0, true) - 4.2;
      break;
    case 'bgShadow':
    default:
      baseZ = 0;
      break;
  }

  return baseZ + sideSign * (roleOffset + extraBiasZ);
}

const EXPLODE_Z_BY_LAYER: Record<Genshin2DLayerId, number> = {
  bgShadow: 0,
  backHair: -65,
  bodySkin: 0,
  shorts: 60,
  cropTop: 95,
  headFace: 0,
  eyes: 35,
  frontHair: 125,
};

function getParkedOffsetForLayer(layer: Genshin2DLayerId): [number, number, number] {
  if (layer === 'cropTop' || layer === 'shorts') {
    return PARKED_CLOTHES_OFFSET_3D;
  }
  if (layer === 'frontHair' || layer === 'backHair') {
    return PARKED_HAIR_OFFSET_3D;
  }
  return [0, 0, 0];
}

function buildArticulatedVertex3D(
  x: number,
  y: number,
  layer: Genshin2DLayerId,
  role: VectorPassRole,
  sideSign: 1 | -1,
  extraBiasZ = 0,
  customFlags?: Partial<ArticulatedVertex3D>
): ArticulatedVertex3D {
  let X = x - 600;
  let Y = 320 - y;
  let Z: number;

  if (layer === 'cropTop' || layer === 'shorts') {
    // Projeção conformal radial 360°: avalia a pele real com minEdgeFloor=0 (frente e costas
    // encontram exatamente na mesma costura `seamZ`) e desloca RADIALMENTE para fora!
    // Isso fecha 100% as laterais das costelas, cintura, quadris e coxas em 45° e 90° sem nenhuma fresta!
    const seamZ = evaluateUnifiedSeamZ(x, y, true);
    const bodyZ =
      sideSign === 1
        ? evaluateUnifiedAnteriorDepthZ(x, y, 0, true)
        : evaluateUnifiedPosteriorDepthZ(x, y, 0, true);

    const roleOffset =
      role === 'base'
        ? 0
        : role === 'shade'
          ? 0.28
          : role === 'innerLine'
            ? 0.48
            : 0.65;
    const radialClearance = 4.2 + roleOffset + extraBiasZ;

    // Nas coxas do shorts (`y > 825`), o centro radial bifurca suavemente para o eixo de cada coxa (`±62px`)
    const legCenterX =
      layer === 'shorts'
        ? (X >= 0 ? 1 : -1) * 62 * smoothstep(825, 862, y)
        : 0;
    const rx = X - legCenterX;
    const rz = bodyZ - seamZ;
    const rLen = Math.hypot(rx, rz);
    const nx = rLen > 1e-4 ? rx / rLen : 0;
    const nz = rLen > 1e-4 ? rz / rLen : sideSign;

    X += nx * radialClearance;
    Z = bodyZ + nz * radialClearance;

    // Leve elevação no topo das alças do crop top para abraçar a curva do ombro sem penetrar o trapézio
    if (layer === 'cropTop' && y <= 410) {
      const topT = clamp((410 - y) / 9, 0, 1);
      Y += 1.6 * topT;
    }
  } else {
    Z = evaluateLayerDepthZ(x, y, layer, role, sideSign, extraBiasZ);
  }

  const v: ArticulatedVertex3D = {
    rest: [X, Y, Z],
  };

  const dx = x - 600;
  const adx = Math.abs(dx);

  // 1. Articulação 3D da Mandíbula e Lábios (ativa na região facial frontal `y <= 362`)
  if ((layer === 'headFace' || layer === 'bodySkin') && sideSign === 1 && y <= 364) {
    if (y >= 331 && y <= 339.3 && adx < 16) {
      const horiz = Math.cos((adx / 16) * Math.PI * 0.5);
      v.upperLipWeight = horiz * (1 - Math.abs(y - 337.5) / 7);
    } else if (y > 339.3 && y <= 362 && adx < 46) {
      const jawT = smoothstep(339.2, 346, y) * (1 - smoothstep(356, 363, y));
      const horiz = Math.cos(clamp(adx / 46, 0, 1) * Math.PI * 0.5);
      v.jawWeight = jawT * horiz;
      if (y <= 347 && adx < 16) {
        v.lowerLipWeight = Math.cos((adx / 16) * Math.PI * 0.5);
      }
    }

    if (y >= 334 && y <= 345 && adx >= 6 && adx <= 18) {
      v.mouthCornerSide = dx < 0 ? -1 : 1;
    }
  }

  // 2. Piscar 3D das Pálpebras (`eyes`)
  if (layer === 'eyes' && y >= 266 && y <= 296) {
    v.eyelidWeight = clamp((296 - y) / 26, 0, 1);
  }

  // 3. Articulação 3D contínua dos Braços em V e dos 5 Dedos Separados (`bodySkin` frente e costas sincronizados!)
  if (layer === 'bodySkin' || layer === 'headFace') {
    const isArm = (y < 395 && adx > 74) || (y >= 395 && y < 465 && adx > 84);
    if (isArm) {
      const side: -1 | 1 = dx < 0 ? -1 : 1;
      v.armSide = side;
      const shDist = Math.hypot(x - (600 + side * 84), y - 425);
      v.armWeight = smoothstep(8, 55, shDist);

      if (y < 292 && adx > 400) {
        const wristX = 600 + side * 412;
        const wristY = 278;
        const vx = x - wristX;
        const vy = wristY - y;
        const distFromWrist = Math.hypot(vx, vy);

        if (distFromWrist > 18) {
          const signedOutward = vx * side;
          const angleDeg = (Math.atan2(vy, signedOutward) * 180) / Math.PI;
          let fIdx: 0 | 1 | 2 | 3 | 4 = 2;
          if (angleDeg < 22) fIdx = 0;
          else if (angleDeg < 41) fIdx = 1;
          else if (angleDeg < 55) fIdx = 2;
          else if (angleDeg < 69) fIdx = 3;
          else fIdx = 4;

          const knuckleDist = 26;
          const phalanxT = clamp((distFromWrist - knuckleDist) / 56, 0, 1);
          if (phalanxT > 0.02) {
            const kRatio = knuckleDist / Math.max(1, distFromWrist);
            const kx = wristX + vx * kRatio;
            const ky = wristY - vy * kRatio;
            const kX3 = kx - 600;
            const kY3 = 320 - ky;
            const kZ3 = evaluateUnifiedSeamZ(kx, ky);

            v.fingerSide = side;
            v.fingerIdx = fIdx;
            v.phalanxWeight = phalanxT;
            v.knucklePivot = [kX3, kY3, kZ3];
            v.curlAxis = fIdx === 0 ? [0.35 * side, 0.85, 0.38] : [-0.88, 0.45 * side, 0.12];
          }
        }
      }
    }
  }

  if (customFlags) {
    Object.assign(v, customFlags);
  }

  return v;
}

interface CurvedPassSpec {
  layer: Genshin2DLayerId;
  role: VectorPassRole;
  color: string;
  loops: Pt2[][];
  epsilon: number;
  maxEdgePx: number;
  sideSign: 1 | -1;
  extraBiasZ?: number;
  customFlags?: Partial<ArticulatedVertex3D>;
}

/**
 * Detalhes anatômicos internos do corpo e do crop top (rosto, olhos, orelhas e pescoço já são
 * esculpidos em 3D verdadeiro por `buildGenshinTrue3DHeadAndNeck` — zero adesivos 2.5D no rosto!).
 */
function buildCleanInteriorAnatomicalFinishSpecs(): CurvedPassSpec[] {
  const specs: CurvedPassSpec[] = [];

  for (const s of [-1, 1] as const) {
    // Clavículas simétricas delicadas, contidas dentro do decote do Crop Top sem tocar as alças azuis
    const clavicleLine = createCurveBuilder()
      .moveTo(600 + s * 13, 419)
      .quadTo(600 + s * 28, 414, 600 + s * 43, 410, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: '#6e473b',
      loops: [makeStrokedRibbonPolygon(clavicleLine, 0.78)],
      epsilon: 0.5,
      maxEdgePx: 10,
      sideSign: 1,
      extraBiasZ: 0.14,
    });

    // Sombra e arco submamário simétrico (acomodados no sulco inferior arredondado `y ≈ 554`, sem saltar na lateral!)
    const underBustSkinShade = createCurveBuilder()
      .moveTo(600 + s * 73, 533)
      .cubicTo(600 + s * 64, 552, 600 + s * 39, 557, 600 + s * 13, 542, 10)
      .cubicTo(600 + s * 38, 564, 600 + s * 65, 560, 600 + s * 73, 543, 10).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: '#eab69e',
      loops: [underBustSkinShade],
      epsilon: 0.6,
      maxEdgePx: 8,
      sideSign: 1,
      extraBiasZ: 0.3,
    });

    const underBustLine = createCurveBuilder()
      .moveTo(600 + s * 72, 534)
      .cubicTo(600 + s * 63, 551, 600 + s * 39, 555, 600 + s * 14, 543, 10).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: '#6e473b',
      loops: [makeStrokedRibbonPolygon(underBustLine, 0.8)],
      epsilon: 0.5,
      maxEdgePx: 7,
      sideSign: 1,
      extraBiasZ: 0.48,
    });

    // Dobra inguinal
    const inguinalLine = createCurveBuilder()
      .moveTo(600 + s * 54, 784)
      .quadTo(600 + s * 28, 824, 600 + s * 9, 850, 7).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: '#6e473b',
      loops: [makeStrokedRibbonPolygon(inguinalLine, 0.85)],
      epsilon: 0.6,
      maxEdgePx: 12,
      sideSign: 1,
      extraBiasZ: 0.15,
    });

    // --- COSTAS (-Z) — ESPELHADO EM X (BLENDER MIRROR) ---
    const scapulaShade = createCurveBuilder()
      .moveTo(600 + s * 20, 444)
      .quadTo(600 + s * 56, 450, 600 + s * 64, 504, 6)
      .quadTo(600 + s * 42, 544, 600 + s * 22, 522, 6)
      .quadTo(600 + s * 14, 480, 600 + s * 20, 444, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: '#f4cbb4',
      loops: [scapulaShade],
      epsilon: 0.9,
      maxEdgePx: 14,
      sideSign: -1,
      extraBiasZ: 0.12,
    });

    const underGluteShade = createCurveBuilder()
      .moveTo(600 + s * 94, 852)
      .cubicTo(600 + s * 78, 873, 600 + s * 38, 877, 600 + s * 11, 858, 8)
      .cubicTo(600 + s * 37, 886, 600 + s * 79, 884, 600 + s * 96, 864, 8).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: '#eab69e',
      loops: [underGluteShade],
      epsilon: 0.7,
      maxEdgePx: 10,
      sideSign: -1,
      extraBiasZ: 0.45,
    });

    const underGluteLine = createCurveBuilder()
      .moveTo(600 + s * 92, 854)
      .cubicTo(600 + s * 76, 873, 600 + s * 38, 876, 600 + s * 12, 859, 8).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: '#6e473b',
      loops: [makeStrokedRibbonPolygon(underGluteLine, 0.8)],
      epsilon: 0.6,
      maxEdgePx: 9,
      sideSign: -1,
      extraBiasZ: 0.68,
    });

    const backKneeCrease = createCurveBuilder()
      .moveTo(600 + s * 30, 1106)
      .quadTo(600 + s * 50, 1112, 600 + s * 72, 1104, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: '#6e473b',
      loops: [makeStrokedRibbonPolygon(backKneeCrease, 0.8)],
      epsilon: 0.5,
      maxEdgePx: 12,
      sideSign: -1,
      extraBiasZ: 0.15,
    });
  }

  // Sulco central da coluna vertebral + sulco glúteo vertical (`X = 600`, lado posterior `-Z`)
  const spineLine = createCurveBuilder()
    .moveTo(600, 426)
    .quadTo(600, 560, 600, 698, 8).pts;
  specs.push({
    layer: 'bodySkin',
    role: 'innerLine',
    color: '#d49b82',
    loops: [makeStrokedRibbonPolygon(spineLine, 1.15)],
    epsilon: 0.6,
    maxEdgePx: 14,
    sideSign: -1,
    extraBiasZ: 0.12,
  });

  const gluteCleftLine = createCurveBuilder()
    .moveTo(600, 742)
    .lineTo(600, 858).pts;
  specs.push({
    layer: 'bodySkin',
    role: 'innerLine',
    color: '#6e473b',
    loops: [makeStrokedRibbonPolygon(gluteCleftLine, 0.9)],
    epsilon: 0.5,
    maxEdgePx: 12,
    sideSign: -1,
    extraBiasZ: 0.2,
  });

  // Umbigo e sombra da virilha frontal (`+Z`)
  specs.push({
    layer: 'bodySkin',
    role: 'shade',
    color: '#d99b82',
    loops: [makeEllipsePolygon(600, 672, 2.2, 4.2, 0, 10)],
    epsilon: 0.4,
    maxEdgePx: 8,
    sideSign: 1,
    extraBiasZ: 0.14,
  });

  const groinShade = createCurveBuilder()
    .moveTo(570, 812)
    .quadTo(600, 850, 630, 812, 6)
    .quadTo(600, 862, 570, 812, 6).pts;
  specs.push({
    layer: 'bodySkin',
    role: 'shade',
    color: '#eab69e',
    loops: [groinShade],
    epsilon: 0.8,
    maxEdgePx: 12,
    sideSign: 1,
    extraBiasZ: 0.12,
  });

  return specs;
}

/**
 * Recorta o Cabelo Lateral (`view === 'side'`, `frontHair` + `backHair` com `maxX <= 740`)
 * e gera sua malha poligonal limpa no plano lateral YZ, guardada flutuando no ar como referência.
 */
function appendCutoutSideHairReference3D(outTriangles: CurvedFlowTriangle3D[]): void {
  let order = 0;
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

    const epsilon = raw.role === 'base' ? 1.25 : raw.role === 'shade' ? 1.15 : 0.75;
    const maxEdgePx = raw.role === 'base' ? 22 : raw.role === 'shade' ? 24 : 0;
    const triPts = triangulateEvenOddCurvedLoops(hairLoops, epsilon, maxEdgePx);
    if (triPts.length === 0) continue;

    const colorLin = hexToLinearRgb(raw.color);
    const layerBiasX =
      (raw.layer === 'frontHair' ? 1.6 : 0) +
      (raw.role === 'base' ? 0 : raw.role === 'shade' ? 0.45 : 0.95) +
      order * 0.004;

    for (let t = 0; t < triPts.length; t++) {
      const [p0, p1, p2] = triPts[t];
      const mapSidePt = (p: Pt2): ArticulatedVertex3D => ({
        rest: [layerBiasX, 320 - p.y, 600 - p.x],
      });
      outTriangles.push({
        a: mapSidePt(p0),
        b: mapSidePt(p1),
        c: mapSidePt(p2),
        layer: raw.layer,
        role: raw.role,
        colorLin,
        explodeZ: 0,
        parkedOffset3D: PARKED_SIDE_HAIR_OFFSET_3D,
        isSideHairCutout: true,
      });
    }
    order++;
  }
}

let _cachedCurvedFlowMesh: GenshinCurvedFlowMesh | null = null;

export function buildGenshinCurvedFlowFront3D(): GenshinCurvedFlowMesh {
  if (_cachedCurvedFlowMesh) {
    return _cachedCurvedFlowMesh;
  }

  const allTriangles: CurvedFlowTriangle3D[] = [];

  const appendTriangulatedSpec = (
    spec: CurvedPassSpec,
    passOrderBias: number
  ) => {
    const triPts = triangulateEvenOddCurvedLoops(
      spec.loops,
      spec.epsilon,
      spec.maxEdgePx
    );
    if (triPts.length === 0) return;

    const colorLin = hexToLinearRgb(spec.color);
    const totalBiasZ = (spec.extraBiasZ ?? 0) + passOrderBias;

    const clipTriAboveY = (a: Pt2, b: Pt2, c: Pt2, maxY: number): Array<[Pt2, Pt2, Pt2]> => {
      if (a.y <= maxY && b.y <= maxY && c.y <= maxY) return [[a, b, c]];
      if (a.y > maxY && b.y > maxY && c.y > maxY) return [];
      const poly = [a, b, c];
      const clipped: Pt2[] = [];
      for (let k = 0; k < 3; k++) {
        const cur = poly[k];
        const nxt = poly[(k + 1) % 3];
        const curIn = cur.y <= maxY;
        const nxtIn = nxt.y <= maxY;
        if (curIn) clipped.push(cur);
        if (curIn !== nxtIn) {
          const frac = (maxY - cur.y) / (nxt.y - cur.y || 1e-6);
          clipped.push({ x: cur.x + (nxt.x - cur.x) * frac, y: maxY });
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
    };

    for (let i = 0; i < triPts.length; i++) {
      const [raw0, raw1, raw2] = triPts[i];
      const triLayer = spec.layer;
      const explodeZ = (EXPLODE_Z_BY_LAYER[triLayer] ?? 0) * spec.sideSign;
      const parkedOffset3D = getParkedOffsetForLayer(triLayer);

      // Corta a malha das canelas no tornozelo (`y <= 1400`) e recorta as 10 falanges distais dos dedos
      // para soldar os pés anatômicos e as 10 pontas de dedos com cavidades ungueais esculpidas (zero pele sobreposta!)
      let emitTris: Array<[Pt2, Pt2, Pt2]>;
      if (triLayer === 'bodySkin' && spec.role === 'base') {
        const aboveAnkle = clipTriAboveY(raw0, raw1, raw2, 1400);
        emitTris = [];
        for (let k = 0; k < aboveAnkle.length; k++) {
          const [ta, tb, tc] = aboveAnkle[k];
          const clippedF = clipBodyTriangleOutsideFingerTips(ta, tb, tc);
          for (let f = 0; f < clippedF.length; f++) {
            emitTris.push(clippedF[f]);
          }
        }
      } else {
        emitTris = [[raw0, raw1, raw2]];
      }

      for (let et = 0; et < emitTris.length; et++) {
        const [p0, p1, p2] = emitTris[et];
        const va = buildArticulatedVertex3D(
          p0.x,
          p0.y,
          triLayer,
          spec.role,
          spec.sideSign,
          totalBiasZ,
          spec.customFlags
        );
        const vb = buildArticulatedVertex3D(
          p1.x,
          p1.y,
          triLayer,
          spec.role,
          spec.sideSign,
          totalBiasZ,
          spec.customFlags
        );
        const vc = buildArticulatedVertex3D(
          p2.x,
          p2.y,
          triLayer,
          spec.role,
          spec.sideSign,
          totalBiasZ,
          spec.customFlags
        );
        allTriangles.push({
          a: va,
          b: spec.sideSign === 1 ? vb : vc,
          c: spec.sideSign === 1 ? vc : vb,
          layer: triLayer,
          role: spec.role,
          colorLin,
          explodeZ,
          parkedOffset3D,
        });
      }
    }
  };

  // 1. CABEÇA, ROSTO, OLHOS DOURADOS 3D, ORELHAS E PESCOÇO ESBELTO EM 3D VERDADEIRO
  //    (Escultura anatômica real 360° + Remalhagem Adaptativa Botsch-Kobbelt PN-Hermite!)
  const true3DHead = buildGenshinTrue3DHeadAndNeck();
  for (let i = 0; i < true3DHead.triangles.length; i++) {
    allTriangles.push(true3DHead.triangles[i]);
  }

  // 2. CORPO 360° (Tronco com rampa clavícula-busto, lombar C², braços/5 dedos separados e pernas/pés)
  //    acoplado tangencialmente ao colarinho do pescoço 3D sem degrau e sem duplicar cabeça/pescoço!
  const bodyBelowNeckLoop = buildUnified3DBodyBelowNeckLoop();
  if (bodyBelowNeckLoop.length >= 3) {
    appendTriangulatedSpec(
      {
        layer: 'bodySkin',
        role: 'base',
        color: '#fde2cf',
        loops: [bodyBelowNeckLoop],
        epsilon: 0.85,
        maxEdgePx: 20,
        sideSign: 1,
        extraBiasZ: 0,
      },
      0
    );
    appendTriangulatedSpec(
      {
        layer: 'bodySkin',
        role: 'base',
        color: '#fbdac5',
        loops: [bodyBelowNeckLoop],
        epsilon: 0.85,
        maxEdgePx: 20,
        sideSign: -1,
        extraBiasZ: 0,
      },
      0
    );
  }

  // 3. PERUCA 3D COMPLETA 360° (Preserva 100% a pintura original das 3 vistas `front` + `side` + `back`!)
  const true3DWig = buildGenshinTrue3DWig(PARKED_HAIR_OFFSET_3D);
  for (let i = 0; i < true3DWig.length; i++) {
    allTriangles.push(true3DWig[i]);
  }

  // 4. ROUPA 3D COMPLETA 360° ESTANQUE (Crop Top Azul Royal + Shorts Jeans com Barra Dobrada,
  //    fechada em 360° nas costelas, cintura, quadris e coxas sem nenhuma fresta lateral ou buraco!)
  const true3DOutfit = buildGenshinTrue3DOutfit(PARKED_CLOTHES_OFFSET_3D);
  for (let i = 0; i < true3DOutfit.length; i++) {
    allTriangles.push(true3DOutfit[i]);
  }

  // 5. Detalhes anatômicos internos do corpo (clavículas, umbigo, sulco vertebral e subglúteo)
  const finishSpecs = buildCleanInteriorAnatomicalFinishSpecs();
  for (let i = 0; i < finishSpecs.length; i++) {
    appendTriangulatedSpec(finishSpecs[i], 0.02 + i * 0.002);
  }

  // 6. FALANGES DISTAIS 3D ESCULPIDAS + CAVIDADES UNGUEAIS REBAIXADAS + 10 UNHAS INTEGRADAS
  //    (100% manifold soldado às 10 pontas recortadas dos dedos, zero unhas coladas por cima da pele!)
  const handNails3D = buildGenshinTrue3DHandNails({
    evalFrontZ: (x2d, y2d) => evaluateUnifiedAnteriorDepthZ(x2d, y2d, 0, true),
    evalBackZ: (x2d, y2d) => evaluateUnifiedPosteriorDepthZ(x2d, y2d, 0, true),
    evalSeamZ: (x2d, y2d) => evaluateUnifiedSeamZ(x2d, y2d, true),
    makeFingerVertex: (x3, y3, z3, side, fingerIdx) => {
      const x2d = x3 + 600;
      const y2d = 320 - y3;
      const v: ArticulatedVertex3D = { rest: [x3, y3, z3] };
      v.armSide = side;
      const shDist = Math.hypot(x2d - (600 + side * 84), y2d - 425);
      v.armWeight = smoothstep(8, 55, shDist);

      const wristX = 600 + side * 412;
      const wristY = 278;
      const vx = x2d - wristX;
      const vy = wristY - y2d;
      const distFromWrist = Math.hypot(vx, vy);
      const knuckleDist = 26;
      const phalanxT = clamp((distFromWrist - knuckleDist) / 56, 0, 1);
      if (phalanxT > 0.02) {
        const kRatio = knuckleDist / Math.max(1, distFromWrist);
        const kx = wristX + vx * kRatio;
        const ky = wristY - vy * kRatio;
        v.fingerSide = side;
        v.fingerIdx = fingerIdx;
        v.phalanxWeight = phalanxT;
        v.knucklePivot = [kx - 600, 320 - ky, evaluateUnifiedSeamZ(kx, ky, true)];
        v.curlAxis =
          fingerIdx === 0
            ? [0.35 * side, 0.85, 0.38]
            : [-0.88, 0.45 * side, 0.12];
      }
      return v;
    },
  });
  for (let i = 0; i < handNails3D.length; i++) {
    allTriangles.push(handNails3D[i]);
  }

  // 7. PÉS ANATÔMICOS 3D ESCULPIDOS + 10 DEDOS INDIVIDUAIS + 10 UNHAS DOS PÉS
  //    (Tornozelo soldado exatamente em `y = 1400`, maléolos, tendão de Aquiles, calcanhar, arco plantar medial e 5 dedos!)
  const true3DFeet = buildGenshinTrue3DAnatomicalFeet({
    evalFrontZ: (x2d, y2d) => evaluateUnifiedAnteriorDepthZ(x2d, y2d),
    evalBackZ: (x2d, y2d) => evaluateUnifiedPosteriorDepthZ(x2d, y2d),
    evalSeamZ: (x2d, y2d) => evaluateUnifiedSeamZ(x2d, y2d),
  });
  for (let i = 0; i < true3DFeet.length; i++) {
    allTriangles.push(true3DFeet[i]);
  }

  _cachedCurvedFlowMesh = {
    triangles: allTriangles,
    landmarkPoints3D: true3DHead.landmarkPoints3D,
    landmarkWireSegments3D: true3DHead.landmarkWireSegments3D,
  };
  return _cachedCurvedFlowMesh;
}

/**
 * Avalia a posição 3D deformada de um vértice com articulação em tempo real
 * (boca 3D, sorriso, piscar nos olhos, dobrar os 5 dedos separados e erguer braços).
 */
export function evaluateDeformedVertex3D(
  v: ArticulatedVertex3D,
  pose: Genshin3DArticulationPose
): [number, number, number] {
  let x = v.rest[0];
  let y = v.rest[1];
  let z = v.rest[2];

  if (pose.mouthOpen > 0.001 || Math.abs(pose.smile) > 0.001) {
    if (v.upperLipWeight) {
      y += pose.mouthOpen * 1.4 * v.upperLipWeight;
      z += pose.mouthOpen * 0.6 * v.upperLipWeight;
    }
    if (v.jawWeight) {
      const drop = pose.mouthOpen * 6.8 * v.jawWeight;
      y -= drop;
      z -= pose.mouthOpen * 1.8 * v.jawWeight;
      if (v.lowerLipWeight) {
        y -= pose.mouthOpen * 1.6 * v.lowerLipWeight;
      }
    }
    if (v.mouthCornerSide) {
      x += v.mouthCornerSide * pose.smile * 2.4;
      y += pose.smile * 2.1;
    }
    if (v.mouthCavityDepth) {
      z -= (1 - pose.mouthOpen) * 1.5;
    }
  }

  if (pose.blink > 0.001 && v.eyelidWeight) {
    y -= pose.blink * 13.5 * v.eyelidWeight;
    z += Math.sin(pose.blink * Math.PI) * 0.8 * v.eyelidWeight;
  }

  // Acompanhamento óptico do olhar estilo anime ("Follow-Me"): desloca suavemente pupila, íris e brilhos
  // dentro do prato côncavo para que a personagem encare o observador de qualquer ângulo da câmera
  if (v.eyeGazeWeight && (pose.eyeLookX || pose.eyeLookY)) {
    const lx = clamp(pose.eyeLookX ?? 0, -1, 1);
    const ly = clamp(pose.eyeLookY ?? 0, -1, 1);
    x += lx * 3.8 * v.eyeGazeWeight;
    y += ly * 2.1 * v.eyeGazeWeight;
    z -= (lx * lx * 0.85 + ly * ly * 0.35) * v.eyeGazeWeight;
  }

  if (
    (Math.abs(pose.fingerCurl) > 0.001 || Math.abs(pose.thumbPose) > 0.001) &&
    v.phalanxWeight &&
    v.knucklePivot &&
    v.curlAxis
  ) {
    const rawCurl =
      v.fingerIdx === 0
        ? pose.fingerCurl * 0.7 + pose.thumbPose * 0.85
        : pose.fingerCurl * (0.9 + (v.fingerIdx ?? 1) * 0.06);
    const angle = rawCurl * 1.18 * v.phalanxWeight;
    if (Math.abs(angle) > 0.001) {
      const px = v.knucklePivot[0];
      const py = v.knucklePivot[1];
      const pz = v.knucklePivot[2];
      const rx = x - px;
      const ry = y - py;
      const rz = z - pz;

      const ax = v.curlAxis[0];
      const ay = v.curlAxis[1];
      const az = v.curlAxis[2];
      const al = Math.hypot(ax, ay, az) || 1;
      const ux = ax / al;
      const uy = ay / al;
      const uz = az / al;

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const dot = ux * rx + uy * ry + uz * rz;
      const cx = uy * rz - uz * ry;
      const cy = uz * rx - ux * rz;
      const cz = ux * ry - uy * rx;

      x = px + rx * cosA + cx * sinA + ux * dot * (1 - cosA);
      y = py + ry * cosA + cy * sinA + uy * dot * (1 - cosA);
      z = pz + rz * cosA + cz * sinA + uz * dot * (1 - cosA);
    }
  }

  if (Math.abs(pose.armRaise) > 0.001 && v.armSide && v.armWeight) {
    const shX = v.armSide * 84;
    const shY = 320 - 425;
    const angle = pose.armRaise * 0.55 * v.armWeight * v.armSide;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const dx = x - shX;
    const dy = y - shY;
    x = shX + dx * cosA - dy * sinA;
    y = shY + dx * sinA + dy * cosA;
  }

  return [x, y, z];
}

/**
 * Iluminação suave em 360° para destacar o volume esculpido do crânio, rosto, nariz, lábios,
 * pescoço esbelto, rampa clavícula-busto, lombar e glúteos ao girar de 0° até 180°.
 */
export function getViewModeColor(
  baseLin: [number, number, number],
  nx: number,
  ny: number,
  nz: number,
  mode: Genshin2DViewMode,
  role: VectorPassRole,
  layer?: Genshin2DLayerId
): [number, number, number] {
  if (mode === 'lineart') {
    if (role === 'outerLine' || role === 'innerLine') {
      return [0.04, 0.03, 0.04];
    }
    return [0.92, 0.89, 0.84];
  }

  // Olhos anime mantêm luminosidade pura e vibrante estilo Genshin (sem escurecer a íris dourada!)
  if (layer === 'eyes' || role === 'outerLine' || role === 'innerLine' || mode === 'celFlat') {
    return [clamp(baseLin[0], 0, 1), clamp(baseLin[1], 0, 1), clamp(baseLin[2], 0, 1)];
  }

  const keyDot = Math.max(0, nx * 0.35 + ny * 0.32 + nz * 0.88);
  const backFill = Math.max(0, nx * -0.35 + ny * 0.25 + nz * -0.90);

  // Pele facial e corporal usa iluminação cel-anime sedosa (zero aspecto facetado/camuflado no rosto!)
  const light =
    layer === 'headFace' || layer === 'bodySkin'
      ? 0.92 + 0.08 * keyDot + 0.04 * backFill
      : 0.82 + 0.20 * keyDot + 0.08 * backFill;

  return [
    clamp(baseLin[0] * light, 0, 1),
    clamp(baseLin[1] * light, 0, 1),
    clamp(baseLin[2] * light, 0, 1),
  ];
}
