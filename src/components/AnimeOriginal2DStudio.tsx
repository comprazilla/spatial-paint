import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Grid,
  Image as ImageIcon,
  Layers,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_GENSHIN_2D_LAYERS,
  type Genshin2DLayerId,
} from '../engine/genshin2dPainter';
import {
  GENSHIN_PROP_OPTIONS,
  GENSHIN_VARIANT_OPTIONS,
  type GenshinCharacterVariant,
  type StudioPropId,
} from '../engine/genshinCharacterSpec';
import { DEFAULT_ASTRAL_CAPE_LAYER } from '../engine/astralCapeLayer';
import { DEFAULT_CLOTHING_LAYER } from '../engine/clothLayer';
import { DEFAULT_MORPHS, DEFAULT_SKIN_LAYER } from '../engine/deform';
import { DEFAULT_HAIR_LAYER, HAIR_PALETTES } from '../engine/hairLayer';
import { DEFAULT_MAGE_OUTFIT_LAYER } from '../engine/mageOutfitLayer';
import { DEFAULT_SHORTS_LAYER } from '../engine/shortsLayer';
import type {
  AstralCapeLayerState,
  ClothingLayerState,
  HairColorId,
  HairLayerState,
  HairStyleId,
  IsolationPart,
  MageOutfitLayerState,
  MorphState,
  ShortsLayerState,
  SkinLayerState,
} from '../engine/types';
import { BasketballPlayer3DStage } from './BasketballPlayer3DStage';
import {
  EngineZeroBuilderStage,
  type EngineZeroBasePreset,
  type EngineZeroBuilderHandle,
} from './EngineZeroBuilderStage';
import {
  GenshinHollowFront3DViewport,
  type Genshin3DViewportActions,
  type Hollow3DCameraOrbitPreset,
  type Hollow3DFocusPreset,
  type PropTransformMode,
} from './GenshinHollowFront3DViewport';
import { MayaFrontPaintGPUStage } from './MayaFrontPaintGPUStage';
import { SoraAnimeV1Stage } from './SoraAnimeV1Stage';
import { FpsCounterBadge } from './FpsCounterBadge';
import {
  DEFAULT_UNIFIED_LIGHTING,
  DEFAULT_UNIFIED_RIG,
  type EngineStageId,
  type EngineWorkflowStep,
  type UnifiedActionId,
  type UnifiedCameraAngle,
  type UnifiedExpressionPreset,
  type UnifiedFocusId,
  type UnifiedLightingState,
  type UnifiedRigState,
  type UnifiedStageHandle,
  type UnifiedStyleMode,
} from './unifiedEngineTypes';

export interface AnimeOriginal2DLaunchConfig {
  token: number;
  stage?: EngineStageId;
  step?: EngineWorkflowStep;
  characterVariant?: GenshinCharacterVariant;
  focus?: Hollow3DFocusPreset;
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

const STAGE_TABS: Array<{ id: EngineStageId; label: string; short: string }> = [
  { id: 'basketball', label: 'Basquete V3', short: 'Basquete' },
  { id: 'sora', label: 'Sora Anime', short: 'Sora' },
  { id: 'maya', label: 'Maya V1', short: 'Maya' },
  { id: 'indigo', label: 'Índigo 360°', short: 'Índigo' },
  { id: 'engine0', label: 'Engine 0 Builder', short: 'Engine 0' },
];

const STYLE_MODES: Array<{ id: UnifiedStyleMode; label: string }> = [
  { id: 'pintado', label: 'Pintado' },
  { id: 'argila', label: 'Argila' },
  { id: 'zonas', label: 'Zonas' },
  { id: 'normal', label: 'Normal' },
];

const EXPRESSION_PRESETS: Array<{ id: UnifiedExpressionPreset; label: string }> = [
  { id: 'serio', label: 'Sério' },
  { id: 'sorrir', label: 'Sorrir (+Olhos)' },
  { id: 'falando', label: 'Falando (3D)' },
  { id: 'piscar', label: 'Piscar' },
];

const ACTION_PRESETS: Array<{ id: UnifiedActionId; label: string }> = [
  { id: 'idle', label: 'Repouso' },
  { id: 'walk', label: 'Andar' },
  { id: 'jump', label: 'Pular' },
  { id: 'sit', label: 'Sentar' },
  { id: 'clapFront', label: 'Mãos Unidas' },
  { id: 'armsUp', label: 'Posição Y' },
];

const ENGINE0_BASE_PRESETS: Array<{ id: EngineZeroBasePreset; label: string }> = [
  { id: 'base1650', label: '1650v' },
  { id: 'base1100', label: '1100v' },
  { id: 'base650', label: '650v' },
  { id: 'child650', label: 'Infantil' },
  { id: 'astralMage', label: 'Maga' },
];

const ENGINE0_ISOLATION_OPTIONS: Array<{ id: IsolationPart; label: string }> = [
  { id: 'full', label: 'Inteiro' },
  { id: 'head', label: 'Rosto' },
  { id: 'hands', label: 'Mãos' },
  { id: 'arms', label: 'Braços' },
  { id: 'legs', label: 'Pernas' },
  { id: 'feet', label: 'Pés' },
];

const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; label: string }> = [
  { id: 'medio', label: 'Médio' },
  { id: 'curto', label: 'Curto' },
  { id: 'longo', label: 'Longo' },
  { id: 'rabo', label: 'Rabo' },
  { id: 'afro', label: 'Afro' },
  { id: 'chanel2k', label: 'Chanel' },
];

const HAIR_COLOR_OPTIONS: Array<{ id: HairColorId; label: string }> = [
  { id: 'castanho', label: 'Castanho' },
  { id: 'preto', label: 'Preto' },
  { id: 'ruivo', label: 'Ruivo' },
  { id: 'loiro', label: 'Loiro' },
  { id: 'azul', label: 'Azul' },
  { id: 'platinado', label: 'Platinado' },
];

const ENGINE0_FACE_MORPHS: Array<{
  key: keyof MorphState;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'chinHeight', label: 'Altura / Afinar Queixo', min: 0.72, max: 1.28 },
  { key: 'jawWidth', label: 'Largura da Mandíbula', min: 0.72, max: 1.28 },
  { key: 'cheekVolume', label: 'Volume da Bochecha', min: 0.72, max: 1.28 },
  { key: 'eyeSize', label: 'Tamanho dos Olhos', min: 0.78, max: 1.28 },
  { key: 'browArch', label: 'Arco da Sobrancelha', min: 0.72, max: 1.28 },
];

const ENGINE0_BODY_MORPHS: Array<{
  key: keyof MorphState;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'head', label: 'Cabeça (Escala)', min: 0.82, max: 1.24 },
  { key: 'shoulders', label: 'Ombros', min: 0.78, max: 1.28 },
  { key: 'bust', label: 'Busto', min: 0.72, max: 1.38 },
  { key: 'armWidth', label: 'Largura dos Braços', min: 0.74, max: 1.32 },
  { key: 'waist', label: 'Cintura', min: 0.72, max: 1.32 },
  { key: 'belly', label: 'Barriga', min: 0.76, max: 1.36 },
  { key: 'hips', label: 'Quadril', min: 0.78, max: 1.34 },
  { key: 'thighs', label: 'Coxas', min: 0.76, max: 1.34 },
  { key: 'calves', label: 'Panturrilha', min: 0.74, max: 1.34 },
];

export const AnimeOriginal2DStudio: React.FC<AnimeOriginal2DStudioProps> = ({
  open,
  onClose,
  onOpenProceduralCatalog,
  launchConfig,
  onCharacterVariantChange,
}) => {
  // Unified stage + workflow navigation
  const [activeStage, setActiveStage] = useState<EngineStageId>('basketball');
  const [activeStep, setActiveStep] = useState<EngineWorkflowStep>('construcao');
  const [darkBg, setDarkBg] = useState(false);
  const [styleMode, setStyleMode] = useState<UnifiedStyleMode>('pintado');
  const [lighting, setLighting] = useState<UnifiedLightingState>(DEFAULT_UNIFIED_LIGHTING);
  const [rig, setRig] = useState<UnifiedRigState>(DEFAULT_UNIFIED_RIG);

  // Shared visibility & dock state
  const [showHair, setShowHair] = useState(true);
  const [showOutfit, setShowOutfit] = useState(true);
  const [hairBustOnly, setHairBustOnly] = useState(false);
  const [showWireframe, setShowWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [activeAngle, setActiveAngle] = useState<UnifiedCameraAngle>('front');
  const [activeFocus, setActiveFocus] = useState<UnifiedFocusId>('full');
  const [showInspector, setShowInspector] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [triangleCount, setTriangleCount] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Basketball V3 specific construction extras
  const [showRef, setShowRef] = useState(true);
  const [refCropFront, setRefCropFront] = useState(true);
  const [tracingMode, setTracingMode] = useState<'behind' | 'overlay' | 'off'>('off');
  const [tracingOpacity, setTracingOpacity] = useState(0.55);
  const [tracingPanel, setTracingPanel] = useState<'front' | 'diag45'>('front');
  const [showComparisonModal, setShowComparisonModal] = useState(false);

  // Índigo 360° specific state
  const [indigoVariant, setIndigoVariant] = useState<GenshinCharacterVariant>('blue_genshin');
  const [indigoOrbitPreset, setIndigoOrbitPreset] = useState<Hollow3DCameraOrbitPreset>('front0');
  const [indigoFocusPreset, setIndigoFocusPreset] = useState<Hollow3DFocusPreset>('full');
  const [indigoResetSignal, setIndigoResetSignal] = useState(0);
  const [indigoOpenShell, setIndigoOpenShell] = useState(false);
  const [indigoShowRefBackdrop, setIndigoShowRefBackdrop] = useState(false);
  const [indigoParkHairAside, setIndigoParkHairAside] = useState(false);
  const [indigoParkClothesAside, setIndigoParkClothesAside] = useState(false);
  const [indigoShowLandmarks, setIndigoShowLandmarks] = useState(false);
  const [indigoExplode, setIndigoExplode] = useState(0);
  const [indigoPropId, setIndigoPropId] = useState<StudioPropId>('none');
  const [indigoPropMode, setIndigoPropMode] = useState<PropTransformMode>('off');
  const [indigoVisibleLayers] = useState<Record<Genshin2DLayerId, boolean>>(
    DEFAULT_GENSHIN_2D_LAYERS
  );

  // Engine 0 Builder specific state
  const [e0BasePreset, setE0BasePreset] = useState<EngineZeroBasePreset>('base1650');
  const [e0Isolation, setE0Isolation] = useState<IsolationPart>('full');
  const [e0Morphs, setE0Morphs] = useState<MorphState>({ ...DEFAULT_MORPHS });
  const [e0SkinLayer] = useState<SkinLayerState>({ ...DEFAULT_SKIN_LAYER });
  const [e0HairLayer, setE0HairLayer] = useState<HairLayerState>({ ...DEFAULT_HAIR_LAYER });
  const [e0ClothingLayer, setE0ClothingLayer] = useState<ClothingLayerState>({
    ...DEFAULT_CLOTHING_LAYER,
  });
  const [e0ShortsLayer, setE0ShortsLayer] = useState<ShortsLayerState>({
    ...DEFAULT_SHORTS_LAYER,
  });
  const [e0CapeLayer, setE0CapeLayer] = useState<AstralCapeLayerState>({
    ...DEFAULT_ASTRAL_CAPE_LAYER,
  });
  const [e0MageOutfitLayer, setE0MageOutfitLayer] = useState<MageOutfitLayerState>({
    ...DEFAULT_MAGE_OUTFIT_LAYER,
  });

  // Imperative refs to the currently mounted viewport
  const unifiedStageRef = useRef<UnifiedStageHandle | null>(null);
  const engineZeroRef = useRef<EngineZeroBuilderHandle | null>(null);
  const indigoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const indigoActionsRef = useRef<Genshin3DViewportActions | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clear transient status toast after 3.5s
  useEffect(() => {
    if (!statusNote) return;
    const t = window.setTimeout(() => setStatusNote(null), 3500);
    return () => window.clearTimeout(t);
  }, [statusNote]);

  // Honor external launchConfig from Showroom / Character Catalog
  useEffect(() => {
    if (!launchConfig) return;
    if (launchConfig.stage) {
      setActiveStage(launchConfig.stage);
    } else if (launchConfig.characterVariant) {
      setActiveStage('indigo');
      setIndigoVariant(launchConfig.characterVariant);
    }
    if (launchConfig.step) {
      setActiveStep(launchConfig.step);
    }
    if (launchConfig.focus) {
      setIndigoFocusPreset(launchConfig.focus);
      const mappedFocus: UnifiedFocusId =
        launchConfig.focus === 'face' || launchConfig.focus === 'wig'
          ? 'face'
          : launchConfig.focus === 'hands'
          ? 'hands'
          : launchConfig.focus === 'feet'
          ? 'feet'
          : 'full';
      setActiveFocus(mappedFocus);
    }
    if (launchConfig.parkHairAside !== undefined) {
      setIndigoParkHairAside(launchConfig.parkHairAside);
    }
    if (launchConfig.parkClothesAside !== undefined) {
      setIndigoParkClothesAside(launchConfig.parkClothesAside);
    }
    if (launchConfig.showLandmarks !== undefined) {
      setIndigoShowLandmarks(launchConfig.showLandmarks);
    }
  }, [launchConfig]);

  // Helper to get active UnifiedStageHandle
  const getActiveHandle = useCallback((): UnifiedStageHandle | null => {
    if (activeStage === 'engine0') return engineZeroRef.current;
    if (activeStage === 'indigo') return null;
    return unifiedStageRef.current;
  }, [activeStage]);

  const handleSelectStage = useCallback((next: EngineStageId) => {
    setActiveStage(next);
    setAutoRotate(false);
    setActiveAngle(next === 'sora' || next === 'maya' ? 'threeQuarter' : 'front');
    setActiveFocus('full');
    if (next !== 'engine0') {
      setHairBustOnly(false);
    }
  }, []);

  const handleSelectAngle = useCallback(
    (angle: UnifiedCameraAngle) => {
      setActiveAngle(angle);
      setAutoRotate(false);
      if (activeStage === 'indigo') {
        const map: Record<UnifiedCameraAngle, Hollow3DCameraOrbitPreset> = {
          front: 'front0',
          threeQuarter: 'fatia8_45',
          profile: 'side90',
          back: 'back180',
        };
        setIndigoOrbitPreset(map[angle]);
        return;
      }
      getActiveHandle()?.selectAngle(angle);
    },
    [activeStage, getActiveHandle]
  );

  const handleSelectFocus = useCallback(
    (focus: UnifiedFocusId) => {
      setActiveFocus(focus);
      if (activeStage === 'indigo') {
        setIndigoFocusPreset(focus);
        return;
      }
      getActiveHandle()?.selectFocus(focus);
    },
    [activeStage, getActiveHandle]
  );

  const handleZoom = useCallback(
    (factor: number) => {
      if (activeStage === 'indigo') {
        // Trigger focus refresh on indigo if needed
        return;
      }
      getActiveHandle()?.zoomBy(factor);
    },
    [activeStage, getActiveHandle]
  );

  const handleResetCamera = useCallback(() => {
    setAutoRotate(false);
    setActiveAngle('front');
    setActiveFocus('full');
    if (activeStage === 'indigo') {
      setIndigoOrbitPreset('front0');
      setIndigoFocusPreset('full');
      setIndigoResetSignal((s) => s + 1);
      return;
    }
    getActiveHandle()?.resetCamera();
  }, [activeStage, getActiveHandle]);

  const handleExportPng = useCallback(() => {
    if (activeStage === 'indigo') {
      const canvas = indigoCanvasRef.current;
      if (!canvas) return;
      const a = document.createElement('a');
      a.download = `indigo-360-${styleMode}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      return;
    }
    getActiveHandle()?.exportPng();
  }, [activeStage, getActiveHandle, styleMode]);

  const handleToggleHairBustMode = useCallback(() => {
    setHairBustOnly((prev) => {
      const next = !prev;
      if (next) {
        setActiveFocus('face');
        if (activeStage === 'engine0') {
          setE0Isolation('head');
        }
        window.setTimeout(() => {
          if (activeStage === 'indigo') {
            setIndigoFocusPreset('wig');
          } else {
            getActiveHandle()?.selectFocus('face');
          }
        }, 40);
      } else {
        setActiveFocus('full');
        if (activeStage === 'engine0') {
          setE0Isolation('full');
        }
        window.setTimeout(() => {
          if (activeStage === 'indigo') {
            setIndigoFocusPreset('full');
          } else {
            getActiveHandle()?.selectFocus('full');
          }
        }, 40);
      }
      return next;
    });
  }, [activeStage, getActiveHandle]);

  // Apply expression preset uniformly across all 5 characters
  const applyExpressionPreset = useCallback((preset: UnifiedExpressionPreset) => {
    setRig((prev) => {
      if (preset === 'serio') {
        return { ...prev, expression: preset, smile: 0, mouthOpen: 0, blink: 0 };
      }
      if (preset === 'sorrir') {
        return { ...prev, expression: preset, smile: 0.82, mouthOpen: 0.14, blink: 0.08 };
      }
      if (preset === 'falando') {
        return { ...prev, expression: preset, smile: 0.25, mouthOpen: 0.56, blink: 0 };
      }
      return { ...prev, expression: preset, smile: 0.12, mouthOpen: 0, blink: 0.96 };
    });
  }, []);

  const applyActionPreset = useCallback((action: UnifiedActionId) => {
    setRig((prev) => ({
      ...prev,
      action,
      paused: false,
      armPose: action === 'armsUp' ? 1 : action === 'idle' ? 0 : prev.armPose,
    }));
  }, []);

  const handleResetRig = useCallback(() => {
    setRig({ ...DEFAULT_UNIFIED_RIG });
  }, []);

  const handleEngine0ImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (activeStage !== 'engine0') {
        setActiveStage('engine0');
      }
      const handle = engineZeroRef.current;
      if (!handle) {
        setStatusNote('Abra a aba Engine 0 Builder para importar a malha.');
        return;
      }
      try {
        const msg = await handle.importMeshFile(file);
        setStatusNote(msg);
      } catch (err) {
        setStatusNote(
          err instanceof Error ? `Erro ao importar: ${err.message}` : 'Falha ao importar malha.'
        );
      }
    },
    [activeStage]
  );

  // Sync Tailwind dark class when inside Engine 360°
  if (!open) return null;

  const surfaceCls = darkBg
    ? 'bg-[#0f1726]/95 border-slate-700/80 text-slate-100'
    : 'bg-white/95 border-slate-200/95 text-slate-900';

  const mutedTextCls = darkBg ? 'text-slate-400' : 'text-slate-500';
  const subtleBtnCls = darkBg
    ? 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700/80'
    : 'bg-slate-100 hover:bg-slate-200/90 text-slate-700 border-slate-200';
  const dividerCls = darkBg ? 'bg-slate-700/80' : 'bg-slate-200';

  // Build visible layers for Índigo respecting unified showHair / showOutfit toggles
  const indigoEffectiveLayers: Record<Genshin2DLayerId, boolean> = {
    ...indigoVisibleLayers,
    backHair: showHair,
    frontHair: showHair,
    cropTop: showOutfit,
    shorts: showOutfit,
  };

  // Compute live Indigo armRaise & pose animation mapping from unified rig
  const indigoArmRaise =
    rig.action === 'armsUp'
      ? 1
      : rig.action === 'clapFront'
      ? 0.48
      : rig.armPose;

  return (
    <div
      className={`fixed inset-0 z-50 w-screen h-screen overflow-hidden select-none ${
        darkBg ? 'bg-[#0b111d] text-slate-100' : 'bg-[#f4f1ea] text-slate-900'
      }`}
    >
      {/* Hidden file input for Engine 0 (.GLB / .GLTF / .JSON) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.json"
        className="hidden"
        onChange={handleEngine0ImportFile}
      />

      {/* ═══════════════════════════════════════════════════════════════════
          SINGLE ACTIVE 3D VIEWPORT (only 1 WebGL context alive at a time)
         ═══════════════════════════════════════════════════════════════════ */}
      <div className="absolute inset-0 w-full h-full">
        {activeStage === 'basketball' && (
          <BasketballPlayer3DStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            showRef={showRef}
            refCropFront={refCropFront}
            onToggleRefCrop={() => setRefCropFront((v) => !v)}
            onCloseRef={() => setShowRef(false)}
            tracingMode={tracingMode}
            tracingOpacity={tracingOpacity}
            tracingPanel={tracingPanel}
            showComparisonModal={showComparisonModal}
            onCloseComparisonModal={() => setShowComparisonModal(false)}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'sora' && (
          <SoraAnimeV1Stage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'maya' && (
          <MayaFrontPaintGPUStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'indigo' && (
          <GenshinHollowFront3DViewport
            characterVariant={indigoVariant}
            paintMode="painted"
            darkBg={darkBg}
            visibleLayers={indigoEffectiveLayers}
            showRefBackdrop={indigoShowRefBackdrop}
            parkClothesAside={indigoParkClothesAside}
            parkHairAside={indigoParkHairAside}
            showFaceLandmarker={indigoShowLandmarks}
            explodeAmount={indigoExplode}
            showWireframe={showWireframe}
            openShell3D={indigoOpenShell}
            orbitPreset={indigoOrbitPreset}
            focusPreset={indigoFocusPreset}
            resetSignal={indigoResetSignal}
            mouthOpen3D={rig.mouthOpen}
            smile3D={rig.smile}
            blink3D={rig.blink}
            fingerCurl3D={rig.fingerCurl}
            thumbPose3D={rig.fingerCurl * 0.7}
            armRaise3D={indigoArmRaise}
            activePropId={indigoPropId}
            propTransformMode={indigoPropMode}
            liveIdle={!rig.paused}
            styleMode={styleMode}
            lightAngleDeg={lighting.lightAngleDeg}
            shadowStrength={lighting.shadowStrength}
            onPropTransformModeChange={setIndigoPropMode}
            onStatsReady={(s) => setTriangleCount(s.triangles)}
            canvasRefOut={indigoCanvasRef}
            actionsRefOut={indigoActionsRef}
          />
        )}

        {activeStage === 'engine0' && (
          <EngineZeroBuilderStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            morphs={e0Morphs}
            basePreset={e0BasePreset}
            isolationPart={e0Isolation}
            skinLayer={e0SkinLayer}
            hairLayer={e0HairLayer}
            showHair={showHair}
            hairBustOnly={hairBustOnly}
            showOutfit={showOutfit}
            clothingLayer={e0ClothingLayer}
            shortsLayer={e0ShortsLayer}
            capeLayer={e0CapeLayer}
            mageOutfitLayer={e0MageOutfitLayer}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            onTriangleCountChange={setTriangleCount}
            onStatusMessage={setStatusNote}
            stageRef={engineZeroRef}
          />
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          UNIFIED TOP BAR (Stage Selector · Sequential Stepper · Style · Showroom)
         ═══════════════════════════════════════════════════════════════════ */}
      <header className="fixed top-3 left-3 right-3 z-30 pointer-events-none flex items-center justify-between gap-2">
        <div
          className={`pointer-events-auto w-full flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border shadow-sm ${surfaceCls}`}
        >
          {/* Left: Character / Engine Selector + Live Tri Count */}
          <div className="flex items-center gap-1 flex-wrap">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
              {STAGE_TABS.map((tab) => {
                const active = activeStage === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectStage(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? tab.id === 'engine0'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-amber-500 text-white shadow-xs'
                        : darkBg
                        ? 'text-slate-300 hover:bg-slate-700/70'
                        : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {tab.short}
                  </button>
                );
              })}
            </div>
            <span className={`hidden xl:inline text-[10px] font-mono px-1.5 ${mutedTextCls}`}>
              {triangleCount > 0 ? `${triangleCount.toLocaleString('pt-BR')} tris` : '360°'}
            </span>
          </div>

          {/* Center: Continuous Sequential Workflow Stepper (1 -> 2 -> 3) */}
          <nav
            aria-label="Etapas da Engine 360°"
            className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-500/10"
          >
            {(
              [
                {
                  id: 'construcao' as const,
                  num: '1',
                  label: activeStage === 'engine0' ? 'Builder' : 'Construção',
                },
                { id: 'expressoes_poses' as const, num: '2', label: 'Expressões & Poses' },
                { id: 'cabelo_outfit' as const, num: '3', label: 'Cabelo & Outfit' },
              ] as const
            ).map((step, idx) => {
              const active = activeStep === step.id;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStep(step.id);
                      setShowInspector(true);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-sky-600 text-white shadow-xs'
                        : darkBg
                        ? 'text-slate-300 hover:bg-slate-700/70'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-4 h-4 rounded text-[10px] font-extrabold ${
                        active
                          ? 'bg-white/20 text-white'
                          : darkBg
                          ? 'bg-slate-700 text-slate-300'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {step.num}
                    </span>
                    <span>{step.label}</span>
                  </button>
                  {idx < 2 && (
                    <ChevronRight className={`w-3 h-3 shrink-0 ${mutedTextCls}`} />
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {/* Right: Style Mode + Theme + Showroom */}
          <div className="flex items-center gap-1.5">
            <div className="hidden md:flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
              {STYLE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStyleMode(m.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    styleMode === m.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : darkBg
                      ? 'text-slate-300 hover:bg-slate-700/70'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {onOpenProceduralCatalog && (
              <button
                type="button"
                onClick={onOpenProceduralCatalog}
                title="Abrir catálogo de personagens"
                className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${subtleBtnCls}`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Catálogo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkBg((v) => !v)}
              title={darkBg ? 'Modo Claro' : 'Modo Escuro'}
              className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${subtleBtnCls}`}
            >
              {darkBg ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Voltar ao Studio Base (Showroom)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shadow-xs"
            >
              <span>Showroom</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Transient Status Toast */}
      {statusNote && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold shadow-lg pointer-events-none">
          {statusNote}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          SINGLE CONTEXT-AWARE SEQUENTIAL RIGHT INSPECTOR
         ═══════════════════════════════════════════════════════════════════ */}
      {showInspector && (
        <aside
          className={`fixed top-16 right-3 z-25 w-[292px] max-h-[calc(100vh-146px)] overflow-y-auto rounded-xl border shadow-lg p-3 space-y-3 ${surfaceCls}`}
        >
          {/* Inspector Header */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-500/15">
            <div className="flex items-center gap-1.5 min-w-0">
              {activeStep === 'construcao' && <Box className="w-4 h-4 text-amber-500 shrink-0" />}
              {activeStep === 'expressoes_poses' && (
                <Sliders className="w-4 h-4 text-sky-500 shrink-0" />
              )}
              {activeStep === 'cabelo_outfit' && (
                <Scissors className="w-4 h-4 text-indigo-500 shrink-0" />
              )}
              <h2 className="text-xs font-bold truncate">
                {activeStep === 'construcao'
                  ? activeStage === 'engine0'
                    ? '1. Personagem Builder (Engine 0)'
                    : '1. Construção & Inspeção 3D'
                  : activeStep === 'expressoes_poses'
                  ? '2. Expressões & Poses (Rig)'
                  : '3. Cabelo & Outfit'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowInspector(false)}
              title="Ocultar painel"
              className={`p-1 rounded-md cursor-pointer ${mutedTextCls} hover:bg-slate-500/15`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* ─────────────────────────────────────────────────────────────────
              STEP 1: CONSTRUÇÃO / ENGINE 0 BUILDER
             ───────────────────────────────────────────────────────────────── */}
          {activeStep === 'construcao' && (
            <div className="space-y-3">
              {/* Mobile/compact Style Mode selector */}
              <div className="md:hidden">
                <div className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${mutedTextCls}`}>
                  Acabamento
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {STYLE_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setStyleMode(m.id)}
                      className={`py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                        styleMode === m.id
                          ? 'bg-indigo-600 text-white'
                          : subtleBtnCls
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lighting & Shadow Controls (consistent across all 5 characters) */}
              <div className="space-y-2">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  Iluminação & Sombra 3D
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Ângulo da Luz</span>
                    <span className="font-mono">{Math.round(lighting.lightAngleDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={2}
                    value={lighting.lightAngleDeg}
                    onChange={(e) =>
                      setLighting((p) => ({ ...p, lightAngleDeg: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Intensidade da Sombra</span>
                    <span className="font-mono">{Math.round(lighting.shadowStrength * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.6}
                    step={0.05}
                    value={lighting.shadowStrength}
                    onChange={(e) =>
                      setLighting((p) => ({ ...p, shadowStrength: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* ENGINE 0 BUILDER SECTION */}
              {activeStage === 'engine0' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  {/* Import Mesh Button (.GLB / .JSON) */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Importar Malha Pronta (Mãos, Pés, Cabelos, Corpo)
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importar .GLB / .JSON</span>
                    </button>
                  </div>

                  {/* Base Presets */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Malha Base Anatômica
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {ENGINE0_BASE_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setE0BasePreset(p.id)}
                          className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                            e0BasePreset === p.id
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : subtleBtnCls
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Isolation */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Isolamento Anatômico
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {ENGINE0_ISOLATION_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setE0Isolation(opt.id);
                            if (opt.id === 'head') setActiveFocus('face');
                            else if (opt.id === 'hands') setActiveFocus('hands');
                            else if (opt.id === 'feet') setActiveFocus('feet');
                            else setActiveFocus('full');
                          }}
                          className={`py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                            e0Isolation === opt.id
                              ? 'bg-sky-600 text-white border-sky-500'
                              : subtleBtnCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Face Morphs */}
                  <div className="space-y-2 pt-2 border-t border-slate-500/15">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                        Feições Faciais (Engine 0)
                      </span>
                      <button
                        type="button"
                        onClick={() => setE0Morphs({ ...DEFAULT_MORPHS })}
                        className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Resetar
                      </button>
                    </div>
                    {ENGINE0_FACE_MORPHS.map((m) => (
                      <label key={m.key} className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-medium">
                          <span>{m.label}</span>
                          <span className="font-mono">{Math.round(e0Morphs[m.key] * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={m.min}
                          max={m.max}
                          step={0.01}
                          value={e0Morphs[m.key]}
                          onChange={(e) =>
                            setE0Morphs((prev) => ({
                              ...prev,
                              [m.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-emerald-500 cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Body Morphs */}
                  <div className="space-y-2 pt-2 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Anatomia Corporal (Female Base)
                    </div>
                    {ENGINE0_BODY_MORPHS.map((m) => (
                      <label key={m.key} className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-medium">
                          <span>{m.label}</span>
                          <span className="font-mono">{Math.round(e0Morphs[m.key] * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={m.min}
                          max={m.max}
                          step={0.01}
                          value={e0Morphs[m.key]}
                          onChange={(e) =>
                            setE0Morphs((prev) => ({
                              ...prev,
                              [m.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-emerald-500 cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* BASKETBALL V3 SPECIFIC EXTRAS */}
              {activeStage === 'basketball' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-500/15">
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                    Referência & Papel Vegetal V3
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowRef((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        showRef
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Ref. 1:1</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowComparisonModal(true)}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${subtleBtnCls}`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>V1 / V2 / V3</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Papel Vegetal 1:1</span>
                      <div className="flex gap-1">
                        {(['behind', 'overlay', 'off'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setTracingMode(m)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              tracingMode === m
                                ? 'bg-amber-500 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {m === 'behind' ? 'Atrás' : m === 'overlay' ? 'Sobre' : 'Off'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {tracingMode !== 'off' && (
                      <div className="space-y-1.5">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setTracingPanel('front');
                              handleSelectAngle('front');
                            }}
                            className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                              tracingPanel === 'front'
                                ? 'bg-sky-600 text-white border-sky-500'
                                : subtleBtnCls
                            }`}
                          >
                            Frente 0°
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTracingPanel('diag45');
                              handleSelectAngle('threeQuarter');
                            }}
                            className={`flex-1 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                              tracingPanel === 'diag45'
                                ? 'bg-sky-600 text-white border-sky-500'
                                : subtleBtnCls
                            }`}
                          >
                            Diagonal 3/4
                          </button>
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={tracingOpacity}
                          onChange={(e) => setTracingOpacity(Number(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ÍNDIGO 360° SPECIFIC EXTRAS */}
              {activeStage === 'indigo' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-500/15">
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                    Opções Índigo 360°
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {GENSHIN_VARIANT_OPTIONS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setIndigoVariant(v.id);
                          onCharacterVariantChange?.(v.id);
                        }}
                        className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                          indigoVariant === v.id
                            ? 'bg-sky-600 text-white border-sky-500'
                            : subtleBtnCls
                        }`}
                      >
                        {v.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIndigoOpenShell((v) => !v)}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoOpenShell ? 'bg-amber-500 text-white border-amber-400' : subtleBtnCls
                      }`}
                    >
                      Casca Aberta
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setIndigoOrbitPreset((p) =>
                          p === 'turnaround3' ? 'front0' : 'turnaround3'
                        )
                      }
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoOrbitPreset === 'turnaround3'
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      3 Vistas GPU
                    </button>
                    <button
                      type="button"
                      onClick={() => setIndigoShowRefBackdrop((v) => !v)}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoShowRefBackdrop
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      Ref. no Fundo
                    </button>
                    <button
                      type="button"
                      onClick={() => setIndigoShowLandmarks((v) => !v)}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoShowLandmarks
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      Landmarks
                    </button>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Explodir Camadas</span>
                      <span className="font-mono">{Math.round(indigoExplode * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={indigoExplode}
                      onChange={(e) => setIndigoExplode(Number(e.target.value))}
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => indigoActionsRef.current?.exportGLB()}
                    className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar GLB 3D</span>
                  </button>
                </div>
              )}

              {/* SORA / MAYA QUICK NOTE */}
              {(activeStage === 'sora' || activeStage === 'maya') && (
                <div className="pt-2 border-t border-slate-500/15 space-y-2">
                  <div className={`text-[11px] leading-relaxed ${mutedTextCls}`}>
                    {activeStage === 'sora'
                      ? 'Malha contínua 3D sem emendas com olhos côncavos, 5 dedos nas mãos e pés e controle de luz/sombra unificado.'
                      : 'Malha contínua 360° Fortiche com jaqueta, coturnos, iluminação direcional e rig de pose/expressão ao vivo.'}
                  </div>
                </div>
              )}

              {/* Sequential Footer -> Step 2 */}
              <div className="pt-2 border-t border-slate-500/15">
                <button
                  type="button"
                  onClick={() => setActiveStep('expressoes_poses')}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  <span>Avançar: Expressões & Poses</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────────
              STEP 2: EXPRESSÕES & POSES (100% CONSISTENT ACROSS ALL 5 STAGES)
             ───────────────────────────────────────────────────────────────── */}
          {activeStep === 'expressoes_poses' && (
            <div className="space-y-3">
              {/* Facial Expressions */}
              <div className="space-y-1.5">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  Expressões Faciais (Boca 3D + Olhos)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPRESSION_PRESETS.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => applyExpressionPreset(ex.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        rig.expression === ex.id
                          ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                          : subtleBtnCls
                      }`}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Poses & Movements */}
              <div className="space-y-1.5 pt-2 border-t border-slate-500/15">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  Poses & Movimentos
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ACTION_PRESETS.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => applyActionPreset(act.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        rig.action === act.id
                          ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                          : subtleBtnCls
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>

                {/* Pause + Pose Scrub Slider (just like Sora, on ALL characters!) */}
                <div
                  className={`mt-2 p-2 rounded-lg border space-y-2 ${
                    darkBg
                      ? 'bg-slate-900/70 border-slate-700/80'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">Teste Manual da Pose</span>
                    <button
                      type="button"
                      onClick={() => setRig((p) => ({ ...p, paused: !p.paused }))}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                        rig.paused
                          ? 'bg-amber-500 text-white'
                          : 'bg-sky-600 text-white'
                      }`}
                    >
                      {rig.paused ? (
                        <>
                          <Play className="w-3 h-3" />
                          <span>Continuar</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3 h-3" />
                          <span>Pausar</span>
                        </>
                      )}
                    </button>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-medium">
                      <span>Deslizar Pose ({rig.paused ? 'Pausado' : 'Ao Vivo'})</span>
                      <span className="font-mono">{Math.round(rig.poseScrub * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={rig.poseScrub}
                      onChange={(e) =>
                        setRig((p) => ({
                          ...p,
                          paused: true,
                          poseScrub: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-indigo-500 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-medium">
                      <span>Braços (Repouso → Pose V/Y)</span>
                      <span className="font-mono">{Math.round(rig.armPose * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={rig.armPose}
                      onChange={(e) =>
                        setRig((p) => ({
                          ...p,
                          action: p.action === 'armsUp' ? 'idle' : p.action,
                          armPose: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-indigo-500 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Fine Rig Sliders (Head Neck Yaw/Pitch + Face + Fingers) */}
              <div className="space-y-2 pt-2 border-t border-slate-500/15">
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                    Pescoço, Rosto & 5 Dedos
                  </span>
                  <button
                    type="button"
                    onClick={handleResetRig}
                    className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Resetar Rig
                  </button>
                </div>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Giro do Pescoço (Yaw)</span>
                    <span className="font-mono">{Math.round(rig.headYaw * 36)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={rig.headYaw}
                    onChange={(e) => setRig((p) => ({ ...p, headYaw: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Inclinar Cabeça (Pitch)</span>
                    <span className="font-mono">{Math.round(rig.headPitch * 24)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={rig.headPitch}
                    onChange={(e) => setRig((p) => ({ ...p, headPitch: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Sorriso + Pálpebra Inferior</span>
                    <span className="font-mono">{Math.round(rig.smile * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={-0.4}
                    max={1}
                    step={0.02}
                    value={rig.smile}
                    onChange={(e) => setRig((p) => ({ ...p, smile: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Abrir Boca 3D</span>
                    <span className="font-mono">{Math.round(rig.mouthOpen * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={rig.mouthOpen}
                    onChange={(e) => setRig((p) => ({ ...p, mouthOpen: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Piscar Olhos</span>
                    <span className="font-mono">{Math.round(rig.blink * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={rig.blink}
                    onChange={(e) => setRig((p) => ({ ...p, blink: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Direção do Olhar</span>
                    <span className="font-mono">{rig.eyeGazeX.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.04}
                    value={rig.eyeGazeX}
                    onChange={(e) => setRig((p) => ({ ...p, eyeGazeX: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Dobrar 5 Dedos (Punho 3D)</span>
                    <span className="font-mono">{Math.round(rig.fingerCurl * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={rig.fingerCurl}
                    onChange={(e) => setRig((p) => ({ ...p, fingerCurl: Number(e.target.value) }))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* Sequential Footer: <- Step 1 | Step 3 -> */}
              <div className="pt-2 border-t border-slate-500/15 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveStep('construcao')}
                  className={`inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Construção</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStep('cabelo_outfit')}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  <span>Cabelo & Outfit</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────────
              STEP 3: CABELO & OUTFIT (including Lightweight Hair Bust Studio)
             ───────────────────────────────────────────────────────────────── */}
          {activeStep === 'cabelo_outfit' && (
            <div className="space-y-3">
              {/* Hair Studio (Em Construção — Só Busto Leve) */}
              <div
                className={`p-2.5 rounded-lg border space-y-2 ${
                  darkBg
                    ? 'bg-indigo-950/40 border-indigo-500/30'
                    : 'bg-indigo-50/80 border-indigo-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    Estúdio de Cabelo (Em Construção)
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-600/15 text-indigo-700 dark:text-indigo-300">
                    Só Busto
                  </span>
                </div>
                <p className={`text-[11px] leading-snug ${mutedTextCls}`}>
                  Isola o busto/cabeça para testar cabelos genéricos com baixo consumo de memória.
                </p>
                <button
                  type="button"
                  onClick={handleToggleHairBustMode}
                  className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    hairBustOnly
                      ? 'bg-indigo-600 text-white'
                      : darkBg
                      ? 'bg-slate-800 text-indigo-300 hover:bg-slate-700 border border-indigo-500/30'
                      : 'bg-white text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{hairBustOnly ? 'Modo Só Busto Ativo (Voltar Inteiro)' : 'Ativar Modo Só Busto'}</span>
                </button>
              </div>

              {/* Universal Hair & Outfit Toggles */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowHair((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                    showHair
                      ? 'bg-amber-600 text-white border-amber-500'
                      : subtleBtnCls
                  }`}
                >
                  {showHair ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Cabelo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowOutfit((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                    showOutfit
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : subtleBtnCls
                  }`}
                >
                  {showOutfit ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Roupa</span>
                </button>
              </div>

              {/* ENGINE 0 HAIR & GARMENTS */}
              {activeStage === 'engine0' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Estilo de Cabelo (StudioHair2D)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {HAIR_STYLE_OPTIONS.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setE0HairLayer((p) => ({ ...p, enabled: true, style: h.id }))}
                          className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                            e0HairLayer.style === h.id
                              ? 'bg-amber-500 text-white border-amber-400'
                              : subtleBtnCls
                          }`}
                        >
                          {h.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Cor do Cabelo
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {HAIR_COLOR_OPTIONS.map((c) => {
                        const mid = HAIR_PALETTES[c.id]?.mid;
                        const swatch = mid ? `rgb(${mid[0]}, ${mid[1]}, ${mid[2]})` : '#5a3a28';
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setE0HairLayer((p) => ({ ...p, color: c.id }))}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                              e0HairLayer.color === c.id
                                ? 'bg-sky-600 text-white border-sky-500'
                                : subtleBtnCls
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                              style={{ backgroundColor: swatch }}
                            />
                            <span className="truncate">{c.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-medium">
                      <span>Volume do Cabelo</span>
                      <span className="font-mono">{Math.round(e0HairLayer.volume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={e0HairLayer.volume}
                      onChange={(e) =>
                        setE0HairLayer((p) => ({ ...p, volume: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </label>

                  <div className="space-y-1.5 pt-2 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Peças de Roupa Ajustáveis (Tecido Dinâmico)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setE0ClothingLayer((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          e0ClothingLayer.enabled
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : subtleBtnCls
                        }`}
                      >
                        Regata
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setE0ShortsLayer((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          e0ShortsLayer.enabled
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : subtleBtnCls
                        }`}
                      >
                        Shorts
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setE0CapeLayer((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          e0CapeLayer.enabled
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : subtleBtnCls
                        }`}
                      >
                        Capa Astral
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setE0MageOutfitLayer((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          e0MageOutfitLayer.enabled
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : subtleBtnCls
                        }`}
                      >
                        Outfit Maga
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ÍNDIGO SEPARATION & PROPS */}
              {activeStage === 'indigo' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-500/15">
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                    Inspeção de Peças & Acessórios
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIndigoParkHairAside((v) => !v)}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoParkHairAside
                          ? 'bg-amber-500 text-white border-amber-400'
                          : subtleBtnCls
                      }`}
                    >
                      Separar Cabelo
                    </button>
                    <button
                      type="button"
                      onClick={() => setIndigoParkClothesAside((v) => !v)}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        indigoParkClothesAside
                          ? 'bg-amber-500 text-white border-amber-400'
                          : subtleBtnCls
                      }`}
                    >
                      Separar Roupa
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Acessórios / Props 3D
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {GENSHIN_PROP_OPTIONS.map((prop) => (
                        <button
                          key={prop.id}
                          type="button"
                          onClick={() => setIndigoPropId(prop.id)}
                          className={`py-1 px-2 rounded-md text-[10px] font-bold border cursor-pointer truncate ${
                            indigoPropId === prop.id
                              ? 'bg-sky-600 text-white border-sky-500'
                              : subtleBtnCls
                          }`}
                        >
                          {prop.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Sequential Footer <- Step 2 */}
              <div className="pt-2 border-t border-slate-500/15">
                <button
                  type="button"
                  onClick={() => setActiveStep('expressoes_poses')}
                  className={`w-full inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg border text-xs font-bold cursor-pointer ${subtleBtnCls}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Voltar: Expressões & Poses</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          UNIFIED COMPACT BOTTOM DOCK (Angles · Focus · Luz & Sombra · Tools)
         ═══════════════════════════════════════════════════════════════════ */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[97vw] pointer-events-auto">
        {dockCollapsed ? (
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border shadow-md text-xs font-bold cursor-pointer ${surfaceCls}`}
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Controles 360°</span>
          </button>
        ) : (
          <div
            className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-3 py-2 rounded-2xl border shadow-md ${surfaceCls}`}
          >
            {/* Collapse Dock */}
            <button
              type="button"
              onClick={() => setDockCollapsed(true)}
              title="Recolher barra inferior"
              className={`p-1 rounded-md cursor-pointer ${mutedTextCls} hover:bg-slate-500/15`}
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {/* Camera Angles */}
            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'front' as const, label: '0°' },
                  { id: 'threeQuarter' as const, label: '3/4' },
                  { id: 'profile' as const, label: '90°' },
                  { id: 'back' as const, label: '180°' },
                ] as const
              ).map((ang) => (
                <button
                  key={ang.id}
                  type="button"
                  onClick={() => handleSelectAngle(ang.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    activeAngle === ang.id && !autoRotate
                      ? 'bg-sky-600 text-white'
                      : darkBg
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {ang.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                title="Girar 360° automaticamente"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  autoRotate
                    ? 'bg-amber-500 text-white'
                    : darkBg
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <RotateCw className="w-3 h-3" />
                <span>360°</span>
              </button>
            </div>

            <div className={`h-4 w-px ${dividerCls}`} />

            {/* Camera Focus */}
            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'full' as const, label: 'Completo' },
                  { id: 'face' as const, label: 'Rosto' },
                  { id: 'hands' as const, label: 'Mãos' },
                  { id: 'feet' as const, label: 'Pés' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleSelectFocus(f.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    activeFocus === f.id
                      ? 'bg-amber-500 text-white'
                      : darkBg
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className={`h-4 w-px ${dividerCls}`} />

            {/* Inline Lighting & Shadow Sliders (ALWAYS visible on every character!) */}
            <div className="flex items-center gap-2.5 px-1">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                <span className={mutedTextCls}>Luz ({Math.round(lighting.lightAngleDeg)}°)</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={3}
                  value={lighting.lightAngleDeg}
                  onChange={(e) =>
                    setLighting((p) => ({ ...p, lightAngleDeg: Number(e.target.value) }))
                  }
                  className="w-16 accent-amber-500 cursor-pointer"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                <span className={mutedTextCls}>Sombra</span>
                <input
                  type="range"
                  min={0.3}
                  max={1.6}
                  step={0.05}
                  value={lighting.shadowStrength}
                  onChange={(e) =>
                    setLighting((p) => ({ ...p, shadowStrength: Number(e.target.value) }))
                  }
                  className="w-14 accent-amber-500 cursor-pointer"
                />
              </label>
            </div>

            <div className={`h-4 w-px ${dividerCls}`} />

            {/* Utilities: Zoom, Reset, Wireframe, Inspector, PNG */}
            <div className="flex items-center gap-1">
              {activeStage !== 'indigo' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleZoom(0.84)}
                    title="Aproximar Zoom"
                    className={`p-1.5 rounded-lg border cursor-pointer ${subtleBtnCls}`}
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleZoom(1.19)}
                    title="Afastar Zoom"
                    className={`p-1.5 rounded-lg border cursor-pointer ${subtleBtnCls}`}
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleResetCamera}
                title="Resetar Câmera"
                className={`p-1.5 rounded-lg border cursor-pointer ${subtleBtnCls}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowWireframe((v) => !v)}
                title="Mostrar / Ocultar Malha 3D"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  showWireframe
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : subtleBtnCls
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>Malha</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInspector((v) => !v)}
                title="Abrir / Ocultar Painel Lateral"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  showInspector
                    ? 'bg-amber-500 text-white border-amber-400'
                    : subtleBtnCls
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Painel</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                title="Baixar PNG"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live FPS Counter (Bottom-Right) */}
      <FpsCounterBadge darkBg={darkBg} />
    </div>
  );
};
