import type { CharacterDNA, ManualRigOverrides, RenderPipelineSettings } from './types';

export const ELIANA_REFERENCE_URL = '/assets/aistudio/princela_eliana_3d_teste_a7744d0b.webp';
export const ELIANA_PREV_3D_AUDIT_URL = '/assets/aistudio/eliana3d_audit.png';

export const PRESET_ELIANA: CharacterDNA = {
  id: 'eliana',
  name: 'Princesa Eliana (Ref.)',
  gender: 'female',
  style: 'pixar',
  height: 1.62,
  headScale: 1.24,
  shoulderWidth: 0.96,
  waistWidth: 0.89,
  hipWidth: 1.00,
  bustVolume: 0.90,
  legLength: 1.04,
  refArmElevation: 0.62,
  skinColor: '#dea07c',
  blushColor: '#d96754',
  lipColor: '#c85050',
  irisColor: '#883f07',
  browColor: '#4c1407',
  freckles: true,
  referenceImageUrl: ELIANA_REFERENCE_URL,
  wardrobe: {
    top: 'tubeTop',
    topColor: '#f3f1ec',
    bottom: 'denimShorts',
    bottomColor: '#e6e4df',
    shoes: 'sneakers',
    shoeColor: '#f2f1ed',
    shoeAccent: '#a21820',
    hair: 'elianaLong',
    hairColor: '#5c1406',
    hairHighlight: '#8e280d',
    accessory: 'royalCrown',
  },
};

export const PRESET_LUCAS_MALE: CharacterDNA = {
  id: 'lucas',
  name: 'Lucas (Masculino)',
  gender: 'male',
  style: 'stylized',
  height: 1.80,
  headScale: 1.03,
  shoulderWidth: 1.28,
  waistWidth: 1.24,
  hipWidth: 0.84,
  bustVolume: 0.0,
  legLength: 1.02,
  refArmElevation: -0.92,
  skinColor: '#d49a79',
  blushColor: '#bd7862',
  lipColor: '#b0695d',
  irisColor: '#2d587c',
  browColor: '#241a14',
  freckles: false,
  wardrobe: {
    top: 'tshirt',
    topColor: '#2c3d52',
    bottom: 'joggers',
    bottomColor: '#25282e',
    shoes: 'darkSneakers',
    shoeColor: '#1f2329',
    shoeAccent: '#e2e5ea',
    hair: 'shortAthletic',
    hairColor: '#231914',
    hairHighlight: '#3f2e24',
    accessory: 'none',
  },
};

export const PRESET_CLARA_FEMALE: CharacterDNA = {
  id: 'clara',
  name: 'Clara (Do Zero)',
  gender: 'female',
  style: 'pixar',
  height: 1.66,
  headScale: 1.15,
  shoulderWidth: 0.98,
  waistWidth: 0.92,
  hipWidth: 1.04,
  bustVolume: 0.94,
  legLength: 1.02,
  refArmElevation: -0.82,
  skinColor: '#c48662',
  blushColor: '#b3624d',
  lipColor: '#ad5852',
  irisColor: '#3a6b3e',
  browColor: '#221713',
  freckles: false,
  wardrobe: {
    top: 'jacket',
    topColor: '#34475a',
    bottom: 'denimShorts',
    bottomColor: '#354e70',
    shoes: 'sneakers',
    shoeColor: '#f2f1ee',
    shoeAccent: '#34475a',
    hair: 'bob',
    hairColor: '#221713',
    hairHighlight: '#453028',
    accessory: 'none',
  },
};

export const CHARACTER_PRESETS: CharacterDNA[] = [
  PRESET_ELIANA,
  PRESET_LUCAS_MALE,
  PRESET_CLARA_FEMALE,
];

export const DEFAULT_RIG_OVERRIDES: ManualRigOverrides = {
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  neckBend: 0,
  eyeYaw: 0,
  eyePitch: 0,
  blink: 0,
  smile: 0.65,
  mouthOpen: 0.0,
  spineBend: 0,
  spineTwist: 0,
  armRaiseL: 0,
  armRaiseR: 0,
  elbowBendL: 0,
  elbowBendR: 0,
  wristFlex: 0,
  thumbCurl: 0.04,
  indexCurl: 0.04,
  middleCurl: 0.05,
  ringCurl: 0.06,
  pinkyCurl: 0.08,
  fingerSpread: 0.45,
  kneeBendL: 0,
  kneeBendR: 0,
  ankleFlex: 0,
  toeCurl: 0,
};

export const DEFAULT_RENDER_SETTINGS: RenderPipelineSettings = {
  miniDlssEnabled: true,
  dlssScale: 0.90,
  dlssSharpness: 0.45,
  miniRtEnabled: true,
  aoStrength: 0.62,
  giStrength: 0.16,
  exposure: 0.92,
  showSkeleton: false,
  showWireframe: false,
};

const SKIN_TONES = ['#f5ccb2', '#ebc0a4', '#dca582', '#c38863', '#966142', '#f7d5be'];
const IRIS_TONES = ['#b86a1a', '#3c6e91', '#487a4e', '#6b4228', '#785a94'];
const HAIR_SETS: Array<[string, string]> = [
  ['#a43014', '#d15628'],
  ['#251b16', '#46342b'],
  ['#6e482c', '#9c6e46'],
  ['#c99c52', '#e5c17d'],
  ['#1d2430', '#38465c'],
];
const TOP_COLORS = ['#f4f2ef', '#2c3d52', '#7a2d36', '#33594a', '#c9a458', '#22252b'];
const BOTTOM_COLORS = ['#f1efec', '#334d70', '#24272d', '#6e5847', '#3c4940'];

export function generateRandomCharacterDNA(gender: 'female' | 'male'): CharacterDNA {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const [hairColor, hairHighlight] = pick(HAIR_SETS);
  const skinColor = pick(SKIN_TONES);
  const isMale = gender === 'male';
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  return {
    id: `scratch_${Date.now()}`,
    name: isMale ? 'Masculino (Gerado)' : 'Feminino (Gerado)',
    gender,
    style: isMale ? 'stylized' : 'pixar',
    height: isMale ? Number(rand(1.76, 1.88).toFixed(2)) : Number(rand(1.58, 1.72).toFixed(2)),
    headScale: isMale ? Number(rand(1.00, 1.08).toFixed(2)) : Number(rand(1.12, 1.24).toFixed(2)),
    shoulderWidth: isMale ? Number(rand(1.16, 1.28).toFixed(2)) : Number(rand(0.92, 1.02).toFixed(2)),
    waistWidth: isMale ? Number(rand(1.08, 1.20).toFixed(2)) : Number(rand(0.86, 0.96).toFixed(2)),
    hipWidth: isMale ? Number(rand(0.88, 0.96).toFixed(2)) : Number(rand(0.98, 1.08).toFixed(2)),
    bustVolume: isMale ? 0 : Number(rand(0.78, 1.04).toFixed(2)),
    legLength: Number(rand(0.98, 1.06).toFixed(2)),
    refArmElevation: isMale ? -0.92 : -0.78,
    skinColor,
    blushColor: isMale ? '#c4836e' : '#e48d7a',
    lipColor: isMale ? '#b87668' : '#d68276',
    irisColor: pick(IRIS_TONES),
    browColor: hairColor,
    freckles: !isMale && Math.random() > 0.45,
    wardrobe: {
      top: isMale ? pick(['tshirt', 'jacket']) : pick(['tubeTop', 'tshirt', 'jacket']),
      topColor: pick(TOP_COLORS),
      bottom: isMale ? pick(['joggers', 'denimShorts']) : pick(['denimShorts', 'skirt', 'joggers']),
      bottomColor: pick(BOTTOM_COLORS),
      shoes: pick(['sneakers', 'darkSneakers', 'barefoot']),
      shoeColor: Math.random() > 0.4 ? '#f5f4f1' : '#252930',
      shoeAccent: pick(['#b8252a', '#2c4c7a', '#e4e6eb', '#c69332']),
      hair: isMale ? 'shortAthletic' : pick(['elianaLong', 'bob', 'ponytail']),
      hairColor,
      hairHighlight,
      accessory: 'none',
    },
  };
}
