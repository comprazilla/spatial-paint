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
export const LIE2_CHOREO_PERIOD = 4.6;

export function getActionCyclePeriod(action: ActionType): number {
  if (action === 'walk') return (Math.PI * 2) / 5.2;
  if (action === 'jump') return (Math.PI * 2) / 4.2;
  if (action === 'lie') return LIE_CHOREO_PERIOD;
  if (action === 'lie2') return LIE2_CHOREO_PERIOD;
  return 2.0; // jump2, idle, sit
}

export function getActionPhaseLabel(action: ActionType, u: number): string {
  const pct = clamp(u, 0, 1);
  if (action === 'lie') {
    if (pct < 0.03) return 'Em Pé';
    if (pct < 0.28) return 'Sentando';
    if (pct < 0.56) return 'Apoiando Mãos';
    if (pct < 0.86) return 'Reclinando';
    return 'Deitada';
  }
  if (action === 'lie2') {
    if (pct < 0.03) return 'Em Pé';
    if (pct < 0.26) return 'Ajoelhando';
    if (pct < 0.48) return 'Sentando de Lado';
    if (pct < 0.68) return 'Apoiando Cotovelo';
    if (pct < 0.88) return 'Deitando no Chão';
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
  shoulderZL: number;
  elbowL: number;
  wristL: number;
  // Right arm (-X)
  shoulderXR: number;
  shoulderZR: number;
  elbowR: number;
  wristR: number;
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
  shoulderZL: number;
  elbowL: number;
  wristL: number;
  shoulderXR: number;
  shoulderZR: number;
  elbowR: number;
  wristR: number;
}

/**
 * 6 biomechanically sculpted asymmetric keyframes for lying down directly onto the studio floor
 * (Y_FLOOR = -412.0) without robotic symmetry:
 *   0.00 Em Pé -> 0.22 Ajoelhando (half-kneel on right knee, left foot planted) ->
 *   0.42 Sentando de Lado (shifting onto right hip with right hand planted on floor) ->
 *   0.62 Apoiando Cotovelo (reclining onto right forearm, staggered legs sliding out) ->
 *   0.84 Deitando no Chão (upper back & shoulders settling, chin still gently tucked) ->
 *   1.00 Deitada no Chão (flat supine rest with relaxed turnout & soft arms on floor)
 */
const LIE2_KEYFRAMES: readonly Lie2Keyframe[] = [
  {
    // KF0: Em Pé (Standing natural on floor)
    u: 0.0,
    bodyPitch: 0.0,
    bodyYaw: 0.0,
    bodyRoll: 0.0,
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
    shoulderZL: 0.0,
    elbowL: 0.0,
    wristL: 0.0,
    shoulderXR: 0.0,
    shoulderZR: 0.0,
    elbowR: 0.0,
    wristR: 0.0,
  },
  {
    // KF1: Ajoelhando (Asymmetric half-kneel: right knee drops to floor, left foot planted forward)
    u: 0.22,
    bodyPitch: 0.20,
    bodyYaw: -0.14,
    bodyRoll: 0.08,
    pelvisX: -4.0,
    pelvisZ: -8.0,
    headPitch: 0.22,
    headYaw: -0.16,
    angHipL: -1.78,
    angHipZL: 0.14,
    angHipYL: 0.12,
    angKneeL: 1.72,
    angAnkleL: -0.16,
    angToeL: 0.14,
    angHipR: 0.12,
    angHipZR: 0.08,
    angHipYR: -0.06,
    angKneeR: 1.48,
    angAnkleR: -0.22,
    angToeR: -0.42,
    shoulderXL: -0.46,
    shoulderZL: -0.24,
    elbowL: -0.48,
    wristL: -0.10,
    shoulderXR: -0.22,
    shoulderZR: -0.22,
    elbowR: -0.18,
    wristR: -0.34,
  },
  {
    // KF2: Sentando de Lado no Chão (Weight shifts onto right hip, right hand props on floor)
    u: 0.42,
    bodyPitch: -0.34,
    bodyYaw: -0.32,
    bodyRoll: 0.26,
    pelvisX: -14.0,
    pelvisZ: -14.0,
    headPitch: 0.28,
    headYaw: -0.20,
    angHipL: -1.46,
    angHipZL: 0.18,
    angHipYL: 0.16,
    angKneeL: 1.54,
    angAnkleL: -0.18,
    angToeL: 0.08,
    angHipR: -0.98,
    angHipZR: 0.26,
    angHipYR: -0.26,
    angKneeR: 1.38,
    angAnkleR: 0.24,
    angToeR: -0.06,
    shoulderXL: -0.42,
    shoulderZL: -0.26,
    elbowL: -0.52,
    wristL: 0.06,
    shoulderXR: 0.44,
    shoulderZR: -0.16,
    elbowR: -0.32,
    wristR: -0.58,
  },
  {
    // KF3: Apoiando Cotovelo (Easing onto right elbow/shoulder blade, right leg sliding out first)
    u: 0.62,
    bodyPitch: -1.10,
    bodyYaw: -0.14,
    bodyRoll: 0.12,
    pelvisX: -6.0,
    pelvisZ: -6.0,
    headPitch: 0.34,
    headYaw: -0.08,
    angHipL: -0.68,
    angHipZL: 0.14,
    angHipYL: 0.12,
    angKneeL: 0.92,
    angAnkleL: 0.04,
    angToeL: 0.0,
    angHipR: -0.30,
    angHipZR: 0.08,
    angHipYR: -0.10,
    angKneeR: 0.40,
    angAnkleR: 0.22,
    angToeR: -0.04,
    shoulderXL: 0.10,
    shoulderZL: -0.16,
    elbowL: -0.42,
    wristL: 0.04,
    shoulderXR: 0.34,
    shoulderZR: -0.12,
    elbowR: -0.82,
    wristR: -0.26,
  },
  {
    // KF4: Deitando no Chão (Shoulders touch floor, head lowers gently, left leg finishes sliding)
    u: 0.84,
    bodyPitch: -1.55,
    bodyYaw: -0.02,
    bodyRoll: 0.02,
    pelvisX: 0.0,
    pelvisZ: 0.0,
    headPitch: 0.06,
    headYaw: 0.08,
    angHipL: -0.08,
    angHipZL: 0.07,
    angHipYL: 0.11,
    angKneeL: 0.16,
    angAnkleL: 0.26,
    angToeL: -0.04,
    angHipR: -0.04,
    angHipZR: 0.05,
    angHipYR: -0.09,
    angKneeR: 0.09,
    angAnkleR: 0.28,
    angToeR: -0.04,
    shoulderXL: -0.04,
    shoulderZL: -0.22,
    elbowL: -0.20,
    wristL: 0.06,
    shoulderXR: -0.02,
    shoulderZR: -0.18,
    elbowR: -0.16,
    wristR: 0.08,
  },
  {
    // KF5: Deitada no Chão (Settled flat supine rest on floor, relaxed arms & legs, natural turnout)
    u: 1.0,
    bodyPitch: -Math.PI * 0.5,
    bodyYaw: 0.0,
    bodyRoll: 0.0,
    pelvisX: 0.0,
    pelvisZ: 0.0,
    headPitch: 0.0,
    headYaw: 0.10,
    angHipL: -0.05,
    angHipZL: 0.06,
    angHipYL: 0.12,
    angKneeL: 0.11,
    angAnkleL: 0.28,
    angToeL: -0.04,
    angHipR: -0.03,
    angHipZR: 0.05,
    angHipYR: -0.10,
    angKneeR: 0.08,
    angAnkleR: 0.30,
    angToeR: -0.04,
    shoulderXL: -0.04,
    shoulderZL: -0.24,
    elbowL: -0.18,
    wristL: 0.06,
    shoulderXR: -0.03,
    shoulderZR: -0.20,
    elbowR: -0.14,
    wristR: 0.08,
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
 * Analytical forward-kinematics probe for one leg landmark (knee or foot sole) in local body space.
 */
function evalLegContactLandmark(
  px: number,
  py: number,
  pz: number,
  sideSign: 1 | -1,
  isFoot: boolean,
  angHip: number,
  angHipZ: number,
  angHipY: number,
  angKnee: number,
  angAnkle: number,
  out: [number, number, number]
): void {
  const hipX = sideSign * 28;
  const hipY = -102;
  const hipZ = -6;
  const kneeY = -230;
  const kneeZ = -10;
  const ankleY = -376;
  const ankleZ = -24;

  let ry = py;
  let rz = pz;
  if (isFoot) {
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

const FLOOR_PLANE_Y = -412.0;

/**
 * Computes Deitar 2 (No Chão) natural asymmetric floor choreography with automatic exact floor-contact
 * height solving so her feet, knees, hips, back, and head stay continuously grounded on Y = -412.0
 * with ZERO mid-air floating and ZERO floor clipping.
 */
export function computeLie2Kinematics(t: number): Lie2Kinematics {
  const u = clamp(t / LIE2_CHOREO_PERIOD, 0, 1);

  const bodyPitch = sampleLie2Track(u, 'bodyPitch');
  const bodyYaw = sampleLie2Track(u, 'bodyYaw');
  const bodyRoll = sampleLie2Track(u, 'bodyRoll');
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
  const shoulderZL = sampleLie2Track(u, 'shoulderZL');
  const elbowL = sampleLie2Track(u, 'elbowL');
  const wristL = sampleLie2Track(u, 'wristL');

  const shoulderXR = sampleLie2Track(u, 'shoulderXR');
  const shoulderZR = sampleLie2Track(u, 'shoulderZR');
  const elbowR = sampleLie2Track(u, 'elbowR');
  const wristR = sampleLie2Track(u, 'wristR');

  // Exact analytical floor-contact solver: compute world Y of 11 anatomical contact landmarks
  // with ty=0, then shift pelvisY so the lowest supporting surface sits flush on Y_FLOOR = -412.0!
  let minY = 1e9;
  const probeWorld = (lx: number, ly: number, lz: number, pad = 0) => {
    applyPelvisTransform3D(lx, ly, lz, bodyRoll, bodyPitch, bodyYaw, pelvisX, 0, pelvisZ, _probePt);
    const yPad = _probePt[1] - pad;
    if (yPad < minY) minY = yPad;
  };

  // Left foot heel & ball
  evalLegContactLandmark(30, -412, -22, 1, true, angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(30, -412, 16, 1, true, angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2]);

  // Right foot heel & ball
  evalLegContactLandmark(-30, -412, -22, -1, true, angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2]);
  evalLegContactLandmark(-30, -412, 16, -1, true, angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2]);

  // Left & Right knees (kneecap radius ~17u)
  evalLegContactLandmark(28, -230, 8, 1, false, angHipL, angHipZL, angHipYL, angKneeL, angAnkleL, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2], 16);
  evalLegContactLandmark(-28, -230, 8, -1, false, angHipR, angHipZR, angHipYR, angKneeR, angAnkleR, _probePt);
  probeWorld(_probePt[0], _probePt[1], _probePt[2], 16);

  // Pelvis / glutes, mid-back, upper back & back of head (occiput)
  probeWorld(-28, -108, -28, 6);
  probeWorld(0, -108, -32, 2);
  probeWorld(0, -12, -28, 2);
  probeWorld(0, 42, -30, 2);
  probeWorld(0, 148, -36, 2);

  const pelvisY = FLOOR_PLANE_Y - minY;

  const quadLoadL = clamp(Math.max(0, -angHipL) * 0.45 * (1 - smoothstep(0.65, 0.92, u)), 0, 1);
  const calfLoadL = clamp(Math.abs(angAnkleL) * 0.8 * (1 - smoothstep(0.65, 0.92, u)), 0, 1);
  const quadLoadR = clamp(Math.max(0, angKneeR - 0.3) * 0.42 * (1 - smoothstep(0.55, 0.88, u)), 0, 1);
  const calfLoadR = clamp(Math.abs(angAnkleR) * 0.75 * (1 - smoothstep(0.55, 0.88, u)), 0, 1);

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
    shoulderZL,
    elbowL,
    wristL,
    shoulderXR,
    shoulderZR,
    elbowR,
    wristR,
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
  const headPitchRad = lie2K ? lie2K.headPitch : 0;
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

  const actionWristDeltaPos =
    action === 'walk'
      ? -walkSin * 0.1
      : jumpK
      ? jumpK.angWrist
      : lieK
      ? lieK.angWrist
      : lie2K
      ? lie2K.wristL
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

      // 3e. Shoulder Swing (Pitch X + Abduction/Adduction Z)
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
    }

    const v = shell.verts[i];
    v.x = x;
    v.y = y;
    v.z = z;
    heatArr[i] = heat;
  }

  recomputeShellNormalsAndCenters(shell);
}
