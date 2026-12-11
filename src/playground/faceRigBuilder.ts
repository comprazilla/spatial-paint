import * as THREE from 'three';
import { createIrisTexture } from './imageCapture';
import type { CharacterDNA, MeasuredCharacterLandmarks } from './types';

/**
 * Builds a smooth geodesic sphere by subdividing an octahedron (zero primitives!)
 * with planar-polar front UVs centered on +Z so iris textures map crisply without distortion.
 */
function createGeodesicUnitSphere(subdivisions: number): {
  positions: number[];
  indices: number[];
} {
  const verts: Array<[number, number, number]> = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];
  let faces: Array<[number, number, number]> = [
    [0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4],
    [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5],
  ];

  const midCache = new Map<string, number>();
  const getMid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const existing = midCache.get(key);
    if (existing !== undefined) return existing;
    const va = verts[a];
    const vb = verts[b];
    const mx = (va[0] + vb[0]) * 0.5;
    const my = (va[1] + vb[1]) * 0.5;
    const mz = (va[2] + vb[2]) * 0.5;
    const len = Math.hypot(mx, my, mz) || 1;
    const id = verts.length;
    verts.push([mx / len, my / len, mz / len]);
    midCache.set(key, id);
    return id;
  };

  for (let s = 0; s < subdivisions; s++) {
    const next: Array<[number, number, number]> = [];
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i];
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    faces = next;
  }

  const positions: number[] = [];
  for (let i = 0; i < verts.length; i++) {
    positions.push(verts[i][0], verts[i][1], verts[i][2]);
  }
  const indices: number[] = [];
  for (let i = 0; i < faces.length; i++) {
    indices.push(faces[i][0], faces[i][1], faces[i][2]);
  }
  return { positions, indices };
}

function createFrontProjectedEyeballGeometry(radius: number): THREE.BufferGeometry {
  const { positions, indices } = createGeodesicUnitSphere(3);
  const vCount = positions.length / 3;
  const scaled = new Float32Array(positions.length);
  const uvs = new Float32Array(vCount * 2);
  for (let i = 0; i < vCount; i++) {
    const nx = positions[i * 3];
    const ny = positions[i * 3 + 1];
    const nz = positions[i * 3 + 2];
    scaled[i * 3] = nx * radius;
    scaled[i * 3 + 1] = ny * radius;
    scaled[i * 3 + 2] = nz * radius;
    if (nz >= -0.15) {
      uvs[i * 2] = 0.5 + nx * 0.48;
      uvs[i * 2 + 1] = 0.5 + ny * 0.48;
    } else {
      uvs[i * 2] = 0.04;
      uvs[i * 2 + 1] = 0.04;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds curved 3D eyelash ribbon / eyebrow arch directly along measured 3D facial vertices!
 */
function buildCurvedFeatureRibbon(
  pointsWorld: Array<[number, number, number]>,
  originBoneWorld: THREE.Vector3,
  radiusStart: number,
  radiusMid: number,
  radiusEnd: number,
  zPush: number,
  yPush: number,
  material: THREE.Material,
  wingOuter?: { side: 1 | -1; length: number; lift: number }
): THREE.Mesh {
  const pts: THREE.Vector3[] = pointsWorld.map(
    (p) => new THREE.Vector3(p[0] - originBoneWorld.x, p[1] - originBoneWorld.y + yPush, p[2] - originBoneWorld.z + zPush)
  );
  if (wingOuter && pts.length >= 2) {
    const last = pts[pts.length - 1];
    pts.push(new THREE.Vector3(last.x + wingOuter.side * wingOuter.length, last.y + wingOuter.lift, last.z - 0.001));
  }
  if (pts.length < 2) {
    const emptyGeo = new THREE.BufferGeometry();
    emptyGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    return new THREE.Mesh(emptyGeo, material);
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 20;
  const radSegs = 8;
  const frames = curve.computeFrenetFrames(segs, false);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    // Tapered profile (thick in middle, sharp elegant tips)
    const r = t < 0.5
      ? radiusStart + (radiusMid - radiusStart) * Math.sin(t * Math.PI)
      : radiusEnd + (radiusMid - radiusEnd) * Math.sin(t * Math.PI);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    for (let j = 0; j < radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r * 0.72;
      positions.push(
        c.x + n.x * ca + b.x * sa,
        c.y + n.y * ca + b.y * sa,
        c.z + n.z * ca + b.z * sa
      );
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const jn = (j + 1) % radSegs;
      const a = i * radSegs + j;
      const b = (i + 1) * radSegs + j;
      const c = (i + 1) * radSegs + jn;
      const d = i * radSegs + jn;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Builds a sleek, flat face-conforming anime calligraphy stroke ribbon (ZERO bulky round pipes!)
 * directly along measured 3D facial vertices (eyeliner with winged flick, double-eyelid crease, or arched brow).
 */
function buildFlatAnimeStrokeRibbon(
  pointsWorld: Array<[number, number, number]>,
  originBoneWorld: THREE.Vector3,
  heightStart: number,
  heightMid: number,
  heightEnd: number,
  zPush: number,
  yPush: number,
  material: THREE.Material,
  wingOuter?: { side: 1 | -1; length: number; lift: number; zBack?: number }
): THREE.Mesh {
  const pts: THREE.Vector3[] = pointsWorld.map(
    (p) =>
      new THREE.Vector3(
        p[0] - originBoneWorld.x,
        p[1] - originBoneWorld.y + yPush,
        p[2] - originBoneWorld.z + zPush
      )
  );
  if (wingOuter && pts.length >= 2) {
    const last = pts[pts.length - 1];
    pts.push(
      new THREE.Vector3(
        last.x + wingOuter.side * wingOuter.length,
        last.y + wingOuter.lift,
        last.z - (wingOuter.zBack ?? 0.0022)
      )
    );
  }
  if (pts.length < 2) {
    const emptyGeo = new THREE.BufferGeometry();
    emptyGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    return new THREE.Mesh(emptyGeo, material);
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 22;
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const up = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan).normalize();

    // Smooth calligraphic height profile: delicate inner corner -> bold arch -> sharp crisp outer wing
    const arch = Math.pow(Math.sin(t * Math.PI), 0.78);
    const h =
      t < 0.55
        ? heightStart + (heightMid - heightStart) * arch
        : heightEnd + (heightMid - heightEnd) * arch;

    // Orient ribbon height cleanly vertically/perpendicular to tangent in the face plane
    up.crossVectors(fwd, tan);
    if (up.y < 0) up.negate();
    if (up.lengthSq() < 1e-6) up.set(0, 1, 0);
    else up.normalize();

    const halfH = h * 0.5;
    // Slight forward bevel on upper edge so flat eyeliner reads crisply from Front, 3/4, and Side!
    positions.push(p.x + up.x * halfH, p.y + up.y * halfH, p.z + up.z * halfH + 0.0004);
    positions.push(p.x - up.x * halfH, p.y - up.y * halfH, p.z - up.z * halfH);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export interface BuiltFaceRigParts {
  eyeLGroup: THREE.Group;
  eyeRGroup: THREE.Group;
  upperLashL: THREE.Object3D;
  upperLashR: THREE.Object3D;
  browL: THREE.Object3D;
  browR: THREE.Object3D;
  teethUpper: THREE.Object3D;
  teethLower: THREE.Object3D;
  tongue: THREE.Object3D;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Attaches real 3D functional Pixar eyes (with glossy clearcoat cornea + procedural iris texture),
 * curved 3D eyelashes bound to eyelid bones, sculpted 3D eyebrows, and full 3D oral interior
 * (dark oral cavity, upper/lower pearly teeth arches, and pink tongue bound to jaw bone).
 */
export function attachFunctional3DFaceRig(
  bones: Map<string, THREE.Bone>,
  landmarks: MeasuredCharacterLandmarks,
  dna: CharacterDNA
): BuiltFaceRigParts {
  const disposables: Array<{ dispose: () => void }> = [];

  const headBone = bones.get('head')!;
  const jawBone = bones.get('jaw')!;
  const eyeLBone = bones.get('eyeL')!;
  const eyeRBone = bones.get('eyeR')!;
  const lidUpLBone = bones.get('eyelidUpL')!;
  const lidUpRBone = bones.get('eyelidUpR')!;

  headBone.updateMatrixWorld(true);
  const headWorld = new THREE.Vector3();
  const jawWorld = new THREE.Vector3();
  const lidUpLWorld = new THREE.Vector3();
  const lidUpRWorld = new THREE.Vector3();
  headBone.getWorldPosition(headWorld);
  jawBone.getWorldPosition(jawWorld);
  lidUpLBone.getWorldPosition(lidUpLWorld);
  lidUpRBone.getWorldPosition(lidUpRWorld);

  const isAnime = dna.style === 'anime';

  // 1. REAL 3D EYES (Genshin/Anime luminous golden jewel iris OR Pixar glossy cornea!)
  const irisTex = createIrisTexture(dna.irisColor, dna.style);
  disposables.push(irisTex);

  const eyeRadius = landmarks.eyeRadius * (isAnime ? 1.14 : 0.96);
  const eyeGeo = createFrontProjectedEyeballGeometry(eyeRadius);
  disposables.push(eyeGeo);

  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: irisTex,
    roughness: isAnime ? 0.08 : 0.14,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: isAnime ? 0.12 : 0.25,
  });
  if (isAnime) {
    // Keep anime eyes bright, crisp, and luminous like illustrated Genshin/Honkai eyes in Front, 3/4 & Side!
    eyeMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.04, 0.86);
        #include <tonemapping_fragment>
        `
      );
    };
  }
  disposables.push(eyeMat);

  const buildEyeUnit = (name: string): THREE.Group => {
    const grp = new THREE.Group();
    grp.name = name;
    const ball = new THREE.Mesh(eyeGeo, eyeMat);
    if (isAnime) {
      // Gently flattened anime cornea curve so eyes sit flush in Side 90° without bulging!
      ball.scale.set(1.05, 1.04, 0.90);
    }
    grp.add(ball);
    return grp;
  };

  const eyeLGroup = buildEyeUnit('Eye3D_L');
  const eyeRGroup = buildEyeUnit('Eye3D_R');
  eyeLBone.add(eyeLGroup);
  eyeRBone.add(eyeRGroup);

  // 2. EYELASHES, CREASE & EYEBROWS:
  // - Anime: razor-clean flat face-conforming calligraphy ribbons (ZERO floating round pipes!)
  // - Pixar/Stylized: classic sculpted 3D lash & brow curves
  let upperLashL: THREE.Object3D;
  let upperLashR: THREE.Object3D;
  let browL: THREE.Object3D;
  let browR: THREE.Object3D;

  if (isAnime) {
    const animeInkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#23192c'),
      side: THREE.DoubleSide,
    });
    const animeLowerLashMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#5c4654'),
      side: THREE.DoubleSide,
    });
    const animeCreaseMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#9c6e62'),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const animeBrowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(dna.browColor),
      side: THREE.DoubleSide,
    });
    disposables.push(animeInkMat, animeLowerLashMat, animeCreaseMat, animeBrowMat);

    // Crisp winged upper anime eyeliner hugging real 3D upper eyelid arc (moves 1:1 when blinking!)
    upperLashL = buildFlatAnimeStrokeRibbon(
      landmarks.upperEyeArcL,
      lidUpLWorld,
      0.0014,
      0.0046,
      0.0008,
      0.0016,
      0.0006,
      animeInkMat,
      { side: 1, length: 0.0054, lift: 0.0016, zBack: 0.0024 }
    );
    upperLashR = buildFlatAnimeStrokeRibbon(
      landmarks.upperEyeArcR,
      lidUpRWorld,
      0.0014,
      0.0046,
      0.0008,
      0.0016,
      0.0006,
      animeInkMat,
      { side: -1, length: 0.0054, lift: 0.0016, zBack: 0.0024 }
    );

    // Delicate anime upper double-eyelid crease hovering smoothly above each eye
    const creaseL = buildFlatAnimeStrokeRibbon(
      landmarks.upperEyeArcL,
      lidUpLWorld,
      0.0003,
      0.0009,
      0.0003,
      0.0015,
      0.0052,
      animeCreaseMat
    );
    const creaseR = buildFlatAnimeStrokeRibbon(
      landmarks.upperEyeArcR,
      lidUpRWorld,
      0.0003,
      0.0009,
      0.0003,
      0.0015,
      0.0052,
      animeCreaseMat
    );

    // Subtle outer-corner lower lash accent only (keeps anime eyes light & airy, zero heavy bottom ring!)
    const lowerOuterL = landmarks.lowerEyeArcL.slice(Math.floor(landmarks.lowerEyeArcL.length * 0.35));
    const lowerOuterR = landmarks.lowerEyeArcR.slice(Math.floor(landmarks.lowerEyeArcR.length * 0.35));
    const lowerLashL = buildFlatAnimeStrokeRibbon(
      lowerOuterL.length >= 2 ? lowerOuterL : landmarks.lowerEyeArcL,
      headWorld,
      0.0004,
      0.0011,
      0.0005,
      0.0012,
      -0.0005,
      animeLowerLashMat
    );
    const lowerLashR = buildFlatAnimeStrokeRibbon(
      lowerOuterR.length >= 2 ? lowerOuterR : landmarks.lowerEyeArcR,
      headWorld,
      0.0004,
      0.0011,
      0.0005,
      0.0012,
      -0.0005,
      animeLowerLashMat
    );

    // Sleek, flush-conforming delicate anime eyebrows (matches 3-view headsheet arch!)
    browL = buildFlatAnimeStrokeRibbon(
      landmarks.browL,
      headWorld,
      0.0016,
      0.0024,
      0.0006,
      0.0018,
      0.0024,
      animeBrowMat
    );
    browR = buildFlatAnimeStrokeRibbon(
      landmarks.browR,
      headWorld,
      0.0016,
      0.0024,
      0.0006,
      0.0018,
      0.0024,
      animeBrowMat
    );

    disposables.push(
      (upperLashL as THREE.Mesh).geometry,
      (upperLashR as THREE.Mesh).geometry,
      creaseL.geometry,
      creaseR.geometry,
      lowerLashL.geometry,
      lowerLashR.geometry,
      (browL as THREE.Mesh).geometry,
      (browR as THREE.Mesh).geometry
    );
    lidUpLBone.add(upperLashL, creaseL);
    lidUpRBone.add(upperLashR, creaseR);
    headBone.add(lowerLashL, lowerLashR, browL, browR);
  } else {
    const lashMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1b0d08'),
      roughness: 0.50,
      metalness: 0.0,
    });
    const lowerLashMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6a3d2e'),
      roughness: 0.60,
      metalness: 0.0,
    });
    disposables.push(lashMat, lowerLashMat);

    const lashThick = dna.gender === 'female' ? 0.0046 : 0.0020;
    upperLashL = buildCurvedFeatureRibbon(
      landmarks.upperEyeArcL,
      lidUpLWorld,
      lashThick * 0.46,
      lashThick,
      lashThick * 0.72,
      0.0026,
      0.0005,
      lashMat,
      dna.gender === 'female' ? { side: 1, length: 0.0074, lift: 0.0030 } : undefined
    );
    upperLashR = buildCurvedFeatureRibbon(
      landmarks.upperEyeArcR,
      lidUpRWorld,
      lashThick * 0.46,
      lashThick,
      lashThick * 0.72,
      0.0026,
      0.0005,
      lashMat,
      dna.gender === 'female' ? { side: -1, length: 0.0074, lift: 0.0030 } : undefined
    );
    const lowerLashL = buildCurvedFeatureRibbon(
      landmarks.lowerEyeArcL,
      headWorld,
      lashThick * 0.12,
      lashThick * 0.18,
      lashThick * 0.14,
      0.0012,
      -0.0004,
      lowerLashMat
    );
    const lowerLashR = buildCurvedFeatureRibbon(
      landmarks.lowerEyeArcR,
      headWorld,
      lashThick * 0.12,
      lashThick * 0.18,
      lashThick * 0.14,
      0.0012,
      -0.0004,
      lowerLashMat
    );

    const browMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(dna.browColor),
      roughness: 0.54,
      metalness: 0.0,
    });
    disposables.push(browMat);

    const browThick = dna.gender === 'male' ? 0.0062 : 0.0052;
    browL = buildCurvedFeatureRibbon(
      landmarks.browL,
      headWorld,
      browThick * 0.85,
      browThick,
      browThick * 0.28,
      0.0044,
      0.0018,
      browMat
    );
    browR = buildCurvedFeatureRibbon(
      landmarks.browR,
      headWorld,
      browThick * 0.85,
      browThick,
      browThick * 0.28,
      0.0044,
      0.0018,
      browMat
    );
    disposables.push(
      (upperLashL as THREE.Mesh).geometry,
      (upperLashR as THREE.Mesh).geometry,
      lowerLashL.geometry,
      lowerLashR.geometry,
      (browL as THREE.Mesh).geometry,
      (browR as THREE.Mesh).geometry
    );
    lidUpLBone.add(upperLashL);
    lidUpRBone.add(upperLashR);
    headBone.add(lowerLashL, lowerLashR, browL, browR);
  }

  // 4. REAL 3D ARTICULATED MOUTH CAVITY (Dark Interior + Upper Teeth + Lower Teeth + Tongue)
  const mouthW = landmarks.mouthWidth;
  const mLocalHead = new THREE.Vector3(
    landmarks.mouthCenter[0] - headWorld.x,
    landmarks.mouthCenter[1] - headWorld.y,
    landmarks.mouthCenter[2] - headWorld.z
  );
  const mLocalJaw = new THREE.Vector3(
    landmarks.mouthCenter[0] - jawWorld.x,
    landmarks.mouthCenter[1] - jawWorld.y,
    landmarks.mouthCenter[2] - jawWorld.z
  );

  // Recess dental arch & oral cavity cleanly behind closed 3D lips so zero teeth/interior bleed through at rest!
  const animeOralZ = isAnime ? -0.010 : -0.007;

  // Dark inner oral cavity backing (compact geodesic dome recessed inside mouth interior)
  const cavUnit = createGeodesicUnitSphere(2);
  const cavPos = new Float32Array(cavUnit.positions.length);
  for (let i = 0; i < cavUnit.positions.length; i += 3) {
    const nx = cavUnit.positions[i];
    const ny = cavUnit.positions[i + 1];
    const nz = cavUnit.positions[i + 2];
    cavPos[i] = nx * mouthW * 0.42;
    cavPos[i + 1] = ny * mouthW * 0.24;
    cavPos[i + 2] = (nz > 0 ? nz * 0.25 : nz) * mouthW * 0.65;
  }
  const cavityGeo = new THREE.BufferGeometry();
  cavityGeo.setAttribute('position', new THREE.BufferAttribute(cavPos, 3));
  cavityGeo.setIndex(cavUnit.indices);
  cavityGeo.computeVertexNormals();
  const cavityMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b1418'),
    roughness: 0.88,
    side: THREE.BackSide,
  });
  const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
  cavityMesh.position.set(mLocalHead.x, mLocalHead.y - 0.001, mLocalHead.z - mouthW * 0.36 + animeOralZ);
  headBone.add(cavityMesh);
  disposables.push(cavityGeo, cavityMat);

  // Curved Dental Arch helper (custom parabolic polygonal dental ribbon)
  const teethMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f4efe6'),
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.40,
    clearcoatRoughness: 0.22,
    side: THREE.DoubleSide,
  });
  disposables.push(teethMat);

  const buildTeethArch = (radius: number, height: number): THREE.Mesh => {
    const segs = 14;
    const tPos: number[] = [];
    const tIdx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const s = (i / segs) * 2 - 1; // -1..1 across dental arch
      const x = s * radius * 0.78;
      const z = radius * (1 - s * s * 0.42);
      tPos.push(x, height * 0.5, z);
      tPos.push(x * 0.96, -height * 0.5, z * 0.96);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      tIdx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    geo.setIndex(tIdx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, teethMat);
    disposables.push(geo);
    return mesh;
  };

  const archR = mouthW * (isAnime ? 0.32 : 0.35);
  const teethUpper = buildTeethArch(archR, 0.0065);
  teethUpper.position.set(mLocalHead.x, mLocalHead.y + 0.0030, mLocalHead.z - archR * 1.18 + animeOralZ);
  headBone.add(teethUpper);

  const teethLower = buildTeethArch(archR * 0.92, 0.0060);
  teethLower.position.set(mLocalJaw.x, mLocalJaw.y - 0.0052, mLocalJaw.z - archR * 1.22 + animeOralZ);
  jawBone.add(teethLower);

  // Pink 3D tongue bound to jaw bone (geodesic subdivided mesh)
  const tongPos = new Float32Array(cavUnit.positions.length);
  for (let i = 0; i < cavUnit.positions.length; i += 3) {
    tongPos[i] = cavUnit.positions[i] * mouthW * 0.25 * 1.02;
    tongPos[i + 1] = cavUnit.positions[i + 1] * mouthW * 0.24 * 0.30;
    tongPos[i + 2] = cavUnit.positions[i + 2] * mouthW * 0.25 * 1.15;
  }
  const tongueGeo = new THREE.BufferGeometry();
  tongueGeo.setAttribute('position', new THREE.BufferAttribute(tongPos, 3));
  tongueGeo.setIndex(cavUnit.indices);
  tongueGeo.computeVertexNormals();
  const tongueMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8646a'),
    roughness: 0.42,
    metalness: 0.0,
  });
  const tongue = new THREE.Mesh(tongueGeo, tongueMat);
  tongue.position.set(mLocalJaw.x, mLocalJaw.y - 0.0065, mLocalJaw.z - mouthW * 0.44 + animeOralZ);
  jawBone.add(tongue);
  disposables.push(tongueGeo, tongueMat);

  return {
    eyeLGroup,
    eyeRGroup,
    upperLashL,
    upperLashR,
    browL,
    browR,
    teethUpper,
    teethLower,
    tongue,
    disposables,
  };
}
