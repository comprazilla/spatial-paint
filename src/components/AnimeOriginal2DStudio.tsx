import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Footprints,
  Grid,
  Image as ImageIcon,
  Layers,
  MessageSquare,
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
import type { Genshin2DLayerId } from '../engine/genshin2dPainter';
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
import type { ElianaLandmarkFilter } from '../engine/elianaV3Landmarker';
import type { ElianaTracingPanel } from './ElianaAnime3DStage';
import type { Eliana3DTesteLandmarkFilter } from '../engine/eliana3dTesteLandmarker';
import type { Eliana3DTesteTracingPanel } from './Eliana3DTesteStage';
import type { Ruiva3DTracingPanel } from './Ruiva3DStage';
import type { VerticalTestLandmarkFilter } from '../engine/verticalTestV3Landmarker';
import type { VerticalTestTracingPanel } from './VerticalTestV3Stage';
import type {
  EngineZeroBasePreset,
  EngineZeroBuilderHandle,
  ImportedAssetInfo,
} from './EngineZeroBuilderStage';
import type {
  Genshin3DViewportActions,
  Hollow3DCameraOrbitPreset,
  Hollow3DFocusPreset,
  PropTransformMode,
} from './GenshinHollowFront3DViewport';
import type {
  SoraP3DSubMode,
  SoraP3DTracingSheetId,
} from './SoraPintura3DStage';
import { MorphoSprayV2Stage } from './MorphoSprayV2Stage';
import type { SoraP3DLandmarkFilter } from '../engine/soraPintura3DLandmarker';

const BasketballPlayer3DStage = React.lazy(() =>
  import('./BasketballPlayer3DStage').then((m) => ({ default: m.BasketballPlayer3DStage }))
);
const ElianaAnime3DStage = React.lazy(() =>
  import('./ElianaAnime3DStage').then((m) => ({ default: m.ElianaAnime3DStage }))
);
const Eliana3DTesteStage = React.lazy(() =>
  import('./Eliana3DTesteStage').then((m) => ({ default: m.Eliana3DTesteStage }))
);
const Ruiva3DStage = React.lazy(() =>
  import('./Ruiva3DStage').then((m) => ({ default: m.Ruiva3DStage }))
);
const VerticalTestV3Stage = React.lazy(() =>
  import('./VerticalTestV3Stage').then((m) => ({ default: m.VerticalTestV3Stage }))
);
const EngineZeroBuilderStage = React.lazy(() =>
  import('./EngineZeroBuilderStage').then((m) => ({ default: m.EngineZeroBuilderStage }))
);
const GenshinHollowFront3DViewport = React.lazy(() =>
  import('./GenshinHollowFront3DViewport').then((m) => ({ default: m.GenshinHollowFront3DViewport }))
);
const MayaFrontPaintGPUStage = React.lazy(() =>
  import('./MayaFrontPaintGPUStage').then((m) => ({ default: m.MayaFrontPaintGPUStage }))
);
const SoraAnimeV1Stage = React.lazy(() =>
  import('./SoraAnimeV1Stage').then((m) => ({ default: m.SoraAnimeV1Stage }))
);
const SoraPintura3DStage = React.lazy(() =>
  import('./SoraPintura3DStage').then((m) => ({ default: m.SoraPintura3DStage }))
);
const SoraPintura3DV11Stage = React.lazy(() =>
  import('./SoraPintura3DV11Stage').then((m) => ({ default: m.SoraPintura3DV11Stage }))
);
const SoraPintura3DV12Stage = React.lazy(() =>
  import('./SoraPintura3DV12Stage').then((m) => ({ default: m.SoraPintura3DV12Stage }))
);
const SoraPintura3DV2Stage = React.lazy(() =>
  import('./SoraPintura3DV2Stage').then((m) => ({ default: m.SoraPintura3DV2Stage }))
);
const SoraPintura3DV3Stage = React.lazy(() =>
  import('./SoraPintura3DV3Stage').then((m) => ({ default: m.SoraPintura3DV3Stage }))
);
const SoraPintura3DV13Stage = React.lazy(() =>
  import('./SoraPintura3DV13Stage').then((m) => ({ default: m.SoraPintura3DV13Stage }))
);
const IndigoV2Stage = React.lazy(() =>
  import('./IndigoV2Stage').then((m) => ({ default: m.IndigoV2Stage }))
);

const DEFAULT_GENSHIN_2D_LAYERS_INIT: Record<Genshin2DLayerId, boolean> = {
  bgShadow: true,
  backHair: true,
  bodySkin: true,
  shorts: true,
  cropTop: true,
  headFace: true,
  eyes: true,
  frontHair: true,
};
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
  onOpenProceduralCatalog?: (domain: 'Pintura' | 'SDF' | 'Importados') => void;
  launchConfig?: AnimeOriginal2DLaunchConfig | null;
  onCharacterVariantChange?: (variant: GenshinCharacterVariant) => void;
}

interface StageTabMeta {
  id: EngineStageId;
  label: string;
  short: string;
  engineTag: 'Pintura' | 'SDF' | 'Importados';
  inQuickTop3: boolean;
  legacyNote: string;
}

const STAGE_TABS: StageTabMeta[] = [
  {
    id: 'morphoSprayV2',
    label: 'MorphoSpray V2 (Humana 2 Folhas + Gato 4 Vistas)',
    short: 'MorphoSpray V2',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'PipelineMorphoSpray V2 · Mesmo motor genérico 3D para Humana (Folha 1 Manequim + Folha 2 Completa) e Gato Rajado (4 Vistas), Grafo Medial + Gaiola Poliédrica + Spray Tri-Planar + Pesos Geodésicos + DQS',
  },
  // Versões ativas na Engine de Pintura Procedural (Sora v1.3 Gaiola Dual-Pose + Sora v3 + Sora v2 + Índigo v2 + v1.2/v1.1/v1.0)
  {
    id: 'soraPintura3dV13',
    label: 'Sora v1.3 (Gaiola Dual-Pose 0° × Perfil 90° Careca)',
    short: 'Sora v1.3',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Sora v1.3 · Gaiola Multi-Planos + Remesh PN-Hermite medida 1:1 no Painel 1 (0°) e Painel 2 (Perfil 90°), sem roupa/cabelo',
  },
  {
    id: 'soraPintura3dV3',
    label: 'Sora v3 (Frontal 0° × Perfil 90° + Recorte Simples)',
    short: 'Sora v3',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Sora v3 · Teste direto Frontal 0° × Perfil Vertical 90° (Painéis 1 e 2) + recorte simples pintado do Painel 3 (sem mexer na Sora v2)',
  },
  {
    id: 'soraPintura3dV2',
    label: 'Sora v2 (Do Zero · Spray Aéreo + DoG + Depth 3D)',
    short: 'Sora v2',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Sora v2 construída 100% do zero · Cabeça 3D verdadeira, olhos côncavos, boca 3D, corpo 360°, 10 dedos, pés no chão Y=0 + Spray Aéreo + DoG + Depth 3D',
  },
  {
    id: 'indigoV2',
    label: 'Índigo v2 (Base Índigo + Spray Aéreo + DoG + Depth 3D)',
    short: 'Índigo v2',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Índigo v2 · Base Índigo 360° salva com Spray Aéreo à Distância, DoG 3D e Depth 3D',
  },
  {
    id: 'soraPintura3dV12',
    label: 'Sora v1.2 (Mantida p/ Comparar)',
    short: 'Sora v1.2',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Sora v1.2 Mantida p/ Comparar · Triangulação com superfície paramétrica prévia',
  },
  {
    id: 'soraPintura3dV11',
    label: 'Sora v1.1 (True 3D Multi-Planos · Gaiola Uniforme)',
    short: 'Sora v1.1',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Sora v1.1 · Escultura True 3D Multi-Planos + Remesh Uniforme (Zero Monster Mash)',
  },
  {
    id: 'soraPintura3d',
    label: 'Sora v1.0 (Comparação Domo + PBR Suave)',
    short: 'Sora v1.0',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Sora v1.0 Mantida p/ Comparar · 6 Recortes + Cabeça HD 3.4× + DoG + Depth',
  },
  {
    id: 'ruiva3d',
    label: 'Ruiva 3D (Teste Imagem 3D · 3 Poses)',
    short: 'Ruiva 3D',
    engineTag: 'Pintura',
    inQuickTop3: true,
    legacyNote: 'Ruiva 3D · Construção independente guiada pela folha teste com 3 poses (Pose 3 de referência ruiva, sem coroa)',
  },
  {
    id: 'eliana3dTeste',
    label: 'Princesa Eliana 3D (1376×1824)',
    short: 'Princesa Eliana',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Princesa Eliana · Pintura 3D Vertical com Coroa Real Dourada e Rubi',
  },
  {
    id: 'verticalTest',
    label: 'Elisa (3:4)',
    short: 'Elisa',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Legacy ≤ V2 · Pintura 3D Folha Vertical 4 Vistas',
  },
  {
    id: 'basketball',
    label: 'Lebrom V3',
    short: 'Lebrom',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Legacy ≤ V2 · Pintura 3D Folha Dupla (0° + 3/4)',
  },
  // Última da Engine SDF 3D
  {
    id: 'sora',
    label: 'Sora Anime (1ª Criação SDF)',
    short: 'Sora (SDF)',
    engineTag: 'SDF',
    inQuickTop3: true,
    legacyNote: 'Legacy V1 Base · SDF Contínuo 3D + QEM Aprovada',
  },
  // Importados
  {
    id: 'engine0',
    label: 'Importados',
    short: 'Importados',
    engineTag: 'Importados',
    inQuickTop3: true,
    legacyNote: 'Visualizador & Importador (.GLB / .GLTF / .OBJ / .JSON)',
  },
  // Gaveta Legacy (anteriores da Pintura Procedural <= Procedural V2)
  {
    id: 'indigo',
    label: 'Índigo 360°',
    short: 'Índigo',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Legacy V1 Matriz · Pintura 3D de 3 Vistas em Pose V',
  },
  {
    id: 'maya',
    label: 'Maya V1',
    short: 'Maya',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Legacy V1 · Pintura Guache + Delaunay Borda Travada',
  },
  {
    id: 'eliana',
    label: 'Eliana Princesa V3',
    short: 'Eliana V3',
    engineTag: 'Pintura',
    inQuickTop3: false,
    legacyNote: 'Legacy ≤ V2 · Pintura 3D Master Datasheet',
  },
];

const STYLE_MODES: Array<{ id: UnifiedStyleMode; label: string }> = [
  { id: 'pintado', label: 'Pintado' },
  { id: 'argila', label: 'Argila' },
  { id: 'zonas', label: 'Zonas' },
  { id: 'normal', label: 'Normal' },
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
  const [activeStage, setActiveStage] = useState<EngineStageId>('morphoSprayV2');
  const [activeStep, setActiveStep] = useState<EngineWorkflowStep>('construcao');
  const [darkBg, setDarkBg] = useState(false);
  const [styleMode, setStyleMode] = useState<UnifiedStyleMode>('pintado');
  const [lighting, setLighting] = useState<UnifiedLightingState>(DEFAULT_UNIFIED_LIGHTING);
  const [rig, setRig] = useState<UnifiedRigState>(DEFAULT_UNIFIED_RIG);

  // Ruiva 3D (1920×1280) — Personagem Independente 100% do Zero (Pose 3 Ref Oficial, Pose 1 Frente V, Pose 2 Perfil)
  const [ruivaTracingPanel, setRuivaTracingPanel] = useState<Ruiva3DTracingPanel>('pose3_ref');

  // Sora Pintura 3D (6 Vistas Combinadas: 3 Corpo + 3 Cabeça HD 3.42x + DoG + Depth + Landmarker + 80 Ossos)
  const [soraP3dSubMode, setSoraP3dSubMode] = useState<SoraP3DSubMode>('none');
  const [soraP3dShowDoGInk, setSoraP3dShowDoGInk] = useState(true);
  const [soraP3dLandmarkFilter, setSoraP3dLandmarkFilter] = useState<SoraP3DLandmarkFilter>('off');
  const [soraP3dTracingMode, setSoraP3dTracingMode] = useState<'behind' | 'overlay' | 'off'>('off');
  const [soraP3dTracingSheet, setSoraP3dTracingSheet] =
    useState<SoraP3DTracingSheetId>('cropBodyDressed');
  const [soraP3dTracingOpacity, setSoraP3dTracingOpacity] = useState(0.54);
  const [soraP3dShowRefModal, setSoraP3dShowRefModal] = useState(false);
  const [soraP3dLandmarkData, setSoraP3dLandmarkData] = useState<{
    landmarks: unknown[];
    counts: Record<'headHD' | 'bodyPoseA' | 'outfit', number>;
  }>({ landmarks: [], counts: { headHD: 0, bodyPoseA: 0, outfit: 0 } });
  const [soraP3dPalette, setSoraP3dPalette] = useState({
    hairBase: '#4e4775',
    hairHighlightLavender: '#b9aee8',
    irisGoldBright: '#f6cf58',
    skinBase: '#f7d4be',
    tankTopBase: '#3559ad',
    shortsBase: '#3b4f68',
  });

  // Teste Vertical 3:4 (896x1200) — 254+ Landmarks (120+ Close Rosto) + Papel Vegetal 4 Paineis
  const [vertLandmarkFilter, setVertLandmarkFilter] = useState<VerticalTestLandmarkFilter>('all');
  const [vertTracingMode, setVertTracingMode] = useState<'behind' | 'overlay' | 'off'>('behind');
  const [vertTracingPanel, setVertTracingPanel] = useState<VerticalTestTracingPanel>('pose1_front');
  const [vertTracingOpacity, setVertTracingOpacity] = useState(0.52);
  const [vertPixelArt, setVertPixelArt] = useState(false);
  const [vertPixelRes, setVertPixelRes] = useState(144);
  const [vertShowRef, setVertShowRef] = useState(true);
  const [vertLmCounts, setVertLmCounts] = useState({
    faceZoom: 0,
    pose1: 0,
    pose2: 0,
    pose3: 0,
  });
  const [vertPalette, setVertPalette] = useState({
    hairBase: '#d8dee9',
    irisBright: '#36c792',
    topWhiteLit: '#f8fafc',
    skirtBase: '#1f4e5f',
    goldLit: '#eab308',
    bootBase: '#3b2d26',
  });

  // Eliana Master Datasheet (1376x768) — SOMENTE POSE 1: 400 Pontos Landmarker (150 Rosto + 250 Corpo) + Wireframe Rosto ON + Contorno a Lápis Corrigido
  const [elianaLandmarkFilter, setElianaLandmarkFilter] = useState<ElianaLandmarkFilter>('all');
  const [elianaTracingMode, setElianaTracingMode] = useState<'behind' | 'overlay' | 'off'>('behind');
  const [elianaTracingPanel, setElianaTracingPanel] = useState<ElianaTracingPanel>('pose1_front');
  const [elianaTracingOpacity, setElianaTracingOpacity] = useState(0.64);
  const [elianaPixelArt, setElianaPixelArt] = useState(false);
  const [elianaPixelRes, setElianaPixelRes] = useState(144);
  const [elianaShowRef, setElianaShowRef] = useState(true);
  const [elianaLandmarkerData, setElianaLandmarkerData] = useState({
    totalCount: 0,
    counts: { faceDense: 0, pose1: 0, sideProfile: 0, royalStyle: 0 },
  });
  const elianaLmCounts = elianaLandmarkerData.counts;
  const [elianaRoyalSwatches, setElianaRoyalSwatches] = useState<
    Array<{ id: string; label: string; hex: string }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    if (
      activeStage === 'soraPintura3d' ||
      activeStage === 'soraPintura3dV11' ||
      activeStage === 'soraPintura3dV12' ||
      activeStage === 'soraPintura3dV13' ||
      activeStage === 'soraPintura3dV2' ||
      activeStage === 'soraPintura3dV3' ||
      activeStage === 'indigoV2'
    ) {
      void import('../engine/soraPintura3DLandmarker').then((m) => {
        if (cancelled) return;
        const data = m.buildSoraPintura3DLandmarks();
        setSoraP3dLandmarkData({ landmarks: data.landmarks, counts: data.counts });
        setSoraP3dPalette({
          hairBase: m.SORA_P3D_PALETTE.hairBase,
          hairHighlightLavender: m.SORA_P3D_PALETTE.hairHighlightLavender,
          irisGoldBright: m.SORA_P3D_PALETTE.irisGoldBright,
          skinBase: m.SORA_P3D_PALETTE.skinBase,
          tankTopBase: m.SORA_P3D_PALETTE.tankTopBase,
          shortsBase: m.SORA_P3D_PALETTE.shortsBase,
        });
      });
    } else if (activeStage === 'verticalTest') {
      void import('../engine/verticalTestV3Landmarker').then((m) => {
        if (cancelled) return;
        setVertLmCounts(m.buildVerticalTestV3LandmarkerData().counts);
        setVertPalette({
          hairBase: m.VERTICAL_TEST_PALETTE.hairBase,
          irisBright: m.VERTICAL_TEST_PALETTE.irisBright,
          topWhiteLit: m.VERTICAL_TEST_PALETTE.topWhiteLit,
          skirtBase: m.VERTICAL_TEST_PALETTE.skirtBase,
          goldLit: m.VERTICAL_TEST_PALETTE.goldLit,
          bootBase: m.VERTICAL_TEST_PALETTE.bootBase,
        });
      });
    } else if (activeStage === 'eliana') {
      void import('../engine/elianaV3Landmarker').then((m) => {
        if (cancelled) return;
        const data = m.buildElianaV3LandmarkerData();
        setElianaLandmarkerData({ totalCount: data.totalCount, counts: data.counts });
        setElianaRoyalSwatches([...m.ELIANA_ROYAL_STYLE_SWATCHES]);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [activeStage]);

  // Ruiva 3D (1920×1280) — Modelo 3D 360° Procedural + Imagem de Teste 3D (3 Poses: Frente V, Perfil 90° e Pose 3 Referência Ruiva)
  const [eliana3dLandmarkFilter, setEliana3dLandmarkFilter] = useState<Eliana3DTesteLandmarkFilter>('all');
  const [eliana3dTracingMode, setEliana3dTracingMode] = useState<'behind' | 'overlay' | 'off'>('behind');
  const [eliana3dTracingPanel, setEliana3dTracingPanel] = useState<Eliana3DTesteTracingPanel>('pose3_ref');
  const [eliana3dTracingOpacity, setEliana3dTracingOpacity] = useState(0.54);
  const [eliana3dPixelArt, setEliana3dPixelArt] = useState(false);
  const [eliana3dPixelRes, setEliana3dPixelRes] = useState(144);
  const [eliana3dShowRef, setEliana3dShowRef] = useState(true);

  // Shared visibility & dock state
  const [showHair, setShowHair] = useState(true);
  const [showOutfit, setShowOutfit] = useState(true);
  const [hairBustOnly, setHairBustOnly] = useState(false);
  const [showWireframe, setShowWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [activeAngle, setActiveAngle] = useState<UnifiedCameraAngle>('front');
  const [activeFocus, setActiveFocus] = useState<UnifiedFocusId>('full');
  const [showInspector, setShowInspector] = useState(true);
  const [legacyDrawerOpen, setLegacyDrawerOpen] = useState(false);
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
    DEFAULT_GENSHIN_2D_LAYERS_INIT
  );

  // Importados state
  const [e0BasePreset, setE0BasePreset] = useState<EngineZeroBasePreset>('base1650');
  const [e0ImportedInfo, setE0ImportedInfo] = useState<ImportedAssetInfo | null>(null);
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

  // Apply expression preset uniformly across all characters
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
        setStatusNote('Abra a aba Importados para importar a malha ou objeto.');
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

  const closeSoraP3dRefModal = useCallback(() => setSoraP3dShowRefModal(false), []);
  const toggleRefCrop = useCallback(() => setRefCropFront((v) => !v), []);
  const closeRef = useCallback(() => setShowRef(false), []);
  const closeComparisonModal = useCallback(() => setShowComparisonModal(false), []);
  const closeVertRefCard = useCallback(() => setVertShowRef(false), []);
  const closeElianaRefCard = useCallback(() => setElianaShowRef(false), []);
  const closeEliana3dRefCard = useCallback(() => setEliana3dShowRef(false), []);
  const handleIndigoStatsReady = useCallback(
    (s: { triangles: number }) => setTriangleCount(s.triangles),
    []
  );

  // Build visible layers for Índigo respecting unified showHair / showOutfit toggles
  const indigoEffectiveLayers = useMemo<Record<Genshin2DLayerId, boolean>>(
    () => ({
      ...indigoVisibleLayers,
      backHair: showHair,
      frontHair: showHair,
      cropTop: showOutfit,
      shorts: showOutfit,
    }),
    [indigoVisibleLayers, showHair, showOutfit]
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

  // Strict engine domain isolation: Pintura NEVER shows SDF or Importados tabs/drawer items
  const activeDomain: 'Pintura' | 'SDF' | 'Importados' =
    activeStage === 'sora' ? 'SDF' : activeStage === 'engine0' ? 'Importados' : 'Pintura';
  const domainQuickTabs = STAGE_TABS.filter(
    (t) => t.engineTag === activeDomain && t.inQuickTop3
  );
  const domainLegacyTabs = STAGE_TABS.filter(
    (t) => t.engineTag === activeDomain && !t.inQuickTop3
  );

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
      {/* Hidden file input for Importados (.GLB / .GLTF / .OBJ / .JSON) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.obj,.json"
        className="hidden"
        onChange={handleEngine0ImportFile}
      />

      {/* ═══════════════════════════════════════════════════════════════════
          SINGLE ACTIVE 3D VIEWPORT (only 1 WebGL context alive at a time)
         ═══════════════════════════════════════════════════════════════════ */}
      <div className="absolute inset-0 w-full h-full">
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center text-xs font-medium text-slate-400">
              Carregando palco 3D...
            </div>
          }
        >
        {activeStage === 'morphoSprayV2' && (
          <MorphoSprayV2Stage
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

        {activeStage === 'soraPintura3dV13' && (
          <SoraPintura3DV13Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'soraPintura3dV3' && (
          <SoraPintura3DV3Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'soraPintura3dV2' && (
          <SoraPintura3DV2Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'indigoV2' && (
          <IndigoV2Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'soraPintura3dV12' && (
          <SoraPintura3DV12Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'soraPintura3dV11' && (
          <SoraPintura3DV11Stage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'soraPintura3d' && (
          <SoraPintura3DStage
            darkBg={darkBg}
            styleMode={styleMode}
            subMode={soraP3dSubMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            showDoGInk3D={soraP3dShowDoGInk}
            autoRotate={autoRotate}
            landmarkFilter={soraP3dLandmarkFilter}
            tracingMode={soraP3dTracingMode}
            tracingOpacity={soraP3dTracingOpacity}
            tracingSheet={soraP3dTracingSheet}
            showRefModal={soraP3dShowRefModal}
            onCloseRefModal={closeSoraP3dRefModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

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
            onToggleRefCrop={toggleRefCrop}
            onCloseRef={closeRef}
            tracingMode={tracingMode}
            tracingOpacity={tracingOpacity}
            tracingPanel={tracingPanel}
            showComparisonModal={showComparisonModal}
            onCloseComparisonModal={closeComparisonModal}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'verticalTest' && (
          <VerticalTestV3Stage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            landmarkFilter={vertLandmarkFilter}
            tracingMode={vertTracingMode}
            tracingOpacity={vertTracingOpacity}
            tracingPanel={vertTracingPanel}
            pixelArtMode={vertPixelArt}
            pixelResHeight={vertPixelRes}
            showRefCard={vertShowRef}
            onCloseRefCard={closeVertRefCard}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'eliana' && (
          <ElianaAnime3DStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            landmarkFilter={elianaLandmarkFilter}
            tracingMode={elianaTracingMode}
            tracingOpacity={elianaTracingOpacity}
            tracingPanel={elianaTracingPanel}
            pixelArtMode={elianaPixelArt}
            pixelResHeight={elianaPixelRes}
            showRefCard={elianaShowRef}
            onCloseRefCard={closeElianaRefCard}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'ruiva3d' && (
          <Ruiva3DStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            tracingPanel={ruivaTracingPanel}
            onTriangleCountChange={setTriangleCount}
            stageRef={unifiedStageRef}
          />
        )}

        {activeStage === 'eliana3dTeste' && (
          <Eliana3DTesteStage
            darkBg={darkBg}
            styleMode={styleMode}
            lighting={lighting}
            rig={rig}
            showHair={showHair}
            showOutfit={showOutfit}
            showWireframe={showWireframe}
            autoRotate={autoRotate}
            landmarkFilter={eliana3dLandmarkFilter}
            tracingMode={eliana3dTracingMode}
            tracingOpacity={eliana3dTracingOpacity}
            tracingPanel={eliana3dTracingPanel}
            pixelArtMode={eliana3dPixelArt}
            pixelResHeight={eliana3dPixelRes}
            showRefCard={eliana3dShowRef}
            onCloseRefCard={closeEliana3dRefCard}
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
            onStatsReady={handleIndigoStatsReady}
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
            onImportedAssetChange={setE0ImportedInfo}
            stageRef={engineZeroRef}
          />
        )}
        </Suspense>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          UNIFIED TOP BAR (Stage Selector · Sequential Stepper · Style · Showroom)
         ═══════════════════════════════════════════════════════════════════ */}
      <header className="fixed top-3 left-3 right-3 z-30 pointer-events-none flex items-center justify-between gap-2">
        <div
          className={`pointer-events-auto w-full flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border shadow-sm ${surfaceCls}`}
        >
          {/* Left: Strictly Isolated Active Engine Characters (Max 3 Quick + Engine-Only Gaveta) */}
          <div className="flex items-center gap-1 flex-wrap">
            <span
              className={`px-2 py-0.5 text-[10.5px] font-extrabold tracking-tight ${
                activeDomain === 'SDF'
                  ? 'text-sky-600 dark:text-sky-400'
                  : activeDomain === 'Importados'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {activeDomain === 'Pintura'
                ? 'Pintura 3D'
                : activeDomain === 'SDF'
                ? 'Engine SDF 3D'
                : 'Importados'}
            </span>
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
              {domainQuickTabs.map((tab) => {
                const active = activeStage === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setLegacyDrawerOpen(false);
                      handleSelectStage(tab.id);
                    }}
                    title={`${tab.label} (${tab.legacyNote})`}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? tab.id === 'engine0'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : tab.id === 'sora'
                          ? 'bg-sky-600 text-white shadow-xs'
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

              {/* Gaveta Legacy exclusiva da engine ativa */}
              {domainLegacyTabs.length > 0 &&
                (() => {
                  const activeLegacy = domainLegacyTabs.find((t) => t.id === activeStage);
                  return (
                    <button
                      type="button"
                      onClick={() => setLegacyDrawerOpen((v) => !v)}
                      title={`Abrir Gaveta Legacy de ${activeDomain} (≤ Procedural V2)`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        activeLegacy
                          ? 'bg-amber-500 text-white shadow-xs'
                          : legacyDrawerOpen
                          ? 'bg-slate-700 text-white shadow-xs'
                          : darkBg
                          ? 'text-slate-300 hover:bg-slate-700/70'
                          : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      <Archive className="w-3 h-3" />
                      <span>
                        {activeLegacy
                          ? `Gaveta · ${activeLegacy.short}`
                          : `Gaveta (${domainLegacyTabs.length})`}
                      </span>
                    </button>
                  );
                })()}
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
                  label: activeStage === 'engine0' ? 'Importados' : 'Construção',
                },
                { id: 'expressoes_poses' as const, num: '2', label: 'Rig & Fala' },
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
                onClick={() => onOpenProceduralCatalog(activeDomain)}
                title={`Abrir catálogo exclusivo de ${activeDomain}`}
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

      {/* Gaveta Lateral Legacy exclusiva da engine ativa (Personagens anteriores <= Procedural V2) */}
      {legacyDrawerOpen && domainLegacyTabs.length > 0 && (
        <aside
          className={`fixed top-16 left-3 z-35 w-[276px] max-h-[calc(100vh-146px)] overflow-y-auto rounded-xl border shadow-xl p-3 space-y-2.5 ${surfaceCls}`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-500/15">
            <div className="flex items-center gap-1.5">
              <Archive className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <h2 className="text-xs font-bold leading-tight">
                  Gaveta Legacy · {activeDomain} (≤ V2)
                </h2>
                <p className={`text-[10px] ${mutedTextCls}`}>
                  Personagens anteriores desta engine
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLegacyDrawerOpen(false)}
              className={`p-1 rounded-md cursor-pointer ${mutedTextCls} hover:bg-slate-500/15`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            {domainLegacyTabs.map((item) => {
              const active = activeStage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    handleSelectStage(item.id);
                    setLegacyDrawerOpen(false);
                  }}
                  className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-white border-amber-400'
                      : subtleBtnCls
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span>{item.label}</span>
                    <span className="text-[9.5px] font-mono opacity-80">{item.engineTag}</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 leading-snug ${
                      active ? 'text-white/90' : mutedTextCls
                    }`}
                  >
                    {item.legacyNote}
                  </div>
                </button>
              );
            })}
          </div>

          {onOpenProceduralCatalog && (
            <button
              type="button"
              onClick={() => {
                setLegacyDrawerOpen(false);
                onOpenProceduralCatalog(activeDomain);
              }}
              className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Ver Catálogo de {activeDomain} (Legacy ≤ V2)</span>
            </button>
          )}
        </aside>
      )}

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
                    ? '1. Importados'
                    : '1. Construção & Inspeção 3D'
                  : activeStep === 'expressoes_poses'
                  ? '2. Rig Universal (Andar · Falar · Braços)'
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

              {/* IMPORTADOS SECTION */}
              {activeStage === 'engine0' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  {/* Import Mesh / Character / Object (.GLB / .GLTF / .OBJ / .JSON) */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Importar Malha, Personagem ou Objeto
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importar .GLB / .GLTF / .OBJ / .JSON</span>
                    </button>
                    <p className={`text-[10px] leading-snug ${mutedTextCls}`}>
                      Arraste e solte qualquer modelo 3D direto na tela ou escolha um arquivo acima.
                    </p>
                  </div>

                  {/* Active Imported File Info */}
                  {e0ImportedInfo && (
                    <div
                      className={`p-2 rounded-lg border space-y-1.5 ${
                        darkBg
                          ? 'bg-emerald-950/35 border-emerald-500/35'
                          : 'bg-emerald-50 border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 truncate">
                          {e0ImportedInfo.name}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                          {e0ImportedInfo.fileExt || '3D'}
                        </span>
                      </div>
                      <div className={`text-[10px] font-mono ${mutedTextCls}`}>
                        {e0ImportedInfo.vertexCount.toLocaleString('pt-BR')}v ·{' '}
                        {e0ImportedInfo.faceCount.toLocaleString('pt-BR')} faces
                        {e0ImportedInfo.hasTextures ? ' · Texturizado' : ' · Malha 3D'}
                      </div>
                      <button
                        type="button"
                        onClick={() => void engineZeroRef.current?.resetToBasePreset()}
                        className={`w-full py-1 rounded-md border text-[10px] font-bold cursor-pointer ${subtleBtnCls}`}
                      >
                        Remover Importado
                      </button>
                    </div>
                  )}

                  {/* Reference Base Presets */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Bases de Referência
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {ENGINE0_BASE_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (e0BasePreset === p.id && e0ImportedInfo) {
                              void engineZeroRef.current?.resetToBasePreset();
                            } else {
                              setE0BasePreset(p.id);
                            }
                          }}
                          className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                            !e0ImportedInfo && e0BasePreset === p.id
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : subtleBtnCls
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Base-only Isolation & Morphs (hidden when inspecting an external imported asset) */}
                  {!e0ImportedInfo?.isExternalObject && (
                    <>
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
                            Feições Faciais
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
                          Anatomia Corporal (Base)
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
                    </>
                  )}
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

              {/* TESTE VERTICAL 3:4 (896x1200) — CLOSE ROSTO + 254+ LANDMARKS + PAPEL VEGETAL 4 PAINEIS */}
              {activeStage === 'verticalTest' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                        Landmarker Elisa V3 (896×1200)
                      </span>
                      <span className={`text-[10px] font-mono ${mutedTextCls}`}>
                        {vertLandmarkFilter === 'off'
                          ? '0 pts'
                          : vertLandmarkFilter === 'all'
                            ? `${
                                vertLmCounts.faceZoom +
                                vertLmCounts.pose1 +
                                vertLmCounts.pose2 +
                                vertLmCounts.pose3
                              } pts`
                            : `${vertLmCounts[vertLandmarkFilter]} pts`}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'faceZoom' as const, label: `Rosto (${vertLmCounts.faceZoom})` },
                          { id: 'pose1' as const, label: `Frente (${vertLmCounts.pose1})` },
                          { id: 'pose2' as const, label: `Perfil (${vertLmCounts.pose2})` },
                          { id: 'pose3' as const, label: `Costas (${vertLmCounts.pose3})` },
                          { id: 'all' as const, label: 'Todos (254)' },
                          { id: 'off' as const, label: 'Ocultar' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setVertLandmarkFilter(opt.id);
                            if (opt.id === 'faceZoom') {
                              setVertTracingPanel('face_zoom');
                              handleSelectAngle('front');
                              handleSelectFocus('face');
                            } else if (opt.id === 'pose1') {
                              setVertTracingPanel('pose1_front');
                              handleSelectAngle('front');
                              handleSelectFocus('full');
                            } else if (opt.id === 'pose2') {
                              setVertTracingPanel('pose2_side');
                              handleSelectAngle('profile');
                              handleSelectFocus('full');
                            } else if (opt.id === 'pose3') {
                              setVertTracingPanel('pose3_back');
                              handleSelectAngle('back');
                              handleSelectFocus('full');
                            } else if (opt.id === 'all') {
                              handleSelectFocus('full');
                            }
                          }}
                          className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                            vertLandmarkFilter === opt.id
                              ? opt.id === 'faceZoom'
                                ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                                : 'bg-sky-600 text-white border-sky-500 shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Papel Vegetal 1:1 nos 4 Paineis (Frente / Close Rosto / Perfil / Costas) */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Papel Vegetal 1:1 (4 Vistas)</span>
                      <div className="flex gap-1">
                        {(['behind', 'overlay', 'off'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setVertTracingMode(m)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              vertTracingMode === m
                                ? 'bg-amber-500 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {m === 'behind' ? 'Atrás' : m === 'overlay' ? 'Sobre' : 'Off'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {vertTracingMode !== 'off' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'pose1_front' as const, label: 'Frente 0°', ang: 'front' as const, foc: 'full' as const },
                              { id: 'face_zoom' as const, label: 'Close Rosto', ang: 'front' as const, foc: 'face' as const },
                              { id: 'pose2_side' as const, label: 'Perfil 90°', ang: 'profile' as const, foc: 'full' as const },
                              { id: 'pose3_back' as const, label: 'Costas 180°', ang: 'back' as const, foc: 'full' as const },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setVertTracingPanel(p.id);
                                handleSelectAngle(p.ang);
                                handleSelectFocus(p.foc);
                              }}
                              className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                                vertTracingPanel === p.id
                                  ? 'bg-sky-600 text-white border-sky-500'
                                  : subtleBtnCls
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={vertTracingOpacity}
                          onChange={(e) => setVertTracingOpacity(Number(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setVertShowRef((v) => !v)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        vertShowRef
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{vertShowRef ? 'Folha Elisa 3:4 Visível' : 'Mostrar Folha Elisa'}</span>
                    </button>
                  </div>

                  {/* Paleta Oficial Extraida da Folha Vertical */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Cores Capturadas da Elisa (3:4)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {[
                        { label: 'Cabelo Prata', hex: vertPalette.hairBase },
                        { label: 'Olho Esmeralda', hex: vertPalette.irisBright },
                        { label: 'Top Branco', hex: vertPalette.topWhiteLit },
                        { label: 'Saia Petróleo', hex: vertPalette.skirtBase },
                        { label: 'Friso Ouro', hex: vertPalette.goldLit },
                        { label: 'Botas Couro', hex: vertPalette.bootBase },
                      ].map((sw) => (
                        <div
                          key={sw.label}
                          title={`${sw.label} (${sw.hex})`}
                          className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[10px] font-semibold ${
                            darkBg
                              ? 'bg-slate-900/70 border-slate-700/70 text-slate-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-black/25"
                            style={{ backgroundColor: sw.hex }}
                          />
                          <span className="truncate">{sw.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Renderizacao: Anime V3 vs 16-bit Pixel Art */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Renderização (Anime V3 ↔ 16-bit)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setVertPixelArt(false)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          !vertPixelArt
                            ? 'bg-sky-600 text-white border-sky-500'
                            : subtleBtnCls
                        }`}
                      >
                        Anime V3
                      </button>
                      <button
                        type="button"
                        onClick={() => setVertPixelArt(true)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          vertPixelArt
                            ? 'bg-violet-600 text-white border-violet-500'
                            : subtleBtnCls
                        }`}
                      >
                        16-bit Pixel
                      </button>
                    </div>
                    {vertPixelArt && (
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-medium">
                          <span>Resolução 16-bit</span>
                          <span className="font-mono">{vertPixelRes}px</span>
                        </div>
                        <input
                          type="range"
                          min={80}
                          max={220}
                          step={8}
                          value={vertPixelRes}
                          onChange={(e) => setVertPixelRes(Number(e.target.value))}
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* SORA PINTURA 3D & ÍNDIGO V2 (Sora v1.3 Gaiola Dual-Pose ↔ Sora v3 ↔ Sora v2 ↔ Índigo v2 ↔ v1.2 ↔ v1.1 ↔ v1.0) */}
              {(activeStage === 'morphoSprayV2' ||
                activeStage === 'soraPintura3dV13' ||
                activeStage === 'soraPintura3dV3' ||
                activeStage === 'soraPintura3dV2' ||
                activeStage === 'indigoV2' ||
                activeStage === 'soraPintura3dV12' ||
                activeStage === 'soraPintura3dV11' ||
                activeStage === 'soraPintura3d' ||
                activeStage === 'ruiva3d' ||
                activeStage === 'eliana3dTeste') && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  {/* 0. Comparador Direto: MorphoSpray V2 vs Ruiva 3D vs Sora v1.3 vs Sora v3 vs Sora v2 vs Índigo v2 */}
                  <div className="space-y-1.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Comparar Versões (MorphoSpray V2 ↔ Ruiva 3D ↔ Sora v1.3 ↔ v3 ↔ v2)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setActiveStage('morphoSprayV2')}
                        className={`col-span-2 py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'morphoSprayV2'
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        MorphoSpray V2 (Humana 2 Folhas + Gato 4 Vistas)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('ruiva3d')}
                        className={`col-span-2 py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'ruiva3d'
                            ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        Ruiva 3D (Teste Imagem 3D · Pose 3 Ref)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3dV13')}
                        className={`col-span-2 py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3dV13'
                            ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        Sora v1.3 (Gaiola Dual-Pose Careca)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3dV3')}
                        className={`col-span-2 py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3dV3'
                            ? 'bg-cyan-600 text-white border-cyan-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        Sora v3 (Frontal×Perfil + Recorte)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3dV2')}
                        className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3dV2'
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        Sora v2 (Do Zero)
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('indigoV2')}
                        className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'indigoV2'
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        Índigo v2
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3dV12')}
                        className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3dV12'
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        v1.2 Anterior
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3dV11')}
                        className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3dV11'
                            ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        v1.1 Gaiola
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStage('soraPintura3d')}
                        className={`col-span-2 py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                          activeStage === 'soraPintura3d'
                            ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                            : subtleBtnCls
                        }`}
                      >
                        v1.0 Balão
                      </button>
                    </div>
                  </div>

                  {/* 1. Combinador Visual: Pintura Real vs Traço DoG vs Mapa Depth 3D */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Captura Combinada (Spray + DoG + Depth)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'none' as const, label: 'Pintura Real' },
                          { id: 'dog' as const, label: 'Traço DoG' },
                          { id: 'depth' as const, label: 'Depth 3D' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSoraP3dSubMode(m.id)}
                          className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                            soraP3dSubMode === m.id
                              ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSoraP3dShowDoGInk((v) => !v)}
                      className={`w-full py-1.5 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                        soraP3dShowDoGInk
                          ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                          : subtleBtnCls
                      }`}
                    >
                      {soraP3dShowDoGInk
                        ? 'Contornos DoG 3D Skinned: Ativos'
                        : 'Contornos DoG 3D Skinned: Ocultos'}
                    </button>
                  </div>

                  {/* 2. Landmarker Dual-Sheet (Cabeça HD + Corpo A-Pose + Outfit) */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                        Landmarker Dual-Sheet (6 Vistas)
                      </span>
                      <span className={`text-[10px] font-mono ${mutedTextCls}`}>
                        {soraP3dLandmarkFilter === 'off'
                          ? '0 pts'
                          : soraP3dLandmarkFilter === 'all'
                            ? `${soraP3dLandmarkData.landmarks.length} pts`
                            : `${soraP3dLandmarkData.counts[soraP3dLandmarkFilter]} pts`}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'all' as const, label: `Todos (${soraP3dLandmarkData.landmarks.length})` },
                          { id: 'headHD' as const, label: 'Cabeça HD' },
                          { id: 'bodyPoseA' as const, label: 'Corpo A-Pose' },
                          { id: 'outfit' as const, label: 'Regata/Shorts' },
                          { id: 'off' as const, label: 'Ocultar' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSoraP3dLandmarkFilter(opt.id);
                            if (opt.id === 'headHD') {
                              handleSelectAngle('front');
                              handleSelectFocus('face');
                            } else if (opt.id === 'bodyPoseA' || opt.id === 'outfit' || opt.id === 'all') {
                              handleSelectAngle('front');
                              handleSelectFocus('full');
                            }
                          }}
                          className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                            soraP3dLandmarkFilter === opt.id
                              ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Papel Vegetal 6 Vistas Recortadas + Mapas DoG/Depth/HSV */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Papel Vegetal (6 Recortes)</span>
                      <div className="flex gap-1">
                        {(['behind', 'overlay', 'off'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSoraP3dTracingMode(m)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              soraP3dTracingMode === m
                                ? 'bg-amber-500 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {m === 'behind' ? 'Atrás' : m === 'overlay' ? 'Sobre' : 'Off'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {soraP3dTracingMode !== 'off' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              {
                                id: 'cropBodyDressed' as const,
                                label: 'Vestida 0°',
                                ang: 'front' as const,
                                foc: 'full' as const,
                              },
                              {
                                id: 'cropBodyBald' as const,
                                label: 'Base 0°',
                                ang: 'front' as const,
                                foc: 'full' as const,
                              },
                              {
                                id: 'cropBodySide' as const,
                                label: 'Lateral 90°',
                                ang: 'profile' as const,
                                foc: 'full' as const,
                              },
                              {
                                id: 'cropHeadFront' as const,
                                label: 'Rosto HD 0°',
                                ang: 'front' as const,
                                foc: 'face' as const,
                              },
                              {
                                id: 'cropHeadSide' as const,
                                label: 'Rosto HD 90°',
                                ang: 'profile' as const,
                                foc: 'face' as const,
                              },
                              {
                                id: 'cropHeadBack' as const,
                                label: 'Bob HD 180°',
                                ang: 'back' as const,
                                foc: 'face' as const,
                              },
                              {
                                id: 'hsvZones' as const,
                                label: 'Zonas HSV',
                                ang: 'front' as const,
                                foc: 'full' as const,
                              },
                              {
                                id: 'dogPencil' as const,
                                label: 'Mapa DoG',
                                ang: 'front' as const,
                                foc: 'full' as const,
                              },
                              {
                                id: 'depthMap' as const,
                                label: 'Mapa Depth',
                                ang: 'front' as const,
                                foc: 'full' as const,
                              },
                            ] as const
                          ).map((sh) => (
                            <button
                              key={sh.id}
                              type="button"
                              onClick={() => {
                                setSoraP3dTracingSheet(sh.id);
                                handleSelectAngle(sh.ang);
                                handleSelectFocus(sh.foc);
                              }}
                              className={`py-1 px-1 rounded text-[9.5px] font-bold border cursor-pointer truncate ${
                                soraP3dTracingSheet === sh.id
                                  ? 'bg-sky-600 text-white border-sky-500'
                                  : subtleBtnCls
                              }`}
                            >
                              {sh.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={soraP3dTracingOpacity}
                          onChange={(e) => setSoraP3dTracingOpacity(Number(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setSoraP3dShowRefModal(true)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-500" />
                      <span>Ver 2 Folhas Originais + Mapas</span>
                    </button>
                  </div>

                  {/* 4. Paleta Capturada das 2 Folhas da Sora */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Cores Capturadas da Sora (6 Vistas)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {[
                        { label: 'Bob Roxo-Índigo', hex: soraP3dPalette.hairBase },
                        { label: 'Reflexo Lavanda', hex: soraP3dPalette.hairHighlightLavender },
                        { label: 'Íris Âmbar Ouro', hex: soraP3dPalette.irisGoldBright },
                        { label: 'Pele Pêssego', hex: soraP3dPalette.skinBase },
                        { label: 'Regata Royal', hex: soraP3dPalette.tankTopBase },
                        { label: 'Shorts Jeans', hex: soraP3dPalette.shortsBase },
                      ].map((sw) => (
                        <div
                          key={sw.label}
                          title={`${sw.label} (${sw.hex})`}
                          className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[10px] font-semibold ${
                            darkBg
                              ? 'bg-slate-900/70 border-slate-700/70 text-slate-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-black/25"
                            style={{ backgroundColor: sw.hex }}
                          />
                          <span className="truncate">{sw.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* RUIVA 3D TESTE (1920×1280) — IMAGEM DE TESTE 3D COM 3 POSES (FRENTE V, PERFIL 90° E POSE 3 REFERÊNCIA RUIVA) */}
              {activeStage === 'ruiva3d' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-500">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ruiva 3D · Imagem de Teste 3D</span>
                    </div>
                    <p className={`text-[10px] leading-relaxed ${mutedTextCls}`}>
                      <strong>Pose 3 é a Referência Oficial</strong> (cabelo ruivo longo, olhos e traços faciais, sem coroa). As Poses 1 e 2 são as vistas ortográficas de trabalho (careca e braços abertos). A roupa foi recortada e pintada só por cima sem prioridade.
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Folha de Projeção 3D
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'pose3_ref' as const, label: 'Pose 3 (Ref Ruiva)' },
                          { id: 'pose1_front' as const, label: 'Pose 1 (Frente V)' },
                          { id: 'pose2_side' as const, label: 'Pose 2 (Perfil 90°)' },
                          { id: 'full_sheet' as const, label: '3 Vistas (Folha 3D)' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setRuivaTracingPanel(p.id)}
                          className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            ruivaTracingPanel === p.id
                              ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* PRINCESA ELIANA 3D (1376×1824) */}
              {activeStage === 'eliana3dTeste' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-rose-500">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Princesa Eliana 3D (1376×1824)</span>
                    </div>
                    <p className={`text-[10px] leading-relaxed ${mutedTextCls}`}>
                      Personagem Princesa Eliana com coroa real dourada e rubi central, preservada intacta na sua folha vertical oficial.
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-500/15">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Papel Vegetal 3D (1920×1280)</span>
                      <div className="flex gap-1">
                        {(['behind', 'overlay', 'off'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setEliana3dTracingMode(m)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              eliana3dTracingMode === m
                                ? 'bg-amber-500 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {m === 'behind' ? 'Atrás' : m === 'overlay' ? 'Sobre' : 'Off'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {eliana3dTracingMode !== 'off' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'pose3_ref' as const, label: 'Pose 3 (Ref Ruiva)', ang: 'threeQuarter' as const, foc: 'full' as const },
                              { id: 'pose1_front' as const, label: 'Pose 1 (Frente V)', ang: 'front' as const, foc: 'full' as const },
                              { id: 'pose2_side' as const, label: 'Pose 2 (Perfil 90°)', ang: 'profile' as const, foc: 'full' as const },
                              { id: 'full_sheet' as const, label: '3 Vistas (Folha 3D)', ang: 'front' as const, foc: 'full' as const },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setEliana3dTracingPanel(p.id);
                                handleSelectAngle(p.ang);
                                handleSelectFocus(p.foc);
                              }}
                              className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                                eliana3dTracingPanel === p.id
                                  ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                                  : subtleBtnCls
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={eliana3dTracingOpacity}
                          onChange={(e) => setEliana3dTracingOpacity(Number(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setEliana3dShowRef((v) => !v)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        eliana3dShowRef
                          ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                          : subtleBtnCls
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{eliana3dShowRef ? 'Ocultar Card da Imagem 3D' : 'Exibir Card da Imagem 3D (Pose 3 Ref)'}</span>
                    </button>
                  </div>

                  {/* Renderizacao: Anime 3D 360° vs 16-bit Pixel Art */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Renderização (3D 360° ↔ 16-bit)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEliana3dPixelArt(false)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          !eliana3dPixelArt
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : subtleBtnCls
                        }`}
                      >
                        3D 360° WebGL
                      </button>
                      <button
                        type="button"
                        onClick={() => setEliana3dPixelArt(true)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          eliana3dPixelArt
                            ? 'bg-violet-600 text-white border-violet-500'
                            : subtleBtnCls
                        }`}
                      >
                        16-bit Pixel
                      </button>
                    </div>
                    {eliana3dPixelArt && (
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-medium">
                          <span>Resolução 16-bit</span>
                          <span className="font-mono">{eliana3dPixelRes}px</span>
                        </div>
                        <input
                          type="range"
                          min={80}
                          max={240}
                          step={8}
                          value={eliana3dPixelRes}
                          onChange={(e) => setEliana3dPixelRes(Number(e.target.value))}
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* ELIANA MASTER DATASHEET (1376×768) — SOMENTE POSE 1: 400 PONTOS LANDMARKER (150 ROSTO + 250 CORPO) + WIREFRAME ROSTO ON + CONTORNO CORRIGIDO */}
              {activeStage === 'eliana' && (
                <div className="space-y-3 pt-2 border-t border-slate-500/15">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                        Landmarker Pose 1 (400 pts)
                      </span>
                      <span className={`text-[10px] font-mono ${mutedTextCls}`}>
                        {elianaLandmarkFilter === 'off'
                          ? '0 pts'
                          : elianaLandmarkFilter === 'all'
                            ? `${elianaLandmarkerData.totalCount} pts`
                            : `${elianaLmCounts[elianaLandmarkFilter]} pts`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'all' as const, label: `Todos 400 (${elianaLandmarkerData.totalCount})` },
                          { id: 'faceDense' as const, label: `Rosto (${elianaLmCounts.faceDense})` },
                          { id: 'pose1' as const, label: `Corpo P1 (${elianaLmCounts.pose1})` },
                          { id: 'off' as const, label: 'Ocultar' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setElianaLandmarkFilter(opt.id);
                            if (opt.id === 'faceDense') {
                              setElianaTracingPanel('face_zoom');
                              handleSelectAngle('front');
                              handleSelectFocus('face');
                            } else if (opt.id === 'pose1' || opt.id === 'all') {
                              setElianaTracingPanel('pose1_front');
                              handleSelectAngle('front');
                              handleSelectFocus('full');
                            }
                          }}
                          className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                            elianaLandmarkFilter === opt.id
                              ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Papel Vegetal 1:1 Somente na Pose 1 (0°) */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>Papel Vegetal Pose 1 (0°)</span>
                      <div className="flex gap-1">
                        {(['behind', 'overlay', 'off'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setElianaTracingMode(m)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                              elianaTracingMode === m
                                ? 'bg-amber-500 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {m === 'behind' ? 'Atrás' : m === 'overlay' ? 'Sobre' : 'Off'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {elianaTracingMode !== 'off' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: 'pose1_front' as const, label: 'Pose 1 (400 pts)', ang: 'front' as const, foc: 'full' as const },
                              { id: 'face_zoom' as const, label: 'Rosto (150 + Wire)', ang: 'front' as const, foc: 'face' as const },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setElianaTracingPanel(p.id);
                                handleSelectAngle(p.ang);
                                handleSelectFocus(p.foc);
                              }}
                              className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                                elianaTracingPanel === p.id
                                  ? 'bg-sky-600 text-white border-sky-500'
                                  : subtleBtnCls
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={0.95}
                          step={0.05}
                          value={elianaTracingOpacity}
                          onChange={(e) => setElianaTracingOpacity(Number(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setElianaShowRef((v) => !v)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        elianaShowRef
                          ? 'bg-sky-600 text-white border-sky-500'
                          : subtleBtnCls
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{elianaShowRef ? 'Master Datasheet Visível' : 'Mostrar Master Datasheet'}</span>
                    </button>
                  </div>

                  {/* Paleta & Estilo Capturados (Casual + Vestido Real) */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Cores & Estilo Capturados (Eliana + Real)
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {elianaRoyalSwatches.map((sw) => (
                        <div
                          key={sw.id}
                          title={`${sw.label} (${sw.hex})`}
                          className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[10px] font-semibold ${
                            darkBg
                              ? 'bg-slate-900/70 border-slate-700/70 text-slate-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-black/25"
                            style={{ backgroundColor: sw.hex }}
                          />
                          <span className="truncate">{sw.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Renderizacao: Anime V3 vs 16-bit Pixel Art */}
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-500/15">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                      Renderização (Anime V3 ↔ 16-bit)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setElianaPixelArt(false)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          !elianaPixelArt
                            ? 'bg-sky-600 text-white border-sky-500'
                            : subtleBtnCls
                        }`}
                      >
                        Anime V3
                      </button>
                      <button
                        type="button"
                        onClick={() => setElianaPixelArt(true)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          elianaPixelArt
                            ? 'bg-violet-600 text-white border-violet-500'
                            : subtleBtnCls
                        }`}
                      >
                        16-bit Pixel
                      </button>
                    </div>
                    {elianaPixelArt && (
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-medium">
                          <span>Resolução 16-bit</span>
                          <span className="font-mono">{elianaPixelRes}px</span>
                        </div>
                        <input
                          type="range"
                          min={80}
                          max={220}
                          step={8}
                          value={elianaPixelRes}
                          onChange={(e) => setElianaPixelRes(Number(e.target.value))}
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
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
              STEP 2: RIG UNIVERSAL COMPARTILHADO (SOMENTE ANDAR, FALAR E BRAÇOS)
             ───────────────────────────────────────────────────────────────── */}
          {activeStep === 'expressoes_poses' && (
            <div className="space-y-3">
              {/* 1. Movimento Corporal: Repouso vs Andar */}
              <div className="space-y-1.5">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  1. Locomoção (Andar)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyActionPreset('idle')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.action !== 'walk'
                        ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    Repouso
                  </button>
                  <button
                    type="button"
                    onClick={() => applyActionPreset('walk')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.action === 'walk'
                        ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span>Andar</span>
                  </button>
                </div>
              </div>

              {/* 2. Expressão Única de Validação: Falar (Boca 3D) */}
              <div className="space-y-1.5 pt-2 border-t border-slate-500/15">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                  2. Boca 3D (Falar)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyExpressionPreset('serio')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.expression !== 'falando'
                        ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    Neutro
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExpressionPreset('falando')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.expression === 'falando'
                        ? 'bg-amber-500 text-white border-amber-400 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Falar (3D)</span>
                  </button>
                </div>
              </div>

              {/* 3. Braços: Abaixar ou Subir */}
              <div className="space-y-2 pt-2 border-t border-slate-500/15">
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedTextCls}`}>
                    3. Braços (Abaixar ↔ Subir)
                  </span>
                  <button
                    type="button"
                    onClick={handleResetRig}
                    className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Resetar Rig
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setRig((p) => ({
                        ...p,
                        action: p.action === 'armsUp' ? 'idle' : p.action,
                        armPose: 0,
                      }))
                    }
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.armPose < 0.5 && rig.action !== 'armsUp'
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    Abaixar Braços
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRig((p) => ({
                        ...p,
                        action: 'armsUp',
                        armPose: 1,
                      }))
                    }
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      rig.armPose >= 0.5 || rig.action === 'armsUp'
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                        : subtleBtnCls
                    }`}
                  >
                    Subir Braços
                  </button>
                </div>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-medium">
                    <span>Altura dos Braços</span>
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

                <div className="flex items-center justify-between pt-1">
                  <span className={`text-[10.5px] ${mutedTextCls}`}>
                    Ciclo: {rig.paused ? 'Pausado' : 'Ao Vivo'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRig((p) => ({ ...p, paused: !p.paused }))}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                      rig.paused ? 'bg-amber-500 text-white' : 'bg-sky-600 text-white'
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

              {activeStage === 'soraPintura3dV13' && (
                <div className="pt-2 border-t border-slate-500/15">
                  <p className={`text-[11px] leading-snug ${mutedTextCls}`}>
                    Na <strong className="font-semibold">Sora v1.3</strong>, cabelo e roupa permanecem vazios (0 vértices) para validar a gaiola dual-pose frontal × perfil 90° sem interferência visual.
                  </p>
                </div>
              )}

              {/* IMPORTADOS HAIR & GARMENTS */}
              {activeStage === 'engine0' && e0ImportedInfo?.isExternalObject && (
                <div className="pt-2 border-t border-slate-500/15">
                  <p className={`text-[11px] leading-snug ${mutedTextCls}`}>
                    Modelo externo carregado em <strong className="font-semibold">Importados</strong>. Roupas e cabelo 2D da base permanecem ocultos para preservar o objeto original.
                  </p>
                </div>
              )}
              {activeStage === 'engine0' && !e0ImportedInfo?.isExternalObject && (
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
