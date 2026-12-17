import * as THREE from 'three';
import {
  EXPERIMENT_STRIDE,
  EXPERIMENT_UNIT,
  type ExperimentRigPoseState,
  type MotionSample,
  createPigmentMesh,
} from './experimentIdentityEngine';

export type ElfHairZone = 'cap' | 'fringe' | 'waves';
export type ElfHairMode = 'full' | 'short' | 'cap' | 'off';

export interface ElfHairPartData {
  zone: ElfHairZone;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundElfHair {
  pieces: Array<{
    zone: ElfHairZone;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  }>;
  show: (mode: ElfHairMode, flow: boolean) => void;
  pose: (
    state: ExperimentRigPoseState,
    movement: MotionSample,
    rig: { head: THREE.Matrix4; bones: THREE.Bone[]; skeleton: THREE.Skeleton }
  ) => void;
  tick: (dt: number) => boolean;
  dispose: () => void;
}

const ELF_FLOOR = 1092;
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

// Silver-ash hair palette sampled from Elf Sheet 2 (elf_outfit_fresh_vertical_1797301239673.jpg)
const HAIR: [number, number, number] = [228, 224, 217];
const HAIR_MID: [number, number, number] = [206, 200, 193];
const HAIR_SHADE: [number, number, number] = [152, 145, 138];
const HAIR_SHEEN: [number, number, number] = [250, 248, 244];

function evalSilverHairColor(
  xSigned: number,
  y: number,
  z: number,
  strandWave: number,
  edgeDark = 0,
  extraShade = 0
): [number, number, number] {
  const ang = Math.atan2(xSigned, z);
  const fiber = 0.5 + 0.5 * Math.sin(ang * 16 + y * 0.055 + strandWave * 3.1);
  const fine = 0.5 + 0.5 * Math.cos(ang * 32 - y * 0.035 + strandWave * 5.2);
  const crownSheen = bell((y - 144) / 18) * (0.62 + 0.38 * fiber) * smooth((z + 55) / 80);
  const napeShade = smooth((y - 216) / 44) * (0.32 + 0.45 * smooth((-z + 18) / 56));
  const partCrease = bell(xSigned / 3.2) * bell((y - 122) / 15) * 0.40;
  let c = mix3(HAIR, HAIR_MID, 0.22 + 0.30 * (1 - fiber) + 0.14 * (1 - fine));
  c = mix3(c, HAIR_SHEEN, clamp(crownSheen * 0.72));
  c = mix3(c, HAIR_SHADE, clamp(napeShade * 0.65 + partCrease + edgeDark + extraShade));
  return c;
}

function toMeters(xyz: number[]): Float32Array {
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? ELF_FLOOR - v : v));
}

// =========================================================================
// 1. CAP LAYER (Fitted Silver Scalp Dome with Organic Elf Ear Recess)
//    Directly modeled after gerador-v2/hair-cap.js
// =========================================================================
const CAP_PROFILE: number[][] = [
  // [y, x0,z0, x1,z1, x2,z2, x3,z3, x4,z4, x5,z5, x6,z6] (front center -> side -> back center)
  [107.5, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
  [111, 0, 21, 7, 20, 14, 17, 19, 11, 21, 2, 17, -14, 0, -22],
  [118, 0, 41, 14, 40, 26, 35, 36, 23, 39, 5, 33, -27, 0, -41],
  [128, 0, 56, 19, 55, 35, 48, 46, 33, 50, 7, 43, -36, 0, -51],
  [142, 0, 64, 21, 63, 39, 56, 52, 38, 56, 7, 50, -42, 0, -58],
  [158, 0, 65, 22, 64, 41, 58, 55, 39, 59, 6, 53, -46, 0, -63],
  [176, 0, 65, 22, 64, 41, 57, 56, 38, 60, 4, 54, -47, 0, -64],
  [194, 0, 61, 21, 60, 39, 53, 55, 36, 59, 3, 53, -46, 0, -63],
  [212, 0, 58, 20, 56, 36, 49, 53, 33, 57, 2, 51, -43, 0, -59],
  [230, 0, 55, 18, 52, 34, 44, 50, 30, 54, 1, 47, -38, 0, -53],
  [248, 0, 51, 16, 48, 30, 40, 45, 26, 48, 0, 40, -32, 0, -45],
];

// Hairline contour around forehead -> temple -> ear recess (u=0.47..0.64) -> nape
const CAP_HAIRLINE: Array<[number, number]> = [
  [0.0, 152],
  [0.10, 152],
  [0.20, 155],
  [0.30, 166],
  [0.38, 182],
  [0.44, 194],
  [0.50, 185], // Recess arch above pointed elf ear root!
  [0.58, 184],
  [0.65, 198],
  [0.72, 222],
  [0.84, 238],
  [1.0, 245],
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

function buildCap(): ElfHairPartData {
  const xyz: number[] = [0, 107.5, 1];
  const rgb: number[] = [...evalSilverHairColor(0, 107.5, 1, 0, 0, 0)];
  const indices: number[] = [];
  const n = 64;
  const m = 34;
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
          const y = mix(107.5, edge, v * (0.24 + 0.76 * v));
          const tuck = clamp((u - 0.60) / 0.22);
          const turn = 1 - (0.14 + 0.34 * tuck) * Math.pow(Math.max(0, (v - 0.94) / 0.06), 2);
          const x = sign * evalCapScalp(u, y, 1) * turn;
          const z = evalCapScalp(u, y, 2) * turn;
          id = xyz.length / 3;
          xyz.push(x, y, z);
          const edgeDark = 0.20 * bell((v - 1) / 0.09);
          const col = evalSilverHairColor(x, y, z, u * 3.5, edgeDark, 0.06 * v * v);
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
// 2. FRINGE LAYER (Wispy Anime Bangs & Cheek Framing Side Strands)
//    Directly modeled after gerador-v2/hair-front.js quadratic ribbons
// =========================================================================
function evalRibbonPath(keys: number[][], t: number): number[] {
  const x = clamp(t) * (keys.length - 1);
  const k = Math.min(keys.length - 2, Math.floor(x));
  const v = x - k;
  const at = (i: number) => keys[Math.max(0, Math.min(keys.length - 1, i))];
  return keys[k].map((b, j) => cubic(at(k - 1)[j], b, at(k + 1)[j], at(k + 2)[j], v));
}

function buildFringe(): ElfHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  // Each key row: [xL, yL, zL,  xMid, yMid, zMid,  xR, yR, zR]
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
        const col = evalSilverHairColor(sx, py, sz, phase + u * 2.2, edgeShade, tipShade);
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

  // Center wispy bangs (fine feathered tips parting gently above the emerald eyes)
  const centerBang: number[][] = [
    [-4.5, 130, 56, 0, 129, 59, 4.5, 130, 56],
    [-6.0, 152, 65.5, 0, 151, 68.5, 6.0, 152, 65.5],
    [-4.8, 174, 67.2, 0.2, 174, 69.2, 4.8, 174, 67.2],
    [-2.4, 189, 65.2, 0.3, 190, 66.5, 2.4, 189, 65.2],
    [-0.3, 199, 63.0, 0.2, 199.5, 63.5, 0.6, 199, 63.0],
  ];
  addRibbon(centerBang, 1, 10, 28, 0.4, 1.01);

  // Inner brow bangs (left & right wispy tufts)
  const innerBang: number[][] = [
    [3.5, 128, 56, 10.5, 127, 58, 17.5, 130, 54],
    [4.5, 152, 66, 12.5, 151, 68, 20.5, 153, 63],
    [6.5, 174, 66.5, 13.5, 174, 68.5, 20.0, 175, 63.5],
    [10.0, 188, 63.5, 14.5, 189, 65.2, 18.5, 188, 61.5],
    [13.8, 196, 60.5, 14.8, 196.5, 61.2, 15.6, 196, 60.2],
  ];

  // Outer brow framing bang curving smoothly toward the temple
  const outerBang: number[][] = [
    [15, 128, 53, 25, 128, 50, 35, 134, 42],
    [18, 152, 63.5, 29, 151, 60.5, 40, 155, 51],
    [22, 174, 63.0, 32, 173, 59.5, 42, 176, 48],
    [28, 190, 57.5, 36, 190, 54.0, 44, 191, 43],
    [36, 202, 48.0, 39, 203, 46.5, 42, 202, 42],
  ];

  // Cheekbone side-framing bob lock (sweeps neatly down in front of the pointed elf ear & curls toward jaw!)
  const cheekLock: number[][] = [
    [30, 132, 44, 41, 133, 35, 49, 138, 22],
    [37, 158, 51, 48, 158, 41, 56, 162, 26],
    [41, 184, 48, 51, 185, 37, 57, 187, 21],
    [40, 212, 44, 49, 214, 34, 54, 216, 18],
    [36, 236, 40, 44, 238, 32, 48, 239, 19],
    [30, 253, 38, 35, 255, 34, 39, 254, 27],
    [26, 260, 37, 28, 261, 35.5, 30, 260, 34],
  ];

  for (const s of [1, -1]) {
    addRibbon(innerBang, s, 10, 28, s > 0 ? 1.2 : 2.3, 1.0);
    addRibbon(outerBang, s, 12, 30, s > 0 ? 3.1 : 4.2, 0.99);
    addRibbon(cheekLock, s, 14, 38, s > 0 ? 5.0 : 6.1, 0.98);
  }

  return {
    zone: 'fringe',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

// =========================================================================
// 3. WAVES / BOB LAYER (Layered Silver-Ash Bob Strands with Spring Physics)
//    Directly modeled after gerador-v2/hair-back.js
// =========================================================================
// Side-to-back cross-section guide rails from crown (y=112) down to curled bob hem (y=270)
// [y,  x0,z0 (behind ear), x1,z1 (side), x2,z2 (rear-side), x3,z3 (mid-back), x4,z4 (center-back)]
const BOB_RAILS: number[][] = [
  [112, 16, 8, 22, 0, 21, -13, 12, -21, 0, -24],
  [124, 34, 10, 45, 0, 44, -23, 26, -40, 0, -48],
  [140, 43, 6, 56, -4, 55, -29, 34, -49, 0, -58],
  [160, 46, -2, 60, -10, 60, -33, 38, -54, 0, -64],
  [182, 46, -15, 59, -20, 60, -36, 39, -56, 0, -66], // Sweeps cleanly behind pointed elf ear root!
  [202, 44, -22, 57, -26, 59, -39, 39, -57, 0, -67], // Full pointed elf ear clearance!
  [222, 44, -14, 58, -18, 59, -37, 38, -56, 0, -66],
  [240, 43, -4, 57, -8, 56, -34, 35, -53, 0, -62],
  [256, 39, 6, 51, -2, 49, -29, 30, -46, 0, -54],
  [270, 32, 12, 41, 2, 38, -23, 22, -37, 0, -44],
];

function evalBobGuide(y: number): number[] {
  let i = 0;
  while (i < BOB_RAILS.length - 2 && BOB_RAILS[i + 1][0] < y) i++;
  const a = BOB_RAILS[Math.max(0, i - 1)];
  const b = BOB_RAILS[i];
  const c = BOB_RAILS[i + 1];
  const d = BOB_RAILS[Math.min(BOB_RAILS.length - 1, i + 2)];
  const v = clamp((y - b[0]) / Math.max(0.0001, c[0] - b[0]));
  return b.map((q, j) => cubic(a[j], q, c[j], d[j], v));
}

function evalBobCross(row: number[], u: number): [number, number] {
  if (u < 0) return [row[1] + u * 2.5 * (row[3] - row[1]), row[2] + u * 2.5 * (row[4] - row[2])];
  if (u > 1) {
    const [x, z] = evalBobCross(row, 2 - u);
    return [-x, z];
  }
  const s = clamp(u) * 4;
  const i = Math.min(3, Math.floor(s));
  const coord = (j: number) =>
    cubic(row[j + 2 * Math.max(0, i - 1)], row[j + 2 * i], row[j + 2 * i + 2], row[j + 2 * Math.min(4, i + 2)], s - i);
  return [coord(1), coord(2)];
}

function buildBobWaves(): ElfHairPartData {
  const xyz: number[] = [];
  const rgb: number[] = [];
  const indices: number[] = [];

  function addLock(side: number, center: number, half: number, endY: number, phase: number, rise: number, isBase = false) {
    const n = isBase ? 26 : 10;
    const m = isBase ? 44 : 48;
    const baseIndex = xyz.length / 3;

    for (let j = 0; j <= m; j++) {
      const v = j / m;
      const y = mix(114, endY, v);
      const row = evalBobGuide(y);
      const root = smooth(v / 0.18);
      const taper = isBase ? 1 : 1 - 0.94 * smooth((v - 0.72) / 0.28);
      const curlIn = smooth((v - 0.76) / 0.24);
      const drift = isBase ? 0 : 0.024 * Math.sin(v * 9.5 + phase);

      for (let i = 0; i <= n; i++) {
        const f = i / n;
        const w = 2 * f - 1;
        const u = isBase ? f : center + drift + half * w * taper * (0.76 + 0.24 * root);
        const [x, z] = evalBobCross(row, u);
        const [ax, az] = evalBobCross(row, u - 0.01);
        const [bx, bz] = evalBobCross(row, u + 0.01);
        const len = Math.max(0.001, Math.hypot(bx - ax, bz - az));

        const crest = bell((w + 0.08) / 0.64) + 0.16 * bell((w - 0.55) / 0.22);
        const flute = 0.35 * Math.sin(14 * f + phase);
        const h = isBase ? -1.4 : (rise * crest + flute + 1.1) * root * (0.28 + 0.72 * taper);

        // Organic clearance around pointed elf ear root for both lining and outer bob locks
        const earPush = smooth((0.30 - u) / 0.26) * bell((y - 199) / 20);
        const sx = x - h * ((bz - az) / len) - curlIn * 2.8 * (1 - u * 0.4) - earPush * 3.5;
        const sz = z + h * ((bx - ax) / len) - earPush * 9.5;
        const sy = isBase ? y - 3.5 * curlIn * (0.5 + 0.5 * Math.cos(14 * f)) : y + curlIn * w * taper * 2.5;

        xyz.push(side * sx, sy, sz);

        const edge = isBase ? 0 : bell((Math.abs(w) - 1) / 0.15) * 0.22;
        const col = evalSilverHairColor(
          side * sx,
          sy,
          sz,
          phase + f * 2.0,
          edge,
          isBase ? 0.24 : 0.10 * (1 - crest) + 0.14 * curlIn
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
    // Inner solid bob lining so zero bald gaps appear between moving locks
    addLock(side, 0.5, 0.5, 258, 0, 0, true);
    // 7 sculpted overlapping outer bob strands per side (feathered hem around y = 256..270)
    const ends = side > 0 ? [257, 264, 268, 265, 270, 266, 268] : [260, 266, 264, 269, 265, 268, 266];
    for (let k = 0; k < ends.length; k++) {
      addLock(side, 0.16 + k * 0.135, 0.12, ends[k], 1.7 * k + (side > 0 ? 0.8 : 2.9), 3.6 + 1.1 * (k % 3));
    }
    // Fine feathered accent tips along the outer bob curve
    for (let k = 0; k < 3; k++) {
      addLock(side, 0.22 + k * 0.23, 0.036, 264 + (k % 2) * 5, 5.2 + k + side, 5.2);
    }
  }

  return {
    zone: 'waves',
    rest: toMeters(xyz),
    colors: new Uint8Array(new Uint8ClampedArray(rgb).buffer),
    indices,
  };
}

export function buildElfHairV2Data(): ElfHairPartData[] {
  return [buildCap(), buildFringe(), buildBobWaves()];
}

// =========================================================================
// Spring-Damped 3D Hair Physics Engine (adapted directly from gerador-v2/hair.js)
// =========================================================================
const GUIDE_STEPS = 48;

export function bindElfHairV2(scene: THREE.Scene, parts: ElfHairPartData[]): BoundElfHair {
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
      const y = ELF_FLOOR - part.rest[i + 1] / EXPERIMENT_UNIT;
      // Blend bob ends subtly into torso frame while keeping roots 100% locked to skull
      weights[i] = isFringe ? smooth((y - 195) / 68) * 0.35 : smooth((y - 185) / 86) * 0.58;
      weights[i + 1] = Math.min(0.999999, Math.max(0, (y - 148) / (isFringe ? 115 : 124))) * GUIDE_STEPS;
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

      const scale = isFringe ? 0.55 : 1.0;
      for (let j = 0; j <= GUIDE_STEPS; j++) {
        const t = j / GUIDE_STEPS;
        const w = t * t * (2 - t) * scale;
        const rhythm = phase - 2.2 * t + (isFringe ? 1.1 : 0);
        guide[3 * j] = w * ((isFringe ? -1 : 1) * lag * 0.052 + walk * 0.014 * Math.sin(rhythm));
        guide[3 * j + 1] = w * (walk * 0.005 * (1 + Math.cos(2 * rhythm)) + Math.abs(lag) * 0.006);
        guide[3 * j + 2] = w * (walk * 0.011 * Math.cos(2 * rhythm) + lean * (isFringe ? 0.038 : -0.026));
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

  const show = (mode: ElfHairMode, flow: boolean) => {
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

  const pose: BoundElfHair['pose'] = (state, m, rig) => {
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
