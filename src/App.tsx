import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bone,
  Box,
  Download,
  FileCode2,
  FlipHorizontal2,
  Gamepad2,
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
  Save,
  Shirt,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import { PixelArtHDStudioModal } from './pixelart/PixelArtHDStudioModal';
import charRefImg from './assets/images/character_hair_ref_1796142065326.jpg';
import armRefTposeImg from './assets/images/arm_ref_tpose_1796219535623.jpg';
import armRefClapFrontImg from './assets/images/arm_ref_clap_front_1796219535122.jpg';
import armRefPalmsUpRiseImg from './assets/images/arm_ref_palms_up_rise_1796219535811.jpg';
import armRefOverheadClapImg from './assets/images/arm_ref_overhead_clap_1796219536680.jpg';
import armRefHeartHeadImg from './assets/images/arm_ref_heart_head_1796219538268.jpg';
import mannequinOverheadMeshImg from './assets/images/mannequin_overhead_mesh_1796225451818.jpg';
import mannequinOverheadBackImg from './assets/images/mannequin_overhead_back_1796226055793.jpg';
import animeChar2dRefImg from './assets/images/anime_tpose_bald_ref_1796235331769.jpg';
import shortHairTurnaroundImg from './assets/images/short_hair_turnaround_1796506621851.jpg';
import genshinPoseRefImg from './assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import { AnimeCasual2DCanvas } from './components/AnimeCasual2DCanvas';
import { AnalysisDrawer } from './components/AnalysisDrawer';
import { AnimeRebuildV2Lab } from './v2/AnimeRebuildV2Lab';
import { ProceduralHeadMiniStudio } from './components/ProceduralHeadMiniStudio';
import { PureProceduralLab } from './components/PureProceduralLab';
import { AnimeOriginal2DStudio } from './components/AnimeOriginal2DStudio';
import { FaceControlsPanel, type FaceModelOption } from './components/FaceControlsPanel';
import { HandControlsPanel } from './components/HandControlsPanel';
import {
  loadOrGetAnime2KFaceBundle,
  getCachedAnime2KFaceBundle,
  setCachedAnime2KFaceBundle,
} from './v2/animeFaceBundle';
import { registerRaw1650BaseJSON } from './v2/remesh1650HeadV2';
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
  buildTexturedShellFromJSON,
  packPaintedCustomShellToJSON,
  packTexturedShellToJSON,
  parseGLBArrayBufferRich,
} from './engine/glbExtractor';
import {
  analyzeShell,
  bakeSmoothShell,
  buildAstralMageShell,
  buildChild650Shell,
  buildMeshFromPackedJSON,
  CHILD_FLOOR_Y,
  CHILD_STATURE_SCALE,
  decimateShellForExport,
  FEMALE_BASE_650_URL,
  FEMALE_BASE_1100_URL,
  FEMALE_BASE_1650_URL,
  MINI_MAGA_MIRAI_URL,
  packShellToHalfJSON,
  rebakeShellRig,
} from './engine/meshEngine';
import {
  buildPaintedMiniMagaShell,
  createMiniMagaAtlasCanvas,
  createMiniMagaWingsCanvas,
  drawMiniMagaFaceQuadrant,
} from './engine/miniMagaPainter';
import {
  buildLowPolyPlanarFaceBust,
  drawLowPolyFaceFeaturesCanvas,
  type LowPolyFaceBustAsset,
} from './engine/lowPolyFaceBuilder';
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
  ASTRAL_CAPE_PALETTES,
  createAstralCapeShell,
  DEFAULT_ASTRAL_CAPE_LAYER,
  type AstralCapeShell,
  updateAstralCapePose,
} from './engine/astralCapeLayer';
import {
  createShortsShell,
  DEFAULT_SHORTS_LAYER,
  SHORTS_PALETTES,
  type ShortsShell,
  updateShortsPose,
} from './engine/shortsLayer';
import {
  createMageOutfitShell,
  DEFAULT_MAGE_OUTFIT_LAYER,
  MAGE_OUTFIT_PALETTES,
  type MageOutfitShell,
  updateMageOutfitPose,
} from './engine/mageOutfitLayer';
import type {
  ActionType,
  AstralCapeColorId,
  AstralCapeLayerState,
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
  MageOutfitColorId,
  MageOutfitLayerState,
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
const CAPE_COLOR_IDS: AstralCapeColorId[] = ['astral', 'obsidian', 'crimson', 'ivory'];
const MAGE_OUTFIT_COLOR_IDS: MageOutfitColorId[] = ['ametista', 'astral', 'carmesi', 'marfim'];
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
  { key: 'shoulders', label: 'Ombros', min: 75, max: 125 },
  { key: 'bust', label: 'Busto', min: 75, max: 150 },
  { key: 'waist', label: 'Cintura', min: 70, max: 130 },
  { key: 'hips', label: 'Quadril', min: 80, max: 140 },
  { key: 'thighs', label: 'Coxas', min: 80, max: 135 },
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
  { id: 'armSeq', label: 'Coreografia' },
  { id: 'staffSpin', label: 'Cajado' },
  { id: 'jumpingJack', label: 'Polichinelo' },
];

interface SavedCharacterEntry {
  id: string;
  name: string;
  sourceFile: string;
  jsonUrl: string;
  previewUrl: string | null;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  savedAt: string;
}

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
  const isChild = Boolean(shell?.isChildProportion);
  const adaptChild = (cam: {
    tx: number;
    ty: number;
    tz: number;
    zoom: number;
    yaw: number;
    pitch: number;
  }) => {
    if (!isChild) return cam;
    const s = CHILD_STATURE_SCALE;
    return {
      ...cam,
      tx: cam.tx * s,
      ty: CHILD_FLOOR_Y + (cam.ty - CHILD_FLOOR_Y) * s,
      tz: cam.tz * s,
      zoom: cam.zoom / Math.max(0.76, s),
    };
  };

  const isSitting = action === 'sit';
  if (shell?.customPaintId === 'lowpoly_planar_face' && part === 'head') {
    return { tx: 0, ty: 112, tz: 0, zoom: 3.9, yaw: 336, pitch: 4 };
  }
  const isMiniMaga = shell?.customPaintId === 'mini_maga_mirai' || Boolean(shell?.texturedAsset);
  if (part === 'head') {
    if (isMiniMaga) {
      return { tx: 1.65, ty: 46, tz: -56, zoom: 4.8, yaw: 0, pitch: 2 };
    }
    return adaptChild({ tx: 0, ty: 142, tz: 0, zoom: 5.6, yaw: 342, pitch: 2 });
  }
  if (part === 'handR' || part === 'handL') {
    const isPosX = part === 'handL';
    const sideRig = shell ? (isPosX ? shell.rig.posX : shell.rig.negX) : null;
    const palm = sideRig ? sideRig.palm : [isPosX ? 166 : -166, -94, 10];
    const fwd = sideRig ? sideRig.handFwd : [isPosX ? 0.67 : -0.67, -0.73, 0.09];
    return adaptChild({
      tx: palm[0] + fwd[0] * 10,
      ty: palm[1] + fwd[1] * 10,
      tz: palm[2] + fwd[2] * 10,
      zoom: 6.8,
      yaw: viewAngle === 'dorsal' ? (isPosX ? 66 : 294) : isPosX ? 256 : 104,
      pitch: viewAngle === 'dorsal' ? 22 : -20,
    });
  }
  if (part === 'hands') {
    const avgY = shell ? (shell.rig.posX.palm[1] + shell.rig.negX.palm[1]) * 0.5 : -96;
    const avgZ = shell ? (shell.rig.posX.palm[2] + shell.rig.negX.palm[2]) * 0.5 : 8;
    return adaptChild({ tx: 0, ty: avgY, tz: avgZ, zoom: 2.25, yaw: 0, pitch: 8 });
  }
  if (part === 'arms') {
    if (isMiniMaga) {
      return { tx: 0, ty: -38, tz: -58, zoom: 1.65, yaw: 348, pitch: 6 };
    }
    return adaptChild({ tx: 0, ty: -48, tz: 0, zoom: 1.6, yaw: 344, pitch: 6 });
  }
  if (part === 'legs') {
    if (isMiniMaga) {
      return {
        tx: 0,
        ty: isSitting ? -230 : -215,
        tz: isSitting ? 10 : -58,
        zoom: 1.85,
        yaw: 342,
        pitch: 0,
      };
    }
    return adaptChild({
      tx: 0,
      ty: isSitting ? -245 : -228,
      tz: isSitting ? 65 : 0,
      zoom: 1.8,
      yaw: 336,
      pitch: -2,
    });
  }
  if (part === 'feet') {
    if (isMiniMaga) {
      return { tx: 0, ty: -300, tz: -58, zoom: 3.4, yaw: 336, pitch: 10 };
    }
    return adaptChild({
      tx: 0,
      ty: -386,
      tz: isSitting ? 115 : 12,
      zoom: 4.5,
      yaw: 322,
      pitch: 18,
    });
  }
  if (isMiniMaga) {
    return { tx: -6, ty: -95, tz: -58, zoom: 0.98, yaw: 348, pitch: 3 };
  }
  return adaptChild({ tx: 0, ty: -116, tz: 0, zoom: 1.0, yaw: 342, pitch: 2 });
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
  const nativeAstralMageRef = useRef<MeshShell | null>(null);
  const native650Ref = useRef<MeshShell | null>(null);
  const nativeChild650Ref = useRef<MeshShell | null>(null);
  const native1100Ref = useRef<MeshShell | null>(null);
  const nativeRawRef = useRef<MeshShell | null>(null);
  const nativeHandRefinedRef = useRef<MeshShell | null>(null);
  const nativeLightweightTPoseRef = useRef<MeshShell | null>(null);
  const nativeSubRef = useRef<MeshShell | null>(null);
  const native650MetaRef = useRef<{ halfV: number; halfT: number }>({ halfV: 650, halfT: 1253 });
  const native1100MetaRef = useRef<{ halfV: number; halfT: number }>({ halfV: 1100, halfT: 2130 });
  const nativeMetaRef = useRef<{ halfV: number; halfT: number }>({ halfV: 1650, halfT: 3194 });
  const importedRawRef = useRef<MeshShell | null>(null);
  const importedShellRef = useRef<MeshShell | null>(null);
  const miniMagaShellRef = useRef<MeshShell | null>(null);
  const miniMagaMetaRef = useRef<{ rawV: number; rawT: number }>({ rawV: 7002, rawT: 3467 });
  const miniMagaAtlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniMagaFaceSigRef = useRef<string>('');
  const miniMagaFaceVerRef = useRef<number>(0);
  const lowPolyBustRef = useRef<LowPolyFaceBustAsset | null>(null);
  const lowPolyAtlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lowPolyFaceSigRef = useRef<string>('');
  const lowPolyFaceVerRef = useRef<number>(0);
  const activeShellRef = useRef<MeshShell | null>(null);
  const clothShellRef = useRef<TankTopShell>(createTankTopShell());
  const shortsShellRef = useRef<ShortsShell>(createShortsShell());
  const capeShellRef = useRef<AstralCapeShell>(createAstralCapeShell());
  const mageOutfitShellRef = useRef<MageOutfitShell>(createMageOutfitShell());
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
    zoom: 1.0,
    goalZoom: 1.0,
    targetX: 0,
    goalTargetX: 0,
    targetY: -116,
    goalTargetY: -116,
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
    showcase650Child: true,
    showcase1650Refined: false,
    isolationPart: 'full' as IsolationPart,
    paletteKey: 'fortiche' as PaletteKey,
    action: 'idle' as ActionType,
    lightAngleDeg: -34,
    showInk: true,
    showRim: true,
    smoothSkin: true,
    showQuads: false,
    showRebuildOverlay: false,
    showGuides: false,
    showRigSkeleton: false,
    autoSpin: false,
    morphs: { ...DEFAULT_MORPHS },
    handPose: { ...DEFAULT_HAND_POSE },
    facePose: { ...DEFAULT_FACE_POSE },
    skinLayer: { ...DEFAULT_SKIN_LAYER, eyeColor: 'ambar' as EyeColorId },
    clothingLayer: {
      ...DEFAULT_CLOTHING_LAYER,
      enabled: true,
      color: 'azul' as ClothingColorId,
      looseness: 0.12,
      necklineStyle: 'redondo' as NecklineStyleId,
      necklineDepth: 0.34,
    },
    shortsLayer: {
      ...DEFAULT_SHORTS_LAYER,
      enabled: true,
      color: 'preto' as ShortsColorId,
      length: 0.22,
      rise: 0.68,
      fit: 0.16,
    },
    capeLayer: { ...DEFAULT_ASTRAL_CAPE_LAYER, enabled: false },
    mageOutfitLayer: { ...DEFAULT_MAGE_OUTFIT_LAYER, enabled: false },
    hairLayer: { ...DEFAULT_HAIR_LAYER, enabled: true, style: 'curto', color: 'castanho' } as HairLayerState,
    hairOnlyView: false,
    faceModelOption: 'original' as FaceModelOption,
    showFacePaint3D: false,
    showFace2DOverlay: true,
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
  const [showcase650Child, setShowcase650ChildState] = useState(true);
  const [showcase1650Refined, setShowcase1650RefinedState] = useState(false);
  const [showcaseReports, setShowcaseReports] = useState<{
    r650: MeshAnalysisReport | null;
    r650Child: MeshAnalysisReport | null;
    r1100: MeshAnalysisReport | null;
    r1650: MeshAnalysisReport | null;
    r1650Refined: MeshAnalysisReport | null;
  }>({
    r650: null,
    r650Child: null,
    r1100: null,
    r1650: null,
    r1650Refined: null,
  });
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
  const [showRigSkeleton, setShowRigSkeletonState] = useState(false);
  const [showRefSheet, setShowRefSheet] = useState(true);
  const [refSheetTab, setRefSheetTab] = useState<
    | 'genshinCasualPose'
    | 'cabeloCurto2d'
    | 'rostoUnico2d'
    | 'moletom2d'
    | 'moletomFace2d'
    | 'animeV2'
    | 'meshOverhead'
    | 'meshOverheadBack'
    | 'char'
    | 'armT'
    | 'clapFront'
    | 'palmsUp'
    | 'overheadClap'
    | 'heartHead'
  >('genshinCasualPose');
  const [v2LabOpen, setV2LabOpen] = useState(false);
  const [pixelArtModalOpen, setPixelArtModalOpen] = useState(false);
  const [v2AppliedToStudio, setV2AppliedToStudio] = useState(false);
  const [autoSpin, setAutoSpinState] = useState(false);
  const [morphs, setMorphsState] = useState<MorphState>({ ...DEFAULT_MORPHS });
  const [handPose, setHandPoseState] = useState<HandPoseState>({ ...DEFAULT_HAND_POSE });
  const [facePose, setFacePoseState] = useState<FacePoseState>({ ...DEFAULT_FACE_POSE });
  const [skinLayer, setSkinLayerState] = useState<SkinLayerState>({
    ...DEFAULT_SKIN_LAYER,
    eyeColor: 'ambar',
  });
  const [clothingLayer, setClothingLayerState] = useState<ClothingLayerState>({
    ...DEFAULT_CLOTHING_LAYER,
    enabled: true,
    color: 'azul',
    looseness: 0.12,
    necklineStyle: 'redondo',
    necklineDepth: 0.34,
  });
  const [shortsLayer, setShortsLayerState] = useState<ShortsLayerState>({
    ...DEFAULT_SHORTS_LAYER,
    enabled: true,
    color: 'preto',
    length: 0.22,
    rise: 0.68,
    fit: 0.16,
  });
  const [capeLayer, setCapeLayerState] = useState<AstralCapeLayerState>({
    ...DEFAULT_ASTRAL_CAPE_LAYER,
    enabled: false,
  });
  const [mageOutfitLayer, setMageOutfitLayerState] = useState<MageOutfitLayerState>({
    ...DEFAULT_MAGE_OUTFIT_LAYER,
    enabled: false,
  });
  const [hairLayer, setHairLayerState] = useState<HairLayerState>({
    ...DEFAULT_HAIR_LAYER,
    enabled: true,
    style: 'curto',
    color: 'castanho',
  });
  const [hairOnlyView, setHairOnlyViewState] = useState(false);
  const [faceModelOption, setFaceModelOptionState] = useState<FaceModelOption>('original');
  const [showFacePaint3D, setShowFacePaint3DState] = useState(false);
  const [showFace2DOverlay, setShowFace2DOverlayState] = useState(true);
  const [facePaintCanvas, setFacePaintCanvasState] = useState<HTMLCanvasElement | null>(null);
  const [faceArtProfile, setFaceArtProfileState] = useState<FaceArtProfile | null>(null);

  // Honeycomb & Anatomical Isolation State
  const [isolationPart, setIsolationPartState] = useState<IsolationPart>('full');
  const [honeycombCollapsed, setHoneycombCollapsed] = useState(false);
  const [activeRoot, setActiveRoot] = useState<HoneycombRootId>('corpo');
  const [corpoOpen, setCorpoOpen] = useState(false);
  const [activeInspector, setActiveInspector] = useState<InspectorSectionId>(null);
  const [rostoSubTab, setRostoSubTab] = useState<'rosto' | 'cabelo'>('rosto');
  const [cameraFocus, setCameraFocus] = useState<CameraFocusId>('body');

  const [isPanning, setIsPanning] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [headMiniStudioOpen, setHeadMiniStudioOpen] = useState(false);
  const headMiniStudioOpenRef = useRef(headMiniStudioOpen);
  headMiniStudioOpenRef.current = headMiniStudioOpen;
  const [pureProceduralOpen, setPureProceduralOpen] = useState(false);
  const pureProceduralOpenRef = useRef(pureProceduralOpen);
  pureProceduralOpenRef.current = pureProceduralOpen;
  const [anime2dStudioOpen, setAnime2dStudioOpen] = useState(true);
  const [hudAngles, setHudAngles] = useState({ yaw: 344, pitch: 4 });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Imported GLB / JSON state & persistent workspace character library
  const [importedName, setImportedName] = useState<string | null>(null);
  const [importedTexturedMeta, setImportedTexturedMeta] = useState<{
    mats: number;
    texs: number;
    hasVC: boolean;
  } | null>(null);
  const [savedCharacters, setSavedCharacters] = useState<SavedCharacterEntry[]>([]);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [savingToProject, setSavingToProject] = useState(false);
  const autoSaveTimerRef = useRef<number | null>(null);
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

  // Load saved workspace characters on mount
  useEffect(() => {
    let active = true;
    fetch('/api/characters')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.characters)) {
          setSavedCharacters(data.characters);
        }
      })
      .catch(() => {
        // Silent fallback if running without backend
      });
    return () => {
      active = false;
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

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

    const cape = capeShellRef.current;
    if (isFull && cape && st.capeLayer.enabled) {
      const capeTime = st.action === 'idle' && st.breathEnabled ? st.breathTime : st.animTime;
      updateAstralCapePose(cape, shell, st.capeLayer, capeTime, st.action);
    }

    const mageOutfit = mageOutfitShellRef.current;
    if (isFull && mageOutfit && st.mageOutfitLayer.enabled) {
      const mageTime = st.action === 'idle' && st.breathEnabled ? st.breathTime : st.animTime;
      updateMageOutfitPose(
        mageOutfit,
        shell,
        st.action,
        mageTime,
        st.morphs,
        st.skinLayer,
        st.hairLayer,
        st.facePose,
        st.mageOutfitLayer
      );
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
    const isMiniMagaPainted = shell.customPaintId === 'mini_maga_mirai';
    const isLowPolyFaceBust = shell.customPaintId === 'lowpoly_planar_face';
    let activeFacePaintCanvas: HTMLCanvasElement | null = null;
    let activeFacePaintVersion: number | undefined;
    if (isMiniMagaPainted) {
      if (!miniMagaAtlasCanvasRef.current) {
        miniMagaAtlasCanvasRef.current = createMiniMagaAtlasCanvas(st.facePose);
        miniMagaFaceVerRef.current += 1;
      }
      const effBlink = clamp(st.facePose.blink + st.autoBlinkAmount, 0, 1);
      const faceSig = `${Math.round(st.facePose.smile * 24)}|${Math.round(
        st.facePose.mouthOpen * 24
      )}|${Math.round(st.facePose.brow * 18)}|${Math.round(effBlink * 20)}`;
      if (faceSig !== miniMagaFaceSigRef.current) {
        const aCtx = miniMagaAtlasCanvasRef.current.getContext('2d');
        if (aCtx) {
          drawMiniMagaFaceQuadrant(aCtx, st.facePose, st.autoBlinkAmount);
          miniMagaFaceSigRef.current = faceSig;
          miniMagaFaceVerRef.current += 1;
        }
      }
      activeFacePaintCanvas = miniMagaAtlasCanvasRef.current;
      activeFacePaintVersion = miniMagaFaceVerRef.current;
    } else if (isLowPolyFaceBust) {
      if (st.showFacePaint3D) {
        const isFemQuad = st.morphs.bust >= 1.18 || (st.morphs.hips >= 1.15 && st.morphs.waist <= 0.92);
        const quadGender = isFemQuad ? 'female' : 'male';
        if (!lowPolyAtlasCanvasRef.current) {
          lowPolyAtlasCanvasRef.current =
            lowPolyBustRef.current?.facePaintCanvas ?? document.createElement('canvas');
          drawLowPolyFaceFeaturesCanvas(
            lowPolyAtlasCanvasRef.current,
            st.facePose,
            st.autoBlinkAmount,
            st.skinLayer.eyeColor,
            st.skinLayer.skinTone,
            { gender: quadGender }
          );
          lowPolyFaceVerRef.current += 1;
        }
        const effBlink = clamp(st.facePose.blink + st.autoBlinkAmount, 0, 1);
        const faceSig = `${Math.round(st.facePose.smile * 24)}|${Math.round(
          st.facePose.mouthOpen * 24
        )}|${Math.round(st.facePose.brow * 18)}|${Math.round(effBlink * 20)}|${st.skinLayer.eyeColor}|${st.skinLayer.skinTone}|${quadGender}`;
        if (faceSig !== lowPolyFaceSigRef.current) {
          drawLowPolyFaceFeaturesCanvas(
            lowPolyAtlasCanvasRef.current,
            st.facePose,
            st.autoBlinkAmount,
            st.skinLayer.eyeColor,
            st.skinLayer.skinTone,
            { gender: quadGender }
          );
          lowPolyFaceSigRef.current = faceSig;
          lowPolyFaceVerRef.current += 1;
        }
        activeFacePaintCanvas = lowPolyAtlasCanvasRef.current;
        activeFacePaintVersion = lowPolyFaceVerRef.current;
      }
    } else if (isAnime2K && st.showFacePaint3D) {
      activeFacePaintCanvas = st.facePaintCanvas ?? v2FacePaintCanvasRef.current;
    }
    const activeArtProfile: FaceArtProfile | null = isLowPolyFaceBust
      ? {
          id: 'lowpoly_face',
          suppressDefaultBlush: true,
          singleSourceLips: true,
        }
      : !isMiniMagaPainted && !shell.texturedAsset && isAnime2K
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
      facePaintVersion: activeFacePaintVersion,
      faceArtProfile: activeArtProfile
        ? {
            ...activeArtProfile,
            exactSurfaceBrow: true,
            singleSourceLips: Boolean(isLowPolyFaceBust || st.showFace2DOverlay || st.showFacePaint3D),
          }
        : null,
      cloth: isFull && !isLowPolyFaceBust && st.clothingLayer.enabled && !hairOnlyActive ? cloth : null,
      clothState: st.clothingLayer,
      shorts: isFull && !isLowPolyFaceBust && st.shortsLayer.enabled && !hairOnlyActive ? shorts : null,
      shortsState: st.shortsLayer,
      cape: isFull && !isLowPolyFaceBust && st.capeLayer.enabled && !hairOnlyActive ? cape : null,
      capeState: st.capeLayer,
      mageOutfit:
        isFull && !isLowPolyFaceBust && st.mageOutfitLayer.enabled && !hairOnlyActive
          ? mageOutfit
          : null,
      mageOutfitState: st.mageOutfitLayer,
      scalp: hasHead && !isLowPolyFaceBust && st.hairLayer.enabled ? scalp : null,
      hairOnlyView: !isLowPolyFaceBust && hairOnlyActive,
      hair: null,
      hair2d,
      hairState: st.hairLayer,
      action: st.action,
      animTime: st.animTime,
      showQuadsOverlay: st.showQuads,
      showRebuildOverlay: st.showRebuildOverlay,
      showRedesenhoGLB: st.showGuides,
      showRigSkeleton: st.showRigSkeleton,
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
      const sheetFrame = isLowPolyFaceBust
        ? { dist: 320, targetY: 112 }
        : sheetDistByPart[sheetIsoPart];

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
        const useHair2DInWebGL =
          !isLowPolyFaceBust && st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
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
            !isLowPolyFaceBust &&
            !shell.preserveRestGeometry &&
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
    } else if (st.layoutMode === 'showcase3') {
      const shell650 =
        (st.showcase650Child ? nativeChild650Ref.current : native650Ref.current) ||
        native650Ref.current ||
        shell;
      const shell1100 = native1100Ref.current || shell;
      const shell1650 =
        (st.showcase1650Refined ? nativeHandRefinedRef.current : nativeRawRef.current) || shell;
      const showcaseShells: [MeshShell, MeshShell, MeshShell] = [shell650, shell1100, shell1650];

      // Deform any showcase shell that wasn't already deformed as `shell` above
      for (let i = 0; i < 3; i++) {
        const sh = showcaseShells[i];
        if (sh === shell) continue;
        applyMorphsAndAction(
          sh,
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
      }

      const dist = 1520 / cam.zoom;
      const slotIds = ['showcase_650', 'showcase_1100', 'showcase_1650'] as const;
      const colW = w / 3;
      const showcaseOpts = {
        ...opts,
        facePaintCanvas: null,
        faceArtProfile: null,
        cloth: null,
        shorts: null,
        cape: null,
        mageOutfit: null,
        scalp: null,
        hairOnlyView: false,
        isolationPart: isoPart,
      };

      const showcaseSlots: Array<{
        shell: MeshShell;
        vx: number;
        vy: number;
        vw: number;
        vh: number;
        yaw: number;
        pitch: number;
        dist: number;
        targetX: number;
        targetY: number;
        targetZ: number;
        ox: number;
        oy: number;
        opts: typeof showcaseOpts;
      }> = [];

      for (let i = 0; i < 3; i++) {
        const slotEl = slotRefs.current[slotIds[i]];
        let vx = Math.round(i * colW);
        let vy = 0;
        let vw = Math.round(colW);
        let vh = h;
        if (slotEl) {
          const r = slotEl.getBoundingClientRect();
          if (r.width >= 24 && r.height >= 24) {
            vx = r.left - stRect.left;
            vy = r.top - stRect.top;
            vw = r.width;
            vh = r.height;
          }
        }
        showcaseSlots.push({
          shell: showcaseShells[i],
          vx,
          vy,
          vw,
          vh,
          yaw: cam.yaw,
          pitch: cam.pitch,
          dist,
          targetX: cam.targetX,
          targetY: cam.targetY,
          targetZ: cam.targetZ,
          ox: cam.panX,
          oy: cam.panY,
          opts: showcaseOpts,
        });
      }

      if (useWebGL && r3d) {
        const useHair2DInWebGL = st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
        if (hasHead && hairBackCtx && useHair2DInWebGL) {
          for (let i = 0; i < showcaseSlots.length; i++) {
            const s = showcaseSlots[i];
            hair2d.renderBack(hairBackCtx, {
              shell: s.shell,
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
              targetX: s.targetX,
              targetY: s.targetY,
              targetZ: s.targetZ,
              ox: s.ox,
              oy: s.oy,
            });
          }
        }
        r3d.renderShowcase3(w, h, showcaseSlots);
        if (hasHead) {
          const shouldRender2DOverlay = st.showFace2DOverlay;
          for (let i = 0; i < showcaseSlots.length; i++) {
            const s = showcaseSlots[i];
            if (shouldRender2DOverlay) {
              renderer.renderFaceOverlayOnly(
                ctx,
                s.shell,
                s.vx,
                s.vy,
                s.vw,
                s.vh,
                s.yaw,
                s.pitch,
                s.dist,
                s.targetY,
                s.ox,
                s.oy,
                s.opts,
                s.targetX,
                s.targetZ
              );
            }
            if (useHair2DInWebGL) {
              hair2d.renderFront(ctx, {
                shell: s.shell,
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
                targetX: s.targetX,
                targetY: s.targetY,
                targetZ: s.targetZ,
                ox: s.ox,
                oy: s.oy,
              });
            }
          }
        }
      } else {
        for (let i = 0; i < showcaseSlots.length; i++) {
          const s = showcaseSlots[i];
          renderer.renderViewport(
            ctx,
            s.shell,
            s.vx,
            s.vy,
            s.vw,
            s.vh,
            s.yaw,
            s.pitch,
            s.dist,
            s.targetY,
            s.ox,
            s.oy,
            s.opts,
            s.targetX,
            s.targetZ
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
        const useHair2DInWebGL =
          !isLowPolyFaceBust && st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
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
            !isLowPolyFaceBust &&
            !shell.preserveRestGeometry &&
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
      r3d = new StudioRenderer3D(mount, () => {
        loopStateRef.current.needsRender = true;
      });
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
        const fetchWithRetry = async (url: string, attempts = 3): Promise<Response> => {
          let lastRes: Response | null = null;
          for (let i = 0; i < attempts; i++) {
            const res = await fetch(url);
            if (res.ok || (res.status < 500 && res.status !== 429)) return res;
            lastRes = res;
            if (i < attempts - 1) {
              await new Promise((r) => window.setTimeout(r, 350 * Math.pow(2, i)));
            }
          }
          return lastRes!;
        };
        const [res650, res1100, res1650, miraiRes] = await Promise.all([
          fetchWithRetry(FEMALE_BASE_650_URL),
          fetchWithRetry(FEMALE_BASE_1100_URL),
          fetchWithRetry(FEMALE_BASE_1650_URL),
          fetchWithRetry(MINI_MAGA_MIRAI_URL),
        ]);
        if (!res1650.ok) throw new Error(`Falha ao carregar malha base 1650v (HTTP ${res1650.status})`);
        const [data650, data1100, data, miraiData]: [
          PackedMeshJSON | null,
          PackedMeshJSON | null,
          PackedMeshJSON,
          PackedMeshJSON | null,
        ] = await Promise.all([
          res650.ok ? res650.json() : Promise.resolve(null),
          res1100.ok ? res1100.json() : Promise.resolve(null),
          res1650.json(),
          miraiRes.ok ? miraiRes.json() : Promise.resolve(null),
        ]);
        if (cancelled) return;
        registerRaw1650BaseJSON(data);

        // 0) Build Astral Mage Character (Remesh Estrutural em Losangos Diagonais)
        let shellAstralMage: MeshShell | null = null;
        let repAstralMage: MeshAnalysisReport | null = null;
        if (data1100 && Array.isArray(data1100.v) && Array.isArray(data1100.f)) {
          shellAstralMage = buildAstralMageShell(data1100);
        } else if (data650 && Array.isArray(data650.v) && Array.isArray(data650.f)) {
          shellAstralMage = buildAstralMageShell(data650);
        }
        if (shellAstralMage) {
          nativeAstralMageRef.current = shellAstralMage;
          const halfV = Math.round(shellAstralMage.verts.length / 2);
          const halfT = Math.round(shellAstralMage.faces.length / 2);
          repAstralMage = analyzeShell(
            shellAstralMage,
            'maga_astral_estrutural (Remesh Maga Astral · Losangos Diagonais)',
            halfV,
            halfT
          );
        }

        let shell650: MeshShell | null = null;
        let shellChild650: MeshShell | null = null;
        let rep650: MeshAnalysisReport | null = null;
        let rep650Child: MeshAnalysisReport | null = null;
        if (data650 && Array.isArray(data650.v) && Array.isArray(data650.f)) {
          const raw650 = buildMeshFromPackedJSON(data650);
          shell650 = bakeSmoothShell(raw650, { handRefined: false });
          shellChild650 = buildChild650Shell(data650);
          const halfV650 = data650.vertexCount ?? Math.floor(data650.v.length / 3);
          const halfT650 = data650.triangleCount ?? Math.floor(data650.f.length / 3);
          native650Ref.current = shell650;
          nativeChild650Ref.current = shellChild650;
          native650MetaRef.current = { halfV: halfV650, halfT: halfT650 };
          rep650 = analyzeShell(
            shell650,
            'female_base_model_estrutural_650v.json',
            halfV650,
            halfT650
          );
          rep650Child = analyzeShell(
            shellChild650,
            'female_base_650v_infantil (Proporção Infantil · Losangos)',
            halfV650,
            halfT650
          );
        }

        // 2) Build 1100v Reduced Structural Mesh
        let shell1100: MeshShell | null = null;
        let rep1100: MeshAnalysisReport | null = null;
        if (data1100 && Array.isArray(data1100.v) && Array.isArray(data1100.f)) {
          const raw1100 = buildMeshFromPackedJSON(data1100);
          shell1100 = bakeSmoothShell(raw1100, { handRefined: false });
          const halfV1100 = data1100.vertexCount ?? Math.floor(data1100.v.length / 3);
          const halfT1100 = data1100.triangleCount ?? Math.floor(data1100.f.length / 3);
          native1100Ref.current = shell1100;
          native1100MetaRef.current = { halfV: halfV1100, halfT: halfT1100 };
          rep1100 = analyzeShell(
            shell1100,
            'female_base_model_estrutural_1100v.json',
            halfV1100,
            halfT1100
          );
        }

        // 3) Build 1650v Original Structural Mesh + Hand-Refined Anatomical Variant
        const rawMesh = buildMeshFromPackedJSON(data);
        nativePristineRawMeshRef.current = {
          verts: rawMesh.verts.map((v) => ({ ...v })),
          faces: rawMesh.faces.map((f) => ({ ...f, v: [...f.v] })),
        };
        const rawShell = bakeSmoothShell(rawMesh, { handRefined: false });
        const handRefinedMesh = refineHandRegion(rawMesh, 122);
        const handRefinedShell = bakeSmoothShell(handRefinedMesh, { handRefined: true });
        const lightTPoseMesh = refineLightweightAnatomicalTPoseBase(rawMesh);
        const lightTPoseShell = bakeSmoothShell(lightTPoseMesh, { handRefined: true });

        const halfV1650 = data.vertexCount ?? Math.floor(data.v.length / 3);
        const halfT1650 = data.triangleCount ?? Math.floor(data.f.length / 3);
        nativeRawRef.current = rawShell;
        nativeHandRefinedRef.current = handRefinedShell;
        nativeLightweightTPoseRef.current = lightTPoseShell;
        nativeSubRef.current = null;
        nativeMetaRef.current = {
          halfV: halfV1650,
          halfT: halfT1650,
        };

        const rep1650 = analyzeShell(
          rawShell,
          'female_base_model_estrutural_1650v.json',
          halfV1650,
          halfT1650
        );
        const rep1650Refined = analyzeShell(
          handRefinedShell,
          'female_base_1650v (Anatômica Refinada)',
          Math.round((handRefinedShell.verts.length + 115) / 2),
          Math.round(handRefinedShell.faces.length / 2)
        );
        setShowcaseReports({
          r650: rep650,
          r650Child: rep650Child,
          r1100: rep1100,
          r1650: rep1650,
          r1650Refined: rep1650Refined,
        });

        let miraiShell: MeshShell | null = null;
        if (miraiData && Array.isArray(miraiData.v) && Array.isArray(miraiData.f) && miraiData.f.length >= 3) {
          miraiShell = buildTexturedShellFromJSON(miraiData);
          miniMagaShellRef.current = miraiShell;
          miniMagaMetaRef.current = {
            rawV: miraiData.vertexCount ?? Math.floor(miraiData.v.length / 3),
            rawT: miraiData.triangleCount ?? Math.floor(miraiData.f.length / 3),
          };
        }

        const bustAsset = buildLowPolyPlanarFaceBust(
          loopStateRef.current.facePose,
          loopStateRef.current.skinLayer.eyeColor,
          loopStateRef.current.skinLayer.skinTone
        );
        lowPolyBustRef.current = bustAsset;
        lowPolyAtlasCanvasRef.current = bustAsset.facePaintCanvas;
        lowPolyFaceVerRef.current += 1;

        if (!v2AppliedToStudio && loopStateRef.current.faceModelOption !== 'anime2k') {
          if (loopStateRef.current.layoutMode === 'showcase3') {
            importedRawRef.current = null;
            importedShellRef.current = null;
            activeShellRef.current = shellChild650 || rawShell;
            setImportedName(null);
            setActiveSavedId(null);
            setImportedTexturedMeta(null);
            setAnalysisReport(rep650Child || rep1650);
          } else if (loopStateRef.current.faceModelOption === 'lowpoly_face') {
            importedRawRef.current = null;
            importedShellRef.current = null;
            activeShellRef.current = bustAsset.shell;
            setImportedName(null);
            setActiveSavedId(null);
            setImportedTexturedMeta(null);
            setAnalysisReport(
              analyzeShell(
                bustAsset.shell,
                `rosto_planar_lowpoly_do_zero (${bustAsset.audit.quads} quads + ${bustAsset.audit.triangles} tris)`,
                bustAsset.audit.vertices,
                bustAsset.audit.faces
              )
            );
          } else {
            importedRawRef.current = null;
            importedShellRef.current = null;
            activeShellRef.current = handRefinedShell ?? rawShell;
            setImportedName(null);
            setActiveSavedId(null);
            setImportedTexturedMeta(null);
            setAnalysisReport(rep1650Refined ?? rep1650);
          }
        }
        void miraiShell;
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
      if (headMiniStudioOpenRef.current || pureProceduralOpenRef.current) {
        loopStateRef.current.lastTime = now;
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(tick);
        }, 250);
        return;
      }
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

      if (st.layoutMode === 'single' || st.layoutMode === 'showcase3') {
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
      const lm = loopStateRef.current.layoutMode;
      if (!dragRef.current.active || (lm !== 'single' && lm !== 'showcase3')) return;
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

  const toggleShowcase650Child = useCallback((isChild: boolean) => {
    setShowcase650ChildState(isChild);
    loopStateRef.current.showcase650Child = isChild;
    loopStateRef.current.needsRender = true;
  }, []);

  const toggleShowcase1650Refined = useCallback((refined: boolean) => {
    setShowcase1650RefinedState(refined);
    loopStateRef.current.showcase1650Refined = refined;
    loopStateRef.current.needsRender = true;
  }, []);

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

      if (
        loopStateRef.current.layoutMode !== 'single' &&
        loopStateRef.current.layoutMode !== 'showcase3'
      ) {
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

      const refShellForCam =
        loopStateRef.current.layoutMode === 'showcase3'
          ? nativeRawRef.current || activeShellRef.current
          : activeShellRef.current;
      const frame = computePartCamera(
        part,
        refShellForCam,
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
      importedRawRef.current = null;
      importedShellRef.current = null;
      setImportedName(null);
      setImportedTexturedMeta(null);
      setActiveSavedId(null);
      setFaceModelOptionState('original');
      loopStateRef.current.faceModelOption = 'original';
      setMeshModeState(mode);
      if (mode === 'astralMage') {
        const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: true };
        const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
        const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
        const nextHair = { ...loopStateRef.current.hairLayer, enabled: false };
        loopStateRef.current.mageOutfitLayer = nextMage;
        loopStateRef.current.clothingLayer = nextCloth;
        loopStateRef.current.shortsLayer = nextShorts;
        loopStateRef.current.hairLayer = nextHair;
        setMageOutfitLayerState(nextMage);
        setClothingLayerState(nextCloth);
        setShortsLayerState(nextShorts);
        setHairLayerState(nextHair);
        if (nativeAstralMageRef.current) {
          activeShellRef.current = nativeAstralMageRef.current;
          setAnalysisReport(
            analyzeShell(
              nativeAstralMageRef.current,
              'maga_astral_estrutural (Remesh Maga Astral · Losangos Diagonais)',
              Math.round(nativeAstralMageRef.current.verts.length / 2),
              Math.round(nativeAstralMageRef.current.faces.length / 2)
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }
      {
        const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: false };
        const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: true };
        const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: true };
        const nextHair = { ...loopStateRef.current.hairLayer, enabled: true };
        loopStateRef.current.mageOutfitLayer = nextMage;
        loopStateRef.current.clothingLayer = nextCloth;
        loopStateRef.current.shortsLayer = nextShorts;
        loopStateRef.current.hairLayer = nextHair;
        setMageOutfitLayerState(nextMage);
        setClothingLayerState(nextCloth);
        setShortsLayerState(nextShorts);
        setHairLayerState(nextHair);
      }
      if (mode === 'child650') {
        if (nativeChild650Ref.current) {
          activeShellRef.current = nativeChild650Ref.current;
          setAnalysisReport(
            analyzeShell(
              nativeChild650Ref.current,
              'female_base_650v_infantil (Proporção Infantil · Losangos)',
              native650MetaRef.current.halfV,
              native650MetaRef.current.halfT
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }
      if (mode === 'raw650') {
        if (native650Ref.current) {
          activeShellRef.current = native650Ref.current;
          setAnalysisReport(
            analyzeShell(
              native650Ref.current,
              'female_base_model_estrutural_650v.json',
              native650MetaRef.current.halfV,
              native650MetaRef.current.halfT
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }
      if (mode === 'raw1100') {
        if (native1100Ref.current) {
          activeShellRef.current = native1100Ref.current;
          setAnalysisReport(
            analyzeShell(
              native1100Ref.current,
              'female_base_model_estrutural_1100v.json',
              native1100MetaRef.current.halfV,
              native1100MetaRef.current.halfT
            )
          );
          loopStateRef.current.needsRender = true;
        }
        return;
      }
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
        } else if (act === 'armsUp' || act === 'heartHead' || act === 'armSeq' || act === 'staffSpin') {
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

  const toggleRigSkeleton = () => {
    setShowRigSkeletonState((prev) => {
      loopStateRef.current.showRigSkeleton = !prev;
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

  const disableMageOutfit = () => {
    if (!loopStateRef.current.mageOutfitLayer.enabled) return;
    setMageOutfitLayerState((prev) => {
      const next: MageOutfitLayerState = { ...prev, enabled: false };
      loopStateRef.current.mageOutfitLayer = next;
      return next;
    });
  };

  const updateClothingLayer = <K extends keyof ClothingLayerState>(
    key: K,
    value: ClothingLayerState[K]
  ) => {
    if (key === 'enabled' && value === true) disableMageOutfit();
    setClothingLayerState((prev) => {
      const next: ClothingLayerState = { ...prev, [key]: value };
      loopStateRef.current.clothingLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const applyClothingFit = (looseness: number) => {
    disableMageOutfit();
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
    if (key === 'enabled' && value === true) disableMageOutfit();
    setShortsLayerState((prev) => {
      const next: ShortsLayerState = { ...prev, [key]: value };
      loopStateRef.current.shortsLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const applyShortsLength = (length: number) => {
    disableMageOutfit();
    setShortsLayerState((prev) => {
      const next: ShortsLayerState = { ...prev, enabled: true, length };
      loopStateRef.current.shortsLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateCapeLayer = <K extends keyof AstralCapeLayerState>(
    key: K,
    value: AstralCapeLayerState[K]
  ) => {
    if (key === 'enabled' && value === true) disableMageOutfit();
    setCapeLayerState((prev) => {
      const next: AstralCapeLayerState = { ...prev, [key]: value };
      loopStateRef.current.capeLayer = next;
      loopStateRef.current.needsRender = true;
      return next;
    });
  };

  const updateMageOutfitLayer = <K extends keyof MageOutfitLayerState>(
    key: K,
    value: MageOutfitLayerState[K]
  ) => {
    if (key === 'enabled' && value === true) {
      setClothingLayerState((prev) => {
        const next = { ...prev, enabled: false };
        loopStateRef.current.clothingLayer = next;
        return next;
      });
      setShortsLayerState((prev) => {
        const next = { ...prev, enabled: false };
        loopStateRef.current.shortsLayer = next;
        return next;
      });
      setCapeLayerState((prev) => {
        const next = { ...prev, enabled: false };
        loopStateRef.current.capeLayer = next;
        return next;
      });
    }
    setMageOutfitLayerState((prev) => {
      const next: MageOutfitLayerState = { ...prev, [key]: value };
      loopStateRef.current.mageOutfitLayer = next;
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
      const refShellForCam =
        loopStateRef.current.layoutMode === 'showcase3'
          ? nativeRawRef.current || activeShellRef.current
          : activeShellRef.current;
      const frame = computePartCamera(
        loopStateRef.current.isolationPart,
        refShellForCam,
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
      if (loopStateRef.current.layoutMode === 'sheet') {
        camRef.current.yaw = found.yaw;
        camRef.current.pitch = found.pitch;
        setLayoutMode('single');
      }
      loopStateRef.current.needsRender = true;
    },
    [setLayoutMode]
  );

  const captureStagePreviewDataUrl = useCallback((): string | null => {
    const r3d = renderer3dRef.current;
    const overlay = canvasRef.current;
    const hairBack = hairBackCanvasRef.current;
    const srcCanvas = r3d?.domElement || overlay;
    if (!srcCanvas || srcCanvas.width < 16 || srcCanvas.height < 16) return null;

    const maxW = 960;
    const scale = Math.min(1, maxW / srcCanvas.width);
    const outW = Math.max(64, Math.round(srcCanvas.width * scale));
    const outH = Math.max(64, Math.round(srcCanvas.height * scale));
    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext('2d');
    if (!ctx) return null;

    const darkBg = loopStateRef.current.paletteKey !== 'paper';
    const grad = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.42,
      outW * 0.05,
      outW * 0.5,
      outH * 0.42,
      Math.max(outW, outH) * 0.72
    );
    if (darkBg) {
      grad.addColorStop(0, '#1b384d');
      grad.addColorStop(0.6, '#0e2233');
      grad.addColorStop(1, '#07121c');
    } else {
      grad.addColorStop(0, '#f7f3ec');
      grad.addColorStop(0.65, '#ebe3d6');
      grad.addColorStop(1, '#dcd1bf');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);

    try {
      if (hairBack && hairBack.width > 0 && hairBack.height > 0) {
        ctx.drawImage(hairBack, 0, 0, outW, outH);
      }
      if (r3d?.domElement && r3d.domElement.width > 0 && r3d.domElement.height > 0) {
        ctx.drawImage(r3d.domElement, 0, 0, outW, outH);
      }
      if (overlay && overlay.width > 0 && overlay.height > 0) {
        ctx.drawImage(overlay, 0, 0, outW, outH);
      }
      return off.toDataURL('image/png');
    } catch {
      return null;
    }
  }, []);

  const saveCharacterToProject = useCallback(
    async (
      shell: MeshShell,
      name: string,
      sourceFile: string,
      rawPackedOverride?: PackedMeshJSON
    ) => {
      setSavingToProject(true);
      try {
        let packed: PackedMeshJSON;
        if (rawPackedOverride) {
          packed = rawPackedOverride;
        } else if (shell.texturedAsset) {
          packed = packTexturedShellToJSON(shell, sourceFile);
        } else if (shell.customPaintId === 'mini_maga_mirai') {
          if (!miniMagaAtlasCanvasRef.current) {
            miniMagaAtlasCanvasRef.current = createMiniMagaAtlasCanvas(loopStateRef.current.facePose);
          }
          packed = packPaintedCustomShellToJSON(
            shell,
            miniMagaAtlasCanvasRef.current,
            createMiniMagaWingsCanvas(),
            sourceFile
          );
        } else {
          packed = packShellToHalfJSON(shell, sourceFile);
        }

        const previewDataUrl = captureStagePreviewDataUrl();
        const res = await fetch('/api/characters/save', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'StudioClient',
          },
          body: JSON.stringify({
            name,
            sourceFile,
            packedMesh: packed,
            previewDataUrl,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.error || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          character: SavedCharacterEntry;
          characters: SavedCharacterEntry[];
        };
        if (Array.isArray(data.characters)) {
          setSavedCharacters(data.characters);
        }
        if (data.character?.id) {
          setActiveSavedId(data.character.id);
        }
        showToast(
          `Salvo no projeto! "${data.character.name}" já está disponível no workspace com cores e prévia.`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Não foi possível salvar no projeto: ${err.message}`
            : 'Não foi possível salvar no projeto.'
        );
      } finally {
        setSavingToProject(false);
      }
    },
    [captureStagePreviewDataUrl, showToast]
  );

  const loadSavedCharacter = useCallback(
    async (entry: SavedCharacterEntry) => {
      try {
        const res = await fetch(`${entry.jsonUrl}?t=${Date.now()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: PackedMeshJSON = await res.json();
        const hasTexturedPayload = Boolean(
          (data.textures && data.textures.length > 0) ||
            (data.materials && data.materials.length > 0) ||
            (data.uv && data.uv.length > 0) ||
            (data.vc && data.vc.length > 0)
        );
        const isCustomNonMirrored = data.mirrored === false || hasTexturedPayload;
        const shell = hasTexturedPayload
          ? buildTexturedShellFromJSON(data)
          : bakeSmoothShell(
              buildMeshFromPackedJSON(data),
              isCustomNonMirrored ? { preserveRestGeometry: true, weldEps: 0.05 } : undefined
            );
        importedRawRef.current = shell;
        importedShellRef.current = shell;
        activeShellRef.current = shell;
        setImportedName(entry.name);
        setActiveSavedId(entry.id);
        setFaceModelOptionState('original');
        loopStateRef.current.faceModelOption = 'original';
        const texAsset = shell.texturedAsset;
        setImportedTexturedMeta(
          texAsset
            ? {
                mats: texAsset.materials.length,
                texs: texAsset.textures.length,
                hasVC: Boolean(texAsset.vertexColors),
              }
            : null
        );
        const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
        const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
        const nextCape = { ...loopStateRef.current.capeLayer, enabled: false };
        const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: false };
        const nextHair = { ...loopStateRef.current.hairLayer, enabled: false };
        loopStateRef.current.clothingLayer = nextCloth;
        loopStateRef.current.shortsLayer = nextShorts;
        loopStateRef.current.capeLayer = nextCape;
        loopStateRef.current.mageOutfitLayer = nextMage;
        loopStateRef.current.hairLayer = nextHair;
        loopStateRef.current.hairOnlyView = false;
        loopStateRef.current.isolationPart = 'full';
        setClothingLayerState(nextCloth);
        setShortsLayerState(nextShorts);
        setCapeLayerState(nextCape);
        setMageOutfitLayerState(nextMage);
        setHairLayerState(nextHair);
        setHairOnlyViewState(false);
        setIsolationPartState('full');
        setCameraFocus('body');
        camRef.current.goalTargetX = 0;
        camRef.current.goalTargetY = -116;
        camRef.current.goalTargetZ = 0;
        camRef.current.goalZoom = 0.96;
        camRef.current.goalPanX = 0;
        camRef.current.goalPanY = 0;
        camRef.current.goalYaw = 344;
        camRef.current.goalPitch = 4;
        setAnalysisReport(
          analyzeShell(
            shell,
            entry.sourceFile || entry.name,
            entry.vertexCount,
            entry.triangleCount
          )
        );
        loopStateRef.current.needsRender = true;
        showToast(
          `${entry.name} carregado (${shell.verts.length.toLocaleString('pt-BR')}v · ${entry.materialCount} mat · ${entry.textureCount} tex).`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Erro ao carregar ${entry.name}: ${err.message}`
            : `Erro ao carregar ${entry.name}.`
        );
      }
    },
    [showToast]
  );

  const deleteSavedCharacter = useCallback(
    async (entry: SavedCharacterEntry) => {
      try {
        const res = await fetch(`/api/characters/${encodeURIComponent(entry.id)}`, {
          method: 'DELETE',
          headers: { 'X-Requested-With': 'StudioClient' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { characters?: SavedCharacterEntry[] };
        if (Array.isArray(data.characters)) {
          setSavedCharacters(data.characters);
        } else {
          setSavedCharacters((prev) => prev.filter((c) => c.id !== entry.id));
        }
        if (activeSavedId === entry.id) setActiveSavedId(null);
        showToast(`"${entry.name}" removido da pasta do projeto.`);
      } catch {
        showToast('Erro ao remover personagem salvo.');
      }
    },
    [activeSavedId, showToast]
  );

  // File import & GLB extraction (preserves full node transforms, UVs, textures, vertex colors & materials)
  const handleGLBFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseGLBArrayBufferRich(reader.result as ArrayBuffer, file.name);
          importedRawRef.current = parsed;
          importedShellRef.current = parsed;
          activeShellRef.current = parsed;
          setImportedName(file.name);
          setActiveSavedId(null);

          const texAsset = parsed.texturedAsset;
          const texCount = texAsset?.textures.length ?? 0;
          const matCount = texAsset?.materials.length ?? 0;
          const hasVC = Boolean(texAsset?.vertexColors);
          setImportedTexturedMeta(
            texAsset ? { mats: matCount, texs: texCount, hasVC } : null
          );

          // Turn off female-base overlays so imported character renders clean with its own outfit/hair/face
          const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
          const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
          const nextCape = { ...loopStateRef.current.capeLayer, enabled: false };
          const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: false };
          const nextHair = { ...loopStateRef.current.hairLayer, enabled: false };
          loopStateRef.current.clothingLayer = nextCloth;
          loopStateRef.current.shortsLayer = nextShorts;
          loopStateRef.current.capeLayer = nextCape;
          loopStateRef.current.mageOutfitLayer = nextMage;
          loopStateRef.current.hairLayer = nextHair;
          loopStateRef.current.hairOnlyView = false;
          loopStateRef.current.isolationPart = 'full';
          setClothingLayerState(nextCloth);
          setShortsLayerState(nextShorts);
          setCapeLayerState(nextCape);
          setMageOutfitLayerState(nextMage);
          setHairLayerState(nextHair);
          setHairOnlyViewState(false);
          setIsolationPartState('full');
          setCameraFocus('body');
          camRef.current.goalTargetX = 0;
          camRef.current.goalTargetY = -116;
          camRef.current.goalTargetZ = 0;
          camRef.current.goalZoom = 0.96;
          camRef.current.goalPanX = 0;
          camRef.current.goalPanY = 0;
          camRef.current.goalYaw = 344;
          camRef.current.goalPitch = 4;

          setAnalysisReport(analyzeShell(parsed, file.name));
          loopStateRef.current.needsRender = true;
          showToast(
            `GLB extraído (${parsed.verts.length.toLocaleString('pt-BR')}v · ${matCount} mat · ${texCount} tex). Salvando no projeto...`
          );

          // Auto-save full-color character + live viewport PNG preview directly to the project workspace
          if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = window.setTimeout(() => {
            if (activeShellRef.current === parsed) {
              void saveCharacterToProject(parsed, file.name, file.name);
            }
          }, 520);
        } catch (err) {
          showToast(err instanceof Error ? `Erro no GLB: ${err.message}` : 'Erro ao ler .GLB');
        }
      };
      reader.readAsArrayBuffer(file);
    },
    [saveCharacterToProject, showToast]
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
          const hasTexturedPayload = Boolean(
            (data.textures && data.textures.length > 0) ||
              (data.materials && data.materials.length > 0) ||
              (data.uv && data.uv.length > 0) ||
              (data.vc && data.vc.length > 0)
          );
          const isCustomNonMirrored = data.mirrored === false || hasTexturedPayload;
          const isMiraiFile = /mini_maga_mirai/i.test(String(data.sourceFile || file.name));
          const shell = hasTexturedPayload
            ? buildTexturedShellFromJSON(data)
            : isMiraiFile
            ? buildPaintedMiniMagaShell(data)
            : bakeSmoothShell(
                buildMeshFromPackedJSON(data),
                isCustomNonMirrored ? { preserveRestGeometry: true, weldEps: 0.05 } : undefined
              );
          importedRawRef.current = shell;
          importedShellRef.current = shell;
          activeShellRef.current = shell;
          setImportedName(file.name);
          setActiveSavedId(null);
          const texAsset = shell.texturedAsset;
          setImportedTexturedMeta(
            texAsset
              ? {
                  mats: texAsset.materials.length,
                  texs: texAsset.textures.length,
                  hasVC: Boolean(texAsset.vertexColors),
                }
              : null
          );
          if (isCustomNonMirrored) {
            const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
            const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
            const nextCape = { ...loopStateRef.current.capeLayer, enabled: false };
            const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: false };
            const nextHair = { ...loopStateRef.current.hairLayer, enabled: false };
            loopStateRef.current.clothingLayer = nextCloth;
            loopStateRef.current.shortsLayer = nextShorts;
            loopStateRef.current.capeLayer = nextCape;
            loopStateRef.current.mageOutfitLayer = nextMage;
            loopStateRef.current.hairLayer = nextHair;
            loopStateRef.current.hairOnlyView = false;
            loopStateRef.current.isolationPart = 'full';
            setClothingLayerState(nextCloth);
            setShortsLayerState(nextShorts);
            setCapeLayerState(nextCape);
            setMageOutfitLayerState(nextMage);
            setHairLayerState(nextHair);
            setHairOnlyViewState(false);
            setIsolationPartState('full');
            setCameraFocus('body');
            camRef.current.goalTargetX = 0;
            camRef.current.goalTargetY = -116;
            camRef.current.goalTargetZ = 0;
            camRef.current.goalZoom = 0.96;
            camRef.current.goalPanX = 0;
            camRef.current.goalPanY = 0;
          }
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
            texAsset
              ? `JSON completo carregado (${shell.verts.length.toLocaleString('pt-BR')}v · ${texAsset.materials.length} mat · ${texAsset.textures.length} tex). Salvando no projeto...`
              : `JSON V2 carregado (${shell.verts.length.toLocaleString('pt-BR')}v / ${shell.faces.length.toLocaleString('pt-BR')} faces). Salvando no projeto...`
          );

          if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = window.setTimeout(() => {
            if (activeShellRef.current === shell) {
              void saveCharacterToProject(
                shell,
                file.name,
                data.sourceFile || file.name,
                hasTexturedPayload ? data : undefined
              );
            }
          }, 520);
        } catch (err) {
          showToast(err instanceof Error ? `Erro no JSON: ${err.message}` : 'Erro ao ler JSON');
        }
      };
      reader.readAsText(file);
    },
    [saveCharacterToProject, showToast]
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
    setImportedTexturedMeta(null);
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
    const active = activeShellRef.current;
    const isNative = !importedRawRef.current;
    const source = importedRawRef.current || active;
    if (!source) return;

    const baseName = (importedName || 'female_base_model').replace(/\.(glb|json)$/i, '');

    // 1) Self-contained textured GLB / JSON export (lossless colors, face, eyes, UVs, textures, materials)
    if (active?.texturedAsset) {
      const packed = packTexturedShellToJSON(
        active,
        importedName || active.texturedAsset.sourceFile || 'character.glb'
      );
      if (!packed.f.length) {
        showToast('Exportação bloqueada: 0 triângulos.');
        return;
      }
      const blob = new Blob([JSON.stringify(packed)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_textured_${packed.vertexCount}v.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(
        `JSON completo exportado (${packed.vertexCount}v · ${packed.triangleCount} tris · ${packed.materials?.length ?? 0} mat · ${packed.textures?.length ?? 0} tex).`
      );
      return;
    }

    // 2) Painted Mini Maga Mirai export (embeds illustrated 2048x1024 face/body atlas + golden staff wings + vertex colors)
    if (active?.customPaintId === 'mini_maga_mirai') {
      if (!miniMagaAtlasCanvasRef.current) {
        miniMagaAtlasCanvasRef.current = createMiniMagaAtlasCanvas(loopStateRef.current.facePose);
      }
      const packed = packPaintedCustomShellToJSON(
        active,
        miniMagaAtlasCanvasRef.current,
        createMiniMagaWingsCanvas(),
        'mini_maga_mirai_painted.glb'
      );
      const blob = new Blob([JSON.stringify(packed)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_pintado_${packed.vertexCount}v.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(
        `JSON pintado exportado com rosto e cores (${packed.vertexCount}v · ${packed.triangleCount} tris · ${packed.textures?.length ?? 0} tex).`
      );
      return;
    }

    // 3) Native structural female base or untextured imported mesh
    const packed = isNative
      ? packShellToHalfJSON(source, `female_base_${meshMode}.json`)
      : decimateShellForExport(source, decimateTarget, importedName || 'female_base_model.glb');
    if (!packed.f.length) {
      showToast('Exportação bloqueada: 0 triângulos.');
      return;
    }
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
    const visited = new Set<MeshShell>();
    [importedRawRef.current, importedShellRef.current].forEach((sh) => {
      if (!sh || visited.has(sh)) return;
      visited.add(sh);
      const keepWeldedNorms = Boolean(sh.texturedAsset || sh.customPaintId);
      const prevNorms = keepWeldedNorms ? new Float32Array(sh.restNorms) : null;
      for (let i = 0; i < sh.verts.length; i++) {
        sh.restX[i] = -sh.restX[i];
        sh.restZ[i] = -sh.restZ[i];
        sh.verts[i].x = sh.restX[i];
        sh.verts[i].z = sh.restZ[i];
        if (prevNorms) {
          prevNorms[i * 3] = -prevNorms[i * 3];
          prevNorms[i * 3 + 2] = -prevNorms[i * 3 + 2];
        }
      }
      if (sh.customWingCards) {
        for (let w = 0; w < sh.customWingCards.length; w++) {
          const rp = sh.customWingCards[w].restPositions;
          for (let k = 0; k < rp.length; k += 3) {
            rp[k] = -rp[k];
            rp[k + 2] = -rp[k + 2];
          }
        }
      }
      rebakeShellRig(sh);
      if (prevNorms) {
        sh.restNorms.set(prevNorms);
        sh.vNorms.set(prevNorms);
      }
    });
    loopStateRef.current.needsRender = true;
    showToast('Modelo girado em 180° e normais preservadas.');
  };

  const activateMiniMagaMirai = useCallback(async () => {
    let shell = miniMagaShellRef.current;
    if (!shell) {
      try {
        const res = await fetch(MINI_MAGA_MIRAI_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: PackedMeshJSON = await res.json();
        shell = buildTexturedShellFromJSON(data);
        miniMagaShellRef.current = shell;
        miniMagaMetaRef.current = {
          rawV: data.vertexCount ?? Math.floor(data.v.length / 3),
          rawT: data.triangleCount ?? Math.floor(data.f.length / 3),
        };
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Erro ao carregar Maga Astral: ${err.message}`
            : 'Erro ao carregar Maga Astral.'
        );
        return;
      }
    }
    importedRawRef.current = shell;
    importedShellRef.current = shell;
    activeShellRef.current = shell;
    setImportedName('Maga Astral');
    setActiveSavedId('maga_astral_mirai');
    setFaceModelOptionState('original');
    loopStateRef.current.faceModelOption = 'original';
    const texAsset = shell.texturedAsset;
    setImportedTexturedMeta(
      texAsset
        ? {
            mats: texAsset.materials.length,
            texs: texAsset.textures.length,
            hasVC: Boolean(texAsset.vertexColors),
          }
        : null
    );
    const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
    const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
    const nextCape = { ...loopStateRef.current.capeLayer, enabled: false };
    const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: false };
    const nextHair = { ...loopStateRef.current.hairLayer, enabled: false };
    loopStateRef.current.clothingLayer = nextCloth;
    loopStateRef.current.shortsLayer = nextShorts;
    loopStateRef.current.capeLayer = nextCape;
    loopStateRef.current.mageOutfitLayer = nextMage;
    loopStateRef.current.hairLayer = nextHair;
    loopStateRef.current.hairOnlyView = false;
    loopStateRef.current.isolationPart = 'full';
    setClothingLayerState(nextCloth);
    setShortsLayerState(nextShorts);
    setCapeLayerState(nextCape);
    setMageOutfitLayerState(nextMage);
    setHairLayerState(nextHair);
    setHairOnlyViewState(false);
    setIsolationPartState('full');
    setCameraFocus('body');
    camRef.current.goalTargetX = 0;
    camRef.current.goalTargetY = -116;
    camRef.current.goalTargetZ = 0;
    camRef.current.goalZoom = 0.96;
    camRef.current.goalYaw = 344;
    camRef.current.goalPitch = 4;
    camRef.current.goalPanX = 0;
    camRef.current.goalPanY = 0;
    setAnalysisReport(
      analyzeShell(
        shell,
        'maga_astral_mirai.glb (Remodelada da Mono Monet)',
        miniMagaMetaRef.current.rawV,
        miniMagaMetaRef.current.rawT
      )
    );
    loopStateRef.current.needsRender = true;
    showToast(
      `Maga Astral ativa (${shell.verts.length.toLocaleString('pt-BR')}v · Botas Arcanas, Chapéu, Manto & Cajado Lua Crescente).`
    );
  }, [showToast]);

  const restoreNativeBase = () => {
    importedRawRef.current = null;
    importedShellRef.current = null;
    setImportedName(null);
    setImportedTexturedMeta(null);
    setActiveSavedId(null);
    setFaceModelOptionState('original');
    loopStateRef.current.faceModelOption = 'original';
    const nextCloth = { ...loopStateRef.current.clothingLayer, enabled: false };
    const nextShorts = { ...loopStateRef.current.shortsLayer, enabled: false };
    const nextCape = { ...loopStateRef.current.capeLayer, enabled: false };
    const nextMage = { ...loopStateRef.current.mageOutfitLayer, enabled: true };
    const nextHair = { ...loopStateRef.current.hairLayer, enabled: DEFAULT_HAIR_LAYER.enabled };
    loopStateRef.current.clothingLayer = nextCloth;
    loopStateRef.current.shortsLayer = nextShorts;
    loopStateRef.current.capeLayer = nextCape;
    loopStateRef.current.mageOutfitLayer = nextMage;
    loopStateRef.current.hairLayer = nextHair;
    setClothingLayerState(nextCloth);
    setShortsLayerState(nextShorts);
    setCapeLayerState(nextCape);
    setMageOutfitLayerState(nextMage);
    setHairLayerState(nextHair);
    const target =
      meshMode === 'astralMage' && nativeAstralMageRef.current
        ? nativeAstralMageRef.current
        : meshMode === 'child650' && nativeChild650Ref.current
        ? nativeChild650Ref.current
        : meshMode === 'raw650' && native650Ref.current
        ? native650Ref.current
        : meshMode === 'raw1100' && native1100Ref.current
        ? native1100Ref.current
        : meshMode === 'subCC' && nativeSubRef.current
        ? nativeSubRef.current
        : meshMode === 'raw1650' && nativeRawRef.current
        ? nativeRawRef.current
        : nativeHandRefinedRef.current;
    if (target) {
      activeShellRef.current = target;
      setAnalysisReport(
        analyzeShell(
          target,
          meshMode === 'astralMage'
            ? 'maga_astral_estrutural (Remesh Maga Astral · Losangos Diagonais)'
            : meshMode === 'child650'
            ? 'female_base_650v_infantil (Proporção Infantil · Losangos)'
            : meshMode === 'raw650'
            ? 'female_base_model_estrutural_650v.json'
            : meshMode === 'raw1100'
            ? 'female_base_model_estrutural_1100v.json'
            : meshMode === 'subCC'
            ? 'female_base_1650v (Catmull-Clark)'
            : meshMode === 'raw1650'
            ? 'female_base_model_estrutural_1650v.json'
            : 'female_base_1650v (Mão Refinada)',
          meshMode === 'astralMage'
            ? Math.round(target.verts.length / 2)
            : meshMode === 'child650' || meshMode === 'raw650'
            ? native650MetaRef.current.halfV
            : meshMode === 'raw1100'
            ? native1100MetaRef.current.halfV
            : nativeMetaRef.current.halfV,
          meshMode === 'astralMage'
            ? Math.round(target.faces.length / 2)
            : meshMode === 'child650' || meshMode === 'raw650'
            ? native650MetaRef.current.halfT
            : meshMode === 'raw1100'
            ? native1100MetaRef.current.halfT
            : nativeMetaRef.current.halfT
        )
      );
      selectIsolationPart('full', null);
      loopStateRef.current.needsRender = true;
      showToast('Malha estrutural nativa restaurada.');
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

      if (option === 'lowpoly_face') {
        importedRawRef.current = null;
        importedShellRef.current = null;
        setImportedName(null);
        setImportedTexturedMeta(null);
        setActiveSavedId(null);
        setV2AppliedToStudio(false);

        const asset =
          lowPolyBustRef.current ??
          buildLowPolyPlanarFaceBust(
            loopStateRef.current.facePose,
            loopStateRef.current.skinLayer.eyeColor,
            loopStateRef.current.skinLayer.skinTone
          );
        lowPolyBustRef.current = asset;
        lowPolyAtlasCanvasRef.current = asset.facePaintCanvas;
        lowPolyFaceSigRef.current = '';
        lowPolyFaceVerRef.current += 1;
        activeShellRef.current = asset.shell;

        loopStateRef.current.facePaintCanvas = asset.facePaintCanvas;
        loopStateRef.current.showFacePaint3D = true;
        loopStateRef.current.showFace2DOverlay = false;
        loopStateRef.current.showQuads = false;
        setFacePaintCanvasState(asset.facePaintCanvas);
        setShowFacePaint3DState(true);
        setShowFace2DOverlayState(false);
        setShowQuadsState(false);
        setFaceArtProfileState(null);
        loopStateRef.current.faceArtProfile = null;
        setAnalysisReport(
          analyzeShell(
            asset.shell,
            `rosto_planar_lowpoly_do_zero (${asset.audit.quads} quads + ${asset.audit.triangles} tris)`,
            asset.audit.vertices,
            asset.audit.faces
          )
        );
        selectIsolationPart('full', 'rosto');
        setRostoSubTab('rosto');
        showToast(
          `Rosto Low-Poly · Teste Pixel Art HD (256x256 NearestFilter · ${asset.audit.vertices}v).`
        );
      } else if (
        option === 'anime2k' ||
        option === 'anime2k_paint' ||
        option === 'anime2k_sculpt' ||
        option === 'anime2k_vector'
      ) {
        importedRawRef.current = null;
        importedShellRef.current = null;
        setImportedName(null);
        setImportedTexturedMeta(null);
        setActiveSavedId(null);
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
        importedRawRef.current = null;
        importedShellRef.current = null;
        setImportedName(null);
        setImportedTexturedMeta(null);
        setActiveSavedId(null);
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
      if (loopStateRef.current.faceModelOption !== 'lowpoly_face') {
        const nextOpt: FaceModelOption = next
          ? 'anime2k_paint'
          : showFace2DOverlay
          ? 'anime2k_vector'
          : 'anime2k_sculpt';
        setFaceModelOptionState(nextOpt);
        loopStateRef.current.faceModelOption = nextOpt;
      }
      loopStateRef.current.needsRender = true;
      return next;
    });
  }, [showFace2DOverlay]);

  const toggleFace2DOverlay = useCallback(() => {
    setShowFace2DOverlayState((prev) => {
      const next = !prev;
      loopStateRef.current.showFace2DOverlay = next;
      if (loopStateRef.current.faceModelOption !== 'lowpoly_face') {
        const nextOpt: FaceModelOption = showFacePaint3D
          ? 'anime2k_paint'
          : next
          ? 'anime2k_vector'
          : 'anime2k_sculpt';
        setFaceModelOptionState(nextOpt);
        loopStateRef.current.faceModelOption = nextOpt;
      }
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
    if (layoutMode !== 'single' && layoutMode !== 'showcase3') return;
    dragRef.current.active = true;
    const mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    dragRef.current.mode = mode;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    setIsPanning(mode === 'pan');
    if (mode === 'orbit' && autoSpin) toggleAutoSpin();
  };

  const onCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (layoutMode !== 'single' && layoutMode !== 'showcase3') return;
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
              : layoutMode === 'showcase3'
              ? 'relative w-full h-full rounded-xl overflow-hidden border border-slate-900/12 dark:border-sky-200/15 shadow-2xl pointer-events-auto'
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
              layoutMode === 'single' || layoutMode === 'showcase3'
                ? isPanning
                  ? 'cursor-move'
                  : 'cursor-grab active:cursor-grabbing'
                : 'cursor-default'
            }`}
          />

          {/* 3-Mesh Side-by-Side Structural Showcase Grid (650v Infantil/Adulta vs 1.100v vs 1.650v Original) */}
          {layoutMode === 'showcase3' && (() => {
            const rep650 = showcase650Child
              ? showcaseReports.r650Child || showcaseReports.r650
              : showcaseReports.r650;
            const rep1100 = showcaseReports.r1100;
            const rep1650 = showcase1650Refined
              ? showcaseReports.r1650Refined || showcaseReports.r1650
              : showcaseReports.r1650;

            const cols: Array<{
              slotId: 'showcase_650' | 'showcase_1100' | 'showcase_1650';
              mode: MeshQualityMode;
              title: string;
              subtitle: string;
              badge: string;
              badgeClass: string;
              borderAccent: string;
              report: MeshAnalysisReport | null;
              is650Col?: boolean;
              is1650Col?: boolean;
            }> = [
              {
                slotId: 'showcase_650',
                mode: showcase650Child ? 'child650' : 'raw650',
                title: showcase650Child
                  ? '1. Infantil · 650v Reduzida'
                  : '1. Extrator Leve · 650v Adulta',
                subtitle: showcase650Child
                  ? 'Proporção Infantil 74% · Losangos Intactos (0 quebras)'
                  : 'female_base_model_estrutural_650v.json',
                badge: showcase650Child ? 'Infantil · 74% Alt.' : '-60,6% vértices',
                badgeClass:
                  'bg-amber-500/18 text-amber-800 dark:text-amber-300 border border-amber-500/35',
                borderAccent: 'border-amber-500/30 dark:border-amber-400/25',
                report: rep650,
                is650Col: true,
              },
              {
                slotId: 'showcase_1100',
                mode: 'raw1100',
                title: '2. Extrator Moderado · 1.100v',
                subtitle: 'female_base_model_estrutural_1100v.json',
                badge: '-33,3% vértices',
                badgeClass:
                  'bg-teal-500/18 text-teal-800 dark:text-teal-300 border border-teal-500/35',
                borderAccent: 'border-teal-500/25 dark:border-teal-400/20',
                report: rep1100,
              },
              {
                slotId: 'showcase_1650',
                mode: showcase1650Refined ? 'handRefined' : 'raw1650',
                title: showcase1650Refined
                  ? '3. Original 1.650v · Anatômica'
                  : '3. Original Base · 1.650v',
                subtitle: showcase1650Refined
                  ? 'female_base_1650v (Refinada Mãos/Rosto)'
                  : 'female_base_model_estrutural_1650v.json',
                badge: '100% Referência',
                badgeClass:
                  'bg-sky-500/18 text-sky-800 dark:text-sky-300 border border-sky-500/35',
                borderAccent: 'border-sky-500/30 dark:border-sky-400/25',
                report: rep1650,
                is1650Col: true,
              },
            ];

            return (
              <div className="absolute inset-0 z-20 grid grid-cols-3 divide-x divide-slate-900/12 dark:divide-sky-200/14 pointer-events-none">
                {cols.map((col) => {
                  const r = col.report;
                  return (
                    <div
                      key={col.slotId}
                      ref={(el) => {
                        slotRefs.current[col.slotId] = el;
                      }}
                      className="relative flex flex-col justify-between p-2.5 pointer-events-none"
                    >
                      {/* Top Column Card */}
                      <div
                        className={`pointer-events-auto rounded-xl bg-white/88 dark:bg-[#081320]/86 backdrop-blur-md border ${col.borderAccent} px-3 py-2 shadow-md`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-white truncate">
                            {col.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold whitespace-nowrap ${col.badgeClass}`}
                          >
                            {col.badge}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {col.subtitle}
                        </div>

                        {r && (
                          <div className="grid grid-cols-4 gap-1 mt-2 pt-1.5 border-t border-slate-900/10 dark:border-white/10 text-[10px]">
                            <div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                Meia-Malha
                              </div>
                              <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                                {r.halfVertices.toLocaleString('pt-BR')}v ·{' '}
                                {r.halfTriangles.toLocaleString('pt-BR')}t
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                Espelhada
                              </div>
                              <div className="font-mono font-bold text-teal-700 dark:text-teal-300">
                                {r.fullVertices.toLocaleString('pt-BR')}v ·{' '}
                                {r.fullFaces.toLocaleString('pt-BR')}f
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                Altura (Y)
                              </div>
                              <div className="font-mono font-bold text-amber-700 dark:text-amber-300">
                                {r.bounds.height}u
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                Topologia
                              </div>
                              <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                {r.handStats.nonManifoldEdges} quebr. · {r.handStats.fingersRigged}/10d
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-1.5 mt-2 pt-1.5 border-t border-slate-900/10 dark:border-white/10">
                          {col.is650Col ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleShowcase650Child(true)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                                  showcase650Child
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                Infantil 74%
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleShowcase650Child(false)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                                  !showcase650Child
                                    ? 'bg-sky-600 text-white'
                                    : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                Adulta 100%
                              </button>
                            </div>
                          ) : col.is1650Col ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleShowcase1650Refined(false)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                                  !showcase1650Refined
                                    ? 'bg-sky-600 text-white'
                                    : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                1650v Pura
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleShowcase1650Refined(true)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                                  showcase1650Refined
                                    ? 'bg-teal-600 text-white'
                                    : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                1650v Anatômica
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Losangos · Simetria X=0 ({r ? `${r.symmetryVertices}v` : '--'})
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMeshMode(col.mode);
                              setLayoutMode('single');
                            }}
                            className="px-2 py-0.5 rounded-md bg-slate-900 text-white dark:bg-sky-600 hover:opacity-90 text-[10px] font-semibold transition-opacity whitespace-nowrap cursor-pointer"
                          >
                            Focar Individual
                          </button>
                        </div>
                      </div>

                      {/* Bottom Anatomical Zone Comparison Pill */}
                      {r && (
                        <div className="pointer-events-auto rounded-xl bg-white/84 dark:bg-[#081320]/82 backdrop-blur-md border border-slate-900/10 dark:border-white/10 px-2.5 py-1.5 shadow-sm">
                          <div className="grid grid-cols-5 gap-1 text-center font-mono text-[9.5px]">
                            <div className="rounded bg-slate-900/[0.04] dark:bg-white/[0.05] px-1 py-0.5">
                              <div className="text-[8.5px] font-sans text-slate-500 dark:text-slate-400">
                                Cabeça
                              </div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {r.zones.headAndFace}v
                              </div>
                            </div>
                            <div className="rounded bg-slate-900/[0.04] dark:bg-white/[0.05] px-1 py-0.5">
                              <div className="text-[8.5px] font-sans text-slate-500 dark:text-slate-400">
                                Braço/Mão
                              </div>
                              <div className="font-bold text-teal-700 dark:text-teal-300">
                                {r.zones.armsAndHands}v
                              </div>
                            </div>
                            <div className="rounded bg-slate-900/[0.04] dark:bg-white/[0.05] px-1 py-0.5">
                              <div className="text-[8.5px] font-sans text-slate-500 dark:text-slate-400">
                                Tronco
                              </div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {r.zones.torsoAndBust}v
                              </div>
                            </div>
                            <div className="rounded bg-slate-900/[0.04] dark:bg-white/[0.05] px-1 py-0.5">
                              <div className="text-[8.5px] font-sans text-slate-500 dark:text-slate-400">
                                Pernas
                              </div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {r.zones.pelvisAndLegs}v
                              </div>
                            </div>
                            <div className="rounded bg-slate-900/[0.04] dark:bg-white/[0.05] px-1 py-0.5">
                              <div className="text-[8.5px] font-sans text-slate-500 dark:text-slate-400">
                                Pés
                              </div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {r.zones.feetAndToes}v
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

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
                    <div className="text-sm font-semibold">
                      Carregando Showcase 3 Malhas (650v · 1.100v · 1.650v)...
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Preparando rig anatômico e comparativo topológico lado a lado.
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
        {/* Left Zone: Wordmark + Character Switcher + quiet unboxed active focus */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 px-2.5 py-1 shadow-sm">
          <h1 className="text-xs font-bold tracking-tight whitespace-nowrap shrink-0 pl-0.5">
            Studio Base
          </h1>
          <div className="h-4 w-px bg-slate-900/12 dark:bg-white/14" />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setHeadMiniStudioOpen(true)}
              title="Abrir Engine 0→3D (Construção de Personagens a partir das 3 vistas)"
              className="px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer bg-indigo-600 text-white hover:bg-indigo-500 shadow-xs"
            >
              Engine 0→3D
            </button>
            <button
              type="button"
              onClick={() => setAnime2dStudioOpen(true)}
              title="Abrir Pintura 2D Original feita do zero no Three.js (Pré-3D)"
              className="px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer bg-sky-600 text-white hover:bg-sky-500 shadow-xs"
            >
              Pintura 2D
            </button>
            <button
              type="button"
              onClick={() => setPureProceduralOpen(true)}
              title="Abrir Engine Procedural Pura (Original Colado vs Nova Procedural sem .GLB/SkinnedMesh)"
              className="px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer bg-emerald-600 text-white hover:bg-emerald-500 shadow-xs"
            >
              Procedural Pura
            </button>
            <button
              type="button"
              onClick={() => {
                restoreNativeBase();
                setLayoutMode('showcase3');
              }}
              title="Comparar as 3 malhas estruturais lado a lado: 650v vs 1.100v vs 1.650v Original"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'showcase3'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
              }`}
            >
              Showcase 3 Malhas
            </button>
            <button
              type="button"
              onClick={() => {
                setMeshMode('astralMage');
                setLayoutMode('single');
              }}
              title="Personagem Maga Astral (Remesh Estrutural · Losangos Diagonais · Rosto Astral · 5 Dedos Mãos/Pés + Capa Astral)"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                meshMode === 'astralMage' &&
                faceModelOption !== 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15'
              }`}
            >
              Maga Astral
            </button>
            <button
              type="button"
              onClick={() => {
                setMeshMode('child650');
                setLayoutMode('single');
              }}
              title="Focar Malha Estrutural Infantil 650v (Proporção Infantil 74% sem quebrar losangos nem movimentos)"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                meshMode === 'child650' &&
                faceModelOption !== 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
              }`}
            >
              650v Infantil
            </button>
            <button
              type="button"
              onClick={() => {
                setMeshMode('raw650');
                setLayoutMode('single');
              }}
              title="Focar Malha Estrutural Reduzida 650v Adulta"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                meshMode === 'raw650' &&
                faceModelOption !== 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
              }`}
            >
              650v Adulta
            </button>
            <button
              type="button"
              onClick={() => {
                setMeshMode('raw1100');
                setLayoutMode('single');
              }}
              title="Focar Malha Estrutural Reduzida 1.100v"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                meshMode === 'raw1100' &&
                faceModelOption !== 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
              }`}
            >
              1100v
            </button>
            <button
              type="button"
              onClick={() => {
                setMeshMode('raw1650');
                setLayoutMode('single');
              }}
              title="Focar Base Feminina Estrutural Original 1.650v"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                (meshMode === 'raw1650' || meshMode === 'handRefined') &&
                faceModelOption !== 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
              }`}
            >
              Base 1650v
            </button>
            <button
              type="button"
              onClick={() => {
                setLayoutMode('single');
                void selectFaceModel('lowpoly_face');
              }}
              title="Rosto Planar + Pescoço Integrado Low-Poly (Modelado do Zero em Three.js)"
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'single' &&
                faceModelOption === 'lowpoly_face' &&
                !importedName &&
                !activeSavedId
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
              }`}
            >
              Low-Poly 3D
            </button>
            {savedCharacters.slice(0, 4).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => void loadSavedCharacter(ch)}
                title={`Personagem salvo no projeto: ${ch.name} (${ch.vertexCount.toLocaleString('pt-BR')}v · ${ch.textureCount} tex)`}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap max-w-[110px] truncate cursor-pointer ${
                  activeSavedId === ch.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/12'
                }`}
              >
                {ch.name}
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="hidden lg:inline text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="hidden lg:inline text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
            {PART_LABEL[isolationPart]}
          </span>
          {analysisReport && (
            <>
              <span aria-hidden="true" className="hidden xl:inline text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="hidden xl:inline text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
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
              onClick={() => setLayoutMode('showcase3')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'showcase3'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              3 Malhas Lado a Lado
            </button>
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

          <button
            type="button"
            onClick={toggleQuads}
            title="Mostrar / ocultar as linhas dos polígonos da malha (Wireframe)"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showQuads
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Activity className="w-3 h-3" />
            Malha
          </button>

          <button
            type="button"
            onClick={toggleRigSkeleton}
            title="Mostrar / ocultar o Rig de ossos com o palito central da coluna e juntas"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showRigSkeleton
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Bone className="w-3 h-3" />
            Rig · Ossos
          </button>

          <div className="h-4 w-px bg-slate-900/12 dark:bg-white/14" />

          {/* Direct Expression Switcher (for Textured Characters like Maga Astral) or Face Model Switcher */}
          {importedTexturedMeta ? (
            <div className="flex items-center gap-0.5">
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider px-1">
                Expressão:
              </span>
              {(
                [
                  { id: 'neutra', label: 'Neutra' },
                  { id: 'sorriso', label: 'Sorriso' },
                  { id: 'alegre', label: 'Alegre' },
                  { id: 'foco', label: 'Foco' },
                  { id: 'surpresa', label: 'Surpresa' },
                ] as const
              ).map((expr) => (
                <button
                  key={expr.id}
                  type="button"
                  onClick={() => selectFaceExpression(expr.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    facePose.preset === expr.id && facePose.blink < 0.5
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {expr.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const isBlinking = facePose.blink > 0.5;
                  updateFaceField('blink', isBlinking ? 0 : 1);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  facePose.blink > 0.5
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Piscar
              </button>
              <button
                type="button"
                onClick={() => {
                  setRostoSubTab('rosto');
                  setActiveInspector((prev) => (prev === 'rosto' ? null : 'rosto'));
                }}
                title="Abrir controles finos de expressão (Sorriso, Abrir Boca, Sobrancelhas, Pálpebras, Giro)"
                className={`ml-0.5 px-2 py-1 rounded-lg text-[10.5px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeInspector === 'rosto'
                    ? 'bg-teal-600 text-white'
                    : 'bg-teal-500/15 text-teal-800 dark:text-teal-300 hover:bg-teal-500/25'
                }`}
              >
                Sliders
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-1">
                Rosto:
              </span>
              <button
                type="button"
                onClick={() => selectFaceModel('lowpoly_face')}
                title="Rosto Planar + Pescoço Integrado Low-Poly (Modelado do Zero em Three.js)"
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  faceModelOption === 'lowpoly_face'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Low-Poly
              </button>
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
          )}
        </div>

        {/* Right Zone: Pixel Art HD + V2 2D->3D Lab Toggle + Reference Toggle + Primary Export CTA */}
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#091421]/88 backdrop-blur-md border border-slate-900/10 dark:border-sky-200/14 px-2 py-1 shadow-sm">
          <button
            type="button"
            onClick={() => setPixelArtModalOpen(true)}
            title="Abrir Pixel Art HD (2.5D/3D): Estudo Levi / Tropa de Exploração na Muralha ao Pôr do Sol"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer bg-amber-500/18 text-amber-900 dark:text-amber-300 hover:bg-amber-500/28 border border-amber-500/35 shadow-xs"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-amber-500" />
            Pixel Art HD
          </button>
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
      {(layoutMode === 'single' || layoutMode === 'showcase3') && activeInspector && (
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
                      { id: 'armSeq', label: 'Coreografia' },
                      { id: 'staffSpin', label: 'Cajado' },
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
              {/* Outfit da Maga Leve */}
              <div className="space-y-2.5 pb-2.5 border-b border-slate-900/10 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    <Wand2 className="w-3.5 h-3.5 text-violet-500" />
                    Outfit da Maga Leve
                  </span>
                  <button
                    type="button"
                    onClick={() => updateMageOutfitLayer('enabled', !mageOutfitLayer.enabled)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      mageOutfitLayer.enabled
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-900/8 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mageOutfitLayer.enabled ? 'Vestida' : 'Vestir Maga'}
                  </button>
                </div>

                {mageOutfitLayer.enabled && (
                  <>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10.5px] text-slate-600 dark:text-slate-300">Paleta</span>
                      <div className="flex items-center gap-1.5">
                        {MAGE_OUTFIT_COLOR_IDS.map((mid) => {
                          const mp = MAGE_OUTFIT_PALETTES[mid];
                          const active = mageOutfitLayer.color === mid;
                          return (
                            <button
                              key={mid}
                              type="button"
                              title={mp.label}
                              onClick={() => updateMageOutfitLayer('color', mid)}
                              style={{ backgroundColor: mp.swatch }}
                              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                active
                                  ? 'scale-115 ring-2 ring-violet-500 border-white'
                                  : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { key: 'dressEnabled', label: 'Vestido' },
                          { key: 'pouchesEnabled', label: '3 Bolsas' },
                          { key: 'capeEnabled', label: 'Ombreira/Capa' },
                          { key: 'hatEnabled', label: 'Chapéu' },
                          { key: 'staffEnabled', label: 'Cajado' },
                        ] as const
                      ).map((piece) => {
                        const on = mageOutfitLayer[piece.key];
                        return (
                          <button
                            key={piece.key}
                            type="button"
                            onClick={() => updateMageOutfitLayer(piece.key, !on)}
                            className={`py-1 px-1 rounded-md text-[9.5px] font-semibold transition-colors cursor-pointer ${
                              on
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {piece.label}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Caimento & Fluxo</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(mageOutfitLayer.flow * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(mageOutfitLayer.flow * 100)}
                        onChange={(e) =>
                          updateMageOutfitLayer('flow', Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Volume & Amassado</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(mageOutfitLayer.volume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(mageOutfitLayer.volume * 100)}
                        onChange={(e) =>
                          updateMageOutfitLayer('volume', Number(e.target.value) / 100)
                        }
                        className="studio-range w-full"
                      />
                    </div>
                  </>
                )}
              </div>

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

              {/* Astral Flowing Cape (Tecido Baricêntrico nos Ombros) */}
              <div className="pt-2.5 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    <Wind className="w-3.5 h-3.5 text-indigo-500" />
                    Capa Astral (Tecido)
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCapeLayer('enabled', !capeLayer.enabled)}
                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      capeLayer.enabled
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900/10 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {capeLayer.enabled ? 'Ativa' : 'Oculta'}
                  </button>
                </div>

                {capeLayer.enabled && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] text-slate-600 dark:text-slate-300">
                        Paleta
                      </span>
                      <div className="flex items-center gap-1.5">
                        {CAPE_COLOR_IDS.map((cid) => {
                          const cp = ASTRAL_CAPE_PALETTES[cid];
                          const active = capeLayer.color === cid;
                          return (
                            <button
                              key={cid}
                              type="button"
                              title={cp.label}
                              onClick={() => updateCapeLayer('color', cid)}
                              style={{ backgroundColor: cp.swatch }}
                              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                active
                                  ? 'scale-115 ring-2 ring-amber-400 border-white'
                                  : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Comprimento</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(capeLayer.length * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(capeLayer.length * 100)}
                        onChange={(e) => updateCapeLayer('length', Number(e.target.value) / 100)}
                        className="studio-range w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10.5px] mb-0.5">
                        <span className="text-slate-600 dark:text-slate-300">Caimento & Fluxo</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(capeLayer.flow * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(capeLayer.flow * 100)}
                        onChange={(e) => updateCapeLayer('flow', Number(e.target.value) / 100)}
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
                onClick={toggleRigSkeleton}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  showRigSkeleton
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                }`}
              >
                <Bone className="w-3.5 h-3.5" />
                Rig · Palito da Coluna e Ossos {showRigSkeleton ? 'Ativo' : 'Oculto'}
              </button>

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
                      { id: 'astralMage', label: 'Maga Astral' },
                      { id: 'child650', label: '650v Infantil' },
                      { id: 'raw650', label: '650v Adulta' },
                      { id: 'raw1100', label: '1100v' },
                      { id: 'raw1650', label: '1650v' },
                      { id: 'handRefined', label: 'Anatômica' },
                      { id: 'subCC', label: subdividing ? '...' : 'Suave CC' },
                    ] as Array<{ id: MeshQualityMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={m.id === 'subCC' && subdividing}
                      onClick={() => setMeshMode(m.id)}
                      className={`py-1.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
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
                  <button
                    type="button"
                    onClick={toggleRigSkeleton}
                    className={`col-span-3 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                      showRigSkeleton
                        ? 'bg-cyan-600 text-white'
                        : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/12 dark:hover:bg-white/14'
                    }`}
                  >
                    <Bone className="w-3.5 h-3.5" />
                    Rig · Palito da Coluna e Ossos {showRigSkeleton ? 'Ativo' : 'Oculto'}
                  </button>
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

                {importedName !== 'Maga Astral' && (
                  <button
                    type="button"
                    onClick={activateMiniMagaMirai}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Carregar Maga Astral (Nova)
                  </button>
                )}

                {importedName && (
                  <div className="pt-2 space-y-1.5 border-t border-slate-900/10 dark:border-white/10">
                    <div className="text-[10.5px] font-semibold text-teal-700 dark:text-teal-300 truncate">
                      Importado: {importedName}
                    </div>
                    {importedTexturedMeta && (
                      <div className="text-[10px] leading-snug text-slate-600 dark:text-slate-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2 py-1">
                        Texturas &amp; Cores: {importedTexturedMeta.mats} mat ·{' '}
                        {importedTexturedMeta.texs} tex
                        {importedTexturedMeta.hasVC ? ' · VertexColor' : ''} (Export .JSON inclui
                        cores, rosto e texturas)
                      </div>
                    )}
                    {!importedTexturedMeta && importedName !== 'Mini Maga Mirai' && (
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
                    )}
                    <div
                      className={`grid gap-1 ${
                        importedTexturedMeta || importedName === 'Mini Maga Mirai'
                          ? 'grid-cols-2'
                          : 'grid-cols-3'
                      }`}
                    >
                      {!importedTexturedMeta && importedName !== 'Mini Maga Mirai' && (
                        <button
                          type="button"
                          onClick={previewDecimation}
                          className="py-1 rounded-md bg-teal-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          Prévia
                        </button>
                      )}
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
                    <button
                      type="button"
                      disabled={savingToProject}
                      onClick={() => {
                        const sh = activeShellRef.current;
                        if (sh) {
                          void saveCharacterToProject(
                            sh,
                            importedName || 'Personagem',
                            importedName || 'personagem.glb'
                          );
                        }
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingToProject ? 'Salvando no projeto...' : 'Atualizar Vista no Projeto'}
                    </button>
                  </div>
                )}

                {savedCharacters.length > 0 && (
                  <div className="pt-2 space-y-1 border-t border-slate-900/10 dark:border-white/10">
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      Salvos no Projeto ({savedCharacters.length})
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                      {savedCharacters.map((ch) => (
                        <div
                          key={ch.id}
                          className={`flex items-center justify-between gap-1 rounded-md px-1.5 py-1 text-[10.5px] ${
                            activeSavedId === ch.id
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'bg-slate-900/[0.04] dark:bg-white/[0.05] text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void loadSavedCharacter(ch)}
                            className="flex-1 text-left truncate cursor-pointer"
                          >
                            {ch.name}
                          </button>
                          <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                            {ch.vertexCount.toLocaleString('pt-BR')}v
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteSavedCharacter(ch)}
                            aria-label={`Remover ${ch.name}`}
                            className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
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
        type RefItem =
          | {
              id: 'rostoUnico2d' | 'moletom2d' | 'moletomFace2d';
              label: string;
              title: string;
              canvasMode: 'faceOnly' | 'turnaround' | 'portrait';
            }
          | {
              id: Exclude<typeof refSheetTab, 'rostoUnico2d' | 'moletom2d' | 'moletomFace2d'>;
              label: string;
              title: string;
              src: string;
              alt: string;
            };
        const refItems: RefItem[] = [
          {
            id: 'genshinCasualPose',
            label: 'Genshin Crop/Shorts',
            title: 'Referência 2D Gerada · Estilo Genshin Impact (Crop Azul, Shorts Curto, Palmas p/ Trás)',
            src: genshinPoseRefImg,
            alt: 'Personagem estilo Genshin Impact de cabelo curto, crop top azul, shorts curto e descalça com braços erguidos e palmas voltadas para trás',
          },
          {
            id: 'cabeloCurto2d',
            label: 'Cabelo Curto (Ideal)',
            title: 'Folha Ortográfica Ideal p/ Papel Vegetal 3D · Personagem Simples Cabelo Curto',
            src: shortHairTurnaroundImg,
            alt: 'Folha de referência ortográfica para Papel Vegetal 3D: personagem simples de cabelo curto em frente, perfil, costas e close do rosto',
          },
          {
            id: 'rostoUnico2d',
            label: 'Rosto Planar',
            title: 'Pintura 2D · Rosto Planar + Pescoço Integrado (Sem Bola)',
            canvasMode: 'faceOnly',
          },
          {
            id: 'moletom2d',
            label: 'Moletom 2D',
            title: 'Pintura 2D · Personagem Anime (Blusa Branca & Calça Moletom)',
            canvasMode: 'turnaround',
          },
          {
            id: 'moletomFace2d',
            label: 'Rosto 2D',
            title: 'Pintura 2D · Retrato Frontal (Olhos Âmbar & Blusa Branca)',
            canvasMode: 'portrait',
          },
          {
            id: 'animeV2',
            label: 'Anime 2D V2',
            title: 'Referência 2D Gerada · Personagem Anime (Rebuild 360° V2)',
            src: animeChar2dRefImg,
            alt: 'Personagem de anime 2D gerada para traço 2D e rebuild 360° com malha',
          },
          {
            id: 'meshOverhead',
            label: 'Malha Frente',
            title: 'Referência de Malha · Palma no Alto (Frente)',
            src: mannequinOverheadMeshImg,
            alt: 'Manequim careca do tórax para cima com malha limpa na pose Palma no Alto (frente)',
          },
          {
            id: 'meshOverheadBack',
            label: 'Malha Costas',
            title: 'Referência de Malha · Palma no Alto (Costas)',
            src: mannequinOverheadBackImg,
            alt: 'Manequim careca do tórax para cima com malha limpa na pose Palma no Alto (costas)',
          },
          {
            id: 'char',
            label: 'Rosto',
            title: 'Referência 2D · Frente, 3/4 e Perfil',
            src: charRefImg,
            alt: 'Referência 2D da personagem em três vistas',
          },
          {
            id: 'armT',
            label: 'Pose T',
            title: 'Referência Pose T Clássica',
            src: armRefTposeImg,
            alt: 'Referência 2D de Pose T clássica com braços esticados',
          },
          {
            id: 'clapFront',
            label: 'Palma Frente',
            title: 'Referência Palma à Frente',
            src: armRefClapFrontImg,
            alt: 'Referência 2D de palmas à frente com braços esticados',
          },
          {
            id: 'palmsUp',
            label: 'Subindo',
            title: 'Referência Subindo · Palmas p/ Cima',
            src: armRefPalmsUpRiseImg,
            alt: 'Referência 2D subindo os braços com palmas para cima',
          },
          {
            id: 'overheadClap',
            label: 'Palma Alto',
            title: 'Referência Palma no Alto',
            src: armRefOverheadClapImg,
            alt: 'Referência 2D batendo palma acima da cabeça',
          },
          {
            id: 'heartHead',
            label: 'Coração',
            title: 'Referência Coração na Cabeça',
            src: armRefHeartHeadImg,
            alt: 'Referência 2D fazendo coração acima da cabeça com cotovelos abertos',
          },
        ];
        const activeRef = refItems.find((item) => item.id === refSheetTab) ?? refItems[0];
        const cardWidthClass =
          activeRef.id === 'moletom2d'
            ? 'w-[min(640px,calc(100vw-32px))]'
            : 'w-[min(460px,calc(100vw-32px))]';
        return (
          <aside
            className={`fixed bottom-16 z-30 ${cardWidthClass} rounded-xl overflow-hidden bg-white/95 dark:bg-[#091421]/95 border border-slate-900/15 dark:border-sky-200/20 shadow-2xl transition-all ${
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
              {'canvasMode' in activeRef ? (
                <AnimeCasual2DCanvas mode={activeRef.canvasMode} />
              ) : (
                <img
                  src={activeRef.src}
                  alt={activeRef.alt}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[340px] h-auto block rounded-lg object-contain mx-auto"
                />
              )}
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

      {/* Pixel Art HD (2.5D / 3D) Studio Modal */}
      <PixelArtHDStudioModal
        open={pixelArtModalOpen}
        onClose={() => setPixelArtModalOpen(false)}
        sourceShell={faceModelOption === 'lowpoly_face' ? activeShellRef.current : (nativeHandRefinedRef.current || activeShellRef.current)}
        morphs={morphs}
      />

      {/* Visible Real-Time Three.js Procedural Head Modeling Mini-Studio (0→3D) */}
      <ProceduralHeadMiniStudio
        open={headMiniStudioOpen}
        onClose={() => setHeadMiniStudioOpen(false)}
        onSavedToMainStudio={(savedId, openInMainStudio) => {
          void fetch('/api/characters')
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { characters?: SavedCharacterEntry[] } | null) => {
              if (!data || !Array.isArray(data.characters)) return;
              setSavedCharacters(data.characters);
              if (openInMainStudio) {
                const found = data.characters.find((c) => c.id === savedId);
                setHeadMiniStudioOpen(false);
                if (found) {
                  void loadSavedCharacter(found);
                }
              }
            })
            .catch(() => {
              // ignore refresh error
            });
        }}
      />

      {/* Bare Pure-Procedural 3D Engine Comparison & Analysis Lab */}
      <PureProceduralLab
        open={pureProceduralOpen}
        onClose={() => setPureProceduralOpen(false)}
      />

      {/* From-Scratch 2D Anime Painting in Three.js (Pre-3D Concept) */}
      <AnimeOriginal2DStudio
        open={anime2dStudioOpen}
        onClose={() => setAnime2dStudioOpen(false)}
      />
    </div>
  );
}
