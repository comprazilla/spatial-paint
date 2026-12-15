/**
 * Generates `public/assets/experiments/elf-mannequin-pigment.bin` and `elf-mannequin-groups.json`
 * using Study 05's PCHIP spatial stroke-rail sampling & voxel deposit method from
 * `src/assets/images/elf_mannequin_fresh_vertical_1797301236981.jpg`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_IMG = path.resolve(ROOT, 'src/assets/images/elf_mannequin_fresh_vertical_1797301236981.jpg');
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/elf-mannequin-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/elf-mannequin-groups.json');

const htmlPage = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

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

window.runElfDeposit = async () => {
  const img = new Image();
  img.src = '/elf1.jpg';
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pxData = ctx.getImageData(0, 0, W, H).data;

  function lookup(x, y) {
    const cx = Math.max(0, Math.min(W - 1.001, x));
    const cy = Math.max(0, Math.min(H - 1.001, y));
    const x0 = Math.floor(cx), y0 = Math.floor(cy);
    const fx = cx - x0, fy = cy - y0;
    const i00 = (y0 * W + x0) * 4, i10 = (y0 * W + x0 + 1) * 4;
    const i01 = ((y0 + 1) * W + x0) * 4, i11 = ((y0 + 1) * W + x0 + 1) * 4;
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a = pxData[i00 + k] * (1 - fx) + pxData[i10 + k] * fx;
      const b = pxData[i01 + k] * (1 - fx) + pxData[i11 + k] * fx;
      out[k] = a * (1 - fy) + b * fy;
    }
    return out;
  }

  // Palette sampled directly from Sheet 1 (elf_mannequin_fresh_vertical_1797301236981.jpg)
  const SKIN = [247, 233, 215];
  const SKIN_SHADE = [222, 184, 162];
  const BIKINI = [247, 243, 231];
  const BIKINI_SHADE = [224, 215, 202];

  const mix3 = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };
  const isBg = ([r, g, b]) => r > 235 && g > 228 && b > 218;

  function evalElfBodyColor(isTorso, isLeg, xAbs, y, z, u) {
    const neckShade = 1 - ease((y - 242) / 56);
    const limbEdge = !isTorso ? ease((u - 0.72) / 0.28) * 0.34 : ease((u - 0.80) / 0.20) * 0.24;
    const skinCol = mix3(SKIN, SKIN_SHADE, Math.min(1, neckShade * 0.82 + limbEdge));

    if ((isTorso || isLeg) && y > 335 && y < 632) {
      const front = ease((z + 32) / 76);
      // Strapless bandeau top (gy ~ 347..392)
      if (y < 440) {
        const upper = 352 + 0.0014 * xAbs * xAbs - front * 6;
        const lower = 396 - 0.0008 * xAbs * xAbs + front * 3;
        const inset = Math.min(y - upper, lower - y);
        if (inset > -2.2) {
          const cloth = ease((inset + 1.1) / 2.2);
          const seam = 1 - ease((inset - 0.5) / 2.8);
          const col = mix3(BIKINI, BIKINI_SHADE, seam * 0.65 + (1 - front) * 0.16);
          return mix3(skinCol, col, cloth);
        }
      }
      // Classic mannequin bikini brief (gy ~ 526..615)
      if (y > 505) {
        const upper = 524 + 16 * front - 0.0018 * xAbs * xAbs;
        const lower = Math.max(
          upper + 16,
          614 - (1 - front) * 0.0055 * xAbs * xAbs - front * Math.max(0, Math.hypot(xAbs, 14) - 14) * 0.90
        );
        const inset = Math.min(y - upper, lower - y);
        if (inset > -2.2) {
          const cloth = ease((inset + 1.1) / 2.2);
          const seam = 1 - ease((inset - 0.5) / 2.8);
          const col = mix3(BIKINI, BIKINI_SHADE, seam * 0.68 + (1 - front) * 0.14);
          return mix3(skinCol, col, cloth);
        }
      }
    }
    return skinCol;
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
            // Pure smooth anime elf skin tone with delicate cheek/jaw warmth that blends seamlessly into Crânio at u=1
            const edgeFade = 1 - ease((u - 0.78) / 0.22);
            const browShade = Math.exp(-Math.pow((y - 196) / 14, 2)) * ease((36 - x) / 16) * 0.05;
            const cheekBlush = Math.exp(-Math.pow((x - 26) / 11, 2)) * Math.exp(-Math.pow((y - 220) / 9, 2)) * 0.14;
            const jawShade = ease((y - 246) / 18) * 0.12;
            const sideShade = ease((u - 0.56) / 0.28) * edgeFade * 0.08;
            const noseTipShade = Math.exp(-Math.pow(x / 1.7, 2)) * Math.exp(-Math.pow((y - 221.5) / 2.0, 2)) * 0.20;
            rgb = mix3(SKIN, SKIN_SHADE, Math.min(0.55, browShade + jawShade + sideShade + noseTipShade));
            if (cheekBlush > 0.01) {
              rgb = mix3(rgb, [242, 200, 186], cheekBlush);
            }
          } else if (kind === 'skull') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((y - 216) / 48) * 0.28);
          } else if (kind === 'ear') {
            rgb = [...SKIN];
          } else if (kind === 'limbBack') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((u - 0.65) / 0.35) * 0.60);
          } else {
            const isTorso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
            const isLeg = name.startsWith('Pernas');
            rgb = evalElfBodyColor(isTorso, isLeg, x, y, z, u);
          }

          pts.push([sign * x, y, z]);
          rgbs.push(rgb);
        }
      }
      batches.push({ name, pts, rgbs, size: step });
    }
  }

  // 1. Face & Skull — measured directly from Sheet 1 front & side silhouettes:
  //    smooth oval anime dome crown (117.5..182), dainty refined nose tip (@ y=217, z=65),
  //    smooth V-taper jawline coming to a crisp delicate chin point (@ y=263.5) with graceful upward throat curve
  stroke('Rosto', [
    [117.5, 0, 2, 0.4, 2, 0.8, 1.8, 1.2, 1.6, 1.5, 1.2, 1.8, 0.8, 2.0, 0.2],
    [121, 0, 22, 3.5, 21.8, 7, 21, 10.5, 19.2, 13.5, 16, 15.8, 11, 17.0, 4],
    [128, 0, 43, 6.5, 42.5, 14, 40.5, 21, 36.5, 26.5, 30, 30.2, 20, 31.8, 4],
    [138, 0, 55, 8.2, 54.5, 18.5, 52, 28.5, 47, 36, 38.5, 40.8, 26, 42.8, 3],
    [152, 0, 60.5, 9, 60, 20.5, 58, 32.5, 53.5, 41.5, 43.5, 46.8, 29, 49.0, 2],
    [168, 0, 61.5, 9, 61.5, 21, 59.5, 34, 55, 44, 44, 49.5, 29, 51.4, 1],
    [182, 0, 61.5, 9, 61.5, 21, 59.5, 34, 55, 44, 44, 49.2, 29, 51.0, 2],
    [196, 0, 58, 8, 57.5, 20, 55, 32, 52, 41, 44, 46.5, 30, 48.5, 3],
    [206, 0, 58.5, 8, 57.5, 19, 56, 31, 53, 40, 45, 44.8, 31, 46.8, 4],
    [217, 0, 65.0, 4.2, 60.2, 15.5, 57.2, 27, 53.8, 36, 46, 42.5, 32, 45.0, 5],
    [223, 0, 63.0, 4.8, 59.8, 15, 57.0, 26, 53.2, 34.5, 45, 40.5, 32, 43.0, 6],
    [229, 0, 60.2, 5.6, 59.0, 14, 56.2, 24, 51.8, 32, 43.5, 37.2, 31, 39.2, 9],
    [237, 0, 59.2, 5.2, 58.4, 13, 55.6, 21.5, 50.8, 28, 42.5, 32.0, 31, 33.8, 14],
    [245, 0, 56.2, 4.6, 55.6, 10.6, 53.2, 17.2, 48.4, 22.0, 41, 25.0, 31, 26.2, 20],
    [252, 0, 53.6, 3.4, 53.2, 7.6, 51.2, 11.8, 47.4, 14.8, 41.8, 16.6, 34, 17.4, 27],
    [258, 0, 50.8, 1.8, 50.5, 3.8, 49.4, 5.8, 47.2, 7.4, 43.8, 8.4, 39.5, 8.8, 36],
    [261.8, 0, 48.6, 0.7, 48.4, 1.4, 47.8, 2.2, 47.0, 2.8, 45.8, 3.2, 44.2, 3.4, 42.6],
    [263.5, 0, 47.2, 0.1, 47.1, 0.2, 47.0, 0.3, 46.8, 0.4, 46.6, 0.45, 46.2, 0.5, 45.8],
  ], 0.47, 'face');

  stroke('Crânio', [
    [117.5, 2.0, 0.2, 1.6, -1.2, 1.0, -2.0, 0, -2.2],
    [121, 17.0, 4, 14.8, -8, 10, -17, 0, -20],
    [128, 31.8, 4, 28, -16, 19, -32, 0, -37],
    [138, 42.8, 3, 39, -25, 25.5, -43, 0, -49],
    [152, 49.0, 2, 45.5, -33, 29.5, -51, 0, -56.5],
    [168, 51.4, 1, 47, -36, 30, -54, 0, -59],
    [182, 51.0, 2, 46, -35, 29, -53, 0, -58],
    [196, 48.5, 3, 43, -33, 27, -49, 0, -55],
    [206, 46.8, 4, 41, -30, 26, -45, 0, -51],
    [217, 45.0, 5, 39, -24, 24, -40, 0, -45],
    [223, 43.0, 6, 37, -19, 23, -34, 0, -39],
    [229, 39.2, 9, 33, -13, 21, -28, 0, -33],
    [237, 33.8, 14, 28, -5, 19, -21, 0, -28],
    [245, 26.2, 20, 21.5, 5, 14.5, -12, 0, -23],
    [252, 17.4, 27, 14, 17, 9, 4, 0, -12],
    [258, 8.8, 36, 6.8, 29, 4.2, 21, 0, 14],
    [261.8, 3.4, 42.6, 2.4, 39.5, 1.2, 36.5, 0, 35.0],
    [263.5, 0.5, 45.8, 0.35, 45.0, 0.2, 44.2, 0, 43.8],
  ], 0.70, 'skull');

  stroke('Orelhas', [
    [195, 47, 8, 50, 2, 52, -3, 53, -7],
    [201, 45, 13, 50, 5, 54, -6, 57, -14],
    [211, 43, 14, 49, 6, 55, -8, 58, -16],
    [220, 42, 12, 46, 6, 50, -4, 53, -10],
    [229, 41, 9, 42, 6, 43, 4, 44, 1],
  ], 0.46, 'ear');

  // 2. Torso (slender athletic elf silhouette matching Sheet 1 front & side profiles)
  const torso = [
    [228, 0, 18, 6, 17, 13, 15, 18, 8, 20, 0, 17, -18, 0, -27],
    [266, 0, 20, 8, 18, 15, 14, 19.5, 6, 21.5, -4, 17.5, -21, 0, -27],
    [284, 0, 20, 10, 18, 19, 11, 23, 4, 27, -7, 22, -26, 0, -34],
    [297, 0, 25, 15, 23, 31, 20, 45, 12, 58, -9, 47, -30, 0, -40],
    [310, 0, 30, 19, 29, 42, 22, 62, 12, 75, -11, 53, -36, 0, -45],
    [333, 0, 45, 24, 43, 47, 31, 64, 16, 74, -10, 61, -37, 0, -51],
    [356, 0, 58, 24, 65, 47, 57, 63, 34, 68, -6, 58, -37, 0, -53],
    [387, 0, 71, 28, 84, 51, 76, 67, 52, 71, 5, 59, -31, 0, -46],
    [402, 0, 68, 28, 79, 51, 71, 66, 47, 70, 5, 58, -31, 0, -42],
    [429, 0, 70, 23, 66, 44, 53, 56, 34, 61, 7, 51, -23, 0, -32],
    [468, 0, 64, 21, 62, 39, 51, 50, 32, 55, 11, 44, -13, 0, -21],
    [506, 0, 66, 24, 63, 44, 54, 58, 34, 66, 8, 53, -22, 0, -34],
    [542, 0, 64, 29, 60, 54, 50, 71, 28, 82, -2, 65, -39, 0, -54],
    [561, 0, 62, 29, 59, 58, 45, 78, 25, 88, -6, 70, -46, 0, -61],
    [578, 0, 58, 28, 55, 54, 43, 72, 24, 83, -9, 65, -53, 0, -62],
    [599, 0, 53, 18, 50, 35, 38, 47, 19, 56, -8, 47, -52, 0, -56],
    [616, 0, 40, 9, 39, 15, 35, 22, 22, 25, 1, 20, -30, 0, -39],
    [623, 0, 22, 3, 22, 6, 20, 8, 15, 9, 0, 6, -15, 0, -20],
  ];
  const band = (rows, i, j) => rows.map(r => [r[0], ...r.slice(1 + 2 * i, 1 + 2 * j)]);
  stroke('Tronco', band(torso, 0, 5), 0.92, 'front');
  stroke('Flancos', band(torso, 4, 6), 0.96, 'profile');
  stroke('Costas', band(torso, 5, 7), 1.0, 'back');

  // 3. Wider separated legs matching Sheet 1 stance (hip x~63, knee x~79.4, ankle x~117)
  const legBase = [
    [552, 52, 0, 58, 9, 66, 12, 74, 9, 78, 0, 70, -8, 59, -10],
    [563, 38, 3, 50, 25, 64, 34, 79, 25, 88, -4, 76, -32, 50, -30],
    [583, 23, 8, 42, 40, 62, 47, 85, 30, 94, -6, 78, -56, 41, -51],
    [605, 13, 10, 30, 41, 58, 50, 86, 28, 97, -5, 79, -65, 35, -54],
    [628, 7, 2, 20, 39, 51, 51, 85, 30, 97, -4, 78, -59, 30, -52],
    [660, 7, 0, 21, 39, 49, 51, 82, 30, 94, -5, 75, -46, 28, -44],
    [701, 11, 1, 23, 37, 48, 48, 76, 30, 87, -4, 69, -43, 29, -39],
    [750, 13, 1, 24, 26, 44, 38, 65, 27, 76, 1, 61, -37, 30, -34],
    [791, 13, 1, 22, 22, 39, 30, 59, 22, 68, 0, 55, -30, 28, -29],
    [804, 13, 1, 22, 22, 40, 29, 59, 20, 68, -3, 55, -33, 27, -29],
    [838, 20, -12, 29, 7, 45, 13, 62, 5, 72, -14, 60, -41, 35, -39],
    [881, 19, -18, 28, 3, 46, 10, 66, 1, 76, -19, 65, -50, 33, -49],
    [919, 23, -21, 30, -1, 46, 5, 63, -3, 72, -22, 60, -48, 35, -44],
    [967, 27, -18, 32, -4, 45, 1, 57, -6, 63, -18, 56, -39, 34, -37],
    [1015, 28, -15, 33, -3, 43, 1, 53, -4, 57, -15, 51, -33, 36, -30],
    [1035, 26, -13, 32, 1, 42, 5, 52, -1, 58, -14, 52, -33, 34, -31],
    [1058, 23, -5, 29, 18, 44, 28, 56, 17, 64, -6, 54, -40, 33, -39],
    [1075, 23, 12, 26, 48, 44, 62, 61, 54, 72, 16, 55, -39, 31, -36],
    [1083, 23, 33, 27, 74, 42, 79, 62, 74, 74, 46, 55, -38, 30, -36],
    [1091, 29, 64, 32, 73, 41, 76, 55, 72, 62, 62, 50, 22, 36, 20],
  ];
  // Shift leg outward progressively from hip (y=585 -> +4) to ankle/foot (y=1028 -> +74.5)
  const leg = legBase.map(row => {
    const y = row[0];
    const t = Math.max(0, (y - 570) / (1028 - 570));
    const dx = 4 + 70.5 * t;
    const out = [y];
    for (let k = 1; k < row.length; k += 2) {
      out.push(row[k] + dx, row[k + 1]);
    }
    return out;
  });
  stroke('Pernas', band(leg, 0, 5), 0.98, 'legFront');
  stroke('Pernas · reverso', leg.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.98, 'legRear');

  // 4. Wide A-Pose Arms (shoulder [76,326,-5] -> elbow [139,449,-4] -> wrist [202,555,16])
  const armBase = [
    [299, 57, 0, 59, 3, 61, 5, 63, 2, 65, 0, 63, -7, 59, -6],
    [309, 53, 0, 59, 15, 71, 20, 82, 10, 88, -3, 80, -24, 62, -21],
    [335, 58, 2, 65, 19, 80, 29, 96, 19, 101, -3, 88, -36, 67, -30],
    [362, 69, 4, 75, 20, 86, 28, 99, 16, 105, -6, 94, -32, 77, -26],
    [393, 74, 1, 79, 18, 91, 24, 104, 13, 110, -7, 98, -28, 81, -23],
    [430, 80, 0, 86, 14, 98, 19, 113, 11, 118, -7, 106, -29, 87, -22],
    [457, 89, 0, 95, 15, 106, 20, 121, 13, 128, -6, 115, -27, 97, -23],
    [482, 95, 6, 103, 20, 116, 25, 131, 15, 137, -2, 124, -23, 103, -17],
    [522, 113, 13, 121, 26, 131, 29, 142, 23, 149, 8, 140, -12, 121, -9],
    [557, 130, 17, 137, 29, 146, 32, 155, 26, 160, 16, 152, 1, 139, 3],
    [582, 142, 25, 148, 35, 156, 36, 164, 32, 170, 22, 162, 10, 149, 11],
    [592, 145, 29, 151, 39, 161, 39, 172, 36, 181, 28, 170, 16, 151, 17],
    [610, 149, 33, 155, 42, 165, 41, 177, 43, 188, 33, 174, 22, 154, 25],
    [629, 149, 36, 156, 43, 166, 45, 177, 44, 187, 36, 173, 30, 154, 29],
    [633, 150, 37, 156, 42, 166, 43, 176, 41, 185, 37, 173, 32, 155, 32],
  ];
  // Rotate/widen arm smoothly around shoulder pivot [76, 326, -5] by +0.20 rad so wrist reaches [202, 555, 16]
  const ang = 0.195;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const rotArm = (x, y, z) => {
    if (y <= 326) return [x, y, z];
    const rx = x - 76, ry = y - 326;
    return [76 + rx * ca + ry * sa, 326 - rx * sa + ry * ca, z - 8 * Math.min(1, (y - 326) / 256)];
  };
  const arm = armBase.map(row => {
    const [, yRot] = rotArm(row[7], row[0], row[8]);
    const out = [yRot];
    for (let k = 1; k < row.length; k += 2) {
      const [nx, , nz] = rotArm(row[k], row[0], row[k + 1]);
      out.push(nx, nz);
    }
    return out;
  });
  stroke('Braços e palmas', band(arm, 0, 5), 0.82, 'armFront');
  stroke('Braços e palmas · reverso', arm.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.82, 'limbBack');

  const fingerPaths = [
    [[590,174,6,33],[600,184,8,39],[610,195,8,44],[617,204,4,48],[619,205,1,48]],
    [[626,181,6,37],[640,192,5,38],[653,198,4,42],[661,200,2,45]],
    [[627,173,6,36],[640,176,5,36],[657,181,4,40],[670,184,3,43],[672,184,1,43]],
    [[627,163,6,36],[641,165,5,36],[657,166,4,39],[669,167,3,43],[671,167,1,44]],
    [[627,154,5,37],[640,151,4,38],[653,149,3,42],[660,148,1,45]],
  ];
  fingerPaths.forEach((fp, idx) => {
    const rows = fp.map(([y, x, w, z]) => {
      const r0 = [y, x-w, z, x-0.6*w, z+0.75*w, x, z+w, x+0.68*w, z+0.64*w, x+w, z-0.2*w, x+0.4*w, z-w, x-0.6*w, z-0.84*w];
      const [, yRot] = rotArm(x, y, z);
      const out = [yRot];
      for (let k = 1; k < r0.length; k += 2) {
        const [nx, , nz] = rotArm(r0[k], y, r0[k + 1]);
        out.push(nx, nz);
      }
      return out;
    });
    stroke('Dedo ' + (idx + 1), band(rows, 0, 5), 0.58, 'armFront');
    stroke('Dedo ' + (idx + 1) + ' · reverso', rows.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.58, 'limbBack');
  });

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
  const imgBytes = fs.readFileSync(SRC_IMG);
  let binBuf = null;
  let groupsText = null;

  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(htmlPage);
    } else if (req.url === '/elf1.jpg') {
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(imgBytes);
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
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runElfDeposit()'], { encoding: 'utf8' });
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
