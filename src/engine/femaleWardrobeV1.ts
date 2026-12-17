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

export type FemaleWardrobeV1Slot = 'shirt' | 'shorts';

export interface FemaleMeshPieceDataV1 {
  slot: FemaleWardrobeV1Slot;
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface BoundFemaleWardrobeV1Piece {
  slot: FemaleWardrobeV1Slot;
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

// Original V1 sporty palette: dusty sage-teal cropped tank + charcoal athletic running shorts
const TANK_BASE: [number, number, number] = [104, 154, 152];
const TANK_HIGH: [number, number, number] = [134, 184, 182];
const TANK_SHADE: [number, number, number] = [74, 114, 114];
const TANK_TRIM: [number, number, number] = [56, 88, 90];
const TANK_INNER: [number, number, number] = [44, 68, 70];

const SHORTS_BASE: [number, number, number] = [68, 72, 82];
const SHORTS_HIGH: [number, number, number] = [94, 98, 110];
const SHORTS_SHADE: [number, number, number] = [46, 49, 58];
const SHORTS_LINE: [number, number, number] = [32, 34, 42];
const SHORTS_STRIPE: [number, number, number] = [212, 224, 222];
const SHORTS_INNER: [number, number, number] = [30, 32, 40];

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
  slot: FemaleWardrobeV1Slot,
  zone: string,
  n: number,
  rows: number[],
  sides: number[],
  closedLoop: boolean,
  pointFn: (t: number, v: number, sign: number) => [number, number, number, [number, number, number]]
): FemaleMeshPieceDataV1 {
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

// 1. Cropped Sage-Teal Athletic Tank Top (9-pt symmetric cross-sections wrapping Aria's real torso +3.0 ease)
const FEMALE_TANK_RAILS: Array<[number, Array<[number, number]>]> = [
  [254, [[0, 20.8], [10.5, 19.6], [22, 15.6], [31.5, 6.2], [37.5, -10.5], [30.5, -31], [20.5, -37], [10.5, -40.5], [0, -42.5]]],
  [274, [[0, 27.6], [15.5, 26.2], [33.5, 20.5], [53.5, 8.0], [69.5, -11.5], [52.5, -40.5], [35.5, -45.5], [18, -48.5], [0, -49.5]]],
  [296, [[0, 41.2], [22.5, 40.8], [47.5, 32.8], [72.5, 13.8], [84.5, -12.2], [70.5, -48.5], [47.5, -52.5], [24, -55.5], [0, -56.5]]],
  [328, [[0, 50.5], [24.8, 52.2], [49.5, 42.8], [71.5, 16.5], [82.5, -10.2], [68.5, -49.5], [45.5, -53.5], [23, -56.5], [0, -57.5]]],
  [358, [[0, 52.6], [25.8, 63.2], [47.8, 55.0], [64.5, 18.8], [72.5, -7.2], [59.5, -44.5], [39.5, -48.5], [20, -50.5], [0, -51.5]]],
  [388, [[0, 45.2], [21.8, 49.0], [40.8, 41.8], [57.5, 15.4], [64.5, -5.2], [51.5, -37.5], [34.5, -40.5], [17.5, -42.5], [0, -43.5]]],
  [438, [[0, 38.0], [18.8, 38.0], [35.8, 30.8], [47.5, 13.4], [55.5, -4.2], [44.5, -30.5], [29.5, -33.5], [15, -34.5], [0, -35.5]]],
  [468, [[0, 39.2], [19.8, 39.2], [38.2, 32.0], [51.5, 14.2], [61.2, -5.0], [49.2, -32.4], [32.8, -35.4], [16.5, -36.6], [0, -37.6]]],
];

const FEMALE_TANK_TOP_CURVE: Array<[number, number]> = [
  [0.00, 308], // smooth front athletic scoop neck
  [0.05, 307],
  [0.10, 300],
  [0.15, 286],
  [0.195, 268], // inner front strap
  [0.245, 266], // mid front strap
  [0.295, 271], // outer front strap
  [0.38, 312], // curved front armhole
  [0.50, 354], // underarm (exact t=0.50)
  [0.62, 312],
  [0.705, 271], // outer back strap (exact X mirror of 0.295)
  [0.755, 266],
  [0.805, 268], // inner back strap (exact X mirror of 0.195)
  [0.90, 284],
  [1.00, 290],
];

function buildFemaleTankTop(): FemaleMeshPieceDataV1[] {
  const outerRows = Array.from({ length: 68 }, (_, i) => i / 67);
  const hemLipRows = [1.02, 1.05, 1.09];
  const allRows = [...outerRows, ...hemLipRows];

  const mainShell = buildPanels('shirt', 'Tronco', 84, allRows, [1, -1], false, (t, vRaw, sign) => {
    const upper = evalScalarCurve(FEMALE_TANK_TOP_CURVE, t);
    const lower = 468;
    const isLip = vRaw > 1;
    const lipT = isLip ? (vRaw - 1) / 0.09 : 0;
    const v = Math.min(1, vRaw);

    const yBase = mix(upper, lower, v);
    const y = isLip ? lower - lipT * 4.5 : yBase;
    const pts = sampleSection(FEMALE_TANK_RAILS, clamp(y, 254, 468));
    const [x0, z0] = curve2D(pts, t, false);

    const front = 1 - smooth((t - 0.35) / 0.30);
    const side = smooth(t / 0.5) * (1 - smooth((t - 0.5) / 0.5));
    const hemWave = !isLip ? smooth((y - 426) / 38) * Math.sin(t * 22 + sign * 0.4) * 1.1 : 0;
    const uDist = yBase - upper;
    const bDist = lower - yBase;
    const topRib = !isLip ? ridge((uDist - 2.1) / 1.9) : 0;
    const hemRib = !isLip ? ridge((bDist - 2.1) / 1.8) : 0;
    const sideSeam = ridge((t - 0.50) * 95);

    const foldPush = (hemWave + topRib * 0.55 + hemRib * 0.50) * (isLip ? 0 : 1);
    const lipInset = isLip ? 6.5 * lipT : 0;

    const len = Math.hypot(x0, z0) || 1;
    const xx = Math.max(0, x0 + (x0 / len) * (foldPush - lipInset));
    const zz = z0 + (z0 / len) * (foldPush - lipInset);

    if (isLip) {
      return [sign * xx, y, zz, mix3(TANK_TRIM, TANK_INNER, lipT)];
    }

    const bustLit = front * ridge((x0 - 25) / 20) * ridge((y - 356) / 24) * 0.48;
    const underBust = front * ridge((y - 388) / 14) * smooth((48 - x0) / 22) * 0.36;
    const sideTurn = side * 0.24 + (1 - front) * 0.16;
    const trim = clamp(topRib * 0.60 + hemRib * 0.54 + sideSeam * 0.24);

    let col = mix3(TANK_BASE, TANK_HIGH, bustLit);
    col = mix3(col, TANK_SHADE, clamp(underBust + sideTurn + Math.max(0, -hemWave) * 0.14));
    col = mix3(col, TANK_TRIM, trim * 0.80);
    return [sign * xx, y, zz, col];
  });

  const capRows = Array.from({ length: 16 }, (_, i) => i / 15);
  const strapCaps = buildPanels('shirt', 'Tronco', 9, capRows, [1, -1], false, (u, v, sign) => {
    const tFront = mix(0.195, 0.295, u);
    const tBack = mix(0.805, 0.705, u);
    const yFront = evalScalarCurve(FEMALE_TANK_TOP_CURVE, tFront);
    const yBack = evalScalarCurve(FEMALE_TANK_TOP_CURVE, tBack);

    const [fx, fz] = curve2D(sampleSection(FEMALE_TANK_RAILS, yFront), tFront, false);
    const [bx, bz] = curve2D(sampleSection(FEMALE_TANK_RAILS, yBack), tBack, false);

    const arch = Math.sin(Math.PI * v);
    const x = mix(fx, bx, v);
    const z = mix(fz, bz, v);
    const y = mix(yFront, yBack, v) - arch * 2.4;

    const edgeRib = ridge(u / 0.16) * 0.55 + ridge((1 - u) / 0.16) * 0.55;
    let col = mix3(TANK_BASE, TANK_HIGH, arch * 0.40);
    col = mix3(col, TANK_SHADE, v * 0.18);
    col = mix3(col, TANK_TRIM, clamp(edgeRib) * 0.65);
    return [sign * x, y, z, col];
  });

  return [mainShell, strapCaps];
}

// 2. High-Waisted Charcoal Athletic Running Shorts (crotch & gusset cleanly enclosing torso floor y=646 and glutes -59.4)
const FEMALE_SHORTS_PELVIS_RAILS: Array<[number, Array<[number, number]>]> = [
  [482, [[0, 42], [22, 41], [43, 35], [60, 17], [70, -5], [57, -36], [32, -42], [0, -43]]],
  [506, [[0, 46], [25, 45], [49, 38], [69, 20], [81, -7], [68, -45], [38, -51], [0, -52]]],
  [542, [[0, 50], [28, 49], [56, 43], [79, 24], [93, -9], [78, -56], [44, -62], [0, -64]]],
  [578, [[0, 52], [29, 51], [59, 46], [84, 26], [98, -10], [82, -62], [46, -68], [0, -70]]],
  [614, [[0, 44], [21, 46], [56, 48], [86, 28], [98, -10], [82, -62], [40, -62], [0, -63]]],
  [628, [[0, 36], [19, 45], [55, 48], [86, 28], [98, -10], [82, -60], [37, -56], [0, -52]]],
  [642, [[0, 29], [16, 43], [54, 48], [86, 28], [97, -9], [81, -56], [33, -49], [0, -40]]],
];

const FEMALE_SHORTS_LEG_RAILS: Array<[number, Array<[number, number]>]> = [
  [634, [[0, 27], [20, 45], [54, 48], [84, 32], [96, 5], [95, -15], [82, -45], [55, -52], [21, -46], [0, -39]]],
  [652, [[5, 22], [23, 43], [54, 46], [83, 31], [95, 5], [94, -14], [81, -43], [55, -50], [23, -42], [5, -26]]],
  [682, [[11, 18], [27, 41], [54, 44], [82, 29], [93, 4], [92, -13], [80, -41], [54, -47], [26, -39], [11, -18]]],
];

function buildFemaleRunningShorts(): FemaleMeshPieceDataV1[] {
  const pelvisRows = Array.from({ length: 44 }, (_, i) => mix(482, 642, i / 43));
  const pelvis = buildPanels('shorts', 'Pernas', 76, pelvisRows, [1, -1], false, (t, y, sign) => {
    const pts = sampleSection(FEMALE_SHORTS_PELVIS_RAILS, y);
    const [x, z] = curve2D(pts, t, false);
    const front = smooth((z + 18) / 52);
    const outer = smooth((x - 40) / 48);

    const wbMask = 1 - smooth((y - 504) / 3);
    const wbSeam = ridge((y - 483.5) / 1.8) * 0.72 + ridge((y - 504) / 1.9) * 0.78;
    const drawCord = front * ridge((y - 494) / 1.3) * ridge(x / 8.0) * 0.7;
    const sidePiping = ridge((t - 0.50) * 90) * 0.85;

    const easeRelief = wbMask * 1.1;
    const len = Math.hypot(x, z) || 1;
    const xx = x + (x / len) * easeRelief * (x < 6 ? 0.2 : 1);
    const zz = z + (z / len) * easeRelief;

    let col = mix3(SHORTS_BASE, SHORTS_HIGH, front * 0.28 * (1 - outer * 0.45));
    col = mix3(col, SHORTS_SHADE, clamp((1 - front) * 0.34 + outer * 0.20 + wbMask * 0.14));
    col = mix3(col, SHORTS_STRIPE, clamp(sidePiping + drawCord * 0.75));
    col = mix3(col, SHORTS_LINE, clamp(wbSeam));
    return [sign * xx, y, zz, col];
  });

  const outerLegSteps = Array.from({ length: 30 }, (_, i) => i / 29);
  const cuffSteps = [1.03, 1.09, 1.20, 1.36];
  const legVSteps = [...outerLegSteps, ...cuffSteps];

  const legs = buildPanels('shorts', 'Pernas', 56, legVSteps, [1, -1], true, (t, sRaw, sign) => {
    const isInner = sRaw > 1;
    const innerT = isInner ? clamp((sRaw - 1) / 0.36) : 0;
    const yBase = isInner ? mix(682, 648, smooth(innerT)) : mix(634, 682, sRaw);
    const pts = sampleSection(FEMALE_SHORTS_LEG_RAILS, yBase);

    let cx = 0;
    let cz = 0;
    for (const [px, pz] of pts) {
      cx += px;
      cz += pz;
    }
    cx /= pts.length;
    cz /= pts.length;
    const [bx, bz] = curve2D(pts, t, true);

    // Classic dolphin-short outer upward notch
    const notch = smooth((bx - 64) / 28) * Math.max(0, 1 - Math.abs(bz) / 26) * smooth((yBase - 644) / 36) * 11;
    const y = yBase - notch * (isInner ? 0.5 : 1);

    const hemFrac = smooth((yBase - 638) / 40);
    const drapeWave = !isInner ? 1.2 * Math.sin(t * 25.13 + sign * 0.6) * hemFrac : 0;
    const dx = bx - cx;
    const dz = bz - cz;
    const dLen = Math.hypot(dx, dz) || 1;
    const inset = isInner ? mix(2.0, 5.8, smooth(innerT * 1.4)) : -drapeWave;

    const x = bx - (dx / dLen) * inset;
    const z = bz - (dz / dLen) * inset;
    if (isInner) {
      return [sign * x, y, z, SHORTS_INNER];
    }

    const front = smooth((z + 18) / 54);
    const outer = smooth((x - 50) / 42);
    const sidePiping = ridge((t - 0.45) * 85) * 0.85;
    const hemPiping = ridge((680 - yBase) / 2.6) * 0.80;

    let col = mix3(SHORTS_BASE, SHORTS_HIGH, front * 0.28 * (1 - outer * 0.4));
    col = mix3(col, SHORTS_SHADE, clamp((1 - front) * 0.36 + outer * 0.22 + smooth((28 - x) / 20) * 0.28));
    col = mix3(col, SHORTS_STRIPE, clamp(sidePiping + hemPiping * 0.85));
    return [sign * x, y, z, col];
  });

  const gussetRows = Array.from({ length: 14 }, (_, i) => i / 13);
  const gusset = buildPanels('shorts', 'Pernas', 18, gussetRows, [1, -1], false, (u, v, sign) => {
    const x = mix(0, 17, v);
    const z = mix(30, -39, u);
    const sag = Math.sin(Math.PI * u) * 7.8;
    const y = mix(641, 646, v) + sag * (1 - v * 0.22);
    return [sign * x, y, z, SHORTS_SHADE];
  });

  return [pelvis, legs, gusset];
}

export function buildFemaleWardrobeV1Data(): FemaleMeshPieceDataV1[] {
  return [...buildFemaleTankTop(), ...buildFemaleRunningShorts()];
}

export function bindFemaleWardrobeV1(
  scene: THREE.Scene,
  piecesData: FemaleMeshPieceDataV1[],
  armGuide: ExperimentArmGuide,
  legGuide?: ExperimentLegGuide,
  maxLegAdduction = 0,
  faceOffsetY = 0
): BoundFemaleWardrobeV1Piece[] {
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
