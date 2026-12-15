/**
 * Generates `public/assets/experiments/kira-pigment.bin` and `kira-groups.json`
 * using the exact Experiment 01/05 PCHIP spatial stroke rail sampling & voxel deposit
 * method from `src/assets/images/short_hair_turnaround_1796506621851.jpg`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_IMG = path.resolve(ROOT, 'src/assets/images/short_hair_turnaround_1796506621851.jpg');
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/kira-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/kira-groups.json');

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

window.runKiraDeposit = async () => {
  const img = new Image();
  img.src = '/kira.jpg';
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

  const SKIN = [245, 205, 175];
  const SKIN_SHADE = [223, 173, 145];
  const HAIR = [70, 66, 61];
  const HAIR_SHEEN = [88, 83, 76];
  const HAIR_SHADE = [49, 46, 42];
  const TANK = [54, 84, 120];
  const TANK_SHADE = [39, 63, 94];
  const TANK_HIGH = [68, 102, 142];
  const SHORTS = [60, 61, 72];
  const SHORTS_SHADE = [45, 46, 55];

  const mix3 = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };

  const isBg = ([r, g, b]) =>
    (r > 192 && g > 192 && b > 192) ||
    (b > 175 && g > 185 && r > 155 && Math.abs(g - b) < 25);

  function evalKiraTorsoOrLegColor(isTorso, isLeg, xAbs, xSigned, y, z, u) {
    const neckShade = 1 - ease((y - 242) / 56);
    const armPitShade = isTorso ? ease((u - 0.78) / 0.22) * ease((390 - y) / 45) * 0.25 : 0;
    const limbEdge = !isTorso ? ease((u - 0.72) / 0.28) * 0.35 : 0;
    const skinCol = mix3(SKIN, SKIN_SHADE, Math.min(1, neckShade * 0.85 + armPitShade + limbEdge));

    if ((isTorso || isLeg) && y > 306 && y < 696) {
      const front = ease((z + 18) / 48);
      const ySeam = 547 - 4 * front;

      // Evaluate Navy Tank Top color (clean 3D straps -> full torso below y = 376)
      const yNeckFront = 362 - 0.039 * xAbs * xAbs;
      const yNeckBack = 342 - 0.028 * xAbs * xAbs;
      const yNeck = yNeckBack + front * (yNeckFront - yNeckBack);
      const strapOuterX =
        y < 346
          ? 56 - 4 * Math.sin(((y - 310) / 36) * Math.PI)
          : 56 + 32 * ease((y - 346) / 34);
      const dTop = y - Math.max(310, yNeck);
      const dOuter = y >= 376 ? 20 : strapOuterX - xAbs;
      const upperInset = Math.min(dTop, dOuter);

      const bustGlow =
        front *
        Math.exp(-Math.pow((xAbs - 28) / 20, 2)) *
        Math.exp(-Math.pow((y - 392) / 22, 2)) *
        0.55;
      const underBust =
        front *
        Math.exp(-Math.pow((y - 420) / 14, 2)) *
        ease((54 - xAbs) / 30) *
        0.35;
      const tankHemEdge = 1 - ease((ySeam - y) / 2.6);
      let tankCol = mix3(TANK, TANK_HIGH, bustGlow);
      tankCol = mix3(tankCol, TANK_SHADE, Math.min(1, underBust + tankHemEdge * 0.45 + (1 - front) * 0.16));

      // Evaluate Charcoal Shorts color
      const inseamArch = 16 * ease((26 - xAbs) / 18) * ease((z + 30) / 50);
      const yLowerShorts = Math.max(ySeam + 30, 684 - inseamArch);
      const waistCrease = 1 - ease((y - ySeam) / 6);
      const hemCrease = 1 - ease((yLowerShorts - y) / 4.5);
      const pocketHint =
        front *
        Math.exp(-Math.pow((xAbs - 56) / 10, 2)) *
        Math.exp(-Math.pow((y - 595) / 22, 2)) *
        0.22;
      const gluteShadow = (1 - front) * ease((y - 635) / 24) * 0.25;
      const shortsCol = mix3(
        SHORTS,
        SHORTS_SHADE,
        Math.min(1, waistCrease * 0.72 + hemCrease * 0.55 + pocketHint + gluteShadow)
      );

      // Direct watertight transition between tank and shorts (zero skin bleed at waist seam)
      if (y >= ySeam - 3 && y <= yLowerShorts + 2.6) {
        if (y < ySeam + 3 && upperInset > 0) {
          const tWaist = ease((y - (ySeam - 1.5)) / 3.0);
          return mix3(tankCol, shortsCol, tWaist);
        }
        const botMask = ease((yLowerShorts - y + 1.4) / 2.8);
        return mix3(skinCol, shortsCol, botMask);
      }
      if (y < ySeam && upperInset > -2.6) {
        const tankMask = ease((upperInset + 1.4) / 2.8);
        return mix3(skinCol, tankCol, tankMask);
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
            // Map guide (x, y) into Kira face0 portrait (cx=326, eye@y=187, chin@y=290)
            const vChart = 119 + (y - 121) * 1.184;
            const fy = vChart <= 214.5
              ? 187 - (214.5 - vChart) * 0.79
              : 187 + (vChart - 214.5) * 1.35;
            const fx = 326 + sign * x * 1.045;
            rgb = lookup(fx, fy);
            const isOutlineOrInk = rgb[0] < 172 || rgb[0] - rgb[2] < 18;
            if (isBg(rgb) || isOutlineOrInk) rgb = [...SKIN];
            if (y > 232 && x < 20) {
              const mouthBlend = ease((y - 232) / 10) * ease((20 - x) / 10);
              rgb = mix3(rgb, SKIN, mouthBlend * 0.85);
            }
            const contour = 50 - 38 * Math.pow(Math.max(0, (y - 215) / 52), 1.6);
            const fade = Math.max(ease((u - 0.72) / 0.28), ease((x - contour + 6) / 7) * (y < 182 || y > 224 || x > 39 ? 1 : 0));
            const side = [SKIN[0] - 12 * ease((y - 175) / 65), SKIN[1] - 22 * ease((y - 175) / 65), SKIN[2] - 20 * ease((y - 175) / 65)];
            for (let k = 0; k < 3; k++) rgb[k] += fade * (side[k] - rgb[k]);
          } else if (kind === 'skull') {
            const t = ease((y - 180) / 70);
            rgb = mix3(SKIN, SKIN_SHADE, t * 0.45);
          } else if (kind === 'hairFront' || kind === 'hairSide' || kind === 'hairBack') {
            // Unified seamless dark espresso-ash bob with crown sheen and nape shadow (zero outline/grid seam)
            const ang = Math.atan2(sign * x, z);
            const strandWave = 0.5 + 0.5 * Math.cos(ang * 7.0 + sign * 0.35);
            const crownSheen = Math.exp(-Math.pow((y - 146) / 20, 2)) * (0.72 + 0.28 * strandWave);
            const napeShade = ease((y - 224) / 36) * (0.45 + 0.45 * ease((-z + 10) / 50));
            const templeShade = kind === 'hairFront' ? ease((y - 156) / 18) * 0.18 : 0;
            rgb = mix3(HAIR, HAIR_SHEEN, crownSheen);
            rgb = mix3(rgb, HAIR_SHADE, Math.min(1, napeShade * 0.78 + templeShade));
          } else if (kind === 'ear') {
            rgb = [...SKIN];
          } else if (kind === 'limbBack') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((u - 0.65) / 0.35) * 0.65);
          } else {
            const isTorso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
            const isLeg = name.startsWith('Pernas');
            rgb = evalKiraTorsoOrLegColor(isTorso, isLeg, x, sign * x, y, z, u);
          }

          pts.push([sign * x, y, z]);
          rgbs.push(rgb);
        }
      }
      batches.push({ name, pts, rgbs, size: step });
    }
  }

  // 1. Face & Skull (matching Maya's guide chart geometry)
  stroke('Rosto', [
    [121, 0, 7, 1, 7, 2, 6, 3, 5, 4, 4, 5, 3, 6, 2],
    [126, 0, 30, 5, 30, 10, 29, 15, 26, 18, 22, 21, 17, 23, 7],
    [140, 0, 54, 7, 54, 16, 52, 25, 47, 32, 40, 37, 29, 40, 6],
    [164, 0, 66, 7, 66, 17, 64, 30, 59, 41, 49, 48, 34, 51, 3],
    [184, 0, 67, 7, 67, 18, 65, 31, 60, 41, 50, 48, 33, 50, 3],
    [198, 0, 64, 7, 63, 18, 59, 30, 56, 40, 50, 45, 36, 48, 4],
    [207, 0, 66, 8, 63, 18, 60, 29, 58, 39, 51, 44, 35, 47, 5],
    [220, 0, 75, 6, 67, 16, 63, 26, 59, 36, 50, 42, 36, 44, 6],
    [226, 0, 69, 7, 65, 16, 62, 26, 58, 35, 49, 41, 34, 43, 8],
    [232, 0, 65, 7, 64, 16, 60, 26, 55, 34, 46, 39, 33, 41, 12],
    [242, 0, 64, 6, 63, 14, 60, 24, 54, 31, 47, 36, 37, 38, 25],
    [250, 0, 58, 6, 58, 12, 56, 19, 52, 25, 48, 29, 42, 31, 35],
    [260, 0, 56, 4, 56, 7, 55, 10, 54, 13, 52, 16, 49, 18, 46],
    [266, 0, 51, 1, 51, 2, 51, 3, 50, 4, 50, 5, 50, 6, 49],
  ], 0.49, 'face');

  stroke('Crânio', [
    [121, 6, 2, 5, -2, 3, -4, 0, -5],
    [126, 23, 7, 20, -10, 14, -21, 0, -25],
    [140, 40, 6, 37, -22, 23, -40, 0, -46],
    [164, 51, 3, 47, -35, 30, -55, 0, -61],
    [184, 50, 3, 46, -36, 29, -58, 0, -64],
    [207, 47, 5, 42, -34, 27, -53, 0, -58],
    [220, 44, 6, 39, -24, 24, -43, 0, -49],
    [232, 41, 12, 35, -12, 24, -28, 0, -33],
    [242, 38, 25, 31, 8, 21, -15, 0, -26],
    [250, 31, 35, 26, 16, 16, 0, 0, -22],
    [260, 18, 46, 15, 34, 11, 24, 0, 15],
    [266, 6, 49, 4, 48, 2, 47, 0, 46],
  ], 0.72, 'skull');

  // 2. Kira's Short Bob Hair (Cabelo) - Soft curved bob silhouette with gentle inward jaw tips
  stroke('Cabelo', [
    [114, 0, 10, 8, 10, 14, 7, 19, 2, 22, -6, 17, -14, 0, -18],
    [121, 0, 36, 12, 36, 22, 33, 30, 26, 34, 12, 30, -24, 0, -42],
    [134, 0, 57, 16, 57, 30, 52, 42, 40, 47, 16, 42, -38, 0, -60],
    [150, 0, 67, 16, 68, 34, 60, 49, 44, 57, 15, 51, -48, 0, -69],
    [164, 16, 68, 28, 64, 42, 54, 54, 37, 61, 12, 55, -52, 0, -73],
    [176, 34, 65, 43, 59, 53, 47, 59, 29, 64, 10, 58, -54, 0, -75],
    [192, 46, 50, 50, 44, 56, 31, 61, 16, 65, 2, 58, -54, 0, -75],
    [214, 48, 38, 52, 30, 58, 19, 63, 6, 66, -12, 56, -51, 0, -73],
    [238, 46, 33, 51, 26, 56, 16, 61, 3, 62, -16, 51, -46, 0, -68],
    [258, 40, 29, 44, 23, 48, 15, 52, 5, 52, -14, 41, -39, 0, -58],
    [270, 31, 24, 35, 20, 38, 14, 40, 6, 39, -12, 29, -32, 0, -44],
  ], 0.62, 'hairBack');

  // Softly parted front bangs framing forehead cleanly above eyebrows
  stroke('Cabelo', [
    [122, 0, 38, 12, 37, 22, 34, 30, 26],
    [136, 0, 58, 14, 58, 28, 53, 40, 42],
    [151, 12, 68, 25, 65, 39, 57, 48, 44],
    [163, 30, 66, 39, 60, 48, 51, 53, 38],
    [172, 44, 57, 48, 51, 53, 43, 56, 33],
  ], 0.56, 'hairFront');

  stroke('Orelhas', [
    [195, 47, 8, 50, 2, 52, -3, 53, -7],
    [201, 45, 13, 50, 5, 54, -6, 57, -14],
    [211, 43, 14, 49, 6, 55, -8, 58, -16],
    [220, 42, 12, 46, 6, 50, -4, 53, -10],
    [229, 41, 9, 42, 6, 43, 4, 44, 1],
  ], 0.46, 'ear');

  // 3. Torso (Front, Flanks, Back) with Kira's Navy Tank & Charcoal Shorts
  const torso = [
    [224, 0, 22, 6, 21, 13, 19, 19, 11, 22, 1, 19, -18, 0, -29],
    [269, 0, 23, 8, 21, 16, 16, 21, 8, 23, -4, 19, -22, 0, -28],
    [284, 0, 21, 11, 19, 20, 12, 24, 4, 28, -7, 23, -26, 0, -34],
    [297, 0, 26, 16, 24, 32, 21, 46, 13, 59, -9, 48, -31, 0, -41],
    [310, 0, 31, 20, 30, 43, 23, 63, 13, 76, -12, 54, -37, 0, -46],
    [333, 0, 46, 24, 44, 48, 32, 65, 17, 75, -10, 62, -38, 0, -52],
    [356, 0, 58, 25, 65, 48, 58, 64, 35, 70, -6, 59, -38, 0, -54],
    [387, 0, 71, 29, 84, 52, 77, 69, 53, 74, 5, 61, -32, 0, -47],
    [402, 0, 69, 29, 80, 52, 72, 68, 48, 73, 5, 60, -32, 0, -43],
    [429, 0, 71, 24, 68, 45, 55, 58, 35, 64, 7, 53, -24, 0, -33],
    [468, 0, 65, 22, 64, 41, 53, 52, 34, 57, 12, 45, -13, 0, -22],
    [506, 0, 68, 25, 66, 46, 56, 60, 36, 68, 9, 55, -22, 0, -34],
    [542, 0, 65, 30, 62, 55, 52, 73, 29, 83, -2, 66, -39, 0, -53],
    [561, 0, 63, 30, 60, 59, 46, 79, 26, 88, -6, 70, -46, 0, -61],
    [578, 0, 59, 29, 56, 55, 44, 72, 25, 83, -9, 65, -53, 0, -62],
    [599, 0, 54, 18, 51, 35, 38, 47, 19, 55, -8, 46, -52, 0, -56],
    [616, 0, 40, 9, 39, 15, 35, 21, 22, 24, 1, 19, -30, 0, -39],
    [623, 0, 22, 3, 22, 6, 20, 8, 15, 9, 0, 6, -15, 0, -20],
  ];
  const band = (rows, i, j) => rows.map(r => [r[0], ...r.slice(1 + 2 * i, 1 + 2 * j)]);
  stroke('Tronco', band(torso, 0, 5), 0.92, 'front');
  stroke('Flancos', band(torso, 4, 6), 0.96, 'profile');
  stroke('Costas', band(torso, 5, 7), 1.0, 'back');

  // 4. Legs
  const leg = [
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
  stroke('Pernas', band(leg, 0, 5), 0.98, 'legFront');
  stroke('Pernas · reverso', leg.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.98, 'legRear');

  // 5. Arms & Fingers matching armGuide wrist [155, 582, 24]
  const arm = [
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
    const rows = fp.map(([y, x, w, z]) => [y, x-w, z, x-0.6*w, z+0.75*w, x, z+w, x+0.68*w, z+0.64*w, x+w, z-0.2*w, x+0.4*w, z-w, x-0.6*w, z-0.84*w]);
    stroke('Dedo ' + (idx + 1), band(rows, 0, 5), 0.58, 'armFront');
    stroke('Dedo ' + (idx + 1) + ' · reverso', rows.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.58, 'limbBack');
  });

  // Deposit into sparse 3D spatial grid per stroke batch (exact same format as deposit.py)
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
    } else if (req.url === '/kira.jpg') {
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
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runKiraDeposit()'], { encoding: 'utf8' });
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
