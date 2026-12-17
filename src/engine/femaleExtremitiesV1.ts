/**
 * 100% Standalone Feminine Extremities Builder (V1) for Female Sheet (`female1` & `female2`):
 * - Created 100% from scratch (zero reference image, zero imports from male/maya/elf builders)
 * - Graceful feminine open palms facing forward (+Z) with slender 5 spread fingers and oval natural/gloss nails
 * - Proportional bare feminine feet grounded at FLOOR_Y = 1092 with sculpted arch, malleoli, 5 toes, and oval toenails
 */

const UNIT = 1.68 / 971;
const FLOOR_Y = 1092;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (x: number): number => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const bell = (x: number): number => Math.exp(-x * x);

function evalRail(keys: number[][], t: number): number[] {
  const n = keys.length - 1;
  const p = clamp01(t) * n;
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

const ARCH_PROFILE = [[0], [0.52], [0.81], [0.95], [1], [0.95], [0.81], [0.52], [0]];
const WIDTH_CURVE = [[-1], [-0.88], [-0.63], [-0.32], [0], [0.32], [0.63], [0.88], [1]];

// ============================================================================
// 1. STANDALONE FEMININE HANDS (Slender Open Palm + 5 Tapered Fingers)
//    Joins seamlessly to Aria's slender wrist at gy = 556..568 (x = 127..152, z = -7..+11)
// ============================================================================

// [xInner, xOuter, y, zMid, zPalmFront, zDorsalBack]
const FEMALE_PALM_RAILS: number[][] = [
  [127.0, 151.0, 554.0, 1.5, 11.0, -8.0],
  [128.4, 152.6, 565.0, 2.0, 10.6, -7.2],
  [129.8, 156.4, 575.0, 2.6, 10.8, -6.4],
  [131.0, 161.2, 586.0, 3.2, 11.2, -5.6],
  [131.8, 165.0, 597.0, 3.8, 11.4, -4.6],
  [132.4, 166.8, 606.0, 4.3, 11.0, -3.8],
  [133.2, 166.0, 612.5, 4.8, 9.8, -2.6],
  [135.2, 164.2, 617.5, 5.2, 8.4, -1.2],
];

function femalePalmPoint(u: number, v: number, dorsal: boolean): [number, number, number] {
  const [xIn, xOut, y, zMid, zFront, zBack] = evalRail(FEMALE_PALM_RAILS, v);
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const seam = smooth((v - 0.02) / 0.2);

  // Seamless wrist junction matching Aria's wrist cross-section at gy = 554..566
  const wristX = lerp(127.0 + (y - 554) * 0.14, 151.0 + (y - 554) * 0.09, u);
  const wristZ = dorsal
    ? evalRail([[1.5], [-6.8], [-8.0], [-5.8], [0.5]], u)[0] + (y - 554) * 0.05
    : evalRail([[1.5], [9.4], [11.0], [8.5], [0.5]], u)[0] - (y - 554) * 0.03;

  const x = lerp(xIn, xOut, (edge + 1) * 0.5);
  const thenarPad = bell((x - 157) / 9.2) * bell((y - 593) / 13.0) * 2.2;
  const hypoPad = bell((x - 137) / 7.2) * bell((y - 596) / 13.5) * 1.3;
  const palmHollow = bell((x - 148) / 8.0) * bell((y - 597) / 11.0) * 1.1;
  const knuckles =
    (bell((x - 137) / 3.0) + bell((x - 145) / 3.1) + bell((x - 154) / 3.1) + bell((x - 163) / 3.0)) *
    bell((y - 613.5) / 5.4);
  const knuckleArchY = (3.4 * bell((u - 0.56) / 0.34) - 2.0) * smooth((v - 0.72) / 0.28);

  const targetZ = dorsal ? zBack - 0.9 * knuckles : zFront + thenarPad + hypoPad - palmHollow;
  const palmPos: [number, number, number] = [x, y + knuckleArchY, zMid + (targetZ - zMid) * arch];
  return mix3([wristX, y, wristZ], palmPos, seam);
}

// 5 Slender Feminine Fingers: [centerX, centerY, centerZ, halfWidth, halfThickness]
const FEMALE_FINGER_RAILS: number[][][] = [
  // 0: Thumb
  [
    [155.0, 588.0, 5.8, 6.6, 5.8],
    [163.0, 595.0, 7.0, 6.0, 5.3],
    [170.2, 602.4, 8.0, 5.1, 4.7],
    [176.2, 609.0, 8.8, 4.5, 4.2],
    [181.0, 614.6, 9.4, 4.1, 3.8],
    [184.4, 619.0, 9.8, 3.6, 3.3],
    [186.4, 621.8, 10.1, 2.3, 2.1],
    [187.5, 623.2, 10.2, 0.0, 0.0],
  ],
  // 1: Index Finger
  [
    [160.8, 610.0, 4.6, 5.0, 4.7],
    [164.6, 621.0, 5.1, 4.4, 4.1],
    [167.8, 631.5, 5.6, 3.9, 3.7],
    [170.6, 640.5, 6.2, 3.6, 3.4],
    [173.0, 647.8, 6.8, 3.3, 3.1],
    [174.6, 653.0, 7.2, 2.8, 2.7],
    [175.4, 655.8, 7.5, 1.8, 1.7],
    [175.8, 657.2, 7.6, 0.0, 0.0],
  ],
  // 2: Middle Finger
  [
    [152.2, 613.0, 4.6, 5.2, 4.8],
    [154.0, 626.0, 5.0, 4.6, 4.3],
    [155.8, 638.0, 5.5, 4.1, 3.8],
    [157.4, 648.0, 6.0, 3.7, 3.5],
    [158.8, 656.0, 6.6, 3.4, 3.2],
    [159.8, 661.8, 7.1, 3.0, 2.8],
    [160.4, 665.0, 7.4, 1.9, 1.8],
    [160.7, 666.5, 7.5, 0.0, 0.0],
  ],
  // 3: Ring Finger
  [
    [143.6, 612.2, 4.6, 4.8, 4.5],
    [143.8, 624.8, 5.0, 4.3, 4.0],
    [144.0, 636.0, 5.5, 3.8, 3.6],
    [144.3, 645.2, 6.0, 3.5, 3.3],
    [144.6, 652.5, 6.5, 3.2, 3.0],
    [144.9, 657.8, 7.0, 2.7, 2.6],
    [145.1, 660.5, 7.3, 1.7, 1.6],
    [145.2, 662.0, 7.4, 0.0, 0.0],
  ],
  // 4: Pinky Finger (smoothly nested into hypothenar edge xIn=132.4..135.2, zero corner ledge!)
  [
    [136.4, 608.0, 4.8, 3.8, 3.7],
    [134.8, 618.4, 5.2, 3.5, 3.3],
    [133.4, 628.0, 5.7, 3.2, 3.0],
    [132.2, 636.0, 6.2, 2.9, 2.8],
    [131.2, 642.2, 6.7, 2.7, 2.6],
    [130.4, 646.6, 7.1, 2.4, 2.3],
    [130.0, 648.9, 7.4, 1.5, 1.4],
    [129.8, 650.2, 7.5, 0.0, 0.0],
  ],
];

function femaleFingerPoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [x, y, z, w, h] = evalRail(FEMALE_FINGER_RAILS[id], v);
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const dirAngle =
    id === 0
      ? evalRail([[0.70], [0.74], [0.77], [0.79], [0.81], [0.83], [0.84], [0.84]], v)[0]
      : Math.atan([0, 0.36, 0.16, 0.02, -0.16][id] * smooth(v / 0.22));
  const across = w * edge;
  const jointBump = dorsal
    ? 0.28 * bell((v - 0.36) / 0.055) + 0.20 * bell((v - 0.66) / 0.05)
    : -(0.24 * bell((v - 0.36) / 0.032) + 0.18 * bell((v - 0.66) / 0.03));
  const zSign = dorsal ? -1 : 1;
  return [
    x + Math.cos(dirAngle) * across,
    y - Math.sin(dirAngle) * across,
    z + zSign * arch * (h + jointBump) + across * (id === 0 ? 0.22 : 0.03),
  ];
}

// ============================================================================
// 2. STANDALONE FEMININE BARE FEET (Grounded cleanly at FLOOR_Y = 1092)
//    Joins seamlessly to Aria's slender ankle at gy = 1016..1028 (x = 45..69, z = -26..+12)
// ============================================================================

const FOOT_YAW = -0.075;
const FOOT_PIVOT_X = 56.0;
const FOOT_PIVOT_Z = -8.0;
const FOOT_CY = Math.cos(FOOT_YAW);
const FOOT_SY = Math.sin(FOOT_YAW);

function applyFootYaw([x, y, z]: [number, number, number]): [number, number, number] {
  const blend = smooth((y - 1014) / 30);
  const dx = x - FOOT_PIVOT_X;
  const dz = z - FOOT_PIVOT_Z;
  return [
    x + blend * (dx * FOOT_CY - dz * FOOT_SY - dx),
    y,
    z + blend * (dx * FOOT_SY + dz * FOOT_CY - dz),
  ];
}

// [xMed, hMed, zMed, xLat, hLat, zLat, zDorsal, hDorsal, zPlantar, hPlantar]
// Bare ankle starts at height = 76 (gy = 1016) matching female leg rails (x = 45..69, z = -26..+12)
const FEMALE_FOOT_RAILS: number[][] = [
  [45.0, 76.0, -9.0, 69.0, 76.0, -11.0, 11.5, 76.0, -26.0, 76.0],
  [44.5, 62.0, -8.5, 70.0, 62.0, -10.5, 13.5, 62.0, -28.0, 62.0],
  [44.0, 49.0, -7.5, 71.5, 47.0, -9.5, 17.0, 49.5, -31.5, 47.0],
  [43.2, 37.5, -6.0, 73.5, 34.5, -8.0, 22.5, 39.0, -35.0, 34.0],
  [42.5, 26.0, -4.0, 76.0, 22.5, -5.5, 29.0, 31.0, -37.0, 20.0],
  [42.0, 17.5, -0.5, 78.5, 14.5, -1.5, 34.5, 26.5, -36.0, 7.5],
  [41.5, 12.5, 5.0, 80.5, 9.5, 5.0, 39.5, 23.0, -30.0, 0.5],
  [41.0, 10.5, 14.0, 82.5, 7.8, 14.0, 43.5, 20.5, -17.0, 0.5],
  [40.2, 9.2, 25.0, 84.5, 6.8, 24.0, 47.0, 18.2, -1.0, 4.5],
  [39.4, 7.6, 37.0, 86.2, 5.8, 34.0, 50.5, 15.8, 17.0, 4.8],
  [38.8, 6.2, 48.0, 86.8, 5.2, 42.0, 53.5, 13.5, 35.0, 0.6],
  [38.4, 5.8, 54.0, 85.8, 5.0, 46.5, 56.5, 11.4, 46.5, 0.5],
  [39.2, 5.6, 56.8, 84.6, 5.0, 48.5, 58.8, 9.4, 52.5, 1.2],
];

function femaleFootPoint(u: number, v: number, sole: boolean): [number, number, number] {
  const [xM, hM, zM, xL, hL, zL, zD, hD, zP, hP] = evalRail(FEMALE_FOOT_RAILS, v);
  const a = 2 * u - 1;
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const widthMap = evalRail([[0], [0.05], [0.18], [0.34], [0.5], [0.66], [0.82], [0.95], [1]], u)[0];
  const x = lerp(xM, xL, widthMap);
  const hEdge = lerp(hM, hL, u);
  const zEdge = lerp(zM, zL, u);

  const medialArch = bell((v - 0.64) / 0.14) * bell((u - 0.2) / 0.2) * 5.6;
  const instepRidge = bell((v - 0.56) / 0.18) * bell((u - 0.36) / 0.25) * 2.8;
  const fore = smooth((v - 0.68) / 0.3);
  const halluxMount = bell((u - 0.18) / 0.18) * fore * 2.1;

  const h = hEdge + arch * ((sole ? hP : hD) - hEdge) + arch * (sole ? medialArch : instepRidge + halluxMount);
  const z = zEdge + arch * ((sole ? zP : zD) - zEdge) + fore * (1 - a * a) * (1.5 - 4.2 * a);

  const ankleOutline = sole
    ? [
        [45.0, -9.0],
        [50.0, -24.0],
        [62.0, -26.0],
        [69.0, -11.0],
      ]
    : [
        [45.0, -9.0],
        [50.0, 5.5],
        [57.5, 11.5],
        [64.5, 4.5],
        [69.0, -11.0],
      ];
  const joint = evalRail(ankleOutline, u);
  const b = smooth((v - 0.025) / 0.17);
  const finalX = lerp(joint[0], x, b);
  const finalZ = lerp(joint[1], z, b);
  return applyFootYaw([finalX, FLOOR_Y - Math.max(0.4, h), finalZ]);
}

// 5 Slender Feminine Toes grounded flat on FLOOR_Y = 1092:
// Natural space ONLY between Hallux (id 0) and 2nd toe; toes 2..5 sit snugly touching
// side-by-side while remaining 4 distinct separated toes with individual rounded tips & nails.
// [baseX, tipX, zRoot, zTip, halfW, rootTopH, distalTopH, nailScale]
const FEMALE_TOE_SPECS: number[][] = [
  [44.8, 44.5, 52.0, 86.5, 6.35, 12.6, 10.4, 0.72], // Hallux (flush medial edge + clear gap to 2nd toe)
  [57.2, 57.4, 53.4, 84.0, 4.72, 11.6, 9.2, 0.65],  // 2nd Toe
  [65.9, 66.0, 51.4, 79.4, 4.42, 10.8, 8.6, 0.62],  // 3rd Toe
  [73.8, 73.7, 48.2, 74.0, 4.10, 9.8, 7.9, 0.58],   // 4th Toe
  [80.9, 80.3, 43.8, 67.6, 3.78, 8.8, 7.0, 0.54],   // 5th Toe (gentle natural inward taper)
];

// Snug touching-contact side boundaries for toes 2..5 (leaving clean ~2.1u space ONLY after Hallux)
const PACKED_TOE_WALLS = [52.9, 61.7, 69.9, 77.5, 84.4];

function femaleToePoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [baseX, tipX, zRoot, zTip, halfW, rootTopH, distalTopH] = FEMALE_TOE_SPECS[id];
  const a = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const [p, wScale, topH, lowH] = evalRail(
    [
      [0.0, 1.04, rootTopH, 2.4],
      [0.24, 1.00, rootTopH - 0.5, 0.9],
      [0.46, 0.96, distalTopH + 0.5, 1.4],
      [0.64, 0.94, distalTopH + 0.8, 1.0],
      [0.80, 0.94, distalTopH - 0.2, 0.5],
      [0.92, 0.80, distalTopH - 1.0, 1.0],
      [0.982, 0.44, distalTopH * 0.68, 2.0],
      [1.0, 0.0, distalTopH * 0.44, distalTopH * 0.44],
    ],
    v
  );
  const z = lerp(zRoot, zTip, p) - a * wScale * (id === 0 ? -0.22 : 0.22);
  let x = lerp(baseX, tipX, p) + halfW * wScale * a;
  if (id > 0) {
    // Pack toes 2..5 into snug touching contact along the full shaft while keeping rounded separate tips
    const leftTouch = id === 1 ? 0.05 : -0.18;
    const rightTouch = id === 4 ? -0.05 : 0.18;
    const leftWall = PACKED_TOE_WALLS[id - 1] + leftTouch;
    const rightWall = PACKED_TOE_WALLS[id] + rightTouch;
    const slightDrift = (id === 4 ? -0.024 : 0.002) * (z - 52);
    const packedX = lerp(leftWall, rightWall, (a + 1) * 0.5) + slightDrift;
    const packBlend = smooth((z - 45) / 5.5) * (1 - smooth((p - 0.87) / 0.13));
    x = lerp(x, packedX, packBlend);
  }
  const sideH = lerp(lowH, topH, 0.44 - 0.04 * a);
  const h = sideH + ((dorsal ? topH : lowH) - sideH) * arch;
  return applyFootYaw([x, FLOOR_Y - Math.max(0.4, h), z]);
}

export interface FemaleExtremitiesResult {
  rest: Float32Array;
  base: Uint8Array;
  indices: number[];
  groups: [string, number, number][];
  parts: Array<{ name: string; start: number; end: number; side: number; n: number; m: number }>;
}

export function buildFemaleExtremitiesV1(
  skin: [number, number, number],
  warm: [number, number, number]
): FemaleExtremitiesResult {
  const coords: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const groups: [string, number, number][] = [];
  const parts: Array<{ name: string; start: number; end: number; side: number; n: number; m: number }> = [];

  function emitPatch(
    name: string,
    side: number,
    n: number,
    m: number,
    fn: (u: number, v: number) => [number, number, number],
    colorFn: (u: number, v: number) => [number, number, number]
  ) {
    const start = coords.length / 3;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const u = i / n;
        const v = j / m;
        const k = coords.length / 3;
        const [x, y, z] = fn(u, v);
        coords.push(x * side * UNIT, (FLOOR_Y - y) * UNIT, z * UNIT);
        const c = colorFn(u, v);
        colors.push(Math.round(c[0]), Math.round(c[1]), Math.round(c[2]));
        if (i && j) indices.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1);
      }
    }
    parts.push({ name, start, end: coords.length / 3, side, n, m });
  }

  function emitFemaleNail(
    id: number,
    side: number,
    isHand: boolean,
    surfaceFn: (u: number, v: number) => [number, number, number]
  ) {
    const width = isHand ? [0.58, 0.56, 0.58, 0.56, 0.54][id] : FEMALE_TOE_SPECS[id][7];
    const root = isHand ? (id === 0 ? 0.59 : 0.61) : id === 0 ? 0.54 : 0.6;
    const tip = isHand ? 0.82 : 0.82;
    const nailFn = (u: number, v: number): [number, number, number] => {
      const a = 2 * u - 1;
      const shape = 0.80 + 0.20 * smooth(v / 0.20) - 0.18 * smooth((v - 0.80) / 0.20);
      const t = root + (tip - root) * v + (0.036 - 0.056 * v) * a * a;
      const p = surfaceFn(0.5 + 0.5 * width * a * shape, t);
      const rise =
        -0.06 +
        smooth(Math.min(1 - Math.abs(a), v * 2, (1 - v) * 2) / 0.14) *
          (0.20 + 0.24 * (1 - a * a));
      if (isHand) p[2] -= rise * 0.58;
      else p[1] -= rise * 0.88;
      return p;
    };
    emitPatch(
      isHand ? 'unha da mão' : 'unha do pé',
      side,
      14,
      18,
      nailFn,
      (u, v) => {
        const edge = smooth((Math.abs(2 * u - 1) - 0.74) / 0.26);
        const rim = Math.max(edge, 1 - smooth(v / 0.11));
        const basePlate = mix3(mix3(skin, [244, 198, 192], 0.42), [254, 240, 234], smooth(v / 0.86));
        const lunula = 0.34 * bell((v - 0.15) / 0.1) * bell((u - 0.5) / 0.34);
        const freeEdge = smooth((v - 0.83) / 0.08) * 0.55;
        let col = mix3(basePlate, [255, 248, 244], lunula + freeEdge);
        col = mix3(col, mix3(warm, [186, 132, 122], 0.42), rim * (isHand ? 0.46 : 0.64));
        return col;
      }
    );
  }

  for (const side of [1, -1]) {
    // A. STANDALONE BARE FEMININE FEET
    let start = coords.length / 3;
    for (const sole of [false, true]) {
      emitPatch(
        sole ? 'planta' : 'peito do pé',
        side,
        38,
        62,
        (u, v) => femaleFootPoint(u, v, sole),
        (u, v) => {
          const tendon = !sole ? bell((v - 0.60) / 0.14) * bell((u - 0.36) / 0.26) * 0.10 : 0;
          const ankleBone = !sole ? bell((v - 0.18) / 0.1) * (bell((u - 0.14) / 0.12) + bell((u - 0.86) / 0.12)) * 0.12 : 0;
          return mix3(skin, warm, sole ? 0.30 * smooth((v - 0.28) / 0.3) : 0.10 * bell((v - 0.84) / 0.1) + tendon + ankleBone);
        }
      );
    }
    emitPatch(
      'base dos dedos',
      side,
      36,
      4,
      (u, v) => mix3(femaleFootPoint(u, 1, false), femaleFootPoint(u, 1, true), v),
      () => skin
    );
    for (let id = 0; id < 5; id++) {
      for (const top of [false, true]) {
        emitPatch(
          `dedo do pé ${id}`,
          side,
          16,
          28,
          (u, v) => femaleToePoint(id, u, v, top),
          (u, v) => {
            const sideEdge = Math.abs(2 * u - 1);
            const contactCrease =
              id > 0 && top
                ? smooth((sideEdge - 0.72) / 0.28) *
                  smooth((v - 0.06) / 0.14) *
                  (1 - smooth((v - 0.84) / 0.14)) *
                  (id === 1 && u < 0.5 ? 0.12 : id === 4 && u > 0.5 ? 0.08 : 0.34)
                : 0;
            return mix3(
              skin,
              warm,
              clamp01(0.20 * v + 0.24 * bell((v - 0.5) / 0.03) * bell((u - 0.5) / 0.38) + contactCrease)
            );
          }
        );
      }
      emitFemaleNail(id, side, false, (u, v) => femaleToePoint(id, u, v, true));
    }
    groups.push(['Pernas · pés', start, coords.length / 3]);

    // B. STANDALONE FEMININE HANDS
    start = coords.length / 3;
    for (const dorsal of [false, true]) {
      emitPatch(
        'palma',
        side,
        40,
        44,
        (u, v) => femalePalmPoint(u, v, dorsal),
        (u, v) => {
          if (dorsal) {
            const knuckleShade = 0.12 * bell((v - 0.86) / 0.045) * bell((u - 0.5) / 0.38);
            return mix3(skin, warm, knuckleShade);
          }
          const heartLine = 0.28 * bell((v - 0.72 + 0.08 * u) / 0.018);
          const lifeLine = 0.22 * bell((u - 0.68 + 0.14 * (v - 0.45)) / 0.036) * smooth((v - 0.2) / 0.22) * (1 - smooth((v - 0.74) / 0.16));
          const wristCrease = 0.16 * bell((v - 0.14) / 0.025);
          const centerHollow = 0.10 * bell((u - 0.48) / 0.22) * bell((v - 0.58) / 0.2);
          return mix3(skin, warm, clamp01((heartLine + lifeLine + wristCrease + centerHollow) * bell((u - 0.5) / 0.44)));
        }
      );
    }
    emitPatch(
      'entre os dedos',
      side,
      38,
      4,
      (u, v) => mix3(femalePalmPoint(u, 1, false), femalePalmPoint(u, 1, true), v),
      () => skin
    );
    for (let id = 0; id < 5; id++) {
      for (const dorsal of [false, true]) {
        emitPatch(
          `dedo da mão ${id}`,
          side,
          18,
          36,
          (u, v) => femaleFingerPoint(id, u, v, dorsal),
          (u, v) => {
            const crease =
              (bell((v - 0.36) / 0.024) + 0.72 * bell((v - 0.66) / 0.024)) *
              bell((u - 0.5) / 0.44) *
              (dorsal ? 0.18 : 0.34);
            return mix3(skin, warm, clamp01(0.16 * v + crease));
          }
        );
      }
      emitFemaleNail(id, side, true, (u, v) => femaleFingerPoint(id, u, v, true));
    }
    groups.push(['Dedo · mãos', start, coords.length / 3]);
  }

  return {
    rest: new Float32Array(coords),
    base: new Uint8Array(colors),
    indices,
    groups,
    parts,
  };
}
