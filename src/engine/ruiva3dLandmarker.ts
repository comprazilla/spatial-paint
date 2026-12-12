import ruiva3dImgUrl from '../assets/images/teste eliana 3d careca.webp';
import ruivaAuditImgUrl from '../assets/images/ruiva_3d_etapa1_medicao.png';
import {
  RUIVA_V13_METRICS_MM,
  RUIVA_V13_FRONT_TORSO_HALFW_MM,
  RUIVA_V13_FRONT_LEG_SPAN_MM,
  RUIVA_V13_FRONT_ARM_STATIONS_MM,
  RUIVA_V13_SIDE_PROFILE_90_MM,
  RUIVA_V13_SIDE_FOOT_PROFILE_MM,
} from './ruiva3dV13MeasuredData';
import { Pt2, dedupePoly, sampleCatmullRom } from './mayaOilBrushPainting';

/**
 * RUIVA 3D — LANDMARKER E PONTOS DE CONTORNO (1920×1280)
 *
 * Folha de referência oficial 3D Turnaround com 3 Poses:
 *  - Pose 1: Frente V Careca (X: 0..820, CX: 400.1, Chão Sole Y: 1219.0)
 *  - Pose 2: Perfil 90° Careca (X: 882..1058, CX: 1000.0, Chão Sole Y: 1225.0)
 *  - Pose 3: Referência Visual Oficial (X: 1312..1699, CX: 1505.0) — Cabelo Ruivo Longo, Olhos e Traços Faciais (SEM COROA).
 */

export const RUIVA_3D_IMAGE_URL = ruiva3dImgUrl;
export const RUIVA_3D_AUDIT_URL = ruivaAuditImgUrl;
export const RUIVA_3D_IMG_W = 1920;
export const RUIVA_3D_IMG_H = 1280;

export const RUIVA_3D_POSE1_CX = 400.1;
export const RUIVA_3D_POSE2_CX = 1000.0;
export const RUIVA_3D_POSE3_CX = 1505.0;
export const RUIVA_3D_FLOOR_PY = 1219.0;

/** Fator de escala da imagem 2D (px) para mundo 3D (mm) */
export const RUIVA_3D_PX_TO_MM = 1.6120;

export type Ruiva3DLandmarkGroup = 'headHD' | 'bodyPoseV' | 'silhouetteCross';
export type Ruiva3DLandmarkFilter = 'all' | Ruiva3DLandmarkGroup | 'off';

export interface Ruiva3DLandmark3D {
  id: string;
  group: Ruiva3DLandmarkGroup;
  xMm: number;
  yMm: number;
  zMm: number;
  colorHex: string;
}

export interface Ruiva3DLandmarkPoint {
  id: string;
  pxX: number;
  pxY: number;
  region: 'head' | 'face' | 'torso' | 'arms' | 'hands' | 'legs' | 'feet' | 'hair';
  weight: number;
}

export interface Ruiva3DStroke {
  id: string;
  group: 'face' | 'body' | 'hair' | 'outfit';
  weight: number;
  points: ReadonlyArray<readonly [number, number]>;
}

export function ruiva3dFrontX(pxX: number): number {
  return (pxX - RUIVA_3D_POSE1_CX) * RUIVA_3D_PX_TO_MM;
}

export function ruiva3dFrontY(pxY: number): number {
  return (RUIVA_3D_FLOOR_PY - pxY) * RUIVA_3D_PX_TO_MM;
}

export function ruiva3dSideZ(pxX: number): number {
  return (pxX - RUIVA_3D_POSE2_CX) * RUIVA_3D_PX_TO_MM;
}

// ----------------------------------------------------------------------------
// Paleta Oficial Ruiva 3D extraída da Pose 3 (Cabelo Ruivo Acobreado + Pele + Roupa Branca)
// ----------------------------------------------------------------------------
export const RUIVA_3D_PALETTE = {
  skinBase: '#e8a882',
  skinShadow: '#c47a52',
  skinBlush: '#d86550',
  hairBase: '#a83212',
  hairHighlight: '#d45422',
  hairShadow: '#5e1608',
  irisAmber: '#8f4410',
  pupilDark: '#1a0a04',
  scleraWhite: '#f5f3f0',
  lipRose: '#c24848',
  outfitWhite: '#f0ede8',
  outfitShadow: '#c8c2b8',
} as const;

/**
 * Constrói os pontos 3D de Landmarker capturados a partir da medição 0° × 90°
 * (Mesma arquitetura e padrão do Sora v1.3).
 */
export function buildRuiva3DLandmarks(): {
  landmarks: Ruiva3DLandmark3D[];
  counts: Record<Ruiva3DLandmarkGroup, number>;
} {
  const pts: Ruiva3DLandmark3D[] = [];
  const push = (
    id: string,
    group: Ruiva3DLandmarkGroup,
    xMm: number,
    yMm: number,
    zMm: number,
    colorHex: string,
  ) => {
    pts.push({ id, group, xMm, yMm, zMm, colorHex });
  };

  const m = RUIVA_V13_METRICS_MM;

  // 1. HEAD & FACE HD LANDMARKS (Painel 1 Frontal 0° × Painel 2 Perfil 90°)
  push('hd_crown_apex', 'headHD', 0, m.totalHeightMm, 0, '#c084fc');
  push('hd_forehead', 'headHD', 0, m.headSideLandmarksMm.forehead[0], m.headSideLandmarksMm.forehead[1], '#fde047');
  push('hd_glabella', 'headHD', 0, m.headSideLandmarksMm.glabella[0], m.headSideLandmarksMm.glabella[1], '#fbbf24');
  push('hd_nose_bridge', 'headHD', 0, 1525, 76, '#fbbf24');
  push('hd_nose_tip', 'headHD', 0, m.headSideLandmarksMm.noseTip[0], m.headSideLandmarksMm.noseTip[1], '#f59e0b');
  push('hd_philtrum', 'headHD', 0, 1494, 76, '#fbbf24');
  push('hd_lip_up', 'headHD', 0, m.headSideLandmarksMm.lips[0], m.headSideLandmarksMm.lips[1], '#f472b6');
  push('hd_lip_lo', 'headHD', 0, m.headSideLandmarksMm.lips[0] - 8, m.headSideLandmarksMm.lips[1] - 3, '#f472b6');
  push('hd_chin_tip', 'headHD', 0, m.headSideLandmarksMm.chin[0], m.headSideLandmarksMm.chin[1], '#f59e0b');
  push('hd_occiput', 'headHD', 0, m.headSideLandmarksMm.occiput[0], m.headSideLandmarksMm.occiput[1], '#a855f7');

  // Olhos bilaterais e sobrancelhas
  for (const sgn of [-1, 1] as const) {
    const tag = sgn < 0 ? 'L' : 'R';
    const cx = sgn * m.eyeFrontCenterMm[0];
    const cy = m.eyeFrontCenterMm[1];
    push(`hd_eye_center_${tag}`, 'headHD', cx, cy, 56, '#f59e0b');
    push(`hd_eye_in_${tag}`, 'headHD', sgn * m.eyeFrontBoxMm.xIn, cy, 58, '#fde047');
    push(`hd_eye_out_${tag}`, 'headHD', sgn * m.eyeFrontBoxMm.xOut, cy, 50, '#fde047');
    push(`hd_eye_up_${tag}`, 'headHD', cx, m.eyeFrontBoxMm.yHi, 59, '#fde047');
    push(`hd_eye_lo_${tag}`, 'headHD', cx, m.eyeFrontBoxMm.yLo, 57, '#fde047');
    push(`hd_brow_arch_${tag}`, 'headHD', sgn * (m.eyeFrontCenterMm[0] + 4), m.browMidYMm, 62, '#a855f7');
    push(`hd_brow_in_${tag}`, 'headHD', sgn * (m.eyeFrontBoxMm.xIn - 2), m.browMidYMm - 3, 64, '#a855f7');
    push(`hd_brow_out_${tag}`, 'headHD', sgn * (m.eyeFrontBoxMm.xOut + 6), m.browMidYMm - 4, 52, '#a855f7');
    push(`hd_mouth_corner_${tag}`, 'headHD', sgn * m.mouthHalfWMm, m.mouthSlitFrontYMm, 62, '#f472b6');
    push(`hd_ear_${tag}`, 'headHD', sgn * 68, m.headSideLandmarksMm.earCenter[0], m.headSideLandmarksMm.earCenter[1], '#fbbf24');
    push(`hd_jaw_angle_${tag}`, 'headHD', sgn * 54, 1470, 16, '#fbbf24');
    push(`hd_cheek_${tag}`, 'headHD', sgn * 62, 1510, 42, '#fb923c');

    // Mechas de Cabelo Ruivo Longo (Pose 3 Ref Oficial)
    push(`hd_hair_crown_${tag}`, 'headHD', sgn * 48, 1710, -12, '#ea580c');
    push(`hd_hair_temple_${tag}`, 'headHD', sgn * 82, 1570, 18, '#ea580c');
    push(`hd_hair_shoulder_${tag}`, 'headHD', sgn * 105, 1340, 22, '#ea580c');
    push(`hd_hair_waist_${tag}`, 'headHD', sgn * 90, 1020, -15, '#c2410c');
    push(`hd_hair_tip_${tag}`, 'headHD', sgn * 65, 780, -25, '#9a3412');
  }

  // 2. BODY V-POSE + 10 DEDOS INDIVIDUAIS (Painel 1 Frontal V-Pose)
  push('body_neck_weld', 'bodyPoseV', 0, m.neckWeldYMm, 0, '#34d399');
  push('body_sternum', 'bodyPoseV', 0, 1280, 36, '#34d399');
  push('body_armpit_level', 'bodyPoseV', 0, m.armpitYMm, 28, '#10b981');
  push('body_navel', 'bodyPoseV', 0, 1060, 30, '#34d399');
  push('body_crotch', 'bodyPoseV', 0, m.crotchYMm, 0, '#10b981');
  push('body_lumbar_spine', 'bodyPoseV', 0, 1050, -32, '#34d399');
  push('body_sacrum', 'bodyPoseV', 0, 920, -56, '#34d399');

  for (const sgn of [-1, 1] as const) {
    const tag = sgn < 0 ? 'L' : 'R';
    push(`body_shoulder_${tag}`, 'bodyPoseV', sgn * m.shoulderJointMm[0], m.shoulderJointMm[1], 0, '#34d399');
    push(`body_elbow_${tag}`, 'bodyPoseV', sgn * m.elbowJointMm[0], m.elbowJointMm[1], 4, '#38bdf8');
    push(`body_wrist_${tag}`, 'bodyPoseV', sgn * m.wristJointMm[0], m.wristJointMm[1], 8, '#38bdf8');
    push(`body_palm_${tag}`, 'bodyPoseV', sgn * m.palmCenterMm[0], m.palmCenterMm[1], 10, '#38bdf8');

    // 5 Dedos Individuais em V-Pose
    push(`hand_thumb_tip_${tag}`, 'bodyPoseV', sgn * m.handTipsFrontMm.thumb[0], m.handTipsFrontMm.thumb[1], 14, '#f43f5e');
    push(`hand_index_tip_${tag}`, 'bodyPoseV', sgn * m.handTipsFrontMm.index[0], m.handTipsFrontMm.index[1], 12, '#ec4899');
    push(`hand_middle_tip_${tag}`, 'bodyPoseV', sgn * m.handTipsFrontMm.middle[0], m.handTipsFrontMm.middle[1], 10, '#d946ef');
    push(`hand_ring_tip_${tag}`, 'bodyPoseV', sgn * m.handTipsFrontMm.ring[0], m.handTipsFrontMm.ring[1], 8, '#a855f7');
    push(`hand_pinky_tip_${tag}`, 'bodyPoseV', sgn * m.handTipsFrontMm.pinky[0], m.handTipsFrontMm.pinky[1], 6, '#8b5cf6');

    // Pernas e Pés em Postura V Real
    push(`body_hip_${tag}`, 'bodyPoseV', sgn * 160, 870, 0, '#34d399');
    push(`body_knee_${tag}`, 'bodyPoseV', sgn * 240, 460, 6, '#34d399');
    push(`body_ankle_${tag}`, 'bodyPoseV', sgn * 360, 110, 2, '#34d399');
    push(`body_heel_${tag}`, 'bodyPoseV', sgn * 390, 25, -42, '#f59e0b');
    push(`body_foot_ball_${tag}`, 'bodyPoseV', sgn * m.footFrontBallMm.midX, 18, 54, '#f59e0b');
    push(`body_toe_tip_${tag}`, 'bodyPoseV', sgn * m.footFrontBallMm.midX, 10, 92, '#f59e0b');
  }

  // 3. SILHOUETTE CROSS-SECTIONS (Fatias de Medição do Tronco e Sagital)
  // Estações do Braço em V
  for (let i = 0; i < RUIVA_V13_FRONT_ARM_STATIONS_MM.length; i += 2) {
    const [t01, cx, cy, hw] = RUIVA_V13_FRONT_ARM_STATIONS_MM[i];
    push(`sil_arm_station_L_${i}`, 'silhouetteCross', -cx, cy, 6, '#fb923c');
    push(`sil_arm_station_R_${i}`, 'silhouetteCross', cx, cy, 6, '#fb923c');
  }

  // Fatias do Tronco
  for (let i = 0; i < RUIVA_V13_FRONT_TORSO_HALFW_MM.length; i += 8) {
    const [y, hw] = RUIVA_V13_FRONT_TORSO_HALFW_MM[i];
    push(`sil_torso_L_${y}`, 'silhouetteCross', -hw, y, 0, '#38bdf8');
    push(`sil_torso_R_${y}`, 'silhouetteCross', hw, y, 0, '#38bdf8');
  }

  // Fatias das Pernas
  for (let i = 0; i < RUIVA_V13_FRONT_LEG_SPAN_MM.length; i += 6) {
    const [y, xin, xout] = RUIVA_V13_FRONT_LEG_SPAN_MM[i];
    push(`sil_leg_in_L_${y}`, 'silhouetteCross', -xin, y, 0, '#22c55e');
    push(`sil_leg_out_L_${y}`, 'silhouetteCross', -xout, y, 0, '#22c55e');
    push(`sil_leg_in_R_${y}`, 'silhouetteCross', xin, y, 0, '#22c55e');
    push(`sil_leg_out_R_${y}`, 'silhouetteCross', xout, y, 0, '#22c55e');
  }

  // Perfil Sagital (Frente e Costas em Z)
  for (let i = 0; i < RUIVA_V13_SIDE_PROFILE_90_MM.length; i += 8) {
    const [y, zFront, zBack] = RUIVA_V13_SIDE_PROFILE_90_MM[i];
    push(`sil_sagittal_front_${y}`, 'silhouetteCross', 0, y, zFront, '#ef4444');
    push(`sil_sagittal_back_${y}`, 'silhouetteCross', 0, y, zBack, '#3b82f6');
  }

  const counts: Record<Ruiva3DLandmarkGroup, number> = {
    headHD: pts.filter((p) => p.group === 'headHD').length,
    bodyPoseV: pts.filter((p) => p.group === 'bodyPoseV').length,
    silhouetteCross: pts.filter((p) => p.group === 'silhouetteCross').length,
  };

  return { landmarks: pts, counts };
}

// Curvas de referência frontal (Pose 1)
export const RUIVA_3D_TORSO_CONTOUR_L: ReadonlyArray<readonly [number, number]> = [
  [-118, 1260],
  [-108, 1200],
  [-94, 1120],
  [-78, 1020],
  [-74, 940],
  [-82, 880],
  [-98, 810],
  [-112, 740],
];

export const RUIVA_3D_TORSO_CONTOUR_R: ReadonlyArray<readonly [number, number]> = [
  [118, 1260],
  [108, 1200],
  [94, 1120],
  [78, 1020],
  [74, 940],
  [82, 880],
  [98, 810],
  [112, 740],
];

// Curvas de cabelo ruivo longo (Pose 3 Referência Oficial)
export const RUIVA_3D_HAIR_STRANDS_CTRL: Pt2[] = [
  [0, 1560],
  [45, 1555],
  [82, 1530],
  [102, 1485],
  [110, 1420],
  [106, 1340],
  [98, 1240],
  [90, 1130],
  [82, 1010],
  [74, 880],
  [60, 760],
  [0, 740],
  [-60, 760],
  [-74, 880],
  [-82, 1010],
  [-90, 1130],
  [-98, 1240],
  [-106, 1340],
  [-110, 1420],
  [-102, 1485],
  [-82, 1530],
  [-45, 1555],
];

export function getRuiva3DHairPoly(): Pt2[] {
  return dedupePoly(sampleCatmullRom(RUIVA_3D_HAIR_STRANDS_CTRL, 3, true), 2.5);
}
