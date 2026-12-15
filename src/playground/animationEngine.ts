import * as THREE from 'three';
import type {
  ActionId,
  BuiltPlaygroundCharacter,
  CharacterDNA,
  ExpressionId,
  ManualRigOverrides,
} from './types';

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _quat = new THREE.Quaternion();
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

export type UniversalRigActionId = ActionId | 'tpose' | 'arms';

export interface AnimationRuntimeState {
  time: number;
  action: ActionId;
  expression: ExpressionId;
  speaking: boolean;
  speechEnergy: number;
  blinkPhase: number;
  nextBlinkAt: number;
}

export interface UniversalRigPoseParams {
  action: UniversalRigActionId;
  expression: ExpressionId;
  time: number;
  speaking: boolean;
  speechEnergy: number;
  autoBlink: number;
  overrides: ManualRigOverrides;
  isRefProc?: boolean;
  restArmL?: number;
  restArmR?: number;
  refArmElevation?: number;
  armsClock?: number;
}

export interface UniversalRigPoseResult {
  breath: number;
  rootX: number;
  rootY: number;
  rootZ: number;
  rootRotZ: number;
  rootRotY: number;
  hipsPitch: number;
  hipsRoll: number;
  hipsYaw: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  chestPitch: number;
  chestYaw: number;
  neckPitch: number;
  neckYaw: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  // Arms (Playground semantic angles + elevation delta from A-pose)
  armUpL: number;
  armUpR: number;
  armFwdL: number;
  armFwdR: number;
  armTwistL: number;
  armTwistR: number;
  elbowL: number;
  elbowR: number;
  wristFlexL: number;
  wristFlexR: number;
  armsLiftT: number;
  // Legs & feet
  thighPitchL: number;
  thighPitchR: number;
  thighRollL: number;
  thighRollR: number;
  kneeL: number;
  kneeR: number;
  ankleL: number;
  ankleR: number;
  toeCurl: number;
  // Gaze, blinking, mouth & expressions
  eyeYaw: number;
  eyePitch: number;
  saccadeX: number;
  saccadeY: number;
  totalBlink: number;
  exprJaw: number;
  talkJaw: number;
  jawAngle: number;
  smileWeight: number;
  surprisedLift: number;
  browLift: number;
  // 5 individual finger curls & spread
  fingerCurls: [number, number, number, number, number];
  fingerSpread: number;
  // Gait & action factors
  cartwheelInv: number;
  hairWalkSway: number;
  hairWalkLift: number;
  hairTalkSway: number;
}

export function createAnimationState(): AnimationRuntimeState {
  return {
    time: 0,
    action: 'refPose',
    expression: 'smile',
    speaking: false,
    speechEnergy: 0,
    blinkPhase: 0,
    nextBlinkAt: 2.6,
  };
}

export function createUniversalRigPoseResult(): UniversalRigPoseResult {
  return {
    breath: 0,
    rootX: 0,
    rootY: 0,
    rootZ: 0,
    rootRotZ: 0,
    rootRotY: 0,
    hipsPitch: 0,
    hipsRoll: 0,
    hipsYaw: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    chestPitch: 0,
    chestYaw: 0,
    neckPitch: 0,
    neckYaw: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    armUpL: 0,
    armUpR: 0,
    armFwdL: 0,
    armFwdR: 0,
    armTwistL: 0,
    armTwistR: 0,
    elbowL: 0,
    elbowR: 0,
    wristFlexL: 0,
    wristFlexR: 0,
    armsLiftT: 0,
    thighPitchL: 0,
    thighPitchR: 0,
    thighRollL: 0,
    thighRollR: 0,
    kneeL: 0,
    kneeR: 0,
    ankleL: 0,
    ankleR: 0,
    toeCurl: 0,
    eyeYaw: 0,
    eyePitch: 0,
    saccadeX: 0,
    saccadeY: 0,
    totalBlink: 0,
    exprJaw: 0,
    talkJaw: 0,
    jawAngle: 0,
    smileWeight: 0,
    surprisedLift: 0,
    browLift: 0,
    fingerCurls: [0, 0, 0, 0, 0],
    fingerSpread: 0.45,
    cartwheelInv: 0,
    hairWalkSway: 0,
    hairWalkLift: 0,
    hairTalkSway: 0,
  };
}

/**
 * Advances natural periodic blink clock shared by all 80-bone studio characters.
 */
export function advanceNaturalBlink(state: AnimationRuntimeState, dt: number): number {
  const safeDt = Math.min(dt, 0.05);
  state.time += safeDt;
  const t = state.time;
  if (t >= state.nextBlinkAt) {
    state.blinkPhase = 1.0;
    state.nextBlinkAt = t + 2.8 + Math.sin(t * 7.3) * 1.1;
  }
  if (state.blinkPhase > 0) {
    state.blinkPhase = Math.max(0, state.blinkPhase - safeDt * 5.8);
  }
  return state.blinkPhase > 0 ? Math.sin(state.blinkPhase * Math.PI) : 0;
}

/**
 * Speaks `text` via Web Speech API while driving live 3D jaw/lip-sync viseme energy.
 */
export function triggerUniversalSpeech(
  text: string,
  gender: 'female' | 'male',
  state: AnimationRuntimeState,
  onSpeechFinish?: () => void,
): void {
  state.speaking = true;
  state.speechEnergy = 1.0;

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'pt-BR';
    utt.rate = 1.02;
    utt.pitch = gender === 'female' ? 1.15 : 0.9;
    utt.onend = () => {
      state.speaking = false;
      state.speechEnergy = 0;
      onSpeechFinish?.();
    };
    utt.onerror = () => {
      state.speaking = false;
      state.speechEnergy = 0;
      onSpeechFinish?.();
    };
    window.speechSynthesis.speak(utt);
  } else {
    globalThis.setTimeout(() => {
      state.speaking = false;
      state.speechEnergy = 0;
      onSpeechFinish?.();
    }, 3500);
  }
}

/**
 * SINGLE SOURCE OF TRUTH FOR THE 80-BONE RIG + EXPRESSIONS + SPEECH + FINGERS
 * Shared directly between the Character Generator (`PlaygroundStudio`) and `MorphoMannequin` (`Kira Fit`, `Dante`, `Casual`, `Loira`).
 */
export function evaluateUniversalRigPose(
  params: UniversalRigPoseParams,
  out: UniversalRigPoseResult = createUniversalRigPoseResult(),
): UniversalRigPoseResult {
  const t = params.time;
  const isRefProc = !!params.isRefProc;
  const restArmL = params.restArmL ?? -0.72;
  const restArmR = params.restArmR ?? -0.72;
  const basePoseOffset = 0.72;
  const refArmDelta = (params.refArmElevation ?? -0.72) + basePoseOffset;
  const ov = params.overrides;

  let rootX = 0;
  let rootY = 0;
  let rootZ = 0;
  let rootRotZ = 0;
  let rootRotY = 0;
  let hipsPitch = 0;
  let hipsRoll = 0;
  let hipsYaw = 0;
  let spinePitch = 0;
  let spineYaw = 0;
  let spineRoll = 0;
  let chestPitch = 0;
  let chestYaw = 0;
  let neckPitch = 0;
  let neckYaw = 0;
  let headPitch = 0;
  let headYaw = 0;
  let headRoll = 0;

  let armUpL = 0;
  let armUpR = 0;
  let armFwdL = 0;
  let armFwdR = 0;
  let armTwistL = 0;
  let armTwistR = 0;
  let elbowL = 0;
  let elbowR = 0;
  let wristFlexL = 0;
  let wristFlexR = 0;
  let armsLiftT = 0;

  let thighPitchL = 0;
  let thighPitchR = 0;
  let thighRollL = 0;
  let thighRollR = 0;
  let kneeL = 0;
  let kneeR = 0;
  let ankleL = 0;
  let ankleR = 0;

  let cartwheelInv = 0;
  let hairWalkSway = 0;
  let hairWalkLift = 0;
  let hairTalkSway = 0;

  const breath = Math.sin(t * 1.85);

  if (params.action === 'refPose') {
    if (isRefProc) {
      armUpL = breath * 0.014;
      armUpR = breath * 0.014;
    } else {
      armUpL = refArmDelta + breath * 0.015;
      armUpR = refArmDelta + breath * 0.015;
      if ((params.refArmElevation ?? -0.72) > 0.1) {
        armTwistL = 0.42;
        armTwistR = -0.42;
        wristFlexL = -0.08;
        wristFlexR = -0.08;
      }
    }
    chestPitch = breath * 0.014;
    headPitch = breath * 0.01;
  } else if (params.action === 'tpose') {
    armUpL = basePoseOffset;
    armUpR = basePoseOffset;
    chestPitch = breath * 0.006;
  } else if (params.action === 'arms') {
    const clk = params.armsClock ?? t;
    armsLiftT = 0.5 + 0.5 * Math.cos(clk * 2.2);
    // Ranges from relaxed sides (-0.28) smoothly through T-pose (0.72) up to overhead (+1.62)
    const armLift = -0.28 + armsLiftT * 1.9;
    armUpL = armLift;
    armUpR = armLift;
    armFwdL = 0.08 * armsLiftT;
    armFwdR = 0.08 * armsLiftT;
    elbowL = 0.18 * armsLiftT;
    elbowR = 0.18 * armsLiftT;
    chestPitch = breath * 0.016;
  } else if (params.action === 'idle') {
    armUpL = (isRefProc ? -0.98 - restArmL : -0.26) + breath * 0.016;
    armUpR = (isRefProc ? -0.98 - restArmR : -0.26) + breath * 0.016;
    elbowL = 0.10;
    elbowR = 0.10;
    chestPitch = breath * 0.018;
    hipsRoll = Math.sin(t * 0.9) * 0.018;
    headYaw = Math.sin(t * 0.55) * 0.04;
    headPitch = Math.sin(t * 0.85) * 0.018;
  } else if (params.action === 'walk') {
    const w = t * 5.0;
    const s = Math.sin(w);
    const c = Math.cos(w);
    rootY = Math.abs(c) * 0.024;
    hipsPitch = 0.035;
    hipsYaw = s * 0.08;
    hipsRoll = -s * 0.045;
    spineYaw = -s * 0.07;
    chestYaw = -s * 0.085;
    neckYaw = s * 0.055;
    thighPitchL = s * 0.44;
    thighPitchR = -s * 0.44;
    kneeL = Math.max(0, Math.sin(w - 0.65)) * 0.68;
    kneeR = Math.max(0, Math.sin(w + Math.PI - 0.65)) * 0.68;
    ankleL = -thighPitchL * 0.35 - kneeL * 0.42;
    ankleR = -thighPitchR * 0.35 - kneeR * 0.42;
    armUpL = isRefProc ? -0.98 - restArmL : -0.30;
    armUpR = isRefProc ? -0.98 - restArmR : -0.30;
    armFwdL = -s * 0.36;
    armFwdR = s * 0.36;
    elbowL = 0.18 + Math.max(0, -s) * 0.26;
    elbowR = 0.18 + Math.max(0, s) * 0.26;
    hairWalkSway = Math.sin(w - 0.65) * 0.075;
    hairWalkLift = 0.045 + Math.abs(Math.cos(w - 0.45)) * 0.05;
  } else if (params.action === 'dance') {
    const beat = t * 5.6;
    const half = beat * 0.5;
    rootY = Math.abs(Math.sin(beat)) * 0.052;
    rootX = Math.sin(half) * 0.075;
    hipsRoll = Math.sin(half) * 0.15;
    spineRoll = -Math.sin(half) * 0.11;
    chestYaw = Math.cos(half) * 0.17;
    headRoll = Math.sin(beat) * 0.085;
    headYaw = -Math.sin(half) * 0.13;
    armUpL = (isRefProc ? 0.14 - restArmL : 0.72) + Math.sin(beat) * 0.42;
    armUpR = (isRefProc ? 0.14 - restArmR : 0.72) - Math.sin(beat) * 0.42;
    armFwdL = 0.30 + Math.cos(half) * 0.22;
    armFwdR = 0.30 - Math.cos(half) * 0.22;
    elbowL = 0.40 + Math.sin(beat + 0.7) * 0.35;
    elbowR = 0.40 - Math.sin(beat + 0.7) * 0.35;
    kneeL = 0.14 + Math.max(0, Math.sin(beat)) * 0.34;
    kneeR = 0.14 + Math.max(0, -Math.sin(beat)) * 0.34;
    thighPitchL = -kneeL * 0.5;
    thighPitchR = -kneeR * 0.5;
    thighRollL = 0.08 + Math.sin(half) * 0.08;
    thighRollR = -0.08 + Math.sin(half) * 0.08;
    hairWalkSway = Math.sin(half) * 0.09;
    hairWalkLift = 0.04 + Math.abs(Math.sin(beat)) * 0.06;
  } else if (params.action === 'cartwheel') {
    const period = 2.4;
    const u = (t % period) / period;
    const angle = u * Math.PI * 2;
    const sinA = Math.sin(angle);
    cartwheelInv = 0.5 - 0.5 * Math.cos(angle);

    rootX = Math.sin(angle) * 0.34;
    rootY = cartwheelInv * 0.14;
    rootRotZ = -angle;
    rootRotY = Math.sin(u * Math.PI) * 0.10;

    armUpL = (isRefProc ? 0.78 - restArmL : 1.48) + cartwheelInv * 0.18;
    armUpR = (isRefProc ? 0.78 - restArmR : 1.48) + cartwheelInv * 0.18;
    elbowL = 0.04;
    elbowR = 0.04;
    thighRollL = 0.12 + cartwheelInv * 0.52;
    thighRollR = -0.12 - cartwheelInv * 0.52;
    thighPitchL = sinA * 0.10;
    thighPitchR = -sinA * 0.10;
    kneeL = (1 - cartwheelInv) * 0.10;
    kneeR = (1 - cartwheelInv) * 0.10;
    spinePitch = -0.05 * cartwheelInv;
  } else if (params.action === 'talk') {
    armUpL = (isRefProc ? -0.88 - restArmL : -0.18) + Math.sin(t * 2.4) * 0.10;
    armUpR = (isRefProc ? -0.88 - restArmR : -0.18) + Math.cos(t * 2.1) * 0.12;
    armFwdL = 0.26 + Math.sin(t * 3.1) * 0.14;
    armFwdR = 0.30 + Math.cos(t * 2.7) * 0.16;
    elbowL = 0.62 + Math.sin(t * 3.1) * 0.22;
    elbowR = 0.68 + Math.cos(t * 2.7) * 0.24;
    headYaw = Math.sin(t * 1.4) * 0.09;
    headPitch = Math.sin(t * 2.6) * 0.05;
    headRoll = Math.cos(t * 1.7) * 0.04;
    chestPitch = breath * 0.02;
    hairTalkSway = -Math.sin(t * 1.9 - 0.35) * 0.032;
  }

  // Facial expressions + saccades + blinking + lip-sync visemes
  const exprBlink = params.expression === 'blink' ? 1.0 : 0.0;
  const totalBlink = Math.min(1, Math.max(ov.blink, exprBlink, params.autoBlink));

  const saccadeX = Math.sin(t * 0.72) * 0.04;
  const saccadeY = Math.cos(t * 0.51) * 0.02;
  const eyeYaw = ov.eyeYaw + saccadeX;
  const eyePitch = ov.eyePitch + saccadeY;

  let exprJaw = 0;
  let exprSmile = 0;
  let surprisedLift = 0;
  let browLift = 0;
  if (params.expression === 'smile') {
    exprJaw = 0.0;
    exprSmile = 0.65;
    browLift = 0.0012;
  } else if (params.expression === 'happy') {
    exprJaw = 0.135;
    exprSmile = 1.0;
    browLift = 0.0028;
  } else if (params.expression === 'surprised') {
    exprJaw = 0.24;
    exprSmile = -0.35;
    surprisedLift = 1.0;
    browLift = 0.0052;
  } else if (params.expression === 'neutral') {
    exprSmile = 0.0;
  }

  const smileWeight = Math.max(-0.5, Math.min(1.2, exprSmile + (ov.smile - 0.65) * 0.9));

  let talkJaw = 0;
  if (params.action === 'talk' || params.speaking) {
    const energy = params.speaking ? Math.max(0.45, params.speechEnergy) : 0.85;
    const syll =
      0.5 +
      0.34 * Math.sin(t * 14.2) +
      0.22 * Math.sin(t * 21.7 + 1.1) +
      0.16 * Math.cos(t * 8.9);
    talkJaw = Math.max(0, syll) * 0.24 * energy;
  }
  const jawAngle = Math.min(0.42, exprJaw + talkJaw + ov.mouthOpen * 0.34);

  out.breath = breath;
  out.rootX = rootX;
  out.rootY = rootY;
  out.rootZ = rootZ;
  out.rootRotZ = rootRotZ;
  out.rootRotY = rootRotY;
  out.hipsPitch = hipsPitch;
  out.hipsRoll = hipsRoll;
  out.hipsYaw = hipsYaw;
  out.spinePitch = spinePitch;
  out.spineYaw = spineYaw;
  out.spineRoll = spineRoll;
  out.chestPitch = chestPitch;
  out.chestYaw = chestYaw;
  out.neckPitch = neckPitch;
  out.neckYaw = neckYaw;
  out.headPitch = headPitch;
  out.headYaw = headYaw;
  out.headRoll = headRoll;
  out.armUpL = armUpL + ov.armRaiseL;
  out.armUpR = armUpR + ov.armRaiseR;
  out.armFwdL = armFwdL;
  out.armFwdR = armFwdR;
  out.armTwistL = armTwistL;
  out.armTwistR = armTwistR;
  out.elbowL = elbowL + ov.elbowBendL;
  out.elbowR = elbowR + ov.elbowBendR;
  out.wristFlexL = wristFlexL + ov.wristFlex;
  out.wristFlexR = wristFlexR + ov.wristFlex;
  out.armsLiftT = armsLiftT;
  out.thighPitchL = thighPitchL;
  out.thighPitchR = thighPitchR;
  out.thighRollL = thighRollL;
  out.thighRollR = thighRollR;
  out.kneeL = kneeL + ov.kneeBendL;
  out.kneeR = kneeR + ov.kneeBendR;
  out.ankleL = ankleL + ov.ankleFlex;
  out.ankleR = ankleR + ov.ankleFlex;
  out.toeCurl = ov.toeCurl;
  out.eyeYaw = eyeYaw;
  out.eyePitch = eyePitch;
  out.saccadeX = saccadeX;
  out.saccadeY = saccadeY;
  out.totalBlink = totalBlink;
  out.exprJaw = exprJaw;
  out.talkJaw = talkJaw;
  out.jawAngle = jawAngle;
  out.smileWeight = smileWeight;
  out.surprisedLift = surprisedLift;
  out.browLift = browLift;
  out.fingerCurls[0] = ov.thumbCurl;
  out.fingerCurls[1] = ov.indexCurl;
  out.fingerCurls[2] = ov.middleCurl;
  out.fingerCurls[3] = ov.ringCurl;
  out.fingerCurls[4] = ov.pinkyCurl;
  out.fingerSpread = ov.fingerSpread;
  out.cartwheelInv = cartwheelInv;
  out.hairWalkSway = hairWalkSway;
  out.hairWalkLift = hairWalkLift;
  out.hairTalkSway = hairTalkSway;

  return out;
}

const _sharedPlaygroundPose = createUniversalRigPoseResult();

function setBoneRot(
  char: BuiltPlaygroundCharacter,
  name: string,
  rx: number,
  ry: number,
  rz: number,
): void {
  const b = char.bones.get(name);
  const restQ = char.restBoneQuats.get(name);
  if (!b || !restQ) return;
  _euler.set(rx, ry, rz, 'XYZ');
  _quat.setFromEuler(_euler);
  b.quaternion.copy(restQ).multiply(_quat);
}

function setBonePosOffset(
  char: BuiltPlaygroundCharacter,
  name: string,
  dx: number,
  dy: number,
  dz: number,
): void {
  const b = char.bones.get(name);
  const restP = char.restBonePos.get(name);
  if (!b || !restP) return;
  b.position.set(restP.x + dx, restP.y + dy, restP.z + dz);
}

/**
 * Updates all ~80 bones of Playground / Character Generator characters smoothly at 60 FPS
 * using the single shared `evaluateUniversalRigPose` solver.
 */
export function stepCharacterAnimation(
  char: BuiltPlaygroundCharacter,
  dna: CharacterDNA,
  state: AnimationRuntimeState,
  overrides: ManualRigOverrides,
  dt: number,
): void {
  const autoBlink = advanceNaturalBlink(state, dt);

  char.bones.forEach((b, name) => {
    const rq = char.restBoneQuats.get(name);
    const rp = char.restBonePos.get(name);
    if (rq) b.quaternion.copy(rq);
    if (rp) b.position.copy(rp);
  });

  const restPoseInfo = char.landmarks.restPoseInfo;
  const pose = evaluateUniversalRigPose(
    {
      action: state.action,
      expression: state.expression,
      time: state.time,
      speaking: state.speaking,
      speechEnergy: state.speechEnergy,
      autoBlink,
      overrides,
      isRefProc: !!restPoseInfo?.isReferenceProcedural,
      restArmL: restPoseInfo?.armAngleL,
      restArmR: restPoseInfo?.armAngleR,
      refArmElevation: dna.refArmElevation,
    },
    _sharedPlaygroundPose,
  );

  // Root / Hips / Spine / Neck / Head
  setBonePosOffset(char, 'root', pose.rootX, pose.rootY, pose.rootZ);
  setBoneRot(char, 'root', 0, pose.rootRotY, 0);
  setBoneRot(char, 'hips', pose.hipsPitch, 0, pose.hipsRoll + pose.rootRotZ);
  setBoneRot(
    char,
    'spine',
    pose.spinePitch + overrides.spineBend * 0.5,
    pose.spineYaw + overrides.spineTwist * 0.5,
    pose.spineRoll,
  );
  setBoneRot(char, 'spine1', overrides.spineBend * 0.35, overrides.spineTwist * 0.35, 0);
  setBoneRot(
    char,
    'chest',
    pose.chestPitch + overrides.spineBend * 0.15,
    pose.chestYaw + overrides.spineTwist * 0.15,
    0,
  );
  setBoneRot(
    char,
    'neck',
    pose.neckPitch + overrides.neckBend,
    pose.neckYaw + overrides.headYaw * 0.28,
    overrides.headRoll * 0.25,
  );
  setBoneRot(
    char,
    'head',
    pose.headPitch + overrides.headPitch,
    pose.headYaw + overrides.headYaw * 0.72,
    pose.headRoll + overrides.headRoll * 0.75,
  );

  // Arms & Wrists (+X is Left, -X is Right in Playground coordinate convention)
  setBoneRot(char, 'clavicleL', 0, 0, Math.max(0, pose.armUpL) * 0.18);
  setBoneRot(char, 'clavicleR', 0, 0, -Math.max(0, pose.armUpR) * 0.18);
  setBoneRot(char, 'upperArmL', pose.armFwdL, -pose.armFwdL * 0.18, pose.armUpL);
  setBoneRot(char, 'upperArmR', pose.armFwdR, pose.armFwdR * 0.18, -pose.armUpR);
  setBoneRot(char, 'forearmL', pose.armTwistL, -pose.elbowL, 0);
  setBoneRot(char, 'forearmR', pose.armTwistR, pose.elbowR, 0);
  setBoneRot(char, 'wristL', 0, pose.wristFlexL, 0);
  setBoneRot(char, 'wristR', 0, -pose.wristFlexR, 0);

  // 30 Individual Finger Bones
  const spreadDirs = [1.0, 0.48, 0.0, -0.45, -0.92];
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1;
    for (let f = 0; f < 5; f++) {
      const fName = FINGER_NAMES[f];
      const curl = pose.fingerCurls[f];
      const sp = spreadDirs[f] * pose.fingerSpread * 0.24;
      if (f === 0) {
        setBoneRot(char, `${fName}1${side}`, curl * 0.45, s * (curl * 0.55 + sp), -s * curl * 0.25);
        setBoneRot(char, `${fName}2${side}`, curl * 0.4, s * curl * 0.55, 0);
        setBoneRot(char, `${fName}3${side}`, curl * 0.3, s * curl * 0.45, 0);
      } else {
        setBoneRot(char, `${fName}1${side}`, 0, s * sp, -s * curl * 0.95);
        setBoneRot(char, `${fName}2${side}`, 0, 0, -s * curl * 1.1);
        setBoneRot(char, `${fName}3${side}`, 0, 0, -s * curl * 0.85);
      }
    }
  }

  // Legs, Knees, Ankles & 20 Toe Bones
  setBoneRot(char, 'thighL', pose.thighPitchL, 0, pose.thighRollL);
  setBoneRot(char, 'thighR', pose.thighPitchR, 0, pose.thighRollR);
  setBoneRot(char, 'shinL', pose.kneeL, 0, 0);
  setBoneRot(char, 'shinR', pose.kneeR, 0, 0);
  setBoneRot(char, 'ankleL', pose.ankleL, 0, 0);
  setBoneRot(char, 'ankleR', pose.ankleR, 0, 0);
  for (const side of ['L', 'R'] as const) {
    for (let toe = 0; toe < 5; toe++) {
      setBoneRot(char, `toe${toe}_1${side}`, pose.toeCurl * 0.65, 0, 0);
      setBoneRot(char, `toe${toe}_2${side}`, pose.toeCurl * 0.55, 0, 0);
    }
  }

  // Eyes, Blinking, Jaw & Eyebrows
  setBoneRot(char, 'eyeL', pose.eyePitch, pose.eyeYaw, 0);
  setBoneRot(char, 'eyeR', pose.eyePitch, pose.eyeYaw, 0);
  setBoneRot(char, 'eyelidUpL', pose.totalBlink * 0.56, 0, 0);
  setBoneRot(char, 'eyelidUpR', pose.totalBlink * 0.56, 0, 0);
  setBoneRot(char, 'eyelidLoL', -pose.totalBlink * 0.14, 0, 0);
  setBoneRot(char, 'eyelidLoR', -pose.totalBlink * 0.14, 0, 0);
  setBoneRot(char, 'jaw', pose.jawAngle, 0, 0);

  char.faceParts.browL.position.y = pose.browLift + (pose.talkJaw > 0.1 ? 0.0015 : 0);
  char.faceParts.browR.position.y = pose.browLift + (pose.talkJaw > 0.1 ? 0.0015 : 0);
}
