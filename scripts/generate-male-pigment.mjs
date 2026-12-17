/**
 * Generates `public/assets/experiments/male-mannequin-pigment.bin` and `male-mannequin-groups.json`
 * directly from the exact pixel-measured contours of `src/assets/images/male_base_sheet1_1797348072649.jpg`:
 * - Exact sleek bald male head & chiseled anime V-jaw (measured front widths & sharp profile nose/philtrum/chin)
 * - 100% BARE athletic male body (NO painted tank top or painted shorts glued onto skin!)
 * - Real white tank top & loose heather-grey sweat shorts are built as separate 3D cloth mesh layers
 *   in `src/engine/maleWardrobeV1.ts` so cloth physically hangs OFF the skin with open shorts hems!
 * - Standalone masculine hands + feet + 3D flip-flops are attached by `src/engine/maleExtremitiesV1.ts`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_IMG = path.resolve(ROOT, 'src/assets/images/male_base_sheet1_1797348072649.jpg');
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/male-mannequin-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/male-mannequin-groups.json');

const htmlPage = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => { const c = clamp(t); return c * c * (3 - 2 * c); };
const bell = x => Math.exp(-x * x);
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

window.runMaleDeposit = async () => {
  const img = new Image();
  img.src = '/male1.jpg';
  await img.decode();

  // Exact warm athletic male skin palette sampled from male_base_sheet1_1797348072649.jpg
  const SKIN = [244, 204, 169];
  const SKIN_SHADE = [210, 160, 124];
  const SKIN_DEEP = [178, 126, 94];

  // Tasteful dark charcoal mannequin briefs ONLY on pelvis core (visible only when clothes are toggled OFF)
  const BRIEF = [74, 76, 84];
  const BRIEF_SHADE = [54, 56, 63];

  function evalBareMaleColor(name, xAbs, y, z, u) {
    const isTorso = name === 'Tronco' || name === 'Flancos' || name === 'Costas';
    const isLeg = name.startsWith('Pernas');
    const isArm = name.startsWith('Braços');
    const front = ease((z + 12) / 48);

    // Muscular anatomical shading matching Sheet 1 (neck SCM V-shadow, clavicle, pecs, biceps, knees, shins)
    const neckCast = isTorso ? (1 - ease((y - 226) / 30)) * 0.72 : 0;
    const scmLine =
      isTorso && y > 236 && y < 276 && front > 0.35
        ? bell((xAbs - lerp(18, 5, clamp((y - 236) / 38))) / 2.2) * 0.42 * front
        : 0;
    const clavLine =
      isTorso && y > 268 && y < 286 && front > 0.35
        ? bell((y - (278 - 0.12 * xAbs)) / 2.4) * ease((54 - xAbs) / 14) * ease((xAbs - 6) / 8) * 0.44 * front
        : 0;
    const pecUnder =
      isTorso && front > 0.4
        ? bell((y - 360) / 5.5) * ease((56 - xAbs) / 18) * ease((xAbs - 4) / 8) * 0.32 * front
        : 0;
    const abMid =
      isTorso && front > 0.4 && y > 362 && y < 504
        ? bell(xAbs / 2.8) * 0.14 * front
        : 0;
    const kneeShade = isLeg
      ? bell((y - 796) / 12) * bell((xAbs - 58) / 14) * front * 0.28 +
        bell((y - 806) / 6) * bell((xAbs - 58) / 10) * front * 0.20
      : 0;
    const calfShade = isLeg
      ? bell((y - 878) / 28) * ease((xAbs - 74) / 18) * 0.18
      : 0;
    const limbEdge = isArm || isLeg ? ease((u - 0.7) / 0.3) * 0.32 : ease((u - 0.76) / 0.24) * 0.22;

    let col = mix3(SKIN, SKIN_SHADE, clamp(neckCast + scmLine + clavLine + pecUnder + abMid + kneeShade + calfShade + limbEdge));
    if (isTorso && y > 224 && y < 262 && xAbs < 20 && z > 8) {
      col = mix3(col, SKIN_DEEP, bell((y - 236) / 10) * 0.28);
    }

    // Tasteful mannequin briefs on pelvis core (gy = 556..634) — completely hidden under loose 3D sweat shorts
    if (isTorso && y >= 554 && y <= 638) {
      const upper = 556;
      const lower = 634 - front * (Math.hypot(xAbs, 14) - 14) * 0.72;
      const inset = Math.min(y - upper, lower - y);
      if (inset > -1.5) {
        const mask = ease((inset + 1.0) / 2.0);
        const bc = mix3(BRIEF, BRIEF_SHADE, (1 - front) * 0.35 + ease((xAbs - 54) / 26) * 0.25);
        return mix3(col, bc, mask);
      }
    }
    return col;
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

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
            const browRidge = bell((y - 160) / 7) * ease((34 - x) / 12) * 0.12;
            const jawPlane = ease((y - 208) / 22) * 0.16;
            const sideShade = ease((u - 0.56) / 0.28) * edgeFade * 0.14;
            // Crisp vertical anime nose shadow on side of nose & small under-tip shadow matching Sheet 1 (gy=176..196)
            const noseSide = sign > 0 ? bell((x - 2.2) / 1.15) * ease((y - 174) / 6) * (1 - ease((y - 193) / 4)) * 0.34 : 0;
            const noseTipUnder = bell(x / 2.2) * bell((y - 194.5) / 1.8) * 0.36;
            rgb = mix3(SKIN, SKIN_SHADE, Math.min(0.62, browRidge + jawPlane + sideShade + noseSide + noseTipUnder));
          } else if (kind === 'skull') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((y - 186) / 42) * 0.28);
          } else if (kind === 'ear') {
            rgb = [...SKIN];
          } else if (kind === 'limbBack') {
            rgb = mix3(SKIN, SKIN_SHADE, ease((u - 0.62) / 0.38) * 0.48);
          } else {
            rgb = evalBareMaleColor(name, x, y, z, u);
          }

          pts.push([sign * x, y, z]);
          rgbs.push(rgb);
        }
      }
      batches.push({ name, pts, rgbs, size: step });
    }
  }

  // 1. EXACT PIXEL-MEASURED MALE BALD HEAD & CHISELED ANIME V-JAW (from male_base_sheet1_1797348072649.jpg)
  //    Front halfW: 44.6 @ gy=150 -> 41.5 @ gy=168 -> 38.5 @ gy=182 -> 35.5 @ gy=196 -> 30.5 @ gy=210 -> 14 @ gy=226 -> 0 @ gy=232
  //    Profile zFront: 52.7 brow (156) -> 50.0 eye socket (168) -> 60.7 sharp nose tip (190) -> 51.8 philtrum (198) -> 52.7 lip (202) -> 46.4 chin (222)
  stroke('Rosto', [
    [102.0, 0, 0.1, 1.2, 0.0, 2.5, -0.2, 3.8, -0.5, 4.8, -0.9, 5.6, -1.4, 6.2, -2.0],
    [106.0, 0, 19.7, 3.8, 19.3, 7.6, 18.2, 11.4, 16.4, 14.8, 13.5, 17.2, 9.0, 18.7, 2.5],
    [114.0, 0, 33.9, 6.4, 33.4, 12.8, 31.6, 19.2, 28.4, 24.8, 23.0, 28.8, 14.5, 31.2, 2.5],
    [126.0, 0, 44.6, 8.2, 44.0, 16.5, 41.8, 24.8, 37.8, 32.0, 30.8, 37.2, 19.5, 40.1, 2.0],
    [142.0, 0, 50.0, 9.0, 49.4, 18.4, 47.2, 27.6, 42.8, 35.6, 34.8, 41.4, 22.0, 44.6, 1.0],
    [156.0, 0, 52.7, 9.2, 52.2, 18.6, 49.8, 27.8, 45.2, 35.6, 36.8, 41.2, 23.5, 44.4, 1.5],
    [168.0, 0, 50.0, 8.4, 49.6, 17.8, 47.8, 26.8, 44.5, 34.2, 37.2, 39.2, 24.5, 41.8, 3.0],
    [176.0, 0, 53.0, 6.8, 50.4, 16.8, 48.2, 25.8, 44.8, 33.0, 37.6, 37.6, 25.2, 40.0, 4.0],
    [184.0, 0, 58.2, 4.2, 52.4, 15.6, 49.0, 24.6, 45.2, 31.6, 38.0, 36.0, 25.8, 38.2, 5.2],
    [190.0, 0, 60.7, 3.8, 53.4, 15.0, 49.4, 23.8, 45.2, 30.6, 38.0, 34.8, 26.2, 36.8, 6.4],
    [196.0, 0, 54.0, 4.6, 51.4, 14.4, 48.6, 22.8, 44.6, 29.4, 37.6, 33.4, 26.5, 35.4, 8.2],
    [200.0, 0, 51.8, 5.2, 50.8, 13.8, 48.2, 22.0, 44.0, 28.4, 37.2, 32.2, 26.8, 34.0, 10.2],
    [206.0, 0, 51.6, 5.2, 50.6, 13.0, 47.8, 20.6, 43.4, 26.4, 36.6, 30.0, 27.2, 31.8, 13.2],
    [212.0, 0, 48.8, 4.6, 48.0, 11.4, 45.6, 18.0, 41.6, 23.0, 35.6, 26.4, 27.6, 28.0, 17.5],
    [218.0, 0, 46.6, 3.8, 46.0, 9.4, 44.0, 14.8, 40.6, 19.0, 35.4, 21.6, 28.8, 23.0, 22.2],
    [224.0, 0, 46.4, 3.0, 46.0, 6.8, 44.4, 10.6, 41.6, 13.6, 37.4, 15.6, 32.0, 16.6, 27.0],
    [230.0, 0, 43.8, 1.4, 43.6, 3.2, 42.8, 5.0, 41.4, 6.4, 39.2, 7.2, 36.4, 7.6, 33.5],
    [232.5, 0, 41.5, 0.3, 41.4, 0.6, 41.2, 0.9, 40.9, 1.2, 40.5, 1.4, 40.0, 1.5, 39.6],
  ], 0.44, 'face');

  stroke('Crânio', [
    [102.0, 6.2, -2.0, 4.8, -2.6, 2.8, -3.2, 0, -3.5],
    [106.0, 18.7, 2.5, 16.5, -8.5, 10.8, -17.5, 0, -21.4],
    [114.0, 31.2, 2.5, 28.2, -16.0, 19.5, -31.8, 0, -37.4],
    [126.0, 40.1, 2.0, 36.8, -23.5, 25.0, -40.5, 0, -46.3],
    [142.0, 44.6, 1.0, 41.2, -29.5, 28.0, -46.8, 0, -51.7],
    [156.0, 44.4, 1.5, 41.0, -31.0, 28.0, -48.5, 0, -53.5],
    [168.0, 41.8, 3.0, 38.4, -29.0, 26.2, -46.0, 0, -51.2],
    [176.0, 40.0, 4.0, 36.5, -26.5, 24.8, -43.0, 0, -48.8],
    [184.0, 38.2, 5.2, 34.4, -23.5, 23.2, -39.5, 0, -44.6],
    [190.0, 36.8, 6.4, 32.8, -20.0, 22.0, -35.5, 0, -41.0],
    [196.0, 35.4, 8.2, 31.2, -16.0, 21.0, -32.0, 0, -38.8],
    [200.0, 34.0, 10.2, 29.8, -12.5, 20.0, -29.5, 0, -37.8],
    [206.0, 31.8, 13.2, 27.6, -7.5, 18.8, -26.0, 0, -36.5],
    [212.0, 28.0, 17.5, 24.0, 0.0, 16.2, -19.0, 0, -34.0],
    [218.0, 23.0, 22.2, 19.2, 9.5, 12.8, -8.0, 0, -24.0],
    [224.0, 16.6, 27.0, 13.6, 19.0, 8.8, 7.0, 0, -4.0],
    [230.0, 7.6, 33.5, 5.8, 29.5, 3.6, 24.0, 0, 19.5],
    [232.5, 1.5, 39.6, 1.0, 39.0, 0.5, 38.4, 0, 38.0],
  ], 0.65, 'skull');

  // Dense horizontal crown apex fill (eliminates concentric pole rings in Topo overhead view)
  {
    const crownPts = [];
    const crownRgbs = [];
    for (let cx = -22; cx <= 22; cx += 0.52) {
      for (let cz = -24; cz <= 22; cz += 0.52) {
        const rx = cx / 19.2;
        const rz = (cz + 0.8) / 21.0;
        const r2 = rx * rx + rz * rz;
        if (r2 > 1.04) continue;
        const cy = 101.8 + 4.35 * Math.pow(r2, 1.06);
        crownPts.push([cx, cy, cz]);
        crownRgbs.push([...SKIN]);
      }
    }
    batches.push({ name: 'Crânio', pts: crownPts, rgbs: crownRgbs, size: 0.58 });
  }

  stroke('Orelhas', [
    [164, 41, 4, 44, 0, 47, -5, 49, -9],
    [174, 40, 8, 45, 2, 49, -6, 51, -13],
    [184, 38, 9, 43, 3, 47, -6, 49, -13],
    [194, 36, 8, 40, 3, 43, -3, 45, -8],
  ], 0.46, 'ear');

  // 2. BARE ATHLETIC MALE TORSO — Sculpted anatomical S-curve profile (eliminates boxy side view!)
  //    - Forward neck tilt -> proud upper chest (+54) -> lean flat athletic abdomen (+38..+40)
  //    - Rounded scapulae (-63) -> natural lumbar lordosis hollow (-37) -> athletic glute curve (-57)
  //    - Balanced V-taper shoulders (±108) -> lean waist (±66) -> proportional athletic pelvis (±86)
  const torso = [
    [206, 0, 17, 8, 16, 16, 13, 23, 5, 26, -4, 22, -23, 0, -34],
    [230, 0, 19, 9, 18, 19, 14, 26, 4, 28, -7, 24, -27, 0, -38],
    [252, 0, 20, 12, 19, 24, 14, 34, 4, 41, -11, 33, -33, 0, -45],
    [272, 0, 26, 18, 25, 38, 19, 60, 7, 79, -13, 59, -44, 0, -54],
    [294, 0, 42, 26, 42, 55, 34, 84, 15, 99, -14, 82, -55, 0, -63],
    [324, 0, 53, 29, 55, 56, 45, 83, 19, 98, -12, 80, -56, 0, -64],
    [358, 0, 52, 27, 54, 51, 45, 73, 20, 86, -8, 68, -48, 0, -56],
    [396, 0, 44, 23, 45, 44, 37, 62, 16, 72, -5, 57, -38, 0, -45],
    [442, 0, 39, 21, 39, 41, 32, 56, 14, 66, -4, 52, -33, 0, -38],
    [484, 0, 40, 22, 40, 43, 33, 59, 15, 70, -4, 55, -33, 0, -38],
    [526, 0, 44, 25, 43, 48, 36, 67, 17, 80, -6, 64, -40, 0, -46],
    [568, 0, 47, 27, 46, 53, 38, 74, 18, 86, -8, 70, -49, 0, -56],
    [604, 0, 43, 23, 42, 46, 34, 66, 16, 80, -8, 64, -50, 0, -57],
    [632, 0, 32, 11, 31, 22, 26, 33, 14, 40, -4, 32, -35, 0, -42],
    [646, 0, 16, 4, 15, 8, 12, 11, 7, 13, -1, 10, -15, 0, -19],
  ];
  const band = (rows, i, j) => rows.map(r => [r[0], ...r.slice(1 + 2 * i, 1 + 2 * j)]);
  stroke('Tronco', band(torso, 0, 5), 0.94, 'front');
  stroke('Flancos', band(torso, 4, 6), 0.98, 'profile');
  stroke('Costas', band(torso, 5, 7), 1.0, 'back');

  // 3. BARE ATHLETIC MALE LEGS — Proportional hips/quadriceps -> sculpted knees -> tapered calves -> clean ankles
  //    - Upper thigh width 76px (balanced with 216px shoulders & 172px pelvis) + fuller glute-to-hamstring profile curve
  //    - Knee 49px with popliteal hollow behind knee; gastrocnemius calf curve (-48); refined 29px ankle!
  const leg = [
    [564, 32, 2, 46, 22, 62, 30, 77, 18, 86, -6, 74, -36, 48, -34],
    [598, 14, 6, 36, 36, 58, 46, 80, 26, 91, -7, 76, -49, 34, -47],
    [646, 15, 5, 36, 36, 58, 45, 79, 24, 90, -7, 76, -47, 34, -44],
    [704, 21, 4, 39, 33, 58, 41, 77, 22, 87, -5, 74, -41, 37, -38],
    [756, 28, 3, 42, 28, 59, 36, 76, 20, 84, -4, 72, -35, 40, -33],
    [800, 33, 2, 44, 25, 59, 33, 75, 19, 82, -5, 70, -32, 44, -30],
    [842, 35, -4, 46, 17, 61, 24, 77, 12, 86, -11, 74, -43, 47, -40],
    [882, 34, -10, 45, 12, 62, 20, 79, 8, 88, -16, 76, -49, 47, -45],
    [930, 44, -14, 52, 7, 64, 14, 76, 4, 83, -16, 72, -40, 52, -37],
    [978, 50, -13, 56, 4, 65, 11, 74, 3, 80, -15, 71, -33, 56, -30],
    [1018, 50, -12, 56, 5, 65, 12, 74, 4, 79, -14, 71, -31, 56, -29],
    [1036, 50, -10, 56, 7, 66, 14, 75, 6, 80, -12, 71, -31, 56, -29],
  ];
  stroke('Pernas', band(leg, 0, 5), 0.98, 'legFront');
  stroke('Pernas · reverso', leg.map(r => [r[0], ...r.slice(9), ...r.slice(1, 3)]), 0.98, 'legRear');

  // 4. ATHLETIC MALE ARMS — True sculpted muscle landmarks matching male_base_sheet1_1797348072649.jpg
  //    - Shoulder [93, 308, -4] -> Elbow [128, 444, -4] -> Wrist [153.5, 562, 2]
  //    - 8-point anatomical cross-sections centered along bone axis:
  //      Deltoid cap (46x48) -> Deltoid pinch (37x40) -> Bicep/Tricep peak (44x46) ->
  //      Elbow waist (34x33) -> Bony elbow (34x35) -> Brachioradialis flare (42x40) -> Slim wrist (28x22)
  const arm = [
    [276, 68, 3,  74, 11,  84, 13,  92, 9,   96, -3,  90, -13,  82, -16,  72, -12],
    [288, 72, 3,  80, 15,  93, 19,  104, 12, 111, -4, 102, -20,  90, -23,  78, -16],
    [308, 73, 2,  82, 17,  95, 21,  110, 14, 119, -4, 110, -24,  95, -27,  80, -18],
    [328, 77, 1,  87, 16,  99, 20,  113, 13, 122, -4, 113, -24,  99, -27,  84, -18],
    [346, 84, 0,  92, 13,  102, 16, 114, 10, 121, -4, 114, -21, 103, -24,  90, -16],
    [366, 87, 0,  95, 14,  108, 18, 121, 11, 129, -4, 121, -22, 108, -26,  93, -17],
    [386, 91, 0,  100, 15, 113, 19, 127, 12, 135, -4, 126, -23, 113, -27,  98, -17],
    [408, 99, 0,  107, 13, 119, 16, 131, 9,  138, -4, 130, -21, 119, -24, 106, -15],
    [426, 106, -1, 113, 10, 123, 13, 133, 7, 140, -4, 133, -18, 123, -20, 112, -13],
    [444, 111, -1, 119, 10, 128, 13, 138, 6, 145, -4, 138, -19, 128, -22, 118, -14],
    [462, 113, 0, 121, 12, 132, 16, 144, 9,  152, -3, 144, -19, 132, -22, 119, -14],
    [480, 115, 1, 124, 14, 136, 18, 149, 10, 157, -2, 148, -19, 136, -22, 122, -13],
    [504, 124, 2, 131, 13, 141, 16, 151, 9,  158, -1, 150, -16, 141, -18, 129, -11],
    [530, 132, 2, 138, 12, 146, 14, 155, 8,  161, 0,  154, -12, 146, -13, 136, -8],
    [556, 139, 3, 145, 11, 152, 13, 160, 8,  167, 0,  159, -8,  151, -9,  142, -5],
    [568, 141, 3, 147, 11, 154, 12, 162, 8,  168, 1,  160, -7,  152, -8,  144, -4],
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

  function evalMaleArmColor(x, y, z, cx, cz, halfW, halfD) {
    // Seamless 360-degree radial coordinates (zero seam lines!) + localized Sheet 1 anatomical muscle landmarks
    const nx = clamp((x - cx) / Math.max(8, halfW), -1.15, 1.15);
    const nz = clamp((z - cz) / Math.max(8, halfD), -1.15, 1.15);

    const rearShade = ease((-nz - 0.15) / 0.85) * 0.18;
    const deltoidCap = bell((y - (343 - 3.5 * nx)) / 5.2) * ease((nx + 0.1) / 0.75) * ease((nz + 0.4) / 0.8) * 0.34;
    const bicepMedial = bell((nx + 0.42) / 0.28) * bell((nz - 0.22) / 0.42) * bell((y - 384) / 22) * 0.26;
    const bicepOuter = bell((nx - 0.62) / 0.30) * bell((nz - 0.05) / 0.44) * bell((y - 384) / 20) * 0.18;
    const tricepShade = bell((y - 394) / 22) * ease((-nz - 0.25) / 0.6) * bell((nx - 0.35) / 0.55) * 0.20;
    const elbowCrease = bell((y - (440 - 2.5 * nx)) / 2.2) * ease((nz - 0.32) / 0.5) * bell(nx / 0.62) * 0.36;
    const brachioShade = bell((y - 478) / 18) * bell((nx - 0.52) / 0.34) * bell((nz - 0.20) / 0.48) * 0.22;

    const shade = clamp(rearShade + deltoidCap + bicepMedial + bicepOuter + tricepShade + elbowCrease + brachioShade, 0, 0.56);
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
          rgbs.push(evalMaleArmColor(x, y, z, cx, cz, halfW, halfD));
        }
      }
      batches.push({ name, pts, rgbs, size: 0.74 });
    }
  }

  strokeClosedSmooth('Braços e palmas', arm, 0.64);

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
    } else if (req.url === '/male1.jpg') {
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
    const { stdout } = await execFileAsync('npx', ['playwright-cli', 'eval', '() => window.runMaleDeposit()'], { encoding: 'utf8' });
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
