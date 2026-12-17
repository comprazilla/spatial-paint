import * as THREE from 'three';
import {
  EXPERIMENT_STRIDE,
  EXPERIMENT_UNIT,
  type ExperimentRigPoseState,
  type MotionSample,
  createPigmentMesh,
} from './experimentIdentityEngine';

export type FemaleHairZone = 'cap' | 'fringe' | 'waves';
export type FemaleHairMode = 'full' | 'short' | 'cap' | 'off';

export interface FemaleHairPartData {
  zone: FemaleHairZone;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundFemaleHair {
  pieces: Array<{
    zone: FemaleHairZone;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  }>;
  show: (mode: FemaleHairMode, flow: boolean) => void;
  pose: (
    state: ExperimentRigPoseState,
    movement: MotionSample,
    rig: { head: THREE.Matrix4; bones: THREE.Bone[]; skeleton: THREE.Skeleton }
  ) => void;
  tick: (dt: number) => boolean;
  dispose: () => void;
}

const FEMALE_FLOOR = 1092;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
const bell = (x: number) => Math.exp(-x * x);
const cubic = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] => [
  Math.round(clamp(mix(a[0], b[0], t), 0, 255)),
  Math.round(clamp(mix(a[1], b[1], t), 0, 255)),
  Math.round(clamp(mix(a[2], b[2], t), 0, 255)),
];

// Rich Warm Chestnut-Auburn Palette (100% original design for Aria V2)
const HAIR_BASE: [number, number, number] = [132, 68, 48];
const HAIR_MID: [number, number, number] = [106, 50, 35];
const HAIR_SHADE: [number, number, number] = [66, 28, 20];
const HAIR_SHEEN: [number, number, number] = [194, 118, 82];

function evalAuburnColor(
  xSigned: number,
  y: number,
  z: number,
  strandWave: number,
  edgeDark = 0,
  extraShade = 0
): [number, number, number] {
  const ang = Math.atan2(xSigned, z);
  const fiber = 0.5 + 0.5 * Math.sin(ang * 18 + y * 0.05 + strandWave * 3.1);
  const fine = 0.5 + 0.5 * Math.cos(ang * 34 - y * 0.04 + strandWave * 4.8);
  const crownSheen = bell((y - 134) / 18) * (0.60 + 0.40 * fiber) * smooth((z + 52) / 76);
  const napeShade = smooth((y - 204) / 48) * (0.30 + 0.45 * smooth((-z + 18) / 56));
  const partCrease = bell((xSigned - 5) / 3.0) * bell((y - 114) / 14) * 0.42;
  let c = mix3(HAIR_BASE, HAIR_MID, 0.24 + 0.30 * (1 - fiber) + 0.14 * (1 - fine));
  c = mix3(c, HAIR_SHEEN, clamp(crownSheen * 0.72));
  c = mix3(c, HAIR_SHADE, clamp(napeShade * 0.65 + partCrease + edgeDark + extraShade));
  return c;
}

function toMeters(xyz: number[]): Float32Array {
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? FEMALE_FLOOR - v : v));
}

// =========================================================================
// 1. CAP LAYER (Warm Auburn Scalp Dome hugging Aria's Crânio gy = 101..234)
// =========================================================================
const CAP_PROFILE: number[][] = [
  [101.0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [105.0, 0, 19, 6, 18, 13, 15, 17, 9, 19, 1, 15, -13, 0, -21],
  [113.0, 0, 36, 12, 35, 23, 30, 32, 19, 34, 2, 29, -25, 0, -37],
  [124.0, 0, 46, 15, 45, 29, 39, 39, 25, 42, 2, 37, -33, 0, -47],
  [139.0, 0, 51, 17, 50, 33, 44, 43, 28, 46, 1, 41, -39, 0, -53],
  [156.0, 0, 52, 18, 51, 34, 45, 45, 29, 46, 1, 42, -41, 0, -55],
  [174.0, 0, 51, 17, 50, 33, 44, 44, 28, 44, 2, 40, -39, 0, -52],
  [192.0, 0, 49, 16, 48, 31, 42, 42, 26, 42, 3, 38, -36, 0, -49],
  [210.0, 0, 47, 15, 45, 29, 39, 39, 24, 39, 4, 34, -32, 0, -43],
  [226.0, 0, 43, 13, 41, 25, 35, 35, 21, 35, 4, 29, -27, 0, -37],
];

const CAP_HAIRLINE: Array<[number, number]> = [
  [0.00, 146],
  [0.12, 146],
  [0.24, 150],
  [0.34, 162],
  [0.42, 176],
  [0.50, 168], // Ear top arch clearance
  [0.60, 168],
  [0.68, 186],
  [0.78, 212],
  [1.00, 224],
];

function samplePairTable(keys: Array<[number, number]>, u: number): number {
  let j = 1;
  while (j < keys.length - 1 && u > keys[j][0]) j++;
  const t = clamp((u - keys[j - 1][0]) / Math.max(0.0001, keys[j][0] - keys[j - 1][0]));
  return mix(keys[j - 1][1], keys[j][1], t);
}

function evalCapRail(row: number[], u: number, offset: number): number {
  const s = clamp(u) * 6;
  const k = Math.min(5, Math.floor(s));
  const at = (i: number) => row[2 * i + offset];
  const p0 = k > 0 ? at(k - 1) : at(1) * (offset === 1 ? -1 : 1);
  const p1 = at(k);
  const p2 = at(Math.min(6, k + 1));
  const p3 = k < 5 ? at(k + 2) : at(5) * (offset === 1 ? -1 : 1);
  return cubic(p0, p1, p2, p3, s - k);
}

function evalCapScalp(u: number, y: number, offset: number): number {
  let j = 1;
  while (j < CAP_PROFILE.length - 1 && y > CAP_PROFILE[j][0]) j++;
  const t = clamp((y - CAP_PROFILE[j - 1][0]) / Math.max(0.0001, CAP_PROFILE[j][0] - CAP_PROFILE[j - 1][0]));
  return mix(evalCapRail(CAP_PROFILE[j - 1], u, offset), evalCapRail(CAP_PROFILE[j], u, offset), t);
}

function buildCap(): FemaleHairPartData {
  const xyz: number[] = [0, 101.0, 0];
  const rgb: number[] = [...evalAuburnColor(0, 101.0, 0, 0, 0, 0)];
  const indices: number[] = [];
  const n = 60;
  const m = 32;
  const center: [number[], number[]] = [[], []];

  for (const sign of [1, -1]) {
    let prev = Array<number>(n + 1).fill(0);
    for (let j = 1; j <= m; j++) {
      const row: number[] = [];
      for (let i = 0; i <= n; i++) {
        const weld = i === 0 ? center[0] : i === n ? center[1] : null;
        let id = weld?.[j];
        if (id === undefined) {
          const u = i / n;
          const v = j / m;
          const edge = samplePairTable(CAP_HAIRLINE, u);
          const y = mix(101.0, edge, v * (0.24 + 0.76 * v));
          const tuck = clamp((u - 0.62) / 0.22);
          const turn = 1 - (0.12 + 0.28 * tuck) * Math.pow(Math.max(0, (v - 0.94) / 0.06), 2);
          const x = sign * evalCapScalp(u, y, 1) * turn;
          const z = evalCapScalp(u, y, 2) * turn;
          id = xyz.length / 3;
          xyz.push(x, y, z);
          const edgeDark = 0.22 * bell((v - 1) / 0.09);
          const col = evalAuburnColor(x, y, z, u * 3.5, edgeDark, 0.05 * v * v);
          rgb.push(col[0], col[1], col[2]);
          if (weld) weld[j] = id;
        }
        row.push(id);
        if (i > 0) {
          const a = prev[i - 1];
          const b = prev[i];
          const c = row[i - 1];
          const d = id;
          if (sign === 1) {
            indices.push(a, c, d);
            if (j > 1) indices.push(a, d, b);
          } else {
            indices.push(a, d, c);
            if (j > 1) indices.push(a, b, d);
          }
        }
      }
      prev = row;
    }
  }

  return {
    zone: 'cap',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

// =========================================================================
// 2. FRINGE LAYER (Soft Swept Curtain Bangs & Cheek-Framing Locks)
// =========================================================================
function evalRibbonPath(keys: number[][], t: number): number[] {
  const x = clamp(t) * (keys.length - 1);
  const k = Math.min(keys.length - 2, Math.floor(x));
  const v = x - k;
  const at = (i: number) => keys[Math.max(0, Math.min(keys.length - 1, i))];
  return keys[k].map((b, j) => cubic(at(k - 1)[j], b, at(k + 1)[j], at(k + 2)[j], v));
}

function buildFringe(): FemaleHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  function addRibbon(keys: number[][], side: number, widthSegs: number, lenSegs: number, phase: number, gain = 1) {
    const start = xyz.length / 3;
    for (let i = 0; i <= lenSegs; i++) {
      const t = i / lenSegs;
      const row = evalRibbonPath(keys, t);
      const strength = 4 * t * (1 - t);
      for (let j = 0; j <= widthSegs; j++) {
        const u = j / widthSegs;
        const v = 1 - u;
        const px = v * v * row[0] + 2 * u * v * (2 * row[3] - 0.5 * (row[0] + row[6])) + u * u * row[6];
        const py = v * v * row[1] + 2 * u * v * (2 * row[4] - 0.5 * (row[1] + row[7])) + u * u * row[7];
        const pz = v * v * row[2] + 2 * u * v * (2 * row[5] - 0.5 * (row[2] + row[8])) + u * u * row[8];
        const crest = bell((u - 0.36) / 0.16) + 0.5 * bell((u - 0.68) / 0.11);
        const sx = side * px;
        const sz = pz + crest * strength * 1.15;
        xyz.push(sx, py, sz);

        const edgeShade = 0.24 * (bell(u / 0.08) + bell(v / 0.08));
        const tipShade = smooth((t - 0.72) / 0.28) * 0.22;
        const col = evalAuburnColor(sx, py, sz, phase + u * 2.2, edgeShade, tipShade);
        const tone = gain * (0.94 + 0.09 * crest);
        rgb.push(
          Math.round(clamp(col[0] * tone, 0, 255)),
          Math.round(clamp(col[1] * tone, 0, 255)),
          Math.round(clamp(col[2] * tone, 0, 255))
        );

        const n = start + i * (widthSegs + 1) + j;
        if (i > 0 && j > 0) {
          if (side > 0) indices.push(n - widthSegs - 2, n - widthSegs - 1, n, n - widthSegs - 2, n, n - 1);
          else indices.push(n - widthSegs - 2, n, n - widthSegs - 1, n - widthSegs - 2, n - 1, n);
        }
      }
    }
  }

  // Soft curtain bangs parting cleanly above brows (gy = 152) and sweeping wide outside the eye corners
  const curtainInner: number[][] = [
    [1.0, 118, 45, 7.5, 118, 46, 14.5, 121, 42],
    [4.5, 138, 52.5, 12.5, 138, 53.5, 20.5, 141, 47.5],
    [13.0, 154, 52.5, 20.0, 155, 52.0, 26.5, 157, 45.5],
    [22.8, 169, 47.5, 27.6, 171, 45.5, 32.0, 173, 40.0],
    [29.0, 186, 40.5, 32.0, 188, 39.0, 34.8, 188, 35.5],
  ];

  // Swept side framing strand over temple & cheek (framing outside outer eye corner)
  const sideSwept: number[][] = [
    [15, 120, 41, 23, 121, 36, 31, 126, 29],
    [21, 142, 47, 29, 142, 41, 37, 146, 32],
    [27, 164, 45, 34, 165, 39, 41, 168, 29],
    [32, 188, 40, 38, 189, 34, 43, 190, 25],
    [33, 210, 36, 37, 212, 31, 41, 212, 24],
    [29, 226, 33, 31, 227, 31, 33, 226, 27],
  ];

  // Long face-framing shoulder lock tucking gently toward clavicle
  const shoulderFraming: number[][] = [
    [28, 126, 32, 36, 128, 24, 43, 134, 14],
    [34, 154, 38, 42, 155, 28, 47, 159, 16],
    [36, 182, 35, 43, 184, 24, 46, 186, 12],
    [34, 212, 32, 40, 214, 21, 43, 216, 10],
    [29, 244, 31, 35, 246, 22, 38, 246, 13],
    [25, 272, 33, 29, 274, 28, 32, 272, 22],
    [22, 290, 35, 24, 291, 33, 26, 290, 30],
  ];

  for (const s of [1, -1]) {
    addRibbon(curtainInner, s, 10, 28, s > 0 ? 0.9 : 2.1, 1.02);
    addRibbon(sideSwept, s, 12, 32, s > 0 ? 3.0 : 4.1, 0.99);
    addRibbon(shoulderFraming, s, 12, 38, s > 0 ? 4.8 : 5.9, 0.98);
  }

  return {
    zone: 'fringe',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

// =========================================================================
// 3. WAVES LAYER (Layered Shoulder/Upper-Back Auburn Waves with Spring Physics)
// =========================================================================
const WAVES_RAILS: number[][] = [
  [106, 13, 6,  19, 0,   18, -11,  10, -19,  0, -21],
  [118, 29, 7,  38, -2,  37, -21,  22, -35,  0, -42],
  [136, 37, 4,  47, -5,  46, -27,  29, -44,  0, -52],
  [158, 39, -2, 50, -9,  50, -30,  32, -47,  0, -56],
  [180, 41, -12, 51, -16, 51, -32, 34, -49,  0, -58],
  [202, 41, -16, 51, -20, 52, -34, 34, -50,  0, -59],
  [226, 40, -12, 52, -16, 52, -34, 35, -51,  0, -60],
  [254, 42, -8,  55, -14, 56, -37, 38, -56,  0, -65],
  [284, 44, -4,  58, -12, 60, -40, 42, -62,  0, -72], // Clear behind burgundy collar & trapezius!
  [316, 42, -4,  55, -12, 58, -42, 40, -64,  0, -74],
];

function evalWaveGuide(y: number): number[] {
  let i = 0;
  while (i < WAVES_RAILS.length - 2 && WAVES_RAILS[i + 1][0] < y) i++;
  const a = WAVES_RAILS[Math.max(0, i - 1)];
  const b = WAVES_RAILS[i];
  const c = WAVES_RAILS[i + 1];
  const d = WAVES_RAILS[Math.min(WAVES_RAILS.length - 1, i + 2)];
  const v = clamp((y - b[0]) / Math.max(0.0001, c[0] - b[0]));
  return b.map((q, j) => cubic(a[j], q, c[j], d[j], v));
}

function evalWaveCross(row: number[], u: number): [number, number] {
  if (u < 0) return [row[1] + u * 2.2 * (row[3] - row[1]), row[2] + u * 2.2 * (row[4] - row[2])];
  if (u > 1) {
    const [x, z] = evalWaveCross(row, 2 - u);
    return [-x, z];
  }
  const s = clamp(u) * 4;
  const i = Math.min(3, Math.floor(s));
  const coord = (j: number) =>
    cubic(row[j + 2 * Math.max(0, i - 1)], row[j + 2 * i], row[j + 2 * i + 2], row[j + 2 * Math.min(4, i + 2)], s - i);
  return [coord(1), coord(2)];
}

function buildWaves(): FemaleHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  function addLock(side: number, center: number, half: number, endY: number, phase: number, rise: number, isBase = false) {
    const n = isBase ? 24 : 10;
    const m = isBase ? 44 : 50;
    const baseIndex = xyz.length / 3;

    for (let j = 0; j <= m; j++) {
      const v = j / m;
      const y = mix(108, endY, v);
      const row = evalWaveGuide(y);
      const root = smooth(v / 0.18);
      const taper = isBase ? 1 : 1 - 0.92 * smooth((v - 0.72) / 0.28);
      const waveOut = isBase ? 0 : 2.2 * Math.sin(v * 9.0 + phase) * smooth((v - 0.25) / 0.65);
      const drift = isBase ? 0 : 0.032 * Math.sin(v * 8.5 + phase);

      for (let i = 0; i <= n; i++) {
        const f = i / n;
        const w = 2 * f - 1;
        const u = isBase ? f : center + drift + half * w * taper * (0.76 + 0.24 * root);
        const [x, z] = evalWaveCross(row, u);
        const [ax, az] = evalWaveCross(row, u - 0.01);
        const [bx, bz] = evalWaveCross(row, u + 0.01);
        const len = Math.max(0.001, Math.hypot(bx - ax, bz - az));

        const crest = bell((w + 0.08) / 0.64) + 0.16 * bell((w - 0.55) / 0.22);
        const flute = 0.32 * Math.sin(14 * f + phase);
        const h = isBase ? -1.2 : (rise * crest + flute + 1.0) * root * (0.28 + 0.72 * taper) + waveOut;

        const earPush = smooth((0.30 - u) / 0.26) * bell((y - 182) / 18);
        const sx = x - h * ((bz - az) / len) - earPush * 2.5;
        const sz = z + h * ((bx - ax) / len) - earPush * 5.0;
        const sy = isBase ? y : y + smooth((v - 0.80) / 0.20) * w * taper * 2.2;

        xyz.push(side * sx, sy, sz);

        const edge = isBase ? 0 : bell((Math.abs(w) - 1) / 0.15) * 0.22;
        const col = evalAuburnColor(
          side * sx,
          sy,
          sz,
          phase + f * 2.0,
          edge,
          isBase ? 0.24 : 0.10 * (1 - crest)
        );
        rgb.push(col[0], col[1], col[2]);

        if (i > 0 && j > 0) {
          const k = baseIndex + j * (n + 1) + i;
          if (side > 0) indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
          else indices.push(k - n - 2, k, k - n - 1, k - n - 2, k - 1, k);
        }
      }
    }
  }

  for (const side of [1, -1]) {
    addLock(side, 0.5, 0.5, 294, 0, 0, true);
    const ends = side > 0 ? [294, 304, 312, 316, 318, 312, 306] : [298, 308, 310, 318, 314, 316, 308];
    for (let k = 0; k < ends.length; k++) {
      addLock(side, 0.15 + k * 0.135, 0.125, ends[k], 1.7 * k + (side > 0 ? 0.8 : 2.9), 3.4 + 1.0 * (k % 3));
    }
    for (let k = 0; k < 3; k++) {
      addLock(side, 0.22 + k * 0.23, 0.036, 308 + (k % 2) * 8, 5.2 + k + side, 4.8);
    }
  }

  return {
    zone: 'waves',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

export function buildFemaleHairV2Data(): FemaleHairPartData[] {
  return [buildCap(), buildFringe(), buildWaves()];
}

const GUIDE_STEPS = 48;

export function bindFemaleHairV2(scene: THREE.Scene, parts: FemaleHairPartData[]): BoundFemaleHair {
  const layers = parts.map((part) => {
    const out = part.rest.slice();
    const mesh = createPigmentMesh(out, part.colors, part.indices);
    mesh.name = `hair · ${part.zone}`;
    scene.add(mesh);

    const fixed = part.zone === 'cap';
    const isFringe = part.zone === 'fringe';
    const guide = new Float32Array((GUIDE_STEPS + 1) * 3);
    const weights = new Float32Array(part.rest.length);

    for (let i = 0; i < part.rest.length; i += 3) {
      const y = FEMALE_FLOOR - part.rest[i + 1] / EXPERIMENT_UNIT;
      weights[i] = isFringe ? smooth((y - 190) / 76) * 0.42 : smooth((y - 180) / 108) * 0.68;
      weights[i + 1] = Math.min(0.999999, Math.max(0, (y - 140) / (isFringe ? 148 : 176))) * GUIDE_STEPS;
      weights[i + 2] = clamp(part.rest[i] / 0.18, -1, 1);
    }

    const deform = (
      head: THREE.Matrix4,
      torso: THREE.Matrix4,
      phase: number,
      walk: number,
      lag: number,
      lean: number
    ) => {
      const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const a = head.elements;
      const b = torso.elements;

      if (fixed) {
        arr.set(part.rest);
        posAttr.applyMatrix4(head);
        posAttr.needsUpdate = true;
        return;
      }

      const scale = isFringe ? 0.58 : 1.05;
      for (let j = 0; j <= GUIDE_STEPS; j++) {
        const t = j / GUIDE_STEPS;
        const w = t * t * (2 - t) * scale;
        const rhythm = phase - 2.2 * t + (isFringe ? 1.1 : 0);
        guide[3 * j] = w * ((isFringe ? -1 : 1) * lag * 0.056 + walk * 0.016 * Math.sin(rhythm));
        guide[3 * j + 1] = w * (walk * 0.005 * (1 + Math.cos(2 * rhythm)) + Math.abs(lag) * 0.006);
        guide[3 * j + 2] = w * (walk * 0.012 * Math.cos(2 * rhythm) + lean * (isFringe ? 0.036 : -0.028));
      }

      for (let i = 0; i < part.rest.length; i += 3) {
        const x = part.rest[i];
        const y = part.rest[i + 1];
        const z = part.rest[i + 2];
        const w = weights[i];
        const tIdx = weights[i + 1];
        const k = Math.floor(tIdx);
        const u = tIdx - k;
        const amp = 1 + 0.16 * weights[i + 2];
        for (let d = 0; d < 3; d++) {
          const root = a[d] * x + a[4 + d] * y + a[8 + d] * z + a[12 + d];
          const ends = b[d] * x + b[4 + d] * y + b[8 + d] * z + b[12 + d];
          const g = k * 3 + d;
          arr[i + d] = root + w * (ends - root) + amp * (guide[g] + u * (guide[g + 3] - guide[g]));
        }
      }
      posAttr.needsUpdate = true;
    };

    return { zone: part.zone, mesh, deform };
  });

  const torso = new THREE.Matrix4();
  const head = new THREE.Matrix4();
  let moving = true;
  let target = 0;
  let angle = 0;
  let speed = 0;
  let phase = 0;
  let walk = 0;
  let lean = 0;

  const show = (mode: FemaleHairMode, flow: boolean) => {
    moving = flow && (mode === 'full' || mode === 'short');
    for (const l of layers) {
      l.mesh.visible =
        mode === 'full' ||
        (mode !== 'off' && l.zone === 'cap') ||
        (mode === 'short' && l.zone === 'fringe');
    }
  };

  const draw = (dynamicOnly = false) => {
    const lag = clamp(angle - target, -0.35, 0.35);
    for (const l of layers) {
      if (!l.mesh.visible || (dynamicOnly && l.zone === 'cap')) continue;
      l.deform(head, torso, phase, walk, lag, lean);
    }
  };

  const pose: BoundFemaleHair['pose'] = (state, m, rig) => {
    head.copy(rig.head);
    torso.multiplyMatrices(rig.bones[1].matrixWorld, rig.skeleton.boneInverses[1]);
    target = state.head;
    if (!moving) {
      angle = target;
      speed = 0;
    }
    phase = (2 * Math.PI * m.travel) / EXPERIMENT_STRIDE;
    walk = moving && m.feet.some(([z, lift, pitch]) => z || lift || pitch) ? 1 : 0;
    lean = moving ? m.lean : 0;
    draw(false);
  };

  const tick = (dt: number): boolean => {
    if (!moving || (angle === target && speed === 0)) return false;
    let remaining = Math.min(0.08, Math.max(0, dt));
    while (remaining > 0) {
      const h = Math.min(1 / 120, remaining);
      speed += ((target - angle) * 100 - 13 * speed) * h;
      angle += speed * h;
      remaining -= h;
    }
    if (Math.abs(angle - target) < 0.0002 && Math.abs(speed) < 0.001) {
      angle = target;
      speed = 0;
    }
    draw(true);
    return true;
  };

  const dispose = () => {
    for (const l of layers) {
      scene.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mesh.material.dispose();
    }
  };

  return {
    pieces: layers.map(({ zone, mesh }) => ({ zone, mesh })),
    show,
    pose,
    tick,
    dispose,
  };
}
