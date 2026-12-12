import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Sparkles,
  Eye,
  Layers,
  Palette,
  Maximize2,
  Image as ImageIcon,
  CheckCircle2,
  Compass,
  Ruler,
  Sliders,
  X,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ChevronRight,
  ShieldCheck,
  PauseCircle,
} from 'lucide-react';
import {
  RUIVA_3D_AUDIT_URL,
  RUIVA_3D_IMAGE_URL,
  RUIVA_3D_IMG_W,
  RUIVA_3D_IMG_H,
  RUIVA_3D_PALETTE,
  buildRuiva3DLandmarks,
  type Ruiva3DLandmarkFilter,
  type Ruiva3DLandmarkGroup,
} from '../engine/ruiva3dLandmarker';
import {
  RUIVA_V13_METRICS_MM,
  RUIVA_V13_FRONT_TORSO_HALFW_MM,
  RUIVA_V13_FRONT_LEG_SPAN_MM,
  RUIVA_V13_FRONT_ARM_STATIONS_MM,
  RUIVA_V13_SIDE_PROFILE_90_MM,
  RUIVA_V13_SIDE_FOOT_PROFILE_MM,
} from '../engine/ruiva3dV13MeasuredData';
import type {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export type Ruiva3DTracingPanel =
  | 'full_sheet'
  | 'pose1_front'
  | 'pose2_side'
  | 'pose3_ref';

export type Ruiva3DViewMode = 'audit2d' | 'cloud3d';

export interface Ruiva3DStageProps {
  darkBg?: boolean;
  styleMode?: UnifiedStyleMode;
  lighting?: UnifiedLightingState;
  rig?: UnifiedRigState;
  tracingPanel?: Ruiva3DTracingPanel;
  onTriangleCountChange?: (triangles: number, vertices: number) => void;
  stageRef?: React.RefObject<UnifiedStageHandle | null>;
}

export const Ruiva3DStage: React.FC<Ruiva3DStageProps> = ({
  darkBg = false,
  tracingPanel = 'full_sheet',
  onTriangleCountChange,
  stageRef,
}) => {
  const [viewMode, setViewMode] = useState<Ruiva3DViewMode>('audit2d');
  const [activePanel, setActivePanel] = useState<Ruiva3DTracingPanel>(tracingPanel);
  const [activeLmFilter, setActiveLmFilter] = useState<Ruiva3DLandmarkFilter>('all');
  const [showHud, setShowHud] = useState(true);
  const [showOriginalRef, setShowOriginalRef] = useState(false);
  const [zoomLevel2D, setZoomLevel2D] = useState(1.0);
  const [panOffset2D, setPanOffset2D] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; px: number; py: number }>({ x: 0, y: 0, px: 0, py: 0 });

  // Referências Three.js para o modo 3D Cloud
  const mount3DRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const landmarkCloudsRef = useRef<Record<Ruiva3DLandmarkGroup, THREE.Points> | null>(null);

  const landmarkData = useMemo(() => buildRuiva3DLandmarks(), []);

  useEffect(() => {
    setActivePanel(tracingPanel);
  }, [tracingPanel]);

  // Informa 0 triângulos e a quantidade de pontos capturados
  useEffect(() => {
    onTriangleCountChange?.(0, landmarkData.landmarks.length);
  }, [landmarkData, onTriangleCountChange]);

  // Reset de Zoom e Pan quando troca de painel
  useEffect(() => {
    if (activePanel === 'full_sheet') {
      setZoomLevel2D(1.0);
      setPanOffset2D({ x: 0, y: 0 });
    } else if (activePanel === 'pose1_front') {
      setZoomLevel2D(1.6);
      setPanOffset2D({ x: 380, y: 0 });
    } else if (activePanel === 'pose2_side') {
      setZoomLevel2D(1.9);
      setPanOffset2D({ x: 40, y: 0 });
    } else if (activePanel === 'pose3_ref') {
      setZoomLevel2D(1.7);
      setPanOffset2D({ x: -460, y: 0 });
    }
  }, [activePanel]);

  // Inicializa a cena Three.js para visualização da Nuvem de Pontos 3D
  useEffect(() => {
    if (viewMode !== 'cloud3d') return;
    const container = mount3DRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(darkBg ? 0x090d16 : 0xf4f5f8);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 12);
    camera.position.set(0, 1.05, 3.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    rendererRef.current = renderer;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.86, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.3;
    controls.maxDistance = 6.0;
    controlsRef.current = controls;

    // Grid no chão Y=0 (Mundo em metros: 1 mm = 0.001 m)
    const grid = new THREE.GridHelper(2.4, 24, 0x0ea5e9, darkBg ? 0x1e293b : 0xcbd5e1);
    grid.position.y = 0;
    scene.add(grid);

    // Eixo de prumo vertical centralizado
    const axisGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1.76, 0),
    ]);
    const axisMat = new THREE.LineDashedMaterial({
      color: 0xef4444,
      dashSize: 0.04,
      gapSize: 0.02,
    });
    const axisLine = new THREE.Line(axisGeom, axisMat);
    axisLine.computeLineDistances();
    scene.add(axisLine);

    // Constrói nuvens de pontos por grupo
    const groups: Ruiva3DLandmarkGroup[] = ['headHD', 'bodyPoseV', 'silhouetteCross'];
    const clouds: Record<Ruiva3DLandmarkGroup, THREE.Points> = {} as any;
    const tmpCol = new THREE.Color();

    for (const grp of groups) {
      const pts = landmarkData.landmarks.filter((p) => p.group === grp);
      const posArr = new Float32Array(pts.length * 3);
      const colArr = new Float32Array(pts.length * 3);

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        posArr[i * 3] = p.xMm * 0.001;
        posArr[i * 3 + 1] = p.yMm * 0.001;
        posArr[i * 3 + 2] = p.zMm * 0.001;
        tmpCol.set(p.colorHex);
        colArr[i * 3] = tmpCol.r;
        colArr[i * 3 + 1] = tmpCol.g;
        colArr[i * 3 + 2] = tmpCol.b;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));

      const mat = new THREE.PointsMaterial({
        size: grp === 'headHD' ? 0.016 : grp === 'bodyPoseV' ? 0.022 : 0.012,
        vertexColors: true,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.95,
      });

      const cloud = new THREE.Points(geom, mat);
      scene.add(cloud);
      clouds[grp] = cloud;
    }
    landmarkCloudsRef.current = clouds;

    // Conecta ossos / linhas guias dos braços e tronco para validação espacial
    const m = RUIVA_V13_METRICS_MM;
    const skelPoints: THREE.Vector3[] = [];
    for (const sgn of [-1, 1] as const) {
      // Braços e dedos
      const sh = new THREE.Vector3(sgn * m.shoulderJointMm[0] * 0.001, m.shoulderJointMm[1] * 0.001, 0);
      const el = new THREE.Vector3(sgn * m.elbowJointMm[0] * 0.001, m.elbowJointMm[1] * 0.001, 0.004);
      const wr = new THREE.Vector3(sgn * m.wristJointMm[0] * 0.001, m.wristJointMm[1] * 0.001, 0.008);
      const pl = new THREE.Vector3(sgn * m.palmCenterMm[0] * 0.001, m.palmCenterMm[1] * 0.001, 0.010);
      skelPoints.push(sh, el, el, wr, wr, pl);

      for (const tip of Object.values(m.handTipsFrontMm)) {
        skelPoints.push(pl, new THREE.Vector3(sgn * tip[0] * 0.001, tip[1] * 0.001, 0.012));
      }

      // Pernas contínuas em V e pés no chão
      const hip = new THREE.Vector3(sgn * 0.160, 0.870, 0);
      const knee = new THREE.Vector3(sgn * 0.240, 0.460, 0.006);
      const ank = new THREE.Vector3(sgn * 0.360, 0.110, 0.002);
      const ft = new THREE.Vector3(sgn * m.footFrontBallMm.midX * 0.001, 0.018, 0.054);
      const toe = new THREE.Vector3(sgn * m.footFrontBallMm.midX * 0.001, 0.010, 0.092);
      skelPoints.push(hip, knee, knee, ank, ank, ft, ft, toe);
    }
    const skelGeom = new THREE.BufferGeometry().setFromPoints(skelPoints);
    const skelMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 });
    const skelLines = new THREE.LineSegments(skelGeom, skelMat);
    scene.add(skelLines);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [viewMode, darkBg, landmarkData]);

  // Filtra visibilidade dos pontos 3D
  useEffect(() => {
    const clouds = landmarkCloudsRef.current;
    if (!clouds) return;
    const groups: Ruiva3DLandmarkGroup[] = ['headHD', 'bodyPoseV', 'silhouetteCross'];
    for (const grp of groups) {
      if (clouds[grp]) {
        clouds[grp].visible = activeLmFilter === 'all' || activeLmFilter === grp;
      }
    }
  }, [activeLmFilter]);

  // Imperative handle
  useImperativeHandle(stageRef, () => ({
    selectAngle: (angle: UnifiedCameraAngle) => {
      if (!cameraRef.current) return;
      if (angle === 'front') {
        cameraRef.current.position.set(0, 1.05, 3.2);
      } else if (angle === 'profile') {
        cameraRef.current.position.set(3.2, 1.05, 0);
      } else if (angle === 'threeQuarter') {
        cameraRef.current.position.set(2.2, 1.05, 2.2);
      } else if (angle === 'back') {
        cameraRef.current.position.set(0, 1.05, -3.2);
      }
      cameraRef.current.lookAt(0, 0.86, 0);
    },
    selectFocus: (focus: UnifiedFocusId) => {
      if (!cameraRef.current) return;
      if (focus === 'face') {
        cameraRef.current.position.set(0, 1.54, 1.0);
        cameraRef.current.lookAt(0, 1.54, 0);
      } else if (focus === 'hands') {
        cameraRef.current.position.set(0.35, 1.62, 0.9);
        cameraRef.current.lookAt(0.35, 1.62, 0);
      } else if (focus === 'feet') {
        cameraRef.current.position.set(0, 0.12, 1.1);
        cameraRef.current.lookAt(0, 0.08, 0);
      } else {
        cameraRef.current.position.set(0, 1.05, 3.2);
        cameraRef.current.lookAt(0, 0.86, 0);
      }
    },
    zoomBy: (factor: number) => {
      if (viewMode === 'cloud3d' && cameraRef.current) {
        cameraRef.current.position.multiplyScalar(factor);
      } else {
        setZoomLevel2D((z) => Math.max(0.6, Math.min(4.5, z * (factor > 1 ? 0.85 : 1.2))));
      }
    },
    resetCamera: () => {
      if (viewMode === 'cloud3d' && cameraRef.current) {
        cameraRef.current.position.set(0, 1.05, 3.2);
        cameraRef.current.lookAt(0, 0.86, 0);
      } else {
        setZoomLevel2D(1.0);
        setPanOffset2D({ x: 0, y: 0 });
      }
    },
    exportPng: () => {
      if (viewMode === 'cloud3d' && rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
        const dataUrl = rendererRef.current.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'ruiva_3d_landmarker_nuvem_3d.png';
        a.click();
      } else {
        const a = document.createElement('a');
        a.href = RUIVA_3D_AUDIT_URL;
        a.download = 'ruiva_3d_etapa1_medicao_audit.png';
        a.click();
      }
    },
  }));

  // Handlers para pan 2D
  const handleMouseDown2D = (e: React.MouseEvent) => {
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      px: panOffset2D.x,
      py: panOffset2D.y,
    };
  };

  const handleMouseMove2D = (e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPanOffset2D({
      x: panStartRef.current.px + dx,
      y: panStartRef.current.py + dy,
    });
  };

  const handleMouseUp2D = () => {
    setIsPanning(false);
  };

  const m = RUIVA_V13_METRICS_MM;

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${
        darkBg ? 'bg-[#060a12] text-slate-100' : 'bg-[#f4f5f8] text-slate-900'
      }`}
    >
      {/* Visualizador 2D da Imagem Auditada */}
      {viewMode === 'audit2d' && (
        <div
          className="w-full h-full overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing"
          onMouseDown={handleMouseDown2D}
          onMouseMove={handleMouseMove2D}
          onMouseUp={handleMouseUp2D}
          onMouseLeave={handleMouseUp2D}
        >
          <div
            className="transition-transform duration-75 ease-out origin-center"
            style={{
              transform: `translate(${panOffset2D.x}px, ${panOffset2D.y}px) scale(${zoomLevel2D})`,
            }}
          >
            <img
              src={showOriginalRef ? RUIVA_3D_IMAGE_URL : RUIVA_3D_AUDIT_URL}
              alt="Ruiva 3D Medição Etapa 1"
              className="max-h-[88vh] max-w-[92vw] object-contain rounded-xl shadow-2xl border border-slate-700/60 pointer-events-none"
              draggable={false}
            />
          </div>
        </div>
      )}

      {/* Visualizador 3D da Nuvem de Landmarks */}
      {viewMode === 'cloud3d' && (
        <div ref={mount3DRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      )}

      {/* TOP HEADER: Badges de Status & Notificação da Etapa 1 */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 pointer-events-none z-20">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 backdrop-blur-md border border-amber-500/40 text-amber-400 font-bold text-xs shadow-md">
          <Ruler className="w-4 h-4 text-amber-400" />
          <span>Ruiva 3D · Etapa 1: Medição & Captura Landmarker</span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/80 backdrop-blur-md border border-emerald-500/50 text-emerald-300 text-[11px] shadow-sm font-semibold">
          <PauseCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>Captura Realizada · Processo Pausado Conforme Pedido</span>
        </div>
        <div className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800/80 backdrop-blur-md border border-slate-700/60 text-slate-300 text-[11px]">
          <span>{landmarkData.landmarks.length} pontos 3D</span>
        </div>
      </div>

      {/* TOP RIGHT: Barra de Ferramentas / Alternância de Modo */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 shadow-xl text-xs z-20">
        {/* Alternância Vista 2D Auditada vs Nuvem 3D */}
        <div className="flex items-center bg-slate-800/80 p-0.5 rounded-lg border border-slate-700">
          <button
            type="button"
            onClick={() => setViewMode('audit2d')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
              viewMode === 'audit2d'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Auditoria 2D</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cloud3d')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
              viewMode === 'cloud3d'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Nuvem 3D</span>
          </button>
        </div>

        <div className="h-4 w-px bg-slate-700" />

        {/* Seletor de Painéis da Folha */}
        <div className="flex items-center gap-1 px-1">
          {(
            [
              { id: 'full_sheet', label: 'Folha Completa' },
              { id: 'pose1_front', label: 'Painel 1 (Frente V)' },
              { id: 'pose2_side', label: 'Painel 2 (Perfil 90°)' },
              { id: 'pose3_ref', label: 'Painel 3 (Ref. Ruiva)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePanel(item.id)}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition ${
                activePanel === item.id
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-slate-700" />

        {/* Filtro de Grupos da Nuvem 3D */}
        {viewMode === 'cloud3d' && (
          <div className="flex items-center gap-1 px-1">
            <span className="text-[10px] text-slate-400 font-bold uppercase">Pontos:</span>
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'headHD', label: 'Cabeça' },
                { id: 'bodyPoseV', label: 'Corpo V' },
                { id: 'silhouetteCross', label: 'Fatias' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveLmFilter(f.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition ${
                  activeLmFilter === f.id
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {/* Alternar imagem original vs auditoria com traços neon */}
        {viewMode === 'audit2d' && (
          <button
            type="button"
            onClick={() => setShowOriginalRef((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition ${
              showOriginalRef
                ? 'bg-purple-600 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
            title="Alternar entre imagem limpa e imagem com traços da medição"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{showOriginalRef ? 'Original' : 'Com Traços'}</span>
          </button>
        )}

        <div className="h-4 w-px bg-slate-700" />

        {/* Toggle HUD Lateral */}
        <button
          type="button"
          onClick={() => setShowHud((v) => !v)}
          className={`p-1.5 rounded transition ${
            showHud ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
          title="Exibir/Ocultar painel de métricas capturadas"
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* CONTROLES DE ZOOM FLUTUANTES INFERIORES ESQUERDA (MODO 2D) */}
      {viewMode === 'audit2d' && (
        <div className="absolute bottom-4 left-4 flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 shadow-lg text-xs z-20">
          <button
            type="button"
            onClick={() => setZoomLevel2D((z) => Math.min(4.5, z * 1.25))}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-200 transition"
            title="Aumentar Zoom"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-mono px-1 text-slate-300">
            {Math.round(zoomLevel2D * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoomLevel2D((z) => Math.max(0.5, z * 0.8))}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-200 transition"
            title="Diminuir Zoom"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoomLevel2D(1.0);
              setPanOffset2D({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-200 transition"
            title="Redefinir Visualização"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* CARD LATERAL FLUTUANTE: TABELA COMPLETA DE MEDIÇÃO & LANDMARKS CAPTURADOS */}
      {showHud && (
        <div className="absolute top-16 right-4 bottom-4 w-84 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-slate-800/90 shadow-2xl p-4 text-xs z-20 space-y-4">
          {/* Header do Card */}
          <div className="flex items-start justify-between pb-2 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-1.5 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Auditoria de Captura 1:1</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Método Sora v1.3 aplicado na Ruiva 3D
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHud(false)}
              className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Banner de Aviso: Etapa de Captura Finalizada e Pausada */}
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] space-y-1">
            <span className="font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Etapa 1 Concluída · Parado na Medição</span>
            </span>
            <p className="text-[10px] text-amber-200/80 leading-relaxed">
              Conforme solicitado, o processo parou estritamente na captura e medição dos dados da folha oficial. A malha 3D NÃO foi gerada ainda.
            </p>
          </div>

          {/* Métricas Globais */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              1. Dimensões Globais
            </span>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                <span className="text-slate-400 block text-[10px]">Altura Total</span>
                <span className="font-bold text-amber-400 font-mono">
                  {m.totalHeightMm} mm
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                <span className="text-slate-400 block text-[10px]">Escala 2D → 3D</span>
                <span className="font-bold text-sky-400 font-mono">
                  1.6120 mm/px
                </span>
              </div>
            </div>
          </div>

          {/* Cabeça e Rosto */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              2. Cabeça & Rosto (Painéis 1 e 2)
            </span>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 font-mono text-[10.5px]">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Coroa / Ápice:</span>
                <span className="text-purple-300">Y = {m.totalHeightMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Olhos (Centro):</span>
                <span className="text-amber-300">X = ±{m.eyeFrontCenterMm[0]}, Y = {m.eyeFrontCenterMm[1]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Sobrancelhas:</span>
                <span className="text-purple-300">Y = {m.browMidYMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Nariz (Ponta):</span>
                <span className="text-amber-300">Y = {m.noseTipFrontYMm} mm (Z = +88)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Boca (Fenda):</span>
                <span className="text-pink-300">Y = {m.mouthSlitFrontYMm} mm (Z = +78)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Queixo (Ponta):</span>
                <span className="text-amber-300">Y = {m.chinFrontYMm} mm (Z = +68)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Pescoço (Solda):</span>
                <span className="text-emerald-300">Y = {m.neckWeldYMm} mm</span>
              </div>
            </div>
          </div>

          {/* Perfil Sagital 90° */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              3. Perfil Sagital 90° (Eixo Z em mm)
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-2 rounded-lg bg-slate-900/80 border border-slate-800 font-mono text-[10px]">
              <div>
                <span className="text-slate-400 font-sans block">Nariz:</span>
                <span className="text-rose-400 font-bold">+88 mm</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Lábios:</span>
                <span className="text-rose-400 font-bold">+78 mm</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Queixo:</span>
                <span className="text-rose-400 font-bold">+68 mm</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Glabela:</span>
                <span className="text-rose-400 font-bold">+65 mm</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Occipital:</span>
                <span className="text-blue-400 font-bold">-74 mm</span>
              </div>
              <div>
                <span className="text-slate-400 font-sans block">Orelha:</span>
                <span className="text-amber-300 font-bold">-8 mm</span>
              </div>
            </div>
          </div>

          {/* Braços em V-Pose & 5 Dedos */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              4. Braços em V-Pose & 5 Dedos
            </span>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 font-mono text-[10.5px]">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Ombro:</span>
                <span className="text-sky-300">X = ±{m.shoulderJointMm[0]}, Y = {m.shoulderJointMm[1]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Cotovelo:</span>
                <span className="text-sky-300">X = ±{m.elbowJointMm[0]}, Y = {m.elbowJointMm[1]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Punho:</span>
                <span className="text-sky-300">X = ±{m.wristJointMm[0]}, Y = {m.wristJointMm[1]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Palma:</span>
                <span className="text-sky-300">X = ±{m.palmCenterMm[0]}, Y = {m.palmCenterMm[1]}</span>
              </div>
              <div className="pt-1 mt-1 border-t border-slate-800 text-[10px] space-y-0.5">
                <span className="text-slate-400 font-sans block font-bold text-[9px] uppercase">
                  Pontas dos 5 Dedos em V:
                </span>
                <div className="flex justify-between text-pink-300">
                  <span>Polegar:</span>
                  <span>[{m.handTipsFrontMm.thumb[0]}, {m.handTipsFrontMm.thumb[1]}] mm</span>
                </div>
                <div className="flex justify-between text-pink-300">
                  <span>Indicador:</span>
                  <span>[{m.handTipsFrontMm.index[0]}, {m.handTipsFrontMm.index[1]}] mm</span>
                </div>
                <div className="flex justify-between text-pink-300">
                  <span>Médio:</span>
                  <span>[{m.handTipsFrontMm.middle[0]}, {m.handTipsFrontMm.middle[1]}] mm</span>
                </div>
                <div className="flex justify-between text-pink-300">
                  <span>Anelar:</span>
                  <span>[{m.handTipsFrontMm.ring[0]}, {m.handTipsFrontMm.ring[1]}] mm</span>
                </div>
                <div className="flex justify-between text-pink-300">
                  <span>Mínimo:</span>
                  <span>[{m.handTipsFrontMm.pinky[0]}, {m.handTipsFrontMm.pinky[1]}] mm</span>
                </div>
              </div>
            </div>
          </div>

          {/* Tronco, Pernas e Pés */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              5. Tronco, Pernas & Pés
            </span>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 font-mono text-[10.5px]">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Cava do Braço:</span>
                <span className="text-emerald-300">Y = {m.armpitYMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Cintura (Estreitamento):</span>
                <span className="text-emerald-300">HalfW = 104.5 mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Quadril (Abertura):</span>
                <span className="text-emerald-300">HalfW = 169.0 mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Virilha:</span>
                <span className="text-emerald-300">Y = {m.crotchYMm} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Joelho (Abertura V):</span>
                <span className="text-sky-300">X = ±240.0 mm, Y = 460 mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Tornozelo (Abertura V):</span>
                <span className="text-sky-300">X = ±360.0 mm, Y = 110 mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Pé (Posição X Real):</span>
                <span className="text-amber-300 font-bold">X = ±{m.footFrontBallMm.midX} mm (360..462)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Pé no Solo Y=0:</span>
                <span className="text-amber-400 font-bold">Comp. 261 mm (+188 / -73)</span>
              </div>
            </div>
          </div>

          {/* Paleta Oficial Amostrada */}
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              6. Paleta Oficial Amostrada (Pose 3 Ref)
            </span>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800">
                <div
                  className="w-5 h-5 rounded-md border border-slate-700 shrink-0"
                  style={{ backgroundColor: m.sampledPalette.skinChest }}
                />
                <div>
                  <span className="text-slate-400 block text-[9px]">Pele Luz</span>
                  <span className="font-mono text-slate-200">{m.sampledPalette.skinChest}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800">
                <div
                  className="w-5 h-5 rounded-md border border-slate-700 shrink-0"
                  style={{ backgroundColor: m.sampledPalette.skinShadow }}
                />
                <div>
                  <span className="text-slate-400 block text-[9px]">Pele Sombra</span>
                  <span className="font-mono text-slate-200">{m.sampledPalette.skinShadow}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800">
                <div
                  className="w-5 h-5 rounded-md border border-slate-700 shrink-0"
                  style={{ backgroundColor: m.sampledPalette.hairCopper }}
                />
                <div>
                  <span className="text-slate-400 block text-[9px]">Ruivo Cobre</span>
                  <span className="font-mono text-slate-200">{m.sampledPalette.hairCopper}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800">
                <div
                  className="w-5 h-5 rounded-md border border-slate-700 shrink-0"
                  style={{ backgroundColor: m.sampledPalette.outfitWhite }}
                />
                <div>
                  <span className="text-slate-400 block text-[9px]">Roupa Branca</span>
                  <span className="font-mono text-slate-200">{m.sampledPalette.outfitWhite}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
