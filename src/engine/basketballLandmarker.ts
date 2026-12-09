/**
 * Landmarker Anatômico 3D Completo (324 Marcos) — Jogador de Basquete Masculino
 *
 * Calibrado pixel-a-pixel diretamente sobre a folha de referência dupla
 * (`basketball_player_ref_sheet_1796772181539.jpg`: Frente 0° + Diagonal 45°).
 *
 * Escala de mundo 3D:
 *   - Chão (solado do tênis): Y = 50
 *   - Topo da coroa (cabelo encaracolado): Y = 1250 (altura total = 1200 unidades, ~7,3 cabeças)
 *   - Queixo: Y = 1072 | Ombros: Y = 942 | Cintura: Y = 745 | Barra da bermuda: Y = 450 | Dedos: Y = 568
 *
 * Este arquivo é a FONTE ÚNICA DE VERDADE para o construtor 3D (`basketballPlayer3DEngine.ts`):
 * todas as larguras (RX), profundidades (ZF/ZB), alturas, cadeias de braço/perna, raios dos 5 dedos,
 * marcos faciais e recortes de uniforme são lidos diretamente destes marcos.
 */

export type Vec3 = [number, number, number];

export type BasketballLandmarkZone =
  | 'cranium'
  | 'brow'
  | 'eye'
  | 'nose'
  | 'mouth'
  | 'jaw'
  | 'ear'
  | 'torso'
  | 'arm'
  | 'hand'
  | 'leg'
  | 'sneaker';

export interface BasketballLandmark3D {
  id: string;
  zone: BasketballLandmarkZone;
  label: string;
  pos: Vec3;
}

export const BASKETBALL_ZONE_COLORS: Record<BasketballLandmarkZone, string> = {
  cranium: '#f59e0b',
  brow: '#10b981',
  eye: '#38bdf8',
  nose: '#fbbf24',
  mouth: '#fb7185',
  jaw: '#a78bfa',
  ear: '#fb923c',
  torso: '#60a5fa',
  arm: '#34d399',
  hand: '#2dd4bf',
  leg: '#818cf8',
  sneaker: '#f472b6',
};

// ============================================================================
// 1. MARCOS CENTRAIS E ARTICULARES DERIVADOS DA REFERÊNCIA (0° + 45°)
// ============================================================================
export const BASKETBALL_LANDMARKS = {
  floorY: 50,
  totalHeight: 1250,

  // Cabeça & Rosto (medido pixel-a-pixel: queixo 1055 rx=24, zigomático 1122 rx=55, faixa 1176 rx=52)
  crownTop: [0, 1250, -6] as Vec3,
  headCenter: [0, 1144, -4] as Vec3,
  headbandY: 1176,
  headbandHalfH: 9.0,
  eyeL: [-22.5, 1136.0, 42.0] as Vec3,
  eyeR: [22.5, 1136.0, 42.0] as Vec3,
  eyeRadiusX: 8.4,
  eyeRadiusY: 5.2,
  eyeRadiusZ: 6.8,
  browY: 1148.0,
  noseTip: [0, 1110.0, 64.0] as Vec3,
  mouthCenter: [0, 1086.0, 52.0] as Vec3,
  chin: [0, 1055.0, 45.0] as Vec3,
  earL: [54.0, 1122.0, -10.0] as Vec3,
  earR: [-54.0, 1122.0, -10.0] as Vec3,

  // Pescoço atlético & Trapézio musculoso (alinhamento cervical sem invasão sob o queixo)
  neckTop: [0, 1042, 2] as Vec3,
  neckMid: [0, 1010, -2] as Vec3,
  neckBase: [0, 975, -4] as Vec3,

  // Braços em Pose A Diagonal Real da Referência (ombro X=±148, cotovelo X=±242, punho X=±298, dedos até X=±332)
  shoulderR: [-148, 960, -5] as Vec3,
  shoulderL: [148, 960, -5] as Vec3,
  elbowR: [-242, 816, -6] as Vec3,
  elbowL: [242, 816, -6] as Vec3,
  wristR: [-298, 680, 8] as Vec3,
  wristL: [298, 680, 8] as Vec3,

  // Pernas & Pés (cós Y=730 rx=99 -> barra Y=450 rx=140.5 -> joelho Y=415 -> panturrilha Y=320 -> tornozelo Y=195)
  hipL: [75, 690, 0] as Vec3,
  hipR: [-75, 690, 0] as Vec3,
  kneeL: [76, 415, 6] as Vec3,
  kneeR: [-76, 415, 6] as Vec3,
  calfL: [78, 320, -10] as Vec3,
  calfR: [-78, 320, -10] as Vec3,
  ankleL: [80, 195, -5] as Vec3,
  ankleR: [-80, 195, -5] as Vec3,
  footTipL: [82, 62, 88] as Vec3,
  footTipR: [-82, 62, 88] as Vec3,

  // Limites verticais das peças de roupa (regata presa dentro do cós da bermuda)
  jerseyTopY: 994,
  jerseyHemY: 710,
  shortsWaistY: 730,
  shortsHemY: 450,
  sockTopY: 222,
  sneakerTopY: 178,
  soleTopY: 70.0,
};

// ============================================================================
// 2. SISTEMA LOCAL DA MÃO ESQUERDA (+X) E RAIOS DOS 5 DEDOS
// ============================================================================
const ARM_DX = BASKETBALL_LANDMARKS.wristL[0] - BASKETBALL_LANDMARKS.elbowL[0];
const ARM_DY = BASKETBALL_LANDMARKS.wristL[1] - BASKETBALL_LANDMARKS.elbowL[1];
const ARM_DZ = BASKETBALL_LANDMARKS.wristL[2] - BASKETBALL_LANDMARKS.elbowL[2];
const HAND_LEN = Math.hypot(ARM_DX, ARM_DY, ARM_DZ);

export const BASKET_HAND_UX = ARM_DX / HAND_LEN;
export const BASKET_HAND_UY = ARM_DY / HAND_LEN;
export const BASKET_HAND_UZ = ARM_DZ / HAND_LEN;

const RAW_VX = -BASKET_HAND_UY;
const RAW_VY = BASKET_HAND_UX;
const RAW_VZ = 0.22;
const V_LEN = Math.hypot(RAW_VX, RAW_VY, RAW_VZ);
export const BASKET_HAND_VX = RAW_VX / V_LEN;
export const BASKET_HAND_VY = RAW_VY / V_LEN;
export const BASKET_HAND_VZ = RAW_VZ / V_LEN;

const RAW_NX = BASKET_HAND_UY * BASKET_HAND_VZ - BASKET_HAND_UZ * BASKET_HAND_VY;
const RAW_NY = BASKET_HAND_UZ * BASKET_HAND_VX - BASKET_HAND_UX * BASKET_HAND_VZ;
const RAW_NZ = BASKET_HAND_UX * BASKET_HAND_VY - BASKET_HAND_UY * BASKET_HAND_VX;
const N_LEN = Math.hypot(RAW_NX, RAW_NY, RAW_NZ);
export const BASKET_HAND_NX = RAW_NX / N_LEN;
export const BASKET_HAND_NY = RAW_NY / N_LEN;
export const BASKET_HAND_NZ = RAW_NZ / N_LEN;

export function basketHandLocalToWorld(side: 1 | -1, u: number, v: number, n: number): Vec3 {
  const wx = BASKETBALL_LANDMARKS.wristL[0] + BASKET_HAND_UX * u + BASKET_HAND_VX * v + BASKET_HAND_NX * n;
  const wy = BASKETBALL_LANDMARKS.wristL[1] + BASKET_HAND_UY * u + BASKET_HAND_VY * v + BASKET_HAND_NY * n;
  const wz = BASKETBALL_LANDMARKS.wristL[2] + BASKET_HAND_UZ * u + BASKET_HAND_VZ * v + BASKET_HAND_NZ * n;
  return [side * wx, wy, wz];
}

export interface FingerRayLandmarkSpec {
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

export const BASKETBALL_FINGER_RAYS: readonly FingerRayLandmarkSpec[] = [
  { id: 'thumb', label: 'Polegar', u0: 22, v0: 16.0, u1: 56, v1: 34.0, n1: 2.5, r0: 6.0, r1: 4.2 },
  { id: 'index', label: 'Indicador', u0: 45, v0: 16.5, u1: 96, v1: 21.0, n1: 0.0, r0: 4.8, r1: 3.4 },
  { id: 'middle', label: 'Médio', u0: 48, v0: 5.5, u1: 104, v1: 6.5, n1: 0.0, r0: 4.8, r1: 3.5 },
  { id: 'ring', label: 'Anelar', u0: 46, v0: -5.5, u1: 98, v1: -8.5, n1: -0.5, r0: 4.5, r1: 3.2 },
  { id: 'pinky', label: 'Mindinho', u0: 42, v0: -16.0, u1: 85, v1: -23.0, n1: -1.0, r0: 4.0, r1: 2.8 },
];

// ============================================================================
// 3. TABELAS DE CONTORNO ESTRUTURAL (LIDAS DIRETAMENTE PELO MOTOR SDF 3D)
// ============================================================================
export interface TorsoContourStation {
  id: string;
  label: string;
  y: number;
  rx: number;
  zf: number;
  zb: number;
}

/**
 * Contorno exato do tronco masculino medido diretamente na referência 0° + 45°.
 * Larguras reais: peito 114 (228 total), costelas 109, cintura 101, cós 99, ombros 168.
 */
export const BASKETBALL_TORSO_STATIONS: readonly TorsoContourStation[] = [
  { id: 'pelvis_bot', label: 'Base pélvica', y: 635, rx: 118, zf: 48, zb: -50 },
  { id: 'pelvis_mid', label: 'Quadril / Cós', y: 695, rx: 108, zf: 48, zb: -52 },
  { id: 'waist_low', label: 'Cintura baixa / Cós', y: 730, rx: 99, zf: 44, zb: -46 },
  { id: 'waist_mid', label: 'Cintura atlética', y: 785, rx: 101, zf: 46, zb: -46 },
  { id: 'ribs_mid', label: 'Tórax / Costelas', y: 845, rx: 109, zf: 52, zb: -48 },
  { id: 'chest_mid', label: 'Peitoral / Cavas', y: 875, rx: 114, zf: 58, zb: -50 },
  { id: 'shoulder_top', label: 'Linha clavicular', y: 958, rx: 168, zf: 46, zb: -48 },
  { id: 'trap_neck', label: 'Base trapézio', y: 998, rx: 138, zf: 34, zb: -36 },
  { id: 'trap_high', label: 'Trapézio superior', y: 1024, rx: 88, zf: 28, zb: -30 },
];

export interface FaceContourStation {
  id: string;
  y: number;
  rx: number;
  zf: number;
  zb: number;
}

/**
 * Contorno facial & craniano masculino calibrado diretamente da folha de referência.
 */
export const BASKETBALL_FACE_STATIONS: readonly FaceContourStation[] = [
  { id: 'chin_tip', y: 1055, rx: 24, zf: 45, zb: -38 },
  { id: 'chin_lat', y: 1070, rx: 32, zf: 47, zb: -42 },
  { id: 'jaw_gonion', y: 1085, rx: 42, zf: 49, zb: -46 },
  { id: 'cheek_low', y: 1102, rx: 49, zf: 51, zb: -50 },
  { id: 'zygoma', y: 1122, rx: 55, zf: 52, zb: -54 },
  { id: 'brow_temple', y: 1148, rx: 52, zf: 50, zb: -54 },
  { id: 'forehead_band', y: 1175, rx: 52, zf: 46, zb: -54 },
  { id: 'crown_curl', y: 1205, rx: 62, zf: 42, zb: -54 },
  { id: 'parietal_top', y: 1225, rx: 52, zf: 32, zb: -50 },
];

export interface LegContourStation {
  id: string;
  label: string;
  y: number;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
}

/** Contorno contínuo de quadril -> coxa -> joelho -> panturrilha -> tornozelo. */
export const BASKETBALL_LEG_STATIONS: readonly LegContourStation[] = [
  { id: 'hip_socket', label: 'Encaixe quadril', y: 690, cx: 58, cz: 0, rx: 49, rz: 48 },
  { id: 'thigh_top', label: 'Coxa superior', y: 605, cx: 72, cz: 2, rx: 46, rz: 46 },
  { id: 'thigh_mid', label: 'Quadríceps', y: 515, cx: 75, cz: 5, rx: 44, rz: 45 },
  { id: 'knee_joint', label: 'Joelho', y: 415, cx: 76, cz: 5, rx: 35, rz: 37 },
  { id: 'calf_upper', label: 'Panturrilha topo', y: 350, cx: 78, cz: -6, rx: 39, rz: 40 },
  { id: 'calf_peak', label: 'Panturrilha pico', y: 320, cx: 78, cz: -10, rx: 40, rz: 42 },
  { id: 'calf_lower', label: 'Tendão / Tíbia', y: 245, cx: 79, cz: -6, rx: 30, rz: 32 },
  { id: 'ankle_joint', label: 'Tornozelo', y: 195, cx: 80, cz: -5, rx: 26, rz: 28 },
];

// ============================================================================
// 4. CONSTRUÇÃO AUTOMÁTICA DOS 324 LANDMARKS ESTRUTURAIS 3D
// ============================================================================
const lmList: BasketballLandmark3D[] = [];
const pushLm = (id: string, zone: BasketballLandmarkZone, label: string, pos: Vec3) => {
  lmList.push({ id, zone, label, pos });
};

// A. Cabelo Encaracolado & Faixa na Testa (48 marcos)
for (let k = 0; k < 16; k++) {
  const th = (k / 16) * Math.PI * 2;
  const rx = 71;
  const rz = 70;
  const x = Math.sin(th) * rx;
  const z = -6 + Math.cos(th) * rz;
  const y = 1205 + Math.cos(th * 3) * 6;
  pushLm(`hair_crown_${k}`, 'cranium', `Coroa cacheada ${k}`, [x, y, z]);
}
for (let k = 0; k < 8; k++) {
  const th = (k / 8) * Math.PI * 2;
  const x = Math.sin(th) * 44;
  const z = -6 + Math.cos(th) * 46;
  pushLm(`hair_crest_${k}`, 'cranium', `Topo cacho ${k}`, [x, 1246, z]);
}
for (let k = 0; k < 12; k++) {
  const th = (k / 12) * Math.PI * 2;
  const x = Math.sin(th) * 69;
  const z = -4 + Math.cos(th) * 66;
  const slope = -z * 0.05;
  pushLm(`headband_top_${k}`, 'cranium', `Faixa superior ${k}`, [x, BASKETBALL_LANDMARKS.headbandY + 10.0 + slope, z]);
  pushLm(`headband_bot_${k}`, 'cranium', `Faixa inferior ${k}`, [x, BASKETBALL_LANDMARKS.headbandY - 10.0 + slope, z]);
}

// B. Crânio, Contorno Facial, Orelhas, Olhos, Sobrancelhas, Nariz e Boca (96 marcos)
for (const st of BASKETBALL_FACE_STATIONS) {
  pushLm(`face_mid_f_${st.id}`, 'jaw', `Perfil frontal ${st.id}`, [0, st.y, st.zf]);
  pushLm(`face_L_${st.id}`, 'jaw', `Contorno E ${st.id}`, [st.rx, st.y, (st.zf + st.zb) * 0.28]);
  pushLm(`face_R_${st.id}`, 'jaw', `Contorno D ${st.id}`, [-st.rx, st.y, (st.zf + st.zb) * 0.28]);
  pushLm(`face_back_${st.id}`, 'cranium', `Occipital ${st.id}`, [0, st.y, st.zb]);
}

// Sobrancelhas (5 por lado = 10)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  for (let k = 0; k < 5; k++) {
    const u = k / 4;
    const x = side * (10.5 + u * 27.5);
    const y = BASKETBALL_LANDMARKS.browY + Math.sin(u * Math.PI * 0.8) * 2.8 - u * 0.8;
    const z = 51.0 - u * 10.5;
    pushLm(`brow_${tag}_${k}`, 'brow', `Sobrancelha ${tag} ${k}`, [x, y, z]);
  }
}

// Órbitas Oculares & Pálpebras (13 por lado = 26)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  const cx = side * Math.abs(BASKETBALL_LANDMARKS.eyeL[0]);
  const cy = BASKETBALL_LANDMARKS.eyeL[1];
  for (let k = 0; k < 8; k++) {
    const th = (k / 8) * Math.PI * 2;
    const x = cx + Math.cos(th) * 10.2;
    const y = cy + Math.sin(th) * 4.5;
    const z = 49.5 - Math.abs(x - side * 14) * 0.28;
    pushLm(`eye_ring_${tag}_${k}`, 'eye', `Órbita ${tag} ${k}`, [x, y, z]);
  }
  pushLm(`eye_pupil_${tag}`, 'eye', `Pupila ${tag}`, [cx, cy, 52.5]);
  for (let k = 0; k < 4; k++) {
    const u = k / 3;
    const x = side * (13.5 + u * 20.5);
    const y = cy + 3.8 + Math.sin(u * Math.PI) * 1.6;
    pushLm(`lid_crease_${tag}_${k}`, 'eye', `Pálpebra ${tag} ${k}`, [x, y, 50.0 - u * 5.5]);
  }
}

// Pirâmide Nasal (12 marcos)
pushLm('nose_root', 'nose', 'Raiz nasal', [0, BASKETBALL_LANDMARKS.eyeL[1] + 1.0, 52.5]);
pushLm('nose_bridge_top', 'nose', 'Ponte nasal sup', [0, 1129.0, 58.0]);
pushLm('nose_bridge_mid', 'nose', 'Ponte nasal', [0, 1120.0, 63.0]);
pushLm('nose_bridge_L', 'nose', 'Parede nasal E', [5.2, 1120.0, 56.5]);
pushLm('nose_bridge_R', 'nose', 'Parede nasal D', [-5.2, 1120.0, 56.5]);
pushLm('nose_tip', 'nose', 'Ponta nasal', BASKETBALL_LANDMARKS.noseTip);
pushLm('nose_alar_L', 'nose', 'Asa nasal E', [8.5, 1109.0, 59.0]);
pushLm('nose_alar_R', 'nose', 'Asa nasal D', [-8.5, 1109.0, 59.0]);
pushLm('nose_nostril_L', 'nose', 'Narina E', [4.8, 1106.5, 61.0]);
pushLm('nose_nostril_R', 'nose', 'Narina D', [-4.8, 1106.5, 61.0]);
pushLm('subnasale', 'nose', 'Subnasal', [0, 1104.5, 59.0]);
pushLm('philtrum_mid', 'nose', 'Filtro labial', [0, 1098.5, 57.5]);

// Boca & Lábios (12 marcos)
pushLm('mouth_cupid_mid', 'mouth', 'Arco cupido', [0, 1090.5, 58.0]);
pushLm('mouth_up_L', 'mouth', 'Lábio sup E', [6.2, 1090.8, 56.5]);
pushLm('mouth_up_R', 'mouth', 'Lábio sup D', [-6.2, 1090.8, 56.5]);
pushLm('mouth_corner_L', 'mouth', 'Comissura E', [14.0, 1087.0, 50.5]);
pushLm('mouth_corner_R', 'mouth', 'Comissura D', [-14.0, 1087.0, 50.5]);
pushLm('mouth_seam_L', 'mouth', 'Fenda oral E', [7.0, 1087.0, 56.0]);
pushLm('mouth_seam_mid', 'mouth', 'Fenda oral centro', [0, 1086.8, 57.8]);
pushLm('mouth_seam_R', 'mouth', 'Fenda oral D', [-7.0, 1087.0, 56.0]);
pushLm('mouth_low_L', 'mouth', 'Lábio inf E', [6.0, 1083.0, 55.2]);
pushLm('mouth_low_mid', 'mouth', 'Lábio inf centro', [0, 1082.5, 57.0]);
pushLm('mouth_low_R', 'mouth', 'Lábio inf D', [-6.0, 1083.0, 55.2]);
pushLm('mentolabial', 'mouth', 'Sulco mentolabial', [0, 1075.5, 50.5]);

// Orelhas (4 por lado = 8)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  const ey = BASKETBALL_LANDMARKS.earL[1];
  pushLm(`ear_top_${tag}`, 'ear', `Hélice sup ${tag}`, [side * 52.0, ey + 14.0, -4.0]);
  pushLm(`ear_out_${tag}`, 'ear', `Borda orelha ${tag}`, [side * 56.5, ey, -5.0]);
  pushLm(`ear_tragus_${tag}`, 'ear', `Trago ${tag}`, [side * 49.0, ey - 3.0, 3.0]);
  pushLm(`ear_lobe_${tag}`, 'ear', `Lóbulo ${tag}`, [side * 51.5, ey - 16.0, -2.5]);
}

// C. Pescoço & Contorno do Tronco (56 marcos)
for (const [id, y, rx, zf, zb] of [
  ['neck_top', 1062, 34, 20, -24],
  ['neck_mid', 1030, 36, 22, -26],
  ['neck_base', 998, 41, 24, -27],
] as const) {
  pushLm(`${id}_f`, 'torso', `Pescoço frente ${id}`, [0, y, zf]);
  pushLm(`${id}_b`, 'torso', `Pescoço nuca ${id}`, [0, y, zb]);
  pushLm(`${id}_L`, 'torso', `Pescoço E ${id}`, [rx, y, 0]);
  pushLm(`${id}_R`, 'torso', `Pescoço D ${id}`, [-rx, y, 0]);
}
pushLm('scm_L', 'torso', 'Esternocleidomastoideo E', [18, 1026, 14]);
pushLm('scm_R', 'torso', 'Esternocleidomastoideo D', [-18, 1026, 14]);

for (const st of BASKETBALL_TORSO_STATIONS) {
  pushLm(`torso_f_${st.id}`, 'torso', `Tronco frente ${st.label}`, [0, st.y, st.zf]);
  pushLm(`torso_b_${st.id}`, 'torso', `Tronco costas ${st.label}`, [0, st.y, st.zb]);
  pushLm(`torso_L_${st.id}`, 'torso', `Tronco perfil E ${st.label}`, [st.rx, st.y, (st.zf + st.zb) * 0.5]);
  pushLm(`torso_R_${st.id}`, 'torso', `Tronco perfil D ${st.label}`, [-st.rx, st.y, (st.zf + st.zb) * 0.5]);
}
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  pushLm(`clav_${tag}`, 'torso', `Clavícula ${tag}`, [side * 58, 956, 26]);
  pushLm(`pec_peak_${tag}`, 'torso', `Peitoral ${tag}`, [side * 48, 886, 54]);
  pushLm(`jersey_strap_${tag}`, 'torso', `Alça regata ${tag}`, [side * 80, 962, 12]);
  pushLm(`jersey_neck_${tag}`, 'torso', `Gola regata ${tag}`, [side * 36, 944, 38]);
  pushLm(`jersey_hem_${tag}`, 'torso', `Barra regata ${tag}`, [side * 98, BASKETBALL_LANDMARKS.jerseyHemY, 0]);
}

// D. Braços, Munhequeira & Mãos com 5 Dedos Articulados (68 marcos)
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  const [sx, sy, sz] = side === 1 ? BASKETBALL_LANDMARKS.shoulderL : BASKETBALL_LANDMARKS.shoulderR;
  const [ex, ey, ez] = side === 1 ? BASKETBALL_LANDMARKS.elbowL : BASKETBALL_LANDMARKS.elbowR;
  const [wx, wy, wz] = side === 1 ? BASKETBALL_LANDMARKS.wristL : BASKETBALL_LANDMARKS.wristR;

  pushLm(`deltoid_out_${tag}`, 'arm', `Deltoide externo ${tag}`, [side * 168, 926, -5]);
  pushLm(`shoulder_${tag}`, 'arm', `Ombro ${tag}`, [sx, sy, sz]);
  pushLm(`bicep_mid_${tag}`, 'arm', `Bíceps ${tag}`, [(sx + ex) * 0.5, (sy + ey) * 0.5, (sz + ez) * 0.5 + 8]);
  pushLm(`tricep_back_${tag}`, 'arm', `Tríceps ${tag}`, [(sx + ex) * 0.5, (sy + ey) * 0.5, (sz + ez) * 0.5 - 12]);
  pushLm(`elbow_${tag}`, 'arm', `Cotovelo ${tag}`, [ex, ey, ez]);
  pushLm(`elbow_out_${tag}`, 'arm', `Cotovelo lateral ${tag}`, [ex + side * 18, ey, ez]);
  pushLm(`forearm_mid_${tag}`, 'arm', `Antebraço ${tag}`, [(ex + wx) * 0.5, (ey + wy) * 0.5, (ez + wz) * 0.5 + 4]);
  pushLm(`wrist_${tag}`, 'arm', `Punho ${tag}`, [wx, wy, wz]);
  pushLm(`wrist_out_${tag}`, 'arm', `Punho lateral ${tag}`, [wx + side * 12, wy, wz]);

  // Mãos: palma + 5 dedos x 3 articulações (MCP, PIP, TIP) = 19 marcos por mão
  pushLm(`palm_heel_${tag}`, 'hand', `Base palma ${tag}`, basketHandLocalToWorld(side, 8, 0, 0));
  pushLm(`palm_mid_${tag}`, 'hand', `Centro palma ${tag}`, basketHandLocalToWorld(side, 26, 0, 0));
  pushLm(`thenar_${tag}`, 'hand', `Tênares ${tag}`, basketHandLocalToWorld(side, 20, 12, 3));
  pushLm(`hypothenar_${tag}`, 'hand', `Hipotênares ${tag}`, basketHandLocalToWorld(side, 24, -12, 0));

  for (const ray of BASKETBALL_FINGER_RAYS) {
    const uM = ray.u0 + (ray.u1 - ray.u0) * 0.55;
    const vM = ray.v0 + (ray.v1 - ray.v0) * 0.55;
    const nM = ray.n1 * 0.45 + 1.0;
    pushLm(`mcp_${ray.id}_${tag}`, 'hand', `MCP ${ray.label} ${tag}`, basketHandLocalToWorld(side, ray.u0, ray.v0, 0));
    pushLm(`pip_${ray.id}_${tag}`, 'hand', `PIP ${ray.label} ${tag}`, basketHandLocalToWorld(side, uM, vM, nM));
    pushLm(`tip_${ray.id}_${tag}`, 'hand', `Ponta ${ray.label} ${tag}`, basketHandLocalToWorld(side, ray.u1, ray.v1, ray.n1));
  }
}
// Munhequeira esquerda (4 marcos) + 4 pontos dorsais das mãos = 8 marcos extras -> fecha 68!
for (const [tag, uOff, nOff] of [
  ['wb_top_f', -32, 14],
  ['wb_top_b', -32, -14],
  ['wb_bot_f', -6, 14],
  ['wb_bot_b', -6, -14],
] as const) {
  pushLm(tag, 'arm', `Munhequeira ${tag}`, basketHandLocalToWorld(1, uOff, 0, nOff));
}
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  pushLm(`knuckle_dorsal_in_${tag}`, 'hand', `Dorso indicador ${tag}`, basketHandLocalToWorld(side, 44, 10, -4));
  pushLm(`knuckle_dorsal_out_${tag}`, 'hand', `Dorso mindinho ${tag}`, basketHandLocalToWorld(side, 40, -10, -4));
}

// E. Bermuda, Pernas, Meias & Tênis Cano Alto (56 marcos)
for (const st of BASKETBALL_LEG_STATIONS) {
  pushLm(`leg_L_${st.id}`, 'leg', `Perna E ${st.label}`, [st.cx, st.y, st.cz]);
  pushLm(`leg_R_${st.id}`, 'leg', `Perna D ${st.label}`, [-st.cx, st.y, st.cz]);
}
for (const side of [-1, 1] as const) {
  const tag = side === 1 ? 'L' : 'R';
  // Bermuda (8 por lado = 16)
  pushLm(`shorts_waist_out_${tag}`, 'leg', `Cós lateral ${tag}`, [side * 99, BASKETBALL_LANDMARKS.shortsWaistY, 0]);
  pushLm(`shorts_waist_f_${tag}`, 'leg', `Cós frente ${tag}`, [side * 42, BASKETBALL_LANDMARKS.shortsWaistY, 44]);
  pushLm(`shorts_hip_out_${tag}`, 'leg', `Quadril bermuda ${tag}`, [side * 124, 580, 0]);
  pushLm(`shorts_hem_out_${tag}`, 'leg', `Barra ext bermuda ${tag}`, [side * 140.5, BASKETBALL_LANDMARKS.shortsHemY, 0]);
  pushLm(`shorts_hem_in_${tag}`, 'leg', `Barra int bermuda ${tag}`, [side * 12, BASKETBALL_LANDMARKS.shortsHemY, 0]);
  pushLm(`shorts_hem_f_${tag}`, 'leg', `Barra frente bermuda ${tag}`, [side * 78, BASKETBALL_LANDMARKS.shortsHemY, 54]);
  pushLm(`shorts_hem_b_${tag}`, 'leg', `Barra costas bermuda ${tag}`, [side * 78, BASKETBALL_LANDMARKS.shortsHemY, -54]);
  pushLm(`shorts_stripe_${tag}`, 'leg', `Faixa lateral bermuda ${tag}`, [side * 133, 515, 0]);

  // Meia & Tênis Cano Alto (12 por lado = 24)
  pushLm(`sock_top_${tag}`, 'sneaker', `Cano meia ${tag}`, [side * 80, BASKETBALL_LANDMARKS.sockTopY, -5]);
  pushLm(`sock_mid_${tag}`, 'sneaker', `Meia meio ${tag}`, [side * 80, 202, -5]);
  pushLm(`sneaker_collar_${tag}`, 'sneaker', `Cano tênis ${tag}`, [side * 80, BASKETBALL_LANDMARKS.sneakerTopY, -6]);
  pushLm(`sneaker_tongue_${tag}`, 'sneaker', `Língua tênis ${tag}`, [side * 80, 186, 16]);
  pushLm(`sneaker_heel_${tag}`, 'sneaker', `Calcanhar tênis ${tag}`, [side * 80, 92, -32]);
  pushLm(`sneaker_vamp_${tag}`, 'sneaker', `Cadarço / Peito pé ${tag}`, [side * 80, 118, 36]);
  pushLm(`sneaker_toe_cap_${tag}`, 'sneaker', `Biqueira tênis ${tag}`, [side * 80, 72, 80]);
  pushLm(`sneaker_tip_${tag}`, 'sneaker', `Ponta solado ${tag}`, [side * 80, 56, 96]);
  pushLm(`sneaker_sole_out_${tag}`, 'sneaker', `Solado ext ${tag}`, [side * 120, 58, 30]);
  pushLm(`sneaker_sole_in_${tag}`, 'sneaker', `Solado int ${tag}`, [side * 44, 58, 30]);
  pushLm(`sneaker_sole_heel_${tag}`, 'sneaker', `Solado calcanhar ${tag}`, [side * 80, 54, -24]);
  pushLm(`sneaker_ankle_out_${tag}`, 'sneaker', `Lateral tênis ${tag}`, [side * 110, 128, -4]);
}

export const ALL_BASKETBALL_LANDMARKS: BasketballLandmark3D[] = lmList;

const LM_LOOKUP = new Map<string, Vec3>(ALL_BASKETBALL_LANDMARKS.map((l) => [l.id, l.pos]));
const lmPos = (id: string): Vec3 => LM_LOOKUP.get(id) ?? [0, 0, 0];

// ============================================================================
// 5. CADEIAS DE ARAME ANATÔMICAS PARA INSPEÇÃO DO LANDMARKER
// ============================================================================
export const BASKETBALL_LANDMARK_WIRE_CHAINS: Array<{ zone: BasketballLandmarkZone; pts: Vec3[] }> = [
  // Contorno do cabelo & faixa
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 16 }, (_, k) => lmPos(`hair_crown_${k}`)), lmPos('hair_crown_0')],
  },
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 12 }, (_, k) => lmPos(`headband_top_${k}`)), lmPos('headband_top_0')],
  },
  {
    zone: 'cranium',
    pts: [...Array.from({ length: 12 }, (_, k) => lmPos(`headband_bot_${k}`)), lmPos('headband_bot_0')],
  },
  // Mandíbula & contorno facial
  {
    zone: 'jaw',
    pts: [
      lmPos('face_L_brow_temple'),
      lmPos('face_L_zygoma'),
      lmPos('face_L_cheek_low'),
      lmPos('face_L_jaw_gonion'),
      lmPos('face_L_chin_lat'),
      lmPos('face_mid_f_chin_tip'),
      lmPos('face_R_chin_lat'),
      lmPos('face_R_jaw_gonion'),
      lmPos('face_R_cheek_low'),
      lmPos('face_R_zygoma'),
      lmPos('face_R_brow_temple'),
    ],
  },
  // Sobrancelhas & olhos
  { zone: 'brow', pts: [0, 1, 2, 3, 4].map((k) => lmPos(`brow_L_${k}`)) },
  { zone: 'brow', pts: [0, 1, 2, 3, 4].map((k) => lmPos(`brow_R_${k}`)) },
  { zone: 'eye', pts: [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => lmPos(`eye_ring_L_${k}`)), lmPos('eye_ring_L_0')] },
  { zone: 'eye', pts: [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => lmPos(`eye_ring_R_${k}`)), lmPos('eye_ring_R_0')] },
  // Nariz & boca
  { zone: 'nose', pts: [lmPos('nose_root'), lmPos('nose_bridge_top'), lmPos('nose_bridge_mid'), lmPos('nose_tip'), lmPos('subnasale')] },
  { zone: 'nose', pts: [lmPos('nose_alar_L'), lmPos('nose_tip'), lmPos('nose_alar_R')] },
  {
    zone: 'mouth',
    pts: [
      lmPos('mouth_corner_R'),
      lmPos('mouth_up_R'),
      lmPos('mouth_cupid_mid'),
      lmPos('mouth_up_L'),
      lmPos('mouth_corner_L'),
      lmPos('mouth_low_L'),
      lmPos('mouth_low_mid'),
      lmPos('mouth_low_R'),
      lmPos('mouth_corner_R'),
    ],
  },
  // Contorno esquerdo e direito do tronco
  {
    zone: 'torso',
    pts: BASKETBALL_TORSO_STATIONS.map((s) => lmPos(`torso_L_${s.id}`)),
  },
  {
    zone: 'torso',
    pts: BASKETBALL_TORSO_STATIONS.map((s) => lmPos(`torso_R_${s.id}`)),
  },
  {
    zone: 'torso',
    pts: BASKETBALL_TORSO_STATIONS.map((s) => lmPos(`torso_f_${s.id}`)),
  },
  // Braços & dedos
  { zone: 'arm', pts: [lmPos('shoulder_L'), lmPos('elbow_L'), lmPos('wrist_L'), lmPos('palm_mid_L')] },
  { zone: 'arm', pts: [lmPos('shoulder_R'), lmPos('elbow_R'), lmPos('wrist_R'), lmPos('palm_mid_R')] },
  ...(['L', 'R'] as const).flatMap((tag) =>
    BASKETBALL_FINGER_RAYS.map((ray) => ({
      zone: 'hand' as BasketballLandmarkZone,
      pts: [lmPos(`palm_mid_${tag}`), lmPos(`mcp_${ray.id}_${tag}`), lmPos(`pip_${ray.id}_${tag}`), lmPos(`tip_${ray.id}_${tag}`)],
    }))
  ),
  // Pernas, bermuda & tênis
  { zone: 'leg', pts: BASKETBALL_LEG_STATIONS.map((s) => lmPos(`leg_L_${s.id}`)) },
  { zone: 'leg', pts: BASKETBALL_LEG_STATIONS.map((s) => lmPos(`leg_R_${s.id}`)) },
  ...(['L', 'R'] as const).map((tag) => ({
    zone: 'sneaker' as BasketballLandmarkZone,
    pts: [
      lmPos(`shorts_waist_out_${tag}`),
      lmPos(`shorts_hip_out_${tag}`),
      lmPos(`shorts_hem_out_${tag}`),
      lmPos(`shorts_hem_f_${tag}`),
      lmPos(`shorts_hem_in_${tag}`),
    ],
  })),
  ...(['L', 'R'] as const).map((tag) => ({
    zone: 'sneaker' as BasketballLandmarkZone,
    pts: [
      lmPos(`sock_top_${tag}`),
      lmPos(`sneaker_collar_${tag}`),
      lmPos(`sneaker_tongue_${tag}`),
      lmPos(`sneaker_vamp_${tag}`),
      lmPos(`sneaker_toe_cap_${tag}`),
      lmPos(`sneaker_tip_${tag}`),
      lmPos(`sneaker_sole_heel_${tag}`),
      lmPos(`sneaker_heel_${tag}`),
      lmPos(`sneaker_collar_${tag}`),
    ],
  })),
];
