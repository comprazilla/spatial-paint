/**
 * MiniStudioTracingPanel.tsx
 *
 * Interactive 2D Landmarker Panel for the Spatial 3D Painted-Triangle Face Engine:
 *  - View 1 ("Frontal"): Loads `/assets/aistudio/rosto_para_teste_no_blender_landmaker_ce432521.jpg`
 *    with 90+ draggable anatomical landmarks + live flat-painted triangle overlay.
 *  - View 2 ("Fatia de 8 · 45°"): Projects the captured frontal landmarks into a coherent
 *    45-degree eighth-slice lateral view WITHOUT hair so the oval human cranium and depth
 *    landmarks can be edited directly in 2D and immediately reflected in 3D.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Eye, Grid, Layers, RotateCcw, Upload } from 'lucide-react';
import {
  createDefaultSpatialFaceLandmarks,
  SPATIAL_BUILD_STEPS,
  SPATIAL_FACE_REF_URL,
  SPATIAL_ZONE_COLOR,
  type SpatialBuildResult,
  type SpatialLandmark2D,
  type SpatialLandmarkZone,
  type SpatialViewKey,
} from '../engine/spatialFacePaintEngine';

export interface MiniStudioTracingPanelProps {
  previewStep: number;
  activeView: SpatialViewKey;
  onChangeView: (view: SpatialViewKey) => void;
  landmarks: SpatialLandmark2D[];
  onChangeLandmarks: React.Dispatch<React.SetStateAction<SpatialLandmark2D[]>>;
  buildResult: SpatialBuildResult;
  onFocus3DFront: () => void;
  onFocus3DSlice8: () => void;
  showWire3D: boolean;
  onToggleWire3D: () => void;
}

type ZoneFilter = 'all' | SpatialLandmarkZone;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

const ZONE_LABELS: Array<{ id: ZoneFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'eye', label: 'Olhos' },
  { id: 'brow', label: 'Sobranc.' },
  { id: 'nose', label: 'Nariz' },
  { id: 'mouth', label: 'Boca' },
  { id: 'silhouette', label: 'Contorno' },
  { id: 'cranium', label: 'Crânio' },
  { id: 'hair', label: 'Cabelo' },
];

export const MiniStudioTracingPanel: React.FC<MiniStudioTracingPanelProps> = ({
  previewStep,
  activeView,
  onChangeView,
  landmarks,
  onChangeLandmarks,
  buildResult,
  onFocus3DFront,
  onFocus3DSlice8,
  showWire3D,
  onToggleWire3D,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawRectRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 10,
    y: 10,
    w: 340,
    h: 340,
  });

  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const [showPaintedOverlay, setShowPaintedOverlay] = useState(true);
  const [showTriangleEdges, setShowTriangleEdges] = useState(true);
  const [overlayOpacity, setOverlayOpacity] = useState(0.52);
  const [mirrorDrag, setMirrorDrag] = useState(true);
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>('all');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragIdRef = useRef<string | null>(null);

  // Load the attached portrait reference image
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!alive) return;
      imgRef.current = img;
      setImgLoadedTick((v) => v + 1);
    };
    img.src = SPATIAL_FACE_REF_URL;
    return () => {
      alive = false;
    };
  }, []);

  const visibleLandmarks = useMemo(() => {
    return landmarks.filter((lm) => {
      if (lm.view !== activeView) return false;
      if (zoneFilter !== 'all' && lm.zone !== zoneFilter) return false;
      // Hide hair landmarks on Stages 3 & 4 ("tira o cabelo para fazer o crânio oval")
      if ((previewStep === 3 || previewStep === 4) && lm.zone === 'hair') return false;
      return true;
    });
  }, [landmarks, activeView, zoneFilter, previewStep]);

  const activeStepMeta =
    SPATIAL_BUILD_STEPS[Math.max(0, Math.min(SPATIAL_BUILD_STEPS.length - 1, previewStep - 1))];

  // Render the 2D Landmarker canvas (Frontal portrait OR 45° Fatia de 8 oval cranium projection)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);

    // Precision grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 24; x < W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 24; y < H; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    const pad = 10;
    const availW = W - pad * 2;
    const availH = H - pad * 2;
    let drawX = pad;
    let drawY = pad;
    let drawW = availW;
    let drawH = availH;

    if (activeView === 'front') {
      const img = imgRef.current;
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const s = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
        drawW = img.naturalWidth * s;
        drawH = img.naturalHeight * s;
        drawX = (W - drawW) * 0.5;
        drawY = (H - drawH) * 0.5;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }
    } else {
      // 45° Fatia de 8 technical projection backdrop (square frame synced in Y with front view!)
      const sideDim = Math.min(availW, availH);
      drawW = sideDim;
      drawH = sideDim;
      drawX = (W - drawW) * 0.5;
      drawY = (H - drawH) * 0.5;
      ctx.fillStyle = '#10192b';
      ctx.fillRect(drawX, drawY, drawW, drawH);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.strokeRect(drawX, drawY, drawW, drawH);

      // Horizontal anatomical height alignment rails (Crown, Hairline, Eyes, Nose Tip, Mouth, Chin)
      const lmById = new Map(landmarks.map((l) => [l.id, l]));
      const guideIds = [
        { id: 'skull_crown_front', label: 'Crânio' },
        { id: 'hairline_mid', label: 'Testa' },
        { id: 'eye_iris_R', label: 'Olhos' },
        { id: 'nose_tip', label: 'Nariz' },
        { id: 'mouth_seam_mid', label: 'Boca' },
        { id: 'chin_tip', label: 'Queixo' },
      ];
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.font = '9px monospace';
      for (const g of guideIds) {
        const ref = lmById.get(g.id);
        if (!ref) continue;
        const gy = drawY + ref.v * drawH;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.beginPath();
        ctx.moveTo(drawX, gy);
        ctx.lineTo(drawX + drawW, gy);
        ctx.stroke();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.fillText(g.label, drawX + 5, gy - 2);
      }
      ctx.restore();
    }

    drawRectRef.current = { x: drawX, y: drawY, w: drawW, h: drawH };
    const toPx = (u: number, v: number): [number, number] => [drawX + u * drawW, drawY + v * drawH];

    // Symmetry centerline in front view
    if (activeView === 'front') {
      const [midX] = toPx(0.5, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX, drawY + 4);
      ctx.lineTo(midX, drawY + drawH - 4);
      ctx.stroke();
      ctx.restore();
    }

    // Draw flat-painted triangles overlay (Step 2+)
    if (previewStep >= 2 && (showPaintedOverlay || showTriangleEdges)) {
      const tris =
        activeView === 'front' ? buildResult.frontOverlayTris : buildResult.slice8OverlayTris;
      ctx.save();
      for (let i = 0; i < tris.length; i++) {
        const tr = tris[i];
        // In slice8 view during Step 3/4, keep cranium clear without hair
        if (activeView === 'slice8' && (previewStep === 3 || previewStep === 4) && tr.part === 5) {
          continue;
        }
        const [x0, y0] = toPx(tr.pts[0][0], tr.pts[0][1]);
        const [x1, y1] = toPx(tr.pts[1][0], tr.pts[1][1]);
        const [x2, y2] = toPx(tr.pts[2][0], tr.pts[2][1]);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.closePath();

        if (showPaintedOverlay) {
          ctx.globalAlpha = activeView === 'slice8' ? 0.85 : overlayOpacity;
          ctx.fillStyle = tr.fillCss;
          ctx.fill();
        }
        if (showTriangleEdges) {
          ctx.globalAlpha = activeView === 'slice8' ? 0.52 : 0.44;
          ctx.strokeStyle = tr.part === 5 ? '#f472b6' : tr.part === 2 ? '#a78bfa' : '#38bdf8';
          ctx.lineWidth = 0.65;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // In slice8 view, connect the oval cranium profile curve so the user sees the exact human oval guide
    if (activeView === 'slice8') {
      const lmById = new Map(landmarks.map((l) => [l.id, l]));
      const chainIds = [
        's8_throat',
        's8_chin',
        's8_lips',
        's8_nose_tip',
        's8_glabella',
        's8_forehead',
        's8_hairline',
        's8_crown_top',
        's8_parietal',
        's8_occiput',
        's8_subocciput',
        's8_nape',
        's8_neck_back',
      ];
      ctx.save();
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (const cid of chainIds) {
        const ptLm = lmById.get(cid);
        if (!ptLm) continue;
        const [px, py] = toPx(ptLm.u, ptLm.v);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw interactive Landmarks
    for (const lm of visibleLandmarks) {
      const [px, py] = toPx(lm.u, lm.v);
      const col = SPATIAL_ZONE_COLOR[lm.zone];
      ctx.beginPath();
      ctx.arc(px, py, activeView === 'slice8' ? 4.4 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#090d16';
      ctx.stroke();
    }
  }, [
    activeView,
    buildResult,
    imgLoadedTick,
    landmarks,
    overlayOpacity,
    previewStep,
    showPaintedOverlay,
    showTriangleEdges,
    visibleLandmarks,
  ]);

  const canvasClientToUV = useCallback((clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0.5, 0.5];
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const cx = (clientX - rect.left) * scaleX;
    const cy = (clientY - rect.top) * scaleY;
    const dr = drawRectRef.current;
    return [clamp((cx - dr.x) / Math.max(1, dr.w), 0.01, 0.99), clamp((cy - dr.y) / Math.max(1, dr.h), 0.01, 0.99)];
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const [u, v] = canvasClientToUV(e.clientX, e.clientY);
      let bestId: string | null = null;
      let bestDist = 0.032;
      for (const lm of visibleLandmarks) {
        const d = Math.hypot(lm.u - u, lm.v - v);
        if (d < bestDist) {
          bestDist = d;
          bestId = lm.id;
        }
      }
      if (bestId) {
        dragIdRef.current = bestId;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [canvasClientToUV, visibleLandmarks]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const [u, v] = canvasClientToUV(e.clientX, e.clientY);
      const dragging = dragIdRef.current;
      if (dragging) {
        onChangeLandmarks((prev) => {
          const target = prev.find((l) => l.id === dragging);
          if (!target) return prev;
          const mirId = mirrorDrag ? target.mirrorId : undefined;
          return prev.map((l) => {
            if (l.id === dragging) return { ...l, u, v };
            if (mirId && l.id === mirId) return { ...l, u: clamp(1 - u, 0.01, 0.99), v };
            return l;
          });
        });
        return;
      }

      let found: string | null = null;
      let bestD = 0.025;
      for (const lm of visibleLandmarks) {
        const d = Math.hypot(lm.u - u, lm.v - v);
        if (d < bestD) {
          bestD = d;
          found = `${lm.label} (${(lm.u * 100).toFixed(0)}%, ${(lm.v * 100).toFixed(0)}%)`;
        }
      }
      setHoveredLabel(found);
    },
    [canvasClientToUV, mirrorDrag, onChangeLandmarks, visibleLandmarks]
  );

  const handlePointerUp = useCallback(() => {
    dragIdRef.current = null;
  }, []);

  const handleUploadCustomPortrait = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoadedTick((v) => v + 1);
    };
    img.src = url;
    e.target.value = '';
  }, []);

  return (
    <aside className="pointer-events-auto fixed top-16 left-3 bottom-24 z-20 w-[336px] flex flex-col rounded-2xl bg-[#0e1729]/95 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
      {/* Header */}
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span className="text-[11px] font-bold text-white truncate">
              Landmarker + Pintura 3D
            </span>
          </div>
          <p className="text-[10px] text-slate-400 truncate">{activeStepMeta.title}</p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Carregar outra foto frontal"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeLandmarks(createDefaultSpatialFaceLandmarks())}
            title="Restaurar pontos da referência"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadCustomPortrait}
            className="hidden"
          />
        </div>
      </div>

      {/* View Switch: Frontal vs Fatia de 8 (45° Crânio) */}
      <div className="px-2.5 pt-2 pb-1.5 flex items-center gap-1.5 border-b border-slate-800/70">
        <button
          type="button"
          onClick={() => {
            onChangeView('front');
            onFocus3DFront();
          }}
          className={`flex-1 py-1.5 px-2 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
            activeView === 'front'
              ? 'bg-teal-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          Frontal (Captura)
        </button>
        <button
          type="button"
          onClick={() => {
            onChangeView('slice8');
            onFocus3DSlice8();
          }}
          className={`flex-1 py-1.5 px-2 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
            activeView === 'slice8'
              ? 'bg-pink-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          Fatia de 8 (45° Crânio)
        </button>
      </div>

      {/* Interactive Landmarker Canvas */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 bg-[#090f1c]">
        <canvas
          ref={canvasRef}
          width={320}
          height={320}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full max-w-[316px] max-h-[316px] object-contain rounded-xl border border-slate-800 cursor-crosshair touch-none"
        />
        {hoveredLabel && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 px-2 py-1 rounded-md bg-slate-950/90 border border-slate-700 text-[10px] font-mono text-teal-300 truncate">
            {hoveredLabel}
          </div>
        )}
      </div>

      {/* Zone Filter + Overlay Controls */}
      <div className="px-2.5 py-2 border-t border-slate-800 space-y-2 text-[10.5px]">
        <div className="flex flex-wrap gap-1">
          {ZONE_LABELS.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(z.id)}
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold cursor-pointer ${
                zoneFilter === z.id
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {z.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setShowPaintedOverlay((v) => !v)}
            className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
              showPaintedOverlay
                ? 'bg-teal-600/25 border-teal-400/60 text-teal-100'
                : 'bg-slate-900 border-slate-800 text-slate-400'
            }`}
          >
            <Layers className="w-3 h-3" />
            Pintura 2D
          </button>
          <button
            type="button"
            onClick={() => setShowTriangleEdges((v) => !v)}
            className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
              showTriangleEdges
                ? 'bg-sky-600/25 border-sky-400/60 text-sky-100'
                : 'bg-slate-900 border-slate-800 text-slate-400'
            }`}
          >
            <Grid className="w-3 h-3" />
            Triângulos
          </button>
          <button
            type="button"
            onClick={onToggleWire3D}
            className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
              showWire3D
                ? 'bg-amber-600/25 border-amber-400/60 text-amber-100'
                : 'bg-slate-900 border-slate-800 text-slate-400'
            }`}
          >
            <Eye className="w-3 h-3" />
            Wire 3D
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <label className="flex items-center gap-1.5 flex-1">
            <span>Opacidade</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={overlayOpacity}
              onChange={(e) => setOverlayOpacity(Number(e.target.value))}
              className="w-full accent-teal-500"
            />
          </label>
          <label className="flex items-center gap-1 cursor-pointer text-slate-300 shrink-0">
            <input
              type="checkbox"
              checked={mirrorDrag}
              onChange={(e) => setMirrorDrag(e.target.checked)}
              className="accent-teal-500"
            />
            Espelhar
          </label>
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400 pt-1 border-t border-slate-800/70">
          <span>{visibleLandmarks.length} pts visíveis</span>
          <span>{buildResult.stats.triCount} triângulos planos</span>
        </div>
      </div>
    </aside>
  );
};
