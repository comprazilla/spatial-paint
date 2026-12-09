/**
 * Construtor 3D Procedural Contínuo — Jogador de Basquete Masculino (100% Independente)
 *
 * Dirigido diretamente pelo Landmarker Anatômico de 324 pontos (`basketballLandmarker.ts`):
 *  - Todas as larguras, profundidades, alturas de articulações, contornos de rosto/tronco/pernas,
 *    raios dos 5 dedos, faixa, munhequeira, uniforme, meias e tênis são lidos das estações
 *    calibradas sobre a folha de referência dupla (`0°` + `45°`).
 *  - Zero primitivas prontas, zero texturas de recorte 2D, zero anéis empilhados e zero
 *    reutilização de malhas anteriores.
 */

import {
  BASKETBALL_FACE_STATIONS,
  BASKETBALL_FINGER_RAYS,
  BASKETBALL_LANDMARKS,
  BASKETBALL_LEG_STATIONS,
  BASKETBALL_TORSO_STATIONS,
  BASKET_HAND_NX,
  BASKET_HAND_NY,
  BASKET_HAND_NZ,
  BASKET_HAND_UX,
  BASKET_HAND_UY,
  BASKET_HAND_UZ,
  BASKET_HAND_VX,
  BASKET_HAND_VY,
  BASKET_HAND_VZ,
  basketHandLocalToWorld,
  type Vec3,
} from './basketballLandmarker';

export interface BasketballMeshData {
  id: string;
  positions: Float32Array;
  restPositions: Float32Array;
  normals: Float32Array;
  restNormals: Float32Array;
  colors: Float32Array;
  matType: Float32Array;
  detail: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface BasketballEyeballData {
  side: -1 | 1;
  center: Vec3;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export interface BasketballRigParams {
  armPose: number;
  fingerCurl: number;
  blink: number;
  mouthOpen: number;
  smile: number;
  eyeGazeX: number;
}

export interface BasketballPlayer3DCharacter {
  body: BasketballMeshData;
  eyeballL: BasketballEyeballData;
  eyeballR: BasketballEyeballData;
  facialAccents: BasketballMeshData;
  curlyHair: BasketballMeshData;
  headband: BasketballMeshData;
  jersey: BasketballMeshData;
  shorts: BasketballMeshData;
  wristband: BasketballMeshData;
  footwear: BasketballMeshData;
  bodyTriangles: number;
  hairTriangles: number;
  outfitTriangles: number;
}

type RgbLin = [number, number, number];

function hex(s: string): RgbLin {
  const c = s.startsWith('#') ? s.slice(1) : s;
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return [toLin(r), toLin(g), toLin(b)];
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

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function evalPchip(x: number, xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i];
  const slopeAt = (idx: number): number => {
    if (idx === 0) return (ys[1] - ys[0]) / (xs[1] - xs[0]);
    if (idx === n - 1) return (ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2]);
    const sL = (ys[idx] - ys[idx - 1]) / (xs[idx] - xs[idx - 1]);
    const sR = (ys[idx + 1] - ys[idx]) / (xs[idx + 1] - xs[idx]);
    if (sL * sR <= 0) return 0;
    return (2 * sL * sR) / (sL + sR);
  };
  const m0 = slopeAt(i);
  const m1 = slopeAt(i + 1);
  const t = (x - xs[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m1;
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const dx = (px - cx) / rx;
  const dy = (py - cy) / ry;
  const dz = (pz - cz) / rz;
  const k0 = Math.hypot(dx, dy, dz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / rx, dy / ry, dz / rz);
  return (k0 * (k0 - 1.0)) / Math.max(k1, 1e-6);
}

function sdTaperedLimb(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rA: number,
  rB: number,
  zScale = 1.0
): number {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const len2 = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / Math.max(len2, 1e-6), 0, 1);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = (paz - baz * h) / zScale;
  const r = lerp(rA, rB, h);
  return Math.hypot(dx, dy, dz) - r;
}

// ============================================================================
// 1. CURVAS EXTRAÍDAS DIRETAMENTE DOS MARCOS DO LANDMARKER (FONTE ÚNICA)
// ============================================================================
const TORSO_YS = BASKETBALL_TORSO_STATIONS.map((s) => s.y);
const TORSO_RXS = BASKETBALL_TORSO_STATIONS.map((s) => s.rx);
const TORSO_ZFS = BASKETBALL_TORSO_STATIONS.map((s) => s.zf);
const TORSO_ZBS = BASKETBALL_TORSO_STATIONS.map((s) => s.zb);
const TORSO_Y_MIN = TORSO_YS[0];
const TORSO_Y_MAX = TORSO_YS[TORSO_YS.length - 1];

const FACE_YS = BASKETBALL_FACE_STATIONS.map((s) => s.y);
const FACE_RXS = BASKETBALL_FACE_STATIONS.map((s) => s.rx);
const FACE_ZFS = BASKETBALL_FACE_STATIONS.map((s) => s.zf);
const FACE_ZBS = BASKETBALL_FACE_STATIONS.map((s) => s.zb);
const FACE_Y_MIN = FACE_YS[0];
const FACE_Y_MAX = FACE_YS[FACE_YS.length - 1];

// Estações das pernas em ordem crescente de Y para evalPchip
const LEG_ASC = [...BASKETBALL_LEG_STATIONS].reverse();
const LEG_YS = LEG_ASC.map((s) => s.y);
const LEG_CXS = LEG_ASC.map((s) => s.cx);
const LEG_CZS = LEG_ASC.map((s) => s.cz);
const LEG_RXS = LEG_ASC.map((s) => s.rx);
const LEG_RZS = LEG_ASC.map((s) => s.rz);
const LEG_Y_MIN = LEG_YS[0];
const LEG_Y_MAX = LEG_YS[LEG_YS.length - 1];

function evalMaleTorsoSDF(ax: number, y: number, z: number): number {
  const yc = clamp(y, TORSO_Y_MIN, TORSO_Y_MAX);
  const rx = evalPchip(yc, TORSO_YS, TORSO_RXS);
  const zF = evalPchip(yc, TORSO_YS, TORSO_ZFS);
  const zB = evalPchip(yc, TORSO_YS, TORSO_ZBS);
  const zC = 0.5 * (zF + zB);
  const rz = Math.max(16, 0.5 * (zF - zB));

  const nx = ax / Math.max(rx, 14);
  const nz = (z - zC) / rz;
  const chestSquare = z > zC ? 0.06 * smoothstep(790, 900, yc) * smoothstep(0.75, 0.0, nx) : 0;
  const spineGroove = z < zC ? -Math.exp(-Math.pow(ax / 13, 2)) * 0.05 * smoothstep(700, 930, yc) : 0;
  const rNorm = Math.hypot(nx, nz + chestSquare + spineGroove);
  const radialD = (rNorm - 1.0) * Math.min(rx, rz);

  let torso = Math.max(radialD, TORSO_Y_MIN - y, y - TORSO_Y_MAX);

  // Peitorais atléticos proporcionais + clavícula + trapézio musculoso conectando ao pescoço
  const pec = sdEllipsoid(ax, y, z, 52, 875, 38, 48, 34, 22);
  const pecUpper = sdTaperedLimb(ax, y, z, 32, 940, 26, 120, 930, 16, 19, 16, 0.85);
  const sternumDip = sdEllipsoid(ax, y, z, 0, 875, 56, 8.5, 28, 9.0);
  const [sx, sy, sz] = BASKETBALL_LANDMARKS.shoulderL;
  const trapSlope = sdTaperedLimb(ax, y, z, 30, 1025, -8, sx - 2, sy + 6, sz, 38, 30, 0.95);

  // Glúteos atléticos definidos para perfil e vista 360° sólidos
  const glute = sdEllipsoid(ax, y, z, 44, 665, -36, 44, 40, 26);

  torso = smin(torso, pec, 8.5);
  torso = smin(torso, pecUpper, 8.5);
  torso = smin(torso, glute, 8.5);
  torso = smin(torso, trapSlope, 16.0);
  torso = smax(torso, -sternumDip, 5.0);

  return torso;
}

// ============================================================================
// 2. CABEÇA & ROSTO MASCULINO GUIADO PELO LANDMARKER FACIAL (96 MARCOS)
// ============================================================================
function evalMaleHeadSDF(ax: number, y: number, z: number): number {
  // 1. Crânio anatômico completo: do topo da cabeça (Y=1230) ao occipital/base do crânio (Y=1055, Z=-54)
  const cranium = sdEllipsoid(ax, y, z, 0, 1144, -10, 52.0, 78.0, 56.0);

  // 2. Contorno facial interpolado (FACE_STATIONS com profundidade craniana total zb=-38..-54)
  const yc = clamp(y, FACE_Y_MIN, FACE_Y_MAX);
  const faceRx = evalPchip(yc, FACE_YS, FACE_RXS);
  const faceZf = evalPchip(yc, FACE_YS, FACE_ZFS);
  const faceZb = evalPchip(yc, FACE_YS, FACE_ZBS);
  const faceZc = 0.5 * (faceZf + faceZb);
  const faceRz = Math.max(12.0, 0.5 * (faceZf - faceZb));

  const dxJ = ax / Math.max(faceRx, 10.0);
  const dzJ = (z - faceZc) / faceRz;
  const dyTop = Math.max(0, y - 1176.0) / 28.0;
  const dyBot = Math.max(0, BASKETBALL_LANDMARKS.chin[1] - y) / 12.0;
  const jawSq = Math.pow(Math.abs(dxJ), 2.2) + Math.pow(Math.abs(dzJ), 2.0) + dyTop * dyTop + dyBot * dyBot;
  const faceShell = (Math.pow(jawSq, 0.48) - 1.0) * 18.0;

  let d = smin(cranium, faceShell, 7.0);

  // 3. Mandíbula anatômica masculina: queixo firme, ramo mandibular limpo e assoalho submental
  const chinPad = sdEllipsoid(ax, y, z, 0, 1055, 43.0, 14.0, 11.0, 11.0);
  const jawBody = sdTaperedLimb(ax, y, z, 0, 1055, 43.0, 38.0, 1085, -10.0, 9.0, 8.0, 0.95);
  const submental = sdEllipsoid(ax, y, z, 0, 1060, 14.0, 16.0, 9.0, 16.0);
  d = smin(d, smin(chinPad, jawBody, 3.5), 4.0);
  d = smin(d, submental, 4.5);

  // 4. Arcada supraorbital firme
  const by = BASKETBALL_LANDMARKS.browY;
  const browRidge = sdTaperedLimb(ax, y, z, 0, by, 48.0, 32, by - 1.0, 38.0, 4.4, 3.4, 0.90);
  d = smin(d, browRidge, 4.2);

  // 5. Cavidade orbital côncava profunda envolvendo o globo ocular (ez = 42.0)
  const ex = Math.abs(BASKETBALL_LANDMARKS.eyeL[0]);
  const ey = BASKETBALL_LANDMARKS.eyeL[1];
  const ez = BASKETBALL_LANDMARKS.eyeL[2];
  const eyeSocket = sdEllipsoid(ax, y, z, ex, ey, ez + 1.0, 10.2, 6.4, 7.5);
  d = smax(d, -eyeSocket, 2.0);

  // 6. Pálpebras superior e inferior envolvendo o olho realisticamente
  const upperLid = sdTaperedLimb(ax, y, z, ex - 9.5, ey + 2.0, ez + 5.8, ex + 9.5, ey + 1.2, ez + 0.5, 2.4, 1.8, 1.0);
  const lowerLid = sdTaperedLimb(ax, y, z, ex - 8.5, ey - 3.2, ez + 5.2, ex + 8.5, ey - 2.2, ez + 0.2, 2.0, 1.5, 1.0);
  d = smin(d, smin(upperLid, lowerLid, 2.0), 2.2);

  // 7. Pirâmide nasal humana sólida
  const [ntx, nty, ntz] = BASKETBALL_LANDMARKS.noseTip;
  const noseBridge = sdTaperedLimb(ax, y, z, 0, ey + 1.0, 48.0, ntx, nty + 0.5, ntz - 1.0, 3.8, 4.4, 1.10);
  const noseTip = sdEllipsoid(ax, y, z, 0, nty, ntz - 1.0, 4.6, 4.0, 4.6);
  const noseWing = sdEllipsoid(ax, y, z, 5.8, nty - 1.2, ntz - 6.5, 4.0, 3.4, 4.0);
  d = smin(d, smin(smin(noseBridge, noseTip, 2.8), noseWing, 2.8), 3.0);

  // 8. Lábios masculinos definidos
  const my = BASKETBALL_LANDMARKS.mouthCenter[1];
  const mz = BASKETBALL_LANDMARKS.mouthCenter[2];
  const upperLip = sdTaperedLimb(ax, y, z, 0, my + 2.2, mz + 1.0, 12.0, my + 1.0, mz - 3.2, 3.0, 2.0, 1.0);
  const lowerLip = sdTaperedLimb(ax, y, z, 0, my - 2.5, mz + 0.8, 10.5, my - 1.4, mz - 3.5, 3.2, 2.2, 1.0);
  d = smin(d, smin(upperLip, lowerLip, 2.2), 3.0);

  // 9. Orelhas anatômicas sólidas (sem corte negativo agressivo que gere furos não-manifold)
  const [earX, earY, earZ] = BASKETBALL_LANDMARKS.earL;
  if (ax > 44 && y > earY - 24 && y < earY + 24 && z > earZ - 18 && z < earZ + 18) {
    const earHelix = sdEllipsoid(ax, y, z, 53.0, earY, earZ, 7.5, 14.5, 9.5);
    const earTragus = sdEllipsoid(ax, y, z, 50.5, earY - 2.0, earZ + 3.0, 5.0, 6.0, 5.0);
    const ear = smin(earHelix, earTragus, 2.5);
    d = smin(d, ear, 3.8);
  }

  return d;
}

// ============================================================================
// 3. CAMPO 3D UNIFICADO DO CORPO (GUIADO PELAS ESTAÇÕES DO LANDMARKER)
// ============================================================================
function evalBasketballBodySDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  let d = 1e6;

  // A. Cabeça & Pescoço atlético masculino
  if (y > 960 && ax < 110) {
    const head = evalMaleHeadSDF(ax, y, z);
    const neck = sdTaperedLimb(
      ax,
      y,
      z,
      0,
      BASKETBALL_LANDMARKS.neckBase[1],
      BASKETBALL_LANDMARKS.neckBase[2],
      0,
      BASKETBALL_LANDMARKS.neckTop[1],
      BASKETBALL_LANDMARKS.neckTop[2],
      33.0,
      27.5,
      1.0
    );
    const scm = sdTaperedLimb(ax, y, z, 10, 976, 8, 22, 1046, -8, 6.0, 4.5, 0.95);
    const neckBack = sdTaperedLimb(ax, y, z, 0, 975, -14, 0, 1055, -24, 24.0, 26.0, 0.95);
    const throatClear = sdEllipsoid(ax, y, z, 0, 1048, 16, 20, 7.0, 16);
    let headNeck = smin(head, smin(smin(neck, scm, 5.5), neckBack, 5.0), 4.5);
    headNeck = smax(headNeck, -throatClear, 2.0);
    d = Math.min(d, headNeck);
  }

  // B. Tronco atlético masculino (lido de BASKETBALL_TORSO_STATIONS)
  if (y > 615 && y < 1010 && ax < 185) {
    d = smin(d, evalMaleTorsoSDF(ax, y, z), 12.0);
  }

  // C. Ombros, Braços Musculares em Pose A & Mãos com 5 Dedos (lido de BASKETBALL_FINGER_RAYS)
  if (ax > 50 && y > 530 && y < 1000) {
    const [sx, sy, sz] = BASKETBALL_LANDMARKS.shoulderL;
    const [ex, ey, ez] = BASKETBALL_LANDMARKS.elbowL;
    const [wx, wy, wz] = BASKETBALL_LANDMARKS.wristL;

    const deltoid = sdEllipsoid(ax, y, z, sx - 2, sy - 4, sz, 34.0, 36.0, 30.0);
    const upperArm = sdTaperedLimb(ax, y, z, sx, sy, sz, ex, ey, ez, 29.5, 23.5, 0.96);
    const bicepPeak = sdEllipsoid(
      ax,
      y,
      z,
      lerp(sx, ex, 0.44),
      lerp(sy, ey, 0.44) + 2,
      lerp(sz, ez, 0.44) + 7,
      25.0,
      28.0,
      24.0
    );
    const forearm = sdTaperedLimb(ax, y, z, ex, ey, ez, wx, wy, wz, 25.5, 17.5, 0.94);

    let arm = smin(smin(deltoid, upperArm, 9.0), bicepPeak, 9.0);
    arm = smin(arm, forearm, 8.0);

    if (ax > wx - 26 && y < wy + 26) {
      const rx = ax - wx;
      const ry = y - wy;
      const rz = z - wz;
      const u = rx * BASKET_HAND_UX + ry * BASKET_HAND_UY + rz * BASKET_HAND_UZ;
      const v = rx * BASKET_HAND_VX + ry * BASKET_HAND_VY + rz * BASKET_HAND_VZ;
      const n = rx * BASKET_HAND_NX + ry * BASKET_HAND_NY + rz * BASKET_HAND_NZ;

      const palmMain = sdTaperedLimb(u, v, n, 2, 0, 0, 46, 0, 0, 14.0, 21.0, 0.46);
      const thenar = sdEllipsoid(u, v, n, 20, 12.0, 2.5, 16.0, 10.0, 7.5);
      let hand = smin(palmMain, thenar, 5.5);

      let fingers = 1e6;
      for (const ray of BASKETBALL_FINGER_RAYS) {
        const uM = lerp(ray.u0, ray.u1, 0.56);
        const vM = lerp(ray.v0, ray.v1, 0.56);
        const nM = ray.n1 * 0.45 + 1.0;
        const rM = lerp(ray.r0, ray.r1, 0.52);
        const f1 = sdTaperedLimb(u, v, n, ray.u0, ray.v0, 0, uM, vM, nM, ray.r0, rM, 0.90);
        const f2 = sdTaperedLimb(u, v, n, uM, vM, nM, ray.u1, ray.v1, ray.n1, rM, ray.r1, 0.90);
        fingers = Math.min(fingers, smin(f1, f2, 1.6));
      }
      hand = smin(hand, fingers, 2.2);
      arm = smin(arm, hand, 4.8);
    }

    d = smin(d, arm, 11.0);
  }

  // D. Pernas & Pés (lidos diretamente de BASKETBALL_LEG_STATIONS)
  if (y < LEG_Y_MAX + 22 && ax < 155) {
    const yc = clamp(y, LEG_Y_MIN, LEG_Y_MAX);
    const legCx = evalPchip(yc, LEG_YS, LEG_CXS);
    const legCz = evalPchip(yc, LEG_YS, LEG_CZS);
    const legRx = evalPchip(yc, LEG_YS, LEG_RXS);
    const legRz = evalPchip(yc, LEG_YS, LEG_RZS);

    const dxL = (ax - legCx) / Math.max(legRx, 12);
    const dzL = (z - legCz) / Math.max(legRz, 12);
    const radialL = (Math.hypot(dxL, dzL) - 1.0) * Math.min(legRx, legRz);
    let leg = Math.max(radialL, LEG_Y_MIN - y, y - LEG_Y_MAX);

    const kneeCap = sdEllipsoid(
      ax,
      y,
      z,
      BASKETBALL_LANDMARKS.kneeL[0],
      BASKETBALL_LANDMARKS.kneeL[1] + 6,
      BASKETBALL_LANDMARKS.kneeL[2] + 10,
      24.0,
      22.0,
      24.0
    );
    const calfMuscle = sdEllipsoid(
      ax,
      y,
      z,
      BASKETBALL_LANDMARKS.calfL[0],
      BASKETBALL_LANDMARKS.calfL[1],
      BASKETBALL_LANDMARKS.calfL[2] - 4,
      34.0,
      58.0,
      34.0
    );
    const ankleBridge = sdTaperedLimb(
      ax,
      y,
      z,
      BASKETBALL_LANDMARKS.ankleL[0],
      204,
      -5,
      BASKETBALL_LANDMARKS.ankleL[0],
      112,
      -6,
      25.5,
      21.5,
      1.04
    );
    const footBase = sdTaperedLimb(
      ax,
      y,
      z,
      BASKETBALL_LANDMARKS.ankleL[0],
      140,
      -4,
      BASKETBALL_LANDMARKS.footTipL[0],
      68,
      50,
      20.0,
      15.0,
      0.75
    );
    const footFore = sdEllipsoid(ax, y, z, BASKETBALL_LANDMARKS.footTipL[0], 64.0, 60.0, 18.0, 10.0, 20.0);

    leg = smin(leg, kneeCap, 8.0);
    leg = smin(leg, calfMuscle, 10.0);
    leg = smin(leg, ankleBridge, 7.5);
    leg = smin(leg, smin(footBase, footFore, 6.0), 6.5);
    leg = smax(leg, BASKETBALL_LANDMARKS.floorY + 1.5 - y, 2.0);

    d = smin(d, leg, 15.0);
  }

  return d;
}

// ============================================================================
// 4. FAIXA DE TESTA + CABELO ENCARACOLADO 3D SÓLIDO (GUIADO PELO LANDMARKER)
// ============================================================================
function evalCurlyHairVolumeBase(ax: number, y: number, z: number): number {
  const hbY = BASKETBALL_LANDMARKS.headbandY;
  const cap = sdEllipsoid(ax, y, z, 0, hbY + 28, -8, 60.0, 44.0, 62.0);
  const sideTemple = sdEllipsoid(ax, y, z, 38, hbY + 12, -8, 24.0, 26.0, 34.0);
  let hair = smin(cap, sideTemple, 8.0);

  // O volume encaracolado fica 100% acima da faixa de cabeça
  const bottomCut = hbY - 3.5;
  hair = smax(hair, bottomCut - y, 2.0);
  return hair;
}

function evalHeadbandSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const hbY = BASKETBALL_LANDMARKS.headbandY;
  if (y < hbY - 28 || y > hbY + 28 || ax > 75) return 50;

  // Faixa ajustada diretamente à geometria do crânio com espessura uniforme elástica
  const skullSurface = sdEllipsoid(ax, y, z, 0, hbY + 2, -6, 53.0, 54.0, 58.0) - 2.8;
  const bandSlope = hbY - z * 0.05;
  const dVert = Math.abs(y - bandSlope) - BASKETBALL_LANDMARKS.headbandHalfH;
  const rib = Math.sin(y * 1.2) * 0.16;
  return smax(skullSurface, dVert, 2.0) + rib;
}

function evalCurlyHairSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const hbY = BASKETBALL_LANDMARKS.headbandY;
  if (y < hbY - 10 || y > BASKETBALL_LANDMARKS.totalHeight + 14 || ax > 98) return 50;

  const baseVol = evalCurlyHairVolumeBase(ax, y, z);
  const curlA = Math.sin(x * 0.30 + z * 0.24) * Math.cos(y * 0.34 - x * 0.18);
  const curlB = Math.sin(x * 0.52 - y * 0.44 + 1.4) * Math.sin(z * 0.48 + y * 0.30);
  const cluster = Math.abs(Math.sin(x * 0.16 + z * 0.14)) * 2.4;
  const bandSlope = hbY - z * 0.05;
  const distToBand = Math.abs(y - bandSlope);
  const bandClear = smoothstep(6.0, 14.0, distToBand);
  const inBandTuck = smoothstep(10.0, 5.0, distToBand) * 3.5;
  const amp = smoothstep(hbY - 4.0, hbY + 14, y) * bandClear;
  const curlDisp = (2.2 + cluster + curlA * 1.55 + curlB * 0.95) * amp;
  return baseVol + inBandTuck - curlDisp;
}

// ============================================================================
// 5. UNIFORME DE BASQUETE + MUNHEQUEIRA + MEIAS & TÊNIS (GUIADO PELO LANDMARKER)
// ============================================================================
function evalBasketballJerseySDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const jHem = BASKETBALL_LANDMARKS.jerseyHemY;
  if (y < jHem - 12 || y > TORSO_Y_MAX + 10 || ax > 185) return 50;

  // Tecido atlético uniforme com espessura controlada (3.8mm) sobre o tronco
  const tuckIn = smoothstep(740, jHem, y) * 2.5;
  let d = evalMaleTorsoSDF(ax, y, z) - (3.8 - tuckIn);

  const chestBridge = sdEllipsoid(ax, y, z, 0, 875, 42, 62, 44, 24);
  const waistDrape = sdEllipsoid(ax, y, z, 0, 750, 0, 95, 72, 44);
  d = smin(d, chestBridge, 8.5);
  d = smin(d, waistDrape, 8.0);

  if (y < 765 && ax < 110) {
    const bodyClear = evalBasketballBodySDF(x, y, z) - (3.5 - smoothstep(735, jHem, y) * 2.2);
    d = Math.min(d, bodyClear);
  }

  const tuckFold = Math.sin(ax * 0.16 + y * 0.05) * 0.55 * smoothstep(780, jHem + 15, y);
  d += tuckFold;

  d = smax(d, jHem - y, 2.2);

  // Caimento natural inclinado da alça da regata sobre o trapézio (sem cantos quadrados)
  const shoulderSlopeY = 1004.0 - smoothstep(42.0, 128.0, ax) * 26.0;
  d = smax(d, y - shoulderSlopeY, 3.2);

  // Decote em U esportivo limpo com corte alto no peito
  const neckCut = sdEllipsoid(ax, y, z, 0, 1008.0, 4.0, 44.0, 32.0, 48.0);
  d = smax(d, -neckCut, 3.0);

  // Cava anatômica unificada do braço: remove todo o tecido na lateral do braço/deltoide
  const armCutter = sdTaperedLimb(ax, y, z, 142.0, 780.0, 0, 190.0, 1040.0, 0, 48.0, 68.0, 1.25);
  d = smax(d, -armCutter, 3.5);

  return d;
}

function evalBasketballShortsSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const sWaist = BASKETBALL_LANDMARKS.shortsWaistY;
  const sHem = BASKETBALL_LANDMARKS.shortsHemY;
  if (y < sHem - 12 || y > sWaist + 12 || ax > 165) return 50;

  // Silhueta ampla da bermuda de basquete: cós ajustado rx=99 -> boca larga rx=140.5 em Y=450
  const legDrop = smoothstep(sWaist - 24, sHem + 15, y);
  const pad = lerp(5.4, 18.0, legDrop);
  let d = evalBasketballBodySDF(x, y, z) - pad;

  const tube = sdTaperedLimb(ax, y, z, 68, 650, 0, 82, sHem - 4, 2, 64.0, 68.0, 0.96);
  const waistFull = sdEllipsoid(ax, y, z, 0, sWaist - 16, -2, 99, 22, 48);
  d = smin(d, tube, 10.0);
  d = smin(d, waistFull, 8.0);

  const waistband = Math.exp(-Math.pow((y - (sWaist - 11)) / 8.5, 2)) * 1.8;
  const drapeFold = Math.sin(ax * 0.18 + y * 0.05) * 1.15 * smoothstep(sWaist - 36, sHem + 25, y);
  d -= waistband - drapeFold;

  d = smax(d, y - sWaist, 3.2);
  d = smax(d, sHem - y, 2.4);

  return d;
}

function evalWristbandSDF(x: number, y: number, z: number): number {
  const [wx, wy, wz] = BASKETBALL_LANDMARKS.wristL;
  if (x < wx - 42 || x > wx + 32 || y < wy - 28 || y > wy + 52) return 50;

  const rx = x - wx;
  const ry = y - wy;
  const rz = z - wz;
  const u = rx * BASKET_HAND_UX + ry * BASKET_HAND_UY + rz * BASKET_HAND_UZ;

  const base = evalBasketballBodySDF(x, y, z) - 3.6;
  const dSpan = Math.abs(u + 18.0) - 13.5;
  const terry = Math.sin(u * 1.25) * 0.20;
  return smax(base, dSpan, 2.0) + terry;
}

function evalFootwearSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const fx = BASKETBALL_LANDMARKS.ankleL[0];
  const floorY = 60.0;
  const sockTop = BASKETBALL_LANDMARKS.sockTopY;
  const snTop = BASKETBALL_LANDMARKS.sneakerTopY;
  if (y < floorY - 4 || y > sockTop + 12 || ax < fx - 50 || ax > fx + 50 || z < -42 || z > 115) return 50;

  // 1. Meia cano médio cinza envolvendo a perna e descendo até a palmilha
  const sockBase = evalBasketballBodySDF(x, y, z) - 3.2;
  const sockRib = Math.sin(y * 0.9) * 0.20 * smoothstep(snTop - 10, sockTop, y);
  const sock = smax(smax(sockBase + sockRib, y - sockTop, 1.8), 72.0 - y, 2.0);

  // 2. Solado de basquete unificado e espesso (sem fendas, sem salto agulha)
  const soleSlab = sdTaperedLimb(ax, y, z, fx, 66.0, -18.0, fx, 64.0, 72.0, 32.0, 36.0, 0.42);
  const soleToe = sdEllipsoid(ax, y, z, fx, 64.0, 72.0, 34.0, 9.5, 24.0);
  const soleHeel = sdEllipsoid(ax, y, z, fx, 66.0, -18.0, 31.0, 10.0, 22.0);
  let sole = smin(smin(soleSlab, soleToe, 5.0), soleHeel, 5.0);
  sole = smax(sole, floorY - y, 1.2);
  sole = smax(sole, y - 73.5, 1.4);

  // 3. Cabedal contínuo integrado (cano alto, calcanhar, meio-pé arqueado e biqueira sólidos)
  const heelCounter = sdEllipsoid(ax, y, z, fx, 96.0, -14.0, 28.0, 30.0, 26.0);
  const midfootArch = sdTaperedLimb(ax, y, z, fx, 94.0, -12.0, fx, 80.0, 52.0, 28.0, 30.0, 0.90);
  const toebox = sdEllipsoid(ax, y, z, fx, 76.0, 62.0, 30.0, 18.0, 34.0);
  const collarPadded = sdTaperedLimb(ax, y, z, fx, 108.0, -6.0, fx, snTop - 4.0, -2.0, 28.5, 29.5, 1.0);
  const tongue = sdTaperedLimb(ax, y, z, fx, 122.0, 16.0, fx, snTop + 6.0, 16.0, 18.0, 16.0, 0.60);

  let upper = smin(smin(heelCounter, midfootArch, 6.5), toebox, 6.5);
  upper = smin(upper, collarPadded, 6.5);
  upper = smin(upper, tongue, 4.0);

  // Recorte do colarinho superior do cano alto (suave na frente e atrás)
  const collarCut = lerp(162.0, 184.0, smoothstep(-14.0, 20.0, z));
  upper = smax(upper, 66.0 - y, 1.8);
  upper = smax(upper, y - collarCut, 2.0);

  // União estanque do tênis: solado + cabedal sem fresta
  const sneaker = smin(sole, upper, 3.2);
  return smin(sock, sneaker, 1.8);
}

// ============================================================================
// 6. EXTRATOR DE SUPERFÍCIE CONTÍNUA 3D + DECIMAÇÃO ADAPTATIVA QEM
// ============================================================================
function buildAdaptiveAxis(min: number, max: number, baseStep: number, densityFn: (val: number) => number): Float64Array {
  const vals: number[] = [min];
  let cur = min;
  while (cur < max - 1e-4) {
    const step = baseStep / Math.max(1, densityFn(cur));
    cur = Math.min(max, cur + step);
    vals.push(cur);
  }
  return Float64Array.from(vals);
}

function findAxisIndex(axis: Float64Array, v: number): number {
  let lo = 0;
  let hi = axis.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (axis[mid + 1] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

class MinHeapQEM {
  private keys: Float64Array;
  private edges: Int32Array;
  private stamps: Int32Array;
  private len = 0;
  constructor(cap: number) {
    this.keys = new Float64Array(cap);
    this.edges = new Int32Array(cap);
    this.stamps = new Int32Array(cap);
  }
  get size(): number {
    return this.len;
  }
  push(cost: number, edgeId: number, stamp: number): void {
    if (this.len >= this.keys.length) {
      const nextCap = Math.max(1024, this.keys.length * 2);
      const nk = new Float64Array(nextCap);
      const ne = new Int32Array(nextCap);
      const ns = new Int32Array(nextCap);
      nk.set(this.keys);
      ne.set(this.edges);
      ns.set(this.stamps);
      this.keys = nk;
      this.edges = ne;
      this.stamps = ns;
    }
    let i = this.len++;
    this.keys[i] = cost;
    this.edges[i] = edgeId;
    this.stamps[i] = stamp;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): [number, number, number] {
    const c = this.keys[0], e = this.edges[0], s = this.stamps[0];
    this.len--;
    if (this.len > 0) {
      this.keys[0] = this.keys[this.len];
      this.edges[0] = this.edges[this.len];
      this.stamps[0] = this.stamps[this.len];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.len && this.keys[l] < this.keys[m]) m = l;
        if (r < this.len && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return [c, e, s];
  }
  private swap(i: number, j: number): void {
    const tk = this.keys[i]; this.keys[i] = this.keys[j]; this.keys[j] = tk;
    const te = this.edges[i]; this.edges[i] = this.edges[j]; this.edges[j] = te;
    const ts = this.stamps[i]; this.stamps[i] = this.stamps[j]; this.stamps[j] = ts;
  }
}

function decimateCurvatureAdaptiveQEM(
  positions: Float32Array,
  indices: Uint32Array,
  targetTriangles: number,
  sdf: (x: number, y: number, z: number) => number,
  importanceFn: (x: number, y: number, z: number) => number
): { positions: Float32Array; indices: Uint32Array } {
  const vCount = positions.length / 3;
  const fCount = indices.length / 3;
  if (fCount <= targetTriangles) return { positions, indices };

  const pos = new Float64Array(positions.length);
  for (let i = 0; i < positions.length; i++) pos[i] = positions[i];

  const Q = new Float64Array(vCount * 10);
  const vAlive = new Uint8Array(vCount);
  vAlive.fill(1);
  const vStamp = new Int32Array(vCount);
  const vImportance = new Float64Array(vCount);
  for (let v = 0; v < vCount; v++) {
    vImportance[v] = importanceFn(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
  }

  const fAlive = new Uint8Array(fCount);
  fAlive.fill(1);
  const fVerts = new Int32Array(indices.length);
  for (let i = 0; i < indices.length; i++) fVerts[i] = indices[i];

  const vFaces: number[][] = Array.from({ length: vCount }, () => []);
  const addQuadric = (vi: number, a: number, b: number, c: number, d: number, w: number) => {
    const o = vi * 10;
    Q[o] += a * a * w; Q[o + 1] += a * b * w; Q[o + 2] += a * c * w; Q[o + 3] += a * d * w;
    Q[o + 4] += b * b * w; Q[o + 5] += b * c * w; Q[o + 6] += b * d * w;
    Q[o + 7] += c * c * w; Q[o + 8] += c * d * w; Q[o + 9] += d * d * w;
  };

  for (let f = 0; f < fCount; f++) {
    const i0 = fVerts[f * 3], i1 = fVerts[f * 3 + 1], i2 = fVerts[f * 3 + 2];
    vFaces[i0].push(f); vFaces[i1].push(f); vFaces[i2].push(f);
    const x0 = pos[i0 * 3], y0 = pos[i0 * 3 + 1], z0 = pos[i0 * 3 + 2];
    const x1 = pos[i1 * 3], y1 = pos[i1 * 3 + 1], z1 = pos[i1 * 3 + 2];
    const x2 = pos[i2 * 3], y2 = pos[i2 * 3 + 1], z2 = pos[i2 * 3 + 2];
    const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0;
    const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) continue;
    nx /= len; ny /= len; nz /= len;
    const d = -(nx * x0 + ny * y0 + nz * z0);
    const areaW = Math.max(0.1, len * 0.5);
    addQuadric(i0, nx, ny, nz, d, areaW);
    addQuadric(i1, nx, ny, nz, d, areaW);
    addQuadric(i2, nx, ny, nz, d, areaW);
  }

  const edgeMap = new Map<string, number>();
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeStamp: number[] = [];
  const vEdges: number[][] = Array.from({ length: vCount }, () => []);

  const registerEdge = (u: number, v: number): number => {
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    const k = `${a}_${b}`;
    const existing = edgeMap.get(k);
    if (existing !== undefined) return existing;
    const id = edgeA.length;
    edgeMap.set(k, id);
    edgeA.push(a); edgeB.push(b); edgeStamp.push(0);
    vEdges[a].push(id); vEdges[b].push(id);
    return id;
  };

  for (let f = 0; f < fCount; f++) {
    const a = fVerts[f * 3], b = fVerts[f * 3 + 1], c = fVerts[f * 3 + 2];
    registerEdge(a, b); registerEdge(b, c); registerEdge(c, a);
  }

  const evalEdgeCollapse = (a: number, b: number): [number, number, number, number] => {
    const oa = a * 10, ob = b * 10;
    const q00 = Q[oa] + Q[ob], q01 = Q[oa + 1] + Q[ob + 1], q02 = Q[oa + 2] + Q[ob + 2], q03 = Q[oa + 3] + Q[ob + 3];
    const q11 = Q[oa + 4] + Q[ob + 4], q12 = Q[oa + 5] + Q[ob + 5], q13 = Q[oa + 6] + Q[ob + 6];
    const q22 = Q[oa + 7] + Q[ob + 7], q23 = Q[oa + 8] + Q[ob + 8], q33 = Q[oa + 9] + Q[ob + 9];

    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;

    const evalQ = (x: number, y: number, z: number) =>
      q00 * x * x + 2 * q01 * x * y + 2 * q02 * x * z + 2 * q03 * x +
      q11 * y * y + 2 * q12 * y * z + 2 * q13 * y + q22 * z * z + 2 * q23 * z + q33;

    let bestX = mx, bestY = my, bestZ = mz, bestErr = evalQ(mx, my, mz);
    const errA = evalQ(ax, ay, az);
    if (errA < bestErr) { bestErr = errA; bestX = ax; bestY = ay; bestZ = az; }
    const errB = evalQ(bx, by, bz);
    if (errB < bestErr) { bestErr = errB; bestX = bx; bestY = by; bestZ = bz; }

    const edgeLen2 = (bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2;
    const imp = Math.max(vImportance[a], vImportance[b]);
    const cost = (Math.max(0, bestErr) + edgeLen2 * 0.015) * imp;
    return [cost, bestX, bestY, bestZ];
  };

  const heap = new MinHeapQEM(edgeA.length + 1024);
  for (let e = 0; e < edgeA.length; e++) {
    const [cost] = evalEdgeCollapse(edgeA[e], edgeB[e]);
    heap.push(cost, e, 0);
  }

  let liveFaces = fCount;
  const maxEdgeLen2 = 28.0 * 28.0;

  while (liveFaces > targetTriangles && heap.size > 0) {
    const [, eId, st] = heap.pop();
    if (st !== edgeStamp[eId]) continue;
    const a = edgeA[eId], b = edgeB[eId];
    if (!vAlive[a] || !vAlive[b] || a === b) continue;

    const d2 = (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
    if (d2 > maxEdgeLen2) continue;

    const [, nx, ny, nz] = evalEdgeCollapse(a, b);
    let flips = false;
    const checkList = vFaces[a].concat(vFaces[b]);
    for (let i = 0; i < checkList.length; i++) {
      const f = checkList[i];
      if (!fAlive[f]) continue;
      const i0 = fVerts[f * 3], i1 = fVerts[f * 3 + 1], i2 = fVerts[f * 3 + 2];
      const hasA = i0 === a || i1 === a || i2 === a;
      const hasB = i0 === b || i1 === b || i2 === b;
      if (hasA && hasB) continue;

      const ox0 = pos[i0 * 3], oy0 = pos[i0 * 3 + 1], oz0 = pos[i0 * 3 + 2];
      const ox1 = pos[i1 * 3], oy1 = pos[i1 * 3 + 1], oz1 = pos[i1 * 3 + 2];
      const ox2 = pos[i2 * 3], oy2 = pos[i2 * 3 + 1], oz2 = pos[i2 * 3 + 2];
      const nx0 = (i0 === a || i0 === b) ? nx : ox0, ny0 = (i0 === a || i0 === b) ? ny : oy0, nz0 = (i0 === a || i0 === b) ? nz : oz0;
      const nx1 = (i1 === a || i1 === b) ? nx : ox1, ny1 = (i1 === a || i1 === b) ? ny : oy1, nz1 = (i1 === a || i1 === b) ? nz : oz1;
      const nx2 = (i2 === a || i2 === b) ? nx : ox2, ny2 = (i2 === a || i2 === b) ? ny : oy2, nz2 = (i2 === a || i2 === b) ? nz : oz2;

      const onx = (oy1 - oy0) * (oz2 - oz0) - (oz1 - oz0) * (oy2 - oy0);
      const ony = (oz1 - oz0) * (ox2 - ox0) - (ox1 - ox0) * (oz2 - oz0);
      const onz = (ox1 - ox0) * (oy2 - oy0) - (oy1 - oy0) * (ox2 - ox0);
      const nnx = (ny1 - ny0) * (nz2 - nz0) - (nz1 - nz0) * (ny2 - ny0);
      const nny = (nz1 - nz0) * (nx2 - nx0) - (nx1 - nx0) * (nz2 - nz0);
      const nnz = (nx1 - nx0) * (ny2 - ny0) - (ny1 - ny0) * (nx2 - nx0);
      if (onx * nnx + ony * nny + onz * nnz <= 0) { flips = true; break; }
    }
    if (flips) continue;

    pos[a * 3] = nx; pos[a * 3 + 1] = ny; pos[a * 3 + 2] = nz;
    for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k];
    vImportance[a] = Math.max(vImportance[a], vImportance[b]);
    vAlive[b] = 0;
    vStamp[a]++;

    for (let i = 0; i < vFaces[b].length; i++) {
      const f = vFaces[b][i];
      if (!fAlive[f]) continue;
      let hasA = false;
      for (let k = 0; k < 3; k++) {
        if (fVerts[f * 3 + k] === a) hasA = true;
        if (fVerts[f * 3 + k] === b) fVerts[f * 3 + k] = a;
      }
      if (hasA) { fAlive[f] = 0; liveFaces--; }
      else vFaces[a].push(f);
    }

    for (let i = 0; i < vEdges[b].length; i++) {
      const eid = vEdges[b][i];
      if (edgeA[eid] === b) edgeA[eid] = a;
      if (edgeB[eid] === b) edgeB[eid] = a;
      if (edgeA[eid] !== edgeB[eid]) vEdges[a].push(eid);
      else edgeStamp[eid]++;
    }
    for (let i = 0; i < vEdges[a].length; i++) {
      const eid = vEdges[a][i];
      const u = edgeA[eid], w = edgeB[eid];
      if (!vAlive[u] || !vAlive[w] || u === w) { edgeStamp[eid]++; continue; }
      const [c] = evalEdgeCollapse(u, w);
      edgeStamp[eid]++;
      heap.push(c, eid, edgeStamp[eid]);
    }
  }

  const remap = new Int32Array(vCount);
  remap.fill(-1);
  let nv = 0;
  for (let f = 0; f < fCount; f++) {
    if (!fAlive[f]) continue;
    for (let k = 0; k < 3; k++) {
      const vi = fVerts[f * 3 + k];
      if (remap[vi] === -1) remap[vi] = nv++;
    }
  }

  const outPos = new Float32Array(nv * 3);
  for (let v = 0; v < vCount; v++) {
    const ni = remap[v];
    if (ni !== -1) {
      outPos[ni * 3] = pos[v * 3];
      outPos[ni * 3 + 1] = pos[v * 3 + 1];
      outPos[ni * 3 + 2] = pos[v * 3 + 2];
    }
  }
  const outIdx = new Uint32Array(liveFaces * 3);
  let op = 0;
  for (let f = 0; f < fCount; f++) {
    if (!fAlive[f]) continue;
    outIdx[op++] = remap[fVerts[f * 3]];
    outIdx[op++] = remap[fVerts[f * 3 + 1]];
    outIdx[op++] = remap[fVerts[f * 3 + 2]];
  }

  const outAdj: number[][] = Array.from({ length: nv }, () => []);
  for (let t = 0; t < outIdx.length; t += 3) {
    const a = outIdx[t], b = outIdx[t + 1], c = outIdx[t + 2];
    outAdj[a].push(b, c); outAdj[b].push(a, c); outAdj[c].push(a, b);
  }
  const tmpP = new Float32Array(outPos.length);
  for (let v = 0; v < nv; v++) {
    const nb = outAdj[v];
    if (nb.length === 0) {
      tmpP[v * 3] = outPos[v * 3]; tmpP[v * 3 + 1] = outPos[v * 3 + 1]; tmpP[v * 3 + 2] = outPos[v * 3 + 2];
      continue;
    }
    let sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < nb.length; k++) {
      sx += outPos[nb[k] * 3]; sy += outPos[nb[k] * 3 + 1]; sz += outPos[nb[k] * 3 + 2];
    }
    const inv = 1 / nb.length;
    let nx = outPos[v * 3] + (sx * inv - outPos[v * 3]) * 0.12;
    let ny = outPos[v * 3 + 1] + (sy * inv - outPos[v * 3 + 1]) * 0.12;
    let nz = outPos[v * 3 + 2] + (sz * inv - outPos[v * 3 + 2]) * 0.12;
    const eps = 0.85;
    for (let it = 0; it < 2; it++) {
      const f = sdf(nx, ny, nz);
      const gx = (sdf(nx + eps, ny, nz) - sdf(nx - eps, ny, nz)) / (2 * eps);
      const gy = (sdf(nx, ny + eps, nz) - sdf(nx, ny - eps, nz)) / (2 * eps);
      const gz = (sdf(nx, ny, nz + eps) - sdf(nx, ny, nz - eps)) / (2 * eps);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 1e-6) {
        const st = clamp(f / g2, -2.5, 2.5);
        nx -= gx * st; ny -= gy * st; nz -= gz * st;
      }
    }
    tmpP[v * 3] = nx; tmpP[v * 3 + 1] = ny; tmpP[v * 3 + 2] = nz;
  }
  outPos.set(tmpP);
  return { positions: outPos, indices: outIdx };
}

interface ExtractSpec {
  id: string;
  sdf: (x: number, y: number, z: number) => number;
  gx: Float64Array;
  gy: Float64Array;
  gz: Float64Array;
  seeds: Vec3[];
  smoothPasses: number;
  targetTriangles: number;
  importanceFn: (x: number, y: number, z: number) => number;
  evalStyle: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { col: RgbLin; mat: number; detail: number };
}

function extractSeamlessSDFMesh(spec: ExtractSpec): BasketballMeshData {
  const { sdf, gx, gy, gz } = spec;
  const nxLen = gx.length, nyLen = gy.length, nzLen = gz.length;
  const strideZ = nxLen * nyLen;
  const cornerKey = (ix: number, iy: number, iz: number) => ix + iy * nxLen + iz * strideZ;
  const cornerCache = new Map<number, number>();
  const evalCorner = (ix: number, iy: number, iz: number): number => {
    const k = cornerKey(ix, iy, iz);
    const hit = cornerCache.get(k);
    if (hit !== undefined) return hit;
    const v = sdf(gx[ix], gy[iy], gz[iz]);
    cornerCache.set(k, v);
    return v;
  };

  const cellVisited = new Set<number>();
  const cellVertIndex = new Map<number, number>();
  const queue: number[] = [];
  const trySeedCell = (ix: number, iy: number, iz: number): boolean => {
    if (ix < 1 || iy < 1 || iz < 1 || ix >= nxLen - 2 || iy >= nyLen - 2 || iz >= nzLen - 2) return false;
    const ck = cornerKey(ix, iy, iz);
    if (cellVisited.has(ck)) return true;
    let hasNeg = false, hasPos = false;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          if (evalCorner(ix + dx, iy + dy, iz + dz) <= 0) hasNeg = true;
          else hasPos = true;
        }
      }
    }
    if (hasNeg && hasPos) {
      cellVisited.add(ck);
      queue.push(ix, iy, iz);
      return true;
    }
    return false;
  };

  for (const [sx, sy, sz] of spec.seeds) {
    if (trySeedCell(findAxisIndex(gx, sx), findAxisIndex(gy, sy), findAxisIndex(gz, sz))) continue;
    let cx = sx, cy = sy, cz = sz;
    for (let step = 0; step < 18; step++) {
      const f = sdf(cx, cy, cz);
      const eps = 1.4;
      const dfx = (sdf(cx + eps, cy, cz) - sdf(cx - eps, cy, cz)) / (2 * eps);
      const dfy = (sdf(cx, cy + eps, cz) - sdf(cx, cy - eps, cz)) / (2 * eps);
      const dfz = (sdf(cx, cy, cz + eps) - sdf(cx, cy, cz - eps)) / (2 * eps);
      const gLen = Math.hypot(dfx, dfy, dfz);
      if (gLen < 1e-5) break;
      const mv = clamp(f, -12, 12);
      cx -= (dfx / gLen) * mv; cy -= (dfy / gLen) * mv; cz -= (dfz / gLen) * mv;
      if (trySeedCell(findAxisIndex(gx, cx), findAxisIndex(gy, cy), findAxisIndex(gz, cz))) break;
    }
  }

  const activeCells: number[] = [];
  const rawVerts: number[] = [];
  const edgeCorners: Array<[number, number]> = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cVal = new Float64Array(8);
  const cPosX = new Float64Array(8);
  const cPosY = new Float64Array(8);
  const cPosZ = new Float64Array(8);

  let qHead = 0;
  while (qHead < queue.length) {
    const ix = queue[qHead++], iy = queue[qHead++], iz = queue[qHead++];
    let ci = 0;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          cPosX[ci] = gx[ix + dx]; cPosY[ci] = gy[iy + dy]; cPosZ[ci] = gz[iz + dz];
          cVal[ci] = evalCorner(ix + dx, iy + dy, iz + dz);
          ci++;
        }
      }
    }
    let sumX = 0, sumY = 0, sumZ = 0, hits = 0;
    for (let e = 0; e < 12; e++) {
      const [a, b] = edgeCorners[e];
      const va = cVal[a], vb = cVal[b];
      if ((va <= 0) !== (vb <= 0)) {
        const t = va / (va - vb);
        sumX += cPosX[a] + (cPosX[b] - cPosX[a]) * t;
        sumY += cPosY[a] + (cPosY[b] - cPosY[a]) * t;
        sumZ += cPosZ[a] + (cPosZ[b] - cPosZ[a]) * t;
        hits++;
      }
    }
    if (hits === 0) continue;
    const vIdx = rawVerts.length / 3;
    rawVerts.push(sumX / hits, sumY / hits, sumZ / hits);
    cellVertIndex.set(cornerKey(ix, iy, iz), vIdx);
    activeCells.push(ix, iy, iz);
    trySeedCell(ix + 1, iy, iz); trySeedCell(ix - 1, iy, iz);
    trySeedCell(ix, iy + 1, iz); trySeedCell(ix, iy - 1, iz);
    trySeedCell(ix, iy, iz + 1); trySeedCell(ix, iy, iz - 1);
  }

  const rawVCount = rawVerts.length / 3;
  const rawPos = new Float32Array(rawVerts);
  const quadList: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (flip) quadList.push(a, d, c, b);
    else quadList.push(a, b, c, d);
  };

  for (let i = 0; i < activeCells.length; i += 3) {
    const ix = activeCells[i], iy = activeCells[i + 1], iz = activeCells[i + 2];
    const v000 = cellVertIndex.get(cornerKey(ix, iy, iz));
    if (v000 === undefined) continue;
    const s0 = evalCorner(ix, iy, iz) <= 0;
    if (s0 !== (evalCorner(ix + 1, iy, iz) <= 0)) {
      const v1 = cellVertIndex.get(cornerKey(ix, iy - 1, iz));
      const v2 = cellVertIndex.get(cornerKey(ix, iy - 1, iz - 1));
      const v3 = cellVertIndex.get(cornerKey(ix, iy, iz - 1));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }
    if (s0 !== (evalCorner(ix, iy + 1, iz) <= 0)) {
      const v1 = cellVertIndex.get(cornerKey(ix, iy, iz - 1));
      const v2 = cellVertIndex.get(cornerKey(ix - 1, iy, iz - 1));
      const v3 = cellVertIndex.get(cornerKey(ix - 1, iy, iz));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }
    if (s0 !== (evalCorner(ix, iy, iz + 1) <= 0)) {
      const v1 = cellVertIndex.get(cornerKey(ix - 1, iy, iz));
      const v2 = cellVertIndex.get(cornerKey(ix - 1, iy - 1, iz));
      const v3 = cellVertIndex.get(cornerKey(ix, iy - 1, iz));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }
  }

  const adj: number[][] = Array.from({ length: rawVCount }, () => []);
  for (let q = 0; q < quadList.length; q += 4) {
    const a = quadList[q], b = quadList[q + 1], c = quadList[q + 2], d = quadList[q + 3];
    adj[a].push(b, d); adj[b].push(a, c); adj[c].push(b, d); adj[d].push(c, a);
  }
  const tmpPos = new Float32Array(rawPos.length);
  const taubinStep = (factor: number) => {
    for (let v = 0; v < rawVCount; v++) {
      const nb = adj[v];
      if (nb.length === 0) {
        tmpPos[v * 3] = rawPos[v * 3]; tmpPos[v * 3 + 1] = rawPos[v * 3 + 1]; tmpPos[v * 3 + 2] = rawPos[v * 3 + 2];
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < nb.length; k++) {
        sx += rawPos[nb[k] * 3]; sy += rawPos[nb[k] * 3 + 1]; sz += rawPos[nb[k] * 3 + 2];
      }
      const inv = 1 / nb.length;
      tmpPos[v * 3] = rawPos[v * 3] + (sx * inv - rawPos[v * 3]) * factor;
      tmpPos[v * 3 + 1] = rawPos[v * 3 + 1] + (sy * inv - rawPos[v * 3 + 1]) * factor;
      tmpPos[v * 3 + 2] = rawPos[v * 3 + 2] + (sz * inv - rawPos[v * 3 + 2]) * factor;
    }
    rawPos.set(tmpPos);
  };
  for (let p = 0; p < spec.smoothPasses; p++) { taubinStep(0.42); taubinStep(-0.44); }

  const rawNorms = new Float32Array(rawVCount * 3);
  const eps = 0.85;
  for (let v = 0; v < rawVCount; v++) {
    let x = rawPos[v * 3], y = rawPos[v * 3 + 1], z = rawPos[v * 3 + 2];
    for (let it = 0; it < 2; it++) {
      const f = sdf(x, y, z);
      const gxN = (sdf(x + eps, y, z) - sdf(x - eps, y, z)) / (2 * eps);
      const gyN = (sdf(x, y + eps, z) - sdf(x, y - eps, z)) / (2 * eps);
      const gzN = (sdf(x, y, z + eps) - sdf(x, y, z - eps)) / (2 * eps);
      const g2 = gxN * gxN + gyN * gyN + gzN * gzN;
      if (g2 > 1e-6) {
        const st = clamp(f / g2, -3.0, 3.0);
        x -= gxN * st; y -= gyN * st; z -= gzN * st;
      }
    }
    rawPos[v * 3] = x; rawPos[v * 3 + 1] = y; rawPos[v * 3 + 2] = z;
    const nx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const ny = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const nz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    rawNorms[v * 3] = nx / nLen; rawNorms[v * 3 + 1] = ny / nLen; rawNorms[v * 3 + 2] = nz / nLen;
  }

  const rawTriCount = (quadList.length / 4) * 2;
  const rawIdx = new Uint32Array(rawTriCount * 3);
  let ptr = 0;
  for (let q = 0; q < quadList.length; q += 4) {
    const a = quadList[q], b = quadList[q + 1], c = quadList[q + 2], d = quadList[q + 3];
    const dAC = Math.hypot(rawPos[a * 3] - rawPos[c * 3], rawPos[a * 3 + 1] - rawPos[c * 3 + 1], rawPos[a * 3 + 2] - rawPos[c * 3 + 2]);
    const dBD = Math.hypot(rawPos[b * 3] - rawPos[d * 3], rawPos[b * 3 + 1] - rawPos[d * 3 + 1], rawPos[b * 3 + 2] - rawPos[d * 3 + 2]);
    const ax = rawPos[a * 3], ay = rawPos[a * 3 + 1], az = rawPos[a * 3 + 2];
    const bx = rawPos[b * 3], by = rawPos[b * 3 + 1], bz = rawPos[b * 3 + 2];
    const cx = rawPos[c * 3], cy = rawPos[c * 3 + 1], cz = rawPos[c * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fnx = e1y * e2z - e1z * e2y, fny = e1z * e2x - e1x * e2z, fnz = e1x * e2y - e1y * e2x;
    const flip = fnx * rawNorms[a * 3] + fny * rawNorms[a * 3 + 1] + fnz * rawNorms[a * 3 + 2] < 0;

    if (dAC <= dBD) {
      if (flip) { rawIdx[ptr++] = a; rawIdx[ptr++] = c; rawIdx[ptr++] = b; rawIdx[ptr++] = a; rawIdx[ptr++] = d; rawIdx[ptr++] = c; }
      else { rawIdx[ptr++] = a; rawIdx[ptr++] = b; rawIdx[ptr++] = c; rawIdx[ptr++] = a; rawIdx[ptr++] = c; rawIdx[ptr++] = d; }
    } else {
      if (flip) { rawIdx[ptr++] = a; rawIdx[ptr++] = d; rawIdx[ptr++] = b; rawIdx[ptr++] = b; rawIdx[ptr++] = d; rawIdx[ptr++] = c; }
      else { rawIdx[ptr++] = a; rawIdx[ptr++] = b; rawIdx[ptr++] = d; rawIdx[ptr++] = b; rawIdx[ptr++] = c; rawIdx[ptr++] = d; }
    }
  }

  const dec = decimateCurvatureAdaptiveQEM(rawPos, rawIdx, spec.targetTriangles, sdf, spec.importanceFn);
  const positions = dec.positions;
  const indices = dec.indices;
  const vCount = positions.length / 3;
  const triCount = indices.length / 3;

  const normals = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const matType = new Float32Array(vCount);
  const detail = new Float32Array(vCount);

  for (let v = 0; v < vCount; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    const nx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const ny = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const nz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const ux = nx / nLen, uy = ny / nLen, uz = nz / nLen;
    normals[v * 3] = ux; normals[v * 3 + 1] = uy; normals[v * 3 + 2] = uz;

    const st = spec.evalStyle(x, y, z, ux, uy, uz);
    colors[v * 3] = st.col[0]; colors[v * 3 + 1] = st.col[1]; colors[v * 3 + 2] = st.col[2];
    matType[v] = st.mat;
    detail[v] = st.detail;
  }

  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
    const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
    const cx = positions[c * 3], cy = positions[c * 3 + 1], cz = positions[c * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fnx = e1y * e2z - e1z * e2y, fny = e1z * e2x - e1x * e2z, fnz = e1x * e2y - e1y * e2x;
    const anx = normals[a * 3] + normals[b * 3] + normals[c * 3];
    const any = normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1];
    const anz = normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2];
    if (fnx * anx + fny * any + fnz * anz < 0) {
      indices[t * 3 + 1] = c;
      indices[t * 3 + 2] = b;
    }
  }

  return {
    id: spec.id,
    positions,
    restPositions: new Float32Array(positions),
    normals,
    restNormals: new Float32Array(normals),
    colors,
    matType,
    detail,
    indices,
    vertexCount: vCount,
    triangleCount: triCount,
  };
}

// ============================================================================
// 7. GLOBOS OCULARES 3D + TRAÇOS FACIAIS ALINHADOS AOS MARCOS DO LANDMARKER
// ============================================================================
function buildMaleEyeball(side: -1 | 1): BasketballEyeballData {
  const center = side === -1 ? BASKETBALL_LANDMARKS.eyeL : BASKETBALL_LANDMARKS.eyeR;
  const rx = BASKETBALL_LANDMARKS.eyeRadiusX;
  const ry = BASKETBALL_LANDMARKS.eyeRadiusY;
  const rz = BASKETBALL_LANDMARKS.eyeRadiusZ;

  let verts: Vec3[] = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];
  let tris: Array<[number, number, number]> = [
    [0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4],
    [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5],
  ];

  for (let sub = 0; sub < 3; sub++) {
    const midCache = new Map<string, number>();
    const getMid = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const hit = midCache.get(key);
      if (hit !== undefined) return hit;
      const mx = (verts[a][0] + verts[b][0]) * 0.5;
      const my = (verts[a][1] + verts[b][1]) * 0.5;
      const mz = (verts[a][2] + verts[b][2]) * 0.5;
      const l = Math.hypot(mx, my, mz) || 1;
      const id = verts.length;
      verts.push([mx / l, my / l, mz / l]);
      midCache.set(key, id);
      return id;
    };
    const next: Array<[number, number, number]> = [];
    for (const [a, b, c] of tris) {
      const ab = getMid(a, b), bc = getMid(b, c), ca = getMid(c, a);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    tris = next;
  }

  const positions = new Float32Array(verts.length * 3);
  const normals = new Float32Array(verts.length * 3);
  const uvs = new Float32Array(verts.length * 2);
  for (let i = 0; i < verts.length; i++) {
    const [nx, ny, nz] = verts[i];
    positions[i * 3] = nx * rx;
    positions[i * 3 + 1] = ny * ry;
    positions[i * 3 + 2] = nz * rz;
    const gnx = nx / rx, gny = ny / ry, gnz = nz / rz;
    const gl = Math.hypot(gnx, gny, gnz) || 1;
    normals[i * 3] = gnx / gl; normals[i * 3 + 1] = gny / gl; normals[i * 3 + 2] = gnz / gl;
    uvs[i * 2] = nx * 0.5 + 0.5; uvs[i * 2 + 1] = ny * 0.5 + 0.5;
  }
  const indices = new Uint32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    indices[i * 3] = tris[i][0]; indices[i * 3 + 1] = tris[i][1]; indices[i * 3 + 2] = tris[i][2];
  }
  return { side, center, positions, normals, uvs, indices };
}

function projectFaceZ(x: number, y: number, zStart: number, offsetOut: number): number {
  let z = zStart;
  const ax = Math.abs(x);
  for (let i = 0; i < 12; i++) {
    const f = evalMaleHeadSDF(ax, y, z);
    const eps = 0.35;
    const dfdz = (evalMaleHeadSDF(ax, y, z + eps) - evalMaleHeadSDF(ax, y, z - eps)) / (2 * eps);
    if (Math.abs(dfdz) > 0.05) z -= clamp(f / dfdz, -4.0, 4.0);
  }
  return z + offsetOut;
}

function buildMaleFacialAccents3D(): BasketballMeshData {
  const posList: number[] = [];
  const normList: number[] = [];
  const colList: number[] = [];
  const matList: number[] = [];
  const detList: number[] = [];
  const idxList: number[] = [];

  const addRibbon = (pts: Array<[number, number, number, number]>, col: RgbLin, matIdx: number, detVal: number) => {
    const baseV = posList.length / 3;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x, y, z, hh] = pts[i];
      posList.push(x, y + hh, z, x, y - hh, z);
      normList.push(0, 0.25, 0.96, 0, -0.15, 0.98);
      colList.push(col[0], col[1], col[2], col[0], col[1], col[2]);
      matList.push(matIdx, matIdx);
      detList.push(detVal, detVal);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = baseV + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idxList.push(a, b, c, b, d, c);
    }
  };

  const INK = hex('#141010');
  const MOUTH_INK = hex('#3d2219');
  const CREASE_INK = hex('#38251e');
  const ex = Math.abs(BASKETBALL_LANDMARKS.eyeL[0]);
  const ey = BASKETBALL_LANDMARKS.eyeL[1];
  const by = BASKETBALL_LANDMARKS.browY;
  const my = BASKETBALL_LANDMARKS.mouthCenter[1];

  for (const side of [-1, 1] as const) {
    // 1. Sobrancelha masculina arqueada firme assentada na pele da testa
    const browPts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12;
      const x = side * lerp(9.5, 36.5, u);
      const y = by + Math.sin(u * Math.PI * 0.8) * 2.8 - u * 0.8;
      const zSurf = projectFaceZ(x, y, 48.0, 0.35);
      const hh = lerp(2.2, 0.85, Math.pow(u, 1.35));
      browPts.push([x, y, zSurf, hh]);
    }
    if (side === -1) browPts.reverse();
    addRibbon(browPts, INK, 5, 0.4);

    // 2. Dobra palpebral / Vinco da pálpebra superior colado na pálpebra
    const creasePts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10;
      const x = side * lerp(ex - 6.5, ex + 7.5, u);
      const y = ey + 5.2 + Math.sin(u * Math.PI) * 1.6;
      const zSurf = projectFaceZ(x, y, 44.0, 0.25);
      const hh = lerp(0.35, 0.65, Math.sin(u * Math.PI));
      creasePts.push([x, y, zSurf, hh]);
    }
    if (side === -1) creasePts.reverse();
    addRibbon(creasePts, CREASE_INK, 5, 0.5);

    // 3. Pálpebra superior nítida colada na borda da cavidade orbital (zero flutuação ou invasão do nariz)
    const lashPts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 14; k++) {
      const u = k / 14;
      const x = side * lerp(ex - 7.8, ex + 8.8, u);
      const y = ey + 1.8 + Math.sin(u * Math.PI) * 2.4;
      const zSurf = Math.min(48.2, projectFaceZ(x, y, 44.0, 0.35));
      const hh = lerp(0.55, 1.25, Math.sin(u * Math.PI * 0.92));
      lashPts.push([x, y, zSurf, hh]);
    }
    if (side === -1) lashPts.reverse();
    addRibbon(lashPts, INK, 5, 0.8);

    // 4. Borda inferior da órbita colada na pele (sem projetar à frente da ponte nasal)
    const lowerLidPts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10;
      const x = side * lerp(ex - 6.2, ex + 7.2, u);
      const y = ey - 4.0 - Math.sin(u * Math.PI) * 1.0;
      const zSurf = Math.min(47.4, projectFaceZ(x, y, 43.0, 0.20));
      const hh = lerp(0.28, 0.55, Math.sin(u * Math.PI));
      lowerLidPts.push([x, y, zSurf, hh]);
    }
    if (side === -1) lowerLidPts.reverse();
    addRibbon(lowerLidPts, CREASE_INK, 5, 0.4);
  }

  // 5. Linha divisória dos lábios colada na superfície labial
  const mouthPts: Array<[number, number, number, number]> = [];
  for (let k = 0; k <= 16; k++) {
    const t = (k / 16) * 2 - 1;
    const x = t * 13.5;
    const y = my - Math.cos(t * 2.2) * 0.35 + t * t * 0.35;
    const zSurf = projectFaceZ(x, y, 54.0, 0.30);
    const hh = lerp(0.95, 0.45, Math.abs(t));
    mouthPts.push([x, y, zSurf, hh]);
  }
  addRibbon(mouthPts, MOUTH_INK, 5, 0.35);

  // 6. Vinco de sombra abaixo do lábio inferior
  const chinFoldPts: Array<[number, number, number, number]> = [];
  for (let k = 0; k <= 8; k++) {
    const t = (k / 8) * 2 - 1;
    const x = t * 7.0;
    const y = my - 6.8 + t * t * 0.8;
    const zSurf = projectFaceZ(x, y, 52.0, 0.25);
    const hh = lerp(0.55, 0.25, Math.abs(t));
    chinFoldPts.push([x, y, zSurf, hh]);
  }
  addRibbon(chinFoldPts, CREASE_INK, 5, 0.3);

  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  return {
    id: 'basketball_facial_accents',
    positions,
    restPositions: new Float32Array(positions),
    normals,
    restNormals: new Float32Array(normals),
    colors: new Float32Array(colList),
    matType: new Float32Array(matList),
    detail: new Float32Array(detList),
    indices: new Uint32Array(idxList),
    vertexCount: posList.length / 3,
    triangleCount: idxList.length / 3,
  };
}

// ============================================================================
// 8. PALETA FIEL À FOLHA DE REFERÊNCIA
// ============================================================================
const SKIN_MORENO = hex('#9f6b4b');
const SKIN_SHADE_WARM = hex('#75472d');
const SKIN_KNUCKLE = hex('#885438');
const LIP_TONE = hex('#7e4b3c');
const NAIL_TONE = hex('#c99d83');

const HAIR_DARK_CURL = hex('#1d1513');
const HAIR_WARM_CURL = hex('#33231d');

const BAND_WHITE = hex('#f2f4f7');
const JERSEY_NAVY = hex('#212f4a');
const SOCK_GRAY = hex('#7a8494');
const SNEAKER_NAVY = hex('#1c273e');

let _cachedBasketball: BasketballPlayer3DCharacter | null = null;

export function clearBasketballCache(): void {
  _cachedBasketball = null;
}

export function buildBasketballPlayer3D(): BasketballPlayer3DCharacter {
  if (_cachedBasketball) return _cachedBasketball;

  const bodyGx = buildAdaptiveAxis(-395, 395, 7.2, (v) => {
    const av = Math.abs(v);
    if (av < 56) return 2.8;
    if (av > 275 && av < 380) return 3.8;
    return 1.0;
  });
  const bodyGy = buildAdaptiveAxis(50, 1236, 7.2, (v) => {
    if (v > 1052 && v < 1180) return 3.2;
    if (v > 560 && v < 710) return 3.0;
    return 1.0;
  });
  const bodyGz = buildAdaptiveAxis(-82, 88, 7.2, (v) => {
    if (v > 20 && v < 76) return 2.8;
    if (v >= -10 && v <= 20) return 3.6;
    return 1.0;
  });

  const bodySeeds: Vec3[] = [
    [0, 1175, 16],
    [0, 1110, 66],
    [0, 1030, 18],
    [0, 894, 50],
    [0, 760, 40],
    [0, 685, -42],
    [210, 875, -6],
    [-210, 875, -6],
    [285, 745, 0],
    [-285, 745, 0],
    basketHandLocalToWorld(1, 28, 12, 0),
    basketHandLocalToWorld(-1, 28, 12, 0),
    ...BASKETBALL_FINGER_RAYS.flatMap((r) => [
      basketHandLocalToWorld(1, r.u1 - 8, r.v1, r.n1),
      basketHandLocalToWorld(-1, r.u1 - 8, r.v1, r.n1),
    ]),
    [72, 515, 22],
    [-72, 515, 22],
    [78, 304, -22],
    [-78, 304, -22],
    [78, 105, 18],
    [-78, 105, 18],
  ];

  const [ex, ey, ez] = [Math.abs(BASKETBALL_LANDMARKS.eyeL[0]), BASKETBALL_LANDMARKS.eyeL[1], BASKETBALL_LANDMARKS.eyeL[2]];
  const my = BASKETBALL_LANDMARKS.mouthCenter[1];
  const mz = BASKETBALL_LANDMARKS.mouthCenter[2];
  const [kx, ky, kz] = BASKETBALL_LANDMARKS.kneeL;
  const [eX, eY, eZ] = BASKETBALL_LANDMARKS.elbowL;
  const wx = BASKETBALL_LANDMARKS.wristL[0];

  const body = extractSeamlessSDFMesh({
    id: 'basketball_body_3d',
    sdf: evalBasketballBodySDF,
    gx: bodyGx,
    gy: bodyGy,
    gz: bodyGz,
    seeds: bodySeeds,
    smoothPasses: 2,
    targetTriangles: 20500,
    importanceFn: (x, y, z) => {
      const ax = Math.abs(x);
      if (y > 1050 && y < 1175 && ax < 54 && z > 12) return 28.0;
      if (ax > wx + 8 && y < 690 && y > 545) return 48.0;
      if (y > 840 && y < 975 && ax < 130) return 3.6;
      return 1.0;
    },
    evalStyle: (x, y, z, _nx, _ny, nz) => {
      const ax = Math.abs(x);
      let col: RgbLin = [...SKIN_MORENO];
      const mat = 0;
      let detail = 0;

      const dCheek = Math.hypot((ax - 28) / 16, (y - 1124) / 13, (z - 46) / 18);
      const dKnee = Math.hypot((ax - kx) / 18, (y - ky) / 18, (z - (kz + 14)) / 18);
      const dElbow = Math.hypot((ax - eX) / 18, (y - eY) / 18, (z - eZ) / 18);
      col = mix3(col, SKIN_SHADE_WARM, Math.exp(-dKnee * dKnee) * 0.24 + Math.exp(-dElbow * dElbow) * 0.20);
      col = mix3(col, SKIN_KNUCKLE, Math.exp(-dCheek * dCheek) * 0.14);

      if (y > my - 8 && y < my + 8 && ax < 16 && z > mz - 8) {
        const dLip = Math.hypot(ax / 14.0, (y - my) / 3.8, (z - (mz + 1.0)) / 5.5);
        if (dLip < 1.0 && nz > 0.25) col = mix3(col, LIP_TONE, (1 - dLip) * 0.42);
      }

      if (ax > wx + 28 && y < 650) {
        col = mix3(col, NAIL_TONE, nz < -0.25 ? 0.35 : 0.10);
      }

      const pecUnder = Math.exp(-Math.pow((y - 860) / 8.5, 2)) * smoothstep(10, 68, ax) * smoothstep(16, 48, z);
      const sternum = Math.exp(-Math.pow(ax / 8.5, 2)) * Math.exp(-Math.pow((y - 888) / 24, 2)) * smoothstep(16, 54, z);
      const bicepSplit = Math.exp(-Math.pow((ax - 178) / 32, 2)) * Math.exp(-Math.pow((y - 875) / 18, 2));
      const calfShadow = Math.exp(-Math.pow((y - 304) / 34, 2)) * smoothstep(10, -25, z);
      const eyeSock = Math.hypot((ax - ex) / 12, (y - ey) / 8, (z - (ez + 4)) / 11);
      const sockShade = eyeSock < 1.0 ? (1 - eyeSock) * 0.36 : 0;

      detail = clamp(pecUnder * 0.48 + sternum * 0.34 + bicepSplit * 0.20 + calfShadow * 0.25 + sockShade, 0, 0.85);
      return { col, mat, detail };
    },
  });

  const hbY = BASKETBALL_LANDMARKS.headbandY;
  const headband = extractSeamlessSDFMesh({
    id: 'basketball_headband',
    sdf: evalHeadbandSDF,
    gx: buildAdaptiveAxis(-84, 84, 2.6, () => 1.0),
    gy: buildAdaptiveAxis(hbY - 28, hbY + 28, 2.6, () => 1.0),
    gz: buildAdaptiveAxis(-90, 82, 2.6, () => 1.0),
    seeds: [[0, hbY, 56], [0, hbY, -70], [54, hbY, 8], [-54, hbY, 8]],
    smoothPasses: 2,
    targetTriangles: 1800,
    importanceFn: () => 2.0,
    evalStyle: (_x, y) => ({ col: [...BAND_WHITE], mat: 2, detail: Math.abs(Math.sin(y * 1.2)) * 0.14 }),
  });

  const curlyHair = extractSeamlessSDFMesh({
    id: 'basketball_curly_hair',
    sdf: evalCurlyHairSDF,
    gx: buildAdaptiveAxis(-94, 94, 2.6, () => 1.0),
    gy: buildAdaptiveAxis(hbY - 12, BASKETBALL_LANDMARKS.totalHeight + 14, 2.6, () => 1.0),
    gz: buildAdaptiveAxis(-92, 82, 2.6, () => 1.0),
    seeds: [[0, hbY + 46, 0], [0, hbY + 24, -48], [44, hbY + 24, 22], [-44, hbY + 24, 22], [0, hbY + 12, -48]],
    smoothPasses: 2,
    targetTriangles: 6400,
    importanceFn: (_x, y) => (y > hbY ? 2.6 : 1.6),
    evalStyle: (x, y, z) => {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.34 + z * 0.26) * Math.cos(y * 0.36);
      const col = mix3(HAIR_DARK_CURL, HAIR_WARM_CURL, wave * 0.72);
      return { col, mat: 1, detail: (1 - wave) * 0.35 };
    },
  });

  const jersey = extractSeamlessSDFMesh({
    id: 'basketball_jersey',
    sdf: evalBasketballJerseySDF,
    gx: buildAdaptiveAxis(-185, 185, 4.4, (v) => (Math.abs(v) > 80 || Math.abs(v) < 52 ? 1.6 : 1.0)),
    gy: buildAdaptiveAxis(BASKETBALL_LANDMARKS.jerseyHemY - 8, TORSO_Y_MAX + 8, 4.4, (v) =>
      v > 900 || v < 720 ? 1.6 : 1.0
    ),
    gz: buildAdaptiveAxis(-72, 74, 4.4, () => 1.0),
    seeds: [[0, 835, 54], [0, 835, -50], [75, 960, 0], [-75, 960, 0]],
    smoothPasses: 3,
    targetTriangles: 4600,
    importanceFn: (x, y) => (y > 900 || Math.abs(x) > 85 ? 4.5 : 1.2),
    evalStyle: (x, y) => {
      const ax = Math.abs(x);
      const fold = (0.5 - 0.5 * Math.sin(ax * 0.16 + y * 0.05)) * smoothstep(790, 710, y) * 0.24;
      return { col: [...JERSEY_NAVY], mat: 6.0, detail: fold };
    },
  });

  const shorts = extractSeamlessSDFMesh({
    id: 'basketball_shorts',
    sdf: evalBasketballShortsSDF,
    gx: buildAdaptiveAxis(-165, 165, 5.2, () => 1.15),
    gy: buildAdaptiveAxis(BASKETBALL_LANDMARKS.shortsHemY - 8, BASKETBALL_LANDMARKS.shortsWaistY + 8, 5.2, (v) =>
      v < 480 || v > 680 ? 1.6 : 1.0
    ),
    gz: buildAdaptiveAxis(-78, 76, 5.2, () => 1.0),
    seeds: [[0, 650, 50], [0, 630, -52], [82, 515, 44], [-82, 515, 44]],
    smoothPasses: 3,
    targetTriangles: 3800,
    importanceFn: (_x, y) => (y < 480 || y > 680 ? 3.8 : 1.0),
    evalStyle: (x, y) => {
      const ax = Math.abs(x);
      const fold = (0.5 - 0.5 * Math.sin(ax * 0.18 + y * 0.05)) * 0.22;
      return { col: [...JERSEY_NAVY], mat: 7.0, detail: fold };
    },
  });

  const [wX, wY, wZ] = BASKETBALL_LANDMARKS.wristL;
  const wristband = extractSeamlessSDFMesh({
    id: 'basketball_wristband',
    sdf: evalWristbandSDF,
    gx: buildAdaptiveAxis(wX - 40, wX + 30, 2.8, () => 1.0),
    gy: buildAdaptiveAxis(wY - 26, wY + 50, 2.8, () => 1.0),
    gz: buildAdaptiveAxis(wZ - 32, wZ + 32, 2.8, () => 1.0),
    seeds: [[wX - 10, wY + 12, wZ + 12], [wX - 10, wY + 12, wZ - 12]],
    smoothPasses: 2,
    targetTriangles: 800,
    importanceFn: () => 2.0,
    evalStyle: () => ({ col: [...BAND_WHITE], mat: 2.0, detail: 0.08 }),
  });

  const fx = BASKETBALL_LANDMARKS.ankleL[0];
  const footwear = extractSeamlessSDFMesh({
    id: 'basketball_footwear',
    sdf: evalFootwearSDF,
    gx: buildAdaptiveAxis(-(fx + 48), fx + 48, 3.6, (v) => (Math.abs(v) > fx - 36 && Math.abs(v) < fx + 36 ? 1.8 : 1.0)),
    gy: buildAdaptiveAxis(BASKETBALL_LANDMARKS.floorY - 3, BASKETBALL_LANDMARKS.sockTopY + 10, 3.6, (v) =>
      v < BASKETBALL_LANDMARKS.sneakerTopY + 8 ? 1.9 : 1.1
    ),
    gz: buildAdaptiveAxis(-42, 110, 3.6, (v) => (v > -30 && v < 100 ? 1.8 : 1.0)),
    seeds: [[fx, 95, 25], [-fx, 95, 25], [fx, 200, 10], [-fx, 200, 10]],
    smoothPasses: 2,
    targetTriangles: 5400,
    importanceFn: (_x, y, z) => (y < 185 && z > -24 ? 5.2 : 1.5),
    evalStyle: () => ({ col: [...SNEAKER_NAVY], mat: 3.0, detail: 0.16 }),
  });

  const eyeballL = buildMaleEyeball(-1);
  const eyeballR = buildMaleEyeball(1);
  const facialAccents = buildMaleFacialAccents3D();

  _cachedBasketball = {
    body,
    eyeballL,
    eyeballR,
    facialAccents,
    curlyHair,
    headband,
    jersey,
    shorts,
    wristband,
    footwear,
    bodyTriangles: body.triangleCount + facialAccents.triangleCount + (eyeballL.indices.length * 2) / 3,
    hairTriangles: curlyHair.triangleCount + headband.triangleCount,
    outfitTriangles: jersey.triangleCount + shorts.triangleCount + wristband.triangleCount + footwear.triangleCount,
  };
  return _cachedBasketball;
}

// ============================================================================
// 9. RIG VIVO GUIADO PELOS MARCOS ARTICULARES DO LANDMARKER
// ============================================================================
export function applyBasketballRigDeformation(
  mesh: BasketballMeshData,
  rig: BasketballRigParams,
  isFaceMesh: boolean,
  isUpperBodyMesh: boolean,
  isLeftWristband = false,
  isJerseyMesh = false
): void {
  const rest = mesh.restPositions;
  const pos = mesh.positions;
  const restN = mesh.restNormals;
  const norm = mesh.normals;
  const n = mesh.vertexCount;

  const liftAngle = rig.armPose * 1.15;
  const [sx, sy] = [BASKETBALL_LANDMARKS.shoulderL[0], BASKETBALL_LANDMARKS.shoulderL[1]];
  const [wx, wy, wz] = BASKETBALL_LANDMARKS.wristL;
  const ex = Math.abs(BASKETBALL_LANDMARKS.eyeL[0]);
  const ey = BASKETBALL_LANDMARKS.eyeL[1];
  const my = BASKETBALL_LANDMARKS.mouthCenter[1];
  const chinY = BASKETBALL_LANDMARKS.chin[1];

  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let x = rest[k];
    let y = rest[k + 1];
    let z = rest[k + 2];
    let nx = restN[k];
    let ny = restN[k + 1];
    let nz = restN[k + 2];

    const isHeadOrNeck = y > 988 && Math.abs(x) < 76;
    if (isJerseyMesh && Math.abs(rig.armPose) > 1e-4 && y > 905 && Math.abs(x) > 78) {
      const side = x >= 0 ? 1 : -1;
      const ax = Math.abs(x);
      const wStrap = smoothstep(78, 120, ax) * smoothstep(905, 968, y) * 0.22;
      if (wStrap > 1e-4) {
        const angle = liftAngle * wStrap * side;
        const px = side * 62;
        const py = 950;
        const dx = x - px;
        const dy = y - py;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        x = px + dx * c - dy * s;
        y = py + dx * s + dy * c;
        const rnx = nx * c - ny * s;
        const rny = nx * s + ny * c;
        nx = rnx;
        ny = rny;
      }
    } else if ((isUpperBodyMesh || isLeftWristband) && !isHeadOrNeck && Math.abs(x) > 66 && y > 525) {
      const side = x >= 0 ? 1 : -1;
      const ax = Math.abs(x);

      const threshLo = y > 885 ? lerp(128, 114, smoothstep(885, 945, y)) : 132;
      const threshHi = y > 885 ? lerp(156, 146, smoothstep(885, 945, y)) : 158;
      const wArm = isLeftWristband ? 1.0 : smoothstep(threshLo, threshHi, ax) * smoothstep(525, 555, y);
      const wClav = isLeftWristband ? 0.0 : smoothstep(66, 118, ax) * smoothstep(900, 956, y) * (1.0 - wArm);

      if (!isLeftWristband && rig.fingerCurl > 0.001 && ax > wx + 4) {
        const rx = ax - wx;
        const ry = y - wy;
        const rz = z - wz;
        const u = rx * BASKET_HAND_UX + ry * BASKET_HAND_UY + rz * BASKET_HAND_UZ;
        const wFinger = smoothstep(36, 50, u);
        if (wFinger > 0.001) {
          const curlRad = rig.fingerCurl * 1.15 * wFinger;
          const uPivot = 40;
          const du = u - uPivot;
          const nLoc = rx * BASKET_HAND_NX + ry * BASKET_HAND_NY + rz * BASKET_HAND_NZ;
          const vLoc = rx * BASKET_HAND_VX + ry * BASKET_HAND_VY + rz * BASKET_HAND_VZ;
          const cF = Math.cos(curlRad);
          const sF = Math.sin(curlRad);
          const nu = uPivot + du * cF + nLoc * sF;
          const nn = -du * sF + nLoc * cF;
          x = side * (wx + BASKET_HAND_UX * nu + BASKET_HAND_VX * vLoc + BASKET_HAND_NX * nn);
          y = wy + BASKET_HAND_UY * nu + BASKET_HAND_VY * vLoc + BASKET_HAND_NY * nn;
          z = wz + BASKET_HAND_UZ * nu + BASKET_HAND_VZ * vLoc + BASKET_HAND_NZ * nn;

          const snx = side * nx;
          const nuN = snx * BASKET_HAND_UX + ny * BASKET_HAND_UY + nz * BASKET_HAND_UZ;
          const nvN = snx * BASKET_HAND_VX + ny * BASKET_HAND_VY + nz * BASKET_HAND_VZ;
          const nnN = snx * BASKET_HAND_NX + ny * BASKET_HAND_NY + nz * BASKET_HAND_NZ;
          const rNuN = nuN * cF + nnN * sF;
          const rNnN = -nuN * sF + nnN * cF;
          nx = side * (BASKET_HAND_UX * rNuN + BASKET_HAND_VX * nvN + BASKET_HAND_NX * rNnN);
          ny = BASKET_HAND_UY * rNuN + BASKET_HAND_VY * nvN + BASKET_HAND_NY * rNnN;
          nz = BASKET_HAND_UZ * rNuN + BASKET_HAND_VZ * nvN + BASKET_HAND_NZ * rNnN;
        }
      }

      const clavLift = rig.armPose * 0.14;
      const angle = (liftAngle * wArm + clavLift * wClav) * side;
      if (Math.abs(angle) > 1e-4) {
        const px = side * lerp(56, sx - 6, wArm);
        const py = lerp(946, sy, wArm);
        const dx = x - px;
        const dy = y - py;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        x = px + dx * c - dy * s;
        y = py + dx * s + dy * c;

        const rnx = nx * c - ny * s;
        const rny = nx * s + ny * c;
        nx = rnx;
        ny = rny;
      }
    }

    if (isFaceMesh && y > chinY - 4 && y < BASKETBALL_LANDMARKS.headbandY - 6 && Math.abs(x) < 54 && z > 10) {
      const ax = Math.abs(x);
      if (rig.blink > 0.001 && y > ey - 7 && y < ey + 8 && ax > ex - 13 && ax < ex + 13) {
        const wBlink =
          Math.exp(-Math.pow((ax - ex) / 10.5, 2)) *
          smoothstep(ey - 7, ey - 1, y) *
          smoothstep(ey + 8, ey + 2, y);
        y -= wBlink * rig.blink * 7.5;
        z += wBlink * rig.blink * 1.8;
      }

      if (rig.mouthOpen > 0.001 && y > chinY - 4 && y < my + 4 && ax < 24) {
        const wJaw = Math.exp(-Math.pow(ax / 18.0, 2)) * smoothstep(my + 3.0, my - 4.0, y) * smoothstep(chinY - 4, chinY + 8, y);
        y -= wJaw * rig.mouthOpen * 7.5;
        z -= wJaw * rig.mouthOpen * 2.2;
      }

      if (rig.smile > 0.001 && y > my - 8 && y < my + 8 && ax > 5 && ax < 22) {
        const wCorner = Math.exp(-Math.pow((ax - 13.5) / 5.2, 2)) * Math.exp(-Math.pow((y - my) / 4.5, 2));
        y += wCorner * rig.smile * 3.0;
        x += (x >= 0 ? 1 : -1) * wCorner * rig.smile * 1.5;
      }
    }

    pos[k] = x;
    pos[k + 1] = y;
    pos[k + 2] = z;
    norm[k] = nx;
    norm[k + 1] = ny;
    norm[k + 2] = nz;
  }
}
