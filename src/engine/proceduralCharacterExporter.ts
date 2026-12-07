import {
  computeAnimeSkinVertexColor,
  type AnimeFaceFinishBundle,
} from './proceduralAnimeFaceFinish';
import type { ProceduralHeadParams, ProceduralHeadResult } from './proceduralHeadEngine';
import type { ProceduralHairContext } from './proceduralShoulderHair';
import type { MageOutfitShell } from './mageOutfitLayer';
import type {
  PackedMaterialEntry,
  PackedMaterialGroup,
  PackedMeshJSON,
  PackedTextureEntry,
} from './types';

export interface GenericExportMeshPart {
  name: string;
  materialKind: 'fabric' | 'leather' | 'metal' | 'crystal';
  pos: Float32Array;
  colors: Float32Array; // 0..1 sRGB per vertex
  indices: Uint16Array | Uint32Array;
  visible: boolean;
}

export interface PackProceduralCharacterInput {
  sourceFile: string;
  headData: ProceduralHeadResult;
  animeFinish: AnimeFaceFinishBundle;
  params: ProceduralHeadParams;
  hairCtx?: ProceduralHairContext | null;
  hairEnabled?: boolean;
  mageOutfit?: MageOutfitShell | null;
  mageOutfitEnabled?: boolean;
  casualParts?: GenericExportMeshPart[] | null;
  casualOutfitEnabled?: boolean;
  eyeTextureDataUri?: string | null;
  targetFloorY?: number;
  targetHeight?: number;
}

const STUDIO_FLOOR_Y = -412.0;
const STUDIO_STATURE = 516.0;

/**
 * Generates a lightweight 3D eyeball UV sphere with golden-amber iris shading baked directly
 * into vertex colors (works identically in browser AND headless Node without canvas dependency;
 * if an eyeTextureDataUri is provided from the browser, UVs map cleanly to it too!).
 */
function buildGoldenEyeMesh(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  useTexture: boolean
): {
  pos: number[];
  uv: number[];
  vc: number[];
  tris: number[];
} {
  const segsU = 18;
  const segsV = 14;
  const pos: number[] = [];
  const uv: number[] = [];
  const vc: number[] = [];
  const tris: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      // Rotate by -PI/2 around Y so u=0.5 faces +Z (front pole)
      const theta = u * Math.PI * 2 - Math.PI * 0.5;
      const nx = -Math.cos(theta) * sinP;
      const ny = cosP;
      const nz = Math.sin(theta) * sinP;

      pos.push(cx + nx * rx, cy + ny * ry, cz + nz * rz);
      uv.push(u, 1 - v);

      if (useTexture) {
        vc.push(255, 255, 255);
      } else {
        // Pure mathematical anime golden-amber iris + pupil + bright white catchlight on front pole (+Z)
        let r = 250;
        let g = 249;
        let b = 255;
        if (nz > 0.52) {
          const dx = nx / 0.42;
          const dy = (ny - 0.04) / 0.46;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.0) {
            if (dist > 0.86) {
              // Deep plum limbal ring
              r = 46;
              g = 20;
              b = 72;
            } else if (dist < 0.36) {
              // Deep indigo pupil
              r = 32;
              g = 15;
              b = 54;
            } else {
              // Vertical burnt-amber -> luminous gold gradient
              const t = Math.max(0, Math.min(1, (0.5 - dy) * 0.9 + 0.2));
              r = Math.round(135 + t * 116);
              g = Math.round(48 + t * 174);
              b = Math.round(24 + t * 62);
            }
            // Crisp upper-left anime catchlight
            const hl = Math.hypot((dx + 0.34) * 2.5, (dy - 0.32) * 2.5);
            if (hl < 0.72) {
              r = 255;
              g = 255;
              b = 255;
            }
          } else if (ny > 0.25) {
            // Soft lavender upper-eyelid shadow on sclera
            r = 216;
            g = 210;
            b = 232;
          }
        }
        vc.push(r, g, b);
      }
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      tris.push(a, c, b);
      tris.push(b, c, d);
    }
  }

  return { pos, uv, vc, tris };
}

/**
 * Packs a complete procedural character (Body + Anime Skin + Eyeballs + 3D Facial Features +
 * Active Outfit + 3D Sculpted Wig) into a 100% self-contained Arcane-Base-V2-TexturedMesh JSON
 * aligned flush on the main Studio ground plane (`Y = -412.0`).
 */
export function packProceduralCharacterToJSON(input: PackProceduralCharacterInput): PackedMeshJSON {
  const {
    sourceFile,
    headData,
    animeFinish,
    params,
    hairCtx,
    hairEnabled = true,
    mageOutfit,
    mageOutfitEnabled = false,
    casualParts,
    casualOutfitEnabled = false,
    eyeTextureDataUri = null,
    targetFloorY = STUDIO_FLOOR_Y,
    targetHeight = STUDIO_STATURE,
  } = input;

  // Compute exact floor & crown bounds of the body so character stands flush on main studio floor
  let minY = Infinity;
  let crownY = -Infinity;
  for (let i = 0; i < headData.verts.length; i++) {
    const v = headData.verts[i];
    if (v.y < minY) minY = v.y;
    if (Math.abs(v.x) < 30 && v.y < 60 && v.y > crownY) crownY = v.y;
  }
  const srcFloorY = Number.isFinite(minY) ? minY : -426;
  const srcCrownY = Number.isFinite(crownY) ? crownY : 40.4;
  const normScale = targetHeight / Math.max(120, srcCrownY - srcFloorY);

  const scaleInt = 10;
  const uvScale = 10000;

  const outV: number[] = [];
  const outUV: number[] = [];
  const outVC: number[] = [];
  const outF: number[] = [];
  const textures: PackedTextureEntry[] = [];
  const materials: PackedMaterialEntry[] = [];
  const groups: PackedMaterialGroup[] = [];

  const pushCoord = (x: number, y: number, z: number) => {
    const nx = x * normScale;
    const ny = targetFloorY + (y - srcFloorY) * normScale;
    const nz = z * normScale;
    outV.push(Math.round(nx * scaleInt), Math.round(ny * scaleInt), Math.round(nz * scaleInt));
  };

  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

  // Helper to register material & start a group
  const addMaterial = (mat: PackedMaterialEntry): number => {
    materials.push(mat);
    return materials.length - 1;
  };

  // 1. Body Mesh with Anime Skin Vertex Shading
  const skinMatIdx = addMaterial({
    name: 'ProceduralAnimeSkin',
    baseColorFactor: [1, 1, 1, 1],
    textureIndex: -1,
    alphaMode: 'OPAQUE',
    alphaCutoff: 0.5,
    doubleSided: true,
    roughnessFactor: 0.68,
    metalnessFactor: 0.0,
    emissiveFactor: [0.06, 0.03, 0.03],
  });
  {
    const startTri = Math.floor(outF.length / 3);
    const baseV = Math.floor(outV.length / 3);
    const V = headData.verts.length;
    // Assign each vertex a representative zone for skin shading
    const vertZone = new Array<typeof headData.triZones[number]>(V).fill('cheekJaw');
    for (let fi = 0; fi < headData.tris.length; fi++) {
      const z = headData.triZones[fi];
      const [a, b, c] = headData.tris[fi];
      vertZone[a] = z;
      vertZone[b] = z;
      vertZone[c] = z;
    }
    for (let i = 0; i < V; i++) {
      const v = headData.verts[i];
      pushCoord(v.x, v.y, v.z);
      outUV.push(0, 0);
      const rgb = computeAnimeSkinVertexColor(v.x, v.y, v.z, vertZone[i], headData, params.blushStrength);
      outVC.push(clampByte(rgb[0] * 255), clampByte(rgb[1] * 255), clampByte(rgb[2] * 255));
    }
    for (let fi = 0; fi < headData.tris.length; fi++) {
      const [a, b, c] = headData.tris[fi];
      outF.push(baseV + a, baseV + b, baseV + c);
    }
    groups.push({
      startTri,
      triCount: Math.floor(outF.length / 3) - startTri,
      materialIndex: skinMatIdx,
      name: 'BodySkin',
    });
  }

  // 2. Stylized 3D Golden Eyeballs
  let eyeTexIdx = -1;
  if (eyeTextureDataUri) {
    textures.push({
      mimeType: 'image/png',
      dataUri: eyeTextureDataUri,
      magFilter: 9729,
    });
    eyeTexIdx = textures.length - 1;
  }
  const eyeMatIdx = addMaterial({
    name: 'ProceduralAnimeEyes',
    baseColorFactor: [1, 1, 1, 1],
    textureIndex: eyeTexIdx,
    alphaMode: 'OPAQUE',
    alphaCutoff: 0.5,
    doubleSided: false,
    roughnessFactor: 0.14,
    metalnessFactor: 0.0,
    emissiveFactor: [0.05, 0.04, 0.03],
  });
  {
    const startTri = Math.floor(outF.length / 3);
    const [ex, ey, ez] = animeFinish.eyeCenterL;
    const [erx, ery, erz] = animeFinish.eyeRadiusXYZ;
    for (const sgn of [1, -1]) {
      const eyeMesh = buildGoldenEyeMesh(sgn * ex, ey, ez, erx, ery, erz, eyeTexIdx >= 0);
      const baseV = Math.floor(outV.length / 3);
      for (let i = 0; i < eyeMesh.pos.length; i += 3) {
        pushCoord(eyeMesh.pos[i], eyeMesh.pos[i + 1], eyeMesh.pos[i + 2]);
      }
      for (let i = 0; i < eyeMesh.uv.length; i += 2) {
        outUV.push(Math.round(eyeMesh.uv[i] * uvScale), Math.round(eyeMesh.uv[i + 1] * uvScale));
      }
      for (let i = 0; i < eyeMesh.vc.length; i++) {
        outVC.push(eyeMesh.vc[i]);
      }
      for (let i = 0; i < eyeMesh.tris.length; i++) {
        outF.push(baseV + eyeMesh.tris[i]);
      }
    }
    groups.push({
      startTri,
      triCount: Math.floor(outF.length / 3) - startTri,
      materialIndex: eyeMatIdx,
      name: 'AnimeEyes',
    });
  }

  // 3. 3D Anime Facial Finish (Lashes, Brows, Crease, Mouth, Lip & Nose Accents)
  const featMatIdx = addMaterial({
    name: 'ProceduralAnimeFeatures',
    baseColorFactor: [1, 1, 1, 1],
    textureIndex: -1,
    alphaMode: 'OPAQUE',
    alphaCutoff: 0.5,
    doubleSided: true,
    roughnessFactor: 0.55,
    metalnessFactor: 0.0,
    unlit: true,
  });
  {
    const startTri = Math.floor(outF.length / 3);
    for (const part of animeFinish.parts) {
      if (part.positions.length < 9 || part.opacity < 0.25) continue;
      const baseV = Math.floor(outV.length / 3);
      const vCount = Math.floor(part.positions.length / 3);
      const cr = clampByte(part.color[0]);
      const cg = clampByte(part.color[1]);
      const cb = clampByte(part.color[2]);
      for (let i = 0; i < vCount; i++) {
        pushCoord(part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]);
        outUV.push(0, 0);
        outVC.push(cr, cg, cb);
      }
      for (let i = 0; i + 2 < vCount; i += 3) {
        outF.push(baseV + i, baseV + i + 1, baseV + i + 2);
      }
    }
    const triCount = Math.floor(outF.length / 3) - startTri;
    if (triCount > 0) {
      groups.push({
        startTri,
        triCount,
        materialIndex: featMatIdx,
        name: 'AnimeFeatures',
      });
    }
  }

  // 4. Sculpted 3D Wig Hair
  if (hairEnabled && hairCtx && hairCtx.vertCount > 0) {
    const hairMatIdx = addMaterial({
      name: 'ProceduralSculptedHair',
      baseColorFactor: [1, 1, 1, 1],
      textureIndex: -1,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
      doubleSided: true,
      roughnessFactor: 0.44,
      metalnessFactor: 0.04,
    });
    const startTri = Math.floor(outF.length / 3);
    const baseV = Math.floor(outV.length / 3);
    for (let i = 0; i < hairCtx.vertCount; i++) {
      const i3 = i * 3;
      pushCoord(hairCtx.pos[i3], hairCtx.pos[i3 + 1], hairCtx.pos[i3 + 2]);
      outUV.push(0, 0);
      outVC.push(
        clampByte(hairCtx.colors[i3] * 255),
        clampByte(hairCtx.colors[i3 + 1] * 255),
        clampByte(hairCtx.colors[i3 + 2] * 255)
      );
    }
    for (let i = 0; i < hairCtx.indices.length; i++) {
      outF.push(baseV + hairCtx.indices[i]);
    }
    groups.push({
      startTri,
      triCount: Math.floor(outF.length / 3) - startTri,
      materialIndex: hairMatIdx,
      name: 'SculptedHair',
    });
  }

  // Helper to append outfit parts grouped by PBR finish
  const appendOutfitParts = (partsList: GenericExportMeshPart[]) => {
    const buckets: Record<GenericExportMeshPart['materialKind'], GenericExportMeshPart[]> = {
      fabric: [],
      leather: [],
      metal: [],
      crystal: [],
    };
    for (const p of partsList) {
      if (!p.visible || p.indices.length < 3) continue;
      buckets[p.materialKind].push(p);
    }

    const defs: Array<{
      kind: GenericExportMeshPart['materialKind'];
      mat: PackedMaterialEntry;
    }> = [
      {
        kind: 'fabric',
        mat: {
          name: 'OutfitFabric',
          baseColorFactor: [1, 1, 1, 1],
          textureIndex: -1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          doubleSided: true,
          roughnessFactor: 0.80,
          metalnessFactor: 0.02,
        },
      },
      {
        kind: 'leather',
        mat: {
          name: 'OutfitLeather',
          baseColorFactor: [1, 1, 1, 1],
          textureIndex: -1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          doubleSided: true,
          roughnessFactor: 0.64,
          metalnessFactor: 0.05,
        },
      },
      {
        kind: 'metal',
        mat: {
          name: 'OutfitMetal',
          baseColorFactor: [1, 1, 1, 1],
          textureIndex: -1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          doubleSided: true,
          roughnessFactor: 0.24,
          metalnessFactor: 0.82,
        },
      },
      {
        kind: 'crystal',
        mat: {
          name: 'OutfitCrystal',
          baseColorFactor: [1, 1, 1, 1],
          textureIndex: -1,
          alphaMode: 'OPAQUE',
          alphaCutoff: 0.5,
          doubleSided: true,
          roughnessFactor: 0.16,
          metalnessFactor: 0.06,
          emissiveFactor: [0.24, 0.30, 0.80],
        },
      },
    ];

    for (const def of defs) {
      const list = buckets[def.kind];
      if (list.length === 0) continue;
      const matIdx = addMaterial(def.mat);
      const startTri = Math.floor(outF.length / 3);
      for (const p of list) {
        const baseV = Math.floor(outV.length / 3);
        const vCount = Math.floor(p.pos.length / 3);
        for (let i = 0; i < vCount; i++) {
          const i3 = i * 3;
          pushCoord(p.pos[i3], p.pos[i3 + 1], p.pos[i3 + 2]);
          outUV.push(0, 0);
          outVC.push(
            clampByte(p.colors[i3] * 255),
            clampByte(p.colors[i3 + 1] * 255),
            clampByte(p.colors[i3 + 2] * 255)
          );
        }
        for (let i = 0; i < p.indices.length; i++) {
          outF.push(baseV + p.indices[i]);
        }
      }
      const triCount = Math.floor(outF.length / 3) - startTri;
      if (triCount > 0) {
        groups.push({
          startTri,
          triCount,
          materialIndex: matIdx,
          name: def.mat.name,
        });
      }
    }
  };

  // 5a. Export Mage Outfit if enabled
  if (mageOutfitEnabled && mageOutfit) {
    const magePartsList: GenericExportMeshPart[] = [];
    for (const partName of mageOutfit.partOrder) {
      const p = mageOutfit.parts[partName];
      if (!p || !p.visible) continue;
      const kind: GenericExportMeshPart['materialKind'] =
        partName === 'metal'
          ? 'metal'
          : partName === 'leatherWood'
          ? 'leather'
          : partName === 'crystal'
          ? 'crystal'
          : 'fabric';
      magePartsList.push({
        name: partName,
        materialKind: kind,
        pos: p.pos,
        colors: p.colors,
        indices: p.indices,
        visible: p.visible,
      });
    }
    appendOutfitParts(magePartsList);
  }

  // 5b. Export Casual Urban Outfit if enabled
  if (casualOutfitEnabled && casualParts && casualParts.length > 0) {
    appendOutfitParts(casualParts);
  }

  return {
    sourceFile,
    format: 'Arcane-Base-V2-TexturedMesh',
    mirrored: false,
    scale: scaleInt,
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
