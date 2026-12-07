import type { FacePoly, RawMesh, Vertex3D } from './types';

/**
 * 100% From-Scratch Procedural Stylized Head Engine (Anatomical Edge-Loop Architecture)
 *
 * ZERO base mesh JSON assets. ZERO stacked horizontal cylinder rings.
 * ZERO inflated spheres/balloons. ZERO boxy orthogonal grids.
 *
 * Built step-by-step via genuine character-modeling anatomical edge loops:
 *  Step 1: Sagittal Profile Spine (X=0) & Mandibular V-Chin Contour
 *  Step 2: Concentric 3D Concave Orbital Eye Cavities (almond eyelids + recessed cup)
 *  Step 3: Sculpted Petite Anime Nose Pyramid (bridge, upturned tip, alar wings)
 *  Step 4: Concentric Oral Loop (Cupid's bow, lips, philtrum, mentolabial hollow)
 *  Step 5: Facial Mask Diagonal Losangos (cheeks, zygomatic arch, forehead planes)
 *  Step 6: Multi-Plane Sculpted Cranium (flat temples, parietal, occiput — no sphere!)
 *  Step 7: Manifold Welded Stylized Ears (helix rim, anti-helix recess, lobe)
 *  Step 8: Tapered Anatomical Neck + Feature-Preserving Tangential Remesh
 *
 * All geometry is strictly Triangles paired into Diagonal Losangos, mirrored
 * cleanly across X = 0 with 0 non-manifold edges and 0 open boundary edges.
 */

export type HeadZone =
  | 'profile'
  | 'eyeLoop'
  | 'eyeCavity'
  | 'nose'
  | 'mouthLoop'
  | 'cheekJaw'
  | 'cranium'
  | 'ear'
  | 'neck'
  | 'shoulder'
  | 'chest'
  | 'back'
  | 'waist'
  | 'pelvis'
  | 'thigh'
  | 'calf'
  | 'foot'
  | 'upperArm'
  | 'elbow'
  | 'forearm'
  | 'hand';

export interface ProceduralHeadParams {
  /** 0..1 — How crisp/pointed the Astral V-chin is (default 0.72) */
  chinSharpness: number;
  /** -1..1 — Vertical length of lower jaw / chin (default 0.0) */
  chinLength: number;
  /** 0..1 — Soft stylized cheek width & jaw taper (default 0.50) */
  cheekWidth: number;
  /** 0..1 — Stylized large anime eye cavity size (default 0.72) */
  eyeSize: number;
  /** 0..1 — 3D concave recess depth inside the eye cavity (default 0.68) */
  eyeDepth: number;
  /** -1..1 — Outer eye corner slant/tilt (default 0.15) */
  eyeTilt: number;
  /** 0..1 — Nose projection / delicate upturned anime tip (default 0.55) */
  noseProjection: number;
  /** 0..1 — Cranial temporal plane flatness (higher = less spherical, default 0.65) */
  templeFlatness: number;
  /** 0..1 — Feature-preserving tangential remesh polish (default 0.55) */
  remeshStrength: number;
  /** -0.5..1 — Delicate anime smile curvature at mouth corners (default 0.42) */
  smile: number;
  /** -1..1 — Eyebrow expression tilt (negative = determined, positive = gentle, default 0.12) */
  browAngle: number;
  /** 0..1 — Eyelash thickness & winged lash styling (default 0.85) */
  lashIntensity: number;
  /** 0..1 — Soft anime cheek blush & lip tint intensity (default 0.65) */
  blushStrength: number;
  /** 0..1 — Feminine shoulder & clavicle span (default 0.50) */
  shoulderWidth: number;
  /** 0..1 — Anatomical concentric bust volume & teardrop projection (default 0.52) */
  bustSize: number;
  /** 0..1 — Feminine hourglass waist taper (higher = slimmer waist, default 0.55) */
  waistSlim: number;
  /** 0..1 — Feminine hip & glute width/curve (default 0.52) */
  hipWidth: number;
  /** 0..1 — Stylized anime leg length proportion (default 0.50) */
  legLength: number;
  /** 0..1 — Sculpted anime thigh & calf volume (default 0.50) */
  thighFullness: number;
  /** 0..1 — Arm length proportion (default 0.50) */
  armLength: number;
  /** -0.35..1.0 — Left arm (+X) elevation: 0 = side T-pose, -0.30 = A-pose, 0.85..1 = raised overhead (default 0.0) */
  leftArmRaise: number;
  /** -0.35..1.0 — Right arm (-X) elevation: default 0.85 (raised overhead for live dual-pose validation!) */
  rightArmRaise: number;
  /** 0..1 — Left elbow flexion angle 0..110 deg (default 0.06) */
  leftElbowBend: number;
  /** 0..1 — Right elbow flexion angle 0..110 deg (default 0.24) */
  rightElbowBend: number;
}

export const DEFAULT_HEAD_PARAMS: ProceduralHeadParams = {
  chinSharpness: 0.72,
  chinLength: 0.0,
  cheekWidth: 0.50,
  eyeSize: 0.72,
  eyeDepth: 0.68,
  eyeTilt: 0.15,
  noseProjection: 0.55,
  templeFlatness: 0.65,
  remeshStrength: 0.55,
  smile: 0.42,
  browAngle: 0.12,
  lashIntensity: 0.85,
  blushStrength: 0.65,
  shoulderWidth: 0.50,
  bustSize: 0.52,
  waistSlim: 0.55,
  hipWidth: 0.52,
  legLength: 0.50,
  thighFullness: 0.50,
  armLength: 0.50,
  leftArmRaise: 0.0,
  rightArmRaise: 0.85,
  leftElbowBend: 0.06,
  rightElbowBend: 0.24,
};

export interface ProceduralHeadStepInfo {
  step: number;
  title: string;
  subtitle: string;
  zone: HeadZone;
}

export const HEAD_BUILD_STEPS: ProceduralHeadStepInfo[] = [
  {
    step: 1,
    title: 'Perfil & Queixo em V',
    subtitle: 'Espinha sagital (X=0) e linha do maxilar até o queixo pontudo',
    zone: 'profile',
  },
  {
    step: 2,
    title: 'Cavidades Orbitais 3D',
    subtitle: 'Anéis concêntricos de pálpebra com concavidade real para olhos grandes',
    zone: 'eyeLoop',
  },
  {
    step: 3,
    title: 'Pirâmide Nasal',
    subtitle: 'Dorso fino, ponta delicada arrebitada e asas nasais em triângulos',
    zone: 'nose',
  },
  {
    step: 4,
    title: 'Anel da Boca & Queixo',
    subtitle: 'Loop concêntrico dos lábios, arco do cupido e sulco mentolabial',
    zone: 'mouthLoop',
  },
  {
    step: 5,
    title: 'Máscara Facial (Losangos)',
    subtitle: 'Costura diagonal ligando olhos, nariz, boca, maçãs do rosto e testa',
    zone: 'cheekJaw',
  },
  {
    step: 6,
    title: 'Crânio Multi-Plano',
    subtitle: 'Têmporas planas, parietal e occipital esculpidos (zero balão)',
    zone: 'cranium',
  },
  {
    step: 7,
    title: 'Orelhas Soldadas',
    subtitle: 'Extrusão manifold das orelhas diretamente na junção têmpora-maxilar',
    zone: 'ear',
  },
  {
    step: 8,
    title: 'Pescoço Esbelto',
    subtitle: 'Base do crânio até o pescoço anatômico (pronto para soldar o tronco)',
    zone: 'neck',
  },
  {
    step: 9,
    title: 'Clavículas & Ombros',
    subtitle: 'Fúrcula esternal, clavículas, trapézio e deltóide com encaixe do braço',
    zone: 'shoulder',
  },
  {
    step: 10,
    title: 'Tórax & Busto Concêntrico',
    subtitle: 'Loops anatômicos em gota ao redor do busto + vale esternal (zero buraco)',
    zone: 'chest',
  },
  {
    step: 11,
    title: 'Costas & Escápulas',
    subtitle: 'Planos escapulares, sulco vertebral em X=0 e curvatura dorsal em S',
    zone: 'back',
  },
  {
    step: 12,
    title: 'Cintura & Crista Ilíaca',
    subtitle: 'Costelas, cintura feminina afinada em ampulheta e transição pélvica',
    zone: 'waist',
  },
  {
    step: 13,
    title: 'Quadril, Glúteos & Pelve',
    subtitle: 'Curva trocantérica, glúteos com sulco mediano e bifurcação limpa das pernas',
    zone: 'pelvis',
  },
  {
    step: 14,
    title: 'Coxas & Joelhos',
    subtitle: 'Quadríceps, afunilamento medial, patela esculpida e dobra poplítea',
    zone: 'thigh',
  },
  {
    step: 15,
    title: 'Panturrilhas & Tornozelos',
    subtitle: 'Curvatura assimétrica da panturrilha, canela, tendão de Aquiles e maléolos',
    zone: 'calf',
  },
  {
    step: 16,
    title: 'Pés Anatômicos & 5 Dedos',
    subtitle: 'Peito do pé, arco plantar, calcanhar e 5 dedos individuais no chão',
    zone: 'foot',
  },
  {
    step: 17,
    title: 'Ombro, Escápula & Braço',
    subtitle: 'Anéis concêntricos 6→10 no deltóide/axila/escápula + bíceps e tríceps',
    zone: 'upperArm',
  },
  {
    step: 18,
    title: 'Cotovelo Articulado (3 Anéis)',
    subtitle: 'Olécrano posterior expandido e fossa cubital côncava para dobrar até 110°',
    zone: 'elbow',
  },
  {
    step: 19,
    title: 'Antebraço & Pulso Oval',
    subtitle: 'Curva do braquiorradial, afunilamento pronador e estiloide ulnar',
    zone: 'forearm',
  },
  {
    step: 20,
    title: 'Mãos 5 Dedos & Pose Dupla',
    subtitle: 'Palma arqueada, polegar oponível, 4 dedos com 3 falanges (1 lado + 1 alto)',
    zone: 'hand',
  },
];

export interface ProceduralHeadAudit {
  step: number;
  halfVerts: number;
  fullVerts: number;
  fullTris: number;
  nonManifoldEdges: number;
  openBoundaryEdges: number;
  inconsistentWinding: number;
  symVerts: number;
  width: number;
  height: number;
  depth: number;
}

export interface ProceduralHeadGuidePolyline {
  name: string;
  zone: HeadZone;
  points: Array<[number, number, number]>;
  closed: boolean;
}

export interface ProceduralHeadLandmarks {
  /** 8 eyelid rim vertices on +X (0=inner, 1..3=lower, 4=outer, 5..7=upper) */
  eyeInnerL: Array<[number, number, number]>;
  /** 8 outer orbital rim vertices on +X */
  eyeOuterL: Array<[number, number, number]>;
  /** Upper lip half-arc: [midline, side, corner] */
  mouthUpperL: Array<[number, number, number]>;
  /** Recessed mouth smile seam half-arc: [midline, side, corner] */
  mouthSeamL: Array<[number, number, number]>;
  /** Lower lip half-arc: [midline, side, corner] */
  mouthLowerL: Array<[number, number, number]>;
  /** Soft anime cheek blush center on +X */
  cheekBlushL: [number, number, number];
  /** Nose tip & subnasale shadow anchor */
  noseTip: [number, number, number];
  subnasale: [number, number, number];
}

export interface ProceduralHeadResult {
  verts: Vertex3D[];
  tris: Array<[number, number, number]>;
  triZones: HeadZone[];
  guides: ProceduralHeadGuidePolyline[];
  audit: ProceduralHeadAudit;
  eyeCenterL: [number, number, number];
  eyeRadiusXY: [number, number];
  noseTip: [number, number, number];
  mouthCenter: [number, number, number];
  chinTip: [number, number, number];
  landmarks: ProceduralHeadLandmarks;
  rawMesh: RawMesh;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

class HalfHeadBuilder {
  verts: Vertex3D[] = [];
  tris: Array<[number, number, number]> = [];
  triZones: HeadZone[] = [];
  protectedVerts = new Set<number>();

  addV(x: number, y: number, z: number, sym = false, protect = false): number {
    const isSym = sym || Math.abs(x) < 0.03;
    const idx = this.verts.length;
    this.verts.push({ x: isSym ? 0 : Math.max(0.05, x), y, z, sym: isSym });
    if (protect) this.protectedVerts.add(idx);
    return idx;
  }

  addTri(a: number, b: number, c: number, zone: HeadZone): void {
    if (a === b || b === c || c === a) return;
    this.tris.push([a, b, c]);
    this.triZones.push(zone);
  }

  /**
   * Emits a quad split into 2 diagonal triangles forming a Diagonal Losango.
   * Winding (a, b, c, d) CCW when viewed from outside.
   */
  addQuad(a: number, b: number, c: number, d: number, zone: HeadZone, flip = false): void {
    if (!flip) {
      this.addTri(a, b, c, zone);
      this.addTri(a, c, d, zone);
    } else {
      this.addTri(a, b, d, zone);
      this.addTri(b, c, d, zone);
    }
  }

  /**
   * Connects two open strips of equal length N with alternating diagonal losangos.
   * Winding: (s0[i], s0[i+1], s1[i+1], s1[i]) CCW from outside.
   */
  bridgeStrips(s0: number[], s1: number[], zone: HeadZone, flipBase = 0, reverse = false): void {
    const n = Math.min(s0.length, s1.length);
    for (let i = 0; i < n - 1; i++) {
      const flip = ((i + flipBase) & 1) === 1;
      if (!reverse) {
        this.addQuad(s0[i], s0[i + 1], s1[i + 1], s1[i], zone, flip);
      } else {
        this.addQuad(s0[i + 1], s0[i], s1[i], s1[i + 1], zone, flip);
      }
    }
  }

  /**
   * Connects two closed loops of length N with alternating diagonal losangos.
   */
  bridgeLoops(l0: number[], l1: number[], zone: HeadZone, flipBase = 0, reverse = false): void {
    const n = l0.length;
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      const flip = ((i + flipBase) & 1) === 1;
      if (!reverse) {
        this.addQuad(l0[i], l0[ni], l1[ni], l1[i], zone, flip);
      } else {
        this.addQuad(l0[ni], l0[i], l1[i], l1[ni], zone, flip);
      }
    }
  }

  /**
   * Feature-preserving tangential relaxation on non-protected vertices.
   * Slides vertices ONLY along their local tangent plane so silhouette volume &
   * facial landmarks stay sharp while losango aspect ratios become ultra-clean.
   */
  tangentialRelax(iterations: number, lambda: number): void {
    if (iterations <= 0 || lambda <= 1e-4) return;
    const V = this.verts.length;
    const adj: number[][] = Array.from({ length: V }, () => []);
    const adjSet = Array.from({ length: V }, () => new Set<number>());

    // Track boundary edges of the half-mesh (other than X=0 symmetry) so partial steps don't shrink
    const edgeCount = new Map<string, number>();
    for (let fi = 0; fi < this.tris.length; fi++) {
      const [a, b, c] = this.tris[fi];
      const pairs: Array<[number, number]> = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [u, v] of pairs) {
        if (!adjSet[u].has(v)) {
          adjSet[u].add(v);
          adj[u].push(v);
        }
        if (!adjSet[v].has(u)) {
          adjSet[v].add(u);
          adj[v].push(u);
        }
        const k = u < v ? `${u}_${v}` : `${v}_${u}`;
        edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      }
    }

    const boundaryV = new Uint8Array(V);
    for (const [k, cnt] of edgeCount.entries()) {
      if (cnt === 1) {
        const sep = k.indexOf('_');
        const u = Number(k.slice(0, sep));
        const v = Number(k.slice(sep + 1));
        if (!(this.verts[u].sym && this.verts[v].sym)) {
          boundaryV[u] = 1;
          boundaryV[v] = 1;
        }
      }
    }

    const nx = new Float64Array(V);
    const ny = new Float64Array(V);
    const nz = new Float64Array(V);
    const dx = new Float64Array(V);
    const dy = new Float64Array(V);
    const dz = new Float64Array(V);

    for (let iter = 0; iter < iterations; iter++) {
      nx.fill(0);
      ny.fill(0);
      nz.fill(0);
      for (let fi = 0; fi < this.tris.length; fi++) {
        const [a, b, c] = this.tris[fi];
        const va = this.verts[a];
        const vb = this.verts[b];
        const vc = this.verts[c];
        const e1x = vb.x - va.x;
        const e1y = vb.y - va.y;
        const e1z = vb.z - va.z;
        const e2x = vc.x - va.x;
        const e2y = vc.y - va.y;
        const e2z = vc.z - va.z;
        const fnx = e1y * e2z - e1z * e2y;
        const fny = e1z * e2x - e1x * e2z;
        const fnz = e1x * e2y - e1y * e2x;
        nx[a] += fnx;
        ny[a] += fny;
        nz[a] += fnz;
        nx[b] += fnx;
        ny[b] += fny;
        nz[b] += fnz;
        nx[c] += fnx;
        ny[c] += fny;
        nz[c] += fnz;
      }

      for (let i = 0; i < V; i++) {
        if (this.protectedVerts.has(i) || boundaryV[i] || adj[i].length < 3) {
          dx[i] = 0;
          dy[i] = 0;
          dz[i] = 0;
          continue;
        }
        const v = this.verts[i];
        const nbrs = adj[i];
        let ax = 0;
        let ay = 0;
        let az = 0;
        for (let k = 0; k < nbrs.length; k++) {
          const nb = this.verts[nbrs[k]];
          ax += nb.x;
          ay += nb.y;
          az += nb.z;
        }
        const inv = 1 / nbrs.length;
        const lx = ax * inv - v.x;
        const ly = ay * inv - v.y;
        const lz = az * inv - v.z;

        const nl = Math.hypot(nx[i], ny[i], nz[i]) || 1;
        const unx = nx[i] / nl;
        const uny = ny[i] / nl;
        const unz = nz[i] / nl;
        const dot = lx * unx + ly * uny + lz * unz;

        // Tangent projection: keeps silhouette volume intact!
        dx[i] = (lx - dot * unx) * lambda;
        dy[i] = (ly - dot * uny) * lambda;
        dz[i] = (lz - dot * unz) * lambda;
      }

      for (let i = 0; i < V; i++) {
        const v = this.verts[i];
        if (v.sym) {
          v.x = 0;
          v.y += dy[i] * 0.5;
          v.z += dz[i] * 0.5;
        } else {
          v.x = Math.max(0.05, v.x + dx[i]);
          v.y += dy[i];
          v.z += dz[i];
        }
      }
    }
  }

  /**
   * Mirrors the half-head across X = 0 with reversed winding on -X and computes real topology audit.
   */
  mirrorAndAudit(step: number): {
    verts: Vertex3D[];
    tris: Array<[number, number, number]>;
    triZones: HeadZone[];
    remap: Int32Array;
    mirrorMap: Int32Array;
    audit: ProceduralHeadAudit;
  } {
    const used = new Uint8Array(this.verts.length);
    for (let i = 0; i < this.tris.length; i++) {
      const [a, b, c] = this.tris[i];
      used[a] = 1;
      used[b] = 1;
      used[c] = 1;
    }

    const remap = new Int32Array(this.verts.length).fill(-1);
    const compactHalf: Vertex3D[] = [];
    for (let i = 0; i < this.verts.length; i++) {
      if (!used[i]) continue;
      remap[i] = compactHalf.length;
      compactHalf.push({ ...this.verts[i] });
    }

    const halfCount = compactHalf.length;
    const outVerts: Vertex3D[] = compactHalf.map((v) => ({ ...v }));
    const mirrorMap = new Int32Array(halfCount);
    let symVerts = 0;

    for (let i = 0; i < halfCount; i++) {
      if (outVerts[i].sym) {
        mirrorMap[i] = i;
        symVerts++;
      } else {
        mirrorMap[i] = outVerts.length;
        outVerts.push({
          x: -outVerts[i].x,
          y: outVerts[i].y,
          z: outVerts[i].z,
          sym: false,
        });
      }
    }

    const outTris: Array<[number, number, number]> = [];
    const outZones: HeadZone[] = [];

    for (let i = 0; i < this.tris.length; i++) {
      const a = remap[this.tris[i][0]];
      const b = remap[this.tris[i][1]];
      const c = remap[this.tris[i][2]];
      const z = this.triZones[i];
      if (a < 0 || b < 0 || c < 0 || a === b || b === c || c === a) continue;
      outTris.push([a, b, c]);
      outZones.push(z);
      const ma = mirrorMap[a];
      const mb = mirrorMap[b];
      const mc = mirrorMap[c];
      if (ma !== mb && mb !== mc && mc !== ma) {
        outTris.push([mc, mb, ma]);
        outZones.push(z);
      }
    }

    // Real topological edge audit
    const undirected = new Map<string, number>();
    const directed = new Map<string, number>();
    for (let i = 0; i < outTris.length; i++) {
      const [a, b, c] = outTris[i];
      const edges: Array<[number, number]> = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [u, v] of edges) {
        const uk = u < v ? `${u}_${v}` : `${v}_${u}`;
        undirected.set(uk, (undirected.get(uk) || 0) + 1);
        const dk = `${u}>${v}`;
        directed.set(dk, (directed.get(dk) || 0) + 1);
      }
    }

    let nonManifoldEdges = 0;
    let openBoundaryEdges = 0;
    let inconsistentWinding = 0;
    for (const cnt of undirected.values()) {
      if (cnt > 2) nonManifoldEdges++;
      else if (cnt === 1) openBoundaryEdges++;
    }
    for (const cnt of directed.values()) {
      if (cnt > 1) inconsistentWinding++;
    }

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < outVerts.length; i++) {
      const v = outVerts[i];
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }

    return {
      verts: outVerts,
      tris: outTris,
      triZones: outZones,
      remap,
      mirrorMap,
      audit: {
        step,
        halfVerts: halfCount,
        fullVerts: outVerts.length,
        fullTris: outTris.length,
        nonManifoldEdges,
        openBoundaryEdges,
        inconsistentWinding,
        symVerts,
        width: Number.isFinite(maxX - minX) ? Number((maxX - minX).toFixed(1)) : 0,
        height: Number.isFinite(maxY - minY) ? Number((maxY - minY).toFixed(1)) : 0,
        depth: Number.isFinite(maxZ - minZ) ? Number((maxZ - minZ).toFixed(1)) : 0,
      },
    };
  }
}

/**
 * Builds the stylized Astral-inspired anatomical head + torso + hips & legs + arms & 5-finger hands 100% from scratch.
 * Supports `maxStep` in 1..20 so the user can inspect every single loop as it is constructed.
 */
export function buildProceduralHead(
  paramsInput: Partial<ProceduralHeadParams> = {},
  maxStep = 20
): ProceduralHeadResult {
  const p: ProceduralHeadParams = { ...DEFAULT_HEAD_PARAMS, ...paramsInput };
  const step = clamp(Math.round(maxStep), 1, 20);
  const b = new HalfHeadBuilder();
  const guides: ProceduralHeadGuidePolyline[] = [];

  // Derived sculpting offsets from live parameters
  const chinV = (p.chinSharpness - 0.5) * 4.2; // sharper V-chin pulls lower jaw in & tips chin into crisp V
  const chinYOff = p.chinLength * 3.2;
  const cheekW = (p.cheekWidth - 0.5) * 4.8;
  const eyeScale = lerp(0.84, 1.18, p.eyeSize);
  const eyeRecess = lerp(1.8, 4.4, p.eyeDepth);
  const eyeTiltY = p.eyeTilt * 2.2;
  const noseZ = lerp(-1.4, 2.0, p.noseProjection);
  const templeIn = (p.templeFlatness - 0.5) * 3.0;

  // =========================================================================
  // STEP 1: SAGITTAL PROFILE SPINE (X = 0) & MANDIBULAR V-CHIN CONTOUR
  // =========================================================================
  // Sculpted directly from Maga Astral front + graceful anime side profile proportions:
  // smooth curved forehead/cranium, soft brow, petite delicate nose, dainty mouth, crisp V-chin.
  const vCrownFront = b.addV(0, 37.6, 14.0, true, true);
  const vForeheadTop = b.addV(0, 29.6, 24.8, true, true);
  const vForeheadMid = b.addV(0, 19.6, 27.9, true, false);
  const vGlabella = b.addV(0, 10.6, 27.9, true, true);
  const vNoseRoot = b.addV(0, 3.8, 26.9, true, true); // soft gentle bridge dip!
  const vNoseBridge = b.addV(0, -3.2, 28.1 + noseZ * 0.42, true, true);
  const vNoseTip = b.addV(0, -9.4, 30.8 + noseZ * 0.85, true, true); // petite upturned anime tip
  const vSubnasale = b.addV(0, -12.6, 27.6 + noseZ * 0.2, true, true);

  const vPhiltrum = b.addV(0, -14.8, 27.2, true, true);
  const vLipUp = b.addV(0, -16.6, 28.0, true, true);
  const vMouthSeam = b.addV(0, -17.8, 26.8, true, true);
  const vLipLo = b.addV(0, -19.5, 27.7, true, true);
  const vMento = b.addV(0, -23.6 + chinYOff * 0.35, 25.4, true, true);
  const vChinTip = b.addV(0, -32.0 + chinYOff, 24.6 + chinV * 0.45, true, true); // crisp petite V-chin!
  const vSubChin = b.addV(0, -31.4 + chinYOff * 0.8, 15.2, true, true);
  const vThroatTop = b.addV(0, -32.2 + chinYOff * 0.5, 4.6, true, true);

  // Midline guide polyline (visible in Step 1..8)
  const profileMidIds = [
    vCrownFront,
    vForeheadTop,
    vForeheadMid,
    vGlabella,
    vNoseRoot,
    vNoseBridge,
    vNoseTip,
    vSubnasale,
    vPhiltrum,
    vLipUp,
    vMouthSeam,
    vLipLo,
    vMento,
    vChinTip,
    vSubChin,
    vThroatTop,
  ];
  guides.push({
    name: 'Perfil Sagital (X=0)',
    zone: 'profile',
    closed: false,
    points: profileMidIds.map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });

  // Outer facial rim (forehead -> sculpted flat temple -> fuller anime cheek -> graceful V-chin!)
  const rim0 = vForeheadTop; // (0, 29.6, 24.8)
  const rim1 = b.addV(11.8, 27.6, 22.4, false, false);
  const rim2 = b.addV(21.2, 21.8, 16.0, false, false);
  const rim3 = b.addV(26.6 - templeIn * 0.45, 11.8, 8.2, false, true); // Temporal plane break!
  const rim4 = b.addV(27.6 - templeIn * 0.3 + cheekW * 0.3, -1.8, 4.8, false, true); // Zygomatic arch
  const rim5 = b.addV(26.4 + cheekW * 0.65, -12.0, 5.6, false, false); // Fuller soft anime lower cheek!
  const rim6 = b.addV(21.2 + cheekW * 0.5 - chinV * 0.3, -19.6 + chinYOff * 0.25, 7.6, false, true); // Soft anime jaw curve
  const rim7 = b.addV(12.8 + cheekW * 0.2 - chinV * 0.55, -25.8 + chinYOff * 0.6, 15.0, false, true); // Crisp V-mandible taper
  const rim8 = b.addV(4.6 - chinV * 0.45, -30.2 + chinYOff * 0.88, 21.2, false, true); // Delicate V-chin point!
  const rim9 = vChinTip;

  const jawGuideIds = [rim3, rim4, rim5, rim6, rim7, rim8, rim9];
  guides.push({
    name: 'Maxilar & Queixo em V',
    zone: 'cheekJaw',
    closed: false,
    points: jawGuideIds.map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });

  // If stopping at Step 1, emit a clean architectural silhouette ribbon so the 3D viewport shows
  // the sagittal profile & jawline strip clearly before adding the eyes!
  if (step === 1) {
    const ribbonProfile = profileMidIds.map((id) => {
      const vt = b.verts[id];
      return b.addV(2.4, vt.y, vt.z - 0.8);
    });
    b.bridgeStrips(profileMidIds, ribbonProfile, 'profile', 0, false);

    const jawInner = jawGuideIds.map((id) => {
      const vt = b.verts[id];
      return b.addV(Math.max(0.4, vt.x - 2.6), vt.y + 1.2, vt.z + 1.8);
    });
    b.bridgeStrips(jawInner, jawGuideIds, 'cheekJaw', 0, false);
  }

  // =========================================================================
  // STEP 2: CONCENTRIC 3D CONCAVE ORBITAL EYE CAVITIES (LARGE ALMOND ANIME EYES!)
  // =========================================================================
  // Maga Astral eyes: wide-set, generous expressive almond-oval, flatter lower lid, high upper arch
  const eyeCx = 14.3 + cheekW * 0.16;
  const eyeCy = -3.1;
  const eyeRx = 7.4 * eyeScale;
  const eyeRy = 6.0 * eyeScale;

  // 8-vertex stylized anime almond eyelid opening loop (CCW looking from +Z):
  // 0: inner canthus, 1: lower-inner, 2: lower-mid, 3: lower-outer,
  // 4: outer canthus, 5: upper-outer, 6: upper-mid arch, 7: upper-inner
  const eyeInnerDefs: Array<[number, number, number]> = [
    [eyeCx - eyeRx * 1.00, eyeCy - 1.0 - eyeTiltY * 0.2, 24.8], // 0: inner canthus
    [eyeCx - eyeRx * 0.54, eyeCy - eyeRy * 0.72, 24.6], // 1: lower-inner (flatter anime lower lid!)
    [eyeCx + eyeRx * 0.06, eyeCy - eyeRy * 0.78, 24.2], // 2: lower-mid
    [eyeCx + eyeRx * 0.64, eyeCy - eyeRy * 0.62 + eyeTiltY * 0.35, 22.4], // 3: lower-outer
    [eyeCx + eyeRx * 1.00, eyeCy - 0.1 + eyeTiltY * 0.75, 19.6], // 4: outer canthus
    [eyeCx + eyeRx * 0.64, eyeCy + eyeRy * 0.90 + eyeTiltY * 0.55, 22.3], // 5: upper-outer arch
    [eyeCx + eyeRx * 0.02, eyeCy + eyeRy * 1.12 + eyeTiltY * 0.15, 24.7], // 6: upper-mid lash peak
    [eyeCx - eyeRx * 0.60, eyeCy + eyeRy * 0.78, 25.2], // 7: upper-inner
  ];

  // Outer orbital rim loop (8 vertices framing brow ridge, temple, soft anime cheek apple, nasal bridge)
  const eyeOuterDefs: Array<[number, number, number]> = [
    [3.8, -3.4, 26.8 + noseZ * 0.22], // 0: nose-side inner orbit
    [7.6, -11.2, 26.4], // 1: tear-trough / upper cheek
    [14.8 + cheekW * 0.32, -13.6, 25.4], // 2: fuller front apple of cheek (Maga Astral blush zone!)
    [22.4 + cheekW * 0.48, -11.0, 19.8], // 3: soft zygomatic cheekbone shelf
    [25.5 - templeIn * 0.25 + cheekW * 0.22, -1.8 + eyeTiltY * 0.4, 14.4], // 4: lateral orbital corner
    [22.8 - templeIn * 0.2, 8.6 + eyeTiltY * 0.35, 18.8], // 5: outer supraorbital brow tail
    [14.2, 11.6, 25.0], // 6: supraorbital brow arch peak
    [5.4, 9.6, 27.1], // 7: inner brow / glabella wing
  ];

  const eyeInner = eyeInnerDefs.map(([x, y, z]) => b.addV(x, y, z, false, true));
  const eyeOuter = eyeOuterDefs.map(([x, y, z]) => b.addV(x, y, z, false, true));

  // Concave 3D eyelid thickness bevel + recessed orbital eyeball cup (softer bottom, deeper upper lid!)
  const eyeLidInner = eyeInnerDefs.map(([x, y, z], i) => {
    const lidDepthMul = i >= 5 ? 0.58 : 0.40; // upper lid casts richer stylized shadow than lower lid
    return b.addV(
      lerp(x, eyeCx, 0.13),
      lerp(y, eyeCy, 0.13),
      z - eyeRecess * lidDepthMul,
      false,
      true
    );
  });
  const eyeCupRing = eyeInnerDefs.map(([x, y, z]) =>
    b.addV(
      lerp(x, eyeCx, 0.48),
      lerp(y, eyeCy, 0.48),
      z - eyeRecess * 0.78,
      false,
      true
    )
  );
  // Subtle rounded inner eyeball cornea curve inside the concave orbital socket
  const eyeCupCenter = b.addV(eyeCx, eyeCy, 24.0 - eyeRecess * 0.56, false, true);

  guides.push({
    name: 'Anel da Pálpebra (Olho)',
    zone: 'eyeLoop',
    closed: true,
    points: eyeInner.map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });
  guides.push({
    name: 'Órbita / Sobrancelha',
    zone: 'eyeLoop',
    closed: true,
    points: eyeOuter.map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });

  if (step >= 2) {
    // Concentric outer orbital ring -> eyelid rim (CCW outward: eyeOuter -> eyeInner)
    b.bridgeLoops(eyeOuter, eyeInner, 'eyeLoop', 0, false);
    // Eyelid rim -> inner concave eyelid wall -> recessed cup
    b.bridgeLoops(eyeInner, eyeLidInner, 'eyeCavity', 1, false);
    b.bridgeLoops(eyeLidInner, eyeCupRing, 'eyeCavity', 0, false);
    // Close inner orbital bowl cleanly with 8 triangles
    for (let i = 0; i < 8; i++) {
      const ni = (i + 1) % 8;
      b.addTri(eyeCupRing[i], eyeCupRing[ni], eyeCupCenter, 'eyeCavity');
    }
  }

  // =========================================================================
  // STEP 3: SCULPTED PETITE ANIME NOSE PYRAMID (BRIDGE, TIP, ALAR WINGS)
  // =========================================================================
  const vNoseSideTop = b.addV(3.2, 3.6, 26.6, false, true);
  const vNoseAlarTop = b.addV(2.8, -8.8, 28.2 + noseZ * 0.48, false, true);
  const vNoseAlar = b.addV(3.6, -11.6, 27.1 + noseZ * 0.2, false, true);

  guides.push({
    name: 'Pirâmide Nasal',
    zone: 'nose',
    closed: false,
    points: [vGlabella, vNoseRoot, vNoseBridge, vNoseTip, vSubnasale].map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });

  if (step >= 3) {
    // Glabella & upper nasal bridge (midline X=0 -> nose side -> inner orbit)
    b.addQuad(vGlabella, vNoseRoot, vNoseSideTop, eyeOuter[7], 'nose', false);
    // Close the inner-eye bridge gap cleanly! (Fixes the slit caught in Visual Audit #1!)
    b.addTri(eyeOuter[7], vNoseSideTop, eyeOuter[0], 'nose');
    b.addQuad(vNoseRoot, vNoseBridge, eyeOuter[0], vNoseSideTop, 'nose', true);
    b.addQuad(vNoseBridge, vNoseTip, vNoseAlarTop, eyeOuter[0], 'nose', false);
    // Lateral nose wall into tear-trough / cheek
    b.addQuad(eyeOuter[0], vNoseAlarTop, vNoseAlar, eyeOuter[1], 'nose', true);
    // Petite nose tip & alar wing undercut into subnasale
    b.addQuad(vNoseTip, vSubnasale, vNoseAlar, vNoseAlarTop, 'nose', false);
  }

  // =========================================================================
  // STEP 4: CONCENTRIC ORAL LOOP (DAINTY ANIME LIPS, CUPID'S BOW, V-CHIN)
  // =========================================================================
  const smileLift = p.smile * 1.15;
  const vLipUpSide = b.addV(2.5, -16.7 + smileLift * 0.18, 27.6, false, true);
  const vMouthCorner = b.addV(5.1 + p.smile * 0.45, -17.6 + smileLift, 25.9, false, true); // sweet anime smile corner
  const vLipLoSide = b.addV(2.6, -19.3 + smileLift * 0.15, 27.3, false, true);
  const vMouthSeamSide = b.addV(2.7, -17.85 + smileLift * 0.35, 26.6, false, true);

  // Outer oral loop (philtrum wing -> soft cheek next to mouth -> lower cheek -> mento side)
  const vOralOut0 = b.addV(4.2, -14.4, 27.1, false, false);
  const vOralOut1 = b.addV(10.4 + cheekW * 0.25, -17.8, 24.0, false, false);
  const vOralOut2 = b.addV(8.6 + cheekW * 0.14 - chinV * 0.28, -23.6 + chinYOff * 0.35, 23.2, false, false);
  const vOralOut3 = b.addV(3.8 - chinV * 0.35, -24.8 + chinYOff * 0.45, 24.8, false, true);

  guides.push({
    name: 'Anel dos Lábios (Boca)',
    zone: 'mouthLoop',
    closed: false,
    points: [vLipUp, vLipUpSide, vMouthCorner, vLipLoSide, vLipLo].map((id) => {
      const vt = b.verts[id];
      return [vt.x, vt.y, vt.z];
    }),
  });

  if (step >= 4) {
    // Upper lip & philtrum
    b.addQuad(vSubnasale, vPhiltrum, vOralOut0, vNoseAlar, 'mouthLoop', false);
    b.addQuad(vPhiltrum, vLipUp, vLipUpSide, vOralOut0, 'mouthLoop', true);
    // Upper lip vermilion -> recessed mouth seam
    b.addQuad(vLipUp, vMouthSeam, vMouthSeamSide, vLipUpSide, 'mouthLoop', false);
    b.addTri(vLipUpSide, vMouthSeamSide, vMouthCorner, 'mouthLoop');
    // Lower lip vermilion
    b.addQuad(vMouthSeam, vLipLo, vLipLoSide, vMouthSeamSide, 'mouthLoop', true);
    b.addTri(vMouthSeamSide, vLipLoSide, vMouthCorner, 'mouthLoop');
    // Outer oral ring framing mouth corner & lower lip
    b.addQuad(vOralOut0, vLipUpSide, vMouthCorner, vOralOut1, 'mouthLoop', false);
    b.addQuad(vMouthCorner, vLipLoSide, vOralOut3, vOralOut2, 'mouthLoop', true);
    b.addTri(vMouthCorner, vOralOut2, vOralOut1, 'mouthLoop');
    b.addQuad(vLipLo, vMento, vOralOut3, vLipLoSide, 'mouthLoop', false);
    // Mentolabial hollow -> Pointed Astral V-Chin!
    b.addQuad(vMento, vChinTip, rim8, vOralOut3, 'mouthLoop', true);
  }

  // =========================================================================
  // STEP 5: COMPLETE FACIAL MASK (FOREHEAD, CHEEKS, ZYGOMATIC, JAWLINE)
  // =========================================================================
  const vFore1 = b.addV(6.8, 19.0, 26.8, false, false);
  const vFore2 = b.addV(16.0, 17.4, 23.0, false, false);
  const vFore3 = b.addV(23.5 - templeIn * 0.25, 14.6, 15.2, false, false);

  // Sculpted fuller anime cheek plane connecting eyeOuter[1..3] + oralOut to jaw rim5..rim7
  const vCheekMid = b.addV(17.8 + cheekW * 0.45, -18.4, 18.8, false, false);

  if (step >= 5) {
    // 1) Forehead diagonal losangos (glabella/brow -> mid forehead -> upper hairline rim)
    b.addQuad(vForeheadMid, vGlabella, eyeOuter[7], vFore1, 'cheekJaw', false);
    b.addQuad(vFore1, eyeOuter[7], eyeOuter[6], vFore2, 'cheekJaw', true);
    b.addQuad(vFore2, eyeOuter[6], eyeOuter[5], vFore3, 'cheekJaw', false);
    b.addQuad(vFore3, eyeOuter[5], eyeOuter[4], rim3, 'cheekJaw', true);

    b.addQuad(rim0, vForeheadMid, vFore1, rim1, 'cheekJaw', true);
    b.addQuad(rim1, vFore1, vFore2, rim2, 'cheekJaw', false);
    b.addQuad(rim2, vFore2, vFore3, rim3, 'cheekJaw', true);

    // 2) Lateral temple & zygomatic cheek transition (CLEAN single triangle — zero duplicate!)
    b.addTri(rim3, eyeOuter[4], rim4, 'cheekJaw');
    b.addQuad(eyeOuter[4], eyeOuter[3], rim5, rim4, 'cheekJaw', false);

    // 3) Nasolabial & soft anime cheek apple (connects nose/eyeOuter[1..3] -> oralOut & cheekMid)
    b.addQuad(vNoseAlar, vOralOut0, vOralOut1, eyeOuter[1], 'cheekJaw', true);
    b.addQuad(eyeOuter[1], vOralOut1, vCheekMid, eyeOuter[2], 'cheekJaw', false);
    b.addQuad(eyeOuter[2], vCheekMid, rim5, eyeOuter[3], 'cheekJaw', true);

    // 4) Mandibular Jawline & V-Chin Sweep (cheekMid/oralOut -> rim5..rim8)
    b.addQuad(vOralOut1, vOralOut2, rim7, vCheekMid, 'cheekJaw', false);
    b.addQuad(vCheekMid, rim7, rim6, rim5, 'cheekJaw', true);
    b.addQuad(vOralOut2, vOralOut3, rim8, rim7, 'cheekJaw', false);
  }

  // =========================================================================
  // STEP 6: MULTI-PLANE SCULPTED CRANIUM (FLAT TEMPLES, PARIETAL, OCCIPUT)
  // =========================================================================
  // Sub-jaw underside row (connects rim9=vChinTip, rim8, rim7, rim6 -> throat/neck top!)
  const vSubJaw8 = b.addV(4.6 - chinV * 0.25, -31.0 + chinYOff * 0.72, 13.8, false, false);
  const vSubJaw7 = b.addV(10.8, -28.4 + chinYOff * 0.45, 8.2, false, false);
  const vSubJaw6 = b.addV(16.0, -24.4 + chinYOff * 0.2, 1.0, false, false);

  // Cranial Arc A (passes behind hairline rim0..rim6; rows 0..6) — smooth arched dome, flat temples!
  const crA1 = b.addV(13.4, 35.8, 12.2, false, false);
  const crA2 = b.addV(23.6 - templeIn * 0.35, 28.8, 5.8, false, false);
  const crA3 = b.addV(28.2 - templeIn * 0.55, 17.0, -1.6, false, false); // Flat temporal wall!
  const crA4 = b.addV(28.0 - templeIn * 0.35, 2.4, -5.8, false, false);  // Ear-top / temporal base
  const crA5 = b.addV(24.6, -10.8, -4.8, false, false);                  // Ear-bottom / mastoid front
  const crA6 = vSubJaw6;                                                 // Under gonial angle

  // Cranial Arc B (Crown Apex -> Parietal Boss -> Behind Ear -> Mastoid)
  const crB0 = b.addV(0, 40.4, -1.8, true, true); // Balanced smooth Crown Apex!
  const crB1 = b.addV(14.4, 38.4, -3.0, false, false);
  const crB2 = b.addV(25.2 - templeIn * 0.2, 30.6, -9.0, false, false);
  const crB3 = b.addV(28.8 - templeIn * 0.3, 17.8, -15.4, false, false); // Parietal plane
  const crB4 = b.addV(26.6, 3.4, -18.4, false, false);                   // Behind ear upper
  const crB5 = b.addV(21.8, -10.4, -16.6, false, false);                 // Mastoid / behind ear lower
  const crB6 = b.addV(14.6, -22.6, -11.4, false, false);                 // Side nape

  // Cranial Arc C (Rear Parietal -> Occipital Curve -> Lower Occiput)
  const crC0 = b.addV(0, 37.2, -19.0, true, true);
  const crC1 = b.addV(12.0, 34.8, -20.4, false, false);
  const crC2 = b.addV(20.8, 27.2, -24.8, false, false);
  const crC3 = b.addV(23.0, 15.0, -28.8, false, false);
  const crC4 = b.addV(20.2, 1.8, -29.4, false, false);
  const crC5 = b.addV(15.4, -11.0, -25.4, false, false);
  const crC6 = b.addV(9.0, -23.0, -18.4, false, false);

  // Cranial Arc D (Back Sagittal Midline X = 0!)
  const crD1 = b.addV(0, 29.0, -30.2, true, false);
  const crD2 = b.addV(0, 16.8, -35.2, true, false);
  const crD3 = b.addV(0, 2.4, -35.6, true, false);   // Occipital peak
  const crD4 = b.addV(0, -11.2, -30.8, true, false); // Lower occiput tuck
  const crD5 = b.addV(0, -23.6, -21.8, true, true);  // Nape of neck (X=0)

  const arcRim = [rim0, rim1, rim2, rim3, rim4, rim5, rim6];
  const arcA = [vCrownFront, crA1, crA2, crA3, crA4, crA5, crA6];
  const arcB = [crB0, crB1, crB2, crB3, crB4, crB5, crB6];
  const arcC = [crC0, crC1, crC2, crC3, crC4, crC5, crC6];

  if (step >= 6) {
    // Sub-chin / underside of mandible (clean sculpted underside!)
    b.addQuad(vChinTip, vSubChin, vSubJaw8, rim8, 'cranium', false);
    b.addQuad(rim8, vSubJaw8, vSubJaw7, rim7, 'cranium', true);
    b.addQuad(rim7, vSubJaw7, vSubJaw6, rim6, 'cranium', false);

    // Bridge Rim -> Arc A (skip cell i=4 [rim4, rim5, crA5, crA4] ONLY when Step >= 7 welds the ear!)
    for (let i = 0; i < 6; i++) {
      if (step >= 7 && i === 4) continue;
      const flip = (i & 1) === 1;
      b.addQuad(arcRim[i], arcRim[i + 1], arcA[i + 1], arcA[i], 'cranium', flip);
    }

    // Bridge Arc A -> Arc B (reserve cell i=4 [crA4, crA5, crB5, crB4] for ear port if Step >= 7!)
    for (let i = 0; i < 6; i++) {
      if (step >= 7 && i === 4) continue;
      const flip = ((i + 1) & 1) === 1;
      b.addQuad(arcA[i], arcA[i + 1], arcB[i + 1], arcB[i], 'cranium', flip);
    }

    // Bridge Arc B -> Arc C
    b.bridgeStrips(arcB, arcC, 'cranium', 0, false);

    // Close Arc C cleanly onto Back Sagittal Midline Arc D (X = 0) — ZERO duplicates, 100% manifold!
    b.addTri(crC0, crC1, crD1, 'cranium');
    b.addQuad(crC1, crC2, crD2, crD1, 'cranium', false);
    b.addQuad(crC2, crC3, crD3, crD2, 'cranium', true);
    b.addQuad(crC3, crC4, crD4, crD3, 'cranium', false);
    b.addTri(crC4, crC5, crD4, 'cranium');
    b.addQuad(crC5, crC6, crD5, crD4, 'cranium', true);
  }

  // =========================================================================
  // STEP 7: MANIFOLD WELDED STYLIZED EARS (GRACEFUL ANIME HELIX & CONCHA)
  // =========================================================================
  if (step >= 7) {
    const earPort = [rim4, rim5, crA5, crB5, crB4, crA4];

    // Step 1: compact anatomical ear attachment root loop (tucked cleanly back behind jaw)
    const earRoot = [
      b.addV(27.0, -1.6, -2.4, false, true),  // 0: tragus top
      b.addV(25.2, -10.8, -2.8, false, true), // 1: lobe front
      b.addV(24.4, -13.6, -6.2, false, true), // 2: lobe bottom
      b.addV(24.8, -10.0, -10.8, false, true),// 3: rear lower helix base
      b.addV(26.8, 0.2, -12.0, false, true),  // 4: rear upper helix base
      b.addV(27.8, 2.0, -6.4, false, true),   // 5: top helix attachment
    ];

    // Step 2: flare gently outward into a sleek, graceful anime outer helix rim!
    const earRim = [
      b.addV(28.8, -1.4, -3.4, false, true),  // 0: tragus front lip
      b.addV(27.4, -10.8, -3.8, false, true), // 1: lobe front
      b.addV(27.8, -14.6, -7.2, false, true), // 2: soft ear lobe tip
      b.addV(30.4, -9.8, -12.8, false, true), // 3: lower outer helix
      b.addV(32.0, 0.8, -13.8, false, true),  // 4: upper outer helix curve (smooth, non-spiky!)
      b.addV(30.2, 3.8, -7.8, false, true),   // 5: top helix arch
    ];

    // Step 3: fold inward into concave concha bowl (true 3D depth)
    const earConcha = [
      b.addV(28.0, -2.4, -4.8, false, true),
      b.addV(27.2, -9.4, -5.0, false, true),
      b.addV(27.4, -11.4, -7.2, false, true),
      b.addV(28.6, -8.4, -10.2, false, true),
      b.addV(29.6, -0.4, -10.8, false, true),
      b.addV(29.0, 1.4, -7.2, false, true),
    ];
    const earBowlCenter = b.addV(26.8, -5.6, -7.2, false, true);

    b.bridgeLoops(earPort, earRoot, 'ear', 0, false);
    b.bridgeLoops(earRoot, earRim, 'ear', 1, false);
    b.bridgeLoops(earRim, earConcha, 'ear', 0, false);
    for (let i = 0; i < 6; i++) {
      const ni = (i + 1) % 6;
      b.addTri(earConcha[i], earConcha[ni], earBowlCenter, 'ear');
    }

    guides.push({
      name: 'Orelha (Hélice)',
      zone: 'ear',
      closed: true,
      points: earRim.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // =========================================================================
  // STEP 8: TAPERED ANATOMICAL NECK (AND CLOSED PEDESTAL WHEN STOPPING AT 8)
  // =========================================================================
  let nR2: number[] = [];

  if (step >= 8) {
    const skullBaseHalf = [vSubChin, vSubJaw8, vSubJaw7, vSubJaw6, crB6, crC6, crD5];

    const neckRing = (
      y: number,
      rx: number,
      rzF: number,
      rzB: number,
      zCenter: number,
      clavBump = 0,
      protect = false
    ): number[] => {
      const fracs = [0.0, 0.16, 0.34, 0.52, 0.70, 0.86, 1.0];
      return fracs.map((f, idx) => {
        const th = f * Math.PI;
        const s = Math.sin(th);
        const c = Math.cos(th);
        const x = idx === 0 || idx === 6 ? 0 : rx * s;
        let z = zCenter + (c >= 0 ? rzF : rzB) * c;
        let yAdj = y;
        if (clavBump > 0) {
          if (idx === 0) z -= clavBump * 0.65;
          if (idx === 1 || idx === 2) {
            z += clavBump * 0.9;
            yAdj += clavBump * 0.35;
          }
          if (idx === 3 || idx === 4) yAdj -= clavBump * 0.55;
        }
        return b.addV(x, yAdj, z, idx === 0 || idx === 6, protect);
      });
    };

    const nR0 = [
      vThroatTop, // (0, -32.2, 4.6)
      b.addV(5.8, -32.4, 3.0, false, false),
      b.addV(9.8, -31.8, -1.4, false, false),
      b.addV(10.6, -30.8, -7.6, false, false),
      b.addV(9.4, -29.8, -14.0, false, false),
      b.addV(5.6, -29.0, -17.8, false, false),
      b.addV(0, -28.6, -19.0, true, false),
    ];

    const nR1 = neckRing(-39.4, 10.4, 10.8, 11.6, -7.0, 0, false); // slender anime neck!
    nR2 = neckRing(-46.8, 11.8, 11.4, 12.2, -6.6, 0.4, false);

    b.bridgeStrips(skullBaseHalf, nR0, 'neck', 0, true);
    b.bridgeStrips(nR0, nR1, 'neck', 1, true);
    b.bridgeStrips(nR1, nR2, 'neck', 0, true);

    if (step === 8) {
      // Standalone closed bust pedestal when inspecting Step 8 only
      const nR3 = neckRing(-53.8, 22.2, 13.2, 15.2, -5.6, 1.6, true);
      const nR4 = neckRing(-58.6, 25.0, 14.0, 16.0, -5.0, 0.6, true);
      b.bridgeStrips(nR2, nR3, 'neck', 1, true);
      b.bridgeStrips(nR3, nR4, 'neck', 0, true);

      const vPedestalCenter = b.addV(0, -59.4, -5.0, true, true);
      for (let i = 0; i < nR4.length - 1; i++) {
        b.addTri(nR4[i + 1], nR4[i], vPedestalCenter, 'neck');
      }

      const relaxIters = Math.round(lerp(0, 6, p.remeshStrength));
      const relaxLam = lerp(0.0, 0.28, p.remeshStrength);
      b.tangentialRelax(relaxIters, relaxLam);
    }
  }

  // =========================================================================
  // STEPS 9–12: ANATOMICAL UPPER TORSO (NECK TO WAIST — ZERO OUTFIT, ZERO SLOP)
  // =========================================================================
  const shScale = lerp(0.84, 1.16, p.shoulderWidth);
  const bProj = lerp(-3.8, 4.4, p.bustSize);
  const waistScale = lerp(1.16, 0.84, p.waistSlim);

  // Shared torso landmarks declared across Steps 9..20
  let upF0 = -1, upF1 = -1, upF2 = -1;
  let vArmPit = -1;
  let upB4 = -1, upB5 = -1, upB6 = -1;
  let rib: number[] = [];
  let clvVerts: number[] = [];
  let nTrVerts: number[] = [];
  let armPort: number[] = [];
  let bustOutVerts: number[] = [];
  let scapBVerts: number[] = [];
  let midBVerts: number[] = [];

  // -------------------------------------------------------------------------
  // STEP 9: CLAVICLES, TRAPEZIUS SLOPE & SLEEK SCULPTED DELTOID SHOULDER CAP
  // -------------------------------------------------------------------------
  if (step >= 9) {
    // Graceful concave trapezius / neck-base transition ring (prevents boxy step!)
    const nTr = [
      b.addV(0, -52.2, 4.6, true, false),                       // 0: lower throat
      b.addV(7.4 * shScale, -51.8, 4.4, false, false),          // 1: SCM tendon
      b.addV(15.6 * shScale, -52.4, -0.4, false, false),        // 2: front trapezius
      b.addV(20.6 * shScale, -53.8, -6.8, false, false),        // 3: lateral trapezius curve
      b.addV(16.0 * shScale, -51.4, -14.2, false, false),       // 4: rear trapezius
      b.addV(7.8 * shScale, -50.2, -18.4, false, false),        // 5: rear neck base
      b.addV(0, -49.6, -19.6, true, false),                     // 6: nape midline
    ];
    nTrVerts = nTr;

    // Sculpted clavicle & shoulder collar ring (suprasternal notch -> collarbone -> sloping acromion -> C7)
    const clv = [
      b.addV(0, -57.4, 4.0, true, true),                        // 0: suprasternal notch hollow!
      b.addV(12.0 * shScale, -56.0, 6.8, false, true),          // 1: crisp delicate clavicle ridge
      b.addV(26.4 * shScale, -58.8, 2.2, false, true),          // 2: lateral anterior shoulder
      b.addV(34.6 * shScale, -61.8, -6.0, false, true),         // 3: dainty sloping feminine acromion
      b.addV(25.8 * shScale, -57.2, -14.8, false, true),        // 4: posterior shoulder / scapular spine
      b.addV(12.2 * shScale, -53.8, -20.2, false, false),       // 5: upper trapezius back
      b.addV(0, -52.6, -21.2, true, true),                      // 6: C7 vertebra midline
    ];
    clvVerts = clv;

    b.bridgeStrips(nR2, nTr, 'shoulder', 1, true);
    b.bridgeStrips(nTr, clv, 'shoulder', 0, true);

    // Upper chest & upper back framing vertices that complete the 6-vert anatomical armPort
    upF0 = b.addV(0, -69.2, 10.6, true, true);
    upF1 = b.addV(13.4 * shScale, -68.8, 12.6 + bProj * 0.24, false, false);
    upF2 = b.addV(27.8 * shScale, -73.4, 4.8, false, true);
    vArmPit = b.addV(28.4 * shScale, -86.2, -5.8, false, true);
    upB4 = b.addV(27.8 * shScale, -73.2, -15.4, false, true);
    upB5 = b.addV(14.2 * shScale, -68.4, -23.4, false, false);
    upB6 = b.addV(0, -67.8, -23.4, true, false);

    // Bridge front clavicle -> upper pectoral & back collar -> upper scapulae
    b.bridgeStrips([clv[0], clv[1], clv[2]], [upF0, upF1, upF2], 'shoulder', 1, true);
    b.bridgeStrips([clv[4], clv[5], clv[6]], [upB4, upB5, upB6], 'shoulder', 0, true);

    // 6-vertex anatomical armPort loop (CCW looking from +X — extruded into 10-vert shoulder & arm in Step 17!)
    armPort = [clv[2], upF2, vArmPit, upB4, clv[4], clv[3]];

    // Mannequin deltoid cap ONLY for Steps 9..16 (when Step >= 17, armPort connects directly to 10-vert arm!)
    if (step < 17) {
      const deltoidRim = [
        b.addV(32.2 * shScale, -65.4, 2.4, false, false),         // 0: anterior deltoid
        b.addV(31.4 * shScale, -75.6, 3.0, false, false),         // 1: lower-front deltoid
        b.addV(29.8 * shScale, -84.0, -5.6, false, false),        // 2: smooth axillary floor
        b.addV(31.0 * shScale, -75.4, -14.2, false, false),       // 3: lower-rear deltoid
        b.addV(31.8 * shScale, -64.8, -13.6, false, false),       // 4: posterior deltoid
        b.addV(35.8 * shScale, -64.8, -5.8, false, true),         // 5: graceful sloping lateral acromion
      ];
      const deltoidCap = [
        b.addV(34.6 * shScale, -69.8, -0.8, false, false),
        b.addV(33.6 * shScale, -77.0, -0.4, false, false),
        b.addV(32.0 * shScale, -82.0, -5.8, false, false),
        b.addV(33.2 * shScale, -76.8, -11.0, false, false),
        b.addV(34.2 * shScale, -69.6, -10.6, false, false),
        b.addV(36.4 * shScale, -69.4, -5.8, false, true),
      ];
      const vDeltoidCenter = b.addV(35.8 * shScale, -74.8, -5.8, false, true);

      b.bridgeLoops(armPort, deltoidRim, 'shoulder', 0, false);
      b.bridgeLoops(deltoidRim, deltoidCap, 'shoulder', 1, false);
      for (let i = 0; i < 6; i++) {
        const ni = (i + 1) % 6;
        b.addTri(deltoidCap[i], deltoidCap[ni], vDeltoidCenter, 'shoulder');
      }
    }

    guides.push({
      name: 'Clavículas & Ombros',
      zone: 'shoulder',
      closed: false,
      points: [clv[0], clv[1], clv[2], clv[3], clv[4], clv[5], clv[6]].map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 10: CONCENTRIC TEARDROP BUST & ANTERIOR RIBCAGE (ZERO HOLE / ZERO BALLOON)
  // -------------------------------------------------------------------------
  if (step >= 10) {
    // Recessed sternum cleavage midline (X = 0) — natural separation, zero uniboob!
    const vSternumMid = b.addV(0, -82.4, 13.4, true, true);
    const vSternumLow = b.addV(0, -96.5, 13.8, true, true);

    // Complete 7-vertex anatomical ribcage ring (Y ≈ -108 — taut feminine ribcage right under bust!)
    rib = [
      b.addV(0, -108.5, 12.6, true, false),                     // 0: solar plexus midline
      b.addV(12.2 * shScale, -109.2, 12.6, false, false),       // 1: medial underbust rib
      b.addV(22.0 * shScale, -108.6, 6.8, false, false),        // 2: lateral underbust rib
      b.addV(26.8 * shScale, -108.0, -5.4, false, false),       // 3: lateral rib wall
      b.addV(22.2 * shScale, -108.4, -15.4, false, false),      // 4: posterolateral rib
      b.addV(11.6 * shScale, -108.8, -21.2, false, false),      // 5: lower-back paraspinal
      b.addV(0, -109.0, -19.2, true, true),                     // 6: lower thoracic spine furrow
    ];

    // 8-vertex Concentric Bust Outer Loop (CCW looking from +Z — softer closer natural teardrop!)
    const bustOut = [
      b.addV(3.2, -87.4, 16.8 + bProj * 0.28, false, true),                     // 0: inner cleavage border
      b.addV(5.2, -99.6, 17.4 + bProj * 0.30, false, true),                     // 1: inner-lower crease
      b.addV(14.8 * shScale, -104.2 - bProj * 0.22, 18.0 + bProj * 0.36, false, true), // 2: crisp underbust floor
      b.addV(24.2 * shScale, -99.8 - bProj * 0.14, 12.0 + bProj * 0.30, false, true),  // 3: outer-lower curve
      b.addV(27.2 * shScale, -89.6, 7.2 + bProj * 0.26, false, false),          // 4: lateral bust border
      b.addV(24.4 * shScale, -78.4, 10.8 + bProj * 0.24, false, false),         // 5: upper-outer pectoral sweep
      b.addV(14.6 * shScale, -75.6, 15.2 + bProj * 0.28, false, false),         // 6: smooth upper teardrop slope
      b.addV(5.2, -78.2, 15.0 + bProj * 0.24, false, false),                    // 7: upper-inner slope
    ];

    // 8-vertex Concentric Bust Mid Loop (soft round lower fullness + smooth upper slope!)
    const bustMid = [
      b.addV(7.4, -89.6, 22.0 + bProj * 0.68, false, false),                    // 0: inner-mid fullness
      b.addV(9.2, -97.6, 23.0 + bProj * 0.76, false, false),                    // 1: inner-lower fullness
      b.addV(15.2 * shScale, -100.4 - bProj * 0.18, 23.8 + bProj * 0.84, false, false), // 2: lower teardrop swell
      b.addV(21.6 * shScale, -97.4 - bProj * 0.12, 20.4 + bProj * 0.72, false, false),  // 3: outer-lower swell
      b.addV(23.4 * shScale, -90.4, 17.8 + bProj * 0.65, false, false),         // 4: outer-mid
      b.addV(21.0 * shScale, -83.4, 18.2 + bProj * 0.58, false, false),         // 5: outer-upper slope
      b.addV(14.8 * shScale, -82.0, 20.8 + bProj * 0.62, false, false),         // 6: gentle upper slope
      b.addV(9.2, -84.0, 20.8 + bProj * 0.60, false, false),                    // 7: inner-upper
    ];

    // 4-vertex Inner Diamond Cap (ZERO 8-valence pole, soft rounded apex!)
    const bustIn = [
      b.addV(11.6 * shScale, -92.8, 25.0 + bProj * 0.96, false, true),          // 0: inner
      b.addV(15.4 * shScale, -96.4 - bProj * 0.10, 25.6 + bProj * 1.00, false, true), // 1: lower apex
      b.addV(19.0 * shScale, -92.6, 23.6 + bProj * 0.94, false, true),          // 2: outer
      b.addV(15.2 * shScale, -88.4, 24.8 + bProj * 0.92, false, true),          // 3: upper
    ];

    // Frame bustOut[0..7] 1-to-1 with upper chest, sternum, underbust ribcage & armpit (100% manifold!)
    b.addQuad(upF1, upF0, bustOut[7], bustOut[6], 'chest', false);
    b.addQuad(upF0, vSternumMid, bustOut[0], bustOut[7], 'chest', true);
    b.addQuad(vSternumMid, vSternumLow, bustOut[1], bustOut[0], 'chest', false);
    b.addTri(vSternumLow, rib[0], bustOut[1], 'chest');
    b.addQuad(rib[0], rib[1], bustOut[2], bustOut[1], 'chest', true);
    b.addQuad(rib[1], rib[2], bustOut[3], bustOut[2], 'chest', false);
    b.addQuad(rib[2], rib[3], bustOut[4], bustOut[3], 'chest', true);
    b.addQuad(rib[3], vArmPit, bustOut[5], bustOut[4], 'chest', false);
    b.addTri(vArmPit, upF2, bustOut[5], 'chest');
    b.addQuad(upF2, upF1, bustOut[6], bustOut[5], 'chest', true);

    // Bridge concentric bust loops cleanly to the 4-vert inner losango cap
    b.bridgeLoops(bustOut, bustMid, 'chest', 0, false);
    for (let q = 0; q < 4; q++) {
      const mA = bustMid[q * 2];
      const mM = bustMid[q * 2 + 1];
      const mB = bustMid[(q * 2 + 2) % 8];
      const iA = bustIn[q];
      const iB = bustIn[(q + 1) % 4];
      b.addTri(mA, mM, iA, 'chest');
      b.addTri(mM, mB, iB, 'chest');
      b.addTri(mM, iB, iA, 'chest');
    }
    b.addQuad(bustIn[0], bustIn[1], bustIn[2], bustIn[3], 'chest', false);

    bustOutVerts = bustOut;

    guides.push({
      name: 'Loop Concêntrico do Busto',
      zone: 'chest',
      closed: true,
      points: bustOut.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 11: POSTERIOR THORAX, SCAPULAR PLANES & SPINAL FURROW (DORSAL S-CURVE)
  // -------------------------------------------------------------------------
  if (step >= 11) {
    // Dedicated intermediate scapular ridge / teres-latissimus contour row for clean overhead arm glide!
    const scapB0 = b.addV(27.6 * shScale, -82.8, -14.8, false, false); // lateral scapula / posterior axilla fold
    const scapB1 = b.addV(14.6 * shScale, -80.4, -25.8, false, false); // sculpted scapular spine & infraspinatus
    const scapB2 = b.addV(0, -79.8, -24.2, true, true);                // mid-upper thoracic spine furrow
    scapBVerts = [scapB0, scapB1, scapB2];

    // Lower scapular angle & latissimus dorsi contour (rich dorsal thoracic curve + spinal furrow at X = 0!)
    const midB0 = b.addV(26.0 * shScale, -95.2, -15.2, false, false);  // latissimus rear-lateral
    const midB1 = b.addV(13.6 * shScale, -93.4, -24.8, false, false);  // inferior scapular angle
    const midB2 = b.addV(0, -92.8, -23.2, true, true);                 // lower-mid thoracic spine furrow
    midBVerts = [midB0, midB1, midB2];

    // Lateral-rear corner welding armPort, scapula fold, lateral rib wall (Step 10), and latissimus (0 T-junctions!)
    b.addTri(upB4, vArmPit, scapB0, 'back');
    b.addTri(scapB0, vArmPit, midB0, 'back');
    b.addTri(vArmPit, rib[3], midB0, 'back');
    b.addTri(midB0, rib[3], rib[4], 'back');

    // Upper, mid-scapular, and lower dorsal losangos
    b.bridgeStrips([upB4, upB5, upB6], [scapB0, scapB1, scapB2], 'back', 1, true);
    b.bridgeStrips([scapB0, scapB1, scapB2], [midB0, midB1, midB2], 'back', 0, true);
    b.bridgeStrips([midB0, midB1, midB2], [rib[4], rib[5], rib[6]], 'back', 1, true);

    guides.push({
      name: 'Coluna Dorsal & Escápula (Curva S)',
      zone: 'back',
      closed: false,
      points: [upB6, scapB2, midB2, rib[6]].map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 12: RIBCAGE TAPER, CURVED HOURGLASS WAIST & 7->11 DIAMOND REFINEMENT
  // -------------------------------------------------------------------------
  // Coupled organic proportions so sliders ALWAYS preserve a smooth violin/S-curve (zero ledges!)
  const hipScale = lerp(0.88, 1.15, p.hipWidth);
  const legLenScale = lerp(0.88, 1.14, p.legLength);
  const legVol = lerp(0.86, 1.16, p.thighFullness);
  const legY = (offsetFromHip: number): number => -196.0 - offsetFromHip * legLenScale;

  // Smooth coupled blend factors along Waist -> Iliac -> Hip -> Trochanter -> Upper/Mid/Lower Thigh -> Knee
  const iliacW = lerp(waistScale, hipScale, 0.36);
  const upperHipW = lerp(waistScale, hipScale, 0.66);
  const midHipW = lerp(waistScale, hipScale, 0.88);
  const trochanterW = hipScale;
  const upperThighW = lerp(hipScale, legVol, 0.24);
  const upperMidThighW = lerp(hipScale, legVol, 0.44);
  const midThighW = lerp(hipScale, legVol, 0.66);
  const lowerThighW = lerp(hipScale, legVol, 0.84);

  // Smooth curved half-ring generator for 11-vert waist/pelvis slices (0=front X=0 .. 5=lateral .. 10=back X=0)
  // Soft multi-column gluteal cleft (NO 100° V-canyon!) + real inguinal V & rounded 650v/Anime gluteal cheeks!
  const buildPelvisHalfRing = (
    baseY: number,
    halfX: number,
    zFront: number,
    zBack: number,
    zCenter: number,
    spec: {
      frontDipY?: number;     // negative dips front midline down (inguinal V / navel!)
      sideLiftY?: number;     // positive lifts outer iliac crest up
      backArchY?: number;     // glute / sacrum vertical curvature
      spineFurrow?: number;   // soft inward U-curve indent at X=0 spine / glute cleft
      gluteSwell?: number;    // smooth rounded cheek projection centered around idx 7..8
      bellyCurve?: number;    // subtle convex lower abdomen at indices 0,1,2
      flatSide?: number;      // violin-curve hip fullness at indices 3,4,5,6
      protectAll?: boolean;
      protectMid?: boolean;
    } = {}
  ): number[] => {
    const fDip = spec.frontDipY ?? 0;
    const sLift = spec.sideLiftY ?? 0;
    const bArch = spec.backArchY ?? 0;
    const furrow = spec.spineFurrow ?? 0;
    const glute = spec.gluteSwell ?? 0;
    const belly = spec.bellyCurve ?? 0;
    const fSide = spec.flatSide ?? 0;
    const prAll = Boolean(spec.protectAll);
    const prMid = Boolean(spec.protectMid);

    // 11 angles from 0 (front midline) to PI (back midline), with tight inner-pubic (idx=1) & inner-cheek (idx=9) bevels!
    const fracs = [0.0, 0.080, 0.185, 0.295, 0.410, 0.520, 0.625, 0.730, 0.835, 0.925, 1.0];
    return fracs.map((f, idx) => {
      const th = f * Math.PI;
      const sinT = Math.sin(th);
      const cosT = Math.cos(th);
      const isMid = idx === 0 || idx === 10;

      // Super-elliptical organic cross-section (fuller anterolateral iliac/quad sweep, zero pinched corners!)
      const sidePow = Math.pow(Math.max(0, sinT), 0.90);
      const x = isMid ? 0 : halfX * sidePow * (1 + fSide * Math.pow(sinT, 2.2));

      let z = zCenter + (cosT >= 0 ? zFront * Math.pow(cosT, 0.72) : -zBack * Math.pow(-cosT, 0.86));
      if (cosT > 0 && belly !== 0) {
        z += belly * Math.pow(cosT, 1.5);
      }
      // Smooth bell-shaped gluteal cheek centered at f ≈ 0.78 (idx 7..8), tapering softly toward cleft (idx 9..10)!
      if (glute !== 0 && f > 0.52) {
        const gBell = Math.sin(((f - 0.52) / 0.48) * Math.PI);
        const cleftTaper = idx === 10 ? 0.0 : idx === 9 ? 0.56 : 1.0;
        z -= glute * Math.pow(Math.max(0, gBell), 0.78) * cleftTaper;
      }
      // Soft U-shaped lumbar/intergluteal cleft across idx 10 & idx 9 (prevents sharp V-canyon!)
      if (idx === 10 && furrow !== 0) {
        z += furrow;
      } else if (idx === 9 && furrow !== 0) {
        z += furrow * 0.34;
      }

      // Non-planar curved edge-loop Y modulation (real inguinal V-flow & gluteal wrap!)
      const frontWeight = Math.pow(Math.max(0, cosT), 1.4);
      const sideWeight = Math.pow(Math.max(0, sinT), 1.55);
      const backWeight = Math.pow(Math.max(0, -cosT), 1.45);
      const y = baseY + fDip * frontWeight + sLift * sideWeight + bArch * backWeight;

      const protect = prAll || (prMid && isMid);
      return b.addV(x, y, z, isMid, protect);
    });
  };

  let wR2: number[] = [];

  if (step >= 12) {
    // Upper waist / floating ribs taper (7 verts matching rib[0..6], curving gently down in front)
    const wR0 = [
      b.addV(0, -122.6, 12.4, true, false),                     // 0: upper abdomen midline
      b.addV(11.0 * waistScale, -122.0, 12.0, false, false),    // 1: upper rectus abdominis
      b.addV(20.0 * waistScale, -121.2, 6.4, false, false),     // 2: front-side oblique
      b.addV(24.4 * waistScale, -120.6, -4.0, false, false),    // 3: lateral rib-to-waist taper
      b.addV(20.0 * waistScale, -121.0, -12.8, false, false),   // 4: rear-side oblique
      b.addV(10.6 * waistScale, -121.6, -17.2, false, false),   // 5: lumbar paraspinal
      b.addV(0, -121.8, -15.6, true, false),                    // 6: soft lumbar spine inward curve
    ];

    // Feminine hourglass waist / navel level — REFINED TO 11 HALF-RING VERTS for equilateral losangos!
    const wR1 = buildPelvisHalfRing(-134.0, 23.6 * waistScale, 15.4, 11.8, -2.4, {
      frontDipY: -2.0,   // graceful curved navel dip
      sideLiftY: 1.5,    // obliques curve softly upward
      backArchY: 0.4,
      spineFurrow: 1.6,  // soft anatomical lumbar lordosis furrow (<20°!)
      bellyCurve: 0.7,
    });

    // Smooth concave iliac flare (graceful hourglass sweep into pelvis — matches 650v & Anime!)
    const wR2Protect = step === 12;
    wR2 = buildPelvisHalfRing(-145.6, 27.4 * iliacW, 17.0, 15.2, -2.8, {
      frontDipY: -3.6,   // inguinal V begins curving downward!
      sideLiftY: 2.6,    // iliac crest curves gently upward!
      backArchY: 0.8,
      spineFurrow: 2.3,  // soft sacral dimple (matches base_pose_textura_anime!)
      gluteSwell: 2.2,
      bellyCurve: 0.8,
      protectAll: wR2Protect,
    });

    // Bridge rib (7) -> wR0 (7)
    b.bridgeStrips(rib, wR0, 'waist', 0, true);

    // Clean 100% manifold 7 -> 11 diamond refinement across wR0 -> wR1 (splits intervals 1-2, 2-3, 3-4, 4-5!)
    b.addQuad(wR0[1], wR0[0], wR1[0], wR1[1], 'waist', false);
    const splitIntervals: Array<[number, number, number, number, number]> = [
      [wR0[1], wR0[2], wR1[1], wR1[2], wR1[3]],
      [wR0[2], wR0[3], wR1[3], wR1[4], wR1[5]],
      [wR0[3], wR0[4], wR1[5], wR1[6], wR1[7]],
      [wR0[4], wR0[5], wR1[7], wR1[8], wR1[9]],
    ];
    for (const [u0, u1, v0, vMid, v1] of splitIntervals) {
      b.addTri(u0, v0, vMid, 'waist');
      b.addTri(u1, u0, vMid, 'waist');
      b.addTri(u1, vMid, v1, 'waist');
    }
    b.addQuad(wR0[6], wR0[5], wR1[9], wR1[10], 'waist', true);

    // Bridge wR1 (11) -> wR2 (11)
    b.bridgeStrips(wR1, wR2, 'waist', 0, true);

    guides.push({
      name: 'Cintura & Crista Ilíaca (Curva)',
      zone: 'waist',
      closed: false,
      points: wR1.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });

    if (step === 12) {
      const vWaistCapCenter = b.addV(0, -147.4, -2.0, true, true);
      for (let i = 0; i < wR2.length - 1; i++) {
        b.addTri(wR2[i + 1], wR2[i], vWaistCapCenter, 'waist');
      }
      const relaxIters = Math.round(lerp(0, 6, p.remeshStrength));
      const relaxLam = lerp(0.0, 0.28, p.remeshStrength);
      b.tangentialRelax(relaxIters, relaxLam);
    }
  }

  // =========================================================================
  // STEPS 13–16: CURVED PELVIS/GLUTEAL DOME (650v/ANIME FLOW), 12-VERT LEGS & 5-TOE FEET
  // =========================================================================
  let legPort: number[] = [];
  let kn2: number[] = [];
  let ank1: number[] = [];

  // -------------------------------------------------------------------------
  // STEP 13: SMOOTH CURVED PELVIS, ROUNDED GLUTEAL CHEEKS & ARCHED PELVIC FLOOR (ZERO CREASES!)
  // -------------------------------------------------------------------------
  if (step >= 13) {
    // Upper hip flare & smooth upper sacrum (graceful concave-to-convex transition matching 650v & Anime!)
    const hip0 = buildPelvisHalfRing(-157.0, 31.8 * upperHipW, 18.2, 19.6, -3.2, {
      frontDipY: -5.4,   // graceful inguinal V onset
      sideLiftY: 3.2,
      backArchY: 1.0,
      spineFurrow: 2.9,  // gentle upper sacral furrow
      gluteSwell: 4.6,
      bellyCurve: 0.7,
      flatSide: 0.02,
    });

    // Mid hip / iliac-trochanter sweep & lush rounded upper-mid gluteal dome
    const hip1 = buildPelvisHalfRing(-168.4, 36.2 * midHipW, 18.6, 23.2, -3.6, {
      frontDipY: -7.6,   // smooth curved inguinal V
      sideLiftY: 3.4,
      backArchY: 0.2,
      spineFurrow: 3.8,  // soft U-shaped cleft (zero sharp crease!)
      gluteSwell: 7.4,   // rounded anime glute projection!
      bellyCurve: 0.4,
      flatSide: 0.025,
    });

    // Lower-mid hip / full rounded glute cheek apex (matches base_pose_textura_anime S-curve!)
    const hip2 = buildPelvisHalfRing(-179.8, 39.2 * trochanterW, 18.6, 24.4, -3.8, {
      frontDipY: -9.4,   // smooth sweeping V toward pubis
      sideLiftY: 2.6,
      backArchY: -1.6,
      spineFurrow: 4.8,  // sculpted soft cleft (<36°!)
      gluteSwell: 8.6,   // lush low-centered glute peak!
      bellyCurve: 0.15,
      flatSide: 0.025,
    });

    // Widest feminine trochanter & lower glute curving cleanly under toward infragluteal fold!
    const hip3 = buildPelvisHalfRing(-190.4, 40.0 * lerp(trochanterW, upperThighW, 0.25), 18.4, 22.8, -3.8, {
      frontDipY: -9.8,   // tapers cleanly into narrow pubic V (Y=-200.2 — NO flat horizontal bar!)
      sideLiftY: 1.4,    // outer trochanter flows seamlessly into thigh!
      backArchY: -5.6,   // lower glute wraps softly down & inward toward narrow cleft arch!
      spineFurrow: 5.0,  // cleft deepens smoothly into perineum
      gluteSwell: 6.4,   // smooth lower-cheek wrap into legPort!
      flatSide: 0.02,
    });

    b.bridgeStrips(wR2, hip0, 'pelvis', 1, true);
    b.bridgeStrips(hip0, hip1, 'pelvis', 0, true);
    b.bridgeStrips(hip1, hip2, 'pelvis', 1, true);
    b.bridgeStrips(hip2, hip3, 'pelvis', 0, true);

    // Sleek narrow rounded pelvic V-arch (X = 0 — matches 650v & base_pose_textura_anime, ZERO flat shelf!)
    const vCrotchF = b.addV(0, -204.2, 8.2, true, false);
    const vCrotchM = b.addV(0, -205.2, -3.8, true, true);
    const vCrotchB = b.addV(0, -203.2, -14.8, true, false);

    // 12-vertex SLANTED anatomical legPort around +X thigh root!
    // Narrow graceful front pubic V & curved rear infragluteal sweep (ZERO horizontal bar, ZERO step!)
    const lpOutX = 39.8 * lerp(trochanterW, upperThighW, 0.45);
    const lpInX = 2.6;
    const lpCx = (lpOutX + lpInX) * 0.5;
    const lpRx = (lpOutX - lpInX) * 0.5;
    const lpBaseY = -199.8;

    legPort = [
      // 0..8 map 1-to-1 from hip3[1..9] with silky C² tangent continuity!
      b.addV(lpCx - lpRx * 0.58, lpBaseY - 2.4, 13.6, false, false),  // 0: narrow inguinal V crease (X≈10.4!)
      b.addV(lpCx + lpRx * 0.08, lpBaseY + 0.0, 14.8, false, false),  // 1: front upper thigh (matches hip3[2]!)
      b.addV(lpCx + lpRx * 0.64, lpBaseY + 2.0, 11.4, false, false),  // 2: anterolateral hip-thigh
      b.addV(lpCx + lpRx * 0.96, lpBaseY + 3.2, 4.2, false, false),   // 3: high outer trochanter sweep
      b.addV(lpOutX, lpBaseY + 3.2, -4.8, false, false),              // 4: continuous outer trochanter-thigh!
      b.addV(lpCx + lpRx * 0.92, lpBaseY + 1.8, -14.8, false, false), // 5: posterolateral glute-thigh
      b.addV(lpCx + lpRx * 0.60, lpBaseY - 0.8, -23.4, false, false), // 6: outer infragluteal curve
      b.addV(lpCx + lpRx * 0.08, lpBaseY - 2.6, -27.2, false, false), // 7: central infragluteal wrap (curves cleanly under cheek!)
      b.addV(lpCx - lpRx * 0.58, lpBaseY - 3.2, -22.8, false, false), // 8: narrow inner infragluteal wrap (X≈10.4, hugs cleft!)
      // 9..11 form a sleek narrow rounded arch bevel curving into inner thigh (X=2.6..4.4 — ZERO flat bar!)
      b.addV(4.4, -206.0, -14.8, false, false),                       // 9: rear-inner thigh bevel
      b.addV(lpInX, -207.0, -3.8, false, false),                      // 10: medial thigh arch bevel (cleanly below vCrotchM!)
      b.addV(4.6, -205.8, 8.6, false, false),                         // 11: front-inner groin bevel (sleek pubic V!)
    ];

    // Bridge 9 outer hip columns hip3[1..9] -> legPort[0..8]
    b.bridgeStrips(
      [hip3[1], hip3[2], hip3[3], hip3[4], hip3[5], hip3[6], hip3[7], hip3[8], hip3[9]],
      [legPort[0], legPort[1], legPort[2], legPort[3], legPort[4], legPort[5], legPort[6], legPort[7], legPort[8]],
      'pelvis',
      1,
      true
    );

    // Front pubic arch -> inner groin (100% manifold, narrow V-contour!)
    b.addTri(legPort[0], hip3[1], legPort[11], 'pelvis');
    b.addQuad(hip3[1], hip3[0], vCrotchF, legPort[11], 'pelvis', true);

    // Smooth narrow rounded pelvic arch facing -Y / -X bevel
    b.addQuad(legPort[11], vCrotchF, vCrotchM, legPort[10], 'pelvis', false);
    b.addQuad(legPort[10], vCrotchM, vCrotchB, legPort[9], 'pelvis', true);

    // Rear gluteal cleft -> inner infragluteal fold (100% manifold, sleek rounded cleft!)
    b.addQuad(hip3[10], hip3[9], legPort[9], vCrotchB, 'pelvis', false);
    b.addTri(hip3[9], legPort[8], legPort[9], 'pelvis');

    guides.push({
      name: 'Linha Inguinal & Glútea (Curva)',
      zone: 'pelvis',
      closed: true,
      points: legPort.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // ANATOMICAL 12-VERT LEG CROSS-SECTION BUILDER (CURVED Y-LOOPS + SOFT MUSCLE CONTOURS!)
  // -------------------------------------------------------------------------
  const buildAnatLegRing = (cfg: {
    y: number;
    minX: number;     // EXACT anatomical inner silhouette X
    maxX: number;     // EXACT anatomical outer silhouette X
    zFront: number;   // EXACT anatomical anterior Z
    zBack: number;    // EXACT anatomical posterior Z
    slantOutY?: number;  // positive lifts outer side higher (inguinal slant / high lateral gastroc!)
    frontY?: number;     // vertical dip/lift at front midline
    backY?: number;      // vertical lift/dip at rear midline
    quadFull?: number;   // forward fullness on rectus/vastus lateralis
    vastusMed?: number;  // fullness on front-inner vastus medialis above knee
    calfLat?: number;    // posterolateral gastrocnemius swell
    calfMed?: number;    // posteromedial gastrocnemius swell (sits lower!)
    shinSharp?: number;  // soft anatomical anterior tibial ridge
    popliteal?: number;  // gentle inward hollow behind knee
    protect?: boolean;
  }): number[] => {
    const cx = (cfg.minX + cfg.maxX) * 0.5;
    const rx = (cfg.maxX - cfg.minX) * 0.5;
    const cz = (cfg.zFront + cfg.zBack) * 0.5;
    const rz = (cfg.zFront - cfg.zBack) * 0.5;

    const slant = cfg.slantOutY ?? 0;
    const fy = cfg.frontY ?? 0;
    const by = cfg.backY ?? 0;
    const qf = cfg.quadFull ?? 0;
    const vm = cfg.vastusMed ?? 0;
    const cLat = cfg.calfLat ?? 0;
    const cMed = cfg.calfMed ?? 0;
    const shin = cfg.shinSharp ?? 0;
    const pop = cfg.popliteal ?? 0;
    const pr = Boolean(cfg.protect);

    const degs = [-22, 8, 38, 66, 90, 118, 148, 180, -148, -120, -90, -56];
    return degs.map((deg, idx) => {
      const th = (deg * Math.PI) / 180;
      const sx = Math.sin(th);
      const czCos = Math.cos(th);

      const xSign = sx >= 0 ? 1 : -1;
      const zSign = czCos >= 0 ? 1 : -1;
      let x = cx + xSign * rx * Math.pow(Math.abs(sx), 0.94);
      let z = cz + zSign * rz * Math.pow(Math.abs(czCos), 0.94);

      if (idx === 1 || idx === 2) z += qf;
      if (idx === 0 || idx === 11) {
        z += vm * 0.7;
        x -= vm * 0.35;
      }
      // Smoothly feathered anterior tibial crest (no sharp vertical edge crease!)
      if (shin !== 0) {
        if (idx === 1) z += shin * 0.65;
        else if (idx === 0 || idx === 2) z += shin * 0.28;
      }
      if (idx === 5 || idx === 6) {
        z -= cLat * 0.72;
        x += cLat * 0.55;
      }
      if (idx === 8 || idx === 9) {
        z -= cMed * 0.72;
        x -= cMed * 0.48;
      }
      // Keep posterior midline (idx 7) rounded along with lateral/medial gastroc heads (zero rear groove/kink!)
      if (idx === 7 && (cLat > 0 || cMed > 0)) {
        z -= Math.max(cLat, cMed) * 0.68;
      }
      // Smoothly feathered popliteal hollow behind knee (no >45° pinch!)
      if (pop !== 0) {
        if (idx === 7) z += pop * 0.72;
        else if (idx === 6 || idx === 8) z += pop * 0.34;
      }

      const y =
        cfg.y +
        slant * sx +
        fy * Math.pow(Math.max(0, czCos), 2.0) +
        by * Math.pow(Math.max(0, -czCos), 2.0);

      x = Math.max(1.1, x);
      return b.addV(x, y, z, false, pr && (idx === 1 || idx === 4 || idx === 7 || idx === 10));
    });
  };

  // -------------------------------------------------------------------------
  // STEP 14: FULL ORGANIC 12-VERT THIGHS (6 RINGS) & SCULPTED KNEES (3 RINGS)
  // -------------------------------------------------------------------------
  if (step >= 14) {
    const thighMinMax = (baseMin: number, baseMax: number, wScale: number): [number, number] => {
      const c = (baseMin + baseMax) * 0.5;
      const half = ((baseMax - baseMin) * 0.5) * wScale;
      return [Math.max(1.4, c - half), c + half];
    };

    // 6 smoothly spaced thigh rings (~14-15u vertical step = equilateral 650v/1650v diagonal losangos!)
    // Seamless trochanter->outer thigh curve (40.0 -> 39.2 -> 38.0 -> 36.2 -> 34.0 -> 31.8 -> 29.6) & full adductors!
    const [th0Min, th0Max] = thighMinMax(2.9, 39.2, upperThighW);
    const th0 = buildAnatLegRing({
      y: legY(15),
      minX: th0Min,
      maxX: th0Max,
      zFront: 15.2,
      zBack: -25.4,
      slantOutY: 2.8,
      frontY: -1.1,
      backY: 0.4,
      quadFull: 0.45,
    });

    const [th1Min, th1Max] = thighMinMax(3.6, 38.0, upperMidThighW);
    const th1 = buildAnatLegRing({
      y: legY(30),
      minX: th1Min,
      maxX: th1Max,
      zFront: 15.8,
      zBack: -24.2,
      slantOutY: 2.0,
      frontY: -0.7,
      quadFull: 0.65,
    });

    const [th2Min, th2Max] = thighMinMax(4.8, 36.4, lerp(upperMidThighW, midThighW, 0.5));
    const th2 = buildAnatLegRing({
      y: legY(46),
      minX: th2Min,
      maxX: th2Max,
      zFront: 15.2,
      zBack: -23.0,
      slantOutY: 1.3,
      frontY: -0.4,
      quadFull: 0.65,
    });

    const [th3Min, th3Max] = thighMinMax(6.0, 34.6, midThighW);
    const th3 = buildAnatLegRing({
      y: legY(62),
      minX: th3Min,
      maxX: th3Max,
      zFront: 14.2,
      zBack: -21.6,
      slantOutY: 0.7,
      quadFull: 0.7,
      vastusMed: 0.7,
    });

    const [th4Min, th4Max] = thighMinMax(7.0, 32.0, lowerThighW);
    const th4 = buildAnatLegRing({
      y: legY(77),
      minX: th4Min,
      maxX: th4Max,
      zFront: 12.0,
      zBack: -20.6,
      slantOutY: -0.4,
      vastusMed: 1.3,
    });

    const [th5Min, th5Max] = thighMinMax(7.8, 29.8, lerp(lowerThighW, legVol, 0.65));
    const th5 = buildAnatLegRing({
      y: legY(90),
      minX: th5Min,
      maxX: th5Max,
      zFront: 9.6,
      zBack: -20.2,
      slantOutY: -0.8, // vastus medialis teardrop sits lower medially!
      frontY: 0.5,
      vastusMed: 1.3,
    });

    // 3 sculpted knee rings: suprapatellar -> proud patella + soft popliteal hollow -> smooth infrapatellar neck
    const [kn0Min, kn0Max] = thighMinMax(8.4, 28.8, legVol);
    const kn0 = buildAnatLegRing({
      y: legY(102),
      minX: kn0Min,
      maxX: kn0Max,
      zFront: 8.2,
      zBack: -20.6,
      frontY: 0.8,
      backY: 1.1,
      popliteal: 0.8,
    });

    const [kn1Min, kn1Max] = thighMinMax(8.8, 28.6, legVol);
    const kn1 = buildAnatLegRing({
      y: legY(112),
      minX: kn1Min,
      maxX: kn1Max,
      zFront: 7.4,
      zBack: -21.4,
      slantOutY: -0.7,
      frontY: -1.1,
      backY: 1.2,
      quadFull: 0.6,
      popliteal: 1.1,
      protect: true,
    });

    const [kn2Min, kn2Max] = thighMinMax(9.6, 29.4, legVol);
    kn2 = buildAnatLegRing({
      y: legY(123),
      minX: kn2Min,
      maxX: kn2Max,
      zFront: 4.8,
      zBack: -23.4,
      slantOutY: 1.1,
      shinSharp: 0.5,
    });

    b.bridgeLoops(legPort, th0, 'thigh', 0, true);
    b.bridgeLoops(th0, th1, 'thigh', 1, true);
    b.bridgeLoops(th1, th2, 'thigh', 0, true);
    b.bridgeLoops(th2, th3, 'thigh', 1, true);
    b.bridgeLoops(th3, th4, 'thigh', 0, true);
    b.bridgeLoops(th4, th5, 'thigh', 1, true);
    b.bridgeLoops(th5, kn0, 'thigh', 0, true);
    b.bridgeLoops(kn0, kn1, 'thigh', 1, true);
    b.bridgeLoops(kn1, kn2, 'thigh', 0, true);

    guides.push({
      name: 'Joelho (Patela & Poplítea)',
      zone: 'thigh',
      closed: true,
      points: kn1.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 15: SILKY PARABOLIC S-CURVE CALVES (5 RINGS) & MALLEOLI ANKLES (2 RINGS)
  // -------------------------------------------------------------------------
  if (step >= 15) {
    const calfMinMax = (baseMin: number, baseMax: number, wScale: number): [number, number] => {
      const c = (baseMin + baseMax) * 0.5;
      const half = ((baseMax - baseMin) * 0.5) * wScale;
      return [Math.max(3.0, c - half), c + half];
    };

    // Upper calf swell — smooth gentle onset of lateral gastrocnemius (NO sharp bend!)
    const [cf0Min, cf0Max] = calfMinMax(10.2, 31.4, legVol);
    const cf0 = buildAnatLegRing({
      y: legY(135),
      minX: cf0Min,
      maxX: cf0Max,
      zFront: 2.2,
      zBack: -26.8,
      slantOutY: 2.6, // high outer lateral gastroc rise!
      calfLat: 1.0,
      calfMed: 0.4,
      shinSharp: 0.5,
    });

    // High lateral gastrocnemius peak + silky rounded posterior sweep!
    const [cf1Min, cf1Max] = calfMinMax(10.0, 32.0, legVol);
    const cf1 = buildAnatLegRing({
      y: legY(147),
      minX: cf1Min,
      maxX: cf1Max,
      zFront: 0.2,
      zBack: -29.8,
      slantOutY: 2.8,
      backY: -0.6,
      calfLat: 1.2,
      calfMed: 0.9,
      shinSharp: 0.6,
    });

    // Full lower medial gastrocnemius belly (rounded smooth parabolic curve!)
    const [cf2Min, cf2Max] = calfMinMax(10.2, 30.8, legVol);
    const cf2 = buildAnatLegRing({
      y: legY(160),
      minX: cf2Min,
      maxX: cf2Max,
      zFront: -1.6,
      zBack: -30.2,
      slantOutY: 1.5,
      calfLat: 0.5,
      calfMed: 1.2,
      shinSharp: 0.5,
    });

    // Upper soleus taper curving smoothly toward Achilles tendon
    const [cf3Min, cf3Max] = calfMinMax(12.2, 28.4, lerp(1, legVol, 0.78));
    const cf3 = buildAnatLegRing({
      y: legY(174),
      minX: cf3Min,
      maxX: cf3Max,
      zFront: -3.2,
      zBack: -28.0,
      slantOutY: 0.6,
      calfMed: 0.3,
      shinSharp: 0.4,
    });

    // Lower soleus -> slim Achilles tendon taper
    const [cf4Min, cf4Max] = calfMinMax(13.8, 26.2, lerp(1, legVol, 0.62));
    const cf4 = buildAnatLegRing({
      y: legY(188),
      minX: cf4Min,
      maxX: cf4Max,
      zFront: -4.6,
      zBack: -25.4,
      slantOutY: 0.0,
      shinSharp: 0.3,
    });

    // Upper slender ankle neck (natural subtle A-stance matching 650v/1650v!)
    const [ak0Min, ak0Max] = calfMinMax(14.8, 25.2, lerp(1, legVol, 0.48));
    const ank0 = buildAnatLegRing({
      y: legY(199),
      minX: ak0Min,
      maxX: ak0Max,
      zFront: -5.4,
      zBack: -24.0,
      slantOutY: -1.0,
    });

    // Sculpted ankle joint with asymmetric malleoli: HIGH medial malleolus, LOW lateral malleolus!
    const [ak1Min, ak1Max] = calfMinMax(14.6, 25.6, lerp(1, legVol, 0.44));
    ank1 = buildAnatLegRing({
      y: legY(209),
      minX: ak1Min,
      maxX: ak1Max,
      zFront: -4.4,
      zBack: -24.4,
      slantOutY: -1.8,
      frontY: -0.7,
      backY: -0.5,
      protect: true,
    });

    b.bridgeLoops(kn2, cf0, 'calf', 1, true);
    b.bridgeLoops(cf0, cf1, 'calf', 0, true);
    b.bridgeLoops(cf1, cf2, 'calf', 1, true);
    b.bridgeLoops(cf2, cf3, 'calf', 0, true);
    b.bridgeLoops(cf3, cf4, 'calf', 1, true);
    b.bridgeLoops(cf4, ank0, 'calf', 0, true);
    b.bridgeLoops(ank0, ank1, 'calf', 1, true);

    guides.push({
      name: 'Panturrilha Assimétrica & Tornozelo',
      zone: 'calf',
      closed: true,
      points: cf1.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 16: SCULPTED ANATOMICAL BARE FEET WITH 5 FULLER INDIVIDUAL TOES & REMESH
  // -------------------------------------------------------------------------
  if (step >= 16) {
    const floorY = legY(234); // Grounded flat floor Y (default -430.0 -> 6.5 heads tall!)
    const fCx = 20.4;         // Natural A-stance ankle centerline matching Base 1650v
    const splay = 4.6;        // Natural feminine ~9° outward foot splay!

    // Ring 0 (12 verts): Smooth ankle-to-instep bend & rounded Achilles-to-calcaneus transition
    const ftArch = [
      b.addV(fCx - 2.6 + splay * 0.16, floorY + 17.6, -0.4, false, false),  // 0: upper inner instep
      b.addV(fCx + 1.2 + splay * 0.20, floorY + 17.2, 0.6, false, false),   // 1: upper central instep
      b.addV(fCx + 4.8 + splay * 0.18, floorY + 15.2, -2.4, false, false),  // 2: upper outer instep
      b.addV(fCx + 6.6 + splay * 0.10, floorY + 12.6, -7.8, false, false),  // 3: sub-malleolar outer
      b.addV(fCx + 6.0, floorY + 11.4, -15.0, false, false),                // 4: upper lateral heel
      b.addV(fCx + 4.2, floorY + 11.6, -21.6, false, false),                // 5: upper rear-outer heel
      b.addV(fCx - 0.2, floorY + 12.2, -25.8, false, false),                // 6: Achilles insertion curve
      b.addV(fCx - 4.6, floorY + 11.8, -21.4, false, false),                // 7: upper rear-inner heel
      b.addV(fCx - 5.8, floorY + 12.2, -14.8, false, false),                // 8: upper medial heel
      b.addV(fCx - 5.8, floorY + 14.4, -8.2, false, false),                 // 9: medial ankle arch
      b.addV(fCx - 5.2 + splay * 0.10, floorY + 16.4, -2.8, false, false),  // 10: upper medial instep
      b.addV(fCx - 4.4 + splay * 0.14, floorY + 17.4, -0.8, false, false),  // 11: front-medial instep
    ];

    // Ring 1 (12 verts): Fuller arched dorsal midfoot + rounded calcaneus heel cup
    const ftInstep = [
      b.addV(fCx - 2.6 + splay * 0.36, floorY + 12.8, 6.6, false, false),   // 0: dorsal inner ridge
      b.addV(fCx + 1.6 + splay * 0.42, floorY + 12.2, 7.4, false, false),   // 1: dorsal central ridge
      b.addV(fCx + 5.8 + splay * 0.40, floorY + 10.2, 4.4, false, false),   // 2: outer dorsal slope
      b.addV(fCx + 8.0 + splay * 0.24, floorY + 7.8, -3.4, false, false),   // 3: lateral midfoot arch
      b.addV(fCx + 6.8, floorY + 6.8, -13.4, false, false),                 // 4: lateral heel wall
      b.addV(fCx + 4.8, floorY + 7.0, -22.2, false, false),                 // 5: posterolateral heel
      b.addV(fCx - 0.2, floorY + 7.4, -27.4, false, true),                  // 6: rounded calcaneus heel back!
      b.addV(fCx - 5.0, floorY + 7.2, -22.0, false, false),                 // 7: posteromedial heel
      b.addV(fCx - 6.4, floorY + 7.6, -13.2, false, false),                 // 8: medial heel wall
      b.addV(fCx - 6.0, floorY + 10.0, -3.8, false, false),                 // 9: raised medial arch dome!
      b.addV(fCx - 5.8 + splay * 0.24, floorY + 11.6, 3.6, false, false),   // 10: medial instep edge
      b.addV(fCx - 4.6 + splay * 0.32, floorY + 12.6, 6.0, false, false),   // 11: front-medial instep
    ];

    // Ring 2 (12 verts): Broader anatomical metatarsal dorsal ridge (10,11,0,1,2,3) + grounded heel/arch rim (4..9)
    const ftRim = [
      b.addV(fCx - 1.4 + splay * 0.78, floorY + 7.4, 17.2, false, true),    // 0: 2nd metatarsal dorsal
      b.addV(fCx + 2.8 + splay * 0.82, floorY + 6.8, 16.0, false, true),    // 1: 3rd metatarsal dorsal
      b.addV(fCx + 6.6 + splay * 0.78, floorY + 5.8, 13.6, false, true),    // 2: 4th metatarsal dorsal
      b.addV(fCx + 10.0 + splay * 0.66, floorY + 4.6, 9.6, false, true),    // 3: 5th metatarsal outer ball!
      b.addV(fCx + 8.0 + splay * 0.14, floorY + 2.6, -5.6, false, false),   // 4: lateral midfoot rim
      b.addV(fCx + 5.6, floorY + 2.6, -21.0, false, false),                 // 5: outer heel rim
      b.addV(fCx - 0.2, floorY + 2.8, -28.6, false, true),                  // 6: grounded heel back rim!
      b.addV(fCx - 5.4, floorY + 2.6, -20.8, false, false),                 // 7: inner heel rim
      b.addV(fCx - 6.2, floorY + 3.4, -10.2, false, false),                 // 8: inner rear arch rim
      b.addV(fCx - 5.4 + splay * 0.26, floorY + 5.0, 2.2, false, true),     // 9: raised medial arch rim!
      b.addV(fCx - 6.4 + splay * 0.66, floorY + 6.6, 15.2, false, true),    // 10: 1st metatarsal medial ball!
      b.addV(fCx - 4.0 + splay * 0.72, floorY + 7.2, 16.8, false, true),    // 11: 1st-2nd metatarsal dorsal
    ];

    b.bridgeLoops(ank1, ftArch, 'foot', 0, true);
    b.bridgeLoops(ftArch, ftInstep, 'foot', 1, true);
    b.bridgeLoops(ftInstep, ftRim, 'foot', 0, true);

    // 6-vertex dorsal forefoot edge (medial -> lateral): T[0..5]
    const T = [ftRim[10], ftRim[11], ftRim[0], ftRim[1], ftRim[2], ftRim[3]];

    // Matching 6-vertex plantar metatarsal ball bar resting flat on floorY: B[0..5]
    const B = [
      b.addV(fCx - 6.0 + splay * 0.66, floorY, 14.6, false, true), // B[0]: medial ball
      b.addV(fCx - 3.6 + splay * 0.72, floorY, 16.2, false, true), // B[1]
      b.addV(fCx - 1.2 + splay * 0.78, floorY, 16.4, false, true), // B[2]
      b.addV(fCx + 2.6 + splay * 0.82, floorY, 15.4, false, true), // B[3]
      b.addV(fCx + 6.0 + splay * 0.78, floorY, 13.0, false, true), // B[4]
      b.addV(fCx + 9.2 + splay * 0.66, floorY, 9.0, false, true),  // B[5]: lateral ball
    ];

    // 6-vertex grounded heel & arched medial plantar sole rim matching ftRim[4..9]
    const ftSole = [
      b.addV(fCx + 7.0 + splay * 0.14, floorY, -5.4, false, true),
      b.addV(fCx + 4.6, floorY, -20.0, false, true),
      b.addV(fCx - 0.2, floorY, -26.6, false, true),
      b.addV(fCx - 4.6, floorY, -19.8, false, true),
      b.addV(fCx - 5.4, floorY + 0.8, -9.8, false, true),
      b.addV(fCx - 4.6 + splay * 0.26, floorY + 2.2, 2.2, false, true),
    ];

    b.bridgeStrips(
      [ftRim[3], ftRim[4], ftRim[5], ftRim[6], ftRim[7], ftRim[8], ftRim[9], ftRim[10]],
      [B[5], ftSole[0], ftSole[1], ftSole[2], ftSole[3], ftSole[4], ftSole[5], B[0]],
      'foot',
      1,
      true
    );

    const soleRing = [
      B[0], B[1], B[2], B[3], B[4], B[5],
      ftSole[0], ftSole[1], ftSole[2], ftSole[3], ftSole[4], ftSole[5],
    ];
    const vSoleCenter = b.addV(fCx + 1.0 + splay * 0.36, floorY + 0.5, -4.4, false, true);
    for (let i = 0; i < soleRing.length; i++) {
      const ni = (i + 1) % soleRing.length;
      b.addTri(soleRing[ni], soleRing[i], vSoleCenter, 'foot');
    }

    // -----------------------------------------------------------------------
    // 5 INDIVIDUAL SCULPTED ANATOMICAL TOES (PLUMP, ROUNDED, 100% MANIFOLD!)
    // -----------------------------------------------------------------------
    interface ToeSpec {
      xL: number;
      xR: number;
      zBase: number;
      len: number;
      hBase: number;
      hMid: number;
      hDist: number;
      taper: number;
      splayDx: number;
    }
    const toeSpecs: ToeSpec[] = [
      { xL: fCx - 6.4 + splay * 0.88, xR: fCx - 2.1 + splay * 0.92, zBase: 20.6, len: 11.2, hBase: 5.4, hMid: 4.9, hDist: 3.9, taper: 0.90, splayDx: 0.3 }, // 0: Hallux (Dedão)
      { xL: fCx - 1.6 + splay * 0.94, xR: fCx + 1.2 + splay * 0.96, zBase: 20.8, len: 10.2, hBase: 4.6, hMid: 4.2, hDist: 3.3, taper: 0.84, splayDx: 0.5 }, // 1: 2º dedo
      { xL: fCx + 1.7 + splay * 0.94, xR: fCx + 4.3 + splay * 0.94, zBase: 19.6, len: 8.6,  hBase: 4.3, hMid: 3.9, hDist: 3.1, taper: 0.82, splayDx: 0.7 }, // 2: 3º dedo
      { xL: fCx + 4.8 + splay * 0.90, xR: fCx + 7.2 + splay * 0.88, zBase: 17.6, len: 6.8,  hBase: 3.9, hMid: 3.5, hDist: 2.8, taper: 0.80, splayDx: 0.9 }, // 3: 4º dedo
      { xL: fCx + 7.6 + splay * 0.82, xR: fCx + 9.9 + splay * 0.78, zBase: 14.8, len: 5.0,  hBase: 3.5, hMid: 3.1, hDist: 2.4, taper: 0.76, splayDx: 1.1 }, // 4: 5º dedo (Mindinho)
    ];

    const dL: number[] = [];
    const dR: number[] = [];
    const pL: number[] = [];
    const pR: number[] = [];

    for (let t = 0; t < 5; t++) {
      const ts = toeSpecs[t];
      dL.push(b.addV(ts.xL, floorY + ts.hBase, ts.zBase, false, true));
      dR.push(b.addV(ts.xR, floorY + ts.hBase * 0.96, ts.zBase - (t === 0 ? 0 : 0.3), false, true));
      pL.push(b.addV(ts.xL + 0.15, floorY + 0.25, ts.zBase - 0.4, false, true));
      pR.push(b.addV(ts.xR - 0.15, floorY + 0.25, ts.zBase - 0.6, false, true));
    }

    // Metatarsal dorsal roof (facing +Y outward)
    for (let t = 0; t < 5; t++) {
      b.addQuad(T[t + 1], T[t], dL[t], dR[t], 'foot', (t & 1) === 1);
    }
    for (let k = 1; k <= 4; k++) {
      b.addTri(T[k], dR[k - 1], dL[k], 'foot');
    }

    // Metatarsal plantar ball sole (facing -Y outward)
    for (let t = 0; t < 5; t++) {
      b.addQuad(B[t], B[t + 1], pR[t], pL[t], 'foot', (t & 1) === 0);
    }
    for (let k = 1; k <= 4; k++) {
      b.addTri(B[k], pL[k], pR[k - 1], 'foot');
    }

    // Medial & lateral forefoot side walls
    b.addQuad(T[0], B[0], pL[0], dL[0], 'foot', false);
    b.addQuad(T[5], dR[4], pR[4], B[5], 'foot', false);

    // 4 real interdigital skin webs separating the 5 toe sockets cleanly
    for (let k = 1; k <= 4; k++) {
      b.addQuad(dL[k], dR[k - 1], pR[k - 1], pL[k], 'foot', false);
    }

    // Extrude each of the 5 individual anatomical toes (base -> mid -> distal pad -> rounded tip!)
    for (let t = 0; t < 5; t++) {
      const ts = toeSpecs[t];
      const cx0 = (ts.xL + ts.xR) * 0.5;
      const hw0 = (ts.xR - ts.xL) * 0.5;
      const sock = [dL[t], dR[t], pR[t], pL[t]];

      const cx1 = cx0 + ts.splayDx * 0.5;
      const hw1 = hw0 * lerp(1, ts.taper, 0.45);
      const z1 = ts.zBase + ts.len * 0.48;
      const toeMid = [
        b.addV(cx1 - hw1, floorY + ts.hMid, z1, false, true),
        b.addV(cx1 + hw1, floorY + ts.hMid * 0.96, z1 - 0.15, false, true),
        b.addV(cx1 + hw1 * 0.92, floorY + 0.15, z1 - 0.15, false, true),
        b.addV(cx1 - hw1 * 0.92, floorY + 0.15, z1, false, true),
      ];

      const cx2 = cx0 + ts.splayDx;
      const hw2 = hw0 * ts.taper;
      const z2 = ts.zBase + ts.len * 0.84;
      const toeDist = [
        b.addV(cx2 - hw2 * 0.86, floorY + ts.hDist, z2, false, true),
        b.addV(cx2 + hw2 * 0.86, floorY + ts.hDist * 0.96, z2 - 0.15, false, true),
        b.addV(cx2 + hw2 * 0.84, floorY, z2 - 0.1, false, true),
        b.addV(cx2 - hw2 * 0.84, floorY, z2, false, true),
      ];

      const vTip = b.addV(cx2, floorY + ts.hDist * 0.48, ts.zBase + ts.len, false, true);

      b.bridgeLoops(sock, toeMid, 'foot', t & 1, true);
      b.bridgeLoops(toeMid, toeDist, 'foot', (t + 1) & 1, true);
      for (let i = 0; i < 4; i++) {
        const ni = (i + 1) % 4;
        b.addTri(toeDist[ni], toeDist[i], vTip, 'foot');
      }
    }

    guides.push({
      name: 'Contorno do Pé & 5 Dedos',
      zone: 'foot',
      closed: true,
      points: ftRim.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });

    // When stopping at Step 16, run polish here; when Step >= 17, polish runs after arm/hand weld!
    if (step === 16) {
      const relaxIters = Math.round(lerp(0, 6, p.remeshStrength));
      const relaxLam = lerp(0.0, 0.28, p.remeshStrength);
      b.tangentialRelax(relaxIters, relaxLam);
    }
  }

  // =========================================================================
  // STEPS 17–20: CONCENTRIC SHOULDER-SCAPULA SOCKET, ARTICULATED ARMS, ELBOWS & 5-FINGER HANDS
  // Built in natural horizontal T-pose (-6° rest) so BOTH side extension AND 150°+ overhead
  // elevation deform cleanly via real Scapulohumeral Rhythm with ZERO broken folds!
  // =========================================================================
  interface ArmRigInfo {
    wClav: number;       // 0..1 clavicle/scapula upward rotation & elevation weight
    wSh: number;         // 0..1 glenohumeral shoulder elevation weight
    wElb: number;        // 0..1 elbow flexion weight
    topCompress: number; // 0..1 upper deltoid/acromion compression dome buffer
    axStretch: number;   // 0..1 axillary/latissimus/pectoral diagonal stretch weight
    scapGlide: number;   // 0..1 posterior scapula upward/lateral glide relief
    olecranon: number;   // 0..1 posterior elbow olecranon expansion on flexion
    cubital: number;     // 0..1 anterior elbow cubital fossa anti-pinch lift
    shPolish: boolean;   // eligible for 2-iter tangent polish when arm is raised
  }
  const halfRig = new Map<number, ArmRigInfo>();
  const setRig = (id: number, patch: Partial<ArmRigInfo>) => {
    const prev = halfRig.get(id) ?? {
      wClav: 0,
      wSh: 0,
      wElb: 0,
      topCompress: 0,
      axStretch: 0,
      scapGlide: 0,
      olecranon: 0,
      cubital: 0,
      shPolish: false,
    };
    halfRig.set(id, { ...prev, ...patch });
  };

  const armScale = lerp(0.88, 1.14, p.armLength);
  const shPivotX = 35.2 * shScale;
  const shPivotY = -71.2;
  const shPivotZ = -6.0;
  const restDropRad = (-6.5 * Math.PI) / 180; // Slight natural -6.5° rest T-pose!
  const axDirX = Math.cos(restDropRad);
  const axDirY = Math.sin(restDropRad);
  const upPerpX = -axDirY;
  const upPerpY = axDirX;

  const upperLen = 68.0 * armScale;
  const foreLen = 58.0 * armScale;
  const elbowX = shPivotX + upperLen * axDirX;
  const elbowY = shPivotY + upperLen * axDirY;
  const elbowZ = shPivotZ - 2.4;

  // 10-vertex anatomical arm cross-section builder (CCW looking from +X toward torso, matching shBuf0!)
  // idx: 0=front-upper, 1=front-mid, 2=front-lower, 3=bottom, 4=back-lower,
  //      5=back-mid, 6=back-upper, 7=top-back, 8=top-crown, 9=top-front
  const armAnglesDeg = [32, 0, -34, -90, -146, 180, 148, 118, 90, 62];
  const buildArmRing = (cfg: {
    dist: number;         // distance along arm axis from shPivot
    ryTop: number;        // +Y radius (deltoid / biceps / dorsal forearm)
    ryBot: number;        // -Y radius (axilla / triceps / palmar forearm)
    rzFront: number;      // +Z radius (anterior biceps / cubital / radial)
    rzBack: number;       // -Z radius (posterior deltoid / triceps / olecranon / ulnar)
    yShift?: number;      // vertical centerline curve
    zShift?: number;      // anterior/posterior centerline S-curve
    slantTopX?: number;   // +X pushes top arc distally (deltoid drape / olecranon fan!)
    slantBackX?: number;  // +X pushes rear arc distally (or -X pulls olecranon wider!)
    biceps?: number;      // anterior-superior fullness
    triceps?: number;     // posterior-inferior fullness
    brachio?: number;     // radial-superior forearm brachioradialis curve
    olecranon?: number;   // crisp sculpted rear elbow point (-Z)
    cubital?: number;     // concave anterior elbow hollow (+Z)
    ulnarBump?: number;   // subtle wrist ulnar styloid (-Z)
    protect?: boolean;
  }): number[] => {
    const cx = shPivotX + cfg.dist * axDirX;
    const cy = shPivotY + cfg.dist * axDirY + (cfg.yShift ?? 0);
    const cz = shPivotZ + (cfg.zShift ?? 0);
    const sTop = cfg.slantTopX ?? 0;
    const sBack = cfg.slantBackX ?? 0;
    const bi = cfg.biceps ?? 0;
    const tri = cfg.triceps ?? 0;
    const bra = cfg.brachio ?? 0;
    const ole = cfg.olecranon ?? 0;
    const cub = cfg.cubital ?? 0;
    const uln = cfg.ulnarBump ?? 0;
    const pr = Boolean(cfg.protect);

    return armAnglesDeg.map((deg, idx) => {
      const th = (deg * Math.PI) / 180;
      const czCos = Math.cos(th); // +1 = front (+Z), -1 = back (-Z)
      const sySin = Math.sin(th); // +1 = top (+Y), -1 = bottom (-Y)

      let localY = (sySin >= 0 ? cfg.ryTop : cfg.ryBot) * Math.sign(sySin) * Math.pow(Math.abs(sySin), 0.94);
      let localZ = (czCos >= 0 ? cfg.rzFront : cfg.rzBack) * Math.sign(czCos) * Math.pow(Math.abs(czCos), 0.94);
      let along = sTop * Math.max(0, sySin) + sBack * Math.max(0, -czCos);

      // Sculpted muscle reliefs (zero tube/cylinder uniformity!)
      if (bi !== 0 && (idx === 0 || idx === 9)) {
        localY += bi * 0.65;
        localZ += bi * 0.65;
      }
      if (tri !== 0 && (idx === 4 || idx === 5)) {
        localY -= tri * 0.55;
        localZ -= tri * 0.72;
      }
      if (bra !== 0 && (idx === 0 || idx === 8 || idx === 9)) {
        localY += bra * (idx === 9 ? 0.95 : 0.55);
        localZ += bra * (idx === 0 ? 0.80 : 0.40);
      }
      if (ole !== 0) {
        if (idx === 5) localZ -= ole;
        else if (idx === 4 || idx === 6) localZ -= ole * 0.42;
      }
      if (cub !== 0) {
        if (idx === 1) localZ -= cub;
        else if (idx === 0 || idx === 2) localZ -= cub * 0.35;
      }
      if (uln !== 0 && (idx === 5 || idx === 6)) {
        localZ -= uln * 0.8;
        localY += uln * 0.35;
      }

      const x = cx + along * axDirX + localY * upPerpX;
      const y = cy + along * axDirY + localY * upPerpY;
      const z = cz + localZ;
      return b.addV(x, y, z, false, pr);
    });
  };

  let ua2: number[] = [];
  let el2: number[] = [];
  let wr0: number[] = [];

  // -------------------------------------------------------------------------
  // STEP 17: CONCENTRIC 6->10 SHOULDER-SCAPULA-AXILLA SOCKET & ANATOMICAL UPPER ARM
  // -------------------------------------------------------------------------
  if (step >= 17) {
    // Register torso shoulder-girdle & scapula glide weights (real Scapulohumeral Rhythm!)
    if (nTrVerts.length >= 6) {
      setRig(nTrVerts[2], { wClav: 0.24 });
      setRig(nTrVerts[3], { wClav: 0.42, topCompress: 0.25 });
      setRig(nTrVerts[4], { wClav: 0.28, scapGlide: 0.25 });
    }
    if (clvVerts.length >= 6) {
      setRig(clvVerts[1], { wClav: 0.46 });
      setRig(clvVerts[2], { wClav: 0.88, wSh: 0.08, topCompress: 0.42, shPolish: true });
      setRig(clvVerts[3], { wClav: 1.00, wSh: 0.14, topCompress: 0.85, shPolish: true });
      setRig(clvVerts[4], { wClav: 0.90, wSh: 0.08, topCompress: 0.45, scapGlide: 0.55, shPolish: true });
      setRig(clvVerts[5], { wClav: 0.38, scapGlide: 0.38 });
    }
    setRig(upF1, { wClav: 0.22 });
    setRig(upF2, { wClav: 0.68, wSh: 0.10, axStretch: 0.42, shPolish: true });
    setRig(vArmPit, { wClav: 0.54, wSh: 0.16, axStretch: 0.85, shPolish: true });
    setRig(upB4, { wClav: 0.72, wSh: 0.10, axStretch: 0.48, scapGlide: 0.78, shPolish: true });
    setRig(upB5, { wClav: 0.36, scapGlide: 0.58 });
    if (bustOutVerts.length >= 7) {
      setRig(bustOutVerts[4], { wClav: 0.16, axStretch: 0.18 });
      setRig(bustOutVerts[5], { wClav: 0.34, axStretch: 0.34 });
      setRig(bustOutVerts[6], { wClav: 0.14 });
    }
    if (scapBVerts.length >= 2) {
      setRig(scapBVerts[0], { wClav: 0.50, axStretch: 0.58, scapGlide: 0.85 });
      setRig(scapBVerts[1], { wClav: 0.28, scapGlide: 0.62 });
    }
    if (midBVerts.length >= 2) {
      setRig(midBVerts[0], { wClav: 0.26, axStretch: 0.42, scapGlide: 0.52 });
      setRig(midBVerts[1], { wClav: 0.12, scapGlide: 0.30 });
    }
    if (rib.length >= 5) {
      setRig(rib[3], { wClav: 0.14, axStretch: 0.24 });
      setRig(rib[4], { wClav: 0.10, axStretch: 0.18 });
    }

    // Ring 0 (10v): Concentric shoulder collar refined 6->10 directly off armPort!
    // Top arc [7,8,9] buffers compression; bottom/rear arc [2,3,4,5] unfolds cleanly on overhead raise!
    const shBuf0 = [
      b.addV(32.2 * shScale, -63.4, 3.6, false, false),   // 0: front-upper anterior deltoid
      b.addV(32.4 * shScale, -72.6, 5.2, false, false),   // 1: front-mid pectoralis-deltoid fold
      b.addV(32.2 * shScale, -79.6, 1.0, false, false),   // 2: front-lower anterior axillary fold!
      b.addV(32.4 * shScale, -82.4, -5.8, false, false),  // 3: axillary vault floor (stretches up!)
      b.addV(32.2 * shScale, -79.0, -12.2, false, false), // 4: back-lower latissimus/posterior axilla!
      b.addV(32.4 * shScale, -72.0, -16.2, false, false), // 5: back-mid posterior deltoid/teres
      b.addV(31.8 * shScale, -62.8, -14.6, false, false), // 6: back-upper scapular deltoid
      b.addV(35.0 * shScale, -60.6, -11.4, false, false), // 7: top-back acromion compression buffer!
      b.addV(37.4 * shScale, -60.4, -6.0, false, false),  // 8: crown acromion compression buffer!
      b.addV(35.2 * shScale, -60.8, -0.6, false, false),  // 9: top-front acromion compression buffer!
    ];

    // Exact 100% manifold 6 -> 10 diamond refinement bridging armPort[0..5] -> shBuf0[0..9]
    // armPort = [0:clv2, 1:upF2, 2:vArmPit, 3:upB4, 4:clv4, 5:clv3]
    const [A0, A1, A2, A3, A4, A5] = armPort;
    // Unsplit front pectoral quad (A0 -> A1 => B0 -> B1)
    b.addQuad(A0, A1, shBuf0[1], shBuf0[0], 'shoulder', false);
    // Split front axilla (A1 -> A2 => B1 -> B2 -> B3)
    b.addTri(A1, shBuf0[2], shBuf0[1], 'shoulder');
    b.addTri(A1, A2, shBuf0[2], 'shoulder');
    b.addTri(A2, shBuf0[3], shBuf0[2], 'shoulder');
    // Split rear axilla / latissimus (A2 -> A3 => B3 -> B4 -> B5)
    b.addTri(A2, shBuf0[4], shBuf0[3], 'shoulder');
    b.addTri(A2, A3, shBuf0[4], 'shoulder');
    b.addTri(A3, shBuf0[5], shBuf0[4], 'shoulder');
    // Unsplit rear deltoid/scapula quad (A3 -> A4 => B5 -> B6)
    b.addQuad(A3, A4, shBuf0[6], shBuf0[5], 'shoulder', true);
    // Split rear-top acromion buffer (A4 -> A5 => B6 -> B7 -> B8)
    b.addTri(A4, shBuf0[7], shBuf0[6], 'shoulder');
    b.addTri(A4, A5, shBuf0[7], 'shoulder');
    b.addTri(A5, shBuf0[8], shBuf0[7], 'shoulder');
    // Split front-top acromion buffer (A5 -> A0 => B8 -> B9 -> B0)
    b.addTri(A5, shBuf0[9], shBuf0[8], 'shoulder');
    b.addTri(A5, A0, shBuf0[9], 'shoulder');
    b.addTri(A0, shBuf0[0], shBuf0[9], 'shoulder');

    // Ring 1 (10v): Rounded teardrop deltoid cap (sloping gracefully from acromion into humerus!)
    const shBuf1 = buildArmRing({
      dist: 7.4 * shScale,
      ryTop: 11.4,
      ryBot: 10.6,
      rzFront: 10.6,
      rzBack: 10.6,
      yShift: -0.4,
      zShift: 0.0,
      slantTopX: 1.8,
      biceps: 0.4,
      triceps: 0.5,
    });

    // Ring 2 (10v): Deltoid insertion taper (soft athletic V-taper — zero Barbie ball!)
    const shDeltoid = buildArmRing({
      dist: 15.6 * armScale,
      ryTop: 10.0,
      ryBot: 9.4,
      rzFront: 9.6,
      rzBack: 9.8,
      yShift: -0.6,
      zShift: -0.2,
      slantTopX: 1.2,
      biceps: 0.5,
      triceps: 0.7,
    });

    // Upper Arm Rings (ua0 -> ua1 -> ua2): organic biceps crest, triceps sweep, distal taper!
    const ua0 = buildArmRing({
      dist: 26.0 * armScale,
      ryTop: 9.2,
      ryBot: 9.0,
      rzFront: 9.2,
      rzBack: 9.4,
      yShift: -0.4,
      zShift: -0.5,
      biceps: 0.8,
      triceps: 0.9,
    });

    const ua1 = buildArmRing({
      dist: 39.5 * armScale,
      ryTop: 8.8,
      ryBot: 8.5,
      rzFront: 8.9,
      rzBack: 9.0,
      yShift: -0.2,
      zShift: -1.0,
      biceps: 0.9,
      triceps: 0.8,
    });

    ua2 = buildArmRing({
      dist: 52.5 * armScale,
      ryTop: 8.1,
      ryBot: 7.8,
      rzFront: 8.3,
      rzBack: 8.6,
      yShift: 0.0,
      zShift: -1.6,
      biceps: 0.35,
      triceps: 0.4,
    });

    b.bridgeLoops(shBuf0, shBuf1, 'shoulder', 0, false);
    b.bridgeLoops(shBuf1, shDeltoid, 'shoulder', 1, false);
    b.bridgeLoops(shDeltoid, ua0, 'upperArm', 0, false);
    b.bridgeLoops(ua0, ua1, 'upperArm', 1, false);
    b.bridgeLoops(ua1, ua2, 'upperArm', 0, false);

    // Assign smooth graduated shoulder/deltoid compression & axilla stretch weights
    for (let i = 0; i < 10; i++) {
      const isTop = i === 7 || i === 8 || i === 9;
      const isAx = i === 2 || i === 3 || i === 4;
      const isBack = i === 4 || i === 5 || i === 6;
      setRig(shBuf0[i], {
        wClav: 0.94,
        wSh: isTop ? 0.24 : isAx ? 0.34 : 0.28,
        topCompress: i === 8 ? 1.0 : isTop ? 0.78 : 0,
        axStretch: i === 3 ? 0.92 : isAx ? 0.68 : 0,
        scapGlide: isBack ? 0.42 : 0,
        shPolish: true,
      });
      setRig(shBuf1[i], {
        wClav: 1.0,
        wSh: isTop ? 0.56 : isAx ? 0.66 : 0.60,
        topCompress: i === 8 ? 0.86 : isTop ? 0.62 : 0,
        axStretch: i === 3 ? 0.52 : isAx ? 0.38 : 0,
        shPolish: true,
      });
      setRig(shDeltoid[i], {
        wClav: 1.0,
        wSh: isTop ? 0.84 : 0.88,
        topCompress: isTop ? 0.28 : 0,
        shPolish: true,
      });
      setRig(ua0[i], { wClav: 1.0, wSh: 0.98 });
      setRig(ua1[i], { wClav: 1.0, wSh: 1.0 });
      setRig(ua2[i], { wClav: 1.0, wSh: 1.0 });
    }

    guides.push({
      name: 'Colar Ombro-Escápula (10v)',
      zone: 'shoulder',
      closed: true,
      points: shBuf0.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 18: 3-RING ARTICULATED ANATOMICAL ELBOW (OLECRANON + CUBITAL FOSSA)
  // -------------------------------------------------------------------------
  if (step >= 18) {
    // Ring 0 (10v): Pre-elbow (wider rear olecranon fan for clean 110° flexion!)
    const el0 = buildArmRing({
      dist: 60.0 * armScale,
      ryTop: 7.4,
      ryBot: 7.2,
      rzFront: 7.6,
      rzBack: 8.2,
      zShift: -2.0,
      slantBackX: -1.8, // widens rear triangle fan for clean 110° flexion!
      olecranon: 0.55,
      cubital: 0.40,
    });

    // Ring 1: True elbow joint center (distinct olecranon + subtle cubital hollow)
    const el1 = buildArmRing({
      dist: upperLen,
      ryTop: 7.4,
      ryBot: 7.1,
      rzFront: 7.4,
      rzBack: 8.3,
      zShift: -2.4,
      olecranon: 1.45,
      cubital: 0.70,
      protect: true,
    });

    // Ring 2: Post-elbow / onset of brachioradialis
    el2 = buildArmRing({
      dist: 76.2 * armScale,
      ryTop: 7.6,
      ryBot: 7.2,
      rzFront: 7.7,
      rzBack: 8.0,
      zShift: -2.0,
      slantBackX: 1.8, // completes wide olecranon diamond fan!
      brachio: 0.50,
      olecranon: 0.45,
      cubital: 0.30,
    });

    b.bridgeLoops(ua2, el0, 'elbow', 1, false);
    b.bridgeLoops(el0, el1, 'elbow', 0, false);
    b.bridgeLoops(el1, el2, 'elbow', 1, false);

    for (let i = 0; i < 10; i++) {
      const isRear = i === 4 || i === 5 || i === 6;
      const isFront = i === 0 || i === 1 || i === 2;
      setRig(el0[i], { wClav: 1.0, wSh: 1.0, wElb: 0.16, olecranon: i === 5 ? 0.35 : 0 });
      setRig(el1[i], {
        wClav: 1.0,
        wSh: 1.0,
        wElb: 0.50,
        olecranon: i === 5 ? 1.0 : isRear ? 0.45 : 0,
        cubital: i === 1 ? 1.0 : isFront ? 0.45 : 0,
      });
      setRig(el2[i], { wClav: 1.0, wSh: 1.0, wElb: 0.84, olecranon: i === 5 ? 0.35 : 0 });
    }

    guides.push({
      name: 'Cotovelo (Olécrano & Fossa Cubital)',
      zone: 'elbow',
      closed: true,
      points: el1.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 19: SCULPTED FOREARM (BRACHIORADIALIS CURVE) & OVAL ANATOMICAL WRIST
  // -------------------------------------------------------------------------
  if (step >= 19) {
    // Upper forearm: proud feminine brachioradialis fullness on radial-upper side (ZERO straight cone!)
    const fa0 = buildArmRing({
      dist: 85.0 * armScale,
      ryTop: 7.4,
      ryBot: 7.0,
      rzFront: 7.6,
      rzBack: 7.6,
      yShift: 0.2,
      zShift: -1.3,
      brachio: 1.05,
    });

    // Mid forearm: sleek feminine pronator taper
    const fa1 = buildArmRing({
      dist: 99.5 * armScale,
      ryTop: 6.3,
      ryBot: 6.0,
      rzFront: 6.8,
      rzBack: 6.8,
      yShift: 0.1,
      zShift: -0.6,
      brachio: 0.45,
    });

    // Distal forearm: slender feminine wrist tendons
    const fa2 = buildArmRing({
      dist: 113.5 * armScale,
      ryTop: 4.9,
      ryBot: 4.7,
      rzFront: 5.9,
      rzBack: 5.9,
      yShift: 0.0,
      zShift: 0.0,
    });

    // Oval anatomical wrist (slender dorso-palmar, wider radio-ulnar + subtle ulnar styloid!)
    wr0 = buildArmRing({
      dist: upperLen + foreLen,
      ryTop: 4.2,
      ryBot: 4.0,
      rzFront: 6.1,
      rzBack: 6.0,
      yShift: 0.0,
      zShift: 0.4,
      ulnarBump: 0.65,
      protect: true,
    });

    b.bridgeLoops(el2, fa0, 'forearm', 0, false);
    b.bridgeLoops(fa0, fa1, 'forearm', 1, false);
    b.bridgeLoops(fa1, fa2, 'forearm', 0, false);
    b.bridgeLoops(fa2, wr0, 'forearm', 1, false);

    for (const ring of [fa0, fa1, fa2, wr0]) {
      for (const id of ring) setRig(id, { wClav: 1.0, wSh: 1.0, wElb: 1.0 });
    }

    guides.push({
      name: 'Pulso Oval (Rádio & Ulna)',
      zone: 'forearm',
      closed: true,
      points: wr0.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });
  }

  // -------------------------------------------------------------------------
  // STEP 20: SCULPTED ARCHED PALM, OPPOSABLE THUMB & 4 SEPARATED 3-PHALANX FINGERS
  // -------------------------------------------------------------------------
  if (step >= 20) {
    const wDist = upperLen + foreLen;
    const hBaseX = shPivotX + wDist * axDirX;
    const hBaseY = shPivotY + wDist * axDirY;
    const hBaseZ = shPivotZ + 0.4;

    // Local hand coordinate frame (u = along palm +X, v = dorsal +Y, w = radial +Z toward thumb)
    const addHandV = (u: number, v: number, w: number, protect = true): number => {
      const x = hBaseX + u * axDirX + v * upPerpX;
      const y = hBaseY + u * axDirY + v * upPerpY;
      const z = hBaseZ + w;
      const id = b.addV(x, y, z, false, protect);
      setRig(id, { wClav: 1.0, wSh: 1.0, wElb: 1.0 });
      return id;
    };

    // Ring pm0 (10v): Proximal palm widening — thenar thumb pad (+Z/-Y) & hypothenar (-Z/-Y)
    const pm0 = [
      addHandV(6.6, -1.4, 7.6, false),   // 0: radial mid / thenar ridge
      addHandV(6.8, -4.4, 4.8, false),   // 1: fleshy thenar eminence!
      addHandV(7.0, -3.8, 0.2, false),   // 2: central carpal hollow
      addHandV(6.8, -4.2, -4.2, false),  // 3: hypothenar pad
      addHandV(6.4, -1.6, -7.2, false),  // 4: ulnar edge lower
      addHandV(6.4, 2.0, -7.2, false),   // 5: ulnar edge upper
      addHandV(6.8, 4.0, -4.0, false),   // 6: dorsal ulnar metacarpal
      addHandV(7.0, 4.6, 0.2, false),    // 7: dorsal central arch
      addHandV(6.8, 4.2, 4.4, false),    // 8: dorsal radial metacarpal
      addHandV(6.6, 2.1, 7.4, false),    // 9: radial dorsal edge
    ];

    // Ring pm1 (10v): Mid palm (graceful feminine palm width, soft dorsal arch & palmar cup!)
    const pm1 = [
      addHandV(14.8, -1.0, 9.4, true),   // 0: distal radial / thumb web root
      addHandV(15.0, -4.0, 5.6, false),  // 1: distal thenar curve
      addHandV(15.4, -3.4, 0.4, false),  // 2: gently cupped central palm
      addHandV(15.0, -3.8, -5.0, false), // 3: mid hypothenar
      addHandV(14.4, -1.6, -8.4, false), // 4: ulnar palm border
      addHandV(14.4, 2.0, -8.4, false),  // 5: dorsal ulnar border
      addHandV(15.0, 3.9, -4.6, false),  // 6: 4th-5th metacarpal
      addHandV(15.6, 4.5, 0.4, false),   // 7: 3rd metacarpal dorsal ridge
      addHandV(15.2, 4.1, 5.2, false),   // 8: 2nd metacarpal dorsal ridge
      addHandV(14.6, 2.1, 9.0, true),    // 9: dorsal thumb-index web root
    ];

    // Ring pm2 (10v): Knuckle arch bar (MCP line — subtle curved distal arch)
    const pm2 = [
      addHandV(22.2, -2.3, 8.6, true),   // 0 (P0): index radial palmar pad
      addHandV(23.0, -3.0, 4.3, true),   // 1 (P1): index-middle palmar pad
      addHandV(23.2, -3.1, -0.2, true),  // 2 (P2): middle-ring palmar pad
      addHandV(22.4, -2.9, -4.5, true),  // 3 (P3): ring-pinky palmar pad
      addHandV(20.6, -2.1, -8.5, true),  // 4 (P4): pinky ulnar palmar pad
      addHandV(20.6, 2.1, -8.5, true),   // 5 (D4): pinky knuckle ulnar
      addHandV(22.6, 3.4, -4.5, true),   // 6 (D3): ring-pinky knuckle
      addHandV(23.6, 3.8, -0.2, true),   // 7 (D2): middle knuckle peak!
      addHandV(23.2, 3.6, 4.3, true),    // 8 (D1): index-middle knuckle
      addHandV(22.4, 2.7, 8.6, true),    // 9 (D0): index knuckle radial
    ];

    // Bridge wr0 -> pm0 (all 10 quads)
    b.bridgeLoops(wr0, pm0, 'hand', 0, false);

    // Bridge pm0 -> pm1: SKIP the 2 radial quads i=9 (9->0) & i=0 (0->1) to leave a 100% manifold 6-vert THUMB SOCKET!
    for (let i = 1; i < 9; i++) {
      const ni = (i + 1) % 10;
      b.addQuad(pm0[i], pm0[ni], pm1[ni], pm1[i], 'hand', (i & 1) === 1);
    }

    // Bridge pm1 -> pm2 (all 10 quads)
    b.bridgeLoops(pm1, pm2, 'hand', 0, false);

    // -----------------------------------------------------------------------
    // OPPOSABLE ANATOMICAL THUMB (TRUE ORTHONORMAL PERPENDICULAR CROSS-SECTION — ZERO FLAT BLADE!)
    // -----------------------------------------------------------------------
    const thumbPort = [pm0[9], pm0[0], pm0[1], pm1[1], pm1[0], pm1[9]];
    // Orthonormal local frame perpendicular to thumb ray (ray curves gently forward-distally-downward)
    const makeThumbRing = (
      cu: number, cv: number, cw: number,
      dirU: number, dirV: number, dirW: number,
      rSide: number, rThick: number
    ): number[] => {
      const dl = Math.hypot(dirU, dirV, dirW) || 1;
      const du = dirU / dl, dv = dirV / dl, dw = dirW / dl;
      // Side axis perpendicular to ray in u-w plane (points from proximal to distal side of thumb!)
      const sl = Math.hypot(dw, du) || 1;
      const su = dw / sl, sv = 0, sw = -du / sl;
      // Up axis = dir x side -> guarantees +V (dorsal top of thumb, zero 180° twist!)
      const uu = dv * sw - dw * sv;
      const uv = dw * su - du * sw;
      const uw = du * sv - dv * su;
      const ul = Math.hypot(uu, uv, uw) || 1;
      const tu = uu / ul, tv = uv / ul, tw = uw / ul;

      // 6 rounded oval angles matching thumbPort [0:prox-top, 1:prox-mid, 2:prox-bot, 3:dist-bot, 4:dist-mid, 5:dist-top]
      const cs: Array<[number, number]> = [
        [-0.58,  0.82], // 0: prox-top (matches pm0[9] dorsal)
        [-1.00,  0.00], // 1: prox-mid (matches pm0[0] radial)
        [-0.58, -0.82], // 2: prox-bot (matches pm0[1] palmar)
        [ 0.58, -0.82], // 3: dist-bot (matches pm1[1] palmar)
        [ 1.00,  0.00], // 4: dist-mid (matches pm1[0] radial)
        [ 0.58,  0.82], // 5: dist-top (matches pm1[9] dorsal)
      ];
      return cs.map(([s, t]) =>
        addHandV(
          cu + su * (s * rSide) + tu * (t * rThick),
          cv + sv * (s * rSide) + tv * (t * rThick),
          cw + sw * (s * rSide) + tw * (t * rThick),
          true
        )
      );
    };

    const thBase = makeThumbRing(13.2, -1.3, 12.4, 0.74, -0.22, 0.64, 3.0, 2.7);
    const thMCP  = makeThumbRing(17.6, -2.5, 14.6, 0.82, -0.20, 0.54, 2.5, 2.3);
    const thIP   = makeThumbRing(22.2, -3.5, 16.3, 0.89, -0.18, 0.42, 2.1, 1.9);
    const thDist = makeThumbRing(25.8, -4.3, 17.3, 0.94, -0.16, 0.30, 1.6, 1.5);
    const vThumbTip = addHandV(27.8, -4.7, 17.8, true);

    b.bridgeLoops(thumbPort, thBase, 'hand', 0, false);
    b.bridgeLoops(thBase, thMCP, 'hand', 1, false);
    b.bridgeLoops(thMCP, thIP, 'hand', 0, false);
    b.bridgeLoops(thIP, thDist, 'hand', 1, false);
    for (let i = 0; i < 6; i++) {
      const ni = (i + 1) % 6;
      b.addTri(thDist[i], thDist[ni], vThumbTip, 'hand');
    }

    // -----------------------------------------------------------------------
    // 4 SEPARATED ANATOMICAL FINGERS WITH 3 SLOPED INTERDIGITAL SKIN WEBS & 3 PHALANGES EACH
    // -----------------------------------------------------------------------
    const D = [pm2[9], pm2[8], pm2[7], pm2[6], pm2[5]]; // Dorsal knuckles (radial -> ulnar)
    const P = [pm2[0], pm2[1], pm2[2], pm2[3], pm2[4]]; // Palmar pads (radial -> ulnar)

    interface FingerSpec {
      wR: number;   // radial Z border
      wU: number;   // ulnar Z border
      uBase: number;// MCP knuckle root U
      len: number;  // total finger length (proximal + middle + distal)
      hBase: number;// half thickness at base
      splayW: number;// subtle natural feminine finger fan
      curlV: number;// graceful relaxed anime finger arch downward (-Y)
    }
    const fingerSpecs: FingerSpec[] = [
      { wR: 8.4,  wU: 4.9,  uBase: 24.4, len: 21.0, hBase: 2.15, splayW: 1.2,  curlV: -2.0 }, // 0: Indicador
      { wR: 3.9,  wU: 0.3,  uBase: 25.2, len: 23.6, hBase: 2.25, splayW: 0.2,  curlV: -2.4 }, // 1: Médio (mais longo)
      { wR: -0.7, wU: -4.1, uBase: 24.4, len: 21.4, hBase: 2.10, splayW: -0.7, curlV: -2.7 }, // 2: Anelar
      { wR: -5.1, wU: -8.1, uBase: 22.8, len: 16.8, hBase: 1.85, splayW: -1.8, curlV: -3.0 }, // 3: Mindinho
    ];

    const dR: number[] = [];
    const dU: number[] = [];
    const pR: number[] = [];
    const pU: number[] = [];

    for (let f = 0; f < 4; f++) {
      const fs = fingerSpecs[f];
      dR.push(addHandV(fs.uBase, fs.hBase, fs.wR, true));
      dU.push(addHandV(fs.uBase, fs.hBase, fs.wU, true));
      pR.push(addHandV(fs.uBase - 0.3, -fs.hBase, fs.wR, true));
      pU.push(addHandV(fs.uBase - 0.3, -fs.hBase, fs.wU, true));
    }

    // Dorsal knuckle roof (facing +Y outward)
    for (let f = 0; f < 4; f++) {
      b.addQuad(D[f + 1], D[f], dR[f], dU[f], 'hand', (f & 1) === 1);
    }
    for (let k = 1; k <= 3; k++) {
      b.addTri(D[k], dU[k - 1], dR[k], 'hand');
    }

    // Palmar knuckle pad (facing -Y outward)
    for (let f = 0; f < 4; f++) {
      b.addQuad(P[f], P[f + 1], pU[f], pR[f], 'hand', (f & 1) === 0);
    }
    for (let k = 1; k <= 3; k++) {
      b.addTri(P[k], pR[k], pU[k - 1], 'hand');
    }

    // Radial side of Index & Ulnar side of Pinky
    b.addQuad(D[0], P[0], pR[0], dR[0], 'hand', false);
    b.addQuad(P[4], D[4], dU[3], pU[3], 'hand', false);

    // 3 sloped interdigital skin webs cleanly separating the 4 fingers!
    for (let k = 1; k <= 3; k++) {
      b.addQuad(dR[k], dU[k - 1], pU[k - 1], pR[k], 'hand', false);
    }

    // Extrude all 4 articulated fingers (MCP -> PIP -> DIP -> Distal Pad -> Rounded Fingertip!)
    for (let f = 0; f < 4; f++) {
      const fs = fingerSpecs[f];
      const sock = [dR[f], pR[f], pU[f], dU[f]];
      const wMid0 = (fs.wR + fs.wU) * 0.5;
      const hw0 = (fs.wR - fs.wU) * 0.5;

      const makePhalanx = (t: number, widthScale: number, thickScale: number, vArc: number): number[] => {
        const u = fs.uBase + fs.len * t;
        const wc = wMid0 + fs.splayW * t;
        const hw = hw0 * widthScale;
        const hh = fs.hBase * thickScale;
        return [
          addHandV(u, vArc + hh, wc + hw, true),  // dorsal-radial
          addHandV(u, vArc - hh, wc + hw, true),  // palmar-radial
          addHandV(u, vArc - hh, wc - hw, true),  // palmar-ulnar
          addHandV(u, vArc + hh, wc - hw, true),  // dorsal-ulnar
        ];
      };

      const pip  = makePhalanx(0.42, 0.88, 0.86, fs.curlV * 0.28);
      const dip  = makePhalanx(0.74, 0.74, 0.72, fs.curlV * 0.68);
      const dist = makePhalanx(0.92, 0.56, 0.54, fs.curlV * 0.92);
      const vTip = addHandV(fs.uBase + fs.len, fs.curlV, wMid0 + fs.splayW, true);

      b.bridgeLoops(sock, pip, 'hand', f & 1, false);
      b.bridgeLoops(pip, dip, 'hand', (f + 1) & 1, false);
      b.bridgeLoops(dip, dist, 'hand', f & 1, false);
      for (let i = 0; i < 4; i++) {
        const ni = (i + 1) % 4;
        b.addTri(dist[i], dist[ni], vTip, 'hand');
      }
    }

    guides.push({
      name: 'Arco dos Nós & 5 Dedos',
      zone: 'hand',
      closed: true,
      points: pm2.map((id) => {
        const vt = b.verts[id];
        return [vt.x, vt.y, vt.z];
      }),
    });

    // Global feature-preserving tangential polish across the completed full body before pose articulation
    const relaxIters = Math.round(lerp(0, 6, p.remeshStrength));
    const relaxLam = lerp(0.0, 0.28, p.remeshStrength);
    b.tangentialRelax(relaxIters, relaxLam);
  }

  const { verts, tris, triZones, remap, mirrorMap, audit } = b.mirrorAndAudit(step);

  // =========================================================================
  // REAL BIOMECHANICAL SHOULDER-SCAPULA-ELBOW ARTICULATION (ASYMMETRIC PER SIDE!)
  // Left (+X): default side-extended | Right (-X): default overhead raised!
  // Includes real Scapulohumeral Rhythm + Humeral External Rotation on overhead raise!
  // =========================================================================
  if (step >= 17) {
    const applyArmPoseSide = (side: 1 | -1, raiseVal: number, elbowBendVal: number) => {
      const clampedRaise = clamp(raiseVal, -0.52, 1.0);
      const clampedElbow = clamp(elbowBendVal, 0.0, 1.0);
      if (Math.abs(clampedRaise) < 1e-3 && clampedElbow < 1e-3) return;

      const totalDeg = clampedRaise >= 0 ? clampedRaise * 74.0 : clampedRaise * 84.0;
      const clavDeg = clampedRaise >= 0 ? totalDeg * 0.28 : totalDeg * 0.14;
      const ghDeg = totalDeg - clavDeg;
      const raisePos = Math.max(0, clampedRaise);

      const clavRad = (clavDeg * Math.PI) / 180;
      const ghRad = (ghDeg * Math.PI) / 180;
      const elbRad = (clampedElbow * 112.0 * Math.PI) / 180;

      const rotXY = (px: number, py: number, ox: number, oy: number, ang: number): [number, number] => {
        const dx = px - ox;
        const dy = py - oy;
        const c = Math.cos(ang);
        const s = Math.sin(ang) * side;
        return [ox + dx * c - dy * s, oy + dx * s + dy * c];
      };

      const rotAxis = (
        px: number, py: number, pz: number,
        ox: number, oy: number, oz: number,
        ax: number, ay: number, az: number,
        ang: number
      ): [number, number, number] => {
        const vx = px - ox, vy = py - oy, vz = pz - oz;
        const c = Math.cos(ang), s = Math.sin(ang);
        const dot = vx * ax + vy * ay + vz * az;
        const cx = ay * vz - az * vy;
        const cy = az * vx - ax * vz;
        const cz = ax * vy - ay * vx;
        return [
          ox + vx * c + cx * s + ax * dot * (1 - c),
          oy + vy * c + cy * s + ay * dot * (1 - c),
          oz + vz * c + cz * s + az * dot * (1 - c),
        ];
      };

      const scPivotX = side * 3.0;
      const scPivotY = -57.4;
      const ghRestX = side * shPivotX;
      const ghRestY = shPivotY;
      const ghRestZ = shPivotZ;

      const [ghCurX, ghCurY] = rotXY(ghRestX, ghRestY, scPivotX, scPivotY, clavRad);
      const ghCurZ = ghRestZ - raisePos * 2.4;

      const [elAfterClavX, elAfterClavY] = rotXY(side * elbowX, elbowY, scPivotX, scPivotY, clavRad);
      const [elCurX, elCurY] = rotXY(elAfterClavX, elAfterClavY, ghCurX, ghCurY, ghRad);
      const elCurZ = elbowZ - raisePos * 2.0;

      const upperDirX = elCurX - ghCurX;
      const upperDirY = elCurY - ghCurY;
      const upperLenCur = Math.hypot(upperDirX, upperDirY) || 1;
      const uHatX = upperDirX / upperLenCur;
      const uHatY = upperDirY / upperLenCur;

      // Anatomical humeral external rotation during overhead raise (rotates cubital crease inward toward head
      // and olecranon cleanly outward so Palma Alto bends along the true elbow hinge with ZERO twist pinch!)
      const bendInwardW = clamp((clampedRaise - 0.25) / 0.55, 0, 1);
      // Roll angle around uHat: rotates +Z (anterior cubital) toward inPerp = (-uHatY*side, uHatX*side, 0)
      const humRollRad = bendInwardW * (72 * Math.PI / 180) * (-side);

      const inPerpX = -uHatY * side;
      const inPerpY = uHatX * side;
      const targetBendX = inPerpX * bendInwardW;
      const targetBendY = inPerpY * bendInwardW;
      const targetBendZ = 1.0 - bendInwardW * 0.85;
      const tbLen = Math.hypot(targetBendX, targetBendY, targetBendZ) || 1;
      const bHatX = targetBendX / tbLen;
      const bHatY = targetBendY / tbLen;
      const bHatZ = targetBendZ / tbLen;

      let eAxX = uHatY * bHatZ;
      let eAxY = -uHatX * bHatZ;
      let eAxZ = uHatX * bHatY - uHatY * bHatX;
      const eAxLen = Math.hypot(eAxX, eAxY, eAxZ) || 1;
      eAxX /= eAxLen;
      eAxY /= eAxLen;
      eAxZ /= eAxLen;

      const polishIndices: number[] = [];

      for (const [origHalfIdx, rig] of halfRig.entries()) {
        const compactIdx = remap[origHalfIdx];
        if (compactIdx < 0) continue;
        const fullIdx = side === 1 ? compactIdx : mirrorMap[compactIdx];
        if (fullIdx < 0 || verts[fullIdx].sym) continue;

        const v = verts[fullIdx];
        let x = v.x;
        let y = v.y;
        let z = v.z;

        // 1. Clavicle & Scapula Girdle Rotation + Slight Posterior Retraction
        if (rig.wClav > 0) {
          const [nx, ny] = rotXY(x, y, scPivotX, scPivotY, clavRad * rig.wClav);
          x = nx;
          y = ny;
          z -= raisePos * 2.4 * rig.wClav;
        }

        // 2. Scapula Upward/Lateral Glide & Latissimus/Axilla Diagonal Stretch
        if (raisePos > 0 && rig.scapGlide > 0) {
          x += side * raisePos * 2.2 * rig.scapGlide;
          y += raisePos * 3.4 * rig.scapGlide;
          z -= raisePos * 0.9 * rig.scapGlide;
        }
        if (raisePos > 0 && rig.axStretch > 0) {
          x += side * raisePos * 3.2 * rig.axStretch;
          y += raisePos * 5.2 * rig.axStretch;
        }

        // 3. Glenohumeral Shoulder Rotation (graduated smoothly across 3 concentric buffer rings!)
        if (rig.wSh > 0) {
          const [nx, ny] = rotXY(x, y, ghCurX, ghCurY, ghRad * rig.wSh);
          x = nx;
          y = ny;
        }

        // 3b. Smooth anatomical humeral external rotation (graduated past deltoid insertion — zero candy-wrapper!)
        if (Math.abs(humRollRad) > 1e-4 && rig.wSh > 0.55) {
          const rollW = clamp((rig.wSh - 0.55) / 0.45, 0, 1);
          const [rx, ry, rz] = rotAxis(x, y, z, ghCurX, ghCurY, ghCurZ, uHatX, uHatY, 0, humRollRad * rollW);
          x = rx;
          y = ry;
          z = rz;
        }

        // 4. Upper Deltoid / Trapezius Compression Dome Safeguard
        if (raisePos > 0 && rig.topCompress > 0) {
          x += side * raisePos * 2.4 * rig.topCompress;
          y += raisePos * 3.6 * rig.topCompress;
        }

        // 5. 3-Ring Articulated Elbow Flexion + Olecranon Expansion & Cubital Anti-Pinch
        if (elbRad > 1e-4 && rig.wElb > 0) {
          const [nx, ny, nz] = rotAxis(x, y, z, elCurX, elCurY, elCurZ, eAxX, eAxY, eAxZ, elbRad * rig.wElb);
          x = nx;
          y = ny;
          z = nz;
          if (rig.olecranon > 0) {
            x -= bHatX * clampedElbow * 2.0 * rig.olecranon;
            y -= bHatY * clampedElbow * 2.0 * rig.olecranon;
            z -= bHatZ * clampedElbow * 2.0 * rig.olecranon;
          }
          if (rig.cubital > 0) {
            // Smooth anti-pinch cushion inside the bending cubital fold
            x += bHatX * clampedElbow * 2.0 * rig.cubital;
            y += bHatY * clampedElbow * 2.0 * rig.cubital;
            z += bHatZ * clampedElbow * 2.0 * rig.cubital;
          }
        }

        v.x = x;
        v.y = y;
        v.z = z;
        if (
          (rig.shPolish && Math.abs(totalDeg) > 12) ||
          (clampedElbow > 0.35 && rig.wElb > 0.1 && rig.wElb < 0.9)
        ) {
          polishIndices.push(fullIdx);
        }
      }

      // 6. Local 2-iter tangent-plane polish on raised shoulder & deeply bent elbow transition rings
      if (polishIndices.length > 0) {
        const polishSet = new Set(polishIndices);
        const adj = new Map<number, number[]>();
        for (const id of polishIndices) adj.set(id, []);
        for (let fi = 0; fi < tris.length; fi++) {
          const [a, bI, c] = tris[fi];
          const pairs: Array<[number, number]> = [[a, bI], [bI, c], [c, a]];
          for (const [u, vI] of pairs) {
            if (polishSet.has(u)) {
              const list = adj.get(u)!;
              if (!list.includes(vI)) list.push(vI);
            }
            if (polishSet.has(vI)) {
              const list = adj.get(vI)!;
              if (!list.includes(u)) list.push(u);
            }
          }
        }
        for (let iter = 0; iter < 2; iter++) {
          const nextPos = new Map<number, [number, number, number]>();
          for (const id of polishIndices) {
            const nbrs = adj.get(id)!;
            if (nbrs.length < 3) continue;
            let ax = 0, ay = 0, az = 0;
            for (const nb of nbrs) {
              ax += verts[nb].x;
              ay += verts[nb].y;
              az += verts[nb].z;
            }
            const inv = 1 / nbrs.length;
            const lam = 0.24 * Math.max(clamp(Math.abs(totalDeg) / 60, 0, 1), clampedElbow * 0.85);
            nextPos.set(id, [
              lerp(verts[id].x, ax * inv, lam),
              lerp(verts[id].y, ay * inv, lam),
              lerp(verts[id].z, az * inv, lam),
            ]);
          }
          for (const [id, np] of nextPos.entries()) {
            verts[id].x = np[0];
            verts[id].y = np[1];
            verts[id].z = np[2];
          }
        }
      }
    };

    applyArmPoseSide(1, p.leftArmRaise, p.leftElbowBend);
    applyArmPoseSide(-1, p.rightArmRaise, p.rightElbowBend);

    // Refresh bounding box dimensions in audit after arm articulation
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
    audit.width = Number.isFinite(maxX - minX) ? Number((maxX - minX).toFixed(1)) : 0;
    audit.height = Number.isFinite(maxY - minY) ? Number((maxY - minY).toFixed(1)) : 0;
    audit.depth = Number.isFinite(maxZ - minZ) ? Number((maxZ - minZ).toFixed(1)) : 0;
  }

  const faces: FacePoly[] = tris.map((t) => ({ v: [t[0], t[1], t[2]], block: 'head' }));

  const pt = (id: number): [number, number, number] => {
    const v = b.verts[id];
    return [v.x, v.y, v.z];
  };

  const nt = b.verts[vNoseTip];
  const sn = b.verts[vSubnasale];
  const mc = b.verts[vMouthSeam];
  const ct = b.verts[vChinTip];
  const blushVert = b.verts[eyeOuter[2]];

  const landmarks: ProceduralHeadLandmarks = {
    eyeInnerL: eyeInner.map(pt),
    eyeOuterL: eyeOuter.map(pt),
    mouthUpperL: [pt(vLipUp), pt(vLipUpSide), pt(vMouthCorner)],
    mouthSeamL: [pt(vMouthSeam), pt(vMouthSeamSide), pt(vMouthCorner)],
    mouthLowerL: [pt(vLipLo), pt(vLipLoSide), pt(vMouthCorner)],
    cheekBlushL: [blushVert.x + 1.2, blushVert.y + 0.8, blushVert.z],
    noseTip: [nt.x, nt.y, nt.z],
    subnasale: [sn.x, sn.y, sn.z],
  };

  return {
    verts,
    tris,
    triZones,
    guides,
    audit,
    eyeCenterL: [eyeCx, eyeCy, 23.8 - eyeRecess * 0.4],
    eyeRadiusXY: [eyeRx, eyeRy],
    noseTip: [nt.x, nt.y, nt.z],
    mouthCenter: [mc.x, mc.y, mc.z],
    chinTip: [ct.x, ct.y, ct.z],
    landmarks,
    rawMesh: { verts, faces },
  };
}
