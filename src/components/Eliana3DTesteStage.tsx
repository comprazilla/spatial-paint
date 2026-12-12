import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  FileImage,
  Layers,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildEliana3DTestePaintedCurved3D,
  Eliana3DTesteLayerId,
} from '../engine/eliana3dTestePaintedCurved3D';
import {
  buildEliana3DTesteLandmarkerData,
  ELIANA_3D_TESTE_FACE_WIREFRAME_TRIANGLES,
  ELIANA_3D_TESTE_HAIR_CROWN_CUTOUT_URL,
  ELIANA_3D_TESTE_HSV_PENCIL_URL,
  ELIANA_3D_TESTE_HSV_ZONES_URL,
  ELIANA_3D_TESTE_IMAGE_URL,
  ELIANA_3D_TESTE_IMG_H,
  ELIANA_3D_TESTE_IMG_W,
  ELIANA_3D_TESTE_NO_BG_URL,
  ELIANA_3D_TESTE_OUTFIT_CUTOUT_URL,
  ELIANA_3D_TESTE_PARKED_SHEET_URL,
  ELIANA_3D_TESTE_SKIN_CUTOUT_URL,
  Eliana3DTesteLandmarkFilter,
} from '../engine/eliana3dTesteLandmarker';
import { ELIANA_3D_TESTE_DOG_CONTOURS_PX } from '../engine/eliana3dTesteDogContours';
import {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export type Eliana3DTesteTracingMode = 'behind' | 'overlay' | 'off';
export type Eliana3DTesteTracingPanel =
  | 'pose3_ref'
  | 'pose1_front'
  | 'pose2_side'
  | 'full_sheet';
export type Eliana3DTesteHsvTexMode =
  | 'parkedSheet'
  | 'skinOnly'
  | 'hairCrownOnly'
  | 'outfitOnly'
  | 'noBg'
  | 'hsvPencil'
  | 'hsvZones'
  | 'original';
export type Eliana3DTestePaintFillMode = 'bwSculpt' | 'originalSpray';

/**
 * Constrói o plano 3D do Papel Vegetal 1:1 para a folha 3D da Ruiva (1920×1280):
 *  - `pose3_ref`: Pose 3 (Referência Oficial Ruiva 3D com cabelo longo)
 *  - `pose1_front`: Pose 1 (Frente V Careca)
 *  - `pose2_side`: Pose 2 (Perfil 90° Careca)
 *  - `full_sheet`: Folha completa 1920×1280 (3 vistas)
 */
function buildRuiva3DTracingQuad(panel: Eliana3DTesteTracingPanel): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  let uMin = 0.0;
  let uMax = 1.0;
  let w = 2700;
  const h = 1800;
  const yBottom = -95;
  const yTop = yBottom + h;

  if (panel === 'pose1_front') {
    uMin = 0.0;
    uMax = 820 / 1920;
    w = 1150;
  } else if (panel === 'pose2_side') {
    uMin = 820 / 1920;
    uMax = 1210 / 1920;
    w = 550;
  } else if (panel === 'pose3_ref') {
    uMin = 1210 / 1920;
    uMax = 1.0;
    w = 1000;
  } else {
    uMin = 0.0;
    uMax = 1.0;
    w = 2700;
  }

  const halfW = w * 0.5;
  const positions = new Float32Array([
    -halfW, yBottom, 0,
     halfW, yBottom, 0,
     halfW, yTop,    0,
    -halfW, yTop,    0,
  ]);
  const uvs = new Float32Array([
    uMin, 0.0,
    uMax, 0.0,
    uMax, 1.0,
    uMin, 1.0,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

export interface Eliana3DTesteStageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  autoRotate: boolean;
  landmarkFilter: Eliana3DTesteLandmarkFilter;
  tracingMode: Eliana3DTesteTracingMode;
  tracingOpacity: number;
  tracingPanel: Eliana3DTesteTracingPanel;
  pixelArtMode: boolean;
  pixelResHeight: number;
  showRefCard: boolean;
  onCloseRefCard: () => void;
  onTriangleCountChange?: (tris: number) => void;
  stageRef?: React.RefObject<UnifiedStageHandle | null>;
}

const FOCUS_BOXES: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; dist: number; pitch: number }
> = {
  full: { tx: 0, ty: 865, tz: 0, dist: 3620, pitch: 0.02 },
  face: { tx: 0, ty: 1465, tz: 22, dist: 560, pitch: 0.02 },
  hands: { tx: 495, ty: 1552, tz: 8, dist: 480, pitch: 0.03 },
  feet: { tx: 0, ty: 125, tz: 18, dist: 740, pitch: 0.06 },
};

const VERTEX_SHADER_ELIANA_3D = /* glsl */ `
  attribute vec3 color;
  attribute vec4 aBodyRig;      // x: armSide, y: armWeight, z: legSide, w: upperLegWeight
  attribute vec4 aFingerRig;    // x: lowerLegWeight, y: fingerId, z: fingerCurlWeight, w: irisTrackWeight
  attribute vec4 aFaceMouthRig; // x: jawWeight, y: upperLipWeight, z: lowerLipWeight, w: mouthCornerSide
  attribute vec4 aFaceEyeRig;   // x: mouthCavityDepth, y: upperEyelidWeight, z: lowerEyelidWeight, w: airbrushAO
  attribute vec3 aKnucklePos;
  attribute vec3 aCurlAxis;

  uniform float uTime;
  uniform float uBreath;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uHeadRoll;
  uniform float uEyeYaw;
  uniform float uEyePitch;
  uniform float uArmPose;
  uniform float uArmClap;
  uniform float uFingerCurl;
  uniform float uFingerSplay;
  uniform float uThumbReach;
  uniform float uMouthOpen;
  uniform float uSmile;
  uniform float uBlink;
  uniform float uLeftHipPitch;
  uniform float uRightHipPitch;
  uniform float uLeftKneePitch;
  uniform float uRightKneePitch;
  uniform float uBodyBobY;
  uniform float uBodyLeanPitch;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vAO;

  vec2 rot2D(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  vec3 rotateAxisAngle(vec3 v, vec3 axis, float angle) {
    vec3 k = normalize(axis);
    float c = cos(angle);
    float s = sin(angle);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }

  vec3 deformPosition(vec3 p, inout vec3 n) {
    float aArmSide = aBodyRig.x;
    float aArmWeight = aBodyRig.y;
    float aLegSide = aBodyRig.z;
    float aUpperLegWeight = aBodyRig.w;

    float aLowerLegWeight = aFingerRig.x;
    float aFingerId = aFingerRig.y;
    float aFingerCurlWeight = aFingerRig.z;
    float aIrisTrackWeight = aFingerRig.w;

    float aJawWeight = aFaceMouthRig.x;
    float aUpperLipWeight = aFaceMouthRig.y;
    float aLowerLipWeight = aFaceMouthRig.z;
    float aMouthCornerSide = aFaceMouthRig.w;

    float aMouthCavityDepth = aFaceEyeRig.x;
    float aUpperEyelidWeight = aFaceEyeRig.y;
    float aLowerEyelidWeight = aFaceEyeRig.z;
    // 1. Respiração suave no tórax superior (Y = 940..1260)
    float chestMask = smoothstep(940.0, 1140.0, p.y) * (1.0 - smoothstep(1230.0, 1310.0, p.y));
    float breathWave = sin(uTime * 2.1) * 3.8 * uBreath;
    p.z += chestMask * breathWave * sign(p.z + 0.01);
    p.y += chestMask * breathWave * 0.35;

    // 2. Dobramento 3D real dos 5 dedos ao redor dos nós (Rodrigues axis-angle)
    if (aFingerId > 0.5 && aFingerCurlWeight > 0.001 && (abs(uFingerCurl) > 0.001 || abs(uFingerSplay) > 0.001 || abs(uThumbReach) > 0.001)) {
      float curlAmt = uFingerCurl * (0.4 + 0.72 * aFingerCurlWeight) * 1.42;
      if (aFingerId < 1.5) {
        curlAmt += uThumbReach * 0.72 * aFingerCurlWeight;
      }
      vec3 relF = p - aKnucklePos;
      relF = rotateAxisAngle(relF, aCurlAxis, curlAmt);
      if (abs(uFingerSplay) > 0.001 && aFingerId > 1.5) {
        float splayOffset = (aFingerId - 3.0) * 0.14 * uFingerSplay * aFingerCurlWeight;
        relF.xy = rot2D(relF.xy, splayOffset * aArmSide);
      }
      p = aKnucklePos + relF;
      n = rotateAxisAngle(n, aCurlAxis, curlAmt);
    }

    // 3. Expressões faciais 3D (Boca sorridente aberta, piscar e seguimento da íris âmbar)
    if (aJawWeight > 0.001 || aUpperLipWeight > 0.001 || aLowerLipWeight > 0.001 || abs(aMouthCornerSide) > 0.001) {
      float jawDrop = uMouthOpen * 13.5 * aJawWeight;
      p.y -= jawDrop;
      p.z -= uMouthOpen * 3.2 * aJawWeight;

      p.y += uMouthOpen * 2.6 * aUpperLipWeight;
      p.y -= uMouthOpen * 6.8 * aLowerLipWeight;

      if (abs(aMouthCornerSide) > 0.001) {
        float cornerW = abs(aMouthCornerSide);
        float cSide = sign(aMouthCornerSide);
        p.x += cSide * uSmile * 4.8 * cornerW;
        p.y += uSmile * 4.2 * cornerW;
        p.z -= uSmile * 1.4 * cornerW;
      }

      if (aMouthCavityDepth > 0.001) {
        p.y -= uMouthOpen * 5.2 * aMouthCavityDepth;
      }
    }

    if (aUpperEyelidWeight > 0.001 || aLowerEyelidWeight > 0.001) {
      p.y -= uBlink * 13.8 * aUpperEyelidWeight;
      p.z += uBlink * 1.8 * aUpperEyelidWeight;
      p.y += uBlink * 4.0 * aLowerEyelidWeight;
    }

    // Olhar "Follow-Me" da Íris Castanho-Âmbar dentro da órbita côncava 3D
    if (aIrisTrackWeight > 0.001) {
      p.x += uEyeYaw * 7.2 * aIrisTrackWeight;
      p.y += uEyePitch * 5.0 * aIrisTrackWeight;
    }

    // 4. Articulação dos Braços em V (pivô do ombro em |X| = 92, Y = 1280)
    // Na pose original a Princesa Eliana está com os braços em V para cima;
    // uArmPose rotaciona suavemente os braços para baixo (pose A) ou para cima.
    if (abs(aArmSide) > 0.5 && aArmWeight > 0.001) {
      vec3 shoulderPivot = vec3(aArmSide * 92.0, 1280.0, 2.0);
      vec3 rel = p - shoulderPivot;
      // Quando uArmPose > 0, baixa os braços da pose V para pose relaxada;
      // quando uArmClap > 0, traz os braços para frente.
      float rollAngle = -aArmSide * uArmPose * 1.15 * aArmWeight;
      rel.xy = rot2D(rel.xy, rollAngle);
      n.xy = rot2D(n.xy, rollAngle);

      if (uArmClap > 0.001) {
        float clapYaw = -aArmSide * uArmClap * 1.05 * aArmWeight;
        rel.xz = rot2D(rel.xz, clapYaw);
        n.xz = rot2D(n.xz, clapYaw);
        rel.z += uArmClap * 52.0 * aArmWeight;
      }
      p = shoulderPivot + rel;
    }

    // 5. Rotação da Cabeça + Coroa + Topo do Cabelo (pivô cervical em Y = 1295, Z = 4)
    float headMask = smoothstep(1292.0, 1340.0, p.y) * (1.0 - aArmWeight);
    if (headMask > 0.001) {
      vec3 neckPivot = vec3(0.0, 1295.0, 4.0);
      vec3 relH = p - neckPivot;
      relH.yz = rot2D(relH.yz, uHeadPitch * headMask);
      n.yz = rot2D(n.yz, uHeadPitch * headMask);
      relH.xz = rot2D(relH.xz, uHeadYaw * headMask);
      n.xz = rot2D(n.xz, uHeadYaw * headMask);
      relH.xy = rot2D(relH.xy, uHeadRoll * headMask);
      n.xy = rot2D(n.xy, uHeadRoll * headMask);
      p = neckPivot + relH;
    }

    // 6. Articulação de Quadril (Y = 845) e Joelho (Y = 532)
    if (abs(aLegSide) > 0.5 && aUpperLegWeight > 0.001) {
      float hipPitch = (aLegSide > 0.0 ? uRightHipPitch : uLeftHipPitch) * aUpperLegWeight;
      float kneePitch = (aLegSide > 0.0 ? uRightKneePitch : uLeftKneePitch) * aLowerLegWeight;

      if (abs(kneePitch) > 0.0005) {
        vec3 kneePivot = vec3(aLegSide * 64.0, 532.0, 2.0);
        vec3 relK = p - kneePivot;
        relK.yz = rot2D(relK.yz, kneePitch);
        n.yz = rot2D(n.yz, kneePitch);
        p = kneePivot + relK;
      }

      if (abs(hipPitch) > 0.0005) {
        vec3 hipPivot = vec3(aLegSide * 74.0, 845.0, 2.0);
        vec3 relHip = p - hipPivot;
        relHip.yz = rot2D(relHip.yz, hipPitch);
        n.yz = rot2D(n.yz, hipPitch);
        p = hipPivot + relHip;
      }
    }

    // 7. Inclinação de tronco e bobbing vertical (walk / jump / sit)
    if (abs(uBodyLeanPitch) > 0.0005) {
      float torsoW = smoothstep(825.0, 960.0, p.y);
      vec3 waistPivot = vec3(0.0, 845.0, 2.0);
      vec3 relW = p - waistPivot;
      relW.yz = rot2D(relW.yz, uBodyLeanPitch * torsoW);
      n.yz = rot2D(n.yz, uBodyLeanPitch * torsoW);
      p = waistPivot + relW;
    }

    p.y += uBodyBobY;
    return p;
  }

  void main() {
    vColor = color;
    vAO = clamp(aFaceEyeRig.w > 0.01 ? aFaceEyeRig.w : 1.0, 0.55, 1.0);
    vec3 n = normalize(normal);
    vec3 deformed = deformPosition(position, n);
    vLocalPos = deformed;

    vec4 worldPos = modelMatrix * vec4(deformed, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * n);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER_ELIANA_3D = /* glsl */ `
  precision highp float;

  uniform vec3 uKeyLightDir;
  uniform float uShadowStrength;
  uniform int uStyleMode; // 0 = Spray/Airbrush Cor Original, 1 = Argila Escultórica, 2 = Zonas Anatômicas, 3 = Normal Map 3D
  uniform float uColorFillMix; // 0.0 = Escultura Base P&B Limpa -> 1.0 = Preenchimento Spray Cor Original
  uniform float uPixelMode;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vAO;

  // Micro-textura aveludada ultra-sutil (sem aspecto de massinha plástica!)
  float softSprayMist(vec3 p) {
    float a = sin(p.x * 0.23 + p.y * 0.19) * cos(p.z * 0.27 - p.y * 0.17);
    float b = sin(p.x * 0.51 - p.z * 0.43 + p.y * 0.31);
    return (a * 0.6 + b * 0.4) * 0.5 + 0.5;
  }

  // Sardas delicadas determinísticas sobre o dorso do nariz e maçãs do rosto (assinatura da referência!)
  float evalElianaFreckles(vec3 p) {
    if (p.z < 42.0 || p.y < 1384.0 || p.y > 1422.0 || abs(p.x) > 56.0) {
      return 0.0;
    }
    vec2 q = vec2(abs(p.x), p.y - 1403.0);
    // Máscara suave em asa de borboleta (dorso do nariz + topo das bochechas)
    float cheekBand = exp(-((q.x - 30.0) * (q.x - 30.0)) / 360.0 - (q.y * q.y) / 145.0);
    float noseBridge = exp(-(q.x * q.x) / 110.0 - ((q.y - 2.0) * (q.y - 2.0)) / 80.0);
    float regionMask = clamp(cheekBand + noseBridge * 0.85, 0.0, 1.0);
    if (regionMask < 0.08) return 0.0;

    // Pontinhos orgânicos distribuídos sem grade regular
    vec2 cell = floor(p.xy * 0.175);
    vec2 f = fract(p.xy * 0.175) - 0.5;
    float h1 = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    float h2 = fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
    vec2 jitter = (vec2(h1, h2) - 0.5) * 0.48;
    float d = length(f - jitter);
    float dotMask = (1.0 - smoothstep(0.08, 0.20, d)) * step(0.42, h1);
    return dotMask * regionMask * 0.34;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      N = -N;
    }

    // Modo 3: Mapa de Normais 3D
    if (uStyleMode == 3) {
      vec3 nVis = normalize(N) * 0.5 + 0.5;
      gl_FragColor = vec4(nVis, 1.0);
      return;
    }

    vec3 baseCol = vColor;
    if (uStyleMode == 0) {
      // Fluxo Base P&B (Escultura Estanque) -> Preencher com Cor Original (Spray/Airbrush)
      float lum = dot(vColor, vec3(0.299, 0.587, 0.114));
      float bwTone = mix(0.18, 0.88, smoothstep(0.02, 0.78, lum));
      vec3 bwSculptCol = vec3(bwTone, bwTone * 0.995, bwTone * 0.985);
      baseCol = mix(bwSculptCol, vColor, uColorFillMix);

      // Aplica sardas delicadas apenas sobre a pele do rosto (nunca sobre sclera branca ou lábios)
      bool isFaceSkin =
        vColor.r > 0.35 &&
        vColor.g > 0.18 &&
        vColor.b > 0.08 &&
        (vColor.r - vColor.b) > 0.10 &&
        vColor.g < 0.82;
      if (isFaceSkin && uColorFillMix > 0.25) {
        float freckleAmt = evalElianaFreckles(vLocalPos) * uColorFillMix;
        baseCol = mix(baseCol, vec3(0.36, 0.13, 0.06), freckleAmt);
      }
    } else if (uStyleMode == 1) {
      // Argila Escultórica Quente (em espaço linear para renderizar suave após sRGB)
      baseCol = vec3(0.68, 0.59, 0.53);
    } else if (uStyleMode == 2) {
      // Zonas Anatômicas 3D (em espaço linear)
      if (vLocalPos.y > 1532.0 && abs(vLocalPos.x) < 76.0 && vLocalPos.z > 14.0) {
        baseCol = vec3(0.92, 0.58, 0.05); // Coroa Real Dourada
      } else if (vLocalPos.z < -62.0 && vLocalPos.y > 680.0 && vLocalPos.y < 1565.0) {
        baseCol = vec3(0.84, 0.20, 0.04); // Cascata de Cabelo Ruivo
      } else if (vLocalPos.y > 1320.0 && abs(vLocalPos.x) < 92.0) {
        baseCol = vec3(0.88, 0.36, 0.20); // Cabeça & Rosto 150-pt
      } else if (abs(vLocalPos.x) > 445.0 && vLocalPos.y > 1485.0) {
        baseCol = vec3(0.06, 0.68, 0.36); // 10 Dedos Articulados
      } else if (abs(vLocalPos.x) > 90.0 && vLocalPos.y > 1220.0) {
        baseCol = vec3(0.12, 0.48, 0.90); // Braços Erguidos em V
      } else if (vLocalPos.y > 934.0) {
        baseCol = vec3(0.42, 0.24, 0.88); // Tube Top Branco
      } else if (vLocalPos.y > 780.0) {
        baseCol = vec3(0.86, 0.24, 0.48); // Shorts Branco
      } else if (vLocalPos.y > 171.0) {
        baseCol = vec3(0.90, 0.54, 0.10); // Pernas & Joelhos
      } else {
        baseCol = vec3(0.82, 0.07, 0.10); // Tênis Branco/Vermelho
      }
    }

    vec3 L = normalize(uKeyLightDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);
    float ndotl = dot(N, L);
    float halfLambert = ndotl * 0.5 + 0.5;
    float nh = max(0.0, dot(N, H));

    // Iluminação cinematográfica Pixar/Fortiche fosca & aveludada (ZERO aspecto plástico/massinha!)
    float aoLit = mix(1.0, vAO, 0.80);
    float keyWrap = smoothstep(0.18, 0.78, halfLambert * aoLit);
    float hemiFill = N.y * 0.5 + 0.5;
    float terminatorBand =
      smoothstep(0.24, 0.48, halfLambert) * (1.0 - smoothstep(0.48, 0.72, halfLambert));

    // Sombra suave neutra na base P&B e sombra quente/pêssego-subsurface na cor original
    vec3 coolShadow = baseCol * vec3(0.62, 0.64, 0.70);
    vec3 warmShadow = baseCol * vec3(0.70, 0.55, 0.52);
    vec3 shadowTint = mix(coolShadow, warmShadow, uStyleMode == 0 ? uColorFillMix : 0.60);
    vec3 skyBounce = baseCol * mix(vec3(0.88, 0.86, 0.90), vec3(1.03, 1.02, 1.00), hemiFill);
    vec3 warmTerminator = baseCol * vec3(1.08, 0.82, 0.68);

    vec3 litCol = mix(shadowTint, skyBounce * 1.04, keyWrap);
    litCol = mix(
      litCol,
      warmTerminator,
      terminatorBand * (uStyleMode == 0 ? 0.22 * uColorFillMix : 0.16)
    );

    // Especular SELETIVO: pele e algodão são 100% foscos/aveludados (0 brilho plástico!);
    // brilho reservado APENAS para olhos, coroa dourada e seda do cabelo ruivo!
    bool isEyeZone =
      vLocalPos.y > 1412.0 &&
      vLocalPos.y < 1458.0 &&
      abs(vLocalPos.x) > 16.0 &&
      abs(vLocalPos.x) < 68.0 &&
      vLocalPos.z > 40.0;
    bool isCrownZone =
      vLocalPos.y > 1534.0 &&
      abs(vLocalPos.x) < 82.0 &&
      vLocalPos.z > 6.0;
    bool isCopperHair =
      uStyleMode == 0 &&
      uColorFillMix > 0.3 &&
      vColor.r > vColor.b * 2.4 &&
      vColor.r > vColor.g * 1.45 &&
      vColor.g < 0.28;

    if (isEyeZone && uStyleMode == 0) {
      litCol += vec3(1.0, 0.99, 0.97) * pow(nh, 68.0) * 0.42;
    } else if (isCrownZone && uStyleMode == 0) {
      litCol += vec3(1.0, 0.88, 0.52) * pow(nh, 28.0) * 0.34;
    } else if (isCopperHair) {
      litCol += vec3(1.0, 0.52, 0.24) * pow(nh, 18.0) * 0.12 * aoLit;
    }

    // Grão aveludado ultra-discreto de estúdio
    float mist = (softSprayMist(vLocalPos) - 0.5) * 0.014;
    litCol += baseCol * mist;

    float shadeFactor = mix(1.0, 0.82, uShadowStrength);
    vec3 finalCol = mix(baseCol * aoLit, litCol, shadeFactor);

    // Rim light suave e discreto para recorte 3D limpo em 360°
    float rim = pow(1.0 - max(0.0, dot(N, V)), 3.8);
    finalCol += mix(vec3(0.86, 0.90, 0.98), baseCol * 1.12, 0.65) * rim * 0.11;

    // Quantização de paleta quando Modo 16-Bit Pixel Art estiver ativo
    if (uPixelMode > 0.5) {
      finalCol = floor(finalCol * 12.0 + 0.5) / 12.0;
    }

    gl_FragColor = vec4(finalCol, 1.0);
    #include <colorspace_fragment>
  }
`;

export const Eliana3DTesteStage = React.forwardRef<
  UnifiedStageHandle,
  Eliana3DTesteStageProps
>(function Eliana3DTesteStageInner(
  {
    darkBg,
    styleMode,
    lighting,
    rig,
    showHair,
    showOutfit,
    showWireframe,
    autoRotate,
    landmarkFilter,
    tracingMode,
    tracingOpacity,
    tracingPanel,
    pixelArtMode,
    pixelResHeight,
    showRefCard,
    onCloseRefCard,
    onTriangleCountChange,
    stageRef,
  },
  forwardedRef,
) {
  // Permite alternar entre o Palco 3D 360° WebGL (padrão) e a Prancheta 2D HSV + Lupa 4.2x
  const [stageMode, setStageMode] = useState<'3d360' | '2dHsvBoard'>('3d360');
  const [paintFillMode, setPaintFillMode] =
    useState<Eliana3DTestePaintFillMode>('originalSpray');
  const [hsvTexMode, setHsvTexMode] =
    useState<Eliana3DTesteHsvTexMode>('parkedSheet');
  const [parkHairAside, setParkHairAside] = useState<boolean>(false);
  const [parkClothesAside, setParkClothesAside] = useState<boolean>(false);
  const [show3DWireframeFace, setShow3DWireframeFace] = useState<boolean>(false);
  const [showPencilOverlay2D, setShowPencilOverlay2D] = useState<boolean>(false);

  // Refs para o Palco 3D WebGL
  const mount3DRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const characterGroupRef = useRef<THREE.Group | null>(null);
  const layerMeshRefs = useRef<
    Partial<Record<Eliana3DTesteLayerId, THREE.Mesh>>
  >({});
  const wireframeGroupRef = useRef<THREE.Group | null>(null);
  const landmarks3DGroupRef = useRef<THREE.Group | null>(null);
  const faceDelaunay3DRef = useRef<THREE.LineSegments | null>(null);
  const tracingPlaneRef = useRef<THREE.Mesh | null>(null);
  const tracingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const loadedTexturesRef = useRef<
    Partial<Record<Eliana3DTesteHsvTexMode, THREE.Texture>>
  >({});

  // Target de câmera suave
  const camAnimRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  }>({
    active: false,
    targetPos: new THREE.Vector3(0, 910, 3620),
    targetLook: new THREE.Vector3(0, 865, 0),
  });

  // Refs de estado vivo para o loop 60fps
  const liveStateRef = useRef({
    darkBg,
    styleMode,
    lighting,
    rig,
    showHair,
    showOutfit,
    showWireframe,
    autoRotate,
    landmarkFilter,
    tracingMode,
    tracingOpacity,
    paintFillMode,
    hsvTexMode,
    parkHairAside,
    parkClothesAside,
    show3DWireframeFace,
    pixelArtMode,
    pixelResHeight,
  });

  useEffect(() => {
    liveStateRef.current = {
      darkBg,
      styleMode,
      lighting,
      rig,
      showHair,
      showOutfit,
      showWireframe,
      autoRotate,
      landmarkFilter,
      tracingMode,
      tracingOpacity,
      paintFillMode,
      hsvTexMode,
      parkHairAside,
      parkClothesAside,
      show3DWireframeFace,
      pixelArtMode,
      pixelResHeight,
    };
  }, [
    darkBg,
    styleMode,
    lighting,
    rig,
    showHair,
    showOutfit,
    showWireframe,
    autoRotate,
    landmarkFilter,
    tracingMode,
    tracingOpacity,
    paintFillMode,
    hsvTexMode,
    parkHairAside,
    parkClothesAside,
    show3DWireframeFace,
    pixelArtMode,
    pixelResHeight,
  ]);

  // Build da geometria 3D 360° e dos 400 landmarks 3D
  const buildResult = useMemo(() => buildEliana3DTestePaintedCurved3D(), []);
  const landmarkData = useMemo(() => buildEliana3DTesteLandmarkerData(), []);

  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  useEffect(() => {
    onTriangleCountChangeRef.current?.(buildResult.stats.triangles);
  }, [buildResult.stats.triangles]);

  // Uniforms compartilhados entre as 6 camadas 3D
  const sharedUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBreath: { value: 0.7 },
      uHeadYaw: { value: 0 },
      uHeadPitch: { value: 0 },
      uHeadRoll: { value: 0 },
      uEyeYaw: { value: 0 },
      uEyePitch: { value: 0 },
      uArmPose: { value: 0 },
      uArmClap: { value: 0 },
      uFingerCurl: { value: 0 },
      uFingerSplay: { value: 0 },
      uThumbReach: { value: 0 },
      uMouthOpen: { value: 0 },
      uSmile: { value: 0.35 },
      uBlink: { value: 0 },
      uLeftHipPitch: { value: 0 },
      uRightHipPitch: { value: 0 },
      uLeftKneePitch: { value: 0 },
      uRightKneePitch: { value: 0 },
      uBodyBobY: { value: 0 },
      uBodyLeanPitch: { value: 0 },
      uKeyLightDir: { value: new THREE.Vector3(0.45, 0.58, 0.85).normalize() },
      uShadowStrength: { value: 0.58 },
      uStyleMode: { value: 0 },
      uColorFillMix: { value: 1.0 },
      uPixelMode: { value: 0 },
    }),
    [],
  );

  // Funções de controle da câmera (UnifiedStageHandle)
  const selectFocus = useCallback((focus: UnifiedFocusId) => {
    const spec = FOCUS_BOXES[focus] || FOCUS_BOXES.full;
    const look = new THREE.Vector3(spec.tx, spec.ty, spec.tz);
    const pos = new THREE.Vector3(
      spec.tx,
      spec.ty + Math.sin(spec.pitch) * spec.dist,
      spec.tz + Math.cos(spec.pitch) * spec.dist,
    );
    camAnimRef.current = {
      active: true,
      targetPos: pos,
      targetLook: look,
    };
  }, []);

  const selectAngle = useCallback((preset: UnifiedCameraAngle) => {
    const look = controlsRef.current
      ? controlsRef.current.target.clone()
      : new THREE.Vector3(0, 865, 0);
    const dist =
      cameraRef.current && controlsRef.current
        ? cameraRef.current.position.distanceTo(controlsRef.current.target)
        : 3620;

    let yaw = 0;
    const pitch = 0.03;
    if (preset === 'front') yaw = 0;
    else if (preset === 'threeQuarter') yaw = Math.PI * 0.22;
    else if (preset === 'profile') yaw = Math.PI * 0.5;
    else if (preset === 'back') yaw = Math.PI;

    const pos = new THREE.Vector3(
      look.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      look.y + Math.sin(pitch) * dist,
      look.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camAnimRef.current = {
      active: true,
      targetPos: pos,
      targetLook: look,
    };
  }, []);

  const zoomBy = useCallback((factor: number) => {
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;
    const dir = cam.position.clone().sub(ctrls.target);
    const nextLen = THREE.MathUtils.clamp(dir.length() / factor, 240, 6800);
    dir.setLength(nextLen);
    cam.position.copy(ctrls.target).add(dir);
    ctrls.update();
    camAnimRef.current.active = false;
  }, []);

  const resetCamera = useCallback(() => {
    selectFocus('full');
  }, [selectFocus]);

  const exportPng = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'princesa_eliana_3d_teste_360.png';
    a.click();
  }, []);

  // Expõe handle tanto para ref quanto para stageRef
  useEffect(() => {
    const handle: UnifiedStageHandle = {
      selectFocus,
      selectAngle,
      resetCamera,
      zoomBy,
      exportPng,
    };
    if (stageRef && 'current' in stageRef) {
      (stageRef as React.MutableRefObject<UnifiedStageHandle | null>).current =
        handle;
    }
    if (typeof forwardedRef === 'function') {
      forwardedRef(handle);
    } else if (forwardedRef && 'current' in forwardedRef) {
      (
        forwardedRef as React.MutableRefObject<UnifiedStageHandle | null>
      ).current = handle;
    }
  }, [
    selectFocus,
    selectAngle,
    resetCamera,
    zoomBy,
    exportPng,
    stageRef,
    forwardedRef,
  ]);

  // Inicialização do Palco Three.js WebGL 3D 360°
  useEffect(() => {
    if (stageMode !== '3d360') return;
    const container = mount3DRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(
      liveStateRef.current.darkBg ? '#0b111d' : '#f4f1ea',
    );

    const camera = new THREE.PerspectiveCamera(28, width / height, 15, 14000);
    camera.position.set(0, 910, 3620);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    const envTex = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = envTex;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 865, 0);
    controls.minDistance = 220;
    controls.maxDistance = 7200;
    controls.update();
    controlsRef.current = controls;

    // 1. Piso Circular Discreto em Y = 0 (sob a sola dos tênis da Princesa Eliana)
    const floorGeom = new THREE.CircleGeometry(460, 48);
    floorGeom.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      color: liveStateRef.current.darkBg ? '#131d31' : '#e5dfd5',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.position.set(0, -1, 0);
    scene.add(floorMesh);

    // 2. Grupo 3D 360° da Princesa Eliana (6 camadas articuladas por shader GPU)
    const charGroup = new THREE.Group();
    characterGroupRef.current = charGroup;
    scene.add(charGroup);

    const shaderMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER_ELIANA_3D,
      fragmentShader: FRAGMENT_SHADER_ELIANA_3D,
      uniforms: sharedUniforms,
      side: THREE.DoubleSide,
    });

    const wireGroup = new THREE.Group();
    wireframeGroupRef.current = wireGroup;
    scene.add(wireGroup);

    const wireMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      wireframe: true,
      transparent: true,
      opacity: 0.34,
    });

    const layerOrder: Eliana3DTesteLayerId[] = [
      'bodySkin',
      'headFace',
      'topOutfit',
      'skirtOutfit',
      'boots',
      'hair',
    ];

    layerMeshRefs.current = {};
    for (const lid of layerOrder) {
      const geom = buildResult.layerMeshes[lid];
      const mesh = new THREE.Mesh(geom, shaderMat);
      mesh.frustumCulled = false;
      charGroup.add(mesh);
      layerMeshRefs.current[lid] = mesh;

      const wMesh = new THREE.Mesh(geom, wireMat);
      wMesh.frustumCulled = false;
      wMesh.name = lid;
      wireGroup.add(wMesh);
    }

    // 3. Quad 3D do Papel Vegetal 1:1 alinhado com a folha 3D da Ruiva (1920 × 1280)
    const planeGeom = buildRuiva3DTracingQuad(tracingPanel);
    const planeMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: liveStateRef.current.tracingOpacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    tracingMatRef.current = planeMat;

    const tracingPlane = new THREE.Mesh(planeGeom, planeMat);
    tracingPlane.position.set(0, 0, -95.0);
    tracingPlane.renderOrder = 10;
    tracingPlaneRef.current = tracingPlane;
    scene.add(tracingPlane);

    // Carrega as texturas HSV extraídas (incluindo os recortes guardados do lado!) via THREE.TextureLoader
    const texLoader = new THREE.TextureLoader();
    const urlMap: Record<Eliana3DTesteHsvTexMode, string> = {
      parkedSheet: ELIANA_3D_TESTE_PARKED_SHEET_URL,
      skinOnly: ELIANA_3D_TESTE_SKIN_CUTOUT_URL,
      hairCrownOnly: ELIANA_3D_TESTE_HAIR_CROWN_CUTOUT_URL,
      outfitOnly: ELIANA_3D_TESTE_OUTFIT_CUTOUT_URL,
      noBg: ELIANA_3D_TESTE_NO_BG_URL,
      hsvPencil: ELIANA_3D_TESTE_HSV_PENCIL_URL,
      hsvZones: ELIANA_3D_TESTE_HSV_ZONES_URL,
      original: ELIANA_3D_TESTE_IMAGE_URL,
    };
    let disposed = false;
    (Object.keys(urlMap) as Eliana3DTesteHsvTexMode[]).forEach((modeKey) => {
      texLoader.load(urlMap[modeKey], (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        loadedTexturesRef.current[modeKey] = tex;
        if (
          liveStateRef.current.hsvTexMode === modeKey &&
          tracingMatRef.current
        ) {
          tracingMatRef.current.map = tex;
          tracingMatRef.current.needsUpdate = true;
        }
      });
    });

    // 4. Malha Wireframe Delaunay 3D do Rosto (150 pontos -> 276 triângulos no rosto 3D!)
    const facePts = landmarkData.points.filter((p) => p.group === 'faceDense');
    const wireLinePositions: number[] = [];
    for (const [i0, i1, i2] of ELIANA_3D_TESTE_FACE_WIREFRAME_TRIANGLES) {
      const p0 = facePts[i0];
      const p1 = facePts[i1];
      const p2 = facePts[i2];
      if (!p0 || !p1 || !p2) continue;
      // Leve offset +1.8 em Z para que a teia 3D do landmarker brilhe limpa sobre a pele 3D
      wireLinePositions.push(
        p0.pos[0],
        p0.pos[1],
        p0.pos[2] + 1.8,
        p1.pos[0],
        p1.pos[1],
        p1.pos[2] + 1.8,
        p1.pos[0],
        p1.pos[1],
        p1.pos[2] + 1.8,
        p2.pos[0],
        p2.pos[1],
        p2.pos[2] + 1.8,
        p2.pos[0],
        p2.pos[1],
        p2.pos[2] + 1.8,
        p0.pos[0],
        p0.pos[1],
        p0.pos[2] + 1.8,
      );
    }
    const faceDelaunayGeom = new THREE.BufferGeometry();
    faceDelaunayGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(wireLinePositions, 3),
    );
    const faceDelaunayMat = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.78,
      depthTest: true,
    });
    const faceDelaunayLines = new THREE.LineSegments(
      faceDelaunayGeom,
      faceDelaunayMat,
    );
    faceDelaunayLines.renderOrder = 18;
    faceDelaunay3DRef.current = faceDelaunayLines;
    scene.add(faceDelaunayLines);

    // 5. 400 Landmarks 3D (150 Rosto Denso + 250 Corpo V-Pose & Coroa) via BufferGeometry + Points
    const lmGroup = new THREE.Group();
    landmarks3DGroupRef.current = lmGroup;
    scene.add(lmGroup);

    const buildLandmarkPointsCloud = (
      groupKey: 'faceDense' | 'pose1',
      pointSize: number,
    ): THREE.Points => {
      const posArr: number[] = [];
      const colArr: number[] = [];
      const tmpC = new THREE.Color();
      for (const pt of landmarkData.points) {
        if (pt.group !== groupKey) continue;
        posArr.push(pt.pos[0], pt.pos[1], pt.pos[2] + 2.4);
        tmpC.set(pt.color);
        colArr.push(tmpC.r, tmpC.g, tmpC.b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      const mat = new THREE.PointsMaterial({
        size: pointSize,
        sizeAttenuation: true,
        vertexColors: true,
      });
      const cloud = new THREE.Points(g, mat);
      cloud.userData = { group: groupKey };
      cloud.renderOrder = 20;
      return cloud;
    };

    lmGroup.add(buildLandmarkPointsCloud('faceDense', 9.0));
    lmGroup.add(buildLandmarkPointsCloud('pose1', 12.5));

    // 6. Loop 60 FPS
    let rafId = 0;
    const clock = new THREE.Clock();
    let lastPixelMode = liveStateRef.current.pixelArtMode;
    let lastPixelRes = liveStateRef.current.pixelResHeight;
    let lastClientW = width;
    let lastClientH = height;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const st = liveStateRef.current;

      // Tema claro/escuro
      const targetBg = st.darkBg ? 0x0b111d : 0xf4f1ea;
      if (
        scene.background instanceof THREE.Color &&
        scene.background.getHex() !== targetBg
      ) {
        scene.background.setHex(targetBg);
        floorMat.color.set(st.darkBg ? '#131d31' : '#e5dfd5');
      }

      // Modo 16-Bit Pixel Art (baixa resolução com image-rendering: pixelated)
      const cW = Math.max(320, container.clientWidth);
      const cH = Math.max(240, container.clientHeight);
      if (
        st.pixelArtMode !== lastPixelMode ||
        st.pixelResHeight !== lastPixelRes ||
        cW !== lastClientW ||
        cH !== lastClientH
      ) {
        lastPixelMode = st.pixelArtMode;
        lastPixelRes = st.pixelResHeight;
        lastClientW = cW;
        lastClientH = cH;
        if (st.pixelArtMode) {
          const targetH = Math.max(120, st.pixelResHeight || 240);
          const targetW = Math.round(targetH * (cW / cH));
          renderer.setPixelRatio(1);
          renderer.setSize(targetW, targetH, false);
          renderer.domElement.style.width = `${cW}px`;
          renderer.domElement.style.height = `${cH}px`;
          renderer.domElement.style.imageRendering = 'pixelated';
        } else {
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(cW, cH, true);
          renderer.domElement.style.imageRendering = 'auto';
        }
      }

      // Animação suave de foco de câmera
      if (camAnimRef.current.active) {
        camera.position.lerp(camAnimRef.current.targetPos, 0.14);
        controls.target.lerp(camAnimRef.current.targetLook, 0.14);
        if (
          camera.position.distanceTo(camAnimRef.current.targetPos) < 1.5 &&
          controls.target.distanceTo(camAnimRef.current.targetLook) < 1.5
        ) {
          camAnimRef.current.active = false;
        }
      }

      controls.autoRotate = st.autoRotate;
      controls.autoRotateSpeed = 1.8;
      controls.update();

      // Visibilidade e Deslocamento ("Guardar do Lado" como na Índigo) de Cabelo/Coroa, Roupa/Tênis e Wireframe 3D
      const lMeshes = layerMeshRefs.current;
      const targetHairX = st.parkHairAside ? -375.0 : 0.0;
      const targetClothX = st.parkClothesAside ? 375.0 : 0.0;

      if (lMeshes.hair) {
        lMeshes.hair.visible = st.showHair;
        lMeshes.hair.position.x = THREE.MathUtils.lerp(
          lMeshes.hair.position.x,
          targetHairX,
          0.18,
        );
      }
      if (lMeshes.topOutfit) {
        lMeshes.topOutfit.visible = st.showOutfit;
        lMeshes.topOutfit.position.x = THREE.MathUtils.lerp(
          lMeshes.topOutfit.position.x,
          targetClothX,
          0.18,
        );
      }
      if (lMeshes.skirtOutfit) {
        lMeshes.skirtOutfit.visible = st.showOutfit;
        lMeshes.skirtOutfit.position.x = THREE.MathUtils.lerp(
          lMeshes.skirtOutfit.position.x,
          targetClothX,
          0.18,
        );
      }
      if (lMeshes.boots) {
        lMeshes.boots.visible = st.showOutfit;
        lMeshes.boots.position.x = THREE.MathUtils.lerp(
          lMeshes.boots.position.x,
          targetClothX,
          0.18,
        );
      }

      if (wireframeGroupRef.current) {
        wireframeGroupRef.current.visible = st.showWireframe;
        for (const child of wireframeGroupRef.current.children) {
          if (child.name === 'hair') {
            child.visible = st.showHair;
            child.position.x = lMeshes.hair ? lMeshes.hair.position.x : targetHairX;
          }
          if (
            child.name === 'topOutfit' ||
            child.name === 'skirtOutfit' ||
            child.name === 'boots'
          ) {
            child.visible = st.showOutfit;
            child.position.x = lMeshes.topOutfit
              ? lMeshes.topOutfit.position.x
              : targetClothX;
          }
        }
      }

      // Visibilidade dos 400 Landmarks 3D e do Wireframe Delaunay Facial 3D
      if (landmarks3DGroupRef.current) {
        landmarks3DGroupRef.current.visible = st.landmarkFilter !== 'off';
        for (const child of landmarks3DGroupRef.current.children) {
          const g = child.userData.group;
          child.visible =
            st.landmarkFilter === 'all' || st.landmarkFilter === g;
        }
      }
      if (faceDelaunay3DRef.current) {
        faceDelaunay3DRef.current.visible =
          st.show3DWireframeFace && st.landmarkFilter !== 'off';
      }

      // Papel Vegetal 3D (atrás / frente / desligado + textura HSV ativa)
      if (tracingPlaneRef.current && tracingMatRef.current) {
        const showPlane = st.tracingMode !== 'off';
        tracingPlaneRef.current.visible = showPlane;
        if (showPlane) {
          const activeTex = loadedTexturesRef.current[st.hsvTexMode];
          if (activeTex && tracingMatRef.current.map !== activeTex) {
            tracingMatRef.current.map = activeTex;
            tracingMatRef.current.needsUpdate = true;
          }
          tracingMatRef.current.opacity = st.tracingOpacity;
          tracingPlaneRef.current.position.z =
            st.tracingMode === 'overlay' ? 98.0 : -96.0;
          tracingMatRef.current.depthTest = st.tracingMode !== 'overlay';
        }
      }

      // Atualização dos Uniforms de Iluminação e Estilo
      const rad = (st.lighting.lightAngleDeg * Math.PI) / 180;
      const elev = (26.0 * Math.PI) / 180;
      sharedUniforms.uKeyLightDir.value
        .set(
          Math.sin(rad) * Math.cos(elev),
          Math.sin(elev),
          Math.cos(rad) * Math.cos(elev),
        )
        .normalize();
      sharedUniforms.uShadowStrength.value = st.lighting.shadowStrength;
      sharedUniforms.uStyleMode.value =
        st.styleMode === 'argila'
          ? 1
          : st.styleMode === 'zonas'
            ? 2
            : st.styleMode === 'normal'
              ? 3
              : 0;
      const targetColorFill = st.paintFillMode === 'originalSpray' ? 1.0 : 0.0;
      sharedUniforms.uColorFillMix.value = THREE.MathUtils.lerp(
        sharedUniforms.uColorFillMix.value,
        targetColorFill,
        0.14,
      );
      sharedUniforms.uPixelMode.value = st.pixelArtMode ? 1.0 : 0.0;

      // Atualização dos Uniforms do Rig Corporal + Dedos + Expressões Faciais 3D
      const r = st.rig;
      const t = r.paused ? r.poseScrub * Math.PI * 2 : elapsed;
      sharedUniforms.uTime.value = t;
      sharedUniforms.uBreath.value = r.paused ? 0 : 0.75;
      sharedUniforms.uHeadYaw.value = r.headYaw * 0.55;
      sharedUniforms.uHeadPitch.value = r.headPitch * 0.45;
      sharedUniforms.uHeadRoll.value = 0;
      sharedUniforms.uEyeYaw.value = r.eyeGazeX;
      sharedUniforms.uEyePitch.value = 0;
      sharedUniforms.uFingerCurl.value = r.fingerCurl;
      sharedUniforms.uFingerSplay.value = 0;
      sharedUniforms.uThumbReach.value = r.fingerCurl * 0.5;
      sharedUniforms.uMouthOpen.value = r.mouthOpen;
      sharedUniforms.uSmile.value = r.smile;

      // Piscada automática sutil a cada ~4.2s somada ao slider uBlink
      const autoBlinkCycle =
        !r.paused && r.blink < 0.05
          ? Math.max(0, Math.sin(elapsed * 0.75) > 0.988 ? 0.92 : 0)
          : 0;
      sharedUniforms.uBlink.value = Math.min(1, r.blink + autoBlinkCycle);

      // Cálculo de Pose e Ciclo Locomotor (idle, walk, jump, sit, clapFront, armsUp)
      let armPoseVal = r.armPose;
      let armClapVal = 0;
      let lHip = 0;
      let rHip = 0;
      let lKnee = 0;
      let rKnee = 0;
      let bobY = 0;
      const leanPitch = 0;

      if (r.action === 'walk') {
        const w = t * 4.2;
        lHip = Math.sin(w) * 0.36;
        rHip = -Math.sin(w) * 0.36;
        lKnee = Math.max(0, -Math.cos(w) * 0.48);
        rKnee = Math.max(0, Math.cos(w) * 0.48);
        bobY = Math.abs(Math.cos(w)) * 12.0;
        armPoseVal = Math.max(armPoseVal, 0.72);
      } else if (r.action === 'jump') {
        const j = (Math.sin(t * 3.4) + 1) * 0.5;
        bobY = j * 75.0;
        lHip = -j * 0.25;
        rHip = -j * 0.25;
        lKnee = (1 - j) * 0.35;
        rKnee = (1 - j) * 0.35;
      } else if (r.action === 'sit') {
        lHip = -1.12;
        rHip = -1.12;
        lKnee = 1.18;
        rKnee = 1.18;
        bobY = -175.0;
      } else if (r.action === 'clapFront') {
        armPoseVal = 0.45;
        armClapVal = 0.65 + Math.sin(t * 6.0) * 0.28;
      } else if (r.action === 'armsUp') {
        armPoseVal = 0.0; // Pose original em V aberta para cima!
      }

      sharedUniforms.uArmPose.value = armPoseVal;
      sharedUniforms.uArmClap.value = armClapVal;
      sharedUniforms.uLeftHipPitch.value = lHip;
      sharedUniforms.uRightHipPitch.value = rHip;
      sharedUniforms.uLeftKneePitch.value = lKnee;
      sharedUniforms.uRightKneePitch.value = rKnee;
      sharedUniforms.uBodyBobY.value = bobY;
      sharedUniforms.uBodyLeanPitch.value = leanPitch;

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container || !renderer || !camera) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (!liveStateRef.current.pixelArtMode) {
        renderer.setSize(w, h);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(rafId);
      controls.dispose();
      floorGeom.dispose();
      floorMat.dispose();
      shaderMat.dispose();
      wireMat.dispose();
      for (const lid of layerOrder) {
        buildResult.layerMeshes[lid].dispose();
      }
      planeGeom.dispose();
      planeMat.dispose();
      faceDelaunayGeom.dispose();
      faceDelaunayMat.dispose();
      for (const child of lmGroup.children) {
        const pts = child as THREE.Points;
        pts.geometry?.dispose();
        if (Array.isArray(pts.material)) pts.material.forEach((m) => m.dispose());
        else pts.material?.dispose();
      }
      for (const tex of Object.values(loadedTexturesRef.current)) {
        tex?.dispose();
      }
      loadedTexturesRef.current = {};
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      characterGroupRef.current = null;
      wireframeGroupRef.current = null;
      layerMeshRefs.current = {};
      landmarks3DGroupRef.current = null;
      faceDelaunay3DRef.current = null;
      tracingPlaneRef.current = null;
      tracingMatRef.current = null;
    };
  }, [stageMode, buildResult, landmarkData, sharedUniforms]);

  useEffect(() => {
    if (!tracingPlaneRef.current) return;
    const oldGeo = tracingPlaneRef.current.geometry;
    const newGeo = buildRuiva3DTracingQuad(tracingPanel);
    tracingPlaneRef.current.geometry = newGeo;
    oldGeo?.dispose();
  }, [tracingPanel]);

  // ==========================================================================
  // MODO SECUNDÁRIO: PRANCHETA 2D HSV + PAPEL VEGETAL + LUPA 4.2x
  // ==========================================================================
  const board2DCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom2D, setZoom2D] = useState<number>(1);
  const [pan2D, setPan2D] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [loupeActive, setLoupeActive] = useState<boolean>(true);
  const [hoverImgPt, setHoverImgPt] = useState<{
    pxX: number;
    pxY: number;
    screenX: number;
    screenY: number;
  } | null>(null);
  const drag2DRef = useRef<{
    dragging: boolean;
    sx: number;
    sy: number;
    ox: number;
    oy: number;
  }>({ dragging: false, sx: 0, sy: 0, ox: 0, oy: 0 });
  const images2DRef = useRef<
    Partial<Record<Eliana3DTesteHsvTexMode, HTMLImageElement>>
  >({});
  const [img2DReadyTick, setImg2DReadyTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const map: Record<Eliana3DTesteHsvTexMode, string> = {
      parkedSheet: ELIANA_3D_TESTE_PARKED_SHEET_URL,
      skinOnly: ELIANA_3D_TESTE_SKIN_CUTOUT_URL,
      hairCrownOnly: ELIANA_3D_TESTE_HAIR_CROWN_CUTOUT_URL,
      outfitOnly: ELIANA_3D_TESTE_OUTFIT_CUTOUT_URL,
      noBg: ELIANA_3D_TESTE_NO_BG_URL,
      hsvPencil: ELIANA_3D_TESTE_HSV_PENCIL_URL,
      hsvZones: ELIANA_3D_TESTE_HSV_ZONES_URL,
      original: ELIANA_3D_TESTE_IMAGE_URL,
    };
    (Object.keys(map) as Eliana3DTesteHsvTexMode[]).forEach((k) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        if (cancelled) return;
        images2DRef.current[k] = im;
        setImg2DReadyTick((v) => v + 1);
      };
      im.src = map[k];
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const render2DBoard = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      viewW: number,
      viewH: number,
      customTransform?: { scale: number; ox: number; oy: number },
    ) => {
      ctx.clearRect(0, 0, viewW, viewH);
      ctx.fillStyle = darkBg ? '#0b111d' : '#f4f1ea';
      ctx.fillRect(0, 0, viewW, viewH);

      const pad = 20;
      const baseScale = Math.min(
        (viewW - pad * 2) / ELIANA_3D_TESTE_IMG_W,
        (viewH - pad * 2) / ELIANA_3D_TESTE_IMG_H,
      );
      const scale = customTransform ? customTransform.scale : baseScale * zoom2D;
      const drawW = ELIANA_3D_TESTE_IMG_W * scale;
      const drawH = ELIANA_3D_TESTE_IMG_H * scale;
      const ox = customTransform
        ? customTransform.ox
        : (viewW - drawW) * 0.5 + pan2D.x;
      const oy = customTransform
        ? customTransform.oy
        : (viewH - drawH) * 0.5 + pan2D.y;

      const toX = (px: number) => ox + px * scale;
      const toY = (py: number) => oy + py * scale;

      const activeImg =
        images2DRef.current[hsvTexMode] || images2DRef.current.noBg;
      if (activeImg && tracingMode !== 'off') {
        ctx.save();
        ctx.globalAlpha = tracingOpacity;
        ctx.drawImage(activeImg, ox, oy, drawW, drawH);
        ctx.restore();
      }

      if (showPencilOverlay2D) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const dogLoops: Array<{ pts: ReadonlyArray<readonly [number, number]>; color: string }> = [
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.body, color: 'rgba(16, 185, 129, 0.92)' },
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.tubeTop, color: 'rgba(56, 189, 248, 0.92)' },
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.shorts, color: 'rgba(168, 85, 247, 0.92)' },
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.leftSneaker, color: 'rgba(244, 63, 94, 0.92)' },
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.rightSneaker, color: 'rgba(244, 63, 94, 0.92)' },
          { pts: ELIANA_3D_TESTE_DOG_CONTOURS_PX.hairCascade, color: 'rgba(245, 158, 11, 0.92)' },
        ];
        for (const loop of dogLoops) {
          if (loop.pts.length < 3) continue;
          ctx.beginPath();
          ctx.moveTo(toX(loop.pts[0][0]), toY(loop.pts[0][1]));
          for (let i = 1; i < loop.pts.length; i++) {
            ctx.lineTo(toX(loop.pts[i][0]), toY(loop.pts[i][1]));
          }
          ctx.closePath();
          ctx.strokeStyle = loop.color;
          ctx.lineWidth = Math.max(1.2, 1.8 * scale);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (show3DWireframeFace && landmarkFilter !== 'off') {
        const facePts = landmarkData.points.filter(
          (p) => p.group === 'faceDense',
        );
        ctx.save();
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.68)';
        ctx.lineWidth = Math.max(0.85, 0.95 * Math.sqrt(scale));
        ctx.beginPath();
        for (const [i0, i1, i2] of ELIANA_3D_TESTE_FACE_WIREFRAME_TRIANGLES) {
          const p0 = facePts[i0];
          const p1 = facePts[i1];
          const p2 = facePts[i2];
          if (!p0 || !p1 || !p2) continue;
          const x0 = toX(p0.pxX);
          const y0 = toY(p0.pxY);
          const x1 = toX(p1.pxX);
          const y1 = toY(p1.pxY);
          const x2 = toX(p2.pxX);
          const y2 = toY(p2.pxY);
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x0, y0);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (landmarkFilter !== 'off') {
        const pts = landmarkData.points.filter((p) =>
          landmarkFilter === 'all' ? true : p.group === landmarkFilter,
        );
        ctx.save();
        const rPt = Math.max(1.8, Math.min(3.8, 2.3 * Math.sqrt(scale)));
        for (const pt of pts) {
          const sx = toX(pt.pxX);
          const sy = toY(pt.pxY);
          ctx.beginPath();
          ctx.arc(sx, sy, rPt, 0, Math.PI * 2);
          ctx.fillStyle = pt.color;
          ctx.fill();
        }
        ctx.restore();
      }

      return { scale, ox, oy };
    },
    [
      darkBg,
      zoom2D,
      pan2D,
      hsvTexMode,
      tracingMode,
      tracingOpacity,
      showPencilOverlay2D,
      show3DWireframeFace,
      landmarkFilter,
      landmarkData,
    ],
  );

  useEffect(() => {
    if (stageMode !== '2dHsvBoard') return;
    const canvas = board2DCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    render2DBoard(ctx, w, h);
    ctx.restore();
  }, [stageMode, render2DBoard, img2DReadyTick]);

  useEffect(() => {
    if (stageMode !== '2dHsvBoard' || !loupeActive || !hoverImgPt) return;
    const lc = loupeCanvasRef.current;
    if (!lc) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 216;
    lc.width = size * dpr;
    lc.height = size * dpr;
    const ctx = lc.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    const loupeScale = 3.2;
    const ox = size * 0.5 - hoverImgPt.pxX * loupeScale;
    const oy = size * 0.5 - hoverImgPt.pxY * loupeScale;
    render2DBoard(ctx, size, size, { scale: loupeScale, ox, oy });
    ctx.restore();
  }, [stageMode, loupeActive, hoverImgPt, render2DBoard]);

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* 1. PALCO 3D 360° THREE.JS WEBGL (MODO PRINCIPAL) */}
      {stageMode === '3d360' && (
        <div ref={mount3DRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      )}

      {/* 2. PRANCHETA 2D HSV + PAPEL VEGETAL + LUPA 4.2x (MODO INSPEÇÃO 2D) */}
      {stageMode === '2dHsvBoard' && (
        <div
          className="w-full h-full relative cursor-grab active:cursor-grabbing"
          onMouseDown={(e) => {
            drag2DRef.current = {
              dragging: true,
              sx: e.clientX,
              sy: e.clientY,
              ox: pan2D.x,
              oy: pan2D.y,
            };
          }}
          onMouseMove={(e) => {
            const canvas = board2DCanvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              const pad = 20;
              const baseScale = Math.min(
                (rect.width - pad * 2) / ELIANA_3D_TESTE_IMG_W,
                (rect.height - pad * 2) / ELIANA_3D_TESTE_IMG_H,
              );
              const scale = baseScale * zoom2D;
              const drawW = ELIANA_3D_TESTE_IMG_W * scale;
              const drawH = ELIANA_3D_TESTE_IMG_H * scale;
              const ox = (rect.width - drawW) * 0.5 + pan2D.x;
              const oy = (rect.height - drawH) * 0.5 + pan2D.y;
              const sx = e.clientX - rect.left;
              const sy = e.clientY - rect.top;
              const pxX = (sx - ox) / scale;
              const pxY = (sy - oy) / scale;
              if (
                pxX >= 0 &&
                pxX <= ELIANA_3D_TESTE_IMG_W &&
                pxY >= 0 &&
                pxY <= ELIANA_3D_TESTE_IMG_H
              ) {
                setHoverImgPt({ pxX, pxY, screenX: sx, screenY: sy });
              } else {
                setHoverImgPt(null);
              }
            }
            if (!drag2DRef.current.dragging) return;
            setPan2D({
              x: drag2DRef.current.ox + (e.clientX - drag2DRef.current.sx),
              y: drag2DRef.current.oy + (e.clientY - drag2DRef.current.sy),
            });
          }}
          onMouseUp={() => {
            drag2DRef.current.dragging = false;
          }}
          onMouseLeave={() => {
            drag2DRef.current.dragging = false;
            setHoverImgPt(null);
          }}
          onWheel={(e) => {
            const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
            setZoom2D((z) => Math.max(0.6, Math.min(8, z * factor)));
          }}
        >
          <canvas ref={board2DCanvasRef} className="block w-full h-full" />

          {loupeActive && hoverImgPt && (
            <div
              className="pointer-events-none absolute z-30 rounded-full border-2 border-sky-400 shadow-2xl overflow-hidden bg-slate-950"
              style={{
                width: 216,
                height: 216,
                left: Math.min(
                  window.innerWidth - 240,
                  Math.max(16, hoverImgPt.screenX + 26),
                ),
                top: Math.min(
                  window.innerHeight - 240,
                  Math.max(68, hoverImgPt.screenY - 108),
                ),
              }}
            >
              <canvas
                ref={loupeCanvasRef}
                className="w-[216px] h-[216px] block"
              />
              <div className="absolute bottom-1.5 inset-x-0 text-center">
                <span className="px-2 py-0.5 rounded bg-slate-900/90 text-[10px] font-mono text-sky-300 border border-sky-500/30">
                  px ({Math.round(hoverImgPt.pxX)}, {Math.round(hoverImgPt.pxY)}) · Lupa 4.2×
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. BARRA FLUTUANTE DEDICADA: PALCO 3D 360° <-> PRANCHETA 2D HSV + CAMADAS HSV */}
      <div
        className={`fixed top-16 left-3 z-20 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl border shadow-md text-[11px] ${
          darkBg
            ? 'bg-slate-900/95 border-slate-700/80 text-slate-100'
            : 'bg-white/95 border-slate-300/90 text-slate-800'
        }`}
      >
        {/* Switcher 3D 360° WebGL vs Prancheta 2D HSV */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
          <button
            type="button"
            onClick={() => setStageMode('3d360')}
            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition ${
              stageMode === '3d360'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'hover:bg-slate-500/10 opacity-80'
            }`}
            title="Modelo 3D Procedural 360° Estanque no Three.js WebGL construído diretamente da captura HSV/DoG com Rig de 10 Dedos e Boca Sorridente 3D"
          >
            <Box className="w-3.5 h-3.5" />
            <span>Modelo 3D 360° WebGL</span>
          </button>
          <button
            type="button"
            onClick={() => setStageMode('2dHsvBoard')}
            className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition ${
              stageMode === '2dHsvBoard'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'hover:bg-slate-500/10 opacity-80'
            }`}
            title="Prancheta 2D com Fundo Removido HSV, Negativo Lápis Sobel/DoG, Zonas HSV e Lupa 4.2x"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Prancheta 2D HSV + Lupa</span>
          </button>
        </div>

        <div className="h-4 w-px bg-slate-500/25" />

        {/* Fluxo real de pintura: Base P&B Estanque -> Preenchimento Spray Cor Original */}
        {stageMode === '3d360' && (
          <>
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
              {(
                [
                  { id: 'bwSculpt', label: '1. Base P&B (Estanque)' },
                  { id: 'originalSpray', label: '2. Spray Cor Original' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setPaintFillMode(mode.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                    paintFillMode === mode.id
                      ? mode.id === 'bwSculpt'
                        ? 'bg-slate-800 text-white shadow-2xs'
                        : 'bg-amber-600 text-white shadow-2xs'
                      : 'hover:bg-slate-500/15 opacity-85'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <div className="h-4 w-px bg-slate-500/25" />
          </>
        )}

        {/* Botões "Guardar Cabelo/Coroa do Lado" e "Guardar Roupa do Lado" (Regra Índigo) */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-500/10">
          <button
            type="button"
            onClick={() => setParkHairAside((v) => !v)}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
              parkHairAside
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'hover:bg-slate-500/15 opacity-85'
            }`}
            title="Recortar e Guardar Cabelo Ruivo do Lado (X = -375) para modelar e inspecionar a calota craniana oval 360° sem erro"
          >
            {parkHairAside ? 'Cabelo Guardado (-375)' : 'Vestir Cabelo (0)'}
          </button>
          <button
            type="button"
            onClick={() => setParkClothesAside((v) => !v)}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
              parkClothesAside
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'hover:bg-slate-500/15 opacity-85'
            }`}
            title="Recortar e Guardar Top + Shorts + Tênis do Lado (X = +375) para inspecionar o corpo base limpo"
          >
            {parkClothesAside ? 'Roupa Guardada (+375)' : 'Vestir Roupa (0)'}
          </button>
        </div>

        <div className="h-4 w-px bg-slate-500/25" />

        {/* Seletor da Textura HSV (usada tanto no Papel Vegetal 3D quanto na Prancheta 2D) */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-500/10">
          {(
            [
              { id: 'parkedSheet', label: 'Guardados do Lado (HSV)' },
              { id: 'skinOnly', label: 'Só Cabeça/Corpo' },
              { id: 'hairCrownOnly', label: 'Só Cabelo Ruivo' },
              { id: 'outfitOnly', label: 'Só Roupa+Tênis' },
              { id: 'noBg', label: 'Completa Sem Fundo' },
              { id: 'hsvPencil', label: 'Negativo Lápis (DoG)' },
              { id: 'hsvZones', label: 'Zonas HSV/RGB' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setHsvTexMode(item.id)}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                hsvTexMode === item.id
                  ? 'bg-sky-600 text-white shadow-2xs'
                  : 'hover:bg-slate-500/15 opacity-80'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-slate-500/25" />

        {/* Toggle do Wireframe Delaunay 3D do Rosto (150 pts -> 276 tris) */}
        <button
          type="button"
          onClick={() => setShow3DWireframeFace((v) => !v)}
          className={`px-2 py-1 rounded-lg text-[10px] font-semibold border flex items-center gap-1 transition ${
            show3DWireframeFace
              ? 'bg-sky-500/20 border-sky-500/50 text-sky-400'
              : 'border-transparent hover:bg-slate-500/10 opacity-75'
          }`}
          title="Ligar/Desligar a malha wireframe Delaunay gerada pelos 150 pontos do Landmarker no rosto 3D"
        >
          <Sparkles className="w-3 h-3" />
          <span>Wireframe Rosto 150-pt (276 tris)</span>
        </button>

        {stageMode === '2dHsvBoard' && (
          <>
            <button
              type="button"
              onClick={() => setShowPencilOverlay2D((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[10px] font-semibold border flex items-center gap-1 transition ${
                showPencilOverlay2D
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-400'
                  : 'border-transparent hover:bg-slate-500/10 opacity-75'
              }`}
            >
              <Wand2 className="w-3 h-3" />
              <span>Contorno Extraído do DoG</span>
            </button>
            <button
              type="button"
              onClick={() => setLoupeActive((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[10px] font-semibold border flex items-center gap-1 transition ${
                loupeActive
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                  : 'border-transparent hover:bg-slate-500/10 opacity-75'
              }`}
            >
              <Search className="w-3 h-3" />
              <span>Lupa 4.2×</span>
            </button>
          </>
        )}
      </div>

      {/* 4. CARD FLUTUANTE DE REFERÊNCIA LADO A LADO — RUIVA 3D TESTE */}
      {showRefCard && (
        <div
          className={`fixed bottom-16 left-3 z-20 w-80 rounded-xl border shadow-xl overflow-hidden ${
            darkBg
              ? 'bg-slate-900/95 border-slate-700 text-slate-100'
              : 'bg-white/95 border-slate-300 text-slate-800'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-500/20 text-[11px] font-semibold">
            <span className="flex items-center gap-1.5">
              <FileImage className="w-3.5 h-3.5 text-amber-500" />
              <span>Ruiva 3D · Imagem de Teste 3D (1920×1280)</span>
            </span>
            <button
              type="button"
              onClick={onCloseRefCard}
              className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-2 flex flex-col gap-2">
            <div className="relative rounded-lg overflow-hidden bg-slate-900/10 border border-slate-500/20">
              <img
                src={ELIANA_3D_TESTE_IMAGE_URL}
                alt="Referência Ruiva 3D (3 Poses)"
                className="w-full h-56 object-contain bg-white"
              />
              <div className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-amber-500/90 text-white text-[10px] font-bold shadow-xs">
                Pose 3 = Referência Oficial
              </div>
            </div>
            <div className="text-[10px] space-y-0.5 opacity-80">
              <div className="font-semibold text-amber-400">
                • Pose 3 (Direita): Referência visual oficial (cabelo ruivo longo, olhos e traços).
              </div>
              <div>
                • Poses 1 e 2 (Esquerda/Centro): Frente V e Perfil 90° anatômicos carecas.
              </div>
              <div>
                • Roupa: Top sem alça e shorts recortados só para pintura sem prioridade.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
