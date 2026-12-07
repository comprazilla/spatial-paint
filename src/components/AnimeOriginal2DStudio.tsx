import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Columns3,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Grid,
  Image as ImageIcon,
  Layers,
  Moon,
  PenTool,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_GENSHIN_2D_LAYERS,
  GENSHIN_2D_LAYERS,
  getGenshin2DCanvasDimensions,
  renderGenshin2DPainting,
  type Genshin2DCameraAngle,
  type Genshin2DLayerId,
  type Genshin2DViewMode,
} from '../engine/genshin2dPainter';
import {
  GenshinHollowFront3DViewport,
  type Hollow3DCameraOrbitPreset,
  type Hollow3DFocusPreset,
} from './GenshinHollowFront3DViewport';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import genshinSideImg from '../assets/images/genshin_vpose_side_1796651268247.jpg';
import genshinBackImg from '../assets/images/genshin_vpose_back_1796651264751.jpg';

type StudioTab = Genshin2DViewMode | 'generated';
type FocusPreset = Hollow3DFocusPreset;
type StudioDimensionMode = '3d_hollow' | '2d_canvas';

interface ViewportTransform {
  zoom: number;
  panX: number;
  panY: number;
}

const CAMERA_ANGLE_2D_OPTIONS: Array<{
  id: Genshin2DCameraAngle;
  shortLabel: string;
}> = [
  { id: 'front', shortLabel: 'Frente' },
  { id: 'side', shortLabel: 'Lateral' },
  { id: 'back', shortLabel: 'Costas' },
  { id: 'turnaround', shortLabel: '3 Vistas' },
];

const ORBIT_3D_OPTIONS: Array<{
  id: Hollow3DCameraOrbitPreset;
  label: string;
}> = [
  { id: 'front0', label: 'Frente 0°' },
  { id: 'fatia8_45', label: 'Fatia de 8 (45°)' },
  { id: 'side90', label: 'Lateral 90°' },
  { id: 'quarterBack135', label: '3/4 Costas 135°' },
  { id: 'back180', label: 'Costas 180°' },
];

const FOCUS_PRESETS: Record<
  FocusPreset,
  { label: string; zoom: number; panX: number; panY: number }
> = {
  full: { label: 'Personagem Completa', zoom: 1.0, panX: 0, panY: 0 },
  face: { label: 'Rosto (Zoom)', zoom: 2.65, panX: 0, panY: 440 },
  wig: { label: 'Cabelo / Peruca 3D', zoom: 2.35, panX: 335, panY: 120 },
  outfit: { label: 'Tronco & Roupa', zoom: 1.85, panX: 0, panY: 100 },
  hands: { label: 'Braços & Mãos V', zoom: 2.15, panX: 0, panY: 380 },
  feet: { label: 'Pernas & Pés', zoom: 2.5, panX: 0, panY: -500 },
};

export interface AnimeOriginal2DStudioProps {
  open: boolean;
  onClose: () => void;
}

export const AnimeOriginal2DStudio: React.FC<AnimeOriginal2DStudioProps> = ({ open, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const loadedRefImgsRef = useRef<{
    front: HTMLImageElement | null;
    side: HTMLImageElement | null;
    back: HTMLImageElement | null;
  }>({ front: null, side: null, back: null });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
  });

  const [dimensionMode, setDimensionMode] = useState<StudioDimensionMode>('3d_hollow');
  const [tab, setTab] = useState<StudioTab>('painted');
  const [cameraAngle2D, setCameraAngle2D] = useState<Genshin2DCameraAngle>('front');
  const [orbitPreset3D, setOrbitPreset3D] = useState<Hollow3DCameraOrbitPreset>('fatia8_45');
  const [focus, setFocus] = useState<FocusPreset>('full');
  const [darkBg, setDarkBg] = useState(false);
  const [showGuides, setShowGuides] = useState(false);

  // Personagem Completa Montada por padrão (todos os 4 passos seguem disponíveis nos botões para inspeção!)
  // 1. Imagem de referência no fundo no centro do canvas
  const [showRefBackdrop, setShowRefBackdrop] = useState(false);
  // 2. Roupa vestida na personagem (clique para separar ao lado no ar)
  const [parkClothesAside, setParkClothesAside] = useState(false);
  // 3. Cabelo 360° montado na cabeça (clique para separar estilo peruca no ar)
  const [parkHairAside, setParkHairAside] = useState(false);
  // 4. Overlay opcional de aberturas funcionais (olhos/boca)
  const [showFaceLandmarker, setShowFaceLandmarker] = useState(false);

  const [showWireframe3D, setShowWireframe3D] = useState(false);
  const [explode3D, setExplode3D] = useState(0);

  // Pose padrão original em V 100% intacta (zero distorção nos braços por padrão)
  const [mouthOpen3D, setMouthOpen3D] = useState(0);
  const [smile3D, setSmile3D] = useState(0);
  const [blink3D, setBlink3D] = useState(0);
  const [fingerCurl3D, setFingerCurl3D] = useState(0);
  const [thumbPose3D, setThumbPose3D] = useState(0);
  const [armRaise3D, setArmRaise3D] = useState(0);

  const [resetSignal3D, setResetSignal3D] = useState(0);
  const [meshStats3D, setMeshStats3D] = useState<{
    vertices: number;
    triangles: number;
    landmarks: number;
  }>({
    vertices: 0,
    triangles: 0,
    landmarks: 92,
  });
  const [showLayersPanel, setShowLayersPanel] = useState(false);
  const [visibleLayers, setVisibleLayers] = useState<Record<Genshin2DLayerId, boolean>>({
    ...DEFAULT_GENSHIN_2D_LAYERS,
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showRefPip, setShowRefPip] = useState(false);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const [view, setView] = useState<ViewportTransform>({ zoom: 1, panX: 0, panY: 0 });

  useEffect(() => {
    const entries: Array<['front' | 'side' | 'back', string]> = [
      ['front', genshinFrontImg],
      ['side', genshinSideImg],
      ['back', genshinBackImg],
    ];
    for (const [key, src] of entries) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadedRefImgsRef.current[key] = img;
        setImgLoadedTick((t) => t + 1);
      };
      img.src = src;
    }
  }, []);

  useEffect(() => {
    if (!open || dimensionMode !== '2d_canvas' || tab === 'generated') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderGenshin2DPainting(canvas, {
      viewMode: tab,
      cameraAngle: cameraAngle2D,
      darkBg,
      showGuides,
      visibleLayers,
      showRefBackdrop,
      referenceImage: loadedRefImgsRef.current.front,
      referenceImages: loadedRefImgsRef.current,
      parkClothesAside,
      parkHairAside,
      showFaceLandmarker,
    });
  }, [
    open,
    dimensionMode,
    tab,
    cameraAngle2D,
    darkBg,
    showGuides,
    visibleLayers,
    showRefBackdrop,
    parkClothesAside,
    parkHairAside,
    showFaceLandmarker,
    imgLoadedTick,
  ]);

  const applyFocus = useCallback((preset: FocusPreset) => {
    setFocus(preset);
    const spec = FOCUS_PRESETS[preset];
    setView({ zoom: spec.zoom, panX: spec.panX, panY: spec.panY });
    setResetSignal3D((n) => n + 1);
  }, []);

  const handleSelectCameraAngle2D = useCallback((angle: Genshin2DCameraAngle) => {
    setCameraAngle2D(angle);
    setFocus('full');
    setView({ zoom: 1, panX: 0, panY: 0 });
  }, []);

  const handleWheel2D = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setView((prev) => ({
      ...prev,
      zoom: Math.max(0.65, Math.min(6, prev.zoom * factor)),
    }));
  }, []);

  const handlePointerDown2D = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (tab === 'generated') return;
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        baseX: view.panX,
        baseY: view.panY,
      };
    },
    [tab, view.panX, view.panY]
  );

  const handlePointerMove2D = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setView((prev) => ({
      ...prev,
      panX: dragRef.current.baseX + dx,
      panY: dragRef.current.baseY + dy,
    }));
  }, []);

  const handlePointerUp2D = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  const toggleLayer = useCallback((id: Genshin2DLayerId) => {
    setVisibleLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const activeReferenceImg =
    cameraAngle2D === 'side'
      ? genshinSideImg
      : cameraAngle2D === 'back'
        ? genshinBackImg
        : genshinFrontImg;

  const handleExportPng = useCallback(() => {
    if (dimensionMode === '3d_hollow') {
      const glCanvas = webglCanvasRef.current;
      if (!glCanvas) return;
      const url = glCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `personagem_3d_procedural_360_${orbitPreset3D}.png`;
      a.click();
      return;
    }
    if (tab === 'generated') {
      const a = document.createElement('a');
      a.href = activeReferenceImg;
      a.download = `genshin_referencia_2d_${cameraAngle2D}.jpg`;
      a.click();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `pintura_2d_genshin_${cameraAngle2D}_${tab}.png`;
    a.click();
  }, [dimensionMode, orbitPreset3D, tab, cameraAngle2D, activeReferenceImg]);

  if (!open) return null;

  const activeLayerCount = Object.values(visibleLayers).filter(Boolean).length;
  const dims = getGenshin2DCanvasDimensions(cameraAngle2D);
  const paintModeFor3D: Genshin2DViewMode = tab === 'generated' ? 'painted' : tab;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col select-none transition-colors ${
        darkBg ? 'bg-[#0b1220] text-slate-100' : 'bg-[#f4f0e8] text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <header className="fixed top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        {/* Mode Switcher (3D Oco Three.js vs Pintura 2D) + Stats */}
        <div
          className={`pointer-events-auto flex items-center gap-2 rounded-xl border p-1 shadow-sm ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
              : 'bg-white border-slate-900/10 text-slate-900'
          }`}
        >
          <button
            type="button"
            onClick={() => setDimensionMode('3d_hollow')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              dimensionMode === '3d_hollow'
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            3D Procedural 360° (Three.js)
          </button>
          <button
            type="button"
            onClick={() => setDimensionMode('2d_canvas')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              dimensionMode === '2d_canvas'
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Canvas 2D (4 Passos)
          </button>

          <span
            className={`hidden lg:inline px-2 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              darkBg ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {dimensionMode === '3d_hollow'
              ? `${meshStats3D.triangles.toLocaleString()} polígonos · Malha Automática`
              : `${dims.width}×${dims.height} · ${activeLayerCount}/8 camadas`}
          </span>
        </div>

        {/* Camera Angle Selector */}
        <div
          className={`pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-sm overflow-x-auto max-w-full ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
              : 'bg-white border-slate-900/10 text-slate-900'
          }`}
        >
          {dimensionMode === '3d_hollow'
            ? ORBIT_3D_OPTIONS.map((opt) => {
                const active = orbitPreset3D === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setOrbitPreset3D(opt.id);
                      setResetSignal3D((n) => n + 1);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : darkBg
                          ? 'text-slate-300 hover:bg-white/10'
                          : 'text-slate-700 hover:bg-slate-900/8'
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                );
              })
            : CAMERA_ANGLE_2D_OPTIONS.map((opt) => {
                const active = cameraAngle2D === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectCameraAngle2D(opt.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : darkBg
                          ? 'text-slate-300 hover:bg-white/10'
                          : 'text-slate-700 hover:bg-slate-900/8'
                    }`}
                  >
                    {opt.id === 'turnaround' && <Columns3 className="w-3.5 h-3.5" />}
                    <span>{opt.shortLabel}</span>
                  </button>
                );
              })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-200 hover:bg-slate-800'
              : 'bg-white border-slate-900/10 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <X className="w-3.5 h-3.5" />
          Estúdio Base
        </button>
      </header>

      {/* Main Viewport Stage */}
      {dimensionMode === '3d_hollow' ? (
        <GenshinHollowFront3DViewport
          paintMode={paintModeFor3D}
          darkBg={darkBg}
          visibleLayers={visibleLayers}
          showRefBackdrop={showRefBackdrop}
          parkClothesAside={parkClothesAside}
          parkHairAside={parkHairAside}
          showFaceLandmarker={showFaceLandmarker}
          explodeAmount={explode3D}
          showWireframe={showWireframe3D}
          orbitPreset={orbitPreset3D}
          focusPreset={focus}
          resetSignal={resetSignal3D}
          mouthOpen3D={mouthOpen3D}
          smile3D={smile3D}
          blink3D={blink3D}
          fingerCurl3D={fingerCurl3D}
          thumbPose3D={thumbPose3D}
          armRaise3D={armRaise3D}
          onStatsReady={setMeshStats3D}
          canvasRefOut={webglCanvasRef}
        />
      ) : (
        <div
          ref={stageRef}
          onWheel={handleWheel2D}
          onPointerDown={handlePointerDown2D}
          onPointerMove={handlePointerMove2D}
          onPointerUp={handlePointerUp2D}
          onPointerCancel={handlePointerUp2D}
          onDoubleClick={() => applyFocus('full')}
          className={`relative flex-1 w-full h-full overflow-hidden flex items-center justify-center p-4 pt-16 pb-28 ${
            tab === 'generated' ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          {tab === 'generated' ? (
            <img
              src={activeReferenceImg}
              alt="Referência 2D ortográfica em estilo Genshin Impact"
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full w-auto h-auto object-contain rounded-xl shadow-lg border border-slate-900/10 dark:border-white/10"
            />
          ) : (
            <div
              style={{
                transform: `translate3d(${view.panX}px, ${view.panY}px, 0) scale(${view.zoom})`,
                transformOrigin: 'center center',
              }}
              className={`h-full max-h-[82vh] max-w-[96vw] flex items-center justify-center transition-transform duration-75 ease-out ${
                cameraAngle2D === 'turnaround' ? 'aspect-[15/8]' : 'aspect-[3/4]'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                className="w-full h-full object-contain rounded-xl shadow-lg border border-slate-900/10 dark:border-white/10"
              />
            </div>
          )}
        </div>
      )}

      {/* Optional Corner Reference PIP */}
      {showRefPip && (
        <div
          className={`fixed top-16 right-4 z-20 w-40 sm:w-48 rounded-xl overflow-hidden border shadow-lg ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-[11px] font-semibold">Ref. Genshin 2D</span>
            <button
              type="button"
              onClick={() => setShowRefPip(false)}
              aria-label="Fechar miniatura de referência"
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <img
            src={activeReferenceImg}
            alt="Referência Genshin Impact"
            referrerPolicy="no-referrer"
            className="w-full h-auto block object-contain bg-[#f6f3ee]"
          />
        </div>
      )}

      {/* Individual Layers Toggle Card */}
      {showLayersPanel && !dockCollapsed && (
        <div
          className={`fixed bottom-32 left-1/2 -translate-x-1/2 z-20 rounded-xl border shadow-lg px-3 py-2 flex flex-wrap items-center justify-center gap-1.5 max-w-[min(760px,calc(100vw-24px))] ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >
          {GENSHIN_2D_LAYERS.map((layer) => {
            const on = visibleLayers[layer.id];
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => toggleLayer(layer.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  on
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-900/6 dark:bg-white/8 text-slate-500 dark:text-slate-400'
                }`}
              >
                {on ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                {layer.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[min(1040px,calc(100vw-24px))] w-full pointer-events-none flex justify-center">
        <div
          className={`pointer-events-auto rounded-2xl border shadow-lg px-3 py-2 w-fit max-w-full ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >
          {/* Row 1: The 4 Spatial Workflow Steps + Paint Finish Modes */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {/* Step 1: Reference Image in the Background at Center */}
              <button
                type="button"
                onClick={() => setShowRefBackdrop((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  showRefBackdrop
                    ? 'bg-emerald-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                1. Ref no Fundo (Centro)
              </button>

              {/* Step 2: Cutout Clothes Parked Floating at Right Side */}
              <button
                type="button"
                onClick={() => setParkClothesAside((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  parkClothesAside
                    ? 'bg-indigo-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                2. Roupa ao Lado (No Ar)
              </button>

              {/* Step 3: Cutout Hair Parked Floating at Left Side */}
              <button
                type="button"
                onClick={() => setParkHairAside((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  parkHairAside
                    ? 'bg-indigo-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                3. Cabelo Frente/Lado (No Ar)
              </button>

              {/* Step 4: Functional Cutouts Overlay (Eye Sockets + Mouth Slit) */}
              <button
                type="button"
                onClick={() => setShowFaceLandmarker((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  showFaceLandmarker
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <Crosshair className="w-3 h-3" />
                4. Aberturas (Olhos/Boca)
              </button>

              <div className={`h-4 w-px mx-1 ${darkBg ? 'bg-white/15' : 'bg-slate-900/12'}`} />

              <button
                type="button"
                onClick={() => setTab('painted')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === 'painted'
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Pintura
              </button>
              <button
                type="button"
                onClick={() => setTab('lineless')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === 'lineless'
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                Sem Contorno
              </button>
              <button
                type="button"
                onClick={() => setTab('lineart')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === 'lineart'
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <PenTool className="w-3 h-3" />
                Lineart
              </button>
              <button
                type="button"
                onClick={() => setTab('celFlat')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  tab === 'celFlat'
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                Cor Base
              </button>
            </div>

            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              aria-label={dockCollapsed ? 'Expandir controles' : 'Recolher controles'}
              className={`p-1 rounded-lg cursor-pointer shrink-0 ${
                darkBg
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-900/8'
              }`}
            >
              {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Row 2: Focus Presets, 3D Articulation, Wireframe, Layers & Export */}
          {!dockCollapsed && (
            <div
              className={`mt-1.5 pt-1.5 border-t flex flex-wrap items-center gap-1.5 ${
                darkBg ? 'border-white/10' : 'border-slate-900/10'
              }`}
            >
              {(Object.keys(FOCUS_PRESETS) as FocusPreset[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyFocus(key)}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    focus === key
                      ? darkBg
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-900 text-white'
                      : darkBg
                        ? 'text-slate-200 hover:bg-white/10'
                        : 'text-slate-700 hover:bg-slate-900/8'
                  }`}
                >
                  {FOCUS_PRESETS[key].label}
                </button>
              ))}

              <div className={`h-3.5 w-px mx-0.5 ${darkBg ? 'bg-white/15' : 'bg-slate-900/12'}`} />

              {dimensionMode === '3d_hollow' && (
                <>
                  <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap">
                    <span>Boca 3D:</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={mouthOpen3D}
                      onChange={(e) => setMouthOpen3D(parseFloat(e.target.value))}
                      className="w-14 accent-sky-500 cursor-pointer"
                    />
                  </label>

                  <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap">
                    <span>Sorriso:</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={smile3D}
                      onChange={(e) => setSmile3D(parseFloat(e.target.value))}
                      className="w-14 accent-sky-500 cursor-pointer"
                    />
                  </label>

                  <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap">
                    <span>Dedos 3D:</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={fingerCurl3D}
                      onChange={(e) => setFingerCurl3D(parseFloat(e.target.value))}
                      className="w-14 accent-sky-500 cursor-pointer"
                    />
                  </label>

                  <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap">
                    <span>Polígonos:</span>
                    <button
                      type="button"
                      onClick={() => setShowWireframe3D((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        showWireframe3D
                          ? 'bg-teal-600 text-white'
                          : darkBg
                            ? 'text-slate-200 hover:bg-white/10'
                            : 'text-slate-700 hover:bg-slate-900/8'
                      }`}
                    >
                      <Grid className="w-3 h-3" />
                      Malha em Curvas
                    </button>
                  </label>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowLayersPanel((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  showLayersPanel
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <Layers className="w-3 h-3" />
                Camadas
              </button>

              <button
                type="button"
                onClick={() => setShowRefPip((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  showRefPip
                    ? 'bg-indigo-600 text-white'
                    : darkBg
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                Ref PIP
              </button>

              <button
                type="button"
                onClick={() => {
                  applyFocus('full');
                  setShowRefBackdrop(false);
                  setParkClothesAside(false);
                  setParkHairAside(false);
                  setShowFaceLandmarker(false);
                  setExplode3D(0);
                  setMouthOpen3D(0);
                  setSmile3D(0);
                  setBlink3D(0);
                  setFingerCurl3D(0);
                  setThumbPose3D(0);
                  setArmRaise3D(0);
                  setOrbitPreset3D('fatia8_45');
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  darkBg ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                Reset Completa
              </button>

              <button
                type="button"
                onClick={() => setDarkBg((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  darkBg ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                {darkBg ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
                {darkBg ? 'Papel' : 'Escuro'}
              </button>

              <button
                type="button"
                onClick={handleExportPng}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  darkBg ? 'text-teal-300 hover:bg-teal-500/15' : 'text-teal-700 hover:bg-teal-500/12'
                }`}
              >
                <Download className="w-3 h-3" />
                PNG
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
