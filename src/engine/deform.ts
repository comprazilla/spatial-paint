import { DEFAULT_FACE_POSE, DEFAULT_HAND_POSE } from './handRig';
import { recomputeShellNormalsAndCenters } from './meshEngine';
import type {
  ActionType,
  FacePoseState,
  FingerRigMeta,
  HandPoseState,
  LegSideRig,
  MeshShell,
  MorphState,
  SkinLayerState,
  Vec3,
} from './types';

export const DEFAULT_SKIN_LAYER: SkinLayerState = {
  style: 'fortiche',
  thickness: 0.35,
  skinTone: 'dourada',
  eyeColor: 'safira',
  freckles: true,
};

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function gauss(v: number, c: number, w: number): number {
  const d = (v - c) / w;
  return Math.exp(-d * d);
}

function rotAroundPivotX(
  y: number,
  z: number,
  py: number,
  pz: number,
  ang: number
): [number, number] {
  const dy = y - py;
  const dz = z - pz;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [py + dy * c - dz * s, pz + dy * s + dz * c];
}

/**
 * Rodrigues rotation of point (px, py, pz) around pivot `piv` and unit axis `ax` by angle `ang`.
 * Writes result into out[0..2] to avoid per-vertex object allocations.
 */
function rotAroundAxisInPlace(
  px: number,
  py: number,
  pz: number,
  piv: Vec3,
  ax: Vec3,
  ang: number,
  out: [number, number, number]
): void {
  if (Math.abs(ang) < 1e-5) {
    out[0] = px;
    out[1] = py;
    out[2] = pz;
    return;
  }
  const vx = px - piv[0];
  const vy = py - piv[1];
  const vz = pz - piv[2];
  const kx = ax[0];
  const ky = ax[1];
  const kz = ax[2];
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const omc = 1 - c;
  const kv = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;

  out[0] = piv[0] + vx * c + cx * s + kx * kv * omc;
  out[1] = piv[1] + vy * c + cy * s + ky * kv * omc;
  out[2] = piv[2] + vz * c + cz * s + kz * kv * omc;
}

const tmpA: [number, number, number] = [0, 0, 0];
const tmpB: [number, number, number] = [0, 0, 0];
const phal0: [number, number, number] = [0, 0, 0];
const phal1: [number, number, number] = [0, 0, 0];

/**
 * Evaluates anatomical 3-phalanx rigid Linear Blend Skinning (P0 palm <-> P1 proximal <->
 * P2 middle <-> P3 distal) + MCP splay + dorsal knuckle volume preservation.
 * Returns normalized dorsal knuckle micro-rebuild intensity (0..1).
 */
function evalSingleFinger(
  px: number,
  py: number,
  pz: number,
  fMeta: FingerRigMeta,
  t: number,
  dorsal: number,
  curl: number,
  spread: number,
  out: [number, number, number]
): number {
  const isThumb = fMeta.id === 0;
  const cClamped = clamp(curl, -0.15, 1.15);

  const angMCP = cClamped * (isThumb ? 0.48 : 1.08);
  const angPIP = cClamped * (isThumb ? 0.56 : 1.24);
  const angDIP = cClamped * (isThumb ? 0.68 : 0.82);

  const splayGain = clamp(1 - Math.max(0, cClamped) * 0.72, 0.18, 1);
  const angSplay = spread * fMeta.splayDir * (isThumb ? 0.32 : 0.22) * splayGain;

  const tPIP = isThumb ? 0.46 : 0.44;
  const tDIP = isThumb ? 0.76 : 0.74;

  if (t <= 0.22) {
    const w1 = smoothstep(isThumb ? -0.14 : -0.1, isThumb ? 0.16 : 0.14, t);
    rotAroundAxisInPlace(px, py, pz, fMeta.mcp, fMeta.axisFlex, angMCP, phal1);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(phal1[0], phal1[1], phal1[2], fMeta.mcp, fMeta.axisPalm, angSplay, phal1);
    }
    out[0] = lerp(px, phal1[0], w1);
    out[1] = lerp(py, phal1[1], w1);
    out[2] = lerp(pz, phal1[2], w1);
  } else if (t <= tPIP - 0.12) {
    rotAroundAxisInPlace(px, py, pz, fMeta.mcp, fMeta.axisFlex, angMCP, out);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisPalm, angSplay, out);
    }
  } else if (t <= tPIP + 0.12) {
    const w2 = smoothstep(tPIP - 0.12, tPIP + 0.12, t);
    rotAroundAxisInPlace(px, py, pz, fMeta.mcp, fMeta.axisFlex, angMCP, phal0);
    rotAroundAxisInPlace(px, py, pz, fMeta.pip, fMeta.axisFlex, angPIP, phal1);
    rotAroundAxisInPlace(phal1[0], phal1[1], phal1[2], fMeta.mcp, fMeta.axisFlex, angMCP, phal1);
    out[0] = lerp(phal0[0], phal1[0], w2);
    out[1] = lerp(phal0[1], phal1[1], w2);
    out[2] = lerp(phal0[2], phal1[2], w2);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisPalm, angSplay, out);
    }
  } else if (t <= tDIP - 0.11) {
    rotAroundAxisInPlace(px, py, pz, fMeta.pip, fMeta.axisFlex, angPIP, out);
    rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisFlex, angMCP, out);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisPalm, angSplay, out);
    }
  } else if (t <= tDIP + 0.11) {
    const w3 = smoothstep(tDIP - 0.11, tDIP + 0.11, t);
    rotAroundAxisInPlace(px, py, pz, fMeta.pip, fMeta.axisFlex, angPIP, phal0);
    rotAroundAxisInPlace(phal0[0], phal0[1], phal0[2], fMeta.mcp, fMeta.axisFlex, angMCP, phal0);
    rotAroundAxisInPlace(px, py, pz, fMeta.dip, fMeta.axisFlex, angDIP, phal1);
    rotAroundAxisInPlace(phal1[0], phal1[1], phal1[2], fMeta.pip, fMeta.axisFlex, angPIP, phal1);
    rotAroundAxisInPlace(phal1[0], phal1[1], phal1[2], fMeta.mcp, fMeta.axisFlex, angMCP, phal1);
    out[0] = lerp(phal0[0], phal1[0], w3);
    out[1] = lerp(phal0[1], phal1[1], w3);
    out[2] = lerp(phal0[2], phal1[2], w3);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisPalm, angSplay, out);
    }
  } else {
    rotAroundAxisInPlace(px, py, pz, fMeta.dip, fMeta.axisFlex, angDIP, out);
    rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.pip, fMeta.axisFlex, angPIP, out);
    rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisFlex, angMCP, out);
    if (Math.abs(angSplay) > 1e-4) {
      rotAroundAxisInPlace(out[0], out[1], out[2], fMeta.mcp, fMeta.axisPalm, angSplay, out);
    }
  }

  let knuckleHeat = 0;
  if (cClamped > 0.05 && dorsal < 0) {
    const dorsalFactor = -dorsal;
    const mcpBulge = Math.sin(clamp(angMCP, 0, 1.3) * 0.55) * gauss(t, 0.03, 0.11) * 0.85;
    const pipBulge = Math.sin(clamp(angPIP, 0, 1.4) * 0.55) * gauss(t, tPIP, 0.1) * 0.65;
    const dipBulge = Math.sin(clamp(angDIP, 0, 1.1) * 0.55) * gauss(t, tDIP, 0.09) * 0.35;
    const push = (mcpBulge + pipBulge + dipBulge) * dorsalFactor;
    if (push > 1e-4) {
      out[0] -= fMeta.axisPalm[0] * push;
      out[1] -= fMeta.axisPalm[1] * push;
      out[2] -= fMeta.axisPalm[2] * push;
      knuckleHeat = clamp(push * 1.6, 0, 1);
    }
  }
  return knuckleHeat;
}

export const DEFAULT_MORPHS: MorphState = {
  head: 1,
  shoulders: 1,
  bust: 1,
  waist: 1,
  hips: 1,
  thighs: 1,
};

interface WalkLegKinematics {
  angHip: number;
  angKnee: number;
  angAnkle: number;
  angToe: number;
  quadLoad: number;
  calfLoad: number;
}

/**
 * Biomechanical human walking gait angles & muscle contraction loads for one leg:
 * - Heel strike: ankle dorsiflexes (-), toes lift slightly, quadriceps brace
 * - Mid-stance: foot rolls flat, quadriceps support load
 * - Push-off / Toe-off: heel lifts (+ankle plantarflexion), gastrocnemius calf contracts,
 *   and toes counter-flex upward across the diagonal ball-of-foot crease
 * - Swing-through: knee bends cleanly (+knee) and ankle lifts for ground clearance
 */
function computeWalkLegAngles(phase: number): WalkLegKinematics {
  // Asymmetric hip wave: reaches max extension right before toe-off so hip is already accelerating
  // forward when swing knee flexion begins — eliminating any backward toe kick at toe-off.
  const uHip = phase + 0.34 * Math.cos(phase - 0.14);
  const angHip = -0.35 * Math.sin(uHip);

  const swingWave = Math.max(0, Math.cos(phase - 0.08));
  const swingBell = Math.pow(swingWave, 2.0);
  const stanceWave = Math.max(0, Math.cos(phase - Math.PI * 0.88));
  const stanceBell = Math.pow(stanceWave, 2.4);
  const angKnee = 0.04 + 0.64 * swingBell + 0.08 * stanceBell;

  const pushOffBell = Math.pow(Math.max(0, Math.cos(phase - Math.PI * 1.34)), 2.5);
  const heelStrikeBell = Math.pow(Math.max(0, Math.cos(phase - Math.PI * 0.52)), 2.2);
  const swingLiftBell = Math.pow(Math.max(0, Math.cos(phase + 0.08)), 1.6);
  const angAnkle = 0.28 * pushOffBell - 0.20 * heelStrikeBell - 0.24 * swingLiftBell;

  const footWorldPitch = Math.max(0, angHip + angKnee + angAnkle);
  const toePushBell = Math.pow(Math.max(0, Math.cos(phase - Math.PI * 1.34)), 2.3);
  const angToe = clamp(
    -footWorldPitch * 0.88 * toePushBell - 0.16 * heelStrikeBell,
    -0.85,
    0.22
  );

  // Muscle contraction bells for thigh (quadriceps) and calf (gastrocnemius) micro-rebuilds
  const quadLoad = clamp(0.65 * stanceBell + 0.55 * heelStrikeBell + 0.35 * swingBell, 0, 1);
  const calfLoad = clamp(0.95 * pushOffBell + 0.32 * stanceBell, 0, 1);

  return { angHip, angKnee, angAnkle, angToe, quadLoad, calfLoad };
}

const legOut: [number, number, number] = [0, 0, 0];

/**
 * Evaluates exact 5-bone rigid hierarchical Linear Blend Skinning for one leg:
 * Pelvis (B0) <-> Thigh (B1) <-> Shin (B2) <-> Foot (B3) <-> Toes (B4),
 * with pre-LBS anatomical muscle & joint micro-rebuilds (glute, quadriceps, patella,
 * gastrocnemius calf, Achilles & toe ball). Returns peak local rebuild heat (0..1).
 */
function evalLegLBS(
  x0: number,
  y0: number,
  z0: number,
  sideSign: number,
  wHip: number,
  wKnee: number,
  wAnkle: number,
  wToe: number,
  kneeFront: number,
  lRig: LegSideRig,
  angHip: number,
  angKnee: number,
  angAnkle: number,
  angToe: number,
  quadLoad: number,
  calfLoad: number,
  out: [number, number, number]
): number {
  const ax = Math.abs(x0);
  const hipY = lRig.hip[1];
  const hipZ = lRig.hip[2];
  const kneeY = lRig.knee[1];
  const kneeZ = lRig.knee[2];
  const ankleY = lRig.ankle[1];
  const ankleZ = lRig.ankle[2];
  const toeY = lRig.toeBallY;
  const toeZ = lRig.toeBallZInner - clamp(ax - 28, 0, 26) * lRig.toeBallZSlope;

  let px = x0;
  let py = y0;
  let pz = z0;
  let heat = 0;

  // --- Micro-Rebuild 1: Hip / Glute & Groin Cushion ---
  const hipBand = gauss(y0, hipY - 6, 26) * smoothstep(2.0, 14.0, ax);
  if (hipBand > 0.02) {
    if (z0 < -10) {
      const ext = Math.max(0, angHip);
      const flex = Math.max(0, -angHip);
      const glutePush = hipBand * (ext * 5.2 + flex * 1.4);
      pz -= glutePush;
      py += hipBand * ext * 1.8;
      heat = Math.max(heat, hipBand * clamp(Math.abs(angHip) * 1.4, 0, 1));
    } else if (z0 > 4 && angHip < -0.15) {
      pz += hipBand * Math.min(1, -angHip * 0.7) * 2.8;
      heat = Math.max(heat, hipBand * clamp(-angHip * 0.65, 0, 0.9));
    }
  }

  // --- Micro-Rebuild 2: Quadriceps (Thigh) Muscle Expansion ---
  if (quadLoad > 0.04) {
    const quadBand = gauss(y0, -172, 34) * smoothstep(6.0, 20.0, ax);
    if (quadBand > 0.02) {
      const frontMask = smoothstep(-8, 12, z0);
      if (frontMask > 0.02) {
        const q = quadBand * frontMask * quadLoad;
        pz += q * 3.4;
        px += sideSign * q * 1.35;
        heat = Math.max(heat, clamp(q * 1.15, 0, 1));
      }
    }
  }

  // --- Micro-Rebuild 3: Knee Patella Cushion & Popliteal Fossa ---
  if (angKnee > 0.14) {
    if (kneeFront > 0.005) {
      const patellaPush = kneeFront * Math.sin(clamp(angKnee, 0, 1.7) * 0.5) * 4.4;
      pz += patellaPush;
      heat = Math.max(heat, clamp(kneeFront * angKnee * 0.95, 0, 1));
    } else if (z0 < kneeZ - 4) {
      const popBand = gauss(y0, kneeY, 20) * smoothstep(kneeZ - 4, kneeZ - 18, z0);
      if (popBand > 0.02) {
        pz += popBand * Math.sin(clamp(angKnee, 0, 1.6) * 0.5) * 2.6;
        heat = Math.max(heat, clamp(popBand * angKnee * 0.85, 0, 0.9));
      }
    }
  }

  // --- Micro-Rebuild 4: Gastrocnemius (Calf) Expansion on Push-Off ---
  if (calfLoad > 0.04) {
    const calfBand = gauss(y0, -296, 36) * smoothstep(8.0, 22.0, ax);
    if (calfBand > 0.02) {
      const backMask = smoothstep(-8, -24, z0);
      if (backMask > 0.02) {
        const c = calfBand * backMask * calfLoad;
        pz -= c * 4.2;
        py += c * 2.2;
        px += sideSign * c * 1.5;
        heat = Math.max(heat, clamp(c * 1.2, 0, 1));
      }
    }
  }

  // --- Micro-Rebuild 5: Ankle Tendon & Ball-of-Foot / Toes ---
  if (Math.abs(angAnkle) > 0.08) {
    const ankleBand = gauss(y0, ankleY, 16) * smoothstep(8.0, 18.0, ax);
    if (ankleBand > 0.02) {
      if (z0 < ankleZ && angAnkle > 0) {
        pz -= ankleBand * angAnkle * 2.4;
      } else if (z0 > ankleZ && angAnkle < 0) {
        pz += ankleBand * -angAnkle * 2.2;
      }
      heat = Math.max(heat, clamp(ankleBand * Math.abs(angAnkle) * 2.1, 0, 0.95));
    }
  }
  if (angToe < -0.08 && y0 < -386) {
    const toeBand = gauss(z0, toeZ, 10) * smoothstep(-386, -402, y0);
    if (toeBand > 0.02) {
      const tAmt = clamp(-angToe, 0, 1.05);
      // Gentle plantar arch tension & toe joint volume preservation
      py += toeBand * tAmt * 1.1;
      heat = Math.max(heat, clamp(toeBand * tAmt * 1.15, 0, 1));
    }
  }

  // Exact partition-of-unity weights across the 5 hierarchical rigid bones
  const b0 = 1 - wHip;
  const b1 = wHip * (1 - wKnee);
  const b2 = wHip * wKnee * (1 - wAnkle);
  const b3 = wHip * wKnee * wAnkle * (1 - wToe);
  const b4 = wHip * wKnee * wAnkle * wToe;

  let ry = 0;
  let rz = 0;

  if (b0 > 1e-4) {
    ry += py * b0;
    rz += pz * b0;
  }

  if (b1 > 1e-4) {
    const [y1, z1] = rotAroundPivotX(py, pz, hipY, hipZ, angHip);
    ry += y1 * b1;
    rz += z1 * b1;
  }

  if (b2 > 1e-4) {
    const [yk, zk] = rotAroundPivotX(py, pz, kneeY, kneeZ, angKnee);
    const [y2, z2] = rotAroundPivotX(yk, zk, hipY, hipZ, angHip);
    ry += y2 * b2;
    rz += z2 * b2;
  }

  if (b3 > 1e-4) {
    const [ya, za] = rotAroundPivotX(py, pz, ankleY, ankleZ, angAnkle);
    const [yk, zk] = rotAroundPivotX(ya, za, kneeY, kneeZ, angKnee);
    const [y3, z3] = rotAroundPivotX(yk, zk, hipY, hipZ, angHip);
    ry += y3 * b3;
    rz += z3 * b3;
  }

  if (b4 > 1e-4) {
    const [yt, zt] = rotAroundPivotX(py, pz, toeY, toeZ, angToe);
    const [ya, za] = rotAroundPivotX(yt, zt, ankleY, ankleZ, angAnkle);
    const [yk, zk] = rotAroundPivotX(ya, za, kneeY, kneeZ, angKnee);
    const [y4, z4] = rotAroundPivotX(yk, zk, hipY, hipZ, angHip);
    ry += y4 * b4;
    rz += z4 * b4;
  }

  out[0] = px;
  out[1] = ry;
  out[2] = rz;
  return heat;
}

export interface DeformRuntimeOptions {
  breathEnabled?: boolean;
  breathTime?: number;
  autoBlinkAmount?: number;
  skinLayer?: SkinLayerState;
}

/**
 * Applies Layer 1 ("Vestir a Pele" subcutaneous offset + style contour: Fortiche / Humana / Anime),
 * smooth anatomical morphs, thorax breathing micro-rebuild, facial expressions, articulated
 * 5-finger hands, and 5 topological body actions on top of the untouched Layer 0 structural base.
 */
export function applyMorphsAndAction(
  shell: MeshShell,
  morphs: MorphState,
  action: ActionType,
  t: number,
  handPose: HandPoseState = DEFAULT_HAND_POSE,
  facePose: FacePoseState = DEFAULT_FACE_POSE,
  runtimeOpts?: DeformRuntimeOptions
): void {
  const V = shell.verts.length;
  const rx = shell.restX;
  const ry = shell.restY;
  const rz = shell.restZ;
  const rNorms = shell.restNorms;
  const rig = shell.rig;
  const heatArr = shell.vRebuildHeat;
  heatArr.fill(0);

  const skin = runtimeOpts?.skinLayer ?? DEFAULT_SKIN_LAYER;
  const skinStyle = skin.style;
  // Subcutaneous cushion offset in world units along immutable rest normals (0% = tight structural, 100% = soft fuller cushion)
  const skinThickness = clamp(skin.thickness, 0, 1);
  const baseNormalPush = (skinThickness - 0.12) * 2.15;

  const breathEnabled = runtimeOpts?.breathEnabled ?? true;
  const breathClock = runtimeOpts?.breathTime ?? t;
  const breath = breathEnabled ? Math.sin(breathClock * 1.95) : 0;
  const breathInhale = breathEnabled ? Math.max(0, breath * 0.75 + 0.25) : 0;

  const walkPhase = t * 5.2;
  const walkSin = Math.sin(walkPhase);
  const jumpPhase = Math.abs(Math.sin(t * 3.4));

  const mHead = morphs.head;
  const mShoulders = morphs.shoulders;
  const mBust = morphs.bust;
  const mWaist = morphs.waist;
  const mHips = morphs.hips;
  const mThighs = morphs.thighs;

  // Facial expression parameters
  const smile = clamp(facePose.smile, 0, 1);
  const effMouthOpen = clamp(facePose.mouthOpen + Math.max(0, smile - 0.35) * 0.24, 0, 1);
  const brow = clamp(facePose.brow, -1, 1);
  const effBlink = clamp(facePose.blink + (runtimeOpts?.autoBlinkAmount ?? 0), 0, 1);
  const headYawRad = (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180;
  const hasHeadYaw = Math.abs(headYawRad) > 1e-4;
  const hasFaceExpr = smile > 0.005 || effMouthOpen > 0.005 || Math.abs(brow) > 0.005 || effBlink > 0.005;

  // Live finger curls & wrist angles
  let cThumb = handPose.thumb;
  let cIndex = handPose.index;
  let cMiddle = handPose.middle;
  let cRing = handPose.ring;
  let cPinky = handPose.pinky;
  let spread = handPose.spread;
  let wristFlexRad = (handPose.wristFlex * Math.PI) / 180;
  let wristTwistRad = (handPose.wristTwist * Math.PI) / 180;

  if (handPose.animate) {
    const cycle = t * 2.4;
    const wave = (phase: number) => 0.5 - 0.5 * Math.cos(cycle - phase);
    cThumb = clamp(lerp(handPose.thumb * 0.4, 0.74, wave(0.0)), 0, 1);
    cIndex = clamp(lerp(handPose.index * 0.25, 0.92, wave(0.32)), 0, 1);
    cMiddle = clamp(lerp(handPose.middle * 0.25, 0.96, wave(0.58)), 0, 1);
    cRing = clamp(lerp(handPose.ring * 0.25, 0.98, wave(0.84)), 0, 1);
    cPinky = clamp(lerp(handPose.pinky * 0.25, 0.98, wave(1.1)), 0, 1);
    spread = clamp(handPose.spread + (1 - wave(0.5)) * 0.36 - 0.12, -0.15, 1);
    wristFlexRad += Math.sin(cycle * 0.5) * 0.34;
    wristTwistRad += Math.sin(cycle * 0.35 + 0.6) * 0.32;
  }

  const fingerCurls = [cThumb, cIndex, cMiddle, cRing, cPinky];
  const shoulderDeltaX = (mShoulders - 1) * 58;

  const armSideArr = rig.armSide;
  const armWeightArr = rig.armWeight;
  const forearmWeightArr = rig.forearmWeight;
  const forearmTwistArr = rig.forearmTwist;
  const wristWeightArr = rig.wristWeight;
  const legSideArr = rig.legSide;
  const legWeightArr = rig.legWeight;
  const shinWeightArr = rig.shinWeight;
  const ankleWeightArr = rig.ankleWeight;
  const toeWeightArr = rig.toeWeight;
  const kneeFrontSignArr = rig.kneeFrontSign;
  const fingerIdArr = rig.fingerId;
  const fingerId2Arr = rig.fingerId2;
  const fingerWeightArr = rig.fingerWeight;
  const fingerWeight2Arr = rig.fingerWeight2;
  const fingerTArr = rig.fingerT;
  const dorsalSignArr = rig.dorsalSign;
  const upperLidArr = rig.face.upperLidWeight;
  const lowerLidArr = rig.face.lowerLidWeight;
  const jawWeightArr = rig.face.jawWeight;
  const mouthCy = rig.face.mouthCenterRest[1];

  // Precompute biomechanical leg angles & muscle loads for +X and -X legs
  const walkPos: WalkLegKinematics =
    action === 'walk'
      ? computeWalkLegAngles(walkPhase)
      : { angHip: 0, angKnee: 0, angAnkle: 0, angToe: 0, quadLoad: 0, calfLoad: 0 };
  const walkNeg: WalkLegKinematics =
    action === 'walk'
      ? computeWalkLegAngles(walkPhase + Math.PI)
      : { angHip: 0, angKnee: 0, angAnkle: 0, angToe: 0, quadLoad: 0, calfLoad: 0 };

  const sideElbowPos =
    action === 'walk'
      ? -0.22 - Math.max(0, -walkSin) * 0.22
      : action === 'sit'
      ? -0.36
      : action === 'jump'
      ? -0.28 * jumpPhase
      : 0;
  const sideElbowNeg =
    action === 'walk'
      ? -0.22 - Math.max(0, walkSin) * 0.22
      : action === 'sit'
      ? -0.36
      : action === 'jump'
      ? -0.28 * jumpPhase
      : 0;

  const sideShoulderPos =
    action === 'walk'
      ? -walkSin * 0.28
      : action === 'sit'
      ? -0.18
      : action === 'jump'
      ? -0.34 * jumpPhase
      : 0;
  const sideShoulderNeg =
    action === 'walk'
      ? walkSin * 0.28
      : action === 'sit'
      ? -0.18
      : action === 'jump'
      ? -0.34 * jumpPhase
      : 0;

  const actionWristDeltaPos =
    action === 'walk' ? -walkSin * 0.1 : action === 'jump' ? 0.14 * jumpPhase : 0;
  const actionWristDeltaNeg =
    action === 'walk' ? walkSin * 0.1 : action === 'jump' ? 0.14 * jumpPhase : 0;

  for (let i = 0; i < V; i++) {
    let x = rx[i];
    let y = ry[i];
    let z = rz[i];
    const ax = Math.abs(x);
    const side = armSideArr[i];
    const isArm = side !== 0;
    const armW = armWeightArr[i];
    const torsoMask = 1 - armW;
    let heat = 0;

    // 0. Camada 1 — "Vestir a Pele" (Subcutaneous Cushion Offset + Style Contour on top of untouched Camada 0)
    if (Math.abs(baseNormalPush) > 0.004) {
      // Taper normal offset to 0 on delicate eye/mouth rims & fine finger webs so orifices and fingers stay crisp
      const lidGuard = 1 - clamp((upperLidArr[i] + lowerLidArr[i]) * 1.15, 0, 1);
      const mouthGuard =
        !isArm && y >= 106.5 && y <= 115.5 && ax < 8.5 && z > 20
          ? 1 - gauss(y, 111.0, 2.2) * gauss(ax, 0, 5.8)
          : 1;
      const fingerGuard = 1 - clamp(fingerWeightArr[i] * 0.92, 0, 0.92);
      const toeNailGuard = toeWeightArr[i] > 0.78 ? 0.12 : 1;
      const earGuard = !isArm && y > 116 && y < 145 && ax > 24.5 && z < 4 ? 0.32 : 1;
      const push = baseNormalPush * lidGuard * mouthGuard * fingerGuard * toeNailGuard * earGuard;
      if (Math.abs(push) > 0.002) {
        const i3 = i * 3;
        x += rNorms[i3] * push;
        y += rNorms[i3 + 1] * push;
        z += rNorms[i3 + 2] * push;
      }
    }

    // Style-specific Layer 1 Head/Face Shell Contour (non-destructive overlay on Layer 0)
    if (!isArm && ry[i] > 84) {
      const sy = ry[i];
      const sz = rz[i];
      const sxSign = x >= 0 ? 1 : -1;
      const headMask = smoothstep(86, 98, sy);

      if (skinStyle === 'fortiche') {
        // Refined Fortiche Planar Polish (harmonized with the reference-sculpted polygon head — no square jowls or nose spikes)
        const temporalMask = gauss(sy, 152.0, 11.5) * smoothstep(17.0, 25.5, ax) * smoothstep(-14, 12, sz) * headMask;
        x -= sxSign * temporalMask * 0.65;
        y += smoothstep(162, 179, sy) * headMask * 0.55;

        const cheekBoneMask = gauss(sy, 127.2, 5.6) * gauss(ax, 19.8, 5.8) * smoothstep(2, 16, sz) * headMask;
        x += sxSign * cheekBoneMask * 0.55;
        z += cheekBoneMask * 0.55;
        y += cheekBoneMask * 0.25;

        const buccalMask = gauss(sy, 115.5, 5.4) * gauss(ax, 16.5, 5.0) * smoothstep(4, 18, sz) * headMask;
        x -= sxSign * buccalMask * 0.15;
        z -= buccalMask * 0.08;

        const browRidgeMask =
          gauss(sy, 141.2, 3.8) * smoothstep(3.5, 10.5, ax) * smoothstep(24.0, 17.0, ax) * smoothstep(14, 24, sz);
        z += browRidgeMask * 0.45;
        y += browRidgeMask * 0.15;

        if (ax < 10.0 && sy >= 115 && sy <= 138 && sz > 20) {
          const tipMask = gauss(sy, 121.4, 3.0) * gauss(ax, 0, 4.0) * smoothstep(25, 31, sz);
          z += tipMask * 0.45;
          y += tipMask * 0.25;
        }

        if (ax < 12.0 && sy >= 99 && sy <= 116 && sz > 16) {
          const upLipMask = gauss(sy, 112.4, 2.1) * gauss(ax, 0, 5.2) * smoothstep(20, 26, sz);
          z += upLipMask * 0.35;
          const loLipMask = gauss(sy, 108.5, 2.2) * gauss(ax, 0, 5.0) * smoothstep(19, 25, sz);
          z += loLipMask * 0.5;
          z -= gauss(sy, 105.2, 2.0) * gauss(ax, 0, 5.5) * smoothstep(18, 24, sz) * 0.35;
          const chinMask = gauss(sy, 101.6, 3.2) * gauss(ax, 0, 5.8) * smoothstep(16, 23, sz);
          z += chinMask * 0.55;
        }
      } else if (skinStyle === 'humana') {
        // Humana / Naturalista: soft organic subcutaneous cushion, gentler jaw, natural nose & fuller soft cheeks
        const softCheek = gauss(sy, 121.0, 8.2) * gauss(ax, 17.5, 6.8) * smoothstep(2, 18, sz) * headMask;
        x += sxSign * softCheek * 1.65;
        z += softCheek * 1.15;

        const softGonion = gauss(sy, 111.0, 8.0) * gauss(sz, -5.0, 9.5) * smoothstep(9.0, 18.0, ax) * headMask;
        x += sxSign * softGonion * 1.75;
        y -= softGonion * 0.65;

        if (ax < 9.0 && sy >= 115 && sy <= 137 && sz > 21) {
          const tipMask = gauss(sy, 120.6, 2.8) * gauss(ax, 0, 3.6) * smoothstep(25, 31, sz);
          z += tipMask * 1.55;
          y += tipMask * 0.25;
        }
        if (ax < 11.5 && sy >= 98 && sy <= 116 && sz > 16) {
          x += sxSign * gauss(sy, 110.9, 3.2) * gauss(ax, 5.6, 3.0) * smoothstep(19, 24, sz) * 0.65;
          const loLipMask = gauss(sy, 108.4, 2.0) * gauss(ax, 0, 4.6) * smoothstep(20, 25, sz);
          z += loLipMask * 1.15;
          const chinMask = gauss(sy, 101.6, 3.2) * gauss(ax, 0, 6.0) * smoothstep(16, 23, sz);
          z += chinMask * 1.35;
        }
      } else if (skinStyle === 'anime') {
        // Anime / Estilizada: larger expressive eyes, dainty petite button nose, soft rounded cheeks, V-tapered delicate chin
        const eyeOpenFactor = 1 - effBlink;
        const upLidW = upperLidArr[i];
        const loLidW = lowerLidArr[i];
        if (upLidW > 0.005) {
          y += upLidW * 1.65 * eyeOpenFactor;
          z += upLidW * 0.35;
        }
        if (loLidW > 0.005) {
          y -= loLidW * 1.15 * eyeOpenFactor;
        }

        // Soft rounded anime cheeks & dainty tapered V-chin
        const animeCheek = gauss(sy, 120.5, 7.0) * gauss(ax, 17.0, 6.2) * smoothstep(3, 18, sz) * headMask;
        x += sxSign * animeCheek * 1.45;
        z += animeCheek * 1.05;

        const jawTaper = gauss(sy, 106.5, 6.5) * smoothstep(4.5, 18.0, ax) * smoothstep(-10, 14, sz) * headMask;
        x -= sxSign * jawTaper * 1.75;

        const animeChin = gauss(sy, 101.0, 3.2) * gauss(ax, 0, 5.2) * smoothstep(14, 23, sz) * headMask;
        y -= animeChin * 1.35;
        z += animeChin * 0.9;
        x -= sxSign * gauss(sy, 101.5, 3.0) * smoothstep(2.0, 8.0, ax) * smoothstep(14, 22, sz) * 1.1;

        // Fuller smooth forehead/cranium proportion
        const animeCrown = smoothstep(154, 179, sy) * headMask;
        y += animeCrown * 2.2;
        z += gauss(sy, 152, 12) * smoothstep(10, 26, sz) * 0.95;

        // Petite refined anime button nose (narrower bridge & smaller tip)
        if (ax < 8.5 && sy >= 115 && sy <= 136 && sz > 21) {
          const noseShrink = gauss(sy, 121.5, 4.5) * gauss(ax, 0, 4.2) * smoothstep(23, 30, sz);
          z -= noseShrink * 1.15;
          x -= sxSign * noseShrink * smoothstep(0.6, 4.5, ax) * 0.85;
          y += gauss(sy, 120.8, 2.6) * gauss(ax, 0, 3.0) * smoothstep(26, 31, sz) * 0.9;
        }

        // Dainty smaller anime mouth
        if (ax < 9.5 && sy >= 106 && sy <= 115 && sz > 19) {
          const mouthDainty = gauss(sy, 110.9, 2.8) * smoothstep(1.5, 6.2, ax) * smoothstep(20, 25, sz);
          x -= sxSign * mouthDainty * 0.75;
        }
      }
    }

    // 1. Anatomical Morphs (strictly guarded from tearing arms/hands)
    if (mHead !== 1 && !isArm) {
      const w = smoothstep(95, 130, y);
      if (w > 0.001) {
        x *= lerp(1, mHead, w);
        z *= lerp(1, mHead, w);
        y = lerp(y, 135 + (y - 135) * mHead, w);
      }
    }
    if (mShoulders !== 1) {
      if (isArm) {
        const shT = smoothstep(46, 72, ax);
        x += side * shoulderDeltaX * shT * 0.55;
      } else {
        const w = gauss(y, 55, 36) * smoothstep(20, 65, ax);
        x *= lerp(1, mShoulders, w);
      }
    }
    if (mBust !== 1 && z > 2 && torsoMask > 0.01) {
      const w = gauss(y, 26, 28) * gauss(ax, 24, 24) * torsoMask;
      z *= lerp(1, mBust, w);
    }
    if (mWaist !== 1 && torsoMask > 0.01) {
      const w = gauss(y, -35, 32) * smoothstep(72, 38, ax) * torsoMask;
      x *= lerp(1, mWaist, w);
      z *= lerp(1, mWaist, w * 0.7);
    }
    if (mHips !== 1 && torsoMask > 0.01) {
      const w = gauss(y, -95, 42) * smoothstep(78, 46, ax) * torsoMask;
      x *= lerp(1, mHips, w);
      z *= lerp(1, mHips, w * 0.85);
    }
    if (mThighs !== 1 && !isArm) {
      const w = gauss(y, -180, 68) * smoothstep(72, 44, ax);
      x *= lerp(1, mThighs, w);
      z *= lerp(1, mThighs, w);
    }

    // 2. Thorax & Ribcage Breathing Micro-Rebuild (front + lateral ribcage + clavicle lift)
    if (breathEnabled && torsoMask > 0.01 && ry[i] > -48 && ry[i] < 96) {
      const ribMask = gauss(ry[i], 24, 42) * smoothstep(66, 28, ax) * torsoMask;
      const clavMask = gauss(ry[i], 68, 18) * smoothstep(16, 56, ax) * torsoMask;
      if (ribMask > 0.01 || clavMask > 0.01) {
        const frontBackSign = rz[i] >= -4 ? 1.0 : -0.32;
        z += breath * 2.45 * ribMask * frontBackSign;
        x += (x >= 0 ? 1 : -1) * breath * 0.95 * ribMask * smoothstep(4, 28, ax);
        y += breath * (1.35 * ribMask + 0.9 * clavMask);
        heat = Math.max(heat, clamp((ribMask * 0.85 + clavMask * 0.45) * breathInhale * 0.78, 0, 0.78));
      }
    }

    // 2b. Facial Expressions Micro-Rebuild (Smile, Cheek Lift, Jaw Open, Brows, Blink) + Neck Yaw
    if (!isArm && ry[i] > 74) {
      const fY = ry[i];
      const fZ = rz[i];
      const fSign = x >= 0 ? 1 : -1;

      if (hasFaceExpr && fY >= 94 && fZ >= 6) {
        // Eyelid blink (upper lid glides smoothly over cornea to meet gentle lower-lid lift)
        const upLidW = upperLidArr[i];
        const loLidW = lowerLidArr[i];
        if (effBlink > 0.004) {
          if (upLidW > 0.004) {
            y -= upLidW * effBlink * 6.35;
            z += upLidW * effBlink * 0.75;
            heat = Math.max(heat, clamp(upLidW * effBlink * 0.9, 0, 0.9));
          }
          if (loLidW > 0.004) {
            y += loLidW * effBlink * 0.75;
            heat = Math.max(heat, clamp(loLidW * effBlink * 0.45, 0, 0.7));
          }
        }

        // Smile: mouth corners pull up/out/back + zygomatic cheeks lift & plump + Duchenne lower-lid squint
        if (smile > 0.005) {
          const cornerMask =
            gauss(ax, 6.4, 3.6) * gauss(fY, mouthCy + 0.2, 4.0) * smoothstep(14, 22, fZ);
          if (cornerMask > 0.01) {
            y += cornerMask * smile * 2.85;
            x += fSign * cornerMask * smile * 2.15;
            z -= cornerMask * smile * 1.55;
            heat = Math.max(heat, clamp(cornerMask * smile * 1.15, 0, 1));
          }

          // Subtle upper lip center lift for warm smile arch
          const upLipMask =
            gauss(ax, 0, 4.5) * gauss(fY, mouthCy + 1.4, 2.2) * smoothstep(20, 25, fZ);
          if (upLipMask > 0.01) {
            y += upLipMask * smile * 0.72;
            z += upLipMask * smile * 0.35;
            heat = Math.max(heat, clamp(upLipMask * smile * 0.7, 0, 0.85));
          }

          // Zygomatic cheek cushion ("maçã do rosto" expands & lifts as mouth smiles)
          const cheekMask =
            gauss(ax, 16.5, 7.2) * gauss(fY, 122.0, 6.2) * smoothstep(11, 20, fZ);
          if (cheekMask > 0.01) {
            y += cheekMask * smile * 1.9;
            z += cheekMask * smile * 2.15;
            x += fSign * cheekMask * smile * 0.95;
            heat = Math.max(heat, clamp(cheekMask * smile * 1.05, 0, 1));
          }

          // Soft Duchenne lower-eyelid squint
          const loLidW = lowerLidArr[i];
          if (loLidW > 0.005) {
            y += loLidW * smile * 1.15;
            z += loLidW * smile * 0.35;
            heat = Math.max(heat, clamp(loLidW * smile * 0.85, 0, 0.9));
          }
        }

        // Anatomical lower-jaw hinge opening (pivots lower lip & chin around TMJ without touching nose/upper lip)
        const jW = jawWeightArr[i];
        if (jW > 0.004 && effMouthOpen > 0.004) {
          const [jy, jz] = rotAroundPivotX(y, z, 123.5, -3.0, effMouthOpen * 0.23 * jW);
          y = jy;
          z = jz;
          heat = Math.max(heat, clamp(jW * effMouthOpen * 0.95, 0, 0.95));
        }

        // Eyebrows & Forehead expression (+1 raised/surprised, -1 focused/furrowed)
        if (Math.abs(brow) > 0.005 && fY >= 134 && fY <= 162 && fZ >= 10) {
          const browMask =
            smoothstep(134, 139, fY) * smoothstep(162, 145, fY) * smoothstep(10, 18, fZ) * smoothstep(26, 16, ax);
          if (browMask > 0.01) {
            if (brow > 0) {
              const archGain = 0.65 + 0.45 * gauss(ax, 13.5, 6.5);
              y += browMask * brow * 2.6 * archGain;
              z += browMask * brow * 0.45;
              if (upLidW > 0.01) y += upLidW * brow * 0.7;
            } else {
              const fAmt = -brow;
              const innerGain = 0.35 + 0.85 * smoothstep(18, 6, ax);
              y -= browMask * fAmt * 2.35 * innerGain;
              x -= fSign * browMask * fAmt * 1.1 * smoothstep(16, 4, ax);
              z += browMask * fAmt * 0.4 * innerGain;
            }
            heat = Math.max(heat, clamp(browMask * Math.abs(brow) * 0.95, 0, 0.95));
          }
        }
      }

      // Smooth Neck / Head Yaw rotation (-35°..+35°)
      if (hasHeadYaw) {
        const neckW = smoothstep(75, 102, fY);
        if (neckW > 0.002) {
          const ang = headYawRad * neckW;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const dz = z + 10.5;
          const nx = x * ca + dz * sa;
          const nz = -10.5 - x * sa + dz * ca;
          x = nx;
          z = nz;
        }
      }
    }

    // 3. Hierarchical Distal-to-Proximal Hand & Arm Articulation (Fingers -> Wrist -> Forearm -> Elbow -> Shoulder)
    if (isArm) {
      const sideRig = side > 0 ? rig.posX : rig.negX;

      // 3a. 5-Finger Phalanx Flexion & Splay (with smooth inter-finger webbing blend)
      const f1 = fingerIdArr[i];
      if (sideRig.valid && f1 >= 0) {
        const w1 = fingerWeightArr[i];
        const f2 = fingerId2Arr[i];
        const w2 = fingerWeight2Arr[i];
        const fMeta1 = sideRig.fingers[f1];

        const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
        const bx = x - shiftX;

        const kHeat1 = evalSingleFinger(
          bx,
          y,
          z,
          fMeta1,
          fingerTArr[i],
          dorsalSignArr[i],
          fingerCurls[f1],
          spread,
          tmpA
        );
        heat = Math.max(heat, kHeat1 * w1);

        if (f2 >= 0 && w2 > 0.005) {
          const fMeta2 = sideRig.fingers[f2];
          const kHeat2 = evalSingleFinger(
            bx,
            y,
            z,
            fMeta2,
            fingerTArr[i],
            dorsalSignArr[i],
            fingerCurls[f2],
            spread,
            tmpB
          );
          heat = Math.max(heat, kHeat2 * w2);
          const wRest = Math.max(0, 1 - w1 - w2);
          x = bx * wRest + tmpA[0] * w1 + tmpB[0] * w2 + shiftX;
          y = y * wRest + tmpA[1] * w1 + tmpB[1] * w2;
          z = z * wRest + tmpA[2] * w1 + tmpB[2] * w2;
        } else {
          x = lerp(bx, tmpA[0], w1) + shiftX;
          y = lerp(y, tmpA[1], w1);
          z = lerp(z, tmpA[2], w1);
        }
      }

      // 3b. Wrist Flexion / Extension around local palm lateral axis
      const wW = wristWeightArr[i];
      const effWristFlex = wristFlexRad + (side > 0 ? actionWristDeltaPos : actionWristDeltaNeg);
      if (wW > 0.002 && Math.abs(effWristFlex) > 1e-4) {
        const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
        const f0 = sideRig.handFwd;
        const p0 = sideRig.palmIn;
        const fx = f0[1] * p0[2] - f0[2] * p0[1];
        const fy = f0[2] * p0[0] - f0[0] * p0[2];
        const fz = f0[0] * p0[1] - f0[1] * p0[0];
        const fl = Math.hypot(fx, fy, fz) || 1;
        const wrAx: Vec3 = [fx / fl, fy / fl, fz / fl];

        rotAroundAxisInPlace(x - shiftX, y, z, sideRig.wrist, wrAx, effWristFlex * wW, tmpA);
        x = tmpA[0] + shiftX;
        y = tmpA[1];
        z = tmpA[2];
      }

      // 3c. Smooth Forearm Pronation / Supination Twist
      const fTwistW = forearmTwistArr[i];
      if (fTwistW > 0.002 && Math.abs(wristTwistRad) > 1e-4) {
        const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
        rotAroundAxisInPlace(
          x - shiftX,
          y,
          z,
          sideRig.elbow,
          sideRig.forearmAxis,
          wristTwistRad * side * fTwistW,
          tmpA
        );
        x = tmpA[0] + shiftX;
        y = tmpA[1];
        z = tmpA[2];
      }

      // 3d. Elbow Flexion
      const fW = forearmWeightArr[i];
      const elbowAng = side > 0 ? sideElbowPos : sideElbowNeg;
      if (fW > 0.002 && Math.abs(elbowAng) > 1e-4) {
        const [ny, nz] = rotAroundPivotX(y, z, sideRig.elbow[1], sideRig.elbow[2], elbowAng * fW);
        y = ny;
        z = nz;
      }

      // 3e. Shoulder Swing
      const shAng = side > 0 ? sideShoulderPos : sideShoulderNeg;
      if (armW > 0.002 && Math.abs(shAng) > 1e-4) {
        const [ny, nz] = rotAroundPivotX(
          y,
          z,
          sideRig.shoulder[1],
          sideRig.shoulder[2],
          shAng * armW
        );
        y = ny;
        z = nz;
      }
    }

    // 4. Strictly Isolated 5-Bone Rigid Leg LBS + Thigh/Calf/Knee/Ankle/Toe Micro-Rebuilds
    const legW = legWeightArr[i];
    const shinW = shinWeightArr[i];
    const ankleW = ankleWeightArr[i];
    const toeW = toeWeightArr[i];

    if (action === 'walk') {
      if (legW > 0.002) {
        const lSide = legSideArr[i];
        const lSign = lSide >= 0 ? 1 : -1;
        const lRig = lSide >= 0 ? rig.legPosX : rig.legNegX;
        const k = lSide >= 0 ? walkPos : walkNeg;
        const legHeat = evalLegLBS(
          x,
          y,
          z,
          lSign,
          legW,
          shinW,
          ankleW,
          toeW,
          kneeFrontSignArr[i],
          lRig,
          k.angHip,
          k.angKnee,
          k.angAnkle,
          k.angToe,
          k.quadLoad,
          k.calfLoad,
          legOut
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      const walkCos = Math.cos(walkPhase);
      y += Math.abs(walkCos) * 5.5 - 3.5;
    } else if (action === 'sit') {
      if (legW > 0.002) {
        const lSide = legSideArr[i];
        const lSign = lSide >= 0 ? 1 : -1;
        const lRig = lSide >= 0 ? rig.legPosX : rig.legNegX;
        const legHeat = evalLegLBS(
          x,
          y,
          z,
          lSign,
          legW,
          shinW,
          ankleW,
          toeW,
          kneeFrontSignArr[i],
          lRig,
          -1.48,
          1.46,
          0.03,
          -0.04,
          0.25,
          0.12,
          legOut
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      y -= 108;
    } else if (action === 'jump') {
      if (legW > 0.002) {
        const lSide = legSideArr[i];
        const lSign = lSide >= 0 ? 1 : -1;
        const lRig = lSide >= 0 ? rig.legPosX : rig.legNegX;
        const legHeat = evalLegLBS(
          x,
          y,
          z,
          lSign,
          legW,
          shinW,
          ankleW,
          toeW,
          kneeFrontSignArr[i],
          lRig,
          -0.52 * jumpPhase,
          0.86 * jumpPhase,
          0.38 * jumpPhase,
          0.22 * jumpPhase,
          0.75 * jumpPhase,
          0.85 * jumpPhase,
          legOut
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      y += jumpPhase * 68;
    } else if (action === 'lie') {
      const [ny, nz] = rotAroundPivotX(y, z, -115, 0, -Math.PI * 0.5);
      y = ny - 150;
      z = nz;
    }

    const v = shell.verts[i];
    v.x = x;
    v.y = y;
    v.z = z;
    heatArr[i] = heat;
  }

  recomputeShellNormalsAndCenters(shell);
}
