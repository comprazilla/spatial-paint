import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '../engine/webglDetect';
import {
  ArrowLeft,
  Bone,
  ChevronDown,
  ChevronUp,
  Footprints,
  Grid2x2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Pencil,
  RotateCcw,
  Upload,
} from 'lucide-react';
import indigoVPoseUrl from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import {
  buildProceduralV2Character,
  DEFAULT_PROCEDURAL_V2_RIG,
  PROCEDURAL_V2_DATASHEET_URL,
  PROCEDURAL_V2_ELIANA_URL,
  setProceduralV2ViewMode,
  stepProceduralV2Rig,
  type ProceduralV2Character,
  type ProceduralV2RigControls,
  type ProceduralV2ViewMode,
} from '../engine/proceduralV2Engine';

type CamPreset = 'body' | 'face' | 'side' | 'back';

const CAM_PRESETS: Record<
  CamPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  body: { pos: [0, 0.94, 2.55], target: [0, 0.88, 0] },
  face: { pos: [0, 1.43, 0.62], target: [0, 1.41, 0.02] },
  side: { pos: [2.25, 0.94, 0.08], target: [0, 0.88, 0] },
  back: { pos: [0, 0.94, -2.55], target: [0, 0.88, 0] },
};

const _camPosGoal = new THREE.Vector3(0, 0.94, 2.55);
const _camTargetGoal = new THREE.Vector3(0, 0.88, 0);

interface ProceduralV2StageProps {
  onClose: () => void;
  onOpenGenerator?: () => void;
}

export const ProceduralV2Stage: React.FC<ProceduralV2StageProps> = ({
  onClose,
  onOpenGenerator,
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [customRefUrl, setCustomRefUrl] = useState<string>(PROCEDURAL_V2_DATASHEET_URL);

  const [viewMode, setViewMode] = useState<ProceduralV2ViewMode>('painted');
  const [showPencil3D, setShowPencil3D] = useState<boolean>(true);
  const [showWireframe, setShowWireframe] = useState<boolean>(false);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(false);
  const [showCaptureCard, setShowCaptureCard] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);

  const [rigControls, setRigControls] = useState<ProceduralV2RigControls>({
    ...DEFAULT_PROCEDURAL_V2_RIG,
  });

  const [stats, setStats] = useState({
    boneCount: 80,
    totalVertices: 0,
    totalTriangles: 0,
    pencilSegments: 0,
    landmarkSegments: 0,
    capturedDogSegments: 0,
  });

  const [capturePreviews, setCapturePreviews] = useState<{
    originalUrl: string;
    maskUrl: string;
    dogUrl: string;
    depthUrl: string;
  } | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const charRef = useRef<ProceduralV2Character | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const camTransitionRef = useRef<boolean>(false);

  const liveRigRef = useRef<ProceduralV2RigControls>({ ...DEFAULT_PROCEDURAL_V2_RIG });
  const smoothStateRef = useRef({
    armLowerMix: 0,
    walkMix: 0,
    smileMix: 0,
    talkMix: 0,
    blinkMix: 0,
  });

  useEffect(() => {
    liveRigRef.current = rigControls;
  }, [rigControls]);

  useEffect(() => {
    const ch = charRef.current;
    if (!ch) return;
    setProceduralV2ViewMode(ch, viewMode, showWireframe, showSkeleton, showPencil3D);
  }, [viewMode, showWireframe, showSkeleton, showPencil3D]);

  const applyCameraPreset = (preset: CamPreset) => {
    const p = CAM_PRESETS[preset];
    _camPosGoal.set(p.pos[0], p.pos[1], p.pos[2]);
    _camTargetGoal.set(p.target[0], p.target[1], p.target[2]);
    camTransitionRef.current = true;
  };

  // Initialize isolated WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111521);
    scene.fog = new THREE.Fog(0x111521, 5.5, 16);
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 30);
    camera.position.set(0, 0.94, 2.55);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.88, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.35;
    controls.maxDistance = 6.0;
    controls.update();
    controls.addEventListener('start', () => {
      camTransitionRef.current = false;
    });
    controlsRef.current = controls;

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0xdce6f7, 0x2a232b, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e2, 1.55);
    keyLight.position.set(1.8, 2.8, 2.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 8;
    keyLight.shadow.camera.left = -1.3;
    keyLight.shadow.camera.right = 1.3;
    keyLight.shadow.camera.top = 2.1;
    keyLight.shadow.camera.bottom = -0.3;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa8c6ff, 0.65);
    rimLight.position.set(-1.6, 1.9, -2.2);
    scene.add(rimLight);

    // Subtle matte studio ground plane at Y = 0
    const floorGeo = new THREE.PlaneGeometry(8, 8);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x161b29,
      roughness: 0.94,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(3.2, 16, 0x2c3652, 0x1d2336);
    grid.position.y = -0.001;
    scene.add(grid);

    const onResize = () => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    let activeSync: WebGLSync | null = null;
    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeSync = sync;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && activeSync === sync) {
            gl.deleteSync(sync);
            activeSync = null;
          }
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          if (activeSync === sync) activeSync = null;
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      if (camTransitionRef.current) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _camPosGoal.x,
          8,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _camPosGoal.y,
          8,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _camPosGoal.z,
          8,
          dt,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          _camTargetGoal.x,
          8,
          dt,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          _camTargetGoal.y,
          8,
          dt,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          _camTargetGoal.z,
          8,
          dt,
        );
        if (
          camera.position.distanceTo(_camPosGoal) < 0.004 &&
          controls.target.distanceTo(_camTargetGoal) < 0.004
        ) {
          camTransitionRef.current = false;
        }
      }

      controls.update();

      const ch = charRef.current;
      if (ch) {
        stepProceduralV2Rig(
          ch,
          liveRigRef.current,
          elapsed,
          smoothStateRef.current,
          dt,
        );
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (activeSync) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        gl.deleteSync?.(activeSync);
        activeSync = null;
      }
      window.removeEventListener('resize', onResize);
      controls.dispose();
      if (charRef.current) {
        scene.remove(charRef.current.rootGroup);
        charRef.current.dispose();
        charRef.current = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  // Run automatic Capture -> DoG + Depth -> Lápis 3D -> 80-Bone SkinnedMesh
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setBuildError(null);

    void (async () => {
      try {
        const built = await buildProceduralV2Character(customRefUrl);
        if (cancelled) {
          built.dispose();
          return;
        }

        const scene = sceneRef.current;
        if (scene) {
          if (charRef.current) {
            scene.remove(charRef.current.rootGroup);
            charRef.current.dispose();
          }
          charRef.current = built;
          scene.add(built.rootGroup);
          setProceduralV2ViewMode(
            built,
            viewMode,
            showWireframe,
            showSkeleton,
            showPencil3D,
          );
        } else {
          built.dispose();
          return;
        }

        setStats({
          boneCount: built.stats.boneCount,
          totalVertices: built.stats.totalVertices,
          totalTriangles: built.stats.totalTriangles,
          pencilSegments: built.stats.pencilSegments,
          landmarkSegments: built.stats.landmarkSegments,
          capturedDogSegments: built.stats.capturedDogSegments,
        });

        setCapturePreviews({
          originalUrl: built.capture.imageUrl,
          maskUrl: built.capture.maskPreviewUrl,
          dogUrl: built.capture.dogPreviewUrl,
          depthUrl: built.capture.depthPreviewUrl,
        });
      } catch (err) {
        if (!cancelled) {
          setBuildError(
            err instanceof Error ? err.message : 'Falha na captura Procedural V2',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Rebuild only when custom reference URL changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customRefUrl]);

  useEffect(() => {
    return () => {
      if (customRefUrl.startsWith('blob:')) {
        URL.revokeObjectURL(customRefUrl);
      }
    };
  }, [customRefUrl]);

  const handleUploadRef = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomRefUrl(url);
  };

  const viewModes: Array<{ id: ProceduralV2ViewMode; label: string }> = [
    { id: 'painted', label: 'Pintado' },
    { id: 'dogPencil', label: 'Lápis 3D' },
    { id: 'depth3d', label: 'Depth 3D' },
    { id: 'clay', label: 'Argila' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#111521] text-slate-100 select-none overflow-hidden">
      {/* Dedicated WebGL Viewport Container */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Top Minimal Header */}
      <header className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-950/92 border border-slate-800 px-3 py-1.5 shadow-lg">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Studio Base
          </button>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-wide text-slate-100">
              Procedural V2 · Legacy
            </span>
            <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
              {stats.boneCount} ossos · {(stats.totalTriangles / 1000).toFixed(1)}k tri ·{' '}
              {stats.pencilSegments} Lápis 3D
            </span>
          </div>

          {onOpenGenerator && (
            <>
              <div className="hidden md:block h-4 w-px bg-slate-800" />
              <button
                type="button"
                onClick={onOpenGenerator}
                className="hidden md:inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Gerador (80 Ossos)
              </button>
            </>
          )}

          <div className="h-4 w-px bg-slate-800" />

          {/* 3 últimos personagens de teste desta engine */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCustomRefUrl(PROCEDURAL_V2_DATASHEET_URL)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                customRefUrl === PROCEDURAL_V2_DATASHEET_URL
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Sora 3-Vistas
            </button>
            <button
              type="button"
              onClick={() => setCustomRefUrl(PROCEDURAL_V2_ELIANA_URL)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                customRefUrl === PROCEDURAL_V2_ELIANA_URL
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Eliana V1
            </button>
            <button
              type="button"
              onClick={() => setCustomRefUrl(indigoVPoseUrl)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                customRefUrl === indigoVPoseUrl
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Índigo Pose V
            </button>
          </div>
        </div>

        {/* Inspection View Modes (No Manual Editing Tools) */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl bg-slate-950/92 border border-slate-800 p-1 shadow-lg">
          {viewModes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                viewMode === m.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {m.label}
            </button>
          ))}

          <div className="h-4 w-px bg-slate-800 mx-0.5" />

          <button
            type="button"
            onClick={() => setShowPencil3D((v) => !v)}
            title="Alternar projeção automática do Lápis 3D na malha"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              showPencil3D
                ? 'bg-amber-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Pencil className="w-3 h-3" />
            Traço 3D
          </button>

          <button
            type="button"
            onClick={() => setShowWireframe((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              showWireframe
                ? 'bg-indigo-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Grid2x2 className="w-3 h-3" />
            Malha
          </button>

          <button
            type="button"
            onClick={() => setShowSkeleton((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              showSkeleton
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Bone className="w-3 h-3" />
            Ossos ({stats.boneCount})
          </button>

          <button
            type="button"
            onClick={() => setShowCaptureCard((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              showCaptureCard
                ? 'bg-slate-700 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <ImageIcon className="w-3 h-3" />
            Captura Ref.
          </button>
        </div>
      </header>

      {/* Optional Compact Capture Telemetry Preview (Original + Silhueta + DoG + Depth) */}
      {showCaptureCard && capturePreviews && (
        <aside className="absolute top-16 left-3 z-20 w-[236px] rounded-xl bg-slate-950/94 border border-slate-800 p-2.5 shadow-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-200">
              Captura + DoG + Depth
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-200 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              Trocar Ref.
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadRef}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded-lg bg-slate-900 border border-slate-800 p-1">
              <img
                src={capturePreviews.originalUrl}
                alt="Referência Original"
                className="w-full h-24 object-contain rounded"
              />
              <div className="text-[9.5px] text-slate-400 text-center mt-0.5">
                Original
              </div>
            </div>
            <div className="rounded-lg bg-slate-900 border border-slate-800 p-1">
              <img
                src={capturePreviews.maskUrl}
                alt="Silhueta"
                className="w-full h-24 object-contain rounded"
              />
              <div className="text-[9.5px] text-slate-400 text-center mt-0.5">
                Silhueta Matte
              </div>
            </div>
            <div className="rounded-lg bg-slate-900 border border-slate-800 p-1">
              <img
                src={capturePreviews.dogUrl}
                alt="Contornos DoG"
                className="w-full h-24 object-contain rounded"
              />
              <div className="text-[9.5px] text-slate-400 text-center mt-0.5">
                DoG ({stats.capturedDogSegments} traços)
              </div>
            </div>
            <div className="rounded-lg bg-slate-900 border border-slate-800 p-1">
              <img
                src={capturePreviews.depthUrl}
                alt="Mapa Depth"
                className="w-full h-24 object-contain rounded"
              />
              <div className="text-[9.5px] text-slate-400 text-center mt-0.5">
                Depth 3D
              </div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-800 text-[10px] font-mono text-slate-400 flex justify-between">
            <span>Landmarks: {stats.landmarkSegments}</span>
            <span>DoG: {stats.capturedDogSegments}</span>
          </div>
        </aside>
      )}

      {/* Loading / Error Overlay */}
      {loading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 pointer-events-none">
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-100 shadow-xl">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            Capturando DoG, Depth e projetando Lápis 3D nos 80 ossos...
          </div>
        </div>
      )}

      {buildError && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 rounded-xl bg-rose-950/95 border border-rose-700 px-4 py-2 text-xs text-rose-100">
          {buildError}
        </div>
      )}

      {/* Collapsible Compact Bottom Rig Dock (Strictly 2 Rigs + 1 Expression Group) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[95vw]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1 inline-flex items-center gap-1 rounded-t-lg bg-slate-950/92 border border-b-0 border-slate-800 px-3 py-0.5 text-[10.5px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" /> Mostrar Controles
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" /> Ocultar Controles
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-slate-950/94 border border-slate-800 px-3 py-2 shadow-2xl">
            {/* Rig Universal: Subir Braços (Pose Ref), Andar e Abaixar Braços */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setRigControls((r) => ({ ...r, action: 'refPose' }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  rigControls.action === 'refPose'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                Subir Braços (Ref.)
              </button>
              <button
                type="button"
                onClick={() =>
                  setRigControls((r) => ({
                    ...r,
                    action: r.action === 'lowerArms' ? 'refPose' : 'lowerArms',
                  }))
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  rigControls.action === 'lowerArms'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Abaixar Braços
              </button>
              <button
                type="button"
                onClick={() =>
                  setRigControls((r) => ({
                    ...r,
                    action: r.action === 'walk' ? 'refPose' : 'walk',
                  }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  rigControls.action === 'walk'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Footprints className="w-3 h-3" />
                Andar
              </button>
            </div>

            <div className="h-5 w-px bg-slate-800 mx-0.5" />

            {/* Expressão Universal Única: Falar */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setRigControls((r) => ({
                    ...r,
                    talk: !r.talk,
                    smile: false,
                    blink: false,
                  }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  rigControls.talk
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <MessageSquare className="w-3 h-3" />
                Falar
              </button>
            </div>

            <div className="h-5 w-px bg-slate-800 mx-0.5" />

            {/* Câmeras */}
            <div className="flex items-center gap-1">
              {(
                [
                  ['body', 'Corpo'],
                  ['face', 'Rosto'],
                  ['side', 'Lateral'],
                  ['back', 'Costas'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyCameraPreset(id)}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-300 transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
