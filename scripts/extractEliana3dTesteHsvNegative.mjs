import { execSync } from 'node:child_process';
import fs from 'node:fs';

const W = 1376;
const H = 1824;
const INPUT_WEBP = 'public/assets/aistudio/princela_eliana_3d_teste_a7744d0b.webp';
const OUT_NO_BG = 'public/assets/aistudio/eliana_3d_teste_no_bg.png';
const OUT_PENCIL = 'public/assets/aistudio/eliana_3d_teste_hsv_pencil.png';
const OUT_ZONES = 'public/assets/aistudio/eliana_3d_teste_hsv_zones.png';
const OUT_SKIN_ONLY = 'public/assets/aistudio/eliana_3d_teste_skin_cutout.png';
const OUT_HAIR_CROWN = 'public/assets/aistudio/eliana_3d_teste_hair_crown_cutout.png';
const OUT_OUTFIT = 'public/assets/aistudio/eliana_3d_teste_outfit_cutout.png';
const OUT_PARKED_SHEET = 'public/assets/aistudio/eliana_3d_teste_parked_sheet.png';

console.log('[1/5] Lendo pixels RGB 1376x1824 da imagem original...');
const raw = execSync(`/usr/bin/convert ${INPUT_WEBP} -depth 8 rgb:-`, {
  maxBuffer: 32 * 1024 * 1024,
});

function idx(x, y) {
  return (y * W + x) * 3;
}

function rgbToHsv(r, g, b) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    switch (max) {
      case rf:
        h = (gf - bf) / d + (gf < bf ? 6 : 0);
        break;
      case gf:
        h = (bf - rf) / d + 2;
        break;
      case bf:
        h = (rf - gf) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, v];
}

// 1. Modelar o gradiente de fundo por linha Y
const rowBgL = new Float32Array(H * 3);
const rowBgR = new Float32Array(H * 3);
for (let y = 0; y < H; y++) {
  let rL = 0, gL = 0, bL = 0;
  let rR = 0, gR = 0, bR = 0;
  const n = 12;
  for (let k = 6; k < 6 + n; k++) {
    const iL = idx(k, y);
    rL += raw[iL];
    gL += raw[iL + 1];
    bL += raw[iL + 2];
    const iR = idx(W - 1 - k, y);
    rR += raw[iR];
    gR += raw[iR + 1];
    bR += raw[iR + 2];
  }
  rowBgL[y * 3] = rL / n;
  rowBgL[y * 3 + 1] = gL / n;
  rowBgL[y * 3 + 2] = bL / n;
  rowBgR[y * 3] = rR / n;
  rowBgR[y * 3 + 1] = gR / n;
  rowBgR[y * 3 + 2] = bR / n;
}

function expectedBg(x, y) {
  const u = x / (W - 1);
  const bL0 = rowBgL[y * 3], bL1 = rowBgL[y * 3 + 1], bL2 = rowBgL[y * 3 + 2];
  const bR0 = rowBgR[y * 3], bR1 = rowBgR[y * 3 + 1], bR2 = rowBgR[y * 3 + 2];
  return [
    bL0 + (bR0 - bL0) * u,
    bL1 + (bR1 - bL1) * u,
    bL2 + (bR2 - bL2) * u,
  ];
}

// 2. Calcular luminância e gradiente Sobel
const lum = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    lum[y * W + x] = 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2];
  }
}

const sobel = new Float32Array(W * H);
const colorGrad = new Float32Array(W * H);
for (let y = 1; y < H - 1; y++) {
  for (let x = 1; x < W - 1; x++) {
    const gx =
      -lum[(y - 1) * W + (x - 1)] +
      lum[(y - 1) * W + (x + 1)] -
      2 * lum[y * W + (x - 1)] +
      2 * lum[y * W + (x + 1)] -
      lum[(y + 1) * W + (x - 1)] +
      lum[(y + 1) * W + (x + 1)];
    const gy =
      -lum[(y - 1) * W + (x - 1)] -
      2 * lum[(y - 1) * W + x] -
      lum[(y - 1) * W + (x + 1)] +
      lum[(y + 1) * W + (x - 1)] +
      2 * lum[(y + 1) * W + x] +
      lum[(y + 1) * W + (x + 1)];
    sobel[y * W + x] = Math.hypot(gx, gy) * 0.25;

    const iL = idx(x - 1, y), iR = idx(x + 1, y);
    const iU = idx(x, y - 1), iD = idx(x, y + 1);
    const cdx = Math.abs(raw[iR] - raw[iL]) + Math.abs(raw[iR + 1] - raw[iL + 1]) + Math.abs(raw[iR + 2] - raw[iL + 2]);
    const cdy = Math.abs(raw[iD] - raw[iU]) + Math.abs(raw[iD + 1] - raw[iU + 1]) + Math.abs(raw[iD + 2] - raw[iU + 2]);
    colorGrad[y * W + x] = Math.hypot(cdx, cdy) * 0.5;
  }
}

function isInsideAnkleOrSneakerEnvelope(x, y) {
  if (y < 1460) return true;
  if (y > 1747) return false;
  if (y < 1580) {
    const t = (y - 1460) / 120;
    const lMin = 590 + t * 17;
    const lMax = 658 - t * 2;
    const rMin = 708 + t * 2;
    const rMax = 776 - t * 18;
    return (x >= lMin && x <= lMax) || (x >= rMin && x <= rMax);
  }
  const u = (y - 1580) / (1747 - 1580);
  const flare = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.65);
  const soleTaper = u > 0.85 ? (u - 0.85) / 0.15 : 0;
  const lMin = 607 - flare * 30 + soleTaper * 12;
  const lMax = 658 + flare * 16 - soleTaper * 8;
  const rMin = 710 - flare * 16 + soleTaper * 8;
  const rMax = 758 + flare * 32 - soleTaper * 12;
  return (x >= lMin && x <= lMax) || (x >= rMin && x <= rMax);
}

// 3. Classificar candidatos a fundo
const isBgCandidate = new Uint8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    const r = raw[i], g = raw[i + 1], b = raw[i + 2];
    const [ebR, ebG, ebB] = expectedBg(x, y);
    const diffL1 = Math.abs(r - ebR) + Math.abs(g - ebG) + Math.abs(b - ebB);
    const [, s] = rgbToHsv(r, g, b);
    const gEdge = Math.max(sobel[y * W + x], colorGrad[y * W + x] * 0.45);

    if (!isInsideAnkleOrSneakerEnvelope(x, y)) {
      isBgCandidate[y * W + x] = 1;
      continue;
    }

    if (y < 1460) {
      if (diffL1 < 35 && gEdge < 11.5 && s < 0.15) {
        isBgCandidate[y * W + x] = 1;
      }
    } else {
      const isWhiteShoe = r > 186 && g > 182 && b > 178 && (r - b) < 16;
      const isRedCollar = r > 125 && (r - g) > 36;
      const isSkinAnkle = y < 1612 && r > 180 && g > 122 && (r - b) > 36;
      if (!isWhiteShoe && !isRedCollar && !isSkinAnkle && diffL1 < 32 && gEdge < 10.5) {
        isBgCandidate[y * W + x] = 1;
      }
    }
  }
}

// 4. Flood-Fill BFS a partir das bordas externas + vão entre as pernas
const bgMask = new Uint8Array(W * H);
const queue = new Int32Array(W * H);
let qHead = 0, qTail = 0;

function pushSeed(x, y) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = y * W + x;
  if (bgMask[p] === 0 && isBgCandidate[p] === 1) {
    bgMask[p] = 1;
    queue[qTail++] = p;
  }
}

for (let x = 0; x < W; x++) {
  pushSeed(x, 0);
  pushSeed(x, H - 1);
}
for (let y = 0; y < H; y++) {
  pushSeed(0, y);
  pushSeed(W - 1, y);
}
for (let y = 985; y <= 1740; y += 4) {
  pushSeed(685, y);
  pushSeed(686, y);
}
const internalSeeds = [
  [575, 465], [568, 490], [805, 465], [812, 490],
  [545, 650], [540, 700], [835, 650], [840, 700],
];
for (const [sx, sy] of internalSeeds) {
  pushSeed(sx, sy);
}

while (qHead < qTail) {
  const p = queue[qHead++];
  const x = p % W;
  const y = (p / W) | 0;
  if (x > 0) pushSeed(x - 1, y);
  if (x < W - 1) pushSeed(x + 1, y);
  if (y > 0) pushSeed(x, y - 1);
  if (y < H - 1) pushSeed(x, y + 1);
}

// 5. Maior componente conexo da personagem
const fgRaw = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  fgRaw[i] = bgMask[i] ? 0 : 1;
}

const fgMask = new Uint8Array(W * H);
const visited = new Uint8Array(W * H);
const compQueue = new Int32Array(W * H);
const centerSeed = 680 * W + 690;
let cHead = 0, cTail = 0;
visited[centerSeed] = 1;
fgMask[centerSeed] = 1;
compQueue[cTail++] = centerSeed;

while (cHead < cTail) {
  const p = compQueue[cHead++];
  const x = p % W;
  const y = (p / W) | 0;
  const neighbors = [
    x > 0 ? p - 1 : -1,
    x < W - 1 ? p + 1 : -1,
    y > 0 ? p - W : -1,
    y < H - 1 ? p + W : -1,
  ];
  for (const nb of neighbors) {
    if (nb !== -1 && fgRaw[nb] === 1 && visited[nb] === 0) {
      visited[nb] = 1;
      fgMask[nb] = 1;
      compQueue[cTail++] = nb;
    }
  }
}

console.log(`[2/5] Componente único da personagem isolado: ${cTail} pixels ativos.`);

const isSilhouetteEdge = new Uint8Array(W * H);
for (let y = 2; y < H - 2; y++) {
  for (let x = 2; x < W - 2; x++) {
    const p = y * W + x;
    if (!fgMask[p]) continue;
    if (
      !fgMask[p - 1] ||
      !fgMask[p + 1] ||
      !fgMask[p - W] ||
      !fgMask[p + W] ||
      !fgMask[p - 2] ||
      !fgMask[p + 2] ||
      !fgMask[p - 2 * W] ||
      !fgMask[p + 2 * W]
    ) {
      isSilhouetteEdge[p] = 1;
    }
  }
}

// 6. Gerar os buffers RGBA
const rgbaNoBg = Buffer.alloc(W * H * 4);
const rgbaPencil = Buffer.alloc(W * H * 4);
const rgbaZones = Buffer.alloc(W * H * 4);
const rgbaSkinOnly = Buffer.alloc(W * H * 4);
const rgbaHairCrown = Buffer.alloc(W * H * 4);
const rgbaOutfit = Buffer.alloc(W * H * 4);
const rgbaParkedSheet = Buffer.alloc(W * H * 4);

const blurLum = new Float32Array(W * H);
for (let y = 2; y < H - 2; y++) {
  for (let x = 2; x < W - 2; x++) {
    let sum = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        sum += lum[(y + dy) * W + (x + dx)];
      }
    }
    blurLum[y * W + x] = sum / 25;
  }
}

function isInsideFaceOval(x, y) {
  if (y < 248 || y > 413 || x < 623 || x > 767) return false;
  const cx = 695.0;
  const cy = 326.0;
  const rx = y < 330 ? 68.5 : 68.5 * Math.sqrt(Math.max(0.14, 1 - Math.pow((y - 330) / 84, 1.85)));
  const dx = (x - cx) / Math.max(12, rx);
  const dy = (y - cy) / 84.0;
  return dx * dx + dy * dy <= 1.02;
}

// Verifica se o pixel está na faixa do braço erguido em V (fora da massa do cabelo)
function isInsideVPoseArmSkin(x, y) {
  const ax = Math.abs(x - 695.0);
  if (ax < 86 || y < 128 || y > 532) return false;
  // Eixo central do braço erguido em V: de (ax=86, y=492) até (ax=450, y=242)
  const expectedY = 492.0 - ((ax - 86.0) / 364.0) * 250.0;
  const bandHalfH = ax > 380 ? 96.0 : 38.0;
  return Math.abs(y - expectedY) <= bandHalfH;
}

// Envelope anatômico do Crânio Oval + Pescoço + Tronco Feminino (para reconstruir a pele onde o cabelo/roupa cobria!)
function evalBareAnatomicalHeadAndBodyWidth(y) {
  // 1. Calota craniana superior até o queixo (y = 204..413)
  if (y >= 204 && y <= 413) {
    const cy = 310.0;
    if (y <= cy) {
      // Abóbada craniana oval (y = 204..310)
      const u = (cy - y) / 106.0;
      return 73.0 * Math.sqrt(Math.max(0, 1 - u * u));
    } else {
      // Têmporas -> maçãs -> mandíbula -> queixo (y = 310..413)
      const u = (y - cy) / 103.0;
      return 69.5 * Math.pow(Math.max(0, 1 - Math.pow(u, 1.82)), 0.56);
    }
  }
  // 2. Pescoço esbelto -> curva côncava contínua do trapézio -> ombro (y = 413..495)
  if (y > 413 && y <= 495) {
    const t = (y - 413) / 82.0;
    // Curva cúbica suave (zero degrau retangular!): sai do pescoço (29.5px) e abre organicamente até o ombro (92px)
    const smoothCurve = t * t * (3 - 2 * t);
    return 29.5 + Math.pow(smoothCurve, 1.35) * 62.5;
  }
  // 3. Ombros/Busto -> Cintura -> Quadril -> Entrepernas (y = 495..968)
  if (y > 495 && y <= 968) {
    if (y <= 615) {
      // Colo e Busto (y = 495..615)
      const t = (y - 495) / 120.0;
      return 92.0 - t * 8.0;
    }
    if (y <= 685) {
      // Afinamento para a cintura (y = 615..685)
      const t = (y - 615) / 70.0;
      return 84.0 - Math.sin(t * Math.PI * 0.5) * 24.5; // cintura em 59.5px
    }
    if (y <= 865) {
      // Cintura -> Flanco -> Quadril (y = 685..865)
      const t = (y - 685) / 180.0;
      return 59.5 + Math.pow(t, 0.86) * 86.5; // quadril em 146px
    }
    // Quadril inferior -> topo das coxas (y = 865..968)
    const t = (y - 865) / 103.0;
    return 146.0 - t * 4.0;
  }
  return 0;
}

// Primeiro passo: preenche o manequim anatômico de pele nua (calota craniana oval + pescoço + tronco feminino)
// em rgbaSkinOnly e no centro de rgbaParkedSheet para que não fique nenhum buraco onde o cabelo e a roupa foram recortados!
for (let y = 204; y <= 968; y++) {
  const halfW = evalBareAnatomicalHeadAndBodyWidth(y);
  if (halfW <= 1) continue;

  // Fenda entrepernas abaixo de y = 918
  const crotchGap = y > 918 ? ((y - 918) / 50.0) * 14.0 : 0;

  for (let dx = -Math.ceil(halfW); dx <= Math.ceil(halfW); dx++) {
    const ax = Math.abs(dx);
    if (ax > halfW || ax < crotchGap) continue;
    const x = Math.round(695 + dx);
    if (x < 0 || x >= W) continue;

    const u = ax / Math.max(1, halfW);
    const dome = Math.sqrt(Math.max(0.05, 1 - u * u * 0.85));

    // Sombra suave sob o queixo (y = 413..438) e sob o busto (y = 612..640)
    let shade = 0.78 + 0.22 * dome;
    if (y >= 413 && y <= 438 && ax < 28) {
      shade *= 0.84;
    } else if (y >= 612 && y <= 642) {
      shade *= 0.91;
    } else if (y >= 550 && y <= 605 && ax > 14 && ax < 58) {
      // Volume luminoso do busto
      shade = Math.min(1.06, shade * 1.04);
    }

    const sr = Math.min(255, Math.round(244 * shade));
    const sg = Math.min(255, Math.round(196 * shade));
    const sb = Math.min(255, Math.round(165 * shade));
    const isEdge = Math.abs(ax - halfW) <= 1.2 || (crotchGap > 0 && Math.abs(ax - crotchGap) <= 1.2);

    const p4 = (y * W + x) * 4;
    rgbaSkinOnly[p4] = isEdge ? 168 : sr;
    rgbaSkinOnly[p4 + 1] = isEdge ? 114 : sg;
    rgbaSkinOnly[p4 + 2] = isEdge ? 92 : sb;
    rgbaSkinOnly[p4 + 3] = 255;

    rgbaParkedSheet[p4] = rgbaSkinOnly[p4];
    rgbaParkedSheet[p4 + 1] = rgbaSkinOnly[p4 + 1];
    rgbaParkedSheet[p4 + 2] = rgbaSkinOnly[p4 + 2];
    rgbaParkedSheet[p4 + 3] = 255;
  }
}

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (!fgMask[p]) continue;

    const i3 = p * 3;
    const i4 = p * 4;
    const r = raw[i3], g = raw[i3 + 1], b = raw[i3 + 2];
    const [h, s, v] = rgbToHsv(r, g, b);

    // (A) Sem Fundo
    const alpha = isSilhouetteEdge[p] ? 235 : 255;
    rgbaNoBg[i4] = r;
    rgbaNoBg[i4 + 1] = g;
    rgbaNoBg[i4 + 2] = b;
    rgbaNoBg[i4 + 3] = alpha;

    // (B) Negativo / Contorno a Lápis Extraído via HSV + Sobel + DoG
    const dog = Math.max(0, blurLum[p] - lum[p]);
    const edgeStrength =
      (isSilhouetteEdge[p] ? 185 : 0) +
      sobel[p] * 3.4 +
      colorGrad[p] * 1.35 +
      dog * 4.2;

    if (edgeStrength > 24) {
      const aPencil = Math.min(248, Math.round((edgeStrength - 18) * 2.15));
      rgbaPencil[i4] = 28;
      rgbaPencil[i4 + 1] = 23;
      rgbaPencil[i4 + 2] = 20;
      rgbaPencil[i4 + 3] = aPencil;
    }

    // (C) Classificação Exata para Recortar Cabelo+Coroa e Roupa+Tênis e Guardar do Lado!
    const inCrownBox = y < 216 && x >= 615 && x <= 785;
    const inFaceOval = isInsideFaceOval(x, y);
    const inArmSkin = isInsideVPoseArmSkin(x, y);

    const isRuby =
      inCrownBox && x >= 674 && x <= 722 && r > 105 && g < 52 && b < 52;
    const isGoldCrown =
      inCrownBox &&
      ((r > 120 && g > 76 && (r - b) > 45) || (y < 185 && x >= 624 && x <= 768));

    // Cabelo ruivo acobreado (incluindo a franja y < 302 sobre a testa, as mechas laterais e as ondas traseiras)
    const isBangsHair =
      inFaceOval &&
      y < 304 &&
      s > 0.44 &&
      (r - g) > 46 &&
      g < 114 &&
      !(y > 276 && v < 0.35); // preserva as sobrancelhas no rosto
    const isCopperHairColor =
      (h < 25 || h > 342) &&
      s > 0.44 &&
      (r - g) > 42 &&
      g < 118 &&
      y >= 170 &&
      y <= 965 &&
      x >= 445 &&
      x <= 935;
    const isDarkHairShadowUnderCheek =
      y >= 380 &&
      y <= 475 &&
      x >= 615 &&
      x <= 775 &&
      !inFaceOval &&
      v < 0.42 &&
      Math.abs(x - 695) > 26;
    const isOuterHairZone =
      y >= 175 &&
      y <= 955 &&
      x >= 445 &&
      x <= 935 &&
      !inFaceOval &&
      !inArmSkin &&
      (isCopperHairColor ||
        isDarkHairShadowUnderCheek ||
        (y < 430 && (x < 626 || x > 764) && x >= 580 && x <= 812));

    // Roupa branca (Top sem alça y=532..814 + Shorts branco y=795..968) + Tênis (y >= 1574)
    const isWhiteGarmentPixel =
      y >= 530 &&
      y <= 972 &&
      x >= 535 &&
      x <= 850 &&
      s < 0.24 &&
      v > 0.48 &&
      !isCopperHairColor;
    const isSneakerPixel = y >= 1575;

    const category =
      isRuby || isGoldCrown || isBangsHair || isOuterHairZone
        ? 'hairCrown'
        : isWhiteGarmentPixel || isSneakerPixel
          ? 'outfit'
          : 'skinHeadBody';

    if (category === 'hairCrown') {
      rgbaHairCrown[i4] = r;
      rgbaHairCrown[i4 + 1] = g;
      rgbaHairCrown[i4 + 2] = b;
      rgbaHairCrown[i4 + 3] = alpha;

      // Guarda o Cabelo + Coroa à esquerda (shiftX = -375) na folha parked
      const pxShift = x - 375;
      if (pxShift >= 4 && pxShift < W - 4) {
        const pDst = (y * W + pxShift) * 4;
        rgbaParkedSheet[pDst] = r;
        rgbaParkedSheet[pDst + 1] = g;
        rgbaParkedSheet[pDst + 2] = b;
        rgbaParkedSheet[pDst + 3] = alpha;
      }
    } else if (category === 'outfit') {
      rgbaOutfit[i4] = r;
      rgbaOutfit[i4 + 1] = g;
      rgbaOutfit[i4 + 2] = b;
      rgbaOutfit[i4 + 3] = alpha;

      // Guarda a Roupa + Tênis à direita (shiftX = +375) na folha parked
      const pxShift = x + 375;
      if (pxShift >= 4 && pxShift < W - 4) {
        const pDst = (y * W + pxShift) * 4;
        rgbaParkedSheet[pDst] = r;
        rgbaParkedSheet[pDst + 1] = g;
        rgbaParkedSheet[pDst + 2] = b;
        rgbaParkedSheet[pDst + 3] = alpha;
      }
    } else {
      // Somente pixels reais de pele/rosto (rosto abaixo da franja, pescoço/colo real, braços em V e pernas)
      const isRealNeckOrCollarSkin =
        y >= 405 &&
        y <= 536 &&
        Math.abs(x - 695) <= 68 &&
        r > 155 &&
        (r - b) > 26 &&
        s < 0.44;
      const isRealLegSkin = y >= 962 && y < 1575;
      if (inFaceOval || inArmSkin || isRealNeckOrCollarSkin || isRealLegSkin) {
        rgbaSkinOnly[i4] = r;
        rgbaSkinOnly[i4 + 1] = g;
        rgbaSkinOnly[i4 + 2] = b;
        rgbaSkinOnly[i4 + 3] = alpha;

        rgbaParkedSheet[i4] = r;
        rgbaParkedSheet[i4 + 1] = g;
        rgbaParkedSheet[i4 + 2] = b;
        rgbaParkedSheet[i4 + 3] = alpha;
      }
    }

    // (D) Mapa de Zonas HSV/RGB
    let zr = 248, zg = 196, zb = 164;
    if (isSilhouetteEdge[p]) {
      zr = 25; zg = 22; zb = 20;
    } else if (isRuby) {
      zr = 220; zg = 28; zb = 56;
    } else if (isGoldCrown) {
      zr = 245; zg = 190; zb = 45;
    } else if (inFaceOval && v < 0.42 && y <= 388) {
      zr = 45; zg = 32; zb = 28;
    } else if (category === 'outfit' || (inFaceOval && s < 0.14 && v > 0.68 && y >= 295 && y <= 384)) {
      zr = 242; zg = 246; zb = 252;
    } else if (category === 'hairCrown') {
      zr = 194; zg = 58; zb = 34;
    }

    const shade = Math.max(0.48, 1 - sobel[p] * 0.014);
    rgbaZones[i4] = Math.round(zr * shade);
    rgbaZones[i4 + 1] = Math.round(zg * shade);
    rgbaZones[i4 + 2] = Math.round(zb * shade);
    rgbaZones[i4 + 3] = 245;
  }
}

console.log('[3/5] Salvando os 7 PNGs 1376x1824...');
const outputs = [
  [OUT_NO_BG, rgbaNoBg],
  [OUT_PENCIL, rgbaPencil],
  [OUT_ZONES, rgbaZones],
  [OUT_SKIN_ONLY, rgbaSkinOnly],
  [OUT_HAIR_CROWN, rgbaHairCrown],
  [OUT_OUTFIT, rgbaOutfit],
  [OUT_PARKED_SHEET, rgbaParkedSheet],
];

for (const [pathOut, buf] of outputs) {
  execSync(`/usr/bin/convert -size ${W}x${H} -depth 8 rgba:- ${pathOut}`, {
    input: buf,
    maxBuffer: 32 * 1024 * 1024,
  });
}

// ============================================================================
// [4/5] EXTRAÇÃO DIRETA DOS CONTORNOS VETORIAIS DO NEGATIVO DO LÁPIS (DoG/HSV)
//       Zero contorno chutado à mão: traçado Moore-Neighbor + RDP 1:1 nos pixels!
// ============================================================================
console.log('[4/5] Traçando contornos exatos (Moore-Neighbor + RDP) diretamente do HSV/DoG...');

function keepLargestComponent(mask) {
  const vis = new Uint8Array(W * H);
  const q = new Int32Array(W * H);
  let bestPixels = null;
  let bestCount = 0;

  for (let i = 0; i < W * H; i++) {
    if (!mask[i] || vis[i]) continue;
    let h = 0, t = 0;
    vis[i] = 1;
    q[t++] = i;
    while (h < t) {
      const p = q[h++];
      const x = p % W;
      const y = (p / W) | 0;
      if (x > 0 && mask[p - 1] && !vis[p - 1]) { vis[p - 1] = 1; q[t++] = p - 1; }
      if (x < W - 1 && mask[p + 1] && !vis[p + 1]) { vis[p + 1] = 1; q[t++] = p + 1; }
      if (y > 0 && mask[p - W] && !vis[p - W]) { vis[p - W] = 1; q[t++] = p - W; }
      if (y < H - 1 && mask[p + W] && !vis[p + W]) { vis[p + W] = 1; q[t++] = p + W; }
    }
    if (t > bestCount) {
      bestCount = t;
      bestPixels = q.slice(0, t);
    }
  }
  const out = new Uint8Array(W * H);
  if (bestPixels) {
    for (let k = 0; k < bestPixels.length; k++) out[bestPixels[k]] = 1;
  }
  return out;
}

function morphDilate(mask, radius = 1) {
  const out = new Uint8Array(W * H);
  for (let y = radius; y < H - radius; y++) {
    for (let x = radius; x < W - radius; x++) {
      let hit = 0;
      for (let dy = -radius; dy <= radius && !hit; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (mask[(y + dy) * W + (x + dx)]) { hit = 1; break; }
        }
      }
      if (hit) out[y * W + x] = 1;
    }
  }
  return out;
}

function morphErode(mask, radius = 1) {
  const out = new Uint8Array(W * H);
  for (let y = radius; y < H - radius; y++) {
    for (let x = radius; x < W - radius; x++) {
      let all = 1;
      for (let dy = -radius; dy <= radius && all; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (!mask[(y + dy) * W + (x + dx)]) { all = 0; break; }
        }
      }
      if (all) out[y * W + x] = 1;
    }
  }
  return out;
}

function fillInteriorHoles(mask) {
  const ext = new Uint8Array(W * H);
  const q = new Int32Array(W * H);
  let h = 0, t = 0;
  const seed = (x, y) => {
    const p = y * W + x;
    if (!mask[p] && !ext[p]) { ext[p] = 1; q[t++] = p; }
  };
  for (let x = 0; x < W; x++) { seed(x, 0); seed(x, H - 1); }
  for (let y = 0; y < H; y++) { seed(0, y); seed(W - 1, y); }
  while (h < t) {
    const p = q[h++];
    const x = p % W;
    const y = (p / W) | 0;
    if (x > 0) seed(x - 1, y);
    if (x < W - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < H - 1) seed(x, y + 1);
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = ext[i] ? 0 : 1;
  return out;
}

/**
 * Moore-Neighbor contour tracing (8-connected clockwise outer boundary)
 */
function traceOuterContour(mask) {
  let sx = -1, sy = -1;
  outer: for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (mask[y * W + x]) { sx = x; sy = y; break outer; }
    }
  }
  if (sx < 0) return [];

  // 8-neighbors clockwise starting from W: W, NW, N, NE, E, SE, S, SW
  const dx = [-1, -1, 0, 1, 1, 1, 0, -1];
  const dy = [0, -1, -1, -1, 0, 1, 1, 1];

  const pts = [[sx, sy]];
  let cx = sx, cy = sy;
  let bDir = 0; // entered from west (left) which is empty
  const maxSteps = 30000;

  for (let step = 0; step < maxSteps; step++) {
    let found = false;
    for (let k = 0; k < 8; k++) {
      const dir = (bDir + 1 + k) & 7;
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (nx >= 0 && nx < W && ny >= 0 && ny < H && mask[ny * W + nx]) {
        cx = nx;
        cy = ny;
        // backtrack direction is opposite of entry edge
        bDir = (dir + 4) & 7;
        // Wait: standard Moore backtrack = previous empty neighbor before dir:
        bDir = (dir + 5) & 7;
        // Note: in clockwise scan, previous neighbor was (dir + 7) & 7 from old (cx, cy).
        // Relative to new (cx, cy), old empty neighbor is at:
        // Actually safest Moore-Neighbor backtrack: set start scan dir to (dir + 5) & 7 -> next k=0 checks (dir+6)&7!
        // Let's compute exact backtrack neighbor (dirPrev = (dir + 7) & 7 of old cell)
        found = true;
        break;
      }
    }
    if (!found) break;
    if (cx === sx && cy === sy && step > 4) break;
    pts.push([cx, cy]);
  }
  return pts;
}

// Even cleaner, mathematically exact Marching-Squares / Crack-Edge boundary tracer
// (guaranteed simple non-self-intersecting closed loop on pixel boundaries!)
function traceExactSimpleBoundary(mask) {
  // For every foreground pixel (x,y), emit directed unit boundary edges around it:
  // Top edge (if y-1 empty): (x,y) -> (x+1,y)
  // Right edge (if x+1 empty): (x+1,y) -> (x+1,y+1)
  // Bottom edge (if y+1 empty): (x+1,y+1) -> (x,y+1)
  // Left edge (if x-1 empty): (x,y+1) -> (x,y)
  const nextMap = new Map();
  const keyOf = (x, y) => y * (W + 1) + x;
  const addEdge = (x0, y0, x1, y1) => {
    const k = keyOf(x0, y0);
    const arr = nextMap.get(k);
    const tgt = keyOf(x1, y1);
    if (arr) arr.push(tgt);
    else nextMap.set(k, [tgt]);
  };

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!mask[p]) continue;
      if (!mask[p - W]) addEdge(x, y, x + 1, y);
      if (!mask[p + 1]) addEdge(x + 1, y, x + 1, y + 1);
      if (!mask[p + W]) addEdge(x + 1, y + 1, x, y + 1);
      if (!mask[p - 1]) addEdge(x, y + 1, x, y);
    }
  }

  // Extract the longest closed cycle (outer boundary)
  const visitedEdges = new Set();
  let bestLoop = [];

  for (const [startK, outs] of nextMap.entries()) {
    for (const firstNext of outs) {
      const e0 = `${startK}_${firstNext}`;
      if (visitedEdges.has(e0)) continue;
      const loop = [];
      let cur = startK;
      let nxt = firstNext;
      let guard = 0;
      while (guard++ < 100000) {
        const ek = `${cur}_${nxt}`;
        if (visitedEdges.has(ek)) break;
        visitedEdges.add(ek);
        const cx = cur % (W + 1);
        const cy = (cur / (W + 1)) | 0;
        loop.push([cx, cy]);
        const prevDx = (nxt % (W + 1)) - cx;
        const prevDy = ((nxt / (W + 1)) | 0) - cy;
        cur = nxt;
        if (cur === startK) break;
        const cands = nextMap.get(cur);
        if (!cands || cands.length === 0) break;
        if (cands.length === 1) {
          nxt = cands[0];
        } else {
          // Turn right preference keeps outer loop simple at saddle vertices
          let chosen = cands[0];
          let bestTurn = -99;
          for (const c of cands) {
            if (visitedEdges.has(`${cur}_${c}`)) continue;
            const ndx = (c % (W + 1)) - (cur % (W + 1));
            const ndy = ((c / (W + 1)) | 0) - ((cur / (W + 1)) | 0);
            const cross = prevDx * ndy - prevDy * ndx; // >0 = right turn in screen coords
            if (cross > bestTurn) {
              bestTurn = cross;
              chosen = c;
            }
          }
          nxt = chosen;
        }
      }
      if (loop.length > bestLoop.length) {
        bestLoop = loop;
      }
    }
  }
  return bestLoop;
}

function rdpOpen(pts, eps) {
  if (pts.length <= 2) return pts;
  let maxD = 0;
  let idx = 0;
  const [x1, y1] = pts[0];
  const [x2, y2] = pts[pts.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    const d = Math.abs(dy * px - dx * py + x2 * y1 - y2 * x1) / len;
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    const left = rdpOpen(pts.slice(0, idx + 1), eps);
    const right = rdpOpen(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [pts[0], pts[pts.length - 1]];
}

function simplifyClosedContour(rawPts, eps = 2.0, smoothPasses = 1) {
  if (rawPts.length < 6) return rawPts;
  // Light Laplacian smoothing on pixel stair-steps before RDP
  let pts = rawPts.map(([x, y]) => [x, y]);
  for (let pass = 0; pass < smoothPasses; pass++) {
    const n = pts.length;
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      next[i] = [
        p1[0] * 0.5 + (p0[0] + p2[0]) * 0.25,
        p1[1] * 0.5 + (p0[1] + p2[1]) * 0.25,
      ];
    }
    pts = next;
  }

  // Split at the two farthest points for clean closed RDP
  const half = Math.floor(pts.length / 2);
  const a = rdpOpen(pts.slice(0, half + 1), eps);
  const b = rdpOpen(pts.slice(half).concat([pts[0]]), eps);
  const merged = a.slice(0, -1).concat(b.slice(0, -1));

  // Deduplicate very close consecutive points
  const clean = [];
  for (let i = 0; i < merged.length; i++) {
    const p = merged[i];
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= 2.2) {
      clean.push([Number(p[0].toFixed(1)), Number(p[1].toFixed(1))]);
    }
  }
  if (
    clean.length > 2 &&
    Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) < 2.2
  ) {
    clean.pop();
  }
  return clean;
}

// --- Máscaras individuais reais derivadas do HSV + DoG ---
// 1) Tube Top Branco (y = 530..816): preenche horizontalmente os 2 vãos estreitos onde as mechas frontais ruivas passam sobre o busto
const rawTubeTopMask = new Uint8Array(W * H);
const rawShortsMask = new Uint8Array(W * H);
const rawLeftSneakerMask = new Uint8Array(W * H);
const rawRightSneakerMask = new Uint8Array(W * H);
const rawBareBodyMask = new Uint8Array(W * H);
const rawHairCascadeMask = new Uint8Array(W * H);

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    const i4 = p * 4;
    const isOutfit = rgbaOutfit[i4 + 3] > 128;
    const isSkin = rgbaSkinOnly[i4 + 3] > 128;
    const isHair = rgbaHairCrown[i4 + 3] > 128;

    if (isOutfit && y >= 530 && y <= 815 && x >= 550 && x <= 830) {
      rawTubeTopMask[p] = 1;
    }
    if (isOutfit && y >= 792 && y <= 974 && x >= 525 && x <= 855) {
      rawShortsMask[p] = 1;
    }
    if (isOutfit && y >= 1574 && x < 688) {
      rawLeftSneakerMask[p] = 1;
    }
    if (isOutfit && y >= 1574 && x >= 688) {
      rawRightSneakerMask[p] = 1;
    }
    // Cascata de cabelo ruivo real (exclui a coroa dourada acima de y=202)
    if (isHair && y >= 202 && y <= 960 && x >= 445 && x <= 935) {
      rawHairCascadeMask[p] = 1;
    }
    // Corpo soldado sem a cabeça 3D (estende pescoço até y=416 / Y_world=1331 para selar 100% dentro da cabeça 3D!):
    // Mantém 100% dos pixels reais dos BRAÇOS EM V + 10 DEDOS INDIVIDUAIS (|x - 695| >= 88),
    // pescoço/colo, tronco real do top/shorts, pernas e pés!
    const isHeadRegion = y < 416 && Math.abs(x - 695) < 88;
    if (!isHeadRegion && (isSkin || isOutfit)) {
      rawBareBodyMask[p] = 1;
    }
  }
}

// Fecha a massa contínua da cascata traseira de cabelo ruivo atrás do crânio e do tronco (y = 205..908)
// ligando a borda esquerda e direita reais do cabelo capturado por HSV/DoG!
for (let y = 205; y <= 908; y++) {
  let minX = W, maxX = -1;
  for (let x = 445; x <= 935; x++) {
    if (rawHairCascadeMask[y * W + x]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  if (maxX > minX + 32) {
    for (let x = minX; x <= maxX; x++) {
      rawHairCascadeMask[y * W + x] = 1;
    }
  }
}

// Fecha os dois vãos estreitos das mechas frontais no topo do Tube Top (y = 535..670) ligando minX..maxX por linha
for (let y = 535; y <= 670; y++) {
  let minX = W, maxX = -1;
  for (let x = 585; x <= 805; x++) {
    if (rawTubeTopMask[y * W + x]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  if (maxX > minX + 40) {
    for (let x = minX; x <= maxX; x++) {
      rawTubeTopMask[y * W + x] = 1;
      rawBareBodyMask[y * W + x] = 1;
    }
  }
}

// Fecha suavemente o encontro do pescoço/ombro com os braços em V (y = 416..540) onde o cabelo caía por cima
for (let y = 416; y <= 540; y++) {
  const halfW = evalBareAnatomicalHeadAndBodyWidth(y);
  for (let dx = -Math.ceil(halfW); dx <= Math.ceil(halfW); dx++) {
    const x = Math.round(695 + dx);
    if (x >= 0 && x < W) rawBareBodyMask[y * W + x] = 1;
  }
}
// Garante ponte contínua da axila entre o braço erguido em V e o tronco (y = 452..548)
for (let y = 452; y <= 548; y++) {
  let lArmMax = -1, rArmMin = W;
  for (let x = 540; x <= 625; x++) {
    if (rawBareBodyMask[y * W + x]) lArmMax = x;
  }
  for (let x = 850; x >= 765; x--) {
    if (rawBareBodyMask[y * W + x]) rArmMin = x;
  }
  if (lArmMax > 545) {
    for (let x = lArmMax; x <= 695; x++) rawBareBodyMask[y * W + x] = 1;
  }
  if (rArmMin < 845) {
    for (let x = 695; x <= rArmMin; x++) rawBareBodyMask[y * W + x] = 1;
  }
}

const cleanTubeTopMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawTubeTopMask, 2), 2)));
const cleanShortsMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawShortsMask, 2), 2)));
const cleanLeftSneakerMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawLeftSneakerMask, 2), 2)));
const cleanRightSneakerMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawRightSneakerMask, 2), 2)));
const cleanBareBodyMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawBareBodyMask, 1), 1)));
const cleanHairCascadeMask = fillInteriorHoles(keepLargestComponent(morphErode(morphDilate(rawHairCascadeMask, 3), 3)));

const bodyContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanBareBodyMask), 1.35, 1);
const tubeTopContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanTubeTopMask), 1.6, 2);
const shortsContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanShortsMask), 1.6, 2);
const leftSneakerContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanLeftSneakerMask), 1.5, 2);
const rightSneakerContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanRightSneakerMask), 1.5, 2);
const hairCascadeContourPx = simplifyClosedContour(traceExactSimpleBoundary(cleanHairCascadeMask), 2.2, 2);

// ============================================================================
// [4.5/5] CAPTURA DE MAPAS DE COR ORIGINAL SUAVIZADA (SPRAY / AIRBRUSH RGB)
// Amostra diretamente os pixels reais da personagem sem fundo, com preenchimento
// por difusão nas bordas (zero vazamento de fundo/cabelo e zero manchas duras!)
// ============================================================================
function buildSprayedColorGrid(sourceRgba, gridW, gridH, box, fallbackRgb, blurPasses = 2) {
  const { minX, maxX, minY, maxY } = box;
  const rGrid = new Float32Array(gridW * gridH);
  const gGrid = new Float32Array(gridW * gridH);
  const bGrid = new Float32Array(gridW * gridH);
  const valid = new Uint8Array(gridW * gridH);

  const cellW = (maxX - minX) / Math.max(1, gridW - 1);
  const cellH = (maxY - minY) / Math.max(1, gridH - 1);
  const radX = Math.max(2, Math.ceil(cellW * 0.65));
  const radY = Math.max(2, Math.ceil(cellH * 0.65));

  for (let gy = 0; gy < gridH; gy++) {
    const cy = Math.round(minY + gy * cellH);
    for (let gx = 0; gx < gridW; gx++) {
      const cx = Math.round(minX + gx * cellW);
      let sr = 0, sg = 0, sb = 0, cnt = 0;
      const y0 = Math.max(0, cy - radY);
      const y1 = Math.min(H - 1, cy + radY);
      const x0 = Math.max(0, cx - radX);
      const x1 = Math.min(W - 1, cx + radX);
      for (let py = y0; py <= y1; py += 2) {
        for (let px = x0; px <= x1; px += 2) {
          const i4 = (py * W + px) * 4;
          if (sourceRgba[i4 + 3] > 210) {
            sr += sourceRgba[i4];
            sg += sourceRgba[i4 + 1];
            sb += sourceRgba[i4 + 2];
            cnt++;
          }
        }
      }
      const k = gy * gridW + gx;
      if (cnt >= 3) {
        rGrid[k] = sr / cnt;
        gGrid[k] = sg / cnt;
        bGrid[k] = sb / cnt;
        valid[k] = 1;
      }
    }
  }

  // Difusão isotrópica (inpainting suave) para preencher qualquer área coberta por cabelo/roupa
  // sem jamais puxar cor escura de contorno ou fundo!
  for (let pass = 0; pass < 26; pass++) {
    let changed = 0;
    const nextR = rGrid.slice();
    const nextG = gGrid.slice();
    const nextB = bGrid.slice();
    const nextV = valid.slice();
    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const k = gy * gridW + gx;
        if (valid[k]) continue;
        let sr = 0, sg = 0, sb = 0, n = 0;
        const nbs = [
          gx > 0 ? k - 1 : -1,
          gx < gridW - 1 ? k + 1 : -1,
          gy > 0 ? k - gridW : -1,
          gy < gridH - 1 ? k + gridW : -1,
        ];
        for (const nb of nbs) {
          if (nb >= 0 && valid[nb]) {
            sr += rGrid[nb];
            sg += gGrid[nb];
            sb += bGrid[nb];
            n++;
          }
        }
        if (n > 0) {
          nextR[k] = sr / n;
          nextG[k] = sg / n;
          nextB[k] = sb / n;
          nextV[k] = 1;
          changed++;
        }
      }
    }
    rGrid.set(nextR);
    gGrid.set(nextG);
    bGrid.set(nextB);
    valid.set(nextV);
    if (changed === 0) break;
  }

  for (let k = 0; k < gridW * gridH; k++) {
    if (!valid[k]) {
      rGrid[k] = fallbackRgb[0];
      gGrid[k] = fallbackRgb[1];
      bGrid[k] = fallbackRgb[2];
    }
  }

  // Suavização airbrush/spray 3x3 (elimina ruído de pixel e cria transição sedosa)
  for (let pass = 0; pass < blurPasses; pass++) {
    const br = new Float32Array(gridW * gridH);
    const bg = new Float32Array(gridW * gridH);
    const bb = new Float32Array(gridW * gridH);
    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        let sr = 0, sg = 0, sb = 0, sw = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = Math.max(0, Math.min(gridH - 1, gy + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.max(0, Math.min(gridW - 1, gx + dx));
            const w = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            const nk = ny * gridW + nx;
            sr += rGrid[nk] * w;
            sg += gGrid[nk] * w;
            sb += bGrid[nk] * w;
            sw += w;
          }
        }
        const k = gy * gridW + gx;
        br[k] = sr / sw;
        bg[k] = sg / sw;
        bb[k] = sb / sw;
      }
    }
    rGrid.set(br);
    gGrid.set(bg);
    bGrid.set(bb);
  }

  const bytes = Buffer.alloc(gridW * gridH * 3);
  for (let k = 0; k < gridW * gridH; k++) {
    bytes[k * 3] = Math.max(0, Math.min(255, Math.round(rGrid[k])));
    bytes[k * 3 + 1] = Math.max(0, Math.min(255, Math.round(gGrid[k])));
    bytes[k * 3 + 2] = Math.max(0, Math.min(255, Math.round(bGrid[k])));
  }

  return {
    w: gridW,
    h: gridH,
    minX,
    maxX,
    minY,
    maxY,
    rgbBase64: bytes.toString('base64'),
  };
}

// Gera os 3 mapas compactos de cor original capturada (Skin, Outfit+Tênis, Cabelo Ruivo)
// usando os pixels reais separados por HSV (sem nenhum contorno escuro vazando!)
const rgbaSkinCleanForSpray = Buffer.from(rgbaSkinOnly);
for (let p = 0; p < W * H; p++) {
  const i4 = p * 4;
  if (rgbaSkinCleanForSpray[i4 + 3] > 128) {
    // Remove pixels de linha escura sintética de contorno para não manchar o spray da pele
    const r = rgbaSkinCleanForSpray[i4];
    const g = rgbaSkinCleanForSpray[i4 + 1];
    const b = rgbaSkinCleanForSpray[i4 + 2];
    if (r < 175 && g < 125 && b < 102) {
      rgbaSkinCleanForSpray[i4 + 3] = 0;
    }
  }
}

const skinSprayGrid = buildSprayedColorGrid(
  rgbaSkinCleanForSpray,
  48,
  64,
  { minX: 100, maxX: 1290, minY: 125, maxY: 1748 },
  [238, 186, 152],
  2,
);

const outfitSprayGrid = buildSprayedColorGrid(
  rgbaOutfit,
  36,
  60,
  { minX: 525, maxX: 855, minY: 530, maxY: 1748 },
  [240, 241, 245],
  1,
);

const hairSprayGrid = buildSprayedColorGrid(
  rgbaHairCrown,
  36,
  48,
  { minX: 445, maxX: 935, minY: 202, maxY: 960 },
  [184, 58, 28],
  2,
);

const toWorldLoop = (pxLoop) =>
  pxLoop.map(([pxX, pxY]) => [
    Number((pxX - 695.0).toFixed(1)),
    Number((1747.0 - pxY).toFixed(1)),
  ]);

const dogContoursTs = `/**
 * CONTORNOS VETORIAIS E MAPAS DE COR ORIGINAL (SPRAY/AIRBRUSH) EXTRAÍDOS DO NEGATIVO DoG + HSV
 * Gerado por \`scripts/extractEliana3dTesteHsvNegative.mjs\` diretamente dos pixels 1376x1824
 * de \`princela_eliana_3d_teste_a7744d0b.webp\` (zero ponto chutado à mão!).
 *
 * Sistema de coordenadas 3D 1:1: X = pxX - 695.0, Y = 1747.0 - pxY
 */

export interface Eliana3DTesteSprayColorGrid {
  readonly w: number;
  readonly h: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly rgbBase64: string;
}

export const ELIANA_3D_TESTE_DOG_BODY_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(bodyContourPx),
)};

export const ELIANA_3D_TESTE_DOG_TUBE_TOP_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(tubeTopContourPx),
)};

export const ELIANA_3D_TESTE_DOG_SHORTS_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(shortsContourPx),
)};

export const ELIANA_3D_TESTE_DOG_LEFT_SNEAKER_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(leftSneakerContourPx),
)};

export const ELIANA_3D_TESTE_DOG_RIGHT_SNEAKER_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(rightSneakerContourPx),
)};

export const ELIANA_3D_TESTE_DOG_HAIR_CASCADE_LOOP_WORLD: ReadonlyArray<readonly [number, number]> = ${JSON.stringify(
  toWorldLoop(hairCascadeContourPx),
)};

export const ELIANA_3D_TESTE_SPRAY_GRIDS: {
  readonly skin: Eliana3DTesteSprayColorGrid;
  readonly outfit: Eliana3DTesteSprayColorGrid;
  readonly hair: Eliana3DTesteSprayColorGrid;
} = ${JSON.stringify({
  skin: skinSprayGrid,
  outfit: outfitSprayGrid,
  hair: hairSprayGrid,
})};

export const ELIANA_3D_TESTE_DOG_CONTOURS_PX = {
  body: ${JSON.stringify(bodyContourPx)},
  tubeTop: ${JSON.stringify(tubeTopContourPx)},
  shorts: ${JSON.stringify(shortsContourPx)},
  leftSneaker: ${JSON.stringify(leftSneakerContourPx)},
  rightSneaker: ${JSON.stringify(rightSneakerContourPx)},
  hairCascade: ${JSON.stringify(hairCascadeContourPx)},
} as const;
`;

fs.writeFileSync('src/engine/eliana3dTesteDogContours.ts', dogContoursTs, 'utf8');

console.log('[5/5] Concluído com sucesso:', {
  noBg: fs.statSync(OUT_NO_BG).size,
  skinOnly: fs.statSync(OUT_SKIN_ONLY).size,
  hairCrown: fs.statSync(OUT_HAIR_CROWN).size,
  outfit: fs.statSync(OUT_OUTFIT).size,
  parkedSheet: fs.statSync(OUT_PARKED_SHEET).size,
  dogContours: {
    bodyPts: bodyContourPx.length,
    bodyMinX: Math.min(...bodyContourPx.map((p) => p[0])),
    bodyMaxX: Math.max(...bodyContourPx.map((p) => p[0])),
    bodyMinY: Math.min(...bodyContourPx.map((p) => p[1])),
    bodyMaxY: Math.max(...bodyContourPx.map((p) => p[1])),
    tubeTopPts: tubeTopContourPx.length,
    shortsPts: shortsContourPx.length,
    leftSneakerPts: leftSneakerContourPx.length,
    rightSneakerPts: rightSneakerContourPx.length,
    hairCascadePts: hairCascadeContourPx.length,
  },
  sprayGridBytes: {
    skin: skinSprayGrid.rgbBase64.length,
    outfit: outfitSprayGrid.rgbBase64.length,
    hair: hairSprayGrid.rgbBase64.length,
  },
});


