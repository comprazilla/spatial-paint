import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../engine/deform';
import type { MeshShell } from '../engine/types';

export type FaceExpressionId =
  | 'stoic'
  | 'happy'
  | 'sad'
  | 'battle'
  | 'surprised'
  | 'worried'
  | 'determined'
  | 'shy'
  | 'glance'
  | 'blink';

export const BONE_NAMES = [
  'pelvis',    // 0
  'spine',     // 1
  'chest',     // 2
  'neck',      // 3
  'head',      // 4
  'upperArmL', // 5 (+X anatomical left)
  'forearmL',  // 6
  'handL',     // 7
  'upperArmR', // 8 (-X anatomical right)
  'forearmR',  // 9
  'handR',     // 10
  'thighL',    // 11 (+X)
  'shinL',     // 12
  'footL',     // 13
  'thighR',    // 14 (-X)
  'shinR',     // 15
  'footR',     // 16
] as const;

export const BONE_COUNT = BONE_NAMES.length;
export const BONE_PARENT: readonly number[] = [
  -1, // 0 pelvis
  0,  // 1 spine
  1,  // 2 chest
  2,  // 3 neck
  3,  // 4 head
  2,  // 5 upperArmL
  5,  // 6 forearmL
  6,  // 7 handL
  2,  // 8 upperArmR
  8,  // 9 forearmR
  9,  // 10 handR
  0,  // 11 thighL
  11, // 12 shinL
  12, // 13 footL
  0,  // 14 thighR
  14, // 15 shinR
  15, // 16 footR
];

export interface ActionPoseAngles {
  rootX: number;
  rootY: number;
  rootZ: number;
  rootRotX: number;
  rootRotY: number;
  rootRotZ: number;
  spineX: number;
  spineY: number;
  spineZ: number;
  chestX: number;
  chestY: number;
  chestZ: number;
  headX: number;
  headY: number;
  headZ: number;
  armLX: number;
  armLY: number;
  armLZ: number;
  forearmLX: number;
  forearmLY: number;
  handLZ: number;
  armRX: number;
  armRY: number;
  armRZ: number;
  forearmRX: number;
  forearmRY: number;
  handRZ: number;
  thighLX: number;
  thighLZ: number;
  shinLX: number;
  thighRX: number;
  thighRZ: number;
  shinRX: number;
}

export interface CameraShotState {
  yaw: number;
  pitch: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  shake: number;
}

export interface LeviActionFrame {
  actIndex: number;
  actLabel: string;
  pose: ActionPoseAngles;
  expression: FaceExpressionId;
  bladesVisible: boolean;
  windBoost: number;
  slashArcAlpha: number;
  slashArcSpin: number;
  xSlashAlpha: number;
  speedLinesAlpha: number;
  sparksAlpha: number;
  dustAlpha: number;
  dustProgress: number;
  impactFrame: number; // 0..1 sakuga monochrome flash
  camera: CameraShotState;
}

export const ACTION_DURATION_SEC = 10.0;

export const ACTION_ACTS = [
  { start: 0.0, end: 2.2, label: 'I · Olhar' },
  { start: 2.2, end: 4.2, label: 'II · Saque' },
  { start: 4.2, end: 6.6, label: 'III · Giro' },
  { start: 6.6, end: 8.2, label: 'IV · Pouso' },
  { start: 8.2, end: 10.0, label: 'V · Capitão' },
] as const;

const NEUTRAL_POSE: ActionPoseAngles = {
  rootX: 0, rootY: 0, rootZ: 0,
  rootRotX: 0, rootRotY: 0, rootRotZ: 0,
  spineX: 0, spineY: 0, spineZ: 0,
  chestX: 0, chestY: 0, chestZ: 0,
  headX: 0, headY: 0, headZ: 0,
  // Arms lowered naturally from A-pose (~36° down)
  armLX: 0.04, armLY: 0.0, armLZ: -0.58,
  forearmLX: 0.14, forearmLY: 0.10, handLZ: 0.0,
  armRX: 0.04, armRY: 0.0, armRZ: 0.58,
  forearmRX: 0.14, forearmRY: -0.10, handRZ: 0.0,
  thighLX: 0.0, thighLZ: 0.03, shinLX: 0.02,
  thighRX: 0.0, thighRZ: -0.03, shinRX: 0.02,
};

interface PoseKeyframe {
  t: number;
  p: Partial<ActionPoseAngles>;
}

// 10-second Levi Ackerman anime action keyframes (crisp dynamic silhouettes!)
const LEVI_KEYFRAMES: PoseKeyframe[] = [
  // 0.0s: Stoic hero stance looking slightly off-angle into sunset breeze
  {
    t: 0.0,
    p: {
      rootY: 0, rootRotY: -0.14,
      spineY: 0.08, chestY: 0.10,
      headX: 0.04, headY: -0.22, headZ: -0.04,
      armLX: 0.06, armLZ: -0.62, forearmLX: 0.22,
      armRX: 0.10, armRZ: 0.62, forearmRX: 0.26,
      thighLX: -0.04, thighLZ: 0.05, shinLX: 0.05,
      thighRX: 0.06, thighRZ: -0.05, shinRX: 0.04,
    },
  },
  // 1.15s: Head snaps sharply toward camera after blink — cold captain glare!
  {
    t: 1.15,
    p: {
      rootY: 0, rootRotY: -0.10,
      spineY: 0.05, chestY: 0.12,
      headX: -0.04, headY: 0.24, headZ: 0.05,
      armLX: 0.12, armLZ: -0.64, forearmLX: 0.28,
      armRX: 0.22, armRY: -0.18, armRZ: 0.54, forearmRX: 0.45,
      thighLX: -0.04, thighLZ: 0.05, shinLX: 0.05,
      thighRX: 0.06, thighRZ: -0.05, shinRX: 0.04,
    },
  },
  // 2.2s: Act II begins — draws twin ODM blades, coil down
  {
    t: 2.2,
    p: {
      rootY: -16, rootZ: -4, rootRotY: -0.26,
      spineX: 0.14, spineY: -0.10, chestX: 0.10, chestY: 0.16,
      headX: -0.14, headY: 0.22, headZ: 0.04,
      armLX: 0.55, armLY: 0.45, armLZ: -0.45, forearmLX: 1.05,
      armRX: 0.62, armRY: -0.42, armRZ: 0.45, forearmRX: 1.12,
      thighLX: -0.34, thighLZ: 0.12, shinLX: 0.52,
      thighRX: -0.22, thighRZ: -0.12, shinRX: 0.42,
    },
  },
  // 3.1s: Iconic Levi wide combat stance — left blade forward, right blade reverse-grip swept back!
  {
    t: 3.1,
    p: {
      rootY: -36, rootZ: 10, rootRotY: -0.42,
      spineX: 0.28, spineY: -0.18, chestX: 0.18, chestY: 0.34,
      headX: -0.32, headY: 0.28, headZ: -0.06,
      armLX: 0.78, armLY: -0.32, armLZ: -0.12, forearmLX: 0.62, forearmLY: -0.25,
      armRX: -0.42, armRY: 0.38, armRZ: 0.18, forearmRX: 0.55, forearmRY: 0.35,
      thighLX: -0.68, thighLZ: 0.18, shinLX: 0.96,
      thighRX: -0.38, thighRZ: -0.16, shinRX: 0.76,
    },
  },
  // 4.05s: Deep coiled anticipation crouch right before explosive ODM launch!
  {
    t: 4.05,
    p: {
      rootY: -54, rootZ: 20, rootRotY: -0.58, rootRotX: 0.14,
      spineX: 0.40, spineY: -0.24, chestX: 0.22, chestY: 0.42,
      headX: -0.44, headY: 0.36, headZ: -0.08,
      armLX: 0.92, armLY: -0.48, armLZ: -0.20, forearmLX: 0.85,
      armRX: -0.65, armRY: 0.52, armRZ: 0.24, forearmRX: 0.72,
      thighLX: -0.92, thighLZ: 0.22, shinLX: 1.28,
      thighRX: -0.58, thighRZ: -0.18, shinRX: 1.05,
    },
  },
  // 4.75s: Explosive vertical launch into the sunset sky!
  {
    t: 4.75,
    p: {
      rootY: 78, rootZ: 48, rootRotY: 0.45, rootRotX: 0.26, rootRotZ: -0.16,
      spineX: -0.12, spineY: 0.28, chestX: -0.08, chestY: 0.32,
      headX: 0.10, headY: -0.18, headZ: 0.08,
      armLX: 0.35, armLY: -0.40, armLZ: 0.28, forearmLX: 0.32,
      armRX: 0.42, armRY: 0.42, armRZ: -0.24, forearmRX: 0.35,
      thighLX: -0.78, thighLZ: 0.14, shinLX: 1.32,
      thighRX: 0.24, thighRZ: -0.10, shinRX: 0.65,
    },
  },
  // 5.55s: Peak Levi Spinning Tornado Slash (360° -> 720° aerial horizontal spin, blades fully extended!)
  {
    t: 5.55,
    p: {
      rootY: 96, rootZ: 32, rootRotY: Math.PI * 2.35, rootRotX: 0.42, rootRotZ: 0.28,
      spineX: 0.18, spineY: 0.38, chestX: 0.12, chestY: 0.46,
      headX: -0.20, headY: -0.26, headZ: -0.10,
      armLX: 0.24, armLY: -0.28, armLZ: 0.32, forearmLX: 0.18,
      armRX: 0.28, armRY: 0.32, armRZ: -0.32, forearmRX: 0.18,
      thighLX: -0.58, thighLZ: 0.18, shinLX: 1.12,
      thighRX: -0.32, thighRZ: -0.16, shinRX: 0.88,
    },
  },
  // 6.22s: CLIMAX TWIN-BLADE X-SLASH IMPACT FRAME!
  {
    t: 6.22,
    p: {
      rootY: 66, rootZ: 6, rootRotY: Math.PI * 4.05, rootRotX: 0.22, rootRotZ: -0.12,
      spineX: 0.32, spineY: -0.34, chestX: 0.24, chestY: -0.44,
      headX: -0.28, headY: 0.34, headZ: 0.08,
      armLX: 1.05, armLY: 0.72, armLZ: 0.08, forearmLX: 0.45,
      armRX: 1.05, armRY: -0.72, armRZ: -0.08, forearmRX: 0.45,
      thighLX: -0.48, thighLZ: 0.16, shinLX: 0.82,
      thighRX: 0.16, thighRZ: -0.16, shinRX: 0.55,
    },
  },
  // 6.95s: Low tactical three-point hero landing crouch (dust burst!)
  {
    t: 6.95,
    p: {
      rootY: -56, rootZ: 0, rootRotY: Math.PI * 4.0 + 0.22, rootRotX: 0.10, rootRotZ: 0.0,
      spineX: 0.42, spineY: -0.12, chestX: 0.22, chestY: 0.18,
      headX: -0.48, headY: -0.14, headZ: 0.04,
      armLX: 0.88, armLY: 0.18, armLZ: -0.24, forearmLX: 0.52,
      armRX: -0.58, armRY: -0.18, armRZ: 0.22, forearmRX: 0.46,
      thighLX: -0.96, thighLZ: 0.20, shinLX: 1.38,
      thighRX: -0.46, thighRZ: -0.18, shinRX: 1.08,
    },
  },
  // 7.95s: Rising powerfully from the dust plume
  {
    t: 7.95,
    p: {
      rootY: -12, rootZ: 0, rootRotY: Math.PI * 4.0 + 0.10, rootRotX: 0.0, rootRotZ: 0.0,
      spineX: 0.10, spineY: -0.04, chestX: 0.06, chestY: 0.08,
      headX: -0.10, headY: -0.06, headZ: 0.0,
      armLX: 0.18, armLY: 0.0, armLZ: -0.52, forearmLX: 0.34,
      armRX: -0.12, armRY: 0.0, armRZ: 0.48, forearmRX: 0.32,
      thighLX: -0.22, thighLZ: 0.08, shinLX: 0.34,
      thighRX: -0.12, thighRZ: -0.08, shinRX: 0.22,
    },
  },
  // 8.85s: Iconic triumphant Captain hero pose (blades flicked cleanly at sides)
  {
    t: 8.85,
    p: {
      rootY: 0, rootZ: 0, rootRotY: Math.PI * 4.0 - 0.12,
      spineX: 0.0, spineY: 0.06, chestX: -0.02, chestY: 0.10,
      headX: 0.02, headY: 0.12, headZ: -0.02,
      armLX: 0.08, armLZ: -0.58, forearmLX: 0.24,
      armRX: 0.12, armRZ: 0.56, forearmRX: 0.28,
      thighLX: -0.04, thighLZ: 0.06, shinLX: 0.06,
      thighRX: 0.06, thighRZ: -0.06, shinRX: 0.05,
    },
  },
  // 10.0s: Seamless loop back into Act I opening stance
  {
    t: 10.0,
    p: {
      rootY: 0, rootZ: 0, rootRotY: Math.PI * 4.0 - 0.14,
      spineY: 0.08, chestY: 0.10,
      headX: 0.04, headY: -0.22, headZ: -0.04,
      armLX: 0.06, armLZ: -0.62, forearmLX: 0.22,
      armRX: 0.10, armRZ: 0.62, forearmRX: 0.26,
      thighLX: -0.04, thighLZ: 0.05, shinLX: 0.05,
      thighRX: 0.06, thighRZ: -0.05, shinRX: 0.04,
    },
  },
];

function fillPose(partial: Partial<ActionPoseAngles>): ActionPoseAngles {
  return { ...NEUTRAL_POSE, ...partial };
}

function sampleKeyframedPose(t: number): ActionPoseAngles {
  const ct = ((t % ACTION_DURATION_SEC) + ACTION_DURATION_SEC) % ACTION_DURATION_SEC;
  let k0 = LEVI_KEYFRAMES[0];
  let k1 = LEVI_KEYFRAMES[LEVI_KEYFRAMES.length - 1];
  for (let i = 0; i < LEVI_KEYFRAMES.length - 1; i++) {
    if (ct >= LEVI_KEYFRAMES[i].t && ct <= LEVI_KEYFRAMES[i + 1].t) {
      k0 = LEVI_KEYFRAMES[i];
      k1 = LEVI_KEYFRAMES[i + 1];
      break;
    }
  }
  const p0 = fillPose(k0.p);
  const p1 = fillPose(k1.p);
  const rawU = clamp((ct - k0.t) / Math.max(0.001, k1.t - k0.t), 0, 1);
  // Crisp anime ease-in-out curve (fast snap in the middle, holds clean keyframes!)
  const u = smoothstep(0, 1, rawU);

  const out: ActionPoseAngles = { ...p0 };
  (Object.keys(NEUTRAL_POSE) as (keyof ActionPoseAngles)[]).forEach((key) => {
    out[key] = lerp(p0[key], p1[key], u);
  });

  // Subtle living breath micro-motion during calm acts
  const breath = Math.sin(ct * 2.6);
  out.chestX += breath * 0.015;
  return out;
}

/**
 * Evaluates the complete 10-second Levi Pixel Art HD action sequence at time `rawTime`.
 * When `stepped12fps` is true, character pose timing is quantized to authentic 12 FPS anime
 * ("on twos" stepped keyframes!) while camera & VFX retain kinetic punch.
 */
export function evaluateLevi10sSequence(rawTime: number, stepped12fps: boolean): LeviActionFrame {
  const t = ((rawTime % ACTION_DURATION_SEC) + ACTION_DURATION_SEC) % ACTION_DURATION_SEC;
  // Quantize pose evaluation to 12 fps stepped anime cadence when enabled
  const poseT = stepped12fps ? Math.floor(t * 12) / 12 : t;
  const pose = sampleKeyframedPose(poseT);

  // Act index & label
  let actIndex = 0;
  for (let i = 0; i < ACTION_ACTS.length; i++) {
    if (t >= ACTION_ACTS[i].start && t < ACTION_ACTS[i].end) {
      actIndex = i;
      break;
    }
  }
  const actLabel = ACTION_ACTS[actIndex].label;

  // Sprite-swap facial expressions synced to dramatic story beats!
  let expression: FaceExpressionId = 'stoic';
  if ((t >= 0.88 && t <= 1.04) || (t >= 9.15 && t <= 9.30)) {
    expression = 'blink';
  } else if (t > 1.04 && t < 2.2) {
    expression = 'glance';
  } else if (t >= 2.6 && t <= 7.45) {
    expression = 'battle';
  }

  // Twin ODM blades drawn from Act II onward
  const bladesVisible = t >= 2.05;

  // Dynamic sunset wind intensity ramping during launch & tornado spin
  const windBoost =
    t >= 4.2 && t <= 7.2
      ? 1.0
      : t >= 2.2 && t < 4.2
        ? lerp(0.55, 0.92, (t - 2.2) / 2.0)
        : 0.62;

  // 3D Polygonal Slash Smear Arcs during 720° Levi Cyclone Spin!
  const slashArcAlpha =
    smoothstep(4.75, 5.05, t) * smoothstep(6.48, 6.18, t);
  const slashArcSpin = (t - 4.75) * 14.5;

  // Climax Twin-Blade X-Slash Smear right around 6.10s..6.52s
  const xSlashAlpha =
    smoothstep(6.08, 6.18, t) * smoothstep(6.58, 6.32, t);

  // Authentic 2-frame monochrome high-contrast anime IMPACT FRAME (6.16s .. 6.30s)!
  const impactFrame =
    t >= 6.16 && t <= 6.30 ? 1.0 : t >= 6.12 && t <= 6.34 ? 0.45 : 0.0;

  // Diagonal Anime Speed Lines during launch & spin
  const speedLinesAlpha =
    smoothstep(4.15, 4.45, t) * smoothstep(6.75, 6.35, t);

  // Steel blade sparks during blade draw, spin, and landing
  const drawSpark = smoothstep(2.15, 2.32, t) * smoothstep(2.75, 2.48, t);
  const spinSpark = smoothstep(4.95, 5.20, t) * smoothstep(6.65, 6.28, t);
  const sparksAlpha = clamp(Math.max(drawSpark * 0.85, spinSpark), 0, 1);

  // Tactical landing dust plume (6.68s .. 7.85s)
  const dustProgress = clamp((t - 6.68) / 1.15, 0, 1);
  const dustAlpha = smoothstep(6.66, 6.82, t) * smoothstep(7.90, 7.25, t);

  // Multi-angle Anime Camera Choreography (crisp cuts between Acts!)
  let camera: CameraShotState;
  if (t < 2.2) {
    // Act I: Tight dramatic hero bust close-up pushing smoothly in
    const u = smoothstep(0, 1, t / 2.2);
    camera = {
      yaw: lerp(0.36, 0.22, u),
      pitch: lerp(0.02, -0.02, u),
      distance: lerp(305, 255, u),
      targetX: 0,
      targetY: lerp(104, 118, u),
      targetZ: 0,
      shake: 0,
    };
  } else if (t < 4.2) {
    // Act II: Crisp cut to dynamic low-angle mid-body orbit during blade draw & crouch!
    const u = smoothstep(0, 1, (t - 2.2) / 2.0);
    camera = {
      yaw: lerp(-0.48, 0.42, u),
      pitch: lerp(-0.04, 0.08, u),
      distance: lerp(460, 405, u),
      targetX: 0,
      targetY: lerp(22, -26, u),
      targetZ: 8,
      shake: drawSpark * 2.8,
    };
  } else if (t < 6.6) {
    // Act III: Explosive aerial action pull-back + rapid kinetic sweep + impact shake!
    const u = clamp((t - 4.2) / 2.4, 0, 1);
    const impactPunch = impactFrame > 0.1 ? 14.0 : spinSpark * 5.2;
    camera = {
      yaw: lerp(0.55, -0.52, smoothstep(0, 1, u)),
      pitch: lerp(-0.14, 0.16, u),
      distance: lerp(610, 495, smoothstep(0.15, 0.92, u)) - impactFrame * 48,
      targetX: 0,
      targetY: lerp(40, 62, Math.sin(u * Math.PI)),
      targetZ: 24,
      shake: impactPunch,
    };
  } else if (t < 8.2) {
    // Act IV: Low heroic angle catching Levi's dust landing & powerful rise!
    const u = smoothstep(0, 1, (t - 6.6) / 1.6);
    const landShake = smoothstep(6.65, 6.76, t) * smoothstep(7.15, 6.82, t) * 9.5;
    camera = {
      yaw: lerp(-0.34, 0.24, u),
      pitch: lerp(-0.11, 0.02, u),
      distance: lerp(490, 390, u),
      targetX: 0,
      targetY: lerp(-68, 28, u),
      targetZ: 0,
      shake: landShake,
    };
  } else {
    // Act V: Slow heroic push-in on Captain Levi against golden sunset sky
    const u = smoothstep(0, 1, (t - 8.2) / 1.8);
    camera = {
      yaw: lerp(0.24, 0.34, u),
      pitch: lerp(0.02, 0.04, u),
      distance: lerp(390, 325, u),
      targetX: 0,
      targetY: lerp(46, 66, u),
      targetZ: 0,
      shake: 0,
    };
  }

  return {
    actIndex,
    actLabel,
    pose,
    expression,
    bladesVisible,
    windBoost,
    slashArcAlpha,
    slashArcSpin,
    xSlashAlpha,
    speedLinesAlpha,
    sparksAlpha,
    dustAlpha,
    dustProgress,
    impactFrame,
    camera,
  };
}

export interface VertexBoneSkin {
  b0: Uint8Array;
  b1: Uint8Array;
  w0: Float32Array;
  w1: Float32Array;
}

/**
 * Hierarchical 17-Bone Skeletal Rig built directly from the measured joint positions of
 * our anatomical `MeshShell` (male Levi or female base)!
 * Computes exact bone world matrices + skinning delta matrices (`worldMat * invRestMat`)
 * with ZERO per-frame heap allocations!
 */
export class ScoutBoneRig {
  public readonly restPos: THREE.Vector3[];
  public readonly worldMatrices: THREE.Matrix4[];
  public readonly skinMatrices: THREE.Matrix4[];
  public readonly invRestMatrices: THREE.Matrix4[];

  private readonly localMatrices: THREE.Matrix4[];
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpPos = new THREE.Vector3();

  constructor(shell: MeshShell) {
    const rig = shell.rig;
    const shL = rig.posX.shoulder;
    const elL = rig.posX.elbow;
    const wrL = rig.posX.wrist;
    const shR = rig.negX.shoulder;
    const elR = rig.negX.elbow;
    const wrR = rig.negX.wrist;

    const hipL = rig.legPosX.hip;
    const kneeL = rig.legPosX.knee;
    const ankL = rig.legPosX.ankle;
    const hipR = rig.legNegX.hip;
    const kneeR = rig.legNegX.knee;
    const ankR = rig.legNegX.ankle;

    const pelvisY = (hipL[1] + hipR[1]) * 0.5;
    const shoulderY = (shL[1] + shR[1]) * 0.5;
    const spineY = lerp(pelvisY, shoulderY, 0.36);
    const chestY = lerp(pelvisY, shoulderY, 0.78);
    const neckY = shoulderY + 24;
    const headY = shoulderY + 46;

    this.restPos = [
      new THREE.Vector3(0, pelvisY, 0),            // 0 pelvis
      new THREE.Vector3(0, spineY, 0),             // 1 spine
      new THREE.Vector3(0, chestY, 0),             // 2 chest
      new THREE.Vector3(0, neckY, 0),              // 3 neck
      new THREE.Vector3(0, headY, 2),              // 4 head
      new THREE.Vector3(shL[0], shL[1], shL[2]),   // 5 upperArmL
      new THREE.Vector3(elL[0], elL[1], elL[2]),   // 6 forearmL
      new THREE.Vector3(wrL[0], wrL[1], wrL[2]),   // 7 handL
      new THREE.Vector3(shR[0], shR[1], shR[2]),   // 8 upperArmR
      new THREE.Vector3(elR[0], elR[1], elR[2]),   // 9 forearmR
      new THREE.Vector3(wrR[0], wrR[1], wrR[2]),   // 10 handR
      new THREE.Vector3(hipL[0], hipL[1], hipL[2]),// 11 thighL
      new THREE.Vector3(kneeL[0], kneeL[1], kneeL[2]), // 12 shinL
      new THREE.Vector3(ankL[0], ankL[1], ankL[2]),    // 13 footL
      new THREE.Vector3(hipR[0], hipR[1], hipR[2]),    // 14 thighR
      new THREE.Vector3(kneeR[0], kneeR[1], kneeR[2]), // 15 shinR
      new THREE.Vector3(ankR[0], ankR[1], ankR[2]),    // 16 footR
    ];

    this.localMatrices = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4());
    this.worldMatrices = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4());
    this.invRestMatrices = Array.from({ length: BONE_COUNT }, (_, b) =>
      new THREE.Matrix4().makeTranslation(-this.restPos[b].x, -this.restPos[b].y, -this.restPos[b].z)
    );
    this.skinMatrices = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4());
  }

  /**
   * Computes smooth 2-bone LBS weights for any vertex `(x, y, z)` (used for the real body shell,
   * clean-edge cropped jacket, waist sash, harness straps, cravat, and cloak!).
   */
  public computeSkinForPositions(
    xs: Float32Array | number[],
    ys: Float32Array | number[],
    zs: Float32Array | number[],
    shellRig?: MeshShell['rig']
  ): VertexBoneSkin {
    const N = xs.length;
    const b0 = new Uint8Array(N);
    const b1 = new Uint8Array(N);
    const w0 = new Float32Array(N);
    const w1 = new Float32Array(N);

    const pelvisY = this.restPos[0].y;
    const spineY = this.restPos[1].y;
    const chestY = this.restPos[2].y;
    const neckY = this.restPos[3].y;
    const headY = this.restPos[4].y;

    const shX = Math.abs(this.restPos[5].x);
    const elX = Math.abs(this.restPos[6].x);
    const wrX = Math.abs(this.restPos[7].x);
    const kneeY = this.restPos[12].y;
    const ankY = this.restPos[13].y;

    for (let i = 0; i < N; i++) {
      const x = xs[i];
      const y = ys[i];
      void zs[i];
      const ax = Math.abs(x);
      const isLeft = x >= 0;

      // Check arm membership (prefer exact shellRig classification when available!)
      const isArm = shellRig
        ? shellRig.armSide[i] !== 0
        : ax > shX * 0.94 && y > pelvisY - 52 && y < neckY + 12;

      if (isArm) {
        const sidePos = shellRig ? shellRig.armSide[i] > 0 : isLeft;
        const bUpper = sidePos ? 5 : 8;
        const bFore = sidePos ? 6 : 9;
        const bHand = sidePos ? 7 : 10;

        if (shellRig) {
          const aw = shellRig.armWeight[i];
          const fw = shellRig.forearmWeight[i];
          const ww = shellRig.wristWeight[i];
          if (ww > 0.05) {
            b0[i] = bFore;
            b1[i] = bHand;
            w1[i] = clamp(ww, 0, 1);
            w0[i] = 1 - w1[i];
          } else if (fw > 0.02) {
            b0[i] = bUpper;
            b1[i] = bFore;
            w1[i] = clamp(fw, 0, 1);
            w0[i] = 1 - w1[i];
          } else {
            b0[i] = 2; // chest
            b1[i] = bUpper;
            w1[i] = clamp(aw, 0, 1);
            w0[i] = 1 - w1[i];
          }
        } else {
          // Parametric distance along arm for clean-edge jacket sleeves
          if (ax >= wrX - 10) {
            b0[i] = bFore;
            b1[i] = bHand;
            w1[i] = smoothstep(wrX - 12, wrX + 6, ax);
            w0[i] = 1 - w1[i];
          } else if (ax >= elX - 18) {
            b0[i] = bUpper;
            b1[i] = bFore;
            w1[i] = smoothstep(elX - 18, elX + 14, ax);
            w0[i] = 1 - w1[i];
          } else {
            b0[i] = 2;
            b1[i] = bUpper;
            w1[i] = smoothstep(shX - 12, shX + 12, ax);
            w0[i] = 1 - w1[i];
          }
        }
        continue;
      }

      // Legs (below pelvis)
      const isLeg = shellRig
        ? shellRig.legSide[i] !== 0
        : y < pelvisY - 12;

      if (isLeg) {
        const sidePos = shellRig ? shellRig.legSide[i] > 0 : isLeft;
        const bThigh = sidePos ? 11 : 14;
        const bShin = sidePos ? 12 : 15;
        const bFoot = sidePos ? 13 : 16;

        if (shellRig) {
          const lw = shellRig.legWeight[i];
          const sw = shellRig.shinWeight[i];
          const anw = shellRig.ankleWeight[i];
          if (anw > 0.05) {
            b0[i] = bShin;
            b1[i] = bFoot;
            w1[i] = clamp(anw, 0, 1);
            w0[i] = 1 - w1[i];
          } else if (sw > 0.02) {
            b0[i] = bThigh;
            b1[i] = bShin;
            w1[i] = clamp(sw, 0, 1);
            w0[i] = 1 - w1[i];
          } else {
            b0[i] = 0; // pelvis
            b1[i] = bThigh;
            w1[i] = clamp(lw, 0, 1);
            w0[i] = 1 - w1[i];
          }
        } else {
          if (y <= ankY + 18) {
            b0[i] = bShin;
            b1[i] = bFoot;
            w1[i] = smoothstep(ankY + 18, ankY - 8, y);
            w0[i] = 1 - w1[i];
          } else if (y <= kneeY + 26) {
            b0[i] = bThigh;
            b1[i] = bShin;
            w1[i] = smoothstep(kneeY + 26, kneeY - 18, y);
            w0[i] = 1 - w1[i];
          } else {
            b0[i] = 0;
            b1[i] = bThigh;
            w1[i] = smoothstep(pelvisY + 4, pelvisY - 38, y);
            w0[i] = 1 - w1[i];
          }
        }
        continue;
      }

      // Spine / Chest / Neck / Head chain
      if (y >= headY - 8) {
        b0[i] = 3;
        b1[i] = 4;
        w1[i] = smoothstep(headY - 8, headY + 10, y);
        w0[i] = 1 - w1[i];
      } else if (y >= neckY - 8) {
        b0[i] = 2;
        b1[i] = 3;
        w1[i] = smoothstep(neckY - 8, neckY + 14, y);
        w0[i] = 1 - w1[i];
      } else if (y >= spineY) {
        b0[i] = 1;
        b1[i] = 2;
        w1[i] = smoothstep(spineY, chestY + 8, y);
        w0[i] = 1 - w1[i];
      } else {
        b0[i] = 0;
        b1[i] = 1;
        w1[i] = smoothstep(pelvisY - 16, spineY + 10, y);
        w0[i] = 1 - w1[i];
      }
    }

    return { b0, b1, w0, w1 };
  }

  /**
   * Updates all 17 hierarchical bone world & skinning matrices from `pose` with zero allocations.
   */
  public evaluatePose(pose: ActionPoseAngles): void {
    const setBone = (idx: number, rx: number, ry: number, rz: number, tx = 0, ty = 0, tz = 0) => {
      const parent = BONE_PARENT[idx];
      const rp = this.restPos[idx];
      if (parent === -1) {
        this.tmpPos.set(rp.x + tx, rp.y + ty, rp.z + tz);
      } else {
        const pp = this.restPos[parent];
        this.tmpPos.set(rp.x - pp.x + tx, rp.y - pp.y + ty, rp.z - pp.z + tz);
      }
      this.tmpEuler.set(rx, ry, rz, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.localMatrices[idx].compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (parent === -1) {
        this.worldMatrices[idx].copy(this.localMatrices[idx]);
      } else {
        this.worldMatrices[idx].multiplyMatrices(this.worldMatrices[parent], this.localMatrices[idx]);
      }
      this.skinMatrices[idx].multiplyMatrices(this.worldMatrices[idx], this.invRestMatrices[idx]);
    };

    // 0: Pelvis (root transform)
    setBone(0, pose.rootRotX, pose.rootRotY, pose.rootRotZ, pose.rootX, pose.rootY, pose.rootZ);
    // 1..4: Spine -> Chest -> Neck -> Head
    setBone(1, pose.spineX, pose.spineY, pose.spineZ);
    setBone(2, pose.chestX, pose.chestY, pose.chestZ);
    setBone(3, pose.headX * 0.35, pose.headY * 0.35, pose.headZ * 0.35);
    setBone(4, pose.headX * 0.65, pose.headY * 0.65, pose.headZ * 0.65);

    // 5..7: Left Arm (+X)
    setBone(5, pose.armLX, pose.armLY, pose.armLZ);
    setBone(6, pose.forearmLX, pose.forearmLY, 0);
    setBone(7, 0, 0, pose.handLZ);

    // 8..10: Right Arm (-X)
    setBone(8, pose.armRX, pose.armRY, pose.armRZ);
    setBone(9, pose.forearmRX, pose.forearmRY, 0);
    setBone(10, 0, 0, pose.handRZ);

    // 11..13: Left Leg (+X)
    setBone(11, pose.thighLX, 0, pose.thighLZ);
    setBone(12, pose.shinLX, 0, 0);
    setBone(13, -pose.shinLX * 0.35, 0, 0);

    // 14..16: Right Leg (-X)
    setBone(14, pose.thighRX, 0, pose.thighRZ);
    setBone(15, pose.shinRX, 0, 0);
    setBone(16, -pose.shinRX * 0.35, 0, 0);
  }

  /**
   * Skins an array of rest positions & rest normals into live output `Float32Array`s with zero GC!
   */
  public skinPositionsAndNormals(
    restPos: Float32Array,
    restNorm: Float32Array,
    skin: VertexBoneSkin,
    outPos: Float32Array,
    outNorm: Float32Array
  ): void {
    const N = skin.b0.length;
    const mats = this.skinMatrices;

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      const px = restPos[i3];
      const py = restPos[i3 + 1];
      const pz = restPos[i3 + 2];
      const nx = restNorm[i3];
      const ny = restNorm[i3 + 1];
      const nz = restNorm[i3 + 2];

      const w0 = skin.w0[i];
      const w1 = skin.w1[i];
      const m0 = mats[skin.b0[i]].elements;
      const m1 = mats[skin.b1[i]].elements;

      // Weighted 2-bone affine transform (positions)
      const x0 = m0[0] * px + m0[4] * py + m0[8] * pz + m0[12];
      const y0 = m0[1] * px + m0[5] * py + m0[9] * pz + m0[13];
      const z0 = m0[2] * px + m0[6] * py + m0[10] * pz + m0[14];

      const x1 = m1[0] * px + m1[4] * py + m1[8] * pz + m1[12];
      const y1 = m1[1] * px + m1[5] * py + m1[9] * pz + m1[13];
      const z1 = m1[2] * px + m1[6] * py + m1[10] * pz + m1[14];

      outPos[i3] = x0 * w0 + x1 * w1;
      outPos[i3 + 1] = y0 * w0 + y1 * w1;
      outPos[i3 + 2] = z0 * w0 + z1 * w1;

      // Weighted 2-bone rotation (normals)
      const nx0 = m0[0] * nx + m0[4] * ny + m0[8] * nz;
      const ny0 = m0[1] * nx + m0[5] * ny + m0[9] * nz;
      const nz0 = m0[2] * nx + m0[6] * ny + m0[10] * nz;

      const nx1 = m1[0] * nx + m1[4] * ny + m1[8] * nz;
      const ny1 = m1[1] * nx + m1[5] * ny + m1[9] * nz;
      const nz1 = m1[2] * nx + m1[6] * ny + m1[10] * nz;

      const onx = nx0 * w0 + nx1 * w1;
      const ony = ny0 * w0 + ny1 * w1;
      const onz = nz0 * w0 + nz1 * w1;
      const nl = Math.hypot(onx, ony, onz) || 1;
      outNorm[i3] = onx / nl;
      outNorm[i3 + 1] = ony / nl;
      outNorm[i3 + 2] = onz / nl;
    }
  }
}
