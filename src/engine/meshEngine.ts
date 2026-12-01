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
  if (part === 'full') return true;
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

export const FEMALE_BASE_1650_URL =
  '/assets/aistudio/female_base_model_estrutural_1650v__1__83ff9b42.json';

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
export function bakeSmoothShell(mesh: RawMesh, options?: { handRefined?: boolean }): MeshShell {
  const V = mesh.verts.length;
  const F = mesh.faces.length;

  const restX = new Float32Array(V);
  const restY = new Float32Array(V);
  const restZ = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    restX[i] = mesh.verts[i].x;
    restY[i] = mesh.verts[i].y;
    restZ[i] = mesh.verts[i].z;
  }

  const rig = bakeBodyAndHandRig(restX, restY, restZ, mesh.faces, Boolean(options?.handRefined));

  const shell: MeshShell = {
    verts: mesh.verts.map((v) => ({ ...v })),
    faces: mesh.faces,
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
