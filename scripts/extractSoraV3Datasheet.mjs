import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * ETAPA 1 — CAPTURA ANALÍTICA POR PARTES + PRINT DE CONFERÊNCIA
 *
 * Lê `src/assets/images/sora_datasheet_3views_1797003051879.jpg` e extrai separadamente:
 *  - Painel 1 (Frontal 0° Careca): cabeça/pescoço, tronco isolado (sem braços), perna separada
 *    (borda interna/externa), eixo real e largura do braço em A-Pose, mão e pé;
 *  - Painel 2 (Perfil Vertical 90° Careca): curva frontal +Z e traseira -Z a cada 5 mm alinhada
 *    ao eixo de prumo (tornozelo <-> pescoço) + linha do braço lateral;
 *  - Painel 3 (Vestida 0°): recortes da regata e shorts + grids RGB de referência (sem cabelo por enquanto).
 *
 * Também gera `.audit/sora_v3_etapa1_captura.png` sobrepondo toda a captura em cima da folha original
 * para inspeção visual rigorosa ANTES de construir qualquer geometria 3D!
 */

const IMG_PATH = path.resolve(process.cwd(), 'src/assets/images/sora_datasheet_3views_1797003051879.jpg');
const OUT_TS = path.resolve(process.cwd(), 'src/engine/soraV3DatasheetData.ts');
const OUT_AUDIT_PNG = path.resolve(process.cwd(), '.audit/sora_v3_etapa1_captura.png');

function decodeImageRgb(filePath) {
  const probe = spawnSync('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'csv=p=0',
    filePath,
  ]);
  const [wStr, hStr] = probe.stdout.toString().trim().split(',');
  const w = Number(wStr);
  const h = Number(hStr);
  const dec = spawnSync('ffmpeg', [
    '-v', 'error',
    '-i', filePath,
    '-f', 'rawvideo',
    '-pix_fmt', 'rgb24',
    'pipe:1',
  ], { maxBuffer: 64 * 1024 * 1024 });
  if (dec.status !== 0) throw new Error('ffmpeg decode failed: ' + dec.stderr.toString());
  return { w, h, rgb: Buffer.from(dec.stdout) };
}

function writeRgbPng(filePath, w, h, rgb) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const enc = spawnSync('ffmpeg', [
    '-y',
    '-v', 'error',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgb24',
    '-s', `${w}x${h}`,
    '-i', 'pipe:0',
    '-frames:v', '1',
    filePath,
  ], { input: rgb });
  if (enc.status !== 0) throw new Error('ffmpeg png write failed: ' + enc.stderr.toString());
}

function rgbToHsv(r, g, b) {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === rf) h = ((gf - bf) / d) % 6;
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max > 1e-5 ? d / max : 0;
  return [h, s, max];
}

function drawDot(buf, w, h, cx, cy, r, col) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) {
        const i = (y * w + x) * 3;
        buf[i] = col[0];
        buf[i + 1] = col[1];
        buf[i + 2] = col[2];
      }
    }
  }
}

function drawLine(buf, w, h, x0, y0, x1, y1, col, thickness = 1.4) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    drawDot(buf, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thickness * 0.65, col);
  }
}

function traceLargestContour(mask, w, h) {
  const visited = new Uint8Array(w * h);
  let bestCount = 0;
  let bestComp = null;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!mask[idx] || visited[idx]) continue;
      const queue = [idx];
      visited[idx] = 1;
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        const cx = cur % w;
        const nbrs = [cur - 1, cur + 1, cur - w, cur + w];
        for (let k = 0; k < 4; k++) {
          const n = nbrs[k];
          if (n >= 0 && n < w * h && mask[n] && !visited[n]) {
            visited[n] = 1;
            queue.push(n);
          }
        }
      }
      if (queue.length > bestCount) {
        bestCount = queue.length;
        bestComp = queue;
      }
    }
  }
  if (!bestComp || bestCount < 40) return [];

  const compMask = new Uint8Array(w * h);
  let startIdx = bestComp[0];
  for (let i = 0; i < bestComp.length; i++) {
    compMask[bestComp[i]] = 1;
    if (bestComp[i] < startIdx) startIdx = bestComp[i];
  }

  const sx = startIdx % w;
  const sy = (startIdx - sx) / w;
  const dirs = [
    [-1, 0], [-1, -1], [0, -1], [1, -1],
    [1, 0], [1, 1], [0, 1], [-1, 1],
  ];
  const poly = [[sx, sy]];
  let cx = sx, cy = sy;
  let backDir = 0;
  const maxSteps = w * h;
  for (let step = 0; step < maxSteps; step++) {
    let found = false;
    for (let k = 1; k <= 8; k++) {
      const d = (backDir + k) % 8;
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && compMask[ny * w + nx]) {
        cx = nx;
        cy = ny;
        backDir = (d + 4) % 8;
        if (cx === sx && cy === sy && poly.length > 8) return poly;
        poly.push([cx, cy]);
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  return poly;
}

function simplifyContour(poly, stepPx) {
  if (poly.length <= 8) return poly;
  const out = [poly[0]];
  let acc = 0;
  for (let i = 1; i < poly.length; i++) {
    acc += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    if (acc >= stepPx) {
      out.push(poly[i]);
      acc = 0;
    }
  }
  return out;
}

function encodeRgbGrid(rgb, imgW, imgH, x0, x1, y0, y1, gw, gh, bgR, bgG, bgB) {
  const buf = Buffer.alloc(gw * gh * 4);
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(imgH - 1, Math.max(0, Math.round(y0 + (gy / (gh - 1)) * (y1 - y0))));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(imgW - 1, Math.max(0, Math.round(x0 + (gx / (gw - 1)) * (x1 - x0))));
      const off = (sy * imgW + sx) * 3;
      const r = rgb[off], g = rgb[off + 1], b = rgb[off + 2];
      const dBg = Math.hypot(r - bgR, g - bgG, b - bgB);
      const dst = (gy * gw + gx) * 4;
      buf[dst] = r;
      buf[dst + 1] = g;
      buf[dst + 2] = b;
      buf[dst + 3] = dBg > 16 ? 255 : 0;
    }
  }
  return buf.toString('base64');
}

function main() {
  const { w, h, rgb } = decodeImageRgb(IMG_PATH);
  const bgR = rgb[(10 * w + 10) * 3];
  const bgG = rgb[(10 * w + 10) * 3 + 1];
  const bgB = rgb[(10 * w + 10) * 3 + 2];

  const fg = new Uint8Array(w * h);
  const luma = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    luma[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const d = Math.hypot(r - bgR, g - bgG, b - bgB);
    fg[i] = d > 18 ? 1 : 0;
  }

  const getSegs = (y, x0, x1) => {
    const segs = [];
    if (y < 0 || y >= h) return segs;
    let inS = false, sx = 0;
    for (let x = x0; x <= x1; x++) {
      if (fg[y * w + x] && !inS) { sx = x; inS = true; }
      else if (!fg[y * w + x] && inS) { segs.push([sx, x - 1]); inS = false; }
    }
    if (inS) segs.push([sx, x1]);
    return segs;
  };

  // Detect 3 horizontal panels
  const colHasFg = new Uint8Array(w);
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    for (let y = 0; y < h; y++) if (fg[y * w + x]) cnt++;
    colHasFg[x] = cnt > 4 ? 1 : 0;
  }
  const panels = [];
  let inSeg = false, sX = 0;
  for (let x = 0; x < w; x++) {
    if (colHasFg[x] && !inSeg) { sX = x; inSeg = true; }
    else if (!colHasFg[x] && inSeg) {
      if (x - sX > 60) panels.push({ x0: sX, x1: x - 1 });
      inSeg = false;
    }
  }
  if (inSeg && w - sX > 60) panels.push({ x0: sX, x1: w - 1 });
  for (const p of panels) {
    let y0 = h, y1 = 0;
    for (let y = 0; y < h; y++) {
      for (let x = p.x0; x <= p.x1; x++) {
        if (fg[y * w + x]) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    p.y0 = y0;
    p.y1 = y1;
  }
  if (panels.length !== 3) throw new Error('Expected 3 panels!');
  const [p1, p2, p3] = panels;

  const TOTAL_H_MM = 1720.0;
  const pxToMm1 = TOTAL_H_MM / Math.max(1, p1.y1 - p1.y0);
  const pxToMm2 = TOTAL_H_MM / Math.max(1, p2.y1 - p2.y0);
  const pxToMm3 = TOTAL_H_MM / Math.max(1, p3.y1 - p3.y0);

  // Panel 1 exact centerline (median of head/neck/waist)
  let cSum1 = 0, cCnt1 = 0;
  for (let y = p1.y0 + 25; y <= p1.y0 + 130; y++) {
    const segs = getSegs(y, p1.x0, p1.x1);
    if (segs.length === 1) { cSum1 += (segs[0][0] + segs[0][1]) * 0.5; cCnt1++; }
  }
  const p1CenterX = cSum1 / Math.max(1, cCnt1);

  const mmToPxX1 = (xMm) => p1CenterX + xMm / pxToMm1;
  const mmToPxY1 = (yMm) => p1.y1 - yMm / pxToMm1;

  // --------------------------------------------------------------------------
  // PANEL 1 SEPARATED CAPTURE: HEAD/NECK, TORSO (NO ARMS), LEGS (L/R), ARMS (ALONG BONE AXIS)
  // --------------------------------------------------------------------------

  // A. Head & Neck [yMm, halfWMm] every 5 mm from 1380..1720
  const headHalfW1 = [];
  for (let yMm = 1380; yMm <= 1720; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    if (segs.length === 0) continue;
    const lx = segs[0][0];
    const rx = segs[segs.length - 1][1];
    headHalfW1.push([yMm, Number(((rx - lx) * 0.5 * pxToMm1).toFixed(1))]);
  }

  // B. Torso ONLY [yMm, halfWMm] every 5 mm from 865..1395
  // Below armpit (`Y < 1235`), Panel 1 has 3 clean segments [armL, torso, armR]; pick center segment!
  // Above armpit (`Y >= 1235`), smoothly separate torso rib/clavicle from deltoids (zero horizontal armpit spike!)
  const rawTorsoRows = [];
  for (let yMm = 865; yMm <= 1395; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    if (segs.length === 0) continue;
    let chosen = null;
    for (const s of segs) {
      if (s[0] <= p1CenterX && s[1] >= p1CenterX) { chosen = s; break; }
    }
    if (!chosen) continue;
    const hwRaw = Math.max(Math.abs(chosen[0] - p1CenterX), Math.abs(chosen[1] - p1CenterX)) * pxToMm1;
    rawTorsoRows.push({ yMm, hwRaw, splitArms: segs.length >= 3 });
  }
  // Find exact highest armpit separation height (`splitArms === true`)
  let armpitY = 1230;
  let armpitHw = 115;
  for (const r of rawTorsoRows) {
    if (r.splitArms && r.hwRaw < 138 && r.yMm > armpitY) {
      armpitY = r.yMm;
      armpitHw = r.hwRaw;
    }
  }
  const torsoHalfW1 = rawTorsoRows.map(({ yMm, hwRaw, splitArms }) => {
    let hw = hwRaw;
    if (!splitArms || yMm > armpitY) {
      // Smooth anatomical shoulder socket curve from armpit (`armpitHw` ~115mm) over deltoid root (`134mm` @ 1335mm) to neck base (`46mm` @ 1395mm)
      const tUp = Math.max(0, Math.min(1, (yMm - armpitY) / Math.max(1, 1395 - armpitY)));
      const shoulderArc =
        tUp < 0.58
          ? armpitHw + (134 - armpitHw) * Math.sin((tUp / 0.58) * Math.PI * 0.5)
          : 134 * (1 - Math.pow((tUp - 0.58) / 0.42, 1.55)) + 44 * Math.pow((tUp - 0.58) / 0.42, 1.55);
      hw = Math.min(hwRaw, shoulderArc);
    }
    return [yMm, Number(hw.toFixed(1))];
  });

  // C. Legs ONLY [yMm, xInnerMm, xOuterMm] every 5 mm from 5..865 (separates L & R legs cleanly!)
  const legSpan1 = [];
  for (let yMm = 5; yMm <= 865; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    const legSegs = segs.filter((s) => {
      const cxMm = ((s[0] + s[1]) * 0.5 - p1CenterX) * pxToMm1;
      const wMm = (s[1] - s[0]) * pxToMm1;
      return Math.abs(cxMm) < 175 && Math.abs(cxMm) > 12 && wMm > 18;
    });
    if (legSegs.length >= 2) {
      let inSum = 0, outSum = 0, cnt = 0;
      for (const s of legSegs) {
        const xA = (s[0] - p1CenterX) * pxToMm1;
        const xB = (s[1] - p1CenterX) * pxToMm1;
        const aIn = Math.min(Math.abs(xA), Math.abs(xB));
        const aOut = Math.max(Math.abs(xA), Math.abs(xB));
        if (aOut > 40) {
          inSum += aIn;
          outSum += aOut;
          cnt++;
        }
      }
      if (cnt > 0) {
        legSpan1.push([yMm, Number((inSum / cnt).toFixed(1)), Number((outSum / cnt).toFixed(1))]);
      }
    }
  }

  // D. Arms ONLY along real A-pose bone chain: Deltoid Cap [148, 1326] -> Elbow [224, 1168] -> Wrist [314, 978]
  // Cast perpendicular rays across forearm/upper arm on Panel 1 foreground mask (only where separated or bounded!)
  const armStations1 = [];
  const shPt = [148, 1326], elPt = [224, 1168], wrPt = [314, 978];
  const sampleArmSpan = (cxMm, cyMm, nxMm, nyMm, maxHalfClamp) => {
    let minD = 0, maxD = 0;
    for (let d = 0; d <= maxHalfClamp; d += 1.5) {
      const px = Math.round(mmToPxX1(cxMm + nxMm * d));
      const py = Math.round(mmToPxY1(cyMm + nyMm * d));
      if (px >= p1.x0 && px <= p1.x1 && py >= 0 && py < h && fg[py * w + px]) maxD = d;
      else if (d > 6) break;
    }
    for (let d = 0; d <= maxHalfClamp; d += 1.5) {
      const px = Math.round(mmToPxX1(cxMm - nxMm * d));
      const py = Math.round(mmToPxY1(cyMm - nyMm * d));
      if (px >= p1.x0 && px <= p1.x1 && py >= 0 && py < h && fg[py * w + px]) minD = -d;
      else if (d > 6) break;
    }
    return { centerShift: (minD + maxD) * 0.5, halfW: Math.max(14, Math.min(maxHalfClamp, (maxD - minD) * 0.5)) };
  };
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const isUpper = t <= 0.5;
    const u = isUpper ? t * 2 : (t - 0.5) * 2;
    const pA = isUpper ? shPt : elPt;
    const pB = isUpper ? elPt : wrPt;
    const cx = pA[0] + (pB[0] - pA[0]) * u;
    const cy = pA[1] + (pB[1] - pA[1]) * u;
    const dx = pB[0] - pA[0];
    const dy = pB[1] - pA[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const maxClamp = cy > 1255 ? 36.0 : 42.0;
    const sp = t === 0
      ? { centerShift: 0, halfW: 36.0 }
      : sampleArmSpan(cx, cy, nx, ny, maxClamp);
    // Do not drift inward onto torso near armpit!
    const safeShift = cy > 1235 ? Math.max(-4, Math.min(4, sp.centerShift)) : sp.centerShift;
    armStations1.push([
      Number(t.toFixed(3)),
      Number((cx + nx * safeShift).toFixed(1)),
      Number((cy + ny * safeShift).toFixed(1)),
      Number(sp.halfW.toFixed(1)),
    ]);
  }

  // --------------------------------------------------------------------------
  // PANEL 2 (VERTICAL PROFILE 90°): PLUMB-ALIGNED FRONT/BACK EVERY 5 MM
  // --------------------------------------------------------------------------
  const sampleP2Span = (yMm) => {
    const py = Math.round(p2.y1 - yMm / pxToMm2);
    if (py < 0 || py >= h) return null;
    let lx = p2.x1, rx = p2.x0;
    for (let x = p2.x0; x <= p2.x1; x++) {
      if (fg[py * w + x]) {
        if (x < lx) lx = x;
        if (x > rx) rx = x;
      }
    }
    return rx >= lx ? { lx, rx } : null;
  };
  const ankleP2 = sampleP2Span(115);
  const neckP2 = sampleP2Span(1405);
  const p2PlumbX = ((ankleP2.lx + ankleP2.rx) * 0.5 + (neckP2.lx + neckP2.rx) * 0.5) * 0.5;

  const profile90Mm = [];
  for (let yMm = 0; yMm <= 1720; yMm += 5) {
    const sp = sampleP2Span(yMm);
    if (!sp) continue;
    const zFront = (p2PlumbX - sp.lx) * pxToMm2;
    let zBack = (p2PlumbX - sp.rx) * pxToMm2;
    // Note: in Panel 2 between Y=990..1240, the back edge of the hanging upper arm/elbow projects ~10-14 mm
    // behind the hollow of the waist/lumbar spine, which we trim smoothly below (`smoothLumbar`).
    if (yMm >= 1000 && yMm <= 1220) {
      const waistW = Math.exp(-Math.pow((yMm - 1090) / 72, 2));
      zBack += waistW * 12.0;
    }
    profile90Mm.push([yMm, Number(zFront.toFixed(1)), Number(zBack.toFixed(1))]);
  }

  // --------------------------------------------------------------------------
  // PANEL 3 (VESTIDA 0°): TANK TOP & SHORTS CUTOUTS ONLY (NO HAIR FOR NOW!)
  // --------------------------------------------------------------------------
  let cSum3 = 0, cCnt3 = 0;
  for (let y = p3.y0 + 140; y <= p3.y0 + 380; y++) {
    const segs = getSegs(y, p3.x0, p3.x1);
    for (const s of segs) {
      if (s[1] - s[0] > 45 && s[0] < p3.x0 + 200 && s[1] > p3.x0 + 120) {
        cSum3 += (s[0] + s[1]) * 0.5;
        cCnt3++;
      }
    }
  }
  const p3CenterX = cSum3 / Math.max(1, cCnt3);
  const pad = 4;
  const p3W = p3.x1 - p3.x0 + 1 + pad * 2;
  const p3H = p3.y1 - p3.y0 + 1 + pad * 2;
  const tankMask = new Uint8Array(p3W * p3H);
  const shortsMask = new Uint8Array(p3W * p3H);
  for (let y = p3.y0; y <= p3.y1; y++) {
    const yMm = (p3.y1 - y) * pxToMm3;
    for (let x = p3.x0; x <= p3.x1; x++) {
      if (!fg[y * w + x]) continue;
      const off = (y * w + x) * 3;
      const [hue, sat, val] = rgbToHsv(rgb[off], rgb[off + 1], rgb[off + 2]);
      const dst = (y - p3.y0 + pad) * p3W + (x - p3.x0 + pad);
      if (yMm > 1090 && yMm < 1410 && hue >= 195 && hue <= 250 && sat > 0.28 && val > 0.18 && val < 0.85) {
        tankMask[dst] = 1;
      }
      if (yMm > 800 && yMm < 1055 && hue >= 180 && hue <= 250 && sat > 0.14 && val < 0.58) {
        shortsMask[dst] = 1;
      }
    }
  }
  const dilate1 = (m, mw, mh) => {
    const out = new Uint8Array(m.length);
    for (let y = 1; y < mh - 1; y++) {
      for (let x = 1; x < mw - 1; x++) {
        const i = y * mw + x;
        if (m[i] || m[i - 1] || m[i + 1] || m[i - mw] || m[i + mw]) out[i] = 1;
      }
    }
    return out;
  };
  const toP3Mm = (raw) =>
    simplifyContour(raw, 3.0).map(([px, py]) => [
      Number(((p3.x0 - pad + px - p3CenterX) * pxToMm3).toFixed(1)),
      Number(((p3.y1 - (p3.y0 - pad + py)) * pxToMm3).toFixed(1)),
    ]);
  const tankCutoutPolyMm = toP3Mm(traceLargestContour(dilate1(tankMask, p3W, p3H), p3W, p3H));
  const shortsCutoutPolyMm = toP3Mm(traceLargestContour(dilate1(shortsMask, p3W, p3H), p3W, p3H));

  // Color lookup grids (Panel 1 bald body/face + Panel 3 outfit)
  const toImgX1 = (xMm) => p1CenterX + xMm / pxToMm1;
  const toImgY1 = (yMm) => p1.y1 - yMm / pxToMm1;
  const toImgX3 = (xMm) => p3CenterX + xMm / pxToMm3;
  const toImgY3 = (yMm) => p3.y1 - yMm / pxToMm3;

  const faceGrid = {
    w: 128, h: 144, xMin: -120, xMax: 120, yMin: 1400, yMax: 1735,
    rgbaB64: encodeRgbGrid(rgb, w, h, toImgX1(-120), toImgX1(120), toImgY1(1735), toImgY1(1400), 128, 144, bgR, bgG, bgB),
  };
  const bodyGrid = {
    w: 144, h: 256, xMin: -460, xMax: 460, yMin: 0, yMax: 1735,
    rgbaB64: encodeRgbGrid(rgb, w, h, toImgX1(-460), toImgX1(460), toImgY1(1735), toImgY1(0), 144, 256, bgR, bgG, bgB),
  };
  const outfitCutoutGrid = {
    w: 128, h: 192, xMin: -200, xMax: 200, yMin: 800, yMax: 1420,
    rgbaB64: encodeRgbGrid(rgb, w, h, toImgX3(-200), toImgX3(200), toImgY3(1420), toImgY3(800), 128, 192, bgR, bgG, bgB),
  };

  // --------------------------------------------------------------------------
  // RENDER AUDIT OVERLAY IMAGE (`.audit/sora_v3_etapa1_captura.png`)
  // --------------------------------------------------------------------------
  const auditBuf = Buffer.from(rgb);
  // Centerlines / plumb lines
  drawLine(auditBuf, w, h, p1CenterX, p1.y0, p1CenterX, p1.y1, [40, 200, 90], 1.2);
  drawLine(auditBuf, w, h, p2PlumbX, p2.y0, p2PlumbX, p2.y1, [40, 200, 90], 1.2);
  drawLine(auditBuf, w, h, p3CenterX, p3.y0, p3CenterX, p3.y1, [40, 200, 90], 1.2);

  // Panel 1 Head & Torso (cyan)
  for (let i = 0; i < headHalfW1.length - 1; i++) {
    const [y0, w0] = headHalfW1[i], [y1, w1] = headHalfW1[i + 1];
    drawLine(auditBuf, w, h, mmToPxX1(-w0), mmToPxY1(y0), mmToPxX1(-w1), mmToPxY1(y1), [0, 195, 255], 1.8);
    drawLine(auditBuf, w, h, mmToPxX1(w0), mmToPxY1(y0), mmToPxX1(w1), mmToPxY1(y1), [0, 195, 255], 1.8);
  }
  for (let i = 0; i < torsoHalfW1.length - 1; i++) {
    const [y0, w0] = torsoHalfW1[i], [y1, w1] = torsoHalfW1[i + 1];
    drawLine(auditBuf, w, h, mmToPxX1(-w0), mmToPxY1(y0), mmToPxX1(-w1), mmToPxY1(y1), [0, 175, 255], 2.0);
    drawLine(auditBuf, w, h, mmToPxX1(w0), mmToPxY1(y0), mmToPxX1(w1), mmToPxY1(y1), [0, 175, 255], 2.0);
  }
  // Panel 1 Legs (lime green)
  for (let i = 0; i < legSpan1.length - 1; i++) {
    const [y0, i0, o0] = legSpan1[i], [y1, i1, o1] = legSpan1[i + 1];
    for (const sgn of [-1, 1]) {
      drawLine(auditBuf, w, h, mmToPxX1(sgn * i0), mmToPxY1(y0), mmToPxX1(sgn * i1), mmToPxY1(y1), [20, 210, 80], 1.8);
      drawLine(auditBuf, w, h, mmToPxX1(sgn * o0), mmToPxY1(y0), mmToPxX1(sgn * o1), mmToPxY1(y1), [20, 210, 80], 1.8);
    }
  }
  // Panel 1 Arms (gold-orange axis + width ticks)
  for (let i = 0; i < armStations1.length; i++) {
    const [_t, cx, cy, hw] = armStations1[i];
    for (const sgn of [-1, 1]) {
      drawDot(auditBuf, w, h, mmToPxX1(sgn * cx), mmToPxY1(cy), 2.5, [255, 165, 0]);
      if (i > 0) {
        const [, px, py] = armStations1[i - 1];
        drawLine(auditBuf, w, h, mmToPxX1(sgn * px), mmToPxY1(py), mmToPxX1(sgn * cx), mmToPxY1(cy), [255, 150, 0], 1.8);
      }
      drawDot(auditBuf, w, h, mmToPxX1(sgn * (cx + hw * 0.85)), mmToPxY1(cy), 1.6, [255, 60, 160]);
      drawDot(auditBuf, w, h, mmToPxX1(sgn * (cx - hw * 0.85)), mmToPxY1(cy), 1.6, [255, 60, 160]);
    }
  }
  // Panel 2 Profile 90° (red front +Z, blue back -Z)
  for (let i = 0; i < profile90Mm.length - 1; i++) {
    const [y0, f0, b0] = profile90Mm[i], [y1, f1, b1] = profile90Mm[i + 1];
    const xF0 = p2PlumbX - f0 / pxToMm2, xF1 = p2PlumbX - f1 / pxToMm2;
    const xB0 = p2PlumbX - b0 / pxToMm2, xB1 = p2PlumbX - b1 / pxToMm2;
    const py0 = p2.y1 - y0 / pxToMm2, py1 = p2.y1 - y1 / pxToMm2;
    drawLine(auditBuf, w, h, xF0, py0, xF1, py1, [245, 45, 55], 1.9);
    drawLine(auditBuf, w, h, xB0, py0, xB1, py1, [40, 110, 255], 1.9);
  }
  // Panel 3 Tank & Shorts (yellow & magenta)
  for (let i = 0; i < tankCutoutPolyMm.length; i++) {
    const a = tankCutoutPolyMm[i], b = tankCutoutPolyMm[(i + 1) % tankCutoutPolyMm.length];
    drawLine(auditBuf, w, h, toImgX3(a[0]), toImgY3(a[1]), toImgX3(b[0]), toImgY3(b[1]), [255, 220, 0], 1.6);
  }
  for (let i = 0; i < shortsCutoutPolyMm.length; i++) {
    const a = shortsCutoutPolyMm[i], b = shortsCutoutPolyMm[(i + 1) % shortsCutoutPolyMm.length];
    drawLine(auditBuf, w, h, toImgX3(a[0]), toImgY3(a[1]), toImgX3(b[0]), toImgY3(b[1]), [255, 70, 210], 1.6);
  }

  writeRgbPng(OUT_AUDIT_PNG, w, h, auditBuf);
  console.log(`Wrote Etapa 1 audit capture PNG: ${OUT_AUDIT_PNG}`);

  // Write TypeScript captured module
  const ts = `// AUTO-GENERATED by scripts/extractSoraV3Datasheet.mjs directly from
// src/assets/images/sora_datasheet_3views_1797003051879.jpg (Etapa 1 — Captura por Partes)

export interface SoraV3RgbaGrid {
  w: number;
  h: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  rgbaB64: string;
}

/** Painel 2 (Perfil Vertical 90° Careca) [yMm, zFrontMm, zBackMm] a cada 5 mm alinhado ao prumo */
export const SORA_V3_PROFILE_90_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(profile90Mm)};

/** Painel 1 (Frontal 0° Careca) meia-largura da cabeça/pescoço [yMm, halfWMm] a cada 5 mm */
export const SORA_V3_FRONT_HEAD_HALFW_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(headHalfW1)};

/** Painel 1 (Frontal 0° Careca) meia-largura do tronco isolado (sem braços) [yMm, halfWMm] a cada 5 mm */
export const SORA_V3_TORSO_HALFW_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(torsoHalfW1)};

/** Painel 1 (Frontal 0° Careca) faixas por perna separada [yMm, xInnerMm, xOuterMm] a cada 5 mm */
export const SORA_V3_LEG_SPAN_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(legSpan1)};

/** Painel 1 (Frontal 0° Careca) estações ao longo do eixo A-Pose do braço [t01, centerXMm, centerYMm, halfWMm] */
export const SORA_V3_ARM_STATIONS_MM: ReadonlyArray<readonly [number, number, number, number]> = ${JSON.stringify(armStations1)};

/** Painel 3 (Vestida 0°) recorte simples da Regata [xMm, yMm] */
export const SORA_V3_TANK_CUTOUT_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(tankCutoutPolyMm)};

/** Painel 3 (Vestida 0°) recorte simples do Shorts [xMm, yMm] */
export const SORA_V3_SHORTS_CUTOUT_POLY_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(shortsCutoutPolyMm)};

export const SORA_V3_GRIDS: {
  faceBald: SoraV3RgbaGrid;
  bodyBald: SoraV3RgbaGrid;
  outfitCutout: SoraV3RgbaGrid;
} = ${JSON.stringify({ faceBald: faceGrid, bodyBald: bodyGrid, outfitCutout: outfitCutoutGrid })};
`;
  fs.writeFileSync(OUT_TS, ts, 'utf8');
  console.log(`Wrote ${OUT_TS} (${(ts.length / 1024).toFixed(1)} KB)`);
  console.log(`Summary -> headPts=${headHalfW1.length}, torsoPts=${torsoHalfW1.length}, legPts=${legSpan1.length}, armPts=${armStations1.length}, profPts=${profile90Mm.length}, tankPts=${tankCutoutPolyMm.length}, shortsPts=${shortsCutoutPolyMm.length}`);
}

main();
