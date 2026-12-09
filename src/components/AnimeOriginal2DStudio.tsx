import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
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
  LayoutGrid,
  Maximize2,
  Moon,
  Move,
  Package,
  PenTool,
  RotateCcw,
  RotateCw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_GENSHIN_2D_LAYERS,
  GENSHIN_2D_LAYERS,
  type Genshin2DLayerId,
  type Genshin2DViewMode,
} from '../engine/genshin2dPainter';
import {
  GENSHIN_PROP_OPTIONS,
  GENSHIN_VARIANT_OPTIONS,
  type GenshinCharacterVariant,
  type StudioPropId,
} from '../engine/genshinCharacterSpec';
import {
  GenshinHollowFront3DViewport,
  type Genshin3DViewportActions,
  type Hollow3DCameraOrbitPreset,
  type Hollow3DFocusPreset,
  type PropTransformMode,
} from './GenshinHollowFront3DViewport';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import { MayaFrontPaintGPUStage } from './MayaFrontPaintGPUStage';
import { SoraAnimeV1Stage } from './SoraAnimeV1Stage';
import { BasketballPlayer3DStage } from './BasketballPlayer3DStage';

type FocusPreset = Hollow3DFocusPreset;

const ORBIT_3D_OPTIONS: Array<{
  id: Hollow3DCameraOrbitPreset;
  label: string;
}> = [
  { id: 'front0', label: 'Frente 0°' },
  { id: 'fatia8_45', label: 'Fatia de 8 (45°)' },
  { id: 'side90', label: 'Lateral 90°' },
  { id: 'quarterBack135', label: '3/4 Costas 135°' },
  { id: 'back180', label: 'Costas 180°' },
  { id: 'turnaround3', label: '3 Vistas (GPU)' },
];

const FOCUS_PRESETS: Record<FocusPreset, { label: string }> = {
  full: { label: 'Personagem Completa' },
  face: { label: 'Rosto (Zoom)' },
  wig: { label: 'Cabelo / Peruca 3D' },
  outfit: { label: 'Tronco & Roupa' },
  hands: { label: 'Braços & Mãos V' },
  feet: { label: 'Pernas & Pés' },
};

export interface AnimeOriginal2DLaunchConfig {
  token: number;
  characterVariant?: GenshinCharacterVariant;
  focus?: FocusPreset;
  parkHairAside?: boolean;
  parkClothesAside?: boolean;
  showLandmarks?: boolean;
}

export interface AnimeOriginal2DStudioProps {
  open: boolean;
  onClose: () => void;
  onOpenProceduralCatalog?: () => void;
  launchConfig?: AnimeOriginal2DLaunchConfig | null;
  onCharacterVariantChange?: (variant: GenshinCharacterVariant) => void;
}

export const AnimeOriginal2DStudio: React.FC<AnimeOriginal2DStudioProps> = ({
  open,
  onClose,
  onOpenProceduralCatalog,
  launchConfig,
  onCharacterVariantChange,
}) => {
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportActionsRef = useRef<Genshin3DViewportActions | null>(null);

  const [characterVariant, setCharacterVariant] = useState<GenshinCharacterVariant>(
    () => launchConfig?.characterVariant ?? 'blue_genshin'
  );
  const [activeStage, setActiveStage] = useState<'basketball' | 'sora' | 'maya' | 'indigo'>(() =>
    launchConfig?.characterVariant ? 'indigo' : 'basketball'
  );
  const [tab, setTab] = useState<Genshin2DViewMode>('painted');
  const [orbitPreset3D, setOrbitPreset3D] = useState<Hollow3DCameraOrbitPreset>('fatia8_45');
  const [lastSingleOrbitRef, setLastSingleOrbit] = useState<Hollow3DCameraOrbitPreset>('fatia8_45');
  const [openShell3D, setOpenShell3D] = useState(false);
  const [focus, setFocus] = useState<FocusPreset>('full');
  const [darkBg, setDarkBg] = useState(false);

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

  const [activePropId, setActivePropId] = useState<StudioPropId>('none');
  const [propTransformMode, setPropTransformMode] = useState<PropTransformMode>('off');
  const [liveIdle3D, setLiveIdle3D] = useState(true);
  const [showObjectsPanel, setShowObjectsPanel] = useState(false);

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

  useEffect(() => {
    onCharacterVariantChange?.(characterVariant);
  }, [characterVariant, onCharacterVariantChange]);

  const applyFocus = useCallback((preset: FocusPreset) => {
    setFocus(preset);
    setResetSignal3D((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!open || !launchConfig) return;
    if (launchConfig.characterVariant) {
      setCharacterVariant(launchConfig.characterVariant);
    }
    if (typeof launchConfig.parkHairAside === 'boolean') {
      setParkHairAside(launchConfig.parkHairAside);
    }
    if (typeof launchConfig.parkClothesAside === 'boolean') {
      setParkClothesAside(launchConfig.parkClothesAside);
    }
    if (typeof launchConfig.showLandmarks === 'boolean') {
      setShowFaceLandmarker(launchConfig.showLandmarks);
    }
    if (launchConfig.focus) {
      applyFocus(launchConfig.focus);
    } else {
      setResetSignal3D((n) => n + 1);
    }
  }, [open, launchConfig, applyFocus]);

  const toggleLayer = useCallback((id: Genshin2DLayerId) => {
    setVisibleLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleSelectOrbit = useCallback((nextOrbit: Hollow3DCameraOrbitPreset) => {
    setOrbitPreset3D(nextOrbit);
    if (nextOrbit !== 'turnaround3') {
      setLastSingleOrbit(nextOrbit);
    }
    setResetSignal3D((n) => n + 1);
  }, []);

  const handleExportPng = useCallback(() => {
    const glCanvas = webglCanvasRef.current;
    if (!glCanvas) return;
    const url = glCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `casca_3d_gpu_${characterVariant}_${orbitPreset3D}.png`;
    a.click();
  }, [characterVariant, orbitPreset3D]);

  if (!open) return null;

  const isTurnaround3 = orbitPreset3D === 'turnaround3';
  const clothesHidden = !visibleLayers.cropTop && !visibleLayers.shorts;
  const hairHidden = !visibleLayers.frontHair && !visibleLayers.backHair;

  const toggleHideClothes = () => {
    const nextVisible = clothesHidden;
    setVisibleLayers((prev) => ({
      ...prev,
      cropTop: nextVisible,
      shorts: nextVisible,
    }));
  };

  const toggleHideHair = () => {
    const nextVisible = hairHidden;
    setVisibleLayers((prev) => ({
      ...prev,
      frontHair: nextVisible,
      backHair: nextVisible,
    }));
  };

  if (activeStage === 'basketball') {
    return (
      <BasketballPlayer3DStage
        darkBg={darkBg}
        onToggleDarkBg={() => setDarkBg((v) => !v)}
        onSwitchToSora={() => setActiveStage('sora')}
        onSwitchToMaya={() => setActiveStage('maya')}
        onSwitchToIndigo360={() => setActiveStage('indigo')}
        onCloseToStudio={onClose}
      />
    );
  }

  if (activeStage === 'sora') {
    return (
      <SoraAnimeV1Stage
        darkBg={darkBg}
        onToggleDarkBg={() => setDarkBg((v) => !v)}
        onSwitchToBasketball={() => setActiveStage('basketball')}
        onSwitchToMaya={() => setActiveStage('maya')}
        onSwitchToIndigo360={() => setActiveStage('indigo')}
        onCloseToStudio={onClose}
      />
    );
  }

  if (activeStage === 'maya') {
    return (
      <MayaFrontPaintGPUStage
        darkBg={darkBg}
        onToggleDarkBg={() => setDarkBg((v) => !v)}
        onSwitchToBasketball={() => setActiveStage('basketball')}
        onSwitchToSora={() => setActiveStage('sora')}
        onSwitchToIndigo360={() => setActiveStage('indigo')}
        onCloseToStudio={onClose}
      />
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col select-none transition-colors ${
        darkBg ? 'bg-[#0b1220] text-slate-100' : 'bg-[#f4f0e8] text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <header className="fixed top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        {/* Unified Three.js GPU Mode Switcher (Casca 3D 360° + 3 Vistas GPU + Casca Aberta) */}
        <div
          className={`pointer-events-auto flex items-center gap-1.5 rounded-xl border p-1 shadow-sm overflow-x-auto max-w-full ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
              : 'bg-white border-slate-900/10 text-slate-900'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveStage('basketball')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 bg-[#1c2b4a] text-[#e6b33d] hover:bg-[#24375f]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Basquete 3D
          </button>
          <button
            type="button"
            onClick={() => setActiveStage('sora')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Sora v1 Anime
          </button>
          <button
            type="button"
            onClick={() => setActiveStage('maya')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 bg-amber-600 text-white hover:bg-amber-700"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Maya v1 Procedural
          </button>
          <button
            type="button"
            onClick={() => handleSelectOrbit(lastSingleOrbitRef === 'turnaround3' ? 'fatia8_45' : lastSingleOrbitRef)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              !isTurnaround3
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Casca 3D 360° (Three.js GPU)
          </button>
          <button
            type="button"
            onClick={() => handleSelectOrbit('turnaround3')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              isTurnaround3
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            Pintura 3 Vistas (GPU)
          </button>
          <button
            type="button"
            onClick={() => setOpenShell3D((v) => !v)}
            title="Abre a casca traseira para inspecionar as curvas humanas esculpidas na casca 3D"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              openShell3D
                ? 'bg-rose-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {openShell3D ? 'Casca Aberta' : 'Casca 360°'}
          </button>

          <span
            className={`hidden xl:inline px-2 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              darkBg ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {`${meshStats3D.triangles.toLocaleString()} polígonos · WebGL GPU`}
          </span>
        </div>

        {/* Character Variant Switcher (shown when multiple variants exist) */}
        {GENSHIN_VARIANT_OPTIONS.length > 1 && (
          <div
            className={`pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-sm shrink-0 ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
                : 'bg-white border-slate-900/10 text-slate-900'
            }`}
          >
            {GENSHIN_VARIANT_OPTIONS.map((v) => {
              const active = characterVariant === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setCharacterVariant(v.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                    active
                      ? 'bg-sky-600 text-white shadow-sm'
                      : darkBg
                        ? 'text-slate-300 hover:bg-white/10'
                        : 'text-slate-700 hover:bg-slate-900/8'
                  }`}
                  title={v.description}
                >
                  <span>{v.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Camera Angle Selector (100% Three.js WebGL GPU) */}
        <div
          className={`pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-sm overflow-x-auto max-w-full ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
              : 'bg-white border-slate-900/10 text-slate-900'
          }`}
        >
          {ORBIT_3D_OPTIONS.map((opt) => {
            const active = orbitPreset3D === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectOrbit(opt.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                {opt.id === 'turnaround3' && <Columns3 className="w-3 h-3" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            Estúdio Base
          </button>

          {onOpenProceduralCatalog && (
            <button
              type="button"
              onClick={onOpenProceduralCatalog}
              title="Abrir catálogo dos personagens criados no 3D Procedural 360° (com notas e detalhes)"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
                darkBg
                  ? 'bg-[#0f1928] border-sky-500/40 text-sky-300 hover:bg-slate-800'
                  : 'bg-white border-sky-600/25 text-sky-700 hover:bg-sky-50'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Catálogo 360°
            </button>
          )}
        </div>
      </header>

      {/* Main Unified Three.js WebGL GPU Stage (Pintura 2D, 3 Vistas GPU & Casca 3D 360°) */}
      <GenshinHollowFront3DViewport
        characterVariant={characterVariant}
        paintMode={tab}
        darkBg={darkBg}
        visibleLayers={visibleLayers}
        showRefBackdrop={showRefBackdrop}
        parkClothesAside={parkClothesAside}
        parkHairAside={parkHairAside}
        showFaceLandmarker={showFaceLandmarker}
        explodeAmount={explode3D}
        showWireframe={showWireframe3D}
        openShell3D={openShell3D}
        orbitPreset={orbitPreset3D}
        focusPreset={focus}
        resetSignal={resetSignal3D}
        mouthOpen3D={mouthOpen3D}
        smile3D={smile3D}
        blink3D={blink3D}
        fingerCurl3D={fingerCurl3D}
        thumbPose3D={thumbPose3D}
        armRaise3D={armRaise3D}
        activePropId={activePropId}
        propTransformMode={propTransformMode}
        liveIdle={liveIdle3D}
        onPropTransformModeChange={setPropTransformMode}
        onStatsReady={setMeshStats3D}
        canvasRefOut={webglCanvasRef}
        actionsRefOut={viewportActionsRef}
      />

      {/* Optional Corner Reference PIP */}
      {showRefPip && (
        <div
          className={`fixed top-24 right-4 z-20 w-40 sm:w-48 rounded-xl overflow-hidden border shadow-lg ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-[11px] font-semibold">Ref. Anime Azul 2D</span>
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
            src={genshinFrontImg}
            alt="Referência Anime Casual 2D"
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

      {/* Procedural 3D Props & Transform Gizmo Card */}
      {showObjectsPanel && !dockCollapsed && (
        <div
          className={`fixed bottom-32 left-1/2 -translate-x-1/2 z-20 rounded-xl border shadow-lg px-3 py-2 flex flex-col items-center gap-2 max-w-[min(820px,calc(100vw-24px))] ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {GENSHIN_PROP_OPTIONS.map((opt) => {
              const active = activePropId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setActivePropId(opt.id);
                    if (opt.id === 'none') {
                      setPropTransformMode('off');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-sky-600 text-white'
                      : darkBg
                        ? 'bg-white/8 text-slate-300 hover:bg-white/14'
                        : 'bg-slate-900/6 text-slate-700 hover:bg-slate-900/12'
                  }`}
                >
                  <Package className="w-3 h-3" />
                  {opt.label}
                </button>
              );
            })}
          </div>

          {activePropId !== 'none' && (
            <div
              className={`w-full pt-1.5 border-t flex flex-wrap items-center justify-center gap-1.5 ${
                darkBg ? 'border-white/10' : 'border-slate-900/10'
              }`}
            >
              <span className="text-[10.5px] font-semibold opacity-70 mr-1">Gizmo 3D:</span>
              <button
                type="button"
                onClick={() => setPropTransformMode('off')}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                  propTransformMode === 'off'
                    ? 'bg-slate-700 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                Livre
              </button>
              <button
                type="button"
                onClick={() => setPropTransformMode(propTransformMode === 'translate' ? 'off' : 'translate')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                  propTransformMode === 'translate'
                    ? 'bg-amber-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <Move className="w-3 h-3" />
                Mover (G)
              </button>
              <button
                type="button"
                onClick={() => setPropTransformMode(propTransformMode === 'rotate' ? 'off' : 'rotate')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                  propTransformMode === 'rotate'
                    ? 'bg-amber-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <RotateCw className="w-3 h-3" />
                Girar (R)
              </button>
              <button
                type="button"
                onClick={() => setPropTransformMode(propTransformMode === 'scale' ? 'off' : 'scale')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                  propTransformMode === 'scale'
                    ? 'bg-amber-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <Maximize2 className="w-3 h-3" />
                Escalar (S)
              </button>
              <button
                type="button"
                onClick={() => viewportActionsRef.current?.resetPropTransform()}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                  darkBg ? 'text-slate-300 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                Posição Original
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[min(1040px,calc(100vw-24px))] w-full pointer-events-none flex justify-center">
        <div
          className={`pointer-events-auto rounded-2xl border shadow-lg px-3 py-2 w-fit max-w-full ${
            darkBg ? 'bg-[#0f1928] border-slate-700/70' : 'bg-white border-slate-900/12'
          }`}
        >

            <>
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

                  {/* Step 2: Cutout Clothes Parked Far Aside + Direct Hide */}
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
                    2. Roupa Distante
                  </button>
                  <button
                    type="button"
                    onClick={toggleHideClothes}
                    title={clothesHidden ? 'Mostrar roupa' : 'Ocultar roupa completamente'}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      clothesHidden
                        ? 'bg-rose-600 text-white'
                        : darkBg
                          ? 'text-slate-300 hover:bg-white/10'
                          : 'text-slate-700 hover:bg-slate-900/8'
                    }`}
                  >
                    {clothesHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {clothesHidden ? 'Roupa Oculta' : 'Ocultar Roupa'}
                  </button>

                  {/* Step 3: Cutout Hair Parked Far Aside + Direct Hide */}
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
                    3. Cabelo Distante
                  </button>
                  <button
                    type="button"
                    onClick={toggleHideHair}
                    title={hairHidden ? 'Mostrar cabelo' : 'Ocultar cabelo completamente'}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      hairHidden
                        ? 'bg-rose-600 text-white'
                        : darkBg
                          ? 'text-slate-300 hover:bg-white/10'
                          : 'text-slate-700 hover:bg-slate-900/8'
                    }`}
                  >
                    {hairHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {hairHidden ? 'Cabelo Oculto' : 'Ocultar Cabelo'}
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

                      <button
                        type="button"
                        onClick={() => {
                          setShowObjectsPanel((v) => !v);
                          setShowLayersPanel(false);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          showObjectsPanel || activePropId !== 'none'
                            ? 'bg-amber-600 text-white'
                            : darkBg
                              ? 'text-slate-200 hover:bg-white/10'
                              : 'text-slate-700 hover:bg-slate-900/8'
                        }`}
                      >
                        <Package className="w-3 h-3" />
                        Objetos 3D
                      </button>

                      <button
                        type="button"
                        onClick={() => setLiveIdle3D((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          liveIdle3D
                            ? 'bg-emerald-600 text-white'
                            : darkBg
                              ? 'text-slate-200 hover:bg-white/10'
                              : 'text-slate-700 hover:bg-slate-900/8'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        Pose Viva
                      </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowLayersPanel((v) => !v);
                      setShowObjectsPanel(false);
                    }}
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
                      setVisibleLayers({ ...DEFAULT_GENSHIN_2D_LAYERS });
                      setShowFaceLandmarker(false);
                      setExplode3D(0);
                      setMouthOpen3D(0);
                      setSmile3D(0);
                      setBlink3D(0);
                      setFingerCurl3D(0);
                      setThumbPose3D(0);
                      setArmRaise3D(0);
                      setActivePropId('none');
                      setPropTransformMode('off');
                      setLiveIdle3D(true);
                      setOpenShell3D(false);
                      handleSelectOrbit('fatia8_45');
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
                    onClick={() => viewportActionsRef.current?.captureFourViewAuditSheet()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      darkBg ? 'text-sky-300 hover:bg-sky-500/15' : 'text-sky-700 hover:bg-sky-500/12'
                    }`}
                  >
                    <Camera className="w-3 h-3" />
                    4 Vistas
                  </button>

                  <button
                    type="button"
                    onClick={() => viewportActionsRef.current?.exportGLB()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      darkBg ? 'text-amber-300 hover:bg-amber-500/15' : 'text-amber-700 hover:bg-amber-500/12'
                    }`}
                  >
                    <Download className="w-3 h-3" />
                    GLB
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
            </>
        </div>
      </div>
    </div>
  );
};
