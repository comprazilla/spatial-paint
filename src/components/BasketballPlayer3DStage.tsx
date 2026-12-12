import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '../engine/webglDetect';
import { X } from 'lucide-react';
import basketballRefSheetUrl from '../assets/images/basketball_player_ref_sheet_1796772181539.jpg';
import basketballComparisonUrl from '../assets/images/basketball_v1_v2_v3_comparison.png';
import {
  buildBasketballV3Painted3D,
  clearBasketballV3Cache,
  type BasketballV3PaintedMesh,
} from '../engine/basketballV3PaintedCurved3D';
import type {
  ArticulatedV3Vertex3D,
  CurvedFlowV3Triangle3D,
} from '../engine/basketballV3True3DHeadBuilder';
import type {
  UnifiedActionId,
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

const FOCUS_BOXES: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; dist: number }
> = {
  full: { tx: 0, ty: 650, tz: 0, dist: 2740 },
  face: { tx: 0, ty: 1126, tz: 18, dist: 380 },
  hands: { tx: 298, ty: 650, tz: 10, dist: 360 },
  feet: { tx: 0, ty: 155, tz: 20, dist: 680 },
};

const ANGLE_PRESETS: Record<
  UnifiedCameraAngle,
  { yaw: number; pitch: number }
> = {
  front: { yaw: 0, pitch: 0.02 },
  threeQuarter: { yaw: 0.56, pitch: 0.04 },
  profile: { yaw: Math.PI * 0.5, pitch: 0.02 },
  back: { yaw: Math.PI, pitch: 0.03 },
};

function actionToUniformId(action: UnifiedActionId): number {
  switch (action) {
    case 'walk':
      return 1.0;
    case 'jump':
      return 2.0;
    case 'sit':
      return 3.0;
    case 'clapFront':
      return 4.0;
    case 'armsUp':
      return 5.0;
    default:
      return 0.0;
  }
}

export interface BasketballPlayer3DStageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  autoRotate: boolean;
  showRef: boolean;
  refCropFront: boolean;
  onToggleRefCrop: () => void;
  onCloseRef: () => void;
  tracingMode: 'behind' | 'overlay' | 'off';
  tracingOpacity: number;
  tracingPanel: 'front' | 'diag45';
  showComparisonModal: boolean;
  onCloseComparisonModal: () => void;
  onTriangleCountChange?: (count: number) => void;
  stageRef?: React.Ref<UnifiedStageHandle>;
}

function buildTracingPlaneGeometry(panel: 'front' | 'diag45'): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const yMin = -66.15;
  const yMax = 1323.0;

  let xMin = -579.88;
  let xMax = 579.88;
  let uMin = 0.0;
  let uMax = 695.0 / 1376.0;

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

/**
 * GLSL GPU Skinning Chunk — roda 100% na placa de vídeo em paralelo nos ~450k vértices
 * (0.00ms de CPU por frame, 0 MB de upload por frame -> 60 FPS mesmo andando/pulando/girando!).
 */
const GPU_V3_SKINNING_DECLS = /* glsl */ `
  attribute vec4 aMeta;        // x: zoneId, y: visKind (0=skin,1=hair,2=outfit), z: recessZ, w: mouthCavityDepth
  attribute vec4 aRigA;        // x: headRotW, y: armSide*armW, z: legSide*legW, w: shinW
  attribute vec4 aRigB;        // x: jawW, y: upperLipW, z: lowerLipW, w: eyelidW
  attribute vec4 aRigC;        // x: mouthCornerSide, y: lowerLidW, z: eyeGazeW, w: clothDrapeW
  attribute vec4 aFingerPivot; // xyz: knucklePivot, w: phalanxW * fScale
  attribute vec3 aFingerAxis;  // normalized curlAxis

  uniform float uAction;       // 0=idle, 1=walk, 2=jump, 3=sit, 4=clapFront, 5=armsUp
  uniform float uActionTime;
  uniform float uArmPose;
  uniform float uFingerCurl;
  uniform float uSmile;
  uniform float uMouthOpen;
  uniform float uBlink;
  uniform float uEyeGazeX;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uShowHair;
  uniform float uShowOutfit;

  vec2 rot2(vec2 v, float ang) {
    float c = cos(ang);
    float s = sin(ang);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  void evalGpuV3Skin(
    vec3 restPos,
    vec3 restNorm,
    out vec3 outPos,
    out vec3 outNorm,
    out bool hidden
  ) {
    hidden = false;
    if (aMeta.y > 0.5 && aMeta.y < 1.5 && uShowHair < 0.5) {
      hidden = true;
      outPos = restPos;
      outNorm = restNorm;
      return;
    }
    if (aMeta.y > 1.5 && uShowOutfit < 0.5) {
      hidden = true;
      outPos = restPos;
      outNorm = restNorm;
      return;
    }

    vec3 p = restPos;
    vec3 n = restNorm;
    float t = uActionTime;

    // 1. Boca 3D, Sorriso e Micro-Expressão nos Olhos
    float smileAmt = clamp(uSmile, -0.5, 1.0);
    float posSmile = max(0.0, smileAmt);
    if (uMouthOpen > 0.001 || abs(smileAmt) > 0.001) {
      p.y += uMouthOpen * 1.4 * aRigB.y;
      p.z += uMouthOpen * 0.5 * aRigB.y;
      p.y -= uMouthOpen * (6.5 * aRigB.x + 1.5 * aRigB.z);
      p.z -= uMouthOpen * 1.6 * aRigB.x;
      if (abs(aRigC.x) > 0.5) {
        p.x += aRigC.x * smileAmt * 2.5;
        p.y += smileAmt * 1.9;
      }
      if (aMeta.w > 0.001) {
        p.z -= (1.0 - uMouthOpen) * 1.4;
      }
      p.y += posSmile * 2.1 * aRigC.y;
      p.z += posSmile * 0.45 * aRigC.y;
    }

    // 2. Piscar 3D
    if (uBlink > 0.001 && aRigB.w > 0.001) {
      p.y -= uBlink * 8.2 * aRigB.w;
      p.z += sin(uBlink * 3.14159265) * 0.7 * aRigB.w;
    }

    // 3. Olhar Follow-Me
    if (aRigC.z > 0.001 && abs(uEyeGazeX) > 0.001) {
      float lx = clamp(uEyeGazeX, -1.0, 1.0);
      p.x += lx * 2.8 * aRigC.z;
      p.z -= lx * lx * 0.65 * aRigC.z;
    }

    // 4. Pescoço / Cabeça (Yaw & Pitch)
    float headW = aRigA.x;
    if (headW > 0.001 && (abs(uHeadYaw) > 0.001 || abs(uHeadPitch) > 0.001)) {
      float pitch = uHeadPitch * headW;
      float yaw = uHeadYaw * headW;
      vec2 yz = vec2(p.y - 1036.0, p.z + 2.0);
      if (abs(pitch) > 0.001) {
        yz = rot2(yz, pitch);
        n.yz = rot2(n.yz, pitch);
      }
      float dx = p.x;
      float dz = yz.y;
      if (abs(yaw) > 0.001) {
        float cy = cos(yaw);
        float sy = sin(yaw);
        float nx = dx * cy + dz * sy;
        float nz = -dx * sy + dz * cy;
        dx = nx;
        dz = nz;
        float nnx = n.x * cy + n.z * sy;
        float nnz = -n.x * sy + n.z * cy;
        n.x = nnx;
        n.z = nnz;
      }
      p = vec3(dx, 1036.0 + yz.x, -2.0 + dz);
    }

    // 5. Dobrar 5 Dedos Separados (Rodrigues na GPU)
    if (abs(uFingerCurl) > 0.001 && aFingerPivot.w > 0.001) {
      float ang = uFingerCurl * 1.15 * aFingerPivot.w;
      if (abs(ang) > 0.001) {
        vec3 r = p - aFingerPivot.xyz;
        vec3 u = aFingerAxis;
        float cA = cos(ang);
        float sA = sin(ang);
        p = aFingerPivot.xyz + r * cA + cross(u, r) * sA + u * dot(u, r) * (1.0 - cA);
        n = n * cA + cross(u, n) * sA + u * dot(u, n) * (1.0 - cA);
      }
    }

    // 6. Braços (Repouso, Posição Y, Mãos Unidas, Andar, Pular, Sentar)
    float armSigned = aRigA.y;
    float armW = abs(armSigned);
    if (armW > 0.001) {
      float armSide = armSigned >= 0.0 ? 1.0 : -1.0;
      float shX = armSide * 118.0;
      float abduc = uArmPose * 1.92 * armW * armSide;
      float pitchFwd = uArmPose * 0.16 * armW;
      float inward = 0.0;

      if (uAction > 4.5) {
        // armsUp
        float pulse = 0.92 + 0.08 * sin(t * 2.4);
        abduc = armSide * 1.92 * pulse * armW;
        pitchFwd = 0.18 * armW;
      } else if (uAction > 3.5) {
        // clapFront
        float bringT = smoothstep(950.0, 620.0, restPos.y);
        float blend = 0.85 + 0.15 * sin(t * 3.0);
        pitchFwd = 1.22 * blend * armW;
        abduc = -armSide * 0.42 * blend * armW;
        inward = -armSide * 165.0 * bringT * blend * armW;
      } else if (uAction > 2.5) {
        // sit
        pitchFwd = 0.34 * armW;
        abduc = -armSide * 0.14 * armW;
      } else if (uAction > 1.5) {
        // jump
        float lift = max(0.0, sin(t * 3.6));
        abduc = armSide * (0.25 + 1.35 * lift) * armW;
        pitchFwd = 0.25 * lift * armW;
      } else if (uAction > 0.5) {
        // walk
        float walkSwing = sin(t * 4.2) * 0.38;
        pitchFwd += (armSide > 0.0 ? -walkSwing : walkSwing) * armW;
      }

      if (abs(abduc) > 0.001) {
        vec2 xy = rot2(vec2(p.x - shX, p.y - 968.0), abduc);
        p.x = shX + xy.x;
        p.y = 968.0 + xy.y;
        n.xy = rot2(n.xy, abduc);
      }
      if (abs(pitchFwd) > 0.001) {
        vec2 yz = rot2(vec2(p.y - 968.0, p.z + 4.0), pitchFwd);
        p.y = 968.0 + yz.x;
        p.z = -4.0 + yz.y;
        n.yz = rot2(n.yz, pitchFwd);
      }
      if (abs(inward) > 0.001) {
        p.x += inward;
        p.z += abs(inward) * 0.28;
      }
    }

    // 7. Pernas, Quadris, Joelhos e Movimento Dinâmico de Tecido
    float legSigned = aRigA.z;
    float legW = abs(legSigned);
    float legSide = legSigned >= 0.0 ? 1.0 : -1.0;
    float shinW = aRigA.w;
    float drapeW = aRigC.w;
    float pelvisOffsetY = 0.0;

    if (uAction > 0.5 && uAction < 1.5) {
      // walk
      float phase = t * 4.2;
      pelvisOffsetY = abs(cos(phase)) * 12.0 - 6.0;
      if (legW > 0.001) {
        float legPhase = legSide > 0.0 ? phase : phase + 3.14159265;
        float hipAng = sin(legPhase) * 0.42 * legW;
        float kneeAng = -max(0.0, -cos(legPhase)) * 0.65 * shinW;
        if (abs(kneeAng) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 410.0, p.z - 4.0), kneeAng);
          p.y = 410.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeAng);
        }
        if (abs(hipAng) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 635.0, p.z + 2.0), hipAng);
          p.y = 635.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipAng);
        }
      }
      if (drapeW > 0.001) {
        p.z += sin(phase + p.x * 0.03) * 3.8 * drapeW;
        p.x += cos(phase) * 2.2 * drapeW;
      }
    } else if (uAction > 1.5 && uAction < 2.5) {
      // jump
      float s = sin(t * 3.6);
      float flight = max(0.0, s);
      float crouch = max(0.0, -s);
      pelvisOffsetY = flight * 115.0 - crouch * 42.0;
      if (legW > 0.001) {
        float kneeBend = (-crouch * 0.68 - flight * 0.28) * shinW;
        float hipBend = (crouch * 0.45 + flight * 0.18) * legW;
        if (abs(kneeBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 410.0, p.z - 4.0), kneeBend);
          p.y = 410.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeBend);
        }
        if (abs(hipBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 635.0, p.z + 2.0), hipBend);
          p.y = 635.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipBend);
        }
      }
      if (drapeW > 0.001) {
        p.y += flight * 11.5 * drapeW;
        p.z += (flight * 5.2 + sin(t * 9.0 + p.x * 0.05) * 2.4) * drapeW;
      }
    } else if (uAction > 2.5 && uAction < 3.5) {
      // sit
      pelvisOffsetY = -145.0;
      if (legW > 0.001) {
        float kneeBend = -1.35 * shinW;
        float hipBend = 1.38 * legW;
        if (abs(kneeBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 410.0, p.z - 4.0), kneeBend);
          p.y = 410.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeBend);
        }
        if (abs(hipBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 635.0, p.z + 2.0), hipBend);
          p.y = 635.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipBend);
        }
      }
      if (drapeW > 0.001 && restPos.y > 700.0) {
        p.z += (restPos.z > 0.0 ? 6.5 : -1.5) * drapeW;
        p.y += 5.5 * drapeW;
      }
    }

    p.y += pelvisOffsetY;

    // Recuo Z da pele estritamente encoberta pelo uniforme quando vestido
    if (uShowOutfit > 0.5 && aMeta.z < 0.999) {
      p.z *= aMeta.z;
    }

    outPos = p;
    outNorm = normalize(n);
  }
`;

const GPU_PAINTED_V3_VERTEX_SHADER = /* glsl */ `
  attribute vec3 color;
  ${GPU_V3_SKINNING_DECLS}

  varying vec3 vColor;
  varying float vZoneId;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 skinnedPos;
    vec3 skinnedNorm;
    bool hidden;
    evalGpuV3Skin(position, normal, skinnedPos, skinnedNorm, hidden);
    if (hidden) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vColor = vec3(0.0);
      vZoneId = 0.0;
      vWorldNormal = vec3(0.0, 1.0, 0.0);
      vWorldPos = vec3(0.0);
      return;
    }
    vColor = color;
    vZoneId = aMeta.x;
    vec4 worldPos = modelMatrix * vec4(skinnedPos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * skinnedNorm);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GPU_WIRE_V3_VERTEX_SHADER = /* glsl */ `
  ${GPU_V3_SKINNING_DECLS}

  void main() {
    vec3 skinnedPos;
    vec3 skinnedNorm;
    bool hidden;
    evalGpuV3Skin(position, normal, skinnedPos, skinnedNorm, hidden);
    if (hidden) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec4 worldPos = modelMatrix * vec4(skinnedPos + skinnedNorm * 0.28, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GPU_WIRE_V3_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWireColor;
  uniform float uWireOpacity;
  void main() {
    gl_FragColor = vec4(uWireColor, uWireOpacity);
  }
`;

const GPU_PAINTED_V3_FRAGMENT_SHADER = /* glsl */ `
  uniform float uPaintStrength;
  uniform float uDarkBg;
  uniform float uStyleMode; // 0 = Pintado 3D, 1 = Argila, 2 = Zonas, 3 = Normal
  uniform float uShadowStrength;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;

  varying vec3 vColor;
  varying float vZoneId;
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

  vec3 zonePalette(float z) {
    if (z < 0.5) return vec3(0.94, 0.58, 0.42);
    if (z < 1.5) return vec3(0.55, 0.36, 0.88);
    if (z < 2.5) return vec3(0.24, 0.68, 0.92);
    if (z < 3.5) return vec3(0.18, 0.80, 0.58);
    if (z < 4.5) return vec3(0.95, 0.75, 0.25);
    if (z < 5.5) return vec3(0.88, 0.44, 0.66);
    return vec3(0.38, 0.48, 0.64);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    if (!gl_FrontFacing) {
      N = -N;
    }

    float ndl = dot(N, normalize(uKeyDir));
    float wrapLight = clamp((ndl + 0.46) / 1.46, 0.0, 1.0);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float shadowAmt = clamp((1.0 - smoothstep(0.08, 0.92, wrapLight)) * uShadowStrength, 0.0, 1.0);

    if (uStyleMode > 2.5) {
      vec3 normCol = normalize(N) * 0.5 + 0.5;
      gl_FragColor = vec4(normCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 1.5) {
      vec3 zCol = zonePalette(vZoneId);
      float zShade = mix(1.08, 0.46, shadowAmt);
      float rimZ = pow(1.0 - ndv, 3.0) * 0.18;
      gl_FragColor = vec4(zCol * zShade + vec3(rimZ), 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 0.5) {
      vec3 clayBase = vec3(0.76, 0.71, 0.66);
      float clayShade = mix(1.12, 0.36, shadowAmt);
      float clayTerm = exp(-pow((ndl - 0.05) / 0.30, 2.0)) * uShadowStrength;
      vec3 clayCol = clayBase * clayShade + vec3(0.06, 0.025, 0.012) * clayTerm;
      float clayRim = pow(1.0 - ndv, 3.2) * 0.22;
      clayCol += vec3(0.95, 0.92, 0.88) * clayRim;
      gl_FragColor = vec4(clayCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    float isDarkInk = 1.0 - smoothstep(0.015, 0.085, luma);

    vec2 strokeCoord = vec2(vWorldPos.x * 0.055 + vWorldPos.z * 0.04, vWorldPos.y * 0.014);
    float bristle = brushNoise(strokeCoord * 2.2) * 0.65 + brushNoise(strokeCoord * 5.8 + 13.7) * 0.35;
    float gouacheGrain = (bristle - 0.5) * 0.042 * uPaintStrength * (1.0 - isDarkInk);

    float curveShade = mix(1.08, 0.68, shadowAmt);
    float terminator = exp(-pow((ndl - 0.06) / 0.32, 2.0)) * (1.0 - isDarkInk) * uShadowStrength;
    vec3 warmTint = vec3(1.08, 0.92, 0.86);

    float fresnel = pow(1.0 - ndv, 2.8);
    float rimMask = fresnel * clamp(dot(N, normalize(uRimDir)) * 0.5 + 0.55, 0.0, 1.0) * (1.0 - isDarkInk);
    vec3 rimCol = uDarkBg > 0.5 ? vec3(0.74, 0.88, 1.0) : vec3(1.0, 0.96, 0.92);

    float edgeInk = pow(1.0 - ndv, 4.4) * 0.14 * uPaintStrength;

    vec3 col = vColor;
    col *= mix(1.0, curveShade, uPaintStrength * (1.0 - isDarkInk * 0.88));
    col = mix(col, col * warmTint, clamp(terminator * 0.24, 0.0, 0.45) * uPaintStrength);
    col += vec3(gouacheGrain);
    col = mix(col, col + rimCol * 0.14, rimMask * uPaintStrength);
    col *= (1.0 - edgeInk);

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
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
  uniform float uShadowStrength;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * 2.0);
    float a = smoothstep(1.0, 0.15, d) * (uDarkBg > 0.5 ? 0.38 : 0.20) * clamp(uShadowStrength, 0.3, 1.6);
    gl_FragColor = vec4(0.08, 0.10, 0.16, a);
  }
`;

function classifyTriangleZoneId(tr: CurvedFlowV3Triangle3D): number {
  switch (tr.layer) {
    case 'headband':
    case 'hairAfro':
      return 1.0;
    case 'jersey':
      return 2.0;
    case 'shorts':
      return 3.0;
    case 'socks':
    case 'sneakers':
      return 6.0;
    default: {
      const my = (tr.a.rest[1] + tr.b.rest[1] + tr.c.rest[1]) / 3;
      const mx = Math.abs((tr.a.rest[0] + tr.b.rest[0] + tr.c.rest[0]) / 3);
      if (my >= 1005) return 0.0;
      if (mx >= 98 && my >= 580) return 4.0;
      return 5.0;
    }
  }
}

function writeVertexSkinAttrs(
  v: ArticulatedV3Vertex3D,
  nx: number,
  ny: number,
  nz: number,
  cr: number,
  cg: number,
  cb: number,
  zoneId: number,
  visKind: number,
  vIdx: number,
  posArr: Float32Array,
  normArr: Float32Array,
  colArr: Float32Array,
  metaArr: Float32Array,
  rigAArr: Float32Array,
  rigBArr: Float32Array,
  rigCArr: Float32Array,
  fingerPivotArr: Float32Array,
  fingerAxisArr: Float32Array
): void {
  const i3 = vIdx * 3;
  const i4 = vIdx * 4;
  const rx = v.rest[0];
  const ry = v.rest[1];
  const rz = v.rest[2];

  posArr[i3] = rx;
  posArr[i3 + 1] = ry;
  posArr[i3 + 2] = rz;

  normArr[i3] = nx;
  normArr[i3 + 1] = ny;
  normArr[i3 + 2] = nz;

  colArr[i3] = cr;
  colArr[i3 + 1] = cg;
  colArr[i3 + 2] = cb;

  let recessZ = 1.0;
  if (visKind === 0) {
    const arx = Math.abs(rx);
    if (ry >= 468 && ry <= 718 && arx < 118) {
      recessZ = 0.86;
    } else if (ry >= 736 && ry <= 948 && arx < 92) {
      recessZ = 0.90;
    }
  }

  metaArr[i4] = zoneId;
  metaArr[i4 + 1] = visKind;
  metaArr[i4 + 2] = recessZ;
  metaArr[i4 + 3] = v.mouthCavityDepth ?? 0;

  rigAArr[i4] = v.headRotWeight ?? 0;
  rigAArr[i4 + 1] = (v.armSide ?? 0) * (v.armWeight ?? 0);
  rigAArr[i4 + 2] = (v.legSide ?? 0) * (v.legWeight ?? 0);
  rigAArr[i4 + 3] = v.shinWeight ?? 0;

  rigBArr[i4] = v.jawWeight ?? 0;
  rigBArr[i4 + 1] = v.upperLipWeight ?? 0;
  rigBArr[i4 + 2] = v.lowerLipWeight ?? 0;
  rigBArr[i4 + 3] = v.eyelidWeight ?? 0;

  rigCArr[i4] = v.mouthCornerSide ?? 0;
  rigCArr[i4 + 1] = v.lowerLidWeight ?? 0;
  rigCArr[i4 + 2] = v.eyeGazeWeight ?? 0;
  rigCArr[i4 + 3] = v.clothDrapeWeight ?? 0;

  if (v.phalanxWeight && v.knucklePivot && v.curlAxis) {
    const fScale = v.fingerIdx === 0 ? 0.72 : 0.92 + (v.fingerIdx ?? 1) * 0.05;
    fingerPivotArr[i4] = v.knucklePivot[0];
    fingerPivotArr[i4 + 1] = v.knucklePivot[1];
    fingerPivotArr[i4 + 2] = v.knucklePivot[2];
    fingerPivotArr[i4 + 3] = v.phalanxWeight * fScale;

    const ax = v.curlAxis[0];
    const ay = v.curlAxis[1];
    const az = v.curlAxis[2];
    const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    fingerAxisArr[i3] = ax / al;
    fingerAxisArr[i3 + 1] = ay / al;
    fingerAxisArr[i3 + 2] = az / al;
  }
}

function buildStaticGpuV3Geometries(v3Mesh: BasketballV3PaintedMesh): {
  geo: THREE.BufferGeometry;
  wireGeo: THREE.BufferGeometry;
  counts: { skin: number; hair: number; outfit: number; total: number };
} {
  const tris = v3Mesh.triangles;
  const triCount = tris.length;
  const vCount = triCount * 3;

  const posArr = new Float32Array(vCount * 3);
  const normArr = new Float32Array(vCount * 3);
  const colArr = new Float32Array(vCount * 3);
  const metaArr = new Float32Array(vCount * 4);
  const rigAArr = new Float32Array(vCount * 4);
  const rigBArr = new Float32Array(vCount * 4);
  const rigCArr = new Float32Array(vCount * 4);
  const fingerPivotArr = new Float32Array(vCount * 4);
  const fingerAxisArr = new Float32Array(vCount * 3);

  let baseTriCount = 0;
  let skinCount = 0;
  let hairCount = 0;
  let outfitCount = 0;

  for (let i = 0; i < triCount; i++) {
    const tr = tris[i];
    if (tr.role === 'base') baseTriCount++;
    const isHair = tr.layer === 'hairAfro' || tr.layer === 'headband';
    const isOutfit =
      tr.layer === 'jersey' ||
      tr.layer === 'shorts' ||
      tr.layer === 'wristband' ||
      tr.layer === 'socks' ||
      tr.layer === 'sneakers';
    const visKind = isHair ? 1 : isOutfit ? 2 : 0;
    if (visKind === 1) hairCount++;
    else if (visKind === 2) outfitCount++;
    else skinCount++;

    const ax = tr.a.rest[0], ay = tr.a.rest[1], az = tr.a.rest[2];
    const bx = tr.b.rest[0], by = tr.b.rest[1], bz = tr.b.rest[2];
    const cx = tr.c.rest[0], cy = tr.c.rest[1], cz = tr.c.rest[2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const [cr, cg, cb] = tr.colorLin;
    const zoneId = classifyTriangleZoneId(tr);
    const baseV = i * 3;
    writeVertexSkinAttrs(
      tr.a, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, fingerPivotArr, fingerAxisArr
    );
    writeVertexSkinAttrs(
      tr.b, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV + 1,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, fingerPivotArr, fingerAxisArr
    );
    writeVertexSkinAttrs(
      tr.c, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV + 2,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, fingerPivotArr, fingerAxisArr
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 4));
  geo.setAttribute('aRigA', new THREE.BufferAttribute(rigAArr, 4));
  geo.setAttribute('aRigB', new THREE.BufferAttribute(rigBArr, 4));
  geo.setAttribute('aRigC', new THREE.BufferAttribute(rigCArr, 4));
  geo.setAttribute('aFingerPivot', new THREE.BufferAttribute(fingerPivotArr, 4));
  geo.setAttribute('aFingerAxis', new THREE.BufferAttribute(fingerAxisArr, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 650, 0), 1800);

  // Wireframe shares the exact same GPU vertex attributes via index buffer (0 extra float arrays!)
  const wireIndices = new Uint32Array(baseTriCount * 6);
  let wi = 0;
  for (let i = 0; i < triCount; i++) {
    if (tris[i].role !== 'base') continue;
    const b = i * 3;
    wireIndices[wi++] = b;
    wireIndices[wi++] = b + 1;
    wireIndices[wi++] = b + 1;
    wireIndices[wi++] = b + 2;
    wireIndices[wi++] = b + 2;
    wireIndices[wi++] = b;
  }

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', geo.getAttribute('position'));
  wireGeo.setAttribute('normal', geo.getAttribute('normal'));
  wireGeo.setAttribute('aMeta', geo.getAttribute('aMeta'));
  wireGeo.setAttribute('aRigA', geo.getAttribute('aRigA'));
  wireGeo.setAttribute('aRigB', geo.getAttribute('aRigB'));
  wireGeo.setAttribute('aRigC', geo.getAttribute('aRigC'));
  wireGeo.setAttribute('aFingerPivot', geo.getAttribute('aFingerPivot'));
  wireGeo.setAttribute('aFingerAxis', geo.getAttribute('aFingerAxis'));
  wireGeo.setIndex(new THREE.BufferAttribute(wireIndices, 1));
  wireGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 650, 0), 1800);

  return {
    geo,
    wireGeo,
    counts: { skin: skinCount, hair: hairCount, outfit: outfitCount, total: triCount },
  };
}

export const BasketballPlayer3DStage: React.FC<BasketballPlayer3DStageProps> = ({
  darkBg,
  styleMode,
  lighting,
  rig,
  showHair,
  showOutfit,
  showWireframe,
  autoRotate,
  showRef,
  refCropFront,
  onToggleRefCrop,
  onCloseRef,
  tracingMode,
  tracingOpacity,
  tracingPanel,
  showComparisonModal,
  onCloseComparisonModal,
  onTriangleCountChange,
  stageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const v3ShellMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const v3WireMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const wireLinesRef = useRef<THREE.LineSegments | null>(null);
  const shadowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const tracingMeshRef = useRef<THREE.Mesh | null>(null);
  const tracingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const tracingGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const triCountsRef = useRef({ skin: 0, hair: 0, outfit: 0, total: 0 });

  const v3PaintedMesh = useMemo(() => buildBasketballV3Painted3D(), []);
  useEffect(() => () => clearBasketballV3Cache(), []);

  const orbitRef = useRef({
    yaw: 0.0,
    pitch: 0.02,
    dist: 2740,
    tx: 0,
    ty: 650,
    tz: 0,
    targetYaw: 0.0,
    targetPitch: 0.02,
    targetDist: 2740,
    targetTx: 0,
    targetTy: 650,
    targetTz: 0,
    autoRotate: false,
    dirty: true,
  });

  const liveStateRef = useRef({ rig, showHair, showOutfit });
  liveStateRef.current = { rig, showHair, showOutfit };
  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    if (autoRotate) orbitRef.current.dirty = true;
  }, [autoRotate]);

  useImperativeHandle(
    stageRef,
    () => ({
      selectAngle: (angle) => {
        const p = ANGLE_PRESETS[angle];
        orbitRef.current.targetYaw = p.yaw;
        orbitRef.current.targetPitch = p.pitch;
        orbitRef.current.dirty = true;
      },
      selectFocus: (focus) => {
        const f = FOCUS_BOXES[focus];
        orbitRef.current.targetTx = f.tx;
        orbitRef.current.targetTy = f.ty;
        orbitRef.current.targetTz = f.tz;
        orbitRef.current.targetDist = f.dist;
        orbitRef.current.dirty = true;
      },
      zoomBy: (factor) => {
        orbitRef.current.targetDist = Math.max(
          200,
          Math.min(3800, orbitRef.current.targetDist * factor)
        );
        orbitRef.current.dirty = true;
      },
      resetCamera: () => {
        const f = FOCUS_BOXES.full;
        orbitRef.current.targetYaw = 0.0;
        orbitRef.current.targetPitch = 0.02;
        orbitRef.current.targetDist = f.dist;
        orbitRef.current.targetTx = f.tx;
        orbitRef.current.targetTy = f.ty;
        orbitRef.current.targetTz = f.tz;
        orbitRef.current.dirty = true;
      },
      exportPng: () => {
        renderNowRef.current?.();
        const canvas = canvasElRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `basquete-v3-${styleMode}-${rig.action}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
      },
    }),
    [styleMode, rig.action]
  );

  // Setup Three.js WebGL with 100% GPU Vertex Skinning
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    scene.background = bgColor;
    scene.fog = new THREE.Fog(bgColor, 3400, 7200);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      28,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      15,
      10000
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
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

    const root = new THREE.Group();
    scene.add(root);

    const { geo, wireGeo, counts } = buildStaticGpuV3Geometries(v3PaintedMesh);
    triCountsRef.current = counts;
    onTriangleCountChangeRef.current?.(
      counts.skin + (showHair ? counts.hair : 0) + (showOutfit ? counts.outfit : 0)
    );

    const sharedSkinUniforms = {
      uAction: { value: actionToUniformId(rig.action) },
      uActionTime: { value: rig.poseScrub * Math.PI * 2 },
      uArmPose: { value: rig.armPose },
      uFingerCurl: { value: rig.fingerCurl },
      uSmile: { value: rig.smile },
      uMouthOpen: { value: rig.mouthOpen },
      uBlink: { value: rig.blink },
      uEyeGazeX: { value: rig.eyeGazeX },
      uHeadYaw: { value: rig.headYaw },
      uHeadPitch: { value: rig.headPitch },
      uShowHair: { value: showHair ? 1.0 : 0.0 },
      uShowOutfit: { value: showOutfit ? 1.0 : 0.0 },
    };

    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const v3ShellMat = new THREE.ShaderMaterial({
      vertexShader: GPU_PAINTED_V3_VERTEX_SHADER,
      fragmentShader: GPU_PAINTED_V3_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      uniforms: {
        ...sharedSkinUniforms,
        uPaintStrength: { value: 1.0 },
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
        uStyleMode: { value: 0.0 },
        uShadowStrength: { value: lighting.shadowStrength },
        uKeyDir: {
          value: new THREE.Vector3(Math.sin(rad) * 0.85, 0.50, Math.cos(rad) * 0.72).normalize(),
        },
        uRimDir: {
          value: new THREE.Vector3(-Math.sin(rad) * 0.75, 0.35, -Math.cos(rad) * 0.72).normalize(),
        },
      },
    });
    v3ShellMatRef.current = v3ShellMat;

    const v3WireMat = new THREE.ShaderMaterial({
      vertexShader: GPU_WIRE_V3_VERTEX_SHADER,
      fragmentShader: GPU_WIRE_V3_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...sharedSkinUniforms,
        uWireColor: { value: new THREE.Color(darkBg ? 0x38bdf8 : 0x1e293b) },
        uWireOpacity: { value: darkBg ? 0.55 : 0.62 },
      },
    });
    v3WireMatRef.current = v3WireMat;

    const mesh = new THREE.Mesh(geo, v3ShellMat);
    mesh.frustumCulled = false;
    const wireLines = new THREE.LineSegments(wireGeo, v3WireMat);
    wireLines.frustumCulled = false;
    wireLines.visible = showWireframe;
    wireLinesRef.current = wireLines;
    root.add(mesh);
    root.add(wireLines);

    const shadowGeo = new THREE.PlaneGeometry(420, 420);
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: SHADOW_DISK_VERTEX,
      fragmentShader: SHADOW_DISK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
        uShadowStrength: { value: lighting.shadowStrength },
      },
    });
    shadowMatRef.current = shadowMat;
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.set(0, 50.0, 20);
    root.add(shadowPlane);

    // Papel Vegetal 1:1
    const texLoader = new THREE.TextureLoader();
    const refTex = texLoader.load(basketballRefSheetUrl, () => {
      orbitRef.current.dirty = true;
    });
    refTex.colorSpace = THREE.SRGBColorSpace;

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
    tracingMat.depthTest = tracingMode !== 'overlay';
    tracingMesh.renderOrder = tracingMode === 'overlay' ? 20 : 0;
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
    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    domEl.addEventListener('contextmenu', onContextMenu);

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

    const syncCameraAndRender = () => {
      const o = orbitRef.current;
      const cosP = Math.cos(o.pitch);
      const sinP = Math.sin(o.pitch);
      const cosY = Math.cos(o.yaw);
      const sinY = Math.sin(o.yaw);
      camera.position.set(
        o.tx + o.dist * cosP * sinY,
        o.ty + o.dist * sinP,
        o.tz + o.dist * cosP * cosY
      );
      camera.lookAt(o.tx, o.ty, o.tz);
      renderer.render(scene, camera);
    };
    renderNowRef.current = syncCameraAndRender;

    let rafId = 0;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const o = orbitRef.current;
      const lp = liveStateRef.current;

      if (o.autoRotate && !dragging) {
        o.targetYaw += 0.0055;
        o.dirty = true;
      }

      const isAnimatedAction =
        !lp.rig.paused &&
        (lp.rig.action === 'walk' ||
          lp.rig.action === 'jump' ||
          lp.rig.action === 'armsUp' ||
          lp.rig.action === 'clapFront' ||
          lp.rig.expression === 'falando');

      // 100% GPU Skinning: apenas 2 floats de uniform por frame (0.00ms de CPU!)
      if (isAnimatedAction) {
        const tSec = nowMs * 0.001;
        sharedSkinUniforms.uActionTime.value = tSec;
        sharedSkinUniforms.uMouthOpen.value =
          lp.rig.expression === 'falando'
            ? 0.25 +
              0.42 * Math.max(0, Math.sin(tSec * 10.5)) +
              0.24 * Math.max(0, Math.sin(tSec * 17.3 + 0.9))
            : lp.rig.mouthOpen;
        o.dirty = true;
      }

      const dYaw = o.targetYaw - o.yaw;
      const dPitch = o.targetPitch - o.pitch;
      const dDist = o.targetDist - o.dist;
      const dTx = o.targetTx - o.tx;
      const dTy = o.targetTy - o.ty;
      const dTz = o.targetTz - o.tz;

      const moving =
        Math.abs(dYaw) > 1e-4 ||
        Math.abs(dPitch) > 1e-4 ||
        Math.abs(dDist) > 0.05 ||
        Math.abs(dTx) > 0.02 ||
        Math.abs(dTy) > 0.02 ||
        Math.abs(dTz) > 0.02;

      if (!moving && !o.dirty) return;

      const damp = 0.22;
      o.yaw += dYaw * damp;
      o.pitch += dPitch * damp;
      o.dist += dDist * damp;
      o.tx += dTx * damp;
      o.ty += dTy * damp;
      o.tz += dTz * damp;
      o.dirty = moving;

      syncCameraAndRender();
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      renderNowRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('contextmenu', onContextMenu);
      geo.dispose();
      wireGeo.dispose();
      v3ShellMat.dispose();
      v3WireMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      tracingGeo.dispose();
      tracingMat.dispose();
      refTex.dispose();
      envRT.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      v3ShellMatRef.current = null;
      v3WireMatRef.current = null;
      shadowMatRef.current = null;
      wireLinesRef.current = null;
      tracingMeshRef.current = null;
      tracingGeoRef.current = null;
      tracingMatRef.current = null;
      canvasElRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v3PaintedMesh]);

  // Tema, acabamento e iluminação/sombra
  useEffect(() => {
    const bgColor = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    if (sceneRef.current) {
      sceneRef.current.background = bgColor;
      sceneRef.current.fog = new THREE.Fog(bgColor, 3400, 7200);
    }
    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const kx = Math.sin(rad) * 0.85;
    const ky = 0.50;
    const kz = Math.cos(rad) * 0.72;
    if (v3ShellMatRef.current) {
      v3ShellMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      v3ShellMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
      v3ShellMatRef.current.uniforms.uKeyDir.value.set(kx, ky, kz).normalize();
      v3ShellMatRef.current.uniforms.uRimDir.value.set(-kx, 0.35, -kz).normalize();
      const modeVal =
        styleMode === 'normal'
          ? 3.0
          : styleMode === 'zonas'
            ? 2.0
            : styleMode === 'argila'
              ? 1.0
              : 0.0;
      v3ShellMatRef.current.uniforms.uStyleMode.value = modeVal;
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      shadowMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
    }
    if (v3WireMatRef.current) {
      v3WireMatRef.current.uniforms.uWireColor.value.setHex(darkBg ? 0x38bdf8 : 0x1e293b);
      v3WireMatRef.current.uniforms.uWireOpacity.value = darkBg ? 0.55 : 0.62;
    }
    orbitRef.current.dirty = true;
  }, [darkBg, styleMode, lighting.lightAngleDeg, lighting.shadowStrength]);

  // Wireframe
  useEffect(() => {
    if (wireLinesRef.current) {
      wireLinesRef.current.visible = showWireframe;
    }
    orbitRef.current.dirty = true;
  }, [showWireframe]);

  // Papel Vegetal
  useEffect(() => {
    if (tracingMeshRef.current && tracingMatRef.current) {
      tracingMeshRef.current.visible = tracingMode !== 'off';
      tracingMeshRef.current.position.set(0, 0, tracingMode === 'overlay' ? 80 : -140);
      tracingMatRef.current.opacity = tracingOpacity;
      tracingMatRef.current.depthTest = tracingMode !== 'overlay';
      tracingMeshRef.current.renderOrder = tracingMode === 'overlay' ? 20 : 0;
      orbitRef.current.dirty = true;
    }
  }, [tracingMode, tracingOpacity]);

  useEffect(() => {
    if (tracingMeshRef.current) {
      const oldGeo = tracingGeoRef.current;
      const newGeo = buildTracingPlaneGeometry(tracingPanel);
      tracingMeshRef.current.geometry = newGeo;
      tracingGeoRef.current = newGeo;
      oldGeo?.dispose();
      orbitRef.current.dirty = true;
    }
  }, [tracingPanel]);

  // Atualiza uniforms de Rig / Visibilidade instantaneamente na GPU (0.00ms CPU!)
  useEffect(() => {
    const mat = v3ShellMatRef.current;
    if (mat) {
      mat.uniforms.uAction.value = actionToUniformId(rig.action);
      if (rig.paused || rig.action === 'idle' || rig.action === 'sit') {
        mat.uniforms.uActionTime.value = rig.poseScrub * Math.PI * 2;
      }
      mat.uniforms.uArmPose.value = rig.armPose;
      mat.uniforms.uFingerCurl.value = rig.fingerCurl;
      mat.uniforms.uSmile.value = rig.smile;
      mat.uniforms.uMouthOpen.value = rig.mouthOpen;
      mat.uniforms.uBlink.value = rig.blink;
      mat.uniforms.uEyeGazeX.value = rig.eyeGazeX;
      mat.uniforms.uHeadYaw.value = rig.headYaw;
      mat.uniforms.uHeadPitch.value = rig.headPitch;
      mat.uniforms.uShowHair.value = showHair ? 1.0 : 0.0;
      mat.uniforms.uShowOutfit.value = showOutfit ? 1.0 : 0.0;
      const c = triCountsRef.current;
      onTriangleCountChangeRef.current?.(
        c.skin + (showHair ? c.hair : 0) + (showOutfit ? c.outfit : 0)
      );
      orbitRef.current.dirty = true;
    }
  }, [rig, showHair, showOutfit]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />

      {showRef && (
        <div
          className={`absolute top-16 left-3 z-20 rounded-xl border overflow-hidden shadow-xl transition-all ${
            refCropFront ? 'w-44' : 'w-64'
          } ${
            darkBg
              ? 'bg-slate-900/95 border-slate-700 text-slate-100'
              : 'bg-white/95 border-stone-300 text-slate-800'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-500/20 text-[10.5px] font-semibold">
            <span>Referência 1:1</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleRefCrop}
                className="px-1.5 py-0.5 rounded text-[9.5px] bg-slate-500/15 hover:bg-slate-500/25 cursor-pointer"
              >
                {refCropFront ? 'Frente' : 'Dupla'}
              </button>
              <button
                type="button"
                onClick={onCloseRef}
                className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="w-full h-56 overflow-hidden bg-[#ece8df]">
            <img
              src={basketballRefSheetUrl}
              alt="Referência Lebrom"
              className="w-full h-full object-cover"
              style={{
                objectPosition: refCropFront ? 'left center' : 'center center',
                transform: refCropFront ? 'scale(1.92) translateX(24%)' : 'scale(1)',
              }}
            />
          </div>
        </div>
      )}

      {showComparisonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={onCloseComparisonModal}
        >
          <div
            className={`relative max-w-4xl w-full rounded-2xl border p-4 shadow-2xl ${
              darkBg
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-stone-300 text-slate-800'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-500/20">
              <div>
                <h3 className="text-sm font-bold">
                  Evolução Real do Lebrom — V1 (SDF) → V2 (Esculpido) → V3 (Pintado em Curvas)
                </h3>
                <p className="text-xs opacity-70">
                  Comparativo salvo para referência do motor procedural 360°
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseComparisonModal}
                className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={basketballComparisonUrl}
              alt="Comparativo V1 V2 V3"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-[#f4f1ea]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
