import * as THREE from 'three';
import {
  EXPERIMENT_STRIDE,
  EXPERIMENT_UNIT,
  type ExperimentRigPoseState,
  type MotionSample,
  createPigmentMesh,
} from './experimentIdentityEngine';
import type { ElfHairMode, ElfHairPartData, ElfHairZone } from './elfHairV2';

export type MaleHairZone = ElfHairZone;
export type MaleHairMode = ElfHairMode;

export interface BoundMaleHair {
  pieces: Array<{
    zone: MaleHairZone;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  }>;
  show: (mode: MaleHairMode, flow: boolean) => void;
  pose: (
    state: ExperimentRigPoseState,
    movement: MotionSample,
    rig: { head: THREE.Matrix4; bones: THREE.Bone[]; skeleton: THREE.Skeleton }
  ) => void;
  tick: (dt: number) => boolean;
  dispose: () => void;
}

const MALE_FLOOR = 1092;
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

// Espresso dark-brown anime hair palette sampled directly from male_outfit_sheet2_1797348074613.jpg
const HAIR_BASE: [number, number, number] = [56, 43, 37];
const HAIR_MID: [number, number, number] = [44, 33, 28];
const HAIR_SHADE: [number, number, number] = [28, 21, 18];
const HAIR_SHEEN: [number, number, number] = [84, 65, 55];

function evalMaleHairColor(
  xSigned: number,
  y: number,
  z: number,
  strandWave: number,
  edgeDark = 0,
  extraShade = 0
): [number, number, number] {
  const ang = Math.atan2(xSigned, z);
  const fiber = 0.5 + 0.5 * Math.sin(ang * 18 + y * 0.065 + strandWave * 3.1);
  const fine = 0.5 + 0.5 * Math.cos(ang * 34 - y * 0.04 + strandWave * 5.2);
  // Subtle anime upper-crown warm chestnut sheen + soft darker underside & nape
  const crownSheen = bell((y - 122) / 18) * (0.55 + 0.45 * fiber) * smooth((z + 45) / 70);
  const napeShade = smooth((y - 178) / 36) * (0.28 + 0.48 * smooth((-z + 12) / 48));
  let c = mix3(HAIR_BASE, HAIR_MID, 0.24 + 0.34 * (1 - fiber) + 0.16 * (1 - fine));
  c = mix3(c, HAIR_SHEEN, clamp(crownSheen * 0.58));
  c = mix3(c, HAIR_SHADE, clamp(napeShade * 0.62 + edgeDark + extraShade));
  return c;
}

function toMeters(xyz: number[]): Float32Array {
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? MALE_FLOOR - v : v));
}

// =========================================================================
// 1. CAP LAYER (Sculpted Espresso Hair Scalp Dome hugging Male Skull + Ear Recess)
//    Bare male skull: apex gy=101.8, ear gy=160..195 @ x=38..49, forehead brow gy=159
// =========================================================================
const MALE_CAP_PROFILE: number[][] = [
  // [y,  x0,z0, x1,z1, x2,z2, x3,z3, x4,z4, x5,z5, x6,z6] (front center -> side -> back center)
  [98.0,  0, -1,  0, -1,  0, -1,  0, -1,  0, -1,  0, -1,  0, -1],
  [102.0, 0, 19,  7, 18, 14, 15, 19, 10, 20,  1, 16,-14,  0,-22],
  [110.0, 0, 36, 13, 35, 25, 30, 34, 21, 37,  4, 31,-26,  0,-37],
  [122.0, 0, 47, 16, 46, 31, 40, 40, 28, 44,  5, 38,-35,  0,-46],
  [138.0, 0, 52, 18, 51, 34, 45, 43, 31, 46,  6, 41,-43,  0,-53],
  [156.0, 0, 53, 19, 52, 35, 45, 43, 30, 46,  5, 41,-47,  0,-56],
  [174.0, 0, 50, 18, 49, 32, 41, 40, 27, 43,  4, 39,-45,  0,-53],
  [192.0, 0, 46, 16, 44, 29, 36, 36, 23, 39,  3, 35,-40,  0,-47],
  [208.0, 0, 41, 14, 38, 26, 30, 33, 18, 35,  2, 29,-36,  0,-41],
];

// Hairline contour: forehead (above brows at 159) -> temple sideburn -> ear arch (above ear at 160) -> nape
const MALE_CAP_HAIRLINE: Array<[number, number]> = [
  [0.00, 136],
  [0.14, 137],
  [0.26, 141],
  [0.36, 150],
  [0.42, 174], // short tapered sideburn root in front of ear
  [0.48, 157], // clean arch over top of human ear!
  [0.60, 157],
  [0.68, 176], // sweeps cleanly behind ear
  [0.78, 196],
  [0.90, 204],
  [1.00, 206], // tapered nape at back neck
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
  while (j < MALE_CAP_PROFILE.length - 1 && y > MALE_CAP_PROFILE[j][0]) j++;
  const t = clamp((y - MALE_CAP_PROFILE[j - 1][0]) / Math.max(0.0001, MALE_CAP_PROFILE[j][0] - MALE_CAP_PROFILE[j - 1][0]));
  return mix(evalCapRail(MALE_CAP_PROFILE[j - 1], u, offset), evalCapRail(MALE_CAP_PROFILE[j], u, offset), t);
}

function buildMaleCap(): ElfHairPartData {
  const xyz: number[] = [0, 98.0, -1];
  const rgb: number[] = [...evalMaleHairColor(0, 98.0, -1, 0, 0, 0)];
  const indices: number[] = [];
  const n = 58;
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
          const edge = samplePairTable(MALE_CAP_HAIRLINE, u);
          const y = mix(98.0, edge, v * (0.24 + 0.76 * v));
          const tuck = clamp((u - 0.65) / 0.24);
          const turn = 1 - (0.06 + 0.18 * tuck) * Math.pow(Math.max(0, (v - 0.92) / 0.08), 2);
          const x = sign * evalCapScalp(u, y, 1) * turn;
          const z = evalCapScalp(u, y, 2) * turn;
          id = xyz.length / 3;
          xyz.push(x, y, z);
          const edgeDark = 0.26 * bell((v - 1) / 0.08);
          const col = evalMaleHairColor(x, y, z, u * 3.8, edgeDark, 0.05 * v * v);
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
// 2. FRINGE LAYER (Spiky Layered Anime Bangs & Tapered Sideburns)
//    Directly modeled after male_outfit_sheet2_1797348074613.jpg
// =========================================================================
function evalRibbonPath(keys: number[][], t: number): number[] {
  const x = clamp(t) * (keys.length - 1);
  const k = Math.min(keys.length - 2, Math.floor(x));
  const v = x - k;
  const at = (i: number) => keys[Math.max(0, Math.min(keys.length - 1, i))];
  return keys[k].map((b, j) => cubic(at(k - 1)[j], b, at(k + 1)[j], at(k + 2)[j], v));
}

function buildMaleFringe(): ElfHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  // [xL, yL, zL,  xMid, yMid, zMid,  xR, yR, zR]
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
        const crest = bell((u - 0.48) / 0.24) + 0.35 * bell((u - 0.24) / 0.14);
        const sx = side * px;
        const sz = pz + crest * strength * 1.45;
        xyz.push(sx, py, sz);

        const edgeShade = 0.28 * (bell(u / 0.09) + bell(v / 0.09));
        const tipShade = smooth((t - 0.68) / 0.32) * 0.24;
        const col = evalMaleHairColor(sx, py, sz, phase + u * 2.4, edgeShade, tipShade);
        const tone = gain * (0.95 + 0.09 * crest);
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

  // Asymmetric center-right & center-left messy anime bangs dropping just above the brow bridge (gy=156..162)
  const bangCenterRight: number[][] = [
    [-4.0, 108, 40,   2.5, 107, 42,   9.0, 109, 39],
    [-4.5, 126, 51,   2.0, 125, 53.5, 8.5, 127, 50],
    [-3.0, 143, 55,   2.0, 143, 57.5, 7.0, 144, 54],
    [-1.2, 155, 55.2, 1.8, 156, 56.8, 4.5, 155, 54.5],
    [0.8,  163, 54.0, 1.5, 163.5, 54.4, 2.2, 163, 54.0],
  ];
  addRibbon(bangCenterRight, 1, 10, 26, 0.3, 1.02);

  const bangCenterLeft: number[][] = [
    [-11.0, 110, 38,  -5.5, 109, 41,   0.0, 108, 41],
    [-12.5, 128, 49,  -6.5, 127, 52.5, -0.5, 127, 52],
    [-11.5, 144, 54,  -6.5, 144, 56.5, -2.0, 144, 55],
    [-9.2,  154, 54,  -6.0, 155, 55.8, -3.4, 154, 54.5],
    [-6.6,  161, 53.2, -5.8, 161.4, 53.6, -5.1, 161, 53.2],
  ];
  addRibbon(bangCenterLeft, 1, 10, 24, 1.1, 0.99);

  // Mid-brow spiked tufts (both sides, framing above the amber eyes)
  const innerSpikes: number[][] = [
    [6.0,  108, 39,  13.0, 109, 38,  20.0, 112, 35],
    [8.0,  127, 50,  15.0, 126, 51,  22.0, 129, 46],
    [10.0, 143, 53.5, 16.0, 143, 54.5, 21.5, 144, 49.5],
    [12.5, 154, 53.0, 16.5, 154, 54.2, 20.0, 154, 50.5],
    [15.2, 161, 51.8, 16.4, 161.4, 52.2, 17.5, 161, 51.4],
  ];

  // Outer brow layered spikes (angled cleanly outward toward temples)
  const outerSpikes: number[][] = [
    [16.0, 110, 36,  25.0, 112, 32,  34.0, 117, 26],
    [19.0, 128, 46,  28.0, 129, 42,  37.0, 134, 34],
    [22.0, 144, 49,  30.0, 145, 45,  38.0, 148, 37],
    [26.0, 154, 47,  32.5, 155, 44,  38.5, 156, 38],
    [31.5, 161, 44,  34.0, 161.5, 42.5, 36.2, 161, 40.5],
  ];

  // Upper overlapping temple tuft (gives Sheet 2 messy layered crown depth above brow!)
  const upperAccentSpike: number[][] = [
    [12.0, 102, 26,  21.0, 103, 24,  30.0, 107, 19],
    [17.0, 116, 40,  26.0, 117, 37,  35.0, 121, 30],
    [22.0, 133, 47,  30.5, 134, 43,  39.0, 137, 35],
    [28.0, 145, 47,  34.0, 146, 44,  39.8, 147, 37],
    [35.2, 152, 43.5, 36.8, 152.5, 42.0, 38.2, 152, 40.5],
  ];

  // Sharp tapered anime sideburns (`costeletas`) curving cleanly in front of human ears!
  const sideburnLock: number[][] = [
    [34.0, 128, 32,  41.5, 130, 23,  46.0, 134, 11],
    [38.5, 146, 32,  44.5, 148, 22,  47.5, 151, 10],
    [39.5, 162, 27,  44.2, 164, 18,  46.2, 166,  9],
    [38.2, 174, 21,  41.5, 176, 15,  43.0, 177,  9.5],
    [36.5, 184, 16,  38.0, 185, 13.5, 39.2, 184, 11.5],
  ];

  for (const s of [1, -1]) {
    addRibbon(innerSpikes, s, 10, 26, s > 0 ? 1.8 : 2.9, 1.0);
    addRibbon(outerSpikes, s, 10, 26, s > 0 ? 3.5 : 4.7, 0.99);
    addRibbon(upperAccentSpike, s, 10, 24, s > 0 ? 5.2 : 6.1, 1.03);
    addRibbon(sideburnLock, s, 10, 26, s > 0 ? 7.0 : 8.1, 0.97);
  }

  return {
    zone: 'fringe',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

// =========================================================================
// 3. LAYERED CROWN, SIDE & NAPE STRANDS (Short Messy-Neat Anime Boy Cut)
//    Directly modeled after male_outfit_sheet2_1797348074613.jpg
// =========================================================================
// [y,  x0,z0 (behind ear), x1,z1 (side), x2,z2 (rear-side), x3,z3 (mid-back), x4,z4 (center-back)]
const MALE_BACK_RAILS: number[][] = [
  [93.5,  14,  6, 19,  0, 18, -11, 10, -18, 0, -20],
  [104.0, 30,  9, 39,  0, 38, -19, 23, -34, 0, -40],
  [118.0, 39,  7, 49, -2, 48, -26, 30, -44, 0, -52],
  [136.0, 42,  2, 51, -6, 51, -31, 33, -49, 0, -58],
  [156.0, 42, -8, 50,-13, 51, -34, 33, -51, 0, -60], // Sweeps cleanly above & behind human ears!
  [176.0, 39,-16, 46,-20, 48, -36, 32, -50, 0, -59],
  [194.0, 34,-18, 41,-22, 43, -35, 29, -46, 0, -54],
  [210.0, 26,-16, 31,-20, 33, -31, 22, -40, 0, -46],
];

function evalBackGuide(y: number): number[] {
  let i = 0;
  while (i < MALE_BACK_RAILS.length - 2 && MALE_BACK_RAILS[i + 1][0] < y) i++;
  const a = MALE_BACK_RAILS[Math.max(0, i - 1)];
  const b = MALE_BACK_RAILS[i];
  const c = MALE_BACK_RAILS[i + 1];
  const d = MALE_BACK_RAILS[Math.min(MALE_BACK_RAILS.length - 1, i + 2)];
  const v = clamp((y - b[0]) / Math.max(0.0001, c[0] - b[0]));
  return b.map((q, j) => cubic(a[j], q, c[j], d[j], v));
}

function evalBackCross(row: number[], u: number): [number, number] {
  if (u < 0) return [row[1] + u * 2.5 * (row[3] - row[1]), row[2] + u * 2.5 * (row[4] - row[2])];
  if (u > 1) {
    const [x, z] = evalBackCross(row, 2 - u);
    return [-x, z];
  }
  const s = clamp(u) * 4;
  const i = Math.min(3, Math.floor(s));
  const coord = (j: number) =>
    cubic(row[j + 2 * Math.max(0, i - 1)], row[j + 2 * i], row[j + 2 * i + 2], row[j + 2 * Math.min(4, i + 2)], s - i);
  return [coord(1), coord(2)];
}

function buildMaleHairWaves(): ElfHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  function addBackLock(
    side: number,
    center: number,
    half: number,
    startY: number,
    endY: number,
    phase: number,
    rise: number,
    isBase = false
  ) {
    const n = isBase ? 24 : 9;
    const m = isBase ? 32 : 34;
    const baseIndex = xyz.length / 3;

    for (let j = 0; j <= m; j++) {
      const v = j / m;
      const y = mix(startY, endY, v);
      const row = evalBackGuide(y);
      const root = smooth(v / 0.22);
      const taper = isBase ? 1 : 1 - 0.94 * smooth((v - 0.68) / 0.32);
      const drift = isBase ? 0 : 0.02 * Math.sin(v * 8.0 + phase);

      for (let i = 0; i <= n; i++) {
        const f = i / n;
        const w = 2 * f - 1;
        const u = isBase ? f : center + drift + half * w * taper * (0.74 + 0.26 * root);
        const [x, z] = evalBackCross(row, u);
        const [ax, az] = evalBackCross(row, u - 0.01);
        const [bx, bz] = evalBackCross(row, u + 0.01);
        const len = Math.max(0.001, Math.hypot(bx - ax, bz - az));

        const crest = bell((w + 0.06) / 0.62) + 0.14 * bell((w - 0.52) / 0.22);
        const h = isBase ? -0.8 : (rise * crest + 1.0) * root * (0.28 + 0.72 * taper);

        // Clean ear arch recess so upper side strands never intersect top of human ears
        const earPush = smooth((0.26 - u) / 0.24) * bell((y - 172) / 18);
        const sx = x - h * ((bz - az) / len) - earPush * 2.4;
        const sz = z + h * ((bx - ax) / len) - earPush * 8.5;
        const sy = y + (isBase ? 0 : smooth((v - 0.74) / 0.26) * w * taper * 1.8);

        xyz.push(side * sx, sy, sz);

        const edge = isBase ? 0 : bell((Math.abs(w) - 1) / 0.16) * 0.24;
        const col = evalMaleHairColor(
          side * sx,
          sy,
          sz,
          phase + f * 2.1,
          edge,
          isBase ? 0.20 : 0.08 * (1 - crest)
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

  // Sculpted tousled crown spikes (top silhouette matching Sheet 2 front & profile!)
  function addCrownTuft(keys: number[][], side: number, phase: number) {
    const start = xyz.length / 3;
    const widthSegs = 8;
    const lenSegs = 18;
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
        const crest = bell((u - 0.5) / 0.25);
        const sx = side * px;
        const sy = py - crest * strength * 1.4;
        xyz.push(sx, sy, pz);

        const edgeShade = 0.26 * (bell(u / 0.1) + bell(v / 0.1));
        const col = evalMaleHairColor(sx, sy, pz, phase + u * 2.0, edgeShade, smooth((t - 0.7) / 0.3) * 0.18);
        rgb.push(col[0], col[1], col[2]);
        const n = start + i * (widthSegs + 1) + j;
        if (i > 0 && j > 0) {
          if (side > 0) indices.push(n - widthSegs - 2, n - widthSegs - 1, n, n - widthSegs - 2, n, n - 1);
          else indices.push(n - widthSegs - 2, n, n - widthSegs - 1, n - widthSegs - 2, n - 1, n);
        }
      }
    }
  }

  for (const side of [1, -1]) {
    // Solid inner back hair layer covering back skull seamlessly down to upper nape
    addBackLock(side, 0.5, 0.5, 96, 198, 0, 0, true);
    // 6 overlapping layered outer strands along side/back down to feathered nape points (gy = 186..210)
    const ends = side > 0 ? [184, 196, 204, 208, 206, 210] : [186, 198, 202, 209, 205, 208];
    for (let k = 0; k < ends.length; k++) {
      addBackLock(
        side,
        0.15 + k * 0.155,
        0.13,
        98,
        ends[k],
        1.5 * k + (side > 0 ? 0.5 : 2.3),
        3.2 + 0.9 * (k % 3)
      );
    }

    // Layered crown tufts creating organic anime silhouette volume at top & back crown!
    const topFrontTuft: number[][] = [
      [4,  97,  6,  11, 95.5,  8,  18, 97,  6],
      [14, 96, 18,  21, 94.5, 20,  28, 97, 17],
      [25, 102, 29, 30, 101.0, 31, 35, 104, 28],
      [35, 111, 35, 37, 111.5, 36, 39, 112, 34],
    ];
    const topSideTuft: number[][] = [
      [12, 95, -4,  20, 94,  -4,  28, 97, -5],
      [28, 102, -4, 35, 101, -4,  42, 105, -5],
      [41, 116, -2, 46, 116, -2,  50, 119, -3],
      [48, 131,  2, 50, 132,  2,  52, 133,  1],
    ];
    const rearCrownTuft: number[][] = [
      [4,  97, -14, 12, 96, -15, 20, 98, -14],
      [8,  99, -30, 16, 98, -32, 24, 101, -29],
      [10, 108, -45, 17, 108, -48, 24, 111, -43],
      [13, 121, -55, 17, 122, -57, 21, 122, -54],
    ];
    addCrownTuft(topFrontTuft, side, side > 0 ? 0.8 : 2.1);
    addCrownTuft(topSideTuft, side, side > 0 ? 1.9 : 3.4);
    addCrownTuft(rearCrownTuft, side, side > 0 ? 2.7 : 4.1);
  }

  return {
    zone: 'waves',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

export function buildMaleHairV2Data(): ElfHairPartData[] {
  return [buildMaleCap(), buildMaleFringe(), buildMaleHairWaves()];
}

const GUIDE_STEPS = 48;

export function bindMaleHairV2(scene: THREE.Scene, parts: ElfHairPartData[]): BoundMaleHair {
  const layers = parts.map((part) => {
    const out = part.rest.slice();
    const mesh = createPigmentMesh(out, part.colors, part.indices);
    mesh.name = `male-hair · ${part.zone}`;
    scene.add(mesh);

    const fixed = part.zone === 'cap';
    const isFringe = part.zone === 'fringe';
    const guide = new Float32Array((GUIDE_STEPS + 1) * 3);
    const weights = new Float32Array(part.rest.length);

    for (let i = 0; i < part.rest.length; i += 3) {
      const y = MALE_FLOOR - part.rest[i + 1] / EXPERIMENT_UNIT;
      weights[i] = isFringe ? smooth((y - 155) / 45) * 0.14 : smooth((y - 165) / 52) * 0.24;
      weights[i + 1] = Math.min(0.999999, Math.max(0, (y - 115) / (isFringe ? 75 : 95))) * GUIDE_STEPS;
      weights[i + 2] = clamp(part.rest[i] / 0.14, -1, 1);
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

      const scale = isFringe ? 0.35 : 0.42;
      for (let j = 0; j <= GUIDE_STEPS; j++) {
        const t = j / GUIDE_STEPS;
        const w = t * t * (2 - t) * scale;
        const rhythm = phase - 2.0 * t + (isFringe ? 0.9 : 0);
        guide[3 * j] = w * ((isFringe ? -1 : 1) * lag * 0.036 + walk * 0.008 * Math.sin(rhythm));
        guide[3 * j + 1] = w * (walk * 0.004 * (1 + Math.cos(2 * rhythm)) + Math.abs(lag) * 0.004);
        guide[3 * j + 2] = w * (walk * 0.008 * Math.cos(2 * rhythm) + lean * (isFringe ? 0.022 : -0.016));
      }

      for (let i = 0; i < part.rest.length; i += 3) {
        const x = part.rest[i];
        const y = part.rest[i + 1];
        const z = part.rest[i + 2];
        const w = weights[i];
        const tIdx = weights[i + 1];
        const k = Math.floor(tIdx);
        const u = tIdx - k;
        const amp = 1 + 0.14 * weights[i + 2];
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

  const show = (mode: MaleHairMode, flow: boolean) => {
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

  const pose: BoundMaleHair['pose'] = (state, m, rig) => {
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
