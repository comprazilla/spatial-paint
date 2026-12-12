import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  buildGenshinCurvedFlowFront3D,
  evaluateDeformedVertex3D,
  getViewModeColor,
  type Genshin3DArticulationPose,
  type GenshinCurvedFlowMesh,
} from '../engine/genshinCurvedFlowFront3D';
import type { Genshin2DLayerId, Genshin2DViewMode } from '../engine/genshin2dPainter';
import {
  GENSHIN_FLOOR_Y,
  GENSHIN_STUDIO_FOCUS_TARGETS,
  GENSHIN_STUDIO_ORBIT_ANGLES,
  type GenshinCharacterVariant,
  type Hollow3DCameraOrbitPreset,
  type Hollow3DFocusPreset,
  type StudioPropId,
} from '../engine/genshinCharacterSpec';
import {
  buildStudioPropGroup,
  createRadialContactShadowTexture,
  detectSoftwareWebGL,
  disposeObject3DTree,
} from '../engine/genshinStudioProps3D';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import genshinSideImg from '../assets/images/genshin_vpose_side_1796651268247.jpg';
import genshinBackImg from '../assets/images/genshin_vpose_back_1796651264751.jpg';

export type { Hollow3DCameraOrbitPreset, Hollow3DFocusPreset };
export type PropTransformMode = 'off' | 'translate' | 'rotate' | 'scale';

export interface Genshin3DViewportActions {
  exportGLB: () => void;
  captureFourViewAuditSheet: () => void;
  resetPropTransform: () => void;
}

export interface GenshinHollowFront3DViewportProps {
  characterVariant?: GenshinCharacterVariant;
  paintMode: Genshin2DViewMode;
  darkBg: boolean;
  visibleLayers: Record<Genshin2DLayerId, boolean>;
  showRefBackdrop: boolean;
  parkClothesAside: boolean;
  parkHairAside: boolean;
  showFaceLandmarker: boolean;
  explodeAmount: number;
  showWireframe: boolean;
  openShell3D?: boolean;
  orbitPreset: Hollow3DCameraOrbitPreset;
  focusPreset: Hollow3DFocusPreset;
  resetSignal: number;
  mouthOpen3D: number;
  smile3D: number;
  blink3D: number;
  fingerCurl3D: number;
  thumbPose3D: number;
  armRaise3D: number;
  activePropId?: StudioPropId;
  propTransformMode?: PropTransformMode;
  liveIdle?: boolean;
  styleMode?: 'pintado' | 'argila' | 'zonas' | 'normal';
  lightAngleDeg?: number;
  shadowStrength?: number;
  onPropTransformModeChange?: (mode: PropTransformMode) => void;
  onStatsReady?: (stats: { vertices: number; triangles: number; landmarks: number }) => void;
  canvasRefOut?: React.MutableRefObject<HTMLCanvasElement | null>;
  actionsRefOut?: React.MutableRefObject<Genshin3DViewportActions | null>;
}

interface DynamicTriSlot {
  triIndex: number;
  outSlot: number;
  wireSlot: number;
  ox: number;
  oy: number;
  oz: number;
}

interface CurvedFlowGpuBuffers {
  model: GenshinCurvedFlowMesh;
  posArray: Float32Array;
  normArray: Float32Array;
  colArray: Float32Array;
  wireArray: Float32Array;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  wireAttr: THREE.BufferAttribute;
  geo: THREE.BufferGeometry;
  wireGeo: THREE.BufferGeometry;
  gazeSlots: DynamicTriSlot[];
  eyelidSlots: DynamicTriSlot[];
  visibleTriCount: number;
}

// Helpers pré-alocados fora do loop de render (Zero GC)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

const GPU_PAINTED_SHELL_VERTEX_SHADER = /* glsl */ `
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

const GPU_PAINTED_SHELL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uPaintStrength;
  uniform float uOpenShell;
  uniform float uDarkBg;
  uniform float uStyleMode;
  uniform float uShadowStrength;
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

    if (!gl_FrontFacing && uOpenShell > 0.5) {
      vec3 innerN = -N;
      float innerDiff = clamp(dot(innerN, normalize(uKeyDir)) * 0.5 + 0.5, 0.0, 1.0);
      float contourBand = smoothstep(0.86, 0.96, abs(sin(vWorldPos.y * 0.145)));
      vec3 clayBase = mix(vec3(0.18, 0.14, 0.16), vec3(0.46, 0.34, 0.33), innerDiff);
      vec3 clayColor = mix(clayBase, vec3(0.66, 0.50, 0.48), contourBand * 0.22);
      gl_FragColor = vec4(clayColor, 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (!gl_FrontFacing) {
      N = -N;
    }

    float ndl = dot(N, normalize(uKeyDir));
    float wrapLight = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float sh = clamp(uShadowStrength, 0.3, 1.6);

    if (uStyleMode > 2.5) {
      gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
      #include <colorspace_fragment>
      return;
    }
    if (uStyleMode > 1.5) {
      vec3 zc = vWorldPos.y > 40.0 ? vec3(0.94, 0.58, 0.42) : (vWorldPos.y > -85.0 ? vec3(0.24, 0.72, 0.94) : vec3(0.20, 0.80, 0.60));
      float zs = mix(1.06, 0.46, clamp((1.0 - smoothstep(0.08, 0.90, wrapLight)) * sh, 0.0, 1.0));
      gl_FragColor = vec4(zc * zs + vec3(pow(1.0 - ndv, 3.0) * 0.14), 1.0);
      #include <colorspace_fragment>
      return;
    }
    if (uStyleMode > 0.5) {
      vec3 clay = vec3(0.76, 0.71, 0.66);
      float cs = mix(1.12, 0.36, clamp((1.0 - smoothstep(0.08, 0.90, wrapLight)) * sh, 0.0, 1.0));
      gl_FragColor = vec4(clay * cs + vec3(0.95, 0.92, 0.88) * pow(1.0 - ndv, 3.0) * 0.18, 1.0);
      #include <colorspace_fragment>
      return;
    }

    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    float isDarkInk = 1.0 - smoothstep(0.015, 0.085, luma);

    vec2 strokeCoord = vec2(vWorldPos.x * 0.055 + vWorldPos.z * 0.04, vWorldPos.y * 0.014);
    float bristle = brushNoise(strokeCoord * 2.2) * 0.65 + brushNoise(strokeCoord * 5.8 + 13.7) * 0.35;
    float gouacheGrain = (bristle - 0.5) * 0.065 * uPaintStrength * (1.0 - isDarkInk);

    float shadowAmt = clamp((1.0 - smoothstep(0.08, 0.92, wrapLight)) * sh, 0.0, 1.0);
    float curveShade = mix(1.08, 0.70, shadowAmt);

    float terminator = exp(-pow((ndl - 0.06) / 0.32, 2.0)) * (1.0 - isDarkInk) * sh;
    vec3 warmTint = vec3(1.05, 0.95, 0.91);

    float fresnel = pow(1.0 - ndv, 2.8);
    float rimMask = fresnel * clamp(dot(N, normalize(uRimDir)) * 0.5 + 0.55, 0.0, 1.0) * (1.0 - isDarkInk);
    vec3 rimCol = uDarkBg > 0.5 ? vec3(0.74, 0.88, 1.0) : vec3(1.0, 0.96, 0.92);

    float edgeInk = pow(1.0 - ndv, 4.4) * 0.14 * uPaintStrength;

    vec3 col = vColor;
    col *= mix(1.0, curveShade, uPaintStrength * (1.0 - isDarkInk * 0.85));
    col = mix(col, col * warmTint, clamp(terminator * 0.20, 0.0, 0.42) * uPaintStrength);
    col += vec3(gouacheGrain);
    col = mix(col, col + rimCol * 0.14, rimMask * uPaintStrength);
    col *= (1.0 - edgeInk);

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

function createGpuPaintedShellMaterial(
  paintMode: Genshin2DViewMode,
  openShell: boolean,
  darkBg: boolean
): THREE.ShaderMaterial {
  const paintStrength = paintMode === 'celFlat' || paintMode === 'lineart' ? 0.12 : 1.0;
  return new THREE.ShaderMaterial({
    vertexShader: GPU_PAINTED_SHELL_VERTEX_SHADER,
    fragmentShader: GPU_PAINTED_SHELL_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    uniforms: {
      uPaintStrength: { value: paintStrength },
      uOpenShell: { value: openShell ? 1.0 : 0.0 },
      uDarkBg: { value: darkBg ? 1.0 : 0.0 },
      uStyleMode: { value: 0.0 },
      uShadowStrength: { value: 1.05 },
      uKeyDir: { value: new THREE.Vector3(0.45, 0.55, 0.7).normalize() },
      uRimDir: { value: new THREE.Vector3(-0.62, 0.35, -0.7).normalize() },
    },
  });
}

function computeOrbitCameraCoords(
  focusPreset: Hollow3DFocusPreset,
  orbitPreset: Hollow3DCameraOrbitPreset,
  parkHairAside: boolean
): { tx: number; ty: number; tz: number; cx: number; cy: number; cz: number } {
  const focusSpec =
    focusPreset === 'wig' && !parkHairAside
      ? { targetX: 0, targetY: 48, targetZ: 0, distance: 420 }
      : GENSHIN_STUDIO_FOCUS_TARGETS[focusPreset] || GENSHIN_STUDIO_FOCUS_TARGETS.full;
  const orbitSpec =
    GENSHIN_STUDIO_ORBIT_ANGLES[orbitPreset] || GENSHIN_STUDIO_ORBIT_ANGLES.fatia8_45;

  const dist = focusSpec.distance;
  const az = orbitSpec.azimuthRad;
  const polar = Math.PI * 0.5 - orbitSpec.polarOffsetRad;

  const tx = focusSpec.targetX;
  const ty = focusSpec.targetY;
  const tz = focusSpec.targetZ;

  return {
    tx,
    ty,
    tz,
    cx: tx + dist * Math.sin(polar) * Math.sin(az),
    cy: ty + dist * Math.cos(polar),
    cz: tz + dist * Math.sin(polar) * Math.cos(az),
  };
}

export const GenshinHollowFront3DViewport: React.FC<GenshinHollowFront3DViewportProps> = ({
  characterVariant = 'blue_genshin',
  paintMode,
  darkBg,
  visibleLayers,
  showRefBackdrop,
  parkClothesAside,
  parkHairAside,
  showFaceLandmarker,
  explodeAmount,
  showWireframe,
  openShell3D = false,
  orbitPreset,
  focusPreset,
  resetSignal,
  mouthOpen3D,
  smile3D,
  blink3D,
  fingerCurl3D,
  thumbPose3D,
  armRaise3D,
  activePropId = 'none',
  propTransformMode = 'off',
  liveIdle = true,
  styleMode = 'pintado',
  lightAngleDeg = -35,
  shadowStrength = 1.05,
  onPropTransformModeChange,
  onStatsReady,
  canvasRefOut,
  actionsRefOut,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const turnaroundCamRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const propHostRef = useRef<THREE.Group | null>(null);
  const activePropGroupRef = useRef<THREE.Group | null>(null);
  const contactShadowTexRef = useRef<THREE.DataTexture | null>(null);
  const floorShadowMeshRef = useRef<THREE.Mesh | null>(null);
  const characterMeshRef = useRef<THREE.Mesh | null>(null);
  const characterMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);

  const buffersRef = useRef<CurvedFlowGpuBuffers | null>(null);
  const wireRef = useRef<THREE.LineSegments | null>(null);
  const refBackdropGroupRef = useRef<THREE.Group | null>(null);
  const refBackdropMatsRef = useRef<{
    front: THREE.MeshBasicMaterial;
    side: THREE.MeshBasicMaterial;
    back: THREE.MeshBasicMaterial;
  } | null>(null);
  const landmarkerGroupRef = useRef<THREE.Group | null>(null);
  const loadedVariantRef = useRef<GenshinCharacterVariant>(characterVariant);

  const lastPoseRef = useRef<Genshin3DArticulationPose>({
    mouthOpen: 0,
    smile: 0,
    blink: 0,
    fingerCurl: 0,
    thumbPose: 0,
    armRaise: 0,
  });
  const eyeGazeRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const liveBlinkRef = useRef<number>(0);
  const liveIdleRef = useRef<boolean>(liveIdle);
  const activePropIdRef = useRef<StudioPropId>(activePropId);
  const propTransformModeRef = useRef<PropTransformMode>(propTransformMode);
  const onPropTransformModeChangeRef = useRef(onPropTransformModeChange);
  const onStatsReadyRef = useRef(onStatsReady);
  onStatsReadyRef.current = onStatsReady;
  const orbitPresetRef = useRef<Hollow3DCameraOrbitPreset>(orbitPreset);
  const focusPresetRef = useRef<Hollow3DFocusPreset>(focusPreset);
  const parkHairAsideRef = useRef<boolean>(parkHairAside);

  const cameraGoalRef = useRef<{ active: boolean }>({ active: false });

  useEffect(() => {
    liveIdleRef.current = liveIdle;
  }, [liveIdle]);

  useEffect(() => {
    orbitPresetRef.current = orbitPreset;
    focusPresetRef.current = focusPreset;
    parkHairAsideRef.current = parkHairAside;
    if (controlsRef.current) {
      controlsRef.current.enabled = orbitPreset !== 'turnaround3';
    }
  }, [orbitPreset, focusPreset, parkHairAside]);

  useEffect(() => {
    onPropTransformModeChangeRef.current = onPropTransformModeChange;
  }, [onPropTransformModeChange]);

  const syncCurvedFlowBuffers = (
    buf: CurvedFlowGpuBuffers,
    pose: Genshin3DArticulationPose,
    layers: Record<Genshin2DLayerId, boolean>,
    parkClothes: boolean,
    parkHair: boolean,
    explode: number,
    mode: Genshin2DViewMode,
    openShell: boolean
  ): number => {
    const { model, posArray, normArray, colArray, wireArray } = buf;
    const { triangles } = model;
    buf.gazeSlots.length = 0;
    buf.eyelidSlots.length = 0;
    let outCount = 0;
    let wireCount = 0;

    for (let i = 0; i < triangles.length; i++) {
      const tr = triangles[i];
      if (!layers[tr.layer]) continue;
      if (tr.isSideHairCutout && !parkHair) continue;
      if (mode === 'lineless' && tr.role === 'outerLine') continue;
      if (mode === 'celFlat' && tr.role !== 'base' && tr.layer !== 'eyes') continue;

      const pa = evaluateDeformedVertex3D(tr.a, pose);
      const pb = evaluateDeformedVertex3D(tr.b, pose);
      const pc = evaluateDeformedVertex3D(tr.c, pose);

      const isClothes = tr.layer === 'cropTop' || tr.layer === 'shorts';
      const isHair = tr.layer === 'frontHair' || tr.layer === 'backHair';
      const useParked = (isClothes && parkClothes) || (isHair && parkHair);

      const pOff = tr.parkedOffset3D ?? [0, 0, 0];
      const ox = useParked ? pOff[0] : 0;
      const oy = useParked ? pOff[1] : 0;
      const oz = (useParked ? pOff[2] : 0) + explode * tr.explodeZ;

      const ax = pa[0] + ox,
        ay = pa[1] + oy,
        az = pa[2] + oz;
      const bx = pb[0] + ox,
        by = pb[1] + oy,
        bz = pb[2] + oz;
      const cx = pc[0] + ox,
        cy = pc[1] + oy,
        cz = pc[2] + oz;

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

      // Modo "Casca 3D Aberta": remove a parede traseira da malha para exibir a casca frontal e lateral das curvas humanas
      if (
        openShell &&
        nz < -0.22 &&
        tr.layer !== 'eyes' &&
        tr.layer !== 'frontHair' &&
        tr.layer !== 'backHair'
      ) {
        continue;
      }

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

      const [cr, cg, cb] = getViewModeColor(tr.colorLin, nx, ny, nz, mode, tr.role, tr.layer);
      colArray[db] = cr;
      colArray[db + 1] = cg;
      colArray[db + 2] = cb;
      colArray[db + 3] = cr;
      colArray[db + 4] = cg;
      colArray[db + 5] = cb;
      colArray[db + 6] = cr;
      colArray[db + 7] = cg;
      colArray[db + 8] = cb;

      let assignedWireSlot = -1;
      if (tr.role === 'base') {
        assignedWireSlot = wireCount;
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

      if (tr.a.eyeGazeWeight || tr.b.eyeGazeWeight || tr.c.eyeGazeWeight) {
        buf.gazeSlots.push({
          triIndex: i,
          outSlot: outCount,
          wireSlot: assignedWireSlot,
          ox,
          oy,
          oz,
        });
      }
      if (tr.a.eyelidWeight || tr.b.eyelidWeight || tr.c.eyelidWeight) {
        buf.eyelidSlots.push({
          triIndex: i,
          outSlot: outCount,
          wireSlot: assignedWireSlot,
          ox,
          oy,
          oz,
        });
      }

      outCount++;
    }

    buf.visibleTriCount = outCount;
    buf.geo.setDrawRange(0, outCount * 3);
    buf.wireGeo.setDrawRange(0, wireCount * 6);
    buf.posAttr.needsUpdate = true;
    buf.normAttr.needsUpdate = true;
    buf.colAttr.needsUpdate = true;
    buf.wireAttr.needsUpdate = true;
    buf.geo.computeBoundingSphere();
    buf.wireGeo.computeBoundingSphere();

    return outCount;
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    isSoftwareGlRef.current = isSoftwareGl;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    sceneRef.current = scene;

    const initCam = computeOrbitCameraCoords(focusPreset, orbitPreset, parkHairAside);
    const camera = new THREE.PerspectiveCamera(28, width / height, 1.0, 8000);
    camera.position.set(initCam.cx, initCam.cy, initCam.cz);
    cameraRef.current = camera;

    const turnaroundCam = new THREE.PerspectiveCamera(22, width / 3 / height, 1.0, 8000);
    turnaroundCamRef.current = turnaroundCam;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    if (canvasRefOut) {
      canvasRefOut.current = renderer.domElement;
    }

    // Reflexos PBR de estúdio via RoomEnvironment (mantém objetos/metais/cristais ricos sem 404)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Iluminação de estúdio 3 pontos (quente/fria) para os objetos 3D, palco e sombras no piso
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x78716c, 0.72);
    hemiLight.position.set(0, 1200, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
    keyLight.position.set(520, 920, 740);
    keyLight.target.position.set(0, -560, 0);
    scene.add(keyLight.target);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 150;
    keyLight.shadow.camera.far = 3600;
    keyLight.shadow.camera.left = -950;
    keyLight.shadow.camera.right = 950;
    keyLight.shadow.camera.top = 950;
    keyLight.shadow.camera.bottom = -950;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.58);
    rimLight.position.set(-460, 480, -680);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 1.35;
    controls.target.set(initCam.tx, initCam.ty, initCam.tz);
    controls.minDistance = 20;
    controls.maxDistance = 3600;
    controls.update();
    controlsRef.current = controls;

    // Cancela transição suave de câmera se o usuário assumir o controle manualmente
    const onControlsStart = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', onControlsStart);

    // TransformControls (Gizmo G=Mover / R=Girar / S=Escalar) para manipular objetos 3D na cena
    const tControls = new TransformControls(camera, renderer.domElement);
    tControls.setSize(0.82);
    const onTransformDraggingChanged = (event: { value: unknown }) => {
      controls.enabled = !Boolean(event.value);
    };
    tControls.addEventListener('dragging-changed', onTransformDraggingChanged);
    scene.add(tControls.getHelper());
    transformControlsRef.current = tControls;

    // 1º PASSO: 3 Planos de Referência Ortográficos no Fundo (Frente 0°, Lateral 90° e Costas 180°)
    const texLoader = new THREE.TextureLoader();
    const refFrontTex = texLoader.load(genshinFrontImg);
    const refSideTex = texLoader.load(genshinSideImg);
    const refBackTex = texLoader.load(genshinBackImg);
    refFrontTex.colorSpace = THREE.SRGBColorSpace;
    refSideTex.colorSpace = THREE.SRGBColorSpace;
    refBackTex.colorSpace = THREE.SRGBColorSpace;

    const refPlaneGeo = new THREE.PlaneGeometry(1200, 1600);
    const refFrontMat = new THREE.MeshBasicMaterial({
      map: refFrontTex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const refSideMat = new THREE.MeshBasicMaterial({
      map: refSideTex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const refBackMat = new THREE.MeshBasicMaterial({
      map: refBackTex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    refBackdropMatsRef.current = {
      front: refFrontMat,
      side: refSideMat,
      back: refBackMat,
    };

    const refBackdropGroup = new THREE.Group();
    const refFrontMesh = new THREE.Mesh(refPlaneGeo, refFrontMat);
    refFrontMesh.position.set(0, -480, -165);
    refFrontMesh.rotation.y = 0;

    const refSideMesh = new THREE.Mesh(refPlaneGeo, refSideMat);
    refSideMesh.position.set(-220, -480, 0);
    refSideMesh.rotation.y = Math.PI * 0.5;

    const refBackMesh = new THREE.Mesh(refPlaneGeo, refBackMat);
    refBackMesh.position.set(0, -480, 165);
    refBackMesh.rotation.y = Math.PI;

    refBackdropGroup.add(refFrontMesh, refSideMesh, refBackMesh);
    refBackdropGroup.visible = showRefBackdrop;
    scene.add(refBackdropGroup);
    refBackdropGroupRef.current = refBackdropGroup;

    // Malha da Personagem 100% Procedural (Pintura -> Curvas -> 3D)
    const model = buildGenshinCurvedFlowFront3D('blue_genshin');
    const maxTris = model.triangles.length;

    const posArray = new Float32Array(maxTris * 9);
    const normArray = new Float32Array(maxTris * 9);
    const colArray = new Float32Array(maxTris * 9);
    const wireArray = new Float32Array(maxTris * 18);

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArray, 3);
    const normAttr = new THREE.BufferAttribute(normArray, 3);
    const colAttr = new THREE.BufferAttribute(colArray, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('color', colAttr);

    const mat = createGpuPaintedShellMaterial(paintMode, openShell3D, darkBg);
    characterMatRef.current = mat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'genshin_character_3d';
    mesh.castShadow = !isSoftwareGl;
    mesh.frustumCulled = false;
    scene.add(mesh);
    characterMeshRef.current = mesh;

    const wireGeo = new THREE.BufferGeometry();
    const wireAttr = new THREE.BufferAttribute(wireArray, 3);
    wireAttr.setUsage(THREE.DynamicDrawUsage);
    wireGeo.setAttribute('position', wireAttr);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.42,
    });
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    wireLines.frustumCulled = false;
    wireLines.visible = showWireframe;
    scene.add(wireLines);
    wireRef.current = wireLines;

    // 4º PASSO (Overlay do Landmarker Facial 3D)
    const lmGroup = new THREE.Group();
    const segCount = model.landmarkWireSegments3D.length;
    const lmLinePos = new Float32Array(segCount * 6);
    for (let i = 0; i < segCount; i++) {
      const seg = model.landmarkWireSegments3D[i];
      lmLinePos[i * 6] = seg.a[0];
      lmLinePos[i * 6 + 1] = seg.a[1];
      lmLinePos[i * 6 + 2] = seg.a[2];
      lmLinePos[i * 6 + 3] = seg.b[0];
      lmLinePos[i * 6 + 4] = seg.b[1];
      lmLinePos[i * 6 + 5] = seg.b[2];
    }
    const lmLineGeo = new THREE.BufferGeometry();
    lmLineGeo.setAttribute('position', new THREE.BufferAttribute(lmLinePos, 3));
    const lmLineMat = new THREE.LineBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.85,
    });
    lmGroup.add(new THREE.LineSegments(lmLineGeo, lmLineMat));

    const ptCount = model.landmarkPoints3D.length;
    const lmPtPos = new Float32Array(ptCount * 3);
    for (let i = 0; i < ptCount; i++) {
      const pt = model.landmarkPoints3D[i];
      lmPtPos[i * 3] = pt.pos[0];
      lmPtPos[i * 3 + 1] = pt.pos[1];
      lmPtPos[i * 3 + 2] = pt.pos[2] + 0.5;
    }
    const lmPtGeo = new THREE.BufferGeometry();
    lmPtGeo.setAttribute('position', new THREE.BufferAttribute(lmPtPos, 3));
    const lmPtMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 4.5,
      sizeAttenuation: false,
    });
    lmGroup.add(new THREE.Points(lmPtGeo, lmPtMat));
    lmGroup.visible = showFaceLandmarker;
    scene.add(lmGroup);
    landmarkerGroupRef.current = lmGroup;

    // Piso receptor de sombra + Sombra de contato radial sutil + Grade de referência
    const contactShadowTex = createRadialContactShadowTexture(128);
    contactShadowTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    contactShadowTexRef.current = contactShadowTex;

    const floorShadowGeo = new THREE.PlaneGeometry(140, 140);
    floorShadowGeo.rotateX(-Math.PI * 0.5);
    const floorShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floorShadowMesh = new THREE.Mesh(floorShadowGeo, floorShadowMat);
    floorShadowMesh.position.set(0, GENSHIN_FLOOR_Y + 0.4, -18);
    scene.add(floorShadowMesh);
    floorShadowMeshRef.current = floorShadowMesh;

    const shadowReceiverGeo = new THREE.PlaneGeometry(2400, 2400);
    shadowReceiverGeo.rotateX(-Math.PI * 0.5);
    const shadowReceiverMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    const shadowReceiverMesh = new THREE.Mesh(shadowReceiverGeo, shadowReceiverMat);
    shadowReceiverMesh.position.set(0, GENSHIN_FLOOR_Y, 0);
    shadowReceiverMesh.receiveShadow = true;
    scene.add(shadowReceiverMesh);

    const grid = new THREE.GridHelper(960, 16, 0x64748b, 0x94a3b8);
    grid.position.set(0, GENSHIN_FLOOR_Y, 0);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.18;
    scene.add(grid);

    // Host para Objetos 3D Procedurais do Estúdio
    const propHost = new THREE.Group();
    propHost.name = 'studio_props_host';
    scene.add(propHost);
    propHostRef.current = propHost;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    buffersRef.current = {
      model,
      posArray,
      normArray,
      colArray,
      wireArray,
      posAttr,
      normAttr,
      colAttr,
      wireAttr,
      geo,
      wireGeo,
      gazeSlots: [],
      eyelidSlots: [],
      visibleTriCount: 0,
    };

    const livePoseScratch: Genshin3DArticulationPose = {
      mouthOpen: 0,
      smile: 0,
      blink: 0,
      fingerCurl: 0,
      thumbPose: 0,
      armRaise: 0,
      eyeLookX: 0,
      eyeLookY: 0,
    };

    const updateDynamicSlots = (
      buf: CurvedFlowGpuBuffers,
      slots: DynamicTriSlot[],
      pose: Genshin3DArticulationPose
    ) => {
      const { triangles } = buf.model;
      let updatedWire = false;
      for (let g = 0; g < slots.length; g++) {
        const slot = slots[g];
        const tr = triangles[slot.triIndex];
        const pa = evaluateDeformedVertex3D(tr.a, pose);
        const pb = evaluateDeformedVertex3D(tr.b, pose);
        const pc = evaluateDeformedVertex3D(tr.c, pose);
        const ax = pa[0] + slot.ox,
          ay = pa[1] + slot.oy,
          az = pa[2] + slot.oz;
        const bx = pb[0] + slot.ox,
          by = pb[1] + slot.oy,
          bz = pb[2] + slot.oz;
        const cx = pc[0] + slot.ox,
          cy = pc[1] + slot.oy,
          cz = pc[2] + slot.oz;

        const db = slot.outSlot * 9;
        buf.posArray[db] = ax;
        buf.posArray[db + 1] = ay;
        buf.posArray[db + 2] = az;
        buf.posArray[db + 3] = bx;
        buf.posArray[db + 4] = by;
        buf.posArray[db + 5] = bz;
        buf.posArray[db + 6] = cx;
        buf.posArray[db + 7] = cy;
        buf.posArray[db + 8] = cz;

        if (slot.wireSlot >= 0) {
          const wb = slot.wireSlot * 18;
          buf.wireArray[wb] = ax;
          buf.wireArray[wb + 1] = ay;
          buf.wireArray[wb + 2] = az + 0.25;
          buf.wireArray[wb + 3] = bx;
          buf.wireArray[wb + 4] = by;
          buf.wireArray[wb + 5] = bz + 0.25;
          buf.wireArray[wb + 6] = bx;
          buf.wireArray[wb + 7] = by;
          buf.wireArray[wb + 8] = bz + 0.25;
          buf.wireArray[wb + 9] = cx;
          buf.wireArray[wb + 10] = cy;
          buf.wireArray[wb + 11] = cz + 0.25;
          buf.wireArray[wb + 12] = cx;
          buf.wireArray[wb + 13] = cy;
          buf.wireArray[wb + 14] = cz + 0.25;
          buf.wireArray[wb + 15] = ax;
          buf.wireArray[wb + 16] = ay;
          buf.wireArray[wb + 17] = az + 0.25;
          updatedWire = true;
        }
      }
      buf.posAttr.needsUpdate = true;
      if (updatedWire) buf.wireAttr.needsUpdate = true;
    };

    const clock = new THREE.Clock();
    let frameTimerId = 0;
    let disposed = false;
    let activeSync: WebGLSync | null = null;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameTimerId = window.setTimeout(cb, 80);
        return;
      }
      if (activeSync) {
        gl.deleteSync(activeSync);
        activeSync = null;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeSync = sync;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          if (activeSync === sync) activeSync = null;
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameTimerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          if (activeSync === sync) activeSync = null;
          frameTimerId = window.setTimeout(cb, 80);
        }
      };
      frameTimerId = window.setTimeout(poll, 5);
    };

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      // Transição suave de câmera por damping exponencial (cancelada imediatamente se usuário orbitar)
      if (cameraGoalRef.current.active) {
        if (isSoftwareGl) {
          controls.target.copy(_camGoalTarget);
          camera.position.copy(_camGoalPos);
          cameraGoalRef.current.active = false;
        } else {
          const lambda = 9.0;
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, lambda, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, lambda, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, lambda, dt);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, lambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, lambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, lambda, dt);
          const remaining =
            controls.target.distanceTo(_camGoalTarget) + camera.position.distanceTo(_camGoalPos);
          if (remaining < 0.6) {
            controls.target.copy(_camGoalTarget);
            camera.position.copy(_camGoalPos);
            cameraGoalRef.current.active = false;
          }
        }
      }

      controls.update();

      // Animação sutil dos objetos procedurais (ex.: anéis e cristal do Cajado Mágico)
      const propGroup = activePropGroupRef.current;
      if (propGroup && liveIdleRef.current) {
        for (let i = 0; i < propGroup.children.length; i++) {
          const child = propGroup.children[i];
          const axis = child.userData.spinAxis as 'x' | 'y' | 'z' | undefined;
          if (!axis) continue;
          const speed = (child.userData.spinSpeed as number) || 0.6;
          child.rotation[axis] += speed * dt;
        }
      }

      const buf = buffersRef.current;
      if (buf) {
        const basePose = lastPoseRef.current;
        livePoseScratch.mouthOpen = basePose.mouthOpen;
        livePoseScratch.smile = basePose.smile;
        livePoseScratch.fingerCurl = basePose.fingerCurl;
        livePoseScratch.thumbPose = basePose.thumbPose;
        livePoseScratch.armRaise = basePose.armRaise;

        // 1. Olhar anime "Follow-Me" acompanhando a câmera
        if (buf.gazeSlots.length > 0) {
          const dx = camera.position.x;
          const dy = camera.position.y - 30.5;
          const dz = camera.position.z - 42.0;
          const frontBlend = Math.max(0, Math.min(1, (dz + 55) / 145));
          const zRef = Math.max(60, Math.abs(dz));
          const yaw = Math.atan2(dx, zRef);
          const pitch = Math.atan2(dy, Math.hypot(dx, zRef));
          const targetX = Math.tanh(yaw * 1.18) * frontBlend;
          const targetY = Math.tanh(pitch * 1.15) * frontBlend;

          if (
            Math.abs(targetX - eyeGazeRef.current.x) > 0.005 ||
            Math.abs(targetY - eyeGazeRef.current.y) > 0.005
          ) {
            eyeGazeRef.current.x = targetX;
            eyeGazeRef.current.y = targetY;
            livePoseScratch.blink = Math.max(basePose.blink, liveBlinkRef.current);
            livePoseScratch.eyeLookX = targetX;
            livePoseScratch.eyeLookY = targetY;
            updateDynamicSlots(buf, buf.gazeSlots, livePoseScratch);
          }
        }

        // 2. Piscar natural periódico quando "Pose Viva" está ligado
        if (buf.eyelidSlots.length > 0) {
          let targetAutoBlink = 0;
          if (liveIdleRef.current) {
            const cycle = elapsed % 4.4;
            if (cycle > 4.18) {
              const p = (cycle - 4.18) / 0.22;
              targetAutoBlink = Math.sin(p * Math.PI);
            }
          }
          if (Math.abs(targetAutoBlink - liveBlinkRef.current) > 0.01) {
            liveBlinkRef.current = targetAutoBlink;
            livePoseScratch.blink = Math.max(basePose.blink, targetAutoBlink);
            livePoseScratch.eyeLookX = eyeGazeRef.current.x;
            livePoseScratch.eyeLookY = eyeGazeRef.current.y;
            updateDynamicSlots(buf, buf.eyelidSlots, livePoseScratch);
          }
        }
      }

      const isTurnaround3 = orbitPresetRef.current === 'turnaround3';
      const rw = renderer.domElement.clientWidth || width;
      const rh = renderer.domElement.clientHeight || height;

      if (isTurnaround3 && turnaroundCamRef.current) {
        const tCam = turnaroundCamRef.current;
        const panelW = Math.max(1, Math.floor(rw / 3));
        const panelWidths = [panelW, panelW, Math.max(1, rw - panelW * 2)];
        const panelAngles: Hollow3DCameraOrbitPreset[] = ['front0', 'side90', 'back180'];
        renderer.setScissorTest(true);
        let xOff = 0;
        for (let p = 0; p < 3; p++) {
          const pw = panelWidths[p];
          const coords = computeOrbitCameraCoords(
            focusPresetRef.current,
            panelAngles[p],
            parkHairAsideRef.current
          );
          // Amplia levemente a distância na câmera de FOV 22° para enquadrar a figura inteira com folga limpa
          const distScale = 1.24;
          const dxC = (coords.cx - coords.tx) * distScale;
          const dyC = (coords.cy - coords.ty) * distScale;
          const dzC = (coords.cz - coords.tz) * distScale;
          tCam.aspect = pw / Math.max(1, rh);
          tCam.position.set(coords.tx + dxC, coords.ty + dyC, coords.tz + dzC);
          tCam.lookAt(coords.tx, coords.ty, coords.tz);
          tCam.updateProjectionMatrix();

          renderer.setViewport(xOff, 0, pw, rh);
          renderer.setScissor(xOff, 0, pw, rh);
          renderer.render(scene, tCam);
          xOff += pw;
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, rw, rh);
      } else {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, rw, rh);
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(animate);
      } else {
        frameTimerId = requestAnimationFrame(animate);
      }
    };
    animate();

    // Duplo clique com Raycaster foca em qualquer ponto (personagem ou objeto 3D) com transição suave
    const raycaster = new THREE.Raycaster();
    const handleDoubleClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      const targets: THREE.Object3D[] = [mesh];
      if (activePropGroupRef.current) targets.push(activePropGroupRef.current);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hitPt = hits[0].point;
        _tmpVecA.copy(camera.position).sub(controls.target).normalize();
        const curDist = camera.position.distanceTo(controls.target);
        const nextDist = Math.max(110, Math.min(curDist * 0.55, 340));
        _camGoalTarget.copy(hitPt);
        _camGoalPos.copy(hitPt).addScaledVector(_tmpVecA, nextDist);
        cameraGoalRef.current.active = true;
      }
    };
    renderer.domElement.addEventListener('dblclick', handleDoubleClick);

    // Atalhos G / R / S / Esc para TransformControls quando houver objeto selecionado
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (activePropIdRef.current === 'none') return;
      const key = ev.key.toLowerCase();
      if (key === 'g') {
        onPropTransformModeChangeRef.current?.('translate');
      } else if (key === 'r') {
        onPropTransformModeChangeRef.current?.('rotate');
      } else if (key === 's') {
        onPropTransformModeChangeRef.current?.('scale');
      } else if (ev.key === 'Escape') {
        onPropTransformModeChangeRef.current?.('off');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Ações Imperativas: Exportar .GLB real + Gerar Prancha Comparativa 4-Vistas
    if (actionsRefOut) {
      actionsRefOut.current = {
        exportGLB: () => {
          const buf = buffersRef.current;
          if (!buf || buf.visibleTriCount <= 0) return;
          const exportRoot = new THREE.Group();
          exportRoot.name = 'personagem_anime_casual_3d';

          // Clona apenas os triângulos visíveis em uma BufferGeometry estática limpa para GLTFExporter
          const vCount = buf.visibleTriCount * 3;
          const expGeo = new THREE.BufferGeometry();
          expGeo.setAttribute(
            'position',
            new THREE.BufferAttribute(buf.posArray.slice(0, vCount * 3), 3)
          );
          expGeo.setAttribute(
            'normal',
            new THREE.BufferAttribute(buf.normArray.slice(0, vCount * 3), 3)
          );
          expGeo.setAttribute(
            'color',
            new THREE.BufferAttribute(buf.colArray.slice(0, vCount * 3), 3)
          );
          const expMat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.78,
            metalness: 0.0,
            side: THREE.DoubleSide,
          });
          const expCharMesh = new THREE.Mesh(expGeo, expMat);
          expCharMesh.name = 'personagem_base_3d';
          exportRoot.add(expCharMesh);

          const propClone = activePropGroupRef.current?.clone(true) ?? null;
          if (propClone) {
            exportRoot.add(propClone);
          }

          const exporter = new GLTFExporter();
          exporter.parse(
            exportRoot,
            (result) => {
              expGeo.dispose();
              expMat.dispose();
              if (result instanceof ArrayBuffer) {
                const blob = new Blob([result], { type: 'model/gltf-binary' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'personagem_anime_casual_3d.glb';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }
            },
            () => {
              expGeo.dispose();
              expMat.dispose();
            },
            { binary: true }
          );
        },

        captureFourViewAuditSheet: () => {
          const prevCamPos = camera.position.clone();
          const prevTarget = controls.target.clone();
          const prevGoalActive = cameraGoalRef.current.active;
          cameraGoalRef.current.active = false;

          const tileW = 720;
          const tileH = 540;
          const sheetCanvas = document.createElement('canvas');
          sheetCanvas.width = tileW * 2;
          sheetCanvas.height = tileH * 2;
          const ctx = sheetCanvas.getContext('2d');
          if (!ctx) return;

          const views: Hollow3DCameraOrbitPreset[] = [
            'front0',
            'fatia8_45',
            'side90',
            'back180',
          ];

          const fullW = renderer.domElement.clientWidth || width;
          const fullH = renderer.domElement.clientHeight || height;
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, fullW, fullH);

          views.forEach((vId, idx) => {
            const coords = computeOrbitCameraCoords('full', vId, parkHairAside);
            controls.target.set(coords.tx, coords.ty, coords.tz);
            camera.position.set(coords.cx, coords.cy, coords.cz);
            controls.update();
            renderer.render(scene, camera);

            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const dx = col * tileW;
            const dy = row * tileH;
            ctx.drawImage(renderer.domElement, dx, dy, tileW, tileH);

            ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
            ctx.lineWidth = 2;
            ctx.strokeRect(dx, dy, tileW, tileH);

            const label = GENSHIN_STUDIO_ORBIT_ANGLES[vId].label;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.fillRect(dx + 14, dy + 14, 155, 28);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText(label, dx + 24, dy + 33);
          });

          // Restaura câmera original do usuário imediatamente
          controls.target.copy(prevTarget);
          camera.position.copy(prevCamPos);
          controls.update();
          cameraGoalRef.current.active = prevGoalActive;
          renderer.render(scene, camera);

          const url = sheetCanvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = url;
          a.download = 'prancha_auditoria_4_vistas_3d.png';
          a.click();
        },

        resetPropTransform: () => {
          const prop = activePropGroupRef.current;
          if (!prop || activePropIdRef.current === 'none') return;
          const fresh = buildStudioPropGroup(
            activePropIdRef.current,
            isSoftwareGlRef.current,
            contactShadowTex
          );
          if (fresh) {
            prop.position.copy(fresh.position);
            prop.rotation.copy(fresh.rotation);
            prop.scale.copy(fresh.scale);
            disposeObject3DTree(fresh);
          }
        },
      };
    }

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      renderer.domElement.removeEventListener('dblclick', handleDoubleClick);
      controls.removeEventListener('start', onControlsStart);
      tControls.removeEventListener('dragging-changed', onTransformDraggingChanged);
      cancelAnimationFrame(frameTimerId);
      clearTimeout(frameTimerId);
      if (activeSync) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.deleteSync === 'function') {
          gl.deleteSync(activeSync);
        }
        activeSync = null;
      }

      tControls.detach();
      tControls.dispose();
      controls.dispose();
      if (activePropGroupRef.current) {
        disposeObject3DTree(activePropGroupRef.current);
        activePropGroupRef.current = null;
      }
      contactShadowTex.dispose();
      floorShadowGeo.dispose();
      floorShadowMat.dispose();
      shadowReceiverGeo.dispose();
      shadowReceiverMat.dispose();
      envTarget.dispose();
      refPlaneGeo.dispose();
      refFrontMat.dispose();
      refSideMat.dispose();
      refBackMat.dispose();
      refFrontTex.dispose();
      refSideTex.dispose();
      refBackTex.dispose();
      refBackdropMatsRef.current = null;
      lmLineGeo.dispose();
      lmLineMat.dispose();
      lmPtGeo.dispose();
      lmPtMat.dispose();
      buffersRef.current?.geo.dispose();
      buffersRef.current?.wireGeo.dispose();
      buffersRef.current = null;
      mat.dispose();
      wireMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      turnaroundCamRef.current = null;
      controlsRef.current = null;
      transformControlsRef.current = null;
      propHostRef.current = null;
      characterMeshRef.current = null;
      characterMatRef.current = null;
      wireRef.current = null;
      refBackdropGroupRef.current = null;
      landmarkerGroupRef.current = null;
      if (actionsRefOut) actionsRefOut.current = null;
    };
  }, []);

  // Troca a personagem procedural ativa se houver mudança de variante sem recriar o WebGLRenderer
  useEffect(() => {
    if (loadedVariantRef.current === characterVariant) return;
    loadedVariantRef.current = characterVariant;

    const charMesh = characterMeshRef.current;
    const wireMesh = wireRef.current;
    const oldBuf = buffersRef.current;
    const lmGroup = landmarkerGroupRef.current;
    const backdropMats = refBackdropMatsRef.current;
    if (!charMesh || !wireMesh || !oldBuf) return;

    const model = buildGenshinCurvedFlowFront3D('blue_genshin');
    const maxTris = model.triangles.length;
    const posArray = new Float32Array(maxTris * 9);
    const normArray = new Float32Array(maxTris * 9);
    const colArray = new Float32Array(maxTris * 9);
    const wireArray = new Float32Array(maxTris * 18);

    const newGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArray, 3);
    const normAttr = new THREE.BufferAttribute(normArray, 3);
    const colAttr = new THREE.BufferAttribute(colArray, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    newGeo.setAttribute('position', posAttr);
    newGeo.setAttribute('normal', normAttr);
    newGeo.setAttribute('color', colAttr);

    const newWireGeo = new THREE.BufferGeometry();
    const wireAttr = new THREE.BufferAttribute(wireArray, 3);
    wireAttr.setUsage(THREE.DynamicDrawUsage);
    newWireGeo.setAttribute('position', wireAttr);

    charMesh.geometry = newGeo;
    wireMesh.geometry = newWireGeo;
    oldBuf.geo.dispose();
    oldBuf.wireGeo.dispose();

    const newBuf: CurvedFlowGpuBuffers = {
      model,
      posArray,
      normArray,
      colArray,
      wireArray,
      posAttr,
      normAttr,
      colAttr,
      wireAttr,
      geo: newGeo,
      wireGeo: newWireGeo,
      gazeSlots: [],
      eyelidSlots: [],
      visibleTriCount: 0,
    };
    buffersRef.current = newBuf;

    // Atualiza marcadores faciais 3D (olhos/boca)
    if (lmGroup) {
      const segCount = model.landmarkWireSegments3D.length;
      const lmLinePos = new Float32Array(segCount * 6);
      for (let i = 0; i < segCount; i++) {
        const seg = model.landmarkWireSegments3D[i];
        lmLinePos[i * 6] = seg.a[0];
        lmLinePos[i * 6 + 1] = seg.a[1];
        lmLinePos[i * 6 + 2] = seg.a[2];
        lmLinePos[i * 6 + 3] = seg.b[0];
        lmLinePos[i * 6 + 4] = seg.b[1];
        lmLinePos[i * 6 + 5] = seg.b[2];
      }
      const ptCount = model.landmarkPoints3D.length;
      const lmPtPos = new Float32Array(ptCount * 3);
      for (let i = 0; i < ptCount; i++) {
        const p = model.landmarkPoints3D[i];
        lmPtPos[i * 3] = p.pos[0];
        lmPtPos[i * 3 + 1] = p.pos[1];
        lmPtPos[i * 3 + 2] = p.pos[2] + 0.5;
      }
      const lineObj = lmGroup.children[0] as THREE.LineSegments | undefined;
      const ptObj = lmGroup.children[1] as THREE.Points | undefined;
      if (lineObj) {
        const oldG = lineObj.geometry;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(lmLinePos, 3));
        lineObj.geometry = g;
        oldG.dispose();
      }
      if (ptObj) {
        const oldG = ptObj.geometry;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(lmPtPos, 3));
        ptObj.geometry = g;
        oldG.dispose();
      }
    }

    // Troca planos ortográficos de referência
    if (backdropMats) {
      const loader = new THREE.TextureLoader();
      const fSrc = genshinFrontImg;
      const sSrc = genshinSideImg;
      const bSrc = genshinBackImg;

      const swapMap = (mat: THREE.MeshBasicMaterial, src: string) => {
        const oldMap = mat.map;
        const nextTex = loader.load(src);
        nextTex.colorSpace = THREE.SRGBColorSpace;
        mat.map = nextTex;
        mat.needsUpdate = true;
        oldMap?.dispose();
      };
      swapMap(backdropMats.front, fSrc);
      swapMap(backdropMats.side, sSrc);
      swapMap(backdropMats.back, bSrc);
    }

    const visibleTris = syncCurvedFlowBuffers(
      newBuf,
      lastPoseRef.current,
      visibleLayers,
      parkClothesAside,
      parkHairAside,
      explodeAmount,
      paintMode,
      openShell3D
    );
    onStatsReadyRef.current?.({
      vertices: visibleTris * 3,
      triangles: visibleTris,
      landmarks: newBuf.model.landmarkPoints3D.length,
    });
  }, [
    characterVariant,
    visibleLayers,
    parkClothesAside,
    parkHairAside,
    explodeAmount,
    paintMode,
    openShell3D,
  ]);

  // Sincroniza buffers da personagem ao mudar pose/camadas/modo
  useEffect(() => {
    const buf = buffersRef.current;
    if (!buf) return;

    const pose: Genshin3DArticulationPose = {
      mouthOpen: mouthOpen3D,
      smile: smile3D,
      blink: blink3D,
      fingerCurl: fingerCurl3D,
      thumbPose: thumbPose3D,
      armRaise: armRaise3D,
      eyeLookX: eyeGazeRef.current.x,
      eyeLookY: eyeGazeRef.current.y,
    };
    lastPoseRef.current = pose;

    const visibleTris = syncCurvedFlowBuffers(
      buf,
      pose,
      visibleLayers,
      parkClothesAside,
      parkHairAside,
      explodeAmount,
      paintMode,
      openShell3D
    );
    onStatsReadyRef.current?.({
      vertices: visibleTris * 3,
      triangles: visibleTris,
      landmarks: buf.model.landmarkPoints3D.length,
    });
  }, [
    mouthOpen3D,
    smile3D,
    blink3D,
    fingerCurl3D,
    thumbPose3D,
    armRaise3D,
    visibleLayers,
    parkClothesAside,
    parkHairAside,
    explodeAmount,
    paintMode,
    openShell3D,
  ]);

  // Troca objeto procedural 3D do estúdio sob demanda (com limpeza de memória GPU)
  useEffect(() => {
    activePropIdRef.current = activePropId;
    const host = propHostRef.current;
    const tControls = transformControlsRef.current;
    const shadowTex = contactShadowTexRef.current;
    if (!host || !tControls || !shadowTex) return;

    tControls.detach();
    if (activePropGroupRef.current) {
      host.remove(activePropGroupRef.current);
      disposeObject3DTree(activePropGroupRef.current);
      activePropGroupRef.current = null;
    }

    const built = buildStudioPropGroup(activePropId, isSoftwareGlRef.current, shadowTex);
    if (built) {
      host.add(built);
      activePropGroupRef.current = built;
      if (propTransformModeRef.current !== 'off') {
        tControls.setMode(propTransformModeRef.current);
        tControls.attach(built);
      }
    }

    if (floorShadowMeshRef.current) {
      floorShadowMeshRef.current.visible = activePropId !== 'studio_stage';
    }
  }, [activePropId]);

  // Conecta/desconecta TransformControls (Mover/Girar/Escalar) no objeto procedural ativo
  useEffect(() => {
    propTransformModeRef.current = propTransformMode;
    const tControls = transformControlsRef.current;
    const propGroup = activePropGroupRef.current;
    if (!tControls) return;

    if (!propGroup || propTransformMode === 'off') {
      tControls.detach();
      return;
    }
    tControls.setMode(propTransformMode);
    tControls.attach(propGroup);
  }, [propTransformMode, activePropId]);

  useEffect(() => {
    if (refBackdropGroupRef.current) {
      refBackdropGroupRef.current.visible = showRefBackdrop;
    }
    if (landmarkerGroupRef.current) {
      landmarkerGroupRef.current.visible = showFaceLandmarker;
    }
  }, [showRefBackdrop, showFaceLandmarker, characterVariant]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    }
    if (characterMatRef.current) {
      const rad = (lightAngleDeg * Math.PI) / 180;
      const kx = Math.sin(rad) * 0.85;
      const ky = 0.52;
      const kz = Math.cos(rad) * 0.72;
      const modeVal =
        styleMode === 'normal' ? 3.0 : styleMode === 'zonas' ? 2.0 : styleMode === 'argila' ? 1.0 : 0.0;
      characterMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      characterMatRef.current.uniforms.uOpenShell.value = openShell3D ? 1.0 : 0.0;
      characterMatRef.current.uniforms.uStyleMode.value = modeVal;
      characterMatRef.current.uniforms.uShadowStrength.value = shadowStrength;
      characterMatRef.current.uniforms.uKeyDir.value.set(kx, ky, kz).normalize();
      characterMatRef.current.uniforms.uRimDir.value.set(-kx, 0.35, -kz).normalize();
      characterMatRef.current.uniforms.uPaintStrength.value =
        paintMode === 'celFlat' || paintMode === 'lineart' ? 0.12 : 1.0;
    }
    if (wireRef.current) {
      wireRef.current.visible = showWireframe;
      const mat = wireRef.current.material as THREE.LineBasicMaterial;
      mat.color.setHex(darkBg ? 0x94a3b8 : 0x0f172a);
      mat.opacity = 0.42;
    }
  }, [darkBg, showWireframe, openShell3D, paintMode, styleMode, lightAngleDeg, shadowStrength]);

  // Dispara transição suave de câmera para o preset escolhido
  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current) return;
    if (orbitPreset === 'turnaround3') {
      cameraGoalRef.current.active = false;
      return;
    }
    const coords = computeOrbitCameraCoords(
      focusPreset,
      orbitPreset,
      parkHairAside
    );
    _camGoalTarget.set(coords.tx, coords.ty, coords.tz);
    _camGoalPos.set(coords.cx, coords.cy, coords.cz);
    cameraGoalRef.current.active = true;
  }, [orbitPreset, focusPreset, resetSignal, parkHairAside, characterVariant]);

  // Unused scratch vector guard to keep strict TS happy
  void _tmpVecB;

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden">
      <div
        ref={containerRef}
        className={`w-full h-full ${
          orbitPreset === 'turnaround3' ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
      />
      {orbitPreset === 'turnaround3' && (
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3">
          {['Frente 0° · GPU', 'Lateral 90° · GPU', 'Costas 180° · GPU'].map((label, idx) => (
            <div
              key={label}
              className={`relative flex justify-center pt-16 ${
                idx > 0
                  ? darkBg
                    ? 'border-l border-white/10'
                    : 'border-l border-slate-900/10'
                  : ''
              }`}
            >
              <span
                className={`h-fit px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide ${
                  darkBg
                    ? 'bg-[#0f1928]/80 text-slate-200 border border-slate-700/60'
                    : 'bg-white/85 text-slate-700 border border-slate-900/10'
                }`}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
