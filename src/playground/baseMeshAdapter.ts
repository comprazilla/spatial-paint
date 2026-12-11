import * as THREE from 'three';
import {
  FEMALE_BASE_1650_URL,
  buildMeshFromPackedJSON,
  catmullClarkGeneric,
} from '../engine/meshEngine';
import { applyReferenceFaceSculpt, bakeBodyAndHandRig } from '../engine/handRig';
import type { BodyAndHandRig, FacePoly, PackedMeshJSON, RawMesh, Vec3 } from '../engine/types';
import { createSkinPBRTextures } from './imageCapture';
import type { CharacterDNA, MeasuredCharacterLandmarks, ReferenceCaptureResult } from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / sigma;
  return Math.exp(-0.5 * d * d);
}

export interface CachedAnatomicalBase {
  raw: RawMesh;
  restX: Float32Array;
  restY: Float32Array;
  restZ: Float32Array;
  faces: FacePoly[];
  rig: BodyAndHandRig;
}

let cachedBasePromise: Promise<CachedAnatomicalBase> | null = null;

/**
 * Loads, sculpts, Catmull-Clark subdivides (1 pass -> ~12.8k smooth manifold verts),
 * and bakes exact topological limb/finger/face rig on the real FEMALE_BASE_1650_URL anatomical mesh.
 */
export function loadAnatomicalBase(): Promise<CachedAnatomicalBase> {
  if (!cachedBasePromise) {
    cachedBasePromise = (async () => {
      const resp = await fetch(FEMALE_BASE_1650_URL);
      if (!resp.ok) throw new Error(`Falha ao carregar malha anatômica (${resp.status})`);
      const packed = (await resp.json()) as PackedMeshJSON;
      const baseRaw = buildMeshFromPackedJSON(packed);
      applyReferenceFaceSculpt(baseRaw);
      const smoothRaw = catmullClarkGeneric(baseRaw);

      const V = smoothRaw.verts.length;
      const restX = new Float32Array(V);
      const restY = new Float32Array(V);
      const restZ = new Float32Array(V);
      for (let i = 0; i < V; i++) {
        restX[i] = smoothRaw.verts[i].x;
        restY[i] = smoothRaw.verts[i].y;
        restZ[i] = smoothRaw.verts[i].z;
      }
      const rig = bakeBodyAndHandRig(restX, restY, restZ, smoothRaw.faces, false);
      return { raw: smoothRaw, restX, restY, restZ, faces: smoothRaw.faces, rig };
    })();
  }
  return cachedBasePromise;
}

export interface AdaptedBodyMeshData {
  base: CachedAnatomicalBase;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshPhysicalMaterial;
  bodyMesh: THREE.SkinnedMesh;
  outlineMesh?: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: Map<string, THREE.Bone>;
  boneIndexByName: Map<string, number>;
  restBoneQuats: Map<string, THREE.Quaternion>;
  restBonePos: Map<string, THREE.Vector3>;
  skeletonHelper: THREE.SkeletonHelper;
  morphedPos: Float32Array;
  morphedNormals: Float32Array;
  landmarks: MeasuredCharacterLandmarks;
  textures: THREE.Texture[];
  extraDisposables: Array<{ dispose: () => void }>;
}

const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

/**
 * Smoothly adapts the real anatomical sculpted mesh to ANY CharacterDNA (Anime 3-View Ref, Pixar, Male, Female)
 * with ZERO neck seam, ZERO tube primitives, and binds it to an 80-bone THREE.Skeleton.
 */
export function buildAdaptedBodyAndSkeleton(
  base: CachedAnatomicalBase,
  dna: CharacterDNA,
  capture?: ReferenceCaptureResult | null
): AdaptedBodyMeshData {
  const { restX, restY, restZ, faces, rig } = base;
  const V = restX.length;
  const isMale = dna.gender === 'male';
  const isPixar = dna.style === 'pixar';
  const isAnime = dna.style === 'anime';

  // Step 1: Smooth Anatomical DNA Morph in millimeter space (preserves 100% manifold topology!)
  const mx = new Float32Array(V);
  const my = new Float32Array(V);
  const mz = new Float32Array(V);

  const eyeLCenter = rig.face.eyeL?.centerRest ?? [12.5, 134, 24];
  const eyeRCenter = rig.face.eyeR?.centerRest ?? [-12.5, 134, 24];
  const mouthCenter = rig.face.mouthCenterRest ?? [0, 111, 25];

  const neckPivotY = 92;
  const neckPivotZ = -3;

  for (let i = 0; i < V; i++) {
    let x = restX[i];
    let y = restY[i];
    let z = restZ[i];
    const ax = Math.abs(x);
    const sx = x >= 0 ? 1 : -1;
    const isArm = rig.armSide[i] !== 0;
    const isLeg = rig.legSide[i] !== 0;

    // 1A. Leg length adjustment (graceful scaling below crotch y < -98)
    if (y < -98 && (isLeg || ax < 78)) {
      const legFactor = dna.legLength;
      y = -98 + (y + 98) * legFactor;
    }

    // 1B. Torso / Waist / Hips / Shoulders / Bust Morphs
    if (!isArm && y > -155 && y < 98) {
      // Shoulder breadth
      const shMask = gauss(y, 58, 28) * smoothstep(2, 18, ax);
      x *= 1 + (dna.shoulderWidth - 1) * shMask * 0.72;

      // Waist width
      const waistMask = gauss(y, -30, 34);
      x *= 1 + (dna.waistWidth - 1) * waistMask * 0.85;
      z *= 1 + (dna.waistWidth - 1) * waistMask * 0.45;

      // Hip curvature
      const hipMask = gauss(y, -95, 36);
      x *= 1 + (dna.hipWidth - 1) * hipMask * 0.82;
      z *= 1 + (dna.hipWidth - 1) * hipMask * 0.45;

      // Bust volume (female fullness vs smooth flat athletic male pectorals with zero under-bust crease!)
      const bustMask = gauss(y, 12, 22) * gauss(ax, 23, 18) * smoothstep(4, 22, z);
      if (isMale) {
        const chestZone = smoothstep(-34, -10, y) * (1 - smoothstep(42, 62, y)) * smoothstep(2, 16, z);
        if (chestZone > 0.01) {
          // Smooth flat-athletic male chest target Z (continuous from ribs to upper pecs — zero fold!)
          const yNorm = clamp((y + 34) / 86, 0, 1);
          const ribCurve = 18.0 + Math.sin(yNorm * Math.PI * 0.88) * 6.5;
          const sideTaper = Math.cos(clamp(ax / 46, 0, 1) * Math.PI * 0.5);
          const flatZ = ribCurve * (0.68 + 0.32 * sideTaper);
          z = z + (flatZ - z) * chestZone * 0.92;
        }
        const ribMask = gauss(y, 18, 42);
        x *= 1 + ribMask * 0.18;
      } else {
        z += bustMask * (dna.bustVolume - 0.85) * 14.0;
      }
    }

    // 1C. Arm offset matching shoulder breadth + athletic male arm fullness
    if (isArm) {
      const shShift = (dna.shoulderWidth - 1) * 42.0 * rig.armWeight[i];
      x += rig.armSide[i] * shShift;
      if (isMale) {
        // Thicker athletic upper arm & forearm
        const armLocalY = y - 48;
        y += armLocalY * 0.08 * rig.armWeight[i];
        z *= 1 + 0.15 * rig.armWeight[i];
      }
    }

    // 1D. Male stronger legs & calves, Female slender graceful thighs/knees
    if (isLeg && y < -105) {
      if (isMale) {
        const legCx = rig.legSide[i] * 29;
        x = legCx + (x - legCx) * 1.07;
        z *= 1.07;
      } else if (isPixar) {
        // Slightly sleeker knees/ankles matching Eliana's graceful Pixar legs
        const ankleSlim = gauss(y, -355, 65) * 0.08;
        const legCx = rig.legSide[i] * 29;
        x = legCx + (x - legCx) * (1 - ankleSlim);
        z *= 1 - ankleSlim * 0.8;
      }
    }

    // 1E. Smooth Head & Face Sculpting (blended smoothly from lower neck -> ZERO seam!)
    if (y > 68) {
      const neckBlend = smoothstep(70, 108, y);
      const hScale = 1 + (dna.headScale - 1) * neckBlend;

      // 1E-0. TRUE ANIME CRANIUM & FACIAL SCULPT (Genshin/Honkai proportions matching 3-view Bald + Hair Datasheet!)
      // Wide rounded anime cranium, compact chin, lower wide-open anime eye sockets, flat smooth cheeks, petite anime profile nose, clean closed smile!
      if (isAnime && !isMale && y > 92) {
        const headFullMask = smoothstep(94, 108, y);
        const faceFront = smoothstep(2, 16, z);

        // 1) Anime Cranium Proportions: wider rounded upper skull & shorter front-to-back depth (eliminates narrow elongated realistic adult skull!)
        const upperSkullMask = smoothstep(126, 152, y);
        x *= 1 + upperSkullMask * 0.115;
        // Pull protruding back-of-skull forward & round forehead slightly for clean anime Side 90° profile
        if (z < -6) {
          const backSkullMask = smoothstep(-6, -24, z) * smoothstep(104, 134, y);
          z += backSkullMask * 4.4;
        }
        const foreheadRound = gauss(y, 154, 12.5) * gauss(ax, 0, 22.0) * smoothstep(10, 24, z);
        z += foreheadRound * 1.4;
        // Soften adult supraorbital brow ridge overhang so forehead flows cleanly into anime eyes
        const browFlat = gauss(y, 141.5, 4.2) * gauss(ax, 0, 22.0) * smoothstep(18, 28, z);
        z -= browFlat * 1.9;

        // 2) Cute Compact Anime Cheeks & Soft Heart-Oval V-Chin (matches Bald Front & Side 90° profile!)
        // Lift lower jaw & chin upward slightly to shorten realistic adult lower face into youthful anime ratio
        const lowerFaceLift = smoothstep(128, 102, y) * headFullMask;
        y += lowerFaceLift * 3.4;

        // Smooth youthful rounded cheek contour (fills hollow realistic sub-malar dip, tapers smoothly into soft V-jaw)
        const cheekSoft = gauss(y, 121.5, 8.5) * gauss(ax, 17.5, 8.0) * faceFront;
        x += sx * cheekSoft * 1.8;
        z += cheekSoft * 1.3;

        // Taper realistic square adult jaw angle inward toward delicate anime V-chin
        const jawTaper = gauss(y, 111.5, 7.5) * smoothstep(11, 24, ax) * smoothstep(-8, 16, z) * headFullMask;
        x -= sx * jawTaper * 2.8;
        z -= jawTaper * 0.6;

        const chinRefine = gauss(y, 104.5, 5.2) * gauss(ax, 0, 12.0) * faceFront;
        x *= 1 - chinRefine * 0.16;
        z -= chinRefine * 1.1;

        // 3) LARGE OPEN EXPRESSIVE ANIME EYE SOCKETS (brings deep realistic eye plane slightly forward & widens opening vertically + horizontally!)
        const eyeC = x >= 0 ? eyeLCenter : eyeRCenter;
        const dEyeX = x - eyeC[0];
        const dEyeY = y - eyeC[1];
        const dEye = Math.hypot(dEyeX * 0.72, dEyeY * 1.05);
        if (dEye < 16.5 && z > 10) {
          // Bring sunken realistic orbital floor gently forward so big anime eyes sit bright & flush (zero hollow eye-bag shadows!)
          const orbitLift = gauss(dEye, 0, 9.5) * smoothstep(10, 20, z);
          z += orbitLift * 2.2;
          // Shift eyes slightly lower (-1.4mm) into classic anime vertical center of head
          y -= orbitLift * 1.35;

          // Open upper & lower eyelids smoothly for tall expressive anime irises (keeps 100% blink rig intact!)
          const lidRing = gauss(dEye, 5.4, 4.4);
          if (dEyeY >= -0.3) {
            y += lidRing * 2.65 * smoothstep(-0.2, 2.2, dEyeY + 0.3);
          } else {
            y -= lidRing * 1.85 * smoothstep(0.0, 2.4, -dEyeY + 0.2);
          }
          x += Math.sign(dEyeX) * lidRing * 1.85;
        }

        // 4) Petite Delicate Anime Nose (virtually smooth in Front view, crisp tiny upturned anime peak in Side 90°!)
        if (ax < 10.5 && y > 115 && y < 137 && z > 18) {
          // Flatten realistic upper nose bridge cleanly
          const bridgeSmooth = gauss(y, 128.5, 4.8) * gauss(ax, 0, 4.8);
          z -= bridgeSmooth * 2.6;
          // Narrow & soften realistic nostrils / nasal wings completely
          const wingSoft = gauss(y, 121.0, 3.6) * gauss(ax, 4.6, 3.4);
          x -= sx * wingSoft * 1.8;
          z -= wingSoft * 2.1;
          // Delicate crisp petite anime nose tip (matches Side 90° profile!)
          const tipPeak = gauss(y, 123.2, 1.9) * gauss(ax, 0, 2.0);
          z -= gauss(y, 121.8, 3.2) * gauss(ax, 0, 3.5) * 1.2;
          z += tipPeak * 1.45;
          y += tipPeak * 0.85;
        }

        // 5) Smooth Flat-Curved Closed Anime Smile (ZERO pinched scar crease, ZERO protruding adult lips; jaw still opens cleanly when talking!)
        const dMouthX = Math.abs(x - mouthCenter[0]);
        const dMouthY = y - (mouthCenter[1] + 2.2);
        if (dMouthX < 15.0 && Math.abs(dMouthY) < 7.8 && z > 14) {
          const lipEnv = smoothstep(15.0, 3.0, dMouthX) * gauss(dMouthY, 0, 4.0);
          // Flatten protruding realistic Cupid's-bow lips cleanly onto the smooth anime lower-face contour
          z -= lipEnv * 2.2;
          // Gently close resting lip separation while preserving clean non-degenerate triangle spacing (NO 94% pinch!)
          const restCenterY = mouthCenter[1] + 2.6 + Math.min(1.6, dMouthX * dMouthX * 0.012);
          const closeWeight = smoothstep(12.5, 2.0, dMouthX) * gauss(dMouthY, 0, 2.6) * 0.52;
          y = y + (restCenterY - y) * closeWeight;
          // Delicate compact anime mouth width with warm subtle smile-corner lift
          x -= sx * smoothstep(3.5, 11.5, dMouthX) * lipEnv * 1.3;
          y += smoothstep(4.0, 9.5, dMouthX) * gauss(dMouthY, 0, 2.8) * 0.85;
        }
      } else if (isPixar && !isMale && y > 96) {
        const faceFront = smoothstep(2, 16, z);

        // Soft youthful rounded Pixar cheeks & smooth lower cheek fullness (zero buccal crease!)
        const cheekFull = gauss(y, 120, 12.5) * gauss(ax, 18.5, 9.5) * faceFront;
        x += sx * cheekFull * 2.4;
        z += cheekFull * 2.0;

        const lowerCheekFill = gauss(y, 110, 7.5) * gauss(ax, 15.0, 7.5) * smoothstep(0, 14, z);
        x += sx * lowerCheekFill * 1.6;
        z += lowerCheekFill * 1.2;

        // Soft gentle Pixar chin (rounded heart-shape, no pointy pinch)
        const chinLift = gauss(y, 102, 5.5) * gauss(ax, 0, 9.5) * faceFront;
        y += chinLift * 1.2;
        z += chinLift * 0.8;

        // Gently refine real sculpted eye openings for expressive Pixar eyes
        const eyeC = x >= 0 ? eyeLCenter : eyeRCenter;
        const dEyeX = x - eyeC[0];
        const dEyeY = y - eyeC[1];
        const dEye = Math.hypot(dEyeX * 0.85, dEyeY * 1.15);
        if (dEye < 13 && z > 10) {
          const ringInfluence = gauss(dEye, 5.0, 3.8);
          if (dEyeY >= 0) {
            y += ringInfluence * 1.05 * smoothstep(0.0, 2.5, dEyeY + 0.4);
          } else {
            y -= ringInfluence * 0.80 * smoothstep(0.0, 2.5, -dEyeY + 0.4);
          }
          x += Math.sign(dEyeX) * ringInfluence * 0.60;
        }

        // Cute delicate upturned Pixar button nose
        if (ax < 7.5 && y > 116 && y < 134 && z > 20) {
          const bridgeSoft = gauss(y, 127, 3.8) * gauss(ax, 0, 3.0);
          z -= bridgeSoft * 1.15;
          const tipCute = gauss(y, 121.5, 2.4) * gauss(ax, 0, 3.5);
          y += tipCute * 0.85;
          z -= tipCute * 0.35;
        }

        // Warm Pixar smile contour (gentle wider smile without sharp corner pinch)
        const dMouthX = Math.abs(x - mouthCenter[0]);
        const dMouthY = y - mouthCenter[1];
        if (dMouthX < 15 && Math.abs(dMouthY) < 8 && z > 14) {
          const smileEnv = gauss(dMouthY, 0, 4.4) * smoothstep(15, 4, dMouthX);
          x += sx * smoothstep(2.5, 10.5, dMouthX) * smileEnv * 1.6;
          const cornerLift = smoothstep(3.5, 10.0, dMouthX) * gauss(dMouthY, 0, 4.0);
          y += cornerLift * 1.5;
        }
      } else if (isMale && y > 96) {
        // Stronger masculine jaw & supraorbital brow ridge
        const jawBroad = gauss(y, 108, 7.5) * smoothstep(8, 22, ax) * smoothstep(-10, 14, z);
        x += sx * jawBroad * 2.6;
        const browStrong = gauss(y, 141, 4.2) * smoothstep(14, 24, z);
        z += browStrong * 1.7;
        const chinSq = gauss(y, 101, 5.0) * gauss(ax, 0, 10) * smoothstep(10, 24, z);
        z += chinSq * 1.4;
        y -= chinSq * 0.8;
      }

      // Apply smooth head scale around neckPivotY (ZERO neck step!)
      x *= hScale;
      y = neckPivotY + (y - neckPivotY) * hScale;
      z = neckPivotZ + (z - neckPivotZ) * hScale;

      // Neck thickness balance (slender anime/feminine neck vs sturdy masculine neck)
      const neckMask = gauss(y, 88, 12) * (1 - smoothstep(104, 118, y));
      if (isMale) {
        x *= 1 + neckMask * 0.16;
        z *= 1 + neckMask * 0.14;
      } else if (isAnime) {
        x *= 1 - neckMask * 0.12;
        z *= 1 - neckMask * 0.10;
      } else if (isPixar) {
        x *= 1 - neckMask * 0.08;
        z *= 1 - neckMask * 0.06;
      }
    }

    mx[i] = x;
    my[i] = y;
    mz[i] = z;
  }

  // Step 2: Normalize cleanly to meters with feet flush on Y = 0.0
  let minYRaw = Infinity;
  let maxYRaw = -Infinity;
  for (let i = 0; i < V; i++) {
    if (my[i] < minYRaw) minYRaw = my[i];
    if (my[i] > maxYRaw) maxYRaw = my[i];
  }
  const scale = dna.height / Math.max(100, maxYRaw - minYRaw);

  const posM = new Float32Array(V * 3);
  const toM = (x: number, y: number, z: number): [number, number, number] => [
    x * scale,
    (y - minYRaw) * scale,
    z * scale,
  ];
  for (let i = 0; i < V; i++) {
    posM[i * 3] = mx[i] * scale;
    posM[i * 3 + 1] = (my[i] - minYRaw) * scale;
    posM[i * 3 + 2] = mz[i] * scale;
  }

  // Step 2B: TRUE CAMINHO A (WRAP3D) SILHOUETTE FITTING FROM BALD FRONT X + BALD SIDE 90° Z PROFILES!
  if (capture?.profiles?.frontHalfWidth48 && capture.profiles.frontHalfWidth48.length === 48) {
    const fProf = capture.profiles.frontHalfWidth48;
    const sProf = capture.profiles.sideDepthSpan48;
    const sFrontOff = capture.profiles.sideFrontOffset48;

    // Measure current mesh torso/head/leg half-width & Z span per vertical band
    const curHalfW = new Float32Array(48);
    const curDepth = new Float32Array(48);
    const curMidZ = new Float32Array(48);
    const minZBand = new Float32Array(48).fill(1e6);
    const maxZBand = new Float32Array(48).fill(-1e6);
    for (let i = 0; i < V; i++) {
      if (rig.armSide[i] !== 0) continue;
      const py = posM[i * 3 + 1];
      const b = clamp(Math.floor((py / dna.height) * 47), 0, 47);
      const axM = Math.abs(posM[i * 3]);
      if (axM > curHalfW[b]) curHalfW[b] = axM;
      const pz = posM[i * 3 + 2];
      if (pz < minZBand[b]) minZBand[b] = pz;
      if (pz > maxZBand[b]) maxZBand[b] = pz;
    }
    for (let b = 0; b < 48; b++) {
      if (maxZBand[b] > minZBand[b]) {
        curDepth[b] = maxZBand[b] - minZBand[b];
        curMidZ[b] = (maxZBand[b] + minZBand[b]) * 0.5;
      }
    }

    const wrapStrength = dna.useWrap3DArticulated ? 0.78 : 0.60;
    const wrapRange = dna.useWrap3DArticulated ? 0.16 : 0.12;

    // Smooth clamped Wrap3D contour fitting across Torso (0.44..0.80), Legs (0.10..0.44), and Neck/Skull (0.80..0.96)
    for (let i = 0; i < V; i++) {
      if (rig.armSide[i] !== 0) continue;
      const py = posM[i * 3 + 1];
      const vNorm = py / dna.height;
      const b = clamp(Math.floor(vNorm * 47), 0, 47);

      // 1. Torso, Bust, Waist & Hips (Front X + Side Z depth + subtle S-curve offset)
      if (vNorm >= 0.44 && vNorm <= 0.80) {
        const env = smoothstep(0.44, 0.49, vNorm) * smoothstep(0.80, 0.74, vNorm);
        if (curHalfW[b] > 0.04 && fProf[b] > 0.04) {
          const targetHalfW = fProf[b] * dna.height;
          const ratioX = clamp(targetHalfW / curHalfW[b], 1 - wrapRange, 1 + wrapRange);
          posM[i * 3] *= 1 + (ratioX - 1) * env * wrapStrength;
        }
        if (sProf && curDepth[b] > 0.05 && sProf[b] > 0.05) {
          const targetDepth = sProf[b] * dna.height;
          const ratioZ = clamp(targetDepth / curDepth[b], 1 - wrapRange, 1 + wrapRange);
          posM[i * 3 + 2] = curMidZ[b] + (posM[i * 3 + 2] - curMidZ[b]) * (1 + (ratioZ - 1) * env * (wrapStrength * 0.85));
        }
        if (dna.useWrap3DArticulated && sFrontOff && Number.isFinite(sFrontOff[b])) {
          const shiftZ = clamp(sFrontOff[b] * dna.height * 0.18, -0.012, 0.012);
          posM[i * 3 + 2] += shiftZ * env;
        }
      } else if (dna.useWrap3DArticulated && vNorm >= 0.08 && vNorm < 0.44 && rig.legSide[i] !== 0) {
        // 2. Legs (Thighs & Calves) sleekness matching Bald Front & Side profile
        const legEnv = smoothstep(0.08, 0.14, vNorm) * smoothstep(0.44, 0.39, vNorm);
        if (sProf && curDepth[b] > 0.04 && sProf[b] > 0.03) {
          const targetLegZ = sProf[b] * dna.height;
          const ratioZ = clamp(targetLegZ / curDepth[b], 0.88, 1.12);
          posM[i * 3 + 2] = curMidZ[b] + (posM[i * 3 + 2] - curMidZ[b]) * (1 + (ratioZ - 1) * legEnv * 0.55);
        }
      }
      // Note: Head (vNorm > 0.80) is intentionally owned by the continuous analytical Anime/Pixar sculpt (Step 1E)
      // so per-band 48-slice silhouette scaling never creates lumpy cheeks or distorts eye sockets!
    }
  }

  // Helper to read transformed vertex position in meters
  const vPos = (idx: number): [number, number, number] => [
    posM[idx * 3],
    posM[idx * 3 + 1],
    posM[idx * 3 + 2],
  ];

  // Helper to average a vertex index list in meters
  const avgVerts = (idxs: number[], fallback: [number, number, number]): [number, number, number] => {
    if (!idxs.length) return fallback;
    let ax = 0;
    let ay = 0;
    let az = 0;
    for (let k = 0; k < idxs.length; k++) {
      const vi = idxs[k];
      ax += posM[vi * 3];
      ay += posM[vi * 3 + 1];
      az += posM[vi * 3 + 2];
    }
    const inv = 1 / idxs.length;
    return [ax * inv, ay * inv, az * inv];
  };

  // Transform any base-mm point through the approximate regional scaling
  const approxPointM = (pt: Vec3): [number, number, number] => {
    let [x, y, z] = pt;
    if (y < -98) y = -98 + (y + 98) * dna.legLength;
    if (y > 70) {
      const nb = smoothstep(70, 108, y);
      const hs = 1 + (dna.headScale - 1) * nb;
      x *= hs;
      y = neckPivotY + (y - neckPivotY) * hs;
      z = neckPivotZ + (z - neckPivotZ) * hs;
    }
    return toM(x, y, z);
  };

  // Measure real morphed facial landmarks directly from the morphed head vertices!
  const eyeLRing = rig.face.eyeL?.ring ?? [];
  const eyeRRing = rig.face.eyeR?.ring ?? [];
  const eyeLPos = avgVerts(eyeLRing, approxPointM(eyeLCenter));
  const eyeRPos = avgVerts(eyeRRing, approxPointM(eyeRCenter));
  // Compute real horizontal eye aperture span to size eyeballs accurately!
  let eyeSpan = 0.036;
  if (rig.face.eyeL && rig.face.eyeL.innerIdx >= 0 && rig.face.eyeL.outerIdx >= 0) {
    const pIn = vPos(rig.face.eyeL.innerIdx);
    const pOut = vPos(rig.face.eyeL.outerIdx);
    eyeSpan = Math.max(0.024, Math.hypot(pOut[0] - pIn[0], pOut[1] - pIn[1], pOut[2] - pIn[2]));
  }
  const eyeRadius = eyeSpan * 0.50;

  const mouthPos = avgVerts(rig.face.mouthRing, approxPointM(mouthCenter));
  let mouthWidth = 0.048;
  if (rig.face.mouthUpperArc.length >= 2) {
    const cA = vPos(rig.face.mouthUpperArc[0]);
    const cB = vPos(rig.face.mouthUpperArc[rig.face.mouthUpperArc.length - 1]);
    mouthWidth = Math.max(0.032, Math.hypot(cB[0] - cA[0], cB[1] - cA[1], cB[2] - cA[2]));
  }
  const noseTipPos: [number, number, number] =
    rig.face.noseTipIdx >= 0 ? vPos(rig.face.noseTipIdx) : [0, eyeLPos[1] - 0.03, eyeLPos[2] + 0.02];
  const chinPos: [number, number, number] =
    rig.face.chinCleftIdx >= 0 ? vPos(rig.face.chinCleftIdx) : [0, mouthPos[1] - 0.036, mouthPos[2] - 0.005];

  const evalAnchor = (a: { v0?: number; v1?: number; v2?: number; fi: number; w0: number; w1: number; w2: number }): [number, number, number] => {
    const fv = faces[a.fi]?.v;
    const i0 = a.v0 ?? fv?.[0] ?? 0;
    const i1 = a.v1 ?? fv?.[1] ?? 0;
    const i2 = a.v2 ?? fv?.[2] ?? 0;
    return [
      posM[i0 * 3] * a.w0 + posM[i1 * 3] * a.w1 + posM[i2 * 3] * a.w2,
      posM[i0 * 3 + 1] * a.w0 + posM[i1 * 3 + 1] * a.w1 + posM[i2 * 3 + 1] * a.w2,
      posM[i0 * 3 + 2] * a.w0 + posM[i1 * 3 + 2] * a.w1 + posM[i2 * 3 + 2] * a.w2,
    ];
  };

  const browL = (rig.face.eyeL?.browSurfaceCurve ?? []).map(evalAnchor);
  const browR = (rig.face.eyeR?.browSurfaceCurve ?? []).map(evalAnchor);
  const upperEyeArcL = (rig.face.eyeL?.upperArc ?? []).map(vPos);
  const upperEyeArcR = (rig.face.eyeR?.upperArc ?? []).map(vPos);
  const lowerEyeArcL = (rig.face.eyeL?.lowerArc ?? []).map(vPos);
  const lowerEyeArcR = (rig.face.eyeR?.lowerArc ?? []).map(vPos);

  // Measure head & foot bounding boxes directly from morphed geometry
  const headBounds = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
  const footBoundsL = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
  const footBoundsR = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
  const neckBaseY = approxPointM([0, 92, 0])[1];
  const ankleCutY = approxPointM([0, -372, 0])[1];

  for (let i = 0; i < V; i++) {
    const px = posM[i * 3];
    const py = posM[i * 3 + 1];
    const pz = posM[i * 3 + 2];
    if (py >= neckBaseY + 0.01) {
      if (px < headBounds.minX) headBounds.minX = px;
      if (px > headBounds.maxX) headBounds.maxX = px;
      if (py < headBounds.minY) headBounds.minY = py;
      if (py > headBounds.maxY) headBounds.maxY = py;
      if (pz < headBounds.minZ) headBounds.minZ = pz;
      if (pz > headBounds.maxZ) headBounds.maxZ = pz;
    }
    if (py <= ankleCutY && rig.legSide[i] !== 0) {
      const fb = px >= 0 ? footBoundsL : footBoundsR;
      if (px < fb.minX) fb.minX = px;
      if (px > fb.maxX) fb.maxX = px;
      if (py < fb.minY) fb.minY = py;
      if (py > fb.maxY) fb.maxY = py;
      if (pz < fb.minZ) fb.minZ = pz;
      if (pz > fb.maxZ) fb.maxZ = pz;
    }
  }

  // Transform arm & leg rig pivots accurately
  const shiftArmM = (pt: Vec3, side: 1 | -1): [number, number, number] => {
    const shShift = (dna.shoulderWidth - 1) * 42.0;
    return toM(pt[0] + side * shShift, pt[1], pt[2]);
  };

  const shoulderL = shiftArmM(rig.posX.shoulder, 1);
  const elbowL = shiftArmM(rig.posX.elbow, 1);
  const wristL = shiftArmM(rig.posX.wrist, 1);
  const shoulderR = shiftArmM(rig.negX.shoulder, -1);
  const elbowR = shiftArmM(rig.negX.elbow, -1);
  const wristR = shiftArmM(rig.negX.wrist, -1);

  const hipL = approxPointM(rig.legPosX.hip);
  const kneeL = approxPointM(rig.legPosX.knee);
  const ankleL = approxPointM(rig.legPosX.ankle);
  const hipR = approxPointM(rig.legNegX.hip);
  const kneeR = approxPointM(rig.legNegX.knee);
  const ankleR = approxPointM(rig.legNegX.ankle);

  const pelvisY = approxPointM([0, -95, 0])[1];
  const waistY = approxPointM([0, -28, 0])[1];
  const bustY = approxPointM([0, 14, 0])[1];
  const shoulderY = (shoulderL[1] + shoulderR[1]) * 0.5;
  const headCenterY = (headBounds.minY + headBounds.maxY) * 0.5;

  const landmarks: MeasuredCharacterLandmarks = {
    scale,
    floorY: 0,
    totalHeight: dna.height,
    pelvisY,
    waistY,
    bustY,
    shoulderY,
    neckBaseY,
    headCenterY,
    crownY: headBounds.maxY,
    eyeL: eyeLPos,
    eyeR: eyeRPos,
    eyeRadius,
    noseTip: noseTipPos,
    mouthCenter: mouthPos,
    mouthWidth,
    chinPos,
    browL,
    browR,
    upperEyeArcL,
    upperEyeArcR,
    lowerEyeArcL,
    lowerEyeArcR,
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    wristL,
    wristR,
    hipL,
    hipR,
    kneeL,
    kneeR,
    ankleL,
    ankleR,
    footBoundsL,
    footBoundsR,
    headBounds,
  };

  // Step 3: Build REAL 80-Bone THREE.Skeleton fitted 1:1 to Measured Landmarks
  const boneList: THREE.Bone[] = [];
  const bones = new Map<string, THREE.Bone>();
  const boneIndexByName = new Map<string, number>();
  const worldPosByName = new Map<string, THREE.Vector3>();

  const addBone = (name: string, parentName: string | null, wx: number, wy: number, wz: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    const wp = new THREE.Vector3(wx, wy, wz);
    worldPosByName.set(name, wp);
    if (parentName) {
      const parent = bones.get(parentName)!;
      const pWp = worldPosByName.get(parentName)!;
      b.position.set(wx - pWp.x, wy - pWp.y, wz - pWp.z);
      parent.add(b);
    } else {
      b.position.set(wx, wy, wz);
    }
    boneIndexByName.set(name, boneList.length);
    boneList.push(b);
    bones.set(name, b);
    return b;
  };

  // Core Spine + Head + Face (14 bones)
  addBone('root', null, 0, 0, 0);
  addBone('hips', 'root', 0, pelvisY, approxPointM([0, -95, -5])[2]);
  addBone('spine', 'hips', 0, waistY, approxPointM([0, -28, -6])[2]);
  addBone('spine1', 'spine', 0, bustY, approxPointM([0, 14, -6])[2]);
  addBone('chest', 'spine1', 0, shoulderY - 0.015, approxPointM([0, 52, -5])[2]);
  addBone('neck', 'chest', 0, neckBaseY, approxPointM([0, 92, -6])[2]);
  addBone('head', 'neck', 0, neckBaseY + (headCenterY - neckBaseY) * 0.42, approxPointM([0, 114, -4])[2]);
  // Jaw hinge below ear/TMJ
  addBone('jaw', 'head', 0, mouthPos[1] + 0.014, mouthPos[2] - 0.052);
  // Functional 3D Eyes & Eyelids positioned cleanly inside sculpted eye orbits (bright & flush for anime, recessed for Pixar)
  const eyeDepthFactor = isAnime ? 0.68 : 0.94;
  addBone('eyeL', 'head', eyeLPos[0], eyeLPos[1] - (isAnime ? 0.0002 : 0.0005), eyeLPos[2] - eyeRadius * eyeDepthFactor);
  addBone('eyeR', 'head', eyeRPos[0], eyeRPos[1] - (isAnime ? 0.0002 : 0.0005), eyeRPos[2] - eyeRadius * eyeDepthFactor);
  addBone('eyelidUpL', 'head', eyeLPos[0], eyeLPos[1] + 0.002, eyeLPos[2] - eyeRadius * (isAnime ? 0.64 : 0.82));
  addBone('eyelidUpR', 'head', eyeRPos[0], eyeRPos[1] + 0.002, eyeRPos[2] - eyeRadius * (isAnime ? 0.64 : 0.82));
  addBone('eyelidLoL', 'head', eyeLPos[0], eyeLPos[1] - 0.002, eyeLPos[2] - eyeRadius * (isAnime ? 0.64 : 0.82));
  addBone('eyelidLoR', 'head', eyeRPos[0], eyeRPos[1] - 0.002, eyeRPos[2] - eyeRadius * (isAnime ? 0.64 : 0.82));

  // Arms + 30 Finger Bones (38 bones)
  const addArmChain = (side: 1 | -1, suffix: 'L' | 'R') => {
    const hRig = side > 0 ? rig.posX : rig.negX;
    const sh = side > 0 ? shoulderL : shoulderR;
    const el = side > 0 ? elbowL : elbowR;
    const wr = side > 0 ? wristL : wristR;
    addBone(`clavicle${suffix}`, 'chest', side * 0.036, shoulderY + 0.006, sh[2] + 0.004);
    addBone(`upperArm${suffix}`, `clavicle${suffix}`, sh[0], sh[1], sh[2]);
    addBone(`forearm${suffix}`, `upperArm${suffix}`, el[0], el[1], el[2]);
    addBone(`wrist${suffix}`, `forearm${suffix}`, wr[0], wr[1], wr[2]);

    for (let f = 0; f < 5; f++) {
      const fName = FINGER_NAMES[f];
      const fMeta = hRig.fingers.find((fm) => fm.id === f);
      const mcp = fMeta ? shiftArmM(fMeta.mcp, side) : [wr[0] + side * 0.06, wr[1] - 0.03, wr[2] + (2 - f) * 0.012] as [number, number, number];
      const pip = fMeta ? shiftArmM(fMeta.pip, side) : [mcp[0] + side * 0.028, mcp[1] - 0.015, mcp[2]] as [number, number, number];
      const dip = fMeta ? shiftArmM(fMeta.dip, side) : [pip[0] + side * 0.022, pip[1] - 0.012, pip[2]] as [number, number, number];
      addBone(`${fName}1${suffix}`, `wrist${suffix}`, mcp[0], mcp[1], mcp[2]);
      addBone(`${fName}2${suffix}`, `${fName}1${suffix}`, pip[0], pip[1], pip[2]);
      addBone(`${fName}3${suffix}`, `${fName}2${suffix}`, dip[0], dip[1], dip[2]);
    }
  };
  addArmChain(1, 'L');
  addArmChain(-1, 'R');

  // Legs + Feet + 20 Toe Bones (28 bones)
  const addLegChain = (side: 1 | -1, suffix: 'L' | 'R') => {
    const hip = side > 0 ? hipL : hipR;
    const knee = side > 0 ? kneeL : kneeR;
    const ankle = side > 0 ? ankleL : ankleR;
    const fb = side > 0 ? footBoundsL : footBoundsR;
    const footBallZ = fb.minZ + (fb.maxZ - fb.minZ) * 0.68;
    const footTipZ = fb.maxZ;
    addBone(`thigh${suffix}`, 'hips', hip[0], hip[1], hip[2]);
    addBone(`shin${suffix}`, `thigh${suffix}`, knee[0], knee[1], knee[2]);
    addBone(`ankle${suffix}`, `shin${suffix}`, ankle[0], ankle[1], ankle[2]);
    addBone(`foot${suffix}`, `ankle${suffix}`, (fb.minX + fb.maxX) * 0.5, fb.minY + 0.022, (fb.minZ + footBallZ) * 0.5);
    for (let t = 0; t < 5; t++) {
      const frac = t / 4; // 0 = big toe (inner), 4 = pinky toe (outer)
      const tx = side > 0
        ? fb.minX + (fb.maxX - fb.minX) * (0.14 + frac * 0.72)
        : fb.maxX - (fb.maxX - fb.minX) * (0.14 + frac * 0.72);
      const tz1 = footBallZ - frac * 0.012;
      const tz2 = tz1 + (footTipZ - tz1) * 0.55;
      addBone(`toe${t}_1${suffix}`, `foot${suffix}`, tx, fb.minY + 0.016, tz1);
      addBone(`toe${t}_2${suffix}`, `toe${t}_1${suffix}`, tx, fb.minY + 0.014, tz2);
    }
  };
  addLegChain(1, 'L');
  addLegChain(-1, 'R');

  const restBoneQuats = new Map<string, THREE.Quaternion>();
  const restBonePos = new Map<string, THREE.Vector3>();
  for (const b of boneList) {
    restBoneQuats.set(b.name, b.quaternion.clone());
    restBonePos.set(b.name, b.position.clone());
  }

  // Step 4: Build Triangulated BufferGeometry + Artifact-Free Multi-Zone UVs + 4-Bone Skin Weights
  const triIndices: number[] = [];
  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 3) {
      triIndices.push(fv[0], fv[1], fv[2]);
    } else if (fv.length === 4) {
      triIndices.push(fv[0], fv[1], fv[2], fv[0], fv[2], fv[3]);
    } else if (fv.length > 4) {
      for (let k = 1; k < fv.length - 1; k++) {
        triIndices.push(fv[0], fv[k], fv[k + 1]);
      }
    }
  }

  // Multi-zone UVs aligned cleanly to createSkinPBRTextures():
  // - Front face (py > neckBaseY && pz > faceMidZ): Upper-left quadrant u: 0..0.5, v: 0.5..1.0
  //   with eyeL/R at v=0.765, mouth at v=0.658, centerX at u=0.25!
  // - Everything else: Right half u: 0.52..0.98, v: 0.02..0.98
  const uvs = new Float32Array(V * 2);
  const faceEyeSpanX = Math.max(0.03, Math.abs(eyeLPos[0] - eyeRPos[0]));
  const faceEyeMouthDy = Math.max(0.025, eyeLPos[1] - mouthPos[1]);
  const faceZMid = (headBounds.minZ + headBounds.maxZ) * 0.5 - 0.015;

  for (let i = 0; i < V; i++) {
    const px = posM[i * 3];
    const py = posM[i * 3 + 1];
    const pz = posM[i * 3 + 2];

    if (py >= neckBaseY + 0.015 && pz >= faceZMid) {
      // Exact planar UV anchored to real eyes & mouth!
      // At eyeL (px = +0.5*faceEyeSpanX) -> u = 0.25 + 0.0566 (canvas +58px)
      // At eyeY -> v = 0.765 (canvas Y = 0.235*1024)
      // At mouthY -> v = 0.658 (canvas Y = 0.342*1024)
      const u = clamp(0.25 + (px / faceEyeSpanX) * 0.113, 0.02, 0.48);
      const v = clamp(0.765 + ((py - eyeLPos[1]) / faceEyeMouthDy) * 0.107, 0.52, 0.98);
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    } else {
      const theta = Math.atan2(px, pz) / (Math.PI * 2) + 0.5;
      uvs[i * 2] = 0.52 + theta * 0.46;
      uvs[i * 2 + 1] = clamp(py / Math.max(0.2, dna.height), 0.02, 0.98);
    }
  }

  // Compute exact 4-bone skin weights per vertex using topological rig data!
  const skinIndices = new Uint16Array(V * 4);
  const skinWeights = new Float32Array(V * 4);

  const bIdx = (name: string) => boneIndexByName.get(name) ?? 0;

  const assignWeights = (vi: number, pairs: Array<[number, number]>) => {
    const filtered = pairs.filter((p) => p[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = 0;
    for (let k = 0; k < filtered.length; k++) sum += filtered[k][1];
    if (sum <= 1e-6) {
      skinIndices[vi * 4] = bIdx('hips');
      skinWeights[vi * 4] = 1;
      return;
    }
    for (let k = 0; k < 4; k++) {
      if (k < filtered.length) {
        skinIndices[vi * 4 + k] = filtered[k][0];
        skinWeights[vi * 4 + k] = filtered[k][1] / sum;
      } else {
        skinIndices[vi * 4 + k] = 0;
        skinWeights[vi * 4 + k] = 0;
      }
    }
  };

  const spineYs = [pelvisY, waistY, bustY, shoulderY - 0.015, neckBaseY, headCenterY];
  const spineBones = [bIdx('hips'), bIdx('spine'), bIdx('spine1'), bIdx('chest'), bIdx('neck'), bIdx('head')];

  for (let i = 0; i < V; i++) {
    const px = posM[i * 3];
    const py = posM[i * 3 + 1];

    // 1. Arms & 5 Fingers (strictly topological — zero bleed!)
    if (rig.armSide[i] !== 0 && rig.armWeight[i] > 0.01) {
      const side = rig.armSide[i];
      const suf = side > 0 ? 'L' : 'R';
      const wArm = rig.armWeight[i];
      const wFore = rig.forearmWeight[i];
      const wWrist = rig.wristWeight[i];
      const fId = rig.fingerId[i];
      const fW = rig.fingerWeight[i];

      if (fId >= 0 && fW > 0.05) {
        const fName = FINGER_NAMES[clamp(fId, 0, 4)];
        const t = rig.fingerT[i];
        const w1 = (1 - smoothstep(0.28, 0.46, t)) * fW;
        const w2 = smoothstep(0.24, 0.44, t) * (1 - smoothstep(0.62, 0.78, t)) * fW;
        const w3 = smoothstep(0.60, 0.78, t) * fW;
        const wPalm = Math.max(0, 1 - fW);
        assignWeights(i, [
          [bIdx(`wrist${suf}`), wPalm],
          [bIdx(`${fName}1${suf}`), w1],
          [bIdx(`${fName}2${suf}`), w2],
          [bIdx(`${fName}3${suf}`), w3],
        ]);
      } else {
        const wChest = Math.max(0, 1 - wArm);
        const wUpper = Math.max(0, wArm - wFore);
        const wMid = Math.max(0, wFore - wWrist);
        const wHand = wWrist;
        assignWeights(i, [
          [bIdx('chest'), wChest * 0.45],
          [bIdx(`clavicle${suf}`), wChest * 0.55],
          [bIdx(`upperArm${suf}`), wUpper],
          [bIdx(`forearm${suf}`), wMid],
          [bIdx(`wrist${suf}`), wHand],
        ]);
      }
      continue;
    }

    // 2. Legs, Feet & 5 Toes (strictly topological — zero bleed!)
    if (rig.legSide[i] !== 0 && rig.legWeight[i] > 0.01) {
      const side = rig.legSide[i];
      const suf = side > 0 ? 'L' : 'R';
      const wHip = rig.legWeight[i];
      const wShin = rig.shinWeight[i];
      const wAnkle = rig.ankleWeight[i];
      const wToe = rig.toeWeight[i];

      if (wToe > 0.05) {
        const fb = side > 0 ? footBoundsL : footBoundsR;
        const relX = side > 0
          ? clamp((px - fb.minX) / Math.max(0.01, fb.maxX - fb.minX), 0, 1)
          : clamp((fb.maxX - px) / Math.max(0.01, fb.maxX - fb.minX), 0, 1);
        const toeIdx = clamp(Math.round(relX * 4), 0, 4);
        assignWeights(i, [
          [bIdx(`foot${suf}`), Math.max(0, 1 - wToe)],
          [bIdx(`toe${toeIdx}_1${suf}`), wToe * 0.65],
          [bIdx(`toe${toeIdx}_2${suf}`), wToe * 0.35],
        ]);
      } else {
        const wPelvis = Math.max(0, 1 - wHip);
        const wThigh = Math.max(0, wHip - wShin);
        const wCalf = Math.max(0, wShin - wAnkle);
        const wFoot = wAnkle;
        assignWeights(i, [
          [bIdx('hips'), wPelvis],
          [bIdx(`thigh${suf}`), wThigh],
          [bIdx(`shin${suf}`), wCalf],
          [bIdx(`ankle${suf}`), wFoot * 0.35],
          [bIdx(`foot${suf}`), wFoot * 0.65],
        ]);
      }
      continue;
    }

    // 3. Head, Jaw & Eyelids
    if (py >= neckBaseY - 0.025) {
      const wHead = smoothstep(neckBaseY - 0.025, neckBaseY + 0.045, py);
      const wNeck = 1 - wHead;
      const wJaw = rig.face.jawWeight[i] * wHead;
      const wUpLid = rig.face.upperLidWeight[i] * wHead;
      const wLoLid = rig.face.lowerLidWeight[i] * wHead;
      const lidSuf = px >= 0 ? 'L' : 'R';
      const wBaseHead = Math.max(0.02, wHead - wJaw - wUpLid - wLoLid);
      assignWeights(i, [
        [bIdx('neck'), wNeck],
        [bIdx('head'), wBaseHead],
        [bIdx('jaw'), wJaw],
        [bIdx(`eyelidUp${lidSuf}`), wUpLid],
        [bIdx(`eyelidLo${lidSuf}`), wLoLid],
      ]);
      continue;
    }

    // 4. Spine & Torso smooth height blend
    let seg = 0;
    for (let s = 0; s < spineYs.length - 1; s++) {
      if (py >= spineYs[s]) seg = s;
    }
    const y0 = spineYs[seg];
    const y1 = spineYs[Math.min(spineYs.length - 1, seg + 1)];
    const t = y1 > y0 ? clamp((py - y0) / (y1 - y0), 0, 1) : 0;
    assignWeights(i, [
      [spineBones[seg], 1 - t],
      [spineBones[Math.min(spineBones.length - 1, seg + 1)], t],
    ]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(posM, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(triIndices);
  geometry.computeVertexNormals();
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;

  // GENSHIN IMPACT / HONKAI STAR RAIL ANIME NORMAL TRANSFER:
  // Blend raw bumpy realistic face normals 84% toward a clean smooth head-ellipsoid normal on the front face!
  // Instantly eliminates harsh realistic shadow blotches under eyes, nose wings, nasolabial folds & lips!
  if (isAnime) {
    const hCx = 0;
    const hCy = headCenterY - 0.006;
    const hCz = (headBounds.minZ + headBounds.maxZ) * 0.5 - 0.008;
    const hRx = Math.max(0.05, (headBounds.maxX - headBounds.minX) * 0.48);
    const hRy = Math.max(0.06, (headBounds.maxY - headBounds.minY) * 0.56);
    const hRz = Math.max(0.05, (headBounds.maxZ - headBounds.minZ) * 0.50);
    const nArr = normAttr.array as Float32Array;
    for (let i = 0; i < V; i++) {
      const px = posM[i * 3];
      const py = posM[i * 3 + 1];
      const pz = posM[i * 3 + 2];
      if (py < neckBaseY + 0.012) continue;
      // Smooth mask covering front/side face (excluding ears at far X & back of neck)
      const faceYMask = smoothstep(neckBaseY + 0.015, neckBaseY + 0.048, py);
      const faceZMask = smoothstep(hCz - 0.012, hCz + 0.025, pz);
      const notEarMask = smoothstep(hRx * 1.06, hRx * 0.84, Math.abs(px));
      // Keep subtle delicate nose tip shading crisp while smoothing cheeks/orbits/mouth completely
      const noseDist = Math.hypot(px - noseTipPos[0], py - noseTipPos[1], pz - noseTipPos[2]);
      const noseProximity = 1 - smoothstep(0.004, 0.015, noseDist);
      const blend = faceYMask * faceZMask * notEarMask * (0.86 - noseProximity * 0.22);
      if (blend <= 0.01) continue;

      let sx = (px - hCx) / (hRx * hRx);
      let sy = (py - hCy) / (hRy * hRy);
      let sz = (pz - hCz) / (hRz * hRz);
      const sLen = Math.hypot(sx, sy, sz) || 1;
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;

      let nx = nArr[i * 3] * (1 - blend) + sx * blend;
      let ny = nArr[i * 3 + 1] * (1 - blend) + sy * blend;
      let nz = nArr[i * 3 + 2] * (1 - blend) + sz * blend;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nArr[i * 3] = nx / nLen;
      nArr[i * 3 + 1] = ny / nLen;
      nArr[i * 3 + 2] = nz / nLen;
    }
    normAttr.needsUpdate = true;
  }

  const morphedNormals = new Float32Array(normAttr.array as Float32Array);

  // High-res 1024x1024 Skin Material (Pixar PBR OR Clean Luminous Anime Cel Ramp!)
  const skinPbr = createSkinPBRTextures(dna);
  const material = new THREE.MeshPhysicalMaterial({
    map: skinPbr.map,
    roughnessMap: skinPbr.roughnessMap,
    bumpMap: skinPbr.bumpMap,
    bumpScale: isAnime ? 0.0 : 0.0010,
    roughness: isAnime ? 0.96 : 0.86,
    metalness: 0.0,
    sheen: isAnime ? 0.02 : 0.18,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color(isAnime ? '#ffe4d8' : '#ebb89d'),
    clearcoat: 0.0,
    envMapIntensity: isAnime ? 0.05 : 0.18,
  });

  if (isAnime) {
    // Clean Luminous Anime Cel Skin Ramp (porcelain-peach lit + soft warm rose-peach shadow, ZERO muddy brown face blotches!)
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `
        vec3 baseLin = diffuseColor.rgb;
        float lumLin = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
        float celBand = smoothstep(0.11, 0.36, lumLin);
        vec3 animeShadow = baseLin * vec3(0.90, 0.72, 0.65);
        vec3 animeLit = baseLin * vec3(1.06, 1.02, 0.99);
        vec3 celLin = mix(animeShadow, animeLit, celBand);
        outgoingLight = mix(outgoingLight, celLin, 0.84);
        #include <tonemapping_fragment>
        `
      );
    };
  }

  const bodyMesh = new THREE.SkinnedMesh(geometry, material);
  bodyMesh.name = 'PlaygroundAnatomicalBody';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.frustumCulled = false;

  const rootBone = bones.get('root')!;
  bodyMesh.add(rootBone);
  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  bodyMesh.bind(skeleton);

  const extraDisposables: Array<{ dispose: () => void }> = [];
  let outlineMesh: THREE.SkinnedMesh | undefined;
  if (isAnime) {
    // Crisp Thin Skinned Inverted-Hull Anime Ink Outline (strictly outer silhouette — ZERO interior face/eye/nose bleed!)
    const outlineMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color('#000000'),
      emissive: new THREE.Color('#5a3b34'),
      emissiveIntensity: 1.0,
      side: THREE.BackSide,
    });
    const headBaseY = landmarks.neckBaseY;
    const faceMidZDiscard = (headBounds.minZ + headBounds.maxZ) * 0.5 - 0.005;
    const faceHalfWDiscard = (headBounds.maxX - headBounds.minX) * 0.43;
    outlineMat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 vOutlinePos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vOutlinePos = position;
          transformed += normalize(objectNormal) * 0.0014;
          `
        );
      shader.fragmentShader =
        `const float uHeadBaseY = ${headBaseY.toFixed(4)};\nconst float uFaceMidZ = ${faceMidZDiscard.toFixed(4)};\nconst float uFaceHalfW = ${faceHalfWDiscard.toFixed(4)};\nvarying vec3 vOutlinePos;\n` +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
          #include <clipping_planes_fragment>
          // Cleanly discard BackSide outline on the entire interior front face (eyes, lids, nose, lips) while keeping jawline, chin, ears & body crisp!
          if (vOutlinePos.y > uHeadBaseY + 0.032 && vOutlinePos.z > uFaceMidZ && abs(vOutlinePos.x) < uFaceHalfW) {
            discard;
          }
          `
        );
    };
    outlineMesh = new THREE.SkinnedMesh(geometry, outlineMat);
    outlineMesh.name = 'PlaygroundAnimeBodyOutline';
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    outlineMesh.frustumCulled = false;
    outlineMesh.bind(skeleton, bodyMesh.bindMatrix);
    extraDisposables.push(outlineMat);
  }

  const skeletonHelper = new THREE.SkeletonHelper(rootBone);
  skeletonHelper.visible = false;

  return {
    base,
    geometry,
    material,
    bodyMesh,
    outlineMesh,
    skeleton,
    bones,
    boneIndexByName,
    restBoneQuats,
    restBonePos,
    skeletonHelper,
    morphedPos: posM,
    morphedNormals,
    landmarks,
    textures: [skinPbr.map, skinPbr.roughnessMap, skinPbr.bumpMap],
    extraDisposables,
  };
}
