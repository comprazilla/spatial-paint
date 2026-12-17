import * as THREE from 'three';
import {
  EXPERIMENT_UNIT,
  FEMALE_JACKET_ZIP_BOT_Y,
  FEMALE_JACKET_ZIP_TOP_Y,
  type ExperimentArmGuide,
  type ExperimentLegGuide,
  type ExperimentRigPoseState,
  type MotionSample,
  createExperimentMotion,
  createPigmentMesh,
  sampleFemaleJacketZipperCenter,
} from './experimentIdentityEngine';

export type FemaleWardrobeV2Slot = 'shirt' | 'blazer' | 'skort' | 'boots';

export interface FemaleMeshPieceDataV2 {
  slot: FemaleWardrobeV2Slot;
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
  zipRole?: 'torso' | 'collar' | 'slider';
  zipT?: Float32Array;
  zipY?: Float32Array;
  zipSign?: Int8Array;
  sliderLocal?: Float32Array;
  sliderIsTab?: Uint8Array;
}

export interface BoundFemaleWardrobeV2Piece {
  slot: FemaleWardrobeV2Slot;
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

const FEMALE_FLOOR = 1092;

// Original V2 Tailored Palette (100% original design, zero reference image)
const TOP_BASE: [number, number, number] = [241, 234, 224];
const TOP_HIGH: [number, number, number] = [252, 248, 242];
const TOP_SHADE: [number, number, number] = [208, 198, 186];
const TOP_LINE: [number, number, number] = [174, 162, 150];

const JACKET_BASE: [number, number, number] = [126, 42, 56];
const JACKET_HIGH: [number, number, number] = [158, 58, 74];
const JACKET_SHADE: [number, number, number] = [84, 24, 34];
const JACKET_EDGE: [number, number, number] = [56, 14, 22];
const JACKET_LINING: [number, number, number] = [42, 16, 22];
const ZIP_TAPE: [number, number, number] = [48, 16, 23];
const ZIP_INK: [number, number, number] = [24, 9, 14];
const BRASS_HIGH: [number, number, number] = [250, 226, 152];
const BRASS_GOLD: [number, number, number] = [214, 172, 92];
const BRASS_DARK: [number, number, number] = [128, 92, 40];
const BRASS_INK: [number, number, number] = [56, 38, 16];

const SKIRT_BASE: [number, number, number] = [58, 63, 76];
const SKIRT_HIGH: [number, number, number] = [84, 90, 108];
const SKIRT_SHADE: [number, number, number] = [38, 42, 52];
const SKIRT_LINE: [number, number, number] = [24, 27, 34];
const BELT_BASE: [number, number, number] = [158, 98, 56];
const BELT_SHADE: [number, number, number] = [104, 60, 32];

const BOOT_BASE: [number, number, number] = [74, 48, 36];
const BOOT_HIGH: [number, number, number] = [108, 74, 56];
const BOOT_SHADE: [number, number, number] = [48, 30, 22];
const BOOT_GORE: [number, number, number] = [34, 28, 26];
const BOOT_SOLE: [number, number, number] = [28, 22, 20];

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

function toMeters(xyz: number[]): Float32Array {
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? FEMALE_FLOOR - v : v));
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

function buildPanels(
  slot: FemaleWardrobeV2Slot,
  zone: string,
  n: number,
  rows: number[],
  sides: number[],
  closedLoop: boolean,
  pointFn: (t: number, v: number, sign: number) => [number, number, number, [number, number, number]]
): FemaleMeshPieceDataV2 {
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
        if (i === 0 || i === n) {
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

// Anatomical base sections of Aria's torso + sculpted cream knit top rails (9-pt symmetric, snug neck + clean tucked waist)
const TOP_RAILS: Array<[number, Array<[number, number]>]> = [
  [242, [[0, 18.6], [8.5, 17.8], [16.5, 14.5], [23.5, 5], [26, -8.5], [22, -23.5], [14, -31.5], [7, -34.5], [0, -36.5]]],
  [254, [[0, 19.6], [10.5, 18.6], [22, 14.6], [31.5, 5.5], [37.5, -10.5], [30.5, -31], [20.5, -37], [10.5, -40.5], [0, -42.5]]],
  [274, [[0, 24.6], [15.5, 23.6], [33.5, 18.5], [53.5, 7.2], [69.5, -11.5], [52.5, -40.5], [35.5, -45.5], [18, -48.5], [0, -49.5]]],
  [296, [[0, 37.8], [22.5, 37.8], [47.5, 30.8], [72.5, 13.0], [84.5, -12.2], [70.5, -48.5], [47.5, -52.5], [24, -55.5], [0, -56.5]]],
  [328, [[0, 48.8], [24.8, 50.8], [49.5, 41.8], [71.5, 16.0], [82.5, -10.2], [68.5, -49.5], [45.5, -53.5], [23, -56.5], [0, -57.5]]],
  [358, [[0, 51.8], [25.8, 62.8], [47.8, 54.6], [64.5, 18.5], [72.5, -7.2], [59.5, -44.5], [39.5, -48.5], [20, -50.5], [0, -51.5]]],
  [388, [[0, 44.8], [21.8, 48.8], [40.8, 41.6], [57.5, 15.4], [64.5, -5.2], [51.5, -37.5], [34.5, -40.5], [17.5, -42.5], [0, -43.5]]],
  [438, [[0, 37.8], [18.8, 37.8], [35.8, 30.6], [47.5, 13.4], [55.5, -4.2], [44.5, -30.5], [29.5, -33.5], [15, -34.5], [0, -35.5]]],
  [484, [[0, 37.5], [19.5, 37.2], [37.5, 30.0], [50.5, 12.2], [59.0, -5.0], [47.5, -30.5], [31.5, -33.5], [16, -34.5], [0, -35.5]]],
  [502, [[0, 38.0], [20.0, 37.6], [38.5, 30.4], [52.0, 12.5], [60.5, -5.5], [48.5, -32.0], [32.5, -35.0], [16.5, -36.0], [0, -37.0]]],
];

// Mock-neck sleeveless top upper rim curve: t=0..0.18 front mock neck, t=0.185..0.285 shoulder strap,
// t=0.285..0.715 curved sleeveless armhole, t=0.715..0.815 back strap, t=0.815..1.00 back neck
const TOP_NECK_CURVE: Array<[number, number]> = [
  [0.00, 243],
  [0.13, 243],
  [0.185, 258],
  [0.235, 265],
  [0.285, 272],
  [0.39, 314],
  [0.50, 352],
  [0.61, 314],
  [0.715, 272],
  [0.765, 265],
  [0.815, 258],
  [0.88, 243],
  [1.00, 243],
];

function buildMockNeckTop(): FemaleMeshPieceDataV2[] {
  const outerRows = Array.from({ length: 76 }, (_, i) => i / 75);
  const allRows = [-0.03, ...outerRows];

  const mainShell = buildPanels('shirt', 'Tronco', 84, allRows, [1, -1], false, (t, vRaw, sign) => {
    const isNeckLip = vRaw < 0;
    const lipT = isNeckLip ? -vRaw / 0.03 : 0;
    const v = Math.max(0, vRaw);
    const upper = evalScalarCurve(TOP_NECK_CURVE, t);
    const lower = 496;
    const y = isNeckLip ? upper + lipT * 2.5 : mix(upper, lower, v);

    const pts = sampleSection(TOP_RAILS, clamp(y, 242, 502));
    const [x0, z0] = curve2D(pts, t, false);
    const front = 1 - smooth((t - 0.35) / 0.30);
    const side = smooth(t / 0.5) * (1 - smooth((t - 0.5) / 0.5));

    // Symmetric knit rib tapering cleanly to 0 at center seams (t=0 & t=1) so left/right halves weld 100% watertight!
    const seamSafe = smooth(t / 0.025) * smooth((1 - t) / 0.025);
    const rib = Math.sin(t * 88) * 0.30 * seamSafe * (isNeckLip ? 0 : 1);
    const lipInset = isNeckLip ? 1.8 * lipT : 0;
    const len = Math.hypot(x0, z0) || 1;
    const xx = Math.max(0, x0 + (x0 / len) * (rib - lipInset));
    const zz = z0 + (z0 / len) * (rib - lipInset);

    if (isNeckLip) {
      return [sign * xx, y, zz, mix3(TOP_BASE, TOP_SHADE, 0.25 + 0.35 * lipT)];
    }

    const neckMask = smooth((268 - y) / 14);
    const bustLit = front * ridge((x0 - 25) / 22) * ridge((y - 356) / 26) * 0.52;
    const underBust = front * ridge((y - 388) / 14) * smooth((46 - x0) / 22) * 0.30;
    const neckCollarSeam = ridge((y - 266) / 2.0) * 0.42;
    const ribDark = Math.max(0, -rib) * 0.52;

    let col = mix3(TOP_BASE, TOP_HIGH, bustLit + Math.max(0, rib) * 0.25);
    col = mix3(col, TOP_SHADE, clamp(underBust + side * 0.22 + (1 - front) * 0.16 + ribDark + neckMask * 0.06));
    col = mix3(col, TOP_LINE, clamp(neckCollarSeam));
    return [sign * xx, y, zz, col];
  });

  // Closed shoulder seam cap bridging sleeveless strap cleanly (symmetric t=0.185..0.285 <-> 0.815..0.715)
  const capRows = Array.from({ length: 14 }, (_, i) => i / 13);
  const shoulderCaps = buildPanels('shirt', 'Tronco', 9, capRows, [1, -1], false, (u, v, sign) => {
    const tF = mix(0.185, 0.285, u);
    const tB = mix(0.815, 0.715, u);
    const yF = evalScalarCurve(TOP_NECK_CURVE, tF);
    const yB = evalScalarCurve(TOP_NECK_CURVE, tB);
    const [fx, fz] = curve2D(sampleSection(TOP_RAILS, yF), tF, false);
    const [bx, bz] = curve2D(sampleSection(TOP_RAILS, yB), tB, false);
    const arch = Math.sin(Math.PI * v);
    const x = mix(fx, bx, v);
    const z = mix(fz, bz, v);
    const y = mix(yF, yB, v) - arch * 2.4;
    return [sign * x, y, z, mix3(TOP_BASE, TOP_HIGH, arch * 0.34)];
  });

  return [mainShell, shoulderCaps];
}

// =========================================================================
// 2. BURGUNDY CROPPED TAILORED JACKET (360° Folded Collar + Closed Sleeve-Head Caps + Tailored Sleeves)
// =========================================================================
const JACKET_RAILS: Array<[number, Array<[number, number]>]> = [
  [254, [[0, 26], [17, 25], [32, 20], [45, 8], [46, -15], [30, -39], [0, -45]]],
  [272, [[0, 34], [21, 33], [43, 27], [65, 11], [75, -13], [56, -45], [0, -52]]],
  [298, [[0, 48], [26, 48], [53, 41], [78, 17], [90, -13], [74, -54], [0, -61]]],
  [330, [[0, 60], [29, 63], [55, 55], [77, 23], [87, -12], [72, -55], [0, -62]]],
  [358, [[0, 64], [30, 72], [54, 64], [73, 25], [82, -10], [67, -51], [0, -58]]],
  [392, [[0, 58], [27, 62], [49, 53], [67, 22], [76, -8], [61, -45], [0, -51]]],
  [438, [[0, 51], [25, 51], [45, 44], [61, 19], [70, -7], [56, -40], [0, -46]]],
  [464, [[0, 52], [26, 52], [47, 45], [63, 20], [72, -8], [58, -42], [0, -48]]],
];

const JACKET_SLEEVE_RAILS: Array<[number, Array<[number, number]>]> = [
  [274, [[63, 6],  [70, 15], [80, 17], [89, 12], [93, -3], [88, -16], [76, -20], [65, -14]]],
  [296, [[65, 6],  [74, 18], [87, 22], [100, 15], [109, -4], [100, -23], [86, -26], [71, -18]]],
  [324, [[67, 5],  [76, 18], [89, 21], [102, 14], [111, -4], [102, -24], [88, -27], [73, -19]]],
  [356, [[74, 4],  [82, 16], [93, 19], [105, 13], [114, -4], [106, -22], [94, -24], [80, -17]]],
  [396, [[83, 4],  [91, 15], [102, 18], [114, 12], [123, -4], [115, -21], [103, -23], [90, -16]]],
  [436, [[93, 3],  [101, 14], [111, 16], [122, 11], [131, -4], [123, -20], [112, -22], [100, -14]]],
  [466, [[99, 4],  [107, 15], [118, 17], [129, 11], [138, -3], [130, -20], [118, -22], [106, -14]]],
  [504, [[110, 5], [117, 15], [126, 17], [136, 10], [143, -2], [136, -16], [126, -18], [115, -12]]],
  [538, [[121, 5], [127, 14], [135, 16], [144, 10], [152, 0],  [145, -12], [136, -13], [125, -9]]],
];

// Helper: build zipper-aware torso/collar panels that also record exact per-vertex (t, y, sign) metadata
function buildZipperPanels(
  zipRole: 'torso' | 'collar',
  n: number,
  rows: number[],
  sides: number[],
  pointFn: (u: number, v: number, sign: number) => [number, number, number, [number, number, number], number]
): FemaleMeshPieceDataV2 {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const zT: number[] = [];
  const zY: number[] = [];
  const zSign: number[] = [];
  const welded = new Map<string, number>();

  for (const sign of sides) {
    let prior: number[] | null = null;
    for (const v of rows) {
      const curr: number[] = [];
      for (let i = 0; i <= n; i++) {
        const [x, y, z, c, tParam] = pointFn(i / n, v, sign);
        // Only weld along the center-back seam (i === n); keep left & right center-front zipper edges cleanly separate!
        let key: string | null = null;
        if (i === n) {
          key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
        }
        let k = key !== null ? welded.get(key) : undefined;
        if (k === undefined) {
          k = xyz.length / 3;
          xyz.push(x, y, z);
          rgb.push(c[0], c[1], c[2]);
          zT.push(tParam);
          zY.push(y);
          zSign.push(sign);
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
      prior = curr;
    }
  }

  return {
    slot: 'blazer',
    zone: 'Tronco',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
    zipRole,
    zipT: Float32Array.from(zT),
    zipY: Float32Array.from(zY),
    zipSign: Int8Array.from(zSign),
  };
}

// 3D Procedural Metallic Brass Zipper Slider + Hinged Teardrop Pull Tab (100% custom rail mesh — zero primitives!)
function buildZipperSlider(): FemaleMeshPieceDataV2 {
  const localPts: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const isTabArr: number[] = [];

  const emitBeveledBox = (
    profiles: Array<[number, number, number, number]>, // [yLocal, halfW, zBack, zFront]
    isTab: boolean,
    colorFn: (u: number, y: number, z: number, normZ: number) => [number, number, number]
  ) => {
    // 8-point chamfered rectangular cross-section per row (closed loop around perimeter)
    const ringTemplate: Array<[number, number]> = [
      [-1.0, 0.25],
      [-0.78, 1.0],
      [0.78, 1.0],
      [1.0, 0.25],
      [1.0, -0.75],
      [0.72, -1.0],
      [-0.72, -1.0],
      [-1.0, -0.75],
    ];
    const m = ringTemplate.length;
    const rings: number[][] = [];
    for (const [y, hw, zb, zf] of profiles) {
      const zMid = (zb + zf) * 0.5;
      const zHalf = (zf - zb) * 0.5;
      const row: number[] = [];
      for (let i = 0; i < m; i++) {
        const [rx, rz] = ringTemplate[i];
        const x = rx * hw;
        const z = zMid + rz * zHalf;
        const col = colorFn(i / m, y, z, rz);
        const idx = localPts.length / 3;
        localPts.push(x, y, z);
        rgb.push(col[0], col[1], col[2]);
        isTabArr.push(isTab ? 1 : 0);
        row.push(idx);
      }
      rings.push(row);
    }
    for (let r = 0; r < rings.length - 1; r++) {
      const a = rings[r];
      const b = rings[r + 1];
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        indices.push(a[i], a[j], b[j], a[i], b[j], b[i]);
      }
    }
    // Top cap
    const topC = localPts.length / 3;
    const [yt, , zbt, zft] = profiles[0];
    localPts.push(0, yt, (zbt + zft) * 0.5);
    rgb.push(BRASS_HIGH[0], BRASS_HIGH[1], BRASS_HIGH[2]);
    isTabArr.push(isTab ? 1 : 0);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      indices.push(topC, rings[0][j], rings[0][i]);
    }
    // Bottom cap
    const botC = localPts.length / 3;
    const [yb, , zbb, zfb] = profiles[profiles.length - 1];
    localPts.push(0, yb, (zbb + zfb) * 0.5);
    rgb.push(BRASS_DARK[0], BRASS_DARK[1], BRASS_DARK[2]);
    isTabArr.push(isTab ? 1 : 0);
    const lastR = rings[rings.length - 1];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      indices.push(botC, lastR[i], lastR[j]);
    }
  };

  // Part 1: Sculpted chamfered brass slider carriage riding the zipper track
  emitBeveledBox(
    [
      [-6.8, 3.6, 0.2, 3.6],
      [-5.2, 4.6, 0.0, 5.0],
      [-1.0, 4.8, 0.0, 5.4],
      [3.4, 4.3, 0.0, 5.0],
      [6.4, 3.3, 0.2, 3.8],
    ],
    false,
    (_u, y, _z, rz) => {
      const isBridge = Math.abs(y) < 3.4 && rz > 0.65;
      if (isBridge) return mix3(BRASS_HIGH, BRASS_GOLD, 0.25);
      if (rz > 0.5) return mix3(BRASS_GOLD, BRASS_HIGH, y < 0 ? 0.55 : 0.2);
      if (rz < -0.4) return BRASS_INK;
      return mix3(BRASS_DARK, BRASS_GOLD, 0.35);
    }
  );

  // Part 2: Hinged teardrop metallic pull tab pivoting from (0, +1.5, +4.4)
  emitBeveledBox(
    [
      [1.2, 2.0, 3.6, 5.7],
      [4.5, 2.9, 3.6, 5.9],
      [10.0, 3.9, 3.6, 6.0],
      [16.4, 4.3, 3.6, 6.0],
      [20.6, 3.1, 3.8, 5.6],
      [22.6, 1.3, 4.1, 5.1],
    ],
    true,
    (_u, y, _z, rz) => {
      const hole = Math.abs(y - 14.2) < 3.0 && rz > 0.60;
      const rim = Math.abs(y - 14.2) < 4.5 && Math.abs(y - 14.2) >= 3.0 && rz > 0.65;
      if (hole) return BRASS_INK;
      if (rim) return BRASS_HIGH;
      if (rz > 0.55) return mix3(BRASS_GOLD, BRASS_HIGH, smooth((19 - y) / 14) * 0.68 + 0.16);
      if (rz < -0.4) return BRASS_DARK;
      return mix3(BRASS_DARK, BRASS_GOLD, 0.42);
    }
  );

  // Initial placement at closed top position (y = FEMALE_JACKET_ZIP_TOP_Y)
  const { z: z0 } = sampleFemaleJacketZipperCenter(FEMALE_JACKET_ZIP_TOP_Y);
  const restMeters = new Float32Array(localPts.length);
  for (let i = 0; i < localPts.length; i += 3) {
    restMeters[i] = localPts[i] * EXPERIMENT_UNIT;
    restMeters[i + 1] = (FEMALE_FLOOR - (FEMALE_JACKET_ZIP_TOP_Y + localPts[i + 1])) * EXPERIMENT_UNIT;
    restMeters[i + 2] = (z0 + localPts[i + 2]) * EXPERIMENT_UNIT;
  }

  return {
    slot: 'blazer',
    zone: 'Tronco',
    rest: restMeters,
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
    zipRole: 'slider',
    sliderLocal: Float32Array.from(localPts),
    sliderIsTab: Uint8Array.from(isTabArr),
  };
}

function buildBurgundyJacket(): FemaleMeshPieceDataV2[] {
  const startT = 0.0055; // Split-front zipper seam meeting cleanly at center when zipped closed!
  const rows = Array.from({ length: 76 }, (_, i) => i / 75);

  // Part A: Split-Front Zippered Cropped Jacket Torso (includes folded inner lining lip + painted interlocking brass teeth!)
  // u in [0, 1]: first 3 columns (u <= 0.038) fold back inside as dark tailored lining lip; remaining span t = startT -> 1.0
  const uCols = 84;
  const lipCols = 3;
  const lipCut = lipCols / uCols;

  const torso = buildZipperPanels('torso', uCols, rows, [1, -1], (u, v, sign) => {
    const isLip = u < lipCut;
    const lipT = isLip ? (lipCut - u) / lipCut : 0; // 0 at front edge -> 1 deep inside lining
    const outerU = isLip ? 0 : (u - lipCut) / (1 - lipCut);
    const t = mix(startT, 1.0, outerU);

    const approxX = clamp((t - startT) / 0.24) * 58;
    const upperFront = 274 + Math.max(0, 1 - (t - startT) / 0.14) * 5;
    const upperBack = 256 + 0.002 * approxX * approxX;
    const upper = mix(upperBack, upperFront, 1 - smooth((t - 0.34) / 0.36));
    const lower = 464;
    const y = mix(upper, lower, v);

    const pts = sampleSection(JACKET_RAILS, y);
    const [x0, z0] = curve2D(pts, t, false);
    const front = 1 - smooth((t - 0.36) / 0.38);

    // Folded inner facing lip behind the zipper edge so open flaps always show real thickness!
    if (isLip) {
      const xx = x0 + lipT * 7.5;
      const zz = z0 - 1.2 - lipT * 3.8;
      return [sign * xx, y, zz, mix3(ZIP_TAPE, JACKET_LINING, 0.35 + 0.65 * lipT), startT];
    }

    // Interlocking metallic brass zipper teeth + stitched dark zipper tape along t in [startT, 0.036]
    const dtEdge = t - startT;
    const isTeethZone = dtEdge < 0.011 && y >= FEMALE_JACKET_ZIP_TOP_Y - 2 && y <= FEMALE_JACKET_ZIP_BOT_Y + 2;
    const isTapeZone = !isTeethZone && dtEdge < 0.030;
    const teethWave = Math.sin(y * 1.48 + (sign > 0 ? 0 : Math.PI));
    const teethHit = isTeethZone && teethWave > -0.15;

    const hemRim = ridge((lower - y) / 2.2) * 0.72;
    const princessSeam = front * ridge((t - 0.165) / 0.008) * 0.42;
    const shoulderSeam = ridge((t - 0.56) * 90) * 0.32;
    const pocketWelt = front * ridge((y - 426) / 2.1) * smooth((0.18 - Math.abs(t - 0.17)) / 0.08) * (t > 0.11 && t < 0.24 ? 0.55 : 0);

    const teethRelief = teethHit ? 1.05 : isTeethZone ? 0.35 : isTapeZone ? 0.45 : 0.4;
    const len = Math.hypot(x0, z0) || 1;
    const xx = x0 + (x0 / len) * teethRelief;
    const zz = z0 + (z0 / len) * teethRelief;

    if (teethHit) {
      const spec = clamp((teethWave + 0.15) / 1.15);
      return [sign * xx, y, zz + 0.5, mix3(BRASS_GOLD, BRASS_HIGH, spec * 0.65), t];
    }
    if (isTeethZone) {
      return [sign * xx, y, zz, ZIP_INK, t];
    }
    if (isTapeZone) {
      const stitchLine = ridge((dtEdge - 0.025) / 0.0025) * (Math.sin(y * 0.92) > 0.1 ? 0.65 : 0.2);
      const tapeEdge = ridge((dtEdge - 0.0295) / 0.0022) * 0.8;
      let tc = mix3(ZIP_TAPE, JACKET_EDGE, clamp(tapeEdge));
      tc = mix3(tc, BRASS_DARK, clamp(stitchLine * 0.42));
      return [sign * xx, y, zz, tc, t];
    }

    // Painterly 2D anime highlights, bust shading & crisp seam folds
    const chestLit = front * ridge((x0 - 28) / 24) * ridge((y - 354) / 30) * 0.46;
    const underBustFold = front * ridge((y - 394) / 11) * smooth((42 - Math.abs(x0 - 26)) / 24) * 0.24;
    let col = mix3(JACKET_BASE, JACKET_HIGH, chestLit);
    col = mix3(
      col,
      JACKET_SHADE,
      clamp((1 - front) * 0.32 + smooth((x0 - 52) / 32) * 0.18 + shoulderSeam + underBustFold)
    );
    col = mix3(col, JACKET_EDGE, clamp(hemRim + princessSeam + pocketWelt));
    return [sign * xx, y, zz, col, t];
  });

  // Part B: Continuous 360° Stand/Folded Tailored Collar (flares smoothly into open anime lapels as zipper opens!)
  const collarRows = Array.from({ length: 18 }, (_, i) => i / 17);
  const collar = buildZipperPanels('collar', 68, collarRows, [1, -1], (u, v, sign) => {
    const t = mix(startT, 1.0, u);
    const isLapel = t < 0.22;
    const lapelStrength = isLapel ? smooth((0.22 - t) / 0.18) : 0;
    const yBase = isLapel ? mix(264, 276, lapelStrength) : mix(264, 256, smooth((t - 0.22) / 0.4));
    const collarWidth = isLapel ? mix(16, 20, lapelStrength) : mix(16, 18, smooth((t - 0.22) / 0.5));
    const fold = Math.sin(Math.PI * v);
    const y = yBase + v * collarWidth - fold * 4.0;

    const pts = sampleSection(JACKET_RAILS, clamp(y, 254, 464));
    const [x0, z0] = curve2D(pts, t, false);
    const rollOut = 3.0 * Math.sin(Math.PI * 0.78 * v) + 1.5;
    const len = Math.hypot(x0, z0) || 1;
    const xx = x0 + (x0 / len) * rollOut;
    const zz = z0 + (z0 / len) * rollOut;

    const edgeShade = ridge((1 - v) / 0.14) * 0.72 + ridge(v / 0.12) * 0.55;
    let col = mix3(JACKET_BASE, JACKET_HIGH, fold * 0.4);
    col = mix3(col, JACKET_EDGE, clamp(edgeShade));
    return [sign * xx, y, zz, col, t];
  });

  // Part C: Closed Shoulder-Head Sleeve Caps + Full Tailored Sleeves with Cuffs & Lining
  const sleeveOuterRows = Array.from({ length: 64 }, (_, i) => mix(274, 538, i / 63));
  const sleeveCuffSteps = [538.4, 535.0, 529.0, 520.0];
  const sleeveRows = [...sleeveOuterRows, ...sleeveCuffSteps];

  const sleeves = buildPanels('blazer', 'Braços', 44, sleeveRows, [1, -1], true, (t, yRaw, sign) => {
    const cuffIdx = sleeveCuffSteps.indexOf(yRaw);
    const isInner = cuffIdx >= 0;
    const y = isInner ? yRaw : yRaw;
    const pts = sampleSection(JACKET_SLEEVE_RAILS, clamp(y, 274, 538));

    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    cx /= pts.length;
    cz /= pts.length;
    const [bx, bz] = curve2D(pts, t, true);
    const vx = bx - cx;
    const vz = bz - cz;
    const vlen = Math.hypot(vx, vz) || 1;

    // Gentle shoulder-pad puff at crown (y = 274..304) + slim wrist taper
    const cuffBead = !isInner ? ridge((y - 534) / 2.4) * 0.8 : 0;
    const innerShrink = isInner ? mix(-1.8, -5.8, cuffIdx / 3) : 0;
    const push = cuffBead + innerShrink;
    const x = bx + (vx / vlen) * push;
    const z = bz + (vz / vlen) * push;

    if (isInner) {
      return [sign * x, y, z, JACKET_LINING];
    }

    const front = smooth((z + 16) / 36);
    const outer = smooth((x - cx) / 22);
    const cuffBtn = y > 518 && y < 532 && Math.abs(z + 6) < 4.5 && outer > 0.55;
    if (cuffBtn) return [sign * (x + 0.8), y, z, BRASS_DARK];

    let col = mix3(JACKET_BASE, JACKET_HIGH, front * 0.34 * outer + ridge((y - 305) / 24) * 0.24);
    col = mix3(col, JACKET_SHADE, clamp((1 - front) * 0.34 + smooth((y - 495) / 35) * 0.14));
    col = mix3(col, JACKET_EDGE, ridge((y - 536) / 1.8) * 0.72);
    return [sign * x, y, z, col];
  });

  // Closed domed sleeve-head caps sealing top shoulder opening (`y = 274`) so Topo never sees a hole!
  const capRows = Array.from({ length: 14 }, (_, i) => i / 13);
  const sleeveCaps = buildPanels('blazer', 'Braços', 44, capRows, [1, -1], true, (t, v, sign) => {
    const pts = sampleSection(JACKET_SLEEVE_RAILS, 274);
    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    cx /= pts.length;
    cz /= pts.length;
    const [bx, bz] = curve2D(pts, t, true);
    const x = mix(cx - 2, bx, v);
    const z = mix(cz, bz, v);
    const y = mix(266, 274, Math.pow(v, 0.7));
    return [sign * x, y, z, mix3(JACKET_HIGH, JACKET_BASE, v * 0.6)];
  });

  const slider = buildZipperSlider();
  return [torso, collar, slider, sleeves, sleeveCaps];
}

// =========================================================================
// 3. HIGH-WAISTED PLEATED A-LINE CHARCOAL SKIRT + CARAMEL BELT + SAFETY SHORTS
// =========================================================================
const SKIRT_RAILS: Array<[number, Array<[number, number]>]> = [
  [472, [[0, 42], [22, 41], [43, 34], [58, 16], [66, -6], [53, -34], [29, -39], [0, -41]]],
  [502, [[0, 46], [26, 45], [50, 39], [70, 21], [82, -7], [68, -46], [37, -51], [0, -52]]],
  [544, [[0, 56], [33, 55], [64, 48], [88, 25], [102, -9], [85, -58], [46, -64], [0, -65]]],
  [596, [[0, 68], [41, 67], [78, 57], [106, 28], [120, -10], [102, -68], [56, -75], [0, -76]]],
  [648, [[0, 79], [48, 77], [90, 66], [122, 31], [136, -10], [116, -77], [64, -85], [0, -86]]],
  [695, [[0, 88], [54, 86], [100, 72], [134, 34], [148, -10], [127, -84], [70, -93], [0, -94]]],
];

const SAFETY_SHORTS_PELVIS_RAILS: Array<[number, Array<[number, number]>]> = [
  [502, [[0, 44], [24, 43], [46, 36], [64, 18], [75, -6], [62, -41], [34, -47], [0, -48]]],
  [544, [[0, 47], [26, 46], [52, 40], [74, 21], [86, -8], [72, -50], [40, -56], [0, -58]]],
  [588, [[0, 48], [26, 47], [54, 43], [78, 23], [90, -8], [75, -54], [38, -58], [0, -58]]],
  [624, [[0, 24], [14, 41], [48, 46], [79, 25], [91, -7], [75, -53], [32, -49], [0, -24]]],
];

function buildPleatedSkirtAndShorts(): FemaleMeshPieceDataV2[] {
  // Part A: Pleated A-Line Skirt + High Waistband + Caramel Belt + Brass Buckle + Turned-In Hem
  const outerRows = Array.from({ length: 62 }, (_, i) => i / 61);
  const hemLipRows = [1.02, 1.05, 1.09];
  const allRows = [...outerRows, ...hemLipRows];

  const skirt = buildPanels('skort', 'Saia', 108, allRows, [1, -1], false, (t, vRaw, sign) => {
    const isLip = vRaw > 1;
    const lipT = isLip ? (vRaw - 1) / 0.09 : 0;
    const v = Math.min(1, vRaw);
    const y = isLip ? mix(695, 678, lipT) : mix(472, 695, v);
    const pts = sampleSection(SKIRT_RAILS, y);
    const [x0, z0] = curve2D(pts, t, false);

    // 16 crisp knife/box pleats fanning gradually down below waistband (y > 502)
    const pleatEnv = smooth((y - 500) / 36);
    const pleatPhase = t * 8 * Math.PI * 2; // 8 pleats per half = 16 clean pleats full circle
    const knifeSaw = Math.sin(pleatPhase) * 0.72 + Math.sin(pleatPhase * 2) * 0.24;
    const pleatAmp = (1.6 + 4.4 * smooth((y - 502) / 170)) * pleatEnv;

    const wbMask = 1 - smooth((y - 502) / 2.2);
    const beltMask = y >= 477 && y <= 496 ? 1 : 0;
    const isBeltLoop = y >= 473 && y <= 500 && (Math.abs(t - 0.16) < 0.016 || Math.abs(t - 0.62) < 0.016);
    const isBuckle = y >= 476 && y <= 497 && Math.abs(x0) < 11.5 && z0 > 24;
    const isBuckleInner = y >= 480 && y <= 493 && Math.abs(x0) < 7.0 && z0 > 24;

    const relief = isLip
      ? -4.2 * lipT + (1 - lipT * 0.55) * knifeSaw * pleatAmp
      : wbMask * 1.1 +
        (beltMask ? 1.5 : 0) +
        (isBeltLoop ? 1.9 : 0) +
        (isBuckle && !isBuckleInner ? 2.6 : 0) +
        knifeSaw * pleatAmp;

    const len = Math.hypot(x0, z0) || 1;
    const xx = Math.max(0, x0 + (x0 / len) * relief);
    const zz = z0 + (z0 / len) * relief;

    if (isLip) {
      return [sign * xx, y, zz, mix3(SKIRT_SHADE, SKIRT_LINE, 0.45 + 0.55 * lipT)];
    }
    if (isBuckle && !isBuckleInner) {
      return [sign * xx, y, zz, BRASS_GOLD];
    }
    if (beltMask || isBeltLoop) {
      const edgeDark = ridge((y - 477) / 1.4) + ridge((y - 496) / 1.4);
      return [sign * xx, y, zz, mix3(BELT_BASE, BELT_SHADE, clamp(edgeDark * 0.55 + (z0 < 0 ? 0.32 : 0)))];
    }

    const front = smooth((z0 + 22) / 68);
    const pleatRidge = Math.max(0, knifeSaw) * pleatEnv;
    const pleatCrease = Math.max(0, -knifeSaw) * pleatEnv;
    const hemStitch = ridge((692 - y) / 2.0) * 0.68;

    let col = mix3(SKIRT_BASE, SKIRT_HIGH, front * 0.25 + pleatRidge * 0.34);
    col = mix3(col, SKIRT_SHADE, clamp((1 - front) * 0.34 + pleatCrease * 0.65));
    col = mix3(col, SKIRT_LINE, clamp(hemStitch + ridge((y - 501.5) / 1.8) * 0.65));
    return [sign * xx, y, zz, col];
  });

  // Part B: Built-in dark charcoal safety shorts under the pleated skirt (Pernas)
  const shortRows = Array.from({ length: 30 }, (_, i) => mix(502, 624, i / 29));
  const safetyShorts = buildPanels('skort', 'Pernas', 56, shortRows, [1, -1], false, (t, y, sign) => {
    const pts = sampleSection(SAFETY_SHORTS_PELVIS_RAILS, y);
    const [x, z] = curve2D(pts, t, false);
    return [sign * x, y, z, SKIRT_SHADE];
  });

  const gussetRows = Array.from({ length: 8 }, (_, i) => i / 7);
  const gusset = buildPanels('skort', 'Pernas', 12, gussetRows, [1, -1], false, (u, v, sign) => {
    const x = mix(0, 12, v);
    const z = mix(24, -24, u);
    const y = mix(622, 624, v) + Math.sin(Math.PI * u) * 3.5;
    return [sign * x, y, z, SKIRT_LINE];
  });

  return [skirt, safetyShorts, gusset];
}

// =========================================================================
// 4. ESPRESSO LEATHER CHELSEA ANKLE BOOTS (Grounded flat on FEMALE_FLOOR = 1092)
// =========================================================================
function buildChelseaBoots(): FemaleMeshPieceDataV2 {
  const footYaw = -0.075;
  const cy = Math.cos(footYaw);
  const sy = Math.sin(footYaw);
  const anklePivotX = 56.0;
  const anklePivotZ = -8.0;

  const xformBoot = (x: number, y: number, z: number): [number, number, number] => {
    const blend = smooth((y - 1014) / 30);
    const dx = x - anklePivotX;
    const dz = z - anklePivotZ;
    return [x + blend * (dx * cy - dz * sy - dx), y, z + blend * (dx * sy + dz * cy - dz)];
  };

  // Closed sleek Chelsea boot cross-sections from cuff (y = 936) down to sole (y = 1092)
  // Centered tightly over Aria's ankle (x = 45..69, z = -26..+12) & foot (x = 38..87, z = -39..+90)
  const bootSections: Array<[number, Array<[number, number]>]> = [
    [936, [[42, -14], [46, -2], [53, 5], [59, 8], [65, 5], [71, -2], [75, -14], [67, -33], [49, -32]]],
    [972, [[42, -13], [46, -1], [53, 6], [59, 9], [65, 6], [70, -1], [74, -13], [66, -32], [49, -31]]],
    [1014, [[41, -11], [45, 2], [52, 10], [58, 13], [65, 10], [70, 2], [74, -11], [65, -31], [48, -30]]],
    [1044, [[40, -6], [44, 12], [51, 24], [58, 29], [66, 24], [73, 12], [78, -6], [67, -36], [47, -35]]],
    [1066, [[38, 2], [41, 32], [49, 54], [58, 63], [68, 54], [76, 32], [83, 2], [69, -38], [46, -37]]],
    [1080, [[37, 8], [40, 48], [48, 78], [58, 89], [69, 78], [78, 48], [85, 8], [70, -40], [45, -39]]],
    [1086, [[37, 10], [40, 50], [48, 81], [58, 92], [69, 81], [78, 50], [85, 10], [70, -40], [45, -39]]],
    [1092, [[38, 10], [41, 48], [49, 77], [58, 88], [68, 77], [77, 48], [84, 10], [69, -39], [46, -38]]],
  ];

  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const nU = 44;
  const vSteps = Array.from({ length: 62 }, (_, i) => mix(936, 1092, i / 61));

  for (const side of [1, -1]) {
    let prior: number[] | null = null;
    const collarRim: number[] = [];
    const topPts = sampleSection(bootSections, 936);
    let tcx = 0;
    let tcz = 0;
    for (const [px, pz] of topPts) {
      tcx += px;
      tcz += pz;
    }
    tcx /= topPts.length;
    tcz /= topPts.length;

    for (let i = 0; i < nU; i++) {
      const [bx, bz] = curve2D(topPts, i / nU, true);
      const ix = mix(bx, tcx, 0.24);
      const iz = mix(bz, tcz, 0.24);
      const [wx, wy, wz] = xformBoot(ix, 940, iz);
      const k = xyz.length / 3;
      xyz.push(side * wx, wy, wz);
      rgb.push(BOOT_SOLE[0], BOOT_SOLE[1], BOOT_SOLE[2]);
      collarRim.push(k);
    }
    prior = collarRim;

    let lastRow: number[] = [];
    for (const y of vSteps) {
      const pts = sampleSection(bootSections, y);
      const row: number[] = [];
      for (let i = 0; i < nU; i++) {
        const [bx, bz] = curve2D(pts, i / nU, true);
        const isSole = y > 1081;
        const soleBump = isSole && y < 1090 ? 1.2 : 0;
        const dxC = bx - 58;
        const dzC = bz - 15;
        const dl = Math.hypot(dxC, dzC) || 1;
        const [wx, wy, wz] = xformBoot(bx + (dxC / dl) * soleBump, y, bz + (dzC / dl) * soleBump);

        const front = smooth((bz + 16) / 86);
        const toeLit = smooth((bz - 36) / 52) * smooth((1084 - y) / 24) * 0.56;
        // Rounded U-shaped Chelsea elastic side gusset panel
        const goreDist = Math.hypot((bz + 9) / 8.5, Math.max(0, y - 996) / 28);
        const goreMask =
          (Math.abs(bx - 42) < 7.5 || Math.abs(bx - 74) < 7.5) && y >= 952
            ? smooth((1.05 - goreDist) / 0.22)
            : 0;
        const cuffLine = ridge((y - 938) / 2.2) * 0.65;
        const soleWelt = ridge((y - 1081.5) / 1.4) * 0.85;
        const pullTab = y >= 930 && y <= 954 && bz < -29 && Math.abs(bx - 58) < 4.5;

        let col: [number, number, number];
        if (isSole) {
          col = BOOT_SOLE;
        } else if (pullTab) {
          col = BOOT_GORE;
        } else {
          col = mix3(BOOT_BASE, BOOT_HIGH, toeLit + front * 0.14);
          col = mix3(col, BOOT_SHADE, clamp((1 - front) * 0.34 + cuffLine + soleWelt));
          if (goreMask > 0.01) {
            const rib = 0.5 + 0.5 * Math.sin(bz * 1.5);
            const goreCol = mix3(BOOT_SHADE, BOOT_GORE, 0.65 + rib * 0.25);
            col = mix3(col, goreCol, goreMask * 0.88);
          }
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

    const [sx, syF, sz] = xformBoot(58, 1092, 18);
    const centerIdx = xyz.length / 3;
    xyz.push(side * sx, syF, sz);
    rgb.push(BOOT_SOLE[0], BOOT_SOLE[1], BOOT_SOLE[2]);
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

export function buildFemaleWardrobeV2Data(): FemaleMeshPieceDataV2[] {
  return [...buildMockNeckTop(), ...buildBurgundyJacket(), ...buildPleatedSkirtAndShorts(), buildChelseaBoots()];
}

// Smooth A-line pleated skirt drape during Walk stride & Seated lap drape
const FEMALE_LAP_PROFILE: Array<[number, number, number, number, number]> = [
  [474, 0.664, -0.282, 0.652, -0.402],
  [512, 0.654, -0.244, 0.620, -0.392],
  [554, 0.646, -0.184, 0.588, -0.342],
  [602, 0.638, -0.106, 0.562, -0.270],
  [650, 0.628, -0.020, 0.540, -0.192],
  [695, 0.614, 0.056, 0.518, -0.118],
];

function drapeFemalePleatedSkirt(rest: Float32Array, out: Float32Array, m: MotionSample) {
  const reach = Math.max(m.feet[0][0], m.feet[1][0], 0);
  const trail = Math.min(m.feet[0][0], m.feet[1][0], 0);
  const walking = Math.abs(reach) > 0.001 || Math.abs(trail) > 0.001;
  if (!walking && m.sit <= 0.0005) return;

  for (let i = 0; i < out.length; i += 3) {
    const y = FEMALE_FLOOR - rest[i + 1] / EXPERIMENT_UNIT;
    if (y < 498) continue;
    const x = rest[i];
    const z = rest[i + 2];
    const hem = smooth((y - 504) / 184);
    const front = smooth((z + 0.02) / 0.14);

    if (walking && m.sit <= 0.0005) {
      const sway = hem * (reach * front + trail * (1 - front)) * 0.72;
      const targetZ = m.travel - m.back + z + sway;
      const targetY = rest[i + 1] - m.drop * (1 - hem * 0.4);
      const blend = smooth((y - 502) / 72) * 0.68;
      out[i] = mix(out[i], x, blend * 0.35);
      out[i + 1] = mix(out[i + 1], targetY, blend);
      out[i + 2] = mix(out[i + 2], targetZ, blend);
    }

    if (m.sit > 0.0005) {
      let j = 1;
      while (j < FEMALE_LAP_PROFILE.length - 1 && y > FEMALE_LAP_PROFILE[j][0]) j++;
      const a = FEMALE_LAP_PROFILE[j - 1];
      const b = FEMALE_LAP_PROFILE[j];
      const t = clamp((y - a[0]) / Math.max(0.0001, b[0] - a[0]));
      const at = (col: number) => mix(a[col], b[col], t);
      const q = smooth(clamp((z + 0.02) / (0.142 + 0.02 * hem), 0, 1));
      const targetY = mix(at(3), at(1), q);
      const targetZ = mix(at(4), at(2), q);
      const sitBlend = m.sit * smooth((y - 498) / 48);
      out[i] *= 1 + sitBlend * hem * 0.06;
      out[i + 1] = mix(out[i + 1], targetY, sitBlend);
      out[i + 2] = mix(out[i + 2], targetZ, sitBlend);
    }
  }
}

// Real-time zero-GC procedural zipper opening + elastic fabric tug deformation for jacket torso & collar flaps!
function deformZipperFlaps(
  p: FemaleMeshPieceDataV2,
  workRest: Float32Array,
  zipOpen: number,
  zipFlutter: number,
  pullTilt: number
) {
  const rest = p.rest;
  if (zipOpen <= 0.0005 && Math.abs(zipFlutter) <= 0.0005 && pullTilt <= 0.001) {
    workRest.set(rest);
    return;
  }
  const zipT = p.zipT!;
  const zipYArr = p.zipY!;
  const zipSign = p.zipSign!;
  const isCollar = p.zipRole === 'collar';
  const curZipY = mix(FEMALE_JACKET_ZIP_TOP_Y, FEMALE_JACKET_ZIP_BOT_Y, zipOpen);
  const bottomRelease = smooth((zipOpen - 0.86) / 0.14);
  const vCount = rest.length / 3;

  for (let i = 0, j = 0; i < vCount; i++, j += 3) {
    const t = zipT[i];
    if (t >= 0.44) {
      workRest[j] = rest[j];
      workRest[j + 1] = rest[j + 1];
      workRest[j + 2] = rest[j + 2];
      continue;
    }
    const y = zipYArr[i];
    const sign = zipSign[i];

    // Crisp V-opening strictly above the zipper slider, plus smooth bottom hem parting at full unzip!
    const aboveSlider = smooth((curZipY - y) / 44);
    const nearSlider = smooth((curZipY + 14 - y) / 36) * 0.14;
    const openZone = clamp(aboveSlider + nearSlider * zipOpen + bottomRelease * 0.90, 0, 1);

    // Local elastic cloth stretch right around the moving zipper slider when fingers tug the pull tab!
    const dySlider = y - curZipY;
    const sliderField =
      pullTilt > 0.001
        ? pullTilt * Math.exp(-(dySlider * dySlider) / (34 * 34)) * Math.pow(1 - smooth((t - 0.005) / 0.24), 1.4)
        : 0;

    if (openZone <= 0.0005 && sliderField <= 0.0005) {
      workRest[j] = rest[j];
      workRest[j + 1] = rest[j + 1];
      workRest[j + 2] = rest[j + 2];
      continue;
    }

    const edgeW = Math.pow(1 - smooth((t - 0.005) / 0.37), 1.32);
    const lapelRollW = Math.pow(1 - smooth((t - 0.005) / 0.16), 1.55);
    const upperFlare = smooth((382 - y) / 108);
    const collarBoost = isCollar ? 1.08 : 1.0;

    // Lateral parting across chest + waist (wider near collarbone/bust for stylish anime V-lapel reveal!)
    const flutterX = zipFlutter * 6.5 * openZone * edgeW;
    const tugPinchX = -sign * sliderField * 2.2;
    const dxUnits = sign * openZone * edgeW * collarBoost * (24.0 + 13.5 * upperFlare) + sign * flutterX + tugPinchX;

    // Forward lapel peel + elastic outward tenting of burgundy fabric right around the pulled slider!
    const bustClearZ = 4.6 * smooth((400 - y) / 90) * openZone * edgeW;
    const lapelPeelZ = (5.4 + 3.2 * upperFlare) * openZone * lapelRollW;
    const sideWrapZ = -3.8 * openZone * Math.pow(smooth((t - 0.08) / 0.28), 1.2) * (1 - smooth((t - 0.34) / 0.10));
    const elasticTugZ = sliderField * 5.2;
    const dzUnits = bustClearZ + lapelPeelZ + sideWrapZ + elasticTugZ + Math.abs(zipFlutter) * 3.0 * lapelRollW;

    // Downward elastic fabric stretch + gravity settle
    const dyUnits = openZone * lapelRollW * (1.8 + 1.4 * upperFlare) + sliderField * 2.6;

    workRest[j] = rest[j] + dxUnits * EXPERIMENT_UNIT;
    workRest[j + 1] = rest[j + 1] - dyUnits * EXPERIMENT_UNIT;
    workRest[j + 2] = rest[j + 2] + dzUnits * EXPERIMENT_UNIT;
  }
}

// Real-time zero-GC placement & hinged tilt of the 3D brass zipper slider + teardrop pull tab!
function deformZipperSlider(
  p: FemaleMeshPieceDataV2,
  workRest: Float32Array,
  zipOpen: number,
  pullTilt: number
): number {
  const local = p.sliderLocal!;
  const isTab = p.sliderIsTab!;
  const curY = mix(FEMALE_JACKET_ZIP_TOP_Y, FEMALE_JACKET_ZIP_BOT_Y, zipOpen);
  const { z: curZ, slopePitch } = sampleFemaleJacketZipperCenter(curY);

  // When fully unzipped (> 88%), slider slides onto right front hem edge cleanly as the bottom unhooks
  const bottomUnhook = smooth((zipOpen - 0.88) / 0.12);
  const sliderX = -bottomUnhook * 24.0;
  const sliderZ = curZ + 1.6 + bottomUnhook * 4.2;

  const cs = Math.cos(slopePitch);
  const sn = Math.sin(slopePitch);

  // Pull tab hinge pivot in slider-local coordinates: (0, +1.5, +4.4) — exact match to sampleFemaleJacketZipperTabCenter!
  const tabAngle = mix(0.12, 1.26, clamp(pullTilt, 0, 1));
  const ct = Math.cos(tabAngle);
  const st = Math.sin(tabAngle);
  const pvY = 1.5;
  const pvZ = 4.4;

  const vCount = local.length / 3;
  for (let i = 0, j = 0; i < vCount; i++, j += 3) {
    let lx = local[j];
    let ly = local[j + 1];
    let lz = local[j + 2];

    if (isTab[i] === 1) {
      // Hinge teardrop tab forward (+Z) as fingers pinch & pull it outward!
      const ry = ly - pvY;
      const rz = lz - pvZ;
      ly = pvY + ry * ct - rz * st;
      lz = pvZ + ry * st + rz * ct;
    }

    // Align carriage tangent to chest/waist surface slope
    const sy = ly * cs - lz * sn;
    const sz = ly * sn + lz * cs;

    workRest[j] = (sliderX + lx) * EXPERIMENT_UNIT;
    workRest[j + 1] = (FEMALE_FLOOR - (curY + sy)) * EXPERIMENT_UNIT;
    workRest[j + 2] = (sliderZ + sz) * EXPERIMENT_UNIT;
  }
  return curY;
}

export function bindFemaleWardrobeV2(
  scene: THREE.Scene,
  piecesData: FemaleMeshPieceDataV2[],
  armGuide: ExperimentArmGuide,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0,
  faceOffsetY = 0
): BoundFemaleWardrobeV2Piece[] {
  return piecesData.map((p) => {
    const out = p.rest.slice();
    const workRest = p.zipRole ? p.rest.slice() : p.rest;
    const mesh = createPigmentMesh(out, p.colors, p.indices);
    mesh.name = `${p.slot} · ${p.zone}${p.zipRole ? ` (${p.zipRole})` : ''}`;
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
        const effZip = clamp(movement.zipOpen ?? state.zipOpen ?? 0, 0, 1);
        if (p.zipRole === 'torso' || p.zipRole === 'collar') {
          deformZipperFlaps(p, workRest, effZip, movement.zipFlutter ?? 0, movement.zipPullTilt ?? 0);
          rig.pose(state, workRest, out, movement);
        } else if (p.zipRole === 'slider') {
          const curY = deformZipperSlider(p, workRest, effZip, movement.zipPullTilt ?? 0);
          rig.rebindSpineY(curY);
          rig.pose(state, workRest, out, movement);
        } else {
          rig.pose(state, p.rest, out, movement);
        }
        if (p.zone === 'Saia') drapeFemalePleatedSkirt(p.rest, out, movement);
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
