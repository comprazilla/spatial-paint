import * as THREE from 'three';
import { mulberry32, type ProceduralHumanMaterials } from './materials';

/**
 * Exact TypeScript port of the user's copy-pasted early procedural character
 * (body_9c18e94a.js + head-face_f8da32c7.js + clothes_10969043.js + walk_bf7248e0.js),
 * intentionally preserving its original capsule-shirt bug for side-by-side analysis.
 */

export interface PastedLegacyCharacter {
  group: THREE.Group;
  setClothesVisible: (visible: boolean) => void;
  updateWalk: (time: number, enabled: boolean, speed?: number) => void;
  dispose: () => void;
}

interface JointRest {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
}

export function createPastedLegacyCharacter(
  materials: ProceduralHumanMaterials,
  seed = 1337
): PastedLegacyCharacter {
  const rng = mulberry32(seed);
  const disposables: THREE.BufferGeometry[] = [];
  const clothesMeshes: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const vary = (base: number, delta: number) => base + (rng() - 0.5) * 2 * delta;
  const group = new THREE.Group();
  group.name = 'PastedLegacyHumanBody';
  const skin = materials.skin;

  function makeMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D | null,
    opts: {
      name?: string;
      pos?: [number, number, number];
      rot?: [number, number, number];
      scale?: [number, number, number];
      castShadow?: boolean;
      receiveShadow?: boolean;
    } = {}
  ) {
    trackGeo(geometry);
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

  const hipY = vary(0.95, 0.005);
  const ankleY = 0.08;
  const kneeY = 0.51;
  const thighLen = hipY - kneeY;
  const shinLen = kneeY - ankleY;
  const spineLen = 0.1;
  const chestLen = 0.22;
  const neckBaseLen = 0.22;
  const neckLen = 0.1;
  const shoulderSpan = 0.185;
  const shoulderDrop = 0.16;
  const upperArmLen = 0.3;
  const foreArmLen = 0.27;
  const handLen = 0.095;
  const hipSpan = 0.095;

  const hips = new THREE.Group();
  hips.position.set(0, hipY, 0);
  group.add(hips);
  const spine = new THREE.Group();
  spine.position.set(0, spineLen, 0);
  hips.add(spine);
  const chest = new THREE.Group();
  chest.position.set(0, chestLen, 0);
  spine.add(chest);
  const neck = new THREE.Group();
  neck.position.set(0, neckBaseLen, 0);
  chest.add(neck);
  const headMount = new THREE.Group();
  headMount.position.set(0, neckLen, 0);
  neck.add(headMount);

  makeMesh(new THREE.SphereGeometry(0.155, 20, 16), skin, hips, { pos: [0, -0.02, 0], scale: [1.12, 0.82, 0.95] });
  makeMesh(new THREE.CapsuleGeometry(0.135, 0.16, 8, 16), skin, spine, { pos: [0, 0.09, 0], scale: [1.05, 1.0, 0.9] });
  makeMesh(new THREE.CapsuleGeometry(0.155, 0.18, 8, 16), skin, chest, { pos: [0, 0.05, 0.01], scale: [1.12, 1.0, 0.92] });
  makeMesh(new THREE.CapsuleGeometry(0.095, 0.22, 6, 12), skin, chest, { pos: [0, 0.17, 0.01], rot: [0, 0, Math.PI / 2], scale: [1.0, 1.0, 0.85] });
  makeMesh(new THREE.CapsuleGeometry(0.055, 0.07, 6, 12), skin, neck, { pos: [0, neckLen * 0.45, 0] });

  function buildArm(side: 'L' | 'R') {
    const s = side === 'L' ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.position.set(shoulderSpan * s, shoulderDrop, 0.0);
    chest.add(shoulder);
    makeMesh(new THREE.SphereGeometry(0.072, 14, 12), skin, shoulder, { pos: [0.01 * s, -0.01, 0], scale: [1.05, 0.95, 1.0] });
    const upperArm = new THREE.Group();
    upperArm.position.set(0.045 * s, -0.02, 0);
    shoulder.add(upperArm);
    makeMesh(new THREE.CapsuleGeometry(0.048, upperArmLen - 0.08, 6, 12), skin, upperArm, { pos: [0, -upperArmLen / 2, 0] });
    makeMesh(new THREE.SphereGeometry(0.042, 12, 10), skin, upperArm, { pos: [0, -upperArmLen, 0], castShadow: false });
    const lowerArm = new THREE.Group();
    lowerArm.position.set(0, -upperArmLen, 0);
    upperArm.add(lowerArm);
    makeMesh(new THREE.CapsuleGeometry(0.042, foreArmLen - 0.07, 6, 12), skin, lowerArm, { pos: [0, -foreArmLen / 2, 0.005], scale: [1.0, 1.0, 0.95] });
    makeMesh(new THREE.SphereGeometry(0.036, 12, 10), skin, lowerArm, { pos: [0, -foreArmLen, 0.01], castShadow: false });
    const hand = new THREE.Group();
    hand.position.set(0, -foreArmLen, 0.01);
    lowerArm.add(hand);
    makeMesh(new THREE.BoxGeometry(0.055, handLen, 0.03), skin, hand, { pos: [0, -handLen / 2, 0.01] });
    makeMesh(new THREE.SphereGeometry(0.022, 10, 8), skin, hand, { pos: [0.032 * s, -0.025, 0.02], scale: [1.2, 0.8, 0.8] });
    return { shoulder, upperArm, lowerArm, hand };
  }

  const armL = buildArm('L');
  const armR = buildArm('R');

  function buildLeg(side: 'L' | 'R') {
    const s = side === 'L' ? 1 : -1;
    const upperLeg = new THREE.Group();
    upperLeg.position.set(hipSpan * s, -0.02, 0);
    hips.add(upperLeg);
    makeMesh(new THREE.CapsuleGeometry(0.075, thighLen - 0.12, 8, 14), skin, upperLeg, { pos: [0, -thighLen / 2, 0.01], scale: [1.0, 1.0, 1.02] });
    makeMesh(new THREE.SphereGeometry(0.052, 12, 10), skin, upperLeg, { pos: [0, -thighLen, 0.02], castShadow: false });
    const lowerLeg = new THREE.Group();
    lowerLeg.position.set(0, -thighLen, 0);
    upperLeg.add(lowerLeg);
    makeMesh(new THREE.CapsuleGeometry(0.055, shinLen - 0.1, 8, 14), skin, lowerLeg, { pos: [0, -shinLen / 2, 0.0], scale: [0.98, 1.0, 1.05] });
    makeMesh(new THREE.SphereGeometry(0.04, 12, 10), skin, lowerLeg, { pos: [0, -shinLen, 0.02], castShadow: false });
    const foot = new THREE.Group();
    foot.position.set(0, -shinLen, 0.03);
    lowerLeg.add(foot);
    const footJointWorldY = hipY - 0.02 - thighLen - shinLen;
    const footHeight = 0.064;
    const soleOffsetY = -footJointWorldY + footHeight / 2;
    makeMesh(new THREE.BoxGeometry(0.085, footHeight, 0.21), skin, foot, { pos: [0, soleOffsetY, 0.055] });
    makeMesh(new THREE.CapsuleGeometry(0.03, 0.12, 4, 10), skin, foot, { pos: [0, soleOffsetY - 0.005, 0.145], rot: [0, 0, Math.PI / 2], scale: [1.0, 0.75, 1.0] });
    makeMesh(new THREE.SphereGeometry(0.03, 10, 8), skin, foot, { pos: [0, soleOffsetY, -0.035], scale: [1.1, 0.9, 1.0] });
    return { upperLeg, lowerLeg, foot };
  }

  const legL = buildLeg('L');
  const legR = buildLeg('R');

  makeMesh(new THREE.SphereGeometry(0.062, 12, 10), skin, hips, { pos: [hipSpan, -0.03, 0], scale: [1.0, 0.9, 1.0], castShadow: false });
  makeMesh(new THREE.SphereGeometry(0.062, 12, 10), skin, hips, { pos: [-hipSpan, -0.03, 0], scale: [1.0, 0.9, 1.0], castShadow: false });

  const joints: Record<string, THREE.Group> = {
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

  // Head-face (head-face_f8da32c7.js)
  const jitter = (scale: number) => (rng() - 0.5) * 2 * scale;
  const headGroup = new THREE.Group();
  headMount.add(headGroup);
  const headW = 0.154 + jitter(0.002);
  const headD = 0.188 + jitter(0.002);
  const browTilt = 0.08 + jitter(0.03);
  const noseScale = 1 + jitter(0.03);
  const mouthWidth = 0.034 + jitter(0.002);

  makeMesh(new THREE.SphereGeometry(0.095, 24, 18), materials.skin, headGroup, { pos: [0, 0.145, -0.004], scale: [headW / 0.19, 1.1, headD / 0.19] });
  makeMesh(new THREE.SphereGeometry(0.078, 20, 16), materials.skin, headGroup, { pos: [0, 0.098, 0.018], scale: [0.76, 0.78, 0.92] });
  makeMesh(new THREE.SphereGeometry(0.028, 14, 12), materials.skin, headGroup, { pos: [0, 0.055, 0.055], scale: [0.95, 0.75, 0.9] });
  makeMesh(new THREE.CylinderGeometry(0.046, 0.052, 0.07, 14), materials.skin, headGroup, { pos: [0, 0.028, -0.002] });

  const earGeo = trackGeo(new THREE.SphereGeometry(0.0185, 12, 10));
  earGeo.scale(0.42, 1.0, 0.78);
  const earL = new THREE.Mesh(earGeo, materials.skin);
  earL.position.set(0.079, 0.136, -0.006);
  earL.rotation.set(0.05, -0.18, -0.12);
  const earR = new THREE.Mesh(earGeo, materials.skin);
  earR.position.set(-0.079, 0.136, -0.006);
  earR.rotation.set(0.05, 0.18, 0.12);
  headGroup.add(earL, earR);

  makeMesh(new THREE.SphereGeometry(0.0985, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), materials.hair, headGroup, { pos: [0, 0.154, -0.01], scale: [headW / 0.197, 1.06, headD / 0.197] });
  makeMesh(new THREE.SphereGeometry(0.062, 16, 12), materials.hair, headGroup, { pos: [0, 0.132, -0.052], scale: [1.25, 1.0, 0.85] });

  const scleraGeo = trackGeo(new THREE.SphereGeometry(0.0138, 16, 12));
  const irisGeo = trackGeo(new THREE.SphereGeometry(0.0078, 14, 10));
  irisGeo.scale(1, 1, 0.55);
  const pupilGeo = trackGeo(new THREE.SphereGeometry(0.0042, 12, 10));
  pupilGeo.scale(1, 1, 0.45);
  for (const side of [1, -1]) {
    const ex = 0.032 * side;
    const ew = new THREE.Mesh(scleraGeo, materials.eyeWhite);
    ew.position.set(ex, 0.143, 0.078);
    const ir = new THREE.Mesh(irisGeo, materials.eyeIris);
    ir.position.set(ex, 0.143, 0.0868);
    const pu = new THREE.Mesh(pupilGeo, materials.eyePupil);
    pu.position.set(ex, 0.143, 0.0884);
    headGroup.add(ew, ir, pu);
  }

  const browGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.0055, 0.008));
  const browL = new THREE.Mesh(browGeo, materials.hair);
  browL.position.set(0.033, 0.162, 0.086);
  browL.rotation.z = -browTilt;
  const browR = new THREE.Mesh(browGeo, materials.hair);
  browR.position.set(-0.033, 0.162, 0.086);
  browR.rotation.z = browTilt;
  headGroup.add(browL, browR);

  makeMesh(new THREE.BoxGeometry(0.011 * noseScale, 0.032, 0.016), materials.skin, headGroup, { pos: [0, 0.128, 0.089], rot: [-0.18, 0, 0] });
  makeMesh(new THREE.SphereGeometry(0.0105 * noseScale, 12, 10), materials.skin, headGroup, { pos: [0, 0.111, 0.101], scale: [1.0, 0.78, 1.15] });
  makeMesh(new THREE.BoxGeometry(mouthWidth, 0.0055, 0.0105), materials.lip, headGroup, { pos: [0, 0.0795, 0.089], rot: [-0.08, 0, 0] });
  makeMesh(new THREE.BoxGeometry(mouthWidth * 0.95, 0.0065, 0.0115), materials.lip, headGroup, { pos: [0, 0.0725, 0.088], rot: [0.12, 0, 0] });
  makeMesh(new THREE.BoxGeometry(mouthWidth * 0.9, 0.0018, 0.006), materials.lip, headGroup, { pos: [0, 0.076, 0.0935] });

  // Clothes (clothes_10969043.js — exact original bug preserved)
  const shirtExtra = rng() * 0.03;
  const sleeveLen = 0.13 + rng() * 0.05;
  const pantsBulk = 0.005 + rng() * 0.01;
  const emblemScale = 0.85 + rng() * 0.3;
  const shoeAccentZ = 0.015 + rng() * 0.01;

  const addCloth = (jointName: string, obj: THREE.Object3D) => {
    (joints[jointName] || group).add(obj);
    clothesMeshes.push(obj);
  };
  const makeClothMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    jointName: string,
    pos?: [number, number, number],
    rot?: [number, number, number]
  ) => {
    trackGeo(geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    addCloth(jointName, m);
    return m;
  };

  makeClothMesh(new THREE.CapsuleGeometry(0.205 + shirtExtra, 0.46, 8, 16), materials.clothPrimary, 'chest', [0, 0.18, 0]);
  makeClothMesh(new THREE.CircleGeometry(0.045 * emblemScale, 24), materials.butterflyIridescent, 'chest', [0, 0.28, 0.218 + shirtExtra]);
  makeClothMesh(new THREE.RingGeometry(0.046 * emblemScale, 0.054 * emblemScale, 24), materials.clothAccent, 'chest', [0, 0.28, 0.219 + shirtExtra]);
  makeClothMesh(new THREE.TorusGeometry(0.085, 0.012, 8, 20, Math.PI), materials.clothAccent, 'chest', [0, 0.44, 0.11], [Math.PI, 0, 0]);

  for (const side of ['L', 'R'] as const) {
    const jName = side === 'L' ? 'upperArmL' : 'upperArmR';
    makeClothMesh(new THREE.CapsuleGeometry(0.078, sleeveLen, 6, 12), materials.clothPrimary, jName, [0, -sleeveLen * 0.45, 0]);
    makeClothMesh(new THREE.TorusGeometry(0.072, 0.008, 8, 16), materials.clothAccent, jName, [0, -sleeveLen * 0.95, 0], [Math.PI / 2, 0, 0]);
  }

  makeClothMesh(new THREE.CylinderGeometry(0.205, 0.215, 0.14, 16), materials.clothSecondary, 'hips', [0, -0.03, 0]);
  makeClothMesh(new THREE.TorusGeometry(0.212, 0.016, 8, 28), materials.clothAccent, 'hips', [0, 0.02, 0], [Math.PI / 2, 0, 0]);
  makeClothMesh(new THREE.BoxGeometry(0.045, 0.03, 0.012), materials.metal, 'hips', [0, 0.02, 0.224]);

  for (const side of ['L', 'R'] as const) {
    const uJ = side === 'L' ? 'upperLegL' : 'upperLegR';
    const lJ = side === 'L' ? 'lowerLegL' : 'lowerLegR';
    makeClothMesh(new THREE.CapsuleGeometry(0.112 + pantsBulk, 0.26, 6, 12), materials.clothSecondary, uJ, [0, -0.21, 0]);
    const stripeX = side === 'L' ? 0.112 + pantsBulk + 0.004 : -(0.112 + pantsBulk + 0.004);
    makeClothMesh(new THREE.BoxGeometry(0.012, 0.34, 0.01), materials.clothAccent, uJ, [stripeX, -0.2, 0]);
    makeClothMesh(new THREE.CapsuleGeometry(0.092 + pantsBulk, 0.27, 6, 12), materials.clothSecondary, lJ, [0, -0.21, 0]);
    makeClothMesh(new THREE.TorusGeometry(0.086 + pantsBulk, 0.008, 8, 16), materials.clothAccent, lJ, [0, -0.36, 0], [Math.PI / 2, 0, 0]);
  }

  for (const side of ['L', 'R'] as const) {
    const fJ = side === 'L' ? 'footL' : 'footR';
    const shoeGroup = new THREE.Group();
    makeMesh(new THREE.BoxGeometry(0.115, 0.075, 0.25), materials.shoe, shoeGroup, { pos: [0, -0.035, 0.06] });
    makeMesh(new THREE.CapsuleGeometry(0.045, 0.08, 6, 10), materials.shoe, shoeGroup, { pos: [0, -0.045, 0.17], rot: [0, Math.PI / 2, Math.PI / 2] });
    makeMesh(new THREE.BoxGeometry(0.122, 0.018, 0.265), materials.clothSecondary, shoeGroup, { pos: [0, -0.075, 0.062] });
    makeMesh(new THREE.BoxGeometry(0.118, 0.018, 0.12), materials.butterflyIridescent, shoeGroup, { pos: [0, -0.01, 0.04 + shoeAccentZ] });
    makeMesh(new THREE.BoxGeometry(0.04, 0.035, 0.01), materials.clothAccent, shoeGroup, { pos: [0, 0.0, -0.07] });
    addCloth(fJ, shoeGroup);
  }

  const jointNames = Object.keys(joints);
  const basePose: Record<string, JointRest> = {};
  for (const name of jointNames) {
    const j = joints[name];
    basePose[name] = { px: j.position.x, py: j.position.y, pz: j.position.z, rx: j.rotation.x, ry: j.rotation.y, rz: j.rotation.z };
  }
  const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

  function updateWalk(time: number, enabled: boolean, speed = 1.0) {
    if (!enabled) {
      for (const name of jointNames) {
        const j = joints[name];
        const b = basePose[name];
        j.position.set(b.px, b.py, b.pz);
        j.rotation.set(b.rx, b.ry, b.rz);
      }
      return;
    }
    const phase = time * Math.PI * 2 * 1.05 * speed;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const bobPhase = Math.sin(phase * 2);
    const bobAbs = Math.abs(Math.sin(phase));
    const amp = Math.min(1.35, 0.55 + Math.abs(speed) * 0.45);
    const hipSwing = 0.38 * amp;
    const kneeSwing = 0.62 * amp;
    const armSwing = 0.3 * amp;
    const forearmSwing = 0.22 * amp;

    const bH = basePose.hips;
    hips.position.set(bH.px + s * 0.018 * amp, bH.py + (0.012 - bobAbs * 0.028) * amp, bH.pz);
    hips.rotation.set(bH.rx + 0.03 * amp + bobPhase * 0.012 * amp, bH.ry + s * 0.045 * amp, bH.rz + s * 0.03 * amp);
    spine.rotation.set(basePose.spine.rx - bobPhase * 0.01 * amp, basePose.spine.ry - s * 0.03 * amp, basePose.spine.rz - s * 0.018 * amp);
    chest.rotation.set(basePose.chest.rx + bobPhase * 0.012 * amp, basePose.chest.ry - s * 0.035 * amp, basePose.chest.rz - s * 0.012 * amp);
    neck.rotation.set(basePose.neck.rx - bobPhase * 0.008 * amp, basePose.neck.ry - s * 0.02 * amp, basePose.neck.rz - s * 0.01 * amp);
    headMount.rotation.set(basePose.headMount.rx - bobPhase * 0.01 * amp, basePose.headMount.ry + s * 0.015 * amp, basePose.headMount.rz + s * 0.008 * amp);

    const legLv = s;
    const legRv = -s;
    const kneeL = (clamp01(-c) * 0.75 + clamp01(-legLv) * 0.25) * kneeSwing;
    const kneeR = (clamp01(c) * 0.75 + clamp01(-legRv) * 0.25) * kneeSwing;
    joints.upperLegL.rotation.set(basePose.upperLegL.rx + legLv * hipSwing, basePose.upperLegL.ry, basePose.upperLegL.rz + 0.015 * amp + legLv * 0.01 * amp);
    joints.upperLegR.rotation.set(basePose.upperLegR.rx + legRv * hipSwing, basePose.upperLegR.ry, basePose.upperLegR.rz - 0.015 * amp + legRv * 0.01 * amp);
    joints.lowerLegL.rotation.set(basePose.lowerLegL.rx + kneeL, basePose.lowerLegL.ry, basePose.lowerLegL.rz);
    joints.lowerLegR.rotation.set(basePose.lowerLegR.rx + kneeR, basePose.lowerLegR.ry, basePose.lowerLegR.rz);
    joints.footL.rotation.set(basePose.footL.rx - legLv * hipSwing * 0.35 - kneeL * 0.55 + clamp01(legLv) * 0.12 * amp, basePose.footL.ry, basePose.footL.rz - s * 0.02 * amp);
    joints.footR.rotation.set(basePose.footR.rx - legRv * hipSwing * 0.35 - kneeR * 0.55 + clamp01(legRv) * 0.12 * amp, basePose.footR.ry, basePose.footR.rz + s * 0.02 * amp);

    joints.shoulderL.rotation.set(basePose.shoulderL.rx + legRv * 0.05 * amp, basePose.shoulderL.ry, basePose.shoulderL.rz + 0.02 * amp);
    joints.shoulderR.rotation.set(basePose.shoulderR.rx + legLv * 0.05 * amp, basePose.shoulderR.ry, basePose.shoulderR.rz - 0.02 * amp);
    joints.upperArmL.rotation.set(basePose.upperArmL.rx + legRv * armSwing, basePose.upperArmL.ry, basePose.upperArmL.rz + 0.08 * amp + legRv * 0.03 * amp);
    joints.upperArmR.rotation.set(basePose.upperArmR.rx + legLv * armSwing, basePose.upperArmR.ry, basePose.upperArmR.rz - 0.08 * amp + legLv * 0.03 * amp);
    joints.lowerArmL.rotation.set(basePose.lowerArmL.rx - ((0.18 + clamp01(legRv) * 0.55) * forearmSwing + 0.06 * amp), basePose.lowerArmL.ry, basePose.lowerArmL.rz);
    joints.lowerArmR.rotation.set(basePose.lowerArmR.rx - ((0.18 + clamp01(legLv) * 0.55) * forearmSwing + 0.06 * amp), basePose.lowerArmR.ry, basePose.lowerArmR.rz);
    joints.handL.rotation.set(basePose.handL.rx + legRv * 0.05 * amp, basePose.handL.ry + legRv * 0.03 * amp, basePose.handL.rz);
    joints.handR.rotation.set(basePose.handR.rx + legLv * 0.05 * amp, basePose.handR.ry + legLv * 0.03 * amp, basePose.handR.rz);
  }

  return {
    group,
    setClothesVisible(visible: boolean) {
      for (let i = 0; i < clothesMeshes.length; i++) clothesMeshes[i].visible = visible;
    },
    updateWalk,
    dispose() {
      for (const g of disposables) g.dispose();
    },
  };
}
