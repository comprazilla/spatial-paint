import * as THREE from 'three';
import {
  buildProceduralHead,
  DEFAULT_HEAD_PARAMS,
  type HeadZone,
  type ProceduralHeadParams,
  type ProceduralHeadResult,
} from './proceduralHeadEngine';
import type {
  AnimeFaceFinishBundle,
  AnimeFeatureMesh,
  AnimeFeaturePartId,
} from './proceduralAnimeFaceFinish';

/**
 * mayaRedheadMotor0.ts
 *
 * 100% From-Scratch Procedural Motor 0 Character Engine for:
 *   "Maya — Aventureira Urbana Ruiva (3D Estilizado / Pintura Fortiche)"
 *
 * ZERO ready-made base meshes (no 650v/1650v JSON).
 * ZERO reused anime round-chin/blue-bob silhouette:
 *  1. Dedicated Fortiche/Arcane Craniofacial & ~7-Head Athletic Body Sculpt
 *     (oval-elongated face, sculpted cheekbones, subtle angular jawline, straight
 *     slender nose bridge, fuller confident lips, narrower almond eye sockets).
 *  2. Custom Emerald-Green Almond Eye Texture with inner amber-gold ring.
 *  3. Custom Maya 3D Facial Finish (arched copper eyebrows, sleek dark-espresso
 *     almond lashes, confident lip contour, and 34 individual 3D freckles).
 *  4. Custom Long Wavy Copper-Red Half-Up Ponytail Hair (conformal scalp cap,
 *     parted long curtain bangs, 2 wavy shoulder strands, swept-back half-up tie
 *     with metallic brass barrette, messy high ponytail cascade + long loose
 *     wavy mid-back locks, with live secondary motion).
 *  5. Custom Stylized Urban Adventurer Outfit fitted live to Maya's body
 *     (open cropped moss-green jacket with rolled-up cuffed sleeves, fitted cream
 *     tank top, high-waist charcoal cargo pants with 3D bellows pockets, brown
 *     leather belt with brass buckle, and dark-brown lace-up combat boots).
 */

export const MAYA_RUIVA_PROMPT_TEXT = `Personagem: Maya — Aventureira Urbana Ruiva (3D Estilizado / Pintura Fortiche)

Crie do zero uma personagem feminina estilizada em 3D (estética Arcane / Fortiche, pintura à mão com iluminação quente e contorno suave, sem usar nenhuma malha ou rosto anterior):

• Rosto e Crânio (totalmente novo): rosto oval-alongado com maçãs do rosto mais definidas, queixo levemente afinado e mandíbula sutilmente angular (menos infantil/arredondado), nariz fino com ponte reta e ponta arrebitada suave, lábios bem desenhados com leve expressão confiante e sardas delicadas espalhadas sobre a ponte do nariz e bochechas.
• Olhos: amendoados e expressivos (mais estreitos e marcantes, não redondos de anime clássico), cor verde-esmeralda com anel âmbar perto da pupila, sobrancelhas arqueadas em tom ruivo acobreado e cílios escuros bem delineados.
• Cabelo Ruivo (silhueta própria): ruivo acobreado vibrante (raízes cobre-escuro, comprimento laranja-queimado e pontas iluminadas em dourado-mel), longo até o meio das costas em ondas soltas e volumosas, preso parcialmente em um meio rabo alto bagunçado na parte de trás com uma presilha metálica simples, franja lateral longa em cortina emoldurando o rosto e duas mechas finas onduladas caindo sobre os ombros.
• Corpo e Proporção: estatura esguia e atlética (~7 cabeças), ombros levemente definidos, cintura natural, postura confiante em A-pose limpa com mãos abertas e dedos articulados.
• Figurino Casual Estilizado: jaqueta cropped verde-musgo aberta com mangas arregaçadas até o antebraço, regata creme justa por baixo, calça cargo cinza-grafite de cintura alta com cinto de couro marrom e fivela de latão, e botas curtas de couro marrom-escuro com cadarço e solado tratorado.
• Paleta e Acabamento: pele clara rosada com subtons quentes nas bochechas, nariz, ombros e joelhos; sombreamento pictórico estilo guache/Fortiche com luz de recorte dourada nos fios ruivos e contorno escuro fino integrado à silhueta; fundo claro neutro de estúdio para inspeção limpa em 360°.`;

export const MAYA_DEFAULT_PARAMS: ProceduralHeadParams = {
  ...DEFAULT_HEAD_PARAMS,
  chinSharpness: 0.48,
  chinLength: 0.34,
  cheekWidth: 0.34,
  eyeSize: 0.44,
  eyeDepth: 0.72,
  eyeTilt: 0.38,
  noseProjection: 0.68,
  templeFlatness: 0.84,
  remeshStrength: 0.52,
  smile: 0.28,
  browAngle: -0.18,
  lashIntensity: 0.88,
  blushStrength: 0.72,
  shoulderWidth: 0.62,
  bustSize: 0.48,
  waistSlim: 0.48,
  hipWidth: 0.50,
  legLength: 0.68,
  thighFullness: 0.46,
  armLength: 0.56,
  leftArmRaise: -0.44,
  rightArmRaise: -0.44,
  leftElbowBend: 0.08,
  rightElbowBend: 0.08,
};

type Vec3 = [number, number, number];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function mirrorX(p: Vec3): Vec3 {
  return [-p[0], p[1], p[2]];
}

function sampleCatmullRom(ctrl: Vec3[], samplesPerSeg: number): Vec3[] {
  if (ctrl.length < 2) return ctrl.slice();
  const out: Vec3[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(n - 1, i + 2)];
    const endK = i === n - 2 ? samplesPerSeg : samplesPerSeg - 1;
    for (let k = 0; k <= endK; k++) {
      const t = k / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      const z =
        0.5 *
        (2 * p1[2] +
          (-p0[2] + p2[2]) * t +
          (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
          (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3);
      out.push([x, y, z]);
    }
  }
  return out;
}

// ============================================================================
// 1. FORTICHE CRANIOFACIAL & ~7-HEAD ATHLETIC BODY SCULPT
// ============================================================================

function sculptMayaPoint(
  x: number,
  y: number,
  z: number,
  eyeCenterY: number,
  eyeCenterX: number,
  eyeCenterZ: number,
  mouthCenterY: number
): Vec3 {
  let nx = x;
  let ny = y;
  let nz = z;
  const ax = Math.abs(x);
  const sx = x >= 0 ? 1 : -1;

  // Smooth mask for head/upper neck region (y > -56)
  const headMask = smoothstep(-58, -42, y);

  if (headMask > 0.001) {
    // A. Adult ~7-head proportion: sleeker, narrower oval head anchored at neck base (y = -52)
    const neckPivotY = -52;
    const neckPivotZ = -2;
    const scaleX = lerp(1.0, 0.89, headMask);
    const scaleY = lerp(1.0, 0.94, headMask);
    const scaleZ = lerp(1.0, 0.93, headMask);
    nx = x * scaleX;
    ny = neckPivotY + (y - neckPivotY) * scaleY;
    nz = neckPivotZ + (z - neckPivotZ) * scaleZ;

    // B. Oval-elongated lower face & subtly angular Fortiche jawline
    const lowerFace = smoothstep(-2, -26, y) * smoothstep(-52, -34, y) * headMask;
    ny -= lowerFace * 3.1; // elongate lower face into adult oval

    // Subtle defined angular gonial jaw corner (|x| ~ 13..22, y ~ -26..-12, z ~ -4..14)
    const jawCorner =
      Math.exp(-Math.pow((ax - 17.5) / 5.5, 2)) *
      Math.exp(-Math.pow((y + 19.5) / 6.2, 2)) *
      smoothstep(-10, 4, z) *
      headMask;
    nx += sx * jawCorner * 1.45;
    nz += jawCorner * 0.45;

    // Refine chin: slightly narrower & clean sculpted oval-tip (less pointy anime spike)
    const chinZone =
      Math.exp(-Math.pow(ax / 7.5, 2)) *
      Math.exp(-Math.pow((y + 33.5) / 6.0, 2)) *
      smoothstep(8, 22, z) *
      headMask;
    nz += chinZone * 1.1;
    ny -= chinZone * 0.9;

    // C. Prominent Fortiche high cheekbones + sculpted sub-malar cheek hollow
    const cheekBone =
      Math.exp(-Math.pow((ax - 17.2) / 5.4, 2)) *
      Math.exp(-Math.pow((y + 4.8) / 5.2, 2)) *
      smoothstep(6, 20, z) *
      headMask;
    nx += sx * cheekBone * 1.75;
    nz += cheekBone * 1.25;

    const subMalarHollow =
      Math.exp(-Math.pow((ax - 15.0) / 5.2, 2)) *
      Math.exp(-Math.pow((y + 14.5) / 5.0, 2)) *
      smoothstep(8, 22, z) *
      headMask;
    nx -= sx * subMalarHollow * 1.15;
    nz -= subMalarHollow * 0.85;

    // D. Narrower, expressive almond eye sockets (compress vertical height ~26%, subtle upward outer slant)
    const eyeBand =
      Math.exp(-Math.pow((ax - eyeCenterX) / 9.2, 2)) *
      Math.exp(-Math.pow((y - eyeCenterY) / 8.2, 2)) *
      smoothstep(eyeCenterZ - 8, eyeCenterZ + 8, z) *
      headMask;
    if (eyeBand > 0.01) {
      const dyEye = y - eyeCenterY;
      ny -= dyEye * 0.25 * eyeBand;
      // Lift outer corner smoothly for almond Fortiche gaze
      const outerTilt = clamp((ax - eyeCenterX) / 7.0, -1, 1);
      ny += outerTilt * 1.25 * eyeBand;
    }

    // E. Slender straight nose bridge with subtle upturned tip
    const noseBridge =
      Math.exp(-Math.pow(ax / 4.2, 2)) *
      smoothstep(-16, -8, y) *
      smoothstep(10, 2, y) *
      smoothstep(22, 30, z) *
      headMask;
    nx *= 1.0 - 0.14 * noseBridge;
    nz += noseBridge * 0.9;

    const noseTipMask =
      Math.exp(-Math.pow(ax / 3.8, 2)) *
      Math.exp(-Math.pow((y + 11.5) / 3.5, 2)) *
      smoothstep(24, 34, z) *
      headMask;
    nz += noseTipMask * 1.15;
    ny += noseTipMask * 0.55;

    // F. Fuller sculpted Fortiche lips (slightly wider & more defined volume)
    const mouthMask =
      Math.exp(-Math.pow(ax / 9.5, 2)) *
      Math.exp(-Math.pow((y - mouthCenterY) / 4.2, 2)) *
      smoothstep(18, 28, z) *
      headMask;
    nx *= 1.0 + 0.10 * mouthMask;
    nz += mouthMask * 0.85;

    // G. Sleeker, taller adult cranium silhouette (flatter temples, lifted crown back)
    const craniumMask = smoothstep(8, 26, y) * headMask;
    nx *= 1.0 - 0.03 * craniumMask;
    ny += craniumMask * 1.2;
  }

  // H. Athletic ~7-head body refinement: taller legs, sleeker waist-to-hip line, defined athletic shoulders
  if (y < -52) {
    // Slightly elongate legs/lower body for slender 7-head adventurer stance
    const bodyT = smoothstep(-58, -190, y);
    ny = y - bodyT * 18.0;
    // Slight athletic shoulder definition
    const shBand = Math.exp(-Math.pow((y + 64) / 14, 2)) * smoothstep(14, 32, ax);
    nx += sx * shBand * 1.6;
  }

  return [nx, ny, nz];
}

export function buildMayaHeadAndBody(
  params: ProceduralHeadParams,
  step: number
): ProceduralHeadResult {
  const base = buildProceduralHead(params, step);
  const eyeCenterX = base.eyeCenterL[0];
  const eyeCenterY = base.eyeCenterL[1];
  const eyeCenterZ = base.eyeCenterL[2];
  const mouthCenterY = base.mouthCenter[1];

  const tx = (p: Vec3): Vec3 =>
    sculptMayaPoint(p[0], p[1], p[2], eyeCenterY, eyeCenterX, eyeCenterZ, mouthCenterY);

  const verts = base.verts.map((v) => {
    const [nx, ny, nz] = tx([v.x, v.y, v.z]);
    return {
      x: v.sym ? 0 : nx,
      y: ny,
      z: nz,
      sym: v.sym,
    };
  });

  const landmarks = {
    eyeInnerL: base.landmarks.eyeInnerL.map(tx),
    eyeOuterL: base.landmarks.eyeOuterL.map(tx),
    mouthUpperL: base.landmarks.mouthUpperL.map(tx),
    mouthSeamL: base.landmarks.mouthSeamL.map(tx),
    mouthLowerL: base.landmarks.mouthLowerL.map(tx),
    cheekBlushL: tx(base.landmarks.cheekBlushL),
    noseTip: tx(base.landmarks.noseTip),
    subnasale: tx(base.landmarks.subnasale),
  };

  // Recompute eye center & almond radii directly from transformed eyelid rim
  const ei = landmarks.eyeInnerL;
  let eyeCenterL = tx(base.eyeCenterL);
  let eyeRadiusXY: [number, number] = [base.eyeRadiusXY[0] * 0.90, base.eyeRadiusXY[1] * 0.72];
  if (ei.length >= 8) {
    const inner = ei[0];
    const outer = ei[4];
    const upper = ei[6];
    const lower = ei[2];
    const cx = (inner[0] + outer[0]) * 0.5;
    const cy = (upper[1] + lower[1]) * 0.5;
    const cz = Math.min(inner[2], outer[2]) - 4.8;
    eyeCenterL = [cx, cy, cz];
    const rx = Math.max(4.6, Math.abs(outer[0] - inner[0]) * 0.52);
    const ry = Math.max(3.1, Math.abs(upper[1] - lower[1]) * 0.64);
    eyeRadiusXY = [rx, ry];
  }

  const guides = base.guides.map((g) => ({
    ...g,
    points: g.points.map(tx),
  }));

  const rawMesh = {
    ...base.rawMesh,
    verts,
  };

  return {
    ...base,
    verts,
    guides,
    landmarks,
    eyeCenterL,
    eyeRadiusXY,
    noseTip: tx(base.noseTip),
    mouthCenter: tx(base.mouthCenter),
    chinTip: tx(base.chinTip),
    rawMesh,
  };
}

// ============================================================================
// 2. FORTICHE HAND-PAINTED SKIN VERTEX COLOR + WARM UNDERTONES
// ============================================================================

export function computeMayaSkinVertexColor(
  x: number,
  y: number,
  z: number,
  zone: HeadZone,
  head: ProceduralHeadResult,
  blushStrength: number
): [number, number, number] {
  // Fair rosy-warm Fortiche base porcelain skin
  let r = 0.955;
  let g = 0.805;
  let b = 0.725;

  const ax = Math.abs(x);
  const lm = head.landmarks;

  // Soft warm terracotta-peach blush across cheekbones AND bridge of nose (classic redhead warmth)
  const dxC = (ax - Math.abs(lm.cheekBlushL[0])) / 9.4;
  const dyC = (y - lm.cheekBlushL[1]) / 5.4;
  const dzC = (z - lm.cheekBlushL[2]) / 10.0;
  const cheekFalloff = Math.exp(-(dxC * dxC + dyC * dyC + dzC * dzC));

  const dxN = ax / 5.2;
  const dyN = (y - (lm.noseTip[1] + 2.8)) / 4.4;
  const dzN = (z - lm.noseTip[2]) / 8.5;
  const noseBridgeFlush = Math.exp(-(dxN * dxN + dyN * dyN + dzN * dzN)) * 0.58;

  const blush = clamp((cheekFalloff + noseBridgeFlush) * blushStrength * 0.52, 0, 0.55);
  r = lerp(r, 0.94, blush);
  g = lerp(g, 0.60, blush);
  b = lerp(b, 0.52, blush);

  // Sculpted warm rose-terracotta lips
  if (zone === 'mouthLoop') {
    const lipD = Math.hypot(ax / 7.8, (y - head.mouthCenter[1]) / 2.6);
    const lipW = clamp(1.0 - lipD, 0, 1);
    r = lerp(r, 0.84, lipW * 0.72);
    g = lerp(g, 0.44, lipW * 0.72);
    b = lerp(b, 0.41, lipW * 0.72);
  }

  // Subtle upper eyelid warm-copper wash (Fortiche eye socket depth)
  if (zone === 'eyeCavity') {
    r *= 0.82;
    g *= 0.74;
    b *= 0.74;
  } else if (zone === 'eyeLoop') {
    const lidWarm = smoothstep(head.eyeCenterL[1] - 1.5, head.eyeCenterL[1] + 5.0, y);
    r = lerp(r, 0.86, lidWarm * 0.24);
    g = lerp(g, 0.65, lidWarm * 0.24);
    b = lerp(b, 0.58, lidWarm * 0.24);
  }

  // Warm ear & neck crevice Fortiche occlusion
  if (zone === 'ear') {
    r = lerp(r, 0.92, 0.25);
    g = lerp(g, 0.68, 0.25);
    b = lerp(b, 0.60, 0.25);
  }
  if (zone === 'neck') {
    const chinShad = smoothstep(-54, -36, y) * smoothstep(-2, 14, z);
    r = lerp(r, 0.80, chinShad * 0.26);
    g = lerp(g, 0.62, chinShad * 0.26);
    b = lerp(b, 0.56, chinShad * 0.26);
  }

  // Subtle collarbone, shoulder, elbow & knee warmth
  if (zone === 'shoulder' || zone === 'chest') {
    const clvWarm = Math.exp(-Math.pow((y + 62) / 7.5, 2)) * smoothstep(-2, 12, z);
    r = lerp(r, 0.93, clvWarm * 0.20);
    g = lerp(g, 0.73, clvWarm * 0.20);
    b = lerp(b, 0.65, clvWarm * 0.20);
  }
  if (zone === 'hand' || zone === 'forearm') {
    const fingerWarm = smoothstep(-195, -245, y);
    r = lerp(r, 0.95, fingerWarm * 0.16);
    g = lerp(g, 0.74, fingerWarm * 0.16);
    b = lerp(b, 0.66, fingerWarm * 0.16);
  }

  // Subtle Fortiche painterly tonal break (slightly cooler rear shadow tint)
  const backShade = smoothstep(4, -22, z) * 0.08;
  r -= backShade * 0.6;
  g -= backShade * 0.85;
  b -= backShade * 0.35;

  return [clamp(r, 0.1, 1), clamp(g, 0.1, 1), clamp(b, 0.1, 1)];
}

// ============================================================================
// 3. EMERALD-GREEN ALMOND EYE TEXTURE WITH INNER AMBER RING
// ============================================================================

export function createMayaEmeraldEyeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Natural luminous warm-ivory sclera with subtle top lid shadow
    const scleraGrad = ctx.createLinearGradient(0, 0, 0, h);
    scleraGrad.addColorStop(0.0, '#c7bfb9');
    scleraGrad.addColorStop(0.28, '#ebe6e0');
    scleraGrad.addColorStop(0.56, '#fbf9f6');
    scleraGrad.addColorStop(1.0, '#e3ddd6');
    ctx.fillStyle = scleraGrad;
    ctx.fillRect(0, 0, w, h);

    // Expressive Fortiche almond-proportion iris (not giant anime vertical oval)
    const cx = w * 0.5;
    const cy = h * 0.49;
    const rx = w * 0.112;
    const ry = h * 0.188;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);

    // Outer deep forest-emerald limbal ring
    ctx.beginPath();
    ctx.arc(0, 0, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = '#0b2c1d';
    ctx.fill();

    // Rich emerald -> bright jade gradient
    const irisGrad = ctx.createRadialGradient(0, 0.12, 0.18, 0, 0, 1.0);
    irisGrad.addColorStop(0.0, '#123d28');
    irisGrad.addColorStop(0.38, '#177548');
    irisGrad.addColorStop(0.68, '#28b36b');
    irisGrad.addColorStop(0.88, '#135937');
    irisGrad.addColorStop(1.0, '#092418');
    ctx.beginPath();
    ctx.arc(0, 0, 0.98, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Fine emerald/jade radial fibers
    ctx.lineWidth = 0.024;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(114, 240, 168, 0.36)' : 'rgba(18, 72, 46, 0.34)';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 0.32, Math.sin(a) * 0.32);
      ctx.lineTo(Math.cos(a) * 0.92, Math.sin(a) * 0.92);
      ctx.stroke();
    }

    // Signature warm AMBER-GOLD ring around the pupil!
    const amberGrad = ctx.createRadialGradient(0, 0, 0.28, 0, 0, 0.62);
    amberGrad.addColorStop(0.0, 'rgba(255, 198, 68, 0.95)');
    amberGrad.addColorStop(0.55, 'rgba(226, 138, 34, 0.72)');
    amberGrad.addColorStop(1.0, 'rgba(226, 138, 34, 0.0)');
    ctx.beginPath();
    ctx.arc(0, 0, 0.64, 0, Math.PI * 2);
    ctx.fillStyle = amberGrad;
    ctx.fill();

    // Soft cast shadow from upper almond eyelid
    const topShad = ctx.createLinearGradient(0, -1.0, 0, 0.15);
    topShad.addColorStop(0.0, 'rgba(10, 18, 16, 0.66)');
    topShad.addColorStop(0.65, 'rgba(10, 18, 16, 0.20)');
    topShad.addColorStop(1.0, 'rgba(10, 18, 16, 0.0)');
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = topShad;
    ctx.fill();

    // Deep crisp pupil
    ctx.beginPath();
    ctx.arc(0, -0.02, 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#090c0b';
    ctx.fill();

    // Lower luminous emerald bounce crescent
    const glowGrad = ctx.createRadialGradient(0, 0.56, 0.04, 0, 0.56, 0.42);
    glowGrad.addColorStop(0, 'rgba(164, 255, 200, 0.62)');
    glowGrad.addColorStop(1, 'rgba(164, 255, 200, 0.0)');
    ctx.beginPath();
    ctx.arc(0, 0.56, 0.42, 0, Math.PI * 2);
    ctx.fillStyle = glowGrad;
    ctx.fill();

    // Crisp painterly Fortiche catchlights
    ctx.beginPath();
    ctx.ellipse(-0.34, -0.32, 0.22, 0.16, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 253, 246, 0.96)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.28, 0.26, 0.09, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 246, 224, 0.72)';
    ctx.fill();

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 4. MAYA 3D FACIAL FINISH (ALMOND LASHES, COPPER BROWS, LIPS & 34 FRECKLES)
// ============================================================================

class MayaFeatureBuilder {
  pos: number[] = [];
  nrm: number[] = [];

  addTri(a: Vec3, b: Vec3, c: Vec3): void {
    const e1 = sub3(b, a);
    const e2 = sub3(c, a);
    const n = norm3(cross3(e1, e2));
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.nrm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  }

  addQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, mirror = false): void {
    this.addTri(a, b, c);
    this.addTri(a, c, d);
    if (mirror) {
      const ma = mirrorX(a);
      const mb = mirrorX(b);
      const mc = mirrorX(c);
      const md = mirrorX(d);
      this.addTri(mc, mb, ma);
      this.addTri(md, mc, ma);
    }
  }

  addRibbon(
    pts: Vec3[],
    widthFn: (t: number) => [number, number],
    outLiftFn: (t: number) => number,
    mirror = true,
    normalCenter: Vec3 = [0, -4, 8]
  ): void {
    if (pts.length < 2) return;
    const n = pts.length;
    const upPts: Vec3[] = [];
    const dnPts: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      const tang = norm3(sub3(next, prev));
      const outDir = norm3([
        (p[0] - normalCenter[0]) * 0.72,
        (p[1] - normalCenter[1]) * 0.24,
        Math.max(6, p[2] - normalCenter[2]),
      ]);
      let bi = norm3(cross3(outDir, tang));
      if (bi[1] < 0) bi = scale3(bi, -1);
      const lift = outLiftFn(t);
      const [wU, wD] = widthFn(t);
      const lifted = add3(p, scale3(outDir, lift));
      upPts.push(add3(lifted, scale3(bi, wU)));
      dnPts.push(add3(lifted, scale3(bi, -wD)));
    }
    for (let i = 0; i < n - 1; i++) {
      this.addQuad(dnPts[i], dnPts[i + 1], upPts[i + 1], upPts[i], mirror);
    }
  }

  addDiamondDot(center: Vec3, radiusX: number, radiusY: number, outDir: Vec3): void {
    const n = norm3(outDir);
    const upHint: Vec3 = [0, 1, 0];
    const right = norm3(cross3(upHint, n));
    const up = norm3(cross3(n, right));
    const pTop = add3(center, scale3(up, radiusY));
    const pBot = add3(center, scale3(up, -radiusY));
    const pR = add3(center, scale3(right, radiusX));
    const pL = add3(center, scale3(right, -radiusX));
    this.addQuad(pBot, pR, pTop, pL, false);
  }

  finish(id: AnimeFeaturePartId, color: [number, number, number], opacity = 1): AnimeFeatureMesh {
    return {
      id,
      color,
      opacity,
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
    };
  }
}

function projectToNearestFaceSurface(
  head: ProceduralHeadResult,
  targetX: number,
  targetY: number,
  lift = 0.24
): { pos: Vec3; outDir: Vec3 } | null {
  let bestIdx = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < head.verts.length; i++) {
    const v = head.verts[i];
    if (v.z < 14 || v.y < -32 || v.y > 16) continue;
    const dx = v.x - targetX;
    const dy = v.y - targetY;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return null;
  const v = head.verts[bestIdx];
  const outDir = norm3([v.x * 0.65, (v.y + 4) * 0.2, Math.max(10, v.z - 6)]);
  return {
    pos: [v.x + outDir[0] * lift, v.y + outDir[1] * lift, v.z + outDir[2] * lift],
    outDir,
  };
}

export function buildMayaFaceFinish(
  head: ProceduralHeadResult,
  params: ProceduralHeadParams
): AnimeFaceFinishBundle {
  const lm = head.landmarks;
  const parts: AnimeFeatureMesh[] = [];
  const lashScale = lerp(0.65, 1.15, params.lashIntensity);

  // 1. Sleek Almond Upper Eyelashes & Winged Eyeliner (Deep Espresso)
  if (head.audit.step >= 2 && lm.eyeInnerL.length >= 8) {
    const ul = new MayaFeatureBuilder();
    const ei = lm.eyeInnerL;
    const pInner = ei[0];
    const pUpIn = ei[7];
    const pUpMid = ei[6];
    const pUpOut = ei[5];
    const pOuter = ei[4];

    const pWingMid: Vec3 = [
      pOuter[0] + 1.55 * lashScale,
      pOuter[1] + 0.72 + params.eyeTilt * 0.55,
      pOuter[2] - 0.55,
    ];
    const pWingTip: Vec3 = [
      pOuter[0] + 3.05 * lashScale,
      pOuter[1] + 1.95 + params.eyeTilt * 0.95,
      pOuter[2] - 1.35,
    ];
    const upperCurve = sampleCatmullRom(
      [pInner, pUpIn, pUpMid, pUpOut, pOuter, pWingMid, pWingTip],
      6
    );
    ul.addRibbon(
      upperCurve,
      (t) => {
        const thick =
          t < 0.14
            ? lerp(0.28, 0.78, t / 0.14)
            : t < 0.72
            ? lerp(0.78, 1.05, (t - 0.14) / 0.58)
            : lerp(1.05, 0.08, (t - 0.72) / 0.28);
        return [thick * 0.85 * lashScale, thick * 0.36 * lashScale];
      },
      (t) => lerp(0.42, 0.68, Math.sin(t * Math.PI)),
      true
    );
    parts.push(ul.finish('upperLash', [26, 17, 15], 1.0));

    // 2. Subtle Almond Double-Eyelid Crease (Warm Copper-Brown)
    const cr = new MayaFeatureBuilder();
    const eo = lm.eyeOuterL;
    const creasePts = sampleCatmullRom(
      [
        [lerp(pInner[0], eo[0][0], 0.45), pInner[1] + 2.4, pInner[2] + 0.3],
        [pUpIn[0], pUpIn[1] + 1.95, pUpIn[2] + 0.2],
        [pUpMid[0], pUpMid[1] + 1.85, pUpMid[2] + 0.18],
        [pUpOut[0] + 0.3, pUpOut[1] + 1.75, pUpOut[2] + 0.1],
        [pOuter[0] + 1.4, pOuter[1] + 1.4, pOuter[2] - 0.45],
      ],
      5
    );
    cr.addRibbon(
      creasePts,
      (t) => {
        const w = Math.sin(t * Math.PI) * 0.26;
        return [w, w];
      },
      () => 0.35,
      true
    );
    parts.push(cr.finish('eyelidCrease', [118, 68, 52], 0.76));

    // 3. Lower Almond Lash Accent (outer 60% for mature Fortiche eye read)
    const ll = new MayaFeatureBuilder();
    const lowPts = sampleCatmullRom(
      [
        [lerp(ei[1][0], ei[2][0], 0.3), ei[2][1] - 0.15, ei[2][2] + 0.15],
        ei[2],
        ei[3],
        [pOuter[0] + 0.35, pOuter[1] - 0.15, pOuter[2] - 0.1],
      ],
      5
    );
    ll.addRibbon(
      lowPts,
      (t) => {
        const w = lerp(0.10, 0.42, t) * (1 - 0.2 * Math.max(0, t - 0.85) / 0.15);
        return [w * 0.55, w * 0.65];
      },
      () => 0.32,
      true
    );
    parts.push(ll.finish('lowerLash', [44, 26, 22], 0.86));

    // 4. Arched Copper-Red Eyebrows (Expressive Fortiche Arch!)
    const br = new MayaFeatureBuilder();
    const browTilt = params.browAngle * 1.4;
    const browPts = sampleCatmullRom(
      [
        [pInner[0] - 0.6, pUpMid[1] + 5.2 - browTilt * 0.9, pUpIn[2] + 1.2],
        [pUpIn[0] + 0.6, pUpMid[1] + 6.4 - browTilt * 0.2, pUpMid[2] + 0.95],
        [pUpOut[0] + 0.4, pUpMid[1] + 6.9 + browTilt * 0.4, pUpOut[2] + 0.25],
        [pOuter[0] + 2.8, pOuter[1] + 6.0 + browTilt * 0.9, pOuter[2] - 1.5],
      ],
      6
    );
    br.addRibbon(
      browPts,
      (t) => {
        const w =
          t < 0.2
            ? lerp(0.62, 0.96, t / 0.2)
            : t < 0.65
            ? lerp(0.96, 0.72, (t - 0.2) / 0.45)
            : lerp(0.72, 0.12, (t - 0.65) / 0.35);
        return [w * 0.62, w * 0.55];
      },
      () => 0.58,
      true
    );
    parts.push(br.finish('eyebrow', [146, 52, 24], 0.96));
  }

  // 5. Confident Sculpted Lips (Seam + Warm Lower Lip Accent)
  if (head.audit.step >= 4 && lm.mouthSeamL.length >= 3) {
    const ml = new MayaFeatureBuilder();
    const ms = lm.mouthSeamL;
    const smileLift = params.smile * 1.35;
    const seamFull: Vec3[] = [
      mirrorX([ms[2][0], ms[2][1] + smileLift, ms[2][2]]),
      mirrorX([ms[1][0], ms[1][1] + smileLift * 0.35, ms[1][2] + 0.1]),
      [0, ms[0][1] - 0.12, ms[0][2] + 0.18],
      [ms[1][0], ms[1][1] + smileLift * 0.35, ms[1][2] + 0.1],
      [ms[2][0], ms[2][1] + smileLift, ms[2][2]],
    ];
    const seamCurve = sampleCatmullRom(seamFull, 5);
    ml.addRibbon(
      seamCurve,
      (t) => {
        const edge = Math.abs(t - 0.5) * 2;
        const w = lerp(0.28, 0.14, edge * edge);
        return [w, w];
      },
      () => 0.32,
      false
    );
    parts.push(ml.finish('mouthLine', [124, 52, 46], 0.90));

    const lla = new MayaFeatureBuilder();
    const lowL = lm.mouthLowerL;
    const lowPts = sampleCatmullRom(
      [
        mirrorX([lowL[1][0] * 0.72, lowL[1][1] - 0.65, lowL[1][2]]),
        [0, lowL[0][1] - 0.9, lowL[0][2] + 0.15],
        [lowL[1][0] * 0.72, lowL[1][1] - 0.65, lowL[1][2]],
      ],
      5
    );
    lla.addRibbon(
      lowPts,
      (t) => {
        const w = Math.sin(t * Math.PI) * 0.32;
        return [w, w];
      },
      () => 0.28,
      false
    );
    parts.push(lla.finish('lowerLipAccent', [168, 86, 74], 0.68));
  }

  // 6. Nose Shadow Accent + 34 Delicate 3D Freckles across Nose Bridge & Cheeks!
  if (head.audit.step >= 3) {
    const na = new MayaFeatureBuilder();
    const nt = lm.noseTip;
    const sn = lm.subnasale;
    const noseShadowPts = sampleCatmullRom(
      [
        [-1.8, lerp(nt[1], sn[1], 0.65), lerp(nt[2], sn[2], 0.55)],
        [0, lerp(nt[1], sn[1], 0.72), lerp(nt[2], sn[2], 0.45) + 0.25],
        [1.8, lerp(nt[1], sn[1], 0.65), lerp(nt[2], sn[2], 0.55)],
      ],
      4
    );
    na.addRibbon(
      noseShadowPts,
      (t) => {
        const w = Math.sin(t * Math.PI) * 0.28;
        return [w, w];
      },
      () => 0.26,
      false
    );

    // Scatter 34 organic freckles across nose bridge and upper cheekbones (symmetric + slight natural asymmetry)
    const freckleCoords: Array<[number, number, number]> = [
      // Nose bridge cluster
      [0.4, nt[1] + 5.2, 0.34],
      [-1.3, nt[1] + 4.4, 0.32],
      [1.8, nt[1] + 3.6, 0.38],
      [-0.6, nt[1] + 2.6, 0.30],
      [2.6, nt[1] + 2.1, 0.34],
      [-2.8, nt[1] + 2.9, 0.36],
      // Left cheek (+X) cluster
      [6.4, lm.cheekBlushL[1] + 2.6, 0.36],
      [8.2, lm.cheekBlushL[1] + 1.4, 0.42],
      [9.6, lm.cheekBlushL[1] + 2.9, 0.32],
      [10.8, lm.cheekBlushL[1] + 0.4, 0.40],
      [12.4, lm.cheekBlushL[1] + 2.0, 0.34],
      [13.8, lm.cheekBlushL[1] + 0.9, 0.36],
      [15.2, lm.cheekBlushL[1] + 2.4, 0.30],
      [7.4, lm.cheekBlushL[1] - 0.8, 0.32],
      [9.2, lm.cheekBlushL[1] - 1.5, 0.36],
      [11.6, lm.cheekBlushL[1] - 1.1, 0.34],
      [13.4, lm.cheekBlushL[1] - 2.1, 0.30],
      [16.1, lm.cheekBlushL[1] + 0.2, 0.32],
      [14.2, lm.cheekBlushL[1] + 3.4, 0.28],
      [8.8, lm.cheekBlushL[1] + 3.8, 0.28],
      // Right cheek (-X) organic cluster
      [-6.8, lm.cheekBlushL[1] + 2.2, 0.36],
      [-8.5, lm.cheekBlushL[1] + 1.1, 0.42],
      [-9.4, lm.cheekBlushL[1] + 3.1, 0.32],
      [-11.2, lm.cheekBlushL[1] + 0.6, 0.38],
      [-12.8, lm.cheekBlushL[1] + 2.3, 0.34],
      [-14.1, lm.cheekBlushL[1] + 0.5, 0.36],
      [-15.6, lm.cheekBlushL[1] + 2.1, 0.30],
      [-7.8, lm.cheekBlushL[1] - 1.0, 0.32],
      [-9.8, lm.cheekBlushL[1] - 1.3, 0.36],
      [-12.0, lm.cheekBlushL[1] - 1.4, 0.32],
      [-13.9, lm.cheekBlushL[1] - 1.9, 0.30],
      [-16.2, lm.cheekBlushL[1] + 0.6, 0.30],
      [-14.6, lm.cheekBlushL[1] + 3.2, 0.28],
      [-8.2, lm.cheekBlushL[1] + 3.6, 0.28],
    ];
    for (const [fx, fy, rad] of freckleCoords) {
      const hit = projectToNearestFaceSurface(head, fx, fy, 0.28);
      if (hit) {
        na.addDiamondDot(hit.pos, rad * 1.15, rad * 0.92, hit.outDir);
      }
    }
    parts.push(na.finish('noseAccent', [156, 82, 52], 0.72));
  }

  return {
    parts,
    eyeCenterL: head.eyeCenterL,
    eyeRadiusXYZ: [head.eyeRadiusXY[0] * 1.14, head.eyeRadiusXY[1] * 1.18, head.eyeRadiusXY[0] * 1.08],
  };
}

// ============================================================================
// 5. LONG WAVY COPPER-RED HALF-UP PONYTAIL HAIR + BRASS BARRETTE
// ============================================================================

export interface MayaHairMeshData {
  hairPos: Float32Array;
  hairRestPos: Float32Array;
  hairNorms: Float32Array;
  hairColors: Float32Array;
  hairMobility: Float32Array;
  hairPhase: Float32Array;
  hairIndices: Uint32Array;
  hairWireIndices: Uint32Array;
  hairVertCount: number;
  clipPos: Float32Array;
  clipNorms: Float32Array;
  clipColors: Float32Array;
  clipIndices: Uint32Array;
}

class IndexedMeshBuilder {
  pos: number[] = [];
  col: number[] = [];
  mob: number[] = [];
  phase: number[] = [];
  idx: number[] = [];

  addV(
    x: number,
    y: number,
    z: number,
    rgb: [number, number, number],
    mobility = 0,
    phase = 0
  ): number {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.col.push(
      clamp(rgb[0] / 255, 0, 1),
      clamp(rgb[1] / 255, 0, 1),
      clamp(rgb[2] / 255, 0, 1)
    );
    this.mob.push(mobility);
    this.phase.push(phase);
    return id;
  }

  bridgeRings(r0: number[], r1: number[], closed: boolean, rowIdx: number): void {
    const n = r0.length;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % n;
      const a = r0[i];
      const b = r0[ni];
      const c = r1[i];
      const d = r1[ni];
      if (((i + rowIdx) & 1) === 0) {
        this.idx.push(a, b, c, b, d, c);
      } else {
        this.idx.push(a, b, d, a, d, c);
      }
    }
  }

  /**
   * Emits a sculpted 3-vertex chevron-ridge (`^`) hair lock along a 3D curve,
   * tapering smoothly into a pointed painterly tip (ZERO tubes, ZERO spheres).
   */
  addSculptedHairLock(
    centerPts: Vec3[],
    widthBase: number,
    ridgeDepth: number,
    colorFn: (t: number, isRidge: boolean) => [number, number, number],
    mobilityScale: number,
    phase: number,
    outCenter: Vec3 = [0, 4, -4]
  ): void {
    const n = centerPts.length;
    if (n < 3) return;
    const rings: number[][] = [];

    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = centerPts[i];
      const prev = centerPts[Math.max(0, i - 1)];
      const next = centerPts[Math.min(n - 1, i + 1)];
      const tang = norm3(sub3(next, prev));

      let outDir = norm3([
        p[0] - outCenter[0],
        (p[1] - outCenter[1]) * 0.22,
        p[2] - outCenter[2],
      ]);
      // Ensure outDir is not collinear with tangent
      let side = cross3(outDir, tang);
      if (Math.hypot(side[0], side[1], side[2]) < 0.08) {
        side = cross3([0, 0, -1], tang);
      }
      side = norm3(side);
      outDir = norm3(cross3(tang, side));

      // Taper profile: narrow root -> lush mid body -> crisp pointed tip
      const widthEnv =
        t < 0.14
          ? lerp(0.55, 1.0, t / 0.14)
          : t < 0.72
          ? lerp(1.0, 0.88, (t - 0.14) / 0.58)
          : lerp(0.88, 0.05, (t - 0.72) / 0.28);
      const w = widthBase * widthEnv;
      const d = ridgeDepth * widthEnv;
      const mob = Math.pow(t, 1.65) * mobilityScale;

      const cEdge = colorFn(t, false);
      const cRidge = colorFn(t, true);

      const pLeft = add3(p, scale3(side, -w));
      const pMid = add3(p, scale3(outDir, d));
      const pRight = add3(p, scale3(side, w));

      const vL = this.addV(pLeft[0], pLeft[1], pLeft[2], cEdge, mob, phase);
      const vM = this.addV(pMid[0], pMid[1], pMid[2], cRidge, mob, phase);
      const vR = this.addV(pRight[0], pRight[1], pRight[2], cEdge, mob, phase);
      rings.push([vL, vM, vR]);
    }

    for (let i = 0; i < rings.length - 1; i++) {
      this.bridgeRings(rings[i], rings[i + 1], false, i);
    }
  }
}

function computeSmoothNormals(pos: Float32Array, indices: Uint32Array): Float32Array {
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;
    const e1x = pos[ib] - pos[ia];
    const e1y = pos[ib + 1] - pos[ia + 1];
    const e1z = pos[ib + 2] - pos[ia + 2];
    const e2x = pos[ic] - pos[ia];
    const e2y = pos[ic + 1] - pos[ia + 1];
    const e2z = pos[ic + 2] - pos[ia + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    nrm[ia] += nx;
    nrm[ia + 1] += ny;
    nrm[ia + 2] += nz;
    nrm[ib] += nx;
    nrm[ib + 1] += ny;
    nrm[ib + 2] += nz;
    nrm[ic] += nx;
    nrm[ic + 1] += ny;
    nrm[ic + 2] += nz;
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
    nrm[i] /= l;
    nrm[i + 1] /= l;
    nrm[i + 2] /= l;
  }
  return nrm;
}

function buildWireIndices(indices: Uint32Array): Uint32Array {
  const edgeSet = new Set<string>();
  const wire: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      wire.push(a, b);
    }
  }
  return new Uint32Array(wire);
}

function copperColor(
  t: number,
  isRidge: boolean,
  depthShade = 1.0
): [number, number, number] {
  // Root dark copper -> mid burnt orange -> honey-gold illuminated wavy tips!
  const root: [number, number, number] = [104, 30, 15];
  const mid: [number, number, number] = [214, 78, 30];
  const tip: [number, number, number] = [246, 154, 72];
  const hi: [number, number, number] = [255, 206, 132];

  let r: number, g: number, b: number;
  if (t < 0.45) {
    const u = t / 0.45;
    r = lerp(root[0], mid[0], u);
    g = lerp(root[1], mid[1], u);
    b = lerp(root[2], mid[2], u);
  } else {
    const u = (t - 0.45) / 0.55;
    r = lerp(mid[0], tip[0], u);
    g = lerp(mid[1], tip[1], u);
    b = lerp(mid[2], tip[2], u);
  }
  // Anisotropic halo shine along ridge crest
  const halo = isRidge ? Math.exp(-Math.pow((t - 0.28) / 0.14, 2)) * 0.36 + 0.12 : -0.10;
  if (halo > 0) {
    r = lerp(r, hi[0], halo);
    g = lerp(g, hi[1], halo);
    b = lerp(b, hi[2], halo);
  } else {
    r *= 0.88;
    g *= 0.86;
    b *= 0.84;
  }
  return [r * depthShade, g * depthShade, b * depthShade];
}

export function buildMayaRedheadHair(head: ProceduralHeadResult): MayaHairMeshData {
  // Measure live Maya cranium bounds so hair glues cleanly onto her oval skull
  let maxY = -Infinity;
  let maxAbsX = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const v of head.verts) {
    if (v.y < -12) continue;
    if (v.y > maxY) maxY = v.y;
    if (Math.abs(v.x) > maxAbsX) maxAbsX = Math.abs(v.x);
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }
  const crownY = Number.isFinite(maxY) ? maxY : 35.5;
  const skullRx = Math.max(21, maxAbsX * 0.96);
  const skullCenterY = crownY - 24.5;
  const skullCenterZ = (minZ + maxZ) * 0.5 - 2.0;
  const skullRzBack = Math.max(24, skullCenterZ - minZ + 2.0);
  const skullRzFront = Math.max(20, maxZ - skullCenterZ - 1.5);

  const hb = new IndexedMeshBuilder();

  // -------------------------------------------------------------------------
  // LAYER 1: CONFORMAL DARK-COPPER SCALP CAP (hugs oval skull cleanly)
  // -------------------------------------------------------------------------
  const capCols = 22;
  const capRows = 6;
  const capRings: number[][] = [];
  for (let r = 0; r <= capRows; r++) {
    const vT = r / capRows; // 0 = crown apex, 1 = hairline/nape
    const ring: number[] = [];
    for (let c = 0; c < capCols; c++) {
      const az = (c / capCols) * Math.PI * 2; // 0 = front (+Z), PI = back (-Z)
      const isFront = Math.cos(az);
      // Higher hairline in front so forehead & curtain part stay open; deeper nape in back!
      const maxPolar = isFront > 0 ? lerp(1.06, 1.52, 1 - isFront) : lerp(1.52, 2.08, -isFront);
      const polar = Math.max(0.05, vT * maxPolar);
      const sinP = Math.sin(polar);
      const cosP = Math.cos(polar);

      const rz = isFront >= 0 ? skullRzFront : skullRzBack;
      const lift = 1.4 + vT * 1.2;
      const x = Math.sin(az) * sinP * (skullRx + lift);
      const y = skullCenterY + cosP * (crownY - skullCenterY + 1.8);
      const z = skullCenterZ + Math.cos(az) * sinP * (rz + lift);
      const col = copperColor(vT * 0.25, false, 0.78);
      ring.push(hb.addV(x, y, z, col, 0, 0));
    }
    capRings.push(ring);
  }
  for (let r = 0; r < capRows; r++) {
    hb.bridgeRings(capRings[r], capRings[r + 1], true, r);
  }

  // -------------------------------------------------------------------------
  // LAYER 2: PARTED LONG CURTAIN BANGS (framing temples & cheekbones, open center)
  // -------------------------------------------------------------------------
  const partX = 4.2; // Natural off-center right-side part
  const partY = crownY + 2.0;
  const partZ = skullCenterZ + 11.5;

  const curtainSpecs: Array<{
    side: 1 | -1;
    idx: number;
    endX: number;
    endY: number;
    endZ: number;
    width: number;
    wave: number;
  }> = [
    // Left curtain sweep (+X, sweeping away from part over left temple & cheekbone)
    { side: 1, idx: 0, endX: 25.5, endY: -22, endZ: 17.5, width: 4.8, wave: 2.2 },
    { side: 1, idx: 1, endX: 28.5, endY: -34, endZ: 13.0, width: 5.2, wave: 2.8 },
    { side: 1, idx: 2, endX: 29.5, endY: -44, endZ: 7.5, width: 4.8, wave: 2.4 },
    { side: 1, idx: 3, endX: 22.0, endY: -12, endZ: 21.5, width: 3.4, wave: 1.5 },
    // Right curtain sweep (-X, fuller asymmetrical arch across right forehead & cheek)
    { side: -1, idx: 0, endX: -24.0, endY: -19, endZ: 18.5, width: 5.0, wave: -2.4 },
    { side: -1, idx: 1, endX: -27.8, endY: -32, endZ: 14.0, width: 5.4, wave: -3.0 },
    { side: -1, idx: 2, endX: -29.2, endY: -44, endZ: 8.2, width: 4.8, wave: -2.5 },
    { side: -1, idx: 3, endX: -20.5, endY: -10, endZ: 22.2, width: 3.6, wave: -1.6 },
  ];

  for (let si = 0; si < curtainSpecs.length; si++) {
    const sp = curtainSpecs[si];
    const root: Vec3 = [
      partX + sp.side * (1.2 + sp.idx * 1.1),
      partY - sp.idx * 0.6,
      partZ - sp.idx * 1.4,
    ];
    const p1: Vec3 = [
      sp.side * (11.5 + sp.idx * 2.2),
      crownY - 6.5 - sp.idx * 1.2,
      skullCenterZ + skullRzFront + 3.4 - sp.idx * 0.9,
    ];
    const p2: Vec3 = [
      sp.endX * 0.86 + sp.wave * 0.5,
      lerp(crownY - 12, sp.endY, 0.52),
      sp.endZ + 3.2,
    ];
    const p3: Vec3 = [
      sp.endX + sp.wave * 0.35,
      lerp(crownY - 12, sp.endY, 0.82),
      sp.endZ + 1.2,
    ];
    const tip: Vec3 = [sp.endX, sp.endY, sp.endZ];
    const curve = sampleCatmullRom([root, p1, p2, p3, tip], 3);
    hb.addSculptedHairLock(
      curve,
      sp.width,
      2.3,
      (t, isRidge) => copperColor(t * 0.85, isRidge, 1.0),
      2.4,
      si * 0.9,
      [0, skullCenterY, skullCenterZ]
    );
  }

  // -------------------------------------------------------------------------
  // LAYER 3: TWO SIGNATURE WAVY SHOULDER STRANDS (draping forward over clavicles!)
  // -------------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    for (let sub = 0; sub < 2; sub++) {
      const off = sub * 2.6;
      const pts = sampleCatmullRom(
        [
          [side * (23.5 + off * 0.4), skullCenterY + 6, skullCenterZ + 4 - sub * 3],
          [side * (28.5 + off * 0.5), -24, 5 - sub * 2],
          [side * (26.5 + off * 0.5), -54, 12.5 - sub * 1.5],
          [side * (22.0 + off * 0.6), -84, 21.5 - sub * 1.0],
          [side * (25.2 + off * 0.5), -110, 22.8 - sub * 1.5],
          [side * (21.0 + off * 0.4), -134 - sub * 8, 20.5 - sub * 1.2],
        ],
        4
      );
      hb.addSculptedHairLock(
        pts,
        sub === 0 ? 4.4 : 3.2,
        2.1,
        (t, isRidge) => copperColor(t, isRidge, sub === 0 ? 1.02 : 0.92),
        4.2,
        side * 1.3 + sub * 1.7,
        [0, -70, 0]
      );
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 4: SWEPT-BACK HALF-UP CROWN GATHER -> HIGH MESSY PONYTAIL TIE
  // -------------------------------------------------------------------------
  const tiePt: Vec3 = [0, crownY - 16.5, skullCenterZ - skullRzBack - 5.2];

  // 10 taut crown locks sweeping from upper temples & crown into the tie point
  for (let i = 0; i < 10; i++) {
    const u = (i / 9) * 2 - 1; // -1..1
    const az = u * 1.35; // temples across crown
    const startX = Math.sin(az) * (skullRx + 2.2);
    const startY = crownY - 4.0 - Math.abs(u) * 8.5;
    const startZ = skullCenterZ + Math.cos(az) * 14.0 - 4.0;
    const midX = startX * 0.65;
    const midY = lerp(startY, tiePt[1], 0.48) + 3.2;
    const midZ = lerp(startZ, tiePt[2], 0.52) - 4.5;
    const preTie: Vec3 = [u * 4.2, tiePt[1] + 0.6, tiePt[2] + 3.5];
    const pts = sampleCatmullRom([[startX, startY, startZ], [midX, midY, midZ], preTie, [u * 2.4, tiePt[1], tiePt[2]]], 3);
    hb.addSculptedHairLock(
      pts,
      4.4,
      2.0,
      (t, isRidge) => copperColor(t * 0.42, isRidge, 0.96),
      0.5,
      i * 0.6,
      [0, skullCenterY, skullCenterZ]
    );
  }

  // -------------------------------------------------------------------------
  // LAYER 5: HIGH MESSY HALF-UP PONYTAIL CASCADE (14 lush S-wavy locks!)
  // -------------------------------------------------------------------------
  const ponyCount = 14;
  for (let i = 0; i < ponyCount; i++) {
    const u = (i / (ponyCount - 1)) * 2 - 1; // -1..1 fan width
    const isOuter = i % 2 === 0;
    const spreadX = u * (isOuter ? 28.0 : 21.0);
    const lenDrop = isOuter ? 158 + Math.cos(u * 2.2) * 18 : 140 + Math.sin(i * 1.7) * 14;
    const archOutZ = isOuter ? -22.5 - Math.cos(u * 1.5) * 6.5 : -15.5;
    const waveAmp = (isOuter ? 6.5 : 4.8) * (i % 3 === 0 ? 1 : -1);
    const waveFreq = 1.9 + (i % 4) * 0.35;

    const ctrl: Vec3[] = [];
    const ctrlSteps = 7;
    for (let k = 0; k <= ctrlSteps; k++) {
      const s = k / ctrlSteps;
      const archY = Math.sin(s * Math.PI * 0.62) * (isOuter ? 13.5 : 8.5) * (1 - s);
      const y = tiePt[1] + archY - Math.pow(s, 1.12) * lenDrop;
      const fanX = spreadX * smoothstep(0.0, 0.55, s) + Math.sin(s * Math.PI * waveFreq + i) * waveAmp * s;
      // Clear shoulder blades cleanly in -Z, curving softly back as it falls to mid-back
      const backClearZ =
        tiePt[2] +
        archOutZ * Math.sin(Math.min(1, s * 1.35) * Math.PI * 0.5) +
        Math.cos(s * Math.PI * waveFreq + i * 0.8) * 3.8 * s;
      ctrl.push([fanX, y, backClearZ]);
    }
    const curve = sampleCatmullRom(ctrl, 3);
    hb.addSculptedHairLock(
      curve,
      isOuter ? 6.0 : 5.2,
      isOuter ? 2.8 : 2.2,
      (t, isRidge) => copperColor(0.18 + t * 0.82, isRidge, isOuter ? 1.04 : 0.86),
      isOuter ? 6.8 : 5.2,
      i * 0.85,
      [0, -70, -10]
    );
  }

  // -------------------------------------------------------------------------
  // LAYER 6: LONG LOOSE WAVY LOWER BACK HAIR (18 voluminous mid-back locks!)
  // -------------------------------------------------------------------------
  const backCount = 18;
  for (let i = 0; i < backCount; i++) {
    const u = (i / (backCount - 1)) * 2 - 1; // -1 (right side) .. 0 (center back) .. +1 (left side)
    const isOuter = i % 2 === 0;
    const az = Math.PI + u * 1.48; // wraps from behind ears around the entire back!
    const rootX = Math.sin(az) * (skullRx + (isOuter ? 2.6 : 0.6));
    const rootY = skullCenterY - 4.0 + Math.abs(u) * 6.0;
    const rootZ = skullCenterZ + Math.cos(az) * (skullRzBack + (isOuter ? 2.8 : 0.8));

    const targetY = -168 - Math.cos(u * 1.6) * 20 + (isOuter ? 0 : 10);
    const spreadOutX = rootX * (1.35 + Math.abs(u) * 0.35);
    const waveSign = i % 2 === 0 ? 1 : -1;

    const ctrl: Vec3[] = [];
    const ctrlSteps = 7;
    for (let k = 0; k <= ctrlSteps; k++) {
      const s = k / ctrlSteps;
      const y = lerp(rootY, targetY, s);
      // Drape smoothly around neck/shoulders without intersecting torso (-Z clearance!)
      const torsoClear = Math.sin(s * Math.PI) * (isOuter ? 10.5 : 5.5);
      const x =
        lerp(rootX, spreadOutX, smoothstep(0, 0.8, s)) +
        Math.sin(s * Math.PI * 2.4 + i * 0.9) * 5.2 * waveSign * s;
      const baseBackZ = lerp(rootZ, -25.5 - (1 - Math.abs(u)) * 12.0, smoothstep(0, 0.45, s));
      const z = baseBackZ - torsoClear + Math.cos(s * Math.PI * 2.2 + i) * 3.4 * s;
      ctrl.push([x, y, z]);
    }
    const curve = sampleCatmullRom(ctrl, 3);
    hb.addSculptedHairLock(
      curve,
      isOuter ? 6.6 : 6.0,
      isOuter ? 2.6 : 2.0,
      (t, isRidge) => copperColor(0.12 + t * 0.88, isRidge, isOuter ? 0.98 : 0.78),
      isOuter ? 5.8 : 4.2,
      i * 0.72 + 2.0,
      [0, -90, 0]
    );
  }

  // -------------------------------------------------------------------------
  // LAYER 7: LOOSE DYNAMIC FLYAWAY WISPS (Fortiche hand-painted silhouette)
  // -------------------------------------------------------------------------
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const isPonyWisp = i < 4;
    const pts = isPonyWisp
      ? sampleCatmullRom(
          [
            [side * (2 + i), tiePt[1] + 2, tiePt[2] - 2],
            [side * (16 + i * 3), tiePt[1] + 8 - i * 2, tiePt[2] - 18],
            [side * (26 + i * 4), tiePt[1] - 24 - i * 6, tiePt[2] - 24],
            [side * (22 + i * 3), tiePt[1] - 58 - i * 8, tiePt[2] - 20],
          ],
          3
        )
      : sampleCatmullRom(
          [
            [side * 24, crownY - 12, skullCenterZ + 8],
            [side * 31, -18, 12],
            [side * 34, -46, 8],
          ],
          3
        );
    hb.addSculptedHairLock(
      pts,
      2.2,
      1.2,
      (t, isRidge) => copperColor(0.35 + t * 0.65, isRidge, 1.08),
      8.2,
      i * 1.4,
      [0, -20, 0]
    );
  }

  // -------------------------------------------------------------------------
  // METALLIC BRASS BARRETTE / HAIR CLIP (at the half-up ponytail gather)
  // -------------------------------------------------------------------------
  const cb = new IndexedMeshBuilder();
  const brassBase: [number, number, number] = [218, 172, 74];
  const brassHi: [number, number, number] = [248, 214, 126];
  const brassDeep: [number, number, number] = [152, 110, 42];
  const clipW = 11.5;
  const clipH = 3.2;
  const clipD = 2.6;
  const clipSegs = 8;
  const clipRings: number[][] = [];
  for (let i = 0; i <= clipSegs; i++) {
    const u = (i / clipSegs) * 2 - 1; // -1..1
    const cx = u * clipW;
    // Slight curved arch wrapping around the half-up knot
    const archZ = tiePt[2] - 3.6 + u * u * 3.8;
    const taperH = clipH * (1 - 0.22 * u * u);
    const v0 = cb.addV(cx, tiePt[1] - taperH, archZ + clipD * 0.5, brassDeep);
    const v1 = cb.addV(cx, tiePt[1] - taperH * 0.72, archZ - clipD, brassBase);
    const v2 = cb.addV(cx, tiePt[1] + taperH * 0.72, archZ - clipD, brassHi);
    const v3 = cb.addV(cx, tiePt[1] + taperH, archZ + clipD * 0.5, brassDeep);
    clipRings.push([v0, v1, v2, v3]);
  }
  for (let i = 0; i < clipSegs; i++) {
    cb.bridgeRings(clipRings[i], clipRings[i + 1], true, i);
  }

  const hairPos = new Float32Array(hb.pos);
  const hairRestPos = new Float32Array(hb.pos);
  const hairIndices = new Uint32Array(hb.idx);
  const hairNorms = computeSmoothNormals(hairPos, hairIndices);
  const hairWireIndices = buildWireIndices(hairIndices);

  const clipPos = new Float32Array(cb.pos);
  const clipIndices = new Uint32Array(cb.idx);
  const clipNorms = computeSmoothNormals(clipPos, clipIndices);

  return {
    hairPos,
    hairRestPos,
    hairNorms,
    hairColors: new Float32Array(hb.col),
    hairMobility: new Float32Array(hb.mob),
    hairPhase: new Float32Array(hb.phase),
    hairIndices,
    hairWireIndices,
    hairVertCount: hb.pos.length / 3,
    clipPos,
    clipNorms,
    clipColors: new Float32Array(cb.col),
    clipIndices,
  };
}

export function stepMayaRedheadHair(
  hair: MayaHairMeshData,
  timeSec: number,
  motionAmount: number
): void {
  const amp = clamp(motionAmount, 0, 1);
  const rest = hair.hairRestPos;
  const pos = hair.hairPos;
  const mob = hair.hairMobility;
  const ph = hair.hairPhase;
  const V = hair.hairVertCount;
  for (let i = 0; i < V; i++) {
    const m = mob[i] * amp;
    const i3 = i * 3;
    if (m <= 0.0005) {
      pos[i3] = rest[i3];
      pos[i3 + 1] = rest[i3 + 1];
      pos[i3 + 2] = rest[i3 + 2];
      continue;
    }
    const p = ph[i];
    const swayX = Math.sin(timeSec * 1.45 + p) * m * 0.55 + Math.sin(timeSec * 2.6 + p * 1.7) * m * 0.18;
    const swayY = Math.cos(timeSec * 1.15 + p * 0.8) * m * 0.14;
    const swayZ = Math.cos(timeSec * 1.35 + p * 1.3) * m * 0.42;
    pos[i3] = rest[i3] + swayX;
    pos[i3 + 1] = rest[i3 + 1] + swayY;
    pos[i3 + 2] = rest[i3 + 2] + swayZ;
  }
}

// ============================================================================
// 6. MAYA URBAN ADVENTURER OUTFIT (MOSS JACKET, CREAM TANK, CARGO, BELT, BOOTS)
// ============================================================================

export interface MayaOutfitMeshBundle {
  fabricPos: Float32Array;
  fabricNorms: Float32Array;
  fabricColors: Float32Array;
  fabricIndices: Uint32Array;
  leatherPos: Float32Array;
  leatherNorms: Float32Array;
  leatherColors: Float32Array;
  leatherIndices: Uint32Array;
  metalPos: Float32Array;
  metalNorms: Float32Array;
  metalColors: Float32Array;
  metalIndices: Uint32Array;
}

interface PolarEnv {
  cx: number;
  cz: number;
  rx: number;
  rzFront: number;
  rzBack: number;
}

function sampleBodyBand(
  head: ProceduralHeadResult,
  yTarget: number,
  halfBand = 12,
  maxAbsX = 48
): PolarEnv {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cnt = 0;
  for (const v of head.verts) {
    if (Math.abs(v.y - yTarget) > halfBand) continue;
    if (Math.abs(v.x) > maxAbsX) continue;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    cnt++;
  }
  if (cnt < 6) {
    return { cx: 0, cz: -4, rx: 22, rzFront: 16, rzBack: 16 };
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  return {
    cx,
    cz,
    rx: Math.max(10, (maxX - minX) * 0.5),
    rzFront: Math.max(10, maxZ - cz),
    rzBack: Math.max(10, cz - minZ),
  };
}

function sampleLegBand(
  head: ProceduralHeadResult,
  side: 1 | -1,
  yTarget: number,
  halfBand = 12
): PolarEnv {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cnt = 0;
  for (const v of head.verts) {
    if (Math.abs(v.y - yTarget) > halfBand) continue;
    if (side > 0 ? v.x < 1.2 || v.x > 46 : v.x > -1.2 || v.x < -46) continue;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    cnt++;
  }
  if (cnt < 5) {
    return { cx: side * 14, cz: -4, rx: 11, rzFront: 12, rzBack: 12 };
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  return {
    cx,
    cz,
    rx: Math.max(6.2, (maxX - minX) * 0.5),
    rzFront: Math.max(6.5, maxZ - cz),
    rzBack: Math.max(6.5, cz - minZ),
  };
}

function evalEnvRingPt(env: PolarEnv, theta: number, padX: number, padZ: number): [number, number] {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const x = env.cx + s * (env.rx + padX);
  const rz = c >= 0 ? env.rzFront + padZ : env.rzBack + padZ;
  const z = env.cz + c * rz;
  return [x, z];
}

function addBoxBevel(
  b: IndexedMeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  rgb: [number, number, number],
  deepRgb: [number, number, number]
): void {
  const ringPts: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const r0 = ringPts.map(([sx, sy]) => b.addV(cx + sx * rx, cy + sy * ry, cz - rz, deepRgb));
  const r1 = ringPts.map(([sx, sy]) => b.addV(cx + sx * rx * 0.94, cy + sy * ry * 0.94, cz + rz, rgb));
  b.bridgeRings(r0, r1, true, 0);
  // Front & back caps
  b.idx.push(r1[0], r1[1], r1[2], r1[0], r1[2], r1[3]);
  b.idx.push(r0[2], r0[1], r0[0], r0[3], r0[2], r0[0]);
}

function addBrassButton(
  mb: IndexedMeshBuilder,
  x: number,
  y: number,
  z: number,
  radius: number,
  normal: Vec3
): void {
  const n = norm3(normal);
  const ref: Vec3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const tx = norm3(cross3(ref, n));
  const ty = norm3(cross3(n, tx));
  const brass: [number, number, number] = [224, 178, 82];
  const brassHi: [number, number, number] = [250, 222, 140];
  const brassDeep: [number, number, number] = [152, 114, 46];
  const segs = 8;
  const baseRing: number[] = [];
  const capRing: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const offX = (tx[0] * ca + ty[0] * sa) * radius;
    const offY = (tx[1] * ca + ty[1] * sa) * radius;
    const offZ = (tx[2] * ca + ty[2] * sa) * radius;
    baseRing.push(mb.addV(x + offX, y + offY, z + offZ, brassDeep));
    capRing.push(
      mb.addV(
        x + offX * 0.78 + n[0] * radius * 0.55,
        y + offY * 0.78 + n[1] * radius * 0.55,
        z + offZ * 0.78 + n[2] * radius * 0.55,
        brass
      )
    );
  }
  mb.bridgeRings(baseRing, capRing, true, 0);
  const center = mb.addV(x + n[0] * radius * 0.72, y + n[1] * radius * 0.72, z + n[2] * radius * 0.72, brassHi);
  for (let i = 0; i < segs; i++) {
    mb.idx.push(center, capRing[i], capRing[(i + 1) % segs]);
  }
}

export function buildMayaUrbanOutfit(
  head: ProceduralHeadResult
): MayaOutfitMeshBundle {
  const fb = new IndexedMeshBuilder(); // Fabric: Moss Jacket + Cream Tank + Charcoal Cargo Pants
  const lb = new IndexedMeshBuilder(); // Leather: Brown Belt + Dark-Brown Combat Boots
  const mb = new IndexedMeshBuilder(); // Brass Metal: Belt Buckle + Jacket Snaps + Pocket Rivets

  // Measure live body vertical anchors (works seamlessly with Maya's sculpted ~7-head stretch!)
  let floorY = Infinity;
  for (const v of head.verts) {
    if (v.y < floorY) floorY = v.y;
  }
  if (!Number.isFinite(floorY)) floorY = -444;

  // Locate actual upper-arm & forearm bone centers per side directly from head.triZones!
  const armJoint = (zone: HeadZone, side: 1 | -1): Vec3 | null => {
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let fi = 0; fi < head.tris.length; fi++) {
      if (head.triZones[fi] !== zone) continue;
      for (const vi of head.tris[fi]) {
        const v = head.verts[vi];
        if (side > 0 ? v.x < 12 : v.x > -12) continue;
        sx += v.x;
        sy += v.y;
        sz += v.z;
        cnt++;
      }
    }
    return cnt > 0 ? [sx / cnt, sy / cnt, sz / cnt] : null;
  };

  // Color palette matching Maya prompt verbatim:
  const creamTank: [number, number, number] = [242, 232, 214];
  const creamShade: [number, number, number] = [208, 194, 174];
  const mossOuter: [number, number, number] = [78, 102, 70];
  const mossLight: [number, number, number] = [98, 124, 88];
  const mossDeep: [number, number, number] = [48, 66, 44];
  const cargoOuter: [number, number, number] = [60, 66, 76];
  const cargoLight: [number, number, number] = [76, 84, 96];
  const cargoDeep: [number, number, number] = [38, 42, 50];
  const leatherBelt: [number, number, number] = [116, 68, 38];
  const leatherBeltDeep: [number, number, number] = [78, 44, 24];
  const bootLeather: [number, number, number] = [68, 40, 28];
  const bootDeep: [number, number, number] = [42, 24, 18];
  const bootSole: [number, number, number] = [28, 26, 28];
  const bootLace: [number, number, number] = [156, 108, 70];

  // -------------------------------------------------------------------------
  // 1. FITTED CREAM RIBBED TANK TOP (tucked cleanly into high-waist pants)
  // -------------------------------------------------------------------------
  const tankYs = [-74, -84, -96, -108, -120, -134, -146];
  const tankSegs = 28;
  const tankRings: number[][] = [];
  for (let ri = 0; ri < tankYs.length; ri++) {
    const yBase = tankYs[ri];
    const env = sampleBodyBand(head, yBase, 10, 42);
    const ring: number[] = [];
    for (let i = 0; i < tankSegs; i++) {
      const th = (i / tankSegs) * Math.PI * 2;
      const cosT = Math.cos(th); // +1 front, -1 back
      // Scoop neckline dip in front at top ring
      let y = yBase;
      if (ri === 0) {
        const frontDip = Math.max(0, cosT) * 9.5;
        const backDip = Math.max(0, -cosT) * 5.0;
        const strapLift = Math.pow(Math.abs(Math.sin(th)), 1.6) * 10.5;
        y = yBase - frontDip - backDip + strapLift;
      }
      const pad = 1.65 + (ri === 1 || ri === 2 ? 0.55 : 0);
      const [x, z] = evalEnvRingPt(env, th, pad, pad);
      // Subtle vertical ribbed-knit shading
      const rib = (i & 1) === 0 ? 1.0 : 0.94;
      const shade = rib * (0.90 + 0.10 * Math.max(0, cosT));
      const rgb: [number, number, number] = [
        lerp(creamShade[0], creamTank[0], shade),
        lerp(creamShade[1], creamTank[1], shade),
        lerp(creamShade[2], creamTank[2], shade),
      ];
      ring.push(fb.addV(x, y, z, rgb));
    }
    tankRings.push(ring);
  }
  for (let r = 0; r < tankRings.length - 1; r++) {
    fb.bridgeRings(tankRings[r], tankRings[r + 1], true, r);
  }

  // -------------------------------------------------------------------------
  // 2. OPEN CROPPED MOSS-GREEN JACKET (open V front + notched lapels + collar)
  // -------------------------------------------------------------------------
  const jackYs = [-62, -74, -88, -104, -118, -130];
  const jackSegs = 24; // Open arc from front-left (+opening) around back to front-right (-opening)
  const jackRings: number[][] = [];
  for (let ri = 0; ri < jackYs.length; ri++) {
    const yBase = jackYs[ri];
    const env = sampleBodyBand(head, yBase, 11, 46);
    const vT = ri / (jackYs.length - 1);
    // Open front gap widens softly from collar to bust, showing the cream tank cleanly!
    const openHalfAngle = lerp(0.32, 0.44, vT);
    const ring: number[] = [];
    for (let i = 0; i <= jackSegs; i++) {
      const u = i / jackSegs;
      const th = openHalfAngle + u * (Math.PI * 2 - openHalfAngle * 2);
      const padX = 4.4 + vT * 1.4;
      const padZ = 4.2 + vT * 1.3;
      const [x, z] = evalEnvRingPt(env, th, padX, padZ);
      // Slight stand-collar lift around back of neck on row 0
      const backCollarLift = ri === 0 ? Math.max(0, -Math.cos(th)) * 8.5 : 0;
      const foldWave = Math.sin(u * Math.PI * 6 + ri * 1.3) * 0.55;
      const isEdge = i <= 1 || i >= jackSegs - 1;
      const col: [number, number, number] = isEdge
        ? mossLight
        : ri === jackYs.length - 1
        ? mossDeep
        : [
            mossOuter[0] + foldWave * 8,
            mossOuter[1] + foldWave * 10,
            mossOuter[2] + foldWave * 7,
          ];
      ring.push(fb.addV(x, yBase + backCollarLift, z, col));
    }
    jackRings.push(ring);
  }
  for (let r = 0; r < jackRings.length - 1; r++) {
    fb.bridgeRings(jackRings[r], jackRings[r + 1], false, r);
  }

  // Sculpted Folded Notched Lapels on left & right front edges + Brass Snap Buttons
  for (const side of [-1, 1] as const) {
    const lapelPts: Array<[number, number, number]> = [
      [side * 12.5, -62, 12.5],
      [side * 18.5, -76, 17.5],
      [side * 20.5, -94, 22.0],
      [side * 17.2, -116, 19.2],
      [side * 15.8, -130, 17.6],
    ];
    const lapelInner: number[] = [];
    const lapelOuter: number[] = [];
    for (let i = 0; i < lapelPts.length; i++) {
      const [lx, ly, lz] = lapelPts[i];
      const flapW = i === 1 ? 6.8 : i === 2 ? 5.6 : 3.6;
      lapelInner.push(fb.addV(lx, ly, lz, mossDeep));
      lapelOuter.push(fb.addV(lx + side * flapW, ly + (i === 1 ? 2.2 : 0), lz + 2.2, mossLight));
    }
    fb.bridgeRings(
      side > 0 ? lapelInner : lapelOuter,
      side > 0 ? lapelOuter : lapelInner,
      false,
      0
    );

    // Metallic brass snap buttons along lapel & hem
    addBrassButton(mb, side * 19.0, -82, 20.8, 1.45, [side * 0.25, 0.1, 0.95]);
    addBrassButton(mb, side * 17.4, -124, 19.6, 1.45, [side * 0.2, 0, 0.98]);

    // Shoulder Epaulette Tab + Brass Stud
    const epIn: number[] = [
      fb.addV(side * 15.0, -56.5, -5.5, mossLight),
      fb.addV(side * 15.0, -56.5, 2.5, mossLight),
    ];
    const epOut: number[] = [
      fb.addV(side * 31.0, -61.5, -6.5, mossDeep),
      fb.addV(side * 31.0, -61.5, 1.8, mossDeep),
    ];
    fb.bridgeRings(side > 0 ? epIn : epOut, side > 0 ? epOut : epIn, false, 0);
    addBrassButton(mb, side * 17.5, -55.8, -1.5, 1.25, [0, 1, 0.1]);
  }

  // -------------------------------------------------------------------------
  // 3. ROLLED-UP MOSS JACKET SLEEVES WITH FOLDED MID-FOREARM CUFFS
  // -------------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const sh = armJoint('shoulder', side) || [side * 34, -72, -5];
    const ua = armJoint('upperArm', side) || [side * 58, -108, -5];
    const el = armJoint('elbow', side) || [side * 76, -138, -6];
    const fa = armJoint('forearm', side) || [side * 96, -170, -2];

    // Sleeve runs from shoulder cap -> upper arm -> elbow -> mid-forearm (rolled cuff!)
    const midForearm: Vec3 = [
      lerp(el[0], fa[0], 0.52),
      lerp(el[1], fa[1], 0.52),
      lerp(el[2], fa[2], 0.52),
    ];
    const spine = sampleCatmullRom(
      [
        [sh[0] * 0.92, sh[1] - 4, sh[2]],
        ua,
        el,
        midForearm,
      ],
      3
    );

    const sleeveSegs = 16;
    const sleeveRings: number[][] = [];
    for (let si = 0; si < spine.length; si++) {
      const t = si / (spine.length - 1);
      const p = spine[si];
      const prev = spine[Math.max(0, si - 1)];
      const next = spine[Math.min(spine.length - 1, si + 1)];
      const tang = norm3(sub3(next, prev));
      const upRef: Vec3 = [0, 0, 1];
      const b1 = norm3(cross3(tang, upRef));
      const b2 = norm3(cross3(tang, b1));

      // Natural jacket sleeve drape + thick rolled-up cuff bulge at end!
      const isCuff = t > 0.80;
      const baseR = lerp(14.5, 10.6, t) + (isCuff ? 2.6 * Math.sin(((t - 0.80) / 0.20) * Math.PI) : 0);
      const ring: number[] = [];
      for (let i = 0; i < sleeveSegs; i++) {
        const a = (i / sleeveSegs) * Math.PI * 2;
        const crease = Math.sin(a * 3 + si * 1.4) * (isCuff ? 0.65 : 0.45);
        const rad = baseR + crease;
        const vx = p[0] + (b1[0] * Math.cos(a) + b2[0] * Math.sin(a)) * rad;
        const vy = p[1] + (b1[1] * Math.cos(a) + b2[1] * Math.sin(a)) * rad;
        const vz = p[2] + (b1[2] * Math.cos(a) + b2[2] * Math.sin(a)) * rad;
        const col = isCuff ? mossLight : si % 2 === 0 ? mossOuter : mossDeep;
        ring.push(fb.addV(vx, vy, vz, col));
      }
      sleeveRings.push(ring);
    }
    for (let r = 0; r < sleeveRings.length - 1; r++) {
      fb.bridgeRings(sleeveRings[r], sleeveRings[r + 1], true, r);
    }
  }

  // -------------------------------------------------------------------------
  // 4. HIGH-WAIST CHARCOAL CARGO PANTS + 3D BELLOWS POCKETS + BROWN BELT
  // -------------------------------------------------------------------------
  // A. High Waist & Hip Pelvis Block (y = -132 down to -216)
  const waistYs = [-132, -144, -158, -174, -194, -214];
  const waistSegs = 28;
  const waistRings: number[][] = [];
  for (let ri = 0; ri < waistYs.length; ri++) {
    const y = waistYs[ri];
    const env = sampleBodyBand(head, y, 12, 46);
    const pad = ri === 0 ? 2.4 : lerp(2.8, 3.6, ri / (waistYs.length - 1));
    const ring: number[] = [];
    for (let i = 0; i < waistSegs; i++) {
      const th = (i / waistSegs) * Math.PI * 2;
      const [x, z] = evalEnvRingPt(env, th, pad, pad);
      const col = ri === 0 ? cargoDeep : ri === 1 ? cargoLight : cargoOuter;
      ring.push(fb.addV(x, y, z, col));
    }
    waistRings.push(ring);
  }
  for (let r = 0; r < waistRings.length - 1; r++) {
    fb.bridgeRings(waistRings[r], waistRings[r + 1], true, r);
  }

  // B. Cargo Pant Legs (relaxed athletic thigh -> knee folds -> tucked into boots at y = floorY + 62)
  const bootTopY = floorY + 64;
  const legYs = [
    -204,
    -226,
    -252,
    -280,
    -306,
    -324,
    -348,
    bootTopY + 12,
    bootTopY - 4,
  ];
  const legSegs = 20;
  for (const side of [-1, 1] as const) {
    const legRings: number[][] = [];
    for (let ri = 0; ri < legYs.length; ri++) {
      const y = legYs[ri];
      const env = sampleLegBand(head, side, y, 12);
      const t = ri / (legYs.length - 1);
      // Relaxed cargo drape in thigh/knee, tapering neatly into boot collar
      const cargoPad = t < 0.72 ? lerp(4.2, 5.2, Math.sin(t * Math.PI)) : lerp(4.2, 2.2, (t - 0.72) / 0.28);
      const ring: number[] = [];
      for (let i = 0; i < legSegs; i++) {
        const th = (i / legSegs) * Math.PI * 2;
        const fold = Math.sin(th * 3 + ri * 1.7) * (ri === 4 || ri === 5 ? 0.9 : 0.45);
        const [x, z] = evalEnvRingPt(env, th, cargoPad + fold, cargoPad + fold);
        const isKneeFold = ri === 4 || ri === 5;
        const col = isKneeFold ? cargoDeep : ri % 2 === 0 ? cargoOuter : cargoLight;
        ring.push(fb.addV(x, y, z, col));
      }
      legRings.push(ring);
    }
    for (let r = 0; r < legRings.length - 1; r++) {
      fb.bridgeRings(legRings[r], legRings[r + 1], true, r);
    }

    // C. Sculpted 3D Bellows Cargo Pocket + Flap + Brass Snap on Outer Thigh!
    const pEnv = sampleLegBand(head, side, -250, 14);
    const px = pEnv.cx + side * (pEnv.rx + 5.8);
    const py = -250;
    const pz = pEnv.cz - 1.5;
    addBoxBevel(fb, px, py, pz, 3.2, 13.5, 9.2, cargoLight, cargoDeep);
    // Overhanging beveled pocket flap
    addBoxBevel(fb, px + side * 1.4, py + 10.5, pz, 2.6, 4.2, 9.8, cargoOuter, cargoDeep);
    // Brass snap stud on cargo pocket flap
    addBrassButton(mb, px + side * 4.0, py + 9.2, pz, 1.35, [side, 0, 0]);
  }

  // D. BROWN LEATHER BELT + BELT LOOPS + METALLIC BRASS BUCKLE (at high waist y = -139)
  const beltEnv = sampleBodyBand(head, -139, 10, 44);
  const beltSegs = 28;
  const beltTop: number[] = [];
  const beltBot: number[] = [];
  for (let i = 0; i < beltSegs; i++) {
    const th = (i / beltSegs) * Math.PI * 2;
    const [x, z] = evalEnvRingPt(beltEnv, th, 3.8, 3.8);
    beltTop.push(lb.addV(x, -134.8, z, leatherBelt));
    beltBot.push(lb.addV(x, -143.2, z, leatherBeltDeep));
  }
  lb.bridgeRings(beltTop, beltBot, true, 0);

  // Sculpted Metallic Brass Buckle Frame + Center Prong at front waist
  const buckZ = beltEnv.cz + beltEnv.rzFront + 4.8;
  const buckY = -139.0;
  const brassHi: [number, number, number] = [246, 208, 114];
  const brassDeep: [number, number, number] = [156, 116, 44];
  // Top, bottom, left, right buckle bars + prong
  addBoxBevel(mb, 0, buckY + 4.4, buckZ, 6.2, 1.25, 1.2, brassHi, brassDeep);
  addBoxBevel(mb, 0, buckY - 4.4, buckZ, 6.2, 1.25, 1.2, brassHi, brassDeep);
  addBoxBevel(mb, -5.4, buckY, buckZ, 1.25, 4.8, 1.2, brassHi, brassDeep);
  addBoxBevel(mb, 5.4, buckY, buckZ, 1.25, 4.8, 1.2, brassHi, brassDeep);
  addBoxBevel(mb, 0.5, buckY, buckZ + 0.6, 3.6, 0.75, 0.65, brassHi, brassDeep);

  // -------------------------------------------------------------------------
  // 5. DARK-BROWN LACE-UP COMBAT BOOTS (GROUNDED LUG SOLE + HEEL + LACES)
  // -------------------------------------------------------------------------
  for (const side of [-1, 1] as const) {
    const ankleEnv = sampleLegBand(head, side, floorY + 42, 14);
    const footCx = ankleEnv.cx;
    const footCz = ankleEnv.cz;

    // A. Boot Shaft (ankle collar down to midfoot vamp)
    const shaftYs = [bootTopY, floorY + 44, floorY + 26, floorY + 13];
    const shaftSegs = 18;
    const shaftRings: number[][] = [];
    for (let ri = 0; ri < shaftYs.length; ri++) {
      const y = shaftYs[ri];
      const env = sampleLegBand(head, side, y, 12);
      const t = ri / (shaftYs.length - 1);
      const padX = lerp(3.4, 3.8, t);
      const padZ = lerp(3.4, 5.2, t);
      const ring: number[] = [];
      for (let i = 0; i < shaftSegs; i++) {
        const th = (i / shaftSegs) * Math.PI * 2;
        const frontToeStretch = ri >= 2 && Math.cos(th) > 0 ? Math.cos(th) * (ri === 3 ? 16.5 : 6.5) : 0;
        const [x, z0] = evalEnvRingPt(env, th, padX, padZ);
        const z = z0 + frontToeStretch;
        const col = ri === 0 ? bootDeep : bootLeather;
        ring.push(lb.addV(x, y, z, col));
      }
      shaftRings.push(ring);
    }
    for (let r = 0; r < shaftRings.length - 1; r++) {
      lb.bridgeRings(shaftRings[r], shaftRings[r + 1], true, r);
    }

    // B. Grounded Thick Lugged Sole & Stacked Heel sitting flush on floorY!
    const soleSegs = 18;
    const soleTop: number[] = [];
    const soleMid: number[] = [];
    const soleBot: number[] = [];
    for (let i = 0; i < soleSegs; i++) {
      const th = (i / soleSegs) * Math.PI * 2;
      const sx = Math.sin(th);
      const cz = Math.cos(th);
      const rx = 12.2 + (cz > 0 ? 1.4 : -0.6);
      const rz = cz >= 0 ? 29.5 : 14.2;
      const x = footCx + sx * rx;
      const z = footCz + cz * rz;
      const lugWave = (i & 1) === 0 ? 0.6 : -0.5;
      soleTop.push(lb.addV(x, floorY + 13.0, z, bootLeather));
      soleMid.push(lb.addV(x + sx * 0.9, floorY + 6.5, z + cz * 0.9, bootSole));
      soleBot.push(lb.addV(x + sx * 1.1, floorY + Math.max(0, lugWave), z + cz * 1.1, bootSole));
    }
    lb.bridgeRings(soleTop, soleMid, true, 0);
    lb.bridgeRings(soleMid, soleBot, true, 1);

    // Cap bottom sole & sculpted toe dome
    const botCenter = lb.addV(footCx, floorY, footCz + 6, bootSole);
    for (let i = 0; i < soleSegs; i++) {
      lb.idx.push(botCenter, soleBot[(i + 1) % soleSegs], soleBot[i]);
    }
    const toeCapCenter = lb.addV(footCx, floorY + 14.5, footCz + 18.5, bootLeather);
    for (let i = 0; i < soleSegs; i++) {
      lb.idx.push(toeCapCenter, soleTop[i], soleTop[(i + 1) % soleSegs]);
    }

    // C. Criss-Cross Boot Laces & Brass Eyelets along the front vamp!
    const laceCount = 5;
    for (let li = 0; li < laceCount; li++) {
      const ly = lerp(floorY + 21, bootTopY - 7, li / (laceCount - 1));
      const lz = footCz + lerp(19.5, 11.2, li / (laceCount - 1));
      const lw = 4.6;
      // Cross bar X-strap
      addBoxBevel(lb, footCx, ly, lz + 0.6, lw, 0.85, 0.75, bootLace, bootDeep);
      // Brass eyelets on left & right of tongue
      addBrassButton(mb, footCx - lw, ly, lz, 0.9, [-0.3, 0.1, 0.95]);
      addBrassButton(mb, footCx + lw, ly, lz, 0.9, [0.3, 0.1, 0.95]);
    }
  }

  const fabricPos = new Float32Array(fb.pos);
  const fabricIndices = new Uint32Array(fb.idx);
  const fabricNorms = computeSmoothNormals(fabricPos, fabricIndices);

  const leatherPos = new Float32Array(lb.pos);
  const leatherIndices = new Uint32Array(lb.idx);
  const leatherNorms = computeSmoothNormals(leatherPos, leatherIndices);

  const metalPos = new Float32Array(mb.pos);
  const metalIndices = new Uint32Array(mb.idx);
  const metalNorms = computeSmoothNormals(metalPos, metalIndices);

  return {
    fabricPos,
    fabricNorms,
    fabricColors: new Float32Array(fb.col),
    fabricIndices,
    leatherPos,
    leatherNorms,
    leatherColors: new Float32Array(lb.col),
    leatherIndices,
    metalPos,
    metalNorms,
    metalColors: new Float32Array(mb.col),
    metalIndices,
  };
}
