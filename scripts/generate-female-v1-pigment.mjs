/**
 * Generates `public/assets/experiments/female-v1-pigment.bin` and `female-v1-groups.json`
 * 100% FROM SCRATCH WITH ZERO REFERENCE IMAGE (`Gerador V1`):
 * - Purely procedural anatomical female PCHIP stroke-rail body & head (`1092px` floor scale, 7.6-head proportions)
 * - Sculpted oval-heart female face, natural neck & clavicle hollows, S-curve spine, feminine bust/waist/hip/glute flow
 * - Slender sculpted arms (`strokeClosedSmooth` -> zero longitudinal seam lines) & proportional female legs
 * - Paired with standalone `src/engine/femaleExtremitiesV1.ts` (hands + feet) and V1/V2 wardrobes.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/female-v1-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/female-v1-groups.json');

const htmlPage = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => { const c = clamp(t); return c * c * (3 - 2 * c); };
const bell = x => Math.exp(-x * x);
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => {
  const k = clamp(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

function pchipSlopes(x, y) {
  const n = x.length;
  const d = new Float64Array(n);
  if (n < 2) return d;
  const h = new Float64Array(n - 1);
  const delta = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = x[i + 1] - x[i];
    delta[i] = (y[i + 1] - y[i]) / h[i];
  }
  if (n === 2) { d[0] = d[1] = delta[0]; return d; }
  for (let i = 1; i < n - 1; i++) {
    if (delta[i - 1] * delta[i] <= 0) d[i] = 0;
    else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      d[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    }
  }
  const edge = (h0, h1, m0, m1) => {
    let val = ((2 * h0 + h1) * m0 - h0 * m1) / (h0 + h1);
    if (Math.sign(val) !== Math.sign(m0)) val = 0;
    else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(val) > Math.abs(3 * m0)) val = 3 * m0;
    return val;
  };
  d[0] = edge(h[0], h[1], delta[0], delta[1]);
  d[n - 1] = edge(h[n - 2], h[n - 3], delta[n - 2], delta[n - 3]);
  return d;
}

function pchipEval(xs, cols, yOut) {
  const n = xs.length;
  const numCols = cols[0].length;
  const slopes = Array.from({ length: numCols }, (_, c) => pchipSlopes(xs, cols.map(r => r[c])));
  const out = [];
  let seg = 0;
  for (const y of yOut) {
    while (seg < n - 2 && y > xs[seg + 1]) seg++;
    const h = xs[seg + 1] - xs[seg];
    const t = (y - xs[seg]) / h;
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const row = new Float64Array(numCols);
    for (let c = 0; c < numCols; c++) {
      row[c] = h00 * cols[seg][c] + h10 * h * slopes[c][seg] + h01 * cols[seg + 1][c] + h11 * h * slopes[c][seg + 1];
    }
    out.push(row);
  }
  return out;
}

window.runFemaleV1Deposit = async () => {
  // Original warm fair-peach feminine skin palette (zero reference image!)
  const SKIN = [248, 218, 194];
  const SKIN_SHADE = [218, 174, 150];
  const SKIN_DEEP = [190, 140, 118];

  // Clean dark slate-plum mannequin base set (visible only in Manequim mode when all outfits are OFF)
  const MANNEQUIN = [68, 60, 74];
  const MANNEQUIN_SHADE = [48, 42, 54];

  function evalFemaleBodyColor(name, xAbs, y, z, u) {
    const isTorso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
    const isLeg = name.startsWith('Pernas');
    const front = ease((z + 14) / 48);

    const neckCast = isTorso ? (1 - ease((y - 228) / 32)) * 0.65 : 0;
    const clavHollow =
      isTorso && y > 268 && y < 290 && front > 0.35
        ? bell((y - (280 - 0.14 * xAbs)) / 2.6) * ease((52 - xAbs) / 14) * ease((xAbs - 7) / 8) * 0.42 * front
        : 0;
    const bustUnder =
      isTorso && front > 0.38
        ? bell((y - (386 - 0.08 * Math.abs(xAbs - 30))) / 5.5) * ease((58 - xAbs) / 18) * ease((xAbs - 10) / 10) * 0.30 * front
        : 0;
    const waistShade =
      isTorso && front > 0.35
        ? bell((y - 442) / 28) * ease((xAbs - 36) / 18) * 0.18
        : 0;
    const kneeShade = isLeg
      ? bell((y - 796) / 12) * bell((xAbs - 51) / 14) * front * 0.24 +
        bell((y - 808) / 6) * bell((xAbs - 51) / 10) * front * 0.18
      : 0;
    const calfShade = isLeg
      ? bell((y - 875) / 26) * ease((xAbs - 66) / 18) * 0.16
      : 0;
    const limbEdge = isLeg ? ease((u - 0.72) / 0.28) * 0.28 : ease((u - 0.78) / 0.22) * 0.20;

    let col = mix3(SKIN, SKIN_SHADE, clamp(neckCast + clavHollow + bustUnder + waistShade + kneeShade + calfShade + limbEdge));
    if (isTorso && y > 226 && y < 268 && xAbs < 16 && z > 6) {
      col = mix3(col, SKIN_DEEP, bell((y - 242) / 10) * 0.24);
    }

    // Tasteful mannequin strapless bandeau (gy ~ 340..388) + briefs (gy ~ 552..626) on skin base
    if (isTorso && y >= 338 && y <= 390) {
      const upper = 342 + 0.0012 * xAbs * xAbs - front * 5;
      const lower = 387 - 0.0008 * xAbs * xAbs + front * 3;
      const inset = Math.min(y - upper, lower - y);
      if (inset > -1.4) {
        const mask = ease((inset + 0.9) / 1.8);
        const bc = mix3(MANNEQUIN, MANNEQUIN_SHADE, (1 - front) * 0.30 + (1 - ease(inset / 2.4)) * 0.42);
        return mix3(col, bc, mask);
      }
    }
    if (isTorso && y >= 550 && y <= 632) {
      const upper = 552 + 8 * front - 0.0012 * xAbs * xAbs;
      const lower = Math.max(upper + 14, 628 - front * Math.max(0, Math.hypot(xAbs, 14) - 14) * 0.75);
      const inset = Math.min(y - upper, lower - y);
      if (inset > -1.4) {
        const mask = ease((inset + 0.9) / 1.8);
        const bc = mix3(MANNEQUIN, MANNEQUIN_SHADE, (1 - front) * 0.32 + (1 - ease(inset / 2.4)) * 0.42);
        return mix3(col, bc, mask);
      }
    }
    return col;
  }

  const batches = [];

  function stroke(name, keys, step, kind, signs = [1, -1]) {
    const xs = keys.map(r => r[0]);
    const cols = keys.map(r => r.slice(1));
    const ys = [];
    for (let y = xs[0]; y <= xs[xs.length - 1] + 0.01; y += step) ys.push(y);
    const interp = pchipEval(xs, cols, ys);
    const numRails = cols[0].length / 2;

    for (const sign of signs) {
      const pts = [];
      const rgbs = [];
      for (let yi = 0; yi < ys.length; yi++) {
        const y = ys[yi];
        const row = interp[yi];
        const arc = new Float64Array(numRails);
        for (let k = 1; k < numRails; k++) {
          arc[k] = arc[k - 1] + Math.hypot(row[2 * k] - row[2 * (k - 1)], row[2 * k + 1] - row[2 * (k - 1) + 1]);
        }
        const total = arc[numRails - 1];
        const count = Math.ceil(total / step) + 1;
        for (let c = 0; c < count; c++) {
          const u = count > 1 ? c / (count - 1) : 0;
          const tArc = u * total;
          let seg = 0;
          while (seg < numRails - 2 && tArc > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const frac = (tArc - arc[seg]) / span;
          const x = row[2 * seg] * (1 - frac) + row[2 * (seg + 1)] * frac;
          const z = row[2 * seg + 1] * (1 - frac) + row[2 * (seg + 1) + 1] * frac;

          let rgb;
          if (kind === 'face') {
            const edgeFade = 1 - ease((u - 0.78) / 0.22);
            const browShade = bell((y - 163) / 7) * ease((32 - x) / 14) * 0.07;
            const cheekBlush = bell((x - 21) / 10) * bell((y - 188) / 8) * 0.16;
            const jawShade = ease((y - 212) / 20) * 0.12;
            const sideShade = ease((u - 0.58) / 0.28) * edgeFade * 0.10;
            const noseSide = sign > 0 ? bell((x - 1.8) / 1.0) * ease((y - 178) / 5) * (1 - ease((y - 196) / 3.5)) * 0.22 : 0;
            const noseTipUnder = bell(x / 1.9) * bell((y - 198) / 1.6) * 0.28;
            rgb = mix3(SKIN, SKIN_SHADE, Math.min(0.55, browShade + jawShade + sideShade + noseSide + noseTipUnder));
            if (cheekBlush > 0.01) {
              rgb = mix3(rgb, [242, 182, 170], cheekBlush);
            }
          } else if (kind === 'skull') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((y - 190) / 40) * 0.24);
          } else if (kind === 'ear') {
            rgb = [...SKIN];
          } else if (kind === 'limbBack') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((u - 0.62) / 0.38) * 0.44);
          } else {
            rgb = evalFemaleBodyColor(name, x, y, z, u);
          }

          pts.push([sign * x, y, z]);
          rgbs.push(rgb);
        }
      }
      batches.push({ name, pts, rgbs, size: step });
    }
  }

  // 1. PURE PROCEDURAL FEMALE HEAD (Oval-heart anime contour, gy = 103.5..233.5, faceOffsetY = -24)
  stroke('Rosto', [
    [103.5, 0, 0.1, 1.1, 0.0, 2.3, -0.2, 3.5, -0.5, 4.4, -0.9, 5.2, -1.4, 5.8, -2.0],
    [107.5, 0, 18.8, 3.6, 18.4, 7.2, 17.4, 10.8, 15.6, 14.0, 12.8, 16.4, 8.6, 17.8, 2.4],
    [115.5, 0, 32.5, 6.2, 32.0, 12.4, 30.2, 18.6, 27.2, 24.0, 22.0, 27.8, 14.0, 30.2, 2.4],
    [127.5, 0, 42.6, 8.0, 42.0, 16.0, 40.0, 24.0, 36.2, 31.0, 29.5, 36.0, 18.8, 38.8, 2.0],
    [143.0, 0, 48.2, 8.8, 47.6, 17.8, 45.4, 26.8, 41.2, 34.4, 33.6, 39.8, 21.2, 42.8, 1.2],
    [159.0, 0, 49.8, 8.8, 49.4, 18.0, 47.4, 27.2, 43.2, 34.8, 35.4, 40.2, 22.4, 43.0, 1.5],
    [174.0, 0, 48.6, 8.2, 48.4, 17.6, 46.8, 26.8, 43.4, 34.0, 36.0, 38.8, 23.4, 41.2, 2.8],
    [183.0, 0, 50.8, 6.4, 49.2, 16.6, 47.2, 25.6, 43.8, 32.6, 36.4, 37.2, 24.0, 39.4, 3.8],
    [190.0, 0, 54.4, 4.0, 50.4, 15.4, 47.8, 24.4, 44.2, 31.2, 36.6, 35.4, 24.5, 37.6, 5.0],
    [195.0, 0, 56.6, 3.6, 51.2, 14.6, 48.0, 23.4, 44.0, 29.8, 36.4, 33.8, 25.0, 35.8, 6.4],
    [200.5, 0, 51.4, 4.4, 49.8, 13.8, 47.2, 22.0, 43.2, 28.0, 35.8, 31.8, 25.4, 33.8, 8.4],
    [205.5, 0, 50.0, 4.8, 49.2, 13.0, 46.6, 20.6, 42.4, 26.2, 35.2, 29.8, 25.8, 31.6, 10.6],
    [211.5, 0, 50.2, 4.8, 49.2, 11.8, 46.2, 18.6, 41.4, 23.6, 34.4, 26.8, 26.4, 28.6, 13.8],
    [217.5, 0, 47.4, 4.0, 46.6, 9.8, 44.2, 15.4, 39.8, 19.6, 33.8, 22.4, 27.2, 24.0, 18.4],
    [223.5, 0, 45.2, 3.0, 44.6, 7.2, 42.6, 11.4, 39.2, 14.4, 34.4, 16.6, 28.8, 17.8, 23.4],
    [228.5, 0, 44.2, 2.0, 43.8, 4.4, 42.4, 6.8, 39.8, 8.6, 36.2, 9.8, 32.0, 10.6, 28.0],
    [232.0, 0, 42.4, 0.9, 42.2, 1.8, 41.4, 2.8, 40.2, 3.6, 38.6, 4.2, 36.4, 4.5, 34.2],
    [233.5, 0, 41.0, 0.2, 40.9, 0.4, 40.7, 0.6, 40.5, 0.8, 40.2, 1.0, 39.8, 1.1, 39.4],
  ], 0.44, 'face');

  stroke('Crânio', [
    [103.5, 5.8, -2.0, 4.4, -2.6, 2.6, -3.2, 0, -3.5],
    [107.5, 17.8, 2.4, 15.8, -8.2, 10.2, -17.0, 0, -20.8],
    [115.5, 30.2, 2.4, 27.2, -15.6, 18.8, -31.0, 0, -36.5],
    [127.5, 38.8, 2.0, 35.4, -22.8, 24.2, -39.5, 0, -45.2],
    [143.0, 42.8, 1.2, 39.4, -28.6, 26.8, -45.5, 0, -50.4],
    [159.0, 43.0, 1.5, 39.6, -30.2, 27.0, -47.2, 0, -52.2],
    [174.0, 41.2, 2.8, 37.8, -28.2, 25.8, -44.8, 0, -49.8],
    [183.0, 39.4, 3.8, 35.8, -25.6, 24.4, -41.6, 0, -47.2],
    [190.0, 37.6, 5.0, 33.8, -22.4, 22.8, -37.8, 0, -43.0],
    [195.0, 35.8, 6.4, 31.8, -18.8, 21.4, -33.6, 0, -39.2],
    [200.5, 33.8, 8.4, 29.8, -14.8, 20.0, -30.2, 0, -36.8],
    [205.5, 31.6, 10.6, 27.6, -11.2, 18.8, -27.5, 0, -35.2],
    [211.5, 28.6, 13.8, 24.8, -6.2, 17.2, -23.6, 0, -33.6],
    [217.5, 24.0, 18.4, 20.4, 1.8, 14.0, -16.2, 0, -31.0],
    [223.5, 17.8, 23.4, 15.0, 11.4, 10.2, -5.2, 0, -21.2],
    [228.5, 10.6, 28.0, 8.8, 21.0, 5.8, 9.6, 0, -0.5],
    [232.0, 4.5, 34.2, 3.4, 30.8, 2.0, 26.2, 0, 22.4],
    [233.5, 1.1, 39.4, 0.7, 38.9, 0.4, 38.4, 0, 38.0],
  ], 0.64, 'skull');

  // Smooth horizontal crown fill (eliminates concentric pole rings in Topo overhead view)
  {
    const crownPts = [];
    const crownRgbs = [];
    for (let cx = -21; cx <= 21; cx += 0.50) {
      for (let cz = -23; cz <= 21; cz += 0.50) {
        const rx = cx / 18.2;
        const rz = (cz + 0.8) / 20.0;
        const r2 = rx * rx + rz * rz;
        if (r2 > 1.04) continue;
        const cy = 103.3 + 4.25 * Math.pow(r2, 1.06);
        crownPts.push([cx, cy, cz]);
        crownRgbs.push([...SKIN]);
      }
    }
    batches.push({ name: 'Crânio', pts: crownPts, rgbs: crownRgbs, size: 0.56 });
  }

  stroke('Orelhas', [
    [166, 40, 4, 43, 0, 46, -5, 48, -9],
    [176, 39, 8, 44, 2, 48, -6, 50, -12],
    [186, 37, 9, 42, 3, 46, -6, 48, -12],
    [196, 35, 8, 39, 3, 42, -3, 44, -8],
  ], 0.46, 'ear');

  // 2. GRACEFUL ATHLETIC-FEMININE TORSO — S-curve spine, soft bust, tapered waist, proportional hips/glutes
  const torso = [
    [208, 0, 15, 7, 14, 14, 11, 20, 4, 22, -4, 19, -20, 0, -31],
    [232, 0, 16, 8, 15, 16, 12, 22, 3, 24, -7, 20, -24, 0, -35],
    [254, 0, 17, 10, 16, 21, 12, 29, 3, 35, -10, 28, -29, 0, -40],
    [274, 0, 22, 15, 21, 32, 16, 51, 5, 67, -11, 50, -38, 0, -47],
    [296, 0, 35, 22, 35, 46, 28, 70, 11, 82, -12, 68, -46, 0, -54],
    [328, 0, 46, 24, 48, 48, 39, 69, 14, 80, -10, 66, -47, 0, -55],
    [358, 0, 49, 25, 60, 46, 52, 62, 16, 70, -7, 57, -42, 0, -49],
    [388, 0, 42, 21, 46, 39, 39, 55, 13, 62, -5, 49, -35, 0, -41],
    [438, 0, 35, 18, 35, 34, 28, 45, 11, 53, -4, 42, -28, 0, -33],
    [484, 0, 37, 20, 37, 38, 30, 52, 12, 62, -5, 49, -31, 0, -36],
    [526, 0, 43, 24, 42, 46, 34, 64, 14, 77, -7, 63, -41, 0, -48],
    [568, 0, 46, 27, 45, 52, 37, 74, 16, 88, -10, 72, -52, 0, -60],
    [604, 0, 42, 23, 41, 46, 33, 68, 14, 84, -10, 68, -53, 0, -61],
    [632, 0, 30, 11, 29, 21, 24, 32, 12, 39, -5, 31, -35, 0, -42],
    [646, 0, 15, 4, 14, 7, 11, 10, 6, 12, -1, 9, -14, 0, -18],
  ];
  const band = (rows, i, j) => rows.map(r => [r[0], ...r.slice(1 + 2 * i, 1 + 2 * j)]);
  stroke('Tronco', band(torso, 0, 5), 0.92, 'front');
  stroke('Flancos', band(torso, 4, 6), 0.96, 'profile');
  stroke('Costas', band(torso, 5, 7), 0.98, 'back');

  // 3. PROPORTIONAL FEMALE LEGS — Smooth hip transition -> sculpted thigh -> clean knee -> shapely calf -> slender ankle
  const leg = [
    [564, 28, 2, 42, 22, 58, 30, 75, 17, 88, -7, 75, -39, 46, -37],
    [598, 12, 6, 33, 35, 54, 44, 76, 24, 89, -8, 75, -51, 32, -49],
    [646, 14, 5, 34, 34, 54, 43, 74, 22, 86, -8, 73, -48, 32, -45],
    [704, 20, 4, 36, 30, 53, 38, 70, 19, 80, -6, 68, -40, 35, -37],
    [756, 26, 3, 38, 25, 53, 33, 67, 17, 75, -5, 65, -33, 38, -31],
    [800, 31, 2, 40, 22, 52, 29, 66, 16, 72, -6, 62, -29, 41, -27],
    [842, 33, -4, 42, 15, 54, 21, 68, 10, 76, -11, 65, -39, 44, -36],
    [882, 32, -10, 42, 10, 56, 18, 70, 7, 78, -15, 67, -45, 44, -41],
    [930, 41, -13, 48, 6, 58, 13, 68, 3, 74, -15, 64, -36, 48, -33],
    [978, 45, -12, 50, 3, 58, 10, 66, 2, 71, -14, 62, -29, 50, -26],
    [1018, 45, -11, 50, 4, 57, 11, 64, 3, 69, -13, 61, -26, 50, -24],
    [1036, 44, -9, 49, 6, 57, 12, 64, 5, 69, -11, 61, -26, 49, -24],
  ];
  stroke('Pernas', band(leg, 0, 5), 0.96, 'legFront');
  stroke('Pernas · reverso', leg.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.96, 'legRear');

  // 4. SLENDER FEMALE ARMS — Closed Catmull cross-sections (strokeClosedSmooth -> zero vertical seam!)
  //    Shoulder [80, 304, -4] -> Elbow [115, 440, -4] -> Wrist [140, 558, 2]
  const arm = [
    [276, 61, 2,  66, 9,   74, 11,  82, 7,   85, -3,  80, -11,  72, -14,  64, -10],
    [288, 64, 2,  71, 12,  82, 15,  91, 9,   97, -4,  90, -17,  80, -19,  69, -13],
    [306, 65, 1,  73, 14,  84, 17,  96, 11,  104, -4, 96, -20,  84, -22,  71, -15],
    [328, 69, 1,  77, 13,  87, 16,  98, 10,  105, -4, 98, -19,  86, -22,  75, -15],
    [348, 74, 0,  81, 11,  90, 14,  99, 8,   106, -4, 99, -17,  89, -19,  79, -13],
    [372, 78, 0,  85, 11,  95, 14,  105, 9,  112, -4, 105, -18, 94, -20,  83, -14],
    [400, 86, 0,  93, 10,  103, 13, 113, 8,  119, -4, 112, -17, 102, -19, 92, -13],
    [424, 94, -1, 100, 8,  109, 11, 118, 6,  124, -4, 118, -15, 109, -17, 99, -11],
    [442, 99, -1, 106, 8,  114, 11, 123, 5,  129, -4, 123, -15, 114, -18, 105, -12],
    [464, 102, 0, 109, 10, 118, 13, 128, 7,  134, -3, 128, -16, 118, -18, 108, -11],
    [492, 110, 1, 116, 10, 124, 13, 133, 7,  139, -2, 132, -14, 124, -16, 114, -10],
    [524, 119, 2, 124, 10, 131, 12, 139, 6,  144, -1, 138, -11, 131, -12, 122, -7],
    [556, 127, 2, 132, 9,  138, 11, 145, 6,  151, 0,  144, -7,  138, -8,  130, -4],
    [568, 129, 2, 134, 9,  140, 10, 147, 6,  152, 1,  145, -6,  139, -7,  132, -4],
  ];

  function catmullClosedPoint(pts, u) {
    const n = pts.length;
    const t = ((u % 1) + 1) % 1 * n;
    const k = Math.floor(t);
    const s = t - k;
    const at = idx => pts[((idx % n) + n) % n];
    const p0 = at(k - 1);
    const p1 = at(k);
    const p2 = at(k + 1);
    const p3 = at(k + 2);
    const s2 = s * s;
    const s3 = s2 * s;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * s + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * s2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * s3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * s + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * s2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * s3),
    ];
  }

  function evalFemaleArmColor(x, y, z, cx, cz, halfW, halfD) {
    const nx = clamp((x - cx) / Math.max(7, halfW), -1.15, 1.15);
    const nz = clamp((z - cz) / Math.max(7, halfD), -1.15, 1.15);
    const rearShade = ease((-nz - 0.15) / 0.85) * 0.16;
    const deltoidSoft = bell((y - (336 - 3.0 * nx)) / 6.0) * ease((nx + 0.1) / 0.75) * ease((nz + 0.4) / 0.8) * 0.22;
    const elbowCrease = bell((y - (438 - 2.0 * nx)) / 2.2) * ease((nz - 0.35) / 0.5) * bell(nx / 0.58) * 0.28;
    const shade = clamp(rearShade + deltoidSoft + elbowCrease, 0, 0.44);
    return mix3(SKIN, SKIN_SHADE, shade);
  }

  function strokeClosedSmooth(name, keys, step, signs = [1, -1]) {
    const xs = keys.map(r => r[0]);
    const cols = keys.map(r => r.slice(1));
    const ys = [];
    for (let y = xs[0]; y <= xs[xs.length - 1] + 0.01; y += step) ys.push(y);
    const interp = pchipEval(xs, cols, ys);
    const numRails = cols[0].length / 2;

    for (const sign of signs) {
      const pts = [];
      const rgbs = [];
      for (let yi = 0; yi < ys.length; yi++) {
        const y = ys[yi];
        const row = interp[yi];
        const ctrl = [];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let k = 0; k < numRails; k++) {
          const rx = row[2 * k];
          const rz = row[2 * k + 1];
          ctrl.push([rx, rz]);
          if (rx < minX) minX = rx;
          if (rx > maxX) maxX = rx;
          if (rz < minZ) minZ = rz;
          if (rz > maxZ) maxZ = rz;
        }
        const cx = 0.5 * (minX + maxX);
        const cz = 0.5 * (minZ + maxZ);
        const halfW = 0.5 * (maxX - minX);
        const halfD = 0.5 * (maxZ - minZ);

        const fineN = 80;
        const fine = [];
        const arc = new Float64Array(fineN + 1);
        for (let m = 0; m <= fineN; m++) {
          const p = catmullClosedPoint(ctrl, m / fineN);
          fine.push(p);
          if (m > 0) arc[m] = arc[m - 1] + Math.hypot(p[0] - fine[m - 1][0], p[1] - fine[m - 1][1]);
        }
        const total = arc[fineN];
        const count = Math.max(8, Math.ceil(total / step));
        for (let c = 0; c < count; c++) {
          const target = (c / count) * total;
          let seg = 0;
          while (seg < fineN - 1 && target > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const frac = (target - arc[seg]) / span;
          const x = fine[seg][0] * (1 - frac) + fine[seg + 1][0] * frac;
          const z = fine[seg][1] * (1 - frac) + fine[seg + 1][1] * frac;
          pts.push([sign * x, y, z]);
          rgbs.push(evalFemaleArmColor(x, y, z, cx, cz, halfW, halfD));
        }
      }
      batches.push({ name, pts, rgbs, size: 0.72 });
    }
  }

  strokeClosedSmooth('Braços e palmas', arm, 0.62);

  // Deposit into sparse 3D spatial grid
  const groups = [];
  const allRecs = [];
  let cursor = 0;

  for (const batch of batches) {
    const pitch = batch.size < 0.6 ? 0.36 : 0.68;
    const map = new Map();
    for (let i = 0; i < batch.pts.length; i++) {
      const [px, py, pz] = batch.pts[i];
      const [r, g, b] = batch.rgbs[i];
      const kx = Math.round(px / pitch);
      const ky = Math.round(py / pitch);
      const kz = Math.round(pz / pitch);
      const key = kx + '_' + ky + '_' + kz;
      let acc = map.get(key);
      if (!acc) {
        acc = [0, 0, 0, 0, 0, 0, 0];
        map.set(key, acc);
      }
      acc[0] += px; acc[1] += py; acc[2] += pz;
      acc[3] += r; acc[4] += g; acc[5] += b;
      acc[6] += 1;
    }
    const start = cursor;
    for (const acc of map.values()) {
      const n = acc[6];
      allRecs.push([
        Math.round((acc[0] / n) * 16),
        Math.round((1092 - acc[1] / n) * 16),
        Math.round((acc[2] / n) * 16),
        Math.max(0, Math.min(255, Math.round(acc[3] / n))),
        Math.max(0, Math.min(255, Math.round(acc[4] / n))),
        Math.max(0, Math.min(255, Math.round(acc[5] / n))),
        Math.max(1, Math.min(255, Math.round(batch.size * 100))),
      ]);
      cursor++;
    }
    groups.push([batch.name, start, cursor]);
  }

  const buf = new ArrayBuffer(allRecs.length * 10);
  const dv = new DataView(buf);
  for (let i = 0; i < allRecs.length; i++) {
    const off = i * 10;
    const [x, y, z, r, g, b, s] = allRecs[i];
    dv.setInt16(off, x, true);
    dv.setInt16(off + 2, y, true);
    dv.setInt16(off + 4, z, true);
    dv.setUint8(off + 6, r);
    dv.setUint8(off + 7, g);
    dv.setUint8(off + 8, b);
    dv.setUint8(off + 9, s);
  }

  await fetch('/save-bin', { method: 'POST', body: buf });
  await fetch('/save-groups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(groups) });
  return { count: allRecs.length, groupCount: groups.length };
};
</script>
</body>
</html>`;

async function main() {
  let binBuf = null;
  let groupsText = null;

  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage);
    } else if (req.url === '/save-bin' && req.method === 'POST') {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        binBuf = Buffer.concat(chunks);
        res.writeHead(200);
        res.end('ok');
      });
    } else if (req.url === '/save-groups' && req.method === 'POST') {
      const chunks = [];
      req.on('data', c => chunks.push(c));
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

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await execFileAsync('npx', ['playwright-cli', 'open', `http://127.0.0.1:${port}/`]);
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runFemaleV1Deposit()'], { encoding: 'utf8' });
    console.log(stdout.trim());
    if (!binBuf || !groupsText) throw new Error('Deposit worker did not upload binary or groups JSON');
    fs.mkdirSync(path.dirname(OUT_BIN), { recursive: true });
    fs.writeFileSync(OUT_BIN, binBuf);
    fs.writeFileSync(OUT_GROUPS, groupsText);
    console.log(`Wrote ${OUT_BIN} (${binBuf.length} bytes) & ${OUT_GROUPS}`);
  } finally {
    try { await execFileAsync('npx', ['playwright-cli', 'close']); } catch {}
    fs.rmSync(path.resolve(ROOT, '.playwright-cli'), { recursive: true, force: true });
    server.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
