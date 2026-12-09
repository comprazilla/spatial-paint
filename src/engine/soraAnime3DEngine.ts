import * as THREE from 'three';

/**
 * soraAnime3DEngine.ts
 *
 * SORA v1 ANIME — MOTOR 3D PROCEDURAL CONTÍNUO SEM EMENDA + TOPOLOGIA ADAPTATIVA POR CURVATURA (QEM)
 *
 * Arquitetura 100% independente e livre de burlas:
 *  - Anatomia feminina anime contínua por spline cúbica monótona (PCHIP) de ombros, clavículas,
 *    busto alto proporcional, cintura única limpa, quadril suave, coxas, panturrilhas, mãos (5 dedos)
 *    e pés (5 dedos) — ZERO blocos empilhados e ZERO emenda frente/costas!
 *  - Redução adaptativa por curvatura (Quadric Error Metrics — Garland & Heckbert) com validação
 *    estrita de condição de link (2-manifold sem furos) + edge-flips Delaunay em superfície +
 *    projeção exata de Newton-Raphson: polígonos amplos e limpos em regiões suaves e triângulos
 *    finos concentrados apenas em olhos côncavos, boca, 5 dedos das mãos e 5 dedos dos pés!
 */

export interface SoraMeshData {
  id: string;
  positions: Float32Array;
  restPositions: Float32Array;
  normals: Float32Array;
  restNormals: Float32Array;
  colors: Float32Array;
  /** 0 = pele anime, 1 = cabelo anime (angel ring), 2 = tecido fosco, 3 = chinelo, 4 = unha, 5 = cílios/cavidade */
  matType: Float32Array;
  /** Máscara de detalhe [0..1] (rubor, dobras, AO suave) */
  detail: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface SoraEyeballData {
  side: -1 | 1;
  center: [number, number, number];
  radius: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export interface SoraRigParams {
  armLower: number;   // 0 = Pose V aberta para cima (~38°), 1 = Braços abaixados relaxados
  fingerCurl: number; // 0 = Mãos abertas, 1 = Dedos curvados
  blink: number;      // 0 = Olhos abertos, 1 = Piscar fechado
  mouthOpen: number;  // 0 = Boca fechada suave, 1 = Boca aberta ("Aah")
  smile: number;      // 0 = Neutra, 1 = Sorriso anime
  eyeGazeX: number;   // -1..+1 olhar horizontal
}

export interface SoraCompleteAnimeCharacter {
  body: SoraMeshData;
  eyeballL: SoraEyeballData;
  eyeballR: SoraEyeballData;
  lashesAndBrows: SoraMeshData;
  shortHair: SoraMeshData;
  blackTee: SoraMeshData;
  sweatpants: SoraMeshData;
  flipFlops: SoraMeshData;
  bodyTriangles: number;
  hairTriangles: number;
  outfitTriangles: number;
}

type RgbLin = [number, number, number];
type Vec3 = [number, number, number];

const _tmpCol = new THREE.Color();
function hex(h: string): RgbLin {
  _tmpCol.set(h);
  return [_tmpCol.r, _tmpCol.g, _tmpCol.b];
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

/** C2 Polynomial Smooth Minimum (mistura orgânica contínua) */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}

/** Smooth Maximum (subtração orgânica para órbitas côncavas, arco plantar, recortes) */
function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** Interpolação Cúbica Monótona de Hermite (PCHIP — ZERO overshoot ou barriga artificial!) */
function evalPchip(x: number, xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;

  const h = xs[i + 1] - xs[i];
  const s = (ys[i + 1] - ys[i]) / h;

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
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  void s;
  return h00 * ys[i] + h10 * h * m0 + h01 * ys[i + 1] + h11 * h * m1;
}

/** Distância assinada a um elipsoide orgânico escalado */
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

/** Segmento anatômico afilado suave entre A e B */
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
// MARCOS ANATÔMICOS DA SORA v1 ANIME (POSE V ABERTA, ~6,2 CABEÇAS GENSHIN COM VOLUME 3D REAL)
// ============================================================================
export const SORA_LANDMARKS = {
  floorY: 50,
  headCenter: [0, 994, 0] as Vec3,
  eyeL: [-28.0, 968.6, 39.2] as Vec3,
  eyeR: [28.0, 968.6, 39.2] as Vec3,
  eyeRadius: 13.6,
  mouthCenter: [0, 936.0, 56.5] as Vec3,
  shoulderR: [79, 846, -4] as Vec3,
  elbowR: [174, 924, -5] as Vec3,
  wristR: [256, 994, 5] as Vec3,
};

// Base ortonormal da mão direita na Pose V aberta (~40° acima da horizontal)
const HAND_U_LEN = Math.hypot(82, 70, 10);
const HAND_UX = 82 / HAND_U_LEN;
const HAND_UY = 70 / HAND_U_LEN;
const HAND_UZ = 10 / HAND_U_LEN;
const HAND_VX = -HAND_UY;
const HAND_VY = HAND_UX;
const HAND_VZ = 0;
const HAND_NX = HAND_UY * HAND_VZ - HAND_UZ * HAND_VY;
const HAND_NY = HAND_UZ * HAND_VX - HAND_UX * HAND_VZ;
const HAND_NZ = HAND_UX * HAND_VY - HAND_UY * HAND_VX;

function handLocalToWorld(side: 1 | -1, u: number, v: number, n: number): Vec3 {
  const wx = SORA_LANDMARKS.wristR[0] + HAND_UX * u + HAND_VX * v + HAND_NX * n;
  const wy = SORA_LANDMARKS.wristR[1] + HAND_UY * u + HAND_VY * v + HAND_NY * n;
  const wz = SORA_LANDMARKS.wristR[2] + HAND_UZ * u + HAND_VZ * v + HAND_NZ * n;
  return [side * wx, wy, wz];
}

// [txBase, txTip, zBase, zMid, zTip, yBase, yMid, yTip, rBase, rMid, rTip, sy]
const SORA_TOE_SPECS: ReadonlyArray<[number, number, number, number, number, number, number, number, number, number, number, number]> = [
  [24.7, 24.8, 34.5, 43.8, 51.4, 54.6, 53.7, 52.0, 4.35, 3.95, 3.45, 0.78], // 1º Dedão
  [33.0, 32.9, 33.5, 42.6, 50.0, 54.2, 53.2, 51.3, 2.95, 2.52, 2.15, 0.85], // 2º Dedo
  [38.7, 38.4, 31.8, 40.0, 46.5, 53.8, 52.8, 51.1, 2.75, 2.34, 1.98, 0.85], // 3º Dedo
  [44.0, 43.5, 29.2, 36.2, 42.0, 53.4, 52.4, 50.9, 2.55, 2.15, 1.82, 0.86], // 4º Dedo
  [48.9, 48.1, 26.0, 31.6, 36.6, 53.0, 52.1, 50.7, 2.35, 1.96, 1.65, 0.87], // 5º Mindinho
];

// ============================================================================
// PERFIL CONTÍNUO DO TRONCO FEMININO ANIME (CINTURA CURTA NATURAL + VOLUME LATERAL/Z REAL!)
// ============================================================================
const TORSO_Y = [514, 548, 592, 646, 710, 766, 804, 844, 868] as const;
const TORSO_RX = [70, 81, 84, 66, 49.0, 61.0, 68.0, 74.0, 28] as const;
const TORSO_ZF = [34, 37, 36, 33, 28.0, 34.0, 36.0, 31.0, 18] as const;
const TORSO_ZB = [-42, -55, -57, -41, -30.0, -39.0, -45.0, -39.0, -24] as const;

function evalContinuousAnimeTorsoSDF(ax: number, y: number, z: number): number {
  const yc = clamp(y, 514, 868);
  const rx = evalPchip(yc, TORSO_Y, TORSO_RX);
  const zF = evalPchip(yc, TORSO_Y, TORSO_ZF);
  const zB = evalPchip(yc, TORSO_Y, TORSO_ZB);
  const zC = 0.5 * (zF + zB);
  const rz = Math.max(14, 0.5 * (zF - zB));

  // Seção transversal anatômica feminina com profundidade torácica e pélvica reais
  const nx = ax / Math.max(rx, 10);
  const nz = (z - zC) / rz;
  const flatFront = z > zC ? 0.06 * smoothstep(635, 765, yc) * smoothstep(0.65, 0.0, nx) : 0;
  const rNorm = Math.hypot(nx, nz + flatFront);
  const radialD = (rNorm - 1.0) * Math.min(rx, rz);

  // Teto suave no trapézio e arco pélvico feminino suave em V
  const topCap = y - 870;
  const pelvicArchY = 510.0 + clamp(ax / 26.0, 0, 1) * 11.0;
  const botCap = pelvicArchY - y;
  let torso = smax(radialD, topCap, 11.0);
  torso = smax(torso, botCap, 14.0);

  // Sulco delicado da coluna vertebral + umbigo feminino proporcional (y=682)
  const spineGroove = sdTaperedLimb(ax, y, z, 0, 610, -41, 0, 830, -48, 7.0, 8.0, 1.0);
  const navelDimple = sdEllipsoid(ax, y, z, 0, 682, 31.5, 3.6, 4.4, 4.8);
  torso = smax(torso, -spineGroove, 7.0);
  torso = smax(torso, -navelDimple, 3.0);

  // Glúteos e quadris femininos com volume 3D real em 3/4 e costas
  const glute = sdEllipsoid(ax, y, z, 36, 578, -32, 42, 48, 36);
  const gluteCleft = sdEllipsoid(ax, y, z, 0, 572, -64, 7.0, 36, 16);
  torso = smin(torso, glute, 19.0);
  torso = smax(torso, -gluteCleft, 6.5);

  // Trapézio curto natural e clavículas delicadas acompanhando a Pose V
  const trap = sdTaperedLimb(ax, y, z, 14, 868, -6, 79, 852, -4, 19.5, 16.5, 0.94);
  const clavicle = sdTaperedLimb(ax, y, z, 12, 858, 17, 74, 864, 4, 5.8, 5.0, 0.85);
  torso = smin(torso, trap, 14.0);
  torso = smin(torso, clavicle, 7.5);

  // Busto feminino anime firme e proporcional (distância natural até a cintura y=710!)
  const bustCore = sdEllipsoid(ax, y, z, 28.5, 786, 28.0, 26.5, 25.0, 26.0);
  const bustUpperSlope = sdTaperedLimb(ax, y, z, 25.0, 826, 20.0, 28.5, 786, 31.0, 16.5, 23.5, 0.92);
  const bust = smin(bustCore, bustUpperSlope, 12.0);
  const sternumDip = sdEllipsoid(ax, y, z, 0, 788, 49, 9.0, 25, 12.0);
  torso = smin(torso, bust, 12.0);
  torso = smax(torso, -sternumDip, 6.0);

  return torso;
}

// ============================================================================
// CABEÇA E ROSTO ANIME GENSHIN IMPACT (~164mm — PROPORÇÃO REAL COM O CORPO!)
// ============================================================================
function evalAnimeHeadSDF(ax: number, y: number, z: number): number {
  const cranium = sdEllipsoid(ax, y, z, 0, 1002, -4, 67.0, 68.0, 69.0);

  // Contorno facial Genshin unificado e convexo (zero cova na bochecha, zero bulbo no queixo!)
  const u = clamp((986 - y) / 70, 0, 0.992);
  const jawRx = 62.5 * Math.pow(1.0 - Math.pow(u, 1.55), 0.68);
  const jawRz = 59.5 * Math.pow(1.0 - 0.84 * Math.pow(u, 1.50), 0.68);
  const jawCz = lerp(1.0, 30.5, Math.pow(u, 1.15));
  const dxJ = ax / Math.max(jawRx, 4.5);
  const dzJ = (z - jawCz) / Math.max(jawRz, 14.5);
  const dyTop = Math.max(0, y - 998) / 38;
  const dyBot = Math.max(0, 919.5 - y) / 3.5;
  const faceV = (Math.hypot(dxJ, dzJ, dyTop, dyBot) - 1.0) * 26.0;

  let d = smin(cranium, faceV, 10.0);

  // OLHOS CÔNCAVOS GENSHIN/ÍNDIGO EXPRESSIVOS (100% ENCAIXADOS NA ÓRBITA SEM BOCHECHA SALTADA!)
  const eyeSocket = sdEllipsoid(ax, y, z, 28.0, 969.2, 51.4, 13.0, 8.6, 13.0);
  d = smax(d, -eyeSocket, 2.8);

  const upperLid1 = sdTaperedLimb(ax, y, z, 13.5, 973.8, 58.2, 28.5, 978.2, 54.0, 2.0, 2.2, 1.08);
  const upperLid2 = sdTaperedLimb(ax, y, z, 28.5, 978.2, 54.0, 42.5, 973.4, 45.0, 2.2, 1.8, 1.08);
  d = smin(d, smin(upperLid1, upperLid2, 3.8), 3.2);

  // Nariz anime pequeno e delicado
  const nose = sdTaperedLimb(ax, y, z, 0, 964.0, 58.0, 0, 952.0, 63.5, 2.0, 1.6, 1.08);
  d = smin(d, nose, 4.8);

  // Orelhas anime esculpidas com concha côncava
  if (ax > 54 && y > 930 && y < 1002) {
    const earOuter = sdEllipsoid(ax, y, z, 67.5, 964, -4, 6.2, 17.0, 10.5);
    const earHollow = sdEllipsoid(ax, y, z, 71.0, 964, -1.0, 3.6, 10.5, 6.0);
    const ear = smax(earOuter, -earHollow, 2.5);
    d = smin(d, ear, 5.5);
  }

  return d;
}

// ============================================================================
// CAMPO 3D UNIFICADO DO CORPO FEMININO ANIME (ZERO EMENDAS!)
// ============================================================================
function evalAnimeBodySDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  let d = 1e6;

  // A. CABEÇA (~6,2 CABEÇAS) & PESCOÇO FEMININO ESGUIO RECUADO SOB O QUEIXO (Y = 858..920)
  if (y > 842 && ax < 96) {
    const head = evalAnimeHeadSDF(ax, y, z);
    const neck = sdTaperedLimb(ax, y, z, 0, 858, -7, 0, 920, -12, 15.2, 13.2, 1.0);
    d = Math.min(d, smin(head, neck, 5.0));
  }

  // B. TRONCO CONTÍNUO FEMININO ANIME (Y = 500..890)
  if (y > 498 && y < 890 && ax < 130) {
    const torso = evalContinuousAnimeTorsoSDF(ax, y, z);
    d = smin(d, torso, 12.0);
  }

  // C. OMBROS, AXILAS CONTÍNUAS, BRAÇOS EM POSE V ABERTA + MÃOS FEMININAS AFILADAS (ZERO CAIXA!)
  if (ax > 42 && y > 775) {
    const [sx, sy, sz] = SORA_LANDMARKS.shoulderR;
    const [ex, ey, ez] = SORA_LANDMARKS.elbowR;
    const [wx, wy, wz] = SORA_LANDMARKS.wristR;

    const deltoid = sdEllipsoid(ax, y, z, sx + 2, sy + 2, sz, 22.5, 20.5, 22.0);
    const pecBridge = sdTaperedLimb(ax, y, z, 48, 818, 11, 108, 868, -2, 18.5, 15.0, 0.92);
    const latBridge = sdTaperedLimb(ax, y, z, 50, 808, -17, 106, 864, -7, 17.5, 14.0, 0.94);

    const upperArm = sdTaperedLimb(ax, y, z, sx, sy, sz, ex, ey, ez, 19.2, 14.8, 0.96);
    const forearm = sdTaperedLimb(ax, y, z, ex, ey, ez, wx, wy, wz, 14.6, 10.4, 0.94);

    let arm = smin(deltoid, upperArm, 10.5);
    arm = smin(arm, pecBridge, 12.0);
    arm = smin(arm, latBridge, 12.0);
    arm = smin(arm, forearm, 8.5);

    // MÃO FEMININA ESCULPIDA POR RAIOS METACARPAIS AFILADOS + 5 DEDOS GRACIOSOS (ZERO WEBBING!)
    if (ax > 220 && y > 948) {
      const rx = ax - wx;
      const ry = y - wy;
      const rz = z - wz;
      const u = rx * HAND_UX + ry * HAND_UY + rz * HAND_UZ;
      const v = rx * HAND_VX + ry * HAND_VY + rz * HAND_VZ;
      const n = rx * HAND_NX + ry * HAND_NY + rz * HAND_NZ;

      const wristBridge = sdTaperedLimb(u, v, n, -4, 0, 0, 15, 0, 0.5, 9.6, 11.0, 0.54);
      const palmInner = sdTaperedLimb(u, v, n, 10, 2, 0.5, 34, 9.0, 0.2, 7.2, 7.2, 0.56);
      const palmCenter = sdTaperedLimb(u, v, n, 10, 0, 0.8, 36, -0.5, 0.4, 7.8, 7.6, 0.54);
      const palmOuter = sdTaperedLimb(u, v, n, 10, -2, 0.3, 32, -9.8, 0.0, 6.4, 6.0, 0.54);
      const thenar = sdEllipsoid(u, v, n, 14.0, 9.0, 2.4, 10.5, 6.5, 4.8);
      let hand = smin(wristBridge, smin(palmInner, smin(palmCenter, palmOuter, 5.5), 5.5), 5.5);
      hand = smin(hand, thenar, 5.5);

      // Polegar curvo elegante + 4 dedos esguios bem separados (ZERO teia entre dedos!)
      const thumb1 = sdTaperedLimb(u, v, n, 12, 10.5, 2.0, 26, 23, 3.8, 4.2, 3.4, 0.94);
      const thumb2 = sdTaperedLimb(u, v, n, 26, 23, 3.8, 38, 32, 5.0, 3.4, 2.6, 0.92);
      hand = smin(hand, smin(thumb1, thumb2, 2.2), 4.0);

      const fingerSpecs: Array<[number, number, number, number, number, number]> = [
        [35.0, 12.6, 19.6, 33.5, 3.5, 2.4],   // Indicador
        [36.5, 3.8, 5.8, 38.5, 3.6, 2.5],     // Médio
        [35.2, -4.6, -7.8, 34.5, 3.4, 2.3],   // Anelar
        [32.6, -12.6, -19.2, 26.5, 3.0, 2.0], // Mínimo
      ];
      for (const [u0, vB, vT, len, rB, rT] of fingerSpecs) {
        const uMid = u0 + len * 0.54;
        const vMid = lerp(vB, vT, 0.54);
        const uEnd = u0 + len;
        const seg1 = sdTaperedLimb(u, v, n, u0, vB, 0, uMid, vMid, 0.7, rB, (rB + rT) * 0.50, 0.94);
        const seg2 = sdTaperedLimb(u, v, n, uMid, vMid, 0.7, uEnd, vT, 1.4, (rB + rT) * 0.50, rT, 0.92);
        hand = smin(hand, smin(seg1, seg2, 1.8), 2.0);
      }

      arm = smin(arm, hand, 6.0);
    }

    d = smin(d, arm, 13.5);
  }

  // D. PERNAS FEMININAS CURVILÍNEAS & PÉ ANATÔMICO DELICADO (ZERO TORNOZELO QUADRADO!)
  if (y < 595 && ax < 120) {
    const thigh = sdTaperedLimb(ax, y, z, 44.0, 568, -4, 37.5, 342, 1, 41.5, 22.8, 0.98);
    const outerHipCurve = sdEllipsoid(ax, y, z, 51.0, 528, -6, 35.0, 62.0, 38.0);
    const knee = sdEllipsoid(ax, y, z, 37.5, 336, 3.5, 21.8, 22.0, 21.8);
    const shin = sdTaperedLimb(ax, y, z, 37.5, 332, -1, 37.5, 102, -5.0, 21.2, 10.8, 0.96);
    const calf = sdEllipsoid(ax, y, z, 39.5, 246, -10.5, 22.5, 58.0, 23.5);
    const malMed = sdEllipsoid(ax, y, z, 29.8, 97, -3, 2.6, 5.2, 3.8);
    const malLat = sdEllipsoid(ax, y, z, 45.0, 92, -5, 2.6, 5.2, 3.8);

    let leg = smin(thigh, outerHipCurve, 16.0);
    leg = smin(leg, knee, 10.5);
    leg = smin(leg, shin, 10.5);
    leg = smin(leg, calf, 15.5);
    leg = smin(leg, malMed, 5.2);
    leg = smin(leg, malLat, 5.2);

    // PÉ FEMININO ESCULPIDO EM ARCO, MALÉOLOS, TENDÕES DORSAIS & 5 DEDOS CURVOS COM UNHAS 3D!
    if (y < 138) {
      const ankleCore = sdEllipsoid(ax, y, z, 37.5, 82.0, -3.5, 10.2, 17.5, 12.0);
      const achilles = sdTaperedLimb(ax, y, z, 37.5, 134.0, -8.5, 37.5, 62.0, -13.0, 8.8, 7.5, 0.84);
      const heel = sdEllipsoid(ax, y, z, 37.5, 59.5, -10.5, 11.2, 10.4, 13.6);
      const instep = sdTaperedLimb(ax, y, z, 37.5, 92.0, -3.5, 37.4, 61.2, 24.5, 10.0, 11.6, 0.72);
      const midfoot = sdTaperedLimb(ax, y, z, 37.5, 60.0, -7.0, 37.4, 55.6, 27.5, 11.0, 12.6, 0.66);
      const medialArch = sdTaperedLimb(ax, y, z, 35.2, 57.5, -4.0, 27.4, 54.8, 33.5, 9.2, 6.8, 0.64);
      const lateralArch = sdTaperedLimb(ax, y, z, 39.8, 57.5, -6.0, 47.2, 53.8, 25.0, 8.8, 5.6, 0.64);
      const ballOfFoot = sdTaperedLimb(ax, y, z, 26.2, 54.6, 33.5, 47.2, 53.4, 25.0, 6.3, 4.8, 0.66);

      let foot = smin(smin(smin(heel, achilles, 8.5), ankleCore, 8.5), instep, 9.5);
      foot = smin(foot, midfoot, 8.0);
      foot = smin(foot, smin(medialArch, lateralArch, 6.8), 7.2);
      foot = smin(foot, ballOfFoot, 6.0);

      // Tendões extensores sutis no dorso do pé (relevo anatômico feminino leve)
      if (y > 54 && y < 86 && z > 6 && z < 38) {
        const tend1 = sdTaperedLimb(ax, y, z, 35.5, 76.0, 8.0, 25.6, 59.0, 32.5, 1.6, 1.05, 0.8);
        const tend2 = sdTaperedLimb(ax, y, z, 37.8, 76.0, 8.0, 33.6, 58.4, 31.0, 1.4, 0.95, 0.8);
        const tend3 = sdTaperedLimb(ax, y, z, 40.0, 75.0, 7.5, 42.6, 57.4, 27.0, 1.3, 0.85, 0.8);
        foot = smin(foot, smin(tend1, smin(tend2, tend3, 3.0), 3.0), 3.0);
      }

      const archCut = sdEllipsoid(ax, y, z, 22.8, 49.0, 9.5, 9.5, 6.2, 13.5);
      foot = smax(foot, -archCut, 4.8);

      // 5 DEDOS ANATÔMICOS CURVADOS EM DUAS FALANGES + UNHAS ESCULPIDAS (ZERO BLOCAGEM!)
      if (z > 20 && y < 68) {
        let bigToe = 1e6;
        let latToes = 1e6;
        for (let ti = 0; ti < SORA_TOE_SPECS.length; ti++) {
          const [txB, txT, zB, zM, zT, yB, yM, yT, rB, rM, rT, sy] = SORA_TOE_SPECS[ti];
          const txM = lerp(txB, txT, 0.52);
          const seg1 = sdTaperedLimb(ax, y, z, txB, yB, zB, txM, yM, zM, rB, rM, sy);
          const seg2 = sdTaperedLimb(ax, y, z, txM, yM, zM, txT, yT, zT, rM, rT, sy);
          const padTip = sdEllipsoid(ax, y, z, txT, yT - rT * 0.16, zT - rT * 0.08, rT * 0.95, rT * sy * 0.92, rT * 1.02);
          let toe = smin(smin(seg1, seg2, 1.45), padTip, 1.25);
          const nailPlate = sdEllipsoid(
            ax, y, z,
            txT, yT + rT * sy * 0.68, zT - rT * 0.25,
            rT * 0.72, rT * 0.25, rT * 0.80
          );
          toe = smin(toe, nailPlate, 0.45);
          if (ti === 0) {
            bigToe = toe;
          } else {
            latToes = ti === 1 ? toe : smin(latToes, toe, 0.48);
          }
        }
        const toesD = Math.min(bigToe, latToes);
        foot = smin(foot, toesD, 2.35);
      }

      foot = smax(foot, 49.7 - y, 1.8);
      leg = smin(leg, foot, 10.0);
    }

    d = smin(d, leg, 16.0);
  }

  return d;
}

// ============================================================================
// CAMPO 3D DA CAMISETA PRETA SIMPLES COM DOBRAS ANIME REAIS (POSE V — ZERO EMENDA!)
// ============================================================================
function evalBlackTeeSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  if (y < 622 || y > 922 || ax > 186) return 50;

  const hemFlare = smoothstep(702, 636, y) * 7.6;
  const backPad = lerp(6.6, 8.8, smoothstep(0, -18, z)) + hemFlare;
  let d = evalAnimeBodySDF(x, y, z) - backPad;

  const teeDrape = sdEllipsoid(ax, y, z, 0, 718, -1, 66, 94, 48);
  const chestBridge = sdEllipsoid(ax, y, z, 0, 786, 34, 40, 26, 25);
  const backDrape = sdEllipsoid(ax, y, z, 0, 762, -22, 68, 96, 44);
  d = smin(d, teeDrape, 11.0);
  d = smin(d, chestBridge, 11.0);
  d = smin(d, backDrape, 11.0);

  const underBustCrease = Math.exp(-Math.pow((y - 758) / 14, 2)) * smoothstep(5, 32, z) * Math.cos(ax * 0.11) * 0.9;
  const waistFold = Math.sin(ax * 0.14 + y * 0.055) * 1.35 * smoothstep(755, 676, y) * smoothstep(644, 674, y);
  d += underBustCrease + waistFold;

  d = smax(d, 636.0 - y, 2.4);

  // Recorte suave apenas no decote/pescoço (cobre frente e nuca, preservando 100% ombros e mangas!)
  const collarCut = sdEllipsoid(ax, y, z, 0, 898.0, -3.0, 34.0, 58.0, 40.0);
  const collarRim = Math.exp(-Math.pow(collarCut / 4.5, 2)) * smoothstep(832, 870, y) * 1.25;
  d -= collarRim;
  d = smax(d, -collarCut, 3.4);
  const neckZoneCap = y - (872.0 + smoothstep(30.0, 56.0, ax) * 60.0);
  d = smax(d, neckZoneCap, 3.2);

  // Manga curta acompanhando o braço na Pose V (eixo shoulderR -> elbowR)
  const alongArm = (ax - 79) * 0.758 + (y - 846) * 0.652;
  const sleeveRim = Math.exp(-Math.pow((alongArm - 57) / 5.5, 2)) * 1.2;
  d -= sleeveRim;
  d = smax(d, alongArm - 62.0, 3.0);

  return d;
}

// ============================================================================
// CAMPO 3D DA CALÇA DE MOLETOM ATÉ O TORNOZELO (VOLUME REAL DE QUADRIL & PUNHO!)
// ============================================================================
function evalSweatpantsSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  if (y < 108 || y > 664 || ax > 125) return 50;

  const wCuff = smoothstep(166, 124, y);
  const wTopTuck = smoothstep(626, 650, y);
  const pad = lerp(9.6, 4.8, wCuff) - wTopTuck * 2.8;
  let d = evalAnimeBodySDF(x, y, z) - pad;

  const backSeatDrape = sdEllipsoid(ax, y, z, 0, 578, -32, 65, 56, 41);
  d = smin(d, backSeatDrape, 13.0);

  const waistbandRidge = Math.exp(-Math.pow((y - 631) / 7.5, 2)) * 1.5;
  const puffCuff = Math.exp(-Math.pow((y - 164) / 28, 2)) * 4.5;
  const ankleBunch = Math.sin(y * 0.28) * 1.3 * Math.exp(-Math.pow((y - 182) / 24, 2));
  const kneeDrape = Math.sin((y - 336) * 0.20) * 1.6 * Math.exp(-Math.pow((y - 336) / 38, 2));
  d -= waistbandRidge + puffCuff + ankleBunch - kneeDrape;

  d = smax(d, y - 648.0, 3.0);
  d = smax(d, 120.0 - y, 2.8);

  return d;
}

// ============================================================================
// SOLA ERGONÔMICA CONTORNADA + TIRA EM Y MOLDADA POR PROJEÇÃO NA SUPERFÍCIE DO PÉ!
// ============================================================================
const SOLE_Z = [-14, 6, 26, 40, 48] as const;
const SOLE_XIN = [23.2, 23.4, 19.4, 19.0, 20.2] as const;
const SOLE_XOUT = [50.6, 51.4, 54.6, 53.0, 49.6] as const;

function evalFlipFlopSoleSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  if (y < 40 || y > 55 || ax < 11 || ax > 64 || z < -34 || z > 68) return 50;

  const zc = clamp(z, -14, 48);
  const xIn = evalPchip(zc, SOLE_Z, SOLE_XIN);
  const xOut = evalPchip(zc, SOLE_Z, SOLE_XOUT);
  const xc = 0.5 * (xIn + xOut);
  const hw = 0.5 * (xOut - xIn);

  const frontZ = 47.4 - smoothstep(24, 51, ax) * 10.2;
  const dx = (ax - xc) / hw;
  const dzBack = Math.max(0, -14.0 - z) / 12.8;
  const dzFront = Math.max(0, z - frontZ) / 11.8;
  const d2D = (Math.hypot(dx, dzBack, dzFront) - 1.0) * Math.min(hw, 11.8);

  // Palmilha esguia anatômica com leve elevação no calcanhar e rebaixo confortável
  const cupIndent = smoothstep(-1.5, -5.0, d2D) * 0.45;
  const yTop = 49.7 + smoothstep(12, -20, z) * 1.2 - cupIndent;
  const dVert = smax(43.6 - y, y - yTop, 1.2);

  return smax(d2D, dVert, 1.55);
}

function projectPointAboveFoot(x: number, y: number, z: number, clearance: number): Vec3 {
  let px = x, py = y, pz = z;
  const eps = 0.5;
  for (let it = 0; it < 10; it++) {
    const f = evalAnimeBodySDF(px, py, pz) - clearance;
    const gx = (evalAnimeBodySDF(px + eps, py, pz) - evalAnimeBodySDF(px - eps, py, pz)) / (2 * eps);
    const gy = (evalAnimeBodySDF(px, py + eps, pz) - evalAnimeBodySDF(px, py - eps, pz)) / (2 * eps);
    const gz = (evalAnimeBodySDF(px, py, pz + eps) - evalAnimeBodySDF(px, py, pz - eps)) / (2 * eps);
    const g2 = gx * gx + gy * gy + gz * gz;
    if (g2 < 1e-6) break;
    const step = clamp(f / g2, -4.0, 4.0);
    px -= gx * step;
    py -= gy * step;
    pz -= gz * step;
  }
  return [px, py, pz];
}

function footSurfaceNormal(p: Vec3): Vec3 {
  const eps = 0.6;
  const nx = evalAnimeBodySDF(p[0] + eps, p[1], p[2]) - evalAnimeBodySDF(p[0] - eps, p[1], p[2]);
  const ny = evalAnimeBodySDF(p[0], p[1] + eps, p[2]) - evalAnimeBodySDF(p[0], p[1] - eps, p[2]);
  const nz = evalAnimeBodySDF(p[0], p[1], p[2] + eps) - evalAnimeBodySDF(p[0], p[1], p[2] - eps);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function evalCubicBezier3(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const b0 = u * u * u;
  const b1 = 3 * u * u * t;
  const b2 = 3 * u * t * t;
  const b3 = t * t * t;
  return [
    b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
    b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
    b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2],
  ];
}

function appendMoldedFlipFlopStraps(sole: SoraMeshData): SoraMeshData {
  const posList: number[] = Array.from(sole.positions);
  const normList: number[] = Array.from(sole.normals);
  const colList: number[] = Array.from(sole.colors);
  const matList: number[] = Array.from(sole.matType);
  const detList: number[] = Array.from(sole.detail);
  const idxList: number[] = Array.from(sole.indices);

  const strapCol = hex('#eef3f9');
  const postCol = hex('#dfe6ef');

  const sweepBeveledRibbon = (
    side: -1 | 1,
    pts: Vec3[],
    normals: Vec3[],
    halfWFn: (t: number) => number,
    halfTFn: (t: number) => number,
    col: RgbLin,
    detVal: number
  ) => {
    const segCount = pts.length;
    const ringSides = 12;
    const baseV = posList.length / 3;

    for (let i = 0; i < segCount; i++) {
      const t = i / Math.max(1, segCount - 1);
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(segCount - 1, i + 1)];
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      // Normal ortogonalizada à tangente da curva
      let nx = normals[i][0];
      let ny = normals[i][1];
      let nz = normals[i][2];
      const dNT = nx * tx + ny * ty + nz * tz;
      nx -= tx * dNT; ny -= ty * dNT; nz -= tz * dNT;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;

      // Binormal perpendicular no plano da tira
      const bx = ty * nz - tz * ny;
      const by = tz * nx - tx * nz;
      const bz = tx * ny - ty * nx;

      const hw = halfWFn(t);
      const ht = halfTFn(t);

      for (let j = 0; j < ringSides; j++) {
        const ang = (j / ringSides) * Math.PI * 2;
        const cu = Math.cos(ang);
        const sv = Math.sin(ang);
        // Perfil chato-arredondado realista (underside levemente plano contra o peito do pé)
        const uOff = Math.sign(cu) * Math.pow(Math.abs(cu), 0.78) * hw;
        const vOff = (sv < 0 ? sv * 0.75 : sv * 1.15) * ht;

        const wx = (p[0] + bx * uOff + nx * vOff) * side;
        const wy = p[1] + by * uOff + ny * vOff;
        const wz = p[2] + bz * uOff + nz * vOff;

        let snx = bx * (cu / Math.max(hw, 0.5)) + nx * (sv / Math.max(ht, 0.5));
        let sny = by * (cu / Math.max(hw, 0.5)) + ny * (sv / Math.max(ht, 0.5));
        let snz = bz * (cu / Math.max(hw, 0.5)) + nz * (sv / Math.max(ht, 0.5));
        const sl = Math.hypot(snx, sny, snz) || 1;
        snx = (snx / sl) * side;
        sny /= sl;
        snz /= sl;

        posList.push(wx, wy, wz);
        normList.push(snx, sny, snz);
        colList.push(col[0], col[1], col[2]);
        matList.push(3);
        detList.push(detVal);
      }
    }

    for (let i = 0; i < segCount - 1; i++) {
      for (let j = 0; j < ringSides; j++) {
        const jn = (j + 1) % ringSides;
        const a = baseV + i * ringSides + j;
        const b = baseV + i * ringSides + jn;
        const c = baseV + (i + 1) * ringSides + jn;
        const d = baseV + (i + 1) * ringSides + j;
        if (side === 1) {
          idxList.push(a, c, b, a, d, c);
        } else {
          idxList.push(a, b, c, a, c, d);
        }
      }
    }
  };

  // Constrói as duas alças projetadas exatamente fora da pele e encaixadas DENTRO da sola!
  const buildProjectedStrap = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, samples: number) => {
    const rawPts: Vec3[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const g = evalCubicBezier3(p0, p1, p2, p3, t);
      const wrapW = smoothstep(0.0, 0.24, t) * smoothstep(1.0, 0.72, t);
      if (wrapW > 0.01) {
        const proj = projectPointAboveFoot(g[0], g[1], g[2], 1.40);
        rawPts.push([
          lerp(g[0], proj[0], wrapW),
          lerp(g[1], proj[1], wrapW),
          lerp(g[2], proj[2], wrapW),
        ]);
      } else {
        rawPts.push(g);
      }
    }
    // Suavização forte mantendo afastamento seguro acima da pele (zero ondulação!)
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < samples; i++) {
        const t = i / samples;
        const sm: Vec3 = [
          0.25 * rawPts[i - 1][0] + 0.5 * rawPts[i][0] + 0.25 * rawPts[i + 1][0],
          0.25 * rawPts[i - 1][1] + 0.5 * rawPts[i][1] + 0.25 * rawPts[i + 1][1],
          0.25 * rawPts[i - 1][2] + 0.5 * rawPts[i][2] + 0.25 * rawPts[i + 1][2],
        ];
        if (t > 0.08 && t < 0.80) {
          const sdfNow = evalAnimeBodySDF(sm[0], sm[1], sm[2]);
          if (sdfNow < 1.25) {
            rawPts[i] = projectPointAboveFoot(sm[0], sm[1], sm[2], 1.35);
          } else {
            rawPts[i] = sm;
          }
        } else {
          rawPts[i] = sm;
        }
      }
    }
    const norms: Vec3[] = rawPts.map((pt, idx) => {
      const t = idx / samples;
      if (t < 0.12) return [0, 0.85, 0.52];
      if (t > 0.84) return [p3[0] < 35 ? -0.92 : 0.92, 0.38, 0];
      return footSurfaceNormal(pt);
    });
    return { pts: rawPts, norms };
  };

  const forkPt: Vec3 = [29.55, 59.5, 38.2];
  const medCurve = buildProjectedStrap(
    forkPt,
    [27.0, 68.8, 28.5],
    [23.2, 66.2, 16.0],
    [24.2, 46.8, 4.0],
    28
  );
  const latCurve = buildProjectedStrap(
    forkPt,
    [36.5, 68.2, 28.0],
    [46.5, 62.8, 15.5],
    [48.8, 46.8, 2.0],
    28
  );

  // Haste do dedo limpa entre o dedão (x=28.5) e o 2º dedo (x=30.5)
  const postPts: Vec3[] = [];
  const postNorms: Vec3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    postPts.push([29.55, lerp(46.8, 59.8, t), lerp(39.8, 38.2, t)]);
    postNorms.push([0, 0.18, 0.98]);
  }

  for (const side of [-1, 1] as const) {
    sweepBeveledRibbon(
      side,
      medCurve.pts,
      medCurve.norms,
      (t) => lerp(1.85, 2.45, Math.sin(t * Math.PI * 0.85)),
      (t) => lerp(0.90, 1.00, Math.sin(t * Math.PI)),
      strapCol,
      0.04
    );
    sweepBeveledRibbon(
      side,
      latCurve.pts,
      latCurve.norms,
      (t) => lerp(1.85, 2.45, Math.sin(t * Math.PI * 0.85)),
      (t) => lerp(0.90, 1.00, Math.sin(t * Math.PI)),
      strapCol,
      0.04
    );
    sweepBeveledRibbon(
      side,
      postPts,
      postNorms,
      (t) => lerp(1.30, 1.72, Math.pow(t, 1.4)),
      (t) => lerp(1.20, 1.45, t),
      postCol,
      0.06
    );
  }

  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  return {
    id: sole.id,
    positions,
    restPositions: new Float32Array(positions),
    normals,
    restNormals: new Float32Array(normals),
    colors: new Float32Array(colList),
    matType: new Float32Array(matList),
    detail: new Float32Array(detList),
    indices: new Uint32Array(idxList),
    vertexCount: positions.length / 3,
    triangleCount: idxList.length / 3,
  };
}

// ============================================================================
// CAMPO 3D DO CABELO CURTO ANIME COM VOLUME PROPORCIONAL À CABEÇA (~164mm)
// ============================================================================
function evalShortBobHairSDF(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  if (y < 855 || y > 1094 || ax > 96 || z < -98 || z > 96) return 50;

  // Calota cheia em camadas abraçando a cabeça de 164mm com balanço anime natural
  const crownOuter = sdEllipsoid(ax, y, z, 0, 1004, -5, 74.0, 73.0, 75.5);
  const bobBack = sdEllipsoid(ax, y, z, 0, 950, -22, 71.5, 58.0, 56.0);
  let bob = smin(crownOuter, bobBack, 14.0);

  const headCut = sdEllipsoid(ax, y, z, 0, 1000, -3, 64.5, 65.5, 66.0);
  const faceOpening = sdEllipsoid(ax, y, z, 0, 932, 54, 52.0, 57.0, 46.0);
  bob = smax(bob, -headCut, 3.0);
  bob = smax(bob, -faceOpening, 7.0);

  const bobHemY = 914 + smoothstep(-28, 34, z) * 14.0;
  bob = smax(bob, bobHemY - y, 5.0);

  const backLock1 = sdTaperedLimb(ax, y, z, 22, 944, -68, 26, 902, -60, 11.0, 2.6, 0.58);
  const backLock2 = sdTaperedLimb(ax, y, z, 48, 946, -50, 50, 904, -38, 10.5, 2.6, 0.60);
  bob = smin(bob, smin(backLock1, backLock2, 5.5), 7.0);

  // Mechas laterais emoldurando bochechas e queixo (curvadas para frente estilo Índigo!)
  const sideUpper = sdTaperedLimb(ax, y, z, 63, 1015, 20, 57, 948, 38, 12.5, 7.6, 0.58);
  const sideTip = sdTaperedLimb(ax, y, z, 57, 948, 38, 42.0, 912, 43, 7.6, 2.6, 0.56);
  const sideBack = sdTaperedLimb(ax, y, z, 66, 994, 4, 59, 912, 20, 11.5, 3.2, 0.62);
  let hair = smin(bob, smin(smin(sideUpper, sideTip, 6.0), sideBack, 6.0), 8.5);

  // Franja leve na testa revelando sobrancelhas e cílios superiores sem corte reto duro
  const bangCenter = sdTaperedLimb(x, y, z, -1, 1032, 56, 2, 985, 68.0, 17.5, 2.3, 0.36);
  const bangMidL = sdTaperedLimb(x, y, z, -24, 1030, 53, -18, 988, 65.0, 17.5, 2.4, 0.38);
  const bangMidR = sdTaperedLimb(x, y, z, 24, 1030, 53, 20, 989, 64.5, 17.5, 2.4, 0.38);
  const bangSideL = sdTaperedLimb(x, y, z, -44, 1022, 40, -50, 965, 54.0, 16.5, 2.8, 0.44);
  const bangSideR = sdTaperedLimb(x, y, z, 44, 1022, 40, 50, 965, 54.0, 16.5, 2.8, 0.44);

  let bangs = smin(
    bangCenter,
    smin(smin(bangMidL, bangMidR, 9.0), smin(bangSideL, bangSideR, 9.0), 9.0),
    9.0
  );
  const slitL = sdTaperedLimb(x, y, z, -11, 978, 65, -12, 999, 64, 5.2, 1.0, 1.0);
  const slitR = sdTaperedLimb(x, y, z, 12, 978, 65, 13, 1000, 64, 5.2, 1.0, 1.0);
  bangs = smax(bangs, -slitL, 1.5);
  bangs = smax(bangs, -slitR, 1.5);

  hair = smin(hair, bangs, 11.0);

  return hair;
}

// ============================================================================
// EXTRATOR SEAMLESS + DECIMAÇÃO ADAPTATIVA POR CURVATURA (QEM GARLAND-HECKBERT!)
// ============================================================================
function buildAdaptiveAxis(
  minVal: number,
  maxVal: number,
  baseStep: number,
  densityFn: (v: number) => number
): Float32Array {
  const arr: number[] = [minVal];
  let cur = minVal;
  while (cur < maxVal) {
    const step = baseStep / Math.max(0.5, densityFn(cur));
    cur += step;
    arr.push(cur);
  }
  return new Float32Array(arr);
}

function findAxisIndex(axis: Float32Array, val: number): number {
  let lo = 0;
  let hi = axis.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (axis[mid + 1] < val) lo = mid + 1;
    else hi = mid;
  }
  return clamp(lo, 0, axis.length - 2);
}

interface ExtractSpec {
  id: string;
  sdf: (x: number, y: number, z: number) => number;
  gx: Float32Array;
  gy: Float32Array;
  gz: Float32Array;
  seeds: Vec3[];
  smoothPasses: number;
  targetTriangles: number;
  importanceFn: (x: number, y: number, z: number) => number;
  evalStyle: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number
  ) => { col: RgbLin; mat: number; detail: number };
}

/** Min-Heap rápido para colapso de arestas QEM por menor erro de curvatura */
class EdgeMinHeap {
  costs: number[] = [];
  u: number[] = [];
  v: number[] = [];
  verU: number[] = [];
  verV: number[] = [];

  push(cost: number, a: number, b: number, va: number, vb: number): void {
    let i = this.costs.length;
    this.costs.push(cost);
    this.u.push(a);
    this.v.push(b);
    this.verU.push(va);
    this.verV.push(vb);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.costs[p] <= this.costs[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): [number, number, number, number, number] | null {
    const n = this.costs.length;
    if (n === 0) return null;
    const res: [number, number, number, number, number] = [
      this.costs[0],
      this.u[0],
      this.v[0],
      this.verU[0],
      this.verV[0],
    ];
    const last = n - 1;
    if (last > 0) {
      this.costs[0] = this.costs[last];
      this.u[0] = this.u[last];
      this.v[0] = this.v[last];
      this.verU[0] = this.verU[last];
      this.verV[0] = this.verV[last];
    }
    this.costs.pop();
    this.u.pop();
    this.v.pop();
    this.verU.pop();
    this.verV.pop();

    const len = this.costs.length;
    let i = 0;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let sm = i;
      if (l < len && this.costs[l] < this.costs[sm]) sm = l;
      if (r < len && this.costs[r] < this.costs[sm]) sm = r;
      if (sm === i) break;
      this.swap(i, sm);
      i = sm;
    }
    return res;
  }

  private swap(i: number, j: number): void {
    let t = this.costs[i]; this.costs[i] = this.costs[j]; this.costs[j] = t;
    t = this.u[i]; this.u[i] = this.u[j]; this.u[j] = t;
    t = this.v[i]; this.v[i] = this.v[j]; this.v[j] = t;
    t = this.verU[i]; this.verU[i] = this.verU[j]; this.verU[j] = t;
    t = this.verV[i]; this.verV[i] = this.verV[j]; this.verV[j] = t;
  }
}

/**
 * Redução Adaptativa por Curvatura (Garland & Heckbert QEM) preservando estritamente
 * topologia 2-manifold sem furos: elimina grade uniforme e mantém polígonos limpos e eficientes!
 */
function decimateCurvatureAdaptiveQEM(
  posIn: Float32Array,
  idxIn: Uint32Array,
  targetTriangles: number,
  sdf: (x: number, y: number, z: number) => number,
  importanceFn: (x: number, y: number, z: number) => number
): { positions: Float32Array; indices: Uint32Array } {
  const vCount = posIn.length / 3;
  const tCount = idxIn.length / 3;
  if (tCount <= targetTriangles) {
    return { positions: posIn, indices: idxIn };
  }

  const px = new Float64Array(vCount);
  const py = new Float64Array(vCount);
  const pz = new Float64Array(vCount);
  for (let i = 0; i < vCount; i++) {
    px[i] = posIn[i * 3];
    py[i] = posIn[i * 3 + 1];
    pz[i] = posIn[i * 3 + 2];
  }

  // Triângulos mutáveis + flags de ativo
  const triA = new Int32Array(tCount);
  const triB = new Int32Array(tCount);
  const triC = new Int32Array(tCount);
  const triAlive = new Uint8Array(tCount);
  const vAlive = new Uint8Array(vCount);
  const vVersion = new Int32Array(vCount);
  const vTris: number[][] = Array.from({ length: vCount }, () => []);

  vAlive.fill(1);
  triAlive.fill(1);

  // Quadrics simétricas 4x4 (10 floats por vértice):
  // [q00, q01, q02, q03, q11, q12, q13, q22, q23, q33]
  const Q = new Float64Array(vCount * 10);

  for (let t = 0; t < tCount; t++) {
    const a = idxIn[t * 3];
    const b = idxIn[t * 3 + 1];
    const c = idxIn[t * 3 + 2];
    triA[t] = a;
    triB[t] = b;
    triC[t] = c;
    vTris[a].push(t);
    vTris[b].push(t);
    vTris[c].push(t);

    const e1x = px[b] - px[a], e1y = py[b] - py[a], e1z = pz[b] - pz[a];
    const e2x = px[c] - px[a], e2y = py[c] - py[a], e2z = pz[c] - pz[a];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) continue;
    nx /= len;
    ny /= len;
    nz /= len;
    const d = -(nx * px[a] + ny * py[a] + nz * pz[a]);

    const addQ = (vi: number) => {
      const o = vi * 10;
      Q[o] += nx * nx;
      Q[o + 1] += nx * ny;
      Q[o + 2] += nx * nz;
      Q[o + 3] += nx * d;
      Q[o + 4] += ny * ny;
      Q[o + 5] += ny * nz;
      Q[o + 6] += ny * d;
      Q[o + 7] += nz * nz;
      Q[o + 8] += nz * d;
      Q[o + 9] += d * d;
    };
    addQ(a);
    addQ(b);
    addQ(c);
  }

  const evalQuadric = (oA: number, oB: number, x: number, y: number, z: number): number => {
    const q00 = Q[oA] + Q[oB];
    const q01 = Q[oA + 1] + Q[oB + 1];
    const q02 = Q[oA + 2] + Q[oB + 2];
    const q03 = Q[oA + 3] + Q[oB + 3];
    const q11 = Q[oA + 4] + Q[oB + 4];
    const q12 = Q[oA + 5] + Q[oB + 5];
    const q13 = Q[oA + 6] + Q[oB + 6];
    const q22 = Q[oA + 7] + Q[oB + 7];
    const q23 = Q[oA + 8] + Q[oB + 8];
    const q33 = Q[oA + 9] + Q[oB + 9];
    const err =
      q00 * x * x +
      2 * q01 * x * y +
      2 * q02 * x * z +
      2 * q03 * x +
      q11 * y * y +
      2 * q12 * y * z +
      2 * q13 * y +
      q22 * z * z +
      2 * q23 * z +
      q33;
    return err < 0 ? 0 : err;
  };

  const heap = new EdgeMinHeap();

  const pushEdge = (u: number, v: number) => {
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    const mx = 0.5 * (px[a] + px[b]);
    const my = 0.5 * (py[a] + py[b]);
    const mz = 0.5 * (pz[a] + pz[b]);
    const edgeLen2 =
      (px[a] - px[b]) * (px[a] - px[b]) +
      (py[a] - py[b]) * (py[a] - py[b]) +
      (pz[a] - pz[b]) * (pz[a] - pz[b]);
    const qErr = evalQuadric(a * 10, b * 10, mx, my, mz);
    const imp = importanceFn(mx, my, mz);
    // Combina erro de curvatura QEM + penalidade leve de comprimento para triângulos bem proporcionados!
    const cost = (qErr + edgeLen2 * 0.0028) * imp;
    heap.push(cost, a, b, vVersion[a], vVersion[b]);
  };

  // Semeia todas as arestas únicas na fila de prioridade
  const edgeSeen = new Set<number>();
  for (let t = 0; t < tCount; t++) {
    const vs = [triA[t], triB[t], triC[t]];
    for (let k = 0; k < 3; k++) {
      const a = vs[k];
      const b = vs[(k + 1) % 3];
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = lo * vCount + hi;
      if (!edgeSeen.has(key)) {
        edgeSeen.add(key);
        pushEdge(lo, hi);
      }
    }
  }
  edgeSeen.clear();

  let aliveTris = tCount;
  const nbU = new Set<number>();
  const nbV = new Set<number>();

  while (aliveTris > targetTriangles) {
    const item = heap.pop();
    if (!item) break;
    const [, u, v, verU, verV] = item;
    if (!vAlive[u] || !vAlive[v]) continue;
    if (vVersion[u] !== verU || vVersion[v] !== verV) continue;

    // Coleta vizinhos ativos de u e v para checar Condição de Link (2-manifold estrito!)
    nbU.clear();
    nbV.clear();
    let sharedTris = 0;
    const uList = vTris[u];
    for (let i = 0; i < uList.length; i++) {
      const t = uList[i];
      if (!triAlive[t]) continue;
      const a = triA[t], b = triB[t], c = triC[t];
      if (a !== u) nbU.add(a);
      if (b !== u) nbU.add(b);
      if (c !== u) nbU.add(c);
      if (a === v || b === v || c === v) sharedTris++;
    }
    if (sharedTris !== 2) continue; // apenas arestas interiores limpas

    const vList = vTris[v];
    for (let i = 0; i < vList.length; i++) {
      const t = vList[i];
      if (!triAlive[t]) continue;
      const a = triA[t], b = triB[t], c = triC[t];
      if (a !== v) nbV.add(a);
      if (b !== v) nbV.add(b);
      if (c !== v) nbV.add(c);
    }

    let commonNb = 0;
    for (const w of nbU) {
      if (nbV.has(w)) commonNb++;
    }
    if (commonNb !== 2) continue; // Condição de Link protege 100% contra dobras/não-manifold!

    const edgeLen2Now =
      (px[u] - px[v]) * (px[u] - px[v]) +
      (py[u] - py[v]) * (py[u] - py[v]) +
      (pz[u] - pz[v]) * (pz[u] - pz[v]);
    if (edgeLen2Now > 440) continue; // impede triângulos esticados demais em membros curvos!

    const nxPos = 0.5 * (px[u] + px[v]);
    const nyPos = 0.5 * (py[u] + py[v]);
    const nzPos = 0.5 * (pz[u] + pz[v]);

    // Garante que nenhum triângulo vizinho inverta ou dobre a normal após o colapso
    let flips = false;
    const checkList = (list: number[], moveVert: number) => {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!triAlive[t]) continue;
        const a = triA[t], b = triB[t], c = triC[t];
        if ((a === u || b === u || c === u) && (a === v || b === v || c === v)) continue;
        const ax = px[a], ay = py[a], az = pz[a];
        const bx = px[b], by = py[b], bz = pz[b];
        const cx = px[c], cy = py[c], cz = pz[c];
        const o1x = bx - ax, o1y = by - ay, o1z = bz - az;
        const o2x = cx - ax, o2y = cy - ay, o2z = cz - az;
        const onx = o1y * o2z - o1z * o2y;
        const ony = o1z * o2x - o1x * o2z;
        const onz = o1x * o2y - o1y * o2x;

        const nax = a === moveVert ? nxPos : ax, nay = a === moveVert ? nyPos : ay, naz = a === moveVert ? nzPos : az;
        const nbx = b === moveVert ? nxPos : bx, nby = b === moveVert ? nyPos : by, nbz = b === moveVert ? nzPos : bz;
        const ncx = c === moveVert ? nxPos : cx, ncy = c === moveVert ? nyPos : cy, ncz = c === moveVert ? nzPos : cz;
        const n1x = nbx - nax, n1y = nby - nay, n1z = nbz - naz;
        const n2x = ncx - nax, n2y = ncy - nay, n2z = ncz - naz;
        const nnx = n1y * n2z - n1z * n2y;
        const nny = n1z * n2x - n1x * n2z;
        const nnz = n1x * n2y - n1y * n2x;

        const oLen = Math.hypot(onx, ony, onz);
        const nLen = Math.hypot(nnx, nny, nnz);
        if (nLen < 1e-8 || (oLen > 1e-8 && (onx * nnx + ony * nny + onz * nnz) / (oLen * nLen) < 0.55)) {
          flips = true;
          return;
        }
      }
    };
    checkList(uList, u);
    if (!flips) checkList(vList, v);
    if (flips) continue;

    // Executa colapso v -> u!
    px[u] = nxPos;
    py[u] = nyPos;
    pz[u] = nzPos;
    for (let k = 0; k < 10; k++) Q[u * 10 + k] += Q[v * 10 + k];

    vAlive[v] = 0;
    vVersion[u]++;

    // Atualiza triângulos incidentes a v
    const mergedTris: number[] = [];
    for (let i = 0; i < uList.length; i++) {
      const t = uList[i];
      if (!triAlive[t]) continue;
      if (triA[t] === v || triB[t] === v || triC[t] === v) {
        triAlive[t] = 0;
        aliveTris--;
      } else {
        mergedTris.push(t);
      }
    }
    for (let i = 0; i < vList.length; i++) {
      const t = vList[i];
      if (!triAlive[t]) continue;
      if (triA[t] === v) triA[t] = u;
      if (triB[t] === v) triB[t] = u;
      if (triC[t] === v) triC[t] = u;
      mergedTris.push(t);
    }
    vTris[u] = mergedTris;
    vTris[v] = [];

    // Re-enfileira arestas vizinhas atualizadas de u
    nbU.clear();
    for (let i = 0; i < mergedTris.length; i++) {
      const t = mergedTris[i];
      const a = triA[t], b = triB[t], c = triC[t];
      if (a !== u && vAlive[a]) nbU.add(a);
      if (b !== u && vAlive[b]) nbU.add(b);
      if (c !== u && vAlive[c]) nbU.add(c);
    }
    for (const w of nbU) {
      pushEdge(u, w);
    }
  }

  // Compacta vértices e triângulos vivos
  const remap = new Int32Array(vCount);
  remap.fill(-1);
  let newVCount = 0;
  for (let i = 0; i < vCount; i++) {
    if (vAlive[i]) remap[i] = newVCount++;
  }

  const outPos = new Float32Array(newVCount * 3);
  for (let i = 0; i < vCount; i++) {
    const ni = remap[i];
    if (ni >= 0) {
      outPos[ni * 3] = px[i];
      outPos[ni * 3 + 1] = py[i];
      outPos[ni * 3 + 2] = pz[i];
    }
  }

  let newTCount = 0;
  for (let t = 0; t < tCount; t++) {
    if (triAlive[t]) newTCount++;
  }
  const outIdx = new Uint32Array(newTCount * 3);
  let ptr = 0;
  for (let t = 0; t < tCount; t++) {
    if (!triAlive[t]) continue;
    outIdx[ptr++] = remap[triA[t]];
    outIdx[ptr++] = remap[triB[t]];
    outIdx[ptr++] = remap[triC[t]];
  }

  // Suavização tangencial leve (1 passo) + projeção exata de Newton na superfície f(x,y,z)=0
  const adj: number[][] = Array.from({ length: newVCount }, () => []);
  for (let t = 0; t < newTCount; t++) {
    const a = outIdx[t * 3], b = outIdx[t * 3 + 1], c = outIdx[t * 3 + 2];
    adj[a].push(b, c);
    adj[b].push(a, c);
    adj[c].push(a, b);
  }
  const tmpP = new Float32Array(outPos.length);
  for (let v = 0; v < newVCount; v++) {
    const nb = adj[v];
    if (nb.length === 0) {
      tmpP[v * 3] = outPos[v * 3];
      tmpP[v * 3 + 1] = outPos[v * 3 + 1];
      tmpP[v * 3 + 2] = outPos[v * 3 + 2];
      continue;
    }
    let sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < nb.length; k++) {
      const ni = nb[k] * 3;
      sx += outPos[ni];
      sy += outPos[ni + 1];
      sz += outPos[ni + 2];
    }
    const inv = 1 / nb.length;
    const vx = outPos[v * 3], vy = outPos[v * 3 + 1], vz = outPos[v * 3 + 2];
    // Passo tangencial suave (12% para manter valência limpa sem nunca inverter triângulos!)
    let nx = vx + (sx * inv - vx) * 0.12;
    let ny = vy + (sy * inv - vy) * 0.12;
    let nz = vz + (sz * inv - vz) * 0.12;

    const eps = 0.85;
    for (let it = 0; it < 2; it++) {
      const f = sdf(nx, ny, nz);
      const gx = (sdf(nx + eps, ny, nz) - sdf(nx - eps, ny, nz)) / (2 * eps);
      const gy = (sdf(nx, ny + eps, nz) - sdf(nx, ny - eps, nz)) / (2 * eps);
      const gz = (sdf(nx, ny, nz + eps) - sdf(nx, ny, nz - eps)) / (2 * eps);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 1e-6) {
        const st = clamp(f / g2, -2.5, 2.5);
        nx -= gx * st;
        ny -= gy * st;
        nz -= gz * st;
      }
    }
    tmpP[v * 3] = nx;
    tmpP[v * 3 + 1] = ny;
    tmpP[v * 3 + 2] = nz;
  }
  outPos.set(tmpP);

  return { positions: outPos, indices: outIdx };
}

function extractSeamlessSDFMesh(spec: ExtractSpec): SoraMeshData {
  const { sdf, gx, gy, gz } = spec;
  const nxLen = gx.length;
  const nyLen = gy.length;
  const nzLen = gz.length;
  const strideZ = nxLen * nyLen;

  const cornerKey = (ix: number, iy: number, iz: number) => ix + iy * nxLen + iz * strideZ;
  const cornerCache = new Map<number, number>();

  const evalCorner = (ix: number, iy: number, iz: number): number => {
    const k = cornerKey(ix, iy, iz);
    const cached = cornerCache.get(k);
    if (cached !== undefined) return cached;
    const val = sdf(gx[ix], gy[iy], gz[iz]);
    cornerCache.set(k, val);
    return val;
  };

  const cellVisited = new Set<number>();
  const cellVertIndex = new Map<number, number>();
  const queue: number[] = [];
  const cellKey = (ix: number, iy: number, iz: number) => ix + iy * nxLen + iz * strideZ;

  const trySeedCell = (ix: number, iy: number, iz: number): boolean => {
    if (ix < 1 || iy < 1 || iz < 1 || ix >= nxLen - 2 || iy >= nyLen - 2 || iz >= nzLen - 2) return false;
    const ck = cellKey(ix, iy, iz);
    if (cellVisited.has(ck)) return true;
    let hasNeg = false;
    let hasPos = false;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const v = evalCorner(ix + dx, iy + dy, iz + dz);
          if (v <= 0) hasNeg = true;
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
    const ix0 = findAxisIndex(gx, sx);
    const iy0 = findAxisIndex(gy, sy);
    const iz0 = findAxisIndex(gz, sz);
    if (trySeedCell(ix0, iy0, iz0)) continue;

    let cx = sx, cy = sy, cz = sz;
    for (let step = 0; step < 18; step++) {
      const f = sdf(cx, cy, cz);
      const eps = 1.4;
      const dfx = (sdf(cx + eps, cy, cz) - sdf(cx - eps, cy, cz)) / (2 * eps);
      const dfy = (sdf(cx, cy + eps, cz) - sdf(cx, cy - eps, cz)) / (2 * eps);
      const dfz = (sdf(cx, cy, cz + eps) - sdf(cx, cy, cz - eps)) / (2 * eps);
      const gLen = Math.hypot(dfx, dfy, dfz);
      if (gLen < 1e-5) break;
      const move = clamp(f, -12, 12);
      cx -= (dfx / gLen) * move;
      cy -= (dfy / gLen) * move;
      cz -= (dfz / gLen) * move;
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
    const ix = queue[qHead++];
    const iy = queue[qHead++];
    const iz = queue[qHead++];

    let ci = 0;
    for (let dz = 0; dz <= 1; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          cPosX[ci] = gx[ix + dx];
          cPosY[ci] = gy[iy + dy];
          cPosZ[ci] = gz[iz + dz];
          cVal[ci] = evalCorner(ix + dx, iy + dy, iz + dz);
          ci++;
        }
      }
    }

    let sumX = 0, sumY = 0, sumZ = 0, hits = 0;
    for (let e = 0; e < 12; e++) {
      const [a, b] = edgeCorners[e];
      const va = cVal[a];
      const vb = cVal[b];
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
    cellVertIndex.set(cellKey(ix, iy, iz), vIdx);
    activeCells.push(ix, iy, iz);

    trySeedCell(ix + 1, iy, iz);
    trySeedCell(ix - 1, iy, iz);
    trySeedCell(ix, iy + 1, iz);
    trySeedCell(ix, iy - 1, iz);
    trySeedCell(ix, iy, iz + 1);
    trySeedCell(ix, iy, iz - 1);
  }

  const rawVCount = rawVerts.length / 3;
  const rawPos = new Float32Array(rawVerts);
  const quadList: number[] = [];

  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (flip) quadList.push(a, d, c, b);
    else quadList.push(a, b, c, d);
  };

  for (let i = 0; i < activeCells.length; i += 3) {
    const ix = activeCells[i];
    const iy = activeCells[i + 1];
    const iz = activeCells[i + 2];
    const v000 = cellVertIndex.get(cellKey(ix, iy, iz));
    if (v000 === undefined) continue;

    const s0 = evalCorner(ix, iy, iz) <= 0;

    const sx = evalCorner(ix + 1, iy, iz) <= 0;
    if (s0 !== sx) {
      const v1 = cellVertIndex.get(cellKey(ix, iy - 1, iz));
      const v2 = cellVertIndex.get(cellKey(ix, iy - 1, iz - 1));
      const v3 = cellVertIndex.get(cellKey(ix, iy, iz - 1));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }

    const sy = evalCorner(ix, iy + 1, iz) <= 0;
    if (s0 !== sy) {
      const v1 = cellVertIndex.get(cellKey(ix, iy, iz - 1));
      const v2 = cellVertIndex.get(cellKey(ix - 1, iy, iz - 1));
      const v3 = cellVertIndex.get(cellKey(ix - 1, iy, iz));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }

    const sz = evalCorner(ix, iy, iz + 1) <= 0;
    if (s0 !== sz) {
      const v1 = cellVertIndex.get(cellKey(ix - 1, iy, iz));
      const v2 = cellVertIndex.get(cellKey(ix - 1, iy - 1, iz));
      const v3 = cellVertIndex.get(cellKey(ix, iy - 1, iz));
      if (v1 !== undefined && v2 !== undefined && v3 !== undefined) pushQuad(v000, v1, v2, v3, !s0);
    }
  }

  // Suavização Taubin pré-decimação + projeção exata
  const adj: number[][] = Array.from({ length: rawVCount }, () => []);
  for (let q = 0; q < quadList.length; q += 4) {
    const a = quadList[q], b = quadList[q + 1], c = quadList[q + 2], d = quadList[q + 3];
    adj[a].push(b, d);
    adj[b].push(a, c);
    adj[c].push(b, d);
    adj[d].push(c, a);
  }
  const tmpPos = new Float32Array(rawPos.length);
  const taubinStep = (factor: number) => {
    for (let v = 0; v < rawVCount; v++) {
      const nb = adj[v];
      if (nb.length === 0) {
        tmpPos[v * 3] = rawPos[v * 3];
        tmpPos[v * 3 + 1] = rawPos[v * 3 + 1];
        tmpPos[v * 3 + 2] = rawPos[v * 3 + 2];
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < nb.length; k++) {
        const ni = nb[k] * 3;
        sx += rawPos[ni];
        sy += rawPos[ni + 1];
        sz += rawPos[ni + 2];
      }
      const inv = 1 / nb.length;
      const vx = rawPos[v * 3], vy = rawPos[v * 3 + 1], vz = rawPos[v * 3 + 2];
      tmpPos[v * 3] = vx + (sx * inv - vx) * factor;
      tmpPos[v * 3 + 1] = vy + (sy * inv - vy) * factor;
      tmpPos[v * 3 + 2] = vz + (sz * inv - vz) * factor;
    }
    rawPos.set(tmpPos);
  };
  for (let p = 0; p < spec.smoothPasses; p++) {
    taubinStep(0.42);
    taubinStep(-0.44);
  }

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
        x -= gxN * st;
        y -= gyN * st;
        z -= gzN * st;
      }
    }
    rawPos[v * 3] = x;
    rawPos[v * 3 + 1] = y;
    rawPos[v * 3 + 2] = z;
    const nx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const ny = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const nz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    rawNorms[v * 3] = nx / nLen;
    rawNorms[v * 3 + 1] = ny / nLen;
    rawNorms[v * 3 + 2] = nz / nLen;
  }

  const rawTriCount = (quadList.length / 4) * 2;
  const rawIdx = new Uint32Array(rawTriCount * 3);
  let ptr = 0;
  for (let q = 0; q < quadList.length; q += 4) {
    const a = quadList[q], b = quadList[q + 1], c = quadList[q + 2], d = quadList[q + 3];
    const dAC = Math.hypot(
      rawPos[a * 3] - rawPos[c * 3],
      rawPos[a * 3 + 1] - rawPos[c * 3 + 1],
      rawPos[a * 3 + 2] - rawPos[c * 3 + 2]
    );
    const dBD = Math.hypot(
      rawPos[b * 3] - rawPos[d * 3],
      rawPos[b * 3 + 1] - rawPos[d * 3 + 1],
      rawPos[b * 3 + 2] - rawPos[d * 3 + 2]
    );
    const ax = rawPos[a * 3], ay = rawPos[a * 3 + 1], az = rawPos[a * 3 + 2];
    const bx = rawPos[b * 3], by = rawPos[b * 3 + 1], bz = rawPos[b * 3 + 2];
    const cx = rawPos[c * 3], cy = rawPos[c * 3 + 1], cz = rawPos[c * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
    const flip = fnx * rawNorms[a * 3] + fny * rawNorms[a * 3 + 1] + fnz * rawNorms[a * 3 + 2] < 0;

    if (dAC <= dBD) {
      if (flip) {
        rawIdx[ptr++] = a; rawIdx[ptr++] = c; rawIdx[ptr++] = b;
        rawIdx[ptr++] = a; rawIdx[ptr++] = d; rawIdx[ptr++] = c;
      } else {
        rawIdx[ptr++] = a; rawIdx[ptr++] = b; rawIdx[ptr++] = c;
        rawIdx[ptr++] = a; rawIdx[ptr++] = c; rawIdx[ptr++] = d;
      }
    } else {
      if (flip) {
        rawIdx[ptr++] = a; rawIdx[ptr++] = d; rawIdx[ptr++] = b;
        rawIdx[ptr++] = b; rawIdx[ptr++] = d; rawIdx[ptr++] = c;
      } else {
        rawIdx[ptr++] = a; rawIdx[ptr++] = b; rawIdx[ptr++] = d;
        rawIdx[ptr++] = b; rawIdx[ptr++] = c; rawIdx[ptr++] = d;
      }
    }
  }

  // REDUÇÃO ADAPTATIVA POR CURVATURA (QEM): elimina a grade densa de voxels e gera polígonos eficientes!
  const dec = decimateCurvatureAdaptiveQEM(rawPos, rawIdx, spec.targetTriangles, sdf, spec.importanceFn);
  const positions = dec.positions;
  const indices = dec.indices;
  const vCount = positions.length / 3;
  const triCount = indices.length / 3;

  // Normais analíticas suaves exatas + pintura de vértice no estilo Índigo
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
    normals[v * 3] = ux;
    normals[v * 3 + 1] = uy;
    normals[v * 3 + 2] = uz;

    const st = spec.evalStyle(x, y, z, ux, uy, uz);
    colors[v * 3] = st.col[0];
    colors[v * 3 + 1] = st.col[1];
    colors[v * 3 + 2] = st.col[2];
    matType[v] = st.mat;
    detail[v] = st.detail;
  }

  // Garante 100% de orientação CCW consistente em cada triângulo final (ZERO micro-buraco de backface!)
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3];
    const b = indices[t * 3 + 1];
    const c = indices[t * 3 + 2];
    const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
    const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
    const cx = positions[c * 3], cy = positions[c * 3 + 1], cz = positions[c * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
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
// GLOBOS OCULARES 3D INDEPENDENTES (POR SUBDIVISÃO DE OCTAEDRO — ZERO PRIMITIVAS!)
// ============================================================================
function buildSubdividedEyeball(side: -1 | 1): SoraEyeballData {
  const center = side === -1 ? SORA_LANDMARKS.eyeL : SORA_LANDMARKS.eyeR;
  const rx = SORA_LANDMARKS.eyeRadius;
  const ry = 11.0;
  const rz = 10.8;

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
    const gnx = nx / rx;
    const gny = ny / ry;
    const gnz = nz / rz;
    const gl = Math.hypot(gnx, gny, gnz) || 1;
    normals[i * 3] = gnx / gl;
    normals[i * 3 + 1] = gny / gl;
    normals[i * 3 + 2] = gnz / gl;
    uvs[i * 2] = nx * 0.5 + 0.5;
    uvs[i * 2 + 1] = ny * 0.5 + 0.5;
  }
  const indices = new Uint32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    indices[i * 3] = tris[i][0];
    indices[i * 3 + 1] = tris[i][1];
    indices[i * 3 + 2] = tris[i][2];
  }

  return { side, center, radius: rx, positions, normals, uvs, indices };
}

// ============================================================================
// CÍLIOS GENSHIN + VINCO PÁLPEBRA + SOBRANCELHAS + BOCA PROJETADOS NA SUPERFÍCIE EXATA!
// ============================================================================
function projectOntoFaceSurface(x: number, y: number, zStart: number, offsetOut: number): number {
  let z = zStart;
  for (let i = 0; i < 8; i++) {
    const f = evalAnimeBodySDF(x, y, z);
    const eps = 0.6;
    const dfdz = (evalAnimeBodySDF(x, y, z + eps) - evalAnimeBodySDF(x, y, z - eps)) / (2 * eps);
    if (Math.abs(dfdz) > 0.05) {
      z -= clamp(f / dfdz, -6.0, 6.0);
    }
  }
  return z + offsetOut;
}

function buildLashesAndBrows3D(): SoraMeshData {
  const posList: number[] = [];
  const normList: number[] = [];
  const colList: number[] = [];
  const matList: number[] = [];
  const detList: number[] = [];
  const idxList: number[] = [];

  const addCurvedRibbon = (
    pts: Array<[number, number, number, number]>,
    col: RgbLin,
    matIdx: number,
    detVal: number
  ) => {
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
      const a = baseV + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idxList.push(a, b, c, b, d, c);
    }
  };

  const LASH_INK = hex('#16101e');
  const CREASE_INK = hex('#5c3830');
  const BROW_COL = hex('#4b2e23');
  const MOUTH_INK = hex('#462426');

  for (const side of [-1, 1] as const) {
    // Cílio superior curvo e gracioso estilo Genshin/Índigo abraçando exatamente a órbita!
    const lashPts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 18; k++) {
      const u = k / 18;
      const x = side * lerp(14.0, 42.0, u);
      const arch = Math.sin(u * Math.PI);
      const flick = u > 0.80 ? Math.pow((u - 0.80) / 0.20, 1.3) * 2.0 : 0;
      const y = 970.4 + arch * 7.2 + flick;
      const zSurf = projectOntoFaceSurface(x, y, 64.0, 1.45);
      const hh = lerp(0.42, 1.55, Math.sin(u * Math.PI * 0.92)) + (u > 0.65 && u < 0.88 ? 0.28 : 0);
      lashPts.push([x, y, zSurf, hh]);
    }
    if (side === -1) lashPts.reverse();
    addCurvedRibbon(lashPts, LASH_INK, 5, 1.0);

    // Vinco de pálpebra dupla acima do arco do cílio
    const creasePts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12;
      const x = side * lerp(15.5, 40.2, u);
      const y = 979.4 + Math.sin(u * Math.PI) * 3.2;
      const zSurf = projectOntoFaceSurface(x, y, 64.0, 1.05);
      creasePts.push([x, y, zSurf, 0.34]);
    }
    if (side === -1) creasePts.reverse();
    addCurvedRibbon(creasePts, CREASE_INK, 5, 0.25);

    // Sobrancelha fina e limpa acima da franja
    const browPts: Array<[number, number, number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10;
      const x = side * lerp(14.5, 43.5, u);
      const y = 992.5 + Math.sin(u * Math.PI * 0.88) * 3.2;
      const zSurf = projectOntoFaceSurface(x, y, 68.0, 1.7);
      const hh = lerp(0.88, 0.32, Math.pow(u, 1.2));
      browPts.push([x, y, zSurf, hh]);
    }
    if (side === -1) browPts.reverse();
    addCurvedRibbon(browPts, BROW_COL, 1, 0.2);
  }

  // Traço fino e delicado da boca anime projetado à frente do rosto proporcional
  const mouthPts: Array<[number, number, number, number]> = [];
  for (let k = 0; k <= 16; k++) {
    const t = (k / 16) * 2 - 1;
    const x = t * 8.4;
    const y = 936.0 + t * t * 0.75;
    const zSurf = projectOntoFaceSurface(x, y, 64.0, 1.75);
    const hh = lerp(0.65, 0.28, Math.abs(t));
    mouthPts.push([x, y, zSurf, hh]);
  }
  addCurvedRibbon(mouthPts, MOUTH_INK, 5, 0.35);

  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  return {
    id: 'sora_lashes_brows',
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
// PALETA ANIME LIMPA ESTILO ÍNDIGO / GENSHIN IMPACT
// ============================================================================
const ANIME_SKIN = hex('#fae0d2');
const ANIME_BLUSH = hex('#f39696');
const ANIME_LIP = hex('#e9989c');
const ANIME_NAIL = hex('#fff2f4');

const HAIR_CHESTNUT = hex('#52352a');
const HAIR_TIP_WARM = hex('#7c503e');
const HAIR_ROOT_DEEP = hex('#362019');

const TEE_BLACK = hex('#2b303f');
const TEE_RIB = hex('#1d212c');

const SWEATS_GRAY = hex('#c5ccd8');
const SWEATS_CUFF = hex('#a9b3c4');
const DRAWSTRING_CREAM = hex('#f6f4ee');

const FLIPFLOP_SOLE = hex('#252832');

// ============================================================================
// CONSTRUTOR PRINCIPAL DA SORA v1 ANIME (MALHA EFICIENTE ~18K TRIÂNGULOS!)
// ============================================================================
let _cachedSora: SoraCompleteAnimeCharacter | null = null;

export function buildSoraV1AnimeCharacter(): SoraCompleteAnimeCharacter {
  if (_cachedSora) return _cachedSora;

  const bodyGx = buildAdaptiveAxis(-356, 356, 6.8, (v) => {
    const av = Math.abs(v);
    let d = 1.0;
    if (av > 17 && av < 58) d = Math.max(d, 4.4);
    else if (av < 72) d = Math.max(d, 2.15);
    if (av > 250 && av < 348) d = Math.max(d, 3.0);
    return d;
  });
  const bodyGy = buildAdaptiveAxis(44, 1084, 6.8, (v) => {
    let d = 1.0;
    if (v > 45 && v < 74) d = Math.max(d, 4.9);
    else if (v < 118) d = Math.max(d, 3.0);
    if (v > 900 && v < 1074) d = Math.max(d, 2.5);
    return d;
  });
  const bodyGz = buildAdaptiveAxis(-86, 86, 6.8, (v) => {
    let d = 1.0;
    if (v > 18 && v < 65) d = Math.max(d, 4.2);
    else if (v > -22 && v < 78) d = Math.max(d, 2.5);
    return d;
  });

  const bodySeeds: Vec3[] = [
    [0, 1060, 0], [0, 968, 56], [0, 936, 56], [0, 912, 34], [0, 786, 40],
    [0, 710, 28], [0, 582, -52], [38, 440, 28], [-38, 440, 28],
    [39, 246, -20], [-39, 246, -20],
    [135, 892, 0], [-135, 892, 0], [225, 970, 5], [-225, 970, 5],
    handLocalToWorld(1, 35, 29, 4), handLocalToWorld(-1, 35, 29, 4),
    handLocalToWorld(1, 64, 17, 1), handLocalToWorld(-1, 64, 17, 1),
    handLocalToWorld(1, 69, 5, 1), handLocalToWorld(-1, 69, 5, 1),
    handLocalToWorld(1, 64, -7, 1), handLocalToWorld(-1, 64, -7, 1),
    handLocalToWorld(1, 55, -17, 1), handLocalToWorld(-1, 55, -17, 1),
    [24.8, 53.2, 51.4], [-24.8, 53.2, 51.4], [32.9, 52.4, 50.0], [-32.9, 52.4, 50.0],
    [38.4, 52.2, 46.5], [-38.4, 52.2, 46.5], [43.5, 52.0, 42.0], [-43.5, 52.0, 42.0], [48.1, 51.8, 36.6], [-48.1, 51.8, 36.6],
  ];

  const bodyImportance = (x: number, y: number, z: number): number => {
    const ax = Math.abs(x);
    if (y > 904 && y < 1004 && ax < 58 && z > 22) return 26.0;
    if (ax > 260 && y > 984) return 28.0;
    if (y < 76 && z > 20) return 46.0;
    if (y < 108) return 14.0;
    if (y > 756 && y < 872 && ax < 88) return 3.6;
    return 1.0;
  };

  const body = extractSeamlessSDFMesh({
    id: 'sora_body_3d',
    sdf: evalAnimeBodySDF,
    gx: bodyGx,
    gy: bodyGy,
    gz: bodyGz,
    seeds: bodySeeds,
    smoothPasses: 3,
    targetTriangles: 17200,
    importanceFn: bodyImportance,
    evalStyle: (x, y, z, _nx, _ny, nz) => {
      const ax = Math.abs(x);
      let col: RgbLin = [...ANIME_SKIN];
      let mat = 0;
      let detail = 0;

      const dCheek = Math.hypot((ax - 32) / 16, (y - 950) / 10.0, (z - 52) / 18);
      const dNose = Math.hypot(ax / 8, (y - 953) / 6.5, (z - 64) / 9);
      const dKnee = Math.hypot((ax - 37.5) / 16, (y - 336) / 16, (z - 21) / 16);
      const dShoulder = Math.hypot((ax - 79) / 22, (y - 846) / 18, z / 24);
      const dHandTip = ax > 290 && y > 1010 ? 0.20 : 0;
      const dToeTip = y < 60 && z > 42 ? 0.14 : 0;

      const blush = clamp(
        Math.exp(-dCheek * dCheek) * 0.30 +
          Math.exp(-dNose * dNose) * 0.16 +
          Math.exp(-dKnee * dKnee) * 0.26 +
          Math.exp(-dShoulder * dShoulder) * 0.14 +
          dHandTip +
          dToeTip,
        0,
        0.40
      );
      col = mix3(col, ANIME_BLUSH, blush);

      if (y > 926 && y < 938 && ax < 10 && z > 48) {
        const dLip = Math.hypot(ax / 8.0, (y - 932.5) / 2.6, (z - 57.5) / 5.0);
        if (dLip < 1.0 && nz > 0.25) {
          col = mix3(col, ANIME_LIP, (1 - dLip) * 0.22);
        }
      }

      if (y > 955 && y < 984 && ax > 11 && ax < 48 && z > 38) {
        const dSock = Math.hypot((ax - 28.5) / 16.0, (y - 968.5) / 11.0, (z - 52.0) / 14.0);
        if (dSock < 1.0) detail = Math.max(detail, (1 - dSock) * 0.34);
      }

      // Unhas dos pés esculpidas em elipse individual por dedo (matType 0.42 evita faixas de shader na borda!)
      if (y < 60 && z > 30 && ax > 18 && ax < 54 && _ny > 0.36) {
        for (const [, txT, , , zT, , , yT, , , rT, sy] of SORA_TOE_SPECS) {
          const dn = Math.hypot(
            (ax - txT) / (rT * 0.74),
            (y - (yT + rT * sy * 0.66)) / (rT * 0.46),
            (z - (zT - rT * 0.25)) / (rT * 0.84)
          );
          if (dn < 1.0) {
            col = mix3(col, ANIME_NAIL, (1 - dn * 0.15) * 0.44);
            mat = Math.max(mat, (1 - dn) * 0.42);
            break;
          }
        }
      }
      if (ax > 296 && y > 1018 && nz < -0.34) {
        col = mix3(col, ANIME_NAIL, 0.48);
        mat = 0.42;
      }

      const underBust = Math.exp(-Math.pow((y - 762) / 8.0, 2)) * Math.exp(-Math.pow((ax - 28.5) / 22, 2)) * smoothstep(0, 22, z);
      const cleavage = Math.exp(-Math.pow(ax / 8.5, 2)) * Math.exp(-Math.pow((y - 788) / 18, 2)) * smoothstep(10, 34, z);
      const clavShadow = Math.exp(-Math.pow((y - 860) / 7.0, 2)) * smoothstep(66, 14, ax) * smoothstep(0, 18, z);
      const navelShadow = Math.exp(-Math.pow(ax / 4.5, 2)) * Math.exp(-Math.pow((y - 682) / 5.5, 2)) * smoothstep(12, 30, z);
      const neckJaw = Math.exp(-Math.pow((y - 898) / 12, 2)) * Math.exp(-Math.pow(ax / 24, 2)) * smoothstep(-6, 22, z);
      const ankleCrease = y < 96 ? Math.exp(-Math.pow((y - 74) / 12, 2)) * 0.14 : 0;
      detail = clamp(detail + underBust * 0.46 + cleavage * 0.28 + clavShadow * 0.26 + navelShadow * 0.42 + neckJaw * 0.44 + ankleCrease, 0, 0.85);

      return { col, mat, detail };
    },
  });

  // --- CAMISETA PRETA SIMPLES ---
  const teeGx = buildAdaptiveAxis(-188, 188, 6.2, (v) => (Math.abs(v) < 46 ? 2.1 : Math.abs(v) > 70 ? 1.4 : 1.0));
  const teeGy = buildAdaptiveAxis(624, 922, 6.2, (v) => (v > 824 ? 2.15 : 1.0));
  const teeGz = buildAdaptiveAxis(-80, 80, 6.2, (v) => (Math.abs(v) < 44 ? 1.9 : 1.0));
  const blackTee = extractSeamlessSDFMesh({
    id: 'sora_black_tee',
    sdf: evalBlackTeeSDF,
    gx: teeGx,
    gy: teeGy,
    gz: teeGz,
    seeds: [[0, 745, 50], [0, 745, -50], [112, 872, 16], [-112, 872, 16]],
    smoothPasses: 3,
    targetTriangles: 3800,
    importanceFn: (x, y) => {
      if (y > 830 && Math.abs(x) < 48) return 10.0;
      if (y > 824 || y < 652) return 5.0;
      return 1.0;
    },
    evalStyle: (x, y, z) => {
      const ax = Math.abs(x);
      const collarDist = sdEllipsoid(ax, y, z, 0, 898.0, -3.0, 34.0, 58.0, 40.0);
      const isRib = smoothstep(7.0, 0.5, Math.abs(collarDist)) * smoothstep(832, 870, y) * 0.72;
      const underBustFold = Math.exp(-Math.pow((y - 758) / 14, 2)) * smoothstep(6, 28, z) * 0.22;
      const waistCrease = (0.5 - 0.5 * Math.sin(ax * 0.14 + y * 0.055)) * smoothstep(755, 655, y) * 0.34;
      const col = mix3(TEE_BLACK, TEE_RIB, clamp(isRib + underBustFold * 0.30, 0, 1));
      return { col, mat: 2, detail: clamp(isRib * 0.35 + underBustFold + waistCrease, 0, 0.85) };
    },
  });

  // --- CALÇA DE MOLETOM ATÉ O TORNOZELO ---
  const pantsGx = buildAdaptiveAxis(-126, 126, 6.6, (v) => (Math.abs(v) < 70 ? 1.1 : 1.0));
  const pantsGy = buildAdaptiveAxis(110, 666, 6.6, (v) => (v < 164 || v > 615 ? 1.3 : 1.0));
  const pantsGz = buildAdaptiveAxis(-96, 80, 6.6, () => 1.0);
  const sweatpants = extractSeamlessSDFMesh({
    id: 'sora_sweatpants',
    sdf: evalSweatpantsSDF,
    gx: pantsGx,
    gy: pantsGy,
    gz: pantsGz,
    seeds: [[0, 588, 52], [0, 575, -66], [42, 420, 40], [-42, 420, 40], [38, 155, 24], [-38, 155, 24]],
    smoothPasses: 3,
    targetTriangles: 2800,
    importanceFn: (_x, y) => (y < 164 || y > 615 ? 3.5 : 1.0),
    evalStyle: (x, y, z) => {
      const ax = Math.abs(x);
      const isCuff = smoothstep(146, 128, y);
      const isWaist = smoothstep(626, 642, y);
      let col = mix3(SWEATS_GRAY, SWEATS_CUFF, Math.max(isCuff, isWaist) * 0.80);
      const isString =
        smoothstep(20, 40, z) *
        smoothstep(614, 636, y) *
        smoothstep(652, 638, y) *
        Math.exp(-Math.pow((ax - 8.5) / 3.0, 2));
      col = mix3(col, DRAWSTRING_CREAM, clamp(isString, 0, 1));
      const pocketSeam =
        Math.exp(-Math.pow((ax - (64 - (612 - y) * 0.25)) / 2.4, 2)) *
        smoothstep(535, 560, y) *
        smoothstep(624, 608, y) *
        smoothstep(6, 24, z);
      const centerSeam = Math.exp(-Math.pow(ax / 2.2, 2)) * smoothstep(530, 585, y) * smoothstep(630, 614, y) * 0.25;
      const kneeCrease = Math.exp(-Math.pow((y - 336) / 18, 2)) * 0.26;
      const cuffShadow = Math.exp(-Math.pow((y - 148) / 8, 2)) * 0.34;
      const det = clamp(isCuff * 0.24 + isWaist * 0.20 + pocketSeam * 0.45 + centerSeam + kneeCrease + cuffShadow, 0, 0.85);
      return { col, mat: 2, detail: det };
    },
  });

  // --- CHINELO ERGONÔMICO CONTORNADO + TIRA EM Y PROJETADA NA SUPERFÍCIE DO PÉ ---
  const ffGx = buildAdaptiveAxis(-68, 68, 2.0, (v) => (Math.abs(v) > 14 && Math.abs(v) < 62 ? 1.25 : 1.0));
  const ffGy = buildAdaptiveAxis(38, 56, 1.7, () => 1.2);
  const ffGz = buildAdaptiveAxis(-34, 72, 2.0, () => 1.25);
  const flipFlopSole = extractSeamlessSDFMesh({
    id: 'sora_flip_flops',
    sdf: evalFlipFlopSoleSDF,
    gx: ffGx,
    gy: ffGy,
    gz: ffGz,
    seeds: [
      [37.5, 46, 16], [-37.5, 46, 16],
      [36.0, 46, 48], [-36.0, 46, 48],
    ],
    smoothPasses: 2,
    targetTriangles: 2200,
    importanceFn: (_x, y) => (y > 47.5 ? 4.0 : 1.0),
    evalStyle: (_x, y, z) => {
      const yTop = 49.7 + smoothstep(12, -20, z) * 1.2;
      const isTrim = smoothstep(yTop - 1.8, yTop - 0.4, y);
      const col = mix3(FLIPFLOP_SOLE, hex('#3a4052'), isTrim * 0.55);
      return { col, mat: 3, detail: isTrim * 0.10 };
    },
  });
  const flipFlops = appendMoldedFlipFlopStraps(flipFlopSole);

  // --- CABELO CURTO ANIME PROPORCIONAL ---
  const hairGx = buildAdaptiveAxis(-98, 98, 3.8, (v) => (Math.abs(v) < 72 ? 1.45 : 1.05));
  const hairGy = buildAdaptiveAxis(860, 1090, 3.8, (v) => (v > 955 ? 1.45 : 1.1));
  const hairGz = buildAdaptiveAxis(-98, 92, 3.8, (v) => (v > 22 ? 1.45 : 1.05));
  const shortHair = extractSeamlessSDFMesh({
    id: 'sora_short_hair',
    sdf: evalShortBobHairSDF,
    gx: hairGx,
    gy: hairGy,
    gz: hairGz,
    seeds: [
      [0, 1064, -6], [0, 976, -78], [58, 945, 30], [-58, 945, 30],
      [2, 996, 66], [-20, 998, 63], [20, 998, 63], [-48, 990, 50], [48, 990, 50],
    ],
    smoothPasses: 2,
    targetTriangles: 4800,
    importanceFn: (_x, y, z) => (z > 22 || y < 920 ? 6.5 : 1.0),
    evalStyle: (x, y) => {
      const tDown = smoothstep(1068, 895, y);
      let col = mix3(HAIR_ROOT_DEEP, HAIR_CHESTNUT, smoothstep(0.0, 0.35, tDown));
      col = mix3(col, HAIR_TIP_WARM, smoothstep(0.48, 1.0, tDown) * 0.86);
      const strandVar = 0.5 + 0.5 * Math.cos(x * 0.28 + y * 0.03);
      col = mix3(HAIR_ROOT_DEEP, col, 0.72 + 0.28 * strandVar);
      return { col, mat: 1, detail: (1 - strandVar) * 0.24 };
    },
  });

  const eyeballL = buildSubdividedEyeball(-1);
  const eyeballR = buildSubdividedEyeball(1);
  const lashesAndBrows = buildLashesAndBrows3D();

  _cachedSora = {
    body,
    eyeballL,
    eyeballR,
    lashesAndBrows,
    shortHair,
    blackTee,
    sweatpants,
    flipFlops,
    bodyTriangles: body.triangleCount + lashesAndBrows.triangleCount + (eyeballL.indices.length * 2) / 3,
    hairTriangles: shortHair.triangleCount,
    outfitTriangles: blackTee.triangleCount + sweatpants.triangleCount + flipFlops.triangleCount,
  };
  return _cachedSora;
}

// ============================================================================
// DEFORMAÇÃO VIVA DE RIG (POSE V -> BRAÇOS ABAIXADOS + DEDOS + PISCAR + BOCA + SORRISO!)
// ============================================================================
export function applySoraRigDeformation(
  mesh: SoraMeshData,
  rig: SoraRigParams,
  isFaceMesh: boolean,
  isUpperBodyMesh: boolean
): void {
  const rest = mesh.restPositions;
  const pos = mesh.positions;
  const restN = mesh.restNormals;
  const norm = mesh.normals;
  const n = mesh.vertexCount;

  const dropAngle = rig.armLower * 1.38;
  const clavDrop = rig.armLower * 0.22;

  const [sx, sy, sz] = SORA_LANDMARKS.shoulderR;
  const [wx, wy, wz] = SORA_LANDMARKS.wristR;

  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let x = rest[k];
    let y = rest[k + 1];
    let z = rest[k + 2];
    let nx = restN[k];
    let ny = restN[k + 1];
    let nz = restN[k + 2];

    // 1. RIG DE OMBRO / CLAVÍCULA / BRAÇOS (EXCLUI CABEÇA E PESCOÇO!)
    const isHeadOrNeck = y > 878 && Math.abs(x) < 88;
    if (isUpperBodyMesh && !isHeadOrNeck && Math.abs(x) > 34 && y > 745) {
      const side = x >= 0 ? 1 : -1;
      const ax = Math.abs(x);

      const wArmX = smoothstep(54, 114, ax);
      const wArmY = smoothstep(775, 826, y);
      const wArm = wArmX * wArmY;
      const wClav = smoothstep(30, 76, ax) * smoothstep(805, 852, y) * (1 - wArm * 0.7);

      if (rig.fingerCurl > 0.001 && ax > 272 && y > 982) {
        const rx = ax - wx;
        const ry = y - wy;
        const rz = z - wz;
        const u = rx * HAND_UX + ry * HAND_UY + rz * HAND_UZ;
        const wFinger = smoothstep(28, 42, u);
        if (wFinger > 0.001) {
          const curlRad = rig.fingerCurl * 1.15 * wFinger;
          const uPivot = 32;
          const du = u - uPivot;
          const nLoc = rx * HAND_NX + ry * HAND_NY + rz * HAND_NZ;
          const cF = Math.cos(curlRad);
          const sF = Math.sin(curlRad);
          const nu = uPivot + du * cF - nLoc * sF;
          const nn = du * sF + nLoc * cF;
          const vLoc = rx * HAND_VX + ry * HAND_VY + rz * HAND_VZ;
          x = side * (wx + HAND_UX * nu + HAND_VX * vLoc + HAND_NX * nn);
          y = wy + HAND_UY * nu + HAND_VY * vLoc + HAND_NY * nn;
          z = wz + HAND_UZ * nu + HAND_VZ * vLoc + HAND_NZ * nn;
        }
      }

      const angle = (dropAngle * wArm + clavDrop * wClav) * -side;
      if (Math.abs(angle) > 1e-4) {
        const px = side * lerp(30, sx - 4, wArm);
        const py = lerp(854, sy, wArm);
        const dx = x - px;
        const dy = y - py;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        x = px + dx * c - dy * s;
        y = py + dx * s + dy * c;
        z += Math.sin(wArm * Math.PI) * rig.armLower * 2.0;

        const rnx = nx * c - ny * s;
        const rny = nx * s + ny * c;
        nx = rnx;
        ny = rny;
      }
      void sz;
    }

    // 2. RIG FACIAL (PISCAR NAS ÓRBITAS CÔNCAVAS + ABRIR BOCA 3D + SORRISO ANIME!)
    if (isFaceMesh && y > 904 && y < 1002 && Math.abs(x) < 56 && z > 24) {
      const ax = Math.abs(x);

      if (rig.blink > 0.001 && y > 960 && y < 992 && ax > 10 && ax < 50) {
        const wBlink =
          Math.exp(-Math.pow((ax - 28.5) / 15.0, 2)) *
          smoothstep(960, 970, y) *
          smoothstep(992, 980, y);
        y -= wBlink * rig.blink * 13.5;
        z += wBlink * rig.blink * 3.2;
      }

      if (rig.mouthOpen > 0.001 && y > 912 && y < 942 && ax < 24) {
        const wJaw = Math.exp(-Math.pow(ax / 16.0, 2)) * smoothstep(939.0, 933.0, y) * smoothstep(912, 924, y);
        y -= wJaw * rig.mouthOpen * 7.5;
        z -= wJaw * rig.mouthOpen * 2.2;
      }

      if (rig.smile > 0.001 && y > 928 && y < 946 && ax > 4 && ax < 22) {
        const wCorner = Math.exp(-Math.pow((ax - 10.5) / 5.5, 2)) * Math.exp(-Math.pow((y - 936.0) / 5.5, 2));
        y += wCorner * rig.smile * 3.2;
        x += (x >= 0 ? 1 : -1) * wCorner * rig.smile * 1.4;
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
