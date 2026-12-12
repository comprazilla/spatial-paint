import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  SORA_V3_ARM_STATIONS_MM,
  SORA_V3_FRONT_HEAD_HALFW_MM,
  SORA_V3_GRIDS,
  SORA_V3_LEG_SPAN_MM,
  SORA_V3_PROFILE_90_MM,
  SORA_V3_TORSO_HALFW_MM,
  type SoraV3RgbaGrid,
} from './soraV3DatasheetData';
import { SORA_P3D_PALETTE } from './soraPintura3DLandmarker';
import {
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig as stepSoraBaseAPoseRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
  type SoraPintura3DInkLines,
  type SoraPintura3DLayerEntry,
  type SoraPintura3DLayerId,
  type SoraPintura3DRigSmoothState,
} from './soraPintura3DBuilder';
import {
  buildSoraV2True3DHead,
  getSoraV2NeckWeldRing16,
  hexToLinRgb,
  type RgbLin,
  type SoraV2RawTri,
  type SoraV2VertexRigMeta,
  type Vec3,
} from './soraV2True3DHeadAndHair';
import type { UnifiedLightingState, UnifiedRigState } from '../components/unifiedEngineTypes';

/**
 * SORA V3 — CONSTRUÇÃO 3D VERDADEIRA POR ETAPAS (SEM MONSTER MASH, SEM CÍRCULOS TRIGONOMÉTRICOS)
 *
 * Referência oficial: `src/assets/images/sora_datasheet_3views_1797003051879.jpg`
 *  - Etapa 1 (Concluída e Auditada): Captura separada por partes (Torso, Braços, Pernas, Perfil 90°, Regata, Shorts).
 *  - Etapa 2 (Atual): Corpo 3D anatômico verdadeiro em 360° construído por meridianos anatômicos bilaterais,
 *    busto duplo esculpido, clavículas, cavas de ombro reais, sulco espinhal, pelve com ponte perineal e glúteos
 *    separados, braços e pernas soldados sem emenda, 10 dedos articulados e pés descalços no chão (`Y = 0`),
 *    refinado via subdivisão curva PN-Hermite + fairing tangencial (`refineBodyShellPN`).
 *  - Sem cabelo por enquanto conforme instrução explícita do usuário.
 */

const MM_TO_M = 0.001;
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

/** Aligns Panel 2's plumb axis (neck/hips/ankles) onto Z = 0 */
export const SORA_V3_PROFILE_Z_SHIFT_MM = -12.0;
export const SORA_V3_NECK_WELD_Y_MM = 1392.0;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function smoothstep(e0: number, e1: number, x: number): number {
  const d = e1 - e0;
  if (Math.abs(d) < 1e-9) return x >= e1 ? 1 : 0;
  const t = clamp01((x - e0) / d);
  return t * t * (3 - 2 * t);
}
function gauss(d: number, sigma: number): number {
  const q = d / Math.max(1e-5, sigma);
  return Math.exp(-q * q);
}
function srgbToLin(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}
function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function triNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  return vNorm(vCross(vSub(b, a), vSub(c, a)));
}

// ============================================================================
// 1. DATASHEET MEASUREMENTS SAMPLERS (PANEL 1 PARTS × PANEL 2 PROFILE 90°)
// ============================================================================

export function samplePanel2Profile90(yMm: number): { zFront: number; zBack: number; depth: number; zMid: number } {
  const tbl = SORA_V3_PROFILE_90_MM;
  const y = clamp(yMm, tbl[0][0], tbl[tbl.length - 1][0]);
  let lo = 0;
  let hi = tbl.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tbl[mid][0] <= y) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo];
  const b = tbl[hi];
  const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : clamp01((y - a[0]) / (b[0] - a[0]));
  const zFront = lerp(a[1], b[1], u) + SORA_V3_PROFILE_Z_SHIFT_MM;
  const zBack = lerp(a[2], b[2], u) + SORA_V3_PROFILE_Z_SHIFT_MM;
  return {
    zFront,
    zBack,
    depth: Math.max(24, zFront - zBack),
    zMid: (zFront + zBack) * 0.5,
  };
}

export function sampleTorsoHalfW(yMm: number): number {
  const tbl = SORA_V3_TORSO_HALFW_MM;
  const y = clamp(yMm, tbl[0][0], tbl[tbl.length - 1][0]);
  let lo = 0;
  let hi = tbl.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tbl[mid][0] <= y) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo];
  const b = tbl[hi];
  const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : clamp01((y - a[0]) / (b[0] - a[0]));
  return lerp(a[1], b[1], u);
}

export function sampleLegSpan(yMm: number): { xIn: number; xOut: number; cx: number; halfW: number } {
  const tbl = SORA_V3_LEG_SPAN_MM;
  const y = clamp(yMm, tbl[0][0], tbl[tbl.length - 1][0]);
  let lo = 0;
  let hi = tbl.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tbl[mid][0] <= y) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo];
  const b = tbl[hi];
  const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : clamp01((y - a[0]) / (b[0] - a[0]));
  const xIn = lerp(a[1], b[1], u);
  const xOut = lerp(a[2], b[2], u);
  return {
    xIn,
    xOut,
    cx: (xIn + xOut) * 0.5,
    halfW: Math.max(14, (xOut - xIn) * 0.5),
  };
}

export function sampleArmStation(t01: number): { cx: number; cy: number; halfW: number } {
  const tbl = SORA_V3_ARM_STATIONS_MM;
  const t = clamp01(t01);
  let lo = 0;
  let hi = tbl.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tbl[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo];
  const b = tbl[hi];
  const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : clamp01((t - a[0]) / (b[0] - a[0]));
  return {
    cx: lerp(a[1], b[1], u),
    cy: lerp(a[2], b[2], u),
    halfW: lerp(a[3], b[3], u),
  };
}

export function sampleFrontHeadHalfW(yMm: number): number {
  const tbl = SORA_V3_FRONT_HEAD_HALFW_MM;
  const y = clamp(yMm, tbl[0][0], tbl[tbl.length - 1][0]);
  let lo = 0;
  let hi = tbl.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tbl[mid][0] <= y) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo];
  const b = tbl[hi];
  const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : clamp01((y - a[0]) / (b[0] - a[0]));
  return lerp(a[1], b[1], u);
}

/** Smooth 16-point neck weld collar matching Panel 1 slender neck (`rx=35.5 mm`) & Panel 2 depth (`Y = 1392 mm`) */
export function getSoraV3NeckWeldRing16(): Vec3[] {
  const y = SORA_V3_NECK_WELD_Y_MM;
  const zF = 36.0;
  const zB = -38.0;
  const zC = (zF + zB) * 0.5;
  const rzF = zF - zC;
  const rzB = zC - zB;
  const rx = 35.5;

  const halfProfile: ReadonlyArray<readonly [number, number]> = [
    [0.0, zC + rzF],
    [rx * 0.38, zC + rzF * 0.92],
    [rx * 0.71, zC + rzF * 0.71],
    [rx * 0.92, zC + rzF * 0.36],
    [rx, zC],
    [rx * 0.92, zC - rzB * 0.38],
    [rx * 0.71, zC - rzB * 0.71],
    [rx * 0.38, zC - rzB * 0.92],
    [0.0, zC - rzB],
  ];

  const out: Vec3[] = [];
  for (let i = 0; i < halfProfile.length; i++) {
    out.push([halfProfile[i][0], y, halfProfile[i][1]]);
  }
  for (let i = halfProfile.length - 2; i >= 1; i--) {
    out.push([-halfProfile[i][0], y, halfProfile[i][1]]);
  }
  return out;
}

// ============================================================================
// 2. PALETTE & DATASHEET PIXEL GRID DECODER
// ============================================================================

const SKIN_LIT = hexToLinRgb(SORA_P3D_PALETTE.skinLit);
const SKIN_BASE = hexToLinRgb(SORA_P3D_PALETTE.skinBase);
const SKIN_SHADE = hexToLinRgb(SORA_P3D_PALETTE.skinShade);
const SKIN_BLUSH = hexToLinRgb(SORA_P3D_PALETTE.skinBlush);
const NAIL_PINK = hexToLinRgb('#f7cec4');

// Panel 3 Outfit Palette (Royal-Blue Tank Top & Dark-Denim Shorts)
const TANK_LIT = hexToLinRgb('#4178ea');
const TANK_BASE = hexToLinRgb('#2654bc');
const TANK_SHADE = hexToLinRgb('#16347d');
const TANK_SEAM = hexToLinRgb('#10255c');
const DENIM_LIT = hexToLinRgb('#3d4f6d');
const DENIM_BASE = hexToLinRgb('#2b384e');
const DENIM_SHADE = hexToLinRgb('#1b2436');
const DENIM_STITCH = hexToLinRgb('#1f2a3d');
const DENIM_BTN = hexToLinRgb('#8994a8');

interface DecodedRgbaGrid {
  w: number;
  h: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  data: Uint8Array;
}

interface DecodedV3Maps {
  faceBald: DecodedRgbaGrid;
  bodyBald: DecodedRgbaGrid;
  outfitCutout: DecodedRgbaGrid;
}

function decodeRgbaGrid(src: SoraV3RgbaGrid): DecodedRgbaGrid {
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    bytes = Buffer.from(src.rgbaB64, 'base64');
  } else {
    const bin = atob(src.rgbaB64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  return {
    w: src.w,
    h: src.h,
    xMin: src.xMin,
    xMax: src.xMax,
    yMin: src.yMin,
    yMax: src.yMax,
    data: bytes,
  };
}

let _cachedMaps: DecodedV3Maps | null = null;
function getV3Maps(): DecodedV3Maps {
  if (_cachedMaps) return _cachedMaps;
  _cachedMaps = {
    faceBald: decodeRgbaGrid(SORA_V3_GRIDS.faceBald),
    bodyBald: decodeRgbaGrid(SORA_V3_GRIDS.bodyBald),
    outfitCutout: decodeRgbaGrid(SORA_V3_GRIDS.outfitCutout),
  };
  return _cachedMaps;
}

function sampleGridSoft(
  grid: DecodedRgbaGrid,
  xMm: number,
  yMm: number,
  radiusMm: number,
  accept: (rgb: RgbLin) => boolean,
): RgbLin | null {
  const gxC = ((xMm - grid.xMin) / (grid.xMax - grid.xMin)) * (grid.w - 1);
  const gyC = ((grid.yMax - yMm) / (grid.yMax - grid.yMin)) * (grid.h - 1);
  if (gxC < -2 || gxC > grid.w + 1 || gyC < -2 || gyC > grid.h + 1) return null;

  const pxRad = clamp((radiusMm / (grid.xMax - grid.xMin)) * (grid.w - 1), 0.5, 4.5);
  const offs: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0, 1.0],
    [-pxRad, 0, 0.55],
    [pxRad, 0, 0.55],
    [0, -pxRad, 0.55],
    [0, pxRad, 0.55],
  ];

  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sw = 0;
  for (let i = 0; i < offs.length; i++) {
    const ix = clamp(Math.round(gxC + offs[i][0]), 0, grid.w - 1);
    const iy = clamp(Math.round(gyC + offs[i][1]), 0, grid.h - 1);
    const off = (iy * grid.w + ix) * 4;
    if (grid.data[off + 3] < 120) continue;
    const rgb: RgbLin = [
      srgbToLin(grid.data[off] / 255),
      srgbToLin(grid.data[off + 1] / 255),
      srgbToLin(grid.data[off + 2] / 255),
    ];
    if (!accept(rgb)) continue;
    const wt = offs[i][2];
    sr += rgb[0] * wt;
    sg += rgb[1] * wt;
    sb += rgb[2] * wt;
    sw += wt;
  }
  return sw > 0.01 ? [sr / sw, sg / sw, sb / sw] : null;
}

// ============================================================================
// 3. MANIFOLD FACET COLLECTOR + ADAPTIVE CURVED PN-HERMITE BODY REFINER
// ============================================================================

interface BodyFacetCollector {
  tris: SoraV2RawTri[];
  emitTri: (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    colorLin: RgbLin,
    zone: number,
    outHint: Vec3,
    meta?: { ma?: SoraV2VertexRigMeta; mb?: SoraV2VertexRigMeta; mc?: SoraV2VertexRigMeta; noRemesh?: boolean },
  ) => void;
  emitQuad: (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    d: Vec3,
    color1: RgbLin,
    color2: RgbLin,
    zone: number,
    outHint: Vec3,
    opts?: { altDiag?: boolean; noRemesh?: boolean },
  ) => void;
}

function createBodyFacetCollector(): BodyFacetCollector {
  const tris: SoraV2RawTri[] = [];
  const emitTri: BodyFacetCollector['emitTri'] = (a, b, c, colorLin, zone, outHint, meta) => {
    const n = triNormal(a, b, c);
    const dot = n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2];
    const pb = dot < 0 ? c : b;
    const pc = dot < 0 ? b : c;
    const mb = dot < 0 ? (meta?.mc ?? {}) : (meta?.mb ?? {});
    const mc = dot < 0 ? (meta?.mb ?? {}) : (meta?.mc ?? {});
    tris.push({
      a: [a[0], a[1], a[2]],
      b: [pb[0], pb[1], pb[2]],
      c: [pc[0], pc[1], pc[2]],
      ma: meta?.ma ? { ...meta.ma } : {},
      mb: { ...mb },
      mc: { ...mc },
      colorLin,
      zone,
      noRemesh: meta?.noRemesh,
    });
  };

  const emitQuad: BodyFacetCollector['emitQuad'] = (a, b, c, d, color1, color2, zone, outHint, opts) => {
    if (opts?.altDiag) {
      emitTri(a, b, d, color1, zone, outHint, { noRemesh: opts?.noRemesh });
      emitTri(b, c, d, color2, zone, outHint, { noRemesh: opts?.noRemesh });
    } else {
      emitTri(a, b, c, color1, zone, outHint, { noRemesh: opts?.noRemesh });
      emitTri(a, c, d, color2, zone, outHint, { noRemesh: opts?.noRemesh });
    }
  };

  return { tris, emitTri, emitQuad };
}

interface PNVert {
  p: Vec3;
  zone: number;
  pinned: boolean;
  midline: boolean;
}
interface PNTri {
  a: number;
  b: number;
  c: number;
  colorLin: RgbLin;
  zone: number;
}

function targetBodyEdgeMm(v: PNVert): number {
  const y = v.p[1];
  const ax = Math.abs(v.p[0]);
  // Higher curvature density around bust, clavicles, armpits, pelvic folds, knees & joints
  if (y > 1170 && y < 1365 && ax < 140) return 11.5;
  if (y > 845 && y < 960) return 12.0;
  if (y > 450 && y < 535) return 11.0;
  if (v.zone === 2) return 10.5; // arms
  if (v.zone === 3) return 12.5; // legs
  return 14.5;
}

/**
 * Curved PN-Hermite adaptive subdivision + tangential Laplacian fairing (zero T-junctions).
 * Keeps neck weld (`Y = 1392`), wrist weld, ankle weld, and anatomical boundaries crisp!
 */
function refineBodyShellPN(rawTris: SoraV2RawTri[], passes = 2): SoraV2RawTri[] {
  const passthrough: SoraV2RawTri[] = [];
  const verts: PNVert[] = [];
  let tris: PNTri[] = [];
  const vertMap = new Map<string, number>();

  const getVert = (p: Vec3, zone: number): number => {
    const key = `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
    const hit = vertMap.get(key);
    if (hit !== undefined) return hit;

    const isNeckCollar = Math.abs(p[1] - SORA_V3_NECK_WELD_Y_MM) < 1.5;
    const isAnkleCollar = Math.abs(p[1] - 100.0) < 2.0 && p[1] < 105;
    const isWristCollar = Math.abs(p[0]) > 270 && p[1] < 1005 && p[1] > 940;
    const isCrotchBridge = Math.abs(p[0]) < 10 && p[1] > 845 && p[1] < 890;
    const isMidline = Math.abs(p[0]) < 0.4;

    const idx = verts.length;
    verts.push({
      p: [p[0], p[1], p[2]],
      zone,
      pinned: isNeckCollar || isAnkleCollar || isWristCollar || isCrotchBridge,
      midline: isMidline,
    });
    vertMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < rawTris.length; i++) {
    const t = rawTris[i];
    if (t.noRemesh) {
      passthrough.push(t);
      continue;
    }
    const ia = getVert(t.a, t.zone);
    const ib = getVert(t.b, t.zone);
    const ic = getVert(t.c, t.zone);
    if (ia === ib || ib === ic || ic === ia) continue;
    tris.push({ a: ia, b: ib, c: ic, colorLin: t.colorLin, zone: t.zone });
  }

  for (let pass = 0; pass < passes; pass++) {
    const normAcc: Vec3[] = verts.map(() => [0, 0, 0]);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const pa = verts[t.a].p;
      const pb = verts[t.b].p;
      const pc = verts[t.c].p;
      const fn = vCross(vSub(pb, pa), vSub(pc, pa));
      for (const id of [t.a, t.b, t.c]) {
        normAcc[id][0] += fn[0];
        normAcc[id][1] += fn[1];
        normAcc[id][2] += fn[2];
      }
    }
    const vNorms = normAcc.map((n) => vNorm(n));

    const edgeMid = new Map<string, number>();
    const eKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);

    const getMid = (u: number, v: number): number => {
      const k = eKey(u, v);
      const ex = edgeMid.get(k);
      if (ex !== undefined) return ex;

      const vu = verts[u];
      const vv = verts[v];
      const dx = vv.p[0] - vu.p[0];
      const dy = vv.p[1] - vu.p[1];
      const dz = vv.p[2] - vu.p[2];
      let mx = (vu.p[0] + vv.p[0]) * 0.5;
      let my = (vu.p[1] + vv.p[1]) * 0.5;
      let mz = (vu.p[2] + vv.p[2]) * 0.5;

      if (!vu.pinned || !vv.pinned) {
        const nu = vNorms[u];
        const nv = vNorms[v];
        const dotU = dx * nu[0] + dy * nu[1] + dz * nu[2];
        const dotV = -(dx * nv[0] + dy * nv[1] + dz * nv[2]);
        const curveScale = 0.14;
        const bx = (-dotU * nu[0] - dotV * nv[0]) * curveScale;
        const by = (-dotU * nu[1] - dotV * nv[1]) * curveScale;
        const bz = (-dotU * nu[2] - dotV * nv[2]) * curveScale;
        const bLen = Math.hypot(bx, by, bz);
        const maxB = Math.hypot(dx, dy, dz) * 0.12;
        const s = bLen > maxB && bLen > 1e-6 ? maxB / bLen : 1;
        mx += bx * s;
        my += by * s;
        mz += bz * s;
      }
      const midMidline = vu.midline && vv.midline;
      if (midMidline) mx = 0;

      const id = verts.length;
      verts.push({
        p: [mx, my, mz],
        zone: vu.zone,
        pinned: vu.pinned && vv.pinned,
        midline: midMidline,
      });
      edgeMid.set(k, id);
      return id;
    };

    const nextTris: PNTri[] = [];
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const va = verts[t.a];
      const vb = verts[t.b];
      const vc = verts[t.c];

      const lab = Math.hypot(vb.p[0] - va.p[0], vb.p[1] - va.p[1], vb.p[2] - va.p[2]);
      const lbc = Math.hypot(vc.p[0] - vb.p[0], vc.p[1] - vb.p[1], vc.p[2] - vb.p[2]);
      const lca = Math.hypot(va.p[0] - vc.p[0], va.p[1] - vc.p[1], va.p[2] - vc.p[2]);

      const tAb = (targetBodyEdgeMm(va) + targetBodyEdgeMm(vb)) * 0.5;
      const tBc = (targetBodyEdgeMm(vb) + targetBodyEdgeMm(vc)) * 0.5;
      const tCa = (targetBodyEdgeMm(vc) + targetBodyEdgeMm(va)) * 0.5;

      const bothPinned = va.pinned && vb.pinned;
      const bothPinnedBc = vb.pinned && vc.pinned;
      const bothPinnedCa = vc.pinned && va.pinned;

      const sAb = !bothPinned && lab > tAb * 1.18;
      const sBc = !bothPinnedBc && lbc > tBc * 1.18;
      const sCa = !bothPinnedCa && lca > tCa * 1.18;
      const count = (sAb ? 1 : 0) + (sBc ? 1 : 0) + (sCa ? 1 : 0);

      if (count === 0) {
        nextTris.push(t);
      } else if (count === 3) {
        const mab = getMid(t.a, t.b);
        const mbc = getMid(t.b, t.c);
        const mca = getMid(t.c, t.a);
        nextTris.push(
          { a: t.a, b: mab, c: mca, colorLin: t.colorLin, zone: t.zone },
          { a: mab, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
          { a: mca, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          { a: mab, b: mbc, c: mca, colorLin: t.colorLin, zone: t.zone },
        );
      } else if (count === 2) {
        if (!sAb) {
          const mbc = getMid(t.b, t.c);
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: mca, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mbc, c: mca, colorLin: t.colorLin, zone: t.zone },
          );
        } else if (!sBc) {
          const mab = getMid(t.a, t.b);
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: t.a, b: mab, c: mca, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.c, c: mca, colorLin: t.colorLin, zone: t.zone },
          );
        } else {
          const mab = getMid(t.a, t.b);
          const mbc = getMid(t.b, t.c);
          nextTris.push(
            { a: mab, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mab, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        }
      } else {
        if (sAb) {
          const mab = getMid(t.a, t.b);
          nextTris.push(
            { a: t.a, b: mab, c: t.c, colorLin: t.colorLin, zone: t.zone },
            { a: mab, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        } else if (sBc) {
          const mbc = getMid(t.b, t.c);
          nextTris.push(
            { a: t.a, b: t.b, c: mbc, colorLin: t.colorLin, zone: t.zone },
            { a: t.a, b: mbc, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        } else {
          const mca = getMid(t.c, t.a);
          nextTris.push(
            { a: t.a, b: t.b, c: mca, colorLin: t.colorLin, zone: t.zone },
            { a: mca, b: t.b, c: t.c, colorLin: t.colorLin, zone: t.zone },
          );
        }
      }
    }
    tris = nextTris;

    // Gentle tangential fairing to eliminate facets while preserving bust/glutes/silhouette
    for (let fIter = 0; fIter < 2; fIter++) {
      const nbrSum: Vec3[] = verts.map(() => [0, 0, 0]);
      const nbrCnt = new Int32Array(verts.length);
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const ids = [t.a, t.b, t.c];
        for (let k = 0; k < 3; k++) {
          const u = ids[k];
          const v = ids[(k + 1) % 3];
          nbrSum[u][0] += verts[v].p[0];
          nbrSum[u][1] += verts[v].p[1];
          nbrSum[u][2] += verts[v].p[2];
          nbrCnt[u]++;
          nbrSum[v][0] += verts[u].p[0];
          nbrSum[v][1] += verts[u].p[1];
          nbrSum[v][2] += verts[u].p[2];
          nbrCnt[v]++;
        }
      }
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        if (v.pinned || nbrCnt[i] < 3) continue;
        const ax = nbrSum[i][0] / nbrCnt[i];
        const ay = nbrSum[i][1] / nbrCnt[i];
        const az = nbrSum[i][2] / nbrCnt[i];
        // Preserve sagittal bust/glute silhouettes and frontal contours while smoothing bevels
        const keepFrontSilhouette = Math.abs(v.p[2]) < 18 && v.p[1] > 880 && v.p[1] < 1350;
        const w = keepFrontSilhouette ? 0.14 : 0.24;
        v.p[0] = v.midline ? 0 : lerp(v.p[0], ax, w);
        v.p[1] = lerp(v.p[1], ay, w * 0.72);
        v.p[2] = lerp(v.p[2], az, w);
      }
    }
  }

  const refined: SoraV2RawTri[] = tris.map((t) => ({
    a: [verts[t.a].p[0], verts[t.a].p[1], verts[t.a].p[2]],
    b: [verts[t.b].p[0], verts[t.b].p[1], verts[t.b].p[2]],
    c: [verts[t.c].p[0], verts[t.c].p[1], verts[t.c].p[2]],
    ma: {},
    mb: {},
    mc: {},
    colorLin: t.colorLin,
    zone: t.zone,
  }));

  return [...refined, ...passthrough];
}

// ============================================================================
// 4. TRUE 3D ANATOMICAL BODY (ETAPA 2: TORSO + ARMS + HANDS + LEGS + BARE FEET)
// ============================================================================

/**
 * Helper to connect two closed 16-landmark anatomical contours explicitly
 * (named vertex strips around bilateral anatomical meridians — zero trig loops).
 */
function connectClosed16(
  col: BodyFacetCollector,
  lower16: ReadonlyArray<Vec3>,
  upper16: ReadonlyArray<Vec3>,
  centerMid: Vec3,
  zone: number,
  colorFront: RgbLin,
  colorBack: RgbLin,
) {
  for (let i = 0; i < 16; i++) {
    const iNext = i === 15 ? 0 : i + 1;
    const pA = lower16[i];
    const pB = lower16[iNext];
    const pC = upper16[iNext];
    const pD = upper16[i];
    const qCenter: Vec3 = [
      (pA[0] + pB[0] + pC[0] + pD[0]) * 0.25,
      (pA[1] + pB[1] + pC[1] + pD[1]) * 0.25,
      (pA[2] + pB[2] + pC[2] + pD[2]) * 0.25,
    ];
    const outHint = vSub(qCenter, centerMid);
    const colUse = qCenter[2] >= centerMid[2] ? colorFront : colorBack;
    col.emitQuad(pA, pB, pC, pD, colUse, colUse, zone, outHint, { altDiag: i % 2 === 1 });
  }
}

/**
 * Builds a single anatomical 16-landmark torso perimeter at height `yMm`:
 * Order (index 0..15, clockwise looking down +Y -> front `+Z`, right `+X`, back `-Z`, left `-X`):
 *   0: Front Midline (sternum / cleavage / navel / pubis)
 *   1: Right Inner Bust / Linea Alba
 *   2: Right Bust Apex / Rib / Hip Iliac
 *   3: Right Outer Pectoral / Oblique / Greater Trochanter
 *   4: Right Lateral Flank (`+hw`)
 *   5: Right Posterior-Lateral Rib / Glute Outer
 *   6: Right Scapula / Back Lumbar / Glute Apex
 *   7: Right Paraspinal Ridge
 *   8: Back Midline (spinal furrow / gluteal cleft)
 *   9..15: Exact Left Mirror of 7..1
 */
function evalTorsoContour16(yMm: number): Vec3[] {
  const hw = sampleTorsoHalfW(yMm);
  const prof = samplePanel2Profile90(yMm);

  // Taper upper sternum & C7 spine cleanly into neckWeld16 above Y = 1315 (avoids Panel-2 deltoid overlap puff!)
  const neckBlend = smoothstep(1315, SORA_V3_NECK_WELD_Y_MM, yMm);
  const zF = lerp(prof.zFront, 38.0, neckBlend * 0.85);
  const zB = lerp(prof.zBack, -38.0, neckBlend * 0.85);
  const zMid = (zF + zB) * 0.5;

  // Sculpted twin breasts (`Y = 1175..1345`) with true cleavage hollow at midline!
  const bustVert = gauss(yMm - 1244, 42) * smoothstep(1172, 1205, yMm) * smoothstep(1350, 1295, yMm);
  const sternumDip = 11.0 * bustVert;
  const bustApexBoost = 6.5 * bustVert;
  const underBustCrease = 4.5 * gauss(yMm - 1185, 14);

  // Clavicle collar relief (`Y = 1345..1380`)
  const clavRelief = 3.0 * gauss(yMm - 1364, 12);

  // Posterior spinal furrow (`Y = 980..1360`) & twin gluteal projection (`Y = 875..965`)
  const spineFurrow = 5.5 * smoothstep(1375, 1320, yMm) * smoothstep(945, 1020, yMm);
  const gluteBand = gauss(yMm - 902, 34) * smoothstep(975, 925, yMm);
  const gluteCleft = 10.5 * gluteBand;
  const gluteMoundBoost = 5.0 * gluteBand;

  const frontDepth = Math.max(22, zF - zMid);
  const backDepth = Math.max(20, zMid - zB);

  const p0: Vec3 = [0, yMm, zF - sternumDip - underBustCrease * 0.5];
  const p1: Vec3 = [hw * 0.25, yMm, zMid + frontDepth * 0.94 - sternumDip * 0.15 + clavRelief * 0.7 - underBustCrease * 0.4];
  const p2: Vec3 = [hw * 0.54, yMm, zMid + frontDepth * 0.88 + bustApexBoost + clavRelief * 0.6 - underBustCrease * 0.5];
  const p3: Vec3 = [hw * 0.84, yMm, zMid + frontDepth * 0.56 + bustApexBoost * 0.28];
  const p4: Vec3 = [hw, yMm, zMid + (bustVert * 3.5 - gluteBand * 3.0)];
  const p5: Vec3 = [hw * 0.84, yMm, zMid - backDepth * 0.58];
  const p6: Vec3 = [hw * 0.52, yMm, zMid - backDepth * 0.92 - gluteMoundBoost];
  const p7: Vec3 = [hw * 0.23, yMm, zMid - backDepth * 0.96 - gluteMoundBoost * 0.45];
  const p8: Vec3 = [0, yMm, zB + spineFurrow + gluteCleft];

  return [
    p0,
    p1,
    p2,
    p3,
    p4,
    p5,
    p6,
    p7,
    p8,
    [-p7[0], p7[1], p7[2]],
    [-p6[0], p6[1], p6[2]],
    [-p5[0], p5[1], p5[2]],
    [-p4[0], p4[1], p4[2]],
    [-p3[0], p3[1], p3[2]],
    [-p2[0], p2[1], p2[2]],
    [-p1[0], p1[1], p1[2]],
  ];
}

/**
 * Builds an anatomical 12-landmark leg cross-section at height `yMm` (`100..855 mm`) for side `sgn` (`-1` Left, `+1` Right),
 * calibrated 1:1 to Panel 1 (`SORA_V3_LEG_SPAN_MM`) and Panel 2 (`SORA_V3_PROFILE_90_MM`).
 */
function evalLegContour12(yMm: number, sgn: -1 | 1): Vec3[] {
  const span = sampleLegSpan(yMm);
  const prof = samplePanel2Profile90(yMm);
  const xIn = sgn * span.xIn;
  const xOut = sgn * span.xOut;
  const cx = sgn * span.cx;
  const hw = span.halfW;

  const zF = prof.zFront;
  const zB = prof.zBack;
  const zC = prof.zMid;
  const rF = Math.max(12, zF - zC);
  const rB = Math.max(12, zC - zB);

  const kneeP = gauss(yMm - 492, 22);
  const calfSweep = sgn * 3.2 * gauss(yMm - 345, 55);
  const thighInCurve = sgn * 2.5 * gauss(yMm - 740, 80);

  // Ordered around leg (Front -> Outer -> Back -> Inner) for BOTH sides
  const pts: Vec3[] = [
    [cx + thighInCurve * 0.2, yMm, zF + kneeP * 3.5], // 0: Front crest (quad/patella/shin)
    [cx + sgn * hw * 0.50, yMm, zC + rF * 0.84], // 1: Front-outer vastus
    [cx + sgn * hw * 0.88 + calfSweep * 0.5, yMm, zC + rF * 0.45], // 2: Outer-anterior
    [xOut + calfSweep, yMm, zC], // 3: Outer lateral
    [cx + sgn * hw * 0.86 + calfSweep * 0.5, yMm, zC - rB * 0.48], // 4: Outer-posterior
    [cx + sgn * hw * 0.46, yMm, zC - rB * 0.88], // 5: Back-outer
    [cx, yMm, zB + kneeP * 4.5], // 6: Back midline (hamstring/popliteal/calf/Achilles)
    [cx - sgn * hw * 0.46, yMm, zC - rB * 0.86], // 7: Back-inner
    [cx - sgn * hw * 0.84, yMm, zC - rB * 0.45], // 8: Inner-posterior
    [xIn, yMm, zC], // 9: Inner medial
    [cx - sgn * hw * 0.84, yMm, zC + rF * 0.45], // 10: Inner-anterior
    [cx - sgn * hw * 0.48, yMm, zC + rF * 0.86], // 11: Front-inner
  ];
  return pts;
}

/**
 * Evaluates a sculpted 10-landmark cross-section along the A-pose arm axis (`t01 ∈ [0..1]`)
 * matching Panel 1 (`SORA_V3_ARM_STATIONS_MM`) widths & smooth deltoid/bicep/forearm depth.
 * Indices 0..9 follow the exact orientation of the torso armhole loop:
 *   0: Front-Lower, 1: Armpit-Bottom, 2: Back-Lower, 3: Back-Mid, 4: Back-Upper,
 *   5: Back-Top, 6: Deltoid-Top, 7: Front-Top, 8: Front-Upper, 9: Front-Mid
 */
function evalArmContour10(t01: number, sgn: -1 | 1): { pts: Vec3[]; center: Vec3 } {
  const st = sampleArmStation(t01);
  // Smooth Z trajectory matching torso lateral shoulder plane (+20 mm) into wrist (+7 mm)
  const zAxis = lerp(20.0, 7.0, smoothstep(0.0, 0.80, t01)) - 4.0 * gauss(t01 - 0.50, 0.14);
  const center: Vec3 = [sgn * st.cx, st.cy, zAxis];

  const stPrev = sampleArmStation(Math.max(0, t01 - 0.04));
  const stNext = sampleArmStation(Math.min(1, t01 + 0.04));
  const tang = vNorm([
    sgn * (stNext.cx - stPrev.cx),
    stNext.cy - stPrev.cy,
    -0.35 * (1 - t01),
  ]);
  const fwd: Vec3 = [0, 0, 1];
  const lat = vNorm(vCross(tang, fwd));
  const acrossLat = lat[0] * sgn < 0 ? vScale(lat, -1) : lat;
  const frontDir = vNorm(vCross(acrossLat, tang));
  const fD = frontDir[2] < 0 ? vScale(frontDir, -1) : frontDir;

  const rw = st.halfW;
  const rt = rw * lerp(0.98, 0.78, smoothstep(0.0, 1.0, t01)) + 2.5 * gauss(t01 - 0.64, 0.16);

  // 10 evenly spaced anatomical points matching armhole socket orientation:
  // Downward/Axilla (`-acrossLat`) at idx 1 -> Back (`-fD`) at idx 3 -> Upward/Deltoid (`+acrossLat`) at idx 6 -> Front (`+fD`) at idx 8-9
  const pts: Vec3[] = [
    vAdd(vAdd(center, vScale(fD, rt * 0.60)), vScale(acrossLat, -rw * 0.80)), // 0: Front-axilla
    vAdd(center, vScale(acrossLat, -rw)), // 1: Armpit floor / inner bicep
    vAdd(vAdd(center, vScale(fD, -rt * 0.60)), vScale(acrossLat, -rw * 0.80)), // 2: Back-axilla
    vAdd(vAdd(center, vScale(fD, -rt * 0.94)), vScale(acrossLat, -rw * 0.30)), // 3: Back-lower
    vAdd(vAdd(center, vScale(fD, -rt * 0.92)), vScale(acrossLat, rw * 0.34)), // 4: Back-upper
    vAdd(vAdd(center, vScale(fD, -rt * 0.58)), vScale(acrossLat, rw * 0.80)), // 5: Back-top
    vAdd(center, vScale(acrossLat, rw)), // 6: Outer deltoid apex
    vAdd(vAdd(center, vScale(fD, rt * 0.58)), vScale(acrossLat, rw * 0.80)), // 7: Front-top
    vAdd(vAdd(center, vScale(fD, rt * 0.92)), vScale(acrossLat, rw * 0.34)), // 8: Front-upper
    vAdd(vAdd(center, vScale(fD, rt * 0.94)), vScale(acrossLat, -rw * 0.30)), // 9: Front-mid
  ];

  return { pts, center };
}

function buildSoraV3True3DBody(layout: ProceduralV2BoneLayout): SoraV2RawTri[] {
  const rawCol = createBodyFacetCollector();

  // ==========================================================================
  // A. TORSO (Y = 890..1392 mm) — 16-MERIDIAN SCULPTED ANATOMY + NECK WELD
  // ==========================================================================
  const torsoHeights = [
    890, 922, 960, 1005, 1055, 1105, 1155, 1200, 1245, 1282, 1315, 1348, 1372,
  ];
  const torsoRings: Vec3[][] = torsoHeights.map((y) => evalTorsoContour16(y));
  const neckWeld16 = getSoraV3NeckWeldRing16();
  torsoRings.push(neckWeld16);
  const torsoAllHeights = [...torsoHeights, SORA_V3_NECK_WELD_Y_MM];

  for (let r = 0; r < torsoRings.length - 1; r++) {
    const yMid = (torsoAllHeights[r] + torsoAllHeights[r + 1]) * 0.5;
    const pMid = samplePanel2Profile90(yMid);
    const cMid: Vec3 = [0, yMid, pMid.zMid];
    const lo = torsoRings[r];
    const hi = torsoRings[r + 1];

    // Rows 9->10 (1282->1315) and 10->11 (1315->1348) omit lateral quads i=3,4 (R) & i=11,12 (L)
    // forming exact anatomical 8-vertex armhole sockets aligned to the deltoid height (`1282..1348`)!
    const isArmSocketRow = r === 9 || r === 10;

    for (let i = 0; i < 16; i++) {
      if (isArmSocketRow && (i === 3 || i === 4 || i === 11 || i === 12)) continue;

      const iNext = i === 15 ? 0 : i + 1;
      const pA = lo[i];
      const pB = lo[iNext];
      const pC = hi[iNext];
      const pD = hi[i];
      const qCenter: Vec3 = [
        (pA[0] + pB[0] + pC[0] + pD[0]) * 0.25,
        (pA[1] + pB[1] + pC[1] + pD[1]) * 0.25,
        (pA[2] + pB[2] + pC[2] + pD[2]) * 0.25,
      ];
      const outHint = vSub(qCenter, cMid);
      rawCol.emitQuad(pA, pB, pC, pD, SKIN_BASE, SKIN_BASE, 0, outHint, { altDiag: i % 2 === 1 });
    }
  }

  // ==========================================================================
  // B. AIRTIGHT 3D PELVIC PERINEUM BRIDGE + ZERO-T-JUNCTION HIP SOCKETS
  // ==========================================================================
  const pelvisRing = torsoRings[0]; // Y = 890
  const crouchZMid = (pelvisRing[0][2] + pelvisRing[8][2]) * 0.5;
  const crotchFront: Vec3 = [0, 862, pelvisRing[0][2] - 10.0];
  const crotchMid: Vec3 = [0, 848, crouchZMid + 4.0];
  const crotchBack: Vec3 = [0, 860, pelvisRing[8][2] + 12.0];

  rawCol.emitTri(pelvisRing[0], pelvisRing[1], crotchFront, SKIN_BASE, 0, [0.2, -0.2, 1]);
  rawCol.emitTri(pelvisRing[0], crotchFront, pelvisRing[15], SKIN_BASE, 0, [-0.2, -0.2, 1]);
  rawCol.emitTri(pelvisRing[8], crotchBack, pelvisRing[7], SKIN_BASE, 0, [0.2, -0.2, -1]);
  rawCol.emitTri(pelvisRing[8], pelvisRing[9], crotchBack, SKIN_BASE, 0, [-0.2, -0.2, -1]);

  for (const sgn of [1, -1] as const) {
    const legTop = evalLegContour12(855, sgn); // 0..11: Front -> Outer -> Back -> Inner
    const legMid = sampleLegSpan(855);
    const hipC: Vec3 = [sgn * legMid.cx, 872, crouchZMid];

    // Exact 10 shared torso/perineum perimeter vertices (zero invented midpoints = zero T-junctions!)
    const pLoop10: ReadonlyArray<Vec3> =
      sgn > 0
        ? [
            pelvisRing[1], // 0: Front-inner
            pelvisRing[2], // 1: Front-outer
            pelvisRing[3], // 2: Outer-anterior
            pelvisRing[4], // 3: Outer-lateral
            pelvisRing[5], // 4: Outer-posterior
            pelvisRing[6], // 5: Back-glute apex
            pelvisRing[7], // 6: Back-inner
            crotchBack, // 7: Gluteal cleft bottom
            crotchMid, // 8: Perineum medial
            crotchFront, // 9: Pubis medial
          ]
        : [
            pelvisRing[15], // 0: Front-inner L
            pelvisRing[14], // 1: Front-outer L
            pelvisRing[13], // 2: Outer-anterior L
            pelvisRing[12], // 3: Outer-lateral L
            pelvisRing[11], // 4: Outer-posterior L
            pelvisRing[10], // 5: Back-glute apex L
            pelvisRing[9], // 6: Back-inner L
            crotchBack, // 7: Gluteal cleft bottom
            crotchMid, // 8: Perineum medial
            crotchFront, // 9: Pubis medial
          ];

    const emitHipQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, alt: boolean) => {
      const qC: Vec3 = [
        (a[0] + b[0] + c[0] + d[0]) * 0.25,
        (a[1] + b[1] + c[1] + d[1]) * 0.25,
        (a[2] + b[2] + c[2] + d[2]) * 0.25,
      ];
      rawCol.emitQuad(a, b, c, d, SKIN_BASE, SKIN_BASE, 0, vSub(qC, hipC), { altDiag: alt });
    };
    const emitHipTri = (a: Vec3, b: Vec3, c: Vec3) => {
      const tC: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      rawCol.emitTri(a, b, c, SKIN_BASE, 0, vSub(tC, hipC));
    };

    // Bridge all 12 leg edges cleanly to all 10 pelvis edges with ZERO T-junctions
    emitHipQuad(legTop[0], legTop[1], pLoop10[1], pLoop10[0], false);
    emitHipQuad(legTop[1], legTop[2], pLoop10[2], pLoop10[1], true);
    emitHipQuad(legTop[2], legTop[3], pLoop10[3], pLoop10[2], false);
    emitHipTri(legTop[3], legTop[4], pLoop10[3]); // 2-to-1 outer trochanter fan
    emitHipQuad(legTop[4], legTop[5], pLoop10[4], pLoop10[3], true);
    emitHipQuad(legTop[5], legTop[6], pLoop10[5], pLoop10[4], false);
    emitHipQuad(legTop[6], legTop[7], pLoop10[6], pLoop10[5], true);
    emitHipQuad(legTop[7], legTop[8], pLoop10[7], pLoop10[6], false);
    emitHipQuad(legTop[8], legTop[9], pLoop10[8], pLoop10[7], true);
    emitHipQuad(legTop[9], legTop[10], pLoop10[9], pLoop10[8], false);
    emitHipTri(legTop[10], legTop[11], pLoop10[9]); // 2-to-1 inner pubic crease fan
    emitHipQuad(legTop[11], legTop[0], pLoop10[0], pLoop10[9], true);
  }

  // ==========================================================================
  // C. AIRTIGHT 8->10 ARMHOLE SOCKETS (`Y = 1282..1348`) WELDED TO ARMS + HANDS
  // ==========================================================================
  // Exact 8-vertex boundary of the 2x2 omitted lateral torso quads (`r = 9..10`, `Y = 1282..1348`):
  //   r9[3] -> r9[4] -> r9[5] -> r10[5] -> r11[5] -> r11[4] -> r11[3] -> r10[3]
  const r9 = torsoRings[9]; // Y = 1282 (axilla floor)
  const r10 = torsoRings[10]; // Y = 1315 (mid socket)
  const r11 = torsoRings[11]; // Y = 1348 (acromion)
  // Start arm shaft cleanly outside torso socket (`t = 0.11`, `inner ≈ X 136`, `outer ≈ X 184`) for zero backward fold!
  const armTStops = [0.11, 0.19, 0.28, 0.38, 0.47, 0.56, 0.65, 0.74, 0.83, 0.92, 1.0];

  for (const sgn of [1, -1] as const) {
    const sock8: ReadonlyArray<Vec3> =
      sgn > 0
        ? [r9[3], r9[4], r9[5], r10[5], r11[5], r11[4], r11[3], r10[3]]
        : [r9[13], r9[12], r9[11], r10[11], r11[11], r11[12], r11[13], r10[13]];

    const axCenter: Vec3 = [sgn * 138, 1312, 19];
    const arm0 = evalArmContour10(armTStops[0], sgn).pts;
    // Monotonic sculpted humeral/deltoid cap ring sitting cleanly between torso socket (`X ≈ 124`) and arm0 (`X ≈ 160`)
    const armCap: ReadonlyArray<Vec3> = [
      lerpVec3(sock8[0], arm0[0], 0.52), // 0: Front-axilla
      [sgn * 133, 1281, 18], // 1: Smooth axilla floor (monotonically between r9[4] 129 and arm0[1] 136)
      lerpVec3(sock8[2], arm0[2], 0.52), // 2: Back-axilla
      lerpVec3(sock8[2], arm0[3], 0.50), // 3: Back-lower
      lerpVec3(sock8[3], arm0[4], 0.50), // 4: Back-upper
      lerpVec3(sock8[4], arm0[5], 0.50), // 5: Back-top
      [sgn * 156, 1334, 19], // 6: Rounded deltoid acromion crest (121.5 -> 156 -> 185)
      lerpVec3(sock8[6], arm0[7], 0.50), // 7: Front-top
      lerpVec3(sock8[7], arm0[8], 0.50), // 8: Front-upper
      lerpVec3(sock8[7], arm0[9], 0.48), // 9: Anterior pectoral-deltoid blend
    ];
    const emitAxQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, alt: boolean) => {
      const qC: Vec3 = [
        (a[0] + b[0] + c[0] + d[0]) * 0.25,
        (a[1] + b[1] + c[1] + d[1]) * 0.25,
        (a[2] + b[2] + c[2] + d[2]) * 0.25,
      ];
      rawCol.emitQuad(a, b, c, d, SKIN_BASE, SKIN_BASE, 2, vSub(qC, axCenter), { altDiag: alt });
    };
    const emitAxTri = (a: Vec3, b: Vec3, c: Vec3) => {
      const tC: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      rawCol.emitTri(a, b, c, SKIN_BASE, 2, vSub(tC, axCenter));
    };

    // Bridge 8 torso socket edges -> 10 deltoid cap edges -> 10 arm0 edges (ZERO T-junctions)
    emitAxQuad(sock8[0], sock8[1], armCap[1], armCap[0], false);
    emitAxQuad(sock8[1], sock8[2], armCap[2], armCap[1], true);
    emitAxTri(sock8[2], armCap[3], armCap[2]);
    emitAxQuad(sock8[2], sock8[3], armCap[4], armCap[3], false);
    emitAxQuad(sock8[3], sock8[4], armCap[5], armCap[4], true);
    emitAxQuad(sock8[4], sock8[5], armCap[6], armCap[5], false);
    emitAxQuad(sock8[5], sock8[6], armCap[7], armCap[6], true);
    emitAxQuad(sock8[6], sock8[7], armCap[8], armCap[7], false);
    emitAxTri(sock8[7], armCap[9], armCap[8]);
    emitAxQuad(sock8[7], sock8[0], armCap[0], armCap[9], true);

    for (let k = 0; k < 10; k++) {
      const kN = k === 9 ? 0 : k + 1;
      emitAxQuad(armCap[k], armCap[kN], arm0[kN], arm0[k], k % 2 === 1);
    }

    const armSections = armTStops.map((t) => evalArmContour10(t, sgn));
    for (let s = 0; s < armSections.length - 1; s++) {
      const sA = armSections[s];
      const sB = armSections[s + 1];
      const cMid = lerpVec3(sA.center, sB.center, 0.5);
      for (let k = 0; k < 10; k++) {
        const kN = k === 9 ? 0 : k + 1;
        const pA = sA.pts[k];
        const pB = sA.pts[kN];
        const pC = sB.pts[kN];
        const pD = sB.pts[k];
        const qC: Vec3 = [
          (pA[0] + pB[0] + pC[0] + pD[0]) * 0.25,
          (pA[1] + pB[1] + pC[1] + pD[1]) * 0.25,
          (pA[2] + pB[2] + pC[2] + pD[2]) * 0.25,
        ];
        rawCol.emitQuad(pA, pB, pC, pD, SKIN_BASE, SKIN_BASE, 2, vSub(qC, cMid), { altDiag: k % 2 === 1 });
      }
    }
  }

  // ==========================================================================
  // D. LEGS (Y = 855 -> 100 mm) WELDED TO BARE FEET AT ANKLE
  // ==========================================================================
  const legHeights = [855, 810, 755, 695, 635, 575, 528, 490, 450, 400, 345, 285, 220, 160, 100];
  for (const sgn of [1, -1] as const) {
    const legSections = legHeights.map((y) => evalLegContour12(y, sgn));
    for (let s = 0; s < legSections.length - 1; s++) {
      const yMid = (legHeights[s] + legHeights[s + 1]) * 0.5;
      const spanM = sampleLegSpan(yMid);
      const profM = samplePanel2Profile90(yMid);
      const cMid: Vec3 = [sgn * spanM.cx, yMid, profM.zMid];
      const secA = legSections[s];
      const secB = legSections[s + 1];
      for (let k = 0; k < 12; k++) {
        const kN = k === 11 ? 0 : k + 1;
        const pA = secA[k];
        const pB = secA[kN];
        const pC = secB[kN];
        const pD = secB[k];
        const qC: Vec3 = [
          (pA[0] + pB[0] + pC[0] + pD[0]) * 0.25,
          (pA[1] + pB[1] + pC[1] + pD[1]) * 0.25,
          (pA[2] + pB[2] + pC[2] + pD[2]) * 0.25,
        ];
        rawCol.emitQuad(pA, pB, pC, pD, SKIN_BASE, SKIN_BASE, 3, vSub(qC, cMid), { altDiag: k % 2 === 1 });
      }
    }
  }

  // ==========================================================================
  // E. PN-HERMITE SMOOTH SUBDIVISION + WELDED 10-FINGER HANDS & 10-TOE FEET
  // ==========================================================================
  const smoothBodyTris = refineBodyShellPN(rawCol.tris, 2);
  const handTris = buildSculptedHandsWelded(layout);
  const footTris = buildGroundedBareFeetWelded(layout);

  return [...smoothBodyTris, ...handTris, ...footTris];
}

// ============================================================================
// 5. WELDED SCULPTED 10-FINGER HANDS & GROUNDED 10-TOE BARE FEET
// ============================================================================

function emitSculptedDigit(
  out: SoraV2RawTri[],
  ptsMm: ReadonlyArray<Vec3>,
  radiiMm: ReadonlyArray<[number, number]>,
  dorsalHint: Vec3,
  skinCol: RgbLin,
  nailCol: RgbLin,
  isToe: boolean,
) {
  const loops: Vec3[][] = [];
  const dH = vNorm(dorsalHint);
  for (let i = 0; i < ptsMm.length; i++) {
    const prev = ptsMm[Math.max(0, i - 1)];
    const next = ptsMm[Math.min(ptsMm.length - 1, i + 1)];
    const tang = vNorm(vSub(next, prev));
    let side = vCross(tang, dH);
    if (Math.hypot(side[0], side[1], side[2]) < 1e-4) side = vCross(tang, [0, 1, 0]);
    side = vNorm(side);
    const up = vNorm(vCross(side, tang));
    const [rw, rt] = radiiMm[i];
    const c = ptsMm[i];
    const verts8: Vec3[] = [
      vAdd(c, vScale(up, rt)),
      vAdd(vAdd(c, vScale(up, rt * 0.68)), vScale(side, rw * 0.78)),
      vAdd(c, vScale(side, rw)),
      vAdd(vAdd(c, vScale(up, -rt * 0.72)), vScale(side, rw * 0.74)),
      vAdd(c, vScale(up, -rt * (isToe ? 0.85 : 0.96))),
      vAdd(vAdd(c, vScale(up, -rt * 0.72)), vScale(side, -rw * 0.74)),
      vAdd(c, vScale(side, -rw)),
      vAdd(vAdd(c, vScale(up, rt * 0.68)), vScale(side, -rw * 0.78)),
    ];
    if (isToe) {
      for (let k = 0; k < verts8.length; k++) if (verts8[k][1] < 0) verts8[k][1] = 0;
    }
    loops.push(verts8);
  }
  for (let s = 0; s < loops.length - 1; s++) {
    const aL = loops[s];
    const bL = loops[s + 1];
    const cMid = vScale(vAdd(ptsMm[s], ptsMm[s + 1]), 0.5);
    for (let k = 0; k < 8; k++) {
      const kN = k === 7 ? 0 : k + 1;
      const isNail = s === loops.length - 2 && (k === 0 || k === 7);
      const col = isNail ? nailCol : skinCol;
      const meta: SoraV2VertexRigMeta = isNail ? { preserveCrispColor: true } : {};
      const qMid = vScale(vAdd(vAdd(aL[k], bL[k]), vAdd(aL[kN], bL[kN])), 0.25);
      const outHint = vSub(qMid, cMid);
      const n = triNormal(aL[k], bL[k], bL[kN]);
      if (n[0] * outHint[0] + n[1] * outHint[1] + n[2] * outHint[2] < 0) {
        out.push(
          { a: aL[k], b: bL[kN], c: bL[k], ma: meta, mb: meta, mc: meta, colorLin: col, zone: 0, noRemesh: true },
          { a: aL[k], b: aL[kN], c: bL[kN], ma: meta, mb: meta, mc: meta, colorLin: col, zone: 0, noRemesh: true },
        );
      } else {
        out.push(
          { a: aL[k], b: bL[k], c: bL[kN], ma: meta, mb: meta, mc: meta, colorLin: col, zone: 0, noRemesh: true },
          { a: aL[k], b: bL[kN], c: aL[kN], ma: meta, mb: meta, mc: meta, colorLin: col, zone: 0, noRemesh: true },
        );
      }
    }
  }
  const lastSec = loops[loops.length - 1];
  const tipCenter = ptsMm[ptsMm.length - 1];
  const tipDir = vNorm(vSub(tipCenter, ptsMm[ptsMm.length - 2]));
  const tipApex = vAdd(tipCenter, vScale(tipDir, radiiMm[radiiMm.length - 1][1] * 0.9));
  if (isToe && tipApex[1] < 1.5) tipApex[1] = 1.5;
  for (let k = 0; k < 8; k++) {
    const kN = k === 7 ? 0 : k + 1;
    const n = triNormal(lastSec[k], tipApex, lastSec[kN]);
    if (n[0] * tipDir[0] + n[1] * tipDir[1] + n[2] * tipDir[2] < 0) {
      out.push({ a: lastSec[k], b: lastSec[kN], c: tipApex, ma: {}, mb: {}, mc: {}, colorLin: skinCol, zone: 0, noRemesh: true });
    } else {
      out.push({ a: lastSec[k], b: tipApex, c: lastSec[kN], ma: {}, mb: {}, mc: {}, colorLin: skinCol, zone: 0, noRemesh: true });
    }
  }
}

function buildSculptedHandsWelded(layout: ProceduralV2BoneLayout): SoraV2RawTri[] {
  const out: SoraV2RawTri[] = [];
  const toMm = (p: [number, number, number]): Vec3 => [p[0] * 1000, p[1] * 1000, p[2] * 1000];

  for (const sgn of [-1, 1] as const) {
    // Weld 10-vertex forearm wrist end cleanly to 10-vertex palm!
    const wristEnd = evalArmContour10(1.0, sgn);
    const hand = toMm(sgn < 0 ? layout.wristL : layout.wristR);
    const fingers = sgn < 0 ? layout.fingersL : layout.fingersR;
    const idxMcp = toMm(fingers[1].mcp);
    const midMcp = toMm(fingers[2].mcp);
    const pnkMcp = toMm(fingers[4].mcp);
    const thbMcp = toMm(fingers[0].mcp);

    const axisDir = vNorm(vSub(midMcp, hand));
    const palmBase = vAdd(hand, vScale(axisDir, 22.0));
    const palmMid = vAdd(hand, vScale(axisDir, 56.0));
    const palmKnuckle = vAdd(hand, vScale(axisDir, 86.0));
    const acrossRaw = vNorm(vSub(pnkMcp, idxMcp));
    const across = acrossRaw[0] * sgn < 0 ? vScale(acrossRaw, -1) : acrossRaw;
    const frontPalm: Vec3 = [0, 0, 1];

    // 10-vertex palm cross-section aligned 1:1 with `evalArmContour10` indices 0..9!
    const mkLoop10 = (c: Vec3, halfW: number, halfT: number): Vec3[] => [
      vAdd(vAdd(c, vScale(frontPalm, halfT * 0.58)), vScale(across, -halfW * 0.82)), // 0: Front-inner
      vAdd(c, vScale(across, -halfW)), // 1: Inner (thumb side)
      vAdd(vAdd(c, vScale(frontPalm, -halfT * 0.58)), vScale(across, -halfW * 0.82)), // 2: Back-inner
      vAdd(vAdd(c, vScale(frontPalm, -halfT * 0.94)), vScale(across, -halfW * 0.30)), // 3: Back-thumb
      vAdd(vAdd(c, vScale(frontPalm, -halfT * 0.92)), vScale(across, halfW * 0.34)), // 4: Back-pinky
      vAdd(vAdd(c, vScale(frontPalm, -halfT * 0.56)), vScale(across, halfW * 0.82)), // 5: Back-outer
      vAdd(c, vScale(across, halfW)), // 6: Outer (pinky side)
      vAdd(vAdd(c, vScale(frontPalm, halfT * 0.56)), vScale(across, halfW * 0.82)), // 7: Front-outer
      vAdd(vAdd(c, vScale(frontPalm, halfT * 0.92)), vScale(across, halfW * 0.34)), // 8: Front-pinky
      vAdd(vAdd(c, vScale(frontPalm, halfT * 0.94)), vScale(across, -halfW * 0.30)), // 9: Front-thumb
    ];

    const palmSections: Vec3[][] = [
      wristEnd.pts,
      mkLoop10(palmBase, 24.5, 13.5),
      mkLoop10(palmMid, 33.5, 12.8),
      mkLoop10(palmKnuckle, 31.5, 10.2),
    ];
    const centers = [wristEnd.center, palmBase, palmMid, palmKnuckle];

    for (let s = 0; s < palmSections.length - 1; s++) {
      const aL = palmSections[s];
      const bL = palmSections[s + 1];
      const cA = lerpVec3(centers[s], centers[s + 1], 0.5);
      for (let k = 0; k < 10; k++) {
        const kN = k === 9 ? 0 : k + 1;
        const qMid = vScale(vAdd(aL[k], bL[kN]), 0.5);
        const oh = vSub(qMid, cA);
        const n = triNormal(aL[k], bL[k], bL[kN]);
        if (n[0] * oh[0] + n[1] * oh[1] + n[2] * oh[2] < 0) {
          out.push(
            { a: aL[k], b: bL[kN], c: bL[k], ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true },
            { a: aL[k], b: aL[kN], c: bL[kN], ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true },
          );
        } else {
          out.push(
            { a: aL[k], b: bL[k], c: bL[kN], ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true },
            { a: aL[k], b: bL[kN], c: aL[kN], ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true },
          );
        }
      }
    }

    const knuckleCap = vAdd(palmKnuckle, vScale(axisDir, 9.5));
    for (let k = 0; k < 10; k++) {
      const kN = k === 9 ? 0 : k + 1;
      const n = triNormal(palmSections[3][k], knuckleCap, palmSections[3][kN]);
      if (n[0] * axisDir[0] + n[1] * axisDir[1] + n[2] * axisDir[2] < 0) {
        out.push({ a: palmSections[3][k], b: palmSections[3][kN], c: knuckleCap, ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true });
      } else {
        out.push({ a: palmSections[3][k], b: knuckleCap, c: palmSections[3][kN], ma: {}, mb: {}, mc: {}, colorLin: SKIN_BASE, zone: 0, noRemesh: true });
      }
    }

    // Thumb embedded smoothly into palmBase -> MCP -> PIP -> TIP
    const thbPip = toMm(fingers[0].pip);
    const thbTip = toMm(fingers[0].tip);
    emitSculptedDigit(
      out,
      [lerpVec3(palmBase, thbMcp, 0.2), thbMcp, thbPip, thbTip],
      [[13.0, 10.8], [10.4, 8.8], [8.5, 7.3], [7.0, 6.0]],
      [0, 0, -1],
      SKIN_BASE,
      NAIL_PINK,
      false,
    );

    // 4 Fingers anchored smoothly INSIDE palmKnuckle (`embedRoot`) so there is ZERO floating gap!
    const fingerRadii: ReadonlyArray<ReadonlyArray<[number, number]>> = [
      [[8.5, 7.5], [7.6, 6.6], [6.6, 5.6], [5.4, 4.5]],
      [[7.5, 6.6], [6.6, 5.8], [5.8, 4.9], [4.7, 3.9]],
      [[7.7, 6.8], [6.8, 6.0], [6.0, 5.1], [4.9, 4.0]],
      [[7.2, 6.4], [6.3, 5.5], [5.5, 4.7], [4.5, 3.7]],
      [[6.2, 5.5], [5.4, 4.7], [4.6, 4.0], [3.8, 3.2]],
    ];
    for (let fi = 1; fi < fingers.length; fi++) {
      const f = fingers[fi];
      const mcp = toMm(f.mcp);
      const embedRoot = lerpVec3(palmMid, mcp, 0.72); // starts 12 mm inside palm knuckle!
      emitSculptedDigit(
        out,
        [embedRoot, mcp, toMm(f.pip), toMm(f.dip), toMm(f.tip)],
        [fingerRadii[fi][0], fingerRadii[fi][0], fingerRadii[fi][1], fingerRadii[fi][2], fingerRadii[fi][3]],
        [0, 0, -1],
        SKIN_BASE,
        NAIL_PINK,
        false,
      );
    }
  }
  return out;
}

function buildGroundedBareFeetWelded(layout: ProceduralV2BoneLayout): SoraV2RawTri[] {
  const out: SoraV2RawTri[] = [];
  const emitOriented = (a: Vec3, b: Vec3, c: Vec3, hint: Vec3, col: RgbLin) => {
    const n = triNormal(a, b, c);
    out.push(
      n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0
        ? { a, b: c, c: b, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0, noRemesh: true }
        : { a, b, c, ma: {}, mb: {}, mc: {}, colorLin: col, zone: 0, noRemesh: true },
    );
  };

  for (const sgn of [-1, 1] as const) {
    const ankle12 = evalLegContour12(100, sgn);
    const ankleMid = sampleLegSpan(100);
    const cx = sgn * ankleMid.cx;
    const pAnkle = samplePanel2Profile90(100);
    const zMinA = pAnkle.zBack;
    const zMaxA = pAnkle.zFront;
    const pSole25 = samplePanel2Profile90(25);
    const pSole50 = samplePanel2Profile90(50);
    const pSole75 = samplePanel2Profile90(75);
    const zHeelMax = clamp(pSole25.zBack, -70, -56);
    const zToeBase = clamp(pSole25.zFront - 42, 76, 106);

    // Rounded 10-point cross-sections from Achilles/heel pad -> ankle -> instep -> forefoot
    const footStations: ReadonlyArray<{ z: number; yTop: number; ySoleIn: number; ySoleOut: number; xIn: number; xOut: number }> = [
      { z: zHeelMax + 8.0, yTop: 14, ySoleIn: 4.5, ySoleOut: 4.5, xIn: cx - sgn * 12, xOut: cx + sgn * 13 },
      { z: zHeelMax + 3.0, yTop: 24, ySoleIn: 1.0, ySoleOut: 1.0, xIn: cx - sgn * 20, xOut: cx + sgn * 21 },
      { z: zHeelMax, yTop: 38, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 25, xOut: cx + sgn * 26 },
      { z: pSole50.zBack, yTop: 58, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 27, xOut: cx + sgn * 28 },
      { z: pSole75.zBack, yTop: 80, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 29, xOut: cx + sgn * 30 },
      { z: zMinA, yTop: 100, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 30, xOut: cx + sgn * 31 },
      { z: pAnkle.zMid, yTop: 100, ySoleIn: 3.5, ySoleOut: 0.0, xIn: cx - sgn * 31, xOut: cx + sgn * 33 },
      { z: zMaxA, yTop: 66, ySoleIn: 6.0, ySoleOut: 0.5, xIn: cx - sgn * 29, xOut: cx + sgn * 33 },
      { z: lerp(zMaxA, zToeBase, 0.55), yTop: 36, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 31, xOut: cx + sgn * 36 },
      { z: zToeBase, yTop: 24, ySoleIn: 0.0, ySoleOut: 0.0, xIn: cx - sgn * 32, xOut: cx + sgn * 37 },
    ];

    const loops: Vec3[][] = footStations.map((st) => {
      const xm = (st.xIn + st.xOut) * 0.5;
      const hw = Math.abs(st.xOut - st.xIn) * 0.5;
      const yMidOut = (st.ySoleOut + st.yTop) * 0.5;
      const yMidIn = (st.ySoleIn + st.yTop) * 0.5;
      return [
        [xm, st.yTop, st.z], // 0: Top dorsal ridge
        [xm + sgn * hw * 0.62, lerp(st.ySoleOut, st.yTop, 0.84), st.z], // 1: Top-outer shoulder
        [st.xOut, yMidOut, st.z], // 2: Outer lateral wall
        [xm + sgn * hw * 0.86, lerp(st.ySoleOut, st.yTop, 0.16), st.z], // 3: Sole-outer bevel
        [xm + sgn * hw * 0.45, st.ySoleOut, st.z], // 4: Sole-outer contact
        [xm, (st.ySoleIn + st.ySoleOut) * 0.5, st.z], // 5: Sole mid
        [xm - sgn * hw * 0.45, st.ySoleIn, st.z], // 6: Sole-inner contact
        [xm - sgn * hw * 0.86, lerp(st.ySoleIn, st.yTop, 0.16), st.z], // 7: Sole-inner bevel
        [st.xIn, yMidIn, st.z], // 8: Inner lateral wall
        [xm - sgn * hw * 0.62, lerp(st.ySoleIn, st.yTop, 0.84), st.z], // 9: Top-inner shoulder
      ];
    });

    const hints: Vec3[] = [
      [sgn * 0.35, 0.94, 0],
      [sgn * 0.78, 0.62, 0],
      [sgn * 0.96, -0.25, 0],
      [sgn * 0.65, -0.76, 0],
      [sgn * 0.25, -0.97, 0],
      [-sgn * 0.25, -0.97, 0],
      [-sgn * 0.65, -0.76, 0],
      [-sgn * 0.96, -0.25, 0],
      [-sgn * 0.78, 0.62, 0],
      [-sgn * 0.35, 0.94, 0],
    ];
    for (let s = 0; s < loops.length - 1; s++) {
      for (let k = 0; k < 10; k++) {
        const kN = k === 9 ? 0 : k + 1;
        emitOriented(loops[s][k], loops[s + 1][k], loops[s + 1][kN], hints[k], SKIN_BASE);
        emitOriented(loops[s][k], loops[s + 1][kN], loops[s][kN], hints[k], SKIN_BASE);
      }
    }

    // Bridge leg bottom (`Y = 100`, `ankle12[0..11]`) cleanly onto rounded foot deck perimeter!
    const fDeck: ReadonlyArray<Vec3> = [
      loops[7][0], // 0: Front instep (zMaxA)
      loops[7][1], // 1: Front-outer instep
      loops[6][1], // 2: Outer malleolus top
      loops[5][1], // 3: Outer heel-ankle shoulder
      lerpVec3(loops[5][1], loops[5][0], 0.5), // 4: Back-outer Achilles
      loops[5][0], // 5: Achilles back (zMinA, y=100)
      lerpVec3(loops[5][9], loops[5][0], 0.5), // 6: Back-inner Achilles
      loops[5][9], // 7: Inner heel-ankle shoulder
      loops[6][9], // 8: Inner malleolus top
      loops[7][9], // 9: Front-inner instep
    ];
    const ankC: Vec3 = [cx, 88, pAnkle.zMid];
    const emitAnkQ = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
      const qC: Vec3 = [(a[0] + b[0] + c[0] + d[0]) * 0.25, (a[1] + b[1] + c[1] + d[1]) * 0.25, (a[2] + b[2] + c[2] + d[2]) * 0.25];
      const h = vSub(qC, ankC);
      emitOriented(a, b, c, h, SKIN_BASE);
      emitOriented(a, c, d, h, SKIN_BASE);
    };
    const emitAnkT = (a: Vec3, b: Vec3, c: Vec3) => {
      const tC: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      emitOriented(a, b, c, vSub(tC, ankC), SKIN_BASE);
    };
    emitAnkQ(ankle12[0], ankle12[1], fDeck[1], fDeck[0]);
    emitAnkQ(ankle12[1], ankle12[2], fDeck[2], fDeck[1]);
    emitAnkQ(ankle12[2], ankle12[3], fDeck[3], fDeck[2]);
    emitAnkQ(ankle12[3], ankle12[4], fDeck[4], fDeck[3]);
    emitAnkT(ankle12[4], ankle12[5], fDeck[4]);
    emitAnkQ(ankle12[5], ankle12[6], fDeck[5], fDeck[4]);
    emitAnkQ(ankle12[6], ankle12[7], fDeck[6], fDeck[5]);
    emitAnkT(ankle12[7], ankle12[8], fDeck[6]);
    emitAnkQ(ankle12[8], ankle12[9], fDeck[7], fDeck[6]);
    emitAnkQ(ankle12[9], ankle12[10], fDeck[8], fDeck[7]);
    emitAnkQ(ankle12[10], ankle12[11], fDeck[9], fDeck[8]);
    emitAnkQ(ankle12[11], ankle12[0], fDeck[0], fDeck[9]);

    const heelC: Vec3 = [cx, 10, zHeelMax + 10];
    const toeC: Vec3 = [cx, 12, zToeBase + 6];
    for (let k = 0; k < 10; k++) {
      const kN = k === 9 ? 0 : k + 1;
      emitOriented(loops[0][k], loops[0][kN], heelC, [0, 0, -1], SKIN_BASE);
      emitOriented(loops[loops.length - 1][k], toeC, loops[loops.length - 1][kN], [0, 0, 1], SKIN_BASE);
    }

    const toeSpecs: ReadonlyArray<{ xOff: number; len: number; rw: number; rt: number; zOff: number }> = [
      { xOff: -21.0, len: 32, rw: 8.6, rt: 7.4, zOff: -4 },
      { xOff: -7.0, len: 30, rw: 6.4, rt: 6.0, zOff: -2 },
      { xOff: 6.0, len: 25, rw: 5.9, rt: 5.6, zOff: -4 },
      { xOff: 18.0, len: 21, rw: 5.4, rt: 5.2, zOff: -8 },
      { xOff: 28.5, len: 16, rw: 4.8, rt: 4.6, zOff: -14 },
    ];
    for (let ti = 0; ti < toeSpecs.length; ti++) {
      const ts = toeSpecs[ti];
      const tx = cx + sgn * ts.xOff;
      const yMid = ts.rt * 0.95;
      const zs = zToeBase + ts.zOff;
      emitSculptedDigit(
        out,
        [
          [tx, yMid + 1.0, zs],
          [tx + sgn * (ti * 0.5), yMid, zs + ts.len * 0.52],
          [tx + sgn * (ti * 0.9), yMid - 0.8, zs + ts.len],
        ],
        [[ts.rw, ts.rt], [ts.rw * 0.92, ts.rt * 0.88], [ts.rw * 0.8, ts.rt * 0.72]],
        [0, 1, 0],
        SKIN_BASE,
        NAIL_PINK,
        true,
      );
    }
    void layout;
  }
  return out;
}

// ============================================================================
// 5B. ETAPA 3: PROFILE-MATCHED TRUE 3D HEAD WELDED TO NECK (`Y = 1392 mm`)
// ============================================================================

function buildSoraV3ProfileMatchedHead(): SoraV2RawTri[] {
  const { headTris } = buildSoraV2True3DHead();
  const v2Neck = getSoraV2NeckWeldRing16();
  const v3Neck = getSoraV3NeckWeldRing16();

  const snapNeckExact = (p: Vec3): Vec3 | null => {
    if (Math.abs(p[1] - SORA_V3_NECK_WELD_Y_MM) > 1.2) return null;
    let bestI = 0;
    let bestD = 1e9;
    for (let i = 0; i < v2Neck.length; i++) {
      const dx = p[0] - v2Neck[i][0];
      const dz = p[2] - v2Neck[i][2];
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    if (bestD < 4.0) {
      return [v3Neck[bestI][0], v3Neck[bestI][1], v3Neck[bestI][2]];
    }
    return null;
  };

  // Analytic smooth Panel 1 + Panel 2 head transform (zero piecewise table cliffs -> zero bumps/wrinkles)
  const warpPt = (p: Vec3, zone: number): Vec3 => {
    const snapped = snapNeckExact(p);
    if (snapped) return snapped;

    const x = p[0];
    const y = p[1];
    const z = p[2];

    // Smooth vertical landmark alignment matching Sora datasheet (`chin 1450, mouth 1488, nose 1525, eye 1551, crown 1706`)
    const yShift =
      4.0 * gauss(y - 1483, 22) +
      9.0 * gauss(y - 1514, 22) +
      4.0 * gauss(y - 1546, 24) -
      14.0 * smoothstep(1585, 1720, y);
    let yP = clamp(
      y + yShift * smoothstep(1442, 1468, y),
      SORA_V3_NECK_WELD_Y_MM,
      1706,
    );

    // Tall calm anime eyes matching Panel 1 aspect
    if (zone === 1 && y > 1525 && y < 1575) {
      yP = 1550.5 + (yP - 1550.5) * 1.10;
    }

    // Smooth Panel 1 cranium/forehead roundness (`~101 mm` at temples/forehead, `1.04x` across eyes/nose)
    const domeWidthBoost = 1.0 + 0.25 * smoothstep(1475, 1605, yP) * smoothstep(1712, 1645, yP);
    const outerXScale = lerp(1.06, domeWidthBoost, smoothstep(1435, 1510, yP));
    const xScale = lerp(1.04, outerXScale, smoothstep(16, 70, Math.abs(x)));
    const xOut = Math.abs(x) < 0.05 ? 0 : x * xScale;

    // Slender straight neck (`1392..1430`) transitioning smoothly into crisp jaw/chin above `1430` (zero throat bulge!)
    const headForwardShift = 28.0 * smoothstep(1424, 1482, yP);
    const zAxisBase = lerp(-1.0, 2.0, smoothstep(1392, 1600, yP));
    const zScale = lerp(1.03, 1.12, smoothstep(1418, 1485, yP));
    const noseRelief = 1.25 * gauss(x, 12) * gauss(yP - 1525, 14);
    const zOut = zAxisBase + headForwardShift + (z - zAxisBase) * zScale + noseRelief * 3.8;

    return [xOut, yP, zOut];
  };

  // Unify skin tone across face/cranium/neck (keeps eyes/lashes/brows/lips/oral cavity crisp!)
  const warped: SoraV2RawTri[] = headTris.map((t) => {
    const isDetail = t.zone === 1 || t.zone === 5 || t.isInkAccent || t.ma.preserveCrispColor;
    const col = isDetail ? t.colorLin : t.zone === 3 ? mixRgb(SKIN_BASE, SKIN_SHADE, 0.14) : SKIN_BASE;
    return {
      ...t,
      a: warpPt(t.a, t.zone),
      b: warpPt(t.b, t.zone),
      c: warpPt(t.c, t.zone),
      colorLin: col,
    };
  });

  // Index vertices & lock facial features, ears, oral cavity, nose ridge, and neck seam
  const verts: Vec3[] = [];
  const zones: number[] = [];
  const pinned: boolean[] = [];
  const midline: boolean[] = [];
  const vMap = new Map<string, number>();
  const getId = (p: Vec3, m: SoraV2VertexRigMeta, zone: number): number => {
    const slit = m.mouthCornerSide ? 0 : (m.upperLipWeight ?? 0) > 0.85 ? 1 : (m.lowerLipWeight ?? 0) > 0.85 ? 2 : 0;
    const key = `${slit}:${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
    const hit = vMap.get(key);
    if (hit !== undefined) {
      if (zone < zones[hit]) zones[hit] = zone;
      if (
        zone === 1 ||
        zone === 3 ||
        zone === 5 ||
        m.preserveCrispColor ||
        (m.eyelidWeight ?? 0) > 0.15 ||
        (m.upperLipWeight ?? 0) > 0.15 ||
        (m.lowerLipWeight ?? 0) > 0.15 ||
        Math.abs(p[1] - SORA_V3_NECK_WELD_Y_MM) < 1.5
      ) {
        pinned[hit] = true;
      }
      return hit;
    }
    const isPin =
      zone === 1 ||
      zone === 3 ||
      zone === 5 ||
      Boolean(m.preserveCrispColor) ||
      Boolean(m.mouthCornerSide) ||
      (m.eyelidWeight ?? 0) > 0.15 ||
      (m.upperLipWeight ?? 0) > 0.15 ||
      (m.lowerLipWeight ?? 0) > 0.15 ||
      Math.abs(p[1] - SORA_V3_NECK_WELD_Y_MM) < 1.5 ||
      (Math.abs(p[0]) < 14 && p[1] > 1510 && p[1] < 1545 && p[2] > 95);
    const id = verts.length;
    verts.push([p[0], p[1], p[2]]);
    zones.push(zone);
    pinned.push(isPin);
    midline.push(Math.abs(p[0]) < 0.35);
    vMap.set(key, id);
    return id;
  };

  const triIdx = warped.map((t) => ({
    ia: getId(t.a, t.ma, t.zone),
    ib: getId(t.b, t.mb, t.zone),
    ic: getId(t.c, t.mc, t.zone),
    t,
  }));

  // 1. Project cranial dome (`zone === 2` & high forehead `y > 1615`) onto a cute rounded anime super-ellipsoid
  // matching Panel 1 (`rx = 101 mm`) and Panel 2 (`zFront = +110, zBack = -98, crownY = 1706`)
  const domeCx = 0;
  const domeCy = 1580;
  const domeCz = 8;
  const domeRx = 101.5;
  const domeRy = 126.0;
  const domeRzF = 104.0;
  const domeRzB = 106.0;
  const superPow = 2.35;
  for (let i = 0; i < verts.length; i++) {
    if (pinned[i]) continue;
    const [vx, vy, vz] = verts[i];
    const inCranium = zones[i] === 2 || (vy > 1615 && zones[i] === 0);
    if (!inCranium || vy < 1470) continue;
    const backWeight = smoothstep(52, -12, vz);
    const crownWeight = smoothstep(1605, 1658, vy);
    const blend = clamp01(Math.max(backWeight * smoothstep(1470, 1535, vy), crownWeight)) * 0.78;
    if (blend <= 0.01) continue;
    const dx = Math.abs(vx - domeCx) / domeRx;
    const dy = Math.abs(vy - domeCy) / domeRy;
    const rzUse = vz >= domeCz ? domeRzF : domeRzB;
    const dz = Math.abs(vz - domeCz) / rzUse;
    const pNorm = Math.pow(
      Math.pow(dx, superPow) + Math.pow(dy, superPow) + Math.pow(dz, superPow),
      1 / superPow,
    ) || 1;
    const sx = vx >= domeCx ? 1 : -1;
    const sy = vy >= domeCy ? 1 : -1;
    const sz = vz >= domeCz ? 1 : -1;
    const tx = midline[i] ? 0 : domeCx + sx * (dx / pNorm) * domeRx;
    const ty = clamp(domeCy + sy * (dy / pNorm) * domeRy, 1465, 1706);
    const tz = domeCz + sz * (dz / pNorm) * rzUse;
    verts[i][0] = lerp(vx, tx, blend);
    verts[i][1] = lerp(vy, ty, blend);
    verts[i][2] = lerp(vz, tz, blend);
  }

  // 2. Volume-preserving Taubin fairing on cranium, cheeks, and neck/throat (`zone 0, 2, 4`)
  const taubinStep = (lambda: number) => {
    const sum: Vec3[] = verts.map(() => [0, 0, 0]);
    const cnt = new Int32Array(verts.length);
    for (let i = 0; i < triIdx.length; i++) {
      const { ia, ib, ic, t } = triIdx[i];
      if (t.zone === 1 || t.zone === 5) continue;
      const ids = [ia, ib, ic];
      for (let k = 0; k < 3; k++) {
        const u = ids[k];
        const v = ids[(k + 1) % 3];
        sum[u][0] += verts[v][0];
        sum[u][1] += verts[v][1];
        sum[u][2] += verts[v][2];
        cnt[u]++;
        sum[v][0] += verts[u][0];
        sum[v][1] += verts[u][1];
        sum[v][2] += verts[u][2];
        cnt[v]++;
      }
    }
    for (let i = 0; i < verts.length; i++) {
      if (pinned[i] || cnt[i] < 3) continue;
      const isNeckOrSubChin = zones[i] === 4 || verts[i][1] < 1450;
      const scale = zones[i] === 2 || isNeckOrSubChin ? 1.0 : 0.48;
      const w = lambda * scale;
      const ax = sum[i][0] / cnt[i];
      const ay = sum[i][1] / cnt[i];
      const az = sum[i][2] / cnt[i];
      verts[i][0] = midline[i] ? 0 : verts[i][0] + (ax - verts[i][0]) * w;
      verts[i][1] = verts[i][1] + (ay - verts[i][1]) * w;
      verts[i][2] = verts[i][2] + (az - verts[i][2]) * w;
    }
  };

  for (let pass = 0; pass < 7; pass++) {
    taubinStep(0.38);
    taubinStep(-0.36);
  }

  return triIdx.map(({ ia, ib, ic, t }) => ({
    ...t,
    a: [verts[ia][0], verts[ia][1], verts[ia][2]],
    b: [verts[ib][0], verts[ib][1], verts[ib][2]],
    c: [verts[ic][0], verts[ic][1], verts[ic][2]],
  }));
}

// ============================================================================
// 5C. ETAPA 4: SIMPLE PANEL-3 CONFORMAL TANK TOP & SHORTS (ZERO HAIR FOR NOW)
// ============================================================================

function buildSoraV3ConformalCutoutGarments(bodyTris: ReadonlyArray<SoraV2RawTri>): {
  topTris: SoraV2RawTri[];
  shortsTris: SoraV2RawTri[];
} {
  // 1. Compute smooth outward vertex normals across verified bodyTris so cloth lifts cleanly with zero poke-through
  const pKey = (p: Vec3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
  const normAcc = new Map<string, Vec3>();
  for (let i = 0; i < bodyTris.length; i++) {
    const t = bodyTris[i];
    const fn = triNormal(t.a, t.b, t.c);
    for (const p of [t.a, t.b, t.c]) {
      const k = pKey(p);
      const cur = normAcc.get(k);
      if (cur) {
        cur[0] += fn[0];
        cur[1] += fn[1];
        cur[2] += fn[2];
      } else {
        normAcc.set(k, [fn[0], fn[1], fn[2]]);
      }
    }
  }
  const getSmoothNorm = (p: Vec3, fallback: Vec3): Vec3 => {
    const acc = normAcc.get(pKey(p));
    if (!acc) return fallback;
    const len = Math.hypot(acc[0], acc[1], acc[2]);
    return len > 1e-6 ? [acc[0] / len, acc[1] / len, acc[2] / len] : fallback;
  };

  interface GarmentPt {
    pos: Vec3;
    nrm: Vec3;
    isCutEdge?: boolean;
  }

  const clipSurfaceTriangles = (
    evalMask: (p: Vec3) => number,
    yMin: number,
    yMax: number,
    xMaxAbs: number,
    allowZones: ReadonlySet<number>,
    liftFn: (p: Vec3, n: Vec3) => Vec3,
    baseColor: RgbLin,
    seamColor: RgbLin,
    out: SoraV2RawTri[],
  ) => {
    const rimPairs: Array<{ a: GarmentPt; b: GarmentPt; fn: Vec3 }> = [];

    const pushClippedTri = (p0: GarmentPt, p1: GarmentPt, p2: GarmentPt, refN: Vec3) => {
      const l0 = liftFn(p0.pos, p0.nrm);
      const l1 = liftFn(p1.pos, p1.nrm);
      const l2 = liftFn(p2.pos, p2.nrm);
      const n = triNormal(l0, l1, l2);
      const dot = n[0] * refN[0] + n[1] * refN[1] + n[2] * refN[2];
      const pb = dot < 0 ? l2 : l1;
      const pc = dot < 0 ? l1 : l2;
      out.push({
        a: l0,
        b: pb,
        c: pc,
        ma: {},
        mb: {},
        mc: {},
        colorLin: baseColor,
        zone: 0,
      });
    };

    const lerpGP = (u: GarmentPt, v: GarmentPt, t: number, cut: boolean): GarmentPt => ({
      pos: lerpVec3(u.pos, v.pos, t),
      nrm: vNorm(lerpVec3(u.nrm, v.nrm, t)),
      isCutEdge: cut,
    });

    for (let i = 0; i < bodyTris.length; i++) {
      const tri = bodyTris[i];
      if (!allowZones.has(tri.zone)) continue;
      const minY = Math.min(tri.a[1], tri.b[1], tri.c[1]);
      const maxY = Math.max(tri.a[1], tri.b[1], tri.c[1]);
      if (maxY < yMin || minY > yMax) continue;

      // Strictly exclude A-pose arms, wrists, palms, and fingers (`|x| > xMaxAbs`)
      const maxX = Math.max(Math.abs(tri.a[0]), Math.abs(tri.b[0]), Math.abs(tri.c[0]));
      if (maxX > xMaxAbs) continue;
      const avgX = (Math.abs(tri.a[0]) + Math.abs(tri.b[0]) + Math.abs(tri.c[0])) / 3;
      const avgY = (tri.a[1] + tri.b[1] + tri.c[1]) / 3;
      if (avgY > 1050 && avgX > sampleTorsoHalfW(clamp(avgY, 865, 1390)) + 6) continue;

      const fn = triNormal(tri.a, tri.b, tri.c);
      const pts: [GarmentPt, GarmentPt, GarmentPt] = [
        { pos: tri.a, nrm: getSmoothNorm(tri.a, fn) },
        { pos: tri.b, nrm: getSmoothNorm(tri.b, fn) },
        { pos: tri.c, nrm: getSmoothNorm(tri.c, fn) },
      ];
      const vals = [evalMask(pts[0].pos), evalMask(pts[1].pos), evalMask(pts[2].pos)];
      const inside = [vals[0] >= 0, vals[1] >= 0, vals[2] >= 0];
      const inCount = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0);

      if (inCount === 0) continue;
      if (inCount === 3) {
        pushClippedTri(pts[0], pts[1], pts[2], fn);
        continue;
      }

      if (inCount === 1) {
        const iIn = inside[0] ? 0 : inside[1] ? 1 : 2;
        const iO1 = (iIn + 1) % 3;
        const iO2 = (iIn + 2) % 3;
        const t1 = vals[iIn] / Math.max(1e-6, vals[iIn] - vals[iO1]);
        const t2 = vals[iIn] / Math.max(1e-6, vals[iIn] - vals[iO2]);
        const c1 = lerpGP(pts[iIn], pts[iO1], t1, true);
        const c2 = lerpGP(pts[iIn], pts[iO2], t2, true);
        pushClippedTri(pts[iIn], c1, c2, fn);
        rimPairs.push({ a: c1, b: c2, fn });
      } else {
        const iOut = !inside[0] ? 0 : !inside[1] ? 1 : 2;
        const iI1 = (iOut + 1) % 3;
        const iI2 = (iOut + 2) % 3;
        const t1 = vals[iI1] / Math.max(1e-6, vals[iI1] - vals[iOut]);
        const t2 = vals[iI2] / Math.max(1e-6, vals[iI2] - vals[iOut]);
        const c1 = lerpGP(pts[iI1], pts[iOut], t1, true);
        const c2 = lerpGP(pts[iI2], pts[iOut], t2, true);
        pushClippedTri(pts[iI1], pts[iI2], c2, fn);
        pushClippedTri(pts[iI1], c2, c1, fn);
        rimPairs.push({ a: c1, b: c2, fn });
      }
    }

    // Crisp 3D tucked seam rim returning cleanly onto skin so edges have real fabric thickness
    for (let i = 0; i < rimPairs.length; i++) {
      const { a, b } = rimPairs[i];
      const oA = liftFn(a.pos, a.nrm);
      const oB = liftFn(b.pos, b.nrm);
      const iA = vAdd(a.pos, vScale(a.nrm, 0.8));
      const iB = vAdd(b.pos, vScale(b.nrm, 0.8));
      out.push(
        { a: oA, b: oB, c: iB, ma: { preserveCrispColor: true }, mb: { preserveCrispColor: true }, mc: { preserveCrispColor: true }, colorLin: seamColor, zone: 6 },
        { a: oA, b: iB, c: iA, ma: { preserveCrispColor: true }, mb: { preserveCrispColor: true }, mc: { preserveCrispColor: true }, colorLin: seamColor, zone: 6 },
      );
    }
  };

  // A. ROYAL-BLUE TANK TOP (`SORA_V3_TANK_CUTOUT_POLY_MM`)
  const topTris: SoraV2RawTri[] = [];
  const evalTankMask = (p: Vec3): number => {
    const ax = Math.abs(p[0]);
    const y = p[1];
    const z = p[2];

    const hemY = 1108.0 + 6.0 * smoothstep(24, 96, ax);
    const dHem = y - hemY;

    // Scoop neckline front & back (`|x| < 56`) smoothly rising past straps (`|x| >= 56`)
    const frontBackMix = smoothstep(-10, 14, z);
    const scoopBase = lerp(1340.0, 1329.0, frontBackMix);
    const yNeck =
      ax <= 56.0
        ? lerp(scoopBase, 1384.0, smoothstep(10, 56, ax))
        : 1384.0 + (ax - 56.0) * 2.4;
    const dNeck = yNeck - y;

    // Curved armhole boundary (`xOuter = 118` at `Y=1225` curving cleanly to `84` at `Y=1365`)
    const xOuterArmhole = y <= 1225 ? 165.0 : lerp(117.0, 84.5, smoothstep(1225, 1368, y));
    const dArmhole = xOuterArmhole - ax;

    // Top shoulder strap crest (`Y <= 1389`)
    const dTop = 1389.0 - y;

    return Math.min(dHem, dNeck, dArmhole, dTop);
  };

  const liftTank = (p: Vec3, n: Vec3): Vec3 => {
    const ax = Math.abs(p[0]);
    const y = p[1];
    const z = p[2];
    const baseLift = 4.2 + 0.8 * gauss(y - 1244, 48);
    // Natural knit-fabric tension bridge across sternum cleavage (`|x| < 36, y = 1190..1295, front`)
    const cleavageBridge =
      z > 15 ? 7.5 * gauss(ax, 24) * gauss(y - 1244, 38) * smoothstep(15, 45, z) : 0;
    const lifted = vAdd(p, vScale(n, baseLift));
    return [lifted[0], lifted[1], lifted[2] + cleavageBridge];
  };

  clipSurfaceTriangles(evalTankMask, 1100, 1392, 134, new Set([0]), liftTank, TANK_BASE, TANK_SEAM, topTris);

  // B. DARK-DENIM SHORTS (`SORA_V3_SHORTS_CUTOUT_POLY_MM`)
  const shortsTris: SoraV2RawTri[] = [];
  const evalShortsMask = (p: Vec3): number => {
    const ax = Math.abs(p[0]);
    const y = p[1];
    const waistY = 1018.0 + 14.0 * smoothstep(26, 122, ax);
    const dWaist = waistY - y;
    const hemY = 820.0 + 14.0 * smoothstep(64, 160, ax);
    const dHem = y - hemY;
    return Math.min(dWaist, dHem);
  };

  const liftShorts = (p: Vec3, n: Vec3): Vec3 => {
    const y = p[1];
    const ax = Math.abs(p[0]);
    const cuffRelax = 2.6 * smoothstep(868, 822, y);
    const waistThick = 1.4 * gauss(y - 1012, 16);
    const lift = 5.4 + cuffRelax + waistThick;
    const cleftBridge =
      p[2] > 0
        ? 3.2 * gauss(ax, 22) * gauss(y - 905, 48)
        : -4.2 * gauss(ax, 20) * gauss(y - 905, 42);
    const lifted = vAdd(p, vScale(n, lift));
    return [lifted[0], lifted[1], lifted[2] + cleftBridge];
  };

  clipSurfaceTriangles(evalShortsMask, 812, 1040, 176, new Set([0, 3]), liftShorts, DENIM_BASE, DENIM_SHADE, shortsTris);

  return { topTris, shortsTris };
}

// ============================================================================
// 6. CALIBRATED SORA V3 80-BONE SKELETON & SKINNING (1:1 PANEL 1 × PANEL 2)
// ============================================================================

function mm3(x: number, y: number, z: number): [number, number, number] {
  return [x * MM_TO_M, y * MM_TO_M, z * MM_TO_M];
}

export function buildSoraV3BoneLayout(): ProceduralV2BoneLayout {
  const wristR = evalArmContour10(1.0, 1).center;
  const elbowR = evalArmContour10(0.5, 1).center;
  const shoulderR = [138, 1326, 2] as const;

  // Calibrated finger joints anchored directly onto the palm knuckle arc (`~86..92 mm` along arm axis!)
  const buildHandFingers = (sgn: -1 | 1) => {
    const wx = sgn * wristR[0];
    const wy = wristR[1];
    const wz = wristR[2];
    return [
      {
        name: 'thumb',
        mcp: mm3(wx + sgn * 34, wy - 40, wz + 8),
        pip: mm3(wx + sgn * 52, wy - 54, wz + 12),
        dip: mm3(wx + sgn * 66, wy - 64, wz + 14),
        tip: mm3(wx + sgn * 76, wy - 72, wz + 15),
      },
      {
        name: 'index',
        mcp: mm3(wx + sgn * 54, wy - 66, wz + 3),
        pip: mm3(wx + sgn * 72, wy - 88, wz + 5),
        dip: mm3(wx + sgn * 86, wy - 106, wz + 6),
        tip: mm3(wx + sgn * 98, wy - 122, wz + 7),
      },
      {
        name: 'middle',
        mcp: mm3(wx + sgn * 41, wy - 77, wz + 0),
        pip: mm3(wx + sgn * 57, wy - 102, wz + 1),
        dip: mm3(wx + sgn * 68, wy - 124, wz + 2),
        tip: mm3(wx + sgn * 78, wy - 143, wz + 3),
      },
      {
        name: 'ring',
        mcp: mm3(wx + sgn * 27, wy - 80, wz - 3),
        pip: mm3(wx + sgn * 37, wy - 105, wz - 2),
        dip: mm3(wx + sgn * 44, wy - 125, wz - 1),
        tip: mm3(wx + sgn * 49, wy - 144, wz + 0),
      },
      {
        name: 'pinky',
        mcp: mm3(wx + sgn * 13, wy - 79, wz - 6),
        pip: mm3(wx + sgn * 16, wy - 99, wz - 5),
        dip: mm3(wx + sgn * 19, wy - 115, wz - 4),
        tip: mm3(wx + sgn * 21, wy - 130, wz - 3),
      },
    ];
  };

  const thighSpan = sampleLegSpan(858);
  const kneeSpan = sampleLegSpan(490);
  const ankleSpan = sampleLegSpan(100);
  const zHips = samplePanel2Profile90(900).zMid;
  const zWaist = samplePanel2Profile90(1080).zMid;
  const zChest = samplePanel2Profile90(1250).zMid;
  const zNeck = samplePanel2Profile90(1392).zMid;
  const zKnee = samplePanel2Profile90(490).zMid;
  const zAnkle = samplePanel2Profile90(100).zMid;

  return {
    hips: mm3(0, 912, zHips),
    pelvisCenter: mm3(0, 882, zHips),
    spine: mm3(0, 1020, lerp(zHips, zWaist, 0.6)),
    spine1: mm3(0, 1130, zWaist),
    chest: mm3(0, 1255, zChest),
    neck: mm3(0, 1392, zNeck),
    head: mm3(0, 1465, zNeck + 14),
    jaw: mm3(0, 1470, 68),
    eyeL: mm3(-52, 1550, 106),
    eyeR: mm3(52, 1550, 106),
    eyelidUpL: mm3(-52, 1561, 112),
    eyelidUpR: mm3(52, 1561, 112),
    eyelidLoL: mm3(-52, 1540, 110),
    eyelidLoR: mm3(52, 1540, 110),
    upperLip: mm3(0, 1488, 120),
    lowerLip: mm3(0, 1479, 119),
    mouthCornerL: mm3(-18, 1485, 112),
    mouthCornerR: mm3(18, 1485, 112),
    crown: mm3(0, 1706, 12),
    hairBackMid: mm3(0, 1515, -96),
    hairBackTip: mm3(0, 1412, -74),
    clavicleL: mm3(-54, 1365, zNeck + 6),
    clavicleR: mm3(54, 1365, zNeck + 6),
    shoulderL: mm3(-shoulderR[0], shoulderR[1], shoulderR[2]),
    shoulderR: mm3(shoulderR[0], shoulderR[1], shoulderR[2]),
    elbowL: mm3(-elbowR[0], elbowR[1], elbowR[2]),
    elbowR: mm3(elbowR[0], elbowR[1], elbowR[2]),
    wristL: mm3(-wristR[0], wristR[1], wristR[2]),
    wristR: mm3(wristR[0], wristR[1], wristR[2]),
    fingersL: buildHandFingers(-1),
    fingersR: buildHandFingers(1),
    thighL: mm3(-thighSpan.cx, 858, zHips),
    thighR: mm3(thighSpan.cx, 858, zHips),
    shinL: mm3(-kneeSpan.cx, 490, zKnee),
    shinR: mm3(kneeSpan.cx, 490, zKnee),
    footL: mm3(-ankleSpan.cx, 96, zAnkle),
    footR: mm3(ankleSpan.cx, 96, zAnkle),
    heelL: mm3(-ankleSpan.cx, 18, zAnkle - 42),
    heelR: mm3(ankleSpan.cx, 18, zAnkle - 42),
    toeBaseL: mm3(-ankleSpan.cx - 4, 22, zAnkle + 74),
    toeBaseR: mm3(ankleSpan.cx + 4, 22, zAnkle + 74),
  };
}

function buildUniversal80BoneSkeleton(layout: ProceduralV2BoneLayout) {
  const bones: THREE.Bone[] = [];
  const boneIndexByName: Record<string, number> = {};
  const worldPositions: THREE.Vector3[] = [];
  const addBone = (name: string, parentName: string | null, wx: number, wy: number, wz: number) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const wp = new THREE.Vector3(wx, wy, wz);
    const idx = bones.length;
    bones.push(bone);
    boneIndexByName[name] = idx;
    worldPositions.push(wp);
    if (parentName !== null) {
      const pIdx = boneIndexByName[parentName];
      bones[pIdx].add(bone);
      bone.position.copy(wp).sub(worldPositions[pIdx]);
    } else {
      bone.position.copy(wp);
    }
  };

  addBone('root', null, 0, 0, 0);
  addBone('hips', 'root', ...layout.hips);
  addBone('pelvisCenter', 'hips', ...layout.pelvisCenter);
  addBone('spine', 'hips', ...layout.spine);
  addBone('spine1', 'spine', ...layout.spine1);
  addBone('chest', 'spine1', ...layout.chest);
  addBone('neck', 'chest', ...layout.neck);
  addBone('head', 'neck', ...layout.head);
  addBone('jaw', 'head', ...layout.jaw);
  addBone('eye_L', 'head', ...layout.eyeL);
  addBone('eye_R', 'head', ...layout.eyeR);
  addBone('eyelidUp_L', 'head', ...layout.eyelidUpL);
  addBone('eyelidUp_R', 'head', ...layout.eyelidUpR);
  addBone('eyelidLo_L', 'head', ...layout.eyelidLoL);
  addBone('eyelidLo_R', 'head', ...layout.eyelidLoR);
  addBone('upperLip', 'head', ...layout.upperLip);
  addBone('lowerLip', 'jaw', ...layout.lowerLip);
  addBone('mouthCorner_L', 'head', ...layout.mouthCornerL);
  addBone('mouthCorner_R', 'head', ...layout.mouthCornerR);
  addBone('crown', 'head', ...layout.crown);
  addBone('hairBack_mid', 'head', ...layout.hairBackMid);
  addBone('hairBack_tip', 'hairBack_mid', ...layout.hairBackTip);

  for (const [sfx, clav, sh, el, wr, fingers] of [
    ['L', layout.clavicleL, layout.shoulderL, layout.elbowL, layout.wristL, layout.fingersL],
    ['R', layout.clavicleR, layout.shoulderR, layout.elbowR, layout.wristR, layout.fingersR],
  ] as const) {
    addBone(`clavicle_${sfx}`, 'chest', ...clav);
    addBone(`upperArm_${sfx}`, `clavicle_${sfx}`, ...sh);
    addBone(`forearm_${sfx}`, `upperArm_${sfx}`, ...el);
    addBone(`hand_${sfx}`, `forearm_${sfx}`, ...wr);
    for (const f of fingers) {
      addBone(`${f.name}1_${sfx}`, `hand_${sfx}`, ...f.mcp);
      addBone(`${f.name}2_${sfx}`, `${f.name}1_${sfx}`, ...f.pip);
      addBone(`${f.name}3_${sfx}`, `${f.name}2_${sfx}`, ...f.dip);
    }
  }

  for (const [sfx, th, shn, ft, hl, tb] of [
    ['L', layout.thighL, layout.shinL, layout.footL, layout.heelL, layout.toeBaseL],
    ['R', layout.thighR, layout.shinR, layout.footR, layout.heelR, layout.toeBaseR],
  ] as const) {
    addBone(`thigh_${sfx}`, 'hips', ...th);
    addBone(`shin_${sfx}`, `thigh_${sfx}`, ...shn);
    addBone(`foot_${sfx}`, `shin_${sfx}`, ...ft);
    addBone(`heel_${sfx}`, `foot_${sfx}`, ...hl);
    addBone(`toeBase_${sfx}`, `foot_${sfx}`, ...tb);
    for (let t = 1; t <= 5; t++) {
      const offsetX = (t - 3) * 0.012;
      addBone(`toe${t}_${sfx}`, `toeBase_${sfx}`, tb[0] + offsetX, 0.014, tb[2] + 0.025);
    }
  }

  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const restTransforms = bones.map((b) => ({ pos: b.position.clone(), quat: b.quaternion.clone() }));
  return { bones, boneIndexByName, restTransforms, skeleton };
}

interface SkinWeight4 {
  idx: [number, number, number, number];
  w: [number, number, number, number];
}

function normalizeWeights(pairs: Array<[number, number]>): SkinWeight4 {
  const map = new Map<number, number>();
  for (const [b, w] of pairs) {
    if (w <= 1e-4) continue;
    map.set(b, (map.get(b) ?? 0) + w);
  }
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (sorted.length === 0) return { idx: [0, 0, 0, 0], w: [1, 0, 0, 0] };
  const sum = sorted.reduce((acc, [, v]) => acc + v, 0) || 1;
  const idx: [number, number, number, number] = [0, 0, 0, 0];
  const w: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < sorted.length; i++) {
    idx[i] = sorted[i][0];
    w[i] = sorted[i][1] / sum;
  }
  return { idx, w };
}

function distToSeg3D(px: number, py: number, pz: number, a: [number, number, number], b: [number, number, number]): { d: number; u: number } {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const len2 = Math.max(1e-8, abx * abx + aby * aby + abz * abz);
  const u = clamp01(((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / len2);
  const dx = px - (a[0] + abx * u);
  const dy = py - (a[1] + aby * u);
  const dz = pz - (a[2] + abz * u);
  return { d: Math.hypot(dx, dy, dz), u };
}

function computeSkinWeights(
  xMm: number,
  yMm: number,
  zMm: number,
  layerId: SoraPintura3DLayerId,
  meta: SoraV2VertexRigMeta,
  bi: Record<string, number>,
  layout: ProceduralV2BoneLayout,
): SkinWeight4 {
  const x = xMm * MM_TO_M;
  const y = yMm * MM_TO_M;
  const z = zMm * MM_TO_M;
  const s = x < 0 ? 'L' : 'R';

  if (layerId === 'headFace') {
    if (y < 1.425) {
      const tH = smoothstep(1.392, 1.425, y);
      return normalizeWeights([
        [bi.neck, 1 - tH],
        [bi.head, tH],
      ]);
    }
    const jw = meta.jawWeight ?? 0;
    if (jw > 0.05) {
      return normalizeWeights([
        [bi.head, 1 - jw * 0.88],
        [bi.jaw, jw * 0.88],
      ]);
    }
    return normalizeWeights([[bi.head, 1]]);
  }

  // Check if vertex belongs to A-pose arm / palm / fingers (using exact Panel 1 arm boundary!)
  if (layerId === 'bodySkin') {
    const torsoW = yMm >= 865 && yMm <= 1395 ? sampleTorsoHalfW(yMm) : 120;
    const onArmZone = yMm > 760 && Math.abs(xMm) > Math.max(115, torsoW - 6) && (yMm < 1360);
    if (onArmZone) {
      const sh = s === 'L' ? layout.shoulderL : layout.shoulderR;
      const el = s === 'L' ? layout.elbowL : layout.elbowR;
      const wr = s === 'L' ? layout.wristL : layout.wristR;
      const fingers = s === 'L' ? layout.fingersL : layout.fingersR;

      // Nearest finger phalanx if past wrist!
      if (y < wr[1] - 0.032) {
        let bestF = 0;
        let bestPh = 0;
        let bestD = 999;
        for (let fi = 0; fi < fingers.length; fi++) {
          const f = fingers[fi];
          const segs: ReadonlyArray<[[number, number, number], [number, number, number]]> = [
            [f.mcp, f.pip],
            [f.pip, f.dip],
            [f.dip, f.tip],
          ];
          for (let pi = 0; pi < 3; pi++) {
            const res = distToSeg3D(x, y, z, segs[pi][0], segs[pi][1]);
            if (res.d < bestD) {
              bestD = res.d;
              bestF = fi;
              bestPh = pi;
            }
          }
        }
        if (bestD < 0.022) {
          const fName = FINGER_NAMES[bestF];
          const phName = `${fName}${bestPh + 1}_${s}`;
          const tPalm = smoothstep(wr[1] - 0.032, wr[1] - 0.078, y);
          return normalizeWeights([
            [bi[`hand_${s}`], 1 - tPalm],
            [bi[phName], tPalm],
          ]);
        }
        return normalizeWeights([[bi[`hand_${s}`], 1]]);
      }

      const dFore = distToSeg3D(x, y, z, el, wr);
      if (dFore.u > 0.04) {
        const wrBlend = smoothstep(0.90, 1.0, dFore.u);
        if (wrBlend > 0.01) {
          return normalizeWeights([
            [bi[`forearm_${s}`], 1 - wrBlend],
            [bi[`hand_${s}`], wrBlend],
          ]);
        }
        const elBlend = smoothstep(0.04, 0.22, dFore.u);
        return normalizeWeights([
          [bi[`upperArm_${s}`], 1 - elBlend],
          [bi[`forearm_${s}`], elBlend],
        ]);
      }

      const dUp = distToSeg3D(x, y, z, sh, el);
      const shBlend = smoothstep(0.0, 0.24, dUp.u);
      return normalizeWeights([
        [bi[`clavicle_${s}`], 1 - shBlend],
        [bi[`upperArm_${s}`], shBlend],
      ]);
    }
  }

  // Legs & grounded feet
  if (y < 0.88) {
    if (y < 0.075) {
      const toeT = smoothstep(0.045, 0.085, z);
      return normalizeWeights([
        [bi[`foot_${s}`], 1 - toeT],
        [bi[`toeBase_${s}`], toeT],
      ]);
    }
    if (y < 0.14) {
      const t = smoothstep(0.075, 0.14, y);
      return normalizeWeights([
        [bi[`foot_${s}`], 1 - t],
        [bi[`shin_${s}`], t],
      ]);
    }
    if (y < 0.45) return normalizeWeights([[bi[`shin_${s}`], 1]]);
    if (y < 0.54) {
      const t = smoothstep(0.45, 0.54, y);
      return normalizeWeights([
        [bi[`shin_${s}`], 1 - t],
        [bi[`thigh_${s}`], t],
      ]);
    }
    if (y < 0.82) return normalizeWeights([[bi[`thigh_${s}`], 1]]);
    const tH = smoothstep(0.82, 0.895, y);
    return normalizeWeights([
      [bi[`thigh_${s}`], 1 - tH],
      [bi.hips, tH],
    ]);
  }

  // Torso spine & neck
  if (y < 1.03) {
    const t = smoothstep(0.95, 1.04, y);
    return normalizeWeights([
      [bi.hips, 1 - t],
      [bi.spine, t],
    ]);
  }
  if (y < 1.15) {
    const t = smoothstep(1.05, 1.16, y);
    return normalizeWeights([
      [bi.spine, 1 - t],
      [bi.spine1, t],
    ]);
  }
  if (y < 1.35) {
    const t = smoothstep(1.16, 1.24, y);
    return normalizeWeights([
      [bi.spine1, 1 - t],
      [bi.chest, t],
    ]);
  }
  const tN = smoothstep(1.35, 1.392, y);
  return normalizeWeights([
    [bi.chest, 1 - tN],
    [bi.neck, tN],
  ]);
}

// ============================================================================
// 7. VERTEX PAINT, GEOMETRY COMPILER & STUDIO SHADER
// ============================================================================

function paintV3Vertex(
  triColor: RgbLin,
  layerId: SoraPintura3DLayerId,
  xMm: number,
  yMm: number,
  _nx: number,
  ny: number,
  nz: number,
  meta: SoraV2VertexRigMeta,
  maps: DecodedV3Maps,
): RgbLin {
  if (meta.preserveCrispColor) return triColor;
  const ax = Math.abs(xMm);

  if (layerId === 'bodySkin' || layerId === 'headFace') {
    const airGrad = mixRgb(SKIN_SHADE, SKIN_LIT, clamp01(0.56 + ny * 0.2 + nz * 0.16));
    let col = mixRgb(triColor, SKIN_BASE, 0.35);
    col = mixRgb(col, airGrad, 0.24);

    if (layerId === 'headFace') {
      // Clean analytic anime under-chin shadow + soft cheek blush (zero mottled ink/shadow grid artifacts on neck!)
      const underChinShadow =
        0.28 * smoothstep(1456, 1432, yMm) * smoothstep(1390, 1412, yMm) * smoothstep(-0.35, 0.72, nz);
      const cheekBlush =
        0.20 * gauss(ax - 39, 18) * gauss(yMm - 1516, 14) * smoothstep(0.15, 0.8, nz);
      const noseTipWarmth =
        0.10 * gauss(ax, 10) * gauss(yMm - 1522, 10) * smoothstep(0.35, 0.9, nz);
      col = mixRgb(col, SKIN_SHADE, underChinShadow);
      col = mixRgb(col, SKIN_BLUSH, Math.max(cheekBlush, noseTipWarmth));
      return col;
    }

    const sampled = sampleGridSoft(
      maps.bodyBald,
      xMm,
      yMm,
      14.0,
      (c) => c[0] > 0.64 && c[1] > 0.42 && c[0] > c[2] * 1.22,
    );
    if (sampled) {
      col = mixRgb(col, sampled, 0.22 * smoothstep(-0.35, 0.55, nz));
    }
    const underBust = 0.22 * gauss(yMm - 1185, 16) * smoothstep(0.05, 0.7, nz) * smoothstep(105, 32, ax);
    const cleavageSh = 0.18 * gauss(yMm - 1244, 34) * gauss(ax, 14) * smoothstep(0.1, 0.7, nz);
    const kneeBlush = 0.18 * gauss(yMm - 492, 26) * smoothstep(0.1, 0.7, nz);
    col = mixRgb(col, SKIN_SHADE, Math.max(underBust, cleavageSh));
    col = mixRgb(col, SKIN_BLUSH, kneeBlush);
    return col;
  }

  if (layerId === 'topOutfit') {
    const shadeGrad = mixRgb(TANK_SHADE, TANK_LIT, clamp01(0.52 + ny * 0.26 + nz * 0.22));
    let col = mixRgb(TANK_BASE, shadeGrad, 0.45);
    const sampled = sampleGridSoft(
      maps.outfitCutout,
      xMm,
      yMm,
      12.0,
      (c) => c[2] > c[0] * 1.35 && c[2] > 0.14,
    );
    if (sampled) {
      col = mixRgb(col, sampled, 0.36 * smoothstep(-0.25, 0.65, nz));
    }
    const underBustFold = 0.34 * gauss(yMm - 1188, 14) * smoothstep(0.0, 0.75, nz) * smoothstep(102, 24, ax);
    const ribShadow = 0.26 * smoothstep(1195, 1110, yMm) * (1 - smoothstep(0.25, 0.85, Math.abs(nz)));
    const hemTrim = 0.28 * smoothstep(1122, 1108, yMm);
    col = mixRgb(col, TANK_SHADE, Math.max(underBustFold, ribShadow));
    col = mixRgb(col, TANK_SEAM, hemTrim);
    return col;
  }

  if (layerId === 'skirtOutfit') {
    const denimGrad = mixRgb(DENIM_SHADE, DENIM_LIT, clamp01(0.48 + ny * 0.24 + nz * 0.24));
    let col = mixRgb(DENIM_BASE, denimGrad, 0.46);
    const sampled = sampleGridSoft(
      maps.outfitCutout,
      xMm,
      yMm,
      12.0,
      (c) => c[2] >= c[0] * 0.95 && c[0] < 0.34 && c[2] < 0.46,
    );
    if (sampled) {
      col = mixRgb(col, sampled, 0.30 * smoothstep(-0.25, 0.65, nz));
    }
    // Waistband, front fly, pockets, back pockets & hem cuff stitches matching Panel 3 denim shorts
    const waistBand = gauss(yMm - 1012, 10) * smoothstep(0.05, 0.4, Math.abs(nz));
    const flySeam = gauss(xMm + 2.0, 4.5) * smoothstep(935, 955, yMm) * smoothstep(1025, 1002, yMm) * smoothstep(0.35, 0.8, nz);
    const topBtn = gauss(xMm, 6.0) * gauss(yMm - 1011, 6.0) * smoothstep(0.45, 0.85, nz);
    const frontPocketCurve = gauss(ax - (74 - (yMm - 965) * 0.4), 5.0) * smoothstep(955, 968, yMm) * smoothstep(1010, 995, yMm) * smoothstep(0.25, 0.75, nz);
    const backPocketEdge =
      (gauss(ax - 55, 22) * gauss(yMm - 906, 4.5) + gauss(ax - 32, 4.0) * smoothstep(900, 912, yMm) * smoothstep(968, 955, yMm)) *
      smoothstep(-0.25, -0.75, nz);
    const cuffFold = smoothstep(844, 824, yMm);
    col = mixRgb(col, DENIM_SHADE, Math.max(waistBand * 0.35, cuffFold * 0.42));
    col = mixRgb(col, DENIM_STITCH, clamp01(Math.max(flySeam, frontPocketCurve, backPocketEdge) * 0.65));
    col = mixRgb(col, DENIM_BTN, topBtn * 0.85);
    return col;
  }

  return triColor;
}

function sampleInfernoLin(t01: number): RgbLin {
  const t = clamp01(t01);
  if (t < 0.33) return mixRgb([0.04, 0.03, 0.15], [0.35, 0.06, 0.38], t / 0.33);
  if (t < 0.66) return mixRgb([0.35, 0.06, 0.38], [0.85, 0.30, 0.14], (t - 0.33) / 0.33);
  return mixRgb([0.85, 0.30, 0.14], [0.98, 0.92, 0.45], (t - 0.66) / 0.34);
}

interface SkinnedDogSeg {
  p0: Vec3;
  p1: Vec3;
  col: RgbLin;
  sw0: SkinWeight4;
  sw1: SkinWeight4;
}

function compileLayer(opts: {
  layerId: SoraPintura3DLayerId;
  tris: ReadonlyArray<SoraV2RawTri>;
  boneIndexByName: Record<string, number>;
  layout: ProceduralV2BoneLayout;
  maps: DecodedV3Maps;
  outDogSegs: SkinnedDogSeg[];
}) {
  const { layerId, tris, boneIndexByName, layout, maps, outDogSegs } = opts;
  if (tris.length === 0) {
    const emptyGeom = new THREE.BufferGeometry();
    emptyGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    emptyGeom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    emptyGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
    emptyGeom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(0), 4));
    emptyGeom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(0), 4));
    emptyGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 0.1);
    return {
      geometry: emptyGeom,
      colorsPainted: new Float32Array(0),
      colorsClay: new Float32Array(0),
      colorsDoG: new Float32Array(0),
      colorsDepth: new Float32Array(0),
    };
  }

  const posKey = (p: Vec3) => `${Math.round(p[0] * 4)},${Math.round(p[1] * 4)},${Math.round(p[2] * 4)}`;
  const smoothNormMap = new Map<string, Vec3>();
  const faceNormals: Vec3[] = new Array(tris.length);

  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const fn = triNormal(t.a, t.b, t.c);
    faceNormals[i] = fn;
    if (!t.isInkAccent && t.zone !== 1 && t.zone !== 5) {
      for (const p of [t.a, t.b, t.c]) {
        const k = posKey(p);
        const acc = smoothNormMap.get(k);
        if (acc) {
          acc[0] += fn[0];
          acc[1] += fn[1];
          acc[2] += fn[2];
        } else {
          smoothNormMap.set(k, [fn[0], fn[1], fn[2]]);
        }
      }
    }
  }

  const vCount = tris.length * 3;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colorsPainted = new Float32Array(vCount * 3);
  const colorsClay = new Float32Array(vCount * 3);
  const colorsDoG = new Float32Array(vCount * 3);
  const colorsDepth = new Float32Array(vCount * 3);
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const clayBase = hexToLinRgb('#ebe5df');
  const clayShade = hexToLinRgb('#bdb5ad');
  const dogPaper = hexToLinRgb('#f7f4ee');
  const dogInk = hexToLinRgb('#242038');
  const edgeFirst = new Map<string, { n: Vec3 }>();
  let addedDog = 0;
  const dogCap = 280;

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const fn = faceNormals[t];
    const pts: ReadonlyArray<{ p: Vec3; m: SoraV2VertexRigMeta }> = [
      { p: tri.a, m: tri.ma },
      { p: tri.b, m: tri.mb },
      { p: tri.c, m: tri.mc },
    ];

    const allowDoG = (layerId === 'topOutfit' || layerId === 'skirtOutfit') && tri.zone === 6;
    if (addedDog < dogCap && allowDoG) {
      const pairs: ReadonlyArray<[number, number]> = [[0, 1], [1, 2], [2, 0]];
      for (let e = 0; e < 3; e++) {
        const [i0, i1] = pairs[e];
        const q0 = pts[i0].p;
        const q1 = pts[i1].p;
        const k0 = posKey(q0);
        const k1 = posKey(q1);
        const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        const prev = edgeFirst.get(ek);
        if (!prev) {
          edgeFirst.set(ek, { n: fn });
        } else {
          const edgeLen = Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]);
          const dot = prev.n[0] * fn[0] + prev.n[1] * fn[1] + prev.n[2] * fn[2];
          if (dot < 0.20 && edgeLen > 3 && edgeLen < 34 && addedDog < dogCap) {
            const avg = vNorm(vAdd(prev.n, fn));
            const l0 = vAdd(q0, vScale(avg, 0.45));
            const l1 = vAdd(q1, vScale(avg, 0.45));
            outDogSegs.push({
              p0: l0,
              p1: l1,
              col: dogInk,
              sw0: computeSkinWeights(l0[0], l0[1], l0[2], layerId, pts[i0].m, boneIndexByName, layout),
              sw1: computeSkinWeights(l1[0], l1[1], l1[2], layerId, pts[i1].m, boneIndexByName, layout),
            });
            addedDog++;
          }
        }
      }
    }

    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k;
      const i3 = vi * 3;
      const i4 = vi * 4;
      const p = pts[k].p;
      const m = pts[k].m;
      let nx = fn[0];
      let ny = fn[1];
      let nz = fn[2];
      if (!tri.isInkAccent && tri.zone !== 1 && tri.zone !== 5) {
        if (Math.abs(p[1] - SORA_V3_NECK_WELD_Y_MM) < 1.2 && (layerId === 'bodySkin' || layerId === 'headFace')) {
          const rn = vNorm([p[0], 0, p[2] + 1.0]);
          nx = rn[0];
          ny = rn[1];
          nz = rn[2];
        } else {
          const acc = smoothNormMap.get(posKey(p));
          if (acc) {
            const al = Math.hypot(acc[0], acc[1], acc[2]);
            if (al > 1e-6) {
              nx = acc[0] / al;
              ny = acc[1] / al;
              nz = acc[2] / al;
            }
          }
        }
      }

      positions[i3] = p[0] * MM_TO_M;
      positions[i3 + 1] = p[1] * MM_TO_M;
      positions[i3 + 2] = p[2] * MM_TO_M;
      normals[i3] = nx;
      normals[i3 + 1] = ny;
      normals[i3 + 2] = nz;

      const painted = paintV3Vertex(tri.colorLin, layerId, p[0], p[1], nx, ny, nz, m, maps);
      colorsPainted[i3] = painted[0];
      colorsPainted[i3 + 1] = painted[1];
      colorsPainted[i3 + 2] = painted[2];

      const cClay = mixRgb(clayBase, clayShade, clamp01(0.5 - ny * 0.25 - nz * 0.14));
      colorsClay[i3] = cClay[0];
      colorsClay[i3 + 1] = cClay[1];
      colorsClay[i3 + 2] = cClay[2];

      const rimDoG = smoothstep(0.45, 0.1, Math.abs(nz));
      const cDog = mixRgb(dogPaper, dogInk, clamp01(rimDoG * 0.65 + (tri.isInkAccent ? 0.85 : 0)));
      colorsDoG[i3] = cDog[0];
      colorsDoG[i3 + 1] = cDog[1];
      colorsDoG[i3 + 2] = cDog[2];

      const cDepth = sampleInfernoLin(clamp01((p[2] + 150) / 310));
      colorsDepth[i3] = cDepth[0];
      colorsDepth[i3 + 1] = cDepth[1];
      colorsDepth[i3 + 2] = cDepth[2];

      const sw = computeSkinWeights(p[0], p[1], p[2], layerId, m, boneIndexByName, layout);
      skinIndices[i4] = sw.idx[0];
      skinIndices[i4 + 1] = sw.idx[1];
      skinIndices[i4 + 2] = sw.idx[2];
      skinIndices[i4 + 3] = sw.idx[3];
      skinWeights[i4] = sw.w[0];
      skinWeights[i4 + 1] = sw.w[1];
      skinWeights[i4 + 2] = sw.w[2];
      skinWeights[i4 + 3] = sw.w[3];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colorsPainted), 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.computeBoundingSphere();
  return { geometry, colorsPainted, colorsClay, colorsDoG, colorsDepth };
}

function compileSkinnedDoGInkLines(segs: ReadonlyArray<SkinnedDogSeg>): SoraPintura3DInkLines {
  const segPts = new Float32Array(segs.length * 6);
  const segCols = new Float32Array(segs.length * 6);
  const segIdx = new Uint16Array(segs.length * 8);
  const segW = new Float32Array(segs.length * 8);
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const p6 = i * 6;
    segPts[p6] = s.p0[0] * MM_TO_M;
    segPts[p6 + 1] = s.p0[1] * MM_TO_M;
    segPts[p6 + 2] = s.p0[2] * MM_TO_M;
    segPts[p6 + 3] = s.p1[0] * MM_TO_M;
    segPts[p6 + 4] = s.p1[1] * MM_TO_M;
    segPts[p6 + 5] = s.p1[2] * MM_TO_M;
    segCols[p6] = s.col[0];
    segCols[p6 + 1] = s.col[1];
    segCols[p6 + 2] = s.col[2];
    segCols[p6 + 3] = s.col[0];
    segCols[p6 + 4] = s.col[1];
    segCols[p6 + 5] = s.col[2];
    const i8 = i * 8;
    for (let k = 0; k < 4; k++) {
      segIdx[i8 + k] = s.sw0.idx[k];
      segIdx[i8 + 4 + k] = s.sw1.idx[k];
      segW[i8 + k] = s.sw0.w[k];
      segW[i8 + 4 + k] = s.sw1.w[k];
    }
  }
  const restPositions = new Float32Array(segPts);
  const livePositions = new Float32Array(segPts);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(livePositions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(segCols, 3));
  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const lineSegments = new THREE.LineSegments(geom, mat);
  lineSegments.frustumCulled = false;
  lineSegments.renderOrder = 6;
  return {
    lineSegments,
    material: mat,
    restPositions,
    livePositions,
    skinIndices: segIdx,
    skinWeights: segW,
    segmentCount: segs.length,
  };
}

function createV3Material(layerId: SoraPintura3DLayerId): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: layerId === 'hair' ? 0.56 : 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const celUniforms = {
    uCelLightDir: { value: new THREE.Vector3(-0.48, 0.48, 0.73).normalize() },
    uCelShadowStrength: { value: 0.65 },
    uCelRimStrength: { value: 0.22 },
    uCelEnabled: { value: 1.0 },
  };
  mat.userData.celUniforms = celUniforms;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCelLightDir = celUniforms.uCelLightDir;
    shader.uniforms.uCelShadowStrength = celUniforms.uCelShadowStrength;
    shader.uniforms.uCelRimStrength = celUniforms.uCelRimStrength;
    shader.uniforms.uCelEnabled = celUniforms.uCelEnabled;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vS3Norm;\nvarying vec3 vS3View;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvS3Norm = normalize(mat3(modelMatrix) * objectNormal);\nvec4 s3Wp = modelMatrix * vec4(transformed, 1.0);\nvS3View = normalize(cameraPosition - s3Wp.xyz);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uCelLightDir;\nuniform float uCelShadowStrength;\nuniform float uCelRimStrength;\nuniform float uCelEnabled;\nvarying vec3 vS3Norm;\nvarying vec3 vS3View;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uCelEnabled > 0.5) {
          vec3 N = normalize(vS3Norm);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vS3View);
          vec3 L = normalize(uCelLightDir);
          float ndl = dot(N, L);
          float wrap = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          vec3 baseCol = vColor.rgb;
          float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
          float isDarkInk = 1.0 - smoothstep(0.018, 0.09, luma);
          float sh = mix(0.45, 1.15, clamp(uCelShadowStrength, 0.0, 1.0));
          float shadowAmt = clamp((1.0 - smoothstep(0.08, 0.92, wrap)) * sh * 0.72, 0.0, 0.72);
          float curveShade = mix(1.07, 0.73, shadowAmt);
          float rim = pow(1.0 - ndv, 3.0) * uCelRimStrength * (0.45 + 0.55 * wrap) * (1.0 - isDarkInk);
          vec3 outCol = baseCol * mix(1.0, curveShade, 1.0 - isDarkInk * 0.85) + vec3(0.95, 0.96, 1.0) * rim * 0.22;
          gl_FragColor.rgb = max(outCol, vec3(0.0));
        } else {
          vec3 N = normalize(vS3Norm);
          if (!gl_FrontFacing) N = -N;
          float ndl = clamp((dot(N, normalize(uCelLightDir)) + 0.55) / 1.55, 0.0, 1.0);
          gl_FragColor.rgb = vColor.rgb * mix(0.84, 1.08, ndl);
        }
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `sora_v3_true3d_${layerId}`;
  return mat;
}

// ============================================================================
// 8. PUBLIC EXPORTS
// ============================================================================

export function stepSoraPintura3DV3Rig(
  char: SoraPintura3DCharacter,
  rig: UnifiedRigState,
  timeSec: number,
  smooth: SoraPintura3DRigSmoothState,
  dt: number,
): void {
  stepSoraBaseAPoseRig(char, rig, timeSec, smooth, dt);
}

export function syncSoraPintura3DV3Lighting(
  char: SoraPintura3DCharacter,
  lighting: UnifiedLightingState,
  mode: SoraPintura3DColorMode,
): void {
  const azRad = (lighting.lightAngleDeg * Math.PI) / 180;
  const elevRad = (28 * Math.PI) / 180;
  const lx = Math.sin(azRad) * Math.cos(elevRad);
  const ly = Math.sin(elevRad);
  const lz = Math.cos(azRad) * Math.cos(elevRad);
  const enableCel = mode === 'pintado' ? 1.0 : 0.0;
  const sNorm = clamp01((lighting.shadowStrength - 0.25) / 1.35);
  for (const layer of Object.values(char.layers)) {
    const u = layer.material.userData.celUniforms;
    if (!u) continue;
    u.uCelLightDir.value.set(lx, ly, lz).normalize();
    u.uCelShadowStrength.value = sNorm;
    u.uCelRimStrength.value = 0.22;
    u.uCelEnabled.value = enableCel;
  }
}

export function applySoraPintura3DV3VisualMode(
  char: SoraPintura3DCharacter,
  mode: SoraPintura3DColorMode,
  showHair: boolean,
  showOutfit: boolean,
  showWireframe: boolean,
  showDoGInk3D: boolean,
): void {
  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    const entry = char.layers[id];
    const hasGeo = entry.vertexCount > 0;
    const vis = hasGeo && (id === 'hair' ? showHair : id === 'topOutfit' || id === 'skirtOutfit' ? showOutfit : true);
    entry.mesh.visible = vis;
    const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
    if (wireMesh) wireMesh.visible = vis && showWireframe;
    if (!hasGeo) continue;
    const src =
      mode === 'argila' ? entry.colorSets.argila
        : mode === 'zonas' || mode === 'normal' ? entry.colorSets.zonas
          : mode === 'dog' ? entry.colorSets.dog
            : mode === 'depth' ? entry.colorSets.depth
              : entry.colorSets.pintado;
    const attr = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    (attr.array as Float32Array).set(src);
    attr.needsUpdate = true;
  }
  char.inkLines.lineSegments.visible = showDoGInk3D && mode !== 'depth' && char.inkLines.segmentCount > 0;
}

export function buildSoraPintura3DV3Character(options?: {
  stage?: 'bodyOnly' | 'headAndBody' | 'fullNoHair';
}): SoraPintura3DCharacter {
  const stage = options?.stage ?? 'fullNoHair';
  const layout = buildSoraV3BoneLayout();
  const { bones, boneIndexByName, restTransforms, skeleton } = buildUniversal80BoneSkeleton(layout);
  const maps = getV3Maps();

  const rootGroup = new THREE.Group();
  rootGroup.name = 'SoraV3True3DRoot';
  rootGroup.add(bones[0]);

  // ETAPA 2: True 3D Bald Body (ZERO Monster Mash, ZERO trig circles, ZERO hair)
  const bodyTris = buildSoraV3True3DBody(layout);
  // ETAPA 3: Profile-Matched True 3D Head welded at 0.00 mm onto Neck (`Y = 1392 mm`)
  const includeHead = stage === 'headAndBody' || stage === 'fullNoHair';
  const headTris = includeHead ? buildSoraV3ProfileMatchedHead() : [];
  // ETAPA 4: Simple Panel-3 Cutout Tank Top & Denim Shorts conformed over verified 3D body (ZERO hair)
  const includeOutfit = stage === 'fullNoHair';
  const { topTris, shortsTris } = includeOutfit
    ? buildSoraV3ConformalCutoutGarments(bodyTris)
    : { topTris: [], shortsTris: [] };

  const trisByLayer: Record<SoraPintura3DLayerId, SoraV2RawTri[]> = {
    bodySkin: bodyTris,
    headFace: headTris,
    topOutfit: topTris,
    skirtOutfit: shortsTris,
    hair: [],
  };

  const zoneTintByLayer: Record<SoraPintura3DLayerId, RgbLin> = {
    bodySkin: hexToLinRgb('#f0b695'),
    headFace: hexToLinRgb('#ffd0b2'),
    topOutfit: hexToLinRgb('#3b74e0'),
    skirtOutfit: hexToLinRgb('#2f4c73'),
    hair: hexToLinRgb('#695ec2'),
  };

  const dogSegs: SkinnedDogSeg[] = [];
  const layers = {} as Record<SoraPintura3DLayerId, SoraPintura3DLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    const compiled = compileLayer({
      layerId: id,
      tris: trisByLayer[id],
      boneIndexByName,
      layout,
      maps,
      outDogSegs: dogSegs,
    });
    const material = createV3Material(id);
    const mesh = new THREE.SkinnedMesh(compiled.geometry, material);
    mesh.name = `sora_v3_${id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = compiled.geometry.getAttribute('position').count > 0;
    mesh.bind(skeleton);
    rootGroup.add(mesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: id === 'hair' ? 0x8b7ff0 : id === 'topOutfit' ? 0x3b82f6 : 0x1e293b,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const wireMesh = new THREE.SkinnedMesh(compiled.geometry, wireMat);
    wireMesh.visible = false;
    wireMesh.frustumCulled = false;
    wireMesh.renderOrder = 10;
    wireMesh.bind(skeleton);
    mesh.userData.wireMesh = wireMesh;
    rootGroup.add(wireMesh);

    const vCnt = compiled.geometry.getAttribute('position').count;
    const tCnt = vCnt / 3;
    totalVertices += vCnt;
    totalTriangles += tCnt;

    const colorsZones = new Float32Array(vCnt * 3);
    const zCol = zoneTintByLayer[id];
    for (let i = 0; i < vCnt; i++) {
      colorsZones[i * 3] = zCol[0];
      colorsZones[i * 3 + 1] = zCol[1];
      colorsZones[i * 3 + 2] = zCol[2];
    }

    layers[id] = {
      id,
      mesh,
      material,
      colorSets: {
        pintado: compiled.colorsPainted,
        argila: compiled.colorsClay,
        zonas: colorsZones,
        dog: compiled.colorsDoG,
        depth: compiled.colorsDepth,
      },
      vertexCount: vCnt,
      triangleCount: Math.round(tCnt),
    };
  }

  const inkLines = compileSkinnedDoGInkLines(dogSegs);
  rootGroup.add(inkLines.lineSegments);

  const dispose = () => {
    for (const entry of Object.values(layers)) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      const wireMesh = entry.mesh.userData.wireMesh as THREE.SkinnedMesh | undefined;
      if (wireMesh) (wireMesh.material as THREE.Material).dispose();
    }
    inkLines.lineSegments.geometry.dispose();
    inkLines.material.dispose();
  };

  return {
    rootGroup,
    skeleton,
    bones,
    boneIndexByName,
    restTransforms,
    layers,
    inkLines,
    stats: {
      boneCount: bones.length,
      totalVertices,
      totalTriangles: Math.round(totalTriangles),
      inkSegments: inkLines.segmentCount,
    },
    dispose,
  };
}

export {
  createSoraPintura3DSmoothState,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
};
