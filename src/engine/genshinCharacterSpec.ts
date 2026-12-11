export type GenshinCharacterVariant = 'blue_genshin';

export interface CharacterVariantOption {
  id: GenshinCharacterVariant;
  label: string;
  shortLabel: string;
  themeColor: string;
  badge: string;
  description: string;
}

export const GENSHIN_VARIANT_OPTIONS: CharacterVariantOption[] = [
  {
    id: 'blue_genshin',
    label: '💙 Índigo Casual (PipelinePintura3D)',
    shortLabel: '💙 Índigo',
    themeColor: '#2563eb',
    badge: 'Original',
    description: 'Cabelo bob azul-índigo/violeta, olhos âmbar dourados, cropped regata azul royal e shorts jeans escuro.',
  },
];

export type Hollow3DCameraOrbitPreset =
  | 'front0'
  | 'fatia8_45'
  | 'side90'
  | 'quarterBack135'
  | 'back180'
  | 'turnaround3';

export type Hollow3DFocusPreset = 'full' | 'face' | 'wig' | 'outfit' | 'hands' | 'feet';

export type StudioPropId =
  | 'none'
  | 'studio_stage'
  | 'anime_greatsword'
  | 'arcane_staff'
  | 'cafe_set';

export interface StudioPropOption {
  id: StudioPropId;
  label: string;
  defaultFocus?: Hollow3DFocusPreset;
}

export const GENSHIN_FLOOR_Y = -1215;

/**
 * Contrato único de câmeras, órbitas e âncoras (RigSpec) da Personagem Anime Casual 3D,
 * permitindo acoplar palco, objetos procedurais, gizmos e auditoria em 4 vistas sem números mágicos.
 */
export const GENSHIN_STUDIO_FOCUS_TARGETS: Record<
  Hollow3DFocusPreset,
  { targetX: number; targetY: number; targetZ: number; distance: number }
> = {
  full: { targetX: 0, targetY: -500, targetZ: 0, distance: 1740 },
  face: { targetX: 0, targetY: 32, targetZ: 30, distance: 255 },
  wig: { targetX: -640, targetY: -195, targetZ: -40, distance: 460 },
  outfit: { targetX: 0, targetY: -275, targetZ: 0, distance: 660 },
  hands: { targetX: 462, targetY: 82, targetZ: -20, distance: 235 },
  feet: { targetX: 0, targetY: -1148, targetZ: 10, distance: 350 },
};

export const GENSHIN_STUDIO_ORBIT_ANGLES: Record<
  Hollow3DCameraOrbitPreset,
  { azimuthRad: number; polarOffsetRad: number; label: string }
> = {
  front0: { azimuthRad: 0, polarOffsetRad: 0, label: 'Frente 0°' },
  fatia8_45: { azimuthRad: Math.PI / 4, polarOffsetRad: 0.02, label: 'Fatia de 8 (45°)' },
  side90: { azimuthRad: Math.PI * 0.5, polarOffsetRad: 0.02, label: 'Lateral 90°' },
  quarterBack135: { azimuthRad: (3 * Math.PI) / 4, polarOffsetRad: 0.03, label: '3/4 Costas 135°' },
  back180: { azimuthRad: Math.PI, polarOffsetRad: 0.02, label: 'Costas 180°' },
  turnaround3: { azimuthRad: 0, polarOffsetRad: 0, label: '3 Vistas (GPU)' },
};

export const GENSHIN_CHARACTER_SOCKETS = {
  floorCenter: [0, GENSHIN_FLOOR_Y, 0] as const,
  sidePedestalRight: [245, GENSHIN_FLOOR_Y, 35] as const,
  sidePedestalLeft: [-245, GENSHIN_FLOOR_Y, 35] as const,
  cafeCorner: [320, GENSHIN_FLOOR_Y, -55] as const,
  rightHandPalm: [462, 82, -20] as const,
  leftHandPalm: [-462, 82, -20] as const,
};

export const GENSHIN_PROP_OPTIONS: StudioPropOption[] = [
  { id: 'none', label: 'Sem Objeto' },
  { id: 'studio_stage', label: 'Palco Estúdio' },
  { id: 'anime_greatsword', label: 'Espada Anime' },
  { id: 'arcane_staff', label: 'Cajado Mágico' },
  { id: 'cafe_set', label: 'Mesa & Café' },
];
