// Procedural realistic human body (articulated, no detailed head, no final clothes).
// Contract:
// createBody(THREE, materials, rng) -> { group, joints, metrics }
// Joints: hips, spine, chest, neck, headMount, shoulderL, shoulderR,
//         upperArmL, upperArmR, lowerArmL, lowerArmR, handL, handR,
//         upperLegL, upperLegR, lowerLegL, lowerLegR, footL, footR
export function createBody(THREE, materials, rng) {
  // Deterministic micro-variation helper (keeps proportions realistic)
  const vary = (base, delta) => base + (rng() - 0.5) * 2 * delta;

  const group = new THREE.Group();
  group.name = 'HumanBody';

  const skin = materials.skin;
  const underMat = materials.clothSecondary || skin;
  const accentMat = materials.metal || skin;

  function mesh(geometry, material, parent, opts = {}) {
    const m = new THREE.Mesh(geometry, material);
    if (opts.name) m.name = opts.name;
    if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.scale) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    m.castShadow = opts.castShadow !== false;
    m.receiveShadow = opts.receiveShadow !== false;
    if (parent) parent.add(m);
    return m;
  }

  // Dimensions (meters), Y-up, character faces +Z, ground at y=0
  const height = 1.75;
  const hipY = vary(0.95, 0.005);
  const ankleY = 0.08;
  const kneeY = 0.51;
  const hipJointY = hipY; // world
  const thighLen = hipJointY - kneeY;   // ~0.44
  const shinLen = kneeY - ankleY;       // ~0.43

  const spineLen = 0.10;   // hips -> spine
  const chestLen = 0.22;   // spine -> chest
  const neckBaseLen = 0.22; // chest -> neck
  const neckLen = 0.10;    // neck -> headMount (head module adds rest)

  const shoulderSpan = 0.185;
  const shoulderDrop = 0.16;
  const upperArmLen = 0.30;
  const foreArmLen = 0.27;
  const handLen = 0.095;

  const hipSpan = 0.095;

  // Root and core joints
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, hipY, 0);
  group.add(hips);

  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.set(0, spineLen, 0);
  hips.add(spine);

  const chest = new THREE.Group();
  chest.name = 'chest';
  chest.position.set(0, chestLen, 0);
  spine.add(chest);

  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, neckBaseLen, 0);
  chest.add(neck);

  const headMount = new THREE.Group();
  headMount.name = 'headMount';
  headMount.position.set(0, neckLen, 0);
  neck.add(headMount);

  // --- Torso / pelvis / neck mass (dressable silhouette) ---
  // Pelvis
  mesh(new THREE.SphereGeometry(0.155, 20, 16), skin, hips, {
    name: 'pelvis', pos: [0, -0.02, 0], scale: [1.12, 0.82, 0.95]
  });
  // Abdomen/lower torso
  mesh(new THREE.CapsuleGeometry(0.135, 0.16, 8, 16), skin, spine, {
    name: 'abdomen', pos: [0, 0.09, 0], scale: [1.05, 1.0, 0.9]
  });
  // Chest/ribcage
  mesh(new THREE.CapsuleGeometry(0.155, 0.18, 8, 16), skin, chest, {
    name: 'ribcage', pos: [0, 0.05, 0.01], scale: [1.12, 1.0, 0.92]
  });
  // Upper chest / clavicle mass
  mesh(new THREE.CapsuleGeometry(0.095, 0.22, 6, 12), skin, chest, {
    name: 'upperChest', pos: [0, 0.17, 0.01], rot: [0, 0, Math.PI / 2], scale: [1.0, 1.0, 0.85]
  });
  // Neck column (base only; head added at headMount by head module)
  mesh(new THREE.CapsuleGeometry(0.055, 0.07, 6, 12), skin, neck, {
    name: 'neckBase', pos: [0, neckLen * 0.45, 0]
  });

  // --- Arms ---
  function buildArm(side) {
    const s = side === 'L' ? 1 : -1;
    const sideName = side;

    const shoulder = new THREE.Group();
    shoulder.name = `shoulder${sideName}`;
    shoulder.position.set(shoulderSpan * s, shoulderDrop, 0.0);
    chest.add(shoulder);

    // Shoulder/deltoid cap
    mesh(new THREE.SphereGeometry(0.072, 14, 12), skin, shoulder, {
      name: `deltoid${sideName}`, pos: [0.01 * s, -0.01, 0], scale: [1.05, 0.95, 1.0]
    });

    const upperArm = new THREE.Group();
    upperArm.name = `upperArm${sideName}`;
    upperArm.position.set(0.045 * s, -0.02, 0);
    shoulder.add(upperArm);

    mesh(new THREE.CapsuleGeometry(0.048, upperArmLen - 0.08, 6, 12), skin, upperArm, {
      name: `upperArmMesh${sideName}`, pos: [0, -upperArmLen / 2, 0]
    });
    mesh(new THREE.SphereGeometry(0.042, 12, 10), skin, upperArm, {
      name: `elbowJoint${sideName}`, pos: [0, -upperArmLen, 0], castShadow: false
    });

    const lowerArm = new THREE.Group();
    lowerArm.name = `lowerArm${sideName}`;
    lowerArm.position.set(0, -upperArmLen, 0);
    upperArm.add(lowerArm);

    mesh(new THREE.CapsuleGeometry(0.042, foreArmLen - 0.07, 6, 12), skin, lowerArm, {
      name: `foreArmMesh${sideName}`, pos: [0, -foreArmLen / 2, 0.005], scale: [1.0, 1.0, 0.95]
    });
    mesh(new THREE.SphereGeometry(0.036, 12, 10), skin, lowerArm, {
      name: `wristJoint${sideName}`, pos: [0, -foreArmLen, 0.01], castShadow: false
    });

    const hand = new THREE.Group();
    hand.name = `hand${sideName}`;
    hand.position.set(0, -foreArmLen, 0.01);
    lowerArm.add(hand);

    // Simple hand/palm (no fingers detail), oriented downward
    mesh(new THREE.BoxGeometry(0.055, handLen, 0.03), skin, hand, {
      name: `handMesh${sideName}`, pos: [0, -handLen / 2, 0.01], scale: [1.0, 1.0, 1.0]
    });
    mesh(new THREE.SphereGeometry(0.022, 10, 8), skin, hand, {
      name: `thumbBase${sideName}`, pos: [0.032 * s, -0.025, 0.02], scale: [1.2, 0.8, 0.8]
    });

    return { shoulder, upperArm, lowerArm, hand };
  }

  const armL = buildArm('L');
  const armR = buildArm('R');

  // --- Legs ---
  function buildLeg(side) {
    const s = side === 'L' ? 1 : -1;
    const sideName = side;

    const upperLeg = new THREE.Group();
    upperLeg.name = `upperLeg${sideName}`;
    upperLeg.position.set(hipSpan * s, -0.02, 0);
    hips.add(upperLeg);

    // Thigh
    mesh(new THREE.CapsuleGeometry(0.075, thighLen - 0.12, 8, 14), skin, upperLeg, {
      name: `thigh${sideName}`, pos: [0, -thighLen / 2, 0.01], scale: [1.0, 1.0, 1.02]
    });
    mesh(new THREE.SphereGeometry(0.052, 12, 10), skin, upperLeg, {
      name: `kneeJoint${sideName}`, pos: [0, -thighLen, 0.02], castShadow: false
    });

    const lowerLeg = new THREE.Group();
    lowerLeg.name = `lowerLeg${sideName}`;
    lowerLeg.position.set(0, -thighLen, 0);
    upperLeg.add(lowerLeg);

    // Calf/shin
    mesh(new THREE.CapsuleGeometry(0.055, shinLen - 0.10, 8, 14), skin, lowerLeg, {
      name: `calf${sideName}`, pos: [0, -shinLen / 2, 0.0], scale: [0.98, 1.0, 1.05]
    });
    mesh(new THREE.SphereGeometry(0.04, 12, 10), skin, lowerLeg, {
      name: `ankleJoint${sideName}`, pos: [0, -shinLen, 0.02], castShadow: false
    });

    const foot = new THREE.Group();
    foot.name = `foot${sideName}`;
    foot.position.set(0, -shinLen, 0.03); // ankle pivot
    lowerLeg.add(foot);

    // Foot block + toe rounding, toes toward +Z; sole planted on ground (y=0)
    const footJointWorldY = hipY - 0.02 - thighLen - shinLen;
    const footHeight = 0.064;
    const soleOffsetY = -footJointWorldY + footHeight / 2;
    mesh(new THREE.BoxGeometry(0.085, footHeight, 0.21), skin, foot, {
      name: `footMesh${sideName}`, pos: [0, soleOffsetY, 0.055]
    });
    mesh(new THREE.CapsuleGeometry(0.03, 0.12, 4, 10), skin, foot, {
      name: `toeCap${sideName}`, pos: [0, soleOffsetY - 0.005, 0.145], rot: [0, 0, Math.PI / 2], scale: [1.0, 0.75, 1.0]
    });
    // Small heel hint
    mesh(new THREE.SphereGeometry(0.03, 10, 8), skin, foot, {
      name: `heel${sideName}`, pos: [0, soleOffsetY, -0.035], scale: [1.1, 0.9, 1.0]
    });

    return { upperLeg, lowerLeg, foot };
  }

  const legL = buildLeg('L');
  const legR = buildLeg('R');

  // Subtle hip joint caps for smoother silhouette
  mesh(new THREE.SphereGeometry(0.062, 12, 10), skin, hips, {
    name: 'hipCapL', pos: [hipSpan, -0.03, 0], scale: [1.0, 0.9, 1.0], castShadow: false
  });
  mesh(new THREE.SphereGeometry(0.062, 12, 10), skin, hips, {
    name: 'hipCapR', pos: [-hipSpan, -0.03, 0], scale: [1.0, 0.9, 1.0], castShadow: false
  });

  const joints = {
    hips,
    spine,
    chest,
    neck,
    headMount,
    shoulderL: armL.shoulder,
    shoulderR: armR.shoulder,
    upperArmL: armL.upperArm,
    upperArmR: armR.upperArm,
    lowerArmL: armL.lowerArm,
    lowerArmR: armR.lowerArm,
    handL: armL.hand,
    handR: armR.hand,
    upperLegL: legL.upperLeg,
    upperLegR: legR.upperLeg,
    lowerLegL: legL.lowerLeg,
    lowerLegR: legR.lowerLeg,
    footL: legL.foot,
    footR: legR.foot,
  };

  const metrics = {
    height,
    hipHeight: hipY,
    upperArmLen,
    foreArmLen,
    thighLen,
    shinLen,
  };

  return { group, joints, metrics };
}
