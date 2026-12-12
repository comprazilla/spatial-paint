import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '../engine/webglDetect';
import { Layers, Sparkles, X } from 'lucide-react';
import soraBodySheetImg from '../assets/images/sora_datasheet_3views_1797003051879.jpg';
import soraHeadSheetImg from '../assets/images/sora_hair_headsheet_3views_1797003054452.jpg';
import { SORA_P3D_ASSET_URLS } from '../engine/soraPintura3DExtractedData';
import {
  buildSoraPintura3DLandmarks,
  type SoraP3DLandmarkFilter,
  type SoraP3DLandmarkGroup,
} from '../engine/soraPintura3DLandmarker';
import {
  applySoraPintura3DVisualMode,
  buildSoraPintura3DCharacter,
  createSoraPintura3DSmoothState,
  stepSoraPintura3DRig,
  type SoraPintura3DCharacter,
  type SoraPintura3DColorMode,
} from '../engine/soraPintura3DBuilder';
import type {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export type SoraP3DSubMode = 'none' | 'dog' | 'depth';
export type SoraP3DTracingMode = 'behind' | 'overlay' | 'off';
export type SoraP3DTracingSheetId = keyof typeof SORA_P3D_ASSET_URLS;

export interface SoraPintura3DStageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  subMode: SoraP3DSubMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  showDoGInk3D: boolean;
  autoRotate: boolean;
  landmarkFilter: SoraP3DLandmarkFilter;
  tracingMode: SoraP3DTracingMode;
  tracingOpacity: number;
  tracingSheet: SoraP3DTracingSheetId;
  showRefModal: boolean;
  onCloseRefModal: () => void;
  onTriangleCountChange?: (tris: number) => void;
  stageRef?: React.RefObject<UnifiedStageHandle | null>;
}

const FOCUS_TARGETS_M: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; dist: number; pitch: number }
> = {
  full: { tx: 0, ty: 0.87, tz: 0, dist: 2.52, pitch: 0.03 },
  face: { tx: 0, ty: 1.56, tz: 0.04, dist: 0.56, pitch: 0.02 },
  hands: { tx: 0.37, ty: 0.86, tz: 0.02, dist: 0.52, pitch: 0.04 },
  feet: { tx: 0, ty: 0.08, tz: 0.03, dist: 0.68, pitch: 0.08 },
};

const _tmpVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();

/**
 * Custom radial contact shadow disc BufferGeometry (zero Three.js primitives).
 */
function buildRadialContactDiscGeometry(radiusM: number, darkBg: boolean): THREE.BufferGeometry {
  const sectors = 28;
  const positions = new Float32Array((sectors + 1) * 3);
  const colors = new Float32Array((sectors + 1) * 3);
  const indices: number[] = [];

  const innerCol = new THREE.Color(darkBg ? '#04070d' : '#b7afa1');
  const outerCol = new THREE.Color(darkBg ? '#0b111d' : '#f4f1ea');

  positions[0] = 0;
  positions[1] = 0.001;
  positions[2] = 0.01;
  colors[0] = innerCol.r;
  colors[1] = innerCol.g;
  colors[2] = innerCol.b;

  for (let i = 0; i < sectors; i++) {
    const a = (i / sectors) * Math.PI * 2;
    const idx3 = (i + 1) * 3;
    positions[idx3] = Math.cos(a) * radiusM;
    positions[idx3 + 1] = 0.001;
    positions[idx3 + 2] = 0.01 + Math.sin(a) * radiusM * 0.88;
    colors[idx3] = outerCol.r;
    colors[idx3 + 1] = outerCol.g;
    colors[idx3 + 2] = outerCol.b;

    const next = i + 1 === sectors ? 1 : i + 2;
    indices.push(0, next, i + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export const SoraPintura3DStage: React.FC<SoraPintura3DStageProps> = ({
  darkBg,
  styleMode,
  subMode,
  lighting,
  rig,
  showHair,
  showOutfit,
  showWireframe,
  showDoGInk3D,
  autoRotate,
  landmarkFilter,
  tracingMode,
  tracingOpacity,
  tracingSheet,
  showRefModal,
  onCloseRefModal,
  onTriangleCountChange,
  stageRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const characterRef = useRef<SoraPintura3DCharacter | null>(null);
  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  const camAnimRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  }>({
    active: false,
    targetPos: new THREE.Vector3(0, 0.94, 2.52),
    targetLook: new THREE.Vector3(0, 0.87, 0),
  });

  const liveRef = useRef({
    darkBg,
    styleMode,
    subMode,
    lighting,
    rig,
    showHair,
    showOutfit,
    showWireframe,
    showDoGInk3D,
    autoRotate,
    landmarkFilter,
    tracingMode,
  });

  useEffect(() => {
    liveRef.current = {
      darkBg,
      styleMode,
      subMode,
      lighting,
      rig,
      showHair,
      showOutfit,
      showWireframe,
      showDoGInk3D,
      autoRotate,
      landmarkFilter,
      tracingMode,
    };
  }, [
    darkBg,
    styleMode,
    subMode,
    lighting,
    rig,
    showHair,
    showOutfit,
    showWireframe,
    showDoGInk3D,
    autoRotate,
    landmarkFilter,
    tracingMode,
  ]);

  const landmarkData = useMemo(() => buildSoraPintura3DLandmarks(), []);

  const selectFocus = useCallback((focus: UnifiedFocusId) => {
    const spec = FOCUS_TARGETS_M[focus] ?? FOCUS_TARGETS_M.full;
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

  const selectAngle = useCallback((angle: UnifiedCameraAngle) => {
    const ctrls = controlsRef.current;
    const cam = cameraRef.current;
    const look = ctrls ? ctrls.target.clone() : new THREE.Vector3(0, 0.87, 0);
    const dist = cam && ctrls ? cam.position.distanceTo(ctrls.target) : 2.52;

    let yaw = 0;
    const pitch = 0.03;
    if (angle === 'front') yaw = 0;
    else if (angle === 'threeQuarter') yaw = Math.PI * 0.22;
    else if (angle === 'profile') yaw = Math.PI * 0.5;
    else if (angle === 'back') yaw = Math.PI;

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
    _tmpDir.copy(cam.position).sub(ctrls.target);
    const nextLen = THREE.MathUtils.clamp(_tmpDir.length() / factor, 0.25, 5.4);
    _tmpDir.setLength(nextLen);
    cam.position.copy(ctrls.target).add(_tmpDir);
    ctrls.update();
    camAnimRef.current.active = false;
  }, []);

  const resetCamera = useCallback(() => {
    selectFocus('full');
  }, [selectFocus]);

  const exportPng = useCallback(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `sora_pintura3d_${liveRef.current.subMode !== 'none' ? liveRef.current.subMode : liveRef.current.styleMode}.png`;
    a.click();
  }, []);

  useEffect(() => {
    if (!stageRef) return;
    (stageRef as React.MutableRefObject<UnifiedStageHandle | null>).current = {
      selectAngle,
      selectFocus,
      zoomBy,
      resetCamera,
      exportPng,
    };
    return () => {
      (stageRef as React.MutableRefObject<UnifiedStageHandle | null>).current = null;
    };
  }, [stageRef, selectAngle, selectFocus, zoomBy, resetCamera, exportPng]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const initDark = liveRef.current.darkBg;
    const initTracingBehind = liveRef.current.tracingMode === 'behind';

    const scene = new THREE.Scene();
    const bgHex = initDark ? 0x0b111d : 0xf4f1ea;
    scene.background = initTracingBehind ? null : new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(28, width / height, 0.04, 24);
    camera.position.set(0, 0.94, 2.52);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.87, 0);
    controls.minDistance = 0.25;
    controls.maxDistance = 5.4;
    controls.update();
    const handleControlStart = () => {
      camAnimRef.current.active = false;
    };
    controls.addEventListener('start', handleControlStart);
    controlsRef.current = controls;

    // 3-Point Warm/Cool Studio Rig
    const hemiLight = new THREE.HemisphereLight(0xdce8ff, 0xc7b29e, 0.78);
    hemiLight.position.set(0, 2.4, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.55);
    keyLight.position.set(-1.35, 2.05, 1.85);
    keyLight.target.position.set(0, 0.95, 0);
    scene.add(keyLight.target);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.3;
      keyLight.shadow.camera.far = 6.5;
      keyLight.shadow.camera.left = -1.15;
      keyLight.shadow.camera.right = 1.15;
      keyLight.shadow.camera.top = 1.25;
      keyLight.shadow.camera.bottom = -1.15;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa8c7ff, 0.58);
    rimLight.position.set(1.1, 1.75, -1.9);
    scene.add(rimLight);

    // Contact grounding radial disc (custom BufferGeometry, no primitives)
    let floorDiscGeom = buildRadialContactDiscGeometry(0.56, initDark);
    const floorDiscMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floorDisc = new THREE.Mesh(floorDiscGeom, floorDiscMat);
    floorDisc.renderOrder = -1;
    scene.add(floorDisc);
    let lastFloorDark = initDark;

    // Build Sora Pintura 3D Character (5 watertight SkinnedMeshes + 80-bone Skeleton + 3D DoG Ink)
    const character = buildSoraPintura3DCharacter();
    characterRef.current = character;
    scene.add(character.rootGroup);
    onTriangleCountChangeRef.current?.(character.stats.totalTriangles);

    // Build Dual-Sheet 3D Landmark Point Clouds (headHD, bodyPoseA, outfit)
    const landmarkGroup = new THREE.Group();
    scene.add(landmarkGroup);
    const lmGroups: SoraP3DLandmarkGroup[] = ['headHD', 'bodyPoseA', 'outfit'];
    const lmClouds: Record<SoraP3DLandmarkGroup, THREE.Points> = {} as Record<
      SoraP3DLandmarkGroup,
      THREE.Points
    >;
    const tmpCol = new THREE.Color();

    for (const grp of lmGroups) {
      const pts = landmarkData.landmarks.filter((p) => p.group === grp);
      const posArr = new Float32Array(pts.length * 3);
      const colArr = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        posArr[i * 3] = p.xMm * 0.001;
        posArr[i * 3 + 1] = p.yMm * 0.001;
        posArr[i * 3 + 2] = p.zMm * 0.001 + 0.004;
        tmpCol.set(p.colorHex);
        colArr[i * 3] = tmpCol.r;
        colArr[i * 3 + 1] = tmpCol.g;
        colArr[i * 3 + 2] = tmpCol.b;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      const m = new THREE.PointsMaterial({
        size: grp === 'headHD' ? 0.0095 : 0.0125,
        vertexColors: true,
        sizeAttenuation: true,
        depthTest: false,
        transparent: true,
        opacity: 0.92,
      });
      const cloud = new THREE.Points(g, m);
      cloud.renderOrder = 25;
      landmarkGroup.add(cloud);
      lmClouds[grp] = cloud;
    }

    // Track applied visual mode so vertex color buffers only update on change
    let appliedModeKey = '';

    const syncVisualState = () => {
      const st = liveRef.current;
      const effectiveMode: SoraPintura3DColorMode =
        st.subMode === 'dog'
          ? 'dog'
          : st.subMode === 'depth'
            ? 'depth'
            : st.styleMode;
      const nextKey = `${effectiveMode}|${st.showHair}|${st.showOutfit}|${st.showWireframe}|${st.showDoGInk3D}`;
      if (nextKey !== appliedModeKey) {
        applySoraPintura3DVisualMode(
          character,
          effectiveMode,
          st.showHair,
          st.showOutfit,
          st.showWireframe,
          st.showDoGInk3D,
        );
        appliedModeKey = nextKey;
      }

      // Background & Papel Vegetal Behind mode
      const nextBgHex = st.darkBg ? 0x0b111d : 0xf4f1ea;
      if (st.tracingMode === 'behind') {
        if (scene.background !== null) {
          scene.background = null;
        }
      } else if (
        !(scene.background instanceof THREE.Color) ||
        scene.background.getHex() !== nextBgHex
      ) {
        scene.background = new THREE.Color(nextBgHex);
      }
      if (scene.fog instanceof THREE.FogExp2 && scene.fog.color.getHex() !== nextBgHex) {
        scene.fog.color.setHex(nextBgHex);
      }
      if (st.darkBg !== lastFloorDark) {
        lastFloorDark = st.darkBg;
        floorDiscGeom.dispose();
        floorDiscGeom = buildRadialContactDiscGeometry(0.56, st.darkBg);
        floorDisc.geometry = floorDiscGeom;
      }

      // Directional key light azimuth & contrast
      const azRad = (st.lighting.lightAngleDeg * Math.PI) / 180;
      const elevRad = (28 * Math.PI) / 180;
      const radius = 2.6;
      keyLight.position.set(
        Math.sin(azRad) * Math.cos(elevRad) * radius,
        0.95 + Math.sin(elevRad) * radius,
        Math.cos(azRad) * Math.cos(elevRad) * radius,
      );
      keyLight.intensity = 1.05 + st.lighting.shadowStrength * 0.52;
      hemiLight.intensity = Math.max(0.35, 1.05 - st.lighting.shadowStrength * 0.25);

      // 3D Landmark visibility
      landmarkGroup.visible = st.landmarkFilter !== 'off';
      if (landmarkGroup.visible) {
        for (const grp of lmGroups) {
          lmClouds[grp].visible =
            st.landmarkFilter === 'all' || st.landmarkFilter === grp;
        }
      }
    };

    syncVisualState();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const smoothState = createSoraPintura3DSmoothState();
    const clock = new THREE.Clock();
    let frameId = 0;
    let unmounted = false;

    let activeSync: WebGLSync | null = null;
    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      activeSync = sync;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (unmounted) {
          if (activeSync === sync) {
            gl.deleteSync(sync);
            activeSync = null;
          }
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          if (activeSync === sync) activeSync = null;
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (unmounted) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const st = liveRef.current;

      syncVisualState();

      // Smooth exponential camera damping
      if (camAnimRef.current.active) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          camAnimRef.current.targetPos.x,
          9.5,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          camAnimRef.current.targetPos.y,
          9.5,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          camAnimRef.current.targetPos.z,
          9.5,
          dt,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          camAnimRef.current.targetLook.x,
          9.5,
          dt,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          camAnimRef.current.targetLook.y,
          9.5,
          dt,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          camAnimRef.current.targetLook.z,
          9.5,
          dt,
        );
        _tmpVec.copy(camera.position).sub(camAnimRef.current.targetPos);
        if (_tmpVec.lengthSq() < 0.00004) {
          camAnimRef.current.active = false;
        }
      }

      controls.autoRotate = !isSoftwareGl && st.autoRotate;
      controls.autoRotateSpeed = 1.8;
      controls.update();

      // Step 80-bone universal rig (Andar · Falar · Abaixar/Subir Braços)
      stepSoraPintura3DRig(character, st.rig, elapsed, smoothState, dt);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      unmounted = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (activeSync) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        gl.deleteSync?.(activeSync);
        activeSync = null;
      }
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      for (const grp of lmGroups) {
        lmClouds[grp].geometry.dispose();
        (lmClouds[grp].material as THREE.Material).dispose();
      }
      floorDiscGeom.dispose();
      floorDiscMat.dispose();
      envTarget.dispose();
      character.dispose();
      characterRef.current = null;
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [landmarkData]);

  const activeSheetUrl = SORA_P3D_ASSET_URLS[tracingSheet];
  const isHeadCrop =
    tracingSheet === 'cropHeadFront' ||
    tracingSheet === 'cropHeadSide' ||
    tracingSheet === 'cropHeadBack';

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Papel Vegetal Behind Layer (rendered underneath transparent WebGL canvas) */}
      {tracingMode === 'behind' && (
        <div className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none overflow-hidden">
          <img
            src={activeSheetUrl}
            alt="Papel Vegetal Sora Pintura 3D"
            style={{ opacity: tracingOpacity }}
            className={`select-none object-contain ${
              isHeadCrop ? 'h-[62%] max-w-[78%]' : 'h-[86%] max-w-[88%]'
            }`}
          />
        </div>
      )}

      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="relative z-10 w-full h-full" />

      {/* Papel Vegetal Overlay Layer (rendered transparently above WebGL canvas) */}
      {tracingMode === 'overlay' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none overflow-hidden">
          <img
            src={activeSheetUrl}
            alt="Papel Vegetal Overlay Sora Pintura 3D"
            style={{ opacity: tracingOpacity }}
            className={`select-none object-contain ${
              isHeadCrop ? 'h-[62%] max-w-[78%]' : 'h-[86%] max-w-[88%]'
            }`}
          />
        </div>
      )}

      {/* Subtle Top-Left Pipeline Badge (no backdrop-filter over WebGL, no pulsating dots) */}
      <div
        className={`pointer-events-none fixed top-16 left-3 z-20 hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-semibold shadow-sm ${
          darkBg
            ? 'bg-[#0f1726] border-slate-700/80 text-slate-200'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
        <span>
          Sora · Pintura 3D Combinada (6 Recortes + Cabeça HD 3.4× + DoG + Depth + 80 Ossos)
        </span>
      </div>

      {/* Dual-Sheet Original Reference Modal (solid surface, zero backdrop-blur) */}
      {showRefModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            className={`w-full max-w-5xl max-h-[88vh] overflow-y-auto rounded-2xl border shadow-2xl p-4 space-y-4 ${
              darkBg
                ? 'bg-[#0f1726] border-slate-700 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-500/20">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold">
                    Sora Pintura 3D — 2 Folhas Oficiais Combinadas (6 Vistas + Mapas Extraídos)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Folha 1: Corpo 3 Vistas (Base 0°, Lateral 90°, Vestida 0°) · Folha 2: Cabeça & Cabelo Bob HD (0°, 90°, 180°)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseRefModal}
                className="p-1.5 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="text-xs font-bold">
                  1. Datasheet Corporal 3 Vistas (Silhueta A-Pose, 10 Dedos, Pés, Regata & Shorts)
                </div>
                <img
                  src={soraBodySheetImg}
                  alt="Sora Body Datasheet 3 Views"
                  className="w-full rounded-xl border border-slate-500/20 object-contain bg-slate-100 dark:bg-slate-900"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-bold">
                  2. Headsheet HD 3.42× (Rosto Âmbar, Franja Assimétrica & Bob Roxo-Índigo 180°)
                </div>
                <img
                  src={soraHeadSheetImg}
                  alt="Sora Hair Headsheet 3 Views"
                  className="w-full rounded-xl border border-slate-500/20 object-contain bg-slate-100 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="space-y-1">
                <div className="text-[11px] font-bold">Zonas HSV Recortadas</div>
                <img
                  src={SORA_P3D_ASSET_URLS.hsvZones}
                  alt="Zonas HSV Sora"
                  className="w-full h-44 object-contain rounded-lg border border-slate-500/20 bg-slate-950"
                />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-bold">Traço Lápis DoG Extraído</div>
                <img
                  src={SORA_P3D_ASSET_URLS.dogPencil}
                  alt="Traço DoG Sora"
                  className="w-full h-44 object-contain rounded-lg border border-slate-500/20 bg-white"
                />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-bold">Mapa Depth 3D Combinado</div>
                <img
                  src={SORA_P3D_ASSET_URLS.depthMap}
                  alt="Mapa Depth Sora"
                  className="w-full h-44 object-contain rounded-lg border border-slate-500/20 bg-slate-950"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
