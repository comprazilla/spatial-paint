import { bakeSmoothShell, buildMeshFromPackedJSON, weldMeshVertices } from './meshEngine';
import type { FacePoseState, FacePoly, MeshShell, PackedMeshJSON, Vertex3D } from './types';

/**
 * Mini Maga Mirai — Multi-Part Illustrated 3D Character Painter
 *
 * Classifies all topological components of mini_maga_mirai_remodeled, strips hidden
 * Painter-era alpha-card boxes that would occlude the face/hat, preserves smooth
 * welded vertex normals across UV quadrant seams, generates a crisp 2048x1024
 * illustrated texture atlas (Face, Witch Hat, Sailor Jacket & Sleeves, Striped
 * Leggings & Roller Skate Boots), and renders alpha-masked golden feathered wings
 * onto the exact 3D staff wing cards.
 */

const BODY_CX = -18.1;
const ATLAS_W = 2048;
const ATLAS_H = 1024;

type ComponentZone =
  | 'body'
  | 'jacket'
  | 'hat'
  | 'bow'
  | 'hair_front'
  | 'hair_back'
  | 'hair_cyan'
  | 'hair_clip'
  | 'ear'
  | 'choker'
  | 'pouch'
  | 'ankle_strap'
  | 'belt_charm'
  | 'skate_boot'
  | 'skate_wheel'
  | 'skate_stopper'
  | 'skate_truck'
  | 'staff_shaft'
  | 'staff_frame'
  | 'staff_heart'
  | 'staff_wing_l'
  | 'staff_wing_r'
  | 'hidden_card';

interface CompInfo {
  root: number;
  tris: number[];
  verts: Set<number>;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cy: number;
  cz: number;
  zone: ComponentZone;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToRgb01(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

/**
 * Classifies each welded connected component by geometric signature so painting
 * stays robust even if triangle order varies.
 */
function classifyComponent(c: CompInfo, rankByTris: number): ComponentZone {
  const nTris = c.tris.length;
  if (rankByTris === 0) return 'body';
  if (rankByTris === 1) return 'jacket';
  if (rankByTris === 2 && c.maxY > 150) return 'hat';

  // Magic Staff pieces (all sit around X > 95)
  if (c.minX > 95) {
    if (nTris <= 4 && c.maxY < 60 && c.minY > 5) {
      return c.cx < 160 ? 'staff_wing_l' : 'staff_wing_r';
    }
    if (c.minY < -100) return 'staff_shaft';
    if (c.minY > 30 && c.maxY < 86 && c.maxX - c.minX < 44) return 'staff_heart';
    return 'staff_frame';
  }

  // Roller Skates (Y < -305)
  if (c.maxY < -305) {
    if (nTris >= 36 && c.minY > -390) return 'skate_boot';
    if (nTris >= 22 && c.minY < -400) return 'skate_wheel';
    if (nTris >= 14 && c.minZ > 15) return 'skate_stopper';
    return 'skate_truck';
  }

  // Left ankle gold strap
  if (c.minY > -315 && c.maxY < -280 && c.cx < -20) return 'ankle_strap';

  // Dark thigh pouch
  if (c.minY > -210 && c.maxY < -155 && c.cx > 8) return 'pouch';

  // Chest bow & hanging bow ribbons
  if (c.minZ > 42 && c.minY > -95 && c.maxY < -20 && c.minX > -52 && c.maxX < 18) {
    return 'bow';
  }

  // Small hip/collar belt charm
  if (c.minZ > 24 && c.maxY < -18 && c.minY > -120 && nTris <= 4) {
    return 'belt_charm';
  }

  // Black neck choker
  if (c.minY > 6 && c.maxY < 24 && Math.abs(c.cx - BODY_CX) < 8 && c.maxZ < 15) {
    return 'choker';
  }

  // Front hair bangs + side face-framing locks
  if (nTris >= 70 && c.maxY > 80 && c.maxZ > 45) return 'hair_front';

  // Signature cyan/aqua front bang highlight strand
  if (c.minY > 52 && c.maxY > 82 && c.minZ > 24 && c.maxX - c.minX < 16) {
    return 'hair_cyan';
  }

  // Hidden Painter-version ahoge cards inside/behind hat (flat Z near -1..-3, Y > 80)
  if (c.minY > 78 && c.maxZ - c.minZ < 2.5 && c.minZ > -6 && c.maxZ < 4) {
    return 'hidden_card';
  }

  // Hidden interior head expression cards (flat Z ~ 7..9, Y 68..88)
  if (c.minY > 66 && c.maxY < 90 && c.maxZ - c.minZ < 1.5 && c.minZ > 5 && c.maxZ < 12) {
    return 'hidden_card';
  }

  // Hidden floating glasses frame (#34) & flat eye/lash/brow/mouth alpha-card quads in front of face
  if (
    c.minY > 22 &&
    c.maxY < 68 &&
    c.minZ > 2 &&
    c.maxZ > 15 &&
    c.minX > -52 &&
    c.maxX < 16
  ) {
    return 'hidden_card';
  }

  // Ears (symmetric skin pieces at sides of head)
  if (
    c.minY > 30 &&
    c.maxY < 60 &&
    c.minZ > -18 &&
    c.maxZ < 4 &&
    Math.abs(Math.abs(c.cx - BODY_CX) - 28.2) < 6
  ) {
    return 'ear';
  }

  // Ice-blue side hair clips/ribbons visible behind cheeks
  if (
    c.minY > 30 &&
    c.maxY < 58 &&
    c.minZ < -34 &&
    c.maxZ > -44 &&
    Math.abs(Math.abs(c.cx - BODY_CX) - 49) < 8 &&
    nTris <= 6
  ) {
    return 'hair_clip';
  }

  // Remaining head/back components are lavender back hair & curls
  if (c.maxY > -45 && c.minZ < -10) return 'hair_back';

  return 'hair_back';
}

/**
 * Computes Atlas Quadrant UVs (0..1, 0..1 with flipY=false -> V=0 top, V=1 bottom).
 * Quadrant layout on 2048x1024 canvas:
 *   Q0 (U: 0.00..0.50, V: 0.00..0.50): Anime Face (front of head)
 *   Q1 (U: 0.50..1.00, V: 0.00..0.50): Witch Hat (crown band + gold diamonds + brim)
 *   Q2 (U: 0.00..0.50, V: 0.50..1.00): Sailor Jacket, Collar, Sleeves & Hem
 *   Q3 (U: 0.50..1.00, V: 0.50..1.00): Striped Leggings & Roller Skate Boots
 */
function classifyTriangleAtlasMode(
  zone: ComponentZone,
  cx: number,
  cy: number,
  cz: number,
  nx: number,
  nz: number
): 'face' | 'hat' | 'jacket_torso' | 'jacket_sleeve' | 'legs' | 'skate_boot' | 'vertex' {
  if (zone === 'hat') return 'hat';
  if (zone === 'skate_boot') return 'skate_boot';
  if (zone === 'jacket') {
    const adx = Math.abs(cx - BODY_CX);
    // Dangling dark strap on right hip
    if (adx > 46 && cy < -140) return 'vertex';
    if (adx > 62 && cy > -42) return 'jacket_sleeve';
    return 'jacket_torso';
  }
  if (zone === 'body') {
    // Front face region on head (facing forward)
    if (cy >= 17 && cy <= 82 && cz > 9 && nz > 0.15 && Math.abs(cx - BODY_CX) < 34) {
      return 'face';
    }
    // Legs region (striped leggings + knee pads + gold bands + shins)
    if (cy < -104) {
      return 'legs';
    }
    return 'vertex';
  }
  return 'vertex';
}

function computeAtlasUvForVertex(
  mode: 'face' | 'hat' | 'jacket_torso' | 'jacket_sleeve' | 'legs' | 'skate_boot',
  x: number,
  y: number,
  z: number,
  triCx: number
): [number, number] {
  const dx = x - BODY_CX;

  if (mode === 'face') {
    // Planar front-face UV in Q0 (U: 0.02..0.48, V: 0.02..0.48)
    // Character face spans dx in [-30..+30], y in [18..82]
    const lu = clamp((dx + 32) / 64, 0, 1);
    const lv = clamp((82 - y) / 64, 0, 1);
    return [0.02 + lu * 0.46, 0.02 + lv * 0.46];
  }

  if (mode === 'hat') {
    // Tilted Witch Hat coordinate in Q1 (U: 0.52..0.98, V: 0.02..0.48)
    // Use folded front/back angle (symmetric left/right) to eliminate cylindrical wrap seam!
    const yHat = y - dx * 0.145;
    const rHat = Math.hypot(dx, z);
    const ang = Math.atan2(dx, z); // -PI..PI
    const lu = clamp(Math.abs(ang) / Math.PI, 0, 1);
    // Map brim outer (rHat > 48, yHat < 96) to bottom of Q1, crown base band to mid, tip to top
    let lv: number;
    if (rHat > 52 && yHat < 102) {
      // Brim: rHat 48..108 -> lv 0.72..0.98
      lv = 0.72 + clamp((rHat - 48) / 60, 0, 1) * 0.26;
    } else {
      // Crown cone: yHat 80..180 -> lv 0.70..0.02
      lv = 0.70 - clamp((yHat - 80) / 102, 0, 1) * 0.68;
    }
    return [0.52 + lu * 0.46, 0.02 + clamp(lv, 0, 1) * 0.46];
  }

  if (mode === 'jacket_sleeve') {
    // Sleeves mapped into right sub-strip of Q2 (U: 0.34..0.48, V: 0.52..0.98)
    // Distance along sleeve adx: 58..178 -> V from top (shoulder) to bottom (white cuff)
    const adx = Math.abs(dx);
    const lv = clamp((adx - 58) / 120, 0, 1);
    const lu = clamp((y + 24) / 44, 0, 1);
    return [0.35 + lu * 0.13, 0.52 + lv * 0.46];
  }

  if (mode === 'jacket_torso') {
    // Torso jacket + sailor collar + gold hem in left part of Q2 (U: 0.02..0.33, V: 0.52..0.98)
    // Symmetric |dx| in [0..68] -> U, y in [18..-160] -> V
    const lu = clamp(Math.abs(dx) / 68, 0, 1);
    const lv = clamp((18 - y) / 178, 0, 1);
    return [0.02 + lu * 0.31, 0.52 + lv * 0.46];
  }

  if (mode === 'legs') {
    // Striped leggings + knee pads + gold cuffs + shins in left part of Q3 (U: 0.52..0.78, V: 0.52..0.98)
    // Determine which leg using triangle centroid X relative to BODY_CX
    const legCenterX = triCx < BODY_CX ? BODY_CX - 20.5 : BODY_CX + 20.5;
    const ldx = x - legCenterX;
    // Symmetric angle around each leg (0 at front +Z, 1 at back -Z) -> crisp seam-free vertical stripes!
    const ang = Math.abs(Math.atan2(ldx, z + 2)) / Math.PI;
    const lv = clamp((-104 - y) / 216, 0, 1);
    return [0.52 + clamp(ang, 0, 1) * 0.26, 0.52 + lv * 0.46];
  }

  // skate_boot in right part of Q3 (U: 0.80..0.98, V: 0.52..0.98)
  const bootCenterX = triCx < BODY_CX ? -38.3 : 2.1;
  const bdx = x - bootCenterX;
  const ang = Math.abs(Math.atan2(bdx, z + 4)) / Math.PI;
  const lv = clamp((-309 - y) / 73, 0, 1);
  return [0.80 + clamp(ang, 0, 1) * 0.18, 0.52 + lv * 0.46];
}

function computeVertexColorForZone(
  zone: ComponentZone,
  x: number,
  y: number,
  z: number
): [number, number, number] {
  const dx = x - BODY_CX;
  const adx = Math.abs(dx);

  switch (zone) {
    case 'body': {
      // Back/top of head under hair -> soft lavender-shadowed skin/hairline
      if (y > 68 && z < 8) {
        return hexToRgb01(0x9b74c9);
      }
      // Fingertips -> subtle lilac nail accent
      if (adx > 186) {
        return hexToRgb01(0xd2b3f0);
      }
      // Subtle warm porcelain skin gradient
      const skinLight = hexToRgb01(0xf7e9e6);
      const skinWarm = hexToRgb01(0xe8d2d2);
      return mixRgb(skinWarm, skinLight, smoothstep(-40, 60, y));
    }
    case 'jacket': {
      // Dangling hip strap (dark charcoal-plum)
      return hexToRgb01(0x4a3b5c);
    }
    case 'bow': {
      // Rich golden yellow chest bow & ribbons with subtle vertical shading
      const topGold = hexToRgb01(0xebc04c);
      const botGold = hexToRgb01(0xc4912d);
      return mixRgb(botGold, topGold, smoothstep(-90, -36, y));
    }
    case 'hair_front': {
      // Luminous anime lavender bangs & face-framing locks
      const rootCol = hexToRgb01(0x9a70d1);
      const midCol = hexToRgb01(0xba92eb);
      const tipCol = hexToRgb01(0x885ec2);
      const t = smoothstep(-25, 92, y);
      if (t > 0.55) return mixRgb(midCol, rootCol, (t - 0.55) / 0.45);
      return mixRgb(tipCol, midCol, t / 0.55);
    }
    case 'hair_back': {
      // Soft curly lavender back hair & twin-tails (richer depth behind shoulders)
      const deepLav = hexToRgb01(0x7c57b3);
      const midLav = hexToRgb01(0xa67ed9);
      const hiLav = hexToRgb01(0xc39ff0);
      const t = smoothstep(-38, 60, y);
      const zBoost = smoothstep(-74, -22, z);
      return mixRgb(deepLav, mixRgb(midLav, hiLav, zBoost * 0.5), t);
    }
    case 'hair_cyan': {
      // Signature pastel cyan/aqua highlight lock on bangs
      const aquaTop = hexToRgb01(0x6adcf5);
      const aquaBot = hexToRgb01(0xb8f3ff);
      return mixRgb(aquaBot, aquaTop, smoothstep(58, 92, y));
    }
    case 'hair_clip': {
      // Ice-blue crystal hair clips beside cheeks
      return mixRgb(hexToRgb01(0x9bcdf5), hexToRgb01(0xdcf1ff), smoothstep(33, 54, y));
    }
    case 'ear': {
      return hexToRgb01(0xf2e1df);
    }
    case 'choker': {
      // Black choker with tiny golden front clasp
      if (z > 6 && adx < 3.2) return hexToRgb01(0xebc04d);
      return hexToRgb01(0x272130);
    }
    case 'pouch': {
      // Matte dark charcoal thigh pouch
      return mixRgb(hexToRgb01(0x3a3742), hexToRgb01(0x545060), smoothstep(-200, -165, y));
    }
    case 'ankle_strap': {
      return hexToRgb01(0xd9ab3e);
    }
    case 'belt_charm': {
      return hexToRgb01(0xd8c8f2);
    }
    case 'skate_wheel': {
      // Bright golden roller-skate wheels
      return mixRgb(hexToRgb01(0xc8962e), hexToRgb01(0xf2c84e), smoothstep(-412, -380, y));
    }
    case 'skate_stopper': {
      return hexToRgb01(0x6e568f);
    }
    case 'skate_truck': {
      return hexToRgb01(0xa3a5bd);
    }
    case 'staff_shaft':
    case 'staff_frame': {
      // Warm rich mahogany wood staff
      return mixRgb(hexToRgb01(0x4d2b19), hexToRgb01(0x6e3f24), smoothstep(-350, 110, y));
    }
    case 'staff_heart': {
      // Pure luminous white floating heart inside staff head
      return mixRgb(hexToRgb01(0xeae6fa), hexToRgb01(0xffffff), smoothstep(42, 76, y));
    }
    default:
      return hexToRgb01(0x9b7cc9);
  }
}

/**
 * Builds the fully classified, cleanly welded-normal, UV-mapped & vertex-colored
 * MeshShell for Mini Maga Mirai.
 */
export function buildPaintedMiniMagaShell(data: PackedMeshJSON): MeshShell {
  const raw = buildMeshFromPackedJSON(data);
  const welded = weldMeshVertices(raw.verts, raw.faces, 0.05);
  const wV = welded.verts.length;
  const wF = welded.faces.length;

  // 1. Precompute buttery-smooth vertex normals on the welded topology BEFORE any UV seam split
  const weldedNorms = new Float32Array(wV * 3);
  const triFaceNorms = new Float32Array(wF * 3);
  for (let fi = 0; fi < wF; fi++) {
    const fv = welded.faces[fi].v;
    const a = welded.verts[fv[0]];
    const b = welded.verts[fv[1]];
    const c = welded.verts[fv[2]];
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
    triFaceNorms[fi * 3] = nx;
    triFaceNorms[fi * 3 + 1] = ny;
    triFaceNorms[fi * 3 + 2] = nz;
    for (let k = 0; k < fv.length; k++) {
      const i3 = fv[k] * 3;
      weldedNorms[i3] += nx;
      weldedNorms[i3 + 1] += ny;
      weldedNorms[i3 + 2] += nz;
    }
  }
  for (let i = 0; i < wV; i++) {
    const i3 = i * 3;
    const nl = Math.hypot(weldedNorms[i3], weldedNorms[i3 + 1], weldedNorms[i3 + 2]) || 1;
    weldedNorms[i3] /= nl;
    weldedNorms[i3 + 1] /= nl;
    weldedNorms[i3 + 2] /= nl;
  }

  // 2. Union-Find connected components
  const parent = new Int32Array(wV);
  for (let i = 0; i < wV; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let fi = 0; fi < wF; fi++) {
    const fv = welded.faces[fi].v;
    for (let k = 1; k < fv.length; k++) unite(fv[0], fv[k]);
  }

  const compMap = new Map<number, CompInfo>();
  for (let fi = 0; fi < wF; fi++) {
    const fv = welded.faces[fi].v;
    const r = find(fv[0]);
    let rec = compMap.get(r);
    if (!rec) {
      rec = {
        root: r,
        tris: [],
        verts: new Set<number>(),
        minX: 1e9,
        maxX: -1e9,
        minY: 1e9,
        maxY: -1e9,
        minZ: 1e9,
        maxZ: -1e9,
        cx: 0,
        cy: 0,
        cz: 0,
        zone: 'hair_back',
      };
      compMap.set(r, rec);
    }
    rec.tris.push(fi);
    for (let k = 0; k < fv.length; k++) {
      const vi = fv[k];
      if (!rec.verts.has(vi)) {
        rec.verts.add(vi);
        const vt = welded.verts[vi];
        if (vt.x < rec.minX) rec.minX = vt.x;
        if (vt.x > rec.maxX) rec.maxX = vt.x;
        if (vt.y < rec.minY) rec.minY = vt.y;
        if (vt.y > rec.maxY) rec.maxY = vt.y;
        if (vt.z < rec.minZ) rec.minZ = vt.z;
        if (vt.z > rec.maxZ) rec.maxZ = vt.z;
        rec.cx += vt.x;
        rec.cy += vt.y;
        rec.cz += vt.z;
      }
    }
  }

  const sortedComps = [...compMap.values()].sort((a, b) => b.tris.length - a.tris.length);
  for (let i = 0; i < sortedComps.length; i++) {
    const c = sortedComps[i];
    const nv = Math.max(1, c.verts.size);
    c.cx /= nv;
    c.cy /= nv;
    c.cz /= nv;
    c.zone = classifyComponent(c, i);
  }

  // 3. Build clean render mesh (skipping hidden alpha cards, extracting staff wing cards,
  //    splitting vertices ONLY at UV-mode boundaries while preserving smooth welded normals!)
  const outVerts: Vertex3D[] = [];
  const outFaces: FacePoly[] = [];
  const outNormals: number[] = [];
  const outColors: number[] = [];
  const outUvs: number[] = [];
  const outMasks: number[] = [];
  const wingCards: Array<{ restPositions: Float32Array; uvs: Float32Array }> = [];

  const vertCache = new Map<string, number>();

  for (let ci = 0; ci < sortedComps.length; ci++) {
    const c = sortedComps[ci];
    if (c.zone === 'hidden_card') continue;

    // Extract feathered golden staff wing cards into dedicated alpha-tested geometry
    if (c.zone === 'staff_wing_l' || c.zone === 'staff_wing_r') {
      const posList: number[] = [];
      const uvList: number[] = [];
      const spanX = Math.max(1e-3, c.maxX - c.minX);
      const spanY = Math.max(1e-3, c.maxY - c.minY);
      const isLeft = c.zone === 'staff_wing_l';
      for (let t = 0; t < c.tris.length; t++) {
        const fv = welded.faces[c.tris[t]].v;
        for (let k = 0; k < 3; k++) {
          const vt = welded.verts[fv[k]];
          posList.push(vt.x, vt.y, vt.z);
          // U=0 is inner root attached to staff, U=1 is outer feather tips
          const rawU = (vt.x - c.minX) / spanX;
          const u = isLeft ? 1 - rawU : rawU;
          const v = (c.maxY - vt.y) / spanY; // V=0 top, V=1 bottom (flipY=false)
          uvList.push(clamp(u, 0, 1), clamp(v, 0, 1));
        }
      }
      wingCards.push({
        restPositions: new Float32Array(posList),
        uvs: new Float32Array(uvList),
      });
      continue;
    }

    for (let t = 0; t < c.tris.length; t++) {
      const fi = c.tris[t];
      const fv = welded.faces[fi].v;
      const a = welded.verts[fv[0]];
      const b = welded.verts[fv[1]];
      const d = welded.verts[fv[2]];
      const tcx = (a.x + b.x + d.x) / 3;
      const tcy = (a.y + b.y + d.y) / 3;
      const tcz = (a.z + b.z + d.z) / 3;
      const fnx = triFaceNorms[fi * 3];
      const fnz = triFaceNorms[fi * 3 + 2];

      const mode = classifyTriangleAtlasMode(c.zone, tcx, tcy, tcz, fnx, fnz);
      const legSideKey =
        mode === 'legs' || mode === 'skate_boot' ? (tcx < BODY_CX ? 'R' : 'L') : '';
      const newFaceIndices: number[] = [];

      for (let k = 0; k < 3; k++) {
        const origVi = fv[k];
        const key = `${origVi}|${c.zone}|${mode}|${legSideKey}`;
        let mapped = vertCache.get(key);
        if (mapped === undefined) {
          mapped = outVerts.length;
          vertCache.set(key, mapped);
          const vt = welded.verts[origVi];
          outVerts.push({ x: vt.x, y: vt.y, z: vt.z, sym: false });
          outNormals.push(
            weldedNorms[origVi * 3],
            weldedNorms[origVi * 3 + 1],
            weldedNorms[origVi * 3 + 2]
          );

          const rgb = computeVertexColorForZone(c.zone, vt.x, vt.y, vt.z);
          outColors.push(rgb[0], rgb[1], rgb[2]);

          if (mode === 'vertex') {
            outUvs.push(0, 0);
            outMasks.push(0);
          } else {
            const [u, v] = computeAtlasUvForVertex(mode, vt.x, vt.y, vt.z, tcx);
            outUvs.push(u, v);
            outMasks.push(1);
          }
        }
        newFaceIndices.push(mapped);
      }

      outFaces.push({ v: newFaceIndices, block: 'body' });
    }
  }

  const shell = bakeSmoothShell(
    { verts: outVerts, faces: outFaces },
    { preserveRestGeometry: true }
  );

  // Copy exact smooth welded normals so UV-split seams never show creases or split outlines!
  const smoothNormArr = new Float32Array(outNormals);
  shell.restNorms.set(smoothNormArr);
  shell.vNorms.set(smoothNormArr);

  shell.customPaintId = 'mini_maga_mirai';
  shell.customVertexColors = new Float32Array(outColors);
  shell.customAtlasUv = new Float32Array(outUvs);
  shell.customAtlasMask = new Float32Array(outMasks);
  shell.customWingCards = wingCards;

  return shell;
}

/**
 * Draws the smooth illustrated anime face into Q0 (0..1024, 0..512) of the character atlas.
 * Supports live blinking, smile, mouthOpen, and eyebrow pose adjustments.
 */
export function drawMiniMagaFaceQuadrant(
  ctx: CanvasRenderingContext2D,
  facePose: Pick<FacePoseState, 'smile' | 'mouthOpen' | 'brow' | 'blink'>,
  autoBlinkAmount = 0
): void {
  const qW = ATLAS_W / 2; // 1024
  const qH = ATLAS_H / 2; // 512

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, qW, qH);
  ctx.clip();

  // 1. Smooth Anime Porcelain Skin Base + Soft Facial Dimension
  const skinGrad = ctx.createRadialGradient(qW * 0.5, qH * 0.48, 40, qW * 0.5, qH * 0.52, qW * 0.52);
  skinGrad.addColorStop(0, '#fbf0ed');
  skinGrad.addColorStop(0.65, '#f4e3df');
  skinGrad.addColorStop(1, '#e5ced0');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, qW, qH);

  // Soft lavender forehead shadow cast by bangs/hat brim
  const topShadow = ctx.createLinearGradient(0, 0, 0, qH * 0.42);
  topShadow.addColorStop(0, 'rgba(130, 96, 178, 0.24)');
  topShadow.addColorStop(0.55, 'rgba(155, 118, 196, 0.08)');
  topShadow.addColorStop(1, 'rgba(155, 118, 196, 0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, qW, qH * 0.42);

  // Helper mapping face local coordinates (dx in [-32..+32], y in [18..82]) -> canvas px
  const toX = (dx: number) => (0.02 + clamp((dx + 32) / 64, 0, 1) * 0.46) * ATLAS_W;
  const toY = (y: number) => (0.02 + clamp((82 - y) / 64, 0, 1) * 0.46) * ATLAS_H;

  // 2. Soft Rose-Peach Anime Cheek Blush under eyes
  const drawBlush = (side: -1 | 1) => {
    const bx = toX(side * 16.5);
    const by = toY(39.0);
    const rx = 74;
    const ry = 26;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    const alpha = 0.24 + clamp(facePose.smile, 0, 1) * 0.14;
    g.addColorStop(0, `rgba(244, 134, 158, ${alpha.toFixed(3)})`);
    g.addColorStop(0.6, `rgba(244, 146, 170, ${(alpha * 0.42).toFixed(3)})`);
    g.addColorStop(1, 'rgba(244, 146, 170, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawBlush(-1);
  drawBlush(1);

  // 3. Big Glossy Violet-Amethyst Anime Eyes (smooth illustrated, responsive to blink)
  const blink = clamp(facePose.blink + autoBlinkAmount, 0, 1);
  const smile = clamp(facePose.smile, 0, 1);
  const browVal = clamp(facePose.brow, -1, 1);

  const drawEye = (side: -1 | 1) => {
    const ex = toX(side * 12.8);
    const ey = toY(47.2);
    const eyeW = 92;
    const eyeH = 62 * (1 - blink * 0.92);

    ctx.save();
    ctx.translate(ex, ey);

    if (blink > 0.86) {
      // Closed happy/resting curved lash line
      ctx.strokeStyle = '#2d1a40';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const curveY = smile > 0.3 ? -12 : 10;
      ctx.moveTo(-eyeW * 0.56, 2);
      ctx.quadraticCurveTo(0, curveY, eyeW * 0.56, 4);
      ctx.stroke();

      // Tiny outer lash flick
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * eyeW * 0.52, 3);
      ctx.lineTo(side * (eyeW * 0.65), -5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Soft eyelid crease shadow above eye
    ctx.strokeStyle = 'rgba(136, 98, 168, 0.48)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-eyeW * 0.48, -eyeH * 0.72);
    ctx.quadraticCurveTo(0, -eyeH * 0.96, eyeW * 0.52, -eyeH * 0.66);
    ctx.stroke();

    // Eye opening clip path (almond-rounded anime eye)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-eyeW * 0.54, eyeH * 0.08);
    ctx.bezierCurveTo(-eyeW * 0.44, -eyeH * 0.66, eyeW * 0.44, -eyeH * 0.68, eyeW * 0.54, eyeH * 0.08);
    ctx.bezierCurveTo(eyeW * 0.38, eyeH * 0.64, -eyeW * 0.38, eyeH * 0.64, -eyeW * 0.54, eyeH * 0.08);
    ctx.closePath();
    ctx.clip();

    // Luminous sclera with soft cool upper lid shadow
    const scleraGrad = ctx.createLinearGradient(0, -eyeH * 0.6, 0, eyeH * 0.55);
    scleraGrad.addColorStop(0, '#ddd6eb');
    scleraGrad.addColorStop(0.32, '#f9f8fe');
    scleraGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = scleraGrad;
    ctx.fillRect(-eyeW, -eyeH, eyeW * 2, eyeH * 2);

    // Iris (iconic vibrant violet-purple from Image 1)
    const irisRx = eyeW * 0.36;
    const irisRy = Math.max(14, eyeH * 0.54);
    const irisOx = -side * 3.5; // slight focus toward center
    const irisOy = 2;

    const irisGrad = ctx.createLinearGradient(0, irisOy - irisRy, 0, irisOy + irisRy);
    irisGrad.addColorStop(0, '#3a1869');
    irisGrad.addColorStop(0.34, '#6b32b8');
    irisGrad.addColorStop(0.68, '#a45cf0');
    irisGrad.addColorStop(1, '#e6b2ff');

    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(irisOx, irisOy, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer iris ring
    ctx.strokeStyle = '#331559';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // Luminous lower violet-pink crescent glow inside iris
    const glowGrad = ctx.createRadialGradient(
      irisOx,
      irisOy + irisRy * 0.42,
      2,
      irisOx,
      irisOy + irisRy * 0.42,
      irisRx * 0.85
    );
    glowGrad.addColorStop(0, 'rgba(248, 214, 255, 0.92)');
    glowGrad.addColorStop(0.55, 'rgba(218, 146, 255, 0.48)');
    glowGrad.addColorStop(1, 'rgba(180, 96, 240, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(irisOx, irisOy + irisRy * 0.25, irisRx * 0.8, irisRy * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep amethyst pupil
    ctx.fillStyle = '#250d47';
    ctx.beginPath();
    ctx.ellipse(irisOx, irisOy - 1, irisRx * 0.42, irisRy * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper cast shadow across top of iris
    ctx.fillStyle = 'rgba(42, 16, 74, 0.32)';
    ctx.fillRect(-eyeW, -eyeH, eyeW * 2, eyeH * 0.72);

    // Twin pure-white glossy anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(irisOx - irisRx * 0.42, irisOy - irisRy * 0.34, 11.5, 9.5, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(irisOx + irisRx * 0.4, irisOy + irisRy * 0.34, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore(); // end eye clip

    // Crisp dark plum upper eyelash line + outer wing
    ctx.fillStyle = '#2b1840';
    ctx.beginPath();
    ctx.moveTo(-eyeW * 0.56, eyeH * 0.08);
    ctx.bezierCurveTo(
      -eyeW * 0.46,
      -eyeH * 0.78,
      eyeW * 0.44,
      -eyeH * 0.82,
      eyeW * 0.58,
      eyeH * 0.04
    );
    ctx.lineTo(eyeW * 0.51, eyeH * 0.14);
    ctx.bezierCurveTo(
      eyeW * 0.36,
      -eyeH * 0.54,
      -eyeW * 0.38,
      -eyeH * 0.52,
      -eyeW * 0.5,
      eyeH * 0.12
    );
    ctx.closePath();
    ctx.fill();

    // Cute outer lash accent flick
    ctx.strokeStyle = '#331c4a';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * eyeW * 0.52, -eyeH * 0.06);
    ctx.lineTo(side * eyeW * 0.64, -eyeH * 0.24);
    ctx.stroke();

    // Subtle soft lower lash line
    ctx.strokeStyle = 'rgba(72, 42, 102, 0.55)';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(-eyeW * 0.34, eyeH * 0.54);
    ctx.quadraticCurveTo(0, eyeH * 0.64, eyeW * 0.34, eyeH * 0.54);
    ctx.stroke();

    ctx.restore();

    // 4. Delicate Anime Eyebrow
    const bx = toX(side * 12.6);
    const by = toY(57.8 + browVal * 1.4);
    ctx.save();
    ctx.translate(bx, by);
    ctx.strokeStyle = '#6c4b8f';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const innerDy = -browVal * 6;
    const outerDy = browVal * 4 + 3;
    ctx.moveTo(-side * 34, innerDy);
    ctx.quadraticCurveTo(0, -10 - browVal * 3, side * 42, outerDy);
    ctx.stroke();
    ctx.restore();
  };

  drawEye(-1);
  drawEye(1);

  // 5. Tiny Delicate Anime Nose Dot & Soft Shadow
  const nx = toX(0);
  const ny = toY(37.6);
  ctx.fillStyle = 'rgba(176, 128, 134, 0.58)';
  ctx.beginPath();
  ctx.ellipse(nx + 2.5, ny + 1, 5.2, 3.2, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(122, 82, 92, 0.72)';
  ctx.beginPath();
  ctx.arc(nx, ny, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // 6. Expressive Anime Mouth (defaults to cute pout/neutral from Image 1, morphs smoothly with smile/mouthOpen!)
  const mx = toX(0);
  const my = toY(28.6);
  const mouthOpen = clamp(facePose.mouthOpen, 0, 1);

  ctx.save();
  ctx.translate(mx, my);
  if (mouthOpen > 0.14) {
    // Open cute anime mouth with warm coral interior & tongue
    const mw = 26 + smile * 14;
    const mh = 10 + mouthOpen * 26;
    ctx.fillStyle = '#993d56';
    ctx.beginPath();
    ctx.moveTo(-mw, -mh * 0.25);
    ctx.quadraticCurveTo(0, -mh * 0.45 - smile * 4, mw, -mh * 0.25);
    ctx.quadraticCurveTo(mw * 0.72, mh * 0.9, 0, mh);
    ctx.quadraticCurveTo(-mw * 0.72, mh * 0.9, -mw, -mh * 0.25);
    ctx.closePath();
    ctx.fill();

    // Soft pink tongue highlight
    ctx.fillStyle = '#e87d92';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.48, mw * 0.56, mh * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp mouth line
    ctx.strokeStyle = '#5a2d3d';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    // Closed line: cute slight pout arch (Image 1 default) -> gentle smile as smile increases
    const mw = 22 + smile * 14;
    const curve = lerp(-7.5, 13.5, smile); // negative = cute pout (⌒), positive = sweet smile (︶)
    ctx.strokeStyle = '#5a3244';
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-mw, 0);
    ctx.quadraticCurveTo(0, curve, mw, 0);
    ctx.stroke();

    // Subtle soft lower lip tint
    ctx.fillStyle = 'rgba(230, 140, 160, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 7 + Math.max(0, curve * 0.25), mw * 0.55, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Generates the complete 2048x1024 illustrated character texture atlas for Mini Maga Mirai.
 */
export function createMiniMagaAtlasCanvas(
  initialFacePose: Pick<FacePoseState, 'smile' | 'mouthOpen' | 'brow' | 'blink'> = {
    smile: 0,
    mouthOpen: 0,
    brow: 0,
    blink: 0,
  }
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const qW = ATLAS_W / 2; // 1024
  const qH = ATLAS_H / 2; // 512

  // ── Q0 (Top-Left): ANIME FACE ────────────────────────────────────────────────
  drawMiniMagaFaceQuadrant(ctx, initialFacePose, 0);

  // ── Q1 (Top-Right: X 1024..2048, Y 0..512): WITCH HAT ────────────────────────
  ctx.save();
  ctx.beginPath();
  ctx.rect(qW, 0, qW, qH);
  ctx.clip();

  // Deep royal witch purple cone & brim gradient
  const hatGrad = ctx.createLinearGradient(qW, 0, qW, qH);
  hatGrad.addColorStop(0, '#6a42ab');
  hatGrad.addColorStop(0.52, '#54328e');
  hatGrad.addColorStop(0.74, '#482a7c');
  hatGrad.addColorStop(1, '#3b2169');
  ctx.fillStyle = hatGrad;
  ctx.fillRect(qW, 0, qW, qH);

  // Horizontal quilted/pleated purple witch-hat ribs on crown (V: 0.04..0.58)
  for (let i = 0; i < 8; i++) {
    const ry = 34 + i * 32;
    ctx.fillStyle = 'rgba(30, 14, 62, 0.30)';
    ctx.fillRect(qW, ry, qW, 5);
    ctx.fillStyle = 'rgba(154, 114, 224, 0.22)';
    ctx.fillRect(qW, ry + 5, qW, 4);
  }
  // Subtle vertical seam pleats
  for (let i = 0; i < 16; i++) {
    const rx = qW + (i + 0.5) * (qW / 16);
    ctx.fillStyle = 'rgba(28, 12, 58, 0.16)';
    ctx.fillRect(rx, 0, 3, qH * 0.64);
  }

  // Dark Midnight Indigo Hat Band with Golden Diamonds (V: 0.56..0.72 -> Y: 286..368)
  const bandY = 286;
  const bandH = 82;
  ctx.fillStyle = '#1f193c';
  ctx.fillRect(qW, bandY, qW, bandH);

  // Crisp gold hairlines framing the band
  ctx.fillStyle = '#f2c444';
  ctx.fillRect(qW, bandY, qW, 8);
  ctx.fillRect(qW, bandY + bandH - 8, qW, 8);

  // Repeating Golden Diamonds around the hat band (matching Image 1!)
  const numDiamonds = 12;
  const stepX = qW / numDiamonds;
  for (let i = 0; i < numDiamonds; i++) {
    const cx = qW + (i + 0.5) * stepX;
    const cy = bandY + bandH * 0.5;
    const dw = 20;
    const dh = 23;
    ctx.fillStyle = '#ffda66';
    ctx.beginPath();
    ctx.moveTo(cx, cy - dh);
    ctx.lineTo(cx + dw, cy);
    ctx.lineTo(cx, cy + dh);
    ctx.lineTo(cx - dw, cy);
    ctx.closePath();
    ctx.fill();

    // Inner amber diamond facet
    ctx.fillStyle = '#e5a928';
    ctx.beginPath();
    ctx.moveTo(cx, cy - dh * 0.52);
    ctx.lineTo(cx + dw * 0.52, cy);
    ctx.lineTo(cx, cy + dh * 0.52);
    ctx.lineTo(cx - dw * 0.52, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Golden Brim Outer Rim Trim (bottom of Q1: Y 462..512)
  ctx.fillStyle = '#2a1852';
  ctx.fillRect(qW, 452, qW, 14);
  ctx.fillStyle = '#f2c240';
  ctx.fillRect(qW, 466, qW, 46);
  ctx.restore();

  // ── Q2 (Bottom-Left: X 0..1024, Y 512..1024): SAILOR JACKET & SLEEVES ────────
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, qH, qW, qH);
  ctx.clip();

  // Left region (X 0..700): Jacket Torso + Sailor Collar + Waist + Gold Hem
  const torsoGrad = ctx.createLinearGradient(0, qH, 0, ATLAS_H);
  torsoGrad.addColorStop(0, '#9e88d4');
  torsoGrad.addColorStop(0.55, '#856ec0');
  torsoGrad.addColorStop(1, '#6f58ad');
  ctx.fillStyle = torsoGrad;
  ctx.fillRect(0, qH, 700, qH);

  // Subtle vertical pleated sheen on jacket
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(38,20,76,0.08)';
    ctx.fillRect(i * 58, qH + 140, 29, 300);
  }

  // Sailor Collar (top of Q2, Y: 512..652) — Deep Indigo with Crimson-Rose & White Trim!
  // V=0.52..0.67 corresponds to Y = 18 down to -42
  ctx.fillStyle = '#3d3373';
  ctx.fillRect(0, qH, 700, 146);
  // Crisp crimson-rose stripe
  ctx.fillStyle = '#d14a72';
  ctx.fillRect(0, qH + 114, 700, 12);
  // Crisp white outer collar border
  ctx.fillStyle = '#f4f3fa';
  ctx.fillRect(0, qH + 128, 700, 14);
  // Soft inner lapel shadow
  ctx.fillStyle = 'rgba(26, 16, 54, 0.32)';
  ctx.fillRect(0, qH + 142, 700, 10);

  // Deeper Purple Waist Corset / Shorts Under-Layer Band (Y: 800..885)
  ctx.fillStyle = '#5a4494';
  ctx.fillRect(0, qH + 288, 700, 88);
  ctx.fillStyle = 'rgba(34, 22, 68, 0.35)';
  ctx.fillRect(0, qH + 286, 700, 7);

  // Golden Decorative Bottom Hem with Dark Checkered Accent + White Edge (Y: 912..1024)
  ctx.fillStyle = '#e5b846';
  ctx.fillRect(0, qH + 388, 700, 48);
  ctx.fillStyle = '#29203d';
  for (let x = 10; x < 700; x += 26) {
    ctx.fillRect(x, qH + 402, 12, 20);
  }
  ctx.fillStyle = '#f5f4fb';
  ctx.fillRect(0, qH + 436, 700, 76);

  // Right sub-strip of Q2 (X 700..1024): Sleeves (Lilac -> Gold Band -> White Cuff)
  const sleeveGrad = ctx.createLinearGradient(700, qH, 1024, qH);
  sleeveGrad.addColorStop(0, '#907bc2');
  sleeveGrad.addColorStop(0.5, '#baa7e3');
  sleeveGrad.addColorStop(1, '#c7b6eb');
  ctx.fillStyle = sleeveGrad;
  ctx.fillRect(700, qH, 324, qH);

  // Gold sleeve ring (near wrist, adx 145..156 -> lv ~ 0.72..0.82 -> Y ~ 868..914)
  ctx.fillStyle = '#e8bc48';
  ctx.fillRect(700, qH + 340, 324, 48);
  ctx.fillStyle = '#9e721e';
  ctx.fillRect(700, qH + 338, 324, 5);
  ctx.fillRect(700, qH + 386, 324, 5);

  // Crisp White Cuff (adx > 156 -> Y ~ 902..1024)
  ctx.fillStyle = '#f6f5fc';
  ctx.fillRect(700, qH + 391, 324, 122);
  ctx.restore();

  // ── Q3 (Bottom-Right: X 1024..2048, Y 512..1024): STRIPED LEGGINGS & SKATE BOOTS ─
  ctx.save();
  ctx.beginPath();
  ctx.rect(qW, qH, qW, qH);
  ctx.clip();

  // Left part of Q3 (X 1024..1618): Striped Leggings + Knee Pads + Gold Cuffs + Bare Shins
  const legX0 = qW;
  const legW = 594;
  // Base off-white
  ctx.fillStyle = '#f3effa';
  ctx.fillRect(legX0, qH, legW, 330);

  // Crisp Vertical Purple & White Stripes (Y -104 down to -240 -> V 0.52..0.82 -> Y 512..838)
  const stripeCount = 10;
  const sw = legW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#684ba8' : '#f3f0fa';
    ctx.fillRect(legX0 + i * sw, qH, sw + 0.5, 326);
  }

  // Dark Charcoal Knee-Pad Accent on front/inner knee (U near front -> left side of leg strip, Y -185..-230)
  ctx.fillStyle = '#363142';
  ctx.fillRect(legX0, qH + 178, legW * 0.34, 128);
  ctx.fillStyle = 'rgba(20, 16, 30, 0.35)';
  ctx.fillRect(legX0, qH + 178, legW * 0.34, 8);

  // Crisp Golden Leg Bands below knees (Y -238..-252 -> Y 820..858)
  ctx.fillStyle = '#2c2240';
  ctx.fillRect(legX0, qH + 308, legW, 6);
  ctx.fillStyle = '#e8ba46';
  ctx.fillRect(legX0, qH + 314, legW, 32);
  ctx.fillStyle = '#2c2240';
  ctx.fillRect(legX0, qH + 346, legW, 6);

  // Pale Porcelain Bare Shins (Y < -252 -> Y 864..1024)
  const shinGrad = ctx.createLinearGradient(legX0, qH + 352, legX0 + legW, qH + 352);
  shinGrad.addColorStop(0, '#f5e7e4');
  shinGrad.addColorStop(0.6, '#edd9d7');
  shinGrad.addColorStop(1, '#dfc6c8');
  ctx.fillStyle = shinGrad;
  ctx.fillRect(legX0, qH + 352, legW, 160);

  // Right part of Q3 (X 1618..2048): Roller Skate Boots (Purple Leather + Gold Front Medallion!)
  const bootX0 = 1618;
  const bootW = ATLAS_W - bootX0;
  const bootGrad = ctx.createLinearGradient(bootX0, qH, bootX0, ATLAS_H);
  bootGrad.addColorStop(0, '#5a448a');
  bootGrad.addColorStop(0.75, '#46346e');
  bootGrad.addColorStop(1, '#2f224d');
  ctx.fillStyle = bootGrad;
  ctx.fillRect(bootX0, qH, bootW, qH);

  // Golden top collar trim on skate boot
  ctx.fillStyle = '#e5b846';
  ctx.fillRect(bootX0, qH + 22, bootW, 20);

  // Front Tongue Gold Lacing & Circular Golden Medallion (front of boot is left side of strip: X 1618..1760)
  ctx.fillStyle = '#332454';
  ctx.fillRect(bootX0, qH + 42, 150, 380);
  // Gold front circular medallion
  ctx.fillStyle = '#f2c444';
  ctx.beginPath();
  ctx.arc(bootX0 + 54, qH + 210, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffdf78';
  ctx.beginPath();
  ctx.arc(bootX0 + 54, qH + 210, 26, 0, Math.PI * 2);
  ctx.fill();

  // Lower golden toe-cap accent bars
  ctx.fillStyle = '#e5b642';
  ctx.fillRect(bootX0, qH + 315, 175, 38);
  ctx.fillRect(bootX0, qH + 372, 195, 30);

  // Dark rubber skate sole
  ctx.fillStyle = '#251b3a';
  ctx.fillRect(bootX0, qH + 424, bootW, 88);

  ctx.restore();

  return canvas;
}

/**
 * Generates an alpha-masked 512x512 golden feathered wing texture for the 2 staff wing cards.
 * U=0 is inner attachment edge (against staff frame), U=1 is outer feather tips.
 */
export function createMiniMagaWingsCanvas(): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, size, size);

  const drawFeather = (
    yBase: number,
    tipX: number,
    tipY: number,
    width: number,
    gradTop: string,
    gradBot: string
  ) => {
    ctx.save();
    const g = ctx.createLinearGradient(0, yBase, tipX, tipY);
    g.addColorStop(0, gradBot);
    g.addColorStop(0.55, gradTop);
    g.addColorStop(1, '#fff3b0');

    ctx.fillStyle = g;
    ctx.strokeStyle = '#9e6714';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(18, yBase + width * 0.45);
    ctx.quadraticCurveTo(tipX * 0.48, yBase - width * 0.55, tipX, tipY);
    ctx.quadraticCurveTo(tipX * 0.62, tipY + width * 0.72, 18, yBase + width * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright feather highlight spine
    ctx.strokeStyle = 'rgba(255, 248, 196, 0.78)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(36, yBase + width * 0.48);
    ctx.quadraticCurveTo(tipX * 0.52, tipY + width * 0.14, tipX * 0.88, tipY + 6);
    ctx.stroke();
    ctx.restore();
  };

  // 4 layered stylized golden anime feathers matching Image 1's staff wings!
  drawFeather(270, 390, 325, 76, '#f0ba32', '#c88918');
  drawFeather(225, 435, 250, 82, '#f5c73d', '#d4961e');
  drawFeather(175, 472, 170, 88, '#ffd654', '#e0a426');
  drawFeather(125, 490, 92, 90, '#ffe378', '#ebb230');

  // Golden wing root clasp
  const rootGrad = ctx.createRadialGradient(45, 260, 10, 45, 260, 105);
  rootGrad.addColorStop(0, '#fff099');
  rootGrad.addColorStop(0.65, '#f0bc38');
  rootGrad.addColorStop(1, '#c4831a');
  ctx.fillStyle = rootGrad;
  ctx.strokeStyle = '#9e6714';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(62, 268, 56, 118, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  return canvas;
}
