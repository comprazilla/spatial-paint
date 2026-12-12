import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Camera,
  Dices,
  Eye,
  MessageSquare,
  PersonStanding,
  RotateCcw,
  Shirt,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { createAnimationState, stepCharacterAnimation } from './animationEngine';
import { buildPlaygroundCharacter } from './characterBuilder';
import { captureReferenceImage } from './imageCapture';
import {
  CHARACTER_PRESETS,
  DEFAULT_RENDER_SETTINGS,
  DEFAULT_RIG_OVERRIDES,
  ELIANA_PREV_3D_AUDIT_URL,
  ELIANA_REFERENCE_URL,
  PRESET_ELIANA,
  PRESET_LUCAS_MALE,
  PRESET_CLARA_FEMALE,
  generateRandomCharacterDNA,
} from './presets';
import { PlaygroundRenderPipeline } from './renderPipeline';
import type {
  ActionId,
  BottomGarmentId,
  BuiltPlaygroundCharacter,
  CameraPresetId,
  CharacterDNA,
  CharacterStyle,
  CompareViewMode,
  ExpressionId,
  HairStyleId,
  ManualRigOverrides,
  ReferenceCaptureResult,
  RenderPipelineSettings,
  ShoeStyleId,
  TopGarmentId,
} from './types';

interface PlaygroundStudioProps {
  onBackToStudio: () => void;
}

type InspectorTab = 'reference' | 'wardrobe' | 'actions' | 'rig';

function getAuditParams(): {
  cam: CameraPresetId | null;
  preset: string | null;
  action: ActionId | null;
  compare: CompareViewMode | null;
  hideUi: boolean;
  jaw: number;
  hideLayers: Set<string>;
} {
  const sp = new URLSearchParams(window.location.search);
  const rawLayers = sp.get('auditHideLayers') || '';
  return {
    cam: (sp.get('auditCam') as CameraPresetId | null) || null,
    preset: sp.get('auditPreset'),
    action: (sp.get('auditAction') as ActionId | null) || null,
    compare: (sp.get('auditCompare') as CompareViewMode | null) || null,
    hideUi: sp.get('auditClean') === '1',
    jaw: Number(sp.get('auditJaw') || '0') || 0,
    hideLayers: new Set(rawLayers.split(',').map((s) => s.trim()).filter(Boolean)),
  };
}

export const PlaygroundStudio: React.FC<PlaygroundStudioProps> = ({ onBackToStudio }) => {
  const audit = useRef(getAuditParams());

  const initialPreset = (): CharacterDNA => {
    if (audit.current.preset === 'lucas') return PRESET_LUCAS_MALE;
    if (audit.current.preset === 'clara') return PRESET_CLARA_FEMALE;
    return PRESET_ELIANA;
  };

  const [dna, setDna] = useState<CharacterDNA>(initialPreset);
  const [action, setAction] = useState<ActionId>(audit.current.action || 'refPose');
  const [expression, setExpression] = useState<ExpressionId>('smile');
  const [compareMode, setCompareMode] = useState<CompareViewMode>(audit.current.compare || 'vsRef');
  const [refSide, setRefSide] = useState<'front' | 'side' | 'back' | 'pose4'>(
    audit.current.cam === 'back' ? 'back' : audit.current.cam === 'side' ? 'side' : 'front'
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>('reference');
  const [rigOverrides, setRigOverrides] = useState<ManualRigOverrides>(() => ({
    ...DEFAULT_RIG_OVERRIDES,
    mouthOpen: audit.current.jaw,
  }));
  const [renderSettings, setRenderSettings] = useState<RenderPipelineSettings>(DEFAULT_RENDER_SETTINGS);
  const [layerVis, setLayerVis] = useState(() => ({
    body: !audit.current.hideLayers.has('body'),
    hair: !audit.current.hideLayers.has('hair'),
    top: !audit.current.hideLayers.has('top'),
    bottom: !audit.current.hideLayers.has('bottom'),
  }));
  const [meshWireOverlay, setMeshWireOverlay] = useState(false);
  const [sculptMode, setSculptMode] = useState<'orbit' | 'smooth' | 'inflate' | 'deflate' | 'grab'>('orbit');
  const [sculptMirror, setSculptMirror] = useState(true);
  const [sculptRadius, setSculptRadius] = useState(0.055);
  const [captureResult, setCaptureResult] = useState<ReferenceCaptureResult | null>(null);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [meshLoading, setMeshLoading] = useState(true);
  const [speechText, setSpeechText] = useState('Olá! Agora eu consigo mexer meus olhos, minha boca, os cinco dedos e até dar estrela.');
  const [meshStats, setMeshStats] = useState({ bones: 80, verts: 0, tris: 0 });
  const [activeCam, setActiveCam] = useState<CameraPresetId>(audit.current.cam || 'full');

  const viewportRef = useRef<HTMLDivElement>(null);
  const sculptModeRef = useRef(sculptMode);
  sculptModeRef.current = sculptMode;
  const sculptMirrorRef = useRef(sculptMirror);
  sculptMirrorRef.current = sculptMirror;
  const sculptRadiusRef = useRef(sculptRadius);
  sculptRadiusRef.current = sculptRadius;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sideInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const pose4InputRef = useRef<HTMLInputElement>(null);

  // Live refs for 60fps loop
  const dnaRef = useRef(dna);
  dnaRef.current = dna;
  const overridesRef = useRef(rigOverrides);
  overridesRef.current = rigOverrides;
  const renderSettingsRef = useRef(renderSettings);
  renderSettingsRef.current = renderSettings;
  const animStateRef = useRef(createAnimationState());
  const charRef = useRef<BuiltPlaygroundCharacter | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const applyLayerVisibility = useCallback(
    (ch: BuiltPlaygroundCharacter | null, vis: { body: boolean; hair: boolean; top: boolean; bottom: boolean }) => {
      if (!ch) return;
      ch.bodyMesh.visible = vis.body;
      for (const wm of ch.wardrobeMeshes) {
        const n = wm.name.toLowerCase();
        if (n.includes('hair')) wm.visible = vis.hair;
        else if (n.includes('top') || n.includes('tank') || n.includes('shirt') || n.includes('jacket')) wm.visible = vis.top;
        else if (n.includes('bottom') || n.includes('short') || n.includes('jogger') || n.includes('skirt')) wm.visible = vis.bottom;
      }
    },
    []
  );

  const applyMeshWireOverlay = useCallback((ch: BuiltPlaygroundCharacter | null, enabled: boolean) => {
    if (!ch) return;
    ch.rootGroup.traverse((obj) => {
      if (obj.userData?.isWireframeOverlay) {
        obj.visible = enabled;
      }
    });
  }, []);

  useEffect(() => {
    applyLayerVisibility(charRef.current, layerVis);
  }, [layerVis, applyLayerVisibility]);

  useEffect(() => {
    applyMeshWireOverlay(charRef.current, meshWireOverlay);
  }, [meshWireOverlay, applyMeshWireOverlay]);

  useEffect(() => {
    animStateRef.current.action = action;
    animStateRef.current.expression = expression;
  }, [action, expression]);

  // Camera framing helper using REAL measured character landmarks!
  const focusCamera = useCallback((preset: CameraPresetId, charOverride?: BuiltPlaygroundCharacter | null) => {
    setActiveCam(preset);
    if (preset === 'back') setRefSide('back');
    else if (preset === 'side') setRefSide('side');
    else if (preset === 'full' || preset === 'face') setRefSide('front');
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const ch = charOverride ?? charRef.current;
    if (!cam || !ctrl) return;

    const h = ch?.landmarks.totalHeight ?? 1.62;
    const headY = ch?.landmarks.headCenterY ?? h * 0.87;
    const wristL = ch?.landmarks.wristL ?? [0.42, h * 0.56, 0.02];

    if (preset === 'full') {
      cam.position.set(0, h * 0.50, 3.62);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'face') {
      cam.position.set(0, headY - 0.004, 0.66);
      ctrl.target.set(0, headY - 0.012, 0.02);
    } else if (preset === 'threeQuarter') {
      cam.position.set(1.65, h * 0.54, 2.75);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'back') {
      cam.position.set(0, h * 0.50, -3.55);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'side') {
      // Camera on +X looking toward 0 puts +Z (front of character) on the LEFT of viewport, matching the left-facing side reference!
      cam.position.set(3.45, h * 0.50, 0.04);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'hand') {
      cam.position.set(wristL[0] + 0.16, wristL[1] + 0.28, 0.44);
      ctrl.target.set(wristL[0] * 0.92, wristL[1] + 0.24, 0.02);
    }
    ctrl.update();
  }, []);

  // Run real runtime multi-view image capture (1, 2, 3, or 4 poses: Matte + DoG + Depth + Contours)
  const runReferenceCapture = useCallback(
    async (url: string, applyToDna: boolean, sideUrl?: string, backUrl?: string, pose4Url?: string) => {
      setCaptureBusy(true);
      try {
        const res = await captureReferenceImage(url, sideUrl, backUrl, pose4Url);
        setCaptureResult(res);
        if (applyToDna) {
          setDna((prev) => ({
            ...prev,
            style: res.detectedStyle,
            referenceImageUrl: url,
            referenceSideImageUrl: sideUrl,
            referenceBackImageUrl: backUrl,
            referencePose4ImageUrl: pose4Url,
            useWrap3DArticulated: false,
            frontTestOnly: false,
            refArmElevation: res.armsRaisedVPose ? 0.46 : -0.78,
            skinColor: res.palette.skin,
            blushColor: res.palette.blush,
            lipColor: res.palette.lip,
            irisColor: res.palette.iris,
            browColor: res.palette.hair,
            wardrobe: {
              ...prev.wardrobe,
              topColor: res.palette.top,
              bottomColor: res.palette.bottom,
              shoeColor: res.palette.shoe,
              shoeAccent: res.palette.shoeAccent,
              hairColor: res.palette.hair,
              hairHighlight: res.palette.hairHighlight,
              hair: res.detectedStyle === 'anime' ? 'animeBob' : prev.wardrobe.hair,
            },
          }));
        }
      } catch (err) {
        console.error('Erro na captura da imagem de referência:', err);
      } finally {
        setCaptureBusy(false);
      }
    },
    []
  );

  useEffect(() => {
    const startPreset = initialPreset();
    if (startPreset.referenceImageUrl) {
      void runReferenceCapture(
        startPreset.referenceImageUrl,
        false,
        startPreset.referenceSideImageUrl,
        startPreset.referenceBackImageUrl,
        startPreset.referencePose4ImageUrl
      );
    } else {
      void runReferenceCapture(ELIANA_REFERENCE_URL, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runReferenceCapture]);

  const blobUrlsRef = useRef<Set<string>>(new Set());

  const pruneUnusedBlobUrls = useCallback((keepUrls: Array<string | undefined>) => {
    const keep = new Set(keepUrls.filter(Boolean) as string[]);
    for (const url of Array.from(blobUrlsRef.current)) {
      if (!keep.has(url)) {
        URL.revokeObjectURL(url);
        blobUrlsRef.current.delete(url);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const url of blobUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      blobUrlsRef.current.clear();
    };
  }, []);

  const handleReferenceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    blobUrlsRef.current.add(url);
    pruneUnusedBlobUrls([url, dna.referenceSideImageUrl, dna.referenceBackImageUrl, dna.referencePose4ImageUrl]);
    setRefSide('front');
    void runReferenceCapture(url, true, undefined, undefined, undefined);
  };

  const handlePoseSlotUpload = (
    slot: 'front' | 'side' | 'back' | 'pose4',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    blobUrlsRef.current.add(url);
    const nextFront = slot === 'front' ? url : dna.referenceImageUrl || url;
    const nextSide = slot === 'side' ? url : dna.referenceSideImageUrl;
    const nextBack = slot === 'back' ? url : dna.referenceBackImageUrl;
    const nextPose4 = slot === 'pose4' ? url : dna.referencePose4ImageUrl;
    pruneUnusedBlobUrls([nextFront, nextSide, nextBack, nextPose4]);
    setRefSide(slot);
    if (slot === 'side') focusCamera('side');
    else if (slot === 'back') focusCamera('back');
    else if (slot === 'pose4') focusCamera('threeQuarter');
    else focusCamera('full');
    void runReferenceCapture(nextFront, slot === 'front', nextSide, nextBack, nextPose4);
    if (slot !== 'front') {
      setDna((p) => ({
        ...p,
        referenceImageUrl: nextFront,
        referenceSideImageUrl: nextSide,
        referenceBackImageUrl: nextBack,
        referencePose4ImageUrl: nextPose4,
      }));
    }
  };

  const clearPoseSlot = (slot: 'side' | 'back' | 'pose4') => {
    if (!dna.referenceImageUrl) return;
    const nextSide = slot === 'side' ? undefined : dna.referenceSideImageUrl;
    const nextBack = slot === 'back' ? undefined : dna.referenceBackImageUrl;
    const nextPose4 = slot === 'pose4' ? undefined : dna.referencePose4ImageUrl;
    if (refSide === slot) setRefSide('front');
    setDna((p) => ({
      ...p,
      referenceSideImageUrl: nextSide,
      referenceBackImageUrl: nextBack,
      referencePose4ImageUrl: nextPose4,
    }));
    void runReferenceCapture(dna.referenceImageUrl, false, nextSide, nextBack, nextPose4);
  };

  // Initialize Three.js WebGL2 Scene + Studio Cyclorama + Mini-DLSS/RT Pipeline
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e6dfd7');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.08, 40);
    camera.position.set(0, 0.86, 2.75);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    const envTex = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();
    scene.environment = envTex;

    // Calibrated Warm Pixar Studio 3-Point Lighting (rich skin/hair contrast, zero overexposure!)
    const hemi = new THREE.HemisphereLight(0xfff5ec, 0xcab8a8, 0.36);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5eb, 0.86);
    keyLight.position.set(2.1, 3.6, 2.9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -1.8;
    keyLight.shadow.camera.right = 1.8;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.5;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.015;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe6d4, 0.24);
    fillLight.position.set(-2.4, 1.8, 2.1);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfff0e0, 0.28);
    rimLight.position.set(-0.6, 2.5, -2.6);
    scene.add(rimLight);

    // Subtle soft studio floor shadow catcher
    const floorGeo = new THREE.CircleGeometry(4.5, 48);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.19, color: new THREE.Color('#6a584c') });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.36;
    controls.maxDistance = 6.5;
    controls.target.set(0, 0.84, 0);
    controls.update();
    controlsRef.current = controls;

    const pipeline = new PlaygroundRenderPipeline(renderer);

    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const ch = charRef.current;
      if (ch) {
        if (!dnaRef.current.frontTestOnly) {
          stepCharacterAnimation(ch, dnaRef.current, animStateRef.current, overridesRef.current, dt);
        }
        ch.skeletonHelper.visible = !dnaRef.current.frontTestOnly && renderSettingsRef.current.showSkeleton;
        const wf = renderSettingsRef.current.showWireframe;
        ch.rootGroup.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && 'wireframe' in mat && (mat as THREE.MeshStandardMaterial).wireframe !== wf) {
              (mat as THREE.MeshStandardMaterial).wireframe = wf;
            }
          }
        });
      }

      controls.update();
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      pipeline.render(scene, camera, w, h, renderSettingsRef.current);
    };
    rafId = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      pipeline.dispose();
      if (charRef.current) {
        charRef.current.rootGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) m.dispose();
          }
        });
        charRef.current = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  // Interactive 3D Sculpt Brush (mini-ZBrush via Three.js Raycaster: Alisar / Inflar / Afundar / Puxar + Espelho X)
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const grabPlane = new THREE.Plane();
    const camDir = new THREE.Vector3();
    const lastGrabWorld = new THREE.Vector3();
    const curGrabWorld = new THREE.Vector3();
    const grabDelta = new THREE.Vector3();
    const localHit = new THREE.Vector3();
    const invMatrix = new THREE.Matrix4();
    const tmpVert = new THREE.Vector3();
    const tmpNorm = new THREE.Vector3();

    let isSculpting = false;
    let activeGrabIndices: number[] = [];
    let activeGrabWeights: number[] = [];
    let activeMirrorIndices: number[] = [];
    let activeMirrorWeights: number[] = [];

    const setNdcFromEvent = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const refreshWireOverlay = (mesh: THREE.Mesh) => {
      mesh.children.forEach((child) => {
        if (child.userData?.isWireframeOverlay && (child as THREE.LineSegments).isLineSegments) {
          const ls = child as THREE.LineSegments;
          const oldGeo = ls.geometry;
          ls.geometry = new THREE.WireframeGeometry(mesh.geometry);
          oldGeo.dispose();
        }
      });
    };

    const applyBrushAtLocalPoint = (
      mesh: THREE.Mesh,
      center: THREE.Vector3,
      mode: 'smooth' | 'inflate' | 'deflate',
      radius: number
    ) => {
      const geo = mesh.geometry;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
      if (!pos || !norm) return;
      const rSq = radius * radius;
      const vCount = pos.count;

      if (mode === 'smooth') {
        const inside: number[] = [];
        let ax = 0, ay = 0, az = 0, wSum = 0;
        for (let i = 0; i < vCount; i++) {
          const dx = pos.getX(i) - center.x;
          const dy = pos.getY(i) - center.y;
          const dz = pos.getZ(i) - center.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < rSq) {
            const w = 1 - Math.sqrt(dSq) / radius;
            inside.push(i);
            ax += pos.getX(i) * w;
            ay += pos.getY(i) * w;
            az += pos.getZ(i) * w;
            wSum += w;
          }
        }
        if (wSum > 1e-6 && inside.length > 2) {
          ax /= wSum;
          ay /= wSum;
          az /= wSum;
          for (let k = 0; k < inside.length; k++) {
            const i = inside[k];
            const dist = Math.hypot(pos.getX(i) - center.x, pos.getY(i) - center.y, pos.getZ(i) - center.z);
            const falloff = Math.pow(1 - dist / radius, 2) * 0.24;
            pos.setXYZ(
              i,
              pos.getX(i) + (ax - pos.getX(i)) * falloff,
              pos.getY(i) + (ay - pos.getY(i)) * falloff,
              pos.getZ(i) + (az - pos.getZ(i)) * falloff
            );
          }
        }
      } else {
        const sign = mode === 'inflate' ? 1 : -1;
        const strength = radius * 0.085 * sign;
        for (let i = 0; i < vCount; i++) {
          const dx = pos.getX(i) - center.x;
          const dy = pos.getY(i) - center.y;
          const dz = pos.getZ(i) - center.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < rSq) {
            const u = 1 - Math.sqrt(dSq) / radius;
            const push = u * u * strength;
            tmpNorm.set(norm.getX(i), norm.getY(i), norm.getZ(i)).normalize();
            pos.setXYZ(
              i,
              pos.getX(i) + tmpNorm.x * push,
              pos.getY(i) + tmpNorm.y * push,
              pos.getZ(i) + tmpNorm.z * push
            );
          }
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || sculptModeRef.current === 'orbit') return;
      const ch = charRef.current;
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!ch || !cam || !ctrl) return;

      setNdcFromEvent(e);
      raycaster.setFromCamera(ndc, cam);
      const hits = raycaster.intersectObject(ch.bodyMesh, false);
      if (hits.length === 0) return;

      isSculpting = true;
      ctrl.enabled = false;
      ch.bodyMesh.updateMatrixWorld(true);
      invMatrix.copy(ch.bodyMesh.matrixWorld).invert();
      localHit.copy(hits[0].point).applyMatrix4(invMatrix);
      const radius = sculptRadiusRef.current;

      if (sculptModeRef.current === 'grab') {
        cam.getWorldDirection(camDir);
        grabPlane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), hits[0].point);
        lastGrabWorld.copy(hits[0].point);

        activeGrabIndices = [];
        activeGrabWeights = [];
        activeMirrorIndices = [];
        activeMirrorWeights = [];
        const pos = ch.bodyMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const rSq = radius * radius;
        const mirrorCenter = new THREE.Vector3(-localHit.x, localHit.y, localHit.z);
        for (let i = 0; i < pos.count; i++) {
          tmpVert.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          const dSq = tmpVert.distanceToSquared(localHit);
          if (dSq < rSq) {
            const u = 1 - Math.sqrt(dSq) / radius;
            activeGrabIndices.push(i);
            activeGrabWeights.push(u * u);
          } else if (sculptMirrorRef.current && Math.abs(localHit.x) > radius * 0.25) {
            const mdSq = tmpVert.distanceToSquared(mirrorCenter);
            if (mdSq < rSq) {
              const u = 1 - Math.sqrt(mdSq) / radius;
              activeMirrorIndices.push(i);
              activeMirrorWeights.push(u * u);
            }
          }
        }
      } else {
        applyBrushAtLocalPoint(ch.bodyMesh, localHit, sculptModeRef.current, radius);
        if (sculptMirrorRef.current && Math.abs(localHit.x) > radius * 0.20) {
          applyBrushAtLocalPoint(
            ch.bodyMesh,
            new THREE.Vector3(-localHit.x, localHit.y, localHit.z),
            sculptModeRef.current,
            radius
          );
        }
        ch.bodyMesh.geometry.getAttribute('position').needsUpdate = true;
        ch.bodyMesh.geometry.computeVertexNormals();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isSculpting || sculptModeRef.current === 'orbit') return;
      const ch = charRef.current;
      const cam = cameraRef.current;
      if (!ch || !cam) return;

      setNdcFromEvent(e);
      raycaster.setFromCamera(ndc, cam);
      const radius = sculptRadiusRef.current;

      if (sculptModeRef.current === 'grab') {
        if (!raycaster.ray.intersectPlane(grabPlane, curGrabWorld)) return;
        grabDelta.copy(curGrabWorld).sub(lastGrabWorld);
        lastGrabWorld.copy(curGrabWorld);
        const pos = ch.bodyMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let k = 0; k < activeGrabIndices.length; k++) {
          const i = activeGrabIndices[k];
          const w = activeGrabWeights[k];
          pos.setXYZ(
            i,
            pos.getX(i) + grabDelta.x * w,
            pos.getY(i) + grabDelta.y * w,
            pos.getZ(i) + grabDelta.z * w
          );
        }
        for (let k = 0; k < activeMirrorIndices.length; k++) {
          const i = activeMirrorIndices[k];
          const w = activeMirrorWeights[k];
          pos.setXYZ(
            i,
            pos.getX(i) - grabDelta.x * w,
            pos.getY(i) + grabDelta.y * w,
            pos.getZ(i) + grabDelta.z * w
          );
        }
        pos.needsUpdate = true;
        ch.bodyMesh.geometry.computeVertexNormals();
      } else {
        const hits = raycaster.intersectObject(ch.bodyMesh, false);
        if (hits.length === 0) return;
        invMatrix.copy(ch.bodyMesh.matrixWorld).invert();
        localHit.copy(hits[0].point).applyMatrix4(invMatrix);
        applyBrushAtLocalPoint(ch.bodyMesh, localHit, sculptModeRef.current, radius);
        if (sculptMirrorRef.current && Math.abs(localHit.x) > radius * 0.20) {
          applyBrushAtLocalPoint(
            ch.bodyMesh,
            new THREE.Vector3(-localHit.x, localHit.y, localHit.z),
            sculptModeRef.current,
            radius
          );
        }
        ch.bodyMesh.geometry.getAttribute('position').needsUpdate = true;
        ch.bodyMesh.geometry.computeVertexNormals();
      }
    };

    const onPointerUp = () => {
      if (!isSculpting) return;
      isSculpting = false;
      activeGrabIndices = [];
      activeMirrorIndices = [];
      if (controlsRef.current) controlsRef.current.enabled = true;
      const ch = charRef.current;
      if (ch) {
        ch.bodyMesh.geometry.computeBoundingBox();
        ch.bodyMesh.geometry.computeBoundingSphere();
        refreshWireOverlay(ch.bodyMesh);
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  // Rebuild Character whenever DNA or its matching Multi-Pose Capture Profile updates
  useEffect(() => {
    let cancelled = false;
    setMeshLoading(true);
    const matchingCapture =
      captureResult &&
      dna.referenceImageUrl &&
      captureResult.imageUrl === dna.referenceImageUrl &&
      (captureResult.sideImageUrl || '') === (dna.referenceSideImageUrl || '') &&
      (captureResult.backImageUrl || '') === (dna.referenceBackImageUrl || '') &&
      (captureResult.pose4ImageUrl || '') === (dna.referencePose4ImageUrl || '')
        ? captureResult
        : null;
    if (dna.referenceImageUrl && !matchingCapture) {
      return () => {
        cancelled = true;
      };
    }
    void buildPlaygroundCharacter(dna, matchingCapture).then((built) => {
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
        scene.add(built.rootGroup);
      }
      charRef.current = built;
      applyLayerVisibility(built, layerVis);
      applyMeshWireOverlay(built, meshWireOverlay);
      setMeshStats({
        bones: built.stats.boneCount,
        verts: built.stats.bodyVertices,
        tris: built.stats.totalTriangles,
      });
      // Immediately step one frame so initial render is already posed cleanly (skipped in frontTestOnly!)
      if (!dna.frontTestOnly) {
        stepCharacterAnimation(built, dna, animStateRef.current, overridesRef.current, 0.016);
      }
      focusCamera(audit.current.cam || activeCam, built);
      setMeshLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dna, captureResult]);

  // Speak with Web Speech API + live viseme jaw movement
  const handleSpeak = () => {
    setAction('talk');
    animStateRef.current.speaking = true;
    animStateRef.current.speechEnergy = 1.0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(speechText);
      utt.lang = 'pt-BR';
      utt.rate = 1.02;
      utt.pitch = dna.gender === 'female' ? 1.15 : 0.90;
      utt.onend = () => {
        animStateRef.current.speaking = false;
        animStateRef.current.speechEnergy = 0;
      };
      utt.onerror = () => {
        animStateRef.current.speaking = false;
      };
      window.speechSynthesis.speak(utt);
    } else {
      globalThis.setTimeout(() => {
        animStateRef.current.speaking = false;
      }, 3500);
    }
  };

  const updateWardrobe = <K extends keyof CharacterDNA['wardrobe']>(
    key: K,
    value: CharacterDNA['wardrobe'][K]
  ) => {
    setDna((prev) => ({ ...prev, wardrobe: { ...prev.wardrobe, [key]: value } }));
  };

  const updateRig = <K extends keyof ManualRigOverrides>(key: K, value: ManualRigOverrides[K]) => {
    setRigOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const hideUi = audit.current.hideUi;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#ebe5dd] text-[#221d1a] select-none overflow-hidden">
      {/* Top Studio Header — clean, quiet typography, zero fake score badges */}
      {!hideUi && (
        <header className="h-12 px-4 flex items-center justify-between border-b border-black/10 bg-[#f5f0ea]/95 backdrop-blur-sm shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackToStudio}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#3d342f] hover:bg-black/5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar
            </button>
            <span className="h-4 w-px bg-black/12" />
            <div className="flex items-baseline gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-[#1e1916]">
                Gerador de Personagem · Legacy ≤ V2
              </h1>
              <span className="text-xs text-[#70645c]">
                {dna.frontTestOnly
                  ? `${dna.name} · ${(meshStats.tris / 1000).toFixed(1)}k triângulos · Sem Rig`
                  : `${dna.name} · ${meshStats.bones} ossos · ${(meshStats.tris / 1000).toFixed(1)}k triângulos`}
              </span>
            </div>
          </div>

          {/* View Comparison Controls */}
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/6">
            {([
              ['solo', '3D Solo'],
              ['vsRef', 'vs Referência'],
              ['vsPrev3D', 'vs Eliana Anterior'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => setCompareMode(mode)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  compareMode === mode
                    ? 'bg-white text-[#1e1916] shadow-xs'
                    : 'text-[#5b5049] hover:text-[#1e1916]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Camera & Mini-DLSS / Mini-RT Quick Controls */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/6">
              {([
                ['full', 'Corpo'],
                ['face', 'Rosto'],
                ['side', 'Lateral'],
                ['threeQuarter', '3/4'],
                ['back', 'Costas'],
                ['hand', 'Mão'],
              ] as const).map(([camId, label]) => (
                <button
                  key={camId}
                  onClick={() => focusCamera(camId)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    activeCam === camId
                      ? 'bg-white text-[#1e1916] shadow-xs'
                      : 'text-[#5b5049] hover:text-[#1e1916]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={() =>
                setRenderSettings((s) => ({ ...s, miniDlssEnabled: !s.miniDlssEnabled }))
              }
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                renderSettings.miniDlssEnabled
                  ? 'bg-[#221d1a] text-white border-[#221d1a]'
                  : 'bg-white/70 text-[#5b5049] border-black/12'
              }`}
            >
              Mini-DLSS
            </button>
            <button
              onClick={() =>
                setRenderSettings((s) => ({ ...s, miniRtEnabled: !s.miniRtEnabled }))
              }
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                renderSettings.miniRtEnabled
                  ? 'bg-[#221d1a] text-white border-[#221d1a]'
                  : 'bg-white/70 text-[#5b5049] border-black/12'
              }`}
            >
              Mini-RT
            </button>
          </div>
        </header>
      )}

      {/* Main Workspace: Expansive 3D Viewport (+ optional side-by-side comparison) + Clean Inspector */}
      <div className="flex-1 flex min-h-0">
        {/* Left Comparison Pane when enabled */}
        {compareMode !== 'solo' && (
          <div className="w-[38%] border-r border-black/10 bg-[#e6dfd7] flex flex-col items-center justify-center p-4 relative shrink-0">
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[#544a43]">
                {compareMode === 'vsRef'
                  ? dna.useWrap3DArticulated || dna.id === 'datasheet_wrap3d' || Boolean(captureResult?.dressedCapture)
                    ? refSide === 'side' && dna.referenceSideImageUrl
                      ? 'Cabeça & Cabelo (3 Vistas)'
                      : 'Datasheet 3 Vistas (Careca + Final)'
                    : refSide === 'back' && dna.referenceBackImageUrl
                      ? 'Referência (Costas)'
                      : refSide === 'side' && dna.referenceSideImageUrl
                        ? 'Referência (Lateral)'
                        : refSide === 'pose4' && dna.referencePose4ImageUrl
                          ? 'Referência (Pose 4)'
                          : 'Referência (Frente)'
                  : 'Versão 3D Procedural Anterior'}
              </span>
              {compareMode === 'vsRef' &&
                (dna.referenceSideImageUrl || dna.referenceBackImageUrl || dna.referencePose4ImageUrl) && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-black/8">
                  <button
                    onClick={() => {
                      setRefSide('front');
                      focusCamera('full');
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                      refSide === 'front' ? 'bg-white text-[#1e1916]' : 'text-[#5b5049]'
                    }`}
                  >
                    {dna.useWrap3DArticulated || dna.id === 'datasheet_wrap3d' || Boolean(captureResult?.dressedCapture)
                      ? 'Datasheet 3V'
                      : 'Frente'}
                  </button>
                  {dna.referenceSideImageUrl && (
                    <button
                      onClick={() => {
                        setRefSide('side');
                        focusCamera(
                          dna.useWrap3DArticulated || dna.id === 'datasheet_wrap3d' || Boolean(captureResult?.dressedCapture)
                            ? 'face'
                            : 'side'
                        );
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                        refSide === 'side' ? 'bg-white text-[#1e1916]' : 'text-[#5b5049]'
                      }`}
                    >
                      {dna.useWrap3DArticulated || dna.id === 'datasheet_wrap3d' || Boolean(captureResult?.dressedCapture)
                        ? 'Cabeça 3V'
                        : 'Lateral'}
                    </button>
                  )}
                  {dna.referenceBackImageUrl && (
                    <button
                      onClick={() => {
                        setRefSide('back');
                        focusCamera('back');
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                        refSide === 'back' ? 'bg-white text-[#1e1916]' : 'text-[#5b5049]'
                      }`}
                    >
                      Costas
                    </button>
                  )}
                  {dna.referencePose4ImageUrl && (
                    <button
                      onClick={() => {
                        setRefSide('pose4');
                        focusCamera('threeQuarter');
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                        refSide === 'pose4' ? 'bg-white text-[#1e1916]' : 'text-[#5b5049]'
                      }`}
                    >
                      Pose 4
                    </button>
                  )}
                </div>
              )}
            </div>
            <img
              src={
                compareMode === 'vsRef'
                  ? refSide === 'back' && dna.referenceBackImageUrl
                    ? dna.referenceBackImageUrl
                    : refSide === 'side' && dna.referenceSideImageUrl
                      ? dna.referenceSideImageUrl
                      : refSide === 'pose4' && dna.referencePose4ImageUrl
                        ? dna.referencePose4ImageUrl
                        : dna.referenceImageUrl || ELIANA_REFERENCE_URL
                  : ELIANA_PREV_3D_AUDIT_URL
              }
              alt={compareMode === 'vsRef' ? 'Referência' : 'Eliana 3D Anterior'}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full object-contain rounded-lg shadow-sm mt-5"
            />
          </div>
        )}

        {/* Primary 3D Viewport */}
        <div className="flex-1 relative min-w-0 bg-[#e6dfd7]">
          <div ref={viewportRef} className="w-full h-full" />

          {meshLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#e6dfd7]/70 pointer-events-none">
              <span className="text-xs font-medium text-[#4a4039]">
                {dna.frontTestOnly
                  ? 'Capturando pose frontal, separando camadas e pintando com Lápis 3D...'
                  : 'Construindo malha anatômica e rig de 80 ossos...'}
              </span>
            </div>
          )}

          {/* Separated 3D Layer Visibility Toggles */}
          {!hideUi && (
            <div className="absolute top-3 left-3 flex items-center gap-1 p-1 rounded-lg bg-[#f7f3ee]/95 border border-black/10 shadow-xs">
              {([
                ['body', 'Corpo'],
                ['hair', 'Cabelo'],
                ['top', 'Blusa'],
                ['bottom', 'Shorts'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLayerVis((p) => ({ ...p, [key]: !p[key] }))}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    layerVis[key]
                      ? 'bg-[#221d1a] text-white'
                      : 'text-[#6f635b] hover:bg-black/6 line-through opacity-70'
                  }`}
                >
                  {label}
                </button>
              ))}
              <span className="h-3.5 w-px bg-black/15 mx-0.5" />
              <button
                type="button"
                onClick={() => setMeshWireOverlay((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  meshWireOverlay
                    ? 'bg-[#221d1a] text-white'
                    : 'text-[#5b5049] hover:bg-black/6'
                }`}
              >
                Malha
              </button>
              <button
                type="button"
                onClick={() => setRenderSettings((s) => ({ ...s, showWireframe: !s.showWireframe }))}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  renderSettings.showWireframe
                    ? 'bg-[#221d1a] text-white'
                    : 'text-[#5b5049] hover:bg-black/6'
                }`}
              >
                Só Fio
              </button>
              {!dna.frontTestOnly && (
                <button
                  type="button"
                  onClick={() => setRenderSettings((s) => ({ ...s, showSkeleton: !s.showSkeleton }))}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    renderSettings.showSkeleton
                      ? 'bg-[#221d1a] text-white'
                      : 'text-[#5b5049] hover:bg-black/6'
                  }`}
                >
                  Ossos
                </button>
              )}
            </div>
          )}

          {/* Interactive 3D Sculpt Brushes + Quick Expression/Rig Controls */}
          {dna.referenceImageUrl && !dna.frontTestOnly && !hideUi && (
            <div className="absolute top-[48px] left-3 flex flex-col gap-1.5 p-2 rounded-xl bg-[#f7f3ee]/95 backdrop-blur-md border border-black/10 shadow-sm text-xs max-w-[332px]">
              <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-black/8">
                <span className="font-semibold text-[#1e1916] text-[11px]">
                  Pincel 3D (Escultura na Malha)
                </span>
                <button
                  type="button"
                  onClick={() => setSculptMirror((v) => !v)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                    sculptMirror ? 'bg-[#221d1a] text-white' : 'bg-black/6 text-[#5b5049]'
                  }`}
                >
                  Espelho X
                </button>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {([
                  ['orbit', 'Órbita'],
                  ['smooth', 'Alisar'],
                  ['inflate', 'Inflar'],
                  ['deflate', 'Afundar'],
                  ['grab', 'Puxar'],
                ] as const).map(([modeId, label]) => (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => setSculptMode(modeId)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                      sculptMode === modeId
                        ? 'bg-[#221d1a] text-white border-[#221d1a]'
                        : 'bg-white border-black/12 text-[#2e2621] hover:bg-black/4'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {sculptMode !== 'orbit' && (
                <label className="flex items-center gap-2 text-[10px] text-[#5b5049] pt-0.5">
                  <span className="shrink-0">Raio</span>
                  <input
                    type="range"
                    min={0.02}
                    max={0.14}
                    step={0.005}
                    value={sculptRadius}
                    onChange={(e) => setSculptRadius(Number(e.target.value))}
                    className="flex-1 accent-[#221d1a]"
                  />
                  <span className="w-8 text-right tabular-nums">{Math.round(sculptRadius * 100)}cm</span>
                </label>
              )}
              <div className="flex items-center gap-1.5 pt-1 border-t border-black/8">
                <button
                  type="button"
                  onClick={() => {
                    const isDown = rigOverrides.armRaiseL < -0.4;
                    const next = isDown ? 0 : -1.0;
                    updateRig('armRaiseL', next);
                    updateRig('armRaiseR', next);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    rigOverrides.armRaiseL < -0.4
                      ? 'bg-[#221d1a] text-white border-[#221d1a]'
                      : 'bg-white border-black/12 text-[#2e2621] hover:bg-black/4'
                  }`}
                >
                  {rigOverrides.armRaiseL < -0.4 ? 'Subir Braços' : 'Abaixar Braços'}
                </button>
                <button
                  type="button"
                  onClick={() => setAction(action === 'walk' ? 'idle' : 'walk')}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    action === 'walk'
                      ? 'bg-[#221d1a] text-white border-[#221d1a]'
                      : 'bg-white border-black/12 text-[#2e2621] hover:bg-black/4'
                  }`}
                >
                  Andar
                </button>
                <button
                  type="button"
                  onClick={handleSpeak}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    action === 'talk'
                      ? 'bg-[#221d1a] text-white border-[#221d1a]'
                      : 'bg-white border-black/12 text-[#2e2621] hover:bg-black/4'
                  }`}
                >
                  Falar
                </button>
              </div>
            </div>
          )}

          {/* Quick Bottom Action Strip inside Viewport — Universal Rig Validation Only */}
          {!hideUi && !dna.frontTestOnly && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-[#f7f3ee]/92 backdrop-blur-md border border-black/10 shadow-sm">
              {([
                ['refPose', 'Pose Ref. (Subir Braços)'],
                ['idle', 'Parado'],
                ['walk', 'Andar'],
                ['talk', 'Falar'],
              ] as const).map(([actId, label]) => (
                <button
                  key={actId}
                  onClick={() => {
                    if (actId === 'talk') handleSpeak();
                    else {
                      if (actId === 'refPose') {
                        updateRig('armRaiseL', 0);
                        updateRig('armRaiseR', 0);
                      }
                      setAction(actId);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    action === actId
                      ? 'bg-[#221d1a] text-white'
                      : 'text-[#463d37] hover:bg-black/6'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const isDown = rigOverrides.armRaiseL < -0.4;
                  const next = isDown ? 0 : -1.0;
                  updateRig('armRaiseL', next);
                  updateRig('armRaiseR', next);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  rigOverrides.armRaiseL < -0.4
                    ? 'bg-[#221d1a] text-white'
                    : 'text-[#463d37] hover:bg-black/6'
                }`}
              >
                {rigOverrides.armRaiseL < -0.4 ? 'Subir Braços' : 'Abaixar Braços'}
              </button>
            </div>
          )}
        </div>

        {/* Right Sleek Single-Column Inspector */}
        {!hideUi && (
          <aside className="w-[324px] border-l border-black/10 bg-[#f6f2ec] flex flex-col shrink-0">
            {/* Inspector Tabs */}
            <div className="grid grid-cols-4 border-b border-black/10 bg-[#efe9e1]/70">
              {([
                ['reference', 'Captura', Camera],
                ['wardrobe', 'Roupas', Shirt],
                ['actions', 'Fala', MessageSquare],
                ['rig', 'Rig 80', Sliders],
              ] as const).map(([tabId, label, Icon]) => (
                <button
                  key={tabId}
                  onClick={() => setActiveTab(tabId)}
                  className={`py-2.5 flex flex-col items-center gap-1 text-[11px] font-medium border-b-2 transition-colors cursor-pointer ${
                    activeTab === tabId
                      ? 'border-[#221d1a] text-[#1c1714] bg-[#f6f2ec]'
                      : 'border-transparent text-[#6f635b] hover:text-[#1c1714]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
              {/* TAB 1: REFERENCE IMAGE CAPTURE & DNA */}
              {activeTab === 'reference' && (
                <>
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-semibold text-[#1e1916]">Personagens & Do Zero</h2>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleReferenceUpload}
                        className="hidden"
                      />
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#221d1a] text-white text-[11px] font-medium hover:bg-[#38302b] cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        Subir Ref.
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5">
                      {CHARACTER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          onClick={() => {
                            setDna(preset);
                            setAction('refPose');
                            setRefSide('front');
                            if (preset.referenceImageUrl) {
                              void runReferenceCapture(
                                preset.referenceImageUrl,
                                false,
                                preset.referenceSideImageUrl,
                                preset.referenceBackImageUrl,
                                preset.referencePose4ImageUrl
                              );
                            }
                          }}
                          className={`px-3 py-2 rounded-lg text-left border transition-colors cursor-pointer flex items-center justify-between ${
                            dna.id === preset.id
                              ? 'bg-white border-[#221d1a] font-medium text-[#1c1714]'
                              : 'bg-white/60 border-black/10 text-[#4f4640] hover:bg-white'
                          }`}
                        >
                          <span>{preset.name}</span>
                          <span className="text-[11px] text-[#7a6d65]">
                            {preset.gender === 'male' ? 'Masc.' : 'Fem.'} · {preset.height.toFixed(2)}m
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* 1 to 4 Reference Pose Slots (0° Front, 90° Side, 180° Back, Pose 4) */}
                    <div className="pt-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#4a403a]">
                          Poses da Referência (1 a 4 vistas)
                        </span>
                        <span className="text-[10px] text-[#70645c]">
                          {dna.referenceImageUrl ? '100% Procedural Ref.' : 'Modo Genérico'}
                        </span>
                      </div>
                      <input ref={sideInputRef} type="file" accept="image/*" onChange={(e) => handlePoseSlotUpload('side', e)} className="hidden" />
                      <input ref={backInputRef} type="file" accept="image/*" onChange={(e) => handlePoseSlotUpload('back', e)} className="hidden" />
                      <input ref={pose4InputRef} type="file" accept="image/*" onChange={(e) => handlePoseSlotUpload('pose4', e)} className="hidden" />
                      <div className="grid grid-cols-4 gap-1.5">
                        {([
                          ['front', '1. Frente', dna.referenceImageUrl, fileInputRef, false],
                          ['side', '2. Lateral', dna.referenceSideImageUrl, sideInputRef, true],
                          ['back', '3. Costas', dna.referenceBackImageUrl, backInputRef, true],
                          ['pose4', '4. Pose 4', dna.referencePose4ImageUrl, pose4InputRef, true],
                        ] as const).map(([slotId, label, url, inputRef, canClear]) => (
                          <div key={slotId} className="relative group">
                            <button
                              type="button"
                              onClick={() => inputRef.current?.click()}
                              className={`w-full h-14 rounded-md border flex flex-col items-center justify-center overflow-hidden cursor-pointer transition-colors ${
                                url
                                  ? 'bg-white border-[#221d1a]/40'
                                  : 'bg-white/50 border-dashed border-black/20 hover:bg-white'
                              }`}
                            >
                              {url ? (
                                <img src={url} alt={label} referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                              ) : (
                                <Upload className="w-3 h-3 text-[#7a6d65]" />
                              )}
                            </button>
                            {canClear && url && (
                              <button
                                type="button"
                                onClick={() => clearPoseSlot(slotId)}
                                title={`Remover ${label}`}
                                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#221d1a] text-white text-[10px] leading-none flex items-center justify-center cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                            <p className="text-[9px] text-center text-[#5c5149] mt-0.5 truncate">{label}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        onClick={() => {
                          setDna(generateRandomCharacterDNA('female'));
                          setAction('idle');
                        }}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-black/12 bg-white hover:bg-black/4 font-medium cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        Gerar Fem.
                      </button>
                      <button
                        onClick={() => {
                          setDna(generateRandomCharacterDNA('male'));
                          setAction('idle');
                        }}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-black/12 bg-white hover:bg-black/4 font-medium cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        Gerar Masc.
                      </button>
                    </div>
                  </section>

                  {/* Real Image Capture Analysis Preview (BiRefNet-style Matte + DoG + Depth-Anything-style Field) */}
                  {captureResult && (
                    <section className="space-y-2 pt-3 border-t border-black/10">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-[#1e1916]">Captura Real da Referência</h3>
                        <span className="text-[11px] text-[#70645c]">
                          {captureBusy
                            ? 'Analisando...'
                            : `${captureResult.detectedStyle === 'anime' ? 'Anime' : 'Pixar'} · ${captureResult.poseCount} ${
                                captureResult.poseCount === 1 ? 'pose' : 'poses'
                              }`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <div className="space-y-1">
                          <img
                            src={captureResult.maskPreviewUrl}
                            alt="Recorte Silhueta"
                            className="w-full h-24 object-contain rounded-md bg-[#1c1a19] border border-black/10"
                          />
                          <p className="text-[10px] text-[#6d6159] text-center">Matte</p>
                        </div>
                        <div className="space-y-1">
                          <img
                            src={captureResult.dogPreviewUrl}
                            alt="Contornos DoG"
                            className="w-full h-24 object-contain rounded-md bg-[#f0ece7] border border-black/10"
                          />
                          <p className="text-[10px] text-[#6d6159] text-center">DoG</p>
                        </div>
                        <div className="space-y-1">
                          <img
                            src={captureResult.depthPreviewUrl}
                            alt="Mapa de Profundidade"
                            className="w-full h-24 object-contain rounded-md bg-[#140c24] border border-black/10"
                          />
                          <p className="text-[10px] text-[#6d6159] text-center">Depth</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1.5">
                          {[
                            captureResult.palette.skin,
                            captureResult.palette.hair,
                            captureResult.palette.iris,
                            captureResult.palette.top,
                            captureResult.palette.bottom,
                            captureResult.palette.shoeAccent,
                          ].map((hex, idx) => (
                            <span
                              key={idx}
                              title={hex}
                              className="w-4 h-4 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <button
                          onClick={() =>
                            void runReferenceCapture(
                              captureResult.imageUrl,
                              true,
                              dna.referenceSideImageUrl,
                              dna.referenceBackImageUrl,
                              dna.referencePose4ImageUrl
                            )
                          }
                          className="text-[11px] font-medium text-[#221d1a] underline hover:opacity-75 cursor-pointer"
                        >
                          Aplicar estilo e paleta
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Parametric Male / Female Anatomy Sliders */}
                  <section className="space-y-3 pt-3 border-t border-black/10">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[#1e1916]">Anatomia & Estatura</h3>
                      <div className="flex gap-1">
                        {(['female', 'male'] as const).map((g) => (
                          <button
                            key={g}
                            onClick={() =>
                              setDna((p) => ({
                                ...p,
                                gender: g,
                                height: g === 'male' ? 1.80 : 1.62,
                                headScale: g === 'male' ? 1.03 : 1.22,
                                shoulderWidth: g === 'male' ? 1.22 : 0.96,
                                waistWidth: g === 'male' ? 1.15 : 0.90,
                                hipWidth: g === 'male' ? 0.91 : 1.01,
                                bustVolume: g === 'male' ? 0 : 0.92,
                              }))
                            }
                            className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                              dna.gender === g
                                ? 'bg-[#221d1a] text-white'
                                : 'bg-black/6 text-[#5b5049]'
                            }`}
                          >
                            {g === 'female' ? 'Feminino' : 'Masculino'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <SliderRow
                      label="Altura"
                      value={dna.height}
                      min={1.48}
                      max={1.96}
                      step={0.01}
                      display={`${dna.height.toFixed(2)}m`}
                      onChange={(v) => setDna((p) => ({ ...p, height: v }))}
                    />
                    <SliderRow
                      label="Proporção Cabeça"
                      value={dna.headScale}
                      min={0.94}
                      max={1.34}
                      step={0.01}
                      display={`${Math.round(dna.headScale * 100)}%`}
                      onChange={(v) => setDna((p) => ({ ...p, headScale: v }))}
                    />
                    <SliderRow
                      label="Ombros"
                      value={dna.shoulderWidth}
                      min={0.84}
                      max={1.32}
                      step={0.01}
                      display={`${Math.round(dna.shoulderWidth * 100)}%`}
                      onChange={(v) => setDna((p) => ({ ...p, shoulderWidth: v }))}
                    />
                    <SliderRow
                      label="Cintura"
                      value={dna.waistWidth}
                      min={0.80}
                      max={1.28}
                      step={0.01}
                      display={`${Math.round(dna.waistWidth * 100)}%`}
                      onChange={(v) => setDna((p) => ({ ...p, waistWidth: v }))}
                    />
                    <SliderRow
                      label="Quadril"
                      value={dna.hipWidth}
                      min={0.84}
                      max={1.18}
                      step={0.01}
                      display={`${Math.round(dna.hipWidth * 100)}%`}
                      onChange={(v) => setDna((p) => ({ ...p, hipWidth: v }))}
                    />
                    {dna.gender === 'female' && (
                      <SliderRow
                        label="Busto"
                        value={dna.bustVolume}
                        min={0.4}
                        max={1.25}
                        step={0.02}
                        display={`${Math.round(dna.bustVolume * 100)}%`}
                        onChange={(v) => setDna((p) => ({ ...p, bustVolume: v }))}
                      />
                    )}
                  </section>
                </>
              )}

              {/* TAB 2: AUTO-ADAPTING WARDROBE */}
              {activeTab === 'wardrobe' && (
                <div className="space-y-4">
                  {dna.referenceImageUrl && (
                    <div className="p-2.5 rounded-lg bg-white border border-black/12 text-[11px] text-[#4c433d] leading-snug">
                      Modo Referência ativo: roupa, silhueta e pintura 3D são geradas 100% da imagem enviada. Para usar roupas paramétricas livres, escolha um personagem genérico (Clara, Lucas ou Gerar).
                    </div>
                  )}
                  <section className="space-y-2">
                    <h3 className="font-semibold text-[#1e1916]">Estilo Visual</h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['anime', 'Anime Cel'],
                        ['pixar', 'Pixar 3D'],
                        ['stylized', 'Estilizado'],
                      ] as Array<[CharacterStyle, string]>).map(([st, label]) => (
                        <button
                          key={st}
                          onClick={() => setDna((p) => ({ ...p, style: st }))}
                          className={`py-1.5 px-2 rounded-md border text-xs cursor-pointer ${
                            dna.style === st
                              ? 'bg-[#221d1a] text-white border-[#221d1a]'
                              : 'bg-white border-black/10 text-[#4c433d]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[#1e1916]">Parte Superior</h3>
                      <div className="flex items-center gap-2">
                        {dna.wardrobe.top === 'croppedTank' && (
                          <label className="flex items-center gap-1 text-[11px] text-[#5b5049] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={dna.wardrobe.topTrimWhite === true}
                              onChange={(e) => updateWardrobe('topTrimWhite', e.target.checked)}
                            />
                            <span>Borda branca</span>
                          </label>
                        )}
                        <input
                          type="color"
                          value={dna.wardrobe.topColor}
                          onChange={(e) => updateWardrobe('topColor', e.target.value)}
                          className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['croppedTank', 'Regata Cropped'],
                        ['tubeTop', 'Top Tomara'],
                        ['tshirt', 'Camiseta'],
                        ['jacket', 'Jaqueta'],
                        ['none', 'Sem Blusa'],
                      ] as Array<[TopGarmentId, string]>).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => updateWardrobe('top', id)}
                          className={`py-1.5 px-2 rounded-md border text-xs cursor-pointer ${
                            dna.wardrobe.top === id
                              ? 'bg-[#221d1a] text-white border-[#221d1a]'
                              : 'bg-white border-black/10 text-[#4c433d]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[#1e1916]">Parte Inferior</h3>
                      <input
                        type="color"
                        value={dna.wardrobe.bottomColor}
                        onChange={(e) => updateWardrobe('bottomColor', e.target.value)}
                        className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['denimShorts', 'Shorts Jeans'],
                        ['joggers', 'Calça Jogger'],
                        ['skirt', 'Saia Pregas'],
                        ['none', 'Nenhum'],
                      ] as Array<[BottomGarmentId, string]>).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => updateWardrobe('bottom', id)}
                          className={`py-1.5 px-2 rounded-md border text-xs cursor-pointer ${
                            dna.wardrobe.bottom === id
                              ? 'bg-[#221d1a] text-white border-[#221d1a]'
                              : 'bg-white border-black/10 text-[#4c433d]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[#1e1916]">Calçados</h3>
                      <div className="flex items-center gap-1">
                        <input
                          type="color"
                          value={dna.wardrobe.shoeColor}
                          onChange={(e) => updateWardrobe('shoeColor', e.target.value)}
                          className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                          title="Cor Tênis"
                        />
                        <input
                          type="color"
                          value={dna.wardrobe.shoeAccent}
                          onChange={(e) => updateWardrobe('shoeAccent', e.target.value)}
                          className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                          title="Detalhe Gola"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['sneakers', 'Tênis Claro'],
                        ['darkSneakers', 'Tênis Escuro'],
                        ['barefoot', 'Descalço'],
                      ] as Array<[ShoeStyleId, string]>).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => updateWardrobe('shoes', id)}
                          className={`py-1.5 px-1.5 rounded-md border text-[11px] cursor-pointer ${
                            dna.wardrobe.shoes === id
                              ? 'bg-[#221d1a] text-white border-[#221d1a]'
                              : 'bg-white border-black/10 text-[#4c433d]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[#1e1916]">Cabelo & Coroa</h3>
                      <input
                        type="color"
                        value={dna.wardrobe.hairColor}
                        onChange={(e) => updateWardrobe('hairColor', e.target.value)}
                        className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['animeBob', 'Bob Anime'],
                        ['elianaLong', 'Longo Eliana'],
                        ['bob', 'Chanel Bob'],
                        ['ponytail', 'Rabo Cavalo'],
                        ['shortAthletic', 'Curto Masc.'],
                        ['none', 'Sem Cabelo'],
                      ] as Array<[HairStyleId, string]>).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => updateWardrobe('hair', id)}
                          className={`py-1.5 px-2 rounded-md border text-xs cursor-pointer ${
                            dna.wardrobe.hair === id
                              ? 'bg-[#221d1a] text-white border-[#221d1a]'
                              : 'bg-white border-black/10 text-[#4c433d]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        onClick={() =>
                          updateWardrobe(
                            'accessory',
                            dna.wardrobe.accessory === 'royalCrown' ? 'none' : 'royalCrown'
                          )
                        }
                        className={`py-1.5 px-2 rounded-md border text-xs cursor-pointer ${
                          dna.wardrobe.accessory === 'royalCrown'
                            ? 'bg-[#b37b1d] text-white border-[#b37b1d]'
                            : 'bg-white border-black/10 text-[#4c433d]'
                        }`}
                      >
                        Coroa Real
                      </button>
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <h3 className="font-semibold text-[#1e1916]">Pele, Olhos & Sardas</h3>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5">
                        <span>Pele</span>
                        <input
                          type="color"
                          value={dna.skinColor}
                          onChange={(e) => setDna((p) => ({ ...p, skinColor: e.target.value }))}
                          className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Íris</span>
                        <input
                          type="color"
                          value={dna.irisColor}
                          onChange={(e) => setDna((p) => ({ ...p, irisColor: e.target.value }))}
                          className="w-6 h-5 rounded border border-black/15 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dna.freckles}
                          onChange={(e) => setDna((p) => ({ ...p, freckles: e.target.checked }))}
                        />
                        <span>Sardas</span>
                      </label>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 3: ACTIONS, EXPRESSIONS & SPEECH LIP-SYNC */}
              {activeTab === 'actions' && (
                <div className="space-y-4">
                  <section className="space-y-2">
                    <h3 className="font-semibold text-[#1e1916] flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" />
                      Fala & Sincronização Labial 3D
                    </h3>
                    <textarea
                      value={speechText}
                      onChange={(e) => setSpeechText(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-black/15 bg-white p-2 text-xs text-[#221d1a] focus:outline-none focus:border-[#221d1a]"
                    />
                    <button
                      onClick={handleSpeak}
                      className="w-full py-2 rounded-lg bg-[#221d1a] text-white font-medium hover:bg-[#38302b] cursor-pointer"
                    >
                      Fazer Personagem Falar
                    </button>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <h3 className="font-semibold text-[#1e1916] flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5" />
                      Rig Facial Universal (Neutro / Falar)
                    </h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setExpression('neutral' as ExpressionId);
                          if (action === 'talk') setAction('idle');
                        }}
                        className={`py-1.5 rounded-md border text-xs cursor-pointer ${
                          expression === 'neutral' && action !== 'talk'
                            ? 'bg-[#221d1a] text-white border-[#221d1a]'
                            : 'bg-white border-black/10 text-[#4c433d]'
                        }`}
                      >
                        Neutro
                      </button>
                      <button
                        type="button"
                        onClick={handleSpeak}
                        className={`py-1.5 rounded-md border text-xs cursor-pointer ${
                          action === 'talk'
                            ? 'bg-[#221d1a] text-white border-[#221d1a]'
                            : 'bg-white border-black/10 text-[#4c433d]'
                        }`}
                      >
                        Falar (3D)
                      </button>
                    </div>
                  </section>

                  <section className="space-y-2 pt-3 border-t border-black/10">
                    <h3 className="font-semibold text-[#1e1916] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Mini-DLSS & Mini-Raytracing
                    </h3>
                    <SliderRow
                      label="Escala Interna DLSS"
                      value={renderSettings.dlssScale}
                      min={0.67}
                      max={1.0}
                      step={0.01}
                      display={`${Math.round(renderSettings.dlssScale * 100)}%`}
                      onChange={(v) => setRenderSettings((s) => ({ ...s, dlssScale: v }))}
                    />
                    <SliderRow
                      label="Nitidez CAS"
                      value={renderSettings.dlssSharpness}
                      min={0}
                      max={1}
                      step={0.02}
                      display={`${Math.round(renderSettings.dlssSharpness * 100)}%`}
                      onChange={(v) => setRenderSettings((s) => ({ ...s, dlssSharpness: v }))}
                    />
                    <SliderRow
                      label="Sombras Contato (AO)"
                      value={renderSettings.aoStrength}
                      min={0}
                      max={1.2}
                      step={0.05}
                      display={`${Math.round(renderSettings.aoStrength * 100)}%`}
                      onChange={(v) => setRenderSettings((s) => ({ ...s, aoStrength: v }))}
                    />
                    <SliderRow
                      label="Exposição"
                      value={renderSettings.exposure}
                      min={0.85}
                      max={1.28}
                      step={0.02}
                      display={renderSettings.exposure.toFixed(2)}
                      onChange={(v) => setRenderSettings((s) => ({ ...s, exposure: v }))}
                    />
                    <div className="flex items-center gap-4 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={renderSettings.showSkeleton}
                          onChange={(e) =>
                            setRenderSettings((s) => ({ ...s, showSkeleton: e.target.checked }))
                          }
                        />
                        <span>Mostrar Ossos</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={renderSettings.showWireframe}
                          onChange={(e) =>
                            setRenderSettings((s) => ({ ...s, showWireframe: e.target.checked }))
                          }
                        />
                        <span>Wireframe</span>
                      </label>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 4: FULL 80-BONE MANUAL RIG CONTROLS */}
              {activeTab === 'rig' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-[#1e1916] flex items-center gap-1.5">
                      <PersonStanding className="w-3.5 h-3.5" />
                      Controle do Rig ({meshStats.bones} ossos)
                    </h3>
                    <button
                      onClick={() => setRigOverrides(DEFAULT_RIG_OVERRIDES)}
                      className="flex items-center gap-1 text-[11px] text-[#5e524a] hover:text-[#1e1916] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Resetar
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold text-[#6a5e56]">Cabeça, Olhos & Boca</p>
                    <SliderRow label="Girar Cabeça" value={rigOverrides.headYaw} min={-0.9} max={0.9} step={0.02} onChange={(v) => updateRig('headYaw', v)} />
                    <SliderRow label="Inclinar Cabeça" value={rigOverrides.headPitch} min={-0.6} max={0.6} step={0.02} onChange={(v) => updateRig('headPitch', v)} />
                    <SliderRow label="Olhar Horiz." value={rigOverrides.eyeYaw} min={-0.45} max={0.45} step={0.02} onChange={(v) => updateRig('eyeYaw', v)} />
                    <SliderRow label="Olhar Vert." value={rigOverrides.eyePitch} min={-0.32} max={0.32} step={0.02} onChange={(v) => updateRig('eyePitch', v)} />
                    <SliderRow label="Piscar Pálpebras" value={rigOverrides.blink} min={0} max={1} step={0.02} onChange={(v) => updateRig('blink', v)} />
                    <SliderRow label="Abrir Boca / Mandíbula" value={rigOverrides.mouthOpen} min={0} max={1} step={0.02} onChange={(v) => updateRig('mouthOpen', v)} />
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-black/10">
                    <p className="text-[11px] font-semibold text-[#6a5e56]">Coluna, Braços & Cotovelos</p>
                    <SliderRow label="Curvar Coluna" value={rigOverrides.spineBend} min={-0.5} max={0.6} step={0.02} onChange={(v) => updateRig('spineBend', v)} />
                    <SliderRow label="Torcer Cintura" value={rigOverrides.spineTwist} min={-0.7} max={0.7} step={0.02} onChange={(v) => updateRig('spineTwist', v)} />
                    <SliderRow label="Braço Esq." value={rigOverrides.armRaiseL} min={-1.4} max={1.4} step={0.02} onChange={(v) => updateRig('armRaiseL', v)} />
                    <SliderRow label="Braço Dir." value={rigOverrides.armRaiseR} min={-1.4} max={1.4} step={0.02} onChange={(v) => updateRig('armRaiseR', v)} />
                    <SliderRow label="Cotovelo Esq." value={rigOverrides.elbowBendL} min={0} max={1.8} step={0.02} onChange={(v) => updateRig('elbowBendL', v)} />
                    <SliderRow label="Cotovelo Dir." value={rigOverrides.elbowBendR} min={0} max={1.8} step={0.02} onChange={(v) => updateRig('elbowBendR', v)} />
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-black/10">
                    <p className="text-[11px] font-semibold text-[#6a5e56]">5 Dedos da Mão (3 Falanges cada)</p>
                    <SliderRow label="Polegar" value={rigOverrides.thumbCurl} min={0} max={1} step={0.02} onChange={(v) => updateRig('thumbCurl', v)} />
                    <SliderRow label="Indicador" value={rigOverrides.indexCurl} min={0} max={1} step={0.02} onChange={(v) => updateRig('indexCurl', v)} />
                    <SliderRow label="Médio" value={rigOverrides.middleCurl} min={0} max={1} step={0.02} onChange={(v) => updateRig('middleCurl', v)} />
                    <SliderRow label="Anelar" value={rigOverrides.ringCurl} min={0} max={1} step={0.02} onChange={(v) => updateRig('ringCurl', v)} />
                    <SliderRow label="Mindinho" value={rigOverrides.pinkyCurl} min={0} max={1} step={0.02} onChange={(v) => updateRig('pinkyCurl', v)} />
                    <SliderRow label="Abertura Dedos" value={rigOverrides.fingerSpread} min={-0.2} max={1} step={0.02} onChange={(v) => updateRig('fingerSpread', v)} />
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-black/10">
                    <p className="text-[11px] font-semibold text-[#6a5e56]">Joelhos, Tornozelos & Dedos dos Pés</p>
                    <SliderRow label="Joelho Esq." value={rigOverrides.kneeBendL} min={0} max={1.8} step={0.02} onChange={(v) => updateRig('kneeBendL', v)} />
                    <SliderRow label="Joelho Dir." value={rigOverrides.kneeBendR} min={0} max={1.8} step={0.02} onChange={(v) => updateRig('kneeBendR', v)} />
                    <SliderRow label="Tornozelo" value={rigOverrides.ankleFlex} min={-0.6} max={0.6} step={0.02} onChange={(v) => updateRig('ankleFlex', v)} />
                    <SliderRow label="Dedos dos Pés" value={rigOverrides.toeCurl} min={-0.5} max={1} step={0.02} onChange={(v) => updateRig('toeCurl', v)} />
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-[#4a403a]">{label}</span>
      <span className="font-mono text-[10px] text-[#786b63]">
        {display ?? value.toFixed(2)}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 bg-black/12 rounded-lg appearance-none accent-[#221d1a] cursor-pointer"
    />
  </label>
);
