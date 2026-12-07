/**
 * Landmarker Anatômico Facial & Craniano (`genshinFaceLandmarker.ts`)
 * para a personagem Genshin Impact (Vista Frontal 0° + Profundidade 3D Frontal Oca).
 *
 * Resolve a captura anatômica estruturada do rosto e do crânio careca (106 landmarks):
 *  - Calota craniana oval completa (onde o cabelo foi recortado), testa, glabela e têmporas.
 *  - Orelhas anatômicas esquerda e direita.
 *  - Sobrancelhas completas reconstruídas.
 *  - Órbitas oculares, pálpebras superiores/inferiores e íris âmbar-douradas.
 *  - Pirâmide nasal (raiz, ponte, ponta arrebitada, asas nasais e sombra triangular).
 *  - Boca articulada (arco do cupido, lábio superior, comissuras, fenda oral, lábio inferior e sulco mentolabial).
 *  - Planos zigomáticos (maçãs do rosto com blush), linha mandibular e queixo em V.
 *
 * Gera uma malha triangular anatômica limpa e simétrica (zero linhas caóticas cruzando o rosto)
 * conectando diretamente os landmarks faciais.
 */

export type GenshinFaceLandmarkZone =
  | 'cranium'
  | 'ear'
  | 'brow'
  | 'eye'
  | 'nose'
  | 'mouth'
  | 'cheek'
  | 'silhouette';

export interface GenshinFaceLandmark {
  id: string;
  zone: GenshinFaceLandmarkZone;
  /** Coordenada X no canvas frontal 1200×1600 (centro em x = 600) */
  x: number;
  /** Coordenada Y no canvas frontal 1200×1600 */
  y: number;
}

export interface LandmarkFaceTriangleSpec {
  ids: [string, string, string];
  color: string;
  role: 'base' | 'shade' | 'innerLine' | 'outerLine';
  biasZ?: number;
}

export const GENSHIN_LANDMARK_ZONE_COLORS: Record<GenshinFaceLandmarkZone, string> = {
  cranium: '#f472b6',
  ear: '#fb923c',
  brow: '#34d399',
  eye: '#38bdf8',
  nose: '#fbbf24',
  mouth: '#fb7185',
  cheek: '#f9a8d4',
  silhouette: '#a78bfa',
};

/**
 * 92 Landmarks anatômicos estruturais + traços vetoriais do rosto e crânio careca.
 */
export const GENSHIN_FACE_LANDMARKS: GenshinFaceLandmark[] = [
  // 1. Calota Craniana Superior & Arco Parietal (onde o cabelo foi recortado)
  { id: 'crown_mid', zone: 'cranium', x: 600.0, y: 165.0 },
  { id: 'crown_L1', zone: 'cranium', x: 572.0, y: 168.5 },
  { id: 'crown_R1', zone: 'cranium', x: 628.0, y: 168.5 },
  { id: 'crown_L2', zone: 'cranium', x: 547.0, y: 181.0 },
  { id: 'crown_R2', zone: 'cranium', x: 653.0, y: 181.0 },
  { id: 'parietal_L', zone: 'cranium', x: 530.5, y: 205.0 },
  { id: 'parietal_R', zone: 'cranium', x: 669.5, y: 205.0 },
  { id: 'temple_top_L', zone: 'cranium', x: 524.0, y: 238.0 },
  { id: 'temple_top_R', zone: 'cranium', x: 676.0, y: 238.0 },
  { id: 'temple_mid_L', zone: 'cranium', x: 526.5, y: 274.0 },
  { id: 'temple_mid_R', zone: 'cranium', x: 673.5, y: 274.0 },

  // 2. Domo da Testa & Glabela
  { id: 'forehead_top_mid', zone: 'cranium', x: 600.0, y: 198.0 },
  { id: 'forehead_top_L', zone: 'cranium', x: 568.0, y: 202.0 },
  { id: 'forehead_top_R', zone: 'cranium', x: 632.0, y: 202.0 },
  { id: 'forehead_lat_L', zone: 'cranium', x: 542.0, y: 218.0 },
  { id: 'forehead_lat_R', zone: 'cranium', x: 658.0, y: 218.0 },
  { id: 'forehead_mid', zone: 'cranium', x: 600.0, y: 232.0 },
  { id: 'forehead_L', zone: 'cranium', x: 566.0, y: 234.0 },
  { id: 'forehead_R', zone: 'cranium', x: 634.0, y: 234.0 },
  { id: 'temple_inner_L', zone: 'cranium', x: 539.0, y: 248.0 },
  { id: 'temple_inner_R', zone: 'cranium', x: 661.0, y: 248.0 },
  { id: 'glabella', zone: 'brow', x: 600.0, y: 263.0 },

  // 3. Sobrancelhas Reconstruídas
  { id: 'brow_in_L', zone: 'brow', x: 578.0, y: 266.0 },
  { id: 'brow_arch_L', zone: 'brow', x: 558.0, y: 259.5 },
  { id: 'brow_out_L', zone: 'brow', x: 540.0, y: 267.0 },
  { id: 'brow_in_R', zone: 'brow', x: 622.0, y: 266.0 },
  { id: 'brow_arch_R', zone: 'brow', x: 642.0, y: 259.5 },
  { id: 'brow_out_R', zone: 'brow', x: 660.0, y: 267.0 },

  // 4. Órbitas Oculares (Esquerda e Direita)
  { id: 'eye_in_L', zone: 'eye', x: 580.0, y: 290.0 },
  { id: 'eye_top_L', zone: 'eye', x: 561.0, y: 277.0 },
  { id: 'eye_out_L', zone: 'eye', x: 540.0, y: 288.0 },
  { id: 'eye_bot_L', zone: 'eye', x: 561.0, y: 301.5 },
  { id: 'eye_center_L', zone: 'eye', x: 562.0, y: 289.5 },
  { id: 'eye_in_R', zone: 'eye', x: 620.0, y: 290.0 },
  { id: 'eye_top_R', zone: 'eye', x: 639.0, y: 277.0 },
  { id: 'eye_out_R', zone: 'eye', x: 660.0, y: 288.0 },
  { id: 'eye_bot_R', zone: 'eye', x: 639.0, y: 301.5 },
  { id: 'eye_center_R', zone: 'eye', x: 638.0, y: 289.5 },

  // 5. Orelhas Anatômicas
  { id: 'ear_top_L', zone: 'ear', x: 527.0, y: 276.0 },
  { id: 'ear_out_L', zone: 'ear', x: 519.5, y: 292.0 },
  { id: 'ear_low_L', zone: 'ear', x: 523.0, y: 311.0 },
  { id: 'ear_lobe_L', zone: 'ear', x: 533.0, y: 320.5 },
  { id: 'ear_top_R', zone: 'ear', x: 673.0, y: 276.0 },
  { id: 'ear_out_R', zone: 'ear', x: 680.5, y: 292.0 },
  { id: 'ear_low_R', zone: 'ear', x: 677.0, y: 311.0 },
  { id: 'ear_lobe_R', zone: 'ear', x: 667.0, y: 320.5 },

  // 6. Pirâmide Nasal
  { id: 'nose_root', zone: 'nose', x: 600.0, y: 286.0 },
  { id: 'nose_bridge', zone: 'nose', x: 600.0, y: 303.0 },
  { id: 'nose_bridge_L', zone: 'nose', x: 593.0, y: 303.0 },
  { id: 'nose_bridge_R', zone: 'nose', x: 607.0, y: 303.0 },
  { id: 'nose_tip', zone: 'nose', x: 600.0, y: 318.5 },
  { id: 'nose_alar_L', zone: 'nose', x: 593.5, y: 319.5 },
  { id: 'nose_alar_R', zone: 'nose', x: 606.5, y: 319.5 },
  { id: 'subnasale', zone: 'nose', x: 600.0, y: 324.5 },

  // 7. Maçãs do Rosto (Zigomático) & Bochechas
  { id: 'cheek_out_L', zone: 'silhouette', x: 531.0, y: 302.0 },
  { id: 'cheek_out_R', zone: 'silhouette', x: 669.0, y: 302.0 },
  { id: 'cheek_mid_L', zone: 'cheek', x: 562.0, y: 315.0 },
  { id: 'cheek_mid_R', zone: 'cheek', x: 638.0, y: 315.0 },
  { id: 'cheek_low_L', zone: 'cheek', x: 568.0, y: 333.0 },
  { id: 'cheek_low_R', zone: 'cheek', x: 632.0, y: 333.0 },

  // 8. Lábios & Comissuras Orais
  { id: 'lip_up_mid', zone: 'mouth', x: 600.0, y: 335.2 },
  { id: 'lip_up_L', zone: 'mouth', x: 594.0, y: 335.0 },
  { id: 'lip_up_R', zone: 'mouth', x: 606.0, y: 335.0 },
  { id: 'mouth_corner_L', zone: 'mouth', x: 588.5, y: 339.0 },
  { id: 'mouth_seam_mid', zone: 'mouth', x: 600.0, y: 339.8 },
  { id: 'mouth_corner_R', zone: 'mouth', x: 611.5, y: 339.0 },
  { id: 'lip_low_L', zone: 'mouth', x: 594.0, y: 343.5 },
  { id: 'lip_low_mid', zone: 'mouth', x: 600.0, y: 344.2 },
  { id: 'lip_low_R', zone: 'mouth', x: 606.0, y: 343.5 },
  { id: 'mentolabial', zone: 'mouth', x: 600.0, y: 351.0 },

  // 9. Contorno Mandibular & Queixo em V
  { id: 'jaw_high_L', zone: 'silhouette', x: 536.0, y: 324.0 },
  { id: 'jaw_high_R', zone: 'silhouette', x: 664.0, y: 324.0 },
  { id: 'jaw_angle_L', zone: 'silhouette', x: 546.0, y: 342.0 },
  { id: 'jaw_angle_R', zone: 'silhouette', x: 654.0, y: 342.0 },
  { id: 'jaw_low_L', zone: 'silhouette', x: 569.0, y: 356.5 },
  { id: 'jaw_low_R', zone: 'silhouette', x: 631.0, y: 356.5 },
  { id: 'chin_L', zone: 'silhouette', x: 588.0, y: 365.5 },
  { id: 'chin_tip', zone: 'silhouette', x: 600.0, y: 368.5 },
  { id: 'chin_R', zone: 'silhouette', x: 612.0, y: 365.5 },
];

const BASE_SKIN = '#fde2cf';
const SOFT_SHADE = '#f6d0ba';
const EAR_SHADE = '#e7b097';
const BLUSH_SHADE = '#f9cbc6';

/**
 * Rede topológica de triângulos anatômicos conectando os landmarks do crânio e rosto.
 * Zero sobreposição, zero triângulos longos caóticos atravessando o rosto.
 */
export const LANDMARK_FACE_TRIANGLES: LandmarkFaceTriangleSpec[] = [
  // --- 1. Calota Craniana Superior (Top Vault) ---
  { ids: ['crown_mid', 'crown_L1', 'forehead_top_mid'], color: BASE_SKIN, role: 'base' },
  { ids: ['crown_L1', 'forehead_top_L', 'forehead_top_mid'], color: BASE_SKIN, role: 'base' },
  { ids: ['crown_mid', 'forehead_top_mid', 'crown_R1'], color: BASE_SKIN, role: 'base' },
  { ids: ['crown_R1', 'forehead_top_mid', 'forehead_top_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['crown_L1', 'crown_L2', 'forehead_top_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['crown_L2', 'forehead_lat_L', 'forehead_top_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['crown_R1', 'forehead_top_R', 'crown_R2'], color: SOFT_SHADE, role: 'base' },
  { ids: ['crown_R2', 'forehead_top_R', 'forehead_lat_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['crown_L2', 'parietal_L', 'forehead_lat_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['parietal_L', 'temple_top_L', 'forehead_lat_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['crown_R2', 'forehead_lat_R', 'parietal_R'], color: SOFT_SHADE, role: 'base' },
  { ids: ['parietal_R', 'forehead_lat_R', 'temple_top_R'], color: SOFT_SHADE, role: 'base' },

  // --- 2. Testa & Têmporas ---
  { ids: ['forehead_top_mid', 'forehead_top_L', 'forehead_mid'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_top_L', 'forehead_L', 'forehead_mid'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_top_mid', 'forehead_mid', 'forehead_top_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_top_R', 'forehead_mid', 'forehead_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['forehead_top_L', 'forehead_lat_L', 'forehead_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_lat_L', 'temple_inner_L', 'forehead_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_top_R', 'forehead_R', 'forehead_lat_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_lat_R', 'forehead_R', 'temple_inner_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['temple_top_L', 'temple_mid_L', 'temple_inner_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['temple_top_L', 'temple_inner_L', 'forehead_lat_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['temple_top_R', 'temple_inner_R', 'temple_mid_R'], color: SOFT_SHADE, role: 'base' },
  { ids: ['temple_top_R', 'forehead_lat_R', 'temple_inner_R'], color: SOFT_SHADE, role: 'base' },

  // --- 3. Região Supraorbital & Sobrancelhas ---
  { ids: ['forehead_mid', 'forehead_L', 'glabella'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_L', 'brow_in_L', 'glabella'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_mid', 'glabella', 'forehead_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_R', 'glabella', 'brow_in_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['forehead_L', 'brow_arch_L', 'brow_in_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_L', 'temple_inner_L', 'brow_arch_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_inner_L', 'brow_out_L', 'brow_arch_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_inner_L', 'temple_mid_L', 'brow_out_L'], color: SOFT_SHADE, role: 'base' },

  { ids: ['forehead_R', 'brow_in_R', 'brow_arch_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['forehead_R', 'brow_arch_R', 'temple_inner_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_inner_R', 'brow_arch_R', 'brow_out_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_inner_R', 'brow_out_R', 'temple_mid_R'], color: SOFT_SHADE, role: 'base' },

  // --- 4. Glabela, Raiz Nasal & Pálpebras Superiores ---
  { ids: ['glabella', 'brow_in_L', 'nose_root'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_in_L', 'eye_in_L', 'nose_root'], color: BASE_SKIN, role: 'base' },
  { ids: ['glabella', 'nose_root', 'brow_in_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_in_R', 'nose_root', 'eye_in_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['brow_in_L', 'brow_arch_L', 'eye_top_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_in_L', 'eye_top_L', 'eye_in_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_arch_L', 'brow_out_L', 'eye_top_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_out_L', 'eye_out_L', 'eye_top_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_mid_L', 'cheek_out_L', 'eye_out_L'], color: SOFT_SHADE, role: 'base' },
  { ids: ['temple_mid_L', 'eye_out_L', 'brow_out_L'], color: SOFT_SHADE, role: 'base' },

  { ids: ['brow_in_R', 'eye_top_R', 'brow_arch_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_in_R', 'eye_in_R', 'eye_top_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_arch_R', 'eye_top_R', 'brow_out_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['brow_out_R', 'eye_top_R', 'eye_out_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['temple_mid_R', 'eye_out_R', 'cheek_out_R'], color: SOFT_SHADE, role: 'base' },
  { ids: ['temple_mid_R', 'brow_out_R', 'eye_out_R'], color: SOFT_SHADE, role: 'base' },

  // --- 5. Fundo das Órbitas Oculares (sob a camada `eyes`) ---
  { ids: ['eye_in_L', 'eye_top_L', 'eye_center_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_top_L', 'eye_out_L', 'eye_center_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_out_L', 'eye_bot_L', 'eye_center_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_bot_L', 'eye_in_L', 'eye_center_L'], color: BASE_SKIN, role: 'base' },

  { ids: ['eye_in_R', 'eye_center_R', 'eye_top_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_top_R', 'eye_center_R', 'eye_out_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_out_R', 'eye_center_R', 'eye_bot_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_bot_R', 'eye_center_R', 'eye_in_R'], color: BASE_SKIN, role: 'base' },

  // --- 6. Orelhas Esquerda & Direita ---
  { ids: ['ear_top_L', 'ear_out_L', 'cheek_out_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['ear_out_L', 'ear_low_L', 'cheek_out_L'], color: EAR_SHADE, role: 'base' },
  { ids: ['ear_low_L', 'ear_lobe_L', 'jaw_high_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['ear_low_L', 'jaw_high_L', 'cheek_out_L'], color: EAR_SHADE, role: 'base' },

  { ids: ['ear_top_R', 'cheek_out_R', 'ear_out_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['ear_out_R', 'cheek_out_R', 'ear_low_R'], color: EAR_SHADE, role: 'base' },
  { ids: ['ear_low_R', 'jaw_high_R', 'ear_lobe_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['ear_low_R', 'cheek_out_R', 'jaw_high_R'], color: EAR_SHADE, role: 'base' },

  // --- 7. Pirâmide Nasal & Planos Infraorbitais / Maçãs do Rosto ---
  { ids: ['nose_root', 'eye_in_L', 'nose_bridge_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_root', 'nose_bridge_L', 'nose_bridge'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_root', 'nose_bridge', 'nose_bridge_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_root', 'nose_bridge_R', 'eye_in_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['eye_in_L', 'eye_bot_L', 'nose_bridge_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_bot_L', 'cheek_mid_L', 'nose_bridge_L'], color: BLUSH_SHADE, role: 'base' },
  { ids: ['eye_bot_L', 'eye_out_L', 'cheek_mid_L'], color: BLUSH_SHADE, role: 'base' },
  { ids: ['eye_out_L', 'cheek_out_L', 'cheek_mid_L'], color: BASE_SKIN, role: 'base' },

  { ids: ['eye_in_R', 'nose_bridge_R', 'eye_bot_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['eye_bot_R', 'nose_bridge_R', 'cheek_mid_R'], color: BLUSH_SHADE, role: 'base' },
  { ids: ['eye_bot_R', 'cheek_mid_R', 'eye_out_R'], color: BLUSH_SHADE, role: 'base' },
  { ids: ['eye_out_R', 'cheek_mid_R', 'cheek_out_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['nose_bridge', 'nose_bridge_L', 'nose_tip'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_bridge_L', 'nose_alar_L', 'nose_tip'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_bridge', 'nose_tip', 'nose_bridge_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_bridge_R', 'nose_tip', 'nose_alar_R'], color: '#e8b49b', role: 'base' },

  { ids: ['nose_bridge_L', 'cheek_mid_L', 'nose_alar_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_bridge_R', 'nose_alar_R', 'cheek_mid_R'], color: BASE_SKIN, role: 'base' },

  // --- 8. Bochechas Inferiores, Filtro & Lábio Superior ---
  { ids: ['cheek_out_L', 'jaw_high_L', 'cheek_mid_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_high_L', 'jaw_angle_L', 'cheek_low_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_high_L', 'cheek_low_L', 'cheek_mid_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['cheek_mid_L', 'cheek_low_L', 'nose_alar_L'], color: BASE_SKIN, role: 'base' },

  { ids: ['cheek_out_R', 'cheek_mid_R', 'jaw_high_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_high_R', 'cheek_low_R', 'jaw_angle_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_high_R', 'cheek_mid_R', 'cheek_low_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['cheek_mid_R', 'nose_alar_R', 'cheek_low_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['nose_tip', 'nose_alar_L', 'subnasale'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_tip', 'subnasale', 'nose_alar_R'], color: '#e6ae95', role: 'base' },
  { ids: ['nose_alar_L', 'lip_up_L', 'subnasale'], color: BASE_SKIN, role: 'base' },
  { ids: ['subnasale', 'lip_up_L', 'lip_up_mid'], color: BASE_SKIN, role: 'base' },
  { ids: ['subnasale', 'lip_up_mid', 'lip_up_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_alar_R', 'subnasale', 'lip_up_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['nose_alar_L', 'cheek_low_L', 'mouth_corner_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_alar_L', 'mouth_corner_L', 'lip_up_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_alar_R', 'lip_up_R', 'mouth_corner_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['nose_alar_R', 'mouth_corner_R', 'cheek_low_R'], color: BASE_SKIN, role: 'base' },

  // --- 9. Lábios Superior e Inferior ---
  { ids: ['lip_up_L', 'mouth_corner_L', 'mouth_seam_mid'], color: '#f7cbb6', role: 'base' },
  { ids: ['lip_up_L', 'mouth_seam_mid', 'lip_up_mid'], color: '#f7cbb6', role: 'base' },
  { ids: ['lip_up_mid', 'mouth_seam_mid', 'lip_up_R'], color: '#f7cbb6', role: 'base' },
  { ids: ['lip_up_R', 'mouth_seam_mid', 'mouth_corner_R'], color: '#f7cbb6', role: 'base' },

  { ids: ['mouth_corner_L', 'lip_low_L', 'mouth_seam_mid'], color: '#f4bfa8', role: 'base' },
  { ids: ['mouth_seam_mid', 'lip_low_L', 'lip_low_mid'], color: '#f4bfa8', role: 'base' },
  { ids: ['mouth_seam_mid', 'lip_low_mid', 'lip_low_R'], color: '#f4bfa8', role: 'base' },
  { ids: ['mouth_seam_mid', 'lip_low_R', 'mouth_corner_R'], color: '#f4bfa8', role: 'base' },

  // --- 10. Mandíbula Inferior, Sulco Mentolabial & Queixo em V ---
  { ids: ['cheek_low_L', 'jaw_angle_L', 'mouth_corner_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_angle_L', 'jaw_low_L', 'mouth_corner_L'], color: BASE_SKIN, role: 'base' },
  { ids: ['mouth_corner_L', 'jaw_low_L', 'lip_low_L'], color: BASE_SKIN, role: 'base' },

  { ids: ['cheek_low_R', 'mouth_corner_R', 'jaw_angle_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_angle_R', 'mouth_corner_R', 'jaw_low_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['mouth_corner_R', 'lip_low_R', 'jaw_low_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['lip_low_L', 'jaw_low_L', 'mentolabial'], color: BASE_SKIN, role: 'base' },
  { ids: ['lip_low_L', 'mentolabial', 'lip_low_mid'], color: '#e6ae96', role: 'base' },
  { ids: ['lip_low_mid', 'mentolabial', 'lip_low_R'], color: '#e6ae96', role: 'base' },
  { ids: ['lip_low_R', 'mentolabial', 'jaw_low_R'], color: BASE_SKIN, role: 'base' },

  { ids: ['jaw_low_L', 'chin_L', 'mentolabial'], color: BASE_SKIN, role: 'base' },
  { ids: ['mentolabial', 'chin_L', 'chin_tip'], color: BASE_SKIN, role: 'base' },
  { ids: ['mentolabial', 'chin_tip', 'chin_R'], color: BASE_SKIN, role: 'base' },
  { ids: ['jaw_low_R', 'mentolabial', 'chin_R'], color: BASE_SKIN, role: 'base' },
];

/**
 * Arestas anatômicas de captura do Landmarker (para visualização do overlay do Landmarker 2D/3D).
 */
export const GENSHIN_LANDMARK_WIRE_CHAINS: string[][] = [
  // Contorno do crânio e mandíbula
  [
    'crown_mid',
    'crown_L1',
    'crown_L2',
    'parietal_L',
    'temple_top_L',
    'temple_mid_L',
    'cheek_out_L',
    'jaw_high_L',
    'jaw_angle_L',
    'jaw_low_L',
    'chin_L',
    'chin_tip',
    'chin_R',
    'jaw_low_R',
    'jaw_angle_R',
    'jaw_high_R',
    'cheek_out_R',
    'temple_mid_R',
    'temple_top_R',
    'parietal_R',
    'crown_R2',
    'crown_R1',
    'crown_mid',
  ],
  // Arco frontal da testa
  ['temple_inner_L', 'forehead_lat_L', 'forehead_top_L', 'forehead_top_mid', 'forehead_top_R', 'forehead_lat_R', 'temple_inner_R'],
  // Sobrancelhas
  ['brow_in_L', 'brow_arch_L', 'brow_out_L'],
  ['brow_in_R', 'brow_arch_R', 'brow_out_R'],
  // Órbitas oculares
  ['eye_in_L', 'eye_top_L', 'eye_out_L', 'eye_bot_L', 'eye_in_L'],
  ['eye_in_R', 'eye_top_R', 'eye_out_R', 'eye_bot_R', 'eye_in_R'],
  // Eixo central e pirâmide nasal
  ['crown_mid', 'forehead_top_mid', 'forehead_mid', 'glabella', 'nose_root', 'nose_bridge', 'nose_tip', 'subnasale', 'lip_up_mid', 'mouth_seam_mid', 'lip_low_mid', 'mentolabial', 'chin_tip'],
  ['nose_bridge_L', 'nose_alar_L', 'nose_tip', 'nose_alar_R', 'nose_bridge_R'],
  // Lábios
  ['mouth_corner_L', 'lip_up_L', 'lip_up_mid', 'lip_up_R', 'mouth_corner_R', 'lip_low_R', 'lip_low_mid', 'lip_low_L', 'mouth_corner_L'],
  ['mouth_corner_L', 'mouth_seam_mid', 'mouth_corner_R'],
];
