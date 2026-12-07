import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Crown,
  Download,
  Eraser,
  Eye,
  Film,
  Gamepad2,
  Grid3X3,
  Layers,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import {
  DEFAULT_SCOUT_OPTIONS,
  type OutfitThemeId,
  type PixelHairStyleId,
  ScoutCharacter3D,
  type ScoutOutfitOptions,
} from './scoutCharacterMesh';
import {
  DEFAULT_PIXEL_SETTINGS,
  type PixelArtHDSettings,
  PixelArtHDCompositor,
  type PixelPaletteTheme,
} from './pixelArtHDCompositor';
import {
  ACTION_ACTS,
  ACTION_DURATION_SEC,
  evaluateLevi10sSequence,
  type FaceExpressionId,
} from './scoutActionRig';
import { UrbanStreetScene } from './urbanStreetScene';
import {
  DEFAULT_PRINCESS_TEXEL_SETTINGS,
  GRID_W,
  type PrincessAnimId,
  type PrincessExpressionId,
  type PrincessSceneId,
  type PrincessTexelSettings,
  PrincessTexelStudioRenderer,
  type PrincessViewAngleId,
  type RigJointId,
  type RigJointOffsets,
  type TexelVizModeId,
} from './princessTexelEngine';
import { clamp } from '../engine/deform';
import type { ActionType, MeshShell, MorphState } from '../engine/types';

interface PixelArtHDStudioModalProps {
  open: boolean;
  onClose: () => void;
  sourceShell?: MeshShell | null;
  morphs?: MorphState;
}

type StudioEngineId = 'princessTexel' | 'three3d';
type StudioModeId = 'action10s' | 'free';
type CameraPresetId =
  | 'front'
  | 'threeQuarter'
  | 'side'
  | 'back'
  | 'threeQuarterBack'
  | 'portrait'
  | 'upperBody'
  | 'street';
type StudioScenarioId = 'clean' | 'urban';
type PaintToolId = 'view' | 'brush' | 'eraser';

const PRINCESS_VIEW_OPTIONS: { id: PrincessViewAngleId; label: string; yaw: number }[] = [
  { id: 'front', label: 'Frente (0°)', yaw: 0 },
  { id: 'threeQuarter', label: '3/4 (45°)', yaw: 45 },
  { id: 'side', label: 'Perfil (90°)', yaw: 90 },
  { id: 'back', label: 'Costas (180°)', yaw: 180 },
  { id: 'threeQuarterBack', label: '3/4 Costas', yaw: 225 },
  { id: 'turn360', label: 'Giro 360° Vivo', yaw: 0 },
];

const PRINCESS_EXPRESSION_OPTIONS: { id: PrincessExpressionId; label: string }[] = [
  { id: 'neutral', label: 'Neutra' },
  { id: 'happy', label: 'Feliz' },
  { id: 'sad', label: 'Triste' },
  { id: 'angry', label: 'Brava' },
  { id: 'surprised', label: 'Surpresa' },
  { id: 'worried', label: 'Preocupada' },
  { id: 'determined', label: 'Determinada' },
  { id: 'shy', label: 'Tímida' },
];

const PRINCESS_ANIM_OPTIONS: { id: PrincessAnimId; label: string }[] = [
  { id: 'idle', label: 'Respiração Viva' },
  { id: 'walk', label: 'Caminhada Real' },
  { id: 'curtsy', label: 'Reverência' },
  { id: 'breeze', label: 'Brisa & Movimento' },
];

const VIZ_MODE_OPTIONS: { id: TexelVizModeId; label: string }[] = [
  { id: 'color', label: 'Pixel Art (99%)' },
  { id: 'losangoMesh', label: 'Malha Losangos 3D' },
  { id: 'splat3d', label: 'Relevo Texel 3D' },
  { id: 'depth', label: 'Profundidade Z' },
  { id: 'normals', label: 'Normais 3D (N)' },
  { id: 'vegetal', label: 'Papel Vegetal' },
];

const POSE_OPTIONS: { id: ActionType; label: string }[] = [
  { id: 'idle', label: 'Parada' },
  { id: 'walk', label: 'Caminhando' },
  { id: 'armT', label: 'Braços T' },
  { id: 'clapFront', label: 'Saudação' },
];

const EXPRESSION_OPTIONS: { id: FaceExpressionId; label: string }[] = [
  { id: 'stoic', label: 'Neutra' },
  { id: 'happy', label: 'Feliz' },
  { id: 'sad', label: 'Triste' },
  { id: 'battle', label: 'Brava' },
  { id: 'surprised', label: 'Surpresa' },
  { id: 'worried', label: 'Preocupada' },
  { id: 'determined', label: 'Determinada' },
  { id: 'shy', label: 'Tímida' },
];

const HAIR_OPTIONS: { id: PixelHairStyleId; label: string }[] = [
  { id: 'princessEliana', label: 'Princesa Longo' },
  { id: 'animeLong', label: 'Longo Escuro' },
  { id: 'levi', label: 'Levi Undercut' },
  { id: 'hange', label: 'Rabo Alto' },
  { id: 'chanel', label: 'Chanel' },
];

const THEME_OPTIONS: { id: PixelPaletteTheme; label: string }[] = [
  { id: 'sunset', label: 'Pôr do Sol' },
  { id: 'studio', label: 'Estúdio' },
  { id: 'night', label: 'Noturno' },
  { id: 'paper', label: 'Pergaminho' },
];

const GOWN_TEXEL_PALETTE: { hex: string; label: string }[] = [
  { hex: '#f6cf5b', label: 'Ouro Real' },
  { hex: '#fff1a8', label: 'Luz Ouro' },
  { hex: '#e3242f', label: 'Rubi Vivo' },
  { hex: '#fbf2e3', label: 'Renda Creme' },
  { hex: '#84161b', label: 'Veludo Sombra' },
  { hex: '#221215', label: 'Tinta 1px' },
];

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const PixelArtHDStudioModal: React.FC<PixelArtHDStudioModalProps> = ({
  open,
  onClose,
  sourceShell,
  morphs,
}) => {
  const princessCanvasRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const patternPadCanvasRef = useRef<HTMLCanvasElement>(null);

  // Default directly to our new Landmark-Traced 3D Texel Splatting Engine for Princess Eliana!
  const [studioEngine, setStudioEngine] = useState<StudioEngineId>('princessTexel');

  // --- PRINCESS ELIANA 3D TEXEL SPLATTING ENGINE STATE ---
  const [princessSettings, setPrincessSettings] = useState<PrincessTexelSettings>(() => ({
    ...DEFAULT_PRINCESS_TEXEL_SETTINGS,
    showLosangoMesh: true,
  }));
  const [princessPlaying, setPrincessPlaying] = useState<boolean>(true);
  const [paintTool, setPaintTool] = useState<PaintToolId>('view');
  const [paintColor, setPaintColor] = useState<string>('#f6cf5b');
  const [paintCount, setPaintCount] = useState<number>(0);
  const [hasJointOffsets, setHasJointOffsets] = useState<boolean>(false);

  const princessSettingsRef = useRef<PrincessTexelSettings>(princessSettings);
  const princessPlayingRef = useRef<boolean>(princessPlaying);
  const princessTimeRef = useRef<number>(0);
  const paintToolRef = useRef<PaintToolId>(paintTool);
  const paintColorRef = useRef<string>(paintColor);
  const customTexelsRef = useRef<Map<number, { color: string; z: number }>>(new Map());
  const jointOffsetsRef = useRef<RigJointOffsets>({});
  const hoverCellRef = useRef<{ gx: number; gy: number } | null>(null);
  const princessRendererRef = useRef<PrincessTexelStudioRenderer | null>(null);

  useEffect(() => {
    princessSettingsRef.current = princessSettings;
  }, [princessSettings]);
  useEffect(() => {
    princessPlayingRef.current = princessPlaying;
  }, [princessPlaying]);
  useEffect(() => {
    paintToolRef.current = paintTool;
  }, [paintTool]);
  useEffect(() => {
    paintColorRef.current = paintColor;
  }, [paintColor]);

  // --- 3D -> PROCEDURAL POLYGONAL STUDIO STATE ---
  const [studioMode, setStudioMode] = useState<StudioModeId>('free');
  const [scenario, setScenario] = useState<StudioScenarioId>('clean');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [animTimeUi, setAnimTimeUi] = useState<number>(0);
  const [stepped12fps, setStepped12fps] = useState<boolean>(true);
  const [cinematicCam, setCinematicCam] = useState<boolean>(true);

  const [pixelSettings, setPixelSettings] = useState<PixelArtHDSettings>(() => ({
    ...DEFAULT_PIXEL_SETTINGS,
    paletteTheme: 'paper',
  }));
  const [scoutOpts, setScoutOpts] = useState<ScoutOutfitOptions>(() => ({
    ...DEFAULT_SCOUT_OPTIONS,
  }));
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [cameraView, setCameraView] = useState<CameraPresetId>('front');

  // 2D -> 3D Live Texel Pattern Painter state
  const [gownBrushColor, setGownBrushColor] = useState<string>('#f6cf5b');
  const [gownBrushSize, setGownBrushSize] = useState<number>(2);
  const [gownMirrorSym, setGownMirrorSym] = useState<boolean>(true);

  const studioModeRef = useRef<StudioModeId>(studioMode);
  const scenarioRef = useRef<StudioScenarioId>(scenario);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const animTimeRef = useRef<number>(0);
  const stepped12fpsRef = useRef<boolean>(stepped12fps);
  const cinematicCamRef = useRef<boolean>(cinematicCam);
  const pixelSettingsRef = useRef<PixelArtHDSettings>(pixelSettings);
  const scoutOptsRef = useRef<ScoutOutfitOptions>(scoutOpts);
  const morphsRef = useRef<MorphState | undefined>(morphs);
  morphsRef.current = morphs;
  const autoRotateRef = useRef<boolean>(autoRotate);
  const lastImpactFrameRef = useRef<number>(0);

  useEffect(() => {
    studioModeRef.current = studioMode;
  }, [studioMode]);
  useEffect(() => {
    scenarioRef.current = scenario;
  }, [scenario]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    stepped12fpsRef.current = stepped12fps;
  }, [stepped12fps]);
  useEffect(() => {
    cinematicCamRef.current = cinematicCam;
  }, [cinematicCam]);
  useEffect(() => {
    pixelSettingsRef.current = pixelSettings;
  }, [pixelSettings]);
  useEffect(() => {
    scoutOptsRef.current = scoutOpts;
  }, [scoutOpts]);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  // Internal Three.js refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const compositorRef = useRef<PixelArtHDCompositor | null>(null);
  const characterRef = useRef<ScoutCharacter3D | null>(null);
  const elapsedRef = useRef<number>(0);

  const orbitRef = useRef({
    isDragging: false,
    prevX: 0,
    prevY: 0,
    yaw: 0.0,
    pitch: 0.04,
    distance: 790,
    targetX: 0,
    targetY: -105,
    targetZ: 0,
  });

  const orbitTargetRef = useRef({
    active: false,
    yaw: 0.0,
    pitch: 0.04,
    distance: 790,
    targetX: 0,
    targetY: -105,
  });

  const syncPatternPadPreview = useCallback(() => {
    const pad = patternPadCanvasRef.current;
    const src = characterRef.current?.getGownPatternCanvas();
    if (!pad || !src) return;
    const ctx = pad.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, pad.width, pad.height);
    ctx.drawImage(src, 0, 0, pad.width, pad.height);
  }, []);

  const applyCameraPreset = (preset: CameraPresetId) => {
    setCameraView(preset);
    const t = orbitTargetRef.current;
    t.active = true;
    if (preset === 'portrait') {
      t.distance = 225;
      t.targetX = 0;
      t.targetY = 132;
      t.yaw = 0.16;
      t.pitch = 0.04;
    } else if (preset === 'upperBody') {
      t.distance = 440;
      t.targetX = 0;
      t.targetY = 38;
      t.yaw = 0.28;
      t.pitch = 0.05;
    } else if (preset === 'front') {
      t.distance = 790;
      t.targetX = 0;
      t.targetY = -105;
      t.yaw = 0.0;
      t.pitch = 0.04;
    } else if (preset === 'threeQuarter') {
      t.distance = 790;
      t.targetX = 0;
      t.targetY = -105;
      t.yaw = 0.52;
      t.pitch = 0.05;
    } else if (preset === 'side') {
      t.distance = 790;
      t.targetX = 0;
      t.targetY = -105;
      t.yaw = 1.57;
      t.pitch = 0.04;
    } else if (preset === 'back') {
      t.distance = 790;
      t.targetX = 0;
      t.targetY = -105;
      t.yaw = Math.PI;
      t.pitch = 0.04;
    } else if (preset === 'threeQuarterBack') {
      t.distance = 790;
      t.targetX = 0;
      t.targetY = -105;
      t.yaw = 2.48;
      t.pitch = 0.05;
    } else if (preset === 'street') {
      t.distance = 980;
      t.targetX = -48;
      t.targetY = -115;
      t.yaw = 0.24;
      t.pitch = 0.06;
    }
  };

  const updateGownPatternOption = (
    patch: Pick<
      Partial<ScoutOutfitOptions>,
      'goldEmbroidery' | 'corsetLacing' | 'leatherBelt' | 'laceCuffs'
    >
  ) => {
    setScoutOpts((prev) => {
      const nextOpts: ScoutOutfitOptions = {
        ...prev,
        ...patch,
      };
      characterRef.current?.refreshGownPattern(nextOpts);
      requestAnimationFrame(syncPatternPadPreview);
      return nextOpts;
    });
  };

  const seekActionTime = (sec: number) => {
    const clamped = clamp(sec, 0, ACTION_DURATION_SEC - 0.001);
    animTimeRef.current = clamped;
    setAnimTimeUi(clamped);
  };

  // =========================================================================
  // LOOP 1: PRINCESS ELIANA LANDMARK-TRACED 3D TEXEL SPLATTING ENGINE
  // =========================================================================
  useEffect(() => {
    if (!open || studioEngine !== 'princessTexel' || !princessCanvasRef.current) return;
    const canvas = princessCanvasRef.current;
    const renderer = new PrincessTexelStudioRenderer();
    princessRendererRef.current = renderer;

    const syncSize = () => {
      const w = canvas.clientWidth || 860;
      const h = canvas.clientHeight || 580;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    syncSize();

    let isPointerDown = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartYaw = 0;
    let draggedJointId: RigJointId | null = null;
    let dragJointStartDx = 0;
    let dragJointStartDy = 0;

    const applyPaintAt = (clientX: number, clientY: number) => {
      const hit = renderer.clientToTexelCell(canvas, clientX, clientY);
      hoverCellRef.current = hit ? { gx: hit.gx, gy: hit.gy } : null;
      if (!isPointerDown || !hit) return;
      const tool = paintToolRef.current;
      if (tool === 'view') return;
      const key = hit.gy * GRID_W + hit.gx;
      const symKey = hit.gy * GRID_W + (GRID_W - 1 - hit.gx);
      if (tool === 'brush') {
        customTexelsRef.current.set(key, { color: paintColorRef.current, z: hit.zDefault });
        customTexelsRef.current.set(symKey, { color: paintColorRef.current, z: hit.zDefault });
        setPaintCount(customTexelsRef.current.size);
      } else if (tool === 'eraser') {
        customTexelsRef.current.delete(key);
        customTexelsRef.current.delete(symKey);
        setPaintCount(customTexelsRef.current.size);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartYaw = princessSettingsRef.current.yawDeg;
      draggedJointId = null;
      canvas.setPointerCapture(e.pointerId);
      if (paintToolRef.current !== 'view') {
        applyPaintAt(e.clientX, e.clientY);
        return;
      }
      // Check if user grabbed one of the 10 live articulated rig joint pins!
      const hitJoint = renderer.hitTestRigJointPin(canvas, e.clientX, e.clientY);
      if (hitJoint) {
        draggedJointId = hitJoint;
        const prev = jointOffsetsRef.current[hitJoint];
        dragJointStartDx = prev ? prev.dx : 0;
        dragJointStartDy = prev ? prev.dy : 0;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (paintToolRef.current !== 'view') {
        applyPaintAt(e.clientX, e.clientY);
      } else if (isPointerDown) {
        if (draggedJointId) {
          // Physically deform the connected Losango & Triangle polygons in real time!
          const cell = renderer.clientToTexelCell(canvas, e.clientX, e.clientY);
          const startCell = renderer.clientToTexelCell(canvas, dragStartX, dragStartY);
          const dgx = cell && startCell ? cell.gx - startCell.gx : (e.clientX - dragStartX) * 0.22;
          const dgy = cell && startCell ? cell.gy - startCell.gy : (e.clientY - dragStartY) * 0.22;
          jointOffsetsRef.current[draggedJointId] = {
            dx: clamp(dragJointStartDx + dgx, -18, 18),
            dy: clamp(dragJointStartDy + dgy, -18, 18),
          };
          setHasJointOffsets(true);
        } else {
          // Smoothly rotate 360° in 3D texel space when dragging background in view mode!
          const dx = e.clientX - dragStartX;
          const nextYaw = (((dragStartYaw + dx * 0.65) % 360) + 360) % 360;
          setPrincessSettings((s) => ({
            ...s,
            viewAngle: 'front',
            yawDeg: Math.round(nextYaw),
          }));
        }
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      draggedJointId = null;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    const onPointerLeave = () => {
      isPointerDown = false;
      draggedJointId = null;
      hoverCellRef.current = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const resizeObs = new ResizeObserver(syncSize);
    resizeObs.observe(canvas);

    let disposed = false;
    let rafId = 0;
    let prevMs = performance.now();

    const loop = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - prevMs) * 0.001, 0.08);
      prevMs = now;
      if (princessPlayingRef.current) {
        princessTimeRef.current += dt;
      }
      renderer.render(
        canvas,
        princessTimeRef.current,
        princessSettingsRef.current,
        customTexelsRef.current,
        paintToolRef.current === 'view' ? null : hoverCellRef.current,
        jointOffsetsRef.current
      );
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      princessRendererRef.current = null;
    };
  }, [open, studioEngine]);

  // =========================================================================
  // LOOP 2: 3D POLYGONAL MESH ENGINE
  // =========================================================================
  useEffect(() => {
    if (!open || studioEngine !== 'three3d' || !canvasRef.current || !sourceShell) return;

    const canvas = canvasRef.current;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    const isSoftwareGl = detectSoftwareWebGL();

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, w / h, 5, 6500);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(1);
    rendererRef.current = renderer;

    const compositor = new PixelArtHDCompositor();
    compositorRef.current = compositor;

    const urbanStreet = new UrbanStreetScene();
    urbanStreet.group.visible = scenarioRef.current === 'urban';
    scene.add(urbanStreet.group);

    const getMorphSig = (bType: string, m?: MorphState) =>
      bType === 'quadPixel' && m ? JSON.stringify(m) : '';
    let activeMorphSig = getMorphSig(scoutOptsRef.current.bodyType, morphsRef.current);
    let character = new ScoutCharacter3D(sourceShell, scoutOptsRef.current.bodyType, morphsRef.current);
    characterRef.current = character;
    scene.add(character.group);
    requestAnimationFrame(syncPatternPadPreview);

    const onPointerDown = (e: PointerEvent) => {
      orbitRef.current.isDragging = true;
      orbitRef.current.prevX = e.clientX;
      orbitRef.current.prevY = e.clientY;
      orbitTargetRef.current.active = false;
      if (studioModeRef.current === 'action10s' && cinematicCamRef.current) {
        cinematicCamRef.current = false;
        setCinematicCam(false);
      }
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!orbitRef.current.isDragging) return;
      const dx = e.clientX - orbitRef.current.prevX;
      const dy = e.clientY - orbitRef.current.prevY;
      orbitRef.current.prevX = e.clientX;
      orbitRef.current.prevY = e.clientY;
      orbitRef.current.yaw -= dx * 0.008;
      orbitRef.current.pitch = clamp(orbitRef.current.pitch + dy * 0.006, -0.58, 0.72);
    };
    const onPointerUp = (e: PointerEvent) => {
      orbitRef.current.isDragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitTargetRef.current.active = false;
      if (studioModeRef.current === 'action10s' && cinematicCamRef.current) {
        cinematicCamRef.current = false;
        setCinematicCam(false);
      }
      orbitRef.current.distance = clamp(orbitRef.current.distance + e.deltaY * 0.45, 130, 1300);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let disposed = false;
    let frameId = 0;
    let timerId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    let lastUiSyncMs = startMs;

    const scheduleNextSoftware = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(cb, 75);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - prevMs) * 0.001, 0.08);
      prevMs = now;
      const elapsed = (now - startMs) * 0.001;
      elapsedRef.current = elapsed;

      const curSettings = pixelSettingsRef.current;
      const curOpts = scoutOptsRef.current;
      const curScenario = scenarioRef.current;
      const effectiveWarmth = curSettings.paletteTheme === 'sunset' ? curSettings.sunsetWarmth : 0.08;

      urbanStreet.group.visible = curScenario === 'urban';
      if (urbanStreet.group.visible) {
        urbanStreet.update(elapsed, curSettings.paletteTheme, effectiveWarmth);
      }

      const nextMorphSig = getMorphSig(curOpts.bodyType, morphsRef.current);
      if (character.bodyType !== curOpts.bodyType || nextMorphSig !== activeMorphSig) {
        activeMorphSig = nextMorphSig;
        scene.remove(character.group);
        character.dispose();
        character = new ScoutCharacter3D(sourceShell, curOpts.bodyType, morphsRef.current);
        characterRef.current = character;
        scene.add(character.group);
        requestAnimationFrame(syncPatternPadPreview);
      }

      const isQuadChar =
        curOpts.bodyType === 'quadMale' ||
        curOpts.bodyType === 'quadFemale' ||
        curOpts.bodyType === 'quadPixel';
      const hasFootwearTo414 =
        curOpts.outfitTheme === 'princess' ||
        (curOpts.outfitTheme === 'casual' && (curOpts.showSneakers ?? true));
      const effectiveMinY =
        isQuadChar && hasFootwearTo414
          ? Math.min(character.boundsMinY, -414)
          : character.boundsMinY;
      character.group.position.y =
        curScenario === 'urban' && studioModeRef.current === 'free' ? -414 - effectiveMinY : 0;

      const o = orbitRef.current;
      let impactFrame = 0;
      let shakeX = 0;
      let shakeY = 0;

      if (studioModeRef.current === 'action10s') {
        if (isPlayingRef.current) {
          animTimeRef.current = (animTimeRef.current + dt) % ACTION_DURATION_SEC;
          if (now - lastUiSyncMs >= 65) {
            lastUiSyncMs = now;
            setAnimTimeUi(animTimeRef.current);
          }
        }

        const tAct = animTimeRef.current;
        const actionFrame = evaluateLevi10sSequence(tAct, stepped12fpsRef.current);
        impactFrame = actionFrame.impactFrame;
        character.updateAction10s(actionFrame, tAct, curOpts, effectiveWarmth);

        if (cinematicCamRef.current && !o.isDragging) {
          const shot = actionFrame.camera;
          o.yaw = shot.yaw;
          o.pitch = shot.pitch;
          o.distance = shot.distance;
          o.targetX = shot.targetX;
          o.targetY = shot.targetY;
          o.targetZ = shot.targetZ;
          if (shot.shake > 0.05) {
            shakeX = Math.sin(tAct * 145.0) * shot.shake;
            shakeY = Math.cos(tAct * 173.0) * shot.shake * 0.72;
          }
        }
      } else {
        const ot = orbitTargetRef.current;
        o.targetZ = 0;
        if (ot.active && !o.isDragging) {
          o.yaw = THREE.MathUtils.damp(o.yaw, ot.yaw, 9, dt);
          o.pitch = THREE.MathUtils.damp(o.pitch, ot.pitch, 9, dt);
          o.distance = THREE.MathUtils.damp(o.distance, ot.distance, 9, dt);
          o.targetX = THREE.MathUtils.damp(o.targetX, ot.targetX, 9, dt);
          o.targetY = THREE.MathUtils.damp(o.targetY, ot.targetY, 9, dt);
          if (
            Math.abs(o.yaw - ot.yaw) < 0.002 &&
            Math.abs(o.pitch - ot.pitch) < 0.002 &&
            Math.abs(o.distance - ot.distance) < 0.5 &&
            Math.abs(o.targetX - ot.targetX) < 0.5 &&
            Math.abs(o.targetY - ot.targetY) < 0.5
          ) {
            ot.active = false;
          }
        }
        if (autoRotateRef.current && !o.isDragging && !isSoftwareGl) {
          o.yaw += dt * 0.45;
        }
        character.update(elapsed, curOpts, effectiveWarmth);
      }

      lastImpactFrameRef.current = impactFrame;

      const cosP = Math.cos(o.pitch);
      const sinP = Math.sin(o.pitch);
      let camY = o.targetY + sinP * o.distance + shakeY;
      if (curScenario === 'urban') {
        camY = Math.max(-400, camY);
      }
      camera.position.set(
        o.targetX + Math.sin(o.yaw) * cosP * o.distance + shakeX,
        camY,
        o.targetZ + Math.cos(o.yaw) * cosP * o.distance
      );
      camera.lookAt(o.targetX + shakeX * 0.35, o.targetY + shakeY * 0.35, o.targetZ);

      compositor.render(renderer, scene, camera, elapsed, curSettings, impactFrame);

      if (isSoftwareGl) {
        scheduleNextSoftware(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    const resizeObserver = new ResizeObserver(() => {
      if (!canvasRef.current || !rendererRef.current || !cameraRef.current) return;
      const rw = canvasRef.current.clientWidth || 800;
      const rh = canvasRef.current.clientHeight || 600;
      cameraRef.current.aspect = rw / rh;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(rw, rh, false);
    });
    resizeObserver.observe(canvas);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      compositor.dispose();
      urbanStreet.dispose();
      character.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      compositorRef.current = null;
      characterRef.current = null;
    };
  }, [open, sourceShell, studioEngine, syncPatternPadPreview]);

  // Interactive 2D -> 3D Pattern Pad Painting Handler
  const handlePatternPadPaint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons !== 1 && e.type !== 'pointerdown') return;
    const pad = patternPadCanvasRef.current;
    const char = characterRef.current;
    if (!pad || !char) return;
    const rect = pad.getBoundingClientRect();
    const u = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const v = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    char.paintGownPixelUV(u, v, gownBrushColor, gownBrushSize, gownMirrorSym);
    syncPatternPadPreview();
  };

  if (!open) return null;

  const downloadSnapshot = () => {
    if (studioEngine === 'princessTexel') {
      const c2d = princessCanvasRef.current;
      const r2d = princessRendererRef.current;
      if (!c2d || !r2d) return;
      r2d.render(
        c2d,
        princessTimeRef.current,
        princessSettingsRef.current,
        customTexelsRef.current,
        null,
        jointOffsetsRef.current
      );
      const a = document.createElement('a');
      a.download = `princesa_eliana_3d_texel_splat_${Date.now()}.png`;
      a.href = c2d.toDataURL('image/png');
      a.click();
      return;
    }

    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    const compositor = compositorRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!canvas || !renderer || !compositor || !scene || !camera) return;

    compositor.render(
      renderer,
      scene,
      camera,
      elapsedRef.current,
      pixelSettingsRef.current,
      lastImpactFrameRef.current
    );
    const a = document.createElement('a');
    a.download = `pixel_art_3d_procedural_${Date.now()}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  let activeActIndex = 0;
  for (let i = 0; i < ACTION_ACTS.length; i++) {
    if (animTimeUi >= ACTION_ACTS[i].start && animTimeUi < ACTION_ACTS[i].end) {
      activeActIndex = i;
      break;
    }
  }

  const patternOpts = {
    goldEmbroidery: scoutOpts.goldEmbroidery ?? true,
    corsetLacing: scoutOpts.corsetLacing ?? true,
    leatherBelt: scoutOpts.leatherBelt ?? true,
    laceCuffs: scoutOpts.laceCuffs ?? true,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 sm:p-4">
      <div className="relative flex flex-col lg:flex-row w-full max-w-6xl h-[93vh] rounded-2xl bg-[#120f18] border border-amber-500/30 shadow-2xl overflow-hidden text-slate-200">
        {/* Top Floating Title Bar */}
        <div className="absolute top-2.5 left-4 z-20 flex items-center gap-2 pointer-events-none">
          <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-[#120f18]/92 border border-amber-400/40 text-amber-300 font-bold text-xs shadow-lg pointer-events-auto">
            <Crown className="w-4 h-4 text-amber-400" />
            <span>
              {studioEngine === 'princessTexel'
                ? 'Princesa Eliana · Engine 2D→3D Texel Splatting & Papel Vegetal (100% Procedural)'
                : `Malha 3D Quads · 2D→3D (${scoutOpts.texelDensity ?? 64} tx)`}
            </span>
          </div>
        </div>

        {/* Close & Snapshot Buttons */}
        <div className="absolute top-2.5 right-4 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={downloadSnapshot}
            title="Baixar Frame Pixel Art (PNG)"
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs shadow-md cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Salvar PNG</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Fechar Estúdio Pixel Art"
            className="p-1.5 rounded-xl bg-[#120f18]/90 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer border border-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Pixel Art Viewport */}
        <div
          className={`relative flex-1 h-full min-h-[360px] bg-[#0f0d16] overflow-hidden ${
            studioEngine === 'princessTexel'
              ? paintTool === 'view'
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-crosshair'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          {studioEngine === 'princessTexel' ? (
            <canvas
              key="princess-texel-splat-canvas"
              ref={princessCanvasRef}
              className="w-full h-full block [image-rendering:pixelated]"
            />
          ) : sourceShell ? (
            <canvas
              key="three3d-webgl-canvas"
              ref={canvasRef}
              className="w-full h-full block [image-rendering:pixelated]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-sm text-slate-400">
              Aguardando malha anatômica principal carregar...
            </div>
          )}

          {/* Bottom Controls */}
          {studioEngine === 'princessTexel' ? (
            <div className="absolute bottom-2.5 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 bg-[#120f18]/94 px-3 py-1.5 rounded-xl border border-amber-500/30 shadow-xl text-xs">
              {/* View Modes & 5 Reference Angles */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPrincessPlaying((v) => !v)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold transition-colors cursor-pointer"
                >
                  {princessPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{princessPlaying ? 'Pausar' : 'Animar'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPrincessSettings((s) => ({
                      ...s,
                      scene: 'sheet',
                      showFullSheetLayout: !s.showFullSheetLayout,
                    }))
                  }
                  className={`px-2 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                    princessSettings.scene === 'sheet' && princessSettings.showFullSheetLayout
                      ? 'bg-teal-500 text-black'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {princessSettings.showFullSheetLayout ? 'Folha 5 Vistas' : 'Foco Grande'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPrincessSettings((s) => ({
                      ...s,
                      showLosangoMesh: !s.showLosangoMesh,
                    }))
                  }
                  className={`px-2 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                    princessSettings.showLosangoMesh || princessSettings.vizMode === 'losangoMesh'
                      ? 'bg-amber-400 text-black'
                      : 'bg-white/10 text-amber-300 hover:bg-white/15'
                  }`}
                >
                  Malha Losangos
                </button>

                {hasJointOffsets && (
                  <button
                    type="button"
                    onClick={() => {
                      jointOffsetsRef.current = {};
                      setHasJointOffsets(false);
                    }}
                    title="Resetar articulações arrastadas na malha"
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/85 hover:bg-rose-500 text-white font-bold transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Resetar Pose</span>
                  </button>
                )}

                <div className="w-px h-4 bg-white/15 mx-0.5" />

                {PRINCESS_VIEW_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() =>
                      setPrincessSettings((s) => ({
                        ...s,
                        viewAngle: v.id,
                        yawDeg: v.yaw,
                        showFullSheetLayout: v.id === 'turn360' ? false : s.showFullSheetLayout,
                      }))
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      princessSettings.viewAngle === v.id
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              {/* Interactive 2D->3D Texel Paint Toolbar ("É só desenhar") */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPaintTool((t) => (t === 'brush' ? 'view' : 'brush'));
                    setPrincessSettings((s) => ({ ...s, showFullSheetLayout: false }));
                  }}
                  title="Desenhar texels 2D com profundidade Z automática"
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    paintTool === 'brush'
                      ? 'bg-amber-500 text-black font-bold'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Desenhar Texel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaintTool((t) => (t === 'eraser' ? 'view' : 'eraser'))}
                  title="Apagar texels desenhados"
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    paintTool === 'eraser'
                      ? 'bg-rose-500 text-white font-bold'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
                {paintTool === 'brush' && (
                  <div className="flex items-center gap-1 pl-1">
                    {GOWN_TEXEL_PALETTE.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setPaintColor(sw.hex)}
                        className={`w-4 h-4 rounded-sm border cursor-pointer ${
                          paintColor === sw.hex ? 'border-amber-300 scale-110' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                )}
                {paintCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      customTexelsRef.current.clear();
                      setPaintCount(0);
                    }}
                    title="Limpar texels desenhados"
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-rose-500/30 text-slate-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : studioMode === 'action10s' ? (
            <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col gap-2 bg-[#120f18]/94 px-3 py-2.5 rounded-xl border border-amber-500/25 shadow-xl text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((v) => !v)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pausar' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    seekActionTime(0);
                    setIsPlaying(true);
                  }}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={ACTION_DURATION_SEC - 0.01}
                  step={0.02}
                  value={animTimeUi}
                  onChange={(e) => seekActionTime(parseFloat(e.target.value))}
                  aria-label="Linha do tempo 10 segundos"
                  className="flex-1 min-w-[120px] accent-amber-500 cursor-pointer"
                />
                <span className="font-mono text-[11px] text-amber-300 tabular-nums w-[82px] text-right">
                  {animTimeUi.toFixed(2)}s / 10s
                </span>
                <button
                  type="button"
                  onClick={() => setStepped12fps((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    stepped12fps
                      ? 'bg-teal-500 text-black'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {stepped12fps ? '12 FPS Anime' : '60 FPS Suave'}
                </button>
                <button
                  type="button"
                  onClick={() => setCinematicCam((v) => !v)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    cinematicCam
                      ? 'bg-amber-500/90 text-black'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  <Camera className="w-3 h-3" />
                  <span>{cinematicCam ? 'Câmera Cine' : 'Órbita Livre'}</span>
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {ACTION_ACTS.map((act, idx) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => seekActionTime(act.start + 0.05)}
                    className={`py-1 px-1.5 rounded-lg text-[10px] sm:text-[11px] font-semibold truncate transition-colors cursor-pointer ${
                      activeActIndex === idx
                        ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200 font-bold'
                        : 'bg-white/5 border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-1.5 bg-[#120f18]/94 px-2.5 py-1.5 rounded-xl border border-amber-500/25 text-xs shadow-lg">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90 mr-1">
                  Vistas 3D:
                </span>
                {(
                  [
                    { id: 'front', label: 'Frente' },
                    { id: 'threeQuarter', label: '3/4' },
                    { id: 'side', label: 'Perfil' },
                    { id: 'back', label: 'Costas' },
                    { id: 'threeQuarterBack', label: '3/4 Costas' },
                    { id: 'portrait', label: 'Rosto' },
                    { id: 'street', label: 'Quarteirão' },
                  ] as { id: CameraPresetId; label: string }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => applyCameraPreset(v.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] transition-colors cursor-pointer ${
                      cameraView === v.id
                        ? 'bg-amber-500 text-black font-bold'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[11px] transition-colors cursor-pointer ${
                    autoRotate
                      ? 'bg-teal-500 text-black font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  Giro 360°
                </button>
                <button
                  type="button"
                  onClick={() => applyCameraPreset(cameraView)}
                  title="Resetar câmera"
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Controls Panel */}
        <div className="w-full lg:w-84 h-auto lg:h-full bg-[#181420] border-t lg:border-t-0 lg:border-l border-white/10 p-3.5 flex flex-col gap-2.5 overflow-y-auto text-xs">
          {/* Header & Engine Switcher */}
          <div className="pt-8 lg:pt-9">
            <div className="flex items-center justify-between mb-1.5">
              <h2 className="text-sm font-bold text-amber-400 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                Engine 2D→3D Texel Splat
              </h2>
              <div className="flex items-center gap-1 bg-black/35 p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setStudioEngine('princessTexel')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                    studioEngine === 'princessTexel'
                      ? 'bg-amber-500 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Texel Splat 3D
                </button>
                <button
                  type="button"
                  onClick={() => setStudioEngine('three3d')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                    studioEngine === 'three3d'
                      ? 'bg-teal-500 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Malha Poligonal
                </button>
              </div>
            </div>
          </div>

          {studioEngine === 'princessTexel' ? (
            <>
              {/* 1. Cenário & Modo de Exibição (Folha Real vs Rua Viva 2.5D vs Quadriculado) */}
              <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/5 border border-amber-500/30">
                <span className="font-semibold text-amber-300 flex items-center justify-between">
                  <span>Cenário & Enquadramento</span>
                  <span className="text-[10px] font-mono text-slate-400">90%+ Fiel</span>
                </span>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setPrincessSettings((s) => ({
                        ...s,
                        scene: 'sheet',
                        showFullSheetLayout: true,
                      }))
                    }
                    className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      princessSettings.scene === 'sheet' && princessSettings.showFullSheetLayout
                        ? 'bg-amber-500 text-black'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Folha 5 Vistas
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPrincessSettings((s) => ({
                        ...s,
                        scene: 'sheet',
                        showFullSheetLayout: false,
                      }))
                    }
                    className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      princessSettings.scene === 'sheet' && !princessSettings.showFullSheetLayout
                        ? 'bg-amber-500 text-black'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Foco Grande
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPrincessSettings((s) => ({
                        ...s,
                        scene: 'urban25d',
                        showFullSheetLayout: false,
                      }))
                    }
                    className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      princessSettings.scene === 'urban25d'
                        ? 'bg-teal-500 text-black'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Rua & Mercearia
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPrincessSettings((s) => ({
                      ...s,
                      scene: 'quadriculado',
                      showFullSheetLayout: false,
                      gridStrength: Math.max(0.45, s.gridStrength),
                      showLandmarks: true,
                    }))
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                    princessSettings.scene === 'quadriculado'
                      ? 'bg-amber-500 text-black'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                  <span>Prancheta Quadriculada + Papel Vegetal</span>
                </button>
              </div>

              {/* 2. Papel Vegetal, Landmarks & Texel Splatting 3D (Profundidade Z + Normais) */}
              <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/5 border border-teal-500/30">
                <span className="font-semibold text-teal-300 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-teal-400" />
                    Texel Splatting 3D & Papel Vegetal
                  </span>
                  <span className="text-[10px] font-mono text-amber-300">
                    {princessSettings.yawDeg}°
                  </span>
                </span>

                <div className="grid grid-cols-2 gap-1">
                  {VIZ_MODE_OPTIONS.map((vm) => (
                    <button
                      key={vm.id}
                      type="button"
                      onClick={() =>
                        setPrincessSettings((s) => ({
                          ...s,
                          vizMode: vm.id,
                          showLandmarks: vm.id === 'vegetal' ? true : s.showLandmarks,
                        }))
                      }
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        princessSettings.vizMode === vm.id
                          ? 'bg-teal-500 text-black font-bold'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {vm.label}
                    </button>
                  ))}
                </div>

                {/* Continuous 360° Yaw Angle Slider ("Redesenha os ângulos que faltam") */}
                <div>
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span>Ângulo 360° (Síntese Contínua)</span>
                    <span className="font-mono text-amber-400">{princessSettings.yawDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="359"
                    step="1"
                    value={princessSettings.yawDeg}
                    onChange={(e) =>
                      setPrincessSettings((s) => ({
                        ...s,
                        viewAngle: 'front',
                        yawDeg: parseInt(e.target.value, 10),
                        showFullSheetLayout: false,
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                {/* 3D Texel Depth & Relief Parallax */}
                <div>
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span>Profundidade Texel 3D (Z-Splat)</span>
                    <span className="font-mono text-teal-400">
                      {Math.round(princessSettings.depthStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    value={princessSettings.depthStrength}
                    onChange={(e) =>
                      setPrincessSettings((s) => ({
                        ...s,
                        depthStrength: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-teal-500"
                  />
                </div>

                <div className="flex flex-col gap-1 pt-1 border-t border-white/10 text-[11px] text-slate-300">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-amber-200 font-semibold">
                      Malha Poligonal (Losangos + Triângulos)
                    </span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showLosangoMesh}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showLosangoMesh: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Facetas 45° (Quadrados → Losangos)</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.losangoSubdivision}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({
                          ...s,
                          losangoSubdivision: e.target.checked,
                        }))
                      }
                      className="accent-teal-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Pinos Landmarks (Papel Vegetal)</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showLandmarks}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showLandmarks: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* 3. Animação Real & 8 Expressões da Folha */}
              <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10">
                <span className="font-semibold text-slate-200">Animação Fluida (Zero Robótico)</span>
                <div className="grid grid-cols-2 gap-1">
                  {PRINCESS_ANIM_OPTIONS.map((an) => (
                    <button
                      key={an.id}
                      type="button"
                      onClick={() => setPrincessSettings((s) => ({ ...s, animation: an.id }))}
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        princessSettings.animation === an.id
                          ? 'bg-teal-500 text-black font-bold'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {an.label}
                    </button>
                  ))}
                </div>

                <span className="font-semibold text-slate-200 pt-1 border-t border-white/10">
                  8 Expressões Faciais (Datasheet)
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {PRINCESS_EXPRESSION_OPTIONS.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setPrincessSettings((s) => ({ ...s, expression: ex.id }))}
                      className={`py-1 px-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        princessSettings.expression === ex.id
                          ? 'bg-amber-500 text-black font-bold'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Camadas Procedurais da Roupa & Acessórios + Quadriculado */}
              <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/5 border border-white/10">
                <span className="font-semibold text-amber-300">
                  Camadas Procedurais (Roupas & Acessórios)
                </span>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Coroa + Rubi</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showCrown}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showCrown: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Capa + Broches</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showCape}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showCape: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Bordado Ouro</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showGoldEmbroidery}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({
                          ...s,
                          showGoldEmbroidery: e.target.checked,
                        }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Cinto & Fivela</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showBelt}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showBelt: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Corset Costas (X)</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showCorsetLacing}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({
                          ...s,
                          showCorsetLacing: e.target.checked,
                        }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Renda Punhos</span>
                    <input
                      type="checkbox"
                      checked={princessSettings.showLaceCuffs}
                      onChange={(e) =>
                        setPrincessSettings((s) => ({ ...s, showLaceCuffs: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="pt-1 border-t border-white/10">
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span>Linhas do Quadriculado</span>
                    <span className="font-mono text-amber-400">
                      {Math.round(princessSettings.gridStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={princessSettings.gridStrength}
                    onChange={(e) =>
                      setPrincessSettings((s) => ({
                        ...s,
                        gridStrength: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              {/* 1. Personagem & Presets 3D Poligonais */}
              <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/5 border border-amber-500/30">
                <span className="font-semibold text-amber-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-400" />
                    Malha Poligonal 3D
                  </span>
                </span>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setScoutOpts((o) => ({
                        ...o,
                        bodyType: 'quadFemale',
                        outfitTheme: 'princess',
                        hairStyle: 'princessEliana',
                        showCrown: true,
                        showGown: true,
                        showCape: true,
                      }));
                    }}
                    className={`py-1.5 px-1.5 rounded-lg text-center text-[11px] font-semibold transition-colors cursor-pointer ${
                      scoutOpts.bodyType === 'quadFemale' && scoutOpts.outfitTheme === 'princess'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Princesa 3D
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScoutOpts((o) => ({
                        ...o,
                        bodyType: 'quadFemale',
                        outfitTheme: 'casual',
                        hairStyle: 'animeLong',
                      }))
                    }
                    className={`py-1.5 px-1.5 rounded-lg text-center text-[11px] font-semibold transition-colors cursor-pointer ${
                      scoutOpts.bodyType === 'quadFemale' && scoutOpts.outfitTheme === 'casual'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Fem Casual
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScoutOpts((o) => ({
                        ...o,
                        bodyType: 'quadMale',
                        outfitTheme: 'casual',
                        hairStyle: 'levi',
                      }))
                    }
                    className={`py-1.5 px-1.5 rounded-lg text-center text-[11px] font-semibold transition-colors cursor-pointer ${
                      scoutOpts.bodyType === 'quadMale'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Masc Quad
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('free');
                      setScenario('clean');
                    }}
                    className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                      studioMode === 'free' && scenario === 'clean'
                        ? 'bg-teal-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Fundo Limpo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('free');
                      setScenario('urban');
                    }}
                    className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                      studioMode === 'free' && scenario === 'urban'
                        ? 'bg-teal-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Rua 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('action10s');
                      setCinematicCam(true);
                      setIsPlaying(true);
                    }}
                    className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                      studioMode === 'action10s'
                        ? 'bg-amber-500 text-black font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    <Film className="w-3 h-3" />
                    <span>Cine 10s</span>
                  </button>
                </div>
              </div>

              {/* 2. 8 Expressões Faciais + Pose */}
              {studioMode === 'free' && (
                <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">8 Expressões Procedurais</span>
                    <button
                      type="button"
                      onClick={() => applyCameraPreset('portrait')}
                      className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                    >
                      Focar Rosto
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {EXPRESSION_OPTIONS.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => setScoutOpts((o) => ({ ...o, expression: ex.id }))}
                        className={`py-1 px-1 rounded-lg text-center text-[10px] font-semibold transition-colors cursor-pointer ${
                          scoutOpts.expression === ex.id
                            ? 'bg-amber-500 text-black font-bold'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1 pt-1 border-t border-white/10">
                    {POSE_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setScoutOpts((o) => ({ ...o, action: p.id }))}
                        className={`py-1 px-1 rounded-lg text-center text-[10px] font-semibold transition-colors cursor-pointer ${
                          scoutOpts.action === p.id
                            ? 'bg-teal-500 text-black font-bold'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Roupas & Acessórios 2D -> 3D */}
              <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/5 border border-amber-500/30">
                <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  Atelier 2D→3D (Molde no Vestido)
                </span>

                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/35 border border-white/10">
                  {(
                    [
                      { id: 'princess', label: 'Princesa 2D→3D' },
                      { id: 'casual', label: 'Casual' },
                      { id: 'scout', label: 'Tropa' },
                    ] as { id: OutfitThemeId; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setScoutOpts((o) => ({ ...o, outfitTheme: tab.id }))}
                      className={`py-1 px-1 rounded-md text-center text-[10px] font-bold transition-colors cursor-pointer ${
                        scoutOpts.outfitTheme === tab.id
                          ? 'bg-amber-500 text-black'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {scoutOpts.outfitTheme === 'princess' ? (
                  <>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Coroa Real 3D</span>
                        <input
                          type="checkbox"
                          checked={scoutOpts.showCrown ?? true}
                          onChange={(e) =>
                            setScoutOpts((o) => ({ ...o, showCrown: e.target.checked }))
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Capa Real</span>
                        <input
                          type="checkbox"
                          checked={scoutOpts.showCape}
                          onChange={(e) =>
                            setScoutOpts((o) => ({ ...o, showCape: e.target.checked }))
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Bordado Ouro</span>
                        <input
                          type="checkbox"
                          checked={patternOpts.goldEmbroidery}
                          onChange={(e) =>
                            updateGownPatternOption({ goldEmbroidery: e.target.checked })
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Corset Costas (X)</span>
                        <input
                          type="checkbox"
                          checked={patternOpts.corsetLacing}
                          onChange={(e) =>
                            updateGownPatternOption({ corsetLacing: e.target.checked })
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Cinto & Fivela</span>
                        <input
                          type="checkbox"
                          checked={patternOpts.leatherBelt}
                          onChange={(e) =>
                            updateGownPatternOption({ leatherBelt: e.target.checked })
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>Renda Punhos</span>
                        <input
                          type="checkbox"
                          checked={patternOpts.laceCuffs}
                          onChange={(e) =>
                            updateGownPatternOption({ laceCuffs: e.target.checked })
                          }
                          className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* Interactive 128x128 2D->3D Live Pattern Drawing Pad */}
                    <div className="flex flex-col gap-1.5 pt-1.5 border-t border-white/10">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-amber-200 flex items-center gap-1">
                          <Paintbrush className="w-3 h-3 text-amber-400" />
                          Molde 2D→3D (Desenhe no Vestido)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            characterRef.current?.clearCustomGownPaint();
                            syncPatternPadPreview();
                          }}
                          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-rose-500/30 text-[10px] text-slate-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Limpar</span>
                        </button>
                      </div>

                      <div className="flex items-start gap-2">
                        <div className="relative rounded-lg overflow-hidden border border-amber-400/50 bg-[#1a131c] shrink-0">
                          <canvas
                            ref={patternPadCanvasRef}
                            width={128}
                            height={128}
                            onPointerDown={(e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              handlePatternPadPaint(e);
                            }}
                            onPointerMove={handlePatternPadPaint}
                            onPointerUp={(e) => {
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            }}
                            className="w-[108px] h-[108px] block cursor-crosshair [image-rendering:pixelated]"
                          />
                        </div>

                        <div className="flex flex-col gap-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-1">
                            {GOWN_TEXEL_PALETTE.map((sw) => (
                              <button
                                key={sw.hex}
                                type="button"
                                title={sw.label}
                                onClick={() => setGownBrushColor(sw.hex)}
                                className={`w-5 h-5 rounded-md border cursor-pointer ${
                                  gownBrushColor === sw.hex
                                    ? 'border-amber-300 scale-110 ring-1 ring-amber-300'
                                    : 'border-white/25'
                                }`}
                                style={{ backgroundColor: sw.hex }}
                              />
                            ))}
                            <button
                              type="button"
                              onClick={() => setGownBrushColor('eraser')}
                              className={`px-1.5 py-0.5 rounded-md border text-[10px] flex items-center gap-0.5 cursor-pointer ${
                                gownBrushColor === 'eraser'
                                  ? 'bg-rose-500 text-white border-rose-300 font-bold'
                                  : 'bg-white/10 text-slate-300 border-white/20'
                              }`}
                            >
                              <Eraser className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-300">
                            <span>Pincel: {gownBrushSize}px</span>
                            <div className="flex gap-1">
                              {[1, 2, 4].map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => setGownBrushSize(sz)}
                                  className={`px-1.5 py-0.5 rounded font-mono cursor-pointer ${
                                    gownBrushSize === sz
                                      ? 'bg-amber-500 text-black font-bold'
                                      : 'bg-white/10 text-slate-300'
                                  }`}
                                >
                                  {sz}px
                                </button>
                              ))}
                            </div>
                          </div>

                          <label className="flex items-center justify-between cursor-pointer text-[10px] text-slate-300">
                            <span>Simetria</span>
                            <input
                              type="checkbox"
                              checked={gownMirrorSym}
                              onChange={(e) => setGownMirrorSym(e.target.checked)}
                              className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  </>
                ) : scoutOpts.outfitTheme === 'casual' ? (
                  <>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Blusa Branca 2D→3D</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showBlusa ?? true}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showBlusa: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Calça Moletom 2D→3D</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showMoletom ?? true}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showMoletom: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Tênis Casuais</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showSneakers ?? true}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showSneakers: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Capa Tropa</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showCape}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showCape: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Jaqueta & Lenço</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showJacket}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showJacket: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span>Arnês & Cinto</span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showHarness}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showHarness: e.target.checked }))}
                        className="accent-teal-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer py-0.5">
                      <span className="flex items-center gap-1">
                        <Swords className="w-3.5 h-3.5 text-amber-400" />
                        Lâminas Duplas
                      </span>
                      <input
                        type="checkbox"
                        checked={scoutOpts.showBlades}
                        onChange={(e) => setScoutOpts((o) => ({ ...o, showBlades: e.target.checked }))}
                        className="accent-amber-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                  </>
                )}

                <div className="pt-1.5 border-t border-white/10 flex flex-col gap-1.5">
                  <span className="font-semibold text-slate-300">Cabelo 3D em Fitas</span>
                  <div className="grid grid-cols-3 gap-1">
                    {HAIR_OPTIONS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setScoutOpts((o) => ({ ...o, hairStyle: h.id }))}
                        className={`py-1 px-1 rounded-lg text-center text-[10px] font-semibold transition-colors cursor-pointer ${
                          scoutOpts.hairStyle === h.id
                            ? 'bg-teal-500 text-black font-bold'
                            : 'bg-white/10 text-slate-300 hover:bg-white/15'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="flex items-center gap-1 text-slate-300 text-[11px]">
                      <Wind className="w-3 h-3 text-teal-400" />
                      Vento (Capa & Cabelo)
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={scoutOpts.windStrength}
                      onChange={(e) =>
                        setScoutOpts((o) => ({ ...o, windStrength: parseFloat(e.target.value) }))
                      }
                      className="w-28 accent-teal-500"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Texel Splatting 3D + Grade Pixel + Topologia */}
              <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/5 border border-teal-500/25">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-teal-300">Texel Splatting 3D</span>
                  <span className="font-mono text-amber-400">{scoutOpts.texelDensity ?? 64} tx</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[48, 64, 96, 128].map((td) => (
                    <button
                      key={td}
                      type="button"
                      onClick={() => setScoutOpts((o) => ({ ...o, texelDensity: td }))}
                      className={`py-1 rounded-lg font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                        (scoutOpts.texelDensity ?? 64) === td
                          ? 'bg-teal-500 text-black'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {td} tx
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1 pt-1 border-t border-white/10">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPixelSettings((s) => ({ ...s, paletteTheme: t.id }))}
                      className={`py-1 px-2 rounded-lg text-center text-[10px] font-semibold transition-colors cursor-pointer ${
                        pixelSettings.paletteTheme === t.id
                          ? 'bg-amber-500 text-black font-bold'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-1 pt-1 border-t border-white/10 text-[11px] text-slate-300">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Mostrar Anéis de Quads 3D</span>
                    <input
                      type="checkbox"
                      checked={scoutOpts.showQuadWireframe ?? false}
                      onChange={(e) =>
                        setScoutOpts((o) => ({ ...o, showQuadWireframe: e.target.checked }))
                      }
                      className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Esqueleto (17 Ossos + Dedos)</span>
                    <input
                      type="checkbox"
                      checked={scoutOpts.showRigSkeleton ?? false}
                      onChange={(e) =>
                        setScoutOpts((o) => ({ ...o, showRigSkeleton: e.target.checked }))
                      }
                      className="accent-teal-500 w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
