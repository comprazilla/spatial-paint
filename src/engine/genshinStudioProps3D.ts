import * as THREE from 'three';
import {
  GENSHIN_CHARACTER_SOCKETS,
  GENSHIN_FLOOR_Y,
  type StudioPropId,
} from './genshinCharacterSpec';

/**
 * Detecta renderização WebGL por software (SwiftShader, llvmpipe, WARP) usando o renderer string
 * para dosar custo de pós/sombras/DPR sem alterar o conteúdo da cena.
 */
export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Cria textura procedural de sombra radial de contato em DataTexture (zero 404, zero CanvasTexture).
 */
export function createRadialContactShadowTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.min(1, Math.hypot(dx, dy));
      const falloff = Math.pow(Math.max(0, 1 - r), 2.15);
      const idx = (y * size + x) * 4;
      data[idx] = 16;
      data[idx + 1] = 22;
      data[idx + 2] = 36;
      data[idx + 3] = Math.round(falloff * 145);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeContactShadowDisc(
  radius: number,
  opacity: number,
  tex: THREE.DataTexture
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.6;
  mesh.name = 'contact_shadow';
  return mesh;
}

/**
 * 1. Palco Estúdio Procedural (Base giratória Chanfrada Lathe + Anel Metálico + Softboxes + Sombra)
 */
function buildStudioStageGroup(shadowTex: THREE.DataTexture): THREE.Group {
  const group = new THREE.Group();
  group.name = 'prop_studio_stage';
  group.position.set(0, GENSHIN_FLOOR_Y, 0);

  // Pedestal chanfrado em LatheGeometry
  const plinthPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(285, 0),
    new THREE.Vector2(285, 10),
    new THREE.Vector2(268, 22),
    new THREE.Vector2(236, 22),
    new THREE.Vector2(226, 30),
    new THREE.Vector2(0, 30),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthPts, 48);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x263143,
    roughness: 0.56,
    metalness: 0.14,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.y = -30;
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = true;
  group.add(plinthMesh);

  // Anel metálico escovado externo
  const rimPts = [
    new THREE.Vector2(224, 24),
    new THREE.Vector2(239, 24),
    new THREE.Vector2(241, 31),
    new THREE.Vector2(224, 31),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, 48);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.88,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.y = -30;
  rimMesh.receiveShadow = true;
  group.add(rimMesh);

  // Anel de acento luminoso sutil no tampo
  const accentGeo = new THREE.RingGeometry(195, 202, 48);
  accentGeo.rotateX(-Math.PI * 0.5);
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const accentMesh = new THREE.Mesh(accentGeo, accentMat);
  accentMesh.position.y = 0.8;
  group.add(accentMesh);

  // Sombra de contato da personagem no centro do palco
  group.add(makeContactShadowDisc(165, 0.42, shadowTex));

  // Dois painéis softbox de estúdio nas diagonais traseiras
  const panelShape = new THREE.Shape();
  panelShape.moveTo(-70, 0);
  panelShape.lineTo(70, 0);
  panelShape.lineTo(70, 220);
  panelShape.lineTo(-70, 220);
  panelShape.closePath();

  const frameGeo = new THREE.ExtrudeGeometry(panelShape, {
    depth: 12,
    bevelEnabled: true,
    bevelThickness: 3,
    bevelSize: 3,
    bevelSegments: 2,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.25,
  });
  const diffGeo = new THREE.PlaneGeometry(126, 206);
  const diffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 0.85,
    roughness: 0.9,
    metalness: 0.0,
  });

  const tripodCurve = (side: -1 | 1) =>
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 40, 0, 0),
      new THREE.Vector3(side * 12, 260, 0),
      new THREE.Vector3(0, 560, 0),
    ]);

  for (const side of [-1, 1] as const) {
    const softbox = new THREE.Group();
    softbox.position.set(side * 430, 0, -290);
    softbox.lookAt(0, 420, 0);

    const poleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -14),
      new THREE.Vector3(0, 560, -14),
    ]);
    const poleGeo = new THREE.TubeGeometry(poleCurve, 10, 6.5, 10, false);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.82,
    });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.castShadow = true;
    softbox.add(pole);

    for (const legSide of [-1, 1] as const) {
      const legGeo = new THREE.TubeGeometry(tripodCurve(legSide), 8, 4.5, 8, false);
      const legMesh = new THREE.Mesh(legGeo, poleMat);
      legMesh.position.z = -14;
      softbox.add(legMesh);
    }

    const headHousing = new THREE.Mesh(frameGeo, frameMat);
    headHousing.position.set(0, 540, -6);
    headHousing.castShadow = true;
    softbox.add(headHousing);

    const diffMesh = new THREE.Mesh(diffGeo, diffMat);
    diffMesh.position.set(0, 650, 10.5);
    softbox.add(diffMesh);

    group.add(softbox);
  }

  return group;
}

/**
 * 2. Espada Grande Estilo Anime (Greatsword 9 peças com lâmina chanfrada, núcleo cristalino e suporte)
 */
function buildAnimeGreatswordProp(
  isSoftwareGl: boolean,
  shadowTex: THREE.DataTexture
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'prop_anime_greatsword';
  const [sx, sy, sz] = GENSHIN_CHARACTER_SOCKETS.sidePedestalRight;
  group.position.set(sx, sy, sz);
  group.rotation.y = -0.28;

  // Base de exposição apoiada no chão (Lathe)
  const standBaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(76, 0),
      new THREE.Vector2(74, 12),
      new THREE.Vector2(56, 20),
      new THREE.Vector2(0, 20),
    ],
    28
  );
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.68,
    metalness: 0.18,
  });
  const standBase = new THREE.Mesh(standBaseGeo, slateMat);
  standBase.castShadow = true;
  standBase.receiveShadow = true;
  group.add(standBase);
  group.add(makeContactShadowDisc(92, 0.36, shadowTex));

  // Sub-grupo da espada levemente inclinada sobre o suporte
  const sword = new THREE.Group();
  sword.position.set(0, 32, 0);
  sword.rotation.z = -0.06;

  // Lâmina chanfrada (ExtrudeGeometry)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.lineTo(28, 12);
  bladeShape.lineTo(36, 480);
  bladeShape.lineTo(24, 655);
  bladeShape.lineTo(0, 725);
  bladeShape.lineTo(-24, 655);
  bladeShape.lineTo(-36, 480);
  bladeShape.lineTo(-28, 12);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 10,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 6,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -5);
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.18,
    metalness: 0.92,
  });
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
  bladeMesh.position.y = 215;
  bladeMesh.castShadow = true;
  sword.add(bladeMesh);

  // Núcleo cristalino brilhante no centro da lâmina
  const coreShape = new THREE.Shape();
  coreShape.moveTo(0, 32);
  coreShape.lineTo(8, 52);
  coreShape.lineTo(10, 440);
  coreShape.lineTo(0, 520);
  coreShape.lineTo(-10, 440);
  coreShape.lineTo(-8, 52);
  coreShape.closePath();
  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: 14,
    bevelEnabled: true,
    bevelThickness: 2,
    bevelSize: 2,
    bevelSegments: 1,
  });
  coreGeo.translate(0, 0, -7);
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.42,
    roughness: 0.1,
    metalness: 0.05,
    clearcoat: 1.0,
    ior: 1.65,
    transmission: isSoftwareGl ? 0 : 0.65,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.78 : 1,
    thickness: 12,
  });
  const coreMesh = new THREE.Mesh(coreGeo, crystalMat);
  coreMesh.position.y = 215;
  sword.add(coreMesh);

  // Guarda em asas esculpidas (ExtrudeGeometry em latão dourado)
  const guardShape = new THREE.Shape();
  guardShape.moveTo(-98, 34);
  guardShape.quadraticCurveTo(-56, -8, 0, -14);
  guardShape.quadraticCurveTo(56, -8, 98, 34);
  guardShape.quadraticCurveTo(58, 18, 28, 22);
  guardShape.lineTo(0, 34);
  guardShape.lineTo(-28, 22);
  guardShape.quadraticCurveTo(-58, 18, -98, 34);
  const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
    depth: 22,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 4,
    bevelSegments: 2,
  });
  guardGeo.translate(0, 0, -11);
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.9,
  });
  const guardMesh = new THREE.Mesh(guardGeo, goldMat);
  guardMesh.position.y = 205;
  guardMesh.castShadow = true;
  sword.add(guardMesh);

  // Empunhadura torneada (LatheGeometry) + enrolamento em espiral (TubeGeometry)
  const gripGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(11, 0),
      new THREE.Vector2(13, 40),
      new THREE.Vector2(11.5, 95),
      new THREE.Vector2(14, 155),
      new THREE.Vector2(15, 175),
    ],
    18
  );
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x312e81,
    roughness: 0.82,
    metalness: 0.05,
  });
  const gripMesh = new THREE.Mesh(gripGeo, leatherMat);
  gripMesh.position.y = 35;
  gripMesh.castShadow = true;
  sword.add(gripMesh);

  const wrapPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const ang = t * Math.PI * 8;
    const r = 13.8;
    wrapPts.push(new THREE.Vector3(Math.cos(ang) * r, 46 + t * 145, Math.sin(ang) * r));
  }
  const wrapGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrapPts), 40, 2.2, 6, false);
  sword.add(new THREE.Mesh(wrapGeo, goldMat));

  // Pomo facetado + gema
  const pommelGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, -18),
      new THREE.Vector2(16, -8),
      new THREE.Vector2(21, 6),
      new THREE.Vector2(13, 18),
      new THREE.Vector2(0, 18),
    ],
    8
  );
  const pommelMesh = new THREE.Mesh(pommelGeo, goldMat);
  pommelMesh.position.y = 24;
  pommelMesh.castShadow = true;
  sword.add(pommelMesh);

  const gemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(13, 0), crystalMat);
  gemMesh.position.set(0, 212, 13);
  sword.add(gemMesh);

  group.add(sword);
  return group;
}

/**
 * 3. Cajado Mágico Orbital (Crescente + Cristal Translúcido + Anéis Giratórios)
 */
function buildArcaneStaffProp(
  isSoftwareGl: boolean,
  shadowTex: THREE.DataTexture
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'prop_arcane_staff';
  const [sx, sy, sz] = GENSHIN_CHARACTER_SOCKETS.sidePedestalRight;
  group.position.set(sx, sy, sz);

  group.add(makeContactShadowDisc(75, 0.34, shadowTex));

  // Base em pedestal discreto
  const baseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(54, 0),
      new THREE.Vector2(48, 12),
      new THREE.Vector2(22, 24),
      new THREE.Vector2(0, 24),
    ],
    24
  );
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a26,
    roughness: 0.66,
    metalness: 0.08,
  });
  const baseMesh = new THREE.Mesh(baseGeo, darkWoodMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Haste torneada longa
  const shaftGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 16),
      new THREE.Vector2(9, 28),
      new THREE.Vector2(11, 240),
      new THREE.Vector2(14, 580),
      new THREE.Vector2(11, 740),
      new THREE.Vector2(17, 780),
      new THREE.Vector2(0, 785),
    ],
    20
  );
  const shaftMesh = new THREE.Mesh(shaftGeo, darkWoodMat);
  shaftMesh.castShadow = true;
  group.add(shaftMesh);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.2,
    metalness: 0.92,
  });

  // Colares metálicos
  for (const cy of [180, 585, 765]) {
    const collarGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(12, 0),
        new THREE.Vector2(18, 6),
        new THREE.Vector2(18, 16),
        new THREE.Vector2(12, 22),
      ],
      20
    );
    const collar = new THREE.Mesh(collarGeo, goldMat);
    collar.position.y = cy;
    collar.castShadow = true;
    group.add(collar);
  }

  // Crescente ornamental no topo (ExtrudeGeometry)
  const crescentShape = new THREE.Shape();
  crescentShape.absarc(0, 0, 74, -Math.PI * 0.72, Math.PI * 0.72, false);
  crescentShape.absarc(24, 0, 58, Math.PI * 0.64, -Math.PI * 0.64, true);
  crescentShape.closePath();

  const crescentGeo = new THREE.ExtrudeGeometry(crescentShape, {
    depth: 12,
    bevelEnabled: true,
    bevelThickness: 3,
    bevelSize: 3,
    bevelSegments: 2,
  });
  crescentGeo.translate(0, 0, -6);
  const crescentMesh = new THREE.Mesh(crescentGeo, goldMat);
  crescentMesh.position.set(0, 860, 0);
  crescentMesh.rotation.z = Math.PI * 0.5;
  crescentMesh.castShadow = true;
  group.add(crescentMesh);

  // Cristal flutuante central
  const gemMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.5,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    ior: 1.75,
    transmission: isSoftwareGl ? 0 : 0.78,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.82 : 1,
    thickness: 22,
  });
  const gemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(30, 0), gemMat);
  gemMesh.scale.set(0.85, 1.35, 0.85);
  gemMesh.position.set(0, 875, 0);
  gemMesh.userData.spinAxis = 'y';
  gemMesh.userData.spinSpeed = 0.9;
  group.add(gemMesh);

  // Anéis giroscópicos orbitais
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(46, 2.8, 12, 42), goldMat);
  ring1.position.set(0, 875, 0);
  ring1.rotation.set(0.45, 0.2, 0);
  ring1.userData.spinAxis = 'x';
  ring1.userData.spinSpeed = 0.65;
  group.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(55, 2.2, 12, 42), goldMat);
  ring2.position.set(0, 875, 0);
  ring2.rotation.set(-0.35, 0.7, 0.4);
  ring2.userData.spinAxis = 'z';
  ring2.userData.spinSpeed = -0.5;
  group.add(ring2);

  return group;
}

/**
 * 4. Conjunto Mesa & Café Anime Casual (Mesa Bistrô + Xícara com Pires + Cadeira Curva)
 */
function buildCafeSetProp(shadowTex: THREE.DataTexture): THREE.Group {
  const group = new THREE.Group();
  group.name = 'prop_cafe_set';
  const [cx, cy, cz] = GENSHIN_CHARACTER_SOCKETS.cafeCorner;
  group.position.set(cx, cy, cz);

  // Sombra da mesa e cadeira
  const tableShadow = makeContactShadowDisc(145, 0.38, shadowTex);
  tableShadow.position.set(0, 0.6, 0);
  group.add(tableShadow);

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.62,
    metalness: 0.45,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xc28e5c,
    roughness: 0.52,
    metalness: 0.04,
  });

  // Pedestal da mesa bistrô (LatheGeometry)
  const tablePedestalGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(105, 0),
      new THREE.Vector2(98, 14),
      new THREE.Vector2(36, 28),
      new THREE.Vector2(18, 55),
      new THREE.Vector2(14, 420),
      new THREE.Vector2(56, 445),
      new THREE.Vector2(0, 445),
    ],
    32
  );
  const pedestalMesh = new THREE.Mesh(tablePedestalGeo, ironMat);
  pedestalMesh.castShadow = true;
  pedestalMesh.receiveShadow = true;
  group.add(pedestalMesh);

  // Tampo redondo chanfrado da mesa (ExtrudeGeometry)
  const topShape = new THREE.Shape();
  topShape.absarc(0, 0, 155, 0, Math.PI * 2, false);
  const topGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: 14,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 4,
    bevelSegments: 2,
    curveSegments: 36,
  });
  topGeo.rotateX(Math.PI * 0.5);
  const topMesh = new THREE.Mesh(topGeo, woodMat);
  topMesh.position.y = 462;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  group.add(topMesh);

  // Pires + Xícara de Café + Alça curva (Lathe + Tube)
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.04,
  });
  const saucerGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(28, 1),
      new THREE.Vector2(38, 7),
      new THREE.Vector2(35, 8),
      new THREE.Vector2(18, 2.5),
      new THREE.Vector2(0, 2.5),
    ],
    24
  );
  const mugGroup = new THREE.Group();
  mugGroup.position.set(-28, 466, 22);
  const saucer = new THREE.Mesh(saucerGeo, ceramicMat);
  saucer.castShadow = true;
  mugGroup.add(saucer);

  const cupGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 2),
      new THREE.Vector2(17, 2),
      new THREE.Vector2(21, 34),
      new THREE.Vector2(19, 34),
      new THREE.Vector2(15.5, 5),
      new THREE.Vector2(0, 5),
    ],
    24
  );
  const cup = new THREE.Mesh(cupGeo, ceramicMat);
  cup.castShadow = true;
  mugGroup.add(cup);

  const coffeeMat = new THREE.MeshStandardMaterial({
    color: 0x3f2314,
    roughness: 0.12,
    metalness: 0.02,
  });
  const coffeeDisc = new THREE.Mesh(new THREE.RingGeometry(0.1, 18.2, 24), coffeeMat);
  coffeeDisc.rotation.x = -Math.PI * 0.5;
  coffeeDisc.position.y = 29;
  mugGroup.add(coffeeDisc);

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(18, 28, 0),
    new THREE.Vector3(31, 27, 0),
    new THREE.Vector3(31, 13, 0),
    new THREE.Vector3(17, 10, 0),
  ]);
  const handleMesh = new THREE.Mesh(
    new THREE.TubeGeometry(handleCurve, 16, 2.4, 8, false),
    ceramicMat
  );
  mugGroup.add(handleMesh);
  group.add(mugGroup);

  // Cadeira curva estilizada ao lado da mesa
  const chair = new THREE.Group();
  chair.position.set(175, 0, -25);
  chair.rotation.y = -0.55;
  chair.add(makeContactShadowDisc(95, 0.32, shadowTex));

  const legPaths = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-56, 0, 52),
      new THREE.Vector3(-52, 260, 48),
      new THREE.Vector3(-54, 260, -48),
      new THREE.Vector3(-58, 0, -56),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(56, 0, 52),
      new THREE.Vector3(52, 260, 48),
      new THREE.Vector3(54, 260, -48),
      new THREE.Vector3(58, 0, -56),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-54, 260, -48),
      new THREE.Vector3(-56, 485, -66),
      new THREE.Vector3(0, 505, -72),
      new THREE.Vector3(56, 485, -66),
      new THREE.Vector3(54, 260, -48),
    ]),
  ];
  for (const lp of legPaths) {
    const legMesh = new THREE.Mesh(
      new THREE.TubeGeometry(lp, 22, 7.5, 10, false),
      ironMat
    );
    legMesh.castShadow = true;
    chair.add(legMesh);
  }

  const cushionShape = new THREE.Shape();
  cushionShape.moveTo(-58, -50);
  cushionShape.lineTo(58, -50);
  cushionShape.quadraticCurveTo(64, 0, 58, 52);
  cushionShape.lineTo(-58, 52);
  cushionShape.quadraticCurveTo(-64, 0, -58, -50);
  const cushionGeo = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 16,
    bevelEnabled: true,
    bevelThickness: 5,
    bevelSize: 5,
    bevelSegments: 2,
  });
  cushionGeo.rotateX(Math.PI * 0.5);
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0x3b4a7a,
    roughness: 0.85,
    metalness: 0.02,
  });
  const cushionMesh = new THREE.Mesh(cushionGeo, cushionMat);
  cushionMesh.position.y = 274;
  cushionMesh.castShadow = true;
  cushionMesh.receiveShadow = true;
  chair.add(cushionMesh);

  const backPadShape = new THREE.Shape();
  backPadShape.moveTo(-54, -34);
  backPadShape.lineTo(54, -34);
  backPadShape.lineTo(54, 34);
  backPadShape.lineTo(-54, 34);
  backPadShape.closePath();
  const backPadGeo = new THREE.ExtrudeGeometry(backPadShape, {
    depth: 12,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 4,
    bevelSegments: 2,
  });
  const backPadMesh = new THREE.Mesh(backPadGeo, cushionMat);
  backPadMesh.position.set(0, 445, -71);
  backPadMesh.rotation.x = -0.1;
  backPadMesh.castShadow = true;
  chair.add(backPadMesh);

  group.add(chair);
  return group;
}

export function buildStudioPropGroup(
  propId: StudioPropId,
  isSoftwareGl: boolean,
  shadowTex: THREE.DataTexture
): THREE.Group | null {
  switch (propId) {
    case 'studio_stage':
      return buildStudioStageGroup(shadowTex);
    case 'anime_greatsword':
      return buildAnimeGreatswordProp(isSoftwareGl, shadowTex);
    case 'arcane_staff':
      return buildArcaneStaffProp(isSoftwareGl, shadowTex);
    case 'cafe_set':
      return buildCafeSetProp(shadowTex);
    case 'none':
    default:
      return null;
  }
}

export function disposeObject3DTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}
