import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Grid,
  Moon,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  Maya3DMeshPart,
  buildMayaComplete3DCharacter,
} from '../engine/mayaContinuous3DBuilder';
import { MAYA_RUIVA_PROMPT_TEXT } from '../engine/mayaRedheadMotor0';

export type Maya3DFocusId = 'full' | 'face' | 'torso' | 'hips' | 'boots';
export type Maya3DAngleId = 'front' | 'threeQuarter' | 'profile' | 'back';

const FOCUS_BOXES: Record<
  Maya3DFocusId,
  { label: string; tx: number; ty: number; tz: number; dist: number }
> = {
  full: { label: 'Completa', tx: 0, ty: 582, tz: 0, dist: 2320 },
  face: { label: 'Rosto & Cabelo', tx: 0, ty: 1028, tz: 0, dist: 520 },
  torso: { label: 'Jaqueta & Regata', tx: 0, ty: 815, tz: 0, dist: 740 },
  hips: { label: 'Cinto & Cargo', tx: 0, ty: 555, tz: 0, dist: 820 },
  boots: { label: 'Botas', tx: 0, ty: 138, tz: 12, dist: 560 },
};

const ANGLE_PRESETS: Record<
  Maya3DAngleId,
  { label: string; yaw: number; pitch: number }
> = {
  front: { label: '0° Frente', yaw: 0, pitch: 0.03 },
  threeQuarter: { label: '3/4', yaw: 0.48, pitch: 0.05 },
  profile: { label: '90° Perfil', yaw: Math.PI * 0.5, pitch: 0.03 },
  back: { label: '180° Costas', yaw: Math.PI, pitch: 0.04 },
};

export interface MayaFrontPaintGPUStageProps {
  darkBg: boolean;
  onToggleDarkBg: () => void;
  onSwitchToBasketball?: () => void;
  onSwitchToSora?: () => void;
  onSwitchToIndigo360: () => void;
  onCloseToStudio: () => void;
}

function buildBufferGeoFromPart(part: Maya3DMeshPart): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(part.colors, 3));
  geo.setAttribute('aAO', new THREE.BufferAttribute(part.ao, 1));
  geo.setAttribute('aRelief', new THREE.BufferAttribute(part.relief, 1));
  geo.setAttribute('aMatType', new THREE.BufferAttribute(part.materialType, 1));
  geo.setAttribute('aFlowDir', new THREE.BufferAttribute(part.flowDir, 2));
  geo.setAttribute('aSide', new THREE.BufferAttribute(part.sideFlag, 1));
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  return geo;
}

export const MayaFrontPaintGPUStage: React.FC<MayaFrontPaintGPUStageProps> = ({
  darkBg,
  onToggleDarkBg,
  onSwitchToBasketball,
  onSwitchToSora,
  onSwitchToIndigo360,
  onCloseToStudio,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const [focusId, setFocusId] = useState<Maya3DFocusId>('full');
  const [angleId, setAngleId] = useState<Maya3DAngleId | 'custom'>('threeQuarter');
  const [autoRotate, setAutoRotate] = useState(false);
  const [lightAngleDeg, setLightAngleDeg] = useState<number>(-40);
  const [shadowStrength, setShadowStrength] = useState<number>(1.12);
  const [showHair, setShowHair] = useState(true);
  const [showClothes, setShowClothes] = useState(true);
  const [showWireframe, setShowWireframe] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const maya3D = useMemo(() => buildMayaComplete3DCharacter(), []);

  // Câmera Perspectiva 3D 360° em órbita suave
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

  const sceneRef = useRef<THREE.Scene | null>(null);
  const skinMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const outfitHairMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hairGroupRef = useRef<THREE.Group | null>(null);
  const clothesGroupRef = useRef<THREE.Group | null>(null);
  const bodyWireRef = useRef<THREE.Mesh | null>(null);
  const hairWireGroupRef = useRef<THREE.Group | null>(null);
  const clothesWireGroupRef = useRef<THREE.Group | null>(null);

  const applyFocus = (id: Maya3DFocusId) => {
    setFocusId(id);
    const box = FOCUS_BOXES[id];
    orbitRef.current.targetTx = box.tx;
    orbitRef.current.targetTy = box.ty;
    orbitRef.current.targetTz = box.tz;
    orbitRef.current.targetDist = box.dist;
    orbitRef.current.dirty = true;
  };

  const applyAngle = (id: Maya3DAngleId) => {
    setAutoRotate(false);
    orbitRef.current.autoRotate = false;
    setAngleId(id);
    const preset = ANGLE_PRESETS[id];
    // Escolhe o caminho angular mais curto ao redor de 2*PI
    const cur = orbitRef.current.yaw;
    let delta = ((preset.yaw - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (delta < -Math.PI) delta += Math.PI * 2;
    orbitRef.current.targetYaw = cur + delta;
    orbitRef.current.targetPitch = preset.pitch;
    orbitRef.current.dirty = true;
  };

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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    // Sombra radial suave horizontal no piso 3D (ancora os coturnos no chão em 360°!)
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

    const rad = (lightAngleDeg * Math.PI) / 180;
    const initLightDir = new THREE.Vector3(Math.sin(rad) * 0.80, 0.42, Math.cos(rad) * 0.62).normalize();

    // =========================================================================
    // 1. CORPO ANATÔMICO 3D ESTANQUE (FRENTE + COSTAS + ROSTO MASCARADO À FRENTE!)
    // =========================================================================
    const bodyGeo = buildBufferGeoFromPart(maya3D.body);

    const skinMat = new THREE.ShaderMaterial({
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: initLightDir.clone() },
        uShadowStrength: { value: shadowStrength },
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
        void main() {
          vNormal = normalize(normal);
          vColor = color;
          vAO = aAO;
          vRelief = aRelief;
          vSide = aSide;
          vWorldPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform float uShadowStrength;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vAO;
        varying float vRelief;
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

        float freckleDot(vec2 p, vec2 c, float r) {
          float d = length(p - c) / r;
          return exp(-d * d * 1.45);
        }

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(uLightDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec2 xy = vWorldPos.xy;
          float ax = abs(xy.x);

          vec3 baseCol = vColor;
          float localAO = vAO;
          float isEyeGlow = 0.0;

          // Detalhes faciais estritamente na FACE FRONTAL (nunca vazam p/ a nuca!)
          float frontFaceMask = smoothstep(0.15, 0.55, vSide) * smoothstep(0.04, 0.28, N.z);
          if (frontFaceMask > 0.02 && xy.y > 966.0 && xy.y < 1072.0 && ax < 48.0) {
            float fMask = 0.0;
            fMask += freckleDot(xy, vec2(-3.5, 1016.2), 0.95) * 0.9;
            fMask += freckleDot(xy, vec2(-0.8, 1018.4), 0.85) * 0.8;
            fMask += freckleDot(xy, vec2(2.1, 1015.3), 0.95) * 0.9;
            fMask += freckleDot(xy, vec2(4.4, 1017.2), 0.85) * 0.8;
            fMask += freckleDot(xy, vec2(0.4, 1013.2), 0.80) * 0.75;
            fMask += freckleDot(xy, vec2(-13.8, 1016.0), 1.05);
            fMask += freckleDot(xy, vec2(-18.2, 1013.4), 1.15);
            fMask += freckleDot(xy, vec2(-22.1, 1017.5), 0.95);
            fMask += freckleDot(xy, vec2(-25.8, 1012.0), 1.10);
            fMask += freckleDot(xy, vec2(-29.5, 1015.8), 1.00);
            fMask += freckleDot(xy, vec2(-32.8, 1012.4), 0.95);
            fMask += freckleDot(xy, vec2(-16.2, 1009.4), 0.95);
            fMask += freckleDot(xy, vec2(-20.9, 1007.8), 1.05);
            fMask += freckleDot(xy, vec2(-26.4, 1008.2), 0.90);
            fMask += freckleDot(xy, vec2(14.5, 1015.4), 1.00);
            fMask += freckleDot(xy, vec2(18.8, 1014.1), 1.15);
            fMask += freckleDot(xy, vec2(22.9, 1016.9), 0.95);
            fMask += freckleDot(xy, vec2(26.5, 1011.6), 1.10);
            fMask += freckleDot(xy, vec2(30.4, 1015.0), 1.00);
            fMask += freckleDot(xy, vec2(33.2, 1011.9), 0.90);
            fMask += freckleDot(xy, vec2(17.1, 1009.0), 0.95);
            fMask += freckleDot(xy, vec2(21.7, 1008.3), 1.05);
            fMask += freckleDot(xy, vec2(27.2, 1007.6), 0.90);
            vec3 freckleCol = vec3(0.42, 0.12, 0.055);
            baseCol = mix(baseCol, freckleCol, clamp(fMask * 0.38, 0.0, 0.48) * frontFaceMask);

            float dNostril = length(vec2((ax - 4.8) / 2.0, (xy.y - 1006.2) / 1.15));
            localAO += exp(-dNostril * dNostril * 1.4) * 0.56 * frontFaceMask;

            float lx = xy.x / 13.8;
            if (abs(lx) < 1.15 && xy.y > 978.0 && xy.y < 996.0) {
              float cupid = 992.2 - abs(lx) * 3.6 + exp(-pow((abs(lx) - 0.22) / 0.16, 2.0)) * 1.65;
              float mouthSeam = 987.4 + lx * 0.45 + lx * lx * 1.25;
              float lowerEdge = 981.5 + lx * lx * 5.0;

              vec3 lipUpperCol = vec3(0.46, 0.095, 0.09);
              vec3 lipLowerCol = vec3(0.66, 0.165, 0.14);
              vec3 lipSeamCol = vec3(0.22, 0.032, 0.035);

              if (xy.y <= cupid + 0.8 && xy.y >= mouthSeam - 0.3) {
                float w = smoothstep(1.06, 0.86, abs(lx)) * smoothstep(cupid + 0.7, cupid - 0.8, xy.y);
                baseCol = mix(baseCol, lipUpperCol, w * 0.86 * frontFaceMask);
              }
              if (xy.y < mouthSeam + 0.2 && xy.y >= lowerEdge - 0.8) {
                float w = smoothstep(1.02, 0.82, abs(lx)) * smoothstep(lowerEdge - 0.6, lowerEdge + 1.0, xy.y);
                baseCol = mix(baseCol, lipLowerCol, w * 0.88 * frontFaceMask);
                float lipGlow = exp(-pow(lx / 0.42, 2.0)) * exp(-pow((xy.y - 984.4) / 1.5, 2.0)) * w;
                baseCol = mix(baseCol, vec3(0.92, 0.56, 0.52), lipGlow * 0.36 * frontFaceMask);
              }
              float seamDist = abs(xy.y - mouthSeam);
              if (seamDist < 1.35 && abs(lx) < 1.05) {
                float sw = (1.0 - seamDist / 1.35) * smoothstep(1.05, 0.84, abs(lx));
                baseCol = mix(baseCol, lipSeamCol, sw * 0.80 * frontFaceMask);
                localAO += sw * 0.36 * frontFaceMask;
              }
            }

            float side = xy.x >= 0.0 ? 1.0 : -1.0;
            float ex = side * 20.5;
            float ey = 1035.5;
            float uEye = ((xy.x - ex) * side) / 10.8;
            float tiltY = uEye * 1.45;
            if (abs(uEye) < 1.28 && abs(xy.y - ey) < 12.0) {
              float cArc = cos(clamp(uEye, -1.0, 1.0) * 1.5707963);
              float upperLid = ey + tiltY + cArc * 4.5;
              float lowerLid = ey + tiltY - cArc * 3.3;

              if (abs(uEye) < 1.0 && xy.y < upperLid && xy.y > lowerLid) {
                float lidTopMask = smoothstep(ey + 1.1, upperLid, xy.y);
                vec3 eyeCol = mix(vec3(0.94, 0.90, 0.86), vec3(0.42, 0.36, 0.40), lidTopMask * 0.46);

                vec2 dIris = vec2((xy.x - ex) / 5.0, (xy.y - (ey + 0.25)) / 4.65);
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
                  irisCol = mix(irisCol, limbal, smoothstep(ey + 1.3, upperLid, xy.y) * 0.60);

                  float irisAlpha = smoothstep(1.06, 0.92, rI);
                  eyeCol = mix(eyeCol, irisCol, irisAlpha);
                }

                float c1 = smoothstep(1.30, 0.32, length(xy - vec2(ex - 1.6, ey + 1.50)));
                float c2 = smoothstep(0.80, 0.22, length(xy - vec2(ex + 1.65, ey - 1.10)));
                eyeCol = mix(eyeCol, vec3(1.0, 0.99, 0.95), clamp(c1 + c2 * 0.82, 0.0, 1.0));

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
              float lowDist = abs(xy.y - (lowerLid - 0.35));
              if (uEye > -0.15 && uEye < 1.02 && lowDist < 1.0) {
                float lw = smoothstep(1.0, 0.2, lowDist) *
                           smoothstep(-0.15, 0.25, uEye) *
                           smoothstep(1.02, 0.85, uEye) * frontFaceMask;
                baseCol = mix(baseCol, vec3(0.08, 0.035, 0.035), lw * 0.45);
              }
              float creaseY = upperLid + 3.0 + (1.0 - abs(uEye)) * 0.6;
              float creaseD = abs(xy.y - creaseY);
              if (abs(uEye) < 0.95 && creaseD < 1.6) {
                localAO += smoothstep(1.6, 0.0, creaseD) * smoothstep(0.95, 0.62, abs(uEye)) * 0.34 * frontFaceMask;
              }
            }

            float uBrow = ((xy.x - ex) * side) / 12.6;
            if (uBrow > -0.95 && uBrow < 1.22) {
              float browArchY = ey + 14.0 + sin(clamp((uBrow + 0.95) / 2.15, 0.0, 1.0) * 2.89) * 4.1;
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

          // Pincelada pictórica suave tri-planar simplificada (funciona em 360°!)
          vec2 pCoord = vec2(vWorldPos.x * 0.14 + vWorldPos.z * 0.14, vWorldPos.y * 0.14);
          float strokeTex = valueNoise(pCoord) * 0.65 + valueNoise(pCoord * 2.4 + 4.1) * 0.35;
          float brushDelta = (strokeTex - 0.5) * 0.060 * (1.0 - isEyeGlow * 0.85);

          float ndlRaw = dot(N, L) + brushDelta * 0.45;
          float keyLight = smoothstep(-0.22, 0.82, ndlRaw);
          float terminator = exp(-pow((ndlRaw - 0.06) / 0.30, 2.0)) * 0.42 * uShadowStrength * (1.0 - isEyeGlow);
          float shadeAmt = clamp((1.0 - keyLight) * 0.74 * uShadowStrength + localAO * 0.52 * uShadowStrength, 0.0, 0.88);
          shadeAmt *= (1.0 - isEyeGlow * 0.75);

          // Luz de preenchimento suave oposta à luz principal (garante leitura escultórica em 360°!)
          vec3 fillDir = normalize(vec3(-L.x * 0.85, 0.25, -L.z * 0.85));
          float fillLight = pow(max(dot(N, fillDir), 0.0), 1.8) * 0.28 * (1.0 - isEyeGlow);

          // Rim light suave dependente da câmera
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

    const bodyMesh = new THREE.Mesh(bodyGeo, skinMat);
    bodyMesh.frustumCulled = false;
    scene.add(bodyMesh);

    // =========================================================================
    // 2. SHADER 3D 360° FORTICHE PARA CABELO RUIVO + ROUPAS (TECIDO, COURO, LATÃO)
    // =========================================================================
    const outfitHairMat = new THREE.ShaderMaterial({
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: initLightDir.clone() },
        uShadowStrength: { value: shadowStrength },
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

        float segDist(vec2 p, vec2 a, vec2 b) {
          vec2 pa = p - a, ba = b - a;
          float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
          return length(pa - ba * h);
        }

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(uLightDir);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 H = normalize(L + V);
          vec2 xy = vWorldPos.xy;
          float ax = abs(xy.x);

          vec3 baseCol = vColor;
          float localAO = vAO;
          float matId = vMatType;

          float isFrontSurface = smoothstep(0.15, 0.55, vSide) * smoothstep(0.08, 0.35, N.z);

          // --- DETALHES NÍTIDOS POR PIXEL (MASCARADOS À FACE CORRETA EM 3D!) ---
          // 1. Botões de latão na frente da jaqueta + botões nos bolsos laterais cargo
          float isClothArea = 1.0 - smoothstep(0.5, 0.9, matId);
          if (isClothArea > 0.5) {
            float dJacketBtn = min(
              length(vec2(ax - 68.0, xy.y - 834.0)),
              min(length(vec2(ax - 50.0, xy.y - 766.0)), length(vec2(ax - 52.0, xy.y - 796.0)))
            );
            float dPocketBtn = length(vec2(ax - 96.0, xy.y - 543.0));
            float bm = 0.0;
            if (isFrontSurface > 0.1 && dJacketBtn < 2.2) {
              bm = max(bm, smoothstep(2.2, 1.3, dJacketBtn) * isFrontSurface);
            }
            if (dPocketBtn < 2.3 && abs(vWorldPos.z) < 28.0) {
              bm = max(bm, smoothstep(2.3, 1.3, dPocketBtn));
            }
            if (bm > 0.01) {
              baseCol = mix(baseCol, vec3(0.68, 0.42, 0.08), bm);
              matId = mix(matId, 2.0, bm);
              localAO *= (1.0 - bm * 0.75);
            }
          }

          // 2. Cadarços cruzados & ilhoses de latão estritamente na frente do cano da bota!
          if (isFrontSurface > 0.1 && xy.y > 122.0 && xy.y < 208.0 && ax > 32.0 && ax < 60.0 && matId > 0.5 && matId < 1.5) {
            vec2 sp = vec2(ax, xy.y);
            float minLace = 10.0;
            float minEye = 10.0;
            for (int k = 0; k < 5; k++) {
              float ly = 132.0 + float(k) * 17.0;
              minEye = min(minEye, min(length(sp - vec2(37.5, ly)), length(sp - vec2(54.5, ly))));
              minLace = min(minLace, segDist(sp, vec2(38.0, ly - 5.0), vec2(54.0, ly + 5.0)));
              minLace = min(minLace, segDist(sp, vec2(38.0, ly + 5.0), vec2(54.0, ly - 5.0)));
            }
            if (minLace < 1.85) {
              float lm = smoothstep(1.85, 0.95, minLace) * isFrontSurface;
              baseCol = mix(baseCol, vec3(0.05, 0.025, 0.018), lm);
              localAO = mix(localAO, 0.25, lm);
              matId = mix(matId, 0.0, lm);
            }
            if (minEye < 1.65) {
              float em = smoothstep(1.65, 0.95, minEye) * isFrontSurface;
              baseCol = mix(baseCol, vec3(0.72, 0.46, 0.10), em);
              matId = mix(matId, 2.0, em);
              localAO *= (1.0 - em * 0.8);
            }
          }

          vec2 fDir = normalize(vFlowDir + vec2(0.0001, 0.0001));

          // Textura pictórica 3D contínua (funciona em 360° sem estiramento no perfil!)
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

          // Terminator quente Fortiche
          float termBand = exp(-pow((ndlRaw - 0.06) / 0.30, 2.0)) * (1.0 - localAO * 0.5);
          vec3 termCol = mix(baseCol * vec3(1.06, 0.88, 0.72), vec3(0.95, 0.34, 0.05), isHair);
          col = mix(col, termCol, termBand * mix(0.18, 0.34, isHair) * uShadowStrength);

          // Brilho anisotrópico & luz de recorte dourada nos fios ruivos (360° real!)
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

          // Luz de preenchimento suave do lado oposto (leitura limpa de costas e perfil 90°!)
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

    const bodyWire = new THREE.Mesh(bodyGeo, wireMat);
    bodyWire.visible = showWireframe;
    bodyWire.frustumCulled = false;
    scene.add(bodyWire);
    bodyWireRef.current = bodyWire;

    const createdGeos: THREE.BufferGeometry[] = [bodyGeo];

    for (const part of maya3D.hairParts) {
      const geo = buildBufferGeoFromPart(part);
      createdGeos.push(geo);
      const mesh = new THREE.Mesh(geo, outfitHairMat);
      mesh.frustumCulled = false;
      hairGroup.add(mesh);

      const wMesh = new THREE.Mesh(geo, wireMat);
      wMesh.frustumCulled = false;
      hairWireGroup.add(wMesh);
    }

    for (const part of maya3D.clothesParts) {
      const geo = buildBufferGeoFromPart(part);
      createdGeos.push(geo);
      const mesh = new THREE.Mesh(geo, outfitHairMat);
      mesh.frustumCulled = false;
      clothesGroup.add(mesh);

      const wMesh = new THREE.Mesh(geo, wireMat);
      wMesh.frustumCulled = false;
      clothesWireGroup.add(wMesh);
    }

    hairGroup.visible = showHair;
    clothesGroup.visible = showClothes;
    hairWireGroup.visible = showWireframe && showHair;
    clothesWireGroup.visible = showWireframe && showClothes;

    scene.add(hairGroup);
    scene.add(clothesGroup);
    scene.add(hairWireGroup);
    scene.add(clothesWireGroup);

    hairGroupRef.current = hairGroup;
    clothesGroupRef.current = clothesGroup;
    hairWireGroupRef.current = hairWireGroup;
    clothesWireGroupRef.current = clothesWireGroup;

    // Controles de Órbita 360°, Pan (Shift/Botão Direito) e Zoom (Roda)
    let dragMode: 'none' | 'orbit' | 'pan' = 'none';
    let lastX = 0;
    let lastY = 0;

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2 || e.shiftKey) {
        dragMode = 'pan';
      } else if (e.button === 0) {
        dragMode = 'orbit';
        if (orbitRef.current.autoRotate) {
          orbitRef.current.autoRotate = false;
          setAutoRotate(false);
        }
      } else {
        return;
      }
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
        setAngleId('custom');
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

    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      orbitRef.current.dirty = true;
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const o = orbitRef.current;

      if (o.autoRotate) {
        o.targetYaw += 0.012;
        o.yaw = o.targetYaw;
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
      const camX = o.tx + o.dist * Math.sin(o.yaw) * cosP;
      const camY = o.ty + o.dist * Math.sin(o.pitch);
      const camZ = o.tz + o.dist * Math.cos(o.yaw) * cosP;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(o.tx, o.ty, o.tz);

      renderer.render(scene, camera);
    };

    orbitRef.current.dirty = true;
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      floorGeo.dispose();
      floorMat.dispose();
      for (const g of createdGeos) g.dispose();
      skinMat.dispose();
      outfitHairMat.dispose();
      wireMat.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maya3D]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    }
    const rad = (lightAngleDeg * Math.PI) / 180;
    const lx = Math.sin(rad) * 0.80;
    const ly = 0.42;
    const lz = Math.cos(rad) * 0.62;
    if (skinMatRef.current) {
      skinMatRef.current.uniforms.uLightDir.value.set(lx, ly, lz).normalize();
      skinMatRef.current.uniforms.uShadowStrength.value = shadowStrength;
    }
    if (outfitHairMatRef.current) {
      outfitHairMatRef.current.uniforms.uLightDir.value.set(lx, ly, lz).normalize();
      outfitHairMatRef.current.uniforms.uShadowStrength.value = shadowStrength;
    }
    if (hairGroupRef.current) hairGroupRef.current.visible = showHair;
    if (clothesGroupRef.current) clothesGroupRef.current.visible = showClothes;
    if (bodyWireRef.current) {
      bodyWireRef.current.visible = showWireframe;
      const mat = bodyWireRef.current.material as THREE.MeshBasicMaterial;
      mat.color.setHex(darkBg ? 0x38bdf8 : 0x0f172a);
    }
    if (hairWireGroupRef.current) hairWireGroupRef.current.visible = showWireframe && showHair;
    if (clothesWireGroupRef.current) clothesWireGroupRef.current.visible = showWireframe && showClothes;
    orbitRef.current.dirty = true;
  }, [darkBg, lightAngleDeg, shadowStrength, showHair, showClothes, showWireframe]);

  const handleExportPng = () => {
    const canvas = canvasElRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'maya_v1_procedural_3d.png';
    a.click();
  };

  const totalTriangles =
    maya3D.bodyTriangles +
    (showHair ? maya3D.hairTriangles : 0) +
    (showClothes ? maya3D.clothesTriangles : 0);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col select-none ${
        darkBg ? 'bg-[#0b1220] text-slate-100' : 'bg-[#f4f0e8] text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <header className="pointer-events-none fixed top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2">
        <div
          className={`pointer-events-auto flex items-center gap-1.5 rounded-xl border p-1 shadow-sm ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/70 text-slate-100'
              : 'bg-white/95 border-slate-900/10 text-slate-900'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-600 text-white whitespace-nowrap">
            <Orbit className="w-3.5 h-3.5" />
            Maya v1 Procedural
          </span>
          <button
            type="button"
            onClick={() => setShowPrompt((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              showPrompt
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-amber-300 hover:bg-white/10'
                  : 'text-amber-700 hover:bg-amber-500/10'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Prompt Salvo
          </button>
          <span
            className={`hidden xl:inline px-2 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              darkBg ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {`${totalTriangles.toLocaleString()} polígonos 3D · Arraste p/ girar 360°`}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onSwitchToBasketball && (
            <button
              type="button"
              onClick={onSwitchToBasketball}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
                darkBg
                  ? 'bg-[#0f1928] border-slate-700/70 text-[#e6b33d] hover:bg-slate-800'
                  : 'bg-white border-slate-900/10 text-[#1c2b4a] hover:bg-slate-100'
              }`}
            >
              Basquete 3D
            </button>
          )}
          {onSwitchToSora && (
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
          )}
          <button
            type="button"
            onClick={onSwitchToIndigo360}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-sky-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-sky-700 hover:bg-sky-50'
            }`}
          >
            Ver Índigo 360°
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

      {/* Main Three.js WebGL 3D 360° Stage */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Saved Prompt Modal */}
      {showPrompt && (
        <div
          className={`fixed top-16 left-4 z-30 w-[min(430px,calc(100vw-32px))] rounded-2xl border shadow-xl p-3.5 ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/80 text-slate-100'
              : 'bg-white/95 border-slate-900/12 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-600" />
              Prompt Salvo — Maya v1 Procedural
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(MAYA_RUIVA_PROMPT_TEXT).catch(() => {});
                  setCopiedPrompt(true);
                  window.setTimeout(() => setCopiedPrompt(false), 1800);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  copiedPrompt
                    ? 'bg-emerald-600 text-white'
                    : darkBg
                      ? 'bg-white/10 text-slate-200'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedPrompt ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setShowPrompt(false)}
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                aria-label="Fechar prompt"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <pre
            className={`text-[11px] leading-relaxed whitespace-pre-wrap font-sans max-h-[55vh] overflow-y-auto pr-1 ${
              darkBg ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            {MAYA_RUIVA_PROMPT_TEXT}
          </pre>
        </div>
      )}

      {/* Bottom 3D Orbit & Layer Controls Dock */}
      <footer className="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex justify-center">
        <div
          className={`pointer-events-auto flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-2 shadow-lg max-w-full ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/70 text-slate-100'
              : 'bg-white/95 border-slate-900/10 text-slate-900'
          }`}
        >
          {/* Row 1: 360° Angles + Focus Regions + Hair/Clothes Toggles */}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {(Object.keys(ANGLE_PRESETS) as Maya3DAngleId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => applyAngle(id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  angleId === id
                    ? 'bg-amber-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {ANGLE_PRESETS[id].label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                autoRotate
                  ? 'bg-amber-500 text-white'
                  : darkBg
                    ? 'text-amber-300 hover:bg-white/10'
                    : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              Girar 360°
            </button>

            <span className={`mx-0.5 h-4 w-px ${darkBg ? 'bg-slate-700' : 'bg-slate-200'}`} />

            {(Object.keys(FOCUS_BOXES) as Maya3DFocusId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => applyFocus(id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  focusId === id
                    ? 'bg-sky-600 text-white'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {FOCUS_BOXES[id].label}
              </button>
            ))}

            <span className={`mx-0.5 h-4 w-px ${darkBg ? 'bg-slate-700' : 'bg-slate-200'}`} />

            <button
              type="button"
              onClick={() => setShowHair((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showHair
                  ? 'bg-amber-600 text-white'
                  : darkBg
                    ? 'text-slate-400 hover:bg-white/10'
                    : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              {showHair ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              Cabelo
            </button>
            <button
              type="button"
              onClick={() => setShowClothes((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showClothes
                  ? 'bg-emerald-700 text-white'
                  : darkBg
                    ? 'text-slate-400 hover:bg-white/10'
                    : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              {showClothes ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              Roupa
            </button>
          </div>

          {/* Row 2: Lighting, Shadow Volume, 3D Wireframe, Zoom, Theme & Export */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
              <span className={darkBg ? 'text-slate-300' : 'text-slate-600'}>
                Luz ({lightAngleDeg}°):
              </span>
              <input
                type="range"
                min={-180}
                max={180}
                step={2}
                value={lightAngleDeg}
                onChange={(e) => setLightAngleDeg(Number(e.target.value))}
                className="w-20 accent-amber-600 cursor-pointer"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
              <span className={darkBg ? 'text-slate-300' : 'text-slate-600'}>Sombra:</span>
              <input
                type="range"
                min={0.5}
                max={1.45}
                step={0.05}
                value={shadowStrength}
                onChange={(e) => setShadowStrength(Number(e.target.value))}
                className="w-16 accent-amber-600 cursor-pointer"
              />
            </label>

            <span className={`h-4 w-px ${darkBg ? 'bg-slate-700' : 'bg-slate-200'}`} />

            <button
              type="button"
              onClick={() => setShowWireframe((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                showWireframe
                  ? 'bg-teal-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Grid className="w-3 h-3" />
              Malha 3D
            </button>

            <button
              type="button"
              onClick={() => {
                orbitRef.current.targetDist = Math.max(240, orbitRef.current.targetDist * 0.8);
                orbitRef.current.dirty = true;
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium cursor-pointer ${
                darkBg ? 'text-slate-300 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ZoomIn className="w-3 h-3" />
              Zoom +
            </button>
            <button
              type="button"
              onClick={() => {
                orbitRef.current.targetDist = Math.min(3600, orbitRef.current.targetDist * 1.25);
                orbitRef.current.dirty = true;
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium cursor-pointer ${
                darkBg ? 'text-slate-300 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ZoomOut className="w-3 h-3" />
              Zoom -
            </button>
            <button
              type="button"
              onClick={() => {
                applyFocus('full');
                applyAngle('threeQuarter');
                setLightAngleDeg(-40);
                setShadowStrength(1.12);
                setShowHair(true);
                setShowClothes(true);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium cursor-pointer ${
                darkBg ? 'text-slate-300 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onToggleDarkBg}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium cursor-pointer ${
                darkBg ? 'text-slate-300 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {darkBg ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
              {darkBg ? 'Claro' : 'Escuro'}
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold cursor-pointer ${
                darkBg
                  ? 'text-teal-300 hover:bg-white/10'
                  : 'text-teal-700 hover:bg-teal-50'
              }`}
            >
              <Download className="w-3 h-3" />
              PNG
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
