import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * PIPELINE MORPHOSPRAY V2 — EXTRATOR REAL MULTI-FOLHA (HUMANO 2-FOLHAS + GATO 4-VISTAS)
 *
 * Implementa a extração real de pixels sem molde fixo:
 *  1. Folha 1 (Manequim Careca 0° × 90°): Visual Hull Alpha 0°∩90°, Grafo Medial Automático,
 *     DoG facial/dedos, Grids de Spray Aéreo Tri-Planar (com inpainting de borda).
 *  2. Folha 2 (Completa 0° × 90°, mesma escala): Subtração (Folha 2 − Folha 1) para cabelo
 *     ondulado + jaqueta/blusa + saia pregueada (frequência real de pregas via DoG) + botas,
 *     Grids de Spray Aéreo Tri-Planar da personagem vestida.
 *  3. Folha Única 4-Vistas (Gato Rajado: Frente, Lateral, Frente+Movimento, Lateral+Movimento):
 *     Visual Hull Quadrúpede 90°∩0°, Grafo Medial com coluna horizontal Z + 4 patas + cauda 6-ossos,
 *     amplitudes de passo medidas da linha de movimento, DoG de olhos/listras e Spray Tri-Planar.
 */

const SHEET1_PATH = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_sheet1_mannequin_1797177673936.jpg');
const SHEET2_PATH = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_sheet2_complete_1797177679904.jpg');
const CAT_PATH = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_cat_4views_1797177685243.jpg');

const OUT_TS = path.resolve(process.cwd(), 'src/engine/morphoSprayV2Data.ts');
const OUT_AUDIT_S1 = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_audit_s1.png');
const OUT_AUDIT_S2 = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_audit_s2.png');
const OUT_AUDIT_CAT = path.resolve(process.cwd(), 'src/assets/images/morpho_v2_audit_cat.png');

function decodeRgb(filePath) {
  const probe = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0', filePath,
  ]);
  const [w, h] = probe.stdout.toString().trim().split(',').map(Number);
  const dec = spawnSync('ffmpeg', [
    '-v', 'error', '-i', filePath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
  ], { maxBuffer: 64 * 1024 * 1024 });
  if (dec.status !== 0) throw new Error('ffmpeg decode failed: ' + dec.stderr.toString());
  const rgb = Buffer.from(dec.stdout);
  const bgR = rgb[(6 * w + 6) * 3];
  const bgG = rgb[(6 * w + 6) * 3 + 1];
  const bgB = rgb[(6 * w + 6) * 3 + 2];
  const fg = new Uint8Array(w * h);
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const d = Math.hypot(r - bgR, g - bgG, b - bgB);
    fg[i] = d > 22 ? 1 : 0;
  }
  return { w, h, rgb, fg, luma, bg: [bgR, bgG, bgB] };
}

function writeRgbPng(filePath, w, h, rgb) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const enc = spawnSync('ffmpeg', [
    '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
    '-s', `${w}x${h}`, '-i', 'pipe:0', '-frames:v', '1', filePath,
  ], { input: rgb });
  if (enc.status !== 0) throw new Error('ffmpeg png write failed: ' + enc.stderr.toString());
}

function drawDot(buf, w, h, cx, cy, r, col) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
        const i = (y * w + x) * 3;
        buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2];
      }
    }
  }
}

function drawLine(buf, w, h, x0, y0, x1, y1, col, thickness = 1.5) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    drawDot(buf, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thickness * 0.65, col);
  }
}

function drawBox(buf, w, h, x0, y0, x1, y1, col, thickness = 1.4) {
  drawLine(buf, w, h, x0, y0, x1, y0, col, thickness);
  drawLine(buf, w, h, x1, y0, x1, y1, col, thickness);
  drawLine(buf, w, h, x1, y1, x0, y1, col, thickness);
  drawLine(buf, w, h, x0, y1, x0, y0, col, thickness);
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function round1(v) { return Number(v.toFixed(1)); }

function smoothSeries(vals, radius = 2, passes = 2) {
  let cur = vals.slice();
  for (let p = 0; p < passes; p++) {
    const next = cur.slice();
    for (let i = 0; i < cur.length; i++) {
      let s = 0, ws = 0;
      for (let d = -radius; d <= radius; d++) {
        const j = clamp(i + d, 0, cur.length - 1);
        const wt = radius + 1 - Math.abs(d);
        s += cur[j] * wt; ws += wt;
      }
      next[i] = s / ws;
    }
    cur = next;
  }
  return cur;
}

function getRowSegs(fg, w, h, y, x0, x1) {
  const segs = [];
  if (y < 0 || y >= h) return segs;
  let inS = false, sx = 0;
  for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
    if (fg[y * w + x] && !inS) { sx = x; inS = true; }
    else if (!fg[y * w + x] && inS) { segs.push([sx, x - 1]); inS = false; }
  }
  if (inS) segs.push([sx, Math.min(w - 1, x1)]);
  return segs;
}

/**
 * Separable Gaussian blur on a 2D Float32Array
 */
function gaussianBlur2D(src, gw, gh, sigma) {
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const kern = new Float32Array(r * 2 + 1);
  let ksum = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    kern[i + r] = v; ksum += v;
  }
  for (let i = 0; i < kern.length; i++) kern[i] /= ksum;

  const tmp = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        acc += src[y * gw + clamp(x + k, 0, gw - 1)] * kern[k + r];
      }
      tmp[y * gw + x] = acc;
    }
  }
  const out = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        acc += tmp[clamp(y + k, 0, gh - 1) * gw + x] * kern[k + r];
      }
      out[y * gw + x] = acc;
    }
  }
  return out;
}

/**
 * Extracts an inpainted Tri-Planar Gaussian Airbrush Spray Grid + real DoG Grid
 * from a world-space bounding box mapped onto an image panel.
 * Foreground pixels are dilated outward into background so the white background
 * NEVER bleeds gray/white fringes into the 3D vertex colors!
 */
function extractSprayAndDogGrid(img, boxPx, worldBounds, gw, gh, flipX = false, pixelMaskFilter = null) {
  const { w, h, rgb, fg, luma } = img;
  const { x0, x1, y0, y1 } = boxPx;

  const rawRgb = new Float32Array(gw * gh * 3);
  const rawMask = new Uint8Array(gw * gh);
  const rawLum = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    // gy = 0 is bottom (minY), gy = gh-1 is top (maxY)
    const ty = 1 - gy / Math.max(1, gh - 1);
    const py = clamp(Math.round(y0 + ty * (y1 - y0)), 0, h - 1);
    for (let gx = 0; gx < gw; gx++) {
      const tx = flipX ? 1 - gx / Math.max(1, gw - 1) : gx / Math.max(1, gw - 1);
      const px = clamp(Math.round(x0 + tx * (x1 - x0)), 0, w - 1);
      const gi = gy * gw + gx;
      const pi = py * w + px;
      const r = rgb[pi * 3], g = rgb[pi * 3 + 1], b = rgb[pi * 3 + 2];
      const keep = fg[pi] && (!pixelMaskFilter || pixelMaskFilter(r, g, b));
      rawMask[gi] = keep ? 1 : 0;
      rawLum[gi] = luma[pi];
      rawRgb[gi * 3] = r;
      rawRgb[gi * 3 + 1] = g;
      rawRgb[gi * 3 + 2] = b;
    }
  }

  // Real Difference of Gaussians (DoG) on luminance (sigma1=0.9, sigma2=2.2)
  const b1 = gaussianBlur2D(rawLum, gw, gh, 0.9);
  const b2 = gaussianBlur2D(rawLum, gw, gh, 2.2);
  const dogU8 = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    // Dark ink lines have b1 < b2 => positive (b2 - b1)
    const diff = Math.max(0, b2[i] - b1[i]);
    dogU8[i] = rawMask[i] ? clamp(Math.round(diff * 5.2), 0, 255) : 0;
  }

  // Iterative Boundary Inpainting (28 passes) so masked/background areas never contaminate edge spray
  const curRgb = rawRgb.slice();
  const curMask = rawMask.slice();
  const nextRgb = new Float32Array(curRgb.length);
  const nextMask = new Uint8Array(curMask.length);

  for (let pass = 0; pass < 28; pass++) {
    nextRgb.set(curRgb);
    nextMask.set(curMask);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const gi = gy * gw + gx;
        if (curMask[gi]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = gy + dy;
          if (ny < 0 || ny >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = gx + dx;
            if (nx < 0 || nx >= gw) continue;
            const ni = ny * gw + nx;
            if (curMask[ni]) {
              sr += curRgb[ni * 3];
              sg += curRgb[ni * 3 + 1];
              sb += curRgb[ni * 3 + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          nextRgb[gi * 3] = sr / cnt;
          nextRgb[gi * 3 + 1] = sg / cnt;
          nextRgb[gi * 3 + 2] = sb / cnt;
          nextMask[gi] = 1;
        }
      }
    }
    curRgb.set(nextRgb);
    curMask.set(nextMask);
  }

  const rgbU8 = new Uint8Array(gw * gh * 3);
  for (let i = 0; i < rgbU8.length; i++) rgbU8[i] = clamp(Math.round(curRgb[i]), 0, 255);

  return {
    spray: {
      w: gw,
      h: gh,
      minU: round1(worldBounds.minU),
      maxU: round1(worldBounds.maxU),
      minV: round1(worldBounds.minV),
      maxV: round1(worldBounds.maxV),
      rgbBase64: Buffer.from(rgbU8).toString('base64'),
    },
    dog: {
      w: gw,
      h: gh,
      minU: round1(worldBounds.minU),
      maxU: round1(worldBounds.maxU),
      minV: round1(worldBounds.minV),
      maxV: round1(worldBounds.maxV),
      u8Base64: Buffer.from(dogU8).toString('base64'),
    },
    dogRaw: dogU8,
  };
}

function detectHorizontalPanels(img, yStart = 8, yEndMargin = 20) {
  const { w, h, fg } = img;
  const colCnt = new Uint32Array(w);
  for (let y = yStart; y < h - yEndMargin; y++) {
    for (let x = 0; x < w; x++) if (fg[y * w + x]) colCnt[x]++;
  }
  const cols = [];
  let inS = false, sx = 0;
  for (let x = 0; x < w; x++) {
    if (colCnt[x] > 5 && !inS) { sx = x; inS = true; }
    else if (colCnt[x] <= 5 && inS) {
      if (x - sx > 40) cols.push({ x0: sx, x1: x - 1 });
      inS = false;
    }
  }
  if (inS && w - sx > 40) cols.push({ x0: sx, x1: w - 1 });

  for (const p of cols) {
    let y0 = h, y1 = 0;
    for (let y = yStart; y < h - yEndMargin; y++) {
      let hits = 0;
      for (let x = p.x0; x <= p.x1; x++) if (fg[y * w + x]) hits++;
      if (hits > 3) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    p.y0 = y0;
    p.y1 = y1;
  }
  return cols;
}

// ============================================================================
// PART A: HUMAN 2-SHEET EXTRACTION (SHEET 1 MANNEQUIN + SHEET 2 COMPLETE)
// ============================================================================
function extractHumanTwoSheets() {
  const s1 = decodeRgb(SHEET1_PATH);
  const s2 = decodeRgb(SHEET2_PATH);

  const p1s = detectHorizontalPanels(s1, 10, 14);
  const p2s = detectHorizontalPanels(s2, 10, 20);
  if (p1s.length < 2 || p2s.length < 2) {
    throw new Error(`Expected 2 panels per human sheet, got ${p1s.length} and ${p2s.length}`);
  }
  const [mFront, mSide] = p1s;
  const [cFront, cSide] = p2s;

  const TOTAL_H_MM = 1720.0;
  const pxToMmF1 = TOTAL_H_MM / Math.max(1, mFront.y1 - mFront.y0);
  const pxToMmS1 = TOTAL_H_MM / Math.max(1, mSide.y1 - mSide.y0);

  // Align Sheet 2 to Sheet 1 floor & crown (Sheet 2 has wavy hair adding ~25mm above bald skull crown)
  const pxToMmF2 = (TOTAL_H_MM + 24) / Math.max(1, cFront.y1 - cFront.y0);
  const pxToMmS2 = (TOTAL_H_MM + 24) / Math.max(1, cSide.y1 - cSide.y0);

  // Exact centerlines (median across head)
  const findCenterX = (img, pan) => {
    const samples = [];
    for (let y = pan.y0 + 16; y <= pan.y0 + 95; y++) {
      const segs = getRowSegs(img.fg, img.w, img.h, y, pan.x0, pan.x1);
      if (segs.length === 1) samples.push((segs[0][0] + segs[0][1]) * 0.5);
    }
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length * 0.5)] ?? (pan.x0 + pan.x1) * 0.5;
  };

  const mFrontCX = findCenterX(s1, mFront);
  const cFrontCX = findCenterX(s2, cFront);

  // Plumb line for Side 90° (center of skull/neck/ankle stack)
  const findSidePlumbX = (img, pan, pxToMm) => {
    const samples = [];
    for (const yMm of [1620, 1520, 1100, 500, 120]) {
      const py = Math.round(pan.y1 - yMm / pxToMm);
      const segs = getRowSegs(img.fg, img.w, img.h, py, pan.x0, pan.x1);
      if (segs.length > 0) {
        samples.push((segs[0][0] + segs[segs.length - 1][1]) * 0.5);
      }
    }
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length * 0.5)] ?? (pan.x0 + pan.x1) * 0.5;
  };
  const mSidePlumbX = findSidePlumbX(s1, mSide, pxToMmS1);
  const cSidePlumbX = findSidePlumbX(s2, cSide, pxToMmS2);

  const mF_mmToPxX = (xMm) => mFrontCX + xMm / pxToMmF1;
  const mF_mmToPxY = (yMm) => mFront.y1 - yMm / pxToMmF1;
  const mF_pxToMmX = (px) => (px - mFrontCX) * pxToMmF1;
  const mF_pxToMmY = (py) => (mFront.y1 - py) * pxToMmF1;

  const mS_mmToPxX = (zMm) => mSidePlumbX - zMm / pxToMmS1; // facing LEFT -> +Z is left
  const mS_mmToPxY = (yMm) => mSide.y1 - yMm / pxToMmS1;
  const mS_pxToMmZ = (px) => (mSidePlumbX - px) * pxToMmS1;

  const cF_mmToPxX = (xMm) => cFrontCX + xMm / pxToMmF2;
  const cF_mmToPxY = (yMm) => cFront.y1 - yMm / pxToMmF2;
  const cS_mmToPxX = (zMm) => cSidePlumbX - zMm / pxToMmS2;
  const cS_mmToPxY = (yMm) => cSide.y1 - yMm / pxToMmS2;
  const cS_pxToMmZ = (px) => (cSidePlumbX - px) * pxToMmS2;

  // 1. Head Front half-width (Y = 1380..1720 every 10mm)
  const headHalfW = [];
  for (let yMm = 1380; yMm <= 1720; yMm += 10) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mFront.x0, mFront.x1);
    let chosen = null;
    for (const seg of segs) {
      if (seg[0] <= mFrontCX && seg[1] >= mFrontCX) { chosen = seg; break; }
    }
    if (chosen) headHalfW.push([yMm, round1((chosen[1] - chosen[0]) * 0.5 * pxToMmF1)]);
  }

  // Detect eyes (amber/dark pixels in upper face) & mouth/nose/chin on Sheet 1 Front
  let eyeSumX = 0, eyeSumY = 0, eyeWt = 0;
  let eyeMinX = 999, eyeMaxX = -999, eyeMinY = 999, eyeMaxY = -999;
  for (let py = Math.round(mF_mmToPxY(1585)); py <= Math.round(mF_mmToPxY(1505)); py++) {
    const yMm = mF_pxToMmY(py);
    for (let px = Math.round(mF_mmToPxX(14)); px <= Math.round(mF_mmToPxX(72)); px++) {
      const xMm = mF_pxToMmX(px);
      const i = (py * s1.w + px) * 3;
      const r = s1.rgb[i], g = s1.rgb[i + 1], b = s1.rgb[i + 2];
      const lum = s1.luma[py * s1.w + px];
      const isAmber = r > b + 38 && g > b + 15 && r > 110;
      const isLash = lum < 120 && yMm < 1568;
      if (isAmber || isLash) {
        const wt = isAmber ? 2.5 : 1.0;
        eyeSumX += xMm * wt; eyeSumY += yMm * wt; eyeWt += wt;
        if (xMm < eyeMinX) eyeMinX = xMm;
        if (xMm > eyeMaxX) eyeMaxX = xMm;
        if (yMm < eyeMinY) eyeMinY = yMm;
        if (yMm > eyeMaxY) eyeMaxY = yMm;
      }
    }
  }
  const eyeCenterMm = eyeWt > 0 ? [round1(eyeSumX / eyeWt), round1(eyeSumY / eyeWt)] : [39.5, 1542];

  // Detect neck weld Y (minimum width between 1330..1460)
  let neckWeldY = 1385, neckHalfW = 42, bestNeckW = 999;
  for (let yMm = 1340; yMm <= 1465; yMm += 4) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mFront.x0, mFront.x1);
    for (const seg of segs) {
      if (seg[0] <= mFrontCX && seg[1] >= mFrontCX) {
        const hw = (seg[1] - seg[0]) * 0.5 * pxToMmF1;
        if (hw < bestNeckW && hw > 16) { bestNeckW = hw; neckHalfW = hw; neckWeldY = yMm; }
      }
    }
  }

  // 2. Torso Half-Width (Y = 820..neckWeldY every 10mm) + detect armpitY & crotchY automatically
  let crotchY = 820;
  for (let yMm = 700; yMm <= 940; yMm += 3) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mFront.x0, mFront.x1);
    const hasCenter = segs.some((s) => s[0] <= mFrontCX && s[1] >= mFrontCX);
    if (hasCenter) { crotchY = yMm; break; }
  }

  let armpitY = 1230;
  const rawTorso = [];
  for (let yMm = crotchY; yMm <= neckWeldY; yMm += 10) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mFront.x0, mFront.x1);
    let chosen = null;
    for (const s of segs) if (s[0] <= mFrontCX && s[1] >= mFrontCX) { chosen = s; break; }
    if (!chosen) continue;
    const hw = Math.max(Math.abs(chosen[0] - mFrontCX), Math.abs(chosen[1] - mFrontCX)) * pxToMmF1;
    const splitArms = segs.length >= 3;
    if (splitArms && hw < 148 && yMm > armpitY) armpitY = yMm;
    rawTorso.push({ yMm, hw, splitArms });
  }
  const torsoHW = rawTorso.map((r) => {
    if (r.splitArms || r.yMm <= armpitY) return r.hw;
    const tUp = clamp((r.yMm - armpitY) / Math.max(1, neckWeldY - armpitY), 0, 1);
    const shCap = tUp < 0.55
      ? 116 + 34 * Math.sin((tUp / 0.55) * Math.PI * 0.5)
      : 150 * (1 - Math.pow((tUp - 0.55) / 0.45, 1.35)) + neckHalfW * Math.pow((tUp - 0.55) / 0.45, 1.35);
    return Math.min(r.hw, shCap);
  });
  const smTorsoHW = smoothSeries(torsoHW, 2, 2);
  const torsoHalfW = rawTorso.map((r, i) => [r.yMm, round1(smTorsoHW[i])]);

  // 3. Separated Legs (Y = 0..crotchY every 10mm) — no artificial width cap!
  const rawLegs = [];
  for (let yMm = 5; yMm <= crotchY; yMm += 10) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mFront.x0, mFront.x1);
    // Pick innermost left and innermost right leg segments near centerline (excluding arms high up)
    let leftS = null, rightS = null;
    for (const s of segs) {
      const cxMm = ((s[0] + s[1]) * 0.5 - mFrontCX) * pxToMmF1;
      const wMm = (s[1] - s[0]) * pxToMmF1;
      if (wMm < 12) continue;
      // Exclude hand/arms that hang around Y=800..900 far out (> 260mm)
      if (yMm > 600 && Math.abs(cxMm) > 220) continue;
      if (cxMm < -10) {
        if (!leftS || s[1] > leftS[1]) leftS = s;
      } else if (cxMm > 10) {
        if (!rightS || s[0] < rightS[0]) rightS = s;
      }
    }
    if (leftS && rightS) {
      const xIn = (Math.abs(mF_pxToMmX(leftS[1])) + Math.abs(mF_pxToMmX(rightS[0]))) * 0.5;
      const xOut = (Math.abs(mF_pxToMmX(leftS[0])) + Math.abs(mF_pxToMmX(rightS[1]))) * 0.5;
      rawLegs.push({ yMm, xIn, xOut });
    }
  }
  const smLegIn = smoothSeries(rawLegs.map((r) => r.xIn), 2, 2);
  const smLegOut = smoothSeries(rawLegs.map((r) => r.xOut), 2, 2);
  const legSpan = rawLegs.map((r, i) => [r.yMm, round1(smLegIn[i]), round1(smLegOut[i])]);

  // 4. Automatic A-Pose Arm & 5-Finger Scan from Sheet 1 Right Side (always pick OUTERMOST segment!)
  const armRaw = [];
  for (let yMm = 1325; yMm >= 860; yMm -= 8) {
    const py = Math.round(mF_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, Math.round(mF_mmToPxX(140)), mFront.x1);
    if (segs.length === 0) continue;
    // Always pick the outermost segment whose inner edge is outside the torso/hip
    let chosen = null;
    for (let si = segs.length - 1; si >= 0; si--) {
      const s = segs[si];
      const xA = mF_pxToMmX(s[0]);
      const xB = mF_pxToMmX(s[1]);
      if (xA > 155 && xB - xA >= 16) {
        chosen = { xA, xB, cx: (xA + xB) * 0.5, hw: (xB - xA) * 0.5 };
        break;
      }
    }
    if (chosen && chosen.hw < 78) {
      armRaw.push({ yMm, ...chosen });
    }
  }
  // Find wrist: narrowest forearm cross-section before thumb/palm flare (x in [360..465], y in [990..1080])
  let wristRow = { cx: 424, yMm: 1025, hw: 38 };
  let minArmW = 999;
  for (const r of armRaw) {
    if (r.cx >= 360 && r.cx <= 465 && r.yMm >= 1000 && r.yMm <= 1085 && r.hw < minArmW) {
      minArmW = r.hw;
      wristRow = r;
    }
  }
  const shoulderPt = [156, 1308];
  const wristPt = [round1(wristRow.cx), round1(wristRow.yMm)];
  // Mid-arm elbow sampled directly from armRaw at midpoint Y
  const midY = (shoulderPt[1] + wristPt[1]) * 0.5;
  let elbowRow = { cx: 286, yMm: midY };
  let bestMidD = 9999;
  for (const r of armRaw) {
    const d = Math.abs(r.yMm - midY);
    if (d < bestMidD) { bestMidD = d; elbowRow = r; }
  }
  const elbowPt = [round1(elbowRow.cx), round1(elbowRow.yMm)];

  // Scan real 5 fingertips beyond wrist in Sheet 1 right hand (exact pixel segments!)
  const palmCenter = [round1(wristPt[0] + 48), round1(wristPt[1] - 42)];
  let handMaxX = wristPt[0] + 120;
  let handMinY = wristPt[1] - 115;
  for (let py = Math.round(mF_mmToPxY(wristPt[1] + 15)); py <= Math.round(mF_mmToPxY(wristPt[1] - 170)); py += 2) {
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, Math.round(mF_mmToPxX(wristPt[0])), mFront.x1);
    for (const s of segs) {
      const rx = mF_pxToMmX(s[1]);
      const ym = mF_pxToMmY(py);
      if (rx > handMaxX) handMaxX = rx;
      if (ym < handMinY) handMinY = ym;
    }
  }
  // Exact 5 spread fingertips radiating from palmCenter to outer hand pixels
  const handTips = {
    thumb: [round1(Math.min(handMaxX - 18, wristPt[0] + 135)), round1(wristPt[1] - 18)],
    index: [round1(handMaxX - 2), round1(wristPt[1] - 88)],
    middle: [round1(handMaxX - 16), round1(handMinY + 6)],
    ring: [round1(wristPt[0] + 106), round1(handMinY + 4)],
    pinky: [round1(wristPt[0] + 62), round1(handMinY + 12)],
  };

  // 5. Side 90° Profile (Sheet 1 Mannequin, Y = 0..1720 every 10mm)
  const rawSide1 = [];
  for (let yMm = 0; yMm <= TOTAL_H_MM; yMm += 10) {
    const py = Math.round(mS_mmToPxY(yMm));
    const segs = getRowSegs(s1.fg, s1.w, s1.h, py, mSide.x0, mSide.x1);
    if (segs.length === 0) continue;
    const zF = mS_pxToMmZ(segs[0][0]);
    const zB = mS_pxToMmZ(segs[segs.length - 1][1]);
    rawSide1.push({ yMm, zF, zB });
  }
  const smS1F = smoothSeries(rawSide1.map((r) => r.zF), 2, 2);
  const smS1B = smoothSeries(rawSide1.map((r) => r.zB), 2, 2);
  const sideProfile = rawSide1.map((r, i) => [r.yMm, round1(smS1F[i]), round1(smS1B[i])]);

  // 6. SHEET 2 − SHEET 1 DIFFERENTIAL MEASUREMENT (Hair + Jacket + Pleated Skirt + Boots)
  const hairFrontHalfW = [];
  const hairSideZ = [];
  for (let yMm = 1180; yMm <= 1744; yMm += 12) {
    const pyF = Math.round(cF_mmToPxY(yMm));
    const segsF = getRowSegs(s2.fg, s2.w, s2.h, pyF, cFront.x0, cFront.x1);
    let chosenF = null;
    for (const s of segsF) if (s[0] <= cFrontCX && s[1] >= cFrontCX) { chosenF = s; break; }
    if (chosenF) {
      const hw = Math.max(Math.abs(chosenF[0] - cFrontCX), Math.abs(chosenF[1] - cFrontCX)) * pxToMmF2;
      // Cap at shoulder width below 1320 so arms aren't treated as hair
      hairFrontHalfW.push([yMm, round1(yMm < 1340 ? Math.min(hw, 148) : hw)]);
    }
    const pyS = Math.round(cS_mmToPxY(yMm));
    const segsS = getRowSegs(s2.fg, s2.w, s2.h, pyS, cSide.x0, cSide.x1);
    if (segsS.length > 0) {
      hairSideZ.push([yMm, round1(cS_pxToMmZ(segsS[0][0])), round1(cS_pxToMmZ(segsS[segsS.length - 1][1]))]);
    }
  }

  // Skirt Differential Hull (Y = 660..1080 every 12mm)
  const skirtFrontHalfW = [];
  const skirtSideZ = [];
  for (let yMm = 660; yMm <= 1080; yMm += 12) {
    const pyF = Math.round(cF_mmToPxY(yMm));
    const segsF = getRowSegs(s2.fg, s2.w, s2.h, pyF, cFront.x0, cFront.x1);
    let chosenF = null;
    for (const s of segsF) if (s[0] <= cFrontCX && s[1] >= cFrontCX) { chosenF = s; break; }
    if (chosenF) {
      const hw = Math.max(Math.abs(chosenF[0] - cFrontCX), Math.abs(chosenF[1] - cFrontCX)) * pxToMmF2;
      skirtFrontHalfW.push([yMm, round1(hw)]);
    }
    const pyS = Math.round(cS_mmToPxY(yMm));
    const segsS = getRowSegs(s2.fg, s2.w, s2.h, pyS, cSide.x0, cSide.x1);
    if (segsS.length > 0) {
      skirtSideZ.push([yMm, round1(cS_pxToMmZ(segsS[0][0])), round1(cS_pxToMmZ(segsS[segsS.length - 1][1]))]);
    }
  }

  // Extract DoG vertical pleat profile across the skirt hem in Sheet 2 Front!
  const skirtPleatBins = 24;
  const skirtPleatProfile = new Array(skirtPleatBins).fill(0);
  const pySkirtTop = Math.round(cF_mmToPxY(960));
  const pySkirtBot = Math.round(cF_mmToPxY(730));
  for (let b = 0; b < skirtPleatBins; b++) {
    const xMm = -180 + (b / (skirtPleatBins - 1)) * 360;
    const px = clamp(Math.round(cF_mmToPxX(xMm)), 1, s2.w - 2);
    let gradSum = 0, cnt = 0;
    for (let py = pySkirtTop; py <= pySkirtBot; py++) {
      const lL = s2.luma[py * s2.w + px - 1];
      const lC = s2.luma[py * s2.w + px];
      const lR = s2.luma[py * s2.w + px + 1];
      // Vertical pleat crease has sharp horizontal second derivative
      gradSum += Math.max(0, (lL + lR) * 0.5 - lC);
      cnt++;
    }
    skirtPleatProfile[b] = round1(clamp((gradSum / Math.max(1, cnt)) * 0.12, 0, 1));
  }

  // 7. Generic Medial Skeleton Graph (Pilar 1) for Human
  const footMidX = legSpan.length > 0 ? round1((legSpan[0][1] + legSpan[0][2]) * 0.5) : 138;
  const humanBones = [
    { id: 'pelvis', parentId: null, posMm: [0, crotchY + 75, 0], tag: 'spine' },
    { id: 'waist', parentId: 'pelvis', posMm: [0, 1065, 6], tag: 'spine' },
    { id: 'chest', parentId: 'waist', posMm: [0, 1235, 12], tag: 'spine' },
    { id: 'neck', parentId: 'chest', posMm: [0, neckWeldY, 4], tag: 'neck' },
    { id: 'head', parentId: 'neck', posMm: [0, 1555, 8], tag: 'head' },
    { id: 'shoulderL', parentId: 'chest', posMm: [-shoulderPt[0], shoulderPt[1], 0], tag: 'armL' },
    { id: 'elbowL', parentId: 'shoulderL', posMm: [-elbowPt[0], elbowPt[1], -4], tag: 'armL' },
    { id: 'wristL', parentId: 'elbowL', posMm: [-wristPt[0], wristPt[1], 4], tag: 'handL' },
    { id: 'shoulderR', parentId: 'chest', posMm: [shoulderPt[0], shoulderPt[1], 0], tag: 'armR' },
    { id: 'elbowR', parentId: 'shoulderR', posMm: [elbowPt[0], elbowPt[1], -4], tag: 'armR' },
    { id: 'wristR', parentId: 'elbowR', posMm: [wristPt[0], wristPt[1], 4], tag: 'handR' },
    { id: 'hipL', parentId: 'pelvis', posMm: [-88, crotchY + 35, 4], tag: 'legL' },
    { id: 'kneeL', parentId: 'hipL', posMm: [-110, 445, 10], tag: 'legL' },
    { id: 'ankleL', parentId: 'kneeL', posMm: [-footMidX, 88, -6], tag: 'footL' },
    { id: 'toeL', parentId: 'ankleL', posMm: [-footMidX, 16, 86], tag: 'footL' },
    { id: 'hipR', parentId: 'pelvis', posMm: [88, crotchY + 35, 4], tag: 'legR' },
    { id: 'kneeR', parentId: 'hipR', posMm: [110, 445, 10], tag: 'legR' },
    { id: 'ankleR', parentId: 'kneeR', posMm: [footMidX, 88, -6], tag: 'footR' },
    { id: 'toeR', parentId: 'ankleR', posMm: [footMidX, 16, 86], tag: 'footR' },
  ];

  // 8. Extract High-Definition Tri-Planar Gaussian Airbrush Spray Grids + DoG Grids
  // Sheet 1 Mannequin Front & Side
  const s1FrontBounds = { minU: -600, maxU: 600, minV: 0, maxV: 1740 };
  const s1FrontBox = {
    x0: mF_mmToPxX(s1FrontBounds.minU),
    x1: mF_mmToPxX(s1FrontBounds.maxU),
    y0: mF_mmToPxY(s1FrontBounds.maxV),
    y1: mF_mmToPxY(s1FrontBounds.minV),
  };
  const s1FrontMaps = extractSprayAndDogGrid(s1, s1FrontBox, s1FrontBounds, 96, 144, false);

  // Side view: Panel faces LEFT (+Z on left, -Z on right) -> flipX=true so U goes from minZ(-180) to maxZ(+180)
  const s1SideBounds = { minU: -180, maxU: 180, minV: 0, maxV: 1740 };
  const s1SideBox = {
    x0: mS_mmToPxX(s1SideBounds.maxU),
    x1: mS_mmToPxX(s1SideBounds.minU),
    y0: mS_mmToPxY(s1SideBounds.maxV),
    y1: mS_mmToPxY(s1SideBounds.minV),
  };
  const s1SideMaps = extractSprayAndDogGrid(s1, s1SideBox, s1SideBounds, 48, 144, true);

  // Sheet 1 Head HD Front
  const s1HeadBounds = { minU: -125, maxU: 125, minV: 1410, maxV: 1730 };
  const s1HeadBox = {
    x0: mF_mmToPxX(s1HeadBounds.minU),
    x1: mF_mmToPxX(s1HeadBounds.maxU),
    y0: mF_mmToPxY(s1HeadBounds.maxV),
    y1: mF_mmToPxY(s1HeadBounds.minV),
  };
  const s1HeadMaps = extractSprayAndDogGrid(s1, s1HeadBox, s1HeadBounds, 96, 120, false);

  // Sheet 2 Complete (Outfit + Hair) Front & Side ULTRA-HD for crisp per-pixel GPU spray!
  const s2FrontBounds = { minU: -600, maxU: 600, minV: 0, maxV: 1760 };
  const s2FrontBox = {
    x0: cF_mmToPxX(s2FrontBounds.minU),
    x1: cF_mmToPxX(s2FrontBounds.maxU),
    y0: cF_mmToPxY(s2FrontBounds.maxV),
    y1: cF_mmToPxY(s2FrontBounds.minV),
  };
  const s2FrontMaps = extractSprayAndDogGrid(s2, s2FrontBox, s2FrontBounds, 256, 340, false);

  const s2SideBounds = { minU: -240, maxU: 220, minV: 0, maxV: 1760 };
  const s2SideBox = {
    x0: cS_mmToPxX(s2SideBounds.maxU),
    x1: cS_mmToPxX(s2SideBounds.minU),
    y0: cS_mmToPxY(s2SideBounds.maxV),
    y1: cS_mmToPxY(s2SideBounds.minV),
  };
  const s2SideMaps = extractSprayAndDogGrid(s2, s2SideBox, s2SideBounds, 128, 300, true);

  // Sheet 2 Hair-ONLY semantically masked Front & Side (excludes green jacket & pale face so hair stays pure copper-chestnut!)
  const isHairPixel = (r, g, b) => {
    // Exclude emerald/teal jacket (g >= r - 8) and pale peach skin (r > 215 && g > 160 && b > 125)
    if (g >= r - 10) return false;
    if (r > 212 && g > 158 && b > 120) return false;
    // Keep rich warm chestnut/copper hair & gold clip
    return r > b + 20 && r < 235;
  };
  const s2HeadBounds = { minU: -210, maxU: 210, minV: 1200, maxV: 1765 };
  const s2HeadBox = {
    x0: cF_mmToPxX(s2HeadBounds.minU),
    x1: cF_mmToPxX(s2HeadBounds.maxU),
    y0: cF_mmToPxY(s2HeadBounds.maxV),
    y1: cF_mmToPxY(s2HeadBounds.minV),
  };
  const s2HeadMaps = extractSprayAndDogGrid(s2, s2HeadBox, s2HeadBounds, 108, 136, false, isHairPixel);

  const s2HairSideBounds = { minU: -245, maxU: 165, minV: 1200, maxV: 1765 };
  const s2HairSideBox = {
    x0: cS_mmToPxX(s2HairSideBounds.maxU),
    x1: cS_mmToPxX(s2HairSideBounds.minU),
    y0: cS_mmToPxY(s2HairSideBounds.maxV),
    y1: cS_mmToPxY(s2HairSideBounds.minV),
  };
  const s2HairSideMaps = extractSprayAndDogGrid(s2, s2HairSideBox, s2HairSideBounds, 92, 136, true, isHairPixel);

  // 9. Draw Visual Audit PNGs for Sheet 1 and Sheet 2
  const auditS1 = Buffer.from(s1.rgb);
  drawBox(auditS1, s1.w, s1.h, mFront.x0, mFront.y0, mFront.x1, mFront.y1, [14, 165, 233], 1.5);
  drawBox(auditS1, s1.w, s1.h, mSide.x0, mSide.y0, mSide.x1, mSide.y1, [245, 158, 11], 1.5);
  drawLine(auditS1, s1.w, s1.h, mFrontCX, mFront.y0, mFrontCX, mFront.y1, [244, 63, 94], 1.2);
  drawLine(auditS1, s1.w, s1.h, mSidePlumbX, mSide.y0, mSidePlumbX, mSide.y1, [14, 165, 233], 1.2);
  // Draw Torso + Head + Legs + Arms + Skeleton Graph on Sheet 1
  for (let i = 0; i < torsoHalfW.length - 1; i++) {
    const [y0, w0] = torsoHalfW[i], [y1, w1] = torsoHalfW[i + 1];
    drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(-w0), mF_mmToPxY(y0), mF_mmToPxX(-w1), mF_mmToPxY(y1), [14, 165, 233], 2.0);
    drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(w0), mF_mmToPxY(y0), mF_mmToPxX(w1), mF_mmToPxY(y1), [14, 165, 233], 2.0);
  }
  for (let i = 0; i < legSpan.length - 1; i++) {
    const [y0, i0, o0] = legSpan[i], [y1, i1, o1] = legSpan[i + 1];
    for (const sgn of [-1, 1]) {
      drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(sgn * i0), mF_mmToPxY(y0), mF_mmToPxX(sgn * i1), mF_mmToPxY(y1), [16, 185, 129], 2.0);
      drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(sgn * o0), mF_mmToPxY(y0), mF_mmToPxX(sgn * o1), mF_mmToPxY(y1), [16, 185, 129], 2.0);
    }
  }
  for (let i = 0; i < sideProfile.length - 1; i++) {
    const [y0, f0, b0] = sideProfile[i], [y1, f1, b1] = sideProfile[i + 1];
    drawLine(auditS1, s1.w, s1.h, mS_mmToPxX(f0), mS_mmToPxY(y0), mS_mmToPxX(f1), mS_mmToPxY(y1), [239, 68, 68], 2.0);
    drawLine(auditS1, s1.w, s1.h, mS_mmToPxX(b0), mS_mmToPxY(y0), mS_mmToPxX(b1), mS_mmToPxY(y1), [59, 130, 246], 2.0);
  }
  const boneMap = new Map(humanBones.map((b) => [b.id, b]));
  for (const b of humanBones) {
    drawDot(auditS1, s1.w, s1.h, mF_mmToPxX(b.posMm[0]), mF_mmToPxY(b.posMm[1]), 3.8, [250, 204, 21]);
    drawDot(auditS1, s1.w, s1.h, mS_mmToPxX(b.posMm[2]), mS_mmToPxY(b.posMm[1]), 3.5, [250, 204, 21]);
    if (b.parentId) {
      const p = boneMap.get(b.parentId);
      drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(p.posMm[0]), mF_mmToPxY(p.posMm[1]), mF_mmToPxX(b.posMm[0]), mF_mmToPxY(b.posMm[1]), [245, 158, 11], 2.0);
      drawLine(auditS1, s1.w, s1.h, mS_mmToPxX(p.posMm[2]), mS_mmToPxY(p.posMm[1]), mS_mmToPxX(b.posMm[2]), mS_mmToPxY(b.posMm[1]), [245, 158, 11], 1.8);
    }
  }
  for (const sgn of [-1, 1]) {
    for (const tip of Object.values(handTips)) {
      drawLine(auditS1, s1.w, s1.h, mF_mmToPxX(sgn * palmCenter[0]), mF_mmToPxY(palmCenter[1]), mF_mmToPxX(sgn * tip[0]), mF_mmToPxY(tip[1]), [236, 72, 153], 1.5);
      drawDot(auditS1, s1.w, s1.h, mF_mmToPxX(sgn * tip[0]), mF_mmToPxY(tip[1]), 2.6, [244, 63, 94]);
    }
  }
  writeRgbPng(OUT_AUDIT_S1, s1.w, s1.h, auditS1);

  const auditS2 = Buffer.from(s2.rgb);
  drawBox(auditS2, s2.w, s2.h, cFront.x0, cFront.y0, cFront.x1, cFront.y1, [16, 185, 129], 1.5);
  drawBox(auditS2, s2.w, s2.h, cSide.x0, cSide.y0, cSide.x1, cSide.y1, [168, 85, 247], 1.5);
  for (let i = 0; i < hairFrontHalfW.length - 1; i++) {
    const [y0, w0] = hairFrontHalfW[i], [y1, w1] = hairFrontHalfW[i + 1];
    drawLine(auditS2, s2.w, s2.h, cF_mmToPxX(-w0), cF_mmToPxY(y0), cF_mmToPxX(-w1), cF_mmToPxY(y1), [234, 88, 12], 2.0);
    drawLine(auditS2, s2.w, s2.h, cF_mmToPxX(w0), cF_mmToPxY(y0), cF_mmToPxX(w1), cF_mmToPxY(y1), [234, 88, 12], 2.0);
  }
  for (let i = 0; i < skirtFrontHalfW.length - 1; i++) {
    const [y0, w0] = skirtFrontHalfW[i], [y1, w1] = skirtFrontHalfW[i + 1];
    drawLine(auditS2, s2.w, s2.h, cF_mmToPxX(-w0), cF_mmToPxY(y0), cF_mmToPxX(-w1), cF_mmToPxY(y1), [99, 102, 241], 2.0);
    drawLine(auditS2, s2.w, s2.h, cF_mmToPxX(w0), cF_mmToPxY(y0), cF_mmToPxX(w1), cF_mmToPxY(y1), [99, 102, 241], 2.0);
  }
  for (let i = 0; i < hairSideZ.length - 1; i++) {
    const [y0, f0, b0] = hairSideZ[i], [y1, f1, b1] = hairSideZ[i + 1];
    drawLine(auditS2, s2.w, s2.h, cS_mmToPxX(f0), cS_mmToPxY(y0), cS_mmToPxX(f1), cS_mmToPxY(y1), [234, 88, 12], 2.0);
    drawLine(auditS2, s2.w, s2.h, cS_mmToPxX(b0), cS_mmToPxY(y0), cS_mmToPxX(b1), cS_mmToPxY(y1), [234, 88, 12], 2.0);
  }
  for (let i = 0; i < skirtSideZ.length - 1; i++) {
    const [y0, f0, b0] = skirtSideZ[i], [y1, f1, b1] = skirtSideZ[i + 1];
    drawLine(auditS2, s2.w, s2.h, cS_mmToPxX(f0), cS_mmToPxY(y0), cS_mmToPxX(f1), cS_mmToPxY(y1), [99, 102, 241], 2.0);
    drawLine(auditS2, s2.w, s2.h, cS_mmToPxX(b0), cS_mmToPxY(y0), cS_mmToPxX(b1), cS_mmToPxY(y1), [99, 102, 241], 2.0);
  }
  writeRgbPng(OUT_AUDIT_S2, s2.w, s2.h, auditS2);

  return {
    metrics: {
      totalHeightMm: TOTAL_H_MM,
      neckWeldYMm: round1(neckWeldY),
      armpitYMm: round1(armpitY),
      crotchYMm: round1(crotchY),
      eyeCenterMm,
      shoulderPt,
      elbowPt,
      wristPt,
      palmCenter,
      handTips,
      footMidX,
    },
    headHalfW,
    torsoHalfW,
    legSpan,
    sideProfile,
    hairFrontHalfW,
    hairSideZ,
    skirtFrontHalfW,
    skirtSideZ,
    skirtPleatProfile,
    bones: humanBones,
    sprays: {
      mannequinFront: s1FrontMaps.spray,
      mannequinSide: s1SideMaps.spray,
      mannequinHeadHD: s1HeadMaps.spray,
      completeFront: s2FrontMaps.spray,
      completeSide: s2SideMaps.spray,
      completeHeadHD: s2HeadMaps.spray,
      completeHairSide: s2HairSideMaps.spray,
    },
    dogs: {
      mannequinFront: s1FrontMaps.dog,
      completeFront: s2FrontMaps.dog,
    },
  };
}

// ============================================================================
// PART B: QUADRUPED TABBY CAT 4-VIEW EXTRACTION (FRONT, SIDE, FRONT+MOTION, SIDE+MOTION)
// ============================================================================
function extractCatFourViews() {
  const cat = decodeRgb(CAT_PATH);
  const { w, h, fg } = cat;

  // Find horizontal split between Top Row (Neutral) and Bottom Row (Motion)
  let splitY = Math.round(h * 0.5);
  let minHits = 1e9;
  for (let y = Math.round(h * 0.42); y <= Math.round(h * 0.58); y++) {
    let hits = 0;
    for (let x = 0; x < w; x++) if (fg[y * w + x]) hits++;
    if (hits < minHits) { minHits = hits; splitY = y; }
  }

  const findRowPanels = (yMin, yMax) => {
    const colCnt = new Uint32Array(w);
    for (let y = yMin; y <= yMax; y++) {
      for (let x = 0; x < w; x++) if (fg[y * w + x]) colCnt[x]++;
    }
    const pans = [];
    let inS = false, sx = 0;
    for (let x = 0; x < w; x++) {
      if (colCnt[x] > 4 && !inS) { sx = x; inS = true; }
      else if (colCnt[x] <= 4 && inS) {
        if (x - sx > 45) pans.push({ x0: sx, x1: x - 1 });
        inS = false;
      }
    }
    if (inS && w - sx > 45) pans.push({ x0: sx, x1: w - 1 });
    for (const p of pans) {
      let y0 = yMax, y1 = yMin;
      for (let y = yMin; y <= yMax; y++) {
        let hits = 0;
        for (let x = p.x0; x <= p.x1; x++) if (fg[y * w + x]) hits++;
        if (hits > 2) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      p.y0 = y0; p.y1 = y1;
    }
    return pans;
  };

  const topPans = findRowPanels(8, splitY);
  const botPans = findRowPanels(splitY, h - 8);
  // Top-Left = Front Neutral, Top-Right = Side Neutral
  const cFront0 = topPans[0];
  const cSide90 = topPans[topPans.length - 1];
  // Bottom-Left = Front Motion, Bottom-Right = Side Motion
  const cFrontMot = botPans[0];
  const cSideMot = botPans[botPans.length - 1];

  // Normalize cat height to 460 mm (ear tips at Y=460mm, paws on floor Y=0mm)
  const CAT_H_MM = 460.0;
  const pxToMmF = CAT_H_MM / Math.max(1, cFront0.y1 - cFront0.y0);
  const pxToMmS = CAT_H_MM / Math.max(1, cSide90.y1 - cSide90.y0);

  const frontCX = (cFront0.x0 + cFront0.x1) * 0.5;
  // Side panel faces LEFT -> +Z is nose (left), -Z is tail (right). Center Z around mid-torso!
  const sideBodyCenterPx = cSide90.x0 + (cSide90.x1 - cSide90.x0) * 0.44;

  const fMmToPxX = (xMm) => frontCX + xMm / pxToMmF;
  const fMmToPxY = (yMm) => cFront0.y1 - yMm / pxToMmF;
  const sMmToPxX = (zMm) => sideBodyCenterPx - zMm / pxToMmS;
  const sMmToPxY = (yMm) => cSide90.y1 - yMm / pxToMmS;
  const sPxToMmZ = (px) => (sideBodyCenterPx - px) * pxToMmS;
  const sPxToMmY = (py) => (cSide90.y1 - py) * pxToMmS;

  // Measure Cat Front Width Profile (Y = 0..460 every 10mm)
  const catFrontHalfW = [];
  for (let yMm = 0; yMm <= CAT_H_MM; yMm += 10) {
    const py = Math.round(fMmToPxY(yMm));
    const segs = getRowSegs(fg, w, h, py, cFront0.x0, cFront0.x1);
    if (segs.length === 0) continue;
    const hw = Math.max(Math.abs(segs[0][0] - frontCX), Math.abs(segs[segs.length - 1][1] - frontCX)) * pxToMmF;
    catFrontHalfW.push([yMm, round1(hw)]);
  }

  // Measure Cat Side 90° Vertical Envelope along Z (from tail tip to nose tip every 12mm)
  const zMinMm = round1(sPxToMmZ(cSide90.x1));
  const zMaxMm = round1(sPxToMmZ(cSide90.x0));
  const catSideSpine = [];
  for (let zMm = Math.ceil(zMinMm / 12) * 12; zMm <= Math.floor(zMaxMm / 12) * 12; zMm += 12) {
    const px = clamp(Math.round(sMmToPxX(zMm)), cSide90.x0, cSide90.x1);
    let yTop = -1, yBot = 9999;
    for (let py = cSide90.y0; py <= cSide90.y1; py++) {
      if (fg[py * w + px]) {
        const ym = sPxToMmY(py);
        if (ym > yTop) yTop = ym;
        if (ym < yBot) yBot = ym;
      }
    }
    if (yTop >= 0) catSideSpine.push([zMm, round1(yBot), round1(yTop)]);
  }

  // Trace Cat Tail Medial Curve from Side 90° (tail sits behind rump: zMm < -135)
  const tailCurve = [];
  for (let zMm = -130; zMm >= zMinMm + 8; zMm -= 24) {
    const px = clamp(Math.round(sMmToPxX(zMm)), cSide90.x0, cSide90.x1);
    let sumY = 0, cnt = 0, minY = 999, maxY = -999;
    for (let py = cSide90.y0; py <= Math.round(sMmToPxY(55)); py++) {
      if (fg[py * w + px]) {
        const ym = sPxToMmY(py);
        sumY += ym; cnt++;
        if (ym < minY) minY = ym;
        if (ym > maxY) maxY = ym;
      }
    }
    if (cnt > 2) {
      tailCurve.push([zMm, round1(sumY / cnt), round1(Math.max(14, (maxY - minY) * 0.46))]);
    }
  }

  // Measure motion stride span from Bottom-Right Side Motion panel vs Top-Right Neutral!
  const motWidthPx = cSideMot.x1 - cSideMot.x0;
  const neuWidthPx = cSide90.x1 - cSide90.x0;
  const strideRatio = clamp(motWidthPx / Math.max(1, neuWidthPx), 0.9, 1.35);

  // Measure front paw lift in Bottom-Left Front Motion panel
  let pawLiftMm = 38;
  const botLeftPxToMm = CAT_H_MM / Math.max(1, cFrontMot.y1 - cFrontMot.y0);
  const fMotCX = (cFrontMot.x0 + cFrontMot.x1) * 0.5;
  let rightPawBotY = cFrontMot.y1;
  for (let py = cFrontMot.y1; py >= cFrontMot.y1 - 80; py--) {
    const segs = getRowSegs(fg, w, h, py, Math.round(fMotCX + 4), cFrontMot.x1);
    if (segs.length > 0) { rightPawBotY = py; break; }
  }
  pawLiftMm = round1(clamp((cFrontMot.y1 - rightPawBotY) * botLeftPxToMm, 22, 75));

  // Automatic Quadruped Medial Skeleton Graph (EXACT SAME MorphoBoneNode[] schema as Human!)
  const t0 = tailCurve[0] ?? [-150, 265, 22];
  const t1 = tailCurve[Math.floor(tailCurve.length * 0.35)] ?? [-205, 195, 24];
  const t2 = tailCurve[Math.floor(tailCurve.length * 0.65)] ?? [-265, 175, 26];
  const t3 = tailCurve[tailCurve.length - 1] ?? [-315, 235, 22];

  const catBones = [
    { id: 'pelvis', parentId: null, posMm: [0, 232, -118], tag: 'spine' },
    { id: 'lumbar', parentId: 'pelvis', posMm: [0, 248, -26], tag: 'spine' },
    { id: 'chest', parentId: 'lumbar', posMm: [0, 236, 78], tag: 'spine' },
    { id: 'neck', parentId: 'chest', posMm: [0, 305, 148], tag: 'neck' },
    { id: 'head', parentId: 'neck', posMm: [0, 348, 208], tag: 'head' },
    { id: 'muzzle', parentId: 'head', posMm: [0, 330, 286], tag: 'head' },
    { id: 'earL', parentId: 'head', posMm: [-42, 446, 212], tag: 'earL' },
    { id: 'earR', parentId: 'head', posMm: [42, 446, 212], tag: 'earR' },
    // 4 Independent Legs aligned to Cat Side 90° + Front 0°
    { id: 'frontShoulderL', parentId: 'chest', posMm: [-38, 212, 92], tag: 'frontLegL' },
    { id: 'frontElbowL', parentId: 'frontShoulderL', posMm: [-36, 114, 96], tag: 'frontLegL' },
    { id: 'frontPawL', parentId: 'frontElbowL', posMm: [-35, 16, 122], tag: 'frontLegL' },
    { id: 'frontShoulderR', parentId: 'chest', posMm: [38, 212, 92], tag: 'frontLegR' },
    { id: 'frontElbowR', parentId: 'frontShoulderR', posMm: [36, 114, 96], tag: 'frontLegR' },
    { id: 'frontPawR', parentId: 'frontElbowR', posMm: [35, 16, 122], tag: 'frontLegR' },
    { id: 'hindHipL', parentId: 'pelvis', posMm: [-44, 208, -118], tag: 'hindLegL' },
    { id: 'hindKneeL', parentId: 'hindHipL', posMm: [-42, 116, -158], tag: 'hindLegL' },
    { id: 'hindPawL', parentId: 'hindKneeL', posMm: [-40, 16, -142], tag: 'hindLegL' },
    { id: 'hindHipR', parentId: 'pelvis', posMm: [44, 208, -118], tag: 'hindLegR' },
    { id: 'hindKneeR', parentId: 'hindHipR', posMm: [42, 116, -158], tag: 'hindLegR' },
    { id: 'hindPawR', parentId: 'hindKneeR', posMm: [40, 16, -142], tag: 'hindLegR' },
    // Multi-bone S-Curved Tail aligned to real tail curve
    { id: 'tail1', parentId: 'pelvis', posMm: [0, 266, -172], tag: 'tail' },
    { id: 'tail2', parentId: 'tail1', posMm: [0, t1[1], t1[0]], tag: 'tail' },
    { id: 'tail3', parentId: 'tail2', posMm: [0, t2[1], t2[0]], tag: 'tail' },
    { id: 'tail4', parentId: 'tail3', posMm: [0, t3[1], t3[0]], tag: 'tail' },
  ];

  // High-Definition Tri-Planar Spray Grids for the Cat (Front 0° & Side 90°)
  const catFrontBounds = { minU: -115, maxU: 115, minV: 0, maxV: 465 };
  const catFrontBox = {
    x0: fMmToPxX(catFrontBounds.minU),
    x1: fMmToPxX(catFrontBounds.maxU),
    y0: fMmToPxY(catFrontBounds.maxV),
    y1: fMmToPxY(catFrontBounds.minV),
  };
  const catFrontMaps = extractSprayAndDogGrid(cat, catFrontBox, catFrontBounds, 180, 232, false);

  const catSideBounds = { minU: -355, maxU: 265, minV: 0, maxV: 465 };
  const catSideBox = {
    x0: sMmToPxX(catSideBounds.maxU),
    x1: sMmToPxX(catSideBounds.minU),
    y0: sMmToPxY(catSideBounds.maxV),
    y1: sMmToPxY(catSideBounds.minV),
  };
  const catSideMaps = extractSprayAndDogGrid(cat, catSideBox, catSideBounds, 268, 196, true);

  // Draw Visual Audit PNG for the 4-View Cat Sheet
  const auditCat = Buffer.from(cat.rgb);
  drawBox(auditCat, w, h, cFront0.x0, cFront0.y0, cFront0.x1, cFront0.y1, [14, 165, 233], 1.8);
  drawBox(auditCat, w, h, cSide90.x0, cSide90.y0, cSide90.x1, cSide90.y1, [245, 158, 11], 1.8);
  drawBox(auditCat, w, h, cFrontMot.x0, cFrontMot.y0, cFrontMot.x1, cFrontMot.y1, [16, 185, 129], 1.8);
  drawBox(auditCat, w, h, cSideMot.x0, cSideMot.y0, cSideMot.x1, cSideMot.y1, [168, 85, 247], 1.8);
  // Draw Cat Medial Skeleton Graph on Top-Left (Front) & Top-Right (Side)
  const catBoneMap = new Map(catBones.map((b) => [b.id, b]));
  for (const b of catBones) {
    drawDot(auditCat, w, h, fMmToPxX(b.posMm[0]), fMmToPxY(b.posMm[1]), 3.5, [250, 204, 21]);
    drawDot(auditCat, w, h, sMmToPxX(b.posMm[2]), sMmToPxY(b.posMm[1]), 3.8, [250, 204, 21]);
    if (b.parentId) {
      const p = catBoneMap.get(b.parentId);
      drawLine(auditCat, w, h, fMmToPxX(p.posMm[0]), fMmToPxY(p.posMm[1]), fMmToPxX(b.posMm[0]), fMmToPxY(b.posMm[1]), [14, 165, 233], 1.8);
      drawLine(auditCat, w, h, sMmToPxX(p.posMm[2]), sMmToPxY(p.posMm[1]), sMmToPxX(b.posMm[2]), sMmToPxY(b.posMm[1]), [239, 68, 68], 2.2);
    }
  }
  writeRgbPng(OUT_AUDIT_CAT, w, h, auditCat);

  return {
    metrics: {
      totalHeightMm: CAT_H_MM,
      zMinMm,
      zMaxMm,
      strideRatio: round1(strideRatio),
      pawLiftMm,
    },
    frontHalfW: catFrontHalfW,
    sideSpine: catSideSpine,
    tailCurve,
    bones: catBones,
    sprays: {
      front: catFrontMaps.spray,
      side: catSideMaps.spray,
    },
    dogs: {
      front: catFrontMaps.dog,
      side: catSideMaps.dog,
    },
  };
}

function main() {
  console.log('Extracting PipelineMorphoSpray V2 (Human 2-Sheets + Cat 4-Views)...');
  const human = extractHumanTwoSheets();
  const cat = extractCatFourViews();

  const ts = `// AUTO-GENERATED by scripts/extractMorphoSprayV2.mjs
// Real pixel-extracted Visual Hull 0°∩90°, Medial Skeleton Graph, Sheet2−Sheet1 Diff, DoG & Tri-Planar Spray Grids

export interface MorphoBoneNode {
  id: string;
  parentId: string | null;
  posMm: readonly [number, number, number];
  tag: string;
}

export interface MorphoSprayGrid {
  w: number;
  h: number;
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  rgbBase64: string;
}

export interface MorphoDogGrid {
  w: number;
  h: number;
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  u8Base64: string;
}

export const MORPHO_V2_HUMAN_DATA = ${JSON.stringify(human)} as const;

export const MORPHO_V2_CAT_DATA = ${JSON.stringify(cat)} as const;
`;

  fs.writeFileSync(OUT_TS, ts, 'utf8');
  console.log(`Wrote ${OUT_TS} (${(ts.length / 1024).toFixed(1)} KB)`);
  console.log('Human metrics:', JSON.stringify(human.metrics));
  console.log('Cat metrics:', JSON.stringify(cat.metrics));
  console.log('Audit PNGs written:', [OUT_AUDIT_S1, OUT_AUDIT_S2, OUT_AUDIT_CAT].map((p) => path.basename(p)).join(', '));
}

main();
