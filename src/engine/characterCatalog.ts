import type { FaceModelOption } from '../components/FaceControlsPanel';
import type { GenshinCharacterVariant, Hollow3DFocusPreset } from './genshinCharacterSpec';
import type { MeshQualityMode } from './types';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import genshinSideImg from '../assets/images/genshin_vpose_side_1796651268247.jpg';
import animeChar2dRefImg from '../assets/images/anime_tpose_bald_ref_1796235331769.jpg';
import shortHairTurnaroundImg from '../assets/images/short_hair_turnaround_1796506621851.jpg';
import charRefImg from '../assets/images/character_hair_ref_1796142065326.jpg';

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
  | 'studio_base'
  | 'mini_engines'
  | 'imported';

export type CatalogLaunchAction =
  | { kind: 'studio_mesh'; mode: MeshQualityMode }
  | { kind: 'studio_face'; faceModel: FaceModelOption }
  | { kind: 'saved_entry'; entry: SavedCharacterEntry }
  | {
      kind: 'procedural_360';
      characterVariant?: GenshinCharacterVariant;
      presetFocus?: Hollow3DFocusPreset;
      parkHairAside?: boolean;
      parkClothesAside?: boolean;
      showLandmarks?: boolean;
    }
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
    return 'anime_casual_pose_v_360';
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
      id: 'anime_casual_pose_v_360',
      name: 'Anime Casual · Pose V (Ref.)',
      originLabel: 'Gerada de 3 Vistas (0° / 90° / 180°)',
      engineId: 'procedural_360',
      engineLabel: '3D Procedural 360°',
      status: 'wip',
      statusLabel: 'Inacabado · Referência',
      customizableInShowroom: false,
      polyStats: 'Malha automática por curvas · 360°',
      previewImg: genshinFrontImg,
      fallbackTag: '360°',
      todoNote:
        'Cabelo a fazer / finalizar acabamento: usar esta versão atual como molde e referência de base e roupa ajustável; falta refinar volume lateral e encaixe definitivo do cabelo.',
      howItWasMade:
        'Construída no fluxo "Pintura Antes da Malha": em vez de esculpir tubos ou puxar malha pronta, as curvas da pintura 2D definem a forma e geram a malha automaticamente para sustentar o visual final.',
      stepsSummary: [
        '3 vistas ortográficas de referência (Frente 0°, Lateral 90°, Costas 180°) geradas em Pose V.',
        'Passes vetoriais 2D (base, sombra cel, traço interno, contorno) triangulados com THREE.ShapeUtils.triangulateShape sem T-junctions.',
        'Projeção volumétrica C² contínua e módulos 3D articulados: cabeça + olhos/boca (92 landmarks), peruca 360°, regata/shorts, mãos 5 dedos e pés.',
      ],
      actionLabel: 'Abrir no 3D Procedural 360°',
      secondaryHairActionLabel: 'Abrir p/ Fazer Cabelo',
      launchAction: {
        kind: 'procedural_360',
        characterVariant: 'blue_genshin',
        presetFocus: 'full',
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
      name: 'Cabeça & Corpo 0→3D',
      originLabel: 'Construído na Mini Engine 0→3D',
      engineId: 'engine_0_3d',
      engineLabel: 'Engine 0→3D',
      status: 'wip',
      statusLabel: 'Inacabado · Mini Engine',
      customizableInShowroom: false,
      polyStats: 'Modelagem passo a passo · PBR + Cloth',
      previewImg: genshinSideImg,
      fallbackTag: '0→3D',
      todoNote: 'Módulo de criação passo a passo (crânio, rosto, cabelo nos ombros e roupa); salva direto no projeto.',
      howItWasMade:
        'Constrói a cabeça e o corpo a partir das 3 vistas com simulação de tecido da roupa, nós de onda para cabelo nos ombros e exportação para o catálogo do Studio Base.',
      stepsSummary: [
        'Pipeline guiado de zonas cranianas e landmarks faciais.',
        'Botão de salvar envia a personagem pronta para a biblioteca do Studio Base.',
      ],
      actionLabel: 'Abrir Engine 0→3D',
      launchAction: { kind: 'mini_engine', engine: '0_3d' },
    },
    {
      id: 'mini_engine_pixel_art',
      name: 'Pixel Art HD (Tropa & Princesa)',
      originLabel: 'Construído na Mini Engine Pixel Art',
      engineId: 'pixel_art',
      engineLabel: 'Pixel Art HD',
      status: 'ready',
      statusLabel: 'Mini Engine · 2.5D/3D',
      customizableInShowroom: false,
      polyStats: 'Grid Texel + Scout 3D · 10s Ação',
      previewImg: null,
      fallbackTag: 'PX',
      howItWasMade:
        'Engine híbrida de Pixel Art HD: combina o motor texel em grid (Princesa Texel) e o personagem Scout 3D (Levi) em cenário urbano com sequência animada de 10 segundos.',
      stepsSummary: [
        'Motor Princesa Texel em grid com edição por pincel e poses.',
        'Personagem 3D em estilo pixelizado com troca de uniforme, cabelo e câmera.',
      ],
      actionLabel: 'Abrir Pixel Art HD',
      launchAction: { kind: 'mini_engine', engine: 'pixel_art' },
    },
    {
      id: 'mini_engine_pure_procedural',
      name: 'Procedural Pura (Comparativo)',
      originLabel: 'Construído na Engine Procedural Pura',
      engineId: 'pure_procedural',
      engineLabel: 'Procedural Pura',
      status: 'study',
      statusLabel: 'Estudo · Sem .GLB',
      customizableInShowroom: false,
      polyStats: 'Zero .GLB · Zero SkinnedMesh',
      previewImg: null,
      fallbackTag: 'PURA',
      howItWasMade:
        'Laboratório isolado comparando abordagem legada versus personagem procedural unificada construída em Three.js puro, sem arquivos .GLB externos ou SkinnedMesh.',
      stepsSummary: [
        'Permite alternar perfil humano/anime, roupas, wireframe e ações em tempo real.',
      ],
      actionLabel: 'Abrir Procedural Pura',
      launchAction: { kind: 'mini_engine', engine: 'pure_procedural' },
    },
    {
      id: 'mini_engine_v2_lab',
      name: 'Anime 2K · Rebuild 360° V2',
      originLabel: 'Construído no Lab 2D→3D V2',
      engineId: 'v2_lab',
      engineLabel: 'Lab 2D→3D V2',
      status: 'ready',
      statusLabel: 'Pronto · Aplicável ao Base',
      customizableInShowroom: false,
      polyStats: 'Rosto 2K + Cabelo escaneado 360°',
      previewImg: animeChar2dRefImg,
      fallbackTag: 'V2',
      howItWasMade:
        'Converte retrato anime 2K e folha de referência em textura UV facial + camadas de cabelo escaneadas, podendo aplicar diretamente sobre a base do Showroom.',
      stepsSummary: [
        'Mapeamento de 68 landmarks faciais e bake de textura 2K.',
        'Botão direto para aplicar ou remover do Studio Base.',
      ],
      actionLabel: 'Abrir Lab 2D→3D V2',
      launchAction: { kind: 'mini_engine', engine: 'v2_lab' },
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
    if (filter === 'studio_base' && item.engineId !== 'studio_base') return false;
    if (
      filter === 'mini_engines' &&
      item.engineId !== 'engine_0_3d' &&
      item.engineId !== 'pure_procedural' &&
      item.engineId !== 'pixel_art' &&
      item.engineId !== 'v2_lab' &&
      item.engineId !== 'procedural_360'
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
