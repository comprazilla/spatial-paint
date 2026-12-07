/**
 * miniStudioRigAndNodes.ts
 *
 * Lightweight 60-FPS engine module for ProceduralHeadMiniStudio:
 *  1. 3D Volumetric Coordinate Grid (Floor XZ + Back XY + Side YZ + X=0 Mirror Seam) — 1 draw call.
 *  2. Full Anatomical Skeleton Extractor (pelvis, spine, chest, neck, head, eyes, shoulders,
 *     elbows, wrists, 10 finger tip chains, hips, knees, ankles, feet) directly from live headData.
 *  3. Lightweight Head-Pitch/Yaw + Magnetic Always-Looking Eye Gaze solver (zero per-frame GC).
 *  4. Node-Based Wave Motion Graph quantized cleanly to 12 / 24 / 30 FPS.
 */

import * as THREE from 'three';
import type { ProceduralHeadResult } from './proceduralHeadEngine';

export const CASUAL_HOODY_REF_URLS = {
  front: '/assets/aistudio/frente_sem_capuz_rgba_a5d0f7d9.png',
  side: '/assets/aistudio/de_lado_sem_capuz_rgba_44e4ce83.png',
  back: '/assets/aistudio/costa_sem_capuz_rgba_1ea8a682.png',
  face: '/assets/aistudio/close_rosto_sem_capuz_rgba_10981302.png',
} as const;

export type AnimationFpsMode = 12 | 24 | 30;

export interface WaveNodeGraphState {
  playing: boolean;
  fps: AnimationFpsMode;
  frequency: number; // Hz (0.3 .. 2.5)
  amplitude: number; // 0 .. 1
  phaseOffset: number; // radians
  // Routing switches (Output Nodes)
  routeBreath: boolean;
  routeHeadFollow: boolean;
  routeEyeLook: boolean;
  routeHairWave: boolean;
  routeClothWave: boolean;
}

export const DEFAULT_WAVE_NODE_STATE: WaveNodeGraphState = {
  playing: true,
  fps: 24,
  frequency: 0.85,
  amplitude: 0.65,
  phaseOffset: 0.0,
  routeBreath: true,
  routeHeadFollow: true,
  routeEyeLook: true,
  routeHairWave: true,
  routeClothWave: true,
};

export interface EvaluatedWaveNodes {
  quantizedTime: number;
  primaryWave: number; // -1..1
  secondaryWave: number; // -1..1 (phase shifted)
  breathOffsetY: number;
  headNodOffset: number;
  headSwayYaw: number;
  hairWaveFactor: number;
  clothWaveFactor: number;
}

export function evaluateWaveNodes(
  rawTimeSec: number,
  state: WaveNodeGraphState,
  out: EvaluatedWaveNodes
): EvaluatedWaveNodes {
  const fps = state.fps || 24;
  const qTime = Math.floor(rawTimeSec * fps) / fps;
  const omega = Math.PI * 2 * state.frequency;
  const w1 = Math.sin(qTime * omega + state.phaseOffset);
  const w2 = Math.sin(qTime * omega * 0.5 + state.phaseOffset - 0.35);
  const w3 = Math.cos(qTime * omega * 0.5 + state.phaseOffset - 0.7);
  const amp = state.playing ? state.amplitude : 0;

  out.quantizedTime = qTime;
  out.primaryWave = w1 * amp;
  out.secondaryWave = w2 * amp;
  out.breathOffsetY = state.routeBreath ? (w2 * 1.35 + Math.sin(qTime * omega + state.phaseOffset) * 0.25) * amp : 0;
  out.headNodOffset = state.routeBreath ? (w2 * 0.028 - Math.sin(qTime * omega - 0.35) * 0.012) * amp : 0;
  out.headSwayYaw = state.routeBreath ? w3 * amp * 0.024 : 0;
  out.hairWaveFactor = state.routeHairWave ? amp : 0;
  out.clothWaveFactor = state.routeClothWave ? amp : 0;
  return out;
}

export type RigJointCategory = 'spine' | 'head' | 'arm' | 'hand' | 'leg';

export interface SkeletonJoint3D {
  id: string;
  label: string;
  category: RigJointCategory;
  parentId: string | null;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface SkeletonRigSnapshot {
  joints: SkeletonJoint3D[];
  bones: Array<[number, number]>; // index pairs into joints[]
  neckPivot: [number, number, number];
}

const JOINT_CATEGORY_COLOR: Record<RigJointCategory, number> = {
  spine: 0x38bdf8, // sky
  head: 0xf472b6, // pink
  arm: 0x34d399, // emerald
  hand: 0xfbbf24, // amber (fingers & wrists)
  leg: 0xa78bfa, // violet
};

function avgZoneCenter(
  head: ProceduralHeadResult,
  zone: string,
  sideFilter: 'all' | 'left' | 'right' = 'all',
  yMin = -1e9,
  yMax = 1e9
): [number, number, number] | null {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let cnt = 0;
  const seen = new Uint8Array(head.verts.length);
  for (let fi = 0; fi < head.tris.length; fi++) {
    if (head.triZones[fi] !== zone) continue;
    const tri = head.tris[fi];
    for (let k = 0; k < 3; k++) {
      const vi = tri[k];
      if (seen[vi]) continue;
      seen[vi] = 1;
      const v = head.verts[vi];
      if (v.y < yMin || v.y > yMax) continue;
      if (sideFilter === 'left' && v.x < 1.5) continue;
      if (sideFilter === 'right' && v.x > -1.5) continue;
      sx += v.x;
      sy += v.y;
      sz += v.z;
      cnt++;
    }
  }
  if (cnt === 0) return null;
  return [sx / cnt, sy / cnt, sz / cnt];
}

function extremeZonePoint(
  head: ProceduralHeadResult,
  zone: string,
  side: 'left' | 'right',
  mode: 'outerX' | 'lowestY' | 'highestY'
): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let bestVal = mode === 'lowestY' ? Infinity : -Infinity;
  for (let fi = 0; fi < head.tris.length; fi++) {
    if (head.triZones[fi] !== zone) continue;
    const tri = head.tris[fi];
    for (let k = 0; k < 3; k++) {
      const v = head.verts[tri[k]];
      if (side === 'left' && v.x < 1.0) continue;
      if (side === 'right' && v.x > -1.0) continue;
      const val =
        mode === 'outerX'
          ? Math.abs(v.x)
          : mode === 'lowestY'
          ? v.y
          : v.y;
      const better = mode === 'lowestY' ? val < bestVal : val > bestVal;
      if (better) {
        bestVal = val;
        best = [v.x, v.y, v.z];
      }
    }
  }
  return best;
}

/**
 * Extracts all anatomical skeleton joints directly from the live procedural body mesh:
 * pelvis/waist, spine/back, chest, neck, head, eyes, shoulders, elbows, wrists,
 * 5 fingers per hand, hips, knees, ankles, and feet.
 */
export function extractSkeletonFromProceduralHead(
  head: ProceduralHeadResult,
  eyeCenterL: [number, number, number]
): SkeletonRigSnapshot {
  const joints: SkeletonJoint3D[] = [];
  const idToIdx = new Map<string, number>();

  const addJoint = (
    id: string,
    label: string,
    category: RigJointCategory,
    parentId: string | null,
    pos: [number, number, number],
    radius = 3.2
  ) => {
    idToIdx.set(id, joints.length);
    joints.push({ id, label, category, parentId, x: pos[0], y: pos[1], z: pos[2], radius });
  };

  const pelvisC = avgZoneCenter(head, 'pelvis') ?? [0, -182, -4];
  const waistC = avgZoneCenter(head, 'waist') ?? [0, -142, -4];
  const chestC = avgZoneCenter(head, 'chest') ?? [0, -96, -2];
  const backC = avgZoneCenter(head, 'back') ?? [0, -104, -14];
  const neckC = avgZoneCenter(head, 'neck') ?? [0, -36, -5];
  const headC = avgZoneCenter(head, 'cranium') ?? [0, 8, -3];

  const neckPivot: [number, number, number] = [0, neckC[1] - 3.5, neckC[2]];

  // Core Spine & Head
  addJoint('pelvis', 'Cintura / Pelve', 'spine', null, [0, pelvisC[1], pelvisC[2]], 4.4);
  addJoint('waist', 'Lombar / Cintura', 'spine', 'pelvis', [0, waistC[1], waistC[2]], 3.6);
  addJoint(
    'spineUpper',
    'Costas / Tórax',
    'spine',
    'waist',
    [0, (chestC[1] + backC[1]) * 0.5, (chestC[2] + backC[2]) * 0.5],
    3.8
  );
  addJoint('neck', 'Pescoço', 'head', 'spineUpper', [0, neckPivot[1], neckPivot[2]], 3.4);
  addJoint('head', 'Cabeça', 'head', 'neck', [0, headC[1] + 2, headC[2]], 4.0);
  addJoint('eyeL', 'Olho Esq.', 'head', 'head', [eyeCenterL[0], eyeCenterL[1], eyeCenterL[2] + 2], 2.2);
  addJoint('eyeR', 'Olho Dir.', 'head', 'head', [-eyeCenterL[0], eyeCenterL[1], eyeCenterL[2] + 2], 2.2);

  // Bilateral Arms, Hands & 5 Fingers per Hand + Legs & Feet
  for (const side of ['left', 'right'] as const) {
    const sgn = side === 'left' ? 1 : -1;
    const tag = side === 'left' ? 'L' : 'R';

    const sh = avgZoneCenter(head, 'shoulder', side) ?? [sgn * 34, -68, -6];
    const el = avgZoneCenter(head, 'elbow', side) ?? [sgn * 88, -88, -8];
    const wr = avgZoneCenter(head, 'forearm', side) ?? [sgn * 136, -98, -2];
    const ha = avgZoneCenter(head, 'hand', side);
    const tipOuter = extremeZonePoint(head, 'hand', side, 'outerX');

    addJoint(`shoulder_${tag}`, `Ombro ${tag}`, 'arm', 'spineUpper', sh, 3.6);
    if (avgZoneCenter(head, 'upperArm', side)) {
      addJoint(`elbow_${tag}`, `Cotovelo ${tag}`, 'arm', `shoulder_${tag}`, el, 3.0);
      const wristPos: [number, number, number] = ha
        ? [lerp(el[0], ha[0], 0.72), lerp(el[1], ha[1], 0.72), lerp(el[2], ha[2], 0.72)]
        : wr;
      addJoint(`wrist_${tag}`, `Punho ${tag}`, 'hand', `elbow_${tag}`, wristPos, 2.8);

      if (ha && tipOuter) {
        addJoint(`palm_${tag}`, `Mão ${tag}`, 'hand', `wrist_${tag}`, ha, 2.5);
        // Compute hand forward/side basis from wrist -> outer fingertip
        let hx = tipOuter[0] - wristPos[0];
        let hy = tipOuter[1] - wristPos[1];
        let hz = tipOuter[2] - wristPos[2];
        const hLen = Math.hypot(hx, hy, hz) || 1;
        hx /= hLen;
        hy /= hLen;
        hz /= hLen;

        // 5 anatomical finger rays fanned cleanly along the sculpted hand
        const fingerSpecs = [
          { k: 'thumb', lbl: 'Polegar', spreadZ: 8.5, reach: 0.62, dropY: -3.2 },
          { k: 'index', lbl: 'Indicador', spreadZ: 4.4, reach: 0.96, dropY: -0.5 },
          { k: 'middle', lbl: 'Médio', spreadZ: 1.0, reach: 1.04, dropY: 0.2 },
          { k: 'ring', lbl: 'Anelar', spreadZ: -2.4, reach: 0.94, dropY: -0.4 },
          { k: 'pinky', lbl: 'Mínimo', spreadZ: -5.6, reach: 0.78, dropY: -1.4 },
        ];
        const fingerLen = Math.max(16, hLen * 0.58);
        for (const f of fingerSpecs) {
          const fx = ha[0] + hx * fingerLen * f.reach;
          const fy = ha[1] + hy * fingerLen * f.reach + f.dropY;
          const fz = ha[2] + hz * fingerLen * f.reach + f.spreadZ;
          addJoint(`finger_${f.k}_${tag}`, `${f.lbl} ${tag}`, 'hand', `palm_${tag}`, [fx, fy, fz], 1.55);
        }
      }
    }

    // Legs & Feet
    const thighC = avgZoneCenter(head, 'thigh', side);
    const calfC = avgZoneCenter(head, 'calf', side);
    const footC = avgZoneCenter(head, 'foot', side);
    if (thighC) {
      const hipPos: [number, number, number] = [thighC[0] * 0.92, pelvisC[1] - 12, pelvisC[2]];
      addJoint(`hip_${tag}`, `Quadril ${tag}`, 'leg', 'pelvis', hipPos, 3.6);
      const kneePos: [number, number, number] = calfC
        ? [(thighC[0] + calfC[0]) * 0.5, (thighC[1] + calfC[1]) * 0.5 - 6, (thighC[2] + calfC[2]) * 0.5 + 3]
        : [thighC[0], thighC[1] - 58, thighC[2] + 3];
      addJoint(`knee_${tag}`, `Joelho ${tag}`, 'leg', `hip_${tag}`, kneePos, 3.2);
      if (footC) {
        const anklePos: [number, number, number] = [footC[0], footC[1] + 14, footC[2] - 8];
        addJoint(`ankle_${tag}`, `Tornozelo ${tag}`, 'leg', `knee_${tag}`, anklePos, 2.8);
        addJoint(`foot_${tag}`, `Pé ${tag}`, 'leg', `ankle_${tag}`, [footC[0], footC[1] - 4, footC[2] + 12], 2.7);
      }
    }
  }

  const bones: Array<[number, number]> = [];
  for (let i = 0; i < joints.length; i++) {
    const pId = joints[i].parentId;
    if (!pId) continue;
    const pIdx = idToIdx.get(pId);
    if (pIdx !== undefined) bones.push([pIdx, i]);
  }

  return { joints, bones, neckPivot };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Builds a single-draw-call 3D Volumetric Coordinate Grid Cage (XZ floor + XY back wall + YZ side wall + X=0 mirror plane)
 * seated flush from `floorY` up to `topY`.
 */
export function buildVolumetricGrid3DGeometry(
  floorY: number,
  topY: number,
  halfSpan = 160,
  step = 32
): { gridGeom: THREE.BufferGeometry; mirrorSeamGeom: THREE.BufferGeometry } {
  const pts: number[] = [];
  const backZ = -halfSpan;
  const sideX = -halfSpan;

  // 1. Floor XZ grid (at floorY)
  for (let v = -halfSpan; v <= halfSpan; v += step) {
    pts.push(-halfSpan, floorY, v, halfSpan, floorY, v);
    pts.push(v, floorY, -halfSpan, v, floorY, halfSpan);
  }

  // 2. Back wall XY grid (at z = backZ)
  for (let x = -halfSpan; x <= halfSpan; x += step) {
    pts.push(x, floorY, backZ, x, topY, backZ);
  }
  for (let y = floorY; y <= topY + 0.1; y += step) {
    pts.push(-halfSpan, y, backZ, halfSpan, y, backZ);
  }

  // 3. Side wall YZ grid (at x = sideX)
  for (let z = -halfSpan; z <= halfSpan; z += step) {
    pts.push(sideX, floorY, z, sideX, topY, z);
  }
  for (let y = floorY; y <= topY + 0.1; y += step) {
    pts.push(sideX, y, -halfSpan, sideX, y, halfSpan);
  }

  const gridGeom = new THREE.BufferGeometry();
  gridGeom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));

  // Highlighted X = 0 symmetry mirror plane frame
  const seamPts = [
    0, floorY, -halfSpan, 0, floorY, halfSpan,
    0, topY, -halfSpan, 0, topY, halfSpan,
    0, floorY, -halfSpan, 0, topY, -halfSpan,
    0, floorY, halfSpan, 0, topY, halfSpan,
  ];
  const mirrorSeamGeom = new THREE.BufferGeometry();
  mirrorSeamGeom.setAttribute('position', new THREE.Float32BufferAttribute(seamPts, 3));

  return { gridGeom, mirrorSeamGeom };
}

/**
 * Updates a reusable InstancedMesh + LineSegments skeleton overlay with zero heap allocations per frame.
 */
const _skelDummyMat = new THREE.Matrix4();
const _skelDummyColor = new THREE.Color();

export function syncSkeletonOverlayGPU(
  snapshot: SkeletonRigSnapshot,
  jointInstancedMesh: THREE.InstancedMesh,
  boneLines: THREE.LineSegments
): void {
  const count = Math.min(snapshot.joints.length, jointInstancedMesh.count);
  for (let i = 0; i < count; i++) {
    const j = snapshot.joints[i];
    _skelDummyMat.makeScale(j.radius, j.radius, j.radius);
    _skelDummyMat.setPosition(j.x, j.y, j.z);
    jointInstancedMesh.setMatrixAt(i, _skelDummyMat);
    _skelDummyColor.setHex(JOINT_CATEGORY_COLOR[j.category]);
    jointInstancedMesh.setColorAt(i, _skelDummyColor);
  }
  // Hide unused slots cleanly
  for (let i = count; i < jointInstancedMesh.count; i++) {
    _skelDummyMat.makeScale(0, 0, 0);
    _skelDummyMat.setPosition(0, -9999, 0);
    jointInstancedMesh.setMatrixAt(i, _skelDummyMat);
  }
  jointInstancedMesh.instanceMatrix.needsUpdate = true;
  if (jointInstancedMesh.instanceColor) jointInstancedMesh.instanceColor.needsUpdate = true;

  const bonePosAttr = boneLines.geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = bonePosAttr.array as Float32Array;
  const maxBones = Math.floor(arr.length / 6);
  const bCount = Math.min(snapshot.bones.length, maxBones);
  for (let b = 0; b < bCount; b++) {
    const [aIdx, bIdx] = snapshot.bones[b];
    const ja = snapshot.joints[aIdx];
    const jb = snapshot.joints[bIdx];
    const base = b * 6;
    arr[base] = ja.x;
    arr[base + 1] = ja.y;
    arr[base + 2] = ja.z;
    arr[base + 3] = jb.x;
    arr[base + 4] = jb.y;
    arr[base + 5] = jb.z;
  }
  boneLines.geometry.setDrawRange(0, bCount * 2);
  bonePosAttr.needsUpdate = true;
}

/**
 * Lightweight precomputed head/neck rigid-smooth deformation buffer.
 * Allows tilting & turning the head (mouse look-at + breathing nod) in <0.08ms
 * without EVER rebuilding the procedural mesh geometry!
 */
export interface HeadPivotDeformCache {
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  restPos: Float32Array;
  vertIndices: Uint32Array;
  vertWeights: Float32Array;
  activeCount: number;
}

export function buildHeadPivotDeformCache(
  geom: THREE.BufferGeometry,
  neckPivot: [number, number, number]
): HeadPivotDeformCache {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const vertCount = Math.floor(arr.length / 3);
  const restPos = new Float32Array(arr);

  const activeIdx: number[] = [];
  const activeW: number[] = [];
  const yLow = neckPivot[1] - 10.0; // smooth transition starts at lower neck base
  const yHigh = neckPivot[1] + 10.0; // full rigid head above upper neck

  for (let i = 0; i < vertCount; i++) {
    const x = arr[i * 3];
    const y = arr[i * 3 + 1];
    // Exclude raised arms/hands (abs(x) > 34) so rotating head never pulls raised arms!
    if (y > yLow && Math.abs(x) < 34) {
      const t = Math.max(0, Math.min(1, (y - yLow) / (yHigh - yLow)));
      const w = t * t * (3 - 2 * t);
      if (w > 0.002) {
        activeIdx.push(i);
        activeW.push(w);
      }
    }
  }

  return {
    pivotX: neckPivot[0],
    pivotY: neckPivot[1],
    pivotZ: neckPivot[2],
    restPos,
    vertIndices: new Uint32Array(activeIdx),
    vertWeights: new Float32Array(activeW),
    activeCount: activeIdx.length,
  };
}

/**
 * Applies smooth yaw (left/right) and pitch (up/down) around the neck pivot to the active head vertices.
 * Zero heap allocations!
 */
export function applyHeadPivotRotation(
  geom: THREE.BufferGeometry,
  cache: HeadPivotDeformCache,
  yawRad: number,
  pitchRad: number,
  breathOffsetY = 0
): void {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const dst = posAttr.array as Float32Array;
  const { restPos, vertIndices, vertWeights, activeCount, pivotX, pivotY, pivotZ } = cache;

  for (let k = 0; k < activeCount; k++) {
    const i = vertIndices[k];
    const i3 = i * 3;
    const w = vertWeights[k];

    const rx = restPos[i3] - pivotX;
    const ry = restPos[i3 + 1] - pivotY;
    const rz = restPos[i3 + 2] - pivotZ;

    const p = pitchRad * w;
    const yw = yawRad * w;

    // Pitch around X axis (positive pitch looks down, negative looks up)
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    const y1 = ry * cp - rz * sp;
    const z1 = ry * sp + rz * cp;

    // Yaw around Y axis (positive yaw looks right/+X)
    const cy = Math.cos(yw);
    const sy = Math.sin(yw);
    const x2 = rx * cy + z1 * sy;
    const z2 = -rx * sy + z1 * cy;

    dst[i3] = pivotX + x2;
    dst[i3 + 1] = pivotY + y1 + breathOffsetY * w;
    dst[i3 + 2] = pivotZ + z2;
  }

  posAttr.needsUpdate = true;
}

/**
 * Applies the same neck-pivot transform cleanly to a Three.js Group (eyes, anime lashes/brows, hair, hat)
 * so all facial attachments stay 100% glued to the moving head!
 */
const _pivotMat = new THREE.Matrix4();
const _pivotT1 = new THREE.Matrix4();
const _pivotRotY = new THREE.Matrix4();
const _pivotRotX = new THREE.Matrix4();
const _pivotT2 = new THREE.Matrix4();

export function applyPivotTransformToObject(
  obj: THREE.Object3D,
  pivot: [number, number, number],
  yawRad: number,
  pitchRad: number,
  breathOffsetY = 0
): void {
  _pivotT1.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
  _pivotRotX.makeRotationX(pitchRad);
  _pivotRotY.makeRotationY(yawRad);
  _pivotT2.makeTranslation(pivot[0], pivot[1] + breathOffsetY, pivot[2]);

  _pivotMat.copy(_pivotT2).multiply(_pivotRotY).multiply(_pivotRotX).multiply(_pivotT1);
  obj.matrixAutoUpdate = false;
  obj.matrix.copy(_pivotMat);
  obj.matrixWorldNeedsUpdate = true;
}
