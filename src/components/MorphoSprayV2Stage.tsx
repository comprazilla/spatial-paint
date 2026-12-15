import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Hand,
  Image as ImageIcon,
  Magnet,
  PersonStanding,
  RotateCcw,
  Shirt,
  Smile,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { detectSoftwareWebGL } from '../engine/webglDetect';
import { CLOTH_PALETTES } from '../engine/clothLayer';
import { SHORTS_PALETTES } from '../engine/shortsLayer';
import {
  KIRA_DEFAULT_CLOTH,
  KIRA_DEFAULT_SHORTS,
} from '../engine/kiraShowroomOutfit';
import type {
  ClothingColorId,
  ClothingLayerState,
  NecklineStyleId,
  ShortsColorId,
  ShortsLayerState,
} from '../engine/types';
import {
  applyMannequinLayerVisibility,
  applyMannequinVisualMode,
  buildMorphoMannequinGPU,
  createMannequinSmoothState,
  stepMannequinRigGPU,
  syncMannequinLighting,
  type MannequinActionId,
  type MannequinCharacterGPU,
  type MannequinVariant,
  type MannequinVisualMode,
} from '../engine/morphoMannequinAssembler';
import { triggerUniversalSpeech } from '../playground/animationEngine';
import { DEFAULT_RIG_OVERRIDES } from '../playground/presets';
import type { ExpressionId, ManualRigOverrides } from '../playground/types';
import type {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

import sheet1OrigUrl from '../assets/images/maya_v2_sheet1_mannequin_vertical.png';

export interface MorphoSprayV2StageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  autoRotate: boolean;
  onTriangleCountChange?: (tris: number) => void;
  stageRef?: React.MutableRefObject<UnifiedStageHandle | null>;
}

function buildContactShadowDisc(radiusM: number): THREE.Mesh {
  const segs = 24;
  const positions = new Float32Array((segs + 1) * 3);
  const alphas = new Float32Array(segs + 1);
  const indices: number[] = [];

  positions[0] = 0;
  positions[1] = 0.0015;
  positions[2] = 0;
  alphas[0] = 1.0;

  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const idx = i + 1;
    positions[idx * 3] = Math.cos(a) * radiusM;
    positions[idx * 3 + 1] = 0.0015;
    positions[idx * 3 + 2] = Math.sin(a) * radiusM;
    alphas[idx] = 0.0;
    const nextIdx = i + 1 < segs ? idx + 1 : 1;
    indices.push(0, nextIdx, idx);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aFalloff', new THREE.BufferAttribute(alphas, 1));
  geom.setIndex(indices);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0.28 },
    },
    vertexShader: `
      attribute float aFalloff;
      varying float vFalloff;
      void main() {
        vFalloff = aFalloff;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vFalloff;
      void main() {
        float a = vFalloff * vFalloff * uOpacity;
        gl_FragColor = vec4(0.06, 0.07, 0.11, a);
      }
    `,
  });

  const disc = new THREE.Mesh(geom, mat);
  disc.renderOrder = 1;
  return disc;
}

export const MorphoSprayV2Stage: React.FC<MorphoSprayV2StageProps> = ({
  darkBg,
  styleMode,
  lighting,
  rig,
  showHair: studioShowHair,
  showOutfit: studioShowOutfit,
  showWireframe: studioShowWireframe,
  autoRotate,
  onTriangleCountChange,
  stageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [characterVariant, setCharacterVariant] = useState<MannequinVariant>('kira');
  const [localHair, setLocalHair] = useState<boolean>(studioShowHair);
  const [localOutfit, setLocalOutfit] = useState<boolean>(studioShowOutfit);
  const [showBandeau, setShowBandeau] = useState<boolean>(true);
  const [visualMode, setVisualMode] = useState<MannequinVisualMode>('pintado');
  const [localWire, setLocalWire] = useState<boolean>(false);
  const [showSheet1, setShowSheet1] = useState<boolean>(false);
  const [action, setAction] = useState<MannequinActionId>('idle');
  const [expression, setExpression] = useState<ExpressionId>('smile');
  const [rigOverrides, setRigOverrides] = useState<ManualRigOverrides>(DEFAULT_RIG_OVERRIDES);
  const [speechText, setSpeechText] = useState<string>(
    'Olá! Meu rig completo de 80 ossos e expressões está ativo.',
  );
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [holdBlink, setHoldBlink] = useState<boolean>(false);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [inspectorTab, setInspectorTab] = useState<'outfit' | 'expressions' | 'rig'>('outfit');
  const [kiraCloth, setKiraCloth] = useState<ClothingLayerState>(KIRA_DEFAULT_CLOTH);
  const [kiraShorts, setKiraShorts] = useState<ShortsLayerState>(KIRA_DEFAULT_SHORTS);

  useEffect(() => {
    setLocalHair(studioShowHair);
  }, [studioShowHair]);

  useEffect(() => {
    setLocalOutfit(studioShowOutfit);
  }, [studioShowOutfit]);

  useEffect(() => {
    if (characterVariant !== 'kira' && inspectorTab === 'outfit') {
      setInspectorTab('expressions');
    }
  }, [characterVariant, inspectorTab]);

  // Sync studio styleMode -> visualMode
  useEffect(() => {
    if (styleMode === 'argila') setVisualMode('argila');
    else if (styleMode === 'zonas') setVisualMode('zonas');
    else if (styleMode === 'normal') setVisualMode('normal');
    else setVisualMode('pintado');
  }, [styleMode]);

  const prevParentRigRef = useRef<UnifiedRigState>(rig);

  // Sync parent studio Step 2 controls -> imported Gerador 80-bone rig & expressions (only on deltas)
  useEffect(() => {
    const prev = prevParentRigRef.current;
    prevParentRigRef.current = rig;

    if (rig.action !== prev.action) {
      if (rig.action === 'walk') setAction('walk');
      else if (rig.action === 'armsUp') setAction('arms');
      else if (rig.action === 'idle') setAction('idle');
    }

    if (rig.expression !== prev.expression) {
      if (rig.expression === 'serio') {
        setExpression('neutral');
        setAction((cur) => (cur === 'talk' ? 'idle' : cur));
      } else if (rig.expression === 'sorrir') {
        setExpression('smile');
        setAction((cur) => (cur === 'talk' ? 'idle' : cur));
      } else if (rig.expression === 'falando') {
        setAction('talk');
      } else if (rig.expression === 'piscar') {
        setExpression('blink');
      }
    }

    const patch: Partial<ManualRigOverrides> = {};
    if (rig.armPose !== prev.armPose) {
      const lift = rig.action === 'armsUp' ? 0 : rig.armPose * 1.35;
      patch.armRaiseL = lift;
      patch.armRaiseR = lift;
    }
    if (rig.fingerCurl !== prev.fingerCurl) {
      patch.thumbCurl = rig.fingerCurl;
      patch.indexCurl = rig.fingerCurl;
      patch.middleCurl = rig.fingerCurl;
      patch.ringCurl = rig.fingerCurl;
      patch.pinkyCurl = rig.fingerCurl;
    }
    if (rig.smile !== prev.smile) patch.smile = rig.smile;
    if (rig.mouthOpen !== prev.mouthOpen) patch.mouthOpen = rig.mouthOpen;
    if (rig.blink !== prev.blink) patch.blink = rig.blink;
    if (rig.eyeGazeX !== prev.eyeGazeX) patch.eyeYaw = rig.eyeGazeX * 0.42;
    if (rig.headYaw !== prev.headYaw) patch.headYaw = rig.headYaw * 0.85;
    if (rig.headPitch !== prev.headPitch) patch.headPitch = rig.headPitch * 0.55;

    if (Object.keys(patch).length > 0) {
      setRigOverrides((cur) => ({ ...cur, ...patch }));
    }
  }, [rig]);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const mannequinRef = useRef<MannequinCharacterGPU | null>(null);
  const smoothStateRef = useRef(createMannequinSmoothState());

  // Zero-closure refs for 60 FPS RAF loop
  const actionRef = useRef<MannequinActionId>(action);
  const expressionRef = useRef<ExpressionId>(expression);
  const rigOverridesRef = useRef<ManualRigOverrides>(rigOverrides);
  const holdBlinkRef = useRef<boolean>(holdBlink);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const pausedRef = useRef<boolean>(rig.paused);
  const variantRef = useRef<MannequinVariant>(characterVariant);
  const kiraClothRef = useRef<ClothingLayerState>(kiraCloth);
  const localOutfitRef = useRef<boolean>(localOutfit);

  actionRef.current = action;
  expressionRef.current = expression;
  rigOverridesRef.current = rigOverrides;
  holdBlinkRef.current = holdBlink;
  autoRotateRef.current = autoRotate;
  pausedRef.current = rig.paused;
  variantRef.current = characterVariant;
  kiraClothRef.current = kiraCloth;
  localOutfitRef.current = localOutfit;

  const updateRigOverride = <K extends keyof ManualRigOverrides>(
    key: K,
    value: ManualRigOverrides[K],
  ) => {
    setRigOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const applyHandPreset = (preset: 'open' | 'relaxed' | 'fist' | 'point') => {
    if (preset === 'open') {
      setRigOverrides((p) => ({
        ...p,
        thumbCurl: 0,
        indexCurl: 0,
        middleCurl: 0,
        ringCurl: 0,
        pinkyCurl: 0,
        fingerSpread: 0.72,
      }));
    } else if (preset === 'relaxed') {
      setRigOverrides((p) => ({
        ...p,
        thumbCurl: 0.14,
        indexCurl: 0.18,
        middleCurl: 0.24,
        ringCurl: 0.30,
        pinkyCurl: 0.36,
        fingerSpread: 0.38,
      }));
    } else if (preset === 'fist') {
      setRigOverrides((p) => ({
        ...p,
        thumbCurl: 0.78,
        indexCurl: 0.98,
        middleCurl: 1.0,
        ringCurl: 1.0,
        pinkyCurl: 1.0,
        fingerSpread: 0.15,
      }));
    } else {
      setRigOverrides((p) => ({
        ...p,
        thumbCurl: 0.65,
        indexCurl: 0.04,
        middleCurl: 0.96,
        ringCurl: 0.98,
        pinkyCurl: 1.0,
        fingerSpread: 0.30,
      }));
    }
  };

  const handleSpeak = () => {
    setAction('talk');
    setIsSpeaking(true);
    const gender = characterVariant === 'dante' || characterVariant === 'male' ? 'male' : 'female';
    triggerUniversalSpeech(speechText, gender, smoothStateRef.current.animState, () => {
      setIsSpeaking(false);
    });
  };

  const effectiveWire = localWire || studioShowWireframe;

  const currentAngleRef = useRef<UnifiedCameraAngle>('front');
  const currentFocusRef = useRef<UnifiedFocusId>('full');

  const frameCamera = (
    angle: UnifiedCameraAngle = currentAngleRef.current,
    focus: UnifiedFocusId = currentFocusRef.current,
    variantOverride?: MannequinVariant,
  ) => {
    currentAngleRef.current = angle;
    currentFocusRef.current = focus;
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;

    const v = variantOverride ?? variantRef.current;
    const isKira = v === 'kira';
    const isDante = v === 'dante';
    const isMale = v === 'male';
    let cy = isDante ? 0.89 : isMale ? 0.85 : isKira ? 0.83 : 0.81;
    let cz = 0.0;
    let dist = isDante ? 4.08 : isMale ? 3.95 : 3.85;

    if (focus === 'face') {
      cy = isDante ? 1.695 : isMale ? 1.635 : isKira ? 1.545 : 1.575;
      cz = 0.02;
      dist = isDante ? 0.60 : 0.56;
    } else if (focus === 'hands') {
      cy = isDante ? 0.91 : isMale ? 0.87 : isKira ? 0.90 : 0.84;
      cz = 0.02;
      dist = isDante ? 1.38 : 1.28;
    } else if (focus === 'feet') {
      cy = isDante ? 0.20 : isKira ? 0.14 : 0.19;
      cz = 0.03;
      dist = isDante ? 1.12 : isKira ? 0.96 : 1.08;
    }

    const az =
      angle === 'front'
        ? 0
        : angle === 'profile'
          ? Math.PI * 0.5
          : angle === 'back'
            ? Math.PI
            : 0.36;
    const elev = focus === 'face' ? 0.02 : 0.04;

    ctrls.target.set(0, cy, cz);
    cam.position.set(
      Math.sin(az) * Math.cos(elev) * dist,
      cy + Math.sin(elev) * dist,
      cz + Math.cos(az) * Math.cos(elev) * dist,
    );
    ctrls.update();
  };

  // Expose UnifiedStageHandle to parent studio
  useEffect(() => {
    if (!stageRef) return;
    stageRef.current = {
      selectAngle: (ang) => frameCamera(ang, currentFocusRef.current),
      selectFocus: (foc) => frameCamera(currentAngleRef.current, foc),
      zoomBy: (factor) => {
        const cam = cameraRef.current;
        const ctrls = controlsRef.current;
        if (!cam || !ctrls) return;
        const dir = cam.position.clone().sub(ctrls.target);
        dir.multiplyScalar(factor);
        const len = Math.max(0.32, Math.min(6.5, dir.length()));
        dir.setLength(len);
        cam.position.copy(ctrls.target).add(dir);
        ctrls.update();
      },
      resetCamera: () => frameCamera('front', 'full'),
      exportPng: () => {
        const ren = rendererRef.current;
        const sc = sceneRef.current;
        const cam = cameraRef.current;
        if (!ren || !sc || !cam) return;
        ren.render(sc, cam);
        const url = ren.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download =
          variantRef.current === 'kira'
            ? 'kira_fit_v3.png'
            : variantRef.current === 'dante'
              ? 'dante_urbano_v2.png'
              : variantRef.current === 'male'
                ? 'masculino_casual_v2.png'
                : 'morphospray_v2_manequim.png';
        a.click();
      },
    };
    return () => {
      if (stageRef) stageRef.current = null;
    };
  }, [stageRef]);

  // Mount Three.js WebGL Stage + 60 FPS GPU-Skinned Mannequin
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isSw = detectSoftwareWebGL();
    const width = Math.max(1, el.clientWidth);
    const height = Math.max(1, el.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSw ? 1 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? '#111622' : '#ebe6dc');
    sceneRef.current = scene;

    // Soft studio IBL + directional key/fill lighting (for Clay/Zones/Normal & subtle Cel spec)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const hemi = new THREE.HemisphereLight(0xfff7ed, 0x3b4252, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.45);
    keyLight.position.set(-1.6, 2.2, 2.5);
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rimLight.position.set(1.8, 1.6, -2.2);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(4.8, 24, 0x6b7280, 0x374151);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = darkBg ? 0.22 : 0.14;
    scene.add(grid);

    const shadowDisc = buildContactShadowDisc(0.55);
    scene.add(shadowDisc);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.04, 30);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 0.28;
    controls.maxDistance = 7.0;
    controlsRef.current = controls;

    // Build initial character + Showroom Magnetic Outfit & Sculpted 3D Hair
    const mannequin = buildMorphoMannequinGPU(variantRef.current);
    applyMannequinLayerVisibility(mannequin, localHair, localOutfit, showBandeau, kiraCloth, kiraShorts);
    syncMannequinLighting(
      mannequin,
      lighting.lightAngleDeg,
      lighting.shadowStrength,
      visualMode,
      !(localOutfit && kiraCloth.enabled) && showBandeau,
    );
    applyMannequinVisualMode(
      mannequin,
      visualMode,
      effectiveWire,
      showBandeau,
      kiraCloth,
      kiraShorts,
      localOutfit,
    );
    mannequinRef.current = mannequin;
    scene.add(mannequin.rootGroup);

    const baseLayerTris = Object.values(mannequin.layers).reduce((s, l) => s + l.triangleCount, 0);
    onTriangleCountChange?.(baseLayerTris + (mannequin.kiraShowroomOutfit?.triangleCount ?? 0));
    frameCamera('front', 'full', variantRef.current);

    const onResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(1, containerRef.current.clientWidth);
      const h = Math.max(1, containerRef.current.clientHeight);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastT = performance.now();
    let animClock = 0;

    const scheduleNext = () => {
      if (disposed) return;
      if (isSw) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 0);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001));
      lastT = now;
      if (!pausedRef.current) animClock += dt;

      if (mannequinRef.current) {
        stepMannequinRigGPU(
          mannequinRef.current,
          actionRef.current,
          expressionRef.current,
          rigOverridesRef.current,
          holdBlinkRef.current,
          animClock,
          smoothStateRef.current,
          dt,
          kiraClothRef.current,
          localOutfitRef.current,
          pausedRef.current,
        );
      }

      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.6;
      controls.update();
      renderer.render(scene, camera);
      scheduleNext();
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      controls.dispose();
      if (mannequinRef.current) {
        scene.remove(mannequinRef.current.rootGroup);
        mannequinRef.current.dispose();
        mannequinRef.current = null;
      }
      envTex.dispose();
      pmrem.dispose();
      shadowDisc.geometry.dispose();
      (shadowDisc.material as THREE.Material).dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap character cleanly when switching between Masculino & Feminina
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (mannequinRef.current?.variant === characterVariant) return;

    if (mannequinRef.current) {
      scene.remove(mannequinRef.current.rootGroup);
      mannequinRef.current.dispose();
      mannequinRef.current = null;
    }

    const nextMannequin = buildMorphoMannequinGPU(characterVariant);
    smoothStateRef.current.blendInitialized = false;
    applyMannequinLayerVisibility(nextMannequin, localHair, localOutfit, showBandeau, kiraCloth, kiraShorts);
    syncMannequinLighting(
      nextMannequin,
      lighting.lightAngleDeg,
      lighting.shadowStrength,
      visualMode,
      !(localOutfit && kiraCloth.enabled) && showBandeau,
    );
    applyMannequinVisualMode(
      nextMannequin,
      visualMode,
      effectiveWire,
      showBandeau,
      kiraCloth,
      kiraShorts,
      localOutfit,
    );
    mannequinRef.current = nextMannequin;
    scene.add(nextMannequin.rootGroup);

    const nextBaseTris = Object.values(nextMannequin.layers).reduce((s, l) => s + l.triangleCount, 0);
    onTriangleCountChange?.(nextBaseTris + (nextMannequin.kiraShowroomOutfit?.triangleCount ?? 0));
    frameCamera(currentAngleRef.current, currentFocusRef.current, characterVariant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterVariant]);

  // Update background & dynamic lighting
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? '#111622' : '#ebe6dc');
    }
    if (keyLightRef.current) {
      const azRad = (lighting.lightAngleDeg * Math.PI) / 180;
      const elevRad = (28 * Math.PI) / 180;
      keyLightRef.current.position.set(
        Math.sin(azRad) * Math.cos(elevRad) * 3.2,
        Math.sin(elevRad) * 3.2 + 0.8,
        Math.cos(azRad) * Math.cos(elevRad) * 3.2,
      );
    }
    if (mannequinRef.current) {
      const wearingTop = mannequinRef.current.kiraShowroomOutfit
        ? localOutfit && kiraCloth.enabled
        : localOutfit;
      syncMannequinLighting(
        mannequinRef.current,
        lighting.lightAngleDeg,
        lighting.shadowStrength,
        visualMode,
        !wearingTop && showBandeau,
      );
    }
  }, [darkBg, lighting.lightAngleDeg, lighting.shadowStrength, visualMode, showBandeau, localOutfit, kiraCloth.enabled]);

  // Apply layer visibility (hair, magnetic outfit, bandeau), visual mode & wireframe
  useEffect(() => {
    const man = mannequinRef.current;
    if (!man) return;
    applyMannequinLayerVisibility(man, localHair, localOutfit, showBandeau, kiraCloth, kiraShorts);
    applyMannequinVisualMode(
      man,
      visualMode,
      effectiveWire,
      showBandeau,
      kiraCloth,
      kiraShorts,
      localOutfit,
    );
    if (man.kiraShowroomOutfit) {
      const baseLayerTris = Object.values(man.layers).reduce((s, l) => s + l.triangleCount, 0);
      onTriangleCountChange?.(baseLayerTris + man.kiraShowroomOutfit.triangleCount);
    }
  }, [localHair, localOutfit, visualMode, effectiveWire, showBandeau, kiraCloth, kiraShorts, onTriangleCountChange]);

  const panelBg = darkBg
    ? 'bg-[#161c2a] border-slate-700/80 text-slate-100'
    : 'bg-[#faf7f2] border-stone-300 text-stone-900';

  const btnBase = (active: boolean) =>
    active
      ? darkBg
        ? 'bg-amber-500 text-slate-950 font-semibold'
        : 'bg-stone-900 text-stone-50 font-semibold'
      : darkBg
        ? 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
        : 'bg-stone-200/90 text-stone-800 hover:bg-stone-300';

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Full-Viewport Three.js WebGL Stage */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Sheet 1 Reference Overlay */}
      {showSheet1 && (
        <div
          className={`absolute inset-0 z-20 flex flex-col items-center justify-center p-6 pb-28 ${
            darkBg ? 'bg-[#0e131e]' : 'bg-[#f1ece2]'
          }`}
        >
          <div className="w-full max-w-4xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold tracking-tight">
                MorphoSpray V2 — Folha 1 Vertical: Manequim Careca (FRONT 0° + SIDE 90° + FACE 0°)
              </div>
              <button
                type="button"
                onClick={() => setShowSheet1(false)}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${btnBase(false)}`}
              >
                Voltar ao 3D
              </button>
            </div>
            <div className={`rounded-lg border p-2 ${panelBg}`}>
              <img
                src={sheet1OrigUrl}
                alt="Folha 1 Manequim"
                className="w-full h-auto max-h-[66vh] object-contain rounded bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Minimal Left Inspection Rail — 100% Mannequin Focus */}
      <div className="absolute left-3 top-[104px] z-30 flex flex-col items-start gap-1.5 w-[178px]">
        {!dockOpen ? (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium shadow-md ${panelBg}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Manequim V2</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        ) : (
          <div className={`w-full rounded-xl border shadow-lg p-2.5 flex flex-col gap-2.5 ${panelBg}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-tight">
                {characterVariant === 'kira'
                  ? 'Kira Fit V3'
                  : characterVariant === 'dante'
                    ? 'Dante Urbano V2'
                    : characterVariant === 'male'
                      ? 'Masculino Casual V2'
                      : 'Loira Fitness V2'}
              </span>
              <button
                type="button"
                onClick={() => setDockOpen(false)}
                title="Minimizar"
                className="p-0.5 rounded opacity-70 hover:opacity-100"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Character Switcher */}
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  setShowSheet1(false);
                  setCharacterVariant('kira');
                }}
                className={`px-1.5 py-1 rounded-md text-[11px] transition-colors ${btnBase(characterVariant === 'kira')}`}
              >
                Kira Fit
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSheet1(false);
                  setCharacterVariant('dante');
                }}
                className={`px-1.5 py-1 rounded-md text-[11px] transition-colors ${btnBase(characterVariant === 'dante')}`}
              >
                Dante
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSheet1(false);
                  setCharacterVariant('male');
                }}
                className={`px-1.5 py-1 rounded-md text-[11px] transition-colors ${btnBase(characterVariant === 'male')}`}
              >
                Casual
              </button>
              <button
                type="button"
                onClick={() => setCharacterVariant('female')}
                className={`px-1.5 py-1 rounded-md text-[11px] transition-colors ${btnBase(characterVariant === 'female')}`}
              >
                Loira
              </button>
            </div>

            {/* Magnetic Outfit & Hair toggles */}
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
                Visual & Roupa Magnética
              </span>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setLocalOutfit((o) => !o)}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(localOutfit)}`}
                >
                  Roupa
                </button>
                <button
                  type="button"
                  onClick={() => setLocalHair((h) => !h)}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(localHair)}`}
                >
                  Cabelo
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setLocalOutfit(true);
                    setLocalHair(true);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(localOutfit && localHair)}`}
                >
                  Completa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLocalOutfit(false);
                    setLocalHair(false);
                    setShowBandeau(true);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(!localOutfit && !localHair)}`}
                >
                  Manequim
                </button>
              </div>
            </div>

            {/* Imported Universal 80-Bone GPU Rig Actions (Gerador de Personagem) */}
            <div className="flex flex-col gap-1 pt-1.5 border-t border-current/15">
              <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
                Rig 80 Ossos (Gerador)
              </span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['idle', 'Repouso'],
                    ['tpose', 'Posição T'],
                    ['arms', 'Braços'],
                    ['walk', 'Andar'],
                    ['dance', 'Dançar'],
                    ['cartwheel', 'Estrela'],
                    ['talk', 'Falar'],
                  ] as Array<[MannequinActionId, string]>
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAction(id)}
                    className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(action === id)}`}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setHoldBlink((b) => !b)}
                  className={`flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(holdBlink)}`}
                >
                  <Eye className="w-3 h-3" />
                  <span>{holdBlink ? 'Abrir' : 'Piscar'}</span>
                </button>
              </div>
            </div>

            {/* Inspection Modes + Sheet 1 Reference */}
            <div className="flex flex-col gap-1 pt-1.5 border-t border-current/15">
              <span className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
                Inspeção
              </span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['pintado', 'Pintado'],
                    ['argila', 'Argila'],
                    ['zonas', 'Zonas'],
                    ['dog', 'DoG'],
                  ] as Array<[MannequinVisualMode, string]>
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setShowSheet1(false);
                      setVisualMode(m);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(!showSheet1 && visualMode === m)}`}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setLocalWire((w) => !w)}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(effectiveWire)}`}
                >
                  Malha
                </button>
                {characterVariant === 'female' && (
                  <button
                    type="button"
                    onClick={() => setShowSheet1((s) => !s)}
                    className={`flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] transition-colors ${btnBase(showSheet1)}`}
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span>Folha 1</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tabbed Showroom Outfit + Imported Gerador 80-Bone Rig & Expressions Inspector */}
      <div className="absolute left-[198px] top-[104px] z-30 flex flex-col items-start gap-1.5 w-[236px] max-h-[calc(100vh-196px)] overflow-y-auto">
        {!inspectorOpen ? (
          <button
            type="button"
            onClick={() => setInspectorOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium shadow-md ${panelBg}`}
          >
            <PersonStanding className="w-3.5 h-3.5" />
            <span>{characterVariant === 'kira' ? 'Roupa & Rig 80' : 'Expressões & Rig 80'}</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        ) : (
          <div className={`w-full rounded-xl border shadow-lg p-2.5 flex flex-col gap-2.5 ${panelBg}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-tight">
                {inspectorTab === 'outfit' ? (
                  <Shirt className="w-3.5 h-3.5" />
                ) : inspectorTab === 'expressions' ? (
                  <Smile className="w-3.5 h-3.5" />
                ) : (
                  <PersonStanding className="w-3.5 h-3.5" />
                )}
                <span>Rig 80 · Gerador</span>
              </span>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                title="Minimizar"
                className="p-0.5 rounded opacity-70 hover:opacity-100"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Clean Inspector Mode Tabs */}
            <div
              className={`grid gap-1 p-0.5 rounded-lg bg-current/5 ${
                characterVariant === 'kira' ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {characterVariant === 'kira' && (
                <button
                  type="button"
                  onClick={() => setInspectorTab('outfit')}
                  className={`py-1 rounded-md text-[10.5px] transition-colors ${btnBase(
                    inspectorTab === 'outfit',
                  )}`}
                >
                  Roupa
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspectorTab('expressions')}
                className={`py-1 rounded-md text-[10.5px] transition-colors ${btnBase(
                  inspectorTab === 'expressions',
                )}`}
              >
                Expressões
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('rig')}
                className={`py-1 rounded-md text-[10.5px] transition-colors ${btnBase(
                  inspectorTab === 'rig',
                )}`}
              >
                Rig 80
              </button>
            </div>

            {/* TAB 1: MAGNETIC SHOWROOM OUTFIT (Kira Fit V3) */}
            {characterVariant === 'kira' && inspectorTab === 'outfit' && (
              <>
                {!localOutfit && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/15 text-[10.5px]">
                    <span className="opacity-75">Manequim sem roupa ativa.</span>
                    <button
                      type="button"
                      onClick={() => setLocalOutfit(true)}
                      className={`px-2 py-1 rounded-md text-[10px] ${btnBase(true)}`}
                    >
                      Vestir
                    </button>
                  </div>
                )}
                {localOutfit && (
                  <>
                    {/* Regata Magnética */}
                    <div className="flex flex-col gap-1.5 pt-1 border-t border-current/15">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold">Regata Magnética</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setKiraCloth((prev) => ({
                                ...prev,
                                showMagneticPins: !prev.showMagneticPins,
                              }))
                            }
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] transition-colors ${btnBase(
                              kiraCloth.enabled && kiraCloth.showMagneticPins,
                            )}`}
                          >
                            <Magnet className="w-2.5 h-2.5" />
                            <span>Imãs</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setKiraCloth((prev) => ({ ...prev, enabled: !prev.enabled }))
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] transition-colors ${btnBase(
                              kiraCloth.enabled,
                            )}`}
                          >
                            {kiraCloth.enabled ? 'Vestida' : 'Sem'}
                          </button>
                        </div>
                      </div>

                      {kiraCloth.enabled && (
                        <>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10.5px] opacity-75">Tecido</span>
                            <div className="flex items-center gap-1.5">
                              {(['linho', 'carvao', 'terracota', 'azul', 'rosa'] as ClothingColorId[]).map(
                                (cid) => {
                                  const cp = CLOTH_PALETTES[cid];
                                  const active = kiraCloth.color === cid;
                                  return (
                                    <button
                                      key={cid}
                                      type="button"
                                      title={cp.label}
                                      onClick={() =>
                                        setKiraCloth((prev) => ({ ...prev, color: cid }))
                                      }
                                      style={{ backgroundColor: cp.swatch }}
                                      className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                        active
                                          ? 'scale-115 ring-2 ring-amber-400 border-white'
                                          : 'border-current/30 hover:scale-110'
                                      }`}
                                    />
                                  );
                                },
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                ['redondo', 'Redondo'],
                                ['v', 'Em V'],
                                ['quadrado', 'Reto'],
                                ['alto', 'Alto'],
                              ] as Array<[NecklineStyleId, string]>
                            ).map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() =>
                                  setKiraCloth((prev) => ({ ...prev, necklineStyle: id }))
                                }
                                className={`py-1 rounded-md text-[9.5px] transition-colors ${btnBase(
                                  kiraCloth.necklineStyle === id,
                                )}`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Profundidade Decote</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round(kiraCloth.necklineDepth * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(kiraCloth.necklineDepth * 100)}
                              onChange={(e) =>
                                setKiraCloth((prev) => ({
                                  ...prev,
                                  necklineDepth: Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { label: 'Ajustada', v: 0.08, active: kiraCloth.looseness <= 0.2 },
                              {
                                label: 'Média',
                                v: 0.36,
                                active: kiraCloth.looseness > 0.2 && kiraCloth.looseness <= 0.65,
                              },
                              { label: 'Solta', v: 0.85, active: kiraCloth.looseness > 0.65 },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  setKiraCloth((prev) => ({ ...prev, looseness: opt.v }))
                                }
                                className={`py-1 rounded-md text-[10px] transition-colors ${btnBase(
                                  opt.active,
                                )}`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Ajuste ao Corpo</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round((1 - kiraCloth.looseness) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round((1 - kiraCloth.looseness) * 100)}
                              onChange={(e) =>
                                setKiraCloth((prev) => ({
                                  ...prev,
                                  looseness: 1 - Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Brisa do Tecido</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round(kiraCloth.breeze * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(kiraCloth.breeze * 100)}
                              onChange={(e) =>
                                setKiraCloth((prev) => ({
                                  ...prev,
                                  breeze: Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Shorts / Hotpants Baricêntrico */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-current/15">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold">Shorts · Hotpants</span>
                        <button
                          type="button"
                          onClick={() =>
                            setKiraShorts((prev) => ({ ...prev, enabled: !prev.enabled }))
                          }
                          className={`px-2 py-0.5 rounded-md text-[10px] transition-colors ${btnBase(
                            kiraShorts.enabled,
                          )}`}
                        >
                          {kiraShorts.enabled ? 'Vestido' : 'Sem'}
                        </button>
                      </div>

                      {kiraShorts.enabled && (
                        <>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10.5px] opacity-75">Sarja</span>
                            <div className="flex items-center gap-1.5">
                              {(['jeans', 'jeansClaro', 'preto', 'caqui', 'vinho'] as ShortsColorId[]).map(
                                (sid) => {
                                  const sp = SHORTS_PALETTES[sid];
                                  const active = kiraShorts.color === sid;
                                  return (
                                    <button
                                      key={sid}
                                      type="button"
                                      title={sp.label}
                                      onClick={() =>
                                        setKiraShorts((prev) => ({ ...prev, color: sid }))
                                      }
                                      style={{ backgroundColor: sp.swatch }}
                                      className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                        active
                                          ? 'scale-115 ring-2 ring-amber-400 border-white'
                                          : 'border-current/30 hover:scale-110'
                                      }`}
                                    />
                                  );
                                },
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { label: 'Hotpants', v: 0.08, active: kiraShorts.length <= 0.2 },
                              {
                                label: 'Curto',
                                v: 0.38,
                                active: kiraShorts.length > 0.2 && kiraShorts.length <= 0.65,
                              },
                              { label: 'Meia-Coxa', v: 0.92, active: kiraShorts.length > 0.65 },
                            ].map((lenOpt) => (
                              <button
                                key={lenOpt.label}
                                type="button"
                                onClick={() =>
                                  setKiraShorts((prev) => ({ ...prev, length: lenOpt.v }))
                                }
                                className={`py-1 rounded-md text-[10px] transition-colors ${btnBase(
                                  lenOpt.active,
                                )}`}
                              >
                                {lenOpt.label}
                              </button>
                            ))}
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Comprimento</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round(kiraShorts.length * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(kiraShorts.length * 100)}
                              onChange={(e) =>
                                setKiraShorts((prev) => ({
                                  ...prev,
                                  length: Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Altura da Cintura</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round(kiraShorts.rise * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(kiraShorts.rise * 100)}
                              onChange={(e) =>
                                setKiraShorts((prev) => ({
                                  ...prev,
                                  rise: Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="opacity-75">Folga nas Coxas</span>
                              <span className="font-mono tabular-nums opacity-70">
                                {Math.round(kiraShorts.fit * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(kiraShorts.fit * 100)}
                              onChange={(e) =>
                                setKiraShorts((prev) => ({
                                  ...prev,
                                  fit: Number(e.target.value) / 100,
                                }))
                              }
                              className="studio-range w-full"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {/* TAB 2: IMPORTED FACIAL EXPRESSIONS, EYE GAZE & SPEECH LIP-SYNC */}
            {inspectorTab === 'expressions' && (
              <div className="flex flex-col gap-2 pt-1 border-t border-current/15">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold opacity-75">Expressão Facial 3D</span>
                  <button
                    type="button"
                    onClick={() => {
                      setExpression('smile');
                      setHoldBlink(false);
                      setRigOverrides((p) => ({
                        ...p,
                        headYaw: 0,
                        headPitch: 0,
                        headRoll: 0,
                        neckBend: 0,
                        eyeYaw: 0,
                        eyePitch: 0,
                        blink: 0,
                        smile: DEFAULT_RIG_OVERRIDES.smile,
                        mouthOpen: 0,
                      }));
                    }}
                    className="inline-flex items-center gap-1 text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Resetar</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['smile', 'Sorriso'],
                      ['neutral', 'Neutro'],
                      ['happy', 'Alegre'],
                      ['surprised', 'Surpreso'],
                      ['blink', 'Piscar'],
                    ] as Array<[ExpressionId, string]>
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setExpression(id)}
                      className={`py-1 px-1.5 rounded-md text-[10.5px] transition-colors ${btnBase(
                        expression === id,
                      )}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Speech Lip-Sync */}
                <div className="flex flex-col gap-1.5 pt-1.5 border-t border-current/15">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold opacity-75">
                    <Volume2 className="w-3 h-3" />
                    <span>Fala & Sincronização Labial</span>
                  </span>
                  <textarea
                    value={speechText}
                    onChange={(e) => setSpeechText(e.target.value)}
                    rows={2}
                    className={`w-full rounded-md border p-1.5 text-[10.5px] leading-snug focus:outline-none ${
                      darkBg
                        ? 'bg-slate-900/90 border-slate-700 text-slate-100'
                        : 'bg-white border-stone-300 text-stone-900'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleSpeak}
                    className={`w-full py-1.5 px-2 rounded-md text-[11px] transition-colors cursor-pointer ${btnBase(
                      isSpeaking || action === 'talk',
                    )}`}
                  >
                    {isSpeaking ? 'Falando (Lip-Sync 3D)...' : 'Fazer Personagem Falar'}
                  </button>
                </div>

                {/* Fine Facial, Eyelid, Gaze & Head/Neck Sliders */}
                <div className="flex flex-col gap-1.5 pt-1.5 border-t border-current/15">
                  {(
                    [
                      ['smile', 'Sorrir', -0.4, 1.2, 0.02],
                      ['mouthOpen', 'Abrir Boca', 0, 1, 0.02],
                      ['blink', 'Piscar Pálpebras', 0, 1, 0.02],
                      ['eyeYaw', 'Olhar Horiz.', -0.45, 0.45, 0.02],
                      ['eyePitch', 'Olhar Vert.', -0.32, 0.32, 0.02],
                      ['headYaw', 'Girar Cabeça', -0.9, 0.9, 0.02],
                      ['headPitch', 'Inclinar Cabeça', -0.6, 0.6, 0.02],
                      ['headRoll', 'Tombar Cabeça', -0.45, 0.45, 0.02],
                      ['neckBend', 'Pescoço', -0.4, 0.4, 0.02],
                    ] as Array<[keyof ManualRigOverrides, string, number, number, number]>
                  ).map(([key, label, min, max, step]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="opacity-75">{label}</span>
                        <span className="font-mono tabular-nums opacity-70">
                          {rigOverrides[key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={rigOverrides[key]}
                        onChange={(e) => updateRigOverride(key, parseFloat(e.target.value))}
                        className="studio-range w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: IMPORTED 80-BONE MANUAL SKELETON, 5 FINGERS & LEGS */}
            {inspectorTab === 'rig' && (
              <div className="flex flex-col gap-2 pt-1 border-t border-current/15">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold opacity-75">Esqueleto 80 Ossos</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAction('idle');
                      setRigOverrides(DEFAULT_RIG_OVERRIDES);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Resetar Tudo</span>
                  </button>
                </div>

                {/* 5 Fingers + Hand Presets */}
                <div className="flex flex-col gap-1.5 pt-1 border-t border-current/15">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold opacity-75">
                    <Hand className="w-3 h-3" />
                    <span>5 Dedos (3 Falanges)</span>
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['open', 'Aberta'],
                        ['relaxed', 'Relax.'],
                        ['fist', 'Punho'],
                        ['point', 'Apontar'],
                      ] as const
                    ).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => applyHandPreset(id)}
                        className={`py-1 rounded-md text-[9.5px] transition-colors ${btnBase(false)}`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  {(
                    [
                      ['thumbCurl', 'Polegar', 0, 1, 0.02],
                      ['indexCurl', 'Indicador', 0, 1, 0.02],
                      ['middleCurl', 'Médio', 0, 1, 0.02],
                      ['ringCurl', 'Anelar', 0, 1, 0.02],
                      ['pinkyCurl', 'Mindinho', 0, 1, 0.02],
                      ['fingerSpread', 'Abertura Dedos', -0.2, 1, 0.02],
                    ] as Array<[keyof ManualRigOverrides, string, number, number, number]>
                  ).map(([key, label, min, max, step]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="opacity-75">{label}</span>
                        <span className="font-mono tabular-nums opacity-70">
                          {rigOverrides[key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={rigOverrides[key]}
                        onChange={(e) => updateRigOverride(key, parseFloat(e.target.value))}
                        className="studio-range w-full"
                      />
                    </div>
                  ))}
                </div>

                {/* Spine, Arms, Elbows & Wrists */}
                <div className="flex flex-col gap-1.5 pt-1.5 border-t border-current/15">
                  <span className="text-[10.5px] font-semibold opacity-75">Coluna, Braços & Punhos</span>
                  {(
                    [
                      ['spineBend', 'Curvar Coluna', -0.5, 0.6, 0.02],
                      ['spineTwist', 'Torcer Cintura', -0.7, 0.7, 0.02],
                      ['armRaiseL', 'Braço Esq.', -1.4, 1.4, 0.02],
                      ['armRaiseR', 'Braço Dir.', -1.4, 1.4, 0.02],
                      ['elbowBendL', 'Cotovelo Esq.', 0, 1.8, 0.02],
                      ['elbowBendR', 'Cotovelo Dir.', 0, 1.8, 0.02],
                      ['wristFlex', 'Punho', -0.6, 0.6, 0.02],
                    ] as Array<[keyof ManualRigOverrides, string, number, number, number]>
                  ).map(([key, label, min, max, step]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="opacity-75">{label}</span>
                        <span className="font-mono tabular-nums opacity-70">
                          {rigOverrides[key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={rigOverrides[key]}
                        onChange={(e) => updateRigOverride(key, parseFloat(e.target.value))}
                        className="studio-range w-full"
                      />
                    </div>
                  ))}
                </div>

                {/* Knees, Ankles & Toes */}
                <div className="flex flex-col gap-1.5 pt-1.5 border-t border-current/15">
                  <span className="text-[10.5px] font-semibold opacity-75">Joelhos, Tornozelos & Pés</span>
                  {(
                    [
                      ['kneeBendL', 'Joelho Esq.', 0, 1.8, 0.02],
                      ['kneeBendR', 'Joelho Dir.', 0, 1.8, 0.02],
                      ['ankleFlex', 'Tornozelo', -0.6, 0.6, 0.02],
                      ['toeCurl', 'Dedos dos Pés', -0.5, 1, 0.02],
                    ] as Array<[keyof ManualRigOverrides, string, number, number, number]>
                  ).map(([key, label, min, max, step]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="opacity-75">{label}</span>
                        <span className="font-mono tabular-nums opacity-70">
                          {rigOverrides[key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={rigOverrides[key]}
                        onChange={(e) => updateRigOverride(key, parseFloat(e.target.value))}
                        className="studio-range w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
