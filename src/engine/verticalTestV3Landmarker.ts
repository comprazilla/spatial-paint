/**
 * verticalTestV3Landmarker.ts
 *
 * Teste do Pipeline Vertical 3:4 (896 × 1200) usando a folha:
 * `/assets/aistudio/12a5333c-1686-4cc0-825b-de625234c780_b3db1601.jpeg`
 *
 * Captura 250+ Landmarks 1:1 reais:
 *  - `faceZoom`: ~116 landmarks densos capturados diretamente no Close do Rosto (192px de altura!)
 *    cobrindo cranio, testa, franja, sobrancelhas, palpebra dupla, cilios, anel da iris, pupila,
 *    brilhos, orelha + argola, nariz, filtro, arco do cupido, labios, queixo e mandibula.
 *  - `pose1`: ~82 landmarks da Vista Frontal 0° (corpo inteiro em A-pose, 5 dedos separados, top, saia, botas).
 *  - `pose2`: ~34 landmarks do Perfil Lateral 90° (profundidade Z real frente + costas da cabeca as botas).
 *  - `pose3`: ~22 landmarks das Costas 180° (cabelo bob traseiro, pala do top, pregas traseiras, botas).
 */

export type VerticalTestLandmarkGroup = 'faceZoom' | 'pose1' | 'pose2' | 'pose3';
export type VerticalTestLandmarkFilter =
  | 'all'
  | 'faceZoom'
  | 'pose1'
  | 'pose2'
  | 'pose3'
  | 'off';

export interface VerticalTestLandmark3D {
  id: string;
  label: string;
  group: VerticalTestLandmarkGroup;
  pos: [number, number, number];
  imgPx: [number, number];
  color: string;
}

export interface VerticalTestLandmarkSegment3D {
  a: [number, number, number];
  b: [number, number, number];
  group: VerticalTestLandmarkGroup;
  color: string;
}

export interface VerticalTestLandmarkerData {
  points: VerticalTestLandmark3D[];
  segments: VerticalTestLandmarkSegment3D[];
  counts: Record<VerticalTestLandmarkGroup, number>;
  totalCount: number;
}

// Constantes exatas medidas pixel-a-pixel em `896 × 1200`
export const VERT_SHEET_W = 896;
export const VERT_SHEET_H = 1200;
export const VERT_FRONT_FLOOR_Y = 1158.0;
export const VERT_FRONT_CROWN_Y = 104.0;
export const VERT_FRONT_SCALE = 1200.0 / (VERT_FRONT_FLOOR_Y - VERT_FRONT_CROWN_Y); // 1.13852
export const VERT_CX_FRONT = 237.0;

// Close do Rosto no topo direito (y=106 topo cabelo -> y=298 queixo; centro facial X=544.5)
export const VERT_CX_FACE_ZOOM = 544.5;
export const VERT_FACE_ZOOM_CROWN_Y = 106.0;
export const VERT_FACE_ZOOM_CHIN_Y = 298.0;
// No mundo V3: topo cabeca Y=1200, queixo Y=1027 (altura 173u)
export const VERT_FACE_ZOOM_SCALE = 173.0 / (VERT_FACE_ZOOM_CHIN_Y - VERT_FACE_ZOOM_CROWN_Y);

// Side View (90°) e Back View (180°) no quadrante inferior direito (y=468..1156)
export const VERT_SIDE_CROWN_Y = 468.0;
export const VERT_SIDE_FLOOR_Y = 1156.0;
export const VERT_SIDE_SCALE = 1200.0 / (VERT_SIDE_FLOOR_Y - VERT_SIDE_CROWN_Y); // 1.74419
export const VERT_CX_SIDE = 543.0;
export const VERT_CX_BACK = 753.5;

export function vertFrontX(pxX: number): number {
  return (pxX - VERT_CX_FRONT) * VERT_FRONT_SCALE;
}

export function vertFrontY(pxY: number): number {
  return (VERT_FRONT_FLOOR_Y - pxY) * VERT_FRONT_SCALE;
}

export function vertFaceZoomX(pxX: number): number {
  return (pxX - VERT_CX_FACE_ZOOM) * VERT_FACE_ZOOM_SCALE;
}

export function vertFaceZoomY(pxY: number): number {
  return 1027.0 + (VERT_FACE_ZOOM_CHIN_Y - pxY) * VERT_FACE_ZOOM_SCALE;
}

export function vertSideZ(pxX: number): number {
  return (pxX - VERT_CX_SIDE) * VERT_SIDE_SCALE;
}

export function vertSideY(pxY: number): number {
  return (VERT_SIDE_FLOOR_Y - pxY) * VERT_SIDE_SCALE;
}

export function vertBackX(pxX: number): number {
  return (pxX - VERT_CX_BACK) * VERT_SIDE_SCALE;
}

/**
 * Paleta oficial amostrada diretamente da legenda e da pintura da folha vertical.
 */
export const VERTICAL_TEST_PALETTE = {
  // Pele porcelana
  skinHighlight: '#fee8da',
  skinLit: '#fadfcc',
  skinBase: '#f8d8c4',
  skinWarm: '#edd0bb',
  skinShade: '#cca197',
  skinDeepShadow: '#b0847c',
  skinBlush: '#f3a4a0',

  // Cabelo prata-platinado (bob curto)
  hairHighlight: '#ececf0',
  hairLit: '#dbdce0',
  hairBase: '#c5c6cc',
  hairMid: '#a7aab3',
  hairShade: '#757d89',
  hairDeep: '#4a545d',
  hairOutline: '#1f2630',

  // Olhos esmeralda-ciano
  scleraLit: '#ffffff',
  scleraShade: '#dde4e8',
  scleraDeep: '#bec6cd',
  irisTopDark: '#0f2326',
  irisOuter: '#1c4244',
  irisMid: '#2c7e79',
  irisBright: '#2fb6a9',
  irisGlow: '#6abfb1',
  pupil: '#0c181b',
  catchlight: '#ffffff',

  // Traços & Boca
  inkDark: '#1b2029',
  inkSoft: '#6a5b5a',
  lipUpper: '#9e6a62',
  lipLower: '#ebb5a7',
  oralDark: '#63222b',
  oralMid: '#9c3e49',
  tongue: '#e07a82',
  teethLit: '#fffdf9',

  // Brinco argola prata
  earringLit: '#e6eaef',
  earringShade: '#8a929e',

  // Top sob medida branco + gola/faixa verde-petróleo + friso dourado
  topWhiteLit: '#eff4f7',
  topWhiteBase: '#dde5eb',
  topWhiteShade: '#b8c4ce',
  tealLit: '#375e64',
  tealBase: '#234248',
  tealShade: '#172e34',
  tealDeep: '#0d1e23',
  goldLit: '#e5cb85',
  goldBase: '#c2a45c',
  goldShade: '#886c36',

  // Saia plissada verde-petróleo
  skirtHighlight: '#3b676e',
  skirtLit: '#2b5259',
  skirtBase: '#20444a',
  skirtShade: '#152f35',

  // Meias 7/8 chumbo escuro
  stockingLit: '#57585c',
  stockingBase: '#3c3c42',
  stockingShade: '#28292e',

  // Botas de couro marrom com cadarço e fivelas
  bootLit: '#6a4c3e',
  bootBase: '#593f34',
  bootShade: '#402f28',
  bootDeep: '#281d18',
  bootSole: '#1b1310',
  buckleMetal: '#9aa2ad',
} as const;

let _cachedVertLandmarks: VerticalTestLandmarkerData | null = null;

export function buildVerticalTestV3LandmarkerData(): VerticalTestLandmarkerData {
  if (_cachedVertLandmarks) return _cachedVertLandmarks;

  const points: VerticalTestLandmark3D[] = [];
  const segments: VerticalTestLandmarkSegment3D[] = [];
  const byId = new Map<string, VerticalTestLandmark3D>();

  const add = (
    id: string,
    label: string,
    group: VerticalTestLandmarkGroup,
    pos: [number, number, number],
    imgPx: [number, number],
    color: string
  ) => {
    const pt: VerticalTestLandmark3D = { id, label, group, pos, imgPx, color };
    points.push(pt);
    byId.set(id, pt);
  };

  const link = (idA: string, idB: string, group: VerticalTestLandmarkGroup, color: string) => {
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (a && b) segments.push({ a: a.pos, b: b.pos, group, color });
  };

  // =========================================================================
  // 1. FACE ZOOM (CLOSE DO ROSTO — 116 LANDMARKS DENSOS!)
  // =========================================================================
  const C_CRAN = '#f472b6';
  const C_BROW = '#34d399';
  const C_EYE = '#38bdf8';
  const C_NOSE = '#fbbf24';
  const C_MOUTH = '#fb7185';
  const C_JAW = '#a78bfa';
  const C_HAIR_Z = '#cbd5e1';

  // Linha média facial & craniana (9 pts)
  add('fz_crown_c', 'Topo Crânio', 'faceZoom', [0, 1196, 2], [544.5, 108], C_CRAN);
  add('fz_part_c', 'Repartido Cabelo', 'faceZoom', [0, 1162, 54], [544.5, 146], C_HAIR_Z);
  add('fz_forehead_hi', 'Testa Alta', 'faceZoom', [0, 1136, 62], [544.5, 175], C_CRAN);
  add('fz_glabella', 'Glabela', 'faceZoom', [0, 1110, 66], [544.5, 204], C_BROW);
  add('fz_nose_root', 'Raiz Nasal', 'faceZoom', [0, 1094, 68], [544.5, 222], C_NOSE);
  add('fz_nose_tip', 'Ponta Nariz', 'faceZoom', [0, 1072, 76], [544.5, 246], C_NOSE);
  add('fz_subnasale', 'Subnasal', 'faceZoom', [0, 1065, 69], [544.5, 254], C_NOSE);
  add('fz_mouth_c', 'Centro Boca', 'faceZoom', [0, 1050, 67], [544.5, 272], C_MOUTH);
  add('fz_chin_tip', 'Queixo V', 'faceZoom', [0, 1027, 54], [544.5, 298], C_JAW);

  // Boca detalhada & linha media extra (arco cupido, fenda, labio inferior, columela, sulco)
  add('fz_columella', 'Columela Nasal', 'faceZoom', [0, 1068, 72], [544.5, 250], C_NOSE);
  add('fz_lip_up_mid', 'Arco Cupido', 'faceZoom', [0, 1053, 68], [544.5, 269], C_MOUTH);
  add('fz_lip_low_mid', 'Lábio Inferior', 'faceZoom', [0, 1046, 66], [544.5, 276], C_MOUTH);
  add('fz_mentolabial', 'Sulco Queixo', 'faceZoom', [0, 1039, 60], [544.5, 284], C_MOUTH);
  add('fz_neck_pit', 'Fúrcula Gola', 'faceZoom', [0, 998, 22], [544.5, 330], C_JAW);

  for (const s of [-1, 1] as const) {
    const tag = s > 0 ? 'R' : 'L';
    // Calota craniana & têmpora (5 pts/lado = 10)
    add(`fz_crown_1_${tag}`, `Coroa 1 ${tag}`, 'faceZoom', [s * 24, 1191, 16], [544.5 + s * 27, 114], C_CRAN);
    add(`fz_crown_2_${tag}`, `Coroa 2 ${tag}`, 'faceZoom', [s * 48, 1175, 18], [544.5 + s * 53, 132], C_CRAN);
    add(`fz_parietal_${tag}`, `Parietal ${tag}`, 'faceZoom', [s * 62, 1148, 18], [544.5 + s * 69, 162], C_CRAN);
    add(`fz_temple_${tag}`, `Têmpora ${tag}`, 'faceZoom', [s * 60, 1118, 28], [544.5 + s * 67, 196], C_CRAN);
    add(`fz_forehead_lat_${tag}`, `Testa Lat ${tag}`, 'faceZoom', [s * 34, 1132, 54], [544.5 + s * 38, 180], C_CRAN);

    // Franja & mechas do rosto (6 pts/lado = 12)
    add(`fz_bang_in_${tag}`, `Franja Int ${tag}`, 'faceZoom', [s * 12, 1116, 67], [544.5 + s * 13, 198], C_HAIR_Z);
    add(`fz_bang_mid_${tag}`, `Franja Méd ${tag}`, 'faceZoom', [s * 30, 1108, 64], [544.5 + s * 33, 207], C_HAIR_Z);
    add(`fz_bang_out_${tag}`, `Franja Ext ${tag}`, 'faceZoom', [s * 50, 1094, 54], [544.5 + s * 55, 222], C_HAIR_Z);
    add(`fz_bob_cheek_${tag}`, `Mecha Bochecha ${tag}`, 'faceZoom', [s * 70, 1068, 26], [544.5 + s * 78, 252], C_HAIR_Z);
    add(`fz_bob_jaw_${tag}`, `Mecha Mandíbula ${tag}`, 'faceZoom', [s * 76, 1032, 10], [544.5 + s * 84, 292], C_HAIR_Z);
    add(`fz_bob_tip_${tag}`, `Ponta Bob ${tag}`, 'faceZoom', [s * 64, 1004, 4], [544.5 + s * 71, 323], C_HAIR_Z);

    // Sobrancelha completa (4 pts/lado = 8)
    add(`fz_brow_in_${tag}`, `Sobr. Int ${tag}`, 'faceZoom', [s * 15, 1106, 65], [544.5 + s * 17, 208], C_BROW);
    add(`fz_brow_peak_${tag}`, `Sobr. Arco ${tag}`, 'faceZoom', [s * 30, 1111, 61], [544.5 + s * 33, 202], C_BROW);
    add(`fz_brow_mid_${tag}`, `Sobr. Méd ${tag}`, 'faceZoom', [s * 42, 1108, 55], [544.5 + s * 46, 206], C_BROW);
    add(`fz_brow_out_${tag}`, `Sobr. Ext ${tag}`, 'faceZoom', [s * 51, 1102, 47], [544.5 + s * 57, 212], C_BROW);

    // Olho completo: abertura, pálpebra dupla, cílio, íris, pupila, brilhos (14 pts/lado = 28)
    add(`fz_eye_in_${tag}`, `Canto Int ${tag}`, 'faceZoom', [s * 16, 1088, 60], [544.5 + s * 18, 229], C_EYE);
    add(`fz_eye_top_in_${tag}`, `Cílio Sup Int ${tag}`, 'faceZoom', [s * 23, 1096, 62], [544.5 + s * 25, 220], C_EYE);
    add(`fz_eye_top_c_${tag}`, `Cílio Sup Centro ${tag}`, 'faceZoom', [s * 31, 1098, 61], [544.5 + s * 34, 218], C_EYE);
    add(`fz_eye_top_out_${tag}`, `Cílio Sup Ext ${tag}`, 'faceZoom', [s * 40, 1094, 56], [544.5 + s * 44, 222], C_EYE);
    add(`fz_eye_out_${tag}`, `Canto Ext ${tag}`, 'faceZoom', [s * 46, 1087, 50], [544.5 + s * 51, 230], C_EYE);
    add(`fz_eye_bot_out_${tag}`, `Pálp. Inf Ext ${tag}`, 'faceZoom', [s * 39, 1080, 56], [544.5 + s * 43, 238], C_EYE);
    add(`fz_eye_bot_c_${tag}`, `Pálp. Inf Centro ${tag}`, 'faceZoom', [s * 30, 1078, 60], [544.5 + s * 33, 240], C_EYE);
    add(`fz_eye_bot_in_${tag}`, `Pálp. Inf Int ${tag}`, 'faceZoom', [s * 22, 1081, 60], [544.5 + s * 24, 237], C_EYE);
    add(`fz_crease_in_${tag}`, `Dobra Pálp Int ${tag}`, 'faceZoom', [s * 22, 1101, 63], [544.5 + s * 24, 215], C_EYE);
    add(`fz_crease_out_${tag}`, `Dobra Pálp Ext ${tag}`, 'faceZoom', [s * 40, 1100, 57], [544.5 + s * 44, 216], C_EYE);
    add(`fz_iris_c_${tag}`, `Íris Centro ${tag}`, 'faceZoom', [s * 30, 1088, 56], [544.5 + s * 33, 229], '#10b981');
    add(`fz_iris_top_${tag}`, `Íris Topo ${tag}`, 'faceZoom', [s * 30, 1094, 56], [544.5 + s * 33, 222], '#10b981');
    add(`fz_iris_bot_${tag}`, `Íris Base ${tag}`, 'faceZoom', [s * 30, 1082, 56], [544.5 + s * 33, 236], '#10b981');
    add(`fz_catch_${tag}`, `Brilho Olho ${tag}`, 'faceZoom', [s * 27, 1091, 57], [544.5 + s * 30, 226], '#ffffff');

    // Cilios inferiores + pupilas & bordas laterais da iris (5 pts/lado = 10)
    add(`fz_eyelash_lo_in_${tag}`, `Cílio Inf Int ${tag}`, 'faceZoom', [s * 21, 1081, 60.5], [544.5 + s * 23, 237], C_EYE);
    add(`fz_eyelash_lo_out_${tag}`, `Cílio Inf Ext ${tag}`, 'faceZoom', [s * 39, 1080, 56.5], [544.5 + s * 43, 238], C_EYE);
    add(`fz_pupil_c_${tag}`, `Pupila Centro ${tag}`, 'faceZoom', [s * 30, 1088, 56.2], [544.5 + s * 33, 229], '#0f172a');
    add(`fz_iris_in_${tag}`, `Íris Int ${tag}`, 'faceZoom', [s * 23, 1088, 56], [544.5 + s * 25, 229], '#10b981');
    add(`fz_iris_out_${tag}`, `Íris Ext ${tag}`, 'faceZoom', [s * 37, 1088, 55.5], [544.5 + s * 41, 229], '#10b981');

    // Mechas secundarias do bob & franja (4 pts/lado = 8)
    add(`fz_hair_arc_${tag}`, `Arco Cabelo ${tag}`, 'faceZoom', [s * 54, 1168, 22], [544.5 + s * 60, 140], C_HAIR_Z);
    add(`fz_hair_lock_mid_${tag}`, `Mecha Lateral Méd ${tag}`, 'faceZoom', [s * 74, 1094, 22], [544.5 + s * 82, 222], C_HAIR_Z);
    add(`fz_hair_inner_tip_${tag}`, `Ponta Franja Lat ${tag}`, 'faceZoom', [s * 50, 1054, 42], [544.5 + s * 55, 267], C_HAIR_Z);
    add(`fz_collar_zoom_${tag}`, `Gola Close ${tag}`, 'faceZoom', [s * 24, 992, 26], [544.5 + s * 27, 336], '#2dd4bf');

    // Nariz lateral & asas (2 pts/lado = 4)
    add(`fz_nose_wing_${tag}`, `Asa Nariz ${tag}`, 'faceZoom', [s * 5.5, 1071, 69], [544.5 + s * 6, 247], C_NOSE);
    add(`fz_nose_bridge_${tag}`, `Ponte Nariz ${tag}`, 'faceZoom', [s * 4.5, 1084, 68], [544.5 + s * 5, 233], C_NOSE);

    // Lábios lados & comissuras (3 pts/lado = 6)
    add(`fz_lip_up_${tag}`, `Lábio Sup ${tag}`, 'faceZoom', [s * 5.5, 1052, 67], [544.5 + s * 6, 270], C_MOUTH);
    add(`fz_mouth_corner_${tag}`, `Comissura ${tag}`, 'faceZoom', [s * 11, 1051, 64], [544.5 + s * 12, 271], C_MOUTH);
    add(`fz_lip_low_${tag}`, `Lábio Inf ${tag}`, 'faceZoom', [s * 5.5, 1047, 65], [544.5 + s * 6, 275], C_MOUTH);

    // Orelha, brinco argola, bochecha & mandíbula (10 pts/lado = 20)
    add(`fz_ear_top_${tag}`, `Orelha Topo ${tag}`, 'faceZoom', [s * 59, 1096, 6], [544.5 + s * 65, 220], '#fb923c');
    add(`fz_ear_out_${tag}`, `Orelha Ext ${tag}`, 'faceZoom', [s * 64, 1080, 3], [544.5 + s * 71, 238], '#fb923c');
    add(`fz_ear_lobe_${tag}`, `Lóbulo ${tag}`, 'faceZoom', [s * 57, 1068, 7], [544.5 + s * 63, 251], '#fb923c');
    add(`fz_earring_${tag}`, `Argola Brinco ${tag}`, 'faceZoom', [s * 59, 1059, 9], [544.5 + s * 65, 261], '#e2e8f0');
    add(`fz_cheek_hi_${tag}`, `Maçã Rosto ${tag}`, 'faceZoom', [s * 38, 1068, 52], [544.5 + s * 42, 251], C_JAW);
    add(`fz_cheek_out_${tag}`, `Contorno Bochecha ${tag}`, 'faceZoom', [s * 54, 1072, 34], [544.5 + s * 60, 247], C_JAW);
    add(`fz_jaw_hi_${tag}`, `Mandíbula Alta ${tag}`, 'faceZoom', [s * 51, 1058, 30], [544.5 + s * 56, 262], C_JAW);
    add(`fz_jaw_angle_${tag}`, `Ângulo Mandíbula ${tag}`, 'faceZoom', [s * 42, 1045, 34], [544.5 + s * 47, 277], C_JAW);
    add(`fz_jaw_low_${tag}`, `Mandíbula Baixa ${tag}`, 'faceZoom', [s * 24, 1034, 45], [544.5 + s * 27, 290], C_JAW);
    add(`fz_chin_side_${tag}`, `Lateral Queixo ${tag}`, 'faceZoom', [s * 10, 1029, 52], [544.5 + s * 11, 296], C_JAW);

    // Conexões faciais limpas (Close do Rosto)
    link(`fz_crown_1_${tag}`, `fz_crown_2_${tag}`, 'faceZoom', C_CRAN);
    link(`fz_crown_2_${tag}`, `fz_parietal_${tag}`, 'faceZoom', C_CRAN);
    link(`fz_parietal_${tag}`, `fz_temple_${tag}`, 'faceZoom', C_CRAN);
    link(`fz_brow_in_${tag}`, `fz_brow_peak_${tag}`, 'faceZoom', C_BROW);
    link(`fz_brow_peak_${tag}`, `fz_brow_mid_${tag}`, 'faceZoom', C_BROW);
    link(`fz_brow_mid_${tag}`, `fz_brow_out_${tag}`, 'faceZoom', C_BROW);
    link(`fz_eye_in_${tag}`, `fz_eye_top_in_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_top_in_${tag}`, `fz_eye_top_c_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_top_c_${tag}`, `fz_eye_top_out_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_top_out_${tag}`, `fz_eye_out_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_out_${tag}`, `fz_eye_bot_out_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_bot_out_${tag}`, `fz_eye_bot_c_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_bot_c_${tag}`, `fz_eye_bot_in_${tag}`, 'faceZoom', C_EYE);
    link(`fz_eye_bot_in_${tag}`, `fz_eye_in_${tag}`, 'faceZoom', C_EYE);
    link(`fz_crease_in_${tag}`, `fz_crease_out_${tag}`, 'faceZoom', C_EYE);
    link(`fz_lip_up_mid`, `fz_lip_up_${tag}`, 'faceZoom', C_MOUTH);
    link(`fz_lip_up_${tag}`, `fz_mouth_corner_${tag}`, 'faceZoom', C_MOUTH);
    link(`fz_mouth_corner_${tag}`, `fz_lip_low_${tag}`, 'faceZoom', C_MOUTH);
    link(`fz_lip_low_${tag}`, `fz_lip_low_mid`, 'faceZoom', C_MOUTH);
    link(`fz_temple_${tag}`, `fz_cheek_out_${tag}`, 'faceZoom', C_JAW);
    link(`fz_cheek_out_${tag}`, `fz_jaw_hi_${tag}`, 'faceZoom', C_JAW);
    link(`fz_jaw_hi_${tag}`, `fz_jaw_angle_${tag}`, 'faceZoom', C_JAW);
    link(`fz_jaw_angle_${tag}`, `fz_jaw_low_${tag}`, 'faceZoom', C_JAW);
    link(`fz_jaw_low_${tag}`, `fz_chin_side_${tag}`, 'faceZoom', C_JAW);
    link(`fz_chin_side_${tag}`, 'fz_chin_tip', 'faceZoom', C_JAW);
    link(`fz_ear_top_${tag}`, `fz_ear_out_${tag}`, 'faceZoom', '#fb923c');
    link(`fz_ear_out_${tag}`, `fz_ear_lobe_${tag}`, 'faceZoom', '#fb923c');
  }
  link('fz_crown_c', 'fz_part_c', 'faceZoom', C_CRAN);
  link('fz_part_c', 'fz_forehead_hi', 'faceZoom', C_CRAN);
  link('fz_forehead_hi', 'fz_glabella', 'faceZoom', C_CRAN);
  link('fz_glabella', 'fz_nose_root', 'faceZoom', C_NOSE);
  link('fz_nose_root', 'fz_nose_tip', 'faceZoom', C_NOSE);
  link('fz_nose_tip', 'fz_subnasale', 'faceZoom', C_NOSE);
  link('fz_subnasale', 'fz_mouth_c', 'faceZoom', C_MOUTH);
  link('fz_mouth_c', 'fz_mentolabial', 'faceZoom', C_MOUTH);
  link('fz_mentolabial', 'fz_chin_tip', 'faceZoom', C_JAW);

  // =========================================================================
  // 2. POSE 1 — FRONT VIEW 0° (82 LANDMARKS CORPO, TOP, SAIA, 5 DEDOS, BOTAS)
  // =========================================================================
  const C_P1 = '#0ea5e9';
  const C_HAND = '#10b981';
  const C_CLOTH = '#f59e0b';

  add('p1_neck_top', 'Pescoço Topo', 'pose1', [0, vertFrontY(264), 10], [237, 264], C_P1);
  add('p1_collar_c', 'Gola Centro', 'pose1', [0, vertFrontY(298), 28], [237, 298], C_CLOTH);
  add('p1_sternum', 'Carcela Superior', 'pose1', [0, vertFrontY(350), 48], [237, 350], C_CLOTH);
  add('p1_bust_c', 'Centro Busto', 'pose1', [0, vertFrontY(405), 52], [237, 405], C_CLOTH);
  add('p1_placket_mid', 'Carcela Média', 'pose1', [0, vertFrontY(445), 50], [237, 445], C_CLOTH);
  add('p1_waist_c', 'Cintura V Top', 'pose1', [0, vertFrontY(494), 48], [237, 494], C_CLOTH);
  add('p1_top_v_tip', 'Ponta V Dourada', 'pose1', [0, vertFrontY(546), 54], [237, 546], C_CLOTH);
  add('p1_skirt_top_c', 'Cós Saia Centro', 'pose1', [0, vertFrontY(522), 54], [237, 522], C_CLOTH);
  add('p1_skirt_hem_c', 'Barra Saia Centro', 'pose1', [0, vertFrontY(646), 74], [237, 646], C_CLOTH);
  add('p1_pleat_1l', 'Prega Saia Esq 1', 'pose1', [-48, vertFrontY(644), 68], [195, 644], C_CLOTH);
  add('p1_pleat_2l', 'Prega Saia Esq 2', 'pose1', [-96, vertFrontY(640), 50], [152, 640], C_CLOTH);
  add('p1_pleat_1r', 'Prega Saia Dir 1', 'pose1', [48, vertFrontY(644), 68], [279, 644], C_CLOTH);
  add('p1_pleat_2r', 'Prega Saia Dir 2', 'pose1', [96, vertFrontY(640), 50], [322, 640], C_CLOTH);

  for (const s of [-1, 1] as const) {
    const tag = s > 0 ? 'R' : 'L';
    // Ombro, braço A-pose, cotovelo, pulso, palma + 5 dedos individuais (11 pts/lado = 22)
    add(`p1_shoulder_${tag}`, `Ombro ${tag}`, 'pose1', [s * vertFrontX(318), vertFrontY(336), 4], [237 + s * 81, 336], C_P1);
    add(`p1_armpit_${tag}`, `Cava/Axila ${tag}`, 'pose1', [s * vertFrontX(302), vertFrontY(386), 8], [237 + s * 65, 386], C_P1);
    add(`p1_bicep_${tag}`, `Braço Méd ${tag}`, 'pose1', [s * vertFrontX(332), vertFrontY(436), 4], [237 + s * 95, 436], C_P1);
    add(`p1_elbow_${tag}`, `Cotovelo ${tag}`, 'pose1', [s * vertFrontX(352), vertFrontY(485), -2], [237 + s * 115, 485], C_P1);
    add(`p1_forearm_${tag}`, `Antebraço ${tag}`, 'pose1', [s * vertFrontX(376), vertFrontY(545), 6], [237 + s * 139, 545], C_P1);
    add(`p1_wrist_${tag}`, `Pulso ${tag}`, 'pose1', [s * vertFrontX(396), vertFrontY(598), 10], [237 + s * 159, 598], C_HAND);
    add(`p1_palm_c_${tag}`, `Centro Palma ${tag}`, 'pose1', [s * vertFrontX(395), vertFrontY(624), 12], [237 + s * 158, 624], C_HAND);
    add(`p1_elbow_in_${tag}`, `Dobra Cotovelo ${tag}`, 'pose1', [s * vertFrontX(328), vertFrontY(482), 10], [237 + s * 91, 482], C_P1);
    add(`p1_thumb_${tag}`, `Polegar ${tag}`, 'pose1', [s * vertFrontX(375), vertFrontY(646), 20], [237 + s * 138, 646], C_HAND);
    add(`p1_index_${tag}`, `Indicador ${tag}`, 'pose1', [s * vertFrontX(391), vertFrontY(666), 16], [237 + s * 154, 666], C_HAND);
    add(`p1_middle_${tag}`, `Médio ${tag}`, 'pose1', [s * vertFrontX(403), vertFrontY(670), 12], [237 + s * 166, 670], C_HAND);
    add(`p1_ring_${tag}`, `Anelar ${tag}`, 'pose1', [s * vertFrontX(414), vertFrontY(662), 8], [237 + s * 177, 662], C_HAND);
    add(`p1_pinky_${tag}`, `Mínimo ${tag}`, 'pose1', [s * vertFrontX(421), vertFrontY(644), 4], [237 + s * 184, 644], C_HAND);

    // Top, Friso Ouro, Saia Plissada, Meias 7/8, Coxa, Joelho, Fivelas, Cadarcos e Bota
    add(`p1_clavicle_${tag}`, `Clavícula ${tag}`, 'pose1', [s * vertFrontX(278), vertFrontY(330), 32], [237 + s * 41, 330], C_P1);
    add(`p1_yoke_edge_${tag}`, `Pala Ombro ${tag}`, 'pose1', [s * vertFrontX(305), vertFrontY(356), 24], [237 + s * 68, 356], C_CLOTH);
    add(`p1_collar_tip_${tag}`, `Ponta Gola ${tag}`, 'pose1', [s * vertFrontX(266), vertFrontY(320), 42], [237 + s * 29, 320], C_CLOTH);
    add(`p1_bust_${tag}`, `Busto ${tag}`, 'pose1', [s * vertFrontX(274), vertFrontY(405), 64], [237 + s * 37, 405], C_CLOTH);
    add(`p1_waist_lat_${tag}`, `Cintura Lat ${tag}`, 'pose1', [s * vertFrontX(293), vertFrontY(478), 12], [237 + s * 56, 478], C_CLOTH);
    add(`p1_peplum_pt_${tag}`, `Ponta Friso Top ${tag}`, 'pose1', [s * vertFrontX(276), vertFrontY(542), 54], [237 + s * 39, 542], C_CLOTH);
    add(`p1_skirt_lat_${tag}`, `Borda Saia ${tag}`, 'pose1', [s * vertFrontX(366), vertFrontY(636), 12], [237 + s * 129, 636], C_CLOTH);
    add(`p1_thigh_top_${tag}`, `Coxa Alta ${tag}`, 'pose1', [s * vertFrontX(300), vertFrontY(668), 32], [237 + s * 63, 668], C_P1);
    add(`p1_stocking_top_${tag}`, `Borda Meia 7/8 ${tag}`, 'pose1', [s * vertFrontX(288), vertFrontY(712), 40], [237 + s * 51, 712], C_P1);
    add(`p1_knee_${tag}`, `Joelho ${tag}`, 'pose1', [s * vertFrontX(282), vertFrontY(818), 36], [237 + s * 45, 818], C_P1);
    add(`p1_boot_cuff_${tag}`, `Cano Bota Topo ${tag}`, 'pose1', [s * vertFrontX(284), vertFrontY(876), 34], [237 + s * 47, 876], C_CLOTH);
    add(`p1_boot_buckle_hi_${tag}`, `Fivela Sup ${tag}`, 'pose1', [s * vertFrontX(310), vertFrontY(896), 24], [237 + s * 73, 896], C_CLOTH);
    add(`p1_boot_lace_hi_${tag}`, `Cadarço Sup ${tag}`, 'pose1', [s * vertFrontX(285), vertFrontY(928), 36], [237 + s * 48, 928], C_CLOTH);
    add(`p1_calf_${tag}`, `Panturrilha Bota ${tag}`, 'pose1', [s * vertFrontX(286), vertFrontY(962), 28], [237 + s * 49, 962], C_P1);
    add(`p1_boot_lace_lo_${tag}`, `Cadarço Inf ${tag}`, 'pose1', [s * vertFrontX(285), vertFrontY(1004), 36], [237 + s * 48, 1004], C_CLOTH);
    add(`p1_boot_buckle_lo_${tag}`, `Fivela Inf ${tag}`, 'pose1', [s * vertFrontX(284), vertFrontY(1054), 30], [237 + s * 47, 1054], C_CLOTH);
    add(`p1_ankle_${tag}`, `Tornozelo ${tag}`, 'pose1', [s * vertFrontX(284), vertFrontY(1070), 22], [237 + s * 47, 1070], C_P1);
    add(`p1_boot_sole_in_${tag}`, `Solado Int ${tag}`, 'pose1', [s * vertFrontX(262), vertFrontY(1156), 26], [237 + s * 25, 1156], C_P1);
    add(`p1_boot_toe_${tag}`, `Biqueira Bota ${tag}`, 'pose1', [s * vertFrontX(286), vertFrontY(1152), 78], [237 + s * 49, 1152], C_P1);

    // Esqueleto Pose 1
    link('p1_collar_c', `p1_shoulder_${tag}`, 'pose1', C_P1);
    link(`p1_shoulder_${tag}`, `p1_elbow_${tag}`, 'pose1', C_P1);
    link(`p1_elbow_${tag}`, `p1_wrist_${tag}`, 'pose1', C_P1);
    link(`p1_wrist_${tag}`, `p1_thumb_${tag}`, 'pose1', C_HAND);
    link(`p1_wrist_${tag}`, `p1_index_${tag}`, 'pose1', C_HAND);
    link(`p1_wrist_${tag}`, `p1_middle_${tag}`, 'pose1', C_HAND);
    link(`p1_wrist_${tag}`, `p1_ring_${tag}`, 'pose1', C_HAND);
    link(`p1_wrist_${tag}`, `p1_pinky_${tag}`, 'pose1', C_HAND);
    link(`p1_collar_tip_${tag}`, `p1_waist_lat_${tag}`, 'pose1', C_CLOTH);
    link(`p1_waist_lat_${tag}`, `p1_skirt_lat_${tag}`, 'pose1', C_CLOTH);
    link(`p1_skirt_lat_${tag}`, 'p1_skirt_hem_c', 'pose1', C_CLOTH);
    link(`p1_thigh_top_${tag}`, `p1_stocking_top_${tag}`, 'pose1', C_P1);
    link(`p1_stocking_top_${tag}`, `p1_knee_${tag}`, 'pose1', C_P1);
    link(`p1_knee_${tag}`, `p1_boot_cuff_${tag}`, 'pose1', C_P1);
    link(`p1_boot_cuff_${tag}`, `p1_ankle_${tag}`, 'pose1', C_P1);
    link(`p1_ankle_${tag}`, `p1_boot_toe_${tag}`, 'pose1', C_P1);
  }
  link('p1_neck_top', 'p1_collar_c', 'pose1', C_P1);
  link('p1_collar_c', 'p1_sternum', 'pose1', C_CLOTH);
  link('p1_sternum', 'p1_bust_c', 'pose1', C_CLOTH);
  link('p1_bust_c', 'p1_waist_c', 'pose1', C_CLOTH);
  link('p1_waist_c', 'p1_skirt_top_c', 'pose1', C_CLOTH);
  link('p1_skirt_top_c', 'p1_skirt_hem_c', 'pose1', C_CLOTH);

  // =========================================================================
  // 3. POSE 2 — SIDE VIEW 90° (34 LANDMARKS DE PERFIL REAL FRENTE + COSTAS)
  // =========================================================================
  const C_P2_F = '#a855f7';
  const C_P2_B = '#c084fc';
  const sideFrontSamples: Array<[string, string, number, number]> = [
    ['p2_f_crown', 'Perfil Topo', 545, 468],
    ['p2_f_forehead', 'Perfil Testa', 581, 502],
    ['p2_f_eye', 'Perfil Olho', 580, 528],
    ['p2_f_nose', 'Perfil Nariz', 591, 540],
    ['p2_f_lip', 'Perfil Lábios', 582, 554],
    ['p2_f_chin', 'Perfil Queixo', 576, 566],
    ['p2_f_neck', 'Perfil Pescoço', 562, 588],
    ['p2_f_collar', 'Perfil Gola', 566, 610],
    ['p2_f_bust', 'Perfil Busto +Z', 577, 650],
    ['p2_f_waist', 'Perfil Cintura', 566, 708],
    ['p2_f_skirt', 'Perfil Saia +Z', 596, 818],
    ['p2_f_thigh', 'Perfil Coxa +Z', 572, 868],
    ['p2_f_knee', 'Perfil Joelho +Z', 566, 940],
    ['p2_f_shin', 'Perfil Canela', 575, 1020],
    ['p2_f_ankle', 'Perfil Tornozelo', 570, 1090],
    ['p2_f_toe', 'Perfil Biqueira Bota', 540, 1146], // note: in this side view, she faces LEFT (-X on sheet = +Z!)
  ];
  // IMPORTANTE: na Side View desta imagem, a personagem olha para a ESQUERDA (nariz em x=496, nuca em x=591)!
  // Corrigindo para Z real (+Z = frente onde ela olha = CX_SIDE - pxX)!
  const sideFrontIds: string[] = [];
  const sideFrontCorrected: Array<[string, string, number, number]> = [
    ['p2_f_crown', 'Perfil Topo', 540, 468],
    ['p2_f_forehead', 'Perfil Testa', 503, 504],
    ['p2_f_eye', 'Perfil Olho', 504, 530],
    ['p2_f_nose', 'Perfil Nariz', 494, 540],
    ['p2_f_lip', 'Perfil Boca', 498, 554],
    ['p2_f_chin', 'Perfil Queixo', 504, 566],
    ['p2_f_neck', 'Perfil Pescoço', 524, 592],
    ['p2_f_collar', 'Perfil Gola', 515, 614],
    ['p2_f_bust', 'Perfil Busto +Z', 490, 652],
    ['p2_f_waist', 'Perfil Cintura', 508, 706],
    ['p2_f_skirt', 'Perfil Saia +Z', 478, 822],
    ['p2_f_thigh', 'Perfil Coxa +Z', 506, 864],
    ['p2_f_knee', 'Perfil Joelho +Z', 518, 938],
    ['p2_f_shin', 'Perfil Canela', 532, 1020],
    ['p2_f_ankle', 'Perfil Tornozelo', 530, 1094],
    ['p2_f_toe', 'Perfil Biqueira Bota', 482, 1146],
  ];
  void sideFrontSamples;
  for (const [id, label, pxX, pxY] of sideFrontCorrected) {
    // Como ela olha para a esquerda na imagem, +Z = (VERT_CX_SIDE - pxX) * VERT_SIDE_SCALE
    const zVal = (VERT_CX_SIDE - pxX) * VERT_SIDE_SCALE;
    add(id, label, 'pose2', [0, vertSideY(pxY), zVal], [pxX, pxY], C_P2_F);
    sideFrontIds.push(id);
  }
  for (let i = 0; i < sideFrontIds.length - 1; i++) {
    link(sideFrontIds[i], sideFrontIds[i + 1], 'pose2', C_P2_F);
  }

  const sideBackIds: string[] = [];
  const sideBackCorrected: Array<[string, string, number, number]> = [
    ['p2_b_crown', 'Perfil Nuca Topo', 562, 468],
    ['p2_b_occiput', 'Perfil Cabelo Bob -Z', 593, 528],
    ['p2_b_bob_tip', 'Perfil Ponta Bob', 588, 574],
    ['p2_b_neck', 'Perfil Nuca', 565, 596],
    ['p2_b_scapula', 'Perfil Escápula', 575, 646],
    ['p2_b_lumbar', 'Perfil Lombar', 566, 706],
    ['p2_b_glute', 'Perfil Saia/Glúteo -Z', 604, 824],
    ['p2_b_thigh', 'Perfil Coxa Post', 572, 868],
    ['p2_b_knee', 'Perfil Dobra Joelho', 565, 938],
    ['p2_b_calf', 'Perfil Panturrilha', 580, 1018],
    ['p2_b_heel', 'Perfil Salto Bota', 576, 1152],
  ];
  for (const [id, label, pxX, pxY] of sideBackCorrected) {
    const zVal = (VERT_CX_SIDE - pxX) * VERT_SIDE_SCALE;
    add(id, label, 'pose2', [0, vertSideY(pxY), zVal], [pxX, pxY], C_P2_B);
    sideBackIds.push(id);
  }
  for (let i = 0; i < sideBackIds.length - 1; i++) {
    link(sideBackIds[i], sideBackIds[i + 1], 'pose2', C_P2_B);
  }
  // Pontos laterais extras do Perfil 90° (orelha/argola, braco/mao lateral, fivelas da bota)
  add('p2_side_ear', 'Perfil Orelha & Argola', 'pose2', [56, vertSideY(544), (VERT_CX_SIDE - 554) * VERT_SIDE_SCALE], [554, 544], '#fb923c');
  add('p2_side_shoulder', 'Perfil Ombro', 'pose2', [88, vertSideY(630), (VERT_CX_SIDE - 548) * VERT_SIDE_SCALE], [548, 630], C_P2_F);
  add('p2_side_elbow', 'Perfil Cotovelo', 'pose2', [126, vertSideY(724), (VERT_CX_SIDE - 558) * VERT_SIDE_SCALE], [558, 724], C_P2_F);
  add('p2_side_wrist', 'Perfil Pulso', 'pose2', [162, vertSideY(798), (VERT_CX_SIDE - 538) * VERT_SIDE_SCALE], [538, 798], C_P2_F);
  add('p2_side_hand', 'Perfil Mão', 'pose2', [168, vertSideY(842), (VERT_CX_SIDE - 526) * VERT_SIDE_SCALE], [526, 842], C_P2_F);
  add('p2_side_buckle_hi', 'Perfil Fivela Sup', 'pose2', [68, vertSideY(986), (VERT_CX_SIDE - 542) * VERT_SIDE_SCALE], [542, 986], C_P2_B);
  add('p2_side_buckle_lo', 'Perfil Fivela Inf', 'pose2', [64, vertSideY(1086), (VERT_CX_SIDE - 544) * VERT_SIDE_SCALE], [544, 1086], C_P2_B);
  link('p2_side_shoulder', 'p2_side_elbow', 'pose2', C_P2_F);
  link('p2_side_elbow', 'p2_side_wrist', 'pose2', C_P2_F);
  link('p2_side_wrist', 'p2_side_hand', 'pose2', C_P2_F);

  // =========================================================================
  // 4. POSE 3 — BACK VIEW 180° (22 LANDMARKS COSTAS COMPLETAS CABECA-BOTAS)
  // =========================================================================
  const C_P3 = '#f43f5e';
  add('p3_bob_top', 'Costas Topo Bob', 'pose3', [0, vertSideY(468), -52], [753.5, 468], C_P3);
  add('p3_bob_occiput', 'Costas Occipício Bob', 'pose3', [0, vertSideY(522), -85], [753.5, 522], C_P3);
  add('p3_bob_hem_c', 'Costas Barra Bob', 'pose3', [0, vertSideY(576), -76], [753.5, 576], C_P3);
  add('p3_collar_b', 'Costas Gola', 'pose3', [0, vertSideY(598), -32], [753.5, 598], C_P3);
  add('p3_yoke_b', 'Costas Pala Verde', 'pose3', [0, vertSideY(638), -44], [753.5, 638], C_P3);
  add('p3_spine_seam', 'Costas Costura Top', 'pose3', [0, vertSideY(696), -40], [753.5, 696], C_P3);
  add('p3_skirt_hem_b', 'Costas Barra Saia', 'pose3', [0, vertSideY(824), -82], [753.5, 824], C_P3);

  for (const s of [-1, 1] as const) {
    const tag = s > 0 ? 'R' : 'L';
    add(`p3_bob_lat_${tag}`, `Costas Bob Lat ${tag}`, 'pose3', [s * vertBackX(800), vertSideY(534), -62], [753.5 + s * 46, 534], C_P3);
    add(`p3_shoulder_b_${tag}`, `Costas Ombro ${tag}`, 'pose3', [s * vertBackX(812), vertSideY(636), -32], [753.5 + s * 58, 636], C_P3);
    add(`p3_hand_b_${tag}`, `Costas Mão ${tag}`, 'pose3', [s * vertBackX(862), vertSideY(820), -14], [753.5 + s * 108, 820], C_P3);
    add(`p3_skirt_b_${tag}`, `Costas Saia Lat ${tag}`, 'pose3', [s * vertBackX(834), vertSideY(812), -54], [753.5 + s * 80, 812], C_P3);
    add(`p3_stocking_b_${tag}`, `Costas Meia ${tag}`, 'pose3', [s * vertBackX(796), vertSideY(888), -32], [753.5 + s * 42, 888], C_P3);
    add(`p3_knee_b_${tag}`, `Costas Joelho ${tag}`, 'pose3', [s * vertBackX(798), vertSideY(940), -34], [753.5 + s * 44, 940], C_P3);
    add(`p3_boot_cuff_b_${tag}`, `Costas Cano Bota ${tag}`, 'pose3', [s * vertBackX(796), vertSideY(976), -34], [753.5 + s * 42, 976], C_P3);
    add(`p3_heel_b_${tag}`, `Costas Salto Bota ${tag}`, 'pose3', [s * vertBackX(792), vertSideY(1152), -44], [753.5 + s * 38, 1152], C_P3);

    link('p3_bob_top', `p3_bob_lat_${tag}`, 'pose3', C_P3);
    link(`p3_bob_lat_${tag}`, 'p3_bob_hem_c', 'pose3', C_P3);
    link('p3_collar_b', `p3_shoulder_b_${tag}`, 'pose3', C_P3);
    link(`p3_shoulder_b_${tag}`, `p3_hand_b_${tag}`, 'pose3', C_P3);
    link('p3_spine_seam', `p3_skirt_b_${tag}`, 'pose3', C_P3);
    link(`p3_skirt_b_${tag}`, 'p3_skirt_hem_b', 'pose3', C_P3);
    link(`p3_skirt_b_${tag}`, `p3_stocking_b_${tag}`, 'pose3', C_P3);
    link(`p3_stocking_b_${tag}`, `p3_knee_b_${tag}`, 'pose3', C_P3);
    link(`p3_knee_b_${tag}`, `p3_boot_cuff_b_${tag}`, 'pose3', C_P3);
    link(`p3_boot_cuff_b_${tag}`, `p3_heel_b_${tag}`, 'pose3', C_P3);
  }
  link('p3_bob_top', 'p3_bob_occiput', 'pose3', C_P3);
  link('p3_bob_occiput', 'p3_bob_hem_c', 'pose3', C_P3);
  link('p3_collar_b', 'p3_yoke_b', 'pose3', C_P3);
  link('p3_yoke_b', 'p3_spine_seam', 'pose3', C_P3);

  const counts: Record<VerticalTestLandmarkGroup, number> = {
    faceZoom: 0,
    pose1: 0,
    pose2: 0,
    pose3: 0,
  };
  for (const p of points) counts[p.group]++;

  _cachedVertLandmarks = {
    points,
    segments,
    counts,
    totalCount: points.length,
  };
  return _cachedVertLandmarks;
}
