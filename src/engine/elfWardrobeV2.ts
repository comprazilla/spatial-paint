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

export type ElfWardrobeSlot = 'top' | 'shorts' | 'bracelet' | 'boots';

export interface ElfMeshPieceData {
  slot: ElfWardrobeSlot;
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundElfWardrobePiece {
  slot: ElfWardrobeSlot;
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

// Calibrated RGB palette sampled directly from Elf Sheet 2 (elf_outfit_fresh_vertical_1797301239673.jpg)
const SHIRT: [number, number, number] = [148, 174, 134];
const SHIRT_HIGH: [number, number, number] = [174, 200, 160];
const SHIRT_SHADE: [number, number, number] = [110, 136, 98];
const SHIRT_TRIM: [number, number, number] = [80, 104, 70];

const SKORT: [number, number, number] = [95, 92, 62];
const SKORT_HIGH: [number, number, number] = [120, 116, 81];
const SKORT_SHADE: [number, number, number] = [64, 61, 39];
const SKORT_LINE: [number, number, number] = [44, 42, 26];

const BRACELET: [number, number, number] = [110, 74, 52];
const BRACELET_HIGH: [number, number, number] = [144, 104, 76];
const BRACELET_DARK: [number, number, number] = [70, 44, 28];

const BOOT: [number, number, number] = [125, 86, 61];
const BOOT_HIGH: [number, number, number] = [156, 114, 86];
const BOOT_SHADE: [number, number, number] = [86, 56, 38];
const BOOT_LINING: [number, number, number] = [56, 36, 26];
const BOOT_SOLE: [number, number, number] = [58, 40, 31];

const ELF_FLOOR = 1092;

// Catmull-Rom curve evaluator matching gerador-v2/viewer.js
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

// Anatomical torso rails matching Elf Sheet 1 mannequin body (positive X half, front -> side -> back)
const TORSO_RAILS: Array<[number, Array<[number, number]>]> = [
  [284, [[0, 20], [10, 18], [19, 11], [23, 4], [27, -7], [22, -26], [0, -34]]],
  [297, [[0, 25], [15, 23], [31, 20], [45, 12], [58, -9], [47, -30], [0, -40]]],
  [310, [[0, 30], [19, 29], [42, 22], [62, 12], [75, -11], [53, -36], [0, -45]]],
  [333, [[0, 45], [24, 43], [47, 31], [64, 16], [74, -10], [61, -37], [0, -51]]],
  [356, [[0, 58], [24, 65], [47, 57], [63, 34], [68, -6], [58, -37], [0, -53]]],
  [387, [[0, 71], [28, 84], [51, 76], [67, 52], [71, 5], [59, -31], [0, -46]]],
  [402, [[0, 68], [28, 79], [51, 71], [66, 47], [70, 5], [58, -31], [0, -42]]],
  [429, [[0, 70], [23, 66], [44, 53], [56, 34], [61, 7], [51, -23], [0, -32]]],
  [468, [[0, 64], [21, 62], [39, 51], [50, 32], [55, 11], [44, -13], [0, -21]]],
  [506, [[0, 66], [24, 63], [44, 54], [58, 34], [66, 8], [53, -22], [0, -34]]],
  [542, [[0, 64], [29, 60], [54, 50], [71, 28], [82, -2], [65, -39], [0, -54]]],
  [561, [[0, 62], [29, 59], [58, 45], [78, 25], [88, -6], [70, -46], [0, -61]]],
  [578, [[0, 58], [28, 55], [54, 43], [72, 24], [83, -9], [65, -53], [0, -62]]],
  [599, [[0, 53], [18, 50], [35, 38], [47, 19], [56, -8], [47, -52], [0, -56]]],
  [616, [[0, 40], [9, 39], [15, 35], [22, 22], [25, 1], [20, -30], [0, -39]]],
];

// Upper arm & forearm anatomical rails before Elf open A-pose rotation (0.195 rad around [76, 326])
const ARM_RAILS: Array<[number, Array<[number, number]>]> = [
  [299, [[57, 0], [59, 3], [61, 5], [63, 2], [65, 0], [63, -7], [59, -6]]],
  [309, [[53, 0], [59, 15], [71, 20], [82, 10], [88, -3], [80, -24], [62, -21]]],
  [335, [[58, 2], [65, 19], [80, 29], [96, 19], [101, -3], [88, -36], [67, -30]]],
  [362, [[69, 4], [75, 20], [86, 28], [99, 16], [105, -6], [94, -32], [77, -26]]],
  [388, [[73, 2], [78, 18], [90, 25], [103, 14], [109, -7], [97, -29], [80, -24]]],
  [396, [[74, 1], [79, 18], [91, 24], [104, 13], [110, -7], [98, -28], [81, -23]]],
];

const WRIST_RAILS: Array<[number, Array<[number, number]>]> = [
  [534, [[119, 13], [127, 26], [137, 30], [147, 24], [153, 12], [145, -6], [129, -3]]],
  [554, [[128, 16], [135, 29], [145, 33], [155, 27], [160, 16], [152, 0], [138, 2]]],
  [566, [[134, 20], [141, 32], [150, 35], [160, 29], [165, 19], [157, 4], [143, 6]]],
  [578, [[140, 24], [146, 35], [155, 36], [164, 31], [169, 21], [161, 9], [148, 10]]],
];

// Bifurcated shorts anatomical rails (waist -> pelvis -> upper thigh opening, matching Elf Sheet 1 legs)
const SHORTS_RAILS: Array<[number, Array<[number, number]>]> = [
  [500, [[0, 68], [24, 65], [44, 56], [58, 36], [66, 9], [53, -23], [27, -33], [0, -35]]],
  [524, [[0, 67], [27, 63], [50, 53], [66, 32], [75, 3], [60, -32], [32, -44], [0, -46]]],
  [552, [[0, 64], [29, 60], [56, 48], [76, 27], [86, -4], [69, -44], [38, -57], [0, -59]]],
  [578, [[0, 58], [28, 56], [56, 46], [82, 27], [93, -7], [77, -54], [42, -62], [0, -63]]],
  [602, [[0, 44], [18, 49], [50, 51], [86, 30], [100, -5], [82, -64], [38, -58], [0, -48]]],
  [612, [[0, 8], [16, 43], [50, 52], [87, 31], [101, -4], [83, -63], [36, -55], [0, -14]]],
  [628, [[13, 3], [27, 41], [59, 53], [93, 32], [106, -4], [87, -60], [38, -54], [13, 3]]],
  [656, [[17, 1], [31, 41], [61, 53], [94, 32], [107, -5], [88, -49], [40, -47], [17, 1]]],
  [674, [[21, 1], [35, 40], [62, 51], [93, 32], [105, -4], [87, -46], [42, -43], [21, 1]]],
];

const ARM_ANGLE = 0.195;
const ARM_CA = Math.cos(ARM_ANGLE);
const ARM_SA = Math.sin(ARM_ANGLE);
function rotArm(x: number, y: number, z: number): [number, number, number] {
  if (y <= 326) return [x, y, z];
  const rx = x - 76;
  const ry = y - 326;
  return [76 + rx * ARM_CA + ry * ARM_SA, 326 - rx * ARM_SA + ry * ARM_CA, z - 8 * Math.min(1, (y - 326) / 256)];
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
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? ELF_FLOOR - v : v));
}

// Welded panel builder matching gerador-v2/casual.js (shared vertices along centerline / seam)
function buildPanels(
  slot: ElfWardrobeSlot,
  zone: string,
  n: number,
  rows: number[],
  sides: number[],
  closedLoop: boolean,
  pointFn: (t: number, v: number, sign: number) => [number, number, number, [number, number, number]]
): ElfMeshPieceData {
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

// 1. Sage Green Short-Sleeve T-Shirt (Torso + Short Sleeves)
function buildTop(): ElfMeshPieceData[] {
  const torsoRows = Array.from({ length: 84 }, (_, i) => i / 83);
  const torso = buildPanels('top', 'Tronco', 76, torsoRows, [1, -1], false, (t, v, sign) => {
    const side = smooth(t / 0.56) * (1 - smooth((t - 0.56) / 0.44));
    const front = 1 - smooth((t - 0.36) / 0.44);
    const approxX = side * 72;
    const upperFront = 315 - 0.0145 * approxX * approxX;
    const upperBack = 291 - 0.007 * approxX * approxX;
    const upper = Math.max(286, mix(upperBack, upperFront, front));
    const lower = 504;
    const y = mix(upper, lower, v);

    const pts = sampleSection(TORSO_RAILS, y);
    // Bridge the sternum valley slightly so fabric drapes like a real knit tee
    const bridge = smooth((y - 344) / 26) * (1 - smooth((y - 404) / 22));
    const bridged: Array<[number, number]> = pts.map(([px, pz], idx) => [
      px,
      idx === 0 ? mix(pz, Math.max(pz, pts[1][1] - 4.5), bridge) : pz,
    ]);
    const [x, z] = curve2D(bridged, t, false);
    const maxX = Math.max(1, ...pts.map((p) => p[0]));
    const a = x / maxX;

    const uDist = y - upper;
    const bDist = lower - y;
    const collarRib = ridge((uDist - 2.2) / 1.9);
    const seamLine = ridge((t - 0.62) * 110);
    const waistGather = ridge((y - 486) / 11) * (0.38 + 0.25 * Math.sin(sign * x * 0.17));
    const shoulderBoost = smooth((338 - y) / 38) * smooth((t - 0.22) / 0.30) * (1 - smooth((t - 0.78) / 0.22)) * 3.6;
    const easeOut = 3.5 + shoulderBoost + collarRib * 0.65 + seamLine * 0.35 + waistGather * 0.65;
    const len = Math.hypot(x, z) || 1;
    const xx = x + (x / len) * easeOut;
    const zz = z + (z / len) * easeOut;

    const bustLit = front * ridge((x - 26) / 23) * ridge((y - 368) / 25) * 0.58;
    const underBust = front * ridge((y - 406) / 16) * smooth((52 - x) / 26) * 0.44;
    const trim = clamp(collarRib * 0.62 + ridge((bDist - 1.6) / 1.8) * 0.48 + seamLine * 0.38);
    let col = mix3(SHIRT, SHIRT_HIGH, bustLit);
    col = mix3(col, SHIRT_SHADE, clamp(underBust + waistGather * 0.42 + side * 0.24 + (1 - front) * 0.16));
    col = mix3(col, SHIRT_TRIM, trim * 0.85);
    return [sign * xx, y, zz, col];
  });

  // Short sleeves covering upper arms (uy = 301..391), hidden when arms are hidden
  const sleeveRows = Array.from({ length: 42 }, (_, i) => mix(301, 391, i / 41));
  const sleeves = buildPanels('top', 'Braços', 44, sleeveRows, [1, -1], true, (t, uy, sign) => {
    const pts = sampleSection(ARM_RAILS, uy);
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
    const hemFlare = smooth((uy - 368) / 22) * 1.1;
    const infl = (uy < 316 ? 2.8 : 3.7) + hemFlare;
    const [rx, ry, rz] = rotArm(bx + (vx / vlen) * infl, uy, bz + (vz / vlen) * infl);

    const front = smooth((rz + 14) / 38);
    const shoulderLit = ridge((uy - 334) / 28) * front * 0.46;
    const hemLine = ridge((389.5 - uy) / 2.2) * 0.72;
    let col = mix3(SHIRT, SHIRT_HIGH, shoulderLit);
    col = mix3(col, SHIRT_SHADE, clamp((1 - front) * 0.34 + smooth((uy - 355) / 35) * 0.14));
    col = mix3(col, SHIRT_TRIM, hemLine);
    return [sign * rx, ry, rz, col];
  });

  return [torso, sleeves];
}

// 2. Olive Asymmetric Wrap Skort (Fitted Shorts with Pockets + Continuous 3D Front Wrap Skirt Flap)
function buildSkort(): ElfMeshPieceData[] {
  const shortRows = Array.from({ length: 76 }, (_, i) => mix(500, 673, i / 75));
  const shorts = buildPanels('shorts', 'Pernas', 80, shortRows, [1, -1], false, (t, v, sign) => {
    const pts = sampleSection(SHORTS_RAILS, v);
    const [x, z] = curve2D(pts, t, false);
    const maxX = Math.max(1, pts[4][0]);
    const a = x / maxX;
    const front = smooth((z + 22) / 52);
    const back = 1 - smooth((z + 26) / 26);
    const outer = smooth((x - 32) / 48);

    const inseamLift = 9 * smooth((28 - x) / 18) * smooth((v - 612) / 55);
    const y = v - inseamLift;

    // Raised 3D back patch pockets & curved side slash pocket relief
    let backPocketRelief = 0;
    let backPocketLine = 0;
    if (z < -22 && v >= 552 && v <= 616 && x >= 18 && x <= 58) {
      const botY = 610 - Math.abs(x - 38) * 0.34;
      const dist = Math.max(Math.abs(x - 38) - 18, Math.max(555 - v, v - botY));
      backPocketRelief = back * smooth((1.5 - dist) / 2.4) * 1.15;
      backPocketLine = back * ridge(dist / 1.55) * 0.85;
    }

    let sidePocketLine = 0;
    if (x > 52 && v >= 522 && v <= 586 && z > -24 && z < 38) {
      const pT = clamp((v - 524) / 58);
      const zCurve = 26 - 38 * Math.pow(pT, 0.78);
      sidePocketLine = ridge((z - zCurve) / 2.3) * smooth((x - 52) / 12) * 0.80;
    }

    const waistBand = 1 - smooth((v - 523) / 2.2);
    const wbLines = ridge((v - 501.5) / 1.6) * 0.65 + ridge((v - 523.5) / 1.6) * 0.72;
    const hemLine = ridge((671 - v) / 2.2) * 0.60;
    const sideSeam = ridge((t - 0.56) * 115) * 0.45;

    const easeOut = 3.9 + waistBand * 0.6 + backPocketRelief + sideSeam * 0.3;
    const len = Math.hypot(x, z) || 1;
    const xx = x + (x / len) * easeOut * (v > 616 && x < 24 ? 0.35 : 1);
    const zz = z + (z / len) * easeOut * smooth(Math.abs(z) / 14);

    let col = mix3(SKORT, SKORT_HIGH, front * 0.24 * (1 - outer * 0.5) + backPocketRelief * 0.10);
    col = mix3(col, SKORT_SHADE, clamp((1 - front) * 0.32 + outer * 0.22 + (waistBand > 0.5 ? 0.14 : 0) + (1 - a) * 0.08));
    col = mix3(col, SKORT_LINE, clamp(wbLines + hemLine + sidePocketLine + backPocketLine + sideSeam));
    return [sign * xx, y, zz, col];
  });

  // 3D Continuous Asymmetric Front Wrap Skirt Flap (zone: 'Saia')
  const flapRails: Array<[number, Array<[number, number]>]> = [
    [501, [[-70, 8], [-58, 46], [-32, 64], [0, 71.5], [30, 65], [58, 46], [70, 8]]],
    [524, [[-79, 5], [-68, 46], [-37, 66], [0, 73.5], [34, 67], [68, 46], [79, 5]]],
    [554, [[-92, 2], [-79, 48], [-44, 68], [0, 74.5], [40, 69], [79, 48], [92, 2]]],
    [590, [[-102, 0], [-88, 51], [-50, 71], [0, 75.5], [46, 72], [88, 51], [102, 0]]],
    [632, [[-110, 0], [-96, 54], [-56, 73], [0, 77.0], [52, 74], [96, 54], [110, 0]]],
    [674, [[-117, 2], [-103, 58], [-61, 75], [0, 78.5], [58, 76], [103, 58], [117, 2]]],
    [686, [[-119, 3], [-105, 59], [-63, 76], [0, 79.0], [60, 77], [105, 59], [119, 3]]],
  ];

  const flapU = 92;
  const flapV = 66;
  const fXyz: number[] = [];
  const fRgb: number[] = [];
  const fIdx: number[] = [];
  for (let iv = 0; iv <= flapV; iv++) {
    const fv = iv / flapV;
    const yBase = mix(501, 684, fv);
    const seamT = clamp((yBase - 524) / (684 - 524));
    const xSeam = 36 - 18 * seamT;
    const pts = sampleSection(flapRails, yBase);
    for (let iu = 0; iu <= flapU; iu++) {
      const fu = iu / flapU;
      const [x, zBase] = curve2D(pts, fu, false);
      const isMainFlap = x <= xSeam;
      const mainHemY = 673 + 11 * smooth((x + 95) / 115);
      const underHemY = 670 - 2 * smooth((x - xSeam) / 60);
      const hemY = isMainFlap ? mainHemY : underHemY;
      const y = mix(501, hemY, fv);

      const overlapLift = y > 522 ? (isMainFlap ? 2.8 * smooth((y - 522) / 14) : -1.1 * smooth((y - 522) / 14)) : 0;
      const drapeWave = 1.15 * Math.sin(x * 0.085 + 0.6) * smooth((y - 540) / 110);
      const z = zBase + overlapLift + drapeWave;

      const wbLine = ridge((y - 502) / 1.6) * 0.64 + ridge((y - 523.5) / 1.6) * 0.74;
      const seamDist = Math.abs(x - xSeam);
      const seamEdge = y > 522 ? ridge(seamDist / 1.8) * 0.86 : 0;
      const underCast = y > 522 && !isMainFlap ? smooth((11 - (x - xSeam)) / 11) * 0.50 : 0;
      const hemLine = ridge((hemY - y) / 1.9) * 0.60;
      const diagFold = isMainFlap ? ridge((x - (-10 + 0.35 * (y - 600))) / 9.0) * smooth((y - 565) / 70) * 0.24 : 0;
      const sideTurn = Math.pow(Math.abs(fu * 2 - 1), 2.2) * 0.36;

      let col = mix3(SKORT, SKORT_HIGH, (isMainFlap ? 0.30 : 0.08) * (1 - sideTurn));
      col = mix3(col, SKORT_SHADE, clamp(underCast + diagFold + sideTurn + (y < 524 ? 0.14 : 0)));
      col = mix3(col, SKORT_LINE, clamp(wbLine + seamEdge + hemLine));

      fXyz.push(x, y, z);
      fRgb.push(col[0], col[1], col[2]);
      if (iv > 0 && iu > 0) {
        const k = iv * (flapU + 1) + iu;
        const p = k - (flapU + 1);
        fIdx.push(p - 1, p, k, p - 1, k, k - 1);
      }
    }
  }

  const skirt: ElfMeshPieceData = {
    slot: 'shorts',
    zone: 'Saia',
    rest: toMeters(fXyz),
    colors: new Uint8Array(new Uint8ClampedArray(fRgb).buffer),
    indices: fIdx,
  };

  return [shorts, skirt];
}

// 3. Brown Leather Wrist Bracelet (Perpendicular to Left Forearm +X)
function buildBracelet(): ElfMeshPieceData {
  const rows = Array.from({ length: 18 }, (_, i) => mix(-6.4, 7.2, i / 17));
  // Center along unrotated wrist ~ uy = 556
  return buildPanels('bracelet', 'Braços', 36, rows, [1], true, (t, alongOffset, sign) => {
    const uy = 556 + alongOffset * 0.96;
    const pts = sampleSection(WRIST_RAILS, uy);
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
    const rimBead = ridge((alongOffset + 5.6) / 1.4) * 0.65 + ridge((alongOffset - 6.4) / 1.4) * 0.65;
    const infl = 3.5 + rimBead;
    const [rx, ry, rz] = rotArm(bx + (vx / vlen) * infl, uy, bz + (vz / vlen) * infl);

    const front = smooth((rz + 12) / 36);
    const sheen = ridge((alongOffset - 0.4) / 4.2) * (0.14 + 0.42 * front);
    const trim = ridge((alongOffset + 5.9) / 1.3) * 0.78 + ridge((alongOffset - 6.7) / 1.3) * 0.78;
    let col = mix3(BRACELET, BRACELET_HIGH, sheen);
    col = mix3(col, BRACELET_DARK, clamp(trim + (1 - front) * 0.28));
    return [sign * rx, ry, rz, col];
  });
}

// 4. Short Brown Leather Ankle Boots (gerador-v2/shoes.js style closed manifold last + shaft)
function buildBoots(): ElfMeshPieceData {
  // Elf foot transform matching buildExperimentExtremities (footShiftX: 74.5, footAnkleShiftX: 72.2, footYaw: -0.04)
  const footShift = 74.5;
  const footAnkleShift = 72.2;
  const footYaw = -0.04;
  const cy = Math.cos(footYaw);
  const sy = Math.sin(footYaw);
  const anklePivotX = 42 + footShift;
  const anklePivotZ = -15;

  const xformBoot = (lx: number, y: number, z: number): [number, number, number] => {
    const shift = mix(footAnkleShift, footShift, smooth((y - 1004) / 24));
    const sx = lx + shift;
    const blend = smooth((y - 1018) / 36);
    const dx = sx - anklePivotX;
    const dz = z - anklePivotZ;
    return [sx + blend * (dx * cy - dz * sy - dx), y, z + blend * (dx * sy + dz * cy - dz)];
  };

  // Closed boot cross-sections from ankle cuff (y=972) down to sole (y=1092)
  // Each row: [y, ...9 [x, z] points wrapping inner -> front -> outer -> back]
  const bootSections: Array<[number, Array<[number, number]>]> = [
    [972, [[22, -18], [26, -4], [35, 3], [44, 6], [53, 3], [61, -4], [67, -18], [58, -43], [32, -41]]],
    [995, [[23, -16], [27, -3], [35, 4], [44, 7], [53, 4], [60, -3], [65, -16], [56, -41], [33, -39]]],
    [1020, [[22, -14], [26, -1], [35, 7], [44, 11], [53, 7], [59, -1], [64, -15], [55, -39], [32, -37]]],
    [1042, [[20, -10], [25, 6], [34, 18], [44, 23], [54, 18], [60, 7], [66, -11], [56, -40], [31, -38]]],
    [1058, [[18, -2], [23, 24], [33, 42], [44, 49], [55, 42], [63, 25], [70, -4], [58, -44], [30, -42]]],
    [1070, [[17, 6], [21, 44], [31, 70], [45, 79], [58, 70], [67, 44], [73, 4], [59, -46], [29, -44]]],
    [1079, [[17, 10], [21, 56], [32, 86], [46, 97], [60, 86], [69, 56], [74, 8], [60, -47], [28, -45]]],
    [1085, [[18, 12], [22, 58], [33, 89], [46, 100], [60, 89], [69, 58], [74, 10], [60, -47], [28, -45]]],
    [1092, [[19, 12], [23, 55], [34, 84], [46, 95], [59, 84], [68, 55], [72, 10], [58, -46], [29, -44]]],
  ];

  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];
  const nU = 44;
  const vSteps = Array.from({ length: 58 }, (_, i) => mix(972, 1092, i / 57));

  for (const side of [1, -1]) {
    let prior: number[] | null = null;
    // Top interior collar rim (tucks cleanly inward like shoes.js lining!)
    const collarRim: number[] = [];
    const topPts = sampleSection(bootSections, 972);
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
      const dip = 6 * smooth((bz + 16) / 28) + 4 * smooth((-bz - 22) / 20);
      const [wx, wy, wz] = xformBoot(ix, 972 + dip + 2.5, iz);
      const k = xyz.length / 3;
      xyz.push(side * wx, wy, wz);
      rgb.push(BOOT_LINING[0], BOOT_LINING[1], BOOT_LINING[2]);
      collarRim.push(k);
    }
    prior = collarRim;

    let lastRow: number[] = [];
    for (const yRaw of vSteps) {
      const pts = sampleSection(bootSections, yRaw);
      const row: number[] = [];
      for (let i = 0; i < nU; i++) {
        const [bx, bz] = curve2D(pts, i / nU, true);
        const cuffDip = yRaw < 996 ? (6 * smooth((bz + 16) / 28) + 4 * smooth((-bz - 22) / 20)) * (1 - smooth((yRaw - 972) / 24)) : 0;
        const y = Math.min(1092, yRaw + cuffDip);
        // Subtle outsole welt flare at bottom 9px
        const isSole = y > 1082;
        const soleBump = isSole && y < 1090 ? 1.1 : 0;
        const dxC = bx - 45;
        const dzC = bz - 15;
        const dl = Math.hypot(dxC, dzC) || 1;
        const [wx, wy, wz] = xformBoot(bx + (dxC / dl) * soleBump, y, bz + (dzC / dl) * soleBump);

        const front = smooth((bz + 20) / 88);
        const toeLit = smooth((bz - 36) / 56) * smooth((1084 - y) / 26) * 0.56;
        const cuffLine = ridge((y - (975 + cuffDip)) / 2.2) * 0.65;
        const quarterStitch = ridge((y - (1048 + 0.34 * bz)) / 2.2) * smooth((40 - bz) / 36) * 0.58;
        const soleWelt = ridge((y - 1082.5) / 1.4) * 0.85;
        const heelNotch = isSole && bz < -8 && bz > -46 ? 0.25 : 0;

        let col: [number, number, number];
        if (isSole) {
          col = mix3(BOOT_SOLE, [36, 24, 18], clamp(heelNotch + (y - 1082) / 14));
        } else {
          col = mix3(BOOT, BOOT_HIGH, toeLit + front * 0.14);
          col = mix3(col, BOOT_SHADE, clamp((1 - front) * 0.34 + cuffLine + quarterStitch + soleWelt));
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

    // Close bottom sole flat at y = 1092
    const [sx, syF, sz] = xformBoot(45, 1092, 20);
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

export function buildElfWardrobeV2Data(): ElfMeshPieceData[] {
  return [...buildTop(), ...buildSkort(), buildBracelet(), buildBoots()];
}

// Continuous front wrap skirt drape (adapted from gerador-v2/wardrobe.js for Elf floor=1092)
// Moves smoothly with walking stride (zero vertical center split!) and drapes naturally onto lap when sitting!
const ELF_LAP_PROFILE: Array<[number, number, number, number, number]> = [
  // [guideY, topFrontY(m), topFrontZ(m), sideEdgeY(m), sideEdgeZ(m)]
  [502, 0.630, -0.272, 0.624, -0.390],
  [532, 0.616, -0.236, 0.586, -0.382],
  [564, 0.606, -0.178, 0.556, -0.335],
  [602, 0.602, -0.106, 0.534, -0.268],
  [644, 0.592, -0.028, 0.516, -0.195],
  [686, 0.576, 0.044, 0.496, -0.125],
];

function drapeElfWrapSkirt(rest: Float32Array, out: Float32Array, m: MotionSample) {
  const reach = Math.max(m.feet[0][0], m.feet[1][0], 0);
  const trail = Math.min(m.feet[0][0], m.feet[1][0], 0);
  const walking = Math.abs(reach) > 0.001 || Math.abs(trail) > 0.001;
  if (!walking && m.sit <= 0.0005) return;

  for (let i = 0; i < out.length; i += 3) {
    const y = ELF_FLOOR - rest[i + 1] / EXPERIMENT_UNIT;
    if (y < 510) continue;
    const x = rest[i];
    const z = rest[i + 2];
    const hem = smooth((y - 520) / 160);
    const front = smooth((z + 0.03) / 0.14);

    if (walking && m.sit <= 0.0005) {
      const sway = hem * (reach * front + trail * (1 - front)) * 0.72;
      const targetZ = m.travel - m.back + z + sway;
      const targetY = rest[i + 1] - m.drop * (1 - hem * 0.4);
      const blend = smooth((y - 515) / 68) * 0.68;
      out[i] = mix(out[i], x, blend * 0.35);
      out[i + 1] = mix(out[i + 1], targetY, blend);
      out[i + 2] = mix(out[i + 2], targetZ, blend);
    }

    if (m.sit > 0.0005) {
      let j = 1;
      while (j < ELF_LAP_PROFILE.length - 1 && y > ELF_LAP_PROFILE[j][0]) j++;
      const a = ELF_LAP_PROFILE[j - 1];
      const b = ELF_LAP_PROFILE[j];
      const t = clamp((y - a[0]) / Math.max(0.0001, b[0] - a[0]));
      const at = (col: number) => mix(a[col], b[col], t);
      const q = smooth(clamp(z / (0.126 + 0.014 * hem), 0, 1));
      const targetY = mix(at(3), at(1), q);
      const targetZ = mix(at(4), at(2), q);
      const sitBlend = m.sit * smooth((y - 510) / 42);
      out[i] *= 1 + sitBlend * hem * 0.05;
      out[i + 1] = mix(out[i + 1], targetY, sitBlend);
      out[i + 2] = mix(out[i + 2], targetZ, sitBlend);
    }
  }
}

export function bindElfWardrobeV2(
  scene: THREE.Scene,
  piecesData: ElfMeshPieceData[],
  armGuide: ExperimentArmGuide,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0
): BoundElfWardrobePiece[] {
  return piecesData.map((p) => {
    const out = p.rest.slice();
    const mesh = createPigmentMesh(out, p.colors, p.indices);
    mesh.name = `${p.slot} · ${p.zone}`;
    scene.add(mesh);

    const rig = createExperimentMotion(
      p.rest,
      [[p.zone, 0, p.rest.length / 3]],
      armGuide,
      legGuide,
      maxLegAdduction
    );

    return {
      slot: p.slot,
      zone: p.zone,
      mesh,
      pose: (state, movement) => {
        if (!mesh.visible) return;
        rig.pose(state, p.rest, out, movement);
        if (p.zone === 'Saia') drapeElfWrapSkirt(p.rest, out, movement);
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
