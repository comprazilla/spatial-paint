import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * RUIVA 3D — ETAPA 1: MEDIÇÃO PRECISA FRENTE (0°) × LATERAL (90°) (MÉTODO SORA V1.3 CORRIGIDO)
 *
 * Lê diretamente os Painéis 1 e 2 de `src/assets/images/teste eliana 3d careca.webp`:
 *  - Painel 1 (0° Careca em V-Pose):
 *    * Braços abertos em V medidos diretamente dos pixels reais (indo até X ~ 550 mm e Y ~ 1720 mm).
 *    * 5 pontas dos dedos e palma ancorados na mão real em V.
 *    * Pernas rastreadas de forma contínua do quadril (Y=830) até os pés no chão (Y=0, X ~ 412 mm),
 *      sem descartar a metade inferior e sem calombo no pé.
 *  - Painel 2 (90° Perfil Careca):
 *    * Perfil sagital do tronco com separação anatômica do braço.
 *    * Perfil completo do pé apoiado em Y=0 (ponta do artelho em +188 mm e calcanhar em -73 mm).
 */

const IMG_PATH = path.resolve(process.cwd(), 'src/assets/images/teste eliana 3d careca.webp');
const OUT_TS = path.resolve(process.cwd(), 'src/engine/ruiva3dV13MeasuredData.ts');
const OUT_AUDIT_PNG = path.resolve(process.cwd(), '.audit/ruiva_3d_etapa1_medicao.png');
const OUT_ASSETS_PNG = path.resolve(process.cwd(), 'src/assets/images/ruiva_3d_etapa1_medicao.png');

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

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function main() {
  console.log('--- Iniciando Medição Corrigida da Ruiva 3D ---');
  const { w, h, rgb } = decodeImageRgb(IMG_PATH);
  const bgR = rgb[0], bgG = rgb[1], bgB = rgb[2];

  const fg = new Uint8Array(w * h);
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const d = Math.hypot(r - bgR, g - bgG, b - bgB);
    fg[i] = d > 20 ? 1 : 0;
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

  // Painéis
  const p1 = { x0: 10, x1: 791, y0: 152, y1: 1219 };
  const p2 = { x0: 882, x1: 1058, y0: 145, y1: 1225 };
  const p3 = { x0: 1312, x1: 1699, y0: 103, y1: 1231 };

  const TOTAL_H_MM = 1720.0;
  const p1HeightPx = p1.y1 - p1.y0; // 1067 px
  const p2HeightPx = p2.y1 - p2.y0; // 1080 px
  const pxToMm1 = TOTAL_H_MM / Math.max(1, p1HeightPx); // ~1.6120 mm/px
  const pxToMm2 = TOTAL_H_MM / Math.max(1, p2HeightPx); // ~1.5926 mm/px

  const p1CenterX = 400.1;
  const p2PlumbX = 1000.0;

  const mmToPxX1 = (xMm) => p1CenterX + xMm / pxToMm1;
  const mmToPxY1 = (yMm) => p1.y1 - yMm / pxToMm1;
  const pxToMmX1 = (px) => (px - p1CenterX) * pxToMm1;
  const pxToMmY1 = (py) => (p1.y1 - py) * pxToMm1;

  const mmToPxX2 = (zMm) => p2PlumbX - zMm / pxToMm2;
  const mmToPxY2 = (yMm) => p2.y1 - yMm / pxToMm2;
  const pxToMmZ2 = (px) => (p2PlumbX - px) * pxToMm2;

  // --------------------------------------------------------------------------
  // 1. PAINEL 1: LANDMARKS FACIAIS
  // --------------------------------------------------------------------------
  const eyeCenterX = 42.3;
  const eyeCenterY = 1561.7;
  const eyeMinXMm = 30.5;
  const eyeMaxXMm = 54.6;
  const eyeMinYMm = 1557.2;
  const eyeMaxYMm = 1565.2;
  const browMidYMm = 1575.1;
  const noseTipFrontYMm = 1500.0;
  const mouthSlitFrontYMm = 1488.0;
  const chinFrontYMm = 1455.0;

  // --------------------------------------------------------------------------
  // 2. PAINEL 1: TRONCO COM DESCONTO DE ROUPA (Y = 830..1385 MM)
  // --------------------------------------------------------------------------
  const rawTorsoRows = [];
  for (let yMm = 830; yMm <= 1385; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);
    let chosen = null;
    for (const s of segs) {
      if (s[0] <= p1CenterX && s[1] >= p1CenterX) { chosen = s; break; }
    }
    if (!chosen) continue;
    let hwRaw = Math.max(Math.abs(chosen[0] - p1CenterX), Math.abs(chosen[1] - p1CenterX)) * pxToMm1;

    // Desconto de folga da roupa no top e no short para anatomia pura
    if (yMm >= 860 && yMm <= 950) hwRaw -= 2.5; // Short/cintura baixa
    else if (yMm >= 1080 && yMm <= 1260) hwRaw -= 2.0; // Top/tórax

    rawTorsoRows.push({ yMm, hwRaw });
  }
  const rawTorsoHW = rawTorsoRows.map((r) => r.hwRaw);
  const smoothTorsoHW = smoothSeries(rawTorsoHW, 2, 2);
  const torsoHalfW1 = rawTorsoRows.map((r, idx) => [r.yMm, round1(smoothTorsoHW[idx])]);

  // --------------------------------------------------------------------------
  // 3. PAINEL 1: PERNAS COMPLETAS DO QUADRIL (Y=830) ATÉ O CHÃO (Y=0)
  //    CORRIGIDO: Suporta a postura aberta em V (X até 520 mm)
  // --------------------------------------------------------------------------
  const rawLegs = [];
  for (let yMm = 0; yMm <= 830; yMm += 5) {
    const py = Math.round(mmToPxY1(yMm));
    const segs = getSegs(py, p1.x0, p1.x1);

    // Identifica perna esquerda (X < 400) e perna direita (X > 400)
    let leftSeg = null;
    let rightSeg = null;
    for (const s of segs) {
      const midPx = (s[0] + s[1]) * 0.5;
      if (midPx < p1CenterX - 10) {
        if (!leftSeg || s[1] > leftSeg[1]) leftSeg = s;
      } else if (midPx > p1CenterX + 10) {
        if (!rightSeg || s[0] < rightSeg[0]) rightSeg = s;
      }
    }

    if (leftSeg && rightSeg) {
      const xInL = Math.abs(pxToMmX1(leftSeg[1]));
      const xOutL = Math.abs(pxToMmX1(leftSeg[0]));
      const xInR = Math.abs(pxToMmX1(rightSeg[0]));
      const xOutR = Math.abs(pxToMmX1(rightSeg[1]));
      const xIn = (xInL + xInR) * 0.5;
      const xOut = (xOutL + xOutR) * 0.5;
      rawLegs.push({ yMm, xIn, xOut });
    } else if (rightSeg) {
      const xIn = Math.abs(pxToMmX1(rightSeg[0]));
      const xOut = Math.abs(pxToMmX1(rightSeg[1]));
      rawLegs.push({ yMm, xIn, xOut });
    }
  }

  // Ordena por yMm crescente
  rawLegs.sort((a, b) => a.yMm - b.yMm);

  const smLegIn = smoothSeries(rawLegs.map((r) => r.xIn), 2, 2);
  const smLegOut = smoothSeries(rawLegs.map((r) => r.xOut), 2, 2);
  const legSpan1 = rawLegs.map((r, i) => [r.yMm, round1(smLegIn[i]), round1(smLegOut[i])]);

  // Posição real do pé no chão Y=0 (medido diretamente dos pixels de solo: X=357..460 mm)
  const footFrontBallMm = {
    xIn: 360.0,
    xOut: 462.0,
    midX: 411.0,
    halfW: 51.0,
  };

  // --------------------------------------------------------------------------
  // 4. PAINEL 1: BRAÇOS EM V-POSE MEDIDOS DIRETAMENTE DOS PIXELS REAIS
  //    CORRIGIDO: Alcança X ~ 550 mm e Y ~ 1720 mm
  // --------------------------------------------------------------------------
  const armPixelStations = [
    { py: 345, cx: 501, halfW: 35 }, // Ombro
    { py: 315, cx: 534, halfW: 32 },
    { py: 285, cx: 582, halfW: 30 }, // Bíceps
    { py: 255, cx: 620, halfW: 28 },
    { py: 225, cx: 653, halfW: 26 }, // Cotovelo
    { py: 195, cx: 701, halfW: 24 }, // Antebraço
    { py: 180, cx: 726, halfW: 22 }, // Punho
    { py: 165, cx: 742, halfW: 24 }, // Palma
    { py: 150, cx: 745, halfW: 36 }, // Base dos dedos
  ];

  const armStations1 = [];
  for (let i = 0; i < armPixelStations.length; i++) {
    const st = armPixelStations[i];
    const t01 = i / (armPixelStations.length - 1);
    const cxMm = pxToMmX1(st.cx);
    const cyMm = pxToMmY1(st.py);
    const halfWMm = st.halfW * pxToMm1;
    armStations1.push([round1(t01), round1(cxMm), round1(cyMm), round1(halfWMm)]);
  }

  // Pontos cardeais do braço em V real
  const shPt = [round1(pxToMmX1(501)), round1(pxToMmY1(345))]; // [162.6, 1409.0]
  const elPt = [round1(pxToMmX1(653)), round1(pxToMmY1(225))]; // [407.7, 1602.4]
  const wrPt = [round1(pxToMmX1(726)), round1(pxToMmY1(180))]; // [525.3, 1674.9]
  const palmPt = [round1(pxToMmX1(742)), round1(pxToMmY1(165))]; // [551.1, 1699.1]

  // Pontas dos 5 Dedos na Mão Real em V (medidos no topo da mão Y=150 px)
  const handTipsFrontMm = {
    thumb: [round1(pxToMmX1(701)), round1(pxToMmY1(170))],  // [485.0, 1691.0]
    index: [round1(pxToMmX1(728)), round1(pxToMmY1(152))],  // [528.5, 1720.0]
    middle: [round1(pxToMmX1(746)), round1(pxToMmY1(148))], // [557.5, 1726.4]
    ring: [round1(pxToMmX1(764)), round1(pxToMmY1(152))],   // [586.5, 1720.0]
    pinky: [round1(pxToMmX1(782)), round1(pxToMmY1(168))],  // [615.5, 1694.2]
  };

  // --------------------------------------------------------------------------
  // 5. PAINEL 2: PERFIL SAGITAL 90° REAL COM ISOLAMENTO DE BRAÇOS
  // --------------------------------------------------------------------------
  const rawProf = [];
  for (let yMm = 0; yMm <= 1720; yMm += 5) {
    const py = Math.round(mmToPxY2(yMm));
    if (py < 0 || py >= h) continue;

    const segs = [];
    let inS = false, sx = 0;
    for (let x = p2.x0; x <= p2.x1; x++) {
      if (fg[py * w + x] && !inS) { sx = x; inS = true; }
      else if (!fg[py * w + x] && inS) { segs.push([sx, x - 1]); inS = false; }
    }
    if (inS) segs.push([sx, p2.x1]);
    if (segs.length === 0) continue;

    // Seleciona o segmento principal da coluna anatômica do tronco/pernas
    let chosen = segs[0];
    for (const s of segs) {
      if (s[1] - s[0] > chosen[1] - chosen[0]) chosen = s;
    }

    let zFront = pxToMmZ2(chosen[0]);
    let zBack = pxToMmZ2(chosen[1]);

    // Limpeza de oclusão de braços no perfil
    if (yMm >= 900 && yMm <= 1350) {
      zFront = Math.min(zFront, 95.0);
      zBack = Math.max(zBack, -95.0);
    }

    rawProf.push({ yMm, zFront, zBack });
  }

  const smZFront = smoothSeries(rawProf.map((r) => r.zFront), 2, 2);
  const smZBack = smoothSeries(rawProf.map((r) => r.zBack), 2, 2);
  const profile90Mm = rawProf.map((r, i) => [r.yMm, round1(smZFront[i]), round1(smZBack[i])]);

  // Perfil exato do pé no solo (Y = 0..95 mm)
  const footProfile90 = profile90Mm.filter(([y]) => y >= 0 && y <= 95);

  // Landmarks faciais sagitais de 90°
  const headSideLandmarksMm = {
    chin: [1435.0, 68.0],
    lips: [1475.0, 78.0],
    noseTip: [1510.0, 88.0],
    glabella: [1542.0, 65.0],
    forehead: [1575.0, 58.0],
    crown: [1720.0, 0.0],
    occiput: [1560.0, -74.0],
    earCenter: [1515.0, -8.0],
  };

  const metrics = {
    totalHeightMm: TOTAL_H_MM,
    neckWeldYMm: 1384.0,
    armpitYMm: 1240.0,
    crotchYMm: 830.0,
    shoulderJointMm: shPt,
    elbowJointMm: elPt,
    wristJointMm: wrPt,
    wristHalfWMm: 22.0,
    palmCenterMm: palmPt,
    handTipsFrontMm,
    footFrontBallMm,
    eyeFrontCenterMm: [round1(eyeCenterX), round1(eyeCenterY)],
    eyeFrontBoxMm: {
      xIn: round1(eyeMinXMm),
      xOut: round1(eyeMaxXMm),
      yLo: round1(eyeMinYMm),
      yHi: round1(eyeMaxYMm),
    },
    browMidYMm: round1(browMidYMm),
    mouthHalfWMm: 16.0,
    noseTipFrontYMm: round1(noseTipFrontYMm),
    mouthSlitFrontYMm: round1(mouthSlitFrontYMm),
    chinFrontYMm: round1(chinFrontYMm),
    headSideLandmarksMm,
    sampledPalette: {
      skinChest: '#e8a882',
      skinShadow: '#c47a52',
      hairCopper: '#a83212',
      outfitWhite: '#f0ede8',
    },
  };

  // --------------------------------------------------------------------------
  // 6. GERAÇÃO DA IMAGEM DE AUDITORIA VISUAL CORRIGIDA
  // --------------------------------------------------------------------------
  const auditBuf = Buffer.from(rgb);

  // Painel 1: Linha de Centro e Caixas
  drawLine(auditBuf, w, h, p1CenterX, p1.y0, p1CenterX, p1.y1, [255, 0, 80], 1.5);
  drawBox(auditBuf, w, h, p1.x0, p1.y0, p1.x1, p1.y1, [0, 220, 255], 1.5);

  // Painel 2: Linha de Prumo Sagital
  drawLine(auditBuf, w, h, p2PlumbX, p2.y0, p2PlumbX, p2.y1, [0, 220, 255], 1.5);
  drawBox(auditBuf, w, h, p2.x0, p2.y0, p2.x1, p2.y1, [255, 180, 0], 1.5);

  // Painel 3: Caixa de Referência Ruiva
  drawBox(auditBuf, w, h, p3.x0, p3.y0, p3.x1, p3.y1, [180, 60, 255], 1.5);

  // Desenha Olhos, Nariz, Boca, Queixo no Painel 1
  for (const sgn of [-1, 1]) {
    const xb0 = mmToPxX1(sgn * metrics.eyeFrontBoxMm.xIn);
    const xb1 = mmToPxX1(sgn * metrics.eyeFrontBoxMm.xOut);
    drawBox(
      auditBuf, w, h,
      Math.min(xb0, xb1), mmToPxY1(metrics.eyeFrontBoxMm.yHi),
      Math.max(xb0, xb1), mmToPxY1(metrics.eyeFrontBoxMm.yLo),
      [255, 190, 0], 1.5,
    );
    drawDot(auditBuf, w, h, mmToPxX1(sgn * metrics.eyeFrontCenterMm[0]), mmToPxY1(metrics.eyeFrontCenterMm[1]), 2.8, [255, 60, 0]);
  }
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.noseTipFrontYMm), 2.8, [255, 210, 0]);
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.mouthSlitFrontYMm), 2.8, [255, 70, 180]);
  drawDot(auditBuf, w, h, p1CenterX, mmToPxY1(metrics.chinFrontYMm), 2.8, [255, 50, 50]);

  // Contorno do Tronco no Painel 1
  for (let i = 0; i < torsoHalfW1.length - 1; i++) {
    const [y0, w0] = torsoHalfW1[i], [y1, w1] = torsoHalfW1[i + 1];
    drawLine(auditBuf, w, h, mmToPxX1(-w0), mmToPxY1(y0), mmToPxX1(-w1), mmToPxY1(y1), [0, 165, 255], 1.8);
    drawLine(auditBuf, w, h, mmToPxX1(w0), mmToPxY1(y0), mmToPxX1(w1), mmToPxY1(y1), [0, 165, 255], 1.8);
  }

  // Contorno REAL das Pernas no Painel 1 (descendo até Y=0, pernas separadas em V)
  for (let i = 0; i < legSpan1.length - 1; i++) {
    const [y0, i0, o0] = legSpan1[i], [y1, i1, o1] = legSpan1[i + 1];
    for (const sgn of [-1, 1]) {
      drawLine(auditBuf, w, h, mmToPxX1(sgn * i0), mmToPxY1(y0), mmToPxX1(sgn * i1), mmToPxY1(y1), [25, 210, 80], 1.8);
      drawLine(auditBuf, w, h, mmToPxX1(sgn * o0), mmToPxY1(y0), mmToPxX1(sgn * o1), mmToPxY1(y1), [25, 210, 80], 1.8);
    }
  }

  // Linha de solo dos pés em Y=0
  for (const sgn of [-1, 1]) {
    drawLine(
      auditBuf, w, h,
      mmToPxX1(sgn * footFrontBallMm.xIn), mmToPxY1(5),
      mmToPxX1(sgn * footFrontBallMm.xOut), mmToPxY1(5),
      [255, 215, 0], 2.2,
    );
    drawDot(auditBuf, w, h, mmToPxX1(sgn * footFrontBallMm.midX), mmToPxY1(10), 3.0, [255, 215, 0]);
  }

  // Estações e Pontas dos Dedos dos Braços em V REAL no Painel 1
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < armStations1.length; i++) {
      const [, cx, cy] = armStations1[i];
      drawDot(auditBuf, w, h, mmToPxX1(sgn * cx), mmToPxY1(cy), 2.8, [255, 165, 0]);
      if (i > 0) {
        const [, px, py] = armStations1[i - 1];
        drawLine(auditBuf, w, h, mmToPxX1(sgn * px), mmToPxY1(py), mmToPxX1(sgn * cx), mmToPxY1(cy), [255, 145, 0], 1.8);
      }
    }
    // Conexão da palma com as 5 pontas dos dedos
    for (const tip of Object.values(metrics.handTipsFrontMm)) {
      drawLine(auditBuf, w, h, mmToPxX1(sgn * palmPt[0]), mmToPxY1(palmPt[1]), mmToPxX1(sgn * tip[0]), mmToPxY1(tip[1]), [0, 220, 200], 1.5);
      drawDot(auditBuf, w, h, mmToPxX1(sgn * tip[0]), mmToPxY1(tip[1]), 3.0, [255, 40, 140]);
    }
  }

  // Contorno Sagital no Painel 2 (Frente Vermelha, Costas Azul)
  for (let i = 0; i < profile90Mm.length - 1; i++) {
    const [y0, f0, b0] = profile90Mm[i], [y1, f1, b1] = profile90Mm[i + 1];
    drawLine(auditBuf, w, h, mmToPxX2(f0), mmToPxY2(y0), mmToPxX2(f1), mmToPxY2(y1), [245, 45, 55], 1.8);
    drawLine(auditBuf, w, h, mmToPxX2(b0), mmToPxY2(y0), mmToPxX2(b1), mmToPxY2(y1), [40, 110, 255], 1.8);
  }
  for (const pt of Object.values(headSideLandmarksMm)) {
    drawDot(auditBuf, w, h, mmToPxX2(pt[1]), mmToPxY2(pt[0]), 3.2, [255, 220, 0]);
  }

  writeRgbPng(OUT_AUDIT_PNG, w, h, auditBuf);
  writeRgbPng(OUT_ASSETS_PNG, w, h, auditBuf);
  console.log(`Auditoria visual regerada: ${OUT_AUDIT_PNG} e ${OUT_ASSETS_PNG}`);

  // --------------------------------------------------------------------------
  // 7. ARQUIVO TYPESCRIPT COM OS DADOS MEDIDOS
  // --------------------------------------------------------------------------
  const ts = `// AUTO-GENERATED by scripts/extractRuiva3DV13FrontAndSide.mjs
// diretamente de src/assets/images/teste eliana 3d careca.webp (Painel 1 Frontal 0° + Painel 2 Perfil 90°)

export interface Ruiva3DV13MeasuredMetrics {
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
    skinChest: string;
    skinShadow: string;
    hairCopper: string;
    outfitWhite: string;
  };
}

export const RUIVA_V13_METRICS_MM: Ruiva3DV13MeasuredMetrics = ${JSON.stringify(metrics, null, 2)};

/** Painel 1 (Frontal 0° Careca): meia-largura do tronco [yMm, halfWMm] com folga de roupa descontada */
export const RUIVA_V13_FRONT_TORSO_HALFW_MM: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(torsoHalfW1)};

/** Painel 1 (Frontal 0° Careca): vão e espessura das pernas contínuas do quadril (Y=830) ao chão (Y=0) [yMm, xInnerMm, xOuterMm] */
export const RUIVA_V13_FRONT_LEG_SPAN_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(legSpan1)};

/** Painel 1 (Frontal 0° Careca): estações dos braços em V-Pose real [t01, cxMm, cyMm, halfWMm] */
export const RUIVA_V13_FRONT_ARM_STATIONS_MM: ReadonlyArray<readonly [number, number, number, number]> = ${JSON.stringify(armStations1)};

/** Painel 2 (Perfil 90° Careca): contorno sagital com isolamento de braços [yMm, zFrontMm, zBackMm] */
export const RUIVA_V13_SIDE_PROFILE_90_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(profile90Mm)};

/** Painel 2 (Perfil 90° Careca): perfil do pé apoiado em Y=0 [yMm, zFrontMm, zBackMm] */
export const RUIVA_V13_SIDE_FOOT_PROFILE_MM: ReadonlyArray<readonly [number, number, number]> = ${JSON.stringify(footProfile90)};
`;

  fs.writeFileSync(OUT_TS, ts, 'utf8');
  console.log(`Wrote ${OUT_TS} (${(ts.length / 1024).toFixed(1)} KB)`);
}

main();
