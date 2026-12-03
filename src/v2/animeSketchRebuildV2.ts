import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../engine/deform';
import { computeFaceCavity } from '../engine/handRig';
import { recomputeShellNormalsAndCenters } from '../engine/meshEngine';
import type {
  ClothingLayerState,
  HairLayerState,
  MeshShell,
  MorphState,
  ShortsLayerState,
  SkinLayerState,
  Vertex3D,
} from '../engine/types';

export type Direct3DBuildStepId = 1 | 2 | 3 | 4;

export type Direct3DShadingMode = 'clayWire' | 'blockout' | 'paintedAnime';

export interface Direct3DCharacterConfigV2 {
  /** Current workflow step: 1 = Base Mannequin, 2 = Macro 2K Face & Hair, 3 = Separate 3D Clothes, 4 = Painted Final */
  step: Direct3DBuildStepId;
  /** Visual shading mode in the Three.js viewport */
  shadingMode: Direct3DShadingMode;
  /** Pose of the base mannequin: 0 = Natural A-Pose (like design sheet), 1 = Horizontal T-Pose */
  tPoseFactor: number;
  /** Anime facial sculpt intensity (chin taper, nose bridge, eye socket plane) */
  faceSculptIntensity: number;
  /** Pointed elf ear option (0 = human ear as in Aeliana sheet, 1 = elf ear) */
  elfEarsAmount: number;
  /** Body proportion sliders */
  headScale: number;
  waistSlim: number;
  hipCurve: number;
  legLengthFactor: number;
  /** Separate 3D Garment Layer toggles */
  showTailoredTop: boolean;
  showPleatedSkirt: boolean;
  showStockingsAndBoots: boolean;
  /** Exploded view slider (0 = worn on body, 1 = separated in 3D space to inspect individual meshes) */
  explodedView: number;
}

export interface CustomGarmentPiece3D {
  id: 'tailoredTop' | 'pleatedSkirt' | 'bootsAndStockings';
  label: string;
  geometry: THREE.BufferGeometry;
  wireframeGeometry: THREE.BufferGeometry;
  vertexCount: number;
  polygonCount: number;
  quadCount: number;
}

export interface Direct3DBuildResultV2 {
  /** Clean 360° anatomical mannequin MeshShell (~5,650 polygons, 95% Quads) */
  mannequinShell: MeshShell;
  /** Three.js BufferGeometry for the mannequin body */
  mannequinGeometry: THREE.BufferGeometry;
  mannequinWireframe: THREE.BufferGeometry;
  /** Separate 3D clothing meshes built directly over the mannequin topology in Three.js */
  garments: {
    tailoredTop: CustomGarmentPiece3D;
    pleatedSkirt: CustomGarmentPiece3D;
    bootsAndStockings: CustomGarmentPiece3D;
  };
  stats: {
    bodyVerts: number;
    bodyFaces: number;
    bodyQuads: number;
    garmentFacesTotal: number;
  };
}

export const DEFAULT_DIRECT_3D_CONFIG_V2: Direct3DCharacterConfigV2 = {
  step: 4,
  shadingMode: 'paintedAnime',
  tPoseFactor: 0.0,
  faceSculptIntensity: 1.0,
  elfEarsAmount: 0.0,
  headScale: 1.02,
  waistSlim: 1.06,
  hipCurve: 1.04,
  legLengthFactor: 1.0,
  showTailoredTop: true,
  showPleatedSkirt: true,
  showStockingsAndBoots: true,
  explodedView: 0.0,
};

function hexToRgb01(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const num = parseInt(c, 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

/**
 * Builds an indexed Three.js BufferGeometry + Quad Wireframe LineSegments geometry
 * from a list of 3D vertices, quad/tri faces, and per-vertex RGB colors.
 */
function buildThreeGeometryFromFaces(
  verts: Array<{ x: number; y: number; z: number }>,
  faces: Array<{ v: number[]; color: [number, number, number] }>
): {
  geometry: THREE.BufferGeometry;
  wireframeGeometry: THREE.BufferGeometry;
  quadCount: number;
} {
  // Use non-indexed per-face-corner attributes so hard color seams (gold trim, teal panels, white bodice, pleats) stay razor-sharp
  const posList: number[] = [];
  const colList: number[] = [];
  const wireList: number[] = [];
  let quadCount = 0;

  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    const fv = f.v;
    const [cr, cg, cb] = f.color;
    if (fv.length === 4) quadCount++;

    // Wireframe perimeter edges (quad edges only, no internal diagonal clutter!)
    for (let k = 0; k < fv.length; k++) {
      const va = verts[fv[k]];
      const vb = verts[fv[(k + 1) % fv.length]];
      wireList.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
    }

    // Triangulate quad or triangle for WebGL draw
    const v0 = verts[fv[0]];
    const v1 = verts[fv[1]];
    const v2 = verts[fv[2]];
    posList.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
    colList.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);

    if (fv.length === 4) {
      const v3 = verts[fv[3]];
      posList.push(v0.x, v0.y, v0.z, v2.x, v2.y, v2.z, v3.x, v3.y, v3.z);
      colList.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posList), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colList), 3));
  geometry.computeVertexNormals();

  const wireframeGeometry = new THREE.BufferGeometry();
  wireframeGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(wireList), 3)
  );

  return { geometry, wireframeGeometry, quadCount };
}

/**
 * Samples the actual cross-sectional radius `(rx, rz, centerZ)` of the mannequin shell at height `y`
 * so every procedural 3D garment conforms accurately to the sculpted body without clipping.
 */
function sampleMannequinTorsoSection(
  shell: MeshShell,
  targetY: number,
  bandHalfH = 8
): { rx: number; zFront: number; zBack: number } {
  let maxAbsX = 16;
  let maxZ = 14;
  let minZ = -14;
  const V = shell.verts.length;

  for (let i = 0; i < V; i++) {
    if (shell.rig.armWeight[i] > 0.18) continue;
    const y = shell.restY[i];
    if (Math.abs(y - targetY) > bandHalfH) continue;
    const ax = Math.abs(shell.restX[i]);
    const z = shell.restZ[i];
    if (targetY < -45 && ax < 6) continue; // skip inner crotch split when measuring outer hip loop
    if (ax > maxAbsX) maxAbsX = ax;
    if (z > maxZ) maxZ = z;
    if (z < minZ) minZ = z;
  }

  return { rx: maxAbsX, zFront: maxZ, zBack: minZ };
}

/**
 * Samples the left (`+X`) or right (`-X`) leg cross-section center and radii at height `y`
 * for conformal 3D stockings and leather boots generation.
 */
function sampleMannequinLegSection(
  shell: MeshShell,
  targetY: number,
  sideSign: 1 | -1,
  bandHalfH = 9
): { cx: number; cz: number; rx: number; rz: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;
  const V = shell.verts.length;

  for (let i = 0; i < V; i++) {
    const x = shell.restX[i];
    if (sideSign > 0 && x <= 1.5) continue;
    if (sideSign < 0 && x >= -1.5) continue;
    const y = shell.restY[i];
    if (Math.abs(y - targetY) > bandHalfH) continue;
    const z = shell.restZ[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    count++;
  }

  if (count < 3) {
    const fallbackCx = sideSign * 22;
    return { cx: fallbackCx, cz: -4, rx: 14, rz: 15 };
  }

  return {
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    rx: Math.max(7.5, (maxX - minX) * 0.5),
    rz: Math.max(8.5, (maxZ - minZ) * 0.5),
  };
}

/**
 * GARMENT 1: Builds the separate 3D Tailored Sleeveless Top with Collar & Gold Trim
 * (`Tailored Top with Gold Trim` from the Aeliana Vance Character Design Sheet)
 * directly over the sculpted Three.js mannequin torso.
 */
function buildTailoredTop3DMesh(shell: MeshShell): CustomGarmentPiece3D {
  const cols = 36; // angular rings around torso
  const rows = 16; // vertical rings from V-pointed waist hem (-22) up to stand collar (+101)
  const verts: Array<{ x: number; y: number; z: number }> = [];
  const faces: Array<{ v: number[]; color: [number, number, number] }> = [];

  const colWhite = hexToRgb01('#f1f5f9');
  const colTeal = hexToRgb01('#1f4e52');
  const colTealDark = hexToRgb01('#133538');
  const colGold = hexToRgb01('#d4af37');

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = bottom V-hem, 1 = high stand collar
    const baseY = lerp(-18, 99, v);
    const sec = sampleMannequinTorsoSection(shell, clamp(baseY, -24, 96), 8);

    for (let c = 0; c < cols; c++) {
      const u = c / cols;
      const theta = u * Math.PI * 2; // 0 = +Z front center, PI/2 = +X left, PI = -Z back center
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Pointed V-hem dip at front & back waist (as in the reference sheet!)
      const frontBackPeak = Math.pow(Math.abs(cosT), 1.6);
      const hemDip = (1 - v) * (1 - v) * (cosT > 0 ? -11 * frontBackPeak : -7 * frontBackPeak);
      let y = baseY + hemDip;

      // Sleeveless cut-in at shoulders (y > 58): narrows X width smoothly toward the stand collar
      let rx = sec.rx + 2.1;
      let zFront = sec.zFront + 2.2;
      let zBack = sec.zBack - 2.0;

      if (v > 0.68) {
        const neckT = smoothstep(0.68, 0.92, v);
        rx = lerp(rx, 17.5, neckT);
        zFront = lerp(zFront, 16.5, neckT);
        zBack = lerp(zBack, -17.5, neckT);
      }
      if (v > 0.9) {
        // Stand-up tailored collar flare
        const collarT = (v - 0.9) / 0.1;
        rx += collarT * 1.4;
        zFront += collarT * 1.2;
      }

      const x = sinT * rx;
      const z = cosT >= 0 ? cosT * zFront : (-cosT) * zBack;

      verts.push({ x, y, z });
    }
  }

  for (let r = 0; r < rows; r++) {
    const vMid = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const cNext = (c + 1) % cols;
      const thetaMid = ((c + 0.5) / cols) * Math.PI * 2;
      const cosT = Math.cos(thetaMid);
      const absSin = Math.abs(Math.sin(thetaMid));

      // Skip armhole triangles on outer shoulder flanks so arms pass cleanly without intersection
      if (vMid >= 0.56 && vMid <= 0.88 && absSin > 0.72) {
        continue;
      }

      // Color pattern matching the Character Design Sheet:
      // - Bottom border (r === 0) & shoulder/collar yoke border: Gold Trim (#d4af37)
      // - Center front vertical placket (|sinT| < 0.11 and cosT > 0): Dark Teal (#133538)
      // - Upper chest yoke & stand collar (vMid > 0.72): Teal (#1f4e52) with gold edge
      // - Main tailored bodice panels: Crisp White (#f1f5f9)
      let faceColor = colWhite;
      if (r === 0 || r === rows - 1) {
        faceColor = colGold;
      } else if (Math.abs(vMid - 0.72) < 0.045) {
        faceColor = colGold;
      } else if (vMid > 0.72) {
        faceColor = colTeal;
      } else if (cosT > 0.88 && absSin < 0.14) {
        faceColor = colTealDark;
      } else if (absSin > 0.64 && vMid > 0.48) {
        faceColor = colGold;
      }

      const i0 = r * cols + c;
      const i1 = r * cols + cNext;
      const i2 = (r + 1) * cols + cNext;
      const i3 = (r + 1) * cols + c;
      faces.push({ v: [i0, i1, i2, i3], color: faceColor });
    }
  }

  const built = buildThreeGeometryFromFaces(verts, faces);
  return {
    id: 'tailoredTop',
    label: 'Top Alfaiataria c/ Dourado',
    geometry: built.geometry,
    wireframeGeometry: built.wireframeGeometry,
    vertexCount: verts.length,
    polygonCount: faces.length,
    quadCount: built.quadCount,
  };
}

/**
 * GARMENT 2: Builds the separate 3D Pleated Mini-Skirt (`Pleated Mini-Skirt` from the Design Sheet)
 * with 14 authentic 3D box pleats and a gold trim stripe above the hem.
 */
function buildPleatedSkirt3DMesh(shell: MeshShell): CustomGarmentPiece3D {
  const pleatCount = 14;
  const subColsPerPleat = 4; // outer crest left, outer crest right, inner fold right, inner fold left
  const cols = pleatCount * subColsPerPleat;
  const rows = 10;
  const verts: Array<{ x: number; y: number; z: number }> = [];
  const faces: Array<{ v: number[]; color: [number, number, number] }> = [];

  const colTealSkirt = hexToRgb01('#1d4b4f');
  const colTealFold = hexToRgb01('#123236');
  const colGold = hexToRgb01('#d4af37');

  const topY = -20;
  const botY = -120;
  const waistSec = sampleMannequinTorsoSection(shell, topY, 7);
  const hipSec = sampleMannequinTorsoSection(shell, -65, 8);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = waistband (-20), 1 = lower skirt hem (-120)
    const y = lerp(topY, botY, v);

    // A-line skirt flare expanding smoothly over hips down to hem
    const baseRx = lerp(waistSec.rx + 2.2, Math.max(hipSec.rx, 50) + 14.5, Math.pow(v, 0.85));
    const baseZf = lerp(waistSec.zFront + 2.2, Math.max(hipSec.zFront, 28) + 12.5, Math.pow(v, 0.85));
    const baseZb = lerp(waistSec.zBack - 2.2, Math.min(hipSec.zBack, -30) - 13.5, Math.pow(v, 0.85));

    // Pleat depth grows from 0 at the waistband to 4.2 units at the bottom hem
    const pleatDepth = smoothstep(0.08, 0.95, v) * 4.2;

    for (let c = 0; c < cols; c++) {
      const sub = c % subColsPerPleat;
      const isOuterCrest = sub === 0 || sub === 1;
      const radialOffset = isOuterCrest ? pleatDepth : -pleatDepth * 0.45;

      const u = c / cols;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const rx = baseRx + radialOffset;
      const zf = baseZf + radialOffset;
      const zb = baseZb - radialOffset;

      const x = sinT * rx;
      const z = cosT >= 0 ? cosT * zf : (-cosT) * zb;
      verts.push({ x, y, z });
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cNext = (c + 1) % cols;
      const sub = c % subColsPerPleat;

      let faceColor = sub === 0 ? colTealSkirt : colTealFold;
      // Gold horizontal trim stripe near the bottom hem (r === rows - 2)
      if (r === rows - 2) {
        faceColor = colGold;
      }

      const i0 = r * cols + c;
      const i1 = r * cols + cNext;
      const i2 = (r + 1) * cols + cNext;
      const i3 = (r + 1) * cols + c;
      faces.push({ v: [i0, i1, i2, i3], color: faceColor });
    }
  }

  const built = buildThreeGeometryFromFaces(verts, faces);
  return {
    id: 'pleatedSkirt',
    label: 'Saia Pregueada 3D (14 Pregas)',
    geometry: built.geometry,
    wireframeGeometry: built.wireframeGeometry,
    vertexCount: verts.length,
    polygonCount: faces.length,
    quadCount: built.quadCount,
  };
}

/**
 * GARMENT 3: Builds the separate 3D Thigh-High Stockings + Knee-High Brown Leather Boots
 * with folded cuff, buckle straps, and boot heel/toe around both legs of the mannequin.
 */
function buildBootsAndStockings3DMesh(shell: MeshShell): CustomGarmentPiece3D {
  const cols = 18;
  const rows = 20;
  const verts: Array<{ x: number; y: number; z: number }> = [];
  const faces: Array<{ v: number[]; color: [number, number, number] }> = [];

  const colStocking = hexToRgb01('#333942');
  const colBootLeather = hexToRgb01('#5c3d2e');
  const colBootDark = hexToRgb01('#3b251a');
  const colGoldBuckle = hexToRgb01('#c8a23c');

  const topY = -138; // Thigh-high stocking top band
  const bootCuffY = -246; // Top of knee-high brown leather boot
  const botY = -414; // Boot sole

  const buildOneLeg = (sideSign: 1 | -1) => {
    const baseVertOffset = verts.length;

    for (let r = 0; r <= rows; r++) {
      const v = r / rows; // 0 = thigh stocking top (-138), 1 = boot sole (-414)
      const y = lerp(topY, botY, v);
      const legSec = sampleMannequinLegSection(shell, y, sideSign, 10);

      const isBoot = y <= bootCuffY;
      const isCuff = Math.abs(y - bootCuffY) < 12;
      const isFoot = y < -382;

      const shellOffset = isBoot ? (isCuff ? 3.8 : 2.6) : 1.15;
      const rx = legSec.rx + shellOffset;
      const rz = legSec.rz + shellOffset + (isFoot ? 11 * smoothstep(-382, -412, y) : 0);
      const cz = legSec.cz + (isFoot ? 6.5 * smoothstep(-382, -412, y) : 0);

      for (let c = 0; c < cols; c++) {
        const theta = (c / cols) * Math.PI * 2;
        const x = legSec.cx + Math.sin(theta) * rx;
        const z = cz + Math.cos(theta) * rz;
        verts.push({ x, y, z });
      }
    }

    for (let r = 0; r < rows; r++) {
      const yMid = lerp(topY, botY, (r + 0.5) / rows);
      const isBoot = yMid <= bootCuffY;
      const isStrap =
        Math.abs(yMid - (bootCuffY - 14)) < 7 || Math.abs(yMid - -368) < 7;

      for (let c = 0; c < cols; c++) {
        const cNext = (c + 1) % cols;
        const thetaMid = ((c + 0.5) / cols) * Math.PI * 2;
        const cosT = Math.cos(thetaMid);

        let faceColor = colStocking;
        if (isBoot) {
          faceColor = colBootLeather;
          if (isStrap) {
            faceColor = Math.abs(Math.sin(thetaMid)) > 0.78 ? colGoldBuckle : colBootDark;
          } else if (cosT > 0.82 && yMid > -375) {
            // Front lacing column on the leather boot
            faceColor = colBootDark;
          } else if (r === rows - 1) {
            faceColor = colBootDark;
          }
        }

        const i0 = baseVertOffset + r * cols + c;
        const i1 = baseVertOffset + r * cols + cNext;
        const i2 = baseVertOffset + (r + 1) * cols + cNext;
        const i3 = baseVertOffset + (r + 1) * cols + c;
        faces.push({ v: [i0, i1, i2, i3], color: faceColor });
      }
    }
  };

  buildOneLeg(1);
  buildOneLeg(-1);

  const built = buildThreeGeometryFromFaces(verts, faces);
  return {
    id: 'bootsAndStockings',
    label: 'Meias 7/8 + Botas de Couro 3D',
    geometry: built.geometry,
    wireframeGeometry: built.wireframeGeometry,
    vertexCount: verts.length,
    polygonCount: faces.length,
    quadCount: built.quadCount,
  };
}

/**
 * Builds the entire 4-Step Direct Three.js Character:
 * 1) Sculpts the clean 360° anatomical mannequin MeshShell + Three.js BufferGeometry
 * 2) Refines the high-detail anime face & optional elf ears for 2K macro zoom inspection
 * 3) Generates the 3 separate 3D garment meshes (`TailoredTop`, `PleatedSkirt`, `BootsAndStockings`)
 *    directly over the mannequin topology in Three.js!
 */
export function buildDirect3DCharacterAndGarmentsV2(
  sourceShell: MeshShell,
  config: Direct3DCharacterConfigV2
): Direct3DBuildResultV2 {
  const V = sourceShell.verts.length;
  const F = sourceShell.faces.length;

  const newVerts: Vertex3D[] = new Array(V);
  const newRestX = new Float32Array(V);
  const newRestY = new Float32Array(V);
  const newRestZ = new Float32Array(V);
  const rebuildHeat = new Float32Array(V);

  const tPoseK = clamp(config.tPoseFactor, 0, 1);
  const faceK = clamp(config.faceSculptIntensity, 0, 1.5);
  const elfK = clamp(config.elfEarsAmount, 0, 1);

  for (let vi = 0; vi < V; vi++) {
    const sv = sourceShell.verts[vi];
    let x = sourceShell.restX[vi];
    let y = sourceShell.restY[vi];
    let z = sourceShell.restZ[vi];

    const absX = Math.abs(x);
    const signX = x < 0 ? -1 : x > 0 ? 1 : 0;
    const armW = sourceShell.rig.armWeight[vi];

    // 1. Body Proportions (Head, Waist, Hips) directly on the anatomical quad mannequin
    if (armW < 0.5) {
      const torsoW = 1 - smoothstep(0.05, 0.5, armW);
      if (y > 105) {
        const s = lerp(1, config.headScale, torsoW);
        x *= s;
        y = 105 + (y - 105) * s;
        z *= s;
      } else if (y >= -45 && y <= 40) {
        const waistMask = (1 - Math.abs(y + 4) / 45) * torsoW;
        const wScale = lerp(1, 2 - config.waistSlim, clamp(waistMask, 0, 1));
        x *= wScale;
        z *= lerp(1, wScale, 0.65);
      } else if (y >= -140 && y < -45) {
        const hipMask = (1 - Math.abs(y + 88) / 52) * torsoW;
        const hScale = lerp(1, config.hipCurve, clamp(hipMask, 0, 1));
        x *= hScale;
      }
    }

    // 2. Macro 2K Anime Face Sculpt Refinement (delicate V-jawline, defined nose bridge, anime cheek plane)
    if (y >= 106 && y <= 168 && faceK > 0.01) {
      // Subtle anime V-chin taper
      if (y >= 108 && y <= 136 && z > -10) {
        const chinT = 1 - (y - 108) / 28;
        x *= 1 - 0.065 * faceK * clamp(chinT, 0, 1);
      }
      // Crisp anime nose bridge & tip projection
      if (absX < 7.5 && y >= 126 && y <= 146 && z > 18) {
        const noseMask = (1 - absX / 7.5) * (1 - Math.abs(y - 135) / 10);
        z += 2.2 * faceK * clamp(noseMask, 0, 1);
      }
    }

    // 3. Optional Elf Ear Morph
    if (elfK > 0.001 && y >= 132 && y <= 156 && absX >= 23.5 && z >= -18 && z <= 6) {
      const earMask =
        smoothstep(23.5, 27.5, absX) *
        (1 - Math.min(1, Math.abs(y - 144) / 13)) *
        (1 - Math.min(1, Math.abs(z + 5.5) / 13));
      if (earMask > 0.01) {
        const tipFactor = smoothstep(25.5, 31.0, absX);
        x += signX * elfK * earMask * (11.5 + 8.5 * tipFactor);
        y += elfK * earMask * (4.2 + 3.8 * tipFactor);
        z -= elfK * earMask * (3.5 * tipFactor);
      }
    }

    // 4. A-Pose vs T-Pose Arm Angle
    if (armW > 0.02 && absX > 44) {
      const spanT = clamp((absX - 48) / 238, 0, 1);
      // In A-pose (tPoseK = 0), arms angle gently downward; in T-pose (tPoseK = 1), arms stay horizontal
      const aPoseDrop = -spanT * 36 * (1 - tPoseK) * smoothstep(0.05, 0.45, armW);
      y += aPoseDrop;
    }

    if (sv.sym) x = 0;

    newRestX[vi] = x;
    newRestY[vi] = y;
    newRestZ[vi] = z;
    newVerts[vi] = { x, y, z, sym: sv.sym };
    rebuildHeat[vi] = 0;
  }

  const mannequinShell: MeshShell = {
    verts: newVerts,
    faces: sourceShell.faces,
    restX: newRestX,
    restY: newRestY,
    restZ: newRestZ,
    restNorms: new Float32Array(V * 3),
    vNorms: new Float32Array(V * 3),
    fNorms: new Float32Array(F * 3),
    fSmoothNorm: new Float32Array(F * 3),
    fCenters: new Float32Array(F * 3),
    fCavity: new Float32Array(F),
    vRebuildHeat: rebuildHeat,
    px: new Float32Array(V),
    py: new Float32Array(V),
    pz: new Float32Array(V),
    rig: sourceShell.rig,
  };

  recomputeShellNormalsAndCenters(mannequinShell);
  mannequinShell.restNorms.set(mannequinShell.vNorms);
  mannequinShell.fCavity = computeFaceCavity(mannequinShell);

  // Build Three.js BufferGeometry + Clean Quad Wireframe for the Mannequin
  const skinRgb = hexToRgb01('#f7d7c4');
  const clayRgb = hexToRgb01('#cbd5e1');
  const bodyColor = config.shadingMode === 'clayWire' ? clayRgb : skinRgb;

  const bodyFacesWithColor: Array<{ v: number[]; color: [number, number, number] }> =
    new Array(F);
  for (let fi = 0; fi < F; fi++) {
    const face = sourceShell.faces[fi];
    bodyFacesWithColor[fi] = { v: face.v, color: bodyColor };
  }

  const builtMannequin = buildThreeGeometryFromFaces(newVerts, bodyFacesWithColor);

  // Build the 3 separate 3D garment meshes directly over the mannequin topology!
  const tailoredTop = buildTailoredTop3DMesh(mannequinShell);
  const pleatedSkirt = buildPleatedSkirt3DMesh(mannequinShell);
  const bootsAndStockings = buildBootsAndStockings3DMesh(mannequinShell);

  return {
    mannequinShell,
    mannequinGeometry: builtMannequin.geometry,
    mannequinWireframe: builtMannequin.wireframeGeometry,
    garments: {
      tailoredTop,
      pleatedSkirt,
      bootsAndStockings,
    },
    stats: {
      bodyVerts: V,
      bodyFaces: F,
      bodyQuads: builtMannequin.quadCount,
      garmentFacesTotal:
        tailoredTop.polygonCount +
        pleatedSkirt.polygonCount +
        bootsAndStockings.polygonCount,
    },
  };
}

export const ANIME_V2_STUDIO_PRESET: {
  morphs: MorphState;
  skin: Partial<SkinLayerState>;
  hair: Partial<HairLayerState>;
  cloth: Partial<ClothingLayerState>;
  shorts: Partial<ShortsLayerState>;
} = {
  morphs: {
    head: 1.02,
    shoulders: 1.0,
    bust: 1.0,
    waist: 0.94,
    hips: 1.04,
    thighs: 1.0,
  },
  skin: {
    style: 'pbr',
    skinTone: 'clara',
    eyeColor: 'esmeralda',
    thickness: 0.14,
  },
  hair: {
    enabled: true,
    style: 'chanel2k',
    color: 'platinado',
    volume: 0.58,
    motion: 0.25,
  },
  cloth: {
    enabled: true,
    color: 'linho',
    necklineStyle: 'alto',
    necklineDepth: 0.12,
    looseness: 0.1,
  },
  shorts: {
    enabled: true,
    color: 'preto',
  },
};
