/**
 * Generates `public/assets/experiments/human-texture-pigment.bin` and `human-texture-groups.json`
 * 100% procedurally in pure Node.js with clean unlit PBR anatomical albedo (realistic human skin,
 * eyebrows, freckles, clavicles, navel, hands, feet) + separate 3D volumetric matte athletic
 * sports bra (`Roupa · Camiseta`) and running shorts (`Roupa · Shorts`).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_BIN = path.resolve(ROOT, 'public/assets/experiments/human-texture-pigment.bin');
const OUT_GROUPS = path.resolve(ROOT, 'public/assets/experiments/human-texture-groups.json');

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => { const c = clamp(t); return c * c * (3 - 2 * c); };
const bell = x => Math.exp(-x * x);
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => {
  const k = clamp(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

// Fast deterministic 3D smooth value noise for organic skin melanin/hemoglobin & fabric weave PBR albedo
function hash3(ix, iy, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz), n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz), n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1), n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1), n111 = hash3(ix + 1, iy + 1, iz + 1);
  return lerp(
    lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy),
    lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy),
    uz
  );
}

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

function runHumanPbrDeposit() {
  // Clean unlit PBR realistic human albedo palette calibrated to teste_humano_folha1_d0226fa2.webp
  // (All 3D studio key/fill lighting, SSS terminator, GGX specular, and AO happen dynamically in the real-time PBR shader!)
  const SKIN_BASE = [200, 148, 122];
  const SKIN_GOLD = [198, 152, 118];
  const SKIN_FLUSH = [180, 108, 92];
  const SKIN_AO = [132, 84, 70];
  const SKIN_FRECKLE = [146, 92, 68];
  const BROW_DARK = [74, 48, 36];
  const BROW_SOFT = [118, 80, 62];
  const LIP_VERMILION = [166, 94, 86];

  function skinMicro(x, y, z, base) {
    const m1 = noise3(x * 0.055, y * 0.055, z * 0.055) - 0.5;
    const m2 = noise3(x * 0.24 + 13.7, y * 0.24 - 7.1, z * 0.24 + 4.3) - 0.5;
    return [
      base[0] + m1 * 7.5 + m2 * 3.2,
      base[1] + m1 * 5.8 + m2 * 2.6,
      base[2] + m1 * 4.8 + m2 * 2.2,
    ];
  }

  function evalHeadColor(xSigned, xAbs, gy, gz) {
    let col = mix3(SKIN_BASE, SKIN_GOLD, ease((174 - gy) / 42) * 0.52);

    // Subtle shaved-scalp follicle texture above hairline (matching reference silhouette)
    const scalpMask = ease((154 - gy) / 22) * 0.65 + ease((12 - gz) / 28) * ease((216 - gy) / 44) * 0.48;
    if (scalpMask > 0.01) {
      const stipple = noise3(xSigned * 0.55, gy * 0.55, gz * 0.55);
      col = mix3(col, [166, 126, 104], scalpMask * (0.14 + 0.10 * stipple));
    }

    // Subtle vascular warmth: malar cheeks, nasal bridge/tip, chin, orbital warmth
    if (gz > 14) {
      const cheek = bell((xAbs - 21.5) / 11.5) * bell((gy - 201.0) / 10.5) * ease((gz - 24) / 20);
      const noseTip = bell(xAbs / 5.4) * bell((gy - 208.5) / 5.2) * ease((gz - 44) / 16);
      const chinWarm = bell(xAbs / 11.0) * bell((gy - 238.5) / 8.0) * ease((gz - 34) / 16);
      const orbital = bell((xAbs - 19.0) / 9.5) * bell((gy - 185.0) / 6.5) * ease((gz - 34) / 14);
      col = mix3(col, SKIN_FLUSH, cheek * 0.24 + noseTip * 0.20 + chinWarm * 0.12);
      col = mix3(col, SKIN_AO, orbital * 0.14);

      // Subtle natural freckles across nose bridge and upper cheeks
      const freckleZone =
        (bell((xAbs - 16.5) / 12.0) * bell((gy - 201.5) / 8.5) + bell(xAbs / 6.5) * bell((gy - 198.0) / 6.5)) *
        ease((gz - 32) / 14);
      if (freckleZone > 0.12) {
        const fNoise = noise3(xSigned * 0.78 + 3.1, gy * 0.78 - 2.7, gz * 0.35);
        const dot = ease((fNoise - 0.68) / 0.16);
        col = mix3(col, SKIN_FRECKLE, dot * freckleZone * 0.36);
      }

      // Crisp realistic nostril recesses & soft philtrum hollow
      const nostril = bell((xAbs - 3.6) / 1.7) * bell((gy - 211.6) / 1.45) * ease((gz - 46) / 10);
      const alarCrease = bell((xAbs - 6.8) / 1.6) * bell((gy - 209.5) / 3.4) * ease((gz - 44) / 12);
      const philtrum = bell(xAbs / 2.2) * bell((gy - 216.2) / 2.8) * ease((gz - 44) / 12);
      col = mix3(col, [94, 58, 48], nostril * 0.72);
      col = mix3(col, SKIN_AO, alarCrease * 0.18 + philtrum * 0.14);

      // Soft vermilion perimeter tint around lips so articulated 3D lips blend seamlessly
      const lipMask = bell(xAbs / 12.5) * bell((gy - 224.8) / 4.2) * ease((gz - 42) / 12);
      col = mix3(col, LIP_VERMILION, lipMask * 0.42);

      // Natural feathered arched brown eyebrows calibrated to reference (gy ~ 171..176, xAbs 9..30)
      if (xAbs >= 8.2 && xAbs <= 31.2 && gy >= 167.5 && gy <= 179.5 && gz > 30) {
        const tB = clamp((xAbs - 9.2) / 20.6, 0, 1);
        const yArch = 175.0 - 2.4 * bell((tB - 0.56) / 0.34) + 1.4 * ease((tB - 0.68) / 0.32);
        const halfH = lerp(2.15, 0.95, ease((tB - 0.42) / 0.58));
        const dyB = Math.abs(gy - yArch) / Math.max(0.5, halfH);
        const endFade = ease((xAbs - 8.4) / 2.8) * (1 - ease((xAbs - 27.6) / 3.2));
        const strand = 0.62 + 0.38 * noise3(xSigned * 0.65, gy * 1.9 + xAbs * 0.25, gz * 0.4);
        const browW = bell(dyB * 1.18) * endFade * strand;
        if (browW > 0.02) {
          const bCol = mix3(BROW_SOFT, BROW_DARK, ease((browW - 0.25) / 0.55));
          col = mix3(col, bCol, browW * 0.84);
        }
      }
    }

    // Gentle jaw-to-neck underside warmth
    const jawShade = ease((gy - 238) / 18) * (1 - ease((gz - 24) / 24)) * 0.14;
    col = mix3(col, SKIN_AO, jawShade);
    return skinMicro(xSigned, gy, gz, col);
  }

  function evalPhotoBodyColor(part, xSigned, xAbs, gy, gz, nx, nz) {
    if (part === 'face' || part === 'skull') {
      return evalHeadColor(xSigned, xAbs, gy, gz);
    }

    if (part === 'ear') {
      const concha = bell((gz + 4) / 5.5) * bell((gy - 196) / 9.5);
      let col = mix3(SKIN_BASE, SKIN_FLUSH, 0.24);
      col = mix3(col, SKIN_AO, concha * 0.32);
      return skinMicro(xSigned, gy, gz, col);
    }

    if (part === 'torso') {
      // 100% NUDE CONTINUOUS REALISTIC PBR SKIN (Zero painted clothes, zero borders, zero photo streaks!)
      let col = SKIN_BASE;
      const clavicleHollow = bell((gy - 303) / 7.5) * bell((xAbs - 26) / 18) * ease((gz - 14) / 18);
      const sternalNotch = bell((gy - 308) / 6.5) * bell(xAbs / 7.5) * ease((gz - 18) / 14);
      const shoulderWarm = bell((gy - 310) / 26) * ease((xAbs - 48) / 28);
      col = mix3(col, SKIN_GOLD, shoulderWarm * 0.32);
      col = mix3(col, SKIN_AO, clavicleHollow * 0.10 + sternalNotch * 0.14);

      if (gz > 0) {
        const sternal = bell(xAbs / 10.5) * bell((gy - 384) / 26) * 0.09;
        const underBust = bell((gy - 422) / 11.5) * bell((xAbs - 34) / 22) * 0.12;
        const navel = bell(xAbs / 3.6) * bell((gy - 487.5) / 4.2) * 0.42;
        const lineaAlba = bell(xAbs / 4.5) * bell((gy - 462) / 24) * 0.05;
        const pelvicFold = bell((gy - 608) / 18) * bell(xAbs / 18) * 0.09;
        col = mix3(col, SKIN_AO, sternal + underBust + navel + lineaAlba + pelvicFold);
      } else {
        const spine = bell(xAbs / 8.5) * ease((-nz - 0.35) / 0.45) * 0.13;
        const gluteCleft = bell(xAbs / 5.5) * bell((gy - 606) / 28) * ease((-nz - 0.3) / 0.45) * 0.18;
        col = mix3(col, SKIN_AO, spine + gluteCleft);
      }
      return skinMicro(xSigned, gy, gz, col);
    }

    if (part === 'arm') {
      let col = mix3(SKIN_BASE, SKIN_GOLD, ease((380 - gy) / 80) * 0.22);
      const elbowWarm = bell((gy - 478) / 18) * 0.18;
      col = mix3(col, SKIN_FLUSH, elbowWarm);
      return skinMicro(xSigned, gy, gz, col);
    }

    if (part === 'hand') {
      const palmWarm = ease((nz - 0.25) / 0.45) * 0.20 + ease((gy - 664) / 34) * 0.18;
      let col = mix3(SKIN_BASE, SKIN_FLUSH, palmWarm);
      const crease = bell((gy - 644) / 6) * ease((nz - 0.4) / 0.4) * 0.08;
      col = mix3(col, SKIN_AO, crease);
      return skinMicro(xSigned, gy, gz, col);
    }

    if (part === 'leg') {
      let col = SKIN_BASE;
      const kneeFlush = bell((gy - 798) / 22) * ease((gz - 4) / 18) * 0.18;
      const shinGold = bell((gy - 905) / 65) * ease((gz - 4) / 18) * 0.20;
      const backKnee = bell((gy - 802) / 14) * ease((-nz - 0.35) / 0.45) * 0.12;
      col = mix3(col, SKIN_GOLD, shinGold);
      col = mix3(col, SKIN_FLUSH, kneeFlush);
      col = mix3(col, SKIN_AO, backKnee);
      return skinMicro(xSigned, gy, gz, col);
    }

    if (part === 'foot') {
      const soleFlush = ease((gy - 1062) / 22) * 0.26 + ease((gz - 44) / 24) * 0.16;
      const ankleShade = bell((gy - 1034) / 12) * 0.08;
      let col = mix3(SKIN_BASE, SKIN_FLUSH, soleFlush);
      col = mix3(col, SKIN_AO, ankleShade);
      return skinMicro(xSigned, gy, gz, col);
    }

    return SKIN_BASE;
  }

  const batches = [];

  function catmullClosedPoint(pts, u) {
    const n = pts.length;
    const t = ((u % 1) + 1) % 1 * n;
    const k = Math.floor(t);
    const s = t - k;
    const at = idx => pts[((idx % n) + n) % n];
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    const s2 = s * s, s3 = s2 * s;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * s + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * s2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * s3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * s + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * s2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * s3),
    ];
  }

  function catmullMidlineOpen(pts, u) {
    const n = pts.length - 1;
    const t = clamp(u) * n;
    const k = Math.min(n - 1, Math.floor(t));
    const s = t - k;
    // Mirror ghost endpoint across X=0 whenever an endpoint lies on the sagittal midline for exact C1 smoothness
    const at = idx => {
      if (idx < 0) return pts[0][0] <= 0.05 ? [-pts[1][0], pts[1][1]] : pts[0];
      if (idx > n) return pts[n][0] <= 0.05 ? [-pts[n - 1][0], pts[n - 1][1]] : pts[n];
      return pts[idx];
    };
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    const s2 = s * s, s3 = s2 * s;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * s + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * s2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * s3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * s + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * s2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * s3),
    ];
  }

  function stroke(name, keys, step, part, signs = [1, -1], pitchOverride = null, subRange = null) {
    const xs = keys.map(r => r[0]);
    const cols = keys.map(r => r.slice(1));
    const ys = [];
    for (let y = xs[0]; y <= xs[xs.length - 1] + 0.01; y += step) ys.push(y);
    const interp = pchipEval(xs, cols, ys);
    const numRails = cols[0].length / 2;
    const segs = Math.max(1, numRails - 1);
    const uStart = subRange ? subRange[0] / segs : 0;
    const uEnd = subRange ? subRange[1] / segs : 1;

    for (const sign of signs) {
      const pts = [];
      const rgbs = [];
      for (let yi = 0; yi < ys.length; yi++) {
        const y = ys[yi];
        const row = interp[yi];
        const ctrl = [];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let k = 0; k < numRails; k++) {
          const rx = row[2 * k], rz = row[2 * k + 1];
          ctrl.push([rx, rz]);
          if (rx < minX) minX = rx;
          if (rx > maxX) maxX = rx;
          if (rz < minZ) minZ = rz;
          if (rz > maxZ) maxZ = rz;
        }
        const cx = 0.5 * (minX + maxX);
        const cz = 0.5 * (minZ + maxZ);
        const fineN = Math.max(24, numRails * 8);
        const fine = [];
        const arc = new Float64Array(fineN + 1);
        for (let m = 0; m <= fineN; m++) {
          const u = uStart + (uEnd - uStart) * (m / fineN);
          const p = catmullMidlineOpen(ctrl, u);
          fine.push(p);
          if (m > 0) arc[m] = arc[m - 1] + Math.hypot(p[0] - fine[m - 1][0], p[1] - fine[m - 1][1]);
        }
        const total = arc[fineN];
        const count = Math.max(2, Math.ceil(total / step) + 1);
        for (let c = 0; c < count; c++) {
          const tArc = count > 1 ? (c / (count - 1)) * total : 0;
          let seg = 0;
          while (seg < fineN - 1 && tArc > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const frac = (tArc - arc[seg]) / span;
          const x = Math.max(0, fine[seg][0] * (1 - frac) + fine[seg + 1][0] * frac);
          const z = fine[seg][1] * (1 - frac) + fine[seg + 1][1] * frac;
          const dx = x - cx, dz = z - cz;
          const dLen = Math.hypot(dx, dz) || 1;
          pts.push([sign * x, y, z]);
          rgbs.push(evalPhotoBodyColor(part, sign * x, x, y, z, (sign * dx) / dLen, dz / dLen));
        }
      }
      batches.push({ name, pts, rgbs, size: step, pitch: pitchOverride });
    }
  }

  function strokeClosedSmooth(name, keys, step, part, signs = [1, -1], pitchOverride = null) {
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
          const rx = row[2 * k], rz = row[2 * k + 1];
          ctrl.push([rx, rz]);
          if (rx < minX) minX = rx;
          if (rx > maxX) maxX = rx;
          if (rz < minZ) minZ = rz;
          if (rz > maxZ) maxZ = rz;
        }
        const cx = 0.5 * (minX + maxX);
        const cz = 0.5 * (minZ + maxZ);
        const fineN = 64;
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
          const dx = x - cx, dz = z - cz;
          const dLen = Math.hypot(dx, dz) || 1;
          pts.push([sign * x, y, z]);
          rgbs.push(evalPhotoBodyColor(part, sign * x, x, y, z, (sign * dx) / dLen, dz / dLen));
        }
      }
      batches.push({ name, pts, rgbs, size: step, pitch: pitchOverride });
    }
  }

  // =========================================================================
  // 1. REALISTIC HUMAN HEAD
  // =========================================================================
  stroke('Rosto', [
    [120.5,  0, 10.5,  2.5, 10.3,  5.0,  9.9,  7.0,  9.2,  8.5,  8.0,  9.6,  6.2, 10.2,  4.0],
    [125.0,  0, 27.5,  4.8, 27.0,  9.8, 25.8, 14.5, 23.6, 18.4, 19.8, 20.8, 14.2, 21.8,  7.4],
    [131.5,  0, 42.5,  6.8, 41.8, 13.6, 40.0, 20.2, 36.5, 25.5, 30.8, 29.0, 22.0, 30.4, 10.6],
    [145.0,  0, 59.3,  8.5, 58.5, 17.0, 56.0, 25.0, 51.2, 31.5, 42.5, 36.2, 30.0, 38.2, 13.5],
    [169.7,  0, 68.3,  9.0, 67.6, 18.5, 65.0, 27.5, 59.8, 35.0, 49.5, 40.2, 34.0, 42.5, 13.5],
    [183.0,  0, 71.0,  8.5, 67.2, 18.0, 65.4, 27.5, 62.0, 35.5, 52.0, 41.0, 34.5, 43.2, 12.5],
    [191.0,  0, 74.2,  7.5, 68.5, 17.5, 66.2, 27.0, 63.2, 35.2, 53.0, 40.8, 34.0, 43.0, 11.5],
    [205.4,  0, 79.4,  5.5, 70.6, 15.5, 68.0, 25.5, 64.0, 33.8, 52.2, 39.0, 32.5, 41.2, 10.5],
    [214.0,  0, 72.5,  6.5, 71.2, 14.5, 67.8, 23.5, 62.5, 31.2, 49.5, 35.8, 30.5, 37.5, 11.5],
    [224.5,  0, 72.0,  6.0, 70.8, 13.0, 67.0, 21.0, 60.5, 27.8, 46.5, 31.8, 29.0, 33.2, 12.5],
    [234.0,  0, 70.3,  5.5, 69.0, 11.5, 64.5, 18.0, 56.5, 24.0, 42.5, 27.5, 26.5, 29.2, 12.5],
    [239.5,  0, 67.2,  4.6, 66.0,  9.6, 62.2, 15.2, 55.0, 20.2, 43.2, 23.8, 29.0, 26.0, 15.5],
    [244.0,  0, 60.5,  3.6, 59.6,  7.6, 56.8, 12.0, 51.0, 16.0, 41.5, 19.2, 30.5, 21.2, 19.5],
    [247.5,  0, 48.0,  2.8, 47.2,  5.8, 45.2,  9.2, 41.2, 12.4, 35.0, 15.2, 27.5, 17.2, 21.0],
  ], 0.31, 'face', [1, -1], 0.27);

  {
    const oralPts = [], oralRgbs = [];
    for (let x = -11; x <= 11; x += 0.36) {
      for (let y = 220; y <= 230; y += 0.36) {
        if ((x * x) / 121 + ((y - 225) * (y - 225)) / 25 > 1) continue;
        oralPts.push([x, y, 64.5 - 2.0 * (1 - Math.abs(x) / 11)]);
        oralRgbs.push([66, 28, 30]);
      }
    }
    batches.push({ name: 'Rosto', pts: oralPts, rgbs: oralRgbs, size: 0.42, pitch: 0.30 });
  }

  stroke('Crânio', [
    [120.5, 10.2, 4.0,  7.5, -2.0,  4.0, -5.2, 0, -6.6],
    [125.0, 21.8, 7.4, 19.2, -7.2, 12.2, -15.6, 0, -19.2],
    [131.5, 30.4, 10.6, 27.2, -11.4, 17.8, -24.2, 0, -29.4],
    [145.0, 38.2, 13.5, 35.0, -16.5, 24.0, -31.8, 0, -37.2],
    [169.7, 42.5, 13.5, 39.8, -22.0, 28.5, -39.8, 0, -45.7],
    [183.0, 43.2, 12.5, 40.5, -22.5, 29.8, -39.5, 0, -44.8],
    [193.8, 43.0, 11.5, 40.0, -21.0, 29.2, -37.2, 0, -42.7],
    [205.4, 41.2, 10.5, 37.8, -17.0, 27.0, -31.5, 0, -36.5],
    [217.9, 34.8, 12.0, 31.8, -10.0, 22.5, -22.8, 0, -27.1],
    [234.0, 29.2, 12.5, 27.5, -5.0,  19.5, -19.5, 0, -24.5],
    [244.0, 27.0, 10.0, 25.5, -4.0,  18.5, -18.5, 0, -24.0],
  ], 0.38, 'skull', [1, -1], 0.34);

  {
    const crownPts = [], crownRgbs = [];
    for (let cx = -13; cx <= 13; cx += 0.30) {
      for (let cz = -12; cz <= 15; cz += 0.30) {
        const rx = cx / 11.2, rz = (cz - 2.0) / 11.2;
        const r2 = rx * rx + rz * rz;
        if (r2 > 1.08) continue;
        const cy = 119.6 + 2.2 * Math.pow(r2, 1.08);
        crownPts.push([cx, cy, cz]);
        crownRgbs.push(evalPhotoBodyColor('skull', cx, Math.abs(cx), cy, cz, cx / 14, (cz - 2) / 14));
      }
    }
    batches.push({ name: 'Crânio', pts: crownPts, rgbs: crownRgbs, size: 0.40, pitch: 0.32 });
  }

  stroke('Orelhas', [
    [176.5, 42.0, 3.5, 43.2, 1.0, 43.6, -2.5, 43.0, -6.0, 41.8, -6.5],
    [181.5, 42.2, 4.5, 46.2, 0.5, 47.8, -4.8, 46.0, -9.2, 42.0, -9.0],
    [190.0, 42.5, 5.2, 47.6, 1.0, 49.4, -5.2, 47.4, -10.2, 42.2, -9.5],
    [200.5, 41.5, 5.2, 46.2, 1.5, 47.6, -4.2, 45.6, -8.6, 41.2, -8.2],
    [209.5, 39.2, 4.6, 43.4, 2.0, 44.4, -1.8, 42.8, -5.4, 39.0, -5.4],
    [214.5, 36.8, 4.2, 39.4, 2.4, 40.0, -0.4, 39.2, -3.2, 36.8, -3.6],
  ], 0.32, 'ear', [1, -1], 0.28);

  // =========================================================================
  // 2. PHOTOGRAPHIC ATHLETIC FEMALE TORSO + NECK + PELVIC FLOOR
  //    Shoulders tucked cleanly into deltoid cap; crotch tapers cleanly under thigh shorts
  // =========================================================================
  const torso = [
    [232,  0, 26.0,  10, 24.5,  20, 19.0,  28.0,  6.0,  29.5, -7.0,  25.0, -19.0, 0, -24.5],
    [252,  0, 27.5,  12, 26.0,  22, 20.0,  29.5,  5.0,  31.0, -9.0,  26.0, -21.0, 0, -27.0],
    [270,  0, 26.5,  15, 25.5,  27, 20.0,  35.0,  4.0,  38.5, -12.0, 32.0, -25.0, 0, -32.5],
    [291,  0, 24.1,  22, 24.0,  40, 18.0,  55.0,  1.0,  63.0, -16.0, 52.0, -33.0, 0, -45.5],
    [315,  0, 39.2,  26, 39.0,  44, 30.0,  60.0,  4.0,  68.0, -17.0, 54.0, -38.0, 0, -52.5],
    [340,  0, 57.3,  26, 56.8,  45, 44.0,  64.0, 10.0,  73.0, -16.0, 54.0, -41.0, 0, -56.0],
    [364,  0, 74.3,  26, 73.5,  46, 58.0,  65.0, 14.0,  74.0, -13.0, 53.0, -41.0, 0, -56.0],
    [388,  0, 80.5,  26, 78.5,  46, 62.0,  64.0, 16.0,  72.0, -11.0, 53.0, -38.0, 0, -50.5],
    [412,  0, 71.3,  24, 70.0,  45, 55.0,  63.0, 16.0,  71.0, -9.0,  54.0, -34.0, 0, -44.0],
    [437,  0, 72.3,  22, 70.5,  42, 55.0,  62.0, 16.0,  69.5, -8.0,  53.0, -30.0, 0, -39.0],
    [461,  0, 73.3,  20, 71.0,  39, 56.0,  60.0, 17.0,  66.5, -7.0,  51.0, -28.0, 0, -36.5],
    [485,  0, 72.3,  22, 70.0,  42, 56.0,  65.0, 17.0,  72.5, -7.0,  56.0, -26.0, 0, -33.5],
    [510,  0, 74.0,  25, 72.0,  48, 58.0,  72.0, 17.0,  80.0, -7.0,  63.0, -26.0, 0, -33.5],
    [534,  0, 73.5,  28, 71.5,  53, 58.0,  80.0, 15.0,  89.0, -10.0, 70.0, -38.0, 0, -47.5],
    [558,  0, 72.5,  30, 70.5,  57, 56.0,  84.0, 12.0,  93.5, -15.0, 74.0, -48.0, 0, -58.5],
    [582,  0, 70.0,  31, 68.0,  59, 63.0,  86.0, 10.0,  96.0, -18.0, 76.0, -54.0, 0, -64.8],
    [607,  0, 66.0,  31, 64.5,  60, 62.0,  86.0,  8.0,  95.0, -18.0, 74.0, -54.0, 0, -64.5],
    [631,  0, 63.5,  26, 61.0,  50, 44.0,  74.0,  5.0,  82.0, -14.0, 60.0, -46.0, 0, -56.5],
    [644,  0, 48.0,  16, 46.0,  30, 32.0,  44.0,  2.0,  48.0,  -8.0, 36.0, -30.0, 0, -40.0],
    [658,  0, 26.0,   6, 25.0,  11, 18.0,  18.0,  1.0,  21.0,  -4.0, 16.0, -14.0, 0, -20.0],
  ];
  // Evaluate full continuous C1 torso contour (front center -> side -> back center) with zero seam between Tronco/Flancos/Costas!
  stroke('Tronco', torso, 0.46, 'torso', [1, -1], 0.44, [0, 4]);
  stroke('Flancos', torso, 0.46, 'torso', [1, -1], 0.44, [4, 5]);
  stroke('Costas', torso, 0.46, 'torso', [1, -1], 0.44, [5, 6]);
  for (let b = batches.length - 6; b < batches.length; b++) batches[b].size = 0.72;

  // =========================================================================
  // 3. PHOTOGRAPHIC LEGS (gy = 564..1042)
  // =========================================================================
  const leg = [
    [564, 18, 12,  35, 48,  58, 62,  82, 36,  95, -16,  78, -54,  38, -52],
    [607,  6, 16,  28, 52,  54, 64,  80, 28,  98, -22,  80, -58,  26, -56],
    [648,  5, 16,  24, 52,  49, 64,  75, 24,  92, -22,  74, -48,  22, -46],
    [664,  6, 15,  24, 50,  46, 63,  72, 22,  88, -18,  70, -39,  20, -37],
    [685,  6, 14,  24, 50,  45, 62,  69, 22,  85, -16,  68, -35,  20, -33],
    [710,  7, 12,  25, 48,  45, 58,  65, 20,  80, -14,  65, -35,  21, -33],
    [760,  8, 10,  25, 40,  43, 47,  60, 16,  73, -14,  61, -34,  23, -32],
    [810, 10,  8,  25, 32,  41, 37,  56, 12,  69, -14,  58, -33,  24, -31],
    [860, 16,  4,  32, 16,  45, 19,  59,  6,  73, -16,  61, -43,  30, -40],
    [885, 15,  3,  31, 14,  46, 17,  61,  4,  74, -18,  62, -48,  29, -45],
    [935, 17,  1,  31,  9,  44, 12,  57,  0,  66, -20,  57, -48,  29, -45],
    [985, 20, -2,  32,  6,  41,  8,  50, -3,  56, -20,  50, -41,  30, -38],
    [1020,17,  4,  26, 14,  34, 18,  43,  2,  50, -14,  44, -35,  26, -32],
    [1042,17,  6,  25, 16,  34, 20,  43,  4,  50, -12,  44, -33,  25, -30],
  ];
  // Evaluate full closed C1 smooth leg loop (zero vertical seam between inner/front/outer/back thigh & calf!)
  strokeClosedSmooth('Pernas', leg, 0.50, 'leg', [1, -1], 0.46);
  for (let b = batches.length - 2; b < batches.length; b++) batches[b].size = 0.72;

  // =========================================================================
  // 4. PHOTOGRAPHIC BARE FEET + 5 TOES (Pernas · pés)
  // =========================================================================
  const evalRail = (keys, t) => {
    const n = keys.length - 1;
    const p = clamp(t, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(p));
    const f = p - i;
    const a = keys[Math.max(i - 1, 0)], b = keys[i], c = keys[i + 1], d = keys[Math.min(i + 2, n)];
    return b.map((v, k) => v + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + f * (3 * (v - c[k]) + d[k] - a[k]))));
  };
  const ARCH_P = [[0], [0.52], [0.81], [0.95], [1], [0.95], [0.81], [0.52], [0]];
  const WIDTH_C = [[-1], [-0.88], [-0.63], [-0.32], [0], [0.32], [0.63], [0.88], [1]];
  const PHOTO_FOOT_RAILS = [
    [17.5, 74.0, -12.0, 50.0, 74.0, -14.0,  16.0, 74.0, -34.0, 74.0],
    [17.0, 58.0, -11.5, 50.5, 58.0, -13.5,  19.0, 58.0, -36.0, 58.0],
    [16.8, 45.0, -10.0, 52.0, 44.0, -12.0,  24.0, 47.0, -39.5, 43.0],
    [16.5, 34.0,  -8.0, 54.5, 32.0, -10.0,  31.0, 38.0, -42.5, 30.0],
    [16.4, 24.0,  -5.0, 57.5, 21.0,  -7.0,  38.0, 30.0, -44.0, 17.0],
    [16.5, 16.0,   0.0, 60.5, 13.5,  -1.5,  44.5, 25.0, -42.0,  5.0],
    [16.8, 12.0,   7.0, 63.0,  9.5,   6.0,  50.0, 21.0, -34.0,  0.5],
    [17.2, 10.0,  17.0, 65.0,  8.0,  16.0,  54.5, 18.5, -18.0,  0.5],
    [17.5,  8.8,  28.0, 66.4,  7.0,  26.0,  58.0, 16.5,   0.0,  3.5],
    [18.0,  7.2,  39.0, 67.2,  6.0,  36.0,  61.0, 14.5,  20.0,  3.8],
    [18.5,  6.0,  47.0, 67.0,  5.2,  42.0,  63.5, 12.2,  38.0,  0.5],
    [19.5,  5.6,  51.5, 65.5,  5.0,  45.0,  65.0, 10.5,  48.0,  0.6],
  ];
  function photoFootPoint(u, v, sole) {
    const [xM, hM, zM, xL, hL, zL, zD, hD, zP, hP] = evalRail(PHOTO_FOOT_RAILS, v);
    const a = 2 * u - 1;
    const arch = evalRail(ARCH_P, u)[0];
    const widthMap = evalRail([[0], [0.05], [0.18], [0.34], [0.5], [0.66], [0.82], [0.95], [1]], u)[0];
    const x = lerp(xM, xL, widthMap);
    const hEdge = lerp(hM, hL, u);
    const zEdge = lerp(zM, zL, u);
    const medialArch = bell((v - 0.64) / 0.14) * bell((u - 0.2) / 0.2) * 5.2;
    const instepRidge = bell((v - 0.56) / 0.18) * bell((u - 0.36) / 0.25) * 2.5;
    const fore = ease((v - 0.68) / 0.3);
    const h = hEdge + arch * ((sole ? Math.max(hP, 1.4) : hD) - hEdge) + arch * (sole ? medialArch : instepRidge);
    const z = zEdge + arch * ((sole ? zP : zD) - zEdge) + fore * (1 - a * a) * (1.2 - 3.6 * a);
    const ankleOutline = sole
      ? [[17.5, -12.0], [26.0, -32.0], [41.0, -34.0], [50.0, -14.0]]
      : [[17.5, -12.0], [24.0, 9.0], [34.0, 16.0], [44.0, 8.0], [50.0, -14.0]];
    const joint = evalRail(ankleOutline, u);
    const b = ease((v - 0.025) / 0.17);
    return [lerp(joint[0], x, b), 1092 - Math.max(0.4, h), lerp(joint[1], z, b), arch];
  }
  const PHOTO_TOES = [
    [26.0, 26.8, 49.0, 77.5, 6.4, 12.0, 9.8],
    [39.8, 40.5, 50.0, 75.5, 4.6, 11.2, 8.8],
    [48.2, 48.6, 48.0, 71.5, 4.3, 10.4, 8.2],
    [55.8, 56.0, 45.0, 66.5, 4.0,  9.5, 7.6],
    [62.6, 62.2, 41.0, 61.0, 3.6,  8.6, 6.8],
  ];
  function photoToePoint(id, u, v, dorsal) {
    const [baseX, tipX, zRoot, zTip, halfW, rootH, distH] = PHOTO_TOES[id];
    const a = evalRail(WIDTH_C, u)[0];
    const arch = evalRail(ARCH_P, u)[0];
    const [p, wScale, topH, lowH] = evalRail([
      [0, 1.12, rootH, 3.6], [0.25, 1.02, rootH - 0.6, 1.6], [0.55, 0.88, distH + 1.0, 2.2],
      [0.82, 0.86, distH - 0.2, 1.0], [0.95, 0.68, distH - 1.2, 1.5], [1, 0, distH * 0.44, distH * 0.44]
    ], v);
    const x = lerp(baseX, tipX, p) + halfW * wScale * a;
    const z = lerp(zRoot, zTip, p) - a * halfW * wScale * (id === 0 ? -0.35 : 0.3);
    const side = lerp(lowH, topH, 0.43 - 0.05 * a);
    const h = side + ((dorsal ? topH : lowH) - side) * arch;
    return [x, 1092 - Math.max(0.5, h), z, arch];
  }
  {
    const footPts = [], footRgbs = [];
    for (const sign of [1, -1]) {
      for (const sole of [false, true]) {
        for (let i = 0; i <= 92; i++) {
          for (let j = 0; j <= 190; j++) {
            const u = i / 92, v = j / 190;
            const [x, y, z, arch] = photoFootPoint(u, v, sole);
            // Smooth nz blend along arch rim (zero contrast step on medial arch!)
            const nzFoot = arch * (sole ? -0.52 : 0.42);
            footPts.push([sign * x, y, z]);
            footRgbs.push(evalPhotoBodyColor('foot', sign * x, x, y, z, sign * (u * 2 - 1) * 0.45, nzFoot));
          }
        }
      }
      for (let tid = 0; tid < 5; tid++) {
        for (const dorsal of [false, true]) {
          for (let i = 0; i <= 30; i++) {
            for (let j = 0; j <= 64; j++) {
              const u = i / 30, v = j / 64;
              const [x, y, z, arch] = photoToePoint(tid, u, v, dorsal);
              footPts.push([sign * x, y, z]);
              footRgbs.push(evalPhotoBodyColor('foot', sign * x, x, y, z, sign * (u * 2 - 1) * 0.4, arch * (dorsal ? 0.5 : -0.35)));
            }
          }
        }
      }
    }
    batches.push({ name: 'Pernas · pés', pts: footPts, rgbs: footRgbs, size: 0.60, pitch: 0.38 });
  }

  // =========================================================================
  // 5. PHOTOGRAPHIC ARMS + SEAMLESS PALMS & 5 SPREAD FINGERS
  // =========================================================================
  const arm = [
    [287, 63,  0, 68,  8,  76, 12,  84,  8,  91, -4,  84, -15, 74, -17, 65, -11],
    [296, 65,  0, 74, 13,  85, 17,  96, 10, 103, -4,  95, -20, 83, -22, 68, -14],
    [306, 68,  0, 78, 14,  90, 18, 102, 11, 109, -4, 101, -22, 89, -24, 73, -15],
    [315, 72,  0, 81, 14,  93, 18, 105, 11, 112, -4, 105, -22, 92, -24, 76, -16],
    [345, 74,  0, 82, 14,  95, 18, 107, 11, 116, -4, 107, -22, 94, -24, 78, -16],
    [388, 74, -1, 82, 13,  95, 17, 107,  9, 115, -5, 107, -21, 94, -23, 80, -15],
    [437, 76, -2, 83, 12,  95, 16, 107,  8, 115, -6, 107, -21, 95, -23, 82, -15],
    [485, 78, -3, 86, 13, 101, 17, 116,  8, 126, -7, 116, -21,101, -23, 86, -16],
    [534, 90, -2, 97, 12, 110, 16, 122,  8, 130, -5, 122, -17,110, -19, 96, -12],
    [582,102,  2,108, 15, 118, 19, 128, 11, 135,  0, 128, -11,118, -13,107, -7],
    [607,107,  6,113, 17, 122, 22, 131, 14, 138,  4, 131,  -5,122,  -6,112, -2],
    [614,106,  8,113, 18, 122, 23, 132, 15, 140,  5, 132,  -3,122,  -4,111,  0],
  ];
  strokeClosedSmooth('Braços', arm, 0.44, 'arm', [1, -1], 0.40);
  for (let b = batches.length - 2; b < batches.length; b++) batches[b].size = 0.66;

  const PHOTO_PALM_RAILS = [
    [106.0, 139.0, 613.0,  9.5, 22.0, -3.5],
    [105.0, 145.0, 622.0, 11.5, 24.5, -2.0],
    [104.0, 151.5, 631.0, 13.0, 26.0, -0.5],
    [103.5, 156.5, 640.0, 14.2, 27.2,  1.2],
    [104.0, 153.5, 649.0, 14.8, 26.2,  2.5],
    [106.5, 147.0, 656.0, 15.0, 24.2,  4.0],
  ];
  function photoPalmPoint(u, v, dorsal) {
    const [xIn, xOut, y, zMid, zF, zB] = evalRail(PHOTO_PALM_RAILS, v);
    const edge = evalRail(WIDTH_C, u)[0];
    const arch = evalRail(ARCH_P, u)[0];
    const seam = ease((v - 0.02) / 0.22);
    const x = lerp(xIn, xOut, (edge + 1) * 0.5);
    const zTarget = dorsal ? zB : zF;
    const palmPos = [x, y, zMid + (zTarget - zMid) * arch];
    // Curved wrist rim matching arm[614] cross section cleanly
    const wX = lerp(106.0, 139.5, (edge + 1) * 0.5);
    const wZ = 9.5 + ((dorsal ? -3.5 : 22.0) - 9.5) * arch;
    return mix3([wX, y, wZ], palmPos, seam);
  }
  const PHOTO_FINGERS = [
    [[142, 627, 15, 6.4, 5.6], [154, 642, 19, 5.2, 4.8], [161, 651, 21, 4.2, 4.0], [165, 657, 22, 3.0, 2.8], [166.5, 659, 22, 0, 0]],
    [[138, 649, 15.5, 5.0, 4.5], [142.5, 672, 17, 4.1, 3.8], [145, 688, 17, 3.5, 3.3], [146.5, 697, 17, 2.2, 2.1], [147, 700, 17, 0, 0]],
    [[126.5, 652, 15, 5.2, 4.6], [128, 676, 16, 4.3, 4.0], [129, 692, 16, 3.6, 3.4], [129.5, 701, 16, 2.3, 2.1], [130, 704.5, 16, 0, 0]],
    [[116.5, 651, 14, 4.8, 4.3], [116.5, 674, 15, 4.0, 3.7], [116.5, 689, 15, 3.4, 3.1], [116.5, 697, 15, 2.1, 2.0], [116.5, 700, 15, 0, 0]],
    [[107, 646, 13, 4.0, 3.7], [103.5, 667, 14, 3.3, 3.1], [101.5, 679, 14, 2.8, 2.6], [100.5, 686, 14, 1.8, 1.7], [100, 689, 14, 0, 0]],
  ];
  function photoFingerPoint(id, u, v, dorsal) {
    const [x, y, z, w, h] = evalRail(PHOTO_FINGERS[id], v);
    const edge = evalRail(WIDTH_C, u)[0];
    const arch = evalRail(ARCH_P, u)[0];
    const ang = id === 0 ? 0.72 : [0, -0.18, -0.05, 0.0, 0.14][id];
    const across = w * edge;
    return [x + Math.cos(ang) * across, y - Math.sin(ang) * across, z + (dorsal ? -1 : 1) * arch * h];
  }
  {
    const handPts = [], handRgbs = [];
    for (const sign of [1, -1]) {
      for (const dorsal of [false, true]) {
        for (let i = 0; i <= 92; i++) {
          for (let j = 0; j <= 120; j++) {
            const u = i / 92, v = j / 120;
            const [x, y, z] = photoPalmPoint(u, v, dorsal);
            const sampleX = y > 626 ? clamp(x, 110, 145) : clamp(x, 108, 139);
            handPts.push([sign * x, y, z]);
            handRgbs.push(evalPhotoBodyColor('hand', sign * sampleX, sampleX, y, z, sign * (u * 2 - 1) * 0.35, dorsal ? -0.9 : 0.9));
          }
        }
      }
      for (let fid = 0; fid < 5; fid++) {
        for (const dorsal of [false, true]) {
          for (let i = 0; i <= 34; i++) {
            for (let j = 0; j <= 115; j++) {
              const u = i / 34, v = j / 115;
              const [x, y, z] = photoFingerPoint(fid, u, v, dorsal);
              const centerX = PHOTO_FINGERS[fid][0][0] * 0.45 + x * 0.55;
              handPts.push([sign * x, y, z]);
              handRgbs.push(evalPhotoBodyColor('hand', sign * centerX, Math.abs(centerX), y, z, sign * (u * 2 - 1) * 0.25, dorsal ? -0.9 : 0.9));
            }
          }
        }
      }
    }
    batches.push({ name: 'Dedo · mãos', pts: handPts, rgbs: handRgbs, size: 0.48, pitch: 0.27 });
  }

  // =========================================================================
  // 6. SEPARATE 3D MODELED CLOTHES (Roupa · Camiseta & Roupa · Shorts)
  //    True volumetric 3D garment point clouds enveloping the nude base body
  // =========================================================================
  {
    const torsoYs = torso.map(r => r[0]);
    const torsoCols = torso.map(r => r.slice(1));

    function buildTorsoSliceCache(yStart, yEnd, yStep, offsetFn, extraZFn, arcStep) {
      const ys = [];
      for (let gy = yStart; gy <= yEnd + 0.001; gy += yStep) ys.push(gy);
      const rows = pchipEval(torsoYs, torsoCols, ys.map(y => clamp(y, torsoYs[0], torsoYs[torsoYs.length - 1])));
      const slices = [];
      for (let yi = 0; yi < ys.length; yi++) {
        const gy = ys[yi];
        const row = rows[yi];
        const ctrl = [];
        for (let k = 0; k < 7; k++) ctrl.push([row[2 * k], row[2 * k + 1]]);
        const rawN = 72;
        const raw = [];
        const arc = new Float64Array(rawN + 1);
        for (let m = 0; m <= rawN; m++) {
          const p = catmullMidlineOpen(ctrl, m / rawN);
          raw.push(p);
          if (m > 0) arc[m] = arc[m - 1] + Math.hypot(p[0] - raw[m - 1][0], p[1] - raw[m - 1][1]);
        }
        const total = arc[rawN];
        const cnt = Math.max(16, Math.ceil(total / arcStep));
        const off = offsetFn(gy);
        const zExt = extraZFn(gy);
        const fine = [];
        for (let c = 0; c <= cnt; c++) {
          const target = (c / cnt) * total;
          let seg = 0;
          while (seg < rawN - 1 && target > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const f = (target - arc[seg]) / span;
          const bx = raw[seg][0] * (1 - f) + raw[seg + 1][0] * f;
          const bz = raw[seg][1] * (1 - f) + raw[seg + 1][1] * f;
          const pPrev = raw[Math.max(0, seg - 1)];
          const pNext = raw[Math.min(rawN, seg + 2)];
          const tx = pNext[0] - pPrev[0];
          const tz = pNext[1] - pPrev[1];
          const tLen = Math.hypot(tx, tz) || 1;
          // Outward normal pointing away from torso centerline (0, 6)
          let nxAbs = -tz / tLen;
          let nz = tx / tLen;
          if (nxAbs * bx + nz * (bz - 6) < 0) { nxAbs = -nxAbs; nz = -nz; }
          if (c === 0) { nxAbs = 0; nz = 1; }
          if (c === cnt) { nxAbs = 0; nz = -1; }
          const pxAbs = Math.max(0, bx + nxAbs * off);
          const pz = bz + nz * off + (nz > 0 ? zExt * nz : 0);
          fine.push([pxAbs, pz, nxAbs, nz]);
        }
        slices.push({ gy, fine });
      }
      return slices;
    }

    const evalBraPx = (xSigned, _xAbs, gy, gz, _nx, _nz, isHem = false, isRib = false) => {
      const weave = (noise3(xSigned * 0.85, gy * 0.85, gz * 0.85) - 0.5) * 4.5;
      let col = [27 + weave, 27 + weave, 31 + weave];
      if (isRib) {
        const stripe = 0.5 + 0.5 * Math.cos(xSigned * 1.45 + gz * 0.6);
        col = mix3([17, 17, 20], [38, 38, 44], stripe * 0.65);
      }
      if (isHem) col = mix3(col, [50, 50, 56], 0.32);
      return col;
    };

    // A) Separate 3D Sports Bra (Roupa · Camiseta): scoop front + armholes + racerback Y-straps + ribbed band
    const braSlices = buildTorsoSliceCache(
      286,
      432,
      0.36,
      (gy) => (gy >= 416 ? 3.5 : 3.0),
      (gy) => (gy >= 416 ? 0.5 : 0.3),
      0.36
    );
    const braPts = [], braRgbs = [];
    for (const sign of [1, -1]) {
      for (const { gy, fine } of braSlices) {
        const isRib = gy >= 416;
        for (let s = 0; s < fine.length; s++) {
          const [pxAbs, pz, nxAbs, nz] = fine[s];
          // Extra dorsal & shoulder-blade clearance so back skin NEVER pokes through the sports bra
          const dorsalExtra = nz < 0.15 ? 2.4 * ease((0.15 - nz) / 0.55) : 0;
          const pxAbsOut = pxAbs + nxAbs * dorsalExtra;
          const pzOut = pz + nz * dorsalExtra;
          const px = sign * pxAbsOut;
          const nx = sign * nxAbs;
          let keep = false;
          let isEdge = gy >= 430.5;
          if (gy >= 364) {
            keep = true;
          } else if (pzOut >= 0) {
            const scoopY = 342.0 - 54.0 * ease((pxAbsOut - 22.0) / 24.0);
            const armholeX = lerp(56.5, 77.0, ease((gy - 294.0) / 70.0));
            if (gy >= scoopY && pxAbsOut <= armholeX) {
              keep = true;
              if (gy < scoopY + 1.8 || pxAbsOut > armholeX - 1.8) isEdge = true;
            }
          } else {
            const tY = ease((gy - 286.0) / 78.0);
            const strapCenter = lerp(45.5, 18.0, tY);
            const strapHalfW = lerp(9.2, 24.5, tY);
            const dist = Math.abs(pxAbsOut - strapCenter);
            if (dist <= strapHalfW) {
              keep = true;
              if (dist >= strapHalfW - 1.8) isEdge = true;
            }
          }
          if (!keep) continue;
          braPts.push([px, gy, pzOut]);
          braRgbs.push(evalBraPx(px, pxAbsOut, gy, pzOut, nx, nz, isEdge, isRib));
          if (isEdge || gy >= 428.5) {
            for (const dIn of [1.1, 2.2]) {
              braPts.push([px - nx * dIn, gy, pzOut - nz * dIn]);
              braRgbs.push([12, 12, 14]);
            }
          }
        }
      }
      // Clavicle shoulder strap caps connecting front & back straps cleanly over the shoulder (gy = 280..314)
      for (let t = 0; t <= 48; t++) {
        const u = t / 48;
        const z = lerp(-29.0, 34.0, u);
        const yArc = 282.5 + 14.5 * Math.pow(2 * u - 1, 2);
        for (let w = 0; w <= 34; w++) {
          const wf = w / 34;
          const x = lerp(37.5, 55.5, wf);
          const archH = Math.sin(wf * Math.PI) * 1.9;
          const isEdge = w === 0 || w === 34;
          braPts.push([sign * x, yArc - archH, z]);
          braRgbs.push(evalBraPx(sign * x, x, yArc, z, sign * 0.25, u > 0.5 ? 0.5 : -0.5, isEdge, false));
          if (isEdge) {
            braPts.push([sign * x, yArc - archH + 1.5, z]);
            braRgbs.push([12, 12, 14]);
          }
        }
      }
    }
    batches.push({ name: 'Roupa · Camiseta', pts: braPts, rgbs: braRgbs, size: 0.72, pitch: 0.36 });

    // B) Separate 3D Running Shorts (Roupa · Shorts): elastic waistband + thigh clearance + curved dolphin hem + closed gusset
    const evalShortsPx = (xSigned, _xAbs, gy, gz, _nx, _nz, isHem = false, isPleatCrease = 0) => {
      const weave = (noise3(xSigned * 0.72 + 5.1, gy * 0.72, gz * 0.72 - 3.3) - 0.5) * 4.2;
      let col = [25 + weave, 25 + weave, 29 + weave];
      if (isPleatCrease > 0) col = mix3(col, [44, 44, 50], isPleatCrease * 0.44);
      else if (isPleatCrease < 0) col = mix3(col, [12, 12, 15], -isPleatCrease * 0.45);
      if (isHem) col = mix3(col, [46, 46, 52], 0.34);
      return col;
    };

    const waistSlices = buildTorsoSliceCache(
      516,
      636.5,
      0.36,
      (gy) => (gy <= 544 ? lerp(4.0, 5.2, ease((gy - 516) / 28)) : lerp(5.2, 7.8, ease((gy - 544) / 92))),
      () => 0.6,
      0.36
    );
    const shortsPts = [], shortsRgbs = [];
    for (const sign of [1, -1]) {
      for (const { gy, fine } of waistSlices) {
        const isWaist = gy <= 544;
        const waistFade = isWaist ? 1.0 : Math.max(0.18, 1 - ease((gy - 544) / 70));
        for (let s = 0; s < fine.length; s++) {
          const [pxAbs, pz, nxAbs, nz] = fine[s];
          const px = sign * pxAbs;
          const nx = sign * nxAbs;
          const waistTop = 517 + 3.2 * bell(pxAbs / 24) * (pz > 0 ? 1 : 0.45);
          if (gy < waistTop) continue;
          const ang = Math.atan2(pxAbs, pz);
          const pleatPhase = sign * pxAbs * 0.34 + ang * 7.5;
          const pleatAmp = isWaist ? 1.1 : 1.0 * waistFade;
          const wave = (0.65 * Math.cos(pleatPhase * 2.2) + 0.35 * Math.sin(pleatPhase * 3.8)) * pleatAmp;
          const thighBoost = pz > 4 && gy > 538 ? 9.2 * bell((pxAbs - 56) / 28) * ease((gy - 538) / 30) : 0;
          const rearBoost = pz < -6 && gy > 544 ? 6.8 * bell((pxAbs - 48) / 34) * ease((gy - 544) / 34) : 0;
          const xOut = px + nx * (wave + thighBoost + rearBoost);
          const zOut = pz + nz * (wave + thighBoost + rearBoost);
          const isTopLip = gy < waistTop + 1.4;
          shortsPts.push([xOut, gy, zOut]);
          shortsRgbs.push(evalShortsPx(xOut, pxAbs, gy, zOut, nx, nz, isTopLip, wave / Math.max(0.5, pleatAmp)));
          if (isTopLip) {
            for (const dIn of [1.2, 2.5]) {
              shortsPts.push([xOut - nx * dIn, gy + 0.3, zOut - nz * dIn]);
              shortsRgbs.push([12, 12, 14]);
            }
          }
        }
      }
    }

    // Twin short leg shells starting at gy = 610 for generous 26-unit overlap with waist shell (zero glute/hip gap)
    const shortsLeg = [
      [610,   9, 24,  29, 71,  57, 79,  86, 39, 102.0, -21,  85, -67,  28, -64],
      [626,  10, 21,  29, 69,  56, 78,  84, 37, 101.0, -21,  84, -66,  27, -63],
      [640,  11, 19,  28, 67,  54, 76,  82, 34,  99.0, -21,  82, -62,  26, -60],
      [654,  13, 18,  27, 65,  52, 74,  80, 31,  96.5, -20,  79, -56,  24, -53],
      [668,  14, 17,  26, 63,  50, 72,  78, 29,  93.5, -19,  76, -50,  23, -47],
    ];
    {
      const sYs = shortsLeg.map(r => r[0]);
      const sCols = shortsLeg.map(r => r.slice(1));
      const legYs = [];
      for (let gy = 610; gy <= 667.5; gy += 0.36) legYs.push(gy);
      const sRows = pchipEval(sYs, sCols, legYs.map(y => clamp(y, sYs[0], sYs[sYs.length - 1])));
      for (let yi = 0; yi < legYs.length; yi++) {
        const gy = legYs[yi];
        const row = sRows[yi];
        const ctrl = [];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let k = 0; k < 7; k++) {
          const rx = row[2 * k], rz = row[2 * k + 1];
          ctrl.push([rx, rz]);
          if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
          if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
        }
        const cx = 0.5 * (minX + maxX), cz = 0.5 * (minZ + maxZ);
        const fineN = 84;
        const fine = [];
        const arc = new Float64Array(fineN + 1);
        for (let m = 0; m <= fineN; m++) {
          const [px, pz] = catmullClosedPoint(ctrl, m / fineN);
          fine.push([px, pz]);
          if (m > 0) arc[m] = arc[m - 1] + Math.hypot(px - fine[m - 1][0], pz - fine[m - 1][1]);
        }
        const total = arc[fineN];
        const count = Math.max(24, Math.ceil(total / 0.36));
        for (let c = 0; c < count; c++) {
          const target = (c / count) * total;
          let seg = 0;
          while (seg < fineN - 1 && target > arc[seg + 1]) seg++;
          const span = Math.max(0.0001, arc[seg + 1] - arc[seg]);
          const f = (target - arc[seg]) / span;
          const px = fine[seg][0] * (1 - f) + fine[seg + 1][0] * f;
          const pz = fine[seg][1] * (1 - f) + fine[seg + 1][1] * f;
          const dx = px - cx, dz = pz - cz;
          const len = Math.hypot(dx, dz) || 1;
          const nx = dx / len, nz = dz / len;
          const outerT = ease((px - 62) / 31);
          const hemLim = pz >= 0 ? (665.5 - 21.0 * outerT) : (660.0 - 14.0 * outerT);
          if (gy > hemLim) continue;
          const u = c / count;
          const innerFade = ease((px - 10) / 14);
          const drape = 0.80 * Math.cos(u * Math.PI * 10) * innerFade;
          const outR = (px < 10 ? 1.2 : 2.6) + drape;
          const xAbsOut = Math.max(0, px + nx * outR);
          const zOut = pz + nz * outR;
          const isHem = gy >= hemLim - 1.4;
          for (const sign of [1, -1]) {
            const xOut = sign * xAbsOut;
            shortsPts.push([xOut, gy, zOut]);
            shortsRgbs.push(evalShortsPx(xOut, xAbsOut, gy, zOut, sign * nx, nz, isHem, drape * 0.6));
            if (gy >= hemLim - 18.0) {
              const cuffIn = isHem ? 1.1 : 2.1;
              shortsPts.push([xOut - sign * nx * cuffIn, gy, zOut - nz * cuffIn]);
              shortsRgbs.push([11, 11, 13]);
            }
          }
        }
      }
    }
    // Closed 3D crotch gusset + anterior & posterior midline fly bridges (clean 2-layer surface shell, zero skin gap)
    for (let x = -24.0; x <= 24.0; x += 0.65) {
      for (let z = -64; z <= 70; z += 0.65) {
        const ax = Math.abs(x) / 24.0;
        const zNorm = clamp((z + 6) / 62, -1, 1);
        const yGusset = 651.5 - 11.0 * Math.pow(ax, 1.35) - 9.0 * zNorm * zNorm;
        shortsPts.push([x, yGusset, z]);
        shortsRgbs.push([15, 15, 18]);
      }
    }
    for (let gy = 540; gy <= 650; gy += 0.70) {
      const tG = (gy - 540) / 110;
      const zAnt = lerp(70.5, 63.5, tG);
      const zPost = lerp(-62.5, -58.0, tG);
      for (let x = -18; x <= 18; x += 0.70) {
        for (const zOff of [0.0, 1.4]) {
          shortsPts.push([x, gy, zAnt + zOff]);
          shortsRgbs.push(evalShortsPx(x, Math.abs(x), gy, zAnt + zOff, 0, 1, false, 0));
          shortsPts.push([x, gy, zPost - zOff]);
          shortsRgbs.push(evalShortsPx(x, Math.abs(x), gy, zPost - zOff, 0, -1, false, 0));
        }
      }
    }
    batches.push({ name: 'Roupa · Shorts', pts: shortsPts, rgbs: shortsRgbs, size: 1.05, pitch: 0.78 });
  }

  // Deposit into sparse 3D spatial grid (balanced ~10 MB target matching all other Experiments assets for fast Cloud Run delivery & 60fps)
  const groups = [];
  const allRecs = [];
  let cursor = 0;

  for (const batch of batches) {
    const isFace = batch.name === 'Rosto';
    const isSmallDetail = batch.name === 'Orelhas' || batch.name.includes('mãos') || batch.name.includes('pés');
    const basePitch = batch.pitch ?? (batch.size < 0.5 ? 0.34 : 0.50);
    const pitch = isFace
      ? Math.max(basePitch, 0.44)
      : isSmallDetail
        ? Math.max(basePitch * 1.45, 0.56)
        : Math.max(basePitch * 2.05, 0.86);
    const splatSize = isFace
      ? Math.max(batch.size, 0.62)
      : isSmallDetail
        ? Math.max(batch.size * 1.38, 0.82)
        : Math.max(batch.size * 1.48, 1.24);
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
        Math.max(1, Math.min(255, Math.round(splatSize * 100))),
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

  const binBuf = Buffer.from(buf);
  const groupsText = JSON.stringify(groups);
  fs.mkdirSync(path.dirname(OUT_BIN), { recursive: true });
  fs.writeFileSync(OUT_BIN, binBuf);
  fs.writeFileSync(OUT_GROUPS, groupsText);
  console.log(
    `PBR Deposit OK: { count: ${allRecs.length}, groupCount: ${groups.length} } -> ${OUT_BIN} (${binBuf.length} bytes)`
  );
}

runHumanPbrDeposit();
