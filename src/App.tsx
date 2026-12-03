import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Box,
  Download,
  FileCode2,
  FlipHorizontal2,
  Gauge,
  Grid2x2,
  Image as ImageIcon,
  Info,
  Layers,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Shirt,
  Sparkles,
  Sun,
  Upload,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import charRefImg from './assets/images/character_hair_ref_1796142065326.jpg';
import armRefTposeImg from './assets/images/arm_ref_tpose_1796219535623.jpg';
import armRefClapFrontImg from './assets/images/arm_ref_clap_front_1796219535122.jpg';
import armRefPalmsUpRiseImg from './assets/images/arm_ref_palms_up_rise_1796219535811.jpg';
import armRefOverheadClapImg from './assets/images/arm_ref_overhead_clap_1796219536680.jpg';
import armRefHeartHeadImg from './assets/images/arm_ref_heart_head_1796219538268.jpg';
import mannequinOverheadMeshImg from './assets/images/mannequin_overhead_mesh_1796225451818.jpg';
import mannequinOverheadBackImg from './assets/images/mannequin_overhead_back_1796226055793.jpg';
import animeChar2dRefImg from './assets/images/anime_tpose_bald_ref_1796235331769.jpg';
import { AnalysisDrawer } from './components/AnalysisDrawer';
import { AnimeRebuildV2Lab } from './v2/AnimeRebuildV2Lab';
import { FaceControlsPanel, type FaceModelOption } from './components/FaceControlsPanel';
import { HandControlsPanel } from './components/HandControlsPanel';
import {
  loadOrGetAnime2KFaceBundle,
  getCachedAnime2KFaceBundle,
  setCachedAnime2KFaceBundle,
} from './v2/animeFaceBundle';
import type { FaceArtProfile } from './engine/renderer2d';
import {
  HoneycombNav,
  type HoneycombRootId,
  type InspectorSectionId,
} from './components/HoneycombNav';
import {
  CLOTH_PALETTES,
  createTankTopShell,
  DEFAULT_CLOTHING_LAYER,
  type TankTopShell,
  updateTankTopPose,
} from './engine/clothLayer';
import {
  applyMorphsAndAction,
  clamp,
  DEFAULT_MORPHS,
  DEFAULT_SKIN_LAYER,
  getActionCyclePeriod,
  getActionPhaseLabel,
} from './engine/deform';
import { StudioHair2D } from './engine/hair2d';
import { DEFAULT_HAIR_LAYER, HAIR_PALETTES } from './engine/hairLayer';
import {
  buildSelectiveSuaveCC,
  DEFAULT_FACE_POSE,
  DEFAULT_HAND_POSE,
  FACE_PRESETS,
  HAND_PRESETS,
  rebuildDigitTipsAndNails,
  refineHandRegion,
  refineLightweightAnatomicalTPoseBase,
} from './engine/handRig';
import {
  analyzeShell,
  bakeSmoothShell,
  buildMeshFromPackedJSON,
  decimateShellForExport,
  FEMALE_BASE_1650_URL,
  packShellToHalfJSON,
  parseGLBArrayBuffer,
  rebakeShellRig,
} from './engine/meshEngine';
import {
  EYE_IRIS_COLORS,
  PALETTES,
  SHEET_SPECS,
  shortestDelta,
  SKIN_TONES,
  StudioRenderer2D,
  wrap360,
} from './engine/renderer2d';
import { StudioRenderer3D } from './engine/renderer3d';
import { createScalpShell, type ScalpShell, updateScalpPose } from './engine/scalpLayer';
import {
  createShortsShell,
  DEFAULT_SHORTS_LAYER,
  SHORTS_PALETTES,
  type ShortsShell,
  updateShortsPose,
} from './engine/shortsLayer';
import type {
  ActionType,
  CameraFocusId,
  CameraPresetId,
  ClothingColorId,
  ClothingLayerState,
  EyeColorId,
  FaceExpressionId,
  FacePoseState,
  HairColorId,
  HairLayerState,
  HairStyleId,
  HandPoseState,
  HandPresetId,
  IsolationPart,
  LayoutMode,
  MeshAnalysisReport,
  MeshQualityMode,
  MeshShell,
  MorphState,
  NecklineStyleId,
  PackedMeshJSON,
  RawMesh,
  PaletteKey,
  ShortsColorId,
  ShortsLayerState,
  SkinLayerState,
  SkinStyleId,
  SkinToneId,
} from './engine/types';

const CLOTHING_COLOR_IDS: ClothingColorId[] = ['linho', 'carvao', 'terracota', 'azul', 'rosa'];
const SHORTS_COLOR_IDS: ShortsColorId[] = ['jeans', 'jeansClaro', 'preto', 'caqui', 'vinho'];
const HAIR_COLOR_IDS: HairColorId[] = ['castanho', 'preto', 'ruivo', 'loiro', 'azul', 'platinado'];
const SKIN_TONE_IDS: SkinToneId[] = ['clara', 'dourada', 'oliva', 'bronze', 'ebano'];
const EYE_COLOR_IDS: EyeColorId[] = ['safira', 'esmeralda', 'ambar', 'violeta', 'castanho'];
const SKIN_STYLE_BUTTONS: Array<{ id: SkinStyleId; label: string }> = [
  { id: 'pbr', label: 'PBR Real' },
  { id: 'fortiche', label: 'Fortiche' },
  { id: 'humana', label: 'Humana' },
  { id: 'anime', label: 'Anime' },
];

const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; label: string }> = [
  { id: 'afro', label: 'Afro' },
  { id: 'chanel2k', label: 'Chanel 2K' },
  { id: 'curto', label: 'Chanel' },
  { id: 'medio', label: 'Médio' },
  { id: 'longo', label: 'Longo' },
  { id: 'rabo', label: 'Rabo' },
];
const NECKLINE_OPTIONS: Array<{ id: NecklineStyleId; label: string }> = [
  { id: 'redondo', label: 'Redondo' },
  { id: 'v', label: 'Em V' },
  { id: 'quadrado', label: 'Reto' },
  { id: 'alto', label: 'Alto' },
];

const MORPH_CONTROLS: Array<{
  key: keyof MorphState;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'head', label: 'Cabeça', min: 80, max: 125 },
  { key: 'shoulders', label: 'Ombros', min: 80, max: 125 },
  { key: 'bust', label: 'Busto', min: 75, max: 135 },
  { key: 'waist', label: 'Cintura', min: 75, max: 130 },
  { key: 'hips', label: 'Quadril', min: 80, max: 130 },
  { key: 'thighs', label: 'Coxas', min: 80, max: 130 },
];

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string; yaw: number; pitch: number }> = [
  { id: 'front', label: '0°', yaw: 0, pitch: 0 },
  { id: 'threeq', label: '3/4', yaw: 322, pitch: 0 },
  { id: 'profile', label: '90°', yaw: 90, pitch: 0 },
  { id: 'back', label: '180°', yaw: 180, pitch: 0 },
  { id: 'top', label: 'Cima', yaw: 346, pitch: 45 },
  { id: 'bottom', label: 'Baixo', yaw: 334, pitch: -35 },
];

const ACTIONS: Array<{ id: ActionType; label: string }> = [
  { id: 'idle', label: 'Parada' },
  { id: 'walk', label: 'Andar' },
  { id: 'sit', label: 'Sentar' },
  { id: 'jump', label: 'Pular 1' },
  { id: 'jump2', label: 'Pular 2' },
  { id: 'lie', label: 'Deitar 1' },
  { id: 'lie2', label: 'Deitar 2' },
  { id: 'armT', label: 'Pose T' },
  { id: 'clapFront', label: 'Palma Frente' },
  { id: 'armsUp', label: 'Palma Alto' },
  { id: 'heartHead', label: 'Coração' },
  { id: 'armSeq', label: 'Coreo Braços' },
  { id: 'jumpingJack', label: 'Polichinelo' },
];

const PART_LABEL: Record<IsolationPart, string> = {
  full: 'Corpo Inteiro',
  head: 'Rosto & Cabeça',
  hands: 'Ambas as Mãos',
  handR: 'Mão Direita',
  handL: 'Mão Esquerda',
  arms: 'Braços',
  legs: 'Pernas',
  feet: 'Pés',
};

const INSPECTOR_TITLE: Record<Exclude<InspectorSectionId, null>, string> = {
  rosto: 'Rosto & Cabelo',
  maos: 'Mãos · Detalhe',
  bracos: 'Braços · Detalhe',
  pernas: 'Pernas · Detalhe',
  pes: 'Pés · Detalhe',
  medidas: 'Medidas do Corpo',
  estilo: 'Estilo & Pele',
  roupas: 'Roupas',
  acoes: 'Ações & Movimento',
  estudio: 'Estúdio & Malha',
};

function computePartCamera(
  part: IsolationPart,
  shell: MeshShell | null,
  action: ActionType,
  viewAngle: 'dorsal' | 'palmar' = 'dorsal'
) {
  const isSitting = action === 'sit';
  if (part === 'head') {
    return { tx: 0, ty: 142, tz: 0, zoom: 5.6, yaw: 342, pitch: 2 };
  }
  if (part === 'handR' || part === 'handL') {
    const isPosX = part === 'handL';
    const sideRig = shell ? (isPosX ? shell.rig.posX : shell.rig.negX) : null;
    const palm = sideRig ? sideRig.palm : [isPosX ? 166 : -166, -94, 10];
    const fwd = sideRig ? sideRig.handFwd : [isPosX ? 0.67 : -0.67, -0.73, 0.09];
    return {
      tx: palm[0] + fwd[0] * 10,
      ty: palm[1] + fwd[1] * 10,
      tz: palm[2] + fwd[2] * 10,
      zoom: 6.8,
      yaw: viewAngle === 'dorsal' ? (isPosX ? 66 : 294) : isPosX ? 256 : 104,
      pitch: viewAngle === 'dorsal' ? 22 : -20,
    };
  }
  if (part === 'hands') {
    const avgY = shell ? (shell.rig.posX.palm[1] + shell.rig.negX.palm[1]) * 0.5 : -96;
    const avgZ = shell ? (shell.rig.posX.palm[2] + shell.rig.negX.palm[2]) * 0.5 : 8;
    return { tx: 0, ty: avgY, tz: avgZ, zoom: 2.25, yaw: 0, pitch: 8 };
  }
  if (part === 'arms') {
    return { tx: 0, ty: -48, tz: 0, zoom: 1.6, yaw: 344, pitch: 6 };
  }
  if (part === 'legs') {
    return {
      tx: 0,
      ty: isSitting ? -245 : -228,
      tz: isSitting ? 65 : 0,
      zoom: 1.8,
      yaw: 336,
      pitch: -2,
    };
  }
  if (part === 'feet') {
    return {
      tx: 0,
      ty: -386,
      tz: isSitting ? 115 : 12,
      zoom: 4.5,
      yaw: 322,
      pitch: 18,
    };
  }
  return { tx: 0, ty: -116, tz: 0, zoom: 1.0, yaw: 342, pitch: 2 };
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hairBackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const rendererRef = useRef<StudioRenderer2D | null>(null);
  const renderer3dRef = useRef<StudioRenderer3D | null>(null);
  const nativePristineRawMeshRef = useRef<RawMesh | null>(null);
  const nativeRawRef = useRef<MeshShell | null>(null);
  const nativeHandRefinedRef = useRef<MeshShell | null>(null);
  const nativeLightweightTPoseRef = useRef<MeshShell | null>(null);
  const nativeSubRef = useRef<MeshShell | null>(null);
  const nativeMetaRef = useRef<{ halfV: number; halfT: number }>({ halfV: 1650, halfT: 3194 });
  const importedRawRef = useRef<MeshShell | null>(null);
  const importedShellRef = useRef<MeshShell | null>(null);
  const activeShellRef = useRef<MeshShell | null>(null);
  const clothShellRef = useRef<TankTopShell>(createTankTopShell());
  const shortsShellRef = useRef<ShortsShell>(createShortsShell());
  const scalpShellRef = useRef<ScalpShell>(createScalpShell());
  const hair2dRef = useRef<StudioHair2D>(new StudioHair2D());
  const v2RebuiltShellRef = useRef<MeshShell | null>(null);
  const v2FacePaintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const v2ArtProfileRef = useRef<FaceArtProfile | null>(null);

  // Mutable animation & camera refs for 60fps loop without React re-renders
  const camRef = useRef({
    yaw: 342,
    goalYaw: 342,
    pitch: 2,
    goalPitch: 2,
    zoom: 5.6,
    goalZoom: 5.6,
    targetX: 0,
    goalTargetX: 0,
    targetY: 142,
    goalTargetY: 142,
    targetZ: 0,
    goalTargetZ: 0,
    panX: 0,
    goalPanX: 0,
    panY: 0,
    goalPanY: 0,
    dpr: 1,
  });
  const dragRef = useRef({
    active: false,
    mode: 'orbit' as 'orbit' | 'pan',
    lastX: 0,
    lastY: 0,
  });
  const loopStateRef = useRef({
    needsRender: true,
    animTime: 0,
    breathTime: 0,
    motionSpeed: 0.65,
    motionPaused: false,
    breathEnabled: true,
    blinkTimer: 2.2,
    blinkPhase: -1,
    autoBlinkAmount: 0,
    lastTime: performance.now(),
    renderEngine: 'webgl' as 'webgl' | '2d',
    layoutMode: 'single' as LayoutMode,
    isolationPart: 'head' as IsolationPart,
    paletteKey: 'fortiche' as PaletteKey,
    action: 'idle' as ActionType,
    lightAngleDeg: -34,
    showInk: true,
    showRim: true,
    smoothSkin: true,
    showQuads: false,
    showRebuildOverlay: false,
    showGuides: false,
    autoSpin: false,
    morphs: { ...DEFAULT_MORPHS },
    handPose: { ...DEFAULT_HAND_POSE },
    facePose: { ...DEFAULT_FACE_POSE },
    skinLayer: { ...DEFAULT_SKIN_LAYER },
    clothingLayer: { ...DEFAULT_CLOTHING_LAYER },
    shortsLayer: { ...DEFAULT_SHORTS_LAYER },
    hairLayer: { ...DEFAULT_HAIR_LAYER },
    hairOnlyView: false,
    faceModelOption: 'original' as FaceModelOption,
    showFacePaint3D: true,
    showFace2DOverlay: false,
    facePaintCanvas: null as HTMLCanvasElement | null,
    faceArtProfile: null as FaceArtProfile | null,
  });
  const fpsValRef = useRef<HTMLSpanElement | null>(null);
  const scrubInputRef = useRef<HTMLInputElement | null>(null);
  const scrubPhaseRef = useRef<HTMLSpanElement | null>(null);
  const fpsStatsRef = useRef({
    frames: 0,
    windowStart: performance.now(),
    emaMs: 0,
    lastRenderAt: 0,
  });

  // UI React state
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renderEngine, setRenderEngineState] = useState<'webgl' | '2d'>('webgl');
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>('single');
  const [meshMode, setMeshModeState] = useState<MeshQualityMode>('handRefined');
  const [subdividing, setSubdividing] = useState(false);
  const [paletteKey, setPaletteKeyState] = useState<PaletteKey>('fortiche');
  const [action, setActionState] = useState<ActionType>('idle');
  const [motionSpeed, setMotionSpeedState] = useState(0.65);
  const [motionPaused, setMotionPausedState] = useState(false);
  const [motionScrubPct, setMotionScrubPct] = useState(0);
  const [breathEnabled, setBreathEnabledState] = useState(true);
  const [lightAngleDeg, setLightAngleDegState] = useState(-34);
  const [showInk, setShowInkState] = useState(true);
  const [showRim, setShowRimState] = useState(true);
  const [smoothSkin, setSmoothSkinState] = useState(true);
  const [showQuads, setShowQuadsState] = useState(false);
  const [showRebuildOverlay, setShowRebuildOverlayState] = useState(false);
  const [showGuides, setShowGuidesState] = useState(false);
  const [showRefSheet, setShowRefSheet] = useState(false);
  const [refSheetTab, setRefSheetTab] = useState<
    | 'animeV2'
    | 'meshOverhead'
    | 'meshOverheadBack'
    | 'char'
    | 'armT'
    | 'clapFront'
    | 'palmsUp'
    | 'overheadClap'
    | 'heartHead'
  >('animeV2');
  const [v2LabOpen, setV2LabOpen] = useState(false);
  const [v2AppliedToStudio, setV2AppliedToStudio] = useState(false);
  const [autoSpin, setAutoSpinState] = useState(false);
  const [morphs, setMorphsState] = useState<MorphState>({ ...DEFAULT_MORPHS });
  const [handPose, setHandPoseState] = useState<HandPoseState>({ ...DEFAULT_HAND_POSE });
  const [facePose, setFacePoseState] = useState<FacePoseState>({ ...DEFAULT_FACE_POSE });
  const [skinLayer, setSkinLayerState] = useState<SkinLayerState>({ ...DEFAULT_SKIN_LAYER });
  const [clothingLayer, setClothingLayerState] = useState<ClothingLayerState>({
    ...DEFAULT_CLOTHING_LAYER,
  });
  const [shortsLayer, setShortsLayerState] = useState<ShortsLayerState>({
    ...DEFAULT_SHORTS_LAYER,
  });
  const [hairLayer, setHairLayerState] = useState<HairLayerState>({
    ...DEFAULT_HAIR_LAYER,
  });
  const [hairOnlyView, setHairOnlyViewState] = useState(false);
  const [faceModelOption, setFaceModelOptionState] = useState<FaceModelOption>('original');
  const [showFacePaint3D, setShowFacePaint3DState] = useState(true);
  const [showFace2DOverlay, setShowFace2DOverlayState] = useState(false);
  const [facePaintCanvas, setFacePaintCanvasState] = useState<HTMLCanvasElement | null>(null);
  const [faceArtProfile, setFaceArtProfileState] = useState<FaceArtProfile | null>(null);

  // Honeycomb & Anatomical Isolation State
  const [isolationPart, setIsolationPartState] = useState<IsolationPart>('head');
  const [honeycombCollapsed, setHoneycombCollapsed] = useState(false);
  const [activeRoot, setActiveRoot] = useState<HoneycombRootId>('corpo');
  const [corpoOpen, setCorpoOpen] = useState(true);
  const [activeInspector, setActiveInspector] = useState<InspectorSectionId>('rosto');
  const [rostoSubTab, setRostoSubTab] = useState<'rosto' | 'cabelo'>('rosto');
  const [cameraFocus, setCameraFocus] = useState<CameraFocusId>('face');

  const [isPanning, setIsPanning] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [hudAngles, setHudAngles] = useState({ yaw: 342, pitch: 2 });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Imported GLB / JSON state
  const [importedName, setImportedName] = useState<string | null>(null);
  const [decimateTarget, setDecimateTarget] = useState<number>(1100);
  const [analysisReport, setAnalysisReport] = useState<MeshAnalysisReport | null>(null);

  const isDark = paletteKey !== 'paper';

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2800);
  }, []);

  // Sync `.dark` class on documentElement for Tailwind v4 dark:* pairs
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    return () => {
      root.classList.remove('dark');
    };
  }, [isDark]);

  // Preload Anime 2K face bundle in background for instant switching in studio
  useEffect(() => {
    loadOrGetAnime2KFaceBundle()
      .then((bundle) => {
        v2RebuiltShellRef.current = bundle.shell;
        v2FacePaintCanvasRef.current = bundle.facePaintCanvas;
        v2ArtProfileRef.current = bundle.faceArtProfile;
        loopStateRef.current.needsRender = true;
      })
      .catch((err) => {
        console.warn('Anime 2K face preload deferred:', err);
      });
  }, []);

  // Core frame renderer
  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    const shell = activeShellRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !stage || !shell || !renderer) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = loopStateRef.current;
    const cam = camRef.current;
    const isoPart: IsolationPart = st.isolationPart;
    const isFull = isoPart === 'full';
    const hasHead = isoPart === 'full' || isoPart === 'head';

    applyMorphsAndAction(
      shell,
      st.morphs,
      st.action,
      st.animTime,
      st.handPose,
      st.facePose,
      {
        breathEnabled: st.breathEnabled,
        breathTime: st.breathTime,
        autoBlinkAmount: st.autoBlinkAmount,
        skinLayer: st.skinLayer,
      }
    );

    const cloth = clothShellRef.current;
    if (isFull && cloth && st.clothingLayer.enabled) {
      const clothTime = st.action === 'idle' && st.breathEnabled ? st.breathTime : st.animTime;
      updateTankTopPose(
        cloth,
        shell,
        st.action,
        clothTime,
        st.morphs,
        st.skinLayer,
        st.clothingLayer,
        st.shortsLayer.enabled
      );
    }

    const shorts = shortsShellRef.current;
    if (isFull && shorts && st.shortsLayer.enabled) {
      updateShortsPose(shorts, shell, st.action, st.animTime, st.shortsLayer);
    }

    const scalp = scalpShellRef.current;
    if (hasHead && scalp && st.hairLayer.enabled) {
      updateScalpPose(scalp, shell, st.hairLayer);
    }
    const hairOnlyActive = hasHead && st.hairLayer.enabled && st.hairOnlyView;

    const stRect = stage.getBoundingClientRect();
    const w = Math.max(1, stRect.width || window.innerWidth || 960);
    const h = Math.max(1, stRect.height || window.innerHeight || 600);

    ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const hairBackCanvas = hairBackCanvasRef.current;
    const hairBackCtx = hairBackCanvas ? hairBackCanvas.getContext('2d') : null;
    if (hairBackCtx) {
      hairBackCtx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      hairBackCtx.clearRect(0, 0, w, h);
    }

    const hair2d = hair2dRef.current;
    const sheetIsoPart: IsolationPart =
      st.layoutMode === 'sheet' && (isoPart === 'handR' || isoPart === 'handL')
        ? 'hands'
        : isoPart;

    const isAnime2K =
      st.faceModelOption === 'anime2k' ||
      st.faceModelOption === 'anime2k_paint' ||
      st.faceModelOption === 'anime2k_sculpt' ||
      st.faceModelOption === 'anime2k_vector';
    const activeFacePaintCanvas =
      isAnime2K && st.showFacePaint3D
        ? (st.facePaintCanvas ?? v2FacePaintCanvasRef.current)
        : null;
    const activeArtProfile = isAnime2K
      ? (st.faceArtProfile ?? v2ArtProfileRef.current)
      : null;

    const opts = {
      paletteKey: st.paletteKey,
      lightAngleDeg: st.lightAngleDeg,
      showInk: st.showInk,
      showRim: st.showRim,
      smoothSkin: st.smoothSkin,
      skinLayer: st.skinLayer,
      facePaintCanvas: activeFacePaintCanvas,
      faceArtProfile: activeArtProfile
        ? {
            ...activeArtProfile,
            exactSurfaceBrow: true,
            singleSourceLips: Boolean(st.showFace2DOverlay || st.showFacePaint3D),
          }
        : null,
      cloth: isFull && st.clothingLayer.enabled && !hairOnlyActive ? cloth : null,
      clothState: st.clothingLayer,
      shorts: isFull && st.shortsLayer.enabled && !hairOnlyActive ? shorts : null,
      shortsState: st.shortsLayer,
      scalp: hasHead && st.hairLayer.enabled ? scalp : null,
      hairOnlyView: hairOnlyActive,
      hair: null,
      hair2d,
      hairState: st.hairLayer,
      action: st.action,
      animTime: st.animTime,
      showQuadsOverlay: st.showQuads,
      showRebuildOverlay: st.showRebuildOverlay,
      showRedesenhoGLB: st.showGuides,
      headOnly: isoPart === 'head',
      isolationPart: sheetIsoPart,
      dpr: cam.dpr,
      facePose: st.facePose,
      autoBlinkAmount: st.autoBlinkAmount,
    };

    const r3d = renderer3dRef.current;
    const useWebGL = st.renderEngine === 'webgl' && Boolean(r3d);

    if (st.layoutMode === 'sheet') {
      const sheetDistByPart: Partial<Record<IsolationPart, { dist: number; targetY: number }>> = {
        head: { dist: 265, targetY: 142 },
        hands: { dist: 680, targetY: -96 },
        arms: { dist: 760, targetY: -48 },
        legs: { dist: 820, targetY: -228 },
        feet: { dist: 340, targetY: -386 },
      };
      const sheetFrame = sheetDistByPart[sheetIsoPart];

      const slots: Array<{
        vx: number;
        vy: number;
        vw: number;
        vh: number;
        yaw: number;
        pitch: number;
        dist: number;
        targetY: number;
      }> = [];
      for (let i = 0; i < SHEET_SPECS.length; i++) {
        const spec = SHEET_SPECS[i];
        const slotEl = slotRefs.current[spec.id];
        if (!slotEl) continue;
        const r = slotEl.getBoundingClientRect();
        slots.push({
          vx: r.left - stRect.left,
          vy: r.top - stRect.top + 22,
          vw: r.width,
          vh: Math.max(12, r.height - 22),
          yaw: spec.yaw,
          pitch: spec.pitch,
          dist: sheetFrame ? sheetFrame.dist : spec.dist,
          targetY: sheetFrame ? sheetFrame.targetY : spec.targetY,
        });
      }

      if (useWebGL && r3d) {
        const useHair2DInWebGL = st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
        if (hasHead && hairBackCtx && useHair2DInWebGL) {
          for (let i = 0; i < slots.length; i++) {
            const s = slots[i];
            hair2d.renderBack(hairBackCtx, {
              shell,
              hairState: st.hairLayer,
              action: st.action,
              animTime: st.animTime,
              headYawDeg: st.facePose.headYaw,
              paletteKey: st.paletteKey,
              skinStyle: st.skinLayer.style,
              lightAngleDeg: st.lightAngleDeg,
              showInk: st.showInk,
              showRim: st.showRim,
              vx: s.vx,
              vy: s.vy,
              vw: s.vw,
              vh: s.vh,
              yawDeg: s.yaw,
              pitchDeg: s.pitch,
              dist: s.dist,
              targetX: 0,
              targetY: s.targetY,
              targetZ: 0,
              ox: 0,
              oy: 0,
            });
          }
        }
        r3d.renderSheet(shell, w, h, slots, opts);
        if (hasHead) {
          const shouldRender2DOverlay =
            !hairOnlyActive &&
            (st.showFace2DOverlay || (!isAnime2K && !st.showFacePaint3D));
          for (let i = 0; i < slots.length; i++) {
            const s = slots[i];
            if (shouldRender2DOverlay) {
              renderer.renderFaceOverlayOnly(
                ctx,
                shell,
                s.vx,
                s.vy,
                s.vw,
                s.vh,
                s.yaw,
                s.pitch,
                s.dist,
                s.targetY,
                0,
                0,
                opts
              );
            }
            if (useHair2DInWebGL) {
              hair2d.renderFront(ctx, {
                shell,
                hairState: st.hairLayer,
                action: st.action,
                animTime: st.animTime,
                headYawDeg: st.facePose.headYaw,
                paletteKey: st.paletteKey,
                skinStyle: st.skinLayer.style,
                lightAngleDeg: st.lightAngleDeg,
                showInk: st.showInk,
                showRim: st.showRim,
                vx: s.vx,
                vy: s.vy,
                vw: s.vw,
                vh: s.vh,
                yawDeg: s.yaw,
                pitchDeg: s.pitch,
                dist: s.dist,
                targetX: 0,
                targetY: s.targetY,
                targetZ: 0,
                ox: 0,
                oy: 0,
              });
            }
          }
        }
      } else {
        for (let i = 0; i < slots.length; i++) {
          const s = slots[i];
          renderer.renderViewport(
            ctx,
            shell,
            s.vx,
            s.vy,
            s.vw,
            s.vh,
            s.yaw,
            s.pitch,
            s.dist,
            s.targetY,
            0,
            0,
            opts
          );
        }
      }
    } else {
      const dist = 1520 / cam.zoom;
      if (useWebGL && r3d) {
        const hairParams = {
          shell,
          hairState: st.hairLayer,
          action: st.action,
          animTime: st.animTime,
          headYawDeg: st.facePose.headYaw,
          paletteKey: st.paletteKey,
          skinStyle: st.skinLayer.style,
          lightAngleDeg: st.lightAngleDeg,
          showInk: st.showInk,
          showRim: st.showRim,
          vx: 0,
          vy: 0,
          vw: w,
          vh: h,
          yawDeg: cam.yaw,
          pitchDeg: cam.pitch,
          dist,
          targetX: cam.targetX,
          targetY: cam.targetY,
          targetZ: cam.targetZ,
          ox: cam.panX,
          oy: cam.panY,
        };
        const useHair2DInWebGL = st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
        if (hasHead && hairBackCtx && useHair2DInWebGL) {
          hair2d.renderBack(hairBackCtx, hairParams);
        }
        r3d.renderSingle(
          shell,
          w,
          h,
          cam.yaw,
          cam.pitch,
          dist,
          cam.targetY,
          cam.panX,
          cam.panY,
          opts,
          cam.targetX,
          cam.targetZ
        );
        if (hasHead) {
          const shouldRender2DOverlay =
            !hairOnlyActive &&
            (st.showFace2DOverlay || (!isAnime2K && !st.showFacePaint3D));
          if (shouldRender2DOverlay) {
            renderer.renderFaceOverlayOnly(
              ctx,
              shell,
              0,
              0,
              w,
              h,
              cam.yaw,
              cam.pitch,
              dist,
              cam.targetY,
              cam.panX,
              cam.panY,
              opts,
              cam.targetX,
              cam.targetZ
            );
          }
          if (useHair2DInWebGL) {
            hair2d.renderFront(ctx, hairParams);
          }
        }
      } else {
        renderer.renderViewport(
          ctx,
          shell,
          0,
          0,
          w,
          h,
          cam.yaw,
          cam.pitch,
          dist,
          cam.targetY,
          cam.panX,
          cam.panY,
          opts,
          cam.targetX,
          cam.targetZ
        );
      }
    }
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    camRef.current.dpr = dpr;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 960));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 600));
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    canvas.width = pw;
    canvas.height = ph;
    const hairBack = hairBackCanvasRef.current;
    if (hairBack) {
      hairBack.width = pw;
      hairBack.height = ph;
    }
    if (renderer3dRef.current) {
      renderer3dRef.current.setSize(w, h);
    }
    loopStateRef.current.needsRender = true;
  }, []);

  // Initialize Three.js WebGL2 engine once in isolated container
  useEffect(() => {
    const mount = webglMountRef.current;
    if (!mount) return;
    let r3d: StudioRenderer3D | null = null;
    try {
      r3d = new StudioRenderer3D(mount);
      renderer3dRef.current = r3d;
      resizeCanvas();
      loopStateRef.current.needsRender = true;
    } catch {
      renderer3dRef.current = null;
      loopStateRef.current.renderEngine = '2d';
      setRenderEngineState('2d');
    }
    return () => {
      if (r3d) {
        r3d.dispose();
        renderer3dRef.current = null;
      }
    };
  }, [resizeCanvas]);

  // Load the attached 1,650v structural female_base JSON as the native base mesh
  useEffect(() => {
    let cancelled = false;
    rendererRef.current = new StudioRenderer2D();

    async function loadNativeBase() {
      try {
        setLoading(true);
        setLoadError(null);
        const res = await fetch(FEMALE_BASE_1650_URL);
        if (!res.ok) throw new Error(`Falha ao carregar malha base (HTTP ${res.status})`);
        const data: PackedMeshJSON = await res.json();
        if (cancelled) return;

        const rawMesh = buildMeshFromPackedJSON(data);
        nativePristineRawMeshRef.current = {
          verts: rawMesh.verts.map((v) => ({ ...v })),
          faces: rawMesh.faces.map((f) => ({ ...f, v: [...f.v] })),
        };
        const rawMeshWithUTips = {
          verts: rawMesh.verts.map((v) => ({ ...v })),
          faces: rawMesh.faces.map((f) => ({ ...f, v: [...f.v] })),
        };
        rebuildDigitTipsAndNails(rawMeshWithUTips);
        const rawShell = bakeSmoothShell(rawMeshWithUTips, { handRefined: true });
        const handRefinedMesh = refineHandRegion(rawMesh, 122);
        const handRefinedShell = bakeSmoothShell(handRefinedMesh, { handRefined: true });
        const lightTPoseMesh = refineLightweightAnatomicalTPoseBase(rawMesh);
        const lightTPoseShell = bakeSmoothShell(lightTPoseMesh, { handRefined: true });

        nativeRawRef.current = rawShell;
        nativeHandRefinedRef.current = handRefinedShell;
        nativeLightweightTPoseRef.current = lightTPoseShell;
        nativeSubRef.current = null;
        nativeMetaRef.current = {
          halfV: data.vertexCount ?? Math.floor(data.v.length / 3),
          halfT: data.triangleCount ?? Math.floor(data.f.length / 3),
        };
        if (!v2AppliedToStudio && loopStateRef.current.faceModelOption !== 'anime2k') {
          activeShellRef.current = handRefinedShell;

          setAnalysisReport(
            analyzeShell(
              handRefinedShell,
              'female_base_1650v (Mão Refinada)',
              Math.round((handRefinedShell.verts.length + 115) / 2),
              Math.round(handRefinedShell.faces.length / 2)
            )
          );
        }
        setLoading(false);
        requestAnimationFrame(() => {
          resizeCanvas();
          renderFrame();
        });
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Erro desconhecido ao carregar malha base.');
        setLoading(false);
      }
    }

    loadNativeBase();
    return () => {
      cancelled = true;
    };
  }, [renderFrame, resizeCanvas]);

  // Animation & smooth camera interpolation loop
  useEffect(() => {
    let rafId = 0;
    let timerId = 0;
    let cancelled = false;
    let lastHudYaw = -999;
    let lastHudPitch = -999;

    const scheduleNext = (renderedWebGL: boolean) => {
      if (cancelled) return;
      const r3d = renderer3dRef.current;
      if (renderedWebGL && r3d && r3d.isSoftwareGl) {
        timerId = r3d.afterDraw(() => {
          if (!cancelled) rafId = requestAnimationFrame(tick);
        });
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (cancelled) return;
      const st = loopStateRef.current;
      const cam = camRef.current;
      const dt = Math.min(0.05, (now - st.lastTime) / 1000);
      st.lastTime = now;
      if (!st.motionPaused) {
        const period = getActionCyclePeriod(st.action);
        const isOneShot = st.action === 'lie' || st.action === 'lie2';
        if (isOneShot) {
          st.animTime = Math.min(period, st.animTime + dt * st.motionSpeed);
        } else {
          st.animTime += dt * st.motionSpeed;
        }
        if (st.breathEnabled) {
          st.breathTime += dt * (st.motionSpeed > 0.05 ? clamp(st.motionSpeed, 0.45, 1.35) : 0.72);
        }
        const u = isOneShot
          ? clamp(st.animTime / period, 0, 1)
          : ((st.animTime / period) % 1 + 1) % 1;
        const pct = Math.round(u * 100);
        if (scrubInputRef.current) {
          scrubInputRef.current.value = String(pct);
        }
        if (scrubPhaseRef.current) {
          scrubPhaseRef.current.textContent = `${getActionPhaseLabel(st.action, u)} · ${pct}%`;
        }
      }

      let blinkActive = false;
      if (st.facePose.autoBlink) {
        if (st.blinkPhase >= 0) {
          st.blinkPhase += dt / 0.16;
          if (st.blinkPhase >= 1) {
            st.blinkPhase = -1;
            st.autoBlinkAmount = 0;
            st.blinkTimer = 3.0 + Math.random() * 2.6;
          } else {
            st.autoBlinkAmount = Math.sin(st.blinkPhase * Math.PI);
          }
          blinkActive = true;
        } else {
          st.blinkTimer -= dt;
          if (st.blinkTimer <= 0) {
            st.blinkPhase = 0;
            blinkActive = true;
          }
        }
      } else if (st.autoBlinkAmount !== 0) {
        st.autoBlinkAmount = 0;
        st.blinkPhase = -1;
        st.needsRender = true;
      }

      if (st.layoutMode === 'single') {
        if (st.autoSpin) {
          cam.yaw = wrap360(cam.yaw + 24 * dt);
          cam.goalYaw = cam.yaw;
          st.needsRender = true;
        } else {
          const dy = shortestDelta(cam.yaw, cam.goalYaw);
          const dp = cam.goalPitch - cam.pitch;
          const dz = cam.goalZoom - cam.zoom;
          const dtx = cam.goalTargetX - cam.targetX;
          const dty = cam.goalTargetY - cam.targetY;
          const dtz = cam.goalTargetZ - cam.targetZ;
          const dpx = cam.goalPanX - cam.panX;
          const dpy = cam.goalPanY - cam.panY;
          if (
            Math.abs(dy) > 0.03 ||
            Math.abs(dp) > 0.03 ||
            Math.abs(dz) > 0.002 ||
            Math.abs(dtx) > 0.1 ||
            Math.abs(dty) > 0.1 ||
            Math.abs(dtz) > 0.1 ||
            Math.abs(dpx) > 0.2 ||
            Math.abs(dpy) > 0.2
          ) {
            const k = 1 - Math.exp(-10 * dt);
            cam.yaw = wrap360(cam.yaw + dy * k);
            cam.pitch += dp * k;
            cam.zoom += dz * k;
            cam.targetX += dtx * k;
            cam.targetY += dty * k;
            cam.targetZ += dtz * k;
            cam.panX += dpx * k;
            cam.panY += dpy * k;
            st.needsRender = true;
          }
        }

        const rYaw = Math.round(wrap360(cam.yaw));
        const rPitch = Math.round(cam.pitch);
        if (rYaw !== lastHudYaw || rPitch !== lastHudPitch) {
          lastHudYaw = rYaw;
          lastHudPitch = rPitch;
          setHudAngles({ yaw: rYaw, pitch: rPitch });
        }
      }

      let renderedWebGL = false;
      const stats = fpsStatsRef.current;
      if (
        activeShellRef.current &&
        (st.action !== 'idle' ||
          st.handPose.animate ||
          st.breathEnabled ||
          (st.isolationPart === 'full' &&
            st.clothingLayer.enabled &&
            st.clothingLayer.breeze > 0.02) ||
          blinkActive ||
          st.needsRender)
      ) {
        const t0 = performance.now();
        renderFrame();
        const frameMs = performance.now() - t0;
        st.needsRender = false;
        renderedWebGL = st.renderEngine === 'webgl' && Boolean(renderer3dRef.current);

        stats.frames += 1;
        stats.lastRenderAt = now;
        stats.emaMs = stats.emaMs === 0 ? frameMs : stats.emaMs * 0.82 + frameMs * 0.18;
      }

      const elapsed = now - stats.windowStart;
      if (elapsed >= 300) {
        const fpsEl = fpsValRef.current;
        if (stats.frames > 0 && fpsEl) {
          const fps = Math.round((stats.frames * 1000) / elapsed);
          fpsEl.textContent = `${fps} FPS`;
        } else if (now - stats.lastRenderAt > 900 && fpsEl) {
          fpsEl.textContent = '0 FPS';
        }
        stats.frames = 0;
        stats.windowStart = now;
      }

      scheduleNext(renderedWebGL);
    };

    loopStateRef.current.lastTime = performance.now();
    rafId = requestAnimationFrame(tick);

    const onResize = () => resizeCanvas();
    window.addEventListener('resize', onResize);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', onResize);
    };
  }, [renderFrame, resizeCanvas]);

  // Global pointer up & move handlers for smooth drag outside canvas bounds
  useEffect(() => {
    const onPointerUp = () => {
      dragRef.current.active = false;
      setIsPanning(false);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current.active || loopStateRef.current.layoutMode !== 'single') return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;

      const cam = camRef.current;
      if (dragRef.current.mode === 'pan') {
        cam.goalPanX += dx;
        cam.goalPanY += dy;
        cam.panX = cam.goalPanX;
        cam.panY = cam.goalPanY;
      } else {
        cam.goalYaw = wrap360(cam.goalYaw - dx * 0.45);
        cam.yaw = cam.goalYaw;
        cam.goalPitch = clamp(cam.goalPitch + dy * 0.35, -60, 60);
        cam.pitch = cam.goalPitch;
      }
      loopStateRef.current.needsRender = true;
    };

    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointermove', onPointerMove);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  // State setters that sync loopStateRef
  const setRenderEngine = useCallback(
    (engine: 'webgl' | '2d') => {
      if (engine === 'webgl' && !renderer3dRef.current) {
        showToast('WebGL indisponível neste navegador — mantendo motor 2D salvo.');
        return;
      }
      setRenderEngineState(engine);
      loopStateRef.current.renderEngine = engine;
      fpsStatsRef.current.frames = 0;
      fpsStatsRef.current.windowStart = performance.now();
      fpsStatsRef.current.emaMs = 0;
      requestAnimationFrame(() => {
        resizeCanvas();
        loopStateRef.current.needsRender = true;
      });
    },
    [resizeCanvas, showToast]
  );

  const setLayoutMode = useCallback(
    (mode: LayoutMode) => {
      setLayoutModeState(mode);
      loopStateRef.current.layoutMode = mode;
      requestAnimationFrame(() => {
        resizeCanvas();
        loopStateRef.current.needsRender = true;
      });
    },
    [resizeCanvas]
  );

  // Unified anatomical isolation + smooth macro framing
  const selectIsolationPart = useCallback(
    (
      part: IsolationPart,
      inspector?: InspectorSectionId,
      viewAngle: 'dorsal' | 'palmar' = 'dorsal'
    ) => {
      setAutoSpinState(false);
      loopStateRef.current.autoSpin = false;
      setIsolationPartState(part);
      loopStateRef.current.isolationPart = part;

      if (loopStateRef.current.layoutMode !== 'single') {
        setLayoutMode('single');
      }

      if (inspector !== undefined) {
        setActiveInspector(inspector);
      }

      const focusMap: Record<IsolationPart, CameraFocusId> = {
        full: 'body',
        head: 'face',
        hands: 'handR',
        handR: 'handR',
        handL: 'handL',
        arms: 'body',
        legs: 'knees',
        feet: 'feet',
      };
      setCameraFocus(focusMap[part]);

      const frame = computePartCamera(
        part,
        activeShellRef.current,
        loopStateRef.current.action,
        viewAngle
      );
      const cam = camRef.current;
      cam.goalPanX = 0;
      cam.goalPanY = 0;
      cam.panX = 0;
      cam.panY = 0;
      cam.goalTargetX = frame.tx;
      cam.goalTargetY = frame.ty;
      cam.goalTargetZ = frame.tz;
      cam.targetX = frame.tx;
      cam.targetY = frame.ty;
      cam.targetZ = frame.tz;
      cam.goalZoom = frame.zoom;
      cam.zoom = frame.zoom;
      cam.goalYaw = frame.yaw;
      cam.yaw = frame.yaw;
      cam.goalPitch = frame.pitch;
      cam.pitch = frame.pitch;
      loopStateRef.current.needsRender = true;
    },
    [setLayoutMode]
  );

  const handleSelectRoot = useCallback(
    (root: HoneycombRootId) => {
      if (root === 'corpo') {
        if (activeRoot === 'corpo') {
          setCorpoOpen((prev) => !prev);
        } else {
          setActiveRoot('corpo');
          setCorpoOpen(true);
        }
        return;
      }

      setActiveRoot(root);
      setCorpoOpen(false);
      setActiveInspector((prev) => (prev === root ? null : root));

      if (root === 'roupas' && loopStateRef.current.isolationPart !== 'full') {
        selectIsolationPart('full', 'roupas');
      }
    },
    [activeRoot, selectIsolationPart]
  );

  const handleSelectMeasures = useCallback(() => {
    setActiveRoot('corpo');
    setCorpoOpen(true);
    if (loopStateRef.current.isolationPart !== 'full') {
      selectIsolationPart('full', 'medidas');
    } else {
      setActiveInspector((prev) => (prev === 'medidas' ? null : 'medidas'));
    }
  }, [selectIsolationPart]);

  const setMeshMode = useCallback(
    (mode: MeshQualityMode) => {
      if (importedShellRef.current) {
        showToast('Volte para a Base 1650v nativa para alternar o refinamento.');
        return;
      }
      setMeshModeState(mode);
      if (mode === 'handRefined') {
        if (nativeHandRefinedRef.current) {
          activeShellRef.current = nativeHandRefinedRef.current;
          setAnalysisReport(
            analyzeShell(
              nativeHandRefinedRef.current,
              'female_base_1650v (Mão Refinada)',
              Math.round((nativeHandRefinedRef.current.verts.length + 115) / 2),
              Math.round(nativeHandRefinedRef.current.faces.length / 2)
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }
      if (mode === 'raw1650') {
        if (nativeRawRef.current) {
          activeShellRef.current = nativeRawRef.current;
          setAnalysisReport(
            analyzeShell(
              nativeRawRef.current,
              'female_base_model_estrutural_1650v.json',
              nativeMetaRef.current.halfV,
              nativeMetaRef.current.halfT
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }

      if (nativeSubRef.current) {
        activeShellRef.current = nativeSubRef.current;
        setAnalysisReport(
          analyzeShell(
            nativeSubRef.current,
            'female_base_1650v (Catmull-Clark)',
            nativeMetaRef.current.halfV,
            nativeMetaRef.current.halfT
          )
        );
        loopStateRef.current.needsRender = true;
        return;
      }

      if (!nativePristineRawMeshRef.current && !nativeRawRef.current) return;
      setSubdividing(true);
      setTimeout(() => {
        try {
          const pristine = nativePristineRawMeshRef.current;
          const restMesh: RawMesh = pristine
            ? {
                verts: pristine.verts.map((v) => ({ ...v })),
                faces: pristine.faces.map((f) => ({ ...f, v: [...f.v] })),
              }
            : {
                verts: nativeRawRef.current!.verts.map((v, idx) => ({
                  x: nativeRawRef.current!.restX[idx],
                  y: nativeRawRef.current!.restY[idx],
                  z: nativeRawRef.current!.restZ[idx],
                  sym: v.sym,
                })),
                faces: nativeRawRef.current!.faces,
              };
          const subMesh = buildSelectiveSuaveCC(restMesh);
          const subShell = bakeSmoothShell(subMesh, { handRefined: true });
          nativeSubRef.current = subShell;
          activeShellRef.current = subShell;
          setAnalysisReport(
            analyzeShell(
              subShell,
              'female_base_1650v (Suave Seletiva)',
              Math.round((subShell.verts.length + 115) / 2),
              Math.round(subShell.faces.length / 2)
            )
          );
          loopStateRef.current.needsRender = true;
          showToast(
            `Malha Suave Seletiva pronta (${subShell.verts.length.toLocaleString('pt-BR')}v / ${subShell.faces.length.toLocaleString('pt-BR')} faces).`
          );
        } finally {
          setSubdividing(false);
        }
      }, 24);
    },
    [showToast]
  );

  const setPalette = (key: PaletteKey) => {
    setPaletteKeyState(key);
    loopStateRef.current.paletteKey = key;
    loopStateRef.current.needsRender = true;
  };

  const setAction = (act: ActionType) => {
    setActionState(act);
    loopStateRef.current.action = act;
    loopStateRef.current.animTime = 0;
    loopStateRef.current.motionPaused = false;
    setMotionPausedState(false);
    setMotionScrubPct(0);
    if (act === 'armT') {
      setRefSheetTab('armT');
      setShowRefSheet(true);
    } else if (act === 'clapFront') {
      setRefSheetTab('clapFront');
      setShowRefSheet(true);
    } else if (act === 'armsUp') {
      setRefSheetTab('overheadClap');
      setShowRefSheet(true);
    } else if (act === 'heartHead') {
      setRefSheetTab('heartHead');
      setShowRefSheet(true);
    }
    if (act !== 'idle' && loopStateRef.current.isolationPart !== 'full') {
      selectIsolationPart('full');
    } else {
      if (loopStateRef.current.isolationPart === 'full') {
        const cam = camRef.current;
        if (act === 'lie2') {
          cam.goalTargetY = -195;
          cam.goalZoom = Math.min(cam.goalZoom, 0.92);
        } else if (act === 'lie') {
          cam.goalTargetY = -155;
        } else if (act === 'jumpingJack') {
          cam.goalTargetY = -84;
          cam.goalZoom = Math.min(cam.goalZoom, 0.78);
        } else if (act === 'armsUp' || act === 'heartHead' || act === 'armSeq') {
          cam.goalTargetY = -62;
          cam.goalZoom = Math.min(cam.goalZoom, 0.84);
        } else if (act === 'armT' || act === 'clapFront') {
          cam.goalTargetY = -88;
          cam.goalZoom = Math.min(cam.goalZoom, 0.88);
        } else if (cam.goalTargetY < -130 || cam.goalTargetY > -95) {
          cam.goalTargetY = -102;
        }
      }
      loopStateRef.current.needsRender = true;
    }
  };

  const toggleMotionPaused = () => {
    setMotionPausedState((prev) => {
      const st = loopStateRef.current;
      const period = getActionCyclePeriod(st.action);
      const isOneShot = st.action === 'lie' || st.action === 'lie2';
      const next = !prev;
      if (!next && isOneShot && st.animTime >= period - 0.02) {
        st.animTime = 0;
      }
      st.motionPaused = next;
      const u = isOneShot
        ? clamp(st.animTime / period, 0, 1)
        : ((st.animTime / period) % 1 + 1) % 1;
      setMotionScrubPct(Math.round(u * 100));
      st.needsRender = true;
      return next;
    });
  };

  const scrubMotionToPct = (pctRaw: number) => {
    const pct = clamp(Math.round(pctRaw), 0, 100);
    const st = loopStateRef.current;
    const period = getActionCyclePeriod(st.action);
    const u = pct / 100;
    st.motionPaused = true;
    st.animTime = u * period;
    st.breathTime = st.animTime;
    st.needsRender = true;
    setMotionPausedState(true);
    setMotionScrubPct(pct);
    if (scrubInputRef.current) {
      scrubInputRef.current.value = String(pct);
    }
    if (scrubPhaseRef.current) {
      scrubPhaseRef.current.textContent = `${getActionPhaseLabel(st.action, u)} · ${pct}%`;
    }
  };

  const stepMotionByPct = (deltaPct: number) => {
    const st = loopStateRef.current;
    const period = getActionCyclePeriod(st.action);
    const isOneShot = st.action === 'lie' || st.action === 'lie2';
    const curU = isOneShot
      ? clamp(st.animTime / period, 0, 1)
      : ((st.animTime / period) % 1 + 1) % 1;
    const nextPct = isOneShot
      ? clamp(Math.round(curU * 100) + deltaPct, 0, 100)
      : (((Math.round(curU * 100) + deltaPct) % 100) + 100) % 100;
    scrubMotionToPct(nextPct);
  };

  const setLightAngle = (val: number) => {
    setLightAngleDegState(val);
    loopStateRef.current.lightAngleDeg = val;
    loopStateRef.current.needsRender = true;
  };

  const toggleInk = () => {
    setShowInkState((prev) => {
      loopStateRef.current.showInk = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleRim = () => {
    setShowRimState((prev) => {
      loopStateRef.current.showRim = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const setMotionSpeed = (val: number) => {
    setMotionSpeedState(val);
    loopStateRef.current.motionSpeed = val;
    loopStateRef.current.needsRender = true;
  };

  const toggleBreath = () => {
    setBreathEnabledState((prev) => {
      loopStateRef.current.breathEnabled = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleSmoothSkin = () => {
    setSmoothSkinState((prev) => {
      loopStateRef.current.smoothSkin = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleRebuildOverlay = () => {
    setShowRebuildOverlayState((prev) => {
      loopStateRef.current.showRebuildOverlay = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleQuads = () => {
    setShowQuadsState((prev) => {
      loopStateRef.current.showQuads = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleGuides = () => {
    setShowGuidesState((prev) => {
      loopStateRef.current.showGuides = !prev;
      loopStateRef.current.needsRender = true;
      return !prev;
    });
  };

  const toggleAutoSpin = () => {
    setAutoSpinState((prev) => {
      loopStateRef.current.autoSpin = !prev;
      return !prev;
    });
  };

  const selectFaceExpression = (preset: Exclude<FaceExpressionId, 'personalizada'>) => {
    const next: FacePoseState = {
      ...loopStateRef.current.facePose,
      ...FACE_PRESETS[preset],
      preset,
    };
    loopStateRef.current.facePose = next;
    loopStateRef.current.needsRender = true;
    setFacePoseState(next);
  };

  const updateFaceField = (
    field: Exclude<keyof FacePoseState, 'preset' | 'autoBlink'>,
    value: number
  ) => {
    const next: FacePoseState = {
      ...loopStateRef.current.facePose,
      [field]: value,
      preset: 'personalizada',
    };
    loopStateRef.current.facePose = next;
    loopStateRef.current.needsRender = true;
    setFacePoseState(next);
  };

  const toggleFaceAutoBlink = () => {
    setFacePoseState((prev) => {
      const next = { ...prev, autoBlink: !prev.autoBlink };
      loopStateRef.current.facePose = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const resetFacePose = () => {
    const next = { ...DEFAULT_FACE_POSE };
    loopStateRef.current.facePose = next;
    loopStateRef.current.needsRender = true;
    setFacePoseState(next);
  };

  const updateSkinLayer = <K extends keyof SkinLayerState>(key: K, value: SkinLayerState[K]) => {
    setSkinLayerState((prev) => {
      const next: SkinLayerState = { ...prev, [key]: value };
      if (key === 'style') {
        if (value === 'fortiche') next.freckles = true;
        else if (value === 'anime') next.freckles = false;
      }
      loopStateRef.current.skinLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateClothingLayer = <K extends keyof ClothingLayerState>(
    key: K,
    value: ClothingLayerState[K]
  ) => {
    setClothingLayerState((prev) => {
      const next: ClothingLayerState = { ...prev, [key]: value };
      loopStateRef.current.clothingLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const applyClothingFit = (looseness: number) => {
    setClothingLayerState((prev) => {
      const next: ClothingLayerState = { ...prev, enabled: true, looseness };
      loopStateRef.current.clothingLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateShortsLayer = <K extends keyof ShortsLayerState>(
    key: K,
    value: ShortsLayerState[K]
  ) => {
    setShortsLayerState((prev) => {
      const next: ShortsLayerState = { ...prev, [key]: value };
      loopStateRef.current.shortsLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const applyShortsLength = (length: number) => {
    setShortsLayerState((prev) => {
      const next: ShortsLayerState = { ...prev, enabled: true, length };
      loopStateRef.current.shortsLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateHairLayer = <K extends keyof HairLayerState>(key: K, value: HairLayerState[K]) => {
    setHairLayerState((prev) => {
      const next: HairLayerState = { ...prev, [key]: value };
      loopStateRef.current.hairLayer = next;
      if (key === 'enabled' && !value) {
        loopStateRef.current.hairOnlyView = false;
        setHairOnlyViewState(false);
      }
      loopStateRef.current.needsRender = true;
      return next;
    });
    if (key === 'style' && value === 'chanel2k') {
      loadOrGetAnime2KFaceBundle()
        .then(() => {
          loopStateRef.current.needsRender = true;
        })
        .catch(() => {});
    }
  };

  const toggleHairOnlyView = () => {
    setHairOnlyViewState((prev) => {
      const next = !prev;
      loopStateRef.current.hairOnlyView = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateMorph = (key: keyof MorphState, pct: number) => {
    const val = pct / 100;
    loopStateRef.current.morphs = { ...loopStateRef.current.morphs, [key]: val };
    loopStateRef.current.needsRender = true;
    setMorphsState((prev) => ({ ...prev, [key]: val }));
  };

  const resetMorphs = () => {
    loopStateRef.current.morphs = { ...DEFAULT_MORPHS };
    loopStateRef.current.needsRender = true;
    setMorphsState({ ...DEFAULT_MORPHS });
  };

  const selectHandPreset = (preset: Exclude<HandPresetId, 'personalizada'>) => {
    const next: HandPoseState = {
      ...loopStateRef.current.handPose,
      ...HAND_PRESETS[preset],
      preset,
      animate: false,
    };
    loopStateRef.current.handPose = next;
    loopStateRef.current.needsRender = true;
    setHandPoseState(next);
  };

  const updateHandField = (
    field: Exclude<keyof HandPoseState, 'preset' | 'animate'>,
    value: number
  ) => {
    const next: HandPoseState = {
      ...loopStateRef.current.handPose,
      [field]: value,
      preset: 'personalizada',
      animate: false,
    };
    loopStateRef.current.handPose = next;
    loopStateRef.current.needsRender = true;
    setHandPoseState(next);
  };

  const toggleHandAnimate = () => {
    setHandPoseState((prev) => {
      const next = { ...prev, animate: !prev.animate };
      loopStateRef.current.handPose = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const resetHandPose = () => {
    const next = { ...DEFAULT_HAND_POSE };
    loopStateRef.current.handPose = next;
    loopStateRef.current.needsRender = true;
    setHandPoseState(next);
  };

  const focusCamera = useCallback(
    (focus: CameraFocusId, viewAngle: 'dorsal' | 'palmar' = 'dorsal') => {
      if (focus === 'face') selectIsolationPart('head', 'rosto');
      else if (focus === 'body') selectIsolationPart('full');
      else if (focus === 'handL') selectIsolationPart('handL', 'maos', viewAngle);
      else if (focus === 'handR') selectIsolationPart('handR', 'maos', viewAngle);
      else if (focus === 'knees') selectIsolationPart('legs', 'pernas');
      else if (focus === 'feet') selectIsolationPart('feet', 'pes');
    },
    [selectIsolationPart]
  );

  const resetCamera = useCallback(() => {
    selectIsolationPart(loopStateRef.current.isolationPart);
  }, [selectIsolationPart]);

  const jumpToPreset = useCallback(
    (id: CameraPresetId) => {
      setAutoSpinState(false);
      loopStateRef.current.autoSpin = false;
      const found = CAMERA_PRESETS.find((p) => p.id === id) || CAMERA_PRESETS[0];
      const frame = computePartCamera(
        loopStateRef.current.isolationPart,
        activeShellRef.current,
        loopStateRef.current.action
      );
      camRef.current.goalTargetX = frame.tx;
      camRef.current.goalTargetY = frame.ty;
      camRef.current.goalTargetZ = frame.tz;
      camRef.current.goalZoom = frame.zoom;
      camRef.current.goalPanX = 0;
      camRef.current.goalPanY = 0;
      camRef.current.goalYaw = found.yaw;
      camRef.current.goalPitch = found.pitch;
      if (loopStateRef.current.layoutMode !== 'single') {
        camRef.current.yaw = found.yaw;
        camRef.current.pitch = found.pitch;
        setLayoutMode('single');
      }
      loopStateRef.current.needsRender = true;
    },
    [setLayoutMode]
  );

  // File import & GLB extraction
  const handleGLBFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseGLBArrayBuffer(reader.result as ArrayBuffer);
          importedRawRef.current = parsed;
          importedShellRef.current = parsed;
          activeShellRef.current = parsed;
          setImportedName(file.name);
          setAnalysisReport(analyzeShell(parsed, file.name));
          loopStateRef.current.needsRender = true;
          showToast(
            `GLB extraído (${parsed.verts.length.toLocaleString('pt-BR')}v / ${parsed.faces.length.toLocaleString('pt-BR')} tris).`
          );
        } catch (err) {
          showToast(err instanceof Error ? `Erro no GLB: ${err.message}` : 'Erro ao ler .GLB');
        }
      };
      reader.readAsArrayBuffer(file);
    },
    [showToast]
  );

  const handleJSONFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data: PackedMeshJSON = JSON.parse(String(reader.result || '{}'));
          if (!Array.isArray(data.v) || !Array.isArray(data.f) || data.f.length < 3) {
            showToast('Esse JSON não possui triângulos (f) válidos.');
            return;
          }
          const shell = bakeSmoothShell(buildMeshFromPackedJSON(data));
          importedRawRef.current = shell;
          importedShellRef.current = shell;
          activeShellRef.current = shell;
          setImportedName(file.name);
          setAnalysisReport(
            analyzeShell(
              shell,
              file.name,
              data.vertexCount ?? Math.floor(data.v.length / 3),
              data.triangleCount ?? Math.floor(data.f.length / 3)
            )
          );
          loopStateRef.current.needsRender = true;
          showToast(
            `JSON V2 carregado (${shell.verts.length.toLocaleString('pt-BR')}v / ${shell.faces.length.toLocaleString('pt-BR')} faces).`
          );
        } catch (err) {
          showToast(err instanceof Error ? `Erro no JSON: ${err.message}` : 'Erro ao ler JSON');
        }
      };
      reader.readAsText(file);
    },
    [showToast]
  );

  const previewDecimation = () => {
    const raw = importedRawRef.current;
    if (!raw) return;
    const packed = decimateShellForExport(raw, decimateTarget, importedName || 'modelo.glb');
    if (!packed.f.length) {
      showToast('Falha na redução: malha sem triângulos.');
      return;
    }
    const reduced = bakeSmoothShell(buildMeshFromPackedJSON(packed));
    importedShellRef.current = reduced;
    activeShellRef.current = reduced;
    setAnalysisReport(
      analyzeShell(
        reduced,
        `${importedName || 'importado'} (${packed.vertexCount}v)`,
        packed.vertexCount,
        packed.triangleCount
      )
    );
    loopStateRef.current.needsRender = true;
    showToast(`Prévia estrutural pronta (${packed.vertexCount}v meia-malha / ${packed.triangleCount} tris).`);
  };

  const exportV2JSON = () => {
    const isNative = !importedRawRef.current;
    const source = importedRawRef.current || activeShellRef.current;
    if (!source) return;
    const packed = isNative
      ? packShellToHalfJSON(source, `female_base_${meshMode}.json`)
      : decimateShellForExport(source, decimateTarget, importedName || 'female_base_model.glb');
    if (!packed.f.length) {
      showToast('Exportação bloqueada: 0 triângulos.');
      return;
    }
    const baseName = (importedName || 'female_base_model').replace(/\.(glb|json)$/i, '');
    const blob = new Blob([JSON.stringify(packed)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isNative
      ? `${baseName}_maos_corrigidas_${packed.vertexCount}v.json`
      : `${baseName}_estrutural_${packed.vertexCount}v.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Exportado: ${packed.vertexCount}v / ${packed.triangleCount} tris.`);
  };

  const flipImported180 = () => {
    [importedRawRef.current, importedShellRef.current].forEach((sh) => {
      if (!sh) return;
      for (let i = 0; i < sh.verts.length; i++) {
        sh.restX[i] = -sh.restX[i];
        sh.restZ[i] = -sh.restZ[i];
        sh.verts[i].x = sh.restX[i];
        sh.verts[i].z = sh.restZ[i];
      }
      rebakeShellRig(sh);
    });
    loopStateRef.current.needsRender = true;
    showToast('Modelo girado em 180° e rig recalculado.');
  };

  const restoreNativeBase = () => {
    importedRawRef.current = null;
    importedShellRef.current = null;
    setImportedName(null);
    const target =
      meshMode === 'subCC' && nativeSubRef.current
        ? nativeSubRef.current
        : meshMode === 'raw1650' && nativeRawRef.current
        ? nativeRawRef.current
        : nativeHandRefinedRef.current;
    if (target) {
      activeShellRef.current = target;
      setAnalysisReport(
        analyzeShell(
          target,
          meshMode === 'subCC'
            ? 'female_base_1650v (Catmull-Clark)'
            : meshMode === 'raw1650'
            ? 'female_base_model_estrutural_1650v.json'
            : 'female_base_1650v (Mão Refinada)',
          nativeMetaRef.current.halfV,
          nativeMetaRef.current.halfT
        )
      );
      loopStateRef.current.needsRender = true;
      showToast('Base Estrutural 1650v restaurada.');
    }
  };

  // V2 Isolated 2D -> 360° 3D Mesh Rebuild integration handlers (100% reversible)
  const applyV2RebuildToStudio = useCallback(
    (payload: {
      rebuiltShell: MeshShell;
      facePaintCanvas?: HTMLCanvasElement | null;
      showFacePaint3D?: boolean;
      showFace2DOverlay?: boolean;
      faceArtProfile?: FaceArtProfile | null;
      morphs: MorphState;
      skin: Partial<SkinLayerState>;
      hair: Partial<HairLayerState>;
      cloth: Partial<ClothingLayerState>;
      shorts: Partial<ShortsLayerState>;
    }) => {
      let targetShell = payload.rebuiltShell;
      if (!targetShell || targetShell.verts.length === 0) {
        const cached = getCachedAnime2KFaceBundle();
        if (cached?.shell) {
          targetShell = cached.shell;
        }
      }
      activeShellRef.current = targetShell;
      v2RebuiltShellRef.current = targetShell;

      if (payload.facePaintCanvas) {
        v2FacePaintCanvasRef.current = payload.facePaintCanvas;
        setFacePaintCanvasState(payload.facePaintCanvas);
        loopStateRef.current.facePaintCanvas = payload.facePaintCanvas;
      }
      if (payload.faceArtProfile) {
        v2ArtProfileRef.current = payload.faceArtProfile;
        setFaceArtProfileState(payload.faceArtProfile);
        loopStateRef.current.faceArtProfile = payload.faceArtProfile;
      }

      const usePaint3D = payload.showFacePaint3D !== undefined ? payload.showFacePaint3D : true;
      const useOverlay2D = payload.showFace2DOverlay !== undefined ? payload.showFace2DOverlay : false;
      const faceOpt: FaceModelOption = usePaint3D
        ? 'anime2k_paint'
        : useOverlay2D
        ? 'anime2k_vector'
        : 'anime2k_sculpt';
      setShowFacePaint3DState(usePaint3D);
      setShowFace2DOverlayState(useOverlay2D);
      setFaceModelOptionState(faceOpt);
      loopStateRef.current.faceModelOption = faceOpt;
      loopStateRef.current.showFacePaint3D = usePaint3D;
      loopStateRef.current.showFace2DOverlay = useOverlay2D;

      if (payload.rebuiltShell) {
        const fallbackPaint =
          payload.facePaintCanvas ||
          v2FacePaintCanvasRef.current ||
          getCachedAnime2KFaceBundle()?.facePaintCanvas;
        const fallbackArt =
          payload.faceArtProfile ||
          v2ArtProfileRef.current ||
          getCachedAnime2KFaceBundle()?.faceArtProfile;
        const prevCached = getCachedAnime2KFaceBundle();
        if (fallbackPaint && fallbackArt) {
          setCachedAnime2KFaceBundle({
            shell: payload.rebuiltShell,
            facePaintCanvas: fallbackPaint,
            faceArtProfile: fallbackArt,
            scannedHair: prevCached?.scannedHair,
          });
        }
      }

      clothShellRef.current = createTankTopShell();
      shortsShellRef.current = createShortsShell();
      scalpShellRef.current = createScalpShell();

      const nextMorphs: MorphState = { ...DEFAULT_MORPHS, ...payload.morphs };
      const nextSkin: SkinLayerState = { ...loopStateRef.current.skinLayer, ...payload.skin };
      const nextHair: HairLayerState = { ...loopStateRef.current.hairLayer, ...payload.hair };
      const nextCloth: ClothingLayerState = { ...loopStateRef.current.clothingLayer, ...payload.cloth };
      const nextShorts: ShortsLayerState = { ...loopStateRef.current.shortsLayer, ...payload.shorts };

      loopStateRef.current.morphs = nextMorphs;
      loopStateRef.current.skinLayer = nextSkin;
      loopStateRef.current.hairLayer = nextHair;
      loopStateRef.current.clothingLayer = nextCloth;
      loopStateRef.current.shortsLayer = nextShorts;
      loopStateRef.current.showQuads = false;
      loopStateRef.current.showRebuildOverlay = false;
      loopStateRef.current.needsRender = true;

      setMorphsState(nextMorphs);
      setSkinLayerState(nextSkin);
      setHairLayerState(nextHair);
      setClothingLayerState(nextCloth);
      setShortsLayerState(nextShorts);
      setShowQuadsState(false);
      setShowRebuildOverlayState(false);
      setV2AppliedToStudio(true);
      setV2LabOpen(false);
      setShowRefSheet(false);

      // Frame head cleanly in Three.js and open Rosto & Pele inspector
      setRostoSubTab('rosto');
      setActiveInspector('rosto');
      selectIsolationPart('head', 'rosto');

      setAnalysisReport(
        analyzeShell(
          payload.rebuiltShell,
          'Anime-2D-Rebuild-360-V2',
          nativeMetaRef.current.halfV,
          nativeMetaRef.current.halfT
        )
      );
      showToast('Novo Rosto Anime 2K (Remesh 1650 + Pintura 3D) aplicado no estúdio!');
    },
    [selectIsolationPart, showToast]
  );

  const restoreFromV2Rebuild = useCallback(() => {
    const target =
      meshMode === 'subCC' && nativeSubRef.current
        ? nativeSubRef.current
        : meshMode === 'raw1650' && nativeRawRef.current
        ? nativeRawRef.current
        : nativeHandRefinedRef.current;
    if (target) {
      activeShellRef.current = target;
      clothShellRef.current = createTankTopShell();
      shortsShellRef.current = createShortsShell();
      scalpShellRef.current = createScalpShell();
      setAnalysisReport(
        analyzeShell(
          target,
          meshMode === 'subCC'
            ? 'female_base_1650v (Catmull-Clark)'
            : meshMode === 'raw1650'
            ? 'female_base_model_estrutural_1650v.json'
            : 'female_base_1650v (Mão Refinada)',
          nativeMetaRef.current.halfV,
          nativeMetaRef.current.halfT
        )
      );
    }
    setFaceModelOptionState('original');
    setShowFacePaint3DState(false);
    setShowFace2DOverlayState(false);
    setFacePaintCanvasState(null);
    setFaceArtProfileState(null);

    loopStateRef.current.faceModelOption = 'original';
    loopStateRef.current.showFacePaint3D = false;
    loopStateRef.current.showFace2DOverlay = false;
    loopStateRef.current.facePaintCanvas = null;
    loopStateRef.current.faceArtProfile = null;
    loopStateRef.current.morphs = { ...DEFAULT_MORPHS };
    loopStateRef.current.skinLayer = { ...DEFAULT_SKIN_LAYER };
    loopStateRef.current.hairLayer = { ...DEFAULT_HAIR_LAYER };
    loopStateRef.current.clothingLayer = { ...DEFAULT_CLOTHING_LAYER };
    loopStateRef.current.shortsLayer = { ...DEFAULT_SHORTS_LAYER };
    loopStateRef.current.needsRender = true;

    setMorphsState({ ...DEFAULT_MORPHS });
    setSkinLayerState({ ...DEFAULT_SKIN_LAYER });
    setHairLayerState({ ...DEFAULT_HAIR_LAYER });
    setClothingLayerState({ ...DEFAULT_CLOTHING_LAYER });
    setShortsLayerState({ ...DEFAULT_SHORTS_LAYER });
    setV2AppliedToStudio(false);
    showToast('Malha e estilo originais restaurados (V2 desativado).');
  }, [meshMode, showToast]);

  const selectFaceModel = useCallback(
    async (option: FaceModelOption) => {
      setFaceModelOptionState(option);
      loopStateRef.current.faceModelOption = option;

      if (
        option === 'anime2k' ||
        option === 'anime2k_paint' ||
        option === 'anime2k_sculpt' ||
        option === 'anime2k_vector'
      ) {
        let bundle = getCachedAnime2KFaceBundle();
        if (!bundle || !v2RebuiltShellRef.current) {
          showToast('Carregando Rosto Anime 2K...');
          try {
            bundle = await loadOrGetAnime2KFaceBundle();
            v2RebuiltShellRef.current = bundle.shell;
            v2FacePaintCanvasRef.current = bundle.facePaintCanvas;
            v2ArtProfileRef.current = bundle.faceArtProfile;
          } catch (err) {
            console.error('Failed to load Anime 2K face bundle:', err);
            showToast('Erro ao carregar o rosto Anime 2K');
            return;
          }
        }
        if (v2RebuiltShellRef.current) {
          activeShellRef.current = v2RebuiltShellRef.current;
        }
        if (v2FacePaintCanvasRef.current) {
          setFacePaintCanvasState(v2FacePaintCanvasRef.current);
          loopStateRef.current.facePaintCanvas = v2FacePaintCanvasRef.current;
        }
        if (v2ArtProfileRef.current) {
          setFaceArtProfileState(v2ArtProfileRef.current);
          loopStateRef.current.faceArtProfile = v2ArtProfileRef.current;
        }

        const isPaint = option === 'anime2k' || option === 'anime2k_paint';
        const isVector = option === 'anime2k_vector';

        loopStateRef.current.showFacePaint3D = isPaint;
        setShowFacePaint3DState(isPaint);
        loopStateRef.current.showFace2DOverlay = isVector;
        setShowFace2DOverlayState(isVector);
        setV2AppliedToStudio(true);

        setRostoSubTab('rosto');
        setActiveInspector('rosto');
        selectIsolationPart('head', 'rosto');

        const label =
          option === 'anime2k_sculpt'
            ? 'Rosto Anime 2K (Só Escultura 3D) ativado!'
            : option === 'anime2k_vector'
            ? 'Rosto Anime 2K (Traço Vetor 2D) ativado!'
            : 'Rosto Anime 2K (Remesh 1650 + Pintura 3D) ativado!';
        showToast(label);
      } else {
        const target =
          meshMode === 'subCC' && nativeSubRef.current
            ? nativeSubRef.current
            : meshMode === 'raw1650' && nativeRawRef.current
            ? nativeRawRef.current
            : nativeHandRefinedRef.current;
        if (target) {
          activeShellRef.current = target;
        }
        loopStateRef.current.facePaintCanvas = null;
        loopStateRef.current.showFacePaint3D = false;
        loopStateRef.current.showFace2DOverlay = false;
        setFacePaintCanvasState(null);
        setShowFacePaint3DState(false);
        setShowFace2DOverlayState(false);
        setV2AppliedToStudio(false);

        setRostoSubTab('rosto');
        setActiveInspector('rosto');
        selectIsolationPart('head', 'rosto');
        showToast('Rosto Base Original restaurado.');
      }
      loopStateRef.current.needsRender = true;
    },
    [meshMode, selectIsolationPart, showToast]
  );

  const toggleFacePaint3D = useCallback(() => {
    setShowFacePaint3DState((prev) => {
      const next = !prev;
      loopStateRef.current.showFacePaint3D = next;
      const nextOpt: FaceModelOption = next
        ? 'anime2k_paint'
        : showFace2DOverlay
        ? 'anime2k_vector'
        : 'anime2k_sculpt';
      setFaceModelOptionState(nextOpt);
      loopStateRef.current.faceModelOption = nextOpt;
      loopStateRef.current.needsRender = true;
      return next;
    });
  }, [showFace2DOverlay]);

  const toggleFace2DOverlay = useCallback(() => {
    setShowFace2DOverlayState((prev) => {
      const next = !prev;
      loopStateRef.current.showFace2DOverlay = next;
      const nextOpt: FaceModelOption = showFacePaint3D
        ? 'anime2k_paint'
        : next
        ? 'anime2k_vector'
        : 'anime2k_sculpt';
      setFaceModelOptionState(nextOpt);
      loopStateRef.current.faceModelOption = nextOpt;
      loopStateRef.current.needsRender = true;
      return next;
    });
  }, [showFacePaint3D]);

  const compositeExportCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    renderFrame();
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = paletteKey === 'paper' ? '#ebe3d6' : '#0f2739';
    ctx.fillRect(0, 0, out.width, out.height);
    const r3d = renderer3dRef.current;
    const hairBack = hairBackCanvasRef.current;
    if (loopStateRef.current.renderEngine === 'webgl' && r3d) {
      if (hairBack) {
        ctx.drawImage(hairBack, 0, 0, out.width, out.height);
      }
      ctx.drawImage(r3d.domElement, 0, 0, out.width, out.height);
    }
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  };

  const exportPNG = () => {
    const out = compositeExportCanvas();
    if (!out) return;
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `female_base_${isolationPart}_${action}.png`;
    a.click();
    showToast('Imagem exportada em .PNG.');
  };

  const export6AnglesPNG = () => {
    const prevMode = loopStateRef.current.layoutMode;
    const runExport = () => {
      const out = compositeExportCanvas();
      if (!out) return;
      const a = document.createElement('a');
      a.href = out.toDataURL('image/png');
      a.download = `female_base_${isolationPart}_6angulos.png`;
      a.click();
      if (prevMode !== 'sheet') setLayoutMode(prevMode);
      showToast('Folha de 6 Ângulos exportada em .PNG.');
    };

    if (prevMode !== 'sheet') {
      setLayoutMode('sheet');
      window.setTimeout(runExport, 80);
    } else {
      runExport();
    }
  };

  // Drag & Drop handlers on root container
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (/\.glb$/i.test(file.name)) handleGLBFile(file);
    else if (/\.json$/i.test(file.name)) handleJSONFile(file);
    else showToast('Solte um arquivo .GLB ou .JSON V2.');
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (layoutMode !== 'single') return;
    dragRef.current.active = true;
    const mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    dragRef.current.mode = mode;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    setIsPanning(mode === 'pan');
    if (mode === 'orbit' && autoSpin) toggleAutoSpin();
  };

  const onCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (layoutMode !== 'single') return;
    camRef.current.goalZoom = clamp(
      camRef.current.goalZoom * (e.deltaY > 0 ? 0.9 : 1.11),
      0.5,
      13.5
    );
    loopStateRef.current.needsRender = true;
  };

  // Reusable Painted Hair Control Block (used in Rosto -> Cabelo and Estilo)
  const renderHairControls = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          Cabelo + Touca Base
        </span>
        <div className="flex items-center gap-1">
          {hairLayer.enabled && (
            <button
              type="button"
              onClick={toggleHairOnlyView}
              title="Isolar apenas a touca do couro cabeludo e os fios do cabelo"
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                hairOnlyView
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/14 dark:hover:bg-white/16'
              }`}
            >
              Só Cabelo
            </button>
          )}
          <button
            type="button"
            onClick={() => updateHairLayer('enabled', !hairLayer.enabled)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
              hairLayer.enabled
                ? 'bg-amber-600 text-white'
                : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
            }`}
          >
            {hairLayer.enabled ? 'Ativo' : 'Oculto'}
          </button>
        </div>
      </div>

      {hairLayer.enabled && (
        <>
          <div className="grid grid-cols-3 gap-1">
            {HAIR_STYLE_OPTIONS.map((opt) => {
              const active = hairLayer.style === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateHairLayer('style', opt.id)}
                  className={`py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-900/6 dark:bg-white/8 text-slate-600 dark:text-slate-300 hover:bg-slate-900/12 dark:hover:bg-white/14'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Pintura
            </span>
            <div className="flex items-center gap-1.5">
              {HAIR_COLOR_IDS.map((cid) => {
                const hp = HAIR_PALETTES[cid];
                const active = hairLayer.color === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    title={hp.label}
                    onClick={() => updateHairLayer('color', cid)}
                    className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                      active
                        ? 'scale-115 ring-2 ring-amber-500 border-white'
                        : 'border-slate-900/25 dark:border-white/30 hover:scale-110'
                    }`}
                    style={{ backgroundColor: hp.swatch }}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block">
              <div className="flex items-center justify-between text-[10.5px] text-slate-600 dark:text-slate-300 mb-0.5">
                <span>Volume</span>
                <span className="font-mono tabular-nums">{Math.round(hairLayer.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hairLayer.volume * 100)}
                onChange={(e) => updateHairLayer('volume', Number(e.target.value) / 100)}
                className="studio-range w-full"
              />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-[10.5px] text-slate-600 dark:text-slate-300 mb-0.5">
                <span>Movimento nas pontas</span>
                <span className="font-mono tabular-nums">{Math.round(hairLayer.motion * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hairLayer.motion * 100)}
                onChange={(e) => updateHairLayer('motion', Number(e.target.value) / 100)}
                className="studio-range w-full"
              />
            </label>
          </div>
        </>
      )}
    </div>
  );

  // Reusable Limb Inspection Quick Card (Braços, Pernas, Pés)
  const renderLimbInspectionCard = (description: string) => (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={toggleSmoothSkin}
          className={`py-1.5 px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
            smoothSkin
              ? 'bg-teal-600 text-white'
              : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
          }`}
        >
          Pele Lisa
        </button>
        <button
          type="button"
          onClick={toggleQuads}
          className={`py-1.5 px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
            showQuads
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
          }`}
        >
          Ver Malha
        </button>
        <button
          type="button"
          onClick={toggleRebuildOverlay}
          className={`py-1.5 px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
            showRebuildOverlay
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
          }`}
        >
          Mapa Rebuild
        </button>
        <button
          type="button"
          onClick={toggleInk}
          className={`py-1.5 px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
            showInk
              ? 'bg-amber-600 text-white'
              : 'bg-slate-900/6 dark:bg-white/8 text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
          }`}
        >
          Contorno
        </button>
      </div>

      <div className="pt-2 border-t border-slate-900/10 dark:border-white/10">
        <button
          type="button"
          onClick={() => selectIsolationPart('full', null)}
          className="w-full py-1.5 px-3 rounded-lg bg-slate-900 text-white dark:bg-sky-600 hover:opacity-90 text-[11px] font-semibold transition-opacity cursor-pointer"
        >
          Voltar ao Corpo Inteiro
        </button>
      </div>
    </div>
  );

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className="relative w-screen h-screen overflow-hidden text-slate-900 dark:text-slate-100"
    >
      {/* Atmospheric Studio Backdrop */}
      <div
        className="fixed inset-0 z-0 transition-colors duration-300"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 50% 42%, #1b384d 0%, #0e2233 58%, #07121c 100%)'
            : 'radial-gradient(circle at 50% 42%, #f7f3ec 0%, #ebe3d6 65%, #dcd1bf 100%)',
        }}
      />

      {/* Hidden File Inputs */}
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleGLBFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleJSONFile(f);
          e.target.value = '';
        }}
      />

      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-teal-400 bg-slate-900/95 px-8 py-6 text-center text-white shadow-2xl">
            <div className="text-base font-semibold text-teal-300">
              Solte seu arquivo .GLB ou .JSON V2 aqui
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Extração estrutural 3D instantânea no estúdio
            </p>
          </div>
        </div>
      )}

      {/* Full-Bleed 3D WebGL + 2D Art Overlay Stage */}
      <div className="fixed top-14 bottom-14 left-3 right-3 flex items-center justify-center pointer-events-none z-10">
        <div
          ref={stageRef}
          className={
            layoutMode === 'single'
              ? 'fixed inset-0 w-screen h-screen pointer-events-auto'
              : 'relative w-[min(100%,calc((100vh-120px)*16/9))] h-[min(100%,calc((100vw-24px)*9/16))] rounded-xl overflow-hidden border border-slate-900/12 dark:border-sky-200/15 shadow-2xl pointer-events-auto'
          }
        >
          {/* Pure 2D Painted Hair BACK Layer */}
          <canvas
            ref={hairBackCanvasRef}
            className={`absolute inset-0 w-full h-full block pointer-events-none ${
              renderEngine === 'webgl' ? 'block' : 'hidden'
            }`}
          />

          {/* Isolated Three.js WebGL2 Mount Container */}
          <div
            ref={webglMountRef}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              renderEngine === 'webgl' ? 'block' : 'hidden'
            }`}
          />

          {/* Interactive Canvas: Face/Hair Overlay in WebGL mode, or Full Saved 2D Engine */}
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={onCanvasPointerDown}
            onWheel={onCanvasWheel}
            className={`absolute inset-0 w-full h-full block touch-none ${
              layoutMode === 'single'
                ? isPanning
                  ? 'cursor-move'
                  : 'cursor-grab active:cursor-grabbing'
                : 'cursor-default'
            }`}
          />

          {/* 6-Angle Turnaround Sheet Interactive Grid */}
          {layoutMode === 'sheet' && (
            <div className="absolute inset-0 z-20 grid grid-cols-2 md:grid-cols-3 grid-rows-3 md:grid-rows-2 gap-1.5 p-1.5 pointer-events-none">
              {SHEET_SPECS.map((spec) => (
                <div
                  key={spec.id}
                  ref={(el) => {
                    slotRefs.current[spec.id] = el;
                  }}
                  role="button"
                  tabIndex={0}
                  onClick={() => jumpToPreset(spec.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') jumpToPreset(spec.id);
                  }}
                  className="relative rounded-lg border border-slate-900/10 dark:border-sky-200/15 hover:border-teal-600/70 dark:hover:border-teal-400/70 hover:bg-teal-500/[0.04] transition-colors pointer-events-auto cursor-pointer"
                >
                  <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[11px] font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap pointer-events-none">
                    {spec.label}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Loading / Error State */}
          {(loading || loadError) && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/10 backdrop-blur-[2px]">
              <div className="rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-900/10 dark:border-white/10 px-6 py-4 text-center shadow-lg max-w-sm">
                {loading ? (
                  <>
                    <div className="text-sm font-semibold">Carregando malha base 1.650v...</div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Preparando rig anatômico e camadas de pintura.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                      Erro ao carregar malha base
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{loadError}</p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Minimalist 3-Zone Top Bar */}
      <header className="fixed top-3 left-4 right-4 z-30 flex items-center justify-between gap-2 pointer-events-none">
        {/* Left Zone: Wordmark + quiet unboxed active focus */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 px-3 py-1.5 shadow-sm">
          <h1 className="text-xs font-bold tracking-tight whitespace-nowrap shrink-0">
            Studio Base
          </h1>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
            {PART_LABEL[isolationPart]}
          </span>
          {analysisReport && (
            <>
              <span aria-hidden="true" className="hidden md:inline text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="hidden md:inline text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {analysisReport.fullVertices.toLocaleString('pt-BR')}v
              </span>
            </>
          )}
          {isolationPart !== 'full' && (
            <button
              type="button"
              onClick={() => selectIsolationPart('full', null)}
              className="ml-1 pl-2 border-l border-slate-900/12 dark:border-white/14 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver Inteiro
            </button>
          )}
        </div>

        {/* Center Zone: View Mode + Render Engine */}
        <div className="pointer-events-auto hidden sm:flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 px-1.5 py-1 shadow-sm">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setLayoutMode('single')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single'
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              360° Livre
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('sheet')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'sheet'
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              6 Ângulos
            </button>
          </div>

          <div className="h-4 w-px bg-slate-900/12 dark:bg-white/14" />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setRenderEngine('webgl')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                renderEngine === 'webgl'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Box className="w-3 h-3" />
              Three.js
            </button>
            <button
              type="button"
              onClick={() => setRenderEngine('2d')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                renderEngine === '2d'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              2D Salvo
            </button>
          </div>

          <div className="h-4 w-px bg-slate-900/12 dark:bg-white/14" />

          {/* Direct Face Model Switcher in Top Bar */}
          <div className="flex items-center gap-0.5">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-1">
              Rosto:
            </span>
            <button
              type="button"
              onClick={() => selectFaceModel('original')}
              title="Restaurar Rosto Base Original (Fortiche / Arcane)"
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                faceModelOption === 'original'
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => selectFaceModel('anime2k_paint')}
              title="Ativar Rosto Anime 2K com Pintura 3D (Textura UV Three.js)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                faceModelOption === 'anime2k' || faceModelOption === 'anime2k_paint'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-teal-700 dark:text-teal-300 hover:bg-teal-500/15'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Anime 2K
            </button>
            <button
              type="button"
              onClick={() => selectFaceModel('anime2k_sculpt')}
              title="Rosto Anime 2K com Só Escultura 3D (Sem Pintura UV)"
              className={`hidden md:inline-block px-1.5 py-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                faceModelOption === 'anime2k_sculpt'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Só 3D
            </button>
          </div>
        </div>

        {/* Right Zone: V2 2D->3D Lab Toggle + Reference Toggle + Primary Export CTA */}
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 px-2 py-1 shadow-sm">
          <button
            type="button"
            onClick={() => setV2LabOpen(true)}
            title="Abrir Laboratório Isolado V2: Imagem Anime 2D → Desenho 2D à Mão → Rebuild 360° com Malha"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
              v2LabOpen || v2AppliedToStudio
                ? 'bg-teal-600 text-white'
                : 'bg-teal-500/15 text-teal-800 dark:text-teal-300 hover:bg-teal-500/25'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            2D→3D V2
          </button>
          {v2AppliedToStudio && (
            <button
              type="button"
              onClick={restoreFromV2Rebuild}
              title="Remover rebuild V2 e voltar imediatamente para a malha original"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Sair V2
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowRefSheet((v) => !v)}
            title="Comparar com a folha de referência 2D da personagem"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showRefSheet
                ? 'bg-amber-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Ref. 2D
          </button>
          <button
            type="button"
            onClick={exportPNG}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            .PNG
          </button>
        </div>
      </header>

      {/* Inside-Canvas Hexagonal Honeycomb Navigation */}
      <HoneycombNav
        collapsed={honeycombCollapsed}
        onToggleCollapse={() => setHoneycombCollapsed((v) => !v)}
        activeRoot={activeRoot}
        corpoOpen={corpoOpen}
        isolationPart={isolationPart}
        activeInspector={activeInspector}
        onSelectRoot={handleSelectRoot}
        onSelectPart={(part, inspector) => {
          setActiveRoot('corpo');
          if (inspector === 'rosto') {
            setRostoSubTab('rosto');
          }
          selectIsolationPart(part, inspector);
        }}
        onSelectMeasures={handleSelectMeasures}
      />

      {/* Contextual Right Inspector Card (Only renders controls for the selected Honeycomb cell) */}
      {layoutMode === 'single' && activeInspector && (
        <aside className="fixed top-16 right-4 z-30 w-[278px] max-w-[calc(100vw-32px)] max-h-[calc(100vh-132px)] overflow-y-auto rounded-xl bg-white/92 dark:bg-[#091421]/90 backdrop-blur-md border border-slate-900/12 dark:border-sky-200/15 shadow-lg p-3">
          {/* Card Header */}
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100">
              {INSPECTOR_TITLE[activeInspector]}
            </span>
            <button
              type="button"
              onClick={() => setActiveInspector(null)}
              aria-label="Fechar painel contextual"
              className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-900/8 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 1. ROSTO & CABELO */}
          {activeInspector === 'rosto' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setRostoSubTab('rosto')}
                  className={`py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    rostoSubTab === 'rosto'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Rosto & Modelo
                </button>
                <button
                  type="button"
                  onClick={() => setRostoSubTab('cabelo')}
                  className={`py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    rostoSubTab === 'cabelo'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Cabelo
                </button>
              </div>

              {rostoSubTab === 'cabelo' ? (
                renderHairControls()
              ) : (
                <FaceControlsPanel
                  facePose={facePose}
                  skinLayer={skinLayer}
                  cameraFocus={cameraFocus}
                  breathEnabled={breathEnabled}
                  showRebuildOverlay={showRebuildOverlay}
                  faceModelOption={faceModelOption}
                  showFacePaint3D={showFacePaint3D}
                  showFace2DOverlay={showFace2DOverlay}
                  onSelectFaceModel={selectFaceModel}
                  onToggleFacePaint3D={toggleFacePaint3D}
                  onToggleFace2DOverlay={toggleFace2DOverlay}
                  onOpenV2Lab={() => setV2LabOpen(true)}
                  onSelectExpression={selectFaceExpression}
                  onChangeField={updateFaceField}
                  onChangeSkin={updateSkinLayer}
                  onToggleAutoBlink={toggleFaceAutoBlink}
                  onToggleBreath={toggleBreath}
                  onToggleRebuildOverlay={toggleRebuildOverlay}
                  onResetFace={resetFacePose}
                  onFocusCamera={focusCamera}
                />
              )}
            </div>
          )}

          {/* 2. MÃOS ISOLADAS */}
          {activeInspector === 'maos' && (
            <div className="space-y-3">
              {/* Hand Isolation Switcher */}
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06]">
                {(
                  [
                    { id: 'handR', label: 'Mão Dir.' },
                    { id: 'handL', label: 'Mão Esq.' },
                    { id: 'hands', label: 'Ambas' },
                  ] as Array<{ id: IsolationPart; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectIsolationPart(item.id, 'maos')}
                    className={`py-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isolationPart === item.id
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <HandControlsPanel
                handPose={handPose}
                cameraFocus={cameraFocus}
                onSelectPreset={selectHandPreset}
                onChangeField={updateHandField}
                onToggleAnimate={toggleHandAnimate}
                onResetHand={resetHandPose}
                onFocusCamera={focusCamera}
              />
            </div>
          )}

          {/* 3. BRAÇOS / PERNAS / PÉS ISOLADOS */}
          {activeInspector === 'bracos' && (
            <div className="space-y-3">
              {renderLimbInspectionCard(
                'Apenas ombros, braços, cotovelos e antebraços estão isolados no canvas para inspeção de topologia e dobra.'
              )}
              <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-1.5">
                <span className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                  Coreografias de Ombro & Braços
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'armT', label: 'Pose T' },
                      { id: 'clapFront', label: 'Palma Frente' },
                      { id: 'armsUp', label: 'Palma Alto' },
                      { id: 'heartHead', label: 'Coração' },
                      { id: 'armSeq', label: 'Coreo Braços' },
                      { id: 'jumpingJack', label: 'Polichinelo' },
                    ] as Array<{ id: ActionType; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setAction(item.id);
                        setActiveInspector('acoes');
                      }}
                      className={`py-1 px-2 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                        action === item.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {activeInspector === 'pernas' &&
            renderLimbInspectionCard(
              'Apenas quadril, coxas, joelhos e panturrilhas estão isolados no canvas para revisar curvas e articulações.'
            )}
          {activeInspector === 'pes' &&
            renderLimbInspectionCard(
              'Apenas tornozelos, pés e dedos estão isolados no canvas com zoom macro de contato ao solo.'
            )}

          {/* 4. MEDIDAS DO CORPO */}
          {activeInspector === 'medidas' && (
            <div className="space-y-2.5">
              {MORPH_CONTROLS.map((ctrl) => {
                const pct = Math.round(morphs[ctrl.key] * 100);
                return (
                  <div key={ctrl.key}>
                    <div className="flex justify-between text-[11px] mb-0.5">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {ctrl.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {pct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      value={pct}
                      aria-label={ctrl.label}
                      onChange={(e) => updateMorph(ctrl.key, Number(e.target.value))}
                      className="studio-range w-full"
                    />
                  </div>
                );
              })}

              <div className="pt-2 border-t border-slate-900/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={resetMorphs}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-900/[0.07] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar Proporções
                </button>
              </div>
            </div>
          )}

          {/* 5. ESTILO & PELE */}
          {activeInspector === 'estilo' && (
            <div className="space-y-3">
              {/* Scene Palette */}
              <div>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Iluminação de Cena
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['paper', 'fortiche', 'zaun'] as PaletteKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPalette(key)}
                      className={`py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        paletteKey === key
                          ? 'bg-slate-900 text-white dark:bg-sky-600'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {PALETTES[key].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Skin Style & Swatches */}
              <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Estilo da Pele
                  </span>
                  <Layers className="w-3.5 h-3.5 text-teal-500" />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {SKIN_STYLE_BUTTONS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => updateSkinLayer('style', st.id)}
                      className={`py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        skinLayer.style === st.id
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-[10.5px] mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300">Volume da Pele</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {Math.round(skinLayer.thickness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(skinLayer.thickness * 100)}
                    onChange={(e) => updateSkinLayer('thickness', Number(e.target.value) / 100)}
                    className="studio-range w-full"
                  />
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                    Tom
                  </span>
                  <div className="flex items-center gap-1.5">
                    {SKIN_TONE_IDS.map((toneId) => {
                      const t = SKIN_TONES[toneId];
                      const active = skinLayer.skinTone === toneId;
                      return (
                        <button
                          key={toneId}
                          type="button"
                          title={t.label}
                          onClick={() => updateSkinLayer('skinTone', toneId)}
                          style={{ backgroundColor: t.swatch }}
                          className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                            active
                              ? 'scale-115 ring-2 ring-teal-500 border-white'
                              : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                    Olhos
                  </span>
                  <div className="flex items-center gap-1.5">
                    {EYE_COLOR_IDS.map((eyeId) => {
                      const eColor = EYE_IRIS_COLORS[eyeId];
                      const active = skinLayer.eyeColor === eyeId;
                      return (
                        <button
                          key={eyeId}
                          type="button"
                          title={eColor.label}
                          onClick={() => updateSkinLayer('eyeColor', eyeId)}
                          style={{ backgroundColor: eColor.swatch }}
                          className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                            active
                              ? 'scale-115 ring-2 ring-teal-500 border-white'
                              : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                          }`}
                        />
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => updateSkinLayer('freckles', !skinLayer.freckles)}
                      className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                        skinLayer.freckles
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Sardas
                    </button>
                  </div>
                </div>
              </div>

              {/* Painted Hair Quick Controls */}
              <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5">
                {renderHairControls()}
              </div>
            </div>
          )}

          {/* 6. ROUPAS */}
          {activeInspector === 'roupas' && (
            <div className="space-y-3">
              {/* Regata */}
              <div className="space-y-2 pb-2.5 border-b border-slate-900/10 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <Shirt className="w-3.5 h-3.5 text-sky-500" />
                    Regata Leve
                  </span>
                  <button
                    type="button"
                    onClick={() => updateClothingLayer('enabled', !clothingLayer.enabled)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      clothingLayer.enabled
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {clothingLayer.enabled ? 'Vestida' : 'Sem'}
                  </button>
                </div>

                {clothingLayer.enabled && (
                  <>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10.5px] text-slate-600 dark:text-slate-300">Tecido</span>
                      <div className="flex items-center gap-1.5">
                        {CLOTHING_COLOR_IDS.map((cid) => {
                          const cp = CLOTH_PALETTES[cid];
                          const active = clothingLayer.color === cid;
                          return (
                            <button
                              key={cid}
                              type="button"
                              title={cp.label}
                              onClick={() => updateClothingLayer('color', cid)}
                              style={{ backgroundColor: cp.swatch }}
                              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                active
                                  ? 'scale-115 ring-2 ring-sky-500 border-white'
                                  : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                        Decote
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateClothingLayer('showMagneticPins', !clothingLayer.showMagneticPins)
                        }
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold transition-colors cursor-pointer ${
                          clothingLayer.showMagneticPins
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Magnet className="w-2.5 h-2.5" />
                        Imãs
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {NECKLINE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateClothingLayer('necklineStyle', opt.id)}
                          className={`py-1 rounded-md text-[9.5px] font-semibold transition-colors cursor-pointer ${
                            clothingLayer.necklineStyle === opt.id
                              ? 'bg-sky-600 text-white'
                              : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Profundidade</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(clothingLayer.necklineDepth * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(clothingLayer.necklineDepth * 100)}
                        onChange={(e) =>
                          updateClothingLayer('necklineDepth', Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: 'Ajustada', v: 0.05, active: clothingLayer.looseness <= 0.2 },
                        {
                          label: 'Média',
                          v: 0.45,
                          active: clothingLayer.looseness > 0.2 && clothingLayer.looseness <= 0.65,
                        },
                        { label: 'Solta', v: 0.85, active: clothingLayer.looseness > 0.65 },
                      ].map((fit) => (
                        <button
                          key={fit.label}
                          type="button"
                          onClick={() => applyClothingFit(fit.v)}
                          className={`py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                            fit.active
                              ? 'bg-sky-600 text-white'
                              : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {fit.label}
                        </button>
                      ))}
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Ajuste ao Corpo</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round((1 - clothingLayer.looseness) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((1 - clothingLayer.looseness) * 100)}
                        onChange={(e) =>
                          updateClothingLayer('looseness', 1 - Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Brisa do Tecido</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(clothingLayer.breeze * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(clothingLayer.breeze * 100)}
                        onChange={(e) =>
                          updateClothingLayer('breeze', Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Shorts */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Shorts Curto
                  </span>
                  <button
                    type="button"
                    onClick={() => updateShortsLayer('enabled', !shortsLayer.enabled)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      shortsLayer.enabled
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {shortsLayer.enabled ? 'Vestido' : 'Sem'}
                  </button>
                </div>

                {shortsLayer.enabled && (
                  <>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10.5px] text-slate-600 dark:text-slate-300">Tecido</span>
                      <div className="flex items-center gap-1.5">
                        {SHORTS_COLOR_IDS.map((sid) => {
                          const sp = SHORTS_PALETTES[sid];
                          const active = shortsLayer.color === sid;
                          return (
                            <button
                              key={sid}
                              type="button"
                              title={sp.label}
                              onClick={() => updateShortsLayer('color', sid)}
                              style={{ backgroundColor: sp.swatch }}
                              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                active
                                  ? 'scale-115 ring-2 ring-indigo-500 border-white'
                                  : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: 'Hotpants', v: 0.1, active: shortsLayer.length <= 0.22 },
                        {
                          label: 'Curto',
                          v: 0.36,
                          active: shortsLayer.length > 0.22 && shortsLayer.length <= 0.62,
                        },
                        { label: 'Meia-Coxa', v: 0.78, active: shortsLayer.length > 0.62 },
                      ].map((len) => (
                        <button
                          key={len.label}
                          type="button"
                          onClick={() => applyShortsLength(len.v)}
                          className={`py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                            len.active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {len.label}
                        </button>
                      ))}
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Comprimento</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(shortsLayer.length * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(shortsLayer.length * 100)}
                        onChange={(e) =>
                          updateShortsLayer('length', Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Altura da Cintura</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(shortsLayer.rise * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(shortsLayer.rise * 100)}
                        onChange={(e) => updateShortsLayer('rise', Number(e.target.value) / 100)}
                        className="studio-range w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Folga nas Coxas</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(shortsLayer.fit * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(shortsLayer.fit * 100)}
                        onChange={(e) => updateShortsLayer('fit', Number(e.target.value) / 100)}
                        className="studio-range w-full"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 7. AÇÕES & MOVIMENTO */}
          {activeInspector === 'acoes' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {ACTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAction(item.id)}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      action === item.id
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Controle de Movimento (Ir e Voltar no Ciclo) */}
              <div className="rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Ir e Voltar (Ciclo)
                  </span>
                  <span
                    ref={scrubPhaseRef}
                    className="font-mono tabular-nums text-[10px] text-teal-600 dark:text-teal-400 font-semibold"
                  >
                    {`${getActionPhaseLabel(action, motionScrubPct / 100)} · ${motionScrubPct}%`}
                  </span>
                </div>

                <input
                  ref={scrubInputRef}
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={motionScrubPct}
                  onChange={(e) => scrubMotionToPct(Number(e.target.value))}
                  className="studio-range w-full"
                />

                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => stepMotionByPct(-4)}
                    className="py-1 rounded-md bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/12 dark:hover:bg-white/14 text-[10px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    ◀ Voltar
                  </button>
                  <button
                    type="button"
                    onClick={toggleMotionPaused}
                    className={`inline-flex items-center justify-center gap-1 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      motionPaused
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-900/[0.08] dark:bg-white/[0.12] text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {motionPaused ? (
                      <>
                        <Play className="w-3 h-3" />
                        Play
                      </>
                    ) : (
                      <>
                        <Pause className="w-3 h-3" />
                        Pausar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepMotionByPct(4)}
                    className="py-1 rounded-md bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/12 dark:hover:bg-white/14 text-[10px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    Avançar ▶
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                    <Gauge className="w-3.5 h-3.5 text-teal-500" />
                    Velocidade
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {motionSpeed.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={160}
                  step={5}
                  value={Math.round(motionSpeed * 100)}
                  onChange={(e) => setMotionSpeed(Number(e.target.value) / 100)}
                  className="studio-range w-full"
                />
              </div>

              <button
                type="button"
                onClick={toggleBreath}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  breathEnabled
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200'
                }`}
              >
                <Wind className="w-3.5 h-3.5" />
                Respiração Viva {breathEnabled ? 'Ativa' : 'Pausada'}
              </button>

              <button
                type="button"
                onClick={() => setShowRefSheet((v) => !v)}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  showRefSheet
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                {showRefSheet ? 'Ocultar Referências 2D' : 'Ver Referências 2D das Poses'}
              </button>
            </div>
          )}

          {/* 8. ESTÚDIO & MALHA */}
          {activeInspector === 'estudio' && (
            <div className="space-y-3">
              {/* Mesh Resolution */}
              <div>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Resolução da Malha
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'handRefined', label: 'Anatômica' },
                      { id: 'raw1650', label: '1650v' },
                      { id: 'subCC', label: subdividing ? '...' : 'Suave CC' },
                    ] as Array<{ id: MeshQualityMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={m.id === 'subCC' && subdividing}
                      onClick={() => setMeshMode(m.id)}
                      className={`py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        meshMode === m.id && !importedName
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Light Angle */}
              <div>
                <div className="flex items-center justify-between text-[11px] mb-0.5">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    Direção da Luz
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {lightAngleDeg > 0 ? `+${lightAngleDeg}°` : `${lightAngleDeg}°`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-85}
                  max={85}
                  value={lightAngleDeg}
                  onChange={(e) => setLightAngle(Number(e.target.value))}
                  className="studio-range w-full"
                />
              </div>

              {/* Render Overlays */}
              <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Visualização
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { label: 'Pele Lisa', active: smoothSkin, onClick: toggleSmoothSkin },
                    { label: 'Malha', active: showQuads, onClick: toggleQuads },
                    { label: 'Rebuild', active: showRebuildOverlay, onClick: toggleRebuildOverlay },
                    { label: 'Contorno', active: showInk, onClick: toggleInk },
                    { label: 'Rim', active: showRim, onClick: toggleRim },
                    { label: 'Guias 2D', active: showGuides, onClick: toggleGuides },
                  ].map((ov) => (
                    <button
                      key={ov.label}
                      type="button"
                      onClick={ov.onClick}
                      className={`py-1.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                        ov.active
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                      }`}
                    >
                      {ov.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Import & Export */}
              <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Arquivos & Inspeção
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => glbInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importar .GLB
                  </button>
                  <button
                    type="button"
                    onClick={() => jsonInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-900/[0.07] dark:bg-white/[0.09] hover:bg-slate-900/14 dark:hover:bg-white/16 text-[10.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    Abrir JSON
                  </button>
                  <button
                    type="button"
                    onClick={exportV2JSON}
                    className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export .JSON
                  </button>
                  <button
                    type="button"
                    onClick={export6AnglesPNG}
                    className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-900/[0.07] dark:bg-white/[0.09] hover:bg-slate-900/14 dark:hover:bg-white/16 text-[10.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <Grid2x2 className="w-3.5 h-3.5" />
                    PNG 6 Vistas
                  </button>
                </div>

                {importedName && (
                  <div className="pt-2 space-y-1.5 border-t border-slate-900/10 dark:border-white/10">
                    <div className="text-[10.5px] font-semibold text-teal-700 dark:text-teal-300 truncate">
                      Importado: {importedName}
                    </div>
                    <select
                      aria-label="Qualidade de redução estrutural"
                      value={decimateTarget}
                      onChange={(e) => setDecimateTarget(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-900/8 dark:bg-white/10 px-2 py-1 text-[11px] font-semibold outline-none"
                    >
                      <option value={650} className="text-slate-900">
                        Leve (650v)
                      </option>
                      <option value={1100} className="text-slate-900">
                        Moderado (1.100v)
                      </option>
                      <option value={1650} className="text-slate-900">
                        Alto (1.650v)
                      </option>
                    </select>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={previewDecimation}
                        className="py-1 rounded-md bg-teal-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        Prévia
                      </button>
                      <button
                        type="button"
                        onClick={flipImported180}
                        className="inline-flex items-center justify-center gap-0.5 py-1 rounded-md bg-slate-900/8 dark:bg-white/10 text-[10px] font-semibold cursor-pointer"
                      >
                        <FlipHorizontal2 className="w-3 h-3" />
                        180°
                      </button>
                      <button
                        type="button"
                        onClick={restoreNativeBase}
                        className="py-1 rounded-md bg-slate-900/8 dark:bg-white/10 text-[10px] font-semibold cursor-pointer"
                      >
                        Restaurar
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setAnalysisOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/12 dark:hover:bg-white/14 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 text-teal-500" />
                  Relatório Técnico da Malha
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Structural Analysis Drawer */}
      <AnalysisDrawer
        open={analysisOpen}
        onClose={() => setAnalysisOpen(false)}
        report={analysisReport}
        meshMode={meshMode}
        isImported={Boolean(importedName)}
      />

      {/* Floating 2D Character & Arm Pose Reference Card (avoids inspector collision) */}
      {showRefSheet && (() => {
        const refItems = [
          {
            id: 'animeV2' as const,
            label: 'Anime 2D V2',
            title: 'Referência 2D Gerada · Personagem Anime (Rebuild 360° V2)',
            src: animeChar2dRefImg,
            alt: 'Personagem de anime 2D gerada para traço 2D e rebuild 360° com malha',
          },
          {
            id: 'meshOverhead' as const,
            label: 'Malha Frente',
            title: 'Referência de Malha · Palma no Alto (Frente)',
            src: mannequinOverheadMeshImg,
            alt: 'Manequim careca do tórax para cima com malha limpa na pose Palma no Alto (frente)',
          },
          {
            id: 'meshOverheadBack' as const,
            label: 'Malha Costas',
            title: 'Referência de Malha · Palma no Alto (Costas)',
            src: mannequinOverheadBackImg,
            alt: 'Manequim careca do tórax para cima com malha limpa na pose Palma no Alto (costas)',
          },
          {
            id: 'char' as const,
            label: 'Rosto',
            title: 'Referência 2D · Frente, 3/4 e Perfil',
            src: charRefImg,
            alt: 'Referência 2D da personagem em três vistas',
          },
          {
            id: 'armT' as const,
            label: 'Pose T',
            title: 'Referência Pose T Clássica',
            src: armRefTposeImg,
            alt: 'Referência 2D de Pose T clássica com braços esticados',
          },
          {
            id: 'clapFront' as const,
            label: 'Palma Frente',
            title: 'Referência Palma à Frente',
            src: armRefClapFrontImg,
            alt: 'Referência 2D de palmas à frente com braços esticados',
          },
          {
            id: 'palmsUp' as const,
            label: 'Subindo',
            title: 'Referência Subindo · Palmas p/ Cima',
            src: armRefPalmsUpRiseImg,
            alt: 'Referência 2D subindo os braços com palmas para cima',
          },
          {
            id: 'overheadClap' as const,
            label: 'Palma Alto',
            title: 'Referência Palma no Alto',
            src: armRefOverheadClapImg,
            alt: 'Referência 2D batendo palma acima da cabeça',
          },
          {
            id: 'heartHead' as const,
            label: 'Coração',
            title: 'Referência Coração na Cabeça',
            src: armRefHeartHeadImg,
            alt: 'Referência 2D fazendo coração acima da cabeça com cotovelos abertos',
          },
        ];
        const activeRef = refItems.find((item) => item.id === refSheetTab) ?? refItems[0];
        return (
          <aside
            className={`fixed bottom-16 z-30 w-[min(360px,calc(100vw-32px))] rounded-xl overflow-hidden bg-white/95 dark:bg-[#091421]/95 border border-slate-900/15 dark:border-sky-200/20 shadow-2xl transition-all ${
              layoutMode === 'single' && activeInspector ? 'right-[304px]' : 'right-4'
            }`}
          >
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-900/10 dark:border-white/10">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">
                {activeRef.title}
              </span>
              <button
                type="button"
                onClick={() => setShowRefSheet(false)}
                aria-label="Fechar referência 2D"
                className="p-0.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-900/8 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-slate-900/10 dark:border-white/10 overflow-x-auto bg-slate-50/70 dark:bg-[#07111c]/80">
              {refItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRefSheetTab(item.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeRef.id === item.id
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="bg-[#0d1f30] p-1.5">
              <img
                src={activeRef.src}
                alt={activeRef.alt}
                referrerPolicy="no-referrer"
                className="w-full max-h-[280px] h-auto block rounded-lg object-contain mx-auto"
              />
            </div>
          </aside>
        );
      })()}

      {/* Minimal Floating Bottom Camera Bar */}
      <footer className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[calc(100vw-24px)]">
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 shadow-sm px-2 py-1 overflow-x-auto">
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => jumpToPreset(preset.id)}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}

          <div className="h-4 w-px bg-slate-900/12 dark:bg-white/14 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={toggleAutoSpin}
            title="Girar câmera automaticamente em 360°"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoSpin
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/12'
            }`}
          >
            <RotateCw className="w-3 h-3" />
            Girar
          </button>

          <button
            type="button"
            onClick={resetCamera}
            title="Recentralizar câmera na parte ativa"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>

          <div className="hidden md:block h-4 w-px bg-slate-900/12 dark:bg-white/14 mx-1 shrink-0" />

          <span className="hidden md:inline font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap pr-1">
            {hudAngles.yaw}° / {hudAngles.pitch > 0 ? `+${hudAngles.pitch}` : hudAngles.pitch}° ·{' '}
            <span ref={fpsValRef}>-- FPS</span>
          </span>
        </div>
      </footer>

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-lg border border-white/10"
        >
          {toastMsg}
        </div>
      )}

      {/* Isolated V2 Sandbox: 2D Anime Image -> 2D Hand-Drawn Sketch -> 360° Mesh Rebuild */}
      <AnimeRebuildV2Lab
        open={v2LabOpen}
        sourceShell={
          nativeLightweightTPoseRef.current ||
          nativeHandRefinedRef.current ||
          activeShellRef.current
        }
        v2AppliedToStudio={v2AppliedToStudio}
        onClose={() => setV2LabOpen(false)}
        onApplyToMainThreeJS={applyV2RebuildToStudio}
        onRestoreOriginalStudio={restoreFromV2Rebuild}
      />
    </div>
  );
}
