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

export type MaleWardrobeV1Slot = 'shirt' | 'shorts';

export interface MaleMeshPieceData {
  slot: MaleWardrobeV1Slot;
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundMaleWardrobePiece {
  slot: MaleWardrobeV1Slot;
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

// Calibrated palettes sampled directly from male_base_sheet1_1797348072649.jpg
const TANK_BASE: [number, number, number] = [246, 247, 250];
const TANK_HIGH: [number, number, number] = [254, 254, 255];
const TANK_SHADE: [number, number, number] = [210, 215, 224];
const TANK_TRIM: [number, number, number] = [178, 184, 196];
const TANK_INNER: [number, number, number] = [156, 162, 174];

const SHORTS_BASE: [number, number, number] = [174, 178, 184];
const SHORTS_HIGH: [number, number, number] = [194, 198, 204];
const SHORTS_SHADE: [number, number, number] = [126, 130, 138];
const SHORTS_LINE: [number, number, number] = [88, 92, 100];
const SHORTS_INNER_EDGE: [number, number, number] = [106, 110, 118];
const SHORTS_INNER_DEEP: [number, number, number] = [74, 78, 86];

// Catmull-Rom curve evaluator along authored cloth rails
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
  return Float32Array.from(xyz, (v, i) => EXPERIMENT_UNIT * (i % 3 === 1 ? MALE_FLOOR - v : v));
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

// Welded panel builder matching elfWardrobeV2 (shared vertices along centerline / seam)
function buildPanels(
  slot: MaleWardrobeV1Slot,
  zone: string,
  n: number,
  rows: number[],
  sides: number[],
  closedLoop: boolean,
  pointFn: (t: number, v: number, sign: number) => [number, number, number, [number, number, number]]
): MaleMeshPieceData {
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

// 1. White Cotton Tank Top (Regata Branca) — sculpted S-curve drape (+6..+9px OUTSIDE refined athletic male torso!)
//    Eliminates boxy side profile: follows proud pecs -> tapered lean waist -> lumbar curve -> hip hem,
//    with clean rear-scapula clearance for sitting & forward reach.
const TANK_RAILS: Array<[number, Array<[number, number]>]> = [
  [258, [[0, 30], [20, 29], [40, 25], [58, 15], [64, -12], [52, -31], [38, -42], [20, -49], [0, -52]]],
  [274, [[0, 38], [24, 37], [48, 32], [70, 20], [84, -13], [73, -38], [56, -50], [30, -57], [0, -59]]],
  [296, [[0, 47], [28, 47], [57, 39], [86, 19], [100, -14], [90, -44], [72, -61], [38, -67], [0, -69]]],
  [324, [[0, 60], [31, 61], [59, 51], [84, 27], [100, -12], [90, -44], [74, -63], [41, -69], [0, -71]]],
  [358, [[0, 59], [30, 60], [56, 51], [78, 26], [92, -8], [82, -36], [68, -54], [38, -61], [0, -63]]],
  [396, [[0, 52], [27, 52], [51, 44], [71, 22], [83, -5], [74, -29], [62, -44], [35, -51], [0, -53]]],
  [442, [[0, 48], [26, 48], [49, 40], [68, 20], [80, -4], [71, -26], [59, -40], [34, -45], [0, -46]]],
  [488, [[0, 49], [27, 49], [52, 41], [72, 21], [86, -4], [77, -28], [65, -43], [37, -48], [0, -50]]],
  [532, [[0, 54], [30, 54], [58, 46], [82, 26], [97, -6], [86, -35], [73, -52], [42, -57], [0, -59]]],
  [548, [[0, 56], [31, 56], [60, 48], [84, 28], [99, -7], [88, -37], [75, -54], [43, -59], [0, -61]]],
];

// Clean athletic U-scoop front neckline, symmetric front/back straps (t=0.20..0.30 & 0.70..0.80), deep armhole exposing deltoids!
const TANK_TOP_CURVE: Array<[number, number]> = [
  [0.00, 316], // front U-scoop neck center
  [0.08, 312],
  [0.15, 296], // neckline climbs crisply up to inner strap edge
  [0.20, 260], // inner edge of front shoulder strap
  [0.25, 263], // center of front shoulder strap
  [0.30, 268], // outer edge of front shoulder strap
  [0.35, 304], // front armhole curves cleanly down beside pec
  [0.42, 350],
  [0.50, 364], // deepest underarm point
  [0.58, 350],
  [0.65, 304], // back armhole climbs cleanly over scapula (clear of rear deltoid!)
  [0.70, 268], // outer edge of back shoulder strap
  [0.75, 263], // center of back shoulder strap
  [0.80, 260], // inner edge of back shoulder strap
  [0.87, 282], // back neckline curve
  [1.00, 288], // back neck center
];

function buildTankTop(): MaleMeshPieceData[] {
  const outerRows = Array.from({ length: 74 }, (_, i) => i / 73);
  const hemLipRows = [1.02, 1.05, 1.08];
  const allRows = [...outerRows, ...hemLipRows];

  const mainShell = buildPanels('shirt', 'Tronco', 88, allRows, [1, -1], false, (t, vRaw, sign) => {
    const upper = evalScalarCurve(TANK_TOP_CURVE, t);
    const lower = 548;
    const isLip = vRaw > 1;
    const lipT = isLip ? (vRaw - 1) / 0.08 : 0;
    const v = Math.min(1, vRaw);

    const yBase = mix(upper, lower, v);
    const y = isLip ? lower - lipT * 4.5 : yBase;

    const pts = sampleSection(TANK_RAILS, y);
    const [x0, z0] = curve2D(pts, t, false);

    // Subtle natural cotton drape folds matching Sheet 1 (lower waist diagonal creases + light armpit pull)
    const front = 1 - smooth((t - 0.36) / 0.38);
    const side = smooth(t / 0.5) * (1 - smooth((t - 0.5) / 0.5));
    const lowerFoldA =
      front *
      ridge((y - (492 - 0.25 * x0)) / 9) *
      smooth((x0 - 20) / 36) *
      smooth((538 - y) / 14);
    const lowerFoldB =
      front *
      ridge((y - (464 - 0.36 * x0)) / 10) *
      smooth((x0 - 32) / 30) *
      smooth((518 - y) / 16);
    const armpitFold =
      front *
      ridge((y - (358 + 0.18 * (76 - x0))) / 7.5) *
      smooth((x0 - 46) / 20) *
      smooth((84 - x0) / 16);

    const uDist = yBase - upper;
    const bDist = lower - yBase;
    const topRib = !isLip ? ridge((uDist - 2.2) / 2.0) : 0;
    const hemRib = !isLip ? ridge((bDist - 2.0) / 1.8) : 0;
    const sideSeam = ridge((t - 0.5) * 95);

    const foldPush = (lowerFoldA * 1.1 + lowerFoldB * 0.85 + topRib * 0.55 + hemRib * 0.45) * (isLip ? 0 : 1);
    const lipInset = isLip ? 5.2 * lipT : 0;

    const len = Math.hypot(x0, z0) || 1;
    const xx = Math.max(0, x0 + (x0 / len) * (foldPush - lipInset));
    const zz = z0 + (z0 / len) * (foldPush - lipInset);

    if (isLip) {
      return [sign * xx, y, zz, mix3(TANK_TRIM, TANK_INNER, lipT)];
    }

    const chestLit = front * ridge((y - 340) / 42) * smooth((72 - x0) / 36) * 0.42;
    const centerPecHint = front * ridge((y - 368) / 5.0) * smooth((32 - x0) / 18) * 0.24;
    const sideTurn = side * 0.26 + (1 - front) * 0.18;
    const foldShade = lowerFoldA * 0.46 + lowerFoldB * 0.34 + armpitFold * 0.36;
    const trim = clamp(topRib * 0.62 + hemRib * 0.52 + sideSeam * 0.24);

    let col = mix3(TANK_BASE, TANK_HIGH, chestLit);
    col = mix3(col, TANK_SHADE, clamp(centerPecHint + sideTurn + foldShade));
    col = mix3(col, TANK_TRIM, trim * 0.78);
    return [sign * xx, y, zz, col];
  });

  // Solid shoulder strap bridge wrapping snugly over top of bare trapezius/shoulder ridge (zero hover or poke-through)
  const capRows = Array.from({ length: 18 }, (_, i) => i / 17);
  const strapCaps = buildPanels('shirt', 'Tronco', 18, capRows, [1, -1], false, (u, v, sign) => {
    const tFront = mix(0.20, 0.30, u);
    const tBack = mix(0.80, 0.70, u);
    const yFront = evalScalarCurve(TANK_TOP_CURVE, tFront);
    const yBack = evalScalarCurve(TANK_TOP_CURVE, tBack);

    const ptsFront = sampleSection(TANK_RAILS, yFront);
    const ptsBack = sampleSection(TANK_RAILS, yBack);
    const [fx, fz] = curve2D(ptsFront, tFront, false);
    const [bx, bz] = curve2D(ptsBack, tBack, false);

    // Arch cleanly over trapezius slope (y=252 @ x=41 -> y=263 @ x=62) with zero floating wing
    const arch = Math.sin(Math.PI * v);
    const x = mix(fx, bx, v) + arch * 1.4;
    const z = mix(fz, bz, v);
    const y = mix(yFront, yBack, v) - arch * (11.5 - 1.5 * u);

    const edgeRib = ridge(u / 0.14) * 0.60 + ridge((1 - u) / 0.14) * 0.60;
    let col = mix3(TANK_BASE, TANK_HIGH, arch * 0.48);
    col = mix3(col, TANK_SHADE, v * 0.22);
    col = mix3(col, TANK_TRIM, clamp(edgeRib) * 0.72);
    return [sign * x, y, z, col];
  });

  return [mainShell, strapCaps];
}

// 2. Loose Heather-Grey Sweat Shorts (Bermuda Moletom) — sculpted drape over athletic glutes & fuller thighs
//    Waistband sits cleanly UNDER tank top hem (gy=532..548) and clears bare pelvis/briefs & glutes cleanly!
const PELVIS_SHORTS_RAILS: Array<[number, Array<[number, number]>]> = [
  [532, [[0, 50], [27, 49], [54, 42], [76, 24], [89, -6], [75, -45], [44, -52], [0, -53]]],
  [552, [[0, 53], [29, 52], [58, 44], [81, 27], [95, -7], [81, -52], [48, -59], [0, -60]]],
  [584, [[0, 55], [31, 55], [64, 49], [91, 33], [103, -8], [88, -58], [52, -64], [0, -65]]],
  [612, [[0, 53], [30, 54], [64, 52], [93, 35], [105, -8], [89, -59], [52, -63], [0, -62]]],
  [628, [[0, 48], [26, 52], [62, 54], [94, 36], [106, -7], [90, -58], [48, -60], [0, -54]]],
  [640, [[0, 36], [20, 49], [60, 55], [94, 36], [107, -7], [90, -57], [44, -57], [0, -40]]],
  [648, [[0, 19], [13, 45], [58, 56], [94, 36], [107, -7], [90, -56], [42, -55], [0, -22]]],
];

// Clean loose sweat shorts legs (gy=636 -> gy=768) — tailored athletic fleece drape with zero Topo poke-through
// and clean tapered lower hem that sits naturally over seated thighs without stiff barrel rings!
const LEG_SHORTS_RAILS: Array<[number, Array<[number, number]>]> = [
  [636, [[3, 30], [22, 52], [58, 56], [92, 42], [106, 12], [106, -14], [91, -48], [60, -58], [21, -52], [3, -30]]],
  [664, [[7, 24], [25, 50], [59, 54], [91, 40], [104, 11], [105, -14], [90, -47], [60, -55], [24, -49], [7, -23]]],
  [700, [[11, 20], [28, 47], [59, 51], [89, 36], [101, 10], [102, -13], [88, -43], [59, -50], [27, -44], [11, -19]]],
  [736, [[16, 17], [32, 43], [59, 46], [86, 32], [97, 8], [98, -11], [85, -39], [59, -45], [31, -39], [16, -16]]],
  [768, [[20, 16], [35, 40], [59, 43], [83, 29], [93, 7], [94, -10], [82, -36], [59, -42], [34, -36], [20, -15]]],
];

// Deterministic fine heather fleece texture (marled grey cotton look from Sheet 1)
function heatherGrain(x: number, y: number, z: number): number {
  const s1 = Math.sin(x * 1.37 + y * 0.89 + z * 0.63);
  const s2 = Math.sin(x * 2.91 - y * 1.73 + z * 2.11);
  return (s1 * 0.55 + s2 * 0.45) * 0.14;
}

function buildLooseSweatShorts(): MaleMeshPieceData[] {
  // Part A: Waistband & Pelvis (gy = 532..648, cleanly clearing bare pelvis & briefs!)
  const pelvisRows = Array.from({ length: 48 }, (_, i) => mix(532, 648, i / 47));
  const pelvis = buildPanels('shorts', 'Pernas', 76, pelvisRows, [1, -1], false, (t, y, sign) => {
    const pts = sampleSection(PELVIS_SHORTS_RAILS, y);
    const [x, z] = curve2D(pts, t, false);
    const front = smooth((z + 20) / 56);
    const outer = smooth((x - 42) / 52);

    // Ribbed elastic waistband relief at top (gy = 532..552)
    const wbMask = 1 - smooth((y - 552) / 3);
    const wbSeam = ridge((y - 533.5) / 1.8) * 0.72 + ridge((y - 552) / 1.9) * 0.78;
    const wbGather = wbMask * 0.8 * Math.sin(sign * x * 0.28);

    // Center front fly crease + diagonal crotch drape folds matching Sheet 1
    const flyLine = front * ridge(x / 1.8) * smooth((y - 548) / 10) * 0.82;
    const groinFoldA = front * ridge((y - (632 - 0.34 * x)) / 6.5) * smooth((64 - x) / 28) * smooth((x - 4) / 8) * 0.56;
    const groinFoldB = front * ridge((y - (616 - 0.46 * x)) / 7.5) * smooth((60 - x) / 26) * smooth((x - 10) / 10) * 0.36;

    // Slanted side pocket slash seam matching Sheet 1 (gy = 548..612 on front-lateral hip)
    let pocketLine = 0;
    if (y >= 546 && y <= 616 && x > 48 && z > -6) {
      const pT = clamp((y - 548) / 60);
      const xP = mix(64, 96, pT);
      const zP = mix(46, 20, pT);
      const dP = Math.hypot((x - xP) * 0.75, (z - zP) * 0.75);
      pocketLine = ridge(dP / 2.2) * 0.86;
    }

    const sideSeam = ridge((t - 0.52) * 110) * 0.44;
    const easeRelief = wbMask * 0.9 + wbGather * 0.3 + groinFoldA * 0.85;
    const len = Math.hypot(x, z) || 1;
    const xx = x + (x / len) * easeRelief * (x < 6 ? 0.2 : 1);
    const zz = z + (z / len) * easeRelief;

    const marl = heatherGrain(sign * xx, y, zz);
    let col = mix3(SHORTS_BASE, SHORTS_HIGH, clamp(front * 0.28 * (1 - outer * 0.45) + Math.max(0, marl)));
    col = mix3(col, SHORTS_SHADE, clamp((1 - front) * 0.34 + outer * 0.20 + groinFoldA + groinFoldB + wbMask * 0.12 + Math.max(0, -marl)));
    col = mix3(col, SHORTS_LINE, clamp(wbSeam + flyLine + pocketLine + sideSeam));
    return [sign * xx, y, zz, col];
  });

  // Part B: Loose Hanging Left & Right Sweat Shorts Legs (gy = 636 -> 768 outer + turned-in dark interior cuff 768 -> 716!)
  const outerLegSteps = Array.from({ length: 44 }, (_, i) => i / 43);
  const cuffSteps = [1.03, 1.08, 1.18, 1.32, 1.48];
  const legVSteps = [...outerLegSteps, ...cuffSteps];

  const legs = buildPanels('shorts', 'Pernas', 56, legVSteps, [1, -1], true, (t, sRaw, sign) => {
    const isInner = sRaw > 1;
    const innerT = isInner ? clamp((sRaw - 1) / 0.48) : 0;
    const y = isInner ? mix(768, 718, smooth(innerT)) : mix(636, 768, sRaw);
    const pts = sampleSection(LEG_SHORTS_RAILS, y);

    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    cx /= pts.length;
    cz /= pts.length;

    const [bx, bz] = curve2D(pts, t, true);

    const hemFrac = smooth((y - 648) / 108);
    const drapeWave =
      !isInner
        ? (1.7 * Math.sin(t * 25.13 + sign * 0.8) + 1.0 * Math.cos(t * 18.85 - 0.5)) * hemFrac
        : 0;
    const hemBead = !isInner ? ridge((765.5 - y) / 2.6) * 0.75 : 0;

    const dx = bx - cx;
    const dz = bz - cz;
    const dLen = Math.hypot(dx, dz) || 1;
    const inset = isInner ? mix(2.2, 6.2, smooth(innerT * 1.4)) : -(drapeWave + hemBead);

    const x = bx - (dx / dLen) * inset;
    const z = bz - (dz / dLen) * inset;

    if (isInner) {
      const col = mix3(SHORTS_INNER_EDGE, SHORTS_INNER_DEEP, smooth(innerT * 1.25));
      return [sign * x, y, z, col];
    }

    const front = smooth((z + 18) / 56);
    const outer = smooth((x - 58) / 48);
    const innerShadow = smooth((32 - x) / 24) * 0.34;
    const upperFold = ridge((y - 644) / 14) * smooth((58 - x) / 36) * front * 0.30;
    const drapeShade = Math.max(0, -drapeWave) * 0.14;
    const hemStitch = ridge((766 - y) / 2.2) * 0.78 + ridge((756 - y) / 1.5) * 0.32;
    const outerSeam = ridge((t - 0.45) * 90) * 0.42;

    const marl = heatherGrain(sign * x, y, z);
    let col = mix3(SHORTS_BASE, SHORTS_HIGH, clamp(front * 0.28 * (1 - outer * 0.4) + Math.max(0, drapeWave) * 0.12 + Math.max(0, marl)));
    col = mix3(col, SHORTS_SHADE, clamp((1 - front) * 0.36 + outer * 0.22 + innerShadow + upperFold + drapeShade + Math.max(0, -marl)));
    col = mix3(col, SHORTS_LINE, clamp(hemStitch + outerSeam));
    return [sign * x, y, z, col];
  });

  // Part C: Closed Crotch Saddle Gusset bridging left & right inseams smoothly below bare pelvis (gy=646..654)
  const gussetRows = Array.from({ length: 10 }, (_, i) => i / 9);
  const gusset = buildPanels('shorts', 'Pernas', 16, gussetRows, [1, -1], false, (u, v, sign) => {
    const x = mix(0, 14, v);
    const z = mix(34, -34, u);
    const sag = Math.sin(Math.PI * u) * 5.0;
    const y = mix(646, 648, v) + sag * (1 - v * 0.35);
    const col = mix3(SHORTS_SHADE, SHORTS_INNER_EDGE, 0.5);
    return [sign * x, y, z, col];
  });

  return [pelvis, legs, gusset];
}

export function buildMaleWardrobeV1Data(): MaleMeshPieceData[] {
  return [...buildTankTop(), ...buildLooseSweatShorts()];
}

export function bindMaleWardrobeV1(
  scene: THREE.Scene,
  piecesData: MaleMeshPieceData[],
  armGuide: ExperimentArmGuide,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0,
  faceOffsetY = 0
): BoundMaleWardrobePiece[] {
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
