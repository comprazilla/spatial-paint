// Cabeça e face procedurais realistas (~23cm), determinísticas via rng.
// Contract:
// createHeadFace(THREE, materials, rng) -> { group, parts }
// group attachable to body.joints.headMount and facing +Z.
export function createHeadFace(THREE, materials, rng) {
  const rand = typeof rng === 'function' ? rng : () => 0.5;
  const jitter = (scale) => (rand() - 0.5) * 2 * scale;

  const group = new THREE.Group();
  group.name = 'HeadFace';

  const shadow = (mesh, cast = true, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };

  // --- Variações sutis determinísticas ---
  const headW = 0.154 + jitter(0.002);
  const headD = 0.188 + jitter(0.002);
  const browTilt = 0.08 + jitter(0.03);
  const noseScale = 1 + jitter(0.03);
  const mouthWidth = 0.034 + jitter(0.002);

  // --- Base do crânio e mandíbula ---
  const cranium = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 18), materials.skin));
  cranium.name = 'Cranium';
  cranium.scale.set(headW / 0.19, 1.1, headD / 0.19);
  cranium.position.set(0, 0.145, -0.004);
  group.add(cranium);

  const jaw = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.078, 20, 16), materials.skin));
  jaw.name = 'Jaw';
  jaw.scale.set(0.76, 0.78, 0.92);
  jaw.position.set(0, 0.098, 0.018);
  group.add(jaw);

  const chin = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), materials.skin));
  chin.name = 'Chin';
  chin.scale.set(0.95, 0.75, 0.9);
  chin.position.set(0, 0.055, 0.055);
  group.add(chin);

  // Conexão com pescoço (blenda com headMount/neck)
  const neckBlend = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.07, 14), materials.skin));
  neckBlend.name = 'NeckBlend';
  neckBlend.position.set(0, 0.028, -0.002);
  group.add(neckBlend);

  // --- Orelhas ---
  const earGeo = new THREE.SphereGeometry(0.0185, 12, 10);
  earGeo.scale(0.42, 1.0, 0.78);
  const earL = shadow(new THREE.Mesh(earGeo, materials.skin));
  earL.name = 'EarL';
  earL.position.set(0.079, 0.136, -0.006);
  earL.rotation.set(0.05, -0.18, -0.12);
  group.add(earL);
  const earR = shadow(new THREE.Mesh(earGeo, materials.skin));
  earR.name = 'EarR';
  earR.position.set(-0.079, 0.136, -0.006);
  earR.rotation.set(0.05, 0.18, 0.12);
  group.add(earR);

  // --- Cabelo / couro cabeludo ---
  const hairCap = shadow(new THREE.Mesh(
    new THREE.SphereGeometry(0.0985, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    materials.hair
  ));
  hairCap.name = 'HairCap';
  hairCap.scale.set(headW / 0.197, 1.06, headD / 0.197);
  hairCap.position.set(0, 0.154, -0.01);
  group.add(hairCap);

  const hairBack = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), materials.hair));
  hairBack.name = 'HairBack';
  hairBack.scale.set(1.25, 1.0, 0.85);
  hairBack.position.set(0, 0.132, -0.052);
  group.add(hairBack);

  // --- Olhos (globo, íris, pupila) ---
  const scleraGeo = new THREE.SphereGeometry(0.0138, 16, 12);
  const irisGeo = new THREE.SphereGeometry(0.0078, 14, 10);
  irisGeo.scale(1, 1, 0.55);
  const pupilGeo = new THREE.SphereGeometry(0.0042, 12, 10);
  pupilGeo.scale(1, 1, 0.45);

  function createEye(side = 1) {
    const ex = 0.032 * side;
    const ey = 0.143;
    const ez = 0.078;

    const eyeWhite = shadow(new THREE.Mesh(scleraGeo, materials.eyeWhite));
    eyeWhite.name = side > 0 ? 'EyeWhiteL' : 'EyeWhiteR';
    eyeWhite.position.set(ex, ey, ez);

    const iris = shadow(new THREE.Mesh(irisGeo, materials.eyeIris), false, false);
    iris.name = side > 0 ? 'IrisL' : 'IrisR';
    iris.position.set(ex, ey, ez + 0.0088);

    const pupil = shadow(new THREE.Mesh(pupilGeo, materials.eyePupil), false, false);
    pupil.name = side > 0 ? 'PupilL' : 'PupilR';
    pupil.position.set(ex, ey, ez + 0.0104);

    group.add(eyeWhite, iris, pupil);
    return { eyeWhite, iris, pupil };
  }

  const leftEye = createEye(1);
  const rightEye = createEye(-1);

  // --- Sobrancelhas ---
  const browGeo = new THREE.BoxGeometry(0.03, 0.0055, 0.008);
  const browL = shadow(new THREE.Mesh(browGeo, materials.hair));
  browL.name = 'BrowL';
  browL.position.set(0.033, 0.162, 0.086);
  browL.rotation.set(0, 0, -browTilt);
  group.add(browL);

  const browR = shadow(new THREE.Mesh(browGeo, materials.hair));
  browR.name = 'BrowR';
  browR.position.set(-0.033, 0.162, 0.086);
  browR.rotation.set(0, 0, browTilt);
  group.add(browR);

  // --- Nariz ---
  const noseBridge = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.011 * noseScale, 0.032, 0.016), materials.skin));
  noseBridge.name = 'NoseBridge';
  noseBridge.position.set(0, 0.128, 0.089);
  noseBridge.rotation.x = -0.18;
  group.add(noseBridge);

  const noseTip = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.0105 * noseScale, 12, 10), materials.skin));
  noseTip.name = 'NoseTip';
  noseTip.scale.set(1.0, 0.78, 1.15);
  noseTip.position.set(0, 0.111, 0.101);
  group.add(noseTip);

  const nostrilGeo = new THREE.SphereGeometry(0.0045 * noseScale, 8, 8);
  nostrilGeo.scale(1.2, 0.6, 1.0);
  const nostrilL = shadow(new THREE.Mesh(nostrilGeo, materials.skin));
  nostrilL.name = 'NostrilL';
  nostrilL.position.set(0.007, 0.1055, 0.095);
  group.add(nostrilL);
  const nostrilR = shadow(new THREE.Mesh(nostrilGeo, materials.skin));
  nostrilR.name = 'NostrilR';
  nostrilR.position.set(-0.007, 0.1055, 0.095);
  group.add(nostrilR);

  // --- Boca / lábios ---
  const upperLip = shadow(new THREE.Mesh(new THREE.BoxGeometry(mouthWidth, 0.0055, 0.0105), materials.lip));
  upperLip.name = 'UpperLip';
  upperLip.position.set(0, 0.0795, 0.089);
  upperLip.rotation.x = -0.08;
  group.add(upperLip);

  const lowerLip = shadow(new THREE.Mesh(new THREE.BoxGeometry(mouthWidth * 0.95, 0.0065, 0.0115), materials.lip));
  lowerLip.name = 'LowerLip';
  lowerLip.position.set(0, 0.0725, 0.088);
  lowerLip.rotation.x = 0.12;
  group.add(lowerLip);

  const mouthLine = shadow(new THREE.Mesh(new THREE.BoxGeometry(mouthWidth * 0.9, 0.0018, 0.006), materials.lip));
  mouthLine.name = 'MouthLine';
  mouthLine.position.set(0, 0.076, 0.0935);
  group.add(mouthLine);

  const parts = {
    head: cranium,
    cranium,
    jaw,
    chin,
    neckBlend,
    hairCap,
    hairBack,
    earL,
    earR,
    eyeL: leftEye.eyeWhite,
    eyeR: rightEye.eyeWhite,
    irisL: leftEye.iris,
    irisR: rightEye.iris,
    pupilL: leftEye.pupil,
    pupilR: rightEye.pupil,
    browL,
    browR,
    nose: noseTip,
    noseBridge,
    noseTip,
    nostrilL,
    nostrilR,
    upperLip,
    lowerLip,
    mouthLine
  };

  return { group, parts };
}
