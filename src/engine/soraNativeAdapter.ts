import * as THREE from 'three';
import {
  EXPERIMENT_STRIDE,
  EXPERIMENT_UNIT,
  type ExperimentArmGuide,
  type ExperimentGroup,
  type ExperimentRigPoseState,
  type FaceSculptState,
  type MotionSample,
  buildExperimentExtremities,
  createExperimentMotion,
  createPigmentMesh,
} from './experimentIdentityEngine';
import type { BoundElfHair, ElfHairMode, ElfHairZone } from './elfHairV2';
import type { BoundElfWardrobePiece, ElfWardrobeSlot } from './elfWardrobeV2';

export const SORA_UNIT = 1.68 / 708;
export const SORA_FLOOR = 753;

const soraPivot = (x: number, y: number, z: number): [number, number, number] => [
  (x * SORA_UNIT) / EXPERIMENT_UNIT,
  1092 - ((SORA_FLOOR - y) * SORA_UNIT) / EXPERIMENT_UNIT,
  (z * SORA_UNIT) / EXPERIMENT_UNIT,
];

export const SORA_ARM_GUIDE: ExperimentArmGuide = {
  shoulder: soraPivot(51, 196, -5),
  elbow: soraPivot(87, 285, -8),
  wrist: soraPivot(130, 361, 3),
  axis: [0.54, 0.14],
  rollCenter: [47, 12],
  inward: 0.29,
  reach: 0.04,
  flex: 0.679,
  twist: 0.62,
  hand: 0.145,
  toe: 96,
};

interface BakedLayerHeaderEntry {
  slot: 'top' | 'shorts' | 'hair';
  zone: string;
  vertCount: number;
  indexCount: number;
}

export interface BakedSoraLayerPart {
  slot: 'top' | 'shorts' | 'hair';
  zone: string;
  rest: Float32Array;
  colors: Uint8Array;
  indices: number[];
}

export interface SoraNativeAssets {
  groups: ExperimentGroup[];
  pigment: DataView;
  iris: Uint8Array;
  layers: BakedSoraLayerPart[];
}

function decodeBakedLayers(buffer: ArrayBuffer): BakedSoraLayerPart[] {
  const view = new DataView(buffer);
  const headerLen = view.getUint32(0, true);
  const headerBytes = new Uint8Array(buffer, 4, headerLen);
  const meta = JSON.parse(new TextDecoder().decode(headerBytes)) as {
    parts: BakedLayerHeaderEntry[];
  };
  let offset = 4 + headerLen;
  offset = (offset + 3) & ~3;
  const parts: BakedSoraLayerPart[] = [];
  for (const entry of meta.parts) {
    const restLen = entry.vertCount * 3;
    const rest = new Float32Array(buffer.slice(offset, offset + restLen * 4));
    offset += restLen * 4;
    const colors = new Uint8Array(buffer.slice(offset, offset + restLen));
    offset += restLen;
    offset = (offset + 1) & ~1;
    const idxView = new Uint16Array(buffer, offset, entry.indexCount);
    const indices = Array.from(idxView);
    offset += entry.indexCount * 2;
    offset = (offset + 3) & ~3;
    parts.push({
      slot: entry.slot,
      zone: entry.zone,
      rest,
      colors,
      indices,
    });
  }
  return parts;
}

async function fetchOrThrow(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url} (${res.status})`);
  return res;
}

export async function loadSoraNativeAssets(): Promise<SoraNativeAssets> {
  const [groupsRes, pigmentRes, irisRes, layersRes] = await Promise.all([
    fetchOrThrow('/assets/experiments/sora-groups.json'),
    fetchOrThrow('/assets/experiments/sora-pigment.bin'),
    fetchOrThrow('/assets/experiments/sora-iris.bin'),
    fetchOrThrow('/assets/experiments/sora-layers.bin'),
  ]);
  const [groups, pigmentBuf, irisBuf, layersBuf] = await Promise.all([
    groupsRes.json() as Promise<ExperimentGroup[]>,
    pigmentRes.arrayBuffer(),
    irisRes.arrayBuffer(),
    layersRes.arrayBuffer(),
  ]);
  return {
    groups,
    pigment: new DataView(pigmentBuf),
    iris: new Uint8Array(irisBuf),
    layers: decodeBakedLayers(layersBuf),
  };
}

// =========================================================================
// Sora Face Sculpting & Dynamic Amber Iris (ported faithfully from sora-manequim/face.js)
// =========================================================================
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth01 = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const bell = (t: number) => Math.exp(-t * t);
const mix3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const SORA_SKIN: [number, number, number] = [251, 223, 204];
const SORA_WARM: [number, number, number] = [227, 173, 150];
const SORA_DARK: [number, number, number] = [45, 26, 23];

function evalScalarCurve(keys: readonly number[], t: number): number {
  const p = clamp01(t) * (keys.length - 1);
  const i = Math.min(Math.floor(p), keys.length - 2);
  const s = p - i;
  const a = keys[Math.max(0, i - 1)];
  const b = keys[i];
  const c = keys[i + 1];
  const d = keys[Math.min(keys.length - 1, i + 2)];
  return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));
}

function buildSoraFaceDepth(rest: Float32Array, groups: ExperimentGroup[], unit: number) {
  const headEntry = groups.find(([name]) => name === 'head');
  if (!headEntry) throw new Error('Grupo head ausente nos dados da Sora.');
  const [, first, last] = headEntry;
  const w = 90;
  const grid = new Float32Array(w * 123);
  const weights = new Float32Array(w * 123);
  for (let i = first * 3; i < last * 3; i += 3) {
    const x = Math.abs(rest[i]) / unit;
    const y = SORA_FLOOR - rest[i + 1] / unit;
    const z = rest[i + 2] / unit;
    if (y < 89 || y > 149 || z < 19 || x > 41) continue;
    const px = 2 * x + 2;
    const py = 2 * (y - 89);
    for (let u = Math.floor(px); u <= Math.ceil(px); u++) {
      for (let v = Math.floor(py); v <= Math.ceil(py); v++) {
        const weight = (1 - Math.abs(px - u)) * (1 - Math.abs(py - v));
        weights[v * w + u] += weight;
        grid[v * w + u] += weight * z;
      }
    }
    const socket = smooth01((1.1 - ((x - 20.75) / 10) ** 2 - ((y - 114.6) / 9.3) ** 2) / 0.63);
    const oral = smooth01((1.08 - (x / 9.9) ** 2 - ((y - 140.6) / 6.1) ** 2) / 0.43);
    rest[i + 2] -= unit * (1.6 * socket + 2.55 * oral);
  }
  for (let i = 0; i < grid.length; i++) {
    if (weights[i]) grid[i] /= weights[i];
  }
  return (x: number, y: number) => {
    const u = 2 * Math.abs(x) + 2;
    const v = 2 * (y - 89);
    const a = Math.floor(u);
    const b = Math.floor(v);
    const k = b * w + a;
    const s = u - a;
    const t = v - b;
    return (
      (grid[k] * (1 - s) + grid[k + 1] * s) * (1 - t) +
      (grid[k + w] * (1 - s) + grid[k + w + 1] * s) * t
    );
  };
}

const EYE_SCALE = 19.85 / 68.3;
const eyeY = (y: number) => 114.55 + (y - 389) * EYE_SCALE;

function sampleSoraIris(
  paint: Uint8Array,
  x: number,
  y: number,
  side: number,
  gaze: number,
  lid: number
): [number, number, number] {
  const dx = side * (x - 19.85) - gaze * 3.25;
  const a = dx / (20 * EYE_SCALE);
  const b = (y - 114.55) / (22 * EYE_SCALE);
  const r = Math.hypot(a, b);
  const sclera = mix3([187, 179, 179], [252, 248, 242], smooth01((y - lid - 1.96) / 0.64));
  if (r >= 1.02) return sclera;
  const u = clamp01(0.5 + 0.5 * a) * 39.999;
  const v = clamp01(0.5 + 0.5 * b) * 43.999;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const p = 3 * (j * 41 + i);
  const s = u - i;
  const t = v - j;
  const color: [number, number, number] = [
    (1 - t) * ((1 - s) * paint[p] + s * paint[p + 3]) +
      t * ((1 - s) * paint[p + 123] + s * paint[p + 126]),
    (1 - t) * ((1 - s) * paint[p + 1] + s * paint[p + 4]) +
      t * ((1 - s) * paint[p + 124] + s * paint[p + 127]),
    (1 - t) * ((1 - s) * paint[p + 2] + s * paint[p + 5]) +
      t * ((1 - s) * paint[p + 125] + s * paint[p + 128]),
  ];
  const highlight = Math.hypot((a + 0.61) / 0.23, (b + 0.41) / 0.205);
  const pigment = mix3(color, [255, 255, 244], 1 - smooth01((highlight - 0.73) / 0.4));
  const rim = mix3(
    pigment,
    [52, 30, 19],
    smooth01((r - 0.84) / 0.1) * (1 - smooth01((b - 0.66) / 0.31) * 0.48)
  );
  return mix3(rim, sclera, smooth01((r - 0.96) / 0.06));
}

interface SoraFacePose {
  blink: number;
  gaze: number;
  brow: number;
  mouth: number;
}

interface SoraFacePatch {
  name: string;
  start: number;
  n: number;
  m: number;
  point: (u: number, v: number, pose: SoraFacePose) => [number, number, number, [number, number, number]];
}

function buildSoraFace(rest: Float32Array, groups: ExperimentGroup[], paint: Uint8Array) {
  if (paint.length !== 41 * 45 * 3) throw new Error('Pigmento da íris incompatível');
  const depth = buildSoraFaceDepth(rest, groups, SORA_UNIT);
  const indices: number[] = [];
  const pieces: SoraFacePatch[] = [];
  let count = 0;
  let grin = 0;

  function patch(
    name: string,
    n: number,
    m: number,
    point: (u: number, v: number, pose: SoraFacePose) => [number, number, number, [number, number, number]]
  ) {
    const start = count;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const k = count++;
        if (i && j) indices.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1);
      }
    }
    pieces.push({ name, start, n, m, point });
  }

  for (const side of [1, -1]) {
    const top = [385, 379, 375, 373, 371.6, 371, 371.5, 375, 380].map(eyeY);
    const bottom = [385, 399, 405, 409, 411, 411, 410, 404, 380].map(eyeY);
    const margins = (u: number, blink: number): [number, number, number, number] => {
      const x = (35.5 + 68 * u) * EYE_SCALE;
      const arch = 4 * u * (1 - u);
      const shut = evalScalarCurve([113.4, 116.4, 117.25, 116, 112], u);
      const upper = evalScalarCurve(top, u);
      const lower = evalScalarCurve(bottom, u);
      return [
        x,
        arch,
        upper + (shut - upper) * blink - 0.35 * arch * grin,
        lower + (shut - lower) * blink - arch * grin * (1.65 - 1.3 * blink),
      ];
    };
    const widthAt = (t: number, b: number) =>
      evalScalarCurve([0.04, 1.7, 2.35, 2.53, 2.64, 2.79, 2.82, 2.98, 3.12], t) * (1 - 0.54 * b);

    patch('olho', 148, 72, (u, v, { blink, gaze }) => {
      const [x, f, a, b] = margins(u, blink);
      const y = a + (b - a) * v;
      return [
        side * x,
        y,
        -0.15 + f * (0.65 * 4 * v * (1 - v) * (1 - blink) - 0.24),
        sampleSoraIris(paint, x, y, side, gaze, a),
      ];
    });

    for (const up of [true, false]) {
      patch(up ? 'pálpebra superior' : 'pálpebra inferior', 58, 14, (u, v, { blink }) => {
        const [x, f, a, b] = margins(u, blink);
        const edge = up ? a : b;
        const y = edge + ((up ? 103 : 126) - edge) * v;
        const lip = bell((v - 0.13) / 0.22);
        const crease = bell((v - 0.63) / 0.105);
        const z = 0.04 + f * ((up ? 0.85 : 0.54) * lip + (up ? 0.48 : 0.15) * (1 - crease)) * (1 - v);
        const base = mix3(
          SORA_SKIN,
          [216, 148, 126],
          0.18 * bell((x - 20) / 11) * bell((y - 114) / 7) +
            0.17 * bell((x - 24) / 10) * bell((y - 126) / 6)
        );
        const color = mix3(base, SORA_WARM, f * (0.22 * lip + (up ? 0.54 : 0.12) * crease) * (1 - v));
        return [side * x, y, z, color];
      });

      patch('margem', 58, 4, (u, v, { blink }) => {
        const [x, f, a, b] = margins(u, blink);
        return [side * x, up ? a : b, -0.27 + v * (0.36 + 0.8 * f), mix3(SORA_WARM, up ? SORA_DARK : [152, 91, 68], v)];
      });

      patch(up ? 'cílios' : 'linha inferior', 64, 5, (u, v, { blink }) => {
        const [x, f, a, b] = margins(u, blink);
        const thickness = up ? widthAt(u, blink) : 0.36 * bell((u - 0.51) / 0.26) + 0.05;
        const y = (up ? a : b) + (up ? -1 : 1) * thickness * v;
        return [
          side * x,
          y,
          0.37 + f * 0.98,
          up
            ? mix3(SORA_DARK, [92, 54, 39], 0.36 * v)
            : mix3(SORA_SKIN, [61, 34, 27], smooth01((u - 0.18) / 0.14) * smooth01((0.76 - u) / 0.08)),
        ];
      });
    }

    patch('dobra superior', 44, 4, (u, v, { blink }) => {
      const x = (37.5 + 47 * u) * EYE_SCALE;
      const y = eyeY(evalScalarCurve([368, 362, 358, 356, 356, 358], u)) + blink * 2.4 + v * 0.54;
      return [side * x, y, 0.65, mix3(SORA_SKIN, [112, 59, 45], 0.74 * (1 - u ** 2) * (1 - 0.65 * blink))];
    });

    patch('canto externo', 28, 6, (u, v, { blink }) => {
      const [x, , y] = margins(0.986, blink);
      const h = widthAt(0.986, blink);
      const tip = y - 0.68 * h;
      const upper = y - h - 0.15 + 0.4 * u;
      const lower = y + 1.18 * (1 - blink) - 0.38 * u;
      const t = u ** 0.78;
      return [side * (x + 3.68 * u), ((1 - v) * upper + v * lower) * (1 - t) + tip * t, 1.22 - 0.31 * u, SORA_DARK];
    });

    patch('retorno externo', 20, 4, (u, v, { blink }) => {
      const [x, , a, b] = margins(0.89 + 0.11 * u, blink);
      const width = 0.18 + 1.42 * u;
      return [side * (x + width * v), b - (b - a) * v * u - 0.16, 1.08, mix3(SORA_DARK, SORA_SKIN, blink)];
    });

    for (const k of [0, 1]) {
      patch('ponta de cílio', 16, 4, (u, v, { blink }) => {
        const t = 0.715 + 0.166 * k;
        const [x, f, y] = margins(t, blink);
        const root = y - widthAt(t, blink);
        const arc = 1.08 * u * u * (1 - 0.48 * blink);
        return [side * (x + 2.48 * u), root + 0.04 - arc + v * 1.45 * (1 - u), 1.04 + f - 0.24 * u, SORA_DARK];
      });

      patch('cílio inferior', 8, 3, (u, v, { blink }) => {
        const x = (84 + 5 * k + 3 * u) * EYE_SCALE;
        const y = eyeY(408 - 3 * k + 2 * u) + 0.38 * v - 4.2 * blink;
        return [side * x, y, 0.83, mix3(SORA_DARK, SORA_SKIN, 0.13 + blink * 0.87)];
      });
    }

    patch('sobrancelha', 60, 6, (u, v, { brow }) => {
      const x = (33.5 + 80 * u) * EYE_SCALE;
      const y =
        eyeY(evalScalarCurve([342, 335.7, 331.9, 329.8, 329, 329, 330, 332, 335], u)) -
        3 * brow * (1 - 0.6 * u);
      const height = evalScalarCurve([0.1, 1.22, 1.36, 1.43, 1.32, 1, 0.74, 0.54, 0.08], u);
      return [
        side * x,
        y + v * height,
        0.23 + 0.34 * 4 * v * (1 - v),
        mix3([34, 26, 35], [71, 60, 72], 4 * v * (1 - v)),
      ];
    });
  }

  const lips = (u: number, mouth: number): [number, number, number, number] => {
    const k = 2 * u - 1;
    const f = 1 - k * k;
    const y = 138.35 + 1.53 * f - grin * (2.08 - 1.32 * f);
    return [(7.6 + 2.35 * grin) * k, f, y - mouth * 1.25 * f, y + mouth * 6.25 * f];
  };

  for (const up of [true, false]) {
    patch(up ? 'lábio superior' : 'lábio inferior', 50, 18, (u, v, { mouth }) => {
      const [x, f, a, b] = lips(u, mouth);
      const edge = up ? a : b;
      const y = edge + ((up ? 134.5 : 147.8) - edge) * v;
      const peak = bell((v - 0.18) / 0.21);
      const bow = up ? 0.3 * bell((Math.abs(x) - 2) / 1.7) : 0.12;
      const color = mix3(SORA_SKIN, [222, 132, 119], f * (up ? 0.25 : 0.19) * peak);
      return [
        x,
        y,
        0.07 + f * (0.6 + bow) * peak,
        mix3(
          color,
          [66, 33, 24],
          (1 - smooth01(v / 0.086)) * (0.36 + 0.64 * smooth01(Math.abs(x) / 3)) * smooth01(f / 0.15)
        ),
      ];
    });

    patch('borda interna', 50, 5, (u, v, { mouth }) => {
      const [x, f, a, b] = lips(u, mouth);
      return [x, up ? a : b, 0.04 + f * (0.25 - 2.05 * v), mix3(SORA_SKIN, [116, 55, 49], smooth01(f / 0.35))];
    });
  }

  patch('cavidade oral', 50, 22, (u, v, { mouth }) => {
    const [x, f, a, b] = lips(u, mouth);
    return [x, a + (b - a) * v, -1.65 * f, [86, 35, 42]];
  });

  patch('dentes', 36, 4, (u, v, { mouth }) => {
    const [x, f, a, b] = lips(0.105 + 0.79 * u, mouth);
    return [x, a + (b - a) * v * (0.21 + 0.15 * grin), -0.57 * f, [255, 236, 216]];
  });

  patch('língua', 32, 6, (u, v, { mouth }) => {
    const [x, f, a, b] = lips(0.09 + 0.82 * u, mouth);
    return [x, b - (b - a) * v * 0.38 * 4 * u * (1 - u), -0.74 * f, mix3([196, 85, 86], [244, 147, 143], v)];
  });

  const xyz = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 3);
  const mesh = createPigmentMesh(xyz, colors, indices);
  const { geometry } = mesh;

  function update(s: FaceSculptState, head: THREE.Matrix4) {
    grin = s.smile;
    const pose: SoraFacePose = {
      blink: s.blink,
      gaze: s.gaze,
      brow: 0,
      mouth: s.open + s.smile * (1 - s.open) * 0.5,
    };
    const e = head.elements;
    for (const { start, n, m, point } of pieces) {
      let k = start * 3;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const [x, y, d, col] = point(i / n, j / m, pose);
          const a = SORA_UNIT * x;
          const b = SORA_UNIT * (SORA_FLOOR - y);
          const c = SORA_UNIT * (depth(x, y) + d);
          xyz[k] = e[0] * a + e[4] * b + e[8] * c + e[12];
          xyz[k + 1] = e[1] * a + e[5] * b + e[9] * c + e[13];
          xyz[k + 2] = e[2] * a + e[6] * b + e[10] * c + e[14];
          colors[k] = Math.round(col[0]);
          colors[k + 1] = Math.round(col[1]);
          colors[k + 2] = Math.round(col[2]);
          k += 3;
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.pigment.needsUpdate = true;
  }

  return { mesh, xyz, colors, update, pieces, dynamic: true };
}

// =========================================================================
// Full Native Assembly (Body + Extremities + Face + Wardrobe + Spring Hair)
// =========================================================================
export function buildSoraNativeCharacter(scene: THREE.Scene, assets: SoraNativeAssets) {
  const { pigment, groups, iris, layers } = assets;
  const n = pigment.byteLength / 10;
  if (groups[groups.length - 1][2] !== n) {
    throw new Error('Dados de pigmento da Sora incompatíveis.');
  }

  const bodyRest = new Float32Array(n * 3);
  const bodyRgb = new Uint8Array(n * 3);
  const bodySize = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) {
      bodyRest[i * 3 + j] = (pigment.getInt16(i * 10 + j * 2, true) * SORA_UNIT) / 32;
      bodyRgb[i * 3 + j] = pigment.getUint8(i * 10 + 6 + j);
    }
    bodySize[i] = pigment.getUint8(i * 10 + 9) / 80;
  }

  // Scale Maya extremities into Sora's proportions & skin brightness (exact sora-manequim/body.js match)
  const extra = buildExperimentExtremities([242, 206, 179], [207, 146, 122]);
  const tipRest = extra.rest;
  for (const [tag, a, b] of extra.groups) {
    const hand = tag.startsWith('Dedo');
    for (let i = 3 * a; i < 3 * b; i += 3) {
      const s = Math.sign(tipRest[i]);
      const x = Math.abs(tipRest[i]) / EXPERIMENT_UNIT;
      const y = tipRest[i + 1] / EXPERIMENT_UNIT;
      const z = tipRest[i + 2] / EXPERIMENT_UNIT;
      if (hand) {
        const across = x - 155;
        const along = 1092 - y - 582;
        tipRest[i] = s * (130 + 0.7 * across + 0.14 * along) * SORA_UNIT;
        tipRest[i + 1] = (392 - 0.74 * along + 0.14 * across) * SORA_UNIT;
        tipRest[i + 2] = (3 + 0.76 * (z - 26) - 0.05 * along) * SORA_UNIT;
      } else {
        tipRest[i] = s * (22 + (x - 42) * 0.74) * SORA_UNIT;
        tipRest[i + 1] = (y - 1) * 0.78 * SORA_UNIT;
        tipRest[i + 2] = (-9 + (z + 14) * 0.77) * SORA_UNIT;
      }
      extra.base[i] = Math.min(255, extra.base[i] + 7);
      extra.base[i + 1] = Math.min(255, extra.base[i + 1] + 13);
      extra.base[i + 2] = Math.min(255, extra.base[i + 2] + 14);
    }
  }

  const labelMap: Record<string, string> = {
    head: 'Rosto',
    ear: 'Orelhas',
    torso: 'Tronco',
    leg: 'Pernas',
    arm: 'Braços',
  };
  const bones: ExperimentGroup[] = groups.map(([tag, a, b]) => [labelMap[tag] ?? tag, a, b]);
  for (const [tag, a, b] of extra.groups) bones.push([tag, n + a, n + b]);

  const rest = new Float32Array(bodyRest.length + tipRest.length);
  rest.set(bodyRest);
  rest.set(tipRest, bodyRest.length);

  const base = new Uint8Array(bodyRgb.length + extra.base.length);
  base.set(bodyRgb);
  base.set(extra.base, bodyRgb.length);

  const size = new Float32Array(n + tipRest.length / 3);
  size.set(bodySize);
  size.fill(1, n);

  // Build Sora's dynamic face (sculpts eye & oral recesses directly into `rest`)
  const features = buildSoraFace(rest, groups, iris);

  // Under-body skin hiding mask for Regata (bit 1) and Shorts (bit 2)
  const underMask = new Uint8Array(size.length);
  for (const [tag, a, b] of groups) {
    if (tag !== 'torso' && tag !== 'leg') continue;
    for (let i = a; i < b; i++) {
      const x = Math.abs(rest[3 * i]) / SORA_UNIT;
      const y = SORA_FLOOR - rest[3 * i + 1] / SORA_UNIT;
      if (tag === 'torso' && y > 204 && y < 284 && (y > 231 || x < 34)) {
        underMask[i] |= 1;
      }
      if (y >= 332 - 5 * Math.min(1, x / 54) ** 2 && y <= 409 - 7 * Math.min(1, x / 67) ** 3) {
        underMask[i] |= 2;
      }
    }
  }

  // Bind Wardrobe pieces (Regata & Shorts) to Sora's arm/body rig
  const wardrobePieces: BoundElfWardrobePiece[] = [];
  for (const part of layers) {
    if (part.slot === 'hair') continue;
    const mesh = createPigmentMesh(part.rest.slice(), part.colors, part.indices);
    mesh.name = `sora-${part.slot}-${part.zone}`;
    scene.add(mesh);
    const pieceRig = createExperimentMotion(
      part.rest,
      [[part.zone, 0, part.rest.length / 3]],
      SORA_ARM_GUIDE
    );
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const xyz = posAttr.array as Float32Array;
    const slot: ElfWardrobeSlot = part.slot === 'top' ? 'top' : 'shorts';
    wardrobePieces.push({
      slot,
      zone: part.zone,
      mesh,
      pose: (state: ExperimentRigPoseState, movement: MotionSample) => {
        if (!mesh.visible) return;
        pieceRig.pose(state, part.rest, xyz, movement);
        posAttr.needsUpdate = true;
      },
      dispose: () => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      },
    });
  }

  // Bind Indigo Hair (cap, fringe, bob) with spring-physics tip sway
  const hairParts = layers.filter((p) => p.slot === 'hair');
  const hairEntries = hairParts.map((part) => {
    const mesh = createPigmentMesh(part.rest.slice(), part.colors, part.indices);
    mesh.name = `sora-hair-${part.zone}`;
    scene.add(mesh);
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const weights =
      part.zone === 'bob'
        ? Float32Array.from({ length: part.rest.length / 3 }, (_, i) =>
            THREE.MathUtils.smoothstep(SORA_FLOOR - part.rest[i * 3 + 1] / SORA_UNIT, 108, 171)
          )
        : null;
    const zone: ElfHairZone = part.zone === 'cap' ? 'cap' : part.zone === 'fringe' ? 'fringe' : 'waves';
    return { zone, rawZone: part.zone, rest: part.rest, mesh, posAttr, weights };
  });

  const headMat = new THREE.Matrix4();
  let angle = 0;
  let velocity = 0;
  let target = 0;
  let flowEnabled = true;
  let lastMovement: MotionSample | null = null;

  const drawHair = (tipsOnly: boolean) => {
    const lag = THREE.MathUtils.clamp(angle - target, -0.4, 0.4);
    const m = lastMovement;
    const phase = m ? (2 * Math.PI * m.travel) / EXPERIMENT_STRIDE : 0;
    const walk = m ? m.feet.some(([z, y, r]) => z || y || r) : false;
    const lean = m ? m.lean : 0;

    for (const entry of hairEntries) {
      if (!entry.mesh.visible) continue;
      if (tipsOnly && entry.rawZone !== 'bob') continue;
      const xyz = entry.posAttr.array as Float32Array;
      xyz.set(entry.rest);
      if (entry.weights && flowEnabled) {
        const wArr = entry.weights;
        for (let k = 0; k < wArr.length; k++) {
          const w = wArr[k];
          if (!w) continue;
          const i = 3 * k;
          const side = Math.sign(entry.rest[i]);
          const pulse = phase - 1.1 * w + 0.29 * side;
          xyz[i] += w * (lag * 0.032 + (walk ? 0.008 * Math.sin(pulse) : 0));
          xyz[i + 1] += w * (0.002 * Math.abs(lag) + (walk ? 0.002 * (1 + Math.cos(2 * pulse)) : 0));
          xyz[i + 2] += w * (0.013 * lean - lag * entry.rest[i] * 0.19 + (walk ? 0.005 * Math.cos(pulse) : 0));
        }
      }
      entry.posAttr.applyMatrix4(headMat);
      entry.posAttr.needsUpdate = true;
    }
  };

  const hairWig: BoundElfHair = {
    pieces: hairEntries.map((e) => ({ zone: e.zone, mesh: e.mesh })),
    show: (mode: ElfHairMode, flow: boolean) => {
      flowEnabled = flow;
      for (const entry of hairEntries) {
        if (mode === 'off') entry.mesh.visible = false;
        else if (mode === 'cap') entry.mesh.visible = entry.rawZone === 'cap';
        else if (mode === 'short') entry.mesh.visible = entry.rawZone === 'cap' || entry.rawZone === 'fringe';
        else entry.mesh.visible = true;
      }
    },
    pose: (state, movement, rig) => {
      lastMovement = movement;
      headMat.copy(rig.head);
      target = state.head;
      if (!flowEnabled) {
        angle = target;
        velocity = 0;
      }
      drawHair(false);
    },
    tick: (dt: number) => {
      if (!flowEnabled || (angle === target && velocity === 0)) return false;
      for (let remain = Math.min(dt, 0.08); remain > 0; ) {
        const h = Math.min(1 / 120, remain);
        velocity += ((target - angle) * 160 - 17 * velocity) * h;
        angle += velocity * h;
        remain -= h;
      }
      if (Math.abs(angle - target) < 0.0002 && Math.abs(velocity) < 0.001) {
        angle = target;
        velocity = 0;
      }
      drawHair(true);
      return true;
    },
    dispose: () => {
      for (const entry of hairEntries) {
        scene.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh.material.dispose();
      }
    },
  };

  return {
    detail: { rest, base, size, extra, start: n, bones },
    features,
    wardrobePieces,
    hairWig,
    underMask,
  };
}
