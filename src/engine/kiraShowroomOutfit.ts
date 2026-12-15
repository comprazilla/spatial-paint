import * as THREE from 'three';
import {
  CLOTH_PALETTES,
  createTankTopShell,
  updateTankTopPose,
  type MagneticPin,
  type TankTopShell,
} from './clothLayer';
import { DEFAULT_MORPHS, DEFAULT_SKIN_LAYER } from './deform';
import { createShortsShell, SHORTS_PALETTES, updateShortsPose, type ShortsShell } from './shortsLayer';
import type {
  BodyAndHandRig,
  ClothingLayerState,
  FacePoly,
  MeshShell,
  ShortsLayerState,
  Vertex3D,
} from './types';

// Exact bidirectional mapping between Kira's millimeter rest space and Showroom 1650v units:
// - Crotch: Kira 832 mm <-> -110.6u (1650v = -110.7u)
// - Bust apex: Kira 1232 mm <-> +31.2u (1650v = +28..31u)
// - Strap root: Kira 1321.7 mm <-> +63.0u
// - Waistband top (rise 0..1): -63..-37.5u <-> 966..1038 mm
// - Shorts hem (length 0..1): -125..-176u <-> 791..648 mm
const SR_SCALE = 2.82;
const SR_INV_SCALE = 1 / SR_SCALE;
const SR_Y0 = 1144.0;
const SR_Z0 = 4.0;
const WORLD_SCALE = 0.001;

const PIN_ZONE_COLORS: Record<MagneticPin['zone'], number> = {
  ombro: 0x38bdf8,
  busto: 0xf472b6,
  costas: 0x2dd4bf,
  cava: 0xfbbf24,
};

export const KIRA_DEFAULT_CLOTH: ClothingLayerState = {
  enabled: true,
  color: 'terracota',
  looseness: 0.36,
  breeze: 0.0,
  necklineStyle: 'redondo',
  necklineDepth: 0.44,
  showMagneticPins: false,
};

export const KIRA_DEFAULT_SHORTS: ShortsLayerState = {
  enabled: true,
  color: 'jeans',
  length: 0.24,
  rise: 0.62,
  fit: 0.32,
};

export type KiraVisualMode = 'pintado' | 'argila' | 'zonas' | 'dog' | 'normal';

interface SkinnedPinAnchor {
  restMm: [number, number, number];
  norm: [number, number, number];
  zone: MagneticPin['zone'];
  sIdx: [number, number, number, number];
  sW: [number, number, number, number];
}

export interface KiraClothMaterialUniforms {
  uKeyLightDir: { value: THREE.Vector3 };
  uShadowStrength: { value: number };
  uCelMode: { value: number };
  uClothTime: { value: number };
  uClothBreeze: { value: number };
  uClothLooseness: { value: number };
  uClothWalk: { value: number };
  uSheenTint: { value: THREE.Color };
}

interface ClosestTriTable {
  tris: Int32Array; // [a, b, c, ...]
  cx: Float32Array;
  cy: Float32Array;
  cz: Float32Array;
}

const _tmpV = new THREE.Vector3();
const _tmpN = new THREE.Vector3();
const _tmpAcc = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _tmpColor = new THREE.Color();
const _tmpColor2 = new THREE.Color();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mmToSr(x: number, y: number, z: number): [number, number, number] {
  return [x * SR_INV_SCALE, (y - SR_Y0) * SR_INV_SCALE, (z - SR_Z0) * SR_INV_SCALE];
}

function srToMm(sx: number, sy: number, sz: number): [number, number, number] {
  return [sx * SR_SCALE, sy * SR_SCALE + SR_Y0, sz * SR_SCALE + SR_Z0];
}

function createLinenWeaveDataTexture(maxAniso: number): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      let lum = 246;
      if ((y & 1) === 0) lum = 240 + ((y * 7) % 10);
      if ((x & 1) === 0) {
        const wx = 236 + ((x * 5) % 12);
        lum = Math.round(lum * 0.58 + wx * 0.42);
      }
      // Subtle organic linen slubs
      const slubHash = ((x >> 3) * 73 + y * 137) % 97;
      if (slubHash === 0 && (y % 7 === 0)) lum -= 14;
      const v = clamp(lum, 200, 255);
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = Math.max(198, v - 2);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function createDenimTwillDataTexture(maxAniso: number): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const diag = (x - y + size * 2) % 4;
      const rib = diag === 0 ? -24 : diag === 1 ? -10 : 6;
      const weft = y % 6 === 0 ? 8 : y % 3 === 0 ? -9 : 0;
      const noise = (((x * 31 + y * 57) % 11) - 5);
      const lum = clamp(238 + rib + weft + noise, 188, 254);
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = Math.min(255, lum + 3);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural faceted diamond/gem marker geometry built from explicit triangles
 * (100% custom vertex and triangle arrays).
 */
function buildProceduralGemGeometry(radiusM: number): THREE.BufferGeometry {
  const beltR = radiusM * 0.96;
  const midY = radiusM * 0.42;
  const tipY = radiusM * 1.05;
  const sides = 8;

  const verts: number[] = [];
  const norms: number[] = [];
  const indices: number[] = [];

  // Top & bottom tips
  verts.push(0, tipY, 0);
  norms.push(0, 1, 0);
  verts.push(0, -tipY, 0);
  norms.push(0, -1, 0);

  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * beltR;
    const z = Math.sin(a) * beltR;
    const len = Math.hypot(x, midY * 0.4, z) || 1;
    verts.push(x, midY, z);
    norms.push(x / len, (midY * 0.4) / len, z / len);
  }
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const x = Math.cos(a) * beltR * 0.88;
    const z = Math.sin(a) * beltR * 0.88;
    const len = Math.hypot(x, -midY * 0.4, z) || 1;
    verts.push(x, -midY, z);
    norms.push(x / len, (-midY * 0.4) / len, z / len);
  }

  const topOff = 2;
  const botOff = 2 + sides;
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    // Crown facet
    indices.push(0, topOff + next, topOff + i);
    // Girdle triangles
    indices.push(topOff + i, topOff + next, botOff + i);
    indices.push(topOff + next, botOff + next, botOff + i);
    // Pavilion facet
    indices.push(1, botOff + i, botOff + next);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function closestPointOnTriBarycentric(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): [number, number, number, number] {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    return [1, 0, 0, apx * apx + apy * apy + apz * apz];
  }

  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    return [0, 1, 0, bpx * bpx + bpy * bpy + bpz * bpz];
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3 || 1);
    const qx = ax + abx * v - px;
    const qy = ay + aby * v - py;
    const qz = az + abz * v - pz;
    return [1 - v, v, 0, qx * qx + qy * qy + qz * qz];
  }

  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    return [0, 0, 1, cpx * cpx + cpy * cpy + cpz * cpz];
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6 || 1);
    const qx = ax + acx * w - px;
    const qy = ay + acy * w - py;
    const qz = az + acz * w - pz;
    return [1 - w, 0, w, qx * qx + qy * qy + qz * qz];
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
    const qx = bx + (cx - bx) * w - px;
    const qy = by + (cy - by) * w - py;
    const qz = bz + (cz - bz) * w - pz;
    return [0, 1 - w, w, qx * qx + qy * qy + qz * qz];
  }

  const denom = 1 / (va + vb + vc || 1);
  const v = vb * denom;
  const w = vc * denom;
  const u = 1 - v - w;
  const qx = ax * u + bx * v + cx * w - px;
  const qy = ay * u + by * v + cy * w - py;
  const qz = az * u + bz * v + cz * w - pz;
  return [u, v, w, qx * qx + qy * qy + qz * qz];
}

function buildBodyProxyShell(bodyGeomMm: THREE.BufferGeometry): {
  shell: MeshShell;
  torsoTable: ClosestTriTable;
  shoulderTable: ClosestTriTable;
} {
  const pos = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const norm = bodyGeomMm.getAttribute('normal') as THREE.BufferAttribute;
  const grpAttr = bodyGeomMm.getAttribute('aGroupId') as THREE.BufferAttribute;
  const idxAttr = bodyGeomMm.getIndex()!;
  const V = pos.count;

  const verts: Vertex3D[] = new Array(V);
  const restX = new Float32Array(V);
  const restY = new Float32Array(V);
  const restZ = new Float32Array(V);
  const vNorms = new Float32Array(V * 3);
  const armSide = new Int8Array(V);
  const legSide = new Int8Array(V);
  const legWeight = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const xMm = pos.getX(i);
    const yMm = pos.getY(i);
    const zMm = pos.getZ(i);
    const [sx, sy, sz] = mmToSr(xMm, yMm, zMm);
    verts[i] = { x: sx, y: sy, z: sz, sym: Math.abs(sx) < 0.25 };
    restX[i] = sx;
    restY[i] = sy;
    restZ[i] = sz;
    const i3 = i * 3;
    vNorms[i3] = norm.getX(i);
    vNorms[i3 + 1] = norm.getY(i);
    vNorms[i3 + 2] = norm.getZ(i);

    const g = Math.round(grpAttr ? grpAttr.getX(i) : 1);
    if (g === 2 || g === 3) {
      // Seal Kira's glenoid socket cleanly inside torso cache while keeping lateral arm shafts excluded
      const isGlenoidCap = g === 2 && Math.abs(xMm) < 162 && yMm >= 1260;
      armSide[i] = isGlenoidCap ? 0 : xMm < 0 ? -1 : 1;
    } else {
      armSide[i] = 0;
    }

    if (yMm < 832 && (g === 1 || g === 4 || g === 5)) {
      legSide[i] = xMm < 0 ? -1 : 1;
      legWeight[i] = clamp01((832 - yMm) / 62);
    }
  }

  const triIndices = idxAttr.array;
  const F = Math.floor(triIndices.length / 3);
  const faces: FacePoly[] = new Array(F);
  const torsoList: number[] = [];
  const torsoCx: number[] = [];
  const torsoCy: number[] = [];
  const torsoCz: number[] = [];
  const shoulderList: number[] = [];
  const shoulderCx: number[] = [];
  const shoulderCy: number[] = [];
  const shoulderCz: number[] = [];

  for (let fi = 0; fi < F; fi++) {
    const a = triIndices[fi * 3];
    const b = triIndices[fi * 3 + 1];
    const c = triIndices[fi * 3 + 2];
    faces[fi] = { v: [a, b, c], block: 'body' };

    const g0 = Math.round(grpAttr ? grpAttr.getX(a) : 1);
    const g1 = Math.round(grpAttr ? grpAttr.getX(b) : 1);
    const g2 = Math.round(grpAttr ? grpAttr.getX(c) : 1);
    if (armSide[a] !== 0 || armSide[b] !== 0 || armSide[c] !== 0) continue;
    if (g0 !== 1 && g1 !== 1 && g2 !== 1 && g0 !== 2 && g1 !== 2 && g2 !== 2) continue;

    const ay = pos.getY(a);
    const by = pos.getY(b);
    const cy = pos.getY(c);
    const maxY = Math.max(ay, by, cy);
    const minY = Math.min(ay, by, cy);
    if (maxY < 850 || minY > 1405) continue;

    const cenX = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cenY = (ay + by + cy) / 3;
    const cenZ = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;

    if (maxY >= 1260) {
      shoulderList.push(a, b, c);
      shoulderCx.push(cenX);
      shoulderCy.push(cenY);
      shoulderCz.push(cenZ);
    }
    if (minY <= 1365) {
      torsoList.push(a, b, c);
      torsoCx.push(cenX);
      torsoCy.push(cenY);
      torsoCz.push(cenZ);
    }
  }

  const rigStub = {
    armSide,
    legSide,
    legWeight,
  } as unknown as BodyAndHandRig;

  const shell: MeshShell = {
    verts,
    faces,
    restX,
    restY,
    restZ,
    restNorms: new Float32Array(vNorms),
    vNorms,
    fNorms: new Float32Array(F * 3),
    fSmoothNorm: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fCavity: new Float32Array(F),
    vRebuildHeat: new Float32Array(V),
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    rig: rigStub,
  };

  return {
    shell,
    torsoTable: {
      tris: new Int32Array(torsoList),
      cx: new Float32Array(torsoCx),
      cy: new Float32Array(torsoCy),
      cz: new Float32Array(torsoCz),
    },
    shoulderTable: {
      tris: new Int32Array(shoulderList),
      cx: new Float32Array(shoulderCx),
      cy: new Float32Array(shoulderCy),
      cz: new Float32Array(shoulderCz),
    },
  };
}

function createKiraGarmentCelMaterial(
  tag: string,
  tex: THREE.DataTexture,
  side: THREE.Side,
  opts: {
    vertexColors: boolean;
    roughness: number;
    sheen: number;
    sheenColorHex: number;
    shadowTint: [number, number, number];
    specTint: [number, number, number];
    specStrength: number;
    isClothSway: boolean;
    polygonOffsetFactor: number;
  },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: opts.vertexColors,
    map: tex,
    roughness: opts.roughness,
    metalness: 0.0,
    sheen: opts.sheen,
    sheenRoughness: 0.76,
    sheenColor: new THREE.Color(opts.sheenColorHex),
    envMapIntensity: 0.28,
    side,
    polygonOffset: opts.polygonOffsetFactor !== 0,
    polygonOffsetFactor: opts.polygonOffsetFactor,
    polygonOffsetUnits: opts.polygonOffsetFactor,
  });

  const uniforms: KiraClothMaterialUniforms = {
    uKeyLightDir: { value: new THREE.Vector3(-0.48, 0.52, 0.71).normalize() },
    uShadowStrength: { value: 1.0 },
    uCelMode: { value: 1.0 },
    uClothTime: { value: 0.0 },
    uClothBreeze: { value: 0.0 },
    uClothLooseness: { value: 0.36 },
    uClothWalk: { value: 0.0 },
    uSheenTint: { value: new THREE.Color(...opts.specTint) },
  };
  mat.userData.kiraOutfitUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKeyLightDir = uniforms.uKeyLightDir;
    shader.uniforms.uShadowStrength = uniforms.uShadowStrength;
    shader.uniforms.uCelMode = uniforms.uCelMode;
    shader.uniforms.uClothTime = uniforms.uClothTime;
    shader.uniforms.uClothBreeze = uniforms.uClothBreeze;
    shader.uniforms.uClothLooseness = uniforms.uClothLooseness;
    shader.uniforms.uClothWalk = uniforms.uClothWalk;
    shader.uniforms.uSheenTint = uniforms.uSheenTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uClothTime;
        uniform float uClothBreeze;
        uniform float uClothLooseness;
        uniform float uClothWalk;
        attribute vec3 aRestPosMm;
        varying vec3 vWorldNormalK;
        varying vec3 vWorldPosK;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          opts.isClothSway
            ? `
        float hemMask = smoothstep(1185.0, 913.0, aRestPosMm.y);
        float activeWave = max(uClothBreeze, uClothWalk * 0.65);
        if (hemMask > 0.01 && activeWave > 0.004) {
          float theta = atan(aRestPosMm.x, max(1.0, abs(aRestPosMm.z)) * (aRestPosMm.z >= 0.0 ? 1.0 : -1.0));
          float ph1 = uClothTime * (2.1 + uClothBreeze * 1.4);
          float ph2 = uClothTime * (3.1 + uClothBreeze * 1.6);
          float amp = activeWave * (0.0028 + uClothLooseness * 0.0062) * hemMask;
          float rx = sin(theta * 3.0 - ph1) * 0.72 + cos(theta * 5.0 + ph2) * 0.38;
          vec3 rad = vec3(aRestPosMm.x, 0.0, aRestPosMm.z - 4.0);
          float rLen = max(20.0, length(rad));
          transformed += normalize(rad) * (rx * amp);
          transformed.y += cos(theta * 2.0 - ph1 * 0.9) * amp * 0.45;
          transformed.z += (sin(ph1) * 0.0032 * activeWave + uClothWalk * 0.0022) * hemMask;
        }
        `
            : ''
        }`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosK = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalK = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uKeyLightDir;
        uniform float uShadowStrength;
        uniform float uCelMode;
        uniform vec3 uSheenTint;
        varying vec3 vWorldNormalK;
        varying vec3 vWorldPosK;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uCelMode > 0.5) {
          vec3 Nw = normalize(vWorldNormalK);
          ${side === THREE.BackSide ? 'Nw = -Nw;' : ''}
          vec3 Lw = normalize(uKeyLightDir);
          vec3 Vw = normalize(cameraPosition - vWorldPosK);
          float ndotl = dot(Nw, Lw);
          vec3 purePaint = diffuseColor.rgb;
          float celLit = smoothstep(-0.16, 0.22, ndotl);
          float terminator = smoothstep(-0.16, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.24, ndotl));
          vec3 shadowTint = vec3(${opts.shadowTint[0].toFixed(3)}, ${opts.shadowTint[1].toFixed(3)}, ${opts.shadowTint[2].toFixed(3)});
          float shadowDepth = clamp(uShadowStrength * 0.34, 0.12, 0.50);
          vec3 celShadowCol = purePaint * mix(vec3(1.0), shadowTint, shadowDepth * 1.55);
          vec3 celCol = mix(celShadowCol, purePaint * 1.02, celLit);
          celCol = mix(celCol, purePaint * vec3(0.96, 0.98, 1.04), terminator * 0.16);
          vec3 Hw = normalize(Lw + Vw);
          float fabricSpec = pow(max(0.0, dot(Nw, Hw)), 14.0);
          celCol += uSheenTint * fabricSpec * ${opts.specStrength.toFixed(2)};
          float rim = 1.0 - max(0.0, dot(Nw, Vw));
          float rimStep = smoothstep(0.74, 0.92, rim) * smoothstep(-0.35, 0.25, Nw.y);
          celCol += purePaint * rimStep * 0.09;
          gl_FragColor = vec4(celCol, diffuseColor.a);
        }`,
      );
  };
  mat.customProgramCacheKey = () => `kira_showroom_outfit_v1_${tag}`;
  return mat;
}

export class KiraShowroomOutfitController {
  public readonly group = new THREE.Group();

  private readonly bodyProxy: MeshShell;
  private readonly torsoTable: ClosestTriTable;
  private readonly shoulderTable: ClosestTriTable;
  private readonly bodyPosAttr: THREE.BufferAttribute;
  private readonly bodySkinIndex: Uint16Array;
  private readonly bodySkinWeight: Float32Array;
  private readonly boneIndexByName: Record<string, number>;
  private readonly skeleton: THREE.Skeleton;

  private readonly tankShell: TankTopShell;
  private readonly shortsShell: ShortsShell;

  private readonly linenTex: THREE.DataTexture;
  private readonly twillTex: THREE.DataTexture;

  private readonly regataUpperMat: THREE.MeshPhysicalMaterial;
  private readonly regataLowerOuterMat: THREE.MeshPhysicalMaterial;
  private readonly regataLowerInnerMat: THREE.MeshPhysicalMaterial;
  private readonly shortsOuterMat: THREE.MeshPhysicalMaterial;
  private readonly shortsInnerMat: THREE.MeshPhysicalMaterial;

  private regataUpperMesh: THREE.SkinnedMesh | null = null;
  private regataLowerOuterMesh: THREE.SkinnedMesh | null = null;
  private regataLowerInnerMesh: THREE.SkinnedMesh | null = null;
  private regataSharedGeom: THREE.BufferGeometry | null = null;
  private regataUpperGeom: THREE.BufferGeometry | null = null;
  private regataLowerGeom: THREE.BufferGeometry | null = null;

  private shortsOuterMesh: THREE.SkinnedMesh | null = null;
  private shortsInnerMesh: THREE.SkinnedMesh | null = null;
  private shortsGeom: THREE.BufferGeometry | null = null;

  private regataColorSets: Record<'pintado' | 'argila' | 'zonas' | 'dog', Float32Array> | null = null;
  private shortsColorSets: Record<'pintado' | 'argila' | 'zonas' | 'dog', Float32Array> | null = null;

  private readonly pinGeo: THREE.BufferGeometry;
  private readonly pinRingGeo: THREE.BufferGeometry;
  private readonly pinMat: THREE.MeshBasicMaterial;
  private readonly pinRingMat: THREE.MeshBasicMaterial;
  private readonly pinMesh: THREE.InstancedMesh;
  private readonly pinRingMesh: THREE.InstancedMesh;
  private pinAnchors: SkinnedPinAnchor[] = [];

  private lastRegataTopoSig = '';
  private lastShortsTopoSig = '';
  private lastRegataColor = '';
  private lastShortsColor = '';
  private lastVisualMode: KiraVisualMode = 'pintado';
  private lastWireframe = false;

  public triangleCount = 0;

  constructor(
    bodyGeomMm: THREE.BufferGeometry,
    bodySkinIndex: Uint16Array,
    bodySkinWeight: Float32Array,
    boneIndexByName: Record<string, number>,
    skeleton: THREE.Skeleton,
    maxAniso = 4,
  ) {
    this.group.name = 'KiraShowroomMagneticOutfit';
    this.bodyPosAttr = bodyGeomMm.getAttribute('position') as THREE.BufferAttribute;
    this.bodySkinIndex = bodySkinIndex;
    this.bodySkinWeight = bodySkinWeight;
    this.boneIndexByName = boneIndexByName;
    this.skeleton = skeleton;

    const proxy = buildBodyProxyShell(bodyGeomMm);
    this.bodyProxy = proxy.shell;
    this.torsoTable = proxy.torsoTable;
    this.shoulderTable = proxy.shoulderTable;

    this.tankShell = createTankTopShell();
    this.shortsShell = createShortsShell();

    this.linenTex = createLinenWeaveDataTexture(maxAniso);
    this.twillTex = createDenimTwillDataTexture(maxAniso);

    this.regataUpperMat = createKiraGarmentCelMaterial('regata_upper', this.linenTex, THREE.FrontSide, {
      vertexColors: true,
      roughness: 0.84,
      sheen: 0.44,
      sheenColorHex: 0xffffff,
      shadowTint: [0.76, 0.74, 0.84],
      specTint: [0.22, 0.20, 0.19],
      specStrength: 0.16,
      isClothSway: true,
      polygonOffsetFactor: -1,
    });
    this.regataLowerOuterMat = createKiraGarmentCelMaterial('regata_lower_out', this.linenTex, THREE.FrontSide, {
      vertexColors: true,
      roughness: 0.84,
      sheen: 0.44,
      sheenColorHex: 0xffffff,
      shadowTint: [0.76, 0.74, 0.84],
      specTint: [0.22, 0.20, 0.19],
      specStrength: 0.16,
      isClothSway: true,
      polygonOffsetFactor: -1,
    });
    this.regataLowerInnerMat = createKiraGarmentCelMaterial('regata_lower_in', this.linenTex, THREE.BackSide, {
      vertexColors: true,
      roughness: 0.94,
      sheen: 0.18,
      sheenColorHex: 0xd1d5db,
      shadowTint: [0.68, 0.68, 0.76],
      specTint: [0.08, 0.08, 0.10],
      specStrength: 0.06,
      isClothSway: true,
      polygonOffsetFactor: 0,
    });

    this.shortsOuterMat = createKiraGarmentCelMaterial('shorts_outer', this.twillTex, THREE.FrontSide, {
      vertexColors: true,
      roughness: 0.88,
      sheen: 0.25,
      sheenColorHex: 0xdbeafe,
      shadowTint: [0.70, 0.74, 0.86],
      specTint: [0.18, 0.20, 0.26],
      specStrength: 0.18,
      isClothSway: false,
      polygonOffsetFactor: -1,
    });
    this.shortsInnerMat = createKiraGarmentCelMaterial('shorts_inner', this.twillTex, THREE.BackSide, {
      vertexColors: true,
      roughness: 0.94,
      sheen: 0.12,
      sheenColorHex: 0x94a3b8,
      shadowTint: [0.62, 0.66, 0.76],
      specTint: [0.06, 0.07, 0.10],
      specStrength: 0.05,
      isClothSway: false,
      polygonOffsetFactor: 0,
    });

    // Procedural faceted gem magnetic pins (zero primitive spheres!)
    this.pinGeo = buildProceduralGemGeometry(0.0068);
    this.pinRingGeo = buildProceduralGemGeometry(0.0092);
    this.pinMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pinRingMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.BackSide });
    const maxPins = 24;
    this.pinMesh = new THREE.InstancedMesh(this.pinGeo, this.pinMat, maxPins);
    this.pinRingMesh = new THREE.InstancedMesh(this.pinRingGeo, this.pinRingMat, maxPins);
    this.pinMesh.count = 0;
    this.pinRingMesh.count = 0;
    this.pinMesh.frustumCulled = false;
    this.pinRingMesh.frustumCulled = false;
    this.pinMesh.renderOrder = 22;
    this.pinRingMesh.renderOrder = 21;
    this.pinMesh.visible = false;
    this.pinRingMesh.visible = false;
    this.group.add(this.pinRingMesh);
    this.group.add(this.pinMesh);
  }

  private sampleClosestSkin(
    xMm: number,
    yMm: number,
    zMm: number,
    table: ClosestTriTable,
    isStrap: boolean,
  ): { idx: [number, number, number, number]; w: [number, number, number, number] } {
    const tris = table.tris;
    const nTris = tris.length / 3;
    const pos = this.bodyPosAttr;
    let bestD2 = 1e18;
    let bestTri = 0;
    let bu = 1;
    let bv = 0;
    let bw = 0;

    for (let t = 0; t < nTris; t++) {
      const dx = table.cx[t] - xMm;
      const dy = table.cy[t] - yMm;
      const dz = table.cz[t] - zMm;
      const cd2 = dx * dx + dy * dy + dz * dz;
      if (cd2 > bestD2 + 12000) continue;

      const i0 = tris[t * 3];
      const i1 = tris[t * 3 + 1];
      const i2 = tris[t * 3 + 2];
      const [u, v, w, d2] = closestPointOnTriBarycentric(
        xMm,
        yMm,
        zMm,
        pos.getX(i0),
        pos.getY(i0),
        pos.getZ(i0),
        pos.getX(i1),
        pos.getY(i1),
        pos.getZ(i1),
        pos.getX(i2),
        pos.getY(i2),
        pos.getZ(i2),
      );
      if (d2 < bestD2) {
        bestD2 = d2;
        bestTri = t;
        bu = u;
        bv = v;
        bw = w;
      }
    }

    const triOff = bestTri * 3;
    const i0 = tris[triOff];
    const i1 = tris[triOff + 1];
    const i2 = tris[triOff + 2];
    const verts = [i0, i1, i2];
    const bWeights = [bu, bv, bw];

    const uArmL = this.boneIndexByName['upperArm_L'] ?? -1;
    const uArmR = this.boneIndexByName['upperArm_R'] ?? -1;
    const chestIdx = this.boneIndexByName['chest'] ?? 0;

    const slots: Array<{ bone: number; w: number }> = [];
    const add = (bone: number, w: number) => {
      if (w <= 0.0005) return;
      for (let s = 0; s < slots.length; s++) {
        if (slots[s].bone === bone) {
          slots[s].w += w;
          return;
        }
      }
      slots.push({ bone, w });
    };

    for (let vi = 0; vi < 3; vi++) {
      const bW = bWeights[vi];
      if (bW <= 1e-4) continue;
      const base4 = verts[vi] * 4;
      for (let k = 0; k < 4; k++) {
        let bone = this.bodySkinIndex[base4 + k];
        let w = this.bodySkinWeight[base4 + k] * bW;
        if (bone === uArmL || bone === uArmR) {
          if (!isStrap) {
            // Keep body tank top strictly anchored to chest/torso rather than getting pulled by arms
            w *= yMm > 1270 ? 0.15 : 0.0;
            add(chestIdx, this.bodySkinWeight[base4 + k] * bW - w);
          } else {
            // Cap strap arm weight gently so straps follow clavicle smoothly when raising arms
            const kept = w * 0.28;
            add(chestIdx, w - kept);
            w = kept;
          }
        }
        add(bone, w);
      }
    }

    slots.sort((a, b) => b.w - a.w);
    while (slots.length < 4) slots.push({ bone: chestIdx, w: 0 });
    const sum = slots[0].w + slots[1].w + slots[2].w + slots[3].w || 1;
    return {
      idx: [slots[0].bone, slots[1].bone, slots[2].bone, slots[3].bone],
      w: [slots[0].w / sum, slots[1].w / sum, slots[2].w / sum, slots[3].w / sum],
    };
  }

  private disposeRegataMeshes(): void {
    const meshes = [this.regataUpperMesh, this.regataLowerOuterMesh, this.regataLowerInnerMesh];
    for (const m of meshes) {
      if (m) this.group.remove(m);
    }
    this.regataUpperMesh = null;
    this.regataLowerOuterMesh = null;
    this.regataLowerInnerMesh = null;
    this.regataSharedGeom?.dispose();
    this.regataUpperGeom?.dispose();
    this.regataLowerGeom?.dispose();
    this.regataSharedGeom = null;
    this.regataUpperGeom = null;
    this.regataLowerGeom = null;
    this.regataColorSets = null;
  }

  private disposeShortsMeshes(): void {
    if (this.shortsOuterMesh) this.group.remove(this.shortsOuterMesh);
    if (this.shortsInnerMesh) this.group.remove(this.shortsInnerMesh);
    this.shortsOuterMesh = null;
    this.shortsInnerMesh = null;
    this.shortsGeom?.dispose();
    this.shortsGeom = null;
    this.shortsColorSets = null;
  }

  private rebuildRegata(clothState: ClothingLayerState, shortsEnabled: boolean): void {
    this.disposeRegataMeshes();

    const safeState: ClothingLayerState = {
      ...clothState,
      enabled: true,
      breeze: 0, // Dynamic GPU shader drives continuous breeze cleanly
    };
    updateTankTopPose(
      this.tankShell,
      this.bodyProxy,
      'idle',
      0,
      DEFAULT_MORPHS,
      DEFAULT_SKIN_LAYER,
      safeState,
      shortsEnabled,
    );

    const verts = this.tankShell.verts;
    const faces = this.tankShell.faces;
    const vNorms = this.tankShell.vNorms;
    const V = verts.length;

    // Identify interior strap vertices (`V >= 48 * 14 = 672`)
    const torsoVertCount = 48 * 14;
    const posM = new Float32Array(V * 3);
    const restPosMm = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const uvArr = new Float32Array(V * 2);
    const sIdx = new Uint16Array(V * 4);
    const sW = new Float32Array(V * 4);
    const trimVertWeight = new Float32Array(V);

    for (let fi = 0; fi < faces.length; fi++) {
      if (this.tankShell.fTrimTag[fi]) {
        const fv = faces[fi].v;
        for (let k = 0; k < fv.length; k++) trimVertWeight[fv[k]] = 1;
      }
    }

    for (let i = 0; i < V; i++) {
      const sv = verts[i];
      const [xMm, yMm, zMm] = srToMm(sv.x, sv.y, sv.z);
      const i3 = i * 3;
      restPosMm[i3] = xMm;
      restPosMm[i3 + 1] = yMm;
      restPosMm[i3 + 2] = zMm;

      posM[i3] = xMm * WORLD_SCALE;
      posM[i3 + 1] = yMm * WORLD_SCALE;
      posM[i3 + 2] = zMm * WORLD_SCALE;

      normArr[i3] = vNorms[i3];
      normArr[i3 + 1] = vNorms[i3 + 1];
      normArr[i3 + 2] = vNorms[i3 + 2];

      if (i < torsoVertCount) {
        const col = i % 48;
        const row = Math.floor(i / 48);
        uvArr[i * 2] = col / 48;
        uvArr[i * 2 + 1] = row / 14;
      } else {
        uvArr[i * 2] = (xMm + 160) / 320;
        uvArr[i * 2 + 1] = (zMm + 120) / 240;
      }

      const isStrap = i >= torsoVertCount || yMm >= 1295;
      const skin = this.sampleClosestSkin(
        xMm,
        yMm,
        zMm,
        isStrap ? this.shoulderTable : this.torsoTable,
        isStrap,
      );
      const i4 = i * 4;
      sIdx[i4] = skin.idx[0];
      sIdx[i4 + 1] = skin.idx[1];
      sIdx[i4 + 2] = skin.idx[2];
      sIdx[i4 + 3] = skin.idx[3];
      sW[i4] = skin.w[0];
      sW[i4 + 1] = skin.w[1];
      sW[i4 + 2] = skin.w[2];
      sW[i4 + 3] = skin.w[3];
    }

    const upperTris: number[] = [];
    const lowerTris: number[] = [];
    for (let fi = 0; fi < faces.length; fi++) {
      const fv = faces[fi].v;
      const dst = this.tankShell.fSingleSided[fi] === 1 ? upperTris : lowerTris;
      for (let k = 1; k < fv.length - 1; k++) {
        dst.push(fv[0], fv[k], fv[k + 1]);
      }
    }

    const pintadoCols = new Float32Array(V * 3);
    const argilaCols = new Float32Array(V * 3);
    const zonasCols = new Float32Array(V * 3);
    const dogCols = new Float32Array(V * 3);

    const zoneOuter = new THREE.Color('#2dd4bf').convertSRGBToLinear();
    const zoneTrim = new THREE.Color('#f59e0b').convertSRGBToLinear();
    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const tw = trimVertWeight[i];
      argilaCols[i3] = 0.72 * (1 - tw * 0.08);
      argilaCols[i3 + 1] = 0.65 * (1 - tw * 0.08);
      argilaCols[i3 + 2] = 0.59 * (1 - tw * 0.08);
      zonasCols[i3] = tw > 0.5 ? zoneTrim.r : zoneOuter.r;
      zonasCols[i3 + 1] = tw > 0.5 ? zoneTrim.g : zoneOuter.g;
      zonasCols[i3 + 2] = tw > 0.5 ? zoneTrim.b : zoneOuter.b;
      const edgeRim = clamp01(1 - Math.abs(normArr[i3 + 2]));
      const d = clamp(0.92 * (1 - edgeRim * 0.25) - tw * 0.12, 0.15, 0.96);
      dogCols[i3] = d;
      dogCols[i3 + 1] = d * 0.98;
      dogCols[i3 + 2] = d * 0.96;
    }

    this.regataColorSets = {
      pintado: pintadoCols,
      argila: argilaCols,
      zonas: zonasCols,
      dog: dogCols,
    };

    const makeGeomWithIndex = (
      tris: number[],
      colorBuf: Float32Array,
      posAttr: THREE.BufferAttribute,
      restAttr: THREE.BufferAttribute,
      normAttr: THREE.BufferAttribute,
      uvAttr: THREE.BufferAttribute,
      sIdxAttr: THREE.Uint16BufferAttribute,
      sWAttr: THREE.Float32BufferAttribute,
    ) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', posAttr);
      g.setAttribute('aRestPosMm', restAttr);
      g.setAttribute('normal', normAttr);
      g.setAttribute('uv', uvAttr);
      g.setAttribute('color', new THREE.BufferAttribute(colorBuf, 3));
      g.setAttribute('skinIndex', sIdxAttr);
      g.setAttribute('skinWeight', sWAttr);
      g.setIndex(tris);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    };

    const posAttr = new THREE.Float32BufferAttribute(posM, 3);
    const restAttr = new THREE.Float32BufferAttribute(restPosMm, 3);
    const normAttr = new THREE.Float32BufferAttribute(normArr, 3);
    const uvAttr = new THREE.Float32BufferAttribute(uvArr, 2);
    const sIdxAttr = new THREE.Uint16BufferAttribute(sIdx, 4);
    const sWAttr = new THREE.Float32BufferAttribute(sW, 4);

    // Separate trim attribute so we can re-color instantly on palette swap without topology rebuild
    this.regataUpperGeom = makeGeomWithIndex(
      upperTris,
      new Float32Array(pintadoCols),
      posAttr,
      restAttr,
      normAttr,
      uvAttr,
      sIdxAttr,
      sWAttr,
    );
    this.regataUpperGeom.userData.trimWeight = trimVertWeight;

    this.regataLowerGeom = makeGeomWithIndex(
      lowerTris,
      new Float32Array(pintadoCols),
      posAttr,
      restAttr,
      normAttr,
      uvAttr,
      sIdxAttr,
      sWAttr,
    );
    this.regataLowerGeom.userData.trimWeight = trimVertWeight;

    this.regataUpperMesh = new THREE.SkinnedMesh(this.regataUpperGeom, this.regataUpperMat);
    this.regataUpperMesh.name = 'KiraShowroomRegataUpper';
    this.regataUpperMesh.castShadow = true;
    this.regataUpperMesh.receiveShadow = true;
    this.regataUpperMesh.frustumCulled = false;
    this.regataUpperMesh.bind(this.skeleton);
    this.group.add(this.regataUpperMesh);

    this.regataLowerOuterMesh = new THREE.SkinnedMesh(this.regataLowerGeom, this.regataLowerOuterMat);
    this.regataLowerOuterMesh.name = 'KiraShowroomRegataLowerOuter';
    this.regataLowerOuterMesh.castShadow = true;
    this.regataLowerOuterMesh.receiveShadow = true;
    this.regataLowerOuterMesh.frustumCulled = false;
    this.regataLowerOuterMesh.bind(this.skeleton);
    this.group.add(this.regataLowerOuterMesh);

    this.regataLowerInnerMesh = new THREE.SkinnedMesh(this.regataLowerGeom, this.regataLowerInnerMat);
    this.regataLowerInnerMesh.name = 'KiraShowroomRegataLowerInner';
    this.regataLowerInnerMesh.receiveShadow = true;
    this.regataLowerInnerMesh.frustumCulled = false;
    this.regataLowerInnerMesh.bind(this.skeleton);
    this.group.add(this.regataLowerInnerMesh);

    // Record skinned magnetic pin anchors mapped onto the exact 18 pins from clothLayer.ts
    const newAnchors: SkinnedPinAnchor[] = [];
    for (let p = 0; p < this.tankShell.magneticPins.length; p++) {
      const mp = this.tankShell.magneticPins[p];
      let bestVi = 0;
      let bestD2 = 1e18;
      for (let i = 0; i < V; i++) {
        const sv = verts[i];
        const dx = sv.x - mp.x;
        const dy = sv.y - mp.y;
        const dz = sv.z - mp.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestVi = i;
        }
      }
      const b3 = bestVi * 3;
      const b4 = bestVi * 4;
      newAnchors.push({
        restMm: [restPosMm[b3], restPosMm[b3 + 1], restPosMm[b3 + 2]],
        norm: [mp.nx, mp.ny, mp.nz],
        zone: mp.zone,
        sIdx: [sIdx[b4], sIdx[b4 + 1], sIdx[b4 + 2], sIdx[b4 + 3]],
        sW: [sW[b4], sW[b4 + 1], sW[b4 + 2], sW[b4 + 3]],
      });
    }
    this.pinAnchors = newAnchors;
    this.lastRegataColor = '';
  }

  private rebuildShorts(shortsState: ShortsLayerState): void {
    this.disposeShortsMeshes();

    const safeState: ShortsLayerState = {
      ...shortsState,
      enabled: true,
    };
    updateShortsPose(this.shortsShell, this.bodyProxy, 'idle', 0, safeState);

    const verts = this.shortsShell.verts;
    const faces = this.shortsShell.faces;
    const vNorms = this.shortsShell.vNorms;
    const V = verts.length;
    if (V === 0 || faces.length === 0) return;

    const posM = new Float32Array(V * 3);
    const restPosMm = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const sIdx = new Uint16Array(V * 4);
    const sW = new Float32Array(V * 4);

    const triA = this.shortsShell._triA;
    const triB = this.shortsShell._triB;
    const triC = this.shortsShell._triC;
    const wA = this.shortsShell._wA;
    const wB = this.shortsShell._wB;
    const wC = this.shortsShell._wC;
    const restXSr = this.shortsShell._restX;
    const restYSr = this.shortsShell._restY;

    const chestIdx = this.boneIndexByName['chest'] ?? 0;

    for (let i = 0; i < V; i++) {
      const sv = verts[i];
      const i3 = i * 3;
      let [xMm, yMm, zMm] = srToMm(sv.x, sv.y, sv.z);
      const rxMm = restXSr[i] * SR_SCALE;
      const ryMm = restYSr[i] * SR_SCALE + SR_Y0;

      // Subtle outer-shell clearance (+0.65 mm) prevents thigh curvature chord poke-through at shorter hems
      if (this.shortsShell._lipKind[i] === 0) {
        xMm += vNorms[i3] * 0.65;
        yMm += vNorms[i3 + 1] * 0.65;
        zMm += vNorms[i3 + 2] * 0.65;
      }

      // Preserve crisp inner-thigh gap along X = 0 midline even when fit is snug/relaxed
      if (ryMm < 835 && Math.abs(rxMm) < 42) {
        if (rxMm > 0.5) xMm = Math.max(xMm, Math.min(rxMm * 0.85, 1.8));
        else if (rxMm < -0.5) xMm = Math.min(xMm, -Math.min(-rxMm * 0.85, 1.8));
      }
      restPosMm[i3] = xMm;
      restPosMm[i3 + 1] = yMm;
      restPosMm[i3 + 2] = zMm;

      posM[i3] = xMm * WORLD_SCALE;
      posM[i3 + 1] = yMm * WORLD_SCALE;
      posM[i3 + 2] = zMm * WORLD_SCALE;

      normArr[i3] = vNorms[i3];
      normArr[i3 + 1] = vNorms[i3 + 1];
      normArr[i3 + 2] = vNorms[i3 + 2];

      // Exact barycentric skin transfer directly from parent body vertices!
      const ia = triA[i];
      const ib = triB[i];
      const ic = triC[i];
      const bWeights = [wA[i], wB[i], wC[i]];
      const bVerts = [ia, ib, ic];
      const slots: Array<{ bone: number; w: number }> = [];
      const add = (bone: number, w: number) => {
        if (w <= 0.0005) return;
        for (let s = 0; s < slots.length; s++) {
          if (slots[s].bone === bone) {
            slots[s].w += w;
            return;
          }
        }
        slots.push({ bone, w });
      };
      for (let vi = 0; vi < 3; vi++) {
        const bw = bWeights[vi];
        if (bw <= 1e-4) continue;
        const base4 = bVerts[vi] * 4;
        for (let k = 0; k < 4; k++) {
          add(this.bodySkinIndex[base4 + k], this.bodySkinWeight[base4 + k] * bw);
        }
      }
      slots.sort((a, b) => b.w - a.w);
      while (slots.length < 4) slots.push({ bone: chestIdx, w: 0 });
      const sum = slots[0].w + slots[1].w + slots[2].w + slots[3].w || 1;
      const i4 = i * 4;
      sIdx[i4] = slots[0].bone;
      sIdx[i4 + 1] = slots[1].bone;
      sIdx[i4 + 2] = slots[2].bone;
      sIdx[i4 + 3] = slots[3].bone;
      sW[i4] = slots[0].w / sum;
      sW[i4 + 1] = slots[1].w / sum;
      sW[i4 + 2] = slots[2].w / sum;
      sW[i4 + 3] = slots[3].w / sum;
    }

    const triIndices: number[] = [];
    for (let fi = 0; fi < faces.length; fi++) {
      const fv = faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
    }

    const pintadoCols = new Float32Array(V * 3);
    const argilaCols = new Float32Array(V * 3);
    const zonasCols = new Float32Array(V * 3);
    const dogCols = new Float32Array(V * 3);

    const zDenim = new THREE.Color('#6366f1').convertSRGBToLinear();
    const zStitch = new THREE.Color('#f59e0b').convertSRGBToLinear();
    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const shade = this.shortsShell.vShade[i];
      const st = this.shortsShell.vStitch[i];
      argilaCols[i3] = 0.66 * shade;
      argilaCols[i3 + 1] = 0.60 * shade;
      argilaCols[i3 + 2] = 0.56 * shade;
      zonasCols[i3] = zDenim.r * (1 - st * 0.5) + zStitch.r * (st * 0.5);
      zonasCols[i3 + 1] = zDenim.g * (1 - st * 0.5) + zStitch.g * (st * 0.5);
      zonasCols[i3 + 2] = zDenim.b * (1 - st * 0.5) + zStitch.b * (st * 0.5);
      const edgeRim = clamp01(1 - Math.abs(normArr[i3 + 2]));
      const d = clamp(0.88 * (1 - edgeRim * 0.25) * shade, 0.14, 0.96);
      dogCols[i3] = d;
      dogCols[i3 + 1] = d * 0.98;
      dogCols[i3 + 2] = d * 0.96;
    }

    this.shortsColorSets = {
      pintado: pintadoCols,
      argila: argilaCols,
      zonas: zonasCols,
      dog: dogCols,
    };

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posM, 3));
    g.setAttribute('aRestPosMm', new THREE.Float32BufferAttribute(restPosMm, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.shortsShell.uvs), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pintadoCols), 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
    g.setIndex(triIndices);
    g.computeBoundingBox();
    g.computeBoundingSphere();

    this.shortsGeom = g;

    this.shortsOuterMesh = new THREE.SkinnedMesh(g, this.shortsOuterMat);
    this.shortsOuterMesh.name = 'KiraShowroomShortsOuter';
    this.shortsOuterMesh.castShadow = true;
    this.shortsOuterMesh.receiveShadow = true;
    this.shortsOuterMesh.frustumCulled = false;
    this.shortsOuterMesh.bind(this.skeleton);
    this.group.add(this.shortsOuterMesh);

    this.shortsInnerMesh = new THREE.SkinnedMesh(g, this.shortsInnerMat);
    this.shortsInnerMesh.name = 'KiraShowroomShortsInner';
    this.shortsInnerMesh.receiveShadow = true;
    this.shortsInnerMesh.frustumCulled = false;
    this.shortsInnerMesh.bind(this.skeleton);
    this.group.add(this.shortsInnerMesh);

    this.lastShortsColor = '';
  }

  private refreshRegataColors(clothState: ClothingLayerState, visualMode: KiraVisualMode): void {
    if (!this.regataUpperGeom || !this.regataLowerGeom || !this.regataColorSets) return;
    const cPal = CLOTH_PALETTES[clothState.color] || CLOTH_PALETTES.terracota;

    const mainCol = _tmpColor.setRGB(
      (cPal.lit[0] * 0.68 + cPal.mid[0] * 0.32) / 255,
      (cPal.lit[1] * 0.68 + cPal.mid[1] * 0.32) / 255,
      (cPal.lit[2] * 0.68 + cPal.mid[2] * 0.32) / 255,
      THREE.SRGBColorSpace,
    );
    const trimCol = _tmpColor2.setRGB(
      cPal.trim[0] / 255,
      cPal.trim[1] / 255,
      cPal.trim[2] / 255,
      THREE.SRGBColorSpace,
    );

    const trimW = this.regataUpperGeom.userData.trimWeight as Float32Array;
    const pArr = this.regataColorSets.pintado;
    const V = trimW.length;
    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const t = trimW[i] * 0.45;
      pArr[i3] = mainCol.r * (1 - t) + trimCol.r * t;
      pArr[i3 + 1] = mainCol.g * (1 - t) + trimCol.g * t;
      pArr[i3 + 2] = mainCol.b * (1 - t) + trimCol.b * t;
    }

    const innerColor = new THREE.Color().setRGB(
      cPal.inner[0] / 255,
      cPal.inner[1] / 255,
      cPal.inner[2] / 255,
      THREE.SRGBColorSpace,
    );
    this.regataLowerInnerMat.color.copy(innerColor);

    this.applyColorAttribute(this.regataUpperGeom, this.regataColorSets, visualMode);
    this.applyColorAttribute(this.regataLowerGeom, this.regataColorSets, visualMode);
  }

  private refreshShortsColors(shortsState: ShortsLayerState, visualMode: KiraVisualMode): void {
    if (!this.shortsGeom || !this.shortsColorSets) return;
    const sPal = SHORTS_PALETTES[shortsState.color] || SHORTS_PALETTES.jeans;
    this.shortsOuterMat.roughness = sPal.roughness;
    this.shortsOuterMat.sheen = sPal.sheen;
    this.shortsInnerMat.color.setRGB(
      sPal.inner[0] / 255,
      sPal.inner[1] / 255,
      sPal.inner[2] / 255,
      THREE.SRGBColorSpace,
    );

    const baseR = (sPal.lit[0] * 0.56 + sPal.mid[0] * 0.44) / 255;
    const baseG = (sPal.lit[1] * 0.56 + sPal.mid[1] * 0.44) / 255;
    const baseB = (sPal.lit[2] * 0.56 + sPal.mid[2] * 0.44) / 255;
    const pArr = this.shortsColorSets.pintado;
    const vShade = this.shortsShell.vShade;
    const vStitch = this.shortsShell.vStitch;
    const V = vShade.length;

    for (let i = 0; i < V; i++) {
      _tmpColor.setRGB(baseR, baseG, baseB, THREE.SRGBColorSpace);
      _tmpColor.multiplyScalar(vShade[i]);
      if (vStitch[i] > 0.02) {
        _tmpColor2.setRGB(
          sPal.stitch[0] / 255,
          sPal.stitch[1] / 255,
          sPal.stitch[2] / 255,
          THREE.SRGBColorSpace,
        );
        _tmpColor.lerp(_tmpColor2, vStitch[i] * 0.58);
      }
      const i3 = i * 3;
      pArr[i3] = _tmpColor.r;
      pArr[i3 + 1] = _tmpColor.g;
      pArr[i3 + 2] = _tmpColor.b;
    }

    this.applyColorAttribute(this.shortsGeom, this.shortsColorSets, visualMode);
  }

  private applyColorAttribute(
    geom: THREE.BufferGeometry,
    sets: Record<'pintado' | 'argila' | 'zonas' | 'dog', Float32Array>,
    visualMode: KiraVisualMode,
  ): void {
    const colAttr = geom.getAttribute('color') as THREE.BufferAttribute;
    const arr = colAttr.array as Float32Array;
    if (visualMode === 'normal') {
      const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < norm.count; i++) {
        const i3 = i * 3;
        arr[i3] = norm.getX(i) * 0.5 + 0.5;
        arr[i3 + 1] = norm.getY(i) * 0.5 + 0.5;
        arr[i3 + 2] = norm.getZ(i) * 0.5 + 0.5;
      }
    } else {
      arr.set(sets[visualMode]);
    }
    colAttr.needsUpdate = true;
  }

  public sync(
    clothState: ClothingLayerState,
    shortsState: ShortsLayerState,
    outfitVisible: boolean,
    visualMode: KiraVisualMode,
    wireframe: boolean,
  ): void {
    const showRegata = outfitVisible && clothState.enabled;
    const showShorts = outfitVisible && shortsState.enabled;

    const rTopoSig = `${clothState.looseness.toFixed(2)}_${clothState.necklineStyle}_${clothState.necklineDepth.toFixed(2)}_${shortsState.enabled ? 1 : 0}`;
    if (showRegata && (rTopoSig !== this.lastRegataTopoSig || !this.regataUpperMesh)) {
      this.rebuildRegata(clothState, shortsState.enabled);
      this.lastRegataTopoSig = rTopoSig;
    }

    const sTopoSig = `${shortsState.length.toFixed(2)}_${shortsState.rise.toFixed(2)}_${shortsState.fit.toFixed(2)}`;
    if (showShorts && (sTopoSig !== this.lastShortsTopoSig || !this.shortsOuterMesh)) {
      this.rebuildShorts(shortsState);
      this.lastShortsTopoSig = sTopoSig;
    }

    if (showRegata && (this.lastRegataColor !== clothState.color || this.lastVisualMode !== visualMode)) {
      this.refreshRegataColors(clothState, visualMode);
      this.lastRegataColor = clothState.color;
    }

    if (showShorts && (this.lastShortsColor !== shortsState.color || this.lastVisualMode !== visualMode)) {
      this.refreshShortsColors(shortsState, visualMode);
      this.lastShortsColor = shortsState.color;
    }

    this.lastVisualMode = visualMode;
    this.lastWireframe = wireframe;

    if (this.regataUpperMesh) this.regataUpperMesh.visible = showRegata;
    if (this.regataLowerOuterMesh) this.regataLowerOuterMesh.visible = showRegata;
    if (this.regataLowerInnerMesh) this.regataLowerInnerMesh.visible = showRegata;
    if (this.shortsOuterMesh) this.shortsOuterMesh.visible = showShorts;
    if (this.shortsInnerMesh) this.shortsInnerMesh.visible = showShorts;

    const mats = [
      this.regataUpperMat,
      this.regataLowerOuterMat,
      this.regataLowerInnerMat,
      this.shortsOuterMat,
      this.shortsInnerMat,
    ];
    for (const m of mats) {
      m.wireframe = wireframe;
      if (visualMode === 'normal') {
        m.emissive.setRGB(0.10, 0.10, 0.10);
        m.emissiveIntensity = 0.28;
      } else {
        m.emissive.setRGB(0, 0, 0);
        m.emissiveIntensity = 0;
      }
      const u = m.userData.kiraOutfitUniforms as KiraClothMaterialUniforms | undefined;
      if (u) u.uCelMode.value = visualMode === 'pintado' ? 1.0 : 0.0;
    }

    const showPins = showRegata && clothState.showMagneticPins && this.pinAnchors.length > 0;
    this.pinMesh.visible = showPins;
    this.pinRingMesh.visible = showPins;

    const rTris = showRegata ? this.tankShell.faces.length * 2 : 0;
    const sTris = showShorts ? this.shortsShell.faces.length : 0;
    this.triangleCount = rTris + sTris;
  }

  public syncLighting(lightAngleDeg: number, shadowStrength: number, visualMode: KiraVisualMode): void {
    const azRad = (lightAngleDeg * Math.PI) / 180;
    const elevRad = (26 * Math.PI) / 180;
    const lx = Math.sin(azRad) * Math.cos(elevRad);
    const ly = Math.sin(elevRad);
    const lz = Math.cos(azRad) * Math.cos(elevRad);
    const celActive = visualMode === 'pintado' ? 1.0 : 0.0;

    const mats = [
      this.regataUpperMat,
      this.regataLowerOuterMat,
      this.regataLowerInnerMat,
      this.shortsOuterMat,
      this.shortsInnerMat,
    ];
    for (const m of mats) {
      const u = m.userData.kiraOutfitUniforms as KiraClothMaterialUniforms | undefined;
      if (!u) continue;
      u.uKeyLightDir.value.set(lx, ly, lz).normalize();
      u.uShadowStrength.value = shadowStrength;
      u.uCelMode.value = celActive;
    }
  }

  public stepFrame(
    timeSec: number,
    walkWeight: number,
    clothState: ClothingLayerState,
    outfitVisible: boolean,
  ): void {
    const mats = [this.regataUpperMat, this.regataLowerOuterMat, this.regataLowerInnerMat];
    for (const m of mats) {
      const u = m.userData.kiraOutfitUniforms as KiraClothMaterialUniforms | undefined;
      if (!u) continue;
      u.uClothTime.value = timeSec;
      u.uClothBreeze.value = clothState.breeze;
      u.uClothLooseness.value = clothState.looseness;
      u.uClothWalk.value = walkWeight;
    }

    const showPins = outfitVisible && clothState.enabled && clothState.showMagneticPins && this.pinAnchors.length > 0;
    if (!showPins) {
      this.pinMesh.visible = false;
      this.pinRingMesh.visible = false;
      return;
    }

    // Make sure skeleton boneMatrices match current animated bone pose
    this.skeleton.update();
    const boneMats = this.skeleton.boneMatrices;
    if (!boneMats) return;
    const nPins = Math.min(24, this.pinAnchors.length);
    this.pinMesh.count = nPins;
    this.pinRingMesh.count = nPins;

    for (let i = 0; i < nPins; i++) {
      const p = this.pinAnchors[i];
      _tmpV.set(p.restMm[0] * WORLD_SCALE, p.restMm[1] * WORLD_SCALE, p.restMm[2] * WORLD_SCALE);
      _tmpN.set(p.norm[0], p.norm[1], p.norm[2]).normalize();
      _tmpAcc.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = p.sW[k];
        if (w <= 1e-4) continue;
        const mOff = p.sIdx[k] * 16;
        _tmpMat.fromArray(boneMats, mOff);
        const sx = _tmpV.x;
        const sy = _tmpV.y;
        const sz = _tmpV.z;
        const e = _tmpMat.elements;
        _tmpAcc.x += (e[0] * sx + e[4] * sy + e[8] * sz + e[12]) * w;
        _tmpAcc.y += (e[1] * sx + e[5] * sy + e[9] * sz + e[13]) * w;
        _tmpAcc.z += (e[2] * sx + e[6] * sy + e[10] * sz + e[14]) * w;
      }
      _tmpAcc.addScaledVector(_tmpN, 0.0046);
      _tmpMat.compose(_tmpAcc, _tmpQuat, _tmpScale);
      this.pinMesh.setMatrixAt(i, _tmpMat);
      this.pinRingMesh.setMatrixAt(i, _tmpMat);
      _tmpColor.setHex(PIN_ZONE_COLORS[p.zone] ?? 0x38bdf8);
      this.pinMesh.setColorAt(i, _tmpColor);
    }

    this.pinMesh.instanceMatrix.needsUpdate = true;
    this.pinRingMesh.instanceMatrix.needsUpdate = true;
    if (this.pinMesh.instanceColor) this.pinMesh.instanceColor.needsUpdate = true;
    this.pinMesh.visible = true;
    this.pinRingMesh.visible = true;
  }

  public getPinPositionsWorld(): Array<{ zone: MagneticPin['zone']; x: number; y: number; z: number }> {
    const out: Array<{ zone: MagneticPin['zone']; x: number; y: number; z: number }> = [];
    for (let i = 0; i < this.pinAnchors.length; i++) {
      const p = this.pinAnchors[i];
      out.push({
        zone: p.zone,
        x: p.restMm[0] * WORLD_SCALE,
        y: p.restMm[1] * WORLD_SCALE,
        z: p.restMm[2] * WORLD_SCALE,
      });
    }
    return out;
  }

  public getShortsBoundsY(): { minY: number; maxY: number } | null {
    if (!this.shortsGeom) return null;
    const pos = this.shortsGeom.getAttribute('position') as THREE.BufferAttribute;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return Number.isFinite(minY) ? { minY, maxY } : null;
  }

  public dispose(): void {
    this.disposeRegataMeshes();
    this.disposeShortsMeshes();
    this.linenTex.dispose();
    this.twillTex.dispose();
    this.regataUpperMat.dispose();
    this.regataLowerOuterMat.dispose();
    this.regataLowerInnerMat.dispose();
    this.shortsOuterMat.dispose();
    this.shortsInnerMat.dispose();
    this.pinGeo.dispose();
    this.pinRingGeo.dispose();
    this.pinMat.dispose();
    this.pinRingMat.dispose();
  }
}
