import {
  RAW_GENSHIN_VECTOR_PASSES,
  type VectorPassRole,
} from './genshin2dVectorData';
import type { Genshin2DLayerId } from './genshin2dPainter';
import type { GenshinCharacterVariant } from './genshinCharacterSpec';
import {
  computeLoopBounds,
  decodeRawLoopString,
  resolveTrueLoopLayer,
  triangulateEvenOddCurvedLoops,
  type ArticulatedVertex3D,
  type CurvedFlowTriangle3D,
  type Pt2,
} from './genshinCurvedFlowFront3D';

function mapHairColorForVariant(
  hex: string,
  _role: VectorPassRole,
  _variant: GenshinCharacterVariant
): string {
  return hex;
}

/**
 * Peruca 3D Completa em 360° preservando 100% a Pintura Original das 3 Vistas (`front` + `side` + `back`).
 *
 * Princípio de Arquitetura (Zero perda de originalidade — pinta/fecha direto sobre o cabelo original):
 *  1. Mantém intactos todos os polígonos, franjas, mechas, brilhos, sombras e traços originais de
 *     `RAW_GENSHIN_VECTOR_PASSES` nas vistas Frente (`0°`), Lateral (`90°`) e Costas (`180°`).
 *  2. Envolve as 3 vistas sobre a MESMA superfície elíptica calibrada diretamente nas medidas reais
 *     das 3 pinturas (`R_x(y)` de frente/costas e `[Z_back(y), Z_front(y)]` da vista lateral):
 *      • Frente (`0°`): `frontHair` curvado sobre a abóbada anterior `+Z` até encontrar a costura lateral `Z_mid`,
 *        e `backHair` frontal recuado no fundo interno atrás do queixo;
 *      • Costas (`180°`): `frontHair` + `backHair` traseiros curvados sobre a abóbada posterior `-Z` até
 *        encontrar exatamente a mesma costura lateral `Z_mid`;
 *      • Laterais Esquerda e Direita (`±90°`): pintura original da vista `side` espelhada e curvada sobre os
 *        flancos laterais da mesma superfície, fechando os 360° em 45°/90°/135° sem nenhuma brecha!
 *  3. Adiciona apenas a tampa suave da coroa superior e o forro interno oco escuro ("estilo peruca")
 *     para que a peruca possa flutuar completa no ar ao lado da personagem pronta para ser inspecionada ou vestida.
 */

type Vec3 = [number, number, number];

const WIG_SEAM_Z = -14;
// Calibrado exatamente na orelha 3D (`Z ∈ [-21.6 .. -2.7]`) vs abertura da orelha na vista lateral (`x ∈ [610..645]`)
const SIDE_VIEW_CENTER_X = 622;
const SIDE_VIEW_Z_SCALE = 0.72;

// Tabela medida diretamente dos limites reais das 3 pinturas originais (`front`, `side`, `back`)
// com fechamento suave até o ápice real da coroa (`y = 136`) para zero buraco no topo.
const WIG_ENVELOPE_SAMPLES: Array<{
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
}> = [
  { y: 136, rx: 32, rzFront: 28, rzBack: 32 },
  { y: 142, rx: 52, rzFront: 44, rzBack: 50 },
  { y: 152, rx: 72, rzFront: 58, rzBack: 65 },
  { y: 168, rx: 86, rzFront: 70, rzBack: 76 },
  { y: 185, rx: 95, rzFront: 78, rzBack: 83 },
  { y: 210, rx: 105, rzFront: 84, rzBack: 89 },
  { y: 240, rx: 114, rzFront: 88, rzBack: 96 },
  { y: 270, rx: 124, rzFront: 87, rzBack: 104 },
  { y: 300, rx: 127, rzFront: 79, rzBack: 105 },
  { y: 330, rx: 124, rzFront: 71, rzBack: 98 },
  { y: 360, rx: 105, rzFront: 61, rzBack: 78 },
  { y: 396, rx: 78, rzFront: 45, rzBack: 62 },
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const sr = ((n >> 16) & 255) / 255;
  const sg = ((n >> 8) & 255) / 255;
  const sb = (n & 255) / 255;
  const toLin = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return [toLin(sr), toLin(sg), toLin(sb)];
}

function evalWigEnvelope(yCanvas: number): {
  rx: number;
  rzFront: number;
  rzBack: number;
} {
  const samples = WIG_ENVELOPE_SAMPLES;
  if (yCanvas <= samples[0].y) {
    return {
      rx: samples[0].rx,
      rzFront: samples[0].rzFront,
      rzBack: samples[0].rzBack,
    };
  }
  const last = samples[samples.length - 1];
  if (yCanvas >= last.y) {
    return { rx: last.rx, rzFront: last.rzFront, rzBack: last.rzBack };
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (yCanvas >= a.y && yCanvas <= b.y) {
      const t = (yCanvas - a.y) / Math.max(1e-4, b.y - a.y);
      const s = t * t * (3 - 2 * t);
      return {
        rx: lerp(a.rx, b.rx, s),
        rzFront: lerp(a.rzFront, b.rzFront, s),
        rzBack: lerp(a.rzBack, b.rzBack, s),
      };
    }
  }
  return { rx: last.rx, rzFront: last.rzFront, rzBack: last.rzBack };
}

function getRoleRadialBias(role: VectorPassRole): number {
  if (role === 'base') return 0;
  if (role === 'shade') return 0.35;
  if (role === 'innerLine') return 0.68;
  return 0.95; // outerLine
}

function makeTriOriented(
  pa: Vec3,
  pb: Vec3,
  pc: Vec3,
  outHint: Vec3,
  layer: Genshin2DLayerId,
  role: VectorPassRole,
  colorLin: [number, number, number],
  parkedOffset3D: [number, number, number]
): CurvedFlowTriangle3D {
  const e1x = pb[0] - pa[0];
  const e1y = pb[1] - pa[1];
  const e1z = pb[2] - pa[2];
  const e2x = pc[0] - pa[0];
  const e2y = pc[1] - pa[1];
  const e2z = pc[2] - pa[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const flip = nx * outHint[0] + ny * outHint[1] + nz * outHint[2] < 0;

  const va: ArticulatedVertex3D = { rest: [pa[0], pa[1], pa[2]] };
  const vb: ArticulatedVertex3D = {
    rest: flip ? [pc[0], pc[1], pc[2]] : [pb[0], pb[1], pb[2]],
  };
  const vc: ArticulatedVertex3D = {
    rest: flip ? [pb[0], pb[1], pb[2]] : [pc[0], pc[1], pc[2]],
  };

  return {
    a: va,
    b: vb,
    c: vc,
    layer,
    role,
    colorLin,
    explodeZ: layer === 'frontHair' ? 35 : -35,
    parkedOffset3D,
  };
}

/**
 * Envelope mínimo do crânio calvo 3D (usado exclusivamente para garantir folga positiva
 * da peruca/forro sem nunca encostar na testa, têmporas, orelhas ou occipital).
 */
function enforceSkullClearance(
  x: number,
  y: number,
  z: number,
  minScale: number,
  preserveXY = false
): Vec3 {
  const cy = 66;
  const cz = -9;
  const rx = 74.5;
  const ry = 85.0;
  const rz = z >= cz ? 71.0 : 71.5;

  const dx = x / rx;
  const dy = (y - cy) / ry;
  const dz = (z - cz) / rz;
  const d2 = dx * dx + dy * dy + dz * dz;
  const minD2 = minScale * minScale;

  if (d2 >= minD2) {
    return [x, y, z];
  }

  if (preserveXY) {
    const rem = minD2 - dx * dx - dy * dy;
    if (rem > 0) {
      const signZ = z >= cz ? 1 : -1;
      const reqZ = cz + signZ * rz * Math.sqrt(rem);
      if ((signZ > 0 && reqZ > z) || (signZ < 0 && reqZ < z)) {
        return [x, y, reqZ];
      }
    }
    return [x, y, z];
  }

  const d = Math.sqrt(Math.max(1e-6, d2));
  const push = minScale / d;
  return [x * push, cy + (y - cy) * push, cz + (z - cz) * push];
}

/**
 * Identifica artefatos desconectados na vista lateral (`view === 'side'`):
 * - linha da sobrancelha, canto do olho, perfil do nariz/lábios/queixo (`x < 572, y > 246`)
 * - ponta solta do cabelo do outro lado sob o queixo/pescoço (`y > 327, x < 606`)
 * - resíduos do braço erguido (`x > 740` ou `x > 702 && y > 348`)
 */
function isSideHairArtifact(px: number, py: number): boolean {
  if (px > 740) return true;
  // Todo o pedaço solto sob o queixo/pescoço + linha de perfil do queixo (sem cortar a pontinha da mecha em `y = 327`)
  if (py > 329.5 && px < 604) return true;
  // Sobrancelha, canto do olho solto (`x ∈ [556..576], y ∈ [266..286]`), nariz, boca e queixo
  if (py > 246 && px < 570) return true;
  if (py >= 266 && py <= 286 && px >= 538 && px < 576) return true;
  if (py > 282 && px < 576) return true;
  // Linhas finas do contorno da ponte nasal/lábios na frente da franja (`x < 528, y > 286`)
  if (py > 286 && px < 528) return true;
  // Resíduos soltos do contorno do braço erguido no canto inferior direito
  if (py > 348 && px > 700) return true;
  return false;
}

/**
 * Identifica linhas de contorno de mandíbula/queixo e fragmentos soltos sob o pescoço na vista frontal (`backHair`).
 */
function isFrontBackHairArtifact(px: number, py: number): boolean {
  const absX = Math.abs(px - 600);
  // Zona vazia central do pescoço/queixo onde só existem riscos finos do contorno da mandíbula
  if (absX < 28 && py > 325) return true;
  // Dois "bigodes" diagonais da linha da mandíbula convergindo para o queixo `(600, 368)`
  const jawLineY = 368 - absX * 0.615;
  if (absX < 55 && py > 322 && py < jawLineY + 7) return true;
  // Pontinhos soltos fora da silhueta lateral na altura do corte `y = 336..342`
  if (absX > 107 && py >= 333 && py <= 344) return true;
  return false;
}

/**
 * Mapeia um ponto 2D original das vistas Frente (`sideSign = +1`) ou Costas (`sideSign = -1`)
 * diretamente sobre a abóbada elíptica 3D da peruca, fechando suavemente na coroa superior!
 */
function mapFrontOrBackHairPt(
  p: Pt2,
  sideSign: 1 | -1,
  isFrontInnerCurtain: boolean,
  radialBias: number
): { pos: Vec3; outDir: Vec3 } {
  let X = p.x - 600;
  const Ybase = 320 - p.y;
  const { rx, rzFront, rzBack } = evalWigEnvelope(p.y);
  const rz = sideSign === 1 ? rzFront : rzBack;

  // Acabamento assimétrico anatômico no lado esquerdo (`+X`, mesma lateral do print lateral):
  // curva e empurra suavemente a cortina lateral (`X > 46, y > 238`) para fora da orelha (`X >= 80.5`)
  // e para trás dela (`Z <= -25`), preservando a largura externa (`125`) sem dobra nem degrau!
  let leftEarTuck = 0;
  if (sideSign === 1 && !isFrontInnerCurtain && X > 46 && p.y > 240) {
    const xTuck = smoothstep(46, 58, X);
    const yTuck = smoothstep(240, 290, p.y);
    leftEarTuck = xTuck * yTuck;
    if (leftEarTuck > 0) {
      const xTarget = Math.max(81.0, X);
      X = lerp(X, xTarget, leftEarTuck);
    }
  }

  const u = clamp(Math.abs(X) / Math.max(20, rx), 0, 1);
  const dome = Math.sqrt(Math.max(0, 1 - u * u));

  // No topo da coroa (`y = 136..168`), converge suavemente até a crista central `Z = WIG_SEAM_Z`
  // fechando frente e costas sem buraco nem degrau!
  const crownT = clamp((p.y - 136) / 32, 0, 1);
  const crownDome = Math.sin(crownT * Math.PI * 0.5);
  const crownLiftY = (1 - crownT) * (1 - crownT) * 3.0 * dome;
  const Y = Ybase + crownLiftY;

  let zBase: number;
  if (isFrontInnerCurtain) {
    // Transição suave entre a sombra interna atrás do pescoço (`Z ≈ -24`) e a mecha frontal direita (`X < 0`)
    // sem salto abrupto de Z (`LongZ === 0`) e mantendo as pontas curvas inferiores (`y > 344`) para frente!
    const zBackNeck = WIG_SEAM_Z - rzBack * 0.14 * dome * Math.max(0.25, crownDome);
    if (X < -14) {
      const xOuterW = 1 - smoothstep(-66, -16, X);
      const tipForward = smoothstep(344, 376, p.y) * (1 - smoothstep(-62, -14, X));
      const outerW = Math.max(xOuterW, tipForward);
      const dropT = clamp((p.y - 336) / 60, 0, 1);
      const zFrontCont = WIG_SEAM_Z + rzFront * dome * (1 - dropT * 0.25);
      zBase = lerp(zBackNeck, zFrontCont, outerW);
    } else {
      zBase = zBackNeck;
    }
  } else {
    zBase = WIG_SEAM_Z + sideSign * rz * dome * crownDome;
    if (leftEarTuck > 0) {
      // Atrás da orelha (`X ∈ [78..94]`): recua para `Z = -25.5` (atrás de `Z_ear = -21.6`);
      // na borda externa (`X -> 125`), acompanha suavemente a costura lateral `WIG_SEAM_Z` sem degrau!
      const earZoneW = 1 - smoothstep(88, 114, X);
      const zTarget = lerp(WIG_SEAM_Z - 1.5, -25.5, earZoneW);
      zBase = lerp(zBase, Math.min(zBase, zTarget), leftEarTuck);
    }
  }

  // Garante folga positiva sobre a testa/crânio/occipital e maçã do rosto direita (`X < 0`)
  if ((!isFrontInnerCurtain || X < -36) && p.y <= 370) {
    const cleared = enforceSkullClearance(X, Y, zBase, 1.06, true);
    zBase = cleared[2];
    if (sideSign === 1 && leftEarTuck < 0.05 && Math.abs(X) >= 44 && Math.abs(X) <= 84) {
      const yFade = smoothstep(-52, -16, Y) * (1 - smoothstep(16, 36, Y));
      if (yFade > 0) {
        const targetCheekZ = 56.8 * yFade + zBase * (1 - yFade);
        zBase = Math.max(zBase, targetCheekZ);
      }
    }
  }

  // Normal externa da elipse para empurrar `shade`/`innerLine`/`outerLine` perpendicular à superfície
  const rawNx = X / (rx * rx);
  const rawNz = (zBase - WIG_SEAM_Z) / (rz * rz);
  const nl = Math.hypot(rawNx, rawNz) || 1;
  const outNx = rawNx / nl;
  const outNz = rawNz / nl;
  const outNy = (1 - crownT) * 0.85;

  const pos: Vec3 = [
    X + outNx * radialBias,
    Y + outNy * radialBias,
    zBase + outNz * radialBias,
  ];
  const outDir: Vec3 =
    isFrontInnerCurtain && X >= -34
      ? [outNx * 0.3, 0, 0.95]
      : [outNx, outNy, outNz];

  return { pos, outDir };
}

/**
 * Mapeia um ponto 2D original da vista Lateral (`view === 'side'`) sobre os flancos esquerdo (`+1`, orelha exposta!)
 * e direito (`-1`) da MESMA superfície 3D da peruca, alinhado milimetricamente à orelha 3D e fechado na coroa!
 */
function mapSideHairPt(
  p: Pt2,
  lateralSign: -1 | 1,
  radialBias: number
): { pos: Vec3; outDir: Vec3; vNorm: number; sideDome: number } {
  const Ybase = 320 - p.y;
  const Z = WIG_SEAM_Z + (SIDE_VIEW_CENTER_X - p.x) * SIDE_VIEW_Z_SCALE;
  const { rx, rzFront, rzBack } = evalWigEnvelope(p.y);
  const rz = Z >= WIG_SEAM_Z ? rzFront : rzBack;

  const vNorm = clamp(Math.abs(Z - WIG_SEAM_Z) / Math.max(20, rz), 0, 1);
  const sideDome = Math.sqrt(Math.max(0, 1 - vNorm * vNorm));

  // Fechamento suave até a crista da coroa (`X = 0`) no topo (`y = 138..168`) — elimina o vão lateral no topo!
  const crownT = clamp((p.y - 138) / 30, 0, 1);
  const crownDome = Math.sin(crownT * Math.PI * 0.5);
  const crownLiftY = (1 - crownT) * (1 - crownT) * 2.4 * sideDome;
  const Y = Ybase + crownLiftY;

  // Na lateral real (`sideDome > 0.56`), a pintura lateral original fica ligeiramente por fora
  // e ao se aproximar do centro da franja/costas recua suavemente para evitar z-fighting.
  const seamBlendOffset = (sideDome - 0.56) * 2.0 * crownDome;
  let absX = Math.max(0, rx * sideDome * crownDome + seamBlendOffset);

  // Acabamento fino na lateral esquerda (`lateralSign = +1`, lado do print lateral com a orelha à mostra):
  // a mechinha delicada na frente da orelha (`p.x ∈ [565..620]`) abraça a bochecha suavemente (`~74`),
  // sem estufar para fora na frente da orelha nem formar degrau com a lateral!
  if (lateralSign === 1 && p.y >= 248 && p.y <= 328 && p.x >= 565 && p.x <= 622) {
    const cheekW = smoothstep(248, 276, p.y) * (1 - smoothstep(610, 622, p.x));
    absX = lerp(absX, Math.min(absX, 74.0), cheekW * 0.90);
  }

  let xBase = lateralSign * absX;
  let zOut = Z;

  // Garante folga limpa ao redor do crânio (exceto na abertura exata da orelha esquerda `+X`)
  const inLeftEarOpening =
    lateralSign === 1 && p.y >= 268 && p.y <= 328 && p.x >= 606 && p.x <= 646;
  if (!inLeftEarOpening && p.y <= 345) {
    const cleared = enforceSkullClearance(xBase, Y, zOut, 1.055, false);
    xBase = cleared[0];
    zOut = cleared[2];
  }

  const rawNx = xBase / (rx * rx);
  const rawNz = (zOut - WIG_SEAM_Z) / (rz * rz);
  const nl = Math.hypot(rawNx, rawNz) || 1;
  const outNx = rawNx / nl;
  const outNz = rawNz / nl;
  const outNy = (1 - crownT) * 0.8;

  return {
    pos: [xBase + outNx * radialBias, Y + outNy * radialBias, zOut + outNz * radialBias],
    outDir: [outNx, outNy, outNz],
    vNorm,
    sideDome,
  };
}

/**
 * Forro interno oco escuro ("estilo peruca") + tampa completa, arredondada e pintada da coroa superior
 * (elimina 100% qualquer buraco/cratera olhando de cima, nunca vaza acima da têmpora/orelha esquerda nem abaixo da nuca).
 */
function appendOriginalWigHollowInteriorAndCrown(
  out: CurvedFlowTriangle3D[],
  parkedOffset3D: [number, number, number]
): void {
  const innerDarkLin = hexToLinearRgb('#1b1630');
  const crownPartLin = hexToLinearRgb('#383657');
  const crownBaseLin = hexToLinearRgb('#48466b');
  const crownLitLin = hexToLinearRgb('#65638b');

  const radialSegs = 32;
  const levels = 8;
  // Ápice suave e cheio no topo da coroa (`Y = 185.5`) para fechar 100% o polo superior sem afundar
  const apexOuter: Vec3 = [0, 185.5, WIG_SEAM_Z];
  const apexInner: Vec3 = [0, 178.0, WIG_SEAM_Z];

  const evalShellPt = (az: number, t: number, isInner: boolean): Vec3 => {
    const sinA = Math.sin(az);
    const cosA = Math.cos(az);
    const frontW = Math.max(0, cosA);
    const backW = Math.max(0, -cosA);
    const sideW = Math.abs(sinA);

    // Recuo natural da touca interna:
    // - na frente e têmpora esquerda (`+X`, orelha exposta!), para bem acima da linha da franja/têmpora (`y <= 220`);
    // - nas costas, termina acima das pontas da nuca (`y <= 324`) para nunca vazar triângulos escuros sob a nuca!
    const leftTempleLift =
      sinA > 0 ? smoothstep(0.15, 0.85, sinA) * smoothstep(-0.35, 0.55, cosA) : 0;

    const yEnd =
      188 * frontW +
      (246 - 42 * leftTempleLift) * sideW * (1 - 0.35 * frontW) +
      324 * backW * backW;
    const yStart = 136;
    const yCanvas = lerp(yStart, yEnd, Math.pow(t, 0.90));

    const env = evalWigEnvelope(yCanvas);
    // Na coroa superior (`t <= 0.45`), a tampa externa fecha perfeitamente rente à superfície pintada (`0.996`);
    // abaixo disso recua para dentro (`0.935`) para nunca vazar pela frente das mechas nem da têmpora!
    const outerScale = lerp(0.996, 0.935, smoothstep(0.20, 0.60, t));
    const scaleIn = isInner ? 0.895 : outerScale;
    const thetaMax = Math.PI * (0.50 + 0.12 * backW);
    const sT = Math.pow(Math.sin(t * thetaMax), 0.72);

    const rx = env.rx * scaleIn * sT;
    const rz = (cosA >= 0 ? env.rzFront : env.rzBack) * scaleIn * sT;

    const rawX = sinA * rx;
    const crownBump = isInner ? 0 : (1 - t) * (1 - t) * 3.4;
    const rawY = 320 - yCanvas + crownBump - (isInner ? 3.5 * (1 - t) : 0);
    const rawZ = WIG_SEAM_Z + cosA * rz;

    return enforceSkullClearance(rawX, rawY, rawZ, isInner ? 1.03 : 1.055, false);
  };

  const outerRows: Vec3[][] = [];
  const innerRows: Vec3[][] = [];
  for (let lv = 1; lv <= levels; lv++) {
    const t = lv / levels;
    const oRow: Vec3[] = [];
    const iRow: Vec3[] = [];
    for (let ai = 0; ai < radialSegs; ai++) {
      const az = (ai / radialSegs) * Math.PI * 2;
      oRow.push(evalShellPt(az, t, false));
      iRow.push(evalShellPt(az, t, true));
    }
    outerRows.push(oRow);
    innerRows.push(iRow);
  }

  for (let ai = 0; ai < radialSegs; ai++) {
    const aj = (ai + 1) % radialSegs;
    const azMid = ((ai + 0.5) / radialSegs) * Math.PI * 2;
    const layer: 'frontHair' | 'backHair' = Math.cos(azMid) >= 0.15 ? 'frontHair' : 'backHair';

    // Sombreamento radial natural do redemoinho da coroa combinando 100% com a pintura `#48466b` / `#65638b`
    const isPartCrease = Math.abs(Math.sin(azMid - 0.14)) < 0.14;
    const apexColor = crownBaseLin;

    // Tampa superior fechada da coroa (zero buraco olhando de cima!)
    out.push(
      makeTriOriented(
        apexOuter,
        outerRows[0][ai],
        outerRows[0][aj],
        [0, 1, 0],
        layer,
        'base',
        apexColor,
        parkedOffset3D
      )
    );
    out.push(
      makeTriOriented(
        apexInner,
        innerRows[0][aj],
        innerRows[0][ai],
        [0, -1, 0],
        layer,
        'base',
        innerDarkLin,
        parkedOffset3D
      )
    );

    for (let lv = 0; lv < levels - 1; lv++) {
      const a0 = outerRows[lv][ai];
      const a1 = outerRows[lv][aj];
      const b0 = outerRows[lv + 1][ai];
      const b1 = outerRows[lv + 1][aj];
      const outHint: Vec3 = [b0[0], 28, b0[2] - WIG_SEAM_Z];

      // Superfície externa pintada sempre no tom real do cabelo (`#48466b` / `#65638b` / `#383657`),
      // nunca preto sólido — evitando qualquer mancha escura entre as mechas!
      let cOuter: [number, number, number];
      if (lv === 0) {
        cOuter = crownBaseLin;
      } else if (lv === 1) {
        const haloArc = Math.abs(Math.sin(azMid)) > 0.42;
        cOuter = isPartCrease ? crownPartLin : haloArc ? crownLitLin : crownBaseLin;
      } else if (lv <= 3) {
        cOuter = crownBaseLin;
      } else {
        cOuter = crownPartLin;
      }

      out.push(makeTriOriented(a0, b0, b1, outHint, layer, 'base', cOuter, parkedOffset3D));
      out.push(makeTriOriented(a0, b1, a1, outHint, layer, 'base', cOuter, parkedOffset3D));

      const ia0 = innerRows[lv][ai];
      const ia1 = innerRows[lv][aj];
      const ib0 = innerRows[lv + 1][ai];
      const ib1 = innerRows[lv + 1][aj];
      const inHint: Vec3 = [-outHint[0], -20, -outHint[2]];

      out.push(makeTriOriented(ia0, ib1, ib0, inHint, layer, 'base', innerDarkLin, parkedOffset3D));
      out.push(makeTriOriented(ia0, ia1, ib1, inHint, layer, 'base', innerDarkLin, parkedOffset3D));
    }

    // Fechamento inferior da borda da peruca oca
    const ro0 = outerRows[levels - 1][ai];
    const ro1 = outerRows[levels - 1][aj];
    const ri0 = innerRows[levels - 1][ai];
    const ri1 = innerRows[levels - 1][aj];
    out.push(makeTriOriented(ro0, ri0, ri1, [0, -1, 0], layer, 'base', crownPartLin, parkedOffset3D));
    out.push(makeTriOriented(ro0, ri1, ro1, [0, -1, 0], layer, 'base', crownPartLin, parkedOffset3D));
  }
}

/**
 * Monta a Peruca 3D Completa em 360° diretamente sobre a pintura original de Frente, Lateral e Costas:
 * - Coroa superior fechada sem buraco nem aro preto artificial no topo;
 * - Zero cabelos quebrados / linhas de queixo / pontas soltas flutuando no ar;
 * - Acabamento assimétrico fiel às referências (lado esquerdo `+X` colocado atrás da orelha revelando a orelha
 *   como no print lateral, lado direito `-X` com mecha contínua pontiaguda sem corte reto em `y = 336`).
 */
export function buildGenshinTrue3DWig(
  parkedOffset3D: [number, number, number],
  variant: GenshinCharacterVariant = 'blue_genshin'
): CurvedFlowTriangle3D[] {
  const triangles: CurvedFlowTriangle3D[] = [];

  // 1. Interior oco escuro da peruca + tampa completa e pintada da coroa superior
  appendOriginalWigHollowInteriorAndCrown(triangles, parkedOffset3D);

  // 2. PINTURA ORIGINAL FRONTAL (`view === 'front'`, `frontHair` + `backHair`)
  let frontPassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if ((raw.view ?? 'front') !== 'front') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const loopsByLayer = new Map<'frontHair' | 'backHair', Pt2[][]>();
    for (let l = 0; l < rawLoops.length; l++) {
      const loop = rawLoops[l];
      const trueLayer = resolveTrueLoopLayer(raw.layer, loop);
      if (trueLayer !== 'frontHair' && trueLayer !== 'backHair') continue;
      // Filtra ciscos soltos desconectados nas pontas inferiores
      const b = computeLoopBounds(loop);
      const spanW = b.maxX - b.minX;
      const spanH = b.maxY - b.minY;
      if (b.minY > 325 && spanW < 8 && spanH < 8) continue;
      if (trueLayer === 'backHair' && isFrontBackHairArtifact(b.cx, b.cy) && spanW < 28) continue;

      let grp = loopsByLayer.get(trueLayer);
      if (!grp) {
        grp = [];
        loopsByLayer.set(trueLayer, grp);
      }
      grp.push(loop);
    }

    const colorLin = hexToLinearRgb(mapHairColorForVariant(raw.color, raw.role, variant));
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + frontPassIdx * 0.004;

    for (const [trueLayer, groupLoops] of loopsByLayer.entries()) {
      const triPts = triangulateEvenOddCurvedLoops(groupLoops, epsilon, maxEdgePx);
      const isFrontInnerCurtain = trueLayer === 'backHair';

      for (let t = 0; t < triPts.length; t++) {
        const [p0, p1, p2] = triPts[t];
        const avgXCanvas = (p0.x + p1.x + p2.x) / 3;
        const avgYCanvas = (p0.y + p1.y + p2.y) / 3;
        const cx = avgXCanvas - 600;
        const cy = 320 - avgYCanvas;

        // Suprime a linha de silhueta 2D no topo da coroa (evita contorno preto formando aro/cratera vista de cima)
        if (raw.role === 'outerLine' && avgYCanvas < 164 && Math.abs(cx) < 86) {
          continue;
        }

        if (!isFrontInnerCurtain) {
          // Remove apenas o arco fino 2D da sobrancelha sem beliscar a franja acima (`cy <= 61.5`)
          const absX = Math.abs(cx);
          if (absX >= 20 && absX <= 48 && cy >= 56.5 && cy <= 61.5) {
            continue;
          }
          // Na zona de dobra atrás da orelha esquerda (`+X`), evita riscas escuras frontais torcidas
          if (cx > 56 && avgYCanvas > 266 && (raw.role === 'innerLine' || raw.role === 'outerLine' || raw.color === '#28253e')) {
            continue;
          }
        } else {
          // Remove os riscos soltos do contorno da mandíbula/queixo sob o rosto
          if (isFrontBackHairArtifact(avgXCanvas, avgYCanvas)) {
            continue;
          }
          // No lado esquerdo (`+X`), toda a parte inferior atrás da orelha já vem limpa da vista lateral/costas
          if (cx > 44 && avgYCanvas < 370) {
            continue;
          }
        }

        const m0 = mapFrontOrBackHairPt(p0, 1, isFrontInnerCurtain, radialBias);
        const m1 = mapFrontOrBackHairPt(p1, 1, isFrontInnerCurtain, radialBias);
        const m2 = mapFrontOrBackHairPt(p2, 1, isFrontInnerCurtain, radialBias);
        const outHint: Vec3 = [
          m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
          m0.outDir[1] + m1.outDir[1] + m2.outDir[1],
          m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
        ];
        triangles.push(
          makeTriOriented(
            m0.pos,
            m1.pos,
            m2.pos,
            outHint,
            trueLayer,
            raw.role,
            colorLin,
            parkedOffset3D
          )
        );
      }
      frontPassIdx++;
    }
  }

  // 3. PINTURA ORIGINAL DAS COSTAS (`view === 'back'`, espelhada em X)
  let backPassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if (raw.view !== 'back') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const filteredLoops: Pt2[][] = [];
    for (let l = 0; l < rawLoops.length; l++) {
      const b = computeLoopBounds(rawLoops[l]);
      if (b.cx < 460 || b.cx > 740) continue;
      // Filtra micro-ciscos desconectados abaixo da nuca
      if (b.minY > 360 && b.maxX - b.minX < 7 && b.maxY - b.minY < 7) continue;
      filteredLoops.push(rawLoops[l].map((p) => ({ x: 1200 - p.x, y: p.y })));
    }
    if (filteredLoops.length === 0) continue;

    const colorLin = hexToLinearRgb(mapHairColorForVariant(raw.color, raw.role, variant));
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + backPassIdx * 0.004;

    const triPts = triangulateEvenOddCurvedLoops(filteredLoops, epsilon, maxEdgePx);
    for (let t = 0; t < triPts.length; t++) {
      const [p0, p1, p2] = triPts[t];
      const avgXCanvas = (p0.x + p1.x + p2.x) / 3;
      const avgYCanvas = (p0.y + p1.y + p2.y) / 3;
      // Suprime o contorno 2D artificial no topo da coroa traseira
      if (raw.role === 'outerLine' && avgYCanvas < 164 && Math.abs(avgXCanvas - 600) < 86) {
        continue;
      }

      const m0 = mapFrontOrBackHairPt(p0, -1, false, radialBias);
      const m1 = mapFrontOrBackHairPt(p1, -1, false, radialBias);
      const m2 = mapFrontOrBackHairPt(p2, -1, false, radialBias);
      const outHint: Vec3 = [
        m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
        m0.outDir[1] + m1.outDir[1] + m2.outDir[1],
        m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
      ];
      triangles.push(
        makeTriOriented(
          m0.pos,
          m1.pos,
          m2.pos,
          outHint,
          'backHair',
          raw.role,
          colorLin,
          parkedOffset3D
        )
      );
    }
    backPassIdx++;
  }

  // 4. PINTURA ORIGINAL LATERAL (`view === 'side'`)
  //    - Flanco Esquerdo (`+1`, igual ao print lateral): orelha esquerda limpa e visível + cabelo atrás da orelha!
  //    - Flanco Direito (`-1`): volume lateral contínuo sem duplicar pontas soltas sob o queixo!
  let sidePassIdx = 0;
  for (let i = 0; i < RAW_GENSHIN_VECTOR_PASSES.length; i++) {
    const raw = RAW_GENSHIN_VECTOR_PASSES[i];
    if (raw.view !== 'side') continue;
    if (raw.layer !== 'frontHair' && raw.layer !== 'backHair') continue;

    const rawLoops = decodeRawLoopString(raw.data);
    const hairLoops: Pt2[][] = [];
    for (let l = 0; l < rawLoops.length; l++) {
      const b = computeLoopBounds(rawLoops[l]);
      if (b.maxX > 740) continue;
      // Remove loops inteiros que são fragmentos soltos do queixo, pescoço, sobrancelha, olho ou braço
      if (b.minY > 326 && b.maxX < 610) continue;
      if (b.minY > 246 && b.maxX < 576) continue;
      if (b.minY > 344 && b.minX > 698) continue;
      const spanW = b.maxX - b.minX;
      const spanH = b.maxY - b.minY;
      if (b.minY > 312 && spanW < 7 && spanH < 7) continue;
      hairLoops.push(rawLoops[l]);
    }
    if (hairLoops.length === 0) continue;

    const colorLin = hexToLinearRgb(mapHairColorForVariant(raw.color, raw.role, variant));
    const epsilon = raw.role === 'base' ? 1.05 : raw.role === 'shade' ? 0.95 : 0.65;
    const maxEdgePx = raw.role === 'base' ? 14 : raw.role === 'shade' ? 16 : 18;
    const radialBias = getRoleRadialBias(raw.role) + sidePassIdx * 0.004;
    const maxVLimit = raw.role === 'outerLine' ? 0.80 : 0.90;

    const triPts = triangulateEvenOddCurvedLoops(hairLoops, epsilon, maxEdgePx);
    for (const lateralSign of [-1, 1] as const) {
      for (let t = 0; t < triPts.length; t++) {
        const [p0, p1, p2] = triPts[t];
        const avgX = (p0.x + p1.x + p2.x) / 3;
        const avgY = (p0.y + p1.y + p2.y) / 3;

        // Filtra qualquer triângulo residual das áreas de rosto/queixo/pescoço/braço
        if (isSideHairArtifact(avgX, avgY)) continue;
        if (
          isSideHairArtifact(p0.x, p0.y) &&
          isSideHairArtifact(p1.x, p1.y) &&
          isSideHairArtifact(p2.x, p2.y)
        ) {
          continue;
        }
        // Evita faixas cruzadas artificiais no centro polar do topo da coroa (`y < 156`)
        if (avgY < 156 && raw.role !== 'base') {
          continue;
        }
        if (raw.role === 'outerLine' && avgY < 164 && avgX > 540 && avgX < 680) {
          continue;
        }

        const m0 = mapSideHairPt(p0, lateralSign, radialBias);
        const m1 = mapSideHairPt(p1, lateralSign, radialBias);
        const m2 = mapSideHairPt(p2, lateralSign, radialBias);

        const avgV = (m0.vNorm + m1.vNorm + m2.vNorm) / 3;
        if (avgV > maxVLimit) continue;

        const avgZ = (m0.pos[2] + m1.pos[2] + m2.pos[2]) / 3;
        const triLayer: 'frontHair' | 'backHair' =
          avgZ >= WIG_SEAM_Z ? 'frontHair' : 'backHair';
        const outHint: Vec3 = [
          m0.outDir[0] + m1.outDir[0] + m2.outDir[0],
          m0.outDir[1] + m1.outDir[1] + m2.outDir[1],
          m0.outDir[2] + m1.outDir[2] + m2.outDir[2],
        ];
        triangles.push(
          makeTriOriented(
            m0.pos,
            m1.pos,
            m2.pos,
            outHint,
            triLayer,
            raw.role,
            colorLin,
            parkedOffset3D
          )
        );
      }
    }
    sidePassIdx++;
  }

  return triangles;
}

