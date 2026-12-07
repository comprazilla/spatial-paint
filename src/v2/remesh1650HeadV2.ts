/**
 * remesh1650HeadV2.ts
 *
 * TRUE STUDIO MANIFOLD REMESH DIRECTLY ON THE RAW 1650 ANATOMICAL BASE MESH (`FEMALE_BASE_1650_URL`)
 * + FULL 39-HANDLE (68-POINT) SYMMETRIC LANDMARK CAGE FIT
 *
 * Pipeline:
 *  1. Loads the PURE, NEUTRAL, ORIGINAL 1650 studio mesh (`buildMeshFromPackedJSON`) —
 *     completely skipping `applyReferenceFaceSculpt` so ZERO old-character anatomy leaks in.
 *  2. Performs a genuine multi-stage isotropic manifold REMESH on the 1650 head, face, ears & neck:
 *       - Pass 1: Anti-T-junction manifold `subdivideSelectedTriangles` across full head, ears & neck
 *       - Pass 2 (+ optional Pass 2B Ultra): High-res uniform facial & ear manifold subdivision
 *       - Pass 3: Multi-pass isotropic `relaxMeshTangential` + volume-preserving `smoothHeadSilhouetteTaubin`
 *       - Pass 4: Hybrid Quad + Tri retopology (`convertHybridZonesToQuads`)
 *  3. Measures ALL 39 symmetric (= 68 full-face) anatomical anchors from `DEFAULT_HEAD_LANDMARKS_68_V2`
 *     directly on the neutral remeshed 1650 surface (exact matching IDs, true auricle isolation so the
 *     ear translates/aligns without ever pancaking, and eye-to-chin metric scaling so the tall cartoon
 *     1650 cranium scales naturally down into adult dome proportions without pulling the chin into the neck).
 *  4. Solves a bounded SPD Gaussian RBF warp + 3D profile sculpting (straight adult nasal bridge, clean
 *     V-jawline with submental throat undercut, malar cheekbone planes, rounded cranial dome) while
 *     strictly preserving `X = 0` symmetry, seamless body fusion, and `nonManifoldEdges === 0`.
 */

import {
  bakeBodyAndHandRig,
  computeFaceCavity,
  convertHybridZonesToQuads,
  relaxMeshTangential,
  smoothHeadSilhouetteTaubin,
  subdivideSelectedTriangles,
} from '../engine/handRig';
import {
  buildMeshFromPackedJSON,
  FEMALE_BASE_1650_URL,
  recomputeShellNormalsAndCenters,
} from '../engine/meshEngine';
import type {
  FacePoly,
  MeshShell,
  PackedMeshJSON,
  RawMesh,
  SurfaceAnchor,
  Vertex3D,
} from '../engine/types';
import type { FaceLandmark2D, LandmarkWarpMetrics, LandmarkZone } from './faceLandmarkWarpV2';
import { DEFAULT_HEAD_LANDMARKS_68_V2 } from './proceduralHeadMeshV2';
import type { ScratchFaceBuildResultV2 } from './scratchOriginalFace3DV2';

export type Remesh1650Density = 'balanced' | 'ultra' | 'fullBody';

export interface Remesh1650OptionsV2 {
  /** Master blend: 0.0 = Pure Neutral Remeshed 1650 Base → 1.0 = 100% Fitted to 68-Point Portrait */
  fitIntensity: number;
  /** 3D Facial Z-depth sculptural intensity (0.5..1.5, default 1.0) */
  faceDepth3D: number;
  /** Jawline & Adult V-Chin weight (0.0..1.5) */
  jawVContour: number;
  /** Straight Nose Bridge & Tip Projection weight (0.0..1.5) */
  noseProjection: number;
  /** Cupid's Bow & Full Lip Volume weight (0.0..1.5) */
  lipVolume: number;
  /** Cheekbone & Malar Plane weight (0.0..1.5) */
  cheekboneSculpt: number;
  /** Ear Size / Elevation Alignment weight (0.0..1.5) */
  earSculpt: number;
  /** Cranium Dome & Adult Neck weight (0.0..1.5) */
  craniumAndNeck: number;
  /** Remesh polygon density on the 1650 head */
  remeshDensity: Remesh1650Density;
  /** Active 39-handle (= 68 full-face) landmark cage */
  landmarks: FaceLandmark2D[];
}

export const DEFAULT_REMESH_1650_OPTIONS_V2: Remesh1650OptionsV2 = {
  fitIntensity: 1.0,
  faceDepth3D: 1.0,
  jawVContour: 1.0,
  noseProjection: 1.0,
  lipVolume: 1.0,
  cheekboneSculpt: 1.0,
  earSculpt: 1.0,
  craniumAndNeck: 1.0,
  remeshDensity: 'balanced',
  landmarks: DEFAULT_HEAD_LANDMARKS_68_V2,
};

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-d * d);
}

let cachedRaw1650Mesh: RawMesh | null = null;
let raw1650LoadPromise: Promise<RawMesh> | null = null;
const cachedNeutralRemeshShell = new Map<Remesh1650Density, MeshShell>();

/**
 * Registers an already-fetched 1650 PackedMeshJSON so V2 consumers reuse it without duplicate fetches.
 */
export function registerRaw1650BaseJSON(data: PackedMeshJSON): RawMesh {
  if (!cachedRaw1650Mesh) {
    cachedRaw1650Mesh = buildMeshFromPackedJSON(data);
  }
  return cachedRaw1650Mesh;
}

async function fetch1650WithRetry(url: string, maxAttempts = 4): Promise<PackedMeshJSON> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return (await res.json()) as PackedMeshJSON;
      }
      const err = new Error(`HTTP ${res.status} loading 1650 base mesh`);
      if (res.status < 500 && res.status !== 429) {
        throw err;
      }
      lastErr = err;
    } catch (err) {
      lastErr = err;
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => window.setTimeout(r, 350 * Math.pow(2, attempt)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to load 1650 base mesh');
}

/**
 * Fetches and caches the pure, neutral 1650 studio base mesh (`FEMALE_BASE_1650_URL`).
 */
export async function loadRaw1650BaseMeshV2(): Promise<RawMesh> {
  if (cachedRaw1650Mesh) return cachedRaw1650Mesh;
  if (!raw1650LoadPromise) {
    raw1650LoadPromise = fetch1650WithRetry(FEMALE_BASE_1650_URL)
      .then((data) => {
        const raw = registerRaw1650BaseJSON(data);
        return raw;
      })
      .catch((err) => {
        raw1650LoadPromise = null;
        throw err;
      });
  }
  return raw1650LoadPromise;
}

function cloneRawMesh(src: RawMesh): RawMesh {
  return {
    verts: src.verts.map((v) => ({ x: v.x, y: v.y, z: v.z, sym: v.sym })),
    faces: src.faces.map((f) => ({ v: [...f.v], block: f.block })),
  };
}

function bakeShellFromRaw(raw: RawMesh): MeshShell {
  const V = raw.verts.length;
  const F = raw.faces.length;
  const restX = new Float32Array(V);
  const restY = new Float32Array(V);
  const restZ = new Float32Array(V);
  for (let i = 0; i < V; i++) {
    restX[i] = raw.verts[i].x;
    restY[i] = raw.verts[i].y;
    restZ[i] = raw.verts[i].z;
  }

  const rig = bakeBodyAndHandRig(restX, restY, restZ, raw.faces, true);

  const shell: MeshShell = {
    verts: raw.verts.map((v) => ({ ...v })),
    faces: raw.faces,
    restX,
    restY,
    restZ,
    restNorms: new Float32Array(V * 3),
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fSmoothNorm: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fCavity: new Float32Array(F),
    vRebuildHeat: new Float32Array(V),
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    rig,
  };

  recomputeShellNormalsAndCenters(shell);
  shell.restNorms.set(shell.vNorms);
  computeFaceCavity(shell);
  return shell;
}

/**
 * Watertight manifold closure of the raw 1650 open eye sockets and mouth slit AFTER `bakeBodyAndHandRig`
 * has extracted the boundary loops. Builds smooth convex 3D eyeball domes (sclema + cornea bulge) and
 * a recessed symmetric mouth closure so Three.js never renders open holes or BackSide black cavities.
 */
function capEyeAndMouthCavitiesOnShell(shell: MeshShell): void {
  const fRig = shell.rig.face;
  if (!fRig.valid) return;

  const loopsToCap: Array<{ loop: number[]; zCenterBias: number; symCenter: boolean }> = [];
  if (fRig.eyeL?.ring && fRig.eyeL.ring.length >= 6) {
    loopsToCap.push({ loop: fRig.eyeL.ring, zCenterBias: 1.45, symCenter: false });
  }
  if (fRig.eyeR?.ring && fRig.eyeR.ring.length >= 6) {
    loopsToCap.push({ loop: fRig.eyeR.ring, zCenterBias: 1.45, symCenter: false });
  }
  if (fRig.mouthRing && fRig.mouthRing.length >= 6) {
    loopsToCap.push({ loop: fRig.mouthRing, zCenterBias: -0.25, symCenter: true });
  }
  if (loopsToCap.length === 0) return;

  const oldV = shell.verts.length;
  const oldF = shell.faces.length;
  const newVerts: Vertex3D[] = [];
  const newFaces: FacePoly[] = [];

  for (let l = 0; l < loopsToCap.length; l++) {
    const spec = loopsToCap[l];
    const rawLoop = spec.loop;
    const n = rawLoop.length;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
      const v = shell.verts[rawLoop[i]];
      cx += v.x;
      cy += v.y;
      cz += v.z;
    }
    cx = spec.symCenter ? 0 : cx / n;
    cy /= n;
    cz /= n;

    // Ensure counter-clockwise winding in XY so outward normals point strictly +Z
    let signedArea2 = 0;
    for (let i = 0; i < n; i++) {
      const a = shell.verts[rawLoop[i]];
      const b = shell.verts[rawLoop[(i + 1) % n]];
      signedArea2 += (a.x - cx) * (b.y - cy) - (b.x - cx) * (a.y - cy);
    }
    const loop = signedArea2 >= 0 ? rawLoop : [...rawLoop].reverse();

    const midIndices: number[] = [];
    const midZ = cz + spec.zCenterBias * 0.68;
    for (let i = 0; i < n; i++) {
      const rv = shell.verts[loop[i]];
      const idx = oldV + newVerts.length;
      const isSym = spec.symCenter && Boolean(rv.sym);
      const mx = isSym ? 0 : rv.x + (cx - rv.x) * 0.54;
      const my = rv.y + (cy - rv.y) * 0.54;
      const mz = rv.z + (midZ - rv.z) * 0.58;
      newVerts.push({ x: mx, y: my, z: mz, sym: isSym });
      midIndices.push(idx);
    }

    const centerIdx = oldV + newVerts.length;
    newVerts.push({
      x: cx,
      y: cy,
      z: cz + spec.zCenterBias,
      sym: spec.symCenter,
    });

    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      newFaces.push({
        v: [loop[i], loop[ni], midIndices[ni], midIndices[i]],
        block: 'head',
      });
    }
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      newFaces.push({
        v: [midIndices[i], midIndices[ni], centerIdx],
        block: 'head',
      });
    }
  }

  const newV = oldV + newVerts.length;
  const newF = oldF + newFaces.length;

  for (let i = 0; i < newVerts.length; i++) {
    shell.verts.push(newVerts[i]);
  }
  for (let i = 0; i < newFaces.length; i++) {
    shell.faces.push(newFaces[i]);
  }

  const growF32 = (src: Float32Array, mult = 1, fillVal = 0): Float32Array => {
    const dst = new Float32Array(newV * mult);
    dst.set(src);
    if (fillVal !== 0) dst.fill(fillVal, src.length);
    return dst;
  };
  const growI8 = (src: Int8Array, fillVal = 0): Int8Array => {
    const dst = new Int8Array(newV);
    dst.set(src);
    if (fillVal !== 0) dst.fill(fillVal, src.length);
    return dst;
  };
  const growFaceU8 = (src: Uint8Array): Uint8Array => {
    const dst = new Uint8Array(newF);
    dst.set(src);
    return dst;
  };

  shell.restX = growF32(shell.restX);
  shell.restY = growF32(shell.restY);
  shell.restZ = growF32(shell.restZ);
  for (let i = oldV; i < newV; i++) {
    shell.restX[i] = shell.verts[i].x;
    shell.restY[i] = shell.verts[i].y;
    shell.restZ[i] = shell.verts[i].z;
  }

  shell.restNorms = new Float32Array(newV * 3);
  shell.vNorms = new Float32Array(newV * 3);
  shell.vRebuildHeat = growF32(shell.vRebuildHeat);
  shell.px = new Float32Array(newV);
  shell.py = new Float32Array(newV);
  shell.pz = new Float32Array(newV);

  shell.fNorms = new Float32Array(newF * 3);
  shell.fSmoothNorm = new Float32Array(newF * 3);
  shell.fCenters = new Float32Array(newF * 3);
  shell.fCavity = new Float32Array(newF);

  const rig = shell.rig;
  rig.armSide = growI8(rig.armSide);
  rig.armWeight = growF32(rig.armWeight);
  rig.forearmWeight = growF32(rig.forearmWeight);
  rig.forearmTwist = growF32(rig.forearmTwist);
  rig.wristWeight = growF32(rig.wristWeight);
  rig.legSide = growI8(rig.legSide);
  rig.legWeight = growF32(rig.legWeight);
  rig.shinWeight = growF32(rig.shinWeight);
  rig.ankleWeight = growF32(rig.ankleWeight);
  rig.toeWeight = growF32(rig.toeWeight);
  rig.kneeFrontSign = growF32(rig.kneeFrontSign);
  rig.fingerId = growI8(rig.fingerId, -1);
  rig.fingerId2 = growI8(rig.fingerId2, -1);
  rig.fingerWeight = growF32(rig.fingerWeight);
  rig.fingerWeight2 = growF32(rig.fingerWeight2);
  rig.fingerT = growF32(rig.fingerT);
  rig.dorsalSign = growF32(rig.dorsalSign);
  rig.nailFaceTag = growFaceU8(rig.nailFaceTag);

  fRig.upperLidWeight = growF32(fRig.upperLidWeight);
  fRig.lowerLidWeight = growF32(fRig.lowerLidWeight);
  fRig.jawWeight = growF32(fRig.jawWeight);
  fRig.lipFaceTag = growFaceU8(fRig.lipFaceTag);

  recomputeShellNormalsAndCenters(shell);
  shell.restNorms.set(shell.vNorms);
  computeFaceCavity(shell);
}

/**
 * Builds (and caches) a pure, neutral, studio-quality isotropic manifold REMESH
 * directly from the raw 1650 mesh — WITHOUT `applyReferenceFaceSculpt` (zero old character!).
 */
export function getNeutralRemeshed1650ShellV2(
  raw1650: RawMesh,
  density: Remesh1650Density = 'balanced'
): MeshShell {
  const cached = cachedNeutralRemeshShell.get(density);
  if (cached) return cached;

  let remeshed: RawMesh;

  if (density === 'fullBody') {
    // Full-Body Procedural Remesh:
    // Pass 1 subdivides 100% of the 1650 base mesh seamlessly (head, neck, clavicles, torso,
    // shoulders, arms, elbows, forearms, wrists, 5-finger hands, hips, thighs, knees, calves, ankles, feet)
    // so there is ZERO density cliff at the neck (y=76).
    const pass1 = subdivideSelectedTriangles(
      cloneRawMesh(raw1650),
      () => true,
      0.50
    );

    // Pass 2 adds high-res anatomical resolution on the sculpted face/ears AND the
    // continuous neck-to-clavicle collar without over-inflating edge counts on lower limbs.
    remeshed = subdivideSelectedTriangles(
      pass1,
      (_cx, cy, cz, acx) => {
        const isFaceAndJaw = acx < 27.5 && cy >= 92.0 && cy <= 168.0 && cz >= -2.0;
        const isEarZone = acx >= 19.5 && cy >= 115.0 && cy <= 148.0 && cz >= -20.0 && cz <= 6.0;
        const isNeckCollar = cy >= 52.0 && cy <= 96.0 && acx <= 34.0;
        return isFaceAndJaw || isEarZone || isNeckCollar;
      },
      0.42
    );

    // Isotropic tangential relaxation across head, neck, torso, limbs & joints (protecting thin distal finger/toe tips)
    relaxMeshTangential(
      remeshed,
      (v) => v.y >= 80 || (Math.abs(v.x) < 164 && v.y > -392),
      3,
      0.28
    );
    smoothHeadSilhouetteTaubin(remeshed, 4);
    relaxMeshTangential(remeshed, (v) => v.y >= 92 && v.z >= 4, 2, 0.22);
  } else {
    // Step 1: Remesh Pass 1 — Uniform anti-T-junction manifold subdivision over the ENTIRE 1650 head, ears & neck
    const pass1 = subdivideSelectedTriangles(
      cloneRawMesh(raw1650),
      (_cx, cy, _cz, _acx) => cy >= 76,
      0.52
    );

    // Step 2: Remesh Pass 2 — High-resolution uniform facial & ear remesh
    remeshed = subdivideSelectedTriangles(
      pass1,
      (_cx, cy, cz, acx) => {
        const isFaceAndJaw = acx < 27.5 && cy >= 92.0 && cy <= 168.0 && cz >= -2.0;
        const isEarZone = acx >= 19.5 && cy >= 115.0 && cy <= 148.0 && cz >= -20.0 && cz <= 6.0;
        return isFaceAndJaw || isEarZone;
      },
      0.42
    );

    // Optional Pass 2B (Ultra Remesh)
    if (density === 'ultra') {
      remeshed = subdivideSelectedTriangles(
        remeshed,
        (_cx, cy, cz, acx) => acx < 21.5 && cy >= 98.0 && cy <= 152.0 && cz >= 8.0,
        0.30
      );
    }

    // Step 3: Isotropic Tangential Remesh Relaxation + Taubin Volume-Preserving Smoothing
    relaxMeshTangential(remeshed, (v) => v.y >= 80, 4, 0.34);
    smoothHeadSilhouetteTaubin(remeshed, 4);
    relaxMeshTangential(remeshed, (v) => v.y >= 92 && v.z >= 4, 2, 0.22);
  }

  for (let i = 0; i < remeshed.verts.length; i++) {
    if (remeshed.verts[i].sym) remeshed.verts[i].x = 0;
  }

  // Step 4: Hybrid Quad + Tri Studio Retopology
  convertHybridZonesToQuads(remeshed);

  const shell = bakeShellFromRaw(remeshed);
  cachedNeutralRemeshShell.set(density, shell);
  return shell;
}

/**
 * Dynamically extracts ALL 39 symmetric (= 68 full-face) anatomical anchors matching
 * EVERY ID in `DEFAULT_HEAD_LANDMARKS_68_V2` directly on the neutral remeshed 1650 head.
 */
function extractNeutral1650Landmarks68(shell: MeshShell): Map<string, Vec3> {
  const map = new Map<string, Vec3>();
  const rx = shell.restX;
  const ry = shell.restY;
  const rz = shell.restZ;
  const V = rx.length;
  const face = shell.rig.face;

  const findMaxXInBand = (yMin: number, yMax: number, zMin: number, zMax: number): Vec3 => {
    let best = -1;
    let bestX = -1e9;
    for (let i = 0; i < V; i++) {
      if (ry[i] >= yMin && ry[i] <= yMax && rz[i] >= zMin && rz[i] <= zMax && rx[i] > bestX) {
        bestX = rx[i];
        best = i;
      }
    }
    if (best < 0) return { x: 18, y: (yMin + yMax) * 0.5, z: (zMin + zMax) * 0.5 };
    return { x: rx[best], y: ry[best], z: rz[best] };
  };

  const findFrontMidlineAtY = (targetY: number, bandY = 2.6): Vec3 => {
    let best = -1;
    let bestScore = -1e9;
    for (let i = 0; i < V; i++) {
      if (Math.abs(rx[i]) <= 2.6 && Math.abs(ry[i] - targetY) <= bandY) {
        const sc = rz[i] - Math.abs(ry[i] - targetY) * 1.15 - Math.abs(rx[i]) * 0.6;
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      }
    }
    if (best < 0) return { x: 0, y: targetY, z: 22 };
    return { x: 0, y: ry[best], z: rz[best] };
  };

  const findFrontSurfaceAtXY = (tx: number, ty: number, zMin = 4): Vec3 => {
    let best = -1;
    let bestScore = -1e9;
    for (let i = 0; i < V; i++) {
      if (rz[i] < zMin) continue;
      const dx = rx[i] - tx;
      const dy = ry[i] - ty;
      const d2 = dx * dx + dy * dy;
      if (d2 > 64) continue;
      const sc = rz[i] * 0.35 - Math.sqrt(d2) * 1.8;
      if (sc > bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    if (best < 0) return { x: tx, y: ty, z: 18 };
    return { x: rx[best], y: ry[best], z: rz[best] };
  };

  const sampleArc = (arc: number[], t: number): Vec3 | null => {
    if (!arc || arc.length === 0) return null;
    const fIdx = clamp(t, 0, 1) * (arc.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(arc.length - 1, i0 + 1);
    const frac = fIdx - i0;
    const a = arc[i0];
    const b = arc[i1];
    return {
      x: Math.abs(rx[a] * (1 - frac) + rx[b] * frac),
      y: ry[a] * (1 - frac) + ry[b] * frac,
      z: rz[a] * (1 - frac) + rz[b] * frac,
    };
  };

  // 1. Crown, Chin & Cranium/Forehead (5 IDs: crown, hairline, foreheadSide, templeHigh, temple)
  let maxY = -1e9;
  let crownIdx = -1;
  let minChinScore = 1e9;
  let chinIdx = -1;
  for (let i = 0; i < V; i++) {
    if (ry[i] > maxY && Math.abs(rx[i]) < 5.5) {
      maxY = ry[i];
      crownIdx = i;
    }
    if (ry[i] >= 97 && ry[i] <= 109 && Math.abs(rx[i]) <= 3.5 && rz[i] >= 16) {
      const score = ry[i] - (rz[i] - 18) * 0.25;
      if (score < minChinScore) {
        minChinScore = score;
        chinIdx = i;
      }
    }
  }
  const crownPt: Vec3 =
    crownIdx >= 0 ? { x: 0, y: ry[crownIdx], z: rz[crownIdx] } : { x: 0, y: 177.5, z: -2 };
  const chinPt: Vec3 =
    chinIdx >= 0 ? { x: 0, y: ry[chinIdx], z: rz[chinIdx] } : { x: 0, y: 102.5, z: 23.5 };

  map.set('crown', crownPt);
  map.set('chinTip', chinPt);

  map.set('hairline', findFrontMidlineAtY(159.5, 3.5));
  // Lateral forehead/temple strictly forward of ear (z >= 4 so temple never snaps onto ear!)
  map.set('foreheadSide', findMaxXInBand(156.0, 165.0, 2.0, 20.0));
  map.set('templeHigh', findMaxXInBand(147.0, 155.5, 3.0, 20.0));
  map.set('temple', findMaxXInBand(139.0, 146.5, 4.5, 20.0));

  // 2. Real 1650 Eye Ring (7 exact IDs: eyeInner, eyeTopIn, eyeTopMid, eyeTopOut, eyeOuter, eyeBotOut, eyeBotIn)
  //    + 4 Brow IDs (browInner, browMid, browPeak, browTail)
  const eyePos =
    face.eyeL && rx[face.eyeL.outerIdx] > 0
      ? face.eyeL
      : face.eyeR && rx[face.eyeR.outerIdx] > 0
      ? face.eyeR
      : null;

  let eyeCy = 134.0;
  let eyeInX = 7.6;
  let eyeOutX = 20.5;
  if (eyePos) {
    const ensureInnerToOuter = (arc: number[]): number[] => {
      if (arc.length < 2) return arc;
      return Math.abs(rx[arc[0]]) <= Math.abs(rx[arc[arc.length - 1]]) ? arc : [...arc].reverse();
    };
    const upArc = ensureInnerToOuter(eyePos.upperArc);
    const loArc = ensureInnerToOuter(eyePos.lowerArc);

    const pIn = sampleArc(upArc, 0) ?? { x: Math.abs(rx[eyePos.innerIdx]), y: ry[eyePos.innerIdx], z: rz[eyePos.innerIdx] };
    const pTopIn = sampleArc(upArc, 0.25) ?? pIn;
    const pTopMid = sampleArc(upArc, 0.50) ?? pIn;
    const pTopOut = sampleArc(upArc, 0.76) ?? pIn;
    const pOut = sampleArc(upArc, 1.0) ?? { x: Math.abs(rx[eyePos.outerIdx]), y: ry[eyePos.outerIdx], z: rz[eyePos.outerIdx] };
    const pBotOut = sampleArc(loArc, 0.72) ?? pOut;
    const pBotIn = sampleArc(loArc, 0.28) ?? pIn;

    map.set('eyeInner', pIn);
    map.set('eyeTopIn', pTopIn);
    map.set('eyeTopMid', pTopMid);
    map.set('eyeTopOut', pTopOut);
    map.set('eyeOuter', pOut);
    map.set('eyeBotOut', pBotOut);
    map.set('eyeBotIn', pBotIn);

    eyeCy = (pIn.y + pOut.y) * 0.5;
    eyeInX = pIn.x;
    eyeOutX = pOut.x;

    if (eyePos.browSurfaceCurve && eyePos.browSurfaceCurve.length >= 5) {
      const sampleAnchor = (t: number): Vec3 => {
        const idx = clamp(Math.round(t * (eyePos.browSurfaceCurve.length - 1)), 0, eyePos.browSurfaceCurve.length - 1);
        const a = eyePos.browSurfaceCurve[idx];
        const fv = shell.faces[a.fi]?.v;
        const i0 = a.v0 ?? fv?.[0] ?? 0;
        const i1 = a.v1 ?? fv?.[1] ?? 0;
        const i2 = a.v2 ?? fv?.[2] ?? 0;
        return {
          x: Math.abs(rx[i0] * a.w0 + rx[i1] * a.w1 + rx[i2] * a.w2),
          y: ry[i0] * a.w0 + ry[i1] * a.w1 + ry[i2] * a.w2,
          z: rz[i0] * a.w0 + rz[i1] * a.w1 + rz[i2] * a.w2,
        };
      };
      map.set('browInner', sampleAnchor(0.0));
      map.set('browMid', sampleAnchor(0.36));
      map.set('browPeak', sampleAnchor(0.68));
      map.set('browTail', sampleAnchor(1.0));
    } else {
      map.set('browInner', findFrontSurfaceAtXY(Math.max(4.5, eyeInX - 1.2), eyeCy + 7.2));
      map.set('browMid', findFrontSurfaceAtXY(eyeInX + (eyeOutX - eyeInX) * 0.36, eyeCy + 8.8));
      map.set('browPeak', findFrontSurfaceAtXY(eyeInX + (eyeOutX - eyeInX) * 0.68, eyeCy + 9.4));
      map.set('browTail', findFrontSurfaceAtXY(eyeOutX + 1.8, eyeCy + 7.2));
    }
  } else {
    map.set('eyeInner', { x: 7.6, y: 132.7, z: 21.6 });
    map.set('eyeTopIn', { x: 10.8, y: 135.4, z: 21.2 });
    map.set('eyeTopMid', { x: 14.2, y: 136.4, z: 20.5 });
    map.set('eyeTopOut', { x: 17.6, y: 136.1, z: 19.2 });
    map.set('eyeOuter', { x: 20.5, y: 135.6, z: 18.3 });
    map.set('eyeBotOut', { x: 17.5, y: 132.4, z: 19.0 });
    map.set('eyeBotIn', { x: 11.2, y: 131.3, z: 20.8 });
    map.set('browInner', { x: 6.2, y: 141.0, z: 23.0 });
    map.set('browMid', { x: 11.0, y: 142.8, z: 21.6 });
    map.set('browPeak', { x: 15.2, y: 143.4, z: 19.8 });
    map.set('browTail', { x: 20.2, y: 140.5, z: 15.2 });
  }

  // 3. Nose (6 exact IDs: noseRadix, noseBridge, noseTip, subnasale, noseWing, nostril)
  const noseTipPt: Vec3 =
    face.noseTipIdx >= 0
      ? { x: 0, y: ry[face.noseTipIdx], z: rz[face.noseTipIdx] }
      : findFrontMidlineAtY(121.0, 2.5);
  map.set('noseTip', noseTipPt);
  map.set('noseRadix', findFrontMidlineAtY(eyeCy + 0.5, 2.4));
  map.set('noseBridge', findFrontMidlineAtY((eyeCy + noseTipPt.y) * 0.5, 2.4));
  map.set('subnasale', findFrontMidlineAtY(noseTipPt.y - 3.6, 2.2));

  const nostrilIdx =
    face.nostrilLIdx >= 0 && rx[face.nostrilLIdx] > 0
      ? face.nostrilLIdx
      : face.nostrilRIdx >= 0 && rx[face.nostrilRIdx] > 0
      ? face.nostrilRIdx
      : -1;
  if (nostrilIdx >= 0) {
    map.set('nostril', { x: Math.abs(rx[nostrilIdx]), y: ry[nostrilIdx], z: rz[nostrilIdx] });
    map.set('noseWing', {
      x: Math.abs(rx[nostrilIdx]) + 1.9,
      y: ry[nostrilIdx] + 0.9,
      z: rz[nostrilIdx] - 0.5,
    });
  } else {
    map.set('nostril', findFrontSurfaceAtXY(3.2, noseTipPt.y - 2.4, 22));
    map.set('noseWing', findFrontSurfaceAtXY(5.6, noseTipPt.y - 1.5, 18));
  }

  // 4. Mouth & Lips (6 exact IDs: lipCupidCenter, lipCupidPeak, mouthCenter, mouthCorner, lipBotMid, lipBotSide)
  if (face.mouthUpperArc.length >= 3 && face.mouthLowerArc.length >= 3) {
    const upOut = face.upperLipOuter.length >= 3 ? face.upperLipOuter : face.mouthUpperArc;
    const loOut = face.lowerLipOuter.length >= 3 ? face.lowerLipOuter : face.mouthLowerArc;

    const findMidlineVert = (arr: number[]): Vec3 => {
      let best = arr[0];
      let bestAbsX = Math.abs(rx[best]);
      for (let k = 1; k < arr.length; k++) {
        const ax = Math.abs(rx[arr[k]]);
        if (ax < bestAbsX) {
          bestAbsX = ax;
          best = arr[k];
        }
      }
      return { x: 0, y: ry[best], z: rz[best] };
    };

    const findCornerVert = (arr: number[]): Vec3 => {
      let best = arr[0];
      for (let k = 1; k < arr.length; k++) {
        if (rx[arr[k]] > rx[best]) best = arr[k];
      }
      return { x: Math.abs(rx[best]), y: ry[best], z: rz[best] };
    };

    const lipUpMid = findMidlineVert(upOut);
    const lipLoMid = findMidlineVert(loOut);
    const mouthMid = findMidlineVert(face.mouthUpperArc);
    const corner = findCornerVert(face.mouthUpperArc);

    const cupidPeak = findFrontSurfaceAtXY(corner.x * 0.36, lipUpMid.y + 0.35, 18);
    const botSide = findFrontSurfaceAtXY(corner.x * 0.52, lipLoMid.y + 0.45, 18);

    map.set('lipCupidCenter', lipUpMid);
    map.set('lipCupidPeak', cupidPeak);
    map.set('mouthCenter', mouthMid);
    map.set('mouthCorner', corner);
    map.set('lipBotMid', lipLoMid);
    map.set('lipBotSide', botSide);
  } else {
    map.set('lipCupidCenter', { x: 0, y: 113.2, z: 27.2 });
    map.set('lipCupidPeak', { x: 2.8, y: 113.5, z: 26.2 });
    map.set('mouthCenter', { x: 0, y: 111.3, z: 26.0 });
    map.set('mouthCorner', { x: 7.0, y: 111.0, z: 22.8 });
    map.set('lipBotMid', { x: 0, y: 108.3, z: 25.2 });
    map.set('lipBotSide', { x: 3.6, y: 108.8, z: 24.4 });
  }

  // 5. Cheeks & Jawline (6 exact IDs: cheekbone, cheekLower, jawAngle, jawLower, chinSide, chinTip)
  //    Strict `z >= 5.5` excludes the lateral ear & neck completely!
  map.set('cheekbone', findMaxXInBand(126.0, 134.0, 6.0, 22.0));
  map.set('cheekLower', findMaxXInBand(117.0, 125.5, 6.0, 22.0));
  map.set('jawAngle', findMaxXInBand(109.5, 116.5, 3.0, 19.0));
  map.set('jawLower', findMaxXInBand(105.0, 109.5, 8.0, 22.0));
  map.set('chinSide', findMaxXInBand(102.0, 105.0, 14.0, 24.0));

  // 6. Real 1650 Ear Auricle (3 exact IDs: earTop, earMid, earLobe)
  //    Strictly isolate ONLY the true projecting auricle (`rx >= 26.8 && ry <= 139.5`) so parietal skull/temple never contaminate it!
  const earVerts: number[] = [];
  for (let i = 0; i < V; i++) {
    if (rx[i] >= 26.8 && ry[i] >= 119.5 && ry[i] <= 139.5 && rz[i] >= -15.5 && rz[i] <= -3.5) {
      earVerts.push(i);
    }
  }
  if (earVerts.length >= 6) {
    let minY = 1e9;
    let maxY = -1e9;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let maxEarX = -1e9;
    let midIdx = earVerts[0];
    for (let k = 0; k < earVerts.length; k++) {
      const vi = earVerts[k];
      sumX += rx[vi];
      sumY += ry[vi];
      sumZ += rz[vi];
      if (ry[vi] < minY) minY = ry[vi];
      if (ry[vi] > maxY) maxY = ry[vi];
      if (rx[vi] > maxEarX) {
        maxEarX = rx[vi];
        midIdx = vi;
      }
    }
    const cx = sumX / earVerts.length;
    const cy = sumY / earVerts.length;
    const cz = sumZ / earVerts.length;
    // Place earTop & earLobe symmetrically around the auricle centroid without crushing height
    const halfH = clamp((maxY - minY) * 0.44, 7.0, 10.5);
    map.set('earTop', { x: cx + 1.0, y: cy + halfH, z: cz });
    map.set('earMid', { x: rx[midIdx], y: ry[midIdx], z: rz[midIdx] });
    map.set('earLobe', { x: cx - 0.8, y: cy - halfH, z: cz + 1.2 });
  } else {
    map.set('earTop', { x: 27.5, y: 141.0, z: -9.5 });
    map.set('earMid', { x: 30.2, y: 133.0, z: -10.5 });
    map.set('earLobe', { x: 25.8, y: 123.5, z: -8.0 });
  }

  // 7. Real 1650 Neck Column (2 exact IDs: neckUpper, neckBase)
  map.set('neckUpper', findMaxXInBand(92.0, 99.5, -6.0, 10.0));
  map.set('neckBase', findMaxXInBand(82.0, 91.5, -8.0, 10.0));

  return map;
}

/**
 * Solves `A * x = b` via Gaussian elimination with partial pivoting (N <= 105 -> < 0.3ms).
 */
function solveLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(A);
  const rhs = new Float64Array(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col * n + col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row * n + col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = row;
      }
    }
    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const tmp = M[col * n + k];
        M[col * n + k] = M[pivotRow * n + k];
        M[pivotRow * n + k] = tmp;
      }
      const tmpR = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tmpR;
    }

    const diag = M[col * n + col];
    if (Math.abs(diag) < 1e-10) continue;

    for (let row = col + 1; row < n; row++) {
      const factor = M[row * n + col] / diag;
      if (factor === 0) continue;
      for (let k = col + 1; k < n; k++) {
        M[row * n + k] -= factor * M[col * n + k];
      }
      rhs[row] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = rhs[row];
    for (let k = row + 1; k < n; k++) {
      sum -= M[row * n + k] * x[k];
    }
    const diag = M[row * n + row];
    x[row] = Math.abs(diag) > 1e-10 ? sum / diag : 0;
  }
  return x;
}

/**
 * Projects 9 smooth barycentric brow surface anchors directly onto the remeshed 1650 forehead
 * following the exact 4 portrait brow landmarks (`browInner`, `browMid`, `browPeak`, `browTail`).
 */
function projectExactBrowAnchorsOnShell(
  shell: MeshShell,
  side: 1 | -1,
  browPts2D: Array<{ x: number; y: number }>
): SurfaceAnchor[] {
  const rx = shell.restX;
  const ry = shell.restY;
  const rz = shell.restZ;
  const faces = shell.faces;
  const candFaces: number[] = [];

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length < 3) continue;
    const fz = (rz[fv[0]] + rz[fv[1]] + rz[fv[2]]) / 3;
    const fy = (ry[fv[0]] + ry[fv[1]] + ry[fv[2]]) / 3;
    const fx = (rx[fv[0]] + rx[fv[1]] + rx[fv[2]]) / 3;
    if (fz > 8 && fy > 128 && fy < 162 && fx * side > 1.5) {
      candFaces.push(fi);
    }
  }

  const evalPiecewise = (t: number): { x: number; y: number } => {
    const n = browPts2D.length - 1;
    const s = clamp(t, 0, 1) * n;
    const idx = Math.min(n - 1, Math.floor(s));
    const f = s - idx;
    const a = browPts2D[idx];
    const b = browPts2D[idx + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };

  const out: SurfaceAnchor[] = [];
  const SAMPLES = 9;
  for (let s = 0; s < SAMPLES; s++) {
    const p = evalPiecewise(s / (SAMPLES - 1));
    const tx = side * p.x;
    const ty = p.y;

    let bestHit: SurfaceAnchor | null = null;
    let bestZ = -1e9;
    let fallback: SurfaceAnchor | null = null;
    let fallbackD2 = 1e9;

    for (let c = 0; c < candFaces.length; c++) {
      const fi = candFaces[c];
      const fv = faces[fi].v;
      const i0 = fv[0];
      for (let k = 1; k < fv.length - 1; k++) {
        const i1 = fv[k];
        const i2 = fv[k + 1];
        const x0 = rx[i0];
        const y0 = ry[i0];
        const x1 = rx[i1];
        const y1 = ry[i1];
        const x2 = rx[i2];
        const y2 = ry[i2];

        const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(det) > 1e-6) {
          const w0 = ((y1 - y2) * (tx - x2) + (x2 - x1) * (ty - y2)) / det;
          const w1 = ((y2 - y0) * (tx - x2) + (x0 - x2) * (ty - y2)) / det;
          const w2 = 1 - w0 - w1;
          if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
            const cw0 = clamp(w0, 0, 1);
            const cw1 = clamp(w1, 0, 1);
            const cw2 = clamp(w2, 0, 1);
            const sSum = cw0 + cw1 + cw2 || 1;
            const nw0 = cw0 / sSum;
            const nw1 = cw1 / sSum;
            const nw2 = cw2 / sSum;
            const hz = rz[i0] * nw0 + rz[i1] * nw1 + rz[i2] * nw2;
            if (hz > bestZ) {
              bestZ = hz;
              bestHit = { fi, v0: i0, v1: i1, v2: i2, w0: nw0, w1: nw1, w2: nw2 };
            }
          }
        }
        const fcx = (x0 + x1 + x2) / 3;
        const fcy = (y0 + y1 + y2) / 3;
        const d2 = (fcx - tx) * (fcx - tx) + (fcy - ty) * (fcy - ty);
        if (d2 < fallbackD2) {
          fallbackD2 = d2;
          fallback = { fi, v0: i0, v1: i1, v2: i2, w0: 1 / 3, w1: 1 / 3, w2: 1 / 3 };
        }
      }
    }

    const chosen = bestHit ?? fallback;
    if (chosen) out.push(chosen);
  }
  return out;
}

/**
 * Remeshes the raw 1650 studio base mesh and fits it cleanly to all 68 symmetric landmarks.
 */
export function buildRemeshed1650HeadV2(
  raw1650: RawMesh | null,
  opts: Remesh1650OptionsV2 = DEFAULT_REMESH_1650_OPTIONS_V2
): ScratchFaceBuildResultV2 {
  if (!raw1650) {
    const emptyRig = bakeBodyAndHandRig(
      new Float32Array(0),
      new Float32Array(0),
      new Float32Array(0),
      [],
      true
    );
    const emptyShell: MeshShell = {
      verts: [],
      faces: [],
      restX: new Float32Array(0),
      restY: new Float32Array(0),
      restZ: new Float32Array(0),
      restNorms: new Float32Array(0),
      vNorms: new Float32Array(0),
      fNorms: new Float32Array(0),
      fSmoothNorm: new Float32Array(0),
      fCenters: new Float32Array(0),
      fCavity: new Float32Array(0),
      vRebuildHeat: new Float32Array(0),
      px: new Float32Array(0),
      py: new Float32Array(0),
      pz: new Float32Array(0),
      rig: emptyRig,
    };
    return {
      shell: emptyShell,
      warpMetrics: { worldScale: 100, worldCenterY: 129, controlPointsCount: 0 },
      stats: {
        totalVertices: 0,
        totalFaces: 0,
        headVertices: 0,
        quadCount: 0,
        triCount: 0,
        symmetryVertices: 0,
        nonManifoldEdges: 0,
        maxDisplacementMm: 0,
        avgFaceDisplacementMm: 0,
        controlPointsCount: 0,
      },
    };
  }

  // 1. Get cached neutral remeshed 1650 base shell
  const neutralShell = getNeutralRemeshed1650ShellV2(raw1650, opts.remeshDensity);
  const srcV = neutralShell.verts.length;
  const rawVerts: Vertex3D[] = new Array(srcV);
  for (let i = 0; i < srcV; i++) {
    rawVerts[i] = {
      x: neutralShell.restX[i],
      y: neutralShell.restY[i],
      z: neutralShell.restZ[i],
      sym: neutralShell.verts[i].sym,
    };
  }
  const rawFaces: FacePoly[] = neutralShell.faces.map((f) => ({
    v: [...f.v],
    block: f.block,
  }));
  const raw: RawMesh = { verts: rawVerts, faces: rawFaces };

  // 2. Measure all 39 symmetric landmarks directly on the neutral remeshed 1650 head
  const landmarks =
    opts.landmarks && opts.landmarks.length > 0 ? opts.landmarks : DEFAULT_HEAD_LANDMARKS_68_V2;
  const srcMap = extractNeutral1650Landmarks68(neutralShell);

  const srcCrown = srcMap.get('crown') ?? { x: 0, y: 177.5, z: -2 };
  const srcChin = srcMap.get('chinTip') ?? { x: 0, y: 102.5, z: 23.5 };
  const srcEyeIn = srcMap.get('eyeInner') ?? { x: 7.6, y: 132.7, z: 21.6 };
  const srcEyeOut = srcMap.get('eyeOuter') ?? { x: 20.5, y: 135.6, z: 18.3 };

  const lmChin = landmarks.find((l) => l.id === 'chinTip');
  const lmEyeIn = landmarks.find((l) => l.id === 'eyeInner');
  const lmEyeOut = landmarks.find((l) => l.id === 'eyeOuter');

  // Scale world coordinates from the facial lower-half height (eye line -> chin)
  // so the raw 1650's oversized 180mm dome lowers naturally to adult skull proportions
  // WITHOUT stretching the chin down into the neck!
  const srcEyeY = (srcEyeIn.y + srcEyeOut.y) * 0.5;
  const srcLowerFaceH = Math.max(26, srcEyeY - srcChin.y);
  const refEyeV = ((lmEyeIn?.v ?? 0.448) + (lmEyeOut?.v ?? 0.432)) * 0.5;
  const refLowerFaceV = Math.max(0.22, (lmChin?.v ?? 0.758) - refEyeV);
  const worldScale = (srcLowerFaceH * 1.04) / refLowerFaceV;

  const targetEyeWorldY = srcEyeY + 0.4;
  const worldCenterY = targetEyeWorldY + (refEyeV - 0.5) * worldScale;

  const master = clamp(opts.fitIntensity, 0, 1.25);
  const dispMm = new Float32Array(srcV);

  const getZoneWeight = (id: string, zone: LandmarkZone): number => {
    if (id === 'cheekbone' || id === 'cheekLower') return opts.cheekboneSculpt;
    switch (zone) {
      case 'jaw':
        return opts.jawVContour;
      case 'nose':
        return opts.noseProjection;
      case 'mouth':
        return opts.lipVolume;
      case 'ear':
        return opts.earSculpt;
      case 'cranium':
      case 'neck':
        return opts.craniumAndNeck;
      case 'eye':
      case 'brow':
      default:
        return 1.0;
    }
  };

  interface ControlPt {
    sx: number;
    sy: number;
    sz: number;
    dx: number;
    dy: number;
    dz: number;
  }

  let controlPointsCount = 0;

  if (master > 1e-4) {
    // 2A. Smooth cranial dome & occiput pre-rounding on neutral 1650 above `y > 132`
    //     Lowers the tall cartoon dome & pulls the protruding -42mm occiput forward slightly so the
    //     entire skull vault + back of head forms a smooth, continuous natural sphere in 0°, 3/4 & 90°!
    const lmCrown = landmarks.find((l) => l.id === 'crown');
    const targetCrownY = Math.min(
      worldCenterY - ((lmCrown?.v ?? 0.165) - 0.5) * worldScale,
      srcChin.y + 61.8
    );
    const crownDeltaY = clamp(targetCrownY - srcCrown.y, -16.5, 2) * master * opts.craniumAndNeck;
    const domeWidthScale = 1.0; // Preserves natural rounded skull sphere without egg-cone narrowing

    for (let vi = 0; vi < srcV; vi++) {
      const v = raw.verts[vi];
      if (v.y > 130) {
        const domeT = smoothstep(136, 176, v.y);
        v.y += crownDeltaY * Math.pow(domeT, 0.78);
        v.x *= 1.0 - (1.0 - domeWidthScale) * smoothstep(142, 174, v.y);

        // Smoothly pull the exaggerated back occiput (`z = -42mm`) inward so 90° profile has zero sharp corner
        if (v.z < -8) {
          const backT = smoothstep(-8, -40, v.z) * smoothstep(118, 162, v.y);
          v.z *= 1.0 - 0.12 * master * opts.craniumAndNeck * backT;
          v.y += crownDeltaY * 0.22 * backT * (1 - domeT);
        }
      }
    }

    // Recompute updated source landmarks on the pre-rounded dome for exact 1:1 RBF residuals
    const adjSrcCrownY = srcCrown.y + crownDeltaY;
    const controls: ControlPt[] = [];

    // Sculptural Z-offsets per landmark ID for natural 3D depth planes in 3/4 & 90° profile
    const Z_OFFSETS: Record<string, number> = {
      noseRadix: 0.75,
      noseBridge: 1.85,
      noseTip: -0.4,
      subnasale: 0.35,
      noseWing: 0.25,
      browInner: 0.75,
      browMid: 0.65,
      browPeak: 0.55,
      cheekbone: 0.7,
      lipCupidCenter: 0.45,
      lipBotMid: 0.5,
      chinTip: 0.9,
      jawAngle: 0.5,
    };

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const baseSrc = srcMap.get(lm.id);
      if (!baseSrc) continue;

      // Account for cranial dome pre-rounding on high vertices
      const domeT = baseSrc.y > 138 ? smoothstep(138, 178, baseSrc.y) : 0;
      const widthT = baseSrc.y > 142 ? smoothstep(142, 174, baseSrc.y) : 0;
      const backT =
        baseSrc.z < -8 ? smoothstep(-8, -40, baseSrc.z) * smoothstep(118, 162, baseSrc.y) : 0;
      const sx0 = baseSrc.x * (1.0 - (1.0 - domeWidthScale) * widthT);
      const sy0 =
        baseSrc.y +
        crownDeltaY * Math.pow(domeT, 0.78) +
        crownDeltaY * 0.22 * backT * (1 - domeT);
      const sz0 = baseSrc.z * (1.0 - 0.145 * master * opts.craniumAndNeck * backT);

      const zw = clamp(getZoneWeight(lm.id, lm.zone) * master, 0, 1.5);
      let tx = lm.sym ? 0 : (lm.u - 0.5) * worldScale;
      let ty = worldCenterY - (lm.v - 0.5) * worldScale;

      // Keep ear vertical scale organic (~88% of neutral auricle) & tuck earTop smoothly inward so upper helix never flares into a sharp point!
      if (lm.id === 'earTop' || lm.id === 'earLobe') {
        const lmEarMid = landmarks.find((p) => p.id === 'earMid');
        const srcEarMid = srcMap.get('earMid');
        if (lmEarMid && srcEarMid) {
          const targetMidX = (lmEarMid.u - 0.5) * worldScale;
          const targetMidY = worldCenterY - (lmEarMid.v - 0.5) * worldScale;
          ty = targetMidY + (sy0 - srcEarMid.y) * 0.86;
          if (lm.id === 'earTop') {
            tx = Math.min(tx - 1.35, targetMidX - 1.5);
          }
        }
      }

      // Gently lift mouth corners slightly for a relaxed neutral expression (no downward frown)
      if (lm.id === 'mouthCorner') {
        ty += 0.45;
      }

      // Skip driving crown/foreheadSide aggressively inward in Y since dome pre-rounding already matched crown!
      let dx = lm.sym ? 0 : clamp((tx - sx0) * zw, -11, 11);
      let dy =
        lm.id === 'crown'
          ? clamp((adjSrcCrownY - sy0) * 0.25, -3, 3)
          : clamp((ty - sy0) * zw, -11, 11);
      if (lm.id === 'foreheadSide' || lm.id === 'templeHigh') {
        dx *= 0.6;
        dy *= 0.5;
      }
      const dz = clamp((Z_OFFSETS[lm.id] ?? 0) * zw * opts.faceDepth3D, -5, 5);

      controls.push({ sx: lm.sym ? 0 : sx0, sy: sy0, sz: sz0, dx, dy, dz });
      if (!lm.sym && sx0 > 0.4) {
        controls.push({ sx: -sx0, sy: sy0, sz: sz0, dx: -dx, dy, dz });
      }
    }

    // Cohesive rounded skull shell anchors across upper cranium & occiput so top dome stays smooth & round
    controls.push(
      { sx: 0, sy: adjSrcCrownY, sz: -4, dx: 0, dy: 0, dz: 0 },
      { sx: 14, sy: adjSrcCrownY - 5, sz: 0, dx: 0, dy: 0, dz: 0 },
      { sx: -14, sy: adjSrcCrownY - 5, sz: 0, dx: 0, dy: 0, dz: 0 },
      { sx: 0, sy: 146, sz: -32, dx: 0, dy: 0, dz: 0 },
      { sx: 18, sy: 144, sz: -22, dx: -0.4 * master * opts.craniumAndNeck, dy: 0, dz: 0 },
      { sx: -18, sy: 144, sz: -22, dx: 0.4 * master * opts.craniumAndNeck, dy: 0, dz: 0 },
      { sx: 0, sy: 112, sz: -21, dx: 0, dy: 0, dz: (opts.craniumAndNeck - 1.0) * 1.4 }
    );

    // Torso/clavicle zero-displacement anchors at y <= 74
    const torsoAnchors: Array<[number, number, number]> = [
      [0, 74, 14],
      [0, 74, -14],
      [16, 74, 4],
      [-16, 74, 4],
      [28, 70, 0],
      [-28, 70, 0],
    ];
    for (let k = 0; k < torsoAnchors.length; k++) {
      controls.push({
        sx: torsoAnchors[k][0],
        sy: torsoAnchors[k][1],
        sz: torsoAnchors[k][2],
        dx: 0,
        dy: 0,
        dz: 0,
      });
    }

    const N = controls.length;
    controlPointsCount = N;

    // Strictly Positive Definite Gaussian RBF (σ = 14.2, λ = 0.065) — smooth C∞ deformation with zero dimples!
    const invTwoSigma2 = 1.0 / (2.0 * 14.2 * 14.2);
    const lambda = 0.065;
    const A = new Float64Array(N * N);
    const bx = new Float64Array(N);
    const by = new Float64Array(N);
    const bz = new Float64Array(N);

    for (let i = 0; i < N; i++) {
      const ci = controls[i];
      for (let j = i; j < N; j++) {
        const cj = controls[j];
        const ddx = ci.sx - cj.sx;
        const ddy = ci.sy - cj.sy;
        const ddz = ci.sz - cj.sz;
        const r2 = ddx * ddx + ddy * ddy + ddz * ddz;
        let val = Math.exp(-r2 * invTwoSigma2);
        if (i === j) val += lambda;
        A[i * N + j] = val;
        A[j * N + i] = val;
      }
      bx[i] = ci.dx;
      by[i] = ci.dy;
      bz[i] = ci.dz;
    }

    const wx = solveLinearSystem(A, bx, N);
    const wy = solveLinearSystem(A, by, N);
    const wz = solveLinearSystem(A, bz, N);

    const depthScale = opts.faceDepth3D * master;
    for (let vi = 0; vi < srcV; vi++) {
      const v = raw.verts[vi];
      const baseOx = neutralShell.restX[vi];
      const baseOy = neutralShell.restY[vi];
      const baseOz = neutralShell.restZ[vi];
      const ox = v.x;
      const oy = v.y;
      const oz = v.z;

      if (oy <= 70) continue;

      const headFade = smoothstep(72.0, 83.5, oy);
      let dx = 0;
      let dy = 0;
      let dz = 0;

      for (let j = 0; j < N; j++) {
        const cj = controls[j];
        const ddx = ox - cj.sx;
        const ddy = oy - cj.sy;
        const ddz = oz - cj.sz;
        const phi = Math.exp(-(ddx * ddx + ddy * ddy + ddz * ddz) * invTwoSigma2);
        dx += wx[j] * phi;
        dy += wy[j] * phi;
        dz += wz[j] * phi;
      }

      let nx = ox + dx * headFade;
      let ny = oy + dy * headFade;
      let nz = oz + dz * headFade;

      // Sculptural adult profile planes (straight nasal dorsum + crisp jawline without double-chin pouch!)
      if (ny >= 92 && nz >= 0) {
        const ax = Math.abs(nx);

        // Straighten the raw 1650 concave scoop smoothly across the mid-dorsum (no radix hump!)
        const bridgeFill =
          gauss(ny, 126.2, 4.4) * gauss(ax, 0, 3.8) * smoothstep(22, 28, nz);
        nz += bridgeFill * 2.15 * opts.noseProjection * depthScale;

        // Soften overly sharp upturned pug tip gently into a sleek straight tip
        const tipRefine = gauss(ny, 120.5, 2.8) * gauss(ax, 0, 3.8) * smoothstep(27, 32, nz);
        ny -= tipRefine * 0.65 * opts.noseProjection * depthScale;
        nz -= tipRefine * 0.55 * opts.noseProjection * depthScale;

        // Clean submental throat sweep beneath the chin (removes 1650 soft baby double-chin bulge!)
        const throatSweep =
          gauss(ny, 97.5, 4.2) * gauss(ax, 0, 15.5) * smoothstep(0, 14, nz) * smoothstep(23.5, 13.5, nz);
        ny += throatSweep * 2.1 * opts.jawVContour * depthScale;
        nz -= throatSweep * 1.45 * opts.jawVContour * depthScale;

        // Cheekbone malar fullness in 3/4 view
        const malar = gauss(ny, 127.0, 5.8) * gauss(ax, 17.5, 5.6) * smoothstep(6, 18, nz);
        nz += malar * 0.75 * opts.cheekboneSculpt * depthScale;
      }

      if (v.sym) {
        nx = 0;
      } else if (baseOx > 0.01 && nx < 0.08) {
        nx = 0.08;
      } else if (baseOx < -0.01 && nx > -0.08) {
        nx = -0.08;
      }

      v.x = nx;
      v.y = ny;
      v.z = nz;
      dispMm[vi] = Math.hypot(nx - baseOx, ny - baseOy, nz - baseOz);
    }

    // Gentle interior skin relaxation + 1 pass Taubin polish on neck/submental area for silky 90° profile
    relaxMeshTangential(raw, (v) => v.y >= 92 && v.z >= 4, 2, 0.16);
    for (let i = 0; i < srcV; i++) {
      if (raw.verts[i].sym) raw.verts[i].x = 0;
    }
  }

  // 3. Bake final remodeled 1650 Shell & close eye/mouth openings into smooth 3D eyeball domes + lip seam
  const shell = bakeShellFromRaw(raw);
  capEyeAndMouthCavitiesOnShell(shell);

  // 3B. Re-anchor 2D nose landmarks tightly around the actual sculpted 3D nose tip so nostrils & septum NEVER float below the 3D tip!
  {
    const f = shell.rig.face;
    let tipIdx = f.noseTipIdx;
    let maxTipZ = -1e9;
    for (let i = 0; i < shell.verts.length; i++) {
      if (Math.abs(shell.restX[i]) <= 1.2 && shell.restY[i] >= 116 && shell.restY[i] <= 126) {
        if (shell.restZ[i] > maxTipZ) {
          maxTipZ = shell.restZ[i];
          tipIdx = i;
        }
      }
    }
    if (tipIdx >= 0) {
      const tipY = shell.restY[tipIdx];
      const tipZ = shell.restZ[tipIdx];
      const pickFaceNear = (tx: number, ty: number, tz: number) => {
        let best = tipIdx;
        let bestD = 1e9;
        for (let i = 0; i < shell.verts.length; i++) {
          if (shell.restY[i] < 108 || shell.restY[i] > 138 || shell.restZ[i] < 18) continue;
          const dx = shell.restX[i] - tx;
          const dy = shell.restY[i] - ty;
          const dz = shell.restZ[i] - tz;
          const d = dx * dx + dy * dy * 1.45 + dz * dz;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        return best;
      };
      f.noseTipIdx = tipIdx;
      f.subnasaleIdx = pickFaceNear(0, tipY - 1.85, tipZ - 3.9);
      f.nostrilLIdx = pickFaceNear(2.35, tipY - 1.45, tipZ - 3.3);
      f.nostrilRIdx = pickFaceNear(-2.35, tipY - 1.45, tipZ - 3.3);
    }
  }

  // 4. Project exact 4-landmark brow curves (`browInner`, `browMid`, `browPeak`, `browTail`) onto remeshed forehead
  if (master > 0.05 && shell.rig.face.eyeL && shell.rig.face.eyeR) {
    const lmB0 = landmarks.find((l) => l.id === 'browInner');
    const lmB1 = landmarks.find((l) => l.id === 'browMid');
    const lmB2 = landmarks.find((l) => l.id === 'browPeak');
    const lmB3 = landmarks.find((l) => l.id === 'browTail');
    if (lmB0 && lmB1 && lmB2 && lmB3) {
      const srcB0 = srcMap.get('browInner');
      const srcB1 = srcMap.get('browMid');
      const srcB2 = srcMap.get('browPeak');
      const srcB3 = srcMap.get('browTail');
      const blendPt = (lm: FaceLandmark2D, src: Vec3 | undefined) => {
        const tx = (lm.u - 0.5) * worldScale;
        const ty = worldCenterY - (lm.v - 0.5) * worldScale;
        if (!src) return { x: tx, y: ty };
        const w = clamp(master, 0, 1);
        return { x: src.x + (tx - src.x) * w, y: src.y + (ty - src.y) * w };
      };
      const browPts = [
        blendPt(lmB0, srcB0),
        blendPt(lmB1, srcB1),
        blendPt(lmB2, srcB2),
        blendPt(lmB3, srcB3),
      ];
      const curveL = projectExactBrowAnchorsOnShell(shell, 1, browPts);
      const curveR = projectExactBrowAnchorsOnShell(shell, -1, browPts);
      if (curveL.length >= 5) shell.rig.face.eyeL.browSurfaceCurve = curveL;
      if (curveR.length >= 5) shell.rig.face.eyeR.browSurfaceCurve = curveR;
    }
  }

  // 5. Topology audit & displacement heatmap
  let maxDisp = 0;
  let sumFaceDisp = 0;
  let headVertices = 0;
  const totalV = shell.verts.length;
  for (let i = 0; i < totalV; i++) {
    const d = i < dispMm.length ? dispMm[i] : 0;
    if (shell.restY[i] >= 82) {
      headVertices++;
      sumFaceDisp += d;
      if (d > maxDisp) maxDisp = d;
    }
    shell.vRebuildHeat[i] = clamp(d / 6.5, 0, 1);
  }

  let quadCount = 0;
  let triCount = 0;
  const edgeCounts = new Map<string, number>();
  for (let fi = 0; fi < shell.faces.length; fi++) {
    const fv = shell.faces[fi].v;
    if (fv.length === 4) quadCount++;
    else triCount++;
    for (let k = 0; k < fv.length; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % fv.length];
      const eKey = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCounts.set(eKey, (edgeCounts.get(eKey) ?? 0) + 1);
    }
  }

  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count > 2) nonManifoldEdges++;
  }

  let symmetryVertices = 0;
  for (let i = 0; i < shell.verts.length; i++) {
    if (shell.verts[i].sym) symmetryVertices++;
  }

  const warpMetrics: LandmarkWarpMetrics = {
    worldScale,
    worldCenterY,
    controlPointsCount,
  };

  return {
    shell,
    warpMetrics,
    stats: {
      totalVertices: shell.verts.length,
      totalFaces: shell.faces.length,
      headVertices,
      quadCount,
      triCount,
      symmetryVertices,
      nonManifoldEdges,
      maxDisplacementMm: Number(maxDisp.toFixed(2)),
      avgFaceDisplacementMm: Number((headVertices > 0 ? sumFaceDisp / headVertices : 0).toFixed(2)),
      controlPointsCount,
    },
  };
}
