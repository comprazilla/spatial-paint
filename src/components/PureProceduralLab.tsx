import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Grid2x2,
  Hand,
  Pause,
  Play,
  Shirt,
  Smile,
  X,
} from 'lucide-react';
import { createProceduralHumanMaterials, type ProceduralHumanMaterials } from '../engine/pureProcedural/materials';
import {
  createPastedLegacyCharacter,
  type PastedLegacyCharacter,
} from '../engine/pureProcedural/pastedLegacyCharacter';
import {
  createUnifiedProceduralCharacter,
  PROCEDURAL_PROFILES,
  type ProceduralActionId,
  type ProceduralHandPresetId,
  type ProceduralProfileId,
  type UnifiedProceduralCharacter,
} from '../engine/pureProcedural/unifiedProceduralCharacter';

export interface PureProceduralLabProps {
  open: boolean;
  onClose: () => void;
}

type CompareMode = 'sideBySide' | 'legacyOnly' | 'unifiedOnly';
type CameraPreset = 'front' | 'profile' | 'face' | 'hand';
type DockTab = 'compare' | 'face' | 'hands';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(0, 0, 0, 0.52)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export const PureProceduralLab: React.FC<PureProceduralLabProps> = ({ open, onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [compareMode, setCompareMode] = useState<CompareMode>('sideBySide');
  const [profileId, setProfileId] = useState<ProceduralProfileId>('human');
  const [action, setAction] = useState<ProceduralActionId>('walk');
  const [paused, setPaused] = useState(false);
  const [clothesVisible, setClothesVisible] = useState(true);
  const [wireframe, setWireframe] = useState(false);

  const [mouthOpen, setMouthOpen] = useState(0.0);
  const [smile, setSmile] = useState(0.25);
  const [autoBlink, setAutoBlink] = useState(true);
  const [manualBlink, setManualBlink] = useState(0.0);
  const [lookX, setLookX] = useState(0.0);
  const [lookY, setLookY] = useState(0.0);
  const [handPreset, setHandPreset] = useState<ProceduralHandPresetId>('relaxed');
  const [fingerCurl, setFingerCurl] = useState(0.0);

  const [dockTab, setDockTab] = useState<DockTab>('compare');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [stats, setStats] = useState({ vertices: 0, triangles: 0, pivots: 49 });

  const stateRef = useRef({
    compareMode,
    profileId,
    action,
    paused,
    clothesVisible,
    wireframe,
    mouthOpen,
    smile,
    autoBlink,
    manualBlink,
    lookX,
    lookY,
    handPreset,
    fingerCurl,
  });

  stateRef.current = {
    compareMode,
    profileId,
    action,
    paused,
    clothesVisible,
    wireframe,
    mouthOpen,
    smile,
    autoBlink,
    manualBlink,
    lookX,
    lookY,
    handPreset,
    fingerCurl,
  };

  const camTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(0, 1.32, 3.55),
    target: new THREE.Vector3(0, 0.95, 0),
  });

  const sceneHandlesRef = useRef<{
    scene: THREE.Scene;
    legacyMats: ProceduralHumanMaterials;
    unifiedMats: ProceduralHumanMaterials;
    legacyChar: PastedLegacyCharacter;
    unifiedChar: UnifiedProceduralCharacter;
    shadowL: THREE.Mesh;
    shadowR: THREE.Mesh;
    activeProfile: ProceduralProfileId;
  } | null>(null);

  const applyCameraPreset = useCallback((preset: CameraPreset) => {
    const mode = stateRef.current.compareMode;
    const focusUnifiedX = mode === 'sideBySide' ? 0.56 : 0;
    const prof = PROCEDURAL_PROFILES[stateRef.current.profileId];
    const s = prof.statureScale;

    if (preset === 'front') {
      camTransitionRef.current.pos.set(0, 1.32, mode === 'sideBySide' ? 3.55 : 2.95);
      camTransitionRef.current.target.set(0, 0.95 * s, 0);
    } else if (preset === 'profile') {
      camTransitionRef.current.pos.set(focusUnifiedX + 2.65, 1.25 * s, 0.25);
      camTransitionRef.current.target.set(focusUnifiedX, 0.95 * s, 0);
    } else if (preset === 'face') {
      const headY = (prof.hipY + 0.542 + 0.098 * prof.headScale * 1.02) * s;
      camTransitionRef.current.pos.set(focusUnifiedX + 0.11, headY + 0.02, 0.62);
      camTransitionRef.current.target.set(focusUnifiedX, headY - 0.015, 0.03);
    } else if (preset === 'hand') {
      const handY = (prof.hipY + 0.445 - 0.635 * prof.armScale) * s;
      const handX = focusUnifiedX + (prof.shoulderW + 0.022) * s;
      camTransitionRef.current.pos.set(handX + 0.16, handY + 0.03, 0.34);
      camTransitionRef.current.target.set(handX, handY - 0.01, 0.015);
    }
    camTransitionRef.current.active = true;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1') applyCameraPreset('front');
      else if (e.key === '2') applyCameraPreset('profile');
      else if (e.key === '3') applyCameraPreset('face');
      else if (e.key === '4') applyCameraPreset('hand');
      else if (e.key.toLowerCase() === 'h') setDockCollapsed((v) => !v);
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, applyCameraPreset, onClose]);

  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h || h.activeProfile === profileId) return;
    h.scene.remove(h.unifiedChar.group);
    h.unifiedChar.dispose();

    const next = createUnifiedProceduralCharacter(h.unifiedMats, profileId);
    next.setClothesVisible(stateRef.current.clothesVisible);
    h.unifiedMats.setWireframe(stateRef.current.wireframe);
    h.scene.add(next.group);
    h.unifiedChar = next;
    h.activeProfile = profileId;
    setStats(next.stats);
  }, [profileId]);

  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h) return;
    h.legacyChar.setClothesVisible(clothesVisible);
    h.unifiedChar.setClothesVisible(clothesVisible);
  }, [clothesVisible]);

  useEffect(() => {
    const h = sceneHandlesRef.current;
    if (!h) return;
    h.legacyMats.setWireframe(wireframe);
    h.unifiedMats.setWireframe(wireframe);
  }, [wireframe]);

  useEffect(() => {
    if (!open) return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161b24);
    scene.fog = new THREE.FogExp2(0x161b24, 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 60);
    camera.position.set(0, 1.32, 3.55);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.28;
    controls.maxDistance = 10.0;
    const cancelCamTransition = () => {
      camTransitionRef.current.active = false;
    };
    controls.addEventListener('start', cancelCamTransition);

    const hemi = new THREE.HemisphereLight(0xdbe8ff, 0x222834, 0.95);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff3e2, 2.35);
    key.position.set(2.4, 4.2, 3.4);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    key.shadow.camera.left = -2.2;
    key.shadow.camera.right = 2.2;
    key.shadow.camera.top = 2.6;
    key.shadow.camera.bottom = -0.6;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xbcd8ff, 1.15);
    rim.position.set(-2.2, 3.0, -3.0);
    scene.add(rim);

    const grid = new THREE.GridHelper(8, 16, 0x334155, 0x232c3a);
    grid.position.y = 0.001;
    scene.add(grid);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowL = new THREE.Mesh(shadowGeo, shadowMat);
    shadowL.rotation.x = -Math.PI / 2;
    shadowL.position.set(-0.56, 0.003, 0);
    scene.add(shadowL);

    const shadowR = new THREE.Mesh(shadowGeo, shadowMat);
    shadowR.rotation.x = -Math.PI / 2;
    shadowR.position.set(0.56, 0.003, 0);
    scene.add(shadowR);

    const legacyMats = createProceduralHumanMaterials({ seed: 1337, isSoftwareGl, anisotropy: maxAniso });
    const unifiedMats = createProceduralHumanMaterials({ seed: 1337, isSoftwareGl, anisotropy: maxAniso });

    const legacyChar = createPastedLegacyCharacter(legacyMats, 1337);
    const unifiedChar = createUnifiedProceduralCharacter(unifiedMats, stateRef.current.profileId);

    legacyChar.setClothesVisible(stateRef.current.clothesVisible);
    unifiedChar.setClothesVisible(stateRef.current.clothesVisible);
    legacyMats.setWireframe(stateRef.current.wireframe);
    unifiedMats.setWireframe(stateRef.current.wireframe);

    scene.add(legacyChar.group);
    scene.add(unifiedChar.group);
    setStats(unifiedChar.stats);

    sceneHandlesRef.current = {
      scene,
      legacyMats,
      unifiedMats,
      legacyChar,
      unifiedChar,
      shadowL,
      shadowR,
      activeProfile: stateRef.current.profileId,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let simTime = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const s = stateRef.current;
      const h = sceneHandlesRef.current;

      if (!s.paused) {
        simTime += dt;
      }

      if (h) {
        if (s.compareMode === 'sideBySide') {
          h.legacyChar.group.visible = true;
          h.unifiedChar.group.visible = true;
          h.legacyChar.group.position.set(-0.56, 0, 0);
          h.unifiedChar.group.position.set(0.56, 0, 0);
          h.shadowL.visible = true;
          h.shadowR.visible = true;
          h.shadowL.position.set(-0.56, 0.003, 0);
          h.shadowR.position.set(0.56, 0.003, 0);
        } else if (s.compareMode === 'legacyOnly') {
          h.legacyChar.group.visible = true;
          h.unifiedChar.group.visible = false;
          h.legacyChar.group.position.set(0, 0, 0);
          h.shadowL.visible = true;
          h.shadowR.visible = false;
          h.shadowL.position.set(0, 0.003, 0);
        } else {
          h.legacyChar.group.visible = false;
          h.unifiedChar.group.visible = true;
          h.unifiedChar.group.position.set(0, 0, 0);
          h.shadowL.visible = false;
          h.shadowR.visible = true;
          h.shadowR.position.set(0, 0.003, 0);
        }

        h.legacyMats.update(simTime);
        h.unifiedMats.update(simTime);

        if (h.legacyChar.group.visible) {
          h.legacyChar.updateWalk(simTime, s.action === 'walk', 1.0);
        }
        if (h.unifiedChar.group.visible) {
          h.unifiedChar.update({
            action: s.action,
            time: simTime,
            paused: s.paused,
            speed: 1.0,
            mouthOpen: s.mouthOpen,
            smile: s.smile,
            autoBlink: s.autoBlink,
            manualBlink: s.manualBlink,
            lookX: s.lookX,
            lookY: s.lookY,
            handPreset: s.handPreset,
            fingerCurl: s.fingerCurl,
          });
        }
      }

      const ct = camTransitionRef.current;
      if (ct.active) {
        const lambda = isSoftwareGl ? 32 : 12;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, ct.pos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, ct.pos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, ct.pos.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, ct.target.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, ct.target.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, ct.target.z, lambda, dt);
        if (
          camera.position.distanceTo(ct.pos) < 0.01 &&
          controls.target.distanceTo(ct.target) < 0.01
        ) {
          ct.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', cancelCamTransition);
      controls.dispose();
      const h = sceneHandlesRef.current;
      if (h) {
        h.legacyChar.dispose();
        h.unifiedChar.dispose();
        h.legacyMats.dispose();
        h.unifiedMats.dispose();
      }
      sceneHandlesRef.current = null;
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#161b24] text-slate-100 select-none overflow-hidden">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="fixed top-3 left-3 right-3 z-20 flex items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-col gap-1 rounded-xl bg-[#0e131b]/92 border border-slate-700/70 px-3 py-2 shadow-lg">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-tight text-white">
              Engine Procedural Pura
            </span>
            <span className="text-[10px] font-medium text-slate-400">
              Sem .GLB · Sem SkinnedMesh · Sem Palco
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-300">
            <span>
              Nova Engine: <strong className="text-emerald-300">{stats.vertices.toLocaleString('pt-BR')}v</strong> ·{' '}
              {stats.triangles.toLocaleString('pt-BR')} tris · {stats.pivots} pivôs
            </span>
            {compareMode === 'sideBySide' && (
              <span className="text-slate-400">
                Esq: <strong className="text-amber-300">Original Colado</strong> | Dir:{' '}
                <strong className="text-sky-300">Nova Procedural</strong>
              </span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyCameraPreset('front')}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0e131b]/92 border border-slate-700/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            1 Frente
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset('profile')}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0e131b]/92 border border-slate-700/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            2 Perfil
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset('face')}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0e131b]/92 border border-slate-700/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            3 Rosto
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset('hand')}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0e131b]/92 border border-slate-700/70 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            4 Mão
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Voltar ao Studio"
            className="ml-1 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Fechar
          </button>
        </div>
      </div>

      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[min(900px,95vw)] pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-semibold bg-[#0e131b]/92 border border-slate-700/70 text-slate-300 hover:text-white cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Mostrar Controles (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Ocultar Controles (H)
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full rounded-2xl bg-[#0e131b]/94 border border-slate-700/75 shadow-2xl p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDockTab('compare')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    dockTab === 'compare'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Comparação &amp; Ação
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('face')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    dockTab === 'face'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  Rosto 3D (Boca/Olhos)
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('hands')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    dockTab === 'hands'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  Mãos (5 Dedos)
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaused((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    paused
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  {paused ? 'Retomar' : 'Pausar'}
                </button>
                <button
                  type="button"
                  onClick={() => setClothesVisible((v) => !v)}
                  title="Ocultar/mostrar roupas (útil para ver a cabeça presa dentro da camiseta no Original Colado)"
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    clothesVisible
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Shirt className="w-3 h-3" />
                  Roupas {clothesVisible ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setWireframe((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    wireframe
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Grid2x2 className="w-3 h-3" />
                  Malha
                </button>
              </div>
            </div>

            {dockTab === 'compare' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Exibir:</span>
                  {(
                    [
                      ['sideBySide', 'Lado a Lado'],
                      ['legacyOnly', 'Original Colado'],
                      ['unifiedOnly', 'Nova Procedural'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCompareMode(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        compareMode === id
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Molde Procedural:</span>
                  {(['human', 'anime', 'goblin'] as const).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setProfileId(pid)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        profileId === pid
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {PROCEDURAL_PROFILES[pid].label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Ação:</span>
                  {(
                    [
                      ['walk', 'Andar'],
                      ['idle', 'Parado'],
                      ['sit', 'Sentar'],
                    ] as const
                  ).map(([aid, label]) => (
                    <button
                      key={aid}
                      type="button"
                      onClick={() => setAction(aid)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        action === aid
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {dockTab === 'face' && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-center">
                <label className="flex flex-col gap-1 text-[11px] text-slate-300">
                  <span className="flex justify-between">
                    <span>Abrir Boca 3D</span>
                    <span className="text-sky-300">{Math.round(mouthOpen * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={mouthOpen}
                    onChange={(e) => setMouthOpen(Number(e.target.value))}
                    className="accent-sky-500"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-slate-300">
                  <span className="flex justify-between">
                    <span>Sorriso</span>
                    <span className="text-sky-300">{Math.round(smile * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={smile}
                    onChange={(e) => setSmile(Number(e.target.value))}
                    className="accent-sky-500"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-slate-300">
                  <span className="flex justify-between">
                    <span>Pálpebra 3D</span>
                    <span className="text-sky-300">{Math.round(manualBlink * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={manualBlink}
                    onChange={(e) => setManualBlink(Number(e.target.value))}
                    className="accent-sky-500"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-slate-300">
                  <span className="flex justify-between">
                    <span>Olhar X / Y</span>
                    <span className="text-sky-300">{lookX.toFixed(1)}</span>
                  </span>
                  <div className="flex gap-1">
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={lookX}
                      onChange={(e) => setLookX(Number(e.target.value))}
                      className="w-1/2 accent-sky-500"
                    />
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={lookY}
                      onChange={(e) => setLookY(Number(e.target.value))}
                      className="w-1/2 accent-sky-500"
                    />
                  </div>
                </label>

                <button
                  type="button"
                  onClick={() => setAutoBlink((v) => !v)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    autoBlink
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Piscar Auto {autoBlink ? 'ON' : 'OFF'}
                </button>
              </div>
            )}

            {dockTab === 'hands' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Pose 5 Dedos:</span>
                  {(
                    [
                      ['relaxed', 'Relaxada'],
                      ['open', 'Aberta'],
                      ['fist', 'Punho'],
                      ['point', 'Apontar'],
                      ['peace', 'Paz'],
                    ] as const
                  ).map(([pid, label]) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setHandPreset(pid)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        handPreset === pid
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-300 min-w-[210px]">
                  <span>Fechar Dedos:</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={fingerCurl}
                    onChange={(e) => setFingerCurl(Number(e.target.value))}
                    className="flex-1 accent-sky-500"
                  />
                  <span className="w-8 text-right text-sky-300">
                    {Math.round(fingerCurl * 100)}%
                  </span>
                </label>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
