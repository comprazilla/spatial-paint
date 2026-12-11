import * as THREE from 'three';
import type { ActionId, BuiltPlaygroundCharacter, CharacterDNA, ExpressionId, ManualRigOverrides } from './types';

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _quat = new THREE.Quaternion();
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

export interface AnimationRuntimeState {
  time: number;
  action: ActionId;
  expression: ExpressionId;
  speaking: boolean;
  speechEnergy: number;
  blinkPhase: number;
  nextBlinkAt: number;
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

function setBoneRot(
  char: BuiltPlaygroundCharacter,
  name: string,
  rx: number,
  ry: number,
  rz: number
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
  dz: number
): void {
  const b = char.bones.get(name);
  const restP = char.restBonePos.get(name);
  if (!b || !restP) return;
  b.position.set(restP.x + dx, restP.y + dy, restP.z + dz);
}

/**
 * Updates all ~80 bones of the character smoothly at 60 FPS:
 * - Reference V-Pose (Eliana) / Relaxed A-Pose
 * - Idle Breathing & Natural Blinking + Eye Saccades
 * - Walk Cycle
 * - Dance Groove
 * - Cartwheel ("Dar Estrela" — full 360° lateral acrobatic inversion!)
 * - Talk ("Falar" — real live jaw/lip-sync viseme articulation + conversational gestures)
 * - Full additive Manual Rig Overrides (Head, Eyes, Jaw, Spine, Arms, 5 Fingers, Legs, Toes)
 */
export function stepCharacterAnimation(
  char: BuiltPlaygroundCharacter,
  dna: CharacterDNA,
  state: AnimationRuntimeState,
  overrides: ManualRigOverrides,
  dt: number
): void {
  state.time += Math.min(dt, 0.05);
  const t = state.time;

  // Reset all bones to rest pose first
  char.bones.forEach((b, name) => {
    const rq = char.restBoneQuats.get(name);
    const rp = char.restBonePos.get(name);
    if (rq) b.quaternion.copy(rq);
    if (rp) b.position.copy(rp);
  });

  // Natural periodic blinking
  if (t >= state.nextBlinkAt) {
    state.blinkPhase = 1.0;
    state.nextBlinkAt = t + 2.8 + Math.sin(t * 7.3) * 1.1;
  }
  if (state.blinkPhase > 0) {
    state.blinkPhase = Math.max(0, state.blinkPhase - dt * 5.8);
  }
  const autoBlink = state.blinkPhase > 0 ? Math.sin(state.blinkPhase * Math.PI) : 0;

  const restPoseInfo = char.landmarks.restPoseInfo;
  const isRefProc = !!restPoseInfo?.isReferenceProcedural;
  const restArmL = restPoseInfo?.armAngleL ?? -0.72;
  const restArmR = restPoseInfo?.armAngleR ?? -0.72;

  // Base A-pose has arms angled down ~-42° (-0.73 rad).
  // Rotating upperArmL by +Z raises left arm (+X); rotating upperArmR by -Z raises right arm (-X).
  const basePoseOffset = 0.72; // brings A-pose arms to horizontal T-pose
  const refArmDelta = dna.refArmElevation + basePoseOffset;

  let rootX = 0;
  let rootY = 0;
  let rootZ = 0;
  let rootRotZ = 0;
  let rootRotY = 0;
  let hipsPitch = 0;
  let hipsRoll = 0;
  let spinePitch = 0;
  let spineYaw = 0;
  let spineRoll = 0;
  let chestPitch = 0;
  let chestYaw = 0;
  let neckPitch = 0;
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

  let thighPitchL = 0;
  let thighPitchR = 0;
  let thighRollL = 0;
  let thighRollR = 0;
  let kneeL = 0;
  let kneeR = 0;
  let ankleL = 0;
  let ankleR = 0;

  const breath = Math.sin(t * 1.85);

  if (state.action === 'refPose') {
    if (isRefProc) {
      // Hold exact reference image pose with subtle breathing
      armUpL = breath * 0.014;
      armUpR = breath * 0.014;
    } else {
      // Faithful reference pose for generic/base-adapted characters
      armUpL = refArmDelta + breath * 0.015;
      armUpR = refArmDelta + breath * 0.015;
      if (dna.refArmElevation > 0.1) {
        armTwistL = 0.42;
        armTwistR = -0.42;
        wristFlexL = -0.08;
        wristFlexR = -0.08;
      }
    }
    chestPitch = breath * 0.014;
    headPitch = breath * 0.01;
  } else if (state.action === 'idle') {
    // Relaxed natural studio idle breathing
    armUpL = (isRefProc ? -0.98 - restArmL : -0.18) + breath * 0.02;
    armUpR = (isRefProc ? -0.98 - restArmR : -0.18) + breath * 0.02;
    elbowL = 0.14;
    elbowR = 0.14;
    chestPitch = breath * 0.022;
    hipsRoll = Math.sin(t * 0.9) * 0.025;
    headYaw = Math.sin(t * 0.55) * 0.06;
    headPitch = Math.sin(t * 0.85) * 0.025;
  } else if (state.action === 'walk') {
    const w = t * 5.2;
    const s = Math.sin(w);
    const c = Math.cos(w);
    rootY = Math.abs(c) * 0.028;
    hipsRoll = s * 0.06;
    spineYaw = -s * 0.09;
    chestYaw = -s * 0.10;
    thighPitchL = s * 0.46;
    thighPitchR = -s * 0.46;
    kneeL = Math.max(0, -c) * 0.68;
    kneeR = Math.max(0, c) * 0.68;
    ankleL = -thighPitchL * 0.35;
    ankleR = -thighPitchR * 0.35;
    armUpL = isRefProc ? -0.98 - restArmL : -0.22;
    armUpR = isRefProc ? -0.98 - restArmR : -0.22;
    armFwdL = -s * 0.36;
    armFwdR = s * 0.36;
    elbowL = 0.25 + Math.max(0, -s) * 0.28;
    elbowR = 0.25 + Math.max(0, s) * 0.28;
  } else if (state.action === 'dance') {
    const beat = t * 5.6;
    const half = beat * 0.5;
    rootY = Math.abs(Math.sin(beat)) * 0.055;
    rootX = Math.sin(half) * 0.08;
    hipsRoll = Math.sin(half) * 0.16;
    spineRoll = -Math.sin(half) * 0.12;
    chestYaw = Math.cos(half) * 0.18;
    headRoll = Math.sin(beat) * 0.09;
    headYaw = -Math.sin(half) * 0.14;
    armUpL = (isRefProc ? 0.14 - restArmL : 0.85) + Math.sin(beat) * 0.42;
    armUpR = (isRefProc ? 0.14 - restArmR : 0.85) - Math.sin(beat) * 0.42;
    armFwdL = 0.32 + Math.cos(half) * 0.22;
    armFwdR = 0.32 - Math.cos(half) * 0.22;
    elbowL = 0.42 + Math.sin(beat + 0.7) * 0.35;
    elbowR = 0.42 - Math.sin(beat + 0.7) * 0.35;
    kneeL = 0.14 + Math.max(0, Math.sin(beat)) * 0.34;
    kneeR = 0.14 + Math.max(0, -Math.sin(beat)) * 0.34;
    thighPitchL = -kneeL * 0.5;
    thighPitchR = -kneeR * 0.5;
    thighRollL = 0.08 + Math.sin(half) * 0.08;
    thighRollR = -0.08 + Math.sin(half) * 0.08;
  } else if (state.action === 'cartwheel') {
    // Full 360° Gymnastic Cartwheel ("Dar Estrela") centered right inside the studio stage!
    const period = 2.4;
    const u = (t % period) / period; // 0..1
    const angle = u * Math.PI * 2;
    const sinA = Math.sin(angle);
    const invFactor = 0.5 - 0.5 * Math.cos(angle); // 0 upright -> 1 inverted star -> 0 upright!

    rootX = Math.sin(angle) * 0.34;
    rootY = invFactor * 0.10;
    rootRotZ = -angle;
    rootRotY = Math.sin(u * Math.PI) * 0.10;

    // Wide star pose (arms straight overhead/out, legs straddled wide during inversion!)
    armUpL = (isRefProc ? 0.78 - restArmL : 1.48) + invFactor * 0.18;
    armUpR = (isRefProc ? 0.78 - restArmR : 1.48) + invFactor * 0.18;
    elbowL = 0.04;
    elbowR = 0.04;
    thighRollL = 0.12 + invFactor * 0.52;
    thighRollR = -0.12 - invFactor * 0.52;
    thighPitchL = sinA * 0.10;
    thighPitchR = -sinA * 0.10;
    kneeL = (1 - invFactor) * 0.10;
    kneeR = (1 - invFactor) * 0.10;
    spinePitch = -0.05 * invFactor;
  } else if (state.action === 'talk') {
    // Expressive conversational pose & hand gestures
    armUpL = (isRefProc ? -0.88 - restArmL : -0.12) + Math.sin(t * 2.4) * 0.12;
    armUpR = (isRefProc ? -0.88 - restArmR : -0.12) + Math.cos(t * 2.1) * 0.14;
    armFwdL = 0.28 + Math.sin(t * 3.1) * 0.14;
    armFwdR = 0.34 + Math.cos(t * 2.7) * 0.16;
    elbowL = 0.65 + Math.sin(t * 3.1) * 0.22;
    elbowR = 0.72 + Math.cos(t * 2.7) * 0.24;
    headYaw = Math.sin(t * 1.4) * 0.10;
    headPitch = Math.sin(t * 2.6) * 0.055;
    headRoll = Math.cos(t * 1.7) * 0.045;
    chestPitch = breath * 0.02;
  }

  // Apply Root / Hips / Spine / Neck / Head (combining Action + Manual Rig Overrides)
  setBonePosOffset(char, 'root', rootX, rootY, rootZ);
  setBoneRot(char, 'root', 0, rootRotY, 0);
  setBoneRot(char, 'hips', hipsPitch, 0, hipsRoll + rootRotZ);
  setBoneRot(char, 'spine', spinePitch + overrides.spineBend * 0.5, spineYaw + overrides.spineTwist * 0.5, spineRoll);
  setBoneRot(char, 'spine1', overrides.spineBend * 0.35, overrides.spineTwist * 0.35, 0);
  setBoneRot(char, 'chest', chestPitch + overrides.spineBend * 0.15, chestYaw + overrides.spineTwist * 0.15, 0);
  setBoneRot(char, 'neck', neckPitch + overrides.neckBend, overrides.headYaw * 0.28, overrides.headRoll * 0.25);
  setBoneRot(char, 'head', headPitch + overrides.headPitch, headYaw + overrides.headYaw * 0.72, headRoll + overrides.headRoll * 0.75);

  // Arms & Wrists (+X is Left, -X is Right)
  const totalArmL = armUpL + overrides.armRaiseL;
  const totalArmR = armUpR + overrides.armRaiseR;
  setBoneRot(char, 'clavicleL', 0, 0, Math.max(0, totalArmL) * 0.18);
  setBoneRot(char, 'clavicleR', 0, 0, -Math.max(0, totalArmR) * 0.18);
  setBoneRot(char, 'upperArmL', armFwdL, -armFwdL * 0.18, totalArmL);
  setBoneRot(char, 'upperArmR', armFwdR, armFwdR * 0.18, -totalArmR);
  setBoneRot(char, 'forearmL', armTwistL, -(elbowL + overrides.elbowBendL), 0);
  setBoneRot(char, 'forearmR', armTwistR, elbowR + overrides.elbowBendR, 0);
  setBoneRot(char, 'wristL', 0, wristFlexL + overrides.wristFlex, 0);
  setBoneRot(char, 'wristR', 0, -(wristFlexR + overrides.wristFlex), 0);

  // 30 Individual Finger Bones (5 fingers × 3 phalanges × 2 hands!)
  const curls = [
    overrides.thumbCurl,
    overrides.indexCurl,
    overrides.middleCurl,
    overrides.ringCurl,
    overrides.pinkyCurl,
  ];
  const spreadDirs = [1.0, 0.48, 0.0, -0.45, -0.92];
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1;
    for (let f = 0; f < 5; f++) {
      const fName = FINGER_NAMES[f];
      const curl = curls[f];
      const sp = spreadDirs[f] * overrides.fingerSpread * 0.24;
      if (f === 0) {
        // Thumb bends across palm
        setBoneRot(char, `${fName}1${side}`, curl * 0.45, s * (curl * 0.55 + sp), -s * curl * 0.25);
        setBoneRot(char, `${fName}2${side}`, curl * 0.4, s * curl * 0.55, 0);
        setBoneRot(char, `${fName}3${side}`, curl * 0.3, s * curl * 0.45, 0);
      } else {
        setBoneRot(char, `${fName}1${side}`, 0, s * sp, -s * curl * 0.95);
        setBoneRot(char, `${fName}2${side}`, 0, 0, -s * curl * 1.10);
        setBoneRot(char, `${fName}3${side}`, 0, 0, -s * curl * 0.85);
      }
    }
  }

  // Legs, Knees, Ankles & 20 Toe Bones
  setBoneRot(char, 'thighL', thighPitchL, 0, thighRollL);
  setBoneRot(char, 'thighR', thighPitchR, 0, thighRollR);
  setBoneRot(char, 'shinL', kneeL + overrides.kneeBendL, 0, 0);
  setBoneRot(char, 'shinR', kneeR + overrides.kneeBendR, 0, 0);
  setBoneRot(char, 'ankleL', ankleL + overrides.ankleFlex, 0, 0);
  setBoneRot(char, 'ankleR', ankleR + overrides.ankleFlex, 0, 0);
  for (const side of ['L', 'R'] as const) {
    for (let toe = 0; toe < 5; toe++) {
      setBoneRot(char, `toe${toe}_1${side}`, overrides.toeCurl * 0.65, 0, 0);
      setBoneRot(char, `toe${toe}_2${side}`, overrides.toeCurl * 0.55, 0, 0);
    }
  }

  // === FUNCTIONAL 3D EYES, BLINKING EYELIDS, EYEBROWS & ARTICULATED JAW/MOUTH ===
  // Subtle natural eye saccades + user Eye Look-At override
  const saccadeX = Math.sin(t * 0.72) * 0.04;
  const saccadeY = Math.cos(t * 0.51) * 0.02;
  const eyeYaw = overrides.eyeYaw + saccadeX;
  const eyePitch = overrides.eyePitch + saccadeY;
  setBoneRot(char, 'eyeL', eyePitch, eyeYaw, 0);
  setBoneRot(char, 'eyeR', eyePitch, eyeYaw, 0);

  // Blinking (expression blink + autoBlink + manual slider)
  const exprBlink = state.expression === 'blink' ? 1.0 : 0.0;
  const totalBlink = Math.min(1, Math.max(overrides.blink, exprBlink, autoBlink));
  setBoneRot(char, 'eyelidUpL', totalBlink * 0.56, 0, 0);
  setBoneRot(char, 'eyelidUpR', totalBlink * 0.56, 0, 0);
  setBoneRot(char, 'eyelidLoL', -totalBlink * 0.14, 0, 0);
  setBoneRot(char, 'eyelidLoR', -totalBlink * 0.14, 0, 0);

  // Articulated 3D Mouth / Jaw (Expressions + Talk Viseme Lip-Sync + Manual MouthOpen)
  let exprJaw = 0;
  let browLift = 0;
  if (state.expression === 'smile') {
    exprJaw = 0.0;
    browLift = 0.0012;
  } else if (state.expression === 'happy') {
    exprJaw = 0.135;
    browLift = 0.0028;
  } else if (state.expression === 'surprised') {
    exprJaw = 0.24;
    browLift = 0.0052;
  }

  let talkJaw = 0;
  if (state.action === 'talk' || state.speaking) {
    // Natural multi-harmonic syllable viseme envelope!
    const energy = state.speaking ? Math.max(0.45, state.speechEnergy) : 0.85;
    const syll =
      0.5 +
      0.34 * Math.sin(t * 14.2) +
      0.22 * Math.sin(t * 21.7 + 1.1) +
      0.16 * Math.cos(t * 8.9);
    talkJaw = Math.max(0, syll) * 0.24 * energy;
  }

  const jawAngle = Math.min(0.42, exprJaw + talkJaw + overrides.mouthOpen * 0.34);
  setBoneRot(char, 'jaw', jawAngle, 0, 0);

  // Subtle eyebrow lift on expressions & speech
  char.faceParts.browL.position.y = browLift + (talkJaw > 0.1 ? 0.0015 : 0);
  char.faceParts.browR.position.y = browLift + (talkJaw > 0.1 ? 0.0015 : 0);
}
