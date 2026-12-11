/**
 * ELIANA — POSE 1: 400 PONTOS NO LANDMARKER (150 SÓ NO ROSTO + 250 NO CORPO)
 * + WIREFRAME TRIANGULADO DO LANDMARKER FACIAL + CONTORNO A LÁPIS 1:1 SÓ NA PRIMEIRA POSE
 * =========================================================================================
 * Referência oficial (1376 × 768):
 *   src/assets/images/eliana_master_datasheet_1796851694623.jpg
 *
 * Escopo estrito determinado pelo usuário:
 *   1. Focar SOMENTE NA PRIMEIRA POSE (`FRONT VIEW 0 deg`, eixo de simetria exato `pxX = 206.0`, `2*CX = 412.0`).
 *   2. Colocar EXATAMENTE 400 PONTOS do Landmarker na Primeira Pose:
 *      - `150` pontos SÓ NO ROSTO (`faceDense.length === 150`).
 *      - `250` pontos nas curvas do corpo/mãos/cabelo/roupa/pernas/tênis da Primeira Pose (`pose1.length === 250`).
 *      - Total na Primeira Pose = `150 + 250 = 400` pontos (`totalCount === 400`).
 *   3. Ligar o WIREFRAME DO LANDMARKER GERADO NO ROSTO (`ELIANA_FACE_WIREFRAME_TRIANGLES` + `ELIANA_FACE_150_CHAINS`):
 *      malha triangulada Delaunay restrita conectando todos os 150 pontos faciais.
 *   4. Arrumar o CONTORNO A LÁPIS SÓ NA PRIMEIRA POSE (`ELIANA_PENCIL_STROKES`):
 *      traçado sub-pixel ponto a ponto em cima das linhas reais da imagem (zero linhas retas nos braços,
 *      zero deslocamento nos 5 dedos, mangas, mechas frontais sobre os ombros, gola dupla, busto em x=161..251,
 *      ondas do cabelo, shorts, pernas e tênis).
 */

export type ElianaLandmarkCategory =
  | 'faceDense'
  | 'pose1'
  | 'sideProfile'
  | 'royalStyle';

export type ElianaLandmarkFilter = 'all' | 'off' | ElianaLandmarkCategory;

export interface ElianaLandmarkPoint3D {
  id: string;
  label: string;
  category: ElianaLandmarkCategory;
  x: number;
  y: number;
  z: number;
  /** Coordenada X exata em pixels na folha 1376×768 */
  pxX: number;
  /** Coordenada Y exata em pixels na folha 1376×768 */
  pxY: number;
  u: number;
  v: number;
}

export interface ElianaPencilStroke {
  id: string;
  pose: 'pose1_face' | 'pose1_body';
  grade: 'construction' | 'detail' | 'contour' | 'shading';
  width: number;
  opacity: number;
  closed?: boolean;
  points: [number, number][];
}

export interface ElianaV3LandmarkerResult {
  sheetWidth: number;
  sheetHeight: number;
  landmarks: ElianaLandmarkPoint3D[];
  counts: Record<ElianaLandmarkCategory, number>;
  totalCount: number;
}

export const ELIANA_SHEET_W = 1376;
export const ELIANA_SHEET_H = 768;

const CROWN_Y = 68.0;
const FLOOR_Y = 696.0;
const SCALE = 1200.0 / (FLOOR_Y - CROWN_Y);
const CX_FRONT = 206.0;
const CX_SIDE = 492.0;

export function elianaFrontX(pxX: number): number {
  return Number(((pxX - CX_FRONT) * SCALE).toFixed(2));
}

export function elianaFrontY(pxY: number): number {
  return Number(((FLOOR_Y - pxY) * SCALE).toFixed(2));
}

export function elianaSideZ(pxX: number): number {
  return Number(((pxX - CX_SIDE) * SCALE).toFixed(2));
}

export const ELIANA_MASTER_PALETTE = {
  skinHighlight: '#fff6ee',
  skinLit: '#fef1e4',
  skinBase: '#fce4d2',
  skinWarm: '#f7d5be',
  skinShade: '#efc4aa',
  skinDeepShadow: '#deab8e',
  skinBlush: '#f8bcb1',
  lipUpper: '#e68c82',
  lipLower: '#f09c93',
  oralDark: '#4a1b1d',
  oralMid: '#6e282b',
  tongue: '#d96b6e',
  teethLit: '#fdfbf9',
  scleraLit: '#fdfcfb',
  scleraShade: '#e7e2e0',
  scleraDeep: '#d4ccc9',
  pupil: '#24130f',
  irisTopDark: '#592512',
  irisOuter: '#8c3f19',
  irisMid: '#c46c26',
  irisBright: '#e89d38',
  irisGlow: '#f7c152',
  catchlight: '#ffffff',
  inkDark: '#261412',
  inkSoft: '#593733',
  hairLit: '#d84548',
  hairHighlight: '#e35558',
  hairBase: '#ae242a',
  hairShade: '#7d161b',
  hairDeep: '#520d11',
  clothHighlight: '#ffffff',
  clothLit: '#fafbfd',
  clothBase: '#f3f5f8',
  clothShade: '#dce1ea',
  clothDeep: '#c5cddb',
  clothSeam: '#a5b0c2',
  sneakerWhiteLit: '#ffffff',
  sneakerWhiteBase: '#f4f5f7',
  sneakerWhiteShade: '#d8dce3',
  sneakerRedLit: '#c92d33',
  sneakerRedBase: '#a32127',
  sneakerSoleBase: '#cfd3dc',
  sneakerSoleDark: '#9da3b0',
};

function makePt(
  id: string,
  label: string,
  category: ElianaLandmarkCategory,
  pxX: number,
  pxY: number,
): ElianaLandmarkPoint3D {
  const worldY = (FLOOR_Y - pxY) * SCALE;
  const worldX = (pxX - CX_FRONT) * SCALE;
  return {
    id,
    label,
    category,
    x: Number(worldX.toFixed(2)),
    y: Number(worldY.toFixed(2)),
    z: 12,
    pxX: Number(pxX.toFixed(2)),
    pxY: Number(pxY.toFixed(2)),
    u: Number((pxX / ELIANA_SHEET_W).toFixed(5)),
    v: Number((1 - pxY / ELIANA_SHEET_H).toFixed(5)),
  };
}

/** Espelha coordenada X da esquerda para a direita da Pose 1 (eixo exato CX = 206.0, 2*CX = 412.0) */
function mirrorPose1Points(pts: [number, number][]): [number, number][] {
  return pts.map(([x, y]) => [Number((412.0 - x).toFixed(2)), y]);
}

/**
 * ============================================================================
 * 1. ROSTO DA POSE 1 — EXATAMENTE 150 PONTOS NO LANDMARKER (`faceDense.length === 150`)
 * ============================================================================
 */
function buildFace150Landmarks(): ElianaLandmarkPoint3D[] {
  const pts: ElianaLandmarkPoint3D[] = [];
  const push = (id: string, label: string, pxX: number, pxY: number) => {
    pts.push(makePt(id, label, 'faceDense', pxX, pxY));
  };

  // --- GRUPO A: CRÂNIO SUPERIOR & SILHUETA EXTERNA DA CABEÇA (18 pts: #1..#18) ---
  push('f001_crown_top', 'Topo Central da Coroa', 206.0, 68.0);
  push('f002_skull_l1', 'Crânio Superior Esq 1', 196.0, 69.2);
  push('f003_skull_l2', 'Crânio Superior Esq 2', 187.0, 72.0);
  push('f004_skull_l3', 'Crânio Parietal Esq 1', 179.0, 76.5);
  push('f005_skull_l4', 'Crânio Parietal Esq 2', 172.5, 82.5);
  push('f006_skull_l5', 'Crânio Temporal Alto Esq', 167.5, 90.0);
  push('f007_skull_l6', 'Crânio Temporal Médio Esq', 164.0, 99.0);
  push('f008_skull_l7', 'Crânio Temporal Baixo Esq', 161.8, 109.0);
  push('f009_skull_l8', 'Volume Lateral Cabelo Esq', 160.8, 120.0);
  push('f010_skull_r1', 'Crânio Superior Dir 1', 216.0, 69.2);
  push('f011_skull_r2', 'Crânio Superior Dir 2', 225.0, 72.0);
  push('f012_skull_r3', 'Crânio Parietal Dir 1', 233.0, 76.5);
  push('f013_skull_r4', 'Crânio Parietal Dir 2', 239.5, 82.5);
  push('f014_skull_r5', 'Crânio Temporal Alto Dir', 244.5, 90.0);
  push('f015_skull_r6', 'Crânio Temporal Médio Dir', 248.0, 99.0);
  push('f016_skull_r7', 'Crânio Temporal Baixo Dir', 250.2, 109.0);
  push('f017_skull_r8', 'Volume Lateral Cabelo Dir', 251.2, 120.0);
  push('f018_part_root', 'Raiz Superior da Partição', 202.5, 76.0);

  // --- GRUPO B: REPARTIÇÃO EM V DA FRANJA & MECHAS FACIAIS (22 pts: #19..#40) ---
  push('f019_bang_v_apex', 'Ápice em V da Franja na Testa', 200.0, 95.5);
  push('f020_bang_l1', 'Curva Interna Franja Esq 1', 197.0, 99.5);
  push('f021_bang_l2', 'Curva Interna Franja Esq 2', 194.0, 104.0);
  push('f022_bang_l3', 'Curva Interna Franja Esq 3', 190.5, 108.5);
  push('f023_bang_l4', 'Curva Interna Franja Esq 4', 186.5, 113.0);
  push('f024_bang_l5', 'Ponta da Franja sobre Sobrancelha Esq', 181.5, 116.2);
  push('f025_bang_l6', 'Recorte da Franja Têmpora Esq 1', 178.0, 120.5);
  push('f026_bang_l7', 'Recorte da Franja Têmpora Esq 2', 176.5, 126.0);
  push('f027_bang_r1', 'Curva Interna Franja Dir 1', 203.5, 98.5);
  push('f028_bang_r2', 'Curva Interna Franja Dir 2', 207.5, 102.5);
  push('f029_bang_r3', 'Curva Interna Franja Dir 3', 211.5, 106.8);
  push('f030_bang_r4', 'Curva Interna Franja Dir 4', 216.0, 111.0);
  push('f031_bang_r5', 'Curva Interna Franja Dir 5', 221.5, 114.2);
  push('f032_bang_r6', 'Ponta da Franja sobre Sobrancelha Dir', 227.5, 116.5);
  push('f033_bang_r7', 'Recorte da Franja Têmpora Dir 1', 232.0, 120.5);
  push('f034_bang_r8', 'Recorte da Franja Têmpora Dir 2', 234.5, 126.0);
  push('f035_sidelock_l1', 'Mecha Facial Esq Altura Olho', 173.0, 134.0);
  push('f036_sidelock_l2', 'Mecha Facial Esq Altura Bochecha', 174.5, 146.0);
  push('f037_sidelock_l3', 'Mecha Facial Esq Altura Mandíbula', 177.5, 158.0);
  push('f038_sidelock_r1', 'Mecha Facial Dir Altura Olho', 238.0, 134.0);
  push('f039_sidelock_r2', 'Mecha Facial Dir Altura Bochecha', 236.5, 146.0);
  push('f040_sidelock_r3', 'Mecha Facial Dir Altura Mandíbula', 233.5, 158.0);

  // --- GRUPO C: SOBRANCELHAS EXPRESSIVAS (14 pts: #41..#54) ---
  push('f041_brow_l_in', 'Sobrancelha Esq Base Interna', 195.5, 118.2);
  push('f042_brow_l_up1', 'Sobrancelha Esq Subida Interna', 192.5, 117.0);
  push('f043_brow_l_peak', 'Sobrancelha Esq Ápice do Arco', 189.0, 116.2);
  push('f044_brow_l_up2', 'Sobrancelha Esq Descida Externa', 185.5, 116.6);
  push('f045_brow_l_out', 'Sobrancelha Esq Ponta Externa', 182.0, 118.0);
  push('f046_brow_l_low1', 'Sobrancelha Esq Borda Inferior Externa', 186.0, 117.6);
  push('f047_brow_l_low2', 'Sobrancelha Esq Borda Inferior Interna', 191.5, 117.8);

  push('f048_brow_r_in', 'Sobrancelha Dir Base Interna', 216.0, 118.2);
  push('f049_brow_r_up1', 'Sobrancelha Dir Subida Interna', 219.0, 117.0);
  push('f050_brow_r_peak', 'Sobrancelha Dir Ápice do Arco', 222.5, 116.2);
  push('f051_brow_r_up2', 'Sobrancelha Dir Descida Externa', 226.0, 116.6);
  push('f052_brow_r_out', 'Sobrancelha Dir Ponta Externa', 229.5, 118.0);
  push('f053_brow_r_low1', 'Sobrancelha Dir Borda Inferior Externa', 225.5, 117.6);
  push('f054_brow_r_low2', 'Sobrancelha Dir Borda Inferior Interna', 220.0, 117.8);

  // --- GRUPO D: OLHO ESQUERDO COMPLETO (30 pts: #55..#84) ---
  push('f055_lid_l_1', 'Dobra Pálpebra Dupla Esq Externa', 182.5, 121.2);
  push('f056_lid_l_2', 'Dobra Pálpebra Dupla Esq Centro-Ext', 186.5, 119.6);
  push('f057_lid_l_3', 'Dobra Pálpebra Dupla Esq Centro-Int', 191.5, 119.6);
  push('f058_lid_l_4', 'Dobra Pálpebra Dupla Esq Interna', 195.2, 121.0);
  push('f059_lash_l_out', 'Cílio Superior Esq Canto Externo', 180.5, 125.2);
  push('f060_lash_l_u1', 'Cílio Superior Esq Curva Externa', 182.5, 123.0);
  push('f061_lash_l_u2', 'Cílio Superior Esq Alto Externo', 185.2, 121.6);
  push('f062_lash_l_peak', 'Cílio Superior Esq Ápice Central', 188.8, 121.2);
  push('f063_lash_l_u3', 'Cílio Superior Esq Alto Interno', 192.2, 121.8);
  push('f064_lash_l_u4', 'Cílio Superior Esq Curva Interna', 194.8, 123.2);
  push('f065_lash_l_in', 'Canto Lacrimal Esq', 196.5, 125.0);
  push('f066_wing_l_1', 'Ponta de Cílio Externo Superior Esq', 179.2, 123.6);
  push('f067_wing_l_2', 'Ponta de Cílio Externo Médio Esq', 179.8, 126.2);
  push('f068_low_l_1', 'Pálpebra Inferior Esq Externa', 182.2, 129.8);
  push('f069_low_l_2', 'Pálpebra Inferior Esq Curva Ext', 185.5, 131.0);
  push('f070_low_l_mid', 'Pálpebra Inferior Esq Centro', 189.2, 131.5);
  push('f071_low_l_3', 'Pálpebra Inferior Esq Curva Int', 192.8, 131.0);
  push('f072_low_l_4', 'Pálpebra Inferior Esq Interna', 195.5, 129.6);
  push('f073_iris_l_n', 'Anel da Íris Esq Topo (12h)', 189.5, 121.6);
  push('f074_iris_l_ne', 'Anel da Íris Esq Nordeste (2h)', 193.0, 123.0);
  push('f075_iris_l_e', 'Anel da Íris Esq Borda Interna (3h)', 194.4, 126.5);
  push('f076_iris_l_se', 'Anel da Íris Esq Sudeste (4h)', 193.0, 130.0);
  push('f077_iris_l_s', 'Anel da Íris Esq Base (6h)', 189.5, 131.3);
  push('f078_iris_l_sw', 'Anel da Íris Esq Sudoeste (8h)', 186.0, 130.0);
  push('f079_iris_l_w', 'Anel da Íris Esq Borda Externa (9h)', 184.6, 126.5);
  push('f080_iris_l_nw', 'Anel da Íris Esq Noroeste (10h)', 186.0, 123.0);
  push('f081_pupil_l_c', 'Centro da Pupila Esq', 189.5, 126.6);
  push('f082_pupil_l_top', 'Borda Superior da Pupila Esq', 189.5, 125.0);
  push('f083_catch_l_main', 'Brilho Principal (Catchlight) Olho Esq', 185.8, 124.2);
  push('f084_catch_l_sub', 'Brilho Secundário Inferior Olho Esq', 192.2, 128.8);

  // --- GRUPO E: OLHO DIREITO COMPLETO (30 pts: #85..#114) ---
  push('f085_lid_r_1', 'Dobra Pálpebra Dupla Dir Interna', 216.2, 121.0);
  push('f086_lid_r_2', 'Dobra Pálpebra Dupla Dir Centro-Int', 220.0, 119.6);
  push('f087_lid_r_3', 'Dobra Pálpebra Dupla Dir Centro-Ext', 225.0, 119.6);
  push('f088_lid_r_4', 'Dobra Pálpebra Dupla Dir Externa', 229.0, 121.2);
  push('f089_lash_r_in', 'Canto Lacrimal Dir', 215.0, 125.0);
  push('f090_lash_r_u1', 'Cílio Superior Dir Curva Interna', 216.8, 123.2);
  push('f091_lash_r_u2', 'Cílio Superior Dir Alto Interno', 219.4, 121.8);
  push('f092_lash_r_peak', 'Cílio Superior Dir Ápice Central', 222.8, 121.2);
  push('f093_lash_r_u3', 'Cílio Superior Dir Alto Externo', 226.4, 121.6);
  push('f094_lash_r_u4', 'Cílio Superior Dir Curva Externa', 229.0, 123.0);
  push('f095_lash_r_out', 'Cílio Superior Dir Canto Externo', 231.0, 125.2);
  push('f096_wing_r_1', 'Ponta de Cílio Externo Superior Dir', 232.3, 123.6);
  push('f097_wing_r_2', 'Ponta de Cílio Externo Médio Dir', 231.7, 126.2);
  push('f098_low_r_1', 'Pálpebra Inferior Dir Interna', 216.0, 129.6);
  push('f099_low_r_2', 'Pálpebra Inferior Dir Curva Int', 218.8, 131.0);
  push('f100_low_r_mid', 'Pálpebra Inferior Dir Centro', 222.4, 131.5);
  push('f101_low_r_3', 'Pálpebra Inferior Dir Curva Ext', 226.0, 131.0);
  push('f102_low_r_4', 'Pálpebra Inferior Dir Externa', 229.3, 129.8);
  push('f103_iris_r_n', 'Anel da Íris Dir Topo (12h)', 222.0, 121.6);
  push('f104_iris_r_ne', 'Anel da Íris Dir Nordeste (2h)', 225.5, 123.0);
  push('f105_iris_r_e', 'Anel da Íris Dir Borda Externa (3h)', 226.9, 126.5);
  push('f106_iris_r_se', 'Anel da Íris Dir Sudeste (4h)', 225.5, 130.0);
  push('f107_iris_r_s', 'Anel da Íris Dir Base (6h)', 222.0, 131.3);
  push('f108_iris_r_sw', 'Anel da Íris Dir Sudoeste (8h)', 218.5, 130.0);
  push('f109_iris_r_w', 'Anel da Íris Dir Borda Interna (9h)', 217.1, 126.5);
  push('f110_iris_r_nw', 'Anel da Íris Dir Noroeste (10h)', 218.5, 123.0);
  push('f111_pupil_r_c', 'Centro da Pupila Dir', 222.0, 126.6);
  push('f112_pupil_r_top', 'Borda Superior da Pupila Dir', 222.0, 125.0);
  push('f113_catch_r_main', 'Brilho Principal (Catchlight) Olho Dir', 225.6, 124.2);
  push('f114_catch_r_sub', 'Brilho Secundário Inferior Olho Dir', 219.2, 128.8);

  // --- GRUPO F: NARIZ DELICADO ANIME (8 pts: #115..#122) ---
  push('f115_glabella', 'Glabela (Entre os Olhos)', 206.0, 125.5);
  push('f116_nose_bridge_hi', 'Ponte Nasal Alta', 206.0, 130.0);
  push('f117_nose_bridge_mid', 'Ponte Nasal Média', 205.6, 134.5);
  push('f118_nose_ridge', 'Dorso da Ponta do Nariz', 205.4, 138.0);
  push('f119_nose_tip', 'Ápice da Ponta do Nariz', 206.0, 140.2);
  push('f120_nostril_l', 'Asa Nasal Esquerda', 204.0, 140.8);
  push('f121_nostril_r', 'Asa Nasal Direita', 208.0, 140.8);
  push('f122_subnasale', 'Base do Septo (Subnasale)', 206.0, 141.8);

  // --- GRUPO G: SORRISO GENTIL & LÁBIOS (12 pts: #123..#134) ---
  push('f123_mouth_l_corner', 'Comissura Labial Esquerda', 198.5, 148.4);
  push('f124_mouth_u_l2', 'Lábio Superior Curva Externa Esq', 201.2, 149.4);
  push('f125_mouth_u_l1', 'Arco do Cupido Esq', 203.8, 150.1);
  push('f126_mouth_cupid_c', 'Centro do Lábio Superior', 206.0, 150.5);
  push('f127_mouth_u_r1', 'Arco do Cupido Dir', 208.2, 150.1);
  push('f128_mouth_u_r2', 'Lábio Superior Curva Externa Dir', 210.8, 149.4);
  push('f129_mouth_r_corner', 'Comissura Labial Direita', 213.5, 148.4);
  push('f130_mouth_line_l', 'Linha do Sorriso Interna Esq', 202.0, 150.8);
  push('f131_mouth_line_c', 'Linha do Sorriso Central', 206.0, 151.2);
  push('f132_mouth_line_r', 'Linha do Sorriso Interna Dir', 210.0, 150.8);
  push('f133_lower_lip_l', 'Sombra do Lábio Inferior Esq', 204.2, 153.8);
  push('f134_lower_lip_r', 'Sombra do Lábio Inferior Dir', 207.8, 153.8);

  // --- GRUPO H: CONTORNO DO ROSTO V-JAW, BOCHECHAS & QUEIXO (16 pts: #135..#150) ---
  push('f135_jaw_temple_l', 'Têmpora Facial Esq', 177.8, 127.0);
  push('f136_jaw_zyg_l', 'Maçã Zigomática Alta Esq', 178.5, 134.0);
  push('f137_jaw_cheek_hi_l', 'Curva da Bochecha Média Esq', 180.0, 141.5);
  push('f138_jaw_cheek_lo_l', 'Curva da Bochecha Baixa Esq', 182.8, 148.5);
  push('f139_jaw_gonion_l', 'Ângulo Mandibular Suave Esq', 187.2, 154.8);
  push('f140_jaw_ramus_l', 'Ramo do Queixo Esq', 193.0, 160.0);
  push('f141_jaw_prechin_l', 'Curva Pré-Queixo Esq', 199.5, 163.8);
  push('f142_chin_apex', 'Ponta Exata do Queixo V-Jaw', 206.0, 165.5);
  push('f143_jaw_prechin_r', 'Curva Pré-Queixo Dir', 212.5, 163.8);
  push('f144_jaw_ramus_r', 'Ramo do Queixo Dir', 219.0, 160.0);
  push('f145_jaw_gonion_r', 'Ângulo Mandibular Suave Dir', 224.8, 154.8);
  push('f146_jaw_cheek_lo_r', 'Curva da Bochecha Baixa Dir', 229.2, 148.5);
  push('f147_jaw_cheek_hi_r', 'Curva da Bochecha Média Dir', 232.0, 141.5);
  push('f148_jaw_zyg_r', 'Maçã Zigomática Alta Dir', 233.5, 134.0);
  push('f149_jaw_temple_r', 'Têmpora Facial Dir', 234.2, 127.0);
  push('f150_mentum_center', 'Centro do Mento acima do Queixo', 206.0, 158.0);

  return pts;
}

/**
 * Cadeias de contorno anatômico dos 150 pontos do rosto (sobrancelhas, cílios, íris, nariz, boca, V-jaw, franja).
 */
export const ELIANA_FACE_150_CHAINS: number[][] = [
  [8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 10, 11, 12, 13, 14, 15, 16],
  [0, 17, 18],
  [18, 19, 20, 21, 22, 23, 24, 25, 34, 35, 36],
  [18, 26, 27, 28, 29, 30, 31, 32, 33, 37, 38, 39],
  [40, 41, 42, 43, 44, 45, 46, 40],
  [47, 48, 49, 50, 51, 52, 53, 47],
  [54, 55, 56, 57],
  [65, 58, 59, 60, 61, 62, 63, 64],
  [58, 66],
  [58, 67, 68, 69, 70, 71, 64],
  [72, 73, 74, 75, 76, 77, 78, 79, 72],
  [80, 81],
  [80, 82],
  [80, 83],
  [84, 85, 86, 87],
  [88, 89, 90, 91, 92, 93, 94, 95],
  [94, 96],
  [88, 97, 98, 99, 100, 101, 94],
  [102, 103, 104, 105, 106, 107, 108, 109, 102],
  [110, 111],
  [110, 112],
  [110, 113],
  [114, 115, 116, 117, 118, 121],
  [119, 118, 120],
  [122, 123, 124, 125, 126, 127, 128],
  [122, 129, 130, 131, 128],
  [132, 133],
  [134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148],
];

/**
 * Triangulação Delaunay (Bowyer-Watson) restrita ao envelope craniano/facial dos 150 pontos do rosto,
 * gerando o WIREFRAME COMPLETO DO LANDMARKER FACIAL pedido pelo usuário.
 */
function buildFace150WireframeTriangles(facePts: ElianaLandmarkPoint3D[]): [number, number, number][] {
  const n = facePts.length;
  if (n < 3) return [];

  // Super-triângulo envolvendo toda a região da cabeça (x: 150..265, y: 55..175)
  const pts: { x: number; y: number }[] = facePts.map((p) => ({ x: p.pxX, y: p.pxY }));
  pts.push({ x: 50, y: 10 });
  pts.push({ x: 360, y: 10 });
  pts.push({ x: 206, y: 310 });

  let tris: [number, number, number][] = [[n, n + 1, n + 2]];

  const inCircumcircle = (
    p: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number },
  ): boolean => {
    const ax = a.x - p.x;
    const ay = a.y - p.y;
    const bx = b.x - p.x;
    const by = b.y - p.y;
    const cx = c.x - p.x;
    const cy = c.y - p.y;
    const det =
      (ax * ax + ay * ay) * (bx * cy - cx * by) -
      (bx * bx + by * by) * (ax * cy - cx * ay) +
      (cx * cx + cy * cy) * (ax * by - bx * ay);
    const orient = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    return orient > 0 ? det > 1e-7 : det < -1e-7;
  };

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const bad: [number, number, number][] = [];
    for (const t of tris) {
      if (inCircumcircle(p, pts[t[0]], pts[t[1]], pts[t[2]])) {
        bad.push(t);
      }
    }

    const edgeCount = new Map<string, [number, number, number]>();
    for (const t of bad) {
      const edges: [number, number][] = [
        [t[0], t[1]],
        [t[1], t[2]],
        [t[2], t[0]],
      ];
      for (const [u, v] of edges) {
        const k = u < v ? `${u}_${v}` : `${v}_${u}`;
        const prev = edgeCount.get(k);
        if (prev) {
          prev[2] += 1;
        } else {
          edgeCount.set(k, [u, v, 1]);
        }
      }
    }

    const badSet = new Set(bad);
    tris = tris.filter((t) => !badSet.has(t));

    for (const [u, v, count] of edgeCount.values()) {
      if (count === 1) {
        tris.push([u, v, i]);
      }
    }
  }

  // Filtra super-triângulo e arestas muito longas de fecho convexo externo (ex.: entre mecha lateral e crânio)
  return tris.filter(([i0, i1, i2]) => {
    if (i0 >= n || i1 >= n || i2 >= n) return false;
    const a = pts[i0];
    const b = pts[i1];
    const c = pts[i2];
    const d01 = Math.hypot(a.x - b.x, a.y - b.y);
    const d12 = Math.hypot(b.x - c.x, b.y - c.y);
    const d20 = Math.hypot(c.x - a.x, c.y - a.y);
    const maxEdge = Math.max(d01, d12, d20);
    // Evita triângulos espúrios atravessando o vazio externo do queixo/cabelo
    return maxEdge <= 26.5;
  });
}

// ============================================================================
// 2. CURVAS PIXEL-EXATAS DA PRIMEIRA POSE (`FRONT VIEW 0 deg`)
// Extraídas diretamente do mapa de pixels de eliana_master_datasheet_1796851694623.jpg
// ============================================================================

// Mão Esquerda (5 dedos + palma até o punho em y=108)
const P1_LEFT_HAND_CONTOUR: [number, number][] = [
  // Polegar (subindo do punho superior direito até a ponta e descendo até a membrana do indicador)
  [76.0, 108.0], [74.5, 106.0], [73.5, 102.0], [73.0, 96.0], [72.0, 90.0],
  [71.0, 84.0], [70.5, 78.0], [71.0, 76.0], [69.5, 74.0],
  [66.5, 75.5], [65.0, 79.0], [65.0, 84.0], [65.0, 88.0], [63.0, 88.5],
  // Indicador
  [60.0, 86.0], [56.5, 82.0], [54.0, 78.0], [51.5, 74.0], [49.0, 70.0],
  [46.5, 66.0], [45.0, 63.5], [43.0, 62.0],
  [41.0, 64.0], [42.0, 67.0], [44.0, 71.0], [46.5, 76.0], [49.0, 80.0], [49.8, 84.2],
  // Médio
  [45.5, 82.0], [41.0, 78.0], [36.5, 74.0], [32.5, 70.0], [29.8, 68.5],
  [28.0, 70.0], [29.5, 72.5], [32.0, 76.0], [35.5, 80.0], [39.5, 84.0], [43.5, 88.8],
  // Anelar
  [38.0, 87.5], [32.0, 86.0], [27.0, 84.0], [23.8, 83.2],
  [22.5, 84.5], [25.5, 87.5], [31.0, 91.0], [36.5, 94.0], [42.2, 98.0],
  // Mínimo
  [36.0, 99.2], [29.0, 99.6], [25.0, 100.5],
  [26.8, 102.5], [32.0, 103.5], [38.0, 104.5], [44.0, 106.0], [46.5, 108.0],
];

// Braço Esquerdo — Borda Superior (do punho até a entrada da manga em y=168)
const P1_LEFT_ARM_UPPER: [number, number][] = [
  [76.0, 108.0], [80.5, 112.0], [85.5, 116.0], [90.5, 120.0],
  [95.5, 124.0], [101.5, 128.0], [107.5, 132.0], [112.5, 136.0],
  [116.5, 140.0], [120.0, 144.0], [123.5, 148.0], [129.5, 152.0],
  [134.5, 156.0], [139.5, 160.0], [145.0, 164.0], [149.0, 168.0],
];

// Braço Esquerdo — Borda Inferior (do punho até a borda inferior da manga em y=190)
const P1_LEFT_ARM_LOWER: [number, number][] = [
  [46.5, 108.0], [51.5, 112.0], [59.5, 116.0], [66.0, 120.0],
  [69.5, 124.0], [73.5, 128.0], [77.0, 132.0], [80.5, 136.0],
  [84.0, 140.0], [87.5, 144.0], [91.5, 148.0], [95.5, 152.0],
  [100.0, 156.0], [105.5, 160.0], [111.0, 164.0], [116.0, 168.0],
  [120.0, 172.0], [124.0, 176.0], [129.5, 180.0], [134.0, 184.0],
  [138.5, 188.0], [140.5, 191.5],
];

// Manga Esquerda da Camiseta (ombro superior + abertura oblíqua da manga + cava inferior)
const P1_LEFT_SLEEVE_CUFF: [number, number][] = [
  [167.0, 172.5], [159.0, 170.0], [153.0, 168.0],
  [149.0, 172.0], [148.5, 176.0], [147.0, 180.0],
  [145.5, 184.0], [142.5, 188.0], [140.5, 191.5],
  [145.5, 196.0], [151.0, 200.0], [156.0, 204.0],
  [160.0, 208.0], [162.5, 212.0],
];

// Dobra interna da manga/axila esquerda
const P1_LEFT_ARM_CREASE: [number, number][] = [
  [165.0, 196.0], [161.5, 203.0], [162.5, 212.0],
];

// Mecha Frontal Esquerda que cai sobre o ombro/clavícula (y=126..208)
const P1_LEFT_FRONT_LOCK_OUTER: [number, number][] = [
  [160.8, 120.0], [159.5, 134.0], [156.0, 148.0], [153.0, 162.0],
  [169.5, 172.0], [171.5, 182.0], [174.5, 190.0], [178.5, 197.0],
  [182.5, 204.0], [184.8, 208.5],
];

const P1_LEFT_FRONT_LOCK_INNER: [number, number][] = [
  [177.5, 158.0], [182.0, 166.0], [185.0, 176.0], [185.5, 186.0],
  [185.5, 196.0], [184.8, 208.5],
];

// Pescoço Esquerdo e Direito + Sombra sob o Queixo
const P1_NECK_LEFT: [number, number][] = [
  [195.0, 164.0], [195.0, 170.0], [194.0, 175.0], [189.5, 179.0], [186.0, 181.0],
];

const P1_NECK_RIGHT = mirrorPose1Points(P1_NECK_LEFT);

// Gola da Camiseta (Borda Interna + Costura Externa Canelada)
const P1_COLLAR_INNER: [number, number][] = [
  [186.0, 180.5], [188.0, 184.5], [191.5, 188.5], [196.5, 192.2],
  [201.5, 194.2], [206.0, 194.8], [210.5, 194.2], [215.5, 192.2],
  [220.5, 188.5], [224.0, 184.5], [226.0, 180.5],
];

const P1_COLLAR_OUTER: [number, number][] = [
  [184.0, 183.5], [186.0, 187.5], [189.5, 192.2], [195.0, 196.4],
  [200.5, 198.6], [206.0, 199.2], [211.5, 198.6], [217.0, 196.4],
  [222.5, 192.2], [226.0, 187.5], [228.0, 183.5],
];

// Contorno Lateral Esquerdo do Busto e Cintura da Camiseta (y=208..318)
const P1_TORSO_LEFT: [number, number][] = [
  [162.5, 212.0], [162.5, 216.0], [161.5, 220.0], [161.0, 224.0],
  [161.0, 228.0], [161.2, 232.0], [162.5, 236.0], [164.5, 240.0],
  [166.8, 244.0], [167.2, 248.0], [168.0, 254.0], [169.5, 262.0],
  [171.0, 270.0], [171.0, 276.0], [169.5, 282.0], [168.2, 288.0],
  [165.0, 294.0], [161.8, 300.0], [159.0, 306.0], [157.0, 312.0],
  [158.0, 316.0],
];

const P1_TORSO_RIGHT = mirrorPose1Points(P1_TORSO_LEFT);

// Curva inferior do busto (under-bust crease)
const P1_BUST_UNDERCREASE: [number, number][] = [
  [167.0, 244.0], [178.0, 249.5], [191.0, 247.5], [206.0, 246.5],
  [221.0, 247.5], [234.0, 249.5], [245.0, 244.0],
];

// Barra inferior da camiseta branca (y=316..325)
const P1_TSHIRT_HEM: [number, number][] = [
  [158.0, 316.0], [169.0, 320.0], [184.0, 323.0], [206.0, 324.5],
  [228.0, 323.0], [243.0, 320.0], [254.0, 316.0],
];

// Ondas do Cabelo Longo Esquerdo nas Costas (y=194..306) — 4 mechas em camadas exatas
const P1_HAIR_BACK_L1_OUTER: [number, number][] = [
  [137.0, 194.0], [132.0, 202.0], [126.0, 210.0], [120.0, 220.0],
  [114.5, 230.0], [109.5, 240.0], [106.5, 250.0], [106.0, 260.0],
  [107.5, 272.0], [112.0, 281.0], [116.0, 288.0],
  [119.5, 276.0], [119.0, 262.0], [121.0, 244.0], [127.0, 226.0],
];

const P1_HAIR_BACK_L2_MID: [number, number][] = [
  [145.5, 196.0], [139.0, 210.0], [133.0, 224.0], [125.0, 238.0],
  [120.5, 254.0], [120.0, 270.0], [122.0, 284.0], [127.5, 296.0],
  [131.5, 284.0], [131.5, 270.0], [135.5, 254.0],
];

const P1_HAIR_BACK_L3_INNER: [number, number][] = [
  [138.0, 250.0], [136.5, 266.0], [137.5, 280.0], [141.0, 291.0],
  [146.5, 300.0], [151.0, 305.0], [154.0, 296.0], [153.0, 276.0], [153.5, 260.0],
];

const P1_HAIR_BACK_L4_CORE: [number, number][] = [
  [153.5, 282.0], [155.5, 296.0], [158.0, 306.0], [162.5, 297.0],
];

// Shorts Branco (Contorno Esquerdo, Contorno Direito, Cós, Braguilha, Bolsos e Barras Dobradas)
const P1_SHORTS_LEFT: [number, number][] = [
  [157.0, 316.0], [155.0, 322.0], [153.0, 330.0], [150.0, 336.0],
  [148.0, 344.0], [146.0, 352.0], [144.0, 360.0], [141.5, 368.0],
  [141.5, 376.0], [142.0, 384.0], [141.2, 392.0],
];

const P1_SHORTS_RIGHT = mirrorPose1Points(P1_SHORTS_LEFT);

const P1_SHORTS_BOTTOM_CUFFS: [number, number][] = [
  [141.2, 392.0], [160.0, 393.0], [182.0, 392.5], [198.0, 391.0],
  [202.0, 376.0], [206.0, 365.0], [210.0, 376.0],
  [214.0, 391.0], [230.0, 392.5], [252.0, 393.0], [270.8, 392.0],
];

const P1_SHORTS_UPPER_CUFF_L: [number, number][] = [
  [141.8, 374.0], [162.0, 379.0], [184.0, 380.0], [201.5, 379.0],
];

const P1_SHORTS_UPPER_CUFF_R = mirrorPose1Points(P1_SHORTS_UPPER_CUFF_L);

const P1_SHORTS_WAISTBAND: [number, number][] = [
  [154.0, 326.0], [178.0, 331.0], [206.0, 332.5], [234.0, 331.0], [258.0, 326.0],
];

const P1_SHORTS_FLY: [number, number][] = [
  [205.0, 332.5], [204.5, 348.0], [206.0, 365.0],
];

const P1_SHORTS_POCKET_L: [number, number][] = [
  [165.0, 328.0], [160.0, 340.0], [151.0, 346.0],
];

const P1_SHORTS_POCKET_R = mirrorPose1Points(P1_SHORTS_POCKET_L);

// Pernas Esquerda e Direita (y=392..636)
const P1_LEG_LEFT_OUTER: [number, number][] = [
  [141.2, 392.0], [140.8, 406.0], [140.0, 418.0], [140.0, 430.0],
  [140.0, 442.0], [140.0, 454.0], [139.0, 466.0], [138.0, 478.0],
  [136.0, 490.0], [132.0, 502.0], [127.0, 514.0], [123.0, 526.0],
  [120.0, 538.0], [118.2, 550.0], [117.5, 562.0], [116.8, 574.0],
  [116.0, 586.0], [115.8, 598.0], [115.0, 610.0], [114.0, 622.0],
  [111.5, 634.0],
];

const P1_LEG_LEFT_INNER: [number, number][] = [
  [197.0, 392.0], [194.0, 406.0], [191.0, 418.0], [187.0, 430.0],
  [184.0, 442.0], [180.0, 454.0], [177.0, 466.0], [175.0, 478.0],
  [172.0, 490.0], [167.0, 502.0], [163.0, 514.0], [161.0, 526.0],
  [159.0, 538.0], [156.0, 550.0], [152.0, 562.0], [148.0, 574.0],
  [144.0, 586.0], [140.0, 598.0], [136.0, 610.0], [134.0, 622.0],
  [132.5, 634.0],
];

const P1_KNEE_LEFT: [number, number][] = [
  [148.0, 474.0], [153.5, 483.5], [161.0, 475.0],
];

// Tênis Esquerdo (Contorno Externo, Colarinho/Lingueta, Cadarços, Biqueira e Solado)
const P1_SNEAKER_LEFT_OUTER: [number, number][] = [
  [111.5, 634.0], [117.0, 630.0], [124.5, 630.5], [132.5, 634.0],
  [133.2, 646.0], [133.8, 658.0], [133.5, 670.0], [128.5, 680.0],
  [123.5, 690.0], [116.0, 695.0], [105.0, 696.0], [96.0, 693.0],
  [92.0, 686.0], [92.5, 676.0], [96.5, 668.0], [101.0, 658.0],
  [104.5, 648.0], [109.5, 640.0], [111.5, 634.0],
];

const P1_SNEAKER_LEFT_SOLE: [number, number][] = [
  [92.2, 684.0], [100.0, 689.0], [114.0, 690.0], [125.0, 684.0], [131.5, 674.0],
];

const P1_SNEAKER_LEFT_TOECAP: [number, number][] = [
  [94.5, 672.0], [105.0, 668.0], [116.5, 670.0], [126.0, 676.0],
];

const P1_SNEAKER_LEFT_LACES_1: [number, number][] = [[107.0, 648.0], [124.0, 650.0]];
const P1_SNEAKER_LEFT_LACES_2: [number, number][] = [[104.0, 656.0], [121.0, 658.0]];
const P1_SNEAKER_LEFT_LACES_3: [number, number][] = [[101.0, 664.0], [118.0, 666.0]];

/**
 * ============================================================================
 * 3. TRAÇOS A LÁPIS GRAFITE 1:1 SÓ NA PRIMEIRA POSE (`ELIANA_PENCIL_STROKES`)
 * ============================================================================
 */
export const ELIANA_PENCIL_STROKES: ElianaPencilStroke[] = [
  // --- ROSTO DA POSE 1 (Essência Facial a Lápis) ---
  {
    id: 'p1_face_vjaw',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.65,
    opacity: 0.94,
    points: [
      [177.8, 127.0], [178.5, 134.0], [180.0, 141.5], [182.8, 148.5],
      [187.2, 154.8], [193.0, 160.0], [199.5, 163.8], [206.0, 165.5],
      [212.5, 163.8], [219.0, 160.0], [224.8, 154.8], [229.2, 148.5],
      [232.0, 141.5], [233.5, 134.0], [234.2, 127.0],
    ],
  },
  {
    id: 'p1_face_cranium_outer',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.7,
    opacity: 0.92,
    points: [
      [160.0, 132.0], [160.8, 120.0], [161.8, 109.0], [164.0, 99.0],
      [167.5, 90.0], [172.5, 82.5], [179.0, 76.5], [187.0, 72.0],
      [196.0, 69.2], [206.0, 68.0], [216.0, 69.2], [225.0, 72.0],
      [233.0, 76.5], [239.5, 82.5], [244.5, 90.0], [248.0, 99.0],
      [250.2, 109.0], [251.2, 120.0], [252.0, 132.0],
    ],
  },
  {
    id: 'p1_face_bang_left',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.55,
    opacity: 0.92,
    points: [
      [202.5, 76.0], [200.0, 95.5], [197.0, 99.5], [194.0, 104.0],
      [190.5, 108.5], [186.5, 113.0], [181.5, 116.2], [178.0, 120.5],
      [176.5, 126.0], [173.0, 134.0], [174.5, 146.0], [177.5, 158.0],
    ],
  },
  {
    id: 'p1_face_bang_right',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.55,
    opacity: 0.92,
    points: [
      [200.0, 95.5], [203.5, 98.5], [207.5, 102.5], [211.5, 106.8],
      [216.0, 111.0], [221.5, 114.2], [227.5, 116.5], [232.0, 120.5],
      [234.5, 126.0], [238.0, 134.0], [236.5, 146.0], [233.5, 158.0],
    ],
  },
  {
    id: 'p1_face_brow_l',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.5,
    opacity: 0.9,
    points: [[195.5, 118.2], [192.5, 117.0], [189.0, 116.2], [185.5, 116.6], [182.0, 118.0]],
  },
  {
    id: 'p1_face_brow_r',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.5,
    opacity: 0.9,
    points: [[216.0, 118.2], [219.0, 117.0], [222.5, 116.2], [226.0, 116.6], [229.5, 118.0]],
  },
  {
    id: 'p1_face_eyelid_l',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.0,
    opacity: 0.8,
    points: [[182.5, 121.2], [186.5, 119.6], [191.5, 119.6], [195.2, 121.0]],
  },
  {
    id: 'p1_face_upper_lash_l',
    pose: 'pose1_face',
    grade: 'contour',
    width: 2.1,
    opacity: 0.96,
    points: [[179.2, 123.6], [180.5, 125.2], [182.5, 123.0], [185.2, 121.6], [188.8, 121.2], [192.2, 121.8], [194.8, 123.2], [196.5, 125.0]],
  },
  {
    id: 'p1_face_lower_lash_l',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.15,
    opacity: 0.84,
    points: [[182.2, 129.8], [185.5, 131.0], [189.2, 131.5], [192.8, 131.0], [195.5, 129.6]],
  },
  {
    id: 'p1_face_iris_l',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.35,
    opacity: 0.9,
    closed: true,
    points: [
      [189.5, 121.6], [193.0, 123.0], [194.4, 126.5], [193.0, 130.0],
      [189.5, 131.3], [186.0, 130.0], [184.6, 126.5], [186.0, 123.0],
    ],
  },
  {
    id: 'p1_face_pupil_l',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.6,
    opacity: 0.94,
    closed: true,
    points: [[189.5, 124.8], [191.2, 126.6], [189.5, 128.4], [187.8, 126.6]],
  },
  {
    id: 'p1_face_catch_l',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.0,
    opacity: 0.86,
    closed: true,
    points: [[185.8, 123.1], [187.0, 124.2], [185.8, 125.3], [184.6, 124.2]],
  },
  {
    id: 'p1_face_eyelid_r',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.0,
    opacity: 0.8,
    points: [[216.2, 121.0], [220.0, 119.6], [225.0, 119.6], [229.0, 121.2]],
  },
  {
    id: 'p1_face_upper_lash_r',
    pose: 'pose1_face',
    grade: 'contour',
    width: 2.1,
    opacity: 0.96,
    points: [[215.0, 125.0], [216.8, 123.2], [219.4, 121.8], [222.8, 121.2], [226.4, 121.6], [229.0, 123.0], [231.0, 125.2], [232.3, 123.6]],
  },
  {
    id: 'p1_face_lower_lash_r',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.15,
    opacity: 0.84,
    points: [[216.0, 129.6], [218.8, 131.0], [222.4, 131.5], [226.0, 131.0], [229.3, 129.8]],
  },
  {
    id: 'p1_face_iris_r',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.35,
    opacity: 0.9,
    closed: true,
    points: [
      [222.0, 121.6], [225.5, 123.0], [226.9, 126.5], [225.5, 130.0],
      [222.0, 131.3], [218.5, 130.0], [217.1, 126.5], [218.5, 123.0],
    ],
  },
  {
    id: 'p1_face_pupil_r',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.6,
    opacity: 0.94,
    closed: true,
    points: [[222.0, 124.8], [223.7, 126.6], [222.0, 128.4], [220.3, 126.6]],
  },
  {
    id: 'p1_face_catch_r',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.0,
    opacity: 0.86,
    closed: true,
    points: [[225.6, 123.1], [226.8, 124.2], [225.6, 125.3], [224.4, 124.2]],
  },
  {
    id: 'p1_face_nose',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.35,
    opacity: 0.88,
    points: [[205.6, 135.5], [205.2, 138.2], [206.0, 140.2], [207.2, 141.0]],
  },
  {
    id: 'p1_face_smile',
    pose: 'pose1_face',
    grade: 'contour',
    width: 1.5,
    opacity: 0.92,
    points: [[198.5, 148.4], [201.2, 149.4], [203.8, 150.1], [206.0, 150.5], [208.2, 150.1], [210.8, 149.4], [213.5, 148.4]],
  },
  {
    id: 'p1_face_lower_lip',
    pose: 'pose1_face',
    grade: 'detail',
    width: 1.05,
    opacity: 0.74,
    points: [[204.2, 153.8], [206.0, 154.1], [207.8, 153.8]],
  },

  // --- CORPO DA POSE 1 (Contorno a Lápis 1:1 Sem Linhas Retas) ---
  // Mãos Esquerda e Direita (5 dedos exatos)
  { id: 'p1_hand_l', pose: 'pose1_body', grade: 'contour', width: 1.5, opacity: 0.94, points: P1_LEFT_HAND_CONTOUR },
  { id: 'p1_hand_r', pose: 'pose1_body', grade: 'contour', width: 1.5, opacity: 0.94, points: mirrorPose1Points(P1_LEFT_HAND_CONTOUR) },

  // Braços Esquerdo e Direito (curva anatômica punho -> antebraço -> cotovelo -> bíceps -> manga)
  { id: 'p1_arm_l_up', pose: 'pose1_body', grade: 'contour', width: 1.6, opacity: 0.94, points: P1_LEFT_ARM_UPPER },
  { id: 'p1_arm_l_lo', pose: 'pose1_body', grade: 'contour', width: 1.6, opacity: 0.94, points: P1_LEFT_ARM_LOWER },
  { id: 'p1_arm_r_up', pose: 'pose1_body', grade: 'contour', width: 1.6, opacity: 0.94, points: mirrorPose1Points(P1_LEFT_ARM_UPPER) },
  { id: 'p1_arm_r_lo', pose: 'pose1_body', grade: 'contour', width: 1.6, opacity: 0.94, points: mirrorPose1Points(P1_LEFT_ARM_LOWER) },

  // Mangas Esquerda e Direita da Camiseta
  { id: 'p1_sleeve_l', pose: 'pose1_body', grade: 'contour', width: 1.55, opacity: 0.92, points: P1_LEFT_SLEEVE_CUFF },
  { id: 'p1_sleeve_r', pose: 'pose1_body', grade: 'contour', width: 1.55, opacity: 0.92, points: mirrorPose1Points(P1_LEFT_SLEEVE_CUFF) },
  { id: 'p1_sleeve_crease_l', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.78, points: P1_LEFT_ARM_CREASE },
  { id: 'p1_sleeve_crease_r', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.78, points: mirrorPose1Points(P1_LEFT_ARM_CREASE) },

  // Mechas Frontais sobre os Ombros
  { id: 'p1_flock_l_out', pose: 'pose1_body', grade: 'contour', width: 1.5, opacity: 0.9, points: P1_LEFT_FRONT_LOCK_OUTER },
  { id: 'p1_flock_l_in', pose: 'pose1_body', grade: 'detail', width: 1.35, opacity: 0.88, points: P1_LEFT_FRONT_LOCK_INNER },
  { id: 'p1_flock_r_out', pose: 'pose1_body', grade: 'contour', width: 1.5, opacity: 0.9, points: mirrorPose1Points(P1_LEFT_FRONT_LOCK_OUTER) },
  { id: 'p1_flock_r_in', pose: 'pose1_body', grade: 'detail', width: 1.35, opacity: 0.88, points: mirrorPose1Points(P1_LEFT_FRONT_LOCK_INNER) },

  // Pescoço e Gola Dupla Canelada
  { id: 'p1_neck_l', pose: 'pose1_body', grade: 'contour', width: 1.45, opacity: 0.9, points: P1_NECK_LEFT },
  { id: 'p1_neck_r', pose: 'pose1_body', grade: 'contour', width: 1.45, opacity: 0.9, points: P1_NECK_RIGHT },
  { id: 'p1_collar_in', pose: 'pose1_body', grade: 'contour', width: 1.5, opacity: 0.92, points: P1_COLLAR_INNER },
  { id: 'p1_collar_out', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: P1_COLLAR_OUTER },

  // Busto (x=161..251), Cintura e Barra da Camiseta
  { id: 'p1_torso_l', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_TORSO_LEFT },
  { id: 'p1_torso_r', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_TORSO_RIGHT },
  { id: 'p1_bust_crease', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.72, points: P1_BUST_UNDERCREASE },
  { id: 'p1_tshirt_hem', pose: 'pose1_body', grade: 'contour', width: 1.55, opacity: 0.92, points: P1_TSHIRT_HEM },

  // Ondas do Cabelo Longo nas Costas (Esquerda e Direita)
  { id: 'p1_hair_l1', pose: 'pose1_body', grade: 'contour', width: 1.55, opacity: 0.9, points: P1_HAIR_BACK_L1_OUTER },
  { id: 'p1_hair_l2', pose: 'pose1_body', grade: 'detail', width: 1.4, opacity: 0.86, points: P1_HAIR_BACK_L2_MID },
  { id: 'p1_hair_l3', pose: 'pose1_body', grade: 'detail', width: 1.4, opacity: 0.86, points: P1_HAIR_BACK_L3_INNER },
  { id: 'p1_hair_l4', pose: 'pose1_body', grade: 'detail', width: 1.3, opacity: 0.84, points: P1_HAIR_BACK_L4_CORE },
  { id: 'p1_hair_r1', pose: 'pose1_body', grade: 'contour', width: 1.55, opacity: 0.9, points: mirrorPose1Points(P1_HAIR_BACK_L1_OUTER) },
  { id: 'p1_hair_r2', pose: 'pose1_body', grade: 'detail', width: 1.4, opacity: 0.86, points: mirrorPose1Points(P1_HAIR_BACK_L2_MID) },
  { id: 'p1_hair_r3', pose: 'pose1_body', grade: 'detail', width: 1.4, opacity: 0.86, points: mirrorPose1Points(P1_HAIR_BACK_L3_INNER) },
  { id: 'p1_hair_r4', pose: 'pose1_body', grade: 'detail', width: 1.3, opacity: 0.84, points: mirrorPose1Points(P1_HAIR_BACK_L4_CORE) },

  // Shorts Branco (Laterais, Cós, Braguilha, Bolsos e Barras Dobradas)
  { id: 'p1_shorts_l', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_SHORTS_LEFT },
  { id: 'p1_shorts_r', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_SHORTS_RIGHT },
  { id: 'p1_shorts_cuffs', pose: 'pose1_body', grade: 'contour', width: 1.6, opacity: 0.92, points: P1_SHORTS_BOTTOM_CUFFS },
  { id: 'p1_shorts_ucuff_l', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: P1_SHORTS_UPPER_CUFF_L },
  { id: 'p1_shorts_ucuff_r', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: P1_SHORTS_UPPER_CUFF_R },
  { id: 'p1_shorts_waist', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.78, points: P1_SHORTS_WAISTBAND },
  { id: 'p1_shorts_fly', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: P1_SHORTS_FLY },
  { id: 'p1_shorts_pock_l', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.78, points: P1_SHORTS_POCKET_L },
  { id: 'p1_shorts_pock_r', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.78, points: P1_SHORTS_POCKET_R },

  // Pernas Esquerda e Direita + Joelhos
  { id: 'p1_leg_l_out', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_LEG_LEFT_OUTER },
  { id: 'p1_leg_l_in', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: P1_LEG_LEFT_INNER },
  { id: 'p1_leg_r_out', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: mirrorPose1Points(P1_LEG_LEFT_OUTER) },
  { id: 'p1_leg_r_in', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.94, points: mirrorPose1Points(P1_LEG_LEFT_INNER) },
  { id: 'p1_knee_l', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.76, points: P1_KNEE_LEFT },
  { id: 'p1_knee_r', pose: 'pose1_body', grade: 'detail', width: 1.15, opacity: 0.76, points: mirrorPose1Points(P1_KNEE_LEFT) },

  // Tênis Esquerdo e Direito
  { id: 'p1_shoe_l_out', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.95, points: P1_SNEAKER_LEFT_OUTER },
  { id: 'p1_shoe_l_sole', pose: 'pose1_body', grade: 'detail', width: 1.3, opacity: 0.86, points: P1_SNEAKER_LEFT_SOLE },
  { id: 'p1_shoe_l_toe', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: P1_SNEAKER_LEFT_TOECAP },
  { id: 'p1_shoe_l_lace1', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: P1_SNEAKER_LEFT_LACES_1 },
  { id: 'p1_shoe_l_lace2', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: P1_SNEAKER_LEFT_LACES_2 },
  { id: 'p1_shoe_l_lace3', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: P1_SNEAKER_LEFT_LACES_3 },

  { id: 'p1_shoe_r_out', pose: 'pose1_body', grade: 'contour', width: 1.65, opacity: 0.95, points: mirrorPose1Points(P1_SNEAKER_LEFT_OUTER) },
  { id: 'p1_shoe_r_sole', pose: 'pose1_body', grade: 'detail', width: 1.3, opacity: 0.86, points: mirrorPose1Points(P1_SNEAKER_LEFT_SOLE) },
  { id: 'p1_shoe_r_toe', pose: 'pose1_body', grade: 'detail', width: 1.2, opacity: 0.82, points: mirrorPose1Points(P1_SNEAKER_LEFT_TOECAP) },
  { id: 'p1_shoe_r_lace1', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: mirrorPose1Points(P1_SNEAKER_LEFT_LACES_1) },
  { id: 'p1_shoe_r_lace2', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: mirrorPose1Points(P1_SNEAKER_LEFT_LACES_2) },
  { id: 'p1_shoe_r_lace3', pose: 'pose1_body', grade: 'detail', width: 1.1, opacity: 0.8, points: mirrorPose1Points(P1_SNEAKER_LEFT_LACES_3) },
];

/**
 * ============================================================================
 * 4. 250 PONTOS DO LANDMARKER NO CORPO DA POSE 1 (`pose1.length === 250`)
 * Somados aos 150 pontos do rosto (`faceDense.length === 150`), totalizam
 * EXATAMENTE 400 PONTOS NA PRIMEIRA POSE (`totalCount === 400`).
 * ============================================================================
 */
function samplePolyline(pts: [number, number][], count: number): [number, number][] {
  if (count <= 0 || pts.length === 0) return [];
  if (count === 1 || pts.length === 1) return [pts[0]];
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(d);
    totalLen += d;
  }
  if (totalLen < 1e-5) return Array.from({ length: count }, () => pts[0]);

  const out: [number, number][] = [];
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * totalLen;
    let acc = 0;
    let chosen: [number, number] = pts[pts.length - 1];
    for (let i = 0; i < segLens.length; i++) {
      const sl = segLens[i];
      if (acc + sl >= target || i === segLens.length - 1) {
        const t = sl > 1e-6 ? Math.max(0, Math.min(1, (target - acc) / sl)) : 0;
        chosen = [
          Number((pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t).toFixed(2)),
          Number((pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t).toFixed(2)),
        ];
        break;
      }
      acc += sl;
    }
    out.push(chosen);
  }
  return out;
}

function buildPose1Body250Landmarks(): ElianaLandmarkPoint3D[] {
  const specs: { prefix: string; label: string; curve: [number, number][]; count: number }[] = [
    // Mãos e 5 dedos (25 esq + 25 dir = 50 pts)
    { prefix: 'p1_hand_l', label: 'Mão & 5 Dedos Esq', curve: P1_LEFT_HAND_CONTOUR, count: 25 },
    { prefix: 'p1_hand_r', label: 'Mão & 5 Dedos Dir', curve: mirrorPose1Points(P1_LEFT_HAND_CONTOUR), count: 25 },
    // Braços superiores e inferiores (20 esq + 20 dir = 40 pts)
    { prefix: 'p1_arm_lu', label: 'Braço Superior Esq', curve: P1_LEFT_ARM_UPPER, count: 10 },
    { prefix: 'p1_arm_ll', label: 'Braço Inferior Esq', curve: P1_LEFT_ARM_LOWER, count: 10 },
    { prefix: 'p1_arm_ru', label: 'Braço Superior Dir', curve: mirrorPose1Points(P1_LEFT_ARM_UPPER), count: 10 },
    { prefix: 'p1_arm_rl', label: 'Braço Inferior Dir', curve: mirrorPose1Points(P1_LEFT_ARM_LOWER), count: 10 },
    // Mangas, Pescoço e Gola (8 + 8 + 4 + 4 + 8 = 32 pts)
    { prefix: 'p1_slv_l', label: 'Manga Esq', curve: P1_LEFT_SLEEVE_CUFF, count: 8 },
    { prefix: 'p1_slv_r', label: 'Manga Dir', curve: mirrorPose1Points(P1_LEFT_SLEEVE_CUFF), count: 8 },
    { prefix: 'p1_nck_l', label: 'Pescoço Esq', curve: P1_NECK_LEFT, count: 4 },
    { prefix: 'p1_nck_r', label: 'Pescoço Dir', curve: P1_NECK_RIGHT, count: 4 },
    { prefix: 'p1_col', label: 'Gola Camiseta', curve: P1_COLLAR_INNER, count: 8 },
    // Mechas frontais e ondas do cabelo na Pose 1 (18 esq + 18 dir = 36 pts)
    { prefix: 'p1_flk_l', label: 'Mecha Frontal Ombro Esq', curve: P1_LEFT_FRONT_LOCK_OUTER, count: 6 },
    { prefix: 'p1_flk_r', label: 'Mecha Frontal Ombro Dir', curve: mirrorPose1Points(P1_LEFT_FRONT_LOCK_OUTER), count: 6 },
    { prefix: 'p1_hw1_l', label: 'Onda Externa Cabelo Esq', curve: P1_HAIR_BACK_L1_OUTER, count: 7 },
    { prefix: 'p1_hw2_l', label: 'Onda Média Cabelo Esq', curve: P1_HAIR_BACK_L2_MID, count: 5 },
    { prefix: 'p1_hw1_r', label: 'Onda Externa Cabelo Dir', curve: mirrorPose1Points(P1_HAIR_BACK_L1_OUTER), count: 7 },
    { prefix: 'p1_hw2_r', label: 'Onda Média Cabelo Dir', curve: mirrorPose1Points(P1_HAIR_BACK_L2_MID), count: 5 },
    // Tronco / Busto / Cintura / Barra da Camiseta (10 + 10 + 6 = 26 pts)
    { prefix: 'p1_tor_l', label: 'Curva Busto & Cintura Esq', curve: P1_TORSO_LEFT, count: 10 },
    { prefix: 'p1_tor_r', label: 'Curva Busto & Cintura Dir', curve: P1_TORSO_RIGHT, count: 10 },
    { prefix: 'p1_hem', label: 'Barra da Camiseta', curve: P1_TSHIRT_HEM, count: 6 },
    // Shorts Branco (7 + 7 + 8 = 22 pts)
    { prefix: 'p1_sht_l', label: 'Lateral Shorts Esq', curve: P1_SHORTS_LEFT, count: 7 },
    { prefix: 'p1_sht_r', label: 'Lateral Shorts Dir', curve: P1_SHORTS_RIGHT, count: 7 },
    { prefix: 'p1_sht_c', label: 'Barra Dobrada Shorts', curve: P1_SHORTS_BOTTOM_CUFFS, count: 8 },
    // Pernas Esquerda e Direita (12 + 12 = 24 pts)
    { prefix: 'p1_leg_lo', label: 'Perna Externa Esq', curve: P1_LEG_LEFT_OUTER, count: 6 },
    { prefix: 'p1_leg_li', label: 'Perna Interna Esq', curve: P1_LEG_LEFT_INNER, count: 6 },
    { prefix: 'p1_leg_ro', label: 'Perna Externa Dir', curve: mirrorPose1Points(P1_LEG_LEFT_OUTER), count: 6 },
    { prefix: 'p1_leg_ri', label: 'Perna Interna Dir', curve: mirrorPose1Points(P1_LEG_LEFT_INNER), count: 6 },
    // Tênis Esquerdo e Direito (10 + 10 = 20 pts)
    { prefix: 'p1_sho_l', label: 'Contorno Tênis Esq', curve: P1_SNEAKER_LEFT_OUTER, count: 10 },
    { prefix: 'p1_sho_r', label: 'Contorno Tênis Dir', curve: mirrorPose1Points(P1_SNEAKER_LEFT_OUTER), count: 10 },
  ];
  // Soma: 50 + 40 + 32 + 36 + 26 + 22 + 24 + 20 = 250 pontos exatos!

  const result: ElianaLandmarkPoint3D[] = [];
  for (const spec of specs) {
    const sampled = samplePolyline(spec.curve, spec.count);
    for (let i = 0; i < sampled.length; i++) {
      result.push(
        makePt(
          `${spec.prefix}_${i + 1}`,
          `${spec.label} #${i + 1}`,
          'pose1',
          sampled[i][0],
          sampled[i][1],
        ),
      );
    }
  }
  return result;
}

export function buildElianaV3Landmarker(): ElianaV3LandmarkerResult {
  const faceDense = buildFace150Landmarks(); // 150 pts só no rosto da Pose 1
  const pose1 = buildPose1Body250Landmarks(); // 250 pts no corpo da Pose 1

  const landmarks: ElianaLandmarkPoint3D[] = [...faceDense, ...pose1];

  const counts: Record<ElianaLandmarkCategory, number> = {
    faceDense: faceDense.length, // 150
    pose1: pose1.length,         // 250
    sideProfile: 0,
    royalStyle: 0,
  };

  return {
    sheetWidth: ELIANA_SHEET_W,
    sheetHeight: ELIANA_SHEET_H,
    landmarks,
    counts,
    totalCount: landmarks.length, // EXATAMENTE 400 PONTOS NA PRIMEIRA POSE!
  };
}

export const buildElianaV3LandmarkerData = buildElianaV3Landmarker;

export const ELIANA_V3_LANDMARKS = buildElianaV3Landmarker();

export const ELIANA_FACE_WIREFRAME_TRIANGLES: [number, number, number][] =
  buildFace150WireframeTriangles(
    ELIANA_V3_LANDMARKS.landmarks.filter((p) => p.category === 'faceDense'),
  );

export const ELIANA_ROYAL_STYLE_SWATCHES: { id: string; label: string; hex: string }[] = [
  { id: 'face_150', label: 'Landmarker Rosto (150 pts)', hex: '#0284c7' },
  { id: 'face_wireframe', label: 'Wireframe Facial (ON)', hex: '#38bdf8' },
  { id: 'pose1_250', label: 'Landmarker Corpo Pose 1 (250 pts)', hex: '#0d9488' },
  { id: 'total_400', label: 'Total Pose 1 (400 pts)', hex: '#0369a1' },
  { id: 'graphite_4b', label: 'Contorno Lápis 4B (Pose 1)', hex: '#1e1b18' },
  { id: 'papel_vegetal', label: 'Papel Vegetal Translúcido', hex: '#f7f3eb' },
];
