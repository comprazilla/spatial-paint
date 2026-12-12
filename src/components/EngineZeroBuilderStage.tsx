import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  createAstralCapeShell,
  type AstralCapeShell,
  updateAstralCapePose,
} from '../engine/astralCapeLayer';
import {
  createTankTopShell,
  type TankTopShell,
  updateTankTopPose,
} from '../engine/clothLayer';
import {
  applyMorphsAndAction,
  DEFAULT_SKIN_LAYER,
  getActionCyclePeriod,
} from '../engine/deform';
import {
  buildTexturedShellFromJSON,
  parseGLBArrayBufferRich,
  parseGLTFTextRich,
  parseOBJTextRich,
} from '../engine/glbExtractor';
import { StudioHair2D } from '../engine/hair2d';
import {
  DEFAULT_FACE_POSE,
  DEFAULT_HAND_POSE,
  refineHandRegion,
} from '../engine/handRig';
import {
  createMageOutfitShell,
  type MageOutfitShell,
  updateMageOutfitPose,
} from '../engine/mageOutfitLayer';
import {
  bakeSmoothShell,
  buildAstralMageShell,
  buildChild650Shell,
  buildMeshFromPackedJSON,
  FEMALE_BASE_650_URL,
  FEMALE_BASE_1100_URL,
  FEMALE_BASE_1650_URL,
} from '../engine/meshEngine';
import { StudioRenderer2D } from '../engine/renderer2d';
import { StudioRenderer3D } from '../engine/renderer3d';
import { createScalpShell, type ScalpShell, updateScalpPose } from '../engine/scalpLayer';
import {
  createShortsShell,
  type ShortsShell,
  updateShortsPose,
} from '../engine/shortsLayer';
import type {
  ActionType,
  AstralCapeLayerState,
  ClothingLayerState,
  FacePoseState,
  HairLayerState,
  HandPoseState,
  IsolationPart,
  MageOutfitLayerState,
  MeshShell,
  MorphState,
  PackedMeshJSON,
  PaletteKey,
  ShortsLayerState,
  SkinLayerState,
  SkinStyleId,
} from '../engine/types';
import type {
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export type EngineZeroBasePreset =
  | 'base1650'
  | 'base1100'
  | 'base650'
  | 'child650'
  | 'astralMage';

export interface ImportedAssetInfo {
  name: string;
  fileExt: string;
  vertexCount: number;
  faceCount: number;
  hasTextures: boolean;
  isExternalObject: boolean;
}

export interface EngineZeroBuilderHandle extends UnifiedStageHandle {
  importMeshFile: (file: File) => Promise<string>;
  resetToBasePreset: () => Promise<void>;
}

export interface EngineZeroBuilderStageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  morphs: MorphState;
  basePreset: EngineZeroBasePreset;
  isolationPart: IsolationPart;
  skinLayer: SkinLayerState;
  hairLayer: HairLayerState;
  showHair: boolean;
  hairBustOnly: boolean;
  showOutfit: boolean;
  clothingLayer: ClothingLayerState;
  shortsLayer: ShortsLayerState;
  capeLayer: AstralCapeLayerState;
  mageOutfitLayer: MageOutfitLayerState;
  showWireframe: boolean;
  autoRotate: boolean;
  onTriangleCountChange?: (count: number) => void;
  onStatusMessage?: (msg: string) => void;
  onImportedAssetChange?: (info: ImportedAssetInfo | null) => void;
  stageRef?: React.Ref<EngineZeroBuilderHandle>;
}

const ANGLE_DEG: Record<UnifiedCameraAngle, { yaw: number; pitch: number }> = {
  front: { yaw: 0, pitch: 2 },
  threeQuarter: { yaw: 332, pitch: 4 },
  profile: { yaw: 90, pitch: 2 },
  back: { yaw: 180, pitch: 3 },
};

const FOCUS_CAM: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; zoom: number }
> = {
  full: { tx: 0, ty: -120, tz: 0, zoom: 1.05 },
  face: { tx: 0, ty: 142, tz: 0, zoom: 5.4 },
  hands: { tx: 168, ty: -92, tz: 10, zoom: 5.6 },
  feet: { tx: 0, ty: -386, tz: 12, zoom: 4.5 },
};

function mapUnifiedActionToEngine0(action: UnifiedRigState['action']): ActionType {
  switch (action) {
    case 'walk':
      return 'walk';
    case 'jump':
      return 'jump';
    case 'sit':
      return 'sit';
    case 'clapFront':
      return 'clapFront';
    case 'armsUp':
      return 'armsUp';
    default:
      return 'idle';
  }
}

function mapStyleModeToSkinStyle(
  styleMode: UnifiedStyleMode,
  fallback: SkinStyleId
): SkinStyleId {
  if (styleMode === 'argila') return 'argila';
  if (styleMode === 'zonas') return 'zonas';
  if (styleMode === 'normal') return 'normal';
  return fallback;
}

export const EngineZeroBuilderStage: React.FC<EngineZeroBuilderStageProps> = ({
  darkBg,
  styleMode,
  lighting,
  rig,
  morphs,
  basePreset,
  isolationPart,
  skinLayer,
  hairLayer,
  showHair,
  hairBustOnly,
  showOutfit,
  clothingLayer,
  shortsLayer,
  capeLayer,
  mageOutfitLayer,
  showWireframe,
  autoRotate,
  onTriangleCountChange,
  onStatusMessage,
  onImportedAssetChange,
  stageRef,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const webglHostRef = useRef<HTMLDivElement | null>(null);
  const hairBackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const renderer3dRef = useRef<StudioRenderer3D | null>(null);
  const renderer2dRef = useRef<StudioRenderer2D | null>(null);
  const hair2dRef = useRef<StudioHair2D | null>(null);

  const shellRef = useRef<MeshShell | null>(null);
  const clothRef = useRef<TankTopShell | null>(null);
  const shortsRef = useRef<ShortsShell | null>(null);
  const capeRef = useRef<AstralCapeShell | null>(null);
  const mageOutfitRef = useRef<MageOutfitShell | null>(null);
  const scalpRef = useRef<ScalpShell | null>(null);
  const isExternalImportRef = useRef<boolean>(false);
  const importedHomeCamRef = useRef<{ tx: number; ty: number; tz: number; zoom: number } | null>(null);

  const [loadingLabel, setLoadingLabel] = useState<string | null>('Carregando Importados...');
  const [dragOver, setDragOver] = useState(false);

  const camRef = useRef({
    yaw: 332,
    pitch: 4,
    zoom: 1.05,
    tx: 0,
    ty: -120,
    tz: 0,
    panX: 0,
    panY: 0,
    targetYaw: 332,
    targetPitch: 4,
    targetZoom: 1.05,
    targetTx: 0,
    targetTy: -120,
    targetTz: 0,
    autoRotate: false,
    dirty: true,
  });

  const liveRef = useRef({
    darkBg,
    styleMode,
    lighting,
    rig,
    morphs,
    isolationPart,
    skinLayer,
    hairLayer,
    showHair,
    hairBustOnly,
    showOutfit,
    clothingLayer,
    shortsLayer,
    capeLayer,
    mageOutfitLayer,
    showWireframe,
    autoRotate,
  });

  useEffect(() => {
    liveRef.current = {
      darkBg,
      styleMode,
      lighting,
      rig,
      morphs,
      isolationPart,
      skinLayer,
      hairLayer,
      showHair,
      hairBustOnly,
      showOutfit,
      clothingLayer,
      shortsLayer,
      capeLayer,
      mageOutfitLayer,
      showWireframe,
      autoRotate,
    };
    camRef.current.autoRotate = autoRotate;
    camRef.current.dirty = true;
  }, [
    darkBg,
    styleMode,
    lighting,
    rig,
    morphs,
    isolationPart,
    skinLayer,
    hairLayer,
    showHair,
    hairBustOnly,
    showOutfit,
    clothingLayer,
    shortsLayer,
    capeLayer,
    mageOutfitLayer,
    showWireframe,
    autoRotate,
  ]);

  // Quando o modo Só Busto (Estúdio de Cabelo) é ativado, foca automaticamente o busto/cabeça
  useEffect(() => {
    if (isExternalImportRef.current) return;
    if (hairBustOnly) {
      camRef.current.targetTx = 0;
      camRef.current.targetTy = 138;
      camRef.current.targetTz = 0;
      camRef.current.targetZoom = 4.6;
      camRef.current.dirty = true;
    } else if (isolationPart === 'full') {
      camRef.current.targetTx = 0;
      camRef.current.targetTy = -120;
      camRef.current.targetTz = 0;
      camRef.current.targetZoom = 1.05;
      camRef.current.dirty = true;
    }
  }, [hairBustOnly, isolationPart]);

  const computeImportedHomeFrame = (shell: MeshShell) => {
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    let minZ = 1e9;
    let maxZ = -1e9;
    for (let i = 0; i < shell.verts.length; i++) {
      const x = shell.restX[i];
      const y = shell.restY[i];
      const z = shell.restZ[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const spanY = Math.max(40, maxY - minY);
    const spanHoriz = Math.max(40, maxX - minX, maxZ - minZ);
    const fitZoom = Math.max(0.55, Math.min(2.2, Math.min(592 / spanY, 540 / spanHoriz) * 1.05));
    return { tx: cx, ty: cy, tz: cz, zoom: fitZoom };
  };

  const attachGarmentsForShell = (shell: MeshShell, isExternalObject: boolean) => {
    shellRef.current = shell;
    isExternalImportRef.current = isExternalObject;
    if (isExternalObject) {
      clothRef.current = null;
      shortsRef.current = null;
      capeRef.current = null;
      mageOutfitRef.current = null;
      scalpRef.current = null;
      const frame = computeImportedHomeFrame(shell);
      importedHomeCamRef.current = frame;
      camRef.current.targetTx = frame.tx;
      camRef.current.targetTy = frame.ty;
      camRef.current.targetTz = frame.tz;
      camRef.current.targetZoom = frame.zoom;
      camRef.current.panX = 0;
      camRef.current.panY = 0;
    } else {
      importedHomeCamRef.current = null;
      try {
        clothRef.current = createTankTopShell();
        shortsRef.current = createShortsShell();
        capeRef.current = createAstralCapeShell();
        mageOutfitRef.current = createMageOutfitShell();
        scalpRef.current = createScalpShell();
      } catch {
        clothRef.current = null;
        shortsRef.current = null;
        capeRef.current = null;
        mageOutfitRef.current = null;
        scalpRef.current = null;
      }
      const f = FOCUS_CAM.full;
      camRef.current.targetTx = f.tx;
      camRef.current.targetTy = f.ty;
      camRef.current.targetTz = f.tz;
      camRef.current.targetZoom = f.zoom;
    }
    onTriangleCountChange?.(shell.faces.length);
    camRef.current.dirty = true;
  };

  const loadBasePresetShell = async (preset: EngineZeroBasePreset, isCancelled?: () => boolean) => {
    setLoadingLabel('Carregando base de referência...');
    try {
      const url =
        preset === 'base1100'
          ? FEMALE_BASE_1100_URL
          : preset === 'base650' || preset === 'child650'
            ? FEMALE_BASE_650_URL
            : FEMALE_BASE_1650_URL;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Falha ao carregar ${url}`);
      const json = (await res.json()) as PackedMeshJSON;
      if (isCancelled?.()) return;

      let shell: MeshShell;
      if (preset === 'base1650') {
        const raw = buildMeshFromPackedJSON(json);
        shell = bakeSmoothShell(refineHandRegion(raw), { handRefined: true });
      } else if (preset === 'child650') {
        shell = buildChild650Shell(json);
      } else if (preset === 'astralMage') {
        shell = buildAstralMageShell(json);
      } else {
        shell = bakeSmoothShell(buildMeshFromPackedJSON(json));
      }

      if (isCancelled?.()) return;
      attachGarmentsForShell(shell, false);
      onImportedAssetChange?.(null);
      setLoadingLabel(null);
      onStatusMessage?.(`Base carregada: ${shell.verts.length.toLocaleString('pt-BR')}v`);
    } catch (err) {
      if (!isCancelled?.()) {
        setLoadingLabel(
          err instanceof Error ? `Erro: ${err.message}` : 'Erro ao carregar malha em Importados'
        );
      }
    }
  };

  // Carrega a base selecionada (1650v / 1100v / 650v / Infantil / Maga Astral)
  useEffect(() => {
    let cancelled = false;
    void loadBasePresetShell(basePreset, () => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePreset]);

  const importExternalFile = async (file: File): Promise<string> => {
    setLoadingLabel(`Importando ${file.name}...`);
    try {
      const lower = file.name.toLowerCase();
      const fileExt = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : '';
      let nextShell: MeshShell;
      let isExternalObject = true;

      if (lower.endsWith('.glb')) {
        const buf = await file.arrayBuffer();
        nextShell = parseGLBArrayBufferRich(buf, file.name, {
          alwaysPreserveRest: true,
          fitArbitraryBounds: true,
        });
      } else if (lower.endsWith('.gltf')) {
        const text = await file.text();
        nextShell = parseGLTFTextRich(text, file.name, {
          alwaysPreserveRest: true,
          fitArbitraryBounds: true,
        });
      } else if (lower.endsWith('.obj')) {
        const text = await file.text();
        nextShell = parseOBJTextRich(text, file.name, {
          alwaysPreserveRest: true,
          fitArbitraryBounds: true,
        });
      } else if (lower.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (
          parsed.texturedAsset ||
          parsed.materials ||
          parsed.format === 'Arcane-Base-V2-TexturedMesh'
        ) {
          nextShell = buildTexturedShellFromJSON(parsed as never);
          isExternalObject = true;
        } else {
          nextShell = bakeSmoothShell(buildMeshFromPackedJSON(parsed as unknown as PackedMeshJSON));
          isExternalObject = false;
        }
      } else {
        throw new Error('Formato não suportado. Use .GLB, .GLTF, .OBJ ou .JSON.');
      }

      attachGarmentsForShell(nextShell, isExternalObject);
      const hasTextures = Boolean(
        nextShell.texturedAsset && nextShell.texturedAsset.textures.length > 0
      );
      onImportedAssetChange?.({
        name: file.name,
        fileExt: fileExt.toUpperCase(),
        vertexCount: nextShell.verts.length,
        faceCount: nextShell.faces.length,
        hasTextures,
        isExternalObject,
      });
      setLoadingLabel(null);
      const msg = `Importado: ${file.name} (${nextShell.verts.length.toLocaleString('pt-BR')}v)`;
      onStatusMessage?.(msg);
      return msg;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao importar arquivo';
      setLoadingLabel(null);
      onStatusMessage?.(`Erro: ${msg}`);
      throw err;
    }
  };

  useImperativeHandle(
    stageRef,
    () => ({
      selectAngle: (angle) => {
        const p = ANGLE_DEG[angle];
        camRef.current.targetYaw = p.yaw;
        camRef.current.targetPitch = p.pitch;
        camRef.current.dirty = true;
      },
      selectFocus: (focus) => {
        if (focus === 'full' && importedHomeCamRef.current) {
          const h = importedHomeCamRef.current;
          camRef.current.targetTx = h.tx;
          camRef.current.targetTy = h.ty;
          camRef.current.targetTz = h.tz;
          camRef.current.targetZoom = h.zoom;
        } else {
          const f = FOCUS_CAM[focus];
          camRef.current.targetTx = f.tx;
          camRef.current.targetTy = f.ty;
          camRef.current.targetTz = f.tz;
          camRef.current.targetZoom = f.zoom;
        }
        camRef.current.panX = 0;
        camRef.current.panY = 0;
        camRef.current.dirty = true;
      },
      zoomBy: (factor) => {
        camRef.current.targetZoom = Math.max(0.35, Math.min(8.5, camRef.current.targetZoom / factor));
        camRef.current.dirty = true;
      },
      resetCamera: () => {
        const home = importedHomeCamRef.current ?? FOCUS_CAM.full;
        camRef.current.targetTx = home.tx;
        camRef.current.targetTy = home.ty;
        camRef.current.targetTz = home.tz;
        camRef.current.targetZoom = home.zoom;
        camRef.current.targetYaw = 332;
        camRef.current.targetPitch = 4;
        camRef.current.panX = 0;
        camRef.current.panY = 0;
        camRef.current.dirty = true;
      },
      exportPng: () => {
        const glCanvas = renderer3dRef.current?.domElement;
        if (!glCanvas) return;
        const a = document.createElement('a');
        a.href = glCanvas.toDataURL('image/png');
        a.download = `importados_${basePreset}_${styleMode}.png`;
        a.click();
      },
      importMeshFile: importExternalFile,
      resetToBasePreset: async () => {
        await loadBasePresetShell(basePreset);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [basePreset, styleMode]
  );

  // Inicializa o renderizador WebGL + 2D overlay + Hair 2D
  useEffect(() => {
    const container = stageContainerRef.current;
    const webglHost = webglHostRef.current;
    if (!container || !webglHost) return;

    const r3d = new StudioRenderer3D(webglHost);
    const r2d = new StudioRenderer2D();
    const h2d = new StudioHair2D();
    renderer3dRef.current = r3d;
    renderer2dRef.current = r2d;
    hair2dRef.current = h2d;

    let dragging = false;
    let panning = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      panning = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      container.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const c = camRef.current;
      if (panning) {
        c.panX += dx;
        c.panY += dy;
      } else {
        c.targetYaw = (c.targetYaw - dx * 0.45 + 360) % 360;
        c.targetPitch = Math.max(-55, Math.min(65, c.targetPitch + dy * 0.35));
      }
      c.dirty = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      panning = false;
      if (container.hasPointerCapture(e.pointerId)) {
        container.releasePointerCapture(e.pointerId);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = camRef.current;
      const factor = e.deltaY > 0 ? 0.90 : 1.11;
      c.targetZoom = Math.max(0.4, Math.min(8.5, c.targetZoom * factor));
      c.dirty = true;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('contextmenu', onContextMenu);

    const syncCanvasSizes = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (hairBackCanvasRef.current) {
        hairBackCanvasRef.current.width = Math.round(w * dpr);
        hairBackCanvasRef.current.height = Math.round(h * dpr);
      }
      if (overlayCanvasRef.current) {
        overlayCanvasRef.current.width = Math.round(w * dpr);
        overlayCanvasRef.current.height = Math.round(h * dpr);
      }
      camRef.current.dirty = true;
    };
    syncCanvasSizes();
    const ro = new ResizeObserver(syncCanvasSizes);
    ro.observe(container);

    let rafId = 0;
    let lastTs = performance.now();
    let animClock = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const shell = shellRef.current;
      if (!shell) return;

      const st = liveRef.current;
      const c = camRef.current;

      if (c.autoRotate && !dragging) {
        c.targetYaw = (c.targetYaw + dt * 32) % 360;
        c.dirty = true;
      }

      const engineAction = mapUnifiedActionToEngine0(st.rig.action);
      const period = getActionCyclePeriod(engineAction);
      const isPlayingAnim =
        !st.rig.paused &&
        (engineAction !== 'idle' || st.rig.expression === 'falando');

      if (isPlayingAnim) {
        animClock += dt;
        c.dirty = true;
      }

      const animTime = st.rig.paused ? st.rig.poseScrub * period : animClock;

      // Suavização da câmera
      let yawDelta = ((c.targetYaw - c.yaw + 540) % 360) - 180;
      const ease = 1 - Math.exp(-dt * 12);
      const moving =
        Math.abs(yawDelta) > 0.05 ||
        Math.abs(c.targetPitch - c.pitch) > 0.05 ||
        Math.abs(c.targetZoom - c.zoom) > 0.002 ||
        Math.abs(c.targetTx - c.tx) > 0.05 ||
        Math.abs(c.targetTy - c.ty) > 0.05 ||
        Math.abs(c.targetTz - c.tz) > 0.05;

      if (!moving && !c.dirty) return;

      c.yaw = (c.yaw + yawDelta * ease + 360) % 360;
      c.pitch += (c.targetPitch - c.pitch) * ease;
      c.zoom += (c.targetZoom - c.zoom) * ease;
      c.tx += (c.targetTx - c.tx) * ease;
      c.ty += (c.targetTy - c.ty) * ease;
      c.tz += (c.targetTz - c.tz) * ease;
      if (!moving && !isPlayingAnim && !c.autoRotate) c.dirty = false;

      const isExternal = isExternalImportRef.current;
      const isoPart: IsolationPart = isExternal
        ? 'full'
        : st.hairBustOnly
          ? 'head'
          : st.isolationPart;
      const isFull = isoPart === 'full';
      const hasHead = !isExternal && (isoPart === 'full' || isoPart === 'head');

      const talkMouth =
        !st.rig.paused && st.rig.expression === 'falando'
          ? 0.22 + 0.56 * Math.max(0, Math.sin(animTime * 10.5))
          : st.rig.mouthOpen;

      const facePose: FacePoseState = {
        ...DEFAULT_FACE_POSE,
        smile: st.rig.smile,
        mouthOpen: talkMouth,
        blink: st.rig.blink,
        headYaw: st.rig.headYaw * 35,
      };

      const handPose: HandPoseState = {
        ...DEFAULT_HAND_POSE,
        thumb: st.rig.fingerCurl,
        index: st.rig.fingerCurl,
        middle: st.rig.fingerCurl,
        ring: st.rig.fingerCurl,
        pinky: st.rig.fingerCurl,
      };

      const effectiveSkin: SkinLayerState = {
        ...DEFAULT_SKIN_LAYER,
        ...st.skinLayer,
        style: mapStyleModeToSkinStyle(st.styleMode, st.skinLayer.style),
      };

      if (!isExternal) {
        applyMorphsAndAction(
          shell,
          st.morphs,
          engineAction,
          animTime,
          handPose,
          facePose,
          {
            breathEnabled: !st.rig.paused,
            breathTime: animTime,
            autoBlinkAmount: 0,
            skinLayer: effectiveSkin,
          }
        );
      }

      const cloth = isExternal ? null : clothRef.current;
      const effClothState = {
        ...st.clothingLayer,
        enabled: !isExternal && st.showOutfit && st.clothingLayer.enabled,
      };
      if (isFull && cloth && effClothState.enabled) {
        updateTankTopPose(
          cloth,
          shell,
          engineAction,
          animTime,
          st.morphs,
          effectiveSkin,
          effClothState,
          st.showOutfit && st.shortsLayer.enabled
        );
      }

      const shorts = isExternal ? null : shortsRef.current;
      const effShortsState = {
        ...st.shortsLayer,
        enabled: !isExternal && st.showOutfit && st.shortsLayer.enabled,
      };
      if (isFull && shorts && effShortsState.enabled) {
        updateShortsPose(shorts, shell, engineAction, animTime, effShortsState);
      }

      const cape = isExternal ? null : capeRef.current;
      const effCapeState = {
        ...st.capeLayer,
        enabled: !isExternal && st.showOutfit && st.capeLayer.enabled,
      };
      if (isFull && cape && effCapeState.enabled) {
        updateAstralCapePose(cape, shell, effCapeState, animTime, engineAction);
      }

      const mageOutfit = isExternal ? null : mageOutfitRef.current;
      const effMageState = {
        ...st.mageOutfitLayer,
        enabled: !isExternal && st.showOutfit && st.mageOutfitLayer.enabled,
      };
      if (isFull && mageOutfit && effMageState.enabled) {
        updateMageOutfitPose(
          mageOutfit,
          shell,
          engineAction,
          animTime,
          st.morphs,
          effectiveSkin,
          { ...st.hairLayer, enabled: st.showHair && st.hairLayer.enabled },
          facePose,
          effMageState
        );
      }

      const effHairState: HairLayerState = {
        ...st.hairLayer,
        enabled: !isExternal && st.showHair && st.hairLayer.enabled,
      };
      const scalp = isExternal ? null : scalpRef.current;
      if (hasHead && scalp && effHairState.enabled) {
        updateScalpPose(scalp, shell, effHairState);
      }

      const rect = container.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const dist = 1520 / c.zoom;
      const paletteKey: PaletteKey = st.darkBg ? 'fortiche' : 'paper';

      const hairBackCtx = hairBackCanvasRef.current?.getContext('2d');
      if (hairBackCtx) {
        hairBackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        hairBackCtx.clearRect(0, 0, w, h);
      }
      const overlayCtx = overlayCanvasRef.current?.getContext('2d');
      if (overlayCtx) {
        overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        overlayCtx.clearRect(0, 0, w, h);
      }

      const hairParams = {
        shell,
        hairState: effHairState,
        action: engineAction,
        animTime,
        headYawDeg: facePose.headYaw,
        paletteKey,
        skinStyle: effectiveSkin.style,
        lightAngleDeg: st.lighting.lightAngleDeg,
        showInk: true,
        showRim: true,
        vx: 0,
        vy: 0,
        vw: w,
        vh: h,
        yawDeg: c.yaw,
        pitchDeg: c.pitch,
        dist,
        targetX: c.tx,
        targetY: c.ty,
        targetZ: c.tz,
        ox: c.panX,
        oy: c.panY,
      } as const;

      const useHair2D = !isExternal && hasHead && effHairState.enabled && effHairState.style !== 'chanel2k';
      if (useHair2D && hairBackCtx) {
        h2d.renderBack(hairBackCtx, hairParams);
      }

      const opts = {
        paletteKey,
        lightAngleDeg: st.lighting.lightAngleDeg,
        showInk: true,
        showRim: true,
        smoothSkin: true,
        skinLayer: effectiveSkin,
        cloth: isFull && effClothState.enabled ? cloth : null,
        clothState: effClothState,
        shorts: isFull && effShortsState.enabled ? shorts : null,
        shortsState: effShortsState,
        cape: isFull && effCapeState.enabled ? cape : null,
        capeState: effCapeState,
        mageOutfit: isFull && effMageState.enabled ? mageOutfit : null,
        mageOutfitState: effMageState,
        scalp: hasHead && effHairState.enabled ? scalp : null,
        hairOnlyView: false,
        hair: null,
        hair2d: isExternal ? null : h2d,
        hairState: effHairState,
        action: engineAction,
        animTime,
        showQuadsOverlay: st.showWireframe,
        showRebuildOverlay: false,
        showRedesenhoGLB: false,
        showRigSkeleton: false,
        headOnly: isoPart === 'head',
        isolationPart: isoPart,
        dpr,
        facePose,
        autoBlinkAmount: 0,
      };

      r3d.renderSingle(
        shell,
        w,
        h,
        c.yaw,
        c.pitch,
        dist,
        c.ty,
        c.panX,
        c.panY,
        opts,
        c.tx,
        c.tz
      );

      if (!isExternal && hasHead && overlayCtx) {
        if (!shell.preserveRestGeometry && st.styleMode === 'pintado') {
          r2d.renderFaceOverlayOnly(
            overlayCtx,
            shell,
            0,
            0,
            w,
            h,
            c.yaw,
            c.pitch,
            dist,
            c.ty,
            c.panX,
            c.panY,
            opts,
            c.tx,
            c.tz
          );
        }
        if (useHair2D) {
          h2d.renderFront(overlayCtx, hairParams);
        }
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('contextmenu', onContextMenu);
      r3d.dispose();
      renderer3dRef.current = null;
      renderer2dRef.current = null;
      hair2dRef.current = null;
      if (webglHost.contains(r3d.domElement)) {
        webglHost.removeChild(r3d.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={stageContainerRef}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
          void importExternalFile(file).catch(() => {});
        }
      }}
      className="relative w-full h-full cursor-grab active:cursor-grabbing touch-none overflow-hidden"
    >
      <canvas
        ref={hairBackCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-0"
      />
      <div
        ref={webglHostRef}
        className="absolute inset-0 w-full h-full z-10"
      />
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-20"
      />
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-30 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-500/15 backdrop-blur-[1px] flex items-center justify-center">
          <div className="px-5 py-3 rounded-xl bg-slate-900/90 text-white text-sm font-bold shadow-lg">
            Solte o arquivo (.GLB, .GLTF, .OBJ ou .JSON) em Importados
          </div>
        </div>
      )}
      {loadingLabel && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="px-4 py-2 rounded-xl bg-slate-900/90 text-white text-xs font-semibold shadow-lg">
            {loadingLabel}
          </div>
        </div>
      )}
    </div>
  );
};
