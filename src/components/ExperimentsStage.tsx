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
  loadExperimentCloud,
  prepareExperimentHead,
  sampleExperimentAction,
  sculptExperimentFace,
} from '../engine/experimentIdentityEngine';
import { ArrowLeft, Eye, EyeOff, RotateCcw } from 'lucide-react';

interface ExperimentsStageProps {
  onClose: () => void;
  initialCharacter?: ExperimentCharacterId;
}

type DetailView = null | 'hands' | 'feet';

interface SlidersState {
  gaze: number;
  blink: number;
  open: number;
  smile: number;
  head: number;
  raise: number;
  bend: number;
  closeLegs: number;
}

interface OutfitLayersState {
  hair: boolean;
  shirt: boolean;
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
  closeLegs: 0,
};

const ALL_LAYERS_ON: OutfitLayersState = {
  hair: true,
  shirt: true,
  skort: true,
  bracelet: true,
  boots: true,
};

const ALL_LAYERS_OFF: OutfitLayersState = {
  hair: false,
  shirt: false,
  skort: false,
  bracelet: false,
  boots: false,
};

interface EngineController {
  focus: (faceView: boolean, part?: DetailView) => void;
  setViewDeg: (deg: number) => void;
  toggleHands: () => void;
  toggleSpin: () => void;
  setAction: (next: ExperimentAction) => void;
  togglePlay: () => void;
  scrubTime: (ratio01: number) => void;
  resetRest: () => void;
  toggleTalk: () => void;
  setNeutralFace: () => void;
  updateSliders: (next: SlidersState) => void;
  toggleLayer: (key: keyof OutfitLayersState) => void;
  setAllLayers: (on: boolean) => void;
  toggleHideArms: () => void;
  toggleEdges: () => void;
  toggleClay: () => void;
  toggleWire: () => void;
  toggleBones: () => void;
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
  initialCharacter = 'maya',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<EngineController | null>(null);

  const [characterId, setCharacterId] = useState<ExperimentCharacterId>(initialCharacter);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pointCount, setPointCount] = useState(0);
  const [showRefSheet, setShowRefSheet] = useState(false);

  const [focusMode, setFocusMode] = useState<'whole' | 'face' | 'hands' | 'feet'>('whole');
  const [activeDeg, setActiveDeg] = useState<number | null>(0);
  const [spin, setSpin] = useState(false);

  const [action, setAction] = useState<ExperimentAction>('idle');
  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [timeRatio, setTimeRatio] = useState(0);
  const [sitLabel, setSitLabel] = useState<'Sentar' | 'Levantar'>('Sentar');
  const [playLabel, setPlayLabel] = useState<'Animar' | 'Pausar' | 'Continuar' | 'Levantar' | 'Sentar'>('Animar');
  const [hidePlayBtn, setHidePlayBtn] = useState(false);

  const [talking, setTalking] = useState(false);
  const [sliders, setSliders] = useState<SlidersState>(DEFAULT_SLIDERS);
  const [layers, setLayers] = useState<OutfitLayersState>(ALL_LAYERS_ON);
  const [hiddenArms, setHiddenArms] = useState(false);
  const [showEdges, setShowEdges] = useState(true);
  const [clay, setClay] = useState(false);
  const [wire, setWire] = useState(false);
  const [showBones, setShowBones] = useState(false);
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
    setLayers(ALL_LAYERS_ON);
    setHiddenArms(false);
    setShowEdges(true);
    setClay(false);
    setWire(false);
    setShowBones(false);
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
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, preserveDrawingBuffer: false });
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

    const pointMat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 1 } },
      vertexShader: `attribute float diameter; attribute vec3 pigment; uniform float scale; varying vec3 ink;
      void main(){
        ink=pigment;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.8,diameter*scale+0.65);
      }`,
      fragmentShader: `varying vec3 ink;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        if(dot(uv,uv)>.25) discard;
        gl_FragColor=vec4(ink,1.);
      }`,
    });

    const disposables: Array<{ dispose: () => void }> = [pointMat, contours, stageProps];
    let animActive = true;

    (async () => {
      try {
        const activeProfile = EXPERIMENT_PROFILES[characterId];
        const loaded = await loadExperimentCloud(activeProfile);
        if (disposed) return;

        cleanExperimentPalette(loaded.rest, loaded.base, loaded.groups, activeProfile);
        const detail = attachExperimentDetails(loaded.rest, loaded.base, loaded.size, loaded.groups, activeProfile);
        const Z = prepareExperimentHead(detail.rest, detail.base, detail.bones, detail.size, activeProfile);
        const features = sculptExperimentFace(Z, activeProfile);

        const { rest, base, size } = detail;
        const n = detail.start;
        setPointCount(n);

        const xyz = rest.slice();
        const rgb = base.slice();

        const bodyGeo = new THREE.BufferGeometry();
        bodyGeo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
        bodyGeo.setAttribute('pigment', new THREE.BufferAttribute(rgb, 3, true));
        bodyGeo.setAttribute('diameter', new THREE.BufferAttribute(size, 1));
        const bodyPoints = new THREE.Points(bodyGeo, pointMat);
        bodyPoints.frustumCulled = false;
        scene.add(bodyPoints);
        disposables.push(bodyGeo);

        scene.add(features.mesh);
        disposables.push(features.mesh.geometry, features.mesh.material);

        const fingersGeo = new THREE.BufferGeometry();
        fingersGeo.setIndex(detail.extra.indices);
        fingersGeo.setAttribute('position', new THREE.BufferAttribute(xyz.subarray(3 * n), 3));
        fingersGeo.setAttribute('pigment', new THREE.BufferAttribute(rgb.subarray(3 * n), 3, true));
        const extMat = features.mesh.material.clone();
        const extremities = new THREE.Mesh(fingersGeo, extMat);
        extremities.frustumCulled = false;
        scene.add(extremities);
        disposables.push(fingersGeo, extMat);

        const rig = createExperimentMotion(
          rest,
          detail.bones,
          activeProfile.arm,
          activeProfile.leg,
          activeProfile.maxLegAdduction ?? 0
        );
        scene.add(rig.bones[0]);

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

        for (const [tag, a, b] of detail.bones) {
          if (/^(Braços|Dedo)/.test(tag) || tag === 'Roupa · Camiseta · mangas' || tag === 'Roupa · Bracelete') {
            isArm.fill(1, a, b);
          }
          if (activeProfile.hasOutfitLayers) {
            if (tag === 'Cabelo') layerTag.fill(1, a, b);
            else if (tag === 'Roupa · Camiseta' || tag === 'Roupa · Camiseta · mangas') layerTag.fill(2, a, b);
            else if (tag === 'Roupa · Shorts' || tag === 'Roupa · Saia') layerTag.fill(3, a, b);
            else if (tag === 'Roupa · Bracelete') layerTag.fill(4, a, b);
            else if (tag === 'Roupa · Botas') layerTag.fill(5, a, b);
            else if (tag === 'Tronco' || tag === 'Flancos' || tag === 'Costas') {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 332 && y < 498) underMask[i] |= 1;
                if (y > 514 && y < 658) underMask[i] |= 2;
              }
            } else if (tag.startsWith('Braços')) {
              for (let i = a; i < b; i++) {
                const gx = Math.abs(rest[3 * i]) / EXPERIMENT_UNIT;
                const gy = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                const uy = armAngle ? armPy + (gx - armPx) * armSa + (gy - armPy) * armCa : gy;
                if (uy < 382) underMask[i] |= 1;
              }
            } else if (tag.startsWith('Pernas')) {
              for (let i = a; i < b; i++) {
                const y = activeProfile.floor - rest[3 * i + 1] / EXPERIMENT_UNIT;
                if (y > 514 && y < 658) underMask[i] |= 2;
                if (y > 988) underMask[i] |= 4;
              }
            }
          }
        }

        const baseBodyPoints = visible.filter((i) => i < n);
        const allTipsSource = Array.from(fingersGeo.index!.array as ArrayLike<number>);
        const layerState: OutfitLayersState = { ...ALL_LAYERS_ON };

        const isPointVisible = (idx: number): boolean => {
          if (armsHidden && isArm[idx]) return false;
          if (!activeProfile.hasOutfitLayers) return true;
          const lt = layerTag[idx];
          if (lt === 1) return layerState.hair;
          if (lt === 2) return layerState.shirt;
          if (lt === 3) return layerState.skort;
          if (lt === 4) return layerState.bracelet;
          if (lt === 5) return layerState.boots;
          const um = underMask[idx];
          if ((um & 1) && layerState.shirt) return false;
          if ((um & 2) && layerState.skort) return false;
          if ((um & 4) && layerState.boots) return false;
          return true;
        };

        const rebuildVisibility = () => {
          const pts: number[] = [];
          for (let k = 0; k < baseBodyPoints.length; k++) {
            const idx = baseBodyPoints[k];
            if (isPointVisible(idx)) pts.push(idx);
          }
          bodyGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(pts), 1));

          const hideBareFeet = Boolean(activeProfile.hasOutfitLayers && layerState.boots);
          const tips: number[] = [];
          for (let k = 0; k < allTipsSource.length; k += 3) {
            const a = allTipsSource[k];
            const handTri = isArm[n + a] === 1;
            if (handTri && armsHidden) continue;
            if (!handTri && hideBareFeet) continue;
            tips.push(a, allTipsSource[k + 1], allTipsSource[k + 2]);
          }
          fingersGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(tips), 1));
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
        lines.frustumCulled = false;
        lines.visible = false;
        scene.add(lines);
        disposables.push(wireGeo, wireMat);

        features.mesh.material.polygonOffset = true;
        features.mesh.material.polygonOffsetFactor = 1;
        features.mesh.material.polygonOffsetUnits = 1;

        const helper = new THREE.SkeletonHelper(rig.bones[0]);
        const helperMat = helper.material as THREE.LineBasicMaterial;
        helperMat.depthTest = false;
        helper.renderOrder = 10;
        helper.visible = false;
        scene.add(helper);
        disposables.push(helper);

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
        let clayOn = false;
        let isTalking = false;
        let voiceTime = 0;
        let inkHex = '#b14456';
        let brushRadiusMeters = 0.014;
        const history: Array<Map<number, Uint8Array | null>> = [];
        const facePaint = new Map<number, Uint8Array>();

        const defaultClose = activeProfile.defaultCloseLegs ?? 0;
        const state = { blink: 0, gaze: 0, open: 0, smile: 0, head: 0, raise: 0, bend: 0, closeLegs: defaultClose };
        const pivot = rig.bones[3].getWorldPosition(new THREE.Vector3());
        const tracked = new THREE.Vector3();
        const duration = () => (currentAction === 'walk' ? EXPERIMENT_PERIOD * 4 : 2);

        const factor = (k: keyof SlidersState) => (k === 'head' || k === 'raise' || k === 'bend' ? Math.PI / 180 : 0.01);

        function detailCenter() {
          if (detailView === 'hands') {
            const part = detail.extra.parts.find((p) => p.side === handSide && p.name === 'palma')!;
            const i = 3 * (n + part.start + Math.floor((part.end - part.start) / 2) + 8);
            return new THREE.Vector3(xyz[i], xyz[i + 1], xyz[i + 2]);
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

        function apply() {
          const movement = sampleExperimentAction(currentAction, currentSeconds, activeProfile.arm);
          stageProps.setAction(currentAction);
          const effectiveClose =
            (activeProfile.maxLegAdduction ?? 0) > 0 && currentAction !== 'idle'
              ? Math.max(state.closeLegs, 0.92)
              : state.closeLegs;
          rig.pose({ ...state, closeLegs: effectiveClose }, rest, xyz, movement);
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
            track(movement.travel - movement.back * 0.5, 0);
          }

          setSeconds(currentSeconds);
          setTimeRatio(duration() > 0 ? currentSeconds / duration() : 0);
          const sitOut = currentAction === 'sit' && currentSeconds >= 2;
          setSitLabel(sitOut ? 'Levantar' : 'Sentar');
          setHidePlayBtn(currentAction === 'sit' && !isPlaying && (currentSeconds >= 2 || currentSeconds <= 0));

          const poseState = isTalking
            ? {
                ...state,
                open: 0.07 + 0.89 * Math.pow(Math.sin(voiceTime * 10), 2) * (0.61 + 0.39 * Math.pow(Math.cos(voiceTime * 3), 2)),
                blink: Math.max(0, 1 - Math.abs((voiceTime % 3.1) - 2.45) / 0.14),
              }
            : state;
          features.update(poseState, rig.head);
          for (const [i, c] of facePaint) features.colors.set(c, i);
          bodyGeo.attributes.position.needsUpdate = true;
          bodyGeo.attributes.pigment.needsUpdate = true;
          features.mesh.geometry.attributes.pigment.needsUpdate = true;
          fingersGeo.attributes.position.needsUpdate = true;
          fingersGeo.attributes.pigment.needsUpdate = true;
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
              ? Math.max(0.138, 0.128 / aspect)
              : detailView === 'feet'
                ? Math.max(0.205, 0.24 / aspect)
                : face
                  ? Math.max(0.215, 0.165 / aspect)
                  : Math.max(1.04, 0.46 / aspect);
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
          controls.target.set(0, face ? 1.543 : 0.84, 0);
          if (detailView) controls.target.copy(tracked.copy(detailCenter()));
          const up = detailView === 'feet' ? 2.75 : detailView === 'hands' ? (currentAction === 'sit' && currentSeconds > 1 ? 5 : 0.38) : 0;
          camera.position.copy(controls.target).add(new THREE.Vector3(4 * Math.sin(a), up, 4 * Math.cos(a)));
          camera.zoom = 1;
          controls.update();
          resize();
          apply();
          setActiveDeg(deg);
        }

        function focus(faceView: boolean, part: DetailView = null) {
          detailView = part;
          face = faceView;
          setFocusMode(part ?? (faceView ? 'face' : 'whole'));
          view(part === 'hands' ? (currentAction === 'sit' && currentSeconds > 1 ? 12 : 180) : part === 'feet' ? 24 : 0);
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
          fingersGeo.boundingSphere = null;
          features.mesh.geometry.boundingSphere = null;
          const hit = ray.intersectObjects([features.mesh, extremities], false)[0];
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
          apply();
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
          const az = controls.getAzimuthalAngle();
          const match = [0, 40, 90, 180].find((deg) => Math.cos(az - (deg * Math.PI) / 180) > 0.999) ?? null;
          setActiveDeg(match);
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
            closeLegs: Math.round(state.closeLegs / factor('closeLegs')),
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
          syncSliderInputsFromState();
          apply();
        };

        const controller: EngineController = {
          focus,
          setViewDeg: (deg) => {
            setRotate(false);
            view(deg);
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
            currentAction = next;
            setAction(next);
            rate = reverse ? -1 : 1;
            currentSeconds = reverse ? 2 : 0;
            setRotate(false);
            if (!reverse) {
              state.raise = 0;
              state.bend = 0;
              syncSliderInputsFromState();
              focus(false);
              view(67);
            }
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
            state.closeLegs = next.closeLegs * factor('closeLegs');
            apply();
          },
          toggleLayer: (key) => {
            layerState[key] = !layerState[key];
            setLayers({ ...layerState });
            rebuildVisibility();
            dirty = true;
          },
          setAllLayers: (on) => {
            Object.assign(layerState, on ? ALL_LAYERS_ON : ALL_LAYERS_OFF);
            setLayers({ ...layerState });
            rebuildVisibility();
            dirty = true;
          },
          toggleHideArms: () => {
            armsHidden = !armsHidden;
            setHiddenArms(armsHidden);
            rebuildVisibility();
            dirty = true;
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
            helper.visible = !helper.visible;
            setShowBones(helper.visible);
            dirty = true;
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
            apply();
            setInfoText('A marca na bochecha e a faixa no braço acompanham a pose. Desfaça em Pintar.');
          },
          savePly: () => {
            const sel: number[] = [];
            for (let i = 0; i < visible.length; i++) {
              const idx = visible[i];
              if (idx < n && isPointVisible(idx)) sel.push(idx);
              else if (idx >= n) {
                const handPt = isArm[idx] === 1;
                if (handPt && !armsHidden) sel.push(idx);
                else if (!handPt && !(activeProfile.hasOutfitLayers && layerState.boots)) sel.push(idx);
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
            if (activeProfile.hasOutfitLayers) controller.setAllLayers(true);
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

        let prev = 0;
        renderer.setAnimationLoop((t) => {
          if (!animActive || disposed) return;
          if (isTalking) {
            voiceTime += Math.min(0.1, (t - prev) * 0.001);
            if (!isPlaying) apply();
          }
          if (isPlaying) {
            if (currentAction === 'idle') {
              animateIdle(Math.max(0, t - startMs) * 0.001);
            } else {
              const d = duration();
              currentSeconds = (t - startMs) * rate * 0.001;
              if (currentAction === 'walk' && currentSeconds >= d) {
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
          if (spinning) {
            camera.position
              .sub(controls.target)
              .applyAxisAngle(camera.up, Math.min(60, t - prev) * 0.00055)
              .add(controls.target);
            controls.update();
          }
          prev = t;
          if (!dirty) return;
          pointMat.uniforms.scale.value =
            activeProfile.scale * EXPERIMENT_UNIT * renderer.domElement.height * camera.zoom / (camera.top - camera.bottom);
          if ((edgesOn || clayOn) && !lines.visible) contours.render(clayOn);
          else renderer.render(scene, camera);
          dirty = false;
        });

        return () => {
          window.removeEventListener('resize', resize);
          controls.removeEventListener('start', onControlsStart);
          controls.removeEventListener('change', onControlsChange);
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
          renderer.domElement.removeEventListener('pointermove', onPointerMove);
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
          renderer.domElement.removeEventListener('pointercancel', onPointerUp);
          renderer.domElement.removeEventListener('lostpointercapture', onPointerUp);
        };
      } catch (err) {
        if (!disposed) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao montar cena do experimento.');
          setLoading(false);
        }
        return undefined;
      }
    })();

    return () => {
      disposed = true;
      animActive = false;
      ctrlRef.current = null;
      renderer.setAnimationLoop(null);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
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
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-[#343540] hover:bg-[#f2be96] hover:text-[#251e24] border border-white/10 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Showroom</span>
          </button>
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
            onClick={() => setShowRefSheet((v) => !v)}
            className={btnClass(showRefSheet)}
            title="Comparar com a folha de referência"
          >
            {showRefSheet ? <EyeOff className="w-3.5 h-3.5 inline mr-1" /> : <Eye className="w-3.5 h-3.5 inline mr-1" />}
            Ref
          </button>
        </div>

        {showRefSheet && (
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
          Rosto
        </button>
        <button type="button" onClick={() => ctrlRef.current?.toggleHands()} className={btnClass(focusMode === 'hands')}>
          Mãos
        </button>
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

        {(
          [
            ['Olhar', 'gaze', -100, 100],
            ['Piscar', 'blink', 0, 100],
            ['Abrir a boca', 'open', 0, 100],
            ['Sorrir', 'smile', 0, 100],
            ['Virar a cabeça', 'head', -35, 35],
            ['Erguer braços', 'raise', -15, 66],
            ['Dobrar cotovelos', 'bend', 0, 105],
            ...((profile.maxLegAdduction ?? 0) > 0 ? ([['Fechar pernas', 'closeLegs', 0, 100]] as const) : []),
          ] as const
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

        {profile.hasOutfitLayers && (
          <div className="border-t border-white/10 pt-1.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.14em] text-[#d5b397]">Camadas 3D</span>
              <button
                type="button"
                onClick={() => {
                  const anyOn = Object.values(layers).some(Boolean);
                  ctrlRef.current?.setAllLayers(!anyOn);
                }}
                className="text-[10px] text-[#f2be96] hover:underline cursor-pointer"
              >
                {Object.values(layers).some(Boolean) ? 'Manequim' : 'Completa'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['Cabelo', 'hair'],
                  ['Camiseta', 'shirt'],
                  ['Shorts-Saia', 'skort'],
                  ['Bracelete', 'bracelet'],
                  ['Botas', 'boots'],
                ] as const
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
        <button type="button" onClick={() => ctrlRef.current?.setAction('sit')} className={btnClass(action === 'sit')}>
          {sitLabel}
        </button>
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
            <button type="button" onClick={onClose} className={btnClass(false)}>
              Voltar ao Showroom
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
