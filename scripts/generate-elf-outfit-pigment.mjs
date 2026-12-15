/**
 * Generates `public/assets/experiments/elf-outfit-pigment.bin` and `elf-outfit-groups.json`
 * for Elf Sheet 2 (Lyra Elfa · Folha 2 · Camadas Separadas) using the exact Experiment 05
 * PCHIP spatial stroke rail sampling & sparse 3D voxel deposit method.
 *
 * TRUE MULTI-LAYER ARCHITECTURE:
 * - Base Body Layer (100% intact Folha 1 Mannequin underneath: skin + white bikini, full arms & legs):
 *     Rosto, Crânio, Tronco, Flancos, Costas, Pernas, Pernas · reverso, Braços e palmas, Braços e palmas · reverso
 * - Separate 3D Hair & Outfit Layers (proud physical 3D shells over the base body, individually toggleable!):
 *     Cabelo
 *     Roupa · Camiseta & Roupa · Camiseta · mangas (sage green short-sleeve t-shirt)
 *     Roupa · Shorts & Roupa · Saia (dark olive fitted shorts with side/back pockets + 3D asymmetric front wrap skirt flap)
 *     Roupa · Bracelete (brown leather wrist bracelet perpendicular to character's left wrist)
 *     Roupa · Botas (short brown leather ankle boots with curved cuff, quarter stitch, smooth rounded toe, dark sole & stacked heel)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_IMG = path.resolve(ROOT, 'src/assets/images/elf_outfit_fresh_vertical_1797301239673.jpg');
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/elf-outfit-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/elf-outfit-groups.json');

const htmlPage = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const bell = x => Math.exp(-x * x);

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

window.runElfOutfitDeposit = async () => {
  const img = new Image();
  img.src = '/elf2.jpg';
  await img.decode();

  // Exact palettes sampled from Sheet 1 (Mannequin Base) & Sheet 2 (Hair + Outfit Layers)
  const SKIN = [247, 233, 215];
  const SKIN_SHADE = [222, 184, 162];
  const BIKINI = [247, 243, 231];
  const BIKINI_SHADE = [224, 215, 202];

  const HAIR = [226, 217, 204];
  const HAIR_SHEEN = [245, 241, 234];
  const HAIR_MID = [205, 195, 182];
  const HAIR_SHADE = [166, 155, 143];
  const HAIR_DEEP = [126, 116, 105];

  const SHIRT = [146, 163, 131];
  const SHIRT_HIGH = [165, 181, 150];
  const SHIRT_SHADE = [114, 131, 100];
  const SHIRT_TRIM = [94, 109, 82];

  const SKORT = [92, 84, 61];
  const SKORT_HIGH = [108, 99, 73];
  const SKORT_SHADE = [68, 62, 44];
  const SKORT_LINE = [48, 44, 31];

  const BRACELET = [120, 83, 64];
  const BRACELET_HIGH = [148, 106, 82];
  const BRACELET_DARK = [74, 49, 36];

  const BOOT = [129, 89, 67];
  const BOOT_HIGH = [156, 112, 86];
  const BOOT_SHADE = [95, 64, 47];
  const BOOT_SOLE = [62, 42, 31];

  const mix3 = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };

  // Pure Folha 1 Base Body color (skin + white strapless bikini top & brief — ZERO baked clothing!)
  function evalMannequinBodyColor(isTorso, isLeg, xAbs, y, z, u) {
    const neckShade = 1 - ease((y - 242) / 56);
    const limbEdge = !isTorso ? ease((u - 0.72) / 0.28) * 0.34 : ease((u - 0.80) / 0.20) * 0.24;
    const skinCol = mix3(SKIN, SKIN_SHADE, Math.min(1, neckShade * 0.82 + limbEdge));

    if ((isTorso || isLeg) && y > 335 && y < 632) {
      const front = ease((z + 32) / 76);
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

  function evalHairColor(xSigned, y, z) {
    const ang = Math.atan2(xSigned, z);
    const strand = 0.5 + 0.5 * Math.sin(ang * 14.0 + y * 0.045);
    const fine = 0.5 + 0.5 * Math.cos(ang * 29.0 - y * 0.03);
    const crownSheen = bell((y - 142) / 17) * (0.62 + 0.38 * strand) * ease((z + 58) / 80);
    const napeShade = ease((y - 218) / 42) * (0.38 + 0.48 * ease((-z + 18) / 56));
    const partCrease = bell(xSigned / 3.4) * bell((y - 120) / 14) * 0.42;
    const tipDark = ease((y - 248) / 18) * 0.24;
    let c = mix3(HAIR, HAIR_MID, 0.22 + 0.32 * (1 - strand) + 0.14 * (1 - fine));
    c = mix3(c, HAIR_SHEEN, crownSheen * 0.72);
    c = mix3(c, HAIR_SHADE, Math.min(0.88, napeShade * 0.75 + partCrease + tipDark));
    return c;
  }

  function evalShirtLayerColor(xAbs, xSigned, y, z, u) {
    const front = ease((z + 12) / 44);
    const yNeckFront = 315 - 0.0155 * xAbs * xAbs;
    const yNeckBack = 292 - 0.008 * xAbs * xAbs;
    const yNeck = yNeckBack + front * (yNeckFront - yNeckBack);
    const dTop = y - Math.max(287, yNeck);
    if (dTop < 0 || y > 502.5) return null;
    const collarTrim = bell((dTop - 1.4) / 2.2) * 0.62;
    const hemTrim = bell((501.5 - y) / 2.0) * 0.44;
    const bustLit = front * bell((xAbs - 26) / 22) * bell((y - 368) / 24) * 0.62;
    const underBust = front * bell((y - 404) / 15) * ease((52 - xAbs) / 26) * 0.42;
    const waistGather = bell((y - 493) / 10) * (0.28 + 0.18 * Math.sin(xSigned * 0.19));
    const sideTurn = ease((u - 0.72) / 0.28) * 0.22 + (1 - front) * 0.16;
    let col = mix3(SHIRT, SHIRT_HIGH, bustLit);
    col = mix3(col, SHIRT_SHADE, Math.min(0.88, underBust + waistGather + sideTurn));
    return mix3(col, SHIRT_TRIM, Math.min(0.9, collarTrim + hemTrim));
  }

  function evalShortsLayerColor(xAbs, xSigned, y, z, u) {
    if (y < 500 || y > 676) return null;
    const front = ease((z + 18) / 48);
    const inseamArch = 10 * ease((24 - xAbs) / 16) * ease((z + 25) / 50);
    const yHem = 672 - inseamArch;
    if (y > yHem) return null;

    const isWaistband = y < 524;
    const wbLine = bell((y - 502) / 1.5) * 0.62 + bell((y - 523.5) / 1.5) * 0.68;
    const hemCrease = 1 - ease((yHem - y) / 4.2);

    // Curved side slash pocket (visible in Side 90°)
    let sidePocket = 0;
    if (xAbs > 48 && y >= 522 && y <= 586 && z > -22 && z < 36) {
      const pT = (y - 524) / 58;
      const zCurve = 26 - 38 * Math.pow(Math.max(0, Math.min(1, pT)), 0.78);
      sidePocket = bell((z - zCurve) / 2.2) * ease((xAbs - 48) / 12) * 0.76;
    }

    // Back patch pockets on both glutes (visible in Side 90° & Back 180°)
    let backPocket = 0;
    if (z < -26 && y >= 554 && y <= 618 && xAbs >= 16 && xAbs <= 56) {
      const dTop = Math.abs(y - 557);
      const dLeft = Math.abs(xAbs - 19);
      const dRight = Math.abs(xAbs - 53);
      const botY = 612 - Math.abs(xAbs - 36) * 0.36;
      const dBot = Math.abs(y - botY);
      const inY = y >= 555 && y <= botY + 2;
      const inX = xAbs >= 17 && xAbs <= 55;
      const border = Math.min(inX ? dTop : 99, inY ? dLeft : 99, inY ? dRight : 99, inX ? dBot : 99);
      if (border < 2.2) backPocket = (1 - border / 2.2) * 0.72;
      else if (inX && inY && y < botY) backPocket = 0.10;
    }

    const gluteShade = (1 - front) * (0.14 + 0.24 * ease((y - 624) / 36));
    const innerShade = ease((22 - xAbs) / 18) * 0.28;
    let col = mix3(SKORT, SKORT_HIGH, front * 0.24 + (isWaistband ? 0.08 : 0));
    col = mix3(col, SKORT_SHADE, Math.min(0.85, hemCrease * 0.45 + gluteShade + innerShade + (isWaistband ? 0.14 : 0)));
    return mix3(col, SKORT_LINE, Math.min(0.92, wbLine + sidePocket + backPocket));
  }

  const batches = [];

  function stroke(name, keys, step, kind, signs = [1, -1], customColorFn = null) {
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
        const count = Math.max(2, Math.ceil(total / step) + 1);
        for (let c = 0; c < count; c++) {
          const u = count > 1 ? c / (count - 1) : 0;
          const tArc = u * total;
          let seg = 0;
          while (seg < numRails - 2 && tArc > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const frac = (tArc - arc[seg]) / span;
          const x = row[2 * seg] * (1 - frac) + row[2 * (seg + 1)] * frac;
          const z = row[2 * seg + 1] * (1 - frac) + row[2 * (seg + 1) + 1] * frac;
          const xSigned = sign * x;

          let rgb;
          if (customColorFn) {
            const res = customColorFn(xSigned, y, z, u, sign);
            if (!res) continue;
            rgb = res;
          } else if (kind === 'face') {
            const edgeFade = 1 - ease((u - 0.78) / 0.22);
            const browShade = Math.exp(-Math.pow((y - 196) / 14, 2)) * ease((36 - x) / 16) * 0.05;
            const cheekBlush = Math.exp(-Math.pow((x - 26) / 11, 2)) * Math.exp(-Math.pow((y - 220) / 9, 2)) * 0.14;
            const jawShade = ease((y - 246) / 18) * 0.12;
            const sideShade = ease((u - 0.56) / 0.28) * edgeFade * 0.08;
            const noseTipShade = Math.exp(-Math.pow(x / 1.7, 2)) * Math.exp(-Math.pow((y - 221.5) / 2.0, 2)) * 0.20;
            rgb = mix3(SKIN, SKIN_SHADE, Math.min(0.55, browShade + jawShade + sideShade + noseTipShade));
            if (cheekBlush > 0.01) rgb = mix3(rgb, [242, 200, 186], cheekBlush);
          } else if (kind === 'skull') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((y - 216) / 48) * 0.28);
          } else if (kind === 'limbBack') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((u - 0.65) / 0.35) * 0.60);
          } else {
            const isTorso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
            const isLeg = name.startsWith('Pernas');
            rgb = evalMannequinBodyColor(isTorso, isLeg, Math.abs(xSigned), y, z, u);
          }

          pts.push([xSigned, y, z]);
          rgbs.push(rgb);
        }
      }
      if (pts.length) batches.push({ name, pts, rgbs, size: step });
    }
  }

  const band = (rows, i, j) => rows.map(r => [r[0], ...r.slice(1 + 2 * i, 1 + 2 * j)]);
  const inflateRows = (rows, factorOrFn) => rows.map(row => {
    const y = row[0];
    const infl = typeof factorOrFn === 'function' ? factorOrFn(y) : factorOrFn;
    let cx = 0, cz = 0, n = (row.length - 1) / 2;
    for (let k = 1; k < row.length; k += 2) { cx += row[k]; cz += row[k + 1]; }
    cx /= n; cz /= n;
    const out = [y];
    for (let k = 1; k < row.length; k += 2) {
      const vx = row[k] - cx, vz = row[k + 1] - cz;
      const len = Math.hypot(vx, vz) || 1;
      out.push(row[k] + (vx / len) * infl, row[k + 1] + (vz / len) * infl);
    }
    return out;
  });

  // =========================================================================
  // LAYER 0: PURE FOLHA 1 MANNEQUIN BASE BODY (100% intact underneath!)
  // =========================================================================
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
  ], 0.48, 'face');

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
  ], 0.72, 'skull');

  const torsoBase = [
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
  stroke('Tronco', band(torsoBase, 0, 5), 0.96, 'front');
  stroke('Flancos', band(torsoBase, 4, 6), 1.0, 'profile');
  stroke('Costas', band(torsoBase, 5, 7), 1.04, 'back');

  const legBase = [
    [552, 52, 0, 58, 9, 66, 12, 74, 9, 78, 0, 70, -8, 59, -10],
    [563, 38, 3, 50, 25, 64, 34, 79, 25, 88, -4, 76, -32, 50, -30],
    [583, 23, 8, 42, 40, 62, 47, 85, 30, 94, -6, 78, -56, 41, -51],
    [605, 13, 10, 30, 41, 58, 50, 86, 28, 97, -5, 79, -65, 35, -54],
    [628, 7, 2, 20, 39, 51, 51, 85, 30, 97, -4, 78, -59, 30, -52],
    [660, 7, 0, 21, 39, 49, 51, 82, 30, 94, -5, 75, -46, 28, -44],
    [674, 9, 1, 22, 38, 48, 49, 79, 30, 90, -4, 72, -44, 28, -41],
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
  ];
  const shiftLegRow = (row, inflate = 0) => {
    const y = row[0];
    const t = Math.max(0, Math.min(1.02, (y - 570) / (1028 - 570)));
    const dx = 4 + 70.5 * t;
    let cx = 0, cz = 0, n = (row.length - 1) / 2;
    for (let k = 1; k < row.length; k += 2) { cx += row[k]; cz += row[k + 1]; }
    cx /= n; cz /= n;
    const out = [y];
    for (let k = 1; k < row.length; k += 2) {
      let lx = row[k], lz = row[k + 1];
      if (inflate !== 0) {
        const vx = lx - cx, vz = lz - cz;
        const len = Math.hypot(vx, vz) || 1;
        lx += (vx / len) * inflate;
        lz += (vz / len) * inflate;
      }
      out.push(lx + dx, lz);
    }
    return out;
  };
  const legSkin = legBase.map(row => shiftLegRow(row, 0));
  stroke('Pernas', band(legSkin, 0, 5), 1.0, 'legFront');
  stroke('Pernas · reverso', legSkin.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 1.0, 'legRear');

  const armBase = [
    [299, 57, 0, 59, 3, 61, 5, 63, 2, 65, 0, 63, -7, 59, -6],
    [309, 53, 0, 59, 15, 71, 20, 82, 10, 88, -3, 80, -24, 62, -21],
    [335, 58, 2, 65, 19, 80, 29, 96, 19, 101, -3, 88, -36, 67, -30],
    [362, 69, 4, 75, 20, 86, 28, 99, 16, 105, -6, 94, -32, 77, -26],
    [388, 73, 2, 78, 18, 90, 25, 103, 14, 109, -7, 97, -29, 80, -24],
    [396, 74, 1, 79, 18, 91, 24, 104, 13, 110, -7, 98, -28, 81, -23],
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
  const ang = 0.195;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const rotArm = (x, y, z) => {
    if (y <= 326) return [x, y, z];
    const rx = x - 76, ry = y - 326;
    return [76 + rx * ca + ry * sa, 326 - rx * sa + ry * ca, z - 8 * Math.min(1, (y - 326) / 256)];
  };
  const unrotArmY = (gxAbs, gy) => 326 + (gxAbs - 76) * sa + (gy - 326) * ca;

  const armSkin = armBase.map(row => {
    const uy = row[0];
    const [, yRot] = rotArm(row[7], uy, row[8]);
    const out = [yRot];
    for (let k = 1; k < row.length; k += 2) {
      const [nx, , nz] = rotArm(row[k], uy, row[k + 1]);
      out.push(nx, nz);
    }
    return out;
  });
  stroke('Braços e palmas', band(armSkin, 0, 5), 0.86, 'armFront');
  stroke('Braços e palmas · reverso', armSkin.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.86, 'limbBack');

  // =========================================================================
  // LAYER 1: CABELO (Silver-Ash Layered Bob Hair)
  // =========================================================================
  stroke('Cabelo', [
    [107.5, 0, 2, 1.5, 2, 3, 1.5, 4, 0.5, 4.5, -1.5, 3, -3, 0, -3.5],
    [111, 0, 20, 7, 20, 14, 17, 19, 11, 21, 2, 17, -14, 0, -22],
    [117, 0, 38, 13, 38, 24, 34, 33, 23, 36, 6, 30, -26, 0, -40],
    [127, 0, 54, 17, 54, 31, 48, 42, 34, 47, 10, 41, -37, 0, -55],
    [140, 0, 63, 19, 63, 35, 56, 49, 39, 56, 11, 50, -45, 0, -65],
    [156, 22, 62, 35, 57, 47, 46, 56, 29, 61, 8, 55, -50, 0, -70],
    [172, 42, 46, 48, 38, 55, 25, 60, 10, 64, -4, 58, -53, 0, -73],
    [188, 50, 14, 53, 4, 57, -6, 61, -16, 64, -28, 58, -55, 0, -75],
    [206, 51, 8, 55, -2, 59, -12, 62, -22, 65, -34, 58, -56, 0, -75],
    [224, 50, 10, 55, 0, 59, -10, 62, -22, 64, -36, 56, -54, 0, -72],
    [242, 47, 18, 52, 10, 56, -2, 59, -16, 58, -32, 49, -49, 0, -65],
    [256, 41, 22, 45, 15, 48, 4, 49, -12, 47, -28, 38, -43, 0, -54],
    [266, 33, 22, 36, 16, 38, 6, 38, -10, 35, -24, 26, -36, 0, -42],
  ], 0.62, 'hair', [1, -1], (xSigned, y, z) => {
    const ang = Math.atan2(xSigned, z);
    const hemLimit = 262.0 + 3.0 * Math.sin(ang * 7.5 + 0.4) + 1.4 * Math.cos(ang * 13.0);
    if (y > hemLimit) return null;
    if (Math.abs(xSigned) > 45.5) {
      const ey = (y - 206) / 15.5;
      const ez = (z - (3 - (y - 206) * 0.48)) / 13.5;
      if (ey * ey + ez * ez < 1.0) return null;
    }
    const tipLine = ease((y - (hemLimit - 3.5)) / 3.5) * 0.25;
    return mix3(evalHairColor(xSigned, y, z), HAIR_DEEP, tipLine);
  });

  stroke('Cabelo', [
    [148, 38, 56, 46, 48, 53, 36, 58, 22],
    [168, 47, 49, 53, 40, 58, 28, 60, 15],
    [190, 48.5, 43, 53.5, 34, 57.5, 22, 59, 10],
    [214, 47, 39, 52.5, 31, 56.5, 20, 58, 9],
    [236, 42, 37, 48, 30, 52.5, 20, 54, 10],
    [252, 34, 37, 40, 31, 44.5, 22, 46.5, 14],
    [265, 25, 39, 29, 34, 32, 28, 34, 22],
  ], 0.56, 'hair', [1, -1], (xSigned, y, z, u) => {
    const ey = (y - 206) / 14.5;
    const ez = (z - (1 - (y - 206) * 0.45)) / 11.5;
    if (ey * ey + ez * ez < 1.0) return null;
    const tipY = 263.5 - 8.5 * Math.pow(Math.abs(u - 0.36), 1.35) + 3.2 * Math.sin(u * Math.PI * 3.0);
    if (y > tipY) return null;
    const innerEdge = u < 0.14 ? (1 - u / 0.14) * 0.26 : 0;
    const lockLine = bell((u - 0.52) / 0.08) * ease((y - 216) / 36) * 0.26;
    return mix3(evalHairColor(xSigned, y, z), HAIR_SHADE, Math.min(0.62, innerEdge + lockLine));
  });

  stroke('Cabelo', [
    [111, 0, 22, 7, 21, 14, 18, 20, 12, 24, 6],
    [120, 0, 42, 11, 42, 22, 38, 32, 29, 39, 18],
    [132, 0, 57, 13, 57, 26, 52, 38, 42, 46, 29],
    [146, 0, 65.5, 13, 65, 26, 60.5, 39, 50, 50, 35],
    [162, 0, 67.5, 13, 67, 26, 62.5, 40, 52, 51.5, 36],
    [178, 0, 66.0, 13, 65.5, 26, 61.0, 41, 50.5, 52, 34],
    [194, 0, 63.8, 13, 63.2, 26, 58.8, 41.5, 48, 52, 32],
    [202, 0, 62.8, 13, 62.2, 26, 57.8, 42, 47, 52, 31],
  ], 0.50, 'hair', [1, -1], (xSigned, y, z) => {
    const ax = Math.abs(xSigned);
    const centerLock = 20.5 * bell((xSigned - 2.0) / 5.2);
    const leftSubLock = 13.0 * bell((xSigned + 14.0) / 4.4);
    const rightSubLock = 13.5 * bell((xSigned - 16.5) / 4.6);
    const outerSweep = 30.0 * ease((ax - 30) / 15);
    const browArchBase = 171.0 + centerLock + leftSubLock + rightSubLock + outerSweep;
    if (y > browArchBase) return null;
    const nearTip = ease((y - (browArchBase - 7)) / 7) * 0.24;
    const strandGroove = (bell((xSigned + 7.5) / 2.0) + bell((xSigned - 10.5) / 2.2) + bell((ax - 27) / 2.4)) * ease((y - 144) / 26) * 0.26;
    return mix3(evalHairColor(xSigned, y, z), HAIR_SHADE, Math.min(0.65, nearTip + strandGroove));
  });

  // =========================================================================
  // LAYER 2: CAMISETA VERDE SÁLVIA (Separate 3D garment shell +3.2 outward!)
  // =========================================================================
  const shirtTorso = torsoBase
    .filter(r => r[0] >= 284 && r[0] <= 510)
    .map(row => {
      const y = row[0];
      const out = [y];
      for (let k = 1; k < row.length; k += 2) {
        const x = row[k], z = row[k + 1];
        const len = Math.hypot(x, z) || 1;
        const offset = y < 312 ? 2.4 : 3.2;
        out.push(x + (x / len) * offset, z + (z / len) * offset);
      }
      return out;
    });
  stroke('Roupa · Camiseta', band(shirtTorso, 0, 5), 0.90, 'shirt', [1, -1], (xSigned, y, z, u) =>
    evalShirtLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );
  stroke('Roupa · Camiseta', band(shirtTorso, 4, 6), 0.94, 'shirt', [1, -1], (xSigned, y, z, u) =>
    evalShirtLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );
  stroke('Roupa · Camiseta', band(shirtTorso, 5, 7), 0.96, 'shirt', [1, -1], (xSigned, y, z, u) =>
    evalShirtLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );

  // Separate Short Sleeves Layer (Roupa · Camiseta · mangas, +3.4 outward over upper arms uy <= 390)
  const sleeveRows = armBase
    .filter(r => r[0] <= 396)
    .map(row => {
      const uy = row[0];
      let cx = 0, cz = 0, n = (row.length - 1) / 2;
      for (let k = 1; k < row.length; k += 2) { cx += row[k]; cz += row[k + 1]; }
      cx /= n; cz /= n;
      const [, yRot] = rotArm(row[7], uy, row[8]);
      const out = [yRot];
      const infl = uy < 315 ? 2.6 : 3.5;
      for (let k = 1; k < row.length; k += 2) {
        const vx = row[k] - cx, vz = row[k + 1] - cz;
        const len = Math.hypot(vx, vz) || 1;
        const [nx, , nz] = rotArm(row[k] + (vx / len) * infl, uy, row[k + 1] + (vz / len) * infl);
        out.push(nx, nz);
      }
      return out;
    });
  const evalSleeveColor = (xSigned, y, z, u, isBack) => {
    const uy = unrotArmY(Math.abs(xSigned), y);
    if (uy > 390.5) return null;
    const hemLine = bell((uy - 388.5) / 2.0) * 0.68;
    const front = ease((z + 14) / 38);
    const shoulderLit = bell((uy - 332) / 28) * front * 0.44;
    const edgeShade = isBack ? ease((u - 0.65) / 0.35) * 0.50 : ease((u - 0.74) / 0.26) * 0.24;
    let col = mix3(SHIRT, SHIRT_HIGH, shoulderLit);
    col = mix3(col, SHIRT_SHADE, Math.min(0.85, (1 - front) * 0.32 + edgeShade * 0.45));
    return mix3(col, SHIRT_TRIM, hemLine);
  };
  stroke('Roupa · Camiseta · mangas', band(sleeveRows, 0, 5), 0.78, 'sleeve', [1, -1], (x, y, z, u) => evalSleeveColor(x, y, z, u, false));
  stroke('Roupa · Camiseta · mangas', sleeveRows.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.78, 'sleeve', [1, -1], (x, y, z, u) => evalSleeveColor(x, y, z, u, true));

  // =========================================================================
  // LAYER 3: SHORTS-SAIA OLIVA (Fitted Shorts + Pockets + 3D Front Wrap Skirt Flap)
  // =========================================================================
  const shortsPelvis = torsoBase
    .filter(r => r[0] >= 500)
    .map(row => {
      const y = row[0];
      const out = [y];
      for (let k = 1; k < row.length; k += 2) {
        const x = row[k], z = row[k + 1];
        const len = Math.hypot(x, z) || 1;
        out.push(x + (x / len) * 3.8, z + (z / len) * 3.8);
      }
      return out;
    });
  stroke('Roupa · Shorts', band(shortsPelvis, 0, 5), 0.90, 'shorts', [1, -1], (xSigned, y, z, u) =>
    evalShortsLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );
  stroke('Roupa · Shorts', band(shortsPelvis, 4, 6), 0.94, 'shorts', [1, -1], (xSigned, y, z, u) =>
    evalShortsLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );
  stroke('Roupa · Shorts', band(shortsPelvis, 5, 7), 0.96, 'shorts', [1, -1], (xSigned, y, z, u) =>
    evalShortsLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );

  const shortsThigh = legBase
    .filter(r => r[0] <= 676)
    .map(row => shiftLegRow(row, 4.0));
  stroke('Roupa · Shorts', band(shortsThigh, 0, 5), 0.90, 'shorts', [1, -1], (xSigned, y, z, u) =>
    evalShortsLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );
  stroke('Roupa · Shorts', shortsThigh.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.90, 'shorts', [1, -1], (xSigned, y, z, u) =>
    evalShortsLayerColor(Math.abs(xSigned), xSigned, y, z, u)
  );

  // 3D Asymmetric Front Wrap Skirt Flap (Roupa · Saia)
  {
    const flapBase = [
      [502, -69, 8, -57, 45, -31, 63, 0, 70.5, 29, 64, 57, 45, 69, 8],
      [524, -78, 5, -67, 45, -36, 65, 0, 72.5, 33, 66, 67, 45, 78, 5],
      [554, -91, 2, -78, 47, -43, 67, 0, 73.5, 39, 68, 78, 47, 91, 2],
      [590, -101, 0, -87, 50, -49, 70, 0, 74.5, 45, 71, 87, 50, 101, 0],
      [632, -109, 0, -95, 53, -55, 72, 0, 76.0, 51, 73, 95, 53, 109, 0],
      [672, -115, 2, -102, 57, -60, 74, 0, 77.5, 57, 75, 102, 57, 115, 2],
      [692, -119, 4, -105, 59, -63, 76, 0, 78.5, 60, 77, 105, 59, 119, 4],
    ];
    const xs = flapBase.map(r => r[0]);
    const cols = flapBase.map(r => r.slice(1));
    const step = 0.76;
    const ys = [];
    for (let y = xs[0]; y <= xs[xs.length - 1] + 0.01; y += step) ys.push(y);
    const interp = pchipEval(xs, cols, ys);
    const numRails = cols[0].length / 2;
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
      const seamT = Math.max(0, Math.min(1, (y - 524) / (692 - 524)));
      const xSeam = 36 - 18 * seamT;

      for (let c = 0; c < count; c++) {
        const u = c / (count - 1);
        const tArc = u * total;
        let seg = 0;
        while (seg < numRails - 2 && tArc > arc[seg + 1]) seg++;
        const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
        const frac = (tArc - arc[seg]) / span;
        const x = row[2 * seg] * (1 - frac) + row[2 * (seg + 1)] * frac;
        let z = row[2 * seg + 1] * (1 - frac) + row[2 * (seg + 1) + 1] * frac;

        const isMainFlap = x <= xSeam;
        const mainHemY = 672 + 12 * ease((x + 95) / 115);
        const underHemY = 670 - 2 * ease((x - xSeam) / 60);
        const hemY = isMainFlap ? mainHemY : underHemY;
        if (y > hemY) continue;

        const overlapLift = y > 522 ? (isMainFlap ? 2.6 * ease((y - 522) / 14) : -1.2 * ease((y - 522) / 14)) : 0;
        const drapeWave = 1.1 * Math.sin(x * 0.085 + 0.6) * ease((y - 540) / 110);
        z += overlapLift + drapeWave;

        const wbLine = bell((y - 503) / 1.5) * 0.60 + bell((y - 523.5) / 1.5) * 0.72;
        const seamDist = Math.abs(x - xSeam);
        const seamEdge = y > 522 ? bell(seamDist / 1.8) * 0.82 : 0;
        const underCastShadow = y > 522 && !isMainFlap ? ease((10 - (x - xSeam)) / 10) * 0.48 : 0;
        const hemLine = bell((hemY - y) / 1.8) * 0.56;
        const diagonalFold = isMainFlap
          ? bell((x - (-10 + 0.35 * (y - 600))) / 9.0) * ease((y - 565) / 70) * 0.22
          : 0;
        const sideTurn = Math.pow(Math.abs(u * 2 - 1), 2.2) * 0.36;

        let col = mix3(SKORT, SKORT_HIGH, (isMainFlap ? 0.28 : 0.08) * (1 - sideTurn));
        col = mix3(col, SKORT_SHADE, Math.min(0.86, underCastShadow + diagonalFold + sideTurn + (y < 524 ? 0.14 : 0)));
        col = mix3(col, SKORT_LINE, Math.min(0.92, wbLine + seamEdge + hemLine));

        pts.push([x, y, z]);
        rgbs.push(col);
      }
    }
    batches.push({ name: 'Roupa · Saia', pts, rgbs, size: step });
  }

  // =========================================================================
  // LAYER 4: BRACELETE MARROM (Perpendicular cuff on character's left wrist +X)
  // =========================================================================
  {
    const wristBase = [
      [536, 120, 14, 128, 27, 138, 31, 148, 25, 154, 13, 146, -5, 130, -2],
      [554, 128, 16, 135, 29, 145, 33, 155, 27, 160, 16, 152, 0, 138, 2],
      [564, 133, 19, 140, 31, 149, 35, 159, 29, 164, 19, 156, 3, 142, 5],
      [576, 139, 23, 145, 34, 154, 36, 163, 31, 168, 21, 160, 8, 147, 9],
    ];
    const braceRows = wristBase.map(row => {
      const uy = row[0];
      let cx = 0, cz = 0, n = (row.length - 1) / 2;
      for (let k = 1; k < row.length; k += 2) { cx += row[k]; cz += row[k + 1]; }
      cx /= n; cz /= n;
      const [, yRot] = rotArm(row[7], uy, row[8]);
      const out = [yRot];
      for (let k = 1; k < row.length; k += 2) {
        const vx = row[k] - cx, vz = row[k + 1] - cz;
        const len = Math.hypot(vx, vz) || 1;
        const [nx, , nz] = rotArm(row[k] + (vx / len) * 3.2, uy, row[k + 1] + (vz / len) * 3.2);
        out.push(nx, nz);
      }
      return out;
    });
    const evalBraceColor = (xSigned, y, z, u, isBack) => {
      const dxW = Math.abs(xSigned) - 189.0;
      const dyW = y - 538.5;
      const alongForearm = dxW * 0.525 + dyW * 0.851;
      if (alongForearm < -6.5 || alongForearm > 7.5) return null;
      const trim = bell((alongForearm + 5.8) / 1.3) * 0.72 + bell((alongForearm - 6.8) / 1.3) * 0.72;
      const sheen = bell((alongForearm - 0.5) / 4.0) * (isBack ? 0.12 : 0.45);
      let c = mix3(BRACELET, BRACELET_HIGH, sheen);
      return mix3(c, BRACELET_DARK, Math.min(0.88, trim + (isBack ? 0.28 : 0)));
    };
    stroke('Roupa · Bracelete', band(braceRows, 0, 5), 0.54, 'braceFront', [1], (x, y, z, u) => evalBraceColor(x, y, z, u, false));
    stroke('Roupa · Bracelete', braceRows.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.54, 'braceBack', [1], (x, y, z, u) => evalBraceColor(x, y, z, u, true));
  }

  // =========================================================================
  // LAYER 5: BOTAS CANO CURTO MARROM (Separate 3D boot layer over bare feet!)
  // =========================================================================
  const bootLocal = [
    [972, 24, -18, 28, -5, 36, 2, 44, 5, 52, 2, 60, -5, 66, -18, 58, -42, 33, -40],
    [995, 25, -16, 29, -4, 36, 3, 44, 6, 52, 3, 59, -4, 64, -16, 56, -40, 34, -38],
    [1020, 24, -14, 28, -2, 36, 6, 44, 9, 52, 6, 58, -2, 63, -15, 55, -38, 33, -36],
    [1042, 22, -10, 27, 5, 35, 16, 44, 20, 53, 16, 59, 6, 65, -11, 56, -39, 32, -37],
    [1060, 20, -2, 25, 22, 34, 38, 44, 44, 54, 38, 62, 24, 69, -4, 57, -43, 31, -41],
    [1073, 19, 16, 24, 48, 33, 69, 44, 76, 55, 69, 64, 50, 74, 18, 58, -44, 30, -42],
    [1082, 20, 34, 25, 66, 34, 81, 44, 87, 54, 81, 64, 66, 74, 42, 58, -44, 30, -42],
    [1091, 22, 40, 27, 66, 35, 79, 44, 84, 53, 79, 62, 66, 71, 44, 56, -42, 31, -40],
  ];
  const bootRows = bootLocal.map(row => {
    const y = row[0];
    const t = Math.max(0, Math.min(1.06, (y - 570) / (1028 - 570)));
    const dx = 4 + 70.5 * Math.min(1.0, t);
    const out = [y];
    for (let k = 1; k < row.length; k += 2) out.push(row[k] + dx, row[k + 1]);
    return out;
  });
  const evalBootColor = (xSigned, y, z, u, isBack) => {
    const cuffY = 975.5 - 3.0 * Math.pow(Math.abs(z + 18) / 22, 1.2);
    if (y < cuffY) return null;
    const isSole = y > 1081.5 || (y > 1074.5 && z < -8);
    if (y > 1084 && z > -10 && z < 12) return mix3(BOOT_SOLE, [38, 25, 18], 0.55);
    if (isSole) {
      const weltLine = bell((y - 1081.5) / 1.5) * 0.45;
      return mix3(BOOT_SOLE, [42, 28, 20], weltLine + (isBack ? 0.25 : 0));
    }
    const cuffRim = bell((y - cuffY) / 2.4) * 0.68;
    const ankleCrease = bell((y - 1034) / 4.2) * ease((z + 10) / 30) * 0.34;
    const quarterCurveY = 1044 + 26 * ease((z + 12) / 38);
    const quarterStitch = bell((y - quarterCurveY) / 1.9) * ease((42 - z) / 34) * 0.62;
    const vampSheen = bell((y - 1066) / 16) * ease((z - 12) / 56) * 0.58;
    const heelCounter = ease((-z - 16) / 24) * ease((y - 1040) / 24) * 0.32;
    let col = mix3(BOOT, BOOT_HIGH, vampSheen);
    col = mix3(col, BOOT_SHADE, Math.min(0.84, ankleCrease + heelCounter + (isBack ? 0.26 : 0)));
    col = mix3(col, BOOT_SOLE, Math.min(0.85, cuffRim + quarterStitch));
    return col;
  };
  stroke('Roupa · Botas', band(bootRows, 0, 7), 0.68, 'bootFront', [1, -1], (x, y, z, u) => evalBootColor(x, y, z, u, false));
  stroke('Roupa · Botas', bootRows.map(r => [r[0], ...r.slice(13), ...r.slice(1, 3)]), 0.68, 'bootBack', [1, -1], (x, y, z, u) => evalBootColor(x, y, z, u, true));

  {
    const solePts = [], soleRgbs = [];
    for (const sign of [1, -1]) {
      for (let lx = 26; lx <= 66; lx += 2.2) {
        for (let lz = -40; lz <= 76; lz += 2.2) {
          const rx = (lx - 46) / 21;
          const rz = (lz - 18) / 60;
          if (rx * rx + rz * rz <= 0.96) {
            solePts.push([sign * (lx + 74.5), 1091, lz]);
            soleRgbs.push([...BOOT_SOLE]);
          }
        }
      }
    }
    batches.push({ name: 'Roupa · Botas', pts: solePts, rgbs: soleRgbs, size: 1.4 });
  }

  // Deposit into sparse 3D spatial grid
  const groups = [];
  const allRecs = [];
  let cursor = 0;

  for (const batch of batches) {
    const pitch = batch.size < 0.6 ? 0.42 : 0.72;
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
    } else if (req.url === '/elf2.jpg') {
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
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runElfOutfitDeposit()'], { encoding: 'utf8' });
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
