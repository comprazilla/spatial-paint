import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  SORA_LANDMARKS,
  type SoraEyeballData,
  type SoraMeshData,
  type SoraRigParams,
  applySoraRigDeformation,
  buildSoraV1AnimeCharacter,
} from '../engine/soraAnime3DEngine';
import type {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

const _eyeCenterScratch = new Float32Array(3);

const FOCUS_BOXES: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; dist: number; yaw?: number; pitch?: number }
> = {
  full: { tx: 0, ty: 556, tz: 0, dist: 2420 },
  face: { tx: 0, ty: 974, tz: 24, dist: 450, yaw: 0.08, pitch: 0.03 },
  hands: { tx: 290, ty: 1024, tz: 8, dist: 270, yaw: 0.14, pitch: 0.03 },
  feet: { tx: 0, ty: 78, tz: 24, dist: 330, yaw: 0.36, pitch: 0.24 },
};

const ANGLE_PRESETS: Record<
  UnifiedCameraAngle,
  { yaw: number; pitch: number }
> = {
  front: { yaw: 0, pitch: 0.02 },
  threeQuarter: { yaw: 0.42, pitch: 0.04 },
  profile: { yaw: Math.PI * 0.5, pitch: 0.02 },
  back: { yaw: Math.PI, pitch: 0.03 },
};

export interface SoraAnimeV1StageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  autoRotate: boolean;
  onTriangleCountChange?: (count: number) => void;
  stageRef?: React.Ref<UnifiedStageHandle>;
}

function buildSoraGeo(part: SoraMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(part.colors, 3));
  geo.setAttribute('aMatType', new THREE.BufferAttribute(part.matType, 1));
  geo.setAttribute('aDetail', new THREE.BufferAttribute(part.detail, 1));
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  return geo;
}

function buildEyeballGeo(eye: SoraEyeballData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(eye.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(eye.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(eye.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(eye.indices, 1));
  return geo;
}

const ANIME_CEL_VERTEX_SHADER = /* glsl */ `
  attribute float aMatType;
  attribute float aDetail;

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying float vMatType;
  varying float vDetail;

  void main() {
    vColor = color;
    vMatType = aMatType;
    vDetail = aDetail;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ANIME_CEL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uFillDir;
  uniform float uDarkBg;
  uniform float uShadowStrength;
  uniform float uStyleMode; // 0 = Pintado, 1 = Argila, 2 = Zonas, 3 = Normal

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying float vMatType;
  varying float vDetail;

  vec3 soraZoneColor(float m) {
    if (m < 0.5) return vec3(0.94, 0.62, 0.46); // Pele
    if (m < 1.5) return vec3(0.62, 0.36, 0.88); // Cabelo
    if (m < 2.5) return vec3(0.24, 0.72, 0.94); // Roupa
    if (m < 3.5) return vec3(0.22, 0.82, 0.60); // Chinelo
    if (m < 4.5) return vec3(0.95, 0.78, 0.32); // Unhas
    return vec3(0.86, 0.38, 0.56);              // Cílios/Boca
  }

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);
    vec3 Lf = normalize(uFillDir);
    vec3 H = normalize(L + V);

    float ndl = dot(N, L);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fill = clamp((dot(N, Lf) + 0.5) * 0.5, 0.0, 1.0);
    float wrapLight = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);
    float sh = clamp(uShadowStrength, 0.3, 1.6);

    if (uStyleMode > 2.5) {
      gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 1.5) {
      vec3 zc = soraZoneColor(vMatType);
      float zShade = mix(1.06, 0.46, clamp((1.0 - smoothstep(0.18, 0.84, wrapLight)) * sh, 0.0, 1.0));
      gl_FragColor = vec4(zc * zShade + vec3(pow(1.0 - ndv, 3.0) * 0.14), 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 0.5) {
      vec3 clayBase = vec3(0.76, 0.71, 0.66);
      float shade = mix(1.10, 0.38, clamp((1.0 - smoothstep(0.12, 0.88, wrapLight)) * sh, 0.0, 1.0));
      float rim = pow(1.0 - ndv, 3.0) * 0.18;
      gl_FragColor = vec4(clayBase * shade + vec3(0.95, 0.92, 0.88) * rim, 1.0);
      #include <colorspace_fragment>
      return;
    }

    vec3 base = vColor;
    vec3 col = base;

    if (vMatType < 0.5) {
      float cel = smoothstep(0.38, 0.58, wrapLight - vDetail * 0.44);
      vec3 shadowTint = base * vec3(0.84, 0.66, 0.69) + vec3(0.012, 0.003, 0.005);
      vec3 litTint = base * vec3(1.01, 1.00, 0.99);
      col = mix(litTint, shadowTint, clamp((1.0 - cel) * sh, 0.0, 1.0));
      float terminator = exp(-pow((wrapLight - 0.46) * 6.5, 2.0)) * sh;
      col += vec3(0.022, 0.006, 0.004) * terminator;
      col += base * fill * 0.032;
      float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.85, ndl + 0.35);
      col += vec3(0.048, 0.034, 0.030) * rim;
      float nailMask = smoothstep(0.16, 0.36, vMatType);
      float nailGloss = pow(max(dot(N, H), 0.0), 32.0) * 0.16 * nailMask;
      col += vec3(1.0, 0.96, 0.97) * nailGloss;
    } else if (vMatType < 1.5) {
      float cel = smoothstep(0.30, 0.52, wrapLight - vDetail * 0.24);
      vec3 hairShadow = base * vec3(0.58, 0.50, 0.64);
      vec3 hairLit = base * vec3(1.16, 1.09, 1.06);
      col = mix(hairLit, hairShadow, clamp((1.0 - cel) * sh, 0.0, 1.0));
      col += base * fill * 0.075;
      float haloBand = smoothstep(956.0, 1004.0, vWorldPos.y) * smoothstep(1078.0, 1038.0, vWorldPos.y);
      float specAxis = 1.0 - abs(dot(N, normalize(vec3(0.12, 0.52, 0.84))) - 0.72) * 3.8;
      float angelRing = smoothstep(0.45, 0.82, clamp(specAxis, 0.0, 1.0)) * haloBand * (0.45 + 0.55 * cel);
      col += vec3(0.105, 0.068, 0.044) * angelRing;
      float rim = pow(1.0 - ndv, 2.8) * 0.16;
      col += vec3(0.085, 0.052, 0.038) * rim;
    } else if (vMatType < 2.5) {
      float cel = smoothstep(0.30, 0.55, wrapLight - vDetail * 0.36);
      vec3 clothShadow = base * vec3(0.58, 0.62, 0.72);
      vec3 clothLit = base * vec3(1.18, 1.19, 1.24) + vec3(0.005, 0.006, 0.009);
      col = mix(clothLit, clothShadow, clamp((1.0 - cel) * sh, 0.0, 1.0));
      float foldLift = pow(max(dot(N, normalize(vec3(-0.3, 0.6, 0.74))), 0.0), 3.0) * 0.014;
      col += vec3(0.008, 0.009, 0.012) * fill + vec3(foldLift);
      float rim = pow(1.0 - ndv, 2.7) * (uDarkBg > 0.5 ? 0.16 : 0.11);
      col += vec3(0.045, 0.052, 0.075) * rim;
    } else if (vMatType < 3.5) {
      float cel = smoothstep(0.30, 0.56, wrapLight);
      col = mix(base * 1.05, base * 0.72, clamp((1.0 - cel) * sh, 0.0, 1.0));
      float spec = pow(max(dot(N, H), 0.0), 18.0) * 0.032;
      col += vec3(spec);
    } else if (vMatType < 4.5) {
      float cel = smoothstep(0.32, 0.52, wrapLight);
      col = mix(base * 1.04, base * 0.85, clamp((1.0 - cel) * sh, 0.0, 1.0));
      float gloss = pow(max(dot(N, H), 0.0), 32.0) * 0.14;
      col += vec3(1.0, 0.96, 0.97) * gloss;
    } else {
      col = base * (0.86 + 0.14 * wrapLight);
    }

    float edgeStrength = vMatType < 0.5 ? 0.16 : (vMatType < 1.5 ? 0.20 : 0.16);
    float edgeInk = pow(1.0 - ndv, 4.4) * edgeStrength;
    vec3 inkCol = vec3(0.025, 0.016, 0.028);
    col = mix(col, inkCol, clamp(edgeInk, 0.0, 0.34));

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const EYEBALL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    vLocalDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EYEBALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSide;
  uniform float uStyleMode;
  varying vec3 vLocalDir;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    if (uStyleMode > 2.5) {
      gl_FragColor = vec4(normalize(vNormalW) * 0.5 + 0.5, 1.0);
      #include <colorspace_fragment>
      return;
    }
    if (uStyleMode > 0.5) {
      vec3 clay = uStyleMode > 1.5 ? vec3(0.28, 0.78, 0.95) : vec3(0.78, 0.73, 0.68);
      gl_FragColor = vec4(clay, 1.0);
      #include <colorspace_fragment>
      return;
    }
    vec3 p = normalize(vLocalDir);
    vec3 sclera = vec3(0.97, 0.98, 1.0);
    float upperLidAO = smoothstep(0.06, 0.44, p.y);
    sclera = mix(sclera, vec3(0.74, 0.78, 0.89), upperLidAO * 0.62);

    if (p.z <= 0.05) {
      vec3 backCol = pow(max(sclera * 0.85, vec3(0.0)), vec3(2.2));
      gl_FragColor = vec4(backCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    vec2 q = vec2(p.x / 0.58, (p.y - 0.01) / 0.58);
    float r = length(q);

    vec3 col = sclera;
    if (r < 1.06) {
      float irisMask = 1.0 - smoothstep(0.95, 1.03, r);
      float limbal = smoothstep(0.78, 0.95, r);
      float gradY = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 topIris = vec3(0.07, 0.14, 0.36);
      vec3 midIris = vec3(0.14, 0.40, 0.82);
      vec3 lowGlow = vec3(0.36, 0.84, 0.98);
      vec3 irisCol = mix(lowGlow, midIris, smoothstep(0.12, 0.54, gradY));
      irisCol = mix(irisCol, topIris, smoothstep(0.50, 0.88, gradY));
      float ang = atan(q.y, q.x);
      float rays = 0.5 + 0.5 * cos(ang * 16.0);
      irisCol += vec3(0.08, 0.15, 0.22) * rays * (1.0 - gradY) * smoothstep(0.32, 0.72, r);
      float crescent = smoothstep(0.26, 0.78, r) * smoothstep(0.05, -0.58, q.y) * (1.0 - limbal);
      irisCol = mix(irisCol, vec3(0.62, 0.96, 1.0), crescent * 0.65);
      irisCol = mix(irisCol, vec3(0.04, 0.07, 0.18), limbal * 0.88);
      irisCol = mix(irisCol, vec3(0.05, 0.08, 0.22), smoothstep(0.30, 0.82, q.y) * 0.58);
      float pupilR = length(vec2(q.x * 1.05, (q.y - 0.02) * 0.95));
      float pupilMask = 1.0 - smoothstep(0.33, 0.40, pupilR);
      irisCol = mix(irisCol, vec3(0.03, 0.05, 0.14), pupilMask);
      col = mix(col, irisCol, irisMask);
      vec2 hl1 = (q - vec2(-0.34 * uSide * 0.25 - 0.28, 0.36)) / vec2(0.24, 0.20);
      float c1 = 1.0 - smoothstep(0.72, 1.0, length(hl1));
      vec2 hl2 = (q - vec2(0.32, -0.34)) / vec2(0.11, 0.10);
      float c2 = 1.0 - smoothstep(0.70, 1.0, length(hl2));
      col = mix(col, vec3(1.0), clamp(c1 * 0.95 + c2 * 0.85, 0.0, 1.0));
    }

    float edgeFade = smoothstep(0.18, 0.65, p.z);
    col *= (0.86 + 0.14 * edgeFade);
    col = pow(max(col, vec3(0.0)), vec3(2.2));
    gl_FragColor = vec4(col, 1.0);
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
    float a = smoothstep(1.0, 0.15, d) * (uDarkBg > 0.5 ? 0.36 : 0.18) * clamp(uShadowStrength, 0.3, 1.6);
    gl_FragColor = vec4(0.09, 0.11, 0.18, a);
  }
`;

/** Aplica rotação suave do pescoço/cabeça (Yaw/Pitch) nos vértices da cabeça/cabelo da Sora */
function applyHeadNeckRotation(
  positions: Float32Array,
  headYaw: number,
  headPitch: number
) {
  if (Math.abs(headYaw) < 0.002 && Math.abs(headPitch) < 0.002) return;
  const pivY = 898;
  const pivZ = 0;
  const maxYaw = headYaw * 0.58;
  const maxPitch = headPitch * 0.38;
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1];
    if (y <= pivY) continue;
    const w = Math.min(1, (y - pivY) / 38);
    const yaw = maxYaw * w;
    const pitch = maxPitch * w;
    let x = positions[i];
    let dy = y - pivY;
    let dz = positions[i + 2] - pivZ;
    if (Math.abs(pitch) > 0.0005) {
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const ny = dy * cp - dz * sp;
      const nz = dy * sp + dz * cp;
      dy = ny;
      dz = nz;
    }
    if (Math.abs(yaw) > 0.0005) {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const nx = x * cy + dz * sy;
      const nz = -x * sy + dz * cy;
      x = nx;
      dz = nz;
    }
    positions[i] = x;
    positions[i + 1] = pivY + dy;
    positions[i + 2] = pivZ + dz;
  }
}

export const SoraAnimeV1Stage: React.FC<SoraAnimeV1StageProps> = ({
  darkBg,
  styleMode,
  lighting,
  rig,
  showHair,
  showOutfit,
  showWireframe,
  autoRotate,
  onTriangleCountChange,
  stageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const sora = useMemo(() => buildSoraV1AnimeCharacter(), []);
  const hairRestRef = useRef<Float32Array | null>(null);

  const orbitRef = useRef({
    yaw: ANGLE_PRESETS.threeQuarter.yaw,
    pitch: ANGLE_PRESETS.threeQuarter.pitch,
    dist: FOCUS_BOXES.full.dist,
    tx: FOCUS_BOXES.full.tx,
    ty: FOCUS_BOXES.full.ty,
    tz: FOCUS_BOXES.full.tz,
    targetYaw: ANGLE_PRESETS.threeQuarter.yaw,
    targetPitch: ANGLE_PRESETS.threeQuarter.pitch,
    targetDist: FOCUS_BOXES.full.dist,
    targetTx: FOCUS_BOXES.full.tx,
    targetTy: FOCUS_BOXES.full.ty,
    targetTz: FOCUS_BOXES.full.tz,
    autoRotate: false,
    dirty: true,
  });

  const rigRef = useRef(rig);
  rigRef.current = rig;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rootRef = useRef<THREE.Group | null>(null);
  const celMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const eyeLMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const eyeRMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const shadowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hairMeshRef = useRef<THREE.Mesh | null>(null);
  const hairWireRef = useRef<THREE.Mesh | null>(null);
  const hairGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const clothesGroupRef = useRef<THREE.Group | null>(null);
  const clothesWireGroupRef = useRef<THREE.Group | null>(null);
  const bodyWireRef = useRef<THREE.Mesh | null>(null);
  const bodyGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const lashesGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const teeGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const eyeLMeshRef = useRef<THREE.Mesh | null>(null);
  const eyeRMeshRef = useRef<THREE.Mesh | null>(null);

  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  useEffect(() => {
    let t = sora.bodyTriangles;
    if (showHair) t += sora.hairTriangles;
    if (showOutfit) t += sora.outfitTriangles;
    onTriangleCountChangeRef.current?.(t);
  }, [sora, showHair, showOutfit]);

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
        const b = FOCUS_BOXES[focus];
        orbitRef.current.targetTx = b.tx;
        orbitRef.current.targetTy = b.ty;
        orbitRef.current.targetTz = b.tz;
        orbitRef.current.targetDist = b.dist;
        if (b.yaw !== undefined) orbitRef.current.targetYaw = b.yaw;
        if (b.pitch !== undefined) orbitRef.current.targetPitch = b.pitch;
        orbitRef.current.dirty = true;
      },
      zoomBy: (factor) => {
        orbitRef.current.targetDist = Math.max(210, Math.min(3400, orbitRef.current.targetDist * factor));
        orbitRef.current.dirty = true;
      },
      resetCamera: () => {
        const b = FOCUS_BOXES.full;
        const a = ANGLE_PRESETS.threeQuarter;
        orbitRef.current.targetTx = b.tx;
        orbitRef.current.targetTy = b.ty;
        orbitRef.current.targetTz = b.tz;
        orbitRef.current.targetDist = b.dist;
        orbitRef.current.targetYaw = a.yaw;
        orbitRef.current.targetPitch = a.pitch;
        orbitRef.current.dirty = true;
      },
      exportPng: () => {
        const el = canvasElRef.current;
        if (!el) return;
        const a = document.createElement('a');
        a.href = el.toDataURL('image/png');
        a.download = `sora_v1_anime_${styleMode}.png`;
        a.click();
      },
    }),
    [styleMode]
  );

  const applySoraLiveRig = (r: UnifiedRigState, tPhase: number) => {
    // Mapeia ações universais para a Sora (Pose V é armLower = 0, Repouso baixo = armLower ~ 0.82)
    let effArmLower = r.armPose;
    let bodyOffsetY = 0;
    let bodyTiltX = 0;
    let bodySwayZ = 0;

    if (r.action === 'armsUp') {
      effArmLower = 0.0;
    } else if (r.action === 'clapFront') {
      effArmLower = 0.56 + 0.08 * Math.sin(tPhase * 2);
    } else if (r.action === 'walk') {
      effArmLower = Math.max(r.armPose, 0.72 + 0.12 * Math.sin(tPhase * 4.0));
      bodyOffsetY = Math.abs(Math.sin(tPhase * 4.0)) * 10;
      bodySwayZ = Math.sin(tPhase * 4.0) * 0.032;
    } else if (r.action === 'jump') {
      const lift = Math.max(0, Math.sin(tPhase * 3.4));
      effArmLower = (1 - lift) * 0.75;
      bodyOffsetY = lift * 95;
      bodyTiltX = lift * 0.05;
    } else if (r.action === 'sit') {
      effArmLower = Math.max(r.armPose, 0.78);
      bodyOffsetY = -125;
      bodyTiltX = -0.06;
    }

    const talkMouth =
      !r.paused && r.expression === 'falando'
        ? 0.2 + 0.55 * Math.max(0, Math.sin(tPhase * 9.5))
        : r.mouthOpen;

    const soraParams: SoraRigParams = {
      armLower: Math.max(0, Math.min(1, effArmLower)),
      fingerCurl: r.fingerCurl,
      blink: r.blink,
      mouthOpen: talkMouth,
      smile: Math.max(0, r.smile),
      eyeGazeX: r.eyeGazeX,
    };

    applySoraRigDeformation(sora.body, soraParams, true, true);
    applySoraRigDeformation(sora.lashesAndBrows, soraParams, true, false);
    applySoraRigDeformation(sora.blackTee, soraParams, false, true);

    // Rotação de pescoço (Yaw/Pitch) no corpo, cílios, cabelo e globos oculares
    if (hairRestRef.current) {
      sora.shortHair.positions.set(hairRestRef.current);
      applyHeadNeckRotation(sora.shortHair.positions, r.headYaw, r.headPitch);
    }
    applyHeadNeckRotation(sora.body.positions, r.headYaw, r.headPitch);
    applyHeadNeckRotation(sora.lashesAndBrows.positions, r.headYaw, r.headPitch);

    const markGeo = (g: THREE.BufferGeometry | null) => {
      if (!g) return;
      const p = g.getAttribute('position') as THREE.BufferAttribute | undefined;
      const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
      if (p) p.needsUpdate = true;
      if (n) n.needsUpdate = true;
    };
    markGeo(bodyGeoRef.current);
    markGeo(lashesGeoRef.current);
    markGeo(teeGeoRef.current);
    markGeo(hairGeoRef.current);

    // Globos oculares acompanham a cabeça + olhar
    const placeEye = (mesh: THREE.Mesh | null, center: [number, number, number]) => {
      if (!mesh) return;
      _eyeCenterScratch[0] = center[0];
      _eyeCenterScratch[1] = center[1];
      _eyeCenterScratch[2] = center[2];
      applyHeadNeckRotation(_eyeCenterScratch, r.headYaw, r.headPitch);
      mesh.position.set(_eyeCenterScratch[0], _eyeCenterScratch[1], _eyeCenterScratch[2]);
      mesh.rotation.y = r.headYaw * 0.58 + r.eyeGazeX * 0.28;
      mesh.rotation.x = r.headPitch * 0.38;
    };
    placeEye(eyeLMeshRef.current, sora.eyeballL.center);
    placeEye(eyeRMeshRef.current, sora.eyeballR.center);

    if (rootRef.current) {
      rootRef.current.position.y = bodyOffsetY;
      rootRef.current.rotation.x = bodyTiltX;
      rootRef.current.rotation.z = bodySwayZ;
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    hairRestRef.current = new Float32Array(sora.shortHair.positions);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      32,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      10,
      9000
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const celMat = new THREE.ShaderMaterial({
      vertexShader: ANIME_CEL_VERTEX_SHADER,
      fragmentShader: ANIME_CEL_FRAGMENT_SHADER,
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: new THREE.Vector3(Math.sin(rad) * 0.80, 0.52, Math.cos(rad) * 0.72).normalize() },
        uFillDir: { value: new THREE.Vector3(-Math.sin(rad) * 0.6, 0.18, Math.cos(rad) * 0.5).normalize() },
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
        uShadowStrength: { value: lighting.shadowStrength },
        uStyleMode: { value: 0.0 },
      },
    });
    celMatRef.current = celMat;

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });

    const root = new THREE.Group();
    rootRef.current = root;
    scene.add(root);

    const bodyGeo = buildSoraGeo(sora.body);
    bodyGeoRef.current = bodyGeo;
    root.add(new THREE.Mesh(bodyGeo, celMat));

    const bodyWire = new THREE.Mesh(bodyGeo, wireMat);
    bodyWire.visible = showWireframe;
    bodyWireRef.current = bodyWire;
    root.add(bodyWire);

    const eyeLGeo = buildEyeballGeo(sora.eyeballL);
    const eyeLMat = new THREE.ShaderMaterial({
      vertexShader: EYEBALL_VERTEX_SHADER,
      fragmentShader: EYEBALL_FRAGMENT_SHADER,
      uniforms: { uSide: { value: -1.0 }, uStyleMode: { value: 0.0 } },
    });
    eyeLMatRef.current = eyeLMat;
    const eyeLMesh = new THREE.Mesh(eyeLGeo, eyeLMat);
    eyeLMesh.position.set(...sora.eyeballL.center);
    eyeLMeshRef.current = eyeLMesh;
    root.add(eyeLMesh);

    const eyeRGeo = buildEyeballGeo(sora.eyeballR);
    const eyeRMat = new THREE.ShaderMaterial({
      vertexShader: EYEBALL_VERTEX_SHADER,
      fragmentShader: EYEBALL_FRAGMENT_SHADER,
      uniforms: { uSide: { value: 1.0 }, uStyleMode: { value: 0.0 } },
    });
    eyeRMatRef.current = eyeRMat;
    const eyeRMesh = new THREE.Mesh(eyeRGeo, eyeRMat);
    eyeRMesh.position.set(...sora.eyeballR.center);
    eyeRMeshRef.current = eyeRMesh;
    root.add(eyeRMesh);

    const lashesGeo = buildSoraGeo(sora.lashesAndBrows);
    lashesGeoRef.current = lashesGeo;
    root.add(new THREE.Mesh(lashesGeo, celMat));

    const hairGeo = buildSoraGeo(sora.shortHair);
    hairGeoRef.current = hairGeo;
    const hairMesh = new THREE.Mesh(hairGeo, celMat);
    hairMesh.visible = showHair;
    hairMeshRef.current = hairMesh;
    root.add(hairMesh);

    const hairWire = new THREE.Mesh(hairGeo, wireMat);
    hairWire.visible = showHair && showWireframe;
    hairWireRef.current = hairWire;
    root.add(hairWire);

    const clothesGroup = new THREE.Group();
    clothesGroup.visible = showOutfit;
    clothesGroupRef.current = clothesGroup;
    root.add(clothesGroup);

    const clothesWireGroup = new THREE.Group();
    clothesWireGroup.visible = showOutfit && showWireframe;
    clothesWireGroupRef.current = clothesWireGroup;
    root.add(clothesWireGroup);

    const teeGeo = buildSoraGeo(sora.blackTee);
    teeGeoRef.current = teeGeo;
    const pantsGeo = buildSoraGeo(sora.sweatpants);
    const flipGeo = buildSoraGeo(sora.flipFlops);

    clothesGroup.add(new THREE.Mesh(teeGeo, celMat));
    clothesGroup.add(new THREE.Mesh(pantsGeo, celMat));
    clothesGroup.add(new THREE.Mesh(flipGeo, celMat));
    clothesWireGroup.add(new THREE.Mesh(teeGeo, wireMat));
    clothesWireGroup.add(new THREE.Mesh(pantsGeo, wireMat));
    clothesWireGroup.add(new THREE.Mesh(flipGeo, wireMat));

    const shadowGeo = new THREE.PlaneGeometry(360, 360);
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
    shadowPlane.position.set(0, SORA_LANDMARKS.floorY - 7.5, 16);
    scene.add(shadowPlane);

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
      o.targetDist = Math.max(210, Math.min(3400, o.targetDist * (1 + e.deltaY * 0.0011)));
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

    let rafId = 0;
    let lastTs = performance.now();
    let lastAnimMs = 0;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const o = orbitRef.current;
      const curRig = rigRef.current;
      if (o.autoRotate && !dragging) {
        o.targetYaw += dt * 0.55;
        o.dirty = true;
      }

      const isAnimated =
        !curRig.paused &&
        (curRig.action === 'walk' ||
          curRig.action === 'jump' ||
          curRig.action === 'clapFront' ||
          curRig.expression === 'falando');

      const animInterval = dragging ? 75 : 30;
      if (isAnimated && now - lastAnimMs >= animInterval) {
        lastAnimMs = now;
        applySoraLiveRig(curRig, now * 0.001);
        o.dirty = true;
      }

      const ease = 1 - Math.exp(-dt * 12);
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

        if (diff <= 0.0008 && !o.autoRotate && !isAnimated) {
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
      bodyGeo.dispose();
      eyeLGeo.dispose();
      eyeRGeo.dispose();
      lashesGeo.dispose();
      hairGeo.dispose();
      teeGeo.dispose();
      pantsGeo.dispose();
      flipGeo.dispose();
      shadowGeo.dispose();
      celMat.dispose();
      eyeLMat.dispose();
      eyeRMat.dispose();
      shadowMat.dispose();
      wireMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      rootRef.current = null;
      celMatRef.current = null;
      eyeLMatRef.current = null;
      eyeRMatRef.current = null;
      shadowMatRef.current = null;
      hairMeshRef.current = null;
      hairWireRef.current = null;
      hairGeoRef.current = null;
      clothesGroupRef.current = null;
      clothesWireGroupRef.current = null;
      bodyWireRef.current = null;
      bodyGeoRef.current = null;
      lashesGeoRef.current = null;
      teeGeoRef.current = null;
      eyeLMeshRef.current = null;
      eyeRMeshRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sora]);

  // Tema, acabamento e iluminação/sombra
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    }
    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const modeVal =
      styleMode === 'normal' ? 3.0 : styleMode === 'zonas' ? 2.0 : styleMode === 'argila' ? 1.0 : 0.0;
    if (celMatRef.current) {
      celMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      celMatRef.current.uniforms.uLightDir.value.set(Math.sin(rad) * 0.80, 0.52, Math.cos(rad) * 0.72).normalize();
      celMatRef.current.uniforms.uFillDir.value.set(-Math.sin(rad) * 0.6, 0.18, Math.cos(rad) * 0.5).normalize();
      celMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
      celMatRef.current.uniforms.uStyleMode.value = modeVal;
    }
    if (eyeLMatRef.current) eyeLMatRef.current.uniforms.uStyleMode.value = modeVal;
    if (eyeRMatRef.current) eyeRMatRef.current.uniforms.uStyleMode.value = modeVal;
    if (shadowMatRef.current) {
      shadowMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      shadowMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
    }
    orbitRef.current.dirty = true;
  }, [darkBg, styleMode, lighting.lightAngleDeg, lighting.shadowStrength]);

  useEffect(() => {
    if (hairMeshRef.current) hairMeshRef.current.visible = showHair;
    if (hairWireRef.current) hairWireRef.current.visible = showHair && showWireframe;
    if (clothesGroupRef.current) clothesGroupRef.current.visible = showOutfit;
    if (clothesWireGroupRef.current) clothesWireGroupRef.current.visible = showOutfit && showWireframe;
    if (bodyWireRef.current) bodyWireRef.current.visible = showWireframe;
    orbitRef.current.dirty = true;
  }, [showHair, showOutfit, showWireframe]);

  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    orbitRef.current.dirty = true;
  }, [autoRotate]);

  useEffect(() => {
    applySoraLiveRig(rig, rig.poseScrub * Math.PI * 2);
    orbitRef.current.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sora, rig]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
    />
  );
};
