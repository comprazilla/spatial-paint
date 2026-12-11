import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import { SORA_P3D_METRICS_MM } from './soraPintura3DExtractedData';

export type SoraP3DLandmarkGroup = 'headHD' | 'bodyPoseA' | 'outfit';
export type SoraP3DLandmarkFilter = 'all' | SoraP3DLandmarkGroup | 'off';

export interface SoraP3DLandmark3D {
  id: string;
  group: SoraP3DLandmarkGroup;
  xMm: number;
  yMm: number;
  zMm: number;
  colorHex: string;
}

export const SORA_P3D_PALETTE = {
  skinLit: '#fde5d2',
  skinBase: '#f7d4be',
  skinShade: '#e3b096',
  skinBlush: '#eb9486',
  lip: '#dc8278',
  irisGoldBright: '#f6cf58',
  irisAmberMid: '#c8831c',
  irisUmberTop: '#4e2a0e',
  hairBase: '#4e4775',
  hairShadow: '#342e54',
  hairDeep: '#231e3b',
  hairHighlightLavender: '#b9aee8',
  tankTopLit: '#4870c8',
  tankTopBase: '#3559ad',
  tankTopShadow: '#1e3c84',
  shortsBase: '#3b4f68',
  shortsShadow: '#233246',
  shortsStitch: '#617894',
  dogInk: '#241822',
} as const;

const MM_TO_M = 0.001;

function mm3ToMeters(x: number, y: number, z: number): [number, number, number] {
  return [x * MM_TO_M, y * MM_TO_M, z * MM_TO_M];
}

/**
 * Exact 80-bone universal skeleton layout aligned 1:1 to Sora's 6-view measured joints
 * (Panel B1 Bald Front 0° + Panel B2 Side 90° + Panel H1/H2 HD Head).
 */
export function buildSoraPintura3DBoneLayout(): ProceduralV2BoneLayout {
  const { eyeYMm, eyeOffXMm, chinYMm, crownYMm } = SORA_P3D_METRICS_MM;

  // Measured finger rays in Panel B1 (A-pose open palms, 5 spread digits per hand)
  const buildHandFingers = (sgn: -1 | 1) => {
    const specs: Array<{
      name: string;
      mcp: [number, number, number];
      pip: [number, number, number];
      dip: [number, number, number];
      tip: [number, number, number];
    }> = [
      {
        name: 'thumb',
        mcp: mm3ToMeters(sgn * 362, 932, 16),
        pip: mm3ToMeters(sgn * 388, 915, 20),
        dip: mm3ToMeters(sgn * 410, 902, 23),
        tip: mm3ToMeters(sgn * 429, 894, 25),
      },
      {
        name: 'index',
        mcp: mm3ToMeters(sgn * 372, 886, 11),
        pip: mm3ToMeters(sgn * 396, 862, 13),
        dip: mm3ToMeters(sgn * 414, 842, 14),
        tip: mm3ToMeters(sgn * 430, 824, 15),
      },
      {
        name: 'middle',
        mcp: mm3ToMeters(sgn * 362, 868, 8),
        pip: mm3ToMeters(sgn * 382, 840, 9),
        dip: mm3ToMeters(sgn * 396, 816, 10),
        tip: mm3ToMeters(sgn * 408, 795, 11),
      },
      {
        name: 'ring',
        mcp: mm3ToMeters(sgn * 348, 860, 5),
        pip: mm3ToMeters(sgn * 361, 832, 6),
        dip: mm3ToMeters(sgn * 370, 809, 7),
        tip: mm3ToMeters(sgn * 377, 788, 8),
      },
      {
        name: 'pinky',
        mcp: mm3ToMeters(sgn * 332, 858, 2),
        pip: mm3ToMeters(sgn * 336, 835, 3),
        dip: mm3ToMeters(sgn * 339, 815, 4),
        tip: mm3ToMeters(sgn * 341, 797, 5),
      },
    ];
    return specs;
  };

  return {
    hips: mm3ToMeters(0, 912, 6),
    pelvisCenter: mm3ToMeters(0, 885, 6),
    spine: mm3ToMeters(0, 1038, 12),
    spine1: mm3ToMeters(0, 1148, 14),
    chest: mm3ToMeters(0, 1265, 12),
    neck: mm3ToMeters(0, 1396, 4),
    head: mm3ToMeters(0, 1456, 8),
    jaw: mm3ToMeters(0, chinYMm + 18, 36),
    eyeL: mm3ToMeters(-eyeOffXMm, eyeYMm, 52),
    eyeR: mm3ToMeters(eyeOffXMm, eyeYMm, 52),
    eyelidUpL: mm3ToMeters(-eyeOffXMm, eyeYMm + 11, 58),
    eyelidUpR: mm3ToMeters(eyeOffXMm, eyeYMm + 11, 58),
    eyelidLoL: mm3ToMeters(-eyeOffXMm, eyeYMm - 10, 56),
    eyelidLoR: mm3ToMeters(eyeOffXMm, eyeYMm - 10, 56),
    upperLip: mm3ToMeters(0, 1481, 64),
    lowerLip: mm3ToMeters(0, 1473, 63),
    mouthCornerL: mm3ToMeters(-16.5, 1478, 58),
    mouthCornerR: mm3ToMeters(16.5, 1478, 58),
    crown: mm3ToMeters(0, crownYMm, 4),
    hairBackMid: mm3ToMeters(0, 1515, -108),
    hairBackTip: mm3ToMeters(0, 1412, -82),
    clavicleL: mm3ToMeters(-56, 1378, 12),
    clavicleR: mm3ToMeters(56, 1378, 12),
    shoulderL: mm3ToMeters(-134, 1364, 6),
    shoulderR: mm3ToMeters(134, 1364, 6),
    elbowL: mm3ToMeters(-222, 1168, 4),
    elbowR: mm3ToMeters(222, 1168, 4),
    wristL: mm3ToMeters(-316, 976, 8),
    wristR: mm3ToMeters(316, 976, 8),
    fingersL: buildHandFingers(-1),
    fingersR: buildHandFingers(1),
    thighL: mm3ToMeters(-82, 858, 6),
    thighR: mm3ToMeters(82, 858, 6),
    shinL: mm3ToMeters(-66, 488, 10),
    shinR: mm3ToMeters(66, 488, 10),
    footL: mm3ToMeters(-54, 88, -6),
    footR: mm3ToMeters(54, 88, -6),
    heelL: mm3ToMeters(-54, 18, -42),
    heelR: mm3ToMeters(54, 18, -42),
    toeBaseL: mm3ToMeters(-58, 22, 68),
    toeBaseR: mm3ToMeters(58, 22, 68),
  };
}

/**
 * Dual-Sheet 3D Landmarks (Sheet 1 Body 3-Views + Sheet 2 HD Head/Hair 3-Views)
 * for visual inspection and verification in Step 1 (Construção).
 */
export function buildSoraPintura3DLandmarks(): {
  landmarks: SoraP3DLandmark3D[];
  counts: Record<SoraP3DLandmarkGroup, number>;
} {
  const pts: SoraP3DLandmark3D[] = [];
  const push = (
    id: string,
    group: SoraP3DLandmarkGroup,
    xMm: number,
    yMm: number,
    zMm: number,
    colorHex: string,
  ) => {
    pts.push({ id, group, xMm, yMm, zMm, colorHex });
  };

  // 1. HD Head, Eyes, Nose, Mouth & Asymmetric Bob Hair Landmarks (Sheet 2)
  const { eyeYMm, eyeOffXMm, chinYMm, crownYMm } = SORA_P3D_METRICS_MM;
  push('hd_crown_apex', 'headHD', 0, crownYMm + 14, 4, '#c084fc');
  push('hd_glabella', 'headHD', 0, eyeYMm + 22, 64, '#fbbf24');
  push('hd_nose_bridge', 'headHD', 0, 1528, 70, '#fbbf24');
  push('hd_nose_tip', 'headHD', 0, 1510, 81, '#f59e0b');
  push('hd_philtrum', 'headHD', 0, 1492, 68, '#fbbf24');
  push('hd_lip_up', 'headHD', 0, 1482, 69, '#f472b6');
  push('hd_lip_lo', 'headHD', 0, 1474, 67, '#f472b6');
  push('hd_chin_tip', 'headHD', 0, chinYMm, 60, '#fbbf24');

  for (const sgn of [-1, 1] as const) {
    const tag = sgn < 0 ? 'L' : 'R';
    push(`hd_eye_center_${tag}`, 'headHD', sgn * eyeOffXMm, eyeYMm, 56, '#f59e0b');
    push(`hd_eye_in_${tag}`, 'headHD', sgn * (eyeOffXMm - 18), eyeYMm - 2, 55, '#fde047');
    push(`hd_eye_out_${tag}`, 'headHD', sgn * (eyeOffXMm + 19), eyeYMm - 1, 48, '#fde047');
    push(`hd_eye_up_${tag}`, 'headHD', sgn * eyeOffXMm, eyeYMm + 12, 60, '#fde047');
    push(`hd_eye_lo_${tag}`, 'headHD', sgn * eyeOffXMm, eyeYMm - 11, 58, '#fde047');
    push(`hd_brow_in_${tag}`, 'headHD', sgn * (eyeOffXMm - 17), eyeYMm + 24, 65, '#a855f7');
    push(`hd_brow_arch_${tag}`, 'headHD', sgn * (eyeOffXMm + 6), eyeYMm + 28, 60, '#a855f7');
    push(`hd_brow_out_${tag}`, 'headHD', sgn * (eyeOffXMm + 22), eyeYMm + 22, 48, '#a855f7');
    push(`hd_mouth_corner_${tag}`, 'headHD', sgn * 16.5, 1479, 61, '#f472b6');
    push(`hd_jaw_angle_${tag}`, 'headHD', sgn * 59, 1488, 18, '#fbbf24');
    push(`hd_cheek_${tag}`, 'headHD', sgn * 68, 1524, 42, '#fb923c');
    push(`hd_ear_${tag}`, 'headHD', sgn * 81, 1538, -4, '#fbbf24');
    // Outer bob silhouette & cheek framing locks
    push(`hd_bob_wing_hi_${tag}`, 'headHD', sgn * 134, 1588, 10, '#c084fc');
    push(`hd_bob_wing_mid_${tag}`, 'headHD', sgn * 151, 1526, -8, '#c084fc');
    push(`hd_bob_wing_tip_${tag}`, 'headHD', sgn * 141, 1490, -14, '#a855f7');
    push(`hd_cheek_lock_${tag}`, 'headHD', sgn * 77, 1502, 44, '#d8b4fe');
    push(`hd_nape_feather_${tag}`, 'headHD', sgn * 62, 1408, -74, '#a855f7');
    push(`hd_back_highlight_${tag}`, 'headHD', sgn * 78, 1612, -118, '#e9d5ff');
  }

  // Asymmetric Bangs Landmarks (Panel H1 exact windows & sweeping central lock)
  push('hd_bang_center_tip', 'headHD', -10, 1564, 72, '#e9d5ff');
  push('hd_bang_right_window', 'headHD', 41, 1632, 68, '#38bdf8');
  push('hd_bang_left_slit', 'headHD', -26, 1604, 70, '#38bdf8');
  push('hd_bang_left_sweep', 'headHD', -56, 1582, 62, '#d8b4fe');
  push('hd_bang_right_sweep', 'headHD', 66, 1586, 58, '#d8b4fe');
  push('hd_back_zigzag_mid', 'headHD', 0, 1622, -128, '#e9d5ff');

  // 2. Body A-Pose + 10 Fingers + Bare Feet Landmarks (Sheet 1 Panel B1 & B2)
  const layout = buildSoraPintura3DBoneLayout();
  push('body_neck_base', 'bodyPoseA', 0, 1395, 6, '#34d399');
  push('body_sternum', 'bodyPoseA', 0, 1330, 56, '#34d399');
  push('body_navel', 'bodyPoseA', 0, 1068, 66, '#10b981');
  push('body_pelvis', 'bodyPoseA', 0, 912, 58, '#34d399');
  push('body_lumbar_back', 'bodyPoseA', 0, 1075, -42, '#34d399');
  push('body_glute_apex_L', 'bodyPoseA', -52, 895, -78, '#34d399');
  push('body_glute_apex_R', 'bodyPoseA', 52, 895, -78, '#34d399');

  for (const [tag, sgn, fingers] of [
    ['L', -1, layout.fingersL],
    ['R', 1, layout.fingersR],
  ] as const) {
    push(`body_clavicle_${tag}`, 'bodyPoseA', sgn * 56, 1378, 34, '#34d399');
    push(`body_shoulder_${tag}`, 'bodyPoseA', sgn * 138, 1368, 8, '#34d399');
    push(`body_elbow_${tag}`, 'bodyPoseA', sgn * 222, 1168, 6, '#34d399');
    push(`body_wrist_${tag}`, 'bodyPoseA', sgn * 316, 976, 10, '#34d399');
    for (const f of fingers) {
      push(
        `finger_${f.name}_mcp_${tag}`,
        'bodyPoseA',
        f.mcp[0] * 1000,
        f.mcp[1] * 1000,
        f.mcp[2] * 1000,
        '#6ee7b7',
      );
      push(
        `finger_${f.name}_tip_${tag}`,
        'bodyPoseA',
        f.tip[0] * 1000,
        f.tip[1] * 1000,
        f.tip[2] * 1000,
        '#a7f3d0',
      );
    }
    push(`body_hip_${tag}`, 'bodyPoseA', sgn * 145, 935, 12, '#34d399');
    push(`body_knee_${tag}`, 'bodyPoseA', sgn * 66, 492, 48, '#34d399');
    push(`body_calf_${tag}`, 'bodyPoseA', sgn * 72, 345, -58, '#34d399');
    push(`body_ankle_${tag}`, 'bodyPoseA', sgn * 55, 88, 18, '#34d399');
    push(`body_heel_${tag}`, 'bodyPoseA', sgn * 54, 14, -44, '#6ee7b7');
    for (let t = 0; t < 5; t++) {
      const toeX = sgn * (36 + t * 14.5);
      const toeZ = 98 - t * 6.5;
      push(`body_toe${t + 1}_${tag}`, 'bodyPoseA', toeX, 11, toeZ, '#a7f3d0');
    }
  }

  // 3. Royal-Blue Cropped Tank Top & Navy Denim Shorts Landmarks (Sheet 1 Panel B3)
  push('top_neckline_front', 'outfit', 0, 1331, 61, '#60a5fa');
  push('top_hem_center', 'outfit', 0, 1113, 69, '#3b82f6');
  push('shorts_button', 'outfit', 0, 1004, 71, '#93c5fd');
  push('shorts_fly_bottom', 'outfit', 0, 912, 73, '#93c5fd');
  push('shorts_crotch', 'outfit', 0, 825, 42, '#60a5fa');
  for (const sgn of [-1, 1] as const) {
    const tag = sgn < 0 ? 'L' : 'R';
    push(`top_strap_${tag}`, 'outfit', sgn * 66, 1394, 18, '#60a5fa');
    push(`top_bust_side_${tag}`, 'outfit', sgn * 118, 1248, 36, '#3b82f6');
    push(`top_hem_side_${tag}`, 'outfit', sgn * 93, 1118, 22, '#3b82f6');
    push(`shorts_waist_${tag}`, 'outfit', sgn * 121, 1034, 18, '#60a5fa');
    push(`shorts_pocket_${tag}`, 'outfit', sgn * 102, 978, 56, '#93c5fd');
    push(`shorts_cuff_out_${tag}`, 'outfit', sgn * 163, 842, 16, '#60a5fa');
    push(`shorts_cuff_in_${tag}`, 'outfit', sgn * 24, 818, 44, '#60a5fa');
  }

  const counts: Record<SoraP3DLandmarkGroup, number> = {
    headHD: 0,
    bodyPoseA: 0,
    outfit: 0,
  };
  for (const p of pts) counts[p.group]++;

  return { landmarks: pts, counts };
}
