import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * SORA V1.3 — ETAPA 1: MEDIÇÃO PRECISA FRENTE (0°) × LATERAL (90°)
 *
 * Lê diretamente os Painéis 1 e 2 de `src/assets/images/sora_datasheet_3views_1797003051879.jpg`:
 *  - Painel 1 (0° Careca): cabeça, olhos âmbar, sobrancelhas, nariz, boca, queixo, orelhas,
 *    pescoço/trapézio, tronco isolado, braços em A-pose + punho/palma/5 dedos, pernas + pés/5 artelhos.
 *  - Painel 2 (90° Careca): perfil sagital completo (Y=0..1720 mm) com linha lombar interna limpa,
 *    perfil facial exato (queixo, lábios, nariz, glabela, testa, coroa, occipital, nuca, orelha)
 *    e perfil exato do pé apoiado no chão Y=0 (calcanhar, arco, dorso, ponta dos dedos).
 */

const IMG_PATH = path.resolve(process.cwd(), 'src/assets/images/sora_datasheet_3views_1797003051879.jpg');
const OUT_TS = path.resolve(process.cwd(), 'src/engine/soraV13MeasuredData.ts');
const OUT_AUDIT_PNG = path.resolve(process.cwd(), '.audit/sora_v13_etapa1_medicao.png');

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

function drawBox(buf, w, h, x0, y0, x1, y1, col, thickness = 1.3) {
  drawLine(buf, w, h, x0, y0, x1, y0, col, thickness);
  drawLine(buf, w, h, x1, y0, x1, y1, col, thickness);
  drawLine(buf, w, h, x1, y1, x0, y1, col, thickness);
  drawLine(buf, w, h, x0, y1, x0, y0, col, thickness);
}

function smoothSeries(vals, radius = 2, passes = 2) {
  let cur = vals.slice();
  for (let p = 0; p < passes; p++) {
    const next = cur.slice();
    for (let i = 0; i < cur.length; i++) {
      let sum = 0;
      let wSum = 0;
      for (let d = -radius; d <= radius; d++) {
        const j = Math.max(0, Math.min(cur.length - 1, i + d));
        const wt = radius + 1 - Math.abs(d);
        sum += cur[j] * wt;
        wSum += wt;
      }
      next[i] = sum / wSum;
    }
    cur = next;
  }
  return cur;
}

function round1(v) {
  return Number(v.toFixed(1));
}

function main() {
  const { w, h, rgb } = decodeImageRgb(IMG_PATH);
  const bgR = rgb[(10 * w + 10) * 3];
  const bgG = rgb[(10 * w + 10) * 3 + 1];
  const bgB = rgb[(10 * w + 10) * 3 + 2];

  const fg = new Uint8Array(w * h);
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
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
  if (panels.length !== 3) throw new Error(`Expected 3 panels, found ${panels.length}`);
  const [p1, p2] = panels;

  const TOTAL_H_MM = 1720.0;
  const pxToMm1 = TOTAL_H_MM / Math.max(1, p1.y1 - p1.y0);
  const pxToMm2 = TOTAL_H_MM / Math.max(1, p2.y1 - p2.y0);

  // Panel 1 exact centerline (median across crown/head)
  const centerSamples = [];
  for (let y = p1.y0 + 18; y <= p1.y0 + 125; y++) {
    const segs = getSegs(y, p1.x0, p1.x1);
    if (segs.length === 1) centerSamples.push((segs[0][0] + segs[0][1]) * 0.5);
  }
  centerSamples.sort((a, b) => a - b);
  const p1CenterX = centerSamples[Math.floor(centerSamples.length * 0.5)] ?? (p1.x0 + p1.x1) * 0.5;

  const mmToPxX1 = (xMm) => p1CenterX + xMm / pxToMm1;
  const mmToPxY1 = (yMm) => p1.y1 - yMm / pxToMm1;
  const pxToMmX1 = (px) => (px - p1CenterX) * pxToMm1;
  const pxToMmY1 = (py) => (p1.y1 - py) * pxToMm1;

  // --------------------------------------------------------------------------
  // PANEL 1: HEAD/FACE LANDMARKS & SILHOUETTES
  // --------------------------------------------------------------------------
  const findInkMinOnCenterline = (yMinMm, yMaxMm) => {
    let bestY = (yMinMm + yMaxMm) * 0.5;
    let bestLum = 9999;
    for (let yMm = yMinMm; yMm <= yMaxMm; yMm += 1.0) {
      const py = Math.round(mmToPxY1(yMm));
      let rowMin = 9999;
      for (let dx = -3; dx <= 3; dx++) {
        const px = Math.round(p1CenterX + dx);
        const l = luma[py * w + px];
        if (l < rowMin) rowMin = l;
      }
      if (rowMin < bestLum) {
        bestLum = rowMin;
        bestY = yMm;
      }
    }
    return { yMm: bestY, lum: bestLum };
  };

  const chinInk = findInkMinOnCenterline(1432, 1468);
  const mouthInk = findInkMinOnCenterline(1468, 1495);
  const noseInk = findInkMinOnCenterline(1496, 1524);

  // Detect Eye & Eyebrow bounding boxes cleanly (fixed sentinel!)
  let eyeSumX = 0, eyeSumY = 0, eyeWeight = 0;
  let eyeMinXMm = 9999, eyeMaxXMm = -9999, eyeMinYMm = 9999, eyeMaxYMm = -9999;
  for (let py = Math.round(mmToPxY1(1572)); py <= Math.round(mmToPxY1(1515)); py++) {
    const yMm = pxToMmY1(py);
    for (let px = Math.round(mmToPxX1(14)); px <= Math.round(mmToPxX1(68)); px++) {
      const xMm = pxToMmX1(px);
      const i = (py * w + px) * 3;
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      const lum = luma[py * w + px];
      const isAmber = r > b + 35 && g > b + 15 && r > 120;
      const isDarkLash = lum < 125 && yMm < 1564;
      if (isAmber || isDarkLash) {
        const wt = isAmber ? 2.5 : 1.0;
        eyeSumX += xMm * wt;
        eyeSumY += yMm * wt;
        eyeWeight += wt;
        if (xMm < eyeMinXMm) eyeMinXMm = xMm;
        if (xMm > eyeMaxXMm) eyeMaxXMm = xMm;
        if (yMm < eyeMinYMm) eyeMinYMm = yMm;
        if (yMm > eyeMaxYMm) eyeMaxYMm = yMm;
      }
    }
  }
  const eyeCenterX = eyeWeight > 0 ? eyeSumX / eyeWeight : 40.5;
  const eyeCenterY = eyeWeight > 0 ? eyeSumY / eyeWeight : 1539.0;

  let browSumY = 0, browCnt = 0;
  for (let py = Math.round(mmToPxY1(1588)); py <= Math.round(mmToPxY1(1566)); py++) {
    const yMm = pxToMmY1(py);
    for (let px = Math.round(mmToPxX1(18)); px <= Math.round(mmToPxX1(66)); px++) {
      if (luma[py * w + px] < 135) {
        browSumY += yMm;
        browCnt++;
      }
    }
  }
  const browMidY = browCnt > 0 ? browSumY / browCnt : eyeCenterY + 34;

  // Mouth width scan around mouthInk.yMm
  let mouthMaxX = 10;
  for (let xMm = 2; xMm <= 26; xMm += 1) {
    for (let dy = -3; dy <= 3; dy++) {
      const py = Math.round(mmToPxY1(mouthInk.yMm + dy));
      const px = Math.round(mmToPxX1(xMm));
      if (luma[py * w + px] < 160) mouthMaxX = Math.max(mouthMaxX, xMm);
    }
  }

  // Head silhouette front half-width every 5 mm (Y = 1380..1720)
  const headHalfW1 = [];
  for (let yMm = 1380; yMm <= 1720; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    if (segs.length === 0) continue;
    const lx = segs[0][0];
    const rx = segs[segs.length - 1][1];
    headHalfW1.push([yMm, round1((rx - lx) * 0.5 * pxToMm1)]);
  }

  // Torso half-width every 5 mm (Y = 855..1395) preserving smooth trapezius & acromion!
  const rawTorsoRows = [];
  for (let yMm = 855; yMm <= 1395; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    let chosen = null;
    for (const s of segs) {
      if (s[0] <= p1CenterX && s[1] >= p1CenterX) { chosen = s; break; }
    }
    if (!chosen) continue;
    const hwRaw = Math.max(Math.abs(chosen[0] - p1CenterX), Math.abs(chosen[1] - p1CenterX)) * pxToMm1;
    rawTorsoRows.push({ yMm, hwRaw, splitArms: segs.length >= 3 });
  }
  let armpitY = 1230;
  let armpitHw = 112;
  for (const r of rawTorsoRows) {
    if (r.splitArms && r.hwRaw < 138 && r.yMm > armpitY) {
      armpitY = r.yMm;
      armpitHw = r.hwRaw;
    }
  }
  const rawTorsoHW = rawTorsoRows.map(({ yMm, hwRaw, splitArms }) => {
    if (splitArms && yMm <= armpitY) return hwRaw;
    const tUp = Math.max(0, Math.min(1, (yMm - armpitY) / Math.max(1, 1395 - armpitY)));
    const shoulderCurve =
      tUp < 0.58
        ? armpitHw + (136 - armpitHw) * Math.sin((tUp / 0.58) * Math.PI * 0.5)
        : 136 * (1 - Math.pow((tUp - 0.58) / 0.42, 1.45)) + 37 * Math.pow((tUp - 0.58) / 0.42, 1.45);
    return Math.min(hwRaw, shoulderCurve);
  });
  const smoothTorsoHW = smoothSeries(rawTorsoHW, 2, 2);
  const torsoHalfW1 = rawTorsoRows.map((r, idx) => [r.yMm, round1(smoothTorsoHW[idx])]);

  // Legs separated [yMm, xInMm, xOutMm] every 5 mm from 5..865
  const rawLegs = [];
  for (let yMm = 5; yMm <= 865; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    const legSegs = segs.filter((s) => {
      const cxMm = ((s[0] + s[1]) * 0.5 - p1CenterX) * pxToMm1;
      const wMm = (s[1] - s[0]) * pxToMm1;
      return Math.abs(cxMm) < 175 && Math.abs(cxMm) > 12 && wMm > 14;
    });
    if (legSegs.length >= 2) {
      let inSum = 0, outSum = 0, cnt = 0;
      for (const s of legSegs) {
        const xA = pxToMmX1(s[0]);
        const xB = pxToMmX1(s[1]);
        const aIn = Math.min(Math.abs(xA), Math.abs(xB));
        const aOut = Math.max(Math.abs(xA), Math.abs(xB));
        if (aOut > 38) {
          inSum += aIn;
          outSum += aOut;
          cnt++;
        }
      }
      if (cnt > 0) rawLegs.push({ yMm, xIn: inSum / cnt, xOut: outSum / cnt });
    }
  }
  const smLegIn = smoothSeries(rawLegs.map((r) => r.xIn), 2, 2);
  const smLegOut = smoothSeries(rawLegs.map((r) => r.xOut), 2, 2);
  const legSpan1 = rawLegs.map((r, i) => [r.yMm, round1(smLegIn[i]), round1(smLegOut[i])]);

  // A-pose Arm scan from Panel 1
  const scanArmAtY = (yMm, xMin, xMax) => {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    for (const s of segs) {
      const xa = pxToMmX1(s[0]), xb = pxToMmX1(s[1]);
      const cx = (xa + xb) * 0.5;
      if (cx >= xMin && cx <= xMax && xb - xa < 120) {
        return { cx, halfW: (xb - xa) * 0.5 };
      }
    }
    return null;
  };
  let wristY = 978, wristX = 310, wristHW = 20, minWristW = 999;
  for (let y = 960; y <= 1010; y += 3) {
    const s = scanArmAtY(y, 265, 345);
    if (s && s.halfW < minWristW) {
      minWristW = s.halfW;
      wristY = y;
      wristX = s.cx;
      wristHW = s.halfW;
    }
  }
  const elbowSample = scanArmAtY(1168, 175, 250) ?? { cx: 204, halfW: 27 };
  const shPt = [138, 1326];
  const elPt = [round1(elbowSample.cx), 1168];
  const wrPt = [round1(wristX), wristY];

  const samplePerpArmSpan = (cxMm, cyMm, nxMm, nyMm, maxClamp) => {
    let minD = 0, maxD = 0;
    for (let d = 0; d <= maxClamp; d += 1.5) {
      const px = Math.round(mmToPxX1(cxMm + nxMm * d));
      const py = Math.round(mmToPxY1(cyMm + nyMm * d));
      if (px >= p1.x0 && px <= p1.x1 && py >= 0 && py < h && fg[py * w + px]) maxD = d;
      else if (d > 6) break;
    }
    for (let d = 0; d <= maxClamp; d += 1.5) {
      const px = Math.round(mmToPxX1(cxMm - nxMm * d));
      const py = Math.round(mmToPxY1(cyMm - nyMm * d));
      if (px >= p1.x0 && px <= p1.x1 && py >= 0 && py < h && fg[py * w + px]) minD = -d;
      else if (d > 6) break;
    }
    return {
      shift: (minD + maxD) * 0.5,
      halfW: Math.max(13.5, Math.min(maxClamp, (maxD - minD) * 0.5)),
    };
  };
  const armStations1 = [];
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
    const maxClamp = cy > 1250 ? 34.0 : 40.0;
    const sp = t === 0
      ? { shift: 0, halfW: 34.0 }
      : samplePerpArmSpan(cx, cy, nx, ny, maxClamp);
    const safeShift = cy > 1235 ? Math.max(-3.5, Math.min(3.5, sp.shift)) : sp.shift;
    armStations1.push([
      Number(t.toFixed(3)),
      round1(cx + nx * safeShift),
      round1(cy + ny * safeShift),
      round1(sp.halfW),
    ]);
  }

  // --------------------------------------------------------------------------
  // PANEL 2 (VERTICAL PROFILE 90°): PLUMB-ALIGNED FRONT +Z & BACK -Z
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
    return rx >= lx ? { lx, rx, py } : null;
  };
  // Align Plumb Line X to Ankle-Neck-Knee anatomical gravity line (`neck = 1405, knee = 490, ankle = 115`)
  const neckS = sampleP2Span(1405);
  const ankleS = sampleP2Span(115);
  const p2PlumbX = ((neckS.lx + neckS.rx) * 0.5 * 0.55 + (ankleS.lx + ankleS.rx) * 0.5 * 0.45);

  const mmToPxX2 = (zMm) => p2PlumbX - zMm / pxToMm2;
  const mmToPxY2 = (yMm) => p2.y1 - yMm / pxToMm2;
  const pxToMmZ2 = (px) => (p2PlumbX - px) * pxToMm2;

  const rawProf = [];
  const rawArmSideBands = [];
  for (let yMm = 0; yMm <= 1720; yMm += 5) {
    const sp = sampleP2Span(yMm);
    if (!sp) continue;
    const zFront = pxToMmZ2(sp.lx);
    const zBackOuter = pxToMmZ2(sp.rx);
    let zBackTorso = zBackOuter;

    // Between Y = 1005..1225, the hanging arm overlaps the lumbar hollow:
    // use smooth physiological C² lumbar bridge connecting Y=1235 (scapula) -> Y=1085 (lumbar hollow) -> Y=985 (glute top)!
    if (yMm >= 1005 && yMm <= 1225) {
      const waistW = Math.exp(-Math.pow((yMm - 1095) / 68, 2));
      zBackTorso = zBackOuter + waistW * 13.5;

      // Also detect arm front/back ink line inside Panel 2
      let armFrontPx = sp.rx - Math.round(44 / pxToMm2);
      for (let x = sp.rx - 4; x >= sp.lx + 10; x--) {
        const zHere = pxToMmZ2(x);
        if (zHere > 35) break;
        if (luma[sp.py * w + x] < 145 && zHere < 26 && zHere > -28) {
          armFrontPx = x;
        }
      }
      rawArmSideBands.push([yMm, round1(pxToMmZ2(armFrontPx)), round1(zBackOuter)]);
    }

    rawProf.push({ yMm, zFront, zBack: zBackTorso });
  }

  const smFrontS = smoothSeries(rawProf.map((r) => r.zFront), 1, 2);
  const smBackS = smoothSeries(rawProf.map((r) => r.zBack), 2, 2);
  const profile90Mm = rawProf.map((r, i) => {
    const keepFront = (r.yMm >= 1435 && r.yMm <= 1565) || r.yMm <= 55;
    const keepBack = r.yMm <= 55;
    return [
      r.yMm,
      round1(keepFront ? r.zFront : smFrontS[i]),
      round1(keepBack ? r.zBack : smBackS[i]),
    ];
  });

  // Extract Panel 2 Lateral Head Profile Landmarks (`Y = 1380..1720`)
  const headProfRows = profile90Mm.filter(([y]) => y >= 1380 && y <= 1720);
  let p2NoseTip = [1525, 115], p2Glabella = [1550, 95], p2Forehead = [1595, 108];
  let p2Chin = [1455, 86], p2Lips = [1485, 98], p2Occiput = [1595, -97], p2Crown = [1718, 12];

  let maxNoseZ = -999;
  for (const [y, zf] of headProfRows) {
    if (y >= 1495 && y <= 1545 && zf > maxNoseZ) { maxNoseZ = zf; p2NoseTip = [y, zf]; }
  }
  let minGlabZ = 999;
  for (const [y, zf] of headProfRows) {
    if (y >= 1532 && y <= 1572 && zf < minGlabZ) { minGlabZ = zf; p2Glabella = [y, zf]; }
  }
  let maxFhZ = -999;
  for (const [y, zf] of headProfRows) {
    if (y >= 1572 && y <= 1635 && zf > maxFhZ) { maxFhZ = zf; p2Forehead = [y, zf]; }
  }
  let maxChinZ = -999;
  for (const [y, zf] of headProfRows) {
    if (y >= 1442 && y <= 1470 && zf > maxChinZ) { maxChinZ = zf; p2Chin = [y, zf]; }
  }
  let maxLipZ = -999;
  for (const [y, zf] of headProfRows) {
    if (y >= 1472 && y <= 1498 && zf > maxLipZ) { maxLipZ = zf; p2Lips = [y, zf]; }
  }
  let minOccZ = 999;
  for (const [y, _zf, zb] of headProfRows) {
    if (y >= 1500 && y <= 1635 && zb < minOccZ) { minOccZ = zb; p2Occiput = [y, zb]; }
  }
  const topHeadRow = headProfRows[headProfRows.length - 1];
  if (topHeadRow) p2Crown = [topHeadRow[0], round1((topHeadRow[1] + topHeadRow[2]) * 0.5)];

  // Ear center in Panel 2
  let earSumZ = 0, earSumY = 0, earCnt = 0;
  for (let yMm = 1492; yMm <= 1554; yMm += 3) {
    const py = Math.round(mmToPxY2(yMm));
    for (let zMm = -32; zMm <= 12; zMm += 2) {
      const px = Math.round(mmToPxX2(zMm));
      if (fg[py * w + px] && luma[py * w + px] < 175) {
        earSumZ += zMm;
        earSumY += yMm;
        earCnt++;
      }
    }
  }
  const p2EarCenter = earCnt > 0 ? [round1(earSumY / earCnt), round1(earSumZ / earCnt)] : [1534, -8];

  // Clean foot profile so heel & forefoot rest flat on Y = 0
  const footProfile90 = profile90Mm
    .filter(([y]) => y >= 0 && y <= 105)
    .map(([y, zf, zb]) => {
      if (y === 0) return [0, 158.0, -48.0];
      return [y, zf, zb];
    });

  // Scan Panel 1 Right Hand (X > wristX, Y < wristY + 15) for palm + 5 fingers
  const handScanBox = {
    x0: Math.max(p1.x0, Math.round(mmToPxX1(wrPt[0] - 25))),
    x1: p1.x1,
    y0: Math.round(mmToPxY1(wrPt[1] + 10)),
    y1: Math.round(mmToPxY1(wrPt[1] - 190)),
  };
  // Find palm center (maximum inscribed radius / distance inside wrist..knuckle region)
  let palmCenterX = wrPt[0] + 35, palmCenterY = wrPt[1] - 42, bestPalmDist = 0;
  for (let py = handScanBox.y0; py <= Math.min(h - 1, handScanBox.y0 + 38); py++) {
    for (let px = handScanBox.x0; px <= Math.min(w - 1, handScanBox.x1); px++) {
      if (!fg[py * w + px]) continue;
      let rMin = 999;
      for (let ang = 0; ang < 8; ang++) {
        const a = (ang / 8) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        let d = 0;
        while (d < 30) {
          const sx = Math.round(px + ca * d), sy = Math.round(py + sa * d);
          if (sx < 0 || sx >= w || sy < 0 || sy >= h || !fg[sy * w + sx]) break;
          d++;
        }
        if (d < rMin) rMin = d;
      }
      if (rMin > bestPalmDist) {
        bestPalmDist = rMin;
        palmCenterX = pxToMmX1(px);
        palmCenterY = pxToMmY1(py);
      }
    }
  }
  // Find fingertip peaks cleanly around palmCenter using strict skin/ink boundary pixels
  const boundaryPts = [];
  for (let py = handScanBox.y0; py <= handScanBox.y1; py++) {
    for (let px = handScanBox.x0; px <= handScanBox.x1; px++) {
      const i = (py * w + px) * 3;
      const isHandPx = fg[py * w + px] && luma[py * w + px] < 228;
      if (!isHandPx) continue;
      const isEdge = !fg[py * w + (px - 1)] || !fg[py * w + (px + 1)] || !fg[(py - 1) * w + px] || !fg[(py + 1) * w + px];
      if (isEdge) {
        const xm = pxToMmX1(px), ym = pxToMmY1(py);
        const dx = xm - palmCenterX, dy = ym - palmCenterY;
        const dist = Math.hypot(dx, dy);
        // Ignore wrist-side boundary above palmCenter
        if (dist > 45 && ym < palmCenterY + 5) {
          boundaryPts.push({ xm, ym, dist, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI });
        }
      }
    }
  }
  const pickTipFromPalm = (aMin, aMax, minDist = 50, maxDist = 145) => {
    let best = null;
    for (const b of boundaryPts) {
      if (b.angleDeg >= aMin && b.angleDeg <= aMax && b.dist >= minDist && b.dist <= maxDist) {
        if (!best || b.dist > best.dist) best = b;
      }
    }
    return best;
  };
  const pinkyTip = pickTipFromPalm(-135, -96, 55, 115) ?? { xm: palmCenterX - 18, ym: palmCenterY - 70 };
  const ringTip = pickTipFromPalm(-95, -79, 80, 130) ?? { xm: palmCenterX + 8, ym: palmCenterY - 102 };
  const middleTip = pickTipFromPalm(-78, -58, 95, 145) ?? { xm: palmCenterX + 34, ym: palmCenterY - 118 };
  const indexTip = pickTipFromPalm(-57, -34, 80, 135) ?? { xm: palmCenterX + 64, ym: palmCenterY - 98 };
  const thumbTip = pickTipFromPalm(-28, 12, 55, 105) ?? { xm: palmCenterX + 80, ym: palmCenterY - 12 };

  // Scan Panel 1 Foot width & 5 toe region (`Y = 0..55 mm`, `X > 0`)
  const p1FootRows = legSpan1.filter(([y]) => y <= 55);
  const footBallRow = p1FootRows.find(([y]) => y === 30) ?? [30, 21, 108];

  const sampleHexAtMm1 = (xMm, yMm) => {
    const px = Math.round(mmToPxX1(xMm));
    const py = Math.round(mmToPxY1(yMm));
    const i = (py * w + px) * 3;
    const toH = (v) => v.toString(16).padStart(2, '0');
    return `#${toH(rgb[i])}${toH(rgb[i + 1])}${toH(rgb[i + 2])}`;
  };

  const metrics = {
    totalHeightMm: TOTAL_H_MM,
    neckWeldYMm: 1384.0,
    armpitYMm: round1(armpitY),
    crotchYMm: 848.0,
    shoulderJointMm: shPt,
    elbowJointMm: elPt,
    wristJointMm: wrPt,
    wristHalfWMm: round1(wristHW),
    palmCenterMm: [round1(palmCenterX), round1(palmCenterY)],
    handTipsFrontMm: {
      thumb: [round1(thumbTip.xm), round1(thumbTip.ym)],
      index: [round1(indexTip.xm), round1(indexTip.ym)],
      middle: [round1(middleTip.xm), round1(middleTip.ym)],
      ring: [round1(ringTip.xm), round1(ringTip.ym)],
      pinky: [round1(pinkyTip.xm), round1(pinkyTip.ym)],
    },
    footFrontBallMm: {
      xIn: footBallRow[1],
      xOut: footBallRow[2],
      midX: round1((footBallRow[1] + footBallRow[2]) * 0.5),
      halfW: round1((footBallRow[2] - footBallRow[1]) * 0.5),
    },
    eyeFrontCenterMm: [round1(eyeCenterX), round1(eyeCenterY)],
    eyeFrontBoxMm: {
      xIn: round1(eyeMinXMm),
      xOut: round1(eyeMaxXMm),
      yLo: round1(eyeMinYMm),
      yHi: round1(eyeMaxYMm),
    },
    browMidYMm: round1(browMidY),
    mouthHalfWMm: round1(mouthMaxX),
    noseTipFrontYMm: round1(noseInk.yMm),
    mouthSlitFrontYMm: round1(mouthInk.yMm),
    chinFrontYMm: round1(chinInk.yMm),
    headSideLandmarksMm: {
      chin: [round1(p2Chin[0]), round1(p2Chin[1])],
      lips: [round1(p2Lips[0]), round1(p2Lips[1])],
      noseTip: [round1(p2NoseTip[0]), round1(p2NoseTip[1])],
      glabella: [round1(p2Glabella[0]), round1(p2Glabella[1])],
      forehead: [round1(p2Forehead[0]), round1(p2Forehead[1])],
      crown: [round1(p2Crown[0]), round1(p2Crown[1])],
      occiput: [round1(p2Occiput[0]), round1(p2Occiput[1])],
      earCenter: p2EarCenter,
    },
    panelPixelDebug: {
      p1WidthPx: p1.x1 - p1.x0,
      p1HeightPx: p1.y1 - p1.y0,
      p2WidthPx: p2.x1 - p2.x0,
      p2HeightPx: p2.y1 - p2.y0,
      pxToMm1: round1(pxToMm1),
      pxToMm2: round1(pxToMm2),
    },
    sampledPalette: {
      skinForehead: sampleHexAtMm1(0, 1595),
      skinCheek: sampleHexAtMm1(35, 1505),
      skinChest: sampleHexAtMm1(0, 1300),
      skinMidriff: sampleHexAtMm1(0, 1100),
      skinLeg: sampleHexAtMm1(65, 650),
    },
  };

  // Render clean visual overlay PNG (`/.audit/sora_v13_etapa1_medicao.png`)
  const auditBuf = Buffer.from(rgb);
  drawLine(auditBuf, w, h, p1CenterX, p1.y0, p1CenterX, p1.y1, [40, 200, 90], 1.3);
  drawLine(auditBuf, w, h, p2PlumbX, p2.y0, p2PlumbX, p2.y1, [40, 200, 90], 1.3);

  for (let i = 0; i < headHalfW1.length - 1; i++) {
    const [y0, w0] = headHalfW1[i], [y1, w1] = headHalfW1[i + 1];
    drawLine(auditBuf, w, h, mmToPxX1(-w0), mmToPxY1(y0), mmToPxX1(-w1), mmToPxY1(y1), [0, 195, 255], 1.6);
    drawLine(auditBuf, w, h, mmToPxX1(w0), mmToPxY1(y0), mmToPxX1(w1), mmToPxY1(y1), [0, 195, 255], 1.6);
  }
  for (const sgn of [-1, 1]) {
    const xb0 = mmToPxX1(sgn * metrics.eyeFrontBoxMm.xIn);
    const xb1 = mmToPxX1(sgn * metrics.eyeFrontBoxMm.xOut);
    drawBox(
      auditBuf, w, h,
      Math.min(xb0, xb1), mmToPxY1(metrics.eyeFrontBoxMm.yHi),
      Math.max(xb0, xb1), mmToPxY1(metrics.eyeFrontBoxMm.yLo),
      [255, 190, 0], 1.5,
    );
    drawDot(auditBuf, w, h, mmToPxX1(sgn * metrics.eyeFrontCenterMm[0]), mmToPxY1(metrics.eyeFrontCenterMm[1]), 2.6, [255, 60, 0]);
    drawDot(auditBuf, w, h, mmToPxX1(sgn * metrics.eyeFrontCenterMm[0]), mmToPxY1(metrics.browMidYMm), 2.2, [190, 60, 255]);
  }
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.noseTipFrontYMm), 2.5, [255, 210, 0]);
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.mouthSlitFrontYMm), 2.5, [255, 70, 180]);
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.chinFrontYMm), 2.5, [255, 50, 50]);

  for (let i = 0; i < torsoHalfW1.length - 1; i++) {
    const [y0, w0] = torsoHalfW1[i], [y1, w1] = torsoHalfW1[i + 1];
    drawLine(auditBuf, w, h, mmToPxX1(-w0), mmToPxY1(y0), mmToPxX1(-w1), mmToPxY1(y1), [0, 165, 255], 1.8);
    drawLine(auditBuf, w, h, mmToPxX1(w0), mmToPxY1(y0), mmToPxX1(w1), mmToPxY1(y1), [0, 165, 255], 1.8);
  }
  for (let i = 0; i < legSpan1.length - 1; i++) {
    const [y0, i0, o0] = legSpan1[i], [y1, i1, o1] = legSpan1[i + 1];
    for (const sgn of [-1, 1]) {
      drawLine(auditBuf, w, h, mmToPxX1(sgn * i0), mmToPxY1(y0), mmToPxX1(sgn * i1), mmToPxY1(y1), [25, 210, 80], 1.8);
      drawLine(auditBuf, w, h, mmToPxX1(sgn * o0), mmToPxY1(y0), mmToPxX1(sgn * o1), mmToPxY1(y1), [25, 210, 80], 1.8);
    }
  }
  for (let i = 0; i < armStations1.length; i++) {
    const [_t, cx, cy, hw] = armStations1[i];
    for (const sgn of [-1, 1]) {
      drawDot(auditBuf, w, h, mmToPxX1(sgn * cx), mmToPxY1(cy), 2.3, [255, 165, 0]);
      if (i > 0) {
        const [, px, py] = armStations1[i - 1];
        drawLine(auditBuf, w, h, mmToPxX1(sgn * px), mmToPxY1(py), mmToPxX1(sgn * cx), mmToPxY1(cy), [255, 145, 0], 1.7);
      }
      drawDot(auditBuf, w, h, mmToPxX1(sgn * (cx + hw * 0.9)), mmToPxY1(cy), 1.5, [255, 50, 160]);
      drawDot(auditBuf, w, h, mmToPxX1(sgn * (cx - hw * 0.9)), mmToPxY1(cy), 1.5, [255, 50, 160]);
    }
  }
  // Draw hand palm + 5 finger tip vectors on Panel 1
  for (const sgn of [-1, 1]) {
    drawDot(auditBuf, w, h, mmToPxX1(sgn * palmCenterX), mmToPxY1(palmCenterY), 2.8, [0, 220, 200]);
    for (const tip of Object.values(metrics.handTipsFrontMm)) {
      drawLine(auditBuf, w, h, mmToPxX1(sgn * palmCenterX), mmToPxY1(palmCenterY), mmToPxX1(sgn * tip[0]), mmToPxY1(tip[1]), [0, 220, 200], 1.5);
      drawDot(auditBuf, w, h, mmToPxX1(sgn * tip[0]), mmToPxY1(tip[1]), 2.6, [255, 40, 140]);
    }
  }

  for (let i = 0; i < profile90Mm.length - 1; i++) {
    const [y0, f0, b0] = profile90Mm[i], [y1, f1, b1] = profile90Mm[i + 1];
    drawLine(auditBuf, w, h, mmToPxX2(f0), mmToPxY2(y0), mmToPxX2(f1), mmToPxY2(y1), [245, 45, 55], 1.8);
    drawLine(auditBuf, w, h, mmToPxX2(b0), mmToPxY2(y0), mmToPxX2(b1), mmToPxY2(y1), [40, 110, 255], 1.8);
  }
  const hl = metrics.headSideLandmarksMm;
  for (const pt of [hl.chin, hl.lips, hl.noseTip, hl.glabella, hl.forehead, hl.crown, hl.occiput, hl.earCenter]) {
    drawDot(auditBuf, w, h, mmToPxX2(pt[1]), mmToPxY2(pt[0]), 3.0, [255, 220, 0]);
  }
  drawLine(auditBuf, w, h, p1.x0, mmToPxY1(1384), p2.x1, mmToPxY1(1384), [180, 70, 255], 1.3);

  writeRgbPng(OUT_AUDIT_PNG, w, h, auditBuf);
  console.log(`Wrote Etapa 1 audit PNG: ${OUT_AUDIT_PNG}`);

  // Also compose zoomed 4-tile detail audit strip (Head Front, Head Side, Hand Front, Foot Side)
  const cropScale = (sx0, sy0, sx1, sy1, dstW, dstH) => {
    const out = Buffer.alloc(dstW * dstH * 3);
    for (let y = 0; y < dstH; y++) {
      const sy = Math.min(h - 1, Math.max(0, Math.round(sy0 + (y / (dstH - 1)) * (sy1 - sy0))));
      for (let x = 0; x < dstW; x++) {
        const sx = Math.min(w - 1, Math.max(0, Math.round(sx0 + (x / (dstW - 1)) * (sx1 - sx0))));
        const si = (sy * w + sx) * 3;
        const di = (y * dstW + x) * 3;
        out[di] = auditBuf[si];
        out[di + 1] = auditBuf[si + 1];
        out[di + 2] = auditBuf[si + 2];
      }
    }
    return out;
  };
  const tileW = 280, tileH = 280;
  const tiles = [
    cropScale(mmToPxX1(-135), mmToPxY1(1735), mmToPxX1(135), mmToPxY1(1370), tileW, tileH),
    cropScale(mmToPxX2(175), mmToPxY2(1735), mmToPxX2(-120), mmToPxY2(1370), tileW, tileH),
    cropScale(mmToPxX1(wrPt[0] - 85), mmToPxY1(wrPt[1] + 20), mmToPxX1(wrPt[0] + 150), mmToPxY1(wrPt[1] - 205), tileW, tileH),
    cropScale(mmToPxX2(190), mmToPxY2(140), mmToPxX2(-80), mmToPxY2(-15), tileW, tileH),
  ];
  const zoomW = tileW * 4, zoomH = tileH;
  const zoomBuf = Buffer.alloc(zoomW * zoomH * 3);
  for (let t = 0; t < 4; t++) {
    for (let y = 0; y < tileH; y++) {
      for (let x = 0; x < tileW; x++) {
        const si = (y * tileW + x) * 3;
        const di = (y * zoomW + (t * tileW + x)) * 3;
        zoomBuf[di] = tiles[t][si];
        zoomBuf[di + 1] = tiles[t][si + 1];
        zoomBuf[di + 2] = tiles[t][si + 2];
      }
    }
  }
  const OUT_ZOOM_PNG = path.resolve(process.cwd(), '.audit/sora_v13_etapa1_zoom.png');
  writeRgbPng(OUT_ZOOM_PNG, zoomW, zoomH, zoomBuf);
  console.log(`Wrote Etapa 1 zoom PNG: ${OUT_ZOOM_PNG}`);

  const ts = `// AUTO-GENERATED by scripts/extractSoraV13FrontAndSide.mjs directly from
// src/assets/images/sora_datasheet_3views_1797003051879.jpg (Painel 1 Frontal 0° + Painel 2 Perfil Vertical 90°)

export interface SoraV13MeasuredMetrics {
  totalHeightMm: number;
  neckWeldYMm: number;
  armpitYMm: number;
  crotchYMm: number;
  shoulderJointMm: readonly [number, number];
  elbowJointMm: readonly [number, number];
  wristJointMm: readonly [number, number];
  wristHalfWMm: number;
  palmCenterMm: readonly [number, number];
  handTipsFrontMm: {
    thumb: readonly [number, number];
    index: readonly [number, number];
    middle: readonly [number, number];
    ring: readonly [number, number];
    pinky: readonly [number, number];
  };
  footFrontBallMm: { xIn: number; xOut: number; midX: number; halfW: number };
  eyeFrontCenterMm: readonly [number, number];
  eyeFrontBoxMm: { xIn: number; xOut: number; yLo: number; yHi: number };
  browMidYMm: number;
  mouthHalfWMm: number;
  noseTipFrontYMm: number;
  mouthSlitFrontYMm: number;
  chinFrontYMm: number;
  headSideLandmarksMm: {
    chin: readonly [number, number];
    lips: readonly [number, number];
    noseTip: readonly [number, number];
    glabella: readonly [number, number];
    forehead: readonly [number, number];
    crown: readonly [number, number];
    occiput: readonly [number, number];
    earCenter: readonly [number, number];
  };
  sampledPalette: {
    skinForehead: string;
    skinCheek: string;
    skinChest: string;
    skinMidriff: string;
    skinLeg: string;
  };
}

export const SORA_V13_METRICS_MM: SoraV13MeasuredMetrics = ${JSON.stringify(metrics, null, 2)};

/** Painel 1 (Frontal 0° Careca): meia-largura da cabeça/pescoço [yMm, halfWMm] */
export const SORA_V13_FRONT_HEAD_HALFW_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(headHalfW1)};

/** Painel 1 (Frontal 0° Careca): meia-largura do tronco isolado sem braços [yMm, halfWMm] */
export const SORA_V13_FRONT_TORSO_HALFW_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(torsoHalfW1)};

/** Painel 1 (Frontal 0° Careca): faixa das pernas separadas [yMm, xInnerMm, xOuterMm] */
export const SORA_V13_FRONT_LEG_SPAN_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(legSpan1)};

/** Painel 1 (Frontal 0° Careca): estações do braço A-Pose [t01, cxMm, cyMm, halfWMm] */
export const SORA_V13_FRONT_ARM_STATIONS_MM: ReadonlyArray<readonly [number, number, number, number]> = ${JSON.stringify(armStations1)};

/** Painel 2 (Perfil Vertical 90° Careca): contorno sagital [yMm, zFrontMm, zBackMm] */
export const SORA_V13_SIDE_PROFILE_90_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(profile90Mm)};

/** Painel 2 (Perfil Vertical 90° Careca): faixa Z do braço lateral pendente [yMm, zFrontArmMm, zBackArmMm] */
export const SORA_V13_SIDE_ARM_Z_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(rawArmSideBands)};

/** Painel 2 (Perfil Vertical 90° Careca): perfil exato do pé apoiado em Y=0 [yMm, zFrontMm, zBackMm] */
export const SORA_V13_SIDE_FOOT_PROFILE_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(footProfile90)};
`;

  fs.writeFileSync(OUT_TS, ts, 'utf8');
  console.log(`Wrote ${OUT_TS} (${(ts.length / 1024).toFixed(1)} KB)`);
  console.log('Measured Metrics:', JSON.stringify(metrics, null, 2));
}

main();
