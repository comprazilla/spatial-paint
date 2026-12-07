import * as THREE from 'three';
import type { ProceduralHumanMaterials } from './materials';

/**
 * Unified Pure-Procedural 3D Character Engine (Zero .glb, Zero SkinnedMesh/Bone, Zero Capsule/Box Primitives).
 *
 * Core principles:
 * 1. Continuous anatomical meshes built by lofting anatomical cross-section rings
 *    with alternating diagonal-diamond (losango) triangulation.
 * 2. Every vertex is born with semantic pivot indices + smooth weights + facial
 *    articulation channels (jaw, upper/lower lips, lip corners, upper/lower eyelids)
 *    and 3-phalanx finger weights for all 10 fingers.
 * 3. Clothing is generated directly by offsetting the body surface rings along their
 *    normals and inheriting the exact same kinematic weights (never swallows the head!).
 * 4. Swapping character profiles (Human, Anime, Goblin) changes only parametric
 *    proportions & section curves while keeping 100% of walk/sit/blink/mouth/5-finger
 *    animations working automatically.
 */

export type ProceduralProfileId = 'human' | 'anime' | 'goblin';
export type ProceduralActionId = 'walk' | 'idle' | 'sit';
export type ProceduralHandPresetId = 'relaxed' | 'fist' | 'open' | 'point' | 'peace';

export interface ProceduralPoseInput {
  action: ProceduralActionId;
  time: number;
  paused: boolean;
  speed: number;
  mouthOpen: number;
  smile: number;
  autoBlink: boolean;
  manualBlink: number;
  lookX: number;
  lookY: number;
  handPreset: ProceduralHandPresetId;
  fingerCurl: number;
}

export interface ProceduralProfileSpec {
  id: ProceduralProfileId;
  label: string;
  statureScale: number;
  hipY: number;
  shoulderW: number;
  waistW: number;
  hipW: number;
  chestD: number;
  headScale: number;
  headWidth: number;
  jawTaper: number;
  eyeScale: number;
  eyeSep: number;
  noseLen: number;
  noseWidth: number;
  earPoint: number;
  hunch: number;
  armScale: number;
  legScale: number;
  skinTint: number;
  hairTint: number;
  shirtTint: number;
}

export const PROCEDURAL_PROFILES: Record<ProceduralProfileId, ProceduralProfileSpec> = {
  human: {
    id: 'human',
    label: 'Humano (Base)',
    statureScale: 1.0,
    hipY: 0.94,
    shoulderW: 0.192,
    waistW: 0.146,
    hipW: 0.162,
    chestD: 0.118,
    headScale: 1.08,
    headWidth: 0.088,
    jawTaper: 0.74,
    eyeScale: 1.06,
    eyeSep: 0.033,
    noseLen: 1.0,
    noseWidth: 1.0,
    earPoint: 0.0,
    hunch: 0.0,
    armScale: 1.0,
    legScale: 1.0,
    skinTint: 0xffffff,
    hairTint: 0x2b1c15,
    shirtTint: 0xffffff,
  },
  anime: {
    id: 'anime',
    label: 'Anime Estilizado',
    statureScale: 0.96,
    hipY: 0.93,
    shoulderW: 0.168,
    waistW: 0.118,
    hipW: 0.156,
    chestD: 0.112,
    headScale: 1.14,
    headWidth: 0.088,
    jawTaper: 0.58,
    eyeScale: 1.38,
    eyeSep: 0.035,
    noseLen: 0.72,
    noseWidth: 0.72,
    earPoint: 0.06,
    hunch: 0.0,
    armScale: 0.92,
    legScale: 1.02,
    skinTint: 0xfff5f0,
    hairTint: 0x3f2438,
    shirtTint: 0xdceeff,
  },
  goblin: {
    id: 'goblin',
    label: 'Goblin Procedural',
    statureScale: 0.74,
    hipY: 0.76,
    shoulderW: 0.185,
    waistW: 0.154,
    hipW: 0.158,
    chestD: 0.125,
    headScale: 1.32,
    headWidth: 0.094,
    jawTaper: 0.68,
    eyeScale: 1.36,
    eyeSep: 0.038,
    noseLen: 1.55,
    noseWidth: 1.18,
    earPoint: 1.0,
    hunch: 0.18,
    armScale: 1.16,
    legScale: 0.88,
    skinTint: 0xa2bc74,
    hairTint: 0x1d2618,
    shirtTint: 0x607368,
  },
};

const P_HIPS = 0;
const P_SPINE = 1;
const P_CHEST = 2;
const P_NECK = 3;
const P_HEAD = 4;
const P_SHOULDER_L = 5;
const P_UPPER_ARM_L = 6;
const P_LOWER_ARM_L = 7;
const P_HAND_L = 8;
const P_SHOULDER_R = 9;
const P_UPPER_ARM_R = 10;
const P_LOWER_ARM_R = 11;
const P_HAND_R = 12;
const P_UPPER_LEG_L = 13;
const P_LOWER_LEG_L = 14;
const P_FOOT_L = 15;
const P_UPPER_LEG_R = 16;
const P_LOWER_LEG_R = 17;
const P_FOOT_R = 18;
const P_FINGER_BASE_L = 19;
const P_FINGER_BASE_R = 34;
const PIVOT_COUNT = 49;

function fingerPivot(isLeft: boolean, fingerIdx: number, phalanx: number): number {
  return (isLeft ? P_FINGER_BASE_L : P_FINGER_BASE_R) + fingerIdx * 3 + phalanx;
}

interface PivotDef {
  parent: number;
  restX: number;
  restY: number;
  restZ: number;
}

interface FacialAnchors {
  jawPivotY: number;
  jawPivotZ: number;
  eyeL: [number, number, number];
  eyeR: [number, number, number];
  eyeRadius: number;
  mouthY: number;
  mouthZ: number;
}

interface WeightedMeshData {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  vertCount: number;
  restPos: Float32Array;
  currPos: Float32Array;
  p0: Uint8Array;
  p1: Uint8Array;
  w0: Float32Array;
  w1: Float32Array;
  jawW: Float32Array;
  lipUpW: Float32Array;
  lipLoW: Float32Array;
  lipCornerW: Float32Array;
  lidUpW: Float32Array;
  lidLoW: Float32Array;
  eyeSide: Int8Array;
  hairSwayW: Float32Array;
}

class RingMeshBuilder {
  pos: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  p0: number[] = [];
  p1: number[] = [];
  w0: number[] = [];
  w1: number[] = [];
  jawW: number[] = [];
  lipUpW: number[] = [];
  lipLoW: number[] = [];
  lipCornerW: number[] = [];
  lidUpW: number[] = [];
  lidLoW: number[] = [];
  eyeSide: number[] = [];
  hairSwayW: number[] = [];

  addVertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    p0: number,
    p1: number,
    w0: number,
    extra?: {
      jawW?: number;
      lipUpW?: number;
      lipLoW?: number;
      lipCornerW?: number;
      lidUpW?: number;
      lidLoW?: number;
      eyeSide?: number;
      hairSwayW?: number;
    }
  ): number {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    this.p0.push(p0);
    this.p1.push(p1);
    const cw0 = Math.max(0, Math.min(1, w0));
    this.w0.push(cw0);
    this.w1.push(1 - cw0);
    this.jawW.push(extra?.jawW ?? 0);
    this.lipUpW.push(extra?.lipUpW ?? 0);
    this.lipLoW.push(extra?.lipLoW ?? 0);
    this.lipCornerW.push(extra?.lipCornerW ?? 0);
    this.lidUpW.push(extra?.lidUpW ?? 0);
    this.lidLoW.push(extra?.lidLoW ?? 0);
    this.eyeSide.push(extra?.eyeSide ?? 0);
    this.hairSwayW.push(extra?.hairSwayW ?? 0);
    return id;
  }

  stitchRings(ringA: number[], ringB: number[], rowIdx: number, closed = true, flipWinding = false) {
    const n = ringA.length;
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const iNext = (i + 1) % n;
      const a = ringA[i];
      const b = ringA[iNext];
      const c = ringB[i];
      const d = ringB[iNext];
      const alt = ((rowIdx + i) & 1) === 0;
      if (!flipWinding) {
        if (alt) {
          this.idx.push(a, b, d, a, d, c);
        } else {
          this.idx.push(a, b, c, b, d, c);
        }
      } else {
        if (alt) {
          this.idx.push(a, d, b, a, c, d);
        } else {
          this.idx.push(a, c, b, b, c, d);
        }
      }
    }
  }

  capRing(ring: number[], centerIdx: number, flip = false) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if (!flip) this.idx.push(centerIdx, a, b);
      else this.idx.push(centerIdx, b, a);
    }
  }

  build(material: THREE.Material, name: string, castShadow = true): WeightedMeshData {
    const vertCount = this.pos.length / 3;
    const restPos = new Float32Array(this.pos);
    const currPos = new Float32Array(this.pos);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(currPos, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    geometry.setIndex(this.idx);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;

    return {
      mesh,
      geometry,
      vertCount,
      restPos,
      currPos,
      p0: new Uint8Array(this.p0),
      p1: new Uint8Array(this.p1),
      w0: new Float32Array(this.w0),
      w1: new Float32Array(this.w1),
      jawW: new Float32Array(this.jawW),
      lipUpW: new Float32Array(this.lipUpW),
      lipLoW: new Float32Array(this.lipLoW),
      lipCornerW: new Float32Array(this.lipCornerW),
      lidUpW: new Float32Array(this.lidUpW),
      lidLoW: new Float32Array(this.lidLoW),
      eyeSide: new Int8Array(this.eyeSide),
      hairSwayW: new Float32Array(this.hairSwayW),
    };
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-6));
  return t * t * (3 - 2 * t);
};
const gauss = (d: number, sigma: number) => Math.exp(-(d * d) / (2 * sigma * sigma));

export interface UnifiedProceduralCharacter {
  group: THREE.Group;
  profile: ProceduralProfileSpec;
  stats: { vertices: number; triangles: number; pivots: number };
  setClothesVisible: (visible: boolean) => void;
  update: (pose: ProceduralPoseInput) => void;
  dispose: () => void;
}

export function createUnifiedProceduralCharacter(
  materials: ProceduralHumanMaterials,
  profileId: ProceduralProfileId = 'human'
): UnifiedProceduralCharacter {
  const profile = PROCEDURAL_PROFILES[profileId];
  materials.setSkinTint(profile.skinTint);
  materials.setHairTint(profile.hairTint);
  materials.setShirtTint(profile.shirtTint);

  const root = new THREE.Group();
  root.name = `UnifiedProcedural_${profileId}`;

  const S = profile.statureScale;
  const hipY = profile.hipY * S;
  const legS = profile.legScale * S;
  const armS = profile.armScale * S;

  const kneeY = hipY * 0.53;
  const ankleY = 0.082 * S;
  const spineY = hipY + 0.11 * S;
  const chestY = hipY + 0.30 * S;
  const shoulderY = hipY + 0.445 * S;
  const neckBaseY = hipY + 0.485 * S;
  const headBaseY = hipY + 0.542 * S;
  const headR = 0.098 * profile.headScale * S;
  const headCenterY = headBaseY + headR * 1.02;

  const shoulderX = profile.shoulderW * S;
  const hipX = profile.hipW * 0.56 * S;
  const upperArmLen = 0.275 * armS;
  const foreArmLen = 0.25 * armS;
  const palmLen = 0.088 * armS;

  const elbowY = shoulderY - upperArmLen;
  const wristY = elbowY - foreArmLen;
  const armOutX = shoulderX + 0.022 * S;

  const pivots: PivotDef[] = new Array(PIVOT_COUNT);
  const setPiv = (id: number, parent: number, x: number, y: number, z: number) => {
    pivots[id] = { parent, restX: x, restY: y, restZ: z };
  };

  setPiv(P_HIPS, -1, 0, hipY, 0);
  setPiv(P_SPINE, P_HIPS, 0, spineY, 0);
  setPiv(P_CHEST, P_SPINE, 0, chestY, 0);
  setPiv(P_NECK, P_CHEST, 0, neckBaseY, 0);
  setPiv(P_HEAD, P_NECK, 0, headBaseY, 0.005 * S);

  for (const isLeft of [true, false]) {
    const s = isLeft ? 1 : -1;
    const sh = isLeft ? P_SHOULDER_L : P_SHOULDER_R;
    const ua = isLeft ? P_UPPER_ARM_L : P_UPPER_ARM_R;
    const la = isLeft ? P_LOWER_ARM_L : P_LOWER_ARM_R;
    const ha = isLeft ? P_HAND_L : P_HAND_R;
    const ul = isLeft ? P_UPPER_LEG_L : P_UPPER_LEG_R;
    const ll = isLeft ? P_LOWER_LEG_L : P_LOWER_LEG_R;
    const ft = isLeft ? P_FOOT_L : P_FOOT_R;

    setPiv(sh, P_CHEST, shoulderX * 0.85 * s, shoulderY, -0.006 * S);
    setPiv(ua, sh, armOutX * s, shoulderY - 0.014 * S, -0.004 * S);
    setPiv(la, ua, armOutX * s, elbowY, -0.008 * S);
    setPiv(ha, la, armOutX * s, wristY, 0.004 * S);

    setPiv(ul, P_HIPS, hipX * s, hipY - 0.02 * S, 0);
    setPiv(ll, ul, hipX * s, kneeY, 0.008 * S);
    setPiv(ft, ll, hipX * s, ankleY, 0.005 * S);

    const fingerOffsetsZ = [0.036, 0.027, 0.009, -0.009, -0.026];
    const fingerLengths = [0.056, 0.072, 0.079, 0.073, 0.058];
    for (let f = 0; f < 5; f++) {
      const fLen = fingerLengths[f] * armS;
      const baseZ = 0.004 * S + fingerOffsetsZ[f] * armS;
      const baseY = f === 0 ? wristY - 0.032 * armS : wristY - palmLen;
      const baseX = armOutX * s + (f === 0 ? -0.014 * s * armS : -0.004 * s * armS);
      const p0 = fingerPivot(isLeft, f, 0);
      const p1 = fingerPivot(isLeft, f, 1);
      const p2 = fingerPivot(isLeft, f, 2);
      setPiv(p0, ha, baseX, baseY, baseZ);
      if (f === 0) {
        setPiv(p1, p0, baseX - 0.007 * s * armS, baseY - fLen * 0.42, baseZ + fLen * 0.28);
        setPiv(p2, p1, baseX - 0.012 * s * armS, baseY - fLen * 0.72, baseZ + fLen * 0.46);
      } else {
        setPiv(p1, p0, baseX, baseY - fLen * 0.44, baseZ);
        setPiv(p2, p1, baseX, baseY - fLen * 0.76, baseZ);
      }
    }
  }

  const evalHeadCrossSection = (headU: number) => {
    const theta = -Math.PI * 0.37 + headU * Math.PI * 0.85;
    const cosT = Math.max(0.06, Math.cos(theta));
    const sinT = Math.sin(theta);
    const y = headCenterY + sinT * headR * 1.15;
    const jawMod = headU < 0.36 ? lerp(profile.jawTaper, 1.0, smoothstep(0.0, 0.36, headU)) : 1.0;
    const craniumFull = 1.0 + 0.08 * Math.exp(-Math.pow((headU - 0.65) / 0.22, 2));
    const neckBlend = 1 - smoothstep(0.0, 0.16, headU);
    const rxRaw = profile.headWidth * profile.headScale * S * cosT * jawMod * craniumFull;
    const rzRaw = headR * 1.06 * cosT * (0.94 + 0.08 * jawMod) * craniumFull;
    const rx = lerp(rxRaw, 0.054 * S, neckBlend);
    const rz = lerp(rzRaw, 0.055 * S, neckBlend);
    const zOff = (0.014 * Math.exp(-Math.pow((headU - 0.22) / 0.22, 2)) - 0.01 * smoothstep(0.55, 0.9, headU)) * S;
    return { y, rx, rz, zOff };
  };

  const eyeHeadU = 0.46;
  const mouthHeadU = 0.20;
  const browHeadU = 0.56;
  const eyeSec = evalHeadCrossSection(eyeHeadU);
  const mouthSec = evalHeadCrossSection(mouthHeadU);
  const browSec = evalHeadCrossSection(browHeadU);

  const eyeSep = profile.eyeSep * profile.headScale * S;
  const eyeRadius = 0.0155 * profile.eyeScale * profile.headScale * S;
  const eyeY = eyeSec.y;
  const eyeSin = Math.min(0.75, eyeSep / Math.max(0.02, eyeSec.rx));
  const eyeSurfZ = eyeSec.zOff + Math.sqrt(Math.max(0.05, 1 - eyeSin * eyeSin)) * eyeSec.rz;
  const eyeZ = eyeSurfZ - eyeRadius * 0.34;

  const mouthY = mouthSec.y;
  const mouthZ = mouthSec.zOff + mouthSec.rz;

  const facialAnchors: FacialAnchors = {
    jawPivotY: headCenterY - headR * 0.18,
    jawPivotZ: headR * 0.02,
    eyeL: [eyeSep, eyeY, eyeZ],
    eyeR: [-eyeSep, eyeY, eyeZ],
    eyeRadius,
    mouthY,
    mouthZ,
  };

  const skinBuilder = new RingMeshBuilder();
  const lipBuilder = new RingMeshBuilder();
  const mouthInnerBuilder = new RingMeshBuilder();
  const hairBuilder = new RingMeshBuilder();
  const shirtBuilder = new RingMeshBuilder();
  const shirtAccentBuilder = new RingMeshBuilder();
  const pantsBuilder = new RingMeshBuilder();
  const pantsAccentBuilder = new RingMeshBuilder();
  const shoeBuilder = new RingMeshBuilder();
  const soleBuilder = new RingMeshBuilder();
  const shoeAccentBuilder = new RingMeshBuilder();
  const metalBuilder = new RingMeshBuilder();

  const TORSO_COLS = 40;
  const torsoRows = 50;
  const torsoRings: number[][] = [];
  const torsoSurfaceCache: Array<{
    t: number;
    y: number;
    pts: Array<[number, number, number, number, number, number]>;
  }> = [];

  for (let r = 0; r <= torsoRows; r++) {
    const t = r / torsoRows;
    let y = 0;
    let rx = 0.1;
    let rz = 0.09;
    let zOff = 0;
    let p0 = P_HIPS;
    let p1 = P_SPINE;
    let w0 = 1.0;

    if (t <= 0.52) {
      const u = t / 0.52;
      y = hipY - 0.105 * S + u * (neckBaseY - (hipY - 0.105 * S));
      const lowerBase = smoothstep(0.0, 0.12, u);
      const waistG = Math.exp(-Math.pow((u - 0.38) / 0.18, 2));
      const chestG = Math.exp(-Math.pow((u - 0.76) / 0.18, 2));
      const neckTap = smoothstep(0.86, 1.0, u);

      const hipToChest = lerp(profile.hipW, profile.shoulderW, smoothstep(0.16, 0.84, u));
      const rawRx = (hipToChest - (hipToChest - profile.waistW) * waistG * 0.88) * (0.72 + 0.28 * lowerBase) * S;
      rx = lerp(rawRx, 0.058 * S, neckTap);

      const rawRz =
        profile.chestD *
        (0.88 + 0.12 * chestG - 0.08 * waistG) *
        (0.76 + 0.24 * lowerBase) *
        S;
      rz = lerp(rawRz, 0.058 * S, neckTap);
      zOff = (-0.011 * Math.sin(u * Math.PI * 1.6) + 0.008 * chestG) * S;

      if (u < 0.28) {
        p0 = P_HIPS;
        p1 = P_SPINE;
        w0 = 1 - smoothstep(0.08, 0.28, u);
      } else if (u < 0.62) {
        p0 = P_SPINE;
        p1 = P_CHEST;
        w0 = 1 - smoothstep(0.28, 0.62, u);
      } else {
        p0 = P_CHEST;
        p1 = P_NECK;
        w0 = 1 - smoothstep(0.82, 1.0, u);
      }
    } else if (t <= 0.61) {
      const u = (t - 0.52) / 0.09;
      y = lerp(neckBaseY, headBaseY, u);
      const neckSlim = 1 - 0.08 * u - 0.04 * Math.sin(u * Math.PI);
      rx = 0.058 * S * neckSlim;
      rz = 0.058 * S * neckSlim;
      zOff = 0.005 * S * u;
      p0 = P_NECK;
      p1 = P_HEAD;
      w0 = 1 - smoothstep(0.45, 1.0, u);
    } else {
      const headU = (t - 0.61) / 0.39;
      const sec = evalHeadCrossSection(headU);
      y = sec.y;
      rx = sec.rx;
      rz = sec.rz;
      zOff = sec.zOff;
      p0 = P_HEAD;
      p1 = P_NECK;
      w0 = smoothstep(0.0, 0.12, headU);
    }

    const ring: number[] = [];
    const cachePts: Array<[number, number, number, number, number, number]> = [];
    const isHeadZone = t > 0.61;
    const headU = isHeadZone ? (t - 0.61) / 0.39 : 0;

    for (let c = 0; c < TORSO_COLS; c++) {
      const ang = (c / TORSO_COLS) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);

      let x = sinA * rx;
      let z = cosA * rz + zOff;
      let vy = y;

      if (t <= 0.52) {
        const u = t / 0.52;
        if (cosA > 0) {
          const pecH = Math.exp(-Math.pow((u - 0.72) / 0.12, 2));
          const pecSide = Math.exp(-Math.pow((Math.abs(sinA) - 0.44) / 0.30, 2));
          z += pecH * pecSide * 0.013 * S * cosA;
        } else {
          const backCenter = Math.exp(-Math.pow(sinA / 0.24, 2));
          z += backCenter * 0.007 * S * smoothstep(0.15, 0.75, u);
          const glute = Math.exp(-Math.pow((u - 0.14) / 0.12, 2)) * Math.exp(-Math.pow((Math.abs(sinA) - 0.4) / 0.3, 2));
          z -= glute * 0.018 * S * (-cosA);
        }
      }

      let jawW = 0;
      let lipUpW = 0;
      let lipLoW = 0;
      let lipCornerW = 0;
      let lidUpW = 0;
      let lidLoW = 0;
      let eyeSide = 0;

      if (isHeadZone && cosA > -0.15) {
        const frontMask = smoothstep(-0.1, 0.35, cosA);

        const chinG = gauss(headU - 0.10, 0.065) * gauss(sinA, 0.22);
        z += chinG * 0.016 * headR * frontMask;
        vy -= chinG * 0.005 * headR;

        const cheekG = gauss(headU - 0.36, 0.08) * gauss(Math.abs(sinA) - 0.52, 0.18);
        z += cheekG * 0.010 * headR * frontMask;
        x += Math.sign(sinA) * cheekG * 0.006 * headR;

        const noseBridge =
          smoothstep(0.26, 0.35, headU) *
          smoothstep(0.55, 0.45, headU) *
          gauss(sinA, 0.095 * profile.noseWidth);
        const noseTip = gauss(headU - 0.32, 0.045) * gauss(sinA, 0.115 * profile.noseWidth);
        z += (0.14 * noseBridge + 0.22 * noseTip) * profile.noseLen * headR * frontMask;
        vy -= noseTip * 0.022 * headR;

        const browG = gauss(headU - browHeadU, 0.045) * smoothstep(0.75, 0.18, Math.abs(sinA));
        z += browG * 0.011 * headR * frontMask;

        const dxEye = Math.abs(x) - eyeSep;
        const dyEye = vy - eyeY;
        const eyeRx = eyeRadius * 1.18;
        const eyeRy = eyeRadius * 0.88;
        const normDist = Math.sqrt((dxEye / eyeRx) ** 2 + (dyEye / eyeRy) ** 2);

        if (cosA > 0.35 && normDist < 1.65) {
          const aperture = Math.exp(-Math.pow(normDist / 0.88, 2.4));
          z -= aperture * eyeRadius * 1.25;

          const rimBand = Math.exp(-Math.pow((normDist - 1.05) / 0.32, 2));
          if (dyEye >= -eyeRadius * 0.08) {
            const upMask = rimBand * smoothstep(-eyeRadius * 0.12, eyeRadius * 0.28, dyEye);
            z += upMask * eyeRadius * 0.38;
            lidUpW = clamp01(upMask * 1.45 + (normDist < 1.0 && dyEye > 0 ? 0.55 : 0));
          }
          if (dyEye <= eyeRadius * 0.08) {
            const loMask = rimBand * smoothstep(eyeRadius * 0.12, -eyeRadius * 0.28, dyEye);
            z += loMask * eyeRadius * 0.24;
            lidLoW = clamp01(loMask * 1.25 + (normDist < 1.0 && dyEye < 0 ? 0.45 : 0));
          }
          eyeSide = x >= 0 ? 1 : -1;
        }

        const mouthHalfW = 0.025 * profile.headScale * S;
        const mx = Math.abs(x) / mouthHalfW;
        const my = (vy - mouthY) / (0.012 * profile.headScale * S);
        if (cosA > 0.4 && mx < 1.8 && Math.abs(my) < 2.6) {
          const horiz = Math.exp(-Math.pow(mx / 0.92, 2.2));
          const upRidge = gauss(my - 0.85, 0.42) * horiz;
          const loRidge = gauss(my + 0.95, 0.46) * horiz;
          const pocket = gauss(my + 0.15, 0.85) * horiz;
          z += (upRidge * 0.005 + loRidge * 0.005 - pocket * 0.020) * profile.headScale * S;

          lipUpW = clamp01(upRidge * 1.25);
          lipLoW = clamp01(loRidge * 1.25);
          lipCornerW = clamp01(gauss(mx - 0.92, 0.38) * gauss(my, 0.7));
        }

        const belowMouth = smoothstep(mouthY + 0.002 * S, mouthY - 0.015 * S, vy);
        const frontJaw = smoothstep(0.12, 0.55, cosA);
        jawW = clamp01(belowMouth * frontJaw);
      }

      const vid = skinBuilder.addVertex(x, vy, z, c / TORSO_COLS, t * 3.0, p0, p1, w0, {
        jawW,
        lipUpW,
        lipLoW,
        lipCornerW,
        lidUpW,
        lidLoW,
        eyeSide,
      });
      ring.push(vid);
      cachePts.push([x, vy, z, p0, p1, w0]);
    }

    torsoRings.push(ring);
    torsoSurfaceCache.push({ t, y, pts: cachePts });
    if (r > 0) {
      skinBuilder.stitchRings(torsoRings[r - 1], ring, r, true, false);
    }
  }

  const pelvisCenter = skinBuilder.addVertex(0, hipY - 0.125 * S, 0, 0.5, 0, P_HIPS, P_HIPS, 1);
  skinBuilder.capRing(torsoRings[0], pelvisCenter, true);
  const crownTop = skinBuilder.addVertex(0, headCenterY + headR * 1.18, 0.005 * S, 0.5, 1, P_HEAD, P_HEAD, 1);
  skinBuilder.capRing(torsoRings[torsoRings.length - 1], crownTop, false);

  for (const side of [1, -1]) {
    const browCols = 6;
    const bTop: number[] = [];
    const bBot: number[] = [];
    for (let i = 0; i <= browCols; i++) {
      const u = i / browCols;
      const bx = side * (eyeSep * 0.44 + u * eyeRadius * 2.15);
      const sinB = Math.min(0.85, Math.abs(bx) / Math.max(0.02, browSec.rx));
      const surfZ = browSec.zOff + Math.sqrt(Math.max(0.05, 1 - sinB * sinB)) * browSec.rz;
      const arch = Math.sin(u * Math.PI) * 0.005 * profile.headScale * S;
      const by = eyeY + eyeRadius * 1.32 + arch - u * 0.002 * S;
      const thick = 0.0036 * (1 - u * 0.42) * profile.headScale * S;
      const bz = surfZ + 0.0045 * S;
      bTop.push(hairBuilder.addVertex(bx, by + thick, bz, u, 1, P_HEAD, P_HEAD, 1));
      bBot.push(hairBuilder.addVertex(bx, by - thick, bz + 0.001 * S, u, 0, P_HEAD, P_HEAD, 1));
    }
    hairBuilder.stitchRings(bBot, bTop, 0, false, side < 0);
  }

  const MOUTH_COLS = 20;
  const mouthHalfW = 0.024 * profile.headScale * S;
  const mouthOuterRing: number[] = [];
  const mouthInnerRing: number[] = [];
  const mouthBackCenter = mouthInnerBuilder.addVertex(
    0,
    mouthY - 0.002 * S,
    mouthZ - 0.004 * S,
    0.5,
    0.5,
    P_HEAD,
    P_HEAD,
    1,
    { jawW: 0.45 }
  );

  const lipOuterRing: number[] = [];
  const lipInnerRing: number[] = [];
  for (let i = 0; i < MOUTH_COLS; i++) {
    const a = (i / MOUTH_COLS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x = ca * mouthHalfW;
    const sinM = Math.min(0.8, Math.abs(x) / Math.max(0.02, mouthSec.rx));
    const surfZ = mouthSec.zOff + Math.sqrt(Math.max(0.05, 1 - sinM * sinM)) * mouthSec.rz;
    const cupidBow = sa > 0 ? 1 - 0.18 * Math.exp(-Math.pow(ca / 0.25, 2)) : 1.0;
    const yOuter = mouthY + sa * 0.0076 * profile.headScale * S * cupidBow;
    const yInner = mouthY + sa * 0.0012 * profile.headScale * S;

    const isLower = sa < 0 ? clamp01(-sa * 1.25) : 0;
    const isUpper = sa > 0 ? clamp01(sa * 1.25) : 0;
    const isCorner = clamp01(Math.pow(Math.abs(ca), 3));

    lipOuterRing.push(
      lipBuilder.addVertex(x * 1.08, yOuter, surfZ + 0.0028 * S, i / MOUTH_COLS, 0, P_HEAD, P_HEAD, 1, {
        jawW: isLower * 0.9,
        lipUpW: isUpper,
        lipLoW: isLower,
        lipCornerW: isCorner,
      })
    );
    lipInnerRing.push(
      lipBuilder.addVertex(x * 0.92, yInner, surfZ + 0.0068 * S, i / MOUTH_COLS, 1, P_HEAD, P_HEAD, 1, {
        jawW: isLower,
        lipUpW: isUpper * 1.15,
        lipLoW: isLower * 1.15,
        lipCornerW: isCorner,
      })
    );

    mouthOuterRing.push(
      mouthInnerBuilder.addVertex(x * 0.90, yInner, surfZ + 0.0038 * S, i / MOUTH_COLS, 0, P_HEAD, P_HEAD, 1, {
        jawW: isLower,
        lipUpW: isUpper,
        lipLoW: isLower,
        lipCornerW: isCorner,
      })
    );
    mouthInnerRing.push(
      mouthInnerBuilder.addVertex(x * 0.72, mouthY + sa * 0.002 * S, surfZ - 0.0025 * S, i / MOUTH_COLS, 1, P_HEAD, P_HEAD, 1, {
        jawW: isLower * 0.75,
        lipUpW: isUpper * 0.5,
        lipLoW: isLower * 0.85,
      })
    );
  }
  lipBuilder.stitchRings(lipOuterRing, lipInnerRing, 0, true, false);
  mouthInnerBuilder.stitchRings(mouthOuterRing, mouthInnerRing, 0, true, false);
  mouthInnerBuilder.capRing(mouthInnerRing, mouthBackCenter, false);

  for (const isLeft of [true, false]) {
    const s = isLeft ? 1 : -1;
    const earSec = evalHeadCrossSection(0.42);
    const earBaseX = earSec.rx * 0.93 * s;
    const earBaseY = earSec.y;
    const earBaseZ = earSec.zOff - headR * 0.06;
    const earLen = (0.022 + profile.earPoint * 0.068) * S;
    const earCols = 10;
    const earRings: number[][] = [];
    for (let r = 0; r <= 4; r++) {
      const u = r / 4;
      const taper = profile.earPoint > 0.3 ? 1 - u * 0.88 : Math.sin(Math.acos(Math.min(0.99, u * 0.92)));
      const ry = (0.023 - 0.005 * profile.earPoint) * S * Math.max(0.12, taper);
      const rz = 0.010 * S * Math.max(0.15, taper);
      const ex = earBaseX + s * (u * earLen);
      const ey = earBaseY + u * (profile.earPoint * 0.032 * S);
      const ez = earBaseZ - u * (0.014 + profile.earPoint * 0.032) * S;
      const ring: number[] = [];
      for (let c = 0; c < earCols; c++) {
        const a = (c / earCols) * Math.PI * 2;
        ring.push(
          skinBuilder.addVertex(ex, ey + Math.sin(a) * ry, ez + Math.cos(a) * rz, c / earCols, u, P_HEAD, P_HEAD, 1)
        );
      }
      earRings.push(ring);
      if (r > 0) skinBuilder.stitchRings(earRings[r - 1], ring, r, true, isLeft);
    }
    const earTip = skinBuilder.addVertex(
      earBaseX + s * (earLen * 1.08),
      earBaseY + profile.earPoint * 0.036 * S,
      earBaseZ - (0.016 + profile.earPoint * 0.036) * S,
      0.5,
      1,
      P_HEAD,
      P_HEAD,
      1
    );
    skinBuilder.capRing(earRings[earRings.length - 1], earTip, isLeft);
  }

  const ARM_COLS = 16;
  const sleeveRingsCache: {
    L: Array<Array<[number, number, number, number, number, number]>>;
    R: Array<Array<[number, number, number, number, number, number]>>;
  } = { L: [], R: [] };

  for (const isLeft of [true, false]) {
    const s = isLeft ? 1 : -1;
    const sh = isLeft ? P_SHOULDER_L : P_SHOULDER_R;
    const ua = isLeft ? P_UPPER_ARM_L : P_UPPER_ARM_R;
    const la = isLeft ? P_LOWER_ARM_L : P_LOWER_ARM_R;
    const ha = isLeft ? P_HAND_L : P_HAND_R;

    const armRows = 22;
    const armRings: number[][] = [];
    const topY = shoulderY + 0.008 * S;
    const palmEndY = wristY - palmLen;

    for (let r = 0; r <= armRows; r++) {
      const u = r / armRows;
      const y = topY + u * (palmEndY - topY);

      let rx = 0.044 * armS;
      let rz = 0.044 * armS;
      let cx = armOutX * s;
      let cz = -0.004 * S;
      let p0 = ua;
      let p1 = la;
      let w0 = 1.0;

      if (y > shoulderY - 0.035 * S) {
        const capU = smoothstep(topY, shoulderY - 0.035 * S, y);
        rx = (0.034 + 0.018 * Math.sin(capU * Math.PI * 0.5)) * armS;
        rz = (0.034 + 0.017 * Math.sin(capU * Math.PI * 0.5)) * armS;
        cx = lerp(shoulderX * 0.80, armOutX, capU) * s;
        p0 = sh;
        p1 = ua;
        w0 = 1 - capU;
      } else if (y >= elbowY) {
        const tArm = (shoulderY - 0.035 * S - y) / Math.max(0.01, shoulderY - 0.035 * S - elbowY);
        const bicep = Math.sin(tArm * Math.PI);
        rx = (0.047 - 0.009 * tArm + 0.005 * bicep) * armS;
        rz = (0.045 - 0.008 * tArm + 0.006 * bicep) * armS;
        p0 = ua;
        p1 = la;
        w0 = 1 - smoothstep(0.76, 1.0, tArm);
      } else if (y >= wristY) {
        const tFore = (elbowY - y) / Math.max(0.01, elbowY - wristY);
        const bulge = Math.exp(-Math.pow((tFore - 0.28) / 0.25, 2));
        rx = (0.038 - 0.013 * tFore + 0.007 * bulge) * armS;
        rz = (0.037 - 0.010 * tFore + 0.006 * bulge) * armS;
        cz = (-0.008 + 0.012 * tFore) * S;
        p0 = la;
        p1 = ha;
        w0 = 1 - smoothstep(0.78, 1.0, tFore);
      } else {
        const tPalm = (wristY - y) / Math.max(0.01, palmLen);
        const flare = smoothstep(0.0, 0.75, tPalm);
        rx = (0.021 - 0.006 * flare) * armS;
        rz = (0.028 + 0.016 * flare) * armS;
        cz = 0.004 * S;
        p0 = ha;
        p1 = ha;
        w0 = 1.0;
      }

      const ring: number[] = [];
      const sPts: Array<[number, number, number, number, number, number]> = [];
      for (let c = 0; c < ARM_COLS; c++) {
        const a = (c / ARM_COLS) * Math.PI * 2;
        const px = cx + Math.sin(a) * rx;
        const pz = cz + Math.cos(a) * rz;
        ring.push(skinBuilder.addVertex(px, y, pz, c / ARM_COLS, u * 2, p0, p1, w0));
        sPts.push([px, y, pz, p0, p1, w0]);
      }
      armRings.push(ring);
      if (y >= shoulderY - upperArmLen * 0.65) {
        sleeveRingsCache[isLeft ? 'L' : 'R'].push(sPts);
      }
      if (r > 0) skinBuilder.stitchRings(armRings[r - 1], ring, r, true, true);
    }

    const shoulderCap = skinBuilder.addVertex(shoulderX * 0.80 * s, topY + 0.004 * S, -0.004 * S, 0.5, 0, sh, sh, 1);
    skinBuilder.capRing(armRings[0], shoulderCap, false);
    const palmCap = skinBuilder.addVertex(armOutX * s, palmEndY - 0.006 * armS, 0.004 * S, 0.5, 1, ha, ha, 1);
    skinBuilder.capRing(armRings[armRings.length - 1], palmCap, true);

    const fingerSpecs = [
      { zOff: 0.036, yOff: -0.032, xIn: -0.014, len: 0.056, rad: 0.0092 },
      { zOff: 0.027, yOff: -palmLen, xIn: -0.004, len: 0.072, rad: 0.0078 },
      { zOff: 0.009, yOff: -palmLen - 0.004, xIn: -0.005, len: 0.079, rad: 0.0080 },
      { zOff: -0.009, yOff: -palmLen - 0.002, xIn: -0.004, len: 0.073, rad: 0.0076 },
      { zOff: -0.026, yOff: -palmLen + 0.004, xIn: -0.002, len: 0.058, rad: 0.0066 },
    ];

    const F_COLS = 8;
    const F_ROWS = 6;
    for (let f = 0; f < 5; f++) {
      const sp = fingerSpecs[f];
      const fLen = sp.len * armS;
      const fRad = sp.rad * armS;
      const baseX = armOutX * s + sp.xIn * s * armS;
      const baseY = wristY + sp.yOff * (f === 0 ? armS : 1);
      const baseZ = 0.004 * S + sp.zOff * armS;

      const pMcp = fingerPivot(isLeft, f, 0);
      const pPip = fingerPivot(isLeft, f, 1);
      const pDip = fingerPivot(isLeft, f, 2);

      const fRings: number[][] = [];
      for (let r = 0; r <= F_ROWS; r++) {
        const t = r / F_ROWS;
        const taper = 1 - t * 0.28 + 0.05 * Math.sin(t * Math.PI * 3);
        const rad = fRad * taper;

        let cx = baseX;
        let cy = baseY - t * fLen;
        let cz = baseZ;
        if (f === 0) {
          cx = baseX - t * 0.014 * s * armS;
          cy = baseY - t * fLen * 0.85;
          cz = baseZ + t * fLen * 0.52;
        }

        let p0 = ha;
        let p1 = pMcp;
        let w0 = 0;
        if (t < 0.16) {
          p0 = ha;
          p1 = pMcp;
          w0 = 1 - t / 0.16;
        } else if (t < 0.44) {
          p0 = pMcp;
          p1 = pPip;
          w0 = 1 - smoothstep(0.32, 0.44, t);
        } else if (t < 0.76) {
          p0 = pPip;
          p1 = pDip;
          w0 = 1 - smoothstep(0.64, 0.76, t);
        } else {
          p0 = pDip;
          p1 = pDip;
          w0 = 1.0;
        }

        const ring: number[] = [];
        for (let c = 0; c < F_COLS; c++) {
          const a = (c / F_COLS) * Math.PI * 2;
          ring.push(
            skinBuilder.addVertex(
              cx + Math.sin(a) * rad * 0.92,
              cy,
              cz + Math.cos(a) * rad,
              c / F_COLS,
              t,
              p0,
              p1,
              w0
            )
          );
        }
        fRings.push(ring);
        if (r > 0) skinBuilder.stitchRings(fRings[r - 1], ring, r, true, true);
      }

      const tipX = f === 0 ? baseX - 0.015 * s * armS : baseX;
      const tipY = f === 0 ? baseY - fLen * 0.90 : baseY - fLen - fRad * 0.55;
      const tipZ = f === 0 ? baseZ + fLen * 0.56 : baseZ;
      const tipV = skinBuilder.addVertex(tipX, tipY, tipZ, 0.5, 1, pDip, pDip, 1);
      skinBuilder.capRing(fRings[fRings.length - 1], tipV, true);
    }
  }

  const LEG_COLS = 18;
  const pantsLegCache: {
    L: Array<Array<[number, number, number, number, number, number]>>;
    R: Array<Array<[number, number, number, number, number, number]>>;
  } = { L: [], R: [] };

  for (const isLeft of [true, false]) {
    const s = isLeft ? 1 : -1;
    const ul = isLeft ? P_UPPER_LEG_L : P_UPPER_LEG_R;
    const ll = isLeft ? P_LOWER_LEG_L : P_LOWER_LEG_R;
    const ft = isLeft ? P_FOOT_L : P_FOOT_R;

    const legRows = 22;
    const legRings: number[][] = [];
    const legTopY = hipY - 0.004 * S;

    for (let r = 0; r <= legRows; r++) {
      const u = r / legRows;
      const y = legTopY + u * (ankleY - legTopY);
      let rx = 0.075 * legS;
      let rz = 0.078 * legS;
      let cz = 0;
      let p0 = ul;
      let p1 = ll;
      let w0 = 1.0;

      if (y >= kneeY) {
        const tThigh = (legTopY - y) / Math.max(0.01, legTopY - kneeY);
        const quad = Math.exp(-Math.pow((tThigh - 0.35) / 0.32, 2));
        const hipTuck = 0.88 + 0.12 * smoothstep(0.0, 0.14, tThigh);
        rx = (0.086 - 0.030 * tThigh + 0.008 * quad) * hipTuck * legS;
        rz = (0.090 - 0.032 * tThigh + 0.010 * quad) * hipTuck * legS;
        cz = 0.006 * S * tThigh;
        if (tThigh < 0.14) {
          p0 = P_HIPS;
          p1 = ul;
          w0 = 1 - tThigh / 0.14;
        } else {
          p0 = ul;
          p1 = ll;
          w0 = 1 - smoothstep(0.78, 1.0, tThigh);
        }
      } else {
        const tShin = (kneeY - y) / Math.max(0.01, kneeY - ankleY);
        const calf = Math.exp(-Math.pow((tShin - 0.30) / 0.24, 2));
        rx = (0.056 - 0.018 * tShin + 0.012 * calf) * legS;
        rz = (0.058 - 0.016 * tShin + 0.015 * calf) * legS;
        cz = (0.006 * (1 - tShin) - 0.011 * calf) * S;
        p0 = ll;
        p1 = ft;
        w0 = 1 - smoothstep(0.84, 1.0, tShin);
      }

      const ring: number[] = [];
      const pPts: Array<[number, number, number, number, number, number]> = [];
      for (let c = 0; c < LEG_COLS; c++) {
        const a = (c / LEG_COLS) * Math.PI * 2;
        const px = hipX * s + Math.sin(a) * rx;
        const pz = cz + Math.cos(a) * rz;
        ring.push(skinBuilder.addVertex(px, y, pz, c / LEG_COLS, u * 3, p0, p1, w0));
        pPts.push([px, y, pz, p0, p1, w0]);
      }
      legRings.push(ring);
      if (y >= ankleY + 0.035 * S) {
        pantsLegCache[isLeft ? 'L' : 'R'].push(pPts);
      }
      if (r > 0) skinBuilder.stitchRings(legRings[r - 1], ring, r, true, true);
    }

    const topCap = skinBuilder.addVertex(hipX * s, legTopY + 0.01 * S, 0, 0.5, 0, P_HIPS, ul, 0.5);
    skinBuilder.capRing(legRings[0], topCap, false);

    const footRows = 8;
    const footCols = 14;
    const footRings: number[][] = [];
    const shoeRings: number[][] = [];
    const soleRings: number[][] = [];
    const zBack = -0.055 * S;
    const zFront = 0.175 * S;

    for (let r = 0; r <= footRows; r++) {
      const t = r / footRows;
      const z = zBack + t * (zFront - zBack);
      const width = (0.032 + 0.016 * Math.sin(t * Math.PI * 0.85)) * S * (1 - 0.35 * smoothstep(0.75, 1.0, t));
      const topH = (0.068 * (1 - t * 0.58) + 0.018 * Math.exp(-Math.pow((t - 0.25) / 0.22, 2))) * S;
      const fRing: number[] = [];
      const shRing: number[] = [];
      const soRing: number[] = [];

      for (let c = 0; c < footCols; c++) {
        const a = (c / footCols) * Math.PI * 2;
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);
        const px = hipX * s + sinA * width;
        const py = cosA >= 0 ? 0.014 * S + cosA * topH : 0.005 * S + (1 + cosA) * 0.009 * S;
        fRing.push(skinBuilder.addVertex(px, py, z, c / footCols, t, ft, ft, 1));

        const sW = width + 0.011 * S;
        const sTop = topH + 0.013 * S;
        const sx = hipX * s + sinA * sW;
        const sy = cosA >= 0 ? 0.018 * S + cosA * sTop : 0.012 * S + (1 + cosA) * 0.006 * S;
        shRing.push(shoeBuilder.addVertex(sx, sy, z, c / footCols, t, ft, ft, 1));

        const soX = hipX * s + sinA * (sW + 0.004 * S);
        const soY = cosA >= 0 ? 0.015 * S : 0.001 * S;
        soRing.push(soleBuilder.addVertex(soX, soY, z, c / footCols, t, ft, ft, 1));
      }

      footRings.push(fRing);
      shoeRings.push(shRing);
      soleRings.push(soRing);
      if (r > 0) {
        skinBuilder.stitchRings(footRings[r - 1], fRing, r, true, false);
        shoeBuilder.stitchRings(shoeRings[r - 1], shRing, r, true, false);
        soleBuilder.stitchRings(soleRings[r - 1], soRing, r, true, false);
      }
    }

    const heelF = skinBuilder.addVertex(hipX * s, 0.032 * S, zBack - 0.006 * S, 0.5, 0, ft, ft, 1);
    const toeF = skinBuilder.addVertex(hipX * s, 0.020 * S, zFront + 0.008 * S, 0.5, 1, ft, ft, 1);
    skinBuilder.capRing(footRings[0], heelF, true);
    skinBuilder.capRing(footRings[footRings.length - 1], toeF, false);

    const heelSh = shoeBuilder.addVertex(hipX * s, 0.036 * S, zBack - 0.012 * S, 0.5, 0, ft, ft, 1);
    const toeSh = shoeBuilder.addVertex(hipX * s, 0.025 * S, zFront + 0.014 * S, 0.5, 1, ft, ft, 1);
    shoeBuilder.capRing(shoeRings[0], heelSh, true);
    shoeBuilder.capRing(shoeRings[shoeRings.length - 1], toeSh, false);

    const heelSo = soleBuilder.addVertex(hipX * s, 0.008 * S, zBack - 0.015 * S, 0.5, 0, ft, ft, 1);
    const toeSo = soleBuilder.addVertex(hipX * s, 0.008 * S, zFront + 0.016 * S, 0.5, 1, ft, ft, 1);
    soleBuilder.capRing(soleRings[0], heelSo, true);
    soleBuilder.capRing(soleRings[soleRings.length - 1], toeSo, false);

    const accR0: number[] = [];
    const accR1: number[] = [];
    for (let k = 0; k <= 5; k++) {
      const tt = k / 5;
      const az = lerp(0.01 * S, 0.125 * S, tt);
      const aw = (0.044 + 0.006 * Math.sin(tt * Math.PI)) * S;
      accR0.push(shoeAccentBuilder.addVertex(hipX * s + aw * s, 0.044 * S, az, tt, 0, ft, ft, 1));
      accR1.push(shoeAccentBuilder.addVertex(hipX * s + aw * s, 0.062 * S, az, tt, 1, ft, ft, 1));
    }
    shoeAccentBuilder.stitchRings(accR0, accR1, 0, false, !isLeft);
  }

  const HAIR_CAP_COLS = 28;
  const hairCapRows = 8;
  const hairCapRings: number[][] = [];
  for (let r = 0; r <= hairCapRows; r++) {
    const v = r / hairCapRows;
    const ring: number[] = [];
    for (let c = 0; c < HAIR_CAP_COLS; c++) {
      const a = (c / HAIR_CAP_COLS) * Math.PI * 2;
      const cosA = Math.cos(a);
      const startU = cosA > 0.35 ? 0.64 : cosA > -0.1 ? lerp(0.64, 0.42, (0.35 - cosA) / 0.45) : 0.24;
      const headU = lerp(startU, 0.99, v);
      const sec = evalHeadCrossSection(headU);
      const lift = (0.011 + 0.007 * Math.sin(v * Math.PI)) * S * profile.headScale;
      const x = Math.sin(a) * (sec.rx + lift);
      const z = sec.zOff + Math.cos(a) * (sec.rz + lift);
      const y = sec.y + (v > 0.85 ? (v - 0.85) * 0.018 * S : 0);
      ring.push(hairBuilder.addVertex(x, y, z, c / HAIR_CAP_COLS, v, P_HEAD, P_HEAD, 1));
    }
    hairCapRings.push(ring);
    if (r > 0) hairBuilder.stitchRings(hairCapRings[r - 1], ring, r, true, false);
  }
  const hairTopV = hairBuilder.addVertex(0, headCenterY + headR * 1.24, -0.005 * S, 0.5, 1, P_HEAD, P_HEAD, 1);
  hairBuilder.capRing(hairCapRings[hairCapRings.length - 1], hairTopV, false);

  const strandCount = 28;
  for (let st = 0; st < strandCount; st++) {
    const ang = (st / strandCount) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const isFront = cosA > 0.35;
    const isSide = Math.abs(Math.sin(ang)) > 0.55 && !isFront;

    const startU = 0.96;
    const endU =
      profileId === 'anime'
        ? isFront
          ? 0.50
          : isSide
          ? -0.05
          : -0.18
        : profileId === 'goblin'
        ? isFront
          ? 0.60
          : 0.22
        : isFront
        ? 0.56
        : isSide
        ? 0.16
        : 0.08;

    const segs = 6;
    const halfW = ((Math.PI * 2) / strandCount) * 0.68;
    const prevRing: number[][] = [];
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const headU = lerp(startU, endU, u);
      const clampedU = Math.max(0.02, headU);
      const sec = evalHeadCrossSection(clampedU);
      const extraDrop = headU < 0.02 ? (0.02 - headU) * headR * 1.4 : 0;
      const baseOut = (0.011 + 0.008 * Math.sin(u * Math.PI)) * S * profile.headScale;
      const widthScale = Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.5) * (1 - u * 0.72);
      const thick = 0.009 * (1 - u * 0.60) * S;
      const sway = u * u * (isFront ? 0.25 : 0.85);

      const ring: number[] = [];
      for (let side = 0; side < 4; side++) {
        const dAng = side === 0 ? -halfW * widthScale : side === 2 ? halfW * widthScale : 0;
        const rBump = side === 1 ? thick : side === 3 ? -thick * 0.25 : 0;
        const a = ang + dAng;
        const x = Math.sin(a) * (sec.rx + baseOut + rBump);
        const z = sec.zOff + Math.cos(a) * (sec.rz + baseOut + rBump);
        const y = sec.y - extraDrop;
        ring.push(
          hairBuilder.addVertex(x, y, z, side / 4, u, P_HEAD, P_HEAD, 1, {
            hairSwayW: sway,
          })
        );
      }
      prevRing.push(ring);
      if (k > 0) hairBuilder.stitchRings(prevRing[k - 1], ring, k, true, true);
    }
  }

  const buildOffsetTube = (
    builder: RingMeshBuilder,
    ringPoints: Array<Array<[number, number, number, number, number, number]>>,
    offsetRadial: number,
    flipWinding = true
  ) => {
    const outRings: number[][] = [];
    for (let r = 0; r < ringPoints.length; r++) {
      const pts = ringPoints[r];
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < pts.length; i++) {
        cx += pts[i][0];
        cz += pts[i][2];
      }
      cx /= pts.length;
      cz /= pts.length;

      const ring: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x, y, z, p0, p1, w0] = pts[i];
        const dx = x - cx;
        const dz = z - cz;
        const len = Math.hypot(dx, dz) || 1e-5;
        const ox = x + (dx / len) * offsetRadial;
        const oz = z + (dz / len) * offsetRadial;
        ring.push(builder.addVertex(ox, y, oz, i / pts.length, (r / Math.max(1, ringPoints.length - 1)) * 2, p0, p1, w0));
      }
      outRings.push(ring);
      if (r > 0) builder.stitchRings(outRings[r - 1], ring, r, true, flipWinding);
    }
    return outRings;
  };

  const shirtSource = torsoSurfaceCache
    .filter((row) => row.t >= 0.11 && row.t <= 0.495)
    .map((row) => row.pts);
  buildOffsetTube(shirtBuilder, shirtSource, 0.012 * S, false);

  const collarSource = torsoSurfaceCache
    .filter((row) => row.t >= 0.475 && row.t <= 0.505)
    .map((row) => row.pts);
  if (collarSource.length >= 2) {
    buildOffsetTube(shirtAccentBuilder, collarSource, 0.0155 * S, false);
  }

  for (const sideKey of ['L', 'R'] as const) {
    const slv = sleeveRingsCache[sideKey];
    if (slv.length >= 3) {
      const outRings = buildOffsetTube(shirtBuilder, slv, 0.012 * S, true);
      const s = sideKey === 'L' ? 1 : -1;
      const sh = sideKey === 'L' ? P_SHOULDER_L : P_SHOULDER_R;
      const slvCap = shirtBuilder.addVertex(shoulderX * 0.80 * s, shoulderY + 0.018 * S, -0.004 * S, 0.5, 0, sh, sh, 1);
      shirtBuilder.capRing(outRings[0], slvCap, false);
      buildOffsetTube(shirtAccentBuilder, slv.slice(slv.length - 2), 0.015 * S, true);
    }
  }

  const emblemRow = torsoSurfaceCache.reduce((best, row) =>
    Math.abs(row.y - (chestY + 0.065 * S)) < Math.abs(best.y - (chestY + 0.065 * S)) ? row : best
  );
  const frontChestPt = emblemRow.pts[0];
  const emblemBuilder = new RingMeshBuilder();
  const emblemR = 0.044 * S;
  const emblemY = frontChestPt[1];
  const emblemZ = frontChestPt[2] + 0.0185 * S;
  const eCenter = emblemBuilder.addVertex(0, emblemY, emblemZ + 0.003 * S, 0.5, 0.5, P_CHEST, P_CHEST, 1);
  const eRing: number[] = [];
  const trimInner: number[] = [];
  const trimOuter: number[] = [];
  const E_COLS = 20;
  for (let i = 0; i < E_COLS; i++) {
    const a = (i / E_COLS) * Math.PI * 2;
    const ex = Math.cos(a) * emblemR;
    const ey = emblemY + Math.sin(a) * emblemR;
    const ez = emblemZ - ex * ex * 1.1;
    eRing.push(emblemBuilder.addVertex(ex, ey, ez, 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a), P_CHEST, P_CHEST, 1));
    trimInner.push(shirtAccentBuilder.addVertex(ex * 0.98, ey, ez + 0.001 * S, i / E_COLS, 0, P_CHEST, P_CHEST, 1));
    trimOuter.push(shirtAccentBuilder.addVertex(ex * 1.18, emblemY + Math.sin(a) * emblemR * 1.18, ez - 0.001 * S, i / E_COLS, 1, P_CHEST, P_CHEST, 1));
  }
  emblemBuilder.capRing(eRing, eCenter, false);
  shirtAccentBuilder.stitchRings(trimInner, trimOuter, 0, true, false);

  const pelvisPantsSource = torsoSurfaceCache
    .filter((row) => row.t >= 0.0 && row.t <= 0.16)
    .map((row) => row.pts);
  if (pelvisPantsSource.length >= 2) {
    const pRings = buildOffsetTube(pantsBuilder, pelvisPantsSource, 0.016 * S, false);
    const pBot = pantsBuilder.addVertex(0, hipY - 0.132 * S, 0, 0.5, 0, P_HIPS, P_HIPS, 1);
    pantsBuilder.capRing(pRings[0], pBot, true);
  }
  const beltSource = torsoSurfaceCache
    .filter((row) => row.t >= 0.115 && row.t <= 0.155)
    .map((row) => row.pts);
  if (beltSource.length >= 2) {
    buildOffsetTube(pantsAccentBuilder, beltSource, 0.0195 * S, false);
  }

  const beltRow = torsoSurfaceCache.reduce((best, row) =>
    Math.abs(row.t - 0.135) < Math.abs(best.t - 0.135) ? row : best
  );
  const frontBeltPt = beltRow.pts[0];
  const bY = frontBeltPt[1];
  const bZ = frontBeltPt[2] + 0.021 * S;
  const bw = 0.024 * S;
  const bh = 0.015 * S;
  const bFront = [
    metalBuilder.addVertex(-bw, bY - bh, bZ + 0.005 * S, 0, 0, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(bw, bY - bh, bZ + 0.005 * S, 1, 0, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(bw, bY + bh, bZ + 0.005 * S, 1, 1, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(-bw, bY + bh, bZ + 0.005 * S, 0, 1, P_HIPS, P_HIPS, 1),
  ];
  const bBack = [
    metalBuilder.addVertex(-bw * 1.08, bY - bh * 1.08, bZ - 0.003 * S, 0, 0, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(bw * 1.08, bY - bh * 1.08, bZ - 0.003 * S, 1, 0, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(bw * 1.08, bY + bh * 1.08, bZ - 0.003 * S, 1, 1, P_HIPS, P_HIPS, 1),
    metalBuilder.addVertex(-bw * 1.08, bY + bh * 1.08, bZ - 0.003 * S, 0, 1, P_HIPS, P_HIPS, 1),
  ];
  metalBuilder.stitchRings(bBack, bFront, 0, true, false);
  const bMid = metalBuilder.addVertex(0, bY, bZ + 0.006 * S, 0.5, 0.5, P_HIPS, P_HIPS, 1);
  metalBuilder.capRing(bFront, bMid, false);

  for (const sideKey of ['L', 'R'] as const) {
    const legSrc = pantsLegCache[sideKey];
    if (legSrc.length >= 3) {
      const legOut = buildOffsetTube(pantsBuilder, legSrc, 0.0155 * S, true);
      const s = sideKey === 'L' ? 1 : -1;
      const ul = sideKey === 'L' ? P_UPPER_LEG_L : P_UPPER_LEG_R;
      const hipCap = pantsBuilder.addVertex(hipX * s, hipY + 0.008 * S, 0, 0.5, 0, P_HIPS, ul, 0.5);
      pantsBuilder.capRing(legOut[0], hipCap, false);

      buildOffsetTube(pantsAccentBuilder, legSrc.slice(legSrc.length - 2), 0.0175 * S, true);

      const outerCol = sideKey === 'L' ? Math.round(LEG_COLS * 0.25) : Math.round(LEG_COLS * 0.75);
      const stripeRows: number[][] = [];
      for (let r = 0; r < legSrc.length - 1; r++) {
        const pts = legSrc[r];
        const aIdx = (outerCol - 1 + LEG_COLS) % LEG_COLS;
        const bIdx = (outerCol + 1) % LEG_COLS;
        const rowIds: number[] = [];
        for (const ci of [aIdx, outerCol, bIdx]) {
          const [x, y, z, p0, p1, w0] = pts[ci];
          rowIds.push(
            pantsAccentBuilder.addVertex(x + s * 0.0175 * S, y, z, ci === outerCol ? 0.5 : 0, r / legSrc.length, p0, p1, w0)
          );
        }
        stripeRows.push(rowIds);
        if (r > 0) pantsAccentBuilder.stitchRings(stripeRows[r - 1], rowIds, r, false, sideKey === 'L');
      }
    }
  }

  const eyeGroupL = new THREE.Group();
  const eyeGroupR = new THREE.Group();
  const eyeDisposables: THREE.BufferGeometry[] = [];

  const buildEyeball = (targetGroup: THREE.Group) => {
    const r = eyeRadius;
    const scleraGeo = new THREE.SphereGeometry(r, 18, 14);
    const irisTheta = 0.62;
    const irisGeo = new THREE.SphereGeometry(r * 1.028, 22, 10, 0, Math.PI * 2, 0, irisTheta);
    irisGeo.rotateX(Math.PI / 2);
    const posAttr = irisGeo.getAttribute('position');
    const uvAttr = irisGeo.getAttribute('uv');
    const maxRim = r * 1.028 * Math.sin(irisTheta);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      uvAttr.setXY(i, 0.5 + vx / (2 * maxRim), 0.5 + vy / (2 * maxRim));
    }
    uvAttr.needsUpdate = true;
    eyeDisposables.push(scleraGeo, irisGeo);
    const scleraMesh = new THREE.Mesh(scleraGeo, materials.eyeWhite);
    scleraMesh.castShadow = false;
    const irisMesh = new THREE.Mesh(irisGeo, materials.eyeIris);
    irisMesh.castShadow = false;
    targetGroup.add(scleraMesh, irisMesh);
  };
  buildEyeball(eyeGroupL);
  buildEyeball(eyeGroupR);
  root.add(eyeGroupL, eyeGroupR);

  const bodyMesh = skinBuilder.build(materials.skin, 'UnifiedBodySkin');
  const lipMesh = lipBuilder.build(materials.lip, 'UnifiedLips', false);
  const mouthInnerMesh = mouthInnerBuilder.build(materials.mouthInterior, 'UnifiedMouthInterior', false);
  const hairMesh = hairBuilder.build(materials.hair, 'UnifiedHair3D');
  const shirtMesh = shirtBuilder.build(materials.clothPrimary, 'UnifiedShirt');
  const shirtAccentMesh = shirtAccentBuilder.build(materials.clothAccent, 'UnifiedShirtAccent');
  const emblemMesh = emblemBuilder.build(materials.butterflyIridescent, 'UnifiedChestEmblem', false);
  const pantsMesh = pantsBuilder.build(materials.clothSecondary, 'UnifiedPants');
  const pantsAccentMesh = pantsAccentBuilder.build(materials.clothAccent, 'UnifiedPantsAccent');
  const shoeMesh = shoeBuilder.build(materials.shoe, 'UnifiedShoes');
  const soleMesh = soleBuilder.build(materials.clothSecondary, 'UnifiedSoles');
  const shoeAccentMesh = shoeAccentBuilder.build(materials.butterflyIridescent, 'UnifiedShoeAccent', false);
  const metalMesh = metalBuilder.build(materials.metal, 'UnifiedBeltBuckle');

  const bodyMeshes: WeightedMeshData[] = [bodyMesh, lipMesh, mouthInnerMesh, hairMesh];
  const clothMeshes: WeightedMeshData[] = [
    shirtMesh,
    shirtAccentMesh,
    emblemMesh,
    pantsMesh,
    pantsAccentMesh,
    shoeMesh,
    soleMesh,
    shoeAccentMesh,
    metalMesh,
  ];
  const allWeighted: WeightedMeshData[] = [...bodyMeshes, ...clothMeshes];

  for (const w of allWeighted) root.add(w.mesh);

  const localRx = new Float32Array(PIVOT_COUNT);
  const localRy = new Float32Array(PIVOT_COUNT);
  const localRz = new Float32Array(PIVOT_COUNT);
  const localTx = new Float32Array(PIVOT_COUNT);
  const localTy = new Float32Array(PIVOT_COUNT);
  const localTz = new Float32Array(PIVOT_COUNT);

  const worldPx = new Float32Array(PIVOT_COUNT);
  const worldPy = new Float32Array(PIVOT_COUNT);
  const worldPz = new Float32Array(PIVOT_COUNT);
  const worldR = new Float32Array(PIVOT_COUNT * 9);
  const tmpM = new Float32Array(9);

  const _eyeMat4 = new THREE.Matrix4();
  const _eyeQuat = new THREE.Quaternion();
  const _lookQuat = new THREE.Quaternion();
  const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function eulerToMat3(rx: number, ry: number, rz: number, out: Float32Array) {
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    out[0] = cy * cz;
    out[1] = cz * sx * sy - cx * sz;
    out[2] = cx * cz * sy + sx * sz;
    out[3] = cy * sz;
    out[4] = cx * cz + sx * sy * sz;
    out[5] = cx * sy * sz - cz * sx;
    out[6] = -sy;
    out[7] = cy * sx;
    out[8] = cx * cy;
  }

  function solvePivots() {
    for (let i = 0; i < PIVOT_COUNT; i++) {
      const def = pivots[i];
      eulerToMat3(localRx[i], localRy[i], localRz[i], tmpM);
      const off = i * 9;

      if (def.parent < 0) {
        worldPx[i] = def.restX + localTx[i];
        worldPy[i] = def.restY + localTy[i];
        worldPz[i] = def.restZ + localTz[i];
        for (let k = 0; k < 9; k++) worldR[off + k] = tmpM[k];
      } else {
        const p = def.parent;
        const pOff = p * 9;
        const pDef = pivots[p];
        const dx = def.restX - pDef.restX + localTx[i];
        const dy = def.restY - pDef.restY + localTy[i];
        const dz = def.restZ - pDef.restZ + localTz[i];

        worldPx[i] = worldPx[p] + worldR[pOff] * dx + worldR[pOff + 1] * dy + worldR[pOff + 2] * dz;
        worldPy[i] = worldPy[p] + worldR[pOff + 3] * dx + worldR[pOff + 4] * dy + worldR[pOff + 5] * dz;
        worldPz[i] = worldPz[p] + worldR[pOff + 6] * dx + worldR[pOff + 7] * dy + worldR[pOff + 8] * dz;

        for (let row = 0; row < 3; row++) {
          const r0 = worldR[pOff + row * 3];
          const r1 = worldR[pOff + row * 3 + 1];
          const r2 = worldR[pOff + row * 3 + 2];
          worldR[off + row * 3] = r0 * tmpM[0] + r1 * tmpM[3] + r2 * tmpM[6];
          worldR[off + row * 3 + 1] = r0 * tmpM[1] + r1 * tmpM[4] + r2 * tmpM[7];
          worldR[off + row * 3 + 2] = r0 * tmpM[2] + r1 * tmpM[5] + r2 * tmpM[8];
        }
      }
    }
  }

  function applyPoseToMesh(
    data: WeightedMeshData,
    mouthOpen: number,
    smile: number,
    blinkAmt: number,
    hairSwayX: number,
    hairSwayZ: number
  ) {
    const n = data.vertCount;
    const rp = data.restPos;
    const cp = data.currPos;
    const p0Arr = data.p0;
    const p1Arr = data.p1;
    const w0Arr = data.w0;
    const w1Arr = data.w1;
    const jawArr = data.jawW;
    const lipUpArr = data.lipUpW;
    const lipLoArr = data.lipLoW;
    const lipCornerArr = data.lipCornerW;
    const lidUpArr = data.lidUpW;
    const lidLoArr = data.lidLoW;
    const hairArr = data.hairSwayW;

    const jawAngle = mouthOpen * 0.34;
    const cosJ = Math.cos(jawAngle);
    const sinJ = Math.sin(jawAngle);
    const jawPy = facialAnchors.jawPivotY;
    const jawPz = facialAnchors.jawPivotZ;
    const blinkDrop = blinkAmt * facialAnchors.eyeRadius * 1.15;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      let vx = rp[i3];
      let vy = rp[i3 + 1];
      let vz = rp[i3 + 2];

      const jw = jawArr[i];
      if (jw > 0 && mouthOpen > 0.001) {
        const dy = vy - jawPy;
        const dz = vz - jawPz;
        const ry = dy * cosJ - dz * sinJ;
        const rz = dy * sinJ + dz * cosJ;
        vy = lerp(vy, jawPy + ry, jw);
        vz = lerp(vz, jawPz + rz, jw);
      }

      const lu = lipUpArr[i];
      const ll = lipLoArr[i];
      const lc = lipCornerArr[i];
      if (lu > 0) vy += lu * mouthOpen * 0.004 * S;
      if (ll > 0) vy -= ll * mouthOpen * 0.011 * S;
      if (lc > 0) {
        vy += lc * smile * 0.0075 * S;
        vx += Math.sign(vx) * lc * smile * 0.005 * S;
        vz -= lc * smile * 0.004 * S;
      }

      const bu = lidUpArr[i];
      const bl = lidLoArr[i];
      if (bu > 0 && blinkAmt > 0.001) {
        vy -= bu * blinkDrop;
        vz += bu * blinkAmt * 0.0055 * S;
      }
      if (bl > 0 && blinkAmt > 0.001) {
        vy += bl * blinkDrop * 0.36;
        vz += bl * blinkAmt * 0.0025 * S;
      }

      const hw = hairArr[i];
      if (hw > 0) {
        vx += hw * hairSwayX;
        vz += hw * hairSwayZ;
      }

      const i0 = p0Arr[i];
      const w0 = w0Arr[i];
      const d0 = pivots[i0];
      const r0 = i0 * 9;
      const dx0 = vx - d0.restX;
      const dy0 = vy - d0.restY;
      const dz0 = vz - d0.restZ;
      let ox = worldPx[i0] + worldR[r0] * dx0 + worldR[r0 + 1] * dy0 + worldR[r0 + 2] * dz0;
      let oy = worldPy[i0] + worldR[r0 + 3] * dx0 + worldR[r0 + 4] * dy0 + worldR[r0 + 5] * dz0;
      let oz = worldPz[i0] + worldR[r0 + 6] * dx0 + worldR[r0 + 7] * dy0 + worldR[r0 + 8] * dz0;

      const w1 = w1Arr[i];
      if (w1 > 0.0001) {
        const i1 = p1Arr[i];
        const d1 = pivots[i1];
        const r1 = i1 * 9;
        const dx1 = vx - d1.restX;
        const dy1 = vy - d1.restY;
        const dz1 = vz - d1.restZ;
        const tx1 = worldPx[i1] + worldR[r1] * dx1 + worldR[r1 + 1] * dy1 + worldR[r1 + 2] * dz1;
        const ty1 = worldPy[i1] + worldR[r1 + 3] * dx1 + worldR[r1 + 4] * dy1 + worldR[r1 + 5] * dz1;
        const tz1 = worldPz[i1] + worldR[r1 + 6] * dx1 + worldR[r1 + 7] * dy1 + worldR[r1 + 8] * dz1;
        ox = ox * w0 + tx1 * w1;
        oy = oy * w0 + ty1 * w1;
        oz = oz * w0 + tz1 * w1;
      }

      cp[i3] = ox;
      cp[i3 + 1] = oy;
      cp[i3 + 2] = oz;
    }

    (data.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    data.geometry.computeVertexNormals();
  }

  function applyFingerPreset(preset: ProceduralHandPresetId, extraCurl: number) {
    const curls: [number, number, number, number, number] =
      preset === 'fist'
        ? [0.75, 1.0, 1.0, 1.0, 1.0]
        : preset === 'open'
        ? [0.0, 0.0, 0.0, 0.0, 0.0]
        : preset === 'point'
        ? [0.72, 0.02, 0.96, 0.98, 0.98]
        : preset === 'peace'
        ? [0.75, 0.02, 0.02, 0.96, 0.98]
        : [0.22, 0.22, 0.28, 0.34, 0.40];

    for (const isLeft of [true, false]) {
      const s = isLeft ? 1 : -1;
      for (let f = 0; f < 5; f++) {
        const c = clamp01(curls[f] + extraCurl * (1 - curls[f] * 0.5));
        const p0 = fingerPivot(isLeft, f, 0);
        const p1 = fingerPivot(isLeft, f, 1);
        const p2 = fingerPivot(isLeft, f, 2);
        if (f === 0) {
          localRx[p0] = c * 0.38;
          localRz[p0] = -s * (0.15 + c * 0.58);
          localRz[p1] = -s * c * 0.52;
          localRz[p2] = -s * c * 0.45;
        } else {
          const spread = preset === 'open' || (preset === 'peace' && (f === 1 || f === 2)) ? (2.5 - f) * 0.095 : 0;
          localRx[p0] = spread;
          localRz[p0] = -s * c * 1.15;
          localRz[p1] = -s * c * 1.25;
          localRz[p2] = -s * c * 0.85;
        }
      }
    }
  }

  function update(pose: ProceduralPoseInput) {
    localRx.fill(0);
    localRy.fill(0);
    localRz.fill(0);
    localTx.fill(0);
    localTy.fill(0);
    localTz.fill(0);

    const t = pose.time;
    const breath = Math.sin(t * 2.1);

    if (pose.action === 'walk') {
      const w = Math.PI * 2 * 1.05 * (pose.speed || 1.0);
      const ph = t * w;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      const bobPhase = Math.sin(ph * 2);
      const bobAbs = Math.abs(Math.sin(ph));
      const amp = 1.0;

      const hipSwing = 0.36 * amp;
      const kneeSwing = 0.58 * amp;
      const armSwing = 0.30 * amp;

      localTx[P_HIPS] = s * 0.015 * S;
      localTy[P_HIPS] = (0.010 - bobAbs * 0.024) * S;
      localRx[P_HIPS] = 0.03 + bobPhase * 0.012 + profile.hunch * 0.25;
      localRy[P_HIPS] = s * 0.045;
      localRz[P_HIPS] = s * 0.025;

      localRx[P_SPINE] = -bobPhase * 0.01 + profile.hunch * 0.45;
      localRy[P_SPINE] = -s * 0.03;
      localRz[P_SPINE] = -s * 0.015;

      localRx[P_CHEST] = bobPhase * 0.012 + breath * 0.008 + profile.hunch * 0.35;
      localRy[P_CHEST] = -s * 0.035;
      localRz[P_CHEST] = -s * 0.012;

      localRx[P_NECK] = -bobPhase * 0.008 - profile.hunch * 0.55;
      localRy[P_NECK] = -s * 0.018;
      localRx[P_HEAD] = -bobPhase * 0.01 - profile.hunch * 0.35;
      localRy[P_HEAD] = s * 0.014;

      const legL = s;
      const legR = -s;
      const kneeL = (clamp01(-c) * 0.75 + clamp01(-legL) * 0.25) * kneeSwing;
      const kneeR = (clamp01(c) * 0.75 + clamp01(-legR) * 0.25) * kneeSwing;

      localRx[P_UPPER_LEG_L] = -legL * hipSwing;
      localRx[P_UPPER_LEG_R] = -legR * hipSwing;
      localRx[P_LOWER_LEG_L] = kneeL;
      localRx[P_LOWER_LEG_R] = kneeR;
      localRx[P_FOOT_L] = legL * hipSwing * 0.3 - kneeL * 0.48 - clamp01(legL) * 0.1;
      localRx[P_FOOT_R] = legR * hipSwing * 0.3 - kneeR * 0.48 - clamp01(legR) * 0.1;

      localRx[P_UPPER_ARM_L] = -legR * armSwing;
      localRx[P_UPPER_ARM_R] = -legL * armSwing;
      localRz[P_UPPER_ARM_L] = 0.09;
      localRz[P_UPPER_ARM_R] = -0.09;
      localRx[P_LOWER_ARM_L] = -(0.14 + clamp01(legR) * 0.28);
      localRx[P_LOWER_ARM_R] = -(0.14 + clamp01(legL) * 0.28);
    } else if (pose.action === 'sit') {
      localTy[P_HIPS] = -0.34 * S;
      localRx[P_SPINE] = 0.06 + profile.hunch * 0.4;
      localRx[P_CHEST] = 0.04 + breath * 0.012 + profile.hunch * 0.3;
      localRx[P_NECK] = -0.06 - profile.hunch * 0.5;
      localRx[P_UPPER_LEG_L] = -1.35;
      localRx[P_UPPER_LEG_R] = -1.35;
      localRx[P_LOWER_LEG_L] = 1.38;
      localRx[P_LOWER_LEG_R] = 1.38;
      localRx[P_UPPER_ARM_L] = -0.35;
      localRx[P_UPPER_ARM_R] = -0.35;
      localRz[P_UPPER_ARM_L] = 0.12;
      localRz[P_UPPER_ARM_R] = -0.12;
      localRx[P_LOWER_ARM_L] = -0.68;
      localRx[P_LOWER_ARM_R] = -0.68;
    } else {
      localTy[P_HIPS] = breath * 0.004 * S;
      localRx[P_SPINE] = profile.hunch * 0.45;
      localRx[P_CHEST] = breath * 0.014 + profile.hunch * 0.35;
      localRx[P_NECK] = -breath * 0.008 - profile.hunch * 0.55;
      localRx[P_HEAD] = -profile.hunch * 0.25;
      localRz[P_UPPER_ARM_L] = 0.08 + breath * 0.01;
      localRz[P_UPPER_ARM_R] = -0.08 - breath * 0.01;
      localRx[P_LOWER_ARM_L] = -0.14;
      localRx[P_LOWER_ARM_R] = -0.14;
    }

    applyFingerPreset(pose.handPreset, pose.fingerCurl);
    solvePivots();

    let blinkAmt = pose.manualBlink;
    if (pose.autoBlink) {
      const cycle = t % 3.8;
      if (cycle > 3.55) {
        const b = Math.sin(((cycle - 3.55) / 0.25) * Math.PI);
        blinkAmt = Math.max(blinkAmt, clamp01(b));
      }
    }

    const hairSwayX = pose.action === 'walk' ? Math.sin(t * Math.PI * 2 * 1.05) * 0.010 * S : 0;
    const hairSwayZ = pose.action === 'walk' ? -0.012 * S - Math.abs(Math.sin(t * Math.PI * 2 * 1.05)) * 0.008 * S : 0;

    for (let i = 0; i < allWeighted.length; i++) {
      const m = allWeighted[i];
      if (!m.mesh.visible) continue;
      applyPoseToMesh(m, pose.mouthOpen, pose.smile, blinkAmt, hairSwayX, hairSwayZ);
    }

    const hDef = pivots[P_HEAD];
    const hOff = P_HEAD * 9;
    _eyeMat4.set(
      worldR[hOff], worldR[hOff + 1], worldR[hOff + 2], 0,
      worldR[hOff + 3], worldR[hOff + 4], worldR[hOff + 5], 0,
      worldR[hOff + 6], worldR[hOff + 7], worldR[hOff + 8], 0,
      0, 0, 0, 1
    );
    _eyeQuat.setFromRotationMatrix(_eyeMat4);
    _lookEuler.set(-pose.lookY * 0.26, pose.lookX * 0.36, 0, 'YXZ');
    _lookQuat.setFromEuler(_lookEuler);

    const placeEye = (grp: THREE.Group, rest: [number, number, number]) => {
      const dx = rest[0] - hDef.restX;
      const dy = rest[1] - hDef.restY;
      const dz = rest[2] - hDef.restZ;
      grp.position.set(
        worldPx[P_HEAD] + worldR[hOff] * dx + worldR[hOff + 1] * dy + worldR[hOff + 2] * dz,
        worldPy[P_HEAD] + worldR[hOff + 3] * dx + worldR[hOff + 4] * dy + worldR[hOff + 5] * dz,
        worldPz[P_HEAD] + worldR[hOff + 6] * dx + worldR[hOff + 7] * dy + worldR[hOff + 8] * dz
      );
      grp.quaternion.copy(_eyeQuat).multiply(_lookQuat);
    };
    placeEye(eyeGroupL, facialAnchors.eyeL);
    placeEye(eyeGroupR, facialAnchors.eyeR);
  }

  let totalVerts = 0;
  let totalTris = 0;
  for (const w of allWeighted) {
    totalVerts += w.vertCount;
    const idxAttr = w.geometry.getIndex();
    if (idxAttr) totalTris += Math.floor(idxAttr.count / 3);
  }

  update({
    action: 'idle',
    time: 0,
    paused: false,
    speed: 1,
    mouthOpen: 0,
    smile: 0.2,
    autoBlink: false,
    manualBlink: 0,
    lookX: 0,
    lookY: 0,
    handPreset: 'relaxed',
    fingerCurl: 0,
  });

  return {
    group: root,
    profile,
    stats: { vertices: totalVerts, triangles: totalTris, pivots: PIVOT_COUNT },
    setClothesVisible(visible: boolean) {
      for (const c of clothMeshes) c.mesh.visible = visible;
    },
    update,
    dispose() {
      for (const w of allWeighted) w.geometry.dispose();
      for (const g of eyeDisposables) g.dispose();
    },
  };
}
