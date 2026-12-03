/**
 * Hair Landmark Points (2D Cage) & Front Scanning Utilities
 * Allows the user to place and adjust landmark points on the reference portrait
 * to capture the haircut silhouette (crown, volume, bangs sweep, and bob tips).
 */

export interface HairLandmark2D {
  id: string;
  label: string;
  zone: 'crown' | 'silhouette' | 'bangs' | 'bobTip' | 'root';
  u: number; // 0..1 horizontal normalized (0 = left, 1 = right)
  v: number; // 0..1 vertical normalized (0 = top, 1 = bottom)
  sym?: boolean; // if true, point is anchored on center axis (u = 0.500)
}

export interface HairGuidePathV2 {
  id: string;
  zone: 'silhouette' | 'bangs' | 'crown';
  ids: string[];
  closed?: boolean;
}

/**
 * Default 20 hair landmark points configured to match the platinum silver bob cut
 * in the single anime front portrait (single_anime_face_front_2k_1796244948606.jpg).
 */
export const DEFAULT_HAIR_LANDMARKS_V2: HairLandmark2D[] = [
  // --- Outer Crown & Silhouette ---
  { id: 'hairCrownApex', label: 'Ápice da Cabeça (Topo)', zone: 'crown', u: 0.505, v: 0.042, sym: true },
  { id: 'hairCrownHighRight', label: 'Topo Curva Dir', zone: 'crown', u: 0.635, v: 0.088 },
  { id: 'hairCrownSideRight', label: 'Silhueta Alta Dir', zone: 'silhouette', u: 0.735, v: 0.175 },
  { id: 'hairVolumeMidRight', label: 'Volume Lateral Dir', zone: 'silhouette', u: 0.798, v: 0.355 },
  { id: 'hairVolumeLowRight', label: 'Volume Baixo Dir', zone: 'silhouette', u: 0.808, v: 0.565 },
  { id: 'hairBobTipRight', label: 'Ponta Chanel Dir', zone: 'bobTip', u: 0.745, v: 0.722 },
  { id: 'hairNeckInnerRight', label: 'Contorno Nuca Dir', zone: 'silhouette', u: 0.665, v: 0.736 },

  { id: 'hairCrownHighLeft', label: 'Topo Curva Esq', zone: 'crown', u: 0.375, v: 0.072 },
  { id: 'hairCrownSideLeft', label: 'Silhueta Alta Esq', zone: 'silhouette', u: 0.278, v: 0.165 },
  { id: 'hairVolumeMidLeft', label: 'Volume Lateral Esq', zone: 'silhouette', u: 0.212, v: 0.355 },
  { id: 'hairVolumeLowLeft', label: 'Volume Baixo Esq', zone: 'silhouette', u: 0.194, v: 0.565 },
  { id: 'hairBobTipLeft', label: 'Ponta Chanel Esq', zone: 'bobTip', u: 0.258, v: 0.722 },
  { id: 'hairNeckInnerLeft', label: 'Contorno Nuca Esq', zone: 'silhouette', u: 0.336, v: 0.736 },

  // --- Bangs & Front Sweeping Locks ---
  { id: 'hairPartRoot', label: 'Divisão / Raiz da Franja', zone: 'bangs', u: 0.422, v: 0.145 },
  { id: 'hairForeheadRoot', label: 'Raiz da Testa', zone: 'root', u: 0.452, v: 0.212 },
  { id: 'hairBangsArchMid', label: 'Curva da Franja', zone: 'bangs', u: 0.515, v: 0.268 },
  { id: 'hairBangsTipCenter', label: 'Ponta Franja Central', zone: 'bangs', u: 0.585, v: 0.338 },
  { id: 'hairBangsTipRight', label: 'Ponta Franja Dir', zone: 'bangs', u: 0.668, v: 0.395 },
  { id: 'hairSideLockCheekRight', label: 'Mecha Têmpora Dir', zone: 'bangs', u: 0.728, v: 0.415 },
  { id: 'hairBangsTipLeft', label: 'Ponta Franja Esq', zone: 'bangs', u: 0.342, v: 0.258 },
  { id: 'hairSideLockCheekLeft', label: 'Mecha Têmpora Esq', zone: 'bangs', u: 0.278, v: 0.398 },
];

/**
 * Connecting guide lines for SVG display in the reference image overlay.
 */
export const HAIR_GUIDE_PATHS_V2: HairGuidePathV2[] = [
  {
    id: 'outerSilhouette',
    zone: 'silhouette',
    ids: [
      'hairNeckInnerLeft',
      'hairBobTipLeft',
      'hairVolumeLowLeft',
      'hairVolumeMidLeft',
      'hairCrownSideLeft',
      'hairCrownHighLeft',
      'hairCrownApex',
      'hairCrownHighRight',
      'hairCrownSideRight',
      'hairVolumeMidRight',
      'hairVolumeLowRight',
      'hairBobTipRight',
      'hairNeckInnerRight',
    ],
  },
  {
    id: 'bangsSweepRight',
    zone: 'bangs',
    ids: [
      'hairPartRoot',
      'hairForeheadRoot',
      'hairBangsArchMid',
      'hairBangsTipCenter',
      'hairBangsTipRight',
      'hairSideLockCheekRight',
    ],
  },
  {
    id: 'bangsSweepLeft',
    zone: 'bangs',
    ids: [
      'hairPartRoot',
      'hairBangsTipLeft',
      'hairSideLockCheekLeft',
    ],
  },
];

/**
 * Returns the closed outer polygon in normalized [0..1] UV coordinates representing
 * the complete hair outer silhouette from crown down to both bob tips.
 */
export function getScannedHairPolygonUV(landmarks: HairLandmark2D[]): Array<{ u: number; v: number }> {
  const map = new Map<string, HairLandmark2D>();
  for (let i = 0; i < landmarks.length; i++) {
    map.set(landmarks[i].id, landmarks[i]);
  }

  const ids = [
    'hairCrownApex',
    'hairCrownHighRight',
    'hairCrownSideRight',
    'hairVolumeMidRight',
    'hairVolumeLowRight',
    'hairBobTipRight',
    'hairNeckInnerRight',
    'hairNeckInnerLeft',
    'hairBobTipLeft',
    'hairVolumeLowLeft',
    'hairVolumeMidLeft',
    'hairCrownSideLeft',
    'hairCrownHighLeft',
  ];

  const poly: Array<{ u: number; v: number }> = [];
  for (let i = 0; i < ids.length; i++) {
    const lm = map.get(ids[i]);
    if (lm) {
      poly.push({ u: lm.u, v: lm.v });
    }
  }
  return poly;
}
