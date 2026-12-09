import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Grid,
  Image as ImageIcon,
  Layers,
  Moon,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import basketballRefSheetUrl from '../assets/images/basketball_player_ref_sheet_1796772181539.jpg';
import basketballComparisonUrl from '../assets/images/basketball_v1_v2_v3_comparison.png';
import {
  ALL_BASKETBALL_LANDMARKS,
  BASKETBALL_LANDMARKS,
  BASKETBALL_LANDMARK_WIRE_CHAINS,
  BASKETBALL_ZONE_COLORS,
} from '../engine/basketballLandmarker';
import {
  type BasketballEyeballData,
  type BasketballMeshData,
  type BasketballRigParams,
  applyBasketballRigDeformation,
  buildBasketballPlayer3D,
  clearBasketballCache,
} from '../engine/basketballPlayer3DEngine';
import {
  ALL_BASKETBALL_V2_LANDMARKS,
  BASKETBALL_V2_LANDMARKS,
  BASKETBALL_V2_LANDMARK_WIRE_CHAINS,
} from '../engine/basketballV2Landmarker';
import {
  applyBasketballV2RigDeformation,
  buildBasketballV2Player3D,
  clearBasketballV2Cache,
} from '../engine/basketballV2Player3DEngine';
import {
  buildBasketballV3Painted3D,
  clearBasketballV3Cache,
  evaluateV3DeformedVertex3D,
  type BasketballV3ArticulationPose,
  type BasketballV3PaintedMesh,
} from '../engine/basketballV3PaintedCurved3D';
import type { CurvedFlowV3Triangle3D } from '../engine/basketballV3True3DHeadBuilder';

export type BasketballFocusId = 'full' | 'face' | 'hands' | 'shoes';
export type BasketballAngleId = 'front' | 'diag45' | 'profile' | 'back';
export type BasketballVersionId = 'v3' | 'v2' | 'v1';

export interface ExtendedBasketballRigParams extends BasketballRigParams {
  headYaw: number;
  headPitch: number;
}

const FOCUS_BOXES: Record<
  BasketballFocusId,
  { label: string; tx: number; ty: number; tz: number; dist: number }
> = {
  full: { label: 'Completo', tx: 0, ty: 650, tz: 0, dist: 2740 },
  face: { label: 'Rosto & Faixa', tx: 0, ty: 1126, tz: 18, dist: 380 },
  hands: { label: 'Mãos & Munhequeira', tx: 298, ty: 650, tz: 10, dist: 360 },
  shoes: { label: 'Bermuda & Tênis', tx: 0, ty: 155, tz: 20, dist: 680 },
};

const ANGLE_PRESETS: Record<
  BasketballAngleId,
  { label: string; yaw: number; pitch: number }
> = {
  front: { label: '0° Frente', yaw: 0, pitch: 0.02 },
  diag45: { label: '45° Diagonal', yaw: 0.62, pitch: 0.04 },
  profile: { label: '90° Perfil', yaw: Math.PI * 0.5, pitch: 0.02 },
  back: { label: '180° Costas', yaw: Math.PI, pitch: 0.03 },
};

const DEFAULT_RIG: ExtendedBasketballRigParams = {
  armPose: 0,
  fingerCurl: 0,
  blink: 0,
  mouthOpen: 0,
  smile: 0.08,
  eyeGazeX: 0,
  headYaw: 0,
  headPitch: 0,
};

export interface BasketballPlayer3DStageProps {
  darkBg: boolean;
  onToggleDarkBg: () => void;
  onSwitchToSora: () => void;
  onSwitchToMaya: () => void;
  onSwitchToIndigo360: () => void;
  onCloseToStudio: () => void;
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
      if (r.includes('swiftshader') || r.includes('llvmpipe') || r.includes('software')) {
        return true;
      }
    }
  } catch {
    // ignora falha de extensao
  }
  return false;
}

function buildPartGeometry(part: BasketballMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  geo.setAttribute('aRestPos', new THREE.BufferAttribute(part.restPositions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(part.colors, 3));
  geo.setAttribute('aMatType', new THREE.BufferAttribute(part.matType, 1));
  geo.setAttribute('aDetail', new THREE.BufferAttribute(part.detail, 1));
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  return geo;
}

function buildEyeballGeometry(eye: BasketballEyeballData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(eye.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(eye.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(eye.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(eye.indices, 1));
  return geo;
}

function buildLandmarkOverlayGeometries(version: BasketballVersionId): {
  pointsGeo: THREE.BufferGeometry;
  linesGeo: THREE.BufferGeometry;
} {
  const lms = version === 'v1' ? ALL_BASKETBALL_LANDMARKS : ALL_BASKETBALL_V2_LANDMARKS;
  const chains = version === 'v1' ? BASKETBALL_LANDMARK_WIRE_CHAINS : BASKETBALL_V2_LANDMARK_WIRE_CHAINS;
  const nPts = lms.length;
  const ptPos = new Float32Array(nPts * 3);
  const ptCol = new Float32Array(nPts * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < nPts; i++) {
    const lm = lms[i];
    ptPos[i * 3] = lm.pos[0];
    ptPos[i * 3 + 1] = lm.pos[1];
    ptPos[i * 3 + 2] = lm.pos[2];
    cTmp.set(BASKETBALL_ZONE_COLORS[lm.zone]);
    ptCol[i * 3] = cTmp.r;
    ptCol[i * 3 + 1] = cTmp.g;
    ptCol[i * 3 + 2] = cTmp.b;
  }

  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
  pointsGeo.setAttribute('color', new THREE.BufferAttribute(ptCol, 3));

  const lineCoords: number[] = [];
  const lineCols: number[] = [];
  for (const chain of chains) {
    cTmp.set(BASKETBALL_ZONE_COLORS[chain.zone]);
    for (let i = 0; i < chain.pts.length - 1; i++) {
      const a = chain.pts[i];
      const b = chain.pts[i + 1];
      lineCoords.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      lineCols.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
    }
  }

  const linesGeo = new THREE.BufferGeometry();
  linesGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lineCoords), 3));
  linesGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lineCols), 3));

  return { pointsGeo, linesGeo };
}

function buildTracingPlaneGeometry(panel: 'front' | 'diag45'): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const yMin = 25.21;
  const yMax = 1294.63;
  let xMin = -573.55;
  let xMax = 558.68;
  let uMin = 0.0;
  let uMax = 685.0 / 1376.0;

  if (panel === 'diag45') {
    xMin = -571.07;
    xMax = 571.07;
    uMin = 685.0 / 1376.0;
    uMax = 1.0;
  }

  const positions = new Float32Array([
    xMin, yMin, 0,
    xMax, yMin, 0,
    xMax, yMax, 0,
    xMin, yMax, 0,
  ]);
  const uvs = new Float32Array([
    uMin, 0.0,
    uMax, 0.0,
    uMax, 1.0,
    uMin, 1.0,
  ]);
  const normals = new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

// ============================================================================
// SHADER GPU DE CASCA PINTADA 3D (EXATAMENTE IGUAL AO DA ÍNDIGO)
// ============================================================================

const GPU_PAINTED_V3_VERTEX_SHADER = /* glsl */ `
  attribute vec3 color;
  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vColor = color;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GPU_PAINTED_V3_FRAGMENT_SHADER = /* glsl */ `
  uniform float uPaintStrength;
  uniform float uDarkBg;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float brushNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    if (!gl_FrontFacing) {
      N = -N;
    }

    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    // Protege linhas escuras (olhos, cílios, sobrancelhas, traços musculares) contra lavagem
    float isDarkInk = 1.0 - smoothstep(0.015, 0.085, luma);

    // Textura procedural anisotrópica de cerdas de pincel guache no espaço 3D contínuo
    vec2 strokeCoord = vec2(vWorldPos.x * 0.055 + vWorldPos.z * 0.04, vWorldPos.y * 0.014);
    float bristle = brushNoise(strokeCoord * 2.2) * 0.65 + brushNoise(strokeCoord * 5.8 + 13.7) * 0.35;
    float gouacheGrain = (bristle - 0.5) * 0.048 * uPaintStrength * (1.0 - isDarkInk);

    // Modelagem escultural Fortiche/Índigo: preserva as sombras pintadas 1:1 + terminator quente suave
    float ndl = dot(N, normalize(uKeyDir));
    float wrapLight = clamp((ndl + 0.48) / 1.48, 0.0, 1.0);
    float curveShade = mix(0.90, 1.05, smoothstep(0.08, 0.92, wrapLight));

    float terminator = exp(-pow((ndl - 0.06) / 0.32, 2.0)) * (1.0 - isDarkInk);
    vec3 warmTint = vec3(1.04, 0.96, 0.93);

    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.8);
    float rimMask = fresnel * clamp(dot(N, normalize(uRimDir)) * 0.5 + 0.55, 0.0, 1.0) * (1.0 - isDarkInk);
    vec3 rimCol = uDarkBg > 0.5 ? vec3(0.74, 0.88, 1.0) : vec3(1.0, 0.96, 0.92);

    float edgeInk = pow(1.0 - ndv, 4.4) * 0.14 * uPaintStrength;

    vec3 col = vColor;
    col *= mix(1.0, curveShade, uPaintStrength * (1.0 - isDarkInk * 0.88));
    col = mix(col, col * warmTint, terminator * 0.16 * uPaintStrength);
    col += vec3(gouacheGrain);
    col = mix(col, col + rimCol * 0.12, rimMask * uPaintStrength);
    col *= (1.0 - edgeInk);

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

// ============================================================================
// SHADERS LEGADOS V1 / V2 (MANTIDOS INTACTOS PARA COMPARAÇÃO)
// ============================================================================

const COMIC_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aRestPos;
  attribute float aMatType;
  attribute float aDetail;

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying vec3 vRestPos;
  varying float vMatType;
  varying float vDetail;

  void main() {
    vColor = color;
    vMatType = aMatType;
    vDetail = aDetail;
    vRestPos = aRestPos;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const COMIC_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uFillDir;
  uniform vec3 uRimDir;
  uniform float uDarkBg;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying vec3 vRestPos;
  varying float vMatType;
  varying float vDetail;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);
    vec3 Lf = normalize(uFillDir);
    vec3 Lr = normalize(uRimDir);
    vec3 H = normalize(L + V);

    float ndl = dot(N, L);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fill = clamp((dot(N, Lf) + 0.5) * 0.5, 0.0, 1.0);
    float wrapLight = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);

    vec3 base = vColor;
    vec3 goldCol = vec3(0.960, 0.720, 0.080);
    vec3 whiteRubber = vec3(0.896, 0.905, 0.930);
    vec3 sockGrayCol = vec3(0.195, 0.230, 0.295);
    float effMat = vMatType;

    if (vMatType > 5.5 && vMatType < 6.5) {
      effMat = 2.0;
      float ax = abs(vRestPos.x);
      float y = vRestPos.y;
      float z = vRestPos.z;
      float neckR = length(vec3(ax / 44.0, (y - 1008.0) / 32.0, (z - 4.0) / 48.0));
      float neckTrim = smoothstep(1.22, 1.02, neckR) * smoothstep(948.0, 976.0, y);
      float neckBackTrim = smoothstep(1.20, 1.02, neckR) * smoothstep(972.0, 1004.0, y);
      float effNeckTrim = max(neckTrim, neckBackTrim);

      vec3 ap = vec3(ax - 142.0, y - 780.0, z);
      vec3 ab = vec3(48.0, 260.0, 0.0);
      float hArm = clamp(dot(ap, ab) / dot(ab, ab), 0.0, 1.0);
      vec3 dArm = ap - ab * hArm;
      dArm.z /= 1.25;
      float rArm = mix(48.0, 68.0, hArm);
      float distArmCut = length(dArm) - rArm;
      float armTrim = smoothstep(9.5, 4.5, distArmCut) * smoothstep(822.0, 848.0, y);

      float sidePanel = smoothstep(22.0, 14.0, abs(z - 1.0)) * smoothstep(90.0, 108.0, ax) * smoothstep(890.0, 860.0, y);
      float goldW = clamp(max(max(effNeckTrim, armTrim), sidePanel), 0.0, 1.0);
      base = mix(base, goldCol, goldW);
    } else if (vMatType > 6.5 && vMatType < 7.5) {
      effMat = 2.0;
      float ax = abs(vRestPos.x);
      float y = vRestPos.y;
      float z = vRestPos.z;
      float hemTrim = smoothstep(466.0, 456.0, y);
      float sideStripe = smoothstep(22.0, 14.0, abs(z - 1.0)) * smoothstep(104.0, 124.0, ax) * smoothstep(718.0, 704.0, y);
      float goldW = clamp(max(hemTrim, sideStripe), 0.0, 1.0);
      base = mix(base, goldCol, goldW);
    } else if (vMatType > 15.5 && vMatType < 16.5) {
      effMat = 2.0;
      float ax = abs(vRestPos.x);
      float y = vRestPos.y;
      float z = vRestPos.z;
      float neckRf = length(vec3(ax / 53.0, (y - 1034.0) / 54.0, (z - 26.0) / 78.0));
      float neckRb = length(vec3(ax / 48.0, (y - 1036.0) / 38.0, (z + 28.0) / 70.0));
      float neckTrimF = smoothstep(1.13, 1.01, neckRf) * smoothstep(970.0, 978.0, y);
      float neckTrimB = smoothstep(1.13, 1.01, neckRb) * smoothstep(988.0, 996.0, y);
      float effNeckTrim = max(neckTrimF, neckTrimB);

      float armholeEdgeX = y >= 1012.0
        ? mix(93.5, 76.0, smoothstep(1012.0, 1030.0, y))
        : mix(97.5, 93.5, smoothstep(885.0, 1012.0, y));
      float sideArmholeR = length(vec3((ax - 96.0) / 26.0, (y - 966.0) / 74.0, (z + 2.0) / 30.0));
      float frontBackArmTrim = smoothstep(armholeEdgeX - 6.5, armholeEdgeX - 2.4, ax) * smoothstep(18.0, 28.0, abs(z + 2.0));
      float lateralArmTrim = smoothstep(1.22, 1.02, sideArmholeR) * smoothstep(68.0, 76.0, ax);
      float armTrim = max(frontBackArmTrim, lateralArmTrim) * smoothstep(882.0, 892.0, y);
      float sidePanel = smoothstep(22.0, 14.0, abs(z + 1.0)) * smoothstep(85.0, 91.5, ax) * smoothstep(898.0, 882.0, y);
      float goldW = clamp(max(max(effNeckTrim, armTrim), sidePanel), 0.0, 1.0);
      base = mix(base, goldCol, goldW);
    } else if (vMatType > 16.5 && vMatType < 17.5) {
      effMat = 2.0;
      float ax = abs(vRestPos.x);
      float y = vRestPos.y;
      float z = vRestPos.z;
      float hemTrim = smoothstep(465.0, 458.0, y);
      float outerEdgeApprox = mix(139.7, 94.2, clamp((y - 452.0) / (715.0 - 452.0), 0.0, 1.0));
      float sideStripe = smoothstep(26.0, 16.0, abs(z)) * smoothstep(outerEdgeApprox - 10.5, outerEdgeApprox - 4.5, ax) * smoothstep(716.0, 704.0, y);
      float goldW = clamp(max(hemTrim, sideStripe), 0.0, 1.0);
      base = mix(base, goldCol, goldW);
    } else if (vMatType > 2.5 && vMatType < 3.5) {
      float y = vRestPos.y;
      float z = vRestPos.z;
      float collarTop = mix(162.0, 184.0, smoothstep(-14.0, 20.0, z));
      float isSock = smoothstep(collarTop - 2.0, collarTop + 1.0, y);
      if (isSock > 0.5) {
        effMat = 2.0;
        base = mix(base, sockGrayCol, isSock);
      } else {
        float isSole = smoothstep(73.5, 71.0, y);
        float isToeCap = smoothstep(76.0, 72.5, y) * smoothstep(68.0, 78.0, z);
        float whiteW = clamp(max(isSole, isToeCap), 0.0, 1.0);
        base = mix(base, whiteRubber, whiteW);
        float outsoleRim = smoothstep(62.0, 60.5, y);
        base = mix(base, vec3(0.08, 0.10, 0.14), outsoleRim * 0.45);
      }
    }

    vec3 col = base;

    if (effMat < 0.5) {
      float cel = smoothstep(0.34, 0.58, wrapLight - vDetail * 0.34);
      float softGrad = smoothstep(0.08, 0.92, wrapLight);
      vec3 shadowTint = base * vec3(0.62, 0.52, 0.49) + vec3(0.010, 0.003, 0.002);
      vec3 litTint = base * (0.96 + 0.14 * softGrad);
      col = mix(shadowTint, litTint, cel);

      float terminator = exp(-pow((wrapLight - 0.44) * 6.0, 2.0));
      col += vec3(0.032, 0.012, 0.006) * terminator;
      col += base * fill * 0.075;

      float skinSpec = pow(max(dot(N, H), 0.0), 22.0) * 0.055 * cel;
      col += vec3(0.95, 0.80, 0.68) * skinSpec;

      float rim = pow(1.0 - ndv, 2.9) * smoothstep(-0.25, 0.85, dot(N, Lr) + 0.45);
      col += vec3(0.075, 0.058, 0.046) * rim;
    } else if (effMat < 1.5) {
      float cel = smoothstep(0.28, 0.54, wrapLight - vDetail * 0.25);
      vec3 hairShadow = base * vec3(0.55, 0.50, 0.52);
      vec3 hairLit = base * vec3(1.22, 1.15, 1.10);
      col = mix(hairShadow, hairLit, cel);
      col += base * fill * 0.09;

      float curlSpec = pow(max(dot(N, H), 0.0), 16.0) * 0.085 * (0.4 + 0.6 * cel);
      col += vec3(0.32, 0.24, 0.20) * curlSpec;

      float rim = pow(1.0 - ndv, 2.6) * 0.14;
      col += vec3(0.065, 0.055, 0.050) * rim;
    } else if (effMat < 2.5) {
      float cel = smoothstep(0.30, 0.56, wrapLight - vDetail * 0.34);
      vec3 clothShadow = base * vec3(0.62, 0.64, 0.72);
      vec3 clothLit = base * vec3(1.12, 1.13, 1.16) + vec3(0.004, 0.004, 0.006);
      col = mix(clothShadow, clothLit, cel);
      col += base * fill * 0.065;

      float foldLift = pow(max(dot(N, normalize(vec3(-0.35, 0.55, 0.75))), 0.0), 3.0) * 0.016;
      col += vec3(foldLift);

      float rim = pow(1.0 - ndv, 2.8) * (uDarkBg > 0.5 ? 0.14 : 0.09);
      col += vec3(0.045, 0.052, 0.070) * rim;
    } else if (effMat < 3.5) {
      float cel = smoothstep(0.28, 0.56, wrapLight - vDetail * 0.22);
      col = mix(base * vec3(0.66, 0.68, 0.75), base * vec3(1.10, 1.11, 1.14), cel);
      col += base * fill * 0.06;
      float sheen = pow(max(dot(N, H), 0.0), 26.0) * (0.04 + 0.06 * vDetail);
      col += vec3(0.85, 0.88, 0.95) * sheen;
    } else {
      col = base * (0.86 + 0.14 * wrapLight);
    }

    float edgeStrength = effMat < 0.5 ? 0.28 : (effMat < 1.5 ? 0.24 : 0.26);
    float edgeInk = pow(1.0 - ndv, 4.2) * edgeStrength;
    vec3 inkCol = vec3(0.018, 0.014, 0.018);
    col = mix(col, inkCol, clamp(edgeInk, 0.0, 0.45));

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogFactor * 0.28);

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const EYEBALL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;

  void main() {
    vLocalDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EYEBALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSide;
  varying vec3 vLocalDir;

  void main() {
    vec3 p = normalize(vLocalDir);
    vec3 sclera = vec3(0.95, 0.95, 0.96);
    float upperLidAO = smoothstep(0.02, 0.40, p.y);
    sclera = mix(sclera, vec3(0.70, 0.67, 0.68), upperLidAO * 0.60);

    if (p.z <= 0.05) {
      vec3 backCol = pow(max(sclera * 0.82, vec3(0.0)), vec3(2.2));
      gl_FragColor = vec4(backCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    vec2 q = vec2(p.x / 0.64, (p.y - 0.02) / 0.64);
    float r = length(q);

    vec3 col = sclera;
    if (r < 1.06) {
      float irisMask = 1.0 - smoothstep(0.92, 1.02, r);
      float limbal = smoothstep(0.76, 0.94, r);

      float gradY = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 darkUmber = vec3(0.11, 0.06, 0.04);
      vec3 warmHazel = vec3(0.32, 0.17, 0.09);
      vec3 amberGlow = vec3(0.46, 0.27, 0.13);
      vec3 irisCol = mix(amberGlow, warmHazel, smoothstep(0.12, 0.55, gradY));
      irisCol = mix(irisCol, darkUmber, smoothstep(0.54, 0.90, gradY));

      float ang = atan(q.y, q.x);
      float fibers = 0.5 + 0.5 * cos(ang * 20.0);
      irisCol += vec3(0.05, 0.03, 0.01) * fibers * smoothstep(0.36, 0.78, r);

      irisCol = mix(irisCol, vec3(0.06, 0.04, 0.03), limbal * 0.88);
      irisCol = mix(irisCol, vec3(0.05, 0.03, 0.03), smoothstep(0.35, 0.85, q.y) * 0.52);

      float pupilR = length(vec2(q.x * 1.02, (q.y - 0.02) * 1.0));
      float pupilMask = 1.0 - smoothstep(0.36, 0.44, pupilR);
      irisCol = mix(irisCol, vec3(0.02, 0.02, 0.03), pupilMask);

      col = mix(col, irisCol, irisMask);

      vec2 hl1 = (q - vec2(-0.30 * uSide * 0.20 - 0.26, 0.34)) / vec2(0.20, 0.18);
      float c1 = 1.0 - smoothstep(0.68, 1.0, length(hl1));
      vec2 hl2 = (q - vec2(0.28, -0.30)) / vec2(0.09, 0.09);
      float c2 = 1.0 - smoothstep(0.68, 1.0, length(hl2));
      col = mix(col, vec3(1.0), clamp(c1 * 0.92 + c2 * 0.65, 0.0, 1.0));
    }

    float edgeFade = smoothstep(0.18, 0.65, p.z);
    col *= (0.86 + 0.14 * edgeFade);
    col = pow(max(col, vec3(0.0)), vec3(2.2));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const LANDMARK_POINT_VERT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(2900.0 / max(-mvPos.z, 120.0), 3.4, 9.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const LANDMARK_POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float ring = smoothstep(0.34, 0.46, d);
    vec3 col = mix(vColor, vec3(1.0), ring * 0.65);
    gl_FragColor = vec4(col, 0.95);
  }
`;

const SHADOW_DISK_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHADOW_DISK_FRAGMENT = /* glsl */ `
  uniform float uDarkBg;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * 2.0);
    float a = smoothstep(1.0, 0.15, d) * (uDarkBg > 0.5 ? 0.38 : 0.20);
    gl_FragColor = vec4(0.08, 0.10, 0.16, a);
  }
`;

interface V3PaintedBufferHolders {
  geo: THREE.BufferGeometry;
  wireGeo: THREE.BufferGeometry;
  posArray: Float32Array;
  normArray: Float32Array;
  colArray: Float32Array;
  wireArray: Float32Array;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  wireAttr: THREE.BufferAttribute;
  mesh: THREE.Mesh;
  wireLines: THREE.LineSegments;
  visibleTriCount: number;
}

function populateV3PaintedBuffers(
  v3Mesh: BasketballV3PaintedMesh,
  holders: V3PaintedBufferHolders,
  pose: BasketballV3ArticulationPose,
  showHair: boolean,
  showOutfit: boolean
): { totalTris: number; bodyTris: number; hairTris: number; outfitTris: number } {
  const tris: CurvedFlowV3Triangle3D[] = v3Mesh.triangles;
  const { posArray, normArray, colArray, wireArray } = holders;

  let outCount = 0;
  let wireCount = 0;
  let bodyTris = 0;
  let hairTris = 0;
  let outfitTris = 0;

  for (let i = 0; i < tris.length; i++) {
    const tr = tris[i];
    const isHair = tr.layer === 'hairAfro' || tr.layer === 'headband';
    const isOutfit =
      tr.layer === 'jersey' ||
      tr.layer === 'shorts' ||
      tr.layer === 'wristband' ||
      tr.layer === 'socks' ||
      tr.layer === 'sneakers';

    if (isHair) {
      hairTris++;
      if (!showHair) continue;
    } else if (isOutfit) {
      outfitTris++;
      if (!showOutfit) continue;
    } else {
      bodyTris++;
    }

    const pa = evaluateV3DeformedVertex3D(tr.a, pose);
    const pb = evaluateV3DeformedVertex3D(tr.b, pose);
    const pc = evaluateV3DeformedVertex3D(tr.c, pose);

    const ax = pa[0],
      ay = pa[1],
      az = pa[2];
    const bx = pb[0],
      by = pb[1],
      bz = pb[2];
    const cx = pc[0],
      cy = pc[1],
      cz = pc[2];

    const e1x = bx - ax,
      e1y = by - ay,
      e1z = bz - az;
    const e2x = cx - ax,
      e2y = cy - ay,
      e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const db = outCount * 9;
    posArray[db] = ax;
    posArray[db + 1] = ay;
    posArray[db + 2] = az;
    posArray[db + 3] = bx;
    posArray[db + 4] = by;
    posArray[db + 5] = bz;
    posArray[db + 6] = cx;
    posArray[db + 7] = cy;
    posArray[db + 8] = cz;

    normArray[db] = nx;
    normArray[db + 1] = ny;
    normArray[db + 2] = nz;
    normArray[db + 3] = nx;
    normArray[db + 4] = ny;
    normArray[db + 5] = nz;
    normArray[db + 6] = nx;
    normArray[db + 7] = ny;
    normArray[db + 8] = nz;

    const [cr, cg, cb] = tr.colorLin;
    colArray[db] = cr;
    colArray[db + 1] = cg;
    colArray[db + 2] = cb;
    colArray[db + 3] = cr;
    colArray[db + 4] = cg;
    colArray[db + 5] = cb;
    colArray[db + 6] = cr;
    colArray[db + 7] = cg;
    colArray[db + 8] = cb;

    // Wireframe estrutural limpo estilo Índigo (apenas triângulos estruturais `role === 'base'`)
    if (tr.role === 'base') {
      const wnx = nx * 0.25;
      const wny = ny * 0.25;
      const wnz = nz * 0.25;
      const wb = wireCount * 18;
      wireArray[wb] = ax + wnx;
      wireArray[wb + 1] = ay + wny;
      wireArray[wb + 2] = az + wnz;
      wireArray[wb + 3] = bx + wnx;
      wireArray[wb + 4] = by + wny;
      wireArray[wb + 5] = bz + wnz;
      wireArray[wb + 6] = bx + wnx;
      wireArray[wb + 7] = by + wny;
      wireArray[wb + 8] = bz + wnz;
      wireArray[wb + 9] = cx + wnx;
      wireArray[wb + 10] = cy + wny;
      wireArray[wb + 11] = cz + wnz;
      wireArray[wb + 12] = cx + wnx;
      wireArray[wb + 13] = cy + wny;
      wireArray[wb + 14] = cz + wnz;
      wireArray[wb + 15] = ax + wnx;
      wireArray[wb + 16] = ay + wny;
      wireArray[wb + 17] = az + wnz;
      wireCount++;
    }

    outCount++;
  }

  holders.visibleTriCount = outCount;
  holders.geo.setDrawRange(0, outCount * 3);
  holders.wireGeo.setDrawRange(0, wireCount * 6);
  holders.posAttr.needsUpdate = true;
  holders.normAttr.needsUpdate = true;
  holders.colAttr.needsUpdate = true;
  holders.wireAttr.needsUpdate = true;
  holders.geo.computeBoundingSphere();
  holders.wireGeo.computeBoundingSphere();

  return { totalTris: outCount, bodyTris, hairTris, outfitTris };
}

export const BasketballPlayer3DStage: React.FC<BasketballPlayer3DStageProps> = ({
  darkBg,
  onToggleDarkBg,
  onSwitchToSora,
  onSwitchToMaya,
  onSwitchToIndigo360,
  onCloseToStudio,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const [version, setVersion] = useState<BasketballVersionId>('v3');
  const [focusId, setFocusId] = useState<BasketballFocusId>('full');
  const [angleId, setAngleId] = useState<BasketballAngleId | 'custom'>('front');
  const [autoRotate, setAutoRotate] = useState(false);
  const [showHair, setShowHair] = useState(true);
  const [showOutfit, setShowOutfit] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(false);
  const [showRef, setShowRef] = useState(true);
  const [refCropFront, setRefCropFront] = useState(false);
  const [showComparisonModal, setShowComparisonModal] = useState(false);
  const [showWireframe, setShowWireframe] = useState(false);
  const [showRigPanel, setShowRigPanel] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [rig, setRig] = useState<ExtendedBasketballRigParams>(DEFAULT_RIG);

  // Papel Vegetal 1:1 calibrado diretamente contra o painel duplo de referência
  const [tracingMode, setTracingMode] = useState<'behind' | 'overlay' | 'off'>('behind');
  const [tracingOpacity, setTracingOpacity] = useState(0.65);
  const [tracingPanel, setTracingPanel] = useState<'front' | 'diag45'>('front');

  const v3PaintedMesh = useMemo(() => {
    if (version !== 'v3') return null;
    clearBasketballV3Cache();
    return buildBasketballV3Painted3D();
  }, [version]);

  const legacyPlayer = useMemo(() => {
    if (version === 'v3') return null;
    if (version === 'v2') {
      clearBasketballV2Cache();
      return buildBasketballV2Player3D();
    }
    clearBasketballCache();
    return buildBasketballPlayer3D();
  }, [version]);

  const orbitRef = useRef({
    yaw: ANGLE_PRESETS.front.yaw,
    pitch: ANGLE_PRESETS.front.pitch,
    dist: FOCUS_BOXES.full.dist,
    tx: FOCUS_BOXES.full.tx,
    ty: FOCUS_BOXES.full.ty,
    tz: FOCUS_BOXES.full.tz,
    targetYaw: ANGLE_PRESETS.front.yaw,
    targetPitch: ANGLE_PRESETS.front.pitch,
    targetDist: FOCUS_BOXES.full.dist,
    targetTx: FOCUS_BOXES.full.tx,
    targetTy: FOCUS_BOXES.full.ty,
    targetTz: FOCUS_BOXES.full.tz,
    autoRotate: false,
    dirty: true,
  });

  const sceneRef = useRef<THREE.Scene | null>(null);
  const celMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const v3ShellMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const v3HoldersRef = useRef<V3PaintedBufferHolders | null>(null);
  const shadowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hairGroupRef = useRef<THREE.Group | null>(null);
  const hairWireGroupRef = useRef<THREE.Group | null>(null);
  const outfitGroupRef = useRef<THREE.Group | null>(null);
  const outfitWireGroupRef = useRef<THREE.Group | null>(null);
  const landmarkGroupRef = useRef<THREE.Group | null>(null);
  const bodyWireRef = useRef<THREE.Mesh | null>(null);

  const tracingMeshRef = useRef<THREE.Mesh | null>(null);
  const tracingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const tracingGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const refTexRef = useRef<THREE.Texture | null>(null);

  const bodyGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const accentsGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const jerseyGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const wristbandGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const eyeLMeshRef = useRef<THREE.Mesh | null>(null);
  const eyeRMeshRef = useRef<THREE.Mesh | null>(null);

  const totalTriangles = useMemo(() => {
    if (version === 'v3' && v3PaintedMesh) {
      let count = 0;
      for (let i = 0; i < v3PaintedMesh.triangles.length; i++) {
        const tr = v3PaintedMesh.triangles[i];
        const isHair = tr.layer === 'hairAfro' || tr.layer === 'headband';
        const isOutfit =
          tr.layer === 'jersey' ||
          tr.layer === 'shorts' ||
          tr.layer === 'wristband' ||
          tr.layer === 'socks' ||
          tr.layer === 'sneakers';
        if (isHair && !showHair) continue;
        if (isOutfit && !showOutfit) continue;
        count++;
      }
      return count;
    }
    if (!legacyPlayer) return 0;
    let t = legacyPlayer.bodyTriangles;
    if (showHair) t += legacyPlayer.hairTriangles;
    if (showOutfit) t += legacyPlayer.outfitTriangles;
    return t;
  }, [version, v3PaintedMesh, legacyPlayer, showHair, showOutfit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const bgColor = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    const scene = new THREE.Scene();
    scene.background = bgColor;
    scene.fog = new THREE.Fog(bgColor, 3400, 7200);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      31,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      15,
      10000
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.35);
    keyLight.position.set(-420, 980, 920);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.65);
    fillLight.position.set(620, 420, 560);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfde68a, 0.55);
    rimLight.position.set(220, 880, -820);
    scene.add(rimLight);

    const root = new THREE.Group();
    scene.add(root);

    const disposables: Array<{ dispose: () => void }> = [];

    if (version === 'v3' && v3PaintedMesh) {
      // ======================================================================
      // PIPELINE V3 PINTADO 1:1 (ESTILO ÍNDIGO — ZERO MARCHING CUBES / SDF)
      // ======================================================================
      const maxTris = v3PaintedMesh.triangles.length;
      const posArray = new Float32Array(maxTris * 9);
      const normArray = new Float32Array(maxTris * 9);
      const colArray = new Float32Array(maxTris * 9);
      const wireArray = new Float32Array(maxTris * 18);

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posArray, 3);
      const normAttr = new THREE.BufferAttribute(normArray, 3);
      const colAttr = new THREE.BufferAttribute(colArray, 3);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('normal', normAttr);
      geo.setAttribute('color', colAttr);

      const wireGeo = new THREE.BufferGeometry();
      const wireAttr = new THREE.BufferAttribute(wireArray, 3);
      wireGeo.setAttribute('position', wireAttr);

      const v3ShellMat = new THREE.ShaderMaterial({
        vertexShader: GPU_PAINTED_V3_VERTEX_SHADER,
        fragmentShader: GPU_PAINTED_V3_FRAGMENT_SHADER,
        side: THREE.DoubleSide,
        uniforms: {
          uPaintStrength: { value: 1.0 },
          uDarkBg: { value: darkBg ? 1.0 : 0.0 },
          uKeyDir: { value: new THREE.Vector3(0.45, 0.55, 0.7).normalize() },
          uRimDir: { value: new THREE.Vector3(-0.62, 0.35, -0.7).normalize() },
        },
      });
      v3ShellMatRef.current = v3ShellMat;

      // Wireframe escuro nítido exatamente como na Índigo (`image_fbef43cb.png`)
      const v3WireMat = new THREE.LineBasicMaterial({
        color: darkBg ? 0x38bdf8 : 0x1e293b,
        transparent: true,
        opacity: darkBg ? 0.58 : 0.65,
      });

      const mesh = new THREE.Mesh(geo, v3ShellMat);
      const wireLines = new THREE.LineSegments(wireGeo, v3WireMat);
      wireLines.visible = showWireframe;
      root.add(mesh);
      root.add(wireLines);

      const holders: V3PaintedBufferHolders = {
        geo,
        wireGeo,
        posArray,
        normArray,
        colArray,
        wireArray,
        posAttr,
        normAttr,
        colAttr,
        wireAttr,
        mesh,
        wireLines,
        visibleTriCount: 0,
      };
      v3HoldersRef.current = holders;

      populateV3PaintedBuffers(v3PaintedMesh, holders, rig, showHair, showOutfit);

      disposables.push(geo, wireGeo, v3ShellMat, v3WireMat);
    } else if (legacyPlayer) {
      // ======================================================================
      // PIPELINE V2 / V1 ANTERIOR (PRESERVADO PARA COMPARAÇÃO)
      // ======================================================================
      v3HoldersRef.current = null;
      v3ShellMatRef.current = null;

      const celMat = new THREE.ShaderMaterial({
        vertexShader: COMIC_VERTEX_SHADER,
        fragmentShader: COMIC_FRAGMENT_SHADER,
        vertexColors: true,
        side: THREE.FrontSide,
        uniforms: {
          uLightDir: { value: new THREE.Vector3(-0.36, 0.58, 0.74).normalize() },
          uFillDir: { value: new THREE.Vector3(0.58, 0.22, 0.52).normalize() },
          uRimDir: { value: new THREE.Vector3(0.24, 0.52, -0.82).normalize() },
          uDarkBg: { value: darkBg ? 1.0 : 0.0 },
          uFogColor: { value: bgColor.clone().convertSRGBToLinear() },
          uFogNear: { value: 3400.0 },
          uFogFar: { value: 7200.0 },
        },
      });
      celMatRef.current = celMat;

      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      });

      const bodyGeo = buildPartGeometry(legacyPlayer.body);
      bodyGeoRef.current = bodyGeo;
      const bodyMesh = new THREE.Mesh(bodyGeo, celMat);
      root.add(bodyMesh);

      const bodyWire = new THREE.Mesh(bodyGeo, wireMat);
      bodyWire.visible = showWireframe;
      bodyWireRef.current = bodyWire;
      root.add(bodyWire);

      const eyeLGeo = buildEyeballGeometry(legacyPlayer.eyeballL);
      const eyeLMat = new THREE.ShaderMaterial({
        vertexShader: EYEBALL_VERTEX_SHADER,
        fragmentShader: EYEBALL_FRAGMENT_SHADER,
        uniforms: { uSide: { value: -1.0 } },
      });
      const eyeLMesh = new THREE.Mesh(eyeLGeo, eyeLMat);
      eyeLMesh.position.set(...legacyPlayer.eyeballL.center);
      eyeLMeshRef.current = eyeLMesh;
      root.add(eyeLMesh);

      const eyeRGeo = buildEyeballGeometry(legacyPlayer.eyeballR);
      const eyeRMat = new THREE.ShaderMaterial({
        vertexShader: EYEBALL_VERTEX_SHADER,
        fragmentShader: EYEBALL_FRAGMENT_SHADER,
        uniforms: { uSide: { value: 1.0 } },
      });
      const eyeRMesh = new THREE.Mesh(eyeRGeo, eyeRMat);
      eyeRMesh.position.set(...legacyPlayer.eyeballR.center);
      eyeRMeshRef.current = eyeRMesh;
      root.add(eyeRMesh);

      const accentsGeo = buildPartGeometry(legacyPlayer.facialAccents);
      accentsGeoRef.current = accentsGeo;
      root.add(new THREE.Mesh(accentsGeo, celMat));

      const hairGroup = new THREE.Group();
      hairGroup.visible = showHair;
      hairGroupRef.current = hairGroup;
      root.add(hairGroup);

      const hairWireGroup = new THREE.Group();
      hairWireGroup.visible = showHair && showWireframe;
      hairWireGroupRef.current = hairWireGroup;
      root.add(hairWireGroup);

      const curlyGeo = buildPartGeometry(legacyPlayer.curlyHair);
      const bandGeo = buildPartGeometry(legacyPlayer.headband);
      hairGroup.add(new THREE.Mesh(curlyGeo, celMat));
      hairGroup.add(new THREE.Mesh(bandGeo, celMat));
      hairWireGroup.add(new THREE.Mesh(curlyGeo, wireMat));
      hairWireGroup.add(new THREE.Mesh(bandGeo, wireMat));

      const outfitGroup = new THREE.Group();
      outfitGroup.visible = showOutfit;
      outfitGroupRef.current = outfitGroup;
      root.add(outfitGroup);

      const outfitWireGroup = new THREE.Group();
      outfitWireGroup.visible = showOutfit && showWireframe;
      outfitWireGroupRef.current = outfitWireGroup;
      root.add(outfitWireGroup);

      const jerseyGeo = buildPartGeometry(legacyPlayer.jersey);
      jerseyGeoRef.current = jerseyGeo;
      const shortsGeo = buildPartGeometry(legacyPlayer.shorts);
      const wristbandGeo = buildPartGeometry(legacyPlayer.wristband);
      wristbandGeoRef.current = wristbandGeo;
      const footwearGeo = buildPartGeometry(legacyPlayer.footwear);

      outfitGroup.add(new THREE.Mesh(jerseyGeo, celMat));
      outfitGroup.add(new THREE.Mesh(shortsGeo, celMat));
      outfitGroup.add(new THREE.Mesh(wristbandGeo, celMat));
      outfitGroup.add(new THREE.Mesh(footwearGeo, celMat));

      outfitWireGroup.add(new THREE.Mesh(jerseyGeo, wireMat));
      outfitWireGroup.add(new THREE.Mesh(shortsGeo, wireMat));
      outfitWireGroup.add(new THREE.Mesh(wristbandGeo, wireMat));
      outfitWireGroup.add(new THREE.Mesh(footwearGeo, wireMat));

      disposables.push(
        bodyGeo,
        eyeLGeo,
        eyeRGeo,
        accentsGeo,
        curlyGeo,
        bandGeo,
        jerseyGeo,
        shortsGeo,
        wristbandGeo,
        footwearGeo,
        celMat,
        eyeLMat,
        eyeRMat,
        wireMat
      );
    }

    // 6. Overlay de Landmarks 3D
    const { pointsGeo, linesGeo } = buildLandmarkOverlayGeometries(version);
    const lmPointsMat = new THREE.ShaderMaterial({
      vertexShader: LANDMARK_POINT_VERT,
      fragmentShader: LANDMARK_POINT_FRAG,
      vertexColors: true,
      transparent: true,
      depthTest: false,
    });
    const lmLinesMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const landmarkGroup = new THREE.Group();
    landmarkGroup.visible = showLandmarks;
    const lmPoints = new THREE.Points(pointsGeo, lmPointsMat);
    lmPoints.renderOrder = 10;
    const lmLines = new THREE.LineSegments(linesGeo, lmLinesMat);
    lmLines.renderOrder = 9;
    landmarkGroup.add(lmLines);
    landmarkGroup.add(lmPoints);
    landmarkGroupRef.current = landmarkGroup;
    root.add(landmarkGroup);

    // 7. Sombra suave de contato no chão
    const shadowGeo = new THREE.PlaneGeometry(420, 420);
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: SHADOW_DISK_VERTEX,
      fragmentShader: SHADOW_DISK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: { uDarkBg: { value: darkBg ? 1.0 : 0.0 } },
    });
    shadowMatRef.current = shadowMat;
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI * 0.5;
    const floorLevel = version === 'v1' ? BASKETBALL_LANDMARKS.floorY : BASKETBALL_V2_LANDMARKS.floorY;
    shadowPlane.position.set(0, floorLevel - 6.0, 20);
    root.add(shadowPlane);

    // 8. Papel Vegetal 1:1
    const texLoader = new THREE.TextureLoader();
    const refTex = texLoader.load(basketballRefSheetUrl, () => {
      orbitRef.current.dirty = true;
    });
    refTex.colorSpace = THREE.SRGBColorSpace;
    refTexRef.current = refTex;

    const tracingGeo = buildTracingPlaneGeometry(tracingPanel);
    tracingGeoRef.current = tracingGeo;

    const tracingMat = new THREE.MeshBasicMaterial({
      map: refTex,
      transparent: true,
      opacity: tracingOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    tracingMatRef.current = tracingMat;

    const tracingMesh = new THREE.Mesh(tracingGeo, tracingMat);
    tracingMesh.position.set(0, 0, tracingMode === 'overlay' ? 80 : -140);
    tracingMesh.visible = tracingMode !== 'off';
    if (tracingMode === 'overlay') {
      tracingMat.depthTest = false;
      tracingMesh.renderOrder = 20;
    } else {
      tracingMat.depthTest = true;
      tracingMesh.renderOrder = 0;
    }
    tracingMeshRef.current = tracingMesh;
    root.add(tracingMesh);

    let dragging = false;
    let panning = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      panning = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const o = orbitRef.current;
      if (panning) {
        const scale = o.targetDist * 0.00095;
        const cosY = Math.cos(o.targetYaw);
        const sinY = Math.sin(o.targetYaw);
        o.targetTx -= dx * scale * cosY;
        o.targetTz += dx * scale * sinY;
        o.targetTy += dy * scale;
      } else {
        o.targetYaw -= dx * 0.0075;
        o.targetPitch = Math.max(-0.85, Math.min(0.85, o.targetPitch + dy * 0.0065));
        setAngleId('custom');
      }
      o.dirty = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      panning = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const o = orbitRef.current;
      o.targetDist = Math.max(200, Math.min(3800, o.targetDist * (1 + e.deltaY * 0.0011)));
      o.dirty = true;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      orbitRef.current.dirty = true;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    domEl.addEventListener('contextmenu', onContextMenu);
    domEl.addEventListener('webglcontextlost', onContextLost);
    domEl.addEventListener('webglcontextrestored', onContextRestored);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      orbitRef.current.dirty = true;
    });
    ro.observe(container);

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const o = orbitRef.current;
      if (o.autoRotate && !dragging) {
        o.targetYaw += dt * 0.55;
        o.dirty = true;
      }

      const ease = isSoftwareGl ? 1.0 : 1 - Math.exp(-dt * 12);
      const diff =
        Math.abs(o.targetYaw - o.yaw) +
        Math.abs(o.targetPitch - o.pitch) +
        Math.abs(o.targetDist - o.dist) * 0.002 +
        Math.abs(o.targetTx - o.tx) * 0.002 +
        Math.abs(o.targetTy - o.ty) * 0.002 +
        Math.abs(o.targetTz - o.tz) * 0.002;

      if (diff > 0.0004 || o.dirty) {
        o.yaw += (o.targetYaw - o.yaw) * ease;
        o.pitch += (o.targetPitch - o.pitch) * ease;
        o.dist += (o.targetDist - o.dist) * ease;
        o.tx += (o.targetTx - o.tx) * ease;
        o.ty += (o.targetTy - o.ty) * ease;
        o.tz += (o.targetTz - o.tz) * ease;

        const cp = Math.cos(o.pitch);
        const sp = Math.sin(o.pitch);
        const sy = Math.sin(o.yaw);
        const cy = Math.cos(o.yaw);

        camera.position.set(
          o.tx + o.dist * cp * sy,
          o.ty + o.dist * sp,
          o.tz + o.dist * cp * cy
        );
        camera.lookAt(o.tx, o.ty, o.tz);
        renderer.render(scene, camera);

        if (diff <= 0.0008 && !o.autoRotate) {
          o.dirty = false;
        }
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('contextmenu', onContextMenu);
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);

      for (const d of disposables) {
        d.dispose();
      }
      pointsGeo.dispose();
      linesGeo.dispose();
      shadowGeo.dispose();
      tracingGeo.dispose();
      lmPointsMat.dispose();
      lmLinesMat.dispose();
      shadowMat.dispose();
      tracingMat.dispose();
      refTex.dispose();
      envRT.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, v3PaintedMesh, legacyPlayer]);

  // Atualiza tema claro/escuro
  useEffect(() => {
    const nextBg = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    if (sceneRef.current) {
      sceneRef.current.background = nextBg;
      sceneRef.current.fog = new THREE.Fog(nextBg, 3400, 7200);
    }
    if (v3ShellMatRef.current) {
      v3ShellMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
    }
    if (celMatRef.current) {
      celMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      celMatRef.current.uniforms.uFogColor.value.copy(nextBg).convertSRGBToLinear();
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
    }
    orbitRef.current.dirty = true;
  }, [darkBg]);

  // Atualiza visibilidade das camadas e Rig Vivo
  useEffect(() => {
    if (landmarkGroupRef.current) landmarkGroupRef.current.visible = showLandmarks;

    if (version === 'v3' && v3PaintedMesh && v3HoldersRef.current) {
      populateV3PaintedBuffers(v3PaintedMesh, v3HoldersRef.current, rig, showHair, showOutfit);
      v3HoldersRef.current.wireLines.visible = showWireframe;
      orbitRef.current.dirty = true;
      return;
    }

    if (hairGroupRef.current) hairGroupRef.current.visible = showHair;
    if (hairWireGroupRef.current) hairWireGroupRef.current.visible = showHair && showWireframe;
    if (outfitGroupRef.current) outfitGroupRef.current.visible = showOutfit;
    if (outfitWireGroupRef.current) outfitWireGroupRef.current.visible = showOutfit && showWireframe;
    if (bodyWireRef.current) bodyWireRef.current.visible = showWireframe;

    if (legacyPlayer) {
      const deformFn = version === 'v2' ? applyBasketballV2RigDeformation : applyBasketballRigDeformation;
      deformFn(legacyPlayer.body, rig, true, true, false, false);
      deformFn(legacyPlayer.facialAccents, rig, true, false, false, false);
      deformFn(legacyPlayer.jersey, rig, false, false, false, true);
      deformFn(legacyPlayer.wristband, rig, false, false, true, false);

      const markDirty = (g: THREE.BufferGeometry | null) => {
        if (!g) return;
        const p = g.getAttribute('position') as THREE.BufferAttribute | undefined;
        const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
        if (p) p.needsUpdate = true;
        if (n) n.needsUpdate = true;
      };
      markDirty(bodyGeoRef.current);
      markDirty(accentsGeoRef.current);
      markDirty(jerseyGeoRef.current);
      markDirty(wristbandGeoRef.current);

      if (eyeLMeshRef.current) eyeLMeshRef.current.rotation.y = rig.eyeGazeX * 0.25;
      if (eyeRMeshRef.current) eyeRMeshRef.current.rotation.y = rig.eyeGazeX * 0.25;
    }
    orbitRef.current.dirty = true;
  }, [version, v3PaintedMesh, legacyPlayer, rig, showHair, showOutfit, showLandmarks, showWireframe]);

  // Atualiza Papel Vegetal 1:1
  useEffect(() => {
    const mesh = tracingMeshRef.current;
    const mat = tracingMatRef.current;
    if (!mesh || !mat) return;

    if (tracingMode === 'off') {
      mesh.visible = false;
    } else if (tracingMode === 'behind') {
      mesh.visible = true;
      mesh.position.z = -140;
      mat.depthTest = true;
      mesh.renderOrder = 0;
      mat.opacity = tracingOpacity;
    } else {
      mesh.visible = true;
      mesh.position.z = 80;
      mat.depthTest = false;
      mesh.renderOrder = 20;
      mat.opacity = tracingOpacity;
    }

    if (tracingGeoRef.current) {
      const nextGeo = buildTracingPlaneGeometry(tracingPanel);
      mesh.geometry.dispose();
      mesh.geometry = nextGeo;
      tracingGeoRef.current = nextGeo;
    }

    orbitRef.current.dirty = true;
  }, [tracingMode, tracingOpacity, tracingPanel]);

  // Atualiza rotação automática
  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    orbitRef.current.dirty = true;
  }, [autoRotate]);

  const handleSelectAngle = (id: BasketballAngleId) => {
    setAngleId(id);
    setAutoRotate(false);
    if (id === 'front') setTracingPanel('front');
    if (id === 'diag45') setTracingPanel('diag45');
    const p = ANGLE_PRESETS[id];
    orbitRef.current.targetYaw = p.yaw;
    orbitRef.current.targetPitch = p.pitch;
    orbitRef.current.dirty = true;
  };

  const handleSelectFocus = (id: BasketballFocusId) => {
    setFocusId(id);
    const b = FOCUS_BOXES[id];
    orbitRef.current.targetTx = b.tx;
    orbitRef.current.targetTy = b.ty;
    orbitRef.current.targetTz = b.tz;
    orbitRef.current.targetDist = b.dist;
    orbitRef.current.dirty = true;
  };

  const handleReset = () => {
    setFocusId('full');
    setAngleId('front');
    setAutoRotate(false);
    setRig(DEFAULT_RIG);
    const b = FOCUS_BOXES.full;
    const a = ANGLE_PRESETS.front;
    orbitRef.current.targetTx = b.tx;
    orbitRef.current.targetTy = b.ty;
    orbitRef.current.targetTz = b.tz;
    orbitRef.current.targetDist = b.dist;
    orbitRef.current.targetYaw = a.yaw;
    orbitRef.current.targetPitch = a.pitch;
    orbitRef.current.dirty = true;
  };

  const handleZoom = (factor: number) => {
    orbitRef.current.targetDist = Math.max(200, Math.min(3800, orbitRef.current.targetDist * factor));
    orbitRef.current.dirty = true;
  };

  const handleExportPng = () => {
    const el = canvasElRef.current;
    if (!el) return;
    const a = document.createElement('a');
    a.href = el.toDataURL('image/png');
    a.download = `basquete_3d_${version}_${focusId}.png`;
    a.click();
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col select-none transition-colors ${
        darkBg ? 'bg-[#0b1220] text-slate-100' : 'bg-[#f4f0e8] text-slate-900'
      }`}
    >
      {/* Barra Superior Limpa */}
      <header className="fixed top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div
          className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-2 py-1 shadow-sm max-w-full ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
              : 'bg-white border-slate-900/10 text-slate-900'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#1c2b4a] text-[#e6b33d] whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5" />
            Basquete 3D
          </span>
          <div className="inline-flex items-center rounded-lg p-0.5 bg-black/5 dark:bg-white/10">
            <button
              type="button"
              onClick={() => setVersion('v3')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                version === 'v3'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-sky-500'
              }`}
              title="V3 Pintado 1:1 com o pipeline exato da Índigo (Pintura antes da malha + triangulateShape + Botsch-Kobbelt + pescoço rotacionável)"
            >
              V3 Pintado 1:1 (Estilo Índigo)
            </button>
            <button
              type="button"
              onClick={() => setVersion('v2')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                version === 'v2'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-emerald-500'
              }`}
              title="V2 Anterior (preservada para comparação)"
            >
              V2 Anterior
            </button>
            <button
              type="button"
              onClick={() => setVersion('v1')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                version === 'v1'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
              }`}
              title="V1 Anterior (preservada para comparação)"
            >
              V1 Anterior
            </button>
          </div>
          <span
            className={`hidden lg:inline px-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              darkBg ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {`${totalTriangles.toLocaleString()} polígonos · ${
              version === 'v1' ? ALL_BASKETBALL_LANDMARKS.length : ALL_BASKETBALL_V2_LANDMARKS.length
            } marcos`}
          </span>
          <button
            type="button"
            onClick={() => setShowComparisonModal((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
              showComparisonModal
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
            }`}
            title="Abrir prints lado a lado e comparação de métodos V1 × V2 × V3"
          >
            <Layers className="w-3.5 h-3.5" />
            Comparar V1 × V2 × V3
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={onSwitchToSora}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-indigo-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-indigo-700 hover:bg-indigo-50'
            }`}
          >
            Sora v1 Anime
          </button>
          <button
            type="button"
            onClick={onSwitchToMaya}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-amber-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-amber-700 hover:bg-amber-50'
            }`}
          >
            Maya v1 Procedural
          </button>
          <button
            type="button"
            onClick={onSwitchToIndigo360}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-sky-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-sky-700 hover:bg-sky-50'
            }`}
          >
            Índigo 360°
          </button>
          <button
            type="button"
            onClick={onCloseToStudio}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            Estúdio Base
          </button>
        </div>
      </header>

      {/* Viewport 3D WebGL */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Janelinha Compacta de Referência 2D (Sempre visível por padrão à direita) */}
      {showRef && (
        <aside
          className={`fixed top-16 right-4 z-30 w-[min(300px,calc(100vw-32px))] rounded-2xl border shadow-xl overflow-hidden ${
            darkBg
              ? 'bg-[#0f1928] border-slate-700/80 text-slate-100'
              : 'bg-white border-slate-900/12 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-xs font-bold flex items-center gap-1.5 truncate">
              <ImageIcon className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Referência 2D
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRefCropFront((v) => !v)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                  refCropFront
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-500/15 hover:bg-slate-500/25'
                }`}
                title="Alternar entre folha dupla (0° + 45°) e foco exclusivo 0° Frente"
              >
                {refCropFront ? '0° Frente' : '0° + 45°'}
              </button>
              <button
                type="button"
                onClick={() => setShowComparisonModal(true)}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                title="Ver prints e comparativo V1 × V2 × V3"
              >
                V1×V2×V3
              </button>
              <button
                type="button"
                onClick={() => setShowRef(false)}
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                aria-label="Fechar referência"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="relative w-full overflow-hidden bg-[#ebe6dc]">
            <img
              src={basketballRefSheetUrl}
              alt="Referência do jogador de basquete em frente e diagonal 45 graus"
              referrerPolicy="no-referrer"
              className={`w-full h-auto block transition-transform duration-200 ${
                refCropFront ? 'scale-[1.78] origin-[24%_48%]' : ''
              }`}
            />
          </div>
          <div className="px-3 py-1.5 text-[11px] flex items-center justify-between border-t border-slate-900/10 dark:border-white/10">
            <span className="font-semibold text-sky-600 dark:text-sky-400">
              Melhor: V3 Pintado 1:1 (Índigo)
            </span>
            <button
              type="button"
              onClick={() => setShowComparisonModal(true)}
              className="underline font-semibold hover:text-amber-500 cursor-pointer"
            >
              Ver Prints
            </button>
          </div>
        </aside>
      )}

      {/* Modal Comparativo de Métodos e Prints Lado a Lado (V1 × V2 × V3 + Referência) */}
      {showComparisonModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-5 overflow-y-auto">
          <div
            className={`relative w-full max-w-5xl rounded-2xl border shadow-2xl overflow-hidden my-auto ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700 text-slate-100'
                : 'bg-white border-slate-900/15 text-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-900/10 dark:border-white/10">
              <div>
                <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Comparação de Métodos 3D — Basquete V1 × V2 × V3 (Veredito: V3 Pintado 1:1)
                </h2>
                <p className="text-xs opacity-75">
                  Prints renderizados lado a lado da malha 3D real (Rosto Close-up + Corpo Inteiro) junto à referência 2D original
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowComparisonModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-500/15 cursor-pointer"
                aria-label="Fechar comparativo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-h-[82vh] overflow-y-auto">
              {/* Coluna Principal: Print Lado a Lado V1 × V2 × V3 */}
              <div className="lg:col-span-8 flex flex-col gap-2">
                <div className="grid grid-cols-3 text-center text-xs font-bold pb-1">
                  <span className="text-amber-600 dark:text-amber-400">
                    1. V1 (SDF / Marching Cubes 324p)
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    2. V2 (SDF / Marching Cubes 448p)
                  </span>
                  <span className="text-sky-600 dark:text-sky-400">
                    3. V3 Pintado 1:1 (Estilo Índigo ★)
                  </span>
                </div>
                <div className="rounded-xl border border-slate-900/15 dark:border-white/15 overflow-hidden bg-[#f4f0e8]">
                  <img
                    src={basketballComparisonUrl}
                    alt="Comparação lado a lado V1 vs V2 vs V3 (Rosto e Corpo Inteiro)"
                    className="w-full h-auto block"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVersion('v1');
                      setShowComparisonModal(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                      version === 'v1'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'border-slate-500/30 hover:bg-amber-500/10'
                    }`}
                  >
                    Inspecionar V1 no Palco
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVersion('v2');
                      setShowComparisonModal(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                      version === 'v2'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'border-slate-500/30 hover:bg-emerald-500/10'
                    }`}
                  >
                    Inspecionar V2 no Palco
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVersion('v3');
                      setShowComparisonModal(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                      version === 'v3'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'border-slate-500/30 hover:bg-sky-500/10'
                    }`}
                  >
                    Ativar V3 (Melhor Versão ★)
                  </button>
                </div>
              </div>

              {/* Coluna Direita: Janelinha da Referência Original + Diagnóstico Técnico dos Métodos */}
              <div className="lg:col-span-4 flex flex-col gap-3">
                <div className="rounded-xl border border-slate-900/15 dark:border-white/15 overflow-hidden">
                  <div className="px-3 py-1.5 text-xs font-bold bg-black/5 dark:bg-white/5 flex items-center justify-between">
                    <span>Referência 2D Original (0° + 45°)</span>
                  </div>
                  <img
                    src={basketballRefSheetUrl}
                    alt="Folha de referência 2D do jogador de basquete"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto block"
                  />
                </div>

                <div className="rounded-xl border border-slate-900/15 dark:border-white/15 p-3 text-xs space-y-2">
                  <div className="font-bold text-sky-600 dark:text-sky-400">
                    Por que a V3 (Pintura antes da malha — Estilo Índigo) vence:
                  </div>
                  <ul className="space-y-1.5 leading-relaxed opacity-90">
                    <li>
                      <strong>V1 e V2 (Marching Cubes / SDF):</strong> Geram a malha antes de pintar, causando aspecto de &ldquo;boneco de massinha&rdquo;, caroços nos cantos da mandíbula, olhos pequenos em buracos serrilhados, degrau de 90° na nuca/punho e teias entre os dedos.
                    </li>
                    <li>
                      <strong>V3 (Pintado em Curvas 1:1 + Botsch-Kobbelt):</strong> Pinta primeiro as camadas vetoriais (base, sombra muscular, lineart, olhos amendoados com íris âmbar, regata marinho/ouro e cachos afro) e triangula com <code>triangulateShape</code> + pescoço cilíndrico rotacionável e 5 dedos limpos.
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dock Inferior Retrátil */}
      <footer className="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-2">
        {/* Barra de Ajuste Fino do Papel Vegetal 1:1 */}
        {!dockCollapsed && tracingMode !== 'off' && (
          <div
            className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border px-3.5 py-1.5 shadow-md max-w-full text-xs ${
              darkBg
                ? 'bg-[#0f1928]/95 border-slate-700/80 text-slate-100'
                : 'bg-white/95 border-slate-900/10 text-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
              <Layers className="w-3.5 h-3.5" />
              Papel Vegetal 1:1:
            </span>

            <div className="inline-flex items-center rounded-lg p-0.5 bg-black/5 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setTracingMode('behind')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                  tracingMode === 'behind'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
                }`}
              >
                Fundo (Atrás)
              </button>
              <button
                type="button"
                onClick={() => setTracingMode('overlay')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                  tracingMode === 'overlay'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
                }`}
              >
                Sobreposto (Frente)
              </button>
              <button
                type="button"
                onClick={() => setTracingMode('off')}
                className="px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer text-slate-600 dark:text-slate-300 hover:text-red-500"
              >
                Ocultar
              </button>
            </div>

            <span className="h-3 w-px bg-slate-400/30" />

            <div className="inline-flex items-center rounded-lg p-0.5 bg-black/5 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setTracingPanel('front')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                  tracingPanel === 'front'
                    ? 'bg-[#1c2b4a] text-[#e6b33d] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
                }`}
              >
                0° Frente
              </button>
              <button
                type="button"
                onClick={() => setTracingPanel('diag45')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                  tracingPanel === 'diag45'
                    ? 'bg-[#1c2b4a] text-[#e6b33d] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-500'
                }`}
              >
                45° Diagonal
              </button>
            </div>

            <span className="h-3 w-px bg-slate-400/30" />

            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap">
              <span className="opacity-80">Opacidade:</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={tracingOpacity}
                onChange={(e) => setTracingOpacity(Number(e.target.value))}
                className="w-16 sm:w-20 accent-amber-600 cursor-pointer"
              />
              <span className="w-7 font-mono text-[10px] tabular-nums text-right">
                {Math.round(tracingOpacity * 100)}%
              </span>
            </label>
          </div>
        )}

        {!dockCollapsed && showRigPanel && (
          <div
            className={`pointer-events-auto w-[min(860px,calc(100vw-24px))] rounded-2xl border px-3.5 py-2.5 shadow-lg ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
                : 'bg-white border-slate-900/10 text-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Rig Vivo — Pescoço Rotacionável, Braços, 5 Dedos & Expressão Facial
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRig(DEFAULT_RIG)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    darkBg ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Pose Base A
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRig((r) => ({ ...r, headYaw: Math.abs(r.headYaw) > 0.15 ? 0 : 0.45 }))
                  }
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    Math.abs(rig.headYaw) > 0.15
                      ? 'bg-sky-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Girar Pescoço
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, armPose: r.armPose > 0.5 ? 0 : 0.85 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.armPose > 0.5
                      ? 'bg-amber-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Levantar Braços
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, fingerCurl: r.fingerCurl > 0.5 ? 0 : 0.8 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.fingerCurl > 0.5
                      ? 'bg-amber-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Fechar Dedos
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, blink: r.blink > 0.5 ? 0 : 1 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.blink > 0.5
                      ? 'bg-amber-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Piscar
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, mouthOpen: r.mouthOpen > 0.5 ? 0 : 0.85 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.mouthOpen > 0.5
                      ? 'bg-amber-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Abrir Boca
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-x-3 gap-y-1.5 text-[11px]">
              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Pescoço (Girar)</span>
                  <span className="font-mono">{Math.round((rig.headYaw * 180) / Math.PI)}°</span>
                </span>
                <input
                  type="range"
                  min={-0.65}
                  max={0.65}
                  step={0.02}
                  value={rig.headYaw}
                  onChange={(e) => setRig((r) => ({ ...r, headYaw: Number(e.target.value) }))}
                  className="accent-sky-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Braços</span>
                  <span className="font-mono">{Math.round(rig.armPose * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={-0.35}
                  max={1}
                  step={0.02}
                  value={rig.armPose}
                  onChange={(e) => setRig((r) => ({ ...r, armPose: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Dedos</span>
                  <span className="font-mono">{Math.round(rig.fingerCurl * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.fingerCurl}
                  onChange={(e) => setRig((r) => ({ ...r, fingerCurl: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Piscar</span>
                  <span className="font-mono">{Math.round(rig.blink * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.blink}
                  onChange={(e) => setRig((r) => ({ ...r, blink: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Abrir Boca</span>
                  <span className="font-mono">{Math.round(rig.mouthOpen * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.mouthOpen}
                  onChange={(e) => setRig((r) => ({ ...r, mouthOpen: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Sorriso</span>
                  <span className="font-mono">{Math.round(rig.smile * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.smile}
                  onChange={(e) => setRig((r) => ({ ...r, smile: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Olhar</span>
                  <span className="font-mono">{rig.eyeGazeX.toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={rig.eyeGazeX}
                  onChange={(e) => setRig((r) => ({ ...r, eyeGazeX: Number(e.target.value) }))}
                  className="accent-amber-600 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {dockCollapsed ? (
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-md cursor-pointer ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-slate-800 hover:bg-slate-50'
            }`}
          >
            <ChevronUp className="w-3.5 h-3.5" />
            Controles
          </button>
        ) : (
          <div
            className={`pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border px-3 py-2 shadow-lg max-w-full ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-100'
                : 'bg-white border-slate-900/10 text-slate-900'
            }`}
          >
            {(Object.keys(ANGLE_PRESETS) as BasketballAngleId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectAngle(id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  angleId === id && !autoRotate
                    ? 'bg-[#1c2b4a] text-[#e6b33d]'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                {ANGLE_PRESETS[id].label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                autoRotate
                  ? 'bg-sky-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              Girar 360°
            </button>

            <span className="mx-1 h-4 w-px bg-slate-400/30" />

            {(Object.keys(FOCUS_BOXES) as BasketballFocusId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectFocus(id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  focusId === id
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                {FOCUS_BOXES[id].label}
              </button>
            ))}

            <span className="mx-1 h-4 w-px bg-slate-400/30" />

            <button
              type="button"
              onClick={() => setShowHair((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showHair
                  ? 'bg-amber-700 text-white'
                  : darkBg
                    ? 'text-slate-400 hover:bg-white/10'
                    : 'text-slate-500 hover:bg-slate-900/8'
              }`}
            >
              {showHair ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Cabelo & Faixa
            </button>

            <button
              type="button"
              onClick={() => setShowOutfit((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showOutfit
                  ? 'bg-emerald-600 text-white'
                  : darkBg
                    ? 'text-slate-400 hover:bg-white/10'
                    : 'text-slate-500 hover:bg-slate-900/8'
              }`}
            >
              {showOutfit ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Uniforme
            </button>

            <button
              type="button"
              onClick={() => setShowLandmarks((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showLandmarks
                  ? 'bg-violet-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Landmarks 3D
            </button>

            <button
              type="button"
              onClick={() => {
                setTracingMode((m) => (m === 'behind' ? 'overlay' : m === 'overlay' ? 'off' : 'behind'));
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                tracingMode !== 'off'
                  ? 'bg-amber-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
              title="Alternar Papel Vegetal: Fundo (Atrás) / Sobreposto (Frente) / Oculto"
            >
              <Layers className="w-3.5 h-3.5" />
              {tracingMode === 'behind' ? 'Papel: Fundo' : tracingMode === 'overlay' ? 'Papel: Sobreposto' : 'Papel Vegetal'}
            </button>

            <button
              type="button"
              onClick={() => setShowRef((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showRef
                  ? 'bg-amber-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Referência
            </button>

            <button
              type="button"
              onClick={() => setShowWireframe((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showWireframe
                  ? 'bg-cyan-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              Malha 3D
            </button>

            <button
              type="button"
              onClick={() => setShowRigPanel((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showRigPanel
                  ? 'bg-amber-600 text-white'
                  : darkBg
                    ? 'text-amber-300 hover:bg-white/10'
                    : 'text-amber-700 hover:bg-amber-500/10'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Rig
            </button>

            <span className="mx-1 h-4 w-px bg-slate-400/30" />

            <button
              type="button"
              onClick={() => handleZoom(0.84)}
              title="Aproximar"
              className={`p-1.5 rounded-lg cursor-pointer ${
                darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(1.18)}
              title="Afastar"
              className={`p-1.5 rounded-lg cursor-pointer ${
                darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
              }`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleDarkBg}
              title="Alternar tema"
              className={`p-1.5 rounded-lg cursor-pointer ${
                darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
              }`}
            >
              {darkBg ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Resetar câmera e rig"
              className={`p-1.5 rounded-lg cursor-pointer ${
                darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              title="Exportar PNG"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                darkBg ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-900/8 hover:bg-slate-900/14'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
            <button
              type="button"
              onClick={() => setDockCollapsed(true)}
              title="Ocultar controles"
              className={`p-1.5 rounded-lg cursor-pointer ${
                darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
              }`}
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <span className="hidden md:inline-flex items-center gap-1 px-1.5 text-[11px] opacity-60">
              <Orbit className="w-3 h-3" />
              360°
            </span>
          </div>
        )}
      </footer>
    </div>
  );
};
