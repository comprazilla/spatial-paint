import * as THREE from 'three';
import type { AdaptedBodyMeshData } from './baseMeshAdapter';
import { createFabricPBRTextures } from './imageCapture';
import type { CharacterDNA } from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface ExtractGarmentOptions {
  name: string;
  yMin: number;
  yMax: number;
  offsetM: number;
  includeArms?: boolean;
  maxArmLen?: number;
  /** Pull boundary vertices cleanly onto yMin/yMax for razor-crisp hem/neckline! */
  snapTopY?: number;
  snapBottomY?: number;
  /** Optional A-line flare factor for skirts */
  flareBottom?: number;
  /** Optional cuff thicken near bottom hem (e.g. cuffed denim shorts) */
  cuffHeight?: number;
  cuffOutset?: number;
  /** Exclude front center notch (for open jacket) */
  openFrontWidth?: number;
  /** Optional custom spatial predicate (e.g. scooped neckline + shoulder straps for croppedTank) */
  customFilter?: (x: number, y: number, z: number, vi: number) => boolean;
  /** Optional 3D skinned ribbed piping trim color along upper open boundaries (neckline + armholes) */
  upperBorderTrimColor?: string;
  material: THREE.Material;
}

/**
 * Extracts a 100% body-conformal fitted garment SkinnedMesh DIRECTLY from the real morphed body mesh!
 * Inherits exact 1:1 skinIndex & skinWeight from the body -> ZERO clipping, ZERO diaper-V,
 * auto-adapts to ANY Male/Female morph, and moves cleanly during Cartwheel / Dance / Walk!
 */
function extractConformalGarmentMesh(
  adapted: AdaptedBodyMeshData,
  opts: ExtractGarmentOptions,
  disposables?: Array<{ dispose: () => void }>
): THREE.SkinnedMesh {
  const { morphedPos, morphedNormals, geometry: bodyGeo, base, skeleton, landmarks } = adapted;
  const rig = base.rig;
  const bodyIndex = bodyGeo.getIndex()!;
  const bodySkinIdx = bodyGeo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const bodySkinWgt = bodyGeo.getAttribute('skinWeight') as THREE.BufferAttribute;

  const armDistFromShoulder = (x: number, y: number, z: number): number => {
    const sh = x >= 0 ? landmarks.shoulderL : landmarks.shoulderR;
    return Math.hypot(x - sh[0], y - sh[1], z - sh[2]);
  };

  const isInZone = (vi: number): boolean => {
    const x = morphedPos[vi * 3];
    const y = morphedPos[vi * 3 + 1];
    const z = morphedPos[vi * 3 + 2];
    if (y < opts.yMin || y > opts.yMax) return false;
    if (!opts.includeArms && rig.armSide[vi] !== 0 && rig.armWeight[vi] > 0.32) return false;
    if (opts.includeArms && opts.maxArmLen !== undefined && rig.armSide[vi] !== 0 && rig.armWeight[vi] > 0.25) {
      if (armDistFromShoulder(x, y, z) > opts.maxArmLen) return false;
    }
    if (opts.openFrontWidth !== undefined && z > 0.01 && Math.abs(x) < opts.openFrontWidth) return false;
    if (opts.customFilter && !opts.customFilter(x, y, z, vi)) return false;
    return true;
  };

  // Collect triangles where at least 2 of 3 vertices belong to the garment zone
  const selectedTris: Array<[number, number, number]> = [];
  const usedVertSet = new Set<number>();
  const edgeCounts = new Map<string, number>();
  const eKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const arr = bodyIndex.array;
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i];
    const b = arr[i + 1];
    const c = arr[i + 2];
    const hits = (isInZone(a) ? 1 : 0) + (isInZone(b) ? 1 : 0) + (isInZone(c) ? 1 : 0);
    const minHits = opts.customFilter ? 3 : 2;
    if (hits >= minHits) {
      // Double check centroid Y so no stretched edge spikes outside zone
      const cy = (morphedPos[a * 3 + 1] + morphedPos[b * 3 + 1] + morphedPos[c * 3 + 1]) / 3;
      if (cy < opts.yMin - 0.015 || cy > opts.yMax + 0.015) continue;
      if (!opts.includeArms) {
        const avgArm = (rig.armWeight[a] + rig.armWeight[b] + rig.armWeight[c]) / 3;
        if (avgArm > 0.48) continue;
      }
      selectedTris.push([a, b, c]);
      usedVertSet.add(a);
      usedVertSet.add(b);
      usedVertSet.add(c);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = eKey(u, v);
        edgeCounts.set(k, (edgeCounts.get(k) || 0) + 1);
      }
    }
  }

  // Prune jagged 2-boundary-edge "ear spike" triangles along custom armhole/neckline cuts (keeps armholes razor-smooth!)
  if (opts.customFilter && selectedTris.length > 0) {
    for (let prunePass = 0; prunePass < 2; prunePass++) {
      const kept: Array<[number, number, number]> = [];
      let droppedAny = false;
      for (const [a, b, c] of selectedTris) {
        const cy = (morphedPos[a * 3 + 1] + morphedPos[b * 3 + 1] + morphedPos[c * 3 + 1]) / 3;
        let bCount = 0;
        if (edgeCounts.get(eKey(a, b)) === 1) bCount++;
        if (edgeCounts.get(eKey(b, c)) === 1) bCount++;
        if (edgeCounts.get(eKey(c, a)) === 1) bCount++;
        if (bCount >= 2 && cy > opts.yMin + 0.025) {
          droppedAny = true;
          continue;
        }
        kept.push([a, b, c]);
      }
      if (!droppedAny) break;
      selectedTris.length = 0;
      usedVertSet.clear();
      edgeCounts.clear();
      for (const [a, b, c] of kept) {
        selectedTris.push([a, b, c]);
        usedVertSet.add(a);
        usedVertSet.add(b);
        usedVertSet.add(c);
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          const k = eKey(u, v);
          edgeCounts.set(k, (edgeCounts.get(k) || 0) + 1);
        }
      }
    }
  }

  // Detect open boundary vertices & directed boundary edges (edges used only once)
  const boundaryVerts = new Set<number>();
  const boundaryEdges: Array<[number, number]> = [];
  for (const [a, b, c] of selectedTris) {
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      if (edgeCounts.get(eKey(u, v)) === 1) {
        boundaryVerts.add(u);
        boundaryVerts.add(v);
        boundaryEdges.push([u, v]);
      }
    }
  }

  const oldToNew = new Map<number, number>();
  const newVerts: number[] = [];
  usedVertSet.forEach((oldIdx) => {
    oldToNew.set(oldIdx, newVerts.length);
    newVerts.push(oldIdx);
  });

  const NV = newVerts.length;
  const positions = new Float32Array(NV * 3);
  const uvs = new Float32Array(NV * 2);
  const skinIndices = new Uint16Array(NV * 4);
  const skinWeights = new Float32Array(NV * 4);

  const ySpan = Math.max(0.02, opts.yMax - opts.yMin);

  for (let ni = 0; ni < NV; ni++) {
    const oi = newVerts[ni];
    let px = morphedPos[oi * 3];
    let py = morphedPos[oi * 3 + 1];
    let pz = morphedPos[oi * 3 + 2];
    const nx = morphedNormals[oi * 3];
    const ny = morphedNormals[oi * 3 + 1];
    const nz = morphedNormals[oi * 3 + 2];

    let out = opts.offsetM;
    const isBoundary = boundaryVerts.has(oi);

    // Smooth razor-clean hem/neckline/sleeve snapping on open edges!
    if (opts.snapTopY !== undefined && Math.abs(py - opts.snapTopY) < 0.028) {
      const pull = isBoundary ? 0.90 : smoothstep(opts.snapTopY - 0.028, opts.snapTopY, py) * 0.45;
      py = py + (opts.snapTopY - py) * pull;
    }
    if (opts.snapBottomY !== undefined && Math.abs(py - opts.snapBottomY) < 0.028) {
      const pull = isBoundary ? 0.90 : smoothstep(opts.snapBottomY + 0.028, opts.snapBottomY, py) * 0.45;
      py = py + (opts.snapBottomY - py) * pull;
    }
    if (opts.includeArms && opts.maxArmLen !== undefined && rig.armSide[oi] !== 0 && rig.armWeight[oi] > 0.25 && isBoundary) {
      const sh = px >= 0 ? landmarks.shoulderL : landmarks.shoulderR;
      const dist = armDistFromShoulder(px, py, pz);
      if (Math.abs(dist - opts.maxArmLen) < 0.032 && dist > 0.02) {
        const s = (dist + (opts.maxArmLen - dist) * 0.85) / dist;
        px = sh[0] + (px - sh[0]) * s;
        py = sh[1] + (py - sh[1]) * s;
        pz = sh[2] + (pz - sh[2]) * s;
      }
    }

    // Optional rolled cuff volume near bottom hem (Eliana cuffed denim shorts!)
    if (opts.cuffHeight && opts.cuffOutset) {
      const cuffT = smoothstep(opts.yMin + opts.cuffHeight, opts.yMin + 0.004, py);
      out += cuffT * opts.cuffOutset;
    }

    // Optional A-line pleated skirt flare
    if (opts.flareBottom && opts.flareBottom > 0) {
      const drop = clamp((opts.yMax - py) / ySpan, 0, 1);
      const ang = Math.atan2(px, pz);
      const pleat = Math.sin(ang * 14) * 0.008 * drop;
      const radial = Math.hypot(px, pz) || 0.01;
      const flareDist = drop * drop * opts.flareBottom + pleat;
      px += (px / radial) * flareDist;
      pz += (pz / radial) * flareDist;
    }

    px += nx * out;
    py += ny * out * 0.35;
    pz += nz * out;

    positions[ni * 3] = px;
    positions[ni * 3 + 1] = py;
    positions[ni * 3 + 2] = pz;

    // Front-centered cylindrical UV (u = 0.5 at front midline x=0, z>0 -> aligns denim fly/button/pockets!)
    const u = 0.5 + Math.atan2(px, pz) / (Math.PI * 2);
    const v = clamp((py - opts.yMin) / ySpan, 0, 1);
    uvs[ni * 2] = u;
    uvs[ni * 2 + 1] = v;

    for (let k = 0; k < 4; k++) {
      skinIndices[ni * 4 + k] = bodySkinIdx.getComponent(oi, k);
      skinWeights[ni * 4 + k] = bodySkinWgt.getComponent(oi, k);
    }
  }

  // Smooth open upper neckline/armhole boundary loops (3 passes of 1D Laplacian) to eliminate triangle staircasing!
  if (opts.customFilter && boundaryEdges.length > 0) {
    const bAdj = new Map<number, number[]>();
    for (const [u, v] of boundaryEdges) {
      const nu = oldToNew.get(u);
      const nv = oldToNew.get(v);
      if (nu === undefined || nv === undefined) continue;
      if (positions[nu * 3 + 1] < opts.yMin + 0.025 && positions[nv * 3 + 1] < opts.yMin + 0.025) continue;
      if (!bAdj.has(nu)) bAdj.set(nu, []);
      if (!bAdj.has(nv)) bAdj.set(nv, []);
      bAdj.get(nu)!.push(nv);
      bAdj.get(nv)!.push(nu);
    }
    const tmpPos = new Float32Array(positions.length);
    for (let pass = 0; pass < 3; pass++) {
      tmpPos.set(positions);
      bAdj.forEach((nbs, ni) => {
        if (nbs.length !== 2) return;
        const n0 = nbs[0];
        const n1 = nbs[1];
        const oi = newVerts[ni];
        const avgX = (tmpPos[n0 * 3] + tmpPos[n1 * 3]) * 0.5;
        const avgY = (tmpPos[n0 * 3 + 1] + tmpPos[n1 * 3 + 1]) * 0.5;
        const avgZ = (tmpPos[n0 * 3 + 2] + tmpPos[n1 * 3 + 2]) * 0.5;
        positions[ni * 3] = tmpPos[ni * 3] * 0.45 + avgX * 0.55 + morphedNormals[oi * 3] * 0.0005;
        positions[ni * 3 + 1] = tmpPos[ni * 3 + 1] * 0.45 + avgY * 0.55;
        positions[ni * 3 + 2] = tmpPos[ni * 3 + 2] * 0.45 + avgZ * 0.55 + morphedNormals[oi * 3 + 2] * 0.0005;
      });
    }
  }

  const indices: number[] = [];
  for (const [a, b, c] of selectedTris) {
    indices.push(oldToNew.get(a)!, oldToNew.get(b)!, oldToNew.get(c)!);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.SkinnedMesh(geo, opts.material);
  mesh.name = opts.name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(skeleton, adapted.bodyMesh.bindMatrix);

  // Optional 3D Skinned Ribbed Piping Trim along smoothed upper open edges (neckline & armholes on croppedTank!)
  if (opts.upperBorderTrimColor && boundaryEdges.length > 0) {
    const trimPos: number[] = [];
    const trimSkinIdx: number[] = [];
    const trimSkinWgt: number[] = [];
    const trimIndices: number[] = [];
    const rTube = 0.0036;
    const sides = 6;
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const nA = new THREE.Vector3();
    const nB = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const sideV = new THREE.Vector3();
    const upV = new THREE.Vector3();

    for (const [u, v] of boundaryEdges) {
      const nu = oldToNew.get(u);
      const nv = oldToNew.get(v);
      if (nu === undefined || nv === undefined) continue;
      const yu = positions[nu * 3 + 1];
      const yv = positions[nv * 3 + 1];
      // Skip bottom hem (already painted cleanly in texture) — trim neckline & armholes only!
      if (yu < opts.yMin + 0.025 && yv < opts.yMin + 0.025) continue;

      pA.set(positions[nu * 3], yu, positions[nu * 3 + 2]);
      pB.set(positions[nv * 3], yv, positions[nv * 3 + 2]);
      nA.set(morphedNormals[u * 3], morphedNormals[u * 3 + 1], morphedNormals[u * 3 + 2]).normalize();
      nB.set(morphedNormals[v * 3], morphedNormals[v * 3 + 1], morphedNormals[v * 3 + 2]).normalize();
      pA.addScaledVector(nA, 0.0012);
      pB.addScaledVector(nB, 0.0012);

      dir.subVectors(pB, pA);
      if (dir.lengthSq() < 1e-8) continue;
      dir.normalize();
      upV.copy(nA).add(nB).normalize();
      sideV.crossVectors(dir, upV).normalize();
      if (sideV.lengthSq() < 1e-6) continue;
      upV.crossVectors(sideV, dir).normalize();

      const baseV = trimPos.length / 3;
      const endpoints: Array<[THREE.Vector3, number]> = [[pA, u], [pB, v]];
      for (const [pt, origIdx] of endpoints) {
        for (let s = 0; s < sides; s++) {
          const ang = (s / sides) * Math.PI * 2;
          const ca = Math.cos(ang) * rTube;
          const sa = Math.sin(ang) * rTube * 0.72;
          trimPos.push(
            pt.x + sideV.x * ca + upV.x * sa,
            pt.y + sideV.y * ca + upV.y * sa,
            pt.z + sideV.z * ca + upV.z * sa
          );
          for (let k = 0; k < 4; k++) {
            trimSkinIdx.push(bodySkinIdx.getComponent(origIdx, k));
            trimSkinWgt.push(bodySkinWgt.getComponent(origIdx, k));
          }
        }
      }
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        const a0 = baseV + s;
        const b0 = baseV + sn;
        const a1 = baseV + sides + s;
        const b1 = baseV + sides + sn;
        trimIndices.push(a0, a1, b1, a0, b1, b0);
      }
    }

    if (trimIndices.length > 0) {
      const trimGeo = new THREE.BufferGeometry();
      trimGeo.setAttribute('position', new THREE.Float32BufferAttribute(trimPos, 3));
      trimGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(trimSkinIdx, 4));
      trimGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(trimSkinWgt, 4));
      trimGeo.setIndex(trimIndices);
      trimGeo.computeVertexNormals();
      const trimMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(opts.upperBorderTrimColor),
        roughness: 0.76,
        metalness: 0.0,
      });
      const trimMesh = new THREE.SkinnedMesh(trimGeo, trimMat);
      trimMesh.name = `${opts.name}_Trim`;
      trimMesh.frustumCulled = false;
      trimMesh.bind(skeleton, adapted.bodyMesh.bindMatrix);
      mesh.add(trimMesh);
      if (disposables) disposables.push(trimGeo, trimMat);
    }
  }

  return mesh;
}

/**
 * Builds sculpted Low-Top Sneakers with rounded white toe cap, thick rubber outsole,
 * crimson inner ankle collar & tongue trim (Eliana signature), and 3D crossed shoelaces!
 */
function buildSculptedSneaker(
  fb: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  footBoneWorld: THREE.Vector3,
  mainHex: string,
  accentHex: string,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const grp = new THREE.Group();
  const w = Math.max(0.076, (fb.maxX - fb.minX) * 1.18);
  const h = Math.max(0.072, (fb.maxY - fb.minY) * 1.00);
  const len = Math.max(0.215, (fb.maxZ - fb.minZ) * 1.16);
  const cx = (fb.minX + fb.maxX) * 0.5 - footBoneWorld.x;
  const cy = fb.minY - footBoneWorld.y;
  const cz = (fb.minZ + fb.maxZ) * 0.5 - footBoneWorld.z + 0.002;

  const mainMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(mainHex),
    roughness: 0.44,
    metalness: 0.02,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(mainHex).lerp(new THREE.Color('#dad6d0'), 0.18),
    roughness: 0.62,
    metalness: 0.0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.52,
    metalness: 0.04,
  });
  const laceMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fbfaf8'),
    roughness: 0.55,
  });
  disposables.push(mainMat, soleMat, accentMat, laceMat);

  // Sculpted sneaker footprint shape (rounded toe front + slightly narrower heel)
  const makeFootShape = (sx: number, sz: number): THREE.Shape => {
    const sh = new THREE.Shape();
    const hw = sx * 0.5;
    const hl = sz * 0.5;
    sh.moveTo(0, -hl);
    sh.bezierCurveTo(hw * 0.88, -hl, hw * 0.96, -hl * 0.35, hw * 1.02, hl * 0.25);
    sh.bezierCurveTo(hw * 1.04, hl * 0.78, hw * 0.62, hl, 0, hl);
    sh.bezierCurveTo(-hw * 0.62, hl, -hw * 1.04, hl * 0.78, -hw * 1.02, hl * 0.25);
    sh.bezierCurveTo(-hw * 0.96, -hl * 0.35, -hw * 0.88, -hl, 0, -hl);
    return sh;
  };

  // 1. Thick Vulcanized Rubber Outsole
  const soleShape = makeFootShape(w * 1.04, len * 1.03);
  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 3,
  });
  soleGeo.rotateX(Math.PI * 0.5);
  const soleMesh = new THREE.Mesh(soleGeo, soleMat);
  soleMesh.position.set(cx, cy + 0.020, cz);
  soleMesh.castShadow = true;
  soleMesh.receiveShadow = true;
  grp.add(soleMesh);
  disposables.push(soleGeo);

  // 2. Sculpted Upper Shoe Body (rounded canvas/leather upper)
  const upperShape = makeFootShape(w * 0.96, len * 0.96);
  const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
    depth: h * 0.56,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.007,
    bevelSegments: 4,
  });
  upperGeo.rotateX(Math.PI * 0.5);
  // Gently slope toe front downward for realistic sneaker profile!
  const uPos = upperGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < uPos.count; i++) {
    const uy = uPos.getY(i);
    const uz = uPos.getZ(i);
    const toeT = smoothstep(-len * 0.1, len * 0.48, uz);
    if (uy > -h * 0.25) {
      uPos.setY(i, uy - toeT * h * 0.34);
    }
  }
  upperGeo.computeVertexNormals();
  const upperMesh = new THREE.Mesh(upperGeo, mainMat);
  upperMesh.position.set(cx, cy + h * 0.72, cz);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  grp.add(upperMesh);
  disposables.push(upperGeo);

  // 3. Distinctive Crimson-Red Inner Collar & Tongue Trim (peeks cleanly around ankle!)
  const collarGeo = new THREE.TorusGeometry(w * 0.39, 0.010, 12, 24);
  collarGeo.rotateX(Math.PI * 0.5);
  collarGeo.scale(0.95, 1.0, 1.18);
  const collarMesh = new THREE.Mesh(collarGeo, accentMat);
  collarMesh.position.set(cx, cy + h * 0.84, cz - len * 0.18);
  grp.add(collarMesh);
  disposables.push(collarGeo);

  // Padded white tongue with crimson top trim
  const tongueGeo = new THREE.BoxGeometry(w * 0.44, h * 0.42, 0.014);
  const tongueMesh = new THREE.Mesh(tongueGeo, mainMat);
  tongueMesh.position.set(cx, cy + h * 0.78, cz + len * 0.04);
  tongueMesh.rotation.x = -0.35;
  grp.add(tongueMesh);
  const tongueTrimGeo = new THREE.BoxGeometry(w * 0.45, 0.011, 0.016);
  const tongueTrim = new THREE.Mesh(tongueTrimGeo, accentMat);
  tongueTrim.position.set(cx, cy + h * 0.96, cz - len * 0.01);
  tongueTrim.rotation.x = -0.35;
  grp.add(tongueTrim);
  disposables.push(tongueGeo, tongueTrimGeo);

  // 4. Crisp 3D Crossed Shoelaces across instep
  const laceGeo = new THREE.CylinderGeometry(0.0022, 0.0022, w * 0.50, 8);
  disposables.push(laceGeo);
  for (let i = 0; i < 4; i++) {
    const zLace = cz + len * (0.04 + i * 0.068);
    const yLace = cy + h * (0.76 - i * 0.062);
    for (const dir of [-1, 1]) {
      const lace = new THREE.Mesh(laceGeo, laceMat);
      lace.position.set(cx, yLace, zLace);
      lace.rotation.z = Math.PI * 0.5;
      lace.rotation.y = dir * 0.34;
      lace.rotation.x = 0.22;
      grp.add(lace);
    }
  }

  return grp;
}

/**
 * Builds Eliana's Ornate Royal Gold & Crimson Ruby Crown seated naturally on the crown of the head.
 */
function buildRoyalCrown(
  headBounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  headBoneWorld: THREE.Vector3,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'RoyalGoldCrown';
  const headW = headBounds.maxX - headBounds.minX;
  const baseR = headW * 0.31;
  const cx = 0;
  const cy = headBounds.maxY - headBoneWorld.y + 0.002;
  const cz = (headBounds.minZ + headBounds.maxZ) * 0.5 - headBoneWorld.z + 0.016;
  grp.position.set(cx, cy, cz);
  grp.rotation.x = 0.14; // Tilted slightly forward like a princess tiara-crown!

  const goldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e2b144'),
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.15,
  });
  const rubyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c81422'),
    emissive: new THREE.Color('#42040a'),
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  disposables.push(goldMat, rubyMat);

  // Curved sculpted gold circlet band (sits cleanly over front-top crown)
  const bandGeo = new THREE.CylinderGeometry(baseR * 1.02, baseR * 0.94, 0.018, 28, 1, true);
  const bandMat = goldMat.clone();
  bandMat.side = THREE.DoubleSide;
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.position.y = 0.008;
  bandMesh.castShadow = true;
  grp.add(bandMesh);
  disposables.push(bandGeo, bandMat);

  // Lower beaded gold rim
  const rimGeo = new THREE.TorusGeometry(baseR * 0.96, 0.0038, 10, 32);
  rimGeo.rotateX(Math.PI * 0.5);
  const rimMesh = new THREE.Mesh(rimGeo, goldMat);
  grp.add(rimMesh);
  disposables.push(rimGeo);

  // 5 Sculpted Royal Gothic/Fleur-de-Lis Arches around front & sides
  const archSpecs = [
    { ang: 0, height: 0.048, width: 0.022, hasGem: true, gemScale: 1.0 },
    { ang: 0.62, height: 0.036, width: 0.017, hasGem: true, gemScale: 0.52 },
    { ang: -0.62, height: 0.036, width: 0.017, hasGem: true, gemScale: 0.52 },
    { ang: 1.24, height: 0.028, width: 0.014, hasGem: false, gemScale: 0 },
    { ang: -1.24, height: 0.028, width: 0.014, hasGem: false, gemScale: 0 },
  ];

  const pearlGeo = new THREE.SphereGeometry(0.0046, 12, 10);
  const gemGeo = new THREE.OctahedronGeometry(0.0115, 2);
  gemGeo.scale(0.84, 1.18, 0.52);
  disposables.push(pearlGeo, gemGeo);

  for (const spec of archSpecs) {
    const holder = new THREE.Group();
    holder.rotation.y = spec.ang;

    // Ornate curved crest silhouette
    const sh = new THREE.Shape();
    sh.moveTo(-spec.width, 0);
    sh.quadraticCurveTo(-spec.width * 0.85, spec.height * 0.65, 0, spec.height);
    sh.quadraticCurveTo(spec.width * 0.85, spec.height * 0.65, spec.width, 0);
    sh.closePath();
    const crestGeo = new THREE.ExtrudeGeometry(sh, {
      depth: 0.0048,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0016,
      bevelSegments: 2,
    });
    const crest = new THREE.Mesh(crestGeo, goldMat);
    crest.position.set(0, 0.010, baseR * 0.96);
    crest.castShadow = true;
    holder.add(crest);
    disposables.push(crestGeo);

    // Golden pearl finial atop each arch
    const pearl = new THREE.Mesh(pearlGeo, goldMat);
    pearl.position.set(0, 0.012 + spec.height, baseR * 0.985);
    holder.add(pearl);

    if (spec.hasGem) {
      const gem = new THREE.Mesh(gemGeo, rubyMat);
      gem.scale.setScalar(spec.gemScale);
      gem.position.set(0, 0.012 + spec.height * 0.44, baseR * 1.03);
      holder.add(gem);
    }

    grp.add(holder);
  }

  return grp;
}

/**
 * Helper: Builds a sculpted tapered hair ribbon/sheet along a 3D Catmull-Rom curve with smooth UVs
 * so our procedural anisotropic hair strand texture maps along the hair flow!
 */
function buildHairStrandSheet(
  pts: THREE.Vector3[],
  widths: number[],
  thickness: number,
  material: THREE.Material,
  segs = 22
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts);
  const crossSegs = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    // Side vector perpendicular to tangent and roughly facing +Z
    const refDir = Math.abs(tangent.z) < 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(tangent, refDir).normalize();
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();

    // Interpolate width along widths array
    const wf = t * (widths.length - 1);
    const w0 = Math.floor(wf);
    const w1 = Math.min(widths.length - 1, w0 + 1);
    const halfW = widths[w0] + (widths[w1] - widths[w0]) * (wf - w0);
    const halfT = thickness * (1 - t * 0.55);

    for (let j = 0; j < crossSegs; j++) {
      const a = (j / crossSegs) * Math.PI * 2;
      const sx = Math.cos(a) * halfW;
      const nz = Math.sin(a) * halfT;
      positions.push(
        c.x + side.x * sx + normal.x * nz,
        c.y + side.y * sx + normal.y * nz,
        c.z + side.z * sx + normal.z * nz
      );
      uvs.push(j / crossSegs, t);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const jn = (j + 1) % crossSegs;
      const a = i * crossSegs + j;
      const b = (i + 1) * crossSegs + j;
      const c = (i + 1) * crossSegs + jn;
      const d = i * crossSegs + jn;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds clean stylized visual reference hair tailored cleanly to the real headBounds:
 * - elianaLong: Fitted copper-auburn scalp cap, side-swept bangs, twin collarbone front tendrils,
 *   and flowing flared multi-layer back hair cape descending gracefully behind the torso!
 * - bob / shortAthletic / ponytail: Clean silhouettes for Male/Female presets.
 */
function buildStylizedHair(
  adapted: AdaptedBodyMeshData,
  dna: CharacterDNA,
  disposables: Array<{ dispose: () => void }>
): THREE.Object3D[] {
  const style = dna.wardrobe.hair;
  if (style === 'none') return [];

  const { landmarks, bones } = adapted;
  const hb = landmarks.headBounds;
  const headBone = bones.get('head')!;
  headBone.updateMatrixWorld(true);
  const hw = new THREE.Vector3();
  headBone.getWorldPosition(hw);

  const isAnimeStyle = dna.style === 'anime';
  const hairTex = createFabricPBRTextures('hair', dna.wardrobe.hairColor, dna.wardrobe.hairHighlight, { animeStyle: isAnimeStyle });
  disposables.push(hairTex.map, hairTex.bumpMap);

  const hairMat = new THREE.MeshPhysicalMaterial({
    map: hairTex.map,
    bumpMap: hairTex.bumpMap,
    bumpScale: isAnimeStyle ? 0.0008 : 0.0018,
    roughness: isAnimeStyle ? 0.72 : style === 'animeBob' ? 0.62 : 0.56,
    metalness: 0.02,
    sheen: isAnimeStyle ? 0.08 : style === 'animeBob' ? 0.06 : 0.10,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(dna.wardrobe.hairHighlight),
    clearcoat: 0.02,
    clearcoatRoughness: 0.56,
    envMapIntensity: isAnimeStyle ? 0.08 : style === 'animeBob' ? 0.10 : 0.14,
    side: THREE.DoubleSide,
  });
  if (isAnimeStyle) {
    // Rich indigo-violet cel anime hair with signature pale-lavender curved crown halo (Front, Side & Back!)
    hairMat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 vHairLocalPos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vHairLocalPos = position;
          `
        );
      shader.fragmentShader =
        'varying vec3 vHairLocalPos;\n' +
        shader.fragmentShader.replace(
          '#include <tonemapping_fragment>',
          `
          vec3 hBase = diffuseColor.rgb;
          float hLum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float hCel = smoothstep(0.05, 0.22, hLum);
          vec3 hShad = hBase * vec3(0.64, 0.62, 0.78);
          vec3 hLit = hBase * vec3(1.16, 1.14, 1.24);
          // Signature anime ribbon halo highlight curving around upper crown (matches 3-view headsheet!)
          float haloY = smoothstep(0.068, 0.096, vHairLocalPos.y) * smoothstep(0.136, 0.106, vHairLocalPos.y);
          float haloWave = 0.55 + 0.45 * sin(vHairLocalPos.x * 64.0 + vHairLocalPos.z * 32.0);
          float haloBand = smoothstep(0.32, 0.72, haloY * haloWave);
          vec3 haloCol = vec3(0.54, 0.51, 0.76) * haloBand * 0.56;
          vec3 finalHair = mix(hShad, hLit, hCel) + haloCol;
          outgoingLight = mix(outgoingLight, finalHair, 0.78);
          #include <tonemapping_fragment>
          `
        );
    };
  }
  disposables.push(hairMat);

  const headW = hb.maxX - hb.minX;
  const headH = hb.maxY - hb.minY;
  const headD = hb.maxZ - hb.minZ;
  const cy = (hb.minY + hb.maxY) * 0.5 - hw.y;
  const cz = (hb.minZ + hb.maxZ) * 0.5 - hw.z;

  const hairGrp = new THREE.Group();
  hairGrp.name = `Hair_${style}`;

  // 1. Open Cranial Hair Dome (plush anime volume for animeBob; sleek fitted dome for Pixar/male)
  const phiMax = style === 'shortAthletic' ? Math.PI * 0.46 : style === 'animeBob' ? Math.PI * 0.53 : Math.PI * 0.50;
  const capRadius = headW * (style === 'animeBob' ? 0.565 : 0.535);
  const capGeo = new THREE.SphereGeometry(capRadius, 36, 20, 0, Math.PI * 2, 0, phiMax);
  const capScaleY =
    style === 'shortAthletic'
      ? (headH * 0.49) / capRadius
      : style === 'animeBob'
        ? (headH * 0.56) / capRadius
        : (headH * 0.535) / capRadius;
  capGeo.scale(
    style === 'shortAthletic' ? 1.01 : style === 'animeBob' ? 1.04 : 1.02,
    capScaleY,
    (headD * (style === 'animeBob' ? 0.555 : 0.525)) / capRadius
  );
  // Negative X rotation lifts front (+Z) edge cleanly behind bangs and lowers back (-Z) smoothly down to nape!
  capGeo.rotateX(style === 'shortAthletic' ? -0.34 : style === 'animeBob' ? -0.34 : -0.42);
  const cPos = capGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    let x = cPos.getX(i);
    let y = cPos.getY(i) + cy + headH * (style === 'shortAthletic' ? 0.068 : style === 'animeBob' ? 0.072 : 0.056);
    let z = cPos.getZ(i) + cz - (style === 'animeBob' ? 0.006 : 0.008);
    // Gently tuck front hairline border inward onto forehead skull surface so bangs emerge seamlessly
    if (z > cz + headD * 0.10 && y < cy + headH * 0.30) {
      const tuck = smoothstep(cy + headH * 0.30, cy + headH * 0.10, y);
      z -= tuck * 0.011;
    }
    if (z < cz && y < cy - headH * 0.10) {
      x *= 0.95;
    }
    cPos.setXYZ(i, x, y, z);
  }
  capGeo.computeVertexNormals();
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  hairGrp.add(capMesh);
  disposables.push(capGeo);

  const eyeY = landmarks.eyeL[1] - hw.y;
  const topY = hb.maxY - hw.y + (style === 'animeBob' ? 0.014 : 0);
  const frontZ = hb.maxZ - hw.z;

  if (style === 'shortAthletic') {
    const sweeps = [
      { x0: -0.024, x1: 0.036, z0: cz - 0.01, z1: frontZ * 0.84, w: 0.024 },
      { x0: -0.044, x1: 0.006, z0: cz - 0.01, z1: frontZ * 0.80, w: 0.022 },
      { x0: 0.008, x1: 0.050, z0: cz - 0.015, z1: frontZ * 0.74, w: 0.020 },
      { x0: -0.052, x1: -0.024, z0: cz - 0.015, z1: frontZ * 0.68, w: 0.018 },
    ];
    for (const sw of sweeps) {
      const m = buildHairStrandSheet(
        [
          new THREE.Vector3(sw.x0, topY - 0.012, sw.z0 - 0.020),
          new THREE.Vector3((sw.x0 + sw.x1) * 0.5, topY - 0.004, sw.z1 * 0.56),
          new THREE.Vector3(sw.x1, eyeY + 0.042, sw.z1 * 0.90),
        ],
        [sw.w * 0.72, sw.w * 0.95, sw.w * 0.28],
        0.009,
        hairMat,
        14
      );
      hairGrp.add(m);
      disposables.push(m.geometry);
    }
    headBone.add(hairGrp);
    return [hairGrp];
  }

  if (style === 'animeBob') {
    // === 3-VIEW SORA ANIME LAYERED INDIGO-PURPLE BOB (Matches Front + Side 90° visible ear + Back 180° feathered nape!) ===
    // 1. Overlapping Parted Sweeping Forehead Bangs (parted slightly right-of-center, framing both eyes wide open!)
    const soraBangs = [
      // Center-left signature tapered anime lock sweeping cleanly between eyes
      {
        pts: [
          new THREE.Vector3(0.014, topY - 0.004, cz + headD * 0.12),
          new THREE.Vector3(0.002, eyeY + 0.086, frontZ * 0.92),
          new THREE.Vector3(-0.012, eyeY + 0.046, frontZ * 1.07),
          new THREE.Vector3(-0.020, eyeY + 0.008, frontZ * 1.04),
        ],
        widths: [0.032, 0.036, 0.024, 0.0018],
      },
      // Left-brow fuller sweeping bang framing above left eye
      {
        pts: [
          new THREE.Vector3(0.002, topY - 0.005, cz + headD * 0.12),
          new THREE.Vector3(-0.026, eyeY + 0.082, frontZ * 0.90),
          new THREE.Vector3(-0.046, eyeY + 0.044, frontZ * 0.98),
          new THREE.Vector3(-0.056, eyeY + 0.012, frontZ * 0.88),
        ],
        widths: [0.032, 0.036, 0.025, 0.0022],
      },
      // Left outer temple drape curving smoothly into left cheek lock
      {
        pts: [
          new THREE.Vector3(-0.016, topY - 0.008, cz + headD * 0.10),
          new THREE.Vector3(-0.052, eyeY + 0.072, frontZ * 0.76),
          new THREE.Vector3(-0.076, eyeY + 0.028, frontZ * 0.68),
          new THREE.Vector3(-0.080, eyeY - 0.024, frontZ * 0.50),
        ],
        widths: [0.030, 0.034, 0.026, 0.0025],
      },
      // Center-right delicate parting wisp curving near inner right brow
      {
        pts: [
          new THREE.Vector3(0.018, topY - 0.004, cz + headD * 0.12),
          new THREE.Vector3(0.024, eyeY + 0.084, frontZ * 0.94),
          new THREE.Vector3(0.026, eyeY + 0.044, frontZ * 1.06),
          new THREE.Vector3(0.014, eyeY + 0.012, frontZ * 1.02),
        ],
        widths: [0.026, 0.028, 0.018, 0.0016],
      },
      // Right-brow parted sweep arching cleanly over right eye (keeps golden eye 100% open!)
      {
        pts: [
          new THREE.Vector3(0.024, topY - 0.005, cz + headD * 0.11),
          new THREE.Vector3(0.044, eyeY + 0.080, frontZ * 0.88),
          new THREE.Vector3(0.062, eyeY + 0.042, frontZ * 0.94),
          new THREE.Vector3(0.068, eyeY + 0.012, frontZ * 0.82),
        ],
        widths: [0.032, 0.035, 0.024, 0.0020],
      },
      // Right outer temple drape bridging seamlessly into right cheek lock
      {
        pts: [
          new THREE.Vector3(0.028, topY - 0.008, cz + headD * 0.10),
          new THREE.Vector3(0.058, eyeY + 0.070, frontZ * 0.74),
          new THREE.Vector3(0.078, eyeY + 0.026, frontZ * 0.66),
          new THREE.Vector3(0.080, eyeY - 0.024, frontZ * 0.50),
        ],
        widths: [0.030, 0.034, 0.026, 0.0025],
      },
    ];
    for (const bs of soraBangs) {
      const m = buildHairStrandSheet(bs.pts, bs.widths, 0.0056, hairMat, 18);
      hairGrp.add(m);
      disposables.push(m.geometry);
    }

    // 2. Plush Rounded Jaw-Framing Side Bob Locks (inward-curving below chin + visible ear clearance in Front & Side!)
    for (const side of [-1, 1]) {
      // Inner cheek-framing tapered sideburn lock curving forward in front of ear & tapering gently beneath chin
      const innerCheekLock = buildHairStrandSheet(
        [
          new THREE.Vector3(side * headW * 0.16, topY - 0.008, cz + headD * 0.06),
          new THREE.Vector3(side * headW * 0.49, eyeY + 0.044, cz + headD * 0.28),
          new THREE.Vector3(side * headW * 0.58, eyeY - 0.022, frontZ * 0.46),
          new THREE.Vector3(side * headW * 0.50, eyeY - 0.078, frontZ * 0.44),
          new THREE.Vector3(side * headW * 0.34, eyeY - 0.118, frontZ * 0.34),
        ],
        [0.010, 0.030, 0.028, 0.018, 0.0020],
        0.0085,
        hairMat,
        20
      );
      // Outer plush rounded bob wing flaring cleanly to give signature anime bob volume & curving inward at tips!
      const outerBobFlare = buildHairStrandSheet(
        [
          new THREE.Vector3(side * headW * 0.20, topY - 0.010, cz - headD * 0.04),
          new THREE.Vector3(side * headW * 0.56, eyeY + 0.028, cz - headD * 0.06),
          new THREE.Vector3(side * headW * 0.66, eyeY - 0.034, cz - headD * 0.04),
          new THREE.Vector3(side * headW * 0.58, eyeY - 0.092, cz + headD * 0.02),
          new THREE.Vector3(side * headW * 0.44, eyeY - 0.122, cz + headD * 0.06),
        ],
        [0.010, 0.038, 0.042, 0.026, 0.0025],
        0.0105,
        hairMat,
        20
      );
      // Secondary layered mid-back cheek curl behind ear (fills gap between ear and back bob smoothly!)
      const behindEarLayer = buildHairStrandSheet(
        [
          new THREE.Vector3(side * headW * 0.24, topY - 0.012, cz - headD * 0.12),
          new THREE.Vector3(side * headW * 0.54, eyeY + 0.018, cz - headD * 0.22),
          new THREE.Vector3(side * headW * 0.62, eyeY - 0.042, cz - headD * 0.20),
          new THREE.Vector3(side * headW * 0.46, eyeY - 0.106, cz - headD * 0.10),
        ],
        [0.010, 0.036, 0.036, 0.0026],
        0.010,
        hairMat,
        18
      );
      hairGrp.add(innerCheekLock, outerBobFlare, behindEarLayer);
      disposables.push(innerCheekLock.geometry, outerBobFlare.geometry, behindEarLayer.geometry);
    }

    // 3. Dense Plush Multi-Layer Back Bob tapering cleanly into crisp feathered anime nape tips (matches Back 180° & Side 90°!)
    const backCount = 21;
    for (let k = 0; k < backCount; k++) {
      const u = (k / (backCount - 1)) * 2 - 1; // -1..+1
      const absU = Math.abs(u);
      const ang = u * 1.38;
      const sx = Math.sin(ang) * headW * 0.56;
      const sz = cz - Math.cos(ang) * headD * 0.56;
      const tipJitter = k % 2 === 0 ? -0.014 : 0.007;
      const bottomY = cy - headH * (0.46 + (1 - absU * absU) * 0.10) + tipJitter;
      const outwardKick = absU > 0.68 ? (absU - 0.68) * 0.030 * Math.sign(u) : 0;

      const lock = buildHairStrandSheet(
        [
          new THREE.Vector3(sx * 0.18, topY - 0.006, cz - Math.cos(ang) * headD * 0.14),
          new THREE.Vector3(sx * 0.98, cy + headH * 0.18, sz * 0.98),
          new THREE.Vector3(sx * 1.08, cy - headH * 0.16, sz * 1.06),
          new THREE.Vector3(sx * 0.78 + outwardKick, bottomY, sz * 0.84),
        ],
        [0.010, 0.038, 0.036, 0.0022],
        0.010,
        hairMat,
        18
      );
      hairGrp.add(lock);
      disposables.push(lock.geometry);
    }

    // Subtle crisp dark-indigo anime silhouette outline on outer hair volume
    if (isAnimeStyle) {
      const hairOutlineMat = new THREE.MeshLambertMaterial({
        color: new THREE.Color('#000000'),
        emissive: new THREE.Color('#1f1c36'),
        emissiveIntensity: 1.0,
        side: THREE.BackSide,
      });
      hairOutlineMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          transformed += normalize(objectNormal) * 0.0014;
          `
        );
      };
      disposables.push(hairOutlineMat);
      const outlineClones: THREE.Mesh[] = [];
      for (const ch of hairGrp.children) {
        if ((ch as THREE.Mesh).isMesh) {
          const m = ch as THREE.Mesh;
          const om = new THREE.Mesh(m.geometry, hairOutlineMat);
          om.position.copy(m.position);
          om.rotation.copy(m.rotation);
          om.scale.copy(m.scale);
          outlineClones.push(om);
        }
      }
      for (const om of outlineClones) hairGrp.add(om);
    }

    headBone.add(hairGrp);
    return [hairGrp];
  }

  // 2. Seamless Side-Swept Pixar Bangs rooted cleanly INSIDE the upper crown (zero seam step!)
  const bangSpecs = [
    // Right-sweeping main bang curving softly above right eyebrow
    {
      pts: [
        new THREE.Vector3(-0.014, topY - 0.008, cz + headD * 0.14),
        new THREE.Vector3(0.014, eyeY + 0.062, frontZ * 0.86),
        new THREE.Vector3(0.042, eyeY + 0.042, frontZ * 0.92),
        new THREE.Vector3(0.066, eyeY + 0.020, frontZ * 0.72),
      ],
      widths: [0.024, 0.032, 0.020, 0.004],
    },
    // Delicate central wispy bang framing right brow
    {
      pts: [
        new THREE.Vector3(-0.010, topY - 0.010, cz + headD * 0.16),
        new THREE.Vector3(0.004, eyeY + 0.056, frontZ * 0.90),
        new THREE.Vector3(0.016, eyeY + 0.032, frontZ * 0.95),
      ],
      widths: [0.016, 0.017, 0.0025],
    },
    // Soft left-parted bang framing left brow
    {
      pts: [
        new THREE.Vector3(-0.018, topY - 0.010, cz + headD * 0.16),
        new THREE.Vector3(-0.034, eyeY + 0.052, frontZ * 0.88),
        new THREE.Vector3(-0.052, eyeY + 0.032, frontZ * 0.84),
      ],
      widths: [0.020, 0.022, 0.0035],
    },
    // Left-side temple framing sweep
    {
      pts: [
        new THREE.Vector3(-0.024, topY - 0.010, cz + headD * 0.12),
        new THREE.Vector3(-0.052, eyeY + 0.046, frontZ * 0.76),
        new THREE.Vector3(-0.070, eyeY + 0.020, frontZ * 0.60),
        new THREE.Vector3(-0.076, eyeY - 0.012, cz + headD * 0.22),
      ],
      widths: [0.022, 0.026, 0.018, 0.004],
    },
    // Right-side temple framing sweep
    {
      pts: [
        new THREE.Vector3(0.018, topY - 0.012, cz + headD * 0.12),
        new THREE.Vector3(0.054, eyeY + 0.044, frontZ * 0.74),
        new THREE.Vector3(0.070, eyeY + 0.018, frontZ * 0.60),
        new THREE.Vector3(0.076, eyeY - 0.012, cz + headD * 0.22),
      ],
      widths: [0.022, 0.024, 0.016, 0.004],
    },
  ];
  for (const bs of bangSpecs) {
    const m = buildHairStrandSheet(bs.pts, bs.widths, 0.0048, hairMat, 18);
    hairGrp.add(m);
    disposables.push(m.geometry);
  }

  // 3. Twin slender front collarbone tendrils rooted cleanly inside temples (zero cut corners!)
  const tendrilLen = style === 'elianaLong' ? 0.34 : style === 'bob' ? 0.16 : 0.14;
  for (const side of [-1, 1]) {
    const m = buildHairStrandSheet(
      [
        new THREE.Vector3(side * headW * 0.38, topY - 0.042, cz + 0.010),
        new THREE.Vector3(side * headW * 0.54, eyeY - 0.018, cz + headD * 0.22),
        new THREE.Vector3(side * headW * 0.52, eyeY - tendrilLen * 0.45, frontZ * 0.56),
        new THREE.Vector3(side * headW * 0.42, eyeY - tendrilLen * 0.82, frontZ * 0.66),
        new THREE.Vector3(side * headW * 0.34, eyeY - tendrilLen, frontZ * 0.60),
      ],
      [0.014, 0.020, 0.016, 0.012, 0.002],
      0.007,
      hairMat,
      22
    );
    hairGrp.add(m);
    disposables.push(m.geometry);
  }

  if (style === 'bob') {
    for (let k = -4; k <= 4; k++) {
      const ang = (k / 4) * 1.45;
      const sx = Math.sin(ang) * headW * 0.52;
      const sz = cz - Math.cos(ang) * headD * 0.50;
      const m = buildHairStrandSheet(
        [
          new THREE.Vector3(sx * 0.52, topY - 0.035, sz * 0.68),
          new THREE.Vector3(sx * 1.02, cy, sz * 1.04),
          new THREE.Vector3(sx * 0.92, cy - headH * 0.56, sz * 0.96),
        ],
        [0.032, 0.042, 0.014],
        0.013,
        hairMat,
        16
      );
      hairGrp.add(m);
      disposables.push(m.geometry);
    }
    headBone.add(hairGrp);
    return [hairGrp];
  }

  if (style === 'ponytail') {
    const m = buildHairStrandSheet(
      [
        new THREE.Vector3(0, topY - 0.04, cz - headD * 0.46),
        new THREE.Vector3(0, topY - 0.02, cz - headD * 0.76),
        new THREE.Vector3(0, cy - 0.14, cz - headD * 0.94),
        new THREE.Vector3(0, cy - 0.34, cz - headD * 0.80),
      ],
      [0.022, 0.042, 0.036, 0.008],
      0.022,
      hairMat,
      20
    );
    hairGrp.add(m);
    disposables.push(m.geometry);
    headBone.add(hairGrp);
    return [hairGrp];
  }

  // === ELIANA LONG COHESIVE FLOWING BACK HAIR CAPE (roots smoothly inside skull, zero blocky corners!) ===
  headBone.add(hairGrp);

  const chestBone = bones.get('chest')!;
  chestBone.updateMatrixWorld(true);
  const cw = new THREE.Vector3();
  chestBone.getWorldPosition(cw);

  const backCapeGrp = new THREE.Group();
  backCapeGrp.name = 'HairBackCape_elianaLong';
  const topBackY = hb.maxY - cw.y - 0.055;
  const neckBackY = landmarks.neckBaseY - cw.y;
  const waistBackY = landmarks.waistY - cw.y;
  const hipBackY = landmarks.pelvisY - cw.y - 0.06;

  // 13 wide, overlapping layered hair sheets rooted cleanly inside the back of the scalp!
  const lockCount = 13;
  for (let i = 0; i < lockCount; i++) {
    const u = (i / (lockCount - 1)) * 2 - 1; // -1..+1
    const absU = Math.abs(u);
    // Root smoothly INSIDE the round scalp curvature (no sticking-out square corners!)
    const topX = u * headW * 0.36;
    const topYLocal = topBackY - absU * absU * 0.048;
    const topZLocal = -0.022 - (1 - absU * absU) * 0.048;

    const midX = u * (0.090 + absU * 0.045);
    const flareX = u * (0.128 + absU * 0.082);
    const zBack = -0.056 - (1 - absU * 0.50) * 0.042;
    const endY = hipBackY + absU * absU * 0.115;

    const lock = buildHairStrandSheet(
      [
        new THREE.Vector3(topX, topYLocal, topZLocal),
        new THREE.Vector3(midX, neckBackY, zBack * 0.94),
        new THREE.Vector3(flareX * 0.98, waistBackY, zBack * 1.14),
        new THREE.Vector3(flareX * 0.90, (waistBackY + endY) * 0.54, zBack * 1.10),
        new THREE.Vector3(flareX * 0.64, endY, zBack * 0.94),
      ],
      [0.036, 0.052, 0.060, 0.042, 0.008],
      0.014,
      hairMat,
      24
    );
    backCapeGrp.add(lock);
    disposables.push(lock.geometry);
  }
  chestBone.add(backCapeGrp);

  return [hairGrp, backCapeGrp];
}

export interface BuiltWardrobeResult {
  meshes: THREE.Object3D[];
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Builds the complete Auto-Adapting Wardrobe (Top + Bottom + Shoes + Crown + Hair)
 * directly from the adapted character's sculpted surface and skeleton!
 */
export function buildFittedWardrobe(
  adapted: AdaptedBodyMeshData,
  dna: CharacterDNA
): BuiltWardrobeResult {
  const meshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const { landmarks, bones } = adapted;
  const w = dna.wardrobe;

  const isAnime = dna.style === 'anime';

  const applyAnimeCelGarment = (mat: THREE.MeshPhysicalMaterial, shadowTint: [number, number, number]) => {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `
        vec3 gBase = diffuseColor.rgb;
        float gLum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
        float gCel = smoothstep(0.08, 0.34, gLum);
        vec3 gShad = gBase * vec3(${shadowTint[0].toFixed(2)}, ${shadowTint[1].toFixed(2)}, ${shadowTint[2].toFixed(2)});
        vec3 gLit = gBase * 1.12;
        outgoingLight = mix(outgoingLight, mix(gShad, gLit, gCel), 0.72);
        #include <tonemapping_fragment>
        `
      );
    };
  };

  const pushGarmentOutline = (srcMesh: THREE.SkinnedMesh, hexColor: string, thickness = 0.0020) => {
    if (!isAnime) return;
    const oMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color('#000000'),
      emissive: new THREE.Color(hexColor),
      emissiveIntensity: 1.0,
      side: THREE.BackSide,
    });
    oMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        transformed += normalize(objectNormal) * ${thickness.toFixed(4)};
        `
      );
    };
    const oMesh = new THREE.SkinnedMesh(srcMesh.geometry, oMat);
    oMesh.name = `${srcMesh.name}_Outline`;
    oMesh.frustumCulled = false;
    oMesh.bind(adapted.skeleton, adapted.bodyMesh.bindMatrix);
    meshes.push(oMesh);
    disposables.push(oMat);
  };

  // 1. TOP GARMENT (Surface-Extracted & 1:1 Skinned!)
  if (w.top !== 'none') {
    const texKind = w.top === 'tubeTop' ? 'tubeTop' : w.top === 'croppedTank' ? 'croppedTank' : 'cotton';
    const topTex = createFabricPBRTextures(texKind, w.topColor, undefined, {
      trimWhite: Boolean(w.topTrimWhite),
      animeStyle: isAnime,
    });
    disposables.push(topTex.map, topTex.bumpMap);
    const topMat = new THREE.MeshPhysicalMaterial({
      map: topTex.map,
      bumpMap: topTex.bumpMap,
      bumpScale: isAnime ? 0.0005 : 0.0018,
      roughness: isAnime ? 0.88 : w.top === 'jacket' ? 0.72 : 0.80,
      metalness: 0.0,
      sheen: isAnime ? 0.05 : 0.18,
      sheenRoughness: 0.86,
      envMapIntensity: isAnime ? 0.08 : 0.22,
      side: THREE.DoubleSide,
    });
    if (isAnime) applyAnimeCelGarment(topMat, [0.60, 0.68, 0.84]);
    disposables.push(topMat);

    const hemY = landmarks.pelvisY + (landmarks.waistY - landmarks.pelvisY) * 0.46;
    if (w.top === 'tubeTop') {
      const topY = landmarks.bustY + (landmarks.shoulderY - landmarks.bustY) * 0.44;
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_TubeTop',
        yMin: hemY,
        yMax: topY,
        offsetM: 0.0046,
        includeArms: false,
        snapTopY: topY,
        snapBottomY: hemY,
        material: topMat,
      }, disposables);
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#2c2938', 0.0018);
      disposables.push(mesh.geometry);
    } else if (w.top === 'croppedTank') {
      // Athletic cropped tank top with smooth armholes, high rounded U-neck, exposed midriff above shorts!
      const cropHemY = landmarks.waistY + (landmarks.bustY - landmarks.waistY) * 0.10;
      const strapTopY = landmarks.neckBaseY + 0.004;
      const chestFrontNeckY = landmarks.bustY + (landmarks.shoulderY - landmarks.bustY) * 0.74;
      const backNeckY = landmarks.shoulderY + (landmarks.neckBaseY - landmarks.shoulderY) * 0.34;
      const shHalfX = Math.abs(landmarks.shoulderL[0]);

      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_CroppedTank',
        yMin: cropHemY,
        yMax: strapTopY,
        offsetM: 0.0046,
        includeArms: false,
        snapBottomY: cropHemY,
        upperBorderTrimColor: w.topTrimWhite ? '#f4f6fa' : undefined,
        customFilter: (x, y, z, vi) => {
          const ax = Math.abs(x);
          // Strict arm exclusion keeps the armhole cleanly inside the torso (ZERO armpit spikes when arms raise in V-pose!)
          if (adapted.base.rig.armWeight[vi] > 0.09) return false;
          const armholeStart = landmarks.bustY + (landmarks.shoulderY - landmarks.bustY) * 0.32;
          if (y > armholeStart) {
            const tUp = clamp((y - armholeStart) / Math.max(0.02, strapTopY - armholeStart), 0, 1);
            if (z > -0.015) {
              if (y > chestFrontNeckY) {
                const uT = clamp((y - chestFrontNeckY) / Math.max(0.015, strapTopY - chestFrontNeckY), 0, 1);
                const neckHalfW = 0.060 * Math.sqrt(uT);
                if (ax < neckHalfW) return false;
              }
            } else {
              if (y > backNeckY) {
                const uBack = clamp((y - backNeckY) / Math.max(0.015, strapTopY - backNeckY), 0, 1);
                const backNeckHalfW = 0.056 * Math.sqrt(uBack);
                if (ax < backNeckHalfW) return false;
              }
            }
            const maxStrapOuter = shHalfX * (0.86 - tUp * 0.22);
            if (ax > maxStrapOuter) return false;
          }
          return true;
        },
        material: topMat,
      }, disposables);
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#142654', 0.0019);
      disposables.push(mesh.geometry);
    } else if (w.top === 'tshirt') {
      const topY = landmarks.neckBaseY - 0.016;
      const upperArmLen = Math.hypot(
        landmarks.elbowL[0] - landmarks.shoulderL[0],
        landmarks.elbowL[1] - landmarks.shoulderL[1],
        landmarks.elbowL[2] - landmarks.shoulderL[2]
      );
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_TShirt',
        yMin: hemY,
        yMax: topY,
        offsetM: 0.0056,
        includeArms: true,
        maxArmLen: upperArmLen * 0.56,
        snapTopY: topY,
        snapBottomY: hemY,
        material: topMat,
      });
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#1e2438', 0.0019);
      disposables.push(mesh.geometry);
    } else if (w.top === 'jacket') {
      const topY = landmarks.neckBaseY - 0.010;
      const fullArmLen = Math.hypot(
        landmarks.wristL[0] - landmarks.shoulderL[0],
        landmarks.wristL[1] - landmarks.shoulderL[1],
        landmarks.wristL[2] - landmarks.shoulderL[2]
      );
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_Jacket',
        yMin: hemY - 0.012,
        yMax: topY,
        offsetM: 0.0095,
        includeArms: true,
        maxArmLen: fullArmLen * 0.96,
        openFrontWidth: 0.026,
        snapTopY: topY,
        snapBottomY: hemY - 0.012,
        material: topMat,
      });
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#1c2030', 0.0020);
      disposables.push(mesh.geometry);
    }
  }

  // 2. BOTTOM GARMENT (Surface-Extracted & 1:1 Skinned!)
  if (w.bottom !== 'none') {
    const texKind = w.bottom === 'denimShorts' ? 'denimShorts' : 'cotton';
    const botTex = createFabricPBRTextures(texKind, w.bottomColor, undefined, { animeStyle: isAnime });
    disposables.push(botTex.map, botTex.bumpMap);
    const botMat = new THREE.MeshPhysicalMaterial({
      map: botTex.map,
      bumpMap: botTex.bumpMap,
      bumpScale: isAnime ? 0.0010 : 0.0022,
      roughness: isAnime ? 0.90 : w.bottom === 'denimShorts' ? 0.84 : 0.78,
      metalness: 0.0,
      sheen: isAnime ? 0.05 : 0.16,
      sheenRoughness: 0.88,
      envMapIntensity: isAnime ? 0.10 : 0.22,
      side: THREE.DoubleSide,
    });
    if (isAnime) applyAnimeCelGarment(botMat, [0.68, 0.72, 0.80]);
    disposables.push(botMat);

    const waistTopY = landmarks.pelvisY + (landmarks.waistY - landmarks.pelvisY) * 0.48;
    if (w.bottom === 'denimShorts') {
      const shortsHemY = landmarks.pelvisY - (landmarks.pelvisY - landmarks.kneeL[1]) * 0.34;
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_DenimShorts',
        yMin: shortsHemY,
        yMax: waistTopY,
        offsetM: 0.0072,
        includeArms: false,
        snapTopY: waistTopY,
        snapBottomY: shortsHemY,
        cuffHeight: 0.032,
        cuffOutset: 0.0045,
        material: botMat,
      });
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#162232', 0.0020);
      disposables.push(mesh.geometry);
    } else if (w.bottom === 'joggers') {
      const joggerHemY = landmarks.ankleL[1] + 0.015;
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_Joggers',
        yMin: joggerHemY,
        yMax: waistTopY,
        offsetM: 0.0092,
        includeArms: false,
        snapTopY: waistTopY,
        snapBottomY: joggerHemY,
        material: botMat,
      });
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#1a202c', 0.0020);
      disposables.push(mesh.geometry);
    } else if (w.bottom === 'skirt') {
      const skirtHemY = landmarks.pelvisY - (landmarks.pelvisY - landmarks.kneeL[1]) * 0.62;
      const mesh = extractConformalGarmentMesh(adapted, {
        name: 'Garment_Skirt',
        yMin: skirtHemY,
        yMax: waistTopY,
        offsetM: 0.0080,
        includeArms: false,
        snapTopY: waistTopY,
        snapBottomY: skirtHemY,
        flareBottom: 0.085,
        material: botMat,
      });
      meshes.push(mesh);
      pushGarmentOutline(mesh, '#1a202c', 0.0020);
      disposables.push(mesh.geometry);
    }
  }

  // 3. SCULPTED SNEAKERS (Attached to footL/footR bones — or barefoot showing sculpted toes!)
  if (w.shoes !== 'barefoot') {
    const footLBone = bones.get('footL')!;
    const footRBone = bones.get('footR')!;
    footLBone.updateMatrixWorld(true);
    footRBone.updateMatrixWorld(true);
    const fLw = new THREE.Vector3();
    const fRw = new THREE.Vector3();
    footLBone.getWorldPosition(fLw);
    footRBone.getWorldPosition(fRw);

    const shoeCol = w.shoes === 'darkSneakers' ? '#242830' : w.shoeColor;
    const shoeAcc = w.shoes === 'darkSneakers' ? '#e2e5ea' : w.shoeAccent;

    const shoeL = buildSculptedSneaker(landmarks.footBoundsL, fLw, shoeCol, shoeAcc, disposables);
    const shoeR = buildSculptedSneaker(landmarks.footBoundsR, fRw, shoeCol, shoeAcc, disposables);
    footLBone.add(shoeL);
    footRBone.add(shoeR);
    meshes.push(shoeL, shoeR);
  }

  // 4. ROYAL GOLD & RUBY CROWN (Attached to head bone!)
  if (w.accessory === 'royalCrown') {
    const headBone = bones.get('head')!;
    headBone.updateMatrixWorld(true);
    const hw = new THREE.Vector3();
    headBone.getWorldPosition(hw);
    const crown = buildRoyalCrown(landmarks.headBounds, hw, disposables);
    headBone.add(crown);
    meshes.push(crown);
  }

  // 5. STYLIZED HAIR (Basic clean visual reference with anisotropic strand texture!)
  const hairObjs = buildStylizedHair(adapted, dna, disposables);
  meshes.push(...hairObjs);

  return { meshes, disposables };
}
