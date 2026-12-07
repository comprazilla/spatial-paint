import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  buildGenshinCurvedFlowFront3D,
  evaluateDeformedVertex3D,
  getViewModeColor,
  type Genshin3DArticulationPose,
  type GenshinCurvedFlowMesh,
} from '../engine/genshinCurvedFlowFront3D';
import type { Genshin2DLayerId, Genshin2DViewMode } from '../engine/genshin2dPainter';
import genshinFrontImg from '../assets/images/genshin_vpose_palms_back_1796605230548.jpg';
import genshinSideImg from '../assets/images/genshin_vpose_side_1796651268247.jpg';
import genshinBackImg from '../assets/images/genshin_vpose_back_1796651264751.jpg';

export type Hollow3DCameraOrbitPreset =
  | 'front0'
  | 'fatia8_45'
  | 'side90'
  | 'quarterBack135'
  | 'back180';

export type Hollow3DFocusPreset = 'full' | 'face' | 'wig' | 'outfit' | 'hands' | 'feet';

export interface GenshinHollowFront3DViewportProps {
  paintMode: Genshin2DViewMode;
  darkBg: boolean;
  visibleLayers: Record<Genshin2DLayerId, boolean>;
  showRefBackdrop: boolean;
  parkClothesAside: boolean;
  parkHairAside: boolean;
  showFaceLandmarker: boolean;
  explodeAmount: number;
  showWireframe: boolean;
  orbitPreset: Hollow3DCameraOrbitPreset;
  focusPreset: Hollow3DFocusPreset;
  resetSignal: number;
  mouthOpen3D: number;
  smile3D: number;
  blink3D: number;
  fingerCurl3D: number;
  thumbPose3D: number;
  armRaise3D: number;
  onStatsReady?: (stats: { vertices: number; triangles: number; landmarks: number }) => void;
  canvasRefOut?: React.MutableRefObject<HTMLCanvasElement | null>;
}

const FOCUS_TARGETS: Record<
  Hollow3DFocusPreset,
  { targetX?: number; targetY: number; targetZ?: number; distance: number }
> = {
  full: { targetX: 0, targetY: -500, targetZ: 0, distance: 1740 },
  face: { targetX: 0, targetY: 32, targetZ: 30, distance: 255 },
  wig: { targetX: -290, targetY: -245, targetZ: 0, distance: 440 },
  outfit: { targetX: 0, targetY: -275, targetZ: 0, distance: 660 },
  hands: { targetX: 462, targetY: 82, targetZ: -20, distance: 235 },
  feet: { targetX: 0, targetY: -1148, targetZ: 10, distance: 350 },
};

const ORBIT_ANGLES: Record<
  Hollow3DCameraOrbitPreset,
  { azimuthRad: number; polarOffsetRad: number }
> = {
  front0: { azimuthRad: 0, polarOffsetRad: 0 },
  fatia8_45: { azimuthRad: Math.PI / 4, polarOffsetRad: 0.02 },
  side90: { azimuthRad: Math.PI * 0.5, polarOffsetRad: 0.02 },
  quarterBack135: { azimuthRad: (3 * Math.PI) / 4, polarOffsetRad: 0.03 },
  back180: { azimuthRad: Math.PI, polarOffsetRad: 0.02 },
};

interface EyeGazeSlot {
  triIndex: number;
  outSlot: number;
  wireSlot: number;
  ox: number;
  oy: number;
  oz: number;
}

interface CurvedFlowGpuBuffers {
  model: GenshinCurvedFlowMesh;
  posArray: Float32Array;
  normArray: Float32Array;
  colArray: Float32Array;
  wireArray: Float32Array;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  wireAttr: THREE.BufferAttribute;
  geo: THREE.BufferGeometry;
  wireGeo: THREE.BufferGeometry;
  gazeSlots: EyeGazeSlot[];
}

export const GenshinHollowFront3DViewport: React.FC<GenshinHollowFront3DViewportProps> = ({
  paintMode,
  darkBg,
  visibleLayers,
  showRefBackdrop,
  parkClothesAside,
  parkHairAside,
  showFaceLandmarker,
  explodeAmount,
  showWireframe,
  orbitPreset,
  focusPreset,
  resetSignal,
  mouthOpen3D,
  smile3D,
  blink3D,
  fingerCurl3D,
  thumbPose3D,
  armRaise3D,
  onStatsReady,
  canvasRefOut,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const buffersRef = useRef<CurvedFlowGpuBuffers | null>(null);
  const wireRef = useRef<THREE.LineSegments | null>(null);
  const refBackdropGroupRef = useRef<THREE.Group | null>(null);
  const landmarkerGroupRef = useRef<THREE.Group | null>(null);
  const lastPoseRef = useRef<Genshin3DArticulationPose>({
    mouthOpen: 0,
    smile: 0,
    blink: 0,
    fingerCurl: 0,
    thumbPose: 0,
    armRaise: 0,
  });
  const eyeGazeRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const syncCurvedFlowBuffers = (
    buf: CurvedFlowGpuBuffers,
    pose: Genshin3DArticulationPose,
    layers: Record<Genshin2DLayerId, boolean>,
    parkClothes: boolean,
    parkHair: boolean,
    explode: number,
    mode: Genshin2DViewMode
  ): number => {
    const { model, posArray, normArray, colArray, wireArray } = buf;
    const { triangles } = model;
    buf.gazeSlots.length = 0;
    let outCount = 0;
    let wireCount = 0;

    for (let i = 0; i < triangles.length; i++) {
      const tr = triangles[i];
      if (!layers[tr.layer]) continue;
      // O recorte de Cabelo Lateral (`isSideHairCutout`) fica guardado flutuando no ar quando `parkHair` está ativo
      if (tr.isSideHairCutout && !parkHair) continue;
      if (mode === 'lineless' && tr.role === 'outerLine') continue;
      if (mode === 'celFlat' && tr.role !== 'base' && tr.layer !== 'eyes') continue;

      const pa = evaluateDeformedVertex3D(tr.a, pose);
      const pb = evaluateDeformedVertex3D(tr.b, pose);
      const pc = evaluateDeformedVertex3D(tr.c, pose);

      const isClothes = tr.layer === 'cropTop' || tr.layer === 'shorts';
      const isHair = tr.layer === 'frontHair' || tr.layer === 'backHair';
      const useParked = (isClothes && parkClothes) || (isHair && parkHair);

      const ox = useParked ? tr.parkedOffset3D[0] : 0;
      const oy = useParked ? tr.parkedOffset3D[1] : 0;
      const oz = (useParked ? tr.parkedOffset3D[2] : 0) + explode * tr.explodeZ;

      const ax = pa[0] + ox,
        ay = pa[1] + oy,
        az = pa[2] + oz;
      const bx = pb[0] + ox,
        by = pb[1] + oy,
        bz = pb[2] + oz;
      const cx = pc[0] + ox,
        cy = pc[1] + oy,
        cz = pc[2] + oz;

      const e1x = bx - ax,
        e1y = by - ay,
        e1z = bz - az;
      const e2x = cx - ax,
        e2y = cy - ay,
        e2z = cz - az;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      const db = outCount * 9;
      posArray[db] = ax;
      posArray[db + 1] = ay;
      posArray[db + 2] = az;
      posArray[db + 3] = bx;
      posArray[db + 4] = by;
      posArray[db + 5] = bz;
      posArray[db + 6] = cx;
      posArray[db + 7] = cy;
      posArray[db + 8] = cz;

      normArray[db] = nx;
      normArray[db + 1] = ny;
      normArray[db + 2] = nz;
      normArray[db + 3] = nx;
      normArray[db + 4] = ny;
      normArray[db + 5] = nz;
      normArray[db + 6] = nx;
      normArray[db + 7] = ny;
      normArray[db + 8] = nz;

      const [cr, cg, cb] = getViewModeColor(tr.colorLin, nx, ny, nz, mode, tr.role, tr.layer);
      colArray[db] = cr;
      colArray[db + 1] = cg;
      colArray[db + 2] = cb;
      colArray[db + 3] = cr;
      colArray[db + 4] = cg;
      colArray[db + 5] = cb;
      colArray[db + 6] = cr;
      colArray[db + 7] = cg;
      colArray[db + 8] = cb;

      // Emite arestas do wireframe somente para a malha estrutural (`role === 'base'`)
      // deslocando levemente ao longo da normal para aparecer limpo na frente, lado e costas
      let assignedWireSlot = -1;
      if (tr.role === 'base') {
        assignedWireSlot = wireCount;
        const wnx = nx * 0.25;
        const wny = ny * 0.25;
        const wnz = nz * 0.25;
        const wb = wireCount * 18;
        wireArray[wb] = ax + wnx;
        wireArray[wb + 1] = ay + wny;
        wireArray[wb + 2] = az + wnz;
        wireArray[wb + 3] = bx + wnx;
        wireArray[wb + 4] = by + wny;
        wireArray[wb + 5] = bz + wnz;
        wireArray[wb + 6] = bx + wnx;
        wireArray[wb + 7] = by + wny;
        wireArray[wb + 8] = bz + wnz;
        wireArray[wb + 9] = cx + wnx;
        wireArray[wb + 10] = cy + wny;
        wireArray[wb + 11] = cz + wnz;
        wireArray[wb + 12] = cx + wnx;
        wireArray[wb + 13] = cy + wny;
        wireArray[wb + 14] = cz + wnz;
        wireArray[wb + 15] = ax + wnx;
        wireArray[wb + 16] = ay + wny;
        wireArray[wb + 17] = az + wnz;
        wireCount++;
      }

      if (tr.a.eyeGazeWeight || tr.b.eyeGazeWeight || tr.c.eyeGazeWeight) {
        buf.gazeSlots.push({
          triIndex: i,
          outSlot: outCount,
          wireSlot: assignedWireSlot,
          ox,
          oy,
          oz,
        });
      }

      outCount++;
    }

    buf.geo.setDrawRange(0, outCount * 3);
    buf.wireGeo.setDrawRange(0, wireCount * 6);
    buf.posAttr.needsUpdate = true;
    buf.normAttr.needsUpdate = true;
    buf.colAttr.needsUpdate = true;
    buf.wireAttr.needsUpdate = true;
    buf.geo.computeBoundingSphere();
    buf.wireGeo.computeBoundingSphere();

    return outCount;
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    sceneRef.current = scene;

    const initFocus = FOCUS_TARGETS[focusPreset] || FOCUS_TARGETS.full;
    const initOrbit = ORBIT_ANGLES[orbitPreset] || ORBIT_ANGLES.fatia8_45;
    const initPolar = Math.PI * 0.5 - initOrbit.polarOffsetRad;
    const initTx = initFocus.targetX ?? 0;
    const initTy = initFocus.targetY;
    const initTz = initFocus.targetZ ?? 0;
    const camera = new THREE.PerspectiveCamera(28, width / height, 1.0, 8000);
    camera.position.set(
      initTx + initFocus.distance * Math.sin(initPolar) * Math.sin(initOrbit.azimuthRad),
      initTy + initFocus.distance * Math.cos(initPolar),
      initTz + initFocus.distance * Math.sin(initPolar) * Math.cos(initOrbit.azimuthRad)
    );
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    if (canvasRefOut) {
      canvasRefOut.current = renderer.domElement;
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 1.35;
    controls.target.set(initTx, initTy, initTz);
    controls.minDistance = 20;
    controls.maxDistance = 3600;
    controls.update();
    controlsRef.current = controls;

    // 1º PASSO: 3 Planos de Referência Ortográficos no Fundo (Frente 0°, Lateral 90° e Costas 180°)
    // FrontSide garante que cada referência apareça apenas atrás da personagem no seu ângulo correspondente
    const texLoader = new THREE.TextureLoader();
    const refFrontTex = texLoader.load(genshinFrontImg);
    const refSideTex = texLoader.load(genshinSideImg);
    const refBackTex = texLoader.load(genshinBackImg);
    refFrontTex.colorSpace = THREE.SRGBColorSpace;
    refSideTex.colorSpace = THREE.SRGBColorSpace;
    refBackTex.colorSpace = THREE.SRGBColorSpace;

    const refPlaneGeo = new THREE.PlaneGeometry(1200, 1600);
    const refFrontMat = new THREE.MeshBasicMaterial({
      map: refFrontTex,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const refSideMat = new THREE.MeshBasicMaterial({
      map: refSideTex,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const refBackMat = new THREE.MeshBasicMaterial({
      map: refBackTex,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const refBackdropGroup = new THREE.Group();
    const refFrontMesh = new THREE.Mesh(refPlaneGeo, refFrontMat);
    refFrontMesh.position.set(0, -480, -165);
    refFrontMesh.rotation.y = 0;

    const refSideMesh = new THREE.Mesh(refPlaneGeo, refSideMat);
    refSideMesh.position.set(-220, -480, 0);
    refSideMesh.rotation.y = Math.PI * 0.5;

    const refBackMesh = new THREE.Mesh(refPlaneGeo, refBackMat);
    refBackMesh.position.set(0, -480, 165);
    refBackMesh.rotation.y = Math.PI;

    refBackdropGroup.add(refFrontMesh, refSideMesh, refBackMesh);
    refBackdropGroup.visible = showRefBackdrop;
    scene.add(refBackdropGroup);
    refBackdropGroupRef.current = refBackdropGroup;

    const model = buildGenshinCurvedFlowFront3D();
    const maxTris = model.triangles.length;

    const posArray = new Float32Array(maxTris * 9);
    const normArray = new Float32Array(maxTris * 9);
    const colArray = new Float32Array(maxTris * 9);
    const wireArray = new Float32Array(maxTris * 18);

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArray, 3);
    const normAttr = new THREE.BufferAttribute(normArray, 3);
    const colAttr = new THREE.BufferAttribute(colArray, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('color', colAttr);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const wireGeo = new THREE.BufferGeometry();
    const wireAttr = new THREE.BufferAttribute(wireArray, 3);
    wireAttr.setUsage(THREE.DynamicDrawUsage);
    wireGeo.setAttribute('position', wireAttr);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.42,
    });
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    wireLines.frustumCulled = false;
    wireLines.visible = showWireframe;
    scene.add(wireLines);
    wireRef.current = wireLines;

    // 4º PASSO (Overlay do Landmarker Facial 3D): Pontos + Cadeias de Captura Anatômica no Rosto
    const lmGroup = new THREE.Group();
    const segCount = model.landmarkWireSegments3D.length;
    const lmLinePos = new Float32Array(segCount * 6);
    for (let i = 0; i < segCount; i++) {
      const seg = model.landmarkWireSegments3D[i];
      lmLinePos[i * 6] = seg.a[0];
      lmLinePos[i * 6 + 1] = seg.a[1];
      lmLinePos[i * 6 + 2] = seg.a[2];
      lmLinePos[i * 6 + 3] = seg.b[0];
      lmLinePos[i * 6 + 4] = seg.b[1];
      lmLinePos[i * 6 + 5] = seg.b[2];
    }
    const lmLineGeo = new THREE.BufferGeometry();
    lmLineGeo.setAttribute('position', new THREE.BufferAttribute(lmLinePos, 3));
    const lmLineMat = new THREE.LineBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.85,
    });
    lmGroup.add(new THREE.LineSegments(lmLineGeo, lmLineMat));

    const ptCount = model.landmarkPoints3D.length;
    const lmPtPos = new Float32Array(ptCount * 3);
    for (let i = 0; i < ptCount; i++) {
      const pt = model.landmarkPoints3D[i];
      lmPtPos[i * 3] = pt.pos[0];
      lmPtPos[i * 3 + 1] = pt.pos[1];
      lmPtPos[i * 3 + 2] = pt.pos[2] + 0.5;
    }
    const lmPtGeo = new THREE.BufferGeometry();
    lmPtGeo.setAttribute('position', new THREE.BufferAttribute(lmPtPos, 3));
    const lmPtMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 4.5,
      sizeAttenuation: false,
    });
    lmGroup.add(new THREE.Points(lmPtGeo, lmPtMat));
    lmGroup.visible = showFaceLandmarker;
    scene.add(lmGroup);
    landmarkerGroupRef.current = lmGroup;

    const grid = new THREE.GridHelper(960, 16, 0x64748b, 0x94a3b8);
    grid.position.set(0, -1215, 0);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.2;
    scene.add(grid);

    buffersRef.current = {
      model,
      posArray,
      normArray,
      colArray,
      wireArray,
      posAttr,
      normAttr,
      colAttr,
      wireAttr,
      geo,
      wireGeo,
      gazeSlots: [],
    };

    const livePoseScratch: Genshin3DArticulationPose = {
      mouthOpen: 0,
      smile: 0,
      blink: 0,
      fingerCurl: 0,
      thumbPose: 0,
      armRaise: 0,
      eyeLookX: 0,
      eyeLookY: 0,
    };

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();

      // Acompanhamento óptico ao vivo dos olhos anime ("Follow-Me"): olha para a câmera de qualquer ângulo!
      const buf = buffersRef.current;
      if (buf && buf.gazeSlots.length > 0) {
        const dx = camera.position.x;
        const dy = camera.position.y - 30.5;
        const dz = camera.position.z - 42.0;
        const frontBlend = Math.max(0, Math.min(1, (dz + 55) / 145));
        const zRef = Math.max(60, Math.abs(dz));
        const yaw = Math.atan2(dx, zRef);
        const pitch = Math.atan2(dy, Math.hypot(dx, zRef));
        const targetX = Math.tanh(yaw * 1.18) * frontBlend;
        const targetY = Math.tanh(pitch * 1.15) * frontBlend;

        if (
          Math.abs(targetX - eyeGazeRef.current.x) > 0.005 ||
          Math.abs(targetY - eyeGazeRef.current.y) > 0.005
        ) {
          eyeGazeRef.current.x = targetX;
          eyeGazeRef.current.y = targetY;
          const basePose = lastPoseRef.current;
          livePoseScratch.mouthOpen = basePose.mouthOpen;
          livePoseScratch.smile = basePose.smile;
          livePoseScratch.blink = basePose.blink;
          livePoseScratch.fingerCurl = basePose.fingerCurl;
          livePoseScratch.thumbPose = basePose.thumbPose;
          livePoseScratch.armRaise = basePose.armRaise;
          livePoseScratch.eyeLookX = targetX;
          livePoseScratch.eyeLookY = targetY;

          const { triangles } = buf.model;
          let updatedWire = false;
          for (let g = 0; g < buf.gazeSlots.length; g++) {
            const slot = buf.gazeSlots[g];
            const tr = triangles[slot.triIndex];
            const pa = evaluateDeformedVertex3D(tr.a, livePoseScratch);
            const pb = evaluateDeformedVertex3D(tr.b, livePoseScratch);
            const pc = evaluateDeformedVertex3D(tr.c, livePoseScratch);
            const ax = pa[0] + slot.ox,
              ay = pa[1] + slot.oy,
              az = pa[2] + slot.oz;
            const bx = pb[0] + slot.ox,
              by = pb[1] + slot.oy,
              bz = pb[2] + slot.oz;
            const cx = pc[0] + slot.ox,
              cy = pc[1] + slot.oy,
              cz = pc[2] + slot.oz;

            const db = slot.outSlot * 9;
            buf.posArray[db] = ax;
            buf.posArray[db + 1] = ay;
            buf.posArray[db + 2] = az;
            buf.posArray[db + 3] = bx;
            buf.posArray[db + 4] = by;
            buf.posArray[db + 5] = bz;
            buf.posArray[db + 6] = cx;
            buf.posArray[db + 7] = cy;
            buf.posArray[db + 8] = cz;

            if (slot.wireSlot >= 0) {
              const wb = slot.wireSlot * 18;
              buf.wireArray[wb] = ax;
              buf.wireArray[wb + 1] = ay;
              buf.wireArray[wb + 2] = az + 0.25;
              buf.wireArray[wb + 3] = bx;
              buf.wireArray[wb + 4] = by;
              buf.wireArray[wb + 5] = bz + 0.25;
              buf.wireArray[wb + 6] = bx;
              buf.wireArray[wb + 7] = by;
              buf.wireArray[wb + 8] = bz + 0.25;
              buf.wireArray[wb + 9] = cx;
              buf.wireArray[wb + 10] = cy;
              buf.wireArray[wb + 11] = cz + 0.25;
              buf.wireArray[wb + 12] = cx;
              buf.wireArray[wb + 13] = cy;
              buf.wireArray[wb + 14] = cz + 0.25;
              buf.wireArray[wb + 15] = ax;
              buf.wireArray[wb + 16] = ay;
              buf.wireArray[wb + 17] = az + 0.25;
              updatedWire = true;
            }
          }
          buf.posAttr.needsUpdate = true;
          if (updatedWire) buf.wireAttr.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const handleDoubleClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(mesh, false);
      if (hits.length > 0) {
        const hitPt = hits[0].point;
        const viewDir = camera.position.clone().sub(controls.target).normalize();
        const curDist = camera.position.distanceTo(controls.target);
        const nextDist = Math.max(110, Math.min(curDist * 0.55, 340));
        controls.target.copy(hitPt);
        camera.position.copy(hitPt).addScaledVector(viewDir, nextDist);
        controls.update();
      }
    };
    renderer.domElement.addEventListener('dblclick', handleDoubleClick);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('dblclick', handleDoubleClick);
      cancelAnimationFrame(rafId);
      controls.dispose();
      refPlaneGeo.dispose();
      refFrontMat.dispose();
      refSideMat.dispose();
      refBackMat.dispose();
      refFrontTex.dispose();
      refSideTex.dispose();
      refBackTex.dispose();
      lmLineGeo.dispose();
      lmLineMat.dispose();
      lmPtGeo.dispose();
      lmPtMat.dispose();
      geo.dispose();
      mat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const buf = buffersRef.current;
    if (!buf) return;

    const pose: Genshin3DArticulationPose = {
      mouthOpen: mouthOpen3D,
      smile: smile3D,
      blink: blink3D,
      fingerCurl: fingerCurl3D,
      thumbPose: thumbPose3D,
      armRaise: armRaise3D,
      eyeLookX: eyeGazeRef.current.x,
      eyeLookY: eyeGazeRef.current.y,
    };
    lastPoseRef.current = pose;

    const visibleTris = syncCurvedFlowBuffers(
      buf,
      pose,
      visibleLayers,
      parkClothesAside,
      parkHairAside,
      explodeAmount,
      paintMode
    );
    if (onStatsReady) {
      onStatsReady({
        vertices: visibleTris * 3,
        triangles: visibleTris,
        landmarks: buf.model.landmarkPoints3D.length,
      });
    }
  }, [
    mouthOpen3D,
    smile3D,
    blink3D,
    fingerCurl3D,
    thumbPose3D,
    armRaise3D,
    visibleLayers,
    parkClothesAside,
    parkHairAside,
    explodeAmount,
    paintMode,
    onStatsReady,
  ]);

  useEffect(() => {
    if (refBackdropGroupRef.current) {
      refBackdropGroupRef.current.visible = showRefBackdrop;
    }
    if (landmarkerGroupRef.current) {
      landmarkerGroupRef.current.visible = showFaceLandmarker;
    }
  }, [showRefBackdrop, showFaceLandmarker]);

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? 0x0b1220 : 0xf4f0e8);
    }
    if (wireRef.current) {
      wireRef.current.visible = showWireframe;
      const mat = wireRef.current.material as THREE.LineBasicMaterial;
      mat.color.setHex(darkBg ? 0x94a3b8 : 0x0f172a);
      mat.opacity = 0.42;
    }
  }, [darkBg, showWireframe]);

  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const focusSpec =
      focusPreset === 'wig' && !parkHairAside
        ? { targetX: 0, targetY: 48, targetZ: 0, distance: 420 }
        : FOCUS_TARGETS[focusPreset] || FOCUS_TARGETS.full;
    const orbitSpec = ORBIT_ANGLES[orbitPreset] || ORBIT_ANGLES.fatia8_45;

    const dist = focusSpec.distance;
    const az = orbitSpec.azimuthRad;
    const polar = Math.PI * 0.5 - orbitSpec.polarOffsetRad;

    const tx = focusSpec.targetX ?? 0;
    const ty = focusSpec.targetY;
    const tz = focusSpec.targetZ ?? 0;

    const cx = tx + dist * Math.sin(polar) * Math.sin(az);
    const cy = ty + dist * Math.cos(polar);
    const cz = tz + dist * Math.sin(polar) * Math.cos(az);

    controls.target.set(tx, ty, tz);
    camera.position.set(cx, cy, cz);
    controls.update();
  }, [orbitPreset, focusPreset, resetSignal, parkHairAside]);

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
    </div>
  );
};
