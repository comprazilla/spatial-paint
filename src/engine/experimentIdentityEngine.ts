import * as THREE from 'three';
import mayaSheetUrl from '../assets/images/maya_v2_sheet1_mannequin_vertical.png';
import kiraSheetUrl from '../assets/images/short_hair_turnaround_1796506621851.jpg';
import elfSheet1Url from '../assets/images/elf_mannequin_fresh_vertical_1797301236981.jpg';
import elfSheet2Url from '../assets/images/elf_outfit_fresh_vertical_1797301239673.jpg';

export const EXPERIMENT_UNIT = 1.68 / 971;
export const EXPERIMENT_PERIOD = 1.32;
export const EXPERIMENT_STRIDE = 0.88;
export const EXPERIMENT_SEAT = { height: 0.4, z: -0.464, depth: 0.365, width: 0.53 };

export type ExperimentCharacterId = 'maya' | 'kira' | 'elf' | 'elf2';
export type ExperimentAction = 'idle' | 'walk' | 'sit';
export type ExperimentGroup = [string, number, number];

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
  referenceUrl: string;
  referenceLabel: string;
  floor: number;
  scale: number;
  whole: boolean;
  paletteClean: boolean;
  earStyle?: 'human' | 'elf';
  faceStyle?: 'maya' | 'animeElf';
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
  maxLegAdduction?: number;
  defaultCloseLegs?: number;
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
    name: 'Lyra Elfa · Folha 2 (Cabelo & Outfit)',
    study: 'Estudo 05 · Elfa Completa',
    summary: 'Cabelo bob prata em camadas, camiseta verde sálvia, bracelete marrom, shorts-saia assimétrico (saia na frente / shorts com bolsos no perfil e costas) e botas cano curto marrons.',
    pigmentUrl: '/assets/experiments/elf-outfit-pigment.bin',
    groupsUrl: '/assets/experiments/elf-outfit-groups.json',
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
    maxLegAdduction: 0.132,
    defaultCloseLegs: 1,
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
  const extra = buildExperimentExtremities(profile.skin, profile.skinWarm, profile.extremityPose);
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
  for (const [zone, a, b] of groups) {
    if (zone.startsWith('Dedo')) size.fill(0, a, b);
    if (zone.startsWith('Braços')) {
      for (let i = a; i < b; i++) {
        if (!armAngle) {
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
      for (let i = a; i < b; i++) if (rest[3 * i + 1] < 77 * EXPERIMENT_UNIT) size[i] = 0;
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
  for (const [name, start, end] of groups) {
    if (!['Rosto', 'Crânio', 'Orelhas'].includes(name)) continue;
    for (let i = start; i < end; i++) {
      const j = i * 3;
      const x = Math.abs(rest[j]) / EXPERIMENT_UNIT / 0.842;
      const v = 119 + (971 - rest[j + 1] / EXPERIMENT_UNIT) * 1.184;
      const z = rest[j + 2] / EXPERIMENT_UNIT;
      if (name === 'Orelhas') {
        size[i] = 0;
        continue;
      }
      const ink: [number, number, number] = [base[j], base[j + 1], base[j + 2]];
      if (isAnimeElf) {
        // Preserve the clean measured anime elf skin shading and exact V-jaw silhouette
        if (name === 'Crânio') {
          const blendedHead = mix3(profile.skin, skullLower, smooth((v - 262) / 28));
          base[j] = blendedHead[0];
          base[j + 1] = blendedHead[1];
          base[j + 2] = blendedHead[2];
          continue;
        }
        for (let a = Math.floor(x); a <= Math.ceil(x) && a < W; a++) {
          for (let b = Math.floor(v); b <= Math.ceil(v) && b < H; b++) {
            const w = (1 - Math.abs(x - a)) * (1 - Math.abs(v - b));
            depth[a + b * W] += w * z;
            weight[a + b * W] += w;
          }
        }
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

export function sculptExperimentFace(Z: DepthSampler, profile: ExperimentCharacterProfile) {
  const pieces: SculptedFacePatch[] = [];
  const triangles: number[] = [];
  const rgb: number[] = [];
  const neutral: FaceSculptState = { open: 0, smile: 0, gaze: 0, blink: 0 };
  const { skin, lash, lip, browDark, browLight, irisDark, irisLight, irisRim, irisReferenceBlend } = profile;
  const isAnimeElf = profile.faceStyle === 'animeElf';

  function bind(
    name: string,
    move: (u: number, t: number, s: FaceSculptState) => [number, number, number],
    u: number,
    t: number,
    color: [number, number, number]
  ): [number, number, number] {
    if (isAnimeElf) return color;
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

  const knots = isAnimeElf
    ? [13.2, 16.0, 19.6, 23.2, 26.8, 30.4, 34.0, 37.6, 41.2, 43.8, 46.0]
    : [14, 16, 19, 23, 27, 31, 35, 39, 42, 44, 46];
  const upperGuide = isAnimeElf
    ? [214.4, 211.4, 208.5, 206.7, 205.8, 205.7, 206.3, 207.4, 208.8, 209.6, 210.2]
    : [216, 214, 211, 209, 208, 208, 208.7, 210, 211.5, 213, 213.5];
  const lowerGuide = isAnimeElf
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
    const a = Math.pow(4 * t * (1 - t), isAnimeElf ? 0.56 : 0.63);
    const seam = isAnimeElf ? 214.2 - 4.4 * t + 1.9 * a : 216 - 2.5 * t + 2.25 * a;
    let i = 0;
    while (x > knots[i + 1]) i++;
    return { up: lerp(evalLid(x, lidProfile[i][0]), seam, b), lo: lerp(evalLid(x, lidProfile[i][1]), seam, b), a };
  };
  const cornea = (x: number, v: number) => Z(x, v) - 1.55 + 2.25 * bell((x - 30) / 14) * bell((v - 214) / 11);

  for (const side of [-1, 1]) {
    const eyeX = (u: number) => (isAnimeElf ? 8 + 44 * u : 9 + 42 * u);
    patch(
      'esclera',
      62,
      36,
      (_u, t) =>
        isAnimeElf
          ? mix3([226, 216, 212], [255, 253, 250], smooth(t * 2.1))
          : mix3([218, 196, 190], [255, 249, 241], smooth(t * 2)),
      (u, t) => {
        const x = (isAnimeElf ? 10 : 12) + (isAnimeElf ? 40 : 36) * u;
        const v = (isAnimeElf ? 201 : 203) + 24 * t;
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
        if (isAnimeElf) {
          // Luminous emerald anime iris from Sheet 2: deep emerald upper shadow, vivid green lower crescent, crisp pupil & highlights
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
        const cx = isAnimeElf ? 28.8 : 28.85;
        const cy = isAnimeElf ? 213.4 : 214.45;
        const rx = isAnimeElf ? 8.55 : 8.65;
        const ry = isAnimeElf ? 9.15 : 9.6;
        const x = cx + side * s.gaze * 4.5 + rx * a * (1 - 0.55 * b * b - 0.34 * Math.pow(b, 6));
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
          if (isAnimeElf) {
            const crease = upper ? 0.46 * bell((t - 0.77) / 0.026) : 0.02 * bell((t - 0.76) / 0.08);
            return mix3(skin, [142, 100, 88], f * (crease + (upper ? 0.12 : 0.04) * Math.pow(t, 6)));
          }
          const crease = upper ? 0.46 * bell((t - 0.8) / 0.044) : 0.05 * bell((t - 0.74) / 0.09);
          return mix3(skin, [166, 84, 68], f * (crease + 0.21 * Math.pow(t, 6)));
        },
        (u, t, s) => {
          const x = eyeX(u);
          const edge = height(x, s);
          const v = lerp(upper ? (isAnimeElf ? 186 : 181) : (isAnimeElf ? 229 : 232), edge, t);
          const f = curves(x, 0).a;
          const ridges = upper
            ? 1.5 * bell((t - 0.94) / 0.105) - 0.54 * bell((t - 0.79) / 0.08)
            : 1.05 * bell((t - 0.92) / 0.12);
          const z = Z(x, v) + f * (ridges + 1.35 * bell((v - 214) / 9)) + t * 0.22;
          return [side * x, v, Math.max(z, cornea(x, v) + 0.75 * smooth((t - 0.15) / 0.28))];
        }
      );
      patch(
        'borda interna',
        78,
        5,
        () => (upper ? lash : isAnimeElf ? [210, 174, 162] : [184, 111, 97]),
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
            : isAnimeElf
              ? mix3(skin, [104, 78, 72], 0.22 + 0.42 * smooth((u - 0.2) / 0.65))
              : mix3(skin, [116, 62, 56], 0.44 + 0.46 * u),
        (u, t, s) => {
          const x = eyeMinX + eyeSpanX * u;
          const a = curves(x, 0).a;
          const thick = upper ? (isAnimeElf ? 2.4 + 1.65 * u : 2.75 + 1.7 * u) : isAnimeElf ? 0.36 : 0.45;
          const v = height(x, s) + (upper ? -1 : 1) * (t - 0.17) * thick * a;
          return [side * x, v, Z(x, v) + 0.54 + (upper ? 3.1 : 2.42) * a];
        }
      );
    }
    for (const offset of [0, 2.6]) {
      patch(
        'ponta dos cílios',
        14,
        3,
        () => lash,
        (u, t, s) => {
          const base = isAnimeElf ? 42.6 : 42;
          const x = base - offset + u * ((isAnimeElf ? 4.8 : 6) - offset * 0.28);
          const v =
            curves(base - offset, s.blink).up -
            (isAnimeElf ? 0.35 : 0.54) -
            u * ((isAnimeElf ? 1.35 : 1.2) + offset * 0.45) +
            t * (isAnimeElf ? 1.85 : 2.4) * (1 - u);
          return [side * x, v, Z(x, v) + 2.55 - 0.9 * u];
        }
      );
    }
    patch(
      'sobrancelha',
      52,
      7,
      (_u, t) => mix3(browDark, browLight, t),
      (u, t, s) => {
        if (isAnimeElf) {
          // Slender, calm, gently angled anime elf eyebrow matching Sheet 1 & Sheet 2 (closer to eyes, soft warm ash-brown)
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
    if (isAnimeElf) {
      // Compact, delicate anime elf mouth at v=257.0 (Sheet 1 py=210, width +-9.4), opens & smiles cleanly in 3D
      const x = 9.4 * a * (1 + 0.16 * s.smile);
      const seam = 257.0 - 0.12 * f - 3.0 * s.smile * d * d;
      return { x, f, up: seam - f * (0.02 + 2.2 * s.open), lo: seam + f * (0.02 + 7.8 * s.open) };
    }
    const x = 14.1 * a * (1 + 0.14 * s.smile);
    const seam = 262.8 - 0.45 * bell((d - 0.4) / 0.2) - 3.7 * s.smile * d * d;
    return { x, f, up: seam - f * (0.02 + 2.65 * s.open), lo: seam + f * (0.02 + 9 * s.open) };
  }

  const mouthBoundX = isAnimeElf ? 15 : 18;
  const mouthTopV = isAnimeElf ? 245.5 : 251;
  const mouthBotV = isAnimeElf ? 272 : 280;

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
        if (!isAnimeElf || top) return skin;
        // Tiny subtle anime lower-lip cast shadow directly under center of lower lip (Sheet 1 py=216)
        const a = u * 2 - 1;
        const underLip = bell(a / 0.34) * bell((t - 0.62) / 0.1);
        return mix3(skin, [212, 174, 156], underLip * 0.38);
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
        if (isAnimeElf) {
          // Natural anime elf lips: clean skin-blended soft peach tint (NOT thick painted pink lipstick)
          const softLip = top ? mix3(skin, [224, 174, 158], 0.26 * t) : mix3(skin, [234, 186, 170], 0.24 * t);
          return mix3(skin, softLip, smooth(t * 3.2) * smooth(f * 3.5));
        }
        const color = top ? mix3([222, 132, 115], lip, t) : mix3([241, 161, 139], [205, 100, 94], Math.pow(t, 3));
        const sheen = top ? 0 : 0.55 * bell((t - 0.42) / 0.14) * bell((u - 0.46) / 0.16);
        return mix3(skin, mix3(color, [255, 232, 209], sheen), smooth(t * 4) * smooth(f * 4));
      },
      (u, t, s) => {
        const { x, f, up, lo } = lips(u, s);
        const h = isAnimeElf ? (top ? 1.7 : 2.1) : top ? 3.85 + 1.05 * bell((Math.abs(x) - 4) / 2.6) : 4.95;
        const v = (top ? up : lo) + (top ? -1 : 1) * h * (1 - t) * f;
        return [
          x,
          v,
          Z(x, v) + (isAnimeElf ? 0.24 : 0.38) + f * (t * 0.3 + (isAnimeElf ? 0.45 : top ? 0.74 : 1.07) * 4 * t * (1 - t)),
        ];
      }
    );
    patch(
      'retorno dos lábios',
      84,
      6,
      (_u, t) => mix3(isAnimeElf ? [216, 162, 148] : lip, [85, 38, 43], t),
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
      if (isAnimeElf) {
        // Crisp slender anime mouth line with gentle center softening (matching Sheet 1 & Sheet 2)
        const a = Math.abs(2 * u - 1);
        const centerSoft = 0.25 * bell(a / 0.22);
        const edgeFade = smooth((1 - a) / 0.14);
        const ink = mix3([104, 74, 68], [148, 108, 98], t * 0.5 + centerSoft);
        return mix3(skin, ink, edgeFade * (0.92 - centerSoft));
      }
      return mix3([166, 95, 75], [226, 156, 126], t);
    },
    (u, t, s) => {
      const { x, up, f } = lips(u, s);
      const thick = isAnimeElf ? (s.open > 0.08 ? 0.14 : 0.46) : 0.78;
      const v = up + (thick * t - thick * 0.48) * Math.pow(f, 0.38);
      return [x, v, Z(x, v) + (isAnimeElf ? 0.62 : 0.86) + f * 0.22];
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
    const coords: [number, number, number][] = earSamples.map(([x, y, z]) => [
      (side * x) / 0.842,
      119 + (y - 121) * 1.184,
      z,
    ]);
    patch(
      'orelha',
      earN,
      earM,
      (u, t) => mix3(skin, [158, 78, 64], Math.max(0, earAt(u, t)[3])),
      (u, t) => coords[Math.round(u * earN) * (earM + 1) + Math.round(t * earM)]
    );
  }

  const xyz = new Float32Array(count * 3);
  const colors = new Uint8Array(rgb.map(Math.round));
  const mesh = createPigmentMesh(xyz, colors, triangles);
  const { geometry } = mesh;

  function update(s: FaceSculptState, head: THREE.Matrix4) {
    const e = head.elements;
    for (const { start, n, m, move } of pieces) {
      let idx = start * 3;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const [x, v, z] = move(i / n, j / m, s);
          const a = x * 0.842 * EXPERIMENT_UNIT;
          const b = (971 - (v - 119) / 1.184) * EXPERIMENT_UNIT;
          const c = z * EXPERIMENT_UNIT;
          for (let k = 0; k < 3; k++) xyz[idx++] = e[k] * a + e[k + 4] * b + e[k + 8] * c + e[k + 12];
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
  }

  return { mesh, xyz, colors, update, pieces, dynamic: true };
}

export interface MotionSample {
  drop: number;
  back: number;
  lean: number;
  travel: number;
  reach: number;
  swing: number;
  feet: [[number, number, number], [number, number, number]];
  sit: number;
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
  sit: 0,
});

export function sampleExperimentAction(
  action: ExperimentAction,
  time: number,
  armGuide: ExperimentArmGuide = DEFAULT_ARM_GUIDE
): MotionSample {
  const toe = armGuide.toe ?? 90;
  const tau = 2 * Math.PI;
  const s = neutralMotion();
  if (action === 'walk') {
    const phase = time / EXPERIMENT_PERIOD;
    s.travel = phase * EXPERIMENT_STRIDE;
    s.drop = 0.008 + 0.037 * (0.5 + 0.5 * Math.cos(2 * tau * phase));
    s.lean = 0.055;
    s.swing = 0.28 * Math.cos(tau * phase);
    for (let i = 0; i < 2; i++) {
      const p = (phase + i * 0.5) % 1;
      const stance = 0.57;
      const half = (stance * EXPERIMENT_STRIDE) / 2;
      const roll = 0.25 * smooth((p - 0.43) / 0.14) * (1 - smooth((p - stance) / 0.23));
      const ankleY = 62 * EXPERIMENT_UNIT * (Math.cos(roll) - 1) + toe * EXPERIMENT_UNIT * Math.sin(roll);
      const ankleZ = 62 * EXPERIMENT_UNIT * Math.sin(roll) + toe * EXPERIMENT_UNIT * (1 - Math.cos(roll));
      if (p <= stance) {
        s.feet[i] = [half - p * EXPERIMENT_STRIDE + ankleZ, ankleY, roll];
      } else {
        const t = (p - stance) / (1 - stance);
        s.feet[i] = [
          -half + EXPERIMENT_STRIDE * (smooth(t) - t * (1 - stance)) + ankleZ,
          0.063 * Math.pow(Math.sin(Math.PI * t), 2) + ankleY,
          roll,
        ];
      }
    }
  } else if (action === 'sit') {
    const p = Math.min(1, Math.max(0, time / 2));
    const a = smooth(p);
    s.sit = a;
    s.drop = 0.394 * a;
    s.back = 0.396 * a;
    s.lean = 0.43 * Math.sin(Math.PI * a) + 0.075 * a;
    s.reach = 0.52 * Math.sin(Math.PI * a) + 0.238 * a;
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
  closeLegs?: number;
}

export function createExperimentMotion(
  rest: Float32Array,
  groups: ExperimentGroup[],
  armGuide: ExperimentArmGuide = DEFAULT_ARM_GUIDE,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0
) {
  const { shoulder, elbow: elbowRest, wrist: wristRest } = armGuide;
  const hipGuide = legGuide?.hip ?? [49, 578, -4];
  const kneeGuide = legGuide?.knee ?? [40.5, 804, -2];
  const ankleGuide = legGuide?.ankle ?? [42, 1028, -15];
  const legSpreadDx = ankleGuide[0] - hipGuide[0];
  const legRestDy = ankleGuide[1] - hipGuide[1];
  const bones: THREE.Bone[] = [];
  const origin: THREE.Vector3[] = [];

  function add(name: string, parent: number, x: number, y: number, z: number) {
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
  }

  add('Pelve', -1, 0, 578, -4);
  add('Tronco', 0, 0, 514, -2);
  add('Pescoço', 1, 0, 282, 0);
  add('Cabeça', 2, 0, 252, 2);
  for (const side of [1, -1]) {
    add(`Ombro${side}`, 1, shoulder[0] * side, shoulder[1], shoulder[2]);
    add(`Cotovelo${side}`, bones.length - 1, elbowRest[0] * side, elbowRest[1], elbowRest[2]);
    add(`Pulso${side}`, bones.length - 1, wristRest[0] * side, wristRest[1], wristRest[2]);
  }
  for (const side of [1, -1]) {
    add(`Quadril${side}`, 0, hipGuide[0] * side, hipGuide[1], hipGuide[2]);
    add(`Joelho${side}`, bones.length - 1, kneeGuide[0] * side, kneeGuide[1], kneeGuide[2]);
    add(`Tornozelo${side}`, bones.length - 1, ankleGuide[0] * side, ankleGuide[1], ankleGuide[2]);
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

  const forearmDy = Math.max(1, wristRest[1] - elbowRest[1]);
  const forearmDx = (wristRest[0] - elbowRest[0]) / forearmDy;
  const forearmDz = (wristRest[2] - elbowRest[2]) / forearmDy;
  const forearmNorm = Math.hypot(1, forearmDx, forearmDz);

  const skirtSit: number[] = [];
  const skirtSitW: number[] = [];

  for (const [zone, start, end] of groups) {
    const arm =
      zone.startsWith('Braços') ||
      zone.startsWith('Dedo') ||
      zone === 'Roupa · Camiseta · mangas' ||
      zone === 'Roupa · Bracelete';
    const isHead = ['Rosto', 'Crânio', 'Orelhas', 'Cabelo'].includes(zone);
    const isSkirt = zone === 'Roupa · Saia' || zone.startsWith('Saia');
    for (let i = start; i < end; i++) {
      const x = rest[3 * i] / EXPERIMENT_UNIT;
      const y = 1092 - rest[3 * i + 1] / EXPERIMENT_UNIT;
      if (isHead) link(i, 3);
      else if (isSkirt) {
        const j = x > 0 ? 10 : 13;
        const hipBlend = smooth((Math.abs(x) - 16) / 46) * smooth((y - 540) / 112) * 0.56;
        link(i, 0, j, hipBlend);
        const sitW = smooth((y - 526) / 86) * 0.94;
        if (sitW > 0.001) {
          skirtSit.push(i);
          skirtSitW.push(sitW);
        }
      } else if (arm) {
        const j = x > 0 ? 4 : 7;
        if (y < shoulder[1] + 30) link(i, 1, j, smooth((y - shoulder[1] + 26) / 53));
        else if (y < elbowRest[1] + 27) link(i, j, j + 1, smooth((y - elbowRest[1] + 23) / 46));
        else {
          const along =
            (y - wristRest[1] + forearmDx * (Math.abs(x) - wristRest[0]) + forearmDz * (rest[i * 3 + 2] / EXPERIMENT_UNIT - wristRest[2])) /
            forearmNorm;
          link(i, j + 1, j + 2, smooth((along + 98) / 98));
        }
      } else if (y < 305) link(i, 1, 2, smooth((305 - y) / 42));
      else if (y < 550) link(i, 1, 0, smooth((y - 485) / 65));
      else {
        const j = x > 0 ? 10 : 13;
        if (y < 761) {
          const inner = smooth((21 - Math.abs(x)) / 19);
          link(i, 0, j, smooth((y - 550 - inner * 38) / 95));
        } else if (y < 950) link(i, j, j + 1, smooth((y - 761) / 83));
        else link(i, j + 1, j + 2, smooth((y - 998) / 54));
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
  const q = new THREE.Quaternion();
  const unitScale = new THREE.Vector3(1, 1, 1);
  const axis = [1, -1].map((side) => new THREE.Vector3(armGuide.axis[0] * side, -1, armGuide.axis[1]).normalize());
  const wristAngle = new THREE.Quaternion();
  const wristEuler = new THREE.Euler();
  const back = new THREE.Matrix4();
  const localCenter = new THREE.Vector3();
  const rotatedCenter = new THREE.Vector3();
  const shift = new THREE.Vector3();

  function pose(state: ExperimentRigPoseState, local: Float32Array, out: Float32Array, s: MotionSample = neutralMotion()) {
    const adduct = maxLegAdduction > 0 ? THREE.MathUtils.clamp(state.closeLegs ?? 0, 0, 1) * maxLegAdduction : 0;
    const effLegDy = adduct > 0 ? legSpreadDx * Math.sin(adduct) + legRestDy * Math.cos(adduct) : legRestDy;
    const legLift = adduct > 0 ? (effLegDy - legRestDy) * EXPERIMENT_UNIT : 0;
    const legScale = adduct > 0 ? legRestDy / effLegDy : 1;

    bones[0].position.copy(origin[0]);
    bones[0].position.y += legLift - s.drop;
    bones[0].position.z += s.travel - s.back;
    bones[1].rotation.x = s.lean;
    bones[2].rotation.set(-s.lean * 0.5, state.head * 0.32, 0);
    bones[3].rotation.y = state.head * 0.68;
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const j = 4 + 3 * i;
      const k = 10 + 3 * i;
      bones[j].rotation.set(
        s.swing * side - s.reach - armGuide.reach * s.sit + s.lean * 0.32,
        -side * 0.09 * s.sit,
        side * (state.raise - armGuide.inward * s.sit),
        'YXZ'
      );
      bones[j + 1].rotation.set(
        -state.bend - 0.24 * Math.abs(s.swing) - armGuide.flex * s.sit,
        -side * armGuide.twist * s.sit,
        0,
        'YXZ'
      );
      bones[j + 2].rotation.set(-armGuide.hand * s.sit, 0, side * state.bend * 0.16);
      if (s.sit) bones[j + 2].rotateOnAxis(axis[i], side * 3.1 * s.sit);
      const [dz, lift, pitch] = s.feet[i];
      const [upper, lower] = solveLegIK((hipY + legLift - s.drop - footY - lift) * legScale, footZ + dz - hipZ + s.back);
      if (adduct > 0) {
        bones[k].rotation.set(upper, 0, -side * adduct, 'XYZ');
        bones[k + 1].rotation.set(lower - upper, 0, 0, 'XYZ');
        bones[k + 2].rotation.set(pitch - lower, 0, side * adduct, 'ZYX');
      } else {
        bones[k].rotation.set(upper, 0, 0, 'XYZ');
        bones[k + 1].rotation.set(lower - upper, 0, 0, 'XYZ');
        bones[k + 2].rotation.set(pitch - lower, 0, 0, 'XYZ');
      }
    }
    bones[0].updateMatrixWorld(true);
    for (let i = 0; i < bones.length; i++) matrices[i].multiplyMatrices(bones[i].matrixWorld, skeleton.boneInverses[i]);
    if (s.sit) {
      for (const [side, wrist] of [
        [0, 6],
        [1, 9],
      ] as const) {
        const sign = side ? -1 : 1;
        const center = origin[wrist];
        back.makeTranslation(-center.x, -center.y, -center.z);
        for (let k = 0; k <= 128; k++) {
          const t = k / 128;
          q.setFromAxisAngle(axis[side], sign * 3.1 * s.sit * t);
          const flex = smooth((t - 0.58) / 0.42);
          wristEuler.set(-armGuide.hand * s.sit * flex, 0, sign * state.bend * 0.16 * flex);
          wristAngle.setFromEuler(wristEuler);
          q.premultiply(wristAngle);
          const m = twist[side][k].compose(center, q, unitScale).multiply(back);
          const v = 0.5 - Math.sin(Math.asin(1 - 2 * t) / 3);
          localCenter
            .set(
              sign * (wristRest[0] - armGuide.rollCenter[0] * (1 - v)),
              1092 - wristRest[1] + 98 * (1 - v),
              wristRest[2] - (1 - v) * armGuide.rollCenter[1] - 2 * Math.sin(Math.PI * v)
            )
            .multiplyScalar(EXPERIMENT_UNIT);
          rotatedCenter.copy(localCenter).applyMatrix4(m);
          shift.copy(localCenter).sub(rotatedCenter);
          m.elements[12] += shift.x;
          m.elements[13] += shift.y;
          m.elements[14] += shift.z;
          m.premultiply(matrices[wrist - 1]);
        }
      }
    }
    for (let i = 0, j = 0; i < count; i++, j += 3) {
      let a = transforms[from[i]];
      let b = transforms[to[i]];
      const w = weight[i];
      if (s.sit && a !== b && (to[i] === 6 || to[i] === 9)) {
        a = b = twist[to[i] === 6 ? 0 : 1][Math.round(w * 128)].elements;
      }
      const x = local[j];
      const y = local[j + 1];
      const z = local[j + 2];
      for (let k = 0; k < 3; k++) {
        const val = x * a[k] + y * a[k + 4] + z * a[k + 8] + a[k + 12];
        out[j + k] = a === b ? val : val + w * (x * b[k] + y * b[k + 4] + z * b[k + 8] + b[k + 12] - val);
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
    if (s.sit > 0.2) rollCorrection(out, s.sit);
    if (s.sit > 0.75) support(out, smooth((s.sit - 0.75) / 0.25));
  }

  return { bones, skeleton, pose, head: matrices[3] };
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
    uniform sampler2D paint,depthMap;
    uniform vec2 texel;
    uniform float span,pixel,widthPx;
    float delta(vec2 p,float d){return (texture2D(depthMap,coord+p*texel).r-d)*span;}
    void main(){
     vec3 col=texture2D(paint,coord).rgb;
     float d=texture2D(depthMap,coord).r;
     if(d>=.9999)col=vec3(.1333,.1333,.17255);
     else{
      float r=max(3.,.0045/pixel);
      float l=delta(vec2(-r,0),d),h=delta(vec2(r,0),d);
      float b=delta(vec2(0,-r),d),t=delta(vec2(0,r),d);
      vec2 slope=vec2(h-l,t-b)/(2.*r*pixel);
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
     }
     gl_FragColor=vec4(col,1.);
    }`,
  });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  quad.add(new THREE.Mesh(quadGeo, inkMat));

  const render = (clay = false) => {
    uniforms.clay.value = clay;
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
