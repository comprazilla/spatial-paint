import * as THREE from 'three';
import {
  EXPERIMENT_UNIT,
  type ExperimentArmGuide,
  type ExperimentLegGuide,
  type ExperimentRigPoseState,
  type MotionSample,
  createExperimentMotion,
  createPigmentMesh,
} from './experimentIdentityEngine';

export type MaleWardrobeV2Slot = 'shirt' | 'blazer' | 'skort' | 'boots';

export interface MaleV2MeshPieceData {
  slot: MaleWardrobeV2Slot;
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundMaleWardrobeV2Piece {
  slot: MaleWardrobeV2Slot;
  zone: string;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  pose: (state: ExperimentRigPoseState, movement: MotionSample) => void;
  dispose: () => void;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
const ridge = (x: number) => Math.exp(-x * x);
const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] => [
  Math.round(clamp(mix(a[0], b[0], t), 0, 255)),
  Math.round(clamp(mix(a[1], b[1], t), 0, 255)),
  Math.round(clamp(mix(a[2], b[2], t), 0, 255)),
];

const MALE_FLOOR = 1092;

// Palettes sampled directly from male_outfit_sheet2_1797348074613.jpg
const TEE_BASE: [number, number, number] = [244, 245, 249];
const TEE_HIGH: [number, number, number] = [254, 254, 255];
const TEE_SHADE: [number, number, number] = [205, 211, 222];
const TEE_TRIM: [number, number, number] = [172, 178, 192];

const BLAZER_BASE: [number, number, number] = [48, 63, 91];
const BLAZER_HIGH: [number, number, number] = [68, 87, 121];
const BLAZER_SHADE: [number, number, number] = [29, 40, 61];
const BLAZER_LINE: [number, number, number] = [19, 25, 39];
const BLAZER_INNER: [number, number, number] = [32, 42, 62];
const BUTTON_DARK: [number, number, number] = [24, 29, 40];

const CHINO_BASE: [number, number, number] = [198, 176, 140];
const CHINO_HIGH: [number, number, number] = [219, 198, 162];
const CHINO_SHADE: [number, number, number] = [148, 128, 98];
const CHINO_LINE: [number, number, number] = [94, 80, 60];
const CHINO_INNER: [number, number, number] = [82, 70, 54];

const BELT_BASE: [number, number, number] = [78, 52, 42];
const BELT_HIGH: [number, number, number] = [108, 76, 61];
const BELT_DARK: [number, number, number] = [44, 28, 22];
const BUCKLE_BASE: [number, number, number] = [164, 170, 180];
const BUCKLE_HIGH: [number, number, number] = [214, 219, 228];
const BUCKLE_DARK: [number, number, number] = [88, 94, 104];

const SHOE_BASE: [number, number, number] = [78, 52, 40];
const SHOE_HIGH: [number, number, number] = [110, 78, 62];
const SHOE_SHADE: [number, number, number] = [46, 30, 23];
const SHOE_LINING: [number, number, number] = [38, 26, 20];
const SHOE_LACE: [number, number, number] = [32, 20, 15];
const SOLE_WHITE: [number, number, number] = [241, 239, 234];
const SOLE_SHADE: [number, number, number] = [204, 200, 193];
const SOLE_TREAD: [number, number, number] = [58, 52, 48];

function curve2D(points: Array<[number, number]>, t: number, closed = false): [number, number] {
  const n = points.length;
  const u = clamp(t, 0, 1) * (closed ? n : n - 1);
  const k = Math.floor(u);
  const s = u - k;
  const at = (i: number) => points[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  const a = at(k - 1);
  const b = at(k);
  const c = at(k + 1);
  const d = at(k + 2);
  return [
    b[0] + 0.5 * s * (c[0] - a[0] + s * (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0] + s * (3 * (b[0] - c[0]) + d[0] - a[0]))),
    b[1] + 0.5 * s * (c[1] - a[1] + s * (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1] + s * (3 * (b[1] - c[1]) + d[1] - a[1]))),
  ];
}

function sampleSection(
  table: Array<[number, Array<[number, number]>]>,
  y: number
): Array<[number, number]> {
  if (y <= table[0][0]) return table[0][1];
  if (y >= table[table.length - 1][0]) return table[table.length - 1][1];
  let j = 1;
  while (j < table.length - 1 && table[j][0] < y) j++;
  const [y0, r0] = table[j - 1];
  const [y1, r1] = table[j];
  const k = (y - y0) / Math.max(0.0001, y1 - y0);
  return r0.map((p, i) => [mix(p[0], r1[i][0], k), mix(p[1], r1[i][1], k)]);
}

function evalScalarCurve(keys: Array<[number, number]>, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
  let j = 1;
  while (j < keys.length - 1 && keys[j][0] < t) j++;
  const [t0, v0] = keys[j - 1];
  const [t1, v1] = keys[j];
  return mix(v0, v1, smooth((t - t0) / Math.max(0.0001, t1 - t0)));
}

function toMeters(xyz: number[]): Float32Array {
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? MALE_FLOOR - v : v));
}

function buildPanels(
  slot: MaleWardrobeV2Slot,
  zone: string,
  n: number,
  rows: number[],
  sides: number[],
  closedLoop: boolean,
  pointFn: (t: number, v: number, sign: number) => [number, number, number, [number, number, number]],
  weldEnds = true
): MaleV2MeshPieceData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const welded = new Map<string, number>();

  for (const sign of sides) {
    let prior: number[] | null = null;
    for (const v of rows) {
      const curr: number[] = [];
      for (let i = 0; i <= n; i++) {
        const [x, y, z, c] = pointFn(i / n, v, sign);
        let key: string | null = null;
        if (weldEnds && (i === 0 || i === n)) {
          key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
        }
        let k = key !== null ? welded.get(key) : undefined;
        if (k === undefined) {
          k = xyz.length / 3;
          xyz.push(x, y, z);
          rgb.push(c[0], c[1], c[2]);
          if (key !== null) welded.set(key, k);
        }
        curr.push(k);
        if (prior && i > 0) {
          const a = prior[i - 1];
          const b = prior[i];
          const d = curr[i - 1];
          if (sign > 0) indices.push(a, b, k, a, k, d);
          else indices.push(a, k, b, a, d, k);
        }
      }
      if (closedLoop && prior) {
        const a = prior[n];
        const b = prior[0];
        const d = curr[n];
        const k = curr[0];
        if (sign > 0) indices.push(a, b, k, a, k, d);
        else indices.push(a, k, b, a, d, k);
      }
      prior = curr;
    }
  }

  return {
    slot,
    zone,
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

// ============================================================================
// 1. WHITE CREW-NECK T-SHIRT + SLEEVE CUFF TRIM (`slot: 'shirt'`)
//    Hugs refined male torso cleanly (+4..+6px) inside open navy blazer,
//    tucked neatly into khaki trousers at gy=544, with white cuffs at wrists!
// ============================================================================
const TEE_RAILS: Array<[number, Array<[number, number]>]> = [
  [250, [[0, 23], [15, 22], [30, 21], [46, 18], [53, -10], [41, -34], [27, -45], [14, -49], [0, -51]]],
  [268, [[0, 29], [20, 28], [41, 27], [63, 23], [74, -12], [60, -37], [41, -48], [22, -53], [0, -55]]],
  [294, [[0, 44], [26, 44], [52, 38], [77, 25], [91, -13], [79, -41], [59, -55], [32, -61], [0, -63]]],
  [324, [[0, 54], [27, 54], [51, 43], [73, 19], [87, -12], [77, -38], [59, -53], [33, -59], [0, -61]]],
  [358, [[0, 53], [26, 53], [49, 43], [69, 19], [82,  -8], [72, -32], [57, -48], [32, -55], [0, -57]]],
  [396, [[0, 48], [24, 48], [46, 39], [65, 17], [77,  -5], [68, -26], [55, -40], [31, -46], [0, -48]]],
  [442, [[0, 44], [23, 44], [45, 36], [63, 16], [74,  -4], [66, -24], [54, -37], [30, -42], [0, -43]]],
  [488, [[0, 45], [24, 45], [47, 37], [66, 17], [78,  -4], [70, -25], [57, -39], [32, -44], [0, -46]]],
  [532, [[0, 48], [25, 47], [49, 39], [70, 19], [82,  -6], [72, -32], [59, -46], [33, -50], [0, -52]]],
  [548, [[0, 48], [25, 47], [48, 39], [69, 19], [81,  -6], [70, -32], [57, -45], [32, -49], [0, -50]]],
];

// Crew-neck curve: rounded high crew collar around collarbone (gy=286 front -> 256 back)
const TEE_TOP_CURVE: Array<[number, number]> = [
  [0.00, 286],
  [0.10, 285],
  [0.18, 282],
  [0.25, 268], // shoulder line
  [0.34, 270], // armhole saddle meeting short sleeve
  [0.43, 332],
  [0.50, 356], // underarm
  [0.57, 332],
  [0.66, 270],
  [0.75, 267],
  [0.86, 261],
  [1.00, 259],
];

// Refined male arm centerline & 8-pt contour (from generate-male-pigment.mjs)
const MALE_ARM_SECTIONS: Array<[number, Array<[number, number]>]> = [
  [274, [[68, 3], [74, 11], [84, 13], [92, 9], [96, -3], [90, -13], [82, -16], [72, -12]]],
  [288, [[72, 3], [80, 15], [93, 19], [104, 12], [111, -4], [102, -20], [90, -23], [78, -16]]],
  [308, [[73, 2], [82, 17], [95, 21], [110, 14], [119, -4], [110, -24], [95, -27], [80, -18]]],
  [328, [[77, 1], [87, 16], [99, 20], [113, 13], [122, -4], [113, -24], [99, -27], [84, -18]]],
  [346, [[84, 0], [92, 13], [102, 16], [114, 10], [121, -4], [114, -21], [103, -24], [90, -16]]],
  [366, [[87, 0], [95, 14], [108, 18], [121, 11], [129, -4], [121, -22], [108, -26], [93, -17]]],
  [386, [[91, 0], [100, 15], [113, 19], [127, 12], [135, -4], [126, -23], [113, -27], [98, -17]]],
  [408, [[99, 0], [107, 13], [119, 16], [131, 9], [138, -4], [130, -21], [119, -24], [106, -15]]],
  [426, [[106, -1], [113, 10], [123, 13], [133, 7], [140, -4], [133, -18], [123, -20], [112, -13]]],
  [444, [[111, -1], [119, 10], [128, 13], [138, 6], [145, -4], [138, -19], [128, -22], [118, -14]]],
  [462, [[113, 0], [121, 12], [132, 16], [144, 9], [152, -3], [144, -19], [132, -22], [119, -14]]],
  [480, [[115, 1], [124, 14], [136, 18], [149, 10], [157, -2], [148, -19], [136, -22], [122, -13]]],
  [504, [[124, 2], [131, 13], [141, 16], [151, 9], [158, -1], [150, -16], [141, -18], [129, -11]]],
  [530, [[132, 2], [138, 12], [146, 14], [155, 8], [161, 0], [154, -12], [146, -13], [136, -8]]],
  [556, [[139, 3], [145, 11], [152, 13], [160, 8], [167, 0], [159, -8], [151, -9], [142, -5]]],
];

function sampleArmSection(y: number, inflX: number, inflZ: number, t: number): [number, number] {
  const pts = sampleSection(MALE_ARM_SECTIONS, y);
  let cx = 0;
  let cz = 0;
  for (const [px, pz] of pts) {
    cx += px;
    cz += pz;
  }
  cx /= pts.length;
  cz /= pts.length;
  const [bx, bz] = curve2D(pts, t, true);
  const dx = bx - cx;
  const dz = bz - cz;
  const dLen = Math.hypot(dx, dz) || 1;
  return [bx + (dx / dLen) * inflX, bz + (dz / dLen) * inflZ];
}

function buildCrewNeckTee(): MaleV2MeshPieceData[] {
  const rows = Array.from({ length: 68 }, (_, i) => i / 67);
  const body = buildPanels('shirt', 'Tronco', 84, rows, [1, -1], false, (t, v, sign) => {
    const upper = evalScalarCurve(TEE_TOP_CURVE, t);
    const lower = 548;
    const y = mix(upper, lower, v);

    const pts = sampleSection(TEE_RAILS, y);
    const [x0, z0] = curve2D(pts, t, false);
    const front = 1 - smooth((t - 0.36) / 0.38);

    // Subtle chest fold & tucked-waist creases matching male_outfit_sheet2_1797348074613.jpg
    const chestFold = front * ridge((y - (378 - 0.14 * x0)) / 5.5) * smooth((36 - x0) / 24) * 0.65;
    const tuckFold = front * ridge((y - (505 - 0.28 * x0)) / 8.0) * smooth((x0 - 8) / 26) * smooth((536 - y) / 14);
    const collarRib = ridge((y - upper - 2.4) / 2.0);
    const push = chestFold * 0.45 + tuckFold * 0.75 + collarRib * 0.85;
    const len = Math.hypot(x0, z0) || 1;
    const x = Math.max(0, x0 + (x0 / len) * push);
    const z = z0 + (z0 / len) * push;

    const chestLit = front * ridge((y - 344) / 40) * smooth((58 - x0) / 36) * 0.45;
    const pecShade = front * ridge((y - 380) / 4.2) * smooth((34 - x0) / 18) * 0.44;
    const foldShade = tuckFold * 0.48 + (1 - front) * 0.22;
    const trim = collarRib * 0.75;

    let col = mix3(TEE_BASE, TEE_HIGH, chestLit);
    col = mix3(col, TEE_SHADE, clamp(pecShade + foldShade));
    col = mix3(col, TEE_TRIM, trim);
    return [sign * x, y, z, col];
  });

  // Shoulder seam bridge closing top of crew-neck shoulder strap into armhole
  const capRows = Array.from({ length: 14 }, (_, i) => i / 13);
  const shoulderCap = buildPanels('shirt', 'Tronco', 18, capRows, [1, -1], false, (u, v, sign) => {
    const tFront = mix(0.18, 0.36, u);
    const tBack = mix(0.82, 0.64, u);
    const yFront = evalScalarCurve(TEE_TOP_CURVE, tFront);
    const yBack = evalScalarCurve(TEE_TOP_CURVE, tBack);
    const [fx, fz] = curve2D(sampleSection(TEE_RAILS, yFront), tFront, false);
    const [bx, bz] = curve2D(sampleSection(TEE_RAILS, yBack), tBack, false);
    const arch = Math.sin(Math.PI * v);
    const x = mix(fx, bx, v) + smooth((u - 0.65) / 0.35) * 3.5;
    const z = mix(fz, bz, v);
    const y = mix(yFront, yBack, v) - arch * 1.4;
    const rib = ridge(u / 0.16) * 0.65;
    let col = mix3(TEE_BASE, TEE_HIGH, arch * 0.42);
    col = mix3(col, TEE_TRIM, rib);
    return [sign * x, y, z, col];
  });

  // Short inner t-shirt sleeves (gy = 276..358, tapered top bevel stays cleanly inside navy blazer sleeves!)
  const shortSleeveRows = Array.from({ length: 18 }, (_, i) => mix(276, 358, i / 17));
  const shortSleeves = buildPanels('shirt', 'Braços', 36, shortSleeveRows, [1, -1], true, (t, y, sign) => {
    const topBevel = smooth((y - 276) / 10);
    const hemFlare = smooth((y - 342) / 16) * 0.8;
    const infl = 1.2 + (2.4 + hemFlare) * topBevel;
    const [x, z] = sampleArmSection(y, infl, infl, t);
    const hemShade = ridge((y - 356.5) / 1.8) * 0.55;
    let col = mix3(TEE_BASE, TEE_HIGH, smooth((z + 8) / 18) * 0.38);
    col = mix3(col, TEE_SHADE, (1 - smooth((z + 8) / 18)) * 0.25);
    col = mix3(col, TEE_TRIM, hemShade);
    return [sign * x, y, z, col];
  });

  // Crisp white shirt cuff rings peeking out at wrist (gy = 543..554)
  const cuffRows = Array.from({ length: 10 }, (_, i) => mix(543, 554, i / 9));
  const wristCuffs = buildPanels('shirt', 'Braços', 32, cuffRows, [1, -1], true, (t, y, sign) => {
    const [x, z] = sampleArmSection(y, 2.2, 2.2, t);
    const hemShade = ridge((y - 553.5) / 1.5) * 0.55;
    let col = mix3(TEE_BASE, TEE_HIGH, smooth((z + 6) / 16) * 0.35);
    col = mix3(col, TEE_TRIM, hemShade);
    return [sign * x, y, z, col];
  });

  return [body, shoulderCap, shortSleeves, wristCuffs];
}

// ============================================================================
// 2. TAILORED NAVY BLUE OPEN BLAZER (`slot: 'blazer'`)
//    Structured shoulders, notched lapels, open front revealing tee & belt,
//    2 left-side buttons, chest welt pocket, hip flap pockets, 3-button cuffs!
// ============================================================================
const BLAZER_RAILS: Array<[number, Array<[number, number]>]> = [
  [248, [[19, 31], [41, 27], [64, 14], [74, -12], [60, -39], [37, -53], [0, -57]]],
  [272, [[19, 44], [46, 42], [75, 25], [94, -13], [78, -48], [49, -62], [0, -66]]],
  [298, [[18, 52], [49, 51], [82, 30], [103, -15], [90, -55], [55, -70], [0, -75]]],
  [330, [[16, 63], [48, 63], [82, 39], [102, -12], [90, -56], [55, -71], [0, -76]]],
  [364, [[14, 64], [45, 63], [78, 38], [97,  -8], [86, -51], [52, -65], [0, -70]]],
  [404, [[13, 60], [42, 57], [74, 34], [91,  -5], [80, -44], [48, -56], [0, -61]]],
  [448, [[13, 57], [41, 54], [72, 32], [89,  -4], [78, -40], [47, -51], [0, -55]]],
  [496, [[14, 59], [44, 57], [77, 34], [96,  -5], [84, -44], [51, -56], [0, -60]]],
  [548, [[16, 64], [48, 63], [84, 41], [106, -7], [92, -56], [56, -68], [0, -72]]],
  [596, [[20, 66], [52, 65], [88, 44], [110, -8], [95, -61], [58, -72], [0, -76]]],
  [618, [[24, 65], [54, 64], [89, 44], [111, -8], [96, -61], [59, -71], [0, -75]]],
];

const BLAZER_TOP_CURVE: Array<[number, number]> = [
  [0.00, 398], // center-front button stance opening start (V below chest)
  [0.015, 304],
  [0.035, 266],
  [0.07, 249], // collar/trapezius peak (seals cleanly behind entire lapel, notch & gorge!)
  [0.24, 249],
  [0.36, 258], // structured shoulder cap seam
  [0.46, 274],
  [0.56, 276],
  [0.70, 263],
  [0.85, 251],
  [1.00, 248], // high back collar
];

function buildNavyBlazer(): MaleV2MeshPieceData[] {
  // Part A: Tailored Jacket Torso Body (with open front, turned-in front/hem lining, pockets & buttons)
  const vSteps = [
    ...Array.from({ length: 68 }, (_, i) => i / 67),
    1.03,
    1.07,
    1.12,
  ];
  const body = buildPanels('blazer', 'Tronco', 84, vSteps, [1, -1], false, (t, vRaw, sign) => {
    const upper = evalScalarCurve(BLAZER_TOP_CURVE, t);
    // Clean tailored jacket bottom hem with soft front cutaway curve
    const lower = 616 - (1 - smooth(t / 0.14)) * 7;
    const isLip = vRaw > 1;
    const lipT = isLip ? clamp((vRaw - 1) / 0.12) : 0;
    const v = Math.min(1, vRaw);

    const yBase = mix(upper, lower, v);
    const y = isLip ? lower - lipT * 10 : yBase;

    const pts = sampleSection(BLAZER_RAILS, y);
    const [x0, z0] = curve2D(pts, t, false);
    const front = 1 - smooth((t - 0.36) / 0.42);
    const side = smooth((t - 0.15) / 0.32) * (1 - smooth((t - 0.55) / 0.35));

    // Tailored wool structure + hip pocket flap relief + center-back vent crease
    let pocketRelief = 0;
    let pocketLine = 0;
    if (!isLip && y >= 508 && y <= 534 && x0 >= 38 && x0 <= 78 && z0 > 12) {
      const topFlap = ridge((y - 510) / 1.7);
      const botFlap = ridge((y - 526) / 1.8);
      const flapMask = smooth((y - 509) / 3) * (1 - smooth((y - 527) / 3));
      const xMask = smooth((x0 - 38) / 4) * (1 - smooth((x0 - 74) / 4));
      pocketRelief = flapMask * xMask * 1.6;
      pocketLine = (topFlap + botFlap * 1.2) * xMask * 0.88;
    }

    // Chest welt pocket on character's left (+sign, viewer's right!)
    let weltLine = 0;
    if (!isLip && sign > 0 && y >= 350 && y <= 368 && x0 >= 34 && x0 <= 66 && z0 > 35) {
      const yWelt = 360 - 0.08 * (x0 - 34);
      const xMask = smooth((x0 - 35) / 3) * (1 - smooth((x0 - 64) / 3));
      weltLine = ridge((y - yWelt) / 1.9) * xMask * 0.92;
    }

    // 2 dark buttons on character's right (-sign, viewer's left!) matching Sheet 2
    let btnRelief = 0;
    let btnMask = 0;
    if (!isLip && sign < 0 && x0 >= 14 && x0 <= 29 && z0 > 44) {
      const d1 = Math.hypot(x0 - 21.0, y - 434);
      const d2 = Math.hypot(x0 - 21.0, y - 492);
      const d = Math.min(d1, d2);
      btnRelief = smooth((5.2 - d) / 1.5) * 1.8;
      btnMask = smooth((4.6 - d) / 0.85);
    }

    const frontEdgeBead = !isLip ? ridge(t / 0.022) * 0.92 : 0;
    const hemLine = !isLip ? ridge((lower - yBase) / 2.2) * 0.72 : 0;
    const backVent = !isLip ? ridge((1 - t) / 0.015) * smooth((y - 548) / 14) * 0.84 : 0;
    const dartCrease = !isLip && front > 0.4 ? ridge((x0 - 40) / 3.5) * smooth((y - 380) / 25) * (1 - smooth((y - 505) / 20)) * 0.28 : 0;

    const push = (pocketRelief + btnRelief) - (isLip ? 5.6 * lipT : 0);
    const len = Math.hypot(x0, z0) || 1;
    const x = Math.max(0, x0 + (x0 / len) * push * (t < 0.05 ? 0.35 : 1));
    const z = z0 + (z0 / len) * push;

    if (isLip) {
      return [sign * x, y, z, mix3(BLAZER_SHADE, BLAZER_INNER, lipT)];
    }

    const chestLit = front * ridge((y - 355) / 55) * (1 - side * 0.4) * 0.42;
    const shadow = clamp(side * 0.28 + (1 - front) * 0.34 + dartCrease + smooth((y - 525) / 70) * 0.14);
    let col = mix3(BLAZER_BASE, BLAZER_HIGH, chestLit);
    col = mix3(col, BLAZER_SHADE, shadow);
    col = mix3(col, BLAZER_LINE, clamp(frontEdgeBead + hemLine + pocketLine + weltLine + backVent));
    col = mix3(col, BUTTON_DARK, btnMask);
    return [sign * x, y, z, col];
  }, false);

  // Part B: Continuous 3D Notched Lapels & Tailored Standing/Folded Collar (360° around neck!)
  const lapelRows = Array.from({ length: 84 }, (_, i) => i / 83);
  const lapels = buildPanels('blazer', 'Tronco', 22, lapelRows, [1, -1], false, (u, v, sign) => {
    const spine = [
      [13.5, 404, 62.5,  2.5], // 0.00: bottom chest button stance
      [16.5, 366, 66.5, 10.5], // 0.11: mid-chest front
      [19.5, 326, 65.5, 18.0], // 0.22: lapel peak
      [21.0, 300, 60.5, 14.5], // 0.33: notch lower jaw
      [22.5, 276, 49.5, 15.0], // 0.44: gorge & upper collar front corner
      [26.5, 250, 29.0, 14.5], // 0.56: collarbone climb (clears front chest)
      [30.5, 234, 10.0, 15.0], // 0.67: front-side neck stand (clears neck x=24.5)
      [33.5, 224, -8.0, 17.5], // 0.78: lateral neck stand (clears neck x=28.0)
      [27.5, 220,-26.0, 21.0], // 0.89: back-side neck stand (sweeps cleanly over upper back)
      [0.0,  219,-40.5, 18.5], // 1.00: center back nape (laps cleanly over blazer back z=-57)
    ];
    const [ix, iy] = curve2D(spine.map((r) => [r[0], r[1]]), v, false);
    const zSpine = evalScalarCurve(spine.map((r, idx) => [idx / (spine.length - 1), r[2]]), v);
    const lapelW = evalScalarCurve(spine.map((r, idx) => [idx / (spine.length - 1), r[3]]), v);

    // Smooth transition from chest lapel (collarT=0) -> standing + folded neck collar (collarT=1)
    const collarT = smooth((v - 0.39) / 0.20);
    const backSweepT = smooth((v - 0.64) / 0.30);
    const notchDip = ridge((v - 0.355) / 0.036) * 9.5;
    const effW = Math.max(2.0, lapelW - notchDip);

    // Outward leaf lays flat across chest/shoulder (+X) and sweeps solidly backward (-Z) over the upper back
    const rdx = ix * (1 - 0.55 * backSweepT);
    const rdz = Math.min(0, zSpine - 6.0) - 22.0 * backSweepT;
    const rLen = Math.hypot(rdx, rdz) || 1;
    const outX = mix(1.0, rdx / rLen, collarT);
    const outZ = mix(0.05, rdz / rLen, collarT);
    const outLen = Math.hypot(outX, outZ) || 1;
    const rx = outX / outLen;
    const rz = outZ / outLen;

    // Cross-section u in [0..1]:
    //   u in [0..0.34]: inner standing collar wall anchoring cleanly into blazer shoulder/back (y ~ 262)
    //   u = 0.34: crisp high roll-crease wrapping around neck (y = 219..234)
    //   u in [0.34..1.0]: folded outer collar leaf / chest lapel wing resting cleanly over blazer back
    let x: number;
    let y: number;
    let z: number;

    if (u <= 0.34) {
      const standT = 1.0 - u / 0.34;
      const drop = collarT * standT * Math.max(12.0, 262 - iy);
      const flare = collarT * standT * 4.5;
      x = ix + rx * flare - (1 - collarT) * standT * 1.2;
      y = iy + drop;
      z = zSpine + rz * flare - (1 - collarT) * standT * 3.8;
    } else {
      const wingT = (u - 0.34) / 0.66;
      const arch = Math.sin(Math.PI * wingT);
      const wingOut = wingT * effW;
      const collarDrop = Math.max(12.0, 253 - iy);
      const ySlope = mix(-wingOut * 0.18, wingT * collarDrop, collarT);
      x = ix + rx * wingOut;
      y = iy + ySlope - collarT * arch * 2.0;
      z = zSpine + rz * wingOut + (1 - collarT) * (arch * 2.8 + wingT * 0.8);
    }

    x = Math.max(v > 0.90 ? -0.8 : 0, x);

    const creaseShade = ridge((u - 0.34) / 0.08) * collarT * 0.36;
    const outerEdge = ridge((1 - u) / 0.09) * 0.82 + (1 - collarT) * ridge(u / 0.12) * 0.50;
    const standInnerShade = u < 0.34 ? collarT * (1 - u / 0.34) * 0.22 : 0;
    const frontLight = smooth((z + 10) / 55) * 0.46;

    let col = mix3(BLAZER_BASE, BLAZER_HIGH, frontLight * (1 - outerEdge));
    col = mix3(col, BLAZER_SHADE, clamp(collarT * 0.18 + creaseShade + standInnerShade));
    col = mix3(col, BLAZER_LINE, clamp(outerEdge));
    return [sign * x, y, z, col];
  });

  // Part C: Shoulder Cap & Upper-Back Bridge sealing neck-to-armhole in continuous navy wool
  const capRows = Array.from({ length: 18 }, (_, i) => i / 17);
  const shoulderBridge = buildPanels('blazer', 'Tronco', 24, capRows, [1, -1], false, (u, v, sign) => {
    const tFront = mix(0.06, 0.48, u);
    const tBack = mix(0.98, 0.52, u);
    const yFront = evalScalarCurve(BLAZER_TOP_CURVE, tFront);
    const yBack = evalScalarCurve(BLAZER_TOP_CURVE, tBack);
    const [fx, fz] = curve2D(sampleSection(BLAZER_RAILS, yFront), tFront, false);
    const [bx, bz] = curve2D(sampleSection(BLAZER_RAILS, yBack), tBack, false);
    const arch = Math.sin(Math.PI * v);
    const x = mix(fx, bx, v) + smooth((u - 0.55) / 0.45) * 7.5;
    const z = mix(fz, bz, v);
    const y = mix(yFront, yBack, v) - arch * (4.0 - 0.6 * u);
    const seam = ridge((v - 0.5) / 0.14) * 0.32;
    let col = mix3(BLAZER_BASE, BLAZER_HIGH, arch * 0.45);
    col = mix3(col, BLAZER_SHADE, seam);
    return [sign * x, y, z, col];
  });

  // Part D: Tailored Navy Blazer Sleeves (gy = 268..548) + closed shoulder-pad cap + turned-in cuff & 3 buttons!
  const capIn = [-0.07, -0.04, -0.015];
  const outerSleeve = Array.from({ length: 58 }, (_, i) => i / 57);
  const cuffIn = [1.02, 1.06, 1.11];
  const sleeveRows = [...capIn, ...outerSleeve, ...cuffIn];

  const sleeves = buildPanels('blazer', 'Braços', 44, sleeveRows, [1, -1], true, (t, sRaw, sign) => {
    const isCap = sRaw < 0;
    const capT = isCap ? clamp((sRaw + 0.07) / 0.07) : 1;
    const isLip = sRaw > 1;
    const lipT = isLip ? clamp((sRaw - 1) / 0.11) : 0;
    const s = clamp(sRaw, 0, 1);
    const yBase = mix(268, 548, s);
    const y = isCap ? mix(265.0, 268.0, smooth(capT)) : isLip ? 548 - lipT * 10 : yBase;

    const shoulderPad = (1 - smooth((y - 315) / 40)) * 2.8;
    const elbowEase = ridge((y - 446) / 24) * 1.4;
    const infl = isCap
      ? mix(-3.5, 6.2 + shoulderPad, smooth(capT))
      : isLip
        ? mix(6.0, 2.2, lipT)
        : 6.2 + shoulderPad + elbowEase;

    const [x0Raw, z0Raw] = sampleArmSection(y, infl, infl, t);
    const x0 = isCap ? mix(74.0, x0Raw, smooth(capT)) : x0Raw;
    const z0 = isCap ? mix(-3.0, z0Raw, smooth(capT)) : z0Raw;

    const elbowCrease = !isLip && !isCap ? ridge((y - 442) / 5.5) * smooth((z0 + 8) / 14) * 0.42 : 0;
    const cuffRim = !isLip && !isCap ? ridge((546.5 - yBase) / 2.2) * 0.78 : 0;
    const armholeSeam = !isLip && !isCap ? ridge((yBase - 275) / 3.5) * 0.44 : 0;

    let cuffBtns = 0;
    if (!isLip && !isCap && x0 > 134 && z0 < 5 && y >= 511 && y <= 544) {
      const db = Math.min(
        Math.hypot(y - 517, z0 + 5),
        Math.hypot(y - 528, z0 + 4.5),
        Math.hypot(y - 539, z0 + 4)
      );
      cuffBtns = smooth((3.4 - db) / 0.8);
    }

    if (isLip) {
      return [sign * x0, y, z0, mix3(BLAZER_SHADE, BLAZER_INNER, lipT)];
    }

    const front = smooth((z0 + 12) / 34);
    let col = mix3(BLAZER_BASE, BLAZER_HIGH, front * 0.42 + (isCap ? (1 - capT) * 0.16 : 0));
    col = mix3(col, BLAZER_SHADE, clamp((1 - front) * 0.36 + elbowCrease));
    col = mix3(col, BLAZER_LINE, clamp(cuffRim + armholeSeam));
    col = mix3(col, BUTTON_DARK, cuffBtns);
    return [sign * x0, y, z0, col];
  });

  return [body, lapels, shoulderBridge, sleeves];
}

// ============================================================================
// 3. KHAKI CHINO TROUSERS + BROWN LEATHER BELT & SILVER BUCKLE (`slot: 'skort'`)
//    Clean slim-straight chino silhouette matching Sheet 2 (`gy = 532..1028`)
// ============================================================================
const CHINO_PELVIS_RAILS: Array<[number, Array<[number, number]>]> = [
  [532, [[0, 51], [27, 50], [54, 43], [77, 24], [89, -6], [75, -45], [44, -52], [0, -53]]],
  [552, [[0, 54], [29, 53], [58, 45], [81, 27], [95, -7], [81, -52], [48, -59], [0, -60]]],
  [584, [[0, 55], [31, 55], [64, 49], [91, 33], [102, -8], [88, -58], [52, -64], [0, -65]]],
  [616, [[0, 52], [29, 53], [63, 52], [92, 35], [103, -8], [88, -58], [51, -62], [0, -60]]],
  [636, [[0, 42], [23, 50], [60, 54], [92, 35], [104, -7], [88, -56], [46, -57], [0, -45]]],
  [648, [[0, 19], [14, 45], [57, 55], [91, 35], [103, -7], [87, -54], [42, -53], [0, -21]]],
];

// Tailored slim-straight khaki trouser leg rails (`gy = 636..1028`, clearing male1 thighs/knees/calves +5..+8px!)
const CHINO_LEG_RAILS: Array<[number, Array<[number, number]>]> = [
  [636,  [[4, 29],  [23, 51], [57, 55], [90, 41], [103, 12], [103, -14], [89, -48], [59, -56], [21, -50], [4, -29]]],
  [688,  [[12, 22], [30, 48], [59, 51], [87, 36], [97, 9],  [97, -13],  [85, -43], [59, -49], [28, -44], [12, -21]]],
  [748,  [[22, 18], [36, 42], [60, 45], [83, 30], [92, 7],  [92, -12],  [81, -37], [59, -43], [35, -38], [22, -17]]],
  [804,  [[28, 13], [40, 35], [60, 39], [80, 25], [88, 4],  [88, -14],  [78, -36], [60, -40], [39, -36], [28, -14]]],
  [856,  [[30, 7],  [41, 28], [61, 33], [81, 20], [89, -2], [89, -20],  [79, -43], [61, -48], [41, -41], [30, -15]]],
  [904,  [[33, 4],  [43, 24], [61, 28], [80, 16], [88, -4], [88, -22],  [79, -46], [61, -51], [43, -44], [33, -17]]],
  [952,  [[39, 1],  [48, 20], [63, 24], [78, 12], [85, -5], [85, -21],  [77, -40], [63, -44], [48, -37], [39, -17]]],
  [996,  [[44, 0],  [51, 17], [64, 21], [77, 10], [83, -6], [83, -20],  [76, -34], [64, -37], [51, -32], [44, -17]]],
  [1028, [[44, 1],  [51, 18], [64, 22], [77, 11], [83, -5], [83, -20],  [76, -34], [64, -37], [51, -32], [44, -17]]],
];

function buildChinoTrousersAndBelt(): MaleV2MeshPieceData[] {
  // Part A: Trouser Pelvis + Integrated Belt & Loops (`gy = 532..648`)
  const pelvisRows = Array.from({ length: 50 }, (_, i) => mix(532, 648, i / 49));
  const pelvis = buildPanels('skort', 'Pernas', 76, pelvisRows, [1, -1], false, (t, y, sign) => {
    const pts = sampleSection(CHINO_PELVIS_RAILS, y);
    const [x, z] = curve2D(pts, t, false);
    const front = smooth((z + 20) / 56);
    const outer = smooth((x - 42) / 52);

    const isBeltBand = y >= 533 && y <= 551;
    const beltMask = smooth((y - 533) / 1.5) * (1 - smooth((y - 550) / 1.5));
    const beltLoop = isBeltBand ? Math.max(ridge((x - 30) / 2.2), ridge((x - 76) / 2.6)) : 0;

    // Center fly & slant front pocket creases matching Sheet 2
    const flyLine = front * ridge(x / 1.7) * smooth((y - 552) / 8) * 0.85;
    const flyJ = front * ridge((x - 7.5) / 1.6) * smooth((y - 552) / 6) * (1 - smooth((y - 608) / 8)) * 0.52;
    const crotchFoldA = front * ridge((y - (632 - 0.36 * x)) / 6.0) * smooth((62 - x) / 26) * smooth((x - 5) / 8) * 0.56;
    const crotchFoldB = front * ridge((y - (614 - 0.48 * x)) / 7.0) * smooth((58 - x) / 24) * smooth((x - 10) / 10) * 0.36;

    let pocketLine = 0;
    if (y >= 550 && y <= 614 && x > 48 && z > -4) {
      const pT = clamp((y - 550) / 58);
      const xP = mix(64, 96, pT);
      const zP = mix(46, 20, pT);
      pocketLine = ridge(Math.hypot((x - xP) * 0.75, (z - zP) * 0.75) / 2.1) * 0.84;
    }

    const sideSeam = ridge((t - 0.52) * 110) * 0.42;
    const relief = beltMask * 1.9 + beltLoop * 0.9 + crotchFoldA * 0.75;
    const len = Math.hypot(x, z) || 1;
    const xx = x + (x / len) * relief * (x < 6 ? 0.25 : 1);
    const zz = z + (z / len) * relief;

    if (beltMask > 0.45) {
      let bc = mix3(BELT_BASE, BELT_HIGH, front * 0.35 * (1 - outer * 0.4));
      bc = mix3(bc, BELT_DARK, clamp((1 - front) * 0.38 + ridge((y - 534) / 1.3) * 0.72 + ridge((y - 550) / 1.3) * 0.72));
      if (beltLoop > 0.35) {
        bc = mix3(CHINO_BASE, CHINO_SHADE, 0.22);
        bc = mix3(bc, CHINO_LINE, ridge((beltLoop - 0.5) / 0.25) * 0.42);
      }
      return [sign * xx, y, zz, bc];
    }

    let col = mix3(CHINO_BASE, CHINO_HIGH, front * 0.28 * (1 - outer * 0.45));
    col = mix3(col, CHINO_SHADE, clamp((1 - front) * 0.34 + outer * 0.18 + crotchFoldA + crotchFoldB));
    col = mix3(col, CHINO_LINE, clamp(flyLine + flyJ + pocketLine + sideSeam));
    return [sign * xx, y, zz, col];
  });

  // Part B: 3D Rectangular Silver Belt Buckle (centered front waist gy=531..552)
  const buckleRows = Array.from({ length: 14 }, (_, i) => mix(531, 552, i / 13));
  const buckle = buildPanels('skort', 'Pernas', 24, buckleRows, [1, -1], false, (u, y, sign) => {
    const x = u * 11.5;
    const zBase = 52.8 - u * 0.6;
    const edge = Math.max(ridge((x - 10.2) / 1.1), ridge((y - 532.5) / 1.2), ridge((y - 550.5) / 1.2));
    const innerHole = x < 8.6 && y > 535.5 && y < 547.5 ? 1 : 0;
    const pin = x < 1.3 && y > 536 && y < 547 ? 1 : 0;
    const z = zBase + (innerHole && !pin ? 0.5 : 3.2);
    let col = innerHole && !pin
      ? mix3(BELT_BASE, BELT_DARK, 0.45)
      : mix3(BUCKLE_BASE, BUCKLE_HIGH, clamp(0.42 - u * 0.15));
    col = mix3(col, BUCKLE_DARK, edge * 0.55);
    return [sign * x, y, z, col];
  });

  // Part C: Slim-Straight Khaki Chino Legs (gy = 636..1028 + turned-in hem cuff)
  const outerLegSteps = Array.from({ length: 78 }, (_, i) => i / 77);
  const cuffSteps = [1.02, 1.06, 1.12];
  const legVSteps = [...outerLegSteps, ...cuffSteps];

  const legs = buildPanels('skort', 'Pernas', 52, legVSteps, [1, -1], true, (t, sRaw, sign) => {
    const isInner = sRaw > 1;
    const innerT = isInner ? clamp((sRaw - 1) / 0.12) : 0;
    const y = isInner ? mix(1028, 1004, smooth(innerT)) : mix(636, 1028, sRaw);
    const pts = sampleSection(CHINO_LEG_RAILS, y);

    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    cx /= pts.length;
    cz /= pts.length;

    const [bx, bz] = curve2D(pts, t, true);
    // Natural chino knee crease & ankle stacking waves matching Sheet 2
    const kneeCrease = !isInner ? ridge((y - 802) / 7.5) * smooth((bz + 12) / 28) * 0.55 : 0;
    const ankleStackA = !isInner ? ridge((y - (986 - 0.15 * (bx - cx))) / 5.5) * 1.15 : 0;
    const ankleStackB = !isInner ? ridge((y - (1010 + 0.18 * (bx - cx))) / 5.0) * 1.10 : 0;
    const hemBead = !isInner ? ridge((1026 - y) / 2.0) * 0.65 : 0;

    const dx = bx - cx;
    const dz = bz - cz;
    const dLen = Math.hypot(dx, dz) || 1;
    const inset = isInner ? mix(1.4, 4.8, smooth(innerT * 1.3)) : -(ankleStackA + ankleStackB + hemBead);

    const x = bx - (dx / dLen) * inset;
    const z = bz - (dz / dLen) * inset;

    if (isInner) {
      return [sign * x, y, z, mix3(CHINO_SHADE, CHINO_INNER, innerT)];
    }

    const front = smooth((z + 18) / 48);
    const outer = smooth((x - 56) / 38);
    const innerShadow = smooth((44 - x) / 20) * 0.28;
    const creaseShade = kneeCrease * 0.42 + ankleStackA * 0.34 + ankleStackB * 0.34;
    const hemStitch = ridge((1025.5 - y) / 1.9) * 0.72;
    const outseam = ridge((t - 0.45) * 90) * 0.38;

    let col = mix3(CHINO_BASE, CHINO_HIGH, clamp(front * 0.28 * (1 - outer * 0.45)));
    col = mix3(col, CHINO_SHADE, clamp((1 - front) * 0.35 + outer * 0.20 + innerShadow + creaseShade));
    col = mix3(col, CHINO_LINE, clamp(hemStitch + outseam));
    return [sign * x, y, z, col];
  });

  // Part D: Closed Crotch Gusset bridging left & right inseam seamlessly
  const gussetRows = Array.from({ length: 10 }, (_, i) => i / 9);
  const gusset = buildPanels('skort', 'Pernas', 16, gussetRows, [1, -1], false, (u, v, sign) => {
    const x = mix(0, 14, v);
    const z = mix(34, -34, u);
    const sag = Math.sin(Math.PI * u) * 4.5;
    const y = mix(646, 648, v) + sag * (1 - v * 0.35);
    return [sign * x, y, z, mix3(CHINO_SHADE, CHINO_INNER, 0.5)];
  });

  return [pelvis, buckle, legs, gusset];
}

// ============================================================================
// 4. DARK BROWN LEATHER SAPATÊNIS WITH THICK WHITE CUP SOLE (`slot: 'boots'`)
//    Uses exact male foot yaw (-0.105 around [64.5, -11]) & floor=1092
// ============================================================================
const FOOT_YAW = -0.105;
const FOOT_PIVOT_X = 64.5;
const FOOT_PIVOT_Z = -11.0;
const FOOT_CY = Math.cos(FOOT_YAW);
const FOOT_SY = Math.sin(FOOT_YAW);

function applyShoeYaw([x, y, z]: [number, number, number]): [number, number, number] {
  const blend = smooth((y - 1012) / 28);
  const dx = x - FOOT_PIVOT_X;
  const dz = z - FOOT_PIVOT_Z;
  return [
    x + blend * (dx * FOOT_CY - dz * FOOT_SY - dx),
    y,
    z + blend * (dx * FOOT_SY + dz * FOOT_CY - dz),
  ];
}

// Cross-sections along shoe height from ankle collar (1016) down to sole bottom (1092)
// Each row: 9 [x, z] points wrapping inner -> front toe -> outer -> back heel
const SAPATENIS_SECTIONS: Array<[number, Array<[number, number]>]> = [
  [1016, [[48, -14], [52,  3],  [60, 14],  [65, 16],  [71, 13],  [77,  2],  [81, -14], [73, -34], [55, -33]]],
  [1032, [[47, -10], [51,  9],  [60, 24],  [66, 27],  [73, 24],  [79,  9],  [83, -12], [75, -36], [54, -35]]],
  [1046, [[45,  -4], [49, 18],  [59, 41],  [67, 46],  [76, 40],  [84, 18],  [88,  -8], [77, -40], [52, -39]]],
  [1058, [[43,   2], [46, 36],  [56, 65],  [67, 73],  [80, 64],  [90, 36],  [93,  -3], [79, -43], [50, -42]]],
  [1069, [[41,   8], [43, 52],  [54, 86],  [67, 96],  [82, 85],  [94, 52],  [97,   3], [81, -46], [48, -44]]],
  [1077, [[40,  10], [42, 60],  [53, 96],  [67, 106], [83, 94],  [96, 59],  [99,   6], [82, -47], [47, -45]]],
  [1086, [[40,  10], [42, 61],  [53, 98],  [67, 108], [83, 96],  [96, 60],  [99,   6], [82, -47], [47, -45]]],
  [1092, [[41,  10], [43, 59],  [54, 94],  [67, 104], [82, 92],  [94, 58],  [97,   5], [80, -46], [48, -44]]],
];

function buildSapatenis(): MaleV2MeshPieceData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const nU = 46;
  const vSteps = Array.from({ length: 50 }, (_, i) => mix(1016, 1092, i / 49));

  for (const side of [1, -1]) {
    let prior: number[] | null = null;
    const topPts = sampleSection(SAPATENIS_SECTIONS, 1016);
    let tcx = 0;
    let tcz = 0;
    for (const [px, pz] of topPts) {
      tcx += px;
      tcz += pz;
    }
    tcx /= topPts.length;
    tcz /= topPts.length;

    // Padded dark ankle collar interior lining
    const collarRim: number[] = [];
    for (let i = 0; i < nU; i++) {
      const [bx, bz] = curve2D(topPts, i / nU, true);
      const ix = mix(bx, tcx, 0.25);
      const iz = mix(bz, tcz, 0.25);
      const dip = 6 * smooth((bz + 10) / 26) + 3 * smooth((-bz - 20) / 18);
      const [wx, wy, wz] = applyShoeYaw([ix, 1016 + dip + 3.0, iz]);
      const k = xyz.length / 3;
      xyz.push(side * wx, wy, wz);
      rgb.push(SHOE_LINING[0], SHOE_LINING[1], SHOE_LINING[2]);
      collarRim.push(k);
    }
    prior = collarRim;

    let lastRow: number[] = [];
    for (const yRaw of vSteps) {
      const pts = sampleSection(SAPATENIS_SECTIONS, yRaw);
      const row: number[] = [];
      for (let i = 0; i < nU; i++) {
        const [bx, bz] = curve2D(pts, i / nU, true);
        const cuffDip =
          yRaw < 1044
            ? (6 * smooth((bz + 10) / 26) + 3 * smooth((-bz - 20) / 18)) * (1 - smooth((yRaw - 1016) / 28))
            : 0;
        const y = Math.min(1092, yRaw + cuffDip);

        // White cup-sole sidewall begins crisply at gy = 1076.5 -> 1092
        const isSole = y >= 1076.5;
        const soleBulge = isSole && y < 1090 ? 1.4 : 0;
        const dxC = bx - 67;
        const dzC = bz - 25;
        const dl = Math.hypot(dxC, dzC) || 1;
        const [wx, wy, wz] = applyShoeYaw([bx + (dxC / dl) * soleBulge, y, bz + (dzC / dl) * soleBulge]);

        const front = smooth((bz + 16) / 96);
        const toeLit = smooth((bz - 44) / 52) * smooth((1077 - y) / 20) * 0.54;
        const collarLine = ridge((y - (1019 + cuffDip)) / 2.2) * 0.64;
        const quarterStitch = ridge((y - (1052 + 0.30 * bz)) / 2.2) * smooth((36 - bz) / 36) * 0.56;
        const soleSeam = ridge((y - 1076.5) / 1.5) * 0.88;

        // Criss-cross lace eyestay along top vamp (bz = 14..70, centered around bx = 67)
        let lace = 0;
        if (!isSole && bz >= 14 && bz <= 72 && Math.abs(bx - 67) < 12) {
          const dCenter = Math.abs(bx - 67);
          const bar = 0.5 + 0.5 * Math.cos((bz - 18) * 0.52);
          const xCross = ridge((dCenter - (2.2 + 4.8 * Math.abs(Math.sin((bz - 18) * 0.26)))) / 1.45);
          const eyelet = ridge((dCenter - 8.2) / 1.25) * smooth(bar - 0.3);
          const centerSlit = ridge(dCenter / 1.1) * 0.45;
          lace = clamp((xCross * bar * 1.15 + eyelet * 0.95 + centerSlit));
        }

        let col: [number, number, number];
        if (isSole) {
          const isBottom = y >= 1089.5;
          col = isBottom
            ? SOLE_TREAD
            : mix3(SOLE_WHITE, SOLE_SHADE, clamp((1 - front) * 0.36 + soleSeam * 0.45 + smooth((y - 1086) / 4) * 0.28));
        } else {
          col = mix3(SHOE_BASE, SHOE_HIGH, toeLit + front * 0.16);
          col = mix3(col, SHOE_SHADE, clamp((1 - front) * 0.38 + collarLine + quarterStitch + soleSeam * 0.65));
          col = mix3(col, SHOE_LACE, lace);
        }

        const k = xyz.length / 3;
        xyz.push(side * wx, wy, wz);
        rgb.push(col[0], col[1], col[2]);
        row.push(k);
      }

      if (prior) {
        for (let i = 0; i < nU; i++) {
          const j = (i + 1) % nU;
          const a = prior[i];
          const b = prior[j];
          const c = row[j];
          const d = row[i];
          if (side > 0) indices.push(a, b, c, a, c, d);
          else indices.push(a, c, b, a, d, c);
        }
      }
      prior = row;
      lastRow = row;
    }

    // Close outsole flat on ground at gy = 1092
    const [sx, syF, sz] = applyShoeYaw([67, 1092, 26]);
    const centerIdx = xyz.length / 3;
    xyz.push(side * sx, syF, sz);
    rgb.push(SOLE_TREAD[0], SOLE_TREAD[1], SOLE_TREAD[2]);
    for (let i = 0; i < nU; i++) {
      const j = (i + 1) % nU;
      if (side > 0) indices.push(centerIdx, lastRow[j], lastRow[i]);
      else indices.push(centerIdx, lastRow[i], lastRow[j]);
    }
  }

  return {
    slot: 'boots',
    zone: 'Pés',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

export function buildMaleWardrobeV2Data(): MaleV2MeshPieceData[] {
  return [...buildCrewNeckTee(), ...buildNavyBlazer(), ...buildChinoTrousersAndBelt(), buildSapatenis()];
}

export function bindMaleWardrobeV2(
  scene: THREE.Scene,
  piecesData: MaleV2MeshPieceData[],
  armGuide: ExperimentArmGuide,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0,
  faceOffsetY = 0
): BoundMaleWardrobeV2Piece[] {
  return piecesData.map((p) => {
    const out = p.rest.slice();
    const mesh = createPigmentMesh(out, p.colors, p.indices);
    mesh.name = `male2 · ${p.slot} · ${p.zone}`;
    scene.add(mesh);

    const rig = createExperimentMotion(
      p.rest,
      [[p.zone, 0, p.rest.length / 3]],
      armGuide,
      legGuide,
      maxLegAdduction,
      faceOffsetY
    );

    return {
      slot: p.slot,
      zone: p.zone,
      mesh,
      pose: (state, movement) => {
        if (!mesh.visible) return;
        rig.pose(state, p.rest, out, movement);
        mesh.geometry.attributes.position.needsUpdate = true;
      },
      dispose: () => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      },
    };
  });
}
