import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  Maya3DMeshPart,
  buildMayaComplete3DCharacter,
} from '../engine/mayaContinuous3DBuilder';
import type {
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
  full: { tx: 0, ty: 582, tz: 0, dist: 2320 },
  face: { tx: 0, ty: 1028, tz: 0, dist: 520 },
  hands: { tx: 0, ty: 675, tz: 0, dist: 840 },
  feet: { tx: 0, ty: 138, tz: 12, dist: 560 },
};

const ANGLE_PRESETS: Record<
  UnifiedCameraAngle,
  { yaw: number; pitch: number }
> = {
  front: { yaw: 0, pitch: 0.03 },
  threeQuarter: { yaw: 0.48, pitch: 0.05 },
  profile: { yaw: Math.PI * 0.5, pitch: 0.03 },
  back: { yaw: Math.PI, pitch: 0.04 },
};

export interface MayaFrontPaintGPUStageProps {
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

interface DeformableMayaGeo {
  geo: THREE.BufferGeometry;
  restPos: Float32Array;
  posArray: Float32Array;
}

function buildBufferGeoFromPart(part: Maya3DMeshPart): DeformableMayaGeo {
  const posCopy = new Float32Array(part.positions);
  const restCopy = new Float32Array(part.positions);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posCopy, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(part.normals), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(part.colors, 3));
  geo.setAttribute('aAO', new THREE.BufferAttribute(part.ao, 1));
  geo.setAttribute('aRelief', new THREE.BufferAttribute(part.relief, 1));
  geo.setAttribute('aMatType', new THREE.BufferAttribute(part.materialType, 1));
  geo.setAttribute('aFlowDir', new THREE.BufferAttribute(part.flowDir, 2));
  geo.setAttribute('aSide', new THREE.BufferAttribute(part.sideFlag, 1));
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  return { geo, restPos: restCopy, posArray: posCopy };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Deforma a malha 3D contínua da Maya ao vivo para testar:
 * - Giro do pescoço (Yaw) e inclinação da cabeça (Pitch)
 * - Elevação dos braços (`armPose` 0..1)
 * - Poses & Movimentos (`walk`, `jump`, `sit`, `clapFront`, `armsUp`) com suporte a Pause + Scrub
 */
function deformMayaGeo(
  item: DeformableMayaGeo,
  rig: UnifiedRigState,
  tPhase: number
) {
  const { restPos, posArray, geo } = item;
  const act = rig.action;

  const headYawRad = rig.headYaw * 0.56;
  const headPitchRad = rig.headPitch * 0.36;
  const neckPivY = 930;
  const neckPivZ = -2;

  const walkSwing = act === 'walk' ? Math.sin(tPhase * 4.2) : 0;
  const jumpLift = act === 'jump' ? Math.max(0, Math.sin(tPhase * 3.6)) : 0;
  const isSit = act === 'sit';
  const isClap = act === 'clapFront';
  const isArmsUp = act === 'armsUp';

  const bodyLiftY = isSit ? -128 : jumpLift * 88 + (act === 'walk' ? Math.abs(walkSwing) * 8 : 0);

  for (let i = 0; i < restPos.length; i += 3) {
    let x = restPos[i];
    let y = restPos[i + 1];
    let z = restPos[i + 2];
    const rx = x;
    const ry = y;
    const ax = Math.abs(rx);
    const side = rx >= 0 ? 1 : -1;

    // 1. Rotação funcional de cabeça & pescoço (inclui cabelo acompanhando o crânio)
    if (ry > neckPivY && (Math.abs(headYawRad) > 0.001 || Math.abs(headPitchRad) > 0.001)) {
      const w = smoothstep(neckPivY, neckPivY + 46, ry);
      const yaw = headYawRad * w;
      const pitch = headPitchRad * w;
      let dy = y - neckPivY;
      let dz = z - neckPivZ;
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
      y = neckPivY + dy;
      z = neckPivZ + dz;
    }

    // 2. Articulação dos braços (ombro ~ X=±92, Y=882)
    const armMask =
      smoothstep(74, 108, ax) * smoothstep(935, 875, ry) * smoothstep(460, 520, ry);
    if (armMask > 0.001) {
      const shX = side * 92;
      const shY = 882;
      const shZ = -4;

      let abduc = rig.armPose * 1.85 * side * armMask;
      let pitchFwd = rig.armPose * 0.14 * armMask;
      let inward = 0;

      if (isArmsUp) {
        const pulse = 0.92 + 0.08 * Math.sin(tPhase * 2.4);
        abduc = side * 1.9 * pulse * armMask;
        pitchFwd = 0.16 * armMask;
      } else if (isClap) {
        const blend = 0.88 + 0.12 * Math.sin(tPhase * 3.0);
        pitchFwd = 1.12 * blend * armMask;
        abduc = -side * 0.35 * blend * armMask;
        inward = -side * 105 * smoothstep(870, 620, ry) * blend * armMask;
      } else if (act === 'walk') {
        pitchFwd += (side === 1 ? -walkSwing : walkSwing) * 0.36 * armMask;
      } else if (act === 'jump') {
        abduc = side * (0.2 + 1.35 * jumpLift) * armMask;
        pitchFwd = 0.22 * jumpLift * armMask;
      } else if (isSit) {
        pitchFwd = 0.36 * armMask;
      }

      if (Math.abs(abduc) > 0.001) {
        const ca = Math.cos(abduc);
        const sa = Math.sin(abduc);
        const dx = x - shX;
        const dy = y - shY;
        x = shX + dx * ca - dy * sa;
        y = shY + dx * sa + dy * ca;
      }
      if (Math.abs(pitchFwd) > 0.001) {
        const cp = Math.cos(pitchFwd);
        const sp = Math.sin(pitchFwd);
        const dy = y - shY;
        const dz = z - shZ;
        y = shY + dy * cp - dz * sp;
        z = shZ + dy * sp + dz * cp;
      }
      if (Math.abs(inward) > 0.001) {
        x += inward;
        z += Math.abs(inward) * 0.32;
      }
    }

    // 3. Articulação das pernas (quadril Y=565, joelho Y=335)
    if (ry < 565) {
      const legW = smoothstep(565, 505, ry);
      const kneeW = smoothstep(355, 295, ry);
      if (act === 'walk') {
        const swing = (side === 1 ? walkSwing : -walkSwing) * 0.36 * legW;
        const dy = y - 560;
        const dz = z;
        const cp = Math.cos(swing);
        const sp = Math.sin(swing);
        y = 560 + dy * cp - dz * sp;
        z = dy * sp + dz * cp;
      } else if (isSit) {
        const hipAngle = 1.25 * legW;
        let dy = y - 560;
        let dz = z;
        const cp = Math.cos(hipAngle);
        const sp = Math.sin(hipAngle);
        y = 560 + dy * cp - dz * sp;
        z = dy * sp + dz * cp;
        if (kneeW > 0.001) {
          const kAng = -1.25 * kneeW;
          const kPivY = 560 - 225 * Math.cos(hipAngle);
          const kPivZ = 225 * Math.sin(hipAngle);
          dy = y - kPivY;
          dz = z - kPivZ;
          const ck = Math.cos(kAng);
          const sk = Math.sin(kAng);
          y = kPivY + dy * ck - dz * sk;
          z = kPivZ + dy * sk + dz * ck;
        }
      } else if (act === 'jump' && jumpLift > 0.01) {
        const tuck = jumpLift * 0.42 * kneeW;
        const dy = y - 340;
        const dz = z;
        const ck = Math.cos(-tuck);
        const sk = Math.sin(-tuck);
        y = 340 + dy * ck - dz * sk;
        z = dy * sk + dz * ck;
      }
    }

    posArray[i] = x;
    posArray[i + 1] = y + bodyLiftY;
    posArray[i + 2] = z;
  }

  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  posAttr.needsUpdate = true;
}

export const MayaFrontPaintGPUStage: React.FC<MayaFrontPaintGPUStageProps> = ({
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

  const maya3D = useMemo(() => buildMayaComplete3DCharacter(), []);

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
  const skinMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const outfitHairMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hairGroupRef = useRef<THREE.Group | null>(null);
  const clothesGroupRef = useRef<THREE.Group | null>(null);
  const bodyWireRef = useRef<THREE.Mesh | null>(null);
  const hairWireGroupRef = useRef<THREE.Group | null>(null);
  const clothesWireGroupRef = useRef<THREE.Group | null>(null);
  const deformablesRef = useRef<DeformableMayaGeo[]>([]);

  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  useEffect(() => {
    const t =
      maya3D.bodyTriangles +
      (showHair ? maya3D.hairTriangles : 0) +
      (showOutfit ? maya3D.clothesTriangles : 0);
    onTriangleCountChangeRef.current?.(t);
  }, [maya3D, showHair, showOutfit]);

  useImperativeHandle(
    stageRef,
    () => ({
      selectAngle: (angle) => {
        const preset = ANGLE_PRESETS[angle];
        const cur = orbitRef.current.yaw;
        let delta = ((preset.yaw - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (delta < -Math.PI) delta += Math.PI * 2;
        orbitRef.current.targetYaw = cur + delta;
        orbitRef.current.targetPitch = preset.pitch;
        orbitRef.current.dirty = true;
      },
      selectFocus: (focus) => {
        const box = FOCUS_BOXES[focus];
        orbitRef.current.targetTx = box.tx;
        orbitRef.current.targetTy = box.ty;
        orbitRef.current.targetTz = box.tz;
        orbitRef.current.targetDist = box.dist;
        orbitRef.current.dirty = true;
      },
      zoomBy: (factor) => {
        orbitRef.current.targetDist = Math.max(240, Math.min(3600, orbitRef.current.targetDist * factor));
        orbitRef.current.dirty = true;
      },
      resetCamera: () => {
        const box = FOCUS_BOXES.full;
        const preset = ANGLE_PRESETS.threeQuarter;
        orbitRef.current.targetTx = box.tx;
        orbitRef.current.targetTy = box.ty;
        orbitRef.current.targetTz = box.tz;
        orbitRef.current.targetDist = box.dist;
        orbitRef.current.targetYaw = preset.yaw;
        orbitRef.current.targetPitch = preset.pitch;
        orbitRef.current.dirty = true;
      },
      exportPng: () => {
        const canvas = canvasElRef.current;
        if (!canvas) return;
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `maya_v1_procedural_${styleMode}.png`;
        a.click();
      },
    }),
    [styleMode]
  );

  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    orbitRef.current.dirty = true;
  }, [autoRotate]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(32, width / height, 10, 9000);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    const floorGeo = new THREE.PlaneGeometry(340, 260);
    const floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float r2 = dot(vUv, vUv);
          if (r2 > 1.0) discard;
          float a = exp(-r2 * 2.8) * (1.0 - smoothstep(0.55, 1.0, r2)) * 0.28;
          gl_FragColor = vec4(0.14, 0.10, 0.09, a);
        }
      `,
    });
    const floorShadow = new THREE.Mesh(floorGeo, floorMat);
    floorShadow.rotation.x = -Math.PI * 0.5;
    floorShadow.position.set(0, 54.2, 6);
    scene.add(floorShadow);

    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const initLightDir = new THREE.Vector3(Math.sin(rad) * 0.80, 0.42, Math.cos(rad) * 0.62).normalize();

    const bodyDef = buildBufferGeoFromPart(maya3D.body);
    const allDeformables: DeformableMayaGeo[] = [bodyDef];

    const skinMat = new THREE.ShaderMaterial({
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: initLightDir.clone() },
        uShadowStrength: { value: lighting.shadowStrength },
        uStyleMode: { value: 0.0 },
        uSmile: { value: rig.smile },
        uMouthOpen: { value: rig.mouthOpen },
        uBlink: { value: rig.blink },
        uEyeGazeX: { value: rig.eyeGazeX },
      },
      vertexShader: /* glsl */ `
        attribute float aAO;
        attribute float aRelief;
        attribute float aSide;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vAO;
        varying float vRelief;
        varying float vSide;
        varying vec3 vWorldPos;
        varying vec3 vRestPos;
        void main() {
          vNormal = normalize(normal);
          vColor = color;
          vAO = aAO;
          vRelief = aRelief;
          vSide = aSide;
          vWorldPos = position;
          vRestPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform float uShadowStrength;
        uniform float uStyleMode;
        uniform float uSmile;
        uniform float uMouthOpen;
        uniform float uBlink;
        uniform float uEyeGazeX;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vAO;
        varying float vRelief;
        varying float vSide;
        varying vec3 vWorldPos;
        varying vec3 vRestPos;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
            mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float freckleDot(vec2 p, vec2 c, float r) {
          float d = length(p - c) / r;
          return exp(-d * d * 1.45);
        }

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(uLightDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndl = dot(N, L);
          float wrapLight = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);

          if (uStyleMode > 2.5) {
            gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
            #include <colorspace_fragment>
            return;
          }
          if (uStyleMode > 1.5) {
            vec3 zCol = vWorldPos.y > 955.0 ? vec3(0.94, 0.58, 0.42) : vec3(0.88, 0.46, 0.64);
            float zShade = mix(1.06, 0.48, clamp((1.0 - smoothstep(0.10, 0.90, wrapLight)) * uShadowStrength, 0.0, 1.0));
            gl_FragColor = vec4(zCol * zShade, 1.0);
            #include <colorspace_fragment>
            return;
          }
          if (uStyleMode > 0.5) {
            vec3 clay = vec3(0.76, 0.71, 0.66);
            float shade = mix(1.12, 0.36, clamp((1.0 - smoothstep(0.08, 0.90, wrapLight)) * uShadowStrength, 0.0, 1.0));
            float rimC = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.18;
            gl_FragColor = vec4(clay * shade + vec3(0.95, 0.92, 0.88) * rimC, 1.0);
            #include <colorspace_fragment>
            return;
          }

          vec2 xy = vRestPos.xy;
          float ax = abs(xy.x);
          vec3 baseCol = vColor;
          float localAO = vAO;
          float isEyeGlow = 0.0;

          float frontFaceMask = smoothstep(0.15, 0.55, vSide) * smoothstep(0.04, 0.28, N.z);
          if (frontFaceMask > 0.02 && xy.y > 966.0 && xy.y < 1072.0 && ax < 48.0) {
            float fMask = 0.0;
            fMask += freckleDot(xy, vec2(-3.5, 1016.2), 0.95) * 0.9;
            fMask += freckleDot(xy, vec2(2.1, 1015.3), 0.95) * 0.9;
            fMask += freckleDot(xy, vec2(-18.2, 1013.4), 1.15);
            fMask += freckleDot(xy, vec2(-25.8, 1012.0), 1.10);
            fMask += freckleDot(xy, vec2(18.8, 1014.1), 1.15);
            fMask += freckleDot(xy, vec2(26.5, 1011.6), 1.10);
            vec3 freckleCol = vec3(0.42, 0.12, 0.055);
            baseCol = mix(baseCol, freckleCol, clamp(fMask * 0.38, 0.0, 0.48) * frontFaceMask);

            float dNostril = length(vec2((ax - 4.8) / 2.0, (xy.y - 1006.2) / 1.15));
            localAO += exp(-dNostril * dNostril * 1.4) * 0.56 * frontFaceMask;

            // Boca animada com uSmile e uMouthOpen!
            float lx = xy.x / (13.8 + max(0.0, uSmile) * 2.4);
            if (abs(lx) < 1.15 && xy.y > 974.0 && xy.y < 998.0) {
              float smileLift = uSmile * 3.2 * lx * lx;
              float openHalf = uMouthOpen * 3.6 * smoothstep(1.0, 0.2, abs(lx));
              float cupid = 992.2 + smileLift * 0.5 - abs(lx) * 3.4 + exp(-pow((abs(lx) - 0.22) / 0.16, 2.0)) * 1.65;
              float mouthSeam = 987.4 + smileLift + lx * lx * 1.1;
              float upperInner = mouthSeam + openHalf * 0.45;
              float lowerInner = mouthSeam - openHalf * 0.85;
              float lowerEdge = 981.5 + smileLift * 0.6 - openHalf * 0.75 + lx * lx * 4.8;

              vec3 lipUpperCol = vec3(0.46, 0.095, 0.09);
              vec3 lipLowerCol = vec3(0.66, 0.165, 0.14);
              vec3 mouthCavCol = vec3(0.14, 0.025, 0.032);

              if (xy.y <= cupid + 0.8 && xy.y >= upperInner - 0.3) {
                float w = smoothstep(1.06, 0.86, abs(lx)) * smoothstep(cupid + 0.7, cupid - 0.8, xy.y);
                baseCol = mix(baseCol, lipUpperCol, w * 0.86 * frontFaceMask);
              }
              if (openHalf > 0.25 && xy.y < upperInner && xy.y > lowerInner && abs(lx) < 0.92) {
                float cw = smoothstep(0.92, 0.72, abs(lx));
                baseCol = mix(baseCol, mouthCavCol, cw * 0.94 * frontFaceMask);
                if (xy.y > upperInner - 1.3 && abs(lx) < 0.65) {
                  baseCol = mix(baseCol, vec3(0.95, 0.93, 0.90), cw * 0.82 * frontFaceMask);
                }
              }
              if (xy.y < lowerInner + 0.2 && xy.y >= lowerEdge - 0.8) {
                float w = smoothstep(1.02, 0.82, abs(lx)) * smoothstep(lowerEdge - 0.6, lowerEdge + 1.0, xy.y);
                baseCol = mix(baseCol, lipLowerCol, w * 0.88 * frontFaceMask);
              }
              float seamDist = abs(xy.y - mouthSeam);
              if (openHalf <= 0.25 && seamDist < 1.35 && abs(lx) < 1.05) {
                float sw = (1.0 - seamDist / 1.35) * smoothstep(1.05, 0.84, abs(lx));
                baseCol = mix(baseCol, mouthCavCol, sw * 0.80 * frontFaceMask);
                localAO += sw * 0.36 * frontFaceMask;
              }
            }

            // Olhos esmeralda com Piscar (uBlink), Olhar (uEyeGazeX) e Micro-expressão Duchenne (uSmile)
            float side = xy.x >= 0.0 ? 1.0 : -1.0;
            float ex = side * 20.5;
            float ey = 1035.5;
            float uEye = ((xy.x - ex) * side) / 10.8;
            float tiltY = uEye * 1.45;
            if (abs(uEye) < 1.28 && abs(xy.y - ey) < 12.0) {
              float cArc = cos(clamp(uEye, -1.0, 1.0) * 1.5707963);
              float upperLid = ey + tiltY + cArc * (4.5 * (1.0 - uBlink * 0.92));
              float lowerLid = ey + tiltY - cArc * (3.3 * (1.0 - max(0.0, uSmile) * 0.34));

              if (abs(uEye) < 1.0 && xy.y < upperLid && xy.y > lowerLid) {
                float lidTopMask = smoothstep(ey + 1.1, upperLid, xy.y);
                vec3 eyeCol = mix(vec3(0.94, 0.90, 0.86), vec3(0.42, 0.36, 0.40), lidTopMask * 0.46);
                vec2 dIris = vec2((xy.x - (ex + uEyeGazeX * 3.0)) / 5.0, (xy.y - (ey + 0.25)) / 4.65);
                float rI = length(dIris);
                if (rI < 1.08) {
                  float ang = atan(dIris.y, dIris.x);
                  float irisFiber = 0.88 + 0.12 * sin(ang * 18.0 + valueNoise(dIris * 6.0) * 3.0);
                  vec3 limbal = vec3(0.010, 0.055, 0.030);
                  vec3 emerald = vec3(0.022, 0.25, 0.10) * irisFiber;
                  vec3 jade = vec3(0.09, 0.60, 0.25) * irisFiber;
                  vec3 amber = vec3(0.84, 0.34, 0.025);
                  vec3 pupilCol = vec3(0.008, 0.014, 0.012);
                  vec3 irisCol = mix(emerald, jade, smoothstep(0.2, -0.75, dIris.y) * 0.85);
                  float amberRing = smoothstep(0.62, 0.48, rI) * smoothstep(0.30, 0.40, rI);
                  irisCol = mix(irisCol, amber, amberRing * 0.92);
                  irisCol = mix(irisCol, limbal, smoothstep(0.80, 0.96, rI));
                  irisCol = mix(irisCol, pupilCol, smoothstep(0.38, 0.31, rI));
                  float irisAlpha = smoothstep(1.06, 0.92, rI);
                  eyeCol = mix(eyeCol, irisCol, irisAlpha);
                }
                float c1 = smoothstep(1.30, 0.32, length(xy - vec2(ex + uEyeGazeX * 2.5 - 1.6, ey + 1.50)));
                eyeCol = mix(eyeCol, vec3(1.0, 0.99, 0.95), clamp(c1, 0.0, 1.0));
                float eyeEdge = smoothstep(1.0, 0.88, abs(uEye)) *
                                smoothstep(upperLid, upperLid - 0.65, xy.y) *
                                smoothstep(lowerLid, lowerLid + 0.65, xy.y) * frontFaceMask;
                baseCol = mix(baseCol, eyeCol, eyeEdge);
                isEyeGlow = eyeEdge;
                localAO *= (1.0 - eyeEdge * 0.85);
              }

              float lashDist = abs(xy.y - (upperLid + 0.55));
              float lashThick = uEye > 0.15 ? 1.85 : 1.35;
              if (uEye > -1.02 && uEye < 1.18 && lashDist < lashThick) {
                float lw = smoothstep(lashThick, 0.25, lashDist) *
                           smoothstep(-1.02, -0.78, uEye) *
                           smoothstep(1.18, 0.92, uEye) * frontFaceMask;
                baseCol = mix(baseCol, vec3(0.030, 0.014, 0.013), lw * 0.92);
              }
            }

            float uBrow = ((xy.x - ex) * side) / 12.6;
            if (uBrow > -0.95 && uBrow < 1.22) {
              float browArchY = ey + 14.0 + max(0.0, uSmile) * 1.4 + sin(clamp((uBrow + 0.95) / 2.15, 0.0, 1.0) * 2.89) * 4.1;
              float browHalfH = uBrow < 0.45 ? 1.90 : mix(1.90, 0.62, clamp((uBrow - 0.45) / 0.75, 0.0, 1.0));
              float dBrow = abs(xy.y - browArchY);
              if (dBrow < browHalfH * 1.45) {
                float bw = smoothstep(browHalfH * 1.45, browHalfH * 0.3, dBrow) *
                           smoothstep(-0.95, -0.72, uBrow) *
                           smoothstep(1.22, 0.92, uBrow) * frontFaceMask;
                vec3 browCol = mix(vec3(0.24, 0.042, 0.012), vec3(0.45, 0.085, 0.022), clamp((uBrow + 0.8) / 2.0, 0.0, 1.0));
                baseCol = mix(baseCol, browCol, bw * 0.88);
              }
            }
          }

          vec2 pCoord = vec2(vWorldPos.x * 0.14 + vWorldPos.z * 0.14, vWorldPos.y * 0.14);
          float strokeTex = valueNoise(pCoord) * 0.65 + valueNoise(pCoord * 2.4 + 4.1) * 0.35;
          float brushDelta = (strokeTex - 0.5) * 0.060 * (1.0 - isEyeGlow * 0.85);

          float ndlRaw = dot(N, L) + brushDelta * 0.45;
          float keyLight = smoothstep(-0.22, 0.82, ndlRaw);
          float terminator = exp(-pow((ndlRaw - 0.06) / 0.30, 2.0)) * 0.42 * uShadowStrength * (1.0 - isEyeGlow);
          float shadeAmt = clamp((1.0 - keyLight) * 0.74 * uShadowStrength + localAO * 0.52 * uShadowStrength, 0.0, 0.88);
          shadeAmt *= (1.0 - isEyeGlow * 0.75);

          vec3 fillDir = normalize(vec3(-L.x * 0.85, 0.25, -L.z * 0.85));
          float fillLight = pow(max(dot(N, fillDir), 0.0), 1.8) * 0.28 * (1.0 - isEyeGlow);
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8) * 0.18 * (1.0 - isEyeGlow);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 28.0) * (1.0 - localAO * 0.80) * 0.16 * (1.0 - isEyeGlow);

          vec3 shadowTint = baseCol * vec3(0.45, 0.30, 0.34);
          vec3 warmTermCol = baseCol * vec3(1.04, 0.64, 0.52);
          vec3 warmLitCol = baseCol * vec3(1.13, 1.08, 1.03);

          vec3 col = mix(warmLitCol, shadowTint, shadeAmt);
          col = mix(col, warmTermCol, terminator * (1.0 - localAO * 0.45));
          col += baseCol * vec3(0.84, 0.72, 0.68) * fillLight;
          col += vec3(1.0, 0.90, 0.82) * rim;
          col += vec3(1.0, 0.95, 0.88) * spec;
          col *= (1.0 + brushDelta * 0.50);

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    skinMatRef.current = skinMat;

    const bodyMesh = new THREE.Mesh(bodyDef.geo, skinMat);
    bodyMesh.frustumCulled = false;
    scene.add(bodyMesh);

    const outfitHairMat = new THREE.ShaderMaterial({
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: initLightDir.clone() },
        uShadowStrength: { value: lighting.shadowStrength },
        uStyleMode: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aAO;
        attribute float aRelief;
        attribute float aMatType;
        attribute vec2 aFlowDir;
        attribute float aSide;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vAO;
        varying float vRelief;
        varying float vMatType;
        varying vec2 vFlowDir;
        varying float vSide;
        varying vec3 vWorldPos;
        void main() {
          vNormal = normalize(normal);
          vColor = color;
          vAO = aAO;
          vRelief = aRelief;
          vMatType = aMatType;
          vFlowDir = aFlowDir;
          vSide = aSide;
          vWorldPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform float uShadowStrength;
        uniform float uStyleMode;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vAO;
        varying float vRelief;
        varying float vMatType;
        varying vec2 vFlowDir;
        varying float vSide;
        varying vec3 vWorldPos;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
            mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(uLightDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 H = normalize(L + V);
          float wrapLight = clamp((dot(N, L) + 0.45) / 1.45, 0.0, 1.0);

          if (uStyleMode > 2.5) {
            gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
            #include <colorspace_fragment>
            return;
          }
          if (uStyleMode > 1.5) {
            float isHairZ = smoothstep(2.5, 2.9, vMatType);
            vec3 zCol = mix(vec3(0.22, 0.72, 0.90), vec3(0.62, 0.36, 0.88), isHairZ);
            float zShade = mix(1.06, 0.48, clamp((1.0 - smoothstep(0.10, 0.90, wrapLight)) * uShadowStrength, 0.0, 1.0));
            gl_FragColor = vec4(zCol * zShade, 1.0);
            #include <colorspace_fragment>
            return;
          }
          if (uStyleMode > 0.5) {
            vec3 clay = vec3(0.76, 0.71, 0.66);
            float shade = mix(1.12, 0.36, clamp((1.0 - smoothstep(0.08, 0.90, wrapLight)) * uShadowStrength, 0.0, 1.0));
            float rimC = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.18;
            gl_FragColor = vec4(clay * shade + vec3(0.95, 0.92, 0.88) * rimC, 1.0);
            #include <colorspace_fragment>
            return;
          }

          vec3 baseCol = vColor;
          float localAO = vAO;
          float matId = vMatType;

          vec2 fDir = normalize(vFlowDir + vec2(0.0001, 0.0001));
          vec2 p3 = vec2(vWorldPos.x * 0.22 + vWorldPos.z * 0.22, vWorldPos.y * 0.22);
          float clothTex = (valueNoise(p3) * 0.55 + valueNoise(p3 * 3.0) * 0.45) - 0.5;
          vec2 hairWaveUV = vec2((vWorldPos.x + vWorldPos.z * 0.55) * 0.18 + sin(vWorldPos.y * 0.032) * 1.8, vWorldPos.y * 0.024);
          float hairPaint = (valueNoise(hairWaveUV) * 0.65 + valueNoise(hairWaveUV * 2.0 + 3.7) * 0.35) - 0.5;

          float isHair = smoothstep(2.5, 2.9, matId);
          float isMetal = smoothstep(1.5, 1.9, matId) * (1.0 - isHair);
          float isLeather = smoothstep(0.5, 0.9, matId) * (1.0 - smoothstep(1.5, 1.9, matId));

          float brushDelta = mix(clothTex * 0.11, hairPaint * 0.18, isHair);
          float ndlRaw = dot(N, L) + brushDelta * 0.40;
          float keyLight = smoothstep(-0.22, 0.84, ndlRaw);
          float shadeAmt = clamp((1.0 - keyLight) * 0.72 * uShadowStrength + localAO * 0.56 * uShadowStrength, 0.0, 0.88);

          vec3 shadowMult = mix(vec3(0.38, 0.36, 0.42), vec3(0.40, 0.16, 0.10), isHair);
          shadowMult = mix(shadowMult, vec3(0.32, 0.22, 0.19), isLeather);
          shadowMult = mix(shadowMult, vec3(0.34, 0.25, 0.16), isMetal);

          vec3 litMult = mix(vec3(1.14, 1.11, 1.06), vec3(1.24, 1.10, 0.94), isHair);
          litMult = mix(litMult, vec3(1.30, 1.22, 1.04), isMetal);

          vec3 col = mix(baseCol * litMult, baseCol * shadowMult, shadeAmt);
          float termBand = exp(-pow((ndlRaw - 0.06) / 0.30, 2.0)) * (1.0 - localAO * 0.5);
          vec3 termCol = mix(baseCol * vec3(1.06, 0.88, 0.72), vec3(0.95, 0.34, 0.05), isHair);
          col = mix(col, termCol, termBand * mix(0.18, 0.34, isHair) * uShadowStrength);

          vec3 T3 = normalize(vec3(fDir.x, fDir.y, 0.18));
          float th = dot(T3, H);
          float hairAniso = pow(sqrt(max(0.0, 1.0 - th * th)), 18.0) * max(0.0, dot(N, L) + 0.35) * (1.0 - localAO * 0.72);
          float hairRim = pow(1.0 - max(dot(N, V), 0.0), 2.3) * (0.45 + 0.55 * max(0.0, dot(N, L) + 0.4)) * (1.0 - localAO * 0.60);
          float clothSpec = pow(max(dot(N, H), 0.0), 16.0) * (1.0 - localAO * 0.8) * 0.08;
          float leatherSpec = pow(max(dot(N, H), 0.0), 32.0) * (1.0 - localAO * 0.72) * 0.36;
          float metalSpec = pow(max(dot(N, H), 0.0), 42.0) * 0.82 + pow(max(dot(N, H), 0.0), 10.0) * 0.26;

          col += vec3(1.0, 0.84, 0.52) * (hairAniso * 0.28 + hairRim * 0.38) * isHair;
          col += vec3(1.0, 0.96, 0.90) * clothSpec * (1.0 - isHair - isLeather - isMetal);
          col += vec3(1.0, 0.92, 0.82) * leatherSpec * isLeather;
          col += vec3(1.0, 0.94, 0.76) * metalSpec * isMetal;

          vec3 fillDir = normalize(vec3(-L.x * 0.85, 0.28, -L.z * 0.85));
          float fill = pow(max(dot(N, fillDir), 0.0), 1.9) * 0.26;
          col += baseCol * mix(vec3(0.76, 0.78, 0.84), vec3(0.95, 0.62, 0.38), isHair) * fill;
          col *= (1.0 + brushDelta * mix(0.60, 0.95, isHair));

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    outfitHairMatRef.current = outfitHairMat;

    const hairGroup = new THREE.Group();
    const clothesGroup = new THREE.Group();
    const hairWireGroup = new THREE.Group();
    const clothesWireGroup = new THREE.Group();

    const wireMat = new THREE.MeshBasicMaterial({
      color: darkBg ? 0x38bdf8 : 0x0f172a,
      wireframe: true,
      transparent: true,
      opacity: 0.20,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const bodyWire = new THREE.Mesh(bodyDef.geo, wireMat);
    bodyWire.visible = showWireframe;
    bodyWire.frustumCulled = false;
    scene.add(bodyWire);
    bodyWireRef.current = bodyWire;

    for (const part of maya3D.hairParts) {
      const def = buildBufferGeoFromPart(part);
      allDeformables.push(def);
      const mesh = new THREE.Mesh(def.geo, outfitHairMat);
      mesh.frustumCulled = false;
      hairGroup.add(mesh);

      const wMesh = new THREE.Mesh(def.geo, wireMat);
      wMesh.frustumCulled = false;
      hairWireGroup.add(wMesh);
    }

    for (const part of maya3D.clothesParts) {
      const def = buildBufferGeoFromPart(part);
      allDeformables.push(def);
      const mesh = new THREE.Mesh(def.geo, outfitHairMat);
      mesh.frustumCulled = false;
      clothesGroup.add(mesh);

      const wMesh = new THREE.Mesh(def.geo, wireMat);
      wMesh.frustumCulled = false;
      clothesWireGroup.add(wMesh);
    }

    deformablesRef.current = allDeformables;

    hairGroup.visible = showHair;
    clothesGroup.visible = showOutfit;
    hairWireGroup.visible = showWireframe && showHair;
    clothesWireGroup.visible = showWireframe && showOutfit;

    scene.add(hairGroup);
    scene.add(clothesGroup);
    scene.add(hairWireGroup);
    scene.add(clothesWireGroup);

    hairGroupRef.current = hairGroup;
    clothesGroupRef.current = clothesGroup;
    hairWireGroupRef.current = hairWireGroup;
    clothesWireGroupRef.current = clothesWireGroup;

    let dragMode: 'none' | 'orbit' | 'pan' = 'none';
    let lastX = 0;
    let lastY = 0;

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2 || e.shiftKey) dragMode = 'pan';
      else if (e.button === 0) dragMode = 'orbit';
      else return;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragMode === 'none') return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const o = orbitRef.current;
      if (dragMode === 'orbit') {
        o.targetYaw -= dx * 0.0085;
        o.targetPitch = Math.max(-0.52, Math.min(0.66, o.targetPitch + dy * 0.0065));
        o.yaw = o.targetYaw;
        o.pitch = o.targetPitch;
      } else if (dragMode === 'pan') {
        const scale = o.dist * 0.00075;
        o.targetTx -= dx * scale * Math.cos(o.yaw);
        o.targetTz += dx * scale * Math.sin(o.yaw);
        o.targetTy = Math.max(80, Math.min(1150, o.targetTy + dy * scale));
        o.tx = o.targetTx;
        o.ty = o.targetTy;
        o.tz = o.targetTz;
      }
      o.dirty = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      dragMode = 'none';
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.11 : 0.90;
      orbitRef.current.targetDist = Math.max(240, Math.min(3600, orbitRef.current.targetDist * factor));
      orbitRef.current.dirty = true;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('contextmenu', onContextMenu);
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      orbitRef.current.dirty = true;
    });
    ro.observe(container);

    let rafId = 0;
    let lastAnimMs = 0;
    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const o = orbitRef.current;
      const curRig = rigRef.current;

      if (o.autoRotate && dragMode === 'none') {
        o.targetYaw += 0.012;
        o.yaw = o.targetYaw;
        o.dirty = true;
      }

      const isAnimated =
        !curRig.paused &&
        (curRig.action === 'walk' ||
          curRig.action === 'jump' ||
          curRig.action === 'armsUp' ||
          curRig.action === 'clapFront' ||
          curRig.expression === 'falando');

      const animInterval = dragMode !== 'none' ? 75 : 32;
      if (isAnimated && nowMs - lastAnimMs >= animInterval) {
        lastAnimMs = nowMs;
        const tSec = nowMs * 0.001;
        for (let i = 0; i < deformablesRef.current.length; i++) {
          deformMayaGeo(deformablesRef.current[i], curRig, tSec);
        }
        if (skinMatRef.current) {
          skinMatRef.current.uniforms.uMouthOpen.value =
            curRig.expression === 'falando'
              ? 0.22 + 0.58 * Math.max(0, Math.sin(tSec * 10.5))
              : curRig.mouthOpen;
        }
        o.dirty = true;
      }

      const dyaw = o.targetYaw - o.yaw;
      const dpitch = o.targetPitch - o.pitch;
      const ddist = o.targetDist - o.dist;
      const dtx = o.targetTx - o.tx;
      const dty = o.targetTy - o.ty;
      const dtz = o.targetTz - o.tz;

      const moving =
        Math.abs(dyaw) > 0.001 ||
        Math.abs(dpitch) > 0.001 ||
        Math.abs(ddist) > 0.5 ||
        Math.abs(dtx) > 0.2 ||
        Math.abs(dty) > 0.2 ||
        Math.abs(dtz) > 0.2;

      if (!o.dirty && !moving) return;

      if (moving) {
        o.yaw += dyaw * 0.24;
        o.pitch += dpitch * 0.24;
        o.dist += ddist * 0.24;
        o.tx += dtx * 0.24;
        o.ty += dty * 0.24;
        o.tz += dtz * 0.24;
      } else {
        o.yaw = o.targetYaw;
        o.pitch = o.targetPitch;
        o.dist = o.targetDist;
        o.tx = o.targetTx;
        o.ty = o.targetTy;
        o.tz = o.targetTz;
        o.dirty = false;
      }

      const cosP = Math.cos(o.pitch);
      camera.position.set(
        o.tx + o.dist * Math.sin(o.yaw) * cosP,
        o.ty + o.dist * Math.sin(o.pitch),
        o.tz + o.dist * Math.cos(o.yaw) * cosP
      );
      camera.lookAt(o.tx, o.ty, o.tz);
      renderer.render(scene, camera);
    };

    orbitRef.current.dirty = true;
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('contextmenu', onContextMenu);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      floorGeo.dispose();
      floorMat.dispose();
      for (const item of allDeformables) item.geo.dispose();
      skinMat.dispose();
      outfitHairMat.dispose();
      wireMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      skinMatRef.current = null;
      outfitHairMatRef.current = null;
      hairGroupRef.current = null;
      clothesGroupRef.current = null;
      bodyWireRef.current = null;
      hairWireGroupRef.current = null;
      clothesWireGroupRef.current = null;
      deformablesRef.current = [];
      canvasElRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maya3D]);

  // Tema, acabamento, luz & sombra, visibilidade
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    }
    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const lx = Math.sin(rad) * 0.80;
    const ly = 0.42;
    const lz = Math.cos(rad) * 0.62;
    const modeVal =
      styleMode === 'normal' ? 3.0 : styleMode === 'zonas' ? 2.0 : styleMode === 'argila' ? 1.0 : 0.0;

    if (skinMatRef.current) {
      skinMatRef.current.uniforms.uLightDir.value.set(lx, ly, lz).normalize();
      skinMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
      skinMatRef.current.uniforms.uStyleMode.value = modeVal;
    }
    if (outfitHairMatRef.current) {
      outfitHairMatRef.current.uniforms.uLightDir.value.set(lx, ly, lz).normalize();
      outfitHairMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
      outfitHairMatRef.current.uniforms.uStyleMode.value = modeVal;
    }
    if (hairGroupRef.current) hairGroupRef.current.visible = showHair;
    if (clothesGroupRef.current) clothesGroupRef.current.visible = showOutfit;
    if (bodyWireRef.current) {
      bodyWireRef.current.visible = showWireframe;
      (bodyWireRef.current.material as THREE.MeshBasicMaterial).color.setHex(
        darkBg ? 0x38bdf8 : 0x0f172a
      );
    }
    if (hairWireGroupRef.current) hairWireGroupRef.current.visible = showWireframe && showHair;
    if (clothesWireGroupRef.current) clothesWireGroupRef.current.visible = showWireframe && showOutfit;
    orbitRef.current.dirty = true;
  }, [darkBg, styleMode, lighting.lightAngleDeg, lighting.shadowStrength, showHair, showOutfit, showWireframe]);

  // Rig & poses ao vivo
  useEffect(() => {
    const tPhase = rig.poseScrub * Math.PI * 2;
    for (let i = 0; i < deformablesRef.current.length; i++) {
      deformMayaGeo(deformablesRef.current[i], rig, tPhase);
    }
    if (skinMatRef.current) {
      skinMatRef.current.uniforms.uSmile.value = rig.smile;
      skinMatRef.current.uniforms.uMouthOpen.value = rig.mouthOpen;
      skinMatRef.current.uniforms.uBlink.value = rig.blink;
      skinMatRef.current.uniforms.uEyeGazeX.value = rig.eyeGazeX;
    }
    orbitRef.current.dirty = true;
  }, [rig]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
    />
  );
};
