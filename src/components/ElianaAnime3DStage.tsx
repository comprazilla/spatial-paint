import React, { useEffect, useRef, useState } from 'react';
import {
  ELIANA_FACE_150_CHAINS,
  ELIANA_FACE_WIREFRAME_TRIANGLES,
  ELIANA_PENCIL_STROKES,
  ELIANA_SHEET_H,
  ELIANA_V3_LANDMARKS,
  type ElianaLandmarkFilter,
  type ElianaPencilStroke,
} from '../engine/elianaV3Landmarker';
import type {
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export type ElianaTracingPanel =
  | 'pose1_front'
  | 'face_zoom'
  | 'pose2_side'
  | 'pose3_back'
  | 'expr_happy'
  | 'expr_serious'
  | 'royal_wardrobe';

export interface ElianaAnime3DStageProps {
  darkBg: boolean;
  styleMode?: UnifiedStyleMode;
  lighting?: UnifiedLightingState;
  rig?: UnifiedRigState;
  showHair?: boolean;
  showOutfit?: boolean;
  showWireframe?: boolean;
  autoRotate?: boolean;
  landmarkFilter?: ElianaLandmarkFilter;
  tracingMode?: 'off' | 'behind' | 'overlay';
  tracingOpacity?: number;
  tracingPanel?: ElianaTracingPanel;
  pixelArtMode?: boolean;
  pixelResHeight?: number;
  showRefCard?: boolean;
  onCloseRefCard?: () => void;
  onTriangleCountChange?: (tris: number) => void;
  stageRef?: React.MutableRefObject<UnifiedStageHandle | null>;
}

const ELIANA_REF_URL = new URL(
  '../assets/images/eliana_master_datasheet_1796851694623.jpg',
  import.meta.url,
).href;

interface ViewViewport {
  cx: number;
  cy: number;
  spanW: number;
  spanH: number;
}

const VIEW_PRESETS: Record<'pose1_front' | 'face_zoom' | 'upper_body', ViewViewport> = {
  pose1_front: { cx: 206.0, cy: 382.0, spanW: 412.0, spanH: 695.0 },
  upper_body: { cx: 206.0, cy: 195.0, spanW: 390.0, spanH: 295.0 },
  face_zoom: { cx: 206.0, cy: 120.0, spanW: 126.0, spanH: 126.0 },
};

/**
 * Desenha o traço de lápis grafite sobre o Papel Vegetal seguindo exatamente os pontos sub-pixel
 * extraídos da Primeira Pose (zero linhas retas nos braços, zero atalhos).
 */
function drawGraphiteVectorStroke(
  ctx: CanvasRenderingContext2D,
  stroke: ElianaPencilStroke,
  toScreenX: (pxX: number) => number,
  toScreenY: (pxY: number) => number,
  scaleFactor: number,
) {
  const pts = stroke.points;
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const baseW = Math.max(1.0, Math.min(3.4, stroke.width * Math.sqrt(Math.max(0.8, scaleFactor * 0.85))));

  const graphiteRGB =
    stroke.grade === 'contour'
      ? '24, 21, 19'
      : stroke.grade === 'detail'
        ? '44, 40, 36'
        : '84, 78, 72';

  const traceExactPolyline = () => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const sx = toScreenX(pts[i][0]);
      const sy = toScreenY(pts[i][1]);
      if (i === 0) {
        ctx.moveTo(sx, sy);
      } else {
        ctx.lineTo(sx, sy);
      }
    }
    if (stroke.closed) {
      ctx.closePath();
    }
  };

  // Passo 1: Halo macio de grafite sobre o Papel Vegetal
  ctx.strokeStyle = `rgba(${graphiteRGB}, ${(stroke.opacity * 0.34).toFixed(3)})`;
  ctx.lineWidth = baseW * 1.65;
  traceExactPolyline();
  ctx.stroke();

  // Passo 2: Núcleo exato da ponta do lápis grafite
  ctx.strokeStyle = `rgba(${graphiteRGB}, ${stroke.opacity.toFixed(3)})`;
  ctx.lineWidth = baseW;
  traceExactPolyline();
  ctx.stroke();

  ctx.restore();
}

export const ElianaAnime3DStage: React.FC<ElianaAnime3DStageProps> = ({
  darkBg,
  showWireframe = true,
  showRefCard = true,
  tracingMode = 'behind',
  tracingOpacity = 0.56,
  tracingPanel = 'pose1_front',
  landmarkFilter = 'all',
  onTriangleCountChange,
  stageRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [refImage, setRefImage] = useState<HTMLImageElement | null>(null);

  const [activeSheetView, setActiveSheetView] = useState<
    'pose1_front' | 'upper_body' | 'face_zoom'
  >('pose1_front');
  const [showFaceLoupe, setShowFaceLoupe] = useState<boolean>(true);
  // Wireframe do Landmarker gerado no rosto LIGADO por padrão conforme pedido pelo usuário
  const [faceWireframeOn, setFaceWireframeOn] = useState<boolean>(true);

  const viewRef = useRef<ViewViewport>({ ...VIEW_PRESETS.pose1_front });
  const isDraggingRef = useRef(false);
  const lastMouseRef = useRef({ x: 0, y: 0 });
  const [renderTick, setRenderTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      setRefImage(img);
    };
    img.src = ELIANA_REF_URL;
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    onTriangleCountChange?.(ELIANA_FACE_WIREFRAME_TRIANGLES.length);
  }, [onTriangleCountChange]);

  const selectPresetView = (presetKey: 'pose1_front' | 'upper_body' | 'face_zoom') => {
    viewRef.current = { ...VIEW_PRESETS[presetKey] };
    setActiveSheetView(presetKey);
    setRenderTick((t) => t + 1);
  };

  useEffect(() => {
    if (tracingPanel === 'face_zoom' || tracingPanel === 'expr_happy') {
      selectPresetView('face_zoom');
    } else {
      selectPresetView('pose1_front');
    }
  }, [tracingPanel]);

  useEffect(() => {
    if (!stageRef) return;
    stageRef.current = {
      selectAngle: () => {
        selectPresetView('pose1_front');
      },
      selectFocus: (focus) => {
        if (focus === 'face') selectPresetView('face_zoom');
        else if (focus === 'hands') selectPresetView('upper_body');
        else selectPresetView('pose1_front');
      },
      zoomBy: (factor) => {
        viewRef.current.spanW = Math.max(60, Math.min(900, viewRef.current.spanW * factor));
        viewRef.current.spanH = Math.max(60, Math.min(900, viewRef.current.spanH * factor));
        setRenderTick((t) => t + 1);
      },
      resetCamera: () => {
        selectPresetView('pose1_front');
      },
      exportPng: () => {
        if (!canvasRef.current) return;
        const a = document.createElement('a');
        a.href = canvasRef.current.toDataURL('image/png');
        a.download = 'eliana-pose1-400pts-150rosto-wireframe.png';
        a.click();
      },
    };
    return () => {
      if (stageRef) stageRef.current = null;
    };
  }, [stageRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = parent.getBoundingClientRect();
    const cw = Math.max(320, Math.floor(rect.width));
    const ch = Math.max(240, Math.floor(rect.height));

    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Fundo da prancheta
    ctx.fillStyle = darkBg ? '#13161f' : '#e4dfd3';
    ctx.fillRect(0, 0, cw, ch);

    const vp = viewRef.current;
    const scaleX = (cw * 0.92) / vp.spanW;
    const scaleY = (ch * 0.88) / vp.spanH;
    const scale = Math.min(scaleX, scaleY);

    const toScreenX = (pxX: number) => cw * 0.5 + (pxX - vp.cx) * scale;
    const toScreenY = (pxY: number) => ch * 0.52 + (pxY - vp.cy) * scale;

    // Recorte exato da PRIMEIRA POSE na folha (pxX: 8..404, pxY: 0..768)
    const p1MinX = 8;
    const p1MaxX = 404;
    const sheetLeft = toScreenX(p1MinX);
    const sheetTop = toScreenY(0);
    const sheetRight = toScreenX(p1MaxX);
    const sheetBottom = toScreenY(ELIANA_SHEET_H);
    const sheetW = sheetRight - sheetLeft;
    const sheetH = sheetBottom - sheetTop;

    // Sombra e base da folha da Pose 1
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.26)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#f8f5ef';
    ctx.fillRect(sheetLeft, sheetTop, sheetW, sheetH);
    ctx.restore();

    // ============================================================================
    // CAMADA 1: REFERÊNCIA ATRÁS (SOMENTE A PRIMEIRA POSE — pxX: 8..404)
    // ============================================================================
    const showRefBehind = tracingMode !== 'off' || showRefCard;
    if (refImage && showRefBehind) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(sheetLeft, sheetTop, sheetW, sheetH);
      ctx.clip();
      ctx.drawImage(
        refImage,
        p1MinX,
        0,
        p1MaxX - p1MinX,
        ELIANA_SHEET_H,
        sheetLeft,
        sheetTop,
        sheetW,
        sheetH,
      );
      ctx.restore();
    }

    // ============================================================================
    // CAMADA 2: PAPEL VEGETAL POR CIMA DA PRIMEIRA POSE
    // ============================================================================
    const effectivePaperAlpha =
      tracingMode === 'off' ? 0.94 : Math.max(0.35, Math.min(0.9, tracingOpacity));

    ctx.save();
    ctx.fillStyle = `rgba(247, 243, 235, ${effectivePaperAlpha.toFixed(3)})`;
    ctx.fillRect(sheetLeft, sheetTop, sheetW, sheetH);
    ctx.strokeStyle = 'rgba(130, 118, 102, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sheetLeft, sheetTop, sheetW, sheetH);
    ctx.restore();

    // ============================================================================
    // CAMADA 3: CONTORNO A LÁPIS GRAFITE 1:1 SÓ NA PRIMEIRA POSE
    // ============================================================================
    for (const stroke of ELIANA_PENCIL_STROKES) {
      drawGraphiteVectorStroke(ctx, stroke, toScreenX, toScreenY, scale);
    }

    // ============================================================================
    // CAMADA 4: WIREFRAME TRIANGULADO DO LANDMARKER DO ROSTO (150 PTS) + 400 PONTOS NA POSE 1
    // ============================================================================
    const facePts = ELIANA_V3_LANDMARKS.landmarks.filter((pt) => pt.category === 'faceDense');
    const bodyPts = ELIANA_V3_LANDMARKS.landmarks.filter((pt) => pt.category === 'pose1');

    // 4A. Wireframe Delaunay Triangulado gerado nos 150 pontos do rosto (LIGADO por padrão)
    if (faceWireframeOn || showWireframe) {
      ctx.save();
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.62)';
      ctx.lineWidth = Math.max(0.75, Math.min(1.5, scale * 0.32));
      for (const [i0, i1, i2] of ELIANA_FACE_WIREFRAME_TRIANGLES) {
        const a = facePts[i0];
        const b = facePts[i1];
        const c = facePts[i2];
        if (!a || !b || !c) continue;
        ctx.beginPath();
        ctx.moveTo(toScreenX(a.pxX), toScreenY(a.pxY));
        ctx.lineTo(toScreenX(b.pxX), toScreenY(b.pxY));
        ctx.lineTo(toScreenX(c.pxX), toScreenY(c.pxY));
        ctx.closePath();
        ctx.stroke();
      }

      // Cadeias anatômicas principais do rosto (sobrancelhas, olhos, íris, nariz, sorriso, V-jaw)
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.88)';
      ctx.lineWidth = Math.max(1.0, Math.min(2.1, scale * 0.48));
      for (const chain of ELIANA_FACE_150_CHAINS) {
        ctx.beginPath();
        for (let i = 0; i < chain.length; i++) {
          const pt = facePts[chain[i]];
          if (!pt) continue;
          const sx = toScreenX(pt.pxX);
          const sy = toScreenY(pt.pxY);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4B. Pontos do Landmarker (150 no Rosto + 250 no Corpo = 400 pontos na Pose 1)
    if (landmarkFilter !== 'off') {
      const showFaceDots =
        landmarkFilter === 'all' || landmarkFilter === 'faceDense';
      const showBodyDots =
        landmarkFilter === 'all' || landmarkFilter === 'pose1';

      if (showBodyDots) {
        const bodyDotR = Math.max(1.7, Math.min(3.8, scale * 0.72));
        for (let i = 0; i < bodyPts.length; i++) {
          const pt = bodyPts[i];
          const sx = toScreenX(pt.pxX);
          const sy = toScreenY(pt.pxY);
          ctx.beginPath();
          ctx.arc(sx, sy, bodyDotR, 0, Math.PI * 2);
          ctx.fillStyle = '#0d9488';
          ctx.fill();
          ctx.lineWidth = Math.max(0.65, bodyDotR * 0.35);
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }

      if (showFaceDots) {
        const faceDotR = Math.max(1.6, Math.min(3.9, scale * 0.75));
        for (let i = 0; i < facePts.length; i++) {
          const pt = facePts[i];
          const sx = toScreenX(pt.pxX);
          const sy = toScreenY(pt.pxY);
          ctx.beginPath();
          ctx.arc(sx, sy, faceDotR, 0, Math.PI * 2);
          ctx.fillStyle = '#0284c7';
          ctx.fill();
          ctx.lineWidth = Math.max(0.65, faceDotR * 0.36);
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }
    }

    // ============================================================================
    // LUPA 4.2× DO ROSTO COM WIREFRAME TRIANGULADO (150 PTS) + LÁPIS SOBRE PAPEL VEGETAL
    // ============================================================================
    if (showFaceLoupe && activeSheetView !== 'face_zoom' && cw >= 620) {
      const loupeW = Math.min(285, Math.floor(cw * 0.28));
      const loupeH = loupeW;
      const loupeX = 14;
      const loupeY = ch - loupeH - 14;

      const fCx = 206.0;
      const fCy = 119.0;
      const fSpan = 114.0;
      const fScale = loupeW / fSpan;
      const fToX = (pxX: number) => loupeX + loupeW * 0.5 + (pxX - fCx) * fScale;
      const fToY = (pxY: number) => loupeY + loupeH * 0.5 + (pxY - fCy) * fScale;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#f8f5ef';
      ctx.fillRect(loupeX, loupeY, loupeW, loupeH);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(loupeX, loupeY, loupeW, loupeH);
      ctx.clip();

      if (refImage && showRefBehind) {
        ctx.drawImage(
          refImage,
          fCx - fSpan * 0.5,
          fCy - fSpan * 0.5,
          fSpan,
          fSpan,
          loupeX,
          loupeY,
          loupeW,
          loupeH,
        );
      }

      ctx.fillStyle = `rgba(247, 243, 235, ${effectivePaperAlpha.toFixed(3)})`;
      ctx.fillRect(loupeX, loupeY, loupeW, loupeH);

      for (const stroke of ELIANA_PENCIL_STROKES) {
        drawGraphiteVectorStroke(ctx, stroke, fToX, fToY, fScale);
      }

      // Wireframe Delaunay Triangulado do Rosto na Lupa
      if (faceWireframeOn || showWireframe) {
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.65)';
        ctx.lineWidth = 0.9;
        for (const [i0, i1, i2] of ELIANA_FACE_WIREFRAME_TRIANGLES) {
          const a = facePts[i0];
          const b = facePts[i1];
          const c = facePts[i2];
          if (!a || !b || !c) continue;
          ctx.beginPath();
          ctx.moveTo(fToX(a.pxX), fToY(a.pxY));
          ctx.lineTo(fToX(b.pxX), fToY(b.pxY));
          ctx.lineTo(fToX(c.pxX), fToY(c.pxY));
          ctx.closePath();
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(2, 132, 199, 0.92)';
        ctx.lineWidth = 1.25;
        for (const chain of ELIANA_FACE_150_CHAINS) {
          ctx.beginPath();
          for (let i = 0; i < chain.length; i++) {
            const pt = facePts[chain[i]];
            if (!pt) continue;
            const sx = fToX(pt.pxX);
            const sy = fToY(pt.pxY);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        }
      }

      // 150 pontos do rosto na lupa
      for (let i = 0; i < facePts.length; i++) {
        const pt = facePts[i];
        const sx = fToX(pt.pxX);
        const sy = fToY(pt.pxY);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = '#0284c7';
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(loupeX, loupeY, loupeW, 22);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `WIREFRAME ROSTO (${facePts.length} PTS / ${ELIANA_FACE_WIREFRAME_TRIANGLES.length} TRIS)`,
        loupeX + 8,
        loupeY + 14.5,
      );
      ctx.restore();

      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.strokeRect(loupeX, loupeY, loupeW, loupeH);
    }

    ctx.restore();
  }, [
    refImage,
    darkBg,
    showWireframe,
    showRefCard,
    tracingMode,
    tracingOpacity,
    landmarkFilter,
    activeSheetView,
    showFaceLoupe,
    faceWireframeOn,
    renderTick,
  ]);

  useEffect(() => {
    const onResize = () => setRenderTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !canvasRef.current) return;
    const dx = e.clientX - lastMouseRef.current.x;
    const dy = e.clientY - lastMouseRef.current.y;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };

    const rect = canvasRef.current.getBoundingClientRect();
    const vp = viewRef.current;
    const scale = Math.min((rect.width * 0.92) / vp.spanW, (rect.height * 0.88) / vp.spanH);

    vp.cx -= dx / Math.max(0.1, scale);
    vp.cy -= dy / Math.max(0.1, scale);
    setRenderTick((t) => t + 1);
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    const vp = viewRef.current;
    vp.spanW = Math.max(60, Math.min(900, vp.spanW * factor));
    vp.spanH = Math.max(60, Math.min(900, vp.spanH * factor));
    setRenderTick((t) => t + 1);
  };

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        className="w-full h-full block cursor-grab active:cursor-grabbing"
      />

      {/* Barra Flutuante da Pose 1 (400 Pontos: 150 Rosto + 250 Corpo + Wireframe Facial Ligado) */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700/60 bg-slate-900/85 backdrop-blur-md text-slate-100 shadow-lg">
        <span className="text-[11px] font-bold tracking-wide text-amber-300 mr-1">
          POSE 1: {ELIANA_V3_LANDMARKS.totalCount} PTS ({ELIANA_V3_LANDMARKS.counts.faceDense} ROSTO + {ELIANA_V3_LANDMARKS.counts.pose1} CORPO)
        </span>
        {(
          [
            { id: 'pose1_front' as const, label: 'Pose 1 Inteira (400 pts)' },
            { id: 'upper_body' as const, label: 'Zoom Tronco / Braços / Mãos' },
            { id: 'face_zoom' as const, label: 'Zoom Rosto (150 pts + Wireframe)' },
          ] as const
        ).map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => selectPresetView(btn.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
              activeSheetView === btn.id
                ? 'bg-sky-600 text-white border-sky-400'
                : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
          >
            {btn.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setFaceWireframeOn((v) => !v)}
          className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
            faceWireframeOn
              ? 'bg-sky-500 text-white border-sky-300'
              : 'bg-slate-800/90 text-slate-300 border-slate-700'
          }`}
        >
          {faceWireframeOn ? 'Wireframe Rosto: ON' : 'Wireframe Rosto: OFF'}
        </button>

        {activeSheetView !== 'face_zoom' && (
          <button
            type="button"
            onClick={() => setShowFaceLoupe((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
              showFaceLoupe
                ? 'bg-teal-600 text-white border-teal-400'
                : 'bg-slate-800/90 text-slate-300 border-slate-700'
            }`}
          >
            {showFaceLoupe ? 'Lupa Rosto: ON' : 'Lupa Rosto: OFF'}
          </button>
        )}
      </div>
    </div>
  );
};
