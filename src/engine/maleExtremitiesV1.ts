/**
 * 100% Standalone Masculine Extremities Builder (V1) for Male Sheet 1 (`male1`):
 * - Broad athletic masculine open hands with palm facing forward (+Z),
 *   muscular thenar/hypothenar pads, 5 thicker spread masculine fingers, and square-rounded dorsal nails.
 * - Broader, longer masculine bare feet with 5 robust toes, interdigital big-toe gap,
 *   natural flat toenails, and sculpted 3D dark charcoal rubber flip-flops (contoured sole + 3D Y-strap).
 *
 * ZERO female hand or foot coordinates or builders are imported or reused here.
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
// 1. STANDALONE MASCULINE HANDS (Broad Palm Facing Forward + 5 Spread Fingers)
//    Connects seamlessly to refined oval male wrist at gy = 556..568 (x = 139..168, z = -9..+13)
//    Proportional hand length: wrist 562 -> knuckles 624 -> middle fingertip 678 (~116px)
// ============================================================================

// [xInner, xOuter, y, zMid, zPalmFront, zDorsalBack]
const MALE_PALM_RAILS: number[][] = [
  [139.0, 167.0, 556.0, 2.0, 13.0, -9.0],
  [141.0, 168.0, 566.0, 2.2, 12.6, -8.2],
  [142.0, 173.0, 576.0, 2.8, 12.8, -7.2],
  [143.0, 180.0, 588.0, 3.4, 13.4, -6.2],
  [144.0, 187.0, 600.0, 4.0, 13.6, -5.2],
  [145.0, 190.5, 611.0, 4.5, 13.2, -4.4],
  [146.0, 189.5, 620.0, 5.0, 11.8, -3.0],
  [147.5, 187.0, 625.5, 5.4, 10.0, -1.2],
];

function malePalmPoint(u: number, v: number, dorsal: boolean): [number, number, number] {
  const [xIn, xOut, y, zMid, zFront, zBack] = evalRail(MALE_PALM_RAILS, v);
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const seam = smooth((v - 0.02) / 0.2);

  // Seamless wrist junction matching refined male oval forearm cross-section at gy=556..568
  const wristX = lerp(139.0 + (y - 556) * 0.17, 167.0 + (y - 556) * 0.09, u);
  const wristZ = dorsal
    ? evalRail([[2.2], [-7.2], [-9.0], [-6.5], [0.0]], u)[0] + (y - 556) * 0.06
    : evalRail([[2.2], [11.0], [13.0], [10.0], [0.0]], u)[0] - (y - 556) * 0.04;

  const x = lerp(xIn, xOut, (edge + 1) * 0.5);
  // Muscular masculine pads: strong thenar eminence (thumb side, high x) + solid hypothenar (pinky side, low x)
  const thenarPad = bell((x - 178) / 11.0) * bell((y - 598) / 14.0) * 3.0;
  const hypoPad = bell((x - 151) / 8.5) * bell((y - 602) / 14.5) * 1.8;
  const palmHollow = bell((x - 166) / 9.5) * bell((y - 604) / 12.0) * 1.2;
  // Pronounced masculine dorsal knuckles (MCP joints) + natural distal knuckle arch (longest at middle finger)
  const knuckles =
    (bell((x - 150) / 3.4) + bell((x - 161.5) / 3.5) + bell((x - 173) / 3.6) + bell((x - 184) / 3.5)) *
    bell((y - 621) / 6.2);
  const knuckleArchY = (4.0 * bell((u - 0.56) / 0.34) - 2.4) * smooth((v - 0.7) / 0.3);

  const targetZ = dorsal
    ? zBack - 1.6 * knuckles
    : zFront + thenarPad + hypoPad - palmHollow;

  const palmPos: [number, number, number] = [
    x,
    y + knuckleArchY,
    zMid + (targetZ - zMid) * arch,
  ];
  return mix3([wristX, y, wristZ], palmPos, seam);
}

// 5 Proportional Masculine Fingers (connected to palm at gy=618..624, reaching mid-thigh gy=678):
// [centerX, centerY, centerZ, halfWidth, halfThickness]
// Order: 0 = Thumb (outward/+x), 1 = Index, 2 = Middle, 3 = Ring, 4 = Pinky (inward)
const MALE_FINGER_RAILS: number[][][] = [
  // 0: Masculine Thumb (flares cleanly outward from broad thenar base to [214, 632])
  [
    [176.0, 594.0, 6.8, 8.4, 7.2],
    [185.0, 601.5, 8.2, 7.6, 6.6],
    [193.5, 609.5, 9.4, 6.6, 6.0],
    [200.5, 616.5, 10.2, 5.9, 5.4],
    [206.0, 622.5, 10.8, 5.4, 5.0],
    [210.2, 627.2, 11.2, 4.8, 4.4],
    [212.6, 630.0, 11.4, 3.1, 2.8],
    [214.0, 631.5, 11.5, 0.0, 0.0],
  ],
  // 1: Index Finger (spread outward to [203, 668])
  [
    [183.5, 617.0, 5.4, 6.6, 5.9],
    [188.0, 629.0, 5.8, 5.7, 5.2],
    [192.2, 640.5, 6.3, 5.1, 4.8],
    [195.8, 650.0, 6.8, 4.8, 4.5],
    [199.0, 657.8, 7.4, 4.4, 4.2],
    [201.2, 663.5, 7.9, 3.9, 3.8],
    [202.3, 666.6, 8.2, 2.5, 2.4],
    [202.8, 668.2, 8.3, 0.0, 0.0],
  ],
  // 2: Middle Finger (longest, robust, to [184, 678])
  [
    [172.5, 620.0, 5.4, 6.8, 6.1],
    [174.8, 634.0, 5.8, 5.9, 5.4],
    [177.2, 647.0, 6.2, 5.3, 5.0],
    [179.4, 657.5, 6.7, 5.0, 4.7],
    [181.2, 666.2, 7.2, 4.6, 4.4],
    [182.6, 672.8, 7.7, 4.1, 3.9],
    [183.4, 676.4, 8.0, 2.6, 2.5],
    [183.8, 678.0, 8.1, 0.0, 0.0],
  ],
  // 3: Ring Finger (to [164, 673])
  [
    [161.0, 619.5, 5.4, 6.4, 5.8],
    [161.6, 633.0, 5.8, 5.5, 5.1],
    [162.2, 645.5, 6.2, 4.9, 4.7],
    [162.8, 655.0, 6.7, 4.6, 4.4],
    [163.2, 662.8, 7.2, 4.3, 4.1],
    [163.6, 668.6, 7.7, 3.9, 3.7],
    [163.8, 671.5, 8.0, 2.4, 2.3],
    [163.9, 673.0, 8.1, 0.0, 0.0],
  ],
  // 4: Pinky Finger (spread slightly inward to [143, 661])
  [
    [150.0, 616.5, 5.6, 5.8, 5.3],
    [148.4, 628.0, 6.0, 4.9, 4.6],
    [146.8, 638.5, 6.4, 4.4, 4.2],
    [145.6, 646.5, 6.9, 4.1, 4.0],
    [144.4, 652.8, 7.4, 3.8, 3.7],
    [143.6, 657.6, 7.8, 3.4, 3.3],
    [143.0, 660.0, 8.1, 2.1, 2.0],
    [142.8, 661.4, 8.2, 0.0, 0.0],
  ],
];

function maleFingerPoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [x, y, z, w, h] = evalRail(MALE_FINGER_RAILS[id], v);
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const dirAngle =
    id === 0
      ? evalRail([[0.72], [0.76], [0.79], [0.81], [0.83], [0.85], [0.86], [0.86]], v)[0]
      : Math.atan([0, 0.41, 0.2, 0.04, -0.18][id] * smooth(v / 0.22));
  const across = w * edge;
  // Subtle joint articulation bumps on dorsal side & slight crease indents on palmar side
  const jointBump = dorsal
    ? 0.45 * bell((v - 0.36) / 0.055) + 0.32 * bell((v - 0.66) / 0.05)
    : -(0.32 * bell((v - 0.36) / 0.032) + 0.24 * bell((v - 0.66) / 0.03));
  const zSign = dorsal ? -1 : 1;
  return [
    x + Math.cos(dirAngle) * across,
    y - Math.sin(dirAngle) * across,
    z + zSign * arch * (h + jointBump) + across * (id === 0 ? 0.24 : 0.04),
  ];
}

// ============================================================================
// 2. STANDALONE MASCULINE BARE FEET + 3D DARK CHARCOAL RUBBER FLIP-FLOPS
//    Connects seamlessly to male ankle at gy = 1014..1026 (x = 54..90, z = -40..+11)
//    Flip-flop sole grounded flat on floor (gy = 1081..1092); bare foot rests ON footbed (height >= 11)
// ============================================================================

const FOOTBED_H = 11.0; // Flip-flop rubber sole thickness (11px -> gy = 1081.0)
const FOOT_YAW = -0.105; // Moderate masculine outward toe-out (~6 deg, matching Sheet 1)
const FOOT_PIVOT_X = 64.5;
const FOOT_PIVOT_Z = -11.0;
const FOOT_CY = Math.cos(FOOT_YAW);
const FOOT_SY = Math.sin(FOOT_YAW);

function applyFootYaw([x, y, z]: [number, number, number]): [number, number, number] {
  const blend = smooth((y - 1012) / 30);
  const dx = x - FOOT_PIVOT_X;
  const dz = z - FOOT_PIVOT_Z;
  return [
    x + blend * (dx * FOOT_CY - dz * FOOT_SY - dx),
    y,
    z + blend * (dx * FOOT_SY + dz * FOOT_CY - dz),
  ];
}

// [xMed, hMed, zMed, xLat, hLat, zLat, zDorsal, hDorsal, zPlantar, hPlantar]
// Ankle starts at height=78 (gy=1014) matching refined 29px male ankle (x=50..79, z=-31..+12)
const MALE_FOOT_RAILS: number[][] = [
  [50.0, 78.0, -12.0, 79.0, 78.0, -14.0, 12.0, 78.0, -31.0, 78.0],
  [49.5, 64.0, -11.5, 80.5, 64.0, -13.5, 14.0, 64.0, -33.0, 64.0],
  [48.5, 52.0, -10.0, 82.5, 50.0, -12.0, 18.0, 52.0, -37.0, 50.0],
  [47.5, 42.0, -8.5, 85.0, 39.0, -10.5, 24.0, 42.0, -40.5, 38.0],
  [46.5, 32.0, -6.0, 88.0, 29.0, -8.0, 31.0, 35.0, -43.0, 25.0],
  [46.0, 24.0, -2.5, 91.0, 22.0, -3.5, 37.0, 31.0, -42.5, 15.5],
  [45.5, 21.0, 4.0, 93.5, 18.0, 4.0, 42.0, 29.0, -36.0, 11.4],
  [45.0, 19.5, 14.0, 96.0, 16.5, 14.0, 46.5, 27.5, -22.0, 11.4],
  [44.2, 18.5, 26.0, 98.5, 15.5, 25.0, 50.5, 25.5, -3.0, 14.2],
  [43.2, 17.0, 39.0, 100.5, 15.0, 36.0, 54.5, 23.8, 18.0, 14.5],
  [42.5, 16.0, 51.0, 101.5, 15.0, 45.0, 58.0, 22.2, 38.0, 11.5],
  [41.8, 16.0, 58.0, 100.5, 15.0, 50.0, 61.5, 20.5, 50.0, 11.4],
  [41.8, 16.5, 62.0, 99.0, 15.0, 52.0, 64.0, 18.0, 57.0, 12.2],
];

function maleFootPoint(u: number, v: number, sole: boolean): [number, number, number] {
  const [xM, hM, zM, xL, hL, zL, zD, hD, zP, hP] = evalRail(MALE_FOOT_RAILS, v);
  const a = 2 * u - 1;
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const widthMap = evalRail([[0], [0.05], [0.18], [0.34], [0.5], [0.66], [0.82], [0.95], [1]], u)[0];
  const x = lerp(xM, xL, widthMap);
  const hEdge = lerp(hM, hL, u);
  const zEdge = lerp(zM, zL, u);

  // Subtle masculine medial arch + prominent ankle malleoli + broad dorsal extensor ridge
  const medialArch = bell((v - 0.64) / 0.14) * bell((u - 0.2) / 0.2) * 5.2;
  const instepRidge = bell((v - 0.56) / 0.18) * bell((u - 0.36) / 0.25) * 3.4;
  const fore = smooth((v - 0.68) / 0.3);
  const halluxMount = bell((u - 0.18) / 0.18) * fore * 2.8;

  const h =
    hEdge +
    arch * ((sole ? hP : hD) - hEdge) +
    arch * (sole ? medialArch : instepRidge + halluxMount);

  const z =
    zEdge +
    arch * ((sole ? zP : zD) - zEdge) +
    fore * (1 - a * a) * (1.8 - 4.8 * a);

  // Seamless male ankle collar matching refined leg cross-section at gy=1014..1026 (x=50..79, z=-31..+12)
  const ankleOutline = sole
    ? [
        [50.0, -12.0],
        [56.0, -29.0],
        [71.0, -31.0],
        [79.0, -14.0],
      ]
    : [
        [50.0, -12.0],
        [56.0, 5.0],
        [65.0, 12.0],
        [74.0, 4.0],
        [79.0, -14.0],
      ];
  const joint = evalRail(ankleOutline, u);
  const b = smooth((v - 0.025) / 0.17);
  const finalX = lerp(joint[0], x, b);
  const finalZ = lerp(joint[1], z, b);
  return applyFootYaw([finalX, FLOOR_Y - Math.max(FOOTBED_H + 0.2, h), finalZ]);
}

// 5 Robust Masculine Toes aligned under refined 29px ankle (shifted -5px medial)
const MALE_TOE_SPECS: number[][] = [
  [49.6, 49.0, 56.5, 94.5, 8.2, 24.4, 21.6, 0.72], // Big Toe (Hallux)
  [66.2, 66.8, 58.0, 91.5, 5.4, 23.0, 19.8, 0.65], // 2nd Toe
  [77.0, 77.8, 56.0, 86.5, 5.0, 22.0, 19.0, 0.62], // 3rd Toe
  [86.8, 87.4, 52.5, 80.8, 4.6, 21.0, 18.2, 0.59], // 4th Toe
  [95.4, 95.8, 47.5, 73.8, 4.2, 19.8, 17.0, 0.56], // 5th Toe
];

function maleToePoint(id: number, u: number, v: number, dorsal: boolean): [number, number, number] {
  const [baseX, tipX, zRoot, zTip, halfW, rootTopH, distalTopH] = MALE_TOE_SPECS[id];
  const a = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const [p, wScale, topH, lowH] = evalRail(
    [
      [0.0, 1.15, rootTopH, FOOTBED_H + 3.0],
      [0.24, 1.03, rootTopH - 0.6, FOOTBED_H + 1.0],
      [0.46, 0.94, distalTopH + 0.6, FOOTBED_H + 1.6],
      [0.64, 0.9, distalTopH + 1.0, FOOTBED_H + 1.2],
      [0.8, 0.92, distalTopH - 0.2, FOOTBED_H + 0.6],
      [0.93, 0.78, distalTopH - 1.2, FOOTBED_H + 1.2],
      [0.985, 0.44, FOOTBED_H + (distalTopH - FOOTBED_H) * 0.68, FOOTBED_H + 2.4],
      [1.0, 0.0, FOOTBED_H + (distalTopH - FOOTBED_H) * 0.44, FOOTBED_H + (distalTopH - FOOTBED_H) * 0.44],
    ],
    v
  );
  const z = lerp(zRoot, zTip, p) - a * wScale * (id === 0 ? -0.3 : 0.35);
  const x = lerp(baseX, tipX, p) + halfW * wScale * a;
  const sideH = lerp(lowH, topH, 0.44 - 0.04 * a);
  const h = sideH + ((dorsal ? topH : lowH) - sideH) * arch;
  return applyFootYaw([x, FLOOR_Y - Math.max(FOOTBED_H + 0.25, h), z]);
}

// ============================================================================
// 3. SCULPTED 3D DARK CHARCOAL RUBBER FLIP-FLOPS (SOLE + TOE-POST + Y-STRAPS)
// ============================================================================

// Ergonomic masculine sandal outline: [z, xMedial, xLateral]
const SANDAL_OUTLINE: number[][] = [
  [-48.0, 57.0, 77.0],
  [-42.0, 47.5, 87.5],
  [-28.0, 43.0, 91.5],
  [-10.0, 42.0, 94.5],
  [12.0, 41.8, 99.0],
  [36.0, 39.5, 104.5],
  [58.0, 37.5, 106.5],
  [78.0, 38.2, 103.5],
  [93.0, 41.5, 96.0],
  [101.5, 48.0, 81.0],
  [104.5, 57.0, 69.0],
];

function sandalFootbedPoint(u: number, v: number, isTop: boolean): [number, number, number] {
  const [zBase, xM, xL] = evalRail(SANDAL_OUTLINE, v);
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const x = lerp(xM, xL, (edge + 1) * 0.5);
  const capZ = (1 - edge * edge) * (v < 0.08 ? -3.4 * (1 - v / 0.08) : v > 0.92 ? 3.2 * ((v - 0.92) / 0.08) : 0);
  const rocker = smooth((v - 0.85) / 0.15) * 1.4;
  const h = isTop ? FOOTBED_H + rocker : 0.4 + rocker;
  return applyFootYaw([x, FLOOR_Y - h, zBase + capZ]);
}

function sandalPerimeterPoint(u: number, v: number): [number, number, number] {
  const isMedial = u <= 0.5;
  const tAlong = isMedial ? u * 2 : (1 - u) * 2;
  const [zBase, xM, xL] = evalRail(SANDAL_OUTLINE, tAlong);
  const xEdge = isMedial ? xM : xL;
  const rocker = smooth((tAlong - 0.85) / 0.15) * 1.4;
  const bulge = Math.sin(Math.PI * v) * 1.1;
  const xOut = xEdge + (isMedial ? -bulge : bulge);
  const h = lerp(0.4 + rocker, FOOTBED_H + rocker, v);
  return applyFootYaw([xOut, FLOOR_Y - h, zBase]);
}

// 3D Y-Strap rails hugging the masculine instep snugly and anchoring squarely INSIDE the rubber sole!
const MEDIAL_STRAP_RAIL: number[][] = [
  [59.2, 23.4, 62.2, 3.1, 2.0],
  [55.0, 26.2, 52.0, 4.4, 2.0],
  [49.4, 28.0, 38.5, 5.0, 2.0],
  [45.2, 27.6, 24.5, 5.1, 2.0],
  [43.6, 23.0, 12.0, 4.8, 2.0],
  [43.2, 15.2, 3.5, 4.4, 1.9],
  [43.8, 9.6, -0.5, 3.8, 1.8],
];

const LATERAL_STRAP_RAIL: number[][] = [
  [59.2, 23.4, 62.2, 3.1, 2.0],
  [68.2, 26.2, 52.5, 4.4, 2.0],
  [79.6, 26.8, 40.0, 5.0, 2.0],
  [89.8, 24.6, 26.5, 5.1, 2.0],
  [95.8, 20.4, 14.5, 4.8, 2.0],
  [96.8, 14.2, 6.0, 4.4, 1.9],
  [95.5, 9.6, 1.5, 3.8, 1.8],
];

function strapRibbonPoint(rail: number[][], u: number, v: number, isTop: boolean): [number, number, number] {
  const [cx, h, cz, hw, ht] = evalRail(rail, v);
  const eps = 0.02;
  const p0 = evalRail(rail, Math.max(0, v - eps));
  const p1 = evalRail(rail, Math.min(1, v + eps));
  const tx = p1[0] - p0[0];
  const tz = p1[2] - p0[2];
  const len = Math.max(0.001, Math.hypot(tx, tz));
  const nx = -tz / len;
  const nz = tx / len;

  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const sideTilt = smooth((v - 0.55) / 0.45);
  const thickOff = (isTop ? 1 : -1) * ht * (0.35 + 0.65 * arch);
  const x = cx + nx * hw * edge * (1 - 0.45 * sideTilt);
  const z = cz + nz * hw * edge * (1 - 0.25 * sideTilt);
  const yH = h + thickOff + Math.abs(edge) * 0.35 * (isTop ? -1 : 1);
  return applyFootYaw([x, FLOOR_Y - yH, z]);
}

function toePostPoint(u: number, v: number, isFront: boolean): [number, number, number] {
  const edge = evalRail(WIDTH_CURVE, u)[0];
  const arch = evalRail(ARCH_PROFILE, u)[0];
  const h = lerp(FOOTBED_H - 1.0, 24.4, v);
  const halfW = lerp(2.5, 2.9, smooth(v));
  const halfD = lerp(2.6, 3.0, smooth(v));
  const cx = 59.2;
  const cz = lerp(63.2, 62.2, v);
  return applyFootYaw([cx + halfW * edge, FLOOR_Y - h, cz + (isFront ? 1 : -1) * halfD * arch]);
}

export interface MaleExtremitiesResult {
  rest: Float32Array;
  base: Uint8Array;
  indices: number[];
  groups: [string, number, number][];
  parts: Array<{ name: string; start: number; end: number; side: number; n: number; m: number }>;
}

export function buildMaleExtremitiesV1(
  skin: [number, number, number],
  warm: [number, number, number]
): MaleExtremitiesResult {
  const coords: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const groups: [string, number, number][] = [];
  const parts: Array<{ name: string; start: number; end: number; side: number; n: number; m: number }> = [];

  const rubberBase: [number, number, number] = [66, 64, 64];
  const rubberLight: [number, number, number] = [94, 91, 91];
  const rubberDark: [number, number, number] = [44, 42, 43];
  const strapMain: [number, number, number] = [56, 54, 55];
  const strapHighlight: [number, number, number] = [88, 86, 87];
  const strapEdge: [number, number, number] = [38, 36, 37];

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

  function emitMaleNail(
    id: number,
    side: number,
    isHand: boolean,
    surfaceFn: (u: number, v: number) => [number, number, number]
  ) {
    const width = isHand ? [0.56, 0.54, 0.56, 0.54, 0.52][id] : MALE_TOE_SPECS[id][7] * (id === 0 ? 1 : 0.92);
    const root = isHand ? (id === 0 ? 0.6 : 0.62) : id === 0 ? 0.54 : 0.6;
    const tip = isHand ? 0.8 : 0.82;
    const nailFn = (u: number, v: number): [number, number, number] => {
      const a = 2 * u - 1;
      // More square-rounded masculine nail plate
      const shape = 0.86 + 0.14 * smooth(v / 0.18) - 0.08 * smooth((v - 0.84) / 0.16);
      const t = root + (tip - root) * v + (0.032 - 0.045 * v) * a * a;
      const p = surfaceFn(0.5 + 0.5 * width * a * shape, t);
      const rise =
        -0.08 +
        smooth(Math.min(1 - Math.abs(a), v * 2, (1 - v) * 2) / 0.14) *
          (0.22 + 0.28 * (1 - a * a));
      if (isHand) p[2] -= rise * 0.62; // dorsal hand faces -Z
      else p[1] -= rise * 0.95; // dorsal foot faces -Y (upward in gy)
      return p;
    };
    emitPatch(
      isHand ? 'unha da mão' : 'unha do pé',
      side,
      14,
      18,
      nailFn,
      (u, v) => {
        const edge = smooth((Math.abs(2 * u - 1) - 0.76) / 0.24);
        const rim = Math.max(edge, 1 - smooth(v / 0.11));
        // Natural matte masculine nail tone (subtle warm skin-ivory, NOT pink polish)
        const basePlate = mix3(mix3(skin, warm, 0.16), [245, 224, 206], smooth(v / 0.85));
        const lunula = 0.35 * bell((v - 0.15) / 0.1) * bell((u - 0.5) / 0.34);
        const freeEdge = smooth((v - 0.84) / 0.08) * 0.45;
        let col = mix3(basePlate, [250, 238, 224], lunula + freeEdge);
        col = mix3(col, mix3(warm, [168, 122, 98], 0.45), rim * (isHand ? 0.5 : 0.68));
        return col;
      }
    );
  }

  for (const side of [1, -1]) {
    // --- A. STANDALONE MASCULINE BARE FEET + 3D FLIP-FLOPS ---
    let start = coords.length / 3;

    // 1. Masculine instep + plantar sole
    for (const sole of [false, true]) {
      emitPatch(
        sole ? 'planta' : 'peito do pé',
        side,
        38,
        62,
        (u, v) => maleFootPoint(u, v, sole),
        (u, v) => {
          const tendon = !sole ? bell((v - 0.62) / 0.14) * bell((u - 0.36) / 0.28) * 0.12 : 0;
          const ankleBone = !sole ? bell((v - 0.2) / 0.1) * (bell((u - 0.14) / 0.12) + bell((u - 0.86) / 0.12)) * 0.14 : 0;
          return mix3(skin, warm, sole ? 0.36 * smooth((v - 0.28) / 0.3) : 0.12 * bell((v - 0.84) / 0.1) + tendon + ankleBone);
        }
      );
    }
    // Forefoot cap
    emitPatch(
      'base dos dedos',
      side,
      36,
      4,
      (u, v) => mix3(maleFootPoint(u, 1, false), maleFootPoint(u, 1, true), v),
      () => skin
    );
    // 5 Masculine Toes + natural flat nails
    for (let id = 0; id < 5; id++) {
      for (const top of [false, true]) {
        emitPatch(
          `dedo do pé ${id}`,
          side,
          16,
          28,
          (u, v) => maleToePoint(id, u, v, top),
          (u, v) =>
            mix3(skin, warm, 0.24 * v + 0.28 * bell((v - 0.5) / 0.03) * bell((u - 0.5) / 0.38))
        );
      }
      emitMaleNail(id, side, false, (u, v) => maleToePoint(id, u, v, true));
    }

    // 2. Sculpted 3D Dark Charcoal Rubber Flip-Flop
    emitPatch(
      'chinelo sola superior',
      side,
      26,
      44,
      (u, v) => sandalFootbedPoint(u, v, true),
      (u, v) => {
        const edgeRim = smooth((Math.abs(2 * u - 1) - 0.78) / 0.22);
        const heelShadow = bell((v - 0.16) / 0.18) * bell((u - 0.5) / 0.32) * 0.32;
        let col = mix3(rubberBase, rubberLight, edgeRim * 0.45);
        col = mix3(col, rubberDark, heelShadow);
        return col;
      }
    );
    emitPatch(
      'chinelo sola inferior',
      side,
      20,
      34,
      (u, v) => sandalFootbedPoint(u, v, false),
      () => rubberDark
    );
    emitPatch(
      'chinelo lateral',
      side,
      64,
      8,
      (u, v) => sandalPerimeterPoint(u, v),
      (_u, v) => mix3(rubberDark, rubberLight, smooth((v - 0.25) / 0.6) * 0.55)
    );
    // Sculpted toe-post between Big Toe & 2nd Toe
    for (const isFront of [false, true]) {
      emitPatch(
        'chinelo pino',
        side,
        12,
        12,
        (u, v) => toePostPoint(u, v, isFront),
        (_u, v) => mix3(strapEdge, strapMain, v)
      );
    }
    // Medial & Lateral 3D Y-straps curving over instep
    for (const [strapName, rail] of [
      ['chinelo tira interna', MEDIAL_STRAP_RAIL],
      ['chinelo tira externa', LATERAL_STRAP_RAIL],
    ] as const) {
      for (const isTop of [false, true]) {
        emitPatch(
          strapName,
          side,
          14,
          36,
          (u, v) => strapRibbonPoint(rail, u, v, isTop),
          (u, v) => {
            if (!isTop) return strapEdge;
            const centerShine = bell((u - 0.5) / 0.26) * (0.45 + 0.35 * (1 - v));
            const edgeShade = smooth((Math.abs(2 * u - 1) - 0.72) / 0.28);
            const col = mix3(strapMain, strapHighlight, centerShine);
            return mix3(col, strapEdge, edgeShade * 0.65);
          }
        );
      }
    }

    groups.push(['Pernas · pés', start, coords.length / 3]);

    // --- B. STANDALONE MASCULINE HANDS (BROAD PALM FACING FORWARD + 5 THICK SPREAD FINGERS) ---
    start = coords.length / 3;
    for (const dorsal of [false, true]) {
      emitPatch(
        'palma',
        side,
        42,
        46,
        (u, v) => malePalmPoint(u, v, dorsal),
        (u, v) => {
          if (dorsal) {
            const knuckleShade = 0.16 * bell((v - 0.86) / 0.045) * bell((u - 0.5) / 0.38);
            return mix3(skin, warm, knuckleShade);
          }
          // Distinct masculine life-line & heart-line palm creases matching Sheet 1
          const heartLine = 0.34 * bell((v - 0.72 + 0.08 * u) / 0.018);
          const lifeLine = 0.26 * bell((u - 0.68 + 0.14 * (v - 0.45)) / 0.036) * smooth((v - 0.2) / 0.22) * (1 - smooth((v - 0.74) / 0.16));
          const wristCrease = 0.2 * bell((v - 0.14) / 0.025);
          const centerHollow = 0.12 * bell((u - 0.48) / 0.22) * bell((v - 0.58) / 0.2);
          return mix3(skin, warm, clamp01((heartLine + lifeLine + wristCrease + centerHollow) * bell((u - 0.5) / 0.44)));
        }
      );
    }
    emitPatch(
      'entre os dedos',
      side,
      40,
      4,
      (u, v) => mix3(malePalmPoint(u, 1, false), malePalmPoint(u, 1, true), v),
      () => skin
    );
    for (let id = 0; id < 5; id++) {
      for (const dorsal of [false, true]) {
        emitPatch(
          `dedo da mão ${id}`,
          side,
          18,
          38,
          (u, v) => maleFingerPoint(id, u, v, dorsal),
          (u, v) => {
            const crease =
              (bell((v - 0.36) / 0.024) + 0.75 * bell((v - 0.66) / 0.024)) *
              bell((u - 0.5) / 0.44) *
              (dorsal ? 0.22 : 0.42);
            return mix3(skin, warm, clamp01(0.18 * v + crease));
          }
        );
      }
      emitMaleNail(id, side, true, (u, v) => maleFingerPoint(id, u, v, true));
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
