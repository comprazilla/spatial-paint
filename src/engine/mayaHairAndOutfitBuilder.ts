import {
  AnatomyMeshData,
  FastPolygonIndex,
  Pt2,
  RgbLin,
  dedupePoly,
  fastSignedDist,
  hex,
  sampleCatmullRom,
  triangulateContinuousPolygon,
} from './mayaOilBrushPainting';

/**
 * mayaHairAndOutfitBuilder.ts
 *
 * CABELO RUIVO FORTICHE & FIGURINO COMPLETO DA MAYA (PASSO 1 COMPLETO — 0° FRENTE)
 *
 * Construído com o MESMO pipeline contínuo de silhueta orgânica + triangulação isotrópica
 * Delaunay (Lawson) + campo volumétrico de distância assinada C1 usado na anatomia:
 *  - ZERO linhas pretas, ZERO bolinhas, ZERO listras mecânicas;
 *  - ZERO pele vazando nas axilas, entrepernas ou gola;
 *  - Cada peça em sua camada Z correta com sombras de contato e relevo de tecido/fios!
 *
 * Peças fiéis ao Prompt Salvo (docs/PROMPT_MAYA_RUIVA.md):
 *  1. Cabelo Ruivo Acobreado (raízes cobre-escuro -> laranja-queimado -> pontas dourado-mel):
 *     - Trás volumoso em ondas soltas até meio das costas + meio rabo alto bagunçado atrás da coroa;
 *     - Frente: franja longa em cortina emoldurando o rosto + 2 mechas finas onduladas nos ombros + presilha metálica.
 *  2. Regata creme justa por baixo, com decote suave e alças sobre as clavículas.
 *  3. Jaqueta cropped verde-musgo aberta com lapelas estruturadas, mangas arregaçadas no antebraço e bolsos.
 *  4. Calça cargo cinza-grafite de cintura alta com bolsos laterais retos sob medida e pregas nos joelhos.
 *  5. Cinto de couro marrom com passantes e fivela retangular de latão escovado.
 *  6. Botas curtas de couro marrom-escuro com cadarços cruzados, ilhoses de latão e solado tratorado.
 */

export type MayaLayerCategory = 'hairBack' | 'clothesBack' | 'clothesFront' | 'hairFront';

export interface VolumetricStyledLayer extends AnatomyMeshData {
  id: string;
  category: MayaLayerCategory;
  zOffset: number;
  /** 0 = tecido fosco, 1 = couro acetinado, 2 = metal/latão, 3 = cabelo ruivo anisotrópico */
  materialType: Float32Array;
  /** Direção de fluxo 2D (fx, fy) p/ brilho dos fios de cabelo e trama de tecido */
  flowDir: Float32Array;
}

export interface MayaCompleteOutfitAndHair {
  layers: VolumetricStyledLayer[];
  hairTriangles: number;
  outfitTriangles: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix3(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp(t, 0, 1);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function mirrorRightToClosed(rightSide: Pt2[]): Pt2[] {
  const out: Pt2[] = [...rightSide];
  for (let i = rightSide.length - 2; i >= 1; i--) {
    out.push([-rightSide[i][0], rightSide[i][1]]);
  }
  return out;
}

function mirrorPolyX(pts: Pt2[]): Pt2[] {
  return pts.map(([x, y]) => [-x, y] as Pt2).reverse();
}

/** Retângulo arredondado limpo (sem inflar em octógono/losango!) */
function makeRoundedQuad(
  tl: Pt2,
  tr: Pt2,
  br: Pt2,
  bl: Pt2,
  bevel = 3.0
): Pt2[] {
  const pts: Pt2[] = [];
  const corners: Array<[Pt2, Pt2, Pt2]> = [
    [bl, tl, tr],
    [tl, tr, br],
    [tr, br, bl],
    [br, bl, tl],
  ];
  for (const [prev, curr, next] of corners) {
    const d1x = prev[0] - curr[0], d1y = prev[1] - curr[1];
    const l1 = Math.hypot(d1x, d1y) || 1;
    const d2x = next[0] - curr[0], d2y = next[1] - curr[1];
    const l2 = Math.hypot(d2x, d2y) || 1;
    const b = Math.min(bevel, l1 * 0.3, l2 * 0.3);
    const pA: Pt2 = [curr[0] + (d1x / l1) * b, curr[1] + (d1y / l1) * b];
    const pB: Pt2 = [curr[0] + (d2x / l2) * b, curr[1] + (d2y / l2) * b];
    const mid: Pt2 = [
      curr[0] * 0.5 + (pA[0] + pB[0]) * 0.25,
      curr[1] * 0.5 + (pA[1] + pB[1]) * 0.25,
    ];
    pts.push(pA, mid, pB);
  }
  return dedupePoly(pts, 0.8);
}

function domeFromSignedDist(sd: number, maxThick: number, scale = 0.85): number {
  const u = clamp(sd / maxThick, -0.35, 1.0);
  if (u >= 0) {
    const s = 1 - u;
    return (Math.sqrt(1.06 - s * s) - Math.sqrt(0.06)) * maxThick * scale;
  }
  const slopeAtZero = (1.0 / Math.sqrt(0.06)) * 0.42;
  return u * slopeAtZero * maxThick * scale;
}

interface BuildPieceSpec {
  id: string;
  category: MayaLayerCategory;
  zOffset: number;
  poly: Pt2[];
  edgeLen: number;
  maxPasses?: number;
  matType: number;
  evalHeight: (x: number, y: number, idx: FastPolygonIndex) => number;
  evalStyle: (
    x: number,
    y: number,
    idx: FastPolygonIndex
  ) => { col: RgbLin; ao: number; mat?: number; flow?: Pt2 };
}

function buildVolumetricPiece(spec: BuildPieceSpec): VolumetricStyledLayer {
  const { verts, indices, idx } = triangulateContinuousPolygon(
    spec.poly,
    () => spec.edgeLen,
    spec.maxPasses ?? 3
  );
  const vCount = verts.length;

  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const ao = new Float32Array(vCount);
  const relief = new Float32Array(vCount);
  const materialType = new Float32Array(vCount);
  const flowDir = new Float32Array(vCount * 2);

  const eps = 1.6;
  for (let i = 0; i < vCount; i++) {
    const [x, y] = verts[i];
    const h = spec.evalHeight(x, y, idx);
    const hx1 = spec.evalHeight(x + eps, y, idx);
    const hx0 = spec.evalHeight(x - eps, y, idx);
    const hy1 = spec.evalHeight(x, y + eps, idx);
    const hy0 = spec.evalHeight(x, y - eps, idx);

    const dhdx = (hx1 - hx0) / (2 * eps);
    const dhdy = (hy1 - hy0) / (2 * eps);

    let nx = -dhdx;
    let ny = -dhdy;
    let nz = 1.0;
    const invLen = 1 / Math.hypot(nx, ny, nz);
    nx *= invLen;
    ny *= invLen;
    nz *= invLen;

    const styled = spec.evalStyle(x, y, idx);
    const fl = styled.flow ?? [0, -1];
    const flLen = Math.hypot(fl[0], fl[1]) || 1;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = spec.zOffset;

    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;

    colors[i * 3] = styled.col[0];
    colors[i * 3 + 1] = styled.col[1];
    colors[i * 3 + 2] = styled.col[2];

    ao[i] = clamp(styled.ao, 0, 0.92);
    relief[i] = clamp(h / 45, 0, 1);
    materialType[i] = styled.mat ?? spec.matType;
    flowDir[i * 2] = fl[0] / flLen;
    flowDir[i * 2 + 1] = fl[1] / flLen;
  }

  return {
    id: spec.id,
    category: spec.category,
    zOffset: spec.zOffset,
    positions,
    normals,
    colors,
    ao,
    relief,
    materialType,
    flowDir,
    indices: new Uint32Array(indices),
    vertexCount: vCount,
    triangleCount: Math.floor(indices.length / 3),
  };
}

function mergeLayers(
  id: string,
  category: MayaLayerCategory,
  zOffset: number,
  parts: VolumetricStyledLayer[]
): VolumetricStyledLayer {
  let totalV = 0;
  let totalI = 0;
  for (const p of parts) {
    totalV += p.vertexCount;
    totalI += p.indices.length;
  }

  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const colors = new Float32Array(totalV * 3);
  const ao = new Float32Array(totalV);
  const relief = new Float32Array(totalV);
  const materialType = new Float32Array(totalV);
  const flowDir = new Float32Array(totalV * 2);
  const indices = new Uint32Array(totalI);

  let vOff = 0;
  let iOff = 0;
  for (const p of parts) {
    positions.set(p.positions, vOff * 3);
    normals.set(p.normals, vOff * 3);
    colors.set(p.colors, vOff * 3);
    ao.set(p.ao, vOff);
    relief.set(p.relief, vOff);
    materialType.set(p.materialType, vOff);
    flowDir.set(p.flowDir, vOff * 2);
    for (let k = 0; k < p.indices.length; k++) {
      indices[iOff + k] = p.indices[k] + vOff;
    }
    vOff += p.vertexCount;
    iOff += p.indices.length;
  }

  return {
    id,
    category,
    zOffset,
    positions,
    normals,
    colors,
    ao,
    relief,
    materialType,
    flowDir,
    indices,
    vertexCount: totalV,
    triangleCount: Math.floor(totalI / 3),
  };
}

// ============================================================================
// PALETA OFICIAL DA MAYA (docs/PROMPT_MAYA_RUIVA.md)
// ============================================================================
const HAIR_ROOT = hex('#691e09');      // Raízes cobre-escuro
const HAIR_MID = hex('#c94a12');       // Laranja-queimado vibrante
const HAIR_TIP = hex('#ea9632');       // Pontas dourado-mel
const HAIR_DEEP = hex('#4a1406');      // Profundidade entre ondas

const TANK_BASE = hex('#ece2d0');      // Regata creme justa
const TANK_WARM = hex('#dfd1ba');      // Sombra quente do algodão

const JACKET_OLIVE = hex('#526541');   // Jaqueta cropped verde-musgo
const JACKET_DARK = hex('#37462b');    // Lapela/forro/dobras musgo escuro
const JACKET_LIGHT = hex('#667b52');   // Realce musgo suave

const CARGO_BASE = hex('#404752');     // Calça cargo cinza-grafite
const CARGO_DARK = hex('#2c323b');     // Dobras e bolsos grafite fundo
const CARGO_LIGHT = hex('#565f6d');    // Trama iluminada

const LEATHER_BELT = hex('#6f3d21');   // Cinto couro marrom
const BRASS_GOLD = hex('#cfa044');     // Fivela latão escovado
const SILVER_CLIP = hex('#c4bcb0');    // Presilha metálica simples

const BOOT_LEATHER = hex('#42271b');   // Botas couro marrom-escuro
const BOOT_TIP = hex('#553423');       // Biqueira polida
const BOOT_SOLE = hex('#1f1816');      // Solado tratorado escuro

// ============================================================================
// 1. CABELO RUIVO ACOBREADO (ONDAS SOLTAS VOLUMOSAS + MEIO RABO BAGUNÇADO + FRANJA)
// ============================================================================
function buildHairBackLayers(): VolumetricStyledLayer {
  // A) Meio rabo alto bagunçado orgânico atrás da coroa (mechas soltas assimétricas — nada de "bolinho" redondo!)
  const bunCtrl: Pt2[] = [
    [-2, 1136],
    [14, 1142],
    [28, 1134],
    [40, 1138], // mecha bagunçada solta à direita!
    [47, 1122],
    [36, 1106],
    [24, 1094],
    [-22, 1094],
    [-38, 1106],
    [-46, 1120], // mecha bagunçada à esquerda!
    [-34, 1135],
    [-18, 1141],
  ];
  const bunPoly = dedupePoly(sampleCatmullRom(bunCtrl, 3, true), 2.0);

  const bunLayer = buildVolumetricPiece({
    id: 'maya_hair_halfup_bun',
    category: 'hairBack',
    zOffset: -10,
    poly: bunPoly,
    edgeLen: 7.0,
    matType: 3,
    evalHeight: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      let h = domeFromSignedDist(sd, 22, 0.90);
      const wave = Math.sin(x * 0.16 + y * 0.08) * 2.8 + Math.cos(x * 0.24 - y * 0.10) * 1.6;
      h += wave * smoothstep(2, 12, sd);
      return h;
    },
    evalStyle: (x, y, idx) => {
      const tTop = smoothstep(1096, 1140, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, tTop * 0.85);
      col = mix3(col, HAIR_TIP, smoothstep(1124, 1143, y) * 0.42);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao =
        (1 - smoothstep(0, 6.5, sd)) * 0.26 +
        smoothstep(1112, 1094, y) * 0.42 +
        (0.5 - 0.5 * Math.sin(x * 0.16 + y * 0.08)) * 0.18;
      return { col, ao, flow: [0.22, -0.97] };
    },
  });

  // B) Massa principal longa em ONDAS SOLTAS E VOLUMOSAS até o meio das costas (contorno ondulado real!)
  const backCascadeCtrl: Pt2[] = [
    [0, 1114],
    [28, 1112],
    [52, 1096],
    [64, 1068],
    [66, 1034], // leve cintura de onda perto da orelha
    [76, 998],  // 1ª grande onda volumosa!
    [72, 956],
    [88, 916],  // 2ª onda caindo atrás do ombro!
    [106, 876],
    [118, 834], // 3ª onda volumosa atrás do braço!
    [110, 792],
    [115, 756], // ponta ondulada lateral!
    [98, 728],
    [82, 744],
    [66, 720],
    [48, 740],
    [30, 724],
    [10, 742],
    [-10, 722],
    [-30, 742],
    [-48, 718],
    [-68, 738],
    [-86, 720],
    [-104, 744],
    [-116, 766], // ponta ondulada esquerda assimétrica!
    [-108, 804],
    [-117, 846],
    [-104, 888],
    [-86, 926],
    [-73, 964],
    [-77, 1004],
    [-65, 1040],
    [-63, 1072],
    [-49, 1098],
    [-26, 1112],
  ];
  const backCascadePoly = dedupePoly(sampleCatmullRom(backCascadeCtrl, 3, true), 2.5);

  const cascadeLayer = buildVolumetricPiece({
    id: 'maya_hair_back_cascade',
    category: 'hairBack',
    zOffset: -8,
    poly: backCascadePoly,
    edgeLen: 9.5,
    matType: 3,
    evalHeight: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      let h = domeFromSignedDist(sd, 34, 0.88);
      // 5 ondas soltas escultóricas contínuas descendo pelas costas
      const wavePhase = x * 0.082 + Math.sin(y * 0.028) * 1.55;
      const lockRidge = Math.cos(wavePhase * 1.65) * 4.5 + Math.sin(x * 0.13 - y * 0.024) * 2.4;
      h += lockRidge * smoothstep(3, 16, sd);
      return h;
    },
    evalStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      // Gradiente oficial: raízes cobre-escuro -> laranja-queimado -> pontas dourado-mel!
      const tDown = smoothstep(1098, 730, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, smoothstep(0.0, 0.48, tDown));
      col = mix3(col, HAIR_TIP, smoothstep(0.52, 1.0, tDown) * 0.90);
      const waveVal = 0.5 + 0.5 * Math.cos(x * 0.082 * 1.65 + Math.sin(y * 0.028) * 2.5);
      col = mix3(HAIR_DEEP, col, 0.48 + 0.52 * waveVal);

      // Sombras projetadas atrás da cabeça, pescoço e ombros para profundidade real
      const behindHead = Math.exp(-Math.pow(ax / 50, 2)) * smoothstep(935, 1020, y) * 0.52;
      const behindNeck = Math.exp(-Math.pow(ax / 44, 2)) * smoothstep(860, 955, y) * smoothstep(1010, 945, y) * 0.58;
      const behindTorso = Math.exp(-Math.pow(ax / 92, 2)) * smoothstep(710, 880, y) * 0.45;
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao =
        Math.max(behindHead, behindNeck, behindTorso) +
        (1 - waveVal) * 0.20 +
        (1 - smoothstep(0, 7, sd)) * 0.14;

      const flowX = Math.cos(y * 0.028) * 0.24 + (x >= 0 ? 0.10 : -0.10);
      return { col, ao, flow: [flowX, -0.96] };
    },
  });

  return mergeLayers('maya_hair_back', 'hairBack', -8, [bunLayer, cascadeLayer]);
}

function buildHairFrontLayers(): VolumetricStyledLayer {
  // A) Franja lateral longa em cortina — Lado Esquerdo (partição natural em X = -8, Y = 1106)
  const bangLeftCtrl: Pt2[] = [
    [-8, 1112],
    [-26, 1109],
    [-46, 1094],
    [-58, 1068],
    [-61, 1034],
    [-58, 998],
    [-51, 968],
    [-45, 984],
    [-46, 1018],
    [-44, 1048],
    [-34, 1068],
    [-19, 1080],
    [-7, 1094],
  ];

  // B) Franja lateral longa em cortina — Lado Direito (arco suave cobrindo a testa alta e deixando olhos livres!)
  const bangRightCtrl: Pt2[] = [
    [-8, 1112],
    [14, 1114],
    [38, 1101],
    [55, 1076],
    [61, 1040],
    [59, 1002],
    [51, 964],
    [45, 982],
    [46, 1018],
    [43, 1050],
    [30, 1069],
    [12, 1080],
    [-6, 1092],
  ];

  const makeBangPiece = (id: string, ctrl: Pt2[], side: -1 | 1) =>
    buildVolumetricPiece({
      id,
      category: 'hairFront',
      zOffset: 16,
      poly: dedupePoly(sampleCatmullRom(ctrl, 3, true), 1.8),
      edgeLen: 6.0,
      matType: 3,
      evalHeight: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        let h = domeFromSignedDist(sd, 15, 0.94);
        const curveWave = Math.sin((x * side - y * 0.30) * 0.16) * 2.2;
        h += curveWave * smoothstep(2, 9, sd);
        return h;
      },
      evalStyle: (x, y, idx) => {
        const tLen = smoothstep(1112, 966, y);
        let col = mix3(HAIR_ROOT, HAIR_MID, smoothstep(0.0, 0.52, tLen));
        col = mix3(col, HAIR_TIP, smoothstep(0.60, 1.0, tLen) * 0.72);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const rootDark = Math.exp(-Math.pow((x + 8) / 14, 2)) * smoothstep(1084, 1112, y) * 0.38;
        const ao = rootDark + (1 - smoothstep(0, 4.2, sd)) * 0.20;
        return { col, ao, flow: [side * 0.38, -0.92] };
      },
    });

  // C) Duas mechas finas onduladas caindo sobre os ombros e clavículas (Y = 1002 -> 808)
  const shoulderLockRightCtrl: Pt2[] = [
    [49, 1002],
    [57, 976],
    [64, 944],
    [60, 906],
    [68, 868],
    [64, 834],
    [55, 808],
    [51, 828],
    [55, 862],
    [47, 902],
    [51, 942],
    [46, 974],
    [43, 998],
  ];
  const shoulderLockLeftCtrl: Pt2[] = [
    [-49, 1004],
    [-58, 974],
    [-65, 938],
    [-59, 898],
    [-68, 858],
    [-61, 826],
    [-52, 804],
    [-48, 824],
    [-54, 856],
    [-46, 896],
    [-51, 938],
    [-45, 974],
    [-43, 998],
  ];

  const makeShoulderLock = (id: string, ctrl: Pt2[], side: -1 | 1) =>
    buildVolumetricPiece({
      id,
      category: 'hairFront',
      zOffset: 15.5,
      poly: dedupePoly(sampleCatmullRom(ctrl, 3, true), 1.6),
      edgeLen: 5.5,
      matType: 3,
      evalHeight: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        return domeFromSignedDist(sd, 9.5, 0.98) + Math.sin(y * 0.08) * 1.4;
      },
      evalStyle: (x, y, idx) => {
        const tLen = smoothstep(1002, 805, y);
        const col = mix3(HAIR_MID, HAIR_TIP, smoothstep(0.22, 1.0, tLen) * 0.92);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const ao = (1 - smoothstep(0, 3.0, sd)) * 0.22 + smoothstep(955, 1002, y) * 0.24;
        return { col, ao, flow: [Math.cos(y * 0.06) * 0.35 * side, -0.94] };
      },
    });

  // D) Presilha metálica simples (barra fina arredondada prateada/latão!)
  const clipPoly = makeRoundedQuad([23, 1098], [41, 1091], [39.5, 1086], [21.5, 1093], 1.6);
  const clipLayer = buildVolumetricPiece({
    id: 'maya_hair_clip',
    category: 'hairFront',
    zOffset: 17.5,
    poly: clipPoly,
    edgeLen: 3.5,
    maxPasses: 2,
    matType: 2,
    evalHeight: (x, y, idx) => domeFromSignedDist(fastSignedDist(x, y, idx), 3.8, 1.0),
    evalStyle: (x, y, idx) => ({
      col: mix3(SILVER_CLIP, BRASS_GOLD, 0.32),
      ao: (1 - smoothstep(0, 1.4, Math.max(0, fastSignedDist(x, y, idx)))) * 0.20,
      mat: 2,
      flow: [0.92, -0.38],
    }),
  });

  return mergeLayers('maya_hair_front', 'hairFront', 16, [
    makeShoulderLock('maya_lock_l', shoulderLockLeftCtrl, -1),
    makeShoulderLock('maya_lock_r', shoulderLockRightCtrl, 1),
    makeBangPiece('maya_bang_l', bangLeftCtrl, -1),
    makeBangPiece('maya_bang_r', bangRightCtrl, 1),
    clipLayer,
  ]);
}

// ============================================================================
// 2. FORRO INTERNO DA GOLA DA JAQUETA (ATRÁS DO PESCOÇO, Z = -3!)
// ============================================================================
function buildJacketBackLining(): VolumetricStyledLayer {
  const liningCtrl: Pt2[] = mirrorRightToClosed([
    [0, 940],
    [24, 938],
    [44, 926],
    [56, 906],
    [48, 886],
    [0, 882],
  ]);
  return buildVolumetricPiece({
    id: 'maya_jacket_back_lining',
    category: 'clothesBack',
    zOffset: -3,
    poly: dedupePoly(sampleCatmullRom(liningCtrl, 2, true), 2.0),
    edgeLen: 8.5,
    maxPasses: 2,
    matType: 0,
    evalHeight: (x, y, idx) => domeFromSignedDist(fastSignedDist(x, y, idx), 16, 0.7),
    evalStyle: (_x, y) => ({
      col: JACKET_DARK,
      ao: 0.42 + smoothstep(938, 895, y) * 0.28,
      flow: [0, -1],
    }),
  });
}

// ============================================================================
// 3. REGATA CREME JUSTA (Z = +3)
// ============================================================================
function buildCreamTankTop(): VolumetricStyledLayer {
  const tankRight: Pt2[] = [
    [0, 864],
    [16, 868],
    [30, 882],
    [36, 914],
    [55, 912],
    [60, 880],
    [82, 858],
    [90, 834],
    [86, 804],
    [77, 772],
    [70, 738],
    [72, 714],
    [0, 712],
  ];
  const tankPoly = dedupePoly(sampleCatmullRom(mirrorRightToClosed(tankRight), 2, true), 2.0);

  return buildVolumetricPiece({
    id: 'maya_cream_tank',
    category: 'clothesFront',
    zOffset: 3,
    poly: tankPoly,
    edgeLen: 9.0,
    matType: 0,
    evalHeight: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = fastSignedDist(x, y, idx);
      let h = domeFromSignedDist(sd, 48, 0.82);
      const bustL = Math.exp(-Math.pow((x + 40) / 29, 2)) * Math.exp(-Math.pow((y - 814) / 30, 2));
      const bustR = Math.exp(-Math.pow((x - 40) / 29, 2)) * Math.exp(-Math.pow((y - 814) / 30, 2));
      const sternum = Math.exp(-Math.pow(ax / 12, 2)) * Math.exp(-Math.pow((y - 822) / 32, 2));
      const underBust = Math.exp(-Math.pow((y - 781) / 8.5, 2)) * Math.exp(-Math.pow((ax - 38) / 28, 2));
      const drapeFolds =
        Math.sin((y - 745) * 0.24 + ax * 0.06) *
        1.6 *
        smoothstep(718, 742, y) *
        smoothstep(795, 765, y);
      h += (bustL + bustR) * 21.0 - sternum * 5.2 - underBust * 5.8 + drapeFolds;
      return h;
    },
    evalStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const col = mix3(TANK_BASE, TANK_WARM, smoothstep(860, 720, y) * 0.28);
      const underBustAO = Math.exp(-Math.pow((y - 780) / 9, 2)) * Math.exp(-Math.pow((ax - 38) / 28, 2)) * 0.44;
      const jacketEdgeShadow = smoothstep(32, 48, ax) * 0.36;
      const beltTopShadow = smoothstep(744, 724, y) * 0.34;
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao = underBustAO + jacketEdgeShadow + beltTopShadow + (1 - smoothstep(0, 5, sd)) * 0.14;
      return { col, ao, flow: [0, -1] };
    },
  });
}

// ============================================================================
// 4. CALÇA CARGO CINZA-GRAFITE DE CINTURA ALTA + BOLSOS RETANGULARES SOB MEDIDA (Z = +6)
// ============================================================================
function buildCargoPants(): VolumetricStyledLayer {
  const pantsRight: Pt2[] = [
    [0, 736],
    [36, 736],
    [70, 736],
    [80, 704],
    [97, 672],
    [108, 636],
    [110, 598],
    [107, 552],
    [100, 496],
    [88, 434],
    [79, 382],
    [76, 354],
    [82, 314],
    [82, 272],
    [73, 224],
    [65, 190],
    [46, 186],
    [28, 190],
    [24, 248],
    [27, 304],
    [30, 358],
    [24, 412],
    [16, 476],
    [6, 534],
    [0, 552],
  ];
  const pantsPoly = dedupePoly(sampleCatmullRom(mirrorRightToClosed(pantsRight), 2, true), 2.2);

  const mainPants = buildVolumetricPiece({
    id: 'maya_cargo_pants_main',
    category: 'clothesFront',
    zOffset: 6,
    poly: pantsPoly,
    edgeLen: 11.5,
    matType: 0,
    evalHeight: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = fastSignedDist(x, y, idx);
      const maxThick = lerp(38, 56, smoothstep(520, 610, y));
      let h = domeFromSignedDist(sd, maxThick, 0.88);

      const legCx = lerp(52, 48, clamp((560 - y) / 380, 0, 1));
      const quad = Math.exp(-Math.pow((ax - (legCx + 2)) / 26, 2)) * Math.exp(-Math.pow((y - 472) / 72, 2));
      const knee = Math.exp(-Math.pow((ax - 51) / 16, 2)) * Math.exp(-Math.pow((y - 358) / 16, 2));
      const crotchFold =
        Math.sin((y - 560) * 0.18 - ax * 0.08) *
        2.6 *
        Math.exp(-Math.pow((y - 575) / 32, 2)) *
        Math.exp(-Math.pow(ax / 52, 2));
      const kneeFolds = Math.sin((y - 356) * 0.26) * 2.4 * Math.exp(-Math.pow((y - 352) / 28, 2));
      const cuffBunch = Math.sin((y - 208) * 0.30) * 2.5 * Math.exp(-Math.pow((y - 216) / 22, 2));
      const flySeam = Math.exp(-Math.pow(ax / 3.2, 2)) * smoothstep(552, 575, y) * smoothstep(725, 695, y);

      h += quad * 7.5 + knee * 5.2 + crotchFold + kneeFolds + cuffBunch - flySeam * 2.6;
      return h;
    },
    evalStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const thighFade = Math.exp(-Math.pow((ax - 52) / 28, 2)) * Math.exp(-Math.pow((y - 470) / 95, 2)) * 0.34;
      const kneeFade = Math.exp(-Math.pow((ax - 51) / 18, 2)) * Math.exp(-Math.pow((y - 360) / 24, 2)) * 0.28;
      const col = mix3(CARGO_BASE, CARGO_LIGHT, clamp(thighFade + kneeFade, 0, 0.42));

      const beltAO = smoothstep(704, 724, y) * 0.42;
      const crotchAO = Math.exp(-Math.pow((y - 562) / 22, 2)) * Math.exp(-Math.pow(ax / 22, 2)) * 0.46;
      const flyAO = Math.exp(-Math.pow(ax / 3.5, 2)) * smoothstep(552, 570, y) * smoothstep(715, 690, y) * 0.28;
      const kneeAO = Math.exp(-Math.pow((y - 342) / 12, 2)) * Math.exp(-Math.pow((ax - 51) / 22, 2)) * 0.26;
      const bootCuffAO = smoothstep(232, 206, y) * 0.34;
      const pocketCastAO =
        Math.exp(-Math.pow((ax - 95) / 16, 2)) * Math.exp(-Math.pow((y - 472) / 10, 2)) * 0.36;
      const sd = Math.max(0, fastSignedDist(x, y, idx));

      const ao =
        beltAO +
        crotchAO +
        flyAO +
        kneeAO +
        bootCuffAO +
        pocketCastAO +
        (1 - smoothstep(0, 6, sd)) * 0.16;
      return { col, ao, flow: [0, -1] };
    },
  });

  // Bolsos laterais retangulares sob medida acompanhando a inclinação exata da coxa (ZERO losango!)
  const makeCargoPocket = (side: 1 | -1) => {
    const pocketRaw = makeRoundedQuad([84, 558], [108, 556], [102, 478], [79, 480], 3.2);
    const poly = side === 1 ? pocketRaw : mirrorPolyX(pocketRaw);
    return buildVolumetricPiece({
      id: side === 1 ? 'maya_cargo_pocket_r' : 'maya_cargo_pocket_l',
      category: 'clothesFront',
      zOffset: 7.4,
      poly,
      edgeLen: 6.5,
      maxPasses: 2,
      matType: 0,
      evalHeight: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        let h = domeFromSignedDist(sd, 9.0, 0.85);
        // Aba reta limpa do bolso cargo (Y = 532..556)
        const flap = smoothstep(530, 536, y) * 3.0;
        const flapCrease = Math.exp(-Math.pow((y - 532) / 2.4, 2)) * 3.2;
        return h + flap - flapCrease;
      },
      evalStyle: (x, y, idx) => {
        const isFlap = smoothstep(531, 535, y);
        const col = mix3(CARGO_DARK, CARGO_BASE, 0.42 + 0.42 * isFlap);
        const underFlapAO = Math.exp(-Math.pow((y - 529) / 3.8, 2)) * 0.56;
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        return { col, ao: underFlapAO + (1 - smoothstep(0, 2.8, sd)) * 0.24, flow: [0, -1] };
      },
    });
  };

  return mergeLayers('maya_cargo_pants', 'clothesFront', 6, [
    mainPants,
    makeCargoPocket(-1),
    makeCargoPocket(1),
  ]);
}

// ============================================================================
// 5. CINTO DE COURO MARROM + FIVELA RETANGULAR DE LATÃO ESCOVADO (Z = +9)
// ============================================================================
function buildLeatherBelt(): VolumetricStyledLayer {
  const strapCtrl: Pt2[] = mirrorRightToClosed([
    [0, 738],
    [38, 739],
    [71, 740],
    [73, 718],
    [38, 715],
    [0, 714],
  ]);

  const strap = buildVolumetricPiece({
    id: 'maya_belt_strap',
    category: 'clothesFront',
    zOffset: 9,
    poly: dedupePoly(sampleCatmullRom(strapCtrl, 2, true), 1.6),
    edgeLen: 6.0,
    maxPasses: 2,
    matType: 1,
    evalHeight: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      let h = domeFromSignedDist(sd, 10, 0.9);
      const loop1 = Math.exp(-Math.pow((Math.abs(x) - 26) / 3.6, 2)) * 2.8;
      const loop2 = Math.exp(-Math.pow((Math.abs(x) - 56) / 3.6, 2)) * 2.8;
      return h + loop1 + loop2;
    },
    evalStyle: (x, y, idx) => {
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const loopMask =
        Math.exp(-Math.pow((Math.abs(x) - 26) / 3.6, 2)) +
        Math.exp(-Math.pow((Math.abs(x) - 56) / 3.6, 2));
      const col = mix3(LEATHER_BELT, CARGO_DARK, clamp(loopMask, 0, 1) * 0.72);
      const edgeStitch = Math.exp(-Math.pow((sd - 2.6) / 0.8, 2)) * 0.22;
      return { col, ao: edgeStitch + (1 - smoothstep(0, 3.0, sd)) * 0.28, mat: 1, flow: [1, 0] };
    },
  });

  // Fivela RETANGULAR limpa de latão escovado (zero formato de flor!)
  const bucklePoly = makeRoundedQuad([-13.5, 740], [13.5, 740], [13.5, 713], [-13.5, 713], 2.8);
  const buckle = buildVolumetricPiece({
    id: 'maya_belt_buckle',
    category: 'clothesFront',
    zOffset: 10.5,
    poly: bucklePoly,
    edgeLen: 3.4,
    maxPasses: 2,
    matType: 2,
    evalHeight: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      let h = domeFromSignedDist(sd, 4.5, 1.0);
      const innerHole = smoothstep(3.8, 5.2, sd);
      const bar = Math.exp(-Math.pow(x / 2.2, 2));
      h -= innerHole * (1 - bar) * 3.8;
      return h;
    },
    evalStyle: (x, y, idx) => {
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const innerHole = smoothstep(3.8, 5.2, sd);
      const bar = Math.exp(-Math.pow(x / 2.2, 2));
      const isLeatherCenter = innerHole * (1 - bar);
      const col = mix3(BRASS_GOLD, LEATHER_BELT, isLeatherCenter);
      return {
        col,
        ao: isLeatherCenter * 0.48 + (1 - smoothstep(0, 1.6, sd)) * 0.18,
        mat: isLeatherCenter > 0.5 ? 1 : 2,
        flow: [1, 0],
      };
    },
  });

  return mergeLayers('maya_belt', 'clothesFront', 9, [strap, buckle]);
}

// ============================================================================
// 6. BOTAS CURTAS DE COURO MARROM-ESCURO + SOLADO TRATORADO (Z = +10)
//    (Cadarços cruzados e ilhoses de latão pintados POR PIXEL no shader p/ nitidez total!)
// ============================================================================
function buildCombatBoots(): VolumetricStyledLayer {
  const makeBoot = (side: 1 | -1) => {
    const bootRight: Pt2[] = [
      [67, 214],
      [63, 174],
      [61, 134],
      [70, 100],
      [75, 76],
      [73, 62],
      // Solado tratorado serrilhado apoiado no chão (Y = 55)
      [67, 55],
      [61, 58],
      [55, 55],
      [48, 58],
      [41, 55],
      [34, 58],
      [28, 56],
      [24, 66],
      [25, 84],
      [29, 114],
      [28, 146],
      [25, 184],
      [24, 214],
      [46, 218],
    ];
    const polyRaw = side === 1 ? bootRight : mirrorPolyX(bootRight);

    return buildVolumetricPiece({
      id: side === 1 ? 'maya_boot_r' : 'maya_boot_l',
      category: 'clothesFront',
      zOffset: 10,
      poly: dedupePoly(sampleCatmullRom(polyRaw, 2, true), 1.6),
      edgeLen: 5.5,
      matType: 1,
      evalHeight: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = fastSignedDist(x, y, idx);
        let h = domeFromSignedDist(sd, 24, 0.92);
        const toeCap = Math.exp(-Math.pow((ax - 49) / 18, 2)) * Math.exp(-Math.pow((y - 86) / 18, 2));
        const collar = Math.exp(-Math.pow((y - 208) / 8, 2)) * 2.8;
        const soleStep = smoothstep(73, 68, y) * 3.4;
        const ankleCrease = Math.exp(-Math.pow((y - 128) / 7, 2)) * 2.4;
        return h + toeCap * 6.5 + collar + soleStep - ankleCrease;
      },
      evalStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));

        if (y < 71.5) {
          const lugWave = 0.5 + 0.5 * Math.sin(ax * 0.9);
          return {
            col: mix3(BOOT_SOLE, hex('#2e2522'), lugWave * 0.35),
            ao: smoothstep(71.5, 68, y) * 0.28 + (1 - smoothstep(0, 3.0, sd)) * 0.24,
            mat: 0,
            flow: [1, 0],
          };
        }

        const toeHighlight = Math.exp(-Math.pow((ax - 49) / 16, 2)) * Math.exp(-Math.pow((y - 88) / 16, 2));
        const col = mix3(BOOT_LEATHER, BOOT_TIP, toeHighlight * 0.72);
        const tongueRecess = y > 124 && y < 208 && ax > 37 && ax < 55 ? 0.24 : 0;
        const ao =
          Math.exp(-Math.pow((y - 72.5) / 3.2, 2)) * 0.55 +
          Math.exp(-Math.pow((y - 110) / 3.5, 2)) * 0.25 +
          Math.exp(-Math.pow((y - 128) / 8, 2)) * 0.22 +
          tongueRecess +
          (1 - smoothstep(0, 4.0, sd)) * 0.24;

        return { col, ao, mat: 1, flow: [0, -1] };
      },
    });
  };

  return mergeLayers('maya_combat_boots', 'clothesFront', 10, [makeBoot(-1), makeBoot(1)]);
}

// ============================================================================
// 7. JAQUETA CROPPED VERDE-MUSGO ABERTA + MANGAS ARREGAÇADAS (Z = +12)
// ============================================================================
function buildCroppedOliveJacket(): VolumetricStyledLayer {
  const makeJacketHalf = (side: 1 | -1) => {
    const halfRight: Pt2[] = [
      [27, 926],
      [48, 919],
      [81, 914],
      [110, 907],
      [129, 888],
      [139, 858],
      [150, 820],
      [161, 778],
      [169, 750],
      [184, 714],
      [192, 684],
      [172, 678],
      [152, 680],
      [138, 718],
      [126, 754],
      [113, 790],
      [98, 824],
      [84, 852],
      [91, 824],
      [89, 788],
      [80, 746],
      [58, 745],
      [42, 747],
      [47, 796],
      [44, 846],
      [35, 888],
      [25, 914],
    ];
    const polyRaw = side === 1 ? halfRight : mirrorPolyX(halfRight);

    const panel = buildVolumetricPiece({
      id: side === 1 ? 'maya_jacket_r' : 'maya_jacket_l',
      category: 'clothesFront',
      zOffset: 12,
      poly: dedupePoly(sampleCatmullRom(polyRaw, 2, true), 2.0),
      edgeLen: 9.0,
      matType: 0,
      evalHeight: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = fastSignedDist(x, y, idx);
        const maxThick = lerp(24, 34, smoothstep(105, 70, ax));
        let h = domeFromSignedDist(sd, maxThick, 0.88);

        const shoulder = Math.exp(-Math.pow((ax - 110) / 26, 2)) * Math.exp(-Math.pow((y - 882) / 28, 2));
        const bustSide = Math.exp(-Math.pow((ax - 62) / 24, 2)) * Math.exp(-Math.pow((y - 814) / 28, 2));
        const lapel =
          Math.exp(-Math.pow((ax - 44) / 11, 2)) * smoothstep(825, 855, y) * smoothstep(924, 902, y);
        const sleeveFolds =
          Math.sin((y - 715) * 0.22 + ax * 0.12) *
          2.2 *
          smoothstep(115, 145, ax) *
          smoothstep(686, 712, y) *
          smoothstep(795, 745, y);
        const armholeSeam =
          Math.exp(-Math.pow((ax - 93) / 4.2, 2)) * smoothstep(848, 868, y) * smoothstep(914, 896, y);

        return h + shoulder * 7.5 + bustSide * 8.0 + lapel * 4.5 + sleeveFolds - armholeSeam * 3.0;
      },
      evalStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));

        const lapelHighlight =
          Math.exp(-Math.pow((ax - 44) / 11, 2)) * smoothstep(825, 855, y) * smoothstep(924, 902, y);
        const shoulderLight = Math.exp(-Math.pow((ax - 108) / 26, 2)) * Math.exp(-Math.pow((y - 892) / 22, 2));
        const col = mix3(JACKET_OLIVE, JACKET_LIGHT, clamp(lapelHighlight * 0.45 + shoulderLight * 0.35, 0, 0.55));

        const lapelFoldAO =
          Math.exp(-Math.pow((ax - 55) / 4.5, 2)) * smoothstep(828, 852, y) * smoothstep(916, 892, y) * 0.38;
        const axillaAO = Math.exp(-Math.pow((ax - 90) / 11, 2)) * Math.exp(-Math.pow((y - 856) / 16, 2)) * 0.52;
        const pocketFlapAO =
          Math.exp(-Math.pow((y - 826) / 3.0, 2)) * smoothstep(54, 60, ax) * smoothstep(82, 76, ax) * 0.45;
        const hemAO = smoothstep(754, 746, y) * 0.25;
        const ao = lapelFoldAO + axillaAO + pocketFlapAO + hemAO + (1 - smoothstep(0, 4.5, sd)) * 0.18;

        return { col, ao, mat: 0, flow: [0, -1] };
      },
    });

    const cuffRight: Pt2[] = [
      [185, 706],
      [194, 682],
      [172, 676],
      [150, 679],
      [142, 702],
      [164, 703],
    ];
    const cuffRaw = side === 1 ? cuffRight : mirrorPolyX(cuffRight);
    const cuff = buildVolumetricPiece({
      id: side === 1 ? 'maya_jacket_cuff_r' : 'maya_jacket_cuff_l',
      category: 'clothesFront',
      zOffset: 13.2,
      poly: dedupePoly(sampleCatmullRom(cuffRaw, 2, true), 1.5),
      edgeLen: 5.5,
      maxPasses: 2,
      matType: 0,
      evalHeight: (x, y, idx) => domeFromSignedDist(fastSignedDist(x, y, idx), 11, 0.95),
      evalStyle: (x, y, idx) => {
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const col = mix3(JACKET_DARK, JACKET_OLIVE, smoothstep(676, 704, y) * 0.65);
        return {
          col,
          ao: smoothstep(696, 706, y) * 0.35 + (1 - smoothstep(0, 3.0, sd)) * 0.25,
          flow: [0.92, -0.35],
        };
      },
    });

    return [panel, cuff];
  };

  return mergeLayers('maya_olive_jacket', 'clothesFront', 12, [
    ...makeJacketHalf(-1),
    ...makeJacketHalf(1),
  ]);
}

let _cachedOutfitAndHair: MayaCompleteOutfitAndHair | null = null;

export function buildMayaCompleteOutfitAndHair(): MayaCompleteOutfitAndHair {
  if (_cachedOutfitAndHair) return _cachedOutfitAndHair;

  const hairBack = buildHairBackLayers();
  const jacketBackLining = buildJacketBackLining();
  const tankTop = buildCreamTankTop();
  const cargoPants = buildCargoPants();
  const belt = buildLeatherBelt();
  const boots = buildCombatBoots();
  const jacket = buildCroppedOliveJacket();
  const hairFront = buildHairFrontLayers();

  const layers: VolumetricStyledLayer[] = [
    hairBack,
    jacketBackLining,
    tankTop,
    cargoPants,
    belt,
    boots,
    jacket,
    hairFront,
  ];

  let hairTriangles = 0;
  let outfitTriangles = 0;
  for (const l of layers) {
    if (l.category === 'hairBack' || l.category === 'hairFront') hairTriangles += l.triangleCount;
    else outfitTriangles += l.triangleCount;
  }

  _cachedOutfitAndHair = { layers, hairTriangles, outfitTriangles };
  return _cachedOutfitAndHair;
}
