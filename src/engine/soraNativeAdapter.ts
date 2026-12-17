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
  createGpuSkinnedPigmentMesh,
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
// Sora Face Sculpting & Dynamic Amber Iris — Zero-Allocation + GPU Head Transform
// =========================================================================
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth01 = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};
const bell = (t: number) => Math.exp(-t * t);

const EYE_SCALE = 19.85 / 68.3;
const eyeY = (y: number) => 114.55 + (y - 389) * EYE_SCALE;

// Pre-allocated constant curves (zero per-vertex heap allocations)
const TOP_EYE_CURVE = [385, 379, 375, 373, 371.6, 371, 371.5, 375, 380].map(eyeY);
const BOT_EYE_CURVE = [385, 399, 405, 409, 411, 411, 410, 404, 380].map(eyeY);
const SHUT_EYE_CURVE = [113.4, 116.4, 117.25, 116, 112];
const LASH_WIDTH_CURVE = [0.04, 1.7, 2.35, 2.53, 2.64, 2.79, 2.82, 2.98, 3.12];
const FOLD_CURVE = [368, 362, 358, 356, 356, 358].map(eyeY);
const BROW_Y_CURVE = [342, 335.7, 331.9, 329.8, 329, 329, 330, 332, 335].map(eyeY);
const BROW_H_CURVE = [0.1, 1.22, 1.36, 1.43, 1.32, 1, 0.74, 0.54, 0.08];

function evalScalarCurve(keys: readonly number[], t: number): number {
  const len = keys.length;
  const p = clamp01(t) * (len - 1);
  const i = Math.min(Math.floor(p), len - 2);
  const s = p - i;
  const a = keys[i > 0 ? i - 1 : 0];
  const b = keys[i];
  const c = keys[i + 1];
  const d = keys[i + 2 < len ? i + 2 : len - 1];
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

// Reusable scratch struct for zero-allocation face sculpting
const _fOut = new Float64Array(6); // [x, y, d, r, g, b]
const _mScratch = new Float64Array(4); // [x, arch/f, a, b]

function writeSoraIris(
  paint: Uint8Array,
  x: number,
  y: number,
  side: number,
  gaze: number,
  lid: number
) {
  const dx = side * (x - 19.85) - gaze * 3.25;
  const a = dx / (20 * EYE_SCALE);
  const b = (y - 114.55) / (22 * EYE_SCALE);
  const r = Math.hypot(a, b);
  const scT = smooth01((y - lid - 1.96) / 0.64);
  const scR = 187 + (252 - 187) * scT;
  const scG = 179 + (248 - 179) * scT;
  const scB = 179 + (242 - 179) * scT;
  if (r >= 1.02) {
    _fOut[3] = scR;
    _fOut[4] = scG;
    _fOut[5] = scB;
    return;
  }
  const u = clamp01(0.5 + 0.5 * a) * 39.999;
  const v = clamp01(0.5 + 0.5 * b) * 43.999;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const p = 3 * (j * 41 + i);
  const s = u - i;
  const t = v - j;
  const omS = 1 - s;
  const omT = 1 - t;
  let cr = omT * (omS * paint[p] + s * paint[p + 3]) + t * (omS * paint[p + 123] + s * paint[p + 126]);
  let cg = omT * (omS * paint[p + 1] + s * paint[p + 4]) + t * (omS * paint[p + 124] + s * paint[p + 127]);
  let cb = omT * (omS * paint[p + 2] + s * paint[p + 5]) + t * (omS * paint[p + 125] + s * paint[p + 128]);

  const highlight = Math.hypot((a + 0.61) / 0.23, (b + 0.41) / 0.205);
  const hlW = 1 - smooth01((highlight - 0.73) / 0.4);
  cr += (255 - cr) * hlW;
  cg += (255 - cg) * hlW;
  cb += (244 - cb) * hlW;

  const rimW = smooth01((r - 0.84) / 0.1) * (1 - smooth01((b - 0.66) / 0.31) * 0.48);
  cr += (52 - cr) * rimW;
  cg += (30 - cg) * rimW;
  cb += (19 - cb) * rimW;

  const edgeW = smooth01((r - 0.96) / 0.06);
  _fOut[3] = cr + (scR - cr) * edgeW;
  _fOut[4] = cg + (scG - cg) * edgeW;
  _fOut[5] = cb + (scB - cb) * edgeW;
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
  evalPt: (u: number, v: number, pose: SoraFacePose) => void;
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
    evalPt: (u: number, v: number, pose: SoraFacePose) => void
  ) {
    const start = count;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        const k = count++;
        if (i && j) indices.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1);
      }
    }
    pieces.push({ name, start, n, m, evalPt });
  }

  const evalMargins = (u: number, blink: number) => {
    const x = (35.5 + 68 * u) * EYE_SCALE;
    const arch = 4 * u * (1 - u);
    const shut = evalScalarCurve(SHUT_EYE_CURVE, u);
    const upper = evalScalarCurve(TOP_EYE_CURVE, u);
    const lower = evalScalarCurve(BOT_EYE_CURVE, u);
    _mScratch[0] = x;
    _mScratch[1] = arch;
    _mScratch[2] = upper + (shut - upper) * blink - 0.35 * arch * grin;
    _mScratch[3] = lower + (shut - lower) * blink - arch * grin * (1.65 - 1.3 * blink);
  };
  const widthAt = (t: number, b: number) => evalScalarCurve(LASH_WIDTH_CURVE, t) * (1 - 0.54 * b);

  for (const side of [1, -1]) {
    patch('olho', 148, 72, (u, v, pose) => {
      evalMargins(u, pose.blink);
      const x = _mScratch[0];
      const f = _mScratch[1];
      const a = _mScratch[2];
      const b = _mScratch[3];
      const y = a + (b - a) * v;
      _fOut[0] = side * x;
      _fOut[1] = y;
      _fOut[2] = -0.15 + f * (0.65 * 4 * v * (1 - v) * (1 - pose.blink) - 0.24);
      writeSoraIris(paint, x, y, side, pose.gaze, a);
    });

    for (const up of [true, false]) {
      patch(up ? 'pálpebra superior' : 'pálpebra inferior', 58, 14, (u, v, pose) => {
        evalMargins(u, pose.blink);
        const x = _mScratch[0];
        const f = _mScratch[1];
        const edge = up ? _mScratch[2] : _mScratch[3];
        const y = edge + ((up ? 103 : 126) - edge) * v;
        const lip = bell((v - 0.13) / 0.22);
        const crease = bell((v - 0.63) / 0.105);
        _fOut[0] = side * x;
        _fOut[1] = y;
        _fOut[2] = 0.04 + f * ((up ? 0.85 : 0.54) * lip + (up ? 0.48 : 0.15) * (1 - crease)) * (1 - v);
        const bt =
          0.18 * bell((x - 20) / 11) * bell((y - 114) / 7) +
          0.17 * bell((x - 24) / 10) * bell((y - 126) / 6);
        const br = 251 + (216 - 251) * bt;
        const bg = 223 + (148 - 223) * bt;
        const bb = 204 + (126 - 204) * bt;
        const wt = f * (0.22 * lip + (up ? 0.54 : 0.12) * crease) * (1 - v);
        _fOut[3] = br + (227 - br) * wt;
        _fOut[4] = bg + (173 - bg) * wt;
        _fOut[5] = bb + (150 - bb) * wt;
      });

      patch('margem', 58, 4, (u, v, pose) => {
        evalMargins(u, pose.blink);
        const x = _mScratch[0];
        const f = _mScratch[1];
        _fOut[0] = side * x;
        _fOut[1] = up ? _mScratch[2] : _mScratch[3];
        _fOut[2] = -0.27 + v * (0.36 + 0.8 * f);
        const tr = up ? 45 : 152;
        const tg = up ? 26 : 91;
        const tb = up ? 23 : 68;
        _fOut[3] = 227 + (tr - 227) * v;
        _fOut[4] = 173 + (tg - 173) * v;
        _fOut[5] = 150 + (tb - 150) * v;
      });

      patch(up ? 'cílios' : 'linha inferior', 64, 5, (u, v, pose) => {
        evalMargins(u, pose.blink);
        const x = _mScratch[0];
        const f = _mScratch[1];
        const thickness = up ? widthAt(u, pose.blink) : 0.36 * bell((u - 0.51) / 0.26) + 0.05;
        _fOut[0] = side * x;
        _fOut[1] = (up ? _mScratch[2] : _mScratch[3]) + (up ? -1 : 1) * thickness * v;
        _fOut[2] = 0.37 + f * 0.98;
        if (up) {
          const t = 0.36 * v;
          _fOut[3] = 45 + (92 - 45) * t;
          _fOut[4] = 26 + (54 - 26) * t;
          _fOut[5] = 23 + (39 - 23) * t;
        } else {
          const t = smooth01((u - 0.18) / 0.14) * smooth01((0.76 - u) / 0.08);
          _fOut[3] = 251 + (61 - 251) * t;
          _fOut[4] = 223 + (34 - 223) * t;
          _fOut[5] = 204 + (27 - 204) * t;
        }
      });
    }

    patch('dobra superior', 44, 4, (u, v, pose) => {
      const x = (37.5 + 47 * u) * EYE_SCALE;
      const y = evalScalarCurve(FOLD_CURVE, u) + pose.blink * 2.4 + v * 0.54;
      const t = 0.74 * (1 - u * u) * (1 - 0.65 * pose.blink);
      _fOut[0] = side * x;
      _fOut[1] = y;
      _fOut[2] = 0.65;
      _fOut[3] = 251 + (112 - 251) * t;
      _fOut[4] = 223 + (59 - 223) * t;
      _fOut[5] = 204 + (45 - 204) * t;
    });

    patch('canto externo', 28, 6, (u, v, pose) => {
      evalMargins(0.986, pose.blink);
      const x = _mScratch[0];
      const y = _mScratch[2];
      const h = widthAt(0.986, pose.blink);
      const tip = y - 0.68 * h;
      const upper = y - h - 0.15 + 0.4 * u;
      const lower = y + 1.18 * (1 - pose.blink) - 0.38 * u;
      const t = u ** 0.78;
      _fOut[0] = side * (x + 3.68 * u);
      _fOut[1] = ((1 - v) * upper + v * lower) * (1 - t) + tip * t;
      _fOut[2] = 1.22 - 0.31 * u;
      _fOut[3] = 45;
      _fOut[4] = 26;
      _fOut[5] = 23;
    });

    patch('retorno externo', 20, 4, (u, v, pose) => {
      evalMargins(0.89 + 0.11 * u, pose.blink);
      const x = _mScratch[0];
      const a = _mScratch[2];
      const b = _mScratch[3];
      const width = 0.18 + 1.42 * u;
      const t = pose.blink;
      _fOut[0] = side * (x + width * v);
      _fOut[1] = b - (b - a) * v * u - 0.16;
      _fOut[2] = 1.08;
      _fOut[3] = 45 + (251 - 45) * t;
      _fOut[4] = 26 + (223 - 26) * t;
      _fOut[5] = 23 + (204 - 23) * t;
    });

    for (const k of [0, 1]) {
      patch('ponta de cílio', 16, 4, (u, v, pose) => {
        const t = 0.715 + 0.166 * k;
        evalMargins(t, pose.blink);
        const x = _mScratch[0];
        const f = _mScratch[1];
        const y = _mScratch[2];
        const root = y - widthAt(t, pose.blink);
        const arc = 1.08 * u * u * (1 - 0.48 * pose.blink);
        _fOut[0] = side * (x + 2.48 * u);
        _fOut[1] = root + 0.04 - arc + v * 1.45 * (1 - u);
        _fOut[2] = 1.04 + f - 0.24 * u;
        _fOut[3] = 45;
        _fOut[4] = 26;
        _fOut[5] = 23;
      });

      patch('cílio inferior', 8, 3, (u, v, pose) => {
        const x = (84 + 5 * k + 3 * u) * EYE_SCALE;
        const y = eyeY(408 - 3 * k + 2 * u) + 0.38 * v - 4.2 * pose.blink;
        const t = 0.13 + pose.blink * 0.87;
        _fOut[0] = side * x;
        _fOut[1] = y;
        _fOut[2] = 0.83;
        _fOut[3] = 45 + (251 - 45) * t;
        _fOut[4] = 26 + (223 - 26) * t;
        _fOut[5] = 23 + (204 - 23) * t;
      });
    }

    patch('sobrancelha', 60, 6, (u, v, pose) => {
      const x = (33.5 + 80 * u) * EYE_SCALE;
      const y = evalScalarCurve(BROW_Y_CURVE, u) - 3 * pose.brow * (1 - 0.6 * u);
      const height = evalScalarCurve(BROW_H_CURVE, u);
      const t = 4 * v * (1 - v);
      _fOut[0] = side * x;
      _fOut[1] = y + v * height;
      _fOut[2] = 0.23 + 0.34 * t;
      _fOut[3] = 34 + (71 - 34) * t;
      _fOut[4] = 26 + (60 - 26) * t;
      _fOut[5] = 35 + (72 - 35) * t;
    });
  }

  const evalLips = (u: number, mouth: number) => {
    const k = 2 * u - 1;
    const f = 1 - k * k;
    const y = 138.35 + 1.53 * f - grin * (2.08 - 1.32 * f);
    _mScratch[0] = (7.6 + 2.35 * grin) * k;
    _mScratch[1] = f;
    _mScratch[2] = y - mouth * 1.25 * f;
    _mScratch[3] = y + mouth * 6.25 * f;
  };

  for (const up of [true, false]) {
    patch(up ? 'lábio superior' : 'lábio inferior', 50, 18, (u, v, pose) => {
      evalLips(u, pose.mouth);
      const x = _mScratch[0];
      const f = _mScratch[1];
      const edge = up ? _mScratch[2] : _mScratch[3];
      const y = edge + ((up ? 134.5 : 147.8) - edge) * v;
      const peak = bell((v - 0.18) / 0.21);
      const bow = up ? 0.3 * bell((Math.abs(x) - 2) / 1.7) : 0.12;
      const t1 = f * (up ? 0.25 : 0.19) * peak;
      const cr = 251 + (222 - 251) * t1;
      const cg = 223 + (132 - 223) * t1;
      const cb = 204 + (119 - 204) * t1;
      const t2 = (1 - smooth01(v / 0.086)) * (0.36 + 0.64 * smooth01(Math.abs(x) / 3)) * smooth01(f / 0.15);
      _fOut[0] = x;
      _fOut[1] = y;
      _fOut[2] = 0.07 + f * (0.6 + bow) * peak;
      _fOut[3] = cr + (66 - cr) * t2;
      _fOut[4] = cg + (33 - cg) * t2;
      _fOut[5] = cb + (24 - cb) * t2;
    });

    patch('borda interna', 50, 5, (u, v, pose) => {
      evalLips(u, pose.mouth);
      const x = _mScratch[0];
      const f = _mScratch[1];
      const t = smooth01(f / 0.35);
      _fOut[0] = x;
      _fOut[1] = up ? _mScratch[2] : _mScratch[3];
      _fOut[2] = 0.04 + f * (0.25 - 2.05 * v);
      _fOut[3] = 251 + (116 - 251) * t;
      _fOut[4] = 223 + (55 - 223) * t;
      _fOut[5] = 204 + (49 - 204) * t;
    });
  }

  patch('cavidade oral', 50, 22, (u, v, pose) => {
    evalLips(u, pose.mouth);
    const a = _mScratch[2];
    const b = _mScratch[3];
    _fOut[0] = _mScratch[0];
    _fOut[1] = a + (b - a) * v;
    _fOut[2] = -1.65 * _mScratch[1];
    _fOut[3] = 86;
    _fOut[4] = 35;
    _fOut[5] = 42;
  });

  patch('dentes', 36, 4, (u, v, pose) => {
    evalLips(0.105 + 0.79 * u, pose.mouth);
    const a = _mScratch[2];
    const b = _mScratch[3];
    _fOut[0] = _mScratch[0];
    _fOut[1] = a + (b - a) * v * (0.21 + 0.15 * grin);
    _fOut[2] = -0.57 * _mScratch[1];
    _fOut[3] = 255;
    _fOut[4] = 236;
    _fOut[5] = 216;
  });

  patch('língua', 32, 6, (u, v, pose) => {
    evalLips(0.09 + 0.82 * u, pose.mouth);
    const a = _mScratch[2];
    const b = _mScratch[3];
    _fOut[0] = _mScratch[0];
    _fOut[1] = b - (b - a) * v * 0.38 * 4 * u * (1 - u);
    _fOut[2] = -0.74 * _mScratch[1];
    _fOut[3] = 196 + (244 - 196) * v;
    _fOut[4] = 85 + (147 - 85) * v;
    _fOut[5] = 86 + (143 - 86) * v;
  });

  const localXyz = new Float32Array(count * 3);
  const worldXyz = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 3);
  const mesh = createPigmentMesh(localXyz, colors, indices);
  mesh.matrixAutoUpdate = false;
  const { geometry } = mesh;

  let initialized = false;
  let lastBlink = Number.NaN;
  let lastGaze = Number.NaN;
  let lastOpen = Number.NaN;
  let lastSmile = Number.NaN;
  const poseScratch: SoraFacePose = { blink: 0, gaze: 0, brow: 0, mouth: 0 };

  function update(s: FaceSculptState, head: THREE.Matrix4) {
    // GPU handles the head matrix transform for all 32,000 face vertices (0 CPU work per frame!)
    mesh.matrix.copy(head);
    mesh.matrixWorldNeedsUpdate = true;

    if (
      initialized &&
      Math.abs(s.blink - lastBlink) < 1e-4 &&
      Math.abs(s.gaze - lastGaze) < 1e-4 &&
      Math.abs(s.open - lastOpen) < 1e-4 &&
      Math.abs(s.smile - lastSmile) < 1e-4
    ) {
      return;
    }
    initialized = true;
    lastBlink = s.blink;
    lastGaze = s.gaze;
    lastOpen = s.open;
    lastSmile = s.smile;

    grin = s.smile;
    poseScratch.blink = s.blink;
    poseScratch.gaze = s.gaze;
    poseScratch.brow = 0;
    poseScratch.mouth = s.open + s.smile * (1 - s.open) * 0.5;

    for (let pi = 0; pi < pieces.length; pi++) {
      const { start, n, m, evalPt } = pieces[pi];
      let k = start * 3;
      const invN = 1 / n;
      const invM = 1 / m;
      for (let i = 0; i <= n; i++) {
        const u = i * invN;
        for (let j = 0; j <= m; j++) {
          evalPt(u, j * invM, poseScratch);
          const x = _fOut[0];
          const y = _fOut[1];
          localXyz[k] = SORA_UNIT * x;
          localXyz[k + 1] = SORA_UNIT * (SORA_FLOOR - y);
          localXyz[k + 2] = SORA_UNIT * (depth(x, y) + _fOut[2]);
          colors[k] = Math.round(_fOut[3]);
          colors[k + 1] = Math.round(_fOut[4]);
          colors[k + 2] = Math.round(_fOut[5]);
          k += 3;
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.pigment.needsUpdate = true;
  }

  function syncWorldXyz(head: THREE.Matrix4): Float32Array {
    const e = head.elements;
    for (let k = 0; k < localXyz.length; k += 3) {
      const a = localXyz[k];
      const b = localXyz[k + 1];
      const c = localXyz[k + 2];
      worldXyz[k] = e[0] * a + e[4] * b + e[8] * c + e[12];
      worldXyz[k + 1] = e[1] * a + e[5] * b + e[9] * c + e[13];
      worldXyz[k + 2] = e[2] * a + e[6] * b + e[10] * c + e[14];
    }
    return worldXyz;
  }

  return { mesh, xyz: worldXyz, colors, update, syncWorldXyz, pieces, dynamic: true };
}

// =========================================================================
// GPU Vertex Shader for Sora Bob Spring-Physics Sway (Zero CPU Vertex Loops)
// =========================================================================
function createSoraBobGpuMaterial(bobParams: THREE.Vector4): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uBobParams: { value: bobParams },
    },
    vertexShader: `attribute vec3 pigment;
    attribute float aBobWeight;
    uniform vec4 uBobParams;
    varying vec3 ink;
    void main() {
      ink = pigment;
      vec3 pos = position;
      float w = aBobWeight;
      if (w > 0.0) {
        float lag = uBobParams.x;
        float phase = uBobParams.y;
        float walkFlag = uBobParams.z;
        float lean = uBobParams.w;
        float side = sign(pos.x);
        float pulse = phase - 1.1 * w + 0.29 * side;
        pos.x += w * (lag * 0.032 + walkFlag * 0.008 * sin(pulse));
        pos.y += w * (0.002 * abs(lag) + walkFlag * 0.002 * (1.0 + cos(2.0 * pulse)));
        pos.z += w * (0.013 * lean - lag * pos.x * 0.19 + walkFlag * 0.005 * cos(pulse));
      }
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }`,
    fragmentShader: `varying vec3 ink;
    void main() {
      gl_FragColor = vec4(ink, 1.0);
    }`,
  });
}

// =========================================================================
// Full Native Assembly (100% GPU Skinned Body + Wardrobe + GPU Spring Hair)
// =========================================================================
export interface SoraGpuWardrobePiece extends BoundElfWardrobePiece {
  bakeCurrentPose: () => Float32Array;
}

export interface SoraGpuHairWig extends BoundElfHair {
  bakePiecePose: (mesh: THREE.Mesh) => Float32Array;
}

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

  // Scale Maya extremities into Sora's proportions & skin brightness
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

  // Bind Wardrobe pieces (Regata & Shorts) directly onto the main rig's GPU boneTex (0 CPU work/frame!)
  const clothParts = layers.filter((p) => p.slot !== 'hair');
  function bindWardrobeGpu(
    boneTex: THREE.DataTexture,
    sitParams: THREE.Vector4
  ): SoraGpuWardrobePiece[] {
    const pieces: SoraGpuWardrobePiece[] = [];
    for (const part of clothParts) {
      const pieceRig = createExperimentMotion(
        part.rest,
        [[part.zone, 0, part.rest.length / 3]],
        SORA_ARM_GUIDE
      );
      // Share main rig's boneTex on GPU — immediately release this piece's unused DataTexture
      pieceRig.disposeGpu();
      const mesh = createGpuSkinnedPigmentMesh(
        part.rest,
        part.colors,
        part.indices,
        pieceRig.skinData,
        boneTex,
        sitParams
      );
      mesh.name = `sora-${part.slot}-${part.zone}`;
      scene.add(mesh);

      let lastState: ExperimentRigPoseState | null = null;
      let lastMovement: MotionSample | undefined;
      const slot: ElfWardrobeSlot = part.slot === 'top' ? 'top' : 'shorts';
      pieces.push({
        slot,
        zone: part.zone,
        mesh,
        pose: (state: ExperimentRigPoseState, movement: MotionSample) => {
          // 100% GPU skinned via shared boneTex — zero CPU vertex loops!
          lastState = state;
          lastMovement = movement;
        },
        bakeCurrentPose: () => {
          const out = new Float32Array(part.rest.length);
          if (lastState) {
            pieceRig.pose(lastState, part.rest, out, lastMovement);
          } else {
            out.set(part.rest);
          }
          return out;
        },
        dispose: () => {
          scene.remove(mesh);
          mesh.geometry.dispose();
          mesh.material.dispose();
        },
      });
    }
    return pieces;
  }

  // Bind Indigo Hair (cap, fringe, bob) 100% on GPU (head matrix + bob spring shader)
  const bobParams = new THREE.Vector4(0, 0, 0, 0);
  const hairParts = layers.filter((p) => p.slot === 'hair');
  const hairEntries = hairParts.map((part) => {
    let mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    let weights: Float32Array | null = null;
    if (part.zone === 'bob') {
      weights = Float32Array.from({ length: part.rest.length / 3 }, (_, i) =>
        THREE.MathUtils.smoothstep(SORA_FLOOR - part.rest[i * 3 + 1] / SORA_UNIT, 108, 171)
      );
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(part.indices);
      geometry.setAttribute('position', new THREE.BufferAttribute(part.rest, 3));
      geometry.setAttribute('pigment', new THREE.BufferAttribute(part.colors, 3, true));
      geometry.setAttribute('aBobWeight', new THREE.BufferAttribute(weights, 1));
      mesh = new THREE.Mesh(geometry, createSoraBobGpuMaterial(bobParams));
      mesh.frustumCulled = false;
    } else {
      mesh = createPigmentMesh(part.rest, part.colors, part.indices);
    }
    mesh.matrixAutoUpdate = false;
    mesh.name = `sora-hair-${part.zone}`;
    scene.add(mesh);
    const zone: ElfHairZone = part.zone === 'cap' ? 'cap' : part.zone === 'fringe' ? 'fringe' : 'waves';
    return { zone, rawZone: part.zone, rest: part.rest, mesh, weights };
  });

  const headMat = new THREE.Matrix4();
  let angle = 0;
  let velocity = 0;
  let target = 0;
  let flowEnabled = true;
  let lastMovement: MotionSample | null = null;

  const updateBobUniforms = () => {
    if (!flowEnabled) {
      bobParams.set(0, 0, 0, 0);
      return;
    }
    const lag = THREE.MathUtils.clamp(angle - target, -0.4, 0.4);
    const m = lastMovement;
    const phase = m ? (Math.PI * 2 * m.travel) / EXPERIMENT_STRIDE : 0;
    const walkFlag = m && m.feet.some(([z, y, r]) => z || y || r) ? 1 : 0;
    const lean = m ? m.lean : 0;
    bobParams.set(lag, phase, walkFlag, lean);
  };

  const hairWig: SoraGpuHairWig = {
    pieces: hairEntries.map((e) => ({ zone: e.zone, mesh: e.mesh })),
    show: (mode: ElfHairMode, flow: boolean) => {
      flowEnabled = flow;
      for (const entry of hairEntries) {
        if (mode === 'off') entry.mesh.visible = false;
        else if (mode === 'cap') entry.mesh.visible = entry.rawZone === 'cap';
        else if (mode === 'short') entry.mesh.visible = entry.rawZone === 'cap' || entry.rawZone === 'fringe';
        else entry.mesh.visible = true;
      }
      updateBobUniforms();
    },
    pose: (state, movement, rig) => {
      lastMovement = movement;
      headMat.copy(rig.head);
      target = state.head;
      if (!flowEnabled) {
        angle = target;
        velocity = 0;
      }
      for (const entry of hairEntries) {
        entry.mesh.matrix.copy(headMat);
        entry.mesh.matrixWorldNeedsUpdate = true;
      }
      updateBobUniforms();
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
      updateBobUniforms();
      return true;
    },
    bakePiecePose: (mesh: THREE.Mesh) => {
      const entry = hairEntries.find((e) => e.mesh === mesh);
      if (!entry) return new Float32Array(0);
      const out = new Float32Array(entry.rest.length);
      const lag = bobParams.x;
      const phase = bobParams.y;
      const walkFlag = bobParams.z;
      const lean = bobParams.w;
      const e = headMat.elements;
      const wArr = entry.weights;
      for (let k = 0; k < entry.rest.length; k += 3) {
        let x = entry.rest[k];
        let y = entry.rest[k + 1];
        let z = entry.rest[k + 2];
        if (wArr && flowEnabled) {
          const w = wArr[k / 3];
          if (w > 0) {
            const side = Math.sign(x);
            const pulse = phase - 1.1 * w + 0.29 * side;
            x += w * (lag * 0.032 + walkFlag * 0.008 * Math.sin(pulse));
            y += w * (0.002 * Math.abs(lag) + walkFlag * 0.002 * (1 + Math.cos(2 * pulse)));
            z += w * (0.013 * lean - lag * entry.rest[k] * 0.19 + walkFlag * 0.005 * Math.cos(pulse));
          }
        }
        out[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
        out[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        out[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      return out;
    },
    dispose: () => {
      for (const entry of hairEntries) {
        scene.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
      }
    },
  };

  return {
    detail: { rest, base, size, extra, start: n, bones },
    features,
    bindWardrobeGpu,
    hairWig,
    underMask,
  };
}
