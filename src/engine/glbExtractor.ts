import { bakeSmoothShell } from './meshEngine';
import type {
  FacePoly,
  MeshShell,
  PackedMaterialEntry,
  PackedMaterialGroup,
  PackedMeshJSON,
  PackedTextureEntry,
  TexturedMeshAsset,
  Vertex3D,
} from './types';

/**
 * Rich glTF 2.0 (.GLB) Binary Extractor & Self-Contained Textured JSON Serializer/Deserializer.
 *
 * Extracts full scene-graph node transforms, interleaved/normalized vertex attributes
 * (POSITION, TEXCOORD_0, COLOR_0), embedded PNG/JPEG/WebP textures as Base64 data URIs,
 * PBR materials (baseColorFactor, alphaMode, alphaCutoff, doubleSided, emissive, unlit),
 * and per-material primitive groups — while preserving smooth position-welded vertex normals
 * across UV seams so characters render identically in Three.js and round-trip cleanly via JSON.
 */

type Mat4 = Float64Array;

function mat4Identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    const c4 = col * 4;
    const b0 = b[c4];
    const b1 = b[c4 + 1];
    const b2 = b[c4 + 2];
    const b3 = b[c4 + 3];
    out[c4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4FromTRS(
  t: number[] | undefined,
  q: number[] | undefined,
  s: number[] | undefined
): Mat4 {
  const tx = t ? t[0] : 0;
  const ty = t ? t[1] : 0;
  const tz = t ? t[2] : 0;
  const qx = q ? q[0] : 0;
  const qy = q ? q[1] : 0;
  const qz = q ? q[2] : 0;
  const qw = q ? q[3] : 1;
  const sx = s ? s[0] : 1;
  const sy = s ? s[1] : 1;
  const sz = s ? s[2] : 1;

  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  const m = new Float64Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;

  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;

  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;

  m[12] = tx;
  m[13] = ty;
  m[14] = tz;
  m[15] = 1;
  return m;
}

function mat4Det3(m: Mat4): number {
  return (
    m[0] * (m[5] * m[10] - m[9] * m[6]) -
    m[4] * (m[1] * m[10] - m[9] * m[2]) +
    m[8] * (m[1] * m[6] - m[5] * m[2])
  );
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    let bin = '';
    for (let j = 0; j < sub.length; j++) {
      bin += String.fromCharCode(sub[j]);
    }
    parts.push(bin);
  }
  return btoa(parts.join(''));
}

function detectImageMime(bytes: Uint8Array, fallback = 'image/png'): string {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
  }
  return fallback;
}

function linearToSrgb01(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes?: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMesh {
  name?: string;
  primitives?: GltfPrimitive[];
}

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfMaterial {
  name?: string;
  doubleSided?: boolean;
  alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
  alphaCutoff?: number;
  emissiveFactor?: number[];
  emissiveTexture?: { index: number };
  extensions?: Record<string, unknown>;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: { index: number };
    roughnessFactor?: number;
    metallicFactor?: number;
  };
}

interface GltfTexture {
  source?: number;
  sampler?: number;
  extensions?: {
    EXT_texture_webp?: { source?: number };
  };
}

interface GltfSampler {
  magFilter?: number;
  minFilter?: number;
  wrapS?: number;
  wrapT?: number;
}

interface GltfImage {
  uri?: string;
  mimeType?: string;
  bufferView?: number;
}

interface GltfDoc {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  materials?: GltfMaterial[];
  textures?: GltfTexture[];
  samplers?: GltfSampler[];
  images?: GltfImage[];
}

function componentByteSize(componentType: number): number {
  switch (componentType) {
    case 5120:
    case 5121:
      return 1;
    case 5122:
    case 5123:
      return 2;
    case 5125:
    case 5126:
      return 4;
    default:
      return 4;
  }
}

function accessorNumComponents(type: string): number {
  switch (type) {
    case 'SCALAR':
      return 1;
    case 'VEC2':
      return 2;
    case 'VEC3':
      return 3;
    case 'VEC4':
      return 4;
    case 'MAT2':
      return 4;
    case 'MAT3':
      return 9;
    case 'MAT4':
      return 16;
    default:
      return 1;
  }
}

/**
 * Computes smooth position-welded vertex normals across UV-split seams without merging
 * the UV-split vertices themselves, keeping both smooth shading and crisp texture seams.
 */
function computePositionWeldedSmoothNormals(verts: Vertex3D[], faces: FacePoly[], eps = 0.05): Float32Array {
  const V = verts.length;
  const inv = 1 / eps;
  const keyToGroup = new Map<string, number>();
  const vertGroup = new Int32Array(V);
  let numGroups = 0;

  for (let i = 0; i < V; i++) {
    const vt = verts[i];
    const key = `${Math.round(vt.x * inv)}_${Math.round(vt.y * inv)}_${Math.round(vt.z * inv)}`;
    let g = keyToGroup.get(key);
    if (g === undefined) {
      g = numGroups++;
      keyToGroup.set(key, g);
    }
    vertGroup[i] = g;
  }

  const gnx = new Float32Array(numGroups);
  const gny = new Float32Array(numGroups);
  const gnz = new Float32Array(numGroups);

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length < 3) continue;
    const a = verts[fv[0]];
    const b = verts[fv[1]];
    const c = verts[fv[2]];
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    // Area-weighted normal accumulation (gives cleaner smooth normals on varied triangle sizes)
    for (let k = 0; k < fv.length; k++) {
      const g = vertGroup[fv[k]];
      gnx[g] += nx;
      gny[g] += ny;
      gnz[g] += nz;
    }
  }

  const out = new Float32Array(V * 3);
  for (let i = 0; i < V; i++) {
    const g = vertGroup[i];
    const x = gnx[g];
    const y = gny[g];
    const z = gnz[g];
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l;
    out[i * 3 + 1] = y / l;
    out[i * 3 + 2] = z / l;
  }
  return out;
}

export interface ImportNormalizationOptions {
  /** Always keep exact rest geometry without Studio V2 body morph deformation. */
  alwaysPreserveRest?: boolean;
  /** Fit arbitrary objects (cars, props, furniture, flat/wide meshes) cleanly inside studio bounds instead of normalizing strictly by Y height. */
  fitArbitraryBounds?: boolean;
}

function normalizeImportedRawMesh(
  rawVerts: Vertex3D[],
  options?: ImportNormalizationOptions
): void {
  if (!rawVerts.length) return;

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

  // Auto-detect Z-up vs Y-up only when clearly Z-up
  if (maxZ - minZ > (maxY - minY) * 1.45 && !options?.fitArbitraryBounds) {
    for (let i = 0; i < rawVerts.length; i++) {
      const v = rawVerts[i];
      const oy = v.y;
      const oz = v.z;
      v.y = oz;
      v.z = -oy;
    }
  }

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
  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  const spanZ = Math.max(1e-5, maxZ - minZ);

  let sc = 592 / spanY;
  if (options?.fitArbitraryBounds) {
    const maxHoriz = Math.max(spanX, spanZ);
    sc = Math.min(592 / spanY, 560 / maxHoriz);
  }

  for (let i = 0; i < rawVerts.length; i++) {
    const v = rawVerts[i];
    v.x = (v.x - cx) * sc;
    v.y = (v.y - minY) * sc - 412;
    v.z = (v.z - cz) * sc;
    v.sym = Math.abs(v.x) < 0.25;
  }
}

function readGltfAccessorAsFloat32(
  gltf: GltfDoc,
  getBufferViewBytes: (bvIdx: number) => { bytes: Uint8Array; byteOffset: number } | null,
  accIdx: number
): Float32Array {
  const acc = gltf.accessors?.[accIdx];
  if (!acc || acc.bufferView === undefined) return new Float32Array(0);
  const bv = gltf.bufferViews?.[acc.bufferView];
  const resolved = getBufferViewBytes(acc.bufferView);
  if (!bv || !resolved) return new Float32Array(0);

  const dv = new DataView(resolved.bytes.buffer, resolved.bytes.byteOffset, resolved.bytes.byteLength);
  const numComps = accessorNumComponents(acc.type);
  const elemSize = componentByteSize(acc.componentType);
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : numComps * elemSize;
  const baseOff = resolved.byteOffset + (acc.byteOffset || 0);
  const out = new Float32Array(acc.count * numComps);
  const norm = Boolean(acc.normalized);

  for (let i = 0; i < acc.count; i++) {
    const rowOff = baseOff + i * stride;
    for (let c = 0; c < numComps; c++) {
      const off = rowOff + c * elemSize;
      if (off + elemSize > dv.byteLength) continue;
      let val = 0;
      switch (acc.componentType) {
        case 5126:
          val = dv.getFloat32(off, true);
          break;
        case 5120:
          val = dv.getInt8(off);
          if (norm) val = Math.max(-1, val / 127);
          break;
        case 5121:
          val = dv.getUint8(off);
          if (norm) val /= 255;
          break;
        case 5122:
          val = dv.getInt16(off, true);
          if (norm) val = Math.max(-1, val / 32767);
          break;
        case 5123:
          val = dv.getUint16(off, true);
          if (norm) val /= 65535;
          break;
        case 5125:
          val = dv.getUint32(off, true);
          break;
      }
      out[i * numComps + c] = val;
    }
  }
  return out;
}

function readGltfIndicesAsUint32(
  gltf: GltfDoc,
  getBufferViewBytes: (bvIdx: number) => { bytes: Uint8Array; byteOffset: number } | null,
  accIdx: number
): Uint32Array {
  const acc = gltf.accessors?.[accIdx];
  if (!acc || acc.bufferView === undefined) return new Uint32Array(0);
  const bv = gltf.bufferViews?.[acc.bufferView];
  const resolved = getBufferViewBytes(acc.bufferView);
  if (!bv || !resolved) return new Uint32Array(0);

  const dv = new DataView(resolved.bytes.buffer, resolved.bytes.byteOffset, resolved.bytes.byteLength);
  const elemSize = componentByteSize(acc.componentType);
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : elemSize;
  const baseOff = resolved.byteOffset + (acc.byteOffset || 0);
  const out = new Uint32Array(acc.count);

  for (let i = 0; i < acc.count; i++) {
    const off = baseOff + i * stride;
    if (off + elemSize > dv.byteLength) continue;
    if (acc.componentType === 5123) out[i] = dv.getUint16(off, true);
    else if (acc.componentType === 5125) out[i] = dv.getUint32(off, true);
    else if (acc.componentType === 5121) out[i] = dv.getUint8(off);
    else out[i] = Math.round(dv.getFloat32(off, true));
  }
  return out;
}

function parseGltfDocToShell(
  gltf: GltfDoc,
  getBufferViewBytes: (bvIdx: number) => { bytes: Uint8Array; byteOffset: number } | null,
  sourceFile: string,
  options?: ImportNormalizationOptions
): MeshShell {
  // 1. Extract embedded textures (Base64 data URIs + sampler settings)
  const textures: PackedTextureEntry[] = [];
  const gltfTexToPacked = new Map<number, number>();
  const gltfTextures = gltf.textures || [];
  const gltfImages = gltf.images || [];
  const gltfSamplers = gltf.samplers || [];

  for (let ti = 0; ti < gltfTextures.length; ti++) {
    const tex = gltfTextures[ti];
    const imgIdx =
      tex.source !== undefined ? tex.source : tex.extensions?.EXT_texture_webp?.source;
    if (imgIdx === undefined) continue;
    const img = gltfImages[imgIdx];
    if (!img) continue;

    let dataUri = '';
    let mimeType = img.mimeType || 'image/png';

    if (img.bufferView !== undefined) {
      const bv = gltf.bufferViews?.[img.bufferView];
      const resolved = getBufferViewBytes(img.bufferView);
      if (!bv || !resolved) continue;
      const bytes = resolved.bytes.subarray(
        resolved.byteOffset,
        resolved.byteOffset + bv.byteLength
      );
      mimeType = img.mimeType || detectImageMime(bytes, 'image/png');
      dataUri = `data:${mimeType};base64,${uint8ToBase64(bytes)}`;
    } else if (img.uri && img.uri.startsWith('data:')) {
      dataUri = img.uri;
      const m = /^data:([^;,]+)/i.exec(img.uri);
      if (m) mimeType = m[1];
    }

    if (!dataUri) continue;
    const sampler = tex.sampler !== undefined ? gltfSamplers[tex.sampler] : undefined;
    const packedIdx = textures.length;
    textures.push({
      mimeType,
      dataUri,
      magFilter: sampler?.magFilter,
      wrapS: sampler?.wrapS,
      wrapT: sampler?.wrapT,
    });
    gltfTexToPacked.set(ti, packedIdx);
  }

  // 2. Extract glTF materials
  const materials: PackedMaterialEntry[] = [];
  const gltfMaterials = gltf.materials || [];

  for (let mi = 0; mi < gltfMaterials.length; mi++) {
    const m = gltfMaterials[mi];
    const pbr = m.pbrMetallicRoughness || {};
    const bcf = pbr.baseColorFactor || [1, 1, 1, 1];
    const baseTexGltfIdx = pbr.baseColorTexture?.index;
    const textureIndex =
      baseTexGltfIdx !== undefined ? (gltfTexToPacked.get(baseTexGltfIdx) ?? -1) : -1;
    const emTexGltfIdx = m.emissiveTexture?.index;
    const emissiveTextureIndex =
      emTexGltfIdx !== undefined ? (gltfTexToPacked.get(emTexGltfIdx) ?? -1) : -1;
    const isUnlit = Boolean(m.extensions && 'KHR_materials_unlit' in m.extensions);

    const col: [number, number, number, number] = [
      linearToSrgb01(bcf[0] ?? 1),
      linearToSrgb01(bcf[1] ?? 1),
      linearToSrgb01(bcf[2] ?? 1),
      bcf[3] ?? 1,
    ];

    const em = m.emissiveFactor;
    const emissiveFactor: [number, number, number] | undefined =
      em && (em[0] > 0 || em[1] > 0 || em[2] > 0)
        ? [linearToSrgb01(em[0]), linearToSrgb01(em[1]), linearToSrgb01(em[2])]
        : undefined;

    materials.push({
      name: m.name || `Material_${mi}`,
      baseColorFactor: col,
      textureIndex,
      alphaMode: m.alphaMode || 'OPAQUE',
      alphaCutoff: m.alphaCutoff ?? 0.5,
      doubleSided: m.doubleSided ?? true,
      roughnessFactor: pbr.roughnessFactor ?? 0.72,
      metalnessFactor: pbr.metallicFactor ?? 0.0,
      emissiveFactor,
      emissiveTextureIndex: emissiveTextureIndex >= 0 ? emissiveTextureIndex : undefined,
      unlit: isUnlit || undefined,
    });
  }

  const ensureDefaultMaterial = () => {
    const idx = materials.length;
    materials.push({
      name: 'Default',
      baseColorFactor: [0.92, 0.88, 0.9, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.72,
      metalnessFactor: 0,
    });
    return idx;
  };
  let defaultMatIdx = -1;

  // 3. Collect mesh instances via scene graph traversal (preserving node transforms!)
  const instances: Array<{ meshIdx: number; worldMat: Mat4; nodeName?: string }> = [];
  const gltfNodes = gltf.nodes || [];

  const getNodeLocalMat = (node: GltfNode): Mat4 => {
    if (node.matrix && node.matrix.length === 16) {
      return new Float64Array(node.matrix);
    }
    return mat4FromTRS(node.translation, node.rotation, node.scale);
  };

  const traverseNode = (nodeIdx: number, parentMat: Mat4) => {
    const node = gltfNodes[nodeIdx];
    if (!node) return;
    const worldMat = mat4Multiply(parentMat, getNodeLocalMat(node));
    if (node.mesh !== undefined) {
      instances.push({ meshIdx: node.mesh, worldMat, nodeName: node.name });
    }
    if (node.children) {
      for (let i = 0; i < node.children.length; i++) {
        traverseNode(node.children[i], worldMat);
      }
    }
  };

  if (gltf.scenes && gltf.scenes.length > 0 && gltfNodes.length > 0) {
    const sceneIdx = gltf.scene ?? 0;
    const scene = gltf.scenes[sceneIdx] || gltf.scenes[0];
    const rootNodes = scene.nodes || [];
    const ident = mat4Identity();
    for (let i = 0; i < rootNodes.length; i++) {
      traverseNode(rootNodes[i], ident);
    }
  }

  if (instances.length === 0 && gltf.meshes) {
    const ident = mat4Identity();
    for (let i = 0; i < gltf.meshes.length; i++) {
      instances.push({ meshIdx: i, worldMat: ident, nodeName: gltf.meshes[i].name });
    }
  }

  // 4. Extract all primitives with positions, UVs, vertex colors, and material groups
  const rawVerts: Vertex3D[] = [];
  const rawUvs: number[] = [];
  const rawColors: number[] = [];
  const rawFaces: FacePoly[] = [];
  const groups: PackedMaterialGroup[] = [];
  let hasAnyVertexColors = false;
  let hasAnyUVs = false;

  for (let instIdx = 0; instIdx < instances.length; instIdx++) {
    const { meshIdx, worldMat, nodeName } = instances[instIdx];
    const mesh = gltf.meshes?.[meshIdx];
    if (!mesh || !mesh.primitives) continue;

    const flipWinding = mat4Det3(worldMat) < 0;

    for (let pi = 0; pi < mesh.primitives.length; pi++) {
      const prim = mesh.primitives[pi];
      if (!prim.attributes || prim.attributes.POSITION === undefined) continue;
      const mode = prim.mode ?? 4;
      if (mode !== 4 && mode !== 5 && mode !== 6) continue;

      const pos = readGltfAccessorAsFloat32(gltf, getBufferViewBytes, prim.attributes.POSITION);
      const vertCount = Math.floor(pos.length / 3);
      if (vertCount === 0) continue;

      const uvAcc =
        prim.attributes.TEXCOORD_0 !== undefined
          ? readGltfAccessorAsFloat32(gltf, getBufferViewBytes, prim.attributes.TEXCOORD_0)
          : null;
      if (uvAcc && uvAcc.length >= vertCount * 2) hasAnyUVs = true;

      let colAcc: Float32Array | null = null;
      let colStride = 3;
      if (prim.attributes.COLOR_0 !== undefined) {
        const cDef = gltf.accessors?.[prim.attributes.COLOR_0];
        colStride = cDef?.type === 'VEC4' ? 4 : 3;
        colAcc = readGltfAccessorAsFloat32(gltf, getBufferViewBytes, prim.attributes.COLOR_0);
        if (colAcc.length >= vertCount * colStride) hasAnyVertexColors = true;
      }

      const localToGlobal = new Int32Array(vertCount);
      localToGlobal.fill(-1);
      const emitVertex = (i: number): number => {
        const existing = localToGlobal[i];
        if (existing >= 0) return existing;
        const gIdx = rawVerts.length;
        localToGlobal[i] = gIdx;
        const px = pos[i * 3];
        const py = pos[i * 3 + 1];
        const pz = pos[i * 3 + 2];
        const wx = worldMat[0] * px + worldMat[4] * py + worldMat[8] * pz + worldMat[12];
        const wy = worldMat[1] * px + worldMat[5] * py + worldMat[9] * pz + worldMat[13];
        const wz = worldMat[2] * px + worldMat[6] * py + worldMat[10] * pz + worldMat[14];
        rawVerts.push({ x: wx, y: wy, z: wz, sym: false });

        if (uvAcc && i * 2 + 1 < uvAcc.length) {
          rawUvs.push(uvAcc[i * 2], uvAcc[i * 2 + 1]);
        } else {
          rawUvs.push(0, 0);
        }

        if (colAcc && i * colStride + 2 < colAcc.length) {
          rawColors.push(
            linearToSrgb01(colAcc[i * colStride]),
            linearToSrgb01(colAcc[i * colStride + 1]),
            linearToSrgb01(colAcc[i * colStride + 2])
          );
        } else {
          rawColors.push(1, 1, 1);
        }
        return gIdx;
      };

      const startTri = rawFaces.length;
      const pushTri = (ia: number, ib: number, ic: number) => {
        if (ia === ib || ib === ic || ic === ia) return;
        if (ia >= vertCount || ib >= vertCount || ic >= vertCount) return;
        const ga = emitVertex(ia);
        const gb = emitVertex(ib);
        const gc = emitVertex(ic);
        rawFaces.push({
          v: flipWinding ? [ga, gc, gb] : [ga, gb, gc],
          block: 'body',
        });
      };

      if (prim.indices !== undefined) {
        const idx = readGltfIndicesAsUint32(gltf, getBufferViewBytes, prim.indices);
        if (mode === 4) {
          for (let i = 0; i + 2 < idx.length; i += 3) {
            pushTri(idx[i], idx[i + 1], idx[i + 2]);
          }
        } else if (mode === 5) {
          for (let i = 0; i + 2 < idx.length; i++) {
            if (i % 2 === 0) pushTri(idx[i], idx[i + 1], idx[i + 2]);
            else pushTri(idx[i + 1], idx[i], idx[i + 2]);
          }
        } else if (mode === 6) {
          for (let i = 1; i + 1 < idx.length; i++) {
            pushTri(idx[0], idx[i], idx[i + 1]);
          }
        }
      } else {
        if (mode === 4) {
          for (let i = 0; i + 2 < vertCount; i += 3) pushTri(i, i + 1, i + 2);
        } else if (mode === 5) {
          for (let i = 0; i + 2 < vertCount; i++) {
            if (i % 2 === 0) pushTri(i, i + 1, i + 2);
            else pushTri(i + 1, i, i + 2);
          }
        } else if (mode === 6) {
          for (let i = 1; i + 1 < vertCount; i++) pushTri(0, i, i + 1);
        }
      }

      const triCount = rawFaces.length - startTri;
      if (triCount > 0) {
        let matIdx = prim.material !== undefined && prim.material < materials.length ? prim.material : -1;
        if (matIdx < 0) {
          if (defaultMatIdx < 0) defaultMatIdx = ensureDefaultMaterial();
          matIdx = defaultMatIdx;
        }
        groups.push({
          startTri,
          triCount,
          materialIndex: matIdx,
          name: nodeName || mesh.name || undefined,
        });
      }
    }
  }

  if (!rawVerts.length || !rawFaces.length) {
    throw new Error('Nenhuma malha encontrada no arquivo.');
  }

  normalizeImportedRawMesh(rawVerts, options);

  const hasRichVisuals =
    textures.length > 0 ||
    hasAnyVertexColors ||
    materials.some(
      (m) =>
        m.textureIndex >= 0 ||
        m.baseColorFactor[0] < 0.99 ||
        m.baseColorFactor[1] < 0.99 ||
        m.baseColorFactor[2] < 0.99
    );

  const shell = bakeSmoothShell(
    { verts: rawVerts, faces: rawFaces },
    { preserveRestGeometry: Boolean(options?.alwaysPreserveRest || hasRichVisuals) }
  );

  const smoothNorms = computePositionWeldedSmoothNormals(rawVerts, rawFaces, 0.05);
  shell.restNorms.set(smoothNorms);
  shell.vNorms.set(smoothNorms);

  if (hasRichVisuals || hasAnyUVs) {
    shell.texturedAsset = {
      uvs: new Float32Array(rawUvs),
      vertexColors: hasAnyVertexColors ? new Float32Array(rawColors) : undefined,
      textures,
      materials,
      groups,
      sourceFile,
    };
  } else if (options?.alwaysPreserveRest) {
    // Untextured imported object: neutral alabaster studio vertex color so it supports Pintado/Argila/Zonas/Normal cleanly
    const colArr = new Float32Array(rawVerts.length * 3);
    for (let i = 0; i < rawVerts.length; i++) {
      colArr[i * 3] = 0.87;
      colArr[i * 3 + 1] = 0.86;
      colArr[i * 3 + 2] = 0.84;
    }
    shell.customVertexColors = colArr;
  }

  return shell;
}

/**
 * Parses a binary .GLB (glTF 2.0) buffer into a normalized Base-V2 MeshShell
 * preserving ALL UVs, vertex colors, embedded PNG/JPEG/WebP textures, PBR/Unlit
 * materials, alpha modes (face, eyes, glasses, wings), and node transforms.
 */
export function parseGLBArrayBufferRich(
  buffer: ArrayBuffer,
  sourceFile = 'model.glb',
  options?: ImportNormalizationOptions
): MeshShell {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 12 || dv.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Arquivo não é um .GLB válido.');
  }

  let offset = 12;
  let jsonText = '';
  let binStart = 0;
  let binLen = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === 0x4e4f534a) {
      jsonText = new TextDecoder('utf-8').decode(new Uint8Array(buffer, offset, chunkLen));
    } else if (chunkType === 0x004e4942) {
      binStart = offset;
      binLen = chunkLen;
    }
    offset += chunkLen;
  }

  if (!jsonText) {
    throw new Error('Bloco JSON do .GLB não encontrado.');
  }

  const gltf: GltfDoc = JSON.parse(jsonText);
  const binBytes = binLen > 0 ? new Uint8Array(buffer, binStart, binLen) : null;

  return parseGltfDocToShell(
    gltf,
    (bvIdx) => {
      const bv = gltf.bufferViews?.[bvIdx];
      if (!bv || !binBytes) return null;
      return { bytes: binBytes, byteOffset: bv.byteOffset || 0 };
    },
    sourceFile,
    options
  );
}

/**
 * Parses a text/JSON .GLTF file with embedded base64 buffers/textures into a normalized MeshShell.
 */
export function parseGLTFTextRich(
  gltfText: string,
  sourceFile = 'model.gltf',
  options?: ImportNormalizationOptions
): MeshShell {
  const gltf = JSON.parse(gltfText) as GltfDoc & {
    buffers?: Array<{ uri?: string; byteLength?: number }>;
  };
  const decodedBuffers: Array<Uint8Array | null> = (gltf.buffers || []).map((buf) => {
    if (!buf.uri) return null;
    if (buf.uri.startsWith('data:')) {
      const comma = buf.uri.indexOf(',');
      if (comma < 0) return null;
      const b64 = buf.uri.slice(comma + 1);
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
    throw new Error(
      `O arquivo .gltf referencia "${buf.uri}" externo. Exporte como .GLB (ou .glTF embutido) para importar em um único arquivo.`
    );
  });

  return parseGltfDocToShell(
    gltf,
    (bvIdx) => {
      const bv = gltf.bufferViews?.[bvIdx];
      if (!bv) return null;
      const buf = decodedBuffers[bv.buffer ?? 0];
      if (!buf) return null;
      return { bytes: buf, byteOffset: bv.byteOffset || 0 };
    },
    sourceFile,
    options
  );
}

/**
 * Parses a Wavefront .OBJ text mesh (any character, prop, weapon, vehicle, or arbitrary 3D object)
 * into a normalized MeshShell preserving groups/materials as clean studio shading.
 */
export function parseOBJTextRich(
  objText: string,
  sourceFile = 'model.obj',
  options?: ImportNormalizationOptions
): MeshShell {
  const posList: Array<[number, number, number]> = [];
  const rawVerts: Vertex3D[] = [];
  const rawColors: number[] = [];
  const rawFaces: FacePoly[] = [];

  const groupPalette: Array<[number, number, number]> = [
    [0.88, 0.87, 0.85],
    [0.74, 0.78, 0.84],
    [0.84, 0.76, 0.72],
    [0.72, 0.82, 0.78],
    [0.86, 0.81, 0.69],
    [0.78, 0.74, 0.84],
  ];
  const groupColorMap = new Map<string, [number, number, number]>();
  let activeGroup = 'default';
  const getGroupColor = (name: string): [number, number, number] => {
    let col = groupColorMap.get(name);
    if (!col) {
      col = groupPalette[groupColorMap.size % groupPalette.length];
      groupColorMap.set(name, col);
    }
    return col;
  };

  // Deduplicate exact (posIdx|groupName) to keep welded shading while giving distinct groups crisp color separation
  const vertLookup = new Map<string, number>();

  const lines = objText.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'v' && parts.length >= 4) {
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        posList.push([x, y, z]);
      }
    } else if ((cmd === 'usemtl' || cmd === 'g' || cmd === 'o') && parts.length >= 2) {
      activeGroup = parts.slice(1).join(' ');
    } else if (cmd === 'f' && parts.length >= 4) {
      const polyIdx: number[] = [];
      const col = getGroupColor(activeGroup);

      for (let k = 1; k < parts.length; k++) {
        const tok = parts[k].split('/')[0];
        let pIdx = parseInt(tok, 10);
        if (!Number.isFinite(pIdx) || pIdx === 0) continue;
        pIdx = pIdx < 0 ? posList.length + pIdx : pIdx - 1;
        if (pIdx < 0 || pIdx >= posList.length) continue;

        const key = `${pIdx}|${activeGroup}`;
        let gv = vertLookup.get(key);
        if (gv === undefined) {
          gv = rawVerts.length;
          vertLookup.set(key, gv);
          const p = posList[pIdx];
          rawVerts.push({ x: p[0], y: p[1], z: p[2], sym: false });
          rawColors.push(col[0], col[1], col[2]);
        }
        polyIdx.push(gv);
      }

      if (polyIdx.length >= 3) {
        for (let k = 1; k < polyIdx.length - 1; k++) {
          const a = polyIdx[0];
          const b = polyIdx[k];
          const c = polyIdx[k + 1];
          if (a !== b && b !== c && c !== a) {
            rawFaces.push({ v: [a, b, c], block: 'body' });
          }
        }
      }
    }
  }

  if (!rawVerts.length || !rawFaces.length) {
    throw new Error('Nenhuma geometria válida encontrada no arquivo .OBJ.');
  }

  normalizeImportedRawMesh(rawVerts, {
    alwaysPreserveRest: true,
    fitArbitraryBounds: options?.fitArbitraryBounds ?? true,
  });

  const shell = bakeSmoothShell(
    { verts: rawVerts, faces: rawFaces },
    { preserveRestGeometry: true }
  );
  const smoothNorms = computePositionWeldedSmoothNormals(rawVerts, rawFaces, 0.05);
  shell.restNorms.set(smoothNorms);
  shell.vNorms.set(smoothNorms);
  shell.customVertexColors = new Float32Array(rawColors);
  return shell;
}

/**
 * Builds a complete, full-color Textured MeshShell from an exported Studio V2 Textured JSON.
 */
export function buildTexturedShellFromJSON(data: PackedMeshJSON): MeshShell {
  const sc = Number(data.scale) || 10;
  const uvSc = Number(data.uvScale) || 10000;
  const rawV = data.v || [];
  const rawF = data.f || [];
  const rawUV = data.uv || [];
  const rawVC = data.vc || [];

  const verts: Vertex3D[] = [];
  for (let i = 0; i < rawV.length; i += 3) {
    const x = rawV[i] / sc;
    const y = rawV[i + 1] / sc;
    const z = rawV[i + 2] / sc;
    verts.push({ x, y, z, sym: Math.abs(x) < 0.25 });
  }

  const rawTriCount = Math.floor(rawF.length / 3);
  const validPrefix = new Int32Array(rawTriCount + 1);
  const faces: FacePoly[] = [];
  for (let t = 0; t < rawTriCount; t++) {
    validPrefix[t] = faces.length;
    const i = t * 3;
    const a = rawF[i];
    const b = rawF[i + 1];
    const c = rawF[i + 2];
    if (a === b || b === c || c === a) continue;
    faces.push({ v: [a, b, c], block: 'body' });
  }
  validPrefix[rawTriCount] = faces.length;

  const V = verts.length;
  const uvs = new Float32Array(V * 2);
  for (let i = 0; i < V * 2 && i < rawUV.length; i++) {
    uvs[i] = rawUV[i] / uvSc;
  }

  let vertexColors: Float32Array | undefined;
  if (rawVC.length >= V * 3) {
    vertexColors = new Float32Array(V * 3);
    for (let i = 0; i < V * 3; i++) {
      vertexColors[i] = Math.max(0, Math.min(1, rawVC[i] / 255));
    }
  }

  const materials: PackedMaterialEntry[] =
    data.materials && data.materials.length > 0
      ? data.materials
      : [
          {
            name: 'Default',
            baseColorFactor: [1, 1, 1, 1],
            textureIndex: data.textures && data.textures.length > 0 ? 0 : -1,
            alphaMode: 'OPAQUE',
            alphaCutoff: 0.5,
            doubleSided: true,
            roughnessFactor: 0.72,
            metalnessFactor: 0,
          },
        ];

  const groups: PackedMaterialGroup[] =
    data.groups && data.groups.length > 0
      ? data.groups.map((g) => {
          const sRaw = Math.max(0, Math.min(rawTriCount, g.startTri));
          const eRaw = Math.max(sRaw, Math.min(rawTriCount, g.startTri + g.triCount));
          const startTri = validPrefix[sRaw];
          const triCount = validPrefix[eRaw] - startTri;
          return { ...g, startTri, triCount };
        })
      : [{ startTri: 0, triCount: faces.length, materialIndex: 0 }];

  const shell = bakeSmoothShell({ verts, faces }, { preserveRestGeometry: true });
  const smoothNorms = computePositionWeldedSmoothNormals(verts, faces, 0.05);
  shell.restNorms.set(smoothNorms);
  shell.vNorms.set(smoothNorms);

  shell.texturedAsset = {
    uvs,
    vertexColors,
    textures: data.textures || [],
    materials,
    groups,
    sourceFile: data.sourceFile,
  };

  return shell;
}

/**
 * Serializes a textured MeshShell (from GLB or painted character) into a 100% self-contained
 * Studio V2 Textured JSON preserving exact geometry, UVs, vertex colors, materials, groups,
 * and embedded PNG/JPEG/WebP textures.
 */
export function packTexturedShellToJSON(
  shell: MeshShell,
  sourceFileName = 'character.glb'
): PackedMeshJSON {
  const scale = 10;
  const uvScale = 10000;
  const V = shell.verts.length;
  const outV: number[] = new Array(V * 3);
  for (let i = 0; i < V; i++) {
    outV[i * 3] = Math.round(shell.restX[i] * scale);
    outV[i * 3 + 1] = Math.round(shell.restY[i] * scale);
    outV[i * 3 + 2] = Math.round(shell.restZ[i] * scale);
  }

  const outF: number[] = [];
  for (let fi = 0; fi < shell.faces.length; fi++) {
    const fv = shell.faces[fi].v;
    for (let k = 1; k < fv.length - 1; k++) {
      outF.push(fv[0], fv[k], fv[k + 1]);
    }
  }

  const asset: TexturedMeshAsset | undefined = shell.texturedAsset;
  const outUV: number[] | undefined = asset
    ? Array.from(asset.uvs, (val) => Math.round(val * uvScale))
    : undefined;

  const outVC: number[] | undefined = asset?.vertexColors
    ? Array.from(asset.vertexColors, (val) => Math.round(Math.max(0, Math.min(1, val)) * 255))
    : undefined;

  return {
    sourceFile: asset?.sourceFile || sourceFileName,
    format: 'Arcane-Base-V2-TexturedMesh',
    mirrored: false,
    scale,
    uvScale,
    vertexCount: V,
    triangleCount: Math.floor(outF.length / 3),
    v: outV,
    f: outF,
    uv: outUV,
    vc: outVC,
    textures: asset?.textures || [],
    materials: asset?.materials || [],
    groups: asset?.groups || [],
  };
}

/**
 * Serializes a painted custom shell (e.g. painted Mini Maga Mirai with procedural atlas & wings)
 * into a 100% self-contained Arcane-Base-V2-TexturedMesh JSON so exporting JSON preserves
 * her painted face, clothes, hair, colors, and feathered golden staff wings!
 */
export function packPaintedCustomShellToJSON(
  shell: MeshShell,
  atlasCanvas: HTMLCanvasElement,
  wingsCanvas: HTMLCanvasElement | null,
  sourceFileName = 'mini_maga_mirai_painted.glb'
): PackedMeshJSON {
  const scale = 10;
  const uvScale = 10000;
  const V = shell.verts.length;

  const outV: number[] = [];
  const outUV: number[] = [];
  const outVC: number[] = [];
  const outF: number[] = [];

  for (let i = 0; i < V; i++) {
    outV.push(
      Math.round(shell.restX[i] * scale),
      Math.round(shell.restY[i] * scale),
      Math.round(shell.restZ[i] * scale)
    );
    const u = shell.customAtlasUv ? shell.customAtlasUv[i * 2] : 0;
    const v = shell.customAtlasUv ? shell.customAtlasUv[i * 2 + 1] : 0;
    outUV.push(Math.round(u * uvScale), Math.round(v * uvScale));
    const r = shell.customVertexColors ? shell.customVertexColors[i * 3] : 1;
    const g = shell.customVertexColors ? shell.customVertexColors[i * 3 + 1] : 1;
    const b = shell.customVertexColors ? shell.customVertexColors[i * 3 + 2] : 1;
    // Atlas-mapped faces multiply texture by white (255,255,255) so atlas colors stay exact
    const isAtlas = (shell.customAtlasMask?.[i] ?? 0) > 0.5;
    outVC.push(
      isAtlas ? 255 : Math.round(r * 255),
      isAtlas ? 255 : Math.round(g * 255),
      isAtlas ? 255 : Math.round(b * 255)
    );
  }

  // Split body faces into Material 0 (Atlas Textured: Face, Hat, Jacket, Leggings, Boots)
  // and Material 1 (Vertex-Colored Parts: Hair, Bow, Choker, Wheels, Staff, Heart)
  const atlasTris: number[] = [];
  const vcolTris: number[] = [];
  for (let fi = 0; fi < shell.faces.length; fi++) {
    const fv = shell.faces[fi].v;
    const isAtlas =
      (shell.customAtlasMask?.[fv[0]] ?? 0) > 0.5 &&
      (shell.customAtlasMask?.[fv[1]] ?? 0) > 0.5 &&
      (shell.customAtlasMask?.[fv[2]] ?? 0) > 0.5;
    const target = isAtlas ? atlasTris : vcolTris;
    for (let k = 1; k < fv.length - 1; k++) {
      target.push(fv[0], fv[k], fv[k + 1]);
    }
  }

  const textures: PackedTextureEntry[] = [
    {
      mimeType: 'image/png',
      dataUri: atlasCanvas.toDataURL('image/png'),
      magFilter: 9729,
    },
  ];

  const materials: PackedMaterialEntry[] = [
    {
      name: 'CharacterAtlas',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: 0,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.68,
      metalnessFactor: 0.0,
    },
    {
      name: 'VertexPaintedParts',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.62,
      metalnessFactor: 0.04,
    },
  ];

  const groups: PackedMaterialGroup[] = [];

  if (atlasTris.length > 0) {
    const startTri = Math.floor(outF.length / 3);
    for (let i = 0; i < atlasTris.length; i++) outF.push(atlasTris[i]);
    groups.push({
      startTri,
      triCount: Math.floor(atlasTris.length / 3),
      materialIndex: 0,
      name: 'CharacterAtlas',
    });
  }

  if (vcolTris.length > 0) {
    const startTri = Math.floor(outF.length / 3);
    for (let i = 0; i < vcolTris.length; i++) outF.push(vcolTris[i]);
    groups.push({
      startTri,
      triCount: Math.floor(vcolTris.length / 3),
      materialIndex: 1,
      name: 'VertexPaintedParts',
    });
  }

  // Append alpha-masked wing cards as Material 2
  if (shell.customWingCards && shell.customWingCards.length > 0 && wingsCanvas) {
    textures.push({
      mimeType: 'image/png',
      dataUri: wingsCanvas.toDataURL('image/png'),
      magFilter: 9729,
    });
    const wingMatIdx = materials.length;
    materials.push({
      name: 'StaffGoldenWings',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: textures.length - 1,
      alphaMode: 'MASK',
      alphaCutoff: 0.42,
      doubleSided: true,
      roughnessFactor: 0.34,
      metalnessFactor: 0.25,
    });
    const startTri = Math.floor(outF.length / 3);
    for (let w = 0; w < shell.customWingCards.length; w++) {
      const card = shell.customWingCards[w];
      const count = Math.floor(card.restPositions.length / 3);
      const baseV = Math.floor(outV.length / 3);
      for (let k = 0; k < count; k++) {
        outV.push(
          Math.round(card.restPositions[k * 3] * scale),
          Math.round(card.restPositions[k * 3 + 1] * scale),
          Math.round(card.restPositions[k * 3 + 2] * scale)
        );
        outUV.push(
          Math.round(card.uvs[k * 2] * uvScale),
          Math.round(card.uvs[k * 2 + 1] * uvScale)
        );
        outVC.push(255, 255, 255);
      }
      for (let k = 0; k + 2 < count; k += 3) {
        outF.push(baseV + k, baseV + k + 1, baseV + k + 2);
      }
    }
    const triCount = Math.floor(outF.length / 3) - startTri;
    if (triCount > 0) {
      groups.push({
        startTri,
        triCount,
        materialIndex: wingMatIdx,
        name: 'StaffGoldenWings',
      });
    }
  }

  return {
    sourceFile: sourceFileName,
    format: 'Arcane-Base-V2-TexturedMesh',
    mirrored: false,
    scale,
    uvScale,
    vertexCount: Math.floor(outV.length / 3),
    triangleCount: Math.floor(outF.length / 3),
    v: outV,
    f: outF,
    uv: outUV,
    vc: outVC,
    textures,
    materials,
    groups,
  };
}
