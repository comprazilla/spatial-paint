import type { ProceduralHeadParams, ProceduralHeadResult } from './proceduralHeadEngine';
import type { GenericExportMeshPart } from './proceduralCharacterExporter';

/**
 * proceduralCasualOutfit.ts
 *
 * Complete 3D Urban Explorer Casual Outfit built 100% from anatomical contoured rings
 * and diagonal-diamond (losango) triangulation — ZERO spheres, ZERO raw cylinder tubes.
 * Adapts live to ProceduralHeadResult body proportions and A-Pose / T-Pose arm angles:
 *   1. Cropped Tank Top (ribbed midriff cut)
 *   2. Open Zip-Up Hoodie Jacket (folded hood behind neck, 3/4 pushed-up sleeves with fabric folds,
 *      shoulder utility patches, front pocket seams, metallic zipper track)
 *   3. Tactical Cargo Pants (belted waistband, relaxed thigh/calf drape, knee seams, 6 sculpted 3D pockets)
 *   4. Crossbody Messenger Satchel (diagonal chest/back strap + contoured hip saddle bag + flap & buckle)
 *   5. Lace-Up Combat Boots (grounded lug sole + stacked heel + sculpted vamp + criss-cross laces)
 *   6. Tactical Knuckle Gloves (wrist strap + contoured palm/knuckle guard)
 */

export type CasualOutfitColorId = 'regata' | 'urbano' | 'noite' | 'vinho' | 'argila';

export interface CasualOutfitPalette {
  id: CasualOutfitColorId;
  label: string;
  swatch: string;
  hoodie: [number, number, number];
  hoodieDeep: [number, number, number];
  cropTop: [number, number, number];
  cargo: [number, number, number];
  cargoDeep: [number, number, number];
  bag: [number, number, number];
  boots: [number, number, number];
  sole: [number, number, number];
  gloves: [number, number, number];
  metal: [number, number, number];
}

export const CASUAL_OUTFIT_PALETTES: Record<CasualOutfitColorId, CasualOutfitPalette> = {
  regata: {
    id: 'regata',
    label: 'Regata Azul Ref',
    swatch: '#36547a',
    hoodie: [54, 84, 122],
    hoodieDeep: [38, 62, 92],
    cropTop: [54, 84, 122],
    cargo: [70, 74, 80],
    cargoDeep: [50, 54, 60],
    bag: [134, 86, 54],
    boots: [54, 42, 36],
    sole: [30, 28, 30],
    gloves: [56, 60, 68],
    metal: [198, 184, 152],
  },
  urbano: {
    id: 'urbano',
    label: 'Oliva Urbano',
    swatch: '#4b6352',
    hoodie: [78, 102, 86],
    hoodieDeep: [48, 66, 54],
    cropTop: [46, 52, 62],
    cargo: [138, 128, 108],
    cargoDeep: [96, 88, 72],
    bag: [134, 86, 54],
    boots: [54, 42, 36],
    sole: [30, 28, 30],
    gloves: [56, 60, 68],
    metal: [198, 184, 152],
  },
  noite: {
    id: 'noite',
    label: 'Noite Ardósia',
    swatch: '#3b4f74',
    hoodie: [58, 78, 114],
    hoodieDeep: [34, 48, 74],
    cropTop: [224, 230, 240],
    cargo: [52, 58, 68],
    cargoDeep: [34, 38, 46],
    bag: [118, 52, 64],
    boots: [32, 34, 40],
    sole: [20, 22, 26],
    gloves: [40, 44, 52],
    metal: [192, 202, 218],
  },
  vinho: {
    id: 'vinho',
    label: 'Bordô Street',
    swatch: '#7c3448',
    hoodie: [126, 52, 72],
    hoodieDeep: [80, 30, 46],
    cropTop: [236, 228, 218],
    cargo: [58, 62, 72],
    cargoDeep: [38, 42, 50],
    bag: [152, 98, 58],
    boots: [38, 34, 38],
    sole: [22, 20, 24],
    gloves: [46, 44, 50],
    metal: [216, 186, 128],
  },
  argila: {
    id: 'argila',
    label: 'Argila Ref',
    swatch: '#9ca3af',
    hoodie: [164, 168, 174],
    hoodieDeep: [124, 128, 136],
    cropTop: [148, 152, 158],
    cargo: [152, 156, 162],
    cargoDeep: [114, 118, 126],
    bag: [142, 146, 152],
    boots: [134, 138, 144],
    sole: [104, 108, 114],
    gloves: [140, 144, 150],
    metal: [188, 192, 198],
  },
};

export interface CasualOutfitLayerState {
  enabled: boolean;
  color: CasualOutfitColorId;
  hoodieEnabled: boolean;
  cropTopEnabled: boolean;
  cargoEnabled: boolean;
  bagEnabled: boolean;
  bootsEnabled: boolean;
  glovesEnabled: boolean;
  shortsMode?: boolean;
  tuckedHairBob?: boolean;
}

export const DEFAULT_CASUAL_OUTFIT_STATE: CasualOutfitLayerState = {
  enabled: true,
  color: 'regata',
  hoodieEnabled: false,
  cropTopEnabled: true,
  cargoEnabled: true,
  bagEnabled: false,
  bootsEnabled: false,
  glovesEnabled: false,
  shortsMode: true,
  tuckedHairBob: true,
};

export interface CasualOutfitBuildResult {
  parts: GenericExportMeshPart[];
  totalVerts: number;
  totalTris: number;
}

class MeshAccum {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  addVert(x: number, y: number, z: number, rgb: [number, number, number], shade = 1.0): number {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.col.push(
      Math.max(0, Math.min(1, (rgb[0] / 255) * shade)),
      Math.max(0, Math.min(1, (rgb[1] / 255) * shade)),
      Math.max(0, Math.min(1, (rgb[2] / 255) * shade))
    );
    return id;
  }

  /**
   * Connects two consecutive rings using alternating diagonal-diamond (losango) triangulation.
   */
  bridgeRings(r0: number[], r1: number[], closed: boolean, rowIdx: number): void {
    const n = r0.length;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % n;
      const a = r0[i];
      const b = r0[ni];
      const c = r1[i];
      const d = r1[ni];
      if (((i + rowIdx) & 1) === 0) {
        this.idx.push(a, b, c, b, d, c);
      } else {
        this.idx.push(a, b, d, a, d, c);
      }
    }
  }

  /**
   * Builds a sculpted, slightly rounded 3D pocket box with beveled flap directly onto a tangent frame.
   */
  addSculptedPocket(
    cx: number,
    cy: number,
    cz: number,
    nx: number,
    ny: number,
    nz: number,
    tx: number,
    ty: number,
    tz: number,
    ux: number,
    uy: number,
    uz: number,
    halfW: number,
    halfH: number,
    depth: number,
    rgb: [number, number, number],
    deepRgb: [number, number, number],
    withFlap = true
  ): void {
    const p = (sT: number, sU: number, sN: number): [number, number, number] => [
      cx + tx * sT + ux * sU + nx * sN,
      cy + ty * sT + uy * sU + ny * sN,
      cz + tz * sT + uz * sU + nz * sN,
    ];
    // 3 depth rings: base embedded -> mid pouch -> outer face (contoured dome, not hard cube)
    const ringProfile: Array<[number, number, number, number]> = [
      [1.0, 1.0, -0.5, 0.78],
      [1.02, 1.0, depth * 0.75, 0.94],
      [0.88, 0.9, depth * 1.08, 1.06],
    ];
    const loops: number[][] = [];
    const perim: Array<[number, number]> = [
      [-1, -1],
      [0, -1.04],
      [1, -1],
      [1.04, 0],
      [1, 1],
      [0, 1.02],
      [-1, 1],
      [-1.04, 0],
    ];
    for (let ri = 0; ri < ringProfile.length; ri++) {
      const [sw, sh, dn, shade] = ringProfile[ri];
      const ring: number[] = [];
      for (const [pt, pu] of perim) {
        const [x, y, z] = p(pt * halfW * sw, pu * halfH * sh, dn);
        ring.push(this.addVert(x, y, z, ri === 0 ? deepRgb : rgb, shade));
      }
      loops.push(ring);
    }
    this.bridgeRings(loops[0], loops[1], true, 0);
    this.bridgeRings(loops[1], loops[2], true, 1);
    // Cap outer face
    const [fcx, fcy, fcz] = p(0, 0, depth * 1.16);
    const centerV = this.addVert(fcx, fcy, fcz, rgb, 1.08);
    const topLoop = loops[2];
    for (let i = 0; i < topLoop.length; i++) {
      this.idx.push(centerV, topLoop[i], topLoop[(i + 1) % topLoop.length]);
    }

    if (withFlap) {
      // Sculpted overhanging top flap
      const fTop = halfH * 1.06;
      const fBot = halfH * 0.28;
      const fW = halfW * 1.08;
      const fD = depth * 1.38;
      const flapPts: Array<[number, number, number, number]> = [
        [-fW, fTop, depth * 0.4, 0.92],
        [0, fTop + 0.6, depth * 0.45, 0.96],
        [fW, fTop, depth * 0.4, 0.92],
        [-fW, fBot, fD, 1.08],
        [0, fBot - 1.2, fD + 0.8, 1.12],
        [fW, fBot, fD, 1.08],
      ];
      const fv = flapPts.map(([st, su, sn, sh]) => {
        const [x, y, z] = p(st, su, sn);
        return this.addVert(x, y, z, rgb, sh);
      });
      this.idx.push(fv[0], fv[3], fv[1], fv[1], fv[3], fv[4]);
      this.idx.push(fv[1], fv[4], fv[2], fv[2], fv[4], fv[5]);
      // Underside shadow lip of flap
      const s0 = this.addVert(...p(-fW * 0.96, fBot - 0.8, depth * 0.9), deepRgb, 0.68);
      const s1 = this.addVert(...p(0, fBot - 1.6, depth * 0.95), deepRgb, 0.65);
      const s2 = this.addVert(...p(fW * 0.96, fBot - 0.8, depth * 0.9), deepRgb, 0.68);
      this.idx.push(fv[3], s0, fv[4], fv[4], s0, s1, fv[4], s1, fv[5], fv[5], s1, s2);
    }
  }

  toPart(name: string, materialKind: GenericExportMeshPart['materialKind'], visible: boolean): GenericExportMeshPart {
    return {
      name,
      materialKind,
      pos: new Float32Array(this.pos),
      colors: new Float32Array(this.col),
      indices: new Uint32Array(this.idx),
      visible,
    };
  }
}

interface BodySliceEnvelope {
  cx: number;
  cz: number;
  rx: number;
  rzFront: number;
  rzBack: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Samples live torso / leg polar cross-sections directly from ProceduralHeadResult
 * so every garment adapts automatically to morphs (bust, waist, hips, thighs, shoulders, legs).
 */
function sampleTorsoSlice(
  head: ProceduralHeadResult,
  yTarget: number,
  halfBand = 12,
  maxAbsX = 48
): BodySliceEnvelope {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cnt = 0;

  for (let i = 0; i < head.verts.length; i++) {
    const v = head.verts[i];
    if (Math.abs(v.y - yTarget) > halfBand) continue;
    if (Math.abs(v.x) > maxAbsX) continue;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    cnt++;
  }

  if (cnt < 6) {
    return { cx: 0, cz: -4, rx: 24, rzFront: 18, rzBack: 18 };
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  return {
    cx,
    cz,
    rx: Math.max(11, (maxX - minX) * 0.5),
    rzFront: Math.max(10, maxZ - cz),
    rzBack: Math.max(10, cz - minZ),
  };
}

function sampleLegSlice(
  head: ProceduralHeadResult,
  yTarget: number,
  sideSign: 1 | -1,
  halfBand = 12
): BodySliceEnvelope {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cnt = 0;

  for (let i = 0; i < head.verts.length; i++) {
    const v = head.verts[i];
    if (Math.abs(v.y - yTarget) > halfBand) continue;
    if (sideSign > 0 ? v.x < 1.0 : v.x > -1.0) continue;
    if (Math.abs(v.x) > 54) continue;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    cnt++;
  }

  if (cnt < 4) {
    return { cx: sideSign * 17, cz: -7, rx: 12, rzFront: 13, rzBack: 13 };
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  return {
    cx,
    cz,
    rx: Math.max(6.5, (maxX - minX) * 0.5),
    rzFront: Math.max(6.5, maxZ - cz),
    rzBack: Math.max(6.5, cz - minZ),
  };
}

function avgZoneCenterSide(
  head: ProceduralHeadResult,
  zone: string,
  side: 1 | -1
): [number, number, number] | null {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let cnt = 0;
  const seen = new Uint8Array(head.verts.length);
  for (let fi = 0; fi < head.tris.length; fi++) {
    if (head.triZones[fi] !== zone) continue;
    const tri = head.tris[fi];
    for (let k = 0; k < 3; k++) {
      const vi = tri[k];
      if (seen[vi]) continue;
      seen[vi] = 1;
      const v = head.verts[vi];
      if (side > 0 ? v.x < 2 : v.x > -2) continue;
      sx += v.x;
      sy += v.y;
      sz += v.z;
      cnt++;
    }
  }
  if (cnt === 0) return null;
  return [sx / cnt, sy / cnt, sz / cnt];
}

function evalTorsoPoint(
  env: BodySliceEnvelope,
  angle: number,
  padX: number,
  padFront: number,
  padBack: number,
  foldWave = 0
): [number, number] {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const rz = sa >= 0 ? env.rzFront + padFront : env.rzBack + padBack;
  const rx = env.rx + padX;
  // Subtle rounded-squircle torso profile so clothes feel structured, not balloon-round
  const sq = 1.0 + 0.045 * Math.cos(4 * angle) + foldWave;
  return [env.cx + ca * rx * sq, env.cz + sa * rz * sq];
}

/**
 * Builds the complete Urban Explorer Casual Outfit wrapped live onto `headData`.
 */
export function buildProceduralCasualOutfit(
  head: ProceduralHeadResult,
  _params: ProceduralHeadParams,
  state: CasualOutfitLayerState
): CasualOutfitBuildResult {
  const pal = CASUAL_OUTFIT_PALETTES[state.color] || CASUAL_OUTFIT_PALETTES.urbano;
  const fabric = new MeshAccum();
  const leather = new MeshAccum();
  const metal = new MeshAccum();

  // Measure live body vertical anchors
  let floorY = Infinity;
  for (let i = 0; i < head.verts.length; i++) {
    if (head.verts[i].y < floorY) floorY = head.verts[i].y;
  }
  if (!Number.isFinite(floorY)) floorY = -430;

  const pelvisC = avgZoneCenterSide(head, 'pelvis', 1) ?? [18, -176, -8];
  const calfC = avgZoneCenterSide(head, 'calf', 1) ?? [17, -360, -12];
  const kneeY = (pelvisC[1] - 28 + calfC[1] + 22) * 0.5 - 24;
  const waistY = -146;
  const crotchY = -205;
  const bootTopY = floorY + 84;

  // =========================================================================
  // 1. TANK TOP (Full Scoop-Neck + Contoured Shoulder Straps in Shorts Mode, or Ribbed Crop Top)
  // =========================================================================
  if (state.cropTopEnabled) {
    const isFullTank = state.shortsMode !== false && !state.hoodieEnabled;
    const cols = 28;
    const rows = isFullTank ? 11 : 8;
    const yTop = isFullTank ? -58 : -62;
    const yBot = isFullTank ? -152 : -124;
    const rings: number[][] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const yBase = yTop + (yBot - yTop) * t;
      const env = sampleTorsoSlice(head, yBase, 11, 38);
      const ring: number[] = [];
      for (let c = 0; c < cols; c++) {
        const ang = (c / cols) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        let y = yBase;
        // Contoured scoop front neckline & rounded armhole cutouts on top rings
        if (r <= 2) {
          const topW = 1 - r / 3;
          const scoopFront = sa > 0 ? Math.pow(sa, 1.35) * (isFullTank ? 15.5 : 13.0) : 0;
          const scoopBack = sa < 0 ? Math.pow(-sa, 1.2) * (isFullTank ? 9.5 : 5.0) : 0;
          const armholeCut = Math.pow(Math.abs(ca), 2.4) * (isFullTank ? 11.0 : 4.0);
          y -= (scoopFront + scoopBack + armholeCut) * topW;
        }
        const pad = isFullTank ? 2.1 + (r === rows ? 0.5 : 0) : 2.2;
        const [x, z] = evalTorsoPoint(env, ang, pad, pad + 0.3, pad);
        const shade =
          r === rows ? 0.84 : r === 0 ? 0.90 : 0.98 + 0.03 * Math.sin(c * 1.4);
        ring.push(fabric.addVert(x, y, z, pal.cropTop, shade));
      }
      rings.push(ring);
    }
    for (let r = 0; r < rows; r++) {
      fabric.bridgeRings(rings[r], rings[r + 1], true, r);
    }

    // Contoured Over-Shoulder Tank Straps (hugging clavicle -> shoulder ridge -> upper back)
    if (isFullTank) {
      for (const side of [1, -1] as const) {
        const shTopEnv = sampleTorsoSlice(head, -53, 10, 36);
        const chestTopEnv = sampleTorsoSlice(head, -63, 10, 36);
        const strapW = 3.9;
        const strapCols = 6; // closed flat-bevel oval cross section
        const strapSteps = 8;
        const sRings: number[][] = [];
        for (let si = 0; si <= strapSteps; si++) {
          const u = si / strapSteps; // 0 = front neckline join -> 0.5 = shoulder crest -> 1 = upper back neckline join
          const arch = Math.sin(u * Math.PI);
          const cx = side * (16.2 + arch * 3.8);
          const cy = lerp(-64.5, -62.5, u) + arch * 12.6;
          const zFront = chestTopEnv.cz + chestTopEnv.rzFront + 0.8;
          const zBack = chestTopEnv.cz - chestTopEnv.rzBack - 0.8;
          const cz = lerp(zFront, zBack, u) + (u > 0.3 && u < 0.7 ? (0.5 - u) * 4.0 : 0);
          // Clamp over-shoulder strap strictly above clavicle skin surface
          const minYShoulder = -51.5 * (1 - Math.abs(u - 0.5) * 0.4) - (1 - arch) * 14;
          const yClamped = Math.max(cy, arch > 0.7 ? Math.max(cy, -52.5 + (shTopEnv.rx > 28 ? 1.5 : 0)) : cy, minYShoulder * 0.1 + cy * 0.9);

          // Tangent along u (front -> over shoulder -> back)
          const tuY = Math.cos(u * Math.PI) * 12.6;
          const tuZ = zBack - zFront;
          const tl = Math.hypot(tuY, tuZ) || 1;
          // Normal pointing upward/outward from skin
          const ny = -tuZ / tl;
          const nz = tuY / tl;

          const ring: number[] = [];
          for (let k = 0; k < strapCols; k++) {
            const ka = (k / strapCols) * Math.PI * 2;
            const dX = Math.cos(ka) * strapW;
            const dN = Math.sin(ka) * 1.15;
            const vx = cx + dX;
            const vy = yClamped + ny * (dN + 0.9);
            const vz = cz + nz * (dN + 0.9);
            const shade = Math.sin(ka) >= 0 ? 1.0 : 0.78;
            ring.push(fabric.addVert(vx, vy, vz, pal.cropTop, shade));
          }
          sRings.push(ring);
        }
        for (let si = 0; si < strapSteps; si++) {
          fabric.bridgeRings(sRings[si], sRings[si + 1], true, si);
        }
      }
    }
  }

  // =========================================================================
  // 2. OPEN ZIP-UP HOODIE JACKET + FOLDED HOOD + 3/4 PUSHED-UP SLEEVES
  // =========================================================================
  if (state.hoodieEnabled) {
    // 2a. Open-Front Jacket Body (U-shaped wrap leaving vertical front opening revealing crop top)
    const uCols = 26;
    const rows = 11;
    const yTop = -54;
    const yBot = -156;
    const startAng = Math.PI * 0.5 + 0.36; // left front lapel edge
    const endAng = Math.PI * 2.5 - 0.36; // wraps around left -> back -> right -> right front lapel
    const jacketRings: number[][] = [];

    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = yTop + (yBot - yTop) * t;
      const isRibHem = r >= rows - 1;
      const env = sampleTorsoSlice(head, y, 13, 44);
      const ring: number[] = [];

      for (let c = 0; c <= uCols; c++) {
        const u = c / uCols;
        const ang = startAng + (endAng - startAng) * u;
        const edgeDist = Math.min(u, 1 - u);
        // Natural relaxed hoodie volume + soft diagonal waist bunching folds above ribbed hem
        const relax = isRibHem ? 3.8 : 6.4 + Math.sin(t * Math.PI) * 2.2;
        const fold =
          !isRibHem && t > 0.32 && t < 0.88
            ? 0.032 * Math.sin(t * 14 + u * 9) * Math.sin(t * Math.PI)
            : 0;
        // Front lapel placket thickens slightly near opening
        const lapelBump = edgeDist < 0.08 ? 1.4 : 0;
        const [x, z] = evalTorsoPoint(env, ang, relax, relax + lapelBump, relax + 2.5, fold);

        // Collar taper at shoulders
        const yAdj = r === 0 && edgeDist < 0.16 ? y + 4 * (1 - edgeDist / 0.16) : y;
        const ribShade = isRibHem ? 0.84 : 0.96 + fold * 3.0;
        const col = isRibHem ? pal.hoodieDeep : pal.hoodie;
        ring.push(fabric.addVert(x, yAdj, z, col, ribShade));
      }
      jacketRings.push(ring);
    }
    for (let r = 0; r < rows; r++) {
      fabric.bridgeRings(jacketRings[r], jacketRings[r + 1], false, r);
    }

    // 2b. Metallic Zipper Track + Pull Tab along both open front edges
    for (const sideIdx of [0, uCols]) {
      const zRings: number[][] = [];
      for (let r = 1; r <= rows; r++) {
        const vi = jacketRings[r][sideIdx];
        const px = fabric.pos[vi * 3];
        const py = fabric.pos[vi * 3 + 1];
        const pz = fabric.pos[vi * 3 + 2];
        const sgn = px >= 0 ? 1 : -1;
        const v0 = metal.addVert(px - sgn * 1.4, py, pz + 0.9, pal.metal, 1.04);
        const v1 = metal.addVert(px + sgn * 0.4, py, pz + 1.3, pal.metal, 0.92);
        zRings.push([v0, v1]);
      }
      for (let r = 0; r < zRings.length - 1; r++) {
        metal.bridgeRings(zRings[r], zRings[r + 1], false, r);
      }
    }

    // 2c. Resting Folded Hood Draped Behind Neck & Upper Shoulders (contoured multi-ring cowl)
    const hoodCols = 20;
    const hoodRows = 7;
    const hoodRings: number[][] = [];
    for (let r = 0; r <= hoodRows; r++) {
      const s = r / hoodRows; // 0 = neck collar base -> 0.55 = outer draped back crest -> 1.0 = tucked lower hood fold
      const ring: number[] = [];
      for (let c = 0; c <= hoodCols; c++) {
        const u = c / hoodCols; // 0 = right front collar, 0.5 = back center, 1 = left front collar
        const ang = Math.PI * 0.5 + 0.34 + (Math.PI * 2 - 0.68) * u;
        const backWeight = Math.max(0, -Math.sin(ang)); // 1.0 directly behind neck, 0 at front collar
        const env = sampleTorsoSlice(head, -50, 10, 32);

        // Multi-tiered folded cowl profile matching de_lado_sem_capuz & costa_sem_capuz
        const drapeBack = Math.sin(s * Math.PI) * (16.5 * backWeight + 4.5);
        const drapeDrop = s * s * (26.0 * backWeight + 3.0);
        const crestLift = Math.sin(s * Math.PI * 0.85) * (14.5 * backWeight + 8.5);
        const foldCrease = Math.sin(s * Math.PI * 3) * 1.6 * backWeight;

        const radX = env.rx + 4.8 + Math.sin(s * Math.PI) * 9.5 * (0.4 + 0.6 * backWeight);
        const x = Math.cos(ang) * radX;
        const z = env.cz + Math.sin(ang) * (env.rzBack + 4.5) - drapeBack - foldCrease;
        const y = -52 + crestLift - drapeDrop;

        const shade = s > 0.72 ? 0.74 : 0.94 + 0.08 * Math.sin(s * Math.PI);
        const col = s > 0.72 ? pal.hoodieDeep : pal.hoodie;
        ring.push(fabric.addVert(x, y, z, col, shade));
      }
      hoodRings.push(ring);
    }
    for (let r = 0; r < hoodRows; r++) {
      fabric.bridgeRings(hoodRings[r], hoodRings[r + 1], false, r);
    }

    // 2d. 3/4 Pushed-Up Hoodie Sleeves with Accordion Fabric Folds + Shoulder Patch Pockets
    for (const side of [1, -1] as const) {
      const sh = avgZoneCenterSide(head, 'shoulder', side) ?? [side * 38, -74, -6];
      const ua = avgZoneCenterSide(head, 'upperArm', side) ?? [side * 66, -90, -7];
      const el = avgZoneCenterSide(head, 'elbow', side) ?? [side * 96, -106, -8];
      const fa = avgZoneCenterSide(head, 'forearm', side) ?? [side * 124, -124, -4];

      // Sleeve reaches from shoulder cap -> mid forearm (pushed-up 3/4 sleeve cuff)
      const stations: Array<[number, number, number, number]> = [
        [sh[0] - side * 8, sh[1] + 5, sh[2], 18.8],
        [sh[0] + side * 4, sh[1] - 1, sh[2], 17.6],
        [ua[0], ua[1], ua[2], 15.8],
        [(ua[0] + el[0]) * 0.5, (ua[1] + el[1]) * 0.5, (ua[2] + el[2]) * 0.5, 16.4], // accordion fold 1
        [el[0], el[1], el[2], 14.2],
        [(el[0] * 0.58 + fa[0] * 0.42), (el[1] * 0.58 + fa[1] * 0.42), (el[2] * 0.58 + fa[2] * 0.42), 15.4], // pushed-up fold 2
        [(el[0] * 0.36 + fa[0] * 0.64), (el[1] * 0.36 + fa[1] * 0.64), (el[2] * 0.36 + fa[2] * 0.64), 12.6], // cuff start
        [(el[0] * 0.24 + fa[0] * 0.76), (el[1] * 0.24 + fa[1] * 0.76), (el[2] * 0.24 + fa[2] * 0.76), 11.4], // ribbed cuff end
      ];

      const sCols = 14;
      const sleeveRings: number[][] = [];
      for (let si = 0; si < stations.length; si++) {
        const cur = stations[si];
        const prev = stations[Math.max(0, si - 1)];
        const next = stations[Math.min(stations.length - 1, si + 1)];
        let dx = next[0] - prev[0];
        let dy = next[1] - prev[1];
        let dz = next[2] - prev[2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;

        // Orthonormal frame perpendicular to arm bone
        // Cross tangent with world Z (0,0,1) to get up-ish axis
        let ux = -dy;
        let uy = dx;
        let uz = 0;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul;
        uy /= ul;
        if (uy < 0) {
          ux = -ux;
          uy = -uy;
        }
        // Forward axis = cross(tangent, up)
        let fx = dy * uz - dz * uy;
        let fy = dz * ux - dx * uz;
        let fz = dx * uy - dy * ux;
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl;
        fy /= fl;
        fz /= fl;

        const isCuff = si >= stations.length - 2;
        const rad = cur[3];
        const ring: number[] = [];
        for (let c = 0; c < sCols; c++) {
          const ang = (c / sCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          // Organic diagonal sleeve wrinkle ridges on mid-sleeve
          const foldRipple =
            !isCuff && si >= 2
              ? 1.0 + 0.08 * Math.sin(si * 2.4 + ang * 2.0)
              : 1.0;
          const rNow = rad * foldRipple;
          const vx = cur[0] + (ux * ca + fx * sa) * rNow;
          const vy = cur[1] + (uy * ca + fy * sa) * rNow;
          const vz = cur[2] + (uz * ca + fz * sa) * rNow;
          const shVal = isCuff ? 0.84 : 0.94 + 0.08 * Math.sin(si * 2.4 + ang);
          ring.push(fabric.addVert(vx, vy, vz, isCuff ? pal.hoodieDeep : pal.hoodie, shVal));
        }
        sleeveRings.push(ring);
      }
      for (let si = 0; si < sleeveRings.length - 1; si++) {
        fabric.bridgeRings(sleeveRings[si], sleeveRings[si + 1], true, si);
      }

      // Utility shoulder patch pocket on outer upper arm
      const px = ua[0];
      const py = ua[1] + 5;
      const pz = ua[2] - 1;
      fabric.addSculptedPocket(
        px,
        py + 12,
        pz,
        side * 0.45,
        0.88,
        0.1,
        0,
        0,
        1,
        side * 0.88,
        -0.45,
        0,
        6.2,
        7.4,
        2.2,
        pal.hoodie,
        pal.hoodieDeep,
        true
      );
    }
  }

  // =========================================================================
  // 3. FITTED SHORTS (when shortsMode) OR TACTICAL CARGO PANTS
  // =========================================================================
  if (state.cargoEnabled) {
    const isShorts = state.shortsMode !== false;

    // 3a. Belted Waistband & Pelvis Shell
    const pCols = 28;
    const pRows = 7;
    const pelvisRings: number[][] = [];
    for (let r = 0; r <= pRows; r++) {
      const t = r / pRows;
      const y = waistY + (crotchY - waistY) * t;
      const env = sampleTorsoSlice(head, y, 12, 48);
      const isBand = r <= 1;
      const ring: number[] = [];
      for (let c = 0; c < pCols; c++) {
        const ang = (c / pCols) * Math.PI * 2;
        const pad = isShorts
          ? isBand
            ? 2.6
            : 2.8 + Math.sin(t * Math.PI) * 0.8
          : isBand
          ? 3.8
          : 4.2 + Math.sin(t * Math.PI) * 1.4;
        const [x, z] = evalTorsoPoint(env, ang, pad, pad, pad + 0.9);
        const shade = isBand ? 0.86 : 0.98;
        ring.push(fabric.addVert(x, y, z, isBand ? pal.cargoDeep : pal.cargo, shade));
      }
      pelvisRings.push(ring);
    }
    for (let r = 0; r < pRows; r++) {
      fabric.bridgeRings(pelvisRings[r], pelvisRings[r + 1], true, r);
    }

    if (isShorts) {
      // Fitted Mid-Thigh Shorts Cuffs (leaves bare knees, calves, and 5-toe barefoot feet visible!)
      for (const side of [1, -1] as const) {
        const sCols = 18;
        const sRows = 5;
        const yStart = crotchY + 9;
        const yEnd = crotchY - 34; // crisp mid-upper thigh shorts hem
        const legRings: number[][] = [];
        for (let r = 0; r <= sRows; r++) {
          const t = r / sRows;
          const y = yStart + (yEnd - yStart) * t;
          const env = sampleLegSlice(head, y, side, 12);
          const isHem = r >= sRows - 1;
          const pad = isHem ? 2.5 : 2.9 + Math.sin(t * Math.PI) * 0.4;
          const ring: number[] = [];
          for (let c = 0; c < sCols; c++) {
            const ang = (c / sCols) * Math.PI * 2;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const x = env.cx + ca * (env.rx + pad);
            const z = env.cz + sa * ((sa >= 0 ? env.rzFront : env.rzBack) + pad);
            const shade = isHem ? 0.84 : 0.98;
            ring.push(fabric.addVert(x, y, z, isHem ? pal.cargoDeep : pal.cargo, shade));
          }
          legRings.push(ring);
        }
        for (let r = 0; r < sRows; r++) {
          fabric.bridgeRings(legRings[r], legRings[r + 1], true, r);
        }
      }
    } else {
      // Center front waistband button (metal)
      {
        const wbEnv = sampleTorsoSlice(head, waistY - 5, 8, 32);
        const bz = wbEnv.cz + wbEnv.rzFront + 4.8;
        const by = waistY - 5;
        const cIdx = metal.addVert(0, by, bz + 1.1, pal.metal, 1.12);
        const bRing: number[] = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          bRing.push(metal.addVert(Math.cos(a) * 2.5, by + Math.sin(a) * 2.5, bz + 0.4, pal.metal, 0.94));
        }
        for (let k = 0; k < 8; k++) {
          metal.idx.push(cIdx, bRing[k], bRing[(k + 1) % 8]);
        }
      }

      // 2 Back Patch Pockets on Rear Pelvis (matching costa_sem_capuz)
      for (const side of [1, -1] as const) {
        const env = sampleTorsoSlice(head, -176, 12, 46);
        fabric.addSculptedPocket(
          side * (env.rx * 0.46),
          -176,
          env.cz - env.rzBack - 3.6,
          side * 0.26,
          -0.06,
          -0.96,
          side * 0.96,
          0,
          0.26,
          0,
          1,
          0,
          8.2,
          9.4,
          1.8,
          pal.cargo,
          pal.cargoDeep,
          false
        );
      }

      // 3b. Left & Right Relaxed Cargo Legs + Knee Creases + 4 Side Cargo Pockets
      for (const side of [1, -1] as const) {
        const lCols = 18;
        const lRows = 12;
        const yStart = crotchY + 12;
        const yEnd = bootTopY - 8;
        const legRings: number[][] = [];

        for (let r = 0; r <= lRows; r++) {
          const t = r / lRows;
          const y = yStart + (yEnd - yStart) * t;
          const env = sampleLegSlice(head, y, side, 12);
          const nearKnee = Math.exp(-Math.pow((y - kneeY) / 18, 2));
          const nearBoot = t > 0.84 ? (t - 0.84) / 0.16 : 0;
          const pad = nearBoot > 0.55 ? 2.4 : 4.8 + nearKnee * 1.4 + (nearBoot > 0 && nearBoot <= 0.55 ? 2.2 : 0);
          const ring: number[] = [];

          for (let c = 0; c < lCols; c++) {
            const ang = (c / lCols) * Math.PI * 2;
            const fold =
              0.045 * Math.sin(t * 18 + Math.cos(ang) * 2.2) * (0.4 + nearKnee * 0.7 + nearBoot * 0.6);
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const rx = (env.rx + pad) * (1 + fold);
            const rz = ((sa >= 0 ? env.rzFront : env.rzBack) + pad) * (1 + fold);
            const x = env.cx + ca * rx;
            const z = env.cz + sa * rz;
            const seamDip = Math.abs(y - (kneeY + 16)) < 5 ? 0.84 : 1.0;
            const shade = seamDip * (0.96 + fold * 2.2);
            ring.push(fabric.addVert(x, y, z, pal.cargo, shade));
          }
          legRings.push(ring);
        }
        for (let r = 0; r < lRows; r++) {
          fabric.bridgeRings(legRings[r], legRings[r + 1], true, r);
        }

        // Upper outer-thigh Cargo Flap Pocket
        const thighY = crotchY - 38;
        const thighEnv = sampleLegSlice(head, thighY, side, 14);
        fabric.addSculptedPocket(
          thighEnv.cx + side * (thighEnv.rx + 4.4),
          thighY,
          thighEnv.cz + 1.0,
          side,
          0,
          0.08,
          0,
          0,
          -side,
          0,
          1,
          0,
          10.5,
          16.5,
          5.2,
          pal.cargo,
          pal.cargoDeep,
          true
        );

        // Lower outer-shin Utility Flap Pocket
        const shinY = kneeY - 36;
        const shinEnv = sampleLegSlice(head, shinY, side, 14);
        fabric.addSculptedPocket(
          shinEnv.cx + side * (shinEnv.rx + 4.0),
          shinY,
          shinEnv.cz + 1.0,
          side,
          0,
          0.1,
          0,
          0,
          -side,
          0,
          1,
          0,
          7.8,
          10.8,
          3.6,
          pal.cargo,
          pal.cargoDeep,
          true
        );
      }
    }
  }

  // =========================================================================
  // 4. CROSSBODY MESSENGER SATCHEL BAG + DIAGONAL STRAP (Left Shoulder → Right Hip)
  // =========================================================================
  if (state.bagEnabled) {
    // 4a. Diagonal Leather Strap hugging cleanly over Left Shoulder (+X) down to Right Hip (-X)
    const strapSteps = 22;
    const strapW = 4.6;
    const strapRings: number[][] = [];
    for (let i = 0; i <= strapSteps; i++) {
      const u = i / strapSteps; // 0 = right hip front -> 0.5 = left shoulder top -> 1.0 = right hip back
      const isFront = u <= 0.5;
      const s = isFront ? u * 2 : (1 - u) * 2; // 0 = right hip, 1 = left shoulder
      const y = -168 + s * 116; // -168 .. -52
      const env = sampleTorsoSlice(head, Math.min(-56, y), 14, 46);
      const x = -env.rx * 0.92 + s * (env.rx * 1.68);
      const normX = Math.max(-0.98, Math.min(0.98, (x - env.cx) / Math.max(12, env.rx + 6)));
      const arch = Math.sqrt(Math.max(0.05, 1 - normX * normX));
      const pad = 7.8;
      const z =
        u > 0.45 && u < 0.55
          ? env.cz + (0.5 - u) * 58
          : isFront
          ? env.cz + (env.rzFront + pad) * arch + 2.5
          : env.cz - (env.rzBack + pad + 2.2) * arch - 2.2;
      const yShoulderLift = u > 0.44 && u < 0.56 ? Math.cos(((u - 0.5) / 0.06) * Math.PI * 0.5) * 8.5 : 0;

      // Cross-section of flat beveled leather strap (4 verts)
      const v0 = leather.addVert(x - strapW * 0.72, y + yShoulderLift + strapW * 0.45, z + (isFront ? 1.0 : -1.0), pal.bag, 0.98);
      const v1 = leather.addVert(x + strapW * 0.72, y + yShoulderLift - strapW * 0.45, z + (isFront ? 1.0 : -1.0), pal.bag, 1.04);
      const v2 = leather.addVert(x + strapW * 0.65, y + yShoulderLift - strapW * 0.4, z - (isFront ? 1.2 : -1.2), pal.bag, 0.78);
      const v3 = leather.addVert(x - strapW * 0.65, y + yShoulderLift + strapW * 0.4, z - (isFront ? 1.2 : -1.2), pal.bag, 0.78);
      strapRings.push([v0, v1, v2, v3]);
    }
    for (let i = 0; i < strapSteps; i++) {
      leather.bridgeRings(strapRings[i], strapRings[i + 1], true, i);
    }

    // 4b. Contoured Saddle Satchel Bag at Right Hip (-X, matching frente/lado/costas!)
    const hipEnv = sampleTorsoSlice(head, -174, 14, 48);
    const bagX = -hipEnv.rx - 14.5;
    const bagY = -176;
    const bagZ = hipEnv.cz - 3.5;

    // Multi-ring contoured saddle satchel (flat inner hug face, curved outer flap belly)
    const bagCols = 16;
    const bagLayers: Array<[number, number, number, number, number]> = [
      // [dx, scaleY, scaleZ, tiltY, shade]
      [7.2, 0.62, 0.64, 0, 0.72], // inner body-hugging back wall
      [4.5, 0.94, 0.96, 0, 0.88],
      [-2.5, 1.04, 1.06, -1.2, 1.02], // wide gusset belly
      [-10.2, 0.96, 0.98, -2.0, 1.08], // outer contoured front
      [-14.2, 0.64, 0.68, -2.2, 1.0],
    ];
    const bagRings: number[][] = [];
    for (let li = 0; li < bagLayers.length; li++) {
      const [dx, sy, sz, ty, shade] = bagLayers[li];
      const ring: number[] = [];
      for (let c = 0; c < bagCols; c++) {
        const a = (c / bagCols) * Math.PI * 2;
        // Saddle curve: slightly flatter top, fuller rounded bottom
        const rY = 23.5 * sy * (Math.sin(a) > 0 ? 0.88 : 1.08);
        const rZ = 21.0 * sz;
        const x = bagX + dx;
        const y = bagY + ty + Math.sin(a) * rY;
        const z = bagZ + Math.cos(a) * rZ;
        ring.push(leather.addVert(x, y, z, pal.bag, shade));
      }
      bagRings.push(ring);
    }
    for (let li = 0; li < bagLayers.length - 1; li++) {
      leather.bridgeRings(bagRings[li], bagRings[li + 1], true, li);
    }
    // Cap inner & outer bag faces
    const capIn = leather.addVert(bagX + 8.0, bagY, bagZ, pal.bag, 0.68);
    const capOut = leather.addVert(bagX - 15.2, bagY - 2.2, bagZ, pal.bag, 1.06);
    for (let c = 0; c < bagCols; c++) {
      const nc = (c + 1) % bagCols;
      leather.idx.push(capIn, bagRings[0][nc], bagRings[0][c]);
      leather.idx.push(capOut, bagRings[bagRings.length - 1][c], bagRings[bagRings.length - 1][nc]);
    }
    // Metallic buckle on outer satchel flap
    const bX = bagX - 15.6;
    const bY = bagY - 4.0;
    const bZ = bagZ;
    const m0 = metal.addVert(bX, bY + 3.2, bZ - 2.8, pal.metal, 1.1);
    const m1 = metal.addVert(bX, bY + 3.2, bZ + 2.8, pal.metal, 1.1);
    const m2 = metal.addVert(bX, bY - 3.2, bZ + 2.8, pal.metal, 0.9);
    const m3 = metal.addVert(bX, bY - 3.2, bZ - 2.8, pal.metal, 0.9);
    metal.idx.push(m0, m1, m2, m0, m2, m3);
  }

  // =========================================================================
  // 5. GROUNDED LACE-UP COMBAT BOOTS (Left & Right, flush at floorY)
  // =========================================================================
  if (state.bootsEnabled) {
    for (const side of [1, -1] as const) {
      const ankleEnv = sampleLegSlice(head, floorY + 38, side, 14);
      const topEnv = sampleLegSlice(head, bootTopY, side, 12);
      const bCols = 16;

      // 8 anatomical vertical boot rings: Lug Sole Bottom -> Sole Edge -> Vamp/Toe -> Instep -> Ankle -> Mid Shaft -> Collar
      const bootSlices: Array<{
        y: number;
        cx: number;
        cz: number;
        rx: number;
        rzF: number;
        rzB: number;
        isSole: boolean;
        shade: number;
      }> = [
        { y: floorY + 0.3, cx: ankleEnv.cx, cz: ankleEnv.cz + 8.5, rx: 14.2, rzF: 29.0, rzB: 16.5, isSole: true, shade: 0.72 },
        { y: floorY + 7.5, cx: ankleEnv.cx, cz: ankleEnv.cz + 8.0, rx: 14.6, rzF: 29.8, rzB: 17.0, isSole: true, shade: 0.86 },
        { y: floorY + 11.5, cx: ankleEnv.cx, cz: ankleEnv.cz + 7.2, rx: 13.8, rzF: 28.2, rzB: 15.8, isSole: false, shade: 0.92 },
        { y: floorY + 23.0, cx: ankleEnv.cx, cz: ankleEnv.cz + 4.5, rx: 12.6, rzF: 21.8, rzB: 14.4, isSole: false, shade: 1.04 },
        { y: floorY + 38.0, cx: ankleEnv.cx, cz: ankleEnv.cz + 0.5, rx: ankleEnv.rx + 4.2, rzF: ankleEnv.rzFront + 5.2, rzB: ankleEnv.rzBack + 4.0, isSole: false, shade: 0.96 },
        { y: floorY + 58.0, cx: (ankleEnv.cx + topEnv.cx) * 0.5, cz: (ankleEnv.cz + topEnv.cz) * 0.5, rx: topEnv.rx + 4.6, rzF: topEnv.rzFront + 4.8, rzB: topEnv.rzBack + 4.4, isSole: false, shade: 1.0 },
        { y: bootTopY - 6, cx: topEnv.cx, cz: topEnv.cz, rx: topEnv.rx + 4.8, rzF: topEnv.rzFront + 4.8, rzB: topEnv.rzBack + 4.6, isSole: false, shade: 0.94 },
        { y: bootTopY, cx: topEnv.cx, cz: topEnv.cz, rx: topEnv.rx + 3.4, rzF: topEnv.rzFront + 3.6, rzB: topEnv.rzBack + 3.4, isSole: false, shade: 0.80 },
      ];

      const bRings: number[][] = [];
      for (let si = 0; si < bootSlices.length; si++) {
        const s = bootSlices[si];
        const ring: number[] = [];
        for (let c = 0; c < bCols; c++) {
          const ang = (c / bCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const rz = sa >= 0 ? s.rzF : s.rzB;
          // Crisp lug tread notches along sole rim
          const tread = s.isSole && si === 0 ? 1.0 + 0.04 * Math.sin(c * 4.0) : 1.0;
          const x = s.cx + ca * s.rx * tread;
          const z = s.cz + sa * rz * tread;
          ring.push(leather.addVert(x, s.y, z, s.isSole ? pal.sole : pal.boots, s.shade));
        }
        bRings.push(ring);
      }
      for (let si = 0; si < bRings.length - 1; si++) {
        leather.bridgeRings(bRings[si], bRings[si + 1], true, si);
      }
      // Close sole bottom cleanly
      const soleCenter = leather.addVert(ankleEnv.cx, floorY + 0.2, ankleEnv.cz + 6, pal.sole, 0.6);
      for (let c = 0; c < bCols; c++) {
        leather.idx.push(soleCenter, bRings[0][(c + 1) % bCols], bRings[0][c]);
      }

      // 6 Criss-Cross Shoelace Bars + Metal Eyelets up front of boot shaft!
      for (let li = 0; li < 6; li++) {
        const lt = li / 5;
        const ly = floorY + 26 + lt * (bootTopY - floorY - 34);
        const lEnv = sampleLegSlice(head, ly, side, 12);
        const lz = lEnv.cz + lEnv.rzFront + (li === 0 ? 10.5 : 6.2 - lt * 1.1);
        const lx = lEnv.cx;
        const halfL = 4.8;
        const v0 = metal.addVert(lx - halfL, ly - 0.8, lz + 0.6, pal.metal, 1.04);
        const v1 = metal.addVert(lx + halfL, ly + 1.2, lz + 0.6, pal.metal, 1.04);
        const v2 = metal.addVert(lx + halfL, ly - 0.4, lz + 1.2, pal.metal, 0.92);
        const v3 = metal.addVert(lx - halfL, ly - 2.2, lz + 1.2, pal.metal, 0.92);
        metal.idx.push(v0, v3, v1, v1, v3, v2);
      }
    }
  }

  // =========================================================================
  // 6. TACTICAL KNUCKLE GLOVES (Wrist Strap + Contoured Palm/Back Shell)
  // =========================================================================
  if (state.glovesEnabled) {
    for (const side of [1, -1] as const) {
      const fa = avgZoneCenterSide(head, 'forearm', side);
      const ha = avgZoneCenterSide(head, 'hand', side);
      if (!fa || !ha) continue;

      let dx = ha[0] - fa[0];
      let dy = ha[1] - fa[1];
      let dz = ha[2] - fa[2];
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;

      let ux = -dy;
      let uy = dx;
      let uz = 0;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      if (uy < 0) {
        ux = -ux;
        uy = -uy;
      }
      let fx = dy * uz - dz * uy;
      let fy = dz * ux - dx * uz;
      let fz = dx * uy - dy * ux;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;

      // Wrist cuff -> mid palm -> padded knuckle ridge
      const gStations: Array<[number, number, number, number]> = [
        [0.44, 7.2, 6.2, 0.82], // wrist strap cuff
        [0.56, 7.6, 6.6, 0.96],
        [0.72, 6.4, 8.8, 1.04], // palm
        [0.92, 6.8, 9.6, 1.12], // knuckle armor ridge
        [1.04, 5.2, 8.6, 0.92], // finger base opening
      ];
      const gCols = 12;
      const gRings: number[][] = [];
      for (let si = 0; si < gStations.length; si++) {
        const [frac, rU, rF, sh] = gStations[si];
        const cx = fa[0] + dx * dl * frac;
        const cy = fa[1] + dy * dl * frac;
        const cz = fa[2] + dz * dl * frac;
        const ring: number[] = [];
        for (let c = 0; c < gCols; c++) {
          const ang = (c / gCols) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const knuckleBump = si === 3 && ca > 0.2 ? 1.4 : 0;
          const x = cx + ux * ca * (rU + knuckleBump) + fx * sa * rF;
          const y = cy + uy * ca * (rU + knuckleBump) + fy * sa * rF;
          const z = cz + uz * ca * (rU + knuckleBump) + fz * sa * rF;
          ring.push(leather.addVert(x, y, z, pal.gloves, sh));
        }
        gRings.push(ring);
      }
      for (let si = 0; si < gRings.length - 1; si++) {
        leather.bridgeRings(gRings[si], gRings[si + 1], true, si);
      }
    }
  }

  const parts: GenericExportMeshPart[] = [
    fabric.toPart('casualFabric', 'fabric', state.enabled && fabric.idx.length > 0),
    leather.toPart('casualLeather', 'leather', state.enabled && leather.idx.length > 0),
    metal.toPart('casualMetal', 'metal', state.enabled && metal.idx.length > 0),
  ];

  let totalVerts = 0;
  let totalTris = 0;
  for (const p of parts) {
    totalVerts += Math.floor(p.pos.length / 3);
    totalTris += Math.floor(p.indices.length / 3);
  }

  return { parts, totalVerts, totalTris };
}
