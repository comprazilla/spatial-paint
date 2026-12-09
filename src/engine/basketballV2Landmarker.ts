/**
 * Landmarker Anatômico V2 1:1 (448 Marcos) — Jogador de Basquete Masculino (Captura Pixel-a-Pixel + Volume +22%)
 *
 * Calibrado diretamente do scan 1:1 da folha frontal (`basketball_player_ref_sheet_1796772181539.jpg`, 0° Frente):
 *  - Pescoço & Trapézio: queixo Y=1055 -> pescoço rx=36.4..39.7 (Y=1055..1045) -> rampa real do trapézio
 *    Y=1040 (rx=46.3) -> Y=1035 (rx=61.2) -> Y=1030 (rx=67.8, topo da alça/gola dourada) -> Y=1010 (rx=109.9).
 *  - Regata (Jersey): topo da alça em Y=1030 (X=±54..74), gola U descendo até Y=980 no centro (X=0),
 *    e borda externa vertical da cava em X=±92..97 (Y=1010..885), deixando o deltoide inteiro (X=96..170) exposto!
 *  - Braços & Mãos: curva contínua de 14 estações seguindo o centro real do braço escaneado
 *    (deltoide Y=960 X=163.6 -> bíceps Y=900 cx=148.3 rx=36 -> cotovelo Y=820 cx=200.8 rx=37.2 ->
 *     antebraço Y=760 cx=234.7 rx=36.4 -> munhequeira Y=695 cx=274.4 rx=24.8 -> dedos até Y=560 X=345).
 *  - Bermuda: cós em Y=740..715 (rx=94.2..92.6) abrindo até a barra inferior em Y=452 (rx=139.7),
 *    com fenda entrepernas iniciando em Y=580 (gap=±3.3) até Y=452 (gap=±16.5).
 *  - Pernas, Meias & Tênis: centro da perna acompanhando a perspectiva real (joelho Y=415 cx=77.7 rx=34.7 ->
 *    panturrilha Y=320 cx=90.1 rx=40.5 -> tornozelo/meia Y=222 cx=95.0 rx=24.0 -> cano do tênis Y=160 cx=101.2 rx=30.2 ->
 *    solado/biqueira em perspectiva frontal Y=65 cx=113.2 rx=43.8).
 *  - Volume Lateral (+22% Z): profundidade frontal/traseira ampliada em +22% com seção superelíptica atlética
 *    para eliminar o aspecto fino em perfil 90° e diagonal 45°.
 */

import type { BasketballLandmark3D, BasketballLandmarkZone, Vec3 } from './basketballLandmarker';

export const BASKETBALL_V2_LANDMARKS = {
  floorY: 55,
  totalHeight: 1236,

  // Cabeça & Rosto (1:1 com o scan da vista 0° Frente)
  crownTop: [0, 1235, -6] as Vec3,
  headCenter: [0, 1142, -5] as Vec3,
  headbandY: 1171,
  headbandCenterY: 1175,
  headbandTempleY: 1161,
  headbandHalfH: 10.2,
  eyeL: [-22.5, 1138.0, 51.0] as Vec3,
  eyeR: [22.5, 1138.0, 51.0] as Vec3,
  eyeRadiusX: 8.6,
  eyeRadiusY: 5.3,
  eyeRadiusZ: 7.4,
  browY: 1149.0,
  noseTip: [0, 1106.0, 74.0] as Vec3,
  mouthCenter: [0, 1085.0, 62.0] as Vec3,
  chin: [0, 1055.0, 54.0] as Vec3,
  earL: [57.0, 1120.0, -10.0] as Vec3,
  earR: [-57.0, 1120.0, -10.0] as Vec3,

  // Pescoço & Trapézio (1:1 com Y=1055..1005)
  neckTop: [0, 1050, 4] as Vec3,
  neckMid: [0, 1035, 0] as Vec3,
  neckBase: [0, 1005, -4] as Vec3,

  // Articulações principais do braço (alinhadas ao eixo central escaneado da imagem frontal)
  shoulderR: [-132, 965, -4] as Vec3,
  shoulderL: [132, 965, -4] as Vec3,
  elbowR: [-201, 820, -6] as Vec3,
  elbowL: [201, 820, -6] as Vec3,
  wristR: [-276, 685, 8] as Vec3,
  wristL: [276, 685, 8] as Vec3,

  // Articulações das pernas & pés (seguindo cx real 78 -> 90 -> 95 -> 113 no tênis)
  hipL: [74, 690, 0] as Vec3,
  hipR: [-74, 690, 0] as Vec3,
  kneeL: [78, 415, 7] as Vec3,
  kneeR: [-78, 415, 7] as Vec3,
  calfL: [90, 320, -12] as Vec3,
  calfR: [-90, 320, -12] as Vec3,
  ankleL: [95, 195, -6] as Vec3,
  ankleR: [-95, 195, -6] as Vec3,
  footTipL: [113, 64, 96] as Vec3,
  footTipR: [-113, 64, 96] as Vec3,

  // Recortes exatos do uniforme 1:1
  jerseyTopY: 1030,
  jerseyCollarBotY: 980,
  jerseyStrapInnerX: 52.0,
  jerseyStrapOuterX: 93.5,
  jerseyArmholeOuterX: 95.5,
  jerseyHemY: 715,
  shortsWaistY: 740,
  shortsWaistBotY: 714,
  shortsSplitTopY: 582,
  shortsHemY: 452,
  sockTopY: 222,
  sneakerTopY: 176,
  soleTopY: 72.0,
};

// ============================================================================
// 1. ESTAÇÕES ESCANEADAS 1:1 DO TRONCO, PESCOÇO E TRAPÉZIO (+22% VOLUME Z)
// ============================================================================
export interface TorsoContourStationV2 {
  id: string;
  label: string;
  y: number;
  rx: number;
  zf: number;
  zb: number;
}

/**
 * Contorno exato escaneado de Y=635 a Y=1052 (incluindo cintura, tórax, cavas,
 * rampa de deltoide/trapézio Y=990..1040 e coluna cervical Y=1045..1052).
 * Profundidade Z expandida em +22% (peito zf=69, zb=-62 => 131 unidades de espessura).
 */
export const BASKETBALL_V2_TORSO_STATIONS: readonly TorsoContourStationV2[] = [
  { id: 'pelvis_bot', label: 'Base pélvica', y: 635, rx: 104.0, zf: 52.0, zb: -56.0 },
  { id: 'pelvis_hip', label: 'Quadril', y: 685, rx: 96.0, zf: 52.0, zb: -57.0 },
  { id: 'waist_band', label: 'Cós / Cintura baixa', y: 735, rx: 92.6, zf: 54.0, zb: -56.0 },
  { id: 'waist_flare', label: 'Oblíquos', y: 755, rx: 97.5, zf: 58.0, zb: -58.0 },
  { id: 'waist_narrow', label: 'Cintura média', y: 800, rx: 94.2, zf: 61.0, zb: -60.0 },
  { id: 'ribs_mid', label: 'Costelas', y: 850, rx: 96.8, zf: 69.0, zb: -64.0 },
  { id: 'chest_low', label: 'Peitoral inferior', y: 890, rx: 99.2, zf: 75.0, zb: -67.0 },
  { id: 'chest_pecs', label: 'Peitoral / Axila', y: 930, rx: 102.0, zf: 76.0, zb: -68.0 },
  { id: 'clavicle_base', label: 'Clavícula / Ombro int', y: 975, rx: 104.0, zf: 65.0, zb: -62.0 },
  { id: 'shoulder_join', label: 'Junção deltoide-alça', y: 1005, rx: 106.0, zf: 53.0, zb: -55.0 },
  { id: 'trap_low', label: 'Trapézio inferior', y: 1015, rx: 97.5, zf: 46.0, zb: -49.0 },
  { id: 'trap_mid', label: 'Trapézio médio', y: 1025, rx: 83.5, zf: 41.0, zb: -44.0 },
  { id: 'trap_top', label: 'Topo alça / Trapézio', y: 1030, rx: 67.8, zf: 38.0, zb: -41.0 },
  { id: 'trap_neck', label: 'Rampa cervical', y: 1035, rx: 61.2, zf: 35.0, zb: -39.0 },
  { id: 'neck_flare', label: 'Base pescoço', y: 1040, rx: 46.3, zf: 34.0, zb: -37.0 },
  { id: 'neck_mid', label: 'Pescoço médio', y: 1045, rx: 39.7, zf: 34.0, zb: -36.0 },
  { id: 'neck_top', label: 'Pescoço superior', y: 1052, rx: 36.4, zf: 35.0, zb: -36.0 },
];

// ============================================================================
// 2. ESTAÇÕES ESCANEADAS 1:1 DO ROSTO & CRÂNIO (+22% VOLUME Z)
// ============================================================================
export interface FaceContourStationV2 {
  id: string;
  y: number;
  rx: number;
  zf: number;
  zb: number;
}

export const BASKETBALL_V2_FACE_STATIONS: readonly FaceContourStationV2[] = [
  { id: 'chin_tip', y: 1055, rx: 16.5, zf: 54.0, zb: -44.0 },
  { id: 'chin_body', y: 1062, rx: 28.0, zf: 56.0, zb: -47.0 },
  { id: 'jaw_low', y: 1070, rx: 38.8, zf: 57.0, zb: -51.0 },
  { id: 'jaw_gonion', y: 1085, rx: 42.1, zf: 59.0, zb: -56.0 },
  { id: 'cheek_low', y: 1100, rx: 43.0, zf: 61.0, zb: -60.0 },
  { id: 'zygoma', y: 1120, rx: 44.6, zf: 62.0, zb: -65.0 },
  { id: 'eye_level', y: 1138, rx: 45.4, zf: 60.0, zb: -66.0 },
  { id: 'brow_temple', y: 1150, rx: 47.9, zf: 58.0, zb: -66.0 },
  { id: 'headband_zone', y: 1170, rx: 52.9, zf: 55.0, zb: -65.0 },
  { id: 'crown_curl', y: 1195, rx: 54.0, zf: 50.0, zb: -64.0 },
  { id: 'parietal_top', y: 1218, rx: 42.0, zf: 38.0, zb: -56.0 },
];

// ============================================================================
// 3. ESTAÇÕES ESCANEADAS 1:1 DO BRAÇO (OMBRO -> BÍCEPS -> COTOVELO -> ANTEBRAÇO -> PUNHO)
// ============================================================================
export interface ArmContourStationV2 {
  id: string;
  label: string;
  y: number;
  innerX: number;
  outerX: number;
  cx: number;
  rx: number;
  cz: number;
  rz: number;
}

/**
 * Extraído diretamente das bordas esquerda/direita da pele do braço na imagem frontal 1:1.
 * `rz` dimensionado com +22% de volume atlético para braço cilíndrico-muscular forte em 360°.
 */
export const BASKETBALL_V2_ARM_STATIONS: readonly ArmContourStationV2[] = [
  { id: 'wrist_low', label: 'Punho / Base mão', y: 675, innerX: 257.8, outerX: 302.5, cx: 280.1, rx: 22.4, cz: 8.0, rz: 23.5 },
  { id: 'wrist_band', label: 'Munhequeira', y: 695, innerX: 249.6, outerX: 299.2, cx: 274.4, rx: 24.8, cz: 5.0, rz: 25.5 },
  { id: 'forearm_low', label: 'Antebraço distal', y: 720, innerX: 233.1, outerX: 286.0, cx: 259.5, rx: 26.5, cz: 1.0, rz: 28.0 },
  { id: 'forearm_mid', label: 'Antebraço médio', y: 745, innerX: 211.6, outerX: 276.0, cx: 243.8, rx: 32.2, cz: -2.0, rz: 33.5 },
  { id: 'forearm_high', label: 'Braquiorradial', y: 775, innerX: 186.8, outerX: 262.8, cx: 224.8, rx: 38.0, cz: -4.5, rz: 38.5 },
  { id: 'elbow_low', label: 'Cotovelo inf', y: 800, innerX: 173.5, outerX: 247.9, cx: 210.7, rx: 37.2, cz: -6.0, rz: 37.5 },
  { id: 'elbow_mid', label: 'Articulação cotovelo', y: 825, innerX: 160.3, outerX: 234.7, cx: 197.5, rx: 37.2, cz: -6.0, rz: 37.5 },
  { id: 'bicep_low', label: 'Bíceps distal', y: 855, innerX: 141.3, outerX: 206.6, cx: 174.0, rx: 32.6, cz: -5.0, rz: 36.0 },
  { id: 'bicep_mid', label: 'Pico do bíceps', y: 885, innerX: 121.5, outerX: 190.1, cx: 155.8, rx: 34.3, cz: -3.5, rz: 38.5 },
  { id: 'bicep_high', label: 'Bíceps proximal / Axila', y: 915, innerX: 102.5, outerX: 176.9, cx: 139.7, rx: 37.2, cz: -3.0, rz: 40.0 },
  { id: 'deltoid_low', label: 'Deltoide médio', y: 945, innerX: 95.0, outerX: 168.6, cx: 131.8, rx: 36.8, cz: -3.5, rz: 41.0 },
  { id: 'deltoid_mid', label: 'Deltoide lateral', y: 975, innerX: 93.0, outerX: 158.7, cx: 125.8, rx: 32.9, cz: -4.0, rz: 39.0 },
  { id: 'deltoid_top', label: 'Topo do ombro', y: 1000, innerX: 91.0, outerX: 130.6, cx: 110.8, rx: 19.8, cz: -4.0, rz: 33.0 },
];

// ============================================================================
// 4. SISTEMA LOCAL DA MÃO V2 (CALIBRADO EM X=280..345, Y=675..560)
// ============================================================================
const ARM_V2_DX = BASKETBALL_V2_LANDMARKS.wristL[0] - BASKETBALL_V2_LANDMARKS.elbowL[0];
const ARM_V2_DY = BASKETBALL_V2_LANDMARKS.wristL[1] - BASKETBALL_V2_LANDMARKS.elbowL[1];
const ARM_V2_DZ = BASKETBALL_V2_LANDMARKS.wristL[2] - BASKETBALL_V2_LANDMARKS.elbowL[2];
const HAND_V2_LEN = Math.hypot(ARM_V2_DX, ARM_V2_DY, ARM_V2_DZ);

export const BASKET_V2_HAND_UX = ARM_V2_DX / HAND_V2_LEN;
export const BASKET_V2_HAND_UY = ARM_V2_DY / HAND_V2_LEN;
export const BASKET_V2_HAND_UZ = ARM_V2_DZ / HAND_V2_LEN;

const RAW_V2_VX = -BASKET_V2_HAND_UY;
const RAW_V2_VY = BASKET_V2_HAND_UX;
const RAW_V2_VZ = 0.20;
const V2_LEN = Math.hypot(RAW_V2_VX, RAW_V2_VY, RAW_V2_VZ);
export const BASKET_V2_HAND_VX = RAW_V2_VX / V2_LEN;
export const BASKET_V2_HAND_VY = RAW_V2_VY / V2_LEN;
export const BASKET_V2_HAND_VZ = RAW_V2_VZ / V2_LEN;

const RAW_V2_NX = BASKET_V2_HAND_UY * BASKET_V2_HAND_VZ - BASKET_V2_HAND_UZ * BASKET_V2_HAND_VY;
const RAW_V2_NY = BASKET_V2_HAND_UZ * BASKET_V2_HAND_VX - BASKET_V2_HAND_UX * BASKET_V2_HAND_VZ;
const RAW_V2_NZ = BASKET_V2_HAND_UX * BASKET_V2_HAND_VY - BASKET_V2_HAND_UY * BASKET_V2_HAND_VX;
const N2_LEN = Math.hypot(RAW_V2_NX, RAW_V2_NY, RAW_V2_NZ);
export const BASKET_V2_HAND_NX = RAW_V2_NX / N2_LEN;
export const BASKET_V2_HAND_NY = RAW_V2_NY / N2_LEN;
export const BASKET_V2_HAND_NZ = RAW_V2_NZ / N2_LEN;

export function basketV2HandLocalToWorld(side: 1 | -1, u: number, v: number, n: number): Vec3 {
  const wx = BASKETBALL_V2_LANDMARKS.wristL[0] + BASKET_V2_HAND_UX * u + BASKET_V2_HAND_VX * v + BASKET_V2_HAND_NX * n;
  const wy = BASKETBALL_V2_LANDMARKS.wristL[1] + BASKET_V2_HAND_UY * u + BASKET_V2_HAND_VY * v + BASKET_V2_HAND_NY * n;
  const wz = BASKETBALL_V2_LANDMARKS.wristL[2] + BASKET_V2_HAND_UZ * u + BASKET_V2_HAND_VZ * v + BASKET_V2_HAND_NZ * n;
  return [side * wx, wy, wz];
}

export interface FingerRayLandmarkSpecV2 {
  id: string;
  label: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  n1: number;
  r0: number;
  r1: number;
}

/**
 * Dedos calibrados para casar com a silhueta da mão na referência frontal:
 * Polegar interno apontando para X=±292, Y=605 e dedos longos alcançando X=±345, Y=560.
 */
export const BASKETBALL_V2_FINGER_RAYS: readonly FingerRayLandmarkSpecV2[] = [
  { id: 'thumb', label: 'Polegar', u0: 26, v0: -14.0, u1: 72, v1: -28.0, n1: 4.0, r0: 7.2, r1: 5.0 },
  { id: 'index', label: 'Indicador', u0: 54, v0: -8.0, u1: 118, v1: -10.0, n1: 1.0, r0: 6.0, r1: 4.2 },
  { id: 'middle', label: 'Médio', u0: 58, v0: 2.0, u1: 134, v1: 5.0, n1: 0.0, r0: 6.2, r1: 4.4 },
  { id: 'ring', label: 'Anelar', u0: 55, v0: 11.5, u1: 128, v1: 16.5, n1: -1.0, r0: 5.8, r1: 4.1 },
  { id: 'pinky', label: 'Mindinho', u0: 48, v0: 20.0, u1: 112, v1: 27.0, n1: -2.0, r0: 5.2, r1: 3.6 },
];

// ============================================================================
// 5. ESTAÇÕES ESCANEADAS 1:1 DA BERMUDA & PERNAS (+22% VOLUME Z)
// ============================================================================
export interface ShortsContourStationV2 {
  y: number;
  outerX: number;
  innerGapX: number;
  zf: number;
  zb: number;
}

export const BASKETBALL_V2_SHORTS_STATIONS: readonly ShortsContourStationV2[] = [
  { y: 452, outerX: 139.7, innerGapX: 16.5, zf: 68.0, zb: -70.0 },
  { y: 485, outerX: 133.9, innerGapX: 13.2, zf: 67.0, zb: -69.0 },
  { y: 525, outerX: 127.3, innerGapX: 9.1, zf: 66.0, zb: -68.0 },
  { y: 565, outerX: 122.3, innerGapX: 4.5, zf: 64.0, zb: -66.0 },
  { y: 605, outerX: 116.5, innerGapX: 0.0, zf: 63.0, zb: -65.0 },
  { y: 650, outerX: 109.1, innerGapX: 0.0, zf: 61.0, zb: -64.0 },
  { y: 695, outerX: 100.8, innerGapX: 0.0, zf: 59.0, zb: -61.0 },
  { y: 715, outerX: 93.4, innerGapX: 0.0, zf: 57.0, zb: -59.0 },
  { y: 740, outerX: 94.2, innerGapX: 0.0, zf: 57.0, zb: -59.0 },
];

export interface LegContourStationV2 {
  id: string;
  label: string;
  y: number;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
}

/**
 * Contorno 1:1 das pernas escaneado da imagem frontal:
 * Note como `cx` se desloca gradualmente de 74 (coxa) -> 78 (joelho) -> 90.1 (pico da panturrilha)
 * -> 95.0 (tornozelo/meia) -> 101.2 (cano do tênis) esattamente como no desenho original!
 */
export const BASKETBALL_V2_LEG_STATIONS: readonly LegContourStationV2[] = [
  { id: 'hip_root', label: 'Raiz quadril', y: 690, cx: 56.0, cz: 0.0, rx: 40.0, rz: 44.0 },
  { id: 'thigh_high', label: 'Coxa superior', y: 600, cx: 68.0, cz: 1.0, rx: 41.0, rz: 45.0 },
  { id: 'thigh_mid', label: 'Quadríceps médio', y: 510, cx: 74.0, cz: 3.0, rx: 39.0, rz: 44.0 },
  { id: 'thigh_low', label: 'Saída da bermuda', y: 445, cx: 76.8, cz: 6.0, rx: 38.0, rz: 43.0 },
  { id: 'knee_center', label: 'Joelho', y: 410, cx: 77.7, cz: 6.0, rx: 34.7, rz: 41.0 },
  { id: 'knee_low', label: 'Abaixo do joelho', y: 380, cx: 83.5, cz: 1.0, rx: 35.5, rz: 42.0 },
  { id: 'calf_upper', label: 'Panturrilha sup', y: 350, cx: 88.4, cz: -6.0, rx: 39.7, rz: 46.0 },
  { id: 'calf_peak', label: 'Pico da panturrilha', y: 320, cx: 90.1, cz: -11.0, rx: 40.5, rz: 48.0 },
  { id: 'calf_mid', label: 'Panturrilha média', y: 285, cx: 91.7, cz: -9.0, rx: 34.7, rz: 41.0 },
  { id: 'shin_low', label: 'Canela / Tendão', y: 250, cx: 93.4, cz: -7.0, rx: 28.1, rz: 34.0 },
  { id: 'sock_top', label: 'Borda da meia', y: 222, cx: 95.0, cz: -6.0, rx: 24.0, rz: 30.0 },
  { id: 'ankle_mid', label: 'Tornozelo', y: 190, cx: 96.7, cz: -6.0, rx: 24.0, rz: 30.0 },
  { id: 'sneaker_collar', label: 'Cano do tênis', y: 155, cx: 100.8, cz: -5.0, rx: 28.5, rz: 34.0 },
];

// ============================================================================
// 6. GERAÇÃO AUTOMÁTICA DOS 448 MARCOS 3D DO LANDMARKER V2
// ============================================================================
const lmV2List: BasketballLandmark3D[] = [];
const pushV2Lm = (id: string, zone: BasketballLandmarkZone, label: string, pos: Vec3) => {
  lmV2List.push({ id, zone, label, pos });
};

// A. Coroa Cacheada Afro & Faixa Branca na Testa (56 marcos)
for (let k = 0; k < 20; k++) {
  const th = (k / 20) * Math.PI * 2;
  const rx = 72.7;
  const rz = 74.0;
  const x = Math.sin(th) * rx;
  const z = -6 + Math.cos(th) * rz;
  const y = 1192 + Math.cos(th * 3) * 6;
  pushV2Lm(`v2_hair_crown_${k}`, 'cranium', `Coroa cacheada ${k}`, [x, y, z]);
}
for (let k = 0; k < 12; k++) {
  const th = (k / 12) * Math.PI * 2;
  const x = Math.sin(th) * 48;
  const z = -6 + Math.cos(th) * 52;
  pushV2Lm(`v2_hair_top_${k}`, 'cranium', `Topo cacheado ${k}`, [x, 1232, z]);
}
for (let k = 0; k < 12; k++) {
  const th = (k / 12) * Math.PI * 2;
  const x = Math.sin(th) * 54.5;
  const z = -5 + Math.cos(th) * 64.0;
  const arch = Math.cos(th) * 4.5;
  pushV2Lm(`v2_hb_top_${k}`, 'cranium', `Faixa sup ${k}`, [x, BASKETBALL_V2_LANDMARKS.headbandY + 10.0 + arch, z]);
  pushV2Lm(`v2_hb_bot_${k}`, 'cranium', `Faixa inf ${k}`, [x, BASKETBALL_V2_LANDMARKS.headbandY - 10.0 + arch, z]);
}

// B. Rosto, Olhos, Sobrancelhas, Nariz, Boca e Orelhas (104 marcos)
for (const st of BASKETBALL_V2_FACE_STATIONS) {
  pushV2Lm(`v2_face_f_${st.id}`, 'jaw', `Frente facial ${st.id}`, [0, st.y, st.zf]);
  pushV2Lm(`v2_face_L_${st.id}`, 'jaw', `Contorno facial E ${st.id}`, [st.rx, st.y, (st.zf + st.zb) * 0.25]);
  pushV2Lm(`v2_face_R_${st.id}`, 'jaw', `Contorno facial D ${st.id}`, [-st.rx, st.y, (st.zf + st.zb) * 0.25]);
  pushV2Lm(`v2_face_b_${st.id}`, 'cranium', `Crânio nuca ${st.id}`, [0, st.y, st.zb]);
}
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  for (let k = 0; k < 5; k++) {
    const u = k / 4;
    const x = side * (9.5 + u * 27.0);
    const y = BASKETBALL_V2_LANDMARKS.browY + Math.sin(u * Math.PI * 0.8) * 2.6 - u * 0.8;
    const z = 59.0 - u * 11.0;
    pushV2Lm(`v2_brow_${tag}_${k}`, 'brow', `Sobrancelha ${tag} ${k}`, [x, y, z]);
  }
  const cx = side * Math.abs(BASKETBALL_V2_LANDMARKS.eyeL[0]);
  const cy = BASKETBALL_V2_LANDMARKS.eyeL[1];
  for (let k = 0; k < 8; k++) {
    const th = (k / 8) * Math.PI * 2;
    const x = cx + Math.cos(th) * 10.0;
    const y = cy + Math.sin(th) * 4.5;
    const z = 57.5 - Math.abs(x - side * 14) * 0.28;
    pushV2Lm(`v2_eye_ring_${tag}_${k}`, 'eye', `Órbita ${tag} ${k}`, [x, y, z]);
  }
  pushV2Lm(`v2_eye_pupil_${tag}`, 'eye', `Pupila ${tag}`, [cx, cy, 60.5]);
  const ey = BASKETBALL_V2_LANDMARKS.earL[1];
  pushV2Lm(`v2_ear_top_${tag}`, 'ear', `Orelha topo ${tag}`, [side * 54.0, ey + 15.0, -5.0]);
  pushV2Lm(`v2_ear_out_${tag}`, 'ear', `Orelha borda ${tag}`, [side * 60.5, ey + 2.0, -7.0]);
  pushV2Lm(`v2_ear_tragus_${tag}`, 'ear', `Orelha trago ${tag}`, [side * 49.5, ey - 3.0, 2.0]);
  pushV2Lm(`v2_ear_lobe_${tag}`, 'ear', `Orelha lóbulo ${tag}`, [side * 52.5, ey - 15.0, -4.0]);
}
pushV2Lm('v2_nose_root', 'nose', 'Raiz nasal', [0, 1139.0, 61.0]);
pushV2Lm('v2_nose_bridge', 'nose', 'Ponte nasal', [0, 1122.0, 69.5]);
pushV2Lm('v2_nose_tip', 'nose', 'Ponta nasal', BASKETBALL_V2_LANDMARKS.noseTip);
pushV2Lm('v2_nose_alar_L', 'nose', 'Asa nasal E', [9.0, 1106.0, 67.5]);
pushV2Lm('v2_nose_alar_R', 'nose', 'Asa nasal D', [-9.0, 1106.0, 67.5]);
pushV2Lm('v2_subnasale', 'nose', 'Subnasal', [0, 1101.0, 66.5]);
pushV2Lm('v2_mouth_up', 'mouth', 'Arco labial sup', [0, 1089.5, 65.5]);
pushV2Lm('v2_mouth_L', 'mouth', 'Comissura E', [14.5, 1085.0, 59.0]);
pushV2Lm('v2_mouth_R', 'mouth', 'Comissura D', [-14.5, 1085.0, 59.0]);
pushV2Lm('v2_mouth_mid', 'mouth', 'Centro labial', [0, 1085.0, 65.0]);
pushV2Lm('v2_mouth_low', 'mouth', 'Lábio inf', [0, 1080.0, 64.0]);
pushV2Lm('v2_mentolabial', 'mouth', 'Sulco mentolabial', [0, 1072.0, 58.0]);

// C. Pescoço, Trapézio, Tronco & Recorte 1:1 da Regata (102 marcos)
for (const st of BASKETBALL_V2_TORSO_STATIONS) {
  pushV2Lm(`v2_torso_f_${st.id}`, 'torso', `Frente ${st.label}`, [0, st.y, st.zf]);
  pushV2Lm(`v2_torso_b_${st.id}`, 'torso', `Costas ${st.label}`, [0, st.y, st.zb]);
  pushV2Lm(`v2_torso_L_${st.id}`, 'torso', `Contorno E ${st.label}`, [st.rx, st.y, 0]);
  pushV2Lm(`v2_torso_R_${st.id}`, 'torso', `Contorno D ${st.label}`, [-st.rx, st.y, 0]);
}
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  pushV2Lm(`v2_collar_top_${tag}`, 'torso', `Gola topo ${tag}`, [side * 54.0, 1030, 26]);
  pushV2Lm(`v2_collar_mid_${tag}`, 'torso', `Gola média ${tag}`, [side * 42.0, 1002, 48]);
  pushV2Lm(`v2_collar_bot_${tag}`, 'torso', `Gola base ${tag}`, [side * 16.0, 980, 62]);
  pushV2Lm(`v2_strap_out_top_${tag}`, 'torso', `Alça ext topo ${tag}`, [side * 78.0, 1022, 18]);
  pushV2Lm(`v2_strap_armhole_top_${tag}`, 'torso', `Cava topo ${tag}`, [side * 93.5, 1010, 12]);
  pushV2Lm(`v2_armhole_mid_${tag}`, 'torso', `Cava média ${tag}`, [side * 94.5, 950, 22]);
  pushV2Lm(`v2_armhole_bot_${tag}`, 'torso', `Cava base ${tag}`, [side * 96.5, 888, 14]);
  pushV2Lm(`v2_side_stripe_mid_${tag}`, 'torso', `Faixa lateral regata ${tag}`, [side * 95.0, 800, 0]);
  pushV2Lm(`v2_jersey_hem_${tag}`, 'torso', `Barra regata ${tag}`, [side * 92.6, 715, 0]);
}

// D. Braços 1:1 (13 estações x 4 pontos) + Mãos & 5 Dedos (114 marcos)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  for (const st of BASKETBALL_V2_ARM_STATIONS) {
    pushV2Lm(`v2_arm_out_${tag}_${st.id}`, 'arm', `${st.label} ext ${tag}`, [side * st.outerX, st.y, st.cz]);
    pushV2Lm(`v2_arm_in_${tag}_${st.id}`, 'arm', `${st.label} int ${tag}`, [side * st.innerX, st.y, st.cz]);
    pushV2Lm(`v2_arm_c_${tag}_${st.id}`, 'arm', `${st.label} centro ${tag}`, [side * st.cx, st.y, st.cz + st.rz * 0.65]);
  }
  pushV2Lm(`v2_palm_heel_${tag}`, 'hand', `Base palma ${tag}`, basketV2HandLocalToWorld(side, 10, 0, 0));
  pushV2Lm(`v2_palm_mid_${tag}`, 'hand', `Centro palma ${tag}`, basketV2HandLocalToWorld(side, 32, 0, 0));
  for (const ray of BASKETBALL_V2_FINGER_RAYS) {
    const uM = ray.u0 + (ray.u1 - ray.u0) * 0.54;
    const vM = ray.v0 + (ray.v1 - ray.v0) * 0.54;
    const nM = ray.n1 * 0.5 + 1.0;
    pushV2Lm(`v2_mcp_${ray.id}_${tag}`, 'hand', `MCP ${ray.label} ${tag}`, basketV2HandLocalToWorld(side, ray.u0, ray.v0, 0));
    pushV2Lm(`v2_pip_${ray.id}_${tag}`, 'hand', `PIP ${ray.label} ${tag}`, basketV2HandLocalToWorld(side, uM, vM, nM));
    pushV2Lm(`v2_tip_${ray.id}_${tag}`, 'hand', `Ponta ${ray.label} ${tag}`, basketV2HandLocalToWorld(side, ray.u1, ray.v1, ray.n1));
  }
}

// E. Bermuda, Pernas, Meias & Tênis em Perspectiva Frontal 1:1 (88 marcos)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  for (let i = 0; i < BASKETBALL_V2_SHORTS_STATIONS.length; i++) {
    const st = BASKETBALL_V2_SHORTS_STATIONS[i];
    pushV2Lm(`v2_shorts_out_${tag}_${i}`, 'leg', `Bermuda ext ${tag} ${st.y}`, [side * st.outerX, st.y, 0]);
    if (st.innerGapX > 0) {
      pushV2Lm(`v2_shorts_in_${tag}_${i}`, 'leg', `Bermuda int ${tag} ${st.y}`, [side * st.innerGapX, st.y, 0]);
    }
  }
  for (const st of BASKETBALL_V2_LEG_STATIONS) {
    pushV2Lm(`v2_leg_c_${tag}_${st.id}`, 'leg', `Perna centro ${tag} ${st.label}`, [side * st.cx, st.y, st.cz]);
    pushV2Lm(`v2_leg_out_${tag}_${st.id}`, 'leg', `Perna ext ${tag} ${st.label}`, [side * (st.cx + st.rx), st.y, st.cz]);
    pushV2Lm(`v2_leg_in_${tag}_${st.id}`, 'leg', `Perna int ${tag} ${st.label}`, [side * (st.cx - st.rx), st.y, st.cz]);
  }
  pushV2Lm(`v2_sneaker_collar_${tag}`, 'sneaker', `Cano tênis ${tag}`, [side * 101.2, 165, -4]);
  pushV2Lm(`v2_sneaker_tongue_${tag}`, 'sneaker', `Língua tênis ${tag}`, [side * 102.0, 178, 22]);
  pushV2Lm(`v2_sneaker_vamp_${tag}`, 'sneaker', `Cadarço tênis ${tag}`, [side * 106.0, 118, 44]);
  pushV2Lm(`v2_sneaker_toecap_${tag}`, 'sneaker', `Biqueira tênis ${tag}`, [side * 113.2, 74, 88]);
  pushV2Lm(`v2_sneaker_sole_out_${tag}`, 'sneaker', `Solado ext ${tag}`, [side * 156.5, 64, 38]);
  pushV2Lm(`v2_sneaker_sole_in_${tag}`, 'sneaker', `Solado int ${tag}`, [side * 69.5, 64, 38]);
  pushV2Lm(`v2_sneaker_heel_${tag}`, 'sneaker', `Calcanhar ${tag}`, [side * 96.0, 68, -32]);
}

export const ALL_BASKETBALL_V2_LANDMARKS: BasketballLandmark3D[] = lmV2List;

const V2_LM_LOOKUP = new Map<string, Vec3>(ALL_BASKETBALL_V2_LANDMARKS.map((l) => [l.id, l.pos]));
const v2Pos = (id: string): Vec3 => V2_LM_LOOKUP.get(id) ?? [0, 0, 0];

export const BASKETBALL_V2_LANDMARK_WIRE_CHAINS: Array<{ zone: BasketballLandmarkZone; pts: Vec3[] }> = [
  // Coroa do cabelo & faixa
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 20 }, (_, k) => v2Pos(`v2_hair_crown_${k}`)), v2Pos('v2_hair_crown_0')],
  },
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 12 }, (_, k) => v2Pos(`v2_hb_top_${k}`)), v2Pos('v2_hb_top_0')],
  },
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 12 }, (_, k) => v2Pos(`v2_hb_bot_${k}`)), v2Pos('v2_hb_bot_0')],
  },
  // Mandíbula & contorno facial
  {
    zone: 'jaw',
    pts: [
      ...BASKETBALL_V2_FACE_STATIONS.slice().reverse().map((s) => v2Pos(`v2_face_L_${s.id}`)),
      v2Pos('v2_face_f_chin_tip'),
      ...BASKETBALL_V2_FACE_STATIONS.map((s) => v2Pos(`v2_face_R_${s.id}`)),
    ],
  },
  // Contorno exato 1:1 do tronco, trapézio e pescoço
  {
    zone: 'torso',
    pts: BASKETBALL_V2_TORSO_STATIONS.map((s) => v2Pos(`v2_torso_L_${s.id}`)),
  },
  {
    zone: 'torso',
    pts: BASKETBALL_V2_TORSO_STATIONS.map((s) => v2Pos(`v2_torso_R_${s.id}`)),
  },
  // Recorte exato 1:1 da gola U e cavas da regata
  {
    zone: 'torso',
    pts: [
      v2Pos('v2_collar_top_L'),
      v2Pos('v2_collar_mid_L'),
      v2Pos('v2_collar_bot_L'),
      v2Pos('v2_collar_bot_R'),
      v2Pos('v2_collar_mid_R'),
      v2Pos('v2_collar_top_R'),
    ],
  },
  ...(['L', 'R'] as const).map((tag) => ({
    zone: 'torso' as BasketballLandmarkZone,
    pts: [
      v2Pos(`v2_collar_top_${tag}`),
      v2Pos(`v2_strap_out_top_${tag}`),
      v2Pos(`v2_strap_armhole_top_${tag}`),
      v2Pos(`v2_armhole_mid_${tag}`),
      v2Pos(`v2_armhole_bot_${tag}`),
      v2Pos(`v2_side_stripe_mid_${tag}`),
      v2Pos(`v2_jersey_hem_${tag}`),
    ],
  })),
  // Contornos externo e interno 1:1 dos braços e raios dos 5 dedos
  ...(['L', 'R'] as const).flatMap((tag) => [
    {
      zone: 'arm' as BasketballLandmarkZone,
      pts: BASKETBALL_V2_ARM_STATIONS.map((s) => v2Pos(`v2_arm_out_${tag}_${s.id}`)),
    },
    {
      zone: 'arm' as BasketballLandmarkZone,
      pts: BASKETBALL_V2_ARM_STATIONS.map((s) => v2Pos(`v2_arm_in_${tag}_${s.id}`)),
    },
    ...BASKETBALL_V2_FINGER_RAYS.map((ray) => ({
      zone: 'hand' as BasketballLandmarkZone,
      pts: [
        v2Pos(`v2_palm_mid_${tag}`),
        v2Pos(`v2_mcp_${ray.id}_${tag}`),
        v2Pos(`v2_pip_${ray.id}_${tag}`),
        v2Pos(`v2_tip_${ray.id}_${tag}`),
      ],
    })),
  ]),
  // Contorno 1:1 da bermuda, pernas e tênis
  ...(['L', 'R'] as const).flatMap((tag) => [
    {
      zone: 'leg' as BasketballLandmarkZone,
      pts: BASKETBALL_V2_SHORTS_STATIONS.map((_, i) => v2Pos(`v2_shorts_out_${tag}_${i}`)),
    },
    {
      zone: 'leg' as BasketballLandmarkZone,
      pts: BASKETBALL_V2_LEG_STATIONS.map((s) => v2Pos(`v2_leg_out_${tag}_${s.id}`)),
    },
    {
      zone: 'leg' as BasketballLandmarkZone,
      pts: BASKETBALL_V2_LEG_STATIONS.map((s) => v2Pos(`v2_leg_in_${tag}_${s.id}`)),
    },
    {
      zone: 'sneaker' as BasketballLandmarkZone,
      pts: [
        v2Pos(`v2_sneaker_collar_${tag}`),
        v2Pos(`v2_sneaker_tongue_${tag}`),
        v2Pos(`v2_sneaker_vamp_${tag}`),
        v2Pos(`v2_sneaker_toecap_${tag}`),
        v2Pos(`v2_sneaker_sole_out_${tag}`),
        v2Pos(`v2_sneaker_heel_${tag}`),
        v2Pos(`v2_sneaker_sole_in_${tag}`),
        v2Pos(`v2_sneaker_toecap_${tag}`),
      ],
    },
  ]),
];
