// Deterministic, cyclic walk controller (treadmill/in-place) for a Y-up humanoid facing +Z.
// Contract:
// createWalkController(rig, options = {}) -> { update(time, dt), setSpeed(s), setEnabled(b) }
// rig: { group, joints, parts }
// joints animated: hips, spine, chest, neck, headMount, shoulderL/R, upperArmL/R,
//                  lowerArmL/R, handL/R, upperLegL/R, lowerLegL/R, footL/R
export function createWalkController(rig, options = {}) {
  let speed = typeof options.speed === 'number' ? options.speed : 1.0;
  let enabled = options.enabled !== false;
  const phaseOffset = typeof options.phaseOffset === 'number' ? options.phaseOffset : 0;

  const jointNames = [
    'hips', 'spine', 'chest', 'neck', 'headMount',
    'shoulderL', 'shoulderR',
    'upperArmL', 'upperArmR', 'lowerArmL', 'lowerArmR', 'handL', 'handR',
    'upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR', 'footL', 'footR'
  ];

  // Captured rest pose (local transforms) so animation is applied relative to the rig's base.
  let basePose = null;

  function captureBase(joints) {
    const pose = Object.create(null);
    for (let i = 0; i < jointNames.length; i++) {
      const name = jointNames[i];
      const j = joints[name];
      if (!j) continue;
      pose[name] = {
        px: j.position ? j.position.x : 0,
        py: j.position ? j.position.y : 0,
        pz: j.position ? j.position.z : 0,
        rx: j.rotation ? j.rotation.x : 0,
        ry: j.rotation ? j.rotation.y : 0,
        rz: j.rotation ? j.rotation.z : 0
      };
    }
    return pose;
  }

  function applyBase(joints) {
    if (!basePose) return;
    for (let i = 0; i < jointNames.length; i++) {
      const name = jointNames[i];
      const j = joints[name];
      const b = basePose[name];
      if (!j || !b) continue;
      if (j.position) {
        j.position.x = b.px;
        j.position.y = b.py;
        j.position.z = b.pz;
      }
      if (j.rotation) {
        j.rotation.x = b.rx;
        j.rotation.y = b.ry;
        j.rotation.z = b.rz;
      }
    }
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function setSpeed(s) {
    speed = typeof s === 'number' ? s : speed;
  }

  function setEnabled(b) {
    const next = !!b;
    if (enabled && !next && rig && rig.joints) {
      // Return to rest pose when disabling to avoid freezing mid-stride.
      if (!basePose) basePose = captureBase(rig.joints);
      applyBase(rig.joints);
    }
    enabled = next;
  }

  function update(time = 0, _dt = 0) {
    const joints = rig && rig.joints;
    if (!joints) return;

    if (!basePose) basePose = captureBase(joints);

    if (!enabled) {
      applyBase(joints);
      return;
    }

    // Walk cycle (deterministic, time-based). ~1.05 Hz at speed 1.
    const freq = 1.05;
    const w = Math.PI * 2 * freq * speed;
    const phase = time * w + phaseOffset;

    const s = Math.sin(phase);
    const c = Math.cos(phase);
    // Two vertical bobs per cycle (each step).
    const bobPhase = Math.sin(phase * 2);
    const bobAbs = Math.abs(Math.sin(phase));

    // Amplitudes scale gently with speed magnitude while staying stable.
    const spd = Math.abs(speed);
    const amp = spd <= 0 ? 0 : Math.min(1.35, 0.55 + spd * 0.45);

    const hipSwing = 0.38 * amp;      // upper leg forward/back
    const kneeSwing = 0.62 * amp;     // lower leg flexion
    const armSwing = 0.30 * amp;      // upper arm counter-swing
    const forearmSwing = 0.22 * amp;  // lower arm secondary motion
    const footSwing = 0.18 * amp;     // ankle/foot compensation

    const bHips = basePose.hips;
    const bSpine = basePose.spine;
    const bChest = basePose.chest;
    const bNeck = basePose.neck;
    const bHead = basePose.headMount;
    const bShL = basePose.shoulderL;
    const bShR = basePose.shoulderR;
    const bUAL = basePose.upperArmL;
    const bUAR = basePose.upperArmR;
    const bLAL = basePose.lowerArmL;
    const bLAR = basePose.lowerArmR;
    const bHaL = basePose.handL;
    const bHaR = basePose.handR;
    const bULL = basePose.upperLegL;
    const bULR = basePose.upperLegR;
    const bLLL = basePose.lowerLegL;
    const bLLR = basePose.lowerLegR;
    const bFoL = basePose.footL;
    const bFoR = basePose.footR;

    // --- Pelvis / hips: bob, lateral sway, slight roll, yaw and pitch ---
    if (joints.hips && bHips) {
      const j = joints.hips;
      j.position.x = bHips.px + s * 0.018 * amp;
      j.position.y = bHips.py + (0.012 - bobAbs * 0.028) * amp;
      j.position.z = bHips.pz; // stable in place (treadmill)
      j.rotation.x = bHips.rx + 0.03 * amp + bobPhase * 0.012 * amp; // slight forward lean + pitch
      j.rotation.y = bHips.ry + s * 0.045 * amp;                      // yaw following steps
      j.rotation.z = bHips.rz + s * 0.03 * amp;                       // lateral tilt/roll
    }

    // --- Spine / chest: counterbalance hips for natural torso motion ---
    if (joints.spine && bSpine) {
      const j = joints.spine;
      j.rotation.x = bSpine.rx - bobPhase * 0.01 * amp;
      j.rotation.y = bSpine.ry - s * 0.03 * amp;
      j.rotation.z = bSpine.rz - s * 0.018 * amp;
    }
    if (joints.chest && bChest) {
      const j = joints.chest;
      j.rotation.x = bChest.rx + bobPhase * 0.012 * amp;
      j.rotation.y = bChest.ry - s * 0.035 * amp; // counter-rotation vs hips
      j.rotation.z = bChest.rz - s * 0.012 * amp;
    }

    // --- Neck / head: subtle stabilization and counter motion ---
    if (joints.neck && bNeck) {
      const j = joints.neck;
      j.rotation.x = bNeck.rx - bobPhase * 0.008 * amp;
      j.rotation.y = bNeck.ry - s * 0.02 * amp;
      j.rotation.z = bNeck.rz - s * 0.01 * amp;
    }
    if (joints.headMount && bHead) {
      const j = joints.headMount;
      j.rotation.x = bHead.rx - bobPhase * 0.01 * amp;
      j.rotation.y = bHead.ry + s * 0.015 * amp; // look stabilization
      j.rotation.z = bHead.rz + s * 0.008 * amp;
    }

    // --- Legs: alternating steps with knee flexion and foot roll ---
    // Convention (Y-up, facing +Z): +X rotation swings limb forward (+Z).
    // Left and right are in opposite phase.
    const legL = s;
    const legR = -s;

    // Knee flexion: stronger during swing/transition, never hyperextended backwards.
    const kneeL = (clamp01(-c) * 0.75 + clamp01(-legL) * 0.25) * kneeSwing;
    const kneeR = (clamp01(c) * 0.75 + clamp01(-legR) * 0.25) * kneeSwing;

    if (joints.upperLegL && bULL) {
      joints.upperLegL.rotation.x = bULL.rx + legL * hipSwing;
      joints.upperLegL.rotation.y = bULL.ry;
      joints.upperLegL.rotation.z = bULL.rz + 0.015 * amp + legL * 0.01 * amp;
    }
    if (joints.upperLegR && bULR) {
      joints.upperLegR.rotation.x = bULR.rx + legR * hipSwing;
      joints.upperLegR.rotation.y = bULR.ry;
      joints.upperLegR.rotation.z = bULR.rz - 0.015 * amp + legR * 0.01 * amp;
    }

    if (joints.lowerLegL && bLLL) {
      joints.lowerLegL.rotation.x = bLLL.rx + kneeL;
      joints.lowerLegL.rotation.y = bLLL.ry;
      joints.lowerLegL.rotation.z = bLLL.rz;
    }
    if (joints.lowerLegR && bLLR) {
      joints.lowerLegR.rotation.x = bLLR.rx + kneeR;
      joints.lowerLegR.rotation.y = bLLR.ry;
      joints.lowerLegR.rotation.z = bLLR.rz;
    }

    // Feet: compensate hip/knee to keep contact plausible and add toe lift on swing.
    if (joints.footL && bFoL) {
      const liftL = clamp01(legL) * 0.12 * amp;
      joints.footL.rotation.x = bFoL.rx - legL * hipSwing * 0.35 - kneeL * 0.55 + liftL;
      joints.footL.rotation.y = bFoL.ry;
      joints.footL.rotation.z = bFoL.rz - s * 0.02 * amp;
    }
    if (joints.footR && bFoR) {
      const liftR = clamp01(legR) * 0.12 * amp;
      joints.footR.rotation.x = bFoR.rx - legR * hipSwing * 0.35 - kneeR * 0.55 + liftR;
      joints.footR.rotation.y = bFoR.ry;
      joints.footR.rotation.z = bFoR.rz + s * 0.02 * amp;
    }

    // --- Arms: swing opposite to legs with slight elbow/hand follow-through ---
    // Left arm swings forward when right leg swings forward (legR), and vice versa.
    if (joints.shoulderL && bShL) {
      joints.shoulderL.rotation.x = bShL.rx + legR * 0.05 * amp;
      joints.shoulderL.rotation.y = bShL.ry;
      joints.shoulderL.rotation.z = bShL.rz + 0.02 * amp;
    }
    if (joints.shoulderR && bShR) {
      joints.shoulderR.rotation.x = bShR.rx + legL * 0.05 * amp;
      joints.shoulderR.rotation.y = bShR.ry;
      joints.shoulderR.rotation.z = bShR.rz - 0.02 * amp;
    }

    if (joints.upperArmL && bUAL) {
      joints.upperArmL.rotation.x = bUAL.rx + legR * armSwing;
      joints.upperArmL.rotation.y = bUAL.ry;
      joints.upperArmL.rotation.z = bUAL.rz + 0.08 * amp + legR * 0.03 * amp;
    }
    if (joints.upperArmR && bUAR) {
      joints.upperArmR.rotation.x = bUAR.rx + legL * armSwing;
      joints.upperArmR.rotation.y = bUAR.ry;
      joints.upperArmR.rotation.z = bUAR.rz - 0.08 * amp + legL * 0.03 * amp;
    }

    const elbowL = (0.18 + clamp01(legR) * 0.55) * forearmSwing + 0.06 * amp;
    const elbowR = (0.18 + clamp01(legL) * 0.55) * forearmSwing + 0.06 * amp;

    if (joints.lowerArmL && bLAL) {
      joints.lowerArmL.rotation.x = bLAL.rx - elbowL; // natural elbow bend
      joints.lowerArmL.rotation.y = bLAL.ry;
      joints.lowerArmL.rotation.z = bLAL.rz;
    }
    if (joints.lowerArmR && bLAR) {
      joints.lowerArmR.rotation.x = bLAR.rx - elbowR;
      joints.lowerArmR.rotation.y = bLAR.ry;
      joints.lowerArmR.rotation.z = bLAR.rz;
    }

    if (joints.handL && bHaL) {
      joints.handL.rotation.x = bHaL.rx + legR * 0.05 * amp;
      joints.handL.rotation.y = bHaL.ry + legR * 0.03 * amp;
      joints.handL.rotation.z = bHaL.rz;
    }
    if (joints.handR && bHaR) {
      joints.handR.rotation.x = bHaR.rx + legL * 0.05 * amp;
      joints.handR.rotation.y = bHaR.ry + legL * 0.03 * amp;
      joints.handR.rotation.z = bHaR.rz;
    }
  }

  return { update, setSpeed, setEnabled };
}
