import { DEFAULT_FACE_POSE, DEFAULT_HAND_POSE } from './handRig';
import { CHILD_FLOOR_Y, CHILD_STATURE_SCALE, recomputeShellNormalsAndCenters } from './meshEngine';
import type {
  ActionType,
  FacePoseState,
  FingerRigMeta,
  HandPoseState,
  HandSideRig,
  LegSideRig,
  LiveRigPoseSnapshot,
  MeshShell,
  MorphState,
  SkinLayerState,
  Vec3,
} from './types';

export const DEFAULT_SKIN_LAYER: SkinLayerState = {
  style: 'pbr',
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
 * Exact invertible 3D rigid pelvis transform around pivot (0, -115, 0):
 * Roll (Z) -> Pitch (X) -> Yaw (Y) -> Translate (tx, ty, tz).
 * Shared 1:1 between deform.ts and clothLayer.ts so tank-top straps stay 100% locked at every 3D angle!
 */
export function applyPelvisTransform3D(
  x: number,
  y: number,
  z: number,
  roll: number,
  pitch: number,
  yaw: number,
  tx: number,
  ty: number,
  tz: number,
  out: [number, number, number]
): void {
  let px = x;
  let py = y + 115;
  let pz = z;

  if (Math.abs(roll) > 1e-6) {
    const cR = Math.cos(roll);
    const sR = Math.sin(roll);
    const nx = px * cR - py * sR;
    const ny = px * sR + py * cR;
    px = nx;
    py = ny;
  }
  if (Math.abs(pitch) > 1e-6) {
    const cP = Math.cos(pitch);
    const sP = Math.sin(pitch);
    const ny = py * cP - pz * sP;
    const nz = py * sP + pz * cP;
    py = ny;
    pz = nz;
  }
  if (Math.abs(yaw) > 1e-6) {
    const cY = Math.cos(yaw);
    const sY = Math.sin(yaw);
    const nx = px * cY + pz * sY;
    const nz = -px * sY + pz * cY;
    px = nx;
    pz = nz;
  }

  out[0] = px + tx;
  out[1] = py - 115 + ty;
  out[2] = pz + tz;
}

/**
 * Exact algebraic inverse of applyPelvisTransform3D:
 * Subtract (tx, ty, tz) -> InvYaw (-yaw) -> InvPitch (-pitch) -> InvRoll (-roll) around (0, -115, 0).
 */
export function invertPelvisTransform3D(
  x: number,
  y: number,
  z: number,
  roll: number,
  pitch: number,
  yaw: number,
  tx: number,
  ty: number,
  tz: number,
  out: [number, number, number]
): void {
  let px = x - tx;
  let py = y - ty + 115;
  let pz = z - tz;

  if (Math.abs(yaw) > 1e-6) {
    const cY = Math.cos(yaw);
    const sY = Math.sin(yaw);
    const nx = px * cY - pz * sY;
    const nz = px * sY + pz * cY;
    px = nx;
    pz = nz;
  }
  if (Math.abs(pitch) > 1e-6) {
    const cP = Math.cos(pitch);
    const sP = Math.sin(pitch);
    const ny = py * cP + pz * sP;
    const nz = -py * sP + pz * cP;
    py = ny;
    pz = nz;
  }
  if (Math.abs(roll) > 1e-6) {
    const cR = Math.cos(roll);
    const sR = Math.sin(roll);
    const nx = px * cR + py * sR;
    const ny = -px * sR + py * cR;
    px = nx;
    py = ny;
  }

  out[0] = px;
  out[1] = py - 115;
  out[2] = pz;
}

/**
 * Exact invertible 3D lumbar/thoracic spine transform around sacral pivot (0, -90, -4):
 * Roll (Z) -> Pitch (X) -> Yaw (Y), weighted by `w` in [0..1].
 * Shared 1:1 between deform.ts and clothLayer.ts so tank-top & straps stay 100% locked!
 */
export function applySpineTransform3D(
  x: number,
  y: number,
  z: number,
  spineRoll: number,
  spinePitch: number,
  spineYaw: number,
  w: number,
  out: [number, number, number]
): void {
  if (w <= 1e-5 || (Math.abs(spineRoll) < 1e-6 && Math.abs(spinePitch) < 1e-6 && Math.abs(spineYaw) < 1e-6)) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return;
  }
  let px = x;
  let py = y + 90;
  let pz = z + 4;

  const r = spineRoll * w;
  const p = spinePitch * w;
  const yw = spineYaw * w;

  if (Math.abs(r) > 1e-6) {
    const cR = Math.cos(r);
    const sR = Math.sin(r);
    const nx = px * cR - py * sR;
    const ny = px * sR + py * cR;
    px = nx;
    py = ny;
  }
  if (Math.abs(p) > 1e-6) {
    const cP = Math.cos(p);
    const sP = Math.sin(p);
    const ny = py * cP - pz * sP;
    const nz = py * sP + pz * cP;
    py = ny;
    pz = nz;
  }
  if (Math.abs(yw) > 1e-6) {
    const cY = Math.cos(yw);
    const sY = Math.sin(yw);
    const nx = px * cY + pz * sY;
    const nz = -px * sY + pz * cY;
    px = nx;
    pz = nz;
  }

  out[0] = px;
  out[1] = py - 90;
  out[2] = pz - 4;
}

export function invertSpineTransform3D(
  x: number,
  y: number,
  z: number,
  spineRoll: number,
  spinePitch: number,
  spineYaw: number,
  w: number,
  out: [number, number, number]
): void {
  if (w <= 1e-5 || (Math.abs(spineRoll) < 1e-6 && Math.abs(spinePitch) < 1e-6 && Math.abs(spineYaw) < 1e-6)) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return;
  }
  let px = x;
  let py = y + 90;
  let pz = z + 4;

  const r = spineRoll * w;
  const p = spinePitch * w;
  const yw = spineYaw * w;

  if (Math.abs(yw) > 1e-6) {
    const cY = Math.cos(yw);
    const sY = Math.sin(yw);
    const nx = px * cY - pz * sY;
    const nz = px * sY + pz * cY;
    px = nx;
    pz = nz;
  }
  if (Math.abs(p) > 1e-6) {
    const cP = Math.cos(p);
    const sP = Math.sin(p);
    const ny = py * cP + pz * sP;
    const nz = -py * sP + pz * cP;
    py = ny;
    pz = nz;
  }
  if (Math.abs(r) > 1e-6) {
    const cR = Math.cos(r);
    const sR = Math.sin(r);
    const nx = px * cR + py * sR;
    const ny = -px * sR + py * cR;
    px = nx;
    py = ny;
  }

  out[0] = px;
  out[1] = py - 90;
  out[2] = pz - 4;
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
  armWidth: 1,
  waist: 1,
  belly: 1,
  hips: 1,
  thighs: 1,
  calves: 1,
  chinHeight: 1,
  jawWidth: 1,
  cheekVolume: 1,
  eyeSize: 1,
  browArch: 1,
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

/**
 * Natural unhurried walking angular velocity (~4.2 rad/s ≈ 1.34 steps/sec),
 * replacing the old rushed 5.2 rad/s cadence with harmonic phase-delayed pendulum physics.
 */
export const WALK_OMEGA = 4.2;

export interface WalkTorsoKinematics {
  /** Lateral pelvic weight shift over the stance leg (cos(phase)) */
  pelvisX: number;
  /** Vertical double-harmonic gait bob */
  pelvisY: number;
  /** Thoracic spine roll, forward gait lean (pitch), and pelvis-chest contra-rotation (yaw) */
  spineRoll: number;
  spinePitch: number;
  spineYaw: number;
  /** Gaze-stabilizing counter-rotation of neck/head against thoracic spine */
  headYaw: number;
  headPitch: number;
  /** Phase-delayed pendulum arm, forearm (-0.35 rad) & wrist (-0.52 rad) angles */
  shoulderPos: number;
  shoulderNeg: number;
  shoulderZPos: number;
  shoulderZNeg: number;
  shoulderYPos: number;
  shoulderYNeg: number;
  elbowPos: number;
  elbowNeg: number;
  wristPos: number;
  wristNeg: number;
}

export function computeWalkTorsoKinematics(phase: number): WalkTorsoKinematics {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const s2 = Math.sin(phase * 2);
  const sLag = Math.sin(phase - 0.35);
  const sWrLag = Math.sin(phase - 0.52);

  return {
    pelvisX: c * 2.6,
    pelvisY: Math.abs(c) * 5.2 - 3.2 - Math.max(0, s2) * 0.55,
    spineRoll: -c * 0.036,
    spinePitch: 0.032 + s2 * 0.014,
    spineYaw: -s * 0.11,
    headYaw: s * 0.088,
    headPitch: -0.022 - s2 * 0.011,
    shoulderPos: -s * 0.29,
    shoulderNeg: s * 0.29,
    shoulderZPos: -0.028 + c * 0.016,
    shoulderZNeg: -0.028 - c * 0.016,
    shoulderYPos: -s * 0.052,
    shoulderYNeg: s * 0.052,
    elbowPos: -0.18 - Math.max(0, -sLag) * 0.32,
    elbowNeg: -0.18 - Math.max(0, sLag) * 0.32,
    wristPos: -sWrLag * 0.14,
    wristNeg: sWrLag * 0.14,
  };
}

export interface JumpKinematics {
  /** Normalized cycle progress 0..1 (2.0s full cycle at 1.0x speed) */
  u: number;
  /** Pelvis vertical offset in world units (-68 in deep squat .. +114 at high jump apex) */
  pelvisY: number;
  /** Torso forward pitch lean (rad) during squat & landing */
  torsoLean: number;
  /** Leg joint angles (rad) */
  angHip: number;
  angKnee: number;
  angAnkle: number;
  angToe: number;
  /** Arm swing angles (rad) */
  angShoulder: number;
  angElbow: number;
  angWrist: number;
  /** Muscle contraction intensities (0..1) */
  quadLoad: number;
  calfLoad: number;
  /** Cloth whole-garment slosh & waist-float dynamics */
  clothSlideY: number;
  clothWaistLiftY: number;
  clothBillowR: number;
  clothAirWave: number;
}

/**
 * Biomechanical 2-stage Countermovement High Jump (Agachamento de Impulso + Salto Alto com Hang-Time):
 * - Phase 1 (u = 0.00..0.28): Deep pre-jump squat (crouches down -68u with feet planted on floor,
 *   arms swing back to load momentum, shirt slides up slightly as torso descends)
 * - Phase 2 (u = 0.28..0.38): Explosive triple-extension push-off (ankles plantarflex, knees/hips
 *   extend, arms throw upward; shirt is pulled downward by G-force inertia against the magnetic tether)
 * - Phase 3 (u = 0.38..0.82): High parabolic flight (+114u apex) & hang-time -> free-fall descent
 *   (because the body is heavier than the light linen tank top, air drag floats the entire tank top
 *   upward along the torso, lifting the waist and hem well above the waistline like a real lightweight shirt!)
 * - Phase 4 (u = 0.82..1.00): Soft impact absorption squat & recovery to standing
 */
export const LIE_CHOREO_PERIOD = 3.2;
export const LIE2_CHOREO_PERIOD = 5.2;
export const ARM_T_PERIOD = 2.6;
export const CLAP_FRONT_PERIOD = 2.8;
export const ARMS_UP_PERIOD = 3.8;
export const HEART_HEAD_PERIOD = 3.2;
export const ARM_SEQ_PERIOD = 8.6;
export const STAFF_SPIN_PERIOD = 5.6;
export const JUMPING_JACK_PERIOD = 1.48;

export type ArmActionType =
  | 'armT'
  | 'clapFront'
  | 'armsUp'
  | 'heartHead'
  | 'armSeq'
  | 'staffSpin'
  | 'jumpingJack';

export function isArmAction(action: ActionType): action is ArmActionType {
  return (
    action === 'armT' ||
    action === 'clapFront' ||
    action === 'armsUp' ||
    action === 'heartHead' ||
    action === 'armSeq' ||
    action === 'staffSpin' ||
    action === 'jumpingJack'
  );
}

export function getActionCyclePeriod(action: ActionType): number {
  if (action === 'walk') return (Math.PI * 2) / WALK_OMEGA;
  if (action === 'jump') return (Math.PI * 2) / 4.2;
  if (action === 'lie') return LIE_CHOREO_PERIOD;
  if (action === 'lie2') return LIE2_CHOREO_PERIOD;
  if (action === 'armT') return ARM_T_PERIOD;
  if (action === 'clapFront') return CLAP_FRONT_PERIOD;
  if (action === 'armsUp') return ARMS_UP_PERIOD;
  if (action === 'heartHead') return HEART_HEAD_PERIOD;
  if (action === 'armSeq') return ARM_SEQ_PERIOD;
  if (action === 'staffSpin') return STAFF_SPIN_PERIOD;
  if (action === 'jumpingJack') return JUMPING_JACK_PERIOD;
  return 2.0; // jump2, idle, sit
}

export function getActionPhaseLabel(action: ActionType, u: number): string {
  const pct = clamp(u, 0, 1);
  if (action === 'jumpingJack') {
    if (pct < 0.13) return 'Impulso Fechado';
    if (pct < 0.34) return 'Salto Abrindo';
    if (pct < 0.57) return 'Palma no Topo';
    if (pct < 0.68) return 'Impulso Aberto';
    if (pct < 0.87) return 'Salto Fechando';
    return 'Pouso Fechado';
  }
  if (action === 'armT') {
    if (pct < 0.14) return 'Repouso';
    if (pct < 0.36) return 'Abrindo Braços';
    if (pct < 0.68) return 'Pose T · Escápula';
    if (pct < 0.90) return 'Retornando';
    return 'Repouso';
  }
  if (action === 'clapFront') {
    if (pct < 0.16) return 'Estendendo';
    if (pct < 0.38) return 'Abrindo Frente';
    if (pct < 0.66) return 'Palma Frente';
    if (pct < 0.88) return 'Retornando';
    return 'Repouso';
  }
  if (action === 'armsUp') {
    if (pct < 0.16) return 'Estendendo';
    if (pct < 0.40) return 'Subindo · Palma Cima';
    if (pct < 0.56) return 'Girando Palmas';
    if (pct < 0.78) return 'Palma no Alto';
    if (pct < 0.92) return 'Descendo';
    return 'Repouso';
  }
  if (action === 'heartHead') {
    if (pct < 0.22) return 'Trazendo à Frente';
    if (pct < 0.44) return 'Curvando Mãos';
    if (pct < 0.74) return 'Coração à Frente';
    if (pct < 0.92) return 'Retornando';
    return 'Repouso';
  }
  if (action === 'armSeq') {
    if (pct < 0.15) return 'Pegando Chapéu';
    if (pct < 0.29) return 'Trazendo à Frente';
    if (pct < 0.41) return 'Soltando · Flutuando';
    if (pct < 0.55) return 'Abrindo · Y';
    if (pct < 0.87) return 'Pose M (YMCA) · Dedos na Cabeça';
    if (pct < 0.97) return 'Recolocando Chapéu';
    return 'Repouso';
  }
  if (action === 'staffSpin') {
    if (pct < 0.16) return 'Empunhando Cajado';
    if (pct < 0.44) return 'Giro Arcano';
    if (pct < 0.72) return 'Conjuração Lunar';
    if (pct < 0.90) return 'Retornando Cajado';
    return 'Repouso';
  }
  if (action === 'lie') {
    if (pct < 0.03) return 'Em Pé';
    if (pct < 0.28) return 'Sentando';
    if (pct < 0.56) return 'Apoiando Mãos';
    if (pct < 0.86) return 'Reclinando';
    return 'Deitada';
  }
  if (action === 'lie2') {
    if (pct < 0.03) return 'Em Pé';
    if (pct < 0.19) return 'Passo Atrás';
    if (pct < 0.34) return 'Ajoelhando';
    if (pct < 0.50) return 'Apoiando Mão';
    if (pct < 0.64) return 'Sentando de Lado';
    if (pct < 0.78) return 'Apoiando Cotovelo';
    if (pct < 0.92) return 'Deitando no Chão';
    return 'Deitada no Chão';
  }
  if (action === 'jump2') {
    if (pct < 0.28) return 'Agachando';
    if (pct < 0.37) return 'Impulso';
    if (pct < 0.60) return 'No Alto';
    if (pct < 0.82) return 'Descendo';
    return 'Pouso';
  }
  if (action === 'jump') {
    if (pct < 0.25) return 'Subindo';
    if (pct < 0.50) return 'Descendo';
    return 'Impulso';
  }
  if (action === 'walk') {
    return pct < 0.5 ? 'Passo Direito' : 'Passo Esquerdo';
  }
  return 'Ciclo';
}

export interface LieKinematics {
  /** Normalized progress 0..1 from standing (0) -> sitting -> reclining -> lying supine (1) */
  u: number;
  /** Whole-body pitch around pelvis pivot (-115, 0): 0 when standing -> -PI/2 when lying flat */
  bodyPitch: number;
  /** Pelvis vertical translation: 0 when standing -> -150 when lying on floor */
  pelvisY: number;
  /** Pelvis horizontal Z shift during the sit-back transition */
  pelvisZ: number;
  /** Leg joint angles (rad) */
  angHip: number;
  angKnee: number;
  angAnkle: number;
  angToe: number;
  /** Arm joint angles (rad) */
  angShoulder: number;
  angElbow: number;
  angWrist: number;
  /** Muscle contraction intensities (0..1) */
  quadLoad: number;
  calfLoad: number;
  /** Lap flexion intensity (0..1) so the tank top hem lifts over bent thighs while sitting down */
  lapBend: number;
  /** Cloth slide & waist float during the lying choreography */
  clothSlideY: number;
  clothWaistLiftY: number;
  clothBillowR: number;
}

/**
 * Biomechanical 4-Stage Lying-Down Choreography (`Deitar`):
 * - Stage 1 (u = 0.00..0.28 — Sentando): From standing, she bends her knees and hips to lower her
 *   pelvis toward the floor while reaching her arms backward behind her hips to prepare support.
 * - Stage 2 (u = 0.28..0.56 — Apoiando Mãos): Her hips touch down onto the floor, her hands and
 *   bent elbows prop up her torso behind her back as she begins reclining (~35°..50°) with knees bent.
 * - Stage 3 (u = 0.56..0.86 — Reclinando e Estendendo as Pernas): She smoothly lowers her upper back,
 *   shoulders, and head all the way down to horizontal (-90°) while sliding her legs out straight
 *   along the floor and bringing her arms to rest alongside her torso.
 * - Stage 4 (u = 0.86..1.00 — Deitada Relaxada): She rests comfortably on her back with natural
 *   relaxed knees, feet, and arms while breathing alive.
 */
export function computeLieKinematics(t: number): LieKinematics {
  const u = clamp(t / LIE_CHOREO_PERIOD, 0, 1);

  // 1. Squat-to-sit lowering phase (0 -> 0.30) followed by supine recline (0.24 -> 0.84)
  const sitIn = smoothstep(0.0, 0.28, u);
  const reclineT = smoothstep(0.24, 0.84, u);
  const legExtendT = smoothstep(0.32, 0.86, u);
  const kneeExtendT = smoothstep(0.36, 0.88, u);

  // Subtle forward balance pitch (+0.10 rad) while squatting down before reclining to -PI/2
  const balanceForward = 0.10 * Math.sin(smoothstep(0.0, 0.30, u) * Math.PI) * (1 - reclineT);
  const bodyPitch = balanceForward - Math.PI * 0.5 * reclineT;

  // Pelvis lowers -116u during the squat-to-sit, then settles the remaining -34u to -150u as she reclines
  const pelvisY = -116 * smoothstep(0.0, 0.32, u) - 34 * smoothstep(0.28, 0.78, u);
  const pelvisZ = -14 * Math.sin(smoothstep(0.0, 0.78, u) * Math.PI);

  // Leg articulation: bends into a seated squat (angHip = -1.36, angKnee = +1.42, angAnkle = -0.45),
  // then smoothly unfolds along the floor as the torso reclines into a relaxed supine pose!
  const angHip = lerp(-1.36 * sitIn, -0.05, legExtendT);
  const angKnee = lerp(1.42 * sitIn, 0.12, kneeExtendT);
  const angAnkle = lerp(-0.45 * sitIn, 0.26, kneeExtendT);
  const angToe = lerp(0.24 * sitIn, -0.04, legExtendT);

  // Arm choreography: reaches backward behind hips (+0.50 rad) to support torso on hands/elbows,
  // bends elbows (-0.54 rad) while lowering upper back, then relaxes arms beside torso (-0.04 rad)
  const reachBack = smoothstep(0.04, 0.30, u) * (1 - smoothstep(0.54, 0.86, u));
  const elbowProp = smoothstep(0.20, 0.46, u) * (1 - smoothstep(0.56, 0.86, u));
  const restArm = smoothstep(0.62, 0.90, u);

  const angShoulder = 0.50 * reachBack - 0.04 * restArm;
  const angElbow = -0.22 * sitIn * (1 - elbowProp * 0.5) - 0.46 * elbowProp - 0.14 * restArm;
  const angWrist = -0.38 * reachBack + 0.05 * restArm;

  const quadLoad = clamp(sitIn * (1 - legExtendT * 0.85) * 0.82, 0, 1);
  const calfLoad = clamp(sitIn * (1 - kneeExtendT * 0.85) * 0.55, 0, 1);

  // Lap flexion factor so the front hem of the tank top lifts cleanly over the thighs while sitting down
  const lapBend = clamp(-angHip / 1.32, 0, 1);

  // Gentle tank top motion as she lowers and reclines onto her back
  const motionBell = Math.sin(smoothstep(0.05, 0.88, u) * Math.PI);
  const clothSlideY = 4.2 * motionBell + 2.4 * reclineT;
  const clothWaistLiftY = 5.5 * motionBell + 2.8 * reclineT;
  const clothBillowR = 3.6 * motionBell + 1.8 * reclineT;

  return {
    u,
    bodyPitch,
    pelvisY,
    pelvisZ,
    angHip,
    angKnee,
    angAnkle,
    angToe,
    angShoulder,
    angElbow,
    angWrist,
    quadLoad,
    calfLoad,
    lapBend,
    clothSlideY,
    clothWaistLiftY,
    clothBillowR,
  };
}

export interface Lie2Kinematics {
  u: number;
  bodyPitch: number;
  bodyYaw: number;
  bodyRoll: number;
  spinePitch: number;
  spineRoll: number;
  spineYaw: number;
  pelvisX: number;
  pelvisY: number;
  pelvisZ: number;
  headPitch: number;
  headYaw: number;
  // Left leg (+X)
  angHipL: number;
  angHipZL: number;
  angHipYL: number;
  angKneeL: number;
  angAnkleL: number;
  angToeL: number;
  // Right leg (-X)
  angHipR: number;
  angHipZR: number;
  angHipYR: number;
  angKneeR: number;
  angAnkleR: number;
  angToeR: number;
  // Left arm (+X)
  shoulderXL: number;
  shoulderYL: number;
  shoulderZL: number;
  armTwistL: number;
  elbowL: number;
  forearmTwistL: number;
  wristL: number;
  fingerCurlL: number;
  fingerSpreadL: number;
  // Right arm (-X)
  shoulderXR: number;
  shoulderYR: number;
  shoulderZR: number;
  armTwistR: number;
  elbowR: number;
  forearmTwistR: number;
  wristR: number;
  fingerCurlR: number;
  fingerSpreadR: number;
  handBlend: number;
  quadLoadL: number;
  calfLoadL: number;
  quadLoadR: number;
  calfLoadR: number;
  lapBend: number;
  clothSlideY: number;
  clothWaistLiftY: number;
  clothBillowR: number;
}

interface Lie2Keyframe {
  u: number;
  bodyPitch: number;
  bodyYaw: number;
  bodyRoll: number;
  spinePitch: number;
  spineRoll: number;
  spineYaw: number;
  pelvisX: number;
  pelvisZ: number;
  headPitch: number;
  headYaw: number;
  angHipL: number;
  angHipZL: number;
  angHipYL: number;
  angKneeL: number;
  angAnkleL: number;
  angToeL: number;
  angHipR: number;
  angHipZR: number;
  angHipYR: number;
  angKneeR: number;
  angAnkleR: number;
  angToeR: number;
  shoulderXL: number;
  shoulderYL: number;
  shoulderZL: number;
  armTwistL: number;
  elbowL: number;
  forearmTwistL: number;
  wristL: number;
  fingerCurlL: number;
  fingerSpreadL: number;
  shoulderXR: number;
  shoulderYR: number;
  shoulderZR: number;
  armTwistR: number;
  elbowR: number;
  forearmTwistR: number;
  wristR: number;
  fingerCurlR: number;
  fingerSpreadR: number;
  handBlend: number;
}

/**
 * 8 biomechanically verified keyframes for Deitar 2 (No Chão, Y_FLOOR = -412.0):
 *  0.00 Em Pé -> 0.14 Passo Atrás (controlled crouch + right foot step back on ball/toes) ->
 *  0.28 Ajoelhando (half-kneel: right knee & toes on floor, left foot planted forward) ->
 *  0.44 Apoiando Mão (torso leans sideways/forward, RIGHT PALM plants flat on floor while right knee stays grounded!) ->
 *  0.58 Sentando de Lado (right hip/glute touches down on floor beside right leg, propped by right arm) ->
 *  0.72 Apoiando Cotovelo (right elbow/forearm bends onto floor while legs begin sliding forward) ->
 *  0.87 Deitando no Chão (shoulders/back settle onto floor, chin softly tucked) ->
 *  1.00 Deitada no Chão (quiet supine rest on floor, relaxed turnout, soft arms & hands)
 */
const LIE2_KEYFRAMES: readonly Lie2Keyframe[] = [
  {
    // KF0: Em Pé
    u: 0.0,
    bodyPitch: 0.0,
    bodyYaw: 0.0,
    bodyRoll: 0.0,
    spinePitch: 0.0,
    spineRoll: 0.0,
    spineYaw: 0.0,
    pelvisX: 0.0,
    pelvisZ: 0.0,
    headPitch: 0.0,
    headYaw: 0.0,
    angHipL: 0.0,
    angHipZL: 0.0,
    angHipYL: 0.0,
    angKneeL: 0.0,
    angAnkleL: 0.0,
    angToeL: 0.0,
    angHipR: 0.0,
    angHipZR: 0.0,
    angHipYR: 0.0,
    angKneeR: 0.0,
    angAnkleR: 0.0,
    angToeR: 0.0,
    shoulderXL: 0.0,
    shoulderYL: 0.0,
    shoulderZL: 0.0,
    armTwistL: 0.0,
    elbowL: 0.0,
    forearmTwistL: 0.0,
    wristL: 0.0,
    fingerCurlL: 0.24,
    fingerSpreadL: 0.16,
    shoulderXR: 0.0,
    shoulderYR: 0.0,
    shoulderZR: 0.0,
    armTwistR: 0.0,
    elbowR: 0.0,
    forearmTwistR: 0.0,
    wristR: 0.0,
    fingerCurlR: 0.24,
    fingerSpreadR: 0.16,
    handBlend: 0.0,
  },
  {
    // KF1: Passo Atrás (controlled crouch + right foot step back on ball/toes)
    u: 0.14,
    bodyPitch: 0.08,
    bodyYaw: -0.06,
    bodyRoll: 0.02,
    spinePitch: 0.18,
    spineRoll: 0.02,
    spineYaw: -0.06,
    pelvisX: 2.0,
    pelvisZ: -4.0,
    headPitch: 0.1,
    headYaw: -0.06,
    angHipL: -0.68,
    angHipZL: 0.06,
    angHipYL: 0.06,
    angKneeL: 0.72,
    angAnkleL: -0.1,
    angToeL: 0.04,
    angHipR: 0.18,
    angHipZR: 0.05,
    angHipYR: -0.04,
    angKneeR: 0.48,
    angAnkleR: 0.06,
    angToeR: -0.30,
    shoulderXL: -0.26,
    shoulderYL: 0.14,
    shoulderZL: -0.32,
    armTwistL: 0.15,
    elbowL: 0.22,
    forearmTwistL: 0.0,
    wristL: 0.04,
    fingerCurlL: 0.22,
    fingerSpreadL: 0.18,
    shoulderXR: 0.08,
    shoulderYR: -0.08,
    shoulderZR: -0.3,
    armTwistR: -0.12,
    elbowR: 0.16,
    forearmTwistR: 0.0,
    wristR: -0.08,
    fingerCurlR: 0.18,
    fingerSpreadR: 0.2,
    handBlend: 0.4,
  },
  {
    // KF2: Ajoelhando (right knee & curled toes grounded on floor, left foot planted flat in front)
    u: 0.28,
    bodyPitch: 0.04,
    bodyYaw: -0.14,
    bodyRoll: 0.08,
    spinePitch: 0.24,
    spineRoll: 0.12,
    spineYaw: -0.14,
    pelvisX: -2.0,
    pelvisZ: -8.0,
    headPitch: 0.18,
    headYaw: -0.16,
    angHipL: -1.68,
    angHipZL: 0.12,
    angHipYL: 0.1,
    angKneeL: 1.64,
    angAnkleL: -0.08,
    angToeL: 0.04,
    angHipR: 0.08,
    angHipZR: 0.08,
    angHipYR: -0.06,
    angKneeR: 1.49,
    angAnkleR: 0.04,
    angToeR: -0.52,
    shoulderXL: -0.44,
    shoulderYL: 0.28,
    shoulderZL: -0.38,
    armTwistL: 0.25,
    elbowL: 0.45,
    forearmTwistL: 0.2,
    wristL: 0.08,
    fingerCurlL: 0.24,
    fingerSpreadL: 0.18,
    shoulderXR: -0.06,
    shoulderYR: -0.1,
    shoulderZR: -0.3,
    armTwistR: -0.35,
    elbowR: -0.05,
    forearmTwistR: 0.25,
    wristR: -0.42,
    fingerCurlR: 0.1,
    fingerSpreadR: 0.28,
    handBlend: 0.85,
  },
  {
    // KF3: Apoiando a Mão no Chão (leans forward & sideways, planting RIGHT PALM flat on floor beside right knee!)
    u: 0.43,
    bodyPitch: 0.22,
    bodyYaw: -0.2,
    bodyRoll: 0.56,
    spinePitch: 0.42,
    spineRoll: 0.34,
    spineYaw: -0.18,
    pelvisX: -8.0,
    pelvisZ: -10.0,
    headPitch: 0.16,
    headYaw: -0.2,
    angHipL: -1.8,
    angHipZL: 0.2,
    angHipYL: 0.14,
    angKneeL: 1.7,
    angAnkleL: -0.04,
    angToeL: 0.04,
    angHipR: -0.68,
    angHipZR: -0.42,
    angHipYR: -0.16,
    angKneeR: 1.88,
    angAnkleR: 0.06,
    angToeR: -0.04,
    shoulderXL: -0.38,
    shoulderYL: 0.22,
    shoulderZL: -0.3,
    armTwistL: 0.2,
    elbowL: 0.52,
    forearmTwistL: 0.15,
    wristL: 0.06,
    fingerCurlL: 0.22,
    fingerSpreadL: 0.18,
    shoulderXR: -0.44,
    shoulderYR: -0.12,
    shoulderZR: -0.04,
    armTwistR: -0.6,
    elbowR: 0.04,
    forearmTwistR: 0.35,
    wristR: -1.18,
    fingerCurlR: 0.02,
    fingerSpreadR: 0.36,
    handBlend: 1.0,
  },
  {
    // KF4: Sentando de Lado no Chão (lowers right hip & folded leg onto floor while supported by right palm)
    u: 0.58,
    bodyPitch: -0.26,
    bodyYaw: -0.24,
    bodyRoll: 0.54,
    spinePitch: 0.18,
    spineRoll: 0.36,
    spineYaw: -0.16,
    pelvisX: -14.0,
    pelvisZ: -12.0,
    headPitch: 0.18,
    headYaw: -0.16,
    angHipL: -1.62,
    angHipZL: 0.28,
    angHipYL: 0.16,
    angKneeL: 1.3,
    angAnkleL: 0.08,
    angToeL: 0.02,
    angHipR: -1.36,
    angHipZR: -0.82,
    angHipYR: -0.22,
    angKneeR: 1.44,
    angAnkleR: 0.08,
    angToeR: -0.02,
    shoulderXL: -0.18,
    shoulderYL: 0.14,
    shoulderZL: -0.28,
    armTwistL: 0.15,
    elbowL: 0.38,
    forearmTwistL: 0.1,
    wristL: 0.04,
    fingerCurlL: 0.24,
    fingerSpreadL: 0.16,
    shoulderXR: 0.32,
    shoulderYR: -0.16,
    shoulderZR: 0.96,
    armTwistR: -0.35,
    elbowR: 0.28,
    forearmTwistR: 0.35,
    wristR: -1.08,
    fingerCurlR: 0.04,
    fingerSpreadR: 0.32,
    handBlend: 1.0,
  },
  {
    // KF5: Apoiando Cotovelo (right elbow & forearm settle onto floor while legs extend forward)
    u: 0.72,
    bodyPitch: -0.86,
    bodyYaw: -0.14,
    bodyRoll: 0.18,
    spinePitch: 0.14,
    spineRoll: 0.14,
    spineYaw: -0.06,
    pelvisX: -6.0,
    pelvisZ: -6.0,
    headPitch: 0.26,
    headYaw: -0.08,
    angHipL: -0.94,
    angHipZL: 0.16,
    angHipYL: 0.12,
    angKneeL: 0.42,
    angAnkleL: 0.18,
    angToeL: 0.0,
    angHipR: -0.86,
    angHipZR: -0.18,
    angHipYR: -0.12,
    angKneeR: 0.12,
    angAnkleR: 0.18,
    angToeR: -0.02,
    shoulderXL: 0.08,
    shoulderYL: 0.05,
    shoulderZL: -0.36,
    armTwistL: 0.1,
    elbowL: 0.42,
    forearmTwistL: 0.05,
    wristL: 0.04,
    fingerCurlL: 0.26,
    fingerSpreadL: 0.16,
    shoulderXR: 0.6,
    shoulderYR: -0.15,
    shoulderZR: -0.2,
    armTwistR: -0.28,
    elbowR: 0.88,
    forearmTwistR: 0.38,
    wristR: -0.16,
    fingerCurlR: 0.16,
    fingerSpreadR: 0.2,
    handBlend: 0.9,
  },
  {
    // KF6: Deitando no Chão (shoulders/upper back settle onto floor, chin softly tucked)
    u: 0.87,
    bodyPitch: -1.5,
    bodyYaw: -0.03,
    bodyRoll: 0.03,
    spinePitch: 0.04,
    spineRoll: 0.02,
    spineYaw: 0.0,
    pelvisX: 0.0,
    pelvisZ: 0.0,
    headPitch: 0.1,
    headYaw: 0.06,
    angHipL: -0.1,
    angHipZL: 0.07,
    angHipYL: 0.11,
    angKneeL: 0.14,
    angAnkleL: 0.2,
    angToeL: -0.02,
    angHipR: -0.06,
    angHipZR: 0.05,
    angHipYR: -0.09,
    angKneeR: 0.08,
    angAnkleR: 0.2,
    angToeR: -0.02,
    shoulderXL: -0.03,
    shoulderYL: 0.0,
    shoulderZL: -0.42,
    armTwistL: 0.05,
    elbowL: 0.1,
    forearmTwistL: 0.0,
    wristL: 0.05,
    fingerCurlL: 0.26,
    fingerSpreadL: 0.14,
    shoulderXR: -0.02,
    shoulderYR: 0.0,
    shoulderZR: -0.38,
    armTwistR: -0.08,
    elbowR: 0.18,
    forearmTwistR: 0.05,
    wristR: 0.06,
    fingerCurlR: 0.26,
    fingerSpreadR: 0.14,
    handBlend: 0.65,
  },
  {
    // KF7: Deitada no Chão (relaxed flat supine rest flush on floor)
    u: 1.0,
    bodyPitch: -Math.PI * 0.5,
    bodyYaw: 0.0,
    bodyRoll: 0.0,
    spinePitch: 0.0,
    spineRoll: 0.0,
    spineYaw: 0.0,
    pelvisX: 0.0,
    pelvisZ: 0.0,
    headPitch: 0.0,
    headYaw: 0.09,
    angHipL: -0.04,
    angHipZL: 0.06,
    angHipYL: 0.12,
    angKneeL: 0.08,
    angAnkleL: 0.22,
    angToeL: -0.02,
    angHipR: -0.02,
    angHipZR: 0.05,
    angHipYR: -0.1,
    angKneeR: 0.06,
    angAnkleR: 0.22,
    angToeR: -0.02,
    shoulderXL: -0.03,
    shoulderYL: 0.0,
    shoulderZL: -0.44,
    armTwistL: 0.04,
    elbowL: 0.06,
    forearmTwistL: 0.0,
    wristL: 0.05,
    fingerCurlL: 0.28,
    fingerSpreadL: 0.14,
    shoulderXR: -0.02,
    shoulderYR: 0.0,
    shoulderZR: -0.4,
    armTwistR: -0.04,
    elbowR: 0.04,
    forearmTwistR: 0.0,
    wristR: 0.06,
    fingerCurlR: 0.28,
    fingerSpreadR: 0.14,
    handBlend: 0.55,
  },
];

/**
 * Monotone Fritsch-Carlson cubic Hermite interpolation across keyframes (C1-smooth, zero overshoot!).
 */
function sampleLie2Track(u: number, key: keyof Omit<Lie2Keyframe, 'u'>): number {
  const kfs = LIE2_KEYFRAMES;
  const n = kfs.length;
  if (u <= kfs[0].u) return kfs[0][key];
  if (u >= kfs[n - 1].u) return kfs[n - 1][key];

  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (u >= kfs[i].u && u <= kfs[i + 1].u) {
      seg = i;
      break;
    }
  }

  const h = kfs[seg + 1].u - kfs[seg].u;
  const s = (u - kfs[seg].u) / h;

  const slope = (i: number) => (kfs[i + 1][key] - kfs[i][key]) / (kfs[i + 1].u - kfs[i].u);
  const dSeg = slope(seg);

  let m0 = 0;
  if (seg > 0) {
    const dPrev = slope(seg - 1);
    if (dPrev * dSeg > 0) {
      m0 = (2 * dPrev * dSeg) / (dPrev + dSeg);
    }
  }
  let m1 = 0;
  if (seg + 1 < n - 1) {
    const dNext = slope(seg + 1);
    if (dSeg * dNext > 0) {
      m1 = (2 * dSeg * dNext) / (dSeg + dNext);
    }
  }

  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return h00 * kfs[seg][key] + h10 * h * m0 + h01 * kfs[seg + 1][key] + h11 * h * m1;
}

const _probePt: [number, number, number] = [0, 0, 0];

/**
 * Analytical forward-kinematics probe for one leg landmark (knee, foot, or toe tip) in local body space.
 */
function evalLegContactLandmark(
  px: number,
  py: number,
  pz: number,
  sideSign: 1 | -1,
  part: 'knee' | 'foot' | 'toe',
  angHip: number,
  angHipZ: number,
  angHipY: number,
  angKnee: number,
  angAnkle: number,
  angToe: number,
  out: [number, number, number]
): void {
  const hipX = sideSign * 28;
  const hipY = -102;
  const hipZ = -6;
  const kneeY = -229.1;
  const kneeZ = -9.5;
  const ankleY = -377.3;
  const ankleZ = -21.9;
  const toeBallY = -406;
  const toeBallZ = 16.5 - clamp(Math.abs(px) - 28, 0, 26) * 0.28;

  let ry = py;
  let rz = pz;
  if (part === 'toe') {
    const [yt, zt] = rotAroundPivotX(ry, rz, toeBallY, toeBallZ, angToe);
    ry = yt;
    rz = zt;
  }
  if (part === 'foot' || part === 'toe') {
    const [ya, za] = rotAroundPivotX(ry, rz, ankleY, ankleZ, angAnkle);
    const [yk, zk] = rotAroundPivotX(ya, za, kneeY, kneeZ, angKnee);
    const [yh, zh] = rotAroundPivotX(yk, zk, hipY, hipZ, angHip);
    ry = yh;
    rz = zh;
  } else {
    const [yh, zh] = rotAroundPivotX(ry, rz, hipY, hipZ, angHip);
    ry = yh;
    rz = zh;
  }

  let dx = px - hipX;
  let dy = ry - hipY;
  let dz = rz - hipZ;
  if (Math.abs(angHipY) > 1e-5) {
    const cy = Math.cos(angHipY);
    const sy = Math.sin(angHipY);
    const nx = dx * cy + dz * sy;
    const nz = -dx * sy + dz * cy;
    dx = nx;
    dz = nz;
  }
  if (Math.abs(angHipZ) > 1e-5) {
    const az = sideSign * angHipZ;
    const cz = Math.cos(az);
    const sz = Math.sin(az);
    const nx = dx * cz - dy * sz;
    const ny = dx * sz + dy * cz;
    dx = nx;
    dy = ny;
  }
  out[0] = hipX + dx;
  out[1] = hipY + dy;
  out[2] = hipZ + dz;
}

// Reference right-arm (-X) anatomical pivots & axes for exact analytical palm/elbow floor contact
const R_ARM_SHOULDER: Vec3 = [-64.221, 44.0, -18.345];
const R_ARM_ELBOW: Vec3 = [-110.153, -20.582, -17.663];
const R_ARM_WRIST: Vec3 = [-149.33, -70.701, 2.742];
const R_ARM_PALM: Vec3 = [-161.761, -91.8, 15.815];
const R_ARM_FINGERTIP: Vec3 = [-189.1, -118.7, 9.5];
const R_ARM_AXIS: Vec3 = [-0.57956, -0.81489, 0.0086];
const R_ARM_ELBOW_AXIS: Vec3 = [-0.8072, 0.57258, -0.14343];
const R_ARM_FOREARM_AXIS: Vec3 = [-0.58642, -0.75021, 0.30544];
const R_ARM_WRIST_AXIS: Vec3 = [0.05773, 0.0943, 0.99387];

function evalRightArmLandmark(
  pt: Vec3,
  isPalm: boolean,
  shoulderX: number,
  shoulderY: number,
  shoulderZ: number,
  armTwist: number,
  elbowAng: number,
  forearmTwist: number,
  wristAng: number,
  out: [number, number, number]
): void {
  out[0] = pt[0];
  out[1] = pt[1];
  out[2] = pt[2];

  if (isPalm) {
    rotAroundAxisInPlace(out[0], out[1], out[2], R_ARM_WRIST, R_ARM_WRIST_AXIS, wristAng, out);
    rotAroundAxisInPlace(out[0], out[1], out[2], R_ARM_ELBOW, R_ARM_FOREARM_AXIS, -forearmTwist, out);
    rotAroundAxisInPlace(out[0], out[1], out[2], R_ARM_ELBOW, R_ARM_ELBOW_AXIS, elbowAng, out);
  }
  rotAroundAxisInPlace(out[0], out[1], out[2], R_ARM_SHOULDER, R_ARM_AXIS, -armTwist, out);

  if (Math.abs(shoulderZ) > 1e-5) {
    const az = -shoulderZ;
    const cz = Math.cos(az);
    const sz = Math.sin(az);
    const dx = out[0] - R_ARM_SHOULDER[0];
    const dy = out[1] - R_ARM_SHOULDER[1];
    out[0] = R_ARM_SHOULDER[0] + dx * cz - dy * sz;
    out[1] = R_ARM_SHOULDER[1] + dx * sz + dy * cz;
  }
  if (Math.abs(shoulderX) > 1e-5) {
    const [ny, nz] = rotAroundPivotX(out[1], out[2], R_ARM_SHOULDER[1], R_ARM_SHOULDER[2], shoulderX);
    out[1] = ny;
    out[2] = nz;
  }
  if (Math.abs(shoulderY) > 1e-5) {
    const ay = -shoulderY;
    const cy = Math.cos(ay);
    const sy = Math.sin(ay);
    const dx = out[0] - R_ARM_SHOULDER[0];
    const dz = out[2] - R_ARM_SHOULDER[2];
    out[0] = R_ARM_SHOULDER[0] + dx * cy + dz * sy;
    out[2] = R_ARM_SHOULDER[2] - dx * sy + dz * cy;
  }
}

const FLOOR_PLANE_Y = -412.0;

/**
 * Computes Deitar 2 (No Chão) natural asymmetric floor choreography with spine bend, 3-DOF arms,
 * and automatic exact floor-contact height solving across feet, knees, hips, right palm/elbow, back, and occiput.
 */
export function computeLie2Kinematics(t: number): Lie2Kinematics {
  const u = clamp(t / LIE2_CHOREO_PERIOD, 0, 1);

  const bodyPitch = sampleLie2Track(u, 'bodyPitch');
  const bodyYaw = sampleLie2Track(u, 'bodyYaw');
  const bodyRoll = sampleLie2Track(u, 'bodyRoll');
  const spinePitch = sampleLie2Track(u, 'spinePitch');
  const spineRoll = sampleLie2Track(u, 'spineRoll');
  const spineYaw = sampleLie2Track(u, 'spineYaw');
  const pelvisX = sampleLie2Track(u, 'pelvisX');
  const pelvisZ = sampleLie2Track(u, 'pelvisZ');
  const headPitch = sampleLie2Track(u, 'headPitch');
  const headYaw = sampleLie2Track(u, 'headYaw');

  const angHipL = sampleLie2Track(u, 'angHipL');
  const angHipZL = sampleLie2Track(u, 'angHipZL');
  const angHipYL = sampleLie2Track(u, 'angHipYL');
  const angKneeL = sampleLie2Track(u, 'angKneeL');
  const angAnkleL = sampleLie2Track(u, 'angAnkleL');
  const angToeL = sampleLie2Track(u, 'angToeL');

  const angHipR = sampleLie2Track(u, 'angHipR');
  const angHipZR = sampleLie2Track(u, 'angHipZR');
  const angHipYR = sampleLie2Track(u, 'angHipYR');
  const angKneeR = sampleLie2Track(u, 'angKneeR');
  const angAnkleR = sampleLie2Track(u, 'angAnkleR');
  const angToeR = sampleLie2Track(u, 'angToeR');

  const shoulderXL = sampleLie2Track(u, 'shoulderXL');
  const shoulderYL = sampleLie2Track(u, 'shoulderYL');
  const shoulderZL = sampleLie2Track(u, 'shoulderZL');
  const armTwistL = sampleLie2Track(u, 'armTwistL');
  const elbowL = sampleLie2Track(u, 'elbowL');
  const forearmTwistL = sampleLie2Track(u, 'forearmTwistL');
  const wristL = sampleLie2Track(u, 'wristL');
  const fingerCurlL = sampleLie2Track(u, 'fingerCurlL');
  const fingerSpreadL = sampleLie2Track(u, 'fingerSpreadL');

  const shoulderXR = sampleLie2Track(u, 'shoulderXR');
  const shoulderYR = sampleLie2Track(u, 'shoulderYR');
  const shoulderZR = sampleLie2Track(u, 'shoulderZR');
  const armTwistR = sampleLie2Track(u, 'armTwistR');
  const elbowR = sampleLie2Track(u, 'elbowR');
  const forearmTwistR = sampleLie2Track(u, 'forearmTwistR');
  const wristR = sampleLie2Track(u, 'wristR');
  const fingerCurlR = sampleLie2Track(u, 'fingerCurlR');
  const fingerSpreadR = sampleLie2Track(u, 'fingerSpreadR');
  const handBlend = sampleLie2Track(u, 'handBlend');

  // Exact analytical floor-contact solver: compute world Y of supporting body landmarks
  // with ty=0, then shift pelvisY so the lowest supporting surface sits flush on Y_FLOOR = -412.0!
  let minY = 1e9;
  const probeLeg = (lx: number, ly: number, lz: number, pad = 0) => {
    applyPelvisTransform3D(lx, ly, lz, bodyRoll, bodyPitch, bodyYaw, pelvisX, 0, pelvisZ, _probePt);
    const yPad = _probePt[1] - pad;
    if (yPad < minY) minY = yPad;
  };
  const probeTorso = (lx: number, ly: number, lz: number, pad = 0) => {
    const sw = smoothstep(-96, 16, ly);
    applySpineTransform3D(lx, ly, lz, spineRoll, spinePitch, spineYaw, sw, _probePt);
    applyPelvisTransform3D(
      _probePt[0],
      _probePt[1],
      _probePt[2],
      bodyRoll,
      bodyPitch,
      bodyYaw,
      pelvisX,
      0,
      pelvisZ,
      _probePt
    );
    const yPad = _probePt[1] - pad;
    if (yPad < minY) minY = yPad;
  };

  // Left foot heel, sole, ball, outer edge & big toe tip
  evalLegContactLandmark(32.5, -403.9, -40.7, 1, 'foot', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(30, -412, -22, 1, 'foot', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(54.7, -408.0, 20.9, 1, 'foot', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(30, -412, 16.5, 1, 'foot', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(34.8, -406.1, 38.3, 1, 'toe', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);

  // Right foot heel, sole, ball, outer edge & big toe tip
  evalLegContactLandmark(-32.5, -403.9, -40.7, -1, 'foot', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(-30, -412, -22, -1, 'foot', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(-54.7, -408.0, 20.9, -1, 'foot', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(-30, -412, 16.5, -1, 'foot', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(-34.8, -406.1, 38.3, -1, 'toe', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2]);

  // Left & Right knees (kneecap radius ~16u)
  evalLegContactLandmark(28, -229.1, 8, 1, 'knee', angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, angToeL, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2], 16);
  evalLegContactLandmark(-28, -229.1, 8, -1, 'knee', angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, angToeR, _probePt);
  probeLeg(_probePt[0], _probePt[1], _probePt[2], 16);

  // Right outer thigh/hip cushion, glutes, lumbar/mid-back, upper back & occiput
  probeTorso(-36.7, -112.4, -36.9, 1.5);
  probeTorso(-32, -108, -16, 12);
  probeTorso(-14, -91.6, -44.8, 0.5);
  probeTorso(14, -91.6, -44.8, 0.5);
  probeTorso(0, -12, -30, 0.5);
  probeTorso(-20.1, 45.2, -37.8, 0.5);
  probeTorso(20.1, 45.2, -37.8, 0.5);
  probeTorso(0, 151.4, -41.0, 0.5);

  // Right supporting palm, fingertip & elbow (so hand & elbow plant solidly on floor without penetrating!)
  evalRightArmLandmark(
    R_ARM_PALM,
    true,
    shoulderXR,
    shoulderYR,
    shoulderZR,
    armTwistR,
    elbowR,
    forearmTwistR,
    wristR,
    _probePt
  );
  probeTorso(_probePt[0], _probePt[1], _probePt[2], 4.0);
  evalRightArmLandmark(
    R_ARM_FINGERTIP,
    true,
    shoulderXR,
    shoulderYR,
    shoulderZR,
    armTwistR,
    elbowR,
    forearmTwistR,
    wristR,
    _probePt
  );
  probeTorso(_probePt[0], _probePt[1], _probePt[2], 1.0);
  evalRightArmLandmark(
    R_ARM_ELBOW,
    false,
    shoulderXR,
    shoulderYR,
    shoulderZR,
    armTwistR,
    elbowR,
    forearmTwistR,
    wristR,
    _probePt
  );
  probeTorso(_probePt[0], _probePt[1], _probePt[2], 9.0);

  const pelvisY = FLOOR_PLANE_Y - minY;

  const quadLoadL = clamp(Math.max(0, -angHipL) * 0.45 * (1 - smoothstep(0.68, 0.94, u)), 0, 1);
  const calfLoadL = clamp(Math.abs(angAnkleL) * 0.8 * (1 - smoothstep(0.68, 0.94, u)), 0, 1);
  const quadLoadR = clamp(Math.max(0, angKneeR - 0.3) * 0.42 * (1 - smoothstep(0.60, 0.90, u)), 0, 1);
  const calfLoadR = clamp(Math.abs(angAnkleR) * 0.75 * (1 - smoothstep(0.60, 0.90, u)), 0, 1);

  const maxHipFlex = Math.max(0, -angHipL, -angHipR);
  const lapBend = clamp(maxHipFlex / 1.42, 0, 1);

  const reclineFactor = clamp(-bodyPitch / (Math.PI * 0.5), 0, 1);
  const motionBell = Math.sin(smoothstep(0.04, 0.88, u) * Math.PI);
  const clothSlideY = 3.8 * motionBell + 2.2 * reclineFactor;
  const clothWaistLiftY = 4.8 * motionBell + 2.6 * reclineFactor;
  const clothBillowR = 3.2 * motionBell + 1.6 * reclineFactor;

  return {
    u,
    bodyPitch,
    bodyYaw,
    bodyRoll,
    spinePitch,
    spineRoll,
    spineYaw,
    pelvisX,
    pelvisY,
    pelvisZ,
    headPitch,
    headYaw,
    angHipL,
    angHipZL,
    angHipYL,
    angKneeL,
    angAnkleL,
    angToeL,
    angHipR,
    angHipZR,
    angHipYR,
    angKneeR,
    angAnkleR,
    angToeR,
    shoulderXL,
    shoulderYL,
    shoulderZL,
    armTwistL,
    elbowL,
    forearmTwistL,
    wristL,
    fingerCurlL,
    fingerSpreadL,
    shoulderXR,
    shoulderYR,
    shoulderZR,
    armTwistR,
    elbowR,
    forearmTwistR,
    wristR,
    fingerCurlR,
    fingerSpreadR,
    handBlend,
    quadLoadL,
    calfLoadL,
    quadLoadR,
    calfLoadR,
    lapBend,
    clothSlideY,
    clothWaistLiftY,
    clothBillowR,
  };
}

/**
 * Computes jump kinematics for:
 * - `'jump'` (Pular 1 — Primeiro Pulo Rítmico): Continuous rhythmic bounce with phase-lagged
 *   lightweight tank top displacement (shirt detaches slightly, slides within the magnetic tether,
 *   and lifts above the waistline on descent).
 * - `'jump2'` (Pular 2 — Segundo Pulo com Agachamento + Salto Alto):
 *   - Phase 1 (u = 0.00..0.28): Deep pre-jump squat with feet planted on the floor & arms loading back
 *   - Phase 2 (u = 0.28..0.37): Explosive triple-extension launch
 *   - Phase 3 (u = 0.37..0.82): High parabolic flight (+114u apex) with extended hang-time & free-fall
 *     descent where the lightweight shirt stays up longer and lifts higher above the waistline
 *   - Phase 4 (u = 0.82..1.00): Soft impact-absorption squat & recovery
 */
export function computeJumpKinematics(
  t: number,
  mode: 'jump' | 'jump2' = 'jump2'
): JumpKinematics {
  if (mode === 'jump') {
    const period = (Math.PI * 2) / 4.2;
    const u = ((t / period) % 1 + 1) % 1;
    const jumpArg = u * Math.PI * 2;
    const jumpSin = Math.sin(jumpArg);
    const jumpCos = Math.cos(jumpArg);
    const jumpPhase = Math.max(0, jumpSin);
    const groundCrouch = Math.max(0, -jumpSin);

    // Continuous rhythmic jump (+68u apex, -18u light rebound crouch)
    const pelvisY = jumpPhase * 68 - groundCrouch * 18;
    const angHip = -0.34 * jumpPhase - 0.28 * groundCrouch;
    const angKnee = 0.64 * jumpPhase + 0.54 * groundCrouch;
    const angAnkle = 0.30 * jumpPhase - 0.24 * groundCrouch;
    const angToe = 0.16 * jumpPhase + 0.18 * groundCrouch;

    const angShoulder = -0.44 * jumpPhase + 0.14 * groundCrouch;
    const angElbow = -0.32 - 0.22 * jumpPhase;
    const angWrist = 0.18 * jumpPhase;

    // Phase-lagged lightweight shirt displacement (lags down on launch, floats up above the waist on descent!)
    const descendFloat = smoothstep(0.15, 0.48, u) * smoothstep(0.68, 0.45, u);
    const lagWave = Math.sin(jumpArg - 0.58);
    const clothSlideY = clamp(lagWave * 9.5 + descendFloat * 6.5 - jumpCos * 3.5, -7.5, 13.5);
    const clothWaistLiftY = clamp(
      Math.max(0, lagWave) * 12.5 + descendFloat * 9.5 - Math.max(0, jumpCos) * 3.5,
      -4.5,
      20.0
    );
    const clothBillowR = 3.2 + Math.max(0, lagWave) * 7.5 + descendFloat * 5.5;

    return {
      u,
      pelvisY,
      torsoLean: 0,
      angHip,
      angKnee,
      angAnkle,
      angToe,
      angShoulder,
      angElbow,
      angWrist,
      quadLoad: clamp(0.45 * jumpPhase + 0.65 * groundCrouch, 0, 1),
      calfLoad: clamp(0.65 * jumpPhase + 0.45 * groundCrouch, 0, 1),
      clothSlideY,
      clothWaistLiftY,
      clothBillowR,
      clothAirWave: jumpArg,
    };
  }

  const period = 2.0; // 2.0s cycle: ~0.56s squat anticipation + ~1.10s high flight + ~0.34s landing recovery
  const u = ((t / period) % 1 + 1) % 1;

  let crouch = 0;
  let pushExt = 0;
  let airH = 0;
  let airTuck = 0;
  let clothSlideY = 0;
  let clothWaistLiftY = 0;
  let clothBillowR = 0;

  if (u < 0.28) {
    // 1. Pre-jump anticipation squat (feet stay planted on ground!)
    const s = u / 0.28;
    crouch = Math.sin(s * Math.PI * 0.5);
    crouch = crouch * crouch * (3 - 2 * crouch);
    // As she drops into the squat, the light shirt trails slightly upward (+5.5u)
    clothSlideY = Math.sin(s * Math.PI) * 5.5;
    clothWaistLiftY = Math.sin(s * Math.PI) * 5.0;
    clothBillowR = Math.sin(s * Math.PI) * 3.8;
  } else if (u < 0.37) {
    // 2. Explosive upward launch from deep squat to takeoff
    const s = (u - 0.28) / 0.09;
    const ease = s * s * (3 - 2 * s);
    crouch = 1 - ease;
    pushExt = Math.sin(s * Math.PI);
    airH = Math.pow(s, 1.7) * 26;
    // Strong upward acceleration pulls the shirt DOWN to its lower magnetic stop (-7.8u)
    clothSlideY = lerp(2.5, -7.8, Math.sin(s * Math.PI * 0.5));
    clothWaistLiftY = -3.8 * Math.sin(s * Math.PI);
    clothBillowR = 3.2 + pushExt * 3.8;
  } else if (u < 0.82) {
    // 3. High parabolic flight (+114u apex) + hang-time + free-fall descent
    const s = (u - 0.37) / 0.45; // 0 = takeoff, 0.48 = high apex, 1.0 = touchdown
    const arch = Math.sin(Math.pow(s, 0.92) * Math.PI);
    airH = 26 + 88 * Math.pow(arch, 0.85); // Reaches +114u high!
    airTuck = Math.sin(s * Math.PI);
    pushExt = Math.max(0, 1 - s * 2.4) * 0.75;

    // From upper climb through apex and all the way down the fall, the body is heavier than the shirt,
    // so the entire shirt floats upward along the torso within the magnetic tether (+15.5u slide + +24.5u waist lift!)
    const floatIn = smoothstep(0.12, 0.42, s);
    const fallBoost = smoothstep(0.36, 0.82, s);
    const floatEnvelope = floatIn * (0.74 + 0.36 * fallBoost) * smoothstep(1.0, 0.91, s);
    const takeoffPull = (1 - smoothstep(0.0, 0.22, s)) * -7.8;

    clothSlideY = takeoffPull + floatEnvelope * 15.5;
    clothWaistLiftY = floatEnvelope * 24.5;
    clothBillowR = 4.8 + floatEnvelope * 15.0;
  } else {
    // 4. Touchdown impact absorption squat & smooth return to standing
    const s = (u - 0.82) / 0.18;
    const absorb = Math.sin(s * Math.PI);
    crouch = absorb * 0.68;
    const whipDown = Math.sin(s * Math.PI * 1.35) * -6.8 * (1 - s * 0.45);
    const residualFloat = Math.max(0, 1 - s * 3.2) * 9.5;
    clothSlideY = residualFloat + whipDown;
    clothWaistLiftY = Math.max(0, 1 - s * 2.6) * 11.5 + Math.max(0, -whipDown) * 0.5;
    clothBillowR = Math.sin(s * Math.PI) * 8.5;
  }

  // Exact foot-planted pelvis drop so feet stay glued to the floor during the squat!
  const squatDropY = -72.0 * Math.pow(crouch, 1.75);
  const pelvisY = squatDropY + airH;

  const angHip = -0.82 * crouch + 0.16 * pushExt - 0.44 * airTuck;
  const angKnee = 1.48 * crouch - 0.12 * pushExt + 0.82 * airTuck;
  const angAnkle = -0.58 * crouch + 0.52 * pushExt + 0.34 * airTuck;
  const angToe = 0.42 * crouch - 0.25 * pushExt + 0.18 * airTuck;

  // Arms swing backward during the crouch (+0.38 rad) and throw high forward/upward during the jump (-0.66 rad)
  const armThrow = clamp(pushExt * 0.75 + airTuck * 0.95, 0, 1.15);
  const angShoulder = 0.38 * crouch - 0.66 * armThrow;
  const angElbow = -0.44 * crouch - 0.36 * armThrow;
  const angWrist = -0.18 * crouch + 0.22 * armThrow;

  const quadLoad = clamp(crouch * 0.95 + pushExt * 0.85 + airTuck * 0.45, 0, 1);
  const calfLoad = clamp(pushExt * 1.0 + airTuck * 0.65 + crouch * 0.35, 0, 1);
  const clothAirWave = u * Math.PI * 4;

  return {
    u,
    pelvisY,
    torsoLean: 0,
    angHip,
    angKnee,
    angAnkle,
    angToe,
    angShoulder,
    angElbow,
    angWrist,
    quadLoad,
    calfLoad,
    clothSlideY,
    clothWaistLiftY,
    clothBillowR,
    clothAirWave,
  };
}

export interface ArmChoreoKeyframe {
  u: number;
  /** Canonical +X upper arm target direction (will be unit-normalized) */
  dx: number;
  dy: number;
  dz: number;
  /** Humeral axial twist around sideRig.armAxis (Twist-before-Swing) */
  ht: number;
  /** Anatomical elbow flexion around sideRig.elbowAxis (-0.26 = straight 180 deg, +1.27 = 90 deg flex) */
  el: number;
  /** Forearm pronation/supination twist around sideRig.forearmAxis */
  ft: number;
  /** Wrist flexion/extension around local palm lateral axis */
  wr: number;
  /** Clavicle/scapula girdle elevation (+Z around sternoclavicular pivot) */
  cz: number;
  /** Clavicle/scapula protraction (+ = forward/medial) / retraction (-) */
  protY: number;
  /** Posterior scapula expansion intensity (0..1, T-pose / abduction) */
  scapExpand: number;
  /** Posterior scapula compression intensity (0..1, forward clap / protraction) */
  scapCompress: number;
  /** Gentle pectoral/bust compression intensity (0..1, front clap squeeze) */
  bustPress: number;
  /** Subtle thoracic spine pitch (rad) */
  spinePitch: number;
  /** Subtle gaze pitch (rad, negative = look slightly up) */
  headPitch: number;
  /** Per-finger target curls [thumb, index, middle, ring, pinky] */
  fThumb: number;
  fIndex: number;
  fMiddle: number;
  fRing: number;
  fPinky: number;
  fingerSpread: number;
  /** Blend factor from user handPose into choreography hand pose (0..1) */
  handBlend: number;
}

export interface ArmChoreoKinematics {
  u: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  humeralTwist: number;
  elbow: number;
  forearmTwist: number;
  wrist: number;
  clavElevZ: number;
  clavProtY: number;
  scapExpand: number;
  scapCompress: number;
  bustPress: number;
  spinePitch: number;
  headPitch: number;
  fThumb: number;
  fIndex: number;
  fMiddle: number;
  fRing: number;
  fPinky: number;
  fingerSpread: number;
  handBlend: number;
  clothSlideY: number;
  clothWaistLiftY: number;
  clothBillowR: number;
}

const ARM_KF_REST = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.607,
  dy: -0.7947,
  dz: 0.0013,
  ht: 0.0,
  el: 0.0,
  ft: 0.0,
  wr: 0.0,
  cz: 0.0,
  protY: 0.0,
  scapExpand: 0.0,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: 0.0,
  headPitch: 0.0,
  fThumb: 0.14,
  fIndex: 0.22,
  fMiddle: 0.24,
  fRing: 0.26,
  fPinky: 0.28,
  fingerSpread: 0.16,
  handBlend: 0.0,
});

const ARM_KF_POSE_T = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 1.0,
  dy: 0.0,
  dz: 0.0,
  ht: -0.82,
  el: -0.309,
  ft: 0.48,
  wr: 0.0,
  cz: 0.04,
  protY: -0.04,
  scapExpand: 1.0,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: 0.0,
  fThumb: 0.04,
  fIndex: 0.04,
  fMiddle: 0.04,
  fRing: 0.04,
  fPinky: 0.04,
  fingerSpread: 0.14,
  handBlend: 0.95,
});

const ARM_KF_FWD_OPEN = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.14,
  dy: -0.03,
  dz: 0.99,
  ht: -0.20,
  el: -0.309,
  ft: -0.60,
  wr: -0.15,
  cz: 0.04,
  protY: 0.14,
  scapExpand: 0.0,
  scapCompress: 0.45,
  bustPress: 0.30,
  spinePitch: 0.015,
  headPitch: 0.0,
  fThumb: 0.06,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.08,
  handBlend: 1.0,
});

const ARM_KF_CLAP_FRONT = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: -0.23,
  dy: -0.03,
  dz: 0.972,
  ht: -0.20,
  el: -0.309,
  ft: -0.70,
  wr: -0.06,
  cz: 0.04,
  protY: 0.20,
  scapExpand: 0.0,
  scapCompress: 1.0,
  bustPress: 1.0,
  spinePitch: 0.02,
  headPitch: 0.02,
  fThumb: 0.02,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.02,
  handBlend: 1.0,
});

const ARM_KF_FWD_PALMS_UP = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: -0.02,
  dy: 0.12,
  dz: 0.99,
  ht: -1.10,
  el: -0.309,
  ft: -1.25,
  wr: -0.20,
  cz: 0.06,
  protY: 0.10,
  scapExpand: 0.0,
  scapCompress: 0.25,
  bustPress: 0.10,
  spinePitch: 0.01,
  headPitch: -0.02,
  fThumb: 0.04,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.10,
  handBlend: 1.0,
});

const ARM_KF_RISING_PALMS_UP = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.14,
  dy: 0.58,
  dz: 0.80,
  ht: -1.60,
  el: -0.309,
  ft: -1.60,
  wr: -0.30,
  cz: 0.10,
  protY: 0.06,
  scapExpand: 0.22,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: -0.05,
  fThumb: 0.04,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.10,
  handBlend: 1.0,
});

const ARM_KF_TOP_OPEN = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.42,
  dy: 0.88,
  dz: 0.22,
  ht: -1.45,
  el: 0.42,
  ft: -1.45,
  wr: -0.25,
  cz: 0.15,
  protY: 0.02,
  scapExpand: 0.55,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: -0.08,
  fThumb: 0.04,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.08,
  handBlend: 1.0,
});

const ARM_KF_TOP_ROTATE = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.39,
  dy: 0.908,
  dz: 0.16,
  ht: -1.42,
  el: 1.06,
  ft: -1.54,
  wr: -0.64,
  cz: 0.15,
  protY: 0.02,
  scapExpand: 0.60,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: -0.09,
  fThumb: 0.03,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.04,
  handBlend: 1.0,
});

const ARM_KF_OVERHEAD_CLAP = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.39,
  dy: 0.910,
  dz: 0.14,
  ht: -1.42,
  el: 1.35,
  ft: -1.56,
  wr: -0.96,
  cz: 0.15,
  protY: 0.02,
  scapExpand: 0.65,
  scapCompress: 0.08,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: -0.10,
  fThumb: 0.02,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.02,
  handBlend: 1.0,
});

const ARM_KF_LOWER_FWD = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.56,
  dy: 0.36,
  dz: 0.68,
  ht: -0.75,
  el: 0.24,
  ft: -0.20,
  wr: -0.10,
  cz: 0.08,
  protY: 0.06,
  scapExpand: 0.25,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: 0.0,
  headPitch: -0.02,
  fThumb: 0.08,
  fIndex: 0.12,
  fMiddle: 0.14,
  fRing: 0.16,
  fPinky: 0.18,
  fingerSpread: 0.14,
  handBlend: 0.85,
});

const ARM_KF_HEART_PREP = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.55,
  dy: -0.52,
  dz: 0.65,
  ht: 0.24,
  el: 0.92,
  ft: -0.32,
  wr: 0.08,
  cz: 0.02,
  protY: 0.10,
  scapExpand: 0.12,
  scapCompress: 0.25,
  bustPress: 0.08,
  spinePitch: 0.01,
  headPitch: 0.02,
  fThumb: 0.16,
  fIndex: 0.48,
  fMiddle: 0.54,
  fRing: 0.48,
  fPinky: 0.40,
  fingerSpread: 0.08,
  handBlend: 0.96,
});

// Coração à Frente: cotovelos confortavelmente abertos/adiantados e mãos em C formando coração em frente ao peito!
const ARM_KF_HEART_HEAD = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.465,
  dy: -0.585,
  dz: 0.665,
  ht: 0.46,
  el: 1.56,
  ft: -0.42,
  wr: 0.12,
  cz: 0.03,
  protY: 0.14,
  scapExpand: 0.0,
  scapCompress: 0.48,
  bustPress: 0.15,
  spinePitch: 0.015,
  headPitch: 0.03,
  fThumb: 0.12,
  fIndex: 0.78,
  fMiddle: 0.86,
  fRing: 0.78,
  fPinky: 0.68,
  fingerSpread: 0.05,
  handBlend: 1.0,
});

// Coreografia Parte 1: Alcançar a aba do chapéu na cabeça
const ARM_KF_HAT_GRAB = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.589,
  dy: 0.687,
  dz: 0.425,
  ht: -1.15,
  el: 1.48,
  ft: -0.22,
  wr: 0.06,
  cz: 0.12,
  protY: 0.06,
  scapExpand: 0.55,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: -0.04,
  fThumb: 0.42,
  fIndex: 0.58,
  fMiddle: 0.60,
  fRing: 0.58,
  fPinky: 0.54,
  fingerSpread: 0.08,
  handBlend: 1.0,
});

// Coreografia Parte 2: Trazer o chapéu para frente do corpo antes de soltar
const ARM_KF_HAT_FWD_HOLD = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.435,
  dy: -0.46,
  dz: 0.774,
  ht: 0.25,
  el: 1.44,
  ft: -0.35,
  wr: 0.08,
  cz: 0.04,
  protY: 0.14,
  scapExpand: 0.0,
  scapCompress: 0.35,
  bustPress: 0.1,
  spinePitch: 0.01,
  headPitch: 0.04,
  fThumb: 0.44,
  fIndex: 0.62,
  fMiddle: 0.64,
  fRing: 0.62,
  fPinky: 0.56,
  fingerSpread: 0.06,
  handBlend: 1.0,
});

// Coreografia Parte 3: Soltar o chapéu (palmas abertas enquanto ele fica flutuando à frente)
const ARM_KF_HAT_RELEASE = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.56,
  dy: -0.24,
  dz: 0.79,
  ht: -0.35,
  el: 0.85,
  ft: -0.85,
  wr: -0.18,
  cz: 0.04,
  protY: 0.1,
  scapExpand: 0.15,
  scapCompress: 0.12,
  bustPress: 0.0,
  spinePitch: 0.0,
  headPitch: 0.02,
  fThumb: 0.06,
  fIndex: 0.06,
  fMiddle: 0.06,
  fRing: 0.06,
  fPinky: 0.06,
  fingerSpread: 0.22,
  handBlend: 1.0,
});

// Coreografia Parte 4: Abertura em Y preparando o M
const ARM_KF_YMCA_Y = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.68,
  dy: 0.71,
  dz: 0.18,
  ht: -1.35,
  el: 0.32,
  ft: -0.5,
  wr: -0.06,
  cz: 0.14,
  protY: 0.02,
  scapExpand: 0.62,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: -0.02,
  fThumb: 0.06,
  fIndex: 0.04,
  fMiddle: 0.04,
  fRing: 0.04,
  fPinky: 0.04,
  fingerSpread: 0.12,
  handBlend: 1.0,
});

// Coreografia Parte 5: M igual da música Y.M.C.A. — cotovelos altos e abertos, dedos pousados na cabeça!
const ARM_KF_M_YMCA = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.706,
  dy: 0.676,
  dz: 0.212,
  ht: -1.3,
  el: 1.64,
  ft: -0.32,
  wr: 0.04,
  cz: 0.12,
  protY: 0.02,
  scapExpand: 0.76,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: 0.02,
  fThumb: 0.18,
  fIndex: 0.28,
  fMiddle: 0.32,
  fRing: 0.3,
  fPinky: 0.26,
  fingerSpread: 0.06,
  handBlend: 1.0,
});

const ARM_T_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  { ...ARM_KF_POSE_T(0.36), scapExpand: 0.85 },
  ARM_KF_POSE_T(0.50),
  { ...ARM_KF_POSE_T(0.66), scapExpand: 0.92 },
  ARM_KF_REST(1.0),
];

const CLAP_FRONT_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  ARM_KF_FWD_OPEN(0.32),
  ARM_KF_CLAP_FRONT(0.50),
  ARM_KF_CLAP_FRONT(0.60),
  ARM_KF_FWD_OPEN(0.78),
  ARM_KF_REST(1.0),
];

const ARMS_UP_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  ARM_KF_FWD_PALMS_UP(0.18),
  ARM_KF_RISING_PALMS_UP(0.36),
  ARM_KF_TOP_OPEN(0.49),
  ARM_KF_TOP_ROTATE(0.60),
  ARM_KF_OVERHEAD_CLAP(0.71),
  ARM_KF_OVERHEAD_CLAP(0.78),
  ARM_KF_LOWER_FWD(0.89),
  ARM_KF_REST(1.0),
];

const HEART_HEAD_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  ARM_KF_HEART_PREP(0.26),
  ARM_KF_HEART_HEAD(0.46),
  ARM_KF_HEART_HEAD(0.74),
  ARM_KF_HEART_PREP(0.88),
  ARM_KF_REST(1.0),
];

const ARM_SEQ_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  ARM_KF_HAT_GRAB(0.1),
  ARM_KF_HAT_GRAB(0.15),
  ARM_KF_HAT_FWD_HOLD(0.26),
  ARM_KF_HAT_FWD_HOLD(0.31),
  ARM_KF_HAT_RELEASE(0.4),
  ARM_KF_YMCA_Y(0.51),
  ARM_KF_M_YMCA(0.62),
  ARM_KF_M_YMCA(0.85),
  ARM_KF_HAT_FWD_HOLD(0.92),
  ARM_KF_HAT_GRAB(0.96),
  ARM_KF_REST(1.0),
];

// Cajado / Conjuração Arcana para Base Feminina (Maga Astral usa IK travado no cabo real do cajado)
const ARM_STAFF_SPIN_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  {
    ...ARM_KF_FWD_OPEN(0.16),
    dx: 0.34,
    dy: -0.26,
    dz: 0.90,
    el: 0.96,
    fThumb: 0.62,
    fIndex: 0.78,
    fMiddle: 0.82,
    fRing: 0.84,
    fPinky: 0.84,
    fingerSpread: 0.0,
    handBlend: 1.0,
  },
  {
    ...ARM_KF_FWD_PALMS_UP(0.42),
    dx: 0.26,
    dy: 0.28,
    dz: 0.92,
    el: 0.78,
    spinePitch: -0.05,
    fThumb: 0.64,
    fIndex: 0.82,
    fMiddle: 0.85,
    fRing: 0.85,
    fPinky: 0.85,
    fingerSpread: 0.0,
    handBlend: 1.0,
  },
  {
    ...ARM_KF_RISING_PALMS_UP(0.66),
    dx: 0.42,
    dy: 0.46,
    dz: 0.78,
    el: 0.68,
    spinePitch: -0.06,
    headPitch: -0.04,
    fThumb: 0.62,
    fIndex: 0.78,
    fMiddle: 0.82,
    fRing: 0.84,
    fPinky: 0.84,
    fingerSpread: 0.0,
    handBlend: 1.0,
  },
  {
    ...ARM_KF_FWD_OPEN(0.84),
    dx: 0.36,
    dy: -0.22,
    dz: 0.90,
    el: 0.92,
    fThumb: 0.32,
    fIndex: 0.38,
    fMiddle: 0.42,
    fRing: 0.44,
    fPinky: 0.46,
    fingerSpread: 0.06,
    handBlend: 0.85,
  },
  ARM_KF_REST(1.0),
];

// Polichinelo (Jumping Jack) Arms: continuous lateral arc from thighs -> Pose T -> High V -> Overhead Clap -> back to thighs!
const ARM_KF_JJ_SIDES = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.34,
  dy: -0.94,
  dz: 0.04,
  ht: 0.08,
  el: -0.22,
  ft: -0.15,
  wr: 0.0,
  cz: -0.02,
  protY: 0.0,
  scapExpand: 0.0,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: 0.02,
  headPitch: 0.02,
  fThumb: 0.08,
  fIndex: 0.10,
  fMiddle: 0.12,
  fRing: 0.14,
  fPinky: 0.16,
  fingerSpread: 0.10,
  handBlend: 0.92,
});

const ARM_KF_JJ_MID = (u: number, dyVal = 0.14): ArmChoreoKeyframe => ({
  u,
  dx: 0.99,
  dy: dyVal,
  dz: 0.03,
  ht: -1.04,
  el: -0.28,
  ft: -0.45,
  wr: -0.08,
  cz: 0.06,
  protY: -0.02,
  scapExpand: 0.85,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: -0.02,
  fThumb: 0.04,
  fIndex: 0.04,
  fMiddle: 0.04,
  fRing: 0.04,
  fPinky: 0.04,
  fingerSpread: 0.14,
  handBlend: 0.98,
});

const ARM_KF_JJ_HIGH_V = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.62,
  dy: 0.78,
  dz: 0.11,
  ht: -1.38,
  el: 0.48,
  ft: -1.36,
  wr: -0.46,
  cz: 0.14,
  protY: 0.02,
  scapExpand: 0.68,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.015,
  headPitch: -0.05,
  fThumb: 0.03,
  fIndex: 0.02,
  fMiddle: 0.02,
  fRing: 0.02,
  fPinky: 0.02,
  fingerSpread: 0.06,
  handBlend: 1.0,
});

const JUMPING_JACK_ARM_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_JJ_SIDES(0.0),
  { ...ARM_KF_JJ_SIDES(0.09), dx: 0.38, dy: -0.924, spinePitch: 0.035 },
  ARM_KF_JJ_MID(0.23, 0.16),
  ARM_KF_JJ_HIGH_V(0.36),
  { ...ARM_KF_OVERHEAD_CLAP(0.46), headPitch: -0.07 },
  { ...ARM_KF_OVERHEAD_CLAP(0.52), headPitch: -0.06 },
  ARM_KF_JJ_HIGH_V(0.63),
  ARM_KF_JJ_MID(0.77, 0.08),
  { ...ARM_KF_JJ_SIDES(0.90), dx: 0.36, dy: -0.932, spinePitch: 0.03 },
  ARM_KF_JJ_SIDES(1.0),
];

export interface JumpingJackLegKinematics {
  u: number;
  pelvisY: number;
  angHip: number;
  angHipZ: number;
  angHipY: number;
  angKnee: number;
  angAnkle: number;
  angToe: number;
  quadLoad: number;
  calfLoad: number;
  clothSlideY: number;
  clothWaistLiftY: number;
  clothBillowR: number;
  clothAirWave: number;
}

interface JJLegKeyframe {
  u: number;
  pelvisY: number;
  angHip: number;
  angHipZ: number;
  angHipY: number;
  angKnee: number;
  angAnkle: number;
  angToe: number;
  quadLoad: number;
  calfLoad: number;
}

const JJ_LEG_KFS: readonly JJLegKeyframe[] = [
  // u=0.00: Standing closed elastic base (feet flush on floor Y=-412)
  { u: 0.0, pelvisY: -1.3, angHip: -0.10, angHipZ: 0.0, angHipY: 0.03, angKnee: 0.18, angAnkle: -0.08, angToe: 0.04, quadLoad: 0.22, calfLoad: 0.18 },
  // u=0.09: Quick elastic dip before opening hop
  { u: 0.09, pelvisY: -7.4, angHip: -0.24, angHipZ: 0.02, angHipY: 0.04, angKnee: 0.42, angAnkle: -0.18, angToe: 0.10, quadLoad: 0.72, calfLoad: 0.65 },
  // u=0.23: Mid-air hop opening legs outward (apex +52u, toes softly pointed)
  { u: 0.23, pelvisY: 52, angHip: -0.06, angHipZ: 0.16, angHipY: 0.08, angKnee: 0.14, angAnkle: 0.28, angToe: 0.18, quadLoad: 0.35, calfLoad: 0.72 },
  // u=0.38: Touchdown wide stance, cushioning impact
  { u: 0.38, pelvisY: -16.0, angHip: -0.18, angHipZ: 0.27, angHipY: 0.12, angKnee: 0.32, angAnkle: -0.14, angToe: 0.08, quadLoad: 0.68, calfLoad: 0.50 },
  // u=0.49: Wide athletic stance right at overhead clap apex (feet planted flush on floor)
  { u: 0.49, pelvisY: -14.0, angHip: -0.12, angHipZ: 0.27, angHipY: 0.12, angKnee: 0.22, angAnkle: -0.10, angToe: 0.05, quadLoad: 0.42, calfLoad: 0.32 },
  // u=0.61: Elastic wide-stance dip to spring back together
  { u: 0.61, pelvisY: -18.5, angHip: -0.26, angHipZ: 0.26, angHipY: 0.12, angKnee: 0.44, angAnkle: -0.18, angToe: 0.10, quadLoad: 0.78, calfLoad: 0.70 },
  // u=0.77: Mid-air closing hop back to center (apex +48u)
  { u: 0.77, pelvisY: 48, angHip: -0.06, angHipZ: 0.12, angHipY: 0.07, angKnee: 0.14, angAnkle: 0.26, angToe: 0.16, quadLoad: 0.35, calfLoad: 0.70 },
  // u=0.90: Cushioned closed landing (feet planted flush on floor)
  { u: 0.90, pelvisY: -5.2, angHip: -0.20, angHipZ: 0.0, angHipY: 0.03, angKnee: 0.36, angAnkle: -0.16, angToe: 0.08, quadLoad: 0.62, calfLoad: 0.46 },
  // u=1.00: Seamless periodic wrap to u=0.00
  { u: 1.0, pelvisY: -1.3, angHip: -0.10, angHipZ: 0.0, angHipY: 0.03, angKnee: 0.18, angAnkle: -0.08, angToe: 0.04, quadLoad: 0.22, calfLoad: 0.18 },
];

function sampleJJLegTrack(u: number, key: keyof Omit<JJLegKeyframe, 'u'>): number {
  const kfs = JJ_LEG_KFS;
  const n = kfs.length;
  if (u <= kfs[0].u) return kfs[0][key];
  if (u >= kfs[n - 1].u) return kfs[n - 1][key];
  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (u >= kfs[i].u && u <= kfs[i + 1].u) {
      seg = i;
      break;
    }
  }
  const h = kfs[seg + 1].u - kfs[seg].u;
  const s = (u - kfs[seg].u) / h;
  const slope = (i: number) => (kfs[i + 1][key] - kfs[i][key]) / (kfs[i + 1].u - kfs[i].u);
  const dSeg = slope(seg);
  let m0 = 0;
  if (seg > 0) {
    const dPrev = slope(seg - 1);
    if (dPrev * dSeg > 0) m0 = (2 * dPrev * dSeg) / (dPrev + dSeg);
  }
  let m1 = 0;
  if (seg + 1 < n - 1) {
    const dNext = slope(seg + 1);
    if (dSeg * dNext > 0) m1 = (2 * dSeg * dNext) / (dSeg + dNext);
  }
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * kfs[seg][key] +
    (s3 - 2 * s2 + s) * h * m0 +
    (-2 * s3 + 3 * s2) * kfs[seg + 1][key] +
    (s3 - s2) * h * m1
  );
}

export function computeJumpingJackLegKinematics(t: number): JumpingJackLegKinematics {
  const u = ((t / JUMPING_JACK_PERIOD) % 1 + 1) % 1;
  const pelvisY = sampleJJLegTrack(u, 'pelvisY');
  const angHip = sampleJJLegTrack(u, 'angHip');
  const angHipZ = sampleJJLegTrack(u, 'angHipZ');
  const angHipY = sampleJJLegTrack(u, 'angHipY');
  const angKnee = sampleJJLegTrack(u, 'angKnee');
  const angAnkle = sampleJJLegTrack(u, 'angAnkle');
  const angToe = sampleJJLegTrack(u, 'angToe');
  const quadLoad = clamp(sampleJJLegTrack(u, 'quadLoad'), 0, 1);
  const calfLoad = clamp(sampleJJLegTrack(u, 'calfLoad'), 0, 1);

  // Two-hop cloth float & hem billow (phase-lagged behind each hop apex so hem floats naturally on descent
  // while bust & neckline stay firmly anchored to the chest)
  const airWave = u * Math.PI * 4;
  const hopLag = Math.sin(airWave - 1.35);
  const armRaiseBonus = smoothstep(0.20, 0.46, u) * smoothstep(0.80, 0.52, u);
  const clothSlideY = clamp(hopLag * 3.4 + armRaiseBonus * 1.4, -2.5, 5.2);
  const clothWaistLiftY = clamp(Math.max(0, hopLag) * 7.2 + armRaiseBonus * 2.0, -2.0, 10.5);
  const clothBillowR = 1.0 + Math.max(0, hopLag) * 3.6 + armRaiseBonus * 0.8;

  return {
    u,
    pelvisY,
    angHip,
    angHipZ,
    angHipY,
    angKnee,
    angAnkle,
    angToe,
    quadLoad,
    calfLoad,
    clothSlideY,
    clothWaistLiftY,
    clothBillowR,
    clothAirWave: airWave,
  };
}

function sampleArmTrack(
  kfs: readonly ArmChoreoKeyframe[],
  u: number,
  key: keyof Omit<ArmChoreoKeyframe, 'u'>
): number {
  const n = kfs.length;
  if (u <= kfs[0].u) return kfs[0][key];
  if (u >= kfs[n - 1].u) return kfs[n - 1][key];

  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (u >= kfs[i].u && u <= kfs[i + 1].u) {
      seg = i;
      break;
    }
  }

  const h = kfs[seg + 1].u - kfs[seg].u;
  const s = (u - kfs[seg].u) / h;

  const slope = (i: number) => (kfs[i + 1][key] - kfs[i][key]) / (kfs[i + 1].u - kfs[i].u);
  const dSeg = slope(seg);

  let m0 = 0;
  if (seg > 0) {
    const dPrev = slope(seg - 1);
    if (dPrev * dSeg > 0) {
      m0 = (2 * dPrev * dSeg) / (dPrev + dSeg);
    }
  }
  let m1 = 0;
  if (seg + 1 < n - 1) {
    const dNext = slope(seg + 1);
    if (dSeg * dNext > 0) {
      m1 = (2 * dSeg * dNext) / (dSeg + dNext);
    }
  }

  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return h00 * kfs[seg][key] + h10 * h * m0 + h01 * kfs[seg + 1][key] + h11 * h * m1;
}

export function computeArmChoreoKinematics(
  action: ArmActionType,
  t: number
): ArmChoreoKinematics {
  const period = getActionCyclePeriod(action);
  const u = ((t / period) % 1 + 1) % 1;
  const kfs =
    action === 'armT'
      ? ARM_T_KFS
      : action === 'clapFront'
      ? CLAP_FRONT_KFS
      : action === 'armsUp'
      ? ARMS_UP_KFS
      : action === 'heartHead'
      ? HEART_HEAD_KFS
      : action === 'staffSpin'
      ? ARM_STAFF_SPIN_KFS
      : action === 'jumpingJack'
      ? JUMPING_JACK_ARM_KFS
      : ARM_SEQ_KFS;

  const rx = sampleArmTrack(kfs, u, 'dx');
  const ry = sampleArmTrack(kfs, u, 'dy');
  const rz = sampleArmTrack(kfs, u, 'dz');
  const dl = Math.hypot(rx, ry, rz) || 1;

  const clavElevZ = sampleArmTrack(kfs, u, 'cz');
  const clavProtY = sampleArmTrack(kfs, u, 'protY');
  const scapExpand = clamp(sampleArmTrack(kfs, u, 'scapExpand'), 0, 1);
  const scapCompress = clamp(sampleArmTrack(kfs, u, 'scapCompress'), 0, 1);
  const bustPress = clamp(sampleArmTrack(kfs, u, 'bustPress'), 0, 1);

  const elevFactor = clamp(clavElevZ / 0.44, 0, 1);
  const jjCloth = action === 'jumpingJack' ? computeJumpingJackLegKinematics(t) : null;
  const clothSlideY = jjCloth ? jjCloth.clothSlideY : elevFactor * 2.1 - bustPress * 0.45;
  const clothWaistLiftY = jjCloth ? jjCloth.clothWaistLiftY : elevFactor * 2.8;
  const clothBillowR = jjCloth ? jjCloth.clothBillowR : elevFactor * 1.4 + scapExpand * 0.8;

  return {
    u,
    dirX: rx / dl,
    dirY: ry / dl,
    dirZ: rz / dl,
    humeralTwist: sampleArmTrack(kfs, u, 'ht'),
    elbow: sampleArmTrack(kfs, u, 'el'),
    forearmTwist: sampleArmTrack(kfs, u, 'ft'),
    wrist: sampleArmTrack(kfs, u, 'wr'),
    clavElevZ,
    clavProtY,
    scapExpand,
    scapCompress,
    bustPress,
    spinePitch: sampleArmTrack(kfs, u, 'spinePitch'),
    headPitch: sampleArmTrack(kfs, u, 'headPitch'),
    fThumb: sampleArmTrack(kfs, u, 'fThumb'),
    fIndex: sampleArmTrack(kfs, u, 'fIndex'),
    fMiddle: sampleArmTrack(kfs, u, 'fMiddle'),
    fRing: sampleArmTrack(kfs, u, 'fRing'),
    fPinky: sampleArmTrack(kfs, u, 'fPinky'),
    fingerSpread: sampleArmTrack(kfs, u, 'fingerSpread'),
    handBlend: clamp(sampleArmTrack(kfs, u, 'handBlend'), 0, 1),
    clothSlideY,
    clothWaistLiftY,
    clothBillowR,
  };
}

const legOut: [number, number, number] = [0, 0, 0];
const _armSwingAxPos: [number, number, number] = [0, 0, 1];
const _armSwingAxNeg: [number, number, number] = [0, 0, 1];
const _armWrAxPos: [number, number, number] = [0, 0, 1];
const _armWrAxNeg: [number, number, number] = [0, 0, 1];
const _clavPivotPos: Vec3 = [10, 56, 4];
const _clavPivotNeg: Vec3 = [-10, 56, 4];
const _clavAxisZ: Vec3 = [0, 0, 1];
const _clavAxisY: Vec3 = [0, 1, 0];
let _seamScratchX = new Float32Array(0);
let _seamScratchY = new Float32Array(0);
let _seamScratchZ = new Float32Array(0);
let _seamOrigX = new Float32Array(0);
let _seamOrigY = new Float32Array(0);
let _seamOrigZ = new Float32Array(0);

// ---------------------------------------------------------------------------
// Real Full-Body Hierarchical Rig + 2-Bone Analytical IK for Textured Characters
// (Maga Astral & Mono Monet with `preserveRestGeometry: true`)
// ---------------------------------------------------------------------------
interface TexturedRigCache {
  cx: number;
  cz: number;
  floorY: number;
  headCenterY: number;
  headCrownY: number;
  chestFrontZ: number;
  shL: Vec3;
  shR: Vec3;
  elL: Vec3;
  elR: Vec3;
  wrL: Vec3;
  wrR: Vec3;
  armLen1: number;
  armLen2: number;
  hipL: Vec3;
  hipR: Vec3;
  kneeL: Vec3;
  kneeR: Vec3;
  ankleL: Vec3;
  ankleR: Vec3;
  toeL: Vec3;
  toeR: Vec3;
  hasHat: boolean;
  hatPivot: Vec3;
  hasStaff: boolean;
  staffPivot: Vec3;
  staffBase: Vec3;
  staffTop: Vec3;
  fingersL: Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }>;
  fingersR: Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }>;
  /** Per-vertex part tag: 0=torso/bodice/skirt, 1=head/hair/face, 2=armL, 3=armR, 4=legL, 5=legR, 6=hat, 7=staff, 8=capelet */
  partTag: Uint8Array;
  armW: Float32Array;
  foreW: Float32Array;
  wristW: Float32Array;
  fingerId: Int8Array;
  fingerT: Float32Array;
  legW: Float32Array;
  shinW: Float32Array;
  ankleW: Float32Array;
  toeW: Float32Array;
}

const _texturedRigMap = new WeakMap<MeshShell, TexturedRigCache>();

function mkFingerJointChain(): Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }> {
  return [
    { mcp: [0, 0, 0], pip: [0, 0, 0], tip: [0, 0, 0] },
    { mcp: [0, 0, 0], pip: [0, 0, 0], tip: [0, 0, 0] },
    { mcp: [0, 0, 0], pip: [0, 0, 0], tip: [0, 0, 0] },
    { mcp: [0, 0, 0], pip: [0, 0, 0], tip: [0, 0, 0] },
    { mcp: [0, 0, 0], pip: [0, 0, 0], tip: [0, 0, 0] },
  ];
}

function ensureLiveRigPose(shell: MeshShell): LiveRigPoseSnapshot {
  if (!shell.liveRigPose) {
    shell.liveRigPose = {
      pelvis: [0, -100, 0],
      waist: [0, -35, 0],
      chest: [0, 35, 0],
      neck: [0, 82, 0],
      head: [0, 128, 0],
      headTop: [0, 178, 0],
      shL: [54, 57, -14],
      elL: [111, -22, -17],
      wrL: [149, -72, 4],
      handL: [176, -100, 10],
      shR: [-54, 57, -14],
      elR: [-111, -22, -17],
      wrR: [-149, -72, 4],
      handR: [-176, -100, 10],
      hipL: [28, -102, -6],
      kneeL: [28, -230, -10],
      ankleL: [30, -376, -24],
      toeL: [30, -406, 16],
      hipR: [-28, -102, -6],
      kneeR: [-28, -230, -10],
      ankleR: [-30, -376, -24],
      toeR: [-30, -406, 16],
      hasHat: false,
      hatDetached: false,
      hatPivot: [0, 170, 0],
      hasStaff: false,
      staffBase: [-108, -335, -52],
      staffGrip: [-108, -28, -52],
      staffTop: [-108, 118, -52],
      fingersL: mkFingerJointChain(),
      fingersR: mkFingerJointChain(),
    };
  }
  return shell.liveRigPose;
}

function setVec3(dst: Vec3, x: number, y: number, z: number): void {
  dst[0] = x;
  dst[1] = y;
  dst[2] = z;
}

function getOrBuildTexturedRig(shell: MeshShell): TexturedRigCache {
  const existing = _texturedRigMap.get(shell);
  if (existing) return existing;

  const V = shell.verts.length;
  const rx = shell.restX;
  const ry = shell.restY;
  const rz = shell.restZ;
  const groups = shell.texturedAsset?.groups ?? [];
  const faces = shell.faces;

  const vertGroupName: string[] = new Array(V).fill('');
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const name = g.name || '';
    const endTri = Math.min(faces.length, g.startTri + g.triCount);
    for (let fi = g.startTri; fi < endTri; fi++) {
      const fv = faces[fi].v;
      for (let k = 0; k < fv.length; k++) {
        const vi = fv[k];
        if (!vertGroupName[vi]) vertGroupName[vi] = name;
      }
    }
  }

  let minY = 1e9;
  let headXSum = 0;
  let headZSum = 0;
  let headCnt = 0;
  let headCrownY = 85;
  let chestFrontZ = -44;
  let hasHat = false;
  let hatXSum = 0;
  let hatYSum = 0;
  let hatZSum = 0;
  let hatCnt = 0;
  let hasStaff = false;
  let staffMinY = 1e9;
  let staffMaxY = -1e9;
  let staffShaftXSum = 0;
  let staffShaftZSum = 0;
  let staffShaftCnt = 0;

  for (let i = 0; i < V; i++) {
    if (ry[i] < minY) minY = ry[i];
    const gn = vertGroupName[i];
    if (gn === 'Object_184' && ry[i] > 10 && ry[i] < 70) {
      headXSum += rx[i];
      headZSum += rz[i];
      headCnt++;
    }
    if ((gn === 'Object_12' || gn === 'Object_183') && ry[i] > headCrownY) {
      headCrownY = ry[i];
    }
    if (gn === 'arcane_witch_hat' && ry[i] > 45) {
      hasHat = true;
      hatXSum += rx[i];
      hatYSum += ry[i];
      hatZSum += rz[i];
      hatCnt++;
    }
    if (gn === 'arcane_crescent_staff') {
      hasStaff = true;
      if (ry[i] < staffMinY) staffMinY = ry[i];
      if (ry[i] > staffMaxY) staffMaxY = ry[i];
      if (ry[i] > -300 && ry[i] < 30) {
        staffShaftXSum += rx[i];
        staffShaftZSum += rz[i];
        staffShaftCnt++;
      }
    }
  }

  const cx = headCnt > 0 ? headXSum / headCnt : 1.65;
  const cz = headCnt > 0 ? headZSum / headCnt - 19.5 : -72.0;

  for (let i = 0; i < V; i++) {
    const gn = vertGroupName[i];
    if (
      (gn === 'Object_7' || gn === 'arcane_tunic_skirt') &&
      ry[i] >= -45 &&
      ry[i] <= -5 &&
      Math.abs(rx[i] - cx) < 28 &&
      rz[i] > chestFrontZ
    ) {
      chestFrontZ = rz[i];
    }
  }

  const floorY = Number.isFinite(minY) ? minY : -342;
  const hatPivot: Vec3 =
    hatCnt > 0 ? [hatXSum / hatCnt, hatYSum / hatCnt, hatZSum / hatCnt] : [cx, 88, cz - 6];
  const staffX = staffShaftCnt > 0 ? staffShaftXSum / staffShaftCnt : -108.0;
  const staffZ = staffShaftCnt > 0 ? staffShaftZSum / staffShaftCnt : -52.0;
  const staffPivot: Vec3 = [staffX, -28.0, staffZ];
  const staffBase: Vec3 = [staffX, hasStaff && staffMinY < 1e8 ? staffMinY : -335.0, staffZ];
  const staffTop: Vec3 = [staffX, hasStaff && staffMaxY > -1e8 ? staffMaxY : 118.4, staffZ];

  const shL: Vec3 = [cx + 40.0, -10.0, cz - 0.5];
  const shR: Vec3 = [cx - 40.0, -10.0, cz - 0.5];
  const elL: Vec3 = [cx + 96.0, -10.8, cz - 1.0];
  const elR: Vec3 = [cx - 96.0, -10.8, cz - 1.0];
  const wrL: Vec3 = [cx + 150.0, -9.8, cz - 0.5];
  const wrR: Vec3 = [cx - 150.0, -9.8, cz - 0.5];
  const armLen1 = elL[0] - shL[0];
  const armLen2 = wrL[0] - elL[0];

  const hipL: Vec3 = [cx + 20.5, -124, cz + 6];
  const hipR: Vec3 = [cx - 20.5, -124, cz + 6];
  const kneeL: Vec3 = [cx + 20.8, -215, cz + 5];
  const kneeR: Vec3 = [cx - 20.8, -215, cz + 5];
  const ankleL: Vec3 = [cx + 20.5, -312, cz - 5];
  const ankleR: Vec3 = [cx - 20.5, -312, cz - 5];
  const toeL: Vec3 = [cx + 20.5, floorY + 4, cz + 22];
  const toeR: Vec3 = [cx - 20.5, floorY + 4, cz + 22];

  const partTag = new Uint8Array(V);
  const armW = new Float32Array(V);
  const foreW = new Float32Array(V);
  const wristW = new Float32Array(V);
  const fingerId = new Int8Array(V).fill(-1);
  const fingerT = new Float32Array(V);
  const legW = new Float32Array(V);
  const shinW = new Float32Array(V);
  const ankleW = new Float32Array(V);
  const toeW = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const x = rx[i];
    const y = ry[i];
    const z = rz[i];
    const dx = x - cx;
    const adx = Math.abs(dx);
    const side = dx >= 0 ? 1 : -1;
    const gn = vertGroupName[i];

    if (gn === 'arcane_crescent_staff') {
      partTag[i] = 7;
      continue;
    }
    if (gn === 'arcane_witch_hat' && y > 45) {
      partTag[i] = 6;
      continue;
    }
    if (gn === 'arcane_capelet') {
      partTag[i] = 8;
      continue;
    }
    if (
      gn === 'Object_8' ||
      gn === 'Object_12' ||
      gn === 'Object_183' ||
      gn === 'Object_184' ||
      gn === 'Object_185' ||
      gn === 'Object_186'
    ) {
      partTag[i] = 1;
      continue;
    }
    if (gn === 'arcane_boots' || (gn === 'Object_7' && y < -112)) {
      partTag[i] = side > 0 ? 4 : 5;
      legW[i] = smoothstep(-98, -142, y) * (y < -126 ? 1 : smoothstep(2.0, 12.0, adx));
      shinW[i] = smoothstep(-192, -238, y);
      ankleW[i] = smoothstep(-292, -326, y);
      if (y < floorY + 26) {
        toeW[i] = smoothstep(cz + 6, cz + 24, z) * smoothstep(floorY + 26, floorY + 12, y);
      }
      continue;
    }
    if (gn === 'Object_7' && y > -45 && adx > 26) {
      partTag[i] = side > 0 ? 2 : 3;
      const shAdx = Math.abs(shL[0] - cx);
      const elAdx = Math.abs(elL[0] - cx);
      const wrAdx = Math.abs(wrL[0] - cx);
      armW[i] = smoothstep(shAdx - 13, shAdx + 12, adx);
      foreW[i] = smoothstep(elAdx - 10, elAdx + 10, adx);
      wristW[i] = smoothstep(wrAdx - 8, wrAdx + 8, adx);
      if (adx > wrAdx + 11) {
        const dz = z - cz;
        if (dz > 8 && adx < wrAdx + 32) {
          fingerId[i] = 0; // thumb
          fingerT[i] = smoothstep(wrAdx + 15, wrAdx + 30, adx);
        } else {
          const fNorm = clamp((dz - 8) / -18, 0, 1);
          fingerId[i] = fNorm < 0.28 ? 1 : fNorm < 0.56 ? 2 : fNorm < 0.80 ? 3 : 4;
          fingerT[i] = smoothstep(wrAdx + 18, wrAdx + 42, adx);
        }
      }
      continue;
    }
    partTag[i] = 0;
  }

  const fingersL: Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }> = [
    { mcp: [169.8, -13.5, -62.5], pip: [174.1, -16.0, -59.8], tip: [179.2, -18.0, -58.0] },
    { mcp: [174.0, -5.8, -66.0], pip: [185.0, -5.8, -66.0], tip: [192.2, -5.8, -66.0] },
    { mcp: [175.0, -5.6, -71.1], pip: [187.5, -5.8, -71.1], tip: [194.7, -5.8, -71.1] },
    { mcp: [174.5, -5.6, -75.6], pip: [186.5, -5.8, -75.6], tip: [193.7, -5.8, -75.6] },
    { mcp: [173.4, -6.0, -79.4], pip: [184.5, -6.0, -79.4], tip: [191.6, -6.0, -79.4] },
  ];
  const fingersR: Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }> = fingersL.map((f) => ({
    mcp: [2 * cx - f.mcp[0], f.mcp[1], f.mcp[2]],
    pip: [2 * cx - f.pip[0], f.pip[1], f.pip[2]],
    tip: [2 * cx - f.tip[0], f.tip[1], f.tip[2]],
  }));

  const cache: TexturedRigCache = {
    cx,
    cz,
    floorY,
    headCenterY: 42,
    headCrownY,
    chestFrontZ,
    shL,
    shR,
    elL,
    elR,
    wrL,
    wrR,
    armLen1,
    armLen2,
    hipL,
    hipR,
    kneeL,
    kneeR,
    ankleL,
    ankleR,
    toeL,
    toeR,
    hasHat,
    hatPivot,
    hasStaff,
    staffPivot,
    staffBase,
    staffTop,
    fingersL,
    fingersR,
    partTag,
    armW,
    foreW,
    wristW,
    fingerId,
    fingerT,
    legW,
    shinW,
    ankleW,
    toeW,
  };
  _texturedRigMap.set(shell, cache);
  return cache;
}

// Reusable scratch buffers for Textured Character 2-Bone IK (zero GC per frame)
const _texElL: Vec3 = [0, 0, 0];
const _texWrL: Vec3 = [0, 0, 0];
const _texHandL: Vec3 = [0, 0, 0];
const _texElR: Vec3 = [0, 0, 0];
const _texWrR: Vec3 = [0, 0, 0];
const _texHandR: Vec3 = [0, 0, 0];
const _texUAxL: Vec3 = [1, 0, 0];
const _texFAxL: Vec3 = [1, 0, 0];
const _texUAxR: Vec3 = [-1, 0, 0];
const _texFAxR: Vec3 = [-1, 0, 0];
const _texHUpL: Vec3 = [0, 1, 0];
const _texHFwdL: Vec3 = [1, 0, 0];
const _texHPamL: Vec3 = [0, -1, 0];
const _texHUpR: Vec3 = [0, 1, 0];
const _texHFwdR: Vec3 = [-1, 0, 0];
const _texHPamR: Vec3 = [0, -1, 0];
const _texRefOutA: Vec3 = [0, 0, 0];
const _texRefOutB: Vec3 = [0, 0, 0];

function solveTwoBoneIKInto(
  sh: Vec3,
  wrTarget: Vec3,
  poleDir: Vec3,
  len1: number,
  len2: number,
  outEl: Vec3,
  outWr: Vec3,
  outUDir: Vec3,
  outFDir: Vec3
): void {
  const dx = wrTarget[0] - sh[0];
  const dy = wrTarget[1] - sh[1];
  const dz = wrTarget[2] - sh[2];
  const rawD = Math.hypot(dx, dy, dz) || 1;
  const maxReach = len1 + len2 - 1.2;
  const minReach = Math.abs(len1 - len2) + 2.0;
  const d = clamp(rawD, minReach, maxReach);
  const fx = dx / rawD;
  const fy = dy / rawD;
  const fz = dz / rawD;

  const cosA = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const pd = poleDir[0] * fx + poleDir[1] * fy + poleDir[2] * fz;
  let px = poleDir[0] - pd * fx;
  let py = poleDir[1] - pd * fy;
  let pz = poleDir[2] - pd * fz;
  let pl = Math.hypot(px, py, pz);
  if (pl < 1e-4) {
    px = 0;
    py = -fz;
    pz = fy;
    pl = Math.hypot(px, py, pz) || 1;
  }
  px /= pl;
  py /= pl;
  pz /= pl;

  const ux = fx * cosA + px * sinA;
  const uy = fy * cosA + py * sinA;
  const uz = fz * cosA + pz * sinA;
  outUDir[0] = ux;
  outUDir[1] = uy;
  outUDir[2] = uz;

  outEl[0] = sh[0] + ux * len1;
  outEl[1] = sh[1] + uy * len1;
  outEl[2] = sh[2] + uz * len1;

  outWr[0] = sh[0] + fx * d;
  outWr[1] = sh[1] + fy * d;
  outWr[2] = sh[2] + fz * d;

  const wdx = outWr[0] - outEl[0];
  const wdy = outWr[1] - outEl[1];
  const wdz = outWr[2] - outEl[2];
  const wl = Math.hypot(wdx, wdy, wdz) || 1;
  outFDir[0] = wdx / wl;
  outFDir[1] = wdy / wl;
  outFDir[2] = wdz / wl;
}

/**
 * Orients a rest T-pose hand (fwd=[side,0,0], palm=[0,-1,0], thumb=[0,0,1]) around rest wrist `wr0`
 * into world target direction `hFwd` with palm normal closest to `pPref`. Zero heap allocations.
 */
function orientTPosePointFromWrist(
  side: 1 | -1,
  lx: number,
  ly: number,
  lz: number,
  hFwd: Vec3,
  pPref: Vec3,
  outWr: Vec3,
  outPt: Vec3
): void {
  const fl = Math.hypot(hFwd[0], hFwd[1], hFwd[2]) || 1;
  const fx = hFwd[0] / fl;
  const fy = hFwd[1] / fl;
  const fz = hFwd[2] / fl;

  // Orthonormalize palm normal perpendicular to hFwd
  const pd = pPref[0] * fx + pPref[1] * fy + pPref[2] * fz;
  let px = pPref[0] - pd * fx;
  let py = pPref[1] - pd * fy;
  let pz = pPref[2] - pd * fz;
  let pl = Math.hypot(px, py, pz);
  if (pl < 1e-4) {
    px = 0;
    py = -1;
    pz = 0;
    const pd2 = py * fy;
    px -= pd2 * fx;
    py -= pd2 * fy;
    pz -= pd2 * fz;
    pl = Math.hypot(px, py, pz) || 1;
  }
  px /= pl;
  py /= pl;
  pz /= pl;

  // Compute thumb axis = (palm x fwd) * side so handedness matches T-pose (+Z thumb on both L & R)
  let tx = (py * fz - pz * fy) * side;
  let ty = (pz * fx - px * fz) * side;
  let tz = (px * fy - py * fx) * side;
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl;
  ty /= tl;
  tz /= tl;

  // Map rest local offsets: alongFwd = lx*side, alongPalm = -ly, alongThumb = lz
  const aF = lx * side;
  const aP = -ly;
  const aT = lz;
  outPt[0] = outWr[0] + fx * aF + px * aP + tx * aT;
  outPt[1] = outWr[1] + fy * aF + py * aP + ty * aT;
  outPt[2] = outWr[2] + fz * aF + pz * aP + tz * aT;
}

/**
 * 2-hinge anatomical finger curl in rest T-pose local space (MCP at aF=22.5, PIP at aF=34.0)
 * shared identically by mesh vertices and liveRig finger joints so fingers wrap cleanly around
 * cylindrical grips without self-crushing or diverging from rig bones. Zero heap allocations.
 */
function applyTexFingerCurl(
  side: 1 | -1,
  fi: number,
  ft: number,
  curl: number,
  wr0: Vec3,
  lx: number,
  ly: number,
  lz: number,
  out: Vec3
): void {
  if (curl <= 0.01) {
    out[0] = lx;
    out[1] = ly;
    out[2] = lz;
    return;
  }
  if (fi === 0) {
    if (ft > 0.01) {
      const bend = curl * ft * 0.85;
      out[0] = lx;
      out[1] = ly - Math.sin(bend) * ft * 6.0;
      out[2] = lz - (1 - Math.cos(bend)) * ft * 4.5;
    } else {
      out[0] = lx;
      out[1] = ly;
      out[2] = lz;
    }
    return;
  }
  let af = (lx - wr0[0]) * side;
  let ap = -(ly - wr0[1]);
  const kF = 22.5;
  const pF = 34.0;
  if (af > kF) {
    const th1 = curl * 0.86;
    const th2 = curl * 1.25;
    const d1 = Math.min(af - kF, pF - kF);
    const d2 = Math.max(0, af - pF);
    const thick = ap + 4.0;
    const c1 = Math.cos(th1);
    const s1 = Math.sin(th1);
    const end1F = kF + d1 * c1;
    const end1P = -4.0 + d1 * s1;
    const thThick = d2 > 0 ? th1 + th2 * smoothstep(0, 3.0, d2) : th1;
    const cT = Math.cos(thThick);
    const sT = Math.sin(thThick);
    if (d2 === 0) {
      af = end1F - thick * sT;
      ap = end1P + thick * cT;
    } else {
      const c2 = Math.cos(th1 + th2);
      const s2 = Math.sin(th1 + th2);
      af = end1F + d2 * c2 - thick * sT;
      ap = end1P + d2 * s2 + thick * cT;
    }
  }
  out[0] = wr0[0] + af * side;
  out[1] = wr0[1] - ap;
  out[2] = lz;
}

// Reference Female Base canonical arm basis for converting `ArmChoreoKinematics` into world targets
const _fbSh: Vec3 = [54, 57.5, -14];
const _fbEl: Vec3 = [110.8, -21.6, -17.6];
const _fbWr: Vec3 = [149.3, -71.9, 3.9];
const _fbArmAx: Vec3 = (() => {
  const dx = _fbEl[0] - _fbSh[0], dy = _fbEl[1] - _fbSh[1], dz = _fbEl[2] - _fbSh[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  return [dx / l, dy / l, dz / l];
})();
const _fbForeAx: Vec3 = (() => {
  const dx = _fbWr[0] - _fbEl[0], dy = _fbWr[1] - _fbEl[1], dz = _fbWr[2] - _fbEl[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  return [dx / l, dy / l, dz / l];
})();
const _fbElbAx: Vec3 = (() => {
  let cx = _fbArmAx[1] * _fbForeAx[2] - _fbArmAx[2] * _fbForeAx[1];
  let cy = _fbArmAx[2] * _fbForeAx[0] - _fbArmAx[0] * _fbForeAx[2];
  let cz = _fbArmAx[0] * _fbForeAx[1] - _fbArmAx[1] * _fbForeAx[0];
  let l = Math.hypot(cx, cy, cz) || 1;
  cx /= l; cy /= l; cz /= l;
  const czCheck = cx * _fbForeAx[1] - cy * _fbForeAx[0];
  if (czCheck < 0) { cx = -cx; cy = -cy; cz = -cz; }
  return [cx, cy, cz];
})();
const _fbHandFwd: Vec3 = (() => {
  const l = Math.hypot(0.675, -0.732, 0.092);
  return [0.675 / l, -0.732 / l, 0.092 / l];
})();
const _fbPalmIn: Vec3 = (() => {
  const l = Math.hypot(-0.736, -0.676, 0.033);
  return [-0.736 / l, -0.676 / l, 0.033 / l];
})();
const _fbWrAx: Vec3 = (() => {
  const cx = _fbHandFwd[1] * _fbPalmIn[2] - _fbHandFwd[2] * _fbPalmIn[1];
  const cy = _fbHandFwd[2] * _fbPalmIn[0] - _fbHandFwd[0] * _fbPalmIn[2];
  const cz = _fbHandFwd[0] * _fbPalmIn[1] - _fbHandFwd[1] * _fbPalmIn[0];
  const l = Math.hypot(cx, cy, cz) || 1;
  return [cx / l, cy / l, cz / l];
})();
const _fbSwingAx: Vec3 = [0, 0, 1];
const _fbTmpV: [number, number, number] = [0, 0, 0];

function rotVecOriginInPlace(
  vx: number,
  vy: number,
  vz: number,
  axis: Vec3,
  ang: number,
  out: [number, number, number]
): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const kx = axis[0], ky = axis[1], kz = axis[2];
  const dot = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;
  out[0] = vx * c + cx * s + kx * dot * (1 - c);
  out[1] = vy * c + cy * s + ky * dot * (1 - c);
  out[2] = vz * c + cz * s + kz * dot * (1 - c);
}

function evalCanonicalArmTargets(
  armK: ArmChoreoKinematics,
  side: 1 | -1,
  outFDir: Vec3,
  outHFwd: Vec3,
  outHPam: Vec3
): void {
  const cy = Math.cos(armK.clavProtY);
  const sy = Math.sin(armK.clavProtY);
  const cz = Math.cos(-armK.clavElevZ);
  const sz = Math.sin(-armK.clavElevZ);
  const x1 = armK.dirX * cy + armK.dirZ * sy;
  const y1 = armK.dirY;
  const z1 = -armK.dirX * sy + armK.dirZ * cy;
  const lx = x1 * cz - y1 * sz;
  const ly = x1 * sz + y1 * cz;
  const lz = z1;
  const swingAng = computeSwingAxisAngle(_fbArmAx, lx, ly, lz, _fbSwingAx as [number, number, number]);

  const xVec = (v0: Vec3, level: number, dst: Vec3) => {
    let x = v0[0], y = v0[1], z = v0[2];
    if (level >= 4 && Math.abs(armK.wrist) > 1e-5) {
      rotVecOriginInPlace(x, y, z, _fbWrAx, armK.wrist, _fbTmpV);
      x = _fbTmpV[0]; y = _fbTmpV[1]; z = _fbTmpV[2];
    }
    if (level >= 3 && Math.abs(armK.forearmTwist) > 1e-5) {
      rotVecOriginInPlace(x, y, z, _fbForeAx, armK.forearmTwist, _fbTmpV);
      x = _fbTmpV[0]; y = _fbTmpV[1]; z = _fbTmpV[2];
    }
    if (level >= 2 && Math.abs(armK.elbow) > 1e-5) {
      rotVecOriginInPlace(x, y, z, _fbElbAx, armK.elbow, _fbTmpV);
      x = _fbTmpV[0]; y = _fbTmpV[1]; z = _fbTmpV[2];
    }
    if (level >= 1 && Math.abs(armK.humeralTwist) > 1e-5) {
      rotVecOriginInPlace(x, y, z, _fbArmAx, armK.humeralTwist, _fbTmpV);
      x = _fbTmpV[0]; y = _fbTmpV[1]; z = _fbTmpV[2];
    }
    if (level >= 1 && swingAng > 1e-5) {
      rotVecOriginInPlace(x, y, z, _fbSwingAx, swingAng, _fbTmpV);
      x = _fbTmpV[0]; y = _fbTmpV[1]; z = _fbTmpV[2];
    }
    if (Math.abs(armK.clavElevZ) > 1e-5) {
      const ca = Math.cos(armK.clavElevZ), sa = Math.sin(armK.clavElevZ);
      const nx = x * ca - y * sa, ny = x * sa + y * ca;
      x = nx; y = ny;
    }
    if (Math.abs(armK.clavProtY) > 1e-5) {
      const ca = Math.cos(-armK.clavProtY), sa = Math.sin(-armK.clavProtY);
      const nx = x * ca + z * sa, nz = -x * sa + z * ca;
      x = nx; z = nz;
    }
    const l = Math.hypot(x, y, z) || 1;
    dst[0] = (x / l) * side;
    dst[1] = y / l;
    dst[2] = z / l;
  };

  xVec(_fbForeAx, 2, outFDir);
  xVec(_fbHandFwd, 4, outHFwd);
  xVec(_fbPalmIn, 4, outHPam);
}

/**
 * Computes Witch Hat choreography offset & rotation for `armSeq`:
 * 1. Grab hat on head (u: 0..0.14)
 * 2. Carry hat forward in front of torso (u: 0.14..0.28)
 * 3. Release & leave hat floating mid-air while performing Y -> M (YMCA) (u: 0.28..0.88)
 * 4. Catch & return hat smoothly onto head (u: 0.88..1.00)
 */
const _hatChoreoOut = { dx: 0, dy: 0, dz: 0, pitch: 0, roll: 0, yaw: 0, detached: false };
function computeHatChoreoOffset(u: number, animTime: number) {
  let carry = 0;
  if (u >= 0.14 && u < 0.28) {
    carry = smoothstep(0.14, 0.28, u);
  } else if (u >= 0.28 && u < 0.88) {
    carry = 1;
  } else if (u >= 0.88) {
    carry = 1 - smoothstep(0.88, 0.96, u);
  }
  const floatW = smoothstep(0.26, 0.34, u) * (1 - smoothstep(0.86, 0.92, u));
  const grabLift = smoothstep(0.08, 0.14, u) * (1 - smoothstep(0.14, 0.22, u)) * 5.0;
  const hoverY = floatW * Math.sin(animTime * 3.6) * 3.0;

  _hatChoreoOut.dx = 0;
  // Drops brim to waist/chest front (Y ~ -56, tilted cone tip ~ +14, 100% clear of face & M hands on head!)
  _hatChoreoOut.dy = lerp(grabLift, -128.0, carry) + hoverY;
  _hatChoreoOut.dz = lerp(0, 86.0, carry) + floatW * Math.cos(animTime * 2.4) * 1.5;
  _hatChoreoOut.pitch = carry * 0.44 + floatW * Math.sin(animTime * 2.6) * 0.05;
  _hatChoreoOut.roll = floatW * Math.cos(animTime * 2.1) * 0.06;
  _hatChoreoOut.yaw = floatW * Math.sin(animTime * 1.7) * 0.18;
  _hatChoreoOut.detached = carry > 0.05;
  return _hatChoreoOut;
}

let _seamScratchX_unused = 0; // sentinel marker keep clean
void _seamScratchX_unused;

function computeSwingAxisAngle(
  fromDir: Vec3,
  tx: number,
  ty: number,
  tz: number,
  outAxis: [number, number, number]
): number {
  const dot = clamp(fromDir[0] * tx + fromDir[1] * ty + fromDir[2] * tz, -1, 1);
  const ang = Math.acos(dot);
  let cx = fromDir[1] * tz - fromDir[2] * ty;
  let cy = fromDir[2] * tx - fromDir[0] * tz;
  let cz = fromDir[0] * ty - fromDir[1] * tx;
  const cl = Math.hypot(cx, cy, cz);
  if (cl < 1e-5) {
    outAxis[0] = 0;
    outAxis[1] = 0;
    outAxis[2] = 1;
  } else {
    outAxis[0] = cx / cl;
    outAxis[1] = cy / cl;
    outAxis[2] = cz / cl;
  }
  return ang;
}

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
  out: [number, number, number],
  angHipZ = 0,
  angHipY = 0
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

  let rxOut = px;
  let ryOut = ry;
  let rzOut = rz;
  if (wHip > 1e-4 && (Math.abs(angHipZ) > 1e-4 || Math.abs(angHipY) > 1e-4)) {
    const hx = lRig.hip[0];
    const hy = lRig.hip[1];
    const hz = lRig.hip[2];
    let dx = rxOut - hx;
    let dy = ryOut - hy;
    let dz = rzOut - hz;
    if (Math.abs(angHipY) > 1e-4) {
      const ay = angHipY * wHip;
      const cy = Math.cos(ay);
      const sy = Math.sin(ay);
      const nx = dx * cy + dz * sy;
      const nz = -dx * sy + dz * cy;
      dx = nx;
      dz = nz;
    }
    if (Math.abs(angHipZ) > 1e-4) {
      const az = sideSign * angHipZ * wHip;
      const cz = Math.cos(az);
      const sz = Math.sin(az);
      const nx = dx * cz - dy * sz;
      const ny = dx * sz + dy * cz;
      dx = nx;
      dy = ny;
    }
    rxOut = hx + dx;
    ryOut = hy + dy;
    rzOut = hz + dz;
  }

  out[0] = rxOut;
  out[1] = ryOut;
  out[2] = rzOut;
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

  // Low-Poly Repeating-Quad body flows through the unified deform + morphs + 5-finger LBS + liveRigPose pipeline.

  // Custom full-character remodeled meshes (e.g., Maga Astral / Mono Monet) keep exact sculpted geometry
  // while animating full 3D bone rig (2-bone arm IK, fingers, spine, legs/boots, floating witch hat & facial expressions).
  if (shell.preserveRestGeometry) {
    const tRig = getOrBuildTexturedRig(shell);
    const liveRig = ensureLiveRigPose(shell);
    const floorY = tRig.floorY;
    const isWalk = action === 'walk';
    const isJumpAct = action === 'jump' || action === 'jump2';
    const jumpKTex = isJumpAct ? computeJumpKinematics(t, action) : null;
    const lieKTex = action === 'lie' ? computeLieKinematics(t) : null;
    const lie2KTex = action === 'lie2' ? computeLie2Kinematics(t) : null;
    const armKTex = isArmAction(action) ? computeArmChoreoKinematics(action, t) : null;
    const jjKTex = action === 'jumpingJack' ? computeJumpingJackLegKinematics(t) : null;

    const walkPhaseT = t * WALK_OMEGA;
    const walkSinT = Math.sin(walkPhaseT);
    const walkLagSinT = Math.sin(walkPhaseT - 0.35);
    const walkTorsoT = isWalk ? computeWalkTorsoKinematics(walkPhaseT) : null;
    const walkLegL = isWalk ? computeWalkLegAngles(walkPhaseT) : null;
    const walkLegR = isWalk ? computeWalkLegAngles(walkPhaseT + Math.PI) : null;

    const pelvisOffsetY = walkTorsoT
      ? walkTorsoT.pelvisY
      : jumpKTex
      ? jumpKTex.pelvisY * 0.72
      : jjKTex
      ? jjKTex.pelvisY * 0.72
      : action === 'sit'
      ? -72
      : 0;
    const pelvisOffsetX = walkTorsoT ? walkTorsoT.pelvisX : 0;
    const swayRoll = isWalk ? Math.sin(walkPhaseT) * 0.028 : 0;
    const breathScaleY = breathEnabled ? 1 + breath * 0.0028 : 1;
    const breathScaleXZ = breathEnabled ? 1 - breath * 0.0012 : 1;
    const cosR = swayRoll !== 0 ? Math.cos(swayRoll) : 1;
    const sinR = swayRoll !== 0 ? Math.sin(swayRoll) : 0;

    // 1. Compute Staff Transform first so Right Hand IK locks cleanly to Staff Grip during `staffSpin`
    const armLen1 = tRig.armLen1;
    const armLen2 = tRig.armLen2;
    const uSeq = armKTex ? armKTex.u : 0;
    const hasManualHand =
      handPose.animate ||
      handPose.thumb > 0.01 ||
      handPose.index > 0.01 ||
      handPose.middle > 0.01 ||
      handPose.ring > 0.01 ||
      handPose.pinky > 0.01;
    const armBlend =
      armKTex || isWalk || isJumpAct || action === 'sit' || action === 'lie' || action === 'lie2'
        ? 1
        : hasManualHand
        ? 0.001
        : 0;

    let spinePitchTex = armKTex ? armKTex.spinePitch : walkTorsoT ? walkTorsoT.spinePitch : 0;
    let spineYawTex = walkTorsoT ? walkTorsoT.spineYaw : 0;
    let headPitchTex = armKTex ? armKTex.headPitch : walkTorsoT ? walkTorsoT.headPitch : 0;

    const parkStaff =
      action === 'heartHead' ||
      action === 'armSeq' ||
      action === 'clapFront' ||
      action === 'armsUp' ||
      action === 'jumpingJack';
    let staffDx = parkStaff ? -22 : 0;
    let staffDy = (parkStaff ? 14 : 0) + Math.sin(t * 2.2) * (parkStaff ? 2.5 : 1.6);
    let staffDz = parkStaff ? -26 : 0;
    let staffPitch = 0;
    let staffRoll = parkStaff ? 0.10 : Math.sin(t * 1.4) * 0.02;
    let staffYaw = 0;
    let staffGripBlend = 0;

    if (action === 'staffSpin') {
      // [u, dx, dy, dz, pitch, roll, yaw]
      // Stay stationary at [0..0.12] and [0.88..1.0] so Right hand cleanly grabs/releases the explicit Staff Grip socket!
      const staffPts: Array<[number, number, number, number, number, number, number]> = [
        [0.0,  0,  0,   0,  0.00,  0.00, 0.0],
        [0.12, 0,  0,   0,  0.00,  0.00, 0.0],
        [0.24, 34, 18, 48,  0.34, -0.32, 1.2],
        [0.38, 44, 28, 56,  0.54, -0.44, 3.2],
        [0.52, 26, 32, 52,  0.28,  0.42, Math.PI * 2],
        [0.74, 26, 32, 52,  0.28,  0.42, Math.PI * 2],
        [0.88, 0,  0,   0,  0.00,  0.00, Math.PI * 2],
        [1.0,  0,  0,   0,  0.00,  0.00, Math.PI * 2],
      ];
      let sSeg = 0;
      for (let k = 0; k < staffPts.length - 1; k++) {
        if (uSeq >= staffPts[k][0] && uSeq <= staffPts[k + 1][0]) {
          sSeg = k;
          break;
        }
      }
      const sa = staffPts[sSeg];
      const sb = staffPts[sSeg + 1];
      const ss = smoothstep(sa[0], sb[0], uSeq);
      staffGripBlend = smoothstep(0.07, 0.13, uSeq) * (1 - smoothstep(0.87, 0.93, uSeq));
      staffDx = lerp(sa[1], sb[1], ss);
      staffDy = lerp(sa[2], sb[2], ss) + Math.sin(t * 4.2) * 1.1 * staffGripBlend;
      staffDz = lerp(sa[3], sb[3], ss);
      staffPitch = lerp(sa[4], sb[4], ss);
      staffRoll = lerp(sa[5], sb[5], ss);
      staffYaw = lerp(sa[6], sb[6], ss);
    } else if (isWalk) {
      staffDy = 4 + Math.sin(walkPhaseT * 2) * 2.4;
      staffPitch = Math.sin(walkPhaseT) * 0.06;
    } else if (jumpKTex) {
      staffDy = Math.max(0, -jumpKTex.pelvisY * 0.14) + 6;
      staffPitch = -jumpKTex.angShoulder * 0.12;
    }

    const transformStaffPt = (px: number, py: number, pz: number, out: Vec3) => {
      let hx = px - tRig.staffPivot[0];
      let hy = py - tRig.staffPivot[1];
      let hz = pz - tRig.staffPivot[2];
      // Spin around local shaft axis (Y) first so crescent twirls cleanly in hand
      if (Math.abs(staffYaw) > 1e-5) {
        const cy = Math.cos(staffYaw), sy = Math.sin(staffYaw);
        const nx = hx * cy + hz * sy;
        const nz = -hx * sy + hz * cy;
        hx = nx; hz = nz;
      }
      if (Math.abs(staffPitch) > 1e-5) {
        const cp = Math.cos(staffPitch), sp = Math.sin(staffPitch);
        const ny = hy * cp - hz * sp;
        const nz = hy * sp + hz * cp;
        hy = ny; hz = nz;
      }
      if (Math.abs(staffRoll) > 1e-5) {
        const cr = Math.cos(staffRoll), sr = Math.sin(staffRoll);
        const nx = hx * cr - hy * sr;
        const ny = hx * sr + hy * cr;
        hx = nx; hy = ny;
      }
      out[0] = tRig.staffPivot[0] + hx + staffDx;
      out[1] = tRig.staffPivot[1] + hy + staffDy;
      out[2] = tRig.staffPivot[2] + hz + staffDz;
    };

    // 2. Solve Left & Right Arm Target Joints (Wrist + Pole + Palm)
    let wrLx = tRig.wrL[0], wrLy = tRig.wrL[1], wrLz = tRig.wrL[2];
    let wrRx = tRig.wrR[0], wrRy = tRig.wrR[1], wrRz = tRig.wrR[2];
    let poleLx = 1, poleLy = -0.35, poleLz = 0.25;
    let poleRx = -1, poleRy = -0.35, poleRz = 0.25;
    let clavLift = 0;

    if (action === 'staffSpin' && armKTex) {
      // Explicit Staff Grip Socket (`staffPivot + staffOffset`) & Shaft Axis (`staffUpW`)
      const handReach = smoothstep(0.0, 0.12, uSeq) * (1 - smoothstep(0.88, 1.0, uSeq));
      const castHold = smoothstep(0.36, 0.52, uSeq) * (1 - smoothstep(0.74, 0.90, uSeq));
      spinePitchTex = lerp(0, -0.05, castHold);
      headPitchTex = lerp(0, -0.04, castHold);
      clavLift = lerp(0, 5, Math.max(handReach, castHold));

      const gripWX = tRig.staffPivot[0] + staffDx;
      const gripWY = tRig.staffPivot[1] + staffDy;
      const gripWZ = tRig.staffPivot[2] + staffDz;
      const cp = Math.cos(staffPitch), sp = Math.sin(staffPitch);
      const cr = Math.cos(staffRoll), sr = Math.sin(staffRoll);
      const upX = -cp * sr;
      const upY = cp * cr;
      const upZ = sp;

      // Counter-rotate grip & shaft axis into pre-spine coordinates so Stage F (`spinePitchTex`) lands hand pocket 1:1 onto Staff Grip
      let gripPreY = gripWY;
      let gripPreZ = gripWZ;
      const upPreX = upX;
      let upPreY = upY;
      let upPreZ = upZ;
      if (Math.abs(spinePitchTex) > 1e-4) {
        const [gy, gz] = rotAroundPivotX(gripWY, gripWZ, -96, tRig.cz, -spinePitchTex);
        gripPreY = gy;
        gripPreZ = gz;
        const cs = Math.cos(-spinePitchTex), ss = Math.sin(-spinePitchTex);
        upPreY = upY * cs - upZ * ss;
        upPreZ = upY * ss + upZ * cs;
      }

      // Fingers wrap forward-inward (+Z, +X) perpendicular to shaft axis;
      // Setting targetPam = staffUpW x targetFwd guarantees (targetPam x targetFwd)*(-1) === +staffUpW (Thumb UP, Palm INWARD!)
      const prefX = 0.36, prefY = 0.0, prefZ = 0.933;
      const fDot = prefX * upPreX + prefY * upPreY + prefZ * upPreZ;
      let tFx = prefX - fDot * upPreX;
      let tFy = prefY - fDot * upPreY;
      let tFz = prefZ - fDot * upPreZ;
      const tFl = Math.hypot(tFx, tFy, tFz) || 1;
      tFx /= tFl; tFy /= tFl; tFz /= tFl;

      const tPx = upPreY * tFz - upPreZ * tFy;
      const tPy = upPreZ * tFx - upPreX * tFz;
      const tPz = upPreX * tFy - upPreY * tFx;

      let fRx = lerp(-1, tFx, handReach);
      let fRy = lerp(0, tFy, handReach);
      let fRz = lerp(0, tFz, handReach);
      const fRl = Math.hypot(fRx, fRy, fRz) || 1;
      fRx /= fRl; fRy /= fRl; fRz /= fRl;

      let pRx = lerp(0, tPx, handReach);
      let pRy = lerp(-1, tPy, handReach);
      let pRz = lerp(0, tPz, handReach);
      const pDot = pRx * fRx + pRy * fRy + pRz * fRz;
      pRx -= pDot * fRx;
      pRy -= pDot * fRy;
      pRz -= pDot * fRz;
      const pRl = Math.hypot(pRx, pRy, pRz) || 1;
      pRx /= pRl; pRy /= pRl; pRz /= pRl;

      _texHFwdR[0] = fRx; _texHFwdR[1] = fRy; _texHFwdR[2] = fRz;
      _texHPamR[0] = pRx; _texHPamR[1] = pRy; _texHPamR[2] = pRz;

      // Exact Hand Grip Pocket (`aF=23.0, aP=5.5` in wrist-local T-pose) locks palm & curled fingers around r=3.8u shaft
      wrRx = lerp(tRig.wrR[0], gripWX - fRx * 23.0 - pRx * 5.5, handReach);
      wrRy = lerp(tRig.wrR[1], gripPreY - fRy * 23.0 - pRy * 5.5, handReach);
      wrRz = lerp(tRig.wrR[2], gripPreZ - fRz * 23.0 - pRz * 5.5, handReach);
      poleRx = -0.82;
      poleRy = -0.52;
      poleRz = -0.22;

      // Left arm lifts smoothly to channel lunar magic toward the crescent head
      wrLx = lerp(tRig.wrL[0], tRig.cx + 42, castHold);
      wrLy = lerp(tRig.wrL[1], 14, castHold);
      wrLz = lerp(tRig.wrL[2], tRig.cz + 68, castHold);
      poleLx = 0.88;
      poleLy = -0.35;
      poleLz = 0.15;
      _texHFwdL[0] = lerp(1, -0.58, castHold);
      _texHFwdL[1] = lerp(0, 0.42, castHold);
      _texHFwdL[2] = lerp(0, 0.69, castHold);
      _texHPamL[0] = lerp(0, -0.40, castHold);
      _texHPamL[1] = lerp(-1, 0.72, castHold);
      _texHPamL[2] = lerp(0, -0.56, castHold);
    } else if (action === 'heartHead' && armKTex) {
      // Coração à Frente: elbows comfortably forward-out, wrists in front of chest forming a heart!
      const prep = smoothstep(0.0, 0.44, uSeq) * (1 - smoothstep(0.76, 1.0, uSeq));
      const hold = smoothstep(0.24, 0.46, uSeq) * (1 - smoothstep(0.74, 0.94, uSeq));
      wrLx = lerp(tRig.wrL[0], tRig.cx + 24.5, prep);
      wrLy = lerp(tRig.wrL[1], tRig.shL[1] - 13.0, prep);
      wrLz = lerp(tRig.wrL[2], tRig.chestFrontZ + 31.0, prep);
      wrRx = lerp(tRig.wrR[0], tRig.cx - 24.5, prep);
      wrRy = lerp(tRig.wrR[1], tRig.shR[1] - 13.0, prep);
      wrRz = lerp(tRig.wrR[2], tRig.chestFrontZ + 31.0, prep);
      poleLx = lerp(0.5, 1.0, hold);
      poleLy = -0.46;
      poleLz = 0.34;
      poleRx = -poleLx;
      poleRy = -0.46;
      poleRz = 0.34;
      _texHFwdL[0] = lerp(1, -0.78, prep);
      _texHFwdL[1] = lerp(0, 0.16, prep);
      _texHFwdL[2] = lerp(0, 0.60, prep);
      _texHPamL[0] = lerp(0, -0.62, prep);
      _texHPamL[1] = lerp(-1, -0.58, prep);
      _texHPamL[2] = lerp(0, -0.52, prep);
      _texHFwdR[0] = -_texHFwdL[0];
      _texHFwdR[1] = _texHFwdL[1];
      _texHFwdR[2] = _texHFwdL[2];
      _texHPamR[0] = -_texHPamL[0];
      _texHPamR[1] = _texHPamL[1];
      _texHPamR[2] = _texHPamL[2];
    } else if (action === 'armSeq' && armKTex) {
      // Coreografia:
      // 0.00..0.15 Pegar Chapéu -> 0.15..0.29 Trazer pra Frente -> 0.29..0.41 Soltar (Flutuando)
      // 0.41..0.55 Abrir em Y -> 0.55..0.87 Pose M (YMCA) com Dedos na Cabeça -> 0.87..1.00 Recolocar Chapéu
      const sampleWristSeq = (u: number): [number, number, number, number, number, number, number, number, number, number] => {
        // [wrAbsDx, wrY, wrZ, poleY, poleZ, hfX, hfY, hfZ, clavLift, palmDownY]
        const pts: Array<[number, number, number, number, number, number, number, number, number, number, number]> = [
          [0.0,  148.3, -9.8,  tRig.cz - 0.5, -0.25, 0.25,  1.0,   0.0,   0.0,  0.0,  -1.0],
          [0.1,  56.0,  64.0,  tRig.cz + 10,  0.30,  0.45,  -0.78, 0.58, -0.22, 10.0, -0.5],
          [0.15, 56.0,  64.0,  tRig.cz + 10,  0.30,  0.45,  -0.78, 0.58, -0.22, 10.0, -0.5],
          [0.26, 49.0,  -48.0, tRig.cz + 68, -0.42,  0.38,  -0.68, 0.12,  0.72, 2.0,  -0.7],
          [0.31, 49.0,  -48.0, tRig.cz + 68, -0.42,  0.38,  -0.68, 0.12,  0.72, 2.0,  -0.7],
          [0.40, 82.0,  -26.0, tRig.cz + 46, -0.22,  0.42,  0.55,  0.20,  0.81, 3.0,  -0.2],
          [0.51, 98.0,  68.0,  tRig.cz + 12,  0.35,  0.22,  0.65,  0.74,  0.16, 11.0,  0.3],
          [0.62, 35.0,  tRig.headCrownY + 2, tRig.cz + 8, 0.85, 0.10, -0.96, -0.24, 0.08, 13.0, -0.95],
          [0.85, 35.0,  tRig.headCrownY + 2, tRig.cz + 8, 0.85, 0.10, -0.96, -0.24, 0.08, 13.0, -0.95],
          [0.92, 49.0,  -48.0, tRig.cz + 68, -0.42,  0.38,  -0.68, 0.12,  0.72, 2.0,  -0.7],
          [0.96, 56.0,  64.0,  tRig.cz + 10,  0.30,  0.45,  -0.78, 0.58, -0.22, 10.0, -0.5],
          [1.0,  148.3, -9.8,  tRig.cz - 0.5, -0.25, 0.25,  1.0,   0.0,   0.0,  0.0,  -1.0],
        ];
        let seg = 0;
        for (let k = 0; k < pts.length - 1; k++) {
          if (u >= pts[k][0] && u <= pts[k + 1][0]) { seg = k; break; }
        }
        const a = pts[seg], b = pts[seg + 1];
        const s = smoothstep(a[0], b[0], u);
        return [
          lerp(a[1], b[1], s),
          lerp(a[2], b[2], s),
          lerp(a[3], b[3], s),
          lerp(a[4], b[4], s),
          lerp(a[5], b[5], s),
          lerp(a[6], b[6], s),
          lerp(a[7], b[7], s),
          lerp(a[8], b[8], s),
          lerp(a[9], b[9], s),
          lerp(a[10], b[10], s),
        ];
      };
      const sVal = sampleWristSeq(uSeq);
      wrLx = tRig.cx + sVal[0];
      wrLy = sVal[1];
      wrLz = sVal[2];
      wrRx = tRig.cx - sVal[0];
      wrRy = sVal[1];
      wrRz = sVal[2];
      poleLx = 1.0;
      poleLy = sVal[3];
      poleLz = sVal[4];
      poleRx = -1.0;
      poleRy = sVal[3];
      poleRz = sVal[4];
      clavLift = sVal[8];
      _texHFwdL[0] = sVal[5];
      _texHFwdL[1] = sVal[6];
      _texHFwdL[2] = sVal[7];
      _texHPamL[0] = -0.25 * sVal[5];
      _texHPamL[1] = sVal[9];
      _texHPamL[2] = 0.22;
      _texHFwdR[0] = -sVal[5];
      _texHFwdR[1] = sVal[6];
      _texHFwdR[2] = sVal[7];
      _texHPamR[0] = -_texHPamL[0];
      _texHPamR[1] = _texHPamL[1];
      _texHPamR[2] = _texHPamL[2];
    } else if (armKTex) {
      // Other Arm Choreographies (armT, clapFront, armsUp, jumpingJack) mapped accurately from canonical targets!
      clavLift = clamp(armKTex.clavElevZ * 42, -4, 14);
      evalCanonicalArmTargets(armKTex, 1, _texRefOutA, _texHFwdL, _texHPamL);
      wrLx = tRig.shL[0] + armKTex.dirX * armLen1 + _texRefOutA[0] * armLen2;
      wrLy = tRig.shL[1] + clavLift + armKTex.dirY * armLen1 + _texRefOutA[1] * armLen2;
      wrLz = tRig.shL[2] + armKTex.dirZ * armLen1 + _texRefOutA[2] * armLen2;
      poleLx = armKTex.dirX;
      poleLy = armKTex.dirY;
      poleLz = armKTex.dirZ;

      evalCanonicalArmTargets(armKTex, -1, _texRefOutB, _texHFwdR, _texHPamR);
      wrRx = tRig.shR[0] - armKTex.dirX * armLen1 + _texRefOutB[0] * armLen2;
      wrRy = tRig.shR[1] + clavLift + armKTex.dirY * armLen1 + _texRefOutB[1] * armLen2;
      wrRz = tRig.shR[2] + armKTex.dirZ * armLen1 + _texRefOutB[2] * armLen2;
      poleRx = -armKTex.dirX;
      poleRy = armKTex.dirY;
      poleRz = armKTex.dirZ;
    } else if (isWalk) {
      // Natural lower-relaxed walking arm swing with -0.35 rad pendulum phase lag on forearm/wrist
      const swingL = -(walkSinT * 15 + walkLagSinT * 13);
      const swingR = walkSinT * 15 + walkLagSinT * 13;
      const liftL = Math.max(0, -walkLagSinT) * 7.5;
      const liftR = Math.max(0, walkLagSinT) * 7.5;
      wrLx = tRig.cx + 75 - Math.max(0, -walkLagSinT) * 3.5;
      wrLy = tRig.shL[1] - 78 + liftL;
      wrLz = tRig.cz + swingL + 12;
      wrRx = tRig.cx - 75 + Math.max(0, walkLagSinT) * 3.5;
      wrRy = tRig.shR[1] - 78 + liftR;
      wrRz = tRig.cz + swingR + 12;
      poleLx = 0.65; poleLy = -0.5; poleLz = -0.45;
      poleRx = -0.65; poleRy = -0.5; poleRz = -0.45;
      _texHFwdL[0] = 0.35; _texHFwdL[1] = -0.88; _texHFwdL[2] = 0.25 + clamp(swingL * 0.012, -0.35, 0.35);
      _texHPamL[0] = -0.9; _texHPamL[1] = -0.35; _texHPamL[2] = 0.0;
      _texHFwdR[0] = -0.35; _texHFwdR[1] = -0.88; _texHFwdR[2] = 0.25 + clamp(swingR * 0.012, -0.35, 0.35);
      _texHPamR[0] = 0.9; _texHPamR[1] = -0.35; _texHPamR[2] = 0.0;
    } else if (action === 'sit') {
      wrLx = tRig.cx + 58; wrLy = -82; wrLz = tRig.cz + 38;
      wrRx = tRig.cx - 58; wrRy = -82; wrRz = tRig.cz + 38;
      poleLx = 0.7; poleLy = -0.4; poleLz = -0.4;
      poleRx = -0.7; poleRy = -0.4; poleRz = -0.4;
      _texHFwdL[0] = -0.25; _texHFwdL[1] = -0.45; _texHFwdL[2] = 0.85;
      _texHPamL[0] = -0.2; _texHPamL[1] = -0.95; _texHPamL[2] = -0.2;
      _texHFwdR[0] = 0.25; _texHFwdR[1] = -0.45; _texHFwdR[2] = 0.85;
      _texHPamR[0] = 0.2; _texHPamR[1] = -0.95; _texHPamR[2] = -0.2;
    } else if (jumpKTex) {
      const throwY = -jumpKTex.angShoulder * 46;
      wrLx = tRig.cx + 88; wrLy = tRig.shL[1] - 48 + throwY; wrLz = tRig.cz + 28;
      wrRx = tRig.cx - 88; wrRy = tRig.shR[1] - 48 + throwY; wrRz = tRig.cz + 28;
      poleLx = 0.75; poleLy = -0.4; poleLz = -0.3;
      poleRx = -0.75; poleRy = -0.4; poleRz = -0.3;
      _texHFwdL[0] = 0.55; _texHFwdL[1] = -0.4 + clamp(throwY * 0.014, -0.5, 0.7); _texHFwdL[2] = 0.35;
      _texHPamL[0] = -0.4; _texHPamL[1] = -0.9; _texHPamL[2] = 0.0;
      _texHFwdR[0] = -0.55; _texHFwdR[1] = _texHFwdL[1]; _texHFwdR[2] = 0.35;
      _texHPamR[0] = 0.4; _texHPamR[1] = -0.9; _texHPamR[2] = 0.0;
    }

    const effShL: Vec3 = [tRig.shL[0], tRig.shL[1] + clavLift, tRig.shL[2]];
    const effShR: Vec3 = [tRig.shR[0], tRig.shR[1] + clavLift, tRig.shR[2]];

    if (armBlend >= 0.5) {
      solveTwoBoneIKInto(
        effShL,
        [wrLx, wrLy, wrLz],
        [poleLx, poleLy, poleLz],
        armLen1,
        armLen2,
        _texElL,
        _texWrL,
        _texUAxL,
        _texFAxL
      );
      solveTwoBoneIKInto(
        effShR,
        [wrRx, wrRy, wrRz],
        [poleRx, poleRy, poleRz],
        armLen1,
        armLen2,
        _texElR,
        _texWrR,
        _texUAxR,
        _texFAxR
      );
    } else {
      setVec3(_texElL, tRig.elL[0], tRig.elL[1], tRig.elL[2]);
      setVec3(_texWrL, tRig.wrL[0], tRig.wrL[1], tRig.wrL[2]);
      setVec3(_texUAxL, 1, 0, 0);
      setVec3(_texFAxL, 1, 0, 0);
      setVec3(_texHFwdL, 1, 0, 0);
      setVec3(_texHPamL, 0, -1, 0);

      setVec3(_texElR, tRig.elR[0], tRig.elR[1], tRig.elR[2]);
      setVec3(_texWrR, tRig.wrR[0], tRig.wrR[1], tRig.wrR[2]);
      setVec3(_texUAxR, -1, 0, 0);
      setVec3(_texFAxR, -1, 0, 0);
      setVec3(_texHFwdR, -1, 0, 0);
      setVec3(_texHPamR, 0, -1, 0);
    }

    // Orthonormalize upper & forearm bases for rigid LBS segments
    const buildSegmentFrame = (dir: Vec3, hintY: number, hintZ: number, outUp: Vec3, outZ: Vec3) => {
      const dx = dir[0], dy = dir[1], dz = dir[2];
      const dotH = dx * 0 + dy * hintY + dz * hintZ;
      let uy = hintY - dotH * dy;
      let ux = -dotH * dx;
      let uz = hintZ - dotH * dz;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-4) {
        ux = 0; uy = 0; uz = 1;
        const d2 = dy * uy + dz * uz;
        ux -= d2 * dx; uy -= d2 * dy; uz -= d2 * dz;
        ul = Math.hypot(ux, uy, uz) || 1;
      }
      outUp[0] = ux / ul;
      outUp[1] = uy / ul;
      outUp[2] = uz / ul;
      // Z axis orthogonal to (dir, outUp)
      const zx = dy * outUp[2] - dz * outUp[1];
      const zy = dz * outUp[0] - dx * outUp[2];
      const zz = dx * outUp[1] - dy * outUp[0];
      const zl = Math.hypot(zx, zy, zz) || 1;
      outZ[0] = zx / zl;
      outZ[1] = zy / zl;
      outZ[2] = zz / zl;
    };
    const _uUpL: Vec3 = [0, 1, 0], _uZL: Vec3 = [0, 0, 1];
    const _fUpL: Vec3 = [0, 1, 0], _fZL: Vec3 = [0, 0, 1];
    const _uUpR: Vec3 = [0, 1, 0], _uZR: Vec3 = [0, 0, 1];
    const _fUpR: Vec3 = [0, 1, 0], _fZR: Vec3 = [0, 0, 1];
    buildSegmentFrame(_texUAxL, 0.92, 0.35, _uUpL, _uZL);
    buildSegmentFrame(_texFAxL, 0.92, 0.35, _fUpL, _fZL);
    buildSegmentFrame(_texUAxR, 0.92, 0.35, _uUpR, _uZR);
    buildSegmentFrame(_texFAxR, 0.92, 0.35, _fUpR, _fZR);

    // Finger curls blended with user handPose + staff grip on Right hand during `staffSpin`
    let fThumb = clamp(handPose.thumb, 0, 1);
    let fIndex = clamp(handPose.index, 0, 1);
    let fMiddle = clamp(handPose.middle, 0, 1);
    let fRing = clamp(handPose.ring, 0, 1);
    let fPinky = clamp(handPose.pinky, 0, 1);
    if (handPose.animate) {
      const cycle = t * 2.4;
      const wave = (phase: number) => 0.5 - 0.5 * Math.cos(cycle - phase);
      fThumb = clamp(lerp(handPose.thumb * 0.4, 0.74, wave(0.0)), 0, 1);
      fIndex = clamp(lerp(handPose.index * 0.25, 0.92, wave(0.32)), 0, 1);
      fMiddle = clamp(lerp(handPose.middle * 0.25, 0.96, wave(0.58)), 0, 1);
      fRing = clamp(lerp(handPose.ring * 0.25, 0.98, wave(0.84)), 0, 1);
      fPinky = clamp(lerp(handPose.pinky * 0.25, 0.98, wave(1.1)), 0, 1);
    }
    const hBlend = action === 'staffSpin' ? 0 : armKTex ? armKTex.handBlend : 0;
    const fCurlsL = [
      lerp(fThumb, armKTex ? armKTex.fThumb : fThumb, hBlend),
      lerp(fIndex, armKTex ? armKTex.fIndex : fIndex, hBlend),
      lerp(fMiddle, armKTex ? armKTex.fMiddle : fMiddle, hBlend),
      lerp(fRing, armKTex ? armKTex.fRing : fRing, hBlend),
      lerp(fPinky, armKTex ? armKTex.fPinky : fPinky, hBlend),
    ];
    if (action === 'staffSpin') {
      const openW = smoothstep(0.30, 0.52, uSeq) * (1 - smoothstep(0.76, 0.94, uSeq));
      fCurlsL[0] = lerp(fCurlsL[0], 0.08, openW);
      fCurlsL[1] = lerp(fCurlsL[1], 0.06, openW);
      fCurlsL[2] = lerp(fCurlsL[2], 0.08, openW);
      fCurlsL[3] = lerp(fCurlsL[3], 0.14, openW);
      fCurlsL[4] = lerp(fCurlsL[4], 0.18, openW);
    }
    const fCurlsR = [
      lerp(fCurlsL[0], 0.68, staffGripBlend),
      lerp(fCurlsL[1], 0.90, staffGripBlend),
      lerp(fCurlsL[2], 0.90, staffGripBlend),
      lerp(fCurlsL[3], 0.92, staffGripBlend),
      lerp(fCurlsL[4], 0.92, staffGripBlend),
    ];

    // Leg angles (shared between Object_7 legs & arcane_boots)
    let hipAngL = 0, kneeAngL = 0, ankleAngL = 0, toeAngL = 0, hipZL = 0;
    let hipAngR = 0, kneeAngR = 0, ankleAngR = 0, toeAngR = 0, hipZR = 0;
    if (isWalk && walkLegL && walkLegR) {
      hipAngL = walkLegL.angHip * 0.88;
      kneeAngL = walkLegL.angKnee * 0.88;
      ankleAngL = walkLegL.angAnkle * 0.7;
      toeAngL = walkLegL.angToe * 0.6;
      hipAngR = walkLegR.angHip * 0.88;
      kneeAngR = walkLegR.angKnee * 0.88;
      ankleAngR = walkLegR.angAnkle * 0.7;
      toeAngR = walkLegR.angToe * 0.6;
    } else if (action === 'sit') {
      hipAngL = -1.42; kneeAngL = 1.40; ankleAngL = 0.05;
      hipAngR = -1.42; kneeAngR = 1.40; ankleAngR = 0.05;
    } else if (jumpKTex) {
      hipAngL = jumpKTex.angHip * 0.85; kneeAngL = jumpKTex.angKnee * 0.85; ankleAngL = jumpKTex.angAnkle * 0.75;
      hipAngR = hipAngL; kneeAngR = kneeAngL; ankleAngR = ankleAngL;
    } else if (jjKTex) {
      hipAngL = jjKTex.angHip * 0.7; kneeAngL = jjKTex.angKnee * 0.7; hipZL = jjKTex.angHipZ;
      hipAngR = hipAngL; kneeAngR = kneeAngL; hipZR = jjKTex.angHipZ;
    }

    // Witch Hat Choreography (only detached during `armSeq`!)
    const hatChoreo = action === 'armSeq' ? computeHatChoreoOffset(uSeq, t) : null;
    const hatDetached = Boolean(hatChoreo?.detached);

    // Expression parameters
    const smile = clamp(facePose.smile, 0, 1);
    const baseMouthOpen =
      facePose.preset === 'falando'
        ? clamp(0.18 + 0.56 * Math.abs(Math.sin(t * 8.4) * (0.65 + 0.35 * Math.cos(t * 3.7))), 0, 1)
        : facePose.mouthOpen;
    const effMouthOpen = clamp(baseMouthOpen + Math.max(0, smile - 0.35) * 0.24, 0, 1);
    const brow = clamp(facePose.brow, -1, 1);
    const effBlink = clamp(Math.max(facePose.blink, runtimeOpts?.autoBlinkAmount ?? 0), 0, 1);
    const headYawRad = (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180;
    const hasHeadYaw = Math.abs(headYawRad) > 1e-4;
    const hasFaceExpr =
      Math.abs(smile - 0.22) > 0.005 ||
      effMouthOpen > 0.005 ||
      Math.abs(brow) > 0.005 ||
      effBlink > 0.005;
    const texUvs = shell.texturedAsset?.uvs ?? null;

    const tagArr = tRig.partTag;
    const armWArr = tRig.armW;
    const foreWArr = tRig.foreW;
    const wristWArr = tRig.wristW;
    const fIdArr = tRig.fingerId;
    const fTArr = tRig.fingerT;
    const legWArr = tRig.legW;
    const shinWArr = tRig.shinW;
    const ankleWArr = tRig.ankleW;
    const toeWArr = tRig.toeW;

    const rotTexLeg = (
      lx: number,
      ly: number,
      lz: number,
      sideSign: number,
      wH: number,
      wK: number,
      wA: number,
      wT: number,
      aH: number,
      aK: number,
      aA: number,
      aT: number,
      aHZ: number,
      out: [number, number, number]
    ) => {
      const hipP = sideSign > 0 ? tRig.hipL : tRig.hipR;
      const kneeP = sideSign > 0 ? tRig.kneeL : tRig.kneeR;
      const ankP = sideSign > 0 ? tRig.ankleL : tRig.ankleR;
      const toeP = sideSign > 0 ? tRig.toeL : tRig.toeR;
      const b0 = 1 - wH;
      const b1 = wH * (1 - wK);
      const b2 = wH * wK * (1 - wA);
      const b3 = wH * wK * wA * (1 - wT);
      const b4 = wH * wK * wA * wT;
      let oy = 0, oz = 0;
      if (b0 > 1e-4) { oy += ly * b0; oz += lz * b0; }
      if (b1 > 1e-4) {
        const [y1, z1] = rotAroundPivotX(ly, lz, hipP[1], hipP[2], aH);
        oy += y1 * b1; oz += z1 * b1;
      }
      if (b2 > 1e-4) {
        const [yk, zk] = rotAroundPivotX(ly, lz, kneeP[1], kneeP[2], aK);
        const [y2, z2] = rotAroundPivotX(yk, zk, hipP[1], hipP[2], aH);
        oy += y2 * b2; oz += z2 * b2;
      }
      if (b3 > 1e-4) {
        const [ya, za] = rotAroundPivotX(ly, lz, ankP[1], ankP[2], aA);
        const [yk, zk] = rotAroundPivotX(ya, za, kneeP[1], kneeP[2], aK);
        const [y3, z3] = rotAroundPivotX(yk, zk, hipP[1], hipP[2], aH);
        oy += y3 * b3; oz += z3 * b3;
      }
      if (b4 > 1e-4) {
        const [yt, zt] = rotAroundPivotX(ly, lz, toeP[1], toeP[2], aT);
        const [ya, za] = rotAroundPivotX(yt, zt, ankP[1], ankP[2], aA);
        const [yk, zk] = rotAroundPivotX(ya, za, kneeP[1], kneeP[2], aK);
        const [y4, z4] = rotAroundPivotX(yk, zk, hipP[1], hipP[2], aH);
        oy += y4 * b4; oz += z4 * b4;
      }
      let ox = lx;
      if (wH > 1e-4 && Math.abs(aHZ) > 1e-4) {
        const az = sideSign * aHZ * wH;
        const cz0 = Math.cos(az), sz0 = Math.sin(az);
        const dx0 = ox - hipP[0], dy0 = oy - hipP[1];
        ox = hipP[0] + dx0 * cz0 - dy0 * sz0;
        oy = hipP[1] + dx0 * sz0 + dy0 * cz0;
      }
      out[0] = ox; out[1] = oy; out[2] = oz;
    };

    for (let i = 0; i < V; i++) {
      let x = rx[i];
      let y = ry[i];
      let z = rz[i];
      const tag = tagArr[i];

      // A. Facial Expressions (Eyebrows, Eyelashes, Irises, Mouth & Jaw)
      if (texUvs && tag === 1 && y > -28 && Math.abs(x - tRig.cx) < 88) {
        const uUv = texUvs[i * 2];
        const vUv = texUvs[i * 2 + 1];
        const fY = ry[i];

        if (hasFaceExpr && fY >= 11 && fY <= 62 && Math.abs(x - tRig.cx) < 40) {
          if (fY >= 48 && fY <= 60 && vUv >= 0.928 && vUv <= 0.992 && uUv >= 0.268 && uUv <= 0.436) {
            const tOut = clamp((uUv - 0.271) / (0.432 - 0.271), 0, 1);
            if (brow > 0) y += brow * (3.6 * (1 - 0.25 * tOut) + 1.1 * Math.sin(tOut * Math.PI));
            else if (brow < 0) y += brow * 4.2 * (1 - tOut) + -brow * 1.5 * tOut;
            if (smile > 0.05) y += smile * 1.15 * Math.sin(tOut * Math.PI);
          }

          if (fY >= 40 && fY <= 51 && vUv >= 0.860 && vUv <= 0.924 && uUv >= 0.280 && uUv <= 0.440) {
            const tLash = clamp((uUv - 0.285) / (0.436 - 0.285), 0, 1);
            const tvLash = clamp((vUv - 0.865) / (0.920 - 0.865), 0, 1);
            const arch = Math.sin(tLash * Math.PI);
            if (effBlink > 0.004) {
              const yClosedBot = 35.2 + 0.7 * arch + smile * 1.3 * arch;
              y = lerp(y, yClosedBot + tvLash * 4.5, effBlink);
              z += effBlink * 0.85;
            } else {
              if (smile > 0.05) y += smile * 1.45 * arch;
              if (brow > 0.05) y += brow * 1.35 * arch;
              if (brow < -0.05) y += brow * 2.1 * (1 - 0.55 * tLash);
            }
          }

          if (fY >= 36.5 && fY <= 44.5 && vUv >= 0.768 && vUv <= 0.828 && uUv >= 0.388 && uUv <= 0.434) {
            const tvWing = clamp((fY - 37.5) / (43.8 - 37.5), 0, 1);
            if (effBlink > 0.004) {
              y = lerp(y, 34.8 + tvWing * 3.8 + smile * 0.8, effBlink);
              z += effBlink * 0.75;
            } else {
              if (smile > 0.05) y += smile * 0.95;
              if (brow < -0.05) y += brow * 0.85;
            }
          }

          if (fY >= 33 && fY <= 39 && vUv >= 0.708 && vUv <= 0.733 && uUv >= 0.330 && uUv <= 0.396) {
            y += smile * 1.35 + effBlink * 0.85;
          }

          if (
            fY >= 35.0 &&
            fY <= 49.0 &&
            ((uUv >= 0.298 && uUv <= 0.390 && vUv >= 0.750 && vUv <= 0.855) ||
              (uUv >= 0.364 && uUv <= 0.428 && vUv >= 0.546 && vUv <= 0.610))
          ) {
            if (effBlink > 0.01) {
              const lidCap = lerp(47.5, 36.2 + smile * 1.1, effBlink);
              if (y > lidCap) y = lidCap;
            }
            if (brow > 0.4 && effMouthOpen > 0.25 && uUv >= 0.298 && uUv <= 0.390 && vUv >= 0.750 && vUv <= 0.855) {
              const eyeCx = x >= tRig.cx ? 14.6 : -11.25;
              const shrink = clamp((brow - 0.4) * 0.22, 0, 0.14);
              x = lerp(x, eyeCx, shrink);
              y = lerp(y, 41.1, shrink);
            }
          }

          const isFrontLipSeam =
            fY >= 24.2 &&
            fY <= 26.9 &&
            Math.abs(x - tRig.cx) <= 6.5 &&
            z >= -46.3 &&
            (uUv < 0.20 || (uUv >= 0.315 && uUv <= 0.395));

          if (isFrontLipSeam) {
            const nx = clamp((x - tRig.cx) / 4.55, -1.15, 1.15);
            const absNx = Math.abs(nx);
            const isUpperLip = fY >= 24.85 + 1.65 * (nx * nx);
            const isFocused = brow < -0.18 && smile < 0.2;
            const isSurprised = brow > 0.45 && effMouthOpen > 0.30 && smile < 0.35;

            if (isFocused) y += -2.35 * (nx * nx - 0.12);
            else if (isSurprised) {
              x = tRig.cx + (x - tRig.cx) * 0.78;
              y += -1.35 * (nx * nx);
            } else {
              const smileDelta = smile - 0.22;
              y += smileDelta * 2.15 * (nx * nx - 0.18);
              x += (x - tRig.cx) * Math.max(0, smileDelta) * 0.08;
            }

            if (effMouthOpen > 0.005) {
              const openProfile = isSurprised
                ? Math.max(0.0, Math.cos(clamp(absNx * 1.15, 0, 1) * (Math.PI * 0.5)))
                : Math.max(0.08, 1.0 - 0.82 * (nx * nx));
              if (!isUpperLip) y -= effMouthOpen * (isSurprised ? 3.4 : 3.1) * openProfile;
              else y += effMouthOpen * (isSurprised ? 1.15 : 0.75) * openProfile;
            }
          } else if (effMouthOpen > 0.005 && fY >= 11.5 && fY < 18.0 && uUv < 0.28 && z > -52.0) {
            const jawW = smoothstep(11.5, 17.5, fY) * Math.max(0, 1.0 - Math.pow((x - tRig.cx) / 8.0, 2));
            y -= effMouthOpen * 1.35 * jawW;
          }
        }
      }

      // B. Head Pitch & Neck Yaw (Head/Face/Hair + Attached Hat)
      const isAttachedHat = tag === 6 && !hatDetached;
      if (tag === 1 || isAttachedHat) {
        const effY = tag === 6 ? 70 : (texUvs && texUvs[i * 2] < 0.25 && texUvs[i * 2 + 1] < 0.36 && z > -56 && ry[i] > -27) ? 20 : ry[i];
        if (effY > 2.5) {
          const neckW = smoothstep(2.5, 15.0, effY);
          if (Math.abs(headPitchTex) > 1e-4) {
            const [py0, pz0] = rotAroundPivotX(y, z, 6.0, tRig.cz, headPitchTex * neckW);
            y = py0; z = pz0;
          }
          const effHeadYaw = headYawRad + (walkTorsoT ? walkTorsoT.headYaw : 0);
          if (Math.abs(effHeadYaw) > 1e-4) {
            const ang = effHeadYaw * neckW;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const dx0 = x - tRig.cx, dz0 = z - tRig.cz;
            x = tRig.cx + dx0 * ca + dz0 * sa;
            z = tRig.cz - dx0 * sa + dz0 * ca;
          }
        }
      }

      // C. Witch Hat Choreography Transform when detached in `armSeq`
      if (tag === 6 && hatChoreo && hatDetached) {
        let hx = x - tRig.hatPivot[0];
        let hy = y - tRig.hatPivot[1];
        let hz = z - tRig.hatPivot[2];
        if (Math.abs(hatChoreo.roll) > 1e-5) {
          const cr = Math.cos(hatChoreo.roll), sr = Math.sin(hatChoreo.roll);
          const nx = hx * cr - hy * sr, ny = hx * sr + hy * cr;
          hx = nx; hy = ny;
        }
        if (Math.abs(hatChoreo.pitch) > 1e-5) {
          const cp = Math.cos(hatChoreo.pitch), sp = Math.sin(hatChoreo.pitch);
          const ny = hy * cp - hz * sp, nz = hy * sp + hz * cp;
          hy = ny; hz = nz;
        }
        if (Math.abs(hatChoreo.yaw) > 1e-5) {
          const cy = Math.cos(hatChoreo.yaw), sy = Math.sin(hatChoreo.yaw);
          const nx = hx * cy + hz * sy, nz = -hx * sy + hz * cy;
          hx = nx; hz = nz;
        }
        x = tRig.hatPivot[0] + hx + hatChoreo.dx;
        y = tRig.hatPivot[1] + hy + hatChoreo.dy;
        z = tRig.hatPivot[2] + hz + hatChoreo.dz;
      }

      // D. Arms & Hands 2-Bone IK + Finger Curls (zone 2 = +X Left Arm, zone 3 = -X Right Arm)
      if ((tag === 2 || tag === 3) && armBlend > 0) {
        const isLeft = tag === 2;
        const side: 1 | -1 = isLeft ? 1 : -1;
        const sh0 = isLeft ? tRig.shL : tRig.shR;
        const shE = isLeft ? effShL : effShR;
        const el0 = isLeft ? tRig.elL : tRig.elR;
        const wr0 = isLeft ? tRig.wrL : tRig.wrR;
        const elE = isLeft ? _texElL : _texElR;
        const wrE = isLeft ? _texWrL : _texWrR;
        const uDir = isLeft ? _texUAxL : _texUAxR;
        const uUp = isLeft ? _uUpL : _uUpR;
        const uZ = isLeft ? _uZL : _uZR;
        const fDir = isLeft ? _texFAxL : _texFAxR;
        const fUp = isLeft ? _fUpL : _fUpR;
        const fZ = isLeft ? _fZL : _fZR;
        const hFwd = isLeft ? _texHFwdL : _texHFwdR;
        const hPam = isLeft ? _texHPamL : _texHPamR;
        const sideCurls = isLeft ? fCurlsL : fCurlsR;

        // Finger pre-curl in local T-pose hand frame
        let lx = x, ly = y, lz = z;
        const fi = fIdArr[i];
        if (fi >= 0) {
          applyTexFingerCurl(side, fi, fTArr[i], sideCurls[fi], wr0, lx, ly, lz, _texRefOutA);
          lx = _texRefOutA[0];
          ly = _texRefOutA[1];
          lz = _texRefOutA[2];
        }

        if (armBlend >= 0.5) {
          const wA = armWArr[i];
          const wF = foreWArr[i];
          const wW = wristWArr[i];

          // Segment 1 (Upper Arm rigid orientation)
          const uxL = (lx - sh0[0]) * side;
          const uyL = ly - sh0[1];
          const uzL = lz - sh0[2];
          const p1x = shE[0] + uDir[0] * uxL + uUp[0] * uyL + uZ[0] * uzL * side;
          const p1y = shE[1] + uDir[1] * uxL + uUp[1] * uyL + uZ[1] * uzL * side;
          const p1z = shE[2] + uDir[2] * uxL + uUp[2] * uyL + uZ[2] * uzL * side;

          // Segment 2 (Forearm rigid orientation)
          const fxL = (lx - el0[0]) * side;
          const fyL = ly - el0[1];
          const fzL = lz - el0[2];
          const p2x = elE[0] + fDir[0] * fxL + fUp[0] * fyL + fZ[0] * fzL * side;
          const p2y = elE[1] + fDir[1] * fxL + fUp[1] * fyL + fZ[1] * fzL * side;
          const p2z = elE[2] + fDir[2] * fxL + fUp[2] * fyL + fZ[2] * fzL * side;

          // Segment 3 (Hand oriented to target palm & forward direction)
          orientTPosePointFromWrist(
            side,
            lx - wr0[0],
            ly - wr0[1],
            lz - wr0[2],
            hFwd,
            hPam,
            wrE,
            _texRefOutA
          );

          const b0 = 1 - wA;
          const b1 = wA * (1 - wF);
          const b2 = wA * wF * (1 - wW);
          const b3 = wA * wF * wW;
          x = lx * b0 + p1x * b1 + p2x * b2 + _texRefOutA[0] * b3;
          y = ly * b0 + p1y * b1 + p2y * b2 + _texRefOutA[1] * b3;
          z = lz * b0 + p1z * b1 + p2z * b2 + _texRefOutA[2] * b3;
        } else {
          x = lx;
          y = ly;
          z = lz;
        }
      }

      // E. Capelet collar shoulder lift + cloth air billow
      if (tag === 8) {
        if (y > -36 && Math.abs(x - tRig.cx) > 28 && clavLift !== 0) {
          y += clavLift * smoothstep(28, 52, Math.abs(x - tRig.cx)) * 0.45;
        }
        if (y < -40 && z < tRig.cz - 4) {
          const cloakT = smoothstep(-40, -185, y);
          const sway = isWalk ? Math.sin(walkPhaseT * 2) * 3.5 : Math.sin(t * 2.1 + x * 0.05) * 1.4;
          z -= cloakT * (Math.abs(sway) * 0.6 + (isJumpAct ? 10 : 0));
          x += cloakT * sway * 0.45;
        }
      }

      // F. Spine Pitch & Contra-Rotation Yaw (torso + head + attached arms follow subtle spine lean & counter-twist)
      if ((Math.abs(spinePitchTex) > 1e-4 || Math.abs(spineYawTex) > 1e-4) && tag !== 4 && tag !== 5 && tag !== 7 && !(tag === 6 && hatDetached)) {
        const spW = tag === 2 || tag === 3 ? 1.0 : smoothstep(-105, -20, ry[i]);
        if (spW > 0.002) {
          if (Math.abs(spinePitchTex) > 1e-4) {
            const [sy0, sz0] = rotAroundPivotX(y, z, -96, tRig.cz, spinePitchTex * spW);
            y = sy0; z = sz0;
          }
          if (Math.abs(spineYawTex) > 1e-4) {
            const angY = spineYawTex * spW;
            const cy = Math.cos(angY), sy = Math.sin(angY);
            const dx0 = x - tRig.cx, dz0 = z - tRig.cz;
            x = tRig.cx + dx0 * cy + dz0 * sy;
            z = tRig.cz - dx0 * sy + dz0 * cy;
          }
        }
      }

      // G. Legs & Boots LBS (`zone 4` left leg+boot, `zone 5` right leg+boot)
      if ((tag === 4 || tag === 5) && legWArr[i] > 0.002) {
        const isPos = tag === 4;
        rotTexLeg(
          x,
          y,
          z,
          isPos ? 1 : -1,
          legWArr[i],
          shinWArr[i],
          ankleWArr[i],
          toeWArr[i],
          isPos ? hipAngL : hipAngR,
          isPos ? kneeAngL : kneeAngR,
          isPos ? ankleAngL : ankleAngR,
          isPos ? toeAngL : toeAngR,
          isPos ? hipZL : hipZR,
          _texRefOutA
        );
        x = _texRefOutA[0];
        y = _texRefOutA[1];
        z = _texRefOutA[2];
      }

      // H. Crescent Staff Articulated Transform (spin/tilt/levitation/park)
      if (tag === 7) {
        transformStaffPt(x, y, z, _texRefOutA);
        x = _texRefOutA[0];
        y = _texRefOutA[1];
        z = _texRefOutA[2];
      }

      const lxF = x * breathScaleXZ;
      const lyF = (y - floorY) * breathScaleY;
      const lzF = z * breathScaleXZ;
      const vt = shell.verts[i];
      if (swayRoll !== 0 && !(tag === 6 && hatDetached)) {
        vt.x = lxF * cosR - lyF * sinR + pelvisOffsetX;
        vt.y = floorY + lxF * sinR + lyF * cosR + pelvisOffsetY;
      } else {
        vt.x = lxF + pelvisOffsetX;
        vt.y = floorY + lyF + pelvisOffsetY;
      }
      vt.z = lzF;
    }

    // Update live 3D Skeleton Rig Snapshot for Maga Astral / Mono Monet ("palito no meio" + fingers + staff)
    const ptOffY = (y0: number) => floorY + (y0 - floorY) * breathScaleY + pelvisOffsetY;
    const setLiveBodyPt = (x0: number, y0: number, z0: number, spW: number, out: Vec3) => {
      let lx = x0, ly = y0, lz = z0;
      if (spW > 0.002) {
        if (Math.abs(spinePitchTex) > 1e-4) {
          const [sy0, sz0] = rotAroundPivotX(ly, lz, -96, tRig.cz, spinePitchTex * spW);
          ly = sy0; lz = sz0;
        }
        if (Math.abs(spineYawTex) > 1e-4) {
          const angY = spineYawTex * spW;
          const cy = Math.cos(angY), sy = Math.sin(angY);
          const dx0 = lx - tRig.cx, dz0 = lz - tRig.cz;
          lx = tRig.cx + dx0 * cy + dz0 * sy;
          lz = tRig.cz - dx0 * sy + dz0 * cy;
        }
      }
      const lxF = lx * breathScaleXZ;
      const lyF = (ly - floorY) * breathScaleY;
      const lzF = lz * breathScaleXZ;
      if (swayRoll !== 0) {
        setVec3(out, lxF * cosR - lyF * sinR + pelvisOffsetX, floorY + lxF * sinR + lyF * cosR + pelvisOffsetY, lzF);
      } else {
        setVec3(out, lxF + pelvisOffsetX, floorY + lyF + pelvisOffsetY, lzF);
      }
    };

    setLiveBodyPt(tRig.cx, -114, tRig.cz, 0, liveRig.pelvis);
    setLiveBodyPt(tRig.cx, -68, tRig.cz, 0.45, liveRig.waist);
    setLiveBodyPt(tRig.cx, -14, tRig.cz, 1.0, liveRig.chest);
    setLiveBodyPt(tRig.cx, 6, tRig.cz, 1.0, liveRig.neck);
    setLiveBodyPt(tRig.cx, 42, tRig.cz + 4, 1.0, liveRig.head);
    setLiveBodyPt(tRig.cx, tRig.headCrownY, tRig.cz, 1.0, liveRig.headTop);

    setLiveBodyPt(effShL[0], effShL[1], effShL[2], 1.0, liveRig.shL);
    setLiveBodyPt(_texElL[0], _texElL[1], _texElL[2], 1.0, liveRig.elL);
    setLiveBodyPt(_texWrL[0], _texWrL[1], _texWrL[2], 1.0, liveRig.wrL);
    setLiveBodyPt(
      _texWrL[0] + _texHFwdL[0] * 26,
      _texWrL[1] + _texHFwdL[1] * 26,
      _texWrL[2] + _texHFwdL[2] * 26,
      1.0,
      liveRig.handL
    );

    setLiveBodyPt(effShR[0], effShR[1], effShR[2], 1.0, liveRig.shR);
    setLiveBodyPt(_texElR[0], _texElR[1], _texElR[2], 1.0, liveRig.elR);
    setLiveBodyPt(_texWrR[0], _texWrR[1], _texWrR[2], 1.0, liveRig.wrR);
    const rHandFwdDist = lerp(24.0, 23.0, staffGripBlend);
    const rHandPamDist = 5.5 * staffGripBlend;
    setLiveBodyPt(
      _texWrR[0] + _texHFwdR[0] * rHandFwdDist + _texHPamR[0] * rHandPamDist,
      _texWrR[1] + _texHFwdR[1] * rHandFwdDist + _texHPamR[1] * rHandPamDist,
      _texWrR[2] + _texHFwdR[2] * rHandFwdDist + _texHPamR[2] * rHandPamDist,
      1.0,
      liveRig.handR
    );

    const xformTexFingerJoint = (
      side: 1 | -1,
      fi: number,
      ft: number,
      curl: number,
      wr0: Vec3,
      wrE: Vec3,
      hFwd: Vec3,
      hPam: Vec3,
      srcPt: Vec3,
      out: Vec3
    ) => {
      applyTexFingerCurl(side, fi, ft, curl, wr0, srcPt[0], srcPt[1], srcPt[2], _texRefOutA);
      let lx = _texRefOutA[0], ly = _texRefOutA[1], lz = _texRefOutA[2];
      if (armBlend >= 0.5) {
        orientTPosePointFromWrist(side, lx - wr0[0], ly - wr0[1], lz - wr0[2], hFwd, hPam, wrE, _texRefOutA);
        lx = _texRefOutA[0]; ly = _texRefOutA[1]; lz = _texRefOutA[2];
      }
      setLiveBodyPt(lx, ly, lz, 1.0, out);
    };

    for (let fi = 0; fi < 5; fi++) {
      const fRestL = tRig.fingersL[fi];
      const fOutL = liveRig.fingersL[fi];
      xformTexFingerJoint(1, fi, 0.0, fCurlsL[fi], tRig.wrL, _texWrL, _texHFwdL, _texHPamL, fRestL.mcp, fOutL.mcp);
      xformTexFingerJoint(1, fi, 0.48, fCurlsL[fi], tRig.wrL, _texWrL, _texHFwdL, _texHPamL, fRestL.pip, fOutL.pip);
      xformTexFingerJoint(1, fi, 1.0, fCurlsL[fi], tRig.wrL, _texWrL, _texHFwdL, _texHPamL, fRestL.tip, fOutL.tip);

      const fRestR = tRig.fingersR[fi];
      const fOutR = liveRig.fingersR[fi];
      xformTexFingerJoint(-1, fi, 0.0, fCurlsR[fi], tRig.wrR, _texWrR, _texHFwdR, _texHPamR, fRestR.mcp, fOutR.mcp);
      xformTexFingerJoint(-1, fi, 0.48, fCurlsR[fi], tRig.wrR, _texWrR, _texHFwdR, _texHPamR, fRestR.pip, fOutR.pip);
      xformTexFingerJoint(-1, fi, 1.0, fCurlsR[fi], tRig.wrR, _texWrR, _texHFwdR, _texHPamR, fRestR.tip, fOutR.tip);
    }

    rotTexLeg(tRig.hipL[0], tRig.hipL[1], tRig.hipL[2], 1, 0, 0, 0, 0, hipAngL, kneeAngL, ankleAngL, toeAngL, hipZL, _texRefOutA);
    setVec3(liveRig.hipL, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.kneeL[0], tRig.kneeL[1], tRig.kneeL[2], 1, 1, 0, 0, 0, hipAngL, kneeAngL, ankleAngL, toeAngL, hipZL, _texRefOutA);
    setVec3(liveRig.kneeL, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.ankleL[0], tRig.ankleL[1], tRig.ankleL[2], 1, 1, 1, 0, 0, hipAngL, kneeAngL, ankleAngL, toeAngL, hipZL, _texRefOutA);
    setVec3(liveRig.ankleL, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.toeL[0], tRig.toeL[1], tRig.toeL[2], 1, 1, 1, 1, 1, hipAngL, kneeAngL, ankleAngL, toeAngL, hipZL, _texRefOutA);
    setVec3(liveRig.toeL, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);

    rotTexLeg(tRig.hipR[0], tRig.hipR[1], tRig.hipR[2], -1, 0, 0, 0, 0, hipAngR, kneeAngR, ankleAngR, toeAngR, hipZR, _texRefOutA);
    setVec3(liveRig.hipR, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.kneeR[0], tRig.kneeR[1], tRig.kneeR[2], -1, 1, 0, 0, 0, hipAngR, kneeAngR, ankleAngR, toeAngR, hipZR, _texRefOutA);
    setVec3(liveRig.kneeR, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.ankleR[0], tRig.ankleR[1], tRig.ankleR[2], -1, 1, 1, 0, 0, hipAngR, kneeAngR, ankleAngR, toeAngR, hipZR, _texRefOutA);
    setVec3(liveRig.ankleR, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);
    rotTexLeg(tRig.toeR[0], tRig.toeR[1], tRig.toeR[2], -1, 1, 1, 1, 1, hipAngR, kneeAngR, ankleAngR, toeAngR, hipZR, _texRefOutA);
    setVec3(liveRig.toeR, _texRefOutA[0], ptOffY(_texRefOutA[1]), _texRefOutA[2]);

    liveRig.hasHat = tRig.hasHat;
    liveRig.hatDetached = hatDetached;
    setVec3(
      liveRig.hatPivot,
      tRig.hatPivot[0] + (hatChoreo ? hatChoreo.dx : 0),
      ptOffY(tRig.hatPivot[1] + (hatChoreo ? hatChoreo.dy : 0)),
      tRig.hatPivot[2] + (hatChoreo ? hatChoreo.dz : 0)
    );

    liveRig.hasStaff = tRig.hasStaff;
    if (tRig.hasStaff) {
      transformStaffPt(tRig.staffBase[0], tRig.staffBase[1], tRig.staffBase[2], _texRefOutA);
      setVec3(liveRig.staffBase, _texRefOutA[0] * breathScaleXZ, ptOffY(_texRefOutA[1]), _texRefOutA[2] * breathScaleXZ);
      transformStaffPt(tRig.staffPivot[0], tRig.staffPivot[1], tRig.staffPivot[2], _texRefOutA);
      setVec3(liveRig.staffGrip, _texRefOutA[0] * breathScaleXZ, ptOffY(_texRefOutA[1]), _texRefOutA[2] * breathScaleXZ);
      transformStaffPt(tRig.staffTop[0], tRig.staffTop[1], tRig.staffTop[2], _texRefOutA);
      setVec3(liveRig.staffTop, _texRefOutA[0] * breathScaleXZ, ptOffY(_texRefOutA[1]), _texRefOutA[2] * breathScaleXZ);
    }

    recomputeShellNormalsAndCenters(shell);
    if (shell.customPaintId || (shell.texturedAsset && armBlend < 0.5 && !isWalk && action === 'idle')) {
      const vNorms = shell.vNorms;
      vNorms.set(rNorms);
    }
    return;
  }

  const walkPhase = t * WALK_OMEGA;
  const walkTorso = action === 'walk' ? computeWalkTorsoKinematics(walkPhase) : null;
  const isJump = action === 'jump' || action === 'jump2';
  const jumpK = isJump ? computeJumpKinematics(t, action) : null;
  const lieK = action === 'lie' ? computeLieKinematics(t) : null;
  const lie2K = action === 'lie2' ? computeLie2Kinematics(t) : null;
  const armK = isArmAction(action) ? computeArmChoreoKinematics(action, t) : null;
  const jjK = action === 'jumpingJack' ? computeJumpingJackLegKinematics(t) : null;

  const isChild = Boolean(shell.isChildProportion);
  const mHead = morphs.head * (isChild ? 1.13 : 1);
  const mShoulders = morphs.shoulders * (isChild ? 0.91 : 1);
  const mBust = morphs.bust;
  const mArmWidth = morphs.armWidth ?? 1;
  const mWaist = morphs.waist;
  const mBelly = morphs.belly ?? 1;
  const mHips = morphs.hips * (isChild ? 0.93 : 1);
  const mThighs = morphs.thighs;
  const mCalves = morphs.calves ?? 1;
  const mChinHeight = morphs.chinHeight ?? 1;
  const mJawWidth = morphs.jawWidth ?? 1;
  const mCheekVolume = morphs.cheekVolume ?? 1;
  const mEyeSize = morphs.eyeSize ?? 1;
  const mBrowArch = morphs.browArch ?? 1;

  // Facial expression parameters (+ gaze counter-stabilization during harmonic walk)
  const smile = clamp(facePose.smile, 0, 1);
  const baseMouthOpen =
    facePose.preset === 'falando'
      ? clamp(0.18 + 0.56 * Math.abs(Math.sin(t * 8.4) * (0.65 + 0.35 * Math.cos(t * 3.7))), 0, 1)
      : facePose.mouthOpen;
  const effMouthOpen = clamp(baseMouthOpen + Math.max(0, smile - 0.35) * 0.24, 0, 1);
  const brow = clamp(facePose.brow, -1, 1);
  const effBlink = clamp(facePose.blink + (runtimeOpts?.autoBlinkAmount ?? 0), 0, 1);
  const headYawRad =
    (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180 +
    (lie2K ? lie2K.headYaw : 0) +
    (walkTorso ? walkTorso.headYaw : 0);
  const headPitchRad =
    (lie2K ? lie2K.headPitch : 0) +
    (armK ? armK.headPitch : 0) +
    (walkTorso ? walkTorso.headPitch : 0);
  const hasHeadYaw = Math.abs(headYawRad) > 1e-4;
  const hasHeadPitch = Math.abs(headPitchRad) > 1e-4;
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

  if (armK && armK.handBlend > 0.002) {
    cThumb = lerp(cThumb, armK.fThumb, armK.handBlend);
    cIndex = lerp(cIndex, armK.fIndex, armK.handBlend);
    cMiddle = lerp(cMiddle, armK.fMiddle, armK.handBlend);
    cRing = lerp(cRing, armK.fRing, armK.handBlend);
    cPinky = lerp(cPinky, armK.fPinky, armK.handBlend);
    spread = lerp(spread, armK.fingerSpread, armK.handBlend);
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
    walkTorso
      ? walkTorso.elbowPos
      : action === 'sit'
      ? -0.36
      : jumpK
      ? jumpK.angElbow
      : lieK
      ? lieK.angElbow
      : lie2K
      ? lie2K.elbowL
      : armK
      ? armK.elbow
      : 0;
  const sideElbowNeg =
    walkTorso
      ? walkTorso.elbowNeg
      : action === 'sit'
      ? -0.36
      : jumpK
      ? jumpK.angElbow
      : lieK
      ? lieK.angElbow
      : lie2K
      ? lie2K.elbowR
      : armK
      ? armK.elbow
      : 0;

  const sideShoulderPos =
    walkTorso
      ? walkTorso.shoulderPos
      : action === 'sit'
      ? -0.18
      : jumpK
      ? jumpK.angShoulder
      : lieK
      ? lieK.angShoulder
      : lie2K
      ? lie2K.shoulderXL
      : 0;
  const sideShoulderNeg =
    walkTorso
      ? walkTorso.shoulderNeg
      : action === 'sit'
      ? -0.18
      : jumpK
      ? jumpK.angShoulder
      : lieK
      ? lieK.angShoulder
      : lie2K
      ? lie2K.shoulderXR
      : 0;

  const sideShoulderZPos = lie2K ? lie2K.shoulderZL : walkTorso ? walkTorso.shoulderZPos : 0;
  const sideShoulderZNeg = lie2K ? lie2K.shoulderZR : walkTorso ? walkTorso.shoulderZNeg : 0;
  const sideShoulderYPos = lie2K ? lie2K.shoulderYL : walkTorso ? walkTorso.shoulderYPos : 0;
  const sideShoulderYNeg = lie2K ? lie2K.shoulderYR : walkTorso ? walkTorso.shoulderYNeg : 0;
  const sideArmTwistPos = lie2K ? lie2K.armTwistL : armK ? armK.humeralTwist : 0;
  const sideArmTwistNeg = lie2K ? lie2K.armTwistR : armK ? armK.humeralTwist : 0;
  const sideForearmTwistPos = lie2K ? lie2K.forearmTwistL : armK ? armK.forearmTwist : 0;
  const sideForearmTwistNeg = lie2K ? lie2K.forearmTwistR : armK ? armK.forearmTwist : 0;
  const useAnatElbow = Boolean(lie2K || armK);

  // Precompute Parent-Compensated 2:1 Scapulohumeral Swing-Twist axis-angle before hot loop (ZERO heap allocations!)
  // Because step 3f-2 rotates the clavicle/scapula girdle + arm by (+clavElevZ around Z, then -clavProtY around Y),
  // we pre-rotate the desired world humerus direction by the inverse (+clavProtY around Y, then -clavElevZ around Z)
  // so the glenohumeral ball joint only swings the remaining 2/3 angle while hitting the exact target world direction!
  let swingAngPos = 0;
  let swingAngNeg = 0;
  if (armK && rig.posX.valid && rig.negX.valid) {
    const cy = Math.cos(armK.clavProtY);
    const sy = Math.sin(armK.clavProtY);
    const cz = Math.cos(-armK.clavElevZ);
    const sz = Math.sin(-armK.clavElevZ);
    // Inverse Y rotation (+clavProtY) on posX target (dirX, dirY, dirZ)
    const x1 = armK.dirX * cy + armK.dirZ * sy;
    const y1 = armK.dirY;
    const z1 = -armK.dirX * sy + armK.dirZ * cy;
    // Inverse Z rotation (-clavElevZ)
    const lx = x1 * cz - y1 * sz;
    const ly = x1 * sz + y1 * cz;
    const lz = z1;
    swingAngPos = computeSwingAxisAngle(rig.posX.armAxis, lx, ly, lz, _armSwingAxPos);
    swingAngNeg = computeSwingAxisAngle(rig.negX.armAxis, -lx, ly, lz, _armSwingAxNeg);
  }

  if (rig.posX.valid) {
    const f0 = rig.posX.handFwd;
    const p0 = rig.posX.palmIn;
    const wx = f0[1] * p0[2] - f0[2] * p0[1];
    const wy = f0[2] * p0[0] - f0[0] * p0[2];
    const wz = f0[0] * p0[1] - f0[1] * p0[0];
    const wl = Math.hypot(wx, wy, wz) || 1;
    _armWrAxPos[0] = wx / wl;
    _armWrAxPos[1] = wy / wl;
    _armWrAxPos[2] = wz / wl;
  }
  if (rig.negX.valid) {
    const f0 = rig.negX.handFwd;
    const p0 = rig.negX.palmIn;
    const wx = f0[1] * p0[2] - f0[2] * p0[1];
    const wy = f0[2] * p0[0] - f0[0] * p0[2];
    const wz = f0[0] * p0[1] - f0[1] * p0[0];
    const wl = Math.hypot(wx, wy, wz) || 1;
    _armWrAxNeg[0] = wx / wl;
    _armWrAxNeg[1] = wy / wl;
    _armWrAxNeg[2] = wz / wl;
  }

  const actionWristDeltaPos =
    walkTorso
      ? walkTorso.wristPos
      : jumpK
      ? jumpK.angWrist
      : lieK
      ? lieK.angWrist
      : lie2K
      ? lie2K.wristL
      : armK
      ? armK.wrist
      : 0;
  const actionWristDeltaNeg =
    walkTorso
      ? walkTorso.wristNeg
      : jumpK
      ? jumpK.angWrist
      : lieK
      ? lieK.angWrist
      : lie2K
      ? lie2K.wristR
      : armK
      ? armK.wrist
      : 0;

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
    if (Math.abs(baseNormalPush) > 0.004 && !shell.customFlatQuads) {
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
    if (!isArm && ry[i] > 84 && !shell.customFlatQuads) {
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
      if (shell.customFlatQuads) {
        if (mBust > 1) {
          const bustAdd = mBust - 1;
          const mound =
            gauss(y, 31.5, 16.5) *
            gauss(ax, 15.8, 13.5) *
            smoothstep(6, 20, rz[i]) *
            torsoMask;
          if (mound > 0.004) {
            const sideX = x > 0 ? 1 : x < 0 ? -1 : 0;
            z += bustAdd * mound * 26.0;
            y -= bustAdd * mound * 2.4;
            x += sideX * bustAdd * mound * 2.2;
            heat = Math.max(heat, clamp(bustAdd * mound * 1.4, 0, 0.9));
          }
        } else {
          const w = gauss(y, 30, 26) * gauss(ax, 18, 22) * torsoMask;
          z *= lerp(1, mBust, w);
        }
      } else {
        const w = gauss(y, 26, 28) * gauss(ax, 24, 24) * torsoMask;
        z *= lerp(1, mBust, w);
      }
    }
    if (mWaist !== 1 && torsoMask > 0.01) {
      const waistYRef = shell.customFlatQuads ? -22 : -35;
      const waistSpan = shell.customFlatQuads ? 28 : 32;
      const w = gauss(y, waistYRef, waistSpan) * smoothstep(72, 38, ax) * torsoMask;
      x *= lerp(1, mWaist, w);
      z *= lerp(1, mWaist, w * 0.72);
    }
    if (mHips !== 1 && torsoMask > 0.01) {
      const hipYRef = shell.customFlatQuads ? -76 : -95;
      const hipSpan = shell.customFlatQuads ? 38 : 42;
      const w = gauss(y, hipYRef, hipSpan) * smoothstep(78, 46, ax) * torsoMask;
      x *= lerp(1, mHips, w);
      z *= lerp(1, mHips, w * 0.85);
    }
    if (mThighs !== 1 && !isArm) {
      const w = gauss(y, -180, 68) * smoothstep(72, 44, ax);
      x *= lerp(1, mThighs, w);
      z *= lerp(1, mThighs, w);
    }
    if (mCalves !== 1 && !isArm) {
      const wCalf = gauss(y, -288, 52) * smoothstep(68, 36, ax);
      if (wCalf > 0.002) {
        const calfDelta = mCalves - 1;
        x *= 1 + calfDelta * wCalf * 0.42;
        z += calfDelta * wCalf * (rz[i] < -8 ? -8.5 : 3.2);
      }
    }
    if (mBelly !== 1 && torsoMask > 0.01) {
      const wBelly = gauss(y, -38, 28) * gauss(ax, 0, 28) * smoothstep(-4, 16, rz[i]) * torsoMask;
      if (wBelly > 0.002) {
        const bellyDelta = mBelly - 1;
        z += bellyDelta * wBelly * 18.0;
        x *= 1 + bellyDelta * wBelly * 0.22;
      }
    }
    if (mArmWidth !== 1 && isArm) {
      // Scale bicep/tricep/forearm cross-section along rest normal while protecting wrist & fingers
      const armThicknessMask = armW * (1 - wristWeightArr[i] * 0.92) * (1 - fingerWeightArr[i]);
      if (armThicknessMask > 0.004) {
        const armPush = (mArmWidth - 1) * 5.6 * armThicknessMask;
        const i3 = i * 3;
        x += rNorms[i3] * armPush;
        y += rNorms[i3 + 1] * armPush;
        z += rNorms[i3 + 2] * armPush;
      }
    }
    // Engine 0 Facial Rebuild Sliders (Chin Height, Jaw Width, Cheek Volume, Eye Size, Brow Arch)
    if (!isArm && ry[i] > 94) {
      const sy = ry[i];
      const sz = rz[i];
      const sxSign = x >= 0 ? 1 : -1;
      if (mChinHeight !== 1) {
        const chinW = gauss(sy, 100.5, 4.8) * gauss(ax, 0, 9.5) * smoothstep(8, 23, sz);
        y += (mChinHeight - 1) * chinW * 7.5;
        z -= (mChinHeight - 1) * chinW * 2.4;
      }
      if (mJawWidth !== 1) {
        const jawW = gauss(sy, 109.5, 8.5) * smoothstep(5.0, 21.0, ax) * smoothstep(-12, 16, sz);
        x += sxSign * (mJawWidth - 1) * jawW * 8.2;
      }
      if (mCheekVolume !== 1) {
        const cheekW = gauss(sy, 123.0, 7.2) * gauss(ax, 17.5, 6.8) * smoothstep(2, 20, sz);
        x += sxSign * (mCheekVolume - 1) * cheekW * 6.5;
        z += (mCheekVolume - 1) * cheekW * 5.2;
      }
      if (mEyeSize !== 1) {
        const upW = upperLidArr[i];
        const loW = lowerLidArr[i];
        if (upW > 0.005) {
          y += (mEyeSize - 1) * upW * 4.2 * (1 - effBlink);
          z += (mEyeSize - 1) * upW * 0.9;
        }
        if (loW > 0.005) {
          y -= (mEyeSize - 1) * loW * 3.1 * (1 - effBlink);
        }
      }
      if (mBrowArch !== 1) {
        const browW =
          gauss(sy, 141.5, 4.2) * smoothstep(4.0, 12.0, ax) * smoothstep(24.0, 16.0, ax) * smoothstep(12, 24, sz);
        y += (mBrowArch - 1) * browW * 6.5;
        z += (mBrowArch - 1) * browW * 1.6;
      }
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

      if (hasFaceExpr && !shell.customFlatQuads && fY >= 94 && fZ >= 6) {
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

      // Smooth Neck / Head Pitch (chin tuck during kneeling & floor recline, strictly above tank straps!)
      if (hasHeadPitch) {
        const neckW = smoothstep(78, 104, fY);
        if (neckW > 0.002) {
          const [py, pz] = rotAroundPivotX(y, z, 88.0, -10.5, headPitchRad * neckW);
          y = py;
          z = pz;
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

    // 2b-Tex. 3D Facial Expressions & Head Yaw for Textured Stylized Characters (Maga Astral / Mono Monet)
    // Head sits at Y in [12..92], Z in [-110..-38], centered on (X = 1.65, Z = -72.0).
    if (shell.texturedAsset && shell.texturedAsset.uvs && ry[i] > 6 && rx[i] > -75) {
      const texUvs = shell.texturedAsset.uvs;
      const uUv = texUvs[i * 2];
      const vUv = texUvs[i * 2 + 1];
      const fY = ry[i];

      if (hasFaceExpr && fY >= 12 && fY <= 62) {
        // 3D Eyebrows (u in [0.270, 0.434], v in [0.930, 0.990], Y in [48..60])
        if (fY >= 48 && fY <= 60 && vUv >= 0.928 && vUv <= 0.992 && uUv >= 0.268 && uUv <= 0.436) {
          const tOut = clamp((uUv - 0.271) / (0.432 - 0.271), 0, 1); // 0 = inner brow, 1 = outer tail
          if (brow > 0) {
            y += brow * (3.4 * (1 - 0.32 * tOut));
          } else if (brow < 0) {
            const fAmt = -brow;
            y += -fAmt * 3.8 * (1 - tOut) + fAmt * 1.35 * tOut;
          }
          if (smile > 0.05) {
            y += smile * 1.15 * Math.sin(tOut * Math.PI);
          }
        }

        // 3D Upper Eyelashes (u in [0.283, 0.438], v in [0.863, 0.922], Y in [40..51])
        if (fY >= 40 && fY <= 51 && vUv >= 0.860 && vUv <= 0.924 && uUv >= 0.280 && uUv <= 0.440) {
          const tLash = clamp((uUv - 0.285) / (0.436 - 0.285), 0, 1);
          const arch = Math.sin(tLash * Math.PI);
          if (effBlink > 0.004) {
            const yClosed = 36.2 + (1 - arch) * 1.1 + smile * 1.2 * arch;
            y = lerp(y, yClosed, effBlink);
            z += effBlink * 0.95;
          } else {
            if (smile > 0.05) y += smile * 1.25 * arch;
            if (brow > 0.05) y += brow * 0.95 * arch;
          }
        }

        // 3D Lower Eyelashes (u in [0.332, 0.395], v in [0.710, 0.731], Y in [33..39])
        if (fY >= 33 && fY <= 39 && vUv >= 0.708 && vUv <= 0.733 && uUv >= 0.330 && uUv <= 0.396) {
          y += smile * 1.05 + effBlink * 0.75;
        }

        // Native 3D Rigged Anime Mouth (Lip Rim + Inner Cavity + 3D Teeth: Y in [17.5..27.5], |X - 1.65| <= 6.5, Z >= -53.5)
        if (
          fY >= 17.5 &&
          fY <= 27.5 &&
          Math.abs(rx[i] - 1.65) <= 6.5 &&
          rz[i] >= -53.5 &&
          !(uUv < 0.28 && vUv >= 0.725) &&
          !(uUv >= 0.42 && uUv <= 0.505 && vUv < 0.470)
        ) {
          const nx = clamp((rx[i] - 1.65) / 4.55, -1.15, 1.15);
          const isFocused = brow < -0.18 && smile < 0.2;
          // Rest pose has a gentle smile (smile = 0.25); adjust corner lift dynamically with smile / foco
          const smileDelta = isFocused ? -0.55 : smile - 0.25;
          y += smileDelta * 1.95 * (nx * nx - 0.22);

          if (effMouthOpen > 0.005) {
            const yMid = 24.85 + 1.65 * (nx * nx);
            const openProfile = Math.max(0.15, 1.0 - 0.72 * (nx * nx));
            if (fY < yMid) {
              // Lower lip rim, lower inner mouth cavity, and lower teeth drop down
              y -= effMouthOpen * 3.1 * openProfile;
            } else {
              // Upper lip rim and upper inner roof lift slightly
              y += effMouthOpen * 0.65 * openProfile;
            }
          }
        } else if (effMouthOpen > 0.005 && fY >= 11.5 && fY < 18.0 && uUv < 0.28 && rz[i] > -52.0) {
          // Smooth jaw/chin drop when mouth opens
          const jawW = smoothstep(11.5, 17.5, fY) * Math.max(0, 1.0 - Math.pow((rx[i] - 1.65) / 8.0, 2));
          y -= effMouthOpen * 1.35 * jawW;
        }
      }

      // Smooth Neck / Head Yaw rotation around Maga Astral's head axis (X = 1.65, Z = -72.0)
      if (hasHeadYaw && fY > 8) {
        const neckW = smoothstep(8, 19, fY);
        if (neckW > 0.002) {
          const ang = headYawRad * neckW;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const dx = x - 1.65;
          const dz = z - -72.0;
          x = 1.65 + dx * ca + dz * sa;
          z = -72.0 - dx * sa + dz * ca;
        }
      }
    }

    // 2c. Scapula Expansion/Compression & Bust Gentle Squeeze Micro-Rebuilds
    if (armK && torsoMask > 0.04) {
      const ryi = ry[i];
      const rzi = rz[i];
      const xSign = x >= 0 ? 1 : -1;

      if (ryi >= -12 && ryi <= 68 && rzi < -4 && ax >= 6 && ax <= 52) {
        const scapBand =
          gauss(ryi, 34, 22) * smoothstep(5, 16, ax) * smoothstep(54, 34, ax) * smoothstep(-4, -18, rzi) * torsoMask;
        if (scapBand > 0.01) {
          if (armK.scapExpand > 0.01) {
            const e = scapBand * armK.scapExpand;
            z -= e * 3.1;
            x += xSign * e * 1.4;
            y += e * 1.1;
            heat = Math.max(heat, clamp(e * 1.15, 0, 1));
          }
          if (armK.scapCompress > 0.01) {
            const c = scapBand * armK.scapCompress;
            z += c * 2.8;
            x -= xSign * c * 1.3;
            heat = Math.max(heat, clamp(c * 1.15, 0, 1));
          }
          if (armK.clavElevZ > 0.12) {
            const elevW = clamp((armK.clavElevZ - 0.12) / 0.34, 0, 1);
            const u = scapBand * elevW;
            y += u * 2.2;
            z -= u * 1.1;
            heat = Math.max(heat, clamp(u * 0.85, 0, 0.9));
          }
        }
      }

      if (armK.bustPress > 0.01 && ryi >= 0 && ryi <= 54 && rzi > 4 && ax >= 4 && ax <= 52) {
        const bustBand =
          gauss(ryi, 27, 17) * smoothstep(4, 15, ax) * smoothstep(52, 34, ax) * smoothstep(4, 18, rzi) * torsoMask;
        if (bustBand > 0.01) {
          const outerW = smoothstep(14, 34, ax);
          const innerW = gauss(ax, 18, 12);
          const bp = bustBand * armK.bustPress;
          x -= xSign * bp * outerW * 2.8;
          z += bp * innerW * 1.9;
          y += bp * 1.0;
          heat = Math.max(heat, clamp(bp * 1.2, 0, 1));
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

        let sideCurl1 = fingerCurls[f1];
        let sideSpread = spread;
        if (lie2K && lie2K.handBlend > 0.002) {
          const targetCurl = side > 0 ? lie2K.fingerCurlL : lie2K.fingerCurlR;
          const targetSpread = side > 0 ? lie2K.fingerSpreadL : lie2K.fingerSpreadR;
          sideCurl1 = lerp(sideCurl1, targetCurl + (f1 === 0 ? -0.06 : (f1 - 2) * 0.015), lie2K.handBlend);
          sideSpread = lerp(sideSpread, targetSpread, lie2K.handBlend);
        }

        const kHeat1 = evalSingleFinger(
          bx,
          y,
          z,
          fMeta1,
          fingerTArr[i],
          dorsalSignArr[i],
          sideCurl1,
          sideSpread,
          tmpA
        );
        heat = Math.max(heat, kHeat1 * w1);

        if (f2 >= 0 && w2 > 0.005) {
          const fMeta2 = sideRig.fingers[f2];
          let sideCurl2 = fingerCurls[f2];
          if (lie2K && lie2K.handBlend > 0.002) {
            const targetCurl = side > 0 ? lie2K.fingerCurlL : lie2K.fingerCurlR;
            sideCurl2 = lerp(sideCurl2, targetCurl + (f2 === 0 ? -0.06 : (f2 - 2) * 0.015), lie2K.handBlend);
          }
          const kHeat2 = evalSingleFinger(
            bx,
            y,
            z,
            fMeta2,
            fingerTArr[i],
            dorsalSignArr[i],
            sideCurl2,
            sideSpread,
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
        const wrAx = side > 0 ? _armWrAxPos : _armWrAxNeg;

        rotAroundAxisInPlace(x - shiftX, y, z, sideRig.wrist, wrAx, effWristFlex * wW, tmpA);
        x = tmpA[0] + shiftX;
        y = tmpA[1];
        z = tmpA[2];
      }

      // 3c. Smooth Forearm Pronation / Supination Twist
      const fTwistW = forearmTwistArr[i];
      const effForearmTwist = wristTwistRad + (side > 0 ? sideForearmTwistPos : sideForearmTwistNeg);
      if (fTwistW > 0.002 && Math.abs(effForearmTwist) > 1e-4) {
        const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
        rotAroundAxisInPlace(
          x - shiftX,
          y,
          z,
          sideRig.elbow,
          sideRig.forearmAxis,
          effForearmTwist * side * fTwistW,
          tmpA
        );
        x = tmpA[0] + shiftX;
        y = tmpA[1];
        z = tmpA[2];
      }

      // 3d. Elbow Flexion + Olecranon / Cubital Micro-Rebuild
      const fW = forearmWeightArr[i];
      const elbowAng = side > 0 ? sideElbowPos : sideElbowNeg;
      if (useAnatElbow && fW > 0.08 && fW < 0.92 && elbowAng > 0.25) {
        const elSeam = 4 * fW * (1 - fW);
        const elAmt = clamp((elbowAng - 0.25) / 1.1, 0, 1);
        if (rz[i] < sideRig.elbow[2] + 4) {
          z -= elSeam * elAmt * 2.1;
          x += side * elSeam * elAmt * 1.4;
        }
        heat = Math.max(heat, clamp(elSeam * elAmt * 1.25, 0, 1));
      }
      if (fW > 0.002 && Math.abs(elbowAng) > 1e-4) {
        if (useAnatElbow) {
          const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
          rotAroundAxisInPlace(
            x - shiftX,
            y,
            z,
            sideRig.elbow,
            sideRig.elbowAxis,
            elbowAng * fW,
            tmpA
          );
          x = tmpA[0] + shiftX;
          y = tmpA[1];
          z = tmpA[2];
        } else {
          const [ny, nz] = rotAroundPivotX(y, z, sideRig.elbow[1], sideRig.elbow[2], elbowAng * fW);
          y = ny;
          z = nz;
        }
      }

      // 3e. Pre-Swing Deltoid Cap & Axilla Micro-Rebuild (C1-smooth across glenohumeral capsule)
      const swingAng = side > 0 ? swingAngPos : swingAngNeg;
      if (armK && armW > 0.01 && armW < 0.99 && swingAng > 0.15) {
        const shSeam = 4 * armW * (1 - armW);
        const shEffort = clamp(swingAng / 2.0, 0, 1);
        const deltW = smoothstep(38, 56, ry[i]) * smoothstep(-28, -2, rz[i]);
        const axilW = smoothstep(32, 16, ry[i]);
        if (deltW > 0.01) {
          y += shSeam * shEffort * deltW * 1.4;
          x += side * shSeam * shEffort * deltW * 1.6;
        }
        if (axilW > 0.01) {
          y += shSeam * shEffort * axilW * 2.2;
          x -= side * shSeam * shEffort * axilW * 1.2;
        }
        heat = Math.max(heat, clamp(shSeam * shEffort * 1.25, 0, 1));
      }

      // 3e-2. Humeral Twist around upper arm axis (distributed smoothly down the cylindrical humerus shaft
      //       past the deltoid insertion [68..108] so the shoulder bridge has zero candy-wrapper twist fold!)
      const armTwistAng = side > 0 ? sideArmTwistPos : sideArmTwistNeg;
      const twistW = armK ? smoothstep(68, 108, Math.abs(rx[i])) : armW;
      if (twistW > 0.002 && Math.abs(armTwistAng) > 1e-4) {
        const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
        rotAroundAxisInPlace(
          x - shiftX,
          y,
          z,
          sideRig.shoulder,
          sideRig.armAxis,
          armTwistAng * side * twistW,
          tmpA
        );
        x = tmpA[0] + shiftX;
        y = tmpA[1];
        z = tmpA[2];
      }

      // 3f. Shoulder Ball Joint:
      // For armK, use Anatomical Hybrid 2-Bone LBS (sleek diagonal armpit V-fold, zero boxy sideways shelf!)
      // blended smoothly with deltoid-cap spherical arc on the upper shoulder (zero volume collapse!).
      // Everywhere past the joint capsule (armW === 1), both equal 100% rigid full rotation.
      if (armK) {
        if (armW > 0.002 && swingAng > 1e-5) {
          const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
          const swingAx = side > 0 ? _armSwingAxPos : _armSwingAxNeg;
          const bx = x - shiftX;
          if (armW >= 0.999) {
            rotAroundAxisInPlace(bx, y, z, sideRig.shoulder, swingAx, swingAng, tmpA);
            x = tmpA[0] + shiftX;
            y = tmpA[1];
            z = tmpA[2];
          } else {
            // Pure 2-bone LBS: lerp(rest, R_full(rest), armW) -> sleek unbroken diagonal armpit & overhead slope
            rotAroundAxisInPlace(bx, y, z, sideRig.shoulder, swingAx, swingAng, tmpA);
            const lbsX = bx + (tmpA[0] - bx) * armW;
            const lbsY = y + (tmpA[1] - y) * armW;
            const lbsZ = z + (tmpA[2] - z) * armW;
            // In horizontal/forward poses keep soft spherical deltoid cap roundness, but fade it down during high overhead
            // elevation so superior deltoid vertices NEVER fold downward-inward into a Barbie-doll shoulder slot!
            const capFade = lerp(0.46, 0.06, smoothstep(0.08, 0.72, armK.dirY));
            const capT = smoothstep(38, 56, ry[i]) * capFade;
            if (capT > 0.01) {
              rotAroundAxisInPlace(bx, y, z, sideRig.shoulder, swingAx, swingAng * armW, tmpB);
              x = lerp(lbsX, tmpB[0], capT) + shiftX;
              y = lerp(lbsY, tmpB[1], capT);
              z = lerp(lbsZ, tmpB[2], capT);
            } else {
              x = lbsX + shiftX;
              y = lbsY;
              z = lbsZ;
            }
          }
        }
      } else {
        const shAngZ = side > 0 ? sideShoulderZPos : sideShoulderZNeg;
        if (armW > 0.002 && Math.abs(shAngZ) > 1e-4) {
          const az = side * shAngZ * armW;
          const cz = Math.cos(az);
          const sz = Math.sin(az);
          const sx0 = sideRig.shoulder[0];
          const sy0 = sideRig.shoulder[1];
          const dx = x - sx0;
          const dy = y - sy0;
          x = sx0 + dx * cz - dy * sz;
          y = sy0 + dx * sz + dy * cz;
        }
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
        const shAngY = side > 0 ? sideShoulderYPos : sideShoulderYNeg;
        if (armW > 0.002 && Math.abs(shAngY) > 1e-4) {
          const ay = side * shAngY * armW;
          const cy = Math.cos(ay);
          const sy = Math.sin(ay);
          const sx0 = sideRig.shoulder[0];
          const sz0 = sideRig.shoulder[2];
          const dx = x - sx0;
          const dz = z - sz0;
          x = sx0 + dx * cy + dz * sy;
          z = sz0 - dx * sy + dz * cy;
        }
      }
    }

    // 3f-2. Whole-Shoulder Complex Elevation (Clavicle + Acromion + Deltoid Cap + Upper Scapula + Full Arm):
    // Lifts the ENTIRE shoulder girdle as one unified anatomical unit around the sternoclavicular pivot!
    if (armK && (Math.abs(armK.clavElevZ) > 1e-4 || Math.abs(armK.clavProtY) > 1e-4)) {
      const ryi = ry[i];
      // Keep neck base (ax < 16 || ryi > 92) gracefully concave while lifting the lateral clavicle/acromion/girdle smoothly into the arm!
      const torsoClavW =
        smoothstep(16, 54, ax) * smoothstep(-6, 28, ryi) * smoothstep(92, 74, ryi);
      const cw = isArm ? Math.max(armW, torsoClavW) : torsoClavW;
      if (cw > 0.002) {
        const cSide = isArm ? side : x >= 0 ? 1 : -1;
        const clavPiv = cSide > 0 ? _clavPivotPos : _clavPivotNeg;
        if (Math.abs(armK.clavElevZ) > 1e-4) {
          rotAroundAxisInPlace(x, y, z, clavPiv, _clavAxisZ, cSide * armK.clavElevZ * cw, tmpA);
          x = tmpA[0];
          y = tmpA[1];
          z = tmpA[2];
        }
        if (Math.abs(armK.clavProtY) > 1e-4) {
          rotAroundAxisInPlace(x, y, z, clavPiv, _clavAxisY, -cSide * armK.clavProtY * cw, tmpA);
          x = tmpA[0];
          y = tmpA[1];
          z = tmpA[2];
        }
      }
    }

    // 3f-3. Post-Elevation Anatomical Rebuild (Axilla Reserve Unfolding + Pectoral Tendon + Dorsal Scapula Rotation):
    // Where bone rotation alone cannot stretch further, unfolds the tucked axilla/scapula polygons smoothly into
    // a continuous ribcage -> axilla -> triceps line (front & back), glides the pectoral insertion upward,
    // and rotates the dorsal scapulae upward/laterally with crisp anatomical relief.
    if (armK && armK.dirY > 0.12) {
      const elevT = smoothstep(0.12, 0.90, armK.dirY);
      const ryi = ry[i];
      const rzi = rz[i];
      if (elevT > 0.01 && ryi >= -4 && ryi <= 80 && ax <= 74) {
        const cSide = isArm ? side : x >= 0 ? 1 : -1;

        // Zone A: Unfolding hidden axilla (suvaco) & lateral latissimus polygons along ribcage -> triceps diagonal
        const axillaUnfold =
          smoothstep(30, 46, ax) *
          smoothstep(70, 52, ax) *
          smoothstep(-2, 22, ryi) *
          smoothstep(48, 30, ryi) *
          elevT;
        if (axillaUnfold > 0.005) {
          const postLatW = smoothstep(-4, -20, rzi);
          y += axillaUnfold * (5.2 + postLatW * 2.2);
          x += cSide * axillaUnfold * (3.4 + postLatW * 1.4);
          z -= axillaUnfold * postLatW * 1.6;
          heat = Math.max(heat, clamp(axillaUnfold * 1.35, 0, 1));
        }

        // Zone B: Front upper pectoral tendon gliding diagonally up-out into anterior deltoid / bicep
        const pecTendon =
          smoothstep(-8, 6, rzi) *
          smoothstep(16, 34, ax) *
          smoothstep(62, 44, ax) *
          smoothstep(22, 42, ryi) *
          smoothstep(64, 48, ryi) *
          elevT;
        if (pecTendon > 0.005) {
          y += pecTendon * 4.4;
          x += cSide * pecTendon * 2.2;
          z += pecTendon * 1.0;
          heat = Math.max(heat, clamp(pecTendon * 1.15, 0, 1));
        }

        // Zone C: Back dorsal scapula upward rotation, diagonal scapular spine ridge & central dorsal furrow
        const backMask = smoothstep(-8, -18, rzi);
        if (backMask > 0.01) {
          const scapBody =
            backMask *
            smoothstep(12, 26, ax) *
            smoothstep(58, 42, ax) *
            smoothstep(2, 20, ryi) *
            smoothstep(60, 42, ryi) *
            elevT;
          if (scapBody > 0.005) {
            x += cSide * scapBody * 3.6;
            y += scapBody * 4.5;
            z -= scapBody * 2.2;
            heat = Math.max(heat, clamp(scapBody * 1.25, 0, 1));
          }
          const ridgeY = 40 + (ax - 18) * 0.52;
          const scapRidge =
            backMask *
            smoothstep(14, 24, ax) *
            smoothstep(56, 44, ax) *
            gauss(ryi, ridgeY, 6.5) *
            elevT;
          if (scapRidge > 0.005) {
            z -= scapRidge * 2.1;
            y += scapRidge * 1.4;
            heat = Math.max(heat, clamp(scapRidge * 1.0, 0, 1));
          }
          const spineFurrow =
            backMask *
            smoothstep(20, 4, ax) *
            smoothstep(6, 22, ryi) *
            smoothstep(62, 46, ryi) *
            elevT;
          if (spineFurrow > 0.005) {
            z += spineFurrow * 1.5;
          }
        }

        // Zone D: Superior Acromion-to-Deltoid Bridge (eliminates any concave V-notch between trapezius and raised arm!)
        const acroBridge =
          smoothstep(34, 48, ax) *
          smoothstep(70, 56, ax) *
          smoothstep(46, 62, ryi) *
          smoothstep(82, 70, ryi) *
          elevT;
        if (acroBridge > 0.005) {
          y += acroBridge * 5.2;
          x += cSide * acroBridge * 2.4;
          heat = Math.max(heat, clamp(acroBridge * 1.1, 0, 1));
        }
      }
    }

    // 3g. Lumbar / Thoracic Spine Bend & Twist (moves waist, chest, bust, shoulders, neck, head & arms seamlessly!)
    if (lie2K || walkTorso || (armK && Math.abs(armK.spinePitch) > 1e-4)) {
      const spineW = Math.max(smoothstep(-96, 16, ry[i]), armW);
      if (spineW > 0.002) {
        applySpineTransform3D(
          x,
          y,
          z,
          lie2K ? lie2K.spineRoll : walkTorso ? walkTorso.spineRoll : 0,
          lie2K ? lie2K.spinePitch : walkTorso ? walkTorso.spinePitch : armK!.spinePitch,
          lie2K ? lie2K.spineYaw : walkTorso ? walkTorso.spineYaw : 0,
          spineW,
          tmpA
        );
        x = tmpA[0];
        y = tmpA[1];
        z = tmpA[2];
      }
    }

    // 4. Strictly Isolated 5-Bone Rigid Leg LBS + Thigh/Calf/Knee/Ankle/Toe Micro-Rebuilds
    const legW = legWeightArr[i];
    const shinW = shinWeightArr[i];
    const ankleW = ankleWeightArr[i];
    const toeW = toeWeightArr[i];

    if (action === 'walk' && walkTorso) {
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
      x += walkTorso.pelvisX;
      y += walkTorso.pelvisY;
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
    } else if (isJump && jumpK) {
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
          jumpK.angHip,
          jumpK.angKnee,
          jumpK.angAnkle,
          jumpK.angToe,
          jumpK.quadLoad,
          jumpK.calfLoad,
          legOut
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      y += jumpK.pelvisY;
    } else if (action === 'lie' && lieK) {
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
          lieK.angHip,
          lieK.angKnee,
          lieK.angAnkle,
          lieK.angToe,
          lieK.quadLoad,
          lieK.calfLoad,
          legOut
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      const [ny, nz] = rotAroundPivotX(y, z, -115, 0, lieK.bodyPitch);
      y = ny + lieK.pelvisY;
      z = nz + lieK.pelvisZ;
    } else if (action === 'lie2' && lie2K) {
      if (legW > 0.002) {
        const lSide = legSideArr[i];
        const isPos = lSide >= 0;
        const lSign = isPos ? 1 : -1;
        const lRig = isPos ? rig.legPosX : rig.legNegX;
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
          isPos ? lie2K.angHipL : lie2K.angHipR,
          isPos ? lie2K.angKneeL : lie2K.angKneeR,
          isPos ? lie2K.angAnkleL : lie2K.angAnkleR,
          isPos ? lie2K.angToeL : lie2K.angToeR,
          isPos ? lie2K.quadLoadL : lie2K.quadLoadR,
          isPos ? lie2K.calfLoadL : lie2K.calfLoadR,
          legOut,
          isPos ? lie2K.angHipZL : lie2K.angHipZR,
          isPos ? lie2K.angHipYL : lie2K.angHipYR
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      applyPelvisTransform3D(
        x,
        y,
        z,
        lie2K.bodyRoll,
        lie2K.bodyPitch,
        lie2K.bodyYaw,
        lie2K.pelvisX,
        lie2K.pelvisY,
        lie2K.pelvisZ,
        tmpA
      );
      x = tmpA[0];
      y = tmpA[1];
      z = tmpA[2];
    } else if (action === 'jumpingJack' && jjK) {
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
          jjK.angHip,
          jjK.angKnee,
          jjK.angAnkle,
          jjK.angToe,
          jjK.quadLoad,
          jjK.calfLoad,
          legOut,
          jjK.angHipZ,
          lSign * jjK.angHipY
        );
        x = legOut[0];
        y = legOut[1];
        z = legOut[2];
        heat = Math.max(heat, legHeat);
      }
      y += jjK.pelvisY;
    }

    const v = shell.verts[i];
    v.x = x;
    v.y = y;
    v.z = z;
    heatArr[i] = heat;
  }

  // 3f-4. Real-Time Pose-Space Harmonic Surface Reconstruction (True Polygon-to-Polygon Continuity Rebuild):
  // Instead of letting high-angle bone rotation fold/invert the deltoid polygons against the chest edge,
  // solves a discrete harmonic bridge across the shoulder/axilla/scapula transition (zero folds, zero
  // self-intersections, monotonic polygon flow from torso directly into the raised arm), then restores
  // anatomical thickness & relief smoothly without re-introducing creases!
  if (armK && rig.shoulderSeamVerts && rig.shoulderSeamVerts.length > 0) {
    const maxSwing = Math.max(swingAngPos, swingAngNeg);
    const seamEffort = smoothstep(0.22, 1.45, maxSwing);
    if (seamEffort > 0.01) {
      const sVerts = rig.shoulderSeamVerts;
      const sWeights = rig.shoulderSeamWeight;
      const sOffsets = rig.shoulderSeamNbrOffset;
      const sNbrs = rig.shoulderSeamNbrs;
      const sn = sVerts.length;
      if (_seamScratchX.length < sn) {
        _seamScratchX = new Float32Array(sn);
        _seamScratchY = new Float32Array(sn);
        _seamScratchZ = new Float32Array(sn);
        _seamOrigX = new Float32Array(sn);
        _seamOrigY = new Float32Array(sn);
        _seamOrigZ = new Float32Array(sn);
      }
      const verts = shell.verts;
      for (let k = 0; k < sn; k++) {
        const v = verts[sVerts[k]];
        _seamOrigX[k] = v.x;
        _seamOrigY[k] = v.y;
        _seamOrigZ[k] = v.z;
      }

      // Phase 1: 18 Harmonic Continuity Passes (discrete maximum principle -> erases 100% of accordion folds & creases!)
      const harmLam = 0.62 * seamEffort;
      for (let pass = 0; pass < 18; pass++) {
        for (let k = 0; k < sn; k++) {
          const vi = sVerts[k];
          const w = sWeights[k] * harmLam;
          const v = verts[vi];
          const start = sOffsets[k];
          const end = sOffsets[k + 1];
          const inv = 1 / (end - start);
          let ax = 0;
          let ay = 0;
          let az = 0;
          for (let e = start; e < end; e++) {
            const nv = verts[sNbrs[e]];
            ax += nv.x;
            ay += nv.y;
            az += nv.z;
          }
          _seamScratchX[k] = v.x + (ax * inv - v.x) * w;
          _seamScratchY[k] = v.y + (ay * inv - v.y) * w;
          _seamScratchZ[k] = v.z + (az * inv - v.z) * w;
        }
        for (let k = 0; k < sn; k++) {
          const v = verts[sVerts[k]];
          v.x = _seamScratchX[k];
          v.y = _seamScratchY[k];
          v.z = _seamScratchZ[k];
        }
      }

      // Phase 2: Gentle Volume-Preserving Outward Inflation (2 low-amplitude Taubin reverse-inflation steps
      // restore plump anatomical shoulder/pectoral/scapula fullness while staying 100% fold-free!)
      const inflLam = -0.24 * seamEffort;
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < sn; k++) {
          const vi = sVerts[k];
          const w = sWeights[k] * inflLam;
          const v = verts[vi];
          const start = sOffsets[k];
          const end = sOffsets[k + 1];
          const inv = 1 / (end - start);
          let ax = 0;
          let ay = 0;
          let az = 0;
          for (let e = start; e < end; e++) {
            const nv = verts[sNbrs[e]];
            ax += nv.x;
            ay += nv.y;
            az += nv.z;
          }
          _seamScratchX[k] = v.x + (ax * inv - v.x) * w;
          _seamScratchY[k] = v.y + (ay * inv - v.y) * w;
          _seamScratchZ[k] = v.z + (az * inv - v.z) * w;
        }
        for (let k = 0; k < sn; k++) {
          const v = verts[sVerts[k]];
          v.x = _seamScratchX[k];
          v.y = _seamScratchY[k];
          v.z = _seamScratchZ[k];
        }
      }

      // Phase 3: Broad front/back muscle thickness preservation (never local sharp ridges after harmonic pass!)
      // and drive rebuild heatmap from true geometric reconstruction displacement!
      const elevT = armK.dirY > 0.12 ? smoothstep(0.12, 0.90, armK.dirY) : 0;
      for (let k = 0; k < sn; k++) {
        const vi = sVerts[k];
        const v = verts[vi];
        if (elevT > 0.01) {
          const ax = Math.abs(rx[vi]);
          const ryi = ry[vi];
          const rzi = rz[vi];
          const frontFill =
            smoothstep(-8, 4, rzi) *
            smoothstep(24, 44, ax) *
            smoothstep(76, 52, ax) *
            smoothstep(20, 42, ryi) *
            smoothstep(78, 54, ryi) *
            elevT;
          const backFill =
            smoothstep(-10, -22, rzi) *
            smoothstep(16, 36, ax) *
            smoothstep(72, 48, ax) *
            smoothstep(10, 32, ryi) *
            smoothstep(76, 52, ryi) *
            elevT;
          if (frontFill > 0.005) v.z += frontFill * 2.4;
          if (backFill > 0.005) v.z -= backFill * 2.6;
        }
        const disp = Math.hypot(v.x - _seamOrigX[k], v.y - _seamOrigY[k], v.z - _seamOrigZ[k]);
        const dispHeat = clamp(disp / 8.5, 0, 1);
        heatArr[vi] = Math.max(heatArr[vi], Math.max(dispHeat, sWeights[k] * seamEffort * 0.72));
      }
    }
  }

  // Update Live Skeleton Bone Snapshot ("Palito no meio" + Limbs + 5-Finger Chains) for Base Female / Male Mesh!
  {
    const liveRig = ensureLiveRigPose(shell);
    const xformJoint = (
      side: 1 | -1,
      level: number, // 0=shoulder, 1=elbow, 2=wrist, 3=hand/fingers
      jx: number,
      jy: number,
      jz: number,
      out: Vec3
    ) => {
      let x = jx;
      let y = jy;
      let z = jz;
      const shiftX = mShoulders !== 1 ? side * shoulderDeltaX * 0.55 : 0;
      x -= shiftX;
      if (rig.posX.valid && rig.negX.valid) {
        const sRig = side > 0 ? rig.posX : rig.negX;
        const elbowAng = side > 0 ? sideElbowPos : sideElbowNeg;
        const fTwist = wristTwistRad + (side > 0 ? sideForearmTwistPos : sideForearmTwistNeg);
        const effWr = wristFlexRad + (side > 0 ? actionWristDeltaPos : actionWristDeltaNeg);
        const wrAx = side > 0 ? _armWrAxPos : _armWrAxNeg;

        if (level >= 3 && Math.abs(effWr) > 1e-4) {
          rotAroundAxisInPlace(x, y, z, sRig.wrist, wrAx, effWr, tmpA);
          x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
        }
        if (level >= 3 && Math.abs(fTwist) > 1e-4) {
          rotAroundAxisInPlace(x, y, z, sRig.elbow, sRig.forearmAxis, fTwist * side, tmpA);
          x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
        }
        if (level >= 2 && Math.abs(elbowAng) > 1e-4) {
          if (useAnatElbow) {
            rotAroundAxisInPlace(x, y, z, sRig.elbow, sRig.elbowAxis, elbowAng, tmpA);
            x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
          } else {
            const [ny, nz] = rotAroundPivotX(y, z, sRig.elbow[1], sRig.elbow[2], elbowAng);
            y = ny; z = nz;
          }
        }
        if (armK) {
          const swingAx = side > 0 ? _armSwingAxPos : _armSwingAxNeg;
          const swingAng = side > 0 ? swingAngPos : swingAngNeg;
          const armTwistAng = side > 0 ? sideArmTwistPos : sideArmTwistNeg;
          if (level >= 1 && Math.abs(armTwistAng) > 1e-4) {
            rotAroundAxisInPlace(x, y, z, sRig.shoulder, sRig.armAxis, armTwistAng * side, tmpA);
            x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
          }
          if (level >= 1 && swingAng > 1e-5) {
            rotAroundAxisInPlace(x, y, z, sRig.shoulder, swingAx, swingAng, tmpA);
            x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
          }
          x += shiftX;
          const clavPiv = side > 0 ? _clavPivotPos : _clavPivotNeg;
          if (Math.abs(armK.clavElevZ) > 1e-4) {
            rotAroundAxisInPlace(x, y, z, clavPiv, _clavAxisZ, side * armK.clavElevZ, tmpA);
            x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
          }
          if (Math.abs(armK.clavProtY) > 1e-4) {
            rotAroundAxisInPlace(x, y, z, clavPiv, _clavAxisY, -side * armK.clavProtY, tmpA);
            x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
          }
        } else {
          if (level >= 1) {
            const shAngZ = side > 0 ? sideShoulderZPos : sideShoulderZNeg;
            if (Math.abs(shAngZ) > 1e-4) {
              const az = side * shAngZ;
              const cz = Math.cos(az), sz = Math.sin(az);
              const dx = x - sRig.shoulder[0], dy = y - sRig.shoulder[1];
              x = sRig.shoulder[0] + dx * cz - dy * sz;
              y = sRig.shoulder[1] + dx * sz + dy * cz;
            }
            const shAng = side > 0 ? sideShoulderPos : sideShoulderNeg;
            if (Math.abs(shAng) > 1e-4) {
              const [ny, nz] = rotAroundPivotX(y, z, sRig.shoulder[1], sRig.shoulder[2], shAng);
              y = ny; z = nz;
            }
            const shAngY = side > 0 ? sideShoulderYPos : sideShoulderYNeg;
            if (Math.abs(shAngY) > 1e-4) {
              const ay = side * shAngY;
              const cy = Math.cos(ay), sy = Math.sin(ay);
              const dx = x - sRig.shoulder[0], dz = z - sRig.shoulder[2];
              x = sRig.shoulder[0] + dx * cy + dz * sy;
              z = sRig.shoulder[2] - dx * sy + dz * cy;
            }
          }
          x += shiftX;
        }
      } else {
        x += shiftX;
      }
      if (armK && Math.abs(armK.spinePitch) > 1e-4) {
        applySpineTransform3D(x, y, z, 0, armK.spinePitch, 0, 1, tmpA);
        x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      } else if (walkTorso) {
        applySpineTransform3D(x, y, z, walkTorso.spineRoll, walkTorso.spinePitch, walkTorso.spineYaw, 1, tmpA);
        x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      }
      if (jumpK) y += jumpK.pelvisY;
      else if (jjK) y += jjK.pelvisY;
      else if (action === 'sit') y -= 108;
      else if (walkTorso) {
        x += walkTorso.pelvisX;
        y += walkTorso.pelvisY;
      }
      else if (lieK) {
        const [ny, nz] = rotAroundPivotX(y, z, -115, 0, lieK.bodyPitch);
        y = ny + lieK.pelvisY;
        z = nz + lieK.pelvisZ;
      } else if (lie2K) {
        applySpineTransform3D(x, y, z, lie2K.spineRoll, lie2K.spinePitch, lie2K.spineYaw, 1, tmpA);
        applyPelvisTransform3D(tmpA[0], tmpA[1], tmpA[2], lie2K.bodyRoll, lie2K.bodyPitch, lie2K.bodyYaw, lie2K.pelvisX, lie2K.pelvisY, lie2K.pelvisZ, tmpB);
        x = tmpB[0]; y = tmpB[1]; z = tmpB[2];
      }
      setVec3(out, x, y, z);
    };

    const spPt = (jx: number, jy: number, jz: number, spW: number, out: Vec3) => {
      let x = jx, y = jy, z = jz;
      if (armK && Math.abs(armK.spinePitch) > 1e-4 && spW > 0.002) {
        applySpineTransform3D(x, y, z, 0, armK.spinePitch, 0, spW, tmpA);
        x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      } else if (walkTorso && spW > 0.002) {
        applySpineTransform3D(x, y, z, walkTorso.spineRoll, walkTorso.spinePitch, walkTorso.spineYaw, spW, tmpA);
        x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      }
      if (jumpK) y += jumpK.pelvisY;
      else if (jjK) y += jjK.pelvisY;
      else if (action === 'sit') y -= 108;
      else if (walkTorso) {
        x += walkTorso.pelvisX;
        y += walkTorso.pelvisY;
      }
      else if (lieK) {
        const [ny, nz] = rotAroundPivotX(y, z, -115, 0, lieK.bodyPitch);
        y = ny + lieK.pelvisY;
        z = nz + lieK.pelvisZ;
      } else if (lie2K) {
        applySpineTransform3D(x, y, z, lie2K.spineRoll, lie2K.spinePitch, lie2K.spineYaw, spW, tmpA);
        applyPelvisTransform3D(tmpA[0], tmpA[1], tmpA[2], lie2K.bodyRoll, lie2K.bodyPitch, lie2K.bodyYaw, lie2K.pelvisX, lie2K.pelvisY, lie2K.pelvisZ, tmpB);
        x = tmpB[0]; y = tmpB[1]; z = tmpB[2];
      }
      setVec3(out, x, y, z);
    };

    spPt(0, -102, -4, 0, liveRig.pelvis);
    spPt(0, -35, -3, 0.45, liveRig.waist);
    spPt(0, 42, -5, 1.0, liveRig.chest);
    spPt(0, 84, -8, 1.0, liveRig.neck);
    spPt(0, 128, -4, 1.0, liveRig.head);
    spPt(0, 135 + (178 - 135) * mHead, -2, 1.0, liveRig.headTop);

    xformJoint(1, 0, rig.posX.shoulder[0], rig.posX.shoulder[1], rig.posX.shoulder[2], liveRig.shL);
    xformJoint(1, 1, rig.posX.elbow[0], rig.posX.elbow[1], rig.posX.elbow[2], liveRig.elL);
    xformJoint(1, 2, rig.posX.wrist[0], rig.posX.wrist[1], rig.posX.wrist[2], liveRig.wrL);
    xformJoint(1, 3, rig.posX.palm[0] + rig.posX.handFwd[0] * 14, rig.posX.palm[1] + rig.posX.handFwd[1] * 14, rig.posX.palm[2] + rig.posX.handFwd[2] * 14, liveRig.handL);

    xformJoint(-1, 0, rig.negX.shoulder[0], rig.negX.shoulder[1], rig.negX.shoulder[2], liveRig.shR);
    xformJoint(-1, 1, rig.negX.elbow[0], rig.negX.elbow[1], rig.negX.elbow[2], liveRig.elR);
    xformJoint(-1, 2, rig.negX.wrist[0], rig.negX.wrist[1], rig.negX.wrist[2], liveRig.wrR);
    xformJoint(-1, 3, rig.negX.palm[0] + rig.negX.handFwd[0] * 14, rig.negX.palm[1] + rig.negX.handFwd[1] * 14, rig.negX.palm[2] + rig.negX.handFwd[2] * 14, liveRig.handR);

    const updateBaseFingers = (side: 1 | -1, sRig: HandSideRig, dstArr: Array<{ mcp: Vec3; pip: Vec3; tip: Vec3 }>) => {
      if (sRig.valid && sRig.fingers.length >= 5) {
        for (let fi = 0; fi < 5; fi++) {
          const fMeta = sRig.fingers[fi];
          const isThumb = fMeta.id === 0;
          let sideCurl = fingerCurls[fi];
          let sideSpread = spread;
          if (lie2K && lie2K.handBlend > 0.002) {
            const targetCurl = side > 0 ? lie2K.fingerCurlL : lie2K.fingerCurlR;
            const targetSpread = side > 0 ? lie2K.fingerSpreadL : lie2K.fingerSpreadR;
            sideCurl = lerp(sideCurl, targetCurl + (fi === 0 ? -0.06 : (fi - 2) * 0.015), lie2K.handBlend);
            sideSpread = lerp(sideSpread, targetSpread, lie2K.handBlend);
          }
          evalSingleFinger(fMeta.mcp[0], fMeta.mcp[1], fMeta.mcp[2], fMeta, 0.0, 0, sideCurl, sideSpread, _texRefOutA);
          xformJoint(side, 3, _texRefOutA[0], _texRefOutA[1], _texRefOutA[2], dstArr[fi].mcp);
          evalSingleFinger(fMeta.pip[0], fMeta.pip[1], fMeta.pip[2], fMeta, isThumb ? 0.46 : 0.44, 0, sideCurl, sideSpread, _texRefOutA);
          xformJoint(side, 3, _texRefOutA[0], _texRefOutA[1], _texRefOutA[2], dstArr[fi].pip);
          evalSingleFinger(fMeta.tip[0], fMeta.tip[1], fMeta.tip[2], fMeta, 1.0, 0, sideCurl, sideSpread, _texRefOutA);
          xformJoint(side, 3, _texRefOutA[0], _texRefOutA[1], _texRefOutA[2], dstArr[fi].tip);
        }
      } else {
        const wrFallback = side > 0 ? liveRig.wrL : liveRig.wrR;
        const hdFallback = side > 0 ? liveRig.handL : liveRig.handR;
        for (let fi = 0; fi < 5; fi++) {
          setVec3(dstArr[fi].mcp, wrFallback[0], wrFallback[1], wrFallback[2]);
          setVec3(dstArr[fi].pip, lerp(wrFallback[0], hdFallback[0], 0.5), lerp(wrFallback[1], hdFallback[1], 0.5), lerp(wrFallback[2], hdFallback[2], 0.5));
          setVec3(dstArr[fi].tip, hdFallback[0], hdFallback[1], hdFallback[2]);
        }
      }
    };
    updateBaseFingers(1, rig.posX, liveRig.fingersL);
    updateBaseFingers(-1, rig.negX, liveRig.fingersR);

    const spLegPt = (
      side: 1 | -1,
      wHip: number,
      wKnee: number,
      wAnkle: number,
      wToe: number,
      jx: number,
      jy: number,
      jz: number,
      out: Vec3
    ) => {
      let x = jx;
      let y = jy;
      let z = jz;
      const lRig = side > 0 ? rig.legPosX : rig.legNegX;
      if (action === 'walk' && walkTorso) {
        const k = side > 0 ? walkPos : walkNeg;
        evalLegLBS(x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig, k.angHip, k.angKnee, k.angAnkle, k.angToe, 0, 0, legOut);
        x = legOut[0] + walkTorso.pelvisX; y = legOut[1] + walkTorso.pelvisY; z = legOut[2];
      } else if (action === 'sit') {
        evalLegLBS(x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig, -1.48, 1.46, 0.03, -0.04, 0, 0, legOut);
        x = legOut[0]; y = legOut[1] - 108; z = legOut[2];
      } else if (isJump && jumpK) {
        evalLegLBS(x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig, jumpK.angHip, jumpK.angKnee, jumpK.angAnkle, jumpK.angToe, 0, 0, legOut);
        x = legOut[0]; y = legOut[1] + jumpK.pelvisY; z = legOut[2];
      } else if (action === 'lie' && lieK) {
        evalLegLBS(x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig, lieK.angHip, lieK.angKnee, lieK.angAnkle, lieK.angToe, 0, 0, legOut);
        const [ny, nz] = rotAroundPivotX(legOut[1], legOut[2], -115, 0, lieK.bodyPitch);
        x = legOut[0]; y = ny + lieK.pelvisY; z = nz + lieK.pelvisZ;
      } else if (action === 'lie2' && lie2K) {
        const isPos = side > 0;
        evalLegLBS(
          x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig,
          isPos ? lie2K.angHipL : lie2K.angHipR,
          isPos ? lie2K.angKneeL : lie2K.angKneeR,
          isPos ? lie2K.angAnkleL : lie2K.angAnkleR,
          isPos ? lie2K.angToeL : lie2K.angToeR,
          0, 0, legOut,
          isPos ? lie2K.angHipZL : lie2K.angHipZR,
          isPos ? lie2K.angHipYL : lie2K.angHipYR
        );
        applyPelvisTransform3D(legOut[0], legOut[1], legOut[2], lie2K.bodyRoll, lie2K.bodyPitch, lie2K.bodyYaw, lie2K.pelvisX, lie2K.pelvisY, lie2K.pelvisZ, tmpA);
        x = tmpA[0]; y = tmpA[1]; z = tmpA[2];
      } else if (action === 'jumpingJack' && jjK) {
        evalLegLBS(x, y, z, side, wHip, wKnee, wAnkle, wToe, 1, lRig, jjK.angHip, jjK.angKnee, jjK.angAnkle, jjK.angToe, 0, 0, legOut, jjK.angHipZ, side * jjK.angHipY);
        x = legOut[0]; y = legOut[1] + jjK.pelvisY; z = legOut[2];
      }
      setVec3(out, x, y, z);
    };

    spLegPt(1, 0, 0, 0, 0, rig.legPosX.hip[0], rig.legPosX.hip[1], rig.legPosX.hip[2], liveRig.hipL);
    spLegPt(1, 1, 0, 0, 0, rig.legPosX.knee[0], rig.legPosX.knee[1], rig.legPosX.knee[2], liveRig.kneeL);
    spLegPt(1, 1, 1, 0, 0, rig.legPosX.ankle[0], rig.legPosX.ankle[1], rig.legPosX.ankle[2], liveRig.ankleL);
    spLegPt(1, 1, 1, 1, 1, rig.legPosX.ankle[0], -406, 16, liveRig.toeL);
    spLegPt(-1, 0, 0, 0, 0, rig.legNegX.hip[0], rig.legNegX.hip[1], rig.legNegX.hip[2], liveRig.hipR);
    spLegPt(-1, 1, 0, 0, 0, rig.legNegX.knee[0], rig.legNegX.knee[1], rig.legNegX.knee[2], liveRig.kneeR);
    spLegPt(-1, 1, 1, 0, 0, rig.legNegX.ankle[0], rig.legNegX.ankle[1], rig.legNegX.ankle[2], liveRig.ankleR);
    spLegPt(-1, 1, 1, 1, 1, rig.legNegX.ankle[0], -406, 16, liveRig.toeR);
    liveRig.hasHat = false;
    liveRig.hatDetached = false;
    liveRig.hasStaff = false;

    // 5. Floor-Anchored Child Stature Scale (Infantil 650v — planted at Y = -412, 100% rotation-invariant)
    if (isChild) {
      const s = CHILD_STATURE_SCALE;
      const fy = CHILD_FLOOR_Y;
      const verts = shell.verts;
      for (let i = 0; i < V; i++) {
        const v = verts[i];
        v.x *= s;
        v.y = fy + (v.y - fy) * s;
        v.z *= s;
      }
      const scaleJoint = (pt: Vec3) => {
        pt[0] *= s;
        pt[1] = fy + (pt[1] - fy) * s;
        pt[2] *= s;
      };
      scaleJoint(liveRig.pelvis);
      scaleJoint(liveRig.waist);
      scaleJoint(liveRig.chest);
      scaleJoint(liveRig.neck);
      scaleJoint(liveRig.head);
      scaleJoint(liveRig.headTop);
      scaleJoint(liveRig.shL);
      scaleJoint(liveRig.elL);
      scaleJoint(liveRig.wrL);
      scaleJoint(liveRig.handL);
      scaleJoint(liveRig.shR);
      scaleJoint(liveRig.elR);
      scaleJoint(liveRig.wrR);
      scaleJoint(liveRig.handR);
      scaleJoint(liveRig.hipL);
      scaleJoint(liveRig.kneeL);
      scaleJoint(liveRig.ankleL);
      scaleJoint(liveRig.toeL);
      scaleJoint(liveRig.hipR);
      scaleJoint(liveRig.kneeR);
      scaleJoint(liveRig.ankleR);
      scaleJoint(liveRig.toeR);
      for (let fi = 0; fi < 5; fi++) {
        scaleJoint(liveRig.fingersL[fi].mcp);
        scaleJoint(liveRig.fingersL[fi].pip);
        scaleJoint(liveRig.fingersL[fi].tip);
        scaleJoint(liveRig.fingersR[fi].mcp);
        scaleJoint(liveRig.fingersR[fi].pip);
        scaleJoint(liveRig.fingersR[fi].tip);
      }
    }
  }

  recomputeShellNormalsAndCenters(shell);
}
