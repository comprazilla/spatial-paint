import * as THREE from 'three';
import mayaSheetUrl from '../assets/images/maya_v2_sheet1_mannequin_vertical.png';
import kiraSheetUrl from '../assets/images/short_hair_turnaround_1796506621851.jpg';
import elfSheet1Url from '../assets/images/elf_mannequin_fresh_vertical_1797301236981.jpg';
import elfSheet2Url from '../assets/images/elf_outfit_fresh_vertical_1797301239673.jpg';
import maleSheet1Url from '../assets/images/male_base_sheet1_1797348072649.jpg';
import maleSheet2Url from '../assets/images/male_outfit_sheet2_1797348074613.jpg';
import soraSheetUrl from '../assets/images/sora_datasheet_3views_1797003051879.jpg';
import { buildMaleExtremitiesV1 } from './maleExtremitiesV1';
import { buildFemaleExtremitiesV1 } from './femaleExtremitiesV1';
import { GLB_ARTIST_PINCH_POSE, sampleGlbHandClip, type GlbHandClipId } from './glbHandRetarget';

export const EXPERIMENT_UNIT = 1.68 / 971;
export const EXPERIMENT_PERIOD = 1.32;
export const EXPERIMENT_STRIDE = 0.88;
export const EXPERIMENT_SEAT = { height: 0.4, z: -0.464, depth: 0.365, width: 0.53 };

export type ExperimentCharacterId = 'sora' | 'maya' | 'kira' | 'elf' | 'elf2' | 'male1' | 'male2' | 'female' | 'mecha' | 'mecha2' | 'humanTex';
export type ExperimentAction = 'idle' | 'walk' | 'sit' | 'tiptoe' | 'zipper' | 'handsGlb';
export type ExperimentGroup = [string, number, number];

// Single source of truth for Aria's burgundy jacket front zipper centerline (Aria Y units -> Z front surface)
export const FEMALE_JACKET_ZIP_TOP_Y = 280;
export const FEMALE_JACKET_ZIP_BOT_Y = 460;
const FEMALE_JACKET_CENTER_RAIL: Array<[number, number]> = [
  [254, 26],
  [272, 34],
  [298, 48],
  [330, 60],
  [358, 64],
  [392, 58],
  [438, 51],
  [464, 52],
];

export function sampleFemaleJacketZipperCenter(yUnits: number): { y: number; z: number; slopePitch: number } {
  const evalZ = (yy: number) => {
    if (yy <= FEMALE_JACKET_CENTER_RAIL[0][0]) return FEMALE_JACKET_CENTER_RAIL[0][1];
    const last = FEMALE_JACKET_CENTER_RAIL[FEMALE_JACKET_CENTER_RAIL.length - 1];
    if (yy >= last[0]) return last[1];
    let j = 1;
    while (j < FEMALE_JACKET_CENTER_RAIL.length - 1 && FEMALE_JACKET_CENTER_RAIL[j][0] < yy) j++;
    const [y0, z0] = FEMALE_JACKET_CENTER_RAIL[j - 1];
    const [y1, z1] = FEMALE_JACKET_CENTER_RAIL[j];
    const t = (yy - y0) / Math.max(0.0001, y1 - y0);
    return z0 + (z1 - z0) * t;
  };
  const y = THREE.MathUtils.clamp(yUnits, 254, 464);
  const z = evalZ(y);
  const dz = evalZ(Math.min(464, y + 4)) - evalZ(Math.max(254, y - 4));
  const dy = Math.min(464, y + 4) - Math.max(254, y - 4);
  // In Three.js Y-up, moving down in Aria Y (-Y_3d) with +dz means surface tilts forward
  const slopePitch = Math.atan2(dz, Math.max(0.1, dy));
  return { y, z, slopePitch };
}

// Single source of truth for the exact 3D grip center of the hinged brass teardrop zipper pull tab (in Aria rest-torso units)
export function sampleFemaleJacketZipperTabCenter(zipOpen: number, pullTilt: number): [number, number, number] {
  const z01 = THREE.MathUtils.clamp(zipOpen, 0, 1);
  const t01 = THREE.MathUtils.clamp(pullTilt, 0, 1);
  const curY = FEMALE_JACKET_ZIP_TOP_Y + (FEMALE_JACKET_ZIP_BOT_Y - FEMALE_JACKET_ZIP_TOP_Y) * z01;
  const { z: curZ, slopePitch } = sampleFemaleJacketZipperCenter(curY);
  const u = THREE.MathUtils.clamp((z01 - 0.88) / 0.12, 0, 1);
  const bottomUnhook = u * u * (3 - 2 * u);
  const sliderX = -bottomUnhook * 24.0;
  const sliderZ = curZ + 1.6 + bottomUnhook * 4.2;

  // Hinge pivot (0, 1.5, 4.4) -> teardrop finger grip midpoint (0, 13.8, 4.9)
  const tabAngle = 0.12 + (1.26 - 0.12) * t01;
  const ct = Math.cos(tabAngle);
  const st = Math.sin(tabAngle);
  const ry = 13.8 - 1.5;
  const rz = 4.9 - 4.4;
  const ly = 1.5 + ry * ct - rz * st;
  const lz = 4.4 + ry * st + rz * ct;

  const cs = Math.cos(slopePitch);
  const sn = Math.sin(slopePitch);
  const sy = ly * cs - lz * sn;
  const sz = ly * sn + lz * cs;
  return [sliderX, curY + sy, sliderZ + sz];
}

export interface ExperimentArmGuide {
  shoulder: [number, number, number];
  elbow: [number, number, number];
  wrist: [number, number, number];
  axis: [number, number];
  rollCenter: [number, number];
  inward: number;
  reach: number;
  flex: number;
  twist: number;
  hand: number;
  toe?: number;
  sitPronation?: number;
  skipRollSquash?: boolean;
}

export interface ExperimentLegGuide {
  hip: [number, number, number];
  knee: [number, number, number];
  ankle: [number, number, number];
}

export interface ExperimentExtremityPose {
  armRotateZ?: number;
  armPivot?: [number, number];
  armZDrop?: number;
  footShiftX?: number;
  footAnkleShiftX?: number;
  footYaw?: number;
  skipFeet?: boolean;
}

export interface ExperimentCharacterProfile {
  id: ExperimentCharacterId;
  name: string;
  study: string;
  summary: string;
  pigmentUrl: string;
  groupsUrl: string;
  referenceUrl?: string;
  referenceLabel?: string;
  floor: number;
  scale: number;
  whole: boolean;
  paletteClean: boolean;
  earStyle?: 'human' | 'elf';
  faceStyle?: 'maya' | 'animeElf' | 'animeMale' | 'animeFemaleFresh';
  faceOffsetY?: number;
  useMaleExtremities?: boolean;
  useFemaleExtremities?: boolean;
  headFocusY?: number;
  skin: [number, number, number];
  skinWarm: [number, number, number];
  lash: [number, number, number];
  lip: [number, number, number];
  browDark: [number, number, number];
  browLight: [number, number, number];
  irisDark: [number, number, number];
  irisLight: [number, number, number];
  irisRim: [number, number, number];
  irisReferenceBlend: number;
  arm: ExperimentArmGuide;
  leg?: ExperimentLegGuide;
  extremityPose?: ExperimentExtremityPose;
  hasOutfitLayers?: boolean;
  useMeshWardrobeV2?: boolean;
  useMaleWardrobeV1?: boolean;
  useMaleWardrobeV2?: boolean;
  useFemaleWardrobeV1?: boolean;
  useFemaleWardrobeV2?: boolean;
  supportsFemaleOutfitSwitch?: boolean;
  maxLegAdduction?: number;
  defaultCloseLegs?: number;
  isMecha?: boolean;
  photoHuman?: boolean;
  hasTacticalRobotics?: boolean;
  useSoraNative?: boolean;
  unit?: number;
  customFingerOffsets?: Array<[string, Array<[number, number, number]>]>;
}

const DEFAULT_ARM_GUIDE: ExperimentArmGuide = {
  shoulder: [76, 326, -5],
  elbow: [108, 457, -4],
  wrist: [155, 582, 24],
  axis: [0.37, 0.12],
  rollCenter: [39, 17],
  inward: 0.16,
  reach: 0,
  flex: 0.74,
  twist: 0.45,
  hand: 0.34,
  toe: 90,
};

export const EXPERIMENT_PROFILES: Record<ExperimentCharacterId, ExperimentCharacterProfile> = {
  maya: {
    id: 'maya',
    name: 'Maya · Identidade (Original)',
    study: 'Estudo 05 · Referência',
    summary: 'Nuvem de pigmento espacial + recuperação facial + extremidades e orelhas 3D.',
    pigmentUrl: '/assets/experiments/maya-pigment.bin',
    groupsUrl: '/assets/experiments/maya-groups.json',
    referenceUrl: mayaSheetUrl,
    referenceLabel: 'Maya V2 Sheet (0° · 90° · Face)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: true,
    earStyle: 'human',
    skin: [249, 219, 196],
    skinWarm: [222, 156, 134],
    lash: [51, 28, 31],
    lip: [169, 100, 81],
    browDark: [83, 47, 39],
    browLight: [113, 69, 53],
    irisDark: [74, 39, 31],
    irisLight: [221, 147, 56],
    irisRim: [56, 31, 28],
    irisReferenceBlend: 1,
    arm: { ...DEFAULT_ARM_GUIDE },
  },
  kira: {
    id: 'kira',
    name: 'Kira Bob · Novo Teste',
    study: 'Estudo 05 · Mesma Arquitetura',
    summary: 'Regata marinho, shorts grafite e bob curto com pigmento de cabelo ligado à cabeça.',
    pigmentUrl: '/assets/experiments/kira-pigment.bin',
    groupsUrl: '/assets/experiments/kira-groups.json',
    referenceUrl: kiraSheetUrl,
    referenceLabel: 'Kira Bob Turnaround (0° · 90° · 180°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'human',
    skin: [245, 205, 175],
    skinWarm: [220, 154, 130],
    lash: [39, 34, 34],
    lip: [192, 122, 114],
    browDark: [52, 47, 45],
    browLight: [78, 71, 67],
    irisDark: [26, 20, 22],
    irisLight: [64, 48, 42],
    irisRim: [22, 18, 20],
    irisReferenceBlend: 0.25,
    arm: { ...DEFAULT_ARM_GUIDE },
  },
  elf: {
    id: 'elf',
    name: 'Lyra Elfa · Folha 1 (Manequim)',
    study: 'Estudo 05 · Elfa Anime',
    summary: 'Folha 1 manequim com braços abertos, mãos abertas 5 dedos, pés afastados, orelhas élficas 3D e olhos esmeralda da Folha 2.',
    pigmentUrl: '/assets/experiments/elf-mannequin-pigment.bin',
    groupsUrl: '/assets/experiments/elf-mannequin-groups.json',
    referenceUrl: elfSheet1Url,
    referenceLabel: 'Elfa Folha 1 Manequim (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'elf',
    faceStyle: 'animeElf',
    skin: [247, 233, 215],
    skinWarm: [222, 184, 162],
    lash: [42, 33, 32],
    lip: [192, 134, 122],
    browDark: [84, 72, 66],
    browLight: [126, 112, 102],
    irisDark: [22, 76, 36],
    irisLight: [112, 224, 118],
    irisRim: [16, 48, 22],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [76, 326, -5],
      elbow: [132.8, 448.3, -8.1],
      wrist: [203.1, 561.8, 16.0],
      axis: [0.46, 0.12],
      rollCenter: [39, 17],
      inward: 0.36,
      reach: 0.04,
      flex: 0.74,
      twist: 0.45,
      hand: 0.34,
      toe: 90,
    },
    leg: {
      hip: [54.2, 578, -4],
      knee: [80.5, 804, -2],
      ankle: [116.5, 1028, -15],
    },
    extremityPose: {
      armRotateZ: 0.195,
      armPivot: [76, 326],
      armZDrop: 8,
      footShiftX: 74.5,
      footAnkleShiftX: 72.2,
      footYaw: -0.04,
    },
    maxLegAdduction: 0.132,
    defaultCloseLegs: 0,
  },
  elf2: {
    id: 'elf2',
    name: 'Lyra Elfa · V2 (Malhas 3D & Cabelo)',
    study: 'Estudo 05 · Gerador V2',
    summary: 'Corpo base intacto da Folha 1 vestido com roupas e cabelo em malhas 3D independentes, física de pontas, isolamento e exportação GLB.',
    pigmentUrl: '/assets/experiments/elf-mannequin-pigment.bin',
    groupsUrl: '/assets/experiments/elf-mannequin-groups.json',
    referenceUrl: elfSheet2Url,
    referenceLabel: 'Elfa Folha 2 Completa (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'elf',
    faceStyle: 'animeElf',
    skin: [247, 233, 215],
    skinWarm: [222, 184, 162],
    lash: [42, 33, 32],
    lip: [192, 134, 122],
    browDark: [84, 72, 66],
    browLight: [126, 112, 102],
    irisDark: [22, 76, 36],
    irisLight: [112, 224, 118],
    irisRim: [16, 48, 22],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [76, 326, -5],
      elbow: [132.8, 448.3, -8.1],
      wrist: [203.1, 561.8, 16.0],
      axis: [0.46, 0.12],
      rollCenter: [39, 17],
      inward: 0.36,
      reach: 0.04,
      flex: 0.74,
      twist: 0.45,
      hand: 0.34,
      toe: 90,
    },
    leg: {
      hip: [54.2, 578, -4],
      knee: [80.5, 804, -2],
      ankle: [116.5, 1028, -15],
    },
    extremityPose: {
      armRotateZ: 0.195,
      armPivot: [76, 326],
      armZDrop: 8,
      footShiftX: 74.5,
      footAnkleShiftX: 72.2,
      footYaw: -0.04,
    },
    hasOutfitLayers: true,
    useMeshWardrobeV2: true,
    maxLegAdduction: 0.132,
    defaultCloseLegs: 1,
  },
  male1: {
    id: 'male1',
    name: 'Lucas Masculino · Folha 1 (V1)',
    study: 'Estudo 05 · V1 Corpo Próprio',
    summary:
      'Corpo atlético masculino 100% do zero (careca, regata branca e bermuda moletom em malhas 3D soltas da pele, mãos masculinas abertas e pés masculinos com chinelo 3D).',
    pigmentUrl: '/assets/experiments/male-mannequin-pigment.bin',
    groupsUrl: '/assets/experiments/male-mannequin-groups.json',
    referenceUrl: maleSheet1Url,
    referenceLabel: 'Masculino Folha 1 Base (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'human',
    faceStyle: 'animeMale',
    faceOffsetY: -27,
    useMaleExtremities: true,
    hasOutfitLayers: true,
    useMaleWardrobeV1: true,
    headFocusY: 1.592,
    skin: [244, 204, 169],
    skinWarm: [212, 163, 128],
    lash: [36, 24, 18],
    lip: [204, 152, 124],
    browDark: [52, 34, 24],
    browLight: [82, 56, 40],
    irisDark: [68, 40, 20],
    irisLight: [180, 124, 62],
    irisRim: [36, 22, 14],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [93, 308, -4],
      elbow: [128, 444, -4],
      wrist: [153.5, 562, 2],
      axis: [0.216, 0.051],
      rollCenter: [26, 10],
      inward: 0.23,
      reach: 0.24,
      flex: 0.66,
      twist: 0.14,
      hand: 0.14,
      toe: 96,
      sitPronation: 1.28,
      skipRollSquash: true,
    },
    leg: {
      hip: [56, 578, -6],
      knee: [58, 800, -1],
      ankle: [65, 1022, -11],
    },
    maxLegAdduction: 0.042,
    defaultCloseLegs: 0,
  },
  male2: {
    id: 'male2',
    name: 'Lucas Masculino · Folha 2 (V2)',
    study: 'Estudo 05 · Gerador V2',
    summary:
      'Corpo atlético masculino da Folha 1 vestido com cabelo castanho em camadas 3D, camiseta branca, blazer marinho aberto, calça chino cáqui com cinto e sapatênis.',
    pigmentUrl: '/assets/experiments/male-mannequin-pigment.bin',
    groupsUrl: '/assets/experiments/male-mannequin-groups.json',
    referenceUrl: maleSheet2Url,
    referenceLabel: 'Masculino Folha 2 Completa (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'human',
    faceStyle: 'animeMale',
    faceOffsetY: -27,
    useMaleExtremities: true,
    hasOutfitLayers: true,
    useMaleWardrobeV1: false,
    useMaleWardrobeV2: true,
    headFocusY: 1.592,
    skin: [244, 204, 169],
    skinWarm: [212, 163, 128],
    lash: [36, 24, 18],
    lip: [204, 152, 124],
    browDark: [52, 34, 24],
    browLight: [82, 56, 40],
    irisDark: [68, 40, 20],
    irisLight: [180, 124, 62],
    irisRim: [36, 22, 14],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [93, 308, -4],
      elbow: [128, 444, -4],
      wrist: [153.5, 562, 2],
      axis: [0.216, 0.051],
      rollCenter: [26, 10],
      inward: 0.23,
      reach: 0.24,
      flex: 0.66,
      twist: 0.14,
      hand: 0.14,
      toe: 96,
      sitPronation: 1.28,
      skipRollSquash: true,
    },
    leg: {
      hip: [56, 578, -6],
      knee: [58, 800, -1],
      ankle: [65, 1022, -11],
    },
    maxLegAdduction: 0.042,
    defaultCloseLegs: 0,
  },
  female: {
    id: 'female',
    name: 'Aria · Original (Sem Ref.)',
    study: 'Estudo 05 · Original (Sem Ref.)',
    summary:
      'Personagem feminina 100% original gerada do zero sem imagem de referência, com troca integrada de outfit (Completo, Casual e Manequim), cabelo 3D em 3 camadas, mãos abertas 5 dedos e pés descalços 3D.',
    pigmentUrl: '/assets/experiments/female-v1-pigment.bin',
    groupsUrl: '/assets/experiments/female-v1-groups.json',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    earStyle: 'human',
    faceStyle: 'animeFemaleFresh',
    faceOffsetY: -24,
    useFemaleExtremities: true,
    hasOutfitLayers: true,
    useFemaleWardrobeV1: true,
    useFemaleWardrobeV2: true,
    supportsFemaleOutfitSwitch: true,
    headFocusY: 1.592,
    skin: [248, 218, 194],
    skinWarm: [218, 174, 150],
    lash: [42, 26, 26],
    lip: [216, 124, 118],
    browDark: [88, 44, 32],
    browLight: [126, 68, 48],
    irisDark: [18, 68, 72],
    irisLight: [72, 186, 168],
    irisRim: [14, 42, 46],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [80, 304, -4],
      elbow: [115, 440, -4],
      wrist: [140, 558, 2],
      axis: [0.228, 0.052],
      rollCenter: [24, 9],
      inward: 0.24,
      reach: 0.22,
      flex: 0.68,
      twist: 0.14,
      hand: 0.14,
      toe: 95,
      sitPronation: 1.25,
      skipRollSquash: true,
    },
    leg: {
      hip: [48, 578, -5],
      knee: [51, 800, -1],
      ankle: [55, 1048, -9],
    },
    maxLegAdduction: 0.038,
    defaultCloseLegs: 0,
  },
  mecha: {
    id: 'mecha',
    name: 'Mecha Amarelo · Gotas de Tinta',
    study: 'Estudo 05 · Experimento Mecha',
    summary:
      'Mecha industrial 100% em gotas de tinta espaciais construído a partir do turnaround (Frente 0° e Perfil 90°), com visor recuado, canhão no ombro, mãos mecânicas e esqueleto articulado.',
    pigmentUrl: '/assets/experiments/mecha-pigment.bin',
    groupsUrl: '/assets/experiments/mecha-groups.json',
    referenceUrl:
      '/assets/aistudio/media-generation-editar-a-primeira-imagem-mante-0-abeb40be-ea89-4b15-a95d-03fc9fc638db_81440131.webp',
    referenceLabel: 'Mecha Amarelo Turnaround (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    isMecha: true,
    headFocusY: 1.32,
    skin: [253, 193, 18],
    skinWarm: [208, 142, 6],
    lash: [26, 26, 23],
    lip: [54, 53, 49],
    browDark: [36, 35, 32],
    browLight: [72, 70, 65],
    irisDark: [20, 21, 19],
    irisLight: [52, 57, 56],
    irisRim: [12, 12, 11],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [240, 315, -14],
      elbow: [248, 424, -14],
      wrist: [248, 676, -16],
      axis: [0.02, 0.0],
      rollCenter: [248, -14],
      inward: 0.04,
      reach: 0.0,
      flex: 0.65,
      twist: 0.1,
      hand: 0.15,
      toe: 90,
      sitPronation: 0.6,
      skipRollSquash: true,
    },
    leg: {
      hip: [109.5, 704, 0],
      knee: [109.5, 914, 0],
      ankle: [109.5, 1030, 0],
    },
    maxLegAdduction: 0,
    defaultCloseLegs: 0,
  },
  mecha2: {
    id: 'mecha2',
    name: 'Mecha Tático · Robótica V2',
    study: 'Estudo 05 · Robótica Avançada',
    summary:
      'Mecha humanoide tático 100% em gotas de tinta espaciais construído a partir do turnaround (Frente 0° e Perfil 90°), com placa peitoral angulada, jetpack dorsal com 4 propulsores, saia pélvica articulada anticolisão, cabeça rotativa com visor ciano e mãos robóticas de 5 dedos articulados.',
    pigmentUrl: '/assets/experiments/mecha2-pigment.bin',
    groupsUrl: '/assets/experiments/mecha2-groups.json',
    referenceUrl:
      '/assets/aistudio/media-generation-gera-a-imagem-de-um-mercha-rob-0-c16d2fc6-d9c2-4a4b-98b0-7020c8a42b6d_bd183dba.webp',
    referenceLabel: 'Mecha Tático Turnaround (0° · 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    isMecha: true,
    hasTacticalRobotics: true,
    headFocusY: 1.615,
    skin: [224, 217, 207],
    skinWarm: [192, 184, 174],
    lash: [20, 22, 26],
    lip: [48, 52, 58],
    browDark: [36, 38, 42],
    browLight: [78, 82, 88],
    irisDark: [30, 148, 210],
    irisLight: [164, 248, 255],
    irisRim: [16, 20, 24],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [154, 248, -4],
      elbow: [192, 405, -24],
      wrist: [218, 558, 32],
      axis: [0.02, 0.0],
      rollCenter: [218, 32],
      inward: 0.06,
      reach: 0.0,
      flex: 0.68,
      twist: 0.1,
      hand: 0.15,
      toe: 90,
      sitPronation: 0.72,
      skipRollSquash: true,
    },
    leg: {
      hip: [86, 540, 18],
      knee: [122, 756, 12],
      ankle: [165, 1020, 6],
    },
    customFingerOffsets: [
      ['Polegar', [[14, 18, 12], [11, 34, 20], [3, 47, 23], [-3, 56, 20]]],
      ['Indicador', [[15, 34, 10], [13, 52, 12], [5, 65, 9], [-2, 71, 4]]],
      ['Médio', [[14, 36, 0], [12, 56, 2], [3, 69, -1], [-4, 75, -5]]],
      ['Anelar', [[12, 35, -10], [9, 54, -8], [2, 66, -10], [-4, 71, -14]]],
      ['Mindinho', [[10, 32, -19], [6, 48, -17], [0, 59, -19], [-5, 64, -21]]],
    ],
    maxLegAdduction: 0,
    defaultCloseLegs: 0,
  },
  humanTex: {
    id: 'humanTex',
    name: 'Humano · PBR Realista (3D)',
    study: 'Estudo 05 · PBR Realista',
    summary:
      'Personagem humano 100% 3D procedural em iluminação PBR realista (SSS subcutâneo de pele, especular GGX, roupas esportivas 3D separadas com tecido fosco, rosto articulado e mãos/pés articulados).',
    pigmentUrl: '/assets/experiments/human-texture-pigment.bin',
    groupsUrl: '/assets/experiments/human-texture-groups.json',
    referenceUrl: '/assets/aistudio/teste_humano_folha1_d0226fa2.webp',
    referenceLabel: 'Referência Humana (Frente 0° · Perfil 90°)',
    floor: 1092,
    scale: 1,
    whole: true,
    paletteClean: false,
    photoHuman: true,
    hasOutfitLayers: true,
    headFocusY: 1.565,
    skin: [216, 170, 148],
    skinWarm: [164, 114, 92],
    lash: [48, 30, 24],
    lip: [176, 108, 96],
    browDark: [82, 54, 42],
    browLight: [116, 80, 62],
    irisDark: [42, 26, 20],
    irisLight: [108, 68, 44],
    irisRim: [28, 18, 14],
    irisReferenceBlend: 1,
    arm: {
      shoulder: [80, 320, -4],
      elbow: [101, 478, -8],
      wrist: [122, 614, 12],
      axis: [0.16, 0.08],
      rollCenter: [22, 10],
      inward: 0.22,
      reach: 0.16,
      flex: 0.68,
      twist: 0.14,
      hand: 0.14,
      toe: 94,
      sitPronation: 1.25,
      skipRollSquash: true,
    },
    leg: {
      hip: [46, 578, 4],
      knee: [44, 800, 2],
      ankle: [35, 1022, -12],
    },
    customFingerOffsets: [
      ['Polegar', [[24, 18, 4], [32, 28, 7], [39, 37, 9], [44.5, 45, 10]]],
      ['Indicador', [[17, 40, 4], [20.5, 58, 5], [23, 74, 5], [25, 86, 5]]],
      ['Médio', [[5, 43, 3], [6, 62, 4], [7, 78, 4], [8, 90.5, 4]]],
      ['Anelar', [[-5.5, 42, 2], [-5.5, 60, 3], [-5.5, 75, 3], [-5.5, 86, 3]]],
      ['Mindinho', [[-16, 37, 1], [-18.5, 53, 2], [-20.5, 65, 2], [-21.5, 75, 2]]],
    ],
    maxLegAdduction: 0.04,
    defaultCloseLegs: 0,
  },
  sora: {
    id: 'sora',
    name: 'Sora · Índigo (Completa)',
    study: 'Estudo 07 · Índigo 2.5.3D',
    summary:
      'Sora Índigo completa em nuvem de pigmentos 3D (840k pontos), rosto anime dinâmico com íris âmbar, cabelo bob índigo em 3 camadas com física de pontas, regata azul e shorts jeans.',
    pigmentUrl: '/assets/experiments/sora-pigment.bin',
    groupsUrl: '/assets/experiments/sora-groups.json',
    referenceUrl: soraSheetUrl,
    referenceLabel: 'Sora Índigo · Folha 3 Vistas (0° · 90° · 180°)',
    floor: 753,
    unit: 1.68 / 708,
    scale: 1.68,
    whole: true,
    paletteClean: false,
    useSoraNative: true,
    hasOutfitLayers: true,
    headFocusY: 1.515,
    skin: [251, 223, 204],
    skinWarm: [227, 173, 150],
    lash: [45, 26, 23],
    lip: [222, 132, 119],
    browDark: [34, 26, 35],
    browLight: [71, 60, 72],
    irisDark: [120, 68, 22],
    irisLight: [236, 178, 72],
    irisRim: [52, 30, 19],
    irisReferenceBlend: 0,
    arm: {
      shoulder: [(51 * (1.68 / 708)) / EXPERIMENT_UNIT, 1092 - ((753 - 196) * (1.68 / 708)) / EXPERIMENT_UNIT, (-5 * (1.68 / 708)) / EXPERIMENT_UNIT],
      elbow: [(87 * (1.68 / 708)) / EXPERIMENT_UNIT, 1092 - ((753 - 285) * (1.68 / 708)) / EXPERIMENT_UNIT, (-8 * (1.68 / 708)) / EXPERIMENT_UNIT],
      wrist: [(130 * (1.68 / 708)) / EXPERIMENT_UNIT, 1092 - ((753 - 361) * (1.68 / 708)) / EXPERIMENT_UNIT, (3 * (1.68 / 708)) / EXPERIMENT_UNIT],
      axis: [0.54, 0.14],
      rollCenter: [47, 12],
      inward: 0.29,
      reach: 0.04,
      flex: 0.679,
      twist: 0.62,
      hand: 0.145,
      toe: 96,
    },
    maxLegAdduction: 0,
    defaultCloseLegs: 0,
  },
};

export const smooth = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const bell = (x: number): number => Math.exp(-x * x);

export async function loadExperimentCloud(profile: ExperimentCharacterProfile) {
  const [binResp, groupsResp] = await Promise.all([fetch(profile.pigmentUrl), fetch(profile.groupsUrl)]);
  if (!binResp.ok) throw new Error(`Falha ao carregar pigmento (${binResp.status})`);
  if (!groupsResp.ok) throw new Error(`Falha ao carregar grupos (${groupsResp.status})`);
  const [buffer, groups] = await Promise.all([
    binResp.arrayBuffer(),
    groupsResp.json() as Promise<ExperimentGroup[]>,
  ]);
  const view = new DataView(buffer);
  const count = Math.floor(buffer.byteLength / 10);
  const rest = new Float32Array(count * 3);
  const base = new Uint8Array(count * 3);
  const size = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const off = i * 10;
    const v = i * 3;
    rest[v] = (view.getInt16(off, true) / 16) * EXPERIMENT_UNIT;
    rest[v + 1] = (view.getInt16(off + 2, true) / 16) * EXPERIMENT_UNIT;
    rest[v + 2] = (view.getInt16(off + 4, true) / 16) * EXPERIMENT_UNIT;
    base[v] = view.getUint8(off + 6);
    base[v + 1] = view.getUint8(off + 7);
    base[v + 2] = view.getUint8(off + 8);
    size[i] = view.getUint8(off + 9) * 0.023;
  }

  return { rest, base, size, groups };
}

export function cleanExperimentPalette(
  rest: Float32Array,
  base: Uint8Array,
  groups: ExperimentGroup[],
  profile: ExperimentCharacterProfile
) {
  if (!profile.paletteClean) return;
  for (const [name, start, end] of groups) {
    const torso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
    const leg = name.startsWith('Pernas');
    if (!(torso || leg || name.startsWith('Braços') || name.startsWith('Dedo '))) continue;
    for (let i = 3 * start; i < 3 * end; i += 3) {
      const x = Math.abs(rest[i]) / EXPERIMENT_UNIT;
      const y = 1092 - rest[i + 1] / EXPERIMENT_UNIT;
      const z = rest[i + 2] / EXPERIMENT_UNIT;
      const neck = 1 - smooth((y - 242) / 59);
      let cloth = 0;
      let hem = 0;
      if ((torso || leg) && y > 340 && y < 640) {
        let upper: number;
        let lower: number;
        if (y < 480) {
          const front = smooth((z + 38) / 94);
          upper = 374 + 0.0016 * x * x - front * (19 - 0.0008 * x * x);
          lower = 432 - 0.0008 * x * x - 2 * front;
        } else {
          const front = smooth((z + 49) / 107);
          upper = 540 + 15 * front - 0.002 * x * x;
          lower = 628 - (1 - front) * 0.006 * x * x - front * (Math.hypot(x, 14) - 14) * 0.92;
          lower = Math.max(lower, upper + 17);
        }
        const inset = Math.min(y - upper, lower - y);
        cloth = smooth((inset + 1.35) / 2.7);
        hem = 1 - smooth((inset - 0.6) / 2.8);
      }
      const red = 245 - 10 * neck;
      const green = 209 - 24 * neck;
      const blue = 184 - 23 * neck;
      base[i] = Math.round(red + cloth * (243 - 10 * hem - red));
      base[i + 1] = Math.round(green + cloth * (239 - 11 * hem - green));
      base[i + 2] = Math.round(blue + cloth * (235 - 11 * hem - blue));
    }
  }
}

// Catmull-Rom curve evaluator along hand-authored anatomical rails
function railCurve(keys: number[][], t: number): number[] {
  const n = keys.length - 1;
  const p = Math.min(1, Math.max(t, 0)) * n;
  const i = Math.min(n - 1, Math.floor(p));
  const f = p - i;
  const a = keys[Math.max(i - 1, 0)];
  const b = keys[i];
  const c = keys[i + 1];
  const d = keys[Math.min(i + 2, n)];
  return b.map(
    (v, k) =>
      v + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + f * (3 * (v - c[k]) + d[k] - a[k])))
  );
}

const footRails = [
  [28, 88, -15, 57, 88, -15, 1, 88, -32, 88],
  [27, 69, -14, 58, 69, -15, 2, 69, -33, 69],
  [25, 59, -12, 59, 56, -14, 5, 58, -35, 58],
  [26, 50, -10, 59, 48, -12, 10, 48, -38, 46],
  [27, 38, -9, 60, 36, -11, 19, 38, -41, 31],
  [26, 27, -9, 61, 25, -8, 27, 30, -43, 18],
  [26, 20, -7, 62, 16, -4, 34, 26, -40, 8],
  [25, 17, 0, 63, 10, 2, 38, 23, -31, 2],
  [25, 16, 9, 65, 8, 11, 42, 21, -17, 1],
  [24, 13, 19, 68, 7, 20, 45, 19, 1, 5],
  [23, 10, 31, 71, 6, 30, 48, 17, 19, 6],
  [23, 7, 43, 73, 6, 40, 50, 16, 36, 1.6],
  [24, 6, 52, 73, 6, 46, 54, 13, 47, 0.95],
  [26, 7, 56, 71, 6, 49, 57, 8, 54, 5],
];

const foldProfile = [[0], [0.51], [0.79], [0.94], [1], [0.95], [0.8], [0.55], [0]];
const transverseRail = [[-1], [-0.87], [-0.62], [-0.32], [0], [0.32], [0.62], [0.88], [1]];

function instepPoint(u: number, v: number, sole: boolean): [number, number, number] {
  const [l, lh, lz, r, rh, rz, dz, dh, pz, ph] = railCurve(footRails, v);
  const a = 2 * u - 1;
  const flank = railCurve([[0], [0.54], [0.84], [0.97], [1], [0.95], [0.81], [0.51], [0]], u)[0];
  const h = lh + (rh - lh) * u;
  const z = lz + (rz - lz) * u;
  const fore = smooth((v - 0.64) / 0.32);
  const arch = bell((v - 0.69) / 0.105) * bell((u - 0.23) / 0.195);
  const hallux = bell((u - 0.19) / 0.18) * fore;
  const ankle = smooth((0.44 - v) / 0.27);
  const width = railCurve([[0], [0.041], [0.177], [0.34], [0.5], [0.67], [0.825], [0.951], [1]], u)[0];
  const x = l + (r - l) * width;
  const height =
    h +
    flank * ((sole ? ph : dh) - h) +
    flank * (sole ? arch * 7.4 : hallux * 3.1 + bell((v - 0.48) / 0.14) * bell((u - 0.36) / 0.24) * 3);
  const front =
    z +
    flank * ((sole ? pz : dz) - z) +
    fore * (1 - a * a) * (1.4 - 4.3 * a) +
    ankle * (sole ? -1 : 1) * 0.8 * bell((u - 0.38) / 0.18) * flank;
  const ankleShape = sole
    ? [
        [28, -15],
        [36, -30],
        [51, -32.6],
        [57, -15],
      ]
    : [
        [28, -15],
        [33, -3],
        [43, 0.85],
        [53, -4],
        [57, -15],
      ];
  const joint = railCurve(ankleShape, u);
  const b = smooth((v - 0.032) / 0.186);
  const zz = joint[1] + b * (front - joint[1]);
  return [joint[0] + b * (x - joint[0]), 1092 - Math.max(1, height), zz];
}

const toeSpecs = [
  [30.45, 30.4, 46, 79, 6.85, 15.7, 12.2, 0.68],
  [42.4, 42.9, 48, 78.2, 5.12, 14.8, 10.9, 0.63],
  [52.7, 53.5, 47, 74, 4.65, 13.9, 10.2, 0.61],
  [61.4, 61.8, 44, 69, 4.23, 12.8, 9.4, 0.59],
  [69.2, 69.4, 40, 63.5, 3.7, 11.8, 8.1, 0.56],
];

const fingerSpecs = [
  [
    [161, 592, 32, 5, 4],
    [174, 594, 34, 7.6, 7.2],
    [184, 601, 37, 7, 6.5],
    [190, 607, 40, 5, 4.9],
    [196, 612, 42, 4.4, 4.2],
    [202, 615.6, 43, 3.9, 3.6],
    [206.2, 617.1, 43.4, 2.5, 2.2],
    [207.7, 617.3, 43.6, 0, 0],
  ],
  [
    [180, 622, 36, 6.7, 5.3],
    [185, 630, 37, 6, 5.3],
    [190.9, 640, 38, 5.2, 4.6],
    [194, 646, 39, 4.8, 4.7],
    [197.5, 652, 41.2, 4.4, 4.3],
    [199.2, 657.5, 43.5, 3.7, 3.7],
    [200, 660, 44.6, 2.2, 2.1],
    [200.3, 660.9, 45, 0, 0],
  ],
  [
    [172, 624, 36, 6.2, 5.5],
    [175, 635, 36, 5.5, 5.2],
    [177.5, 646, 37, 4.85, 4.6],
    [180, 654, 39.5, 4.7, 4.45],
    [182, 661, 41, 4.27, 4.1],
    [183.7, 667, 42.6, 4, 3.8],
    [184, 670.6, 43, 2.3, 2.3],
    [184, 671.8, 43.3, 0, 0],
  ],
  [
    [162, 624, 36, 5.8, 5.3],
    [164, 635, 36, 5.1, 5],
    [165, 645, 37, 4.6, 4.5],
    [165.6, 653, 38.3, 4.3, 4.1],
    [166.1, 660, 40.3, 4.1, 3.9],
    [166.7, 666.5, 42.2, 3.8, 3.7],
    [167, 669.6, 43.4, 2.4, 2],
    [167, 670.9, 43.7, 0, 0],
  ],
  [
    [154, 624, 37, 4.9, 4.6],
    [152.3, 632, 37.5, 4.3, 4.1],
    [150.6, 640, 38.5, 3.85, 3.9],
    [149.9, 645, 39.8, 3.6, 3.8],
    [149.1, 651, 41.3, 3.4, 3.25],
    [148.5, 656, 43, 3.05, 3],
    [148, 659, 44.6, 1.9, 1.95],
    [148, 660, 45, 0, 0],
  ],
];

function fingerPoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [x, y, z, w, h] = railCurve(fingerSpecs[id], v);
  const edge = railCurve(transverseRail, u)[0];
  const f = railCurve(foldProfile, u)[0];
  const angle =
    id === 0
      ? railCurve([[0.94], [0.98], [0.81], [0.83], [0.96], [1.19], [1.37], [1.42]], v)[0]
      : Math.atan([0, 0.36, 0.17, 0.04, -0.11][id] * smooth(v / 0.24));
  const taper = id === 0 ? 1 : 1 - 0.16 * smooth((v - 0.1) / 0.24);
  const across = w * edge * taper;
  const groove = 0.24 * bell((v - 0.48) / 0.036) + 0.15 * bell((v - 0.25) / 0.03);
  return [
    x + Math.cos(angle) * across,
    y - Math.sin(angle) * across,
    z + (dorsal ? -1 : 1) * f * (h * taper - groove) + across * (id === 0 ? 0.28 : 0.06),
  ];
}

const palmRailRows = [
  [139, 168, 566, 21, 33, 6],
  [142, 170, 582, 25, 36, 10],
  [145, 179, 592, 29, 39, 16],
  [147, 186, 602, 31, 42, 20],
  [149, 188, 611, 33, 43, 22],
  [149, 187, 622, 35, 44, 26],
  [149, 186, 630, 36, 42.5, 29],
  [151, 184, 634, 37, 41, 32],
];

function palmPoint(u: number, v: number, dorsal: boolean): [number, number, number] {
  const [a, b, y, z, front, back] = railCurve(palmRailRows, v);
  const x0 = 135 + (y - 566) * 0.43;
  const x1 = 163.1 + (y - 566) * 0.4;
  const seam = smooth((v - 0.02) / 0.19);
  const x = a + (b - a) * ((railCurve(transverseRail, u)[0] + 1) / 2);
  const knuckle =
    bell((x - 153) / 3) + bell((x - 164) / 3) + bell((x - 174) / 3) + bell((x - 183) / 3);
  const pad = bell((x - 174) / 8) * bell((y - 608) / 10);
  const amount = railCurve(foldProfile, u)[0];
  const d = dorsal ? back - 1.3 * knuckle * bell((y - 625) / 6) : front + 2.4 * pad;
  const wristX = x0 + (x1 - x0) * u;
  const wristZ = dorsal
    ? railCurve([[19], [6.8], [5.5], [20]], u)[0] + (y - 566) * 0.32
    : railCurve([[19], [30], [32.8], [28], [18]], u)[0] + (y - 566) * 0.22;
  return mix3(
    [wristX, y, wristZ],
    [x, y + (knuckle - 1) * 3 * smooth((v - 0.76) / 0.24), z + (d - z) * amount],
    seam
  );
}

function toePoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [baseX, tip, web, end, w, root, distal] = toeSpecs[id];
  const a = railCurve(transverseRail, u)[0];
  const f = railCurve(foldProfile, u)[0];
  const [p, width, top, low] = railCurve(
    [
      [0, 1.18, root, 4],
      [0.23, 1.06, root - 0.8, 1.7],
      [0.42, 0.94, distal + 0.5, 2.5],
      [0.57, 0.86, distal + 1.2, 2.6],
      [0.68, 0.86, distal, 1.6],
      [0.82, 0.87, distal - 0.35, 1],
      [0.94, 0.72, distal - 1.25, 1.55],
      [0.986, 0.4, distal * 0.73, 2.9],
      [1, 0, distal * 0.45, distal * 0.45],
    ],
    v
  );
  const z = web + (end - web) * p - a * width * (id === 0 ? -0.4 : 0.35);
  let x = baseX + (tip - baseX) * p + w * width * a;
  if (id > 0) {
    const rails = [38, 47.85, 56.9, 65.1, 72.4];
    const drift = 0.034 * (z - 60);
    const packed = rails[id - 1] + 0.14 + (rails[id] - rails[id - 1] - 0.28) * ((a + 1) / 2) + drift;
    const blend = smooth((z - 48) / 7) * (1 - smooth((p - 0.84) / 0.16));
    x += (packed - x) * blend;
  }
  const side = low + (top - low) * (0.43 - 0.05 * a);
  const height = side + ((dorsal ? top : low) - side) * f;
  return [x, 1092 - Math.max(1, height), z];
}

export interface ExtremityPartMeta {
  name: string;
  start: number;
  end: number;
  side: number;
  n: number;
  m: number;
}

export function buildExperimentExtremities(
  skin: [number, number, number],
  warm: [number, number, number],
  extremityPose?: ExperimentExtremityPose
) {
  const coords: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const groups: ExperimentGroup[] = [];
  const parts: ExtremityPartMeta[] = [];

  const armAngle = extremityPose?.armRotateZ ?? 0;
  const armPivot = extremityPose?.armPivot ?? [76, 326];
  const armZDrop = extremityPose?.armZDrop ?? 0;
  const ca = Math.cos(armAngle);
  const sa = Math.sin(armAngle);
  const transformHand = ([x, y, z]: [number, number, number]): [number, number, number] => {
    if (!armAngle || y <= armPivot[1]) return [x, y, z];
    const rx = x - armPivot[0];
    const ry = y - armPivot[1];
    return [
      armPivot[0] + rx * ca + ry * sa,
      armPivot[1] - rx * sa + ry * ca,
      z - armZDrop * Math.min(1, (y - armPivot[1]) / 256),
    ];
  };

  const footShift = extremityPose?.footShiftX ?? 0;
  const footAnkleShift = extremityPose?.footAnkleShiftX ?? footShift;
  const footYaw = extremityPose?.footYaw ?? 0;
  const cy = Math.cos(footYaw);
  const sy = Math.sin(footYaw);
  const anklePivotX = 42 + footShift;
  const anklePivotZ = -15;
  const transformFoot = ([x, y, z]: [number, number, number]): [number, number, number] => {
    if (!footShift && !footYaw) return [x, y, z];
    const shift = lerp(footAnkleShift, footShift, smooth((y - 1004) / 24));
    const sx = x + shift;
    if (!footYaw) return [sx, y, z];
    const blend = smooth((y - 1018) / 36);
    const dx = sx - anklePivotX;
    const dz = z - anklePivotZ;
    return [
      sx + blend * (dx * cy - dz * sy - dx),
      y,
      z + blend * (dx * sy + dz * cy - dz),
    ];
  };

  function patch(
    name: string,
    side: number,
    n: number,
    m: number,
    fn: (u: number, v: number) => [number, number, number],
    color: (u: number, v: number) => [number, number, number]
  ) {
    const start = coords.length / 3;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const u = i / n;
        const v = j / m;
        const k = coords.length / 3;
        const [x, y, z] = fn(u, v);
        coords.push(x * side * EXPERIMENT_UNIT, (1092 - y) * EXPERIMENT_UNIT, z * EXPERIMENT_UNIT);
        const c = color(u, v);
        colors.push(Math.round(c[0]), Math.round(c[1]), Math.round(c[2]));
        if (i && j) indices.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1);
      }
    }
    parts.push({ name, start, end: coords.length / 3, side, n, m });
  }

  function nail(
    id: number,
    side: number,
    hand: boolean,
    fn: (u: number, v: number) => [number, number, number]
  ) {
    const width = hand ? [0.51, 0.49, 0.51, 0.5, 0.48][id] : toeSpecs[id][7] * (id === 0 ? 1 : 0.9);
    const root = hand ? (id === 0 ? 0.604 : 0.59) : id === 0 ? 0.543 : 0.605;
    const tip = hand ? 0.778 : 0.814;
    const surface = (u: number, v: number): [number, number, number] => {
      const a = 2 * u - 1;
      const round = 0.78 + 0.22 * smooth(v / 0.21) - 0.12 * smooth((v - 0.8) / 0.2);
      const t = root + (tip - root) * v + (0.043 - 0.062 * v) * a * a;
      const p = fn(0.5 + 0.5 * width * a * round, t);
      const rise =
        -0.1 +
        smooth(Math.min(1 - Math.abs(a), v * 2, (1 - v) * 2) / 0.14) *
          (0.23 + 0.36 * (1 - a * a) * (0.8 + 0.2 * bell((v - 0.42) / 0.39)));
      p[hand ? 2 : 1] -= rise * (hand ? 0.64 : 1);
      return hand ? transformHand(p) : transformFoot(p);
    };
    patch(
      hand ? 'unha da mão' : 'unha do pé',
      side,
      18,
      23,
      surface,
      (u, v) => {
        const edge = smooth((Math.abs(2 * u - 1) - 0.74) / 0.26);
        const rim = Math.max(edge, 1 - smooth(v / 0.095));
        const plate = mix3([222, 149, 140], [249, 192, 179], smooth(v / 0.82));
        const tint = mix3(plate, [255, 221, 204], 0.69 * bell((v - 0.14) / 0.09) * bell((u - 0.5) / 0.34));
        const highlight = 0.76 * bell((u - 0.32) / 0.074) * bell((v - 0.55) / 0.23);
        const band = smooth((v - 0.8 - 0.043 * bell((u - 0.5) / 0.36)) / 0.045);
        return mix3(
          mix3(mix3(tint, [255, 243, 228], highlight), [255, 240, 222], band),
          [193, 124, 111],
          rim * (hand ? 0.45 : 0.73)
        );
      }
    );
  }

  for (const side of [1, -1]) {
    let start = coords.length / 3;
    if (!extremityPose?.skipFeet) {
      for (const sole of [false, true]) {
        patch(
          sole ? 'planta' : 'peito do pé',
          side,
          40,
          65,
          (u, v) => transformFoot(instepPoint(u, v, sole)),
          (_u, v) => mix3(skin, warm, sole ? 0.33 * smooth((v - 0.31) / 0.3) : 0.13 * bell((v - 0.84) / 0.1))
        );
      }
      patch(
        'base dos dedos',
        side,
        40,
        4,
        (u, v) => transformFoot(mix3(instepPoint(u, 1, false), instepPoint(u, 1, true), v)),
        () => skin
      );
      for (let id = 0; id < 5; id++) {
        for (const top of [false, true]) {
          patch(
            `dedo do pé ${id}`,
            side,
            18,
            32,
            (u, v) => transformFoot(toePoint(id, u, v, top)),
            (u, v) => mix3(skin, warm, 0.26 * v + 0.29 * bell((v - 0.51) / 0.027) * bell((u - 0.5) / 0.37))
          );
        }
        nail(id, side, false, (u, v) => toePoint(id, u, v, true));
      }
      groups.push(['Pernas · pés', start, coords.length / 3]);
    }

    start = coords.length / 3;
    for (const top of [false, true]) {
      patch(
        'palma',
        side,
        44,
        48,
        (u, v) => transformHand(palmPoint(u, v, top)),
        (u, v) => {
          const crease = top
            ? 0.1 * bell((v - 0.86) / 0.037)
            : 0.32 * bell((v - 0.715 + 0.085 * u) / 0.017) + 0.19 * bell((v - 0.58 + 0.1 * u) / 0.024);
          return mix3(skin, warm, crease * bell((u - 0.5) / 0.36));
        }
      );
    }
    patch(
      'entre os dedos',
      side,
      44,
      4,
      (u, v) => transformHand(mix3(palmPoint(u, 1, false), palmPoint(u, 1, true), v)),
      () => skin
    );
    for (let id = 0; id < 5; id++) {
      for (const top of [false, true]) {
        patch(
          `dedo da mão ${id}`,
          side,
          20,
          42,
          (u, v) => transformHand(fingerPoint(id, u, v, top)),
          (u, v) =>
            mix3(
              skin,
              warm,
              0.19 * v + 0.38 * (bell((v - 0.48) / 0.021) + 0.63 * bell((v - 0.25) / 0.023)) * bell((u - 0.5) / 0.45)
            )
        );
      }
      nail(id, side, true, (u, v) => fingerPoint(id, u, v, true));
    }
    groups.push(['Dedo · mãos', start, coords.length / 3]);
  }

  return { rest: new Float32Array(coords), base: new Uint8Array(colors), indices, groups, parts };
}

export function attachExperimentDetails(
  original: Float32Array,
  pigment: Uint8Array,
  sizes: Float32Array,
  groups: ExperimentGroup[],
  profile: ExperimentCharacterProfile
) {
  if (profile.isMecha || profile.photoHuman) {
    return {
      rest: original,
      base: pigment,
      size: sizes,
      bones: groups,
      extra: {
        rest: new Float32Array(0),
        base: new Uint8Array(0),
        indices: [] as number[],
        groups: [] as ExperimentGroup[],
        parts: [] as ExtremityPartMeta[],
      },
      start: original.length / 3,
    };
  }
  const extra = profile.useMaleExtremities
    ? buildMaleExtremitiesV1(profile.skin, profile.skinWarm)
    : profile.useFemaleExtremities
      ? buildFemaleExtremitiesV1(profile.skin, profile.skinWarm)
      : buildExperimentExtremities(profile.skin, profile.skinWarm, profile.extremityPose);
  const start = original.length / 3;
  const rest = new Float32Array(original.length + extra.rest.length);
  const base = new Uint8Array(rest.length);
  const size = new Float32Array(rest.length / 3);
  rest.set(original);
  rest.set(extra.rest, original.length);
  base.set(pigment);
  base.set(extra.base, pigment.length);
  size.set(sizes);
  size.fill(1, start);
  const armAngle = profile.extremityPose?.armRotateZ ?? 0;
  const [armPx, armPy] = profile.extremityPose?.armPivot ?? [76, 326];
  const armCa = Math.cos(armAngle);
  const armSa = Math.sin(armAngle);
  const customExtremities = Boolean(profile.useMaleExtremities || profile.useFemaleExtremities);
  for (const [zone, a, b] of groups) {
    if (zone.startsWith('Dedo')) size.fill(0, a, b);
    if (zone.startsWith('Braços')) {
      for (let i = a; i < b; i++) {
        if (customExtremities) {
          if (rest[3 * i + 1] < 534 * EXPERIMENT_UNIT) size[i] = 0;
        } else if (!armAngle) {
          if (rest[3 * i + 1] < 515 * EXPERIMENT_UNIT) size[i] = 0;
        } else {
          const gx = Math.abs(rest[3 * i]) / EXPERIMENT_UNIT;
          const gy = 1092 - rest[3 * i + 1] / EXPERIMENT_UNIT;
          const uy = armPy + (gx - armPx) * armSa + (gy - armPy) * armCa;
          if (uy > 572) size[i] = 0;
        }
      }
    }
    if (zone.startsWith('Pernas') && !profile.extremityPose?.skipFeet) {
      const ankleCutoff = customExtremities ? 68 : 77;
      for (let i = a; i < b; i++) if (rest[3 * i + 1] < ankleCutoff * EXPERIMENT_UNIT) size[i] = 0;
    }
  }
  const bones = groups.concat(extra.groups.map(([name, i, j]) => [name, start + i, start + j] as ExperimentGroup));
  return { rest, base, size, bones, extra, start };
}

export function createIdentitySampler(
  rest: Float32Array,
  base: Uint8Array,
  groups: ExperimentGroup[],
  fallbackSkin: [number, number, number]
) {
  const W = 153;
  const H = 183;
  const grid = new Float32Array(W * H * 4);
  for (const [name, start, end] of groups) {
    if (name !== 'Rosto') continue;
    for (let i = start * 3; i < end * 3; i += 3) {
      const u = 76 + rest[i] / EXPERIMENT_UNIT / 0.842;
      const v = 119 + (971 - rest[i + 1] / EXPERIMENT_UNIT) * 1.184 - 115;
      for (let x = Math.floor(u); x <= Math.ceil(u); x++) {
        if (x < 0 || x >= W) continue;
        for (let y = Math.floor(v); y <= Math.ceil(v); y++) {
          if (y < 0 || y >= H) continue;
          const p = 4 * (x + y * W);
          const w = (1 - Math.abs(x - u)) * (1 - Math.abs(y - v));
          for (let k = 0; k < 3; k++) grid[p + k] += base[i + k] * w;
          grid[p + 3] += w;
        }
      }
    }
  }
  return function sample(x: number, y: number): [number, number, number] {
    const u = x + 76;
    const v = y - 115;
    const c: [number, number, number] = [0, 0, 0];
    let weight = 0;
    for (let a = Math.floor(u); a <= Math.ceil(u); a++) {
      if (a < 0 || a >= W) continue;
      for (let b = Math.floor(v); b <= Math.ceil(v); b++) {
        if (b < 0 || b >= H) continue;
        const p = 4 * (a + W * b);
        const w = (1 - Math.abs(u - a)) * (1 - Math.abs(v - b));
        if (!grid[p + 3]) continue;
        for (let k = 0; k < 3; k++) c[k] += (grid[p + k] * w) / grid[p + 3];
        weight += w;
      }
    }
    return weight ? [c[0] / weight, c[1] / weight, c[2] / weight] : [...fallbackSkin];
  };
}

export interface DepthSampler {
  (x: number, y: number): number;
  original: (x: number, y: number) => [number, number, number];
}

export function prepareExperimentHead(
  rest: Float32Array,
  base: Uint8Array,
  groups: ExperimentGroup[],
  size: Float32Array,
  profile: ExperimentCharacterProfile
): DepthSampler {
  if (profile.isMecha) {
    const noopZ = ((_x: number, _y: number) => 0) as DepthSampler;
    noopZ.original = () => [...profile.skin];
    return noopZ;
  }
  if (profile.photoHuman) {
    // Direct (gx, gy, gz) photographic sampler: preserves eyebrows, nose, freckles, ears, and skull,
    // and carves only the exact 3D eye sockets and oral opening for real articulated facial patches.
    const floorY = profile.floor;
    const CW = 209; // gx in [-52, 52] at 0.5 step
    const CH = 281; // gy in [120, 260] at 0.5 step
    const colR = new Float32Array(CW * CH);
    const colG = new Float32Array(CW * CH);
    const colB = new Float32Array(CW * CH);
    const colW = new Float32Array(CW * CH);

    const DW = 105; // |gx| in [0, 52] at 0.5 step
    const DH = 281; // gy in [120, 260] at 0.5 step
    const depthGrid = new Float32Array(DW * DH);
    const depthW = new Float32Array(DW * DH);

    for (const [name, start, end] of groups) {
      if (name !== 'Rosto') continue;
      for (let i = start; i < end; i++) {
        const j = i * 3;
        const gx = rest[j] / EXPERIMENT_UNIT;
        const gy = floorY - rest[j + 1] / EXPERIMENT_UNIT;
        const gz = rest[j + 2] / EXPERIMENT_UNIT;
        const xAbs = Math.abs(gx);

        const cx = (gx + 52) * 2;
        const cy = (gy - 120) * 2;
        if (cx >= 0 && cx <= CW - 1 && cy >= 0 && cy <= CH - 1) {
          const ix0 = Math.floor(cx);
          const iy0 = Math.floor(cy);
          const fx = cx - ix0;
          const fy = cy - iy0;
          for (let ox = 0; ox <= 1; ox++) {
            const ix = ix0 + ox;
            if (ix < 0 || ix >= CW) continue;
            const wx = ox === 0 ? 1 - fx : fx;
            for (let oy = 0; oy <= 1; oy++) {
              const iy = iy0 + oy;
              if (iy < 0 || iy >= CH) continue;
              const w = wx * (oy === 0 ? 1 - fy : fy);
              const idx = ix + iy * CW;
              colR[idx] += w * base[j];
              colG[idx] += w * base[j + 1];
              colB[idx] += w * base[j + 2];
              colW[idx] += w;
            }
          }
        }

        const dx = xAbs * 2;
        if (dx >= 0 && dx <= DW - 1 && cy >= 0 && cy <= DH - 1) {
          const ix0 = Math.floor(dx);
          const iy0 = Math.floor(cy);
          const fx = dx - ix0;
          const fy = cy - iy0;
          for (let ox = 0; ox <= 1; ox++) {
            const ix = ix0 + ox;
            if (ix < 0 || ix >= DW) continue;
            const wx = ox === 0 ? 1 - fx : fx;
            for (let oy = 0; oy <= 1; oy++) {
              const iy = iy0 + oy;
              if (iy < 0 || iy >= DH) continue;
              const w = wx * (oy === 0 ? 1 - fy : fy);
              const idx = ix + iy * DW;
              depthGrid[idx] += w * gz;
              depthW[idx] += w;
            }
          }
        }

        // Carve only eye sockets (below photographic eyebrows) and mouth opening (keep rounded chin solid!)
        if (
          (xAbs > 9.6 && xAbs < 29.4 && gy > 179.2 && gy < 190.8) ||
          (xAbs < 16.0 && gy > 217.4 && gy < 236.6)
        ) {
          size[i] = 0;
        }
      }
    }

    for (let i = 0; i < CW * CH; i++) {
      if (colW[i] > 1e-4) {
        colR[i] /= colW[i];
        colG[i] /= colW[i];
        colB[i] /= colW[i];
      }
    }
    for (let i = 0; i < DW * DH; i++) {
      if (depthW[i] > 1e-4) depthGrid[i] /= depthW[i];
    }

    // Fill sparse grid cells via short neighbor diffusion so Z and original never hit zero
    for (let pass = 0; pass < 6; pass++) {
      for (let iy = 1; iy < CH - 1; iy++) {
        for (let ix = 1; ix < CW - 1; ix++) {
          const idx = ix + iy * CW;
          if (colW[idx] > 1e-4) continue;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let cnt = 0;
          for (const d of [-1, 1, -CW, CW]) {
            if (colW[idx + d] > 1e-4) {
              sr += colR[idx + d];
              sg += colG[idx + d];
              sb += colB[idx + d];
              cnt++;
            }
          }
          if (cnt > 0) {
            colR[idx] = sr / cnt;
            colG[idx] = sg / cnt;
            colB[idx] = sb / cnt;
            colW[idx] = 1;
          }
        }
      }
      for (let iy = 1; iy < DH - 1; iy++) {
        for (let ix = 0; ix < DW - 1; ix++) {
          const idx = ix + iy * DW;
          if (depthW[idx] > 1e-4) continue;
          let sz = 0;
          let cnt = 0;
          if (ix > 0 && depthW[idx - 1] > 1e-4) {
            sz += depthGrid[idx - 1];
            cnt++;
          }
          if (depthW[idx + 1] > 1e-4) {
            sz += depthGrid[idx + 1];
            cnt++;
          }
          if (depthW[idx - DW] > 1e-4) {
            sz += depthGrid[idx - DW];
            cnt++;
          }
          if (depthW[idx + DW] > 1e-4) {
            sz += depthGrid[idx + DW];
            cnt++;
          }
          if (cnt > 0) {
            depthGrid[idx] = sz / cnt;
            depthW[idx] = 1;
          }
        }
      }
    }

    const photoZ = ((x: number, y: number): number => {
      const dx = Math.max(0, Math.min(DW - 1.001, Math.abs(x) * 2));
      const dy = Math.max(0, Math.min(DH - 1.001, (y - 120) * 2));
      const ix = Math.floor(dx);
      const iy = Math.floor(dy);
      const fx = dx - ix;
      const fy = dy - iy;
      const k = ix + iy * DW;
      return lerp(
        lerp(depthGrid[k], depthGrid[k + 1], fx),
        lerp(depthGrid[k + DW], depthGrid[k + DW + 1], fx),
        fy
      );
    }) as DepthSampler;

    photoZ.original = (x: number, y: number): [number, number, number] => {
      const cx = Math.max(0, Math.min(CW - 1.001, (x + 52) * 2));
      const cy = Math.max(0, Math.min(CH - 1.001, (y - 120) * 2));
      const ix = Math.floor(cx);
      const iy = Math.floor(cy);
      const fx = cx - ix;
      const fy = cy - iy;
      const k = ix + iy * CW;
      if (colW[k] <= 1e-4) return [...profile.skin];
      const r = lerp(lerp(colR[k], colR[k + 1], fx), lerp(colR[k + CW], colR[k + CW + 1], fx), fy);
      const g = lerp(lerp(colG[k], colG[k + 1], fx), lerp(colG[k + CW], colG[k + CW + 1], fx), fy);
      const b = lerp(lerp(colB[k], colB[k + 1], fx), lerp(colB[k + CW], colB[k + CW + 1], fx), fy);
      return [r, g, b];
    };
    return photoZ;
  }
  const original = createIdentitySampler(rest, base, groups, profile.skin);
  const W = 64;
  const H = 300;
  const depth = new Float32Array(W * H);
  const weight = new Float32Array(W * H);
  const skullLower = profile.skinWarm.map((c, k) => lerp(profile.skin[k], c, 0.28)) as [
    number,
    number,
    number
  ];

  const isAnimeElf = profile.faceStyle === 'animeElf';
  const isAnimeMale = profile.faceStyle === 'animeMale';
  const isAnimeFemaleFresh = profile.faceStyle === 'animeFemaleFresh';
  const faceOffsetY = profile.faceOffsetY ?? 0;
  for (const [name, start, end] of groups) {
    if (!['Rosto', 'Crânio', 'Orelhas'].includes(name)) continue;
    for (let i = start; i < end; i++) {
      const j = i * 3;
      const x = Math.abs(rest[j]) / EXPERIMENT_UNIT / 0.842;
      const v = 119 + (971 - rest[j + 1] / EXPERIMENT_UNIT - faceOffsetY) * 1.184;
      const z = rest[j + 2] / EXPERIMENT_UNIT;
      if (name === 'Orelhas') {
        size[i] = 0;
        continue;
      }
      const ink: [number, number, number] = [base[j], base[j + 1], base[j + 2]];
      if (isAnimeElf || isAnimeMale || isAnimeFemaleFresh) {
        if (name === 'Crânio') {
          const blendedHead = mix3(profile.skin, skullLower, smooth((v - 258) / 30));
          base[j] = blendedHead[0];
          base[j + 1] = blendedHead[1];
          base[j + 2] = blendedHead[2];
          continue;
        }
        for (let a = Math.floor(x); a <= Math.ceil(x) && a < W; a++) {
          if (a < 0) continue;
          for (let b = Math.floor(v); b <= Math.ceil(v) && b < H; b++) {
            if (b < 0) continue;
            const w = (1 - Math.abs(x - a)) * (1 - Math.abs(v - b));
            depth[a + b * W] += w * z;
            weight[a + b * W] += w;
          }
        }
        if (isAnimeMale) {
          if ((x > 8.5 && x < 43.0 && v > 184 && v < 222.8) || (x < 17.0 && v > 244 && v < 268)) {
            size[i] = 0;
          }
          if (v > 214 && v < 244) {
            const bridge = bell((x - 1.2) / 2.0) * bell((v - 226) / 8.5);
            const tip = bell(x / 2.2) * bell((v - 232.7) / 2.8);
            rest[j + 2] += EXPERIMENT_UNIT * (0.75 * tip + 0.32 * bridge);
            const underTip = bell(x / 2.5) * bell((v - 237.4) / 1.7);
            const sideBridge = rest[j] > 0 ? bell((x - 2.3) / 1.3) * bell((v - 227) / 7.5) * 0.24 : 0;
            const noseTint = mix3(ink, [172, 122, 92], Math.min(0.62, underTip * 0.44 + sideBridge));
            base[j] = noseTint[0];
            base[j + 1] = noseTint[1];
            base[j + 2] = noseTint[2];
          }
        } else if (isAnimeFemaleFresh) {
          if ((x > 8.5 && x < 48.0 && v > 185 && v < 225) || (x < 14.5 && v > 246 && v < 269)) {
            size[i] = 0;
          }
          if (v > 220 && v < 245) {
            const bridge = bell((x - 1.0) / 1.6) * bell((v - 229) / 7.0);
            const tip = bell(x / 1.9) * bell((v - 235.0) / 2.6);
            rest[j + 2] += EXPERIMENT_UNIT * (0.64 * tip + 0.24 * bridge);
            const underTip = bell(x / 2.0) * bell((v - 238.2) / 1.35);
            const sideBridge = rest[j] > 0 ? bell((x - 1.8) / 1.0) * bell((v - 229) / 6.0) * 0.18 : 0;
            const noseTint = mix3(ink, [202, 152, 132], Math.min(0.45, underTip * 0.34 + sideBridge));
            base[j] = noseTint[0];
            base[j + 1] = noseTint[1];
            base[j + 2] = noseTint[2];
          }
        } else {
          if ((x > 9 && x < 51 && v > 188 && v < 228) || (x < 14.5 && v > 246 && v < 271)) {
            size[i] = 0;
          }
          if (v > 224 && v < 248) {
            const tip = bell(x / 2.0) * bell((v - 236.2) / 2.8);
            rest[j + 2] += EXPERIMENT_UNIT * 0.68 * tip;
            const underTip = bell(x / 1.9) * bell((v - 238.8) / 1.35);
            const noseTint = mix3(ink, [190, 150, 134], underTip * 0.34);
            base[j] = noseTint[0];
            base[j + 1] = noseTint[1];
            base[j + 2] = noseTint[2];
          }
        }
        continue;
      }

      const blendedHead = mix3(profile.skin, skullLower, smooth((v - 270) / 25));
      base[j] = blendedHead[0];
      base[j + 1] = blendedHead[1];
      base[j + 2] = blendedHead[2];

      if (name === 'Crânio' && v > 264) {
        const t = smooth((v - 264) / 26);
        rest[j + 1] += EXPERIMENT_UNIT * t * 0.16 * x;
        rest[j + 2] += EXPERIMENT_UNIT * t * 1.1;
      }
      if (name !== 'Rosto') continue;

      for (let a = Math.floor(x); a <= Math.ceil(x) && a < W; a++) {
        for (let b = Math.floor(v); b <= Math.ceil(v) && b < H; b++) {
          const w = (1 - Math.abs(x - a)) * (1 - Math.abs(v - b));
          depth[a + b * W] += w * z;
          weight[a + b * W] += w;
        }
      }
      if ((x > 10 && x < 50 && v > 182 && v < 231) || (x < 17 && v > 252 && v < 279)) {
        size[i] = 0;
      }
      if (v > 222 && v < 252) {
        const ala = bell((x - 4) / 2.4) * bell((v - 246) / 2.4);
        rest[j + 2] += EXPERIMENT_UNIT * (1.6 * ala - 1.9 * bell(x / 2.8) * bell((v - 236) / 5));
        const noseCol = mix3(profile.skin, ink, 0.95 * bell(x / 9));
        base[j] = noseCol[0];
        base[j + 1] = noseCol[1];
        base[j + 2] = noseCol[2];
      }
      if (v > 264) {
        const t = smooth((v - 264) / 26);
        rest[j + 1] += EXPERIMENT_UNIT * t * 0.16 * x;
        rest[j + 2] += EXPERIMENT_UNIT * t * 1.1;
      }
      if (v < 175 && ink[0] > 248) {
        const topCol = mix3(profile.skin, ink, 0.55);
        base[j] = topCol[0];
        base[j + 1] = topCol[1];
        base[j + 2] = topCol[2];
      }
    }
  }

  for (let i = 0; i < depth.length; i++) if (weight[i]) depth[i] /= weight[i];

  const Z = ((x: number, y: number): number => {
    const ax = Math.max(0, Math.min(W - 1.001, Math.abs(x)));
    const ay = Math.max(0, Math.min(H - 1.001, y));
    const i = Math.floor(ax);
    const j = Math.floor(ay);
    const k = i + j * W;
    return lerp(lerp(depth[k], depth[k + 1], ax - i), lerp(depth[k + W], depth[k + W + 1], ax - i), ay - j);
  }) as DepthSampler;
  Z.original = original;
  return Z;
}

const earLandmarks = [
  [[44,194,11,0],[45,193,9,0],[46,193,7,0],[46,192,5,0],[46,192,3,0],[46,192,1,0],[46,192,-1,0],[45,193,-3,0],[44,193,-4,0],[43,194,-5,0]],
  [[45,199,13,0],[48,198,10,0],[49,197,8,.03],[50,196,5,.04],[51,195,3,.06],[51,194,1,.05],[51,194,-2,.02],[50,195,-4,.02],[48,196,-6,.03],[44,197,-7,0]],
  [[44,204,14,0],[48,203,10,0],[49,202,7,.08],[50,201,5,.14],[52,200,3,.08],[53,199,-1,.26],[55,197,-4,.02],[54,198,-8,.04],[51,200,-10,.12],[43,201,-10,0]],
  [[44,209,16,0],[47,208,12,0],[49,207,9,.06],[50,207,5,.29],[53,204,2,.08],[54,205,-3,.34],[57,202,-8,.02],[56,203,-12,.04],[52,205,-13,.14],[42,206,-12,0]],
  [[43,213,15,0],[47,212,11,0],[50,212,9,.12],[49,212,5,.56],[52,211,0,.19],[55,210,-4,.24],[58,209,-10,.03],[57,210,-15,.06],[51,211,-15,.15],[42,211,-11,0]],
  [[42,217,15,0],[46,217,12,0],[48,217,9,.14],[48,217,5,.43],[52,216,1,.09],[53,216,-4,.25],[56,216,-9,.04],[54,217,-13,.06],[49,217,-12,.15],[41,217,-8,0]],
  [[41,222,14,0],[44,221,12,0],[46,221,9,.07],[48,221,5,.16],[50,220,1,.12],[51,220,-3,.12],[53,220,-6,.04],[51,221,-9,.08],[46,222,-8,.13],[39,222,-5,0]],
  [[39,226,15,0],[43,226,12,0],[45,226,10,.02],[46,226,8,.04],[47,226,5,.06],[48,225,2,.05],[49,224,-1,.02],[47,225,-4,.04],[44,226,-4,.09],[38,226,-2,0]],
  [[38,229,15,0],[40,229,13,0],[42,229,11,.01],[43,229,9,.03],[44,229,7,.04],[44,229,5,.06],[44,228,3,.06],[43,228,1,.05],[41,228,0,.04],[37,228,1,0]],
  [[36,230,12,0],[37,230,11,0],[38,230,10,0],[39,230,9,0],[39,230,8,0],[39,230,7,0],[39,230,6,0],[38,230,5,0],[37,230,4,0],[36,230,3,0]],
];

// Slender, sharp, upward-swept 3D anime elf ear matching Sheet 1 front & side views (base y=195..220 -> tip x=91, y=184, z=-39)
const elfEarLandmarks = [
  [[47,196,6,0],[55,193,1,.02],[63,190,-6,.03],[71,187,-14,.02],[79,185,-22,.01],[86,184,-31,0],[91,184,-38,0],[85,186,-38,.02],[71,190,-28,.04],[46,195,-8,0]],
  [[47,198,8,0],[55,195,2,.04],[64,191,-6,.08],[73,188,-15,.08],[81,186,-24,.04],[87,184,-32,.01],[91,184,-39,0],[84,187,-38,.03],[69,192,-28,.06],[45,198,-10,0]],
  [[46,201,10,0],[54,198,3,.06],[62,194,-5,.18],[71,191,-14,.16],[79,188,-23,.09],[85,186,-31,.03],[89,186,-38,0],[81,189,-36,.04],[66,195,-26,.08],[45,201,-11,0]],
  [[46,204,11,0],[53,202,4,.08],[60,198,-3,.27],[67,195,-12,.24],[74,192,-20,.13],[80,190,-28,.05],[84,189,-33,0],[76,193,-32,.05],[62,199,-23,.09],[44,204,-11,0]],
  [[45,208,12,0],[51,206,6,.08],[57,203,-1,.32],[63,200,-9,.28],[69,197,-16,.16],[74,195,-23,.06],[77,194,-28,.01],[70,198,-27,.05],[58,203,-19,.09],[44,207,-10,0]],
  [[44,211,12,0],[49,210,7,.07],[54,208,1,.25],[59,205,-5,.21],[64,203,-12,.12],[68,201,-18,.05],[70,200,-22,.02],[64,203,-21,.05],[54,208,-15,.08],[43,210,-9,0]],
  [[43,214,12,0],[47,214,7,.04],[51,212,2,.14],[55,210,-2,.13],[58,208,-7,.08],[61,207,-12,.04],[62,206,-15,.02],[57,209,-15,.04],[49,212,-10,.07],[42,214,-7,0]],
  [[42,217,11,0],[45,217,8,.02],[48,216,4,.06],[50,215,0,.06],[52,214,-4,.04],[54,213,-7,.03],[54,212,-9,.02],[51,214,-9,.03],[46,216,-6,.05],[41,217,-4,0]],
  [[41,219,10,0],[43,219,8,.01],[45,219,5,.02],[46,218,3,.03],[47,218,0,.03],[47,217,-2,.02],[47,217,-3,.02],[45,218,-4,.02],[43,219,-2,.02],[40,219,-1,0]],
  [[39,221,9,0],[40,221,8,0],[41,221,7,0],[42,221,6,0],[42,221,5,0],[42,221,4,0],[42,221,3,0],[41,221,2,0],[40,221,2,0],[39,221,1,0]],
];

export interface FaceSculptState {
  open: number;
  smile: number;
  gaze: number;
  blink: number;
}

export interface SculptedFacePatch {
  name: string;
  start: number;
  n: number;
  m: number;
  move: (u: number, t: number, s: FaceSculptState) => [number, number, number];
}

export function createPigmentMesh(xyz: Float32Array, colors: Uint8Array, triangles: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(triangles);
  geometry.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  geometry.setAttribute('pigment', new THREE.BufferAttribute(colors, 3, true));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `attribute vec3 pigment;varying vec3 ink;void main(){ink=pigment;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ink;void main(){gl_FragColor=vec4(ink,1.);}`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

const GPU_SKIN_TEX_H = 320;

export const GPU_SKIN_GLSL = `
uniform sampler2D uBoneTex;
uniform vec4 uSitParams;
attribute vec4 aSkin;

mat4 readBoneRow(float row) {
  float v = (row + 0.5) / 320.0;
  return mat4(
    texture2D(uBoneTex, vec2(0.125, v)),
    texture2D(uBoneTex, vec2(0.375, v)),
    texture2D(uBoneTex, vec2(0.625, v)),
    texture2D(uBoneTex, vec2(0.875, v))
  );
}

vec3 evalSkinTable(float baseRow, float steps, float t, vec4 p) {
  float f = clamp(t, 0.0, 1.0) * steps;
  float k0 = floor(f);
  float k1 = min(steps, k0 + 1.0);
  float frac = f - k0;
  vec3 p0 = (readBoneRow(baseRow + k0) * p).xyz;
  if (frac < 0.0001) return p0;
  vec3 p1 = (readBoneRow(baseRow + k1) * p).xyz;
  return mix(p0, p1, frac);
}

vec3 evalGpuSkin(vec3 pos, vec4 sk) {
  vec4 p = vec4(pos, 1.0);
  float mode = floor(sk.w + 0.0001);
  float aux = clamp((sk.w - mode) / 0.995, 0.0, 1.0);
  vec3 outPos;
  if (mode < 0.5) {
    vec3 pa = (readBoneRow(sk.x) * p).xyz;
    outPos = sk.z < 0.0001 ? pa : mix(pa, (readBoneRow(sk.y) * p).xyz, sk.z);
  } else if (mode < 1.5) {
    outPos = evalSkinTable(162.0, 16.0, aux, p);
  } else if (mode < 2.5) {
    outPos = evalSkinTable(179.0, 16.0, aux, p);
  } else if (mode < 3.5) {
    outPos = evalSkinTable(128.0, 16.0, sk.z, p);
  } else if (mode < 4.5) {
    outPos = evalSkinTable(145.0, 16.0, sk.z, p);
  } else if (mode < 5.5) {
    outPos = evalSkinTable(196.0, 16.0, sk.z, p);
  } else if (mode < 6.5) {
    outPos = evalSkinTable(213.0, 16.0, sk.z, p);
  } else if (mode < 7.5) {
    outPos = evalSkinTable(230.0, 16.0, sk.z, p);
  } else if (mode < 8.5) {
    outPos = evalSkinTable(247.0, 16.0, sk.z, p);
  } else if (mode < 9.5) {
    outPos = evalSkinTable(264.0, 8.0, sk.z, p);
  } else if (mode < 10.5) {
    outPos = evalSkinTable(273.0, 8.0, sk.z, p);
  } else if (mode < 11.5) {
    outPos = evalSkinTable(282.0, 8.0, sk.z, p);
  } else if (mode < 12.5) {
    outPos = evalSkinTable(291.0, 8.0, sk.z, p);
  } else {
    vec3 pa = (readBoneRow(sk.x) * p).xyz;
    outPos = sk.z < 0.0001 ? pa : mix(pa, (readBoneRow(sk.y) * p).xyz, sk.z);
    if (uSitParams.x > 0.001) {
      vec3 pPelvis = (readBoneRow(0.0) * p).xyz;
      vec3 pHipL = (readBoneRow(10.0) * p).xyz;
      vec3 pHipR = (readBoneRow(13.0) * p).xyz;
      vec3 pLap = pPelvis + (aux * uSitParams.x) * (0.5 * (pHipL + pHipR) - pPelvis);
      outPos = mix(outPos, pLap, uSitParams.x);
    }
  }
  if (uSitParams.y > 0.001 && pos.y > 0.63 && pos.y < 0.99) {
    float ax = abs(outPos.x);
    float h = outPos.y - uSitParams.z;
    float zz = outPos.z;
    if (h <= 0.156 && zz <= -0.24) {
      float side = smoothstep(0.0, 1.0, (ax - 0.097) / 0.066);
      float rear = smoothstep(0.0, 1.0, (-zz - 0.387) / 0.093);
      float inner = smoothstep(0.0, 1.0, (0.067 - ax) / 0.065);
      float front = smoothstep(0.0, 1.0, (zz + 0.338) / 0.085);
      float w = uSitParams.y * smoothstep(0.0, 1.0, (0.12 - h) / 0.08) * smoothstep(0.0, 1.0, (0.173 - ax) / 0.028) * smoothstep(0.0, 1.0, (-0.243 - zz) / 0.055);
      float gap = h - 0.022 - 0.012 * rear + 0.038 * side - 0.001 * inner + 0.022 * front;
      float yy = gap < -0.008 ? 0.0 : (gap > 0.008 ? gap : ((gap + 0.008) * (gap + 0.008)) / 0.032);
      outPos.y += w * (yy - h);
      float roll = smoothstep(0.0, 1.0, (h - 0.022) / 0.056) * smoothstep(0.0, 1.0, (0.156 - h) / 0.068);
      outPos.x -= sign(outPos.x) * 0.014 * uSitParams.y * roll * smoothstep(0.0, 1.0, (ax - 0.133) / 0.045) * smoothstep(0.0, 1.0, (-0.2 - zz) / 0.09);
    }
  }
  return outPos;
}
`;

export function createGpuSkinnedPointMaterial(
  boneTex: THREE.DataTexture,
  sitParams: THREE.Vector4
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      scale: { value: 1 },
      uBoneTex: { value: boneTex },
      uSitParams: { value: sitParams },
    },
    vertexShader: `attribute float diameter; attribute vec3 pigment; uniform float scale; varying vec3 ink;
    ${GPU_SKIN_GLSL}
    void main(){
      ink = pigment;
      vec3 skinned = evalGpuSkin(position, aSkin);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(skinned, 1.0);
      gl_PointSize = max(1.8, diameter * scale + 0.65);
    }`,
    fragmentShader: `varying vec3 ink;
    void main(){
      vec2 uv = gl_PointCoord - 0.5;
      if(dot(uv, uv) > 0.25) discard;
      gl_FragColor = vec4(ink, 1.0);
    }`,
  });
}

export function createGpuSkinnedPigmentMaterial(
  boneTex: THREE.DataTexture,
  sitParams: THREE.Vector4
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uBoneTex: { value: boneTex },
      uSitParams: { value: sitParams },
    },
    vertexShader: `attribute vec3 pigment; varying vec3 ink;
    ${GPU_SKIN_GLSL}
    void main(){
      ink = pigment;
      vec3 skinned = evalGpuSkin(position, aSkin);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(skinned, 1.0);
    }`,
    fragmentShader: `varying vec3 ink;
    void main(){
      gl_FragColor = vec4(ink, 1.0);
    }`,
  });
}

export function createGpuSkinnedPigmentMesh(
  rest: Float32Array,
  colors: Uint8Array,
  triangles: number[],
  skinData: Float32Array,
  boneTex: THREE.DataTexture,
  sitParams: THREE.Vector4
) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(triangles);
  geometry.setAttribute('position', new THREE.BufferAttribute(rest, 3));
  geometry.setAttribute('pigment', new THREE.BufferAttribute(colors, 3, true));
  geometry.setAttribute('aSkin', new THREE.BufferAttribute(skinData, 4));
  const material = createGpuSkinnedPigmentMaterial(boneTex, sitParams);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function sculptExperimentFace(Z: DepthSampler, profile: ExperimentCharacterProfile) {
  if (profile.isMecha) {
    const emptyXyz = new Float32Array(0);
    const emptyColors = new Uint8Array(0);
    const emptyMesh = createPigmentMesh(emptyXyz, emptyColors, []);
    return {
      mesh: emptyMesh,
      xyz: emptyXyz,
      colors: emptyColors,
      update: () => {},
      syncWorldXyz: () => emptyXyz,
      pieces: [] as SculptedFacePatch[],
      dynamic: false,
    };
  }
  if (profile.photoHuman) {
    const pieces: SculptedFacePatch[] = [];
    const triangles: number[] = [];
    const rgb: number[] = [];
    const neutral: FaceSculptState = { open: 0, smile: 0, gaze: 0, blink: 0 };
    const floorY = profile.floor;
    let count = 0;

    function pPatch(
      name: string,
      n: number,
      m: number,
      paint: (u: number, t: number) => [number, number, number],
      move: (u: number, t: number, s: FaceSculptState) => [number, number, number]
    ) {
      const start = count;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const a = count++;
          rgb.push(...paint(i / n, j / m));
          if (i && j) triangles.push(a - m - 2, a - m - 1, a, a - m - 2, a, a - 1);
        }
      }
      pieces.push({ name, start, n, m, move });
    }

    // Calibrated directly to teste_humano_folha1_d0226fa2.webp in (gx, gy, gz) coordinates (calm natural gaze)
    const pKnots = [10.6, 13.0, 15.8, 18.8, 21.8, 24.6, 26.8, 28.2];
    const pUpper = [185.6, 184.0, 182.9, 182.5, 182.7, 183.3, 184.2, 185.2];
    const pLower = [185.6, 186.9, 187.8, 188.1, 188.1, 187.7, 186.8, 185.2];
    const pMinX = pKnots[0];
    const pMaxX = pKnots[pKnots.length - 1];
    const pSpanX = pMaxX - pMinX;

    function pSampleLid(k: number, v: number[]) {
      const a = pKnots[k];
      const b = pKnots[k + 1];
      const p = Math.max(0, k - 1);
      const q = Math.min(pKnots.length - 1, k + 2);
      const m = (v[k + 1] - v[p]) / (b - pKnots[p]);
      const n = (v[q] - v[k]) / (pKnots[q] - a);
      return { a, b, m, n, v0: v[k], v1: v[k + 1] };
    }
    const pLidProfile = pKnots.slice(1).map((_, i) => [pSampleLid(i, pUpper), pSampleLid(i, pLower)]);
    function pEvalLid(x: number, seg: { a: number; b: number; m: number; n: number; v0: number; v1: number }) {
      const t = (x - seg.a) / (seg.b - seg.a);
      return lerp(seg.v0, seg.v1, smooth(t)) + (seg.b - seg.a) * t * (1 - t) * ((1 - t) * seg.m - t * seg.n);
    }
    const pEyeCurves = (u: number, b: number) => {
      const x = Math.max(pMinX, Math.min(pMaxX, u));
      const t = (x - pMinX) / pSpanX;
      const a = Math.pow(Math.max(0, 4 * t * (1 - t)), 0.56);
      const seam = lerp(185.6, 185.2, t) + 1.65 * a;
      let i = 0;
      while (i < pLidProfile.length - 1 && x > pKnots[i + 1]) i++;
      return {
        up: lerp(pEvalLid(x, pLidProfile[i][0]), seam, b),
        lo: lerp(pEvalLid(x, pLidProfile[i][1]), seam, b),
        a,
      };
    };

    const pCornea = (x: number, y: number, blink: number) =>
      Z(x, y) - 2.35 + 2.55 * bell((x - 19.2) / 7.5) * bell((y - 185.2) / 5.5) - 0.95 * blink;

    for (const side of [-1, 1]) {
      const eyeX = (u: number) => 9.3 + 20.4 * u; // [9.3, 29.7] overlaps carved socket [9.6, 29.4]

      pPatch(
        'esclera',
        48,
        28,
        (u, t) => {
          const innerCorner = 1 - smooth((u - 0.04) / 0.17);
          const outerShade = smooth((u - 0.78) / 0.22);
          const topLidShadow = 1 - smooth((t - 0.08) / 0.36);
          const botLidShadow = smooth((t - 0.72) / 0.28);
          let c = mix3([214, 202, 196], [148, 122, 114], topLidShadow * 0.64 + outerShade * 0.42 + botLidShadow * 0.24);
          c = mix3(c, [184, 124, 116], innerCorner * 0.72);
          return c;
        },
        (u, t, s) => {
          const x = 10.2 + 18.4 * u;
          const y = 180.6 + 9.2 * t;
          return [side * x, y, pCornea(x, y, s.blink)];
        }
      );

      pPatch(
        'íris',
        52,
        44,
        (u, t) => {
          const a = u * 2 - 1;
          const b = t * 2 - 1;
          const r = Math.hypot(a, b);
          // Warm photographic hazel-brown iris with upper-lid cast shadow, limbal ring, dark pupil, softbox catchlight
          const lowerAmber = bell((b - 0.38) / 0.36) * bell(a / 0.58);
          const upperShadow = 1 - smooth((b + 0.16) / 0.56);
          const invR = 1 / Math.max(0.18, r);
          const nx = a * invR;
          const ny = b * invR;
          const fiber = 0.5 + 0.5 * ((nx * nx - ny * ny) * (nx * ny * 4));
          let c = mix3([78, 48, 30], [110, 72, 42], smooth((b + 0.32) / 1.12) * 0.72 + fiber * 0.18);
          c = mix3(c, [142, 96, 58], lowerAmber * 0.42);
          c = mix3(c, [34, 20, 14], upperShadow * 0.48);
          c = mix3(c, [28, 18, 14], smooth((r - 0.74) / 0.20));
          // Deep crisp pupil
          c = mix3(c, [16, 11, 10], 1 - smooth((Math.hypot(a, b + 0.02) - 0.34) / 0.09));
          // Natural studio softbox specular catchlight + tiny bounce
          const mainSpark = Math.hypot((a + 0.28) / 0.17, (b + 0.24) / 0.15);
          const subSpark = Math.hypot((a - 0.26) / 0.08, (b - 0.32) / 0.08);
          return mix3(c, [246, 240, 232], (1 - smooth((Math.min(mainSpark, subSpark) - 0.48) / 0.28)) * 0.88);
        },
        (u, t, s) => {
          const a = u * 2 - 1;
          const b = t * 2 - 1;
          const cx = 19.1;
          const cy = 185.0;
          const rx = 4.15;
          const ry = 4.05;
          const x = cx + side * s.gaze * 2.85 + rx * a * (1 - 0.55 * b * b - 0.34 * Math.pow(b, 6));
          const y = cy + ry * b;
          return [side * x, y, pCornea(x, y, s.blink) + 0.14 + 0.24 * (1 - a * a) * (1 - b * b)];
        }
      );

      for (const upper of [true, false]) {
        const lidEdge = (x: number, s: FaceSculptState) => {
          const e = pEyeCurves(x, s.blink);
          return upper ? e.up : e.lo;
        };

        pPatch(
          upper ? 'pálpebra superior' : 'pálpebra inferior',
          72,
          22,
          (u, t) => {
            const x = eyeX(u);
            const edge0 = lidEdge(x, neutral);
            const yStart = upper ? 178.9 : 191.1;
            const yN = lerp(yStart, edge0, t);
            const ySample = upper ? Math.min(yN, edge0 - 0.72) : Math.max(yN, edge0 + 0.72);
            const photoSkin = Z.original(side * x, ySample);
            const f = pEyeCurves(x, 0).a;
            const crease = upper ? 0.22 * bell((t - 0.44) / 0.11) : 0.04 * bell((t - 0.62) / 0.14);
            const lashRoot = (upper ? 0.28 : 0.07) * Math.pow(t, 7);
            return mix3(photoSkin, [132, 86, 70], f * (crease + lashRoot));
          },
          (u, t, s) => {
            const x = eyeX(u);
            const edge = lidEdge(x, s);
            const yStart = upper ? 178.9 : 191.1;
            const y = lerp(yStart, edge, t);
            const f = pEyeCurves(x, 0).a;
            const edgeBlend = smooth(t / 0.24);
            const fold = upper
              ? 0.55 * bell((t - 0.88) / 0.12) - 0.22 * bell((t - 0.44) / 0.12)
              : 0.34 * bell((t - 0.88) / 0.14);
            const zBase = Z(x, y) + edgeBlend * f * fold + t * 0.12 * f;
            const zClear = pCornea(x, y, s.blink) + 0.98 * smooth((t - 0.10) / 0.22);
            return [side * x, y, Math.max(zBase, zClear)];
          }
        );

        pPatch(
          'borda interna',
          60,
          4,
          () => (upper ? [48, 30, 24] : [186, 134, 122]),
          (u, t, s) => {
            const x = pMinX + pSpanX * u;
            const y = lidEdge(x, s);
            const a = pEyeCurves(x, 0).a;
            const zFront = Math.max(Z(x, y) + 0.55 * a, pCornea(x, y, s.blink) + 0.98);
            const zBack = pCornea(x, y, s.blink) - 0.28;
            return [side * x, y + (upper ? 1 : -1) * t * 0.32 * a, lerp(zFront, zBack, t)];
          }
        );

        pPatch(
          upper ? 'cílios' : 'linha inferior',
          64,
          5,
          (u, t) => {
            const x = pMinX + pSpanX * u;
            const y0 = lidEdge(x, neutral);
            const skinTone = Z.original(side * x, upper ? y0 - 1.2 : y0 + 1.2);
            if (upper) {
              const alpha = (0.52 + 0.42 * smooth((u - 0.08) / 0.25)) * (1 - 0.30 * t);
              return mix3(skinTone, [44, 28, 22], alpha);
            }
            const alpha = (0.14 + 0.20 * smooth((u - 0.18) / 0.55)) * (1 - 0.55 * t);
            return mix3(skinTone, [132, 92, 78], alpha);
          },
          (u, t, s) => {
            const x = pMinX + pSpanX * u;
            const a = pEyeCurves(x, 0).a;
            const thick = upper ? 0.58 + 0.26 * u : 0.28;
            const y = lidEdge(x, s) + (upper ? -1 : 1) * (t - 0.14) * thick * a;
            const zFront = Math.max(Z(x, y) + 0.68 * a, pCornea(x, y, s.blink) + 1.08);
            return [side * x, y, zFront];
          }
        );
      }
    }

    // Calibrated photographic mouth in direct (gx, gy, gz) space
    function pLips(u: number, s: FaceSculptState) {
      const a = 2 * u - 1;
      const d = Math.abs(a);
      const f = Math.max(0, 1 - a * a);
      const x = 14.6 * a * (1 + 0.13 * s.smile);
      const seam = 224.6 - 0.32 * bell((d - 0.34) / 0.22) - 2.3 * s.smile * d * d;
      const up = seam - f * (0.03 + 2.0 * s.open);
      const lo = seam + f * (0.03 + 6.4 * s.open);
      const hUp = (4.15 + 0.72 * bell((Math.abs(x) - 3.8) / 2.4) - 0.58 * bell(x / 1.9)) * Math.pow(f, 0.72);
      const hLo = 5.65 * Math.pow(f, 0.74);
      return { x, f, up, lo, hUp, hLo };
    }

    const pMouthBoundX = 16.3;
    const pMouthTopV = 217.1;
    const pMouthBotV = 237.0;

    for (const side of [-1, 1]) {
      pPatch(
        'comissura',
        12,
        28,
        (u, t) => {
          const c0 = pLips(1, neutral);
          const x = side * lerp(c0.x - 0.25, pMouthBoundX, u);
          const y = lerp(pMouthTopV, pMouthBotV, t);
          return Z.original(x, y);
        },
        (u, t, s) => {
          const corner = pLips(1, s);
          const x = side * lerp(corner.x - 0.25, pMouthBoundX, u);
          const y = lerp(pMouthTopV, pMouthBotV, t);
          return [x, y, Z(x, y) + 0.04];
        }
      );
    }

    for (const top of [true, false]) {
      // Connects outer mouth boundary directly to the OUTER vermilion border (k.up - k.hUp / k.lo + k.hLo)
      // so the oral opening stays 100% unobstructed when opening the mouth.
      pPatch(
        'pele ao redor dos lábios',
        68,
        16,
        (u, t) => {
          const a = u * 2 - 1;
          const k0 = pLips(u, neutral);
          const x0 = lerp(pMouthBoundX * a, k0.x, t);
          const yBorder0 = top ? k0.up - k0.hUp : k0.lo + k0.hLo;
          const y0 = lerp(top ? pMouthTopV : pMouthBotV, yBorder0, t);
          return Z.original(x0, y0);
        },
        (u, t, s) => {
          const a = u * 2 - 1;
          const k = pLips(u, s);
          const x = lerp(pMouthBoundX * a, k.x, t);
          const yBorder = top ? k.up - k.hUp : k.lo + k.hLo;
          const y = lerp(top ? pMouthTopV : pMouthBotV, yBorder, t);
          return [x, y, Z(x, y) + 0.14 * t * k.f];
        }
      );

      pPatch(
        top ? 'lábio superior' : 'lábio inferior',
        76,
        14,
        (u, t) => {
          const k0 = pLips(u, neutral);
          const y0 = top ? lerp(k0.up - k0.hUp, k0.up, t) : lerp(k0.lo + k0.hLo, k0.lo, t);
          const photoLip = Z.original(k0.x, y0);
          const baseLip: [number, number, number] = top
            ? mix3([166, 94, 84], [142, 72, 66], t)
            : mix3([182, 112, 98], [150, 80, 74], t * t);
          let c = mix3(photoLip, baseLip, 0.72 * smooth(t * 2.8) * smooth(k0.f * 3));
          if (!top) {
            const sheen = 0.14 * bell((t - 0.45) / 0.18) * bell((u - 0.5) / 0.22);
            c = mix3(c, [224, 174, 162], sheen);
          }
          return c;
        },
        (u, t, s) => {
          const k = pLips(u, s);
          const y = top ? lerp(k.up - k.hUp, k.up, t) : lerp(k.lo + k.hLo, k.lo, t);
          const pillow = (top ? 0.62 : 0.88) * 4 * t * (1 - t);
          return [k.x, y, Z(k.x, y) + 0.14 * k.f + k.f * (0.24 * t + pillow)];
        }
      );

      pPatch(
        'retorno dos lábios',
        76,
        6,
        (_u, t) => mix3([154, 82, 78], [52, 18, 22], t),
        (u, t, s) => {
          const k = pLips(u, s);
          const y = top ? k.up : k.lo;
          return [k.x, y + (top ? 1 : -1) * 0.22 * t * k.f, Z(k.x, y) + 0.36 * k.f - t * 3.1];
        }
      );
    }

    pPatch(
      'linha de contato',
      76,
      3,
      (u, t) => {
        const a = Math.abs(2 * u - 1);
        const edgeFade = smooth((1 - a) / 0.16);
        const skinEdge = Z.original(14.6 * (2 * u - 1), 224.6);
        const crease = mix3([92, 46, 42], [136, 74, 68], t);
        return mix3(skinEdge, crease, edgeFade * 0.82);
      },
      (u, t, s) => {
        const k = pLips(u, s);
        const openFade = 1 - smooth(s.open / 0.08);
        const thick = 0.46 * openFade;
        const y = k.up + (thick * t - thick * 0.48) * Math.pow(k.f, 0.4);
        const zOff = lerp(-1.4, 0.48 + 0.16 * k.f, openFade);
        return [k.x, y, Z(k.x, y) + zOff];
      }
    );

    pPatch(
      'interior oral',
      76,
      16,
      (_u, t) => mix3([36, 14, 18], [22, 9, 11], 4 * t * (1 - t)),
      (u, t, s) => {
        const k = pLips(u, s);
        const y = lerp(k.up, k.lo, t);
        return [k.x, y, Z(k.x, y) - 3.2 - 1.6 * k.f * 4 * t * (1 - t)];
      }
    );

    pPatch(
      'dentes',
      60,
      10,
      (u, t) => {
        const sideShade = smooth((Math.abs(2 * u - 1) - 0.55) / 0.42);
        // Subtle natural vertical tooth separation using smooth repeating triangle wave (zero trig)
        const cell = (u * 6) % 1;
        const gap = (1 - smooth(Math.abs(cell - 0.5) / 0.46)) * 0.14 * (1 - t * 0.5);
        let c = mix3([226, 214, 202], [246, 240, 232], smooth(t * 1.4));
        c = mix3(c, [196, 182, 170], sideShade * 0.48 + gap);
        return c;
      },
      (u, t, s) => {
        const k = pLips(0.11 + 0.78 * u, s);
        const y = k.up + (k.lo - k.up) * (0.04 + 0.28 * t) * s.open;
        return [k.x, y, Z(k.x, y) - 2.0 + 0.55 * k.f];
      }
    );

    pPatch(
      'língua',
      56,
      10,
      (u, t) => {
        const center = 1 - Math.abs(2 * u - 1);
        return mix3([142, 64, 70], [186, 94, 98], center * 0.65 + (1 - t) * 0.35);
      },
      (u, t, s) => {
        const k = pLips(0.14 + 0.72 * u, s);
        const y = k.lo - (k.lo - k.up) * (0.04 + 0.34 * t) * s.open * k.f;
        return [k.x, y, Z(k.x, y) - 2.35 + 0.45 * k.f * (1 - 0.35 * t)];
      }
    );

    const localXyz = new Float32Array(count * 3);
    const worldXyz = new Float32Array(count * 3);
    const colors = new Uint8Array(rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))));
    const mesh = createPigmentMesh(localXyz, colors, triangles);
    mesh.matrixAutoUpdate = false;
    const { geometry } = mesh;
    let lastBlink = Number.NaN;
    let lastGaze = Number.NaN;
    let lastOpen = Number.NaN;
    let lastSmile = Number.NaN;

    function updatePhotoFace(s: FaceSculptState, head: THREE.Matrix4) {
      mesh.matrix.copy(head);
      mesh.matrixWorldNeedsUpdate = true;
      if (
        Math.abs(s.blink - lastBlink) < 1e-4 &&
        Math.abs(s.gaze - lastGaze) < 1e-4 &&
        Math.abs(s.open - lastOpen) < 1e-4 &&
        Math.abs(s.smile - lastSmile) < 1e-4
      ) {
        return;
      }
      lastBlink = s.blink;
      lastGaze = s.gaze;
      lastOpen = s.open;
      lastSmile = s.smile;
      for (const { start, n, m, move } of pieces) {
        let idx = start * 3;
        for (let i = 0; i <= n; i++) {
          for (let j = 0; j <= m; j++) {
            const [gx, gy, gz] = move(i / n, j / m, s);
            localXyz[idx++] = gx * EXPERIMENT_UNIT;
            localXyz[idx++] = (floorY - gy) * EXPERIMENT_UNIT;
            localXyz[idx++] = gz * EXPERIMENT_UNIT;
          }
        }
      }
      geometry.attributes.position.needsUpdate = true;
    }

    function syncWorldXyz(head: THREE.Matrix4): Float32Array {
      const e = head.elements;
      for (let i = 0; i < localXyz.length; i += 3) {
        const a = localXyz[i];
        const b = localXyz[i + 1];
        const c = localXyz[i + 2];
        worldXyz[i] = e[0] * a + e[4] * b + e[8] * c + e[12];
        worldXyz[i + 1] = e[1] * a + e[5] * b + e[9] * c + e[13];
        worldXyz[i + 2] = e[2] * a + e[6] * b + e[10] * c + e[14];
      }
      return worldXyz;
    }

    return { mesh, xyz: worldXyz, colors, update: updatePhotoFace, syncWorldXyz, pieces, dynamic: true };
  }
  const pieces: SculptedFacePatch[] = [];
  const triangles: number[] = [];
  const rgb: number[] = [];
  const neutral: FaceSculptState = { open: 0, smile: 0, gaze: 0, blink: 0 };
  const { skin, lash, lip, browDark, browLight, irisDark, irisLight, irisRim, irisReferenceBlend } = profile;
  const isAnimeElf = profile.faceStyle === 'animeElf';
  const isAnimeMale = profile.faceStyle === 'animeMale';
  const isAnimeFemaleFresh = profile.faceStyle === 'animeFemaleFresh';
  const faceOffsetY = profile.faceOffsetY ?? 0;

  function bind(
    name: string,
    move: (u: number, t: number, s: FaceSculptState) => [number, number, number],
    u: number,
    t: number,
    color: [number, number, number]
  ): [number, number, number] {
    if (isAnimeElf || isAnimeMale || isAnimeFemaleFresh) return color;
    const [x, y] = move(u, t, neutral);
    const d = Math.abs(x);
    const ink = Z.original(x, y);
    switch (name) {
      case 'íris': {
        if (irisReferenceBlend <= 0.35) return color;
        const r = Math.hypot((d - 28.85) / 8.65, (y - 214.45) / 9.6);
        const edge = smooth((r - 0.74) / 0.22);
        const pupil = 1 - smooth((r - 0.22) / 0.2);
        const glint = 1 - smooth((Math.hypot(x - Math.sign(x) * 28.85 + 3.05, y - 210.75) - 1.15) / 1.03);
        const sharpen = ink.map((k) => Math.max(0, Math.min(255, (k - 141) * 1.19 + 141))) as [
          number,
          number,
          number
        ];
        const golden = mix3(sharpen, [67, 35, 21], edge * 0.66 + pupil * 0.35);
        return mix3(golden, [255, 252, 241], glint);
      }
      case 'sobrancelha':
        return mix3(color, ink, irisReferenceBlend > 0.5 ? 0.8 : 0.35);
      case 'cílios':
        return mix3(color, ink, irisReferenceBlend > 0.5 ? 0.56 : 0.2);
      case 'linha inferior':
        return mix3(color, ink, 0.7);
      case 'esclera': {
        const corners = smooth((Math.abs(d - 29) - 9) / 5);
        return mix3(color, ink, corners * 0.85);
      }
      case 'pálpebra inferior':
        return mix3(color, ink, 0.78 * smooth((t - 0.8) / 0.17) * smooth((Math.abs(d - 29) - 8) / 4));
      case 'pálpebra superior':
        if (y > 200 && y < 205 && d > 15 && d < 44) return mix3(color, ink, 0.32);
        return color;
      case 'lábio superior':
      case 'lábio inferior':
        return irisReferenceBlend > 0.5
          ? (ink.map((c) => Math.max(0, Math.min(255, (c - 221) * 1.19 + 221))) as [number, number, number])
          : mix3(color, ink, 0.45);
      case 'pele ao redor dos lábios':
        return mix3(skin, ink, 0.8);
      default:
        return color;
    }
  }

  let count = 0;
  function patch(
    name: string,
    n: number,
    m: number,
    paint: (u: number, t: number) => [number, number, number],
    move: (u: number, t: number, s: FaceSculptState) => [number, number, number]
  ) {
    const start = count;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const a = count++;
        rgb.push(...bind(name, move, i / n, j / m, paint(i / n, j / m)));
        if (i && j) triangles.push(a - m - 2, a - m - 1, a, a - m - 2, a, a - 1);
      }
    }
    pieces.push({ name, start, n, m, move });
  }

  const knots = isAnimeMale
    ? [12.4, 15.0, 18.0, 21.2, 24.6, 27.8, 31.0, 34.0, 36.6, 38.6, 40.4]
    : isAnimeFemaleFresh
      ? [12.8, 15.6, 19.0, 22.6, 26.2, 29.6, 33.2, 36.6, 39.8, 42.2, 44.2]
      : isAnimeElf
        ? [13.2, 16.0, 19.6, 23.2, 26.8, 30.4, 34.0, 37.6, 41.2, 43.8, 46.0]
        : [14, 16, 19, 23, 27, 31, 35, 39, 42, 44, 46];
  const upperGuide = isAnimeMale
    ? [208.6, 206.1, 204.6, 204.1, 204.0, 204.2, 204.8, 205.5, 206.3, 207.0, 207.6]
    : isAnimeFemaleFresh
      ? [212.2, 209.4, 207.0, 205.5, 204.8, 204.7, 205.3, 206.3, 207.7, 208.6, 209.4]
      : isAnimeElf
        ? [214.4, 211.4, 208.5, 206.7, 205.8, 205.7, 206.3, 207.4, 208.8, 209.6, 210.2]
        : [216, 214, 211, 209, 208, 208, 208.7, 210, 211.5, 213, 213.5];
  const lowerGuide = isAnimeMale
    ? [208.6, 210.5, 212.3, 213.5, 214.0, 214.1, 213.7, 212.7, 211.2, 209.5, 207.6]
    : isAnimeFemaleFresh
      ? [212.2, 214.2, 216.2, 217.8, 218.6, 218.8, 218.2, 216.7, 214.3, 211.7, 209.4]
      : isAnimeElf
        ? [214.4, 216.6, 219.0, 220.8, 221.8, 222.0, 221.3, 219.5, 216.6, 213.4, 210.2]
        : [216, 217, 219.7, 222, 223.2, 223.45, 223, 222, 219.5, 215, 213.5];
  const eyeMinX = knots[0];
  const eyeMaxX = knots[knots.length - 1];
  const eyeSpanX = eyeMaxX - eyeMinX;

  function sampleLid(k: number, v: number[]) {
    const a = knots[k];
    const b = knots[k + 1];
    const p = Math.max(0, k - 1);
    const q = Math.min(knots.length - 1, k + 2);
    const m = (v[k + 1] - v[p]) / (b - knots[p]);
    const n = (v[q] - v[k]) / (knots[q] - a);
    return { a, b, m, n, v0: v[k], v1: v[k + 1] };
  }
  const lidProfile = knots.slice(1).map((_, i) => [sampleLid(i, upperGuide), sampleLid(i, lowerGuide)]);
  function evalLid(x: number, seg: { a: number; b: number; m: number; n: number; v0: number; v1: number }) {
    const t = (x - seg.a) / (seg.b - seg.a);
    return lerp(seg.v0, seg.v1, smooth(t)) + (seg.b - seg.a) * t * (1 - t) * ((1 - t) * seg.m - t * seg.n);
  }
  const curves = (u: number, b: number) => {
    const x = Math.max(eyeMinX, Math.min(eyeMaxX, u));
    const t = (x - eyeMinX) / eyeSpanX;
    const a = Math.pow(4 * t * (1 - t), isAnimeMale ? 0.48 : isAnimeFemaleFresh ? 0.54 : isAnimeElf ? 0.56 : 0.63);
    const seam = isAnimeMale
      ? 208.8 - 1.2 * t + 1.1 * a
      : isAnimeFemaleFresh
        ? 211.8 - 2.6 * t + 1.6 * a
        : isAnimeElf
          ? 214.2 - 4.4 * t + 1.9 * a
          : 216 - 2.5 * t + 2.25 * a;
    let i = 0;
    while (x > knots[i + 1]) i++;
    return { up: lerp(evalLid(x, lidProfile[i][0]), seam, b), lo: lerp(evalLid(x, lidProfile[i][1]), seam, b), a };
  };
  const cornea = (x: number, v: number) =>
    isAnimeMale
      ? Z(x, v) - 1.45 + 2.15 * bell((x - 26.4) / 12) * bell((v - 208.8) / 9)
      : isAnimeFemaleFresh
        ? Z(x, v) - 1.45 + 2.2 * bell((x - 27.8) / 13) * bell((v - 211.4) / 10)
        : Z(x, v) - 1.55 + 2.25 * bell((x - 30) / 14) * bell((v - 214) / 11);

  for (const side of [-1, 1]) {
    const eyeX = (u: number) => (isAnimeMale ? 7.5 + 37.5 * u : isAnimeFemaleFresh ? 8.5 + 41.0 * u : isAnimeElf ? 8 + 44 * u : 9 + 42 * u);
    patch(
      'esclera',
      62,
      36,
      (_u, t) =>
        isAnimeElf || isAnimeMale || isAnimeFemaleFresh
          ? mix3([226, 216, 214], [255, 253, 250], smooth(t * 2.1))
          : mix3([218, 196, 190], [255, 249, 241], smooth(t * 2)),
      (u, t) => {
        const x = isAnimeMale ? 9.5 + 32.5 * u : isAnimeFemaleFresh ? 10.0 + 36.5 * u : (isAnimeElf ? 10 : 12) + (isAnimeElf ? 40 : 36) * u;
        const v = isAnimeMale ? 198 + 20 * t : isAnimeFemaleFresh ? 199 + 23 * t : (isAnimeElf ? 201 : 203) + 24 * t;
        return [side * x, v, cornea(x, v)];
      }
    );
    patch(
      'íris',
      64,
      55,
      (u, t) => {
        const a = u * 2 - 1;
        const b = t * 2 - 1;
        const r = Math.hypot(a, b);
        if (isAnimeMale) {
          // Warm golden-amber brown anime male iris matching Sheet 1 (rich dark upper shadow + amber lower crescent)
          const shade = mix3(irisDark, irisLight, smooth((b + 0.12) / 1.05));
          const glow = bell((b - 0.44) / 0.32) * bell(a / 0.56);
          let c = mix3(shade, [224, 170, 96], glow * 0.54);
          c = mix3(c, [46, 26, 16], (1 - smooth((b + 0.42) / 0.46)) * 0.45);
          c = mix3(c, irisRim, smooth((r - 0.72) / 0.18));
          c = mix3(c, [22, 13, 10], 1 - smooth((Math.hypot(a * 1.15, b + 0.04) - 0.35) / 0.08));
          const mainSpark = Math.hypot((a + 0.34) / 0.21, (b + 0.34) / 0.2);
          const subSpark = Math.hypot((a - 0.32) / 0.09, (b - 0.42) / 0.09);
          return mix3(c, [255, 253, 246], 1 - smooth((Math.min(mainSpark, subSpark) - 0.58) / 0.28));
        }
        if (isAnimeFemaleFresh) {
          // Rich seafoam-teal jewel iris (100% original, high-contrast depth & double catchlight)
          const shade = mix3(irisDark, irisLight, smooth((b + 0.26) / 1.14));
          const glow = bell((b - 0.42) / 0.32) * bell(a / 0.54);
          let c = mix3(shade, [146, 232, 214], glow * 0.56);
          c = mix3(c, [14, 34, 40], (1 - smooth((b + 0.44) / 0.44)) * 0.40);
          c = mix3(c, irisRim, smooth((r - 0.72) / 0.18));
          c = mix3(c, [12, 22, 26], 1 - smooth((Math.hypot(a * 1.2, b + 0.04) - 0.34) / 0.08));
          const mainSpark = Math.hypot((a + 0.34) / 0.23, (b + 0.36) / 0.21);
          const subSpark = Math.hypot((a - 0.32) / 0.11, (b - 0.42) / 0.10);
          return mix3(c, [255, 254, 250], 1 - smooth((Math.min(mainSpark, subSpark) - 0.60) / 0.28));
        }
        if (isAnimeElf) {
          const shade = mix3(irisDark, irisLight, smooth((b + 0.36) / 1.18));
          const glow = bell((b - 0.42) / 0.34) * bell(a / 0.56);
          let c = mix3(shade, [164, 244, 166], glow * 0.55);
          c = mix3(c, irisRim, smooth((r - 0.74) / 0.18));
          c = mix3(c, [14, 28, 18], 1 - smooth((Math.hypot(a * 1.22, b + 0.04) - 0.34) / 0.08));
          const mainSpark = Math.hypot((a + 0.34) / 0.24, (b + 0.38) / 0.21);
          const subSpark = Math.hypot((a - 0.34) / 0.12, (b - 0.44) / 0.11);
          return mix3(c, [255, 254, 248], 1 - smooth((Math.min(mainSpark, subSpark) - 0.62) / 0.3));
        }
        const shade = mix3(irisDark, irisLight, smooth((b + 0.46) / 1.35));
        let c = mix3(shade, irisRim, smooth((r - 0.78) / 0.17));
        c = mix3(c, [24, 18, 20], 1 - smooth((Math.hypot(a * 1.3, b + 0.08) - 0.4) / 0.09));
        const spark = Math.min(Math.hypot(a + 0.35, b + 0.44) / 0.215, Math.hypot(a - 0.36, b - 0.48) / 0.093);
        return mix3(c, [255, 251, 241], 1 - smooth((spark - 0.68) / 0.32));
      },
      (u, t, s) => {
        const a = u * 2 - 1;
        const b = t * 2 - 1;
        const cx = isAnimeMale ? 26.4 : isAnimeFemaleFresh ? 27.6 : isAnimeElf ? 28.8 : 28.85;
        const cy = isAnimeMale ? 208.5 : isAnimeFemaleFresh ? 211.4 : isAnimeElf ? 213.4 : 214.45;
        const rx = isAnimeMale ? 5.65 : isAnimeFemaleFresh ? 7.35 : isAnimeElf ? 8.55 : 8.65;
        const ry = isAnimeMale ? 5.1 : isAnimeFemaleFresh ? 7.75 : isAnimeElf ? 9.15 : 9.6;
        const x = cx + side * s.gaze * (isAnimeMale ? 3.4 : 4.2) + rx * a * (1 - 0.55 * b * b - 0.34 * Math.pow(b, 6));
        const v = cy + ry * b;
        return [side * x, v, cornea(x, v) + 0.19 + 0.38 * (1 - b * b) * (1 - a * a)];
      }
    );
    for (const upper of [true, false]) {
      const height = (x: number, s: FaceSculptState) => {
        const e = curves(x, s.blink);
        return upper ? e.up : e.lo;
      };
      patch(
        upper ? 'pálpebra superior' : 'pálpebra inferior',
        92,
        26,
        (u, t) => {
          const f = curves(eyeX(u), 0).a;
          if (isAnimeMale) {
            const crease = upper ? 0.58 * bell((t - 0.85) / 0.022) : 0.03 * bell((t - 0.78) / 0.08);
            return mix3(skin, [132, 86, 62], f * (crease + (upper ? 0.15 : 0.04) * Math.pow(t, 6)));
          }
          if (isAnimeElf || isAnimeFemaleFresh) {
            const crease = upper ? 0.46 * bell((t - 0.78) / 0.025) : 0.02 * bell((t - 0.76) / 0.08);
            return mix3(skin, [146, 102, 90], f * (crease + (upper ? 0.12 : 0.04) * Math.pow(t, 6)));
          }
          const crease = upper ? 0.46 * bell((t - 0.8) / 0.044) : 0.05 * bell((t - 0.74) / 0.09);
          return mix3(skin, [166, 84, 68], f * (crease + 0.21 * Math.pow(t, 6)));
        },
        (u, t, s) => {
          const x = eyeX(u);
          const edge = height(x, s);
          const v = lerp(
            upper ? (isAnimeMale ? 183 : isAnimeFemaleFresh ? 184 : isAnimeElf ? 186 : 181) : isAnimeMale ? 224 : isAnimeFemaleFresh ? 227 : isAnimeElf ? 229 : 232,
            edge,
            t
          );
          const f = curves(x, 0).a;
          const ridges = upper
            ? 1.5 * bell((t - 0.94) / 0.105) - 0.54 * bell((t - 0.79) / 0.08)
            : 1.05 * bell((t - 0.92) / 0.12);
          const z = Z(x, v) + f * (ridges + 1.35 * bell((v - (isAnimeMale ? 209 : isAnimeFemaleFresh ? 211 : 214)) / 9)) + t * 0.22;
          return [side * x, v, Math.max(z, cornea(x, v) + 0.75 * smooth((t - 0.15) / 0.28))];
        }
      );
      patch(
        'borda interna',
        78,
        5,
        () => (upper ? lash : isAnimeElf || isAnimeMale || isAnimeFemaleFresh ? [206, 166, 146] : [184, 111, 97]),
        (u, t, s) => {
          const x = eyeMinX + eyeSpanX * u;
          const v = height(x, s);
          const a = curves(x, 0).a;
          return [side * x, v + (upper ? 1 : -1) * t * 0.45 * a, lerp(Z(x, v) + 2.45 * a + 0.25, cornea(x, v) - 0.35, t)];
        }
      );
      patch(
        upper ? 'cílios' : 'linha inferior',
        84,
        6,
        (u) =>
          upper
            ? lash
            : isAnimeMale
              ? mix3(skin, [72, 48, 38], 0.28 + 0.44 * smooth((u - 0.16) / 0.64))
              : isAnimeElf || isAnimeFemaleFresh
                ? mix3(skin, [104, 78, 72], 0.22 + 0.42 * smooth((u - 0.2) / 0.65))
                : mix3(skin, [116, 62, 56], 0.44 + 0.46 * u),
        (u, t, s) => {
          const x = eyeMinX + eyeSpanX * u;
          const a = curves(x, 0).a;
          const thick = upper
            ? isAnimeMale
              ? 2.35 + 0.85 * u
              : isAnimeFemaleFresh
                ? 2.25 + 1.45 * u
                : isAnimeElf
                  ? 2.4 + 1.65 * u
                  : 2.75 + 1.7 * u
            : isAnimeMale
              ? 0.42
              : isAnimeElf || isAnimeFemaleFresh
                ? 0.36
                : 0.45;
          const v = height(x, s) + (upper ? -1 : 1) * (t - 0.17) * thick * a;
          return [side * x, v, Z(x, v) + 0.54 + (upper ? 3.1 : 2.42) * a];
        }
      );
    }
    if (!isAnimeMale) {
      for (const offset of [0, 2.6]) {
        patch(
          'ponta dos cílios',
          14,
          3,
          () => lash,
          (u, t, s) => {
            const base = isAnimeFemaleFresh ? 41.2 : isAnimeElf ? 42.6 : 42;
            const x = base - offset + u * ((isAnimeElf || isAnimeFemaleFresh ? 4.8 : 6) - offset * 0.28);
            const v =
              curves(base - offset, s.blink).up -
              (isAnimeElf || isAnimeFemaleFresh ? 0.35 : 0.54) -
              u * ((isAnimeElf || isAnimeFemaleFresh ? 1.35 : 1.2) + offset * 0.45) +
              t * (isAnimeElf || isAnimeFemaleFresh ? 1.85 : 2.4) * (1 - u);
            return [side * x, v, Z(x, v) + 2.55 - 0.9 * u];
          }
        );
      }
    }
    patch(
      'sobrancelha',
      52,
      7,
      (_u, t) => mix3(browDark, browLight, t),
      (u, t, s) => {
        if (isAnimeMale) {
          // Calm, confident masculine anime eyebrow matching Sheet 1 (gentle inward dip, close above upper lid)
          const x = 9.4 + 33.4 * u;
          const f = 4 * u * (1 - u);
          const v = 199.8 - 4.4 * u - 1.5 * f + 3.25 * t * Math.pow(f, 0.38) * (1.28 - 0.56 * u) - 1.2 * s.smile;
          return [side * x, v, Z(x, v) + 0.68 + f * 0.92];
        }
        if (isAnimeFemaleFresh) {
          const x = 11.4 + 31.8 * u;
          const f = 4 * u * (1 - u);
          const v = 197.4 - 1.8 * f - 3.4 * u + 1.95 * t * Math.pow(f, 0.50) * (1.16 - 0.48 * u) - 1.5 * s.smile;
          return [side * x, v, Z(x, v) + 0.52 + f * 0.72];
        }
        if (isAnimeElf) {
          const x = 12.2 + 32.5 * u;
          const f = 4 * u * (1 - u);
          const v = 199.4 - 1.5 * f - 3.6 * u + 1.85 * t * Math.pow(f, 0.52) * (1.15 - 0.45 * u) - 1.6 * s.smile;
          return [side * x, v, Z(x, v) + 0.5 + f * 0.72];
        }
        const x = 13 + 34 * u;
        const f = 4 * u * (1 - u);
        const v = 196.9 - 5 * f - 2.9 * u + 4.4 * t * Math.pow(f, 0.55) * (1.27 - u) - 1.8 * s.smile;
        return [side * x, v, Z(x, v) + 0.52 + f * 0.85];
      }
    );
  }

  function lips(u: number, s: FaceSculptState) {
    const a = 2 * u - 1;
    const d = Math.abs(a);
    const f = Math.max(0, 1 - a * a);
    if (isAnimeMale) {
      // Calm straight masculine anime mouth at v=254.0 (gy=208, x_face=+-13.4), opens & smiles cleanly in 3D
      const x = 13.4 * a * (1 + 0.14 * s.smile);
      const seam = 254.0 - 0.06 * f - 2.8 * s.smile * d * d;
      return { x, f, up: seam - f * (0.02 + 2.4 * s.open), lo: seam + f * (0.02 + 8.4 * s.open) };
    }
    if (isAnimeFemaleFresh) {
      const x = 10.6 * a * (1 + 0.16 * s.smile);
      const seam = 255.8 - 0.14 * f - 3.2 * s.smile * d * d;
      return { x, f, up: seam - f * (0.02 + 2.2 * s.open), lo: seam + f * (0.02 + 7.8 * s.open) };
    }
    if (isAnimeElf) {
      const x = 9.4 * a * (1 + 0.16 * s.smile);
      const seam = 257.0 - 0.12 * f - 3.0 * s.smile * d * d;
      return { x, f, up: seam - f * (0.02 + 2.2 * s.open), lo: seam + f * (0.02 + 7.8 * s.open) };
    }
    const x = 14.1 * a * (1 + 0.14 * s.smile);
    const seam = 262.8 - 0.45 * bell((d - 0.4) / 0.2) - 3.7 * s.smile * d * d;
    return { x, f, up: seam - f * (0.02 + 2.65 * s.open), lo: seam + f * (0.02 + 9 * s.open) };
  }

  const mouthBoundX = isAnimeMale ? 17.5 : isAnimeElf || isAnimeFemaleFresh ? 15.5 : 18;
  const mouthTopV = isAnimeMale ? 243 : isAnimeFemaleFresh ? 244.5 : isAnimeElf ? 245.5 : 251;
  const mouthBotV = isAnimeMale ? 269 : isAnimeFemaleFresh ? 270.5 : isAnimeElf ? 272 : 280;

  for (const side of [-1, 1]) {
    patch(
      'comissura',
      10,
      35,
      () => skin,
      (u, t, s) => {
        const corner = lips(1, s);
        const x = side * lerp(corner.x - 0.25, mouthBoundX, u);
        const v = lerp(mouthTopV, mouthBotV, t);
        return [x, v, Z(x, v) + 0.07];
      }
    );
  }

  for (const top of [true, false]) {
    patch(
      'pele ao redor dos lábios',
      76,
      18,
      (u, t) => {
        if ((!isAnimeElf && !isAnimeMale && !isAnimeFemaleFresh) || top) return skin;
        const a = u * 2 - 1;
        const underLip = bell(a / (isAnimeMale ? 0.36 : 0.34)) * bell((t - 0.62) / 0.11);
        return mix3(skin, isAnimeMale ? [196, 146, 114] : [212, 174, 156], underLip * (isAnimeMale ? 0.45 : 0.36));
      },
      (u, t, s) => {
        const a = u * 2 - 1;
        const k = lips(u, s);
        const x = lerp(mouthBoundX * a, k.x, t);
        const v = lerp(top ? mouthTopV : mouthBotV, top ? k.up : k.lo, t);
        return [x, v, Z(x, v) + 0.12 + t * 0.24 * k.f];
      }
    );
    patch(
      top ? 'lábio superior' : 'lábio inferior',
      84,
      14,
      (u, t) => {
        const f = 4 * u * (1 - u);
        if (isAnimeMale) {
          // Natural skin-toned masculine lips with zero pink lipstick
          const softLip = top ? mix3(skin, [214, 166, 134], 0.18 * t) : mix3(skin, [224, 178, 146], 0.14 * t);
          return mix3(skin, softLip, smooth(t * 3.0) * smooth(f * 3.2));
        }
        if (isAnimeFemaleFresh) {
          const roseLip = top ? mix3(skin, [224, 148, 140], 0.44 * t) : mix3(skin, [238, 168, 158], 0.42 * t);
          const sheen = top ? 0 : 0.32 * bell((t - 0.44) / 0.16) * bell((u - 0.48) / 0.18);
          return mix3(skin, mix3(roseLip, [255, 236, 224], sheen), smooth(t * 3.4) * smooth(f * 3.6));
        }
        if (isAnimeElf) {
          const softLip = top ? mix3(skin, [224, 174, 158], 0.26 * t) : mix3(skin, [234, 186, 170], 0.24 * t);
          return mix3(skin, softLip, smooth(t * 3.2) * smooth(f * 3.5));
        }
        const color = top ? mix3([222, 132, 115], lip, t) : mix3([241, 161, 139], [205, 100, 94], Math.pow(t, 3));
        const sheen = top ? 0 : 0.55 * bell((t - 0.42) / 0.14) * bell((u - 0.46) / 0.16);
        return mix3(skin, mix3(color, [255, 232, 209], sheen), smooth(t * 4) * smooth(f * 4));
      },
      (u, t, s) => {
        const { x, f, up, lo } = lips(u, s);
        const h = isAnimeMale ? (top ? 1.5 : 1.9) : isAnimeFemaleFresh ? (top ? 2.1 : 2.6) : isAnimeElf ? (top ? 1.7 : 2.1) : top ? 3.85 + 1.05 * bell((Math.abs(x) - 4) / 2.6) : 4.95;
        const v = (top ? up : lo) + (top ? -1 : 1) * h * (1 - t) * f;
        return [
          x,
          v,
          Z(x, v) + (isAnimeElf || isAnimeMale || isAnimeFemaleFresh ? 0.24 : 0.38) + f * (t * 0.3 + (isAnimeElf || isAnimeMale || isAnimeFemaleFresh ? 0.45 : top ? 0.74 : 1.07) * 4 * t * (1 - t)),
        ];
      }
    );
    patch(
      'retorno dos lábios',
      84,
      6,
      (_u, t) => mix3(isAnimeMale ? [202, 150, 122] : isAnimeFemaleFresh ? [214, 140, 134] : isAnimeElf ? [216, 162, 148] : lip, [85, 38, 43], t),
      (u, t, s) => {
        const { x, up, lo, f } = lips(u, s);
        const v = top ? up : lo;
        return [x, v + (top ? 1 : -1) * 0.24 * t * f, Z(x, v) + 0.32 + f * 0.35 - t * 3.25];
      }
    );
  }

  patch(
    'linha de contato',
    84,
    3,
    (u, t) => {
      if (isAnimeElf || isAnimeMale || isAnimeFemaleFresh) {
        const a = Math.abs(2 * u - 1);
        const centerSoft = (isAnimeMale ? 0.15 : 0.22) * bell(a / 0.22);
        const edgeFade = smooth((1 - a) / 0.14);
        const ink = mix3(isAnimeMale ? [92, 62, 48] : isAnimeFemaleFresh ? [116, 66, 64] : [104, 74, 68], isAnimeMale ? [138, 96, 76] : [156, 102, 96], t * 0.5 + centerSoft);
        return mix3(skin, ink, edgeFade * (0.94 - centerSoft));
      }
      return mix3([166, 95, 75], [226, 156, 126], t);
    },
    (u, t, s) => {
      const { x, up, f } = lips(u, s);
      const thick = isAnimeElf || isAnimeMale || isAnimeFemaleFresh ? (s.open > 0.08 ? 0.14 : 0.48) : 0.78;
      const v = up + (thick * t - thick * 0.48) * Math.pow(f, 0.38);
      return [x, v, Z(x, v) + (isAnimeElf || isAnimeMale || isAnimeFemaleFresh ? 0.62 : 0.86) + f * 0.22];
    }
  );
  patch(
    'interior oral',
    84,
    18,
    () => [78, 32, 43],
    (u, t, s) => {
      const { x, up, lo, f } = lips(u, s);
      const v = lerp(up, lo, t);
      return [x, v, Z(x, v) - 2.25 - f * 4 * t * (1 - t)];
    }
  );
  for (const teeth of [false, true]) {
    patch(
      teeth ? 'dentes' : 'língua',
      64,
      8,
      (_u, t) => (teeth ? mix3([226, 200, 186], [255, 244, 227], t) : [196, 85, 96]),
      (u, t, s) => {
        const { x, f, up, lo } = lips(0.09 + 0.82 * u, s);
        const v = teeth ? up + (lo - up) * t * 0.21 * s.open : lo - (lo - up) * t * 0.32 * s.open * f;
        return [x, v, Z(x, v) - 1.8 + 0.32 * f];
      }
    );
  }

  // Ears attached onto the temple & mastoid rails (human or pointed elf)
  const earN = 45;
  const earM = 45;
  const activeEarLandmarks = profile.earStyle === 'elf' ? elfEarLandmarks : earLandmarks;
  const earSamples: number[][] = [];
  for (let i = 0; i <= earN; i++) {
    const row = activeEarLandmarks.map((line) => railCurve(line, i / earN));
    for (let j = 0; j <= earM; j++) earSamples.push(railCurve(row, j / earM));
  }
  const earAt = (u: number, t: number) => earSamples[Math.round(u * earN) * (earM + 1) + Math.round(t * earM)];
  for (const side of [-1, 1]) {
    const coords: [number, number, number][] = earSamples.map(([x, y, z]) => {
      const mx = isAnimeMale ? 38.0 + (x - 42.0) * 0.78 : isAnimeFemaleFresh ? 37.5 + (x - 42.0) * 0.82 : x;
      const my = isAnimeMale ? y - 6.5 : isAnimeFemaleFresh ? y - 5.5 : y;
      const mz = isAnimeMale ? z - 2.5 : isAnimeFemaleFresh ? z - 2.0 : z;
      return [(side * mx) / 0.842, 119 + (my - 121) * 1.184, mz];
    });
    patch(
      'orelha',
      earN,
      earM,
      (u, t) => mix3(skin, isAnimeMale ? [168, 114, 88] : [168, 102, 88], Math.max(0, earAt(u, t)[3])),
      (u, t) => coords[Math.round(u * earN) * (earM + 1) + Math.round(t * earM)]
    );
  }

  const localXyz = new Float32Array(count * 3);
  const worldXyz = new Float32Array(count * 3);
  const colors = new Uint8Array(rgb.map(Math.round));
  const mesh = createPigmentMesh(localXyz, colors, triangles);
  mesh.matrixAutoUpdate = false;
  const { geometry } = mesh;
  let lastBlink = Number.NaN;
  let lastGaze = Number.NaN;
  let lastOpen = Number.NaN;
  let lastSmile = Number.NaN;

  function update(s: FaceSculptState, head: THREE.Matrix4) {
    mesh.matrix.copy(head);
    mesh.matrixWorldNeedsUpdate = true;
    if (
      Math.abs(s.blink - lastBlink) < 1e-4 &&
      Math.abs(s.gaze - lastGaze) < 1e-4 &&
      Math.abs(s.open - lastOpen) < 1e-4 &&
      Math.abs(s.smile - lastSmile) < 1e-4
    ) {
      return;
    }
    lastBlink = s.blink;
    lastGaze = s.gaze;
    lastOpen = s.open;
    lastSmile = s.smile;
    for (const { start, n, m, move } of pieces) {
      let idx = start * 3;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const [x, v, z] = move(i / n, j / m, s);
          localXyz[idx++] = x * 0.842 * EXPERIMENT_UNIT;
          localXyz[idx++] = (971 - faceOffsetY - (v - 119) / 1.184) * EXPERIMENT_UNIT;
          localXyz[idx++] = z * EXPERIMENT_UNIT;
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
  }

  function syncWorldXyz(head: THREE.Matrix4): Float32Array {
    const e = head.elements;
    for (let i = 0; i < localXyz.length; i += 3) {
      const a = localXyz[i];
      const b = localXyz[i + 1];
      const c = localXyz[i + 2];
      worldXyz[i] = e[0] * a + e[4] * b + e[8] * c + e[12];
      worldXyz[i + 1] = e[1] * a + e[5] * b + e[9] * c + e[13];
      worldXyz[i + 2] = e[2] * a + e[6] * b + e[10] * c + e[14];
    }
    return worldXyz;
  }

  return { mesh, xyz: worldXyz, colors, update, syncWorldXyz, pieces, dynamic: true };
}

export interface MotionSample {
  drop: number;
  back: number;
  shiftX?: number;
  pelvisPitch?: number;
  pelvisYaw?: number;
  pelvisRoll?: number;
  lean: number;
  spineYaw?: number;
  spineRoll?: number;
  neckPitch?: number;
  neckYaw?: number;
  neckRoll?: number;
  headPitch?: number;
  headYaw?: number;
  headRoll?: number;
  travel: number;
  reach: number;
  swing: number;
  armRaise?: [number, number];
  armForward?: [number, number];
  armYaw?: [number, number];
  armTwist?: [number, number];
  elbowBend?: [number, number];
  forearmTwist?: [number, number];
  wristPitch?: [number, number];
  wristYaw?: [number, number];
  wristRoll?: [number, number];
  fingerCurl?: [[number, number, number, number, number], [number, number, number, number, number]];
  fingerSplay?: [[number, number, number, number, number], [number, number, number, number, number]];
  pinchGrip?: [number, number];
  toeIndividual?: [[number, number, number, number, number], [number, number, number, number, number]];
  faceOverride?: {
    blink?: number;
    gaze?: number;
    open?: number;
    smile?: number;
  };
  feet: [[number, number, number], [number, number, number]];
  footX?: [number, number];
  toeBend: [number, number];
  sit: number;
  handIK?: [
    {
      target: [number, number, number];
      pole: [number, number, number];
      weight: number;
      fingerIK?: {
        thumb: [number, number, number];
        index: [number, number, number];
        weight: number;
      };
    } | null,
    {
      target: [number, number, number];
      pole: [number, number, number];
      weight: number;
      fingerIK?: {
        thumb: [number, number, number];
        index: [number, number, number];
        weight: number;
      };
    } | null,
  ];
  zipOpen?: number;
  zipPullTilt?: number;
  zipFlutter?: number;
  handPose22?: [readonly number[] | null, readonly number[] | null];
}

const neutralMotion = (): MotionSample => ({
  drop: 0,
  back: 0,
  lean: 0,
  travel: 0,
  reach: 0,
  swing: 0,
  feet: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  toeBend: [0, 0],
  sit: 0,
});

const ramp = (t: number, a: number, b: number): number => smooth((t - a) / Math.max(0.0001, b - a));
const hump = (t: number, a: number, peak: number, b: number): number =>
  t <= peak ? ramp(t, a, peak) : 1 - ramp(t, peak, b);
const gauss = (t: number, center: number, width: number): number => Math.exp(-Math.pow((t - center) / width, 2));

export function sampleExperimentAction(
  action: ExperimentAction,
  time: number,
  armGuide: ExperimentArmGuide = DEFAULT_ARM_GUIDE,
  legGuide?: ExperimentLegGuide,
  glbHandClip: GlbHandClipId = 'openClose'
): MotionSample {
  const ankleGuide = legGuide?.ankle ?? [42, 1028, -15];
  const dyBall = Math.max(18, 1081 - ankleGuide[1]);
  const dzBall = Math.max(28, 46 - ankleGuide[2]);
  const walkToe = armGuide.toe ? Math.min(dzBall + 8, armGuide.toe * 0.65) : dzBall;
  const tau = 2 * Math.PI;
  const s = neutralMotion();
  if (action === 'walk') {
    const phase = time / EXPERIMENT_PERIOD;
    s.travel = phase * EXPERIMENT_STRIDE;
    s.drop = 0.008 + 0.037 * (0.5 + 0.5 * Math.cos(2 * tau * phase));
    s.shiftX = 0.014 * Math.sin(tau * phase);
    s.pelvisYaw = 0.065 * Math.cos(tau * phase);
    s.pelvisRoll = -0.032 * Math.sin(tau * phase);
    s.lean = 0.055 + 0.012 * Math.cos(2 * tau * phase);
    s.spineYaw = -0.075 * Math.cos(tau * phase);
    s.spineRoll = 0.025 * Math.sin(tau * phase);
    s.headYaw = 0.02 * Math.cos(tau * phase);
    s.swing = 0.28 * Math.cos(tau * phase);
    // Natural relaxed finger cascade during walk (never stiff flat mannequins!)
    const swingL = Math.cos(tau * phase);
    s.wristPitch = [-0.06 + 0.05 * swingL, -0.06 - 0.05 * swingL];
    s.fingerCurl = [
      [0.14, 0.18 + 0.04 * swingL, 0.24 + 0.04 * swingL, 0.30 + 0.04 * swingL, 0.36 + 0.04 * swingL],
      [0.14, 0.18 - 0.04 * swingL, 0.24 - 0.04 * swingL, 0.30 - 0.04 * swingL, 0.36 - 0.04 * swingL],
    ];
    s.toeIndividual = [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ];
    for (let i = 0; i < 2; i++) {
      const p = (phase + i * 0.5) % 1;
      const stance = 0.57;
      const half = (stance * EXPERIMENT_STRIDE) / 2;
      const roll = 0.34 * smooth((p - 0.40) / 0.17) * (1 - smooth((p - stance) / 0.23));
      const ankleY = dyBall * EXPERIMENT_UNIT * (Math.cos(roll) - 1) + walkToe * EXPERIMENT_UNIT * Math.sin(roll);
      const ankleZ = dyBall * EXPERIMENT_UNIT * Math.sin(roll) + walkToe * EXPERIMENT_UNIT * (1 - Math.cos(roll));
      if (p <= stance) {
        s.feet[i] = [half - p * EXPERIMENT_STRIDE + ankleZ, ankleY, roll];
        s.toeBend[i] = -roll;
        const pushGrip = smooth((p - 0.38) / 0.18) * 0.09;
        s.toeIndividual[i] = [pushGrip * 0.5, pushGrip, pushGrip * 1.15, pushGrip * 1.25, pushGrip * 1.35];
      } else {
        const t = (p - stance) / (1 - stance);
        const toeRelax = 1 - smooth((p - stance) / 0.14);
        s.feet[i] = [
          -half + EXPERIMENT_STRIDE * (smooth(t) - t * (1 - stance)) + ankleZ,
          0.063 * Math.pow(Math.sin(Math.PI * t), 2) + ankleY,
          roll,
        ];
        s.toeBend[i] = -roll * toeRelax;
        const midAirSpread = -0.08 * Math.sin(Math.PI * t);
        s.toeIndividual[i] = [midAirSpread * 0.5, midAirSpread, midAirSpread * 1.1, midAirSpread * 1.15, midAirSpread * 1.2];
      }
    }
  } else if (action === 'tiptoe') {
    // Organic 6.0s character vignette:
    // 0.0-0.85s: soft anticipation & glance up
    // 0.85-2.15s: stretching high on tiptoes (asymmetric reaching right arm higher, spine S-curve, toes gripping)
    // 2.15-3.12s: over-reaches slightly -> delicate ankle/hip wobble, arms windmill out, startled "opa!"
    // 3.12-3.92s: quick forward catch-step with right foot to avoid falling + soft knee absorption cushion
    // 3.92-4.95s: weight settles, relaxed arms drop with gentle follow-through, amused relieved smile & head tilt
    // 4.95-6.00s: light step back to neutral for a seamless infinite loop
    const cycle = 6.0;
    const t = ((time % cycle) + cycle) % cycle;

    // Subtle living breath throughout the entire clip
    const breath = Math.sin((t / cycle) * tau * 2.0);
    const microSway = Math.sin(t * 2.1 + 0.4) * 0.004;

    // 1. Key phase envelopes
    const prepDip = hump(t, 0.08, 0.48, 0.92);
    const stretchUp = ramp(t, 0.52, 1.48) * (1 - ramp(t, 2.75, 3.25));
    const extraReach = hump(t, 1.45, 2.10, 2.62); // pushing 2cm higher -> triggers imbalance!
    const wobbleEnv = hump(t, 2.05, 2.68, 3.26);
    const tipForward = ramp(t, 2.45, 3.22) * (1 - ramp(t, 3.72, 4.35));
    const stepLaunch = ramp(t, 3.06, 3.54);
    const stepHold = stepLaunch * (1 - ramp(t, 5.00, 5.76));
    const stepAir = hump(t, 3.06, 3.30, 3.55);
    const catchDip = hump(t, 3.44, 3.70, 4.24);
    const reliefEnv = hump(t, 4.02, 4.55, 5.38);
    const stepBackAir = hump(t, 5.02, 5.38, 5.76);
    const stepBackShift = hump(t, 4.86, 5.32, 5.88);

    // Organic balance wobble oscillation (slightly irregular frequencies so it never looks robotic)
    const wobbleWave =
      wobbleEnv * (Math.sin((t - 2.05) * 14.5) * 0.72 + Math.sin((t - 2.05) * 23.0 + 0.9) * 0.28);
    const ankleTremorL = wobbleEnv * 0.052 * Math.sin((t - 2.05) * 18.0);
    const ankleTremorR = wobbleEnv * 0.056 * Math.sin((t - 2.05) * 19.5 + 1.1);

    // 2. Foot rolls & kinematics (zero-slip ball-of-foot math!)
    // Left foot (i = 0): stays anchored at z=0; rises on tiptoes -> trembles -> stays on ball as rear pivot during step -> settles softly
    const rollL = THREE.MathUtils.clamp(
      0.56 * stretchUp +
        0.10 * extraReach +
        ankleTremorL +
        0.48 * stepHold * (1 - 0.16 * reliefEnv) +
        0.12 * stepBackAir,
      0,
      0.66
    );
    const ankleYL = dyBall * EXPERIMENT_UNIT * (Math.cos(rollL) - 1) + dzBall * EXPERIMENT_UNIT * Math.sin(rollL);
    const ankleZL = dyBall * EXPERIMENT_UNIT * Math.sin(rollL) + dzBall * EXPERIMENT_UNIT * (1 - Math.cos(rollL));

    // Right foot (i = 1): rises on tiptoes -> trembles -> launches forward 27cm catch step -> plants flat -> steps casually back
    const rollR = THREE.MathUtils.clamp(
      0.56 * stretchUp +
        0.11 * extraReach +
        ankleTremorR +
        0.18 * stepAir * (1 - ramp(t, 3.28, 3.52)) +
        0.22 * stepBackAir,
      0,
      0.66
    );
    const ankleYR = dyBall * EXPERIMENT_UNIT * (Math.cos(rollR) - 1) + dzBall * EXPERIMENT_UNIT * Math.sin(rollR);
    const ankleZR = dyBall * EXPERIMENT_UNIT * Math.sin(rollR) + dzBall * EXPERIMENT_UNIT * (1 - Math.cos(rollR));

    const rightStepZ = 0.275 * stepHold;
    const rightLift = 0.072 * Math.sin(Math.PI * stepAir) + 0.044 * Math.sin(Math.PI * stepBackAir);
    const rightFootX = -0.024 * stepHold;
    const leftFootX = 0.008 * stepHold;

    s.feet[0] = [ankleZL, ankleYL, rollL];
    s.feet[1] = [rightStepZ + ankleZR, rightLift + ankleYR, rollR];
    s.footX = [leftFootX, rightFootX];

    // Metatarsal toe bends: planted toes stay flat (-roll), mid-air foot relaxes toes naturally!
    const rightToeGround = 1 - Math.max(stepAir, stepBackAir) * 0.72;
    s.toeBend = [-rollL, -rollR * rightToeGround];

    // Individual 5-toe articulation: gripping tightly on wobble, flexing asymmetrically during stretch, spreading lightly mid-step!
    const gripL = 0.05 * stretchUp + 0.18 * wobbleEnv + 0.07 * catchDip;
    const gripR = 0.06 * stretchUp + 0.21 * wobbleEnv;
    const airSpreadR = -0.15 * stepAir - 0.10 * stepBackAir;
    const settleToe = 0.04 * reliefEnv * Math.sin(t * 4.5);
    s.toeIndividual = [
      [
        gripL * 0.42,
        gripL * 0.85,
        gripL * 1.05,
        gripL * 1.18 + settleToe,
        gripL * 1.28 + settleToe * 1.2,
      ],
      [
        gripR * 0.45 + airSpreadR * 0.45,
        gripR * 0.90 + airSpreadR * 0.95,
        gripR * 1.08 + airSpreadR * 1.05,
        gripR * 1.20 + airSpreadR * 1.15,
        gripR * 1.30 + airSpreadR * 1.25,
      ],
    ];

    // 3. Pelvis & Center of Mass (organic lift, forward balance drift, catch-step drop & recoil!)
    const standAnkleY = lerp(ankleYL, Math.min(ankleYL, ankleYR), 0.35 * (1 - stepHold));
    const pelvisLiftTiptoe = standAnkleY * (1 - stepHold * 0.88);
    s.drop =
      -pelvisLiftTiptoe +
      0.017 * prepDip +
      0.064 * catchDip +
      0.014 * stepHold * (1 - catchDip) +
      0.010 * stepBackAir -
      0.0025 * breath;
    const forwardDrift =
      ankleZL * (1 - stepHold) +
      0.048 * tipForward +
      0.152 * stepHold +
      0.016 * catchDip -
      0.025 * stepBackShift;
    s.back = -forwardDrift;
    s.shiftX =
      microSway +
      0.013 * prepDip -
      0.014 * stretchUp -
      0.008 * extraReach +
      0.024 * wobbleWave -
      0.022 * catchDip -
      0.012 * stepHold * (1 - stepBackShift) +
      0.028 * stepBackShift;
    s.pelvisPitch = 0.03 * prepDip - 0.045 * stretchUp + 0.08 * tipForward + 0.07 * catchDip;
    s.pelvisYaw = 0.055 * stretchUp + 0.05 * wobbleWave - 0.135 * stepHold - 0.03 * catchDip;
    s.pelvisRoll = -0.025 * prepDip + 0.035 * stretchUp + 0.068 * wobbleWave - 0.048 * catchDip + 0.045 * stepBackShift;

    // 4. Spine, Chest, Neck & Head (graceful S-curve stretch -> startled forward tip -> amused head tilt!)
    s.lean =
      0.04 * prepDip -
      0.095 * stretchUp -
      0.045 * extraReach +
      0.245 * tipForward +
      0.135 * catchDip +
      0.025 * reliefEnv +
      0.012 * breath;
    s.spineYaw =
      0.105 * stretchUp +
      0.055 * extraReach -
      0.175 * wobbleWave +
      0.165 * stepHold * (1 - 0.45 * reliefEnv) -
      0.06 * reliefEnv;
    s.spineRoll =
      0.02 * prepDip +
      0.068 * stretchUp +
      0.045 * extraReach -
      0.125 * wobbleWave +
      0.045 * catchDip -
      0.035 * reliefEnv;

    s.neckPitch = -0.09 * stretchUp - 0.04 * extraReach + 0.08 * tipForward + 0.04 * reliefEnv;
    s.neckYaw = -0.04 * stretchUp + 0.07 * wobbleWave - 0.05 * reliefEnv;
    s.neckRoll = -0.04 * stretchUp + 0.07 * wobbleWave + 0.05 * reliefEnv;

    s.headPitch =
      -0.08 * prepDip -
      0.22 * stretchUp -
      0.08 * extraReach +
      0.18 * tipForward +
      0.09 * catchDip +
      0.05 * reliefEnv;
    s.headYaw =
      -0.06 * stretchUp +
      0.12 * wobbleWave -
      0.08 * catchDip -
      0.14 * reliefEnv +
      0.05 * stepBackAir;
    s.headRoll =
      -0.05 * stretchUp -
      0.10 * wobbleWave +
      0.04 * catchDip +
      0.11 * reliefEnv;

    // 5. Asymmetric, Loose, Expressive Arms, Forearms & Wrists (overlapping follow-through!)
    // Right arm (i = 1) leads 0.16s earlier and reaches gracefully high trying to touch something overhead;
    // Left arm (i = 0) floats lighter & wider-lower (natural asymmetry!), then BOTH arms drop out to shoulder-level
    // counterbalance when she loses balance on the wobble (mutually exclusive from overhead reach!).
    const stretchR = ramp(t, 0.36, 1.38) * (1 - ramp(t, 2.02, 2.58));
    const stretchL = ramp(t, 0.56, 1.56) * (1 - ramp(t, 1.96, 2.48));
    const windmillEnv = hump(t, 2.16, 2.78, 3.48);
    const catchArmEnv = hump(t, 3.12, 3.68, 4.42);
    const relaxSway = reliefEnv * Math.sin((t - 3.95) * 4.2);

    const raiseL =
      0.08 +
      0.04 * prepDip +
      1.42 * stretchL +
      0.10 * extraReach * stretchL +
      1.26 * windmillEnv +
      0.46 * catchArmEnv +
      0.05 * relaxSway +
      0.03 * stepBackAir;
    const raiseR =
      0.09 +
      0.05 * prepDip +
      2.24 * stretchR +
      0.12 * extraReach * stretchR +
      1.08 * windmillEnv +
      0.34 * catchArmEnv -
      0.04 * relaxSway +
      0.05 * stepBackAir;

    // Remember: when arm is down, negative X swings forward; when overhead (raise > 1.7), positive X tilts arm forward!
    const fwdL =
      -0.10 * prepDip +
      0.12 * stretchL -
      0.38 * windmillEnv * (0.65 + 0.35 * wobbleWave) -
      0.44 * catchArmEnv +
      0.08 * relaxSway -
      0.12 * stepBackAir;
    const fwdR =
      -0.14 * prepDip +
      0.26 * stretchR +
      0.10 * extraReach * stretchR +
      0.24 * windmillEnv * (0.65 - 0.35 * wobbleWave) +
      0.26 * catchArmEnv -
      0.07 * relaxSway +
      0.14 * stepBackAir;

    const elbowL =
      0.16 +
      0.24 * prepDip +
      0.44 * stretchL * (1 - 0.25 * extraReach) +
      0.46 * windmillEnv +
      0.52 * catchArmEnv +
      0.14 * reliefEnv +
      0.06 * Math.abs(relaxSway);
    const elbowR =
      0.15 +
      0.28 * prepDip +
      0.18 * stretchR * (1 - 0.55 * extraReach) +
      0.38 * windmillEnv +
      0.38 * catchArmEnv +
      0.18 * reliefEnv +
      0.05 * Math.abs(relaxSway);

    // Humeral axial rotation + forearm pronation/supination so palms turn naturally (inward when reaching up, down when balancing!)
    const armTwL = 0.22 * stretchL - 0.42 * windmillEnv - 0.22 * catchArmEnv + 0.08 * reliefEnv;
    const armTwR = 0.38 * stretchR - 0.34 * windmillEnv - 0.16 * catchArmEnv + 0.07 * reliefEnv;
    const faTwL = 0.26 * stretchL + 0.48 * windmillEnv + 0.24 * catchArmEnv + 0.08 * reliefEnv;
    const faTwR = 0.38 * stretchR + 0.42 * windmillEnv + 0.18 * catchArmEnv + 0.07 * reliefEnv;

    // Soft overlapping wrist follow-through (delayed ~0.12s behind arm motion!)
    const wristLagUp = hump(t, 0.45, 1.15, 2.25);
    const wristFlick = hump(t, 2.25, 2.86, 3.62);
    const wristPitchL = -0.14 * wristLagUp + 0.28 * wristFlick - 0.18 * catchArmEnv - 0.07 * reliefEnv;
    const wristPitchR = -0.18 * wristLagUp + 0.24 * wristFlick - 0.14 * catchArmEnv - 0.06 * reliefEnv;
    const wristRollL = 0.10 * stretchL - 0.22 * wristFlick + 0.09 * catchArmEnv + 0.04 * relaxSway;
    const wristRollR = -0.12 * stretchR + 0.18 * wristFlick - 0.08 * catchArmEnv - 0.04 * relaxSway;

    s.armRaise = [raiseL, raiseR];
    s.armForward = [fwdL, fwdR];
    s.armYaw = [0.08 * stretchL - 0.16 * windmillEnv, -0.10 * stretchR + 0.14 * windmillEnv];
    s.armTwist = [armTwL, armTwR];
    s.elbowBend = [elbowL, elbowR];
    s.forearmTwist = [faTwL, faTwR];
    s.wristPitch = [wristPitchL, wristPitchR];
    s.wristRoll = [wristRollL, wristRollR];

    // 6. All 10 Hand Fingers: gentle natural cascade at rest -> delicate stretch overhead -> wide startled splay on wobble -> soft curled relief!
    const relaxBase = 1 - Math.max(stretchR, windmillEnv, catchArmEnv, reliefEnv);
    const curlAmtL = THREE.MathUtils.clamp(
      0.20 * relaxBase + 0.14 * stretchL - 0.22 * windmillEnv + 0.18 * catchArmEnv + 0.24 * reliefEnv,
      -0.12,
      0.34
    );
    const curlAmtR = THREE.MathUtils.clamp(
      0.19 * relaxBase + 0.04 * stretchR - 0.05 * extraReach - 0.20 * windmillEnv + 0.16 * catchArmEnv + 0.22 * reliefEnv,
      -0.14,
      0.34
    );
    const fingerWave = 0.032 * Math.sin(t * 5.2);
    const splayL = 0.18 * stretchL + 1.15 * windmillEnv + 0.22 * catchArmEnv;
    const splayR = 0.36 * stretchR + 0.30 * extraReach * stretchR + 1.05 * windmillEnv + 0.18 * catchArmEnv;

    s.fingerCurl = [
      [
        curlAmtL * 0.56,
        curlAmtL * 0.72 + fingerWave,
        curlAmtL * 0.88 + fingerWave * 0.6,
        curlAmtL * 1.04 - fingerWave * 0.4,
        curlAmtL * 1.18 - fingerWave * 0.7,
      ],
      [
        curlAmtR * 0.54,
        curlAmtR * 0.68 - fingerWave * 0.7,
        curlAmtR * 0.84 - fingerWave * 0.4,
        curlAmtR * 1.02 + fingerWave * 0.4,
        curlAmtR * 1.16 + fingerWave * 0.7,
      ],
    ];
    s.fingerSplay = [
      [0.24 * splayL, 0.14 * splayL, 0.02 * splayL, -0.09 * splayL, -0.17 * splayL],
      [0.26 * splayR, 0.15 * splayR, 0.02 * splayR, -0.09 * splayR, -0.18 * splayR],
    ];

    // 7. Expressive Live Face Sync (focused smile reaching -> startled "opa!" gasp -> relieved warm smile + natural blinks!)
    const startled = hump(t, 2.38, 2.96, 3.68);
    const blinkWave = Math.min(1, 1.15 * (gauss(t, 1.12, 0.085) + gauss(t, 4.24, 0.095)));
    s.faceOverride = {
      blink: blinkWave * (1 - startled * 0.85),
      gaze: 0.24 * stretchUp - 0.32 * wobbleWave - 0.18 * reliefEnv,
      open: THREE.MathUtils.clamp(0.46 * startled + 0.11 * gauss(t, 4.35, 0.28), 0, 0.65),
      smile: THREE.MathUtils.clamp(0.36 * stretchUp * (1 - startled) + 0.74 * reliefEnv, 0, 0.85),
    };
  } else if (action === 'zipper') {
    // 5.6-second procedural anime jacket-zipper vignette (seamless loop):
    //   Uses Continuous-Arc Cartesian Arm IK (weight = 1.0 throughout) so shoulders NEVER slerp-flip, salute, or clip torso,
    //   plus real 3D grip sockets on the hinged brass teardrop pull tab driven by 3-phalanx CCD Finger IK!
    //   0.00–0.84s: Right hand sweeps cleanly up in front of torso to clamp brass pull tab at collarbone; left hand lightly steadies lapel
    //   0.84–2.34s: Smooth unzip downward (zipOpen: 0 -> 1) with elastic cloth tension & torso follow-through; left hand lowers calmly in front
    //   2.34–3.35s: Clean release & casual anime lapel-fluff pose + warm smile
    //   3.35–3.84s: Right hand arcs smoothly down to bottom hem & clamps pull tab
    //   3.84–5.04s: Smooth zip back up (zipOpen: 1 -> 0) closing burgundy flaps together
    //   5.04–5.60s: Right hand lowers smoothly along front-of-body arc back to relaxed rest pose
    const PERIOD = 5.6;
    const t = ((time % PERIOD) + PERIOD) % PERIOD;
    const breath = Math.sin((t / PERIOD) * Math.PI * 2);

    // Smooth piecewise 3D waypoint track evaluator (Hermite-eased per segment for organic, collision-free front arcs)
    const evalTrack3 = (keys: Array<[number, [number, number, number]]>, curT: number): [number, number, number] => {
      if (curT <= keys[0][0]) return [keys[0][1][0], keys[0][1][1], keys[0][1][2]];
      const last = keys[keys.length - 1];
      if (curT >= last[0]) return [last[1][0], last[1][1], last[1][2]];
      let idx = 1;
      while (idx < keys.length - 1 && keys[idx][0] < curT) idx++;
      const [t0, p0] = keys[idx - 1];
      const [t1, p1] = keys[idx];
      const u = smooth((curT - t0) / Math.max(0.0001, t1 - t0));
      return [lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u), lerp(p0[2], p1[2], u)];
    };

    const unzipRamp = ramp(t, 0.88, 2.32);
    const rezipRamp = ramp(t, 3.88, 5.02);
    const zipOpen = THREE.MathUtils.clamp(Math.pow(unzipRamp, 1.06) * (1 - rezipRamp), 0, 1);

    const pinchRight = THREE.MathUtils.clamp(
      ramp(t, 0.62, 0.84) * (1 - ramp(t, 2.32, 2.54)) +
        ramp(t, 3.60, 3.84) * (1 - ramp(t, 5.00, 5.24)),
      0,
      1
    );
    const pullActive = THREE.MathUtils.clamp(
      ramp(t, 0.80, 0.96) * (1 - ramp(t, 2.28, 2.46)) +
        ramp(t, 3.78, 3.94) * (1 - ramp(t, 4.96, 5.12)),
      0,
      1
    );
    const zipPullTilt = THREE.MathUtils.clamp(pullActive * 0.96 + pinchRight * 0.34, 0, 1);

    // Exact 3D grip center of the hinged brass teardrop pull tab (single source of truth!)
    const tabCenter = sampleFemaleJacketZipperTabCenter(zipOpen, zipPullTilt);
    const topTab = sampleFemaleJacketZipperTabCenter(0, 0.65);
    const botTab = sampleFemaleJacketZipperTabCenter(1, 0.65);

    // Ergonomic right wrist offset interpolated from collarbone (forearm angled up -> wrist below tab) to waist hem (wrist level/slightly above tab)
    const gripWrist = (tab: [number, number, number], open01: number): [number, number, number] => [
      tab[0] - lerp(48, 54, open01),
      tab[1] + lerp(34, -4, open01),
      tab[2] + lerp(8, 2, open01),
    ];
    const liveRightGrip = gripWrist(tabCenter, zipOpen);
    const topRightGrip = gripWrist(topTab, 0);
    const botRightGrip = gripWrist(botTab, 1);

    // Continuous front-of-body 3D wrist trajectory for Right Hand (ZERO salutes, ZERO torso clipping!)
    const rightRest: [number, number, number] = [-142, 548 + 2 * breath, 12];
    let rightWristTarget: [number, number, number];
    if (t >= 0.82 && t <= 2.34) {
      rightWristTarget = liveRightGrip;
    } else if (t >= 3.82 && t <= 5.02) {
      rightWristTarget = liveRightGrip;
    } else if (t < 0.82) {
      rightWristTarget = evalTrack3(
        [
          [0.0, rightRest],
          [0.32, [-132, 446, 74]],
          [0.56, [-106, 366, 94]],
          [0.72, [topRightGrip[0] - 12, topRightGrip[1] + 10, topRightGrip[2] + 14]],
          [0.82, topRightGrip],
        ],
        t
      );
    } else if (t < 3.82) {
      rightWristTarget = evalTrack3(
        [
          [2.34, botRightGrip],
          [2.64, [-122, 496, 62]],
          [2.98, [-144, 530, 32]],
          [3.38, [-134, 514, 58]],
          [3.66, [botRightGrip[0] - 14, botRightGrip[1] + 8, botRightGrip[2] + 14]],
          [3.82, botRightGrip],
        ],
        t
      );
    } else {
      rightWristTarget = evalTrack3(
        [
          [5.02, topRightGrip],
          [5.20, [-98, 368, 92]],
          [5.40, [-130, 464, 64]],
          [5.6, rightRest],
        ],
        t
      );
    }
    // Right elbow pole ALWAYS behind-outward-below shoulder (-Z keeps analytical 2-bone IK basis 100% flip-free!)
    const rightPole: [number, number, number] = [-225, lerp(455, 550, zipOpen), -36];

    // Real 3D grip sockets on opposite faces of the brass teardrop pull tab (driven by 3-phalanx CCD Finger IK!)
    const rightThumbSocket: [number, number, number] = [
      tabCenter[0] - 2.4,
      tabCenter[1] - 0.4,
      tabCenter[2] + 2.0,
    ];
    const rightIndexSocket: [number, number, number] = [
      tabCenter[0] + 2.2,
      tabCenter[1] - 1.0,
      tabCenter[2] - 1.6,
    ];

    // Subtle anime shrug/flutter right after unzipping
    const fluffEnv = hump(t, 2.40, 2.88, 3.45);
    const zipFlutter = fluffEnv * Math.sin((t - 2.40) * 9.5);

    // Continuous front-of-body 3D wrist trajectory for Left Hand (steadies upper-left lapel, then lowers calmly in front — NEVER behind back!)
    const leftRest: [number, number, number] = [142, 548 + 2 * breath, 12];
    const leftSteadyEnv = ramp(t, 0.34, 0.78) * (1 - ramp(t, 1.18, 1.68));
    const pinchLeft = ramp(t, 0.60, 0.84) * (1 - ramp(t, 1.14, 1.46));
    const leftLapelY = lerp(328, 344, zipOpen);
    const { z: leftZ } = sampleFemaleJacketZipperCenter(leftLapelY);
    const lapelOpenX = smooth((lerp(FEMALE_JACKET_ZIP_TOP_Y, FEMALE_JACKET_ZIP_BOT_Y, zipOpen) - leftLapelY) / 44);
    const leftLapelWrist: [number, number, number] = [
      104 + 14 * lapelOpenX,
      leftLapelY + 30,
      leftZ + 18,
    ];
    const leftWristTarget = evalTrack3(
      [
        [0.0, leftRest],
        [0.34, [132, 466, 62]],
        [0.58, [108, 392, 84]],
        [0.82, leftLapelWrist],
        [1.18, leftLapelWrist],
        [1.46, [112, 412, 78]],
        [1.82, [134, 492, 48]],
        [2.22, leftRest],
        [2.88, [148, 536, 26]],
        [3.55, leftRest],
        [5.6, leftRest],
      ],
      t
    );
    const leftPole: [number, number, number] = [225, 474, -38];

    s.zipOpen = zipOpen;
    s.zipPullTilt = zipPullTilt;
    s.zipFlutter = zipFlutter;
    s.handIK = [
      { target: leftWristTarget, pole: leftPole, weight: 1.0 },
      {
        target: rightWristTarget,
        pole: rightPole,
        weight: 1.0,
        fingerIK: pinchRight > 0.002 ? { thumb: rightThumbSocket, index: rightIndexSocket, weight: pinchRight } : undefined,
      },
    ];

    // Subtle living posture (pelvis counter-shift, torso rotation, looking down slightly at zipper -> confident smile up!)
    const reachUpEnv = ramp(t, 0.16, 0.78) * (1 - ramp(t, 2.36, 2.76));
    const reachDownEnv = ramp(t, 3.32, 3.82) * (1 - ramp(t, 5.02, 5.44));
    const activeZip = Math.max(reachUpEnv, reachDownEnv);
    s.drop = 0.004 * activeZip + 0.0025 * breath;
    s.shiftX = 0.010 * reachUpEnv - 0.010 * fluffEnv + 0.008 * reachDownEnv;
    s.pelvisYaw = -0.042 * reachUpEnv + 0.052 * fluffEnv - 0.038 * reachDownEnv;
    s.pelvisRoll = -0.016 * reachUpEnv + 0.022 * fluffEnv - 0.014 * reachDownEnv;
    s.lean = 0.038 * activeZip - 0.028 * fluffEnv + 0.008 * breath;
    s.spineYaw = 0.072 * reachUpEnv - 0.068 * fluffEnv + 0.062 * reachDownEnv;
    s.spineRoll = -0.026 * reachUpEnv + 0.038 * fluffEnv - 0.022 * reachDownEnv;
    s.neckPitch = 0.08 * activeZip - 0.04 * fluffEnv;
    s.headPitch = 0.16 * reachUpEnv + 0.22 * reachDownEnv - 0.05 * fluffEnv;
    s.headYaw = -0.065 * reachUpEnv + 0.095 * fluffEnv - 0.055 * reachDownEnv;
    s.headRoll = 0.055 * reachUpEnv - 0.085 * fluffEnv + 0.05 * reachDownEnv;

    // Calm, straight, natural wrist orientation (ZERO floppy/over-bent wrist!)
    s.forearmTwist = [
      0.10 + 0.18 * leftSteadyEnv + 0.08 * fluffEnv,
      0.10 + 0.28 * pinchRight + 0.10 * activeZip + 0.08 * fluffEnv,
    ];
    s.wristPitch = [
      -0.03 - 0.04 * leftSteadyEnv + 0.05 * fluffEnv,
      -0.03 - 0.04 * pinchRight + 0.05 * fluffEnv,
    ];
    s.wristYaw = [
      0.04 * leftSteadyEnv,
      -0.06 * pinchRight,
    ];
    s.wristRoll = [
      -0.04 * leftSteadyEnv,
      0.06 * pinchRight - 0.04 * fluffEnv,
    ];

    // Anatomical pinch pre-pose (refined to 0.0mm tab contact by 3-phalanx CCD Finger IK!)
    s.pinchGrip = [pinchLeft * 0.62, pinchRight];
    const relaxL = 0.20 * (1 - pinchLeft * 0.65);
    const relaxR = 0.20 * (1 - pinchRight * 0.65);
    s.fingerCurl = [
      [relaxL * 0.48, relaxL * 0.62, relaxL * 0.82, relaxL * 0.96, relaxL * 1.10],
      [relaxR * 0.48, relaxR * 0.62, relaxR * 0.82, relaxR * 0.96, relaxR * 1.10],
    ];
    s.fingerSplay = [
      [0.03 * (1 - pinchLeft), 0.02 * (1 - pinchLeft), 0, -0.02, -0.04],
      [0.03 * (1 - pinchRight), 0.02 * (1 - pinchRight), 0, -0.02, -0.04],
    ];

    // Expressive face: focused slight smile looking at zipper -> bright warm smile & blink when jacket opens!
    const blinkW = Math.min(1, 1.15 * (gauss(t, 1.25, 0.085) + gauss(t, 3.08, 0.09) + gauss(t, 4.90, 0.085)));
    s.faceOverride = {
      blink: blinkW,
      gaze: -0.22 * reachUpEnv + 0.24 * fluffEnv - 0.18 * reachDownEnv,
      open: THREE.MathUtils.clamp(0.14 * fluffEnv, 0, 0.3),
      smile: THREE.MathUtils.clamp(0.24 * activeZip + 0.76 * fluffEnv, 0, 0.85),
    };
  } else if (action === 'handsGlb') {
    // Retargeted GLB hand animation showcase — natural gravity-relaxed arms, torso, shoulders & head choreography
    // synced directly to the real keyframe rhythms of all 6 extracted GLB clips (ZERO stiff mannequin arms!)
    const clipSample = sampleGlbHandClip(glbHandClip, time);
    const phase = clipSample.phase;
    const breath = Math.sin(phase * Math.PI * 2);
    const sway = Math.sin(phase * Math.PI * 2 - 0.55);

    // Default relaxed conversational upper-body framing (soft elbows hanging naturally near ribs)
    let lTarget: [number, number, number] = [84 + 5 * sway, 424 + 5 * breath, 96 + 4 * breath];
    let rTarget: [number, number, number] = [-84 + 5 * sway, 420 - 4 * breath, 98 - 3 * breath];
    let lPole: [number, number, number] = [154, 536, -18];
    let rPole: [number, number, number] = [-154, 536, -18];
    let faTwist: [number, number] = [0.92, 0.86];
    let wPitch: [number, number] = [0.06, 0.04];
    let wYaw: [number, number] = [0.05, -0.05];
    let wRoll: [number, number] = [-0.04, 0.04];
    let spineYaw = 0.03 * sway;
    let spineRoll = 0.015 * sway;
    let lean = 0.018 + 0.008 * breath;
    let headPitch = 0.08 + 0.02 * breath;
    let headYaw = 0.045 * sway;
    let headRoll = 0.03 * sway;
    let shiftX = 0.005 * sway;
    let smile = 0.48 + 0.10 * breath;
    let mouthOpen = 0.04;
    let gaze = -0.10;

    if (glbHandClip === 'openClose') {
      // rigged_hand.glb "Open/Close": open (0.00..0.08) -> solid fist (0.25..0.44) -> finger wave open (0.45..0.78)
      const fistEnv = ramp(phase, 0.08, 0.27) * (1 - ramp(phase, 0.44, 0.72));
      const waveEnv = hump(phase, 0.44, 0.62, 0.82);
      lTarget = [
        88 - 8 * fistEnv + 4 * sway,
        412 - 12 * fistEnv + 6 * waveEnv + 3 * breath,
        102 + 12 * fistEnv - 4 * waveEnv,
      ];
      rTarget = [
        -(84 - 8 * fistEnv) + 4 * sway,
        408 - 14 * fistEnv + 4 * waveEnv - 3 * breath,
        106 + 14 * fistEnv - 4 * waveEnv,
      ];
      lPole = [152 + 6 * fistEnv, 536 - 4 * fistEnv, -18];
      rPole = [-(152 + 6 * fistEnv), 536 - 4 * fistEnv, -18];
      // 3/4 open palm -> 3/4 front-facing clenched fist so curled fingers + wrapped thumb read clearly
      faTwist = [0.76 + 0.18 * fistEnv, 0.72 + 0.18 * fistEnv];
      wPitch = [0.28 - 0.34 * fistEnv + 0.08 * waveEnv, 0.26 - 0.34 * fistEnv + 0.08 * waveEnv];
      wYaw = [0.08 * (1 - fistEnv), -0.08 * (1 - fistEnv)];
      wRoll = [-0.06 + 0.06 * fistEnv, 0.06 - 0.06 * fistEnv];
      lean = 0.016 + 0.022 * fistEnv + 0.006 * breath;
      spineYaw = 0.03 * sway + 0.02 * waveEnv;
      headPitch = 0.10 + 0.04 * fistEnv;
      headRoll = 0.035 * sway - 0.04 * fistEnv;
      smile = 0.44 + 0.16 * waveEnv + 0.06 * breath;
    } else if (glbHandClip === 'italian') {
      // hands_-_free.glb "Italian" (🤌): gather fingertips (0..0.30) -> expressive conversational bounce (0.32..0.82) -> release
      const pinchEnv = ramp(phase, 0.05, 0.30) * (1 - ramp(phase, 0.82, 0.96));
      const talkBob = pinchEnv * Math.sin((phase - 0.30) * Math.PI * 6);
      const talkSide = pinchEnv * Math.cos((phase - 0.30) * Math.PI * 3);
      lTarget = [
        82 - 8 * pinchEnv + 5 * talkSide,
        414 - 14 * pinchEnv + 11 * talkBob,
        108 + 14 * pinchEnv + 7 * talkBob,
      ];
      rTarget = [
        -(80 - 8 * pinchEnv) + 5 * talkSide,
        406 - 16 * pinchEnv + 13 * talkBob,
        112 + 16 * pinchEnv + 8 * talkBob,
      ];
      lPole = [156, 536 + 5 * talkBob, -16];
      rPole = [-156, 536 + 5 * talkBob, -16];
      // Cupped 3/4 upward orientation so the Italian fingertip pinch cone tilts upward toward the listener
      faTwist = [0.90 + 0.08 * pinchEnv, 0.84 + 0.08 * pinchEnv];
      wPitch = [0.06 - 0.16 * pinchEnv + 0.14 * talkBob, 0.04 - 0.16 * pinchEnv + 0.14 * talkBob];
      wYaw = [0.06 * pinchEnv, -0.06 * pinchEnv];
      wRoll = [-0.08 * pinchEnv, 0.08 * pinchEnv];
      lean = 0.022 + 0.018 * pinchEnv + 0.012 * talkBob;
      spineYaw = 0.05 * talkSide;
      spineRoll = 0.032 * talkSide;
      headPitch = 0.05 + 0.05 * talkBob;
      headYaw = -0.07 * talkSide;
      headRoll = 0.085 * pinchEnv + 0.04 * talkSide;
      shiftX = 0.008 * talkSide;
      smile = 0.50 + 0.14 * pinchEnv;
      mouthOpen = 0.06 + 0.10 * Math.max(0, talkBob);
    } else if (glbHandClip === 'heart') {
      // hands_-_free.glb "Heart" (🫶): palms angled 3/4 inward so curved finger arches & opposing thumbs meet cleanly at chest center
      const heartEnv = ramp(phase, 0.05, 0.32) * (1 - ramp(phase, 0.76, 0.96));
      const pulse = heartEnv * Math.sin(phase * Math.PI * 4);
      const wristX = 96 - 34 * heartEnv; // ±62 at peak so curved fingers & thumbs meet cleanly at X=0
      lTarget = [wristX, 412 - 12 * heartEnv + 4 * pulse, 102 + 20 * heartEnv + 3 * breath];
      rTarget = [-wristX, 412 - 12 * heartEnv + 4 * pulse, 102 + 20 * heartEnv + 3 * breath];
      lPole = [156 + 22 * heartEnv, 534 - 16 * heartEnv, -15];
      rPole = [-(156 + 22 * heartEnv), 534 - 16 * heartEnv, -15];
      faTwist = [0.96 + 0.68 * heartEnv, 0.96 + 0.68 * heartEnv];
      wPitch = [0.04 + 0.08 * heartEnv, 0.04 + 0.08 * heartEnv];
      wYaw = [0.06 * heartEnv, -0.06 * heartEnv];
      wRoll = [-0.14 * heartEnv, 0.14 * heartEnv];
      lean = 0.012 + 0.022 * heartEnv + 0.006 * breath;
      spineYaw = 0.02 * sway;
      spineRoll = 0.025 * heartEnv;
      headPitch = 0.07 + 0.03 * heartEnv;
      headYaw = -0.04 * heartEnv;
      headRoll = 0.09 * heartEnv;
      smile = 0.56 + 0.28 * heartEnv;
      mouthOpen = 0.04 + 0.06 * heartEnv;
      gaze = -0.06;
    } else if (glbHandClip === 'shoot') {
      // hands_-_free.glb "Shoot": right arm extends forward aiming with 3 real recoil kicks (phases 0.34, 0.54, 0.75);
      // left arm hangs completely relaxed clear of her skirt beside her hip (ZERO stiff floating chest hand!)
      const aimEnv = ramp(phase, 0.06, 0.24) * (1 - ramp(phase, 0.84, 0.97));
      const recoil = Math.min(
        1,
        gauss(phase, 0.34, 0.032) + gauss(phase, 0.54, 0.032) + gauss(phase, 0.75, 0.032)
      );
      // Relaxed left arm hanging calmly outside skirt/hip with zero fabric clipping
      lTarget = [148 + 3 * sway, 540 + 4 * breath, 36 + 4 * breath];
      lPole = [174, 492, -22];
      // Right arm extended cleanly forward & slightly outward with crisp muzzle kick on each shot
      rTarget = [
        -112 - 6 * aimEnv,
        380 - 14 * aimEnv - 14 * recoil + 3 * breath,
        166 + 56 * aimEnv - 14 * recoil,
      ];
      rPole = [-178, 494 - 6 * recoil, -28];
      // Right forearm pronated to crisp side-profile (+1.48) + forward wrist pitch so index/middle barrel points FORWARD
      faTwist = [1.10, 1.48];
      wPitch = [-0.04, -0.56 * aimEnv + 0.30 * recoil];
      wYaw = [0.02, 0.16 * aimEnv];
      wRoll = [-0.04, 0.08 * aimEnv - 0.06 * recoil];
      lean = 0.015 + 0.018 * aimEnv - 0.014 * recoil;
      spineYaw = 0.14 * aimEnv - 0.03 * recoil;
      spineRoll = -0.03 * aimEnv;
      headPitch = 0.04 - 0.03 * recoil;
      headYaw = -0.06 * aimEnv;
      headRoll = -0.06 * aimEnv;
      shiftX = -0.008 * aimEnv;
      smile = 0.54 + 0.22 * aimEnv;
      mouthOpen = 0.04 + 0.12 * recoil;
      gaze = -0.14 * aimEnv;
    } else if (glbHandClip === 'applause') {
      // hands_-_free.glb "Applause": exact 3-clap rhythm (impacts at phase = 0.167, 0.500, 0.833; open at 0.0, 0.333, 0.667)
      const clapImpact = Math.pow(Math.abs(Math.sin(phase * Math.PI * 3)), 0.72);
      const openAmt = 1 - clapImpact;
      const bounce = clapImpact * 6;
      // Natural slightly diagonal clap (right hand angled subtly above left palm) with soft elbows hanging near waist
      lTarget = [27 + 58 * openAmt, 412 + 4 * openAmt + bounce * 0.5, 108 - 6 * openAmt];
      rTarget = [-(27 + 58 * openAmt), 404 - 5 * openAmt + bounce * 0.5, 112 - 6 * openAmt];
      lPole = [154 + 12 * openAmt, 536 + 4 * openAmt, -18];
      rPole = [-(154 + 12 * openAmt), 536 + 4 * openAmt, -18];
      // Strict palm-to-palm orientation (+1.34 / +1.22) with natural diagonal wrist tilt
      faTwist = [1.34 - 0.14 * openAmt, 1.22 - 0.14 * openAmt];
      wPitch = [0.06 - 0.10 * openAmt, -0.04 - 0.10 * openAmt];
      wYaw = [0.06 * clapImpact, -0.06 * clapImpact];
      wRoll = [-0.14, 0.18];
      lean = 0.020 + 0.016 * clapImpact;
      spineYaw = 0.035 * Math.sin(phase * Math.PI * 2);
      spineRoll = 0.025 * Math.sin(phase * Math.PI * 2);
      headPitch = 0.06 + 0.045 * clapImpact;
      headYaw = 0.04 * Math.sin(phase * Math.PI * 2);
      headRoll = 0.05 * Math.sin(phase * Math.PI * 2);
      smile = 0.62 + 0.22 * clapImpact;
      mouthOpen = 0.06 + 0.12 * clapImpact;
      gaze = -0.08;
    } else {
      // rigged_hand_-_game_model.glb "Pegada Suave": relaxed expressive organic hand flow
      const floatL = Math.sin(phase * Math.PI * 2);
      const floatR = Math.sin(phase * Math.PI * 2 + 0.7);
      lTarget = [86 + 6 * sway, 434 + 8 * floatL, 94 + 6 * floatL];
      rTarget = [-86 + 6 * sway, 428 + 8 * floatR, 98 + 6 * floatR];
      lPole = [154, 538, -16];
      rPole = [-154, 538, -16];
      faTwist = [0.92 + 0.08 * floatL, 0.84 + 0.08 * floatR];
      wPitch = [0.08 + 0.08 * floatL, 0.06 + 0.08 * floatR];
      wYaw = [0.05, -0.05];
      wRoll = [-0.05, 0.05];
    }

    s.handIK = [
      { target: lTarget, pole: lPole, weight: 1.0 },
      { target: rTarget, pole: rPole, weight: 1.0 },
    ];
    s.handPose22 = [clipSample.left, clipSample.right];
    s.forearmTwist = faTwist;
    s.wristPitch = wPitch;
    s.wristYaw = wYaw;
    s.wristRoll = wRoll;
    s.drop = 0.0025 * breath;
    s.shiftX = shiftX;
    s.pelvisYaw = -0.35 * spineYaw;
    s.pelvisRoll = -0.30 * spineRoll;
    s.lean = lean;
    s.spineYaw = spineYaw;
    s.spineRoll = spineRoll;
    s.neckPitch = headPitch * 0.35;
    s.headPitch = headPitch;
    s.headYaw = headYaw;
    s.headRoll = headRoll;
    s.faceOverride = {
      blink: Math.min(1, 1.15 * gauss(phase, 0.58, 0.042)),
      gaze,
      open: THREE.MathUtils.clamp(mouthOpen, 0, 0.32),
      smile: THREE.MathUtils.clamp(smile, 0, 0.90),
    };
  } else if (action === 'sit') {
    const p = Math.min(1, Math.max(0, time / 2));
    const a = smooth(p);
    s.sit = a;
    s.drop = 0.394 * a;
    s.back = 0.396 * a;
    s.lean = 0.43 * Math.sin(Math.PI * a) + 0.075 * a;
    s.reach = 0.52 * Math.sin(Math.PI * a) + 0.238 * a;
    s.fingerCurl = [
      [0.18 * a, 0.22 * a, 0.28 * a, 0.34 * a, 0.40 * a],
      [0.18 * a, 0.22 * a, 0.28 * a, 0.34 * a, 0.40 * a],
    ];
  }
  return s;
}

const hipZ = -4 * EXPERIMENT_UNIT;
const hipY = (1092 - 578) * EXPERIMENT_UNIT;
const thigh = Math.hypot(226, 2) * EXPERIMENT_UNIT;
const shin = Math.hypot(224, 13) * EXPERIMENT_UNIT;
const femurRest = Math.atan2(-2, 226);
const tibiaRest = Math.atan2(13, 224);
const footY = 64 * EXPERIMENT_UNIT;
const footZ = -15 * EXPERIMENT_UNIT;

function solveLegIK(down: number, forward: number): [number, number] {
  const reach = Math.hypot(down, forward);
  const along = Math.atan2(-forward, down);
  const offset = Math.acos(
    THREE.MathUtils.clamp((thigh * thigh + reach * reach - shin * shin) / (2 * thigh * reach), -1, 1)
  );
  const upper = along - offset;
  const lower = Math.atan2(-forward - thigh * Math.sin(upper), down - thigh * Math.cos(upper));
  return [upper - femurRest, lower - tibiaRest];
}

export interface ExperimentRigPoseState {
  head: number;
  raise: number;
  bend: number;
  armTwist?: number;
  forearmTwist?: number;
  jawOpen?: number;
  closeLegs?: number;
  tiptoe?: number;
  toeCurl?: number;
  zipOpen?: number;
}

export function createExperimentMotion(
  rest: Float32Array,
  groups: ExperimentGroup[],
  armGuide: ExperimentArmGuide = DEFAULT_ARM_GUIDE,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0,
  faceOffsetY = 0,
  isMecha = false,
  hasTacticalRobotics = false,
  customFingerOffsets?: Array<[string, Array<[number, number, number]>]>,
  photoHuman = false
) {
  const { shoulder, elbow: elbowRest, wrist: wristRest } = armGuide;
  const hipGuide = legGuide?.hip ?? [49, 578, -4];
  const kneeGuide = legGuide?.knee ?? [40.5, 804, -2];
  const ankleGuide = legGuide?.ankle ?? [42, 1028, -15];
  const legSpreadDx = ankleGuide[0] - hipGuide[0];
  const legRestDy = ankleGuide[1] - hipGuide[1];

  // Local leg IK parameters for mecha (rigid industrial proportions) vs canonical human
  const localHipY = isMecha ? (1092 - hipGuide[1]) * EXPERIMENT_UNIT : hipY;
  const localHipZ = isMecha ? hipGuide[2] * EXPERIMENT_UNIT : hipZ;
  const localFootY = isMecha ? (1092 - ankleGuide[1]) * EXPERIMENT_UNIT : footY;
  const localFootZ = isMecha ? ankleGuide[2] * EXPERIMENT_UNIT : footZ;
  const localThigh = isMecha
    ? Math.hypot(kneeGuide[1] - hipGuide[1], kneeGuide[2] - hipGuide[2]) * EXPERIMENT_UNIT
    : thigh;
  const localShin = isMecha
    ? Math.hypot(ankleGuide[1] - kneeGuide[1], ankleGuide[2] - kneeGuide[2]) * EXPERIMENT_UNIT
    : shin;
  const localFemurRest = isMecha
    ? Math.atan2(-(kneeGuide[2] - hipGuide[2]), kneeGuide[1] - hipGuide[1])
    : femurRest;
  const localTibiaRest = isMecha
    ? Math.atan2(-(ankleGuide[2] - kneeGuide[2]), ankleGuide[1] - kneeGuide[1])
    : tibiaRest;
  function solveLegIKLocal(down: number, forward: number): [number, number] {
    if (!isMecha) return solveLegIK(down, forward);
    const maxR = localThigh + localShin;
    const minR = Math.abs(localThigh - localShin) + 0.02;
    const reach = THREE.MathUtils.clamp(Math.hypot(down, forward), minR, maxR);
    const along = Math.atan2(-forward, down);
    const offset = Math.acos(
      THREE.MathUtils.clamp((localThigh * localThigh + reach * reach - localShin * localShin) / (2 * localThigh * reach), -1, 1)
    );
    const upper = along - offset;
    const lower = Math.atan2(-forward - localThigh * Math.sin(upper), down - localThigh * Math.cos(upper));
    return [upper - localFemurRest, lower - localTibiaRest];
  }
  const bones: THREE.Bone[] = [];
  const origin: THREE.Vector3[] = [];

  function add(name: string, parent: number, x: number, y: number, z: number): number {
    const b = new THREE.Bone();
    const pos = new THREE.Vector3(x, 1092 - y, z).multiplyScalar(EXPERIMENT_UNIT);
    b.name = name;
    b.position.copy(pos);
    if (parent >= 0) {
      bones[parent].add(b);
      b.position.sub(origin[parent]);
    }
    origin.push(pos);
    bones.push(b);
    return bones.length - 1;
  }

  function reparent(childIdx: number, newParentIdx: number) {
    bones[newParentIdx].add(bones[childIdx]);
    bones[childIdx].position.copy(origin[childIdx]).sub(origin[newParentIdx]);
  }

  // Core indices 0..15 preserved for 100% skinning & downstream compatibility
  add('Pelve', -1, 0, hasTacticalRobotics ? 518 : isMecha ? 704 : 578, hasTacticalRobotics ? 14 : isMecha ? 0 : -4); // 0
  add('Tronco', 0, 0, hasTacticalRobotics ? 448 : isMecha ? 654 : 514, hasTacticalRobotics ? 24 : isMecha ? 0 : -6); // 1 (Coluna Lombar / Waist Turret)
  add('Pescoço', 1, 0, hasTacticalRobotics ? 222 : isMecha ? 350 : 282 + faceOffsetY * 0.7, hasTacticalRobotics ? 28 : isMecha ? 0 : -4); // 2
  add('Cabeça', 2, 0, hasTacticalRobotics ? 194 : isMecha ? 322 : 252 + faceOffsetY * 0.85, hasTacticalRobotics ? 38 : 0); // 3
  for (const side of [1, -1]) {
    add(`Ombro${side}`, 1, shoulder[0] * side, shoulder[1], shoulder[2]); // 4, 7
    add(`Cotovelo${side}`, bones.length - 1, elbowRest[0] * side, elbowRest[1], elbowRest[2]); // 5, 8
    add(`Pulso${side}`, bones.length - 1, wristRest[0] * side, wristRest[1], wristRest[2]); // 6, 9
  }
  for (const side of [1, -1]) {
    add(`Quadril${side}`, 0, hipGuide[0] * side, hipGuide[1], hipGuide[2]); // 10, 13
    add(`Joelho${side}`, bones.length - 1, kneeGuide[0] * side, kneeGuide[1], kneeGuide[2]); // 11, 14
    add(`Tornozelo${side}`, bones.length - 1, ankleGuide[0] * side, ankleGuide[1], ankleGuide[2]); // 12, 15
  }

  // Full Anatomical Skeleton Extensions (connected & skinned Three.js Bones)
  const thoracicIdx = add('ColunaTorácica', 1, 0, hasTacticalRobotics ? 374 : 422, hasTacticalRobotics ? 26 : -14); // 16
  const chestIdx = add('Peito', thoracicIdx, 0, hasTacticalRobotics ? 276 : 326, hasTacticalRobotics ? 28 : -10); // 17
  reparent(2, chestIdx); // Pescoço -> Peito

  add('TopoCabeça', 3, 0, (hasTacticalRobotics ? 96 : 114) + faceOffsetY * 0.85, hasTacticalRobotics ? 42 : -4); // 18
  const jawIdx = add(
    'Mandíbula',
    3,
    0,
    (hasTacticalRobotics ? 188 : photoHuman ? 204 : 218) + faceOffsetY * 0.85,
    hasTacticalRobotics ? 78 : photoHuman ? 12 : 34
  ); // 19

  const clavIndices: [number, number] = [0, 0];
  const forearmIndices: [number, number] = [0, 0];
  const palmIndices: [number, number] = [0, 0];
  const footBallIndices: [number, number] = [0, 0];
  const fingerBoneIndices: number[][][] = [[], []];
  const toeBoneIndices: number[][][] = [[], []];
  const skirtFrontBones: [number, number] = [0, 0];
  const skirtSideBones: [number, number] = [0, 0];
  const skirtBackBones: [number, number] = [0, 0];
  if (hasTacticalRobotics) {
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      skirtFrontBones[i] = add(`SaiaFrente${side}`, 0, 74 * side, 470, 108);
      skirtSideBones[i] = add(`SaiaLado${side}`, 0, 122 * side, 470, 12);
      skirtBackBones[i] = add(`SaiaTras${side}`, 0, 70 * side, 472, -62);
    }
  }

  // Match Aria's standalone feminine hand rails or custom robotic hand rails when provided
  const isAriaHand = Math.abs(wristRest[0] - 140) < 1 && Math.abs(wristRest[1] - 558) < 1;
  const fingerOffsets: Array<[string, Array<[number, number, number]>]> = customFingerOffsets
    ? customFingerOffsets
    : isAriaHand
      ? [
          ['Polegar', [[15.0, 30.0, 3.8], [32.0, 46.0, 6.2], [42.0, 58.0, 7.5], [47.5, 65.2, 8.2]]],
          ['Indicador', [[20.8, 52.0, 2.6], [28.4, 75.0, 3.7], [33.4, 91.0, 4.9], [35.8, 99.2, 5.6]]],
          ['Médio', [[12.2, 55.0, 2.6], [16.1, 81.5, 3.6], [19.0, 99.0, 4.7], [20.7, 108.5, 5.5]]],
          ['Anelar', [[3.6, 54.2, 2.6], [4.1, 79.5, 3.6], [4.7, 95.5, 4.6], [5.2, 104.0, 5.4]]],
          ['Mindinho', [[-3.6, 50.0, 2.8], [-6.8, 71.5, 3.8], [-9.0, 85.0, 4.8], [-10.2, 92.2, 5.5]]],
        ]
      : [
          ['Polegar', [[22, 32, 5], [37, 46, 7], [51, 59, 9], [60, 69, 10]]],
          ['Indicador', [[30, 55, 3], [38, 77, 4], [45, 95, 5], [49, 106, 6]]],
          ['Médio', [[19, 58, 3], [23, 84, 4], [27, 104, 5], [30, 116, 6]]],
          ['Anelar', [[7, 58, 3], [8, 82, 4], [9, 100, 5], [10, 111, 6]]],
          ['Mindinho', [[-4, 55, 3], [-7, 75, 4], [-10, 89, 5], [-11, 99, 6]]],
        ];

  // Match Aria's 5 individual toes (including foot yaw = -0.075 around [56, -8])
  const isAriaFoot = Math.abs(ankleGuide[0] - 55) < 1 && Math.abs(ankleGuide[1] - 1048) < 2;
  const footYawCos = Math.cos(-0.075);
  const footYawSin = Math.sin(-0.075);
  const yawFootXZ = (fx: number, fz: number): [number, number] => {
    if (!isAriaFoot) return [fx, fz];
    const dx = fx - 56.0;
    const dz = fz + 8.0;
    return [56.0 + dx * footYawCos - dz * footYawSin, -8.0 + dx * footYawSin + dz * footYawCos];
  };
  const rawToeChains: Array<[string, [number, number, number], [number, number, number], [number, number, number]]> = photoHuman
    ? [
        ['Dedão', [26.0, 1085.0, 49.0], [26.4, 1086.0, 64.0], [26.8, 1087.0, 77.5]],
        ['DedoPé2_', [39.8, 1085.5, 50.0], [40.2, 1086.5, 63.0], [40.5, 1087.5, 75.5]],
        ['DedoPé3_', [48.2, 1086.0, 48.0], [48.4, 1087.0, 60.0], [48.6, 1088.0, 71.5]],
        ['DedoPé4_', [55.8, 1086.5, 45.0], [55.9, 1087.5, 56.0], [56.0, 1088.2, 66.5]],
        ['DedoPé5_', [62.6, 1087.0, 41.0], [62.4, 1088.0, 51.0], [62.2, 1088.5, 61.0]],
      ]
    : isAriaFoot
      ? [
          ['Dedão', [44.7, 1085.5, 54.0], [44.6, 1086.2, 70.5], [44.5, 1087.0, 86.2]],
          ['DedoPé2_', [57.3, 1086.0, 55.2], [57.3, 1086.8, 70.0], [57.4, 1087.6, 83.6]],
          ['DedoPé3_', [65.9, 1086.5, 53.0], [66.0, 1087.2, 66.5], [66.0, 1088.0, 79.0]],
          ['DedoPé4_', [73.8, 1087.0, 49.8], [73.7, 1087.6, 62.2], [73.7, 1088.3, 73.6]],
          ['DedoPé5_', [80.8, 1087.5, 45.2], [80.6, 1088.1, 56.8], [80.3, 1088.6, 67.2]],
        ]
      : [
          ['Dedão', [ankleGuide[0] - 10, 1085, 52], [ankleGuide[0] - 10, 1086, 69], [ankleGuide[0] - 10, 1087, 84]],
          ['DedoPé2_', [ankleGuide[0] + 1, 1086, 53], [ankleGuide[0] + 1, 1087, 68], [ankleGuide[0] + 1, 1088, 82]],
          ['DedoPé3_', [ankleGuide[0] + 9, 1086, 51], [ankleGuide[0] + 9, 1087, 65], [ankleGuide[0] + 9, 1088, 78]],
          ['DedoPé4_', [ankleGuide[0] + 17, 1087, 48], [ankleGuide[0] + 17, 1088, 61], [ankleGuide[0] + 17, 1088, 73]],
          ['DedoPé5_', [ankleGuide[0] + 24, 1087, 44], [ankleGuide[0] + 24, 1088, 56], [ankleGuide[0] + 24, 1089, 66]],
        ];

  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1;
    const shIdx = 4 + 3 * i;
    const elIdx = 5 + 3 * i;
    const wrIdx = 6 + 3 * i;
    const anIdx = 12 + 3 * i;

    // Clavicle connecting Chest -> Shoulder
    const clavIdx = add(`Clavícula${side}`, chestIdx, 18 * side, shoulder[1] - 18, 4);
    clavIndices[i] = clavIdx;
    reparent(shIdx, clavIdx);

    // Forearm Radius twist bone halfway between Elbow -> Wrist
    const faIdx = add(
      `Antebraço${side}`,
      elIdx,
      ((elbowRest[0] + wristRest[0]) * 0.5) * side,
      (elbowRest[1] + wristRest[1]) * 0.5,
      (elbowRest[2] + wristRest[2]) * 0.5
    );
    forearmIndices[i] = faIdx;
    reparent(wrIdx, faIdx);

    // Palm (Metacarpal core) + 5 Fingers × 3 Phalanges + Tips per hand!
    const palmIdx = add(
      `Palma${side}`,
      wrIdx,
      (wristRest[0] + (hasTacticalRobotics ? 0 : isAriaHand ? 9 : 13)) * side,
      wristRest[1] + (hasTacticalRobotics ? 24 : 34),
      wristRest[2] + (hasTacticalRobotics ? 0 : 3)
    );
    palmIndices[i] = palmIdx;
    for (let f = 0; f < fingerOffsets.length; f++) {
      const [fname, pts] = fingerOffsets[f];
      const chain: number[] = [];
      let parentF = palmIdx;
      for (let p = 0; p < pts.length; p++) {
        const [dx, dy, dz] = pts[p];
        parentF = add(
          `${fname}${p + 1}_${side}`,
          parentF,
          (wristRest[0] + dx) * side,
          wristRest[1] + dy,
          wristRest[2] + dz
        );
        chain.push(parentF);
      }
      fingerBoneIndices[i].push(chain);
    }

    // Foot anatomy: Metatarsus (ball-of-foot MTP hinge) -> 5 Individual Toe Chains (Base + Distal Tip) + Heel
    const [ballX, ballZ] = yawFootXZ(isAriaFoot ? 60.0 : ankleGuide[0], 46.0);
    const footBallIdx = add(`Metatarso${side}`, anIdx, ballX * side, 1081, ballZ);
    footBallIndices[i] = footBallIdx;
    for (let tIdx = 0; tIdx < rawToeChains.length; tIdx++) {
      const [tname, p0, p1, p2] = rawToeChains[tIdx];
      const [x0, z0] = yawFootXZ(p0[0], p0[2]);
      const [x1, z1] = yawFootXZ(p1[0], p1[2]);
      const [x2, z2] = yawFootXZ(p2[0], p2[2]);
      const b0 = add(`${tname}1_${side}`, footBallIdx, x0 * side, p0[1], z0);
      const b1 = add(`${tname}2_${side}`, b0, x1 * side, p1[1], z1);
      // Keep tip coordinate for accurate distal segment projection (no extra bone needed beyond distal phalanx)
      toeBoneIndices[i].push([b0, b1, x2 * side * EXPERIMENT_UNIT, (1092 - p2[1]) * EXPERIMENT_UNIT, z2 * EXPERIMENT_UNIT]);
    }
    add(`Calcanhar${side}`, anIdx, ankleGuide[0] * side, 1076, -34);
  }

  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const count = rest.length / 3;
  const from = new Uint8Array(count);
  const to = new Uint8Array(count);
  const weight = new Float32Array(count);

  const link = (i: number, a: number, b = a, w = 0) => {
    from[i] = w === 1 ? b : a;
    to[i] = w === 0 ? a : b;
    weight[i] = w;
  };

  // Helper: project a 3D rest point (px, py, pz in meters) onto a 3-segment polyline [P0, P1, P2, P3]
  // Returns { distSq, param s in [-0.5, 3.0] } where s=0 at P0, 1 at P1, 2 at P2, 3 at P3
  function projectChain3(
    px: number,
    py: number,
    pz: number,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3
  ): { distSq: number; s: number } {
    let bestDistSq = Infinity;
    let bestS = -1;
    const pts = [p0, p1, p2, p3];
    for (let seg = 0; seg < 3; seg++) {
      const a = pts[seg];
      const b = pts[seg + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const lenSq = Math.max(1e-9, abx * abx + aby * aby + abz * abz);
      const rawT = ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / lenSq;
      const minT = seg === 0 ? -0.42 : 0;
      const clampedT = Math.max(minT, Math.min(1, rawT));
      const dx = px - (a.x + abx * clampedT);
      const dy = py - (a.y + aby * clampedT);
      const dz = pz - (a.z + abz * clampedT);
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = seg + clampedT;
      }
    }
    return { distSq: bestDistSq, s: bestS };
  }

  // Helper: project a 3D rest point onto a 2-segment toe chain [P0 -> P1 -> P2]
  function projectChain2(
    px: number,
    py: number,
    pz: number,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2x: number,
    p2y: number,
    p2z: number
  ): { distSq: number; s: number } {
    // Seg 0: p0 -> p1
    let abx = p1.x - p0.x;
    let aby = p1.y - p0.y;
    let abz = p1.z - p0.z;
    let lenSq = Math.max(1e-9, abx * abx + aby * aby + abz * abz);
    let t0 = Math.max(-0.35, Math.min(1, ((px - p0.x) * abx + (py - p0.y) * aby + (pz - p0.z) * abz) / lenSq));
    let dx = px - (p0.x + abx * t0);
    let dy = py - (p0.y + aby * t0);
    let dz = pz - (p0.z + abz * t0);
    let bestDistSq = dx * dx + dy * dy + dz * dz;
    let bestS = t0;
    // Seg 1: p1 -> p2
    abx = p2x - p1.x;
    aby = p2y - p1.y;
    abz = p2z - p1.z;
    lenSq = Math.max(1e-9, abx * abx + aby * aby + abz * abz);
    const t1 = Math.max(0, Math.min(1, ((px - p1.x) * abx + (py - p1.y) * aby + (pz - p1.z) * abz) / lenSq));
    dx = px - (p1.x + abx * t1);
    dy = py - (p1.y + aby * t1);
    dz = pz - (p1.z + abz * t1);
    const d1 = dx * dx + dy * dy + dz * dz;
    if (d1 < bestDistSq) {
      bestDistSq = d1;
      bestS = 1 + t1;
    }
    return { distSq: bestDistSq, s: bestS };
  }

  const isMaleRig = Boolean(armGuide.skipRollSquash);
  const forearmDy = Math.max(1, wristRest[1] - elbowRest[1]);
  const forearmDx = (wristRest[0] - elbowRest[0]) / forearmDy;
  const forearmDz = (wristRest[2] - elbowRest[2]) / forearmDy;
  const forearmNorm = Math.hypot(1, forearmDx, forearmDz);
  const forearmSpan = Math.max(80, Math.hypot(wristRest[0] - elbowRest[0], forearmDy, wristRest[2] - elbowRest[2]));
  const neckCutY = 305 + faceOffsetY * 0.7;

  // Upper-arm twist zone for clean humeral axial rotation (starts cleanly below deltoid transition -> 100% before elbow!)
  const upperTwistStartY = shoulder[1] + 44;
  const upperTwistEndY = isMaleRig ? elbowRest[1] - 24 : elbowRest[1] - 28;
  const upperArmSide = new Int8Array(count);
  const upperArmTwistW = new Float32Array(count);

  const skirtSit: number[] = [];
  const skirtSitW: number[] = [];

  for (const [zone, start, end] of groups) {
    if (isMecha) {
      for (let i = start; i < end; i++) {
        const rx = rest[3 * i];
        const ry = rest[3 * i + 1];
        const rz = rest[3 * i + 2];
        const x = rx / EXPERIMENT_UNIT;
        const sideIdx = x >= 0 ? 0 : 1;
        if (zone === 'Pelve') {
          link(i, 0);
        } else if (hasTacticalRobotics && zone === 'Pescoço') {
          link(i, 2);
        } else if (hasTacticalRobotics && zone === 'Cabeça') {
          link(i, 3);
        } else if (hasTacticalRobotics && zone === 'Saia · frente') {
          link(i, skirtFrontBones[sideIdx]);
        } else if (hasTacticalRobotics && zone === 'Saia · lado') {
          link(i, skirtSideBones[sideIdx]);
        } else if (hasTacticalRobotics && zone === 'Saia · tras') {
          link(i, skirtBackBones[sideIdx]);
        } else if (zone === 'Tronco' || zone === 'Costas' || zone === 'Flancos' || zone === 'Canhão') {
          if (hasTacticalRobotics) {
            const y = 1092 - ry / EXPERIMENT_UNIT;
            if (y >= 418) link(i, 1, 0, smooth((y - 418) / 36));
            else if (y >= 374) link(i, thoracicIdx, 1, smooth((y - 374) / 44));
            else if (y >= 336) link(i, chestIdx, thoracicIdx, smooth((y - 336) / 38));
            else link(i, chestIdx);
          } else {
            link(i, chestIdx);
          }
        } else if (zone === 'Braços · ombro') {
          link(i, x >= 0 ? 4 : 7);
        } else if (zone === 'Braços · antebraço') {
          if (hasTacticalRobotics) {
            const y = 1092 - ry / EXPERIMENT_UNIT;
            const elbowB = x >= 0 ? 5 : 8;
            const wristB = x >= 0 ? 6 : 9;
            link(i, elbowB, wristB, smooth((y - 504) / 54));
          } else {
            link(i, x >= 0 ? 5 : 8);
          }
        } else if (zone === 'Braços · mãos') {
          link(i, hasTacticalRobotics ? palmIndices[sideIdx] : x >= 0 ? 6 : 9);
        } else if (hasTacticalRobotics && zone === 'Dedo · mãos') {
          let bestF = -1;
          let bestDistSq = Infinity;
          let bestS = -1;
          const chains = fingerBoneIndices[sideIdx];
          for (let f = 0; f < 5; f++) {
            const c = chains[f];
            const res = projectChain3(rx, ry, rz, origin[c[0]], origin[c[1]], origin[c[2]], origin[c[3]]);
            const capR = 0.024;
            if (res.s > -0.4 && res.distSq < capR * capR && res.distSq < bestDistSq) {
              bestDistSq = res.distSq;
              bestF = f;
              bestS = res.s;
            }
          }
          if (bestF < 0) {
            link(i, palmIndices[sideIdx]);
          } else {
            const c = chains[bestF];
            if (bestS < 0.9) link(i, c[0]);
            else if (bestS < 1.9) link(i, c[1]);
            else link(i, c[2]);
          }
        } else if (zone === 'Pernas · coxa') {
          link(i, x >= 0 ? 10 : 13);
        } else if (zone === 'Pernas · canela') {
          link(i, x >= 0 ? 11 : 14);
        } else if (zone === 'Pés') {
          link(i, x >= 0 ? 12 : 15);
        } else {
          link(i, chestIdx);
        }
      }
      continue;
    }
    const isHandMesh = zone.startsWith('Dedo');
    const arm =
      zone.startsWith('Braços') ||
      isHandMesh ||
      zone === 'Roupa · Camiseta · mangas' ||
      zone === 'Roupa · Bracelete';
    const isHead = ['Rosto', 'Crânio', 'Orelhas', 'Cabelo'].includes(zone);
    const isSkirt = zone === 'Roupa · Saia' || zone.startsWith('Saia');
    const isFoot = zone === 'Pés';
    const isBareFoot = zone === 'Pernas · pés';
    for (let i = start; i < end; i++) {
      const rx = rest[3 * i];
      const ry = rest[3 * i + 1];
      const rz = rest[3 * i + 2];
      const x = rx / EXPERIMENT_UNIT;
      const y = 1092 - ry / EXPERIMENT_UNIT;
      const z = rz / EXPERIMENT_UNIT;
      if (isHead) {
        if (photoHuman && zone === 'Rosto' && y > 237.5 && z > 32 && Math.abs(x) < 28) {
          const wJaw = smooth((y - 237.5) / 6.5) * smooth((28 - Math.abs(x)) / 10) * smooth((z - 32) / 14) * 0.42;
          link(i, 3, jawIdx, wJaw);
        } else {
          link(i, 3);
        }
      }
      else if (isFoot) {
        const sideIdx = x > 0 ? 0 : 1;
        const j = x > 0 ? 10 : 13;
        const zCrease = 45.5 - 0.14 * Math.max(0, Math.abs(x) - 48);
        if (y >= 1052 && z > zCrease - 8) {
          link(i, j + 2, footBallIndices[sideIdx], smooth((z - (zCrease - 8)) / 16));
        } else {
          const yAnkleLine = ankleGuide[1] - 0.22 * (z - ankleGuide[2]);
          link(i, j + 1, j + 2, smooth((y - (yAnkleLine - 26)) / 52));
        }
      } else if (isSkirt) {
        const j = x > 0 ? 10 : 13;
        const hipBlend = smooth((Math.abs(x) - 16) / 46) * smooth((y - 540) / 112) * 0.56;
        link(i, 0, j, hipBlend);
        const sitW = smooth((y - 526) / 86) * 0.94;
        if (sitW > 0.001) {
          skirtSit.push(i);
          skirtSitW.push(sitW);
        }
      } else if (isHandMesh) {
        const sideIdx = x > 0 ? 0 : 1;
        const j = x > 0 ? 4 : 7;
        const palmIdx = palmIndices[sideIdx];
        if (y <= wristRest[1] + 6) {
          link(i, j + 2);
        } else {
          // Bind each hand vertex cleanly to Palma or its nearest finger's 3-phalanx bone chain!
          let bestF = -1;
          let bestDistSq = Infinity;
          let bestS = -1;
          const chains = fingerBoneIndices[sideIdx];
          for (let f = 0; f < 5; f++) {
            const c = chains[f];
            const res = projectChain3(rx, ry, rz, origin[c[0]], origin[c[1]], origin[c[2]], origin[c[3]]);
            const capR = f === 0 ? 0.0175 : 0.0135;
            if (res.s > -0.34 && res.distSq < capR * capR && res.distSq < bestDistSq) {
              bestDistSq = res.distSq;
              bestF = f;
              bestS = res.s;
            }
          }
          if (bestF < 0) {
            link(i, palmIdx);
          } else {
            const c = chains[bestF];
            if (bestS < 0.14) {
              link(i, palmIdx, c[0], smooth((bestS + 0.30) / 0.44));
            } else if (bestS < 1.24) {
              link(i, c[0], c[1], smooth((bestS - 0.76) / 0.48));
            } else {
              link(i, c[1], c[2], smooth((bestS - 1.76) / 0.48));
            }
          }
        }
      } else if (arm) {
        const sideIdx = x > 0 ? 0 : 1;
        const j = x > 0 ? 4 : 7;
        const dx = Math.abs(x) - shoulder[0];
        const dy = y - shoulder[1];
        if (dy < 44) {
          // Anatomical lateral-X + vertical-Y glenohumeral weight field relative to Peito (chestIdx)
          const lateralW = photoHuman ? smooth((dx + 22) / 30) : smooth((dx + 15) / 28);
          const downW = photoHuman
            ? smooth((dy + 16) / 48) * smooth((dx + 26) / 18)
            : smooth((dy + 8) / 48) * smooth((dx + 22) / 18);
          const wArm = Math.min(1, Math.max(lateralW, downW));
          link(i, chestIdx, j, wArm);
          if (wArm > 0.999) {
            upperArmSide[i] = sideIdx + 1;
            const linU = THREE.MathUtils.clamp((y - upperTwistStartY) / Math.max(20, upperTwistEndY - upperTwistStartY), 0, 1);
            upperArmTwistW[i] = 0.84 * linU + 0.16 * smooth(linU);
          }
        } else if (isMaleRig ? y < elbowRest[1] + 24 : y < elbowRest[1] + 28) {
          link(i, j, j + 1, smooth((y - elbowRest[1] + 24) / 48));
          if (y < upperTwistEndY + (isMaleRig ? 0 : 4)) {
            upperArmSide[i] = sideIdx + 1;
            const linU = THREE.MathUtils.clamp((y - upperTwistStartY) / Math.max(20, upperTwistEndY - upperTwistStartY), 0, 1);
            upperArmTwistW[i] = 0.84 * linU + 0.16 * smooth(linU);
          }
        } else if (isMaleRig) {
          const twistStartY = elbowRest[1] + 24;
          const twistEndY = wristRest[1] - 14;
          const projY =
            y +
            forearmDx * (Math.abs(x) - (elbowRest[0] + forearmDx * (y - elbowRest[1]))) +
            forearmDz * (z - (elbowRest[2] + forearmDz * (y - elbowRest[1])));
          const lin = THREE.MathUtils.clamp((projY - twistStartY) / Math.max(30, twistEndY - twistStartY), 0, 1);
          const forearmW = 0.72 * lin + 0.28 * smooth(lin);
          link(i, j + 1, j + 2, forearmW);
        } else {
          const along =
            (y - wristRest[1] + forearmDx * (Math.abs(x) - wristRest[0]) + forearmDz * (z - wristRest[2])) /
            forearmNorm;
          link(i, j + 1, j + 2, smooth((along + forearmSpan) / forearmSpan));
        }
      } else if (y < neckCutY) {
        link(i, chestIdx, 2, smooth((neckCutY - y) / 42));
      } else if (y < 550) {
        const ax = Math.abs(x);
        const dx = ax - shoulder[0];
        const dy = y - shoulder[1];
        const minDy = isMaleRig ? -16 : -44;
        if (dx > -16 && dy > minDy && dy < 52 && (zone === 'Tronco' || zone === 'Flancos' || zone === 'Costas')) {
          const j = x > 0 ? 4 : 7;
          const latW = smooth((dx + 16) / 28);
          const vertW = isMaleRig
            ? smooth((dy + 16) / 24) * (1 - smooth((dy - 22) / 30))
            : smooth((dy + 44) / 20) * (1 - smooth((dy - 20) / 32));
          const wOuter = latW * vertW * (isMaleRig ? 0.68 : 0.88);
          if (wOuter > 0.002) {
            link(i, chestIdx, j, wOuter);
            continue;
          }
        }
        // Full C1-continuous multi-segment spine skinning: Pelve (0) -> Tronco (1) -> ColunaTorácica (16) -> Peito (17)
        if (y >= 485) {
          link(i, 1, 0, smooth((y - 485) / 65));
        } else if (y >= 405) {
          link(i, thoracicIdx, 1, smooth((y - 405) / 80));
        } else if (y >= 325) {
          link(i, chestIdx, thoracicIdx, smooth((y - 325) / 80));
        } else {
          link(i, chestIdx);
        }
      } else {
        const sideIdx = x > 0 ? 0 : 1;
        const j = x > 0 ? 10 : 13;
        if (y < 761) {
          const inner = smooth((21 - Math.abs(x)) / 19);
          link(i, 0, j, smooth((y - 550 - inner * 38) / 95));
        } else if (y < 950) link(i, j, j + 1, smooth((y - 761) / 83));
        else {
          const zCrease = 45.5 - 0.14 * Math.max(0, Math.abs(x) - 48);
          if (isBareFoot && y >= 1060 && z > zCrease + 6.5) {
            // Bind each bare toe vertex to its exact individual toe bone chain (Base -> Distal)!
            const tChains = toeBoneIndices[sideIdx];
            let bestT = -1;
            let bestDistSq = Infinity;
            let bestS = -1;
            for (let tId = 0; tId < 5; tId++) {
              const tc = tChains[tId];
              const res = projectChain2(rx, ry, rz, origin[tc[0]], origin[tc[1]], tc[2], tc[3], tc[4]);
              if (res.distSq < bestDistSq) {
                bestDistSq = res.distSq;
                bestT = tId;
                bestS = res.s;
              }
            }
            if (bestT >= 0 && bestDistSq < 0.022 * 0.022) {
              const tc = tChains[bestT];
              if (bestS < 0.24) {
                link(i, footBallIndices[sideIdx], tc[0], smooth((bestS + 0.22) / 0.46));
              } else {
                link(i, tc[0], tc[1], smooth((bestS - 0.65) / 0.52));
              }
            } else {
              link(i, footBallIndices[sideIdx]);
            }
          } else if (y >= 1054 && z > zCrease - 8) {
            link(i, j + 2, footBallIndices[sideIdx], smooth((z - (zCrease - 8)) / 16));
          } else {
            const yAnkleLine = ankleGuide[1] - 0.22 * (z - ankleGuide[2]);
            link(i, j + 1, j + 2, smooth((y - (yAnkleLine - 26)) / 52));
          }
        }
      }
    }
  }

  const forearm: number[] = [];
  for (const [name, start, end] of groups) {
    if (!name.startsWith('Braços') && name !== 'Roupa · Bracelete') continue;
    for (let i = start * 3; i < end * 3; i += 3) {
      const y = 1092 - rest[i + 1] / EXPERIMENT_UNIT;
      if (y > elbowRest[1] + 13 && y < wristRest[1] - 2) forearm.push(i);
    }
  }

  const elbowPos = new THREE.Vector3();
  const longDir = new THREE.Vector3();
  const lateralDir = new THREE.Vector3();
  const verticalDir = new THREE.Vector3();

  function rollCorrection(out: Float32Array, s: number) {
    for (const side of [1, -1]) {
      const j = side === 1 ? 5 : 8;
      elbowPos.setFromMatrixPosition(bones[j].matrixWorld);
      longDir.setFromMatrixPosition(bones[j + 1].matrixWorld).sub(elbowPos).normalize();
      lateralDir.set(side * longDir.z, 0, -side * longDir.x).normalize();
      verticalDir.crossVectors(longDir, lateralDir).multiplyScalar(side);
      for (const i of forearm) {
        if (rest[i] * side <= 0) continue;
        const x = out[i] - elbowPos.x;
        const y = out[i + 1] - elbowPos.y;
        const z = out[i + 2] - elbowPos.z;
        const u = x * longDir.x + y * longDir.y + z * longDir.z;
        const w = x * lateralDir.x + y * lateralDir.y + z * lateralDir.z;
        const v = x * verticalDir.x + y * verticalDir.y + z * verticalDir.z;
        const pressure = smooth((s - 0.2) / 0.8) * smooth((u - 0.05) / 0.049) * smooth((0.188 - u) / 0.054);
        const taper = 0.036 - 0.107 * (u - 0.056);
        const excess = Math.max(0, w - taper + 0.008);
        const dw = (pressure * excess * excess) / (excess + 0.008);
        const dv = pressure * (0.003 - v * 0.055);
        out[i] += dv * verticalDir.x - dw * lateralDir.x;
        out[i + 1] += dv * verticalDir.y;
        out[i + 2] += dv * verticalDir.z - dw * lateralDir.z;
      }
    }
  }

  const contact: number[] = [];
  for (const [name, start, end] of groups) {
    if (!['Tronco', 'Costas', 'Flancos', 'Roupa · Shorts'].includes(name) && !name.startsWith('Pernas')) continue;
    for (let i = start * 3; i < end * 3; i += 3) {
      const y = 1092 - rest[i + 1] / EXPERIMENT_UNIT;
      if (y > 520 && y < 724) contact.push(i);
    }
  }

  function support(out: Float32Array, amount: number) {
    for (const i of contact) {
      const x = Math.abs(out[i]);
      const h = out[i + 1] - EXPERIMENT_SEAT.height;
      const z = out[i + 2];
      if (h > 0.156 || z > -0.24) continue;
      const side = smooth((x - 0.097) / 0.066);
      const rear = smooth((-z - 0.387) / 0.093);
      const inner = smooth((0.067 - x) / 0.065);
      const front = smooth((z + 0.338) / 0.085);
      const w = amount * smooth((0.12 - h) / 0.08) * smooth((0.173 - x) / 0.028) * smooth((-0.243 - z) / 0.055);
      const gap = h - 0.022 - 0.012 * rear + 0.038 * side - 0.001 * inner + 0.022 * front;
      const y = gap < -0.008 ? 0 : gap > 0.008 ? gap : Math.pow(gap + 0.008, 2) / 0.032;
      out[i + 1] += w * (y - h);
      const roll = smooth((h - 0.022) / 0.056) * smooth((0.156 - h) / 0.068);
      out[i] -= Math.sign(out[i]) * 0.014 * amount * roll * smooth((x - 0.133) / 0.045) * smooth((-0.2 - z) / 0.09);
    }
  }

  const matrices = bones.map(() => new THREE.Matrix4());
  const transforms = matrices.map((m) => m.elements);
  const twist = Array.from({ length: 2 }, () => Array.from({ length: 129 }, () => new THREE.Matrix4()));
  const shoulderSlerp = Array.from({ length: 2 }, () => Array.from({ length: 129 }, () => new THREE.Matrix4()));
  const upperArmTwist = Array.from({ length: 2 }, () => Array.from({ length: 129 }, () => new THREE.Matrix4()));
  const elbowSlerp = Array.from({ length: 2 }, () => Array.from({ length: 129 }, () => new THREE.Matrix4()));
  const ankleSlerp = Array.from({ length: 2 }, () => Array.from({ length: 65 }, () => new THREE.Matrix4()));
  const toeSlerp = Array.from({ length: 2 }, () => Array.from({ length: 65 }, () => new THREE.Matrix4()));
  const dyAnkleBall = Math.max(18, 1081 - ankleGuide[1]) * EXPERIMENT_UNIT;
  const dzAnkleBall = Math.max(28, 46 - ankleGuide[2]) * EXPERIMENT_UNIT;
  const idQuat = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const qPelvis = new THREE.Quaternion();
  const qPelvisInv = new THREE.Quaternion();
  const qLegWorld = new THREE.Quaternion();
  const legEuler = new THREE.Euler();
  const qChestInv = new THREE.Quaternion();
  const qShoulderNoTwist = [new THREE.Quaternion(), new THREE.Quaternion()];
  const qShoulderRel = new THREE.Quaternion();
  const shoulderEuler = new THREE.Euler();
  const unitScale = new THREE.Vector3(1, 1, 1);
  const axis = [1, -1].map((side) =>
    new THREE.Vector3((wristRest[0] - elbowRest[0]) * side, -(wristRest[1] - elbowRest[1]), wristRest[2] - elbowRest[2]).normalize()
  );
  const humerusAxis = [0, 1].map((i) =>
    origin[5 + 3 * i].clone().sub(origin[4 + 3 * i]).normalize()
  );
  const wristAngle = new THREE.Quaternion();
  const wristEuler = new THREE.Euler();
  const back = new THREE.Matrix4();
  const invChest = new THREE.Matrix4();
  const mShNoTwist = [new THREE.Matrix4(), new THREE.Matrix4()];
  const localCenter = new THREE.Vector3();
  const rotatedCenter = new THREE.Vector3();
  const shift = new THREE.Vector3();
  const clavPos = new THREE.Vector3();
  const clavDelta = [new THREE.Vector3(), new THREE.Vector3()];
  const shWorldPos = new THREE.Vector3();
  const shInChest = new THREE.Vector3();
  const shRestInChest = [
    origin[4].clone().sub(origin[chestIdx]),
    origin[7].clone().sub(origin[chestIdx]),
  ];
  const hipRestOff = [
    origin[10].clone().sub(origin[0]),
    origin[13].clone().sub(origin[0]),
  ];
  const hipWorldOff = new THREE.Vector3();
  const pelvisEuler = new THREE.Euler();
  const effArmTwists: [number, number] = [0, 0];
  const effForearmTwists: [number, number] = [0, 0];
  const effWristPitches: [number, number] = [0, 0];
  const effWristYaws: [number, number] = [0, 0];
  const effWristRolls: [number, number] = [0, 0];

  // Pre-allocated helpers for analytical 2-bone Arm IK (zero GC in pose loop!)
  const armV1 = [
    origin[5].clone().sub(origin[4]),
    origin[8].clone().sub(origin[7]),
  ];
  const armV2 = [
    origin[6].clone().sub(origin[5]),
    origin[9].clone().sub(origin[8]),
  ];
  const armL1 = [armV1[0].length(), armV1[1].length()];
  const armL2 = [armV2[0].length(), armV2[1].length()];
  const ikTargetWorld = new THREE.Vector3();
  const ikPoleWorld = new THREE.Vector3();
  const ikTargetLocal = new THREE.Vector3();
  const ikPoleLocal = new THREE.Vector3();
  const ikV2Rot = new THREE.Vector3();
  const ikTotalRest = new THREE.Vector3();
  const ikE1 = new THREE.Vector3();
  const ikE2 = new THREE.Vector3();
  const ikE3 = new THREE.Vector3();
  const ikT1 = new THREE.Vector3();
  const ikT2 = new THREE.Vector3();
  const ikT3 = new THREE.Vector3();
  const ikMRest = new THREE.Matrix4();
  const ikMTarget = new THREE.Matrix4();
  const ikRMat = new THREE.Matrix4();
  const ikQSh = new THREE.Quaternion();
  const ikQClavInv = new THREE.Quaternion();
  const ikP1 = new THREE.Vector3();
  const ikP2 = new THREE.Vector3();
  const ikSpineMatA = new THREE.Matrix4();
  const ikSpineMatB = new THREE.Matrix4();
  // Pre-allocated helpers for zero-GC 3-phalanx CCD Finger IK
  const ccdTargetThumb = new THREE.Vector3();
  const ccdTargetIndex = new THREE.Vector3();
  const ccdJointPos = new THREE.Vector3();
  const ccdTipPos = new THREE.Vector3();
  const ccdCur = new THREE.Vector3();
  const ccdGoal = new THREE.Vector3();
  const ccdAxis = new THREE.Vector3();
  const ccdQDeltaW = new THREE.Quaternion();
  const ccdQParent = new THREE.Quaternion();
  const ccdQParentInv = new THREE.Quaternion();
  const ccdQDeltaL = new THREE.Quaternion();
  const ccdSavedQ = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];

  function solveFingerCCD(chain: number[], targetWorld: THREE.Vector3, weight: number, damping = 0.48) {
    for (let k = 0; k < 3; k++) ccdSavedQ[k].copy(bones[chain[k]].quaternion);
    const tipIdx = chain[3];
    for (let iter = 0; iter < 14; iter++) {
      for (let k = 2; k >= 0; k--) {
        const b = bones[chain[k]];
        const parent = b.parent;
        if (!parent) continue;
        ccdJointPos.setFromMatrixPosition(b.matrixWorld);
        ccdTipPos.setFromMatrixPosition(bones[tipIdx].matrixWorld);
        ccdCur.subVectors(ccdTipPos, ccdJointPos);
        ccdGoal.subVectors(targetWorld, ccdJointPos);
        if (ccdCur.lengthSq() < 1e-9 || ccdGoal.lengthSq() < 1e-9) continue;
        ccdCur.normalize();
        ccdGoal.normalize();
        const dot = THREE.MathUtils.clamp(ccdCur.dot(ccdGoal), -1, 1);
        const ang = Math.acos(dot);
        if (ang < 0.002) continue;
        ccdAxis.crossVectors(ccdCur, ccdGoal);
        if (ccdAxis.lengthSq() < 1e-9) continue;
        ccdAxis.normalize();
        const stepAng = Math.min(ang * damping, 0.36);
        ccdQDeltaW.setFromAxisAngle(ccdAxis, stepAng);
        parent.getWorldQuaternion(ccdQParent);
        ccdQParentInv.copy(ccdQParent).invert();
        ccdQDeltaL.copy(ccdQParentInv).multiply(ccdQDeltaW).multiply(ccdQParent);
        b.quaternion.premultiply(ccdQDeltaL).normalize();
        // Anatomical joint-deviation clamp around clean pre-pose so digits never hyperextend or twist backwards
        const maxDev = k === 0 ? 1.45 : 1.24;
        const dev = b.quaternion.angleTo(ccdSavedQ[k]);
        if (dev > maxDev) {
          b.quaternion.slerp(ccdSavedQ[k], 1 - maxDev / dev).normalize();
        }
        b.updateMatrixWorld(true);
      }
    }
    if (weight < 0.999) {
      for (let k = 0; k < 3; k++) {
        bones[chain[k]].quaternion.slerp(ccdSavedQ[k], 1 - weight).normalize();
      }
      bones[chain[0]].updateMatrixWorld(true);
    }
  }

  // Helper: evaluate exact world position of a rest-body point [x, y, z] (Aria units) under live spine skinning
  function evalRestTorsoWorld(ptUnits: [number, number, number], dest: THREE.Vector3) {
    const [ux, uy, uz] = ptUnits;
    const rx = ux * EXPERIMENT_UNIT;
    const ry = (1092 - uy) * EXPERIMENT_UNIT;
    const rz = uz * EXPERIMENT_UNIT;
    let idxA = chestIdx;
    let idxB = chestIdx;
    let w = 0;
    if (uy >= 485) {
      idxA = 1;
      idxB = 0;
      w = smooth((uy - 485) / 65);
    } else if (uy >= 405) {
      idxA = thoracicIdx;
      idxB = 1;
      w = smooth((uy - 405) / 80);
    } else if (uy >= 325) {
      idxA = chestIdx;
      idxB = thoracicIdx;
      w = smooth((uy - 325) / 80);
    }
    ikSpineMatA.multiplyMatrices(bones[idxA].matrixWorld, skeleton.boneInverses[idxA]);
    ikP1.set(rx, ry, rz).applyMatrix4(ikSpineMatA);
    if (w > 0.0001 && idxA !== idxB) {
      ikSpineMatB.multiplyMatrices(bones[idxB].matrixWorld, skeleton.boneInverses[idxB]);
      ikP2.set(rx, ry, rz).applyMatrix4(ikSpineMatB);
      dest.copy(ikP1).lerp(ikP2, w);
    } else {
      dest.copy(ikP1);
    }
  }

  // Rebind all vertices of a small rigid torso attachment (e.g. moving 3D zipper slider) to the exact spine blend at yUnits
  function rebindSpineY(yUnits: number) {
    let idxA = chestIdx;
    let idxB = chestIdx;
    let w = 0;
    if (yUnits >= 485) {
      idxA = 1;
      idxB = 0;
      w = smooth((yUnits - 485) / 65);
    } else if (yUnits >= 405) {
      idxA = thoracicIdx;
      idxB = 1;
      w = smooth((yUnits - 405) / 80);
    } else if (yUnits >= 325) {
      idxA = chestIdx;
      idxB = thoracicIdx;
      w = smooth((yUnits - 325) / 80);
    }
    for (let i = 0; i < count; i++) link(i, idxA, idxB, w);
  }

  // Pack static GPU vertex-skinning attribute `aSkin = vec4(from, to, weight, mode + aux * 0.995)` ONCE
  const skinData = new Float32Array(count * 4);
  const skirtSitMap = new Float32Array(count);
  for (let idx = 0; idx < skirtSit.length; idx++) skirtSitMap[skirtSit[idx]] = skirtSitW[idx];
  for (let i = 0; i < count; i++) {
    const fIdx = from[i];
    const tIdx = to[i];
    const w = weight[i];
    let modeAux = 0;
    if (upperArmSide[i] > 0) {
      modeAux = upperArmSide[i] + upperArmTwistW[i] * 0.995;
    } else if (fIdx === chestIdx && (tIdx === 4 || tIdx === 7)) {
      modeAux = tIdx === 4 ? 3 : 4;
    } else if ((fIdx === 4 && tIdx === 5) || (fIdx === 7 && tIdx === 8)) {
      modeAux = w > 0 && w < 1 ? (tIdx === 5 ? 5 : 6) : 0;
    } else if (fIdx !== tIdx && (tIdx === 6 || tIdx === 9)) {
      modeAux = tIdx === 6 ? 7 : 8;
    } else if (((fIdx === 11 && tIdx === 12) || (fIdx === 14 && tIdx === 15)) && w > 0 && w < 1) {
      modeAux = tIdx === 12 ? 9 : 10;
    } else if (
      ((fIdx === 12 && tIdx === footBallIndices[0]) || (fIdx === 15 && tIdx === footBallIndices[1])) &&
      w > 0 &&
      w < 1
    ) {
      modeAux = tIdx === footBallIndices[0] ? 11 : 12;
    } else if (skirtSitMap[i] > 0.001) {
      modeAux = 13 + skirtSitMap[i] * 0.995;
    }
    const o = i * 4;
    skinData[o] = fIdx;
    skinData[o + 1] = tIdx;
    skinData[o + 2] = w;
    skinData[o + 3] = modeAux;
  }

  // Tiny 4x320 RGBA32F GPU Bone & SLERP Palette Texture (only 20 KB uploaded per frame!)
  const boneTexData = new Float32Array(4 * GPU_SKIN_TEX_H * 4);
  const boneTex = new THREE.DataTexture(boneTexData, 4, GPU_SKIN_TEX_H, THREE.RGBAFormat, THREE.FloatType);
  boneTex.minFilter = THREE.NearestFilter;
  boneTex.magFilter = THREE.NearestFilter;
  boneTex.generateMipmaps = false;
  boneTex.flipY = false;
  boneTex.needsUpdate = true;
  const sitParams = new THREE.Vector4(0, 0, EXPERIMENT_SEAT.height, 0);

  let lastPoseUseAnyArmTwist = false;
  let lastPoseUseAnyForearmTwist = false;
  let lastPoseUseAnkleSlerp = false;
  let lastPoseUseToeSlerp = false;
  let lastPoseMotion: MotionSample = neutralMotion();

  const writeTexRow = (row: number, elems: ArrayLike<number>) => {
    const base = row * 16;
    for (let k = 0; k < 16; k++) boneTexData[base + k] = elems[k];
  };
  const writeTexBlendRow = (row: number, a: ArrayLike<number>, b: ArrayLike<number>, t: number) => {
    const base = row * 16;
    for (let k = 0; k < 16; k++) boneTexData[base + k] = a[k] + (b[k] - a[k]) * t;
  };

  function updateBonePalette(state: ExperimentRigPoseState, s: MotionSample = neutralMotion()) {
    lastPoseMotion = s;
    const adduct = maxLegAdduction > 0 ? THREE.MathUtils.clamp(state.closeLegs ?? 0, 0, 1) * maxLegAdduction : 0;
    const effLegDy = adduct > 0 ? legSpreadDx * Math.sin(adduct) + legRestDy * Math.cos(adduct) : legRestDy;
    const legLift = adduct > 0 ? (effLegDy - legRestDy) * EXPERIMENT_UNIT : 0;
    const legScale = adduct > 0 ? legRestDy / effLegDy : 1;

    const manualTiptoe = THREE.MathUtils.clamp(state.tiptoe ?? 0, 0, 1);
    const manualToeCurl = THREE.MathUtils.clamp(state.toeCurl ?? 0, -0.65, 0.85);
    const extraRoll = manualTiptoe * 0.62 * (1 - s.sit);
    const extraPelvisLift =
      extraRoll > 0.001
        ? dyAnkleBall * (Math.cos(extraRoll) - 1) + dzAnkleBall * Math.sin(extraRoll) - 0.002 * manualTiptoe
        : 0;
    const extraPelvisShiftZ =
      extraRoll > 0.001
        ? dyAnkleBall * Math.sin(extraRoll) + dzAnkleBall * (1 - Math.cos(extraRoll))
        : 0;

    // 1. Pelvis translation + 3-axis organic tilt/twist/sway
    const shiftX = s.shiftX ?? 0;
    const pPitch = s.pelvisPitch ?? 0;
    const pYaw = s.pelvisYaw ?? 0;
    const pRoll = s.pelvisRoll ?? 0;
    const hasPelvisRot = Math.abs(pPitch) > 0.0005 || Math.abs(pYaw) > 0.0005 || Math.abs(pRoll) > 0.0005;
    bones[0].position.copy(origin[0]);
    bones[0].position.x += shiftX;
    bones[0].position.y += legLift - s.drop + extraPelvisLift;
    bones[0].position.z += s.travel - s.back + extraPelvisShiftZ;
    if (hasPelvisRot) {
      pelvisEuler.set(pPitch, pYaw, pRoll, 'YXZ');
      qPelvis.setFromEuler(pelvisEuler);
      qPelvisInv.copy(qPelvis).invert();
    } else {
      qPelvis.identity();
      qPelvisInv.identity();
    }
    bones[0].quaternion.copy(qPelvis);

    // 2. Full 3-segment spine + neck + head + jaw
    const totalLean = (isMecha ? s.lean * (hasTacticalRobotics ? 0.55 : 0.35) : s.lean) + 0.02 * manualTiptoe * (1 - s.sit);
    const spineYaw = (s.spineYaw ?? 0) + (isMecha && !hasTacticalRobotics ? state.head * 0.95 : 0);
    const spineRoll = isMecha ? (s.spineRoll ?? 0) * 0.35 : (s.spineRoll ?? 0);
    bones[1].rotation.set(totalLean * 0.45, isMecha && !hasTacticalRobotics ? spineYaw : spineYaw * 0.35, spineRoll * 0.40, 'YXZ');
    bones[thoracicIdx].rotation.set(totalLean * 0.35, isMecha && !hasTacticalRobotics ? 0 : spineYaw * 0.40, spineRoll * 0.35, 'YXZ');
    bones[chestIdx].rotation.set(totalLean * 0.20, isMecha && !hasTacticalRobotics ? 0 : spineYaw * 0.25, spineRoll * 0.25, 'YXZ');
    bones[2].rotation.set(
      -s.lean * 0.42 + (s.neckPitch ?? 0),
      isMecha && !hasTacticalRobotics ? 0 : state.head * 0.32 + (s.neckYaw ?? 0),
      s.neckRoll ?? 0,
      'YXZ'
    );
    bones[3].rotation.set(
      s.headPitch ?? 0,
      isMecha && !hasTacticalRobotics ? 0 : state.head * 0.68 + (s.headYaw ?? 0),
      s.headRoll ?? 0,
      'YXZ'
    );
    bones[jawIdx].rotation.x = (state.jawOpen ?? 0) * 0.28;

    const sitPronation = armGuide.sitPronation ?? 3.1;
    let useAnyArmTwist = false;
    let useAnyForearmTwist = s.sit > 0.001 || Math.abs(state.bend) > 0.001;
    let useToeSlerp = false;

    const hasAnyArmIK = Boolean(s.handIK && ((s.handIK[0]?.weight ?? 0) > 0.001 || (s.handIK[1]?.weight ?? 0) > 0.001));
    if (hasAnyArmIK) {
      bones[0].updateMatrixWorld(true);
      invChest.copy(bones[chestIdx].matrixWorld).invert();
    }

    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const j = 4 + 3 * i;
      const k = 10 + 3 * i;
      const clavIdx = clavIndices[i];
      const faIdx = forearmIndices[i];
      const armIK = s.handIK?.[i];
      const ikW = armIK && armIK.weight > 0.001 ? THREE.MathUtils.clamp(armIK.weight, 0, 1) : 0;

      // 3. Independent bilateral Clavicle -> Shoulder -> Elbow -> Forearm -> Wrist -> 5 Fingers × 3 Phalanges
      const effRaise = state.raise + (s.armRaise?.[i] ?? 0);
      const raisePos = Math.max(0, effRaise);
      const clavElev = smooth((raisePos - 0.50) / 1.85);
      const clavRotZ = 0.25 * clavElev + 0.055 * smooth(raisePos / 1.1);
      const effArmTwist = THREE.MathUtils.clamp((state.armTwist ?? 0) + (s.armTwist?.[i] ?? 0), -1.65, 1.65) * (1 - ikW);
      const rawForearmTwist = (state.forearmTwist ?? 0) + (s.forearmTwist?.[i] ?? 0) + sitPronation * s.sit;
      const effForearmTwist = isMaleRig ? THREE.MathUtils.clamp(rawForearmTwist, -1.5, 1.65) : rawForearmTwist;
      let effElbowBend = state.bend + 0.24 * Math.abs(s.swing) + armGuide.flex * s.sit + (s.elbowBend?.[i] ?? 0);
      const effWristPitch = -armGuide.hand * s.sit + (s.wristPitch?.[i] ?? 0);
      const effWristYaw = s.wristYaw?.[i] ?? 0;
      const effWristRoll = side * state.bend * 0.14 + (s.wristRoll?.[i] ?? 0);

      effArmTwists[i] = effArmTwist;
      effForearmTwists[i] = effForearmTwist;
      effWristPitches[i] = effWristPitch;
      effWristYaws[i] = effWristYaw;
      effWristRolls[i] = effWristRoll;
      if (Math.abs(effArmTwist) > 0.001) useAnyArmTwist = true;
      if (
        Math.abs(effForearmTwist) > 0.001 ||
        Math.abs(effWristPitch) > 0.001 ||
        Math.abs(effWristYaw) > 0.001 ||
        Math.abs(effWristRoll) > 0.001
      ) {
        useAnyForearmTwist = true;
      }

      bones[clavIdx].rotation.set(0, -side * 0.06 * s.sit + (s.armYaw?.[i] ?? 0) * 0.25, side * clavRotZ, 'YXZ');
      shoulderEuler.set(
        s.swing * side - s.reach - armGuide.reach * s.sit + s.lean * 0.32 + (s.armForward?.[i] ?? 0),
        -side * 0.09 * s.sit + (s.armYaw?.[i] ?? 0) * 0.75,
        side * (effRaise - clavRotZ - armGuide.inward * s.sit),
        'YXZ'
      );
      qShoulderNoTwist[i].setFromEuler(shoulderEuler);

      // Set Forearm, Wrist, and clean anatomical pre-pose for ALL 5 Fingers × 3 Phalanges
      bones[faIdx].quaternion.setFromAxisAngle(axis[i], side * effForearmTwist * 0.5);
      wristEuler.set(effWristPitch, effWristYaw, effWristRoll);
      wristAngle.setFromEuler(wristEuler);
      bones[j + 2].quaternion.setFromAxisAngle(axis[i], side * effForearmTwist * 0.5).multiply(wristAngle);

      const fCurl = s.fingerCurl?.[i];
      const fSplay = s.fingerSplay?.[i];
      const pinchG = THREE.MathUtils.clamp(s.pinchGrip?.[i] ?? 0, 0, 1);
      const hp = s.handPose22?.[i] ?? null;
      const fChains = fingerBoneIndices[i];
      for (let f = 0; f < 5; f++) {
        const chain = fChains[f];
        if (hp) {
          // Direct 22-DOF skeletal retargeting extracted from real rigged GLB hand animations
          // Calibrated in XYZ Euler order so thumb opposes cleanly onto index/middle tips (fist, Italian, heart) without over-curling backward
          if (f === 0) {
            bones[chain[0]].rotation.set(-hp[0] * 0.96, -side * hp[1] * 0.66, -side * hp[2] * 0.42, 'XYZ');
            bones[chain[1]].rotation.set(-hp[3] * 0.38, 0, -side * hp[4] * 0.35, 'XYZ');
            bones[chain[2]].rotation.set(-hp[5] * 0.42, 0, 0, 'XYZ');
          } else {
            const o = 6 + (f - 1) * 4;
            bones[chain[0]].rotation.set(-hp[o] * 1.04, 0, side * hp[o + 1] * 0.82, 'XYZ');
            bones[chain[1]].rotation.set(-hp[o + 2] * 1.00, 0, 0, 'XYZ');
            bones[chain[2]].rotation.set(-hp[o + 3] * 0.92, 0, 0, 'XYZ');
          }
          continue;
        }
        const c = fCurl ? fCurl[f] : 0;
        const sp = fSplay ? fSplay[f] : 0;
        if (f === 0) {
          // Artist-calibrated thumb opposition pre-pose derived from hands_-_free.glb ("Heart" pinch)
          const rx0 = -c * 0.36 - pinchG * GLB_ARTIST_PINCH_POSE[0] * 0.56;
          const ry0 = -side * (c * 0.30 + pinchG * GLB_ARTIST_PINCH_POSE[1] * 0.52);
          const rz0 = -side * (c * 0.24 + pinchG * GLB_ARTIST_PINCH_POSE[2] * 0.54 - sp);
          const rx1 = -c * 0.40 - pinchG * GLB_ARTIST_PINCH_POSE[3] * 0.80;
          const rz1 = -side * (c * 0.16 + pinchG * GLB_ARTIST_PINCH_POSE[4] * 0.55);
          const rx2 = -c * 0.28 - pinchG * GLB_ARTIST_PINCH_POSE[5] * 0.65;
          bones[chain[0]].rotation.set(rx0, ry0, rz0, 'YXZ');
          bones[chain[1]].rotation.set(rx1, 0, rz1, 'YXZ');
          bones[chain[2]].rotation.set(rx2, 0, -side * c * 0.10, 'YXZ');
        } else if (f === 1) {
          // Index finger: artist-calibrated precision pinch arch (refined to 0.0mm contact by CCD when fingerIK is active!)
          bones[chain[0]].rotation.set(-c * 0.44 - pinchG * GLB_ARTIST_PINCH_POSE[6] * 0.62, 0, side * sp - side * pinchG * 0.06, 'XYZ');
          bones[chain[1]].rotation.set(-c * 0.52 - pinchG * GLB_ARTIST_PINCH_POSE[8] * 0.66, 0, 0, 'XYZ');
          bones[chain[2]].rotation.set(-c * 0.34 - pinchG * GLB_ARTIST_PINCH_POSE[9] * 0.62, 0, 0, 'XYZ');
        } else {
          // Middle, Ring, Pinky: neatly folded into palm during precision pinch so they never point awkwardly toward face
          const tuckScale = f === 2 ? 0.94 : f === 3 ? 1.04 : 1.12;
          bones[chain[0]].rotation.set(-c * 0.44 - pinchG * 0.96 * tuckScale, 0, side * sp - side * pinchG * 0.04 * (f - 1), 'XYZ');
          bones[chain[1]].rotation.set(-c * 0.52 - pinchG * 1.18 * tuckScale, 0, 0, 'XYZ');
          bones[chain[2]].rotation.set(-c * 0.34 - pinchG * 0.72 * tuckScale, 0, 0, 'XYZ');
        }
      }

      // Clean single-pass Analytical 2-bone Arm IK in chest-local space (zero iterative wrist jumping!)
      if (ikW > 0.001 && armIK) {
        evalRestTorsoWorld(armIK.target, ikTargetWorld);
        evalRestTorsoWorld(armIK.pole, ikPoleWorld);
        ikTargetLocal.copy(ikTargetWorld).applyMatrix4(invChest).sub(shRestInChest[i]);
        ikPoleLocal.copy(ikPoleWorld).applyMatrix4(invChest).sub(shRestInChest[i]);

        const l1 = armL1[i];
        const l2 = armL2[i];
        const minReach = Math.abs(l1 - l2) + 0.015;
        const maxReach = (l1 + l2) * 0.992;
        const v1 = armV1[i];
        const v2 = armV2[i];
        const A = v1.y * v2.y + v1.z * v2.z;
        const B = v1.y * v2.z - v1.z * v2.y;
        const R = Math.max(1e-7, Math.hypot(A, B));
        const phi = Math.atan2(B, A);

        const d = THREE.MathUtils.clamp(ikTargetLocal.length(), minReach, maxReach);
        const C = (d * d - l1 * l1 - l2 * l2) * 0.5 - v1.x * v2.x;
        const solvedBend = THREE.MathUtils.clamp(phi + Math.acos(THREE.MathUtils.clamp(C / R, -1, 1)), 0.06, 2.62);

        const cb = Math.cos(solvedBend);
        const sb = Math.sin(solvedBend);
        ikV2Rot.set(v2.x, v2.y * cb + v2.z * sb, -v2.y * sb + v2.z * cb);
        ikTotalRest.copy(v1).add(ikV2Rot);
        ikE1.copy(ikTotalRest).normalize();
        ikE2.copy(v1).addScaledVector(ikE1, -v1.dot(ikE1));
        if (ikE2.lengthSq() < 1e-8) ikE2.set(side, 0, -1).addScaledVector(ikE1, -side * ikE1.x);
        ikE2.normalize();
        ikE3.crossVectors(ikE1, ikE2).normalize();

        ikT1.copy(ikTargetLocal).normalize();
        ikT2.copy(ikPoleLocal).addScaledVector(ikT1, -ikPoleLocal.dot(ikT1));
        if (ikT2.lengthSq() < 1e-8) ikT2.set(side, -0.3, -0.5).addScaledVector(ikT1, -side * ikT1.x);
        ikT2.normalize();
        ikT3.crossVectors(ikT1, ikT2).normalize();

        ikMRest.makeBasis(ikE1, ikE2, ikE3).transpose();
        ikMTarget.makeBasis(ikT1, ikT2, ikT3);
        ikRMat.multiplyMatrices(ikMTarget, ikMRest);
        ikQSh.setFromRotationMatrix(ikRMat);
        ikQClavInv.copy(bones[clavIdx].quaternion).invert();
        ikQSh.premultiply(ikQClavInv);

        if (ikW >= 0.999) {
          qShoulderNoTwist[i].copy(ikQSh);
          effElbowBend = solvedBend;
        } else {
          qShoulderNoTwist[i].slerp(ikQSh, ikW);
          effElbowBend = THREE.MathUtils.lerp(effElbowBend, solvedBend, ikW);
        }
      }

      bones[j].quaternion.copy(qShoulderNoTwist[i]);
      if (Math.abs(effArmTwist) > 0.001) {
        qTmp.setFromAxisAngle(humerusAxis[i], side * effArmTwist);
        bones[j].quaternion.multiply(qTmp);
      }

      bones[j + 1].rotation.set(-effElbowBend, -side * armGuide.twist * s.sit * (1 - ikW), 0, 'YXZ');

      // 3-Phalanx Multi-Bone CCD Finger IK: clamp thumb & index fingertips directly onto real 3D grip sockets!
      if (armIK?.fingerIK && armIK.fingerIK.weight > 0.001) {
        const fw = THREE.MathUtils.clamp(armIK.fingerIK.weight, 0, 1);
        bones[clavIdx].updateMatrixWorld(true);
        evalRestTorsoWorld(armIK.fingerIK.thumb, ccdTargetThumb);
        evalRestTorsoWorld(armIK.fingerIK.index, ccdTargetIndex);
        solveFingerCCD(fChains[0], ccdTargetThumb, fw, 0.42);
        solveFingerCCD(fChains[1], ccdTargetIndex, fw, 0.42);
      }

      // 4. World-Locked Leg IK (compensates pelvis tilt/twist/sway so planted feet NEVER slide!)
      const [dz, lift, pitch] = s.feet[i];
      const effPitch = Math.min(0.68, pitch + extraRoll);
      const addRoll = Math.max(0, effPitch - pitch);
      const footExtraLift =
        addRoll > 0.001
          ? dyAnkleBall * (Math.cos(effPitch) - Math.cos(pitch)) + dzAnkleBall * (Math.sin(effPitch) - Math.sin(pitch))
          : 0;
      const footExtraZ =
        addRoll > 0.001
          ? dyAnkleBall * (Math.sin(effPitch) - Math.sin(pitch)) + dzAnkleBall * (Math.cos(pitch) - Math.cos(effPitch))
          : 0;

      // Exact hip world delta under pelvis rotation
      hipWorldOff.copy(hipRestOff[i]).applyQuaternion(qPelvis);
      const hipDeltaX = shiftX + (hipWorldOff.x - hipRestOff[i].x);
      const hipDeltaY = hipWorldOff.y - hipRestOff[i].y;
      const hipDeltaZ = hipWorldOff.z - hipRestOff[i].z;

      const strideScale = isMecha ? 0.56 : 1.0;
      const liftScale = isMecha ? 0.58 : 1.0;
      const effDrop = isMecha ? s.drop * 0.48 : s.drop;
      const effBack = isMecha ? s.back * 0.52 : s.back;
      const downDist =
        (localHipY + legLift - effDrop + extraPelvisLift + hipDeltaY - localFootY - (lift * liftScale + footExtraLift)) *
        legScale;
      const forwardDist =
        localFootZ + (dz * strideScale + footExtraZ) - (localHipZ + hipDeltaZ) + (effBack - extraPelvisShiftZ);
      const [upper, lower] = solveLegIKLocal(downDist, forwardDist);

      const targetFootX = s.footX?.[i] ?? 0;
      const latDx = targetFootX - hipDeltaX;
      const latRoll = Math.atan2(latDx, Math.max(0.35, downDist));
      const totalLatZ = -side * adduct + latRoll;

      if (hasPelvisRot || Math.abs(totalLatZ) > 0.0005) {
        legEuler.set(upper, 0, totalLatZ, 'XYZ');
        qLegWorld.setFromEuler(legEuler);
        bones[k].quaternion.copy(qPelvisInv).multiply(qLegWorld);
        bones[k + 1].rotation.set(lower - upper, 0, 0, 'XYZ');
        bones[k + 2].rotation.set(effPitch - lower, 0, -totalLatZ, 'ZYX');
      } else {
        bones[k].rotation.set(upper, 0, 0, 'XYZ');
        bones[k + 1].rotation.set(lower - upper, 0, 0, 'XYZ');
        bones[k + 2].rotation.set(effPitch - lower, 0, 0, 'XYZ');
      }

      // 5. Metatarsal ball-of-foot hinge + All 5 Individual Toe Bones per foot!
      const toeAngle = (s.toeBend?.[i] ?? 0) - addRoll + manualToeCurl;
      bones[footBallIndices[i]].rotation.set(toeAngle, 0, 0, 'XYZ');
      if (Math.abs(toeAngle) > 0.0008) useToeSlerp = true;

      if (hasTacticalRobotics) {
        // Articulated robotic skirt hinges flare cleanly with thigh angle to prevent any thigh-skirt clipping!
        const liftFwd = Math.max(0, -upper);
        const swingBack = Math.max(0, upper);
        bones[skirtFrontBones[i]].rotation.set(-liftFwd * 0.78 - s.sit * 0.14, 0, side * liftFwd * 0.12, 'YXZ');
        bones[skirtSideBones[i]].rotation.set(0, 0, side * (0.03 + Math.max(liftFwd, swingBack) * 0.22));
        bones[skirtBackBones[i]].rotation.set(swingBack * 0.72, 0, 0);
      }

      const tInd = s.toeIndividual?.[i];
      const tChains = toeBoneIndices[i];
      for (let tId = 0; tId < 5; tId++) {
        const tc = tChains[tId];
        const indiv = (tInd ? tInd[tId] : 0) + manualToeCurl * (0.14 + 0.04 * tId);
        // Subtle lateral fan when toes relax upward mid-air, tightening when gripping downward
        const toeSplay = indiv < 0 ? side * (-indiv) * (0.12 - 0.06 * tId) : 0;
        bones[tc[0]].rotation.set(indiv * 0.58, toeSplay, 0, 'YXZ');
        bones[tc[1]].rotation.set(indiv * 0.72, 0, 0, 'XYZ');
      }
    }

    bones[0].updateMatrixWorld(true);
    for (let i = 0; i < bones.length; i++) {
      matrices[i].multiplyMatrices(bones[i].matrixWorld, skeleton.boneInverses[i]);
      writeTexRow(i, matrices[i].elements);
    }

    // 1. Volume-preserving Quaternion SLERP across Shoulder & Upper-Arm Twist (17 GPU-interpolated steps)
    invChest.copy(bones[chestIdx].matrixWorld).invert();
    bones[chestIdx].getWorldQuaternion(qChestInv).invert();
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const shIdx = 4 + 3 * i;
      const clavIdx = clavIndices[i];
      const shPivot = origin[shIdx];
      shWorldPos.setFromMatrixPosition(bones[shIdx].matrixWorld);
      shInChest.copy(shWorldPos).applyMatrix4(invChest);
      clavDelta[i].copy(shInChest).sub(shRestInChest[i]);
      bones[clavIdx].getWorldQuaternion(qShoulderRel).multiply(qShoulderNoTwist[i]).premultiply(qChestInv);
      back.makeTranslation(-shPivot.x, -shPivot.y, -shPivot.z);
      const shBaseRow = 128 + i * 17;
      for (let k = 0; k <= 16; k++) {
        const w = k / 16;
        q.copy(idQuat).slerp(qShoulderRel, w);
        clavPos.copy(shPivot).addScaledVector(clavDelta[i], w);
        const m = shoulderSlerp[i][k * 8];
        m.compose(clavPos, q, unitScale).multiply(back).premultiply(matrices[chestIdx]);
        writeTexRow(shBaseRow + k, m.elements);
      }
      mShNoTwist[i].copy(shoulderSlerp[i][128]);
      const uaBaseRow = 162 + i * 17;
      if (Math.abs(effArmTwists[i]) > 0.001) {
        for (let k = 0; k <= 16; k++) {
          const t = k / 16;
          q.setFromAxisAngle(humerusAxis[i], side * effArmTwists[i] * t);
          const m = upperArmTwist[i][k * 8];
          m.compose(shPivot, q, unitScale).multiply(back).premultiply(mShNoTwist[i]);
          writeTexRow(uaBaseRow + k, m.elements);
        }
      } else {
        for (let k = 0; k <= 16; k++) writeTexRow(uaBaseRow + k, matrices[shIdx].elements);
      }
    }

    // 2. Volume-preserving Quaternion SLERP across Elbow (17 GPU-interpolated steps)
    for (let i = 0; i < 2; i++) {
      const shIdx = 4 + 3 * i;
      const elIdx = 5 + 3 * i;
      const elPivot = origin[elIdx];
      const elQuat = bones[elIdx].quaternion;
      back.makeTranslation(-elPivot.x, -elPivot.y, -elPivot.z);
      const elBaseRow = 196 + i * 17;
      for (let k = 0; k <= 16; k++) {
        const w = k / 16;
        q.copy(idQuat).slerp(elQuat, w);
        const m = elbowSlerp[i][k * 8];
        m.compose(elPivot, q, unitScale).multiply(back).premultiply(matrices[shIdx]);
        writeTexRow(elBaseRow + k, m.elements);
      }
    }

    // 3. Universal Radius-over-Ulna Forearm Pronation/Supination SLERP (17 GPU-interpolated steps)
    for (const [sideIdx, wrist] of [
      [0, 6],
      [1, 9],
    ] as const) {
      const faBaseRow = 230 + sideIdx * 17;
      if (useAnyForearmTwist) {
        const sign = sideIdx ? -1 : 1;
        const center = origin[wrist];
        back.makeTranslation(-center.x, -center.y, -center.z);
        for (let k = 0; k <= 16; k++) {
          const t = k / 16;
          const flex = smooth((t - (isMaleRig ? 0.78 : 0.62)) / (isMaleRig ? 0.22 : 0.38));
          wristEuler.set(
            effWristPitches[sideIdx] * flex,
            effWristYaws[sideIdx] * flex,
            effWristRolls[sideIdx] * flex
          );
          wristAngle.setFromEuler(wristEuler);
          q.setFromAxisAngle(axis[sideIdx], sign * effForearmTwists[sideIdx] * t).multiply(wristAngle);
          const m = twist[sideIdx][k * 8].compose(center, q, unitScale).multiply(back);
          if (!isMaleRig) {
            const v = 0.5 - Math.sin(Math.asin(1 - 2 * t) / 3);
            localCenter
              .set(
                sign * (elbowRest[0] + (wristRest[0] - elbowRest[0]) * v),
                1092 - (elbowRest[1] + forearmDy * v),
                elbowRest[2] + (wristRest[2] - elbowRest[2]) * v - 1.5 * s.sit * Math.sin(Math.PI * v)
              )
              .multiplyScalar(EXPERIMENT_UNIT);
            rotatedCenter.copy(localCenter).applyMatrix4(m);
            shift.copy(localCenter).sub(rotatedCenter);
            m.elements[12] += shift.x;
            m.elements[13] += shift.y;
            m.elements[14] += shift.z;
          }
          m.premultiply(matrices[wrist - 1]);
          writeTexRow(faBaseRow + k, m.elements);
        }
      } else {
        for (let k = 0; k <= 16; k++) {
          writeTexBlendRow(faBaseRow + k, matrices[wrist - 1].elements, matrices[wrist].elements, k / 16);
        }
      }
    }

    // 4. Volume-preserving Quaternion SLERP across Ankle & Metatarsal / Ball-of-Foot hinges (9 GPU-interpolated steps)
    let useAnkleSlerp = false;
    for (let i = 0; i < 2; i++) {
      const shIdx = 11 + 3 * i;
      const anIdx = 12 + 3 * i;
      const anBaseRow = 264 + i * 9;
      if (Math.abs(bones[anIdx].rotation.x) > 0.015 || Math.abs(bones[anIdx].rotation.z) > 0.015) {
        useAnkleSlerp = true;
        const anPivot = origin[anIdx];
        const anQuat = bones[anIdx].quaternion;
        back.makeTranslation(-anPivot.x, -anPivot.y, -anPivot.z);
        for (let k = 0; k <= 8; k++) {
          const w = k / 8;
          q.copy(idQuat).slerp(anQuat, w);
          const m = ankleSlerp[i][k * 8];
          m.compose(anPivot, q, unitScale).multiply(back).premultiply(matrices[shIdx]);
          writeTexRow(anBaseRow + k, m.elements);
        }
      } else {
        for (let k = 0; k <= 8; k++) {
          writeTexBlendRow(anBaseRow + k, matrices[shIdx].elements, matrices[anIdx].elements, k / 8);
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      const anIdx = 12 + 3 * i;
      const fbIdx = footBallIndices[i];
      const toeBaseRow = 282 + i * 9;
      if (useToeSlerp) {
        const fbPivot = origin[fbIdx];
        const fbQuat = bones[fbIdx].quaternion;
        back.makeTranslation(-fbPivot.x, -fbPivot.y, -fbPivot.z);
        for (let k = 0; k <= 8; k++) {
          const w = k / 8;
          q.copy(idQuat).slerp(fbQuat, w);
          const m = toeSlerp[i][k * 8];
          m.compose(fbPivot, q, unitScale).multiply(back).premultiply(matrices[anIdx]);
          writeTexRow(toeBaseRow + k, m.elements);
        }
      } else {
        for (let k = 0; k <= 8; k++) {
          writeTexBlendRow(toeBaseRow + k, matrices[anIdx].elements, matrices[fbIdx].elements, k / 8);
        }
      }
    }

    lastPoseUseAnyArmTwist = useAnyArmTwist;
    lastPoseUseAnyForearmTwist = useAnyForearmTwist;
    lastPoseUseAnkleSlerp = useAnkleSlerp;
    lastPoseUseToeSlerp = useToeSlerp;
    sitParams.set(
      s.sit,
      !isMecha && s.sit > 0.75 ? smooth((s.sit - 0.75) / 0.25) : 0,
      EXPERIMENT_SEAT.height,
      0
    );
    boneTex.needsUpdate = true;
  }

  function evalTableCpu(baseRow: number, steps: number, t: number, x: number, y: number, z: number, out: Float32Array, j: number) {
    const f = Math.max(0, Math.min(1, t)) * steps;
    const k0 = Math.floor(f);
    const k1 = Math.min(steps, k0 + 1);
    const frac = f - k0;
    const b0 = (baseRow + k0) * 16;
    const x0 = x * boneTexData[b0] + y * boneTexData[b0 + 4] + z * boneTexData[b0 + 8] + boneTexData[b0 + 12];
    const y0 = x * boneTexData[b0 + 1] + y * boneTexData[b0 + 5] + z * boneTexData[b0 + 9] + boneTexData[b0 + 13];
    const z0 = x * boneTexData[b0 + 2] + y * boneTexData[b0 + 6] + z * boneTexData[b0 + 10] + boneTexData[b0 + 14];
    if (frac < 0.0001) {
      out[j] = x0;
      out[j + 1] = y0;
      out[j + 2] = z0;
      return;
    }
    const b1 = (baseRow + k1) * 16;
    const x1 = x * boneTexData[b1] + y * boneTexData[b1 + 4] + z * boneTexData[b1 + 8] + boneTexData[b1 + 12];
    const y1 = x * boneTexData[b1 + 1] + y * boneTexData[b1 + 5] + z * boneTexData[b1 + 9] + boneTexData[b1 + 13];
    const z1 = x * boneTexData[b1 + 2] + y * boneTexData[b1 + 6] + z * boneTexData[b1 + 10] + boneTexData[b1 + 14];
    out[j] = x0 + (x1 - x0) * frac;
    out[j + 1] = y0 + (y1 - y0) * frac;
    out[j + 2] = z0 + (z1 - z0) * frac;
  }

  function syncCpu(local: Float32Array, out: Float32Array) {
    const s = lastPoseMotion;
    for (let i = 0, j = 0; i < count; i++, j += 3) {
      const fIdx = from[i];
      const tIdx = to[i];
      const w = weight[i];
      const x = local[j];
      const y = local[j + 1];
      const z = local[j + 2];
      if (lastPoseUseAnyArmTwist && upperArmSide[i] > 0 && Math.abs(effArmTwists[upperArmSide[i] - 1]) > 0.001) {
        evalTableCpu(162 + (upperArmSide[i] - 1) * 17, 16, upperArmTwistW[i], x, y, z, out, j);
      } else if (fIdx === chestIdx && (tIdx === 4 || tIdx === 7) && w > 0 && w < 1) {
        evalTableCpu(128 + (tIdx === 4 ? 0 : 17), 16, w, x, y, z, out, j);
      } else if (fIdx === chestIdx && (tIdx === 4 || tIdx === 7) && w >= 1) {
        const sIdx = tIdx === 4 ? 0 : 1;
        const a = Math.abs(effArmTwists[sIdx]) > 0.001 ? mShNoTwist[sIdx].elements : transforms[tIdx];
        out[j] = x * a[0] + y * a[4] + z * a[8] + a[12];
        out[j + 1] = x * a[1] + y * a[5] + z * a[9] + a[13];
        out[j + 2] = x * a[2] + y * a[6] + z * a[10] + a[14];
      } else if (((fIdx === 4 && tIdx === 5) || (fIdx === 7 && tIdx === 8)) && w > 0 && w < 1) {
        evalTableCpu(196 + (tIdx === 5 ? 0 : 17), 16, w, x, y, z, out, j);
      } else if (lastPoseUseAnyForearmTwist && fIdx !== tIdx && (tIdx === 6 || tIdx === 9)) {
        evalTableCpu(230 + (tIdx === 6 ? 0 : 17), 16, w, x, y, z, out, j);
      } else if (lastPoseUseAnkleSlerp && ((fIdx === 11 && tIdx === 12) || (fIdx === 14 && tIdx === 15)) && w > 0 && w < 1) {
        evalTableCpu(264 + (tIdx === 12 ? 0 : 9), 8, w, x, y, z, out, j);
      } else if (
        lastPoseUseToeSlerp &&
        ((fIdx === 12 && tIdx === footBallIndices[0]) || (fIdx === 15 && tIdx === footBallIndices[1])) &&
        w > 0 &&
        w < 1
      ) {
        evalTableCpu(282 + (tIdx === footBallIndices[0] ? 0 : 9), 8, w, x, y, z, out, j);
      } else {
        const a = transforms[fIdx];
        const b = transforms[tIdx];
        for (let k = 0; k < 3; k++) {
          const val = x * a[k] + y * a[k + 4] + z * a[k + 8] + a[k + 12];
          out[j + k] = a === b ? val : val + w * (x * b[k] + y * b[k + 4] + z * b[k + 8] + b[k + 12] - val);
        }
      }
    }
    if (s.sit > 0.001 && skirtSit.length > 0) {
      const mPelvis = transforms[0];
      const mHipL = transforms[10];
      const mHipR = transforms[13];
      for (let idx = 0; idx < skirtSit.length; idx++) {
        const i = skirtSit[idx];
        const j = i * 3;
        const x = local[j];
        const y = local[j + 1];
        const z = local[j + 2];
        const sw = skirtSitW[idx] * s.sit;
        for (let k = 0; k < 3; k++) {
          const pPelvis = x * mPelvis[k] + y * mPelvis[k + 4] + z * mPelvis[k + 8] + mPelvis[k + 12];
          const pHipL = x * mHipL[k] + y * mHipL[k + 4] + z * mHipL[k + 8] + mHipL[k + 12];
          const pHipR = x * mHipR[k] + y * mHipR[k + 4] + z * mHipR[k + 8] + mHipR[k + 12];
          const pLap = pPelvis + sw * (0.5 * (pHipL + pHipR) - pPelvis);
          out[j + k] = out[j + k] + s.sit * (pLap - out[j + k]);
        }
      }
    }
    if (!isMecha && s.sit > 0.2 && !armGuide.skipRollSquash) rollCorrection(out, s.sit);
    if (!isMecha && s.sit > 0.75) support(out, smooth((s.sit - 0.75) / 0.25));
  }

  const _singlePtOut = new Float32Array(3);
  function evalPoint(i: number, local: Float32Array, dest: THREE.Vector3): THREE.Vector3 {
    const j = i * 3;
    const fIdx = from[i];
    const tIdx = to[i];
    const w = weight[i];
    const x = local[j];
    const y = local[j + 1];
    const z = local[j + 2];
    const a = transforms[fIdx];
    const b = transforms[tIdx];
    for (let k = 0; k < 3; k++) {
      const val = x * a[k] + y * a[k + 4] + z * a[k + 8] + a[k + 12];
      _singlePtOut[k] = a === b ? val : val + w * (x * b[k] + y * b[k + 4] + z * b[k + 8] + b[k + 12] - val);
    }
    return dest.set(_singlePtOut[0], _singlePtOut[1], _singlePtOut[2]);
  }

  function poseGpu(state: ExperimentRigPoseState, s: MotionSample = neutralMotion()) {
    updateBonePalette(state, s);
  }

  function pose(state: ExperimentRigPoseState, local: Float32Array, out: Float32Array, s: MotionSample = neutralMotion()) {
    updateBonePalette(state, s);
    syncCpu(local, out);
  }

  function disposeGpu() {
    boneTex.dispose();
  }

  return {
    bones,
    skeleton,
    pose,
    poseGpu,
    syncCpu,
    evalPoint,
    rebindSpineY,
    head: matrices[3],
    boneTex,
    skinData,
    sitParams,
    disposeGpu,
  };
}

export function createExperimentContours(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.OrthographicCamera
) {
  const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthTexture });
  const quad = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    clay: { value: false },
    anime2d: { value: true },
    photoMode: { value: false },
    paint: { value: target.texture },
    depthMap: { value: target.depthTexture },
    texel: { value: new THREE.Vector2() },
    pixel: { value: 1 },
    span: { value: 1 },
    widthPx: { value: 1 },
  };
  const inkMat = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 coord;
    uniform bool clay;
    uniform bool anime2d;
    uniform bool photoMode;
    uniform sampler2D paint,depthMap;
    uniform vec2 texel;
    uniform float span,pixel,widthPx;
    float delta(vec2 p,float d){return (texture2D(depthMap,coord+p*texel).r-d)*span;}
    float safeDelta(vec2 p,float d,float cap){
      float g=(texture2D(depthMap,coord+p*texel).r-d)*span;
      return abs(g)>cap?0.0:g;
    }
    void main(){
     vec3 col=texture2D(paint,coord).rgb;
     float d=texture2D(depthMap,coord).r;
     if(d>=.9999){
       if(photoMode&&!clay){
         // Photographic 3D PBR dark studio cyclorama backdrop with soft upper-left key falloff
         vec3 botBg=vec3(0.082,0.086,0.104);
         vec3 topBg=vec3(0.148,0.152,0.178);
         vec3 bg=mix(botBg,topBg,smoothstep(0.0,1.0,coord.y));
         float studioGlow=exp(-dot((coord-vec2(0.42,0.60))*vec2(1.15,0.82),(coord-vec2(0.42,0.60))*vec2(1.15,0.82))*2.9);
         bg+=vec3(0.068,0.064,0.062)*studioGlow;
         gl_FragColor=vec4(bg,1.);
       }else if(anime2d&&!clay){
         // Soft illustrated anime studio compositing backdrop (warm upper-left key glow into slate-twilight)
         vec3 topBg=vec3(0.165,0.162,0.220);
         vec3 botBg=vec3(0.115,0.112,0.155);
         vec3 bg=mix(botBg,topBg,smoothstep(0.0,1.0,coord.y));
         float sunGlow=exp(-dot(coord-vec2(0.24,0.82),coord-vec2(0.24,0.82))*3.2);
         float centerHalo=exp(-dot((coord-vec2(0.50,0.54))*vec2(1.2,0.85),(coord-vec2(0.50,0.54))*vec2(1.2,0.85))*4.2);
         bg+=vec3(0.085,0.068,0.056)*sunGlow+vec3(0.048,0.044,0.062)*centerHalo;
         gl_FragColor=vec4(bg,1.);
       }else{
         gl_FragColor=vec4(vec3(.1333,.1333,.17255),1.);
       }
       return;
     }
     if(anime2d&&!clay){
       // 1. Depth-clamped smooth multi-tap surface normal (zero 3D polygon faceting or silhouette halo!)
       float r1=max(2.2,.0034/pixel);
       float r2=r1*1.85;
       float cap=0.022;
       float gx1=safeDelta(vec2(r1,0.),d,cap)-safeDelta(vec2(-r1,0.),d,cap);
       float gy1=safeDelta(vec2(0.,r1),d,cap)-safeDelta(vec2(0.,-r1),d,cap);
       float gx2=safeDelta(vec2(r2,0.),d,cap)-safeDelta(vec2(-r2,0.),d,cap);
       float gy2=safeDelta(vec2(0.,r2),d,cap)-safeDelta(vec2(0.,-r2),d,cap);
       vec2 slope=(vec2(gx1,gy1)/(2.*r1*pixel))*0.42+(vec2(gx2,gy2)/(2.*r2*pixel))*0.58;
       vec3 N=normalize(vec3(-slope,1.0));

       // Local concavity / crease curvature for fold shading & delicate inner ink
       float lap=safeDelta(vec2(-r1,0.),d,cap)+safeDelta(vec2(r1,0.),d,cap)+safeDelta(vec2(0.,-r1),d,cap)+safeDelta(vec2(0.,r1),d,cap);
       float ridge=clamp(lap/(.0048+r1*pixel),-1.,1.);

       // 2. Screen-space anime cast shadow raymarch (fingers->jacket, bangs->forehead, chin->neck, lapels->top!)
       vec2 sunDir2D=normalize(vec2(-0.56,0.82));
       float stepPx=max(2.0,.0036/pixel);
       float castSh=0.0;
       for(int s=1;s<=7;s++){
         float fs=float(s);
         float sd=(texture2D(depthMap,coord+sunDir2D*(fs*stepPx)*texel).r-d)*span;
         // Occluder strictly in front (sd < -bias) and close enough to cast a crisp anime contact shadow!
         float hit=smoothstep(-0.0028,-0.0095,sd)*smoothstep(-0.14,-0.045,sd);
         castSh=max(castSh,hit*(1.0-fs*0.07));
       }
       castSh=smoothstep(0.22,0.56,castSh);

       // 3. True 2-Tone / 3-Tone Directional Anime Cel-Shading with Hue-Shifted Shadows (Iro-Kage)!
       float luma=dot(col,vec3(0.299,0.587,0.114));
       float isSkin=smoothstep(0.05,0.15,col.r-col.b)*smoothstep(0.58,0.78,luma)*smoothstep(-0.02,0.14,col.r-col.g);
       float isGold=smoothstep(0.14,0.34,col.r-col.b)*smoothstep(0.06,0.22,col.g-col.b)*smoothstep(0.32,0.58,luma)*(1.0-isSkin);
       float isDarkLine=1.0-smoothstep(0.16,0.32,luma);

       vec3 L=normalize(vec3(-0.48,0.64,0.60));
       float ndl=dot(N,L);
       // ArcSys flat-face protection: forward-facing skin avoids noisy 3D nose/cheek shading while keeping crisp jaw/bangs cast shadows!
       float faceBias=isSkin*smoothstep(0.45,0.88,N.z)*0.22;
       float celBand1=smoothstep(0.19,0.27,ndl+faceBias)*(1.0-castSh*0.92);
       float celBand2=smoothstep(-0.26,-0.14,ndl+faceBias*0.5);

       // Hue-shifted shadow tint: warm peach-rose on skin, rich cool plum-violet on fabrics & hair (never muddy grey!)
       vec3 skinShadowTint=vec3(0.89,0.75,0.74);
       vec3 clothShadowTint=vec3(0.74,0.69,0.82);
       vec3 shadowTint=mix(clothShadowTint,skinShadowTint,isSkin);
       vec3 deepTint=mix(vec3(0.60,0.54,0.70),vec3(0.80,0.63,0.64),isSkin);

       vec3 litCol=col*mix(vec3(1.035,1.015,0.985),vec3(1.02,1.005,0.99),isSkin);
       vec3 midShadow=col*shadowTint;
       vec3 deepShadow=col*deepTint;
       vec3 shaded=mix(midShadow,litCol,celBand1);
       shaded=mix(deepShadow,shaded,mix(0.45,1.0,celBand2));

       // Subtle anime hair & metallic brass crisp specular ribbon!
       vec3 H=normalize(L+vec3(0.0,0.0,1.0));
       float specBand=smoothstep(0.86,0.91,dot(N,H))*(1.0-castSh)*(1.0-isSkin*0.92)*(1.0-isDarkLine*0.7);
       vec3 specTint=mix(vec3(1.0,0.91,0.82),vec3(1.0,0.97,0.80),isGold);
       shaded=mix(shaded,min(vec3(1.0),shaded+specTint*0.26),specBand*(0.38+0.62*isGold));

       // 4. Crisp Anime Backlit Rim Light (Satsuei edge slice on hair, lapels, sleeves & pinching fingers!)
       float fresnel=clamp(1.0-max(N.z,0.0),0.0,1.0);
       float rimSide=smoothstep(-0.18,0.42,dot(N.xy,normalize(vec2(0.76,0.65))));
       float rim=smoothstep(0.42,0.54,fresnel)*rimSide*(1.0-castSh*0.65)*(1.0-isDarkLine*0.6);
       shaded=mix(shaded,min(vec3(1.0),shaded+vec3(0.28,0.23,0.20)),rim*0.72);

       // 5. Master Anime Colored Ink Lineart (Iro-Tore): 8-dir silhouette/overlap + inner creases + color boundaries!
       float lw=max(1.0,widthPx*1.08);
       float silEdge=0.0;
       float overlapEdge=0.0;
       vec3 darkSample=col;
       // Slightly higher overlap threshold on skin prevents micro point-cloud noise on cheeks/lips while keeping crisp finger & silhouette ink!
       float ovLo=mix(0.0046,0.0092,isSkin);
       float ovHi=mix(0.0135,0.0205,isSkin);
       for(int j=0;j<8;j++){
         vec2 off=
           j==0?vec2(1.,0.):j==1?vec2(-1.,0.):j==2?vec2(0.,1.):j==3?vec2(0.,-1.):
           j==4?vec2(.72,.72):j==5?vec2(-.72,.72):j==6?vec2(.72,-.72):vec2(-.72,-.72);
         vec2 uvN=coord+off*lw*texel;
         float gap=(texture2D(depthMap,uvN).r-d)*span;
         silEdge=max(silEdge,smoothstep(0.014,0.032,gap));
         overlapEdge=max(overlapEdge,smoothstep(ovLo,ovHi,gap));
         vec3 nc=texture2D(paint,uvN).rgb;
         if(dot(nc,vec3(0.3,0.59,0.11))<dot(darkSample,vec3(0.3,0.59,0.11))&&gap<0.025) darkSample=nc;
       }

       // Fine inner color-boundary pen line (jacket vs cream top, zipper tape, cuffs, collar, belt — protected on eyes/skin details!)
       vec3 cL=texture2D(paint,coord+vec2(-lw,0.)*texel).rgb;
       vec3 cR=texture2D(paint,coord+vec2(lw,0.)*texel).rgb;
       vec3 cB=texture2D(paint,coord+vec2(0.,-lw)*texel).rgb;
       vec3 cT=texture2D(paint,coord+vec2(0.,lw)*texel).rgb;
       float colGrad=length(cR-cL)+length(cT-cB);
       // Suppress color-boundary & crease ink on skin/face (cheeks/nose/lips stay velvety Kyoto-Animation clean!)
       float matLine=smoothstep(0.28,0.56,colGrad)*(1.0-isSkin*0.95)*(1.0-isDarkLine*0.78);
       float creaseLine=smoothstep(0.36,0.92,-ridge)*(1.0-isSkin*0.92);

       // Authentic anime colored ink (iro-tore): deep sepia-plum tinted by local material color
       vec3 inkCol=mix(vec3(0.145,0.095,0.125),darkSample*darkSample*vec3(0.42,0.30,0.34),0.55);
       float lineStrength=clamp(silEdge*0.90+overlapEdge*0.64+creaseLine*0.40+matLine*0.52,0.0,0.92);
       shaded=mix(shaded,inkCol,lineStrength);

       // 6. Subtle anime Satsuei atmospheric top-left key lift (blends character + studio backdrop into one 2D cel frame)
       float keyGlow=exp(-dot(coord-vec2(0.18,0.86),coord-vec2(0.18,0.86))*2.4);
       shaded=min(vec3(1.0),shaded+vec3(0.032,0.024,0.018)*keyGlow);
       gl_FragColor=vec4(shaded,1.);
       return;
     }

     // Classic contour / natural photographic / clay sculpt relief mode
     float r=max(3.,.0045/pixel);
     float l=delta(vec2(-r,0),d),h=delta(vec2(r,0),d);
     float b=delta(vec2(0,-r),d),t=delta(vec2(0,r),d);
     vec2 slope=vec2(h-l,t-b)/(2.*r*pixel);
     if(photoMode&&!clay){
       // Real-Time 3D Studio PBR Shader: 8-tap isotropic multi-scale smooth normals with continuous grazing-slope clamping,
       // sculptural 3-point chiaroscuro lighting, pre-integrated Skin SSS, dual-lobe GGX specular, cavity AO & ACES filmic tone map
       float r1=max(3.1,.0052/pixel);
       float r2=r1*2.15;
       float rd1=r1*0.7071;
       float rd2=r2*0.7071;
       // Background-aware paired depth gradient: if one side hits background, mirror the interior slope cleanly
       float cap1=max(0.055,r1*pixel*3.4);
       float cap2=max(0.110,r2*pixel*3.4);
       float jump1=cap1*1.8;
       float jump2=cap2*1.8;
       #define PDIFF(off,cap,jump) (texture2D(depthMap,coord+(off)*texel).r>=.9999?999.0:(abs((texture2D(depthMap,coord+(off)*texel).r-d)*span)>(jump)?999.0:clamp((texture2D(depthMap,coord+(off)*texel).r-d)*span,-(cap),(cap))))
       #define PPAIR(a,b) ((a)>900.0&&((b)>900.0)?0.0:((a)>900.0?-2.0*(b):((b)>900.0?2.0*(a):((a)-(b)))))
       #define PLAP(a,b) ((a)>900.0||(b)>900.0?0.0:((a)+(b)))

       float p1r=PDIFF(vec2(r1,0.),cap1,jump1), p1l=PDIFF(vec2(-r1,0.),cap1,jump1);
       float p1u=PDIFF(vec2(0.,r1),cap1,jump1), p1d=PDIFF(vec2(0.,-r1),cap1,jump1);
       float p1ur=PDIFF(vec2(rd1,rd1),cap1,jump1), p1dl=PDIFF(vec2(-rd1,-rd1),cap1,jump1);
       float p1dr=PDIFF(vec2(rd1,-rd1),cap1,jump1), p1ul=PDIFF(vec2(-rd1,rd1),cap1,jump1);

       float p2r=PDIFF(vec2(r2,0.),cap2,jump2), p2l=PDIFF(vec2(-r2,0.),cap2,jump2);
       float p2u=PDIFF(vec2(0.,r2),cap2,jump2), p2d=PDIFF(vec2(0.,-r2),cap2,jump2);
       float p2ur=PDIFF(vec2(rd2,rd2),cap2,jump2), p2dl=PDIFF(vec2(-rd2,-rd2),cap2,jump2);
       float p2dr=PDIFF(vec2(rd2,-rd2),cap2,jump2), p2ul=PDIFF(vec2(-rd2,rd2),cap2,jump2);

       // 8-tap isotropic Sobel gradient at fine + broad scales for silky sculpted 3D curvature
       float gx1=PPAIR(p1r,p1l)*0.54+(PPAIR(p1ur,p1dl)+PPAIR(p1dr,p1ul))*0.23;
       float gy1=PPAIR(p1u,p1d)*0.54+(PPAIR(p1ur,p1dl)+PPAIR(p1ul,p1dr))*0.23;
       float gx2=PPAIR(p2r,p2l)*0.54+(PPAIR(p2ur,p2dl)+PPAIR(p2dr,p2ul))*0.23;
       float gy2=PPAIR(p2u,p2d)*0.54+(PPAIR(p2ur,p2dl)+PPAIR(p2ul,p2dr))*0.23;

       vec2 slopeFine=vec2(gx1,gy1)/(2.*r1*pixel);
       vec2 slopeBroad=vec2(gx2,gy2)/(2.*r2*pixel);
       vec2 slopeMix=slopeFine*0.36+slopeBroad*0.64;
       vec3 N=normalize(vec3(-clamp(slopeMix,vec2(-3.0),vec2(3.0)),1.0));
       vec3 Nb=normalize(vec3(-clamp(slopeBroad,vec2(-2.4),vec2(2.4)),1.0));

       // Broad smooth depth Laplacian cavity Ambient Occlusion (zero silhouette darkening!)
       float lap2=PLAP(p2r,p2l)+PLAP(p2u,p2d)+PLAP(p2ur,p2dl)+PLAP(p2dr,p2ul);
       #undef PDIFF
       #undef PPAIR
       #undef PLAP
       float cavity=clamp(-lap2/(.022+r2*pixel*2.8),0.0,1.0);
       float ao=1.0-cavity*0.44;

       // Soft 6-step screen-space studio cast shadow from upper-left key light
       vec2 shDir=normalize(vec2(-0.66,0.68));
       float shStep=max(2.6,.0044/pixel);
       float softSh=0.0;
       for(int k=1;k<=6;k++){
         float fk=float(k);
         float ds=texture2D(depthMap,coord+shDir*(fk*shStep)*texel).r;
         if(ds<.9999){
           float dz=(d-ds)*span;
           float bias=fk*0.0048+0.0032;
           if(dz>bias&&dz<0.12){
             softSh=max(softSh,smoothstep(bias,bias+0.018,dz)*(1.0-fk*0.11));
           }
         }
       }
       float vis=1.0-clamp(softSh,0.0,1.0)*0.48;

       // Material classification from unlit PBR albedo (skin vs matte athletic cloth vs glossy eyes)
       vec3 albedo=pow(max(col,vec3(0.0005)),vec3(2.2));
       float luma=dot(col,vec3(0.299,0.587,0.114));
       float chroma=max(col.r,max(col.g,col.b))-min(col.r,min(col.g,col.b));
       float isCloth=smoothstep(0.25,0.15,luma)*smoothstep(0.11,0.045,chroma);
       float isEyeWhite=smoothstep(0.72,0.85,luma)*smoothstep(0.15,0.06,chroma);
       float isSkin=smoothstep(0.035,0.14,col.r-col.b)*smoothstep(0.20,0.36,col.r)*(1.0-isCloth)*(1.0-isEyeWhite);

       // Sculptural 3-Point Studio Lighting (Side-Front Warm Softbox Key + Cool Fill + Subtle Hemisphere)
       vec3 V=vec3(0.0,0.0,1.0);
       vec3 Lkey=normalize(vec3(-0.62,0.46,0.63));
       vec3 Lfill=normalize(vec3(0.74,0.14,0.65));
       float ndlKey=dot(Nb,Lkey);
       float ndlFine=max(dot(N,Lkey),0.0);
       float ndv=max(N.z,0.001);

       // Pre-integrated Skin Subsurface Scattering (rich warm red-orange terminator across cheekbones, arms, torso, legs)
       float diffStd=max(ndlKey,0.0);
       float diffWrap=clamp((ndlKey+0.34)/1.34,0.0,1.0);
       float sssTerm=exp(-pow((ndlKey-0.04)/0.32,2.0))*(0.40+0.60*vis);
       vec3 sssCol=vec3(0.95,0.30,0.16)*(0.32*isSkin*sssTerm);
       vec3 keyDiff=(mix(vec3(diffStd),vec3(diffWrap),isSkin*0.82)+sssCol)*vec3(1.16,1.08,1.00)*vis;
       vec3 fillDiff=max(dot(Nb,Lfill)*0.55+0.45,0.0)*vec3(0.22,0.27,0.36)*ao;
       vec3 hemiAmb=mix(vec3(0.065,0.068,0.090),vec3(0.145,0.142,0.165),Nb.y*0.5+0.5)*ao;

       // Warm hemoglobin tint inside skin crevices so anatomical hollows look lifelike
       vec3 aoTint=mix(vec3(ao),mix(vec3(0.50,0.22,0.17),vec3(1.0),ao),isSkin*0.72);

       // Dual-Lobe Cook-Torrance GGX Specular (organic skin oil highlight / glossy eyes / matte fabric)
       vec3 Hkey=normalize(Lkey+V);
       float ndh=max(dot(N,Hkey),0.0);
       float vdh=max(dot(V,Hkey),0.0);
       float rough1=mix(0.36,0.82,isCloth);
       rough1=mix(rough1,0.14,isEyeWhite);
       float a1=rough1*rough1;
       float d1=a1*a1/(3.14159*pow(ndh*ndh*(a1*a1-1.0)+1.0,2.0)+0.0001);
       float f0=mix(0.036,0.018,isCloth);
       f0=mix(f0,0.052,isEyeWhite);
       float fresSpec=f0+(1.0-f0)*pow(1.0-vdh,5.0);
       float spec1=d1*fresSpec*0.28*ndlFine*vis;

       // Broad secondary skin oil sheen lobe (catches nose bridge, cheekbones, collarbones, deltoids, shins)
       float a2=0.62*0.62;
       float d2=a2*a2/(3.14159*pow(ndh*ndh*(a2*a2-1.0)+1.0,2.0)+0.0001);
       float spec2=d2*0.028*isSkin*ndlFine*(0.40+0.60*vis);

       // Subtle cool fill highlight
       vec3 Hfill=normalize(Lfill+V);
       float ndhF=max(dot(N,Hfill),0.0);
       float specFill=pow(ndhF,mix(20.0,6.0,isCloth))*0.042*(1.0-isCloth*0.75)*ao;
       vec3 specCol=vec3(1.08,1.03,0.98)*(spec1+spec2)+vec3(0.72,0.82,1.0)*specFill;

       // Studio Fresnel Rim Light + Matte Athletic Fabric Microfiber Grazing Sheen
       float fres=pow(1.0-ndv,2.8);
       float rimMask=smoothstep(0.14,0.86,fres)*(0.35+0.65*max(dot(N,normalize(vec3(0.62,0.42,0.18))),0.0));
       vec3 rimCol=mix(vec3(0.46,0.52,0.64),vec3(0.58,0.44,0.36),isSkin)*rimMask*0.36*(0.45+0.55*ao);
       vec3 clothSheen=vec3(0.125,0.132,0.155)*pow(1.0-ndv,2.0)*isCloth*(0.40+0.60*vis)*ao;

       // Combine PBR HDR lighting & apply ACES Filmic Tone Mapping -> sRGB
       vec3 hdr=albedo*(keyDiff+fillDiff+hemiAmb)*aoTint+specCol+rimCol+clothSheen;
       vec3 mapped=clamp((hdr*(2.51*hdr+0.03))/(hdr*(2.43*hdr+0.59)+0.14),0.0,1.0);
       vec3 pCol=pow(mapped,vec3(1.0/2.2));
       gl_FragColor=vec4(clamp(pCol,0.0,1.0),1.);
       return;
     }
     float turn=smoothstep(.48,2.4,length(slope));
     float ridge=clamp((l+h+b+t)/(.006+r*pixel),-1.,1.);
     vec3 tint=vec3(.84,.65,.61);
     if(clay){
      vec3 N=normalize(vec3(-slope,1.));
      float relief=clamp(.71+.27*dot(N,normalize(vec3(-.42,.73,.49)))+.10*ridge,.25,1.);
      col=vec3(.93,.92,.91)*relief;
      tint=vec3(.70,.68,.66);
     }
     float edge=0.;
     for(int j=0;j<4;j++){
      vec2 off=j==0?vec2(1,0):j==1?vec2(-1,0):j==2?vec2(0,1):vec2(0,-1);
      float gap=delta(off*widthPx,d);
      edge=max(edge,smoothstep(.009,.025,gap));
     }
     float crease=smoothstep(.18,.95,-ridge);
     col*=mix(vec3(1.),tint,.22*turn+.12*crease);
     col=mix(col,vec3(1.,.95,.90),.065*max(ridge,0.));
     col=mix(col,col*vec3(.49,.35,.36),edge*.68);
     gl_FragColor=vec4(col,1.);
    }`,
  });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  quad.add(new THREE.Mesh(quadGeo, inkMat));

  const render = (clay = false, anime2d = true, photoMode = false) => {
    uniforms.clay.value = clay;
    uniforms.anime2d.value = anime2d;
    uniforms.photoMode.value = photoMode;
    const { width: w, height: h } = renderer.domElement;
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    uniforms.texel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
    uniforms.span.value = camera.far - camera.near;
    uniforms.pixel.value = (camera.top - camera.bottom) / (Math.max(1, h) * camera.zoom);
    uniforms.widthPx.value = Math.max(1, renderer.getPixelRatio());
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(quad, cam);
  };

  const dispose = () => {
    depthTexture.dispose();
    target.dispose();
    quadGeo.dispose();
    inkMat.dispose();
  };

  return { render, dispose };
}

export function createExperimentStageProps(scene: THREE.Scene) {
  const bench = new THREE.Group();
  const floor = new THREE.Group();
  scene.add(bench, floor);
  const { width: w, depth: d, z, height: h } = EXPERIMENT_SEAT;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const block = (x: number, y: number, bz: number, bw: number, bh: number, bd: number, color: number) => {
    const geo = new THREE.BoxGeometry(bw, bh, bd);
    const mat = new THREE.MeshBasicMaterial({ color });
    geometries.push(geo);
    materials.push(mat);
    const item = new THREE.Mesh(geo, mat);
    item.position.set(x, y, bz);
    bench.add(item);
  };
  block(0, h - 0.023, z, w, 0.046, d, 0xd09770);
  block(0, h - 0.06, z, w - 0.04, 0.03, d - 0.035, 0x936148);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      block(s * (w / 2 - 0.048), (h - 0.073) / 2, z + t * (d / 2 - 0.041), 0.043, h - 0.073, 0.043, 0x83543c);
    }
  }
  const points: THREE.Vector3[] = [];
  for (let i = -8; i <= 24; i++) points.push(new THREE.Vector3(-1.6, 0, i * 0.22), new THREE.Vector3(1.6, 0, i * 0.22));
  for (let i = -7; i <= 7; i++) points.push(new THREE.Vector3(i * 0.22, 0, -1.76), new THREE.Vector3(i * 0.22, 0, 5.28));
  const floorGeo = new THREE.BufferGeometry().setFromPoints(points);
  const floorMat = new THREE.LineBasicMaterial({ color: 0x777883, transparent: true, opacity: 0.48 });
  geometries.push(floorGeo);
  materials.push(floorMat);
  floor.add(new THREE.LineSegments(floorGeo, floorMat));

  return {
    setAction: (action: ExperimentAction) => {
      bench.visible = action === 'sit';
      floor.visible = action !== 'idle';
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
