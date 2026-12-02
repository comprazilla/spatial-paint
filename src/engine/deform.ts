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
export const ARM_SEQ_PERIOD = 7.6;
export const JUMPING_JACK_PERIOD = 1.48;

export type ArmActionType =
  | 'armT'
  | 'clapFront'
  | 'armsUp'
  | 'heartHead'
  | 'armSeq'
  | 'jumpingJack';

export function isArmAction(action: ActionType): action is ArmActionType {
  return (
    action === 'armT' ||
    action === 'clapFront' ||
    action === 'armsUp' ||
    action === 'heartHead' ||
    action === 'armSeq' ||
    action === 'jumpingJack'
  );
}

export function getActionCyclePeriod(action: ActionType): number {
  if (action === 'walk') return (Math.PI * 2) / 5.2;
  if (action === 'jump') return (Math.PI * 2) / 4.2;
  if (action === 'lie') return LIE_CHOREO_PERIOD;
  if (action === 'lie2') return LIE2_CHOREO_PERIOD;
  if (action === 'armT') return ARM_T_PERIOD;
  if (action === 'clapFront') return CLAP_FRONT_PERIOD;
  if (action === 'armsUp') return ARMS_UP_PERIOD;
  if (action === 'heartHead') return HEART_HEAD_PERIOD;
  if (action === 'armSeq') return ARM_SEQ_PERIOD;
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
    if (pct < 0.22) return 'Elevando';
    if (pct < 0.44) return 'Cotovelos Fora';
    if (pct < 0.74) return 'Coração na Cabeça';
    if (pct < 0.92) return 'Retornando';
    return 'Repouso';
  }
  if (action === 'armSeq') {
    if (pct < 0.16) return 'Pose T · Escápula';
    if (pct < 0.34) return 'Palma Frente';
    if (pct < 0.52) return 'Subindo · Palma Cima';
    if (pct < 0.66) return 'Palma no Alto';
    if (pct < 0.88) return 'Coração na Cabeça';
    return 'Retornando';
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
  dx: 0.58,
  dy: 0.78,
  dz: 0.18,
  ht: -1.35,
  el: 0.78,
  ft: -0.25,
  wr: 0.0,
  cz: 0.12,
  protY: 0.02,
  scapExpand: 0.64,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: 0.01,
  fThumb: 0.05,
  fIndex: 0.42,
  fMiddle: 0.48,
  fRing: 0.44,
  fPinky: 0.36,
  fingerSpread: 0.10,
  handBlend: 0.95,
});

const ARM_KF_HEART_HEAD = (u: number): ArmChoreoKeyframe => ({
  u,
  dx: 0.49,
  dy: 0.858,
  dz: 0.15,
  ht: -1.60,
  el: 1.29,
  ft: -0.22,
  wr: 0.10,
  cz: 0.14,
  protY: 0.02,
  scapExpand: 0.82,
  scapCompress: 0.0,
  bustPress: 0.0,
  spinePitch: -0.01,
  headPitch: 0.02,
  fThumb: 0.04,
  fIndex: 0.82,
  fMiddle: 0.88,
  fRing: 0.82,
  fPinky: 0.74,
  fingerSpread: 0.04,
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
  ARM_KF_HEART_PREP(0.28),
  ARM_KF_HEART_HEAD(0.48),
  ARM_KF_HEART_HEAD(0.70),
  ARM_KF_HEART_PREP(0.84),
  ARM_KF_REST(1.0),
];

const ARM_SEQ_KFS: readonly ArmChoreoKeyframe[] = [
  ARM_KF_REST(0.0),
  ARM_KF_POSE_T(0.11),
  ARM_KF_POSE_T(0.17),
  ARM_KF_FWD_OPEN(0.25),
  ARM_KF_CLAP_FRONT(0.32),
  ARM_KF_CLAP_FRONT(0.37),
  ARM_KF_FWD_PALMS_UP(0.45),
  ARM_KF_RISING_PALMS_UP(0.53),
  ARM_KF_TOP_OPEN(0.60),
  ARM_KF_TOP_ROTATE(0.67),
  ARM_KF_OVERHEAD_CLAP(0.73),
  ARM_KF_OVERHEAD_CLAP(0.78),
  ARM_KF_HEART_HEAD(0.87),
  ARM_KF_HEART_HEAD(0.92),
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

  const walkPhase = t * 5.2;
  const walkSin = Math.sin(walkPhase);
  const isJump = action === 'jump' || action === 'jump2';
  const jumpK = isJump ? computeJumpKinematics(t, action) : null;
  const lieK = action === 'lie' ? computeLieKinematics(t) : null;
  const lie2K = action === 'lie2' ? computeLie2Kinematics(t) : null;
  const armK = isArmAction(action) ? computeArmChoreoKinematics(action, t) : null;
  const jjK = action === 'jumpingJack' ? computeJumpingJackLegKinematics(t) : null;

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
  const headYawRad = (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180 + (lie2K ? lie2K.headYaw : 0);
  const headPitchRad = (lie2K ? lie2K.headPitch : 0) + (armK ? armK.headPitch : 0);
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
    action === 'walk'
      ? -0.22 - Math.max(0, -walkSin) * 0.22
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
    action === 'walk'
      ? -0.22 - Math.max(0, walkSin) * 0.22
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
    action === 'walk'
      ? -walkSin * 0.28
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
    action === 'walk'
      ? walkSin * 0.28
      : action === 'sit'
      ? -0.18
      : jumpK
      ? jumpK.angShoulder
      : lieK
      ? lieK.angShoulder
      : lie2K
      ? lie2K.shoulderXR
      : 0;

  const sideShoulderZPos = lie2K ? lie2K.shoulderZL : 0;
  const sideShoulderZNeg = lie2K ? lie2K.shoulderZR : 0;
  const sideShoulderYPos = lie2K ? lie2K.shoulderYL : 0;
  const sideShoulderYNeg = lie2K ? lie2K.shoulderYR : 0;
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
    action === 'walk'
      ? -walkSin * 0.1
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
    action === 'walk'
      ? walkSin * 0.1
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
    if (lie2K || (armK && Math.abs(armK.spinePitch) > 1e-4)) {
      const spineW = Math.max(smoothstep(-96, 16, ry[i]), armW);
      if (spineW > 0.002) {
        applySpineTransform3D(
          x,
          y,
          z,
          lie2K ? lie2K.spineRoll : 0,
          lie2K ? lie2K.spinePitch : armK!.spinePitch,
          lie2K ? lie2K.spineYaw : 0,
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

  recomputeShellNormalsAndCenters(shell);
}
