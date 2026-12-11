import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const W = 1376;
const H = 768;

const BODY_IMG = 'src/assets/images/sora_datasheet_3views_1797003051879.jpg';
const HEAD_IMG = 'src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg';

const OUT_DIR = 'public/assets/aistudio';
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('[1/6] Lendo pixels RGB das 2 folhas 3-vistas da Sora (1376x768 cada)...');
const bodyRgb = execSync(`/usr/bin/convert ${BODY_IMG} -depth 8 rgb:-`, {
  maxBuffer: 24 * 1024 * 1024,
});
const headRgb = execSync(`/usr/bin/convert ${HEAD_IMG} -depth 8 rgb:-`, {
  maxBuffer: 24 * 1024 * 1024,
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgbToHsv(r, g, b) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rf) h = (gf - bf) / d + (gf < bf ? 6 : 0);
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 60;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function sampleInferno(t) {
  const v = clamp(t, 0, 1);
  const stops = [
    [12, 9, 32],
    [76, 16, 112],
    [158, 42, 102],
    [222, 82, 58],
    [251, 156, 18],
    [252, 250, 166],
  ];
  const f = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const u = f - i;
  return [
    Math.round(stops[i][0] + (stops[i + 1][0] - stops[i][0]) * u),
    Math.round(stops[i][1] + (stops[i + 1][1] - stops[i][1]) * u),
    Math.round(stops[i][2] + (stops[i + 1][2] - stops[i][2]) * u),
  ];
}

function writeRgbPng(outPath, w, h, rgbBuf) {
  execSync(`/usr/bin/convert -size ${w}x${h} -depth 8 rgb:- ${outPath}`, {
    input: rgbBuf,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function sampleCornerBg(buf, w) {
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let y = 4; y < 22; y++) {
    for (let x = 4; x < 22; x++) {
      const i = (y * w + x) * 3;
      r += buf[i];
      g += buf[i + 1];
      b += buf[i + 2];
      n++;
    }
  }
  return [r / n, g / n, b / n];
}

const bodyBg = sampleCornerBg(bodyRgb, W);
const headBg = sampleCornerBg(headRgb, W);

// Flood-fill background mask inside a panel crop [x0..x1, y0..y1]
function extractPanelCrop(srcBuf, x0, x1, y0, y1, bgRgb, bgThresh = 27) {
  const pw = x1 - x0 + 1;
  const ph = y1 - y0 + 1;
  const rgb = new Uint8Array(pw * ph * 3);
  const lum = new Float32Array(pw * ph);
  const isBg = new Uint8Array(pw * ph);

  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const si = ((y0 + y) * W + (x0 + x)) * 3;
      const di = (y * pw + x) * 3;
      const r = srcBuf[si];
      const g = srcBuf[si + 1];
      const b = srcBuf[si + 2];
      rgb[di] = r;
      rgb[di + 1] = g;
      rgb[di + 2] = b;
      lum[y * pw + x] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  // Border-seeded flood fill + small interior background gaps (between fingers & legs & arm-torso gaps!)
  const candBg = new Uint8Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) {
    const r = rgb[i * 3];
    const g = rgb[i * 3 + 1];
    const b = rgb[i * 3 + 2];
    const d = Math.abs(r - bgRgb[0]) + Math.abs(g - bgRgb[1]) + Math.abs(b - bgRgb[2]);
    const [, s] = rgbToHsv(r, g, b);
    if (d < bgThresh && s < 0.08) candBg[i] = 1;
  }

  const q = new Int32Array(pw * ph);
  let qh = 0,
    qt = 0;
  const seed = (x, y) => {
    const idx = y * pw + x;
    if (!isBg[idx] && candBg[idx]) {
      isBg[idx] = 1;
      q[qt++] = idx;
    }
  };
  for (let x = 0; x < pw; x++) {
    seed(x, 0);
    seed(x, ph - 1);
  }
  for (let y = 0; y < ph; y++) {
    seed(0, y);
    seed(pw - 1, y);
  }
  while (qh < qt) {
    const cur = q[qh++];
    const cx = cur % pw;
    const cy = (cur - cx) / pw;
    if (cx > 0) seed(cx - 1, cy);
    if (cx + 1 < pw) seed(cx + 1, cy);
    if (cy > 0) seed(cx, cy - 1);
    if (cy + 1 < ph) seed(cx, cy + 1);
  }

  const fg = new Uint8Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) fg[i] = isBg[i] ? 0 : 1;

  return { pw, ph, x0, y0, rgb, lum, fg };
}

// Keep largest 4-connected foreground component
function keepLargestComponent(fg, w, h) {
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let bestComp = [];
  for (let i = 0; i < w * h; i++) {
    if (!fg[i] || seen[i]) continue;
    let qh = 0,
      qt = 0;
    seen[i] = 1;
    q[qt++] = i;
    const comp = [];
    while (qh < qt) {
      const cur = q[qh++];
      comp.push(cur);
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const nbrs = [];
      if (cx > 0) nbrs.push(cur - 1);
      if (cx + 1 < w) nbrs.push(cur + 1);
      if (cy > 0) nbrs.push(cur - w);
      if (cy + 1 < h) nbrs.push(cur + w);
      for (const ni of nbrs) {
        if (fg[ni] && !seen[ni]) {
          seen[ni] = 1;
          q[qt++] = ni;
        }
      }
    }
    if (comp.length > bestComp.length) bestComp = comp;
  }
  const out = new Uint8Array(w * h);
  for (const idx of bestComp) out[idx] = 1;
  return out;
}

// Fill internal holes inside a binary mask so outer boundary tracing is 1-component simply connected
function fillInteriorHoles(mask, w, h) {
  const extBg = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let qh = 0,
    qt = 0;
  const seed = (x, y) => {
    const idx = y * w + x;
    if (!extBg[idx] && !mask[idx]) {
      extBg[idx] = 1;
      q[qt++] = idx;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }
  while (qh < qt) {
    const cur = q[qh++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    if (cx > 0) seed(cx - 1, cy);
    if (cx + 1 < w) seed(cx + 1, cy);
    if (cy > 0) seed(cx, cy - 1);
    if (cy + 1 < h) seed(cx, cy + 1);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = extBg[i] ? 0 : 1;
  return out;
}

function morphCloseOpen(mask, w, h, closeR = 1, openR = 0) {
  const dilate = (src, r) => {
    const dst = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let hit = 0;
        for (let dy = -r; dy <= r && !hit; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            if (nx >= 0 && nx < w && src[ny * w + nx]) {
              hit = 1;
              break;
            }
          }
        }
        dst[y * w + x] = hit;
      }
    }
    return dst;
  };
  const erode = (src, r) => {
    const dst = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let ok = 1;
        for (let dy = -r; dy <= r && ok; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) {
            ok = 0;
            break;
          }
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w || !src[ny * w + nx]) {
              ok = 0;
              break;
            }
          }
        }
        dst[y * w + x] = ok;
      }
    }
    return dst;
  };
  let cur = mask;
  if (closeR > 0) cur = erode(dilate(cur, closeR), closeR);
  if (openR > 0) cur = dilate(erode(cur, openR), openR);
  return cur;
}

// Trace exact outer boundary of a 1-component hole-free mask using directed pixel-crack edges!
// Guaranteed simple Jordan polygon (zero self-intersections!).
function traceCrackBoundary(mask, w, h) {
  const adj = new Map();
  const key = (x, y) => `${x},${y}`;
  const addEdge = (x0, y0, x1, y1) => {
    const k = key(x0, y0);
    let list = adj.get(k);
    if (!list) {
      list = [];
      adj.set(k, list);
    }
    list.push([x1, y1]);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      // Top edge (x,y) -> (x+1,y) if pixel above is 0
      if (y === 0 || !mask[(y - 1) * w + x]) addEdge(x, y, x + 1, y);
      // Right edge (x+1,y) -> (x+1,y+1)
      if (x + 1 === w || !mask[y * w + (x + 1)]) addEdge(x + 1, y, x + 1, y + 1);
      // Bottom edge (x+1,y+1) -> (x,y+1)
      if (y + 1 === h || !mask[(y + 1) * w + x]) addEdge(x + 1, y + 1, x, y + 1);
      // Left edge (x,y+1) -> (x,y)
      if (x === 0 || !mask[y * w + (x - 1)]) addEdge(x, y + 1, x, y);
    }
  }

  let bestLoop = [];
  const used = new Set();

  for (const [startK, outs] of adj.entries()) {
    for (let oi = 0; oi < outs.length; oi++) {
      const eKey0 = `${startK}->${outs[oi][0]},${outs[oi][1]}`;
      if (used.has(eKey0)) continue;

      const [sx, sy] = startK.split(',').map(Number);
      const loop = [[sx, sy]];
      used.add(eKey0);
      let cx = outs[oi][0];
      let cy = outs[oi][1];
      let px = sx;
      let py = sy;

      let guard = 0;
      while ((cx !== sx || cy !== sy) && guard++ < w * h * 4) {
        loop.push([cx, cy]);
        const ck = key(cx, cy);
        const nexts = adj.get(ck) || [];
        // Right-hand turn rule at pinch vertices keeps outer loop strictly simple!
        const dxIn = cx - px;
        const dyIn = cy - py;
        let chosen = null;
        let bestRank = 99;
        for (const [nx, ny] of nexts) {
          const ek = `${ck}->${nx},${ny}`;
          if (used.has(ek)) continue;
          const dxOut = nx - cx;
          const dyOut = ny - cy;
          // Turn priority: right turn, straight, left turn
          const cross = dxIn * dyOut - dyIn * dxOut;
          const dot = dxIn * dxOut + dyIn * dyOut;
          const rank = cross < 0 ? 0 : dot > 0 ? 1 : 2;
          if (rank < bestRank) {
            bestRank = rank;
            chosen = [nx, ny, ek];
          }
        }
        if (!chosen) break;
        used.add(chosen[2]);
        px = cx;
        py = cy;
        cx = chosen[0];
        cy = chosen[1];
      }
      if (loop.length > bestLoop.length) bestLoop = loop;
    }
  }
  return bestLoop;
}

// Curvature-aware polygon simplification + gentle Taubin smoothing that NEVER blurs finger/hair tips
function simplifyAndSmoothLoop(loop, epsRegular, epsDetail, isDetailFn, smoothPasses = 2) {
  if (loop.length < 12) return loop;

  // 1. Gentle Taubin/Laplacian pass on pixel staircase first
  let pts = loop.map(([x, y]) => [x, y]);
  for (let pass = 0; pass < smoothPasses; pass++) {
    const n = pts.length;
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const detail = isDetailFn ? isDetailFn(p1[0], p1[1]) : false;
      const w1 = detail ? 0.72 : 0.5;
      const w0 = (1 - w1) * 0.5;
      next[i] = [p0[0] * w0 + p1[0] * w1 + p2[0] * w0, p0[1] * w0 + p1[1] * w1 + p2[1] * w0];
    }
    pts = next;
  }

  // 2. Iterative arc-length / chord-deviation decimation respecting local eps
  const out = [];
  let last = pts[0];
  out.push(last);
  let accLen = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const pNext = pts[(i + 1) % pts.length];
    const detail = isDetailFn ? isDetailFn(p[0], p[1]) : false;
    const minStep = detail ? epsDetail : epsRegular;
    const segLen = Math.hypot(p[0] - last[0], p[1] - last[1]);
    accLen += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);

    // Check turning angle so sharp corners/tips are always preserved
    const v1x = p[0] - last[0];
    const v1y = p[1] - last[1];
    const v2x = pNext[0] - p[0];
    const v2y = pNext[1] - p[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const cosA = (v1x * v2x + v1y * v2y) / (l1 * l2);

    if (segLen >= minStep || (segLen >= minStep * 0.42 && cosA < 0.86) || accLen >= minStep * 1.45) {
      out.push(p);
      last = p;
      accLen = 0;
    }
  }
  return out;
}

// Separable Gaussian blur + Difference-of-Gaussians (DoG) + Chamfer EDT
function gaussianBlur(src, w, h, radius) {
  const sigma = Math.max(0.6, radius * 0.55);
  const k = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k.push(v);
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;

  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) {
        const nx = clamp(x + i, 0, w - 1);
        acc += src[y * w + nx] * k[i + radius];
      }
      tmp[y * w + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) {
        const ny = clamp(y + i, 0, h - 1);
        acc += tmp[ny * w + x] * k[i + radius];
      }
      dst[y * w + x] = acc;
    }
  }
  return dst;
}

function computeDogAndDepth(panel) {
  const { pw, ph, lum, fg } = panel;
  const g1 = gaussianBlur(lum, pw, ph, 1);
  const g3 = gaussianBlur(lum, pw, ph, 4);
  const dog = new Float32Array(pw * ph); // 0..1 ink strength where dark line exists

  for (let i = 0; i < pw * ph; i++) {
    if (!fg[i]) continue;
    // Dark ink lines have g3 > g1
    const diff = Math.max(0, g3[i] - g1[i]);
    const darkBoost = lum[i] < 95 ? (95 - lum[i]) * 0.35 : 0;
    dog[i] = clamp((diff * 2.4 + darkBoost) / 68, 0, 1);
  }

  // Chamfer EDT inside foreground
  const edt = new Float32Array(pw * ph);
  const INF = 1e5;
  for (let i = 0; i < pw * ph; i++) edt[i] = fg[i] ? INF : 0;
  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      const i = y * pw + x;
      if (!fg[i]) continue;
      edt[i] = Math.min(
        edt[i],
        edt[i - 1] + 1,
        edt[i - pw] + 1,
        edt[i - pw - 1] + 1.414,
        edt[i - pw + 1] + 1.414,
      );
    }
  }
  let maxEdt = 1;
  for (let y = ph - 2; y >= 1; y--) {
    for (let x = pw - 2; x >= 1; x--) {
      const i = y * pw + x;
      if (!fg[i]) continue;
      const d = Math.min(
        edt[i],
        edt[i + 1] + 1,
        edt[i + pw] + 1,
        edt[i + pw + 1] + 1.414,
        edt[i + pw - 1] + 1.414,
      );
      edt[i] = d;
      if (d > maxEdt) maxEdt = d;
    }
  }

  // Combined Depth Relief (0..1): smooth EDT dome + bright highlight lift - DoG crease groove
  const depth = new Float32Array(pw * ph);
  for (let i = 0; i < pw * ph; i++) {
    if (!fg[i]) continue;
    const u = clamp(edt[i] / (maxEdt * 0.72), 0, 1);
    const dome = Math.sqrt(u * (2 - u));
    const shadeLift = clamp((g3[i] - 110) / 145, -0.18, 0.22);
    const crease = dog[i] * 0.16;
    depth[i] = clamp(dome * 0.82 + shadeLift * 0.18 - crease, 0.02, 1);
  }
  return { dog, edt, maxEdt, depth };
}

// Dilate foreground RGB outward into background by `iters` pixels so boundary vertices sample clean edge color, NEVER white paper!
function buildDilatedSprayGrid(rgb, mask, srcW, srcH, rx0, ry0, rx1, ry1, outW, outH, dilateIters = 7) {
  const cw = rx1 - rx0 + 1;
  const ch = ry1 - ry0 + 1;
  let curRgb = new Uint8Array(cw * ch * 3);
  let curValid = new Uint8Array(cw * ch);

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const sx = clamp(rx0 + x, 0, srcW - 1);
      const sy = clamp(ry0 + y, 0, srcH - 1);
      const si = sy * srcW + sx;
      const di = y * cw + x;
      if (mask[si]) {
        curValid[di] = 1;
        curRgb[di * 3] = rgb[si * 3];
        curRgb[di * 3 + 1] = rgb[si * 3 + 1];
        curRgb[di * 3 + 2] = rgb[si * 3 + 2];
      }
    }
  }

  for (let it = 0; it < dilateIters; it++) {
    const nextRgb = new Uint8Array(curRgb);
    const nextValid = new Uint8Array(curValid);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = y * cw + x;
        if (curValid[i]) continue;
        let sr = 0,
          sg = 0,
          sb = 0,
          cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= ch) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= cw) continue;
            const ni = ny * cw + nx;
            if (curValid[ni]) {
              sr += curRgb[ni * 3];
              sg += curRgb[ni * 3 + 1];
              sb += curRgb[ni * 3 + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          nextValid[i] = 1;
          nextRgb[i * 3] = Math.round(sr / cnt);
          nextRgb[i * 3 + 1] = Math.round(sg / cnt);
          nextRgb[i * 3 + 2] = Math.round(sb / cnt);
        }
      }
    }
    curRgb = nextRgb;
    curValid = nextValid;
  }

  // Fallback fill any remaining empty pixel with median valid color
  let mr = 120,
    mg = 110,
    mb = 130;
  for (let i = 0; i < cw * ch; i++) {
    if (curValid[i]) {
      mr = curRgb[i * 3];
      mg = curRgb[i * 3 + 1];
      mb = curRgb[i * 3 + 2];
      break;
    }
  }

  const outBytes = new Uint8Array(outW * outH * 3);
  for (let oy = 0; oy < outH; oy++) {
    const fy = (oy / Math.max(1, outH - 1)) * (ch - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(ch - 1, y0 + 1);
    const ty = fy - y0;
    for (let ox = 0; ox < outW; ox++) {
      const fx = (ox / Math.max(1, outW - 1)) * (cw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(cw - 1, x0 + 1);
      const tx = fx - x0;

      const sample = (px, py) => {
        const k = py * cw + px;
        if (!curValid[k]) return [mr, mg, mb];
        return [curRgb[k * 3], curRgb[k * 3 + 1], curRgb[k * 3 + 2]];
      };
      const c00 = sample(x0, y0);
      const c10 = sample(x1, y0);
      const c01 = sample(x0, y1);
      const c11 = sample(x1, y1);
      const oi = (oy * outW + ox) * 3;
      for (let c = 0; c < 3; c++) {
        const r0 = c00[c] + (c10[c] - c00[c]) * tx;
        const r1 = c01[c] + (c11[c] - c01[c]) * tx;
        outBytes[oi + c] = clamp(Math.round(r0 + (r1 - r0) * ty), 0, 255);
      }
    }
  }
  return Buffer.from(outBytes).toString('base64');
}

function buildByteFieldGrid(field01, srcW, srcH, rx0, ry0, rx1, ry1, outW, outH) {
  const cw = rx1 - rx0 + 1;
  const ch = ry1 - ry0 + 1;
  const outBytes = new Uint8Array(outW * outH);
  for (let oy = 0; oy < outH; oy++) {
    const sy = clamp(Math.round(ry0 + (oy / Math.max(1, outH - 1)) * (ch - 1)), 0, srcH - 1);
    for (let ox = 0; ox < outW; ox++) {
      const sx = clamp(Math.round(rx0 + (ox / Math.max(1, outW - 1)) * (cw - 1)), 0, srcW - 1);
      outBytes[oy * outW + ox] = clamp(Math.round(field01[sy * srcW + sx] * 255), 0, 255);
    }
  }
  return Buffer.from(outBytes).toString('base64');
}

// ============================================================================
// 2. EXTRACT ALL 6 PANELS FROM THE TWO SORA SHEETS
// ============================================================================
console.log('[2/6] Recortando os 6 painéis ortográficos (3 Corpo + 3 Cabeça HD)...');
const bFront = extractPanelCrop(bodyRgb, 78, 454, 30, 760, bodyBg, 27);
const bSide = extractPanelCrop(bodyRgb, 616, 748, 30, 760, bodyBg, 27);
const bDress = extractPanelCrop(bodyRgb, 922, 1298, 30, 760, bodyBg, 27);

const hFront = extractPanelCrop(headRgb, 22, 492, 102, 658, headBg, 28);
const hSide = extractPanelCrop(headRgb, 484, 908, 102, 658, headBg, 28);
const hBack = extractPanelCrop(headRgb, 910, 1358, 102, 658, headBg, 28);

const bFrontDog = computeDogAndDepth(bFront);
const bDressDog = computeDogAndDepth(bDress);
const hFrontDog = computeDogAndDepth(hFront);
const hBackDog = computeDogAndDepth(hBack);

// Coordinate system: Standing height = 1720 mm from floor py=754 to bald crown py=43 (711 px)
const BODY_FLOOR_PY = 754.0;
const BODY_CROWN_PY = 43.0;
const BODY_HEIGHT_PX = BODY_FLOOR_PY - BODY_CROWN_PY; // 711 px
const HEIGHT_MM = 1720.0;
const MM_PER_BODY_PX = HEIGHT_MM / BODY_HEIGHT_PX; // 2.419128 mm/px
const BALD_CX_PX = 266.0;
const DRESSED_CX_PX = 1109.5;
const DRESSED_FLOOR_PY = 751.0; // Panel 3 sits 3px higher on sheet than Panel 1

function baldPxToMm(sheetX, sheetY) {
  return [
    Number(((sheetX - BALD_CX_PX) * MM_PER_BODY_PX).toFixed(2)),
    Number(((BODY_FLOOR_PY - sheetY) * MM_PER_BODY_PX).toFixed(2)),
  ];
}

function dressedPxToMm(sheetX, sheetY) {
  return [
    Number(((sheetX - DRESSED_CX_PX) * MM_PER_BODY_PX).toFixed(2)),
    Number(((DRESSED_FLOOR_PY - sheetY) * MM_PER_BODY_PX).toFixed(2)),
  ];
}

// Head Sheet HD -> Body MM registration:
// In Body Bald Front: eyes at Y = (754 - 114.23) * 2.419128 = 1547.68 mm, IPD = 40.13 * 2.419128 = 97.08 mm
// In Head Sheet H1 Front: cx = 256.5, eyeY = 388.6, IPD = 137.30 px -> mmPerHeadPx = 97.08 / 137.30 = 0.707065 mm/px!
const HEAD_FRONT_CX_PX = 256.5;
const HEAD_SIDE_CX_PX = 695.5;
const HEAD_BACK_CX_PX = 1133.5;
const HEAD_EYE_PY = 388.6;
const BODY_EYE_Y_MM = (BODY_FLOOR_PY - 114.23) * MM_PER_BODY_PX; // 1547.68 mm
const MM_PER_HEAD_PX = (40.13 * MM_PER_BODY_PX) / 137.3; // 0.707065 mm/px

function headPxToMm(sheetX, sheetY, panelCx = HEAD_FRONT_CX_PX) {
  return [
    Number(((sheetX - panelCx) * MM_PER_HEAD_PX).toFixed(2)),
    Number((BODY_EYE_Y_MM + (HEAD_EYE_PY - sheetY) * MM_PER_HEAD_PX).toFixed(2)),
  ];
}

// ============================================================================
// 3. TRACE EXACT SILHOUETTE POLYGONS (BODY + TANK TOP + SHORTS + HD HAIR)
// ============================================================================
console.log('[3/6] Extraindo silhuetas DoG/HSV (Corpo 10 dedos, Regata Azul, Shorts Jeans e Cabelo Bob HD)...');

// 3.1 Body Silhouette from Bald Front Panel B1 (excluding head above neck Y=1358mm so True 3D Head overlaps cleanly inside neck!)
const bodyMaskRaw = new Uint8Array(bFront.pw * bFront.ph);
for (let y = 0; y < bFront.ph; y++) {
  const sheetY = bFront.y0 + y;
  const yMm = (BODY_FLOOR_PY - sheetY) * MM_PER_BODY_PX;
  // Cap smoothly at mid-neck Y = 1396 mm (neck merges cleanly inside True 3D Head collar at Y = 1355..1405 mm!)
  if (yMm > 1396) continue;
  for (let x = 0; x < bFront.pw; x++) {
    if (bFront.fg[y * bFront.pw + x]) bodyMaskRaw[y * bFront.pw + x] = 1;
  }
}
const bodyMaskClean = fillInteriorHoles(keepLargestComponent(bodyMaskRaw, bFront.pw, bFront.ph), bFront.pw, bFront.ph);
const bodyCrack = traceCrackBoundary(bodyMaskClean, bFront.pw, bFront.ph);
const bodySimplified = simplifyAndSmoothLoop(
  bodyCrack,
  6.2,
  1.65,
  (lx, ly) => {
    const sx = bFront.x0 + lx;
    const sy = bFront.y0 + ly;
    const isHand = Math.abs(sx - BALD_CX_PX) > 118 && sy > 350 && sy < 438;
    const isFoot = sy > 716;
    return isHand || isFoot;
  },
  2,
);
const bodyPolyMm = bodySimplified.map(([lx, ly]) => baldPxToMm(bFront.x0 + lx, bFront.y0 + ly));

// 3.2 Royal Blue Cropped Tank Top Mask & Polygon from Dressed Panel B3
const topMaskRaw = new Uint8Array(bDress.pw * bDress.ph);
const shortsMaskRaw = new Uint8Array(bDress.pw * bDress.ph);

for (let y = 0; y < bDress.ph; y++) {
  const sheetY = bDress.y0 + y;
  for (let x = 0; x < bDress.pw; x++) {
    const i = y * bDress.pw + x;
    if (!bDress.fg[i]) continue;
    const r = bDress.rgb[i * 3];
    const g = bDress.rgb[i * 3 + 1];
    const b = bDress.rgb[i * 3 + 2];
    const [h, s, v] = rgbToHsv(r, g, b);

    // Royal blue cropped tank top: sheetY in 174..295, blue hue 200..246, or dark outline adjacent to blue
    if (sheetY >= 174 && sheetY <= 295) {
      const isBlue = h >= 198 && h <= 248 && s >= 0.32 && b > r + 18;
      const isDarkSeam = v < 0.34 && b >= r - 4 && Math.abs(bDress.x0 + x - DRESSED_CX_PX) < 56 && sheetY >= 180 && sheetY <= 293;
      if (isBlue || isDarkSeam) topMaskRaw[i] = 1;
    }

    // Dark navy denim shorts: sheetY in 322..412 (require denim saturation s >= 0.22 or interior dark seam so outer thigh outline whiskers are excluded)
    if (sheetY >= 322 && sheetY <= 412 && Math.abs(bDress.x0 + x - DRESSED_CX_PX) < 72) {
      const isSkin = r > 170 && r > b + 18 && h < 42;
      const isDenim = !isSkin && (s >= 0.22 || (v < 0.30 && sheetY <= 407));
      if (isDenim) shortsMaskRaw[i] = 1;
    }
  }
}

const topMaskClean = fillInteriorHoles(
  keepLargestComponent(morphCloseOpen(topMaskRaw, bDress.pw, bDress.ph, 2, 1), bDress.pw, bDress.ph),
  bDress.pw,
  bDress.ph,
);
const topCrack = traceCrackBoundary(topMaskClean, bDress.pw, bDress.ph);
const topPolyMm = simplifyAndSmoothLoop(topCrack, 3.8, 2.0, () => false, 2).map(([lx, ly]) =>
  dressedPxToMm(bDress.x0 + lx, bDress.y0 + ly),
);

const shortsMaskClean = fillInteriorHoles(
  keepLargestComponent(morphCloseOpen(shortsMaskRaw, bDress.pw, bDress.ph, 2, 2), bDress.pw, bDress.ph),
  bDress.pw,
  bDress.ph,
);
const shortsCrack = traceCrackBoundary(shortsMaskClean, bDress.pw, bDress.ph);
const shortsPolyMm = simplifyAndSmoothLoop(shortsCrack, 3.6, 2.0, (_lx, ly) => bDress.y0 + ly > 392, 2).map(
  ([lx, ly]) => dressedPxToMm(bDress.x0 + lx, bDress.y0 + ly),
);

// 3.3 High-Res Back 180° Bob Hair Polygon from HD Head Panel H3 (excluding exposed neck skin at bottom!)
const hBackHairRaw = new Uint8Array(hBack.pw * hBack.ph);
for (let y = 0; y < hBack.ph; y++) {
  for (let x = 0; x < hBack.pw; x++) {
    const i = y * hBack.pw + x;
    if (!hBack.fg[i]) continue;
    const r = hBack.rgb[i * 3];
    const g = hBack.rgb[i * 3 + 1];
    const b = hBack.rgb[i * 3 + 2];
    const [h, , v] = rgbToHsv(r, g, b);
    // Exclude peach neck skin (r > 195 && r > b + 22 && h < 38)
    const isNeckSkin = r > 188 && r > b + 20 && h < 42 && v > 0.55;
    if (!isNeckSkin) hBackHairRaw[i] = 1;
  }
}
const hBackHairClean = fillInteriorHoles(
  keepLargestComponent(morphCloseOpen(hBackHairRaw, hBack.pw, hBack.ph, 2, 0), hBack.pw, hBack.ph),
  hBack.pw,
  hBack.ph,
);
const hBackCrack = traceCrackBoundary(hBackHairClean, hBack.pw, hBack.ph);
const hairBackPolyMm = simplifyAndSmoothLoop(
  hBackCrack,
  12.0,
  4.8,
  (_lx, ly) => hBack.y0 + ly > 475, // preserve all jagged feathery nape tips!
  2,
).map(([lx, ly]) => headPxToMm(hBack.x0 + lx, hBack.y0 + ly, HEAD_BACK_CX_PX));

// 3.4 High-Res Front 0° Hair Mask (for dilated front hair spray grid)
const hFrontHairMask = new Uint8Array(hFront.pw * hFront.ph);
for (let y = 0; y < hFront.ph; y++) {
  for (let x = 0; x < hFront.pw; x++) {
    const i = y * hFront.pw + x;
    if (!hFront.fg[i]) continue;
    const r = hFront.rgb[i * 3];
    const b = hFront.rgb[i * 3 + 2];
    const [h, , v] = rgbToHsv(r, hFront.rgb[i * 3 + 1], b);
    const isSkinOrEye = (r > 182 && r > b + 16 && h < 48) || (h >= 25 && h <= 55 && r > b + 35 && v > 0.4);
    if (!isSkinOrEye) hFrontHairMask[i] = 1;
  }
}

// ============================================================================
// 4. EXTRACT 144-BAND REAL 90° SIDE Z-PROFILES (BODY PANEL B2 + HD HEAD PANEL H2)
// ============================================================================
console.log('[4/6] Medindo perfil ortográfico lateral 90° real em Z (Corpo + Cabeça HD)...');
// In Panel B2 (facing LEFT): smaller X = FRONT (+Z), larger X = BACK (-Z).
// Measure spinal reference axis X at ankle/hip/ear line (ankle center ~ sheetX = 699.5)
const SIDE_AXIS_SHEET_X = 696.0;
const NUM_Z_BANDS = 144;
const sideZBands = []; // [yMm, zFrontMm, zBackMm]

for (let k = 0; k < NUM_Z_BANDS; k++) {
  const yMm = (k / (NUM_Z_BANDS - 1)) * HEIGHT_MM;
  const sheetY = Math.round(BODY_FLOOR_PY - yMm / MM_PER_BODY_PX);
  let minX = 9999;
  let maxX = -9999;
  for (let dy = -2; dy <= 2; dy++) {
    const ly = clamp(sheetY + dy - bSide.y0, 0, bSide.ph - 1);
    for (let lx = 0; lx < bSide.pw; lx++) {
      if (bSide.fg[ly * bSide.pw + lx]) {
        const sx = bSide.x0 + lx;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
      }
    }
  }
  let zFront = 42;
  let zBack = -42;
  if (minX <= maxX) {
    zFront = (SIDE_AXIS_SHEET_X - minX) * MM_PER_BODY_PX;
    zBack = (SIDE_AXIS_SHEET_X - maxX) * MM_PER_BODY_PX;
  }
  sideZBands.push([
    Number(yMm.toFixed(1)),
    Number(zFront.toFixed(2)),
    Number(zBack.toFixed(2)),
  ]);
}

// Also measure HD Head Side 90° hair Z envelope (Panel H2, facing LEFT)
// Align Panel H2 nose tip to Body Side nose tip (yMm ~ 1532 mm)
const headSideHairZ = []; // [yMm, hairFrontZMm, hairBackZMm]
const H2_AXIS_SHEET_X = 692.0;
for (let k = 0; k <= 48; k++) {
  const yMm = 1350 + (k / 48) * (1745 - 1350);
  const sheetY = Math.round(HEAD_EYE_PY - (yMm - BODY_EYE_Y_MM) / MM_PER_HEAD_PX);
  let minX = 9999;
  let maxX = -9999;
  for (let dy = -2; dy <= 2; dy++) {
    const ly = sheetY + dy - hSide.y0;
    if (ly < 0 || ly >= hSide.ph) continue;
    for (let lx = 0; lx < hSide.pw; lx++) {
      if (hSide.fg[ly * hSide.pw + lx]) {
        const sx = hSide.x0 + lx;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
      }
    }
  }
  if (minX <= maxX) {
    headSideHairZ.push([
      Number(yMm.toFixed(1)),
      Number(((H2_AXIS_SHEET_X - minX) * MM_PER_HEAD_PX).toFixed(2)),
      Number(((H2_AXIS_SHEET_X - maxX) * MM_PER_HEAD_PX).toFixed(2)),
    ]);
  }
}

// ============================================================================
// 5. TRACE REAL DoG INK POLYLINES (TANK TOP, SHORTS, ANATOMY & HD BOB HAIR)
// ============================================================================
console.log('[5/6] Vetorizando traços reais DoG (dobras da regata, costuras/bolsos do shorts, fios do cabelo HD)...');

function traceDogChains(panel, dogField, minDog, minChainLen, stepSimplify, toMmFn, regionFilter) {
  const { pw, ph, fg } = panel;
  const ridge = new Uint8Array(pw * ph);
  // Simple local maxima ridge thinning (horizontal or vertical peak)
  for (let y = 2; y < ph - 2; y++) {
    for (let x = 2; x < pw - 2; x++) {
      if (regionFilter && !regionFilter(x, y)) continue;
      const i = y * pw + x;
      if (!fg[i]) continue;
      const v = dogField[i];
      if (v < minDog) continue;
      const isPeakX = v >= dogField[i - 1] && v > dogField[i + 1];
      const isPeakY = v >= dogField[i - pw] && v > dogField[i + pw];
      if (isPeakX || isPeakY) ridge[i] = 1;
    }
  }

  const visited = new Uint8Array(pw * ph);
  const chains = [];
  const dirs = [
    [0, 1],
    [1, 1],
    [-1, 1],
    [1, 0],
    [-1, 0],
    [1, -1],
    [-1, -1],
    [0, -1],
  ];

  for (let y = 2; y < ph - 2; y++) {
    for (let x = 2; x < pw - 2; x++) {
      const startIdx = y * pw + x;
      if (!ridge[startIdx] || visited[startIdx]) continue;
      const pts = [[x, y]];
      visited[startIdx] = 1;
      let cx = x;
      let cy = y;
      while (pts.length < 220) {
        let found = null;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          const ni = ny * pw + nx;
          if (ridge[ni] && !visited[ni]) {
            found = [nx, ny, ni];
            break;
          }
        }
        if (!found) break;
        visited[found[2]] = 1;
        cx = found[0];
        cy = found[1];
        pts.push([cx, cy]);
      }
      if (pts.length >= minChainLen) {
        const simp = [];
        for (let i = 0; i < pts.length; i += stepSimplify) {
          simp.push(toMmFn(pts[i][0], pts[i][1]));
        }
        const lastP = toMmFn(pts[pts.length - 1][0], pts[pts.length - 1][1]);
        const prevP = simp[simp.length - 1];
        if (Math.hypot(lastP[0] - prevP[0], lastP[1] - prevP[1]) > 1.2) {
          simp.push(lastP);
        }
        if (simp.length >= 3) chains.push(simp);
      }
    }
  }
  return chains;
}

const dogStrokesFrontOutfit = traceDogChains(
  bDress,
  bDressDog.dog,
  0.34,
  9,
  3,
  (lx, ly) => dressedPxToMm(bDress.x0 + lx, bDress.y0 + ly),
  (lx, ly) => {
    const sy = bDress.y0 + ly;
    return sy >= 172 && sy <= 748; // torso, tank top, midriff/navel, shorts, knees, hands, toes
  },
).slice(0, 140);

const dogStrokesHairFront = traceDogChains(
  hFront,
  hFrontDog.dog,
  0.38,
  16,
  6,
  (lx, ly) => headPxToMm(hFront.x0 + lx, hFront.y0 + ly, HEAD_FRONT_CX_PX),
  (lx, ly) => hFrontHairMask[ly * hFront.pw + lx] === 1 && hFront.y0 + ly < 585,
).slice(0, 85);

const dogStrokesHairBack = traceDogChains(
  hBack,
  hBackDog.dog,
  0.36,
  16,
  6,
  (lx, ly) => headPxToMm(hBack.x0 + lx, hBack.y0 + ly, HEAD_BACK_CX_PX),
  (lx, ly) => hBackHairClean[ly * hBack.pw + lx] === 1,
).slice(0, 85);

// ============================================================================
// 6. WRITE VISUAL INSPECTION PNGS + TYPESCRIPT DATA MODULE
// ============================================================================
console.log('[6/6] Gerando mapas PNG de inspeção (6 Vistas, DoG Lápis, Depth 3D, Zonas HSV) e soraPintura3DExtractedData.ts...');

// 6.1 Save DoG, Depth, and HSV Zones maps for Dressed Sora (377 x 731)
{
  const pw = bDress.pw;
  const ph = bDress.ph;
  const dogImg = new Uint8Array(pw * ph * 3);
  const depthImg = new Uint8Array(pw * ph * 3);
  const zonesImg = new Uint8Array(pw * ph * 3);

  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const i = y * pw + x;
      const i3 = i * 3;
      if (!bDress.fg[i]) {
        dogImg[i3] = 248;
        dogImg[i3 + 1] = 246;
        dogImg[i3 + 2] = 240;
        depthImg[i3] = 14;
        depthImg[i3 + 1] = 18;
        depthImg[i3 + 2] = 28;
        zonesImg[i3] = 244;
        zonesImg[i3 + 1] = 242;
        zonesImg[i3 + 2] = 236;
        continue;
      }
      const ink = Math.round((1 - clamp(bDressDog.dog[i] * 1.45, 0, 1)) * 250);
      dogImg[i3] = ink;
      dogImg[i3 + 1] = Math.max(0, ink - 6);
      dogImg[i3 + 2] = Math.max(0, ink - 2);

      const inf = sampleInferno(bDressDog.depth[i]);
      depthImg[i3] = inf[0];
      depthImg[i3 + 1] = inf[1];
      depthImg[i3 + 2] = inf[2];

      const sy = bDress.y0 + y;
      if (topMaskClean[i]) {
        zonesImg[i3] = 46;
        zonesImg[i3 + 1] = 98;
        zonesImg[i3 + 2] = 212;
      } else if (shortsMaskClean[i]) {
        zonesImg[i3] = 34;
        zonesImg[i3 + 1] = 56;
        zonesImg[i3 + 2] = 88;
      } else if (sy < 186 && bDress.rgb[i3 + 2] >= bDress.rgb[i3] - 10) {
        zonesImg[i3] = 112;
        zonesImg[i3 + 1] = 96;
        zonesImg[i3 + 2] = 182;
      } else {
        zonesImg[i3] = 244;
        zonesImg[i3 + 1] = 196;
        zonesImg[i3 + 2] = 172;
      }
    }
  }

  writeRgbPng(path.join(OUT_DIR, 'sora_p3d_dog_pencil.png'), pw, ph, dogImg);
  writeRgbPng(path.join(OUT_DIR, 'sora_p3d_depth_map.png'), pw, ph, depthImg);
  writeRgbPng(path.join(OUT_DIR, 'sora_p3d_hsv_zones.png'), pw, ph, zonesImg);

  // Clean cropped panels for Papel Vegetal (Tracing Overlay)
  const makeCleanPanelPng = (panel, outName) => {
    const buf = new Uint8Array(panel.pw * panel.ph * 3);
    for (let i = 0; i < panel.pw * panel.ph; i++) {
      if (panel.fg[i]) {
        buf[i * 3] = panel.rgb[i * 3];
        buf[i * 3 + 1] = panel.rgb[i * 3 + 1];
        buf[i * 3 + 2] = panel.rgb[i * 3 + 2];
      } else {
        buf[i * 3] = 244;
        buf[i * 3 + 1] = 242;
        buf[i * 3 + 2] = 237;
      }
    }
    writeRgbPng(path.join(OUT_DIR, outName), panel.pw, panel.ph, buf);
  };
  makeCleanPanelPng(bDress, 'sora_p3d_crop_body_dressed.png');
  makeCleanPanelPng(bFront, 'sora_p3d_crop_body_bald.png');
  makeCleanPanelPng(bSide, 'sora_p3d_crop_body_side.png');
  makeCleanPanelPng(hFront, 'sora_p3d_crop_head_front.png');
  makeCleanPanelPng(hSide, 'sora_p3d_crop_head_side.png');
  makeCleanPanelPng(hBack, 'sora_p3d_crop_head_back.png');
}

// 6.2 Build Base64 Spray Color & Depth Relief Grids (with mm world bounding boxes!)
function makeSprayRecord(panel, mask, sx0, sy0, sx1, sy1, outW, outH, toMmFn) {
  const rx0 = sx0 - panel.x0;
  const ry0 = sy0 - panel.y0;
  const rx1 = sx1 - panel.x0;
  const ry1 = sy1 - panel.y0;
  const [minX, maxY] = toMmFn(sx0, sy0);
  const [maxX, minY] = toMmFn(sx1, sy1);
  return {
    w: outW,
    h: outH,
    minX,
    maxX,
    minY,
    maxY,
    rgbBase64: buildDilatedSprayGrid(panel.rgb, mask, panel.pw, panel.ph, rx0, ry0, rx1, ry1, outW, outH, 8),
  };
}

function makeDepthRecord(panel, field01, sx0, sy0, sx1, sy1, outW, outH, toMmFn) {
  const rx0 = sx0 - panel.x0;
  const ry0 = sy0 - panel.y0;
  const rx1 = sx1 - panel.x0;
  const ry1 = sy1 - panel.y0;
  const [minX, maxY] = toMmFn(sx0, sy0);
  const [maxX, minY] = toMmFn(sx1, sy1);
  return {
    w: outW,
    h: outH,
    minX,
    maxX,
    minY,
    maxY,
    u8Base64: buildByteFieldGrid(field01, panel.pw, panel.ph, rx0, ry0, rx1, ry1, outW, outH),
  };
}

const sprayGrids = {
  bodySkinFront: makeSprayRecord(bFront, bFront.fg, 86, 40, 446, 755, 128, 256, baldPxToMm),
  tankTopFront: makeSprayRecord(bDress, topMaskClean, 1052, 172, 1167, 296, 84, 96, dressedPxToMm),
  shortsFront: makeSprayRecord(bDress, shortsMaskClean, 1038, 320, 1181, 415, 96, 76, dressedPxToMm),
  hairFrontHD: makeSprayRecord(
    hFront,
    hFrontHairMask,
    28,
    112,
    485,
    606,
    144,
    160,
    (sx, sy) => headPxToMm(sx, sy, HEAD_FRONT_CX_PX),
  ),
  hairBackHD: makeSprayRecord(
    hBack,
    hBackHairClean,
    915,
    118,
    1352,
    614,
    144,
    160,
    (sx, sy) => headPxToMm(sx, sy, HEAD_BACK_CX_PX),
  ),
};

const depthGrids = {
  bodyDressedDepth: makeDepthRecord(bDress, bDressDog.depth, 930, 36, 1288, 752, 96, 192, dressedPxToMm),
  bodyDressedDog: makeDepthRecord(bDress, bDressDog.dog, 930, 36, 1288, 752, 96, 192, dressedPxToMm),
  headFrontDepthHD: makeDepthRecord(
    hFront,
    hFrontDog.depth,
    28,
    112,
    485,
    610,
    104,
    116,
    (sx, sy) => headPxToMm(sx, sy, HEAD_FRONT_CX_PX),
  ),
  headBackDepthHD: makeDepthRecord(
    hBack,
    hBackDog.depth,
    915,
    118,
    1352,
    614,
    104,
    116,
    (sx, sy) => headPxToMm(sx, sy, HEAD_BACK_CX_PX),
  ),
};

const tsOut = `// AUTO-GENERATED BY scripts/extractSoraPintura3D.mjs FROM BOTH SORA 3-VIEW SHEETS
// Sheet 1: src/assets/images/sora_datasheet_3views_1797003051879.jpg (3 Body Views: Bald 0°, Bald 90°, Dressed 0°)
// Sheet 2: src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg (3 HD Head/Hair Views: Front 0°, Side 90°, Back 180°)

export interface SoraP3DSprayGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rgbBase64: string;
}

export interface SoraP3DByteGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  u8Base64: string;
}

export const SORA_P3D_ASSET_URLS = {
  dogPencil: '/assets/aistudio/sora_p3d_dog_pencil.png',
  depthMap: '/assets/aistudio/sora_p3d_depth_map.png',
  hsvZones: '/assets/aistudio/sora_p3d_hsv_zones.png',
  cropBodyDressed: '/assets/aistudio/sora_p3d_crop_body_dressed.png',
  cropBodyBald: '/assets/aistudio/sora_p3d_crop_body_bald.png',
  cropBodySide: '/assets/aistudio/sora_p3d_crop_body_side.png',
  cropHeadFront: '/assets/aistudio/sora_p3d_crop_head_front.png',
  cropHeadSide: '/assets/aistudio/sora_p3d_crop_head_side.png',
  cropHeadBack: '/assets/aistudio/sora_p3d_crop_head_back.png',
} as const;

export const SORA_P3D_METRICS_MM = {
  heightMm: ${HEIGHT_MM},
  mmPerBodyPx: ${Number(MM_PER_BODY_PX.toFixed(6))},
  mmPerHeadPx: ${Number(MM_PER_HEAD_PX.toFixed(6))},
  eyeYMm: ${Number(BODY_EYE_Y_MM.toFixed(2))},
  eyeOffXMm: ${Number(((137.3 * 0.5) * MM_PER_HEAD_PX).toFixed(2))},
  chinYMm: ${Number((BODY_EYE_Y_MM + (HEAD_EYE_PY - 536.0) * MM_PER_HEAD_PX).toFixed(2))},
  crownYMm: ${HEIGHT_MM},
} as const;

export const SORA_P3D_BODY_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(bodyPolyMm)};

export const SORA_P3D_TANK_TOP_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(topPolyMm)};

export const SORA_P3D_SHORTS_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(shortsPolyMm)};

export const SORA_P3D_HAIR_BACK_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(hairBackPolyMm)};

export const SORA_P3D_SIDE_Z_BANDS_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(sideZBands)};

export const SORA_P3D_HEAD_SIDE_HAIR_Z_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(headSideHairZ)};

export const SORA_P3D_DOG_STROKES_OUTFIT_MM: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = ${JSON.stringify(dogStrokesFrontOutfit)};

export const SORA_P3D_DOG_STROKES_HAIR_FRONT_MM: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = ${JSON.stringify(dogStrokesHairFront)};

export const SORA_P3D_DOG_STROKES_HAIR_BACK_MM: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = ${JSON.stringify(dogStrokesHairBack)};

export const SORA_P3D_SPRAY_GRIDS: Record<'bodySkinFront' | 'tankTopFront' | 'shortsFront' | 'hairFrontHD' | 'hairBackHD', SoraP3DSprayGrid> = ${JSON.stringify(sprayGrids, null, 2)};

export const SORA_P3D_DEPTH_GRIDS: Record<'bodyDressedDepth' | 'bodyDressedDog' | 'headFrontDepthHD' | 'headBackDepthHD', SoraP3DByteGrid> = ${JSON.stringify(depthGrids, null, 2)};
`;

fs.writeFileSync('src/engine/soraPintura3DExtractedData.ts', tsOut, 'utf8');
console.log('[OK] Extração concluída:', {
  bodyPolyVertices: bodyPolyMm.length,
  topPolyVertices: topPolyMm.length,
  shortsPolyVertices: shortsPolyMm.length,
  hairBackPolyVertices: hairBackPolyMm.length,
  sideZBands: sideZBands.length,
  dogOutfitChains: dogStrokesFrontOutfit.length,
  dogHairFrontChains: dogStrokesHairFront.length,
  dogHairBackChains: dogStrokesHairBack.length,
  tsSizeKB: Math.round(Buffer.byteLength(tsOut) / 1024),
});
