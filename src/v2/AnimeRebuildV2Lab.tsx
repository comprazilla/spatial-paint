import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Eye,
  Flame,
  Grid,
  Layers,
  RotateCcw,
  ShieldCheck,
  Shirt,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import singleFaceFront2KUrl from '../assets/images/single_anime_face_front_2k_1796244948606.jpg';
import fullDesignSheetUrl from '../assets/images/anime_direct3d_full_ref_1796242867166.jpg';
import { applyMorphsAndAction, DEFAULT_MORPHS } from '../engine/deform';
import { StudioHair2D, type ScannedHairOverlayV2 } from '../engine/hair2d';
import { DEFAULT_HAIR_LAYER } from '../engine/hairLayer';
import { DEFAULT_FACE_POSE, DEFAULT_HAND_POSE } from '../engine/handRig';
import { StudioRenderer2D, type FaceArtProfile } from '../engine/renderer2d';
import { StudioRenderer3D } from '../engine/renderer3d';
import { createScalpShell, updateScalpPose } from '../engine/scalpLayer';
import type {
  ClothingLayerState,
  EyeColorId,
  HairColorId,
  HairLayerState,
  HairStyleId,
  IsolationPart,
  MeshShell,
  MorphState,
  PaletteKey,
  RawMesh,
  ShortsLayerState,
  SkinLayerState,
  SkinStyleId,
} from '../engine/types';
import {
  ANIME_V2_STUDIO_PRESET,
  buildDirect3DCharacterAndGarmentsV2,
  DEFAULT_DIRECT_3D_CONFIG_V2,
  type Direct3DCharacterConfigV2,
} from './animeSketchRebuildV2';
import {
  DEFAULT_PORTRAIT_FACE_ART_PROFILE,
  extractFaceArtProfileFromImage,
  type FaceLandmark2D,
} from './faceLandmarkWarpV2';
import {
  buildProceduralHeadMeshV2,
  DEFAULT_HEAD_LANDMARKS_68_V2,
  DEFAULT_PROCEDURAL_HEAD_OPTIONS_V2,
  HEAD_LANDMARK_GUIDE_PATHS_V2,
} from './proceduralHeadMeshV2';
import {
  buildRemeshed1650HeadV2,
  DEFAULT_REMESH_1650_OPTIONS_V2,
  loadRaw1650BaseMeshV2,
  type Remesh1650OptionsV2,
} from './remesh1650HeadV2';
import {
  bakePortraitFaceCanvasV2,
  bakeScannedHairLayersV2,
} from './facePortraitBakeV2';
import {
  DEFAULT_HAIR_LANDMARKS_V2,
  HAIR_GUIDE_PATHS_V2,
  type HairLandmark2D,
} from './hairLandmarksV2';
import { setCachedAnime2KFaceBundle } from './animeFaceBundle';

interface AnimeRebuildV2LabProps {
  open: boolean;
  sourceShell: MeshShell | null;
  v2AppliedToStudio: boolean;
  onClose: () => void;
  onApplyToMainThreeJS: (payload: {
    rebuiltShell: MeshShell;
    facePaintCanvas?: HTMLCanvasElement | null;
    showFacePaint3D?: boolean;
    showFace2DOverlay?: boolean;
    faceArtProfile?: FaceArtProfile | null;
    morphs: MorphState;
    skin: Partial<SkinLayerState>;
    hair: Partial<HairLayerState>;
    cloth: Partial<ClothingLayerState>;
    shorts: Partial<ShortsLayerState>;
  }) => void;
  onRestoreOriginalStudio: () => void;
}

type LabMainMode = 'baseMeshSculptRemodel' | 'fullBodyWithGarments';

export const AnimeRebuildV2Lab: React.FC<AnimeRebuildV2LabProps> = ({
  open,
  sourceShell,
  v2AppliedToStudio,
  onClose,
  onApplyToMainThreeJS,
  onRestoreOriginalStudio,
}) => {
  const [labMode, setLabMode] = useState<LabMainMode>('baseMeshSculptRemodel');

  // Primary Head Engine: True Manifold Remesh of the Pure Neutral 1650 Base Mesh (68 Landmarks)
  const [raw1650Mesh, setRaw1650Mesh] = useState<RawMesh | null>(null);
  const [compareProceduralMode, setCompareProceduralMode] = useState<boolean>(false);
  const [remesh1650Opts, setRemesh1650Opts] = useState<Remesh1650OptionsV2>(
    DEFAULT_REMESH_1650_OPTIONS_V2
  );
  const [config] = useState<Direct3DCharacterConfigV2>(DEFAULT_DIRECT_3D_CONFIG_V2);

  // Viewport Visual & Layer Toggles (Bright lit skin + Quad/Tri wireframe + optional Hair/Eyes)
  const [studioLightTheme, setStudioLightTheme] = useState<PaletteKey>('paper');
  const [isolateHeadOnly, setIsolateHeadOnly] = useState<boolean>(true);
  const [showQuadWireframe, setShowQuadWireframe] = useState<boolean>(false);
  const [showSculptHeatmap, setShowSculptHeatmap] = useState<boolean>(false);
  const [skinStyle, setSkinStyle] = useState<SkinStyleId>('humana');
  const [showFacePaint3D, setShowFacePaint3D] = useState<boolean>(true);
  const [facePaintCanvas, setFacePaintCanvas] = useState<HTMLCanvasElement | null>(null);
  const [showFace2DOverlay, setShowFace2DOverlay] = useState<boolean>(false);
  const [hairEnabled, setHairEnabled] = useState<boolean>(false); // Starts without hair (Blender style) so the sculpted head mesh is 100% clear!
  const [hairStyle, setHairStyle] = useState<HairStyleId>('curto');
  const [hairColor, setHairColor] = useState<HairColorId>('platinado');
  const [eyeColor, setEyeColor] = useState<EyeColorId>('esmeralda');
  const [autoSpin, setAutoSpin] = useState<boolean>(false);

  // 1. Draggable 39-Handle (= 68 Full-Face) Symmetric Anatomical Landmark Cage on the Reference Portrait
  const [landmarks68, setLandmarks68] = useState<FaceLandmark2D[]>(() =>
    DEFAULT_HEAD_LANDMARKS_68_V2.map((lm) => ({ ...lm }))
  );
  const [showLandmarksOnRef, setShowLandmarksOnRef] = useState<boolean>(true);
  const [draggingLandmarkId, setDraggingLandmarkId] = useState<string | null>(null);

  // Hair Landmarks Cage on Reference Portrait (20 Points)
  const [hairLandmarks, setHairLandmarks] = useState<HairLandmark2D[]>(() =>
    DEFAULT_HAIR_LANDMARKS_V2.map((lm) => ({ ...lm }))
  );
  const [activeCageMode, setActiveCageMode] = useState<'face' | 'hair' | 'both'>('both');
  const [scanHairWithFace, setScanHairWithFace] = useState<boolean>(true);
  const [draggingHairLandmarkId, setDraggingHairLandmarkId] = useState<string | null>(null);
  const [scannedHairOverlay, setScannedHairOverlay] = useState<ScannedHairOverlayV2 | null>(null);

  // 2. Auto-Extracted Reference Portrait Palette & Face Art Profile
  const [usePortraitArtProfile, setUsePortraitArtProfile] = useState<boolean>(true);
  const [sampledArtProfile, setSampledArtProfile] = useState<FaceArtProfile>(
    DEFAULT_PORTRAIT_FACE_ART_PROFILE
  );

  // 3. 0-degree "Papel Vegetal" (Ghost Overlay) right behind the 3D WebGL viewport
  const [ghostOverlayEnabled, setGhostOverlayEnabled] = useState<boolean>(false);
  const [ghostMeshOpacity, setGhostMeshOpacity] = useState<number>(0.62);

  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const viewportWrapRef = useRef<HTMLDivElement | null>(null);
  const ghostOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const hairBackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceFrontCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const refPortraitImgRef = useRef<HTMLImageElement | null>(null);

  const studioR3dRef = useRef<StudioRenderer3D | null>(null);
  const renderer2dRef = useRef<StudioRenderer2D | null>(null);
  const hair2dRef = useRef<StudioHair2D | null>(null);
  const scalpShellRef = useRef(createScalpShell());

  const camRef = useRef({
    yaw: 0,
    pitch: 0,
    dist: 228,
    targetY: 132,
    goalYaw: 0,
    goalPitch: 0,
    goalDist: 228,
    goalTargetY: 132,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  // Load reference image once for Ghost Overlay canvas & auto-sample real character colors
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (active) refPortraitImgRef.current = img;
    };
    img.src = singleFaceFront2KUrl;

    loadRaw1650BaseMeshV2()
      .then((mesh) => {
        if (active) setRaw1650Mesh(mesh);
      })
      .catch((err) => {
        console.error('Failed to load raw 1650 base mesh:', err);
      });

    extractFaceArtProfileFromImage(singleFaceFront2KUrl, DEFAULT_HEAD_LANDMARKS_68_V2).then(
      (profile) => {
        if (active) setSampledArtProfile(profile);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  // Primary Engine: True Studio Manifold Remesh of the Neutral 1650 Mesh fitted to the 68-point cage
  const remesh1650Result = useMemo(() => {
    return buildRemeshed1650HeadV2(raw1650Mesh, {
      ...remesh1650Opts,
      landmarks: landmarks68,
    });
  }, [raw1650Mesh, remesh1650Opts, landmarks68]);

  // Optional comparison against the procedural from-scratch head
  const proceduralCompareResult = useMemo(() => {
    if (!compareProceduralMode) return null;
    return buildProceduralHeadMeshV2({
      ...DEFAULT_PROCEDURAL_HEAD_OPTIONS_V2,
      landmarks: landmarks68,
    });
  }, [compareProceduralMode, landmarks68]);

  const scratchFaceResult =
    compareProceduralMode && proceduralCompareResult ? proceduralCompareResult : remesh1650Result;

  useEffect(() => {
    scalpShellRef.current = createScalpShell();
  }, [scratchFaceResult]);

  // Automatically bake the portrait face & split Back/Front hair layers onto textures
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      bakePortraitFaceCanvasV2({
        imageUrl: singleFaceFront2KUrl,
        shell: scratchFaceResult.shell,
        landmarks: landmarks68,
        hairLandmarks,
        warpMetrics: scratchFaceResult.warpMetrics,
        skinLit: sampledArtProfile.skinLit ?? [248, 224, 210],
        skinMid: sampledArtProfile.skinMid ?? [232, 198, 182],
        skinShd: sampledArtProfile.skinShd ?? [188, 144, 130],
        size: 1024,
      }),
      bakeScannedHairLayersV2({
        imageUrl: singleFaceFront2KUrl,
        landmarks: landmarks68,
        hairLandmarks,
        skinLit: sampledArtProfile.skinLit ?? [248, 224, 210],
        skinMid: sampledArtProfile.skinMid ?? [232, 198, 182],
        skinShd: sampledArtProfile.skinShd ?? [188, 144, 130],
        size: 768,
      }),
    ])
      .then(([canvas, hairLayers]) => {
        if (!cancelled) {
          const nextOverlay: ScannedHairOverlayV2 = {
            backCanvas: hairLayers.backCanvas,
            frontCanvas: hairLayers.frontCanvas,
            worldScale: scratchFaceResult.warpMetrics.worldScale,
            worldCenterY: scratchFaceResult.warpMetrics.worldCenterY,
            sampledPalette: hairLayers.sampledPalette,
            hairLandmarks: hairLayers.hairLandmarks,
          };
          setFacePaintCanvas(canvas);
          setScannedHairOverlay(nextOverlay);
          setCachedAnime2KFaceBundle({
            shell: scratchFaceResult.shell,
            facePaintCanvas: canvas,
            faceArtProfile: sampledArtProfile,
            scannedHair: nextOverlay,
          });
        }
      })
      .catch((err) => {
        console.error('Failed to bake 3D UV portrait face & hair textures:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [open, scratchFaceResult, landmarks68, hairLandmarks, sampledArtProfile]);

  const buildResult = useMemo(() => {
    if (!sourceShell) return null;
    return buildDirect3DCharacterAndGarmentsV2(sourceShell, config);
  }, [sourceShell, config]);

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((!draggingLandmarkId && !draggingHairLandmarkId) || !overlaySvgRef.current) return;
    const rect = overlaySvgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawU = Math.max(0.04, Math.min(0.96, (e.clientX - rect.left) / rect.width));
    const rawV = Math.max(0.04, Math.min(0.96, (e.clientY - rect.top) / rect.height));

    if (draggingHairLandmarkId) {
      setHairLandmarks((prev) =>
        prev.map((lm) => {
          if (lm.id !== draggingHairLandmarkId) return lm;
          if (lm.sym) {
            return { ...lm, u: 0.5, v: Number(rawV.toFixed(4)) };
          }
          return {
            ...lm,
            u: Number(rawU.toFixed(4)),
            v: Number(rawV.toFixed(4)),
          };
        })
      );
      return;
    }

    if (draggingLandmarkId) {
      setLandmarks68((prev) =>
        prev.map((lm) => {
          if (lm.id !== draggingLandmarkId) return lm;
          if (lm.sym) {
            return { ...lm, u: 0.5, v: Number(rawV.toFixed(4)) };
          }
          const mirroredU = 0.5 + Math.max(0.012, Math.min(0.45, Math.abs(rawU - 0.5)));
          return {
            ...lm,
            u: Number(mirroredU.toFixed(4)),
            v: Number(rawV.toFixed(4)),
          };
        })
      );
    }
  };

  // Official 3-Layer Hybrid Render Loop
  useEffect(() => {
    if (!open || !viewportWrapRef.current || !webglMountRef.current) return;

    const container = viewportWrapRef.current;
    const webglMount = webglMountRef.current;
    if (!studioR3dRef.current) {
      studioR3dRef.current = new StudioRenderer3D(webglMount);
    }
    if (!renderer2dRef.current) {
      renderer2dRef.current = new StudioRenderer2D();
    }
    if (!hair2dRef.current) {
      hair2dRef.current = new StudioHair2D();
    }

    let rafId = 0;
    let swTimerId = 0;
    let disposed = false;
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const gpu = String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();
    const t0 = performance.now();

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        swTimerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 70);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const r3d = studioR3dRef.current;
      const r2d = renderer2dRef.current;
      const hair2d = hair2dRef.current;
      if (!r3d || !r2d || !hair2d) return;

      const activeShell =
        labMode === 'fullBodyWithGarments'
          ? buildResult?.mannequinShell ?? scratchFaceResult.shell
          : scratchFaceResult.shell;

      if (!activeShell || activeShell.verts.length === 0) {
        scheduleNext();
        return;
      }

      const rect = container.getBoundingClientRect();
      const vw = Math.max(120, Math.floor(rect.width));
      const vh = Math.max(120, Math.floor(rect.height));
      const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      const sync2D = (c: HTMLCanvasElement | null) => {
        if (!c) return null;
        const targetW = Math.floor(vw * dpr);
        const targetH = Math.floor(vh * dpr);
        if (c.width !== targetW || c.height !== targetH) {
          c.width = targetW;
          c.height = targetH;
        }
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        return ctx;
      };

      const ghostCtx = sync2D(ghostOverlayCanvasRef.current);
      const hairBackCtx = sync2D(hairBackCanvasRef.current);
      const faceFrontCtx = sync2D(faceFrontCanvasRef.current);

      const cam = camRef.current;
      if (autoSpin && !cam.dragging) {
        cam.goalYaw = (cam.goalYaw + 0.45) % 360;
      }

      const lerpK = isSoftwareGl ? 0.55 : 0.16;
      cam.yaw += (cam.goalYaw - cam.yaw) * lerpK;
      cam.pitch += (cam.goalPitch - cam.pitch) * lerpK;
      cam.dist += (cam.goalDist - cam.dist) * lerpK;
      cam.targetY += (cam.goalTargetY - cam.targetY) * lerpK;

      // Pixel-registered 0-degree Ghost Overlay ("Papel Vegetal") matching Three.js 31° FOV frustum at face plane z ≈ 20
      if (ghostCtx && ghostOverlayEnabled && refPortraitImgRef.current && labMode === 'baseMeshSculptRemodel') {
        const img = refPortraitImgRef.current;
        const wm = scratchFaceResult.warpMetrics;
        const fovRad = (31 * Math.PI) / 180;
        const dFace = Math.max(40, cam.dist - 20.5);
        const pxPerWorld = vh / (2 * dFace * Math.tan(fovRad * 0.5));
        const imgPxSize = wm.worldScale * pxPerWorld;
        const centerX = vw * 0.5;
        const centerY = vh * 0.5 - (wm.worldCenterY - cam.targetY) * pxPerWorld;
        const s = Math.min(img.width, img.height);
        const sx = (img.width - s) * 0.5;
        const sy = (img.height - s) * 0.5;

        ghostCtx.save();
        ghostCtx.globalAlpha = 0.92;
        ghostCtx.drawImage(
          img,
          sx,
          sy,
          s,
          s,
          centerX - imgPxSize * 0.5,
          centerY - imgPxSize * 0.5,
          imgPxSize,
          imgPxSize
        );
        // Crisp center symmetry crosshair for 1:1 visual audit
        ghostCtx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
        ghostCtx.lineWidth = 1;
        ghostCtx.setLineDash([4, 4]);
        ghostCtx.beginPath();
        ghostCtx.moveTo(centerX, 0);
        ghostCtx.lineTo(centerX, vh);
        ghostCtx.stroke();
        ghostCtx.restore();
      }

      const elapsed = (now - t0) * 0.001;

      const skinState: SkinLayerState = {
        style: skinStyle,
        skinTone: 'clara',
        eyeColor,
        thickness: 0.12,
        freckles: false,
      };

      const hairState: HairLayerState = {
        ...DEFAULT_HAIR_LAYER,
        enabled: hairEnabled,
        style: hairStyle,
        color: hairColor,
        volume: 0.58,
        motion: 0.2,
      };

      applyMorphsAndAction(
        activeShell,
        DEFAULT_MORPHS,
        'idle',
        elapsed,
        DEFAULT_HAND_POSE,
        DEFAULT_FACE_POSE,
        {
          breathEnabled: true,
          breathTime: elapsed,
          autoBlinkAmount: 0,
          skinLayer: skinState,
        }
      );

      if (hairState.enabled) {
        updateScalpPose(scalpShellRef.current, activeShell, hairState);
      }

      const activeIsolation: IsolationPart =
        labMode === 'baseMeshSculptRemodel' && isolateHeadOnly ? 'head' : 'full';

      const activeArtProfile: FaceArtProfile | null = usePortraitArtProfile
        ? {
            ...sampledArtProfile,
            exactSurfaceBrow: true,
            singleSourceLips: showFace2DOverlay || showFacePaint3D,
          }
        : null;

      const renderOpts = {
        paletteKey: studioLightTheme,
        lightAngleDeg: 35,
        showInk: true,
        showRim: true,
        smoothSkin: true,
        skinLayer: skinState,
        faceArtProfile: activeArtProfile,
        facePaintCanvas:
          labMode === 'baseMeshSculptRemodel' && showFacePaint3D ? facePaintCanvas : null,
        cloth: null,
        shorts: null,
        scalp: hairState.enabled ? scalpShellRef.current : null,
        hairOnlyView: false,
        hair: null,
        hair2d,
        hairState,
        action: 'idle' as const,
        animTime: elapsed,
        showQuadsOverlay: showQuadWireframe,
        showRebuildOverlay: showSculptHeatmap,
        showRedesenhoGLB: false,
        headOnly: activeIsolation === 'head',
        isolationPart: activeIsolation,
        dpr,
        facePose: DEFAULT_FACE_POSE,
        autoBlinkAmount: 0,
      };

      const sharedHairParams = {
        shell: activeShell,
        hairState,
        action: 'idle' as const,
        animTime: elapsed,
        headYawDeg: 0,
        paletteKey: studioLightTheme,
        skinStyle,
        lightAngleDeg: 35,
        showInk: true,
        showRim: true,
        vx: 0,
        vy: 0,
        vw,
        vh,
        yawDeg: cam.yaw,
        pitchDeg: cam.pitch,
        dist: cam.dist,
        targetX: 0,
        targetY: cam.targetY,
        targetZ: 0,
        ox: 0,
        oy: 0,
        scannedHair: scannedHairOverlay,
      };

      if (hairBackCtx) {
        if (hairState.enabled) {
          hair2d.renderBack(hairBackCtx, sharedHairParams);
        } else if (scanHairWithFace && scannedHairOverlay && labMode === 'baseMeshSculptRemodel') {
          hair2d.renderScannedHairOnly(hairBackCtx, sharedHairParams, scannedHairOverlay, 'back');
        }
      }

      r3d.renderSingle(
        activeShell,
        vw,
        vh,
        cam.yaw,
        cam.pitch,
        cam.dist,
        cam.targetY,
        0,
        0,
        renderOpts,
        0,
        0
      );

      if (faceFrontCtx) {
        if (showFace2DOverlay) {
          r2d.renderFaceOverlayOnly(
            faceFrontCtx,
            activeShell,
            0,
            0,
            vw,
            vh,
            cam.yaw,
            cam.pitch,
            cam.dist,
            cam.targetY,
            0,
            0,
            renderOpts,
            0,
            0
          );
        }

        if (hairState.enabled) {
          hair2d.renderFront(faceFrontCtx, sharedHairParams);
        } else if (scanHairWithFace && scannedHairOverlay && labMode === 'baseMeshSculptRemodel') {
          hair2d.renderScannedHairOnly(faceFrontCtx, sharedHairParams, scannedHairOverlay, 'front');
        }
      }

      scheduleNext();
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(swTimerId);
    };
  }, [
    open,
    labMode,
    scratchFaceResult,
    buildResult,
    studioLightTheme,
    isolateHeadOnly,
    skinStyle,
    hairEnabled,
    hairStyle,
    hairColor,
    eyeColor,
    showFacePaint3D,
    facePaintCanvas,
    scanHairWithFace,
    scannedHairOverlay,
    showFace2DOverlay,
    showQuadWireframe,
    showSculptHeatmap,
    autoSpin,
    ghostOverlayEnabled,
    usePortraitArtProfile,
    sampledArtProfile,
    compareProceduralMode,
  ]);

  const lm68Map = useMemo(() => {
    const m = new Map<string, FaceLandmark2D>();
    for (let i = 0; i < landmarks68.length; i++) m.set(landmarks68[i].id, landmarks68[i]);
    return m;
  }, [landmarks68]);

  const hairMap = useMemo(() => {
    const m = new Map<string, HairLandmark2D>();
    for (let i = 0; i < hairLandmarks.length; i++) m.set(hairLandmarks[i].id, hairLandmarks[i]);
    return m;
  }, [hairLandmarks]);

  const fullLandmarksCount = useMemo(
    () => landmarks68.reduce((acc, lm) => acc + (lm.sym ? 1 : 2), 0),
    [landmarks68]
  );

  if (!open) return null;

  const st3D = scratchFaceResult.stats;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-2 md:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Escultura & Rebuild do Novo Rosto na Malha Base Anatômica da Engine"
    >
      <div className="w-full max-w-[1460px] rounded-2xl bg-slate-900 text-slate-100 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[96vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/95">
          <div>
            <h2 className="text-sm md:text-base font-bold tracking-tight text-white">
              Remesh da Malha Base 1650 Neutra (68 Pontos Simétricos) — Anatomia Real 3D Sem Resíduo Antigo
            </h2>
            <p className="text-[11px] text-slate-400">
              Parte da malha 1650 original neutra (sem a escultura da personagem antiga), faz remesh manifold isotrópico em Quads+Tris e ajusta aos 39 pontos espelhados (68 totais).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setLabMode('baseMeshSculptRemodel');
                setIsolateHeadOnly(true);
                camRef.current.goalDist = 228;
                camRef.current.goalTargetY = 132;
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                labMode === 'baseMeshSculptRemodel'
                  ? 'bg-emerald-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              1. Remesh 1650 (68 pts)
            </button>

            <button
              type="button"
              onClick={() => {
                setLabMode('fullBodyWithGarments');
                setIsolateHeadOnly(false);
                camRef.current.goalDist = 1420;
                camRef.current.goalTargetY = -102;
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                labMode === 'fullBodyWithGarments'
                  ? 'bg-purple-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Shirt className="w-3.5 h-3.5" />
              2. Corpo Inteiro
            </button>
          </div>

          <div className="flex items-center gap-2">
            {v2AppliedToStudio && (
              <button
                type="button"
                onClick={onRestoreOriginalStudio}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar Base Original
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Workbench */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-y-auto flex-1">
          {/* LEFT 5 COLS: Target Single Face Portrait + Anatomical Sculpt Sliders */}
          <div className="lg:col-span-5 flex flex-col gap-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div>
                <span className="text-xs font-bold text-emerald-300">
                  Alvo Anatômico: Rosto & Cabelo Frontal 2K
                </span>
                <p className="text-[10.5px] text-slate-400">
                  Mandíbula em V, olhos amendoados e corte chanel platinado com mechas e franja.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowLandmarksOnRef((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border cursor-pointer ${
                    showLandmarksOnRef
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Compass className="w-3 h-3" />
                  Gaiola {showLandmarksOnRef ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* Cage Selector: Face, Hair, Both + Front Hair Scan Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[10.5px]">
              <div className="flex items-center gap-1">
                <span className="text-slate-400 font-semibold mr-1">Gaiola:</span>
                <button
                  type="button"
                  onClick={() => setActiveCageMode('face')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                    activeCageMode === 'face'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Rosto ({fullLandmarksCount}p)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCageMode('hair')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                    activeCageMode === 'hair'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Cabelo ({hairLandmarks.length}p)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCageMode('both')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                    activeCageMode === 'both'
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Ambos ({fullLandmarksCount + hairLandmarks.length}p)
                </button>
              </div>

              <button
                type="button"
                onClick={() => setScanHairWithFace((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold cursor-pointer border transition-colors ${
                  scanHairWithFace
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
                title="Pinta o cabelo e a textura escaneada na cabeça 3D"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                Pintar Cabelo Frontal: {scanHairWithFace ? 'ATIVO' : 'DESATIVADO'}
              </button>
            </div>

            {/* Single Face Portrait with Draggable Anatomical & Hair Cage (Strict 1:1 Square) */}
            <div className="relative w-[320px] h-[320px] max-w-full shrink-0 mx-auto rounded-xl overflow-hidden border border-slate-800 bg-[#0b1320]">
              <img
                src={
                  labMode === 'fullBodyWithGarments' ? fullDesignSheetUrl : singleFaceFront2KUrl
                }
                alt="Rosto Único Alvo com Gaiola Anatômica e Cabelo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover select-none"
              />

              {showLandmarksOnRef && labMode === 'baseMeshSculptRemodel' && (
                <svg
                  ref={overlaySvgRef}
                  viewBox="0 0 1000 1000"
                  onPointerMove={handleSvgPointerMove}
                  onPointerUp={() => {
                    setDraggingLandmarkId(null);
                    setDraggingHairLandmarkId(null);
                  }}
                  onPointerLeave={() => {
                    setDraggingLandmarkId(null);
                    setDraggingHairLandmarkId(null);
                  }}
                  className="absolute inset-0 w-full h-full select-none"
                >
                  <line
                    x1={500}
                    y1={40}
                    x2={500}
                    y2={950}
                    stroke="#38bdf8"
                    strokeWidth={1.4}
                    strokeDasharray="6 5"
                    opacity={0.6}
                  />

                  {/* HAIR CAGE: Guide Curves and Draggable Hair Landmarks */}
                  {(activeCageMode === 'hair' || activeCageMode === 'both') && (
                    <g id="hair-cage-layer">
                      {HAIR_GUIDE_PATHS_V2.map((path) => {
                        const pts = path.ids
                          .map((id) => hairMap.get(id))
                          .filter((v): v is HairLandmark2D => Boolean(v))
                          .map((lm) => `${(lm.u * 1000).toFixed(1)},${(lm.v * 1000).toFixed(1)}`);
                        if (pts.length < 2) return null;
                        const d = `M ${pts.join(' L ')}${path.closed ? ' Z' : ''}`;
                        return (
                          <path
                            key={path.id}
                            d={d}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth={path.zone === 'silhouette' ? 2.2 : 1.6}
                            strokeDasharray={path.zone === 'silhouette' ? undefined : '5 4'}
                            opacity={0.9}
                          />
                        );
                      })}

                      {hairLandmarks.map((lm) => {
                        const cx = lm.u * 1000;
                        const cy = lm.v * 1000;
                        const isActive = draggingHairLandmarkId === lm.id;
                        const color =
                          lm.zone === 'crown'
                            ? '#fbbf24'
                            : lm.zone === 'bobTip'
                            ? '#f97316'
                            : lm.zone === 'bangs'
                            ? '#ec4899'
                            : '#f59e0b';
                        return (
                          <g key={lm.id}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={isActive ? 8.5 : 5.0}
                              fill={color}
                              stroke="#0f172a"
                              strokeWidth={1.8}
                              className="cursor-grab active:cursor-grabbing"
                              onPointerDown={() => setDraggingHairLandmarkId(lm.id)}
                            >
                              <title>{lm.label} (Ponto do Cabelo)</title>
                            </circle>
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* FACE CAGE: Connected anatomical guide curves */}
                  {(activeCageMode === 'face' || activeCageMode === 'both') && (
                    <g id="face-cage-layer">
                      {HEAD_LANDMARK_GUIDE_PATHS_V2.map((path, pi) => {
                        const color =
                          path.zone === 'eye'
                            ? '#10b981'
                            : path.zone === 'brow'
                            ? '#f59e0b'
                            : path.zone === 'mouth'
                            ? '#fb7185'
                            : path.zone === 'jaw'
                            ? '#38bdf8'
                            : path.zone === 'ear'
                            ? '#c084fc'
                            : '#cbd5e1';

                        const buildD = (mirror: boolean) => {
                          const pts = path.ids
                            .map((id) => lm68Map.get(id))
                            .filter((v): v is FaceLandmark2D => Boolean(v))
                            .map((lm) => `${((mirror ? 1 - lm.u : lm.u) * 1000).toFixed(1)},${(lm.v * 1000).toFixed(1)}`);
                          if (pts.length < 2) return '';
                          return `M ${pts.join(' L ')}${path.closed ? ' Z' : ''}`;
                        };

                        const dRight = buildD(false);
                        const dLeft = buildD(true);
                        return (
                          <g key={`guide-${pi}`} fill="none" stroke={color} strokeWidth={1.5} opacity={0.72}>
                            {dRight && <path d={dRight} />}
                            {dLeft && <path d={dLeft} opacity={0.48} />}
                          </g>
                        );
                      })}

                      {/* 39 editable symmetric handles (= 68 total landmarks) */}
                      {landmarks68.map((lm) => {
                        const rx = lm.u * 1000;
                        const ry = lm.v * 1000;
                        const lx = (1 - lm.u) * 1000;
                        const color =
                          lm.zone === 'eye'
                            ? '#10b981'
                            : lm.zone === 'brow'
                            ? '#f59e0b'
                            : lm.zone === 'mouth'
                            ? '#fb7185'
                            : lm.zone === 'jaw'
                            ? '#38bdf8'
                            : lm.zone === 'ear'
                            ? '#c084fc'
                            : '#e2e8f0';
                        const isActive = draggingLandmarkId === lm.id;
                        return (
                          <g key={lm.id}>
                            {!lm.sym && (
                              <circle
                                cx={lx}
                                cy={ry}
                                r={isActive ? 6.5 : 4.2}
                                fill={color}
                                fillOpacity={0.55}
                                stroke="#020617"
                                strokeWidth={1.3}
                                className="cursor-grab"
                                onPointerDown={() => setDraggingLandmarkId(lm.id)}
                              />
                            )}
                            <circle
                              cx={rx}
                              cy={ry}
                              r={isActive ? 8.0 : 4.8}
                              fill={color}
                              stroke="#020617"
                              strokeWidth={1.6}
                              className="cursor-grab active:cursor-grabbing"
                              onPointerDown={() => setDraggingLandmarkId(lm.id)}
                            >
                              <title>{lm.label} (Arraste para remodelar a malha 3D)</title>
                            </circle>
                          </g>
                        );
                      })}
                    </g>
                  )}
                </svg>
              )}
            </div>

            {/* Auto-Extracted Reference Palette Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-900/95 border border-slate-800 text-[10.5px]">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-semibold">Paleta Extraída:</span>
                <span
                  className="w-4 h-4 rounded-full border border-slate-600"
                  title="Pele amostrada"
                  style={{
                    backgroundColor: sampledArtProfile.skinLit
                      ? `rgb(${sampledArtProfile.skinLit.join(',')})`
                      : '#f8e0d2',
                  }}
                />
                <span
                  className="w-4 h-4 rounded-full border border-slate-600"
                  title="Íris amostrada"
                  style={{ backgroundColor: sampledArtProfile.iris?.[1] ?? '#15a694' }}
                />
                <span
                  className="w-4 h-4 rounded-full border border-slate-600"
                  title="Sobrancelha amostrada"
                  style={{ backgroundColor: sampledArtProfile.browColor ?? '#5c585c' }}
                />
                <span
                  className="w-4 h-4 rounded-full border border-slate-600"
                  title="Lábio amostrado"
                  style={{
                    backgroundColor: sampledArtProfile.lipLo
                      ? `rgb(${sampledArtProfile.lipLo.join(',')})`
                      : '#e0a290',
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() => setUsePortraitArtProfile((v) => !v)}
                className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                  usePortraitArtProfile
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                Traço & Paleta da Ref {usePortraitArtProfile ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Engine Switch: Remesh 1650 Neutral Base vs Procedural Compare */}
            <div className="p-2.5 rounded-xl bg-slate-900/95 border border-emerald-500/30 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setCompareProceduralMode((v) => !v)}
                  className={`flex-1 py-1.5 px-3 rounded-lg font-bold text-xs border transition-colors cursor-pointer ${
                    compareProceduralMode
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-emerald-400 text-slate-950 border-emerald-300'
                  }`}
                >
                  {compareProceduralMode
                    ? 'Vendo: PROCEDURAL DO ZERO — Voltar p/ Remesh 1650'
                    : 'Vendo: REMESH 1650 NEUTRA (68 pts) — Comparar c/ Procedural'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setRemesh1650Opts((p) => ({
                      ...p,
                      remeshDensity: p.remeshDensity === 'ultra' ? 'balanced' : 'ultra',
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                    remesh1650Opts.remeshDensity === 'ultra'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Remesh 1650:{' '}
                  {remesh1650Opts.remeshDensity === 'ultra' ? 'ULTRA (3 PASSES)' : 'BALANCEADO (2 PASSES)'}
                </button>

                <span className="font-mono text-[10.5px] text-emerald-400">
                  {st3D.headVertices.toLocaleString('pt-BR')}v cabeça · nonManifold: {st3D.nonManifoldEdges}
                </span>
              </div>
            </div>

            {/* Real-Time Remesh 1650 Sculpt & 68-Point Fit Sliders */}
            <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200">
                  Ajuste do Remesh 1650 (Tempo Real):
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCompareProceduralMode(false);
                    setRemesh1650Opts(DEFAULT_REMESH_1650_OPTIONS_V2);
                    setLandmarks68(DEFAULT_HEAD_LANDMARKS_68_V2.map((lm) => ({ ...lm })));
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Resetar 1650 & Pontos
                </button>
              </div>

              {/* Master Blend: 0% Pure Neutral Remesh 1650 → 100% 68-Point Fitted Face */}
              <div className="pb-1.5 border-b border-slate-800 space-y-1.5">
                <div>
                  <div className="flex justify-between">
                    <span className="font-bold text-emerald-300">
                      Encaixe nos 68 Pontos (0% 1650 Neutra → 100% Alvo)
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      {Math.round(remesh1650Opts.fitIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.15}
                    step={0.05}
                    value={remesh1650Opts.fitIntensity}
                    onChange={(e) => {
                      setCompareProceduralMode(false);
                      setRemesh1650Opts((p) => ({
                        ...p,
                        fitIntensity: Number(e.target.value),
                      }));
                    }}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-sky-300 font-semibold">
                      Profundidade Facial 3D (Planos Z em 3/4 e Perfil)
                    </span>
                    <span className="font-mono text-sky-300">
                      {Math.round(remesh1650Opts.faceDepth3D * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={remesh1650Opts.faceDepth3D}
                    onChange={(e) => {
                      setCompareProceduralMode(false);
                      setRemesh1650Opts((p) => ({
                        ...p,
                        faceDepth3D: Number(e.target.value),
                      }));
                    }}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">1. Mandíbula & Queixo V</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.jawVContour * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.jawVContour}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        jawVContour: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">2. Projeção Nasal & Ponte</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.noseProjection * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.noseProjection}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        noseProjection: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">3. Volume Lábios & Cupido</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.lipVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.lipVolume}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        lipVolume: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">4. Zigomático & Bochecha</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.cheekboneSculpt * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.cheekboneSculpt}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        cheekboneSculpt: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">5. Orelhas Anatômicas</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.earSculpt * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.earSculpt}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        earSculpt: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">6. Crânio & Pescoço</span>
                    <span className="font-mono text-slate-200">
                      {Math.round(remesh1650Opts.craniumAndNeck * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.4}
                    step={0.04}
                    value={remesh1650Opts.craniumAndNeck}
                    onChange={(e) =>
                      setRemesh1650Opts((p) => ({
                        ...p,
                        craniumAndNeck: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 7 COLS: Bright 3D Sculpted Base Mesh Viewport */}
          <div className="lg:col-span-7 flex flex-col gap-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
            {/* Top Controls: Bright Studio Theme + Layers (Malha -> Skin -> Olhos -> Cabelo) */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 p-2 rounded-xl bg-slate-900/95 border border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Light vs Dark Studio Lighting */}
                <button
                  type="button"
                  onClick={() =>
                    setStudioLightTheme((t) => (t === 'paper' ? 'fortiche' : 'paper'))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    studioLightTheme === 'paper'
                      ? 'bg-amber-300 text-slate-950 border-amber-200'
                      : 'bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Luz: {studioLightTheme === 'paper' ? 'Estúdio Claro (Paper)' : 'Estúdio Escuro'}
                </button>

                {/* Wireframe Quads + Tris */}
                <button
                  type="button"
                  onClick={() => setShowQuadWireframe((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    showQuadWireframe
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  1. Malha (Quads+Tris) {showQuadWireframe ? 'ON' : 'OFF'}
                </button>

                {/* Sculpt Displacement Heatmap */}
                <button
                  type="button"
                  onClick={() => setShowSculptHeatmap((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    showSculptHeatmap
                      ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                  Mapa Escultura {showSculptHeatmap ? 'ON' : 'OFF'}
                </button>

                {/* Direct Three.js Baked Portrait Texture */}
                <button
                  type="button"
                  onClick={() => {
                    setShowFacePaint3D((v) => {
                      const next = !v;
                      if (next) setShowFace2DOverlay(false);
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    showFacePaint3D
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  2. Rosto Pintado (Three.js) {showFacePaint3D ? 'ON' : 'OFF'}
                </button>

                {/* Optional 2D Vector Eyes & Face Overlay */}
                <button
                  type="button"
                  onClick={() => {
                    setShowFace2DOverlay((v) => {
                      const next = !v;
                      if (next) setShowFacePaint3D(false);
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    showFace2DOverlay
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  Traço Vetor 2D {showFace2DOverlay ? 'ON' : 'OFF'}
                </button>

                {/* 0-degree Ghost Overlay ("Papel Vegetal" 1:1 Registration) */}
                <button
                  type="button"
                  onClick={() => {
                    setGhostOverlayEnabled((prev) => {
                      const next = !prev;
                      if (next) {
                        setAutoSpin(false);
                        camRef.current.goalYaw = 0;
                        camRef.current.goalPitch = 0;
                        camRef.current.goalDist = 228;
                        camRef.current.goalTargetY = 132;
                      }
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    ghostOverlayEnabled
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  Ghost 0° (Papel Vegetal) {ghostOverlayEnabled ? 'ON' : 'OFF'}
                </button>

                {ghostOverlayEnabled && (
                  <label className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-950 border border-cyan-500/40 text-[10px] text-cyan-200">
                    <span>Malha {Math.round(ghostMeshOpacity * 100)}%</span>
                    <input
                      type="range"
                      min={0.25}
                      max={0.95}
                      step={0.05}
                      value={ghostMeshOpacity}
                      onChange={(e) => setGhostMeshOpacity(Number(e.target.value))}
                      className="w-16 accent-cyan-400 cursor-pointer"
                    />
                  </label>
                )}

                {/* 2D Hair (OFF by default like Blender so the sculpted head & jawline are 100% visible!) */}
                <button
                  type="button"
                  onClick={() => setHairEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    hairEnabled
                      ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  3. Cabelo {hairEnabled ? 'ON' : 'OFF (Careca / Blender)'}
                </button>

                {hairEnabled && (
                  <select
                    value={hairStyle}
                    onChange={(e) => setHairStyle(e.target.value as HairStyleId)}
                    className="px-2 py-0.5 rounded-lg bg-slate-950 border border-purple-500/40 text-[10.5px] text-purple-200 cursor-pointer"
                  >
                    <option value="chanel2k">Chanel 2K (Escaneado)</option>
                    <option value="curto">Chanel Clássico</option>
                    <option value="afro">Afro</option>
                    <option value="medio">Médio</option>
                    <option value="longo">Longo</option>
                    <option value="rabo">Rabo de Cavalo</option>
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextIso = !isolateHeadOnly;
                    setIsolateHeadOnly(nextIso);
                    if (nextIso) {
                      camRef.current.goalDist = 235;
                      camRef.current.goalTargetY = 132;
                    } else {
                      camRef.current.goalDist = 1420;
                      camRef.current.goalTargetY = -102;
                    }
                  }}
                  className="px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  {isolateHeadOnly ? 'Isolado: Só Cabeça' : 'Corpo Completo'}
                </button>

                <button
                  type="button"
                  onClick={() => setAutoSpin((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold border cursor-pointer ${
                    autoSpin
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  360°
                </button>
              </div>
            </div>

            {/* 3D Viewport (Bright Paper Studio Background by default so the mesh is never dark!) */}
            <div
              ref={viewportWrapRef}
              onPointerDown={(e) => {
                camRef.current.dragging = true;
                camRef.current.lastX = e.clientX;
                camRef.current.lastY = e.clientY;
              }}
              onPointerMove={(e) => {
                if (!camRef.current.dragging) return;
                const dx = e.clientX - camRef.current.lastX;
                const dy = e.clientY - camRef.current.lastY;
                camRef.current.lastX = e.clientX;
                camRef.current.lastY = e.clientY;
                camRef.current.goalYaw = (camRef.current.goalYaw + dx * 0.65) % 360;
                camRef.current.goalPitch = Math.max(
                  -45,
                  Math.min(45, camRef.current.goalPitch - dy * 0.45)
                );
              }}
              onPointerUp={() => {
                camRef.current.dragging = false;
              }}
              onPointerLeave={() => {
                camRef.current.dragging = false;
              }}
              onWheel={(e) => {
                camRef.current.goalDist = Math.max(
                  140,
                  Math.min(2200, camRef.current.goalDist + e.deltaY * 0.55)
                );
              }}
              className={`relative flex-1 min-h-[430px] rounded-xl overflow-hidden border border-slate-800 cursor-grab active:cursor-grabbing select-none ${
                studioLightTheme === 'paper' ? 'bg-[#ebe6dc]' : 'bg-[#0b1320]'
              }`}
            >
              <canvas
                ref={ghostOverlayCanvasRef}
                className={`absolute inset-0 w-full h-full pointer-events-none z-0 ${
                  ghostOverlayEnabled ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <canvas
                ref={hairBackCanvasRef}
                className={`absolute inset-0 w-full h-full pointer-events-none z-[5] ${
                  hairEnabled || (scanHairWithFace && scannedHairOverlay) ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                ref={webglMountRef}
                style={{ opacity: ghostOverlayEnabled ? ghostMeshOpacity : 1 }}
                className="absolute inset-0 w-full h-full pointer-events-none z-10 transition-opacity"
              />
              <canvas
                ref={faceFrontCanvasRef}
                style={{ opacity: ghostOverlayEnabled ? Math.min(1, ghostMeshOpacity + 0.12) : 1 }}
                className="absolute inset-0 w-full h-full pointer-events-none z-20 transition-opacity"
              />

              {/* Top-Left Audit Badge */}
              <div className="absolute top-2.5 left-2.5 z-30 bg-slate-950/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10.5px] font-mono tabular-nums text-slate-200 pointer-events-none space-y-0.5 shadow-md">
                <div className="text-emerald-300 font-bold">
                  {compareProceduralMode
                    ? `COMPARAÇÃO: PROCEDURAL DO ZERO (${fullLandmarksCount} LANDMARKS)`
                    : `REMESH 1650 NEUTRA · ${fullLandmarksCount} LANDMARKS (${Math.round(remesh1650Opts.fitIntensity * 100)}%)`}{' '}
                  · nonManifoldEdges = {st3D.nonManifoldEdges}
                </div>
                <div>
                  {st3D.headVertices.toLocaleString('pt-BR')}v cabeça ({st3D.totalVertices.toLocaleString('pt-BR')}v total) ·{' '}
                  {st3D.quadCount.toLocaleString('pt-BR')} Quads +{' '}
                  {st3D.triCount.toLocaleString('pt-BR')} Tris · Simetria X=0:{' '}
                  {st3D.symmetryVertices}v
                </div>
              </div>

              {/* Camera Angle Presets */}
              <div className="absolute bottom-2.5 left-2.5 z-30 flex flex-wrap items-center gap-1 bg-slate-950/90 border border-slate-800 rounded-lg p-1 shadow-md">
                {[
                  { label: '0° Frente Simétrica', yaw: 0, pitch: 2, dist: 232, ty: 132 },
                  { label: '26° Perfil 3/4 (Mandíbula em V)', yaw: 26, pitch: 3, dist: 235, ty: 132 },
                  { label: '90° Perfil Puro (Nariz Reto & Queixo)', yaw: 90, pitch: 1, dist: 242, ty: 132 },
                  { label: 'Macro Terço Médio (Olhos/Nariz/Boca)', yaw: 8, pitch: 2, dist: 170, ty: 126 },
                  { label: '180° Calota Craniana & Nuca', yaw: 180, pitch: 3, dist: 250, ty: 132 },
                ].map((camP) => (
                  <button
                    key={camP.label}
                    type="button"
                    onClick={() => {
                      setAutoSpin(false);
                      camRef.current.goalYaw = camP.yaw;
                      camRef.current.goalPitch = camP.pitch;
                      camRef.current.goalDist = camP.dist;
                      camRef.current.goalTargetY = camP.ty;
                    }}
                    className="px-2 py-0.5 rounded text-[10px] font-semibold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    {camP.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Footer Quick Presets & Apply to Main Studio */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400 font-semibold">Visualização:</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuadWireframe(true);
                    setShowFacePaint3D(false);
                    setShowFace2DOverlay(false);
                    setHairEnabled(false);
                    setSkinStyle('humana');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    !hairEnabled && !showFacePaint3D && !showFace2DOverlay
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  1. Só Malha Esculpida (Careca / Blender)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowQuadWireframe(false);
                    setShowFacePaint3D(true);
                    setShowFace2DOverlay(false);
                    setHairEnabled(false);
                    setSkinStyle('humana');
                    setEyeColor('esmeralda');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    !hairEnabled && showFacePaint3D
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  2. Rosto Pintado no 3D (Three.js)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowQuadWireframe(false);
                    setShowFacePaint3D(true);
                    setShowFace2DOverlay(false);
                    setHairEnabled(true);
                    setHairStyle('chanel2k');
                    setHairColor('platinado');
                    setEyeColor('esmeralda');
                    setSkinStyle('humana');
                    setScanHairWithFace(true);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    hairEnabled && showFacePaint3D
                      ? 'bg-purple-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  3. Completo (+ Cabelo Chanel 2K Platinado)
                </button>
              </div>

              <button
                type="button"
                disabled={scratchFaceResult.shell.verts.length === 0}
                onClick={() => {
                  const targetShell =
                    labMode === 'fullBodyWithGarments'
                      ? buildResult?.mannequinShell ?? scratchFaceResult.shell
                      : scratchFaceResult.shell;
                  onApplyToMainThreeJS({
                    rebuiltShell: targetShell,
                    facePaintCanvas: showFacePaint3D ? facePaintCanvas : null,
                    showFacePaint3D,
                    showFace2DOverlay,
                    faceArtProfile: usePortraitArtProfile ? sampledArtProfile : null,
                    morphs: ANIME_V2_STUDIO_PRESET.morphs,
                    skin: {
                      ...ANIME_V2_STUDIO_PRESET.skin,
                      style: skinStyle,
                      eyeColor,
                    },
                    hair: {
                      ...ANIME_V2_STUDIO_PRESET.hair,
                      enabled:
                        hairEnabled || (scanHairWithFace && Boolean(scannedHairOverlay)),
                      style: hairEnabled ? hairStyle : 'chanel2k',
                      color: hairEnabled ? hairColor : 'platinado',
                    },
                    cloth: {
                      ...ANIME_V2_STUDIO_PRESET.cloth,
                      enabled: labMode === 'fullBodyWithGarments',
                    },
                    shorts: {
                      ...ANIME_V2_STUDIO_PRESET.shorts,
                      enabled: labMode === 'fullBodyWithGarments',
                    },
                  });
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-md transition-colors whitespace-nowrap ${
                  scratchFaceResult.shell.verts.length === 0
                    ? 'bg-slate-700 text-slate-400 cursor-not-allowed opacity-60'
                    : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer'
                }`}
              >
                <Check className="w-4 h-4" />
                Aplicar Novo Rosto Esculpido no Estúdio Principal
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
