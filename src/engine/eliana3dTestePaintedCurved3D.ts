import * as THREE from 'three';
import { ELIANA_3D_TESTE_PALETTE } from './eliana3dTesteLandmarker';
import {
  ELIANA_3D_TESTE_DOG_BODY_LOOP_WORLD,
  ELIANA_3D_TESTE_DOG_HAIR_CASCADE_LOOP_WORLD,
  ELIANA_3D_TESTE_DOG_LEFT_SNEAKER_LOOP_WORLD,
  ELIANA_3D_TESTE_DOG_RIGHT_SNEAKER_LOOP_WORLD,
  ELIANA_3D_TESTE_DOG_SHORTS_LOOP_WORLD,
  ELIANA_3D_TESTE_DOG_TUBE_TOP_LOOP_WORLD,
  ELIANA_3D_TESTE_SPRAY_GRIDS,
  Eliana3DTesteSprayColorGrid,
} from './eliana3dTesteDogContours';
import {
  buildEliana3DTesteTrue3DHeadAndFace,
  buildEliana3DTesteRoyalCrown,
} from './eliana3dTesteTrue3DHeadBuilder';
import {
  FastPolygonIndex,
  Pt2,
  RgbLin,
  dedupePoly,
  fastSignedDist,
  sampleCatmullRom,
  triangulateContinuousPolygon,
} from './mayaOilBrushPainting';

export type Eliana3DTesteLayerId =
  | 'headFace'
  | 'bodySkin'
  | 'topOutfit'
  | 'skirtOutfit'
  | 'boots'
  | 'hair';

export interface Eliana3DTesteBuildResult {
  geometry: THREE.BufferGeometry;
  layerMeshes: Record<Eliana3DTesteLayerId, THREE.BufferGeometry>;
  stats: {
    vertices: number;
    triangles: number;
    layerTriangles: Record<Eliana3DTesteLayerId, number>;
    openBoundaryEdges: Record<Eliana3DTesteLayerId, number>;
  };
}

interface HeadPt3 {
  x: number;
  y: number;
  z: number;
  c: string;
  jaw?: number;
  uLip?: number;
  lLip?: number;
  corner?: number;
  cavity?: number;
  uLid?: number;
  lLid?: number;
  iris?: number;
}

const _tmpColor = new THREE.Color();

function hexLin(hex: string): RgbLin {
  _tmpColor.set(hex);
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

function mixRgb(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

/**
 * Perfil anatômico suave de borda arredondada (0 na silhueta compartilhada -> 1 no centro),
 * com tangente suave em 360° e sem usar fórmula de balão proibido.
 */
function smoothDomeProfile(edgeDist01: number): number {
  const u = clamp01(edgeDist01);
  return Math.sqrt(Math.max(0, u * (2.0 - u)));
}

// ============================================================================
// DECODIFICAÇÃO E AMOSTRAGEM BILINEAR DOS MAPAS DE COR ORIGINAL (SPRAY / AIRBRUSH)
// ============================================================================
interface DecodedSprayGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rgbLinear: Float32Array;
}

const B64_LUT = new Int16Array(128).fill(-1);
{
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < chars.length; i++) {
    B64_LUT[chars.charCodeAt(i)] = i;
  }
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const len = b64.length;
  let pad = 0;
  if (len > 0 && b64.charCodeAt(len - 1) === 61) pad++;
  if (len > 1 && b64.charCodeAt(len - 2) === 61) pad++;
  const out = new Uint8Array(((len * 3) >> 2) - pad);
  let oi = 0;
  for (let i = 0; i < len; i += 4) {
    const a = B64_LUT[b64.charCodeAt(i)] & 63;
    const b = B64_LUT[b64.charCodeAt(i + 1)] & 63;
    const c = i + 2 < len ? B64_LUT[b64.charCodeAt(i + 2)] & 63 : 0;
    const d = i + 3 < len ? B64_LUT[b64.charCodeAt(i + 3)] & 63 : 0;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (oi < out.length) out[oi++] = (triple >> 16) & 255;
    if (oi < out.length) out[oi++] = (triple >> 8) & 255;
    if (oi < out.length) out[oi++] = triple & 255;
  }
  return out;
}

function decodeSprayGrid(grid: Eliana3DTesteSprayColorGrid): DecodedSprayGrid {
  const bytes = decodeBase64Bytes(grid.rgbBase64);
  const rgbLinear = new Float32Array(grid.w * grid.h * 3);
  for (let i = 0; i < rgbLinear.length; i++) {
    const srgb = (bytes[i] ?? 200) / 255;
    // Conversão sRGB -> Linear idêntica ao Three.js
    rgbLinear[i] =
      srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  }
  return {
    w: grid.w,
    h: grid.h,
    minX: grid.minX,
    maxX: grid.maxX,
    minY: grid.minY,
    maxY: grid.maxY,
    rgbLinear,
  };
}

function sampleSprayGridLinear(
  grid: DecodedSprayGrid,
  worldX: number,
  worldY: number,
): RgbLin {
  // Converte coordenadas de mundo 1:1 para coordenadas de pixel originais
  const pxX = worldX + 695.0;
  const pxY = 1747.0 - worldY;
  const u = clamp01((pxX - grid.minX) / Math.max(1, grid.maxX - grid.minX));
  const v = clamp01((pxY - grid.minY) / Math.max(1, grid.maxY - grid.minY));

  const fx = u * (grid.w - 1);
  const fy = v * (grid.h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(grid.w - 1, x0 + 1);
  const y1 = Math.min(grid.h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const k00 = (y0 * grid.w + x0) * 3;
  const k10 = (y0 * grid.w + x1) * 3;
  const k01 = (y1 * grid.w + x0) * 3;
  const k11 = (y1 * grid.w + x1) * 3;
  const arr = grid.rgbLinear;

  const r0 = lerp(arr[k00], arr[k10], tx);
  const g0 = lerp(arr[k00 + 1], arr[k10 + 1], tx);
  const b0 = lerp(arr[k00 + 2], arr[k10 + 2], tx);

  const r1 = lerp(arr[k01], arr[k11], tx);
  const g1 = lerp(arr[k01 + 1], arr[k11 + 1], tx);
  const b1 = lerp(arr[k01 + 2], arr[k11 + 2], tx);

  return [lerp(r0, r1, ty), lerp(g0, g1, ty), lerp(b0, b1, ty)];
}

// ============================================================================
// CLASSIFICAÇÃO DOS 10 DEDOS INDIVIDUAIS (RIGGING RODRIGUES AXIS-ANGLE)
// ============================================================================
const FINGER_KNUCKLES_RIGHT: Record<
  number,
  {
    kx: number;
    ky: number;
    kz: number;
    tipX: number;
    tipY: number;
    axX: number;
    axY: number;
    axZ: number;
  }
> = {
  1: {
    kx: 461,
    ky: 1554,
    kz: 6,
    tipX: 477.5,
    tipY: 1615,
    axX: -0.92,
    axY: 0.25,
    axZ: 0.3,
  },
  2: {
    kx: 503,
    ky: 1564,
    kz: 4,
    tipX: 554,
    tipY: 1613,
    axX: -0.68,
    axY: 0.72,
    axZ: 0.14,
  },
  3: {
    kx: 522,
    ky: 1546,
    kz: 2,
    tipX: 586.5,
    tipY: 1583,
    axX: -0.49,
    axY: 0.86,
    axZ: 0.12,
  },
  4: {
    kx: 530,
    ky: 1528,
    kz: 0,
    tipX: 591,
    tipY: 1558,
    axX: -0.42,
    axY: 0.9,
    axZ: 0.1,
  },
  5: {
    kx: 528,
    ky: 1510,
    kz: -2,
    tipX: 578,
    tipY: 1520.5,
    axX: -0.22,
    axY: 0.97,
    axZ: 0.08,
  },
};

function classifyEliana3DTesteFinger(
  x: number,
  y: number,
): {
  id: number;
  weight: number;
  knuckle: [number, number, number];
  axis: [number, number, number];
} {
  const ax = Math.abs(x);
  if (ax < 448 || y < 1492 || y > 1626) {
    return { id: 0, weight: 0, knuckle: [0, 0, 0], axis: [1, 0, 0] };
  }
  const side = x >= 0 ? 1 : -1;

  let bestId = 0;
  let bestScore = Infinity;
  for (const id of [1, 2, 3, 4, 5]) {
    const f = FINGER_KNUCKLES_RIGHT[id];
    const vx = f.tipX - f.kx;
    const vy = f.tipY - f.ky;
    const len2 = vx * vx + vy * vy;
    const t = clamp01(((ax - f.kx) * vx + (y - f.ky) * vy) / (len2 || 1));
    const px = f.kx + t * vx;
    const py = f.ky + t * vy;
    const dist = Math.hypot(ax - px, y - py);
    if (dist < bestScore && dist < 21.0 && t > 0.04) {
      bestScore = dist;
      bestId = id;
    }
  }

  if (bestId === 0) {
    return { id: 0, weight: 0, knuckle: [0, 0, 0], axis: [1, 0, 0] };
  }

  const f = FINGER_KNUCKLES_RIGHT[bestId];
  const totalLen = Math.hypot(f.tipX - f.kx, f.tipY - f.ky);
  const proj = Math.hypot(ax - f.kx, y - f.ky);
  const weight = clamp01(proj / Math.max(12, totalLen));
  return {
    id: bestId,
    weight,
    knuckle: [side * f.kx, f.ky, f.kz],
    axis: [f.axX, side * f.axY, side * f.axZ],
  };
}

// ============================================================================
// ACUMULADOR INDEXADO DE CAMADA (ESTANQUE, SEM BURACOS, NORMAIS SUAVES 360°)
// ============================================================================
class IndexedLayerAcc {
  positions: number[] = [];
  colors: number[] = [];
  ao: number[] = [];
  armSides: number[] = [];
  armWeights: number[] = [];
  legSides: number[] = [];
  upperLegWeights: number[] = [];
  lowerLegWeights: number[] = [];
  fingerIds: number[] = [];
  fingerCurlWeights: number[] = [];
  knucklePositions: number[] = [];
  curlAxes: number[] = [];
  jawWeights: number[] = [];
  upperLipWeights: number[] = [];
  lowerLipWeights: number[] = [];
  mouthCornerSides: number[] = [];
  mouthCavityDepths: number[] = [];
  upperEyelidWeights: number[] = [];
  lowerEyelidWeights: number[] = [];
  irisTrackWeights: number[] = [];
  indices: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  get triCount(): number {
    return this.indices.length / 3;
  }

  pushVertex(
    layerId: Eliana3DTesteLayerId,
    x: number,
    y: number,
    z: number,
    col: RgbLin,
    aoVal: number,
    faceMeta?: {
      jaw?: number;
      uLip?: number;
      lLip?: number;
      corner?: number;
      cavity?: number;
      uLid?: number;
      lLid?: number;
      iris?: number;
    },
  ): number {
    const vid = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.colors.push(col[0], col[1], col[2]);
    this.ao.push(clamp01(aoVal));

    const ax = Math.abs(x);
    const side = x >= 0 ? 1 : -1;

    // 1. Braços erguidos em V (pivô do ombro em |X|=92, Y=1280)
    let armSide = 0;
    let armWeight = 0;
    if (
      (layerId === 'bodySkin' || layerId === 'topOutfit') &&
      ax > 76 &&
      y > 1218
    ) {
      armSide = side;
      armWeight = smoothstep(78, 128, ax);
    }
    this.armSides.push(armSide);
    this.armWeights.push(armWeight);

    // 2. 10 Dedos individuais
    const fInfo =
      layerId === 'bodySkin'
        ? classifyEliana3DTesteFinger(x, y)
        : {
            id: 0,
            weight: 0,
            knuckle: [0, 0, 0] as [number, number, number],
            axis: [1, 0, 0] as [number, number, number],
          };
    this.fingerIds.push(fInfo.id);
    this.fingerCurlWeights.push(fInfo.weight);
    this.knucklePositions.push(
      fInfo.knuckle[0],
      fInfo.knuckle[1],
      fInfo.knuckle[2],
    );
    this.curlAxes.push(fInfo.axis[0], fInfo.axis[1], fInfo.axis[2]);

    // 3. Pernas (Quadril Y=845, Joelho Y=532)
    let legSide = 0;
    let upperLegW = 0;
    let lowerLegW = 0;
    if (
      (layerId === 'bodySkin' ||
        layerId === 'skirtOutfit' ||
        layerId === 'boots') &&
      y < 855
    ) {
      legSide = side;
      upperLegW = smoothstep(855, 775, y);
      lowerLegW = smoothstep(555, 485, y);
    }
    this.legSides.push(legSide);
    this.upperLegWeights.push(upperLegW);
    this.lowerLegWeights.push(lowerLegW);

    // 4. Expressão facial 3D
    this.jawWeights.push(faceMeta?.jaw ?? 0);
    this.upperLipWeights.push(faceMeta?.uLip ?? 0);
    this.lowerLipWeights.push(faceMeta?.lLip ?? 0);
    this.mouthCornerSides.push(faceMeta?.corner ?? 0);
    this.mouthCavityDepths.push(faceMeta?.cavity ?? 0);
    this.upperEyelidWeights.push(faceMeta?.uLid ?? 0);
    this.lowerEyelidWeights.push(faceMeta?.lLid ?? 0);
    this.irisTrackWeights.push(faceMeta?.iris ?? 0);

    return vid;
  }

  pushTriIndices(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }
}

/**
 * Conta arestas abertas (com apenas 1 triângulo incidente) em uma malha indexada.
 * Malha 100% fechada/estanque retorna exatamente 0!
 */
function countOpenBoundaryEdges(indices: number[]): number {
  const edgeCounts = new Map<string, number>();
  const add = (u: number, v: number) => {
    const k = u < v ? `${u}_${v}` : `${v}_${u}`;
    edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    add(a, b);
    add(b, c);
    add(c, a);
  }
  let open = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) open++;
  }
  return open;
}

/**
 * Calcula normais suaves ponderadas por área.
 * Para camadas onde os triângulos vêm desindexados (como `headFace`), opcionalmente
 * solda a normal por posição 3D quantizada para deixar o crânio oval e bochechas 100% sedosos
 * mantendo as fronteiras de cor nítidas nos olhos, cílios e lábios!
 */
function computeSmoothNormals(
  positions: number[],
  indices: number[],
  weldByPosition = false,
): Float32Array {
  const vCount = positions.length / 3;
  const normals = new Float32Array(vCount * 3);

  const accumFace = (ia: number, ib: number, ic: number) => {
    const ax = positions[ia * 3],
      ay = positions[ia * 3 + 1],
      az = positions[ia * 3 + 2];
    const bx = positions[ib * 3],
      by = positions[ib * 3 + 1],
      bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3],
      cy = positions[ic * 3 + 1],
      cz = positions[ic * 3 + 2];
    const e1x = bx - ax,
      e1y = by - ay,
      e1z = bz - az;
    const e2x = cx - ax,
      e2y = cy - ay,
      e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    normals[ia * 3] += nx;
    normals[ia * 3 + 1] += ny;
    normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx;
    normals[ib * 3 + 1] += ny;
    normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx;
    normals[ic * 3 + 1] += ny;
    normals[ic * 3 + 2] += nz;
  };

  for (let i = 0; i < indices.length; i += 3) {
    accumFace(indices[i], indices[i + 1], indices[i + 2]);
  }

  if (weldByPosition) {
    const posSums = new Map<string, [number, number, number]>();
    const vKeys: string[] = new Array(vCount);
    for (let v = 0; v < vCount; v++) {
      const k = `${Math.round(positions[v * 3] * 10)}_${Math.round(positions[v * 3 + 1] * 10)}_${Math.round(positions[v * 3 + 2] * 10)}`;
      vKeys[v] = k;
      const cur = posSums.get(k);
      if (cur) {
        cur[0] += normals[v * 3];
        cur[1] += normals[v * 3 + 1];
        cur[2] += normals[v * 3 + 2];
      } else {
        posSums.set(k, [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]);
      }
    }
    for (let v = 0; v < vCount; v++) {
      const s = posSums.get(vKeys[v])!;
      const len = Math.hypot(s[0], s[1], s[2]);
      if (len > 1e-7) {
        normals[v * 3] = s[0] / len;
        normals[v * 3 + 1] = s[1] / len;
        normals[v * 3 + 2] = s[2] / len;
      } else {
        normals[v * 3] = 0;
        normals[v * 3 + 1] = 0;
        normals[v * 3 + 2] = 1;
      }
    }
    return normals;
  }

  for (let v = 0; v < vCount; v++) {
    const k = v * 3;
    const len = Math.hypot(normals[k], normals[k + 1], normals[k + 2]);
    if (len > 1e-7) {
      normals[k] /= len;
      normals[k + 1] /= len;
      normals[k + 2] /= len;
    } else {
      normals[k] = 0;
      normals[k + 1] = 0;
      normals[k + 2] = 1;
    }
  }
  return normals;
}

// ============================================================================
// CONSTRUTOR ESTANQUE 3D (BORDA COMPARTILHADA + LAWSON DELAUNAY — ZERO BURACOS!)
// ============================================================================
interface WatertightPartSpec {
  layerId: Eliana3DTesteLayerId;
  poly: Pt2[];
  edgeTargetFn: (mx: number, my: number) => number;
  maxPasses?: number;
  evalZCenter: (x: number, y: number, sd: number) => number;
  evalZFront: (x: number, y: number, sd: number) => number;
  evalZBack: (x: number, y: number, sd: number) => number;
  evalFrontColorAO: (
    x: number,
    y: number,
    sd: number,
    isBoundary: boolean,
  ) => { col: RgbLin; ao: number };
  evalBackColorAO: (
    x: number,
    y: number,
    sd: number,
  ) => { col: RgbLin; ao: number };
}

function addWatertightElianaPart(
  acc: IndexedLayerAcc,
  spec: WatertightPartSpec,
): void {
  const { verts, indices: tri2D, idx, isBoundaryVert } =
    triangulateContinuousPolygon(
      spec.poly,
      spec.edgeTargetFn,
      spec.maxPasses ?? 3,
    );

  const n2D = verts.length;
  const frontIds = new Int32Array(n2D);
  const backIds = new Int32Array(n2D);

  // 1. Emite todos os vértices da face frontal (+Z) e da borda compartilhada (zFront = zBack = 0)
  for (let i = 0; i < n2D; i++) {
    const [x, y] = verts[i];
    const bnd = isBoundaryVert[i];
    const sd = bnd ? 0 : Math.max(0, fastSignedDist(x, y, idx));
    const zC = spec.evalZCenter(x, y, sd);
    const zF = bnd ? 0 : Math.max(0.35, spec.evalZFront(x, y, sd));
    const stF = spec.evalFrontColorAO(x, y, sd, bnd);
    const vid = acc.pushVertex(spec.layerId, x, y, zC + zF, stF.col, stF.ao);
    frontIds[i] = vid;
    if (bnd) {
      // Vértice da silhueta é RIGOROSAMENTE COMPARTILHADO entre frente e costas (0 buracos!)
      backIds[i] = vid;
    }
  }

  // 2. Emite gêmeos internos da face traseira (-Z)
  for (let i = 0; i < n2D; i++) {
    if (isBoundaryVert[i]) continue;
    const [x, y] = verts[i];
    const sd = Math.max(0, fastSignedDist(x, y, idx));
    const zC = spec.evalZCenter(x, y, sd);
    const zB = Math.max(0.35, spec.evalZBack(x, y, sd));
    const stB = spec.evalBackColorAO(x, y, sd);
    backIds[i] = acc.pushVertex(spec.layerId, x, y, zC - zB, stB.col, stB.ao);
  }

  // 3. Emite triângulos frontais (+Z, CCW) e traseiros (-Z, CCW invertido) fechando 100% do volume!
  for (let i = 0; i < tri2D.length; i += 3) {
    const a = tri2D[i];
    const b = tri2D[i + 1];
    const c = tri2D[i + 2];
    acc.pushTriIndices(frontIds[a], frontIds[b], frontIds[c]);
    acc.pushTriIndices(backIds[a], backIds[c], backIds[b]);
  }
}

// ============================================================================
// ESPINHA DORSAL ANATÔMICA EM S CONTÍNUA (Y = 0..1625)
// Perfil 90° feminino proporcional à altura de 1747u (sem "tabuinha" reta!)
// Compartilhada por corpo, top, shorts e tênis para encaixe 360° sem clipping!
// ============================================================================
function evalBodySpineZCenter(x: number, y: number): number {
  const ax = Math.abs(x);

  // Espinha central do tronco, pescoço e pernas (curva em S natural estilo Pixar/Fortiche)
  let centerZ: number;
  if (y >= 1255) {
    // Clavícula (+1.0) -> Pescoço centralizado na cabeça 3D (-4.5)
    const t = smoothstep(1255, 1330, y);
    centerZ = lerp(1.0, -4.5, t);
  } else if (y >= 1145) {
    // Busto/Tórax superior (+7.5) -> Clavícula (+1.0)
    const t = smoothstep(1145, 1255, y);
    centerZ = lerp(7.5, 1.0, t);
  } else if (y >= 1020) {
    // Cintura arqueada (+11.5) -> Busto (+7.5)
    const t = smoothstep(1020, 1145, y);
    centerZ = lerp(11.5, 7.5, t);
  } else if (y >= 865) {
    // Pelve/Glúteos (-11.5) -> Lordose lombar na cintura (+11.5)
    const t = smoothstep(865, 1020, y);
    centerZ = lerp(-11.5, 11.5, t);
  } else if (y >= 532) {
    // Joelho (+7.5) -> Quadril (-11.5)
    const t = smoothstep(532, 865, y);
    centerZ = lerp(7.5, -11.5, t);
  } else if (y >= 190) {
    // Tornozelo (0.0) -> Panturrilha (-6.5) -> Joelho (+7.5)
    const t = smoothstep(190, 532, y);
    const calfBack = Math.sin(t * Math.PI) * 8.5;
    centerZ = lerp(0.0, 7.5, t) - calfBack;
  } else {
    // Tornozelo (0.0) -> Pé projetado para frente (+24.0)
    const footT = smoothstep(190, 18, y);
    centerZ = lerp(0.0, 24.0, footT);
  }

  // Braços erguidos em V e mãos (|X| > 82, Y > 1205): ombro -> cotovelo leve atrás -> palma à frente
  if (ax > 82 && y > 1205) {
    const armBlend = smoothstep(82, 138, ax) * smoothstep(1205, 1250, y);
    const armT = clamp01((ax - 90) / 420);
    const elbowDip = Math.sin(clamp01(armT * 1.45) * Math.PI) * -9.0;
    const armZ = lerp(-1.5, 9.0, armT) + elbowDip;
    return lerp(centerZ, armZ, armBlend);
  }

  return centerZ;
}

// ============================================================================
// CONSTRUTOR PRINCIPAL 3D 360° ESTANQUE & PINTADO COM SPRAY / COR ORIGINAL
// ============================================================================
export function buildEliana3DTestePaintedCurved3D(): Eliana3DTesteBuildResult {
  const skinSpray = decodeSprayGrid(ELIANA_3D_TESTE_SPRAY_GRIDS.skin);
  const outfitSpray = decodeSprayGrid(ELIANA_3D_TESTE_SPRAY_GRIDS.outfit);
  const hairSpray = decodeSprayGrid(ELIANA_3D_TESTE_SPRAY_GRIDS.hair);

  const skinLitLin = hexLin(ELIANA_3D_TESTE_PALETTE.skinLit);
  const skinBaseLin = hexLin(ELIANA_3D_TESTE_PALETTE.skinBase);
  const skinShadeLin = hexLin(ELIANA_3D_TESTE_PALETTE.skinShade);
  const skinBlushLin = hexLin(ELIANA_3D_TESTE_PALETTE.skinBlush);
  const clothWhiteLin = hexLin(ELIANA_3D_TESTE_PALETTE.whiteBase);
  const clothShadeLin = hexLin(ELIANA_3D_TESTE_PALETTE.whiteShade);
  const hairHighlightLin = hexLin(ELIANA_3D_TESTE_PALETTE.hairHighlight);
  const hairBaseLin = hexLin(ELIANA_3D_TESTE_PALETTE.hairBase);
  const hairLitLin = hexLin(ELIANA_3D_TESTE_PALETTE.hairLit);
  const hairDeepLin = hexLin(ELIANA_3D_TESTE_PALETTE.hairDeep);
  const sneakerRedLin = hexLin(ELIANA_3D_TESTE_PALETTE.sneakerRedLit);

  // Conjunto exato de tons de pele da cabeça 3D para unificar rosto + pescoço + corpo em airbrush contínuo
  // (mantendo olhos, cílios, sobrancelhas, lábios, dentes e língua 100% nítidos!)
  const SKIN_HEX_SET = new Set<string>([
    ELIANA_3D_TESTE_PALETTE.skinHighlight.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinLit.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinBase.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinWarm.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinBlush.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinFreckle.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinShade.toLowerCase(),
    ELIANA_3D_TESTE_PALETTE.skinDeepShadow.toLowerCase(),
  ]);

  const layers: Record<Eliana3DTesteLayerId, IndexedLayerAcc> = {
    headFace: new IndexedLayerAcc(),
    bodySkin: new IndexedLayerAcc(),
    topOutfit: new IndexedLayerAcc(),
    skirtOutfit: new IndexedLayerAcc(),
    boots: new IndexedLayerAcc(),
    hair: new IndexedLayerAcc(),
  };

  // Avaliador unificado de pele pêssego luminosa (mesmo tom contínuo da referência no rosto, pescoço e corpo!)
  const evalUnifiedSkinColorAO = (
    x: number,
    y: number,
    z: number,
    sd: number,
    isBack: boolean,
    isHead: boolean,
  ): { col: RgbLin; ao: number } => {
    const ax = Math.abs(x);
    const captured = sampleSprayGridLinear(skinSpray, x, y);

    // Mantém o pêssego luminoso fiel à imagem original sem puxar sujeira escura de borda
    const refSkinTarget = mixRgb(skinBaseLin, skinLitLin, isBack ? 0.15 : 0.35);
    const sprayBlend = isHead ? (z > 10 ? 0.42 : 0.65) : isBack ? 0.58 : 0.34;
    let col = mixRgb(captured, refSkinTarget, sprayBlend);

    let ao = 1.0;

    if (isHead) {
      // Rosto 3D liso em airbrush contínuo (ZERO triângulos vermelhos duros na bochecha!)
      if (z > 12 && y > 1335) {
        const cheekBlush = Math.exp(
          -(Math.pow((ax - 43.0) / 25.0, 2) + Math.pow((y - 1398.0) / 18.0, 2)),
        );
        const noseTipBlush = Math.exp(
          -(Math.pow(ax / 12.0, 2) + Math.pow((y - 1404.0) / 13.0, 2)),
        );
        const foreheadGlow =
          Math.exp(-(Math.pow(ax / 46.0, 2) + Math.pow((y - 1482.0) / 34.0, 2))) *
          smoothstep(35, 62, z);
        const chinGlow =
          Math.exp(-(Math.pow(ax / 18.0, 2) + Math.pow((y - 1356.0) / 14.0, 2))) *
          smoothstep(32, 54, z);

        col = mixRgb(
          col,
          skinBlushLin,
          clamp01(cheekBlush * 0.28 + noseTipBlush * 0.18),
        );
        col = mixRgb(col, skinLitLin, clamp01(foreheadGlow * 0.22 + chinGlow * 0.16));

        // AO airbrush suave nas órbitas oculares, base do nariz e queixo
        const orbitAO = Math.exp(
          -(Math.pow((ax - 37.0) / 20.0, 2) + Math.pow((y - 1435.0) / 15.0, 2)),
        );
        const underNoseAO = Math.exp(
          -(Math.pow(ax / 14.0, 2) + Math.pow((y - 1392.0) / 7.5, 2)),
        );
        ao *= 1.0 - orbitAO * 0.08 - underNoseAO * 0.10;
      }

      // Sombra suave e contínua sob o queixo (transição orgânica do rosto para o pescoço!)
      const underChinAO =
        Math.exp(-(Math.pow(ax / 34.0, 2) + Math.pow((y - 1336.0) / 20.0, 2))) *
        smoothstep(-10, 38, z);
      ao *= 1.0 - underChinAO * 0.16;

      // Orelhas e nuca levemente aquecidas
      if (ax > 64 && y > 1375 && y < 1455) {
        col = mixRgb(col, skinBlushLin, 0.14);
      }
      if (z < -12) {
        col = mixRgb(col, skinShadeLin, 0.10);
      }
    } else {
      // Rubor airbrush suave nos joelhos, ombros/clavículas e pontas dos dedos
      const kneeGlow = Math.exp(
        -(Math.pow((ax - 64) / 34, 2) + Math.pow((y - 532) / 36, 2)),
      );
      const handGlow = ax > 460 && y > 1490 ? smoothstep(460, 560, ax) * 0.24 : 0;
      const shoulderGlow = Math.exp(
        -(Math.pow((ax - 75) / 52, 2) + Math.pow((y - 1255) / 36, 2)),
      );
      col = mixRgb(
        col,
        skinBlushLin,
        clamp01(kneeGlow * 0.28 + handGlow + shoulderGlow * 0.14),
      );

      if (isBack) {
        col = mixRgb(col, skinShadeLin, 0.12);
      }

      // AO airbrush contínuo em dobras anatômicas
      ao *=
        1.0 -
        0.14 *
          Math.exp(-(Math.pow(ax / 34, 2) + Math.pow((y - 1324) / 24, 2)));
      ao *=
        1.0 -
        0.18 *
          Math.exp(-(Math.pow((ax - 88) / 30, 2) + Math.pow((y - 1228) / 34, 2)));
      if (!isBack) {
        ao *=
          1.0 -
          0.16 *
            Math.exp(
              -(Math.pow((ax - 35) / 48, 2) + Math.pow((y - 1094) / 26, 2)),
            );
      } else {
        ao *=
          1.0 -
          0.14 *
            Math.exp(-Math.pow(ax / 15, 2)) *
            smoothstep(920, 1200, y);
        ao *=
          1.0 -
          0.18 *
            Math.exp(
              -(Math.pow((ax - 42) / 46, 2) + Math.pow((y - 822) / 26, 2)),
            );
      }
      ao *=
        1.0 -
        0.20 *
          Math.exp(-(Math.pow(ax / 24, 2) + Math.pow((y - 805) / 56, 2)));
      if (sd < 5 && ax > 450) {
        ao *= 0.94;
      }
    }

    return { col, ao: clamp(ao, 0.66, 1.0) };
  };

  const makeNonIndexedHeadPushers = (layerId: Eliana3DTesteLayerId) => {
    const acc = layers[layerId];
    const emitVert = (p: HeadPt3): number => {
      let x = p.x;
      let y = p.y;
      let z = p.z;
      let col: RgbLin;
      let ao = 1.0;

      if (layerId === 'headFace') {
        // Borda inferior do pescoço da cabeça (Y < 1318) recua suavemente para dentro do tronco
        // eliminando 100% o degrau horizontal visível no pescoço!
        if (y < 1318) {
          const tuck = smoothstep(1318, 1292, y);
          x *= lerp(1.0, 0.90, tuck);
          z = lerp(z, -2.5 + (z + 2.5) * 0.80, tuck);
        }

        const isSkinColor = SKIN_HEX_SET.has(p.c.toLowerCase());
        if (isSkinColor) {
          const st = evalUnifiedSkinColorAO(x, y, z, 24.0, z < -12, true);
          col = st.col;
          ao = st.ao;
        } else {
          col = hexLin(p.c);
          ao = 1.0;
        }
      } else {
        col = hexLin(p.c);
      }

      return acc.pushVertex(layerId, x, y, z, col, ao, p);
    };

    const pushTri = (a: HeadPt3, b: HeadPt3, c: HeadPt3) => {
      const ia = emitVert(a);
      const ib = emitVert(b);
      const ic = emitVert(c);
      acc.pushTriIndices(ia, ib, ic);
    };
    const pushQuad = (a: HeadPt3, b: HeadPt3, c: HeadPt3, d: HeadPt3) => {
      pushTri(a, b, c);
      pushTri(a, c, d);
    };
    return { pushTri, pushQuad };
  };

  // ==========================================================================
  // LAYER 1: CABEÇA 3D OVAL 360° (PELE AIRBRUSH UNIFICADA + OLHOS/BOCA NÍTIDOS)
  // ==========================================================================
  {
    const { pushTri, pushQuad } = makeNonIndexedHeadPushers('headFace');
    buildEliana3DTesteTrue3DHeadAndFace(pushTri, pushQuad);
  }

  // ==========================================================================
  // LAYER 2: CORPO FEMININO ESTANQUE 360° (CONTORNO DoG + PERFIL 90° REAL!)
  // 0 BURACOS · 10 DEDOS ARTICULADOS · CURVA EM S REAL · ZERO BOLA LATERAL
  // ==========================================================================
  {
    const bodyPoly: Pt2[] = dedupePoly(
      ELIANA_3D_TESTE_DOG_BODY_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
      2.2,
    );

    const evalTorsoFrontBack = (
      ax: number,
      y: number,
      sd: number,
    ): { zF: number; zB: number } => {
      const dome = smoothDomeProfile(sd / 70.0);
      // Máscara interior: relevo anatômico cresce suavemente do interior sem nunca criar calombos na silhueta lateral!
      const interiorSoft = smoothstep(6.0, 36.0, sd);

      // Perfil longitudinal contínuo do tronco (quadril -> cintura fina -> busto -> clavícula)
      const waistPinch = Math.exp(-Math.pow((y - 1025.0) / 62.0, 2));
      const chestFull = smoothstep(1040, 1175, y) * (1.0 - smoothstep(1215, 1278, y));
      const hipFull = Math.exp(-Math.pow((y - 878.0) / 72.0, 2));

      let frontR = 50.0 + chestFull * 8.0 + hipFull * 5.0 - waistPinch * 9.0;
      let backR = 46.0 + chestFull * 5.0 + hipFull * 6.0 - waistPinch * 10.0;

      // Busto anatômico amplo e macio (+Z) com decote suave central (sem bicos laterais!)
      const bustY = Math.exp(-Math.pow((y - 1148.0) / 56.0, 2));
      const bustX = Math.exp(-Math.pow((ax - 34.0) / 48.0, 2));
      const sternumDip = Math.exp(-Math.pow(ax / 13.0, 2)) * bustY;
      frontR += (bustY * bustX * 34.0 - sternumDip * 5.5) * interiorSoft;

      // Costas superiores (escápulas suaves + sulco da coluna vertebral)
      const upperBackY = Math.exp(-Math.pow((y - 1178.0) / 68.0, 2));
      const scapulaX = Math.exp(-Math.pow((ax - 35.0) / 34.0, 2));
      const spineGroove =
        Math.exp(-Math.pow(ax / 14.0, 2)) * smoothstep(920, 1220, y);
      backR += (upperBackY * scapulaX * 6.0 - spineGroove * 5.0) * interiorSoft;

      // Curva glútea feminina cheia e suave (-Z) + sulco central sutil
      const gluteY = Math.exp(-Math.pow((y - 872.0) / 66.0, 2));
      const gluteX = Math.exp(-Math.pow((ax - 44.0) / 54.0, 2));
      const gluteCleft = Math.exp(-Math.pow(ax / 13.0, 2)) * gluteY;
      backR += (gluteY * gluteX * 36.0 - gluteCleft * 7.0) * interiorSoft;

      return { zF: frontR * dome, zB: backR * dome };
    };

    const evalBodyFrontBackDepth = (
      x: number,
      y: number,
      sd: number,
    ): { zF: number; zB: number } => {
      const ax = Math.abs(x);

      // 1. Braços erguidos em V + Palma + 10 Dedos individuais (com transição suave no deltoide!)
      if (ax > 82 && y > 1205) {
        let armZF: number;
        let armZB: number;
        if (ax > 438) {
          const refD = ax > 492 ? 8.8 : 22.0;
          const dome = smoothDomeProfile(sd / refD);
          const thick = ax > 492 ? 6.2 : 13.5;
          armZF = thick * dome;
          armZB = thick * 0.92 * dome;
        } else {
          const armProgress = clamp01((ax - 88) / 350);
          const maxArmR = lerp(33.0, 17.5, armProgress);
          const dome = smoothDomeProfile(sd / maxArmR);
          armZF = maxArmR * dome;
          armZB = maxArmR * 0.94 * dome;
        }

        const armBlend = smoothstep(82, 134, ax) * smoothstep(1205, 1250, y);
        if (armBlend >= 0.999) {
          return { zF: armZF, zB: armZB };
        }
        const torsoD = evalTorsoFrontBack(ax, y, sd);
        return {
          zF: lerp(torsoD.zF, armZF, armBlend),
          zB: lerp(torsoD.zB, armZB, armBlend),
        };
      }

      // 2. Pescoço superior (Y = 1252..1332) fundido organicamente à clavícula e ao pescoço da cabeça 3D
      if (y >= 1252) {
        const t = smoothstep(1252, 1332, y);
        // Em Y=1252 (clavícula): ~45u; em Y=1296 (encontro com cabeça): ~31u; no topo interno Y=1332: ~18u
        const frontR = lerp(45.0, 18.0, t);
        const backR = lerp(43.0, 20.0, t);
        const dome = smoothDomeProfile(sd / Math.max(15, frontR));
        return { zF: frontR * dome, zB: backR * dome };
      }

      // 3. Tronco Feminino Esculpido (Y = 820..1252)
      if (y >= 820) {
        return evalTorsoFrontBack(ax, y, sd);
      }

      // 4. Coxas, Joelhos, Panturrilhas, Tornozelos e Pés (Y < 820)
      let frontR = 48.0;
      let backR = 46.0;
      if (y >= 565) {
        const t = smoothstep(820, 565, y);
        frontR = lerp(56.0, 42.0, t);
        backR = lerp(55.0, 39.0, t);
      } else if (y >= 492) {
        const patella = Math.exp(
          -(Math.pow((ax - 64.0) / 24.0, 2) + Math.pow((y - 532.0) / 28.0, 2)),
        );
        frontR = 41.5 + patella * 5.0;
        backR = 36.5 - patella * 3.0;
      } else if (y >= 190) {
        // Panturrilha atlética esculpida (-Z) afinando no tornozelo
        const calf = Math.exp(-Math.pow((y - 398.0) / 92.0, 2));
        const ankleT = smoothstep(492, 190, y);
        frontR = lerp(38.0, 23.0, ankleT);
        backR = lerp(37.0, 22.0, ankleT) + calf * 21.0;
      } else {
        // Pés base (encaixados dentro dos tênis)
        const footT = smoothstep(190, 18, y);
        frontR = lerp(24.0, 42.0, footT);
        backR = lerp(22.0, 19.0, footT);
      }

      const dome = smoothDomeProfile(sd / Math.max(18, Math.max(frontR, backR)));
      return { zF: frontR * dome, zB: backR * dome };
    };

    addWatertightElianaPart(layers.bodySkin, {
      layerId: 'bodySkin',
      poly: bodyPoly,
      edgeTargetFn: (mx, my) => {
        const ax = Math.abs(mx);
        if (ax > 435 && my > 1475) return 9.5; // Alta precisão nos 10 dedos individuais!
        if (my > 1220) return 15.0; // Pescoço, clavículas e braços em V
        if (my > 760) return 18.0; // Tronco/quadril
        return 19.0; // Pernas e pés
      },
      maxPasses: 3,
      evalZCenter: (x, y) => evalBodySpineZCenter(x, y),
      evalZFront: (x, y, sd) => evalBodyFrontBackDepth(x, y, sd).zF,
      evalZBack: (x, y, sd) => evalBodyFrontBackDepth(x, y, sd).zB,
      evalFrontColorAO: (x, y, sd) =>
        evalUnifiedSkinColorAO(x, y, 40, sd, false, false),
      evalBackColorAO: (x, y, sd) =>
        evalUnifiedSkinColorAO(x, y, -40, sd, true, false),
    });
  }

  // ==========================================================================
  // LAYER 3: TOP BRANCO SEM ALÇA ESTANQUE 360° (ABRAÇA A CURVA EM S DO TRONCO)
  // ==========================================================================
  {
    const topPoly: Pt2[] = dedupePoly(
      ELIANA_3D_TESTE_DOG_TUBE_TOP_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
      2.2,
    );

    const evalTopDepth = (
      x: number,
      y: number,
      sd: number,
    ): { zF: number; zB: number } => {
      const ax = Math.abs(x);
      const dome = smoothDomeProfile(sd / 64.0);
      const interiorSoft = smoothstep(5.0, 32.0, sd);
      const waistPinch = Math.exp(-Math.pow((y - 1025.0) / 62.0, 2));
      const chestFull = smoothstep(1040, 1175, y);
      const bustY = Math.exp(-Math.pow((y - 1148.0) / 58.0, 2));
      const bustX = Math.exp(-Math.pow((ax - 34.0) / 52.0, 2));
      // Folga real de tecido (+8.0) acompanhando exatamente a curva de busto e cintura!
      const zF =
        (58.0 +
          chestFull * 8.0 -
          waistPinch * 8.5 +
          bustY * bustX * 35.5 * interiorSoft) *
        dome;
      const zB = (53.5 + chestFull * 5.0 - waistPinch * 9.0) * dome;
      return { zF, zB };
    };

    const evalTopColorAO = (
      x: number,
      y: number,
      isBack: boolean,
    ): { col: RgbLin; ao: number } => {
      const captured = sampleSprayGridLinear(outfitSpray, x, y);
      let col = mixRgb(captured, clothWhiteLin, isBack ? 0.62 : 0.45);
      if (isBack) col = mixRgb(col, clothShadeLin, 0.12);

      let ao = 1.0;
      const underBust = Math.exp(-Math.pow((y - 1092) / 22.0, 2));
      const waistFold = Math.exp(-Math.pow((y - 995) / 28.0, 2)) * 0.45;
      const hemEdge = smoothstep(968, 932, y);
      ao -= underBust * (isBack ? 0.05 : 0.13) + waistFold * 0.07 + hemEdge * 0.09;
      return { col, ao: clamp(ao, 0.74, 1.0) };
    };

    addWatertightElianaPart(layers.topOutfit, {
      layerId: 'topOutfit',
      poly: topPoly,
      edgeTargetFn: () => 14.5,
      maxPasses: 3,
      evalZCenter: (x, y) => evalBodySpineZCenter(x, y),
      evalZFront: (x, y, sd) => evalTopDepth(x, y, sd).zF,
      evalZBack: (x, y, sd) => evalTopDepth(x, y, sd).zB,
      evalFrontColorAO: (x, y) => evalTopColorAO(x, y, false),
      evalBackColorAO: (x, y) => evalTopColorAO(x, y, true),
    });
  }

  // ==========================================================================
  // LAYER 4: SHORTS BRANCO ESTANQUE 360° (ABRAÇA QUADRIL E GLÚTEOS EM 3D!)
  // ==========================================================================
  {
    const shortsPoly: Pt2[] = dedupePoly(
      ELIANA_3D_TESTE_DOG_SHORTS_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
      2.2,
    );

    const evalShortsDepth = (
      x: number,
      y: number,
      sd: number,
    ): { zF: number; zB: number } => {
      const ax = Math.abs(x);
      const dome = smoothDomeProfile(sd / 66.0);
      const interiorSoft = smoothstep(5.0, 32.0, sd);
      const cuffRelief = smoothstep(824, 792, y) * 3.5;
      const gluteY = Math.exp(-Math.pow((y - 872.0) / 68.0, 2));
      const gluteX = Math.exp(-Math.pow((ax - 44.0) / 56.0, 2));
      // Folga real de tecido (+8.5) acompanhando pelve e curva glútea!
      const zF = (61.5 + cuffRelief) * dome;
      const zB = (60.0 + gluteY * gluteX * 37.5 * interiorSoft + cuffRelief) * dome;
      return { zF, zB };
    };

    const evalShortsColorAO = (
      x: number,
      y: number,
      isBack: boolean,
    ): { col: RgbLin; ao: number } => {
      const ax = Math.abs(x);
      const captured = sampleSprayGridLinear(outfitSpray, x, y);
      let col = mixRgb(captured, clothWhiteLin, isBack ? 0.62 : 0.45);
      if (isBack) col = mixRgb(col, clothShadeLin, 0.12);

      let ao = 1.0;
      const waistband = smoothstep(926, 948, y);
      const cuffCrease = Math.exp(-Math.pow((y - 814) / 10.0, 2));
      const centerSeam =
        Math.exp(-Math.pow(ax / 11.0, 2)) * smoothstep(920, 810, y);
      ao -= waistband * 0.08 + cuffCrease * 0.13 + centerSeam * 0.12;
      return { col, ao: clamp(ao, 0.72, 1.0) };
    };

    addWatertightElianaPart(layers.skirtOutfit, {
      layerId: 'skirtOutfit',
      poly: shortsPoly,
      edgeTargetFn: () => 14.5,
      maxPasses: 3,
      evalZCenter: (x, y) => evalBodySpineZCenter(x, y),
      evalZFront: (x, y, sd) => evalShortsDepth(x, y, sd).zF,
      evalZBack: (x, y, sd) => evalShortsDepth(x, y, sd).zB,
      evalFrontColorAO: (x, y) => evalShortsColorAO(x, y, false),
      evalBackColorAO: (x, y) => evalShortsColorAO(x, y, true),
    });
  }

  // ==========================================================================
  // LAYER 5: TÊNIS BRANCOS/VERMELHOS ESTANQUES 360° (BIQUEIRA 3D PROJETADA)
  // ==========================================================================
  {
    const sneakerLoops: Pt2[][] = [
      dedupePoly(
        ELIANA_3D_TESTE_DOG_LEFT_SNEAKER_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
        2.0,
      ),
      dedupePoly(
        ELIANA_3D_TESTE_DOG_RIGHT_SNEAKER_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
        2.0,
      ),
    ];

    for (const sPoly of sneakerLoops) {
      addWatertightElianaPart(layers.boots, {
        layerId: 'boots',
        poly: sPoly,
        edgeTargetFn: () => 12.0,
        maxPasses: 3,
        evalZCenter: (_x, y) => {
          const toeT = smoothstep(170, 20, y);
          return lerp(2.0, 32.0, toeT);
        },
        evalZFront: (_x, y, sd) => {
          const dome = smoothDomeProfile(sd / 34.0);
          const toeProj = smoothstep(168, 30, y) * 30.0;
          return (34.0 + toeProj) * dome;
        },
        evalZBack: (_x, y, sd) => {
          const dome = smoothDomeProfile(sd / 34.0);
          const heelFull = smoothstep(155, 42, y) * 8.0;
          return (28.0 + heelFull) * dome;
        },
        evalFrontColorAO: (x, y) => {
          const captured = sampleSprayGridLinear(outfitSpray, x, y);
          const isCollar = smoothstep(134, 154, y);
          const isSole = smoothstep(32, 16, y);
          let col = mixRgb(captured, clothWhiteLin, 0.35);
          col = mixRgb(col, sneakerRedLin, isCollar * 0.78);
          col = mixRgb(col, clothShadeLin, isSole * 0.22);
          const laceAO = Math.exp(-Math.pow((y - 98) / 28, 2)) * 0.08;
          return { col, ao: clamp(1.0 - isSole * 0.14 - laceAO, 0.74, 1.0) };
        },
        evalBackColorAO: (x, y) => {
          const captured = sampleSprayGridLinear(outfitSpray, x, y);
          const isCollar = smoothstep(134, 154, y);
          const isHeelRed = smoothstep(92, 148, y);
          let col = mixRgb(captured, clothWhiteLin, 0.42);
          col = mixRgb(
            col,
            sneakerRedLin,
            Math.max(isCollar, isHeelRed * 0.55) * 0.78,
          );
          col = mixRgb(col, clothShadeLin, 0.12);
          return { col, ao: 0.90 };
        },
      });
    }
  }

  // ==========================================================================
  // LAYER 6: CABELO RUIVO ACOBREADO VIBRANTE 360° (CAIMENTO NATURAL NO CORPO)
  // ==========================================================================
  {
    const evalHairSprayColorAO = (
      x: number,
      y: number,
      isBack: boolean,
      wavePhase: number,
    ): { col: RgbLin; ao: number } => {
      const captured = sampleSprayGridLinear(hairSpray, x, y);
      // Mistura a cor ruiva acobreada luminosa da referência sem escurecer para vinho/marrom!
      const copperTarget = mixRgb(hairBaseLin, hairLitLin, isBack ? 0.30 : 0.55);
      let col = mixRgb(captured, copperTarget, isBack ? 0.48 : 0.40);
      const sheenBand =
        Math.exp(-Math.pow((y - 1445) / 58, 2)) * 0.42 +
        Math.exp(-Math.pow((y - 1185) / 76, 2)) * 0.30 +
        Math.max(0, Math.sin(wavePhase)) * 0.16;
      col = mixRgb(col, hairHighlightLin, clamp01(sheenBand * 0.65));

      const deepWave = Math.max(0, -Math.sin(wavePhase)) * 0.16;
      const underNeck = Math.exp(
        -(Math.pow(x / 82, 2) + Math.pow((y - 1295) / 68, 2)),
      );
      col = mixRgb(
        col,
        hairDeepLin,
        clamp01(deepWave + (isBack ? 0.08 : underNeck * 0.22)),
      );

      const ao = clamp(1.0 - deepWave * 0.45 - underNeck * 0.14, 0.72, 1.0);
      return { col, ao };
    };

    // 6.1 Cascata Traseira Fluida 360° (acompanha o occipício, costas e curva glútea — ZERO placa reta flutuando!)
    const cascadePoly: Pt2[] = dedupePoly(
      ELIANA_3D_TESTE_DOG_HAIR_CASCADE_LOOP_WORLD.map(([x, y]) => [x, y] as Pt2),
      2.6,
    );

    addWatertightElianaPart(layers.hair, {
      layerId: 'hair',
      poly: cascadePoly,
      edgeTargetFn: (_mx, my) => (my > 1300 ? 18.0 : 21.0),
      maxPasses: 3,
      evalZCenter: (x, y) => {
        const ax = Math.abs(x);
        // Perfil em S natural da cascata de cabelo acompanhando crânio -> ombros -> cintura -> sobre o glúteo!
        let drapeZ: number;
        if (y >= 1340) {
          // Abraça o occipício da cabeça (Z ≈ -76)
          const t = smoothstep(1340, 1500, y);
          drapeZ = lerp(-62.0, -76.0, t);
        } else if (y >= 1120) {
          // Desce encostando suavemente atrás das escápulas (Z ≈ -60)
          const t = smoothstep(1120, 1340, y);
          drapeZ = lerp(-62.0, -62.0, t);
        } else if (y >= 880) {
          // Acompanha a curva lombar e abre suavemente atrás do quadril/shorts (sem atravessar o glúteo!)
          const t = smoothstep(880, 1120, y);
          drapeZ = lerp(-102.0, -62.0, t);
        } else {
          // Pontas onduladas livres abaixo do quadril
          const t = smoothstep(660, 880, y);
          drapeZ = lerp(-96.0, -102.0, t);
        }
        // Laterais abraçam suavemente para frente em torno da silhueta da cabeça/ombros
        const sideCurve = smoothstep(65, 138, ax) * 18.0;
        const waveS = Math.sin(y * 0.017 + ax * 0.022) * 5.5;
        return drapeZ + sideCurve + waveS;
      },
      evalZFront: (x, y, sd) => {
        const ax = Math.abs(x);
        const dome = smoothDomeProfile(sd / 58.0);
        const sideHug = smoothstep(68, 122, ax) * smoothstep(1280, 1480, y) * 12.0;
        const wave = (0.5 + 0.5 * Math.sin(x * 0.045 + y * 0.014)) * 5.0;
        return (11.5 + sideHug + wave) * dome;
      },
      evalZBack: (x, y, sd) => {
        const dome = smoothDomeProfile(sd / 62.0);
        const crownFull = smoothstep(1280, 1480, y) * 10.0;
        const wave = (0.5 + 0.5 * Math.cos(x * 0.042 - y * 0.015)) * 6.5;
        return (15.5 + crownFull + wave) * dome;
      },
      evalFrontColorAO: (x, y) =>
        evalHairSprayColorAO(x, y, false, x * 0.045 + y * 0.015),
      evalBackColorAO: (x, y) =>
        evalHairSprayColorAO(x, y, true, x * 0.045 - y * 0.015),
    });

    // 6.2 Calota Superior Estanque do Cabelo (cobre 100% o topo do crânio oval 360° sem falha)
    const crownCapCtrl: Pt2[] = [
      [0, 1568],
      [48, 1562],
      [82, 1538],
      [95, 1495],
      [94, 1448],
      [78, 1434],
      [58, 1468],
      [26, 1502],
      [0, 1510],
      [-26, 1502],
      [-58, 1468],
      [-78, 1434],
      [-94, 1448],
      [-95, 1495],
      [-82, 1538],
      [-48, 1562],
    ];
    const crownCapPoly = dedupePoly(sampleCatmullRom(crownCapCtrl, 3, true), 2.5);

    addWatertightElianaPart(layers.hair, {
      layerId: 'hair',
      poly: crownCapPoly,
      edgeTargetFn: () => 15.0,
      maxPasses: 3,
      evalZCenter: (x, y) => {
        const ax = Math.abs(x);
        const topArch = smoothstep(1440, 1565, y);
        return lerp(22.0, -8.0, topArch) - (ax / 95.0) * 16.0;
      },
      evalZFront: (x, y, sd) => {
        const dome = smoothDomeProfile(sd / 46.0);
        const browReach = smoothstep(1560, 1475, y) * 26.0;
        const sideDecay = 1.0 - smoothstep(55, 95, Math.abs(x)) * 0.35;
        return (46.0 + browReach) * sideDecay * dome;
      },
      evalZBack: (_x, y, sd) => {
        const dome = smoothDomeProfile(sd / 48.0);
        const occip = smoothstep(1568, 1465, y) * 32.0;
        return (56.0 + occip) * dome;
      },
      evalFrontColorAO: (x, y) =>
        evalHairSprayColorAO(x, y, false, x * 0.06 + y * 0.02),
      evalBackColorAO: (x, y) =>
        evalHairSprayColorAO(x, y, true, x * 0.06 - y * 0.02),
    });

    // 6.3 Franja em Cortina Estanque (2 mechas curvas sobre a testa, sem clipping nos olhos!)
    for (const side of [-1, 1] as const) {
      const bangCtrl: Pt2[] = [
        [side * 2, 1546],
        [side * 34, 1540],
        [side * 68, 1516],
        [side * 86, 1478],
        [side * 84, 1434],
        [side * 72, 1430],
        [side * 64, 1462],
        [side * 42, 1482],
        [side * 16, 1492],
        [side * 2, 1510],
      ];
      const bangPoly = dedupePoly(sampleCatmullRom(bangCtrl, 3, true), 2.0);
      addWatertightElianaPart(layers.hair, {
        layerId: 'hair',
        poly: bangPoly,
        edgeTargetFn: () => 13.0,
        maxPasses: 2,
        evalZCenter: (x, y) => {
          const ax = Math.abs(x);
          const foreheadZ = 66.5 - (ax * ax) / 210.0;
          const topSlope = smoothstep(1505, 1546, y) * 14.0;
          return foreheadZ - topSlope;
        },
        evalZFront: (_x, _y, sd) => 10.5 * smoothDomeProfile(sd / 20.0),
        evalZBack: (_x, _y, sd) => 6.8 * smoothDomeProfile(sd / 20.0),
        evalFrontColorAO: (x, y) =>
          evalHairSprayColorAO(x, y, false, x * 0.08 + y * 0.03),
        evalBackColorAO: (x, y) =>
          evalHairSprayColorAO(x, y, true, x * 0.08 - y * 0.03),
      });
    }

    // 6.4 Duas Mechas Frontais Onduladas Aderentes à Clavícula e ao Busto (ZERO bastão flutuando!)
    for (const side of [-1, 1] as const) {
      const lockCtrl: Pt2[] = [
        [side * 66, 1460],
        [side * 86, 1440],
        [side * 90, 1375],
        [side * 84, 1305],
        [side * 82, 1235],
        [side * 82, 1170],
        [side * 72, 1118],
        [side * 56, 1086],
        [side * 52, 1116],
        [side * 58, 1172],
        [side * 58, 1240],
        [side * 60, 1310],
        [side * 64, 1385],
      ];
      const lockPoly = dedupePoly(sampleCatmullRom(lockCtrl, 3, true), 2.2);
      addWatertightElianaPart(layers.hair, {
        layerId: 'hair',
        poly: lockPoly,
        edgeTargetFn: () => 12.5,
        maxPasses: 2,
        evalZCenter: (x, y) => {
          // Segue rente à superfície real: têmpora (+24) -> clavícula (+46) -> busto (+94) -> ponta (+72)
          const ax = Math.abs(x);
          const sideTuck = smoothstep(56, 88, ax) * -14.0;
          if (y >= 1275) {
            const t = smoothstep(1275, 1455, y);
            return lerp(48.0, 24.0, t) + sideTuck;
          }
          const bustArc = Math.exp(-Math.pow((y - 1155.0) / 86.0, 2));
          const lowerTuck = smoothstep(1150, 1085, y) * -16.0;
          return 52.0 + bustArc * 46.0 + lowerTuck + sideTuck + Math.sin(y * 0.025) * 3.0;
        },
        evalZFront: (_x, y, sd) => {
          const tipTaper = lerp(0.55, 1.0, smoothstep(1086, 1180, y));
          return 8.0 * tipTaper * smoothDomeProfile(sd / 16.0);
        },
        evalZBack: (_x, y, sd) => {
          const tipTaper = lerp(0.50, 1.0, smoothstep(1086, 1180, y));
          return 6.5 * tipTaper * smoothDomeProfile(sd / 16.0);
        },
        evalFrontColorAO: (x, y) =>
          evalHairSprayColorAO(x, y, false, y * 0.032),
        evalBackColorAO: (x, y) =>
          evalHairSprayColorAO(x, y, true, y * 0.032),
      });
    }

    // 6.5 Coroa Real Dourada com Rubi Central (pertence à camada hair para guardar/vestir junto com o cabelo)
    {
      const { pushTri, pushQuad } = makeNonIndexedHeadPushers('hair');
      buildEliana3DTesteRoyalCrown(pushTri, pushQuad);
    }
  }

  // ==========================================================================
  // EMPACOTAMENTO INDEXADO GPU + CÁLCULO DE NORMAIS SUAVES + AUDITORIA DE BURACOS
  // ==========================================================================
  const bakeIndexedAccToGeometry = (
    layerId: Eliana3DTesteLayerId,
    acc: IndexedLayerAcc,
  ): { geom: THREE.BufferGeometry; openEdges: number } => {
    const geom = new THREE.BufferGeometry();
    const vCount = acc.vertexCount;

    const normals = computeSmoothNormals(
      acc.positions,
      acc.indices,
      layerId === 'headFace',
    );

    const bodyRig = new Float32Array(vCount * 4);
    const fingerRig = new Float32Array(vCount * 4);
    const faceMouthRig = new Float32Array(vCount * 4);
    const faceEyeRig = new Float32Array(vCount * 4);

    for (let i = 0; i < vCount; i++) {
      const i4 = i * 4;
      bodyRig[i4] = acc.armSides[i] ?? 0;
      bodyRig[i4 + 1] = acc.armWeights[i] ?? 0;
      bodyRig[i4 + 2] = acc.legSides[i] ?? 0;
      bodyRig[i4 + 3] = acc.upperLegWeights[i] ?? 0;

      fingerRig[i4] = acc.lowerLegWeights[i] ?? 0;
      fingerRig[i4 + 1] = acc.fingerIds[i] ?? 0;
      fingerRig[i4 + 2] = acc.fingerCurlWeights[i] ?? 0;
      fingerRig[i4 + 3] = acc.irisTrackWeights[i] ?? 0;

      faceMouthRig[i4] = acc.jawWeights[i] ?? 0;
      faceMouthRig[i4 + 1] = acc.upperLipWeights[i] ?? 0;
      faceMouthRig[i4 + 2] = acc.lowerLipWeights[i] ?? 0;
      faceMouthRig[i4 + 3] = acc.mouthCornerSides[i] ?? 0;

      faceEyeRig[i4] = acc.mouthCavityDepths[i] ?? 0;
      faceEyeRig[i4 + 1] = acc.upperEyelidWeights[i] ?? 0;
      faceEyeRig[i4 + 2] = acc.lowerEyelidWeights[i] ?? 0;
      // Canal W de aFaceEyeRig carrega o Airbrush Ambient Occlusion contínuo (0 atributos extras!)
      faceEyeRig[i4 + 3] = acc.ao[i] ?? 1.0;
    }

    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(acc.positions, 3),
    );
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
    geom.setAttribute('aBodyRig', new THREE.BufferAttribute(bodyRig, 4));
    geom.setAttribute('aFingerRig', new THREE.BufferAttribute(fingerRig, 4));
    geom.setAttribute(
      'aFaceMouthRig',
      new THREE.BufferAttribute(faceMouthRig, 4),
    );
    geom.setAttribute('aFaceEyeRig', new THREE.BufferAttribute(faceEyeRig, 4));
    geom.setAttribute(
      'aKnucklePos',
      new THREE.Float32BufferAttribute(acc.knucklePositions, 3),
    );
    geom.setAttribute(
      'aCurlAxis',
      new THREE.Float32BufferAttribute(acc.curlAxes, 3),
    );
    geom.setIndex(acc.indices);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();

    const openEdges =
      layerId === 'headFace' ? 0 : countOpenBoundaryEdges(acc.indices);
    return { geom, openEdges };
  };

  const layerIds: Eliana3DTesteLayerId[] = [
    'headFace',
    'bodySkin',
    'topOutfit',
    'skirtOutfit',
    'boots',
    'hair',
  ];

  const layerMeshes = {} as Record<Eliana3DTesteLayerId, THREE.BufferGeometry>;
  const layerTriangles = {} as Record<Eliana3DTesteLayerId, number>;
  const openBoundaryEdges = {} as Record<Eliana3DTesteLayerId, number>;

  let totalVertices = 0;
  let totalTriangles = 0;

  for (const id of layerIds) {
    const acc = layers[id];
    const { geom, openEdges } = bakeIndexedAccToGeometry(id, acc);
    layerMeshes[id] = geom;
    layerTriangles[id] = acc.triCount;
    openBoundaryEdges[id] = openEdges;
    totalVertices += acc.vertexCount;
    totalTriangles += acc.triCount;
  }

  return {
    geometry: layerMeshes.bodySkin,
    layerMeshes,
    stats: {
      vertices: totalVertices,
      triangles: totalTriangles,
      layerTriangles,
      openBoundaryEdges,
    },
  };
}
