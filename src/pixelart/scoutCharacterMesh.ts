import * as THREE from 'three';
import { applyMorphsAndAction, clamp, lerp, smoothstep } from '../engine/deform';
import { extractHeadHairFitMap, type HeadHairFitMap, type Pt3 } from '../engine/headHairFitMap';
import type { ActionType, FaceSideEyeRig, MeshShell, MorphState } from '../engine/types';
import { DEFAULT_FACE_POSE, DEFAULT_HAND_POSE } from '../engine/handRig';
import { recomputeShellNormalsAndCenters } from '../engine/meshEngine';
import {
  buildLowPolyPlanarFaceBust,
  drawLowPolyFaceFeaturesCanvas,
} from '../engine/lowPolyFaceBuilder';
import { buildMaleScoutShell } from './maleBodyRebuild';
import {
  type ActionPoseAngles,
  type FaceExpressionId,
  type LeviActionFrame,
  ScoutBoneRig,
  type VertexBoneSkin,
} from './scoutActionRig';
import {
  type ActionVFXBundle,
  buildActionVFXBundle,
  buildCleanCroppedJacket,
  buildCleanHarnessStraps,
  buildCleanODMBladeGeometry,
  buildCleanWaistSash,
  buildPrincessBootsMesh,
  buildPrincessCrownGeometry,
  buildPrincessGownMesh,
  buildQuadBlusaMesh,
  buildQuadMoletomMesh,
  buildQuadSneakersMesh,
  type CleanMeshGeometryData,
  drawProceduralPrincessGownPattern,
  type PrincessGownPatternOpts,
} from './cleanScoutGarments';

export type PixelHairStyleId = 'princessEliana' | 'levi' | 'hange' | 'chanel' | 'animeLong';
export type CharacterBodyType = 'male' | 'female' | 'quadMale' | 'quadFemale' | 'quadPixel';
export type OutfitThemeId = 'princess' | 'casual' | 'scout';

export const ALL_EXPRESSIONS: readonly FaceExpressionId[] = [
  'stoic',
  'happy',
  'sad',
  'battle',
  'surprised',
  'worried',
  'determined',
  'shy',
  'glance',
  'blink',
];

export interface ScoutOutfitOptions {
  bodyType: CharacterBodyType;
  inspectAnatomy: boolean;
  outfitTheme?: OutfitThemeId;
  showCape: boolean;
  showJacket: boolean;
  showHarness: boolean;
  showBlades: boolean;
  showBlusa?: boolean;
  showMoletom?: boolean;
  showSneakers?: boolean;
  showGown?: boolean;
  showCrown?: boolean;
  showBoots?: boolean;
  goldEmbroidery?: boolean;
  corsetLacing?: boolean;
  leatherBelt?: boolean;
  laceCuffs?: boolean;
  gownPatternOpts?: PrincessGownPatternOpts;
  texelDensity?: number; // 0 = smooth, 32..160 = 3D Surface Texel Splatting density
  hairColor?: string;
  gownColor?: string;
  showQuadWireframe?: boolean;
  showRigSkeleton?: boolean;
  hairStyle: PixelHairStyleId;
  expression: FaceExpressionId;
  windStrength: number; // 0..1
  windAngle: number; // radians
  capeColor: string;
  jacketColor: string;
  action: ActionType;
}

export const DEFAULT_SCOUT_OPTIONS: ScoutOutfitOptions = {
  bodyType: 'quadFemale',
  inspectAnatomy: false,
  outfitTheme: 'princess',
  showCape: true,
  showJacket: true,
  showHarness: true,
  showBlades: false,
  showBlusa: true,
  showMoletom: true,
  showSneakers: true,
  showGown: true,
  showCrown: true,
  showBoots: true,
  goldEmbroidery: true,
  corsetLacing: true,
  leatherBelt: true,
  laceCuffs: true,
  texelDensity: 64,
  hairColor: '#b82624',
  gownColor: '#a81c22',
  showQuadWireframe: false,
  showRigSkeleton: false,
  hairStyle: 'princessEliana',
  expression: 'stoic',
  windStrength: 0.35,
  windAngle: 0.28,
  capeColor: '#98181e',
  jacketColor: '#7d5030',
  action: 'idle',
};

function evaluateFreeStudioPose(action: ActionType, time: number): ActionPoseAngles {
  const breath = Math.sin(time * 2.4);
  const base: ActionPoseAngles = {
    rootX: 0,
    rootY: 0,
    rootZ: 0,
    rootRotX: 0,
    rootRotY: 0,
    rootRotZ: 0,
    spineX: 0,
    spineY: 0,
    spineZ: 0,
    chestX: breath * 0.015,
    chestY: 0,
    chestZ: 0,
    headX: breath * -0.01,
    headY: 0,
    headZ: 0,
    armLX: 0.05,
    armLY: 0.0,
    armLZ: -0.58,
    forearmLX: 0.16,
    forearmLY: 0.08,
    handLZ: 0.0,
    armRX: 0.05,
    armRY: 0.0,
    armRZ: 0.58,
    forearmRX: 0.16,
    forearmRY: -0.08,
    handRZ: 0.0,
    thighLX: 0.0,
    thighLZ: 0.04,
    shinLX: 0.03,
    thighRX: 0.0,
    thighRZ: -0.04,
    shinRX: 0.03,
  };

  if (action === 'armT') {
    base.armLZ = 0.02;
    base.armRZ = -0.02;
    base.forearmLX = 0.04;
    base.forearmRX = 0.04;
  } else if (action === 'clapFront') {
    // Classic Survey Corps "Shinzou wo Sasageyo" salute!
    base.chestX = -0.04;
    base.armRX = 1.05;
    base.armRY = -0.65;
    base.armRZ = 0.35;
    base.forearmRX = 1.45;
    base.forearmRY = -0.55;
    base.armLX = -0.24;
    base.armLY = 0.25;
    base.armLZ = -0.52;
    base.forearmLX = 0.85;
  } else if (action === 'walk') {
    const s = Math.sin(time * 4.4);
    const c = Math.cos(time * 4.4);
    base.rootY = Math.abs(c) * 4.5 - 2.0;
    base.spineY = -s * 0.08;
    base.chestY = -s * 0.12;
    base.headY = s * 0.10;
    base.thighLX = -s * 0.42;
    base.shinLX = Math.max(0.05, c * 0.55 + 0.18);
    base.thighRX = s * 0.42;
    base.shinRX = Math.max(0.05, -c * 0.55 + 0.18);
    base.armLX = s * 0.38;
    base.forearmLX = 0.28 + Math.max(0, s) * 0.24;
    base.armRX = -s * 0.38;
    base.forearmRX = 0.28 + Math.max(0, -s) * 0.24;
  }

  return base;
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function catmullRomPt(p0: Pt3, p1: Pt3, p2: Pt3, p3: Pt3, t: number): Pt3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

function sampleSmoothCurve(ctrl: Pt3[], samples: number): Pt3[] {
  if (ctrl.length < 2) return ctrl.slice();
  const out: Pt3[] = [];
  const segs = ctrl.length - 1;
  for (let i = 0; i < samples; i++) {
    const g = (i / (samples - 1)) * segs;
    const idx = Math.min(segs - 1, Math.floor(g));
    const lt = g - idx;
    const p0 = ctrl[Math.max(0, idx - 1)];
    const p1 = ctrl[idx];
    const p2 = ctrl[Math.min(segs, idx + 1)];
    const p3 = ctrl[Math.min(segs, idx + 2)];
    out.push(catmullRomPt(p0, p1, p2, p3, lt));
  }
  return out;
}

/**
 * Shallow-clones a MeshShell's mutable deformation buffers so the Pixel Art HD studio
 * can run `applyMorphsAndAction` independently without mutating the main studio's shell.
 */
function cloneWorkingShell(src: MeshShell): MeshShell {
  return {
    ...src,
    verts: src.verts.map((v) => ({ x: v.x, y: v.y, z: v.z, sym: v.sym })),
    vNorms: new Float32Array(src.vNorms),
    fNorms: new Float32Array(src.fNorms),
    fSmoothNorm: new Float32Array(src.fSmoothNorm),
    fCenters: new Float32Array(src.fCenters),
    vRebuildHeat: new Float32Array(src.vRebuildHeat.length),
  };
}

/**
 * Creates a crisp 256x256 Wings of Freedom Scout Regiment crest texture for the cloak back.
 */
function createWingsOfFreedomTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#181c22';
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S * 0.08);
    ctx.lineTo(S * 0.82, S * 0.16);
    ctx.lineTo(S * 0.82, S * 0.58);
    ctx.quadraticCurveTo(S * 0.82, S * 0.84, S * 0.5, S * 0.94);
    ctx.quadraticCurveTo(S * 0.18, S * 0.84, S * 0.18, S * 0.58);
    ctx.lineTo(S * 0.18, S * 0.16);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 6;
    ctx.strokeStyle = '#c9ab62';
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#1d3f6e';
    ctx.fillRect(0, 0, S * 0.5, S);
    ctx.fillStyle = '#ece8e0';
    ctx.fillRect(S * 0.5, 0, S * 0.5, S);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e2026';
    ctx.lineWidth = 3;
    for (let f = 0; f < 5; f++) {
      ctx.beginPath();
      const y0 = S * (0.24 + f * 0.11);
      ctx.moveTo(S * 0.48, y0);
      ctx.quadraticCurveTo(S * 0.25, y0 - 14, S * 0.21, y0 + 18);
      ctx.quadraticCurveTo(S * 0.36, y0 + 10, S * 0.48, y0 + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#183864';
    for (let f = 0; f < 5; f++) {
      ctx.beginPath();
      const y0 = S * (0.28 + f * 0.11);
      ctx.moveTo(S * 0.52, y0);
      ctx.quadraticCurveTo(S * 0.75, y0 - 14, S * 0.79, y0 + 18);
      ctx.quadraticCurveTo(S * 0.64, y0 + 10, S * 0.52, y0 + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp 256x256 Anime HD Pixel Eye texture (sclera, upper-lid shadow,
 * limbal ring, gradient iris, pupil, lower luminous arc, and crisp white specular catchlights)
 * mapped directly onto the custom polygonal socket-fitted corneal mesh (ZERO SphereGeometry!).
 */
function createAnimeEyeTexture(
  bodyType: CharacterBodyType,
  socketAspect: number,
  expression: FaceExpressionId = 'stoic',
  eyeSide: 1 | -1 = 1
): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const isMale = bodyType === 'male';
    const aspect = clamp(socketAspect, 1.15, 2.3);

    // Blink sprite-swap: clean warm eyelid skin + crisp curved dark-ink closed lash arc!
    if (expression === 'blink') {
      ctx.fillStyle = '#efc7ae';
      ctx.fillRect(0, 0, S, S);
      const lidGrad = ctx.createLinearGradient(0, 0, 0, S);
      lidGrad.addColorStop(0.0, 'rgba(136, 86, 74, 0.36)');
      lidGrad.addColorStop(0.55, 'rgba(239, 199, 174, 0.0)');
      lidGrad.addColorStop(1.0, 'rgba(156, 100, 88, 0.22)');
      ctx.fillStyle = lidGrad;
      ctx.fillRect(0, 0, S, S);

      ctx.strokeStyle = '#15101c';
      ctx.lineWidth = isMale ? 22 : 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(S * 0.04, S * 0.54);
      ctx.quadraticCurveTo(S * 0.5, S * 0.72, S * 0.96, S * 0.50);
      ctx.stroke();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.needsUpdate = true;
      return tex;
    }

    // 1. Clean bright anime sclera
    ctx.fillStyle = isMale ? '#f5f2ef' : '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // Subtle cool corner sclera shading for subtle orbital curvature
    const scleraGrad = ctx.createRadialGradient(S * 0.5, S * 0.54, S * 0.14, S * 0.5, S * 0.52, S * 0.56);
    scleraGrad.addColorStop(0, 'rgba(255,255,255,0)');
    scleraGrad.addColorStop(1, isMale ? 'rgba(165, 174, 188, 0.42)' : 'rgba(182, 192, 212, 0.32)');
    ctx.fillStyle = scleraGrad;
    ctx.fillRect(0, 0, S, S);

    // 2. Iris & Pupil (compensated by socketAspect so oval stays anatomically crisp!)
    const glanceShift = expression === 'glance' ? (eyeSide > 0 ? 0.15 : -0.15) : 0.0;
    const cx = S * (0.48 + glanceShift);
    const cy = S * (isMale ? 0.47 : 0.51);
    const battleTighten = expression === 'battle' ? 0.90 : 1.0;
    const irisRy = S * (isMale ? 0.37 : 0.44) * battleTighten;
    const irisRx = (irisRy / aspect) * (isMale ? 0.96 : 0.98);

    const irisGrad = ctx.createLinearGradient(cx, cy - irisRy, cx, cy + irisRy);
    if (isMale) {
      // Levi Ackerman cool steel-slate / blue-grey anime iris
      irisGrad.addColorStop(0.0, '#161e2b');
      irisGrad.addColorStop(0.32, '#2d4256');
      irisGrad.addColorStop(0.66, '#56748c');
      irisGrad.addColorStop(1.0, '#9cb8cb');
    } else {
      // Luminous emerald-teal female anime iris
      irisGrad.addColorStop(0.0, '#083238');
      irisGrad.addColorStop(0.36, '#157e76');
      irisGrad.addColorStop(0.74, '#4fd3c2');
      irisGrad.addColorStop(1.0, '#b6fcf0');
    }

    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle radial anime iris spokes
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisRx * 0.96, irisRy * 0.96, 0, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = isMale ? 'rgba(22, 30, 44, 0.28)' : 'rgba(8, 52, 58, 0.24)';
    ctx.lineWidth = 2.0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * irisRx * 0.32, cy + Math.sin(a) * irisRy * 0.32);
      ctx.lineTo(cx + Math.cos(a) * irisRx, cy + Math.sin(a) * irisRy);
      ctx.stroke();
    }

    // Crisp upper half dark shadow inside iris (classic anime depth)
    ctx.fillStyle = isMale ? 'rgba(18, 24, 36, 0.48)' : 'rgba(8, 42, 48, 0.34)';
    ctx.fillRect(0, 0, S, cy - irisRy * 0.08);

    // Lower luminous crescent highlight
    ctx.fillStyle = isMale ? 'rgba(196, 222, 238, 0.72)' : 'rgba(206, 255, 246, 0.88)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + irisRy * 0.48, irisRx * 0.56, irisRy * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep crisp pupil (tightens sharply in battle focus!)
    const pupilScale = expression === 'battle' ? 0.31 : isMale ? 0.40 : 0.38;
    ctx.fillStyle = '#0e121a';
    ctx.beginPath();
    ctx.ellipse(cx, cy - irisRy * 0.02, irisRx * pupilScale, irisRy * (pupilScale + 0.02), 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark limbal outer ring
    ctx.strokeStyle = isMale ? '#131824' : '#082930';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisRx - 2, irisRy - 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Upper-eyelid cast shadow across top of sclera & iris (deeper fierce shadow in battle!)
    const lidH = S * (expression === 'battle' ? 0.40 : isMale ? 0.34 : 0.22);
    const lidShadow = ctx.createLinearGradient(0, 0, 0, lidH);
    lidShadow.addColorStop(0.0, isMale ? 'rgba(22, 20, 32, 0.82)' : 'rgba(28, 22, 38, 0.56)');
    lidShadow.addColorStop(0.65, isMale ? 'rgba(54, 58, 78, 0.36)' : 'rgba(72, 78, 102, 0.22)');
    lidShadow.addColorStop(1.0, 'rgba(72, 78, 102, 0.0)');
    ctx.fillStyle = lidShadow;
    ctx.fillRect(0, 0, S, lidH);

    // 4. Crisp bright white anime specular pixel catchlights (drawn OVER lid shadow so eyes sparkle!)
    ctx.fillStyle = '#ffffff';
    if (isMale) {
      ctx.fillRect(cx - irisRx * 0.54, cy - irisRy * 0.30, irisRx * 0.34, irisRy * 0.24);
      ctx.fillRect(cx + irisRx * 0.30, cy + irisRy * 0.28, irisRx * 0.16, irisRy * 0.14);
    } else {
      ctx.beginPath();
      ctx.ellipse(cx - irisRx * 0.42, cy - irisRy * 0.34, irisRx * 0.26, irisRy * 0.22, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + irisRx * 0.36, cy + irisRy * 0.32, irisRx * 0.15, irisRy * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function createAnimeEyeMaterial(
  eyeTex: THREE.CanvasTexture,
  keyDirUniform: { value: THREE.Vector3 },
  sunsetWarmthUniform: { value: number }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uEyeTex: { value: eyeTex },
      uKeyDir: keyDirUniform,
      uSunsetWarmth: sunsetWarmthUniform,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uEyeTex;
      uniform vec3 uKeyDir;
      uniform float uSunsetWarmth;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        float ndl = dot(N, normalize(uKeyDir));
        float lit = smoothstep(-0.35, 0.35, ndl);
        vec3 eyeCol = texture2D(uEyeTex, vUv).rgb;
        // Luminous anime eye lighting: keeps sclera bright & iris vivid without turning muddy!
        vec3 shade = mix(
          mix(vec3(0.84, 0.85, 0.92), vec3(0.86, 0.80, 0.84), uSunsetWarmth),
          mix(vec3(1.03, 1.03, 1.04), vec3(1.06, 1.01, 0.96), uSunsetWarmth),
          lit
        );
        gl_FragColor = vec4(clamp(eyeCol * shade, 0.0, 1.0), 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

/**
 * Generates a crisp 512x512 Anime HD Pixel Face overlay texture projected onto the surrounding
 * facial skin directly registered to the measured `shell.rig.face` eyelid arcs, brow ridges,
 * nose tip, and mouth arcs!
 * (The eyeballs/sclera/irises themselves sit inside the open eye sockets via custom polygonal
 * corneal patches so there are ZERO hollow eye holes AND ZERO spheres!)
 */
function createAnimeFaceOverlayTexture(
  shell: MeshShell,
  fit: HeadHairFitMap,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  bodyType: CharacterBodyType,
  expression: FaceExpressionId = 'stoic'
): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, S, S);
    const toPx = (wx: number, wy: number) => ({
      x: ((wx - bounds.minX) / (bounds.maxX - bounds.minX)) * S,
      y: (1.0 - (wy - bounds.minY) / (bounds.maxY - bounds.minY)) * S,
    });

    const isMale = bodyType === 'male';
    const face = shell.rig?.face;
    const eyeY = face?.eyeL && face?.eyeR
      ? (face.eyeL.centerRest[1] + face.eyeR.centerRest[1]) * 0.5
      : fit.eyeY;
    const eyeHalfSpan = face?.eyeL && face?.eyeR
      ? (Math.abs(face.eyeL.centerRest[0]) + Math.abs(face.eyeR.centerRest[0])) * 0.5
      : fit.skullRx * 0.44;
    const mouthY = face?.valid ? face.mouthCenterRest[1] : lerp(fit.chinY, eyeY, 0.34);
    const noseY = face?.valid && face.noseTipIdx >= 0
      ? shell.restY[face.noseTipIdx]
      : lerp(mouthY, eyeY, 0.48);

    // 1. Facial skin shading / blush (angular male planes vs warm female blush)
    if (isMale) {
      for (const sgn of [-1, 1] as const) {
        const ch = toPx(sgn * (eyeHalfSpan + 4.5), lerp(mouthY, noseY, 0.55));
        const grad = ctx.createRadialGradient(ch.x, ch.y, 4, ch.x, ch.y, 48);
        grad.addColorStop(0, 'rgba(136, 84, 72, 0.24)');
        grad.addColorStop(1, 'rgba(136, 84, 72, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(ch.x, ch.y, 44, 30, sgn * -0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      const gl = toPx(0, eyeY + 7.2);
      ctx.fillStyle = 'rgba(124, 74, 66, 0.26)';
      ctx.beginPath();
      ctx.ellipse(gl.x, gl.y, 15, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (const sgn of [-1, 1] as const) {
        const bl = toPx(sgn * (eyeHalfSpan + 1.5), lerp(noseY, eyeY, 0.26));
        const grad = ctx.createRadialGradient(bl.x, bl.y, 6, bl.x, bl.y, 54);
        grad.addColorStop(0, 'rgba(234, 118, 120, 0.36)');
        grad.addColorStop(0.6, 'rgba(234, 128, 126, 0.14)');
        grad.addColorStop(1, 'rgba(234, 128, 126, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(bl.x, bl.y, 52, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Crisp Eyelash Rims, Winged Lashes, Eyelid Creases & Eyebrows registered to EXACT socket loops!
    const eyes: FaceSideEyeRig[] = [];
    if (face?.eyeL) eyes.push(face.eyeL);
    if (face?.eyeR) eyes.push(face.eyeR);

    for (const eye of eyes) {
      const sgn = eye.side;
      const upperPts = eye.upperArc.map((vi) => toPx(shell.restX[vi], shell.restY[vi]));
      const lowerPts = eye.lowerArc.map((vi) => toPx(shell.restX[vi], shell.restY[vi]));

      if (upperPts.length >= 2) {
        // Thick crisp dark-ink upper eyelash border hugging exact upper eyelid vertices
        ctx.strokeStyle = '#15101c';
        ctx.lineWidth = isMale ? 11.5 : 13.0;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(upperPts[0].x, upperPts[0].y - 1.5);
        for (let k = 1; k < upperPts.length; k++) {
          ctx.lineTo(upperPts[k].x, upperPts[k].y - 2.0);
        }
        ctx.stroke();

        // Female upturned winged outer eyelashes!
        if (!isMale) {
          const outerPt = upperPts[upperPts.length - 1];
          const prevPt = upperPts[upperPts.length - 2];
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.moveTo(outerPt.x, outerPt.y - 2.0);
          ctx.lineTo(outerPt.x + sgn * 15, outerPt.y - 9.5);
          ctx.moveTo(lerp(prevPt.x, outerPt.x, 0.55), lerp(prevPt.y, outerPt.y, 0.55) - 2.5);
          ctx.lineTo(outerPt.x + sgn * 11, outerPt.y - 15.0);
          ctx.stroke();
        }

        // Upper eyelid fold crease slightly above the upper arc
        ctx.strokeStyle = isMale ? '#684640' : '#865a50';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        const lift = isMale ? 11.5 : 14.5;
        ctx.moveTo(upperPts[0].x + sgn * 4, upperPts[0].y - lift * 0.72);
        for (let k = 1; k < upperPts.length; k++) {
          const arcBoost = Math.sin((k / (upperPts.length - 1)) * Math.PI);
          ctx.lineTo(upperPts[k].x, upperPts[k].y - lift * (0.72 + arcBoost * 0.45));
        }
        ctx.stroke();
      }

      if (lowerPts.length >= 2) {
        // Crisp lower lid rim
        ctx.strokeStyle = isMale ? '#422d30' : '#654446';
        ctx.lineWidth = isMale ? 4.8 : 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lowerPts[0].x, lowerPts[0].y + 1.5);
        for (let k = 1; k < lowerPts.length; k++) {
          ctx.lineTo(lowerPts[k].x, lowerPts[k].y + 2.0);
        }
        ctx.stroke();

        // Levi subtle intense under-eye line for male face
        if (isMale) {
          ctx.strokeStyle = 'rgba(104, 68, 66, 0.58)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(lowerPts[1].x, lowerPts[1].y + 9.5);
          for (let k = 2; k < lowerPts.length - 1; k++) {
            ctx.lineTo(lowerPts[k].x, lowerPts[k].y + 11.0);
          }
          ctx.stroke();
        }
      }

      // Eyebrow aligned cleanly over each eye's real span (reacts to sprite-swap expression!)
      const innerPx = toPx(shell.restX[eye.innerIdx], shell.restY[eye.innerIdx]);
      const outerPx = toPx(shell.restX[eye.outerIdx], shell.restY[eye.outerIdx]);
      const browLift =
        expression === 'battle'
          ? isMale
            ? 20.0
            : 26.0
          : expression === 'blink'
            ? isMale
              ? 23.0
              : 30.0
            : isMale
              ? 26.0
              : 34.0;
      const midX = (innerPx.x + outerPx.x) * 0.5;
      const midY = Math.min(innerPx.y, outerPx.y) - browLift;

      ctx.strokeStyle = isMale ? '#18141e' : '#3e2b2a';
      ctx.lineWidth = isMale ? (expression === 'battle' ? 11.0 : 9.5) : 5.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (expression === 'battle') {
        // Fierce furrowed combat brow angled sharply down toward glabella!
        ctx.moveTo(innerPx.x - sgn * 10, midY + 15.0);
        ctx.quadraticCurveTo(midX, midY + 1.0, outerPx.x + sgn * 12, midY - 11.0);
      } else if (isMale) {
        // Thick, straight, determined low masculine eyebrow sloping inward toward glabella
        ctx.moveTo(innerPx.x - sgn * 8, midY + 7.5);
        ctx.quadraticCurveTo(midX, midY - 2.5, outerPx.x + sgn * 10, midY - 3.5);
      } else {
        // Slim, higher, gracefully arched feminine eyebrow
        ctx.moveTo(innerPx.x - sgn * 5, midY + 4.0);
        ctx.quadraticCurveTo(midX + sgn * 6, midY - 11.0, outerPx.x + sgn * 12, midY + 3.5);
      }
      ctx.stroke();
    }

    // 3. Nose (Male: crisp angular bridge & deeper shadow | Female: petite delicate nose)
    const np = toPx(0, noseY);
    if (isMale) {
      ctx.fillStyle = 'rgba(146, 92, 78, 0.32)';
      ctx.beginPath();
      ctx.moveTo(np.x - 10, np.y - 42);
      ctx.lineTo(np.x - 3, np.y - 42);
      ctx.lineTo(np.x - 4, np.y + 4);
      ctx.lineTo(np.x - 13, np.y - 2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#6c453c';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(np.x - 4, np.y - 36);
      ctx.lineTo(np.x - 7, np.y + 1);
      ctx.lineTo(np.x + 6, np.y + 4);
      ctx.stroke();

      ctx.fillStyle = 'rgba(134, 78, 68, 0.38)';
      ctx.beginPath();
      ctx.ellipse(np.x, np.y + 8, 12, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#9b6a5c';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(np.x - 2, np.y - 16);
      ctx.lineTo(np.x - 4, np.y);
      ctx.lineTo(np.x + 3, np.y + 3);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 244, 236, 0.68)';
      ctx.beginPath();
      ctx.ellipse(np.x + 1, np.y - 3, 4.5, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(176, 112, 98, 0.28)';
      ctx.beginPath();
      ctx.ellipse(np.x, np.y + 6, 8.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Mouth & Lips registered directly to `mouthY` (reacts to battle grit vs stoic!)
    const mp = toPx(0, mouthY);
    if (expression === 'battle') {
      // Intense clenched-teeth anime battle grit!
      ctx.fillStyle = '#331418';
      ctx.beginPath();
      ctx.moveTo(mp.x - 32, mp.y - 3);
      ctx.quadraticCurveTo(mp.x, mp.y - 10, mp.x + 32, mp.y - 3);
      ctx.quadraticCurveTo(mp.x + 28, mp.y + 15, mp.x, mp.y + 14);
      ctx.quadraticCurveTo(mp.x - 28, mp.y + 15, mp.x - 32, mp.y - 3);
      ctx.closePath();
      ctx.fill();

      // Clenched bright teeth band
      ctx.fillStyle = '#f5f0ec';
      ctx.beginPath();
      ctx.moveTo(mp.x - 25, mp.y - 2);
      ctx.quadraticCurveTo(mp.x, mp.y - 6, mp.x + 25, mp.y - 2);
      ctx.lineTo(mp.x + 22, mp.y + 7);
      ctx.quadraticCurveTo(mp.x, mp.y + 5, mp.x - 22, mp.y + 7);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#1f1014';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(mp.x - 32, mp.y - 3);
      ctx.quadraticCurveTo(mp.x, mp.y - 10, mp.x + 32, mp.y - 3);
      ctx.stroke();
    } else if (isMale) {
      ctx.strokeStyle = '#3a2224';
      ctx.lineWidth = 5.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mp.x - 28, mp.y + 1);
      ctx.quadraticCurveTo(mp.x, mp.y - 2, mp.x + 28, mp.y + 1);
      ctx.stroke();

      ctx.fillStyle = 'rgba(136, 80, 72, 0.44)';
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y + 14, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Sculpted rosy upper Cupid's-bow lip
      ctx.fillStyle = '#bd6160';
      ctx.beginPath();
      ctx.moveTo(mp.x - 26, mp.y + 1);
      ctx.quadraticCurveTo(mp.x - 10, mp.y - 11, mp.x, mp.y - 6);
      ctx.quadraticCurveTo(mp.x + 10, mp.y - 11, mp.x + 26, mp.y + 1);
      ctx.quadraticCurveTo(mp.x, mp.y + 4, mp.x - 26, mp.y + 1);
      ctx.closePath();
      ctx.fill();

      // Fuller coral-rose lower lip
      ctx.fillStyle = '#df857c';
      ctx.beginPath();
      ctx.moveTo(mp.x - 23, mp.y + 2);
      ctx.quadraticCurveTo(mp.x, mp.y + 18, mp.x + 23, mp.y + 2);
      ctx.quadraticCurveTo(mp.x, mp.y + 4, mp.x - 23, mp.y + 2);
      ctx.closePath();
      ctx.fill();

      // Lip parting line
      ctx.strokeStyle = '#522228';
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mp.x - 26, mp.y + 1);
      ctx.quadraticCurveTo(mp.x, mp.y + 3, mp.x + 26, mp.y + 1);
      ctx.stroke();

      // Glossy specular highlight on lower lip
      ctx.fillStyle = 'rgba(255, 240, 236, 0.82)';
      ctx.beginPath();
      ctx.ellipse(mp.x + 3, mp.y + 9, 9.0, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crisp 3-Band Anime Cel-Shaded ShaderMaterial tuned for HD Pixel Art!
 * Supports sunset directional key light, cool dusk-violet shadow tint, warm sunset rim light,
 * optional per-vertex color, optional planar face overlay texture, and optional emblem decal.
 */
function createPixelCelMaterial(opts: {
  baseColor?: string;
  useVertexColors?: boolean;
  useAnatomyColors?: boolean;
  inspectAnatomyUniform?: { value: number };
  faceOverlayTex?: THREE.Texture | null;
  emblemTex?: THREE.Texture | null;
  patternTex?: THREE.Texture | null;
  texelDensityUniform?: { value: number };
  doubleSide?: boolean;
  flatQuadsUniform?: { value: number };
  keyDirUniform: { value: THREE.Vector3 };
  sunsetWarmthUniform: { value: number };
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(opts.baseColor ?? '#ffffff') },
      uKeyDir: opts.keyDirUniform,
      uSunsetWarmth: opts.sunsetWarmthUniform,
      uInspectAnatomy: opts.inspectAnatomyUniform ?? { value: 0.0 },
      uFaceTex: { value: opts.faceOverlayTex ?? null },
      uHasFaceTex: { value: opts.faceOverlayTex ? 1.0 : 0.0 },
      uEmblemTex: { value: opts.emblemTex ?? null },
      uHasEmblem: { value: opts.emblemTex ? 1.0 : 0.0 },
      uPatternTex: { value: opts.patternTex ?? null },
      uHasPattern: { value: opts.patternTex ? 1.0 : 0.0 },
      uTexelDensity: opts.texelDensityUniform ?? { value: 64.0 },
      uFlatQuad: opts.flatQuadsUniform ?? { value: 0.0 },
    },
    vertexShader: `
      ${opts.useVertexColors ? 'attribute vec3 aColor;' : ''}
      ${opts.useAnatomyColors ? 'attribute vec3 aAnatomyColor;' : ''}
      ${opts.faceOverlayTex ? 'attribute vec2 aFaceUv; attribute float aFaceMask;' : ''}
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vVertCol;
      varying vec3 vAnatCol;
      varying vec2 vFaceUv;
      varying float vFaceMask;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        vUv = uv;
        ${opts.useVertexColors ? 'vVertCol = aColor;' : 'vVertCol = vec3(1.0);'}
        ${opts.useAnatomyColors ? 'vAnatCol = aAnatomyColor;' : 'vAnatCol = vec3(1.0);'}
        ${opts.faceOverlayTex ? 'vFaceUv = aFaceUv; vFaceMask = aFaceMask;' : 'vFaceUv = vec2(0.0); vFaceMask = 0.0;'}
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uKeyDir;
      uniform float uSunsetWarmth;
      uniform float uInspectAnatomy;
      uniform sampler2D uFaceTex;
      uniform float uHasFaceTex;
      uniform sampler2D uEmblemTex;
      uniform float uHasEmblem;
      uniform sampler2D uPatternTex;
      uniform float uHasPattern;
      uniform float uTexelDensity;
      uniform float uFlatQuad;

      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      varying vec3 vVertCol;
      varying vec3 vAnatCol;
      varying vec2 vFaceUv;
      varying float vFaceMask;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormalW);
        if (uFlatQuad > 0.5) {
          vec3 dX = dFdx(vWorldPos);
          vec3 dY = dFdy(vWorldPos);
          vec3 fN = cross(dX, dY);
          if (length(fN) > 1e-5) {
            N = normalize(fN);
          }
        }
        if (!gl_FrontFacing) N = -N;

        // 3D Surface Texel Splatting: snap surface UV & normal evaluation to discrete 3D texel cells!
        vec2 evalUv = vUv;
        vec2 evalFaceUv = vFaceUv;
        if (uTexelDensity > 4.0) {
          evalUv = (floor(vUv * uTexelDensity) + 0.5) / uTexelDensity;
          float faceGrid = max(64.0, uTexelDensity * 2.5);
          evalFaceUv = (floor(vFaceUv * faceGrid) + 0.5) / faceGrid;
          if (uFlatQuad < 0.5) {
            float normSteps = max(8.0, uTexelDensity * 0.25);
            N = normalize(floor(N * normSteps + 0.5) / normSteps);
          }
        }

        vec3 L = normalize(uKeyDir);
        vec3 V = normalize(vViewDir);

        vec3 vertAlbedo = mix(vVertCol, vAnatCol, uInspectAnatomy);
        vec3 albedo = uBaseColor * vertAlbedo;

        // Procedural 2D->3D Garment / Accessory Pattern Map (Texel-Splatted in 3D!)
        if (uHasPattern > 0.5) {
          vec4 pTex = texture2D(uPatternTex, vec2(evalUv.x, 1.0 - evalUv.y));
          albedo = mix(albedo, pTex.rgb, pTex.a);
        }

        // Crisp planar anime face paint overlay (eyes, brows, nose shadow, mouth)
        if (uHasFaceTex > 0.5 && vFaceMask > 0.01) {
          vec4 fTex = texture2D(uFaceTex, evalFaceUv);
          albedo = mix(albedo, fTex.rgb, fTex.a * vFaceMask);
        }

        // Optional Wings of Freedom emblem on back of Survey Corps cape
        if (uHasEmblem > 0.5) {
          vec2 eUv = vec2((evalUv.x - 0.34) / 0.32, (evalUv.y - 0.22) / 0.36);
          if (eUv.x >= 0.0 && eUv.x <= 1.0 && eUv.y >= 0.0 && eUv.y <= 1.0) {
            vec4 eCol = texture2D(uEmblemTex, vec2(eUv.x, 1.0 - eUv.y));
            albedo = mix(albedo, eCol.rgb, eCol.a);
          }
        }

        // 3-Band Anime Cel Lighting (quantized to crisp pixel bands when Texel Splatting is active!)
        float ndl = dot(N, L);
        if (uTexelDensity > 4.0) {
          float cellStep = max(1.0, 140.0 / uTexelDensity);
          vec3 texelCell = floor(vLocalPos / cellStep);
          float dither = mod(texelCell.x + texelCell.y + texelCell.z, 2.0) * 0.025;
          ndl += dither;
        }
        float litBand = uTexelDensity > 4.0 ? step(0.20, ndl) : smoothstep(0.18, 0.28, ndl);
        float deepBand = uTexelDensity > 4.0 ? step(-0.22, ndl) : smoothstep(-0.28, -0.16, ndl);

        vec3 deepTint = mix(vec3(0.46, 0.44, 0.58), vec3(0.42, 0.34, 0.48), uSunsetWarmth);
        vec3 midTint  = mix(vec3(0.76, 0.75, 0.82), vec3(0.78, 0.66, 0.68), uSunsetWarmth);
        vec3 litTint  = mix(vec3(1.04, 1.02, 1.00), vec3(1.12, 0.98, 0.86), uSunsetWarmth);

        vec3 shade = mix(deepTint, midTint, deepBand);
        shade = mix(shade, litTint, litBand);

        vec3 color = albedo * shade;

        // Crisp Golden Sunset Rim Catchlight along silhouette edge facing light
        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        float rimMask = (uTexelDensity > 4.0 ? step(0.50, fresnel) : smoothstep(0.42, 0.62, fresnel)) * smoothstep(-0.25, 0.35, ndl);
        vec3 rimCol = mix(vec3(0.85, 0.90, 1.0), vec3(1.0, 0.78, 0.50), uSunsetWarmth);
        color += rimCol * rimMask * 0.34;

        gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
      }
    `,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

interface SkinnedCleanLayer {
  mesh: THREE.Mesh;
  data: CleanMeshGeometryData;
  mat: THREE.ShaderMaterial;
  skin: VertexBoneSkin;
}

interface FittedEyePatch {
  side: 1 | -1;
  ring: Int32Array;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  texMap: Record<FaceExpressionId, THREE.CanvasTexture>;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
}

interface FittedMouthPatch {
  ring: Int32Array;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  posAttr: THREE.BufferAttribute;
}

/**
 * 100% Real Polygonal Anatomical HD Pixel Art Character built directly on top of
 * our manifold `MeshShell` engine (`sourceShell`) + `ScoutBoneRig` + `HeadHairFitMap`!
 *
 * STRICT ZERO-SLOP COMPLIANCE (AGENTS.md):
 * - ZERO SphereGeometry
 * - ZERO CylinderGeometry
 * - ZERO ConeGeometry
 * - ZERO BoxGeometry
 * - Clean continuous edge-loop tailored garments (zero sawtooth triangle cutouts)
 * - Hierarchical 17-bone skeletal rig + instant sprite-swap expressions + twin ODM blades + 2.5D VFX
 */
export class ScoutCharacter3D {
  public readonly group: THREE.Group;

  private readonly workShell: MeshShell;
  private readonly fitMap: HeadHairFitMap;
  private readonly boneRig: ScoutBoneRig;

  // Shared lighting, texel splatting & inspection uniforms
  private readonly keyDirUniform = { value: new THREE.Vector3(0.62, 0.44, 0.65).normalize() };
  private readonly sunsetWarmthUniform = { value: 0.75 };
  private readonly inspectAnatomyUniform = { value: 0.0 };
  private readonly flatQuadsUniform = { value: 0.0 };
  private readonly texelDensityUniform = { value: 64.0 };
  public readonly bodyType: CharacterBodyType;

  // 1. Live Anatomical Body + Pre-Baked Sprite-Swap Anime Faces + Socket-Fitted Polygonal Eyes & Mouth Seal
  private readonly bodyGeo: THREE.BufferGeometry;
  private readonly bodyMat: THREE.ShaderMaterial;
  private readonly bodyMesh: THREE.Mesh;
  private readonly bodyRestPos: Float32Array;
  private readonly bodyRestNorm: Float32Array;
  private readonly bodySkin: VertexBoneSkin;
  private readonly bodyPosAttr: THREE.BufferAttribute;
  private readonly bodyNormAttr: THREE.BufferAttribute;
  private readonly faceOverlayTexMap: Record<FaceExpressionId, THREE.CanvasTexture>;
  private readonly eyePatches: FittedEyePatch[] = [];
  private readonly mouthPatch: FittedMouthPatch | null = null;
  private activeExpression: FaceExpressionId = 'stoic';

  // 2. Clean Continuous Edge-Loop Survey Corps Cropped Jacket, Waist Sash & Leather Harness
  private readonly jacketLayer: SkinnedCleanLayer;
  private readonly waistSashLayer: SkinnedCleanLayer;
  private readonly harnessLayer: SkinnedCleanLayer;

  // 2B. Casual Repeating-Quad Garments (White Blouse + Dark Sweatpants + Sneakers)
  private readonly blusaLayer: SkinnedCleanLayer;
  private readonly moletomLayer: SkinnedCleanLayer;
  private readonly sneakersLayer: SkinnedCleanLayer;

  // 2C. Princess Eliana 2D->3D Procedural Red Velvet Gown, Red Boots & Royal Golden Crown
  private readonly princessGownLayer: SkinnedCleanLayer;
  private readonly princessBootsLayer: SkinnedCleanLayer;
  private readonly gownPatternCanvas: HTMLCanvasElement;
  private readonly gownCustomPaintCanvas: HTMLCanvasElement;
  private readonly gownPatternTex: THREE.CanvasTexture;
  private lastGownPatternKey = '';
  private readonly crownMesh: THREE.Mesh;
  private readonly crownGeo: THREE.BufferGeometry;
  private readonly crownMat: THREE.ShaderMaterial;
  private readonly crownTex: THREE.CanvasTexture;
  private readonly crownRestPos: Float32Array;
  private readonly crownRestNorm: Float32Array;
  private readonly crownPosAttr: THREE.BufferAttribute;
  private readonly crownNormAttr: THREE.BufferAttribute;

  // 3. Sculpted Pleated White Cravat (skinned to neck/chest bones!)
  private readonly cravatMesh: THREE.Mesh;
  private readonly cravatGeo: THREE.BufferGeometry;
  private readonly cravatMat: THREE.ShaderMaterial;
  private readonly cravatRestPos: Float32Array;
  private readonly cravatRestNorm: Float32Array;
  private readonly cravatPosAttr: THREE.BufferAttribute;
  private readonly cravatNormAttr: THREE.BufferAttribute;
  private readonly cravatSkin: VertexBoneSkin;

  // 4. Sculpted Draped Survey Corps Cloak/Cape + Wings of Freedom crest (skinned + live wind & spin billow!)
  private readonly capeMesh: THREE.Mesh;
  private readonly capeGeo: THREE.BufferGeometry;
  private readonly capeMat: THREE.ShaderMaterial;
  private readonly capeRestPos: Float32Array;
  private readonly capeRestNorm: Float32Array;
  private readonly capeSkinnedPos: Float32Array;
  private readonly capeSkinnedNorm: Float32Array;
  private readonly capeHangWeights: Float32Array;
  private readonly capePosAttr: THREE.BufferAttribute;
  private readonly capeSkin: VertexBoneSkin;
  private readonly crestTex: THREE.CanvasTexture;

  // 5. Twin Ultrahard-Steel ODM Blades (left forward grip + right Levi reverse grip!)
  private readonly bladeLMesh: THREE.Mesh;
  private readonly bladeRMesh: THREE.Mesh;
  private readonly bladeLGeo: THREE.BufferGeometry;
  private readonly bladeRGeo: THREE.BufferGeometry;
  private readonly bladeMat: THREE.ShaderMaterial;
  private readonly bladeOffsetL: THREE.Matrix4;
  private readonly bladeOffsetR: THREE.Matrix4;

  // 6. Sculpted 3D Anime Hair (ZERO spheres/cones — built directly on HeadHairFitMap!)
  private readonly hairMesh: THREE.Mesh;
  private readonly hairGeo: THREE.BufferGeometry;
  private readonly hairMat: THREE.ShaderMaterial;
  private builtHairStyle: PixelHairStyleId | null = null;
  private hairRestLocalPos = new Float32Array(0);
  private hairRestLocalNorm = new Float32Array(0);
  private hairSwayWeights = new Float32Array(0);
  private hairPosAttr: THREE.BufferAttribute | null = null;
  private hairNormAttr: THREE.BufferAttribute | null = null;

  // 7. 2.5D Polygonal Action VFX Bundle (cyclone slash, X-slash, sparks, speed lines, dust)
  private readonly vfx: ActionVFXBundle;

  // 8. 3D Quad Topology Wireframe + 17-Bone / 5-Finger Skeleton Study Overlays
  private readonly quadWireGeo: THREE.BufferGeometry;
  private readonly quadWireMat: THREE.LineBasicMaterial;
  private readonly quadWireLines: THREE.LineSegments;
  private readonly skelLineGeo: THREE.BufferGeometry;
  private readonly skelLineMat: THREE.LineBasicMaterial;
  private readonly skelLines: THREE.LineSegments;
  private readonly skelJointGeo: THREE.BufferGeometry;
  private readonly skelJointMat: THREE.PointsMaterial;
  private readonly skelJoints: THREE.Points;

  // 5-vertex cranium basis for tracking head rotation & morphs cleanly
  private readonly headAnchorIdx: [number, number, number, number, number];
  private readonly headAnchorCenterRest: [number, number, number];
  private readonly headRestR: [number, number, number];
  private readonly headRestU: [number, number, number];
  private readonly headRestF: [number, number, number];
  private readonly headSpanRest: number;

  // Character vertical bounds for accurate camera framing
  public readonly boundsMinY: number;
  public readonly boundsMaxY: number;

  constructor(inputShell: MeshShell, bodyType: CharacterBodyType = 'male', morphs?: MorphState) {
    this.group = new THREE.Group();
    this.bodyType = bodyType;
    const isQuadBody = bodyType === 'quadMale' || bodyType === 'quadFemale' || bodyType === 'quadPixel';
    this.flatQuadsUniform.value = isQuadBody ? 1.0 : 0.0;

    const isFemQuad =
      bodyType === 'quadFemale' ||
      (bodyType === 'quadPixel' &&
        Boolean(morphs && (morphs.bust >= 1.18 || (morphs.hips >= 1.15 && morphs.waist <= 0.92))));

    let sourceShell: MeshShell;
    if (isQuadBody) {
      const targetGender: 'male' | 'female' = isFemQuad ? 'female' : 'male';
      const baseQuad =
        bodyType === 'quadPixel' && inputShell?.customPaintId === 'lowpoly_planar_face'
          ? inputShell
          : buildLowPolyPlanarFaceBust(DEFAULT_FACE_POSE, isFemQuad ? 'ambar' : 'safira', 'clara', targetGender).shell;
      if (bodyType === 'quadPixel' && morphs) {
        const cloned: MeshShell = {
          ...baseQuad,
          verts: baseQuad.verts.map((v) => ({ x: v.x, y: v.y, z: v.z, sym: v.sym })),
          restX: new Float32Array(baseQuad.restX),
          restY: new Float32Array(baseQuad.restY),
          restZ: new Float32Array(baseQuad.restZ),
          restNorms: new Float32Array(baseQuad.restNorms),
          vNorms: new Float32Array(baseQuad.vNorms),
          fNorms: new Float32Array(baseQuad.fNorms),
          fSmoothNorm: new Float32Array(baseQuad.fSmoothNorm),
          fCenters: new Float32Array(baseQuad.fCenters),
          vRebuildHeat: new Float32Array(baseQuad.vRebuildHeat.length),
        };
        applyMorphsAndAction(
          cloned,
          morphs,
          'idle',
          0,
          DEFAULT_HAND_POSE,
          DEFAULT_FACE_POSE,
          { breathEnabled: false }
        );
        for (let i = 0; i < cloned.verts.length; i++) {
          cloned.restX[i] = cloned.verts[i].x;
          cloned.restY[i] = cloned.verts[i].y;
          cloned.restZ[i] = cloned.verts[i].z;
        }
        recomputeShellNormalsAndCenters(cloned);
        cloned.restNorms.set(cloned.vNorms);
        sourceShell = cloned;
      } else {
        sourceShell = baseQuad;
      }
    } else if (bodyType === 'male') {
      sourceShell = buildMaleScoutShell(inputShell);
    } else {
      sourceShell = inputShell;
    }

    this.workShell =
      bodyType === 'male' || isQuadBody
        ? sourceShell
        : cloneWorkingShell(sourceShell);
    this.fitMap = extractHeadHairFitMap(sourceShell);
    this.boneRig = new ScoutBoneRig(sourceShell);
    this.crestTex = createWingsOfFreedomTexture();

    const V = sourceShell.verts.length;
    const rx = sourceShell.restX;
    const ry = sourceShell.restY;
    const rz = sourceShell.restZ;
    const rNorms = sourceShell.restNorms;
    const rig = sourceShell.rig;

    let minY = 1e9;
    let maxY = -1e9;
    for (let i = 0; i < V; i++) {
      if (ry[i] < minY) minY = ry[i];
      if (ry[i] > maxY) maxY = ry[i];
    }
    this.boundsMinY = minY;
    this.boundsMaxY = maxY;

    const shoulderY = rig?.posX?.valid ? rig.posX.shoulder[1] : 52;
    const hipY = rig?.legPosX ? rig.legPosX.hip[1] : -82;
    const kneeY = rig?.legPosX ? rig.legPosX.knee[1] : -224;
    const waistY = lerp(hipY, shoulderY, 0.42);
    const neckY = lerp(shoulderY, this.fitMap.chinY, 0.48);

    // -----------------------------------------------------------------------
    // 1. REAL ANATOMICAL BODY + PRE-BAKED 10-EXPRESSION ANIME FACE OVERLAYS
    // -----------------------------------------------------------------------
    const faceHalfX = Math.max(this.fitMap.skullRx * 0.98, 29.5);
    const faceBounds = {
      minX: -faceHalfX,
      maxX: faceHalfX,
      minY: this.fitMap.chinY - 5.0,
      maxY: this.fitMap.crownTopY - 8.0,
    };

    if (isQuadBody) {
      const quadGender: 'male' | 'female' = isFemQuad ? 'female' : 'male';
      const quadEyeCol = isFemQuad ? 'ambar' : 'safira';
      const createQuadFaceTex = (expr: FaceExpressionId): THREE.CanvasTexture => {
        const c = document.createElement('canvas');
        c.width = 320;
        c.height = 320;
        const dummyFacePose = {
          ...DEFAULT_FACE_POSE,
          blink: expr === 'blink' ? 1.0 : 0.0,
        };
        drawLowPolyFaceFeaturesCanvas(
          c,
          dummyFacePose,
          0,
          quadEyeCol,
          'clara',
          {
            gazeX: expr === 'glance' ? 2.2 : undefined,
            fierce: expr === 'battle',
            gender: quadGender,
            expression: expr,
          }
        );
        const tex = new THREE.CanvasTexture(c);
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.NearestFilter;
        tex.magFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        return tex;
      };
      const map = {} as Record<FaceExpressionId, THREE.CanvasTexture>;
      for (const expr of ALL_EXPRESSIONS) {
        map[expr] = createQuadFaceTex(expr);
      }
      this.faceOverlayTexMap = map;
    } else {
      const map = {} as Record<FaceExpressionId, THREE.CanvasTexture>;
      for (const expr of ALL_EXPRESSIONS) {
        map[expr] = createAnimeFaceOverlayTexture(sourceShell, this.fitMap, faceBounds, bodyType, expr);
      }
      this.faceOverlayTexMap = map;
    }

    const bodyPos = new Float32Array(V * 3);
    const bodyNorm = new Float32Array(V * 3);
    const bodyCol = new Float32Array(V * 3);
    const anatCol = new Float32Array(V * 3);
    const bodyFaceUv = new Float32Array(V * 2);
    const bodyFaceMask = new Float32Array(V);

    const tmpC = new THREE.Color();
    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const x = rx[i];
      const y = ry[i];
      const z = rz[i];
      bodyPos[i3] = x;
      bodyPos[i3 + 1] = y;
      bodyPos[i3 + 2] = z;
      bodyNorm[i3] = rNorms[i3];
      bodyNorm[i3 + 1] = rNorms[i3 + 1];
      bodyNorm[i3 + 2] = rNorms[i3 + 2];

      const isArm = rig?.armSide ? rig.armSide[i] !== 0 : Math.abs(x) > 52 && y > -130 && y < 80;
      const isHand = rig ? rig.wristWeight[i] > 0.28 || rig.fingerWeight[i] > 0.1 : false;

      if (isQuadBody) {
        if (!isArm && y < waistY - 12 && y > hipY - 52) {
          tmpC.set('#2c3340');
        } else {
          tmpC.set('#efc7ae');
        }
      } else if (y > neckY - 3 || isHand) {
        tmpC.set('#efc7ae');
      } else if (isArm) {
        tmpC.set('#e5dfd6');
      } else if (y >= waistY - 12) {
        tmpC.set('#e5dfd6');
      } else if (y >= kneeY - 14) {
        tmpC.set('#ddd7ce');
      } else {
        tmpC.set('#442c20');
      }

      bodyCol[i3] = tmpC.r;
      bodyCol[i3 + 1] = tmpC.g;
      bodyCol[i3 + 2] = tmpC.b;

      if (!isArm && y < waistY - 12 && y > hipY - 58) {
        tmpC.set('#2c3340');
      } else {
        tmpC.set('#efc7ae');
      }
      anatCol[i3] = tmpC.r;
      anatCol[i3 + 1] = tmpC.g;
      anatCol[i3 + 2] = tmpC.b;

      const fu = clamp((x - faceBounds.minX) / (faceBounds.maxX - faceBounds.minX), 0, 1);
      const fv = clamp((y - faceBounds.minY) / (faceBounds.maxY - faceBounds.minY), 0, 1);
      bodyFaceUv[i * 2] = fu;
      bodyFaceUv[i * 2 + 1] = fv;

      const isFrontFace =
        y > this.fitMap.chinY - 4 &&
        y < this.fitMap.hairlineFrontY + 6 &&
        z > 8 &&
        Math.abs(x) < faceHalfX * 0.95;
      bodyFaceMask[i] = isFrontFace ? smoothstep(8, 15, z) : 0.0;
    }

    if (isQuadBody && sourceShell.customAtlasUv && sourceShell.customAtlasMask) {
      bodyFaceUv.set(sourceShell.customAtlasUv);
      bodyFaceMask.set(sourceShell.customAtlasMask);
    }

    this.bodyRestPos = new Float32Array(bodyPos);
    this.bodyRestNorm = new Float32Array(bodyNorm);
    this.bodySkin = this.boneRig.computeSkinForPositions(rx, ry, rz, rig);

    const bodyIdx: number[] = [];
    for (let f = 0; f < sourceShell.faces.length; f++) {
      const fv = sourceShell.faces[f].v;
      for (let k = 1; k < fv.length - 1; k++) {
        bodyIdx.push(fv[0], fv[k], fv[k + 1]);
      }
    }

    this.bodyGeo = new THREE.BufferGeometry();
    this.bodyPosAttr = new THREE.BufferAttribute(bodyPos, 3);
    this.bodyPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyNormAttr = new THREE.BufferAttribute(bodyNorm, 3);
    this.bodyNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyGeo.setAttribute('position', this.bodyPosAttr);
    this.bodyGeo.setAttribute('normal', this.bodyNormAttr);
    this.bodyGeo.setAttribute('aColor', new THREE.BufferAttribute(bodyCol, 3));
    this.bodyGeo.setAttribute('aAnatomyColor', new THREE.BufferAttribute(anatCol, 3));
    this.bodyGeo.setAttribute('aFaceUv', new THREE.BufferAttribute(bodyFaceUv, 2));
    this.bodyGeo.setAttribute('aFaceMask', new THREE.BufferAttribute(bodyFaceMask, 1));
    this.bodyGeo.setAttribute('uv', new THREE.BufferAttribute(bodyFaceUv, 2));
    this.bodyGeo.setIndex(bodyIdx);

    this.bodyMat = createPixelCelMaterial({
      useVertexColors: true,
      useAnatomyColors: true,
      inspectAnatomyUniform: this.inspectAnatomyUniform,
      faceOverlayTex: this.faceOverlayTexMap.stoic,
      texelDensityUniform: this.texelDensityUniform,
      flatQuadsUniform: this.flatQuadsUniform,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.bodyMesh = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    this.bodyMesh.frustumCulled = false;
    this.group.add(this.bodyMesh);

    // 1B. SOCKET-FITTED POLYGONAL ANIME EYES & INNER MOUTH SEAL (Non-quad bodies)
    if (!isQuadBody && rig?.face?.valid) {
      if (rig.face.eyeL && rig.face.eyeL.ring.length >= 6) {
        const epL = this.buildFittedEyePatch(sourceShell, rig.face.eyeL, bodyType);
        this.eyePatches.push(epL);
        this.group.add(epL.mesh);
      }
      if (rig.face.eyeR && rig.face.eyeR.ring.length >= 6) {
        const epR = this.buildFittedEyePatch(sourceShell, rig.face.eyeR, bodyType);
        this.eyePatches.push(epR);
        this.group.add(epR.mesh);
      }
      if (rig.face.mouthRing && rig.face.mouthRing.length >= 6) {
        this.mouthPatch = this.buildFittedMouthPatch(sourceShell, rig.face.mouthRing, bodyType);
        this.group.add(this.mouthPatch.mesh);
      }
    }

    // -----------------------------------------------------------------------
    // 2. CLEAN CONTINUOUS EDGE-LOOP GARMENTS (ZERO SAWTOOTH CUTOUTS, ZERO PRIMITIVES!)
    // -----------------------------------------------------------------------
    const makeSkinnedGarment = (
      data: CleanMeshGeometryData,
      colorHex: string,
      patternTex?: THREE.Texture | null
    ): SkinnedCleanLayer => {
      const mat = createPixelCelMaterial({
        baseColor: colorHex,
        patternTex: patternTex ?? null,
        texelDensityUniform: this.texelDensityUniform,
        doubleSide: true,
        flatQuadsUniform: this.flatQuadsUniform,
        keyDirUniform: this.keyDirUniform,
        sunsetWarmthUniform: this.sunsetWarmthUniform,
      });
      const mesh = new THREE.Mesh(data.geo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      const skin = this.boneRig.computeSkinForPositions(data.xs, data.ys, data.zs);
      return { mesh, data, mat, skin };
    };

    this.jacketLayer = makeSkinnedGarment(buildCleanCroppedJacket(sourceShell), '#7d5030');
    this.waistSashLayer = makeSkinnedGarment(buildCleanWaistSash(sourceShell), '#4f2d24');
    this.harnessLayer = makeSkinnedGarment(buildCleanHarnessStraps(sourceShell), '#2d1d17');

    // 2B. CASUAL REPEATING-QUAD GARMENTS
    this.blusaLayer = makeSkinnedGarment(buildQuadBlusaMesh(sourceShell), '#f3f2ee');
    this.moletomLayer = makeSkinnedGarment(buildQuadMoletomMesh(sourceShell), '#272932');
    this.sneakersLayer = makeSkinnedGarment(buildQuadSneakersMesh(sourceShell), '#e6e8ee');

    // 2C. PRINCESS ELIANA 2D->3D PROCEDURAL RED VELVET GOWN, BOOTS & GOLDEN CROWN
    this.gownPatternCanvas = document.createElement('canvas');
    this.gownPatternCanvas.width = 128;
    this.gownPatternCanvas.height = 128;
    this.gownCustomPaintCanvas = document.createElement('canvas');
    this.gownCustomPaintCanvas.width = 128;
    this.gownCustomPaintCanvas.height = 128;
    drawProceduralPrincessGownPattern(this.gownPatternCanvas, {
      baseRedHex: DEFAULT_SCOUT_OPTIONS.gownColor ?? '#a81c22',
      goldEmbroidery: true,
      corsetLacing: true,
      leatherBelt: true,
      laceCuffs: true,
      customPaintCanvas: this.gownCustomPaintCanvas,
    });
    this.gownPatternTex = new THREE.CanvasTexture(this.gownPatternCanvas);
    this.gownPatternTex.colorSpace = THREE.SRGBColorSpace;
    this.gownPatternTex.minFilter = THREE.NearestFilter;
    this.gownPatternTex.magFilter = THREE.NearestFilter;
    this.gownPatternTex.generateMipmaps = false;
    this.gownPatternTex.needsUpdate = true;

    this.princessGownLayer = makeSkinnedGarment(
      buildPrincessGownMesh(sourceShell),
      '#ffffff',
      this.gownPatternTex
    );
    this.princessBootsLayer = makeSkinnedGarment(buildPrincessBootsMesh(sourceShell), '#8c191e');

    const crownBuilt = buildPrincessCrownGeometry(
      this.fitMap.crownTopY - 2.0,
      this.fitMap.skullRx,
      Math.max(18, (this.fitMap.foreheadZ - this.fitMap.occiputZ) * 0.5),
      this.fitMap.cz
    );
    this.crownGeo = crownBuilt.geo;
    this.crownTex = crownBuilt.tex;
    this.crownRestPos = new Float32Array(this.crownGeo.attributes.position.array as Float32Array);
    this.crownRestNorm = new Float32Array(this.crownGeo.attributes.normal.array as Float32Array);
    this.crownPosAttr = this.crownGeo.attributes.position as THREE.BufferAttribute;
    this.crownPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.crownNormAttr = this.crownGeo.attributes.normal as THREE.BufferAttribute;
    this.crownNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.crownMat = createPixelCelMaterial({
      baseColor: '#ffffff',
      patternTex: this.crownTex,
      texelDensityUniform: this.texelDensityUniform,
      doubleSide: true,
      flatQuadsUniform: this.flatQuadsUniform,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.crownMesh = new THREE.Mesh(this.crownGeo, this.crownMat);
    this.crownMesh.frustumCulled = false;
    this.group.add(this.crownMesh);

    // -----------------------------------------------------------------------
    // 3. SCULPTED PLEATED WHITE CRAVAT / ASCOT (Skinned cleanly to chest/neck!)
    // -----------------------------------------------------------------------
    const cravatAnchorIdx = this.findNearestBodyVertex(sourceShell, 0, neckY - 4, 24);
    const cravatAnchorRest: Pt3 = {
      x: rx[cravatAnchorIdx],
      y: ry[cravatAnchorIdx],
      z: rz[cravatAnchorIdx],
    };
    const cravatBuilt = this.buildPleatedCravatGeometry(cravatAnchorRest);
    this.cravatGeo = cravatBuilt.geo;
    this.cravatRestPos = cravatBuilt.restPos;
    this.cravatRestNorm = new Float32Array(this.cravatGeo.attributes.normal.array as Float32Array);
    this.cravatPosAttr = this.cravatGeo.attributes.position as THREE.BufferAttribute;
    this.cravatPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.cravatNormAttr = this.cravatGeo.attributes.normal as THREE.BufferAttribute;
    this.cravatNormAttr.setUsage(THREE.DynamicDrawUsage);

    const crN = this.cravatRestPos.length / 3;
    const crXs = new Float32Array(crN);
    const crYs = new Float32Array(crN);
    const crZs = new Float32Array(crN);
    for (let i = 0; i < crN; i++) {
      crXs[i] = this.cravatRestPos[i * 3];
      crYs[i] = this.cravatRestPos[i * 3 + 1];
      crZs[i] = this.cravatRestPos[i * 3 + 2];
    }
    this.cravatSkin = this.boneRig.computeSkinForPositions(crXs, crYs, crZs);

    this.cravatMat = createPixelCelMaterial({
      baseColor: '#eeeae2',
      texelDensityUniform: this.texelDensityUniform,
      doubleSide: true,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.cravatMesh = new THREE.Mesh(this.cravatGeo, this.cravatMat);
    this.cravatMesh.frustumCulled = false;
    this.group.add(this.cravatMesh);

    // -----------------------------------------------------------------------
    // 4. SCULPTED DRAPED SURVEY CORPS GREEN CLOAK / CAPE (Skinned + Sunset Wind & Spin Flare!)
    // -----------------------------------------------------------------------
    const capeAnchorIdx = this.findNearestBodyVertex(sourceShell, 0, neckY + 2, -16);
    const capeAnchorZ = rz[capeAnchorIdx];
    const shoulderHalfX = rig?.posX?.valid ? Math.abs(rig.posX.shoulder[0]) + 10 : 48;
    const capeBuilt = this.buildDrapedSurveyCloak(
      neckY + 5,
      hipY - 42,
      shoulderHalfX,
      capeAnchorZ - 2
    );
    this.capeGeo = capeBuilt.geo;
    this.capeRestPos = capeBuilt.restPos;
    this.capeRestNorm = new Float32Array(this.capeGeo.attributes.normal.array as Float32Array);
    this.capeSkinnedPos = new Float32Array(this.capeRestPos.length);
    this.capeSkinnedNorm = new Float32Array(this.capeRestNorm.length);
    this.capeHangWeights = capeBuilt.hangWeights;
    this.capePosAttr = capeBuilt.posAttr;

    // Bind cloak vertices smoothly across chest (bone 2), spine (bone 1), and pelvis (bone 0)
    // so cloak follows full 720° aerial spins and crouches cleanly without arm tearing!
    const cpN = this.capeHangWeights.length;
    const cpB0 = new Uint8Array(cpN);
    const cpB1 = new Uint8Array(cpN);
    const cpW0 = new Float32Array(cpN);
    const cpW1 = new Float32Array(cpN);
    for (let i = 0; i < cpN; i++) {
      const h = this.capeHangWeights[i];
      if (h < 0.35) {
        cpB0[i] = 2; // chest
        cpB1[i] = 1; // spine
        cpW1[i] = (h / 0.35) * 0.45;
        cpW0[i] = 1 - cpW1[i];
      } else {
        cpB0[i] = 1; // spine
        cpB1[i] = 0; // pelvis
        cpW1[i] = ((h - 0.35) / 0.65) * 0.65;
        cpW0[i] = 1 - cpW1[i];
      }
    }
    this.capeSkin = { b0: cpB0, b1: cpB1, w0: cpW0, w1: cpW1 };

    this.capeMat = createPixelCelMaterial({
      baseColor: DEFAULT_SCOUT_OPTIONS.capeColor,
      emblemTex: this.crestTex,
      texelDensityUniform: this.texelDensityUniform,
      doubleSide: true,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.capeMesh = new THREE.Mesh(this.capeGeo, this.capeMat);
    this.capeMesh.frustumCulled = false;
    this.group.add(this.capeMesh);

    // -----------------------------------------------------------------------
    // 5. TWIN ULTRAHARD-STEEL ODM BLADES (Forward Grip Left + Levi Reverse Grip Right!)
    // -----------------------------------------------------------------------
    this.bladeLGeo = buildCleanODMBladeGeometry(false);
    this.bladeRGeo = buildCleanODMBladeGeometry(true);
    this.bladeMat = createPixelCelMaterial({
      baseColor: '#d4dce8',
      texelDensityUniform: this.texelDensityUniform,
      doubleSide: true,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.bladeLMesh = new THREE.Mesh(this.bladeLGeo, this.bladeMat);
    this.bladeLMesh.frustumCulled = false;
    this.bladeLMesh.matrixAutoUpdate = false;
    this.group.add(this.bladeLMesh);

    this.bladeRMesh = new THREE.Mesh(this.bladeRGeo, this.bladeMat);
    this.bladeRMesh.frustumCulled = false;
    this.bladeRMesh.matrixAutoUpdate = false;
    this.group.add(this.bladeRMesh);

    // Calibrated palm grip offsets relative to wrist bone world transform
    this.bladeOffsetL = new THREE.Matrix4().compose(
      new THREE.Vector3(10, -4, 4),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.25, -0.15)),
      new THREE.Vector3(1, 1, 1)
    );
    this.bladeOffsetR = new THREE.Matrix4().compose(
      new THREE.Vector3(-10, -4, 4),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, -0.25, 0.15)),
      new THREE.Vector3(1, 1, 1)
    );

    // -----------------------------------------------------------------------
    // 6. HEAD 5-VERTEX BASIS & SCULPTED ANIME HAIR (ZERO SPHERES / CONES!)
    // -----------------------------------------------------------------------
    const basis = this.measureHeadAnchors(sourceShell);
    this.headAnchorIdx = basis.idx;
    this.headAnchorCenterRest = basis.center;
    this.headRestR = basis.r;
    this.headRestU = basis.u;
    this.headRestF = basis.f;
    this.headSpanRest = basis.span;

    this.hairGeo = new THREE.BufferGeometry();
    this.hairMat = createPixelCelMaterial({
      baseColor: '#b82624',
      texelDensityUniform: this.texelDensityUniform,
      doubleSide: true,
      flatQuadsUniform: this.flatQuadsUniform,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    this.hairMesh = new THREE.Mesh(this.hairGeo, this.hairMat);
    this.hairMesh.frustumCulled = false;
    this.group.add(this.hairMesh);

    this.ensureHairStyle(isFemQuad ? 'princessEliana' : 'levi');

    // -----------------------------------------------------------------------
    // 7. 2.5D POLYGONAL ANIME ACTION VFX BUNDLE (Cyclone, X-Slash, Sparks, Speed Lines, Dust)
    // -----------------------------------------------------------------------
    this.vfx = buildActionVFXBundle();
    this.group.add(this.vfx.group);

    // -----------------------------------------------------------------------
    // 8. 3D QUAD TOPOLOGY WIREFRAME & 17-BONE + 5-FINGER SKELETON OVERLAY
    // -----------------------------------------------------------------------
    const edgeSet = new Set<number>();
    const wireIndices: number[] = [];
    for (let f = 0; f < sourceShell.faces.length; f++) {
      const fv = sourceShell.faces[f].v;
      const n = fv.length;
      for (let k = 0; k < n; k++) {
        const a = fv[k];
        const b = fv[(k + 1) % n];
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const key = lo * 65536 + hi;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          wireIndices.push(lo, hi);
        }
      }
    }
    this.quadWireGeo = new THREE.BufferGeometry();
    this.quadWireGeo.setAttribute('position', this.bodyPosAttr);
    this.quadWireGeo.setIndex(wireIndices);
    this.quadWireMat = new THREE.LineBasicMaterial({
      color: '#1b1626',
      transparent: true,
      opacity: 0.72,
    });
    this.quadWireLines = new THREE.LineSegments(this.quadWireGeo, this.quadWireMat);
    this.quadWireLines.frustumCulled = false;
    this.quadWireLines.visible = false;
    this.group.add(this.quadWireLines);

    // 16 major bone links + 40 articulated finger phalanges (56 bone segments)
    const maxSegs = 60;
    const skelPos = new Float32Array(maxSegs * 2 * 3);
    const skelCol = new Float32Array(maxSegs * 2 * 3);
    this.skelLineGeo = new THREE.BufferGeometry();
    const skelPosAttr = new THREE.BufferAttribute(skelPos, 3);
    skelPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.skelLineGeo.setAttribute('position', skelPosAttr);
    this.skelLineGeo.setAttribute('color', new THREE.BufferAttribute(skelCol, 3));
    this.skelLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: false,
      transparent: true,
      opacity: 0.96,
    });
    this.skelLines = new THREE.LineSegments(this.skelLineGeo, this.skelLineMat);
    this.skelLines.frustumCulled = false;
    this.skelLines.renderOrder = 15;
    this.skelLines.visible = false;
    this.group.add(this.skelLines);

    const maxJoints = 56;
    const jointPos = new Float32Array(maxJoints * 3);
    const jointCol = new Float32Array(maxJoints * 3);
    this.skelJointGeo = new THREE.BufferGeometry();
    const jointPosAttr = new THREE.BufferAttribute(jointPos, 3);
    jointPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.skelJointGeo.setAttribute('position', jointPosAttr);
    this.skelJointGeo.setAttribute('color', new THREE.BufferAttribute(jointCol, 3));
    this.skelJointMat = new THREE.PointsMaterial({
      size: 6,
      sizeAttenuation: false,
      vertexColors: true,
      depthTest: false,
    });
    this.skelJoints = new THREE.Points(this.skelJointGeo, this.skelJointMat);
    this.skelJoints.frustumCulled = false;
    this.skelJoints.renderOrder = 16;
    this.skelJoints.visible = false;
    this.group.add(this.skelJoints);
  }

  private findNearestBodyVertex(shell: MeshShell, tx: number, ty: number, tz: number): number {
    let best = 0;
    let bestD2 = 1e18;
    const V = shell.verts.length;
    for (let i = 0; i < V; i++) {
      const dx = shell.restX[i] - tx;
      const dy = shell.restY[i] - ty;
      const dz = shell.restZ[i] - tz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return best;
  }

  private syncSkinnedCleanLayer(layer: SkinnedCleanLayer): void {
    this.boneRig.skinPositionsAndNormals(
      layer.data.restPos,
      layer.data.restNorm,
      layer.skin,
      layer.data.posAttr.array as Float32Array,
      layer.data.normAttr.array as Float32Array
    );
    layer.data.posAttr.needsUpdate = true;
    layer.data.normAttr.needsUpdate = true;
  }

  private setFacialExpression(expr: FaceExpressionId): void {
    if (this.activeExpression === expr) return;
    this.activeExpression = expr;
    this.bodyMat.uniforms.uFaceTex.value = this.faceOverlayTexMap[expr];
    for (let e = 0; e < this.eyePatches.length; e++) {
      this.eyePatches[e].mat.uniforms.uEyeTex.value = this.eyePatches[e].texMap[expr];
    }
  }

  /**
   * Sculpted multi-fold pleated white cravat anchored at the sternum/neck (zero primitives!).
   */
  private buildPleatedCravatGeometry(anchor: Pt3): {
    geo: THREE.BufferGeometry;
    restPos: Float32Array;
  } {
    const nU = 14;
    const nV = 12;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    for (let iv = 0; iv <= nV; iv++) {
      const vf = iv / nV; // 0 = top neck collar, 1 = flared ruffled cravat bottom
      const y = anchor.y + 12.0 - vf * 44.0;
      const halfW = lerp(11.0, 17.5, Math.sin(clamp(vf * 0.9, 0, 1) * Math.PI * 0.72));
      for (let iu = 0; iu <= nU; iu++) {
        const uf = iu / nU;
        const s = uf * 2.0 - 1.0; // -1..1
        // Crisp vertical pleated fabric waves matching Levi's ruffled ascot!
        const pleat = Math.cos(s * Math.PI * 3.0) * (1.2 + vf * 2.4);
        const curveWrap = (1.0 - s * s) * 6.5;
        const z = anchor.z + 3.2 + curveWrap + pleat + Math.sin(vf * Math.PI) * 5.2;
        const x = anchor.x + s * halfW;
        pos.push(x, y, z);
        uv.push(uf, vf);
      }
    }

    const row = nU + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const a = iv * row + iu;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    const restPos = new Float32Array(pos);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return { geo, restPos };
  }

  /**
   * Sculpted draped Survey Corps hooded shoulder cloak wrapping cleanly around the real
   * shoulder/clavicle contour and flowing down past the waist with pleated cloth folds!
   */
  private buildDrapedSurveyCloak(
    topY: number,
    bottomY: number,
    shoulderHalfX: number,
    backZ: number
  ): {
    geo: THREE.BufferGeometry;
    restPos: Float32Array;
    hangWeights: Float32Array;
    posAttr: THREE.BufferAttribute;
  } {
    const nU = 36; // wraps around from front-left clasp -> left shoulder -> back -> right shoulder -> front-right clasp!
    const nV = 22; // neck collar -> shoulder drape -> flowing bottom hem
    const pos: number[] = [];
    const uv: number[] = [];
    const hang: number[] = [];
    const idx: number[] = [];

    const cloakH = topY - bottomY;

    for (let iv = 0; iv <= nV; iv++) {
      const vf = iv / nV; // 0 = neck collar, 1 = flowing hem
      for (let iu = 0; iu <= nU; iu++) {
        const uf = iu / nU;
        // Azimuth wraps from front-left (+0.32 rad) around the BACK (-PI/+PI) to front-right (-0.32 rad)
        // Center of cloak (uf = 0.5) is directly at the BACK (theta = PI)!
        const theta = lerp(0.36, Math.PI * 2 - 0.36, uf);
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);
        const isFrontEdge = smoothstep(0.22, 0.0, Math.min(uf, 1.0 - uf));
        const isBack = smoothstep(0.18, 0.42, Math.min(uf, 1.0 - uf));

        // Anatomically fitted collar -> wide shoulders -> sweeping pleated cloak hem
        const collarR = 20.5;
        const shoulderR = shoulderHalfX + 6.0;
        const hemR = shoulderHalfX + 26.0;

        let rX: number;
        let rZ: number;
        if (vf < 0.24) {
          const t = smoothstep(0.0, 0.24, vf);
          rX = lerp(collarR, shoulderR, t);
          rZ = lerp(collarR * 0.92, shoulderR * 0.62, t);
        } else {
          const t = (vf - 0.24) / 0.76;
          rX = lerp(shoulderR, hemR, Math.pow(t, 0.88));
          rZ = lerp(shoulderR * 0.62, hemR * 0.68, Math.pow(t, 0.92));
        }

        // Raised folded hood collar ridge near neck back (`vf ~ 0.06..0.18`)
        const hoodRoll = isBack * Math.sin(clamp(vf / 0.22, 0, 1) * Math.PI) * 7.5;
        // Deep dramatic vertical cloak folds growing toward bottom hem
        const clothFold = Math.sin(uf * Math.PI * 10.0) * (1.2 + vf * 6.5);

        // Front panels cut shorter & curve slightly open at chest like the real Survey Corps cape!
        const localDrop = cloakH * (1.0 - isFrontEdge * 0.34);
        const y = topY + hoodRoll * 0.65 - vf * localDrop - Math.abs(sinT) * 4.0 * smoothstep(0, 0.25, vf);

        const x = sinT * (rX + clothFold * 0.55);
        const z = backZ * 0.35 + cosT * (rZ + clothFold) - hoodRoll * 0.85 - vf * 12.0 * isBack;

        pos.push(x, y, z);
        uv.push(uf, vf);
        hang.push(Math.pow(clamp((vf - 0.16) / 0.84, 0, 1), 1.45));
      }
    }

    const row = nU + 1;
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const a = iv * row + iu;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    const restPos = new Float32Array(pos);
    const posAttr = new THREE.BufferAttribute(new Float32Array(pos), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    return { geo, restPos, hangWeights: new Float32Array(hang), posAttr };
  }

  private buildCraniumBasis(
    tx: number, ty: number, tz: number,
    lx: number, ly: number, lz: number,
    rx: number, ry: number, rz: number,
    fx: number, fy: number, fz: number,
    bx: number, by: number, bz: number
  ) {
    const cx = (lx + rx + fx + bx) * 0.25;
    const cy = (ly + ry + fy + by) * 0.25;
    const cz = (lz + rz + fz + bz) * 0.25;
    let rX = rx - lx, rY = ry - ly, rZ = rz - lz;
    const span = Math.hypot(rX, rY, rZ) || 50;
    rX /= span; rY /= span; rZ /= span;
    let fX = fx - bx, fY = fy - by, fZ = fz - bz;
    const dot = fX * rX + fY * rY + fZ * rZ;
    fX -= rX * dot; fY -= rY * dot; fZ -= rZ * dot;
    const fl = Math.hypot(fX, fY, fZ) || 1;
    fX /= fl; fY /= fl; fZ /= fl;
    let uX = fY * rZ - fZ * rY, uY = fZ * rX - fX * rZ, uZ = fX * rY - fY * rX;
    const ul = Math.hypot(uX, uY, uZ) || 1;
    uX /= ul; uY /= ul; uZ /= ul;
    if ((tx - cx) * uX + (ty - cy) * uY + (tz - cz) * uZ < 0) {
      uX = -uX; uY = -uY; uZ = -uZ; fX = -fX; fY = -fY; fZ = -fZ;
    }
    rX = uY * fZ - uZ * fY; rY = uZ * fX - uX * fZ; rZ = uX * fY - uY * fX;
    const rl = Math.hypot(rX, rY, rZ) || 1;
    rX /= rl; rY /= rl; rZ /= rl;
    return { cx, cy, cz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ, span };
  }

  private measureHeadAnchors(shell: MeshShell) {
    const V = shell.verts.length;
    let iTop = 0, iLeft = 0, iRight = 0, iFront = 0, iBack = 0;
    let maxY = -1e9, minX = 1e9, maxX = -1e9, maxZ = -1e9, minZ = 1e9;
    for (let i = 0; i < V; i++) {
      const x = shell.restX[i], y = shell.restY[i], z = shell.restZ[i];
      if (y < 118) continue;
      if (y > maxY) { maxY = y; iTop = i; }
      if (y > 144 && y < 170) {
        if (x < minX) { minX = x; iLeft = i; }
        if (x > maxX) { maxX = x; iRight = i; }
        if (Math.abs(x) < 10 && z > maxZ) { maxZ = z; iFront = i; }
        if (Math.abs(x) < 12 && z < minZ) { minZ = z; iBack = i; }
      }
    }
    const b = this.buildCraniumBasis(
      shell.restX[iTop], shell.restY[iTop], shell.restZ[iTop],
      shell.restX[iLeft], shell.restY[iLeft], shell.restZ[iLeft],
      shell.restX[iRight], shell.restY[iRight], shell.restZ[iRight],
      shell.restX[iFront], shell.restY[iFront], shell.restZ[iFront],
      shell.restX[iBack], shell.restY[iBack], shell.restZ[iBack]
    );
    return {
      idx: [iTop, iLeft, iRight, iFront, iBack] as [number, number, number, number, number],
      center: [b.cx, b.cy, b.cz] as [number, number, number],
      r: [b.rX, b.rY, b.rZ] as [number, number, number],
      u: [b.uX, b.uY, b.uZ] as [number, number, number],
      f: [b.fX, b.fY, b.fZ] as [number, number, number],
      span: b.span || 50,
    };
  }

  /**
   * Builds 100% custom polygonal sculpted anime hair directly on `this.fitMap`
   * (ZERO SphereGeometry, ZERO ConeGeometry, ZERO CylinderGeometry!).
   */
  private ensureHairStyle(style: PixelHairStyleId): void {
    if (this.builtHairStyle === style) return;
    this.builtHairStyle = style;

    const fit = this.fitMap;
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const sway: number[] = [];
    const idx: number[] = [];

    const addRibbon = (
      ctrl: Pt3[],
      wRoot: number,
      wMid: number,
      wTip: number,
      arch: number,
      swayMax: number,
      nLen = 12,
      nCross = 4
    ) => {
      const curve = sampleSmoothCurve(ctrl, nLen);
      const baseV = pos.length / 3;

      for (let i = 0; i < nLen; i++) {
        const tv = i / (nLen - 1);
        const p = curve[i];
        const p0 = curve[Math.max(0, i - 1)];
        const p1 = curve[Math.min(nLen - 1, i + 1)];

        let tx = p1.x - p0.x, ty = p1.y - p0.y, tz = p1.z - p0.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;

        let ox = p.x, oy = (p.y - (fit.cy - 4)) * 0.85, oz = p.z - fit.cz;
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol; oy /= ol; oz /= ol;

        let bx = ty * oz - tz * oy, by = tz * ox - tx * oz, bz = tx * oy - ty * ox;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl; by /= bl; bz /= bl;

        let nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const halfW = tv < 0.45
          ? lerp(wRoot, wMid, smoothstep(0, 0.45, tv))
          : lerp(wMid, wTip, smoothstep(0.45, 1, tv));
        const archAmp = arch * Math.sin(clamp(tv, 0.05, 0.96) * Math.PI);

        for (let j = 0; j < nCross; j++) {
          const uf = j / (nCross - 1);
          const s = uf * 2.0 - 1.0;
          const aOff = (1.0 - s * s) * archAmp;
          pos.push(
            p.x + bx * (s * halfW) + nx * aOff,
            p.y + by * (s * halfW) + ny * aOff,
            p.z + bz * (s * halfW) + nz * aOff
          );
          let vnx = nx + bx * (s * 0.36);
          let vny = ny + by * (s * 0.36);
          let vnz = nz + bz * (s * 0.36);
          const vnl = Math.hypot(vnx, vny, vnz) || 1;
          norm.push(vnx / vnl, vny / vnl, vnz / vnl);
          uv.push(uf, tv);
          sway.push(swayMax * Math.pow(tv, 1.5));
        }
      }

      for (let i = 0; i < nLen - 1; i++) {
        for (let j = 0; j < nCross - 1; j++) {
          const a = baseV + i * nCross + j;
          const b = a + 1;
          const c = a + nCross;
          const d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    };

    // 1. Sealed Polygonal Skull Crown Cap fitted directly onto `fit.sampleSkull` (ZERO spheres!)
    {
      const nU = 36;
      const nV = 12;
      const baseV = pos.length / 3;
      const apex = fit.sampleRawPolar(0, 0.002, style === 'chanel' ? 5.2 : 4.2);

      for (let iv = 0; iv <= nV; iv++) {
        const vf = iv / nV;
        for (let iu = 0; iu <= nU; iu++) {
          const theta = (iu / nU) * Math.PI * 2 - Math.PI;
          const absT = Math.abs(theta);
          let p: Pt3;
          if (iv === 0) {
            p = apex;
          } else {
            const loft = lerp(style === 'chanel' ? 5.2 : 4.2, 1.6, vf);
            const maxPhi = style === 'levi'
              ? lerp(0.84, 0.72, smoothstep(1.6, Math.PI, absT)) // crisp Levi undercut back taper!
              : 0.90;
            p = fit.sampleSkull(theta, vf * maxPhi, loft);
            if (absT > 1.18 && absT < 1.76 && vf > 0.65) {
              const earArch = Math.exp(-Math.pow((absT - 1.46) / 0.22, 2)) * smoothstep(0.65, 1.0, vf);
              p.y += earArch * 4.5;
            }
          }
          const nx = p.x, ny = p.y - fit.cy, nz = p.z - fit.cz;
          const nl = Math.hypot(nx, ny, nz) || 1;
          pos.push(p.x, p.y, p.z);
          norm.push(nx / nl, ny / nl, nz / nl);
          uv.push(iu / nU, vf);
          sway.push(0.0);
        }
      }

      const row = nU + 1;
      for (let iv = 0; iv < nV; iv++) {
        for (let iu = 0; iu < nU; iu++) {
          const a = baseV + iv * row + iu;
          const b = a + 1;
          const c = a + row;
          const d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    }

    if (style === 'princessEliana') {
      // Princess Eliana vibrant crimson-red long royal hair (center-parted forehead bangs,
      // twin front shoulder locks, and waist-length pleated royal back cascade!)
      this.hairMat.uniforms.uBaseColor.value.set('#b82624');

      // 1. Center-parted royal bangs framing forehead beneath the golden crown
      const bangs = [-0.96, -0.74, -0.52, -0.30, -0.14, 0.14, 0.30, 0.52, 0.74, 0.96];
      for (let i = 0; i < bangs.length; i++) {
        const th = bangs[i];
        const sgn = th >= 0 ? 1 : -1;
        const seed = hash01(i * 15.7 + 2.3);
        const p0 = fit.sampleSkull(th * 0.42, 0.18, 4.5);
        const p1 = fit.sampleSkull(th * 0.84, 0.55, 4.3);
        const p2 = fit.clampEyeClearance(fit.sampleSkull(th, 0.92, 3.3), 0.7);
        const p3: Pt3 = {
          x: p2.x + sgn * (2.4 + Math.abs(th) * 2.2),
          y: p2.y - lerp(11.0, 17.5, Math.abs(th)) - seed * 2.5,
          z: p2.z + 1.4,
        };
        addRibbon([p0, p1, p2, p3], 3.4, 5.2, 0.7, 1.2, 0.22);
      }

      // 2. Twin sculpted front cheek & shoulder-draped locks falling forward over collarbone
      for (const side of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const th = side * (0.94 + j * 0.11);
          const p0 = fit.sampleSkull(th * 0.48, 0.20, 4.8);
          const p1 = fit.sampleSkull(th, 0.60, 4.6);
          const p2 = {
            x: (fit.earX + 2.5 + j * 1.8) * side,
            y: fit.earLobeY + 1.0,
            z: fit.earBackZ + 6.5 - j * 1.2,
          };
          const p3 = {
            x: p2.x + side * 2.2,
            y: fit.chinY - 22.0 - j * 5.0,
            z: p2.z + 4.5,
          };
          const p4 = {
            x: p3.x * 0.92,
            y: fit.chinY - 54.0 - j * 7.0,
            z: p3.z + 2.5,
          };
          addRibbon([p0, p1, p2, p3, p4], 3.8, 6.2, 1.3, 1.35, 0.75);
        }
      }

      // 3. Full waist-length royal back hair cascade (26 sculpted ribbons flowing down to waist Y ~ -55)
      const nBack = 26;
      for (let i = 0; i < nBack; i++) {
        const rawT = lerp(1.18, Math.PI * 2 - 1.18, i / (nBack - 1));
        const th = rawT > Math.PI ? rawT - Math.PI * 2 : rawT;
        const absT = Math.abs(th);
        const seed = hash01(i * 29.3 + 8.4);
        const p0 = fit.sampleSkull(th * 0.42, 0.15, 5.2);
        const p1 = fit.sampleSkull(th * 0.85, 0.56, 5.2);
        const p2 = fit.guideBehindEar(fit.sampleSkull(th, 0.88, 4.8), absT < 1.85);
        const rXZ = Math.hypot(p2.x, p2.z - fit.cz) || 1;
        const ux = p2.x / rXZ;
        const uz = (p2.z - fit.cz) / rXZ;
        const p3: Pt3 = {
          x: p2.x + ux * 6.5 + (seed - 0.5) * 3.5,
          y: fit.napeY - 22.0,
          z: p2.z + uz * 6.0 - 4.5,
        };
        const p4: Pt3 = {
          x: p3.x * 1.12,
          y: fit.napeY - 72.0,
          z: p3.z - 7.5,
        };
        const p5: Pt3 = {
          x: p4.x * 1.06,
          y: fit.napeY - 126.0 - seed * 14.0,
          z: p4.z - 4.0,
        };
        addRibbon([p0, p1, p2, p3, p4, p5], 4.6, 8.2, 1.8, 1.4, 1.15, 14);
      }
    } else if (style === 'levi') {
      // Levi Ackerman sleek raven-black parted undercut locks (100% custom polygonal ribbons!)
      this.hairMat.uniforms.uBaseColor.value.set('#1c1f28');

      // Parted front curtain bangs + sharp anime strands skimming above eyes & temples
      const frontAngles = [-1.05, -0.82, -0.58, -0.34, -0.14, 0.10, 0.30, 0.56, 0.82, 1.06];
      for (let i = 0; i < frontAngles.length; i++) {
        const th = frontAngles[i];
        const sgn = th >= 0 ? 1 : -1;
        const seed = hash01(i * 19.3 + 4.2);
        const p0 = fit.sampleSkull(th * 0.45, 0.16, 4.6);
        const p1 = fit.sampleSkull(th * 0.85, 0.56, 4.4);
        const p2 = fit.clampEyeClearance(fit.sampleSkull(th, 0.94, 3.2), Math.abs(th) < 0.45 ? -1.8 : 0.4);
        const p3: Pt3 = {
          x: p2.x + sgn * (1.8 + Math.abs(th) * 2.5),
          y: p2.y - lerp(11.5, 16.5, Math.abs(th) / 1.1) - seed * 3.5,
          z: p2.z + (Math.abs(th) < 0.55 ? 2.0 : -1.5),
        };
        addRibbon([p0, p1, p2, p3], 3.4, 5.2, 0.6, 1.15, 0.28 + seed * 0.15);
      }

      // Layered undercut outer perimeter locks wrapping above ears & upper occiput (tapered clean!)
      const nSideBack = 20;
      for (let i = 0; i < nSideBack; i++) {
        const rawT = lerp(1.16, Math.PI * 2 - 1.16, i / (nSideBack - 1));
        const th = rawT > Math.PI ? rawT - Math.PI * 2 : rawT;
        const absT = Math.abs(th);
        const seed = hash01(i * 31.7 + 7.1);
        const p0 = fit.sampleSkull(th * 0.5, 0.14, 4.8);
        const p1 = fit.sampleSkull(th, 0.52, 4.8);
        const p2 = fit.guideBehindEar(fit.sampleSkull(th, 0.84, 4.0), absT < 1.85);
        const drop = lerp(fit.earLobeY + 5.0, fit.earLobeY + 12.0, smoothstep(1.6, Math.PI, absT)) + (seed - 0.5) * 4.0;
        const p3: Pt3 = {
          x: p2.x * 1.04,
          y: drop,
          z: p2.z * 1.02 - 1.8,
        };
        addRibbon([p0, p1, p2, p3], 3.8, 6.2, 1.0, 1.25, 0.42);
      }
    } else if (style === 'hange') {
      // Hange Zoë dark chestnut messy anime hair + dynamic high ponytail!
      this.hairMat.uniforms.uBaseColor.value.set('#3d241b');

      // Messy spiky-tapered bangs & side framing locks
      const bangs = [-1.08, -0.82, -0.52, -0.22, 0.08, 0.34, 0.62, 0.88, 1.10];
      for (let i = 0; i < bangs.length; i++) {
        const th = bangs[i];
        const sgn = th >= 0 ? 1 : -1;
        const seed = hash01(i * 23.1 + 1.9);
        const p0 = fit.sampleSkull(th * 0.4, 0.16, 4.5);
        const p1 = fit.sampleSkull(th, 0.68, 4.2);
        const p2 = fit.clampEyeClearance(fit.sampleSkull(th, 0.96, 3.2), 0.2);
        const p3: Pt3 = {
          x: p2.x + sgn * (4.0 + seed * 3.5),
          y: p2.y - lerp(12.0, 22.0, Math.abs(th) / 1.1) - seed * 4.0,
          z: p2.z + 1.5,
        };
        addRibbon([p0, p1, p2, p3], 3.2, 4.8, 0.6, 1.1, 0.45);
      }

      // High windswept messy ponytail sculpted from 14 layered ribbons anchored at upper back crown!
      const tiePt = fit.sampleSkull(Math.PI, 0.42, 4.5);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const seed = hash01(i * 41.3 + 5.7);
        const spreadX = Math.cos(ang) * (10.0 + seed * 12.0);
        const spreadY = Math.sin(ang) * (8.0 + seed * 10.0);
        const p0 = { x: tiePt.x + Math.cos(ang) * 2.5, y: tiePt.y + Math.sin(ang) * 2.5, z: tiePt.z };
        const p1 = { x: tiePt.x + spreadX * 0.55, y: tiePt.y + 8.0 + spreadY * 0.4, z: tiePt.z - 14.0 - seed * 6.0 };
        const p2 = { x: tiePt.x + spreadX * 1.05, y: tiePt.y - 6.0 + spreadY * 0.65, z: tiePt.z - 26.0 - seed * 10.0 };
        const p3 = { x: tiePt.x + spreadX * 1.35, y: tiePt.y - 24.0 + spreadY * 0.5, z: tiePt.z - 32.0 - seed * 12.0 };
        addRibbon([p0, p1, p2, p3], 3.0, 5.2, 0.7, 1.2, 1.15);
      }
    } else if (style === 'animeLong') {
      // Flowing anime long hair (deep espresso-black) with forehead bangs, twin side locks & back cascade
      this.hairMat.uniforms.uBaseColor.value.set('#1e1a22');

      // 1. Soft anime bangs across forehead
      const bangs = [-0.95, -0.72, -0.48, -0.24, -0.05, 0.15, 0.38, 0.62, 0.85];
      for (let i = 0; i < bangs.length; i++) {
        const th = bangs[i];
        const sgn = th >= 0 ? 1 : -1;
        const seed = hash01(i * 17.3 + 3.1);
        const p0 = fit.sampleSkull(th * 0.45, 0.18, 4.4);
        const p1 = fit.sampleSkull(th * 0.82, 0.55, 4.2);
        const p2 = fit.clampEyeClearance(fit.sampleSkull(th, 0.94, 3.2), 0.5);
        const p3: Pt3 = {
          x: p2.x + sgn * (2.0 + seed * 2.5),
          y: p2.y - lerp(13.0, 18.0, Math.abs(th)) - seed * 3.0,
          z: p2.z + 1.2,
        };
        addRibbon([p0, p1, p2, p3], 3.2, 5.0, 0.6, 1.15, 0.25);
      }

      // 2. Twin face-framing side strands falling past clavicle
      for (const side of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const th = side * (0.92 + j * 0.12);
          const p0 = fit.sampleSkull(th * 0.5, 0.22, 4.6);
          const p1 = fit.sampleSkull(th, 0.62, 4.4);
          const p2 = { x: fit.earX * side + side * (3.0 + j * 2.0), y: fit.earLobeY, z: fit.earBackZ + 4.0 };
          const p3 = { x: p2.x + side * 2.0, y: fit.chinY - 18.0 - j * 6.0, z: p2.z + 2.0 };
          const p4 = { x: p3.x * 0.95, y: fit.chinY - 48.0 - j * 8.0, z: p3.z - 2.0 };
          addRibbon([p0, p1, p2, p3, p4], 3.6, 5.8, 1.2, 1.2, 0.85);
        }
      }

      // 3. Flowing layered back cascade drape down to mid-back
      const nBack = 22;
      for (let i = 0; i < nBack; i++) {
        const rawT = lerp(1.22, Math.PI * 2 - 1.22, i / (nBack - 1));
        const th = rawT > Math.PI ? rawT - Math.PI * 2 : rawT;
        const absT = Math.abs(th);
        const seed = hash01(i * 29.3 + 8.4);
        const p0 = fit.sampleSkull(th * 0.42, 0.15, 5.0);
        const p1 = fit.sampleSkull(th * 0.85, 0.58, 5.0);
        const p2 = fit.guideBehindEar(fit.sampleSkull(th, 0.88, 4.6), absT < 1.85);
        const rXZ = Math.hypot(p2.x, p2.z - fit.cz) || 1;
        const ux = p2.x / rXZ, uz = (p2.z - fit.cz) / rXZ;
        const p3: Pt3 = {
          x: p2.x + ux * 5.0 + (seed - 0.5) * 4.0,
          y: fit.napeY - 14.0,
          z: p2.z + uz * 5.0 - 2.0,
        };
        const p4: Pt3 = {
          x: p3.x * 1.05,
          y: fit.napeY - 42.0 - seed * 12.0,
          z: p3.z * 1.02 - 4.0,
        };
        addRibbon([p0, p1, p2, p3, p4], 4.2, 7.2, 1.6, 1.25, 1.1);
      }
    } else {
      // Sleek Pearl-Platinum Chanel Bob fitted cleanly via HeadHairFitMap!
      this.hairMat.uniforms.uBaseColor.value.set('#d2d7e0');
      const nBob = 26;
      for (let i = 0; i < nBob; i++) {
        const rawT = lerp(1.18, Math.PI * 2 - 1.18, i / (nBob - 1));
        const th = rawT > Math.PI ? rawT - Math.PI * 2 : rawT;
        const absT = Math.abs(th);
        const backMask = smoothstep(1.7, Math.PI, absT);
        const p0 = fit.sampleSkull(th * 0.45, 0.10, 5.4);
        const p1 = fit.sampleSkull(th, 0.54, 5.6);
        const p2 = fit.guideBehindEar(fit.sampleSkull(th, 0.76, 5.8), absT < 1.85);
        const rXZ = Math.hypot(p2.x, p2.z - fit.cz) || 1;
        const ux = p2.x / rXZ, uz = (p2.z - fit.cz) / rXZ;
        const dropY = lerp(fit.chinY + 2.5, fit.napeY + 2.0, backMask);
        const p3: Pt3 = { x: p2.x + ux * 6.8, y: lerp(p2.y, dropY, 0.58), z: p2.z + uz * 6.8 };
        const p4: Pt3 = { x: p2.x + ux * 1.4, y: dropY, z: p2.z + uz * 1.4 };
        addRibbon([p0, p1, p2, p3, p4], 4.0, 6.8, 2.0, 1.3, 0.82);
      }
      // Sleek right sweeping diagonal wave
      for (let i = 0; i < 4; i++) {
        const p0 = fit.sampleSkull(-0.22 + i * 0.04, 0.24 + i * 0.14, 5.2);
        const p1 = fit.clampEyeClearance(fit.sampleSkull(0.28, 0.65 + i * 0.08, 5.0), 2.4);
        const p2 = fit.guideBehindEar(
          { x: fit.earX + 4.2, y: fit.earTopY - i * 2.2, z: fit.earBackZ - 1.5 },
          true
        );
        addRibbon([p0, p1, p2], 3.6, 5.8, 2.2, 0.9, 0.25);
      }
    }

    this.hairRestLocalPos = new Float32Array(pos);
    this.hairRestLocalNorm = new Float32Array(norm);
    this.hairSwayWeights = new Float32Array(sway);

    this.hairPosAttr = new THREE.BufferAttribute(new Float32Array(pos), 3);
    this.hairPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.hairNormAttr = new THREE.BufferAttribute(new Float32Array(norm), 3);
    this.hairNormAttr.setUsage(THREE.DynamicDrawUsage);

    this.hairGeo.setAttribute('position', this.hairPosAttr);
    this.hairGeo.setAttribute('normal', this.hairNormAttr);
    this.hairGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    this.hairGeo.setIndex(idx);
    this.hairGeo.computeBoundingSphere();
  }

  private syncHairToLiveHead(time: number, windStrength: number): void {
    if (!this.hairPosAttr || !this.hairNormAttr) return;
    const [iTop, iLeft, iRight, iFront, iBack] = this.headAnchorIdx;
    const vt = this.workShell.verts[iTop];
    const vl = this.workShell.verts[iLeft];
    const vr = this.workShell.verts[iRight];
    const vf = this.workShell.verts[iFront];
    const vb = this.workShell.verts[iBack];

    const f = this.buildCraniumBasis(
      vt.x, vt.y, vt.z,
      vl.x, vl.y, vl.z,
      vr.x, vr.y, vr.z,
      vf.x, vf.y, vf.z,
      vb.x, vb.y, vb.z
    );
    const sc = clamp(f.span / this.headSpanRest, 0.75, 1.35);

    const pArr = this.hairPosAttr.array as Float32Array;
    const nArr = this.hairNormAttr.array as Float32Array;
    const restP = this.hairRestLocalPos;
    const restN = this.hairRestLocalNorm;
    const sw = this.hairSwayWeights;
    const count = sw.length;

    const [acx, acy, acz] = this.headAnchorCenterRest;
    const [rr0, rr1, rr2] = this.headRestR;
    const [ru0, ru1, ru2] = this.headRestU;
    const [rf0, rf1, rf2] = this.headRestF;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const w = sw[i] * windStrength;
      const wave = w > 0.001 ? Math.sin(time * 4.5 + restP[i3] * 0.08) * 3.8 * w : 0;
      const lx = restP[i3] + wave;
      const ly = restP[i3 + 1] + Math.abs(wave) * 0.25;
      const lz = restP[i3 + 2] - Math.abs(wave) * 0.45;

      const dx = lx - acx, dy = ly - acy, dz = lz - acz;
      const cR = (dx * rr0 + dy * rr1 + dz * rr2) * sc;
      const cU = (dx * ru0 + dy * ru1 + dz * ru2) * sc;
      const cF = (dx * rf0 + dy * rf1 + dz * rf2) * sc;

      pArr[i3] = f.cx + f.rX * cR + f.uX * cU + f.fX * cF;
      pArr[i3 + 1] = f.cy + f.rY * cR + f.uY * cU + f.fY * cF;
      pArr[i3 + 2] = f.cz + f.rZ * cR + f.uZ * cU + f.fZ * cF;

      const nx = restN[i3], ny = restN[i3 + 1], nz = restN[i3 + 2];
      const nR = nx * rr0 + ny * rr1 + nz * rr2;
      const nU = nx * ru0 + ny * ru1 + nz * ru2;
      const nF = nx * rf0 + ny * rf1 + nz * rf2;
      nArr[i3] = f.rX * nR + f.uX * nU + f.fX * nF;
      nArr[i3 + 1] = f.rY * nR + f.uY * nU + f.fY * nF;
      nArr[i3 + 2] = f.rZ * nR + f.uZ * nU + f.fZ * nF;
    }

    this.hairPosAttr.needsUpdate = true;
    this.hairNormAttr.needsUpdate = true;

    // Also sync Princess Eliana's 3D Golden Crown to the exact same live 5-vertex cranium basis!
    if (this.crownMesh.visible) {
      const cpArr = this.crownPosAttr.array as Float32Array;
      const cnArr = this.crownNormAttr.array as Float32Array;
      const cRestP = this.crownRestPos;
      const cRestN = this.crownRestNorm;
      const cCount = cRestP.length / 3;
      for (let i = 0; i < cCount; i++) {
        const i3 = i * 3;
        const dx = cRestP[i3] - acx;
        const dy = cRestP[i3 + 1] - acy;
        const dz = cRestP[i3 + 2] - acz;
        const cR = (dx * rr0 + dy * rr1 + dz * rr2) * sc;
        const cU = (dx * ru0 + dy * ru1 + dz * ru2) * sc;
        const cF = (dx * rf0 + dy * rf1 + dz * rf2) * sc;
        cpArr[i3] = f.cx + f.rX * cR + f.uX * cU + f.fX * cF;
        cpArr[i3 + 1] = f.cy + f.rY * cR + f.uY * cU + f.fY * cF;
        cpArr[i3 + 2] = f.cz + f.rZ * cR + f.uZ * cU + f.fZ * cF;

        const nx = cRestN[i3], ny = cRestN[i3 + 1], nz = cRestN[i3 + 2];
        const nR = nx * rr0 + ny * rr1 + nz * rr2;
        const nU = nx * ru0 + ny * ru1 + nz * ru2;
        const nF = nx * rf0 + ny * rf1 + nz * rf2;
        cnArr[i3] = f.rX * nR + f.uX * nU + f.fX * nF;
        cnArr[i3 + 1] = f.rY * nR + f.uY * nU + f.fY * nF;
        cnArr[i3 + 2] = f.rZ * nR + f.uZ * nU + f.fZ * nF;
      }
      this.crownPosAttr.needsUpdate = true;
      this.crownNormAttr.needsUpdate = true;
    }
  }

  /**
   * Returns the live 128x128 2D->3D gown pattern canvas so the UI studio can display a live preview!
   */
  public getGownPatternCanvas(): HTMLCanvasElement {
    return this.gownPatternCanvas;
  }

  /**
   * Paints a custom 2D pixel motif directly at normalized UV `(u, v)` on the 2D->3D gown pattern
   * and updates the 3D Texel-Splatted gown texture immediately!
   */
  private lastGownOpts: ScoutOutfitOptions = DEFAULT_SCOUT_OPTIONS;

  public paintGownPixelUV(
    u: number,
    v: number,
    colorHex: string,
    brushSize = 2,
    mirrorSymmetry = true
  ): void {
    const S = 128;
    const ctx = this.gownCustomPaintCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const px = Math.floor(clamp(u, 0, 0.999) * S);
    const py = Math.floor(clamp(v, 0, 0.999) * S);
    const half = Math.floor(brushSize / 2);
    if (colorHex === 'eraser') {
      ctx.clearRect(px - half, py - half, brushSize, brushSize);
      if (mirrorSymmetry) {
        const symPx = S - 1 - px;
        ctx.clearRect(symPx - half, py - half, brushSize, brushSize);
      }
    } else {
      ctx.fillStyle = colorHex;
      ctx.fillRect(px - half, py - half, brushSize, brushSize);
      if (mirrorSymmetry) {
        const symPx = S - 1 - px;
        ctx.fillRect(symPx - half, py - half, brushSize, brushSize);
      }
    }
    this.lastGownPatternKey = '';
    this.refreshGownPattern(this.lastGownOpts);
  }

  /**
   * Clears any user-drawn custom pixels on the 2D->3D gown layer, restoring the clean procedural pattern.
   */
  public clearCustomGownPaint(): void {
    const ctx = this.gownCustomPaintCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
    }
    this.lastGownPatternKey = '';
    this.refreshGownPattern(this.lastGownOpts);
  }

  public refreshGownPattern(opts: ScoutOutfitOptions): void {
    this.lastGownOpts = opts;
    const key = [
      opts.gownColor ?? '#a81c22',
      Boolean(opts.goldEmbroidery ?? true),
      Boolean(opts.corsetLacing ?? true),
      Boolean(opts.leatherBelt ?? true),
      Boolean(opts.laceCuffs ?? true),
    ].join('|');
    if (this.lastGownPatternKey === key) return;
    this.lastGownPatternKey = key;

    drawProceduralPrincessGownPattern(this.gownPatternCanvas, {
      baseRedHex: opts.gownColor ?? '#a81c22',
      goldEmbroidery: opts.goldEmbroidery ?? true,
      corsetLacing: opts.corsetLacing ?? true,
      leatherBelt: opts.leatherBelt ?? true,
      laceCuffs: opts.laceCuffs ?? true,
      customPaintCanvas: this.gownCustomPaintCanvas,
    });
    this.gownPatternTex.needsUpdate = true;
  }

  private applyPoseAndSync(
    pose: ActionPoseAngles,
    time: number,
    opts: ScoutOutfitOptions,
    sunsetWarmth: number,
    expression: FaceExpressionId,
    bladesVisible: boolean,
    windBoost: number,
    spinFlare: number
  ): void {
    this.sunsetWarmthUniform.value = sunsetWarmth;
    this.inspectAnatomyUniform.value = opts.inspectAnatomy ? 1.0 : 0.0;
    this.texelDensityUniform.value = opts.texelDensity ?? 64.0;
    this.ensureHairStyle(opts.hairStyle);
    if (opts.hairColor && opts.hairStyle === 'princessEliana') {
      this.hairMat.uniforms.uBaseColor.value.set(opts.hairColor);
    }
    this.setFacialExpression(expression);

    // 1. Evaluate 17-bone hierarchical skeleton & skin anatomical body with zero GC
    this.boneRig.evaluatePose(pose);

    const bp = this.bodyPosAttr.array as Float32Array;
    const bn = this.bodyNormAttr.array as Float32Array;
    this.boneRig.skinPositionsAndNormals(
      this.bodyRestPos,
      this.bodyRestNorm,
      this.bodySkin,
      bp,
      bn
    );
    this.bodyPosAttr.needsUpdate = true;
    this.bodyNormAttr.needsUpdate = true;

    // Copy skinned body positions into workShell.verts so socket-fitted eyes, mouth & 5-vertex hair follow seamlessly!
    const verts = this.workShell.verts;
    for (let i = 0; i < verts.length; i++) {
      const i3 = i * 3;
      verts[i].x = bp[i3];
      verts[i].y = bp[i3 + 1];
      verts[i].z = bp[i3 + 2];
    }

    // 1B. Sync socket-fitted polygonal eyes & mouth interior seal using live head-bone forward axis
    for (let e = 0; e < this.eyePatches.length; e++) {
      this.syncFittedEyePatch(this.eyePatches[e]);
    }
    if (this.mouthPatch) {
      this.syncFittedMouthPatch(this.mouthPatch);
    }

    const theme: OutfitThemeId = opts.outfitTheme ?? 'princess';
    const showCrown = !opts.inspectAnatomy && (opts.showCrown ?? (theme === 'princess'));
    this.crownMesh.visible = showCrown;

    if (theme === 'princess') {
      // Hide Scout & Casual garments
      this.jacketLayer.mesh.visible = false;
      this.waistSashLayer.mesh.visible = false;
      this.harnessLayer.mesh.visible = false;
      this.cravatMesh.visible = false;
      this.bladeLMesh.visible = false;
      this.bladeRMesh.visible = false;
      this.blusaLayer.mesh.visible = false;
      this.moletomLayer.mesh.visible = false;
      this.sneakersLayer.mesh.visible = false;

      // Update & show Princess Eliana 2D->3D Red Velvet Gown + Boots + Royal Cape
      this.refreshGownPattern(opts);
      const showGown = !opts.inspectAnatomy && (opts.showGown ?? true);
      const showBoots = !opts.inspectAnatomy && (opts.showBoots ?? true);
      const showCape = !opts.inspectAnatomy && opts.showCape;

      this.princessGownLayer.mesh.visible = showGown;
      if (showGown) this.syncSkinnedCleanLayer(this.princessGownLayer);

      this.princessBootsLayer.mesh.visible = showBoots;
      if (showBoots) this.syncSkinnedCleanLayer(this.princessBootsLayer);

      // Royal Red Velvet Cape (no Wings of Freedom emblem in Princess mode!)
      this.capeMesh.visible = showCape;
      this.capeMat.uniforms.uHasEmblem.value = 0.0;
      this.capeMat.uniforms.uBaseColor.value.set(opts.capeColor || '#98181e');
      if (showCape) {
        this.syncDrapedCape(time, opts, windBoost, spinFlare);
      }
    } else if (theme === 'casual') {
      // Hide Scout & Princess garments
      this.jacketLayer.mesh.visible = false;
      this.waistSashLayer.mesh.visible = false;
      this.harnessLayer.mesh.visible = false;
      this.cravatMesh.visible = false;
      this.capeMesh.visible = false;
      this.bladeLMesh.visible = false;
      this.bladeRMesh.visible = false;
      this.princessGownLayer.mesh.visible = false;
      this.princessBootsLayer.mesh.visible = false;

      // Show & skin Casual repeating-quad garments
      const showBlusa = !opts.inspectAnatomy && (opts.showBlusa ?? true);
      const showMoletom = !opts.inspectAnatomy && (opts.showMoletom ?? true);
      const showSneakers = !opts.inspectAnatomy && (opts.showSneakers ?? true);

      this.blusaLayer.mesh.visible = showBlusa;
      if (showBlusa) this.syncSkinnedCleanLayer(this.blusaLayer);

      this.moletomLayer.mesh.visible = showMoletom;
      if (showMoletom) this.syncSkinnedCleanLayer(this.moletomLayer);

      this.sneakersLayer.mesh.visible = showSneakers;
      if (showSneakers) this.syncSkinnedCleanLayer(this.sneakersLayer);
    } else {
      // Hide Casual & Princess garments
      this.blusaLayer.mesh.visible = false;
      this.moletomLayer.mesh.visible = false;
      this.sneakersLayer.mesh.visible = false;
      this.princessGownLayer.mesh.visible = false;
      this.princessBootsLayer.mesh.visible = false;

      const showJacket = !opts.inspectAnatomy && opts.showJacket;
      const showHarness = !opts.inspectAnatomy && opts.showHarness;
      const showCape = !opts.inspectAnatomy && opts.showCape;
      const showBlades = !opts.inspectAnatomy && bladesVisible;

      // 2. Skin Clean Continuous Edge-Loop Jacket, Waist Sash & Leather Harness
      this.jacketLayer.mesh.visible = showJacket;
      this.jacketLayer.mat.uniforms.uBaseColor.value.set(opts.jacketColor);
      if (showJacket) this.syncSkinnedCleanLayer(this.jacketLayer);

      this.waistSashLayer.mesh.visible = showHarness;
      this.harnessLayer.mesh.visible = showHarness;
      if (showHarness) {
        this.syncSkinnedCleanLayer(this.waistSashLayer);
        this.syncSkinnedCleanLayer(this.harnessLayer);
      }

      // 3. Skin sculpted pleated white Cravat
      this.cravatMesh.visible = showJacket;
      if (showJacket) {
        this.boneRig.skinPositionsAndNormals(
          this.cravatRestPos,
          this.cravatRestNorm,
          this.cravatSkin,
          this.cravatPosAttr.array as Float32Array,
          this.cravatNormAttr.array as Float32Array
        );
        this.cravatPosAttr.needsUpdate = true;
        this.cravatNormAttr.needsUpdate = true;
      }

      // 4. Skin Survey Corps Cloak/Cape + Wings of Freedom emblem
      this.capeMesh.visible = showCape;
      this.capeMat.uniforms.uHasEmblem.value = 1.0;
      this.capeMat.uniforms.uBaseColor.value.set(opts.capeColor);
      if (showCape) {
        this.syncDrapedCape(time, opts, windBoost, spinFlare);
      }

      // 5. Attach Twin ODM Ultrahard-Steel Blades directly to Left & Right Hand Bones!
      this.bladeLMesh.visible = showBlades;
      this.bladeRMesh.visible = showBlades;
      if (showBlades) {
        this.bladeLMesh.matrix.multiplyMatrices(this.boneRig.worldMatrices[7], this.bladeOffsetL);
        this.bladeRMesh.matrix.multiplyMatrices(this.boneRig.worldMatrices[10], this.bladeOffsetR);
      }
    }

    // 6. Sync sculpted anime hair (zero artificial wind when windStrength = 0 & calm idle)
    const hairWind = Math.max(opts.windStrength * 0.4, windBoost * 0.65);
    this.syncHairToLiveHead(time, hairWind);

    // 7. Sync 3D Quad Topology Wireframe & 17-Bone + 5-Finger Skeleton Study Overlays
    this.quadWireLines.visible = Boolean(opts.showQuadWireframe);
    const showSkel = Boolean(opts.showRigSkeleton);
    this.skelLines.visible = showSkel;
    this.skelJoints.visible = showSkel;
    if (showSkel) {
      this.syncSkeletonOverlay();
    }
  }

  private syncDrapedCape(
    time: number,
    opts: ScoutOutfitOptions,
    windBoost: number,
    spinFlare: number
  ): void {
    this.boneRig.skinPositionsAndNormals(
      this.capeRestPos,
      this.capeRestNorm,
      this.capeSkin,
      this.capeSkinnedPos,
      this.capeSkinnedNorm
    );

    const chestE = this.boneRig.worldMatrices[2].elements;
    const backX = -chestE[8];
    const backY = -chestE[9];
    const backZ = -chestE[10];
    const pelE = this.boneRig.worldMatrices[0].elements;
    const pelX = pelE[12];
    const pelZ = pelE[14];

    const wind = clamp(Math.max(opts.windStrength, windBoost), 0, 1);
    const wX = Math.sin(opts.windAngle);
    const wZ = -Math.cos(opts.windAngle);
    const cArr = this.capePosAttr.array as Float32Array;
    const hang = this.capeHangWeights;

    for (let i = 0; i < hang.length; i++) {
      const i3 = i * 3;
      const sx = this.capeSkinnedPos[i3];
      const sy = this.capeSkinnedPos[i3 + 1];
      const sz = this.capeSkinnedPos[i3 + 2];
      const h = hang[i];

      const phase =
        time * (5.2 + spinFlare * 7.5) +
        this.capeRestPos[i3] * 0.055 -
        this.capeRestPos[i3 + 1] * 0.032;
      const w1 = Math.sin(phase) * (10.0 + spinFlare * 14.0) * h * wind;
      const w2 = Math.cos(phase * 1.9 + 1.1) * 4.8 * h * wind;
      const billow = h * (26.0 * wind + spinFlare * 42.0);

      let radX = sx - pelX;
      let radZ = sz - pelZ;
      const radL = Math.hypot(radX, radZ) || 1;
      radX /= radL;
      radZ /= radL;

      cArr[i3] =
        sx +
        (wX * 0.45 + backX * 0.55) * (w1 + billow * 0.65) +
        radX * spinFlare * h * 48.0;
      cArr[i3 + 1] =
        sy +
        backY * billow * 0.35 +
        Math.sin(phase * 1.4) * 3.5 * h * wind +
        (billow * 0.16 + spinFlare * h * 26.0);
      cArr[i3 + 2] =
        sz +
        (wZ * 0.45 + backZ * 0.55) * (w1 + w2 + billow) +
        radZ * spinFlare * h * 48.0;
    }
    this.capePosAttr.needsUpdate = true;
    this.capeGeo.computeVertexNormals();
  }

  private syncSkeletonOverlay(): void {
    const posAttr = this.skelLineGeo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.skelLineGeo.attributes.color as THREE.BufferAttribute;
    const pArr = posAttr.array as Float32Array;
    const cArr = colAttr.array as Float32Array;

    const jPosAttr = this.skelJointGeo.attributes.position as THREE.BufferAttribute;
    const jColAttr = this.skelJointGeo.attributes.color as THREE.BufferAttribute;
    const jpArr = jPosAttr.array as Float32Array;
    const jcArr = jColAttr.array as Float32Array;

    pArr.fill(0);
    jpArr.fill(0);

    let segIdx = 0;
    let jointIdx = 0;

    const pushSeg = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      r: number,
      g: number,
      b: number
    ) => {
      if (segIdx >= 60) return;
      const base = segIdx * 6;
      pArr[base] = ax;
      pArr[base + 1] = ay;
      pArr[base + 2] = az;
      pArr[base + 3] = bx;
      pArr[base + 4] = by;
      pArr[base + 5] = bz;
      cArr[base] = r;
      cArr[base + 1] = g;
      cArr[base + 2] = b;
      cArr[base + 3] = r;
      cArr[base + 4] = g;
      cArr[base + 5] = b;
      segIdx++;
    };

    const pushJoint = (x: number, y: number, z: number, r: number, g: number, b: number) => {
      if (jointIdx >= 56) return;
      const base = jointIdx * 3;
      jpArr[base] = x;
      jpArr[base + 1] = y;
      jpArr[base + 2] = z;
      jcArr[base] = r;
      jcArr[base + 1] = g;
      jcArr[base + 2] = b;
      jointIdx++;
    };

    const getBoneWorldPos = (bIdx: number): [number, number, number] => {
      const e = this.boneRig.worldMatrices[bIdx].elements;
      return [e[12], e[13], e[14]];
    };

    const boneLinks: Array<[number, number, [number, number, number]]> = [
      [0, 1, [0.35, 0.92, 0.88]], // pelvis -> spine
      [1, 2, [0.35, 0.92, 0.88]], // spine -> chest
      [2, 3, [0.35, 0.92, 0.88]], // chest -> neck
      [3, 4, [0.35, 0.92, 0.88]], // neck -> head
      [2, 5, [0.35, 0.85, 0.98]], // chest -> shoulderL (+X)
      [5, 6, [0.35, 0.85, 0.98]], // shoulderL -> elbowL
      [6, 7, [0.35, 0.85, 0.98]], // elbowL -> wristL
      [2, 8, [0.98, 0.72, 0.25]], // chest -> shoulderR (-X)
      [8, 9, [0.98, 0.72, 0.25]], // shoulderR -> elbowR
      [9, 10, [0.98, 0.72, 0.25]], // elbowR -> wristR
      [0, 11, [0.35, 0.85, 0.98]], // pelvis -> hipL (+X)
      [11, 12, [0.35, 0.85, 0.98]], // hipL -> kneeL
      [12, 13, [0.35, 0.85, 0.98]], // kneeL -> ankleL
      [0, 14, [0.98, 0.72, 0.25]], // pelvis -> hipR (-X)
      [14, 15, [0.98, 0.72, 0.25]], // hipR -> kneeR
      [15, 16, [0.98, 0.72, 0.25]], // kneeR -> ankleR
    ];

    for (let i = 0; i < boneLinks.length; i++) {
      const [bA, bB, [r, g, b]] = boneLinks[i];
      const [ax, ay, az] = getBoneWorldPos(bA);
      const [bx, by, bz] = getBoneWorldPos(bB);
      pushSeg(ax, ay, az, bx, by, bz, r, g, b);
    }

    for (let b = 0; b < 17; b++) {
      const [x, y, z] = getBoneWorldPos(b);
      const isCenter = b <= 4;
      const isLeft = (b >= 5 && b <= 7) || (b >= 11 && b <= 13);
      pushJoint(
        x,
        y,
        z,
        isCenter ? 0.98 : isLeft ? 0.35 : 0.98,
        isCenter ? 0.92 : isLeft ? 0.88 : 0.72,
        isCenter ? 0.32 : isLeft ? 0.98 : 0.25
      );
    }

    // Add 5-finger articulated phalanges per hand transformed by live hand bone (bone 7 & bone 10)
    const rig = this.workShell.rig;
    const transformByHand = (bIdx: number, pt: [number, number, number]): [number, number, number] => {
      const rest = this.boneRig.restPos[bIdx];
      const lx = pt[0] - rest.x;
      const ly = pt[1] - rest.y;
      const lz = pt[2] - rest.z;
      const e = this.boneRig.worldMatrices[bIdx].elements;
      return [
        e[0] * lx + e[4] * ly + e[8] * lz + e[12],
        e[1] * lx + e[5] * ly + e[9] * lz + e[13],
        e[2] * lx + e[6] * ly + e[10] * lz + e[14],
      ];
    };

    const addFingerChains = (handRig: MeshShell['rig']['posX'], bHand: number, r: number, g: number, b: number) => {
      if (!handRig?.valid || !handRig.fingers) return;
      const wr = getBoneWorldPos(bHand);
      for (let f = 0; f < handRig.fingers.length; f++) {
        const fg = handRig.fingers[f];
        const j0 = transformByHand(bHand, fg.mcp);
        const j1 = transformByHand(bHand, fg.pip);
        const j2 = transformByHand(bHand, fg.dip);
        const tip = transformByHand(bHand, fg.tip);
        pushSeg(wr[0], wr[1], wr[2], j0[0], j0[1], j0[2], r, g, b);
        pushSeg(j0[0], j0[1], j0[2], j1[0], j1[1], j1[2], r, g, b);
        pushSeg(j1[0], j1[1], j1[2], j2[0], j2[1], j2[2], r, g, b);
        pushSeg(j2[0], j2[1], j2[2], tip[0], tip[1], tip[2], r, g, b);
        pushJoint(j0[0], j0[1], j0[2], r, g, b);
        pushJoint(j1[0], j1[1], j1[2], r, g, b);
        pushJoint(tip[0], tip[1], tip[2], 1.0, 0.96, 0.72);
      }
    };

    if (rig) {
      addFingerChains(rig.posX, 7, 0.42, 0.92, 1.0);
      addFingerChains(rig.negX, 10, 1.0, 0.76, 0.32);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    jPosAttr.needsUpdate = true;
    jColAttr.needsUpdate = true;
  }

  /**
   * Drives the full 10-second Levi Ackerman choreographed action sequence (17-bone rig,
   * clean-edge garments, twin ODM blades, sprite-swap expressions, and 2.5D pixel VFX!).
   */
  public updateAction10s(
    frame: LeviActionFrame,
    time: number,
    opts: ScoutOutfitOptions,
    sunsetWarmth: number
  ): void {
    const spinFlare = Math.max(frame.slashArcAlpha, frame.xSlashAlpha * 0.85);
    this.applyPoseAndSync(
      frame.pose,
      time,
      opts,
      sunsetWarmth,
      frame.expression,
      frame.bladesVisible,
      frame.windBoost,
      spinFlare
    );

    // Sync 2.5D Polygonal Action VFX to Levi's live pelvis world coordinates!
    const pelE = this.boneRig.worldMatrices[0].elements;
    const px = pelE[12];
    const py = pelE[13] + 55;
    const pz = pelE[14];

    const vfx = this.vfx;
    vfx.slashCycloneMesh.visible = frame.slashArcAlpha > 0.02;
    if (vfx.slashCycloneMesh.visible) {
      vfx.slashCycloneMat.uniforms.uAlpha.value = frame.slashArcAlpha;
      vfx.slashCycloneMesh.position.set(px, py, pz);
      vfx.slashCycloneMesh.rotation.set(0.18, frame.slashArcSpin, 0.12);
    }

    vfx.xSlashMesh.visible = frame.xSlashAlpha > 0.02;
    if (vfx.xSlashMesh.visible) {
      vfx.xSlashMat.uniforms.uAlpha.value = frame.xSlashAlpha;
      vfx.xSlashMesh.position.set(px, py + 8, pz + 32);
      const sc = 0.88 + frame.xSlashAlpha * 0.34;
      vfx.xSlashMesh.scale.set(sc, sc, sc);
    }

    vfx.sparksMesh.visible = frame.sparksAlpha > 0.02;
    if (vfx.sparksMesh.visible) {
      vfx.sparksMat.uniforms.uAlpha.value = frame.sparksAlpha;
      vfx.sparksMesh.position.set(px, py, pz);
      vfx.sparksMesh.rotation.set(time * 2.2, time * 8.5, 0);
      const sSc = 0.78 + (1.0 - frame.sparksAlpha) * 0.55;
      vfx.sparksMesh.scale.set(sSc, sSc, sSc);
    }

    vfx.speedLinesMesh.visible = frame.speedLinesAlpha > 0.02;
    if (vfx.speedLinesMesh.visible) {
      vfx.speedLinesMat.uniforms.uAlpha.value = frame.speedLinesAlpha;
      vfx.speedLinesMesh.position.set(px, py, pz);
      vfx.speedLinesMesh.rotation.y = time * 4.5;
    }

    vfx.dustMesh.visible = frame.dustAlpha > 0.02;
    if (vfx.dustMesh.visible) {
      vfx.dustMat.uniforms.uAlpha.value = frame.dustAlpha;
      const dSc = 0.55 + frame.dustProgress * 1.15;
      vfx.dustMesh.position.set(px, frame.dustProgress * 18, pz);
      vfx.dustMesh.scale.set(dSc, 0.75 + frame.dustProgress * 0.55, dSc);
      vfx.dustMesh.rotation.y = frame.dustProgress * 0.45;
    }
  }

  /**
   * Free Studio inspection & pose mode (uses the exact same 17-bone rig & clean garments!).
   */
  public update(time: number, opts: ScoutOutfitOptions, sunsetWarmth: number): void {
    const pose = evaluateFreeStudioPose(opts.action, time);
    this.applyPoseAndSync(
      pose,
      time,
      opts,
      sunsetWarmth,
      opts.expression,
      opts.showBlades,
      opts.action === 'idle' ? 0.0 : 0.35,
      0.0
    );

    // Hide 10s action VFX in free studio inspection mode
    this.vfx.slashCycloneMesh.visible = false;
    this.vfx.xSlashMesh.visible = false;
    this.vfx.sparksMesh.visible = false;
    this.vfx.speedLinesMesh.visible = false;
    this.vfx.dustMesh.visible = false;
  }

  private buildFittedEyePatch(
    shell: MeshShell,
    eyeRig: FaceSideEyeRig,
    bodyType: CharacterBodyType
  ): FittedEyePatch {
    const ring = new Int32Array(eyeRig.ring);
    const N = ring.length;

    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < N; k++) {
      const vi = ring[k];
      const x = shell.restX[vi];
      const y = shell.restY[vi];
      const z = shell.restZ[vi];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      cx += x;
      cy += y;
      cz += z;
    }
    cx /= N;
    cy /= N;
    cz /= N;

    const spanX = Math.max(4, maxX - minX);
    const spanY = Math.max(3, maxY - minY);
    const socketAspect = spanX / spanY;

    // 3 concentric rings (r = 1.08 behind eyelid rim, 0.65, 0.30) + 1 corneal apex center
    const ringScales = [1.08, 0.65, 0.30];
    const vertCount = N * 3 + 1;
    const pos = new Float32Array(vertCount * 3);
    const norm = new Float32Array(vertCount * 3);
    const uv = new Float32Array(vertCount * 2);

    const mapEyeUV = (wx: number, wy: number): [number, number] => {
      // u = 0 at inner corner, u = 1 at outer corner (mirrored cleanly by side)
      const rawU = (wx - minX) / spanX;
      const u = eyeRig.side > 0 ? rawU : 1.0 - rawU;
      const v = (wy - minY) / spanY;
      return [clamp(u, 0, 1), clamp(v, 0, 1)];
    };

    for (let r = 0; r < 3; r++) {
      const s = ringScales[r];
      for (let k = 0; k < N; k++) {
        const vi = ring[k];
        const px = cx + (shell.restX[vi] - cx) * s;
        const py = cy + (shell.restY[vi] - cy) * s;
        const [u, v] = mapEyeUV(px, py);
        const idx2 = (r * N + k) * 2;
        uv[idx2] = u;
        uv[idx2 + 1] = v;
      }
    }
    const [cu, cv] = mapEyeUV(cx, cy);
    uv[N * 3 * 2] = cu;
    uv[N * 3 * 2 + 1] = cv;

    const indices: number[] = [];
    for (let r = 0; r < 2; r++) {
      const aBase = r * N;
      const bBase = (r + 1) * N;
      for (let k = 0; k < N; k++) {
        const kn = (k + 1) % N;
        indices.push(aBase + k, aBase + kn, bBase + k);
        indices.push(aBase + kn, bBase + kn, bBase + k);
      }
    }
    const centerIdx = N * 3;
    const innerBase = 2 * N;
    for (let k = 0; k < N; k++) {
      const kn = (k + 1) % N;
      indices.push(innerBase + k, innerBase + kn, centerIdx);
    }

    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(norm, 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);

    const texMap = {} as Record<FaceExpressionId, THREE.CanvasTexture>;
    for (const expr of ALL_EXPRESSIONS) {
      texMap[expr] = createAnimeEyeTexture(bodyType, socketAspect, expr, eyeRig.side);
    }
    const mat = createAnimeEyeMaterial(texMap.stoic, this.keyDirUniform, this.sunsetWarmthUniform);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;

    const patch: FittedEyePatch = {
      side: eyeRig.side,
      ring,
      mesh,
      geo,
      mat,
      texMap,
      posAttr,
      normAttr,
    };
    this.syncFittedEyePatch(patch);
    return patch;
  }

  private syncFittedEyePatch(patch: FittedEyePatch): void {
    const verts = this.workShell.verts;
    const ring = patch.ring;
    const N = ring.length;
    const pArr = patch.posAttr.array as Float32Array;
    const nArr = patch.normAttr.array as Float32Array;

    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < N; k++) {
      const v = verts[ring[k]];
      cx += v.x;
      cy += v.y;
      cz += v.z;
    }
    cx /= N;
    cy /= N;
    cz /= N;

    // Transform local forward orbital normal by the live head bone (bone 4) so eyes stay locked during 720° spins!
    const hm = this.boneRig.worldMatrices[4].elements;
    const lfx = patch.side * 0.18;
    const lfz = 0.9836;
    let fx = hm[0] * lfx + hm[8] * lfz;
    let fy = hm[1] * lfx + hm[9] * lfz;
    let fz = hm[2] * lfx + hm[10] * lfz;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;

    const ringScales = [1.08, 0.65, 0.30];
    const ringForward = [-0.35, 0.72, 1.32];

    for (let r = 0; r < 3; r++) {
      const s = ringScales[r];
      const fwd = ringForward[r];
      for (let k = 0; k < N; k++) {
        const v = verts[ring[k]];
        const dx = v.x - cx;
        const dy = v.y - cy;
        const dz = v.z - cz;
        const i3 = (r * N + k) * 3;
        pArr[i3] = cx + dx * s + fx * fwd;
        pArr[i3 + 1] = cy + dy * s + fy * fwd;
        pArr[i3 + 2] = cz + dz * s + fz * fwd;

        let nx = fx + dx * 0.045 * s;
        let ny = fy + dy * 0.045 * s;
        let nz = fz + dz * 0.045 * s;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nArr[i3] = nx / nl;
        nArr[i3 + 1] = ny / nl;
        nArr[i3 + 2] = nz / nl;
      }
    }

    const c3 = N * 3 * 3;
    pArr[c3] = cx + fx * 1.52;
    pArr[c3 + 1] = cy + fy * 1.52;
    pArr[c3 + 2] = cz + fz * 1.52;
    nArr[c3] = fx;
    nArr[c3 + 1] = fy;
    nArr[c3 + 2] = fz;

    patch.posAttr.needsUpdate = true;
    patch.normAttr.needsUpdate = true;
  }

  private buildFittedMouthPatch(
    shell: MeshShell,
    mouthRing: number[],
    bodyType: CharacterBodyType
  ): FittedMouthPatch {
    const ring = new Int32Array(mouthRing);
    const N = ring.length;
    const pos = new Float32Array((N + 1) * 3);
    const norm = new Float32Array((N + 1) * 3);
    const uv = new Float32Array((N + 1) * 2);
    for (let k = 0; k <= N; k++) {
      norm[k * 3 + 2] = 1;
      uv[k * 2] = 0.5;
      uv[k * 2 + 1] = 0.5;
    }

    const indices: number[] = [];
    for (let k = 0; k < N; k++) {
      indices.push(k, (k + 1) % N, N);
    }

    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);

    const mat = createPixelCelMaterial({
      baseColor: bodyType === 'male' ? '#3d1c20' : '#58212a',
      doubleSide: true,
      keyDirUniform: this.keyDirUniform,
      sunsetWarmthUniform: this.sunsetWarmthUniform,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;

    const patch: FittedMouthPatch = { ring, mesh, geo, mat, posAttr };
    void shell;
    this.syncFittedMouthPatch(patch);
    return patch;
  }

  private syncFittedMouthPatch(patch: FittedMouthPatch): void {
    const verts = this.workShell.verts;
    const ring = patch.ring;
    const N = ring.length;
    const pArr = patch.posAttr.array as Float32Array;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < N; k++) {
      const v = verts[ring[k]];
      cx += v.x;
      cy += v.y;
      cz += v.z;
    }
    cx /= N;
    cy /= N;
    cz /= N;

    // Recess cleanly along live head-bone backward vector (-Z in head space)
    const hm = this.boneRig.worldMatrices[4].elements;
    const bx = -hm[8];
    const by = -hm[9];
    const bz = -hm[10];

    for (let k = 0; k < N; k++) {
      const v = verts[ring[k]];
      const i3 = k * 3;
      pArr[i3] = cx + (v.x - cx) * 1.06 + bx * 0.5;
      pArr[i3 + 1] = cy + (v.y - cy) * 1.06 + by * 0.5;
      pArr[i3 + 2] = cz + (v.z - cz) * 1.06 + bz * 0.5;
    }
    const c3 = N * 3;
    pArr[c3] = cx + bx * 1.5;
    pArr[c3 + 1] = cy + by * 1.5;
    pArr[c3 + 2] = cz + bz * 1.5;
    patch.posAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.bodyGeo.dispose();
    this.bodyMat.dispose();
    for (const expr of ALL_EXPRESSIONS) {
      this.faceOverlayTexMap[expr].dispose();
    }
    for (const ep of this.eyePatches) {
      ep.geo.dispose();
      ep.mat.dispose();
      for (const expr of ALL_EXPRESSIONS) {
        ep.texMap[expr].dispose();
      }
    }
    if (this.mouthPatch) {
      this.mouthPatch.geo.dispose();
      this.mouthPatch.mat.dispose();
    }
    this.jacketLayer.data.geo.dispose();
    this.jacketLayer.mat.dispose();
    this.waistSashLayer.data.geo.dispose();
    this.waistSashLayer.mat.dispose();
    this.harnessLayer.data.geo.dispose();
    this.harnessLayer.mat.dispose();
    this.blusaLayer.data.geo.dispose();
    this.blusaLayer.mat.dispose();
    this.moletomLayer.data.geo.dispose();
    this.moletomLayer.mat.dispose();
    this.sneakersLayer.data.geo.dispose();
    this.sneakersLayer.mat.dispose();
    this.princessGownLayer.data.geo.dispose();
    this.princessGownLayer.mat.dispose();
    this.princessBootsLayer.data.geo.dispose();
    this.princessBootsLayer.mat.dispose();
    this.gownPatternTex.dispose();
    this.crownGeo.dispose();
    this.crownMat.dispose();
    this.crownTex.dispose();
    this.cravatGeo.dispose();
    this.cravatMat.dispose();
    this.capeGeo.dispose();
    this.capeMat.dispose();
    this.crestTex.dispose();
    this.bladeLGeo.dispose();
    this.bladeRGeo.dispose();
    this.bladeMat.dispose();
    this.hairGeo.dispose();
    this.hairMat.dispose();
    this.quadWireGeo.dispose();
    this.quadWireMat.dispose();
    this.skelLineGeo.dispose();
    this.skelLineMat.dispose();
    this.skelJointGeo.dispose();
    this.skelJointMat.dispose();
    this.vfx.dispose();
  }
}
