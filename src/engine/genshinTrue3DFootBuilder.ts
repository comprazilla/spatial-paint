import type {
  ArticulatedVertex3D,
  CurvedFlowTriangle3D,
} from './genshinCurvedFlowFront3D';
import type { GenshinCharacterVariant } from './genshinCharacterSpec';

/**
 * Construtor Procedural 3D Anatômico em PEÇA ÚNICA CONTÍNUA dos Pés Descalços + 10 Dedos + 10 Unhas
 * (`Genshin Impact` Casual V-Pose).
 *
 * Arquitetura 100% Procedural em Malha Contínua Soldada (ZERO primitivas prontas, ZERO colarinhos
 * sobrepostos, ZERO degrau no tornozelo e ZERO degrau nos dedos):
 *  1. Uma ÚNICA superfície anatômica contínua dobra suavemente do colarinho exato da canela
 *     (`y = 1400`, `Y3 = -1080`) -> tornozelo esbelto com maléolo medial (mais alto/anterior) e
 *     maléolo lateral (mais baixo/posterior) + tendão de Aquiles -> curva do calcanhar arredondado
 *     (`Y3 = -1214`, apoiado no piso) -> peito do pé (dorso) inclinado e arco plantar medial elevado
 *     -> antepé metatarsal chegando EXATAMENTE na altura dorsal da raiz dos 5 dedos!
 *  2. Os 5 dedos 3D individuais por pé emergem organicamente da ponte metatarsal com proporções
 *     femininas anime graciosas (hálux medial até o mindinho lateral) + 10 unhas 3D delicadas.
 */

type Vec3 = [number, number, number];

export interface AnkleDepthSamplers {
  evalFrontZ: (x2d: number, y2d: number) => number;
  evalBackZ: (x2d: number, y2d: number) => number;
  evalSeamZ: (x2d: number, y2d: number) => number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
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

const FOOT_PAL = {
  skinLit: hexToLinearRgb('#fde4d2'),
  skinBase: hexToLinearRgb('#fde2cf'),
  skinWarm: hexToLinearRgb('#fbdac5'),
  skinShade: hexToLinearRgb('#f6cdb8'),
  skinDeep: hexToLinearRgb('#efc1aa'),
  cuticleWall: hexToLinearRgb('#f4cab6'),
  trenchCrevice: hexToLinearRgb('#e6b69f'),
  nailLunula: hexToLinearRgb('#fdf2ec'),
  nailBed: hexToLinearRgb('#f8d6cd'),
  nailCrown: hexToLinearRgb('#fae0d8'),
  nailTip: hexToLinearRgb('#fff8f3'),
};

function getFootPalette(_variant: GenshinCharacterVariant) {
  return FOOT_PAL;
}

let _activeFootPal = FOOT_PAL;

const Y_FLOOR = -1214.0;

function makeFootVert(p: Vec3): ArticulatedVertex3D {
  return { rest: [p[0], p[1], p[2]] };
}

function pushOrientedTri(
  out: CurvedFlowTriangle3D[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  colorLin: [number, number, number],
  outHint: Vec3
): void {
  const e1x = b[0] - a[0],
    e1y = b[1] - a[1],
    e1z = b[2] - a[2];
  const e2x = c[0] - a[0],
    e2y = c[1] - a[1],
    e2z = c[2] - a[2];
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const dot = nx * outHint[0] + ny * outHint[1] + nz * outHint[2];
  const va = makeFootVert(a);
  const vb = makeFootVert(b);
  const vc = makeFootVert(c);
  if (dot >= 0) {
    out.push({
      a: va,
      b: vb,
      c: vc,
      layer: 'bodySkin',
      role: 'base',
      colorLin,
      explodeZ: 0,
      parkedOffset3D: [0, 0, 0],
    });
  } else {
    out.push({
      a: va,
      b: vc,
      c: vb,
      layer: 'bodySkin',
      role: 'base',
      colorLin,
      explodeZ: 0,
      parkedOffset3D: [0, 0, 0],
    });
  }
}

function pushOrientedQuad(
  out: CurvedFlowTriangle3D[],
  p00: Vec3,
  p10: Vec3,
  p11: Vec3,
  p01: Vec3,
  colorLin: [number, number, number],
  outHint: Vec3
): void {
  pushOrientedTri(out, p00, p10, p11, colorLin, outHint);
  pushOrientedTri(out, p00, p11, p01, colorLin, outHint);
}

/**
 * Avalia um ponto na seção transversal EXATA da canela em `y2d = 1400` (`Y3 = -1080`),
 * permitindo soldagem tangencial 100% invisível entre canela e tornozelo!
 */
function evalShinCutContour(
  side: -1 | 1,
  ang: number, // 0 = medial, π/2 = anterior (+Z), π = lateral, 3π/2 = posterior (-Z)
  samplers: AnkleDepthSamplers,
  y2d = 1400
): Vec3 {
  const xInner2d = side === 1 ? 624.2 : 577.0;
  const xOuter2d = side === 1 ? 666.5 : 534.0;
  // uLat: -1 medial -> +1 lateral
  const uLat = -Math.cos(ang);
  const t = (uLat + 1) * 0.5;
  const x2d = lerp(xInner2d, xOuter2d, t);
  const sinA = Math.sin(ang);
  const z =
    sinA >= 0
      ? samplers.evalFrontZ(x2d, y2d)
      : samplers.evalBackZ(x2d, y2d);
  return [x2d - 600, 320 - y2d, z];
}

interface ToeSpec {
  centerAbsX: number;
  tipDriftX: number;
  baseZ: number;
  tipZ: number;
  halfW: number;
  height: number;
  nailWidthRatio: number;
  nailLen: number;
}

/**
 * 5 dedos femininos anime proporcionais (encaixados lado a lado organicamente sem vãos quadrados,
 * acompanhando o arco metatarsal natural do hálux medial até o mindinho lateral!).
 */
const FOOT_TOE_SPECS: ToeSpec[] = [
  // 0. Hálux (Dedão medial)
  {
    centerAbsX: 28.4,
    tipDriftX: 0.8,
    baseZ: 42.5,
    tipZ: 76.5,
    halfW: 7.4,
    height: 14.4,
    nailWidthRatio: 0.70,
    nailLen: 10.2,
  },
  // 1. Segundo dedo
  {
    centerAbsX: 40.6,
    tipDriftX: 0.2,
    baseZ: 42.0,
    tipZ: 74.0,
    halfW: 4.9,
    height: 11.8,
    nailWidthRatio: 0.64,
    nailLen: 7.8,
  },
  // 2. Terceiro dedo
  {
    centerAbsX: 50.2,
    tipDriftX: -0.3,
    baseZ: 39.8,
    tipZ: 68.5,
    halfW: 4.6,
    height: 11.0,
    nailWidthRatio: 0.62,
    nailLen: 7.0,
  },
  // 3. Quarto dedo
  {
    centerAbsX: 59.0,
    tipDriftX: -0.9,
    baseZ: 36.2,
    tipZ: 61.5,
    halfW: 4.3,
    height: 10.0,
    nailWidthRatio: 0.60,
    nailLen: 6.2,
  },
  // 4. Quinto dedo (Mindinho lateral)
  {
    centerAbsX: 66.8,
    tipDriftX: -2.0,
    baseZ: 31.8,
    tipZ: 52.8,
    halfW: 3.9,
    height: 9.0,
    nailWidthRatio: 0.56,
    nailLen: 5.4,
  },
];

/**
 * Estação anatômica da curva contínua do tornozelo -> calcanhar -> arco plantar -> antepé.
 * Cada estação descreve o contorno transversal real ao longo da espinha curva (L suave do tornozelo ao antepé),
 * garantindo UMA ÚNICA MALHA CONTÍNUA sem nenhum colarinho ou costura solta!
 */
interface FootSpineStation {
  /** Posição do centro dorsal/frontal (`+Z` no tornozelo -> `+Y` no peito do pé) */
  frontY: number;
  frontZ: number;
  /** Posição do centro posterior/plantar (`-Z` no Aquiles -> `Y_FLOOR` no calcanhar/sola) */
  backY: number;
  backZ: number;
  /** Borda medial (`|X|`) e borda lateral (`|X|`) */
  xMed: number;
  xLat: number;
  /** Altura do levantamento do arco plantar medial (0 no tornozelo/calcanhar/antepé, >0 no médio-pé!) */
  medialArchLift: number;
  /** Saliência dos maléolos medial/lateral */
  medMalleolus: number;
  latMalleolus: number;
  /** Assimetria dorsal do peito do pé (mais alto medialmente no tálus/navicular) */
  medialInstepBias: number;
  /** Achatamento da sola (0 = redondo no tornozelo, 1 = sola anatômica apoiada no chão) */
  soleFlatness: number;
  /** Inclinação oblíqua da ponte metatarsal (`dZ` entre lado medial e lateral) */
  obliqueMetatarsalZ: number;
  /** Peso do tendão de Aquiles + depressões retro-maleolares */
  achillesWeight: number;
}

const FOOT_SPINE_STATIONS: FootSpineStation[] = [
  // 0. Costura EXATA da canela (`y = 1399`, `Y3 = -1079`) — substituída diretamente por `evalShinCutContour`!
  {
    frontY: -1079, frontZ: -13.0, backY: -1079, backZ: -70.6,
    xMed: 24.2, xLat: 66.5, medialArchLift: 0, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 0, soleFlatness: 0, obliqueMetatarsalZ: 0, achillesWeight: 0,
  },
  // 1. Estreitamento elegante acima do tornozelo (`Y = -1104`)
  {
    frontY: -1104, frontZ: -15.2, backY: -1104, backZ: -67.8,
    xMed: 27.0, xLat: 63.2, medialArchLift: 0, medMalleolus: 0.25, latMalleolus: 0.15,
    medialInstepBias: 0, soleFlatness: 0, obliqueMetatarsalZ: 0, achillesWeight: 0.75,
  },
  // 2. Altura dos Maléolos (medial mais alto, tendão de Aquiles bem definido) (`Y = -1126`)
  {
    frontY: -1124, frontZ: -13.8, backY: -1128, backZ: -69.2,
    xMed: 26.0, xLat: 64.0, medialArchLift: 0, medMalleolus: 1.0, latMalleolus: 0.72,
    medialInstepBias: 1.0, soleFlatness: 0, obliqueMetatarsalZ: 0, achillesWeight: 1.0,
  },
  // 3. Curva do Tornozelo -> Topo do Calcanhar e Início do Peito do Pé (`frontZ` avança suavemente!)
  {
    frontY: -1144, frontZ: -6.5, backY: -1158, backZ: -74.8,
    xMed: 25.8, xLat: 64.4, medialArchLift: 0, medMalleolus: 0.35, latMalleolus: 0.95,
    medialInstepBias: 3.2, soleFlatness: 0.14, obliqueMetatarsalZ: 0, achillesWeight: 0.50,
  },
  // 4. Calcanhar Posterior Arredondado (ápice traseiro do calcâneo `Z = -77.2`) + Alto do Peito do Pé
  {
    frontY: -1157, frontZ: 2.5, backY: -1185, backZ: -77.2,
    xMed: 26.4, xLat: 64.0, medialArchLift: 0, medMalleolus: 0, latMalleolus: 0.15,
    medialInstepBias: 4.8, soleFlatness: 0.45, obliqueMetatarsalZ: 0, achillesWeight: 0.0,
  },
  // 5. Curva Inferior do Calcanhar chegando ao Piso (`Y = -1209`) -> Médio Peito do Pé
  {
    frontY: -1167, frontZ: 11.0, backY: -1209, backZ: -69.5,
    xMed: 27.2, xLat: 64.0, medialArchLift: 0.6, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 5.2, soleFlatness: 0.82, obliqueMetatarsalZ: -1.0, achillesWeight: 0,
  },
  // 6. Apoio Firme do Calcanhar no Solo (`Y_FLOOR`) -> Início do Arco Plantar Medial
  {
    frontY: -1175, frontZ: 18.5, backY: Y_FLOOR, backZ: -50.0,
    xMed: 28.0, xLat: 64.6, medialArchLift: 5.5, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 5.0, soleFlatness: 0.94, obliqueMetatarsalZ: -2.2, achillesWeight: 0,
  },
  // 7. Arco Plantar Medial (elevação máxima +12.8px no lado medial) + Dorso Médio
  {
    frontY: -1183, frontZ: 25.5, backY: Y_FLOOR, backZ: -16.0,
    xMed: 28.6, xLat: 66.5, medialArchLift: 12.8, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 4.4, soleFlatness: 0.97, obliqueMetatarsalZ: -4.0, achillesWeight: 0,
  },
  // 8. Transição para a Bola do Pé (metatarsos descendo suavemente até o chão)
  {
    frontY: -1191, frontZ: 32.5, backY: Y_FLOOR, backZ: 14.0,
    xMed: 24.4, xLat: 69.2, medialArchLift: 6.2, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 3.4, soleFlatness: 0.99, obliqueMetatarsalZ: -6.2, achillesWeight: 0,
  },
  // 9. Bola do Pé / Cabeças dos Metatarsos (antepé apoiado firme no piso!)
  {
    frontY: -1197.0, frontZ: 38.5, backY: Y_FLOOR, backZ: 33.0,
    xMed: 21.2, xLat: 71.4, medialArchLift: 0.6, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 2.6, soleFlatness: 1.0, obliqueMetatarsalZ: -8.8, achillesWeight: 0,
  },
  // 10. Ponte Metatarsal / Raiz dos 5 Dedos (altura casa EXATAMENTE com o topo dos 5 dedos -> zero degrau!)
  {
    frontY: -1200.0, frontZ: 44.5, backY: Y_FLOOR, backZ: 42.5,
    xMed: 21.0, xLat: 71.2, medialArchLift: 0.0, medMalleolus: 0, latMalleolus: 0,
    medialInstepBias: 2.4, soleFlatness: 1.0, obliqueMetatarsalZ: -11.5, achillesWeight: 0,
  },
];

/**
 * Avalia um ponto da seção transversal contínua em uma estação `st` ao redor do perímetro `ang`:
 *  - `ang = 0`: borda medial (`uLat = -1`)
 *  - `ang = π/2`: topo / anterior (`+Z` no tornozelo -> dorso `+Y` no pé)
 *  - `ang = π`: borda lateral (`uLat = +1`)
 *  - `ang = 3π/2`: trás / sola (`-Z` no Aquiles -> planta `-Y` na sola)
 */
function evalFootStationPoint(
  side: -1 | 1,
  st: FootSpineStation,
  ang: number
): Vec3 {
  const cosA = Math.cos(ang); // +1 medial, -1 lateral
  const sinA = Math.sin(ang); // +1 front/dorsal, -1 back/plantar
  const uLat = -cosA; // -1 medial .. +1 lateral
  const tLat = (uLat + 1) * 0.5; // 0 medial .. 1 lateral

  // Centro da estação no plano YZ
  const cy = (st.frontY + st.backY) * 0.5;
  const cz = (st.frontZ + st.backZ) * 0.5;
  // Vetor semi-eixo apontando da base/trás para a frente/topo
  const hy = (st.frontY - st.backY) * 0.5;
  const hz = (st.frontZ - st.backZ) * 0.5;

  // Perfil transversal anatômico: mais arredondado no topo/dorso, levemente achatado na sola apoiada no chão!
  let vSign = sinA;
  if (st.soleFlatness > 0.01 && sinA < 0) {
    // Sola achatada com quinas arredondadas suaves (superelipse)
    const flatPow = lerp(1.0, 0.62, st.soleFlatness);
    vSign = -Math.pow(-sinA, flatPow);
  } else if (st.soleFlatness > 0.01 && sinA > 0) {
    const topPow = lerp(1.0, 0.85, st.soleFlatness);
    vSign = Math.pow(sinA, topPow);
  }

  let y = cy + hy * vSign;
  let z = cz + hz * vSign;

  // Largura medial -> lateral (com superelipse suave nos flancos)
  const cxAbs = (st.xMed + st.xLat) * 0.5;
  const halfW = (st.xLat - st.xMed) * 0.5;
  const lateralPow = lerp(1.0, 0.84, st.soleFlatness);
  const sx = Math.sign(uLat) * Math.pow(Math.abs(uLat), lateralPow);
  let xAbs = cxAbs + sx * halfW;

  // Saliências anatômicas dos maléolos (osso interno/externo do tornozelo)
  if (st.medMalleolus > 0 && uLat < -0.35) {
    xAbs -= st.medMalleolus * Math.pow((-uLat - 0.35) / 0.65, 1.6) * 3.8;
  }
  if (st.latMalleolus > 0 && uLat > 0.35) {
    xAbs += st.latMalleolus * Math.pow((uLat - 0.35) / 0.65, 1.6) * 3.4;
  }

  // Tendão de Aquiles + depressões retro-maleolares na parte traseira do tornozelo
  if (st.achillesWeight > 0 && sinA < -0.1) {
    const achillesPeak = Math.pow(clamp(-sinA - 0.55, 0, 0.45) / 0.45, 1.5);
    const retroHollow = Math.sin(clamp((-sinA - 0.1) / 0.65, 0, 1) * Math.PI);
    z -= achillesPeak * 3.4 * st.achillesWeight;
    z += retroHollow * 2.2 * st.achillesWeight * (1 - achillesPeak);
  }

  // Assimetria do peito do pé (dorso mais cheio medialmente, desce suavemente para o lado lateral!)
  if (st.medialInstepBias > 0 && sinA > -0.15) {
    const topW = clamp((sinA + 0.15) / 1.15, 0, 1);
    y += st.medialInstepBias * (1 - 2 * tLat) * 0.5 * topW;
  }

  // Arco Plantar Medial genuinamente elevado (levanta a metade medial da sola no médio-pé!)
  if (st.medialArchLift > 0 && sinA < 0.25) {
    const botW = clamp((0.25 - sinA) / 1.25, 0, 1);
    const medW = Math.pow(1 - tLat, 1.45);
    y += st.medialArchLift * botW * medW;
  }

  // Inclinação oblíqua da ponte metatarsal (lado do dedão mais à frente, lado do mindinho recua suavemente!)
  if (st.obliqueMetatarsalZ !== 0) {
    z += st.obliqueMetatarsalZ * tLat * tLat;
  }

  // Garante apoio limpo no chão sem atravessar abaixo de `Y_FLOOR`
  if (y < Y_FLOOR) y = Y_FLOOR;

  return [side * xAbs, y, z];
}

/**
 * Constrói um dedo do pé 3D individual esculpido com calota arredondada em U, cavidade
 * cuticular côncava REBAIXADA PARA DENTRO do dorso do dedo (`border -> trench`) e lâmina
 * ungueal curva assentada RENTE dentro da cavidade (100% manifold, zero unha colada por cima!).
 */
function buildSculptedToeAndNail(
  side: -1 | 1,
  toeIdx: number,
  spec: ToeSpec,
  out: CurvedFlowTriangle3D[]
): void {
  const isBigToe = toeIdx === 0;
  const len = spec.tipZ - spec.baseZ;

  // 16 colunas perimetrais (`ir = 0` no topo dorsal `+Y`, `cols 14, 15, 0, 1` na janela da unha ±40°)
  const N = 16;
  const baseAnglesDeg = [
    0, 19, 39, 62, 90, 114, 136, 158, 180, -158, -136, -114, -90, -62, -39, -19,
  ];
  const colAngles = baseAnglesDeg.map((deg) => (deg * Math.PI) / 180);

  // 6 anéis longitudinais com proporção realista de unha feminina do pé (terço distal do dedo!):
  // Hálux: unha squoval natural (`0.50 -> 0.89`), dedos 2..5: unhas curtas e delicadas (`0.56 -> 0.90`)
  const ringZFracs = isBigToe
    ? [-0.15, 0.22, 0.50, 0.64, 0.78, 0.89]
    : [-0.16, 0.24, 0.56, 0.68, 0.80, 0.90];

  interface ToeLocalPt {
    xAbs: number;
    y: number;
    z: number;
    cxAbs: number;
    cy: number;
    ry: number;
  }

  const rings: Vec3[][] = [];
  const ringData: ToeLocalPt[][] = [];
  const toeCenters: Vec3[] = [];

  for (let ri = 0; ri < ringZFracs.length; ri++) {
    const zFrac = ringZFracs[ri];
    const zBase = spec.baseZ + len * zFrac;
    const sOut = clamp(zFrac, 0, 1);
    const cxAbs = spec.centerAbsX + spec.tipDriftX * sOut * sOut;

    const waistFactor =
      1.0 - 0.08 * Math.sin(sOut * Math.PI) + 0.04 * Math.sin(sOut * sOut * Math.PI);
    // Ponta arredondada feminina (mantém boa largura até R5 para evitar ponta afiada!)
    const tipTaper =
      sOut > 0.78 ? Math.cos(((sOut - 0.78) / 0.22) * Math.PI * 0.24) : 1.0;
    const rx = spec.halfW * waistFactor * tipTaper;

    const yBot =
      Y_FLOOR +
      1.1 * Math.sin(clamp((sOut - 0.1) / 0.55, 0, 1) * Math.PI) +
      (sOut > 0.80 ? ((sOut - 0.80) / 0.20) * 1.6 : 0);
    const yTop =
      Y_FLOOR +
      spec.height *
        (1.0 - 0.20 * Math.pow(sOut, 1.12)) *
        (sOut > 0.80 ? 0.88 + 0.12 * tipTaper : 1.0);
    const cy = (yTop + yBot) * 0.5;
    const ry = Math.max(2.0, (yTop - yBot) * 0.5);

    toeCenters.push([side * cxAbs, cy, zBase]);
    const row: Vec3[] = new Array(N);
    const rDat: ToeLocalPt[] = new Array(N);

    for (let c = 0; c < N; c++) {
      const ang = colAngles[c];
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const flatBot = cosA < 0 ? 0.84 : 1.0;
      const sx = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.88);
      const sy = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.88) * flatBot;

      let xAbs = cxAbs + sx * rx;
      let y = cy + sy * ry;
      let z = zBase;

      // Arco cuticular proximal em U suave em R2 (colunas 14, 15, 0, 1, 2) com lábio cuticular sutil
      if (ri === 2 && (c <= 2 || c >= 14)) {
        const wFrac = Math.abs(sinA) / Math.sin((39 * Math.PI) / 180);
        z -= len * (isBigToe ? 0.055 : 0.045) * (1 - wFrac * wFrac);
        y += ry * 0.05;
      }
      // Almofadas laterais de pele (paroníquio) abraçando a cavidade ungueal em R3..R4
      if ((ri === 3 || ri === 4) && (c === 2 || c === 3 || c === 13 || c === 14)) {
        y += ry * (c === 2 || c === 14 ? 0.04 : 0.02);
      }
      // Avanço em U suave em R5 para ponta arredondada do dedo
      if (ri === 5) {
        z += len * 0.045 * (1 - sinA * sinA);
      }

      if (y < Y_FLOOR) y = Y_FLOOR;
      row[c] = [side * xAbs, y, z];
      rDat[c] = { xAbs, y, z, cxAbs, cy, ry };
    }
    rings.push(row);
    ringData.push(rDat);
  }

  // 1. Corpo do dedo (`R0 -> R5`), PULANDO a janela dorsal do leito ungueal (`ri >= 2` e `c ∈ {14,15,0,1}`)!
  const isNailDorsalCol = (c: number) => c === 14 || c === 15 || c === 0 || c === 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const cRef: Vec3 = [
      (toeCenters[ri][0] + toeCenters[ri + 1][0]) * 0.5,
      (toeCenters[ri][1] + toeCenters[ri + 1][1]) * 0.5,
      (toeCenters[ri][2] + toeCenters[ri + 1][2]) * 0.5,
    ];
    for (let c = 0; c < N; c++) {
      if (ri >= 2 && isNailDorsalCol(c)) continue;
      const cn = (c + 1) % N;
      const p00 = rings[ri][c];
      const p10 = rings[ri][cn];
      const p11 = rings[ri + 1][cn];
      const p01 = rings[ri + 1][c];

      const midX = (p00[0] + p10[0] + p11[0] + p01[0]) * 0.25;
      const midY = (p00[1] + p10[1] + p11[1] + p01[1]) * 0.25;
      const midZ = (p00[2] + p10[2] + p11[2] + p01[2]) * 0.25;
      const outHint: Vec3 = [midX - cRef[0], midY - cRef[1], (midZ - cRef[2]) * 0.15];

      const cosMid = (Math.cos(colAngles[c]) + Math.cos(colAngles[cn])) * 0.5;
      const col =
        cosMid < -0.35
          ? _activeFootPal.skinDeep
          : cosMid > 0.25
            ? _activeFootPal.skinLit
            : _activeFootPal.skinWarm;
      pushOrientedQuad(out, p00, p10, p11, p01, col, outHint);
    }
  }

  // Fechamento proximal embutido dentro da ponte metatarsal
  const baseCap: Vec3 = [toeCenters[0][0], toeCenters[0][1], spec.baseZ - 6.0];
  for (let c = 0; c < N; c++) {
    const cn = (c + 1) % N;
    pushOrientedTri(out, rings[0][c], rings[0][cn], baseCap, _activeFootPal.skinWarm, [0, 0, -1]);
  }

  // 2. Calota 5×5 toda em quads arredondada em U na ponta do dedo, costurada 1-para-1 em `R5[0..15]`
  const capGrid: Vec3[][] = Array.from({ length: 5 }, () => new Array(5));
  const r5 = rings[5];
  capGrid[0][4] = r5[14];
  capGrid[1][4] = r5[15];
  capGrid[2][4] = r5[0];
  capGrid[3][4] = r5[1];
  capGrid[4][4] = r5[2];
  capGrid[4][3] = r5[3];
  capGrid[4][2] = r5[4];
  capGrid[4][1] = r5[5];
  capGrid[4][0] = r5[6];
  capGrid[3][0] = r5[7];
  capGrid[2][0] = r5[8];
  capGrid[1][0] = r5[9];
  capGrid[0][0] = r5[10];
  capGrid[0][1] = r5[11];
  capGrid[0][2] = r5[12];
  capGrid[0][3] = r5[13];

  const r5Center = toeCenters[5];
  const r5Top = ringData[5][0];
  const capRx = Math.abs(ringData[5][4].xAbs - r5Top.cxAbs);
  const capRy = r5Top.ry;
  const domeDepth = Math.max(1.8, (spec.tipZ - r5Center[2]) * 0.92);

  for (let gi = 1; gi <= 3; gi++) {
    for (let gj = 1; gj <= 3; gj++) {
      const nx = (gi - 2) / 2;
      const ny = (gj - 2) / 2;
      const rSq = Math.min(0.90, (nx * nx + ny * ny) * 0.65);
      const sqircle = 1.0 - 0.05 * nx * nx * ny * ny;
      const xAbs = r5Top.cxAbs + nx * capRx * sqircle;
      const y = Math.max(Y_FLOOR, r5Top.cy + ny * capRy * sqircle);
      const z =
        r5Center[2] +
        len * 0.04 * (1 - nx * nx) +
        domeDepth * Math.sqrt(Math.max(0.08, 1.0 - rSq));
      capGrid[gi][gj] = [side * xAbs, y, z];
    }
  }

  for (let gi = 0; gi < 4; gi++) {
    for (let gj = 0; gj < 4; gj++) {
      const col = gj >= 2 ? _activeFootPal.skinLit : _activeFootPal.skinBase;
      pushOrientedQuad(
        out,
        capGrid[gi][gj],
        capGrid[gi + 1][gj],
        capGrid[gi + 1][gj + 1],
        capGrid[gi][gj + 1],
        col,
        [0, 0.15, 1]
      );
    }
  }

  // 3. CAVIDADE UNGUEAL CÔNCAVA REBAIXADA (`borderV -> trenchV`) + UNHA ESCULPIDA RENTE (`plateV`)!
  const bCols = [14, 15, 0, 1, 2];
  const borderV: Vec3[] = [
    rings[2][bCols[0]],
    rings[2][bCols[1]],
    rings[2][bCols[2]],
    rings[2][bCols[3]],
    rings[2][bCols[4]],
    rings[3][bCols[4]],
    rings[4][bCols[4]],
    rings[5][bCols[4]],
    rings[5][bCols[3]],
    rings[5][bCols[2]],
    rings[5][bCols[1]],
    rings[5][bCols[0]],
    rings[4][bCols[0]],
    rings[3][bCols[0]],
  ];
  const borderDat: ToeLocalPt[] = [
    ringData[2][bCols[0]],
    ringData[2][bCols[1]],
    ringData[2][bCols[2]],
    ringData[2][bCols[3]],
    ringData[2][bCols[4]],
    ringData[3][bCols[4]],
    ringData[4][bCols[4]],
    ringData[5][bCols[4]],
    ringData[5][bCols[3]],
    ringData[5][bCols[2]],
    ringData[5][bCols[1]],
    ringData[5][bCols[0]],
    ringData[4][bCols[0]],
    ringData[3][bCols[0]],
  ];

  let zMid = 0;
  for (let k = 0; k < 14; k++) zMid += borderDat[k].z;
  zMid /= 14;
  const zSpan = Math.max(2.0, borderDat[9].z - borderDat[2].z);
  const wSpan = Math.max(1.2, Math.abs(borderDat[5].xAbs - borderDat[5].cxAbs));
  const avgRy = (ringData[2][0].ry + ringData[4][0].ry) * 0.5;
  const trenchDepth = avgRy * (isBigToe ? 0.16 : 0.14);

  // Sulco cuticular T[0..13] esculpido PARA DENTRO do dorso do dedo (`-trenchDepth` em Y!)
  const trenchV: Vec3[] = new Array(14);
  for (let k = 0; k < 14; k++) {
    const bd = borderDat[k];
    const isDistalEdge = k >= 7 && k <= 11;
    const insetZ = isDistalEdge ? 0.04 : 0.10;
    const insetW = isDistalEdge ? 0.07 : 0.10;
    const tz = bd.z + (zMid - bd.z) * insetZ;
    const tw = (bd.xAbs - bd.cxAbs) * (1 - insetW);
    const ty = bd.y - trenchDepth * (isDistalEdge ? 0.45 : 1.0);
    trenchV[k] = [side * (bd.cxAbs + tw), ty, tz];
  }

  // Lâmina ungueal curva 4×5 (`plateV`) emergindo DE DENTRO da cavidade e assentada RENTE ao dedo!
  // `rFracs = [0.0, 0.28, 0.82, 1.0]` dá borda livre delicada (18%) e ZERO dobra sobre `trenchV`!
  const plateV: Vec3[][] = Array.from({ length: 4 }, () => new Array(5));
  const rFracs = [0.0, 0.28, 0.82, 1.0];
  const cFracs = [-1.0, -0.48, 0.0, 0.48, 1.0];
  const zNailStart = borderDat[2].z + zSpan * 0.10;
  const zNailEnd = borderDat[9].z - zSpan * 0.08;
  const wNailHalf = wSpan * (isBigToe ? 0.86 : 0.82);

  const yProxCrown = borderDat[2].y;
  const yDistCrown = borderDat[9].y;
  const yProxSide = borderDat[0].y;
  const yDistSide = borderDat[7].y;
  const cxProx = borderDat[2].cxAbs;
  const cxDist = borderDat[9].cxAbs;

  for (let r = 0; r < 4; r++) {
    const rf = rFracs[r];
    const skinCrownY = lerp(yProxCrown, yDistCrown, rf);
    const skinSideY = lerp(yProxSide, yDistSide, rf);
    const cxLocal = lerp(cxProx, cxDist, rf);

    for (let c = 0; c < 5; c++) {
      const cf = cFracs[c];
      const absC = Math.abs(cf);
      let z = lerp(zNailStart, zNailEnd, rf);
      let w = wNailHalf * cf;

      if (r === 0) {
        z += zSpan * 0.085 * (absC * absC - 0.15);
        w *= 1 - 0.12 * absC;
      } else if (r === 3) {
        z += zSpan * 0.035 * (1 - absC * absC);
        w *= 1 - 0.10 * absC;
      } else {
        w *= 1 - 0.02 * absC;
      }

      // Curvatura transversal rente à pele: bordas laterais mergulham DENTRO da cavidade,
      // centro acompanha rente o dorso natural do dedo!
      const arch = Math.cos(clamp(absC, 0, 1) * Math.PI * 0.5);
      const localSkinY = skinSideY + (skinCrownY - skinSideY) * arch;
      const edgeEmbed = -avgRy * 0.045 * (1 - arch);
      const centerFlush = avgRy * 0.02 * arch;
      const cuticleDip = r === 0 ? -avgRy * 0.045 : 0;
      const tipLift = r === 3 ? avgRy * 0.008 : 0;
      const y = localSkinY + edgeEmbed + centerFlush + cuticleDip + tipLift;

      plateV[r][c] = [side * (cxLocal + w), y, z];
    }
  }

  const platePerim: Vec3[] = [
    plateV[0][0],
    plateV[0][1],
    plateV[0][2],
    plateV[0][3],
    plateV[0][4],
    plateV[1][4],
    plateV[2][4],
    plateV[3][4],
    plateV[3][3],
    plateV[3][2],
    plateV[3][1],
    plateV[3][0],
    plateV[2][0],
    plateV[1][0],
  ];

  // Costura manifold da cavidade do dedo do pé (`borderV -> trenchV -> platePerim`)
  for (let k = 0; k < 14; k++) {
    const kn = (k + 1) % 14;
    const isDistal = k >= 7 && k <= 10;
    pushOrientedQuad(
      out,
      borderV[k],
      borderV[kn],
      trenchV[kn],
      trenchV[k],
      isDistal ? _activeFootPal.skinLit : _activeFootPal.cuticleWall,
      [0, 1, 0.2]
    );
    pushOrientedQuad(
      out,
      trenchV[k],
      trenchV[kn],
      platePerim[kn],
      platePerim[k],
      isDistal ? _activeFootPal.cuticleWall : _activeFootPal.trenchCrevice,
      [0, 1, 0.2]
    );
  }

  // Lâmina da unha do pé esculpida dentro da cavidade
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const isCenter = c === 1 || c === 2;
      const col =
        r === 2
          ? _activeFootPal.nailTip
          : r === 0
            ? isCenter
              ? _activeFootPal.nailLunula
              : _activeFootPal.nailBed
            : isCenter
              ? _activeFootPal.nailCrown
              : _activeFootPal.nailBed;
      pushOrientedQuad(
        out,
        plateV[r][c],
        plateV[r][c + 1],
        plateV[r + 1][c + 1],
        plateV[r + 1][c],
        col,
        [0, 1, 0.2]
      );
    }
  }
}

/**
 * Constrói um pé anatômico 3D completo em PEÇA ÚNICA CONTÍNUA (`side = -1` esquerdo ou `side = +1` direito).
 */
function buildSingleAnatomicalFoot(
  side: -1 | 1,
  samplers: AnkleDepthSamplers,
  out: CurvedFlowTriangle3D[]
): void {
  const PERIM_SEGS = 24;
  const rows: Vec3[][] = [];
  const centers: Vec3[] = [];

  for (let sIdx = 0; sIdx < FOOT_SPINE_STATIONS.length; sIdx++) {
    const st = FOOT_SPINE_STATIONS[sIdx];
    const row: Vec3[] = [];
    let sx = 0,
      sy = 0,
      sz = 0;

    for (let p = 0; p < PERIM_SEGS; p++) {
      const ang = (p / PERIM_SEGS) * Math.PI * 2;
      let pt3 =
        sIdx === 0
          ? evalShinCutContour(side, ang, samplers, 1399)
          : evalFootStationPoint(side, st, ang);
      if (sIdx === 0) {
        // Recuo sub-milimétrico (0.2px) dentro do corte da canela para solda 100% invisível em 360°
        const cxAnk = side * 44.9;
        const czAnk = -43.8;
        pt3 = [
          cxAnk + (pt3[0] - cxAnk) * 0.992,
          pt3[1],
          czAnk + (pt3[2] - czAnk) * 0.992,
        ];
      }
      row.push(pt3);
      sx += pt3[0];
      sy += pt3[1];
      sz += pt3[2];
    }
    rows.push(row);
    centers.push([sx / PERIM_SEGS, sy / PERIM_SEGS, sz / PERIM_SEGS]);
  }

  // Costura contínua da canela (`sIdx = 0`) até a ponte dos dedos (`sIdx = last`)
  for (let sIdx = 0; sIdx < rows.length - 1; sIdx++) {
    const cRef: Vec3 = [
      (centers[sIdx][0] + centers[sIdx + 1][0]) * 0.5,
      (centers[sIdx][1] + centers[sIdx + 1][1]) * 0.5,
      (centers[sIdx][2] + centers[sIdx + 1][2]) * 0.5,
    ];
    for (let p = 0; p < PERIM_SEGS; p++) {
      const np = (p + 1) % PERIM_SEGS;
      const p00 = rows[sIdx][p];
      const p10 = rows[sIdx][np];
      const p11 = rows[sIdx + 1][np];
      const p01 = rows[sIdx + 1][p];

      const midX = (p00[0] + p10[0] + p11[0] + p01[0]) * 0.25;
      const midY = (p00[1] + p10[1] + p11[1] + p01[1]) * 0.25;
      const midZ = (p00[2] + p10[2] + p11[2] + p01[2]) * 0.25;
      const outHint: Vec3 = [midX - cRef[0], midY - cRef[1], midZ - cRef[2]];

      const angMid = ((p + 0.5) / PERIM_SEGS) * Math.PI * 2;
      const sinA = Math.sin(angMid);
      const isArchHollow = sIdx >= 6 && sIdx <= 8 && sinA < -0.15 && Math.cos(angMid) > 0.1;
      // Na junta superior (`sIdx === 0`), casa exatamente a cor da frente (`#fde2cf`) e costas (`#fbdac5`) da canela!
      const col =
        sIdx === 0
          ? sinA >= 0
            ? _activeFootPal.skinBase
            : _activeFootPal.skinWarm
          : isArchHollow
            ? _activeFootPal.skinDeep
            : sinA > 0.25
              ? _activeFootPal.skinLit
              : sinA < -0.35
                ? _activeFootPal.skinShade
                : _activeFootPal.skinBase;

      pushOrientedQuad(out, p00, p10, p11, p01, col, outHint);
    }
  }

  // Fechamento estanque suave da ponte metatarsal frontal (`sIdx = last`, mesclando com a pele dos dedos!)
  const lastRow = rows[rows.length - 1];
  const lastCenter = centers[centers.length - 1];
  const frontApex: Vec3 = [lastCenter[0], lastCenter[1], lastCenter[2] + 2.0];
  for (let p = 0; p < PERIM_SEGS; p++) {
    const np = (p + 1) % PERIM_SEGS;
    pushOrientedTri(out, lastRow[p], lastRow[np], frontApex, _activeFootPal.skinWarm, [0, 0, 1]);
  }

  // 5 Dedos Esculpidos + 5 Cavidades Ungueais Rebaixadas + 5 Unhas Integradas por Pé
  for (let ti = 0; ti < FOOT_TOE_SPECS.length; ti++) {
    buildSculptedToeAndNail(side, ti, FOOT_TOE_SPECS[ti], out);
  }
}

/**
 * Constrói ambos os pés anatômicos 3D completos em peça única contínua (`-1` esquerdo e `+1` direito),
 * 10 dedos esculpidos e 10 unhas dos pés, soldados perfeitamente às canelas em `y = 1400`.
 */
export function buildGenshinTrue3DAnatomicalFeet(
  samplers: AnkleDepthSamplers,
  variant: GenshinCharacterVariant = 'blue_genshin'
): CurvedFlowTriangle3D[] {
  _activeFootPal = getFootPalette(variant);
  const triangles: CurvedFlowTriangle3D[] = [];
  buildSingleAnatomicalFoot(-1, samplers, triangles);
  buildSingleAnatomicalFoot(1, samplers, triangles);
  return triangles;
}
