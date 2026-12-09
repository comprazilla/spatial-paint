import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Activity,
  Bone,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileText,
  FlipHorizontal2,
  Grid,
  Hand,
  Image as ImageIcon,
  Layers,
  MessageCircle,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Scissors,
  Sliders,
  Smile,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildProceduralHead,
  DEFAULT_HEAD_PARAMS,
  HEAD_BUILD_STEPS,
  type HeadZone,
  type ProceduralHeadParams,
  type ProceduralHeadResult,
} from '../engine/proceduralHeadEngine';
import {
  buildAnimeFaceFinish,
  computeAnimeSkinVertexColor,
  type AnimeFaceFinishBundle,
} from '../engine/proceduralAnimeFaceFinish';
import {
  DEFAULT_MAGE_OUTFIT_LAYER,
  MAGE_OUTFIT_PALETTES,
  type MagePartName,
} from '../engine/mageOutfitLayer';
import {
  createProceduralMageOutfitContext,
  stepProceduralMageOutfitCloth,
  updateProceduralMageOutfit,
  type ProceduralMageOutfitContext,
} from '../engine/proceduralMageOutfitAdapter';
import { createLinenWeaveTexture } from '../engine/renderer3d';
import {
  buildProceduralShoulderHairRest,
  createProceduralHairContext,
  DEFAULT_PROCEDURAL_HAIR_STATE,
  PROCEDURAL_HAIR_PALETTES,
  stepProceduralShoulderHair,
  triggerHairUnfluffBounce,
  type ProceduralHairColorId,
  type ProceduralHairContext,
  type ProceduralHairState,
} from '../engine/proceduralShoulderHair';
import {
  CASUAL_HOODY_REF_URLS,
  DEFAULT_WAVE_NODE_STATE,
  applyHeadPivotRotation,
  applyPivotTransformToObject,
  buildHeadPivotDeformCache,
  buildVolumetricGrid3DGeometry,
  evaluateWaveNodes,
  extractSkeletonFromProceduralHead,
  syncSkeletonOverlayGPU,
  type AnimationFpsMode,
  type EvaluatedWaveNodes,
  type HeadPivotDeformCache,
  type SkeletonRigSnapshot,
  type WaveNodeGraphState,
} from '../engine/miniStudioRigAndNodes';
import {
  packProceduralCharacterToJSON,
} from '../engine/proceduralCharacterExporter';
import {
  SPATIAL_BUILD_STEPS,
  SPATIAL_EXPRESSION_PRESETS,
  SPATIAL_FACE_REF_URL,
  SPATIAL_BODY_PRESETS,
  DEFAULT_SPATIAL_FACE_POSE,
  DEFAULT_SPATIAL_BODY_POSE,
  buildSpatialPaintedHead,
  createDefaultSpatialFaceLandmarks,
  createPortraitSamplerFromImage,
  applySpatialFaceExpression,
  applySpatialBodyAndHandPose,
  type SpatialBodyPoseState,
  type SpatialBodyPresetId,
  type SpatialLandmark2D,
  type SpatialPortraitSampler,
  type SpatialRebuildMode,
  type SpatialViewKey,
  type SpatialPaintedMeshRigBuffers,
} from '../engine/spatialFacePaintEngine';
import { MiniStudioTracingPanel } from './MiniStudioTracingPanel';
import {
  MAYA_DEFAULT_PARAMS,
  MAYA_RUIVA_PROMPT_TEXT,
  buildMayaFaceFinish,
  buildMayaHeadAndBody,
  buildMayaRedheadHair,
  buildMayaUrbanOutfit,
  computeMayaSkinVertexColor,
  createMayaEmeraldEyeTexture,
  stepMayaRedheadHair,
  type MayaHairMeshData,
} from '../engine/mayaRedheadMotor0';
import type {
  FaceExpressionId,
  FacePoseState,
  MageOutfitColorId,
  MageOutfitLayerState,
  MeshShell,
} from '../engine/types';

const LEGACY_GRAY_SIDE_PLUMB_U = 0.51;
const LEGACY_GRAY_FIG_HEIGHT = 482;
const LEGACY_GRAY_FIG_BOT_Y = -426;
const LEGACY_GRAY_FIG_TOP_Y = 56;

interface ProceduralHeadMiniStudioProps {
  open: boolean;
  onClose: () => void;
  onSavedToMainStudio?: (savedId: string, openInMainStudio?: boolean) => void;
}

type CharacterProfileId = 'mayaRuiva' | 'magaAstral' | 'urbanExplorer';
type ShadingMode = 'anime' | 'clay' | 'zones' | 'normals';
type RefPlaneMode = 'cage3d' | 'side' | 'off';
type DockTab = 'steps' | 'sculpt' | 'display' | 'hair' | 'rig';
type WigViewMode = 'isolated' | 'guideHead' | 'character';

const ZONE_HEX: Record<HeadZone, number> = {
  profile: 0xf97316,
  eyeLoop: 0x38bdf8,
  eyeCavity: 0x6366f1,
  nose: 0xfacc15,
  mouthLoop: 0xf43f5e,
  cheekJaw: 0x34d399,
  cranium: 0xa78bfa,
  ear: 0xfb923c,
  neck: 0x94a3b8,
  shoulder: 0x2dd4bf,
  chest: 0xfb7185,
  back: 0x818cf8,
  waist: 0xfbbf24,
  pelvis: 0xec4899,
  thigh: 0x38bdf8,
  calf: 0x10b981,
  foot: 0xf59e0b,
  upperArm: 0x22d3ee,
  elbow: 0xfb7185,
  forearm: 0x60a5fa,
  hand: 0xfbbf24,
};

const ZONE_SURFACE_RGB: Record<HeadZone, [number, number, number]> = {
  profile: [0.96, 0.84, 0.76],
  eyeLoop: [0.58, 0.84, 0.96],
  eyeCavity: [0.32, 0.38, 0.62],
  nose: [0.98, 0.88, 0.54],
  mouthLoop: [0.96, 0.56, 0.64],
  cheekJaw: [0.56, 0.86, 0.72],
  cranium: [0.74, 0.64, 0.94],
  ear: [0.96, 0.72, 0.52],
  neck: [0.68, 0.74, 0.82],
  shoulder: [0.54, 0.86, 0.82],
  chest: [0.96, 0.72, 0.76],
  back: [0.66, 0.72, 0.94],
  waist: [0.94, 0.82, 0.56],
  pelvis: [0.95, 0.68, 0.80],
  thigh: [0.62, 0.82, 0.95],
  calf: [0.58, 0.88, 0.76],
  foot: [0.95, 0.80, 0.56],
  upperArm: [0.58, 0.86, 0.92],
  elbow: [0.95, 0.66, 0.74],
  forearm: [0.64, 0.80, 0.96],
  hand: [0.96, 0.84, 0.60],
};

// Reusable scratch objects allocated outside render loop (zero per-frame GC)
const _tmpTargetPos = new THREE.Vector3();
const _tmpCamPos = new THREE.Vector3();
const _tmpOutfitColor = new THREE.Color();
const _tmpPreviewMatrix = new THREE.Matrix4();
const _tmpPreviewColor = new THREE.Color();

interface MageGpuPart {
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  geo: THREE.BufferGeometry;
  innerGeo: THREE.BufferGeometry | null;
  wireGeo: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  innerMesh: THREE.Mesh | null;
  outlineMesh: THREE.Mesh | null;
  wireLines: THREE.LineSegments;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const str = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|software|mesa|basic render/i.test(str);
  } catch {
    return false;
  }
}

function buildHeadBufferGeometry(
  head: ProceduralHeadResult,
  shading: ShadingMode,
  blushStrength: number,
  bustOnly = false,
  mirrorHalfHighlight = false,
  skinColorFn: (
    x: number,
    y: number,
    z: number,
    zone: HeadZone,
    head: ProceduralHeadResult,
    blushStrength: number
  ) => [number, number, number] = computeAnimeSkinVertexColor
): { mainGeom: THREE.BufferGeometry; outlineGeom: THREE.BufferGeometry } {
  const V = head.verts.length;
  const smoothNx = new Float32Array(V);
  const smoothNy = new Float32Array(V);
  const smoothNz = new Float32Array(V);

  for (let fi = 0; fi < head.tris.length; fi++) {
    const [a, b, c] = head.tris[fi];
    const va = head.verts[a];
    const vb = head.verts[b];
    const vc = head.verts[c];
    const e1x = vb.x - va.x;
    const e1y = vb.y - va.y;
    const e1z = vb.z - va.z;
    const e2x = vc.x - va.x;
    const e2y = vc.y - va.y;
    const e2z = vc.z - va.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    smoothNx[a] += nx;
    smoothNy[a] += ny;
    smoothNz[a] += nz;
    smoothNx[b] += nx;
    smoothNy[b] += ny;
    smoothNz[b] += nz;
    smoothNx[c] += nx;
    smoothNy[c] += ny;
    smoothNz[c] += nz;
  }
  for (let i = 0; i < V; i++) {
    const l = Math.hypot(smoothNx[i], smoothNy[i], smoothNz[i]) || 1;
    smoothNx[i] /= l;
    smoothNy[i] /= l;
    smoothNz[i] /= l;
  }

  const triCount = head.tris.length;
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  const outlinePositions = new Float32Array(triCount * 9);

  // In Anime Final mode, use 100% smooth normals for silky anime skin; in Clay/Zones blend 22% flat plane breaks
  const flatBlend = shading === 'anime' ? 0.0 : 0.22;
  const smoothBlend = 1.0 - flatBlend;

  for (let fi = 0; fi < triCount; fi++) {
    const [a, b, c] = head.tris[fi];
    const zone = head.triZones[fi];
    const va = head.verts[a];
    const vb = head.verts[b];
    const vc = head.verts[c];
    if (
      bustOnly &&
      (va.y < -81.5 ||
        vb.y < -81.5 ||
        vc.y < -81.5 ||
        zone === 'upperArm' ||
        zone === 'elbow' ||
        zone === 'forearm' ||
        zone === 'hand')
    )
      continue;

    const e1x = vb.x - va.x;
    const e1y = vb.y - va.y;
    const e1z = vb.z - va.z;
    const e2x = vc.x - va.x;
    const e2y = vc.y - va.y;
    const e2z = vc.z - va.z;
    let fnx = e1y * e2z - e1z * e2y;
    let fny = e1z * e2x - e1x * e2z;
    let fnz = e1x * e2y - e1y * e2x;
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    fnx /= fl;
    fny /= fl;
    fnz /= fl;

    const ids = [a, b, c];
    const vs = [va, vb, vc];
    const base = fi * 9;
    // Skip eye cavity & mouth seam extrusion so outline never bleeds over eyes/lips
    const outlineExpand = zone === 'eyeCavity' || zone === 'mouthLoop' ? 0.0 : 0.44;

    for (let k = 0; k < 3; k++) {
      const vi = ids[k];
      const vt = vs[k];
      positions[base + k * 3] = vt.x;
      positions[base + k * 3 + 1] = vt.y;
      positions[base + k * 3 + 2] = vt.z;

      outlinePositions[base + k * 3] = vt.x + smoothNx[vi] * outlineExpand;
      outlinePositions[base + k * 3 + 1] = vt.y + smoothNy[vi] * outlineExpand;
      outlinePositions[base + k * 3 + 2] = vt.z + smoothNz[vi] * outlineExpand;

      let nx = smoothNx[vi] * smoothBlend + fnx * flatBlend;
      let ny = smoothNy[vi] * smoothBlend + fny * flatBlend;
      let nz = smoothNz[vi] * smoothBlend + fnz * flatBlend;
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals[base + k * 3] = nx / nl;
      normals[base + k * 3 + 1] = ny / nl;
      normals[base + k * 3 + 2] = nz / nl;

      let rgb: [number, number, number];
      if (shading === 'anime') {
        rgb = skinColorFn(vt.x, vt.y, vt.z, zone, head, blushStrength);
      } else if (shading === 'zones') {
        rgb = ZONE_SURFACE_RGB[zone];
      } else {
        rgb = zone === 'eyeCavity' ? [0.64, 0.56, 0.60] : [0.95, 0.85, 0.79];
      }
      if (mirrorHalfHighlight && vt.x < -0.15) {
        rgb = [
          rgb[0] * 0.48 + 0.32 * 0.52,
          rgb[1] * 0.48 + 0.68 * 0.52,
          rgb[2] * 0.48 + 0.96 * 0.52,
        ];
      }
      colors[base + k * 3] = rgb[0];
      colors[base + k * 3 + 1] = rgb[1];
      colors[base + k * 3 + 2] = rgb[2];
    }
  }

  const mainGeom = new THREE.BufferGeometry();
  mainGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  mainGeom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  mainGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const outlineGeom = new THREE.BufferGeometry();
  outlineGeom.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));

  return { mainGeom, outlineGeom };
}

function buildWireframeGeometry(head: ProceduralHeadResult, bustOnly = false): THREE.BufferGeometry {
  const edgeSet = new Set<string>();
  const pts: number[] = [];
  for (let fi = 0; fi < head.tris.length; fi++) {
    const [a, b, c] = head.tris[fi];
    if (bustOnly) {
      const zone = head.triZones[fi];
      const va = head.verts[a];
      const vb = head.verts[b];
      const vc = head.verts[c];
      if (
        va.y < -81.5 ||
        vb.y < -81.5 ||
        vc.y < -81.5 ||
        zone === 'upperArm' ||
        zone === 'elbow' ||
        zone === 'forearm' ||
        zone === 'hand'
      )
        continue;
    }
    const pairs: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeSet.has(k)) continue;
      edgeSet.add(k);
      const vu = head.verts[u];
      const vv = head.verts[v];
      pts.push(vu.x, vu.y, vu.z, vv.x, vv.y, vv.z);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geom;
}

/**
 * Generates a crisp 512x512 studio anime golden-amber eye texture mapped to Three.js SphereGeometry
 * (front pole at u=0.5, v=0.5 when rotated -PI/2 around Y).
 */
function createGoldenAnimeEyeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Pure luminous sclera
    ctx.fillStyle = '#fdfcff';
    ctx.fillRect(0, 0, w, h);

    // Soft upper-eyelid lavender cast shadow across top of sclera
    const upperGrad = ctx.createLinearGradient(0, h * 0.16, 0, h * 0.45);
    upperGrad.addColorStop(0, 'rgba(98, 80, 144, 0.36)');
    upperGrad.addColorStop(0.65, 'rgba(116, 98, 158, 0.14)');
    upperGrad.addColorStop(1, 'rgba(116, 98, 158, 0)');
    ctx.fillStyle = upperGrad;
    ctx.fillRect(0, 0, w, h * 0.48);

    // Expressive tall oval anime iris centered slightly high so upper rim tucks under upper lash!
    const cx = w * 0.5;
    const cy = h * 0.475;
    const rx = w * 0.118;
    const ry = h * 0.255;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);

    // Outer deep astral plum limbal ring
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1044';
    ctx.fill();

    // Vertical burnt-amber -> glowing golden-yellow anime iris gradient
    const irisGrad = ctx.createLinearGradient(0, -0.92, 0, 0.92);
    irisGrad.addColorStop(0.0, '#4c1836');
    irisGrad.addColorStop(0.24, '#9a3412');
    irisGrad.addColorStop(0.54, '#ea580c');
    irisGrad.addColorStop(0.76, '#f59e0b');
    irisGrad.addColorStop(0.94, '#fde047');
    irisGrad.addColorStop(1.0, '#fef08a');
    ctx.beginPath();
    ctx.arc(0, 0, 0.87, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Subtle radial anime crystalline rays inside iris
    ctx.strokeStyle = 'rgba(255, 245, 196, 0.28)';
    ctx.lineWidth = 0.04;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 0.36, Math.sin(ang) * 0.36);
      ctx.lineTo(Math.cos(ang) * 0.82, Math.sin(ang) * 0.82);
      ctx.stroke();
    }

    // Luminous lower golden crescent glow (Maga Astral sparkle!)
    const crescentGrad = ctx.createRadialGradient(0, 0.42, 0.06, 0, 0.36, 0.56);
    crescentGrad.addColorStop(0, 'rgba(255, 252, 204, 0.92)');
    crescentGrad.addColorStop(0.55, 'rgba(253, 224, 71, 0.52)');
    crescentGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.beginPath();
    ctx.arc(0, 0.36, 0.56, 0, Math.PI * 2);
    ctx.fillStyle = crescentGrad;
    ctx.fill();

    // Deep plum-indigo pupil
    ctx.beginPath();
    ctx.ellipse(0, -0.04, 0.39, 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#200e34';
    ctx.fill();

    // Crisp upper-left primary anime catchlight + lower-right starlight sparkle
    ctx.beginPath();
    ctx.ellipse(-0.36, -0.34, 0.25, 0.22, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0.32, 0.32, 0.13, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-0.18, 0.42, 0.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.fill();

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Semi-realistic warm hazel/chestnut eyeball texture tailored to the
 * 3-view Urban Explorer reference (close_rosto_sem_capuz).
 */
function createUrbanRealisticEyeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Natural ivory sclera with subtle upper eyelid shadow
    const scleraGrad = ctx.createLinearGradient(0, 0, 0, 256);
    scleraGrad.addColorStop(0, '#c8c3be');
    scleraGrad.addColorStop(0.24, '#e6e2dc');
    scleraGrad.addColorStop(0.55, '#f4f1ec');
    scleraGrad.addColorStop(1, '#ded9d2');
    ctx.fillStyle = scleraGrad;
    ctx.fillRect(0, 0, 512, 256);

    const cx = 256;
    const cy = 128;
    const ir = 42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.92, 1.0);

    // Subtle limbal outer shadow
    ctx.beginPath();
    ctx.arc(0, 0, ir * 1.07, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(38, 28, 24, 0.45)';
    ctx.fill();

    // Rich chestnut-hazel iris base
    const irisGrad = ctx.createRadialGradient(0, 4, ir * 0.16, 0, 0, ir);
    irisGrad.addColorStop(0, '#2a1810');
    irisGrad.addColorStop(0.38, '#5c3822');
    irisGrad.addColorStop(0.72, '#8b5e3c');
    irisGrad.addColorStop(0.92, '#4a2e1d');
    irisGrad.addColorStop(1, '#1e1410');
    ctx.beginPath();
    ctx.arc(0, 0, ir, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Fine radial iris fibers
    ctx.strokeStyle = 'rgba(182, 134, 86, 0.24)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * ir * 0.34, Math.sin(a) * ir * 0.34);
      ctx.lineTo(Math.cos(a) * ir * 0.88, Math.sin(a) * ir * 0.88);
      ctx.stroke();
    }

    // Soft upper eyelid cast shadow across top of iris
    const topShad = ctx.createLinearGradient(0, -ir, 0, ir * 0.1);
    topShad.addColorStop(0, 'rgba(14, 10, 12, 0.62)');
    topShad.addColorStop(1, 'rgba(14, 10, 12, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, ir, 0, Math.PI * 2);
    ctx.fillStyle = topShad;
    ctx.fill();

    // Crisp pupil
    ctx.beginPath();
    ctx.arc(0, -1, ir * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#0e0a0c';
    ctx.fill();

    // Natural studio catchlights
    ctx.beginPath();
    ctx.ellipse(-ir * 0.28, -ir * 0.26, ir * 0.18, ir * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ir * 0.24, ir * 0.24, ir * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 248, 238, 0.62)';
    ctx.fill();

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function exportHeadToOBJ(
  head: ProceduralHeadResult,
  finish: AnimeFaceFinishBundle | null
): void {
  const lines: string[] = [
    '# Procedural Stylized Anime Head (100% From Scratch — Anatomical Edge Loops)',
    `# Vertices: ${head.verts.length} | Triangles: ${head.tris.length} | Non-Manifold: ${head.audit.nonManifoldEdges}`,
    'o ProceduralAstralHead',
  ];
  for (const v of head.verts) {
    lines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
  }
  for (const [a, b, c] of head.tris) {
    lines.push(`f ${a + 1} ${b + 1} ${c + 1}`);
  }
  let vOffset = head.verts.length;
  if (finish) {
    for (const part of finish.parts) {
      lines.push(`o AnimeFinish_${part.id}`);
      const pos = part.positions;
      const triCount = Math.floor(pos.length / 9);
      for (let i = 0; i < pos.length; i += 3) {
        lines.push(`v ${pos[i].toFixed(4)} ${pos[i + 1].toFixed(4)} ${pos[i + 2].toFixed(4)}`);
      }
      for (let t = 0; t < triCount; t++) {
        const i0 = vOffset + t * 3 + 1;
        lines.push(`f ${i0} ${i0 + 1} ${i0 + 2}`);
      }
      vOffset += triCount * 3;
    }
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `corpo_base_procedural_passo${head.audit.step}_${head.audit.fullVerts}v.obj`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const MAX_BUILD_STEP = HEAD_BUILD_STEPS.length;
const MAX_PREVIEW_STEP = SPATIAL_BUILD_STEPS.length;

const SLIDER_SPECS: Array<{
  key: keyof ProceduralHeadParams;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'leftArmRaise', label: 'Braço Esq. ↑', min: -0.52, max: 1, step: 0.02 },
  { key: 'rightArmRaise', label: 'Braço Dir. ↑', min: -0.52, max: 1, step: 0.02 },
  { key: 'leftElbowBend', label: 'Cotovelo Esq.', min: 0, max: 1, step: 0.02 },
  { key: 'rightElbowBend', label: 'Cotovelo Dir.', min: 0, max: 1, step: 0.02 },
  { key: 'armLength', label: 'Comp. Braços', min: 0, max: 1, step: 0.02 },
  { key: 'shoulderWidth', label: 'Largura Ombros', min: 0, max: 1, step: 0.02 },
  { key: 'hipWidth', label: 'Largura Quadril', min: 0, max: 1, step: 0.02 },
  { key: 'legLength', label: 'Altura Pernas', min: 0, max: 1, step: 0.02 },
  { key: 'thighFullness', label: 'Volume Coxas', min: 0, max: 1, step: 0.02 },
  { key: 'bustSize', label: 'Volume Busto', min: 0, max: 1, step: 0.02 },
  { key: 'waistSlim', label: 'Afinar Cintura', min: 0, max: 1, step: 0.02 },
  { key: 'smile', label: 'Sorriso Boca', min: -0.4, max: 1, step: 0.02 },
  { key: 'browAngle', label: 'Sobrancelhas', min: -1, max: 1, step: 0.04 },
  { key: 'lashIntensity', label: 'Cílios & Delineado', min: 0, max: 1, step: 0.02 },
  { key: 'blushStrength', label: 'Blush & Pele', min: 0, max: 1, step: 0.02 },
  { key: 'chinSharpness', label: 'Queixo em V', min: 0, max: 1, step: 0.02 },
  { key: 'chinLength', label: 'Altura Queixo', min: -1, max: 1, step: 0.04 },
  { key: 'cheekWidth', label: 'Bochecha', min: 0, max: 1, step: 0.02 },
  { key: 'eyeSize', label: 'Tamanho Olhos', min: 0, max: 1, step: 0.02 },
  { key: 'eyeDepth', label: 'Profundidade Órbita', min: 0, max: 1, step: 0.02 },
  { key: 'eyeTilt', label: 'Inclinação Olhos', min: -1, max: 1, step: 0.04 },
  { key: 'noseProjection', label: 'Projeção Nariz', min: 0, max: 1, step: 0.02 },
  { key: 'templeFlatness', label: 'Têmpora Plana', min: 0, max: 1, step: 0.02 },
];

type ArmPosePresetId = 'apose' | 'dual' | 'tpose' | 'palmaAlto';

const ARM_POSE_PRESETS: Array<{
  id: ArmPosePresetId;
  label: string;
  patch: Pick<
    ProceduralHeadParams,
    'leftArmRaise' | 'rightArmRaise' | 'leftElbowBend' | 'rightElbowBend'
  >;
}> = [
  {
    id: 'apose',
    label: 'A-Pose Ref',
    patch: {
      leftArmRaise: -0.45,
      rightArmRaise: -0.45,
      leftElbowBend: 0.05,
      rightElbowBend: 0.05,
    },
  },
  {
    id: 'dual',
    label: '1 Lado + 1 Alto',
    patch: {
      leftArmRaise: 0.0,
      rightArmRaise: 0.85,
      leftElbowBend: 0.06,
      rightElbowBend: 0.24,
    },
  },
  {
    id: 'tpose',
    label: 'Pose T Simétrica',
    patch: {
      leftArmRaise: 0.0,
      rightArmRaise: 0.0,
      leftElbowBend: 0.06,
      rightElbowBend: 0.06,
    },
  },
  {
    id: 'palmaAlto',
    label: 'Palma Alto',
    patch: {
      leftArmRaise: 0.9,
      rightArmRaise: 0.9,
      leftElbowBend: 0.74,
      rightElbowBend: 0.74,
    },
  },
];

export const ProceduralHeadMiniStudio: React.FC<ProceduralHeadMiniStudioProps> = ({
  open,
  onClose,
  onSavedToMainStudio,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Active Character Profile: 100% From-Scratch Motor 0 — Maya (Aventureira Urbana Ruiva)
  const [characterProfile, setCharacterProfile] = useState<CharacterProfileId>('mayaRuiva');
  const [step, setStep] = useState<number>(MAX_BUILD_STEP);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [params, setParams] = useState<ProceduralHeadParams>(() => ({
    ...MAYA_DEFAULT_PARAMS,
  }));
  const [showMayaOutfit, setShowMayaOutfit] = useState<boolean>(true);
  const [showPromptModal, setShowPromptModal] = useState<boolean>(false);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [shading, setShading] = useState<ShadingMode>('anime');
  const [showAnimeFinish, setShowAnimeFinish] = useState<boolean>(true);
  const [showOutline, setShowOutline] = useState<boolean>(true);
  const [showWire, setShowWire] = useState<boolean>(false);
  const [showGuides, setShowGuides] = useState<boolean>(false);
  const [showEyes, setShowEyes] = useState<boolean>(true);
  const [refMode, setRefMode] = useState<RefPlaneMode>('off');
  const [refOpacity, setRefOpacity] = useState<number>(0.78);
  const [mageOutfit, setMageOutfit] = useState<MageOutfitLayerState>(() => ({
    ...DEFAULT_MAGE_OUTFIT_LAYER,
    enabled: false,
  }));
  const mageOutfitRef = useRef<MageOutfitLayerState>(mageOutfit);
  mageOutfitRef.current = mageOutfit;
  const [hairState, setHairState] = useState<ProceduralHairState>(() => ({
    ...DEFAULT_PROCEDURAL_HAIR_STATE,
    enabled: true,
    color: 'astral',
    motionAmount: 0.55,
    style: 'shoulder',
  }));
  const hairStateRef = useRef<ProceduralHairState>(hairState);
  hairStateRef.current = hairState;
  const [showOutfitWire, setShowOutfitWire] = useState<boolean>(false);
  const [showHairWire, setShowHairWire] = useState<boolean>(false);
  const [wigViewMode, setWigViewMode] = useState<WigViewMode>('character');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [dockTab, setDockTab] = useState<DockTab>('steps');
  const dockTabRef = useRef<DockTab>(dockTab);
  dockTabRef.current = dockTab;
  const [savingCharacter, setSavingCharacter] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Spatial 3D Painted-Triangle Head + Upper Body + 5-Finger Hand State (100% From-Scratch, Zero Smoothing)
  const [previewStep, setPreviewStep] = useState<number>(MAX_PREVIEW_STEP);
  const [previewView, setPreviewView] = useState<SpatialViewKey>('front');
  const [showLandmarkerPanel, setShowLandmarkerPanel] = useState<boolean>(false);
  const [showV2FacePreview, setShowV2FacePreview] = useState<boolean>(true);
  const [showPreviewLandmarks3D, setShowPreviewLandmarks3D] = useState<boolean>(false);
  const [spatialLandmarks, setSpatialLandmarks] = useState<SpatialLandmark2D[]>(() =>
    createDefaultSpatialFaceLandmarks()
  );
  const [spatialFacePose, setSpatialFacePose] = useState<FacePoseState>({
    ...DEFAULT_SPATIAL_FACE_POSE,
  });
  const spatialFacePoseRef = useRef<FacePoseState>(spatialFacePose);
  spatialFacePoseRef.current = spatialFacePose;
  const [spatialBodyPose, setSpatialBodyPose] = useState<SpatialBodyPoseState>({
    ...DEFAULT_SPATIAL_BODY_POSE,
  });
  const spatialBodyPoseRef = useRef<SpatialBodyPoseState>(spatialBodyPose);
  spatialBodyPoseRef.current = spatialBodyPose;
  const [spatialTalkDemo, setSpatialTalkDemo] = useState<boolean>(false);
  const spatialTalkDemoRef = useRef<boolean>(spatialTalkDemo);
  spatialTalkDemoRef.current = spatialTalkDemo;
  const [spatialDockTab, setSpatialDockTab] = useState<'steps' | 'body' | 'expressions'>('body');
  const [spatialRebuildMode, setSpatialRebuildMode] = useState<SpatialRebuildMode>('rebuildHD');
  const [portraitSampler, setPortraitSampler] = useState<SpatialPortraitSampler | null>(null);

  // Decode the reference portrait once into an offscreen pixel sampler for flat-painted triangle colors
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const sampler = createPortraitSamplerFromImage(img);
      if (sampler) setPortraitSampler(sampler);
    };
    img.src = SPATIAL_FACE_REF_URL;
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Upgraded Mini-Studio Features: 3D Volumetric Grid, Half-Mirror Mode, Full Skeleton Rig,
  // Head/Eye Mouse Look-At, 12/24/30 FPS Wave Node Engine, and 60m (15m Checkpoints) Watchdog
  const [showGrid3D, setShowGrid3D] = useState<boolean>(false);
  const [mirrorHalfMode, setMirrorHalfMode] = useState<boolean>(false);
  const [showSkeletonRig, setShowSkeletonRig] = useState<boolean>(false);
  const [mouseLookEnabled, setMouseLookEnabled] = useState<boolean>(true);
  const mouseLookEnabledRef = useRef<boolean>(mouseLookEnabled);
  mouseLookEnabledRef.current = mouseLookEnabled;
  const [waveNodes, setWaveNodes] = useState<WaveNodeGraphState>(DEFAULT_WAVE_NODE_STATE);
  const waveNodesRef = useRef<WaveNodeGraphState>(waveNodes);
  waveNodesRef.current = waveNodes;
  const mouseNdcRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sessionElapsedSec, setSessionElapsedSec] = useState<number>(0);
  const [sessionBudgetMin, setSessionBudgetMin] = useState<number>(60);

  const characterProfileRef = useRef<CharacterProfileId>(characterProfile);
  characterProfileRef.current = characterProfile;

  // Build 100% from-scratch flat-painted 3D triangles directly from the frontal + 45° landmarks
  const spatialBuild = useMemo(
    () =>
      buildSpatialPaintedHead(spatialLandmarks, previewStep, {
        rebuildMode: spatialRebuildMode,
        portraitSampler,
      }),
    [spatialLandmarks, previewStep, spatialRebuildMode, portraitSampler]
  );
  const spatialRigRef = useRef<SpatialPaintedMeshRigBuffers | null>(null);
  spatialRigRef.current = spatialBuild.mesh;

  // 100% genuine procedural diagonal-losango edge-loop body for Maya Ruiva (default) or Maga
  const headData = useMemo(
    () =>
      characterProfile === 'mayaRuiva'
        ? buildMayaHeadAndBody(params, step)
        : buildProceduralHead(params, step),
    [characterProfile, params, step]
  );
  const animeFinish = useMemo(
    () =>
      characterProfile === 'mayaRuiva'
        ? buildMayaFaceFinish(headData, params)
        : buildAnimeFaceFinish(headData, params),
    [characterProfile, headData, params]
  );
  const mayaHairData = useMemo<MayaHairMeshData | null>(
    () => (characterProfile === 'mayaRuiva' ? buildMayaRedheadHair(headData) : null),
    [characterProfile, headData]
  );
  const mayaHairDataRef = useRef<MayaHairMeshData | null>(mayaHairData);
  mayaHairDataRef.current = mayaHairData;
  const mayaOutfitData = useMemo(
    () => (characterProfile === 'mayaRuiva' ? buildMayaUrbanOutfit(headData) : null),
    [characterProfile, headData]
  );
  const skeletonSnap: SkeletonRigSnapshot = useMemo(
    () => extractSkeletonFromProceduralHead(headData, animeFinish.eyeCenterL),
    [headData, animeFinish]
  );
  const activeStepInfo = HEAD_BUILD_STEPS[Math.max(0, Math.min(MAX_BUILD_STEP - 1, step - 1))];
  const activePreviewStepInfo =
    SPATIAL_BUILD_STEPS[Math.max(0, Math.min(MAX_PREVIEW_STEP - 1, previewStep - 1))];

  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    headGroup: THREE.Group;
    headMesh: THREE.Mesh;
    outlineMesh: THREE.Mesh;
    wireMesh: THREE.LineSegments;
    guidesGroup: THREE.Group;
    animeFeaturesGroup: THREE.Group;
    eyesGroup: THREE.Group;
    eyeL: THREE.Mesh;
    eyeR: THREE.Mesh;
    urbanEyeTex: THREE.CanvasTexture;
    grayPreviewGroup: THREE.Group;
    previewBodySolidMesh: THREE.Mesh;
    previewFaceSolidMesh: THREE.Mesh;
    previewBodyWireLines: THREE.LineSegments;
    previewHairSolidMesh: THREE.Mesh;
    previewHairLines: THREE.LineSegments;
    previewHoodieSolidMesh: THREE.Mesh;
    previewHoodieLines: THREE.LineSegments;
    previewCargoSolidMesh: THREE.Mesh;
    previewCargoLines: THREE.LineSegments;
    previewPlumbLines: THREE.LineSegments;
    previewLmMesh: THREE.InstancedMesh;
    mageOutfitGroup: THREE.Group;
    mageOutfitCtx: ProceduralMageOutfitContext;
    mageParts: Partial<Record<MagePartName, MageGpuPart>>;
    mageLastColorSig: string;
    clothWeaveTex: THREE.CanvasTexture;
    mageFabricMat: THREE.MeshPhysicalMaterial;
    mageInnerMat: THREE.MeshStandardMaterial;
    magePettiInnerMat: THREE.MeshStandardMaterial;
    mageMetalMat: THREE.MeshStandardMaterial;
    mageLeatherWoodMat: THREE.MeshStandardMaterial;
    mageCrystalMat: THREE.MeshPhysicalMaterial;
    mageOutlineMat: THREE.ShaderMaterial;
    mageWireMat: THREE.LineBasicMaterial;
    hairGroup: THREE.Group;
    hairBenchGroup: THREE.Group;
    hairCtx: ProceduralHairContext;
    hairGpu: MageGpuPart;
    hairMat: THREE.MeshStandardMaterial;
    hairWireMat: THREE.LineBasicMaterial;
    mayaEyeTex: THREE.CanvasTexture;
    mayaHairGroup: THREE.Group;
    mayaHairMesh: THREE.Mesh;
    mayaHairOutlineMesh: THREE.Mesh;
    mayaHairWireLines: THREE.LineSegments;
    mayaClipMesh: THREE.Mesh;
    mayaOutfitGroup: THREE.Group;
    mayaFabricMesh: THREE.Mesh;
    mayaFabricOutlineMesh: THREE.Mesh;
    mayaLeatherMesh: THREE.Mesh;
    mayaLeatherOutlineMesh: THREE.Mesh;
    mayaMetalMesh: THREE.Mesh;
    mayaHairMat: THREE.MeshStandardMaterial;
    mayaFabricMat: THREE.MeshStandardMaterial;
    mayaLeatherMat: THREE.MeshStandardMaterial;
    mayaBrassMat: THREE.MeshStandardMaterial;
    guideHeadMat: THREE.MeshStandardMaterial;
    hairLastColorSig: string;
    grid: THREE.GridHelper;
    symLine: THREE.Line;
    grid3dGroup: THREE.Group;
    grid3dLines: THREE.LineSegments;
    mirrorSeamLines: THREE.LineSegments;
    grid3dBoundsSig: string;
    orthoCageGroup: THREE.Group;
    orthoPlanes: {
      front: THREE.Mesh;
      side: THREE.Mesh;
      back: THREE.Mesh;
    };
    orthoMats: {
      front: THREE.MeshBasicMaterial;
      side: THREE.MeshBasicMaterial;
      back: THREE.MeshBasicMaterial;
    };
    orthoContourLines: THREE.LineSegments;
    orthoSideContourLines: THREE.LineSegments;
    orthoTextures: Partial<Record<'front' | 'side' | 'back', THREE.Texture>>;
    orthoAspects: { front: number; side: number; back: number };
    ensureOrthoCageLoaded: () => void;
    rigOverlayGroup: THREE.Group;
    rigJointMesh: THREE.InstancedMesh;
    rigBoneLines: THREE.LineSegments;
    headPivotCache: HeadPivotDeformCache | null;
    outlinePivotCache: HeadPivotDeformCache | null;
    neckPivot: [number, number, number];
    resetDynamicLookPose: () => void;
    refPlane: THREE.Mesh;
    animeSkinMat: THREE.MeshStandardMaterial;
    clayMat: THREE.MeshStandardMaterial;
    zoneMat: THREE.MeshStandardMaterial;
    normalMat: THREE.MeshNormalMaterial;
    outlineMat: THREE.MeshBasicMaterial;
    wireMat: THREE.LineBasicMaterial;
    eyeMat: THREE.MeshPhysicalMaterial;
    eyeTex: THREE.CanvasTexture;
    refMat: THREE.MeshBasicMaterial;
    refTex: THREE.Texture | null;
    envRT: THREE.WebGLRenderTarget;
    isSoftGl: boolean;
    camAnim: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    };
    requestRender: () => void;
  } | null>(null);

  // Lightweight 60m production session watchdog with 15m checkpoints (ticks every 10s, zero WebGL overhead)
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec((prev) => prev + 10);
    }, 10000);
    return () => window.clearInterval(id);
  }, [open]);

  // Auto-play step-by-step animation (user can stop immediately at any step)
  useEffect(() => {
    if (!open || !isPlaying) return;
    const timer = window.setInterval(() => {
      setStep((prev) => {
        if (prev >= MAX_BUILD_STEP) {
          setIsPlaying(false);
          return MAX_BUILD_STEP;
        }
        return prev + 1;
      });
    }, 1150);
    return () => window.clearInterval(timer);
  }, [open, isPlaying]);

  // Mount Three.js scene once when studio opens
  useEffect(() => {
    if (!open) return;
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const isSoftGl = detectSoftwareWebGL(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f2ede4');

    // Subtle studio IBL via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, width / height, 2, 2800);
    camera.position.set(170, -195, 900);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, -215, 0);
    controls.minDistance = 42;
    controls.maxDistance = 1580;
    controls.minPolarAngle = 0.01;
    controls.maxPolarAngle = Math.PI * 0.992;
    controls.update();

    // Flattering anime studio 3-point + soft wrap front fill lighting
    const hemi = new THREE.HemisphereLight(0xfff5f0, 0x3b2c4a, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4ea, 1.55);
    keyLight.position.set(-55, 85, 135);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe6e2, 0.62);
    fillLight.position.set(68, 12, 95);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    rimLight.position.set(75, 45, -115);
    scene.add(rimLight);

    // Architectural studio floor grid + X=0 symmetry guide + 3D Volumetric Coordinate Grid Cage
    const grid = new THREE.GridHelper(320, 32, 0x334155, 0x1e293b);
    grid.position.y = -426.3;
    scene.add(grid);

    const symLineGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -110),
      new THREE.Vector3(0, 0, 110),
    ]);
    const symLineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
    });
    const symLine = new THREE.Line(symLineGeom, symLineMat);
    symLine.position.y = -426.1;
    scene.add(symLine);

    // 3D Volumetric Coordinate Grid Cage (XZ floor + XY back wall + YZ side wall + X=0 mirror seam)
    const grid3dGroup = new THREE.Group();
    const initGrid3d = buildVolumetricGrid3DGeometry(-426.3, 74, 165, 33);
    const grid3dMat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.42,
    });
    const grid3dLines = new THREE.LineSegments(initGrid3d.gridGeom, grid3dMat);
    const mirrorSeamMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
    });
    const mirrorSeamLines = new THREE.LineSegments(initGrid3d.mirrorSeamGeom, mirrorSeamMat);
    grid3dGroup.add(grid3dLines, mirrorSeamLines);
    scene.add(grid3dGroup);

    // 3-View Simultaneous Orthographic Projection Cage (Front, Side 90°, Back clay references)
    const orthoCageGroup = new THREE.Group();
    orthoCageGroup.visible = false;
    const orthoUnitPlane = new THREE.PlaneGeometry(1, 1);
    const orthoFrontMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    const orthoBackMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    const orthoSideMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    const orthoFrontPlane = new THREE.Mesh(orthoUnitPlane, orthoFrontMat);
    orthoFrontPlane.position.set(0, -186, -84);
    const orthoBackPlane = new THREE.Mesh(orthoUnitPlane, orthoBackMat);
    orthoBackPlane.position.set(0, -186, 84);
    orthoBackPlane.rotation.y = Math.PI;
    const orthoSidePlane = new THREE.Mesh(orthoUnitPlane, orthoSideMat);
    orthoSidePlane.position.set(-96, -186, 0);
    // +PI/2 aligns image-left nose (-U) to +Z and faces normal toward +X (Perfil 90° camera)
    orthoSidePlane.rotation.y = Math.PI * 0.5;

    const orthoContourMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.88,
    });
    const orthoSideContourMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    });
    const orthoContourLines = new THREE.LineSegments(new THREE.BufferGeometry(), orthoContourMat);
    const orthoSideContourLines = new THREE.LineSegments(new THREE.BufferGeometry(), orthoSideContourMat);
    orthoCageGroup.add(
      orthoFrontPlane,
      orthoBackPlane,
      orthoSidePlane,
      orthoContourLines,
      orthoSideContourLines
    );
    scene.add(orthoCageGroup);

    const orthoTextures: Partial<Record<'front' | 'side' | 'back', THREE.Texture>> = {};
    const orthoAspects = { front: 0.66, side: 0.42, back: 0.66 };
    let orthoCageRequested = false;
    const ensureOrthoCageLoaded = () => {
      if (orthoCageRequested) return;
      orthoCageRequested = true;

      const viewSpecs: Array<{
        key: 'front' | 'side' | 'back';
        url: string;
        midU: number;
        mat: THREE.MeshBasicMaterial;
        plane: THREE.Mesh;
      }> = [
        { key: 'front', url: CASUAL_HOODY_REF_URLS.front, midU: 0.5, mat: orthoFrontMat, plane: orthoFrontPlane },
        { key: 'side', url: CASUAL_HOODY_REF_URLS.side, midU: LEGACY_GRAY_SIDE_PLUMB_U, mat: orthoSideMat, plane: orthoSidePlane },
        { key: 'back', url: CASUAL_HOODY_REF_URLS.back, midU: 0.5, mat: orthoBackMat, plane: orthoBackPlane },
      ];

      for (const spec of viewSpecs) {
        const viewImg = new Image();
        viewImg.crossOrigin = 'anonymous';
        viewImg.onload = () => {
          if (isDisposed) return;
          const sw = viewImg.naturalWidth || 1792;
          const sh = viewImg.naturalHeight || 2400;
          const srcCanvas = document.createElement('canvas');
          srcCanvas.width = sw;
          srcCanvas.height = sh;
          const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
          if (!sctx) return;
          sctx.drawImage(viewImg, 0, 0);
          const px = sctx.getImageData(0, 0, sw, sh).data;

          let minY = sh;
          let maxY = 0;
          let minX = sw;
          let maxX = 0;
          for (let y = 0; y < sh; y += 2) {
            for (let x = 0; x < sw; x += 2) {
              const idx = (y * sw + x) * 4;
              const r = px[idx];
              const g = px[idx + 1];
              const b = px[idx + 2];
              const a = px[idx + 3];
              if (a > 40 && !(r > 240 && g > 240 && b > 240)) {
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
              }
            }
          }

          if (maxY <= minY + 40) {
            minY = Math.round(sh * 0.0387);
            maxY = Math.round(sh * 0.9798);
            minX = Math.round(sw * 0.18);
            maxX = Math.round(sw * 0.82);
          }

          const midX = Math.round(sw * spec.midU);
          const halfW = Math.min(
            Math.max(midX - minX, maxX - midX) + 8,
            midX,
            sw - midX
          );
          const cropX0 = Math.max(0, midX - halfW);
          const cropW = Math.max(64, Math.min(sw - cropX0, halfW * 2));
          const cropY0 = minY;
          const cropH = Math.max(64, maxY - minY);

          const c = document.createElement('canvas');
          c.width = cropW;
          c.height = cropH;
          const cctx = c.getContext('2d');
          if (!cctx) return;
          const subData = sctx.getImageData(cropX0, cropY0, cropW, cropH);
          const sd = subData.data;
          for (let i = 0; i < sd.length; i += 4) {
            const r = sd[i];
            const g = sd[i + 1];
            const b = sd[i + 2];
            const a = sd[i + 3];
            if (a < 32 || (r > 240 && g > 240 && b > 240)) {
              sd[i + 3] = 0;
            } else {
              sd[i + 3] = Math.round(a * 0.94);
            }
          }
          cctx.putImageData(subData, 0, 0);

          const tex = new THREE.CanvasTexture(c);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.needsUpdate = true;
          orthoTextures[spec.key] = tex;
          orthoAspects[spec.key] = cropW / cropH;
          spec.mat.map = tex;
          spec.mat.needsUpdate = true;
          spec.plane.scale.x = LEGACY_GRAY_FIG_HEIGHT * orthoAspects[spec.key];
          if (threeRef.current) threeRef.current.requestRender();
        };
        viewImg.src = spec.url;
      }
    };

    // Full Anatomical X-Ray Skeleton Overlay (1 InstancedMesh + 1 LineSegments = 2 lightweight draw calls)
    const rigOverlayGroup = new THREE.Group();
    rigOverlayGroup.visible = false;
    const rigJointGeom = new THREE.SphereGeometry(1, 10, 8);
    const rigJointMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      transparent: true,
      opacity: 0.94,
    });
    const rigJointMesh = new THREE.InstancedMesh(rigJointGeom, rigJointMat, 48);
    rigJointMesh.frustumCulled = false;
    rigJointMesh.renderOrder = 20;
    const rigBoneGeom = new THREE.BufferGeometry();
    const rigBoneBuf = new Float32Array(48 * 6);
    rigBoneGeom.setAttribute('position', new THREE.BufferAttribute(rigBoneBuf, 3));
    const rigBoneMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    });
    const rigBoneLines = new THREE.LineSegments(rigBoneGeom, rigBoneMat);
    rigBoneLines.frustumCulled = false;
    rigBoneLines.renderOrder = 19;
    rigOverlayGroup.add(rigBoneLines, rigJointMesh);
    scene.add(rigOverlayGroup);

    // Dedicated Wig Workbench Floor Grid (quadriculado) + Symmetry Plumb-Line for "Oficina Cabelo" tab
    const hairBenchGroup = new THREE.Group();
    hairBenchGroup.visible = false;
    const hairBenchGrid = new THREE.GridHelper(180, 24, 0x38bdf8, 0x1e3a5f);
    hairBenchGrid.position.y = -82;
    hairBenchGroup.add(hairBenchGrid);

    const benchCrossMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
    });
    const benchAxisX = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-90, -81.7, 0),
        new THREE.Vector3(90, -81.7, 0),
      ]),
      benchCrossMat
    );
    const benchAxisZ = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -81.7, -90),
        new THREE.Vector3(0, -81.7, 90),
      ]),
      benchCrossMat
    );
    const benchPlumbMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.35,
    });
    const benchPlumb = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -82, 0),
        new THREE.Vector3(0, 56, 0),
      ]),
      benchPlumbMat
    );
    hairBenchGroup.add(benchAxisX, benchAxisZ, benchPlumb);
    scene.add(hairBenchGroup);

    // Materials (with stylized anime/Fortiche painterly warm terminator + rim shader)
    const animeSkinMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.0,
      emissive: new THREE.Color('#2c1614'),
      emissiveIntensity: 0.36,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    animeSkinMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        float term = exp(-pow((ndv - 0.42) / 0.28, 2.0));
        gl_FragColor.rgb += vec3(0.055, 0.022, 0.018) * term;
        float rim = pow(1.0 - ndv, 3.0);
        gl_FragColor.rgb += vec3(0.09, 0.08, 0.11) * rim;
        #include <dithering_fragment>
        `
      );
    };
    const clayMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const zoneMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const normalMat = new THREE.MeshNormalMaterial({
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x45283a,
      side: THREE.BackSide,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x111827,
      transparent: true,
      opacity: 0.46,
    });
    const guideHeadMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.72,
      metalness: 0.05,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });

    const headGroup = new THREE.Group();
    scene.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.BufferGeometry(), animeSkinMat);
    headMesh.castShadow = !isSoftGl;
    headMesh.receiveShadow = !isSoftGl;
    headGroup.add(headMesh);

    const outlineMesh = new THREE.Mesh(new THREE.BufferGeometry(), outlineMat);
    headGroup.add(outlineMesh);

    const wireMesh = new THREE.LineSegments(new THREE.BufferGeometry(), wireMat);
    headGroup.add(wireMesh);

    const guidesGroup = new THREE.Group();
    headGroup.add(guidesGroup);

    const animeFeaturesGroup = new THREE.Group();
    headGroup.add(animeFeaturesGroup);

    // Adaptive Mage Outfit group, materials & GPU buffers
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const clothWeaveTex = createLinenWeaveTexture(maxAniso);
    const mageFabricMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: clothWeaveTex,
      roughness: 0.80,
      metalness: 0.0,
      sheen: 0.48,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xe9d5ff),
      envMapIntensity: 0.52,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mageInnerMat = new THREE.MeshStandardMaterial({
      color: 0x222a5c,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.28,
      side: THREE.BackSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const magePettiInnerMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0f2,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.30,
      side: THREE.BackSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mageMetalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.82,
      envMapIntensity: 0.95,
      side: THREE.FrontSide,
    });
    const mageLeatherWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.45,
      side: THREE.FrontSide,
    });
    const mageCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.15,
      emissive: new THREE.Color(0x5e6cf2),
      emissiveIntensity: 0.36,
      side: THREE.FrontSide,
    });
    const mageOutlineMat = new THREE.ShaderMaterial({
      uniforms: {
        uThickness: { value: 0.9 },
        uColor: { value: new THREE.Color(0x2e1736) },
      },
      side: THREE.BackSide,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
      vertexShader: `
        uniform float uThickness;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float distScale = clamp(length(mvPos.xyz) / 920.0, 0.28, 1.65);
          vec3 extruded = position + normalize(normal) * (uThickness * distScale);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
        }
      `,
    });
    const mageWireMat = new THREE.LineBasicMaterial({
      color: 0xc4b5fd,
      transparent: true,
      opacity: 0.44,
      depthTest: true,
    });

    // Spatial 3D Painted-Triangle Head Preview Group (STRICTLY UNSMOOTHED flatShading: true)
    const grayPreviewGroup = new THREE.Group();
    grayPreviewGroup.visible = false;
    scene.add(grayPreviewGroup);

    const previewBodySolidMat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.12,
      transparent: false,
      opacity: 1.0,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const previewBodySolidMesh = new THREE.Mesh(new THREE.BufferGeometry(), previewBodySolidMat);
    grayPreviewGroup.add(previewBodySolidMesh);

    const previewFaceSolidMat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.52,
      metalness: 0.0,
      envMapIntensity: 0.16,
      transparent: false,
      opacity: 1.0,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
    });
    const previewFaceSolidMesh = new THREE.Mesh(new THREE.BufferGeometry(), previewFaceSolidMat);
    previewFaceSolidMesh.renderOrder = 10;
    grayPreviewGroup.add(previewFaceSolidMesh);

    const previewBodyWireMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.34,
    });
    const previewBodyWireLines = new THREE.LineSegments(new THREE.BufferGeometry(), previewBodyWireMat);
    previewBodyWireLines.renderOrder = 6;
    grayPreviewGroup.add(previewBodyWireLines);

    const previewHairSolidMat = new THREE.MeshStandardMaterial({
      roughness: 0.64,
      metalness: 0.0,
      envMapIntensity: 0.16,
      transparent: false,
      opacity: 1.0,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
    });
    const previewHairSolidMesh = new THREE.Mesh(new THREE.BufferGeometry(), previewHairSolidMat);
    previewHairSolidMesh.renderOrder = 7;

    const previewHoodieSolidMat = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.32,
      transparent: false,
      opacity: 1.0,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
    });
    const previewHoodieSolidMesh = new THREE.Mesh(new THREE.BufferGeometry(), previewHoodieSolidMat);
    previewHoodieSolidMesh.renderOrder = 8;

    const previewCargoSolidMat = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.32,
      transparent: false,
      opacity: 1.0,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
    });
    const previewCargoSolidMesh = new THREE.Mesh(new THREE.BufferGeometry(), previewCargoSolidMat);
    previewCargoSolidMesh.renderOrder = 9;

    const previewPlumbMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.44,
    });
    const previewHairMat = new THREE.LineBasicMaterial({
      color: 0xf472b6,
      transparent: true,
      opacity: 0.72,
    });
    const previewHoodieMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.62,
    });
    const previewCargoMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.62,
    });

    const previewPlumbLines = new THREE.LineSegments(new THREE.BufferGeometry(), previewPlumbMat);
    const previewHairLines = new THREE.LineSegments(new THREE.BufferGeometry(), previewHairMat);
    const previewHoodieLines = new THREE.LineSegments(new THREE.BufferGeometry(), previewHoodieMat);
    const previewCargoLines = new THREE.LineSegments(new THREE.BufferGeometry(), previewCargoMat);
    previewHairLines.renderOrder = 10;
    previewHoodieLines.renderOrder = 11;
    previewCargoLines.renderOrder = 12;
    grayPreviewGroup.add(
      previewPlumbLines,
      previewHairSolidMesh,
      previewHairLines,
      previewHoodieSolidMesh,
      previewHoodieLines,
      previewCargoSolidMesh,
      previewCargoLines
    );

    const previewLmGeom = new THREE.SphereGeometry(1, 10, 8);
    const previewLmMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      transparent: true,
      opacity: 0.96,
    });
    const previewLmMesh = new THREE.InstancedMesh(previewLmGeom, previewLmMat, 148);
    previewLmMesh.count = 0;
    previewLmMesh.frustumCulled = false;
    previewLmMesh.renderOrder = 22;
    grayPreviewGroup.add(previewLmMesh);

    const mageOutfitGroup = new THREE.Group();
    headGroup.add(mageOutfitGroup);
    const mageOutfitCtx = createProceduralMageOutfitContext();
    const mageParts: Partial<Record<MagePartName, MageGpuPart>> = {};

    for (let i = 0; i < mageOutfitCtx.outfit.partOrder.length; i++) {
      const partName = mageOutfitCtx.outfit.partOrder[i];
      const part = mageOutfitCtx.outfit.parts[partName];
      const V = part.vertCount;

      const posAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const normAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      normAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      const uvAttr = new THREE.BufferAttribute(new Float32Array(part.uvs), 2);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', posAttr);
      geo.setAttribute('normal', normAttr);
      geo.setAttribute('color', colAttr);
      geo.setAttribute('uv', uvAttr);
      geo.setIndex(new THREE.BufferAttribute(part.indices, 1));

      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', posAttr);
      wireGeo.setIndex(new THREE.BufferAttribute(part.wireIndices, 1));

      const mat =
        partName === 'metal'
          ? mageMetalMat
          : partName === 'leatherWood'
          ? mageLeatherWoodMat
          : partName === 'crystal'
          ? mageCrystalMat
          : mageFabricMat;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !isSoftGl;
      mesh.receiveShadow = !isSoftGl;
      mesh.frustumCulled = false;
      mageOutfitGroup.add(mesh);

      let innerGeo: THREE.BufferGeometry | null = null;
      let innerMesh: THREE.Mesh | null = null;
      if (part.doubleSided) {
        if (part.innerIndices && part.innerIndices.length > 0 && part.innerIndices.length !== part.indices.length) {
          innerGeo = new THREE.BufferGeometry();
          innerGeo.setAttribute('position', posAttr);
          innerGeo.setAttribute('normal', normAttr);
          innerGeo.setIndex(new THREE.BufferAttribute(part.innerIndices, 1));
        } else {
          innerGeo = geo;
        }
        const innerMat = partName === 'petticoat' ? magePettiInnerMat : mageInnerMat;
        innerMesh = new THREE.Mesh(innerGeo, innerMat);
        innerMesh.receiveShadow = !isSoftGl;
        innerMesh.frustumCulled = false;
        mageOutfitGroup.add(innerMesh);
      }

      let outlineMesh: THREE.Mesh | null = null;
      if (partName !== 'crystal' && partName !== 'metal') {
        outlineMesh = new THREE.Mesh(geo, mageOutlineMat);
        outlineMesh.frustumCulled = false;
        mageOutfitGroup.add(outlineMesh);
      }

      const wireLines = new THREE.LineSegments(wireGeo, mageWireMat);
      wireLines.frustumCulled = false;
      wireLines.visible = false;
      wireLines.renderOrder = 11;
      mageOutfitGroup.add(wireLines);

      mageParts[partName] = {
        posAttr,
        normAttr,
        colAttr,
        geo,
        innerGeo,
        wireGeo,
        mesh,
        innerMesh,
        outlineMesh,
        wireLines,
      };
    }

    // 3-State Shoulder-Length Hair Group & GPU Buffers
    const hairGroup = new THREE.Group();
    headGroup.add(hairGroup);
    const hairCtx = createProceduralHairContext(true);
    const hairPosAttr = new THREE.BufferAttribute(new Float32Array(hairCtx.vertCount * 3), 3);
    hairPosAttr.setUsage(THREE.DynamicDrawUsage);
    const hairNormAttr = new THREE.BufferAttribute(new Float32Array(hairCtx.vertCount * 3), 3);
    hairNormAttr.setUsage(THREE.DynamicDrawUsage);
    const hairColAttr = new THREE.BufferAttribute(new Float32Array(hairCtx.vertCount * 3), 3);
    hairColAttr.setUsage(THREE.DynamicDrawUsage);
    const hairUvAttr = new THREE.BufferAttribute(new Float32Array(hairCtx.uvs), 2);

    const hairGeo = new THREE.BufferGeometry();
    hairGeo.setAttribute('position', hairPosAttr);
    hairGeo.setAttribute('normal', hairNormAttr);
    hairGeo.setAttribute('color', hairColAttr);
    hairGeo.setAttribute('uv', hairUvAttr);
    hairGeo.setIndex(new THREE.BufferAttribute(hairCtx.indices, 1));

    const hairWireGeo = new THREE.BufferGeometry();
    hairWireGeo.setAttribute('position', hairPosAttr);
    hairWireGeo.setIndex(new THREE.BufferAttribute(hairCtx.wireIndices, 1));

    const hairMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.04,
      envMapIntensity: 0.52,
      side: THREE.DoubleSide,
    });
    hairMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 hN = normalize(vNormal);
        vec3 hV = normalize(vViewPosition);
        float hNdv = clamp(dot(hN, hV), 0.0, 1.0);
        float angelRing = exp(-pow((hN.y - 0.34) / 0.16, 2.0)) * smoothstep(0.2, 0.85, hNdv);
        gl_FragColor.rgb += vec3(0.16, 0.14, 0.22) * angelRing;
        float hRim = pow(1.0 - hNdv, 2.8);
        gl_FragColor.rgb += vec3(0.12, 0.10, 0.18) * hRim;
        #include <dithering_fragment>
        `
      );
    };

    const hairMesh = new THREE.Mesh(hairGeo, hairMat);
    hairMesh.castShadow = false;
    hairMesh.receiveShadow = false;
    hairMesh.frustumCulled = false;
    hairGroup.add(hairMesh);

    const hairOutlineMesh = new THREE.Mesh(hairGeo, mageOutlineMat);
    hairOutlineMesh.frustumCulled = false;
    hairGroup.add(hairOutlineMesh);

    const hairWireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      depthTest: true,
    });

    const hairWireLines = new THREE.LineSegments(hairWireGeo, hairWireMat);
    hairWireLines.frustumCulled = false;
    hairWireLines.visible = false;
    hairWireLines.renderOrder = 11;
    hairGroup.add(hairWireLines);

    const hairGpu: MageGpuPart = {
      posAttr: hairPosAttr,
      normAttr: hairNormAttr,
      colAttr: hairColAttr,
      geo: hairGeo,
      innerGeo: null,
      wireGeo: hairWireGeo,
      mesh: hairMesh,
      innerMesh: null,
      outlineMesh: hairOutlineMesh,
      wireLines: hairWireLines,
    };

    // Stylized golden anime eyeballs (Maga) + semi-realistic hazel (Urban) + emerald-amber (Maya Ruiva)
    const eyeTex = createGoldenAnimeEyeTexture();
    const urbanEyeTex = createUrbanRealisticEyeTexture();
    const mayaEyeTex = createMayaEmeraldEyeTexture();

    // Maya Redhead Dedicated Groups & Fortiche Painterly Materials
    const mayaHairMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.40,
      metalness: 0.05,
      envMapIntensity: 0.56,
      side: THREE.DoubleSide,
    });
    mayaHairMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 mhN = normalize(vNormal);
        vec3 mhV = normalize(vViewPosition);
        float mhNdv = clamp(dot(mhN, mhV), 0.0, 1.0);
        float goldHalo = exp(-pow((mhN.y - 0.32) / 0.17, 2.0)) * smoothstep(0.18, 0.85, mhNdv);
        gl_FragColor.rgb += vec3(0.24, 0.14, 0.05) * goldHalo;
        float mhRim = pow(1.0 - mhNdv, 2.5);
        gl_FragColor.rgb += vec3(0.26, 0.15, 0.05) * mhRim;
        #include <dithering_fragment>
        `
      );
    };

    const mayaFabricMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: clothWeaveTex,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.36,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    mayaFabricMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 mfN = normalize(vNormal);
        vec3 mfV = normalize(vViewPosition);
        float mfNdv = clamp(dot(mfN, mfV), 0.0, 1.0);
        float mfRim = pow(1.0 - mfNdv, 3.0);
        gl_FragColor.rgb += vec3(0.08, 0.06, 0.04) * mfRim;
        #include <dithering_fragment>
        `
      );
    };

    const mayaLeatherMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.08,
      envMapIntensity: 0.52,
      side: THREE.DoubleSide,
    });

    const mayaBrassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.86,
      envMapIntensity: 1.1,
      side: THREE.DoubleSide,
    });

    const mayaHairGroup = new THREE.Group();
    mayaHairGroup.visible = false;
    headGroup.add(mayaHairGroup);

    const mayaHairMesh = new THREE.Mesh(new THREE.BufferGeometry(), mayaHairMat);
    mayaHairMesh.frustumCulled = false;
    mayaHairGroup.add(mayaHairMesh);

    const mayaHairOutlineMesh = new THREE.Mesh(new THREE.BufferGeometry(), mageOutlineMat);
    mayaHairOutlineMesh.frustumCulled = false;
    mayaHairGroup.add(mayaHairOutlineMesh);

    const mayaHairWireLines = new THREE.LineSegments(new THREE.BufferGeometry(), hairWireMat);
    mayaHairWireLines.frustumCulled = false;
    mayaHairWireLines.visible = false;
    mayaHairWireLines.renderOrder = 11;
    mayaHairGroup.add(mayaHairWireLines);

    const mayaClipMesh = new THREE.Mesh(new THREE.BufferGeometry(), mayaBrassMat);
    mayaClipMesh.frustumCulled = false;
    mayaHairGroup.add(mayaClipMesh);

    const mayaOutfitGroup = new THREE.Group();
    mayaOutfitGroup.visible = false;
    headGroup.add(mayaOutfitGroup);

    const mayaFabricMesh = new THREE.Mesh(new THREE.BufferGeometry(), mayaFabricMat);
    mayaFabricMesh.castShadow = !isSoftGl;
    mayaFabricMesh.receiveShadow = !isSoftGl;
    mayaFabricMesh.frustumCulled = false;
    mayaOutfitGroup.add(mayaFabricMesh);

    const mayaFabricOutlineMesh = new THREE.Mesh(new THREE.BufferGeometry(), mageOutlineMat);
    mayaFabricOutlineMesh.frustumCulled = false;
    mayaOutfitGroup.add(mayaFabricOutlineMesh);

    const mayaLeatherMesh = new THREE.Mesh(new THREE.BufferGeometry(), mayaLeatherMat);
    mayaLeatherMesh.castShadow = !isSoftGl;
    mayaLeatherMesh.receiveShadow = !isSoftGl;
    mayaLeatherMesh.frustumCulled = false;
    mayaOutfitGroup.add(mayaLeatherMesh);

    const mayaLeatherOutlineMesh = new THREE.Mesh(new THREE.BufferGeometry(), mageOutlineMat);
    mayaLeatherOutlineMesh.frustumCulled = false;
    mayaOutfitGroup.add(mayaLeatherOutlineMesh);

    const mayaMetalMesh = new THREE.Mesh(new THREE.BufferGeometry(), mayaBrassMat);
    mayaMetalMesh.frustumCulled = false;
    mayaOutfitGroup.add(mayaMetalMesh);

    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: mayaEyeTex,
      roughness: 0.12,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: new THREE.Color('#201812'),
      emissiveIntensity: 0.22,
    });
    const eyeGeom = new THREE.SphereGeometry(1, 28, 22);
    const eyesGroup = new THREE.Group();
    const eyeL = new THREE.Mesh(eyeGeom, eyeMat);
    const eyeR = new THREE.Mesh(eyeGeom, eyeMat);
    eyeL.rotation.order = 'YXZ';
    eyeR.rotation.order = 'YXZ';
    eyeL.rotation.y = -Math.PI * 0.5;
    eyeR.rotation.y = -Math.PI * 0.5;
    eyesGroup.add(eyeL, eyeR);
    headGroup.add(eyesGroup);

    // Reference plane (crops full standing figure from /assets/characters/maga_astral_mirai.png!)
    const refMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const refPlaneGeom = new THREE.PlaneGeometry(184, 444);
    const refPlane = new THREE.Mesh(refPlaneGeom, refMat);
    refPlane.position.set(-158, -194, -12);
    scene.add(refPlane);

    let refTex: THREE.Texture | null = null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = 480;
      cropCanvas.height = 1156;
      const ctx = cropCanvas.getContext('2d');
      if (ctx) {
        const sx = img.width * 0.006;
        const sy = img.height * 0.135;
        const sw = img.width * 0.258;
        const sh = img.height * 0.85;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);

        ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, cropCanvas.width - 4, cropCanvas.height - 4);
      }
      refTex = new THREE.CanvasTexture(cropCanvas);
      refTex.colorSpace = THREE.SRGBColorSpace;
      refMat.map = refTex;
      refMat.needsUpdate = true;
      if (threeRef.current) {
        threeRef.current.refTex = refTex;
        threeRef.current.requestRender();
      }
    };
    img.src = '/assets/characters/maga_astral_mirai.png';

    // On-demand render scheduler with software-WebGL fence (per threejs/SKILL.md)
    let rafId = 0;
    let needsRender = true;
    let isDisposed = false;
    let lastTime = performance.now();

    const camAnim = {
      active: false,
      goalPos: new THREE.Vector3(),
      goalTarget: new THREE.Vector3(),
    };

    const requestRender = () => {
      if (isDisposed) return;
      needsRender = true;
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let softTimerId = 0;
    let isOrbiting = false;
    let lastHairStepTime = 0;
    let waveClockSec = 0;
    let curHeadYaw = 0;
    let curHeadPitch = 0;
    let curBreathY = 0;
    let curEyeYaw = 0;
    let curEyePitch = 0;
    let appliedHeadYaw = 0;
    let appliedHeadPitch = 0;
    let appliedBreathY = 0;
    const waveOut: EvaluatedWaveNodes = {
      quantizedTime: 0,
      primaryWave: 0,
      secondaryWave: 0,
      breathOffsetY: 0,
      headNodOffset: 0,
      headSwayYaw: 0,
      hairWaveFactor: 1,
      clothWaveFactor: 1,
    };
    const hairStepScratch: ProceduralHairState = { ...DEFAULT_PROCEDURAL_HAIR_STATE };
    const outfitStepScratch: MageOutfitLayerState = { ...DEFAULT_MAGE_OUTFIT_LAYER };

    const resetDynamicLookPose = () => {
      appliedHeadYaw = 0;
      appliedHeadPitch = 0;
      appliedBreathY = 0;
      eyesGroup.matrixAutoUpdate = true;
      eyesGroup.position.set(0, 0, 0);
      eyesGroup.rotation.set(0, 0, 0);
      eyesGroup.scale.set(1, 1, 1);
      eyesGroup.updateMatrix();

      animeFeaturesGroup.matrixAutoUpdate = true;
      animeFeaturesGroup.position.set(0, 0, 0);
      animeFeaturesGroup.rotation.set(0, 0, 0);
      animeFeaturesGroup.scale.set(1, 1, 1);
      animeFeaturesGroup.updateMatrix();

      hairGroup.matrixAutoUpdate = true;
      hairGroup.position.set(0, 0, 0);
      hairGroup.rotation.set(0, 0, 0);
      hairGroup.scale.set(1, 1, 1);
      hairGroup.updateMatrix();

      mayaHairGroup.matrixAutoUpdate = true;
      mayaHairGroup.position.set(0, 0, 0);
      mayaHairGroup.rotation.set(0, 0, 0);
      mayaHairGroup.scale.set(1, 1, 1);
      mayaHairGroup.updateMatrix();

      const hatPart = mageParts.hat;
      if (hatPart) {
        const objs = [hatPart.mesh, hatPart.innerMesh, hatPart.outlineMesh, hatPart.wireLines];
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i];
          if (!o) continue;
          o.matrixAutoUpdate = true;
          o.position.set(0, 0, 0);
          o.rotation.set(0, 0, 0);
          o.scale.set(1, 1, 1);
          o.updateMatrix();
        }
      }
    };

    const scheduleNext = (delayMs = 0) => {
      if (isDisposed) return;
      if (delayMs > 0 && !isOrbiting && !camAnim.active) {
        if (softTimerId) window.clearTimeout(softTimerId);
        softTimerId = window.setTimeout(() => {
          softTimerId = 0;
          if (isDisposed) return;
          if (!rafId) rafId = window.requestAnimationFrame(tick);
        }, delayMs);
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (isDisposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      let keepRunning = false;
      let idleDelayMs = 0;

      if (camAnim.active) {
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camAnim.goalTarget.x, 12, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camAnim.goalTarget.y, 12, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camAnim.goalTarget.z, 12, dt);

        // Orbit smoothly around the figure if camera crosses between front (+Z) and back (-Z)
        const curRelZ = camera.position.z - controls.target.z;
        const goalRelZ = camAnim.goalPos.z - camAnim.goalTarget.z;
        if (curRelZ * goalRelZ < -120) {
          camera.position.copy(camAnim.goalPos);
          controls.target.copy(camAnim.goalTarget);
          camAnim.active = false;
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camAnim.goalPos.x, 12, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camAnim.goalPos.y, 12, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camAnim.goalPos.z, 12, dt);
          if (
            camera.position.distanceToSquared(camAnim.goalPos) < 0.08 &&
            controls.target.distanceToSquared(camAnim.goalTarget) < 0.04
          ) {
            camera.position.copy(camAnim.goalPos);
            controls.target.copy(camAnim.goalTarget);
            camAnim.active = false;
          } else {
            keepRunning = true;
          }
        }
        needsRender = true;
      }

      if (controls.update()) {
        needsRender = true;
        keepRunning = true;
      }

      // Evaluate Node-Based Wave Motion Graph (quantized cleanly to 12 / 24 / 30 FPS)
      const wState = waveNodesRef.current;
      if (wState.playing && !isOrbiting) {
        waveClockSec += dt;
      }
      evaluateWaveNodes(waveClockSec, wState, waveOut);
      const fpsIntervalMs = Math.max(24, Math.round(1000 / (wState.fps || 24)));

      // Smooth Head Pitch/Yaw + Magnetic Always-Looking Eye Gaze (zero mesh rebuild, <0.08ms!)
      const tCur = threeRef.current;
      const allowLook =
        !isOrbiting &&
        dockTabRef.current !== 'hair' &&
        tCur !== null &&
        tCur.headPivotCache !== null;

      if (allowLook && tCur) {
        const mNdc = mouseNdcRef.current;
        const lookActive = mouseLookEnabledRef.current;
        const goalHeadYaw =
          (lookActive && wState.routeHeadFollow
            ? Math.max(-0.34, Math.min(0.34, mNdc.x * 0.34))
            : 0) + waveOut.headSwayYaw;
        const goalHeadPitch =
          (lookActive && wState.routeHeadFollow
            ? Math.max(-0.22, Math.min(0.24, -mNdc.y * 0.24))
            : 0) + waveOut.headNodOffset;
        const goalBreathY = waveOut.breathOffsetY;

        curHeadYaw = THREE.MathUtils.damp(curHeadYaw, goalHeadYaw, 8, dt);
        curHeadPitch = THREE.MathUtils.damp(curHeadPitch, goalHeadPitch, 8, dt);
        curBreathY = THREE.MathUtils.damp(curBreathY, goalBreathY, 8, dt);

        const goalEyeYaw =
          lookActive && wState.routeEyeLook
            ? Math.max(-0.38, Math.min(0.38, mNdc.x * 0.46 - curHeadYaw * 0.42))
            : 0;
        const goalEyePitch =
          lookActive && wState.routeEyeLook
            ? Math.max(-0.25, Math.min(0.25, -mNdc.y * 0.32 - curHeadPitch * 0.42))
            : 0;

        curEyeYaw = THREE.MathUtils.damp(curEyeYaw, goalEyeYaw, 14, dt);
        curEyePitch = THREE.MathUtils.damp(curEyePitch, goalEyePitch, 14, dt);

        const headMoved =
          Math.abs(curHeadYaw - appliedHeadYaw) > 0.0004 ||
          Math.abs(curHeadPitch - appliedHeadPitch) > 0.0004 ||
          Math.abs(curBreathY - appliedBreathY) > 0.004;

        if (headMoved && tCur.headPivotCache) {
          appliedHeadYaw = curHeadYaw;
          appliedHeadPitch = curHeadPitch;
          appliedBreathY = curBreathY;
          const piv = tCur.neckPivot;
          applyHeadPivotRotation(
            headMesh.geometry,
            tCur.headPivotCache,
            curHeadYaw,
            curHeadPitch,
            curBreathY
          );
          if (tCur.outlinePivotCache && outlineMesh.visible) {
            applyHeadPivotRotation(
              outlineMesh.geometry,
              tCur.outlinePivotCache,
              curHeadYaw,
              curHeadPitch,
              curBreathY
            );
          }
          applyPivotTransformToObject(eyesGroup, piv, curHeadYaw, curHeadPitch, curBreathY);
          applyPivotTransformToObject(animeFeaturesGroup, piv, curHeadYaw, curHeadPitch, curBreathY);
          applyPivotTransformToObject(hairGroup, piv, curHeadYaw, curHeadPitch, curBreathY);
          applyPivotTransformToObject(mayaHairGroup, piv, curHeadYaw, curHeadPitch, curBreathY);
          const hatGpu = mageParts.hat;
          if (hatGpu && hatGpu.mesh.visible) {
            applyPivotTransformToObject(hatGpu.mesh, piv, curHeadYaw, curHeadPitch, curBreathY);
            if (hatGpu.innerMesh) {
              applyPivotTransformToObject(hatGpu.innerMesh, piv, curHeadYaw, curHeadPitch, curBreathY);
            }
            if (hatGpu.outlineMesh) {
              applyPivotTransformToObject(hatGpu.outlineMesh, piv, curHeadYaw, curHeadPitch, curBreathY);
            }
            if (hatGpu.wireLines && hatGpu.wireLines.visible) {
              applyPivotTransformToObject(hatGpu.wireLines, piv, curHeadYaw, curHeadPitch, curBreathY);
            }
          }
          needsRender = true;
        }

        const nextEyeY = -Math.PI * 0.5 + curEyeYaw;
        if (
          Math.abs(eyeL.rotation.y - nextEyeY) > 0.0005 ||
          Math.abs(eyeL.rotation.x - curEyePitch) > 0.0005
        ) {
          eyeL.rotation.y = nextEyeY;
          eyeL.rotation.x = curEyePitch;
          eyeR.rotation.y = nextEyeY;
          eyeR.rotation.x = curEyePitch;
          needsRender = true;
        }

        const stillSettling =
          Math.abs(curHeadYaw - goalHeadYaw) > 0.0015 ||
          Math.abs(curHeadPitch - goalHeadPitch) > 0.0015 ||
          Math.abs(curEyeYaw - goalEyeYaw) > 0.0015 ||
          Math.abs(curEyePitch - goalEyePitch) > 0.0015;
        if (stillSettling) {
          keepRunning = true;
        } else if (wState.playing && wState.routeBreath && wState.amplitude > 0.01) {
          keepRunning = true;
          idleDelayMs = Math.max(idleDelayMs, isSoftGl ? 90 : fpsIntervalMs);
        }
      }

      if (characterProfileRef.current === 'magaAstral' && mageOutfitRef.current.enabled && !isOrbiting) {
        if (isSoftGl) {
          if (mageOutfitCtx.capeCloth.awakeFrames > 2) mageOutfitCtx.capeCloth.awakeFrames = 2;
          if (mageOutfitCtx.skirtCloth.awakeFrames > 2) mageOutfitCtx.skirtCloth.awakeFrames = 2;
        }
        Object.assign(outfitStepScratch, mageOutfitRef.current);
        outfitStepScratch.flow = mageOutfitRef.current.flow * waveOut.clothWaveFactor;
        if (stepProceduralMageOutfitCloth(mageOutfitCtx, dt, outfitStepScratch)) {
          const clothParts: MagePartName[] = ['cape', 'dress'];
          for (let ci = 0; ci < clothParts.length; ci++) {
            const pName = clothParts[ci];
            const srcPart = mageOutfitCtx.outfit.parts[pName];
            const gpuPart = mageParts[pName];
            if (!srcPart.visible || !gpuPart) continue;
            (gpuPart.posAttr.array as Float32Array).set(srcPart.pos);
            (gpuPart.normAttr.array as Float32Array).set(srcPart.norms);
            gpuPart.posAttr.needsUpdate = true;
            gpuPart.normAttr.needsUpdate = true;
          }
          needsRender = true;
          keepRunning = true;
        }
      }

      // Step Maya Redhead Long Wavy Hair secondary sway OR 3-State Shoulder Bob Hair
      const activeHair = hairStateRef.current;
      if (characterProfileRef.current === 'mayaRuiva' && activeHair.enabled && !isOrbiting) {
        const mHair = mayaHairDataRef.current;
        const mPosAttr = mayaHairMesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (mHair && mPosAttr && mPosAttr.count === mHair.hairVertCount) {
          const motionScale = activeHair.motionAmount * waveOut.hairWaveFactor;
          if (motionScale > 0.005) {
            const hairIntervalMs = isSoftGl ? 105 : fpsIntervalMs;
            if (now - lastHairStepTime >= hairIntervalMs) {
              lastHairStepTime = now;
              stepMayaRedheadHair(mHair, waveClockSec, motionScale);
              (mPosAttr.array as Float32Array).set(mHair.hairPos);
              mPosAttr.needsUpdate = true;
              needsRender = true;
            }
            keepRunning = true;
            idleDelayMs = isSoftGl ? 95 : Math.max(24, fpsIntervalMs - 4);
          }
        }
      } else if (characterProfileRef.current === 'magaAstral' && activeHair.enabled && !isOrbiting) {
        const hatCurrentlyOn =
          dockTabRef.current === 'hair'
            ? mageOutfitRef.current.hatEnabled
            : mageOutfitRef.current.enabled && mageOutfitRef.current.hatEnabled;
        const hairTransitioning =
          hatCurrentlyOn !== hairCtx.lastHatActive ||
          hairCtx.unfluffTimer > 0 ||
          Math.abs(hairCtx.hatPress - (hatCurrentlyOn ? 1 : 0)) > 0.002;
        const hairIntervalMs = hairTransitioning ? 14 : isSoftGl ? 110 : fpsIntervalMs;

        Object.assign(hairStepScratch, activeHair);
        hairStepScratch.motionAmount = activeHair.motionAmount * waveOut.hairWaveFactor;

        if (now - lastHairStepTime >= hairIntervalMs) {
          const hairDt = lastHairStepTime > 0 ? Math.min(0.05, (now - lastHairStepTime) * 0.001) : dt;
          lastHairStepTime = now;
          if (stepProceduralShoulderHair(hairCtx, hairDt, hatCurrentlyOn, hairStepScratch)) {
            (hairGpu.posAttr.array as Float32Array).set(hairCtx.pos);
            hairGpu.posAttr.needsUpdate = true;
            if (hairCtx.normsDirty) {
              (hairGpu.normAttr.array as Float32Array).set(hairCtx.norms);
              hairGpu.normAttr.needsUpdate = true;
              hairCtx.normsDirty = false;
            }
            needsRender = true;
            keepRunning = true;
            if (!hairTransitioning) idleDelayMs = isSoftGl ? 95 : Math.max(24, fpsIntervalMs - 4);
          }
        } else if (hairStepScratch.motionAmount > 0.005 || hairTransitioning) {
          keepRunning = true;
          if (!hairTransitioning) idleDelayMs = Math.max(16, hairIntervalMs - (now - lastHairStepTime));
        }
      }

      // Live 60 FPS Spatial 3D Painted-Triangle Expressions (Auto-Blink, Talking & Manual Sliders)
      if (characterProfileRef.current === 'urbanExplorer') {
        const rig = spatialRigRef.current;
        const fPose = spatialFacePoseRef.current;
        const talkOn = spatialTalkDemoRef.current;
        if (rig && rig.triCount > 0) {
          let autoBlinkAmt = 0;
          if (fPose.autoBlink) {
            const cycle = (now * 0.001) % 3.8;
            if (cycle > 3.56) {
              const p = (cycle - 3.56) / 0.24;
              autoBlinkAmt = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
            }
          }
          let talkBoost = 0;
          if (talkOn) {
            const tSec = now * 0.001;
            talkBoost =
              Math.abs(Math.sin(tSec * 6.8)) * 0.46 +
              Math.abs(Math.sin(tSec * 11.3 + 0.9)) * 0.28;
          }

          if (fPose.autoBlink || talkOn) {
            applySpatialFaceExpression(rig, fPose, autoBlinkAmt, talkBoost);
            if (rig.bodyRig) {
              applySpatialBodyAndHandPose(
                rig.restPos,
                rig.livePos,
                rig.liveNorm,
                rig.wireLive,
                rig.bodyRig,
                spatialBodyPoseRef.current
              );
            }
            const posAttr = previewBodySolidMesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
            const normAttr = previewBodySolidMesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
            const wirePosAttr = previewBodyWireLines.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
            if (posAttr && (posAttr.array as Float32Array).length === rig.livePos.length) {
              (posAttr.array as Float32Array).set(rig.livePos);
              posAttr.needsUpdate = true;
            }
            if (normAttr && (normAttr.array as Float32Array).length === rig.liveNorm.length) {
              (normAttr.array as Float32Array).set(rig.liveNorm);
              normAttr.needsUpdate = true;
            }
            if (
              previewBodyWireLines.visible &&
              wirePosAttr &&
              (wirePosAttr.array as Float32Array).length === rig.wireLive.length
            ) {
              (wirePosAttr.array as Float32Array).set(rig.wireLive);
              wirePosAttr.needsUpdate = true;
            }
            needsRender = true;
            keepRunning = true;
            if (!talkOn && autoBlinkAmt < 0.001) {
              idleDelayMs = isSoftGl ? 110 : 48;
            }
          }
        }
      }

      if (needsRender) {
        needsRender = false;
        renderer.render(scene, camera);
      }

      if (keepRunning) {
        scheduleNext(idleDelayMs);
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (isDisposed || isOrbiting || !mouseLookEnabledRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
      mouseNdcRef.current.x = Math.max(-1, Math.min(1, nx));
      mouseNdcRef.current.y = Math.max(-1, Math.min(1, ny));
      requestRender();
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove, { passive: true });

    const onControlChange = () => requestRender();
    const onControlStart = () => {
      isOrbiting = true;
      camAnim.active = false;
      if (softTimerId) {
        window.clearTimeout(softTimerId);
        softTimerId = 0;
      }
      requestRender();
    };
    const onControlEnd = () => {
      isOrbiting = false;
      requestRender();
    };
    controls.addEventListener('change', onControlChange);
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    const resizeObs = new ResizeObserver(() => {
      if (isDisposed || !container) return;
      const nw = Math.max(1, container.clientWidth);
      const nh = Math.max(1, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      requestRender();
    });
    resizeObs.observe(container);

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      headGroup,
      headMesh,
      outlineMesh,
      wireMesh,
      guidesGroup,
      animeFeaturesGroup,
      eyesGroup,
      eyeL,
      eyeR,
      urbanEyeTex,
      grayPreviewGroup,
      previewBodySolidMesh,
      previewFaceSolidMesh,
      previewBodyWireLines,
      previewHairSolidMesh,
      previewHairLines,
      previewHoodieSolidMesh,
      previewHoodieLines,
      previewCargoSolidMesh,
      previewCargoLines,
      previewPlumbLines,
      previewLmMesh,
      mageOutfitGroup,
      mageOutfitCtx,
      mageParts,
      mageLastColorSig: '',
      clothWeaveTex,
      mageFabricMat,
      mageInnerMat,
      magePettiInnerMat,
      mageMetalMat,
      mageLeatherWoodMat,
      mageCrystalMat,
      mageOutlineMat,
      mageWireMat,
      hairGroup,
      hairBenchGroup,
      hairCtx,
      hairGpu,
      hairMat,
      hairWireMat,
      mayaEyeTex,
      mayaHairGroup,
      mayaHairMesh,
      mayaHairOutlineMesh,
      mayaHairWireLines,
      mayaClipMesh,
      mayaOutfitGroup,
      mayaFabricMesh,
      mayaFabricOutlineMesh,
      mayaLeatherMesh,
      mayaLeatherOutlineMesh,
      mayaMetalMesh,
      mayaHairMat,
      mayaFabricMat,
      mayaLeatherMat,
      mayaBrassMat,
      guideHeadMat,
      hairLastColorSig: '',
      grid,
      symLine,
      grid3dGroup,
      grid3dLines,
      mirrorSeamLines,
      grid3dBoundsSig: '',
      orthoCageGroup,
      orthoPlanes: {
        front: orthoFrontPlane,
        side: orthoSidePlane,
        back: orthoBackPlane,
      },
      orthoMats: {
        front: orthoFrontMat,
        side: orthoSideMat,
        back: orthoBackMat,
      },
      orthoContourLines,
      orthoSideContourLines,
      orthoTextures,
      orthoAspects,
      ensureOrthoCageLoaded,
      rigOverlayGroup,
      rigJointMesh,
      rigBoneLines,
      headPivotCache: null,
      outlinePivotCache: null,
      neckPivot: [0, -39, -5],
      resetDynamicLookPose,
      refPlane,
      animeSkinMat,
      clayMat,
      zoneMat,
      normalMat,
      outlineMat,
      wireMat,
      eyeMat,
      eyeTex,
      refMat,
      refTex,
      envRT,
      isSoftGl,
      camAnim,
      requestRender,
    };

    requestRender();

    return () => {
      isDisposed = true;
      if (softTimerId) window.clearTimeout(softTimerId);
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();

      headMesh.geometry.dispose();
      outlineMesh.geometry.dispose();
      wireMesh.geometry.dispose();
      eyeGeom.dispose();
      refPlaneGeom.dispose();
      orthoUnitPlane.dispose();
      orthoFrontMat.dispose();
      orthoBackMat.dispose();
      orthoSideMat.dispose();
      orthoContourLines.geometry.dispose();
      orthoContourMat.dispose();
      orthoSideContourLines.geometry.dispose();
      orthoSideContourMat.dispose();
      if (orthoTextures.front) orthoTextures.front.dispose();
      if (orthoTextures.side) orthoTextures.side.dispose();
      if (orthoTextures.back) orthoTextures.back.dispose();
      grid3dLines.geometry.dispose();
      grid3dMat.dispose();
      mirrorSeamLines.geometry.dispose();
      mirrorSeamMat.dispose();
      rigJointGeom.dispose();
      rigJointMat.dispose();
      rigBoneGeom.dispose();
      rigBoneMat.dispose();
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
      else grid.material.dispose();
      symLineGeom.dispose();
      symLineMat.dispose();
      animeSkinMat.dispose();
      clayMat.dispose();
      zoneMat.dispose();
      normalMat.dispose();
      outlineMat.dispose();
      wireMat.dispose();
      eyeMat.dispose();
      eyeTex.dispose();
      urbanEyeTex.dispose();
      previewBodySolidMesh.geometry.dispose();
      previewBodySolidMat.dispose();
      previewBodyWireLines.geometry.dispose();
      previewBodyWireMat.dispose();
      previewHairSolidMesh.geometry.dispose();
      previewHairSolidMat.dispose();
      previewHoodieSolidMesh.geometry.dispose();
      previewHoodieSolidMat.dispose();
      previewCargoSolidMesh.geometry.dispose();
      previewCargoSolidMat.dispose();
      previewPlumbLines.geometry.dispose();
      previewPlumbMat.dispose();
      previewHairLines.geometry.dispose();
      previewHairMat.dispose();
      previewHoodieLines.geometry.dispose();
      previewHoodieMat.dispose();
      previewCargoLines.geometry.dispose();
      previewCargoMat.dispose();
      previewLmGeom.dispose();
      previewLmMat.dispose();
      refMat.dispose();
      if (threeRef.current?.refTex) threeRef.current.refTex.dispose();

      // Dispose adaptive Mage Outfit geometries, materials & weave texture
      const mKeys = Object.keys(mageParts) as MagePartName[];
      for (let i = 0; i < mKeys.length; i++) {
        const g = mageParts[mKeys[i]];
        if (!g) continue;
        g.geo.dispose();
        if (g.innerGeo && g.innerGeo !== g.geo) g.innerGeo.dispose();
        g.wireGeo.dispose();
      }
      clothWeaveTex.dispose();
      mageFabricMat.dispose();
      mageInnerMat.dispose();
      magePettiInnerMat.dispose();
      mageMetalMat.dispose();
      mageLeatherWoodMat.dispose();
      mageCrystalMat.dispose();
      mageOutlineMat.dispose();
      mageWireMat.dispose();
      hairGeo.dispose();
      hairWireGeo.dispose();
      hairMat.dispose();
      hairWireMat.dispose();
      mayaEyeTex.dispose();
      mayaHairMesh.geometry.dispose();
      mayaHairWireLines.geometry.dispose();
      mayaClipMesh.geometry.dispose();
      mayaFabricMesh.geometry.dispose();
      mayaLeatherMesh.geometry.dispose();
      mayaMetalMesh.geometry.dispose();
      mayaHairMat.dispose();
      mayaFabricMat.dispose();
      mayaLeatherMat.dispose();
      mayaBrassMat.dispose();
      guideHeadMat.dispose();
      hairBenchGrid.geometry.dispose();
      if (Array.isArray(hairBenchGrid.material)) hairBenchGrid.material.forEach((m) => m.dispose());
      else hairBenchGrid.material.dispose();
      benchAxisX.geometry.dispose();
      benchAxisZ.geometry.dispose();
      benchPlumb.geometry.dispose();
      benchCrossMat.dispose();
      benchPlumbMat.dispose();

      guidesGroup.traverse((obj) => {
        if (obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      animeFeaturesGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      grayPreviewGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      envRT.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, [open]);

  // Sync either Preview Mode (V2 1650v Face + General 1->8 Mesh Wireframes) OR Maga (Salva)
  useEffect(() => {
    const t = threeRef.current;
    if (!open || !t) return;

    const isPreviewMode = characterProfile === 'urbanExplorer';
    const isMayaMode = characterProfile === 'mayaRuiva';
    const isHairBench = !isPreviewMode && !isMayaMode && dockTab === 'hair';
    const showBodyOnBench = !isPreviewMode && (!isHairBench || wigViewMode === 'character');
    const showGuideHeadOnBench = !isPreviewMode && isHairBench && wigViewMode === 'guideHead';

    // Neutral light studio background for Maya (per prompt) vs dark studio for other profiles
    const wantBgHex = isMayaMode ? 0xf2ede4 : 0x0c1322;
    if (!(t.scene.background instanceof THREE.Color) || t.scene.background.getHex() !== wantBgHex) {
      t.scene.background = new THREE.Color(wantBgHex);
    }
    t.outlineMat.color.setHex(isMayaMode ? 0x3a241e : 0x45283a);

    // Reset dynamic look matrices cleanly before refreshing geometry
    t.resetDynamicLookPose();

    const wantEyeTex = isPreviewMode
      ? t.urbanEyeTex
      : isMayaMode
      ? t.mayaEyeTex
      : t.eyeTex;
    if (t.eyeMat.map !== wantEyeTex) {
      t.eyeMat.map = wantEyeTex;
      t.eyeMat.needsUpdate = true;
    }

    if (isPreviewMode) {
      t.headMesh.visible = false;
      t.outlineMesh.visible = false;
      t.wireMesh.visible = false;
      t.guidesGroup.visible = false;
      t.animeFeaturesGroup.visible = false;
      t.eyesGroup.visible = false;
      t.mageOutfitGroup.visible = false;
      t.hairGroup.visible = false;
      t.mayaHairGroup.visible = false;
      t.mayaOutfitGroup.visible = false;
      t.hairBenchGroup.visible = false;
      t.rigOverlayGroup.visible = false;
      t.headPivotCache = null;
      t.outlinePivotCache = null;

      t.grayPreviewGroup.visible = true;

      // Hide legacy sub-meshes unused by the 100% from-scratch painted-triangle head engine
      t.previewFaceSolidMesh.visible = false;
      t.previewHairSolidMesh.visible = false;
      t.previewHoodieSolidMesh.visible = false;
      t.previewCargoSolidMesh.visible = false;
      t.previewPlumbLines.visible = false;
      t.previewHairLines.visible = false;
      t.previewHoodieLines.visible = false;
      t.previewCargoLines.visible = false;

      const rig = spatialBuild.mesh;
      if (rig.triCount > 0) {
        applySpatialFaceExpression(rig, spatialFacePoseRef.current, 0, 0);
        if (rig.bodyRig) {
          applySpatialBodyAndHandPose(
            rig.restPos,
            rig.livePos,
            rig.liveNorm,
            rig.wireLive,
            rig.bodyRig,
            spatialBodyPoseRef.current
          );
        }
      }

      const sg = new THREE.BufferGeometry();
      if (rig.livePos.length >= 9) {
        const posAttr = new THREE.BufferAttribute(new Float32Array(rig.livePos), 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        const normAttr = new THREE.BufferAttribute(new Float32Array(rig.liveNorm), 3);
        normAttr.setUsage(THREE.DynamicDrawUsage);
        const colAttr = new THREE.BufferAttribute(new Float32Array(rig.colors), 3);
        sg.setAttribute('position', posAttr);
        sg.setAttribute('normal', normAttr);
        sg.setAttribute('color', colAttr);
      }
      t.previewBodySolidMesh.geometry.dispose();
      t.previewBodySolidMesh.geometry = sg;
      t.previewBodySolidMesh.visible = showV2FacePreview && rig.triCount > 0;

      const wg = new THREE.BufferGeometry();
      if (rig.wireLive.length >= 6) {
        const wPos = new THREE.BufferAttribute(new Float32Array(rig.wireLive), 3);
        wPos.setUsage(THREE.DynamicDrawUsage);
        wg.setAttribute('position', wPos);
      }
      t.previewBodyWireLines.geometry.dispose();
      t.previewBodyWireLines.geometry = wg;
      t.previewBodyWireLines.visible = showWire && rig.triCount > 0;

      const showLmNow = showPreviewLandmarks3D || previewStep === 1;
      const lmPts = showLmNow ? spatialBuild.landmarkPoints3D : [];
      const count = Math.min(148, lmPts.length);
      t.previewLmMesh.count = count;
      t.previewLmMesh.visible = count > 0;
      for (let i = 0; i < count; i++) {
        const pt = lmPts[i];
        _tmpPreviewMatrix.makeScale(pt.radius, pt.radius, pt.radius);
        _tmpPreviewMatrix.setPosition(pt.x, pt.y, pt.z);
        t.previewLmMesh.setMatrixAt(i, _tmpPreviewMatrix);
        _tmpPreviewColor.setHex(pt.colorHex);
        t.previewLmMesh.setColorAt(i, _tmpPreviewColor);
      }
      if (count > 0) {
        t.previewLmMesh.instanceMatrix.needsUpdate = true;
        if (t.previewLmMesh.instanceColor) t.previewLmMesh.instanceColor.needsUpdate = true;
      }
    } else {
      t.grayPreviewGroup.visible = false;

      // 1. Update sculpted head geometry + subtle inverted-hull anime/Fortiche silhouette outline
      const { mainGeom, outlineGeom } = buildHeadBufferGeometry(
        headData,
        shading,
        params.blushStrength,
        showGuideHeadOnBench,
        mirrorHalfMode && !showGuideHeadOnBench,
        isMayaMode ? computeMayaSkinVertexColor : computeAnimeSkinVertexColor
      );
      t.headMesh.geometry.dispose();
      t.headMesh.geometry = mainGeom;
      t.headMesh.visible = showBodyOnBench || showGuideHeadOnBench;
      t.headMesh.material = showGuideHeadOnBench
        ? t.guideHeadMat
        : shading === 'anime'
        ? t.animeSkinMat
        : shading === 'normals'
        ? t.normalMat
        : shading === 'zones'
        ? t.zoneMat
        : t.clayMat;

      t.outlineMesh.geometry.dispose();
      t.outlineMesh.geometry = outlineGeom;
      t.outlineMesh.visible = showBodyOnBench && showOutline && shading === 'anime' && step >= 5;

      // Precompute lightweight neck-pivot deform caches for smooth head mouse tracking (<0.08ms/frame)
      t.neckPivot = skeletonSnap.neckPivot;
      t.headPivotCache = showBodyOnBench ? buildHeadPivotDeformCache(mainGeom, skeletonSnap.neckPivot) : null;
      t.outlinePivotCache = showBodyOnBench ? buildHeadPivotDeformCache(outlineGeom, skeletonSnap.neckPivot) : null;

      // 2. Update diagonal-losango wireframe
      const nextWire = buildWireframeGeometry(headData, showGuideHeadOnBench);
      t.wireMesh.geometry.dispose();
      t.wireMesh.geometry = nextWire;
      t.wireMesh.visible = showGuideHeadOnBench ? true : showBodyOnBench && showWire;

      // 3. Rebuild finished 3D anime facial elements (lashes, crease, eyebrows, mouth, lip & nose accent)
      while (t.animeFeaturesGroup.children.length > 0) {
        const child = t.animeFeaturesGroup.children[0];
        t.animeFeaturesGroup.remove(child);
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      }
      t.animeFeaturesGroup.visible = showBodyOnBench && showAnimeFinish;
    if (!isPreviewMode && showAnimeFinish) {
      for (const part of animeFinish.parts) {
        if (part.positions.length === 0) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
        const col = new THREE.Color(
          part.color[0] / 255,
          part.color[1] / 255,
          part.color[2] / 255
        );
        const m = new THREE.MeshBasicMaterial({
          color: col,
          transparent: part.opacity < 0.99,
          opacity: part.opacity,
          side: THREE.DoubleSide,
          depthWrite: part.opacity >= 0.95,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const mesh = new THREE.Mesh(g, m);
        mesh.renderOrder = part.id === 'upperLash' || part.id === 'mouthLine' ? 3 : 2;
        t.animeFeaturesGroup.add(mesh);
      }
    }

    // 4. Update 3D color-coded anatomical edge-loop guides (mirrored across X=0)
    while (t.guidesGroup.children.length > 0) {
      const child = t.guidesGroup.children[0];
      t.guidesGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }
    t.guidesGroup.visible = !isPreviewMode && showGuides;
    if (!isPreviewMode && showGuides) {
      for (const guide of headData.guides) {
        const col = ZONE_HEX[guide.zone] ?? 0x38bdf8;
        const mat = new THREE.LineBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.92,
        });
        const ptsL = guide.points.map(([x, y, z]) => new THREE.Vector3(x, y, z + 0.24));
        if (guide.closed && ptsL.length > 2) ptsL.push(ptsL[0].clone());
        const gL = new THREE.BufferGeometry().setFromPoints(ptsL);
        t.guidesGroup.add(new THREE.Line(gL, mat));

        const isMidline = guide.points.every(([x]) => Math.abs(x) < 0.05);
        if (!isMidline) {
          const ptsR = guide.points.map(([x, y, z]) => new THREE.Vector3(-x, y, z + 0.24));
          if (guide.closed && ptsR.length > 2) ptsR.push(ptsR[0].clone());
          const gR = new THREE.BufferGeometry().setFromPoints(ptsR);
          t.guidesGroup.add(new THREE.Line(gR, mat.clone()));
        }
      }
    }

      // 5. Seat golden anime eyeballs cleanly behind the 3D eyelids (zero clipping!)
      const [ex, ey, ez] = animeFinish.eyeCenterL;
      const [erx, ery, erz] = animeFinish.eyeRadiusXYZ;
      t.eyeL.position.set(ex, ey, ez);
      t.eyeL.scale.set(erx, ery, erz);
      t.eyeR.position.set(-ex, ey, ez);
      t.eyeR.scale.set(erx, ery, erz);
      t.eyesGroup.visible = showBodyOnBench && showEyes && step >= 2;
    }

    // 6. Keep studio floor grid & symmetry line flush beneath lowest mesh vertex (or show dedicated Wig Workbench grid)
    let floorBaseY = isPreviewMode ? -128 : LEGACY_GRAY_FIG_BOT_Y;
    let crownTopY = isPreviewMode ? 120 : LEGACY_GRAY_FIG_TOP_Y;
    if (!isPreviewMode) {
      let minY = Infinity;
      let crownY = -Infinity;
      for (let i = 0; i < headData.verts.length; i++) {
        const v = headData.verts[i];
        if (v.y < minY) minY = v.y;
        if (Math.abs(v.x) < 28 && v.y < 52 && v.y > crownY) crownY = v.y;
      }
      floorBaseY = Number.isFinite(minY) ? minY : -426;
      crownTopY = Number.isFinite(crownY) ? crownY : 40.4;
    }
    t.grid.position.y = floorBaseY - 0.3;
    t.symLine.position.y = floorBaseY - 0.1;
    t.grid.visible = !isPreviewMode && !isHairBench && !showGrid3D;
    t.symLine.visible = !isPreviewMode && !isHairBench && !showGrid3D;
    t.hairBenchGroup.visible = isHairBench;

    // 6b. 3D Volumetric Coordinate Grid Cage (XZ floor + XY back + YZ side + X=0 mirror seam)
    t.grid3dGroup.visible = !isHairBench && showGrid3D;
    const gSig = `${Math.round(floorBaseY)}_${Math.round(crownTopY)}`;
    if (gSig !== t.grid3dBoundsSig) {
      t.grid3dBoundsSig = gSig;
      const nextGrid3d = buildVolumetricGrid3DGeometry(floorBaseY - 0.3, crownTopY + 36, 168, 33.6);
      t.grid3dLines.geometry.dispose();
      t.grid3dLines.geometry = nextGrid3d.gridGeom;
      t.mirrorSeamLines.geometry.dispose();
      t.mirrorSeamLines.geometry = nextGrid3d.mirrorSeamGeom;
    }

    // 6c. Full Anatomical X-Ray Skeleton Overlay
    t.rigOverlayGroup.visible = !isPreviewMode && !isHairBench && showSkeletonRig;
    if (t.rigOverlayGroup.visible) {
      syncSkeletonOverlayGPU(skeletonSnap, t.rigJointMesh, t.rigBoneLines);
    }

    // 7. Reference mode: 3-View Orthographic Cage OR 2D sheet OR Off (zero ready-made 3D base meshes!)
    const showingCage = !isPreviewMode && !isHairBench && refMode === 'cage3d';
    t.orthoCageGroup.visible = showingCage;
    if (showingCage) {
      t.ensureOrthoCageLoaded();
      const figH = Math.max(120, crownTopY - floorBaseY);
      const midY = (crownTopY + floorBaseY) * 0.5;
      t.orthoPlanes.front.position.set(0, midY, -54);
      t.orthoPlanes.front.scale.set(figH * t.orthoAspects.front, figH, 1);
      t.orthoPlanes.back.position.set(0, midY, 54);
      t.orthoPlanes.back.scale.set(figH * t.orthoAspects.back, figH, 1);
      t.orthoPlanes.side.position.set(-96, midY, 0);
      t.orthoPlanes.side.scale.set(figH * t.orthoAspects.side, figH, 1);
      t.orthoMats.front.opacity = refOpacity * 0.86;
      t.orthoMats.back.opacity = refOpacity * 0.86;
      t.orthoMats.side.opacity = refOpacity * 0.82;
      t.orthoContourLines.visible = false;
      t.orthoSideContourLines.visible = false;
    }

    t.refPlane.visible = !isPreviewMode && !isHairBench && refMode === 'side';
    t.refMat.opacity = refOpacity;
    if (refMode === 'side' && !isPreviewMode) {
      t.refPlane.position.set(-158, -194, -12);
      t.refPlane.scale.set(1, 1, 1);
    }

    // 8 & 9. Maya Redhead Long Wavy Half-Up Hair & Urban Outfit OR Maga Outfit & Bob Wig
    if (isMayaMode) {
      t.mageOutfitGroup.visible = false;
      t.hairGroup.visible = false;

      // Sync Maya's custom long wavy copper-red half-up ponytail hair + brass barrette
      const hVis = hairState.enabled && step >= 6 && Boolean(mayaHairData);
      t.mayaHairGroup.visible = hVis;
      if (hVis && mayaHairData) {
        const hg = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(new Float32Array(mayaHairData.hairPos), 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        hg.setAttribute('position', posAttr);
        hg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(mayaHairData.hairNorms), 3));
        const colLinear = new Float32Array(mayaHairData.hairColors.length);
        for (let v = 0; v < mayaHairData.hairVertCount; v++) {
          const i3 = v * 3;
          _tmpOutfitColor.setRGB(
            mayaHairData.hairColors[i3],
            mayaHairData.hairColors[i3 + 1],
            mayaHairData.hairColors[i3 + 2],
            THREE.SRGBColorSpace
          );
          colLinear[i3] = _tmpOutfitColor.r;
          colLinear[i3 + 1] = _tmpOutfitColor.g;
          colLinear[i3 + 2] = _tmpOutfitColor.b;
        }
        hg.setAttribute('color', new THREE.BufferAttribute(colLinear, 3));
        hg.setIndex(new THREE.BufferAttribute(mayaHairData.hairIndices, 1));
        t.mayaHairMesh.geometry.dispose();
        t.mayaHairMesh.geometry = hg;
        t.mayaHairOutlineMesh.geometry = hg;
        t.mayaHairOutlineMesh.visible = showOutline && shading === 'anime';

        const hwg = new THREE.BufferGeometry();
        hwg.setAttribute('position', posAttr);
        hwg.setIndex(new THREE.BufferAttribute(mayaHairData.hairWireIndices, 1));
        t.mayaHairWireLines.geometry.dispose();
        t.mayaHairWireLines.geometry = hwg;
        t.mayaHairWireLines.visible = showHairWire || showOutfitWire;

        const cg = new THREE.BufferGeometry();
        cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mayaHairData.clipPos), 3));
        cg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(mayaHairData.clipNorms), 3));
        const clipColLin = new Float32Array(mayaHairData.clipColors.length);
        for (let v = 0; v < mayaHairData.clipColors.length; v += 3) {
          _tmpOutfitColor.setRGB(
            mayaHairData.clipColors[v],
            mayaHairData.clipColors[v + 1],
            mayaHairData.clipColors[v + 2],
            THREE.SRGBColorSpace
          );
          clipColLin[v] = _tmpOutfitColor.r;
          clipColLin[v + 1] = _tmpOutfitColor.g;
          clipColLin[v + 2] = _tmpOutfitColor.b;
        }
        cg.setAttribute('color', new THREE.BufferAttribute(clipColLin, 3));
        cg.setIndex(new THREE.BufferAttribute(mayaHairData.clipIndices, 1));
        t.mayaClipMesh.geometry.dispose();
        t.mayaClipMesh.geometry = cg;
      }

      // Sync Maya's custom Urban Adventurer Outfit (Moss Jacket, Cream Tank, Charcoal Cargo, Leather Belt & Boots, Brass Buckle)
      const oVis = showMayaOutfit && step >= 16 && Boolean(mayaOutfitData);
      t.mayaOutfitGroup.visible = oVis;
      if (oVis && mayaOutfitData) {
        const buildColoredGeo = (
          pos: Float32Array,
          norms: Float32Array,
          cols: Float32Array,
          indices: Uint32Array
        ) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
          g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
          const lin = new Float32Array(cols.length);
          for (let i = 0; i < cols.length; i += 3) {
            _tmpOutfitColor.setRGB(cols[i], cols[i + 1], cols[i + 2], THREE.SRGBColorSpace);
            lin[i] = _tmpOutfitColor.r;
            lin[i + 1] = _tmpOutfitColor.g;
            lin[i + 2] = _tmpOutfitColor.b;
          }
          g.setAttribute('color', new THREE.BufferAttribute(lin, 3));
          g.setIndex(new THREE.BufferAttribute(indices, 1));
          return g;
        };

        const fg = buildColoredGeo(
          mayaOutfitData.fabricPos,
          mayaOutfitData.fabricNorms,
          mayaOutfitData.fabricColors,
          mayaOutfitData.fabricIndices
        );
        t.mayaFabricMesh.geometry.dispose();
        t.mayaFabricMesh.geometry = fg;
        t.mayaFabricOutlineMesh.geometry = fg;
        t.mayaFabricOutlineMesh.visible = showOutline && shading === 'anime';

        const lg = buildColoredGeo(
          mayaOutfitData.leatherPos,
          mayaOutfitData.leatherNorms,
          mayaOutfitData.leatherColors,
          mayaOutfitData.leatherIndices
        );
        t.mayaLeatherMesh.geometry.dispose();
        t.mayaLeatherMesh.geometry = lg;
        t.mayaLeatherOutlineMesh.geometry = lg;
        t.mayaLeatherOutlineMesh.visible = showOutline && shading === 'anime';

        const mg = buildColoredGeo(
          mayaOutfitData.metalPos,
          mayaOutfitData.metalNorms,
          mayaOutfitData.metalColors,
          mayaOutfitData.metalIndices
        );
        t.mayaMetalMesh.geometry.dispose();
        t.mayaMetalMesh.geometry = mg;
      }
    } else if (!isPreviewMode) {
      t.mayaHairGroup.visible = false;
      t.mayaOutfitGroup.visible = false;

      const outfit = updateProceduralMageOutfit(t.mageOutfitCtx, headData, params, step, mageOutfit);
      const mPal = MAGE_OUTFIT_PALETTES[mageOutfit.color] || MAGE_OUTFIT_PALETTES.ametista;
      t.mageInnerMat.color.setRGB(
        (mPal.fabricDeep[0] * 0.45 + mPal.innerNavy[0] * 0.55) / 255,
        (mPal.fabricDeep[1] * 0.45 + mPal.innerNavy[1] * 0.55) / 255,
        (mPal.fabricDeep[2] * 0.45 + mPal.innerNavy[2] * 0.55) / 255,
        THREE.SRGBColorSpace
      );
      t.mageCrystalMat.emissive.setRGB(
        mPal.crystalEmissive[0] / 255,
        mPal.crystalEmissive[1] / 255,
        mPal.crystalEmissive[2] / 255,
        THREE.SRGBColorSpace
      );

      const syncColors = outfit.lastColorSig !== t.mageLastColorSig;
      if (syncColors) {
        t.mageLastColorSig = outfit.lastColorSig;
      }

      const hatAloneOnBench = isHairBench && !showBodyOnBench && mageOutfit.hatEnabled;
      t.mageOutfitGroup.visible = showBodyOnBench ? mageOutfit.enabled : hatAloneOnBench;
      for (let i = 0; i < outfit.partOrder.length; i++) {
        const partName = outfit.partOrder[i];
        const part = outfit.parts[partName];
        const gpu = t.mageParts[partName];
        if (!gpu) continue;

        const vis = showBodyOnBench
          ? mageOutfit.enabled && part.visible
          : hatAloneOnBench && partName === 'hat' && part.visible;
        gpu.mesh.visible = vis;
        if (gpu.innerMesh) gpu.innerMesh.visible = vis;
        if (gpu.outlineMesh) gpu.outlineMesh.visible = vis && showOutline && shading === 'anime';
        gpu.wireLines.visible = vis && showOutfitWire;

        if (!vis) continue;

        (gpu.posAttr.array as Float32Array).set(part.pos);
        (gpu.normAttr.array as Float32Array).set(part.norms);
        gpu.posAttr.needsUpdate = true;
        gpu.normAttr.needsUpdate = true;

        if (syncColors) {
          const srcCol = part.colors;
          const dstCol = gpu.colAttr.array as Float32Array;
          const V = part.vertCount;
          for (let v = 0; v < V; v++) {
            const i3 = v * 3;
            _tmpOutfitColor.setRGB(srcCol[i3], srcCol[i3 + 1], srcCol[i3 + 2], THREE.SRGBColorSpace);
            dstCol[i3] = _tmpOutfitColor.r;
            dstCol[i3 + 1] = _tmpOutfitColor.g;
            dstCol[i3 + 2] = _tmpOutfitColor.b;
          }
          gpu.colAttr.needsUpdate = true;
        }
      }

      const hatCurrentlyOn = isHairBench
        ? mageOutfit.hatEnabled
        : mageOutfit.enabled && mageOutfit.hatEnabled;
      buildProceduralShoulderHairRest(t.hairCtx, headData, params, hairState);
      stepProceduralShoulderHair(t.hairCtx, 0.016, hatCurrentlyOn, hairState);

      const hVis = hairState.enabled && (isHairBench || step >= 12);
      t.hairGroup.visible = hVis;
      t.hairGpu.mesh.visible = hVis;
      if (t.hairGpu.outlineMesh) t.hairGpu.outlineMesh.visible = hVis && showOutline && shading === 'anime';
      t.hairGpu.wireLines.visible = hVis && (isHairBench ? showHairWire : showOutfitWire);

      if (hVis) {
        (t.hairGpu.posAttr.array as Float32Array).set(t.hairCtx.pos);
        (t.hairGpu.normAttr.array as Float32Array).set(t.hairCtx.norms);
        t.hairGpu.posAttr.needsUpdate = true;
        t.hairGpu.normAttr.needsUpdate = true;

        const hairColorSig = `${hairState.color}_${hairState.style || 'shoulder'}_${step}`;
        if (t.hairLastColorSig !== hairColorSig) {
          t.hairLastColorSig = hairColorSig;
          const srcCol = t.hairCtx.colors;
          const dstCol = t.hairGpu.colAttr.array as Float32Array;
          for (let v = 0; v < t.hairCtx.vertCount; v++) {
            const i3 = v * 3;
            _tmpOutfitColor.setRGB(srcCol[i3], srcCol[i3 + 1], srcCol[i3 + 2], THREE.SRGBColorSpace);
            dstCol[i3] = _tmpOutfitColor.r;
            dstCol[i3 + 1] = _tmpOutfitColor.g;
            dstCol[i3 + 2] = _tmpOutfitColor.b;
          }
          t.hairGpu.colAttr.needsUpdate = true;
        }
      }
    }

    t.requestRender();
  }, [
    open,
    characterProfile,
    spatialBuild,
    previewStep,
    showV2FacePreview,
    showPreviewLandmarks3D,
    headData,
    animeFinish,
    mayaHairData,
    mayaOutfitData,
    showMayaOutfit,
    skeletonSnap,
    params,
    shading,
    showAnimeFinish,
    showOutline,
    showWire,
    showOutfitWire,
    showHairWire,
    showGuides,
    showEyes,
    showGrid3D,
    mirrorHalfMode,
    showSkeletonRig,
    refMode,
    refOpacity,
    step,
    mageOutfit,
    hairState,
    dockTab,
    wigViewMode,
  ]);

  // Instant GPU deform sync when user drags 3D expression or body/hand sliders/presets in Spatial Painted mode
  useEffect(() => {
    const t = threeRef.current;
    if (!open || !t || characterProfile !== 'urbanExplorer') return;
    const rig = spatialRigRef.current;
    if (!rig || rig.triCount === 0) return;

    applySpatialFaceExpression(rig, spatialFacePose, 0, 0);
    if (rig.bodyRig) {
      applySpatialBodyAndHandPose(
        rig.restPos,
        rig.livePos,
        rig.liveNorm,
        rig.wireLive,
        rig.bodyRig,
        spatialBodyPose
      );
    }
    const posAttr = t.previewBodySolidMesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const normAttr = t.previewBodySolidMesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const wirePosAttr = t.previewBodyWireLines.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (posAttr && (posAttr.array as Float32Array).length === rig.livePos.length) {
      (posAttr.array as Float32Array).set(rig.livePos);
      posAttr.needsUpdate = true;
    }
    if (normAttr && (normAttr.array as Float32Array).length === rig.liveNorm.length) {
      (normAttr.array as Float32Array).set(rig.liveNorm);
      normAttr.needsUpdate = true;
    }
    if (wirePosAttr && (wirePosAttr.array as Float32Array).length === rig.wireLive.length) {
      (wirePosAttr.array as Float32Array).set(rig.wireLive);
      wirePosAttr.needsUpdate = true;
    }
    t.requestRender();
  }, [open, characterProfile, spatialFacePose, spatialBodyPose, spatialTalkDemo]);

  const animateCameraTo = useCallback(
    (pos: [number, number, number], target: [number, number, number] = [0, -6, 0]) => {
      const t = threeRef.current;
      if (!t) return;
      _tmpCamPos.set(pos[0], pos[1], pos[2]);
      _tmpTargetPos.set(target[0], target[1], target[2]);
      t.camAnim.goalPos.copy(_tmpCamPos);
      t.camAnim.goalTarget.copy(_tmpTargetPos);
      t.camAnim.active = true;
      t.requestRender();
    },
    []
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && step >= MAX_BUILD_STEP) {
        setStep(1);
      }
      return !prev;
    });
  }, [step]);

  const updateParam = useCallback((key: keyof ProceduralHeadParams, val: number) => {
    setParams((prev) => ({ ...prev, [key]: val }));
  }, []);

  const updateMageOutfit = useCallback((patch: Partial<MageOutfitLayerState>) => {
    setMageOutfit((prev) => ({ ...prev, ...patch }));
  }, []);

  const { audit } = headData;
  const topologyPerfect =
    audit.nonManifoldEdges === 0 &&
    audit.inconsistentWinding === 0 &&
    ((step !== 8 && step !== 12 && step !== 16 && step !== 20) || audit.openBoundaryEdges === 0);

  const focusExtendedHand = () => {
    let hx = 185;
    let hy = -89;
    let hz = 7;
    let cnt = 0;
    for (let fi = 0; fi < headData.tris.length; fi++) {
      if (headData.triZones[fi] !== 'hand') continue;
      const v = headData.verts[headData.tris[fi][0]];
      if (v.x > 0) {
        hx += v.x;
        hy += v.y;
        hz += v.z;
        cnt++;
      }
    }
    if (cnt > 0) {
      hx = (hx - 185) / cnt;
      hy = (hy + 89) / cnt;
      hz = (hz - 7) / cnt;
    }
    animateCameraTo([hx + 18, hy + 82, hz + 56], [hx, hy, hz]);
  };

  const applyArmPreset = (preset: (typeof ARM_POSE_PRESETS)[number]) => {
    setParams((prev) => ({ ...prev, ...preset.patch }));
  };

  const isArmPresetActive = (preset: (typeof ARM_POSE_PRESETS)[number]) =>
    Math.abs(params.leftArmRaise - preset.patch.leftArmRaise) < 0.03 &&
    Math.abs(params.rightArmRaise - preset.patch.rightArmRaise) < 0.03 &&
    Math.abs(params.leftElbowBend - preset.patch.leftElbowBend) < 0.04 &&
    Math.abs(params.rightElbowBend - preset.patch.rightElbowBend) < 0.04;

  const elapsedMin = Math.floor(sessionElapsedSec / 60);
  const completedChecks = Math.min(Math.floor(sessionBudgetMin / 15), Math.floor(elapsedMin / 15));
  const totalChecks = Math.max(1, Math.floor(sessionBudgetMin / 15));

  const switchCharacterProfile = useCallback(
    (next: CharacterProfileId) => {
      setCharacterProfile(next);
      if (next === 'urbanExplorer') {
        setShowWire(true);
        setRefMode('off');
        setMageOutfit((prev) => ({ ...prev, enabled: false }));
        const cx = showLandmarkerPanel ? -46 : 0;
        animateCameraTo([22, 10, 355], [cx, 4, 0]);
      } else if (next === 'mayaRuiva') {
        setShowWire(false);
        setShowHairWire(false);
        setRefMode('off');
        setParams({ ...MAYA_DEFAULT_PARAMS });
        setShowMayaOutfit(true);
        setHairState((prev) => ({ ...prev, enabled: true, motionAmount: 0.55 }));
        animateCameraTo([170, -195, 900], [0, -215, 0]);
      } else {
        setShowWire(false);
        setShowHairWire(false);
        setRefMode('off');
        setParams({
          ...DEFAULT_HEAD_PARAMS,
          leftArmRaise: -0.42,
          rightArmRaise: -0.42,
          leftElbowBend: 0.08,
          rightElbowBend: 0.08,
        });
        setMageOutfit((prev) => ({ ...prev, enabled: false }));
        setHairState((prev) => ({
          ...prev,
          enabled: true,
          color: 'astral',
          style: 'shoulder',
        }));
        animateCameraTo([175, -185, 860], [0, -210, 0]);
      }
    },
    [animateCameraTo, showLandmarkerPanel]
  );

  const selectSpatialExpressionPreset = useCallback(
    (preset: Exclude<FaceExpressionId, 'personalizada'>) => {
      const vals = SPATIAL_EXPRESSION_PRESETS[preset];
      setSpatialFacePose((prev) => ({
        ...prev,
        preset,
        smile: vals.smile,
        mouthOpen: vals.mouthOpen,
        brow: vals.brow,
        blink: vals.blink,
      }));
    },
    []
  );

  const selectSpatialBodyPreset = useCallback((preset: SpatialBodyPresetId) => {
    const vals = SPATIAL_BODY_PRESETS[preset];
    setSpatialBodyPose((prev) => ({
      ...prev,
      preset,
      ...vals,
    }));
  }, []);

  const focusSpatialRightHand = useCallback(() => {
    const rig = spatialRigRef.current;
    let hx = 192;
    let hy = -442;
    let hz = 16;
    if (rig && rig.triCount > 0) {
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (let ti = 0; ti < rig.triCount; ti++) {
        if (rig.triPart[ti] !== 8) continue;
        const b = ti * 9;
        if (rig.restPos[b] > 0) {
          sx += rig.livePos[b];
          sy += rig.livePos[b + 1];
          sz += rig.livePos[b + 2];
          cnt++;
        }
      }
      if (cnt > 0) {
        hx = sx / cnt;
        hy = sy / cnt;
        hz = sz / cnt;
      }
    }
    animateCameraTo([hx + 118, hy + 46, hz + 132], [hx, hy, hz]);
  }, [animateCameraTo]);

  const focusSpatialHips = useCallback(() => {
    animateCameraTo([340, -345, 290], [0, -372, -16]);
  }, [animateCameraTo]);

  const focusSpatialRightFoot = useCallback(() => {
    const rig = spatialRigRef.current;
    let fx = 38;
    let fy = -866;
    let fz = 34;
    if (rig && rig.triCount > 0) {
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (let ti = 0; ti < rig.triCount; ti++) {
        if (rig.triPart[ti] !== 9) continue;
        const b = ti * 9;
        if (rig.restPos[b] > 0) {
          sx += rig.livePos[b];
          sy += rig.livePos[b + 1];
          sz += rig.livePos[b + 2];
          cnt++;
        }
      }
      if (cnt > 0) {
        fx = sx / cnt;
        fy = sy / cnt;
        fz = sz / cnt;
      }
    }
    animateCameraTo([fx + 148, fy + 112, fz + 178], [fx, fy - 4, fz + 8]);
  }, [animateCameraTo]);

  const selectSpatialBuildStep = useCallback(
    (nextStep: number) => {
      const clamped = Math.max(1, Math.min(MAX_PREVIEW_STEP, nextStep));
      setPreviewStep(clamped);
      const meta = SPATIAL_BUILD_STEPS[clamped - 1];
      if (meta) {
        setPreviewView(meta.recommendedView);
        const cx = showLandmarkerPanel ? -42 : 0;
        animateCameraTo(
          [meta.recommendedCam.pos[0], meta.recommendedCam.pos[1], meta.recommendedCam.pos[2]],
          [meta.recommendedCam.target[0] + cx, meta.recommendedCam.target[1], meta.recommendedCam.target[2]]
        );
      }
    },
    [animateCameraTo, showLandmarkerPanel]
  );

  const handleSaveAndTransferToMainStudio = useCallback(async () => {
    const t = threeRef.current;
    if (!t || savingCharacter || characterProfile !== 'magaAstral') return;
    setSavingCharacter(true);
    setSaveNotice(null);
    try {
      const charName = 'Maga 0→3D (Salva)';
      const fileSlug = 'maga_procedural_salva.json';

      const eyeCanvas = t.eyeTex.image as HTMLCanvasElement | undefined;
      const eyeTextureDataUri =
        eyeCanvas && typeof eyeCanvas.toDataURL === 'function'
          ? eyeCanvas.toDataURL('image/png')
          : null;

      const packed = packProceduralCharacterToJSON({
        sourceFile: fileSlug,
        headData,
        animeFinish,
        params,
        hairCtx: t.hairCtx,
        hairEnabled: hairState.enabled,
        mageOutfit: t.mageOutfitCtx.outfit,
        mageOutfitEnabled: mageOutfit.enabled,
        casualParts: null,
        casualOutfitEnabled: false,
        eyeTextureDataUri,
      });

      // Render fresh frame before snapping thumbnail preview
      t.renderer.render(t.scene, t.camera);
      let previewDataUrl: string | undefined;
      try {
        previewDataUrl = t.renderer.domElement.toDataURL('image/png');
      } catch {
        previewDataUrl = undefined;
      }

      const res = await fetch('/api/characters/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'StudioClient',
        },
        body: JSON.stringify({
          name: charName,
          sourceFile: fileSlug,
          packedMesh: packed,
          previewDataUrl,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { character?: { id: string; name: string } };
      const savedId = data.character?.id || '';
      setSaveNotice(`"${data.character?.name || charName}" salva e enviada ao Studio!`);
      if (savedId && onSavedToMainStudio) {
        onSavedToMainStudio(savedId, true);
      }
    } catch (err) {
      setSaveNotice(
        err instanceof Error ? `Erro ao salvar: ${err.message}` : 'Erro ao salvar personagem.'
      );
    } finally {
      setSavingCharacter(false);
    }
  }, [
    animeFinish,
    characterProfile,
    hairState.enabled,
    headData,
    mageOutfit.enabled,
    onSavedToMainStudio,
    params,
    savingCharacter,
  ]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0c1322] text-slate-100 select-none overflow-hidden">
      {/* Full-Viewport Three.js Interactive Sculpting Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Spatial 2D Landmarker Panel (Frontal Capture + 45° Fatia de 8 Cranium Projection) */}
      {characterProfile === 'urbanExplorer' && showLandmarkerPanel && (
        <MiniStudioTracingPanel
          previewStep={previewStep}
          activeView={previewView}
          onChangeView={setPreviewView}
          landmarks={spatialLandmarks}
          onChangeLandmarks={setSpatialLandmarks}
          buildResult={spatialBuild}
          onFocus3DFront={() => animateCameraTo([0, 8, 345], [showLandmarkerPanel ? -44 : 0, 4, 0])}
          onFocus3DSlice8={() => animateCameraTo([235, 16, 235], [showLandmarkerPanel ? -32 : 0, 6, -6])}
          showWire3D={showWire}
          onToggleWire3D={() => setShowWire((v) => !v)}
        />
      )}

      {/* Minimal Top-Left Title + Character Selector (NO backdrop-blur over WebGL!) */}
      <div className="pointer-events-auto fixed top-3 left-3 z-20 flex items-center gap-2.5 rounded-xl bg-[#0e1729]/95 border border-slate-700/70 px-3 py-2 shadow-lg">
        <div
          className={`flex items-center justify-center w-7 h-7 rounded-lg text-white shrink-0 ${
            characterProfile === 'mayaRuiva' ? 'bg-orange-600/95' : 'bg-indigo-600/90'
          }`}
        >
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold tracking-tight text-white">
              Engine 0→3D
            </span>
            <div className="flex items-center gap-0.5 rounded-md bg-slate-900 border border-slate-700 p-0.5">
              <button
                type="button"
                onClick={() => switchCharacterProfile('mayaRuiva')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  characterProfile === 'mayaRuiva'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Maya Ruiva
              </button>
              <button
                type="button"
                onClick={() => switchCharacterProfile('magaAstral')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  characterProfile === 'magaAstral'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Base 0→3D
              </button>
              <button
                type="button"
                onClick={() => switchCharacterProfile('urbanExplorer')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  characterProfile === 'urbanExplorer'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Pintura 3D
              </button>
            </div>
            {characterProfile === 'mayaRuiva' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowMayaOutfit((v) => !v)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    showMayaOutfit
                      ? 'bg-emerald-900/80 text-emerald-200 border-emerald-600/70'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  {showMayaOutfit ? 'Roupa ON' : 'Roupa OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPromptModal((v) => !v)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-900/70 text-amber-200 border border-amber-600/70 hover:bg-amber-800 cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  Prompt Salvo
                </button>
              </>
            )}
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">
              {characterProfile === 'urbanExplorer'
                ? `${previewStep}/${MAX_PREVIEW_STEP}`
                : `${step}/${MAX_BUILD_STEP}`}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 truncate max-w-[360px]">
            {characterProfile === 'mayaRuiva'
              ? 'Maya — Ruiva Fortiche (rosto oval, olhos esmeralda, sardas, meio-rabo longo e figurino urbano)'
              : characterProfile === 'urbanExplorer'
              ? `${activePreviewStepInfo.title} — ${activePreviewStepInfo.subtitle}`
              : saveNotice || `${activeStepInfo.title} — ${activeStepInfo.subtitle}`}
          </p>
        </div>
      </div>

      {/* Saved Prompt Modal (for easy copy/reuse across engine comparisons) */}
      {showPromptModal && (
        <div className="pointer-events-auto fixed top-20 left-3 z-30 w-[min(420px,92vw)] rounded-xl bg-[#0e1729] border border-amber-600/60 shadow-2xl p-3.5 text-slate-100">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-amber-200">
                Prompt Salvo — Maya Ruiva (Teste Comparativo)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(MAYA_RUIVA_PROMPT_TEXT).catch(() => {});
                  setCopiedPrompt(true);
                  window.setTimeout(() => setCopiedPrompt(false), 1800);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedPrompt ? 'Copiado!' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setShowPromptModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <pre className="whitespace-pre-wrap text-[11px] leading-relaxed text-slate-200 bg-slate-900/90 border border-slate-700/80 rounded-lg p-2.5 max-h-[52vh] overflow-y-auto font-sans">
            {MAYA_RUIVA_PROMPT_TEXT}
          </pre>
        </div>
      )}

      {/* Top-Right Compact Camera Presets + Export + Exit to Full Studio */}
      <div className="pointer-events-auto fixed top-3 right-3 z-20 flex items-center gap-1.5">
        <div className="hidden md:flex items-center gap-0.5 rounded-xl bg-[#0e1729]/95 border border-slate-700/70 p-1 shadow-lg">
          {characterProfile === 'urbanExplorer' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [0, -385, 1340] : [0, 8, 345],
                    [showLandmarkerPanel ? -44 : 0, isBody ? -405 : 4, isBody ? -10 : 0]
                  );
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Frente
              </button>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [820, -310, 980] : [235, 16, 235],
                    [showLandmarkerPanel ? -32 : 0, isBody ? -405 : 6, -8]
                  );
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-amber-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                {previewStep >= 7 ? '3/4' : 'Fatia 8 (45°)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [1290, -395, 0] : [345, 10, 0],
                    [0, isBody ? -405 : 4, -8]
                  );
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Perfil 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [0, -385, -1340] : [-22, 14, -345],
                    [showLandmarkerPanel ? 42 : 0, isBody ? -405 : 4, -8]
                  );
                }}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Costas
              </button>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [0, 390, 420] : [0, 310, 42],
                    [0, isBody ? -260 : 0, -4]
                  );
                }}
                title="Visão de cima para baixo (inspeção de ombros, clavícula, busto, quadril e pés)"
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-sky-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Cima ↓
              </button>
              <button
                type="button"
                onClick={() => {
                  const isBody = previewStep >= 7;
                  animateCameraTo(
                    isBody ? [0, -1040, 420] : [0, -290, 48],
                    [0, isBody ? -480 : 0, -4]
                  );
                }}
                title="Visão de baixo para cima (inspeção sob o busto, quadril, coxas e sola dos pés)"
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-violet-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Baixo ↑
              </button>
              {previewStep >= 7 ? (
                <>
                  <button
                    type="button"
                    onClick={focusSpatialHips}
                    title="Close 3/4 no quadril ajustável proporcional e glúteos empinados"
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    Quadril
                  </button>
                  <button
                    type="button"
                    onClick={focusSpatialRightHand}
                    title="Close nas mãos 5 dedos, miolos articulares e cavidades de unha em U"
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    Mão / Unhas
                  </button>
                  <button
                    type="button"
                    onClick={focusSpatialRightFoot}
                    title="Close nos pés femininos com arco plantar, 5 dedos e unhas em U"
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-teal-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    Pés / Unhas
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    animateCameraTo([18, 12, 185], [showLandmarkerPanel ? -22 : 0, 8, 18])
                  }
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                >
                  Close Olhos
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => animateCameraTo([0, -210, 960], [0, -210, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Corpo Int.
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([430, -158, 740], [0, -186, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                3/4
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([0, 8, 175], [0, 6, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Rosto
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([0, -56, 336], [0, -64, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Tronco
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([14, -56, -245], [0, -68, -8])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Ombro/Escáp.
              </button>
              <button
                type="button"
                onClick={focusExtendedHand}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Mão 5 Dedos
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([48, -285, 420], [0, -295, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Pernas
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([1080, -238, 0], [0, -252, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Perfil 90°
              </button>
              <button
                type="button"
                onClick={() => animateCameraTo([0, -172, -860], [0, -190, 0])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Costas
              </button>
            </>
          )}
        </div>

        {characterProfile === 'magaAstral' && (
          <>
            <button
              type="button"
              onClick={() => void handleSaveAndTransferToMainStudio()}
              disabled={savingCharacter}
              title="Salvar personagem completa no projeto e enviar para o Studio"
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 border border-emerald-400/70 px-2.5 py-2 text-[11px] font-bold text-white shadow-lg cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {savingCharacter ? 'Salvando...' : 'Salvar p/ Studio'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => exportHeadToOBJ(headData, showAnimeFinish ? animeFinish : null)}
              title="Exportar corpo base procedural em .OBJ"
              className="flex items-center gap-1.5 rounded-xl bg-[#0e1729]/95 border border-slate-700/70 px-2.5 py-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 hover:text-white shadow-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">.OBJ</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          title="Voltar para o Studio de personagens prontos"
          className="flex items-center gap-1.5 rounded-xl bg-slate-800/95 hover:bg-slate-700 border border-slate-600/80 px-3 py-2 text-[11px] font-semibold text-white shadow-lg cursor-pointer"
        >
          <span>Studio</span>
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Collapsible Bottom Control Dock (Clean, Compact, Zero Clutter) */}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95vw,920px)] rounded-2xl bg-[#0e1729]/96 border border-slate-700/80 shadow-2xl overflow-hidden">
        {characterProfile === 'urbanExplorer' ? (
          <>
            {/* Spatial Painted-Triangle Dock Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSpatialDockTab('steps');
                    setDockOpen(true);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    spatialDockTab === 'steps' && dockOpen
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Etapas 1→{MAX_PREVIEW_STEP}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpatialDockTab('body');
                    setDockOpen(true);
                    if (previewStep < 7) selectSpatialBuildStep(7);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    spatialDockTab === 'body' && dockOpen
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  Corpo & Mãos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpatialDockTab('expressions');
                    setDockOpen(true);
                    if (previewStep < 2) selectSpatialBuildStep(6);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    spatialDockTab === 'expressions' && dockOpen
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  Expressões 3D
                </button>
                <button
                  type="button"
                  onClick={() => setShowLandmarkerPanel((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    showLandmarkerPanel
                      ? 'bg-sky-600/30 border-sky-400/70 text-sky-100'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Landmarker 2D
                </button>
              </div>

              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-300">
                <span>
                  <strong className="text-white">{spatialBuild.stats.triCount}</strong> tris planos
                </span>
                <span>
                  <strong className="text-emerald-300">{spatialBuild.stats.rebuildTris}</strong> rebuild
                </span>
                <span>
                  <strong className="text-sky-300">{spatialBuild.stats.landmarkCount}</strong> pts
                </span>
                <span className="text-amber-300 font-semibold">
                  Sem Suavização
                </span>
                <button
                  type="button"
                  onClick={() => setDockOpen((v) => !v)}
                  title={dockOpen ? 'Recolher painel' : 'Expandir painel'}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  {dockOpen ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Spatial Painted-Triangle Dock Body */}
            {dockOpen && (
              <div className="p-3 space-y-2.5">
                {spatialDockTab === 'steps' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectSpatialBuildStep(previewStep - 1)}
                        disabled={previewStep <= 1}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                        title="Etapa anterior"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => selectSpatialBuildStep(previewStep + 1)}
                        disabled={previewStep >= MAX_PREVIEW_STEP}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                        title="Próxima etapa"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      <div className="flex-1 grid grid-cols-4 sm:grid-cols-7 gap-1 min-w-[260px]">
                        {SPATIAL_BUILD_STEPS.map((st) => {
                          const active = st.step === previewStep;
                          const built = st.step <= previewStep;
                          return (
                            <button
                              key={st.step}
                              type="button"
                              onClick={() => selectSpatialBuildStep(st.step)}
                              title={`${st.title} — ${st.subtitle}`}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-bold truncate border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-indigo-600 border-indigo-400 text-white'
                                  : built
                                  ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700'
                                  : 'bg-slate-900/70 border-slate-800 text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {st.shortTitle}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex rounded-md border border-slate-700/80 overflow-hidden bg-slate-900">
                          <button
                            type="button"
                            onClick={() => setSpatialRebuildMode('rebuildHD')}
                            title="Remesh isotrópico adaptativo (~5 mil triângulos equiláteros planos)"
                            className={`px-2 py-1 text-[10px] font-bold cursor-pointer transition-colors ${
                              spatialRebuildMode === 'rebuildHD'
                                ? 'bg-violet-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Rebuild (~5k)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpatialRebuildMode('base')}
                            title="Malha base de ~1 mil triângulos planos"
                            className={`px-2 py-1 text-[10px] font-bold cursor-pointer transition-colors ${
                              spatialRebuildMode === 'base'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Base (~1k)
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowV2FacePreview((v) => !v)}
                          className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                            showV2FacePreview
                              ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          Pintura Plana
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowWire((v) => !v)}
                          className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                            showWire
                              ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <Grid className="w-3 h-3" />
                          Arestas Triângulos
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPreviewLandmarks3D((v) => !v)}
                          className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                            showPreviewLandmarks3D
                              ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          Pontos 3D
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowGrid3D((v) => !v)}
                          className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                            showGrid3D
                              ? 'bg-indigo-600/25 border-indigo-400/60 text-indigo-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <Box className="w-3 h-3" />
                          Grade 3D
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span>Rosto: <strong className="text-slate-200">{spatialBuild.stats.faceTris}</strong></span>
                        <span>·</span>
                        <span>Crânio: <strong className="text-slate-200">{spatialBuild.stats.craniumTris}</strong></span>
                        <span>·</span>
                        <span>Cabelo: <strong className="text-slate-200">{spatialBuild.stats.hairTris}</strong></span>
                        {spatialBuild.stats.bodyTris > 0 && (
                          <>
                            <span>·</span>
                            <span>Corpo: <strong className="text-sky-300">{spatialBuild.stats.bodyTris}</strong></span>
                            <span>·</span>
                            <span>Mãos/Pés: <strong className="text-emerald-300">{spatialBuild.stats.handTris}</strong></span>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                ) : spatialDockTab === 'body' ? (
                  <div className="space-y-2.5">
                    {/* Full Body, Hand & Leg Functional Pose Presets + Quick Wire Toggle */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['apose', 'A-Pose Natural'],
                            ['raise', 'Braços Altos ↑'],
                            ['joinha', 'Joinha 👍'],
                            ['fist', 'Punho Fechado'],
                            ['stride', 'Passo'],
                          ] as Array<[SpatialBodyPresetId, string]>
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => selectSpatialBodyPreset(id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              spatialBodyPose.preset === id
                                ? 'bg-sky-600 border-sky-400 text-white'
                                : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowWire((v) => !v)}
                          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            showWire
                              ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          <Grid className="w-3 h-3" />
                          Malha
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpatialBodyPose({ ...DEFAULT_SPATIAL_BODY_POSE })}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                          title="Resetar pose & medidas"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset
                        </button>
                      </div>
                    </div>

                    {/* Articulation & Proportional Bust / Waist / Hip / Glute / Leg Sliders */}
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-x-2.5 gap-y-2 pt-1.5 border-t border-slate-800/80 text-[10px]">
                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Braços ↑</span>
                          <span className="font-mono text-sky-300">
                            {Math.round(spatialBodyPose.armRaise * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.armRaise}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              armRaise: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-sky-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Cotovelo</span>
                          <span className="font-mono text-cyan-300">
                            {Math.round(spatialBodyPose.elbowFlex * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.elbowFlex}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              elbowFlex: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-cyan-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Antebraço</span>
                          <span className="font-mono text-indigo-300">
                            {Math.round(spatialBodyPose.forearmTwist * 90)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.04}
                          value={spatialBodyPose.forearmTwist}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              forearmTwist: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-indigo-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Dedos</span>
                          <span className="font-mono text-emerald-300">
                            {Math.round(spatialBodyPose.fingerCurl * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.fingerCurl}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              fingerCurl: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-emerald-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Polegar</span>
                          <span className="font-mono text-teal-300">
                            {Math.round(spatialBodyPose.thumbPose * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.04}
                          value={spatialBodyPose.thumbPose}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              thumbPose: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-teal-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Busto</span>
                          <span className="font-mono text-rose-300">
                            {Math.round(spatialBodyPose.bustSize * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.bustSize}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              bustSize: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-rose-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Cintura</span>
                          <span className="font-mono text-amber-300">
                            {Math.round(spatialBodyPose.waistTaper * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.waistTaper}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              waistTaper: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Quadril</span>
                          <span className="font-mono text-pink-300">
                            {Math.round(spatialBodyPose.hipSize * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.hipSize}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              hipSize: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-pink-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Glúteos</span>
                          <span className="font-mono text-fuchsia-300">
                            {Math.round(spatialBodyPose.gluteLift * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.gluteLift}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              gluteLift: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-fuchsia-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Joelho</span>
                          <span className="font-mono text-violet-300">
                            {Math.round(spatialBodyPose.kneeFlex * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialBodyPose.kneeFlex}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              kneeFlex: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-violet-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Passo</span>
                          <span className="font-mono text-lime-300">
                            {Math.round(spatialBodyPose.legStride * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.04}
                          value={spatialBodyPose.legStride}
                          onChange={(e) =>
                            setSpatialBodyPose((p) => ({
                              ...p,
                              preset: 'custom',
                              legStride: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-lime-500 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Expression Presets Matching Studio Models + Talk Demo & Auto-Blink */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['neutra', 'Neutra'],
                            ['sorriso', 'Sorriso'],
                            ['alegre', 'Alegre'],
                            ['foco', 'Foco'],
                            ['surpresa', 'Surpresa'],
                          ] as Array<[Exclude<FaceExpressionId, 'personalizada'>, string]>
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => selectSpatialExpressionPreset(id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              spatialFacePose.preset === id
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSpatialTalkDemo((v) => !v)}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            spatialTalkDemo
                              ? 'bg-rose-600 border-rose-400 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {spatialTalkDemo ? 'Falando...' : 'Falar (Demo)'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSpatialFacePose((p) => ({ ...p, autoBlink: !p.autoBlink }))
                          }
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            spatialFacePose.autoBlink
                              ? 'bg-sky-600/30 border-sky-400/70 text-sky-100'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Auto-Piscar
                        </button>
                      </div>
                    </div>

                    {/* Fine Real-Time 3D Expression Sliders */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1.5 border-t border-slate-800/80 text-[10px]">
                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Sorriso</span>
                          <span className="font-mono text-emerald-300">
                            {Math.round(spatialFacePose.smile * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialFacePose.smile}
                          onChange={(e) =>
                            setSpatialFacePose((p) => ({
                              ...p,
                              preset: 'personalizada',
                              smile: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-emerald-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Boca / Fala</span>
                          <span className="font-mono text-rose-300">
                            {Math.round(spatialFacePose.mouthOpen * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialFacePose.mouthOpen}
                          onChange={(e) =>
                            setSpatialFacePose((p) => ({
                              ...p,
                              preset: 'personalizada',
                              mouthOpen: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-rose-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Sobrancelha</span>
                          <span className="font-mono text-amber-300">
                            {Math.round(spatialFacePose.brow * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.04}
                          value={spatialFacePose.brow}
                          onChange={(e) =>
                            setSpatialFacePose((p) => ({
                              ...p,
                              preset: 'personalizada',
                              brow: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Piscar</span>
                          <span className="font-mono text-sky-300">
                            {Math.round(spatialFacePose.blink * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={spatialFacePose.blink}
                          onChange={(e) =>
                            setSpatialFacePose((p) => ({
                              ...p,
                              preset: 'personalizada',
                              blink: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-sky-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between text-slate-300">
                          <span>Giro Cabeça</span>
                          <span className="font-mono text-violet-300">
                            {Math.round(spatialFacePose.headYaw)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-35}
                          max={35}
                          step={1}
                          value={spatialFacePose.headYaw}
                          onChange={(e) =>
                            setSpatialFacePose((p) => ({
                              ...p,
                              headYaw: parseFloat(e.target.value),
                            }))
                          }
                          className="accent-violet-500 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Maga (Salva) Dock Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setDockTab('steps');
                    setDockOpen(true);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    dockTab === 'steps' && dockOpen
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Construção 1→{MAX_BUILD_STEP}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockTab('sculpt');
                    setDockOpen(true);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    dockTab === 'sculpt' && dockOpen
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Esculpir & Expressão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockTab('display');
                    setDockOpen(true);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    dockTab === 'display' && dockOpen
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Visual & Outfit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockTab('hair');
                    setDockOpen(true);
                    setHairState((prev) => (prev.enabled ? prev : { ...prev, enabled: true }));
                    animateCameraTo([72, 12, 265], [0, -22, 0]);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    dockTab === 'hair' && dockOpen
                      ? 'bg-sky-600 text-white'
                      : 'text-sky-300 hover:bg-slate-800'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Oficina Cabelo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDockTab('rig');
                    setDockOpen(true);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    dockTab === 'rig' && dockOpen
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-300 hover:bg-slate-800'
                  }`}
                >
                  <Bone className="w-3.5 h-3.5" />
                  Rig & Nodes
                </button>
              </div>

              {/* Live Mathematical Topology Audit Strip */}
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-300">
                <span>
                  <strong className="text-white">{audit.fullVerts}</strong>v
                </span>
                <span>
                  <strong className="text-white">{audit.fullTris}</strong>t
                </span>
                <span className={audit.nonManifoldEdges === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  NM:{audit.nonManifoldEdges}
                </span>
                <span className={audit.inconsistentWinding === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  Norm:{audit.inconsistentWinding}
                </span>
                <span className={topologyPerfect ? 'text-emerald-400' : 'text-amber-300'}>
                  Bordas:{audit.openBoundaryEdges}
                </span>
                <button
                  type="button"
                  onClick={() => setDockOpen((v) => !v)}
                  title={dockOpen ? 'Recolher painel' : 'Expandir painel'}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                </button>
              </div>
            </div>

        {/* Collapsible Body */}
        {dockOpen && (
          <div className="p-3">
            {dockTab === 'steps' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStep((s) => Math.max(1, s - 1));
                    }}
                    disabled={step <= 1}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                    title="Passo anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      isPlaying
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Parar Agora
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Animar 1→{MAX_BUILD_STEP}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStep((s) => Math.min(MAX_BUILD_STEP, s + 1));
                    }}
                    disabled={step >= MAX_BUILD_STEP}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                    title="Próximo passo"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <div className="flex-1 grid grid-cols-5 sm:grid-cols-10 gap-1 min-w-[260px]">
                    {HEAD_BUILD_STEPS.map((st) => {
                      const active = st.step === step;
                      const built = st.step <= step;
                      return (
                        <button
                          key={st.step}
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setStep(st.step);
                          }}
                          title={`${st.step}. ${st.title}`}
                          className={`px-1.5 py-1 rounded-lg text-[10px] font-bold truncate border transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : built
                              ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-900/70 border-slate-800 text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          {st.step}. {st.title.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Arm Pose Presets + Finish & Topology Toggles */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {step >= 17 && (
                      <div className="flex items-center gap-1 pr-1.5 mr-0.5 border-r border-slate-800">
                        {ARM_POSE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyArmPreset(preset)}
                            className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                              isArmPresetActive(preset)
                                ? 'bg-teal-500/25 border-teal-400/70 text-teal-200'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => updateMageOutfit({ enabled: !mageOutfit.enabled })}
                      className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        mageOutfit.enabled
                          ? 'bg-purple-600/30 border-purple-400/70 text-purple-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Outfit Maga
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAnimeFinish((v) => !v)}
                      className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        showAnimeFinish
                          ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Cílios/Sobrancelha/Boca
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEyes((v) => !v)}
                      className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        showEyes
                          ? 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Olhos
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowWire((v) => !v)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        showWire
                          ? 'bg-sky-600/25 border-sky-500/60 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Grid className="w-3 h-3" />
                      Losangos
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGuides((v) => !v)}
                      className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        showGuides
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Guias 3D
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setShading((m) =>
                          m === 'anime'
                            ? 'clay'
                            : m === 'clay'
                            ? 'zones'
                            : m === 'zones'
                            ? 'normals'
                            : 'anime'
                        )
                      }
                      className="px-2 py-1 rounded-md font-semibold bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      Modo:{' '}
                      {shading === 'anime'
                        ? 'Anime Final'
                        : shading === 'clay'
                        ? 'Argila'
                        : shading === 'zones'
                        ? 'Zonas'
                        : 'Normais'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
                    {(['cage3d', 'side', 'off'] as RefPlaneMode[]).map(
                      (mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setRefMode(mode);
                            if (mode === 'cage3d') {
                              animateCameraTo([180, -145, 980], [0, -165, 0]);
                            }
                          }}
                          className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                            refMode === mode
                              ? 'bg-violet-600 text-white'
                              : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {mode === 'cage3d'
                            ? '3 Vistas 2D'
                            : mode === 'side'
                            ? 'Ref 2D'
                            : 'Sem Ref'}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'sculpt' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5 pb-1.5 border-b border-slate-800/80">
                  <span className="text-[11px] font-semibold text-slate-400 mr-1">
                    Pose Braços/Ombro:
                  </span>
                  {ARM_POSE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyArmPreset(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        isArmPresetActive(preset)
                          ? 'bg-teal-500/25 border-teal-400/70 text-teal-200'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-x-3 gap-y-2 max-h-[155px] overflow-y-auto pr-1">
                  {SLIDER_SPECS.map((s) => (
                    <label key={s.key} className="block">
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-slate-300 font-medium">{s.label}</span>
                        <span className="font-mono text-sky-300 tabular-nums">
                          {params[s.key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={params[s.key]}
                        onChange={(e) => updateParam(s.key, Number(e.target.value))}
                        className="w-full h-1.5 accent-indigo-500 cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                  <span className="text-[11px] text-slate-400">
                    Dimensões: {audit.width} × {audit.height} × {audit.depth} · Simetria X=0 ({audit.symVerts}v)
                  </span>
                  <button
                    type="button"
                    onClick={() => setParams(DEFAULT_HEAD_PARAMS)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Resetar Escultura
                  </button>
                </div>
              </div>
            )}

            {dockTab === 'display' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-300">Acabamento:</span>
                    {(['anime', 'clay', 'zones', 'normals'] as ShadingMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setShading(m)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          shading === m
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {m === 'anime'
                          ? 'Anime Final'
                          : m === 'clay'
                          ? 'Argila'
                          : m === 'zones'
                          ? 'Zonas'
                          : 'Normais'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowOutline((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        showOutline
                          ? 'bg-violet-600/25 border-violet-400/60 text-violet-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Contorno Anime
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGrid3D((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        showGrid3D
                          ? 'bg-sky-600/25 border-sky-400/60 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Box className="w-3 h-3" />
                      Grade 3D
                    </button>
                    <button
                      type="button"
                      onClick={() => setMirrorHalfMode((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        mirrorHalfMode
                          ? 'bg-cyan-600/25 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                      Metade + Espelho
                    </button>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span>Opacidade Ref:</span>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={refOpacity}
                      onChange={(e) => setRefOpacity(Number(e.target.value))}
                      className="w-24 h-1.5 accent-violet-500 cursor-pointer"
                    />
                    <span className="font-mono text-violet-300 w-8">
                      {Math.round(refOpacity * 100)}%
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStep(1);
                      setIsPlaying(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Rever do Zero (1→{MAX_BUILD_STEP})
                  </button>
                </div>

                {/* Maga Outfit Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateMageOutfit({ enabled: !mageOutfit.enabled })}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        mageOutfit.enabled
                          ? 'bg-purple-600/35 border-purple-400/70 text-purple-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Outfit Maga {mageOutfit.enabled ? 'ON' : 'OFF'}
                    </button>

                      <div className="flex items-center gap-1 pl-1 border-l border-slate-800">
                        {(Object.keys(MAGE_OUTFIT_PALETTES) as MageOutfitColorId[]).map((cid) => {
                          const pal = MAGE_OUTFIT_PALETTES[cid];
                          const active = mageOutfit.color === cid;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => updateMageOutfit({ color: cid })}
                              title={pal.label}
                              className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                                active
                                  ? 'bg-slate-800 border-purple-400 text-white'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-sm border border-white/30 inline-block"
                                style={{ backgroundColor: pal.swatch }}
                              />
                              <span className="hidden sm:inline">{pal.label.split(' ')[0]}</span>
                            </button>
                          );
                        })}
                      </div>

                      {mageOutfit.enabled && (
                        <div className="flex flex-wrap items-center gap-1 pl-1 border-l border-slate-800">
                          {(
                            [
                              ['hatEnabled', 'Chapéu'],
                              ['capeEnabled', 'Capa'],
                              ['dressEnabled', 'Vestido'],
                              ['pouchesEnabled', 'Poções'],
                              ['staffEnabled', 'Cajado'],
                            ] as Array<[keyof MageOutfitLayerState, string]>
                          ).map(([k, lbl]) => {
                            const on = Boolean(mageOutfit[k]);
                            return (
                              <button
                                key={k}
                                type="button"
                                onClick={() => updateMageOutfit({ [k]: !on })}
                                className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                                  on
                                    ? 'bg-indigo-600/25 border-indigo-400/60 text-indigo-200'
                                    : 'bg-slate-900 border-slate-800 text-slate-500'
                                }`}
                              >
                                {lbl}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setShowOutfitWire((v) => !v)}
                            className={`px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                              showOutfitWire
                                ? 'bg-purple-500/25 border-purple-400/60 text-purple-200'
                                : 'bg-slate-900 border-slate-800 text-slate-500'
                            }`}
                          >
                            Malha Roupa
                          </button>
                        </div>
                      )}
                    </div>

                    {mageOutfit.enabled && (
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-slate-300">
                          <span>Fluxo</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={mageOutfit.flow}
                            onChange={(e) => updateMageOutfit({ flow: Number(e.target.value) })}
                            className="w-16 h-1.5 accent-purple-500 cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-slate-300">
                          <span>Volume</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={mageOutfit.volume}
                            onChange={(e) => updateMageOutfit({ volume: Number(e.target.value) })}
                            className="w-16 h-1.5 accent-purple-500 cursor-pointer"
                          />
                        </label>
                    </div>
                  )}
                </div>

                {/* Compact Wig Switcher linking to dedicated Oficina Cabelo workbench */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHairState((prev) => ({ ...prev, enabled: !prev.enabled }))}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        hairState.enabled
                          ? 'bg-violet-600/35 border-violet-400/70 text-violet-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Peruca na Personagem: {hairState.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDockTab('hair');
                        setHairState((prev) => ({ ...prev, enabled: true }));
                        animateCameraTo([72, 12, 265], [0, -22, 0]);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold bg-sky-600/25 border border-sky-400/60 text-sky-200 hover:bg-sky-600/40 cursor-pointer"
                    >
                      <Scissors className="w-3 h-3" />
                      Abrir Oficina Cabelo (Quadriculado)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'hair' && (
              <div className="space-y-2.5 text-[11px]">
                {/* Row 1: Workbench View Mode (Isolated Wig / Head Guide / Snapped on Character) + Grid Wireframe + Angles */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-sky-300">Encaixe Peruca:</span>
                    {(
                      [
                        ['isolated', 'Só Peruca'],
                        ['guideHead', 'Cabeça Guia'],
                        ['character', 'Na Personagem'],
                      ] as Array<[WigViewMode, string]>
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setWigViewMode(mode);
                          if (mode === 'character') {
                            animateCameraTo([62, 8, 285], [0, -22, 0]);
                          } else {
                            animateCameraTo([72, 12, 265], [0, -22, 0]);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                          wigViewMode === mode
                            ? 'bg-sky-600 border-sky-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowHairWire((v) => !v)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg font-semibold border cursor-pointer ${
                        showHairWire
                          ? 'bg-sky-500/25 border-sky-400/70 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Grid className="w-3 h-3" />
                      Malha Quadriculada
                    </button>
                  </div>

                  {/* Quick Wig Inspection Camera Angles */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => animateCameraTo([0, 4, 270], [0, -22, 0])}
                      className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      Frente
                    </button>
                    <button
                      type="button"
                      onClick={() => animateCameraTo([155, 14, 215], [0, -22, 0])}
                      className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      3/4
                    </button>
                    <button
                      type="button"
                      onClick={() => animateCameraTo([275, 4, 0], [0, -22, 0])}
                      className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      Perfil
                    </button>
                    <button
                      type="button"
                      onClick={() => animateCameraTo([0, 6, -275], [0, -22, 0])}
                      className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      Costas
                    </button>
                  </div>
                </div>

                {/* Row 2: 3-State Wig Behavior + Color Swatches + Motion */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateMageOutfit({ hatEnabled: false })}
                      className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        !mageOutfit.hatEnabled
                          ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      1. Sem Chapéu
                    </button>
                    <button
                      type="button"
                      onClick={() => updateMageOutfit({ hatEnabled: true })}
                      className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        mageOutfit.hatEnabled
                          ? 'bg-indigo-600/35 border-indigo-400/70 text-indigo-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      2. Com Chapéu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateMageOutfit({ hatEnabled: false });
                        const t = threeRef.current;
                        if (t) {
                          triggerHairUnfluffBounce(t.hairCtx);
                          t.requestRender();
                        }
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold bg-amber-500/20 border border-amber-400/60 text-amber-200 hover:bg-amber-500/35 cursor-pointer"
                      title="Simula tirar o chapéu agora com animação elástica do cabelo desamassando"
                    >
                      <Sparkles className="w-3 h-3" />
                      3. Testar Desamassar
                    </button>

                    <div className="flex items-center gap-1 pl-1.5 border-l border-slate-800">
                      {(Object.keys(PROCEDURAL_HAIR_PALETTES) as ProceduralHairColorId[]).map((cid) => {
                        const pal = PROCEDURAL_HAIR_PALETTES[cid];
                        const active = hairState.color === cid;
                        return (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => setHairState((prev) => ({ ...prev, color: cid }))}
                            title={pal.label}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                              active
                                ? 'bg-slate-800 border-sky-400 text-white'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-sm border border-white/30 inline-block"
                              style={{ backgroundColor: pal.swatch }}
                            />
                            <span className="hidden sm:inline">{pal.label.split(' ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-slate-300">
                      <span>Movimento</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={hairState.motionAmount}
                        onChange={(e) =>
                          setHairState((prev) => ({ ...prev, motionAmount: Number(e.target.value) }))
                        }
                        className="w-16 h-1.5 accent-sky-500 cursor-pointer"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setHairState((prev) => ({ ...prev, enabled: !prev.enabled }))}
                      className={`px-2 py-1 rounded-md font-bold border cursor-pointer ${
                        hairState.enabled
                          ? 'bg-violet-600/30 border-violet-400/70 text-violet-100'
                          : 'bg-slate-900 border-slate-800 text-slate-500'
                      }`}
                    >
                      {hairState.enabled ? 'Peruca ON' : 'Peruca OFF'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'rig' && (
              <div className="space-y-2.5 text-[11px]">
                {/* Row 1: Skeleton X-Ray, Head/Eye Mouse Look-At, 3D Grid, Half Mirror */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowSkeletonRig((v) => !v)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        showSkeletonRig
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Bone className="w-3.5 h-3.5" />
                      Esqueleto 3D ({skeletonSnap.joints.length} juntas)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMouseLookEnabled((v) => !v)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                        mouseLookEnabled
                          ? 'bg-pink-600/35 border-pink-400/70 text-pink-100'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <MousePointer2 className="w-3.5 h-3.5" />
                      Cabeça & Olhos no Mouse {mouseLookEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGrid3D((v) => !v)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg font-semibold border cursor-pointer ${
                        showGrid3D
                          ? 'bg-sky-600/25 border-sky-400/60 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Box className="w-3 h-3" />
                      Grade 3D
                    </button>
                    <button
                      type="button"
                      onClick={() => setMirrorHalfMode((v) => !v)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg font-semibold border cursor-pointer ${
                        mirrorHalfMode
                          ? 'bg-cyan-600/25 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                      Espelho X=0
                    </button>
                  </div>

                  {/* 60m Production Watchdog with 15m checkpoints */}
                  <div className="flex items-center gap-1.5 rounded-lg bg-slate-900/90 border border-slate-700/80 px-2 py-1 font-mono text-[10px] text-slate-300">
                    <Activity className="w-3 h-3 text-emerald-400" />
                    <span>
                      Sessão {elapsedMin}/{sessionBudgetMin}m
                    </span>
                    <span className="text-sky-300">
                      Check 15m: {completedChecks}/{totalChecks}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSessionBudgetMin((m) => m + 15)}
                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold cursor-pointer"
                      title="Estender checagem em +15 min"
                    >
                      +15m
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSessionElapsedSec(0);
                        setSessionBudgetMin(60);
                      }}
                      className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                      title="Resetar timer de produção"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Visual Connected Wave Motion Node Graph (12 / 24 / 30 FPS) */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                  {/* Node 1: Clock FPS */}
                  <div className="flex items-center gap-1.5 rounded-lg bg-slate-900 border border-indigo-500/40 px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setWaveNodes((w) => ({ ...w, playing: !w.playing }));
                        threeRef.current?.requestRender();
                      }}
                      className={`p-1 rounded font-bold cursor-pointer ${
                        waveNodes.playing
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                      title={waveNodes.playing ? 'Pausar Nodes' : 'Rodar Nodes'}
                    >
                      {waveNodes.playing ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                    </button>
                    <span className="text-[10px] font-bold text-indigo-300 uppercase">Clock</span>
                    {([12, 24, 30] as AnimationFpsMode[]).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => {
                          setWaveNodes((w) => ({ ...w, fps }));
                          threeRef.current?.requestRender();
                        }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                          waveNodes.fps === fps
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {fps}fps
                      </button>
                    ))}
                  </div>

                  <span className="text-slate-600 font-bold">→</span>

                  {/* Node 2: Wave Generator */}
                  <div className="flex items-center gap-2 rounded-lg bg-slate-900 border border-sky-500/40 px-2 py-1.5">
                    <span className="text-[10px] font-bold text-sky-300 uppercase">Onda</span>
                    <label className="flex items-center gap-1 text-[10px] text-slate-300">
                      <span>Freq</span>
                      <input
                        type="range"
                        min={0.3}
                        max={2.4}
                        step={0.05}
                        value={waveNodes.frequency}
                        onChange={(e) => {
                          setWaveNodes((w) => ({ ...w, frequency: Number(e.target.value) }));
                          threeRef.current?.requestRender();
                        }}
                        className="w-14 h-1.5 accent-sky-500 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[10px] text-slate-300">
                      <span>Amp</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={waveNodes.amplitude}
                        onChange={(e) => {
                          setWaveNodes((w) => ({ ...w, amplitude: Number(e.target.value) }));
                          threeRef.current?.requestRender();
                        }}
                        className="w-14 h-1.5 accent-sky-500 cursor-pointer"
                      />
                    </label>
                  </div>

                  <span className="text-slate-600 font-bold">→</span>

                  {/* Node 3: Output Routing Switches */}
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-900 border border-emerald-500/40 px-2 py-1">
                    {(
                      [
                        ['routeBreath', 'Respiração'],
                        ['routeHeadFollow', 'Cabeça'],
                        ['routeEyeLook', 'Olhos'],
                        ['routeHairWave', 'Cabelo'],
                        ['routeClothWave', 'Roupa'],
                      ] as Array<[keyof WaveNodeGraphState, string]>
                    ).map(([k, lbl]) => {
                      const on = Boolean(waveNodes[k]);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setWaveNodes((w) => ({ ...w, [k]: !on }));
                            threeRef.current?.requestRender();
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                            on
                              ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100'
                              : 'bg-slate-950 border-slate-800 text-slate-500'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
};
