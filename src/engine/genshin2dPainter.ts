/**
 * Pure HTML5 Canvas 2D Procedural Vector Anime Painter (`Genshin Impact` Casual V-Pose).
 *
 * Implementa o fluxo lógico de máquina em 4 passos espaciais no Canvas (100% sincronizado com o 3D Oco Three.js):
 *  1º Passo: Imagem de referência no fundo no centro do canvas (`showRefBackdrop`).
 *  2º Passo: Roupa (`cropTop` + `shorts`) recortada e guardada separada ao lado direito no ar (`parkClothesAside`).
 *  3º Passo: Cabelo (`frontHair` + `backHair`) recortado e guardado separado ao lado esquerdo no ar (`parkHairAside`).
 *  4º Passo: Manequim central repintado e soldado automaticamente a partir da pintura:
 *            - Crânio careca e rosto com aberturas funcionais (cavidades oculares e fenda oral).
 *            - Pescoço 100% soldado ao queixo/crânio e ombros.
 *            - Busto 3D simétrico dos dois lados, cintura natural, quadril largo (`x ∈ [463.5..736.5]`) cobrindo 100% do shorts,
 *              coxas soldadas sem linha de corte horizontal, e mãos com os 5 dedos separados.
 */

import {
  RAW_GENSHIN_VECTOR_PASSES,
  type VectorPassRole,
} from './genshin2dVectorData';
import {
  PARKED_CLOTHES_OFFSET_2D,
  PARKED_HAIR_OFFSET_2D,
  PARKED_SIDE_HAIR_OFFSET_2D,
  buildPaintedHeadContourAndFunctionalHoles,
  buildUnifiedWeldedBodySilhouetteLoop,
  type Pt2,
} from './genshinCurvedFlowFront3D';
import type { GenshinCharacterVariant } from './genshinCharacterSpec';

export const GENSHIN_2D_WIDTH = 1200;
export const GENSHIN_2D_TURNAROUND_WIDTH = 3000;
export const GENSHIN_2D_HEIGHT = 1600;

export type Genshin2DViewMode = 'painted' | 'lineless' | 'lineart' | 'celFlat';
export type Genshin2DCameraAngle = 'turnaround' | 'front' | 'side' | 'back';
export type VectorViewId = Exclude<Genshin2DCameraAngle, 'turnaround'>;

export type Genshin2DLayerId =
  | 'bgShadow'
  | 'backHair'
  | 'bodySkin'
  | 'shorts'
  | 'cropTop'
  | 'headFace'
  | 'eyes'
  | 'frontHair';

export interface Genshin2DLayerMeta {
  id: Genshin2DLayerId;
  label: string;
}

export const GENSHIN_2D_LAYERS: Genshin2DLayerMeta[] = [
  { id: 'bgShadow', label: 'Sombra Chão' },
  { id: 'backHair', label: 'Cabelo Trás' },
  { id: 'bodySkin', label: 'Corpo Contínuo' },
  { id: 'shorts', label: 'Shorts Jeans' },
  { id: 'cropTop', label: 'Crop Azul' },
  { id: 'headFace', label: 'Rosto & Crânio' },
  { id: 'eyes', label: 'Olhos Genshin' },
  { id: 'frontHair', label: 'Cabelo Frente' },
];

export interface Genshin2DPaintOptions {
  characterVariant?: GenshinCharacterVariant;
  viewMode: Genshin2DViewMode;
  cameraAngle?: Genshin2DCameraAngle;
  darkBg: boolean;
  showGuides: boolean;
  visibleLayers: Record<Genshin2DLayerId, boolean>;
  showRefBackdrop?: boolean;
  referenceImage?: HTMLImageElement | null;
  referenceImages?: Partial<Record<VectorViewId, HTMLImageElement | null>>;
  parkClothesAside?: boolean;
  parkHairAside?: boolean;
  showFaceLandmarker?: boolean;
}

export const DEFAULT_GENSHIN_2D_LAYERS: Record<Genshin2DLayerId, boolean> = {
  bgShadow: true,
  backHair: true,
  bodySkin: true,
  shorts: true,
  cropTop: true,
  headFace: true,
  eyes: true,
  frontHair: true,
};

interface DecodedLoop {
  coords: Float32Array;
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface DecodedVectorPass {
  view: VectorViewId;
  layer: Genshin2DLayerId;
  color: string;
  role: VectorPassRole;
  loops: DecodedLoop[];
}

let _cachedPassesByView: Record<VectorViewId, DecodedVectorPass[]> | null = null;
let _cachedUnifiedBodyDecodedLoop: DecodedLoop | null = null;

function buildDecodedLoop(coords: Float32Array): DecodedLoop {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < coords.length; i += 2) {
    const x = coords[i];
    const y = coords[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return {
    coords,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    minX,
    maxX,
    minY,
    maxY,
  };
}

function getUnifiedBodyDecodedLoop(): DecodedLoop {
  if (!_cachedUnifiedBodyDecodedLoop) {
    const pts = buildUnifiedWeldedBodySilhouetteLoop();
    const coords = new Float32Array(pts.length * 2);
    for (let i = 0; i < pts.length; i++) {
      coords[i * 2] = pts[i].x;
      coords[i * 2 + 1] = pts[i].y;
    }
    _cachedUnifiedBodyDecodedLoop = buildDecodedLoop(coords);
  }
  return _cachedUnifiedBodyDecodedLoop;
}

function getDecodedPassesForView(viewId: VectorViewId): DecodedVectorPass[] {
  if (!_cachedPassesByView) {
    _cachedPassesByView = {
      front: [],
      side: [],
      back: [],
    };
    for (const raw of RAW_GENSHIN_VECTOR_PASSES) {
      const v: VectorViewId = raw.view ?? 'front';
      const loopStrs = raw.data.split(';');
      const loops: DecodedLoop[] = [];
      for (let s = 0; s < loopStrs.length; s++) {
        const str = loopStrs[s];
        if (!str) continue;
        const parts = str.split(',');
        const count = parts.length;
        if (count < 6) continue;
        const coords = new Float32Array(count);
        let x = parseInt(parts[0], 10);
        let y = parseInt(parts[1], 10);
        coords[0] = x * 0.5;
        coords[1] = y * 0.5;
        for (let i = 2; i < count; i += 2) {
          x += parseInt(parts[i], 10);
          y += parseInt(parts[i + 1], 10);
          coords[i] = x * 0.5;
          coords[i + 1] = y * 0.5;
        }
        loops.push(buildDecodedLoop(coords));
      }

      if (v === 'front') {
        if (
          raw.layer === 'headFace' ||
          raw.layer === 'frontHair' ||
          raw.layer === 'backHair'
        ) {
          const centerLoops: DecodedLoop[] = [];
          const armLoops: DecodedLoop[] = [];
          for (let l = 0; l < loops.length; l++) {
            const lp = loops[l];
            if (lp.cx < 460 || lp.cx > 740) {
              armLoops.push(lp);
            } else {
              centerLoops.push(lp);
            }
          }
          // Ignora os loops `base` de braço que vieram de `frontHair`/`backHair`/`headFace`
          // pois a silhueta unificada de `bodySkin:base` já solda os braços e os 5 dedos separados
          if (armLoops.length > 0 && raw.role !== 'base') {
            _cachedPassesByView.front.push({
              view: 'front',
              layer: 'bodySkin',
              color: raw.color,
              role: raw.role,
              loops: armLoops,
            });
          }
          if (centerLoops.length > 0) {
            _cachedPassesByView.front.push({
              view: 'front',
              layer: raw.layer,
              color: raw.color,
              role: raw.role,
              loops: centerLoops,
            });
          }
          continue;
        }
      } else if (v === 'side' && (raw.layer === 'frontHair' || raw.layer === 'backHair')) {
        // Na vista lateral (90°), separa o cabelo roxo lateral (`maxX <= 740`) dos traços do braço erguido (`maxX > 740`)
        const sideHairLoops: DecodedLoop[] = [];
        const raisedArmLoops: DecodedLoop[] = [];
        for (let l = 0; l < loops.length; l++) {
          const lp = loops[l];
          if (lp.maxX <= 740) {
            sideHairLoops.push(lp);
          } else {
            raisedArmLoops.push(lp);
          }
        }
        if (raisedArmLoops.length > 0 && raw.role !== 'base') {
          _cachedPassesByView.side.push({
            view: 'side',
            layer: 'bodySkin',
            color: raw.color,
            role: raw.role,
            loops: raisedArmLoops,
          });
        }
        if (sideHairLoops.length > 0) {
          _cachedPassesByView.side.push({
            view: 'side',
            layer: raw.layer,
            color: raw.color,
            role: raw.role,
            loops: sideHairLoops,
          });
        }
        continue;
      } else if (v === 'back' && (raw.layer === 'frontHair' || raw.layer === 'backHair')) {
        // Nas costas (180°), separa o cabelo central (`cx ∈ [460..740]`) dos braços erguidos
        const backHairLoops: DecodedLoop[] = [];
        const armLoops: DecodedLoop[] = [];
        for (let l = 0; l < loops.length; l++) {
          const lp = loops[l];
          if (lp.cx >= 460 && lp.cx <= 740) {
            backHairLoops.push(lp);
          } else {
            armLoops.push(lp);
          }
        }
        if (armLoops.length > 0 && raw.role !== 'base') {
          _cachedPassesByView.back.push({
            view: 'back',
            layer: 'bodySkin',
            color: raw.color,
            role: raw.role,
            loops: armLoops,
          });
        }
        if (backHairLoops.length > 0) {
          _cachedPassesByView.back.push({
            view: 'back',
            layer: raw.layer,
            color: raw.color,
            role: raw.role,
            loops: backHairLoops,
          });
        }
        continue;
      }

      _cachedPassesByView[v].push({
        view: v,
        layer: raw.layer,
        color: raw.color,
        role: raw.role,
        loops,
      });
    }
  }
  return _cachedPassesByView[viewId];
}

function traceVectorLoops(ctx: CanvasRenderingContext2D, loops: DecodedLoop[]): void {
  ctx.beginPath();
  for (let l = 0; l < loops.length; l++) {
    const pts = loops[l].coords;
    const len = pts.length;
    if (len < 6) continue;

    if (len >= 12) {
      const lastX = pts[len - 2];
      const lastY = pts[len - 1];
      const firstX = pts[0];
      const firstY = pts[1];
      ctx.moveTo((lastX + firstX) * 0.5, (lastY + firstY) * 0.5);

      for (let i = 0; i < len; i += 2) {
        const currX = pts[i];
        const currY = pts[i + 1];
        const nextIdx = i + 2 < len ? i + 2 : 0;
        const nextX = pts[nextIdx];
        const nextY = pts[nextIdx + 1];
        ctx.quadraticCurveTo(currX, currY, (currX + nextX) * 0.5, (currY + nextY) * 0.5);
      }
      ctx.closePath();
    } else {
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < len; i += 2) {
        ctx.lineTo(pts[i], pts[i + 1]);
      }
      ctx.closePath();
    }
  }
}

function tracePt2Loop(ctx: CanvasRenderingContext2D, pts: Pt2[]): void {
  if (pts.length < 3) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function paintCanvasPaperBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: Genshin2DPaintOptions
): void {
  const isLine = opts.viewMode === 'lineart';
  if (isLine) {
    ctx.fillStyle = opts.darkBg ? '#0f172a' : '#f5f2ec';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (opts.darkBg) {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 110, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
    bg.addColorStop(0, '#19263e');
    bg.addColorStop(1, '#0b111e');
    ctx.fillStyle = bg;
  } else {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 130, w * 0.5, h * 0.5, Math.max(w, h) * 0.68);
    bg.addColorStop(0, '#f5f4ef');
    bg.addColorStop(1, '#ece9e1');
    ctx.fillStyle = bg;
  }
  ctx.fillRect(0, 0, w, h);
}

function paintGroundContactShadowForView(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  opts: Genshin2DPaintOptions
): void {
  if (opts.viewMode === 'lineart' || !opts.visibleLayers.bgShadow) return;

  ctx.save();
  const mainRx = viewId === 'side' ? 110 : 136;
  const mainCx = viewId === 'side' ? 585 : 600;
  const mainG = ctx.createRadialGradient(mainCx, 1525, 8, mainCx, 1525, mainRx);
  mainG.addColorStop(0, opts.darkBg ? 'rgba(2, 6, 14, 0.52)' : 'rgba(92, 80, 70, 0.16)');
  mainG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mainG;
  ctx.beginPath();
  ctx.ellipse(mainCx, 1525, mainRx, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 4º Passo — Rosto e Crânio Careca pintados com Aberturas Funcionais Automáticas
 * (Cavidades Oculares + Fenda Oral) sem depender de Landmarker fixo.
 */
function paintAutomaticCraniumAndFace2D(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  opts: Genshin2DPaintOptions
): void {
  const mode = opts.viewMode;
  const isLine = mode === 'lineart';
  const paperFill = opts.darkBg ? '#0f172a' : '#f5f2ec';
  const lineInk = isLine ? (opts.darkBg ? '#e2e8f0' : '#261a20') : '#261a20';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (viewId === 'front') {
    const {
      outerHeadContour,
      leftEyeSocketHole,
      rightEyeSocketHole,
      mouthSlitHole,
    } = buildPaintedHeadContourAndFunctionalHoles();

    // 1. Pinta o fundo das cavidades oculares e da cavidade oral
    if (!isLine) {
      ctx.fillStyle = '#f7d5c1';
      ctx.beginPath();
      tracePt2Loop(ctx, leftEyeSocketHole);
      tracePt2Loop(ctx, rightEyeSocketHole);
      ctx.fill();

      ctx.fillStyle = '#5a1e24';
      ctx.beginPath();
      tracePt2Loop(ctx, mouthSlitHole);
      ctx.fill();
    }

    // 2. Pinta a pele do crânio e rosto recortando as 3 aberturas funcionais via evenodd
    ctx.fillStyle = isLine ? paperFill : '#fde2cf';
    ctx.beginPath();
    tracePt2Loop(ctx, outerHeadContour);
    tracePt2Loop(ctx, leftEyeSocketHole);
    tracePt2Loop(ctx, rightEyeSocketHole);
    tracePt2Loop(ctx, mouthSlitHole);
    ctx.fill('evenodd');

    // 3. Sombreamento da calota craniana e blush suave nas bochechas
    if (!isLine && mode !== 'celFlat') {
      ctx.fillStyle = '#f6d0ba';
      ctx.beginPath();
      ctx.moveTo(527, 270);
      ctx.bezierCurveTo(523, 212, 552, 165, 600, 165);
      ctx.bezierCurveTo(648, 165, 677, 212, 673, 270);
      ctx.quadraticCurveTo(656, 224, 600, 218);
      ctx.quadraticCurveTo(544, 224, 527, 270);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(248, 197, 180, 0.72)';
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(600 + s * 39, 314, 14, 7.5, -s * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Contorno externo da calota craniana e mandíbula em V
    if (mode !== 'lineless') {
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      tracePt2Loop(ctx, outerHeadContour);
      ctx.stroke();
    }

    // 5. Sobrancelhas reconstruídas
    if (mode !== 'celFlat') {
      ctx.strokeStyle = isLine ? lineInk : '#2c2238';
      ctx.lineWidth = 2.4;
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(600 + s * 22, 266);
        ctx.quadraticCurveTo(600 + s * 42, 259, 600 + s * 59, 267);
        ctx.stroke();
      }
    }

    // 6. Nariz e Lábios frontais
    if (!isLine && mode !== 'celFlat') {
      ctx.fillStyle = '#e3a88f';
      ctx.beginPath();
      ctx.moveTo(600.2, 312.2);
      ctx.lineTo(604.4, 319.2);
      ctx.lineTo(599.5, 320.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 250, 245, 0.78)';
      ctx.beginPath();
      ctx.ellipse(598.6, 313.5, 1.3, 4.2, -0.05, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mode !== 'celFlat') {
      const strokeMain = isLine ? lineInk : mode === 'lineless' ? '#6e3f37' : '#341d1a';
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(599.5, 311.8);
      ctx.quadraticCurveTo(597.8, 317.8, 598.7, 319.6);
      ctx.lineTo(601.1, 320.4);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(588.5, 339.0);
      ctx.quadraticCurveTo(594.2, 338.4, 600.0, 338.5);
      ctx.quadraticCurveTo(605.8, 338.4, 611.5, 339.0);
      ctx.stroke();
    }
  } else if (viewId === 'side') {
    // Crânio oval lateral repintado sob o cabelo lateral recortado + orelha anime lateral
    const baseSkin = isLine ? paperFill : '#fde2cf';
    ctx.fillStyle = baseSkin;
    ctx.beginPath();
    ctx.moveTo(522, 302);
    ctx.bezierCurveTo(516, 256, 524, 210, 554, 178);
    ctx.bezierCurveTo(586, 158, 646, 162, 670, 200);
    ctx.bezierCurveTo(686, 232, 678, 286, 650, 322);
    ctx.quadraticCurveTo(632, 344, 622, 366);
    ctx.lineTo(574, 366);
    ctx.lineTo(534, 361);
    ctx.closePath();
    ctx.fill();

    if (!isLine && mode !== 'celFlat') {
      // Sombreamento occipital e nuca do crânio lateral
      ctx.fillStyle = '#f6d0ba';
      ctx.beginPath();
      ctx.moveTo(604, 165);
      ctx.bezierCurveTo(648, 168, 676, 204, 675, 254);
      ctx.bezierCurveTo(674, 294, 652, 328, 624, 356);
      ctx.lineTo(608, 342);
      ctx.bezierCurveTo(634, 312, 648, 266, 640, 216);
      ctx.quadraticCurveTo(632, 184, 604, 165);
      ctx.closePath();
      ctx.fill();
    }

    if (mode !== 'lineless') {
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(525, 250);
      ctx.bezierCurveTo(526, 206, 554, 172, 598, 164);
      ctx.bezierCurveTo(646, 158, 678, 198, 676, 252);
      ctx.bezierCurveTo(674, 292, 650, 328, 624, 358);
      ctx.stroke();
    }

    // Orelha anime lateral esculpida
    ctx.fillStyle = isLine ? paperFill : '#f9d7c2';
    ctx.beginPath();
    ctx.moveTo(598, 296);
    ctx.bezierCurveTo(606, 286, 622, 294, 620, 314);
    ctx.bezierCurveTo(618, 330, 605, 338, 597, 330);
    ctx.closePath();
    ctx.fill();
    if (!isLine && mode !== 'celFlat') {
      ctx.fillStyle = '#e7b097';
      ctx.beginPath();
      ctx.ellipse(608, 313, 5.5, 10.5, 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mode !== 'lineless') {
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(598, 296);
      ctx.bezierCurveTo(606, 286, 622, 294, 620, 314);
      ctx.bezierCurveTo(618, 330, 605, 338, 597, 330);
      ctx.stroke();
    }
  } else if (viewId === 'back') {
    // Crânio posterior careca espelhado em X sob o cabelo de costas recortado + pontas das orelhas
    const baseSkin = isLine ? paperFill : '#fde2cf';
    ctx.fillStyle = baseSkin;
    ctx.beginPath();
    ctx.moveTo(572, 366);
    ctx.quadraticCurveTo(532, 328, 526, 266);
    ctx.bezierCurveTo(522, 206, 552, 165, 600, 165);
    ctx.bezierCurveTo(648, 165, 678, 206, 674, 266);
    ctx.quadraticCurveTo(668, 328, 628, 366);
    ctx.closePath();
    ctx.fill();

    if (!isLine && mode !== 'celFlat') {
      ctx.fillStyle = '#f6d0ba';
      ctx.beginPath();
      ctx.moveTo(536, 290);
      ctx.quadraticCurveTo(600, 322, 664, 290);
      ctx.quadraticCurveTo(652, 344, 626, 366);
      ctx.lineTo(574, 366);
      ctx.quadraticCurveTo(548, 344, 536, 290);
      ctx.closePath();
      ctx.fill();
    }

    for (const s of [-1, 1] as const) {
      ctx.fillStyle = isLine ? paperFill : '#f9d7c2';
      ctx.beginPath();
      ctx.ellipse(600 + s * 74, 310, 8.5, 16, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      if (mode !== 'lineless') {
        ctx.strokeStyle = lineInk;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }

    if (mode !== 'lineless') {
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(572, 366);
      ctx.quadraticCurveTo(532, 328, 526, 266);
      ctx.bezierCurveTo(522, 206, 552, 165, 600, 165);
      ctx.bezierCurveTo(648, 165, 678, 206, 674, 266);
      ctx.quadraticCurveTo(668, 328, 628, 366);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Desenha o overlay opcional das Aberturas Funcionais Automáticas (Órbitas Oculares + Fenda Oral).
 */
function paintFunctionalCutoutsOverlay2D(ctx: CanvasRenderingContext2D): void {
  const {
    outerHeadContour,
    leftEyeSocketHole,
    rightEyeSocketHole,
    mouthSlitHole,
  } = buildPaintedHeadContourAndFunctionalHoles();

  ctx.save();
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.85)';
  ctx.lineWidth = 1.4;

  const loops = [outerHeadContour, leftEyeSocketHole, rightEyeSocketHole, mouthSlitHole];
  for (let i = 0; i < loops.length; i++) {
    ctx.beginPath();
    tracePt2Loop(ctx, loops[i]);
    ctx.stroke();
    ctx.fillStyle = i === 0 ? '#38bdf8' : i === 3 ? '#f43f5e' : '#f59e0b';
    for (let k = 0; k < loops[i].length; k++) {
      ctx.beginPath();
      ctx.arc(loops[i][k].x, loops[i][k].y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Repintura anatômica 100% simétrica do Pescoço soldado, Busto 3D dos dois lados,
 * Cintura, Quadril Largo (`x ∈ [463.5..736.5]`) e Virilha/Coxas do manequim central.
 */
function paintRepaintedBareTorsoMannequin2D(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  opts: Genshin2DPaintOptions
): void {
  if (viewId !== 'front') return;

  const mode = opts.viewMode;
  const isLine = mode === 'lineart';
  const lineInk = isLine ? (opts.darkBg ? '#e2e8f0' : '#261a20') : '#261a20';
  const softShade = '#f6d0ba';
  const castShade = '#e7b097';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (!isLine && mode !== 'celFlat') {
    // Sombra do queixo sobre o pescoço soldado
    ctx.fillStyle = castShade;
    ctx.beginPath();
    ctx.moveTo(576, 358);
    ctx.quadraticCurveTo(600, 372, 624, 358);
    ctx.lineTo(625, 378);
    ctx.quadraticCurveTo(600, 388, 575, 378);
    ctx.closePath();
    ctx.fill();

    for (const s of [-1, 1] as const) {
      // Sombreamento lateral contínuo do tórax, cintura e quadril largo real
      ctx.fillStyle = softShade;
      ctx.beginPath();
      ctx.moveTo(600 + s * 88, 470);
      ctx.bezierCurveTo(600 + s * 98, 510, 600 + s * 88, 550, 600 + s * 79, 596);
      ctx.quadraticCurveTo(600 + s * 77, 642, 600 + s * 98, 700);
      ctx.bezierCurveTo(600 + s * 121, 750, 600 + s * 134, 804, 600 + s * 135, 864);
      ctx.lineTo(600 + s * 116, 864);
      ctx.bezierCurveTo(600 + s * 116, 804, 600 + s * 105, 752, 600 + s * 84, 700);
      ctx.quadraticCurveTo(600 + s * 64, 642, 600 + s * 67, 596);
      ctx.bezierCurveTo(600 + s * 76, 550, 600 + s * 86, 512, 600 + s * 78, 470);
      ctx.closePath();
      ctx.fill();

      // Sombra submamária simétrica nas duas mamas
      ctx.fillStyle = castShade;
      ctx.beginPath();
      ctx.moveTo(600 + s * 89, 514);
      ctx.bezierCurveTo(600 + s * 77, 545, 600 + s * 43, 552, 600 + s * 10, 535);
      ctx.bezierCurveTo(600 + s * 39, 560, 600 + s * 75, 555, 600 + s * 87, 529);
      ctx.closePath();
      ctx.fill();

      // Brilho suave no volume superior de cada mama
      ctx.fillStyle = '#fff3ea';
      ctx.beginPath();
      ctx.ellipse(600 + s * 46, 494, 21, 12, -s * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Umbigo e sombra da virilha
    ctx.fillStyle = '#d99b82';
    ctx.beginPath();
    ctx.ellipse(600, 672, 2.3, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = castShade;
    ctx.beginPath();
    ctx.moveTo(568, 810);
    ctx.quadraticCurveTo(600, 852, 632, 810);
    ctx.quadraticCurveTo(600, 864, 568, 810);
    ctx.closePath();
    ctx.fill();
  }

  if (mode !== 'celFlat') {
    ctx.strokeStyle = mode === 'lineless' ? '#b87d68' : lineInk;
    ctx.lineWidth = 1.9;
    for (const s of [-1, 1] as const) {
      // Clavícula
      ctx.beginPath();
      ctx.moveTo(600 + s * 14, 418);
      ctx.quadraticCurveTo(600 + s * 42, 412, 600 + s * 70, 405);
      ctx.stroke();

      // Arco submamário simétrico
      ctx.beginPath();
      ctx.moveTo(600 + s * 88, 516);
      ctx.bezierCurveTo(600 + s * 76, 544, 600 + s * 42, 550, 600 + s * 11, 536);
      ctx.stroke();

      // Dobra inguinal
      ctx.beginPath();
      ctx.moveTo(600 + s * 56, 782);
      ctx.quadraticCurveTo(600 + s * 28, 824, 600 + s * 8, 850);
      ctx.stroke();
    }

    if (mode !== 'lineless') {
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 2.0;
      for (const s of [-1, 1] as const) {
        // Contorno do pescoço soldado
        ctx.beginPath();
        ctx.moveTo(600 + s * 24.5, 356);
        ctx.quadraticCurveTo(600 + s * 25.5, 376, 600 + s * 31, 389);
        ctx.quadraticCurveTo(600 + s * 44, 398, 600 + s * 65, 402);
        ctx.stroke();

        // Contorno lateral do tronco, cintura e quadril largo soldado na coxa
        ctx.beginPath();
        ctx.moveTo(600 + s * 98, 512);
        ctx.bezierCurveTo(600 + s * 94, 548, 600 + s * 84, 588, 600 + s * 77, 642);
        ctx.quadraticCurveTo(600 + s * 84, 676, 600 + s * 102, 710);
        ctx.bezierCurveTo(600 + s * 123, 754, 600 + s * 135, 804, 600 + s * 136.5, 845);
        ctx.lineTo(600 + s * 131.5, 876);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function filterOutGarmentCutoutLoops2D(
  role: VectorPassRole,
  loops: DecodedLoop[]
): DecodedLoop[] {
  if (role === 'base') return loops;
  return loops.filter((lp) => {
    const inNeckFragmentZone =
      role === 'outerLine' && lp.minX > 512 && lp.maxX < 688 && lp.minY >= 340 && lp.maxY <= 406;
    const inCropTopZone =
      lp.minX > 480 && lp.maxX < 720 && lp.minY > 395 && lp.maxY < 722;
    const inShortsCutoutZone =
      lp.minX > 460 && lp.maxX < 740 && lp.minY >= 715 && lp.maxY < 902;
    const inOldWebbedFingersZone =
      lp.maxY < 292 && (lp.maxX < 205 || lp.minX > 995);
    return (
      !inNeckFragmentZone &&
      !inCropTopZone &&
      !inShortsCutoutZone &&
      !inOldWebbedFingersZone
    );
  });
}

function map2DPassColorForVariant(
  hex: string,
  _role: VectorPassRole,
  _layerId: Genshin2DLayerId,
  _variant?: GenshinCharacterVariant
): string {
  return hex;
}

function paintLayerVectorPasses(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  layerId: Genshin2DLayerId,
  passes: DecodedVectorPass[],
  opts: Genshin2DPaintOptions
): void {
  const mode = opts.viewMode;
  const paperFill = opts.darkBg ? '#0f172a' : '#f5f2ec';
  const lineInk = opts.darkBg ? '#e2e8f0' : '#261a20';

  const isClothes = layerId === 'cropTop' || layerId === 'shorts';
  const isHair = layerId === 'frontHair' || layerId === 'backHair';
  const parkClothes = Boolean(opts.parkClothesAside);
  const parkHair = Boolean(opts.parkHairAside);

  ctx.save();

  // 2º e 3º Passos: Desloca a Roupa (para a direita no ar) e o Cabelo (Frente, Lado e Costas no ar)
  if (isClothes && parkClothes) {
    ctx.translate(PARKED_CLOTHES_OFFSET_2D.dx, PARKED_CLOTHES_OFFSET_2D.dy);
  } else if (isHair && parkHair) {
    if (viewId === 'side') {
      ctx.translate(PARKED_SIDE_HAIR_OFFSET_2D.dx, PARKED_SIDE_HAIR_OFFSET_2D.dy);
    } else {
      ctx.translate(PARKED_HAIR_OFFSET_2D.dx, PARKED_HAIR_OFFSET_2D.dy);
    }
  }

  // No manequim central frontal, pinta o Rosto e Crânio com Aberturas Funcionais Automáticas
  if (layerId === 'headFace' && viewId === 'front') {
    paintAutomaticCraniumAndFace2D(ctx, viewId, opts);
    if (opts.showFaceLandmarker) {
      paintFunctionalCutoutsOverlay2D(ctx);
    }
    ctx.restore();
    return;
  }

  // Na vista lateral e de costas, quando o cabelo está recortado ao lado, repinta o crânio careca por baixo
  if (layerId === 'headFace' && parkHair && (viewId === 'side' || viewId === 'back')) {
    paintAutomaticCraniumAndFace2D(ctx, viewId, opts);
    if (viewId === 'back') {
      ctx.restore();
      return;
    }
  }

  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    if (pass.layer !== layerId) continue;

    // Na vista frontal de `bodySkin:base`, usa a Silhueta Unificada e Soldada (pescoço + 5 dedos + quadril largo + pernas)
    const loops =
      layerId === 'bodySkin' && viewId === 'front'
        ? pass.role === 'base'
          ? [getUnifiedBodyDecodedLoop()]
          : filterOutGarmentCutoutLoops2D(pass.role, pass.loops)
        : pass.loops;
    if (loops.length === 0) continue;

    const passColor = map2DPassColorForVariant(
      pass.color,
      pass.role,
      layerId,
      opts.characterVariant
    );

    if (mode === 'painted') {
      ctx.fillStyle = passColor;
      traceVectorLoops(ctx, loops);
      ctx.fill('evenodd');
    } else if (mode === 'lineless') {
      if (pass.role === 'outerLine') continue;
      ctx.fillStyle = passColor;
      traceVectorLoops(ctx, loops);
      ctx.fill('evenodd');
    } else if (mode === 'celFlat') {
      const isEyeCore =
        layerId === 'eyes' &&
        (pass.color === '#d88c27' || pass.color === '#21161e' || pass.color === '#ffffff');
      if (pass.role !== 'base' && !isEyeCore) continue;
      ctx.fillStyle = passColor;
      traceVectorLoops(ctx, loops);
      ctx.fill('evenodd');
    } else if (mode === 'lineart') {
      if (pass.role === 'base') {
        if (layerId !== 'eyes') {
          ctx.fillStyle = paperFill;
          traceVectorLoops(ctx, loops);
          ctx.fill('evenodd');
        }
      } else if (pass.role === 'innerLine' || pass.role === 'outerLine') {
        ctx.fillStyle = lineInk;
        traceVectorLoops(ctx, loops);
        ctx.fill('evenodd');
      }
    }
  }

  // 4º Passo: Repinta o sombreamento e os traços simétricos do tronco/busto/cintura/quadril largo
  if (layerId === 'bodySkin' && viewId === 'front') {
    paintRepaintedBareTorsoMannequin2D(ctx, viewId, opts);
  }

  ctx.restore();
}

const LAYER_ORDER: Genshin2DLayerId[] = [
  'backHair',
  'bodySkin',
  'shorts',
  'cropTop',
  'headFace',
  'eyes',
  'frontHair',
];

function paintParkedCutoutBadges2D(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  opts: Genshin2DPaintOptions
): void {
  ctx.save();
  ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  const badgeColor = opts.darkBg ? 'rgba(125, 211, 252, 0.85)' : 'rgba(3, 105, 161, 0.85)';
  ctx.fillStyle = badgeColor;

  if (opts.parkHairAside && (opts.visibleLayers.frontHair || opts.visibleLayers.backHair)) {
    if (viewId === 'side') {
      ctx.fillText(
        '3. CABELO LATERAL RECORTADO',
        600 + PARKED_SIDE_HAIR_OFFSET_2D.dx,
        332
      );
    } else {
      ctx.fillText('3. CABELO RECORTADO (NO AR)', 600 + PARKED_HAIR_OFFSET_2D.dx, 445);
    }
  }
  if (opts.parkClothesAside && (opts.visibleLayers.cropTop || opts.visibleLayers.shorts)) {
    ctx.fillText('2. ROUPA RECORTADA (NO AR)', 600 + PARKED_CLOTHES_OFFSET_2D.dx, 430);
  }
  ctx.restore();
}

function paintSingleCharacterView(
  ctx: CanvasRenderingContext2D,
  viewId: VectorViewId,
  offsetX: number,
  opts: Genshin2DPaintOptions
): void {
  ctx.save();
  if (offsetX !== 0) {
    ctx.translate(offsetX, 0);
  }

  // 1º PASSO: Coloca a Imagem de Referência correspondente (Frente, Lateral ou Costas) no Fundo no Centro
  const refImg =
    opts.referenceImages?.[viewId] ?? (viewId === 'front' ? opts.referenceImage : null);
  if (opts.showRefBackdrop && refImg) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.drawImage(refImg, 0, 0, GENSHIN_2D_WIDTH, GENSHIN_2D_HEIGHT);
    ctx.restore();
  }

  paintGroundContactShadowForView(ctx, viewId, opts);

  const passes = getDecodedPassesForView(viewId);
  for (let i = 0; i < LAYER_ORDER.length; i++) {
    const layerId = LAYER_ORDER[i];
    if (opts.visibleLayers[layerId]) {
      paintLayerVectorPasses(ctx, viewId, layerId, passes, opts);
    }
  }

  paintParkedCutoutBadges2D(ctx, viewId, opts);

  ctx.restore();
}

const TURNAROUND_COLUMNS: Array<{
  view: VectorViewId;
  offsetX: number;
  centerX: number;
  title: string;
}> = [
  { view: 'front', offsetX: -40, centerX: 560, title: 'FRENTE · 0°' },
  { view: 'side', offsetX: 900, centerX: 1500, title: 'LATERAL · 90°' },
  { view: 'back', offsetX: 1840, centerX: 2440, title: 'COSTAS · 180°' },
];

function paintTurnaroundColumnLabels(
  ctx: CanvasRenderingContext2D,
  opts: Genshin2DPaintOptions
): void {
  ctx.save();
  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelColor = opts.darkBg ? 'rgba(226, 232, 240, 0.72)' : 'rgba(51, 65, 85, 0.68)';

  for (const col of TURNAROUND_COLUMNS) {
    ctx.fillStyle = labelColor;
    ctx.fillText(col.title, col.centerX, 62);
  }
  ctx.restore();
}

function paintGuidesOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  cameraAngle: Genshin2DCameraAngle
): void {
  ctx.save();
  const marks: Array<[number, string]> = [
    [165, 'Coroa Crânio'],
    [290, 'Cavidades Olhos'],
    [339, 'Fenda Boca'],
    [368, 'Queixo Soldado'],
    [402, 'Ombros'],
    [504, 'Busto 3D Simétrico'],
    [642, 'Cintura'],
    [838, 'Quadril Largo'],
    [1105, 'Joelhos'],
    [1535, 'Sola'],
  ];
  ctx.font = '600 14px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.28)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([6, 6]);

  if (cameraAngle !== 'turnaround') {
    ctx.beginPath();
    ctx.moveTo(600, 95);
    ctx.lineTo(600, 1555);
    ctx.stroke();
  }

  for (const [y, label] of marks) {
    ctx.beginPath();
    ctx.moveTo(118, y);
    ctx.lineTo(w - 50, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(14, 116, 144, 0.90)';
    ctx.fillText(label, 24, y);
  }
  ctx.restore();
}

export function getGenshin2DCanvasDimensions(
  cameraAngle: Genshin2DCameraAngle = 'turnaround'
): { width: number; height: number } {
  return {
    width: cameraAngle === 'turnaround' ? GENSHIN_2D_TURNAROUND_WIDTH : GENSHIN_2D_WIDTH,
    height: GENSHIN_2D_HEIGHT,
  };
}

export function renderGenshin2DPainting(
  canvas: HTMLCanvasElement,
  opts: Genshin2DPaintOptions
): void {
  const cameraAngle: Genshin2DCameraAngle = opts.cameraAngle ?? 'front';
  const { width: W, height: H } = getGenshin2DCanvasDimensions(cameraAngle);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  paintCanvasPaperBackground(ctx, W, H, opts);

  if (cameraAngle === 'turnaround') {
    for (let i = 0; i < TURNAROUND_COLUMNS.length; i++) {
      const col = TURNAROUND_COLUMNS[i];
      paintSingleCharacterView(ctx, col.view, col.offsetX, opts);
    }
    paintTurnaroundColumnLabels(ctx, opts);
  } else {
    paintSingleCharacterView(ctx, cameraAngle, 0, opts);
  }

  if (opts.showGuides) {
    paintGuidesOverlay(ctx, W, cameraAngle);
  }
}
