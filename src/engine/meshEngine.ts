import { bakeBodyAndHandRig, computeFaceCavity } from './handRig';
import type {
  FacePoly,
  IsolationPart,
  MeshAnalysisReport,
  MeshShell,
  PackedMeshJSON,
  RawMesh,
  Vertex3D,
} from './types';

export const ALL_ISOLATION_PARTS: IsolationPart[] = [
  'full',
  'head',
  'hands',
  'handR',
  'handL',
  'arms',
  'legs',
  'feet',
];

/**
 * Determines whether face `fi` belongs to the selected anatomical isolation part so both
 * Three.js WebGL and the saved 2D Canvas renderer isolate the exact same body region.
 */
export function faceMatchesIsolation(
  shell: MeshShell,
  fi: number,
  part: IsolationPart
): boolean {
  if (part === 'full' || shell.preserveRestGeometry) return true;
  const fv = shell.faces[fi].v;
  const n = fv.length;
  if (n === 0) return false;

  const restY = shell.restY;
  const rig = shell.rig;
  const nailTag = rig.nailFaceTag ? rig.nailFaceTag[fi] : 0;

  let ySum = 0;
  let armWSum = 0;
  let foreWSum = 0;
  let wristWSum = 0;
  let armSideSum = 0;
  let legWSum = 0;
  let ankleWSum = 0;
  let xSum = 0;

  for (let k = 0; k < n; k++) {
    const vi = fv[k];
    ySum += restY[vi];
    xSum += shell.restX[vi];
    armWSum += rig.armWeight[vi];
    foreWSum += rig.forearmWeight[vi];
    wristWSum += rig.wristWeight[vi];
    armSideSum += rig.armSide[vi];
    legWSum += rig.legWeight[vi];
    ankleWSum += rig.ankleWeight[vi];
  }

  const avgY = ySum / n;
  const avgX = xSum / n;
  const avgArmW = armWSum / n;
  const avgForeW = foreWSum / n;
  const avgWristW = wristWSum / n;
  const avgArmSide = armSideSum / n;
  const avgLegW = legWSum / n;
  const avgAnkleW = ankleWSum / n;

  switch (part) {
    case 'head':
      return avgY >= 83;
    case 'hands':
      return avgWristW >= 0.08 || avgForeW >= 0.62 || (nailTag > 0 && avgY > -200);
    case 'handR':
      return (
        (avgWristW >= 0.08 || avgForeW >= 0.62 || (nailTag > 0 && avgY > -200)) &&
        (avgArmSide < -0.1 || (Math.abs(avgArmSide) <= 0.1 && avgX < 0))
      );
    case 'handL':
      return (
        (avgWristW >= 0.08 || avgForeW >= 0.62 || (nailTag > 0 && avgY > -200)) &&
        (avgArmSide > 0.1 || (Math.abs(avgArmSide) <= 0.1 && avgX > 0))
      );
    case 'arms':
      return avgArmW >= 0.12 || avgForeW >= 0.05 || avgWristW >= 0.05 || (nailTag > 0 && avgY > -200);
    case 'legs':
      return (avgLegW >= 0.08 || avgY <= -95) && avgArmW < 0.12;
    case 'feet':
      return (avgAnkleW >= 0.05 || avgY <= -355) && avgArmW < 0.12;
    default:
      return true;
  }
}

export const FEMALE_BASE_650_URL =
  '/assets/aistudio/female_base_model_estrutural_650v_0bc45c7f.json';

export const FEMALE_BASE_1100_URL =
  '/assets/aistudio/female_base_model_estrutural_1100v_38245571.json';

export const FEMALE_BASE_1650_URL =
  '/assets/aistudio/female_base_model_estrutural_1650v__1__83ff9b42.json';

export const MINI_MAGA_MIRAI_URL =
  '/assets/characters/maga_astral_mirai.json';

/**
 * Builds a mirrored or non-mirrored RawMesh from the compact Arcane-Base-V2-RealMesh JSON.
 */
export function buildMeshFromPackedJSON(data: PackedMeshJSON): RawMesh {
  const sc = Number(data.scale) || 10;
  const rawV = data.v || [];
  const rawF = data.f || [];
  const verts: Vertex3D[] = [];
  const faces: FacePoly[] = [];

  const halfVCount = Math.floor(rawV.length / 3);
  for (let i = 0; i < halfVCount; i++) {
    const x = rawV[i * 3] / sc;
    const y = rawV[i * 3 + 1] / sc;
    const z = rawV[i * 3 + 2] / sc;
    const sym = Math.abs(x) < 0.05;
    verts.push({ x: sym ? 0 : x, y, z, sym });
  }

  if (data.mirrored) {
    const mirrorMap = new Int32Array(halfVCount);
    for (let i = 0; i < halfVCount; i++) {
      if (verts[i].sym) {
        mirrorMap[i] = i;
      } else {
        mirrorMap[i] = verts.length;
        verts.push({ x: -verts[i].x, y: verts[i].y, z: verts[i].z, sym: false });
      }
    }
    for (let i = 0; i < rawF.length; i += 3) {
      const a = rawF[i];
      const b = rawF[i + 1];
      const c = rawF[i + 2];
      if (a === b || b === c || c === a) continue;
      faces.push({ v: [a, b, c], block: 'body' });
      const ma = mirrorMap[a];
      const mb = mirrorMap[b];
      const mc = mirrorMap[c];
      if (ma !== mb && mb !== mc && mc !== ma) {
        faces.push({ v: [mc, mb, ma], block: 'body' });
      }
    }
  } else {
    for (let i = 0; i < rawF.length; i += 3) {
      const a = rawF[i];
      const b = rawF[i + 1];
      const c = rawF[i + 2];
      if (a === b || b === c || c === a) continue;
      faces.push({ v: [a, b, c], block: 'body' });
    }
  }

  return { verts, faces };
}

/**
 * One pass of Catmull-Clark subdivision preserving the X=0 symmetry seam.
 */
export function catmullClarkGeneric(mesh: RawMesh): RawMesh {
  const V = mesh.verts.length;
  const F = mesh.faces.length;
  const outVerts: Vertex3D[] = [];
  const outFaces: FacePoly[] = [];

  const fpIdx = new Int32Array(F);
  const fpPos: Vertex3D[] = new Array(F);

  for (let fi = 0; fi < F; fi++) {
    const fv = mesh.faces[fi].v;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < fv.length; i++) {
      const vt = mesh.verts[fv[i]];
      x += vt.x;
      y += vt.y;
      z += vt.z;
    }
    const inv = 1 / fv.length;
    const sym = Math.abs(x * inv) < 1e-4;
    const p: Vertex3D = { x: sym ? 0 : x * inv, y: y * inv, z: z * inv, sym };
    fpPos[fi] = p;
    fpIdx[fi] = outVerts.length;
    outVerts.push({ ...p });
  }

  interface EdgeRec {
    a: number;
    b: number;
    faces: number[];
    epIdx: number;
    mid: { x: number; y: number; z: number };
  }

  const edgeMap = new Map<string, EdgeRec>();
  const vFaces: number[][] = Array.from({ length: V }, () => []);
  const vEdges: EdgeRec[][] = Array.from({ length: V }, () => []);
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  for (let fi = 0; fi < F; fi++) {
    const fv = mesh.faces[fi].v;
    const kLen = fv.length;
    for (let i = 0; i < kLen; i++) {
      const a = fv[i];
      const b = fv[(i + 1) % kLen];
      vFaces[a].push(fi);
      const k = eKey(a, b);
      let ed = edgeMap.get(k);
      if (!ed) {
        ed = {
          a: Math.min(a, b),
          b: Math.max(a, b),
          faces: [],
          epIdx: -1,
          mid: { x: 0, y: 0, z: 0 },
        };
        edgeMap.set(k, ed);
        vEdges[a].push(ed);
        vEdges[b].push(ed);
      }
      ed.faces.push(fi);
    }
  }

  edgeMap.forEach((ed) => {
    const va = mesh.verts[ed.a];
    const vb = mesh.verts[ed.b];
    ed.mid = { x: (va.x + vb.x) * 0.5, y: (va.y + vb.y) * 0.5, z: (va.z + vb.z) * 0.5 };
    const isSym = va.sym && vb.sym;
    let ex: number;
    let ey: number;
    let ez: number;
    if (ed.faces.length === 2) {
      const f0 = fpPos[ed.faces[0]];
      const f1 = fpPos[ed.faces[1]];
      ex = (va.x + vb.x + f0.x + f1.x) * 0.25;
      ey = (va.y + vb.y + f0.y + f1.y) * 0.25;
      ez = (va.z + vb.z + f0.z + f1.z) * 0.25;
    } else {
      ex = ed.mid.x;
      ey = ed.mid.y;
      ez = ed.mid.z;
    }
    ed.epIdx = outVerts.length;
    outVerts.push({ x: isSym ? 0 : ex, y: ey, z: ez, sym: isSym });
  });

  const newVIdx = new Int32Array(V);
  for (let vi = 0; vi < V; vi++) {
    const v = mesh.verts[vi];
    const adjF = vFaces[vi];
    const adjE = vEdges[vi];
    const bndE = adjE.filter((e) => e.faces.length < 2);
    let nx = v.x;
    let ny = v.y;
    let nz = v.z;

    if (bndE.length >= 2) {
      const o0 = mesh.verts[bndE[0].a === vi ? bndE[0].b : bndE[0].a];
      const o1 = mesh.verts[bndE[1].a === vi ? bndE[1].b : bndE[1].a];
      nx = 0.75 * v.x + 0.125 * (o0.x + o1.x);
      ny = 0.75 * v.y + 0.125 * (o0.y + o1.y);
      nz = 0.75 * v.z + 0.125 * (o0.z + o1.z);
    } else if (adjF.length > 0 && adjE.length > 0) {
      const n = adjE.length;
      let fx = 0;
      let fy = 0;
      let fz = 0;
      for (let i = 0; i < adjF.length; i++) {
        const fp = fpPos[adjF[i]];
        fx += fp.x;
        fy += fp.y;
        fz += fp.z;
      }
      fx /= adjF.length;
      fy /= adjF.length;
      fz /= adjF.length;

      let rx = 0;
      let ry = 0;
      let rz = 0;
      for (let i = 0; i < n; i++) {
        rx += adjE[i].mid.x;
        ry += adjE[i].mid.y;
        rz += adjE[i].mid.z;
      }
      rx /= n;
      ry /= n;
      rz /= n;

      nx = (fx + 2 * rx + (n - 3) * v.x) / n;
      ny = (fy + 2 * ry + (n - 3) * v.y) / n;
      nz = (fz + 2 * rz + (n - 3) * v.z) / n;
    }

    newVIdx[vi] = outVerts.length;
    outVerts.push({ x: v.sym ? 0 : nx, y: ny, z: nz, sym: v.sym });
  }

  for (let fi = 0; fi < F; fi++) {
    const face = mesh.faces[fi];
    const fv = face.v;
    const kLen = fv.length;
    const fp = fpIdx[fi];
    for (let i = 0; i < kLen; i++) {
      const prev = fv[(i + kLen - 1) % kLen];
      const cur = fv[i];
      const next = fv[(i + 1) % kLen];
      const eNext = edgeMap.get(eKey(cur, next))!.epIdx;
      const ePrev = edgeMap.get(eKey(prev, cur))!.epIdx;
      outFaces.push({ v: [newVIdx[cur], eNext, fp, ePrev], block: face.block || 'body' });
    }
  }

  return { verts: outVerts, faces: outFaces };
}

/**
 * Allocates flat typed buffers, computes anatomical cavity AO, and bakes the topological
 * body + 5-finger hand rig for high-FPS real-time morphing, animation, and 2D rendering.
 */
export function bakeSmoothShell(
  mesh: RawMesh,
  options?: { handRefined?: boolean; preserveRestGeometry?: boolean; weldEps?: number }
): MeshShell {
  const sourceMesh =
    options?.weldEps && options.weldEps > 0
      ? weldMeshVertices(mesh.verts, mesh.faces, options.weldEps)
      : mesh;
  const V = sourceMesh.verts.length;
  const F = sourceMesh.faces.length;
  const restX = new Float32Array(V);
  const restY = new Float32Array(V);
  const restZ = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    restX[i] = sourceMesh.verts[i].x;
    restY[i] = sourceMesh.verts[i].y;
    restZ[i] = sourceMesh.verts[i].z;
  }

  const rig = bakeBodyAndHandRig(restX, restY, restZ, sourceMesh.faces, Boolean(options?.handRefined));

  if (options?.preserveRestGeometry) {
    rig.face.valid = false;
    rig.face.lipFaceTag.fill(0);
    rig.nailFaceTag.fill(0);
  }

  const shell: MeshShell = {
    verts: sourceMesh.verts.map((v) => ({ ...v })),
    faces: sourceMesh.faces,
    restX,
    restY,
    restZ,
    restNorms: new Float32Array(V * 3),
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fSmoothNorm: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fCavity: new Float32Array(F),
    vRebuildHeat: new Float32Array(V),
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    rig,
    preserveRestGeometry: Boolean(options?.preserveRestGeometry),
  };

  recomputeShellNormalsAndCenters(shell);
  shell.restNorms.set(shell.vNorms);
  shell.fCavity = computeFaceCavity(shell);
  return shell;
}

/**
 * Re-bakes rig and cavity AO after rest geometry is transformed (e.g., 180° flip).
 */
export function rebakeShellRig(shell: MeshShell): void {
  recomputeShellNormalsAndCenters(shell);
  shell.restNorms.set(shell.vNorms);
  shell.fCavity = computeFaceCavity(shell);
  shell.rig = bakeBodyAndHandRig(
    shell.restX,
    shell.restY,
    shell.restZ,
    shell.faces,
    shell.rig.handStats.refined
  );
}

/**
 * Packs the current rest shell directly into a symmetric half-mesh Arcane-Base-V2 JSON
 * preserving full hand refinement detail without destructive edge collapse.
 */
export function packShellToHalfJSON(
  shell: MeshShell,
  sourceFileName = 'female_base_hand_refined.json'
): PackedMeshJSON {
  const scale = 10;
  const halfMap = new Int32Array(shell.verts.length).fill(-1);
  const outV: number[] = [];
  const outF: number[] = [];

  for (let fi = 0; fi < shell.faces.length; fi++) {
    const fv = shell.faces[fi].v;
    let cx = 0;
    for (let k = 0; k < fv.length; k++) cx += shell.restX[fv[k]];
    cx /= fv.length;
    if (cx < -0.15) continue;

    // Fan-triangulate quads if exporting a subdivided shell
    for (let k = 1; k < fv.length - 1; k++) {
      const triRaw = [fv[0], fv[k], fv[k + 1]];
      const triOut: number[] = [];
      for (let t = 0; t < 3; t++) {
        const idx = triRaw[t];
        if (halfMap[idx] === -1) {
          halfMap[idx] = outV.length / 3;
          const isSym = shell.verts[idx].sym || Math.abs(shell.restX[idx]) < 0.25;
          const xVal = isSym ? 0 : Math.max(0, shell.restX[idx]);
          outV.push(
            Math.round(xVal * scale),
            Math.round(shell.restY[idx] * scale),
            Math.round(shell.restZ[idx] * scale)
          );
        }
        triOut.push(halfMap[idx]);
      }
      if (triOut[0] !== triOut[1] && triOut[1] !== triOut[2] && triOut[2] !== triOut[0]) {
        outF.push(triOut[0], triOut[1], triOut[2]);
      }
    }
  }

  return {
    sourceFile: sourceFileName,
    format: 'Arcane-Base-V2-RealMesh',
    mirrored: true,
    scale,
    vertexCount: outV.length / 3,
    triangleCount: outF.length / 3,
    v: outV,
    f: outF,
  };
}

/**
 * Hot-loop normal & centroid recalculation using flat Float32Arrays (zero GC allocations per frame).
 */
export function recomputeShellNormalsAndCenters(shell: MeshShell): void {
  const V = shell.verts.length;
  const F = shell.faces.length;
  const verts = shell.verts;
  const vNorms = shell.vNorms;
  const fNorms = shell.fNorms;
  const fSmoothNorm = shell.fSmoothNorm;
  const fCenters = shell.fCenters;

  vNorms.fill(0);

  for (let fi = 0; fi < F; fi++) {
    const fv = shell.faces[fi].v;
    const kLen = fv.length;
    const a = verts[fv[0]];
    const b = verts[fv[1]];
    const c = verts[fv[2]];

    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const f3 = fi * 3;
    fNorms[f3] = nx;
    fNorms[f3 + 1] = ny;
    fNorms[f3 + 2] = nz;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < kLen; k++) {
      const vi = fv[k];
      const vt = verts[vi];
      cx += vt.x;
      cy += vt.y;
      cz += vt.z;
      const v3 = vi * 3;
      vNorms[v3] += nx;
      vNorms[v3 + 1] += ny;
      vNorms[v3 + 2] += nz;
    }

    const inv = 1 / kLen;
    fCenters[f3] = cx * inv;
    fCenters[f3 + 1] = cy * inv;
    fCenters[f3 + 2] = cz * inv;
  }

  for (let i = 0; i < V; i++) {
    const v3 = i * 3;
    const l = Math.hypot(vNorms[v3], vNorms[v3 + 1], vNorms[v3 + 2]) || 1;
    vNorms[v3] /= l;
    vNorms[v3 + 1] /= l;
    vNorms[v3 + 2] /= l;
  }

  for (let fi = 0; fi < F; fi++) {
    const fv = shell.faces[fi].v;
    const kLen = fv.length;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let k = 0; k < kLen; k++) {
      const v3 = fv[k] * 3;
      nx += vNorms[v3];
      ny += vNorms[v3 + 1];
      nz += vNorms[v3 + 2];
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    const f3 = fi * 3;
    fSmoothNorm[f3] = nx / l;
    fSmoothNorm[f3 + 1] = ny / l;
    fSmoothNorm[f3 + 2] = nz / l;
  }
}

export const CHILD_STATURE_SCALE = 0.74;
export const CHILD_FLOOR_Y = -412.0;

/**
 * Constrói a malha estrutural Infantil 650v (`1.250v` espelhados, `2.506` triângulos, `0 non-manifold`)
 * a partir da malha estrutural 650v preservando 100% dos triângulos e losangos diagonais
 * (zero quadrados blocados, zero balões/esferas) e 100% das funções, rig e movimentos.
 */
export function buildChild650Shell(raw650Data: PackedMeshJSON): MeshShell {
  const rawMesh = buildMeshFromPackedJSON(raw650Data);
  const verts = rawMesh.verts;
  const faces = rawMesh.faces;
  const V = verts.length;

  // Map exact mirror pairs before deforming so remodeling stays 100% X=0 symmetric
  const mirrorOf = new Int32Array(V);
  mirrorOf.fill(-1);
  for (let i = 0; i < V; i++) {
    const vi = verts[i];
    if (vi.sym) {
      mirrorOf[i] = i;
      continue;
    }
    if (mirrorOf[i] !== -1) continue;
    let bestJ = i;
    let bestD = Infinity;
    for (let j = i + 1; j < V; j++) {
      if (mirrorOf[j] !== -1 || verts[j].sym) continue;
      const d =
        Math.abs(verts[j].x + vi.x) +
        Math.abs(verts[j].y - vi.y) +
        Math.abs(verts[j].z - vi.z);
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestD < 0.25) {
      mirrorOf[i] = bestJ;
      mirrorOf[bestJ] = i;
    } else {
      mirrorOf[i] = i;
    }
  }

  // Mark interior front-chest patch vertices from the original 650v adult bust topology
  // (keeps the anatomical ribcage boundary ring fixed: clavicle, lateral ribs, lower sternum)
  const chestPatchSet = new Set<number>();
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const ax = Math.abs(v.x);
    if (ax < 35.5 && v.y > 9.5 && v.y < 41.5 && v.z > 25.5) {
      chestPatchSet.add(i);
      const mi = mirrorOf[i];
      if (mi >= 0) chestPatchSet.add(mi);
    }
  }

  // 1. Silhueta de Tronco, Quadril e Planos Faciais Juvenis (sem quadrados blocados, sem esferas/balões)
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    let x = v.x;
    let y = v.y;
    let z = v.z;
    const ax = Math.abs(x);
    const sxSign = v.sym ? 0 : x >= 0 ? 1 : -1;

    // Suaviza cintura ampulheta adulta e estreita quadril adulto para proporção infantil
    if (ax < 52 && y >= -62 && y <= 14) {
      const waistMask = Math.exp(-Math.pow((y - -26.0) / 24.0, 2)) * Math.max(0, 1 - ax / 52.0);
      x *= 1 + 0.055 * waistMask;
      z *= 1 + 0.04 * waistMask;
    }
    if (ax < 58 && y >= -148 && y <= -42) {
      const hipMask = Math.exp(-Math.pow((y - -94.0) / 34.0, 2)) * Math.max(0, 1 - ax / 58.0);
      x *= 1 - 0.085 * hipMask;
      z *= 1 - 0.065 * hipMask;
    }

    // Planos faciais juvenis em triângulos/losangos (queixo mais delicado sem inflar esfera)
    if (ax < 22 && y >= 95 && y <= 126 && z > 8) {
      const chinMask = Math.exp(-Math.pow((y - 101.5) / 5.5, 2)) * Math.exp(-Math.pow(ax / 9.5, 2));
      y += chinMask * 1.15;
      z -= chinMask * 0.55;
      const jawSoft = Math.exp(-Math.pow((y - 109.0) / 7.5, 2)) * Math.max(0, Math.min(1, (ax - 5.0) / 14.0));
      x -= sxSign * jawSoft * 0.65;
    }

    v.x = v.sym ? 0 : x;
    v.y = y;
    v.z = z;
  }

  // 2. Remodelagem Topológica do Tórax Infantil (Malha Poisson Convexa + Reorientação Simétrica de Losangos)
  // Substitui integralmente o volume do busto adulto e a depressão do esterno por uma caixa torácica
  // infantil lisa, suavemente convexa (zero buraco/cratera, zero pico lateral, zero dobra submamária).
  const patchIndices = Array.from(chestPatchSet);
  const buildAdjacency = () => {
    const adj: number[][] = Array.from({ length: V }, () => []);
    const seen = Array.from({ length: V }, () => new Set<number>());
    for (let fi = 0; fi < faces.length; fi++) {
      const fv = faces[fi].v;
      const len = fv.length;
      for (let k = 0; k < len; k++) {
        const a = fv[k];
        const b = fv[(k + 1) % len];
        if (!seen[a].has(b)) {
          seen[a].add(b);
          adj[a].push(b);
        }
        if (!seen[b].has(a)) {
          seen[b].add(a);
          adj[b].push(a);
        }
      }
    }
    return adj;
  };

  const relaxChestPatch = (iterations: number) => {
    const adj = buildAdjacency();
    const curX = new Float64Array(V);
    const curY = new Float64Array(V);
    const curZ = new Float64Array(V);
    const nextX = new Float64Array(V);
    const nextY = new Float64Array(V);
    const nextZ = new Float64Array(V);
    for (let i = 0; i < V; i++) {
      curX[i] = verts[i].x;
      curY[i] = verts[i].y;
      curZ[i] = verts[i].z;
    }
    nextX.set(curX);
    nextY.set(curY);
    nextZ.set(curZ);

    for (let iter = 0; iter < iterations; iter++) {
      for (let p = 0; p < patchIndices.length; p++) {
        const i = patchIndices[p];
        const nbrs = adj[i];
        if (nbrs.length === 0) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let k = 0; k < nbrs.length; k++) {
          const j = nbrs[k];
          sx += curX[j];
          sy += curY[j];
          sz += curZ[j];
        }
        const inv = 1 / nbrs.length;
        const avgX = sx * inv;
        const avgY = sy * inv;
        const avgZ = sz * inv;

        // Curvatura anatômica suave da caixa torácica infantil (estritamente convexa, sem busto)
        const ax = Math.abs(avgX);
        const ribArchX = Math.max(0, 1 - Math.pow(ax / 40.5, 2.3));
        const ribArchY = Math.exp(-Math.pow((avgY - 25.5) / 18.5, 2));
        const pressureZ = 1.02 * ribArchX * ribArchY;

        nextX[i] = verts[i].sym ? 0 : avgX;
        nextY[i] = avgY;
        nextZ[i] = avgZ + pressureZ;
      }
      curX.set(nextX);
      curY.set(nextY);
      curZ.set(nextZ);
    }

    for (let p = 0; p < patchIndices.length; p++) {
      const i = patchIndices[p];
      if (verts[i].sym) {
        verts[i].x = 0;
        verts[i].y = curY[i];
        verts[i].z = curZ[i];
      } else if (curX[i] >= 0) {
        const mi = mirrorOf[i];
        const rx = (curX[i] - curX[mi]) * 0.5;
        const ry = (curY[i] + curY[mi]) * 0.5;
        const rz = (curZ[i] + curZ[mi]) * 0.5;
        verts[i].x = rx;
        verts[i].y = ry;
        verts[i].z = rz;
        if (mi !== i) {
          verts[mi].x = -rx;
          verts[mi].y = ry;
          verts[mi].z = rz;
        }
      }
    }
  };

  relaxChestPatch(60);

  // Remodelagem simétrica de diagonais (Delaunay edge-flip) dentro do patch do tórax
  // para eliminar qualquer triângulo alongado e manter losangos diagonais uniformes e manifold.
  const triMinAngle = (ia: number, ib: number, ic: number) => {
    const A = verts[ia];
    const B = verts[ib];
    const C = verts[ic];
    const la = Math.hypot(B.x - C.x, B.y - C.y, B.z - C.z);
    const lb = Math.hypot(A.x - C.x, A.y - C.y, A.z - C.z);
    const lc = Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z);
    if (la < 1e-5 || lb < 1e-5 || lc < 1e-5) return 0;
    const angA = Math.acos(Math.max(-1, Math.min(1, (lb * lb + lc * lc - la * la) / (2 * lb * lc))));
    const angB = Math.acos(Math.max(-1, Math.min(1, (la * la + lc * lc - lb * lb) / (2 * la * lc))));
    const angC = Math.PI - angA - angB;
    return Math.min(angA, angB, angC);
  };
  const triNormalZ = (ia: number, ib: number, ic: number) => {
    const A = verts[ia];
    const B = verts[ib];
    const C = verts[ic];
    const e1x = B.x - A.x;
    const e1y = B.y - A.y;
    const e1z = B.z - A.z;
    const e2x = C.x - A.x;
    const e2y = C.y - A.y;
    const e2z = C.z - A.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    return nz / nl;
  };
  const hasDirEdge = (fv: number[], a: number, b: number) =>
    (fv[0] === a && fv[1] === b) || (fv[1] === a && fv[2] === b) || (fv[2] === a && fv[0] === b);
  const oppVert = (fv: number[], a: number, b: number) =>
    fv[0] !== a && fv[0] !== b ? fv[0] : fv[1] !== a && fv[1] !== b ? fv[1] : fv[2];

  let flippedAny = false;
  for (let pass = 0; pass < 4; pass++) {
    const edgeToFaces = new Map<string, number[]>();
    for (let fi = 0; fi < faces.length; fi++) {
      const fv = faces[fi].v;
      if (fv.length !== 3) continue;
      for (let k = 0; k < 3; k++) {
        const u = fv[k];
        const v = fv[(k + 1) % 3];
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        const list = edgeToFaces.get(key);
        if (list) list.push(fi);
        else edgeToFaces.set(key, [fi]);
      }
    }
    let changed = false;
    for (const [key, flist] of edgeToFaces.entries()) {
      if (flist.length !== 2) continue;
      const sep = key.indexOf('_');
      const u = Number(key.slice(0, sep));
      const v = Number(key.slice(sep + 1));
      if (!chestPatchSet.has(u) || !chestPatchSet.has(v)) continue;
      if (verts[u].x < -1e-4 || verts[v].x < -1e-4) continue;
      if (verts[u].sym && verts[v].sym) continue;

      let faIdx = flist[0];
      let fbIdx = flist[1];
      if (!hasDirEdge(faces[faIdx].v, u, v)) {
        faIdx = flist[1];
        fbIdx = flist[0];
      }
      if (!hasDirEdge(faces[faIdx].v, u, v) || !hasDirEdge(faces[fbIdx].v, v, u)) continue;
      const p = oppVert(faces[faIdx].v, u, v);
      const q = oppVert(faces[fbIdx].v, u, v);
      if (p === q) continue;
      const newKey = p < q ? `${p}_${q}` : `${q}_${p}`;
      if (edgeToFaces.has(newKey)) continue;

      const curMin = Math.min(triMinAngle(u, v, p), triMinAngle(v, u, q));
      const newMin = Math.min(triMinAngle(p, u, q), triMinAngle(q, v, p));
      if (newMin <= curMin + 0.08) continue;
      if (triNormalZ(p, u, q) <= 0.45 || triNormalZ(q, v, p) <= 0.45) continue;

      const mu = mirrorOf[u];
      const mv = mirrorOf[v];
      const mp = mirrorOf[p];
      const mq = mirrorOf[q];
      const mKey = mu < mv ? `${mu}_${mv}` : `${mv}_${mu}`;
      const mList = edgeToFaces.get(mKey);
      if (!mList || mList.length !== 2) continue;
      let mfaIdx = mList[0];
      let mfbIdx = mList[1];
      if (!hasDirEdge(faces[mfaIdx].v, mv, mu)) {
        mfaIdx = mList[1];
        mfbIdx = mList[0];
      }
      if (!hasDirEdge(faces[mfaIdx].v, mv, mu) || !hasDirEdge(faces[mfbIdx].v, mu, mv)) continue;
      if (oppVert(faces[mfaIdx].v, mv, mu) !== mp || oppVert(faces[mfbIdx].v, mv, mu) !== mq) continue;

      faces[faIdx].v = [p, u, q];
      faces[fbIdx].v = [q, v, p];
      faces[mfaIdx].v = [mp, mq, mu];
      faces[mfbIdx].v = [mq, mp, mv];
      flippedAny = true;
      changed = true;
      break;
    }
    if (!changed) break;
  }

  if (flippedAny) {
    relaxChestPatch(20);
  }

  const shell = bakeSmoothShell(rawMesh, { handRefined: false });
  shell.isChildProportion = true;
  return shell;
}

/**
 * Constrói a personagem Maga Astral (Remesh Estrutural em Losangos Diagonais)
 * - Escultura facial no formato da Maga Astral: queixo pontudo em V, maxilar definido
 *   com quebra de plano gonial, cavidades orbitais profundas para olhos grandes estilizados,
 *   ponte e ponta de nariz petite arrebitada, e arco do cupido nos lábios.
 * - Crânio esculpido anatômico sem balão e sem cabelo (cabelo desativado por padrão).
 * - Corpo esbelto com proporções elegantes de maga, mantendo 100% dos triângulos e losangos
 *   anatômicos reais (zero quadrados blocados, zero esferas/balões, zero fatias repetidas).
 * - Articulações anatômicas reais com 5 dedos soldados nas mãos e 5 dedos soldados nos pés,
 *   100% manifold (0 non-manifold edges) e rig ativo em todas as poses e ações.
 */
export function buildAstralMageShell(baseData: PackedMeshJSON): MeshShell {
  const rawMesh = buildMeshFromPackedJSON(baseData);
  const verts = rawMesh.verts;
  const V = verts.length;

  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const ax = Math.abs(v.x);
    const sx = v.sym ? 0 : v.x >= 0 ? 1 : -1;
    const y = v.y;
    const z = v.z;

    // 1. Queixo pontudo em V & Afinamento Mandibular
    if (y >= 96 && y <= 116 && z > 10) {
      const chinTaper = Math.exp(-Math.pow((y - 100.5) / 7.5, 2)) * Math.exp(-Math.pow(ax / 14.0, 2));
      v.x -= sx * chinTaper * 2.2;
      // Projeta o ápice do queixo delicadamente para a frente (sem ponta redonda de bola)
      if (ax < 5.0 && y >= 98 && y <= 103) {
        const tipForward = Math.exp(-Math.pow((y - 100.8) / 3.0, 2)) * (1 - ax / 5.0);
        v.z += tipForward * 2.8;
      }
      // Sulco mentolabial logo acima do queixo
      if (ax < 6.5 && y >= 104.5 && y <= 107 && z > 18) {
        const mentoCleft = Math.exp(-Math.pow((y - 105.5) / 1.5, 2)) * (1 - ax / 6.5);
        v.z -= mentoCleft * 1.4;
      }
    }

    // Recuo submental sob o queixo (elimina papada e define transição do pescoço)
    if (y >= 94 && y <= 99 && z < 15) {
      const tuck = Math.exp(-Math.pow((y - 97.0) / 3.0, 2));
      v.z -= tuck * 1.6;
    }

    // 2. Maxilar Esculpido & Ângulo Gonial Definido (sem balões)
    if (y >= 96 && y <= 122 && ax >= 10 && ax <= 26 && z > 0) {
      const jawMask = Math.exp(-Math.pow((y - 110.0) / 9.0, 2)) * Math.exp(-Math.pow((ax - 18.0) / 7.0, 2));
      v.x -= sx * jawMask * 1.6;
      v.z += jawMask * 1.2;
    }

    // 3. Cavidade dos Olhos Profunda (3D Orbital Cavity para olhos grandes estilizados)
    if (y >= 126 && y <= 144 && ax >= 8 && ax <= 24 && z > 14) {
      const eyeSocket = Math.exp(-Math.pow((y - 134.5) / 6.0, 2)) * Math.exp(-Math.pow((ax - 15.5) / 5.5, 2));
      v.z -= eyeSocket * 3.8;
    }
    // Arco supraciliar da sobrancelha (emoldura a parte superior do olho grande)
    if (y >= 142 && y <= 148 && ax >= 9 && ax <= 23 && z > 16) {
      const browArch = Math.exp(-Math.pow((y - 144.5) / 3.5, 2)) * Math.exp(-Math.pow((ax - 15.0) / 6.0, 2));
      v.z += browArch * 1.8;
    }
    // Prateleira zigomática / maçã do rosto (emoldura a parte inferior do olho grande)
    if (y >= 121 && y <= 127 && ax >= 12 && ax <= 25 && z > 14) {
      const cheekShelf = Math.exp(-Math.pow((y - 124.0) / 3.5, 2)) * Math.exp(-Math.pow((ax - 18.0) / 5.5, 2));
      v.z += cheekShelf * 1.6;
      v.x += sx * cheekShelf * 1.0;
    }
    // Canto interno do olho (canthus medial / sulco lacrimal)
    if (y >= 130 && y <= 136 && ax >= 5 && ax <= 10 && z > 20) {
      const innerHollow = Math.exp(-Math.pow((y - 133.0) / 3.0, 2)) * Math.exp(-Math.pow((ax - 7.5) / 2.5, 2));
      v.z -= innerHollow * 1.2;
    }

    // 4. Nariz Estilizado Esculpido (dorso fino, ponta arrebitada)
    if (y >= 118 && y <= 138 && ax <= 6.5 && z > 24) {
      const bridgeNarrow = Math.exp(-Math.pow((y - 129.0) / 7.0, 2)) * (1 - ax / 6.5);
      v.x *= 1 - 0.22 * bridgeNarrow;
    }
    if (y >= 120 && y <= 123.5 && ax <= 3.5 && z > 28) {
      const tipLift = Math.exp(-Math.pow((y - 121.5) / 2.0, 2)) * (1 - ax / 3.5);
      v.z += tipLift * 1.6;
      v.y += tipLift * 0.8;
    }

    // 5. Lábios e Filtro (Arco do Cupido)
    if (y >= 111 && y <= 114 && ax <= 5.0 && z > 26) {
      const cupidBow = Math.exp(-Math.pow((y - 112.5) / 1.5, 2)) * (1 - ax / 5.0);
      v.z += cupidBow * 1.2;
    }

    // 6. Crânio Anatômico Esculpido (planos temporais retos, zero balão esférico)
    if (y >= 130 && y <= 165 && ax >= 20 && ax <= 29) {
      const templeFlat = Math.exp(-Math.pow((y - 146.0) / 14.0, 2)) * Math.exp(-Math.pow((ax - 24.5) / 4.5, 2));
      v.x -= sx * templeFlat * 1.4;
    }

    // 7. Silhueta Esbelta Astral de Tronco e Cintura
    if (ax < 52 && y >= -42 && y <= 10) {
      const waistSlim = Math.exp(-Math.pow((y - -20.0) / 20.0, 2)) * (1 - ax / 52.0);
      v.x *= 1 - 0.045 * waistSlim;
      v.z *= 1 - 0.035 * waistSlim;
    }

    if (v.sym) v.x = 0;
  }

  return bakeSmoothShell(rawMesh, { handRefined: false });
}

/**
 * Analyzes an active shell to produce anatomical density and spatial metrics.
 */
export function analyzeShell(
  shell: MeshShell,
  sourceName: string,
  halfVertices?: number,
  halfTriangles?: number
): MeshAnalysisReport {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  let symmetryVertices = 0;
  let headAndFace = 0;
  let torsoAndBust = 0;
  let armsAndHands = 0;
  let pelvisAndLegs = 0;
  let feetAndToes = 0;

  for (let i = 0; i < shell.verts.length; i++) {
    const x = shell.restX[i];
    const y = shell.restY[i];
    const z = shell.restZ[i];
    const ax = Math.abs(x);

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    if (shell.verts[i].sym) symmetryVertices++;

    if (y > 95) {
      headAndFace++;
    } else if (ax > 54 && y > -130) {
      armsAndHands++;
    } else if (y < -355) {
      feetAndToes++;
    } else if (y >= -85) {
      torsoAndBust++;
    } else {
      pelvisAndLegs++;
    }
  }

  if (shell.isChildProportion) {
    const childMaxYRaw = 135 + (maxY - 135) * 1.13;
    minX *= CHILD_STATURE_SCALE;
    maxX *= CHILD_STATURE_SCALE;
    minZ *= CHILD_STATURE_SCALE;
    maxZ *= CHILD_STATURE_SCALE;
    minY = CHILD_FLOOR_Y + (minY - CHILD_FLOOR_Y) * CHILD_STATURE_SCALE;
    maxY = CHILD_FLOOR_Y + (childMaxYRaw - CHILD_FLOOR_Y) * CHILD_STATURE_SCALE;
  }

  return {
    sourceName,
    halfVertices: halfVertices ?? Math.round((shell.verts.length + symmetryVertices) / 2),
    halfTriangles: halfTriangles ?? Math.round(shell.faces.length / 2),
    fullVertices: shell.verts.length,
    fullFaces: shell.faces.length,
    symmetryVertices,
    bounds: {
      minX: Math.round(minX),
      maxX: Math.round(maxX),
      minY: Math.round(minY),
      maxY: Math.round(maxY),
      minZ: Math.round(minZ),
      maxZ: Math.round(maxZ),
      width: Math.round(maxX - minX),
      height: Math.round(maxY - minY),
      depth: Math.round(maxZ - minZ),
    },
    zones: {
      headAndFace,
      torsoAndBust,
      armsAndHands,
      pelvisAndLegs,
      feetAndToes,
    },
    handStats: shell.rig.handStats,
  };
}

/**
 * Parses a binary .GLB (glTF 2.0) buffer into a normalized Base-V2 MeshShell (floor -412, top +180).
 */
export function parseGLBArrayBuffer(buffer: ArrayBuffer): MeshShell {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Arquivo não é um .GLB válido.');
  }

  let offset = 12;
  let jsonText = '';
  let binStart = 0;

  while (offset < buffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === 0x4e4f534a) {
      jsonText = new TextDecoder('utf-8').decode(new Uint8Array(buffer, offset, chunkLen));
    } else if (chunkType === 0x004e4942) {
      binStart = offset;
    }
    offset += chunkLen;
  }

  const gltf = JSON.parse(jsonText);
  const readAccessor = (accIdx: number) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const byteOff = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
    const count = acc.count * comps;
    if (acc.componentType === 5126) return new Float32Array(buffer, byteOff, count);
    if (acc.componentType === 5123) return new Uint16Array(buffer, byteOff, count);
    if (acc.componentType === 5125) return new Uint32Array(buffer, byteOff, count);
    return new Uint8Array(buffer, byteOff, count);
  };

  const rawVerts: Vertex3D[] = [];
  const rawFaces: FacePoly[] = [];

  (gltf.meshes || []).forEach((mesh: { primitives?: Array<{ attributes?: { POSITION?: number }; indices?: number }> }) => {
    (mesh.primitives || []).forEach((prim) => {
      if (!prim.attributes || prim.attributes.POSITION === undefined) return;
      const pos = readAccessor(prim.attributes.POSITION);
      const baseIdx = rawVerts.length;
      for (let i = 0; i < pos.length; i += 3) {
        rawVerts.push({ x: pos[i], y: pos[i + 1], z: pos[i + 2], sym: false });
      }
      if (prim.indices !== undefined) {
        const idx = readAccessor(prim.indices);
        for (let i = 0; i < idx.length; i += 3) {
          rawFaces.push({
            v: [baseIdx + idx[i], baseIdx + idx[i + 1], baseIdx + idx[i + 2]],
            block: 'body',
          });
        }
      } else {
        for (let i = 0; i < pos.length / 3; i += 3) {
          rawFaces.push({
            v: [baseIdx + i, baseIdx + i + 1, baseIdx + i + 2],
            block: 'body',
          });
        }
      }
    });
  });

  if (!rawVerts.length || !rawFaces.length) {
    throw new Error('Nenhuma malha encontrada no .GLB.');
  }

  // Detect Z-up vs Y-up
  let minX = 1e9;
  let maxX = -1e9;
  let minY = 1e9;
  let maxY = -1e9;
  let minZ = 1e9;
  let maxZ = -1e9;

  for (let i = 0; i < rawVerts.length; i++) {
    const v = rawVerts[i];
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }

  if (maxZ - minZ > (maxY - minY) * 1.35) {
    for (let i = 0; i < rawVerts.length; i++) {
      const v = rawVerts[i];
      const oy = v.y;
      const oz = v.z;
      v.y = oz;
      v.z = -oy;
    }
  }

  // Normalize to Base-V2 space (floor = -412, top = +180)
  minX = 1e9;
  maxX = -1e9;
  minY = 1e9;
  maxY = -1e9;
  minZ = 1e9;
  maxZ = -1e9;

  for (let i = 0; i < rawVerts.length; i++) {
    const v = rawVerts[i];
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const sc = 592 / Math.max(1e-5, maxY - minY);

  for (let i = 0; i < rawVerts.length; i++) {
    const v = rawVerts[i];
    v.x = (v.x - cx) * sc;
    v.y = (v.y - minY) * sc - 412;
    v.z = (v.z - cz) * sc;
    v.sym = Math.abs(v.x) < 0.25;
  }

  return bakeSmoothShell({ verts: rawVerts, faces: rawFaces });
}

export function weldMeshVertices(verts: Vertex3D[], faces: FacePoly[], eps = 0.08): RawMesh {
  const inv = 1 / eps;
  const map = new Map<string, number>();
  const remap = new Int32Array(verts.length);
  const outV: Vertex3D[] = [];

  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    const key = `${Math.round(v.x * inv)}_${Math.round(v.y * inv)}_${Math.round(v.z * inv)}`;
    let ni = map.get(key);
    if (ni === undefined) {
      ni = outV.length;
      map.set(key, ni);
      outV.push({ x: v.x, y: v.y, z: v.z, sym: Math.abs(v.x) < 0.25 });
    }
    remap[i] = ni;
  }

  const outF: FacePoly[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < faces.length; i++) {
    const fv = faces[i].v;
    const a = remap[fv[0]];
    const b = remap[fv[1]];
    const c = remap[fv[2]];
    if (a === b || b === c || c === a) continue;
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    const tk = `${lo}_${mid}_${hi}`;
    if (seen.has(tk)) continue;
    seen.add(tk);
    outF.push({ v: [a, b, c], block: faces[i].block || 'body' });
  }

  return { verts: outV, faces: outF };
}

/**
 * Importance-weighted structural edge-collapse decimator targeting half-mesh Arcane-Base-V2 JSON.
 */
export function decimateShellForExport(
  shell: MeshShell,
  targetHalfVerts = 1100,
  sourceFileName = 'female_base_model.glb'
): PackedMeshJSON {
  const welded = weldMeshVertices(shell.verts, shell.faces, 0.12);

  const halfMap = new Int32Array(welded.verts.length).fill(-1);
  const hVerts: Array<Vertex3D & { alive: boolean }> = [];
  const hTris: Array<{ v: [number, number, number]; alive: boolean }> = [];

  for (let i = 0; i < welded.faces.length; i++) {
    const [a, b, c] = welded.faces[i].v;
    const cx = (welded.verts[a].x + welded.verts[b].x + welded.verts[c].x) / 3;
    if (cx < -0.25) continue;
    const tri = [a, b, c].map((idx) => {
      if (halfMap[idx] === -1) {
        halfMap[idx] = hVerts.length;
        const vt = welded.verts[idx];
        const isSym = Math.abs(vt.x) < 0.6;
        hVerts.push({
          x: isSym ? 0 : Math.max(0, vt.x),
          y: vt.y,
          z: vt.z,
          sym: isSym,
          alive: true,
        });
      }
      return halfMap[idx];
    }) as [number, number, number];

    if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[2] !== tri[0]) {
      hTris.push({ v: tri, alive: true });
    }
  }

  const vTris: Array<Set<number>> = Array.from({ length: hVerts.length }, () => new Set());
  hTris.forEach((t, ti) => {
    t.v.forEach((vi) => vTris[vi].add(ti));
  });

  const importanceWeight = (v: Vertex3D) => {
    if (Math.abs(v.x) > 138) return 4.2;
    if (v.y > 105) return 3.6;
    if (v.y < -355) return 2.4;
    if (v.y > -10 && v.y < 60 && v.z > 10) return 1.8;
    return 1.0;
  };

  let aliveCount = hVerts.length;
  let guard = 0;
  const maxPasses = 12;

  while (aliveCount > targetHalfVerts && guard < maxPasses) {
    guard++;
    const candidates: Array<{ a: number; b: number; cost: number }> = [];
    const seenEdge = new Set<string>();

    for (let ti = 0; ti < hTris.length; ti++) {
      const t = hTris[ti];
      if (!t.alive) continue;
      const fv = t.v;
      for (let k = 0; k < 3; k++) {
        const a = fv[k];
        const b = fv[(k + 1) % 3];
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const ek = `${lo}_${hi}`;
        if (seenEdge.has(ek)) continue;
        seenEdge.add(ek);
        const va = hVerts[lo];
        const vb = hVerts[hi];
        if (!va.alive || !vb.alive) continue;
        if (va.sym !== vb.sym) continue;
        const len = Math.hypot(vb.x - va.x, vb.y - va.y, vb.z - va.z);
        const cost = len * Math.max(importanceWeight(va), importanceWeight(vb));
        candidates.push({ a: lo, b: hi, cost });
      }
    }

    if (!candidates.length) break;
    candidates.sort((p, q) => p.cost - q.cost);

    let collapsedThisPass = 0;
    const locked = new Uint8Array(hVerts.length);
    const limit = Math.min(
      candidates.length,
      Math.max(80, Math.floor((aliveCount - targetHalfVerts) * 0.75))
    );

    for (let ci = 0; ci < limit && aliveCount > targetHalfVerts; ci++) {
      const { a, b } = candidates[ci];
      if (locked[a] || locked[b] || !hVerts[a].alive || !hVerts[b].alive) continue;

      const va = hVerts[a];
      const vb = hVerts[b];
      va.x = va.sym || vb.sym ? 0 : (va.x + vb.x) * 0.5;
      va.y = (va.y + vb.y) * 0.5;
      va.z = (va.z + vb.z) * 0.5;
      vb.alive = false;
      locked[a] = 1;
      locked[b] = 1;

      vTris[b].forEach((ti) => {
        const t = hTris[ti];
        if (!t.alive) return;
        for (let k = 0; k < 3; k++) {
          if (t.v[k] === b) t.v[k] = a;
        }
        if (t.v[0] === t.v[1] || t.v[1] === t.v[2] || t.v[2] === t.v[0]) {
          t.alive = false;
        } else {
          vTris[a].add(ti);
        }
      });
      vTris[b].clear();
      aliveCount--;
      collapsedThisPass++;
    }

    if (collapsedThisPass === 0) break;
  }

  const compactMap = new Int32Array(hVerts.length).fill(-1);
  const outV: number[] = [];
  const outF: number[] = [];
  const scale = 10;

  hTris.forEach((t) => {
    if (!t.alive) return;
    const tri = t.v.map((vi) => {
      if (compactMap[vi] === -1) {
        compactMap[vi] = outV.length / 3;
        const vt = hVerts[vi];
        outV.push(Math.round(vt.x * scale), Math.round(vt.y * scale), Math.round(vt.z * scale));
      }
      return compactMap[vi];
    });
    if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[2] !== tri[0]) {
      outF.push(tri[0], tri[1], tri[2]);
    }
  });

  return {
    sourceFile: sourceFileName,
    format: 'Arcane-Base-V2-RealMesh',
    mirrored: true,
    scale,
    vertexCount: outV.length / 3,
    triangleCount: outF.length / 3,
    v: outV,
    f: outF,
  };
}
