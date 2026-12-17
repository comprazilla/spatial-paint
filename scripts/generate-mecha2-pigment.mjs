#!/usr/bin/env node
/**
 * Procedural 3D Spatial Ink-Drop ("Gotas de Tinta") Generator for Tactical Humanoid Mecha V2.
 * Rebuilt 100% from scratch in canonical Experiments space (Y_FLOOR = 1092, 1 unit = 1.68/971 m)
 * using pixel-calibrated Front (0°) & Side (90°) contours, edge-preserving cleaned turnaround
 * artwork projection, sculpted anatomical armor hulls, and 360° procedural panel detailing.
 *
 * Outputs:
 *   - public/assets/experiments/mecha2-pigment.bin
 *   - public/assets/experiments/mecha2-groups.json
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_IMG = path.resolve(
  ROOT,
  'public/assets/aistudio/media-generation-gera-a-imagem-de-um-mercha-rob-0-c16d2fc6-d9c2-4a4b-98b0-7020c8a42b6d_bd183dba.webp'
);
const OUT_DIR = path.resolve(ROOT, 'public/assets/experiments');
const OUT_BIN = path.join(OUT_DIR, 'mecha2-pigment.bin');
const OUT_GROUPS = path.join(OUT_DIR, 'mecha2-groups.json');

const htmlPage = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
const Y_FLOOR = 1092;
const STEP = 1.84;
const VOXEL = 1.62;
const DROP_STD = 150;
const DROP_FINE = 114;

const LX = -0.32, LY = -0.62, LZ = 0.72;
const LLEN = Math.hypot(LX, LY, LZ);
const L = [LX / LLEN, LY / LLEN, LZ / LLEN];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hash01 = (a, b, c) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const PAL = {
  whiteHi: [244, 240, 232],
  whiteLit: [232, 226, 216],
  whiteMid: [210, 204, 194],
  whiteSide: [184, 178, 170],
  whiteShadow: [142, 137, 131],

  armorGrayLit: [158, 156, 152],
  armorGrayMid: [118, 117, 115],
  armorGrayDark: [84, 83, 82],

  frameHi: [106, 106, 110],
  frameMid: [64, 65, 69],
  frameDeep: [36, 37, 40],
  frameBlack: [20, 21, 24],

  seamLine: [48, 45, 43],
  orangeLit: [242, 148, 44],
  orangeDeep: [182, 86, 22],
  cyanCore: [185, 250, 255],
  cyanGlow: [40, 208, 245],
  pistonChrome: [184, 190, 198],
};

function shadeCeramic(nx, ny, nz, ao = 1.0, edgeGlow = 0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  let c;
  if (ny < -0.52) c = mix3(PAL.whiteLit, PAL.whiteHi, clamp(-ny, 0, 1));
  else if (ny > 0.55) c = mix3(PAL.whiteSide, PAL.whiteShadow, clamp(ny, 0, 1));
  else {
    const t = clamp(nl * 0.40 + 0.62, 0, 1);
    c = mix3(PAL.whiteShadow, PAL.whiteLit, t);
    if (Math.abs(nx) > 0.65 && nz < 0.35) c = mix3(c, PAL.whiteMid, 0.45);
  }
  if (edgeGlow > 0) c = mix3(c, PAL.whiteHi, edgeGlow * 0.38);
  else if (edgeGlow < 0) c = mix3(c, PAL.whiteShadow, -edgeGlow * 0.36);
  const f = clamp(ao, 0.52, 1.05);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

function shadeGrayArmor(nx, ny, nz, ao = 1.0, edgeGlow = 0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  const t = clamp(nl * 0.45 + 0.58, 0, 1);
  let c = mix3(PAL.armorGrayDark, PAL.armorGrayLit, t);
  if (edgeGlow > 0) c = mix3(c, PAL.whiteMid, edgeGlow * 0.32);
  else if (edgeGlow < 0) c = mix3(c, PAL.frameDeep, -edgeGlow * 0.35);
  const f = clamp(ao, 0.52, 1.05);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

function shadeFrame(nx, ny, nz, ao = 1.0, edgeGlow = 0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  const t = clamp(nl * 0.50 + 0.54, 0, 1);
  let c = mix3(PAL.frameBlack, PAL.frameMid, t);
  if (ny < -0.45) c = mix3(c, PAL.frameHi, 0.34);
  if (edgeGlow > 0) c = mix3(c, PAL.frameHi, edgeGlow * 0.40);
  else if (edgeGlow < 0) c = mix3(c, PAL.frameBlack, -edgeGlow * 0.45);
  const f = clamp(ao, 0.48, 1.06);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

function shadeChrome(nx, ny, nz, ao = 1.0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  const t = clamp(nl * 0.5 + 0.56, 0, 1);
  const c = mix3(PAL.frameHi, PAL.pistonChrome, t);
  const f = clamp(ao, 0.55, 1.08);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

function basisFromEuler(pitchX, yawY, rollZ) {
  const cx = Math.cos(pitchX), sx = Math.sin(pitchX);
  const cy = Math.cos(yawY), sy = Math.sin(yawY);
  const cz = Math.cos(rollZ), sz = Math.sin(rollZ);
  const rot = (v) => {
    const y1 = v[1] * cx - v[2] * sx;
    const z1 = v[1] * sx + v[2] * cx;
    const x1 = v[0];
    const x2 = x1 * cz - y1 * sz;
    const y2 = x1 * sz + y1 * cz;
    const z2 = z1;
    return [x2 * cy + z2 * sy, y2, -x2 * sy + z2 * cy];
  };
  return [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
}

function orthoBasis(dir) {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const ey = [dir[0] / len, dir[1] / len, dir[2] / len];
  const refZ = [0, 0, 1];
  let ex = [ey[1] * refZ[2] - ey[2] * refZ[1], ey[2] * refZ[0] - ey[0] * refZ[2], ey[0] * refZ[1] - ey[1] * refZ[0]];
  const exL = Math.hypot(ex[0], ex[1], ex[2]);
  if (exL < 1e-4) ex = [1, 0, 0];
  else ex = [ex[0] / exL, ex[1] / exL, ex[2] / exL];
  const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
  const ezL = Math.hypot(ez[0], ez[1], ez[2]) || 1;
  return [ex, ey, [ez[0] / ezL, ez[1] / ezL, ez[2] / ezL]];
}

window.runMecha2Deposit = async () => {
  const img = new Image();
  img.src = '/ref.webp';
  await img.decode();

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const rawImg = ctx.getImageData(0, 0, img.width, img.height);
  const raw = rawImg.data;
  const W = img.width, H = img.height;

  // Step 1: Edge-preserving clean + silhouette-halo removal + local-max intrinsic albedo de-shading!
  // Removes curved studio shadow mud, WebP grit, and border halo while preserving razor-sharp
  // panel seams, genuine slate-gray armor zones, amber vents, and glowing cyan optics.
  const clean = new Uint8ClampedArray(W * H * 3);
  const isBgRaw = (idx) => raw[idx] > 234 && raw[idx + 1] > 234 && raw[idx + 2] > 234;
  const lumRaw = (idx) => 0.299 * raw[idx] + 0.587 * raw[idx + 1] + 0.114 * raw[idx + 2];

  const fg = new Uint8Array(W * H);
  const rawLum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    fg[i] = isBgRaw(o) ? 0 : 1;
    rawLum[i] = fg[i] ? lumRaw(o) : 0;
  }

  const interior = new Uint8Array(W * H);
  for (let y = 3; y < H - 3; y++) {
    for (let x = 3; x < W - 3; x++) {
      const idx = y * W + x;
      if (!fg[idx]) continue;
      let ok = true;
      for (let dy = -2; dy <= 2 && ok; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!fg[(y + dy) * W + (x + dx)]) { ok = false; break; }
        }
      }
      if (ok) interior[idx] = 1;
    }
  }

  // Separable 7x7 local-max luminance (R_MAX = 3) so ONLY true 1-3px panel seams trigger dropFromHi,
  // while broad 10-20px curved armor bevels stay crisp cream-white & slate gray!
  const hMax = new Float32Array(W * H);
  const localHi = new Float32Array(W * H);
  const R_MAX = 3;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      if (!fg[row + x]) continue;
      let m = rawLum[row + x];
      const x0 = Math.max(0, x - R_MAX), x1 = Math.min(W - 1, x + R_MAX);
      for (let kx = x0; kx <= x1; kx++) {
        if (interior[row + kx] && rawLum[row + kx] > m) m = rawLum[row + kx];
      }
      hMax[row + x] = m;
    }
  }
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R_MAX), y1 = Math.min(H - 1, y + R_MAX);
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (!fg[idx]) continue;
      let m = hMax[idx];
      for (let ky = y0; ky <= y1; ky++) {
        const k = ky * W + x;
        if (fg[k] && hMax[k] > m) m = hMax[k];
      }
      localHi[idx] = m;
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o4 = i * 4;
      const o3 = i * 3;
      if (!fg[i]) {
        clean[o3] = 255; clean[o3 + 1] = 255; clean[o3 + 2] = 255;
        continue;
      }
      const r0 = raw[o4], g0 = raw[o4 + 1], b0 = raw[o4 + 2];
      const l0 = rawLum[i];
      const hi = localHi[i];

      // True vivid amber/orange vents (strict hue guard so warm cream shadows never turn orange!)
      if (r0 - b0 > 62 && (r0 - g0) > 22 && r0 > 146) {
        const c = mix3([r0, g0, b0], PAL.orangeLit, 0.50);
        clean[o3] = Math.round(c[0]); clean[o3 + 1] = Math.round(c[1]); clean[o3 + 2] = Math.round(c[2]);
        continue;
      }
      // True vivid cyan optics & thruster accents
      if (b0 - r0 > 32 && g0 > 128) {
        const c = mix3([r0, g0, b0], PAL.cyanCore, 0.45);
        clean[o3] = Math.round(c[0]); clean[o3 + 1] = Math.round(c[1]); clean[o3 + 2] = Math.round(c[2]);
        continue;
      }

      // Smooth bilateral average over neighboring interior pixels with similar luminance
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = clamp(y + dy, 0, H - 1);
        for (let dx = -2; dx <= 2; dx++) {
          const nx = clamp(x + dx, 0, W - 1);
          const ni = ny * W + nx;
          if (!fg[ni]) continue;
          if (interior[i] && !interior[ni]) continue;
          const no4 = ni * 4;
          const dl = Math.abs(rawLum[ni] - l0);
          if (dl > 22) continue;
          const w = (1.0 - dl / 24) / (1 + dx * dx + dy * dy);
          sr += raw[no4] * w; sg += raw[no4 + 1] * w; sb += raw[no4 + 2] * w; sw += w;
        }
      }
      let r = sw > 0 ? sr / sw : r0;
      let g = sw > 0 ? sg / sw : g0;
      let b = sw > 0 ? sb / sw : b0;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const dropFromHi = hi - lum;

      // Smooth continuous intrinsic albedo recovery
      if (dropFromHi > 52 && lum < 105) {
        // True crisp 1-3px dark panel line / seam / mechanical slot
        const seamT = clamp((dropFromHi - 52) / 45, 0, 1);
        const target = mix3([120, 117, 114], PAL.frameDeep, seamT);
        r = lerp(r, target[0], 0.65);
        g = lerp(g, target[1], 0.65);
        b = lerp(b, target[2], 0.65);
      } else {
        // Broad surface: smooth lift from gunmetal (lum<72) -> slate gray (72..126) -> ceramic white (>126)
        const whiteW = clamp((hi - 118) / 44, 0, 1);
        const grayW = clamp((hi - 58) / 36, 0, 1) * (1 - whiteW);
        const frameW = 1 - whiteW - grayW;
        const rel = clamp(lum / Math.max(85, hi), 0.88, 1.02);
        const tr = frameW * 48 + grayW * 136 + whiteW * 234;
        const tg = frameW * 49 + grayW * 134 + whiteW * 229;
        const tb = frameW * 53 + grayW * 131 + whiteW * 220;
        r = lerp(r, tr * rel, 0.72);
        g = lerp(g, tg * rel, 0.72);
        b = lerp(b, tb * rel, 0.72);
      }

      clean[o3] = clamp(Math.round(r), 0, 255);
      clean[o3 + 1] = clamp(Math.round(g), 0, 255);
      clean[o3 + 2] = clamp(Math.round(b), 0, 255);
    }
  }

  // Calibrated pixel-to-canonical mapping from the Front (0°) & Side (90°) turnaround sheet
  const F_CX = 564.2;
  const F_CROWN = 96;
  const F_BOT = 1055;
  const F_SCALE = (Y_FLOOR - 112) / (F_BOT - F_CROWN); // 1.0218978

  const S_CX = 1714.0;
  const S_CROWN = 100;
  const S_BOT = 1055;
  const S_SCALE = (Y_FLOOR - 112) / (S_BOT - S_CROWN); // 1.026178

  const pxClean = (x, y) => {
    const ix = clamp(Math.round(x), 0, W - 1);
    const iy = clamp(Math.round(y), 0, H - 1);
    const i = (iy * W + ix) * 3;
    return [clean[i], clean[i + 1], clean[i + 2]];
  };

  const isBgIdx = (px, py) => fg[clamp(py, 0, H - 1) * W + clamp(px, 0, W - 1)] === 0;
  const isInteriorIdx = (px, py) => interior[clamp(py, 0, H - 1) * W + clamp(px, 0, W - 1)] === 1;

  // Halo-proof sampler inside [xLo, xHi]: walks toward part center cxPx until hitting solid interior foreground
  function sampleHalfPx(pxRaw, pyRaw, cxPx, xLo, xHi) {
    const py = clamp(Math.round(pyRaw), 0, H - 1);
    let px = clamp(Math.round(pxRaw), xLo, xHi);
    const dir = cxPx >= px ? 1 : -1;
    if (isInteriorIdx(px, py)) return pxClean(px, py);
    for (let step = 1; step <= 18; step++) {
      const cand = clamp(px + dir * step, xLo, xHi);
      if (isInteriorIdx(cand, py)) return pxClean(cand, py);
    }
    for (const dy of [-2, 2, -4, 4]) {
      for (let step = 0; step <= 14; step++) {
        const cand = clamp(px + dir * step, xLo, xHi);
        if (isInteriorIdx(cand, py + dy)) return pxClean(cand, py + dy);
      }
    }
    if (!isBgIdx(px, py)) return pxClean(px, py);
    return null;
  }

  function sampleFront(x, y, centerX = 0) {
    const px = F_CX + x / F_SCALE;
    const py = F_CROWN + (y - 112) / F_SCALE;
    const cx = F_CX + centerX / F_SCALE;
    return sampleHalfPx(px, py, cx, 0, 1140);
  }

  function sampleSide(z, y, centerZ = 0) {
    const px = S_CX + z / S_SCALE;
    const py = S_CROWN + (y - 112) / S_SCALE;
    const cz = S_CX + centerZ / S_SCALE;
    return sampleHalfPx(px, py, cz, 1146, W - 1);
  }

  // Clean 360° procedural panel seams for back & inner surfaces (zero noisy staircase checkerboards)
  function proceduralBackDetail(base, x, y, z, nx, ny, nz, glow, material) {
    if (material === 'frame') return base;
    const seamY =
      Math.abs(y - 295) < 1.2 ||
      Math.abs(y - 522) < 1.2 ||
      Math.abs(y - 624) < 1.2 ||
      Math.abs(y - 692) < 1.2 ||
      Math.abs(y - 842) < 1.2 ||
      Math.abs(y - 932) < 1.2 ||
      Math.abs(y - 1038) < 1.2;
    if (seamY && Math.abs(ny) < 0.72) {
      return mix3(base, PAL.seamLine, 0.75);
    }
    if (glow > 0.2) return mix3(base, PAL.whiteHi, 0.22);
    return base;
  }

  // Unified turnaround projection color resolver per surface sample
  function projectColor(opts, material, x, y, z, nx, ny, nz, glow, fallbackFn) {
    const base = fallbackFn();
    if (!opts) return proceduralBackDetail(base, x, y, z, nx, ny, nz, glow, material);

    const s = x >= 0 ? 1 : -1;
    let cF = null;
    let wF = 0;
    const frontOk = opts.allowFront === true || (typeof opts.allowFront === 'function' && opts.allowFront(x, y, z, nx, ny, nz));
    if (frontOk && nz > 0.10) {
      const fCx = typeof opts.frontCx === 'function' ? opts.frontCx(x, y, z) : (opts.frontCx ?? 0);
      cF = sampleFront(x, y, fCx);
      if (cF) wF = clamp((nz - 0.10) / 0.38, 0, 1);
    }

    let cS = null;
    let wS = 0;
    const sideOk = opts.allowSide === true || (typeof opts.allowSide === 'function' && opts.allowSide(x, y, z, nx, ny, nz));
    if (sideOk) {
      const outward = opts.symmetricSide ? (s * nx) : Math.abs(nx);
      if (outward > 0.14) {
        const sCz = typeof opts.sideCz === 'function' ? opts.sideCz(x, y, z) : (opts.sideCz ?? 0);
        cS = sampleSide(z, y, sCz);
        if (cS) wS = clamp((outward - 0.14) / 0.38, 0, 1);
      }
    }

    const detailBase = proceduralBackDetail(base, x, y, z, nx, ny, nz, glow, material);
    let out = detailBase;
    if (cF && cS && wF > 0 && wS > 0) {
      const sum = wF + wS;
      const blended = mix3(cF, cS, wS / sum);
      const strength = clamp(Math.max(wF, wS), 0, 1);
      out = mix3(detailBase, blended, strength);
    } else if (cF && wF > 0) {
      out = mix3(detailBase, cF, wF);
    } else if (cS && wS > 0) {
      out = mix3(detailBase, cS, wS);
    }
    return [clamp(Math.round(out[0]), 0, 255), clamp(Math.round(out[1]), 0, 255), clamp(Math.round(out[2]), 0, 255)];
  }

  class InkCloudBuilder {
    constructor() {
      this.groups = new Map();
    }
    _getMap(groupName) {
      let m = this.groups.get(groupName);
      if (!m) {
        m = new Map();
        this.groups.set(groupName, m);
      }
      return m;
    }
    addDrop(groupName, x, y, z, rgb, sizeByte = DROP_STD, priority = 1) {
      const m = this._getMap(groupName);
      const ix = Math.round(x / VOXEL);
      const iy = Math.round(y / VOXEL);
      const iz = Math.round(z / VOXEL);
      const key = ix + ',' + iy + ',' + iz;
      const prev = m.get(key);
      if (!prev || priority >= prev.p) {
        m.set(key, { x, y, z, r: rgb[0], g: rgb[1], b: rgb[2], s: sizeByte, p: priority });
      }
    }
    paintQuad(groupName, p00, p10, p11, p01, colorFn, opts = {}) {
      const step = opts.step ?? STEP;
      const sizeByte = opts.sizeByte ?? DROP_STD;
      const priority = opts.priority ?? 1;
      const skip = opts.skip ?? null;
      const jitterAmt = opts.jitter ?? 0.18;

      const lenU = Math.max(
        Math.hypot(p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2]),
        Math.hypot(p11[0] - p01[0], p11[1] - p01[1], p11[2] - p01[2])
      );
      const lenV = Math.max(
        Math.hypot(p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2]),
        Math.hypot(p11[0] - p10[0], p11[1] - p10[1], p11[2] - p10[2])
      );
      const nu = Math.max(1, Math.ceil(lenU / step));
      const nv = Math.max(1, Math.ceil(lenV / step));

      let nx = opts.normal ? opts.normal[0] : 0;
      let ny = opts.normal ? opts.normal[1] : 0;
      let nz = opts.normal ? opts.normal[2] : 0;
      if (!opts.normal) {
        const ux = p10[0] - p00[0], uy = p10[1] - p00[1], uz = p10[2] - p00[2];
        const vx = p01[0] - p00[0], vy = p01[1] - p00[1], vz = p01[2] - p00[2];
        nx = uy * vz - uz * vy;
        ny = uz * vx - ux * vz;
        nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
      }

      for (let iu = 0; iu <= nu; iu++) {
        for (let iv = 0; iv <= nv; iv++) {
          const ju = iu > 0 && iu < nu ? (hash01(iu, iv, p00[0]) - 0.5) * jitterAmt : 0;
          const jv = iv > 0 && iv < nv ? (hash01(iv, iu, p00[1]) - 0.5) * jitterAmt : 0;
          const u = clamp((iu + ju) / nu, 0, 1);
          const v = clamp((iv + jv) / nv, 0, 1);
          const a0 = (1 - u) * (1 - v), a1 = u * (1 - v), a2 = u * v, a3 = (1 - u) * v;
          const x = p00[0] * a0 + p10[0] * a1 + p11[0] * a2 + p01[0] * a3;
          const y = p00[1] * a0 + p10[1] * a1 + p11[1] * a2 + p01[1] * a3;
          const z = p00[2] * a0 + p10[2] * a1 + p11[2] * a2 + p01[2] * a3;
          if (skip && skip(u, v, x, y, z)) continue;
          const rgb = colorFn(u, v, x, y, z, nx, ny, nz);
          if (rgb) this.addDrop(groupName, x, y, z, rgb, sizeByte, priority);
        }
      }
    }

    paintSculptedHull(groupName, stations, opts = {}) {
      const material = opts.material ?? 'white';
      const step = opts.step ?? STEP;
      const sizeByte = opts.sizeByte ?? DROP_STD;
      const priority = opts.priority ?? 2;
      const customColor = opts.customColor ?? null;
      const proj = opts.proj ?? null;
      const mirror = opts.mirror ?? false;

      const shadeFn = (nx, ny, nz, x, y, z, glow, tag) => {
        if (customColor) {
          const cc = customColor(x, y, z, nx, ny, nz, glow, tag);
          if (cc) return cc;
        }
        return projectColor(proj, material, x, y, z, nx, ny, nz, glow, () => {
          if (material === 'frame') return shadeFrame(nx, ny, nz, 1.0, glow);
          if (material === 'gray') return shadeGrayArmor(nx, ny, nz, 1.0, glow);
          return shadeCeramic(nx, ny, nz, 1.0, glow);
        });
      };

      const emitStationPts = (st) => {
        if (st.pts) return st.pts;
        const bx = Math.min(st.bevelX ?? 4, (st.x1 - st.x0) * 0.34);
        const bz = Math.min(st.bevelZ ?? 4, (st.z1 - st.z0) * 0.34);
        const { x0, x1, z0, z1, y } = st;
        return [
          [x0 + bx, y, z1],
          [x1 - bx, y, z1],
          [x1, y, z1 - bz],
          [x1, y, z0 + bz],
          [x1 - bx, y, z0],
          [x0 + bx, y, z0],
          [x0, y, z0 + bz],
          [x0, y, z1 - bz],
        ];
      };

      const emitHull = (signX) => {
        const rings = stations.map((st) => {
          if (st.pts) {
            return signX > 0 ? st.pts : st.pts.map(p => [-p[0], p[1], p[2]]).reverse();
          }
          const s = signX > 0 ? st : { ...st, x0: -st.x1, x1: -st.x0 };
          return emitStationPts(s);
        });

        const tags = ['front', 'chamferFR', 'right', 'chamferBR', 'back', 'chamferBL', 'left', 'chamferFL'];
        for (let i = 0; i < rings.length - 1; i++) {
          const rA = rings[i];
          const rB = rings[i + 1];
          const n = rA.length;
          for (let k = 0; k < n; k++) {
            const kn = (k + 1) % n;
            const isChamfer = n === 8 && k % 2 === 1;
            this.paintQuad(
              groupName,
              rA[k], rA[kn], rB[kn], rB[k],
              (u, v, x, y, z, nx, ny, nz) => {
                const glow = isChamfer ? 0.28 : (v < 0.03 || v > 0.97 ? -0.14 : 0);
                return shadeFn(nx, ny, nz, x, y, z, glow, tags[k % tags.length]);
              },
              {
                step: isChamfer ? Math.min(step * 0.72, 1.05) : step,
                sizeByte: isChamfer ? Math.min(180, sizeByte + 10) : sizeByte,
                priority: isChamfer ? priority + 1 : priority,
              }
            );
          }
        }

        if (!opts.openCaps) {
          for (const [r, ny, tag] of [[rings[0], -1, 'top'], [rings[rings.length - 1], 1, 'bottom']]) {
            const n = r.length;
            const cx = r.reduce((a, p) => a + p[0], 0) / n;
            const cy = r.reduce((a, p) => a + p[1], 0) / n;
            const cz = r.reduce((a, p) => a + p[2], 0) / n;
            for (let k = 0; k < n; k++) {
              const kn = (k + 1) % n;
              const a = ny < 0 ? r[kn] : r[k];
              const b = ny < 0 ? r[k] : r[kn];
              this.paintQuad(
                groupName,
                [cx, cy, cz], a, b, [cx, cy, cz],
                (u, v, x, y, z, nx, nyN, nz) => shadeFn(nx, nyN, nz, x, y, z, ny < 0 ? 0.22 : -0.22, tag),
                { step, sizeByte, priority }
              );
            }
          }
        }
      };

      emitHull(1);
      if (mirror) emitHull(-1);
    }

    paintLimbHull(groupName, p0, p1, specs, opts = {}) {
      const [ex, ey, ez] = orthoBasis([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) || 1;
      const toW = (t, lx, lz) => [
        p0[0] + ey[0] * (t * len) + ex[0] * lx + ez[0] * lz,
        p0[1] + ey[1] * (t * len) + ex[1] * lx + ez[1] * lz,
        p0[2] + ey[2] * (t * len) + ex[2] * lx + ez[2] * lz,
      ];
      const stations = specs.map((sp) => {
        if (sp.pts2d) {
          return { pts: sp.pts2d.map(([lx, lz]) => toW(sp.t, lx, lz)) };
        }
        const bx = Math.min(sp.bevelX ?? 5, (sp.x1 - sp.x0) * 0.32);
        const bz = Math.min(sp.bevelZ ?? 5, (sp.z1 - sp.z0) * 0.32);
        const { t, x0, x1, z0, z1 } = sp;
        return {
          pts: [
            toW(t, x0 + bx, z1),
            toW(t, x1 - bx, z1),
            toW(t, x1, z1 - bz),
            toW(t, x1, z0 + bz),
            toW(t, x1 - bx, z0),
            toW(t, x0 + bx, z0),
            toW(t, x0, z0 + bz),
            toW(t, x0, z1 - bz),
          ],
        };
      });
      this.paintSculptedHull(groupName, stations, opts);
    }

    paintOrientedBox(groupName, center, ex, ey, ez, hx, hy, hz, material = 'white', opts = {}) {
      const step = opts.step ?? STEP;
      const sizeByte = opts.sizeByte ?? DROP_STD;
      const priority = opts.priority ?? 2;
      const pt = (sx, sy, sz) => [
        center[0] + ex[0] * sx * hx + ey[0] * sy * hy + ez[0] * sz * hz,
        center[1] + ex[1] * sx * hx + ey[1] * sy * hy + ez[1] * sz * hz,
        center[2] + ex[2] * sx * hx + ey[2] * sy * hy + ez[2] * sz * hz,
      ];
      const shade = (n, x, y, z, glow = 0, tag = '') => {
        if (opts.customColor) {
          const c = opts.customColor(x, y, z, n[0], n[1], n[2], glow, tag);
          if (c) return c;
        }
        return projectColor(opts.proj, material, x, y, z, n[0], n[1], n[2], glow, () => {
          if (material === 'frame') return shadeFrame(n[0], n[1], n[2], opts.ao ?? 1.0, glow);
          if (material === 'gray') return shadeGrayArmor(n[0], n[1], n[2], opts.ao ?? 1.0, glow);
          return shadeCeramic(n[0], n[1], n[2], opts.ao ?? 1.0, glow);
        });
      };
      const faces = [
        ['front', pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), ez],
        ['back', pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), [-ez[0], -ez[1], -ez[2]]],
        ['left', pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), [-ex[0], -ex[1], -ex[2]]],
        ['right', pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), ex],
        ['top', pt(-1, -1, -1), pt(1, -1, -1), pt(1, -1, 1), pt(-1, -1, 1), [-ey[0], -ey[1], -ey[2]]],
        ['bottom', pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), ey],
      ];
      for (const [tag, p00, p10, p11, p01, n] of faces) {
        this.paintQuad(
          groupName,
          p00, p10, p11, p01,
          (u, v, x, y, z) => {
            const edge = Math.min(u, 1 - u, v, 1 - v);
            const glow = edge < 0.08 ? 0.30 : 0;
            return shade(n, x, y, z, glow, tag);
          },
          { normal: n, step, sizeByte, priority }
        );
      }
    }

    paintFacetedPrism(groupName, p0, p1, r0, r1, sides, material = 'frame', opts = {}) {
      const step = opts.step ?? STEP;
      const sizeByte = opts.sizeByte ?? DROP_STD;
      const priority = opts.priority ?? 2;
      const cap0 = opts.cap0 ?? true;
      const cap1 = opts.cap1 ?? true;
      const hollow1 = opts.hollow1 ?? 0;

      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const ax = [dx / len, dy / len, dz / len];
      const ref = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let ux = ax[1] * ref[2] - ax[2] * ref[1];
      let uy = ax[2] * ref[0] - ax[0] * ref[2];
      let uz = ax[0] * ref[1] - ax[1] * ref[0];
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ax[1] * uz - ax[2] * uy;
      const vy = ax[2] * ux - ax[0] * uz;
      const vz = ax[0] * uy - ax[1] * ux;

      const ringPt = (center, r, idx) => {
        const ang = (idx / sides) * Math.PI * 2 + (opts.phase ?? Math.PI / sides);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        return [
          center[0] + (ux * ca + vx * sa) * r,
          center[1] + (uy * ca + vy * sa) * r,
          center[2] + (uz * ca + vz * sa) * r,
        ];
      };

      const shade = (nx, ny, nz, x, y, z, edgeGlow = 0) => {
        if (opts.colorFn) return opts.colorFn(nx, ny, nz, edgeGlow, x, y, z);
        return projectColor(opts.proj, material, x, y, z, nx, ny, nz, edgeGlow, () => {
          if (material === 'chrome') return shadeChrome(nx, ny, nz, opts.ao ?? 1.0);
          if (material === 'white') return shadeCeramic(nx, ny, nz, opts.ao ?? 1.0, edgeGlow);
          if (material === 'gray') return shadeGrayArmor(nx, ny, nz, opts.ao ?? 1.0, edgeGlow);
          return shadeFrame(nx, ny, nz, opts.ao ?? 1.0, edgeGlow);
        });
      };

      for (let s = 0; s < sides; s++) {
        const a0 = ringPt(p0, r0, s), b0 = ringPt(p0, r0, s + 1);
        const b1 = ringPt(p1, r1, s + 1), a1 = ringPt(p1, r1, s);
        const angMid = ((s + 0.5) / sides) * Math.PI * 2 + (opts.phase ?? Math.PI / sides);
        const nx = ux * Math.cos(angMid) + vx * Math.sin(angMid);
        const ny = uy * Math.cos(angMid) + vy * Math.sin(angMid);
        const nz = uz * Math.cos(angMid) + vz * Math.sin(angMid);
        this.paintQuad(
          groupName, a0, b0, b1, a1,
          (u, v, x, y, z) => shade(nx, ny, nz, x, y, z, (u < 0.14 || u > 0.86) ? 0.22 : 0),
          { normal: [nx, ny, nz], step, sizeByte, priority }
        );
        if (cap0) {
          this.paintQuad(groupName, p0, b0, a0, p0, (u, v, x, y, z) => shade(-ax[0], -ax[1], -ax[2], x, y, z, -0.1), { normal: [-ax[0], -ax[1], -ax[2]], step, sizeByte, priority });
        }
        if (cap1 && hollow1 <= 0) {
          this.paintQuad(groupName, p1, a1, b1, p1, (u, v, x, y, z) => shade(ax[0], ax[1], ax[2], x, y, z, 0.2), { normal: ax, step, sizeByte, priority });
        } else if (cap1 && hollow1 > 0) {
          const ia1 = ringPt(p1, hollow1, s), ib1 = ringPt(p1, hollow1, s + 1);
          this.paintQuad(groupName, a1, b1, ib1, ia1, (u, v, x, y, z) => shade(ax[0], ax[1], ax[2], x, y, z, 0.5), { normal: ax, step: step * 0.78, sizeByte, priority: priority + 1 });
          const pIn = [p1[0] - ax[0] * 18, p1[1] - ax[1] * 18, p1[2] - ax[2] * 18];
          const iaIn = ringPt(pIn, hollow1 * 0.82, s), ibIn = ringPt(pIn, hollow1 * 0.82, s + 1);
          this.paintQuad(groupName, ia1, ib1, ibIn, iaIn, () => [22, 24, 28], { normal: [-nx, -ny, -nz], step: step * 0.85, sizeByte, priority: priority + 1 });
          this.paintQuad(groupName, pIn, iaIn, ibIn, pIn, () => (opts.thrusterGlow === 'cyan' ? PAL.cyanGlow : opts.thrusterGlow ? PAL.orangeLit : [12, 12, 14]), { normal: ax, step, sizeByte, priority: priority + 1 });
        }
      }
    }

    exportArrayBuffer() {
      const groupsMeta = [];
      const allDrops = [];
      for (const [name, m] of this.groups.entries()) {
        const start = allDrops.length;
        for (const d of m.values()) allDrops.push(d);
        const end = allDrops.length;
        if (end > start) groupsMeta.push([name, start, end]);
      }
      const buf = new ArrayBuffer(allDrops.length * 10);
      const dv = new DataView(buf);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < allDrops.length; i++) {
        const d = allDrops[i];
        const off = i * 10;
        dv.setInt16(off, clamp(Math.round(d.x * 16), -32768, 32767), true);
        dv.setInt16(off + 2, clamp(Math.round((Y_FLOOR - d.y) * 16), -32768, 32767), true);
        dv.setInt16(off + 4, clamp(Math.round(d.z * 16), -32768, 32767), true);
        dv.setUint8(off + 6, clamp(d.r, 0, 255));
        dv.setUint8(off + 7, clamp(d.g, 0, 255));
        dv.setUint8(off + 8, clamp(d.b, 0, 255));
        dv.setUint8(off + 9, clamp(d.s, 20, 255));
        if (d.x < minX) minX = d.x;
        if (d.x > maxX) maxX = d.x;
        if (d.y < minY) minY = d.y;
        if (d.y > maxY) maxY = d.y;
        if (d.z < minZ) minZ = d.z;
        if (d.z > maxZ) maxZ = d.z;
      }
      return { buf, groupsMeta, count: allDrops.length, bounds: { minX, maxX, minY, maxY, minZ, maxZ } };
    }
  }

  const cloud = new InkCloudBuilder();

  // ==========================================================================
  // 1. CERVICAL NECK ("Pescoço") & ANGULAR GUNDAM/TACTICAL HELMET ("Cabeça")
  // ==========================================================================
  cloud.paintFacetedPrism('Pescoço', [0, 192, 34], [0, 238, 22], 20, 24, 12, 'frame', { step: 1.25, priority: 2 });
  for (const s of [1, -1]) {
    cloud.paintFacetedPrism('Pescoço', [s * 15, 196, 48], [s * 19, 234, 42], 4.0, 4.6, 8, 'chrome', { step: 1.15, priority: 3 });
    cloud.paintFacetedPrism('Pescoço', [s * 17, 198, 14], [s * 22, 238, 8], 4.8, 5.2, 8, 'frame', { step: 1.15, priority: 3 });
  }

  const headProj = { allowFront: true, allowSide: true, symmetricSide: false, frontCx: 0, sideCz: 42 };
  const headSeamOverlay = (x, y, z, nx, ny, nz, glow) => {
    // Crisp helmet panel grooves + temple brow split
    if (nz > 0.4 && Math.abs(y - 166 + Math.abs(x) * 0.14) < 1.3 && Math.abs(x) < 38) return PAL.seamLine;
    if (Math.abs(nx) > 0.55 && Math.abs(y - 150) < 1.4 && z > -10 && z < 75) return PAL.seamLine;
    if (Math.abs(nx) > 0.65 && Math.abs(z - 36) < 1.4 && y > 132 && y < 184) return PAL.seamLine;
    return null;
  };

  // Sculpted angular helmet cranium + tapered brow overhang (clear opening for glowing visor optics)
  cloud.paintSculptedHull('Cabeça', [
    { y: 108, x0: -14, x1: 14, z0: 14, z1: 60, bevelX: 5, bevelZ: 6 },
    { y: 126, x0: -34, x1: 34, z0: -6, z1: 78, bevelX: 10, bevelZ: 10 },
    { y: 148, x0: -45, x1: 45, z0: -26, z1: 98, bevelX: 12, bevelZ: 12 },
    { y: 168, x0: -48, x1: 48, z0: -32, z1: 105, bevelX: 13, bevelZ: 11 },
    { y: 175, x0: -44, x1: 44, z0: -26, z1: 94, bevelX: 11, bevelZ: 10 },
  ], {
    material: 'white',
    step: 1.0,
    sizeByte: DROP_FINE,
    priority: 3,
    proj: headProj,
    customColor: headSeamOverlay,
  });

  // Recessed Dark Visor Cavity + Razor-Crisp Dual Cyan Optics (clearly visible Front, 3/4 & Side!)
  cloud.paintSculptedHull('Cabeça', [
    { y: 173, x0: -34, x1: 34, z0: 42, z1: 93, bevelX: 7, bevelZ: 6 },
    { y: 184, x0: -33, x1: 33, z0: 42, z1: 92, bevelX: 7, bevelZ: 6 },
    { y: 192, x0: -28, x1: 28, z0: 42, z1: 88, bevelX: 6, bevelZ: 5 },
  ], {
    material: 'frame',
    step: 0.84,
    sizeByte: DROP_FINE,
    priority: 4,
    customColor: (x, y, z, nx, ny, nz) => {
      const ax = Math.abs(x);
      if (z > 68 && (nz > 0.22 || Math.abs(nx) > 0.32)) {
        const eyeY = 183.5 - (ax - 5) * 0.16;
        if (ax >= 4.5 && ax <= 24.5 && Math.abs(y - eyeY) < 3.4) {
          return Math.abs(y - eyeY) < 1.85 ? PAL.cyanCore : PAL.cyanGlow;
        }
        if (ax > 24 && z > 66 && Math.abs(y - 182.0) < 2.4) return PAL.cyanGlow;
      }
      return PAL.frameBlack;
    },
  });

  // Sculpted Faceplate, Cheek Armor Guards & Tapered Chin
  cloud.paintSculptedHull('Cabeça', [
    { y: 184, x0: -41, x1: 41, z0: -18, z1: 93, bevelX: 11, bevelZ: 10 },
    { y: 197, x0: -32, x1: 32, z0: -2, z1: 90, bevelX: 10, bevelZ: 9 },
    { y: 208, x0: -16, x1: 16, z0: 18, z1: 82, bevelX: 6, bevelZ: 6 },
  ], {
    material: 'white',
    step: 0.98,
    sizeByte: DROP_FINE,
    priority: 2,
    proj: headProj,
    customColor: (x, y, z, nx, ny, nz) => {
      if (nz > 0.50 && Math.abs(x) < 11 && y >= 189 && y <= 208) return PAL.frameDeep;
      if (nz > 0.45 && Math.abs(x) >= 12 && Math.abs(x) <= 22 && Math.abs(y - 196) < 1.4) return PAL.seamLine;
      return null;
    },
  });

  // Helmet Central Crest Fin + Bilateral Ear Pods + Left (+X) Tall Comms Antenna
  cloud.paintSculptedHull('Cabeça', [
    { y: 94, x0: -4.2, x1: 4.2, z0: 26, z1: 52, bevelX: 1.4, bevelZ: 3 },
    { y: 112, x0: -5.5, x1: 5.5, z0: 8, z1: 70, bevelX: 1.8, bevelZ: 4 },
    { y: 150, x0: -5.0, x1: 5.0, z0: -10, z1: 88, bevelX: 1.8, bevelZ: 4 },
  ], { material: 'white', step: 1.0, sizeByte: DROP_FINE, priority: 4, proj: headProj });

  for (const s of [1, -1]) {
    cloud.paintSculptedHull('Cabeça', [
      { y: 138, x0: s > 0 ? 36 : -53, x1: s > 0 ? 53 : -36, z0: -12, z1: 22, bevelX: 4, bevelZ: 4 },
      { y: 180, x0: s > 0 ? 36 : -54, x1: s > 0 ? 54 : -36, z0: -16, z1: 24, bevelX: 4, bevelZ: 4 },
    ], { material: 'white', step: 1.0, sizeByte: DROP_FINE, priority: 4, proj: headProj });
  }
  cloud.paintFacetedPrism('Cabeça', [48, 146, 8], [60, 58, -16], 3.2, 1.3, 8, 'white', { step: 0.92, sizeByte: DROP_FINE, priority: 5, proj: headProj });
  cloud.paintFacetedPrism('Cabeça', [46, 152, 10], [51, 134, 4], 4.8, 4.0, 8, 'frame', { step: 0.92, sizeByte: DROP_FINE, priority: 5 });

  // ==========================================================================
  // 2. CHEST, ATHLETIC V-TAPER ABDOMEN & DORSAL JETPACK ("Tronco")
  // ==========================================================================
  const torsoFrontProj = { allowFront: true, allowSide: (x, y, z) => z > 52, symmetricSide: false, frontCx: 0, sideCz: 55 };

  // Recessed Thoracic Frame (tucked BEHIND sloped chest plates so no flat shelf pokes out under chin)
  cloud.paintSculptedHull('Tronco', [
    { y: 224, x0: -78, x1: 78, z0: -40, z1: 48, bevelX: 11, bevelZ: 9 },
    { y: 266, x0: -94, x1: 94, z0: -44, z1: 82, bevelX: 13, bevelZ: 11 },
    { y: 354, x0: -72, x1: 72, z0: -38, z1: 88, bevelX: 11, bevelZ: 10 },
  ], { material: 'frame', step: 1.42, priority: 1 });

  for (const s of [1, -1]) {
    cloud.paintFacetedPrism('Tronco', [s * 76, 248, -4], [s * 136, 248, -4], 25, 24, 12, 'frame', { step: 1.30, priority: 2 });
    const [cx, cy, cz] = basisFromEuler(0.20, s * 0.24, -s * 0.26);
    cloud.paintOrientedBox('Tronco', [s * 40, 222, 42], cx, cy, cz, 13, 18, 22, 'white', {
      step: 1.15, sizeByte: DROP_FINE, priority: 4, proj: torsoFrontProj,
    });
  }

  // Proud Forward-Thrust Pectoral Armor + Sternum Cockpit Wedge (z up to +160 at y=328)
  cloud.paintSculptedHull('Tronco', [
    { y: 226, x0: -32, x1: 32, z0: 46, z1: 92, bevelX: 7, bevelZ: 7 },
    { y: 268, x0: -34, x1: 34, z0: 64, z1: 124, bevelX: 7, bevelZ: 8 },
    { y: 328, x0: -28, x1: 28, z0: 68, z1: 160, bevelX: 8, bevelZ: 8 },
    { y: 366, x0: -20, x1: 20, z0: 56, z1: 132, bevelX: 6, bevelZ: 7 },
  ], { material: 'gray', step: 1.18, priority: 3, proj: torsoFrontProj });

  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    cloud.paintSculptedHull('Tronco', [
      { y: 226, x0: xMin(26, 94), x1: xMax(26, 94), z0: -36, z1: 88, bevelX: 8, bevelZ: 8 },
      { y: 268, x0: xMin(26, 108), x1: xMax(26, 108), z0: -42, z1: 122, bevelX: 9, bevelZ: 10 },
      { y: 324, x0: xMin(24, 106), x1: xMax(24, 106), z0: -42, z1: 154, bevelX: 10, bevelZ: 10 },
      { y: 352, x0: xMin(20, 96), x1: xMax(20, 96), z0: -38, z1: 142, bevelX: 9, bevelZ: 9 },
      { y: 372, x0: xMin(18, 76), x1: xMax(18, 76), z0: -34, z1: 118, bevelX: 8, bevelZ: 8 },
    ], {
      material: 'white',
      step: 1.18,
      priority: 2,
      proj: torsoFrontProj,
      customColor: (x, y, z, nx, ny, nz) => {
        // Crisp amber chest intake vents matching Front & Side orange slats
        if (nz > 0.35 && Math.abs(x) >= 44 && Math.abs(x) <= 78 && y >= 294 && y <= 316) {
          return (Math.floor((y - 294) / 4.2) % 2 === 0) ? PAL.orangeLit : PAL.frameBlack;
        }
        return null;
      },
    });
  }

  // Sleek Narrow V-Taper Articulated Waist / Abdomen (y=360..460, x=±58, z=-24..+78 — NO sticking-out black block!)
  cloud.paintSculptedHull('Tronco', [
    { y: 360, x0: -64, x1: 64, z0: -28, z1: 92, bevelX: 9, bevelZ: 9 },
    { y: 392, x0: -56, x1: 56, z0: -24, z1: 82, bevelX: 8, bevelZ: 8 },
    { y: 424, x0: -58, x1: 58, z0: -24, z1: 80, bevelX: 8, bevelZ: 8 },
    { y: 458, x0: -68, x1: 68, z0: -28, z1: 86, bevelX: 9, bevelZ: 8 },
  ], {
    material: 'frame',
    step: 1.22,
    priority: 2,
    proj: { allowFront: true, allowSide: false, frontCx: 0 },
  });
  // Layered gray abdominal core plates & bilateral waist pistons
  for (let rib = 0; rib < 3; rib++) {
    const ry = 376 + rib * 26;
    cloud.paintSculptedHull('Tronco', [
      { y: ry, x0: -32, x1: 32, z0: 44, z1: 98 - rib * 4, bevelX: 6, bevelZ: 6 },
      { y: ry + 18, x0: -28, x1: 28, z0: 44, z1: 90 - rib * 4, bevelX: 6, bevelZ: 6 },
    ], { material: 'gray', step: 1.15, priority: 3, proj: { allowFront: true, allowSide: false, frontCx: 0 } });
  }
  for (const s of [1, -1]) {
    cloud.paintFacetedPrism('Tronco', [s * 50, 366, 38], [s * 46, 452, 36], 5.5, 5.5, 8, 'frame', { step: 1.15, priority: 3 });
    cloud.paintFacetedPrism('Tronco', [s * 50, 386, 38], [s * 47, 434, 37], 3.5, 3.5, 8, 'chrome', { step: 1.10, priority: 4 });
  }

  // Sweeping Dorsal Jetpack + Twin Upper & Lower Thruster Bells ("Tronco", z=-186..-40)
  {
    const jetProj = {
      allowFront: (x, y) => y < 224 && Math.abs(x) > 48,
      allowSide: true,
      symmetricSide: false,
      frontCx: (x) => (x >= 0 ? 74 : -74),
      sideCz: -120,
    };
    const [bx, by, bz] = basisFromEuler(-0.22, 0, 0);
    cloud.paintOrientedBox('Tronco', [0, 286, -100], bx, by, bz, 44, 82, 34, 'frame', { step: 1.30, priority: 2, proj: jetProj });
    for (const s of [1, -1]) {
      cloud.paintSculptedHull('Tronco', [
        { y: 152, x0: s > 0 ? 50 : -88, x1: s > 0 ? 88 : -50, z0: -134, z1: -64, bevelX: 6, bevelZ: 7 },
        { y: 196, x0: s > 0 ? 42 : -92, x1: s > 0 ? 92 : -42, z0: -162, z1: -54, bevelX: 8, bevelZ: 8 },
        { y: 274, x0: s > 0 ? 30 : -86, x1: s > 0 ? 86 : -30, z0: -174, z1: -52, bevelX: 9, bevelZ: 9 },
        { y: 356, x0: s > 0 ? 26 : -78, x1: s > 0 ? 78 : -26, z0: -162, z1: -58, bevelX: 8, bevelZ: 8 },
        { y: 404, x0: s > 0 ? 32 : -68, x1: s > 0 ? 68 : -32, z0: -146, z1: -84, bevelX: 7, bevelZ: 7 },
      ], { material: 'white', step: 1.22, priority: 3, proj: jetProj });

      cloud.paintFacetedPrism(
        'Tronco',
        [s * 40, 206, -122],
        [s * 44, 162, -172],
        16, 20, 14,
        'frame',
        { step: 1.15, priority: 4, cap1: true, hollow1: 13, thrusterGlow: 'cyan', proj: jetProj }
      );
      cloud.paintFacetedPrism(
        'Tronco',
        [s * 42, 248, -136],
        [s * 46, 210, -182],
        15, 19, 14,
        'frame',
        { step: 1.15, priority: 4, cap1: true, hollow1: 12, thrusterGlow: 'cyan', proj: jetProj }
      );
      cloud.paintFacetedPrism(
        'Tronco',
        [s * 40, 326, -126],
        [s * 44, 366, -162],
        12, 15, 12,
        'frame',
        { step: 1.18, priority: 4, cap1: true, hollow1: 9, thrusterGlow: true, proj: jetProj }
      );
    }
  }

  // ==========================================================================
  // 3. PELVIS CORE & SCULPTED ANTI-COLLISION SKIRTS ("Pelve", "Saia · frente/lado/tras")
  // ==========================================================================
  const pelvisProj = { allowFront: true, allowSide: (x, y, z) => z > 58, symmetricSide: false, frontCx: 0, sideCz: 112 };

  cloud.paintSculptedHull('Pelve', [
    { y: 454, x0: -86, x1: 86, z0: -38, z1: 78, bevelX: 10, bevelZ: 9 },
    { y: 515, x0: -88, x1: 88, z0: -40, z1: 84, bevelX: 10, bevelZ: 9 },
    { y: 558, x0: -42, x1: 42, z0: -36, z1: 62, bevelX: 8, bevelZ: 8 },
  ], { material: 'frame', step: 1.35, priority: 1 });

  for (const s of [1, -1]) {
    cloud.paintFacetedPrism('Pelve', [s * 32, 540, 18], [s * 88, 540, 18], 24, 24, 12, 'frame', { step: 1.28, priority: 2 });
  }

  cloud.paintSculptedHull('Pelve', [
    { y: 454, x0: -28, x1: 28, z0: 64, z1: 120, bevelX: 7, bevelZ: 7 },
    { y: 515, x0: -24, x1: 24, z0: 68, z1: 158, bevelX: 8, bevelZ: 7 },
    { y: 576, x0: -15, x1: 15, z0: 6, z1: 122, bevelX: 6, bevelZ: 6 },
  ], { material: 'white', step: 1.16, priority: 3, proj: pelvisProj });

  cloud.paintSculptedHull('Pelve', [
    { y: 458, x0: -24, x1: 24, z0: -68, z1: -36, bevelX: 6, bevelZ: 6 },
    { y: 552, x0: -18, x1: 18, z0: -64, z1: -32, bevelX: 6, bevelZ: 6 },
  ], { material: 'white', step: 1.25, priority: 2 });

  // Hinged Front Skirt Tassets ("Saia · frente")
  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    cloud.paintSculptedHull('Saia · frente', [
      { y: 468, x0: xMin(26, 96), x1: xMax(26, 96), z0: 78, z1: 128, bevelX: 7, bevelZ: 6 },
      { y: 516, x0: xMin(28, 110), x1: xMax(28, 110), z0: 84, z1: 146, bevelX: 8, bevelZ: 7 },
      { y: 574, x0: xMin(34, 114), x1: xMax(34, 114), z0: 74, z1: 132, bevelX: 8, bevelZ: 7 },
      { y: 598, x0: xMin(44, 102), x1: xMax(44, 102), z0: 68, z1: 112, bevelX: 7, bevelZ: 6 },
    ], {
      material: 'white',
      step: 1.18,
      priority: 3,
      proj: { allowFront: true, allowSide: (x, y, z) => z > 84, symmetricSide: true, frontCx: s * 72, sideCz: 116 },
    });
  }

  // Sleek Tapered Layered Hip Side Skirts ("Saia · lado") — eliminates ugly square box!
  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    cloud.paintSculptedHull('Saia · lado', [
      { y: 466, x0: xMin(96, 122), x1: xMax(96, 122), z0: -22, z1: 42, bevelX: 6, bevelZ: 7 },
      { y: 526, x0: xMin(108, 136), x1: xMax(108, 136), z0: -26, z1: 48, bevelX: 7, bevelZ: 8 },
      { y: 576, x0: xMin(114, 138), x1: xMax(114, 138), z0: -20, z1: 38, bevelX: 6, bevelZ: 7 },
      { y: 604, x0: xMin(118, 134), x1: xMax(118, 134), z0: -12, z1: 24, bevelX: 5, bevelZ: 6 },
    ], {
      material: 'white',
      step: 1.16,
      priority: 3,
      proj: { allowFront: true, allowSide: true, symmetricSide: true, frontCx: s * 124, sideCz: 14 },
      customColor: (x, y, z, nx, ny, nz) => {
        if (Math.abs(y - 524) < 1.6 && s * nx > 0.35) return PAL.seamLine;
        if (y > 570 && z > 10 && s * nx > 0.4 && Math.abs(y - 578) < 3.5) return PAL.orangeLit;
        return null;
      },
    });
  }

  // Hinged Rear Skirt Thruster Flaps ("Saia · tras")
  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    cloud.paintSculptedHull('Saia · tras', [
      { y: 470, x0: xMin(22, 92), x1: xMax(22, 92), z0: -78, z1: -38, bevelX: 7, bevelZ: 6 },
      { y: 538, x0: xMin(24, 100), x1: xMax(24, 100), z0: -88, z1: -44, bevelX: 8, bevelZ: 7 },
      { y: 604, x0: xMin(34, 92), x1: xMax(34, 92), z0: -80, z1: -48, bevelX: 7, bevelZ: 6 },
    ], {
      material: 'white',
      step: 1.18,
      priority: 3,
      proj: { allowFront: false, allowSide: true, symmetricSide: true, sideCz: -64 },
    });
  }

  // ==========================================================================
  // 4. WINGED PAULDRONS, A-POSE ARMS, LEFT BUCKLER & 5-FINGER HANDS
  //    Shoulder [154, 248, -4] -> Elbow [192, 405, -24] -> Wrist [218, 558, +32]
  // ==========================================================================
  const HAND_RAILS = [
    [[14, 18, 12], [11, 34, 20], [3, 47, 23], [-3, 56, 20]],
    [[15, 34, 10], [13, 52, 12], [5, 65, 9], [-2, 71, 4]],
    [[14, 36, 0], [12, 56, 2], [3, 69, -1], [-4, 75, -5]],
    [[12, 35, -10], [9, 54, -8], [2, 66, -10], [-4, 71, -14]],
    [[10, 32, -19], [6, 48, -17], [0, 59, -19], [-5, 64, -21]],
  ];

  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    const sh = [s * 154, 248, -4];
    const el = [s * 192, 405, -24];
    const wr = [s * 218, 558, 32];

    const shProj = { allowFront: true, allowSide: true, symmetricSide: true, frontCx: s * 175, sideCz: -4 };

    cloud.paintFacetedPrism('Braços · ombro', [s * 106, 248, -4], [s * 172, 248, -4], 24, 24, 12, 'frame', { step: 1.24, priority: 2 });
    {
      const [ux, uy, uz] = basisFromEuler(0, 0, -s * 0.42);
      cloud.paintOrientedBox('Braços · ombro', [s * 168, 266, -4], ux, uy, uz, 22, 12, 30, 'frame', { step: 1.20, priority: 2 });
    }

    cloud.paintSculptedHull('Braços · ombro', [
      { y: 168, x0: xMin(174, 188), x1: xMax(174, 188), z0: -30, z1: 28, bevelX: 4, bevelZ: 6 },
      { y: 190, x0: xMin(160, 204), x1: xMax(160, 204), z0: -42, z1: 40, bevelX: 7, bevelZ: 8 },
      { y: 212, x0: xMin(116, 228), x1: xMax(116, 228), z0: -52, z1: 52, bevelX: 10, bevelZ: 10 },
      { y: 234, x0: xMin(104, 236), x1: xMax(104, 236), z0: -56, z1: 56, bevelX: 10, bevelZ: 10 },
      { y: 256, x0: xMin(124, 220), x1: xMax(124, 220), z0: -46, z1: 46, bevelX: 9, bevelZ: 9 },
    ], { material: 'white', step: 1.14, sizeByte: DROP_FINE, priority: 3, proj: shProj });

    cloud.paintFacetedPrism('Braços · ombro', sh, el, 19, 17, 10, 'frame', { step: 1.22, priority: 2 });
    cloud.paintLimbHull('Braços · ombro', sh, el, [
      { t: 0.14, x0: -23, x1: 23, z0: -22, z1: 22, bevelX: 6, bevelZ: 6 },
      { t: 0.50, x0: -24, x1: 24, z0: -23, z1: 23, bevelX: 6, bevelZ: 6 },
      { t: 0.86, x0: -20, x1: 20, z0: -20, z1: 20, bevelX: 5, bevelZ: 5 },
    ], {
      material: 'white',
      step: 1.20,
      priority: 3,
      proj: { allowFront: true, allowSide: true, symmetricSide: true, frontCx: s * 174, sideCz: -16 },
    });

    cloud.paintFacetedPrism('Braços · antebraço', [el[0] - s * 20, el[1], el[2]], [el[0] + s * 20, el[1], el[2]], 19, 19, 12, 'frame', { step: 1.18, priority: 3 });

    const faProj = {
      allowFront: true,
      allowSide: s === 1,
      symmetricSide: false,
      frontCx: s * 208,
      sideCz: 4,
    };
    cloud.paintLimbHull('Braços · antebraço', el, wr, [
      { t: 0.04, x0: -21, x1: 21, z0: -22, z1: 22, bevelX: 6, bevelZ: 6 },
      { t: 0.40, x0: -25, x1: 25, z0: -27, z1: 26, bevelX: 7, bevelZ: 7 },
      { t: 0.78, x0: -22, x1: 22, z0: -22, z1: 22, bevelX: 6, bevelZ: 6 },
      { t: 0.98, x0: -17, x1: 17, z0: -17, z1: 17, bevelX: 5, bevelZ: 5 },
    ], { material: 'white', step: 1.16, priority: 3, proj: faProj });

    if (s === 1) {
      cloud.paintLimbHull('Braços · antebraço', [198, 354, -22], [226, 534, 24], [
        { t: 0.0, x0: 14, x1: 34, z0: -28, z1: 8, bevelX: 5, bevelZ: 5 },
        { t: 0.25, x0: 18, x1: 45, z0: -38, z1: 15, bevelX: 6, bevelZ: 7 },
        { t: 0.65, x0: 18, x1: 45, z0: -36, z1: 14, bevelX: 6, bevelZ: 7 },
        { t: 1.0, x0: 14, x1: 32, z0: -22, z1: 6, bevelX: 5, bevelZ: 5 },
      ], {
        material: 'gray',
        step: 1.14,
        priority: 4,
        proj: { allowFront: true, allowSide: true, symmetricSide: false, frontCx: 238, sideCz: -4 },
      });
    }

    // Mechanical Palm & Crisp White Dorsal Hand Armor ("Braços · mãos")
    const handProj = { allowFront: true, allowSide: s === 1, symmetricSide: false, frontCx: s * 214, sideCz: 32 };
    cloud.paintFacetedPrism('Braços · mãos', wr, [wr[0], wr[1] + 14, wr[2] + 2], 14, 15, 10, 'frame', { step: 0.90, priority: 3 });
    cloud.paintSculptedHull('Braços · mãos', [
      { y: wr[1] + 8, x0: xMin(202, 234), x1: xMax(202, 234), z0: wr[2] - 18, z1: wr[2] + 18, bevelX: 5, bevelZ: 5 },
      { y: wr[1] + 40, x0: xMin(202, 234), x1: xMax(202, 234), z0: wr[2] - 20, z1: wr[2] + 18, bevelX: 5, bevelZ: 5 },
    ], {
      material: 'frame',
      step: 0.86,
      sizeByte: DROP_STD,
      priority: 3,
      proj: handProj,
      customColor: (x, y, z, nx, ny, nz) => {
        // White armored knuckle plate on outer/back/top dorsal face
        if (s * nx > 0.35 || nz < -0.35 || ny < -0.45) return shadeCeramic(nx, ny, nz, 1.0, 0.15);
        return null;
      },
    });

    for (let fi = 0; fi < HAND_RAILS.length; fi++) {
      const pts = HAND_RAILS[fi];
      for (let seg = 0; seg < pts.length - 1; seg++) {
        const a = [wr[0] + s * pts[seg][0], wr[1] + pts[seg][1], wr[2] + pts[seg][2]];
        const b = [wr[0] + s * pts[seg + 1][0], wr[1] + pts[seg + 1][1], wr[2] + pts[seg + 1][2]];
        const r0 = fi === 0 ? 5.6 : 4.6 - seg * 0.4;
        const r1 = fi === 0 ? 4.8 - seg * 0.4 : 4.1 - seg * 0.4;
        cloud.paintFacetedPrism(
          'Dedo · mãos',
          a, b, r0, r1, 8,
          seg === 0 ? 'white' : 'frame',
          { step: 0.82, sizeByte: DROP_FINE + 14, priority: 4 }
        );
      }
    }
  }

  // ==========================================================================
  // 5. SLEEK SCULPTED A-STANCE LEGS, KNEE COWLS, CALF FINS & TAPERED BOOTS
  //    Hip [86, 540, +18] -> Knee [122, 756, +12] -> Ankle [165, 1020, +6]
  //    (Tapered inner clearances so NO bulky flat gray inner wall ever appears!)
  // ==========================================================================
  for (const s of [1, -1]) {
    const xMin = (a, b) => (s > 0 ? a : -b);
    const xMax = (a, b) => (s > 0 ? b : -a);
    const hip = [s * 86, 540, 18];
    const knee = [s * 122, 756, 12];
    const ankle = [s * 165, 1020, 6];

    // --- THIGH ("Pernas · coxa", y = 538..756) ---
    cloud.paintFacetedPrism('Pernas · coxa', hip, knee, 30, 28, 12, 'frame', { step: 1.35, priority: 1 });
    cloud.paintFacetedPrism('Pernas · coxa', [s * 84, 756, 12], [s * 160, 756, 12], 30, 30, 14, 'frame', { step: 1.26, priority: 2 });

    const thighProj = {
      allowFront: true,
      allowSide: true,
      symmetricSide: true,
      frontCx: (x, y) => s * lerp(86, 122, clamp((y - 540) / 216, 0, 1)),
      sideCz: 22,
    };
    cloud.paintSculptedHull('Pernas · coxa', [
      { y: 540, x0: xMin(44, 132), x1: xMax(44, 132), z0: -26, z1: 78, bevelX: 11, bevelZ: 10 },
      { y: 618, x0: xMin(48, 142), x1: xMax(48, 142), z0: -28, z1: 88, bevelX: 12, bevelZ: 12 },
      { y: 696, x0: xMin(64, 156), x1: xMax(64, 156), z0: -30, z1: 92, bevelX: 12, bevelZ: 11 },
      { y: 748, x0: xMin(74, 166), x1: xMax(74, 166), z0: -32, z1: 78, bevelX: 10, bevelZ: 10 },
    ], { material: 'white', step: 1.20, priority: 2, proj: thighProj });

    // --- KNEE COWL + SLEEK CONTOURED SHIN + CALF FIN ("Pernas · canela") ---
    const shinProj = {
      allowFront: true,
      allowSide: true,
      symmetricSide: true,
      frontCx: (x, y) => s * lerp(122, 165, clamp((y - 756) / 264, 0, 1)),
      sideCz: 4,
    };

    cloud.paintFacetedPrism('Pernas · canela', knee, ankle, 26, 22, 12, 'frame', { step: 1.35, priority: 1 });

    // Angular Knee Armor Cowl (y = 708..810)
    cloud.paintSculptedHull('Pernas · canela', [
      { y: 708, x0: xMin(84, 156), x1: xMax(84, 156), z0: 36, z1: 98, bevelX: 9, bevelZ: 8 },
      { y: 748, x0: xMin(74, 170), x1: xMax(74, 170), z0: 32, z1: 110, bevelX: 11, bevelZ: 9 },
      { y: 802, x0: xMin(78, 176), x1: xMax(78, 176), z0: 18, z1: 92, bevelX: 10, bevelZ: 8 },
    ], { material: 'white', step: 1.18, priority: 3, proj: shinProj });

    // Sleek Contoured Shin Greave (tapered inner/rear clearance — width ~84..96, depth ~104, NO 174-unit slab!)
    cloud.paintSculptedHull('Pernas · canela', [
      { y: 760, x0: xMin(74, 174), x1: xMax(74, 174), z0: -48, z1: 78, bevelX: 12, bevelZ: 12 },
      { y: 818, x0: xMin(78, 188), x1: xMax(78, 188), z0: -56, z1: 78, bevelX: 14, bevelZ: 13 },
      { y: 886, x0: xMin(96, 184), x1: xMax(96, 184), z0: -46, z1: 60, bevelX: 12, bevelZ: 11 },
      { y: 954, x0: xMin(112, 198), x1: xMax(112, 198), z0: -42, z1: 66, bevelX: 12, bevelZ: 11 },
      { y: 1004, x0: xMin(118, 212), x1: xMax(118, 212), z0: -44, z1: 74, bevelX: 12, bevelZ: 11 },
    ], { material: 'white', step: 1.18, priority: 2, proj: shinProj });

    // Outer Ankle Flare Shield Plate (distinct silhouette flare seen in Front view at x=±182..226)
    cloud.paintSculptedHull('Pernas · canela', [
      { y: 942, x0: xMin(172, 206), x1: xMax(172, 206), z0: -26, z1: 38, bevelX: 6, bevelZ: 6 },
      { y: 988, x0: xMin(178, 224), x1: xMax(178, 224), z0: -34, z1: 44, bevelX: 7, bevelZ: 7 },
      { y: 1012, x0: xMin(172, 218), x1: xMax(172, 218), z0: -28, z1: 36, bevelX: 6, bevelZ: 6 },
    ], { material: 'white', step: 1.16, priority: 3, proj: shinProj });

    // Swept-Back Calf Thruster Pod & Diagonal Tail Fin (preserves crisp Side air gap behind Achilles)
    cloud.paintSculptedHull('Pernas · canela', [
      { y: 780, x0: xMin(100, 156), x1: xMax(100, 156), z0: -86, z1: -36, bevelX: 9, bevelZ: 8 },
      { y: 838, x0: xMin(104, 158), x1: xMax(104, 158), z0: -108, z1: -44, bevelX: 10, bevelZ: 9 },
      { y: 902, x0: xMin(112, 156), x1: xMax(112, 156), z0: -119, z1: -66, bevelX: 9, bevelZ: 8 },
      { y: 948, x0: xMin(120, 152), x1: xMax(120, 152), z0: -108, z1: -76, bevelX: 7, bevelZ: 6 },
    ], {
      material: 'gray',
      step: 1.16,
      priority: 3,
      proj: { allowFront: false, allowSide: true, symmetricSide: true, sideCz: -88 },
    });
    cloud.paintFacetedPrism(
      'Pernas · canela',
      [s * 134, 878, -80],
      [s * 136, 920, -108],
      10, 12, 10,
      'frame',
      { step: 1.15, priority: 4, cap1: true, hollow1: 7.5, thrusterGlow: true }
    );

    // --- SLEEK TAPERED ARMORED BOOT ("Pés", y = 996..1092) ---
    // Built as separate tapered Heel Spur + Ankle Collar + Sloped Forefoot Toe Guard
    // so there is NEVER a flat rectangular wall sticking inward between the feet!
    const footProj = {
      allowFront: true,
      allowSide: true,
      symmetricSide: true,
      frontCx: s * 168,
      sideCz: 28,
    };
    cloud.paintFacetedPrism('Pés', [s * 132, 1020, 6], [s * 198, 1020, 6], 20, 20, 12, 'frame', { step: 1.24, priority: 2 });

    // Ankle Collar Armor (tight around ankle)
    cloud.paintSculptedHull('Pés', [
      { y: 996, x0: xMin(122, 212), x1: xMax(122, 212), z0: -48, z1: 68, bevelX: 11, bevelZ: 10 },
      { y: 1028, x0: xMin(124, 214), x1: xMax(124, 214), z0: -54, z1: 82, bevelX: 11, bevelZ: 10 },
      { y: 1054, x0: xMin(128, 218), x1: xMax(128, 218), z0: -52, z1: 92, bevelX: 11, bevelZ: 10 },
    ], { material: 'white', step: 1.16, priority: 3, proj: footProj });

    // Sloped Tapered Forefoot & Toe Guard (sleek forward taper down to floor)
    cloud.paintSculptedHull('Pés', [
      { y: 1022, x0: xMin(134, 198), x1: xMax(134, 198), z0: 44, z1: 112, bevelX: 10, bevelZ: 9 },
      { y: 1052, x0: xMin(130, 208), x1: xMax(130, 208), z0: 48, z1: 142, bevelX: 11, bevelZ: 9 },
      { y: 1072, x0: xMin(132, 212), x1: xMax(132, 212), z0: 48, z1: 156, bevelX: 11, bevelZ: 9 },
    ], { material: 'white', step: 1.16, priority: 3, proj: footProj });

    // Narrow Sleek Heel Guard Spur (z = -96..-34, width only 66 units, beveled)
    cloud.paintSculptedHull('Pés', [
      { y: 1018, x0: xMin(136, 196), x1: xMax(136, 196), z0: -80, z1: -34, bevelX: 9, bevelZ: 8 },
      { y: 1068, x0: xMin(132, 206), x1: xMax(132, 206), z0: -96, z1: -32, bevelX: 10, bevelZ: 8 },
    ], { material: 'white', step: 1.18, priority: 3, proj: footProj });

    // Segmented Dark Mechanical Traction Sole flush at Y_FLOOR = 1092!
    cloud.paintSculptedHull('Pés', [
      { y: 1066, x0: xMin(128, 214), x1: xMax(128, 214), z0: -98, z1: 158, bevelX: 12, bevelZ: 10 },
      { y: Y_FLOOR, x0: xMin(126, 218), x1: xMax(126, 218), z0: -100, z1: 160, bevelX: 12, bevelZ: 10 },
    ], { material: 'frame', step: 1.18, priority: 4, proj: footProj });
  }

  const { buf, groupsMeta, count, bounds } = cloud.exportArrayBuffer();
  await fetch('/save-bin', { method: 'POST', body: buf });
  await fetch('/save-groups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(groupsMeta) });
  return { count, groupCount: groupsMeta.length, bounds };
};
</script>
</body>
</html>`;

async function main() {
  const imgBytes = fs.readFileSync(SRC_IMG);
  let binBuf = null;
  let groupsText = null;

  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage);
    } else if (req.url === '/ref.webp') {
      res.writeHead(200, { 'content-type': 'image/webp' });
      res.end(imgBytes);
    } else if (req.url === '/save-bin' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        binBuf = Buffer.concat(chunks);
        res.writeHead(200);
        res.end('ok');
      });
    } else if (req.url === '/save-groups' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        groupsText = Buffer.concat(chunks).toString('utf8');
        res.writeHead(200);
        res.end('ok');
      });
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await execFileAsync('npx', ['playwright-cli', 'open', `http://127.0.0.1:${port}/`]);
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runMecha2Deposit()'], {
      encoding: 'utf8',
    });
    console.log(stdout.trim());
    if (!binBuf || !groupsText) throw new Error('Mecha2 deposit worker did not upload binary or groups JSON');
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(OUT_BIN, binBuf);
    fs.writeFileSync(OUT_GROUPS, groupsText);
    console.log(`Wrote ${OUT_BIN} (${(binBuf.length / 1024 / 1024).toFixed(2)} MB) & ${OUT_GROUPS}`);
  } finally {
    try {
      await execFileAsync('npx', ['playwright-cli', 'close']);
    } catch {}
    fs.rmSync(path.resolve(ROOT, '.playwright-cli'), { recursive: true, force: true });
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
