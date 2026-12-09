import type {
  BodyAndHandRig,
  FaceExpressionId,
  FacePoly,
  FacePoseState,
  FaceRigMeta,
  FaceSideEyeRig,
  FingerRigMeta,
  FreckleAnchor,
  HandPoseState,
  HandPresetId,
  HandSideRig,
  HandTopologyStats,
  LegSideRig,
  MeshShell,
  RawMesh,
  SurfaceAnchor,
  Vec3,
  Vertex3D,
} from './types';

function gauss(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / sigma;
  return Math.exp(-0.5 * d * d);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vLen(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function vNorm(a: Vec3): Vec3 {
  const l = vLen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function vDist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function vLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export const HAND_PRESETS: Record<
  Exclude<HandPresetId, 'personalizada'>,
  Omit<HandPoseState, 'preset' | 'animate'>
> = {
  relaxada: {
    thumb: 0.16,
    index: 0.14,
    middle: 0.2,
    ring: 0.26,
    pinky: 0.32,
    spread: 0.08,
    wristFlex: 4,
    wristTwist: 0,
  },
  aberta: {
    thumb: 0.0,
    index: 0.0,
    middle: 0.0,
    ring: 0.0,
    pinky: 0.0,
    spread: 0.72,
    wristFlex: -8,
    wristTwist: 12,
  },
  punho: {
    thumb: 0.82,
    index: 0.94,
    middle: 0.96,
    ring: 0.98,
    pinky: 0.98,
    spread: -0.08,
    wristFlex: 6,
    wristTwist: -10,
  },
  apontar: {
    thumb: 0.68,
    index: 0.02,
    middle: 0.92,
    ring: 0.95,
    pinky: 0.96,
    spread: 0.05,
    wristFlex: -4,
    wristTwist: 8,
  },
  pinca: {
    thumb: 0.56,
    index: 0.58,
    middle: 0.24,
    ring: 0.3,
    pinky: 0.36,
    spread: 0.18,
    wristFlex: 10,
    wristTwist: 16,
  },
};

export const DEFAULT_HAND_POSE: HandPoseState = {
  preset: 'relaxada',
  ...HAND_PRESETS.relaxada,
  animate: false,
};

export const FACE_PRESETS: Record<
  Exclude<FaceExpressionId, 'personalizada'>,
  Omit<FacePoseState, 'preset' | 'headYaw' | 'autoBlink'>
> = {
  neutra: {
    smile: 0.08,
    mouthOpen: 0.0,
    brow: 0.0,
    blink: 0.0,
  },
  sorriso: {
    smile: 0.72,
    mouthOpen: 0.14,
    brow: 0.18,
    blink: 0.05,
  },
  falando: {
    smile: 0.18,
    mouthOpen: 0.56,
    brow: 0.14,
    blink: 0.02,
  },
  alegre: {
    smile: 1.0,
    mouthOpen: 0.36,
    brow: 0.35,
    blink: 0.1,
  },
  foco: {
    smile: 0.0,
    mouthOpen: 0.0,
    brow: -0.68,
    blink: 0.14,
  },
  surpresa: {
    smile: 0.12,
    mouthOpen: 0.58,
    brow: 0.92,
    blink: 0.0,
  },
};

export const DEFAULT_FACE_POSE: FacePoseState = {
  preset: 'neutra',
  ...FACE_PRESETS.neutra,
  headYaw: 0,
  autoBlink: true,
};

/**
 * Anatomically sculpts the base 1650v head & jawline to match the Loomis / Fortiche
 * planar head study: visible mandibular gonion (no overly narrow taper), 2/3 lateral
 * temporal cut, high zygomatic cheekbones with subtle buccal hollow, crisp straight
 * nose bridge & refined tip, full sculpted lips, mentolabial cleft & structured chin,
 * plus supraorbital brow ridge and recessed eye sockets.
 * Preserves 100% left-right symmetry and manifold topology.
 */
export function applyLoomisHeadSculpt(mesh: RawMesh): RawMesh {
  const newVerts: Vertex3D[] = mesh.verts.map((v) => {
    let x = v.x;
    let y = v.y;
    let z = v.z;

    if (y > 84) {
      const ax = Math.abs(x);
      const sx = x >= 0 ? 1 : -1;
      const headMask = smoothstep(86, 98, y);

      // 1. Visible Mandibular Gonion ("gonion visível, sem afunilar")
      const gonionMask =
        gauss(y, 111.5, 7.2) * gauss(z, -6.5, 9.2) * smoothstep(8.0, 17.5, ax) * headMask;
      x += sx * gonionMask * 3.15;
      y -= gonionMask * 1.35;
      z -= gonionMask * 0.65;

      // Clean jawline edge running from gonion forward toward chin
      const jawEdgeMask =
        gauss(y, 105.5, 5.2) * smoothstep(-10, 14, z) * smoothstep(4.5, 13.0, ax) * headMask;
      x += sx * jawEdgeMask * 1.15;
      y -= jawEdgeMask * 0.55;

      // 2. Lateral Temporal Cut ("corte temporal lateral 2/3") + cranial crown balance
      const temporalMask =
        gauss(y, 152.5, 11.5) * smoothstep(16.5, 25.5, ax) * smoothstep(-16, 12, z) * headMask;
      x -= sx * temporalMask * 1.55;

      const crownLift = smoothstep(162, 179, y) * headMask;
      y += crownLift * 1.35;

      // 3. High Sculpted Cheekbones (Zygomatic Arch) + Subtle Buccal Hollow
      const cheekBoneMask =
        gauss(y, 127.8, 5.4) * gauss(ax, 20.5, 5.8) * smoothstep(2, 16, z) * headMask;
      x += sx * cheekBoneMask * 1.75;
      z += cheekBoneMask * 1.35;
      y += cheekBoneMask * 0.55;

      const buccalMask =
        gauss(y, 116.2, 5.2) * gauss(ax, 17.2, 4.6) * smoothstep(4, 18, z) * headMask;
      x -= sx * buccalMask * 1.25;
      z -= buccalMask * 0.55;

      // 4. Supraorbital Brow Ridge & Deep Anatomical Orbital Socket
      const browRidgeMask =
        gauss(y, 141.2, 3.6) * smoothstep(3.0, 10.5, ax) * smoothstep(24.5, 17.5, ax) * smoothstep(14, 24, z);
      z += browRidgeMask * 1.45;
      y += browRidgeMask * 0.35;

      const orbitRecess =
        gauss(y, 133.6, 3.6) * gauss(ax, 14.5, 5.4) * smoothstep(14, 21, z);
      z -= orbitRecess * 0.85;

      // 5. Sculpted Fortiche Nose (clean radix, narrow straight bridge, projecting refined tip, subnasale)
      if (ax < 9.5 && y >= 114 && y <= 139 && z > 20) {
        const radixMask = gauss(y, 133.4, 2.2) * gauss(ax, 0, 3.2) * smoothstep(22, 27, z);
        z -= radixMask * 0.95;

        const bridgeMask = gauss(y, 126.8, 4.2) * gauss(ax, 0, 3.0) * smoothstep(24, 29, z);
        z += bridgeMask * 1.25;
        x -= sx * bridgeMask * smoothstep(0.6, 3.0, ax) * 0.42;

        const tipMask = gauss(y, 120.8, 2.5) * gauss(ax, 0, 3.4) * smoothstep(26, 31, z);
        z += tipMask * 2.75;
        y += tipMask * 0.65;

        const alarMask = gauss(y, 118.4, 2.1) * gauss(ax, 4.8, 2.0) * smoothstep(22, 27, z);
        x += sx * alarMask * 0.65;
        z += alarMask * 0.45;

        const subnasaleMask = gauss(y, 116.2, 1.5) * gauss(ax, 0, 3.8) * smoothstep(23, 27, z);
        z -= subnasaleMask * 0.85;
      }

      // 6. Full Sculpted Fortiche Lips, Mentolabial Cleft & Structured Chin
      if (ax < 12.5 && y >= 97 && y <= 116.5 && z > 15) {
        // Subtle mouth widening toward Fortiche proportions
        const mouthWideMask = gauss(y, 110.9, 3.2) * gauss(ax, 5.8, 3.0) * smoothstep(19, 24, z);
        x += sx * mouthWideMask * 1.2;

        // Upper lip Cupid's bow projection
        const upLipMask = gauss(y, 112.4, 1.6) * gauss(ax, 0, 4.8) * smoothstep(21, 26, z);
        z += upLipMask * 1.25;
        y += upLipMask * 0.35;

        // Fuller pillowy lower lip cushion
        const loLipMask = gauss(y, 108.4, 1.8) * gauss(ax, 0, 4.6) * smoothstep(20, 25, z);
        z += loLipMask * 2.15;
        y -= loLipMask * 0.4;

        // Mentolabial shadow cleft directly beneath lower lip
        const cleftMask = gauss(y, 105.4, 1.45) * gauss(ax, 0, 5.2) * smoothstep(19, 24, z);
        z -= cleftMask * 1.45;

        // Structured, balanced chin (aligned with Loomis profile, not receding)
        const chinMask = gauss(y, 101.6, 2.8) * gauss(ax, 0, 5.8) * smoothstep(16, 23, z);
        z += chinMask * 2.35;
        y -= chinMask * 0.55;
        // Subtle squared-off chin pad (less pointy)
        const chinSquare = gauss(y, 101.6, 2.4) * gauss(ax, 3.4, 2.2) * smoothstep(17, 22, z);
        x += sx * chinSquare * 0.55;
      }

      // 7. Sleek Neck & Clavicle Transition (clean Fortiche neck cylinder)
      const neckMask = gauss(y, 92, 6.5) * smoothstep(10, 17, ax) * smoothstep(-18, 6, z);
      x -= sx * neckMask * 0.55;
    }

    return { x, y, z, sym: v.sym };
  });

  return {
    verts: newVerts,
    faces: mesh.faces,
  };
}

/**
 * High-precision 3D polygon head sculpt tailored to the 3-view character reference turnaround
 * (Front, 3/4, Profile): sleek heart-oval jawline with slimmed buccal cheeks, delicate V-chin
 * & sharp under-chin angle, high luminous cheekbones, smooth feminine forehead, petite slightly
 * upturned button nose, lush Cupid's-bow lips with crisp mentolabial hollow, framed eye sockets,
 * and a slender graceful neck. Runs directly on subdivided head polygons (100% symmetric & manifold).
 */
export function applyReferenceFaceSculpt(mesh: RawMesh): void {
  const verts = mesh.verts;
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    let x = v.x;
    let y = v.y;
    let z = v.z;

    if (y > 76) {
      const ax = Math.abs(x);
      const sx = x >= 0 ? 1 : -1;
      const headMask = smoothstep(82, 95, y);

      // 1. Sleek Heart-Oval Jawline & Youthful Soft Cheeks (sleek without hollowing!)
      const jowlSlim =
        gauss(y, 111.5, 8.5) * smoothstep(7.5, 18.0, ax) * smoothstep(-10, 16, z) * headMask;
      x -= sx * jowlSlim * 1.45;
      z -= jowlSlim * 0.4;

      // Smooth jawline taper from below ear toward delicate chin
      const jawTaper =
        gauss(y, 105.2, 6.2) * smoothstep(4.2, 15.5, ax) * smoothstep(-10, 18, z) * headMask;
      x -= sx * jawTaper * 1.35;
      y += jawTaper * 0.35;

      // 2. Delicate Feminine Rounded-V Chin & Clean Under-Chin Profile Sweep
      const chinSideTaper =
        gauss(y, 102.0, 4.8) * gauss(ax, 8.2, 4.8) * smoothstep(8, 20, z) * headMask;
      x -= sx * chinSideTaper * 0.95;

      const chinTip =
        gauss(y, 101.6, 3.6) * gauss(ax, 0, 5.8) * smoothstep(14, 22, z) * headMask;
      z += chinTip * 1.15;
      y -= chinTip * 0.55;

      // Clean submental sweep underneath jaw/chin into slender neck
      const submental =
        gauss(y, 99.0, 4.6) * gauss(ax, 0, 14.0) * smoothstep(-6, 13, z) * smoothstep(22, 12, z);
      y += submental * 1.65;
      z -= submental * 0.85;

      // 3. High Luminous Zygomatic Cheekbones (smooth soft youthful curve in Front & 3/4)
      const cheekbone =
        gauss(y, 125.5, 6.2) * gauss(ax, 18.5, 6.2) * smoothstep(4, 18, z) * headMask;
      x += sx * cheekbone * 0.55;
      z += cheekbone * 0.95;
      y += cheekbone * 0.35;

      // Subtle youthful cheek fullness (prevents hollow gaunt dip below cheekbone)
      const subMalar =
        gauss(y, 117.0, 5.5) * gauss(ax, 16.5, 5.2) * smoothstep(4, 18, z) * headMask;
      x -= sx * subMalar * 0.25;
      z -= subMalar * 0.15;

      // 4. Gently Sloped Feminine Forehead & Sleek Temples (matches reference side profile!)
      const upperForeheadSlope =
        gauss(y, 160.5, 10.5) * gauss(ax, 0, 18.0) * smoothstep(12, 26, z) * headMask;
      z -= upperForeheadSlope * 0.95;

      const templeSleek =
        gauss(y, 147.0, 11.5) * smoothstep(17.5, 26.0, ax) * smoothstep(-10, 14, z) * headMask;
      x -= sx * templeSleek * 0.95;

      // 5. Softly Framed Brow Arch & Gentle Orbital Depth
      const browArch =
        gauss(y, 141.5, 3.8) * smoothstep(4.5, 11.5, ax) * smoothstep(23.5, 16.5, ax) * smoothstep(14, 24, z);
      z += browArch * 0.55;
      y += browArch * 0.28;

      const eyeOrbit =
        gauss(y, 133.6, 4.2) * gauss(ax, 13.8, 5.6) * smoothstep(14, 22, z);
      z -= eyeOrbit * 0.35;

      // 6. Petite, Softly Upturned Button Nose (clean, gentle profile curve — zero spike!)
      if (ax < 10.5 && y >= 114 && y <= 140 && z > 18) {
        // Gentle radix concavity between eyes
        const radix = gauss(y, 132.5, 3.2) * gauss(ax, 0, 4.2) * smoothstep(20, 26, z);
        z -= radix * 0.65;

        // Soft slightly concave bridge
        const bridge = gauss(y, 126.8, 3.6) * gauss(ax, 0, 3.6) * smoothstep(22, 28, z);
        z -= bridge * 0.25;
        x -= sx * bridge * smoothstep(0.6, 3.4, ax) * 0.45;

        // Petite gently upturned rounded button tip
        const tip = gauss(y, 121.6, 3.2) * gauss(ax, 0, 4.2) * smoothstep(24, 30, z);
        z += tip * 0.85;
        y += tip * 0.65;

        // Dainty soft nasal wings
        const alar = gauss(y, 118.6, 2.4) * gauss(ax, 4.8, 2.4) * smoothstep(20, 27, z);
        x -= sx * alar * 0.28;
        z += alar * 0.22;

        // Gentle subnasale curve into upper philtrum
        const subnasale = gauss(y, 116.2, 2.2) * gauss(ax, 0, 4.4) * smoothstep(21, 27, z);
        z -= subnasale * 0.45;
      }

      // 7. Smooth Full Cupid's-Bow Lips & Soft Mentolabial Curve (natural closed silhouette)
      if (ax < 12.5 && y >= 102 && y <= 116.5 && z > 15) {
        const upLip = gauss(y, 112.4, 2.2) * gauss(ax, 0, 5.6) * smoothstep(19, 25, z);
        z += upLip * 0.72;
        y += upLip * 0.18;

        const loLip = gauss(y, 108.6, 2.3) * gauss(ax, 0, 5.4) * smoothstep(18, 24, z);
        z += loLip * 0.95;
        y -= loLip * 0.12;

        const mentoHollow = gauss(y, 105.2, 2.1) * gauss(ax, 0, 5.8) * smoothstep(17, 23, z);
        z -= mentoHollow * 0.52;
      }

      // 8. Slender Graceful Swan Neck (matches reference sheet neck-to-head ratio!)
      const neckSlim =
        gauss(y, 92.5, 8.6) * smoothstep(5.5, 15.0, ax) * smoothstep(106, 97, y) * smoothstep(76, 84, y);
      x -= sx * neckSlim * 1.55;
      z -= neckSlim * 0.45;
    }

    v.x = x;
    v.y = y;
    v.z = z;
  }
}

/**
 * Internal helper: manifold, T-junction-free selective Loop subdivision on any subset of triangles.
 */
export function subdivideSelectedTriangles(
  mesh: RawMesh,
  selectFace: (cx: number, cy: number, cz: number, acx: number) => boolean,
  smoothK = 0.42
): RawMesh {
  const triFaces: Array<{ v: [number, number, number]; block: string }> = [];
  const otherFaces: FacePoly[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const face = mesh.faces[fi];
    const fv = face.v;
    if (fv.length === 3) {
      triFaces.push({ v: [fv[0], fv[1], fv[2]], block: face.block || 'body' });
    } else {
      for (let k = 1; k < fv.length - 1; k++) {
        triFaces.push({ v: [fv[0], fv[k], fv[k + 1]], block: face.block || 'body' });
      }
    }
  }

  const V = mesh.verts.length;
  const F = triFaces.length;
  const selected = new Uint8Array(F);
  let selectedCount = 0;

  for (let fi = 0; fi < F; fi++) {
    const [a, b, c] = triFaces[fi].v;
    const va = mesh.verts[a];
    const vb = mesh.verts[b];
    const vc = mesh.verts[c];
    const cx = (va.x + vb.x + vc.x) / 3;
    const cy = (va.y + vb.y + vc.y) / 3;
    const cz = (va.z + vb.z + vc.z) / 3;
    const acx = Math.abs(cx);

    if (selectFace(cx, cy, cz, acx)) {
      selected[fi] = 1;
      selectedCount++;
    }
  }

  if (selectedCount === 0) {
    return mesh;
  }

  interface EdgeInfo {
    a: number;
    b: number;
    faces: number[];
    opp: number[];
    split: boolean;
    midIdx: number;
  }

  const edgeMap = new Map<string, EdgeInfo>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const vNeighbors: Array<Set<number>> = Array.from({ length: V }, () => new Set());
  const vAllSelected = new Uint8Array(V).fill(1);
  const vAnySelected = new Uint8Array(V);

  for (let fi = 0; fi < F; fi++) {
    const fv = triFaces[fi].v;
    const isSel = selected[fi] === 1;
    for (let k = 0; k < 3; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % 3];
      const opp = fv[(k + 2) % 3];
      vNeighbors[a].add(b);
      vNeighbors[b].add(a);
      if (isSel) vAnySelected[a] = 1;
      else vAllSelected[a] = 0;

      const key = eKey(a, b);
      let ed = edgeMap.get(key);
      if (!ed) {
        ed = {
          a: Math.min(a, b),
          b: Math.max(a, b),
          faces: [],
          opp: [],
          split: false,
          midIdx: -1,
        };
        edgeMap.set(key, ed);
      }
      ed.faces.push(fi);
      ed.opp.push(opp);
      if (isSel) ed.split = true;
    }
  }

  const outVerts: Vertex3D[] = mesh.verts.map((v) => ({ ...v }));

  for (let vi = 0; vi < V; vi++) {
    if (!vAnySelected[vi] || !vAllSelected[vi]) continue;
    const nbrs = vNeighbors[vi];
    const n = nbrs.size;
    if (n < 3) continue;
    let isBoundary = false;
    for (const nb of nbrs) {
      const ed = edgeMap.get(eKey(vi, nb));
      if (!ed || ed.faces.length !== 2) {
        isBoundary = true;
        break;
      }
    }
    if (isBoundary) continue;

    const v = mesh.verts[vi];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const nb of nbrs) {
      const vn = mesh.verts[nb];
      sx += vn.x;
      sy += vn.y;
      sz += vn.z;
    }
    const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
    const lx = (1 - n * beta) * v.x + beta * sx;
    const ly = (1 - n * beta) * v.y + beta * sy;
    const lz = (1 - n * beta) * v.z + beta * sz;

    outVerts[vi] = {
      x: v.sym ? 0 : v.x + (lx - v.x) * smoothK,
      y: v.y + (ly - v.y) * smoothK,
      z: v.z + (lz - v.z) * smoothK,
      sym: v.sym,
    };
  }

  edgeMap.forEach((ed) => {
    if (!ed.split) return;
    const va = mesh.verts[ed.a];
    const vb = mesh.verts[ed.b];
    const isSymEdge = va.sym && vb.sym;
    const bothSelected =
      ed.faces.length === 2 && selected[ed.faces[0]] === 1 && selected[ed.faces[1]] === 1;

    let mx = (va.x + vb.x) * 0.5;
    let my = (va.y + vb.y) * 0.5;
    let mz = (va.z + vb.z) * 0.5;

    if (bothSelected && ed.opp.length === 2) {
      const vc = mesh.verts[ed.opp[0]];
      const vd = mesh.verts[ed.opp[1]];
      const lmx = 0.375 * (va.x + vb.x) + 0.125 * (vc.x + vd.x);
      const lmy = 0.375 * (va.y + vb.y) + 0.125 * (vc.y + vd.y);
      const lmz = 0.375 * (va.z + vb.z) + 0.125 * (vc.z + vd.z);
      mx = mx + (lmx - mx) * 0.72;
      my = my + (lmy - my) * 0.72;
      mz = mz + (lmz - mz) * 0.72;
    }

    ed.midIdx = outVerts.length;
    outVerts.push({ x: isSymEdge ? 0 : mx, y: my, z: mz, sym: isSymEdge });
  });

  const outFaces: FacePoly[] = [...otherFaces];
  const getMid = (a: number, b: number): number => {
    const ed = edgeMap.get(eKey(a, b));
    return ed && ed.split ? ed.midIdx : -1;
  };

  for (let fi = 0; fi < F; fi++) {
    const face = triFaces[fi];
    const [a, b, c] = face.v;
    const mab = getMid(a, b);
    const mbc = getMid(b, c);
    const mca = getMid(c, a);
    const splitCount = (mab >= 0 ? 1 : 0) + (mbc >= 0 ? 1 : 0) + (mca >= 0 ? 1 : 0);

    if (splitCount === 0) {
      outFaces.push({ v: [a, b, c], block: face.block });
    } else if (splitCount === 3) {
      outFaces.push({ v: [a, mab, mca], block: face.block });
      outFaces.push({ v: [mab, b, mbc], block: face.block });
      outFaces.push({ v: [mca, mbc, c], block: face.block });
      outFaces.push({ v: [mab, mbc, mca], block: face.block });
    } else if (splitCount === 1) {
      if (mab >= 0) {
        outFaces.push({ v: [a, mab, c], block: face.block });
        outFaces.push({ v: [mab, b, c], block: face.block });
      } else if (mbc >= 0) {
        outFaces.push({ v: [a, b, mbc], block: face.block });
        outFaces.push({ v: [a, mbc, c], block: face.block });
      } else {
        outFaces.push({ v: [a, b, mca], block: face.block });
        outFaces.push({ v: [mca, b, c], block: face.block });
      }
    } else {
      let p0 = a;
      let p1 = b;
      let p2 = c;
      let m01 = mab;
      let m12 = mbc;
      if (mab < 0) {
        p0 = b;
        p1 = c;
        p2 = a;
        m01 = mbc;
        m12 = mca;
      } else if (mbc < 0) {
        p0 = c;
        p1 = a;
        p2 = b;
        m01 = mca;
        m12 = mab;
      }
      outFaces.push({ v: [m01, p1, m12], block: face.block });
      const d1 = Math.hypot(
        outVerts[p0].x - outVerts[m12].x,
        outVerts[p0].y - outVerts[m12].y,
        outVerts[p0].z - outVerts[m12].z
      );
      const d2 = Math.hypot(
        outVerts[m01].x - outVerts[p2].x,
        outVerts[m01].y - outVerts[p2].y,
        outVerts[m01].z - outVerts[p2].z
      );
      if (d1 <= d2) {
        outFaces.push({ v: [p0, m01, m12], block: face.block });
        outFaces.push({ v: [p0, m12, p2], block: face.block });
      } else {
        outFaces.push({ v: [p0, m01, p2], block: face.block });
        outFaces.push({ v: [m01, m12, p2], block: face.block });
      }
    }
  }

  return { verts: outVerts, faces: outFaces };
}

/**
 * Volume-preserving tangential Laplacian vertex redistribution ("remanejamento").
 * Slides interior vertices strictly along their local surface tangent plane so stretched
 * sliver triangles become clean isotropic polygons without losing volume or silhouette.
 */
export function relaxMeshTangential(
  mesh: RawMesh,
  inZone: (v: Vertex3D) => boolean,
  passes = 3,
  lambda = 0.3
): void {
  const V = mesh.verts.length;
  const F = mesh.faces.length;
  const nbrs: Array<Set<number>> = Array.from({ length: V }, () => new Set());
  const edgeCnt = new Map<string, number>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  for (let fi = 0; fi < F; fi++) {
    const fv = mesh.faces[fi].v;
    const len = fv.length;
    for (let k = 0; k < len; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % len];
      nbrs[a].add(b);
      nbrs[b].add(a);
      const key = eKey(a, b);
      edgeCnt.set(key, (edgeCnt.get(key) || 0) + 1);
    }
  }

  const locked = new Uint8Array(V);
  for (let i = 0; i < V; i++) {
    if (mesh.verts[i].sym || !inZone(mesh.verts[i])) {
      locked[i] = 1;
      continue;
    }
    for (const nb of nbrs[i]) {
      if ((edgeCnt.get(eKey(i, nb)) || 0) !== 2) {
        locked[i] = 1;
        break;
      }
    }
  }

  const vn = new Float32Array(V * 3);
  const nxArr = new Float32Array(V);
  const nyArr = new Float32Array(V);
  const nzArr = new Float32Array(V);

  for (let p = 0; p < passes; p++) {
    vn.fill(0);
    for (let fi = 0; fi < F; fi++) {
      const fv = mesh.faces[fi].v;
      const v0 = mesh.verts[fv[0]];
      const v1 = mesh.verts[fv[1]];
      const v2 = mesh.verts[fv[2]];
      const ex1 = v1.x - v0.x;
      const ey1 = v1.y - v0.y;
      const ez1 = v1.z - v0.z;
      const ex2 = v2.x - v0.x;
      const ey2 = v2.y - v0.y;
      const ez2 = v2.z - v0.z;
      const fx = ey1 * ez2 - ez1 * ey2;
      const fy = ez1 * ex2 - ex1 * ez2;
      const fz = ex1 * ey2 - ey1 * ex2;
      for (let k = 0; k < fv.length; k++) {
        const i3 = fv[k] * 3;
        vn[i3] += fx;
        vn[i3 + 1] += fy;
        vn[i3 + 2] += fz;
      }
    }

    for (let i = 0; i < V; i++) {
      const v = mesh.verts[i];
      if (locked[i] || nbrs[i].size < 3) {
        nxArr[i] = v.x;
        nyArr[i] = v.y;
        nzArr[i] = v.z;
        continue;
      }
      const i3 = i * 3;
      const nLen = Math.hypot(vn[i3], vn[i3 + 1], vn[i3 + 2]) || 1;
      const unx = vn[i3] / nLen;
      const uny = vn[i3 + 1] / nLen;
      const unz = vn[i3 + 2] / nLen;

      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const nb of nbrs[i]) {
        const u = mesh.verts[nb];
        sx += u.x;
        sy += u.y;
        sz += u.z;
      }
      const inv = 1 / nbrs[i].size;
      const dx = sx * inv - v.x;
      const dy = sy * inv - v.y;
      const dz = sz * inv - v.z;
      const dotN = dx * unx + dy * uny + dz * unz;

      nxArr[i] = v.x + (dx - dotN * unx) * lambda;
      nyArr[i] = v.y + (dy - dotN * uny) * lambda;
      nzArr[i] = v.z + (dz - dotN * unz) * lambda;
    }

    for (let i = 0; i < V; i++) {
      if (locked[i]) continue;
      mesh.verts[i].x = nxArr[i];
      mesh.verts[i].y = nyArr[i];
      mesh.verts[i].z = nzArr[i];
    }
  }
}

/**
 * Sculpts clean, symmetric anatomical ear structure (outer rolled helix rim, recessed concha
 * bowl, antihelix ridge, front tragus, and rounded earlobe) into the retopologized ear zone.
 */
function sculptAnatomicalEars(mesh: RawMesh): void {
  for (let i = 0; i < mesh.verts.length; i++) {
    const v = mesh.verts[i];
    const ax = Math.abs(v.x);
    if (ax < 23.0 || v.y < 118.5 || v.y > 147.2 || v.z < -18.5 || v.z > 8.2) continue;

    const sx = v.x >= 0 ? 1 : -1;
    const earMask =
      smoothstep(23.0, 25.2, ax) *
      smoothstep(118.5, 121.2, v.y) *
      smoothstep(147.2, 144.8, v.y) *
      smoothstep(-18.5, -16.0, v.z) *
      smoothstep(8.2, 5.8, v.z);
    if (earMask < 0.01) continue;

    // Local ear coordinates tilted back ~12 deg like real human auricle
    const dz0 = v.z - -6.2;
    const dy0 = v.y - 133.0;
    const u = (dz0 * 0.978 + dy0 * 0.208) / 8.8; // +1 front/tragus, -1 back outer rim
    const w = (-dz0 * 0.208 + dy0 * 0.978) / 11.4; // +1 top helix, -1 lower lobe
    const r = Math.hypot(u * 1.08, w);

    // 1. Smooth rounded outer helix rim (no sharp pointed top corner)
    const helixRim = gauss(r, 0.88, 0.24) * smoothstep(-0.55, -0.05, w) * smoothstep(0.65, 0.12, u);
    // 2. Scapha gentle concave channel just inside helix
    const scapha = gauss(r, 0.64, 0.16) * smoothstep(-0.2, 0.2, w) * smoothstep(0.32, -0.1, u);
    // 3. Antihelix curved Y-ridge
    const antihelix = gauss(r, 0.45, 0.16) * smoothstep(-0.35, 0.05, w) * smoothstep(0.45, -0.05, u);
    // 4. Concha Bowl (inner ear cavity right behind ear canal)
    const concha = gauss(u, 0.24, 0.28) * gauss(w, -0.04, 0.34);
    // 5. Front Tragus tab
    const tragus = gauss(u, 0.66, 0.16) * gauss(w, -0.14, 0.18);
    // 6. Soft rounded lower earlobe
    const lobe = gauss(u, 0.1, 0.38) * gauss(w, -0.78, 0.24);
    // Gently tuck the base mesh's sharp flat upper-outer ear corner (y 133..140, |x| ~30.5) into a smooth rounded auricle arc
    const topShelfTuck =
      smoothstep(132.0, 138.2, v.y) *
      smoothstep(26.2, 30.4, ax) *
      smoothstep(-2.0, -9.5, v.z);
    const upperBackRound = smoothstep(0.42, 0.92, w) * smoothstep(-0.05, -0.68, u);

    const latDelta =
      (helixRim * 0.56 -
        scapha * 0.5 -
        concha * 1.18 +
        antihelix * 0.42 +
        tragus * 0.34 +
        lobe * 0.32 -
        upperBackRound * 0.95 -
        topShelfTuck * 2.15) *
      earMask;
    v.x += sx * latDelta;
    v.z += (-helixRim * 0.18 + topShelfTuck * 0.85) * earMask;
    v.y -= (lobe * 0.24 + upperBackRound * 0.72 + topShelfTuck * 1.35) * earMask;
  }
}

/**
 * Volume-preserving Taubin smoothing (alternating +lambda shrink / -mu inflate) across the
 * cranium dome, forehead, temples, jawline, and outer ears so the head silhouette has ZERO
 * angular polygon corners while keeping eye openings, mouth opening, and nose bridge crisp.
 */
export function smoothHeadSilhouetteTaubin(mesh: RawMesh, passes = 4): void {
  const V = mesh.verts.length;
  const F = mesh.faces.length;
  const nbrs: Array<Set<number>> = Array.from({ length: V }, () => new Set());
  const edgeCounts = new Map<string, number>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  for (let fi = 0; fi < F; fi++) {
    const fv = mesh.faces[fi].v;
    for (let k = 0; k < fv.length; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % fv.length];
      nbrs[a].add(b);
      nbrs[b].add(a);
      const key = eKey(a, b);
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    }
  }

  const boundaryVert = new Uint8Array(V);
  edgeCounts.forEach((cnt, key) => {
    if (cnt < 2) {
      const sep = key.indexOf('_');
      boundaryVert[Number(key.slice(0, sep))] = 1;
      boundaryVert[Number(key.slice(sep + 1))] = 1;
    }
  });

  // Weight per vertex: 1.0 on cranium/forehead/temples/jawline, tapering down on delicate mid-face landmarks
  const smoothW = new Float32Array(V);
  for (let i = 0; i < V; i++) {
    const v = mesh.verts[i];
    if (boundaryVert[i] || v.y < 93 || nbrs[i].size < 3) continue;
    const ax = Math.abs(v.x);
    let w = smoothstep(93, 100, v.y);

    // Protect eye rims, mouth rim, and crisp nose tip/nostrils from over-flattening
    const nearEyes = gauss(ax, 13.5, 6.2) * gauss(v.y, 133.5, 4.8) * smoothstep(14, 21, v.z);
    const nearMouth = gauss(ax, 0, 7.2) * gauss(v.y, 111.0, 4.2) * smoothstep(17, 23, v.z);
    const nearNose = gauss(ax, 0, 5.2) * gauss(v.y, 121.0, 5.2) * smoothstep(22, 28, v.z);
    const featureGuard = 1 - clamp(Math.max(nearEyes, nearMouth, nearNose * 0.85), 0, 0.92);

    // Keep slight smoothing on ear rim to eliminate spiky ear facets while keeping concha depth
    const isEarInner = ax > 24.5 && v.y > 122 && v.y < 142 && v.z > -12 && v.z < 2;
    if (isEarInner) w *= 0.45;

    smoothW[i] = w * featureGuard;
  }

  const tx = new Float32Array(V);
  const ty = new Float32Array(V);
  const tz = new Float32Array(V);

  const step = (factor: number) => {
    for (let i = 0; i < V; i++) {
      const v = mesh.verts[i];
      const w = smoothW[i];
      if (w < 0.01) {
        tx[i] = v.x;
        ty[i] = v.y;
        tz[i] = v.z;
        continue;
      }
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const nb of nbrs[i]) {
        const u = mesh.verts[nb];
        sx += u.x;
        sy += u.y;
        sz += u.z;
      }
      const inv = 1 / nbrs[i].size;
      const eff = factor * w;
      tx[i] = v.sym ? 0 : v.x + (sx * inv - v.x) * eff;
      ty[i] = v.y + (sy * inv - v.y) * eff;
      tz[i] = v.z + (sz * inv - v.z) * eff;
    }
    for (let i = 0; i < V; i++) {
      if (smoothW[i] < 0.01) continue;
      mesh.verts[i].x = tx[i];
      mesh.verts[i].y = ty[i];
      mesh.verts[i].z = tz[i];
    }
  };

  for (let p = 0; p < passes; p++) {
    step(0.42);
    step(-0.4);
  }
}

/**
 * Symmetric, Curvature-Safe Edge-Collapse Cleanup for Low-Priority Body Tubes:
 * Simplifies smooth, clothing-covered or cylindrical body areas (thighs, calves, back, belly,
 * waist, upper arms, forearms) so triangles become ~1.6x-2x larger and dramatically lighter,
 * while strictly leaving Priority Zones untouched:
 *   - Head, face, ears, neck
 *   - Hands, fingers, feet, toes
 *   - Bending joints: shoulders, elbows, wrists, hips/groin, knees, ankles
 * Guarantees 100% X-mirror symmetry and zero non-manifold edges via the exact topological
 * link condition (commonNeighbors(a, b) === 2) + normal flip & dihedral guards.
 */
function simplifyLowPriorityBodyZones(mesh: RawMesh): RawMesh {
  const V = mesh.verts.length;
  const F = mesh.faces.length;

  // Deep clone working vertices and triangle list
  const verts: Vertex3D[] = mesh.verts.map((v) => ({ ...v }));
  const aliveV = new Uint8Array(V).fill(1);
  const faces: Array<[number, number, number] | null> = mesh.faces.map((f) => [
    f.v[0],
    f.v[1],
    f.v[2],
  ]);
  const faceBlocks: Array<string | undefined> = mesh.faces.map((f) => f.block);

  // Build exact spatial mirror map (+X <-> -X)
  const mirrorMap = new Int32Array(V).fill(-1);
  for (let i = 0; i < V; i++) {
    if (verts[i].sym) {
      mirrorMap[i] = i;
      continue;
    }
    if (mirrorMap[i] !== -1) continue;
    const vi = verts[i];
    let best = -1;
    let bestD2 = 0.09; // 0.3 world units tolerance
    for (let j = i + 1; j < V; j++) {
      if (verts[j].sym || mirrorMap[j] !== -1) continue;
      const vj = verts[j];
      const dx = vi.x + vj.x;
      const dy = vi.y - vj.y;
      const dz = vi.z - vj.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = j;
      }
    }
    if (best >= 0) {
      mirrorMap[i] = best;
      mirrorMap[best] = i;
    }
  }

  // Classify vertices strictly inside low-priority smooth/clothing-covered tubes
  // Returns zone ID > 0 if simplifiable, 0 if protected priority/joint vertex
  const zoneOf = new Uint8Array(V);
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    if (v.sym || mirrorMap[i] < 0 || mirrorMap[i] === i) continue;
    const ax = Math.abs(v.x);
    const y = v.y;
    if (ax < 1.5) continue; // Keep a 1-ring buffer next to X=0 symmetry seam

    // 1: Thigh shaft (strictly between hip crease -126 and knee hinge -204)
    if (ax < 68 && y > -204 && y < -126) {
      zoneOf[i] = 1;
      continue;
    }
    // 2: Calf / shin shaft (strictly between knee hinge -254 and ankle hinge -354)
    if (ax < 68 && y > -354 && y < -254) {
      zoneOf[i] = 2;
      continue;
    }
    // 3: Lower torso / belly / waist (strictly between hip fold -84 and lower ribcage +6;
    // keep upper chest, pectoral tendon, clavicle, axilla unfolding fold & entire scapula protected!)
    if (ax < 45 && y > -84 && y < 6) {
      zoneOf[i] = 3;
      continue;
    }
    // 4: Upper arm shaft (between shoulder 75 and elbow 99)
    if (ax > 75 && ax < 99 && y > -6 && y < 52) {
      zoneOf[i] = 4;
      continue;
    }
    // 5: Forearm shaft (between elbow 122 and wrist 141)
    if (ax > 122 && ax < 141 && y > -72 && y < -30) {
      zoneOf[i] = 5;
      continue;
    }
  }

  // Build vertex -> incident faces adjacency
  const vFaces: Array<Set<number>> = Array.from({ length: V }, () => new Set());
  const eCount = new Map<string, number>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (let fi = 0; fi < F; fi++) {
    const f = faces[fi]!;
    vFaces[f[0]].add(fi);
    vFaces[f[1]].add(fi);
    vFaces[f[2]].add(fi);
    for (let k = 0; k < 3; k++) {
      const kStr = eKey(f[k], f[(k + 1) % 3]);
      eCount.set(kStr, (eCount.get(kStr) || 0) + 1);
    }
  }

  // Protect any boundary vertex
  const isBoundary = new Uint8Array(V);
  eCount.forEach((cnt, key) => {
    if (cnt < 2) {
      const sep = key.indexOf('_');
      isBoundary[Number(key.slice(0, sep))] = 1;
      isBoundary[Number(key.slice(sep + 1))] = 1;
    }
  });

  const triNormal = (a: Vertex3D, b: Vertex3D, c: Vertex3D): [number, number, number, number] => {
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const wx = c.x - a.x;
    const wy = c.y - a.y;
    const wz = c.z - a.z;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6) return [0, 0, 0, 0];
    return [nx / len, ny / len, nz / len, len];
  };

  const getNeighbors = (vi: number): Set<number> => {
    const s = new Set<number>();
    for (const fi of vFaces[vi]) {
      const f = faces[fi];
      if (!f) continue;
      if (f[0] !== vi) s.add(f[0]);
      if (f[1] !== vi) s.add(f[1]);
      if (f[2] !== vi) s.add(f[2]);
    }
    return s;
  };

  const canCollapseHalf = (a: number, b: number, mx: number, my: number, mz: number, maxEdgeLen: number): boolean => {
    if (!aliveV[a] || !aliveV[b] || isBoundary[a] || isBoundary[b]) return false;
    const nA = getNeighbors(a);
    if (!nA.has(b)) return false;
    const nB = getNeighbors(b);

    // Exact manifold link condition: a and b must share exactly 2 common neighbors (the 2 wings of the edge)
    let common = 0;
    for (const nb of nA) {
      if (nB.has(nb)) common++;
    }
    if (common !== 2) return false;

    // Check dihedral flatness + no flipped/sliver faces after collapse to midpoint (mx, my, mz)
    const midPt: Vertex3D = { x: mx, y: my, z: mz, sym: false };
    const touched = new Set<number>();
    for (const fi of vFaces[a]) touched.add(fi);
    for (const fi of vFaces[b]) touched.add(fi);

    const normsBefore: Array<[number, number, number]> = [];
    for (const fi of touched) {
      const f = faces[fi];
      if (!f) continue;
      const [nx, ny, nz, len] = triNormal(verts[f[0]], verts[f[1]], verts[f[2]]);
      if (len < 1e-5) return false;
      normsBefore.push([nx, ny, nz]);

      // Faces containing both a and b will be deleted; check surviving faces
      const hasA = f[0] === a || f[1] === a || f[2] === a;
      const hasB = f[0] === b || f[1] === b || f[2] === b;
      if (hasA && hasB) continue;

      const p0 = f[0] === a || f[0] === b ? midPt : verts[f[0]];
      const p1 = f[1] === a || f[1] === b ? midPt : verts[f[1]];
      const p2 = f[2] === a || f[2] === b ? midPt : verts[f[2]];
      const [nnx, nny, nnz, nlen] = triNormal(p0, p1, p2);
      if (nlen < 1.2) return false; // Prevent degenerate slivers
      if (nx * nnx + ny * nny + nz * nnz < 0.78) return false; // Preserve smooth contour & prevent flip

      // Prevent over-stretched edges
      const d01 = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
      const d12 = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
      const d20 = Math.hypot(p0.x - p2.x, p0.y - p2.y, p0.z - p2.z);
      if (d01 > maxEdgeLen || d12 > maxEdgeLen || d20 > maxEdgeLen) return false;
    }

    // Curvature check across all incident normals (higher strictness on chest/waist torso zone 3)
    const minDotAllowed = zoneOf[a] === 3 ? 0.86 : 0.8;
    for (let i = 0; i < normsBefore.length; i++) {
      for (let j = i + 1; j < normsBefore.length; j++) {
        const dot =
          normsBefore[i][0] * normsBefore[j][0] +
          normsBefore[i][1] * normsBefore[j][1] +
          normsBefore[i][2] * normsBefore[j][2];
        if (dot < minDotAllowed) return false;
      }
    }
    return true;
  };

  const applyCollapseHalf = (a: number, b: number, mx: number, my: number, mz: number): void => {
    verts[a].x = mx;
    verts[a].y = my;
    verts[a].z = mz;
    aliveV[b] = 0;

    const bFaceList = Array.from(vFaces[b]);
    for (let k = 0; k < bFaceList.length; k++) {
      const fi = bFaceList[k];
      const f = faces[fi];
      if (!f) continue;
      if (f[0] === a || f[1] === a || f[2] === a) {
        // Degenerate wing triangle: delete it
        vFaces[f[0]].delete(fi);
        vFaces[f[1]].delete(fi);
        vFaces[f[2]].delete(fi);
        faces[fi] = null;
      } else {
        if (f[0] === b) f[0] = a;
        if (f[1] === b) f[1] = a;
        if (f[2] === b) f[2] = a;
        vFaces[b].delete(fi);
        vFaces[a].add(fi);
      }
    }
    vFaces[b].clear();
  };

  // Run 2 clean passes collecting short +X candidate edges inside low-priority body tubes
  const collapsedRecently = new Uint8Array(V);
  for (let pass = 0; pass < 2; pass++) {
    collapsedRecently.fill(0);
    const seenEdge = new Set<string>();
    const cands: Array<{ a: number; b: number; cost: number; maxLen: number }> = [];

    for (let fi = 0; fi < F; fi++) {
      const f = faces[fi];
      if (!f) continue;
      for (let k = 0; k < 3; k++) {
        const a = f[k];
        const b = f[(k + 1) % 3];
        if (zoneOf[a] === 0 || zoneOf[a] !== zoneOf[b]) continue;
        if (verts[a].x <= 0 || verts[b].x <= 0) continue; // Drive strictly from +X, mirror applies to -X
        const key = eKey(a, b);
        if (seenEdge.has(key)) continue;
        seenEdge.add(key);

        const len = Math.hypot(
          verts[b].x - verts[a].x,
          verts[b].y - verts[a].y,
          verts[b].z - verts[a].z
        );
        const maxLen = zoneOf[a] === 1 || zoneOf[a] === 2 ? 27.0 : zoneOf[a] === 3 ? 25.0 : 19.5;
        if (len > maxLen * 0.72) continue;
        cands.push({ a, b, cost: len, maxLen });
      }
    }

    cands.sort((x, y) => x.cost - y.cost);

    for (let i = 0; i < cands.length; i++) {
      const { a, b, maxLen } = cands[i];
      if (!aliveV[a] || !aliveV[b]) continue;
      if (collapsedRecently[a] || collapsedRecently[b]) continue;
      const ma = mirrorMap[a];
      const mb = mirrorMap[b];
      if (ma < 0 || mb < 0 || !aliveV[ma] || !aliveV[mb]) continue;
      if (a === ma || b === mb || a === mb || b === ma) continue;
      if (collapsedRecently[ma] || collapsedRecently[mb]) continue;

      const mx = (verts[a].x + verts[b].x) * 0.5;
      const my = (verts[a].y + verts[b].y) * 0.5;
      const mz = (verts[a].z + verts[b].z) * 0.5;

      // Ensure both +X and -X collapses are safe before committing either (100% mirror-locked)
      if (!canCollapseHalf(a, b, mx, my, mz, maxLen)) continue;
      if (!canCollapseHalf(ma, mb, -mx, my, mz, maxLen)) continue;

      // Also guard against collapsing an edge whose neighbors include mirror partners
      const nA = getNeighbors(a);
      if (nA.has(ma) || nA.has(mb)) continue;

      applyCollapseHalf(a, b, mx, my, mz);
      applyCollapseHalf(ma, mb, -mx, my, mz);
      collapsedRecently[a] = 1;
      collapsedRecently[b] = 1;
      collapsedRecently[ma] = 1;
      collapsedRecently[mb] = 1;
    }
  }

  // Compact alive vertices & faces
  const remap = new Int32Array(V).fill(-1);
  const outVerts: Vertex3D[] = [];
  for (let i = 0; i < V; i++) {
    if (!aliveV[i] || vFaces[i].size === 0) continue;
    remap[i] = outVerts.length;
    outVerts.push(verts[i]);
  }
  const outFaces: FacePoly[] = [];
  for (let fi = 0; fi < F; fi++) {
    const f = faces[fi];
    if (!f) continue;
    const i0 = remap[f[0]];
    const i1 = remap[f[1]];
    const i2 = remap[f[2]];
    if (i0 < 0 || i1 < 0 || i2 < 0 || i0 === i1 || i1 === i2 || i2 === i0) continue;
    outFaces.push({ v: [i0, i1, i2], block: faceBlocks[fi] ?? 'body' });
  }

  return { verts: outVerts, faces: outFaces };
}

/**
 * Hybrid Quad + Triangle Retopology (Head + Body Tubes):
 * Pairs adjacent coplanar triangles into clean, well-shaped QUADS across:
 *   - Cranium dome, forehead, temples, back of head, neck, and jawline (studio anime head)
 *   - Torso, back, belly, waist, hips, thighs, knees, calves, and arms (clean studio body loops)
 * Intentionally keeps crisp TRIANGLES in:
 *   - The high-curvature mid-face zone (under-eyes, cheekbones, nose)
 *   - Fine articulated fingers & toes (where compact triangles deform tightly)
 */
export function convertHybridZonesToQuads(mesh: RawMesh): void {
  const verts = mesh.verts;
  const faces = mesh.faces;
  const F = faces.length;

  const isQuadZone = new Uint8Array(F);
  const fNorms = new Float32Array(F * 3);

  for (let fi = 0; fi < F; fi++) {
    const face = faces[fi];
    if (face.v.length !== 3 || face.block === 'nail_cavity' || face.block === 'nail_plate') continue;
    const [i0, i1, i2] = face.v;
    const v0 = verts[i0];
    const v1 = verts[i1];
    const v2 = verts[i2];
    const cx = (v0.x + v1.x + v2.x) / 3;
    const cy = (v0.y + v1.y + v2.y) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;
    const acx = Math.abs(cx);

    // Keep triangles in the efficient mid-face anatomical zone: under-eyes, cheekbones & nose
    const isMidFaceTriZone = cy >= 92 && acx < 19.2 && cy >= 113.5 && cy <= 135.2 && cz >= 15.8;
    if (isMidFaceTriZone) continue;

    // Keep tight triangles on articulated fingers/palm tips & toes (nail sockets are already quads)
    const isFineHandDigits = acx >= 148 && cy > -150 && cy < 25;
    const isFineFeetToes = cy <= -384;
    if (isFineHandDigits || isFineFeetToes) continue;

    isQuadZone[fi] = cy >= 92 ? 2 : 1; // 2 = head_quad, 1 = body_quad
    const ux = v1.x - v0.x;
    const uy = v1.y - v0.y;
    const uz = v1.z - v0.z;
    const wx = v2.x - v0.x;
    const wy = v2.y - v0.y;
    const wz = v2.z - v0.z;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    fNorms[fi * 3] = nx / nl;
    fNorms[fi * 3 + 1] = ny / nl;
    fNorms[fi * 3 + 2] = nz / nl;
  }

  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const edgeFaces = new Map<string, number[]>();

  for (let fi = 0; fi < F; fi++) {
    if (!isQuadZone[fi]) continue;
    const fv = faces[fi].v;
    for (let k = 0; k < 3; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % 3];
      // Never dissolve an edge lying on the X=0 symmetry seam
      if (verts[a].sym && verts[b].sym) continue;
      const key = eKey(a, b);
      let list = edgeFaces.get(key);
      if (!list) {
        list = [];
        edgeFaces.set(key, list);
      }
      list.push(fi);
    }
  }

  interface QuadCand {
    fA: number;
    fB: number;
    quad: [number, number, number, number];
    score: number;
    isHead: boolean;
  }

  const cands: QuadCand[] = [];
  const vAngleCos = (p: Vertex3D, c: Vertex3D, n: Vertex3D): number => {
    const ax = p.x - c.x;
    const ay = p.y - c.y;
    const az = p.z - c.z;
    const bx = n.x - c.x;
    const by = n.y - c.y;
    const bz = n.z - c.z;
    const d = (Math.hypot(ax, ay, az) || 1) * (Math.hypot(bx, by, bz) || 1);
    return clamp((ax * bx + ay * by + az * bz) / d, -1, 1);
  };

  edgeFaces.forEach((fList) => {
    if (fList.length !== 2) return;
    const fA = fList[0];
    const fB = fList[1];

    const dotN =
      fNorms[fA * 3] * fNorms[fB * 3] +
      fNorms[fA * 3 + 1] * fNorms[fB * 3 + 1] +
      fNorms[fA * 3 + 2] * fNorms[fB * 3 + 2];
    if (dotN < 0.84) return;

    const vA = faces[fA].v;
    const vB = faces[fB].v;
    let u = -1;
    let v = -1;
    let oppA = -1;
    for (let k = 0; k < 3; k++) {
      const e0 = vA[k];
      const e1 = vA[(k + 1) % 3];
      if (vB.includes(e0) && vB.includes(e1)) {
        u = e0;
        v = e1;
        oppA = vA[(k + 2) % 3];
        break;
      }
    }
    if (u < 0 || oppA < 0) return;
    const oppB = vB.find((idx) => idx !== u && idx !== v);
    if (oppB === undefined || oppB === oppA) return;

    const quad: [number, number, number, number] = [oppA, u, oppB, v];
    const p0 = verts[quad[0]];
    const p1 = verts[quad[1]];
    const p2 = verts[quad[2]];
    const p3 = verts[quad[3]];

    const c0 = vAngleCos(p3, p0, p1);
    const c1 = vAngleCos(p0, p1, p2);
    const c2 = vAngleCos(p1, p2, p3);
    const c3 = vAngleCos(p2, p3, p0);
    if (
      c0 < -0.74 ||
      c0 > 0.7 ||
      c1 < -0.74 ||
      c1 > 0.7 ||
      c2 < -0.74 ||
      c2 > 0.7 ||
      c3 < -0.74 ||
      c3 > 0.7
    ) {
      return;
    }

    const rectQuality = 1 - (Math.abs(c0) + Math.abs(c1) + Math.abs(c2) + Math.abs(c3)) * 0.25;
    const score = dotN * 1.35 + rectQuality * 1.1;
    cands.push({ fA, fB, quad, score, isHead: isQuadZone[fA] === 2 });
  });

  cands.sort((a, b) => b.score - a.score);

  const used = new Uint8Array(F);
  const outFaces: FacePoly[] = [];

  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (used[c.fA] || used[c.fB]) continue;
    used[c.fA] = 1;
    used[c.fB] = 1;
    outFaces.push({ v: c.quad, block: c.isHead ? 'head_quad' : 'body_quad' });
  }

  for (let fi = 0; fi < F; fi++) {
    if (!used[fi]) outFaces.push(faces[fi]);
  }

  mesh.faces = outFaces;
}

interface NailCoordResult {
  inZone: boolean;
  dNail: number;
  nu: number;
  nw: number;
  dorsalDot: number;
  dorsalDir: Vec3;
}

/**
 * Evaluates anatomical dorsal nail-bed coordinates on a single finger's distal phalanx.
 * Shared between physical mesh cavity sculpting and per-face nail shading tags so they align 100%.
 */
function evalFingerNailBedCoord(
  px: number,
  py: number,
  pz: number,
  fMeta: FingerRigMeta
): NailCoordResult {
  const dorsalDir: Vec3 = [-fMeta.axisPalm[0], -fMeta.axisPalm[1], -fMeta.axisPalm[2]];
  const latDir = vNorm(vCross(fMeta.axisFwd, dorsalDir));

  const dx = px - fMeta.dip[0];
  const dy = py - fMeta.dip[1];
  const dz = pz - fMeta.dip[2];

  const distLen = Math.max(2.6, vDist(fMeta.dip, fMeta.tip));
  const projFwd = dx * fMeta.axisFwd[0] + dy * fMeta.axisFwd[1] + dz * fMeta.axisFwd[2];
  const u = projFwd / distLen; // 0 at DIP, 1 at fingertip

  if (u < 0.08 || u > 1.05) {
    return { inZone: false, dNail: 9, nu: 0, nw: 0, dorsalDot: 0, dorsalDir };
  }

  const rx = dx - fMeta.axisFwd[0] * projFwd;
  const ry = dy - fMeta.axisFwd[1] * projFwd;
  const rz = dz - fMeta.axisFwd[2] * projFwd;
  const rad = Math.hypot(rx, ry, rz);
  if (rad < 0.35 || rad > distLen * 0.92) {
    return { inZone: false, dNail: 9, nu: 0, nw: 0, dorsalDot: 0, dorsalDir };
  }

  const dComp = rx * dorsalDir[0] + ry * dorsalDir[1] + rz * dorsalDir[2];
  const lComp = rx * latDir[0] + ry * latDir[1] + rz * latDir[2];
  const dorsalDot = dComp / rad;
  if (dorsalDot < 0.16) {
    return { inZone: false, dNail: 9, nu: 0, nw: 0, dorsalDot, dorsalDir };
  }

  // Squoval nail bed dimensions (thumb slightly broader)
  const isThumb = fMeta.id === 0;
  const uStart = isThumb ? 0.24 : 0.28;
  const uEnd = isThumb ? 0.92 : 0.94;
  const uMid = (uStart + uEnd) * 0.5;
  const uHalf = (uEnd - uStart) * 0.5;

  const nu = (u - uMid) / uHalf; // -1 cuticle base -> +1 free edge
  const wMax = rad * (isThumb ? 0.72 : 0.68);
  const nw = lComp / Math.max(0.85, wMax);
  const dNail = Math.pow(Math.abs(nu), 2.6) + Math.pow(Math.abs(nw), 2.6);

  return { inZone: true, dNail, nu, nw, dorsalDot, dorsalDir };
}

/**
 * Exact Möller–Trumbore ray-triangle intersection (one-sided or two-sided).
 * Returns positive ray parameter t if hit, or Infinity if missed.
 */
function rayTriangleHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;

  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-7) return Infinity;

  const invDet = 1 / det;
  const tx = ox - ax;
  const ty = oy - ay;
  const tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -0.002 || u > 1.002) return Infinity;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < -0.002 || u + v > 1.002) return Infinity;

  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 0 ? t : Infinity;
}

/**
 * Appends a quad [a, b, c, d] guaranteed to face along `refOutwardDir`.
 */
function pushOrientedQuad(
  faces: FacePoly[],
  verts: Vertex3D[],
  a: number,
  b: number,
  c: number,
  d: number,
  refOutwardDir: Vec3,
  block: string
): void {
  const va = verts[a];
  const vb = verts[b];
  const vc = verts[c];
  const ux = vb.x - va.x;
  const uy = vb.y - va.y;
  const uz = vb.z - va.z;
  const vx = vc.x - va.x;
  const vy = vc.y - va.y;
  const vz = vc.z - va.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const dot = nx * refOutwardDir[0] + ny * refOutwardDir[1] + nz * refOutwardDir[2];
  faces.push({
    v: dot >= 0 ? [a, b, c, d] : [a, d, c, b],
    block,
  });
}

interface DigitRebuildSpec {
  id: number;
  sideSign: 1 | -1;
  isToe: boolean;
  dropFaces: Set<number>;
  fwdDir: Vec3;
  dorsalDir: Vec3;
  latDir: Vec3;
  origTipLen: number;
  maxLatCap: number;
}

/**
 * Replaces one angular digit tip (finger or toe) with clean, rounded elliptical-cylindrical
 * quad rings terminating in an all-quad U-shaped dome cap ("acabamento em U nas pontas"),
 * with a recessed U-shaped cuticle pocket (`nail_cavity`) and curved squoval nail plate
 * (`nail_plate`) integrated directly into the manifold surface — zero triangles/quinas at tips
 * and zero overlapping skin clipping.
 */
function appendSmoothUTipAndNail(
  verts: Vertex3D[],
  outFaces: FacePoly[],
  keptFaces: FacePoly[],
  spec: DigitRebuildSpec
): boolean {
  const ek = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  // 1. Find boundary edges shared between keptFaces and spec.dropFaces
  const keptEdgeCount = new Map<string, number>();
  for (let fi = 0; fi < keptFaces.length; fi++) {
    const fv = keptFaces[fi].v;
    const len = fv.length;
    for (let k = 0; k < len; k++) {
      const key = ek(fv[k], fv[(k + 1) % len]);
      keptEdgeCount.set(key, (keptEdgeCount.get(key) || 0) + 1);
    }
  }

  // Directed boundary edges taken from dropFaces preserve exact outward winding
  const dirEdges: Array<[number, number]> = [];
  const nextMap = new Map<number, number[]>();
  const seenUndir = new Set<string>();

  for (const fi of spec.dropFaces) {
    const fv = outFaces[fi].v;
    const len = fv.length;
    for (let k = 0; k < len; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % len];
      const key = ek(a, b);
      if (keptEdgeCount.get(key) !== 1 || seenUndir.has(key)) continue;
      seenUndir.add(key);
      dirEdges.push([a, b]);
      const list = nextMap.get(a);
      if (list) list.push(b);
      else nextMap.set(a, [b]);
    }
  }

  if (dirEdges.length < 3) return false;

  // Walk single closed boundary loop L[0..M-1]
  const loop: number[] = [];
  let cur = dirEdges[0][0];
  const start = cur;
  const used = new Set<number>();
  while (loop.length <= dirEdges.length + 1) {
    loop.push(cur);
    used.add(cur);
    const nbrs = nextMap.get(cur);
    if (!nbrs || nbrs.length !== 1) return false;
    const nxt = nbrs[0];
    if (nxt === start) break;
    if (used.has(nxt)) return false;
    cur = nxt;
  }
  if (loop.length !== dirEdges.length || loop.length < 3) return false;

  const M = loop.length;
  const { fwdDir, dorsalDir, latDir, isToe } = spec;

  // 2. Measure loop centroid, radius, and forward range
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < M; i++) {
    const p = verts[loop[i]];
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= M;
  cy /= M;
  cz /= M;

  const loopW = new Float64Array(M);
  const loopH = new Float64Array(M);
  const loopU = new Float64Array(M);
  let maxW = 0;
  let maxH = 0;
  let maxU = -1e9;
  let sumAbsW = 0;
  let sumAbsH = 0;

  for (let i = 0; i < M; i++) {
    const p = verts[loop[i]];
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dz = p.z - cz;
    const w = dx * latDir[0] + dy * latDir[1] + dz * latDir[2];
    const h = dx * dorsalDir[0] + dy * dorsalDir[1] + dz * dorsalDir[2];
    const u = dx * fwdDir[0] + dy * fwdDir[1] + dz * fwdDir[2];
    loopW[i] = w;
    loopH[i] = h;
    loopU[i] = u;
    if (Math.abs(w) > maxW) maxW = Math.abs(w);
    if (Math.abs(h) > maxH) maxH = Math.abs(h);
    if (u > maxU) maxU = u;
    sumAbsW += Math.abs(w);
    sumAbsH += Math.abs(h);
  }

  const avgAbsW = sumAbsW / M;
  const avgAbsH = sumAbsH / M;
  const minFingerW = spec.id === 0 ? 2.15 : spec.id === 4 ? 1.45 : 1.72;
  const minFingerH = spec.id === 0 ? 1.85 : spec.id === 4 ? 1.35 : 1.56;
  const baseHalfW = isToe
    ? clamp(Math.max(maxW * 0.9, avgAbsW * 1.28), 1.35, spec.maxLatCap)
    : clamp(Math.max(maxW * 0.92, avgAbsW * 1.28), minFingerW, spec.maxLatCap);
  const baseHalfH = isToe
    ? clamp(Math.max(maxH * 0.92, avgAbsH * 1.26), 1.35, baseHalfW * 1.08)
    : clamp(Math.max(maxH * 0.92, avgAbsH * 1.26), minFingerH, baseHalfW * 0.96);

  // Measure original tip distance beyond loop centroid
  let origTipU = 0;
  const dropVertsSeen = new Set<number>();
  for (const fi of spec.dropFaces) {
    const fv = outFaces[fi].v;
    for (let k = 0; k < fv.length; k++) {
      const vi = fv[k];
      if (dropVertsSeen.has(vi)) continue;
      dropVertsSeen.add(vi);
      const p = verts[vi];
      const u = (p.x - cx) * fwdDir[0] + (p.y - cy) * fwdDir[1] + (p.z - cz) * fwdDir[2];
      if (u > origTipU) origTipU = u;
    }
  }
  const minTipSpan = isToe ? Math.max(2.6, baseHalfW * 1.25) : Math.max(3.6, baseHalfW * 1.85);
  const tipDist = Math.max(minTipSpan, origTipU, spec.origTipLen);

  // Determine cyclic direction (+1 or -1) of `loop` in (dorsalDir -> latDir) angle space
  let signedArea = 0;
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    signedArea += loopH[i] * loopW[j] - loopH[j] * loopW[i];
  }
  const dirSign = signedArea >= 0 ? 1 : -1;

  // 3. Build 6 elliptical-cylindrical rings (16 columns each) + 5x5 U-dome tip cap
  const N = 16;
  const baseAnglesDeg = [
    0, 18, 38, 62, 90, 114, 136, 158, 180, -158, -136, -114, -90, -62, -38, -18,
  ];
  const colAngles = baseAnglesDeg.map((deg) => dirSign * ((deg * Math.PI) / 180));

  const avgR = (baseHalfW + baseHalfH) * 0.5;
  const isBigToe = isToe && spec.id === 0;
  const uR0 = clamp(
    Math.max(maxU + (isBigToe ? 0.08 : 0.16) * avgR, tipDist * (isBigToe ? 0.10 : 0.14)),
    0.25,
    tipDist * (isBigToe ? 0.22 : 0.32)
  );
  const span = Math.max(2.0, tipDist - uR0);

  // Big toe nail extends ~50% deeper proximally (R2 starts at s=0.14 vs 0.28)
  const ringS = isBigToe ? [0.0, 0.07, 0.14, 0.39, 0.62, 0.81] : [0.0, 0.14, 0.28, 0.48, 0.66, 0.81];
  const ringWScale = [0.98, 0.97, 0.96, 0.95, 0.90, 0.77];
  const ringHScale = [0.98, 0.98, 0.97, 0.95, 0.89, 0.77];

  const makePoint = (u: number, w: number, h: number): number => {
    const idx = verts.length;
    verts.push({
      x: cx + fwdDir[0] * u + latDir[0] * w + dorsalDir[0] * h,
      y: cy + fwdDir[1] * u + latDir[1] * w + dorsalDir[1] * h,
      z: cz + fwdDir[2] * u + latDir[2] * w + dorsalDir[2] * h,
      sym: false,
    });
    return idx;
  };

  const rings: number[][] = [];
  const ringUW: Array<Array<{ u: number; w: number; h: number }>> = [];

  for (let ri = 0; ri < ringS.length; ri++) {
    const s = ringS[ri];
    const rx = baseHalfW * ringWScale[ri];
    const ry = baseHalfH * ringHScale[ri];
    const rVerts: number[] = new Array(N);
    const rData: Array<{ u: number; w: number; h: number }> = new Array(N);

    for (let c = 0; c < N; c++) {
      const ang = colAngles[c];
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);

      // Gentle anatomical cross-section: softly fuller palmar pad underneath, smooth dorsal arch
      const padSwell = cosA < 0 && ri >= 2 && ri <= 4 ? Math.abs(cosA) * 0.08 * baseHalfH : 0;
      const w = rx * sinA;
      let h = ry * cosA - padSwell;
      let u = uR0 + span * s;

      // Smooth U-shaped cuticle arch at R2 (center slightly proximal, corners forward)
      if (ri === 2 && (c <= 2 || c >= 14)) {
        const wFrac = Math.abs(sinA) / Math.sin((38 * Math.PI) / 180);
        u -= span * (isBigToe ? 0.055 : 0.045) * (1 - wFrac * wFrac);
        h += baseHalfH * 0.045; // subtle raised cuticle lip
      }
      // Smooth lateral nail wall cushion along R3..R4
      if ((ri === 3 || ri === 4) && (c === 2 || c === 3 || c === 13 || c === 14)) {
        h += baseHalfH * (c === 2 || c === 14 ? 0.032 : 0.018);
      }
      // U-curve advance on R5 so fingertip rounds smoothly into a U instead of a flat end
      if (ri === 5) {
        const centerFactor = 1 - sinA * sinA;
        u += span * 0.045 * centerFactor;
      }

      rData[c] = { u, w, h };
      rVerts[c] = makePoint(u, w, h);
    }

    rings.push(rVerts);
    ringUW.push(rData);
  }

  // 4. Cyclic minimum-perimeter triangulation bridging Loop L[0..M-1] -> R0[0..N-1]
  // Find loop[startI] and R0[startJ] closest in angle
  const loopAngles = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    loopAngles[i] = Math.atan2(loopW[i], loopH[i]);
  }
  const r0Angles = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    r0Angles[j] = Math.atan2(ringUW[0][j].w, ringUW[0][j].h);
  }

  let bestI = 0;
  let bestJ = 0;
  let bestAngErr = Infinity;
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < N; j++) {
      let da = Math.abs(loopAngles[i] - r0Angles[j]);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (da < bestAngErr) {
        bestAngErr = da;
        bestI = i;
        bestJ = j;
      }
    }
  }

  const invAvgRSq = 1 / Math.max(0.25, avgR * avgR);
  const edgeCost = (ii: number, jj: number): number => {
    const li = (bestI + (ii % M)) % M;
    const rj = (bestJ + (jj % N)) % N;
    let dAng = Math.abs(loopAngles[li] - r0Angles[rj]);
    if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
    const fracDiff = ii / M - jj / N;
    const pA = verts[loop[li]];
    const pB = verts[rings[0][rj]];
    const dx = pA.x - pB.x;
    const dy = pA.y - pB.y;
    const dz = pA.z - pB.z;
    const dNormSq = (dx * dx + dy * dy + dz * dz) * invAvgRSq;
    return dAng * dAng * 2.2 + fracDiff * fracDiff * 0.65 + dNormSq * 0.08;
  };

  // Exact DP over [0..M] x [0..N] forbidding (0, N) and (M, 0) so seam (loop[bestI], R0[bestJ])
  // is never repeated mid-strip (guarantees 100% manifold edge counts).
  const stride = N + 1;
  const dp = new Float64Array((M + 1) * stride);
  const choice = new Uint8Array((M + 1) * stride); // 1 = from (i-1, j), 2 = from (i, j-1)
  dp.fill(Infinity);
  dp[0] = 0;

  for (let i = 0; i <= M; i++) {
    for (let j = 0; j <= N; j++) {
      if (i === 0 && j === 0) continue;
      if ((i === 0 && j === N) || (i === M && j === 0)) continue;
      const idx = i * stride + j;
      const ec = edgeCost(i, j);
      let bestCost = Infinity;
      let bestCh = 0;
      if (i > 0) {
        const c1 = dp[(i - 1) * stride + j];
        if (Number.isFinite(c1) && c1 + ec < bestCost) {
          bestCost = c1 + ec;
          bestCh = 1;
        }
      }
      if (j > 0) {
        const c2 = dp[i * stride + (j - 1)];
        if (Number.isFinite(c2) && c2 + ec < bestCost) {
          bestCost = c2 + ec;
          bestCh = 2;
        }
      }
      dp[idx] = bestCost;
      choice[idx] = bestCh;
    }
  }

  const steps: number[] = [];
  let bi = M;
  let bj = N;
  while (bi > 0 || bj > 0) {
    const ch = choice[bi * stride + bj];
    if (ch === 1) {
      steps.push(1);
      bi--;
    } else if (ch === 2) {
      steps.push(2);
      bj--;
    } else {
      return false;
    }
  }
  steps.reverse();

  let ci = 0;
  let cj = 0;
  for (let s = 0; s < steps.length; s++) {
    const iCur = loop[(bestI + ci) % M];
    const iNxt = loop[(bestI + ci + 1) % M];
    const jCur = rings[0][(bestJ + cj) % N];
    const jNxt = rings[0][(bestJ + cj + 1) % N];
    if (steps[s] === 1) {
      keptFaces.push({ v: [iCur, iNxt, jCur], block: 'body' });
      ci++;
    } else {
      keptFaces.push({ v: [iCur, jNxt, jCur], block: 'body' });
      cj++;
    }
  }

  // 5. Connect cylindrical shaft quads R0 -> R1 -> R2 -> R3 -> R4 -> R5
  // Note: skip dorsal nail-bed quads (cols 14..15, 15..0, 0..1, 1..2 on rows R2..R5)
  // because they are replaced cleanly by the recessed nail cavity + nail plate!
  const isNailDorsalCol = (c: number) => c === 14 || c === 15 || c === 0 || c === 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const rA = rings[ri];
    const rB = rings[ri + 1];
    for (let c = 0; c < N; c++) {
      const cn = (c + 1) % N;
      if (ri >= 2 && isNailDorsalCol(c)) continue;
      keptFaces.push({ v: [rA[c], rA[cn], rB[cn], rB[c]], block: 'body' });
    }
  }

  // 6. All-quad 5x5 U-dome tip cap mapped onto R5[0..15] perimeter
  // Perimeter mapping ensures exact 1-to-1 edge stitching with R5!
  const capGrid: number[][] = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  const r5 = rings[5];
  // When dirSign > 0: c=14,15,0,1,2 runs -lat -> +lat along top (gj=4);
  // when dirSign < 0: R5 reverses around latDir, so map symmetrically via c -> R5[(16-c)%16]
  const r5Col = (cPos: number) => r5[dirSign > 0 ? cPos : (N - cPos) % N];

  // Top row (gj = 4, left -> right: c = 14, 15, 0, 1, 2)
  capGrid[0][4] = r5Col(14);
  capGrid[1][4] = r5Col(15);
  capGrid[2][4] = r5Col(0);
  capGrid[3][4] = r5Col(1);
  capGrid[4][4] = r5Col(2);
  // Right col (gi = 4, top -> bottom: c = 3, 4, 5, 6)
  capGrid[4][3] = r5Col(3);
  capGrid[4][2] = r5Col(4);
  capGrid[4][1] = r5Col(5);
  capGrid[4][0] = r5Col(6);
  // Bottom row (gj = 0, right -> left: c = 7, 8, 9, 10)
  capGrid[3][0] = r5Col(7);
  capGrid[2][0] = r5Col(8);
  capGrid[1][0] = r5Col(9);
  capGrid[0][0] = r5Col(10);
  // Left col (gi = 0, bottom -> top: c = 11, 12, 13)
  capGrid[0][1] = r5Col(11);
  capGrid[0][2] = r5Col(12);
  capGrid[0][3] = r5Col(13);

  const capW = baseHalfW * ringWScale[5];
  const capH = baseHalfH * ringHScale[5];
  const domeDepth = span * 0.145;
  for (let gi = 1; gi <= 3; gi++) {
    for (let gj = 1; gj <= 3; gj++) {
      const nx = (gi - 2) / 2;
      const ny = (gj - 2) / 2;
      const rSq = Math.min(0.92, (nx * nx + ny * ny) * 0.72);
      const sqircle = 1.0 - 0.12 * nx * nx * ny * ny;
      const w = nx * capW * sqircle;
      const h = ny * capH * sqircle;
      const u =
        uR0 +
        span * 0.81 +
        span * 0.045 * (1 - nx * nx) +
        domeDepth * Math.sqrt(Math.max(0.05, 1.0 - rSq));
      capGrid[gi][gj] = makePoint(u, w, h);
    }
  }

  for (let gi = 0; gi < 4; gi++) {
    for (let gj = 0; gj < 4; gj++) {
      const a = capGrid[gi][gj];
      const b = capGrid[gi + 1][gj];
      const c = capGrid[gi + 1][gj + 1];
      const d = capGrid[gi][gj + 1];
      // Orient cleanly with outward fwdDir (flip winding when dirSign < 0)
      keptFaces.push({
        v: dirSign > 0 ? [a, d, c, b] : [a, b, c, d],
        block: 'body',
      });
    }
  }

  // 7. Integrated Recessed U-Nail Cavity (`nail_cavity`) + Curved Squoval Nail Plate (`nail_plate`)
  // 14-vertex skin U-border around dorsal opening (R2..R5, cols 14..2):
  const bCols = [14, 15, 0, 1, 2];
  const borderV: number[] = [
    rings[2][bCols[0]],
    rings[2][bCols[1]],
    rings[2][bCols[2]],
    rings[2][bCols[3]],
    rings[2][bCols[4]],
    rings[3][bCols[4]],
    rings[4][bCols[4]],
    rings[5][bCols[4]],
    rings[5][bCols[3]],
    rings[5][bCols[2]],
    rings[5][bCols[1]],
    rings[5][bCols[0]],
    rings[4][bCols[0]],
    rings[3][bCols[0]],
  ];
  const borderUW: Array<{ u: number; w: number; h: number }> = [
    ringUW[2][bCols[0]],
    ringUW[2][bCols[1]],
    ringUW[2][bCols[2]],
    ringUW[2][bCols[3]],
    ringUW[2][bCols[4]],
    ringUW[3][bCols[4]],
    ringUW[4][bCols[4]],
    ringUW[5][bCols[4]],
    ringUW[5][bCols[3]],
    ringUW[5][bCols[2]],
    ringUW[5][bCols[1]],
    ringUW[5][bCols[0]],
    ringUW[4][bCols[0]],
    ringUW[3][bCols[0]],
  ];

  // Compute center of dorsal opening for clean inward U-pocket inset
  let uMid = 0;
  let hAvg = 0;
  for (let k = 0; k < 14; k++) {
    uMid += borderUW[k].u;
    hAvg += borderUW[k].h;
  }
  uMid /= 14;
  hAvg /= 14;
  const uSpan = Math.max(0.8, borderUW[9].u - borderUW[2].u);
  const wSpan = Math.max(0.6, Math.abs(borderUW[5].w));

  // Trench ring T[0..13] recessed into the digit surface around the U-pocket
  const trenchV: number[] = new Array(14);
  const trenchDepth = baseHalfH * (isToe ? 0.16 : 0.17);
  for (let k = 0; k < 14; k++) {
    const bp = borderUW[k];
    const isDistalEdge = k >= 7 && k <= 11;
    const insetU = isDistalEdge ? 0.08 : 0.13;
    const insetW = isDistalEdge ? 0.12 : 0.14;
    const tu = bp.u + (uMid - bp.u) * insetU;
    const tw = bp.w * (1 - insetW);
    const th = bp.h - trenchDepth * (isDistalEdge ? 0.72 : 1.0);
    trenchV[k] = makePoint(tu, tw, th);
  }

  // Nail Plate 5x4 vertex grid (4x3 = 12 quads, 14 perimeter vertices matching T[0..13])
  const plateV: number[][] = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
  const rFracs = [0.0, 0.34, 0.68, 1.0];
  const cFracs = [-1.0, -0.48, 0.0, 0.48, 1.0];
  const uNailStart = borderUW[2].u + uSpan * (isBigToe ? 0.05 : 0.12);
  const uNailEnd = borderUW[9].u - uSpan * (isBigToe ? 0.01 : 0.02);
  const wNailHalf = wSpan * (isBigToe ? 0.85 : 0.80);

  for (let r = 0; r < 4; r++) {
    const rf = rFracs[r];
    for (let c = 0; c < 5; c++) {
      const cf = cFracs[c] * dirSign;
      const absC = Math.abs(cFracs[c]);
      // U-shaped cuticle dip at r=0 and rounded U-shaped free edge at r=3
      let u = uNailStart + (uNailEnd - uNailStart) * rf;
      let w = wNailHalf * cf;
      if (r === 0) {
        u += uSpan * (isBigToe ? 0.055 : 0.075) * (absC * absC - 0.35);
        w *= 1 - 0.12 * absC;
      } else if (r === 3) {
        u += uSpan * 0.055 * (1 - absC * absC);
        w *= 1 - 0.10 * absC;
      } else {
        w *= 1 - 0.03 * absC;
      }

      // Natural transverse convex nail arch resting cleanly proud of trench T
      const arch = Math.cos(clamp(absC, 0, 1) * Math.PI * 0.45);
      const baseH = hAvg + (borderUW[2].h - hAvg) * (1 - rf) * 0.45;
      const h =
        baseH +
        baseHalfH * (arch * 0.16 - 0.03) +
        (r === 0 ? -baseHalfH * 0.05 : 0) +
        (r === 3 ? baseHalfH * 0.03 : 0);

      plateV[r][c] = makePoint(u, w, h);
    }
  }

  const platePerim: number[] = [
    plateV[0][0],
    plateV[0][1],
    plateV[0][2],
    plateV[0][3],
    plateV[0][4],
    plateV[1][4],
    plateV[2][4],
    plateV[3][4],
    plateV[3][3],
    plateV[3][2],
    plateV[3][1],
    plateV[3][0],
    plateV[2][0],
    plateV[1][0],
  ];

  for (let k = 0; k < 14; k++) {
    const kn = (k + 1) % 14;
    // Skin fold -> trench bottom
    keptFaces.push({ v: [borderV[k], borderV[kn], trenchV[kn], trenchV[k]], block: 'nail_cavity' });
    // Trench bottom -> nail plate border
    keptFaces.push({ v: [trenchV[k], trenchV[kn], platePerim[kn], platePerim[k]], block: 'nail_cavity' });
  }

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      keptFaces.push({
        v: [plateV[r][c], plateV[r][c + 1], plateV[r + 1][c + 1], plateV[r + 1][c]],
        block: 'nail_plate',
      });
    }
  }

  return true;
}

/**
 * Rebuilds all 20 distal digits (10 fingers + 10 toes) with clean cylindrical quad loops,
 * smooth rounded U-tips ("acabamento em U nas pontas"), and integrated recessed U-nail beds
 * so nails sit flush with zero sharp corners/triangles or skin clipping.
 */
export function rebuildDigitTipsAndNails(mesh: RawMesh): void {
  const V = mesh.verts.length;
  const rx = new Float32Array(V);
  const ry = new Float32Array(V);
  const rz = new Float32Array(V);
  for (let i = 0; i < V; i++) {
    rx[i] = mesh.verts[i].x;
    ry[i] = mesh.verts[i].y;
    rz[i] = mesh.verts[i].z;
  }

  const rig = bakeBodyAndHandRig(rx, ry, rz, mesh.faces, true);
  const specs: DigitRebuildSpec[] = [];
  const allDroppedFaces = new Set<number>();

  // --- A. 10 FINGERS (5 on +X, 5 on -X) ---
  const handSides: Array<{ sideSign: 1 | -1; sRig: HandSideRig }> = [
    { sideSign: 1, sRig: rig.posX },
    { sideSign: -1, sRig: rig.negX },
  ];

  for (const { sideSign, sRig } of handSides) {
    for (let fId = 0; fId < sRig.fingers.length; fId++) {
      const fMeta = sRig.fingers[fId];
      if (!fMeta) continue;
      const isThumb = fMeta.id === 0;
      const fwdDir = vNorm(fMeta.axisFwd);
      let dorsalDir: Vec3;
      if (isThumb) {
        const rawThumbDorsal: Vec3 = [sideSign * 0.24, 0.82, 0.52];
        const td = vDot(rawThumbDorsal, fwdDir);
        dorsalDir = vNorm([
          rawThumbDorsal[0] - fwdDir[0] * td,
          rawThumbDorsal[1] - fwdDir[1] * td,
          rawThumbDorsal[2] - fwdDir[2] * td,
        ]);
      } else {
        dorsalDir = vNorm([-fMeta.axisPalm[0], -fMeta.axisPalm[1], -fMeta.axisPalm[2]]);
      }
      const latDir = vNorm(vCross(fwdDir, dorsalDir));

      const tCut = isThumb ? 0.77 : 0.79;
      const tMinFace = isThumb ? 0.65 : 0.68;
      const tipVerts = new Uint8Array(V);
      for (let vi = 0; vi < V; vi++) {
        if (
          rig.armSide[vi] === sideSign &&
          rig.fingerId[vi] === fMeta.id &&
          rig.fingerWeight[vi] >= 0.45 &&
          rig.fingerT[vi] > tCut
        ) {
          tipVerts[vi] = 1;
        }
      }

      const dropFaces = new Set<number>();
      for (let fi = 0; fi < mesh.faces.length; fi++) {
        if (allDroppedFaces.has(fi)) continue;
        const fv = mesh.faces[fi].v;
        let hasTip = false;
        let sameSide = true;
        let allDistal = true;
        for (let k = 0; k < fv.length; k++) {
          const vi = fv[k];
          if (rig.armSide[vi] !== sideSign) sameSide = false;
          if (tipVerts[vi]) hasTip = true;
          if (rig.fingerT[vi] < tMinFace) allDistal = false;
        }
        if (sameSide && hasTip && allDistal) {
          dropFaces.add(fi);
        }
      }

      if (dropFaces.size >= 3) {
        dropFaces.forEach((fi) => allDroppedFaces.add(fi));
        specs.push({
          id: fMeta.id,
          sideSign,
          isToe: false,
          dropFaces,
          fwdDir,
          dorsalDir,
          latDir,
          origTipLen: Math.max(2.6, vDist(fMeta.dip, fMeta.tip) * 0.72),
          maxLatCap: isThumb ? 3.2 : fMeta.id === 4 ? 2.1 : 2.55,
        });
      }
    }
  }

  // --- B. 10 TOES (5 on +X, 5 on -X) ---
  // Note: Big toe (ti = 0) uses zCut = 31.8 and minTipLen = 5.6 so its nail plate enters deeper
  // (~50% longer & noticeably larger than the 2nd..5th toes on both Suave CC, Anatômica, and 1650v).
  const toeZones: Array<{
    xMin: number;
    xMax: number;
    zCut: number;
    latTilt: number;
    maxLatCap: number;
    minTipLen: number;
  }> = [
    { xMin: 30.5, xMax: 40.0, zCut: 31.8, latTilt: -0.05, maxLatCap: 4.35, minTipLen: 5.6 },
    { xMin: 40.2, xMax: 45.4, zCut: 30.7, latTilt: 0.02, maxLatCap: 2.35, minTipLen: 4.1 },
    { xMin: 45.4, xMax: 49.4, zCut: 28.0, latTilt: 0.05, maxLatCap: 2.05, minTipLen: 3.6 },
    { xMin: 49.4, xMax: 52.4, zCut: 23.0, latTilt: 0.08, maxLatCap: 1.75, minTipLen: 3.1 },
    { xMin: 52.5, xMax: 56.0, zCut: 19.2, latTilt: 0.14, maxLatCap: 1.55, minTipLen: 2.7 },
  ];

  for (const sideSign of [1, -1] as const) {
    for (let ti = 0; ti < toeZones.length; ti++) {
      const tz = toeZones[ti];
      const tipVerts = new Uint8Array(V);
      for (let vi = 0; vi < V; vi++) {
        const sx = rx[vi] * sideSign;
        if (ry[vi] < -395 && sx >= tz.xMin && sx <= tz.xMax && rz[vi] > tz.zCut) {
          tipVerts[vi] = 1;
        }
      }

      const dropFaces = new Set<number>();
      for (let fi = 0; fi < mesh.faces.length; fi++) {
        if (allDroppedFaces.has(fi)) continue;
        const fv = mesh.faces[fi].v;
        if (fv.some((vi) => tipVerts[vi])) {
          dropFaces.add(fi);
        }
      }

      if (dropFaces.size >= 2) {
        dropFaces.forEach((fi) => allDroppedFaces.add(fi));
        const dorsalDir = vNorm([sideSign * tz.latTilt, 0.96, 0.24]);
        const rawFwd: Vec3 = [sideSign * (ti === 4 ? 0.1 : 0.03), -0.18, 0.98];
        const fwdDotD = vDot(rawFwd, dorsalDir);
        const fwdDir = vNorm([
          rawFwd[0] - dorsalDir[0] * fwdDotD,
          rawFwd[1] - dorsalDir[1] * fwdDotD,
          rawFwd[2] - dorsalDir[2] * fwdDotD,
        ]);
        const latDir = vNorm(vCross(fwdDir, dorsalDir));

        specs.push({
          id: ti,
          sideSign,
          isToe: true,
          dropFaces,
          fwdDir,
          dorsalDir,
          latDir,
          origTipLen: tz.minTipLen,
          maxLatCap: tz.maxLatCap,
        });
      }
    }
  }

  // Keep all non-excised faces, then stitch each digit's new U-tip cleanly
  const keptFaces: FacePoly[] = [];
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    if (!allDroppedFaces.has(fi)) keptFaces.push(mesh.faces[fi]);
  }

  for (let s = 0; s < specs.length; s++) {
    const sp = specs[s];
    const ok = appendSmoothUTipAndNail(mesh.verts, mesh.faces, keptFaces, sp);
    if (!ok) {
      // Fallback safety: restore original faces if loop extraction failed
      sp.dropFaces.forEach((fi) => keptFaces.push(mesh.faces[fi]));
    }
  }

  // Compact unreferenced old excised vertices
  const usedV = new Uint8Array(mesh.verts.length);
  for (let fi = 0; fi < keptFaces.length; fi++) {
    const fv = keptFaces[fi].v;
    for (let k = 0; k < fv.length; k++) usedV[fv[k]] = 1;
  }
  const remap = new Int32Array(mesh.verts.length).fill(-1);
  const compactVerts: Vertex3D[] = [];
  for (let vi = 0; vi < mesh.verts.length; vi++) {
    if (!usedV[vi]) continue;
    remap[vi] = compactVerts.length;
    compactVerts.push(mesh.verts[vi]);
  }
  for (let fi = 0; fi < keptFaces.length; fi++) {
    keptFaces[fi].v = keptFaces[fi].v.map((vi) => remap[vi]);
  }

  mesh.verts = compactVerts;
  mesh.faces = keptFaces;
}

/**
 * Priority-Focused Anatomical Retopology ("Anatômica Otimizada"):
 * 1. Cleanup Pass: Symmetrically simplifies low-priority/clothing-covered smooth body tubes
 *    (thighs, calves, torso/back/belly/waist, upper arms, forearms) so polygons are ~2x cleaner & lighter.
 * 2. Pass 1: Manifold Loop subdivision STRICTLY on Priority Zones:
 *    - Head + ears (for smooth studio silhouette & hybrid quad head)
 *    - Articulated fingers/knuckles (leaving wrist & flat palm efficient)
 *    - Tight bending joints ONLY: knees, elbows, hips, shoulders, ankles
 * 3. Pass 2: Micro-detail strictly on eye rims, nose tip/nostrils & mouth lips (NOT ears/cheeks!).
 * 4. Pass 3: Tangential relaxation + 6 passes of Taubin head-silhouette smoothing.
 * 5. Pass 4: Rounded ear sculpt + hybrid studio quads (head + body tubes, keeping mid-face triangles)
 *    + 20 structured concentric-quad nail sockets (10 fingers + 10 toes).
 */
export function refineHandRegion(mesh: RawMesh, _xThreshold = 152): RawMesh {
  // Step 0: Clean & lighten low-priority cylindrical/clothing-covered body tubes first!
  const cleaned = simplifyLowPriorityBodyZones(mesh);

  // Pass 1: Subdivide ONLY high-priority areas that truly benefit beyond Base1650:
  // - Head & ears (smooth anime quad dome + rounded ears)
  // - Tight surgical joint hinges ONLY (shoulders, elbows, wrists, hips, knees, ankles)
  // Note: Base1650 hands (1,332f) and feet (1,312f) already have well-modeled 5-digit geometry,
  // and receive our 20 clean structured quad nail sockets in Pass 4 without bloating finger/sole polygons!
  const pass1 = subdivideSelectedTriangles(
    cleaned,
    (_cx, cy, cz, acx) => {
      const isHeadAndNeck = cy >= 80;
      // Full anatomical shoulder girdle: deltoid cap, glenohumeral socket, axilla fold,
      // posterior scapula unfolding zone & anterior clavicle/pectoral tendon
      const isShoulderGirdle = acx >= 36 && acx <= 74 && cy >= 6 && cy <= 72;
      const isScapulaZone = acx >= 12 && acx <= 54 && cy >= 4 && cy <= 68 && cz <= -6;
      const isClaviclePecZone = acx >= 18 && acx <= 54 && cy >= 34 && cy <= 72 && cz > -6;
      const isElbowJoint = acx >= 100 && acx <= 120 && cy >= -36 && cy <= -6;
      const isWristJoint = acx >= 143 && acx <= 154 && cy >= -92 && cy <= -56;
      const isHipFold = acx < 68 && cy <= -90 && cy >= -120;
      const isKneeJoint = acx < 68 && cy <= -214 && cy >= -246;
      const isAnkleJoint = acx < 68 && cy <= -362 && cy >= -384;
      return (
        isHeadAndNeck ||
        isShoulderGirdle ||
        isScapulaZone ||
        isClaviclePecZone ||
        isElbowJoint ||
        isWristJoint ||
        isHipFold ||
        isKneeJoint ||
        isAnkleJoint
      );
    },
    0.52
  );

  // Pass 2: High-density face polygons + hidden reserve polygons tucked in the axilla/lateral-scapula fold
  // so raising the arms 130° overhead unfolds smoothly with zero pinching or stretched triangles!
  const pass2 = subdivideSelectedTriangles(
    pass1,
    (_cx, cy, cz, acx) => {
      const isSculptedFace = acx < 24.5 && cy >= 96.0 && cy <= 160.0 && cz >= 4.0;
      const isAxillaReserveFold = acx >= 42 && acx <= 66 && cy >= 14 && cy <= 46;
      return isSculptedFace || isAxillaReserveFold;
    },
    0.42
  );

  // Pass 3: Tangential relaxation + Taubin smoothing -> Reference 3D Polygon Face Sculpt -> final silky polish
  relaxMeshTangential(
    pass2,
    (v) => v.y >= 82 || (Math.abs(v.x) >= 34 && Math.abs(v.x) <= 72 && v.y >= 8 && v.y <= 70),
    3,
    0.30
  );
  smoothHeadSilhouetteTaubin(pass2, 5);
  applyReferenceFaceSculpt(pass2);
  relaxMeshTangential(
    pass2,
    (v) => v.y >= 94 && v.z >= 6,
    2,
    0.22
  );
  smoothHeadSilhouetteTaubin(pass2, 2);

  // Pass 4: Soft anatomical ear relief, clean hybrid QUADS on cranium + body tubes (keeping mid-face triangles),
  // and 20 structured concentric-quad nail sockets (10 fingers + 10 toes)
  sculptAnatomicalEars(pass2);
  convertHybridZonesToQuads(pass2);
  rebuildDigitTipsAndNails(pass2);

  return pass2;
}

/**
 * Lightweight 5-Stage Anatomical T-Pose Retopology (~7,800 hybrid Quad+Tri polygons):
 * - Obeys 100% of `docs/01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md`:
 *   0. `simplifyLowPriorityBodyZones` (manifold link-condition edge collapse on low-priority tubes)
 *   1. Single-pass anti-T-junction `subdivideSelectedTriangles` on head/face & shoulder/scapula/axilla girdle
 *   2. `relaxMeshTangential` + `smoothHeadSilhouetteTaubin` + `applyReferenceFaceSculpt`
 *   3. `sculptAnatomicalEars` + `convertHybridZonesToQuads` (Quads on cranium/body + Triangles on mid-face/digits)
 *   4. `rebuildDigitTipsAndNails` (all 20 anatomical digits with raycasted nail sockets)
 */
export function refineLightweightAnatomicalTPoseBase(mesh: RawMesh): RawMesh {
  const cleaned = simplifyLowPriorityBodyZones(mesh);

  const pass1 = subdivideSelectedTriangles(
    cleaned,
    (_cx, cy, cz, acx) => {
      const isFrontFaceAndEars = cy >= 84 && (cz >= -6 || acx >= 20);
      const isShoulderGirdle = acx >= 38 && acx <= 70 && cy >= 14 && cy <= 64;
      const isScapulaAxilla = acx >= 22 && acx <= 56 && cy >= 12 && cy <= 60 && cz <= -4;
      return isFrontFaceAndEars || isShoulderGirdle || isScapulaAxilla;
    },
    0.5
  );

  relaxMeshTangential(
    pass1,
    (v) => v.y >= 82 || (Math.abs(v.x) >= 34 && Math.abs(v.x) <= 72 && v.y >= 8 && v.y <= 70),
    3,
    0.3
  );
  smoothHeadSilhouetteTaubin(pass1, 5);
  applyReferenceFaceSculpt(pass1);
  relaxMeshTangential(
    pass1,
    (v) => v.y >= 94 && v.z >= 6,
    2,
    0.22
  );
  smoothHeadSilhouetteTaubin(pass1, 2);

  sculptAnatomicalEars(pass1);
  convertHybridZonesToQuads(pass1);
  rebuildDigitTipsAndNails(pass1);

  return pass1;
}

/**
 * Selective Priority "Suave CC" Builder:
 * Keeps low-priority/clothing-covered tubes (torso, belly, back, thighs, calves, forearms)
 * super light and clean while giving extra smooth resolution strictly to Priority Zones:
 * Head/Face, Hands/Fingers, Feet/Toes, and Bending Joints — preserving rounded ears & all 20 nail sockets!
 */
export function buildSelectiveSuaveCC(mesh: RawMesh): RawMesh {
  const cleaned = simplifyLowPriorityBodyZones(mesh);

  // Pass 1: Head & neck + articulated fingers/palm + front toes/ankle + all major bending joints
  const pass1 = subdivideSelectedTriangles(
    cleaned,
    (_cx, cy, cz, acx) => {
      const isHeadAndNeck = cy >= 80;
      const isFingers = (acx >= 162 || (acx >= 152 && cz > 4)) && cy > -150 && cy < 25;
      const isAnkleAndToes = acx < 68 && ((cy <= -358 && cy >= -386) || (cy <= -386 && cz >= 10));
      const isShoulder =
        (acx >= 36 && acx <= 74 && cy >= 6 && cy <= 72) ||
        (acx >= 12 && acx <= 54 && cy >= 4 && cy <= 68 && cz <= -6) ||
        (acx >= 18 && acx <= 54 && cy >= 34 && cy <= 72 && cz > -6);
      const isElbow = acx >= 98 && acx <= 122 && cy >= -38 && cy <= -4;
      const isHip = acx < 68 && cy <= -86 && cy >= -124;
      const isKnee = acx < 68 && cy <= -208 && cy >= -252;
      return isHeadAndNeck || isFingers || isAnkleAndToes || isShoulder || isElbow || isHip || isKnee;
    },
    0.55
  );

  // Pass 2: Extra silky detail strictly on the sculpted face, axilla reserve fold & knee/elbow caps
  const pass2 = subdivideSelectedTriangles(
    pass1,
    (_cx, cy, cz, acx) => {
      const isFrontFace = acx < 24.5 && cy >= 96 && cy <= 160 && cz >= 4.0;
      const isAxillaReserveFold = acx >= 42 && acx <= 66 && cy >= 14 && cy <= 46;
      const isKneeAndElbowCap =
        (acx < 68 && cy <= -220 && cy >= -240) || (acx >= 104 && acx <= 116 && cy >= -30 && cy <= -12);
      return isFrontFace || isAxillaReserveFold || isKneeAndElbowCap;
    },
    0.44
  );

  relaxMeshTangential(
    pass2,
    (v) =>
      v.y >= 82 ||
      Math.abs(v.x) >= 152 ||
      v.y <= -360 ||
      (Math.abs(v.x) >= 34 && Math.abs(v.x) <= 72 && v.y >= 8 && v.y <= 70),
    3,
    0.30
  );
  smoothHeadSilhouetteTaubin(pass2, 6);
  applyReferenceFaceSculpt(pass2);
  relaxMeshTangential(
    pass2,
    (v) => v.y >= 94 && v.z >= 6,
    2,
    0.22
  );
  smoothHeadSilhouetteTaubin(pass2, 2);

  sculptAnatomicalEars(pass2);
  convertHybridZonesToQuads(pass2);
  rebuildDigitTipsAndNails(pass2);

  return pass2;
}

/**
 * Computes per-face anatomical concavity / crease ambient occlusion (0..1)
 * so knuckles, inter-finger webs, palm lines, and facial features read crisply in 2D shading.
 */
export function computeFaceCavity(
  shell: Pick<MeshShell, 'verts' | 'faces' | 'fNorms' | 'fCenters' | 'restX' | 'restY'>
): Float32Array {
  const F = shell.faces.length;
  const cavity = new Float32Array(F);
  const edgeToFace = new Map<string, number>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const accum = new Float32Array(F);
  const counts = new Uint8Array(F);

  for (let fi = 0; fi < F; fi++) {
    const fv = shell.faces[fi].v;
    const len = fv.length;
    for (let k = 0; k < len; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % len];
      const key = eKey(a, b);
      const other = edgeToFace.get(key);
      if (other === undefined) {
        edgeToFace.set(key, fi);
      } else {
        const f3 = fi * 3;
        const o3 = other * 3;
        const n0x = shell.fNorms[f3];
        const n0y = shell.fNorms[f3 + 1];
        const n0z = shell.fNorms[f3 + 2];
        const n1x = shell.fNorms[o3];
        const n1y = shell.fNorms[o3 + 1];
        const n1z = shell.fNorms[o3 + 2];

        const dotN = clamp(n0x * n1x + n0y * n1y + n0z * n1z, -1, 1);
        const dx = shell.fCenters[o3] - shell.fCenters[f3];
        const dy = shell.fCenters[o3 + 1] - shell.fCenters[f3 + 1];
        const dz = shell.fCenters[o3 + 2] - shell.fCenters[f3 + 2];
        const foldSign = dx * n0x + dy * n0y + dz * n0z;
        const crease = foldSign > 0 ? Math.pow(1 - dotN, 0.72) : 0;

        accum[fi] += crease;
        accum[other] += crease;
        counts[fi]++;
        counts[other]++;
      }
    }
  }

  for (let fi = 0; fi < F; fi++) {
    if (counts[fi] === 0) continue;
    const avg = accum[fi] / counts[fi];
    const f3 = fi * 3;
    const ax = Math.abs(shell.fCenters[f3]);
    const cy = shell.fCenters[f3 + 1];
    const zoneGain = ax > 142 ? 1.55 : cy < -388 ? 1.4 : cy > 105 ? 1.25 : 0.85;
    cavity[fi] = clamp(avg * 2.1 * zoneGain, 0, 1);
  }

  return cavity;
}

interface AdjEdge {
  to: number;
  w: number;
}

/**
 * Exact Float64 min-heap Dijkstra for geodesic distances along the mesh edge graph.
 */
function runGeodesicDijkstra(
  adj: AdjEdge[][],
  seeds: number[],
  allowed: Uint8Array,
  maxDist = Infinity
): { dist: Float64Array; prev: Int32Array } {
  const V = adj.length;
  const dist = new Float64Array(V);
  dist.fill(Infinity);
  const prev = new Int32Array(V);
  prev.fill(-1);

  const heapV: number[] = [];
  const heapD: number[] = [];

  const push = (v: number, d: number) => {
    heapV.push(v);
    heapD.push(d);
    let i = heapV.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapD[p] <= heapD[i]) break;
      const tv = heapV[p];
      const td = heapD[p];
      heapV[p] = heapV[i];
      heapD[p] = heapD[i];
      heapV[i] = tv;
      heapD[i] = td;
      i = p;
    }
  };

  const pop = (): [number, number] => {
    const rv = heapV[0];
    const rd = heapD[0];
    const lv = heapV.pop()!;
    const ld = heapD.pop()!;
    if (heapV.length > 0) {
      heapV[0] = lv;
      heapD[0] = ld;
      let i = 0;
      const n = heapV.length;
      while (true) {
        let sm = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && heapD[l] < heapD[sm]) sm = l;
        if (r < n && heapD[r] < heapD[sm]) sm = r;
        if (sm === i) break;
        const tv = heapV[sm];
        const td = heapD[sm];
        heapV[sm] = heapV[i];
        heapD[sm] = heapD[i];
        heapV[i] = tv;
        heapD[i] = td;
        i = sm;
      }
    }
    return [rv, rd];
  };

  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    if (!allowed[s]) continue;
    dist[s] = 0;
    push(s, 0);
  }

  while (heapV.length > 0) {
    const [u, d0] = pop();
    if (d0 > dist[u] + 1e-9 || d0 > maxDist) continue;
    const nbrs = adj[u];
    for (let i = 0; i < nbrs.length; i++) {
      const e = nbrs[i];
      const v = e.to;
      if (!allowed[v]) continue;
      const nd = d0 + e.w;
      if (nd < dist[v] && nd <= maxDist) {
        dist[v] = nd;
        prev[v] = u;
        push(v, nd);
      }
    }
  }

  return { dist, prev };
}

/**
 * Smooths a scalar vertex weight field over the mesh graph (subset of indices)
 * so no adjacent edge ever suffers a sharp weight discontinuity.
 */
function smoothScalarOnSubset(
  arr: Float32Array,
  adj: AdjEdge[][],
  subset: number[],
  passes: number,
  lambda = 0.5
): void {
  const scratch = new Float32Array(subset.length);
  for (let p = 0; p < passes; p++) {
    for (let idx = 0; idx < subset.length; idx++) {
      const u = subset[idx];
      const nbrs = adj[u];
      if (nbrs.length === 0) {
        scratch[idx] = arr[u];
        continue;
      }
      let sum = 0;
      for (let k = 0; k < nbrs.length; k++) sum += arr[nbrs[k].to];
      scratch[idx] = arr[u] * (1 - lambda) + (sum / nbrs.length) * lambda;
    }
    for (let idx = 0; idx < subset.length; idx++) {
      arr[subset[idx]] = scratch[idx];
    }
  }
}

function createEmptySideRig(side: 1 | -1): HandSideRig {
  const shoulder: Vec3 = [side * 64, 24, -15];
  const elbow: Vec3 = [side * 111, -22, -17];
  const wrist: Vec3 = [side * 150, -74, 5];
  const armAxis = vNorm(vSub(elbow, shoulder));
  const forearmAxis = vNorm(vSub(wrist, elbow));
  let elbowAxis = vCross(armAxis, forearmAxis);
  elbowAxis = vLen(elbowAxis) > 0.05 ? vNorm(elbowAxis) : [-1, 0, 0];
  return {
    side,
    shoulder,
    elbow,
    wrist,
    palm: [side * 162, -89, 10],
    forearmAxis,
    armAxis,
    elbowAxis,
    handFwd: vNorm([side * 0.675, -0.732, 0.092]),
    handLat: [0, 0.09, 0.995],
    palmIn: vNorm([-side * 0.736, -0.676, 0.033]),
    fingers: [],
    valid: false,
  };
}

/**
 * Bakes topological limb separation (preventing leg/hip bones from ever tearing hand meshes)
 * and geodesic 5-finger + wrist + forearm rigging with Laplacian weight diffusion for both hands.
 */
export function bakeBodyAndHandRig(
  restX: Float32Array,
  restY: Float32Array,
  restZ: Float32Array,
  faces: FacePoly[],
  refined = false
): BodyAndHandRig {
  const V = restX.length;
  const F = faces.length;

  // 1. Build undirected edge graph & audit hand topology (only true interior hand edges)
  const adjSet: Array<Set<number>> = Array.from({ length: V }, () => new Set());
  const globalEdgeCounts = new Map<string, number>();
  const globalEdgeVerts = new Map<string, [number, number]>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  let handFacesCount = 0;
  const handEdgeSet = new Set<string>();
  const isNailVert = new Uint8Array(V);
  const hasBodyFace = new Uint8Array(V);
  let hasStructuredNailSockets = false;

  for (let fi = 0; fi < F; fi++) {
    const faceObj = faces[fi];
    const fv = faceObj.v;
    const len = fv.length;
    const isNailFace = faceObj.block === 'nail_cavity' || faceObj.block === 'nail_plate';
    if (isNailFace) {
      hasStructuredNailSockets = true;
      for (let k = 0; k < len; k++) isNailVert[fv[k]] = 1;
    } else {
      for (let k = 0; k < len; k++) hasBodyFace[fv[k]] = 1;
    }

    let faceMaxAx = 0;
    let faceAvgY = 0;
    for (let k = 0; k < len; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % len];
      adjSet[a].add(b);
      adjSet[b].add(a);
      const key = eKey(a, b);
      globalEdgeCounts.set(key, (globalEdgeCounts.get(key) || 0) + 1);
      if (!globalEdgeVerts.has(key)) globalEdgeVerts.set(key, [a, b]);
      faceMaxAx = Math.max(faceMaxAx, Math.abs(restX[a]));
      faceAvgY += restY[a];
    }
    faceAvgY /= len;

    if (!isNailFace && faceMaxAx > 142 && faceAvgY > -145 && faceAvgY < 10) {
      handFacesCount++;
      for (let k = 0; k < len; k++) {
        const a = fv[k];
        const b = fv[(k + 1) % len];
        handEdgeSet.add(eKey(a, b));
      }
    }
  }

  let nonManifoldEdges = 0;
  let openBoundaryEdges = 0;
  handEdgeSet.forEach((key) => {
    const cnt = globalEdgeCounts.get(key) || 0;
    if (cnt > 2) nonManifoldEdges++;
    else if (cnt === 1) openBoundaryEdges++;
  });

  const adj: AdjEdge[][] = new Array(V);
  for (let i = 0; i < V; i++) {
    const list: AdjEdge[] = [];
    const ix = restX[i];
    const iy = restY[i];
    const iz = restZ[i];
    for (const j of adjSet[i]) {
      list.push({
        to: j,
        w: Math.hypot(restX[j] - ix, restY[j] - iy, restZ[j] - iz),
      });
    }
    adj[i] = list;
  }

  // 2. Strict Topological Limb Separation (BFS)
  const armSide = new Int8Array(V);
  const armWeight = new Float32Array(V);
  const forearmWeight = new Float32Array(V);
  const forearmTwist = new Float32Array(V);
  const wristWeight = new Float32Array(V);
  const legSide = new Int8Array(V);
  const legWeight = new Float32Array(V);
  const shinWeight = new Float32Array(V);
  const ankleWeight = new Float32Array(V);
  const toeWeight = new Float32Array(V);
  const kneeFrontSign = new Float32Array(V);
  const fingerId = new Int8Array(V).fill(-1);
  const fingerId2 = new Int8Array(V).fill(-1);
  const fingerWeight = new Float32Array(V);
  const fingerWeight2 = new Float32Array(V);
  const fingerT = new Float32Array(V);
  const dorsalSign = new Float32Array(V);

  const isDisconnectedNail = new Uint8Array(V);
  for (let i = 0; i < V; i++) {
    if (isNailVert[i] && !hasBodyFace[i]) isDisconnectedNail[i] = 1;
  }

  const isLegTopo = new Uint8Array(V);
  const legQueue: number[] = [];
  for (let i = 0; i < V; i++) {
    if (isDisconnectedNail[i]) continue;
    if (restY[i] < -165 && Math.abs(restX[i]) < 85) {
      isLegTopo[i] = 1;
      legQueue.push(i);
    }
  }
  let qHead = 0;
  while (qHead < legQueue.length) {
    const u = legQueue[qHead++];
    const nbrs = adj[u];
    for (let k = 0; k < nbrs.length; k++) {
      const v = nbrs[k].to;
      if (isLegTopo[v] || isDisconnectedNail[v]) continue;
      if (restY[v] < -74 && Math.abs(restX[v]) < 86) {
        isLegTopo[v] = 1;
        legQueue.push(v);
      }
    }
  }

  // Measure anatomical Hip, Knee, Ankle, and Toe-Ball pivots directly from leg geometry
  const measureLegRig = (side: 1 | -1): LegSideRig => {
    const kneeSlice: number[] = [];
    const ankleSlice: number[] = [];
    for (let i = 0; i < legQueue.length; i++) {
      const vi = legQueue[i];
      const sx = restX[vi] * side;
      if (sx < 6) continue;
      const y = restY[vi];
      if (y <= -215 && y >= -245) kneeSlice.push(vi);
      if (y <= -362 && y >= -388) ankleSlice.push(vi);
    }
    const meanPt = (idxs: number[], fb: Vec3): Vec3 => {
      if (idxs.length < 3) return fb;
      let x = 0;
      let y = 0;
      let z = 0;
      for (let i = 0; i < idxs.length; i++) {
        x += restX[idxs[i]];
        y += restY[idxs[i]];
        z += restZ[idxs[i]];
      }
      const inv = 1 / idxs.length;
      return [x * inv, y * inv, z * inv];
    };
    const knee = meanPt(kneeSlice, [side * 28, -230, -10]);
    const ankle = meanPt(ankleSlice, [side * 30, -376, -24]);
    return {
      side,
      hip: [side * 28, -102, -6],
      knee,
      ankle,
      toeBallY: -406,
      toeBallZInner: 16.5,
      toeBallZSlope: 0.28,
    };
  };

  const legPosX = measureLegRig(1);
  const legNegX = measureLegRig(-1);

  for (let i = 0; i < legQueue.length; i++) {
    const vi = legQueue[i];
    const x = restX[vi];
    const ax = Math.abs(x);
    const y = restY[vi];
    const z = restZ[vi];
    const side: 1 | -1 = x >= 0 ? 1 : -1;
    legSide[vi] = ax < 0.3 ? 0 : side;

    const lRig = side > 0 ? legPosX : legNegX;
    // Slight smooth hip crease offset: groin/front bends slightly higher than glute fold for natural sitting
    const hipShift = z > 0 ? 8 : -10;
    const centerAtten = smoothstep(0.0, 7.5, ax);
    const rawHipW = smoothstep(-78 + hipShift, -138 + hipShift * 0.5, y);
    // Keep pelvis midline (x=0) softly anchored so thighs never tear at the crotch seam
    legWeight[vi] = rawHipW * (y < -126 ? 1 : Math.max(centerAtten, smoothstep(-108, -130, y)));

    // Smooth knee bend band centered right on anatomical knee center
    shinWeight[vi] = smoothstep(lRig.knee[1] + 24, lRig.knee[1] - 26, y);

    // Smooth ankle bend band centered on anatomical ankle center
    ankleWeight[vi] = smoothstep(lRig.ankle[1] + 20, lRig.ankle[1] - 18, y);

    // Diagonal metatarsophalangeal (MTP) ball-of-foot crease for natural 5-toe flexion
    if (y < -384) {
      const zMtp = lRig.toeBallZInner - clamp(ax - 28, 0, 26) * lRig.toeBallZSlope;
      const footMask = smoothstep(-384, -395, y);
      toeWeight[vi] = smoothstep(zMtp - 5.5, zMtp + 6.0, z) * footMask;
    }

    // Anterior patella (kneecap) factor for subtle volume preservation when sitting deeply
    const kneeDist = (y - lRig.knee[1]) / 24;
    const kneeBand = Math.exp(-kneeDist * kneeDist);
    kneeFrontSign[vi] = kneeBand * smoothstep(lRig.knee[2] - 2, lRig.knee[2] + 18, z);
  }

  // Laplacian-smooth leg joint weights across mesh edges so knees, hips, ankles & toes NEVER crease jaggedly!
  smoothScalarOnSubset(legWeight, adj, legQueue, 3, 0.48);
  smoothScalarOnSubset(shinWeight, adj, legQueue, 3, 0.48);
  smoothScalarOnSubset(ankleWeight, adj, legQueue, 2, 0.45);
  smoothScalarOnSubset(toeWeight, adj, legQueue, 2, 0.45);

  const floodArm = (side: 1 | -1): number[] => {
    const visited = new Uint8Array(V);
    const queue: number[] = [];
    for (let i = 0; i < V; i++) {
      if (isLegTopo[i] || isDisconnectedNail[i]) continue;
      const sx = restX[i] * side;
      if (sx > 82 && restY[i] > -145 && restY[i] < 75) {
        visited[i] = 1;
        queue.push(i);
      }
    }
    let h = 0;
    while (h < queue.length) {
      const u = queue[h++];
      const nbrs = adj[u];
      for (let k = 0; k < nbrs.length; k++) {
        const v = nbrs[k].to;
        if (visited[v] || isLegTopo[v] || isDisconnectedNail[v]) continue;
        const sx = restX[v] * side;
        const yv = restY[v];
        if ((sx > 48 && yv > -145 && yv < 80) || (sx > 43 && yv > 18 && yv < 76)) {
          visited[v] = 1;
          queue.push(v);
        }
      }
    }
    for (let i = 0; i < queue.length; i++) {
      armSide[queue[i]] = side;
    }
    return queue;
  };

  const posArmVerts = floodArm(1);
  const negArmVerts = floodArm(-1);

  const avgOf = (indices: number[], fallback: Vec3): Vec3 => {
    if (indices.length === 0) return fallback;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < indices.length; i++) {
      const vi = indices[i];
      x += restX[vi];
      y += restY[vi];
      z += restZ[vi];
    }
    const inv = 1 / indices.length;
    return [x * inv, y * inv, z * inv];
  };

  let totalHandVertices = 0;
  let totalFingersRigged = 0;

  const buildSideRig = (side: 1 | -1, armVerts: number[]): HandSideRig => {
    const rig = createEmptySideRig(side);
    if (armVerts.length < 30) return rig;

    const shoulderSlice: number[] = [];
    const elbowSlice: number[] = [];
    const wristSlice: number[] = [];
    const palmSlice: number[] = [];
    const handVerts: number[] = [];
    const allowedHand = new Uint8Array(V);

    for (let i = 0; i < armVerts.length; i++) {
      const vi = armVerts[i];
      const sx = restX[vi] * side;
      const y = restY[vi];
      // True anatomical glenohumeral socket ring right under the acromion (y~74) & above axilla (y~27)
      if (sx >= 46 && sx <= 58 && y >= 34 && y <= 72) shoulderSlice.push(vi);
      if (sx >= 104 && sx <= 118 && y > -45 && y < 10) elbowSlice.push(vi);
      if (sx >= 145 && sx <= 152 && y > -95 && y < -45) wristSlice.push(vi);
      if (sx >= 153 && sx <= 170 && y > -108 && y < -68) palmSlice.push(vi);
      if (sx >= 143) {
        allowedHand[vi] = 1;
        handVerts.push(vi);
        totalHandVertices++;
      }
    }

    rig.shoulder = avgOf(shoulderSlice, rig.shoulder);
    // Seat humeral head at true anatomical center directly beneath the acromion (y ~ 57.5, ~17mm under shoulder top y=74.8)
    // so the rotated outer deltoid meets the trapezius/acromion seamlessly with ZERO V-notch or Barbie-doll slot!
    rig.shoulder[1] = clamp(rig.shoulder[1] + 7.0, 56.5, 58.5);
    rig.elbow = avgOf(elbowSlice, rig.elbow);
    rig.wrist = avgOf(wristSlice, rig.wrist);
    rig.palm = avgOf(palmSlice, rig.palm);
    rig.forearmAxis = vNorm(vSub(rig.wrist, rig.elbow));

    const shToEl = vSub(rig.elbow, rig.shoulder);
    const elToWr = vSub(rig.wrist, rig.elbow);
    const elLen = vLen(elToWr) || 1;
    const armAxis = vNorm(shToEl);
    rig.armAxis = armAxis;
    let elbowAxis = vCross(armAxis, rig.forearmAxis);
    if (vLen(elbowAxis) < 0.05) {
      elbowAxis = [-1, 0, 0];
    } else {
      elbowAxis = vNorm(elbowAxis);
      if (vCross(elbowAxis, rig.forearmAxis)[2] < 0) {
        elbowAxis = vScale(elbowAxis, -1);
      }
    }
    rig.elbowAxis = elbowAxis;

    const shXAbs = Math.abs(rig.shoulder[0]);
    const shY = rig.shoulder[1];

    for (let i = 0; i < armVerts.length; i++) {
      const vi = armVerts[i];
      const p: Vec3 = [restX[vi], restY[vi], restZ[vi]];
      const sx = restX[vi] * side;
      const relEl = vDot(vSub(p, rig.elbow), rig.forearmAxis);
      const relWr = vDot(vSub(p, rig.wrist), rig.forearmAxis);

      // Glenoid capsule coordinate aligned with the humerus axis (0.76, -0.65):
      // Keeps the superior trapezius/acromion (above humeral head) gliding smoothly with the clavicle
      // instead of plunging downward into a notch, while unfolding the hidden axilla web seamlessly below!
      const dGlen = (sx - shXAbs) * 0.76 + (restY[vi] - shY) * -0.65;
      const lateralGuard = smoothstep(35.0, 50.0, sx);
      armWeight[vi] = lateralGuard * smoothstep(-14.0, 18.0, dGlen);
      forearmWeight[vi] = smoothstep(-10, 14, relEl);
      forearmTwist[vi] = smoothstep(0.08 * elLen, 0.96 * elLen, relEl);
      wristWeight[vi] = smoothstep(-9, 10, relWr);
    }

    // Smooth shoulder, forearm & wrist transition weights ONLY inside each joint capsule
    // so the entire humerus shaft (dGlen > 20 || sx > 74), hand & nail-bed cuticle remain 100% rigid at 1.0!
    const shoulderSmoothVerts: number[] = [];
    const wristSmoothVerts: number[] = [];
    const forearmTwistSmoothVerts: number[] = [];
    const forearmSmoothVerts: number[] = [];
    for (let i = 0; i < armVerts.length; i++) {
      const vi = armVerts[i];
      const sx = restX[vi] * side;
      const dGlen = (sx - shXAbs) * 0.76 + (restY[vi] - shY) * -0.65;
      if (dGlen <= 20.0 && sx <= 74) shoulderSmoothVerts.push(vi);
      const p: Vec3 = [restX[vi], restY[vi], restZ[vi]];
      const relEl = vDot(vSub(p, rig.elbow), rig.forearmAxis);
      const relWr = vDot(vSub(p, rig.wrist), rig.forearmAxis);
      if (relWr <= 14) wristSmoothVerts.push(vi);
      if (relEl <= elLen + 6) forearmTwistSmoothVerts.push(vi);
      if (relEl <= 18) forearmSmoothVerts.push(vi);
    }
    smoothScalarOnSubset(armWeight, adj, shoulderSmoothVerts, 10, 0.5);
    smoothScalarOnSubset(wristWeight, adj, wristSmoothVerts, 2, 0.45);
    smoothScalarOnSubset(forearmTwist, adj, forearmTwistSmoothVerts, 2, 0.45);
    smoothScalarOnSubset(forearmWeight, adj, forearmSmoothVerts, 2, 0.45);
    for (let i = 0; i < armVerts.length; i++) {
      const vi = armVerts[i];
      const sx = restX[vi] * side;
      const dGlen = (sx - shXAbs) * 0.76 + (restY[vi] - shY) * -0.65;
      if (dGlen > 20.0 || sx > 74) armWeight[vi] = 1;
      const p: Vec3 = [restX[vi], restY[vi], restZ[vi]];
      const relEl = vDot(vSub(p, rig.elbow), rig.forearmAxis);
      const relWr = vDot(vSub(p, rig.wrist), rig.forearmAxis);
      if (relWr > 14) wristWeight[vi] = 1;
      if (relEl > elLen + 6) forearmTwist[vi] = 1;
      if (relEl > 18) forearmWeight[vi] = 1;
    }

    if (wristSlice.length < 4) return rig;

    // Geodesic distance from wrist ring into hand to automatically detect all 5 fingertips
    const dWrist = runGeodesicDijkstra(adj, wristSlice, allowedHand, 160);

    const candidates: Array<{ vi: number; d: number }> = [];
    for (let i = 0; i < handVerts.length; i++) {
      const vi = handVerts[i];
      if (isNailVert[vi]) continue;
      const d = dWrist.dist[vi];
      if (!Number.isFinite(d) || d < 24) continue;
      let isPeak = true;
      const nbrs = adj[vi];
      for (let k = 0; k < nbrs.length; k++) {
        const nd = dWrist.dist[nbrs[k].to];
        if (Number.isFinite(nd) && nd > d + 1e-4) {
          isPeak = false;
          break;
        }
      }
      if (isPeak) candidates.push({ vi, d });
    }

    candidates.sort((a, b) => b.d - a.d);

    // 1. Pick the 4 main fingertips (Middle, Index, Ring, Pinky) using 28u geodesic suppression
    //    (suppresses all dorsal knuckle bumps while separating adjacent fingers cleanly)
    const mainTips: number[] = [];
    const mainGeoRadius = 28.0;
    for (let i = 0; i < candidates.length && mainTips.length < 4; i++) {
      const cand = candidates[i].vi;
      let tooClose = false;
      for (let j = 0; j < mainTips.length; j++) {
        const prevTip = mainTips[j];
        const euclid = Math.hypot(
          restX[cand] - restX[prevTip],
          restY[cand] - restY[prevTip],
          restZ[cand] - restZ[prevTip]
        );
        if (euclid < 6.0) {
          tooClose = true;
          break;
        }
        const dFromPrev = runGeodesicDijkstra(adj, [prevTip], allowedHand, mainGeoRadius);
        if (dFromPrev.dist[cand] < mainGeoRadius) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) mainTips.push(cand);
    }

    if (mainTips.length < 4) {
      return rig;
    }

    // 2. Pick the 5th fingertip (Thumb) by maximal +Z radial prominence among remaining peaks
    //    separated from the 4 main fingertips by >= 20u geodesic distance
    let thumbTipIdx = -1;
    let bestThumbScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i].vi;
      let tooClose = false;
      for (let j = 0; j < mainTips.length; j++) {
        const dFromPrev = runGeodesicDijkstra(adj, [mainTips[j]], allowedHand, 20.0);
        if (dFromPrev.dist[cand] < 20.0) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      // Thumb sits prominently forward (+Z) relative to wrist and palm
      const score = restZ[cand] - rig.wrist[2] + candidates[i].d * 0.15;
      if (score > bestThumbScore) {
        bestThumbScore = score;
        thumbTipIdx = cand;
      }
    }

    if (thumbTipIdx === -1) {
      return rig;
    }

    const selectedTips = [...mainTips, thumbTipIdx];

    // Sort fingertips by +Z descending: 0=Thumb, 1=Index, 2=Middle, 3=Ring, 4=Pinky
    selectedTips.sort((a, b) => restZ[b] - restZ[a]);

    const ptOf = (vi: number): Vec3 => [restX[vi], restY[vi], restZ[vi]];
    const thumbTip = ptOf(selectedTips[0]);
    const indexTip = ptOf(selectedTips[1]);
    const middleTip = ptOf(selectedTips[2]);
    const pinkyTip = ptOf(selectedTips[4]);

    // Compute exact orthonormal palm frame
    const handFwd = vNorm(vSub(middleTip, rig.wrist));
    const latRaw = vSub(indexTip, pinkyTip);
    let palmIn = vNorm(vCross(handFwd, latRaw));
    if (palmIn[0] * side > 0) {
      palmIn = vScale(palmIn, -1);
    }
    const handLat = vNorm(vCross(palmIn, handFwd));
    let toThumb = vNorm(vSub(thumbTip, pinkyTip));
    if (vDot(toThumb, handLat) < 0) toThumb = vScale(toThumb, -1);

    rig.handFwd = handFwd;
    rig.handLat = handLat;
    rig.palmIn = palmIn;

    const fingerShaftSeeds: number[][] = [[], [], [], [], []];
    const splayDirs = [0.85, 0.45, 0.0, -0.45, -0.95];
    const mcpFracTable = [0.36, 0.52, 0.51, 0.52, 0.57];

    for (let f = 0; f < 5; f++) {
      const tipIdx = selectedTips[f];
      const tipPos = ptOf(tipIdx);

      const path: number[] = [];
      let cur = tipIdx;
      while (cur !== -1) {
        path.push(cur);
        cur = dWrist.prev[cur];
      }
      path.reverse();

      const tipGeo = dWrist.dist[tipIdx];
      const targetMcpGeo = tipGeo * mcpFracTable[f];

      let mcpNode = path[Math.floor(path.length * 0.5)];
      let bestErr = Infinity;
      for (let pIdx = 0; pIdx < path.length; pIdx++) {
        const vi = path[pIdx];
        const err = Math.abs(dWrist.dist[vi] - targetMcpGeo);
        if (err < bestErr) {
          bestErr = err;
          mcpNode = vi;
        }
      }

      const rawMcp = ptOf(mcpNode);
      const fFwd = vNorm(vSub(tipPos, rawMcp));
      const fLen = Math.max(8, vDist(rawMcp, tipPos));

      let fPalm: Vec3;
      if (f === 0) {
        fPalm = vNorm(vSub(vScale(palmIn, 0.72), vScale(toThumb, 0.69)));
      } else {
        fPalm = palmIn;
      }

      // axisFlex = cross(fFwd, fPalm) guarantees +angle curls fFwd directly into +fPalm
      const fFlex = vNorm(vCross(fFwd, fPalm));
      const fPalmOrtho = vNorm(vCross(fFlex, fFwd));

      const pip = vLerp(rawMcp, tipPos, f === 0 ? 0.46 : 0.44);
      const dip = vLerp(rawMcp, tipPos, f === 0 ? 0.76 : 0.74);

      rig.fingers.push({
        id: f,
        mcp: rawMcp,
        pip,
        dip,
        tip: tipPos,
        axisFwd: fFwd,
        axisFlex: fFlex,
        axisPalm: fPalmOrtho,
        splayDir: splayDirs[f],
        length: fLen,
      });

      const shaftStartGeo = tipGeo * (f === 0 ? 0.56 : 0.64);
      for (let pIdx = 0; pIdx < path.length; pIdx++) {
        const vi = path[pIdx];
        if (dWrist.dist[vi] >= shaftStartGeo) {
          fingerShaftSeeds[f].push(vi);
        }
      }
      if (fingerShaftSeeds[f].length === 0) fingerShaftSeeds[f].push(tipIdx);
    }

    // 5 geodesic distance fields from each finger's core shaft
    const fingerDists: Float64Array[] = [];
    for (let f = 0; f < 5; f++) {
      fingerDists.push(runGeodesicDijkstra(adj, fingerShaftSeeds[f], allowedHand, 70).dist);
    }

    // Compute per-finger raw weights on all 5 channels, then apply graph diffusion
    // on the palm/webbing band so neighboring vertices NEVER tear across a seam!
    const wChannels: Float32Array[] = [
      new Float32Array(V),
      new Float32Array(V),
      new Float32Array(V),
      new Float32Array(V),
      new Float32Array(V),
    ];
    const isCoreShaft = new Uint8Array(V);

    for (let i = 0; i < handVerts.length; i++) {
      const vi = handVerts[i];
      let bestF = -1;
      let bestD = Infinity;
      let secF = -1;
      let secD = Infinity;

      for (let f = 0; f < 5; f++) {
        const d = fingerDists[f][vi];
        if (d < bestD) {
          secF = bestF;
          secD = bestD;
          bestF = f;
          bestD = d;
        } else if (d < secD) {
          secF = f;
          secD = d;
        }
      }
      if (bestF === -1 || !Number.isFinite(bestD)) continue;

      const fMeta = rig.fingers[bestF];
      const p: Vec3 = [restX[vi], restY[vi], restZ[vi]];
      const rel = vSub(p, fMeta.mcp);
      const proj = vDot(rel, fMeta.axisFwd) / fMeta.length;

      fingerT[vi] = clamp(proj, 0, 1.08);
      const palmOff = vDot(rel, fMeta.axisPalm);
      dorsalSign[vi] = clamp(palmOff / 4.5, -1, 1);

      const mcpRamp = smoothstep(bestF === 0 ? -0.18 : -0.14, 0.16, proj);
      if (mcpRamp <= 0.001) continue;

      const gap = secD - bestD;
      const dom = smoothstep(0.0, 6.0, gap);

      if (proj > 0.24 && dom > 0.92) {
        isCoreShaft[vi] = 1;
        wChannels[bestF][vi] = 1.0;
      } else if (secF !== -1 && dom < 0.98) {
        const secMeta = rig.fingers[secF];
        const proj2 = vDot(vSub(p, secMeta.mcp), secMeta.axisFwd) / secMeta.length;
        const secRamp = smoothstep(secF === 0 ? -0.18 : -0.14, 0.16, proj2);
        const share2 = (1 - dom) * 0.5;
        wChannels[bestF][vi] = mcpRamp * (1 - share2);
        wChannels[secF][vi] = secRamp * share2;
      } else {
        wChannels[bestF][vi] = mcpRamp;
      }
    }

    // Graph-diffuse the 5 finger weight channels strictly outside the rigid distal shafts
    // (guarantees smooth C1 transitions across all knuckles & inter-finger webs, zero tearing!)
    const transitionVerts = handVerts.filter((vi) => !isCoreShaft[vi]);
    for (let f = 0; f < 5; f++) {
      smoothScalarOnSubset(wChannels[f], adj, transitionVerts, 4, 0.52);
    }
    // Also lightly smooth fingerT across hand vertices so phalanx bands stay silky-smooth
    smoothScalarOnSubset(fingerT, adj, handVerts, 2, 0.35);

    // Extract top-2 finger influences per vertex (normalized so sum <= 1)
    for (let i = 0; i < handVerts.length; i++) {
      const vi = handVerts[i];
      let f1 = -1;
      let w1 = 0;
      let f2 = -1;
      let w2 = 0;

      for (let f = 0; f < 5; f++) {
        const w = wChannels[f][vi];
        if (w > w1) {
          f2 = f1;
          w2 = w1;
          f1 = f;
          w1 = w;
        } else if (w > w2) {
          f2 = f;
          w2 = w;
        }
      }

      if (f1 >= 0 && w1 > 0.005) {
        const sum = w1 + w2;
        if (sum > 1) {
          w1 /= sum;
          w2 /= sum;
        }
        fingerId[vi] = f1;
        fingerWeight[vi] = w1;
        if (f2 >= 0 && w2 > 0.008) {
          fingerId2[vi] = f2;
          fingerWeight2[vi] = w2;
        }
      }
    }

    rig.valid = true;
    totalFingersRigged += 5;
    return rig;
  };

  const posX = buildSideRig(1, posArmVerts);
  const negX = buildSideRig(-1, negArmVerts);

  // 3. Automatic Topological Face Rig Extraction (Eyes, Mouth, Brows, Eyelids & Jaw Hinge)
  const extractFaceRig = (): FaceRigMeta => {
    const lipFaceTag = new Uint8Array(F);
    const upperLidWeight = new Float32Array(V);
    const lowerLidWeight = new Float32Array(V);
    const jawWeight = new Float32Array(V);

    // Collect open boundary edges in front face region (y > 95, z > 10)
    const bndAdj = new Map<number, number[]>();
    globalEdgeCounts.forEach((cnt, key) => {
      if (cnt !== 1) return;
      const pair = globalEdgeVerts.get(key);
      if (!pair) return;
      const [a, b] = pair;
      if (restY[a] < 95 || restY[b] < 95 || restZ[a] < 10 || restZ[b] < 10) return;
      if (!bndAdj.has(a)) bndAdj.set(a, []);
      if (!bndAdj.has(b)) bndAdj.set(b, []);
      bndAdj.get(a)!.push(b);
      bndAdj.get(b)!.push(a);
    });

    const visitedBnd = new Set<number>();
    const rings: number[][] = [];
    for (const start of bndAdj.keys()) {
      if (visitedBnd.has(start)) continue;
      const ring: number[] = [];
      let cur = start;
      let prev = -1;
      while (cur !== -1 && !visitedBnd.has(cur)) {
        visitedBnd.add(cur);
        ring.push(cur);
        const nbrs = bndAdj.get(cur) || [];
        let next = -1;
        for (let k = 0; k < nbrs.length; k++) {
          if (nbrs[k] !== prev && !visitedBnd.has(nbrs[k])) {
            next = nbrs[k];
            break;
          }
        }
        prev = cur;
        cur = next;
      }
      if (ring.length >= 6) rings.push(ring);
    }

    let eyeL: FaceSideEyeRig | null = null;
    let eyeR: FaceSideEyeRig | null = null;
    let mouthRing: number[] = [];
    let mouthUpperArc: number[] = [];
    let mouthLowerArc: number[] = [];
    let mouthCenterRest: Vec3 = [0, 111, 25];

    // Collect front-face vertices once for fast brow anchor lookup
    const faceVerts: number[] = [];
    for (let i = 0; i < V; i++) {
      if (restY[i] >= 94 && restY[i] <= 176 && restZ[i] >= 8) {
        faceVerts.push(i);
      }
    }

    const findNearestFaceVert = (tx: number, ty: number, tz: number, sideSign: number): number => {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < faceVerts.length; i++) {
        const vi = faceVerts[i];
        if (restX[vi] * sideSign < 1.5) continue;
        const d =
          (restX[vi] - tx) * (restX[vi] - tx) +
          (restY[vi] - ty) * (restY[vi] - ty) * 1.4 +
          (restZ[vi] - tz) * (restZ[vi] - tz) * 0.45;
        if (d < bestD) {
          bestD = d;
          best = vi;
        }
      }
      return best;
    };

    const splitRingByTwoIndices = (
      ring: number[],
      idxA: number,
      idxB: number
    ): [number[], number[]] => {
      const n = ring.length;
      const posA = ring.indexOf(idxA);
      const posB = ring.indexOf(idxB);
      if (posA < 0 || posB < 0) return [[], []];

      const arc1: number[] = [];
      for (let i = posA; ; i = (i + 1) % n) {
        arc1.push(ring[i]);
        if (i === posB) break;
      }
      const arc2: number[] = [];
      for (let i = posA; ; i = (i - 1 + n) % n) {
        arc2.push(ring[i]);
        if (i === posB) break;
      }
      const avgY = (arr: number[]) => {
        let s = 0;
        for (let k = 0; k < arr.length; k++) s += restY[arr[k]];
        return s / Math.max(1, arr.length);
      };
      return avgY(arc1) >= avgY(arc2) ? [arc1, arc2] : [arc2, arc1];
    };

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let k = 0; k < ring.length; k++) {
        const vi = ring[k];
        cx += restX[vi];
        cy += restY[vi];
        cz += restZ[vi];
      }
      cx /= ring.length;
      cy /= ring.length;
      cz /= ring.length;

      if (Math.abs(cx) < 3.5 && cy >= 103 && cy <= 122) {
        mouthRing = ring;
        mouthCenterRest = [cx, cy, cz];
        let leftCorner = ring[0];
        let rightCorner = ring[0];
        for (let k = 1; k < ring.length; k++) {
          if (restX[ring[k]] < restX[leftCorner]) leftCorner = ring[k];
          if (restX[ring[k]] > restX[rightCorner]) rightCorner = ring[k];
        }
        const [up, lo] = splitRingByTwoIndices(ring, leftCorner, rightCorner);
        mouthUpperArc = up;
        mouthLowerArc = lo;
      } else if (Math.abs(cx) >= 5 && cy >= 122 && cy <= 146) {
        const side: 1 | -1 = cx > 0 ? 1 : -1;
        let innerIdx = ring[0];
        let outerIdx = ring[0];
        for (let k = 1; k < ring.length; k++) {
          if (Math.abs(restX[ring[k]]) < Math.abs(restX[innerIdx])) innerIdx = ring[k];
          if (Math.abs(restX[ring[k]]) > Math.abs(restX[outerIdx])) outerIdx = ring[k];
        }
        const [upperArc, lowerArc] = splitRingByTwoIndices(ring, innerIdx, outerIdx);

        // Project 9 perfectly smooth, symmetric anatomical brow points directly onto forehead triangles
        const inX = Math.abs(restX[innerIdx]);
        const outX = Math.abs(restX[outerIdx]);
        const eyeSpan = Math.max(7.5, outX - inX);
        const browXStart = Math.max(4.6, inX - eyeSpan * 0.14);
        const browXEnd = outX + eyeSpan * 0.13;

        // Collect candidate forehead faces once on this side for exact XY barycentric projection
        const browCandFaces: number[] = [];
        for (let fi = 0; fi < F; fi++) {
          const fv = faces[fi].v;
          if (fv.length < 3) continue;
          const v0 = fv[0];
          const v1 = fv[1];
          const v2 = fv[2];
          const fz = (restZ[v0] + restZ[v1] + restZ[v2]) / 3;
          const fy = (restY[v0] + restY[v1] + restY[v2]) / 3;
          const fx = (restX[v0] + restX[v1] + restX[v2]) / 3;
          if (fz > 10 && fy > cy + 2 && fy < cy + 16 && fx * side > 2.0) {
            browCandFaces.push(fi);
          }
        }

        const projectBrowAnchor = (tx: number, ty: number): SurfaceAnchor | null => {
          let bestHit: SurfaceAnchor | null = null;
          let bestZ = -1e9;
          let fallbackAnchor: SurfaceAnchor | null = null;
          let fallbackDist = 1e9;

          for (let c = 0; c < browCandFaces.length; c++) {
            const fi = browCandFaces[c];
            const fv = faces[fi].v;
            const i0 = fv[0];
            // Fan-test ALL triangles of triangles & quads so Catmull-Clark and hybrid quad heads match 100% smoothly!
            for (let k = 1; k < fv.length - 1; k++) {
              const i1 = fv[k];
              const i2 = fv[k + 1];
              const x0 = restX[i0];
              const y0 = restY[i0];
              const x1 = restX[i1];
              const y1 = restY[i1];
              const x2 = restX[i2];
              const y2 = restY[i2];

              const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
              if (Math.abs(det) > 1e-6) {
                const w0 = ((y1 - y2) * (tx - x2) + (x2 - x1) * (ty - y2)) / det;
                const w1 = ((y2 - y0) * (tx - x2) + (x0 - x2) * (ty - y2)) / det;
                const w2 = 1 - w0 - w1;
                if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
                  const cw0 = clamp(w0, 0, 1);
                  const cw1 = clamp(w1, 0, 1);
                  const cw2 = clamp(w2, 0, 1);
                  const sSum = cw0 + cw1 + cw2 || 1;
                  const nw0 = cw0 / sSum;
                  const nw1 = cw1 / sSum;
                  const nw2 = cw2 / sSum;
                  const hz = restZ[i0] * nw0 + restZ[i1] * nw1 + restZ[i2] * nw2;
                  if (hz > bestZ) {
                    bestZ = hz;
                    bestHit = { fi, v0: i0, v1: i1, v2: i2, w0: nw0, w1: nw1, w2: nw2 };
                  }
                }
              }
              const fcx = (x0 + x1 + x2) / 3;
              const fcy = (y0 + y1 + y2) / 3;
              const dd = (fcx - tx) * (fcx - tx) + (fcy - ty) * (fcy - ty);
              if (dd < fallbackDist) {
                fallbackDist = dd;
                fallbackAnchor = { fi, v0: i0, v1: i1, v2: i2, w0: 1 / 3, w1: 1 / 3, w2: 1 / 3 };
              }
            }
          }
          return bestHit || fallbackAnchor;
        };

        const browSurfaceCurve: SurfaceAnchor[] = [];
        const browAnchors: number[] = [];
        const SAMPLES = 9;
        for (let b = 0; b < SAMPLES; b++) {
          const u = b / (SAMPLES - 1);
          // Smooth golden-ratio anatomical brow arch peaking cleanly at u = 0.64
          const arch =
            u < 0.64
              ? Math.sin((u / 0.64) * Math.PI * 0.5)
              : Math.cos(((u - 0.64) / 0.36) * Math.PI * 0.5);
          const tailDrop = u > 0.64 ? Math.pow((u - 0.64) / 0.36, 1.45) * 1.35 : 0;
          const tx = side * (browXStart + (browXEnd - browXStart) * u);
          const ty = cy + 6.35 + arch * 3.1 - tailDrop;
          const anchor = projectBrowAnchor(tx, ty);
          if (anchor) browSurfaceCurve.push(anchor);

          const vFound = findNearestFaceVert(tx, ty, cz + 4.5, side);
          if (vFound >= 0 && browAnchors[browAnchors.length - 1] !== vFound) {
            browAnchors.push(vFound);
          }
        }

        const eyeRig: FaceSideEyeRig = {
          side,
          ring,
          upperArc,
          lowerArc,
          innerIdx,
          outerIdx,
          browAnchors,
          browSurfaceCurve,
          centerRest: [cx, cy, cz],
        };
        if (side > 0) eyeL = eyeRig;
        else eyeR = eyeRig;
      }
    }

    const eyeSet = new Set<number>();
    const lowerLidLock = new Set<number>();
    const upperLidSeeds: number[] = [];
    const lowerLidSeeds: number[] = [];

    [eyeL, eyeR].forEach((eye) => {
      if (!eye) return;
      for (let k = 0; k < eye.ring.length; k++) eyeSet.add(eye.ring[k]);
      for (let k = 1; k < eye.upperArc.length - 1; k++) {
        const vi = eye.upperArc[k];
        const t = k / (eye.upperArc.length - 1);
        upperLidWeight[vi] = Math.sin(t * Math.PI);
        upperLidSeeds.push(vi);
      }
      for (let k = 1; k < eye.lowerArc.length - 1; k++) {
        const vi = eye.lowerArc[k];
        const t = k / (eye.lowerArc.length - 1);
        lowerLidWeight[vi] = Math.sin(t * Math.PI);
        lowerLidSeeds.push(vi);
        lowerLidLock.add(vi);
      }
      lowerLidLock.add(eye.innerIdx);
      lowerLidLock.add(eye.outerIdx);
    });

    // Diffuse upper eyelid weight slightly upward onto the crease without bleeding into lower lid
    const eyeSurroundVerts: number[] = [];
    for (let i = 0; i < faceVerts.length; i++) {
      const vi = faceVerts[i];
      const ax = Math.abs(restX[vi]);
      const y = restY[vi];
      if (ax >= 5 && ax <= 24 && y >= 125 && y <= 143) {
        eyeSurroundVerts.push(vi);
        if (!eyeSet.has(vi) && y > 134.2 && y < 141.5 && ax >= 7.5 && ax <= 21) {
          const hBell = Math.sin(clamp((ax - 7.5) / 13.5, 0, 1) * Math.PI);
          upperLidWeight[vi] = Math.max(upperLidWeight[vi], hBell * smoothstep(141.5, 136.5, y) * 0.65);
        }
        if (!eyeSet.has(vi) && y >= 126.5 && y < 131.5 && ax >= 7.5 && ax <= 21) {
          const hBell = Math.sin(clamp((ax - 7.5) / 13.5, 0, 1) * Math.PI);
          lowerLidWeight[vi] = Math.max(lowerLidWeight[vi], hBell * smoothstep(126.5, 130.5, y) * 0.6);
        }
      }
    }

    const upperDiffuseVerts = eyeSurroundVerts.filter((vi) => !lowerLidLock.has(vi));
    smoothScalarOnSubset(upperLidWeight, adj, upperDiffuseVerts, 2, 0.36);
    // Re-pin upper arc lid vertices with smooth corner-to-corner arch taper so blink closes cleanly
    [eyeL, eyeR].forEach((eye) => {
      if (!eye) return;
      for (let k = 1; k < eye.upperArc.length - 1; k++) {
        const vi = eye.upperArc[k];
        const t = k / (eye.upperArc.length - 1);
        const archW = Math.pow(Math.sin(t * Math.PI), 0.75);
        upperLidWeight[vi] = Math.max(upperLidWeight[vi], archW);
      }
      upperLidWeight[eye.innerIdx] = 0;
      upperLidWeight[eye.outerIdx] = 0;
    });
    smoothScalarOnSubset(lowerLidWeight, adj, eyeSurroundVerts, 2, 0.35);

    // Jaw weight for anatomical mouth opening: strictly 0 on upper lip & nose, smoothly 1 on lower lip & chin
    const upperMouthLock = new Set<number>(mouthUpperArc);
    const lowerMouthSet = new Set<number>(mouthLowerArc);
    const jawVerts: number[] = [];
    const mCy = mouthCenterRest[1];
    for (let i = 0; i < faceVerts.length; i++) {
      const vi = faceVerts[i];
      const y = restY[vi];
      const ax = Math.abs(restX[vi]);
      const z = restZ[vi];
      if (y <= 116 && z >= 6) {
        jawVerts.push(vi);
        if (upperMouthLock.has(vi)) {
          jawWeight[vi] = 0;
        } else if (lowerMouthSet.has(vi)) {
          jawWeight[vi] = smoothstep(6.2, 3.2, ax);
        } else if (y < mCy - 0.15) {
          // Lower lip, chin, and front jawline pivot smoothly with jaw
          const yRamp = smoothstep(mCy + 0.4, mCy - 2.6, y);
          const xMask = smoothstep(23.5, 9.5, ax);
          const neckStop = smoothstep(95.5, 102.0, y);
          jawWeight[vi] = yRamp * xMask * neckStop;
        }
      }
    }
    const jawDiffuse = jawVerts.filter((vi) => !upperMouthLock.has(vi));
    smoothScalarOnSubset(jawWeight, adj, jawDiffuse, 2, 0.42);
    upperMouthLock.forEach((vi) => {
      jawWeight[vi] = 0;
    });

    // Tag upper lip, lower lip, and immediate eyelid rim faces for anatomical shading
    const mouthSet = new Set<number>(mouthRing);
    for (let fi = 0; fi < F; fi++) {
      const fv = faces[fi].v;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let touchesUpperMouth = false;
      let touchesLowerMouth = false;
      let touchesEye = false;
      for (let k = 0; k < fv.length; k++) {
        const vi = fv[k];
        cx += restX[vi];
        cy += restY[vi];
        cz += restZ[vi];
        if (upperMouthLock.has(vi)) touchesUpperMouth = true;
        if (lowerMouthSet.has(vi)) touchesLowerMouth = true;
        if (eyeSet.has(vi)) touchesEye = true;
      }
      cx /= fv.length;
      cy /= fv.length;
      cz /= fv.length;
      const ax = Math.abs(cx);

      if (touchesEye) {
        lipFaceTag[fi] = 3;
        continue;
      }

      // Upper lip vermilion (Cupid's bow arch tapering smoothly to mouth corners)
      const lipWidth = 6.3;
      if (cz > 21.5 && ax < lipWidth) {
        const u = ax / lipWidth;
        const arch = Math.sqrt(Math.max(0, 1 - u * u));
        const cupidDip = 1 - Math.exp(-((ax / 1.45) * (ax / 1.45))) * 0.24;
        const upTop = mCy + 0.1 + 2.75 * arch * cupidDip;
        const loBot = mCy - 0.15 - 3.15 * arch;

        if (
          (touchesUpperMouth && !touchesLowerMouth) ||
          (cy >= mCy + 0.05 && cy <= upTop)
        ) {
          lipFaceTag[fi] = 1;
        } else if (
          (touchesLowerMouth && !touchesUpperMouth) ||
          (cy < mCy + 0.05 && cy >= loBot)
        ) {
          lipFaceTag[fi] = 2;
        } else if (touchesUpperMouth && touchesLowerMouth && mouthSet.size > 0) {
          lipFaceTag[fi] = cy >= mCy ? 1 : 2;
        }
      }
    }

    // Extract nose bridge, nose tip, nostrils, subnasale, and mentolabial cleft landmarks
    const pickClosestFaceVert = (tx: number, ty: number, tz: number, zMin = 15): number => {
      let best = -1;
      let bestD = 1e9;
      for (let i = 0; i < faceVerts.length; i++) {
        const vi = faceVerts[i];
        if (restZ[vi] < zMin) continue;
        const d =
          (restX[vi] - tx) * (restX[vi] - tx) * 1.4 +
          (restY[vi] - ty) * (restY[vi] - ty) +
          (restZ[vi] - tz) * (restZ[vi] - tz) * 0.45;
        if (d < bestD) {
          bestD = d;
          best = vi;
        }
      }
      return best;
    };

    const noseBridgeTargets = [133.5, 130.0, 126.5, 123.5, 121.0];
    const noseBridge: number[] = [];
    for (let k = 0; k < noseBridgeTargets.length; k++) {
      const idx = pickClosestFaceVert(0, noseBridgeTargets[k], 34, 24);
      if (idx >= 0 && noseBridge[noseBridge.length - 1] !== idx) {
        noseBridge.push(idx);
      }
    }
    const noseTipIdx = noseBridge.length > 0 ? noseBridge[noseBridge.length - 1] : pickClosestFaceVert(0, 121.0, 35, 26);
    const nostrilLIdx = pickClosestFaceVert(3.3, 117.7, 29.0, 24);
    const nostrilRIdx = pickClosestFaceVert(-3.3, 117.7, 29.0, 24);
    const subnasaleIdx = pickClosestFaceVert(0, 116.2, 28.0, 23);
    const chinCleftIdx = pickClosestFaceVert(0, 105.4, 24.5, 19);

    // Ordered outer vermilion lip border vertices (anchored to live mesh around mouth opening)
    const upperLipOuter: number[] = [];
    const lowerLipOuter: number[] = [];
    const mouthCornerR = mouthUpperArc.length > 0 ? mouthUpperArc[0] : -1;
    const mouthCornerL = mouthUpperArc.length > 0 ? mouthUpperArc[mouthUpperArc.length - 1] : -1;
    if (mouthCornerR >= 0 && mouthCornerL >= 0) {
      const cornerSpan = Math.max(5.2, Math.abs(restX[mouthCornerL]));
      const posFracs = [0.28, 0.52, 0.78];
      const upPos: number[] = [];
      const loPos: number[] = [];
      const upNeg: number[] = [];
      const loNeg: number[] = [];

      const upCenter = pickClosestFaceVert(0, mCy + 2.35, 29.0, 21);
      const loCenter = pickClosestFaceVert(0, mCy - 3.35, 28.5, 20);

      for (let s = 0; s < posFracs.length; s++) {
        const u = posFracs[s];
        const tx = u * cornerSpan;
        const arch = Math.sqrt(Math.max(0, 1 - u * u));
        const cupidDip = 1 - Math.exp(-((tx / 1.55) * (tx / 1.55))) * 0.26;
        const upY = mCy + 0.25 + 2.75 * arch * cupidDip;
        const loY = mCy - 0.35 - 3.35 * arch;
        const uP = pickClosestFaceVert(tx, upY, 29.0, 21);
        const lP = pickClosestFaceVert(tx, loY, 28.5, 20);
        // Mirror exact picked +X coordinates to -X so Cupid's bow is 100% symmetric
        const uN = uP >= 0 ? pickClosestFaceVert(-restX[uP], restY[uP], restZ[uP], 21) : -1;
        const lN = lP >= 0 ? pickClosestFaceVert(-restX[lP], restY[lP], restZ[lP], 20) : -1;
        if (uP >= 0 && uN >= 0) {
          upPos.push(uP);
          upNeg.unshift(uN);
        }
        if (lP >= 0 && lN >= 0) {
          loPos.push(lP);
          loNeg.unshift(lN);
        }
      }

      upperLipOuter.push(mouthCornerR, ...upNeg);
      if (upCenter >= 0) upperLipOuter.push(upCenter);
      upperLipOuter.push(...upPos, mouthCornerL);

      lowerLipOuter.push(mouthCornerR, ...loNeg);
      if (loCenter >= 0) lowerLipOuter.push(loCenter);
      lowerLipOuter.push(...loPos, mouthCornerL);
    }

    // Deterministic barycentric 3D-anchored freckles across nose bridge & upper cheekbones
    const freckles: FreckleAnchor[] = [];
    const freckleCandidates: number[] = [];
    for (let fi = 0; fi < F; fi++) {
      const fv = faces[fi].v;
      if (fv.length < 3 || lipFaceTag[fi] !== 0) continue;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let k = 0; k < fv.length; k++) {
        cx += restX[fv[k]];
        cy += restY[fv[k]];
        cz += restZ[fv[k]];
      }
      cx /= fv.length;
      cy /= fv.length;
      cz /= fv.length;
      const ax = Math.abs(cx);
      // Band across nose bridge (ax < 6, y 121..128) and upper cheekbones (ax 6..19.5, y 118.5..127.5)
      if (cz >= 17.5 && ax <= 19.5 && cy >= 118.5 && cy <= 128.0) {
        if (ax < 5.2 && cy < 121.2) continue; // avoid nostrils
        freckleCandidates.push(fi);
      }
    }

    // Seeded pseudo-random scatter across candidate faces so freckles are organic and stable
    let fSeed = 133791;
    const nextRand = () => {
      fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
      return fSeed / 4294967296;
    };
    const targetFreckles = Math.min(48, Math.max(24, Math.floor(freckleCandidates.length * 0.28)));
    if (freckleCandidates.length > 0) {
      const stride = Math.max(1, Math.floor(freckleCandidates.length / targetFreckles));
      for (let idx = 0; idx < freckleCandidates.length && freckles.length < targetFreckles; idx += stride) {
        const fi = freckleCandidates[(idx + Math.floor(nextRand() * stride)) % freckleCandidates.length];
        const r1 = Math.sqrt(nextRand());
        const r2 = nextRand();
        const w0 = 1 - r1;
        const w1 = r1 * (1 - r2);
        const w2 = r1 * r2;
        freckles.push({
          fi,
          w0,
          w1,
          w2,
          r: 0.42 + nextRand() * 0.48,
          a: 0.22 + nextRand() * 0.28,
        });
      }
    }

    return {
      valid: Boolean(eyeL && eyeR && mouthRing.length >= 6),
      eyeL,
      eyeR,
      mouthRing,
      mouthUpperArc,
      mouthLowerArc,
      upperLipOuter,
      lowerLipOuter,
      mouthCenterRest,
      noseBridge,
      noseTipIdx,
      nostrilLIdx,
      nostrilRIdx,
      subnasaleIdx,
      chinCleftIdx,
      freckles,
      lipFaceTag,
      upperLidWeight,
      lowerLidWeight,
      jawWeight,
    };
  };

  const face = extractFaceRig();

  // 4. Rigidly rig structured nail-socket vertices (10 fingernails + 10 toenails) to their parent distal phalanx
  if (hasStructuredNailSockets) {
    const fingerSkinPool: number[] = [];
    const toeSkinPool: number[] = [];
    for (let i = 0; i < V; i++) {
      if (isNailVert[i]) continue;
      if (fingerId[i] >= 0 && fingerT[i] >= 0.65 && fingerWeight[i] >= 0.5) {
        fingerSkinPool.push(i);
      } else if (legSide[i] !== 0 && restY[i] < -392 && toeWeight[i] > 0.35) {
        toeSkinPool.push(i);
      }
    }

    for (let i = 0; i < V; i++) {
      if (!isNailVert[i]) continue;
      const vx = restX[i];
      const vy = restY[i];
      const vz = restZ[i];

      if (vy > -200) {
        // Fingernail socket vertex -> bind 100% rigidly to distal phalanx bone (DIP) of nearest finger
        let bestIdx = -1;
        let bestD2 = Infinity;
        for (let k = 0; k < fingerSkinPool.length; k++) {
          const j = fingerSkinPool[k];
          const dx = restX[j] - vx;
          const dy = restY[j] - vy;
          const dz = restZ[j] - vz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = j;
          }
        }
        if (bestIdx >= 0) {
          armSide[i] = armSide[bestIdx];
          armWeight[i] = 1;
          forearmWeight[i] = 1;
          forearmTwist[i] = 1;
          wristWeight[i] = 1;
          fingerId[i] = fingerId[bestIdx];
          fingerId2[i] = -1;
          fingerWeight[i] = 1;
          fingerWeight2[i] = 0;
          fingerT[i] = clamp(Math.max(0.86, fingerT[bestIdx]), 0.86, 0.99);
          dorsalSign[i] = -1;
        }
      } else {
        // Toenail socket vertex -> bind rigidly to parent toe bone so walk/sit toe flex carries all 10 toenails
        let bestIdx = -1;
        let bestD2 = Infinity;
        for (let k = 0; k < toeSkinPool.length; k++) {
          const j = toeSkinPool[k];
          const dx = restX[j] - vx;
          const dy = restY[j] - vy;
          const dz = restZ[j] - vz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = j;
          }
        }
        if (bestIdx >= 0) {
          legSide[i] = legSide[bestIdx];
          legWeight[i] = 1;
          shinWeight[i] = 1;
          ankleWeight[i] = 1;
          toeWeight[i] = Math.max(0.92, toeWeight[bestIdx]);
          kneeFrontSign[i] = 0;
        }
      }
    }
  }

  // 5. Tag fingernail & toenail cavity (1) and nail-plate (2) faces for smooth nail rendering
  const nailFaceTag = new Uint8Array(F);
  if (hasStructuredNailSockets) {
    for (let fi = 0; fi < F; fi++) {
      const blk = faces[fi].block;
      if (blk === 'nail_cavity') nailFaceTag[fi] = 1;
      else if (blk === 'nail_plate') nailFaceTag[fi] = 2;
    }
  } else {
    for (let fi = 0; fi < F; fi++) {
      const fv = faces[fi].v;
      const len = fv.length;
      let fId = -1;
      let sideSum = 0;
      let fTSum = 0;
      let fWSum = 0;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let k = 0; k < len; k++) {
        const vi = fv[k];
        sideSum += armSide[vi];
        fTSum += fingerT[vi];
        fWSum += fingerWeight[vi];
        if (fingerId[vi] >= 0) fId = fingerId[vi];
        cx += restX[vi];
        cy += restY[vi];
        cz += restZ[vi];
      }
      if (fId < 0 || Math.abs(sideSum) < len * 0.5) continue;
      if (fTSum / len < 0.62 || fWSum / len < 0.45) continue;
      cx /= len;
      cy /= len;
      cz /= len;
      const sRig = sideSum > 0 ? posX : negX;
      const fMeta = sRig.fingers[fId];
      if (!fMeta) continue;
      const nc = evalFingerNailBedCoord(cx, cy, cz, fMeta);
      if (!nc.inZone || nc.dorsalDot < 0.25) continue;
      if (nc.dNail <= 0.92) {
        nailFaceTag[fi] = 2;
      } else if (nc.dNail <= 1.24 && nc.nu < 0.72) {
        nailFaceTag[fi] = 1;
      }
    }
  }

  // Precompute flat CSR adjacency for real-time Pose-Space Shoulder/Axilla/Scapula Surface Rebuild (zero allocs!)
  const seamVertList: number[] = [];
  const seamWeightList: number[] = [];
  const seamNbrList: number[] = [];
  const seamOffsets: number[] = [0];
  for (let i = 0; i < V; i++) {
    if (isLegTopo[i] || isDisconnectedNail[i]) continue;
    const ax = Math.abs(restX[i]);
    const y = restY[i];
    const z = restZ[i];
    // Protect bust cup (front z > 4 && ax < 46 && y < 46) and neck (ax < 22 || y > 84)
    const bustGuard = z > 4 && y < 46 ? smoothstep(36, 50, ax) : 1;
    const w =
      smoothstep(22, 38, ax) *
      smoothstep(86, 66, ax) *
      smoothstep(2, 18, y) *
      smoothstep(86, 68, y) *
      bustGuard;
    if (w <= 0.02 || adj[i].length < 2) continue;
    seamVertList.push(i);
    seamWeightList.push(w);
    const nbrs = adj[i];
    for (let k = 0; k < nbrs.length; k++) {
      seamNbrList.push(nbrs[k].to);
    }
    seamOffsets.push(seamNbrList.length);
  }
  const shoulderSeamVerts = new Int32Array(seamVertList);
  const shoulderSeamWeight = new Float32Array(seamWeightList);
  const shoulderSeamNbrOffset = new Int32Array(seamOffsets);
  const shoulderSeamNbrs = new Int32Array(seamNbrList);

  const handStats: HandTopologyStats = {
    handVertices: totalHandVertices,
    handFaces: handFacesCount,
    nonManifoldEdges,
    openBoundaryEdges,
    fingersRigged: totalFingersRigged,
    refined,
  };

  return {
    armSide,
    armWeight,
    forearmWeight,
    forearmTwist,
    wristWeight,
    legSide,
    legWeight,
    shinWeight,
    ankleWeight,
    toeWeight,
    kneeFrontSign,
    fingerId,
    fingerId2,
    fingerWeight,
    fingerWeight2,
    fingerT,
    dorsalSign,
    posX,
    negX,
    legPosX,
    legNegX,
    face,
    nailFaceTag,
    shoulderSeamVerts,
    shoulderSeamWeight,
    shoulderSeamNbrOffset,
    shoulderSeamNbrs,
    handStats,
  };
}
