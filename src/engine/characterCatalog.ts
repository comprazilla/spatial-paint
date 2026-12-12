import type { FaceModelOption } from '../components/FaceControlsPanel';
import type { EngineStageId } from '../components/unifiedEngineTypes';
import type { GenshinCharacterVariant, Hollow3DFocusPreset } from './genshinCharacterSpec';
import type { MeshQualityMode } from './types';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import genshinSideImg from '../assets/images/genshin_vpose_side_1796651268247.jpg';
import shortHairTurnaroundImg from '../assets/images/short_hair_turnaround_1796506621851.jpg';
import charRefImg from '../assets/images/character_hair_ref_1796142065326.jpg';
import soraDatasheetImg from '../assets/images/sora_datasheet_3views_1797003051879.jpg';
import soraHeadsheetImg from '../assets/images/sora_hair_headsheet_3views_1797003054452.jpg';
import basketballRefImg from '../assets/images/basketball_player_ref_sheet_1796772181539.jpg';
import elisaVerticalImg from '../assets/images/eliana_vertical_datasheet_1796856161638.jpg';
import elianaMasterImg from '../assets/images/eliana_master_datasheet_1796851694623.jpg';
import ruiva3dImg from '../assets/images/teste eliana 3d careca.webp';

export interface SavedCharacterEntry {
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

export type CharacterEngineOrigin =
  | 'studio_base'
  | 'procedural_360'
  | 'sdf_3d'
  | 'engine_0_3d'
  | 'pure_procedural'
  | 'pixel_art'
  | 'v2_lab'
  | 'imported';

export type CharacterCompletionStatus = 'ready' | 'wip' | 'study';

export type CatalogFilterId =
  | 'all'
  | 'wip'
  | 'procedural_360'
  | 'sdf_3d'
  | 'studio_base'
  | 'mini_engines'
  | 'imported';

export type CatalogLaunchAction =
  | { kind: 'studio_mesh'; mode: MeshQualityMode }
  | { kind: 'studio_face'; faceModel: FaceModelOption }
  | { kind: 'saved_entry'; entry: SavedCharacterEntry }
  | {
      kind: 'procedural_360';
      stage?: EngineStageId;
      characterVariant?: GenshinCharacterVariant;
      presetFocus?: Hollow3DFocusPreset;
      parkHairAside?: boolean;
      parkClothesAside?: boolean;
      showLandmarks?: boolean;
    }
  | { kind: 'procedural_v2' }
  | { kind: 'generator_playground' }
  | { kind: 'mini_engine'; engine: '0_3d' | 'pure_procedural' | 'pixel_art' | 'v2_lab' };

export interface CatalogCharacterItem {
  id: string;
  name: string;
  originLabel: string;
  engineId: CharacterEngineOrigin;
  engineLabel: string;
  status: CharacterCompletionStatus;
  statusLabel: string;
  customizableInShowroom: boolean;
  polyStats: string;
  previewImg: string | null;
  fallbackTag: string;
  todoNote?: string;
  howItWasMade: string;
  stepsSummary: string[];
  actionLabel: string;
  secondaryHairActionLabel?: string;
  launchAction: CatalogLaunchAction;
  savedEntry?: SavedCharacterEntry;
}

export interface BuildCatalogContext {
  savedCharacters: SavedCharacterEntry[];
  activeMeshMode: MeshQualityMode;
  activeFaceModel: FaceModelOption;
  activeSavedId: string | null;
  activeImportedName: string | null;
  isAnime2dOpen: boolean;
  activeProceduralVariant?: GenshinCharacterVariant;
}

export function getActiveCatalogItemId(ctx: BuildCatalogContext): string | null {
  if (ctx.isAnime2dOpen) {
    return 'pintura_sora_3d_v1_3';
  }
  if (ctx.activeSavedId) return `saved_${ctx.activeSavedId}`;
  if (ctx.activeFaceModel === 'lowpoly_face') return 'studio_lowpoly_face';
  if (ctx.activeMeshMode === 'astralMage') return 'studio_maga_astral';
  if (ctx.activeMeshMode === 'child650') return 'studio_650_child';
  if (ctx.activeMeshMode === 'raw650') return 'studio_650_adult';
  if (ctx.activeMeshMode === 'raw1100') return 'studio_1100';
  if (ctx.activeMeshMode === 'raw1650' || ctx.activeMeshMode === 'handRefined' || ctx.activeMeshMode === 'subCC') {
    return 'studio_1650_base';
  }
  return null;
}

export function buildUnifiedCharacterCatalog(
  savedCharacters: SavedCharacterEntry[]
): CatalogCharacterItem[] {
  const items: CatalogCharacterItem[] = [
    {
      id: 'sdf_sora_v1_baseline',
      name: 'Sora v1 Anime · 1ª Criação SDF',
      originLabel: 'Baseline Oficial SDF 3D (docs/15)',
      engineId: 'sdf_3d',
      engineLabel: 'Engine SDF 3D',
      status: 'ready',
      statusLabel: 'Legacy ≤ V2 · 1ª Criação SDF (Superar)',
      customizableInShowroom: false,
      polyStats: 'SDF PCHIP Contínua + Decimação QEM · 360°',
      previewImg: soraDatasheetImg,
      fallbackTag: 'SDF',
      howItWasMade:
        'Primeira criação aprovada da Engine SDF 3D clássica contínua sem emenda: esqueleto anatômico em curvas PCHIP C¹, união suave SDF e decimação QEM 2-manifold estanque. Toda nova criação SDF deve superar esta referência.',
      stepsSummary: [
        'Folhas de referência 3-vistas de corpo e cabeça (docs/15).',
        'Órbitas oculares côncavas reais + globos oculares 3D e 5 dedos individuais.',
        'Rig universal: Andar, Falar e Abaixar/Subir Braços.',
      ],
      actionLabel: 'Abrir na Engine SDF 3D',
      launchAction: {
        kind: 'procedural_360',
        stage: 'sora',
      },
    },
    {
      id: 'pintura_sora_3d_v1_3',
      name: 'Sora v1.3 · Gaiola Dual-Pose (Frontal 0° × Perfil 90° Careca)',
      originLabel: 'Nova Versão Independente · Gaiola Multi-Planos + Remesh PN-Hermite (Painel 1 × Painel 2)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #1 (Sora v1.3 Gaiola Dual-Pose)',
      customizableInShowroom: false,
      polyStats: '18.608v · 29.414 tri · Base Careca Sem Roupa (0v) · Pescoço Soldado · 80 Ossos',
      previewImg: soraDatasheetImg,
      fallbackTag: 'V1.3',
      howItWasMade:
        'Nova versão independente construída com gaiola anatômica de facetas multi-planos + remesh PN-Hermite Botsch-Kobbelt calibrada 1:1 tanto na pose frontal careca (Painel 1, 0°) quanto no perfil vertical esquerdo real (Painel 2, 90°) de sora_datasheet_3views, mantendo cabelo e roupa ausentes (0v) para validar proporção, crânio, rosto côncavo, mãos de 5 dedos, pés em Y=0 e rig universal.',
      stepsSummary: [
        'Medição direta 1:1 frente (Painel 1) × perfil esquerdo vertical 90° (Painel 2) sem cópia da v1.2/v3.',
        'Gaiola multi-planos de cabeça (0 não-manifold) soldada ao pescoço (gap 0.0000 mm) e corpo completo com 10 dedos.',
        'Sem roupa e sem cabelo (camadas vazias 0v) + Rig Universal de 80 ossos.',
      ],
      actionLabel: 'Abrir Sora v1.3 (Gaiola Dual-Pose)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3dV13',
      },
    },
    {
      id: 'pintura_sora_3d_v3',
      name: 'Sora v3 · Teste Frontal 0° × Perfil 90° + Recorte Simples',
      originLabel: 'Nova Versão Independente · Cruzamento Direto Painel 1 × Painel 2 + Recorte Pintado Painel 3',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #1 (Sora v3 Frontal×Perfil)',
      customizableInShowroom: false,
      polyStats: 'Base Careca Frontal×Perfil 90° Real (173 faixas Y) + Recorte Simples Cabelo/Roupa · 80 Ossos',
      previewImg: soraDatasheetImg,
      fallbackTag: 'V3',
      howItWasMade:
        'Nova versão isolada testando o cruzamento direto da pose frontal careca (Painel 1) com o perfil vertical 90° real medido a cada 10 mm (Painel 2) de sora_datasheet_3views, mantendo cabelo e outfit como recorte simples pintado por cima (Painel 3) sem mexer na Sora v2.',
      stepsSummary: [
        'Base corporal e cabeça careca medidas diretamente de Painel 1 (0°) × Painel 2 (Perfil Vertical 90°).',
        'Cabelo e outfit apenas recortados do Painel 3 e pintados por cima de forma simples.',
        'Permite desligar Cabelo/Roupa para validar o volume anatômico frontal × lateral em 360°.',
      ],
      actionLabel: 'Abrir Sora v3 (Frontal×Perfil)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3dV3',
      },
    },
    {
      id: 'pintura_sora_3d_v2',
      name: 'Sora v2 · Do Zero 360° (Spray Aéreo + DoG + Depth 3D)',
      originLabel: 'Construção 100% Do Zero · Curvas da Sora + Landmarker + Spray Aéreo + DoG + Depth 3D',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #2 (Sora v2 Do Zero)',
      customizableInShowroom: false,
      polyStats: 'Cabeça 3D Olhos Côncavos & Boca 3D + Corpo Curvo 360° + 10 Dedos + Pés Y=0 · 80 Ossos',
      previewImg: soraHeadsheetImg,
      fallbackTag: 'V2',
      howItWasMade:
        'Sora v2 construída 100% do zero a partir das folhas da própria Sora (zero cópia da Índigo): cabeça 3D esculpida com órbitas oculares côncavas, íris âmbar, boca 3D articulada e pescoço soldado em Y=1392 mm, corpo curvo 360° com busto/cintura/glúteos calibrados ao perfil 90°, 10 dedos esculpidos, pés descalços no chão Y=0, bob índigo 3D e acabamento por Spray Aéreo à Distância + DoG 3D + Depth 3D.',
      stepsSummary: [
        'Cabeça 3D dedicada com olhos côncavos, íris âmbar, cavidade oral 3D e orelhas soldadas.',
        'Corpo, regata e shorts nascidos das silhuetas da Sora com faixa lateral curva 360° e 10 dedos/pés no chão Y=0.',
        'Captura completa: Landmarker + Spray Aéreo Uniforme + DoG 3D skinnado + Depth 3D.',
      ],
      actionLabel: 'Abrir Sora v2 (Do Zero)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3dV2',
      },
    },
    {
      id: 'pintura_indigo_3d_v2',
      name: 'Índigo v2 · Base Índigo 360° + Spray Aéreo + DoG + Depth 3D',
      originLabel: 'Evolução da Índigo 360° com Spray Aéreo à Distância, DoG 3D e Depth 3D',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #2 (Índigo v2)',
      customizableInShowroom: false,
      polyStats: 'Base Índigo 360° + Spray Aéreo Uniforme + DoG 3D + Depth 3D · 80 Ossos',
      previewImg: soraHeadsheetImg,
      fallbackTag: 'IV2',
      howItWasMade:
        'Índigo v2 salva preservando a base 360° da Índigo em Pose V enriquecida com pintura de spray aéreo à distância uniforme, linhas de contorno DoG 3D skinnadas e relevo/mapa Depth 3D.',
      stepsSummary: [
        'Base 360° da Índigo preservada em Pose V com rig universal de 80 ossos.',
        'Spray aéreo à distância uniforme com proteção total de olhos, cílios e traços faciais.',
        'Contornos DoG 3D skinnados e visualização/micro-relevo Depth 3D.',
      ],
      actionLabel: 'Abrir Índigo v2',
      launchAction: {
        kind: 'procedural_360',
        stage: 'indigoV2',
      },
    },
    {
      id: 'pintura_sora_3d_v1_2',
      name: 'Sora v1.2 · Mantida p/ Comparação',
      originLabel: 'Pintura 3D Guiada por Traço (DoG + RGB + Depth) · Versão Anterior Mantida',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #2 (v1.2 Comparar)',
      customizableInShowroom: false,
      polyStats: 'Triangulação Direta das Pinceladas + DoG + Depth · Sem Grade Uniforme · 80 Ossos',
      previewImg: soraHeadsheetImg,
      fallbackTag: 'V1.2',
      howItWasMade:
        'Sora v1.2 mantida intacta para comparação direta lado a lado com a Sora v2 (Pintura → Malha).',
      stepsSummary: [
        'Mantida intacta para comparação com a Sora v2.',
        'Sementes irregulares extraídas de |∇RGB| + |∇DoG| + |∇Depth|.',
      ],
      actionLabel: 'Abrir Sora v1.2 (Comparar)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3dV12',
      },
    },
    {
      id: 'pintura_sora_3d_v1_1',
      name: 'Sora v1.1 · Pintura 3D (True 3D · Gaiola Uniforme)',
      originLabel: 'Escultura True 3D Multi-Planos · Zero Extrusão 2D + Cabeça HD + Cel-Painterly',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #2 (v1.1 Comparar)',
      customizableInShowroom: false,
      polyStats: 'True 3D Multi-Planos + Remesh PN-Hermite + Roupa 360° + Mechas 3D · 80 Ossos',
      previewImg: soraHeadsheetImg,
      fallbackTag: 'V1.1',
      howItWasMade:
        'Sora v1.1 no PipelinePintura3D com remoção total de Monster Mash (zero recorte/extrusão 2D frente/costas): corpo esculpido em múltiplos planos 3D reais com paredes laterais em Z, cavidade axilar/glenóide 3D, 10 dedos 3D individuais, pés 3D projetados em +Z com arco plantar e 10 dedos, regata cropped e shorts jeans 360° com bainhas/punhos abertos e cabelo bob com touca + forro + mechas volumétricas 3D.',
      stepsSummary: [
        'Escultura True 3D multi-planos + remesh PN-Hermite Botsch-Kobbelt (zero Monster Mash).',
        'Pés 3D reais em +Z no chão Y=0, mãos 3D com 10 dedos e roupas 360° com bainhas abertas.',
        'Cabelo bob com touca 3D, forro escuro e 22 mechas volumétricas em losango/lâmina.',
      ],
      actionLabel: 'Abrir Sora v1.1 (Comparar)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3dV11',
      },
    },
    {
      id: 'pintura_sora_3d_6views',
      name: 'Sora v1.0 · Pintura 3D (Comparação Domo v1.0)',
      originLabel: 'Versão Anterior Mantida p/ Comparação (Domo + PBR Suave)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente #3 (v1.0 Comparar)',
      customizableInShowroom: false,
      polyStats: '6 Recortes + Cabeça HD 3.4× + DoG 3D + Depth · 80 Ossos',
      previewImg: soraHeadsheetImg,
      fallbackTag: 'V1.0',
      howItWasMade:
        'Primeira versão da Sora no PipelinePintura3D mantida intacta para comparação direta lado a lado com a Sora v1.2 e v1.1.',
      stepsSummary: [
        'Mantida intacta para comparar com a Sora v1.2 e v1.1.',
        '6 recortes ortográficos alinhados + rig universal de 80 ossos.',
      ],
      actionLabel: 'Abrir Sora v1.0 (Comparar)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'soraPintura3d',
      },
    },
    {
      id: 'pintura_ruiva_3d',
      name: 'Ruiva 3D (Teste Imagem 3D)',
      originLabel: 'Nova Personagem Independente · 3 Poses (Frente V, Perfil 90° e Pose 3 Ref)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Recente (Ruiva 3D)',
      customizableInShowroom: false,
      polyStats: 'Malha 3D 360° Frente V × Perfil 90° + Cabelo Ruivo Longo Pose 3 (Sem Coroa) · 80 Ossos',
      previewImg: ruiva3dImg,
      fallbackTag: 'R3D',
      howItWasMade:
        'Personagem independente construída do zero guiada pela imagem teste eliana 3d careca.webp (1920×1280): malha anatômica limpa nas poses 1 e 2, cabelo ruivo longo esculpido da pose 3 (referência visual oficial, sem coroa) e roupa recortada só para pintar por cima sem prioridade.',
      stepsSummary: [
        'Construção 100% independente do zero a partir da folha teste eliana 3d careca.webp.',
        'Pose 3 como referência oficial de cabelo ruivo longo, olhos e traços faciais (sem coroa).',
        'Poses 1 e 2 para calibração anatômica frente V e perfil 90° em 360° + Rig Universal de 80 ossos.',
      ],
      actionLabel: 'Abrir Ruiva 3D',
      launchAction: {
        kind: 'procedural_360',
        stage: 'ruiva3d',
      },
    },
    {
      id: 'pintura_eliana_3d_teste',
      name: 'Princesa Eliana 3D',
      originLabel: 'Folha Vertical Princesa Eliana 3D (1376×1824)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Pintura 3D · Salva',
      customizableInShowroom: false,
      polyStats: '18.420 tri · Coroa Real Dourada com Rubi + Cascata Ruiva · 80 Ossos',
      previewImg: elianaMasterImg,
      fallbackTag: 'ELI',
      howItWasMade:
        'Personagem Princesa Eliana construída com coroa real dourada com rubi central, calota craniana estanque e rig universal de 80 ossos.',
      stepsSummary: [
        'Folha vertical de referência oficial Princesa Eliana (1376×1824).',
        'Coroa real dourada com rubi central e mechas onduladas.',
        'Rig universal ativo (Andar, Falar e Abaixar/Subir Braços).',
      ],
      actionLabel: 'Abrir Princesa Eliana 3D',
      launchAction: {
        kind: 'procedural_360',
        stage: 'eliana3dTeste',
      },
    },
    {
      id: 'pintura_elisa_3_4',
      name: 'Elisa (3:4)',
      originLabel: 'Última Geração · Folha Vertical 3:4',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Legacy ≤ V2 · Na Gaveta',
      customizableInShowroom: false,
      polyStats: 'Pintura 3D + Landmarker + Depth',
      previewImg: elisaVerticalImg,
      fallbackTag: '3:4',
      howItWasMade:
        'Antigo Teste Vertical 3:4 renomeado para Elisa: reconstruída por pintura 3D fiel à folha vertical de referência.',
      stepsSummary: [
        'Acessível na Gaveta Legacy do PipelinePintura3D.',
        'Documentada junto ao PipelinePintura3D (docs/10).',
      ],
      actionLabel: 'Abrir da Gaveta (PipelinePintura3D)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'verticalTest',
      },
    },
    {
      id: 'pintura_lebrom_v3',
      name: 'Lebrom V3 (Basquete)',
      originLabel: 'Prova Oficial Pintura 3D · 4 Vistas (docs/15)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'ready',
      statusLabel: 'Legacy ≤ V2 · Na Gaveta (Prova Pintura 3D)',
      customizableInShowroom: false,
      polyStats: 'Pintura Vetorial 4 Vistas · Regata #23 + Bola',
      previewImg: basketballRefImg,
      fallbackTag: '#23',
      howItWasMade:
        'Antigo Basquete renomeado para Lebrom V3: prova visual do PipelinePintura3D a partir da folha de 4 vistas com proporção atlética, cabelo black power cacheado e uniforme #23.',
      stepsSummary: [
        'Prova visual comparativa V1 → V2 → V3 registrada em docs/15.',
        'Acessível na Gaveta Legacy do PipelinePintura3D.',
      ],
      actionLabel: 'Abrir da Gaveta (PipelinePintura3D)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'basketball',
      },
    },
    {
      id: 'anime_casual_pose_v_360',
      name: 'Índigo 360° · Pose V',
      originLabel: 'Prova Oficial Pintura 3D · 3 Vistas (docs/15)',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'wip',
      statusLabel: 'Legacy ≤ V2 · Na Gaveta (Prova Pintura 3D)',
      customizableInShowroom: false,
      polyStats: 'Malha automática por curvas · 360°',
      previewImg: genshinFrontImg,
      fallbackTag: '360°',
      todoNote:
        'Guardada na Gaveta Legacy: prova fundadora do PipelinePintura3D ("Pintura Antes da Malha") documentada com imagens de referência em docs/15.',
      howItWasMade:
        'Construída no fluxo "Pintura Antes da Malha": as curvas da pintura 2D definem a forma e geram a malha triangulada sem T-junctions.',
      stepsSummary: [
        '3 vistas ortográficas de referência (Frente 0°, Lateral 90°, Costas 180°) em Pose V.',
        'Passes vetoriais 2D triangulados com THREE.ShapeUtils.triangulateShape.',
        'Módulos 3D articulados (92 landmarks faciais, mãos 5 dedos e pés).',
      ],
      actionLabel: 'Abrir da Gaveta (PipelinePintura3D)',
      secondaryHairActionLabel: 'Abrir p/ Fazer Cabelo',
      launchAction: {
        kind: 'procedural_360',
        stage: 'indigo',
        characterVariant: 'blue_genshin',
        presetFocus: 'full',
      },
    },
    {
      id: 'pintura_maya_v1_legacy',
      name: 'Maya v1 Procedural',
      originLabel: 'Silhueta Contínua + Delaunay Lawson + Guache',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'study',
      statusLabel: 'Legacy ≤ V2 · Na Gaveta',
      customizableInShowroom: false,
      polyStats: 'Triangulação Delaunay Borda Travada · 360°',
      previewImg: null,
      fallbackTag: 'MAYA',
      howItWasMade:
        'Pintura a óleo/guache com silhueta anatômica contínua e triangulação isotrópica Delaunay sem anéis nem tubos.',
      stepsSummary: [
        'Guardada na Gaveta Legacy do PipelinePintura3D.',
        'Jaqueta fechada 360°, cabelo ruivo e coturnos projetados.',
      ],
      actionLabel: 'Abrir da Gaveta (Maya)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'maya',
      },
    },
    {
      id: 'pintura_eliana_princesa_v3_legacy',
      name: 'Eliana Princesa V3',
      originLabel: 'Versão Anterior V3 · Gaveta Legacy',
      engineId: 'procedural_360',
      engineLabel: 'PipelinePintura3D',
      status: 'study',
      statusLabel: 'Legacy ≤ V2 · Na Gaveta',
      customizableInShowroom: false,
      polyStats: 'Pintura 3D V3 · 360°',
      previewImg: elianaMasterImg,
      fallbackTag: 'V3',
      howItWasMade:
        'Versão anterior da Princesa Eliana arquivada na Gaveta Legacy após entrada da Eliana 3D Teste.',
      stepsSummary: [
        'Acessível pela Gaveta da Engine ou por este catálogo.',
      ],
      actionLabel: 'Abrir da Gaveta (Eliana V3)',
      launchAction: {
        kind: 'procedural_360',
        stage: 'eliana',
      },
    },
    {
      id: 'legacy_procedural_v2_lab',
      name: 'Procedural V2 (Sora · Eliana V1 · Índigo)',
      originLabel: 'Marco Congelado Legacy ≤ Procedural V2',
      engineId: 'v2_lab',
      engineLabel: 'Gerador / Procedural V2 · Legacy',
      status: 'study',
      statusLabel: 'Legacy ≤ Procedural V2',
      customizableInShowroom: false,
      polyStats: 'DoG + Depth + Lápis 3D · 80 Ossos Universal',
      previewImg: soraDatasheetImg,
      fallbackTag: 'PV2',
      howItWasMade:
        'Palco experimental até Procedural V2 congelado como Legacy, contendo os 3 presets rápidos e o rig universal (Subir/Abaixar Braços, Andar e Falar).',
      stepsSummary: [
        'Usa o código oficial compartilhado de rig de 80 ossos.',
        'Controles reduzidos para Andar, Falar e Abaixar/Subir Braços.',
      ],
      actionLabel: 'Abrir Procedural V2 (Legacy)',
      launchAction: {
        kind: 'procedural_v2',
      },
    },
    {
      id: 'studio_1650_base',
      name: 'Base Feminina 1650v',
      originLabel: 'Nativo do Projeto',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'ready',
      statusLabel: 'Pronto · Showroom',
      customizableInShowroom: true,
      polyStats: '1.650v base · 12.888v refinada',
      previewImg: charRefImg,
      fallbackTag: '1650v',
      howItWasMade:
        'Malha anatômica simétrica (X=0) sem T-junctions, com retopologia híbrida (quads amplos e triângulos curvos no rosto), 20 cavidades ungueais por raycast e cabelo 2D ancorado no crânio.',
      stepsSummary: [
        'Base estrutural espelhada com subdivisão seletiva nas mãos e face.',
        'Rig completo de 5 dedos, pernas, pés e 14 ações animadas.',
        'Permite trocar cabelo, cor dos olhos, pele, regata, shorts e medidas.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_mesh', mode: 'handRefined' },
    },
    {
      id: 'studio_maga_astral',
      name: 'Maga Astral',
      originLabel: 'Nativo · Remesh Estrutural',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'ready',
      statusLabel: 'Pronto · Showroom',
      customizableInShowroom: true,
      polyStats: 'Losangos diagonais · Capa & Cajado',
      previewImg: '/assets/characters/maga_astral_mirai.png',
      fallbackTag: 'MAGA',
      howItWasMade:
        'Remesh estrutural em losangos diagonais derivado da base anatômica, com vestimenta arcana completa (capa astral, chapéu, botas, cajado lua crescente) e expressões faciais diretas.',
      stepsSummary: [
        'Capa e vestimenta integradas ao rig corporal.',
        'Expressões faciais diretas (Neutra, Sorriso, Alegre, Foco, Surpresa, Piscar).',
        'Suporta controle de olhos, pele, pose e medidas no Showroom.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_mesh', mode: 'astralMage' },
    },
    {
      id: 'studio_650_child',
      name: 'Base Infantil 650v',
      originLabel: 'Nativo · Proporção 74%',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'ready',
      statusLabel: 'Pronto · Showroom',
      customizableInShowroom: true,
      polyStats: '650v base · Ancorada no piso',
      previewImg: null,
      fallbackTag: '650v',
      howItWasMade:
        'Redução proporcional juvenil construída preservando 100% da conectividade topológica da malha 650v, ajustando relação cabeça/corpo e tórax sem quebrar o rig.',
      stepsSummary: [
        'Estatura ancorada no piso Y=-412 sem distorcer juntas.',
        'Compatível com todas as roupas, cabelos, cores e medidas do Showroom.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_mesh', mode: 'child650' },
    },
    {
      id: 'studio_650_adult',
      name: 'Base Adulta 650v',
      originLabel: 'Nativo do Projeto',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'ready',
      statusLabel: 'Pronto · Showroom',
      customizableInShowroom: true,
      polyStats: '650v base · Leve',
      previewImg: null,
      fallbackTag: '650v',
      howItWasMade:
        'Versão leve da base feminina estrutural mantendo apenas os vértices essenciais de silhueta e articulação para testes rápidos de pose e comparação de densidade.',
      stepsSummary: [
        'Topologia limpa manifold de baixa contagem.',
        'Customizável no Showroom (roupa, cabelo, medidas, ações).',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_mesh', mode: 'raw650' },
    },
    {
      id: 'studio_1100',
      name: 'Base Intermediária 1100v',
      originLabel: 'Nativo do Projeto',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'ready',
      statusLabel: 'Pronto · Showroom',
      customizableInShowroom: true,
      polyStats: '1.100v base · Intermediária',
      previewImg: null,
      fallbackTag: '1100v',
      howItWasMade:
        'Densidade média entre a 650v leve e a 1.650v detalhada, usada para equilibrar suavidade facial/corporal com baixa contagem de polígonos.',
      stepsSummary: [
        'Comparável lado a lado no modo Showcase 3 Malhas.',
        'Suporta toda a customização do Showroom.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_mesh', mode: 'raw1100' },
    },
    {
      id: 'studio_lowpoly_face',
      name: 'Busto Low-Poly 3D',
      originLabel: 'Procedural Three.js do Zero',
      engineId: 'studio_base',
      engineLabel: 'Showroom Studio Base',
      status: 'wip',
      statusLabel: 'Inacabado · Estudo Facial',
      customizableInShowroom: true,
      polyStats: 'Rosto planar + pescoço integrado',
      previewImg: shortHairTurnaroundImg,
      fallbackTag: 'LP3D',
      todoNote: 'Foco apenas em rosto planar e pescoço low-poly; precisa de corpo completo integrado.',
      howItWasMade:
        'Modelagem planar low-poly feita do zero em Three.js para estudar planos faciais, olhos e transição contínua do queixo ao pescoço.',
      stepsSummary: [
        'Atlas facial pintado dinamicamente para o busto planar.',
        'Encaixe direto no Showroom para testar cabelo 2D e iluminação.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'studio_face', faceModel: 'lowpoly_face' },
    },
    {
      id: 'mini_engine_0_3d',
      name: 'Estúdio de Cabelo (Em Construção — Só Busto)',
      originLabel: 'Engine 0 Unificada no Studio Base',
      engineId: 'engine_0_3d',
      engineLabel: 'Estúdio de Cabelo · Busto',
      status: 'wip',
      statusLabel: 'Em Construção · Só Busto Leve',
      customizableInShowroom: true,
      polyStats: 'Isolamento Busto/Cabeça · Zero peso do corpo',
      previewImg: genshinSideImg,
      fallbackTag: 'HAIR',
      todoNote: 'Em construção para personagens genéricos: isola apenas o busto/cabeça para modelar e testar camadas de cabelo sem carregar o corpo inteiro na GPU.',
      howItWasMade:
        'Modo dedicado de baixa memória que isola automaticamente o crânio/busto da base anatômica unificada com a Engine 0 para edição de cabelo e traços faciais.',
      stepsSummary: [
        'Isola apenas a cabeça/busto no WebGL para economizar RAM e VRAM.',
        'Integra os sliders da Engine 0 (altura do queixo, mandíbula, bochecha, olhos, sobrancelha) e estilos Argila/Zonas/Normal.',
      ],
      actionLabel: 'Abrir Estúdio de Cabelo (Só Busto)',
      launchAction: { kind: 'mini_engine', engine: '0_3d' },
    },
    {
      id: 'mini_engine_pixel_art',
      name: 'Estúdio de Animação Pixel Art (Tropa & Princesa)',
      originLabel: 'Estúdio Isolado Sob Demanda',
      engineId: 'pixel_art',
      engineLabel: 'Estúdio de Animação Pixel Art',
      status: 'ready',
      statusLabel: 'Estúdio de Animação · 2.5D/3D',
      customizableInShowroom: false,
      polyStats: 'Grid Texel + Scout 3D · 10s Ação',
      previewImg: null,
      fallbackTag: 'PX',
      howItWasMade:
        'Estúdio de Animação Pixel Art isolado sob demanda (pausa o loop 3D principal enquanto aberto para não duplicar memória): combina o motor Princesa Texel em grid e o personagem Scout 3D em sequência animada.',
      stepsSummary: [
        'Motor Princesa Texel em grid com edição por pincel e poses.',
        'Personagem 3D pixelizado com troca de uniforme, cabelo e câmera.',
      ],
      actionLabel: 'Abrir Estúdio de Animação Pixel Art',
      launchAction: { kind: 'mini_engine', engine: 'pixel_art' },
    },
  ];

  // Add saved / imported characters from `/api/characters`
  for (const entry of savedCharacters) {
    const isGlb = /\.(glb|gltf)$/i.test(entry.sourceFile);
    const isProceduralSalva = /procedural/i.test(entry.id) || /0→3d|0->3d/i.test(entry.name);
    items.push({
      id: `saved_${entry.id}`,
      name: entry.name,
      originLabel: isGlb
        ? `Importado (${entry.sourceFile})`
        : isProceduralSalva
          ? `Salvo da Engine 0→3D (${entry.sourceFile})`
          : `Salvo no Projeto (${entry.sourceFile})`,
      engineId: isGlb ? 'imported' : isProceduralSalva ? 'engine_0_3d' : 'studio_base',
      engineLabel: isGlb
        ? 'Importado .GLB'
        : isProceduralSalva
          ? 'Engine 0→3D → Showroom'
          : 'Showroom Salvo',
      status: 'ready',
      statusLabel: isGlb ? 'Importado · Showroom' : 'Salvo · Showroom',
      customizableInShowroom: true,
      polyStats: `${entry.vertexCount.toLocaleString('pt-BR')}v · ${entry.triangleCount.toLocaleString('pt-BR')} tri${
        entry.textureCount > 0 ? ` · ${entry.textureCount} tex` : ''
      }`,
      previewImg: entry.previewUrl || null,
      fallbackTag: isGlb ? 'GLB' : 'SAV',
      howItWasMade: isGlb
        ? `Personagem importada do arquivo externo "${entry.sourceFile}" com ${entry.materialCount} materiais e ${entry.textureCount} texturas preservadas para visualização e poses no Showroom.`
        : `Personagem salva diretamente no manifesto do projeto (${entry.sourceFile}) com ${entry.vertexCount.toLocaleString('pt-BR')} vértices e ${entry.triangleCount.toLocaleString('pt-BR')} triângulos.`,
      stepsSummary: [
        `Arquivo fonte: ${entry.sourceFile}`,
        `Materiais: ${entry.materialCount} · Texturas: ${entry.textureCount}`,
        'Carrega diretamente no Showroom Studio Base.',
      ],
      actionLabel: 'Abrir no Showroom',
      launchAction: { kind: 'saved_entry', entry },
      savedEntry: entry,
    });
  }

  return items;
}

export function filterCatalogItems(
  items: CatalogCharacterItem[],
  filter: CatalogFilterId,
  query: string
): CatalogCharacterItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'wip' && item.status !== 'wip') return false;
    if (filter === 'procedural_360' && item.engineId !== 'procedural_360') return false;
    if (filter === 'sdf_3d' && item.engineId !== 'sdf_3d') return false;
    if (filter === 'studio_base' && item.engineId !== 'studio_base') return false;
    if (
      filter === 'mini_engines' &&
      item.engineId !== 'engine_0_3d' &&
      item.engineId !== 'pure_procedural' &&
      item.engineId !== 'pixel_art' &&
      item.engineId !== 'v2_lab'
    ) {
      return false;
    }
    if (filter === 'imported' && item.engineId !== 'imported' && !item.savedEntry) {
      return false;
    }

    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.originLabel.toLowerCase().includes(q) ||
      item.engineLabel.toLowerCase().includes(q) ||
      (item.todoNote?.toLowerCase().includes(q) ?? false) ||
      item.howItWasMade.toLowerCase().includes(q)
    );
  });
}
