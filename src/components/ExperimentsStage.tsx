import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  EXPERIMENT_PERIOD,
  EXPERIMENT_PROFILES,
  EXPERIMENT_UNIT,
  type ExperimentAction,
  type ExperimentCharacterId,
  attachExperimentDetails,
  cleanExperimentPalette,
  createExperimentContours,
  createExperimentMotion,
  createExperimentStageProps,
  createGpuSkinnedPigmentMaterial,
  createGpuSkinnedPointMaterial,
  loadExperimentCloud,
  prepareExperimentHead,
  sampleExperimentAction,
  sampleFemaleJacketZipperTabCenter,
  sculptExperimentFace,
} from '../engine/experimentIdentityEngine';
import {
  GLB_HAND_CLIPS,
  GLB_HAND_CLIP_LIST,
  type GlbHandClipId,
} from '../engine/glbHandRetarget';
import {
  type BoundElfWardrobePiece,
  bindElfWardrobeV2,
  buildElfWardrobeV2Data,
} from '../engine/elfWardrobeV2';
import {
  type BoundElfHair,
  type ElfHairMode,
  bindElfHairV2,
  buildElfHairV2Data,
} from '../engine/elfHairV2';
import {
  type BoundMaleWardrobePiece,
  bindMaleWardrobeV1,
  buildMaleWardrobeV1Data,
} from '../engine/maleWardrobeV1';
import {
  type BoundMaleWardrobeV2Piece,
  bindMaleWardrobeV2,
  buildMaleWardrobeV2Data,
} from '../engine/maleWardrobeV2';
import {
  type BoundMaleHair,
  bindMaleHairV2,
  buildMaleHairV2Data,
} from '../engine/maleHairV2';
import {
  type BoundFemaleWardrobeV1Piece,
  bindFemaleWardrobeV1,
  buildFemaleWardrobeV1Data,
} from '../engine/femaleWardrobeV1';
import {
  type BoundFemaleWardrobeV2Piece,
  bindFemaleWardrobeV2,
  buildFemaleWardrobeV2Data,
} from '../engine/femaleWardrobeV2';
import {
  type BoundFemaleHair,
  bindFemaleHairV2,
  buildFemaleHairV2Data,
} from '../engine/femaleHairV2';
import {
  type SoraGpuHairWig,
  type SoraGpuWardrobePiece,
  buildSoraNativeCharacter,
  loadSoraNativeAssets,
} from '../engine/soraNativeAdapter';
import { ArrowLeft, Download, Eye, EyeOff, RotateCcw } from 'lucide-react';

interface ExperimentsStageProps {
  onClose?: () => void;
  initialCharacter?: ExperimentCharacterId;
  onOpenSpacePainted?: (studyId: string) => void;
}

type DetailView = null | 'hands' | 'feet' | 'zipper';
type FemaleOutfitMode = 'social' | 'casual' | 'mannequin';

interface SlidersState {
  gaze: number;
  blink: number;
  open: number;
  smile: number;
  head: number;
  raise: number;
  bend: number;
  armTwist: number;
  forearmTwist: number;
  closeLegs: number;
  tiptoe: number;
  toeCurl: number;
  zipOpen: number;
}

interface OutfitLayersState {
  hair: boolean;
  shirt: boolean;
  blazer: boolean;
  skort: boolean;
  bracelet: boolean;
  boots: boolean;
}

const DEFAULT_SLIDERS: SlidersState = {
  gaze: 0,
  blink: 0,
  open: 0,
  smile: 0,
  head: 0,
  raise: 0,
  bend: 0,
  armTwist: 0,
  forearmTwist: 0,
  closeLegs: 0,
  tiptoe: 0,
  toeCurl: 0,
  zipOpen: 0,
};

const ALL_LAYERS_ON: OutfitLayersState = {
  hair: true,
  shirt: true,
  blazer: true,
  skort: true,
  bracelet: true,
  boots: true,
};

const ALL_LAYERS_OFF: OutfitLayersState = {
  hair: false,
  shirt: false,
  blazer: false,
  skort: false,
  bracelet: false,
  boots: false,
};

interface EngineController {
  focus: (faceView: boolean, part?: DetailView) => void;
  setViewDeg: (deg: number) => void;
  setTopView: () => void;
  toggleHands: () => void;
  toggleSpin: () => void;
  setAction: (next: ExperimentAction) => void;
  setGlbHandClip: (clipId: GlbHandClipId) => void;
  togglePlay: () => void;
  scrubTime: (ratio01: number) => void;
  resetRest: () => void;
  toggleTalk: () => void;
  setNeutralFace: () => void;
  updateSliders: (next: SlidersState) => void;
  toggleLayer: (key: keyof OutfitLayersState) => void;
  setAllLayers: (on: boolean) => void;
  setFemaleOutfit: (mode: FemaleOutfitMode) => void;
  setHairMode: (mode: ElfHairMode) => void;
  toggleHairFlow: () => void;
  toggleIsolateClothes: () => void;
  toggleIsolateHair: () => void;
  exportClothesGlb: () => void;
  exportHairGlb: () => void;
  toggleHideArms: () => void;
  toggleEdges: () => void;
  toggleAnime2d: () => void;
  toggleClay: () => void;
  toggleWire: () => void;
  toggleBones: () => void;
  toggleAnimeFps: () => void;
  togglePaint: () => void;
  undoPaint: () => void;
  applyTestMark: () => void;
  savePly: () => void;
  resetAll: () => void;
  setInkHex: (hex: string) => void;
  setBrushRadiusMm: (mm: number) => void;
}

export const ExperimentsStage: React.FC<ExperimentsStageProps> = ({
  onClose,
  initialCharacter,
  onOpenSpacePainted,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<EngineController | null>(null);

  const [characterId, setCharacterId] = useState<ExperimentCharacterId>(() => {
    if (initialCharacter) return initialCharacter;
    try {
      const saved = window.localStorage.getItem('fbs_experiments_char_v4');
      if (saved === 'female1' || saved === 'female2') return 'female';
      if (saved && saved in EXPERIMENT_PROFILES) return saved as ExperimentCharacterId;
    } catch {
      // ignore storage errors
    }
    return 'male1';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('fbs_experiments_char_v4', characterId);
    } catch {
      // ignore storage errors
    }
  }, [characterId]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pointCount, setPointCount] = useState(0);
  const [showRefSheet, setShowRefSheet] = useState(false);

  const [focusMode, setFocusMode] = useState<'whole' | 'face' | 'hands' | 'feet' | 'zipper'>('whole');
  const [activeDeg, setActiveDeg] = useState<number | 'top' | null>(0);
  const [spin, setSpin] = useState(false);

  const [action, setAction] = useState<ExperimentAction>('idle');
  const [glbHandClip, setGlbHandClipState] = useState<GlbHandClipId>('openClose');
  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [timeRatio, setTimeRatio] = useState(0);
  const [sitLabel, setSitLabel] = useState<'Sentar' | 'Levantar'>('Sentar');
  const [playLabel, setPlayLabel] = useState<'Animar' | 'Pausar' | 'Continuar' | 'Levantar' | 'Sentar'>('Animar');
  const [hidePlayBtn, setHidePlayBtn] = useState(false);

  const [talking, setTalking] = useState(false);
  const [sliders, setSliders] = useState<SlidersState>(DEFAULT_SLIDERS);
  const [femaleOutfit, setFemaleOutfitState] = useState<FemaleOutfitMode>('social');
  const [layers, setLayers] = useState<OutfitLayersState>(ALL_LAYERS_ON);
  const [hairMode, setHairModeState] = useState<ElfHairMode>('full');
  const [hairFlow, setHairFlow] = useState(true);
  const [isolateClothes, setIsolateClothes] = useState(false);
  const [isolateHair, setIsolateHair] = useState(false);
  const [hiddenArms, setHiddenArms] = useState(false);
  const [showEdges, setShowEdges] = useState(true);
  const [anime2d, setAnime2d] = useState(true);
  const [clay, setClay] = useState(false);
  const [wire, setWire] = useState(false);
  const [showBones, setShowBones] = useState(false);
  const [animeFps, setAnimeFps] = useState(false);
  const [paintOn, setPaintOn] = useState(false);
  const [inkColor, setInkColor] = useState('#b14456');
  const [brushRadius, setBrushRadius] = useState(14);
  const [infoText, setInfoText] = useState('Arraste para girar a câmera. Use os controles para ajustar a pose.');

  const profile = EXPERIMENT_PROFILES[characterId];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const mountEl: HTMLDivElement = container;
    let disposed = false;

    const initCloseLegs = Math.round((EXPERIMENT_PROFILES[characterId].defaultCloseLegs ?? 0) * 100);
    if (!EXPERIMENT_PROFILES[characterId].referenceUrl) setShowRefSheet(false);
    setLoading(true);
    setErrorMsg(null);
    setFocusMode('whole');
    setActiveDeg(0);
    setSpin(false);
    setAction('idle');
    setPlaying(false);
    setSeconds(0);
    setTimeRatio(0);
    setSitLabel('Sentar');
    setPlayLabel('Animar');
    setHidePlayBtn(false);
    setTalking(false);
    setSliders({ ...DEFAULT_SLIDERS, closeLegs: initCloseLegs });
    setFemaleOutfitState('social');
    setLayers(ALL_LAYERS_ON);
    setHairModeState('full');
    setHairFlow(true);
    setIsolateClothes(false);
    setIsolateHair(false);
    setHiddenArms(false);
    setShowEdges(true);
    const defaultAnime2d = !EXPERIMENT_PROFILES[characterId].photoHuman;
    setAnime2d(defaultAnime2d);
    setClay(false);
    setWire(false);
    setShowBones(false);
    setAnimeFps(false);
    setPaintOn(false);
    setInfoText('Arraste para girar a câmera. Use os controles para ajustar a pose.');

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

    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x22222c);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minZoom = 0.4;
    controls.maxZoom = 7;

    const contours = createExperimentContours(renderer, scene, camera);
    const stageProps = createExperimentStageProps(scene);

    const disposables: Array<{ dispose: () => void }> = [contours, stageProps];
    let animActive = true;
    let cleanupListeners: (() => void) | null = null;

    (async () => {
      try {
        const activeProfile = EXPERIMENT_PROFILES[characterId];
        let soraBuilt: ReturnType<typeof buildSoraNativeCharacter> | null = null;
        let detail: ReturnType<typeof attachExperimentDetails>;
        let features: ReturnType<typeof sculptExperimentFace> | ReturnType<typeof buildSoraNativeCharacter>['features'];

        if (activeProfile.useSoraNative) {
          const soraAssets = await loadSoraNativeAssets();
          if (disposed) return;
          soraBuilt = buildSoraNativeCharacter(scene, soraAssets);
          detail = soraBuilt.detail;
          features = soraBuilt.features;
        } else {
          const loaded = await loadExperimentCloud(activeProfile);
          if (disposed) return;
          cleanExperimentPalette(loaded.rest, loaded.base, loaded.groups, activeProfile);
          detail = attachExperimentDetails(loaded.rest, loaded.base, loaded.size, loaded.groups, activeProfile);
          const Z = prepareExperimentHead(detail.rest, detail.base, detail.bones, detail.size, activeProfile);
          features = sculptExperimentFace(Z, activeProfile);
        }

        const { rest, base, size } = detail;
        const n = detail.start;
        setPointCount(n);

        // Lazy CPU posed vertex buffer — only allocated & synced on-demand for 3D brush painting or PLY export
        let cpuXyz: Float32Array | null = null;
        let cpuPoseDirty = true;
        const rgb = base.slice();

        const rig = createExperimentMotion(
          rest,
          detail.bones,
          activeProfile.arm,
          activeProfile.leg,
          activeProfile.maxLegAdduction ?? 0,
          activeProfile.faceOffsetY ?? 0,
          Boolean(activeProfile.isMecha),
          Boolean(activeProfile.hasTacticalRobotics),
          activeProfile.customFingerOffsets,
          Boolean(activeProfile.photoHuman)
        );
        scene.add(rig.bones[0]);
        disposables.push({ dispose: () => rig.disposeGpu() });

        const pointMat = createGpuSkinnedPointMaterial(rig.boneTex, rig.sitParams);
        disposables.push(pointMat);

        const bodyGeo = new THREE.BufferGeometry();
        bodyGeo.setAttribute('position', new THREE.BufferAttribute(rest, 3));
        bodyGeo.setAttribute('pigment', new THREE.BufferAttribute(rgb, 3, true));
        bodyGeo.setAttribute('diameter', new THREE.BufferAttribute(size, 1));
        bodyGeo.setAttribute('aSkin', new THREE.BufferAttribute(rig.skinData, 4));
        const bodyPoints = new THREE.Points(bodyGeo, pointMat);
        bodyPoints.frustumCulled = false;
        scene.add(bodyPoints);
        disposables.push(bodyGeo);

        scene.add(features.mesh);
        disposables.push(features.mesh.geometry, features.mesh.material);

        const fingersGeo = new THREE.BufferGeometry();
        fingersGeo.setIndex(detail.extra.indices);
        fingersGeo.setAttribute('position', new THREE.BufferAttribute(rest.subarray(3 * n), 3));
        fingersGeo.setAttribute('pigment', new THREE.BufferAttribute(rgb.subarray(3 * n), 3, true));
        fingersGeo.setAttribute('aSkin', new THREE.BufferAttribute(rig.skinData.subarray(4 * n), 4));
        const extMat = createGpuSkinnedPigmentMaterial(rig.boneTex, rig.sitParams);
        const extremities = new THREE.Mesh(fingersGeo, extMat);
        extremities.frustumCulled = false;
        scene.add(extremities);
        disposables.push(fingersGeo, extMat);

        const ensureCpuPoseSynced = () => {
          if (!cpuXyz) cpuXyz = new Float32Array(rest.length);
          if (cpuPoseDirty) {
            rig.syncCpu(rest, cpuXyz);
            features.syncWorldXyz(rig.head);
            cpuPoseDirty = false;
          }
          return cpuXyz;
        };

        const visibleArr: number[] = [];
        for (let i = 0; i < size.length; i++) if (size[i] > 0) visibleArr.push(i);
        const visible = new Uint32Array(visibleArr);
        const isArm = new Uint8Array(size.length);
        const layerTag = new Uint8Array(size.length);
        const underMask = new Uint8Array(size.length);

        const armAngle = activeProfile.extremityPose?.armRotateZ ?? 0;
        const [armPx, armPy] = activeProfile.extremityPose?.armPivot ?? [76, 326];
        const armCa = Math.cos(armAngle);
        const armSa = Math.sin(armAngle);

        if (soraBuilt) {
          underMask.set(soraBuilt.underMask);
        }

        for (const [tag, a, b] of detail.bones) {
          if (/^(Braços|Dedo)/.test(tag) || tag === 'Roupa · Camiseta · mangas' || tag === 'Roupa · Bracelete') {
            isArm.fill(1, a, b);
          }
          if (activeProfile.useSoraNative) continue;
          if (activeProfile.hasOutfitLayers && activeProfile.useMaleWardrobeV2) {
            if (tag === 'Tronco' || tag === 'Flancos' || tag === 'Costas') {
              for (let i = a; i < b; i++) {
                const ax = Math.abs(rest[3 * i]) / EXPERIMENT_UNIT;
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                const z = rest[3 * i + 2] / EXPERIMENT_UNIT;
                if (y > 292 && y < 548) underMask[i] |= 1;
                if (y >= 544) underMask[i] |= 2;
                if (y > 256 && y < 548 && (tag !== 'Tronco' || z < 16 || ax > 28)) underMask[i] |= 8;
              }
            } else if (tag.startsWith('Braços')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 292 && y < 350) underMask[i] |= 1;
                if (y > 266 && y < 544) underMask[i] |= 8;
              }
            } else if (tag.startsWith('Pernas')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 544 && y < 1026) underMask[i] |= 2;
                if (y > 1004) underMask[i] |= 4;
              }
            }
          } else if (activeProfile.hasOutfitLayers && activeProfile.useFemaleWardrobeV2) {
            if (tag === 'Tronco' || tag === 'Flancos' || tag === 'Costas') {
              for (let i = a; i < b; i++) {
                const ax = Math.abs(rest[3 * i]) / EXPERIMENT_UNIT;
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                const z = rest[3 * i + 2] / EXPERIMENT_UNIT;
                if (y > 264 && y < 496 && (y > 358 || ax < 32)) underMask[i] |= 1;
                if (y >= 474 && y < 650) underMask[i] |= 2;
                if (y > 258 && y < 464 && (tag !== 'Tronco' || z < 20 || ax > 24)) underMask[i] |= 8;
              }
            } else if (tag.startsWith('Braços')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 274 && y < 538) underMask[i] |= 8;
              }
            } else if (tag.startsWith('Pernas')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 498 && y < 692) underMask[i] |= 2;
                if (y > 936) underMask[i] |= 4;
              }
            }
          } else if (activeProfile.hasOutfitLayers && !activeProfile.useMaleWardrobeV1 && !activeProfile.useFemaleWardrobeV1) {
            if (tag === 'Cabelo') layerTag.fill(1, a, b);
            else if (tag === 'Roupa · Camiseta' || tag === 'Roupa · Camiseta · mangas') layerTag.fill(2, a, b);
            else if (tag === 'Roupa · Shorts' || tag === 'Roupa · Saia') layerTag.fill(3, a, b);
            else if (tag === 'Roupa · Bracelete') layerTag.fill(4, a, b);
            else if (tag === 'Roupa · Botas') layerTag.fill(5, a, b);
            else if (!activeProfile.photoHuman && (tag === 'Tronco' || tag === 'Flancos' || tag === 'Costas')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 332 && y < 498) underMask[i] |= 1;
                if (y > 514 && y < 658) underMask[i] |= 2;
              }
            } else if (!activeProfile.photoHuman && tag.startsWith('Braços')) {
              for (let i = a; i < b; i++) {
                const gx = Math.abs(rest[3 * i]) / EXPERIMENT_UNIT;
                const gy = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                const uy = armAngle ? armPy + (gx - armPx) * armSa + (gy - armPy) * armCa : gy;
                if (uy < 382) underMask[i] |= 1;
              }
            } else if (!activeProfile.photoHuman && tag.startsWith('Pernas')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 514 && y < 658) underMask[i] |= 2;
                if (y > 988) underMask[i] |= 4;
              }
            }
          }
        }

        // Optional gerador-v2 triangulated 3D mesh wardrobe & layered spring-physics hair wig
        const hasV2WardrobeOrHair = Boolean(
          activeProfile.useMeshWardrobeV2 ||
            activeProfile.useMaleWardrobeV2 ||
            activeProfile.useFemaleWardrobeV2 ||
            activeProfile.useSoraNative
        );
        let wardrobePieces: Array<
          BoundElfWardrobePiece | SoraGpuWardrobePiece | BoundMaleWardrobeV2Piece | BoundFemaleWardrobeV2Piece
        > = [];
        let hairWig: BoundElfHair | SoraGpuHairWig | BoundMaleHair | BoundFemaleHair | null = null;
        if (soraBuilt) {
          wardrobePieces = soraBuilt.bindWardrobeGpu(rig.boneTex, rig.sitParams);
          hairWig = soraBuilt.hairWig;
          for (const p of wardrobePieces) disposables.push(p);
          disposables.push(hairWig);
        } else if (activeProfile.useMeshWardrobeV2) {
          wardrobePieces = bindElfWardrobeV2(
            scene,
            buildElfWardrobeV2Data(),
            activeProfile.arm,
            activeProfile.leg,
            activeProfile.maxLegAdduction ?? 0
          );
          hairWig = bindElfHairV2(scene, buildElfHairV2Data());
          for (const p of wardrobePieces) disposables.push(p);
          disposables.push(hairWig);
        } else if (activeProfile.useMaleWardrobeV2) {
          wardrobePieces = bindMaleWardrobeV2(
            scene,
            buildMaleWardrobeV2Data(),
            activeProfile.arm,
            activeProfile.leg,
            activeProfile.maxLegAdduction ?? 0,
            activeProfile.faceOffsetY ?? 0
          );
          hairWig = bindMaleHairV2(scene, buildMaleHairV2Data());
          for (const p of wardrobePieces) disposables.push(p);
          disposables.push(hairWig);
        } else if (activeProfile.useFemaleWardrobeV2) {
          wardrobePieces = bindFemaleWardrobeV2(
            scene,
            buildFemaleWardrobeV2Data(),
            activeProfile.arm,
            activeProfile.leg,
            activeProfile.maxLegAdduction ?? 0,
            activeProfile.faceOffsetY ?? 0
          );
          hairWig = bindFemaleHairV2(scene, buildFemaleHairV2Data());
          for (const p of wardrobePieces) disposables.push(p);
          disposables.push(hairWig);
        }

        // Separate 3D triangulated cloth layers for V1 (loose sporty/athletic garments)
        let v1WardrobePieces: Array<BoundMaleWardrobePiece | BoundFemaleWardrobeV1Piece> = [];
        if (activeProfile.useMaleWardrobeV1) {
          v1WardrobePieces = bindMaleWardrobeV1(
            scene,
            buildMaleWardrobeV1Data(),
            activeProfile.arm,
            activeProfile.leg,
            activeProfile.maxLegAdduction ?? 0,
            activeProfile.faceOffsetY ?? 0
          );
          for (const p of v1WardrobePieces) disposables.push(p);
        } else if (activeProfile.useFemaleWardrobeV1) {
          v1WardrobePieces = bindFemaleWardrobeV1(
            scene,
            buildFemaleWardrobeV1Data(),
            activeProfile.arm,
            activeProfile.leg,
            activeProfile.maxLegAdduction ?? 0,
            activeProfile.faceOffsetY ?? 0
          );
          for (const p of v1WardrobePieces) disposables.push(p);
        }

        const baseBodyPoints = visible.filter((i) => i < n);
        const allTipsSource = Array.from(fingersGeo.index!.array as ArrayLike<number>);
        const isFemaleUnified = Boolean(activeProfile.supportsFemaleOutfitSwitch);
        let femaleOutfitCur: FemaleOutfitMode = 'social';
        const layerState: OutfitLayersState = { ...ALL_LAYERS_ON };
        let hairModeCur: ElfHairMode = 'full';
        let hairFlowOn = true;
        let isolateClothesOn = false;
        let isolateHairOn = false;

        const isPointVisible = (idx: number): boolean => {
          if (armsHidden && isArm[idx]) return false;
          if (!activeProfile.hasOutfitLayers) return true;
          const lt = layerTag[idx];
          if (activeProfile.photoHuman && isolateClothesOn) {
            if (lt === 2) return layerState.shirt;
            if (lt === 3) return layerState.skort;
            return false;
          }
          if (lt === 1) return layerState.hair;
          if (lt === 2) return layerState.shirt;
          if (lt === 3) return layerState.skort;
          if (lt === 4) return layerState.bracelet;
          if (lt === 5) return layerState.boots;
          if (!isFemaleUnified || femaleOutfitCur === 'social') {
            const um = underMask[idx];
            if ((um & 1) && layerState.shirt) return false;
            if ((um & 2) && layerState.skort) return false;
            if ((um & 4) && layerState.boots) return false;
            if ((um & 8) && layerState.blazer) return false;
          }
          return true;
        };

        const slotEnabled = (
          slot: BoundElfWardrobePiece['slot'] | BoundMaleWardrobeV2Piece['slot'] | BoundFemaleWardrobeV2Piece['slot']
        ): boolean => {
          if (slot === 'top' || slot === 'shirt') return layerState.shirt;
          if (slot === 'blazer') return layerState.blazer;
          if (slot === 'shorts' || slot === 'skort') return layerState.skort;
          if (slot === 'bracelet') return layerState.bracelet;
          return layerState.boots;
        };

        const rebuildVisibility = () => {
          const pts: number[] = [];
          for (let k = 0; k < baseBodyPoints.length; k++) {
            const idx = baseBodyPoints[k];
            if (isPointVisible(idx)) pts.push(idx);
          }
          bodyGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(pts), 1));

          const hideBareFeet = Boolean(
            activeProfile.hasOutfitLayers &&
            !activeProfile.photoHuman &&
            !activeProfile.useSoraNative &&
            (isFemaleUnified
              ? femaleOutfitCur === 'social' && layerState.boots
              : !activeProfile.useMaleWardrobeV1 && !activeProfile.useFemaleWardrobeV1 && layerState.boots)
          );
          const tips: number[] = [];
          for (let k = 0; k < allTipsSource.length; k += 3) {
            const a = allTipsSource[k];
            const handTri = isArm[n + a] === 1;
            if (handTri && armsHidden) continue;
            if (!handTri && hideBareFeet) continue;
            tips.push(a, allTipsSource[k + 1], allTipsSource[k + 2]);
          }
          fingersGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(tips), 1));

          if (isFemaleUnified) {
            const anyCloth =
              femaleOutfitCur === 'social'
                ? layerState.shirt || layerState.blazer || layerState.skort || layerState.boots
                : femaleOutfitCur === 'casual'
                  ? layerState.shirt || layerState.skort
                  : false;
            if (!anyCloth && isolateClothesOn) {
              isolateClothesOn = false;
              setIsolateClothes(false);
            }
            if (hairModeCur === 'off' && isolateHairOn) {
              isolateHairOn = false;
              setIsolateHair(false);
            }
            const isolateAny = isolateClothesOn || isolateHairOn;
            bodyPoints.visible = !isolateAny;
            extremities.visible = !isolateAny;
            features.mesh.visible = !isolateAny;
            if (isolateAny && lines.visible) {
              lines.visible = false;
              setWire(false);
            }
            for (const p of wardrobePieces) {
              p.mesh.visible =
                femaleOutfitCur === 'social' &&
                !isolateHairOn &&
                slotEnabled(p.slot) &&
                !(armsHidden && p.zone === 'Braços');
            }
            for (const p of v1WardrobePieces) {
              p.mesh.visible =
                femaleOutfitCur === 'casual' &&
                !isolateHairOn &&
                (p.slot === 'shirt' ? layerState.shirt : layerState.skort);
            }
            hairWig?.show(isolateClothesOn ? 'off' : hairModeCur, hairFlowOn);
            return;
          }

          if (hasV2WardrobeOrHair) {
            const anyCloth = activeProfile.useSoraNative
              ? layerState.shirt || layerState.skort
              : layerState.shirt ||
                layerState.skort ||
                layerState.boots ||
                (activeProfile.useMaleWardrobeV2 || activeProfile.useFemaleWardrobeV2 ? layerState.blazer : layerState.bracelet);
            if (!anyCloth && isolateClothesOn) {
              isolateClothesOn = false;
              setIsolateClothes(false);
            }
            if (hairModeCur === 'off' && isolateHairOn) {
              isolateHairOn = false;
              setIsolateHair(false);
            }
            const isolateAny = isolateClothesOn || isolateHairOn;
            bodyPoints.visible = !isolateAny;
            extremities.visible = !isolateAny;
            features.mesh.visible = !isolateAny;
            if (isolateAny && lines.visible) {
              lines.visible = false;
              setWire(false);
            }
            for (const p of wardrobePieces) {
              p.mesh.visible = !isolateHairOn && slotEnabled(p.slot) && !(armsHidden && p.zone === 'Braços');
            }
            hairWig?.show(isolateClothesOn ? 'off' : hairModeCur, hairFlowOn);
          }

          if (activeProfile.useMaleWardrobeV1 || activeProfile.useFemaleWardrobeV1) {
            const anyCloth = layerState.shirt || layerState.skort;
            if (!anyCloth && isolateClothesOn) {
              isolateClothesOn = false;
              setIsolateClothes(false);
            }
            bodyPoints.visible = !isolateClothesOn;
            extremities.visible = !isolateClothesOn;
            features.mesh.visible = !isolateClothesOn;
            if (isolateClothesOn && lines.visible) {
              lines.visible = false;
              setWire(false);
            }
            for (const p of v1WardrobePieces) {
              p.mesh.visible = p.slot === 'shirt' ? layerState.shirt : layerState.skort;
            }
          }

          if (activeProfile.photoHuman) {
            const anyCloth = layerState.shirt || layerState.skort;
            if (!anyCloth && isolateClothesOn) {
              isolateClothesOn = false;
              setIsolateClothes(false);
              const ptsAll: number[] = [];
              for (let k = 0; k < baseBodyPoints.length; k++) {
                const idx = baseBodyPoints[k];
                if (isPointVisible(idx)) ptsAll.push(idx);
              }
              bodyGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(ptsAll), 1));
            }
            bodyPoints.visible = true;
            extremities.visible = !isolateClothesOn;
            features.mesh.visible = !isolateClothesOn;
            if (isolateClothesOn && lines.visible) {
              lines.visible = false;
              setWire(false);
            }
          }
        };

        // Wireframe diagnostic grid for facial sculpted strips
        const wireIndices: number[] = [];
        for (const { start, n: pn, m: pm } of features.pieces) {
          const dx = Math.ceil(pn / 17);
          const dy = Math.ceil(pm / 6);
          for (let i = 0; i <= pn; i++) {
            for (let j = 0; j <= pm; j++) {
              const p = start + i * (pm + 1) + j;
              if (i < pn && (j % dy === 0 || j === pm)) wireIndices.push(p, p + pm + 1);
              if (j < pm && (i % dx === 0 || i === pn)) wireIndices.push(p, p + 1);
            }
          }
        }
        const wireGeo = new THREE.BufferGeometry();
        wireGeo.setAttribute('position', features.mesh.geometry.attributes.position);
        wireGeo.setIndex(wireIndices);
        const wireMat = new THREE.LineBasicMaterial({ color: 0x275362, transparent: true, opacity: 0.72 });
        const lines = new THREE.LineSegments(wireGeo, wireMat);
        lines.matrixAutoUpdate = false;
        lines.frustumCulled = false;
        lines.visible = false;
        scene.add(lines);
        disposables.push(wireGeo, wireMat);

        features.mesh.material.polygonOffset = true;
        features.mesh.material.polygonOffsetFactor = 1;
        features.mesh.material.polygonOffsetUnits = 1;

        // X-ray full anatomical skeleton overlay (rendered cleanly after contour post-process)
        const boneOverlayScene = new THREE.Scene();
        const helper = new THREE.SkeletonHelper(rig.bones[0]);
        const helperMat = helper.material as THREE.LineBasicMaterial;
        helperMat.depthTest = false;
        helperMat.depthWrite = false;
        helperMat.transparent = true;
        helperMat.opacity = 0.94;
        helper.renderOrder = 50;
        helper.visible = false;
        boneOverlayScene.add(helper);
        disposables.push(helper);

        // Circular joint markers for all 72 anatomical bones (uses THREE.Points shader — zero primitives)
        const boneCount = rig.bones.length;
        const jointPositions = new Float32Array(boneCount * 3);
        const jointColors = new Float32Array(boneCount * 3);
        const jointSizes = new Float32Array(boneCount);
        for (let bi = 0; bi < boneCount; bi++) {
          const bName = rig.bones[bi].name || '';
          const isFingerOrToe = /Polegar|Indicador|Médio|Anelar|Mínimo|Mindinho|DedosPé/.test(bName);
          const isMidJoint = /Antebraço|Palma|Mandíbula|TopoCabeça|Metatarso|Calcanhar/.test(bName);
          if (isFingerOrToe) {
            jointColors[3 * bi] = 0.48;
            jointColors[3 * bi + 1] = 0.96;
            jointColors[3 * bi + 2] = 0.78;
            jointSizes[bi] = 5.4;
          } else if (isMidJoint) {
            jointColors[3 * bi] = 0.44;
            jointColors[3 * bi + 1] = 0.90;
            jointColors[3 * bi + 2] = 1.0;
            jointSizes[bi] = 7.4;
          } else {
            jointColors[3 * bi] = 1.0;
            jointColors[3 * bi + 1] = 0.81;
            jointColors[3 * bi + 2] = 0.42;
            jointSizes[bi] = 9.4;
          }
        }
        const jointGeo = new THREE.BufferGeometry();
        jointGeo.setAttribute('position', new THREE.BufferAttribute(jointPositions, 3));
        jointGeo.setAttribute('jColor', new THREE.BufferAttribute(jointColors, 3));
        jointGeo.setAttribute('jSize', new THREE.BufferAttribute(jointSizes, 1));
        const jointMat = new THREE.ShaderMaterial({
          uniforms: { dpr: { value: renderer.getPixelRatio() } },
          depthTest: false,
          depthWrite: false,
          transparent: true,
          vertexShader: `attribute vec3 jColor; attribute float jSize; uniform float dpr; varying vec3 vCol;
          void main(){
            vCol = jColor;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = jSize * dpr;
          }`,
          fragmentShader: `varying vec3 vCol;
          void main(){
            vec2 uv = gl_PointCoord - 0.5;
            float r = length(uv);
            if(r > 0.5) discard;
            float rim = smoothstep(0.32, 0.48, r);
            vec3 col = mix(vCol, vec3(0.08, 0.09, 0.14), rim * 0.88);
            gl_FragColor = vec4(col, 0.96);
          }`,
        });
        const jointPoints = new THREE.Points(jointGeo, jointMat);
        jointPoints.frustumCulled = false;
        jointPoints.renderOrder = 51;
        jointPoints.visible = false;
        boneOverlayScene.add(jointPoints);
        disposables.push(jointGeo, jointMat);

        const syncBoneOverlay = () => {
          if (!helper.visible) return;
          rig.bones[0].updateMatrixWorld(true);
          for (let bi = 0; bi < boneCount; bi++) {
            const e = rig.bones[bi].matrixWorld.elements;
            jointPositions[3 * bi] = e[12];
            jointPositions[3 * bi + 1] = e[13];
            jointPositions[3 * bi + 2] = e[14];
          }
          jointGeo.attributes.position.needsUpdate = true;
          jointMat.uniforms.dpr.value = renderer.getPixelRatio();
        };

        // Mutable loop state
        let handSide = 1;
        let detailView: DetailView = null;
        let face = false;
        let spinning = false;
        let painting = false;
        let dirty = true;
        let isPlaying = false;
        let startMs = 0;
        let currentAction: ExperimentAction = 'idle';
        let currentSeconds = 0;
        let rate = 1;
        let trackZ = 0;
        let trackY = 0;
        let armsHidden = false;
        let edgesOn = true;
        let anime2dOn = !activeProfile.photoHuman;
        let clayOn = false;
        let animeFpsOn = false;
        let isTalking = false;
        let voiceTime = 0;
        let inkHex = '#b14456';
        let brushRadiusMeters = 0.014;
        const history: Array<Map<number, Uint8Array | null>> = [];
        const facePaint = new Map<number, Uint8Array>();

        const defaultClose = activeProfile.defaultCloseLegs ?? 0;
        const state = {
          blink: 0,
          gaze: 0,
          open: 0,
          smile: 0,
          head: 0,
          raise: 0,
          bend: 0,
          armTwist: 0,
          forearmTwist: 0,
          closeLegs: defaultClose,
          tiptoe: 0,
          toeCurl: 0,
          zipOpen: 0,
        };
        const pivot = rig.bones[3].getWorldPosition(new THREE.Vector3());
        const tracked = new THREE.Vector3();
        let lastZipOpen = 0;
        let lastZipTilt = 0;
        let currentGlbHandClip: GlbHandClipId = 'openClose';
        const duration = () =>
          currentAction === 'walk'
            ? EXPERIMENT_PERIOD * 4
            : currentAction === 'tiptoe'
              ? 6.0
              : currentAction === 'zipper'
                ? 5.6
                : currentAction === 'handsGlb'
                  ? GLB_HAND_CLIPS[currentGlbHandClip].duration
                  : 2;

        const factor = (k: keyof SlidersState) =>
          k === 'head' || k === 'raise' || k === 'bend' || k === 'armTwist' || k === 'forearmTwist' || k === 'toeCurl'
            ? Math.PI / 180
            : 0.01;

        function detailCenter() {
          if (detailView === 'hands') {
            const part = detail.extra.parts.find((p) => p.side === handSide && p.name === 'palma');
            if (!part) {
              const wr = rig.bones[handSide === 1 ? 6 : 9].matrixWorld.elements;
              return new THREE.Vector3(wr[12], wr[13] - (activeProfile.photoHuman ? 0.072 : 0.04), wr[14]);
            }
            const ptIdx = n + part.start + Math.floor((part.end - part.start) / 2) + 8;
            return rig.evalPoint(ptIdx, rest, new THREE.Vector3());
          }
          if (detailView === 'zipper') {
            const [tx, ty, tz] = sampleFemaleJacketZipperTabCenter(lastZipOpen, lastZipTilt);
            return new THREE.Vector3(
              tx * EXPERIMENT_UNIT * 0.45,
              (activeProfile.floor - (ty - 4)) * EXPERIMENT_UNIT,
              tz * EXPERIMENT_UNIT
            );
          }
          const a = rig.bones[12].matrixWorld.elements;
          const b = rig.bones[15].matrixWorld.elements;
          return new THREE.Vector3(0, 0.056, (a[14] + b[14]) / 2 + 0.053);
        }

        function track(z: number, y: number) {
          const dz = z - trackZ;
          const dy = y - trackY;
          camera.position.z += dz;
          controls.target.z += dz;
          camera.position.y += dy;
          controls.target.y += dy;
          trackZ = z;
          trackY = y;
        }

        let lastHudSyncMs = 0;
        let lastSitOut: boolean | null = null;
        let lastHidePlay: boolean | null = null;
        let lastSliderSyncMs = 0;

        function apply() {
          const sampleSec =
            animeFpsOn && isPlaying && currentAction !== 'idle'
              ? Math.floor(currentSeconds * 12) / 12
              : currentSeconds;
          const movement = sampleExperimentAction(
            currentAction,
            sampleSec,
            activeProfile.arm,
            activeProfile.leg,
            currentGlbHandClip
          );
          lastZipOpen = movement.zipOpen ?? state.zipOpen ?? 0;
          lastZipTilt = movement.zipPullTilt ?? 0;
          stageProps.setAction(currentAction);
          const fo = movement.faceOverride;
          const poseState = isTalking
            ? {
                ...state,
                open: 0.07 + 0.89 * Math.pow(Math.sin(voiceTime * 10), 2) * (0.61 + 0.39 * Math.pow(Math.cos(voiceTime * 3), 2)),
                blink: Math.max(0, 1 - Math.abs((voiceTime % 3.1) - 2.45) / 0.14),
              }
            : fo
              ? {
                  ...state,
                  blink: Math.min(1, Math.max(state.blink, fo.blink ?? 0)),
                  gaze: THREE.MathUtils.clamp(state.gaze + (fo.gaze ?? 0), -1, 1),
                  open: Math.min(1, Math.max(state.open, fo.open ?? 0)),
                  smile: Math.min(1, Math.max(state.smile, fo.smile ?? 0)),
                }
              : state;
          const effectiveClose =
            (activeProfile.maxLegAdduction ?? 0) > 0 && currentAction !== 'idle'
              ? Math.max(state.closeLegs, 0.92)
              : state.closeLegs;
          const rigPoseState = {
            ...state,
            closeLegs: effectiveClose,
            armTwist: state.armTwist,
            forearmTwist: state.forearmTwist,
            jawOpen: poseState.open,
            tiptoe: state.tiptoe,
            toeCurl: state.toeCurl,
            zipOpen: state.zipOpen,
          };
          // 100% GPU bone-palette skinning (uploads 20 KB DataTexture instead of 12.5 MB vertex buffers!)
          rig.poseGpu(rigPoseState, movement);
          cpuPoseDirty = true;

          if (isFemaleUnified) {
            if (femaleOutfitCur === 'social') {
              for (const p of wardrobePieces) p.pose(rigPoseState, movement);
            } else if (femaleOutfitCur === 'casual') {
              for (const p of v1WardrobePieces) p.pose(rigPoseState, movement);
            }
            hairWig?.pose(rigPoseState, movement, rig);
          } else {
            if (hasV2WardrobeOrHair) {
              for (const p of wardrobePieces) p.pose(rigPoseState, movement);
              hairWig?.pose(rigPoseState, movement, rig);
            }
            if (activeProfile.useMaleWardrobeV1 || activeProfile.useFemaleWardrobeV1) {
              for (const p of v1WardrobePieces) p.pose(rigPoseState, movement);
            }
          }
          syncBoneOverlay();
          const neck = rig.bones[3].matrixWorld.elements;
          if (detailView) {
            const center = detailCenter();
            const delta = center.clone().sub(tracked);
            controls.target.add(delta);
            camera.position.add(delta);
            tracked.add(delta);
          } else if (face) {
            track(neck[14] - pivot.z, neck[13] - pivot.y);
          } else {
            track(movement.travel - movement.back * (currentAction === 'tiptoe' ? 0.32 : 0.5), 0);
          }

          // Throttle React HUD state updates during continuous animation (~10 Hz) to avoid 60 Hz DOM reconciliation
          const nowMs = performance.now();
          if (!isPlaying || nowMs - lastHudSyncMs >= 100) {
            lastHudSyncMs = nowMs;
            setSeconds(currentSeconds);
            setTimeRatio(duration() > 0 ? currentSeconds / duration() : 0);
          }
          const sitOut = currentAction === 'sit' && currentSeconds >= 2;
          if (sitOut !== lastSitOut) {
            lastSitOut = sitOut;
            setSitLabel(sitOut ? 'Levantar' : 'Sentar');
          }
          const hidePlay = currentAction === 'sit' && !isPlaying && (currentSeconds >= 2 || currentSeconds <= 0);
          if (hidePlay !== lastHidePlay) {
            lastHidePlay = hidePlay;
            setHidePlayBtn(hidePlay);
          }

          // Face runs head transform on GPU and skips vertex rebuild whenever expressions are unchanged
          features.update(poseState, rig.head);
          lines.matrix.copy(rig.head);
          lines.matrixWorldNeedsUpdate = true;
          if (facePaint.size > 0) {
            for (const [i, c] of facePaint) features.colors.set(c, i);
            features.mesh.geometry.attributes.pigment.needsUpdate = true;
          }
          dirty = true;
        }

        function resize() {
          const w = Math.max(1, mountEl.clientWidth);
          const hPx = Math.max(1, mountEl.clientHeight);
          renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
          renderer.setSize(w, hPx, false);
          const aspect = w / hPx;
          const h =
            detailView === 'hands'
              ? Math.max(activeProfile.isMecha ? 0.22 : 0.138, (activeProfile.isMecha ? 0.18 : 0.128) / aspect)
              : detailView === 'zipper'
                ? Math.max(0.245, 0.21 / aspect)
                : detailView === 'feet'
                  ? Math.max(activeProfile.isMecha ? 0.34 : 0.205, (activeProfile.isMecha ? 0.36 : 0.24) / aspect)
                  : face
                    ? Math.max(
                        activeProfile.hasTacticalRobotics ? 0.30 : activeProfile.isMecha ? 0.48 : 0.215,
                        (activeProfile.hasTacticalRobotics ? 0.24 : activeProfile.isMecha ? 0.42 : 0.165) / aspect
                      )
                    : currentAction === 'tiptoe'
                      ? Math.max(1.22, 0.54 / aspect)
                      : currentAction === 'zipper'
                        ? Math.max(0.68, 0.42 / aspect)
                        : currentAction === 'handsGlb'
                          ? Math.max(0.56, 0.36 / aspect)
                          : Math.max(activeProfile.isMecha ? 1.12 : 1.04, (activeProfile.isMecha ? 0.72 : 0.46) / aspect);
          camera.clearViewOffset();
          camera.left = -h * aspect;
          camera.right = h * aspect;
          camera.top = h;
          camera.bottom = -h;
          camera.updateProjectionMatrix();
          dirty = true;
        }

        function view(deg: number) {
          const a = (deg * Math.PI) / 180;
          trackZ = 0;
          trackY = 0;
          controls.target.set(
            0,
            face
              ? (activeProfile.headFocusY ?? 1.543)
              : currentAction === 'tiptoe'
                ? 0.98
                : currentAction === 'zipper'
                  ? 1.24
                  : currentAction === 'handsGlb'
                    ? 1.26
                    : 0.84,
            0
          );
          if (detailView) controls.target.copy(tracked.copy(detailCenter()));
          const up =
            detailView === 'feet'
              ? 2.75
              : detailView === 'hands'
                ? (currentAction === 'sit' && currentSeconds > 1 ? 5 : 0.38)
                : detailView === 'zipper'
                  ? 0.32
                  : 0;
          camera.position.copy(controls.target).add(new THREE.Vector3(4 * Math.sin(a), up, 4 * Math.cos(a)));
          camera.zoom = 1;
          controls.update();
          resize();
          apply();
          setActiveDeg(deg);
        }

        function viewTop() {
          trackZ = 0;
          trackY = 0;
          detailView = null;
          face = false;
          setFocusMode('whole');
          controls.target.set(0, 1.12, 0.02);
          camera.position.copy(controls.target).add(new THREE.Vector3(0, 3.85, 0.82));
          camera.zoom = 1.45;
          controls.update();
          resize();
          apply();
          setActiveDeg('top');
        }

        function focus(faceView: boolean, part: DetailView = null) {
          detailView = part;
          face = faceView;
          setFocusMode(part ?? (faceView ? 'face' : 'whole'));
          const defaultHandDeg =
            activeProfile.useMaleExtremities || activeProfile.useFemaleExtremities || activeProfile.photoHuman ? 0 : 180;
          view(
            part === 'hands'
              ? (currentAction === 'sit' && currentSeconds > 1 ? 12 : defaultHandDeg)
              : part === 'zipper'
                ? 22
                : part === 'feet'
                  ? 24
                  : 0
          );
        }

        function pause() {
          isPlaying = false;
          setPlaying(false);
          setPlayLabel(currentAction === 'idle' ? 'Animar' : 'Continuar');
        }

        function speak(v: boolean) {
          if (v && currentAction === 'idle') pause();
          isTalking = v;
          voiceTime = 0;
          setTalking(v);
        }

        function setRotate(v: boolean) {
          spinning = v;
          setSpin(v);
        }

        function setBrush(on: boolean) {
          painting = on;
          setPaintOn(on);
          if (on) {
            pause();
            speak(false);
            setRotate(false);
            ensureCpuPoseSynced();
          }
          controls.enabled = !on;
          renderer.domElement.style.cursor = on ? 'crosshair' : 'grab';
          setInfoText(
            on
              ? 'Pinte na pose atual e depois anime. A cor fica ligada aos pontos.'
              : 'Arraste para girar a câmera. Use os controles para ajustar a pose.'
          );
        }

        function begin() {
          setBrush(false);
          isPlaying = true;
          setPlaying(true);
          setHidePlayBtn(false);
          startMs = performance.now() - rate * currentSeconds * 1000;
          setPlayLabel('Pausar');
        }

        function stroke() {
          history.push(new Map());
          if (history.length > 20) history.shift();
        }

        function tint(i: number, w: number, c: [number, number, number]) {
          const edits = history[history.length - 1];
          if (edits && !edits.has(i)) edits.set(i, base.slice(i, i + 3));
          for (let j = 0; j < 3; j++) {
            rgb[i + j] = base[i + j] = Math.round(base[i + j] * (1 - w) + w * c[j]);
          }
        }

        function dab(e: PointerEvent) {
          const xyz = ensureCpuPoseSynced();
          const rect = renderer.domElement.getBoundingClientRect();
          const ray = new THREE.Raycaster();
          ray.setFromCamera(
            new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2),
            camera
          );
          const { origin: o, direction: d } = ray.ray;
          let depth = Infinity;
          let best = Infinity;
          for (let i = 0; i < xyz.length; i += 3) {
            const ptIdx = i / 3;
            if (!size[ptIdx] || !isPointVisible(ptIdx)) continue;
            const x = xyz[i] - o.x;
            const y = xyz[i + 1] - o.y;
            const z = xyz[i + 2] - o.z;
            const t = x * d.x + y * d.y + z * d.z;
            const dist = x * x + y * y + z * z - t * t;
            if (dist > 0.000009) continue;
            const score = t + dist * 1500;
            if (score < best) {
              best = score;
              depth = t;
            }
          }
          features.mesh.geometry.boundingSphere = null;
          features.mesh.updateMatrixWorld(true);
          const hit = ray.intersectObjects([features.mesh], false)[0];
          if (hit) depth = Math.min(depth, hit.distance);
          if (!Number.isFinite(depth)) return;
          const p = ray.ray.at(depth, new THREE.Vector3());
          const c = parseInt(inkHex.slice(1), 16);
          const ink: [number, number, number] = [c >> 16, (c >> 8) & 255, c & 255];
          const r2 = brushRadiusMeters * brushRadiusMeters;
          for (let i = 0; i < xyz.length; i += 3) {
            const dist = (xyz[i] - p.x) ** 2 + (xyz[i + 1] - p.y) ** 2 + (xyz[i + 2] - p.z) ** 2;
            if (isPointVisible(i / 3) && dist < r2) tint(i, 0.84 * (1 - dist / r2), ink);
          }
          const points = features.xyz;
          const col = features.colors;
          const edits = history[history.length - 1];
          for (let i = 0; i < points.length; i += 3) {
            const w = 1 - ((points[i] - p.x) ** 2 + (points[i + 1] - p.y) ** 2 + (points[i + 2] - p.z) ** 2) / r2;
            if (w <= 0) continue;
            if (edits && !edits.has(i + base.length)) edits.set(i + base.length, facePaint.get(i) ?? null);
            for (let j = 0; j < 3; j++) col[i + j] += (ink[j] - col[i + j]) * 0.84 * w;
            facePaint.set(i, col.slice(i, i + 3));
          }
          bodyGeo.attributes.pigment.needsUpdate = true;
          fingersGeo.attributes.pigment.needsUpdate = true;
          features.mesh.geometry.attributes.pigment.needsUpdate = true;
          dirty = true;
        }

        let drag = false;
        const onPointerDown = (e: PointerEvent) => {
          if (!painting) return;
          pause();
          stroke();
          drag = true;
          renderer.domElement.setPointerCapture(e.pointerId);
          dab(e);
        };
        const onPointerMove = (e: PointerEvent) => {
          if (drag && painting) dab(e);
        };
        const onPointerUp = () => {
          drag = false;
        };
        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('pointercancel', onPointerUp);
        renderer.domElement.addEventListener('lostpointercapture', onPointerUp);

        const onControlsStart = () => setRotate(false);
        const onControlsChange = () => {
          const polar = controls.getPolarAngle();
          if (polar < 0.38) {
            setActiveDeg('top');
          } else {
            const az = controls.getAzimuthalAngle();
            const match = [0, 40, 90, 180].find((deg) => Math.cos(az - (deg * Math.PI) / 180) > 0.999) ?? null;
            setActiveDeg(match);
          }
          dirty = true;
        };
        controls.addEventListener('start', onControlsStart);
        controls.addEventListener('change', onControlsChange);
        window.addEventListener('resize', resize);

        const syncSliderInputsFromState = () => {
          setSliders({
            gaze: Math.round(state.gaze / factor('gaze')),
            blink: Math.round(state.blink / factor('blink')),
            open: Math.round(state.open / factor('open')),
            smile: Math.round(state.smile / factor('smile')),
            head: Math.round(state.head / factor('head')),
            raise: Math.round(state.raise / factor('raise')),
            bend: Math.round(state.bend / factor('bend')),
            armTwist: Math.round(state.armTwist / factor('armTwist')),
            forearmTwist: Math.round(state.forearmTwist / factor('forearmTwist')),
            closeLegs: Math.round(state.closeLegs / factor('closeLegs')),
            tiptoe: Math.round(state.tiptoe / factor('tiptoe')),
            toeCurl: Math.round(state.toeCurl / factor('toeCurl')),
            zipOpen: Math.round(state.zipOpen / factor('zipOpen')),
          });
        };

        const animateIdle = (tSec: number) => {
          const phase = ((tSec % 6) * Math.PI) / 3;
          const pulse = (center: number, w: number) => Math.exp(-Math.pow(((tSec % 6) - center) / w, 2));
          state.gaze = 0.55 * Math.sin(phase + 0.5);
          state.head = 0.39 * Math.sin(phase);
          state.blink = Math.min(1, 1.22 * (pulse(1.2, 0.112) + pulse(4.37, 0.12)));
          state.smile = 0.8 * pulse(3.8, 1.15);
          state.open = (0.28 + 0.64 * Math.pow(Math.sin(10 * tSec), 2)) * (pulse(1, 0.6) + pulse(2.1, 0.42) + pulse(4.8, 0.48));
          state.raise = 0.82 * (1 - Math.cos(phase)) * 0.5;
          state.bend = 1.2 * (1 - Math.cos(phase * 2)) * 0.5;
          const nowMs = performance.now();
          if (nowMs - lastSliderSyncMs >= 100) {
            lastSliderSyncMs = nowMs;
            syncSliderInputsFromState();
          }
          apply();
        };

        const controller: EngineController = {
          focus,
          setViewDeg: (deg) => {
            setRotate(false);
            view(deg);
          },
          setTopView: () => {
            setRotate(false);
            viewTop();
          },
          toggleHands: () => {
            if (armsHidden) controller.toggleHideArms();
            setRotate(false);
            if (detailView === 'hands') handSide *= -1;
            focus(false, 'hands');
            setInfoText('Toque em Mãos outra vez para alternar o lado.');
          },
          toggleSpin: () => {
            setBrush(false);
            setRotate(!spinning);
          },
          setAction: (next) => {
            const reverse = next === 'sit' && currentAction === 'sit' && currentSeconds >= 2;
            const keepDetailFocus =
              (detailView === 'feet' && (next === 'walk' || next === 'tiptoe')) ||
              (detailView === 'hands' && next === 'tiptoe') ||
              (detailView === 'zipper' && next === 'zipper');
            currentAction = next;
            setAction(next);
            rate = reverse ? -1 : 1;
            currentSeconds = reverse ? 2 : 0;
            setRotate(false);
            if (next === 'zipper' && isFemaleUnified) {
              if (femaleOutfitCur !== 'social') {
                femaleOutfitCur = 'social';
                setFemaleOutfitState('social');
              }
              if (!layerState.blazer) {
                layerState.blazer = true;
                setLayers({ ...layerState });
              }
              if (!layerState.shirt) {
                layerState.shirt = true;
                setLayers({ ...layerState });
              }
              rebuildVisibility();
            }
            if (!reverse) {
              state.raise = 0;
              state.bend = 0;
              state.armTwist = 0;
              state.forearmTwist = 0;
              if (next === 'tiptoe') state.tiptoe = 0;
              if (next === 'zipper') state.zipOpen = 0;
              syncSliderInputsFromState();
              if (keepDetailFocus) {
                view(detailView === 'zipper' ? 22 : detailView === 'hands' ? 18 : 52);
              } else {
                focus(false);
                view(next === 'tiptoe' ? 38 : next === 'zipper' ? 18 : next === 'handsGlb' ? 14 : 67);
              }
            }
            apply();
            begin();
          },
          setGlbHandClip: (clipId) => {
            currentGlbHandClip = clipId;
            setGlbHandClipState(clipId);
            if (currentAction !== 'handsGlb') {
              currentAction = 'handsGlb';
              setAction('handsGlb');
              focus(false);
              view(14);
            }
            currentSeconds = 0;
            rate = 1;
            const clip = GLB_HAND_CLIPS[clipId];
            setInfoText(`Mãos GLB: ${clip.label} (${clip.source})`);
            apply();
            begin();
          },
          togglePlay: () => {
            if (isPlaying) return pause();
            if (currentAction === 'idle') {
              speak(false);
              currentSeconds = 0;
              rate = 1;
            }
            if (currentSeconds >= duration()) rate = -1;
            if (currentSeconds <= 0) rate = 1;
            begin();
          },
          scrubTime: (ratio01) => {
            currentSeconds = duration() * ratio01;
            pause();
            apply();
          },
          resetRest: () => {
            currentAction = 'idle';
            setAction('idle');
            currentSeconds = 0;
            rate = 1;
            Object.assign(state, DEFAULT_SLIDERS, { closeLegs: defaultClose });
            setSliders({ ...DEFAULT_SLIDERS, closeLegs: Math.round(defaultClose * 100) });
            speak(false);
            pause();
            focus(false);
            apply();
          },
          toggleTalk: () => {
            setBrush(false);
            speak(!isTalking);
            apply();
          },
          setNeutralFace: () => {
            speak(false);
            if (currentAction === 'idle') pause();
            state.gaze = 0;
            state.blink = 0;
            state.open = 0;
            state.smile = 0;
            syncSliderInputsFromState();
            apply();
          },
          updateSliders: (next) => {
            speak(false);
            if (currentAction === 'idle') pause();
            setSliders(next);
            state.gaze = next.gaze * factor('gaze');
            state.blink = next.blink * factor('blink');
            state.open = next.open * factor('open');
            state.smile = next.smile * factor('smile');
            state.head = next.head * factor('head');
            state.raise = next.raise * factor('raise');
            state.bend = next.bend * factor('bend');
            state.armTwist = next.armTwist * factor('armTwist');
            state.forearmTwist = next.forearmTwist * factor('forearmTwist');
            state.closeLegs = next.closeLegs * factor('closeLegs');
            state.tiptoe = next.tiptoe * factor('tiptoe');
            state.toeCurl = next.toeCurl * factor('toeCurl');
            state.zipOpen = next.zipOpen * factor('zipOpen');
            apply();
          },
          toggleLayer: (key) => {
            layerState[key] = !layerState[key];
            if (key === 'hair' && hasV2WardrobeOrHair) {
              hairModeCur = layerState.hair ? 'full' : 'off';
              setHairModeState(hairModeCur);
            }
            setLayers({ ...layerState });
            rebuildVisibility();
            apply();
          },
          setAllLayers: (on) => {
            if (isFemaleUnified) {
              controller.setFemaleOutfit(on ? (femaleOutfitCur === 'casual' ? 'casual' : 'social') : 'mannequin');
              return;
            }
            Object.assign(layerState, on ? ALL_LAYERS_ON : ALL_LAYERS_OFF);
            if (
              hasV2WardrobeOrHair ||
              activeProfile.useMaleWardrobeV1 ||
              activeProfile.useFemaleWardrobeV1 ||
              activeProfile.photoHuman
            ) {
              if (hasV2WardrobeOrHair) {
                hairModeCur = on ? 'full' : 'off';
                setHairModeState(hairModeCur);
              }
              isolateClothesOn = false;
              isolateHairOn = false;
              setIsolateClothes(false);
              setIsolateHair(false);
            }
            setLayers({ ...layerState });
            rebuildVisibility();
            apply();
          },
          setFemaleOutfit: (mode) => {
            if (!isFemaleUnified) return;
            femaleOutfitCur = mode;
            setFemaleOutfitState(mode);
            isolateClothesOn = false;
            isolateHairOn = false;
            setIsolateClothes(false);
            setIsolateHair(false);
            if (mode === 'mannequin') {
              Object.assign(layerState, ALL_LAYERS_OFF);
              hairModeCur = 'off';
            } else {
              Object.assign(layerState, ALL_LAYERS_ON);
              if (hairModeCur === 'off') hairModeCur = 'full';
              layerState.hair = true;
            }
            setHairModeState(hairModeCur);
            setLayers({ ...layerState });
            rebuildVisibility();
            apply();
          },
          setHairMode: (mode) => {
            hairModeCur = mode;
            layerState.hair = mode !== 'off';
            setHairModeState(mode);
            setLayers({ ...layerState });
            rebuildVisibility();
            apply();
          },
          toggleHairFlow: () => {
            hairFlowOn = !hairFlowOn;
            setHairFlow(hairFlowOn);
            rebuildVisibility();
            apply();
          },
          toggleIsolateClothes: () => {
            isolateClothesOn = !isolateClothesOn;
            if (isolateClothesOn) {
              isolateHairOn = false;
              setIsolateHair(false);
            }
            setIsolateClothes(isolateClothesOn);
            rebuildVisibility();
            apply();
          },
          toggleIsolateHair: () => {
            isolateHairOn = !isolateHairOn;
            if (isolateHairOn) {
              isolateClothesOn = false;
              setIsolateClothes(false);
            }
            setIsolateHair(isolateHairOn);
            rebuildVisibility();
            apply();
          },
          exportClothesGlb: () => {
            const sourcePieces =
              isFemaleUnified && femaleOutfitCur === 'casual'
                ? v1WardrobePieces
                : wardrobePieces.length
                  ? wardrobePieces
                  : v1WardrobePieces;
            if (!sourcePieces.length) return;
            void (async () => {
              const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
              const group = new THREE.Group();
              const colorHelper = new THREE.Color();
              for (const pieceItem of sourcePieces) {
                const { mesh } = pieceItem;
                if (!mesh.visible) continue;
                const g = mesh.geometry.clone();
                if ('bakeCurrentPose' in pieceItem && typeof pieceItem.bakeCurrentPose === 'function') {
                  g.setAttribute('position', new THREE.BufferAttribute(pieceItem.bakeCurrentPose(), 3));
                  g.deleteAttribute('aSkin');
                }
                const pigment = g.attributes.pigment as THREE.BufferAttribute;
                const linearRgb = new Float32Array(pigment.count * 3);
                for (let i = 0; i < pigment.count; i++) {
                  colorHelper.fromBufferAttribute(pigment, i).convertSRGBToLinear().toArray(linearRgb, 3 * i);
                }
                g.setAttribute('color', new THREE.BufferAttribute(linearRgb, 3));
                g.deleteAttribute('pigment');
                const piece = new THREE.Mesh(
                  g,
                  new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
                );
                piece.name = mesh.name;
                group.add(piece);
              }
              if (!group.children.length) return;
              const data = (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer;
              const url = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
              const link = document.createElement('a');
              link.href = url;
              link.download = `${activeProfile.id}-${isFemaleUnified ? femaleOutfitCur : 'roupa'}.glb`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 30000);
              setInfoText('GLB das peças de roupa visíveis exportado na pose atual.');
            })();
          },
          exportHairGlb: () => {
            if (!hairWig) return;
            void (async () => {
              const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
              const group = new THREE.Group();
              const colorHelper = new THREE.Color();
              for (const { mesh } of hairWig.pieces) {
                if (!mesh.visible) continue;
                const g = mesh.geometry.clone();
                if ('bakePiecePose' in hairWig && typeof hairWig.bakePiecePose === 'function') {
                  g.setAttribute('position', new THREE.BufferAttribute(hairWig.bakePiecePose(mesh), 3));
                  g.deleteAttribute('aBobWeight');
                }
                const pigment = g.attributes.pigment as THREE.BufferAttribute;
                const linearRgb = new Float32Array(pigment.count * 3);
                for (let i = 0; i < pigment.count; i++) {
                  colorHelper.fromBufferAttribute(pigment, i).convertSRGBToLinear().toArray(linearRgb, 3 * i);
                }
                g.setAttribute('color', new THREE.BufferAttribute(linearRgb, 3));
                g.deleteAttribute('pigment');
                const piece = new THREE.Mesh(
                  g,
                  new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
                );
                piece.name = mesh.name;
                group.add(piece);
              }
              if (!group.children.length) return;
              const data = (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer;
              const url = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
              const link = document.createElement('a');
              link.href = url;
              link.download = `${activeProfile.id}-cabelo-v2.glb`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 30000);
              setInfoText('GLB do cabelo em camadas exportado na pose atual.');
            })();
          },
          toggleHideArms: () => {
            armsHidden = !armsHidden;
            setHiddenArms(armsHidden);
            rebuildVisibility();
            apply();
          },
          toggleEdges: () => {
            if (clayOn) {
              clayOn = false;
              setClay(false);
            }
            edgesOn = !edgesOn;
            setShowEdges(edgesOn);
            dirty = true;
          },
          toggleAnime2d: () => {
            if (clayOn) {
              clayOn = false;
              setClay(false);
            }
            anime2dOn = !anime2dOn;
            setAnime2d(anime2dOn);
            if (anime2dOn && !edgesOn) {
              edgesOn = true;
              setShowEdges(true);
            }
            setInfoText(
              anime2dOn
                ? 'Acabamento Anime 2D ligado (cel-shading direcional, sombras projetadas, linha colorida iro-tore e rim light).'
                : 'Modo contorno clássico restaurado.'
            );
            dirty = true;
          },
          toggleClay: () => {
            clayOn = !clayOn;
            setClay(clayOn);
            if (clayOn && lines.visible) {
              lines.visible = false;
              setWire(false);
            }
            dirty = true;
          },
          toggleWire: () => {
            if (clayOn) {
              clayOn = false;
              setClay(false);
            }
            lines.visible = !lines.visible;
            setWire(lines.visible);
            dirty = true;
          },
          toggleBones: () => {
            const nextVis = !helper.visible;
            helper.visible = nextVis;
            jointPoints.visible = nextVis;
            setShowBones(nextVis);
            if (nextVis) {
              syncBoneOverlay();
              setInfoText(
                `Esqueleto completo ligado (${boneCount} ossos: coluna, clavículas, mãos com 30 falanges e pés com 10 dedos).`
              );
            } else {
              setInfoText('Arraste para girar a câmera. Use os controles para ajustar a pose.');
            }
            dirty = true;
          },
          toggleAnimeFps: () => {
            animeFpsOn = !animeFpsOn;
            setAnimeFps(animeFpsOn);
            setInfoText(
              animeFpsOn
                ? 'Cadência Anime 12 fps (on 2s) ativada nas animações — câmera 3D continua fluida.'
                : 'Cadência fluida 60 fps restaurada.'
            );
            apply();
          },
          togglePaint: () => setBrush(!painting),
          undoPaint: () => {
            const edits = history.pop();
            if (!edits) return;
            for (const [i, orig] of edits) {
              if (i >= base.length) {
                if (orig) {
                  facePaint.set(i - base.length, orig);
                  features.colors.set(orig, i - base.length);
                } else {
                  facePaint.delete(i - base.length);
                }
              } else if (orig) {
                base.set(orig, i);
                rgb.set(orig, i);
              }
            }
            bodyGeo.attributes.pigment.needsUpdate = true;
            fingersGeo.attributes.pigment.needsUpdate = true;
            features.mesh.geometry.attributes.pigment.needsUpdate = true;
            apply();
          },
          applyTestMark: () => {
            stroke();
            for (let i = 0; i < rest.length; i += 3) {
              const x = rest[i] / EXPERIMENT_UNIT;
              const y = activeProfile.floor - rest[i + 1] / EXPERIMENT_UNIT;
              const z = rest[i + 2] / EXPERIMENT_UNIT;
              if ((Math.abs(x - 26) + Math.abs(y - 222) < 4.4 && z > 38) || (Math.abs(y - 533) < 5 && x > 100)) {
                tint(i, 0.95, [33, 125, 137]);
              }
            }
            bodyGeo.attributes.pigment.needsUpdate = true;
            fingersGeo.attributes.pigment.needsUpdate = true;
            apply();
            setInfoText('A marca na bochecha e a faixa no braço acompanham a pose. Desfaça em Pintar.');
          },
          savePly: () => {
            const xyz = ensureCpuPoseSynced();
            const sel: number[] = [];
            for (let i = 0; i < visible.length; i++) {
              const idx = visible[i];
              if (idx < n && isPointVisible(idx)) sel.push(idx);
              else if (idx >= n) {
                const handPt = isArm[idx] === 1;
                if (handPt && !armsHidden) sel.push(idx);
                else if (
                  !handPt &&
                  !(
                    activeProfile.hasOutfitLayers &&
                    !activeProfile.useSoraNative &&
                    (isFemaleUnified
                      ? femaleOutfitCur === 'social' && layerState.boots
                      : !activeProfile.useMaleWardrobeV1 && !activeProfile.useFemaleWardrobeV1 && layerState.boots)
                  )
                ) {
                  sel.push(idx);
                }
              }
            }
            const count = sel.length + features.xyz.length / 3;
            const header = [
              'ply',
              'format binary_little_endian 1.0',
              `element vertex ${count}`,
              'property float x',
              'property float y',
              'property float z',
              'property uchar red',
              'property uchar green',
              'property uchar blue',
              'end_header',
              '',
            ].join('\n');
            const bytes = new DataView(new ArrayBuffer(15 * count));
            for (let i = 0; i < count; i++) {
              for (let k = 0; k < 3; k++) {
                const isBody = i < sel.length;
                const j = (isBody ? sel[i] : i - sel.length) * 3 + k;
                bytes.setFloat32(i * 15 + k * 4, (isBody ? xyz : features.xyz)[j], true);
                bytes.setUint8(i * 15 + 12 + k, (isBody ? rgb : features.colors)[j]);
              }
            }
            const url = URL.createObjectURL(new Blob([header, bytes.buffer]));
            const link = document.createElement('a');
            link.href = url;
            link.download = `${activeProfile.id}-experiment05-pose.ply`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 15000);
          },
          resetAll: () => {
            if (armsHidden) controller.toggleHideArms();
            if (isFemaleUnified) controller.setFemaleOutfit('social');
            else if (activeProfile.hasOutfitLayers) controller.setAllLayers(true);
            if (lines.visible) controller.toggleWire();
            if (clayOn) controller.toggleClay();
            if (!edgesOn) controller.toggleEdges();
            if (helper.visible) controller.toggleBones();
            setRotate(false);
            setBrush(false);
            controller.resetRest();
            focus(false);
          },
          setInkHex: (hex) => {
            inkHex = hex;
            setInkColor(hex);
          },
          setBrushRadiusMm: (mm) => {
            brushRadiusMeters = mm * 0.001;
            setBrushRadius(mm);
          },
        };

        ctrlRef.current = controller;
        rebuildVisibility();
        focus(false);
        apply();
        setLoading(false);

        let pageHidden = document.hidden;
        let prev = 0;
        const onVisibilityChange = () => {
          pageHidden = document.hidden;
          if (!pageHidden) {
            prev = 0;
            dirty = true;
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        renderer.setAnimationLoop((t) => {
          if (!animActive || disposed || pageHidden) return;
          const dt = prev ? Math.min(0.1, (t - prev) * 0.001) : 0;
          if (isTalking) {
            voiceTime += dt;
            if (!isPlaying) apply();
          }
          if (isPlaying) {
            if (currentAction === 'idle') {
              animateIdle(Math.max(0, t - startMs) * 0.001);
            } else {
              const d = duration();
              currentSeconds = (t - startMs) * rate * 0.001;
              if (
                (currentAction === 'walk' ||
                  currentAction === 'tiptoe' ||
                  currentAction === 'zipper' ||
                  currentAction === 'handsGlb') &&
                currentSeconds >= d
              ) {
                currentSeconds %= d;
                startMs = t - currentSeconds * 1000;
              }
              if (currentAction === 'sit' && ((currentSeconds >= d && rate > 0) || (currentSeconds <= 0 && rate < 0))) {
                currentSeconds = rate > 0 ? d : 0;
                pause();
                setPlayLabel(rate > 0 ? 'Levantar' : 'Sentar');
              }
              currentSeconds = Math.max(0, Math.min(d, currentSeconds));
              apply();
            }
          }
          if (hairWig && dt > 0 && hairWig.tick(dt)) {
            dirty = true;
          }
          if (spinning) {
            camera.position
              .sub(controls.target)
              .applyAxisAngle(camera.up, Math.min(60, t - prev) * 0.00055)
              .add(controls.target);
            controls.update();
          }
          prev = t;
          if (!dirty) return;
          const pointUnit = activeProfile.unit ?? EXPERIMENT_UNIT;
          pointMat.uniforms.scale.value =
            activeProfile.scale * pointUnit * renderer.domElement.height * camera.zoom / (camera.top - camera.bottom);
          if ((edgesOn || clayOn) && !lines.visible) contours.render(clayOn, anime2dOn, Boolean(activeProfile.photoHuman));
          else renderer.render(scene, camera);
          if (helper.visible) {
            renderer.autoClear = false;
            renderer.clearDepth();
            renderer.render(boneOverlayScene, camera);
            renderer.autoClear = true;
          }
          dirty = false;
        });

        cleanupListeners = () => {
          document.removeEventListener('visibilitychange', onVisibilityChange);
          window.removeEventListener('resize', resize);
          controls.removeEventListener('start', onControlsStart);
          controls.removeEventListener('change', onControlsChange);
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
          renderer.domElement.removeEventListener('pointermove', onPointerMove);
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
          renderer.domElement.removeEventListener('pointercancel', onPointerUp);
          renderer.domElement.removeEventListener('lostpointercapture', onPointerUp);
        };
        if (disposed) {
          cleanupListeners();
          cleanupListeners = null;
        }
      } catch (err) {
        if (!disposed) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao montar cena do experimento.');
          setLoading(false);
        }
      }
    })();

    return () => {
      disposed = true;
      animActive = false;
      ctrlRef.current = null;
      if (cleanupListeners) {
        cleanupListeners();
        cleanupListeners = null;
      }
      renderer.setAnimationLoop(null);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      disposables.length = 0;
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [characterId]);

  const btnClass = (active: boolean) =>
    `px-2.5 py-1 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#f2be96] text-[#251e24] border-[#f2be96]'
        : 'bg-[#343540] text-[#fff4e6] border-white/10 hover:bg-[#f2be96]/85 hover:text-[#251e24]'
    }`;

  return (
    <div id="experiments-stage-root" className="fixed inset-0 z-50 bg-[#22222c] text-[#fff4e6] select-none overflow-hidden">
      <div ref={mountRef} className="absolute inset-0" />

      {/* Top Left Header & Character Switcher */}
      <div className="fixed top-3 left-3 z-10 flex flex-col gap-2 max-w-[340px]">
        <div className="flex items-center gap-2 rounded-2xl bg-[#22222ce8] border border-white/12 px-3 py-2 shadow-lg">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-[#343540] hover:bg-[#f2be96] hover:text-[#251e24] border border-white/10 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Showroom</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.16em] text-[#d5b397]">
              Experiments · {profile.study}
            </div>
            <div className="text-sm font-serif text-[#fff4e6] truncate">{profile.name}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-[#22222ce8] border border-white/12 px-2.5 py-2 shadow-lg">
          <button
            type="button"
            onClick={() => setCharacterId('sora')}
            className={btnClass(characterId === 'sora')}
          >
            Sora · Índigo
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('maya')}
            className={btnClass(characterId === 'maya')}
          >
            Maya (Estudo 05)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('kira')}
            className={btnClass(characterId === 'kira')}
          >
            Kira Bob (Novo Teste)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('elf')}
            className={btnClass(characterId === 'elf')}
          >
            Elfa (Folha 1)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('elf2')}
            className={btnClass(characterId === 'elf2')}
          >
            Elfa (Folha 2)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('male1')}
            className={btnClass(characterId === 'male1')}
          >
            Masculino (Folha 1)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('male2')}
            className={btnClass(characterId === 'male2')}
          >
            Masculino (Folha 2)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('female')}
            className={btnClass(characterId === 'female')}
          >
            Aria (Sem Ref.)
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('mecha')}
            className={btnClass(characterId === 'mecha')}
          >
            Mecha Amarelo
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('mecha2')}
            className={btnClass(characterId === 'mecha2')}
          >
            Mecha Tático V2
          </button>
          <button
            type="button"
            onClick={() => setCharacterId('humanTex')}
            className={btnClass(characterId === 'humanTex')}
          >
            Humano (PBR 3D)
          </button>
          {profile.referenceUrl && (
            <button
              type="button"
              onClick={() => setShowRefSheet((v) => !v)}
              className={btnClass(showRefSheet)}
              title="Comparar com a folha de referência"
            >
              {showRefSheet ? <EyeOff className="w-3.5 h-3.5 inline mr-1" /> : <Eye className="w-3.5 h-3.5 inline mr-1" />}
              Ref
            </button>
          )}
        </div>

        {onOpenSpacePainted && (
          <div className="flex flex-col gap-1.5 rounded-2xl bg-[#22222ce8] border border-white/12 px-2.5 py-2 shadow-lg">
            <div className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397] px-0.5">
              Space Painted · Oficinas
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenSpacePainted('mecha-industrial')}
                className={btnClass(false)}
              >
                Oficina · Industrial
              </button>
              <button
                type="button"
                onClick={() => onOpenSpacePainted('mecha-atlas')}
                className={btnClass(false)}
              >
                Oficina · Atlas
              </button>
              <button
                type="button"
                onClick={() => onOpenSpacePainted('masculino')}
                className={btnClass(false)}
              >
                Masculino 2.5.3D
              </button>
              <button
                type="button"
                onClick={() => onOpenSpacePainted('gallery')}
                className={btnClass(false)}
              >
                Galeria 2.5.3D
              </button>
            </div>
          </div>
        )}

        {showRefSheet && profile.referenceUrl && (
          <div className="rounded-2xl bg-[#22222ce8] border border-white/15 p-2 shadow-xl max-w-[230px]">
            <div className="text-[10px] text-[#d5b397] mb-1 truncate">{profile.referenceLabel}</div>
            <img
              src={profile.referenceUrl}
              alt={profile.referenceLabel}
              className="w-full h-auto rounded-lg object-contain bg-[#f5efe6]"
            />
          </div>
        )}
      </div>

      {/* Top Center Camera Focus Navigation */}
      <nav className="fixed top-3 left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-1 flex-wrap justify-center rounded-2xl bg-[#22222ce0] border border-white/10 px-2 py-1.5 shadow-lg">
        <button type="button" onClick={() => ctrlRef.current?.focus(false)} className={btnClass(focusMode === 'whole')}>
          Corpo
        </button>
        <button type="button" onClick={() => ctrlRef.current?.focus(true)} className={btnClass(focusMode === 'face')}>
          {profile.hasTacticalRobotics ? 'Cabeça' : profile.isMecha ? 'Visor' : 'Rosto'}
        </button>
        <button type="button" onClick={() => ctrlRef.current?.toggleHands()} className={btnClass(focusMode === 'hands')}>
          Mãos
        </button>
        {profile.useFemaleWardrobeV2 && (
          <button type="button" onClick={() => ctrlRef.current?.focus(false, 'zipper')} className={btnClass(focusMode === 'zipper')}>
            Zíper
          </button>
        )}
        <button type="button" onClick={() => ctrlRef.current?.focus(false, 'feet')} className={btnClass(focusMode === 'feet')}>
          Pés
        </button>
        <div className="w-px h-4 bg-white/15 mx-0.5" />
        <button type="button" onClick={() => ctrlRef.current?.setViewDeg(0)} className={btnClass(activeDeg === 0)}>
          Frente
        </button>
        <button type="button" onClick={() => ctrlRef.current?.setViewDeg(40)} className={btnClass(activeDeg === 40)}>
          ¾
        </button>
        <button type="button" onClick={() => ctrlRef.current?.setViewDeg(90)} className={btnClass(activeDeg === 90)}>
          Perfil
        </button>
        <button type="button" onClick={() => ctrlRef.current?.setViewDeg(180)} className={btnClass(activeDeg === 180)}>
          Costas
        </button>
        <button type="button" onClick={() => ctrlRef.current?.setTopView()} className={btnClass(activeDeg === 'top')}>
          Topo
        </button>
        <button type="button" onClick={() => ctrlRef.current?.toggleSpin()} className={btnClass(spin)}>
          Girar
        </button>
      </nav>

      {/* Right Compact Expression & Inspection Panel */}
      <aside className="fixed right-3 top-16 z-10 w-[198px] max-h-[calc(100dvh-145px)] overflow-y-auto rounded-2xl bg-[#343540f0] border border-white/12 p-3 shadow-xl space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-[0.16em] text-[#d5b397]">Expressão</span>
          {pointCount > 0 && (
            <span className="text-[10px] font-mono text-[#dbcbbb]/75">
              {(pointCount / 1000).toFixed(0)}k pts
            </span>
          )}
        </div>

        {(profile.isMecha
          ? ([
              [profile.hasTacticalRobotics ? 'Virar a cabeça' : 'Girar torso', 'head', -45, 45],
              ['Erguer braços', 'raise', -15, 135],
              ['Dobrar cotovelos', 'bend', 0, 120],
              ['Girar braço', 'armTwist', -60, 60],
              [profile.hasTacticalRobotics ? 'Girar antebraço' : 'Girar pulso', 'forearmTwist', -85, 85],
            ] as const)
          : ([
              ['Olhar', 'gaze', -100, 100],
              ['Piscar', 'blink', 0, 100],
              ['Abrir a boca', 'open', 0, 100],
              ['Sorrir', 'smile', 0, 100],
              ['Virar a cabeça', 'head', -35, 35],
              ['Erguer braços', 'raise', -15, 150],
              ['Dobrar cotovelos', 'bend', 0, 135],
              ['Girar braço', 'armTwist', -75, 90],
              ['Girar antebraço', 'forearmTwist', -85, 95],
              ['Ponta dos pés', 'tiptoe', 0, 100],
              ['Dedos do pé', 'toeCurl', -35, 45],
              ...((profile.maxLegAdduction ?? 0) > 0 ? ([['Fechar pernas', 'closeLegs', 0, 100]] as const) : []),
            ] as const)
        ).map(([label, key, min, max]) => (
          <label key={key} className="block space-y-0.5 text-[11px] text-[#fff4e6]">
            <div className="flex justify-between">
              <span>{label}</span>
              <span className="font-mono text-[#d5b397]">{sliders[key]}</span>
            </div>
            <input
              type="range"
              min={min}
              max={max}
              value={sliders[key]}
              onChange={(e) => {
                const next = { ...sliders, [key]: Number(e.target.value) };
                ctrlRef.current?.updateSliders(next);
              }}
              className="w-full accent-[#efb18d] cursor-pointer"
            />
          </label>
        ))}

        {profile.hasOutfitLayers && profile.supportsFemaleOutfitSwitch ? (
          <div className="border-t border-white/10 pt-1.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397]">Outfit</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['Completo', 'social'],
                  ['Casual', 'casual'],
                  ['Manequim', 'mannequin'],
                ] as const
              ).map(([label, mode]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => ctrlRef.current?.setFemaleOutfit(mode)}
                  className={btnClass(femaleOutfit === mode)}
                >
                  {label}
                </button>
              ))}
            </div>

            {femaleOutfit !== 'mannequin' && (
              <>
                <div className="flex flex-wrap gap-1">
                  {(femaleOutfit === 'social'
                    ? ([
                        ['Top', 'shirt'],
                        ['Jaqueta', 'blazer'],
                        ['Saia', 'skort'],
                        ['Botas', 'boots'],
                      ] as const)
                    : ([
                        ['Regata', 'shirt'],
                        ['Shorts', 'skort'],
                      ] as const)
                  ).map(([label, key]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => ctrlRef.current?.toggleLayer(key)}
                      className={btnClass(layers[key])}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {femaleOutfit === 'social' && layers.blazer && (
                  <label className="block space-y-0.5 text-[11px] text-[#fff4e6] pt-0.5">
                    <div className="flex justify-between">
                      <span>Zíper jaqueta</span>
                      <span className="font-mono text-[#d5b397]">{sliders.zipOpen}%</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Zíper jaqueta"
                      min={0}
                      max={100}
                      value={sliders.zipOpen}
                      onChange={(e) => {
                        const next = { ...sliders, zipOpen: Number(e.target.value) };
                        ctrlRef.current?.updateSliders(next);
                      }}
                      className="w-full accent-[#efb18d] cursor-pointer"
                    />
                  </label>
                )}
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => ctrlRef.current?.toggleIsolateClothes()}
                    disabled={
                      femaleOutfit === 'social'
                        ? !layers.shirt && !layers.blazer && !layers.skort && !layers.boots
                        : !layers.shirt && !layers.skort
                    }
                    className={`${btnClass(isolateClothes)} disabled:opacity-40`}
                  >
                    Isolar roupa
                  </button>
                  <button
                    type="button"
                    onClick={() => ctrlRef.current?.exportClothesGlb()}
                    disabled={
                      femaleOutfit === 'social'
                        ? !layers.shirt && !layers.blazer && !layers.skort && !layers.boots
                        : !layers.shirt && !layers.skort
                    }
                    className={`${btnClass(false)} inline-flex items-center gap-1 disabled:opacity-40`}
                    title="Baixar malhas de roupa visíveis em GLB"
                  >
                    <Download className="w-3 h-3" />
                    Roupa GLB
                  </button>
                </div>
              </>
            )}

            <div className="border-t border-white/10 pt-1.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397]">Cabelo 3D</span>
                <button
                  type="button"
                  onClick={() => ctrlRef.current?.toggleHairFlow()}
                  disabled={hairMode === 'off' || hairMode === 'cap'}
                  className={`text-[10px] cursor-pointer disabled:opacity-40 ${hairFlow ? 'text-[#f2be96]' : 'text-[#dbcbbb]/60'}`}
                >
                  {hairFlow ? 'Movimento ON' : 'Movimento OFF'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['Completo', 'full'],
                    ['Curto', 'short'],
                    ['Touca', 'cap'],
                    ['Off', 'off'],
                  ] as const
                ).map(([label, mode]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => ctrlRef.current?.setHairMode(mode)}
                    className={btnClass(hairMode === mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => ctrlRef.current?.toggleIsolateHair()}
                  disabled={hairMode === 'off'}
                  className={`${btnClass(isolateHair)} disabled:opacity-40`}
                >
                  Isolar cabelo
                </button>
                <button
                  type="button"
                  onClick={() => ctrlRef.current?.exportHairGlb()}
                  disabled={hairMode === 'off'}
                  className={`${btnClass(false)} inline-flex items-center gap-1 disabled:opacity-40`}
                  title="Baixar peruca 3D em GLB"
                >
                  <Download className="w-3 h-3" />
                  Cabelo GLB
                </button>
              </div>
            </div>
          </div>
        ) : profile.hasOutfitLayers && (
          <div className="border-t border-white/10 pt-1.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397]">
                {profile.useSoraNative
                  ? 'Camadas · Sora'
                  : profile.useMeshWardrobeV2 || profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2
                    ? 'Guarda-roupa V2'
                    : 'Camadas 3D'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const anyOn =
                    profile.useSoraNative
                      ? layers.shirt || layers.skort || hairMode !== 'off'
                      : profile.useMaleWardrobeV1 || profile.useFemaleWardrobeV1 || profile.photoHuman
                        ? layers.shirt || layers.skort
                        : profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2
                          ? layers.shirt || layers.blazer || layers.skort || layers.boots || hairMode !== 'off'
                          : Object.values(layers).some(Boolean);
                  ctrlRef.current?.setAllLayers(!anyOn);
                }}
                className="text-[10px] text-[#f2be96] hover:underline cursor-pointer"
              >
                {(profile.useSoraNative
                  ? layers.shirt || layers.skort || hairMode !== 'off'
                  : profile.useMaleWardrobeV1 || profile.useFemaleWardrobeV1 || profile.photoHuman
                    ? layers.shirt || layers.skort
                    : profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2
                      ? layers.shirt || layers.blazer || layers.skort || layers.boots || hairMode !== 'off'
                      : Object.values(layers).some(Boolean))
                  ? 'Manequim'
                  : 'Completa'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(profile.useSoraNative
                ? ([
                    ['Regata', 'shirt'],
                    ['Shorts', 'skort'],
                  ] as const)
                : profile.photoHuman
                ? ([
                    ['Top', 'shirt'],
                    ['Shorts', 'skort'],
                  ] as const)
                : profile.useMaleWardrobeV1
                  ? ([
                      ['Regata', 'shirt'],
                      ['Bermuda', 'skort'],
                    ] as const)
                  : profile.useFemaleWardrobeV1
                    ? ([
                        ['Regata', 'shirt'],
                        ['Shorts', 'skort'],
                      ] as const)
                    : profile.useMaleWardrobeV2
                      ? ([
                          ['Camiseta', 'shirt'],
                          ['Blazer', 'blazer'],
                          ['Calça', 'skort'],
                          ['Sapatênis', 'boots'],
                        ] as const)
                      : profile.useFemaleWardrobeV2
                        ? ([
                            ['Top', 'shirt'],
                            ['Jaqueta', 'blazer'],
                            ['Saia', 'skort'],
                            ['Botas', 'boots'],
                          ] as const)
                        : ([
                            ...(!profile.useMeshWardrobeV2 ? ([['Cabelo', 'hair']] as const) : []),
                            ['Camiseta', 'shirt'],
                            ['Shorts-Saia', 'skort'],
                            ['Bracelete', 'bracelet'],
                            ['Botas', 'boots'],
                          ] as const)
              ).map(([label, key]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => ctrlRef.current?.toggleLayer(key)}
                  className={btnClass(layers[key])}
                >
                  {label}
                </button>
              ))}
              {(profile.useMaleWardrobeV1 || profile.useFemaleWardrobeV1 || profile.photoHuman) && (
                <button
                  type="button"
                  onClick={() => ctrlRef.current?.toggleIsolateClothes()}
                  disabled={!layers.shirt && !layers.skort}
                  className={`${btnClass(isolateClothes)} disabled:opacity-40`}
                >
                  Isolar roupa
                </button>
              )}
            </div>

            {(profile.useMeshWardrobeV2 || profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2 || profile.useSoraNative) && (
              <>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => ctrlRef.current?.toggleIsolateClothes()}
                    disabled={
                      profile.useSoraNative
                        ? !layers.shirt && !layers.skort
                        : !layers.shirt &&
                          !layers.skort &&
                          !layers.boots &&
                          !(profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2 ? layers.blazer : layers.bracelet)
                    }
                    className={`${btnClass(isolateClothes)} disabled:opacity-40`}
                  >
                    Isolar roupa
                  </button>
                  <button
                    type="button"
                    onClick={() => ctrlRef.current?.exportClothesGlb()}
                    disabled={
                      profile.useSoraNative
                        ? !layers.shirt && !layers.skort
                        : !layers.shirt &&
                          !layers.skort &&
                          !layers.boots &&
                          !(profile.useMaleWardrobeV2 || profile.useFemaleWardrobeV2 ? layers.blazer : layers.bracelet)
                    }
                    className={`${btnClass(false)} inline-flex items-center gap-1 disabled:opacity-40`}
                    title="Baixar malhas de roupa visíveis em GLB"
                  >
                    <Download className="w-3 h-3" />
                    Roupa GLB
                  </button>
                </div>

                <div className="border-t border-white/10 pt-1.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397]">Cabelo 3D</span>
                    <button
                      type="button"
                      onClick={() => ctrlRef.current?.toggleHairFlow()}
                      disabled={hairMode === 'off' || hairMode === 'cap'}
                      className={`text-[10px] cursor-pointer disabled:opacity-40 ${hairFlow ? 'text-[#f2be96]' : 'text-[#dbcbbb]/60'}`}
                    >
                      {hairFlow ? 'Movimento ON' : 'Movimento OFF'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['Completo', 'full'],
                        ['Curto', 'short'],
                        ['Touca', 'cap'],
                        ['Off', 'off'],
                      ] as const
                    ).map(([label, mode]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => ctrlRef.current?.setHairMode(mode)}
                        className={btnClass(hairMode === mode)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => ctrlRef.current?.toggleIsolateHair()}
                      disabled={hairMode === 'off'}
                      className={`${btnClass(isolateHair)} disabled:opacity-40`}
                    >
                      Isolar cabelo
                    </button>
                    <button
                      type="button"
                      onClick={() => ctrlRef.current?.exportHairGlb()}
                      disabled={hairMode === 'off'}
                      className={`${btnClass(false)} inline-flex items-center gap-1 disabled:opacity-40`}
                      title="Baixar peruca 3D em GLB"
                    >
                      <Download className="w-3 h-3" />
                      Cabelo GLB
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-1 pt-1">
          <button type="button" onClick={() => ctrlRef.current?.toggleTalk()} className={btnClass(talking)}>
            Animar fala
          </button>
          <button type="button" onClick={() => ctrlRef.current?.setNeutralFace()} className={btnClass(false)}>
            Neutro
          </button>
          <button type="button" onClick={() => ctrlRef.current?.toggleHideArms()} className={btnClass(hiddenArms)}>
            Ocultar braços
          </button>
          <button type="button" onClick={() => ctrlRef.current?.resetAll()} className={btnClass(false)}>
            <RotateCcw className="w-3 h-3 inline mr-1" />
            Início
          </button>
        </div>

        <div className="border-t border-white/10 pt-1.5 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => ctrlRef.current?.toggleAnime2d()}
            className={btnClass(anime2d && showEdges && !clay)}
            title="Acabamento 2D anime (cel-shading + sombra projetada + linha colorida)"
          >
            Anime 2D
          </button>
          <button type="button" onClick={() => ctrlRef.current?.toggleEdges()} className={btnClass(showEdges)}>
            Contorno
          </button>
          <button type="button" onClick={() => ctrlRef.current?.toggleClay()} className={btnClass(clay)}>
            Relevo
          </button>
          <button type="button" onClick={() => ctrlRef.current?.toggleWire()} className={btnClass(wire)}>
            Malha facial
          </button>
          <button type="button" onClick={() => ctrlRef.current?.toggleBones()} className={btnClass(showBones)}>
            Ossos
          </button>
          <button
            type="button"
            onClick={() => ctrlRef.current?.toggleAnimeFps()}
            className={btnClass(animeFps)}
            title="Alternar cadência estilo anime (12 fps / on 2s)"
          >
            Anime 12fps
          </button>
          <button type="button" onClick={() => ctrlRef.current?.togglePaint()} className={btnClass(paintOn)}>
            Pintar
          </button>
        </div>

        {paintOn && (
          <div className="rounded-xl bg-[#22222c] p-2 space-y-1.5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px]">Cor</span>
              <input
                type="color"
                aria-label="Cor"
                value={inkColor}
                onChange={(e) => ctrlRef.current?.setInkHex(e.target.value)}
                className="w-10 h-6 bg-transparent cursor-pointer"
              />
            </div>
            <label className="block text-[11px]">
              Raio ({brushRadius} mm)
              <input
                type="range"
                min={3}
                max={45}
                value={brushRadius}
                onChange={(e) => ctrlRef.current?.setBrushRadiusMm(Number(e.target.value))}
                className="w-full accent-[#efb18d] cursor-pointer"
              />
            </label>
            <button type="button" onClick={() => ctrlRef.current?.undoPaint()} className={btnClass(false)}>
              Desfazer
            </button>
          </div>
        )}

        <p className="text-[11px] leading-snug text-[#edc2a2] pt-1">{infoText}</p>
      </aside>

      {/* Bottom Action & Transport Dock */}
      <footer className="fixed bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-[#22222ce0] border border-white/12 px-3 py-1.5 shadow-lg max-w-[96vw]">
        <button type="button" onClick={() => ctrlRef.current?.setAction('walk')} className={btnClass(action === 'walk')}>
          Andar
        </button>
        <button type="button" onClick={() => ctrlRef.current?.setAction('tiptoe')} className={btnClass(action === 'tiptoe')}>
          Esticar / Equilíbrio
        </button>
        {profile.useFemaleWardrobeV2 && (
          <button type="button" onClick={() => ctrlRef.current?.setAction('zipper')} className={btnClass(action === 'zipper')}>
            Abrir Zíper
          </button>
        )}
        {(!profile.isMecha || profile.hasTacticalRobotics) && (
          <button type="button" onClick={() => ctrlRef.current?.setAction('handsGlb')} className={btnClass(action === 'handsGlb')}>
            Mãos GLB
          </button>
        )}
        <button type="button" onClick={() => ctrlRef.current?.setAction('sit')} className={btnClass(action === 'sit')}>
          {sitLabel}
        </button>
        {action === 'handsGlb' && (
          <div className="w-full flex flex-wrap items-center justify-center gap-1 pt-1 border-t border-white/10">
            {GLB_HAND_CLIP_LIST.map((clip) => (
              <button
                key={clip.id}
                type="button"
                onClick={() => ctrlRef.current?.setGlbHandClip(clip.id)}
                className={btnClass(glbHandClip === clip.id)}
                title={clip.source}
              >
                {clip.label}
              </button>
            ))}
          </div>
        )}
        {action !== 'idle' && (
          <div className="flex items-center gap-2 bg-[#31303d] px-2.5 py-1 rounded-xl text-xs">
            <input
              type="range"
              aria-label="Tempo da ação"
              min={0}
              max={1000}
              value={Math.round(timeRatio * 1000)}
              onChange={(e) => ctrlRef.current?.scrubTime(Number(e.target.value) / 1000)}
              className="w-28 accent-[#efb18d] cursor-pointer"
            />
            <span className="font-mono tabular-nums min-w-[46px] text-right">{seconds.toFixed(2)} s</span>
          </div>
        )}
        {!hidePlayBtn && (
          <button type="button" onClick={() => ctrlRef.current?.togglePlay()} className={btnClass(playing)}>
            {playLabel}
          </button>
        )}
        <button type="button" onClick={() => ctrlRef.current?.resetRest()} className={btnClass(false)}>
          Repouso
        </button>
        <button type="button" onClick={() => ctrlRef.current?.applyTestMark()} className={btnClass(false)}>
          Testar marca
        </button>
        <button type="button" onClick={() => ctrlRef.current?.savePly()} className={btnClass(false)}>
          Salvar pose PLY
        </button>
      </footer>

      {loading && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#22222cd8] pointer-events-none">
          <div className="rounded-2xl bg-[#343540] border border-white/15 px-5 py-3 text-sm text-[#fff4e6] shadow-xl">
            Carregando nuvem espacial e escultura facial ({profile.name})…
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-md rounded-2xl bg-[#343540] border border-red-400/35 p-4 space-y-3 text-sm">
            <div className="font-semibold text-red-200">Erro no Experiment 05</div>
            <p className="text-xs text-[#dbcbbb]">{errorMsg}</p>
            <button
              type="button"
              onClick={onClose ?? (() => setErrorMsg(null))}
              className={btnClass(false)}
            >
              {onClose ? 'Voltar ao Showroom' : 'Fechar aviso'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
