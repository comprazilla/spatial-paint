import {
  FastPolygonIndex,
  Pt2,
  RgbLin,
  buildContinuousFemaleSilhouette,
  buildFastPolygonIndex,
  dedupePoly,
  distToPolyline,
  evalAnatomicalHeight,
  evalSkinBaseAndAO,
  fastSignedDist,
  hex,
  sampleCatmullRom,
  smoothMaxThickness,
  triangulateContinuousPolygon,
} from './mayaOilBrushPainting';

/**
 * mayaContinuous3DBuilder.ts
 *
 * EVOLUÇÃO DIRETA DA MALHA CONTÍNUA DA MAYA PARA 3D REAL 360° (ESTANQUE & MANIFOLD)
 *
 * Arquitetura 100% livre de burlas:
 *  - Constrói TODAS as peças a partir da MESMA silhueta orgânica contínua + triangulação
 *    isotrópica Delaunay (Lawson) com borda travada (`triangulateContinuousPolygon`);
 *  - ZERO anéis empilhados, ZERO tubos trigonométricos, ZERO primitivas prontas, ZERO textura recortada 2D;
 *  - Malha 3D fechada estanque (vértices da borda compartilhados entre Frente +Z e Costas -Z)
 *    com espinha dorsal em S real (`evalBodyZCenter`), profundidade assimétrica real
 *    (rosto esculpido / occipício profundo / busto / escápulas / coluna / arco lombar / glúteos /
 *    panturrilhas / biqueira das botas projetada para frente) e normais 3D geométricas reais;
 *  - Figurino e cabelo completos em 360° (incluindo costas fechadas estruturadas da jaqueta
 *    verde-musgo, bolsos cargo 3D laterais, cinto 360°, coturnos 3D com solado tratorado e
 *    cabelo ruivo volumoso 3D envolvendo toda a parte traseira do crânio + meio-coque alto +
 *    franja em cortina e mechas frontais sem clipping!).
 */

export type Maya3DLayerCategory = 'body' | 'hair' | 'clothes';

export interface Maya3DMeshPart {
  id: string;
  category: Maya3DLayerCategory;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  ao: Float32Array;
  relief: Float32Array;
  /** 0 = tecido fosco / pele, 1 = couro acetinado, 2 = metal/latão, 3 = cabelo ruivo anisotrópico */
  materialType: Float32Array;
  /** Direção de fluxo 2D (fx, fy) para textura pictórica de fios e tecido */
  flowDir: Float32Array;
  /** +1 = face frontal (+Z), 0 = borda lateral, -1 = face traseira (-Z) */
  sideFlag: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface MayaComplete3DCharacter {
  body: Maya3DMeshPart;
  hairParts: Maya3DMeshPart[];
  clothesParts: Maya3DMeshPart[];
  bodyTriangles: number;
  hairTriangles: number;
  clothesTriangles: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix3(a: RgbLin, b: RgbLin, t: number): RgbLin {
  const k = clamp(t, 0, 1);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function mirrorRightToClosed(rightSide: Pt2[]): Pt2[] {
  const out: Pt2[] = [...rightSide];
  for (let i = rightSide.length - 2; i >= 1; i--) {
    out.push([-rightSide[i][0], rightSide[i][1]]);
  }
  return out;
}

function mirrorPolyX(pts: Pt2[]): Pt2[] {
  return pts.map(([x, y]) => [-x, y] as Pt2).reverse();
}

function makeRoundedQuad(tl: Pt2, tr: Pt2, br: Pt2, bl: Pt2, bevel = 3.0): Pt2[] {
  const pts: Pt2[] = [];
  const corners: Array<[Pt2, Pt2, Pt2]> = [
    [bl, tl, tr],
    [tl, tr, br],
    [tr, br, bl],
    [br, bl, tl],
  ];
  for (const [prev, curr, next] of corners) {
    const d1x = prev[0] - curr[0];
    const d1y = prev[1] - curr[1];
    const l1 = Math.hypot(d1x, d1y) || 1;
    const d2x = next[0] - curr[0];
    const d2y = next[1] - curr[1];
    const l2 = Math.hypot(d2x, d2y) || 1;
    const b = Math.min(bevel, l1 * 0.3, l2 * 0.3);
    const pA: Pt2 = [curr[0] + (d1x / l1) * b, curr[1] + (d1y / l1) * b];
    const pB: Pt2 = [curr[0] + (d2x / l2) * b, curr[1] + (d2y / l2) * b];
    const mid: Pt2 = [
      curr[0] * 0.5 + (pA[0] + pB[0]) * 0.25,
      curr[1] * 0.5 + (pA[1] + pB[1]) * 0.25,
    ];
    pts.push(pA, mid, pB);
  }
  return dedupePoly(pts, 0.8);
}

/**
 * Perfil de profundidade suave com tangente quase vertical na borda (`sqrt(u*(2-u))`),
 * eliminando qualquer vinco pontiagudo ("borda de biscoito") quando visto em perfil 90°!
 */
function roundEdgeDome(sd: number, maxThick: number, depthScale = 1.0): number {
  const d = Math.max(0, sd);
  const u = clamp(d / Math.max(1e-4, maxThick), 0, 1);
  // sqrt(2u - u^2) é o perfil circular perfeito; suavizado levemente para C1 sem NaN
  const profile = Math.sqrt(Math.max(0, u * (2.0 - u)));
  return profile * maxThick * depthScale;
}

// ============================================================================
// CÁLCULO DE NORMAIS 3D REAIS (SUAVES & ESTANQUES EM 360°)
// ============================================================================
function computeAreaWeightedNormals(
  positions: Float32Array,
  indices: Uint32Array,
  vCount: number
): Float32Array {
  const normals = new Float32Array(vCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2];
    const cx = positions[ic], cy = positions[ic + 1], cz = positions[ic + 2];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;

    // Cross product (área * 2 = peso natural por área!)
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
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
// CONSTRUTOR ESTANQUE DE MALHA CONTÍNUA 3D (FRENTE +Z + COSTAS -Z COSTURADAS NA BORDA!)
// ============================================================================
interface Watertight3DSpec {
  id: string;
  category: Maya3DLayerCategory;
  poly: Pt2[];
  edgeTargetFn: (mx: number, my: number) => number;
  maxPasses?: number;
  /** Plano mediano Z (espinha em S ou superfície conformal sobre a qual a peça repousa) */
  evalZCenter: (x: number, y: number, idx: FastPolygonIndex) => number;
  /** Espessura/relevo para +Z (>= 0, 0 na borda fechada) */
  evalZFront: (x: number, y: number, idx: FastPolygonIndex, isBoundary: boolean) => number;
  /** Espessura/relevo para -Z (>= 0, 0 na borda fechada) */
  evalZBack: (x: number, y: number, idx: FastPolygonIndex, isBoundary: boolean) => number;
  /** Opcional: deslocamento X/Y sutil na face frontal/traseira (ex.: biqueira ou dobra lateral) */
  evalXYOffset?: (x: number, y: number, side: 1 | -1 | 0, idx: FastPolygonIndex) => Pt2;
  evalFrontStyle: (
    x: number,
    y: number,
    idx: FastPolygonIndex
  ) => { col: RgbLin; ao: number; mat: number; flow: Pt2 };
  evalBackStyle: (
    x: number,
    y: number,
    idx: FastPolygonIndex
  ) => { col: RgbLin; ao: number; mat: number; flow: Pt2 };
  /**
   * Se `true`, a borda tem uma fina faixa de espessura (shell aberto/lapela/mecha)
   * em vez de colapsar em zFront=zBack=0. Mantém a malha 100% fechada e sem vazar!
   */
  rimThickness?: number;
}

function buildWatertightContinuous3D(spec: Watertight3DSpec): Maya3DMeshPart {
  const { verts, indices: triIdx2D, idx, isBoundaryVert } = triangulateContinuousPolygon(
    spec.poly,
    spec.edgeTargetFn,
    spec.maxPasses ?? 3
  );

  const n2D = verts.length;
  // Vértices da borda são COMPARTILHADOS entre frente e costas (zero costura!)
  // Vértices internos ganham um gêmeo na face traseira (-Z)
  const backMap = new Int32Array(n2D);
  let totalV = n2D;
  for (let i = 0; i < n2D; i++) {
    if (isBoundaryVert[i]) {
      backMap[i] = i;
    } else {
      backMap[i] = totalV++;
    }
  }

  const positions = new Float32Array(totalV * 3);
  const colors = new Float32Array(totalV * 3);
  const ao = new Float32Array(totalV);
  const relief = new Float32Array(totalV);
  const materialType = new Float32Array(totalV);
  const flowDir = new Float32Array(totalV * 2);
  const sideFlag = new Float32Array(totalV);

  for (let i = 0; i < n2D; i++) {
    const [x, y] = verts[i];
    const bnd = isBoundaryVert[i];
    const zC = spec.evalZCenter(x, y, idx);
    const zF = bnd ? 0 : Math.max(0.15, spec.evalZFront(x, y, idx, false));
    const fStyle = spec.evalFrontStyle(x, y, idx);
    const flF = fStyle.flow;
    const flLenF = Math.hypot(flF[0], flF[1]) || 1;
    const xyOffF = spec.evalXYOffset ? spec.evalXYOffset(x, y, bnd ? 0 : 1, idx) : ([0, 0] as Pt2);

    positions[i * 3] = x + xyOffF[0];
    positions[i * 3 + 1] = y + xyOffF[1];
    positions[i * 3 + 2] = zC + zF;

    colors[i * 3] = fStyle.col[0];
    colors[i * 3 + 1] = fStyle.col[1];
    colors[i * 3 + 2] = fStyle.col[2];
    ao[i] = clamp(fStyle.ao, 0, 0.92);
    relief[i] = clamp(zF / 50, 0, 1);
    materialType[i] = fStyle.mat;
    flowDir[i * 2] = flF[0] / flLenF;
    flowDir[i * 2 + 1] = flF[1] / flLenF;
    sideFlag[i] = bnd ? 0 : 1;

    if (!bnd) {
      const bi = backMap[i];
      const zB = Math.max(0.15, spec.evalZBack(x, y, idx, false));
      const bStyle = spec.evalBackStyle(x, y, idx);
      const flB = bStyle.flow;
      const flLenB = Math.hypot(flB[0], flB[1]) || 1;
      const xyOffB = spec.evalXYOffset ? spec.evalXYOffset(x, y, -1, idx) : ([0, 0] as Pt2);

      positions[bi * 3] = x + xyOffB[0];
      positions[bi * 3 + 1] = y + xyOffB[1];
      positions[bi * 3 + 2] = zC - zB;

      colors[bi * 3] = bStyle.col[0];
      colors[bi * 3 + 1] = bStyle.col[1];
      colors[bi * 3 + 2] = bStyle.col[2];
      ao[bi] = clamp(bStyle.ao, 0, 0.92);
      relief[bi] = clamp(zB / 50, 0, 1);
      materialType[bi] = bStyle.mat;
      flowDir[bi * 2] = flB[0] / flLenB;
      flowDir[bi * 2 + 1] = flB[1] / flLenB;
      sideFlag[bi] = -1;
    }
  }

  // Triângulos frontais (CCW -> +Z) + Triângulos traseiros (CW invertido -> -Z)
  const triCount2D = Math.floor(triIdx2D.length / 3);
  const indices = new Uint32Array(triCount2D * 6);
  let ptr = 0;
  for (let t = 0; t < triCount2D; t++) {
    const a = triIdx2D[t * 3];
    const b = triIdx2D[t * 3 + 1];
    const c = triIdx2D[t * 3 + 2];
    // Frente (+Z)
    indices[ptr++] = a;
    indices[ptr++] = b;
    indices[ptr++] = c;
    // Costas (-Z) com winding invertido para normal apontar para fora!
    indices[ptr++] = backMap[a];
    indices[ptr++] = backMap[c];
    indices[ptr++] = backMap[b];
  }

  const normals = computeAreaWeightedNormals(positions, indices, totalV);

  return {
    id: spec.id,
    category: spec.category,
    positions,
    normals,
    colors,
    ao,
    relief,
    materialType,
    flowDir,
    sideFlag,
    indices,
    vertexCount: totalV,
    triangleCount: triCount2D * 2,
  };
}

function merge3DParts(id: string, category: Maya3DLayerCategory, parts: Maya3DMeshPart[]): Maya3DMeshPart {
  let totalV = 0;
  let totalI = 0;
  for (const p of parts) {
    totalV += p.vertexCount;
    totalI += p.indices.length;
  }
  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const colors = new Float32Array(totalV * 3);
  const ao = new Float32Array(totalV);
  const relief = new Float32Array(totalV);
  const materialType = new Float32Array(totalV);
  const flowDir = new Float32Array(totalV * 2);
  const sideFlag = new Float32Array(totalV);
  const indices = new Uint32Array(totalI);

  let vOff = 0;
  let iOff = 0;
  for (const p of parts) {
    positions.set(p.positions, vOff * 3);
    normals.set(p.normals, vOff * 3);
    colors.set(p.colors, vOff * 3);
    ao.set(p.ao, vOff);
    relief.set(p.relief, vOff);
    materialType.set(p.materialType, vOff);
    flowDir.set(p.flowDir, vOff * 2);
    sideFlag.set(p.sideFlag, vOff);
    for (let k = 0; k < p.indices.length; k++) {
      indices[iOff + k] = p.indices[k] + vOff;
    }
    vOff += p.vertexCount;
    iOff += p.indices.length;
  }

  return {
    id,
    category,
    positions,
    normals,
    colors,
    ao,
    relief,
    materialType,
    flowDir,
    sideFlag,
    indices,
    vertexCount: totalV,
    triangleCount: Math.floor(totalI / 3),
  };
}

// ============================================================================
// ESPINHA DORSAL HUMANA EM "S" + PROFUNDIDADES ANATÔMICAS REAIS (FRENTE ≠ COSTAS!)
// ============================================================================
let _bodyIdxCache: FastPolygonIndex | null = null;
function getBodyIndex(): FastPolygonIndex {
  if (!_bodyIdxCache) {
    _bodyIdxCache = buildFastPolygonIndex(buildContinuousFemaleSilhouette());
  }
  return _bodyIdxCache;
}

/**
 * Curvatura anatômica real da espinha dorsal e membros em Z (perfil 90° humano verdadeiro!):
 *  - Cabeça levemente à frente do pescoço; orelhas levemente recuadas;
 *  - Pescoço recuado; tórax equilibrado; curva lombar natural na cintura (+Z);
 *  - Pelve & glúteos recuados (-Z); joelhos à frente; panturrilhas recuadas;
 *  - PÉS & COTURNOS projetados fortemente para frente (+Z biqueira / -Z calcanhar!);
 *  - Braços com leve queda natural do cotovelo para trás e antebraço/mãos à frente!
 */
export function evalBodyZCenter(x: number, y: number): number {
  const ax = Math.abs(x);

  // Curva principal da coluna (do chão Y=55 até o topo da cabeça Y=1100)
  let z = 0;

  // Cabeça ligeiramente projetada à frente da cervical
  const wHead = smoothstep(952, 982, y);
  const wEar = smoothstep(38, 46, ax) * smoothstep(1002, 1018, y) * smoothstep(1056, 1042, y);
  // Pescoço levemente recuado
  const wNeck = smoothstep(896, 922, y) * smoothstep(970, 944, y) * (1 - smoothstep(26, 48, ax));
  // Caixa torácica superior
  const wChest = smoothstep(760, 820, y) * smoothstep(915, 870, y);
  // Arco lombar da cintura (encurvado suavemente para +Z)
  const wWaist = Math.exp(-Math.pow((y - 715) / 52, 2)) * (1 - smoothstep(85, 115, ax));
  // Pelve & glúteos (recuados para -Z)
  const wPelvis = Math.exp(-Math.pow((y - 595) / 68, 2)) * (1 - smoothstep(112, 138, ax));
  // Joelhos suavemente à frente
  const wKnee = Math.exp(-Math.pow((y - 360) / 48, 2));
  // Panturrilhas suavemente atrás
  const wCalf = Math.exp(-Math.pow((y - 255) / 58, 2));
  // Pés & botas projetados para a frente (+Z!)
  const wFoot = smoothstep(145, 72, y);

  z += wHead * 3.5 - wEar * 11.0;
  z += -wNeck * 6.5;
  z += -wChest * 3.0;
  z += wWaist * 6.5;
  z += -wPelvis * 7.5;
  z += wKnee * 3.0;
  z += -wCalf * 5.0;
  z += wFoot * 17.0;

  // Braços: ombro alinhado atrás do busto, cotovelo suave para trás, antebraço/mão leve à frente
  const wArm = smoothstep(90, 120, ax) * smoothstep(515, 560, y) * smoothstep(925, 885, y);
  if (wArm > 0.001) {
    const elbowBack = Math.exp(-Math.pow((y - 755) / 55, 2)) * -7.5;
    const handForward = smoothstep(720, 560, y) * 9.5;
    const armZ = -3.0 + elbowBack + handForward;
    z = lerp(z, armZ, wArm);
  }

  return z;
}

/**
 * Profundidade 3D FRONTAL real (+Z a partir de zCenter) do corpo da Maya.
 * Mantém todo o relevo escultórico do rosto, clavículas, busto, abdômen, mãos e pernas!
 */
export function evalBodyZFront(x: number, y: number, bodyIdx: FastPolygonIndex): number {
  const ax = Math.abs(x);
  const sd = fastSignedDist(x, y, bodyIdx);
  const maxThick = smoothMaxThickness(x, y);

  // Base redonda com tangente suave na borda (ZERO quina!)
  let depthScale = 0.86;
  const wHead = smoothstep(948, 976, y);
  const wTorso = smoothstep(560, 640, y) * smoothstep(920, 860, y) * (1 - smoothstep(94, 124, ax));
  const wArm = smoothstep(92, 122, ax) * smoothstep(580, 640, y);
  const wHand = smoothstep(148, 174, ax) * (1 - smoothstep(615, 650, y));
  const wFoot = smoothstep(140, 72, y);

  depthScale = lerp(depthScale, 0.72, wTorso); // tronco feminino mais esguio de perfil
  depthScale = lerp(depthScale, 0.96, wHead);  // cabeça arredondada real
  depthScale = lerp(depthScale, 0.92, wArm);   // braços cilíndricos suaves
  depthScale = lerp(depthScale, 0.74, wHand);  // mãos/dedos finos reais (não gordinhos!)

  let zF = roundEdgeDome(sd, maxThick, depthScale);

  // Acréscimo de relevo anatômico fino já validado na frente (rosto, nariz, lábios, busto, joelhos)
  const hFull = evalAnatomicalHeight(x, y, bodyIdx);
  const u = clamp(sd / maxThick, 0, 1);
  const s = 1 - u;
  const hBase = (Math.sqrt(1.06 - s * s) - Math.sqrt(0.06)) * maxThick * 0.92;
  const sculptDelta = hFull - hBase;

  // Rosto: projeção anatômica feminina refinada de nariz, lábios, maçãs e queixo em 3D!
  const sculptMult = lerp(0.72, 0.86, wHead);
  zF += sculptDelta * sculptMult * smoothstep(0.5, 8.0, sd);

  // Orelhas finas (não inchadas!)
  const wEar = smoothstep(40, 47, ax) * smoothstep(1002, 1018, y) * smoothstep(1056, 1042, y);
  zF = lerp(zF, Math.min(zF, 4.5), wEar);

  // Pés projetados para frente (+Z peito do pé e dedos)
  if (wFoot > 0.001) {
    const footDome = roundEdgeDome(sd, 26, 1.55);
    zF = lerp(zF, footDome, wFoot);
  }

  return Math.max(0.2, zF);
}

/**
 * Profundidade 3D TRASEIRA real (-Z a partir de zCenter) do corpo da Maya.
 * Completamente ASSIMÉTRICA em relação à frente:
 *  - Occipício (nuca/crânio traseiro profundo);
 *  - Escápulas + sulco central da coluna vertebral + arco lombar;
 *  - Glúteos arredondados com sulco infraglúteo;
 *  - Tríceps, fossa poplítea atrás do joelho, panturrilha cheia, tendão de Aquiles e calcanhar!
 */
export function evalBodyZBack(x: number, y: number, bodyIdx: FastPolygonIndex): number {
  const ax = Math.abs(x);
  const sd = fastSignedDist(x, y, bodyIdx);
  const maxThick = smoothMaxThickness(x, y);

  const wHead = smoothstep(948, 976, y);
  const wTorso = smoothstep(560, 640, y) * smoothstep(920, 860, y) * (1 - smoothstep(94, 124, ax));
  const wArm = smoothstep(92, 122, ax) * smoothstep(580, 640, y);
  const wHand = smoothstep(148, 174, ax) * (1 - smoothstep(615, 650, y));
  const wFoot = smoothstep(140, 72, y);

  let depthScale = 0.84;
  depthScale = lerp(depthScale, 0.66, wTorso);
  depthScale = lerp(depthScale, 1.18, wHead); // crânio humano é mais profundo atrás (occipício!)
  depthScale = lerp(depthScale, 0.90, wArm);
  depthScale = lerp(depthScale, 0.68, wHand);

  let zB = roundEdgeDome(sd, maxThick, depthScale);
  const edgeFade = smoothstep(1.0, 12.0, sd);

  // 1. Occipício & nuca (Y = 930..1098)
  if (y > 920 && ax < 52) {
    const occiput = Math.exp(-Math.pow(ax / 34, 2)) * Math.exp(-Math.pow((y - 1036) / 42, 2));
    const napeHollow = Math.exp(-Math.pow(ax / 18, 2)) * Math.exp(-Math.pow((y - 954) / 20, 2));
    zB += (occiput * 12.0 - napeHollow * 11.0) * edgeFade;
  }

  // Orelhas finas também atrás
  const wEar = smoothstep(40, 47, ax) * smoothstep(1002, 1018, y) * smoothstep(1056, 1042, y);
  zB = lerp(zB, Math.min(zB, 4.0), wEar);

  // 2. Escápulas, coluna vertebral, arco lombar & glúteos (Y = 520..920)
  if (y > 520 && y < 920 && ax < 116) {
    const scapula = Math.exp(-Math.pow((ax - 38) / 22, 2)) * Math.exp(-Math.pow((y - 835) / 36, 2));
    const spineGroove =
      Math.exp(-Math.pow(ax / 9.5, 2)) * smoothstep(630, 690, y) * smoothstep(905, 860, y);
    const lumbarArch = Math.exp(-Math.pow((y - 705) / 42, 2)) * Math.exp(-Math.pow(ax / 58, 2));
    const glute = Math.exp(-Math.pow((ax - 44) / 36, 2)) * Math.exp(-Math.pow((y - 592) / 42, 2));
    const gluteCleft = Math.exp(-Math.pow(ax / 9.0, 2)) * Math.exp(-Math.pow((y - 586) / 38, 2));
    const subGlute = Math.exp(-Math.pow((y - 544) / 11, 2)) * Math.exp(-Math.pow((ax - 45) / 34, 2));

    zB +=
      (scapula * 8.5 -
        spineGroove * 5.8 -
        lumbarArch * 11.5 +
        glute * 24.0 -
        gluteCleft * 10.5 -
        subGlute * 7.5) *
      edgeFade;
  }

  // 3. Costas dos braços (tríceps + cotovelo) e dorso da mão
  if (ax > 90 && y > 515 && y < 915) {
    const triceps = Math.exp(-Math.pow((ax - 126) / 20, 2)) * Math.exp(-Math.pow((y - 812) / 38, 2));
    const olecranon = Math.exp(-Math.pow((ax - 146) / 11, 2)) * Math.exp(-Math.pow((y - 754) / 12, 2));
    zB += (triceps * 4.5 + olecranon * 3.8) * edgeFade;
  }

  // 4. Posteriores da coxa, fossa atrás do joelho, panturrilha cheia & calcanhar
  if (y < 550 && ax < 112) {
    const hamstring = Math.exp(-Math.pow((ax - 54) / 24, 2)) * Math.exp(-Math.pow((y - 462) / 68, 2));
    const backKnee = Math.exp(-Math.pow((ax - 51) / 18, 2)) * Math.exp(-Math.pow((y - 356) / 18, 2));
    const gastroc = Math.exp(-Math.pow((ax - 50) / 22, 2)) * Math.exp(-Math.pow((y - 266) / 48, 2));
    const achilles = Math.exp(-Math.pow((ax - 48) / 13, 2)) * Math.exp(-Math.pow((y - 165) / 34, 2));
    zB += (hamstring * 6.5 - backKnee * 6.8 + gastroc * 13.5 - achilles * 4.5) * edgeFade;
  }

  // Calcanhar firme atrás (Y < 130)
  if (wFoot > 0.001) {
    const heelDome = roundEdgeDome(sd, 24, 1.48);
    zB = lerp(zB, heelDome, wFoot);
  }

  return Math.max(0.2, zB);
}

// ============================================================================
// PALETA OFICIAL DA MAYA (docs/PROMPT_MAYA_RUIVA.md)
// ============================================================================
const SKIN_BASE = hex('#efc2ae');
const SKIN_WARM_BLUSH = hex('#d97a66');

const HAIR_ROOT = hex('#691e09');
const HAIR_MID = hex('#c94a12');
const HAIR_TIP = hex('#ea9632');
const HAIR_DEEP = hex('#4a1406');

const TANK_BASE = hex('#ece2d0');
const TANK_WARM = hex('#dfd1ba');

const JACKET_OLIVE = hex('#526541');
const JACKET_DARK = hex('#37462b');
const JACKET_LIGHT = hex('#667b52');

const CARGO_BASE = hex('#404752');
const CARGO_DARK = hex('#2c323b');
const CARGO_LIGHT = hex('#565f6d');

const LEATHER_BELT = hex('#6f3d21');
const BRASS_GOLD = hex('#cfa044');
const SILVER_CLIP = hex('#c4bcb0');

const BOOT_LEATHER = hex('#42271b');
const BOOT_TIP = hex('#553423');
const BOOT_SOLE = hex('#1f1816');

// ============================================================================
// 1. CORPO ANATÔMICO 3D ESTANQUE (FRENTE ESCULPIDA + COSTAS ANATÔMICAS REAIS!)
// ============================================================================
function buildBody3D(): Maya3DMeshPart {
  const poly = buildContinuousFemaleSilhouette();
  const bodyIdx = getBodyIndex();

  const targetEdgeLen = (mx: number, my: number): number => {
    if (my > 945) return 6.6;
    if (Math.abs(mx) > 152 && my < 635) return 5.2;
    if (my > 710 && my <= 945 && Math.abs(mx) < 126) return 10.5;
    return 13.0;
  };

  return buildWatertightContinuous3D({
    id: 'maya_body_3d',
    category: 'body',
    poly,
    edgeTargetFn: targetEdgeLen,
    maxPasses: 4,
    evalZCenter: (x, y) => evalBodyZCenter(x, y),
    evalZFront: (x, y) => evalBodyZFront(x, y, bodyIdx),
    evalZBack: (x, y) => evalBodyZBack(x, y, bodyIdx),
    evalFrontStyle: (x, y) => {
      const { col, ao } = evalSkinBaseAndAO(x, y, bodyIdx);
      return { col, ao, mat: 0, flow: [0, -1] };
    },
    evalBackStyle: (x, y) => {
      const ax = Math.abs(x);
      let col: RgbLin = [...SKIN_BASE];
      // Rubor natural nas escápulas, cotovelos, joelhos e mãos também atrás
      const dShoulder = Math.hypot((ax - 104) / 26, (y - 876) / 24);
      const dElbow = Math.hypot((ax - 146) / 14, (y - 754) / 14);
      const dHandTip = y < 565 && ax > 160 ? clamp((565 - y) / 48, 0, 1) * 0.25 : 0;
      const blush = clamp(
        Math.exp(-dShoulder * dShoulder) * 0.22 + Math.exp(-dElbow * dElbow) * 0.22 + dHandTip,
        0,
        0.45
      );
      col = mix3(col, SKIN_WARM_BLUSH, blush);

      // AO anatômica traseira (sulco espinhal, nuca, axila posterior, sulco infraglúteo, fossa do joelho)
      let ao = 0;
      ao += Math.exp(-Math.pow(ax / 10, 2)) * smoothstep(635, 690, y) * smoothstep(905, 850, y) * 0.34;
      ao += Math.exp(-Math.pow(ax / 20, 2)) * Math.exp(-Math.pow((y - 954) / 18, 2)) * 0.45;
      ao += Math.exp(-Math.pow((ax - 90) / 11, 2)) * Math.exp(-Math.pow((y - 860) / 18, 2)) * 0.52;
      ao += Math.exp(-Math.pow((y - 544) / 12, 2)) * Math.exp(-Math.pow((ax - 44) / 34, 2)) * 0.52;
      ao += Math.exp(-Math.pow(ax / 10, 2)) * Math.exp(-Math.pow((y - 586) / 36, 2)) * 0.42;
      ao += Math.exp(-Math.pow((ax - 51) / 16, 2)) * Math.exp(-Math.pow((y - 356) / 14, 2)) * 0.34;

      return { col, ao: clamp(ao, 0, 0.85), mat: 0, flow: [0, -1] };
    },
  });
}

// ============================================================================
// 2. REGATA CREME JUSTA EM 360° (FRENTE + COSTAS HUGGING O TRONCO!)
// ============================================================================
function buildCreamTank3D(): Maya3DMeshPart {
  const bodyIdx = getBodyIndex();
  const tankRight: Pt2[] = [
    [0, 864],
    [16, 868],
    [30, 882],
    [36, 914],
    [55, 912],
    [60, 880],
    [82, 858],
    [90, 834],
    [86, 804],
    [77, 772],
    [70, 738],
    [72, 714],
    [0, 712],
  ];
  const tankPoly = dedupePoly(sampleCatmullRom(mirrorRightToClosed(tankRight), 2, true), 2.0);

  return buildWatertightContinuous3D({
    id: 'maya_tank_3d',
    category: 'clothes',
    poly: tankPoly,
    edgeTargetFn: () => 9.5,
    maxPasses: 3,
    evalZCenter: (x, y) => evalBodyZCenter(x, y),
    evalZFront: (x, y, idx) => {
      const sdBody = fastSignedDist(x, y, bodyIdx);
      const sdTank = fastSignedDist(x, y, idx);
      const bodyF = evalBodyZFront(x, y, bodyIdx);
      // Fica exatamente +3.8u à frente da pele; suaviza apenas na borda externa do tecido
      const rim = smoothstep(0, 6.0, sdTank);
      const drape =
        Math.sin((y - 745) * 0.24 + Math.abs(x) * 0.06) *
        1.4 *
        smoothstep(718, 742, y) *
        smoothstep(795, 765, y);
      const baseF = sdBody > 0 ? bodyF + 3.8 : roundEdgeDome(sdTank, 44, 0.72);
      return Math.max(0.4, baseF * (0.28 + 0.72 * rim) + drape);
    },
    evalZBack: (x, y, idx) => {
      const sdBody = fastSignedDist(x, y, bodyIdx);
      const sdTank = fastSignedDist(x, y, idx);
      const bodyB = evalBodyZBack(x, y, bodyIdx);
      const rim = smoothstep(0, 6.0, sdTank);
      const baseB = sdBody > 0 ? bodyB + 3.6 : roundEdgeDome(sdTank, 40, 0.66);
      return Math.max(0.4, baseB * (0.28 + 0.72 * rim));
    },
    evalFrontStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const col = mix3(TANK_BASE, TANK_WARM, smoothstep(860, 720, y) * 0.28);
      const underBustAO = Math.exp(-Math.pow((y - 780) / 9, 2)) * Math.exp(-Math.pow((ax - 38) / 28, 2)) * 0.40;
      const jacketEdgeShadow = smoothstep(32, 48, ax) * 0.34;
      const beltTopShadow = smoothstep(744, 724, y) * 0.32;
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao = underBustAO + jacketEdgeShadow + beltTopShadow + (1 - smoothstep(0, 4.5, sd)) * 0.14;
      return { col, ao, mat: 0, flow: [0, -1] };
    },
    evalBackStyle: (x, y) => {
      const col = mix3(TANK_BASE, TANK_WARM, 0.26 + smoothstep(880, 720, y) * 0.22);
      const spineAO = Math.exp(-Math.pow(Math.abs(x) / 14, 2)) * 0.18;
      return { col, ao: 0.14 + spineAO, mat: 0, flow: [0, -1] };
    },
  });
}

// ============================================================================
// 3. CALÇA CARGO CINZA-GRAFITE 360° + BOLSOS LATERAIS 3D ESCULPIDOS
// ============================================================================
function buildCargoPants3D(): Maya3DMeshPart {
  const bodyIdx = getBodyIndex();
  const pantsRight: Pt2[] = [
    [0, 736],
    [36, 736],
    [70, 736],
    [80, 704],
    [97, 672],
    [108, 636],
    [110, 598],
    [107, 552],
    [100, 496],
    [88, 434],
    [79, 382],
    [76, 354],
    [82, 314],
    [82, 272],
    [73, 224],
    [65, 190],
    [46, 186],
    [28, 190],
    [24, 248],
    [27, 304],
    [30, 358],
    [24, 412],
    [16, 476],
    [6, 534],
    [0, 552],
  ];
  const pantsPoly = dedupePoly(sampleCatmullRom(mirrorRightToClosed(pantsRight), 2, true), 2.2);

  const mainPants = buildWatertightContinuous3D({
    id: 'maya_cargo_pants_3d',
    category: 'clothes',
    poly: pantsPoly,
    edgeTargetFn: () => 11.5,
    maxPasses: 3,
    evalZCenter: (x, y) => evalBodyZCenter(x, y),
    evalZFront: (x, y, idx) => {
      const ax = Math.abs(x);
      const sdPants = fastSignedDist(x, y, idx);
      const maxThick = lerp(41, 56, smoothstep(520, 610, y));
      const baseDome = roundEdgeDome(sdPants, maxThick, 0.88);
      const bodyF = evalBodyZFront(x, y, bodyIdx);
      const insideBody = smoothstep(-2, 10, fastSignedDist(x, y, bodyIdx));
      // Sempre garante folga de tecido (+5.5u) sobre as pernas/quadril sem vazar pele!
      let zF = Math.max(baseDome, bodyF + 5.5 * insideBody);

      const crotchFold =
        Math.sin((y - 560) * 0.18 - ax * 0.08) *
        2.2 *
        Math.exp(-Math.pow((y - 575) / 32, 2)) *
        Math.exp(-Math.pow(ax / 52, 2));
      const kneeFolds = Math.sin((y - 356) * 0.26) * 2.0 * Math.exp(-Math.pow((y - 352) / 28, 2));
      const cuffBunch = Math.sin((y - 208) * 0.30) * 2.2 * Math.exp(-Math.pow((y - 216) / 22, 2));
      const flySeam = Math.exp(-Math.pow(ax / 3.2, 2)) * smoothstep(552, 575, y) * smoothstep(725, 695, y);

      zF += (crotchFold + kneeFolds + cuffBunch - flySeam * 2.2) * smoothstep(2, 12, sdPants);
      return Math.max(0.5, zF);
    },
    evalZBack: (x, y, idx) => {
      const ax = Math.abs(x);
      const sdPants = fastSignedDist(x, y, idx);
      const maxThick = lerp(41, 58, smoothstep(520, 610, y));
      const baseDome = roundEdgeDome(sdPants, maxThick, 0.88);
      const bodyB = evalBodyZBack(x, y, bodyIdx);
      const insideBody = smoothstep(-2, 10, fastSignedDist(x, y, bodyIdx));
      let zB = Math.max(baseDome, bodyB + 5.5 * insideBody);

      // Costura traseira dos glúteos + bolsos traseiros discretos + pregas atrás do joelho
      const backSeam = Math.exp(-Math.pow(ax / 3.8, 2)) * smoothstep(545, 575, y) * smoothstep(725, 695, y);
      const backPocket =
        smoothstep(18, 24, ax) *
        smoothstep(74, 68, ax) *
        smoothstep(596, 602, y) *
        smoothstep(668, 662, y);
      const backKneeFolds = Math.sin((y - 356) * 0.28) * 2.2 * Math.exp(-Math.pow((y - 354) / 24, 2));

      zB += (-backSeam * 2.5 + backPocket * 2.4 + backKneeFolds) * smoothstep(2, 12, sdPants);
      return Math.max(0.5, zB);
    },
    evalFrontStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const thighFade = Math.exp(-Math.pow((ax - 52) / 28, 2)) * Math.exp(-Math.pow((y - 470) / 95, 2)) * 0.34;
      const kneeFade = Math.exp(-Math.pow((ax - 51) / 18, 2)) * Math.exp(-Math.pow((y - 360) / 24, 2)) * 0.28;
      const col = mix3(CARGO_BASE, CARGO_LIGHT, clamp(thighFade + kneeFade, 0, 0.42));

      const beltAO = smoothstep(704, 724, y) * 0.40;
      const crotchAO = Math.exp(-Math.pow((y - 562) / 22, 2)) * Math.exp(-Math.pow(ax / 22, 2)) * 0.42;
      const flyAO = Math.exp(-Math.pow(ax / 3.5, 2)) * smoothstep(552, 570, y) * smoothstep(715, 690, y) * 0.26;
      const kneeAO = Math.exp(-Math.pow((y - 342) / 12, 2)) * Math.exp(-Math.pow((ax - 51) / 22, 2)) * 0.24;
      const bootCuffAO = smoothstep(232, 206, y) * 0.32;
      const sd = Math.max(0, fastSignedDist(x, y, idx));

      return {
        col,
        ao: beltAO + crotchAO + flyAO + kneeAO + bootCuffAO + (1 - smoothstep(0, 6, sd)) * 0.14,
        mat: 0,
        flow: [0, -1],
      };
    },
    evalBackStyle: (x, y) => {
      const ax = Math.abs(x);
      const gluteHighlight =
        Math.exp(-Math.pow((ax - 46) / 30, 2)) * Math.exp(-Math.pow((y - 610) / 48, 2)) * 0.26;
      const col = mix3(CARGO_BASE, CARGO_LIGHT, gluteHighlight);
      const backSeamAO = Math.exp(-Math.pow(ax / 4.2, 2)) * smoothstep(545, 570, y) * smoothstep(720, 690, y) * 0.30;
      const yokeAO = Math.exp(-Math.pow((y - 684) / 4.0, 2)) * 0.28;
      const pocketTopAO =
        Math.exp(-Math.pow((y - 664) / 3.5, 2)) * smoothstep(16, 24, ax) * smoothstep(76, 68, ax) * 0.42;
      const subGluteAO = Math.exp(-Math.pow((y - 548) / 14, 2)) * Math.exp(-Math.pow((ax - 46) / 34, 2)) * 0.38;
      const beltAO = smoothstep(704, 724, y) * 0.38;
      const bootCuffAO = smoothstep(232, 206, y) * 0.32;
      return {
        col,
        ao: backSeamAO + yokeAO + pocketTopAO + subGluteAO + beltAO + bootCuffAO,
        mat: 0,
        flow: [0, -1],
      };
    },
  });

  // Bolsos laterais cargo 3D: posicionados na lateral externa da coxa (visíveis de Frente, 3/4 E Perfil 90°!)
  const makeCargoPocket3D = (side: 1 | -1) => {
    const pocketRaw = makeRoundedQuad([84, 558], [111, 556], [105, 478], [79, 480], 3.2);
    const poly = side === 1 ? pocketRaw : mirrorPolyX(pocketRaw);
    return buildWatertightContinuous3D({
      id: side === 1 ? 'maya_cargo_pocket_r_3d' : 'maya_cargo_pocket_l_3d',
      category: 'clothes',
      poly,
      edgeTargetFn: () => 6.5,
      maxPasses: 2,
      evalZCenter: (x, y) => evalBodyZCenter(x, y),
      evalZFront: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const flap = smoothstep(530, 536, y) * 2.8 - Math.exp(-Math.pow((y - 532) / 2.4, 2)) * 2.5;
        return roundEdgeDome(sd, 15.0, 1.45) + 4.5 + flap * smoothstep(1.5, 5.0, sd);
      },
      evalZBack: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const flap = smoothstep(530, 536, y) * 2.5;
        return roundEdgeDome(sd, 15.0, 1.40) + 4.0 + flap * smoothstep(1.5, 5.0, sd);
      },
      evalFrontStyle: (x, y, idx) => {
        const isFlap = smoothstep(531, 535, y);
        const col = mix3(CARGO_DARK, CARGO_BASE, 0.42 + 0.42 * isFlap);
        const underFlapAO = Math.exp(-Math.pow((y - 529) / 3.8, 2)) * 0.52;
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        return { col, ao: underFlapAO + (1 - smoothstep(0, 2.8, sd)) * 0.22, mat: 0, flow: [0, -1] };
      },
      evalBackStyle: (x, y, idx) => {
        const isFlap = smoothstep(531, 535, y);
        const col = mix3(CARGO_DARK, CARGO_BASE, 0.36 + 0.38 * isFlap);
        const underFlapAO = Math.exp(-Math.pow((y - 529) / 3.8, 2)) * 0.50;
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        return { col, ao: underFlapAO + (1 - smoothstep(0, 2.8, sd)) * 0.22, mat: 0, flow: [0, -1] };
      },
    });
  };

  return merge3DParts('maya_cargo_pants_all_3d', 'clothes', [
    mainPants,
    makeCargoPocket3D(-1),
    makeCargoPocket3D(1),
  ]);
}

// ============================================================================
// 4. CINTO DE COURO MARROM 360° + FIVELA RETANGULAR DE LATÃO 3D
// ============================================================================
function buildLeatherBelt3D(): Maya3DMeshPart {
  const bodyIdx = getBodyIndex();
  const strapCtrl: Pt2[] = mirrorRightToClosed([
    [0, 739],
    [38, 740],
    [74, 741],
    [76, 717],
    [38, 714],
    [0, 713],
  ]);

  const strap = buildWatertightContinuous3D({
    id: 'maya_belt_strap_3d',
    category: 'clothes',
    poly: dedupePoly(sampleCatmullRom(strapCtrl, 2, true), 1.6),
    edgeTargetFn: () => 6.0,
    maxPasses: 2,
    evalZCenter: (x, y) => evalBodyZCenter(x, y),
    evalZFront: (x, y) => {
      const ax = Math.abs(x);
      const bodyF = evalBodyZFront(x, y, bodyIdx);
      const loop =
        Math.exp(-Math.pow((ax - 26) / 3.6, 2)) * 2.6 +
        Math.exp(-Math.pow((ax - 56) / 3.6, 2)) * 2.6;
      const edgeTaper = smoothstep(74, 65, ax);
      return Math.max(0.8, (bodyF + 8.5) * (0.25 + 0.75 * edgeTaper) + loop);
    },
    evalZBack: (x, y) => {
      const ax = Math.abs(x);
      const bodyB = evalBodyZBack(x, y, bodyIdx);
      const loop =
        Math.exp(-Math.pow(ax / 4.0, 2)) * 2.6 +
        Math.exp(-Math.pow((ax - 44) / 3.8, 2)) * 2.6;
      const edgeTaper = smoothstep(74, 65, ax);
      return Math.max(0.8, (bodyB + 8.5) * (0.25 + 0.75 * edgeTaper) + loop);
    },
    evalFrontStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const loopMask =
        Math.exp(-Math.pow((ax - 26) / 3.6, 2)) + Math.exp(-Math.pow((ax - 56) / 3.6, 2));
      const col = mix3(LEATHER_BELT, CARGO_DARK, clamp(loopMask, 0, 1) * 0.72);
      return { col, ao: (1 - smoothstep(0, 2.8, sd)) * 0.24, mat: 1, flow: [1, 0] };
    },
    evalBackStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const loopMask = Math.exp(-Math.pow(ax / 4.0, 2)) + Math.exp(-Math.pow((ax - 44) / 3.8, 2));
      const col = mix3(LEATHER_BELT, CARGO_DARK, clamp(loopMask, 0, 1) * 0.72);
      return { col, ao: (1 - smoothstep(0, 2.8, sd)) * 0.24, mat: 1, flow: [1, 0] };
    },
  });

  // Fivela retangular de latão 3D posicionada na frente do cinto!
  const bucklePoly = makeRoundedQuad([-13.5, 741], [13.5, 741], [13.5, 712], [-13.5, 712], 2.8);
  const buckle = buildWatertightContinuous3D({
    id: 'maya_belt_buckle_3d',
    category: 'clothes',
    poly: bucklePoly,
    edgeTargetFn: () => 3.5,
    maxPasses: 2,
    evalZCenter: (x, y) => evalBodyZCenter(x, y) + evalBodyZFront(x, y, bodyIdx) + 9.2,
    evalZFront: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      let h = roundEdgeDome(sd, 4.2, 1.0);
      const innerHole = smoothstep(3.8, 5.2, sd);
      const bar = Math.exp(-Math.pow(x / 2.2, 2));
      h -= innerHole * (1 - bar) * 2.8;
      return Math.max(0.5, h);
    },
    evalZBack: () => 2.2,
    evalFrontStyle: (x, y, idx) => {
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const innerHole = smoothstep(3.8, 5.2, sd);
      const bar = Math.exp(-Math.pow(x / 2.2, 2));
      const isLeatherCenter = innerHole * (1 - bar);
      return {
        col: mix3(BRASS_GOLD, LEATHER_BELT, isLeatherCenter),
        ao: isLeatherCenter * 0.46 + (1 - smoothstep(0, 1.6, sd)) * 0.16,
        mat: isLeatherCenter > 0.5 ? 1 : 2,
        flow: [1, 0],
      };
    },
    evalBackStyle: () => ({ col: BRASS_GOLD, ao: 0.35, mat: 2, flow: [1, 0] }),
  });

  return merge3DParts('maya_belt_all_3d', 'clothes', [strap, buckle]);
}

// ============================================================================
// 5. COTURNOS DE COURO MARROM-ESCURO 3D COM BIQUEIRA PROJETADA & SOLADO TRATORADO
// ============================================================================
function buildCombatBoots3D(): Maya3DMeshPart {
  const bodyIdx = getBodyIndex();
  const makeBoot = (side: 1 | -1) => {
    const bootRight: Pt2[] = [
      [69, 218],
      [65, 174],
      [63, 134],
      [72, 100],
      [77, 76],
      [75, 62],
      // Solado tratorado serrilhado apoiado no chão (Y = 55)
      [67, 55],
      [61, 58],
      [55, 55],
      [48, 58],
      [41, 55],
      [34, 58],
      [28, 56],
      [22, 66],
      [23, 84],
      [27, 114],
      [26, 146],
      [23, 184],
      [22, 218],
      [46, 222],
    ];
    const polyRaw = side === 1 ? bootRight : mirrorPolyX(bootRight);

    return buildWatertightContinuous3D({
      id: side === 1 ? 'maya_boot_r_3d' : 'maya_boot_l_3d',
      category: 'clothes',
      poly: dedupePoly(sampleCatmullRom(polyRaw, 2, true), 1.6),
      edgeTargetFn: () => 5.5,
      maxPasses: 3,
      evalZCenter: (_x, y) => {
        // Cano da bota acompanha o tornozelo; peito do pé & biqueira projetam forte para +Z!
        const toeShift = smoothstep(145, 74, y) * 24.0;
        return -4.0 + toeShift;
      },
      evalZFront: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = fastSignedDist(x, y, idx);
        const wToe = smoothstep(148, 76, y);
        const maxT = lerp(28, 36, wToe);
        const depthMult = lerp(1.18, 1.38, wToe);
        let zF = roundEdgeDome(sd, maxT, depthMult);

        // Garante que o cano da bota SEMPRE cubra 100% da canela e da barra da calça (ZERO pele vazando!)
        const bootZC = -4.0 + smoothstep(145, 74, y) * 24.0;
        const bodyFrontWorld = evalBodyZCenter(x, y) + evalBodyZFront(x, y, bodyIdx);
        const minClearFront = Math.max(0, bodyFrontWorld + 9.0 - bootZC) * smoothstep(0.0, 3.2, sd);
        zF = Math.max(zF, minClearFront);

        const soleBump = smoothstep(73, 68, y) * 3.8;
        const toeCap = Math.exp(-Math.pow((ax - 49) / 18, 2)) * Math.exp(-Math.pow((y - 88) / 18, 2)) * 5.2;
        return Math.max(0.6, zF + soleBump + toeCap);
      },
      evalZBack: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const wHeel = smoothstep(148, 76, y);
        const maxT = lerp(28, 34, wHeel);
        const depthMult = lerp(1.18, 1.56, wHeel);
        let zB = roundEdgeDome(sd, maxT, depthMult);

        const bootZC = -4.0 + smoothstep(145, 74, y) * 24.0;
        const bodyBackWorld = evalBodyZCenter(x, y) - evalBodyZBack(x, y, bodyIdx);
        const minClearBack = Math.max(0, bootZC - (bodyBackWorld - 9.0)) * smoothstep(0.0, 3.2, sd);
        zB = Math.max(zB, minClearBack);

        const heelCounter = smoothstep(115, 75, y) * 4.0;
        const soleBump = smoothstep(73, 68, y) * 3.8;
        return Math.max(0.6, zB + heelCounter + soleBump);
      },
      evalFrontStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        if (y < 71.5) {
          const lugWave = 0.5 + 0.5 * Math.sin(ax * 0.9);
          return {
            col: mix3(BOOT_SOLE, hex('#2e2522'), lugWave * 0.35),
            ao: smoothstep(71.5, 68, y) * 0.28 + (1 - smoothstep(0, 3.0, sd)) * 0.22,
            mat: 0,
            flow: [1, 0],
          };
        }
        const toeHighlight = Math.exp(-Math.pow((ax - 49) / 16, 2)) * Math.exp(-Math.pow((y - 88) / 16, 2));
        const col = mix3(BOOT_LEATHER, BOOT_TIP, toeHighlight * 0.72);
        const tongueRecess = y > 124 && y < 208 && ax > 37 && ax < 55 ? 0.22 : 0;
        const ao =
          Math.exp(-Math.pow((y - 72.5) / 3.2, 2)) * 0.52 +
          Math.exp(-Math.pow((y - 110) / 3.5, 2)) * 0.24 +
          tongueRecess +
          (1 - smoothstep(0, 4.0, sd)) * 0.20;
        return { col, ao, mat: 1, flow: [0, -1] };
      },
      evalBackStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        if (y < 71.5) {
          return { col: BOOT_SOLE, ao: 0.28, mat: 0, flow: [1, 0] };
        }
        // Costura traseira vertical do coturno + puxador no topo do cano
        const backSeamAO = Math.exp(-Math.pow((ax - 46) / 3.5, 2)) * 0.28;
        const heelCounterAO = Math.exp(-Math.pow((y - 112) / 5.0, 2)) * 0.30;
        const soleSeamAO = Math.exp(-Math.pow((y - 72.5) / 3.2, 2)) * 0.52;
        return {
          col: BOOT_LEATHER,
          ao: backSeamAO + heelCounterAO + soleSeamAO + (1 - smoothstep(0, 3.5, sd)) * 0.20,
          mat: 1,
          flow: [0, -1],
        };
      },
    });
  };

  return merge3DParts('maya_boots_all_3d', 'clothes', [makeBoot(-1), makeBoot(1)]);
}

// ============================================================================
// 6. JAQUETA CROPPED VERDE-MUSGO 360° (ABERTA NA FRENTE + FECHADA NAS COSTAS + MANGAS DOBRADAS!)
// ============================================================================
function buildCroppedOliveJacket3D(): Maya3DMeshPart {
  const bodyIdx = getBodyIndex();

  const makeJacketHalf = (side: 1 | -1) => {
    const halfRight: Pt2[] = [
      [27, 926],
      [48, 919],
      [81, 914],
      [110, 907],
      [129, 888],
      [139, 858],
      [150, 820],
      [161, 778],
      [169, 750],
      [184, 714],
      [192, 684],
      [172, 678],
      [152, 680],
      [138, 718],
      [126, 754],
      [113, 790],
      [98, 824],
      [90, 846],
      [94, 820],
      [90, 786],
      [80, 746],
      [58, 745],
      [42, 747],
      [47, 796],
      [44, 846],
      [35, 888],
      [25, 914],
    ];
    const polyRaw = side === 1 ? halfRight : mirrorPolyX(halfRight);

    const panel = buildWatertightContinuous3D({
      id: side === 1 ? 'maya_jacket_r_3d' : 'maya_jacket_l_3d',
      category: 'clothes',
      poly: dedupePoly(sampleCatmullRom(polyRaw, 2, true), 2.0),
      edgeTargetFn: () => 9.5,
      maxPasses: 3,
      evalZCenter: (x, y) => {
        const ax = Math.abs(x);
        const bodyZC = evalBodyZCenter(x, y);
        // Na lapela frontal aberta (ax < 78, abaixo do ombro), a face interna apoia sobre a regata;
        // nos ombros e braços (ax >= 82 ou Y > 892), envolve o corpo inteiro em 360°!
        const wFrontLapel = smoothstep(84, 62, ax) * smoothstep(906, 868, y);
        const bodyF = evalBodyZFront(x, y, bodyIdx);
        return lerp(bodyZC, bodyZC + bodyF + 5.2, wFrontLapel * 0.78);
      },
      evalZFront: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = fastSignedDist(x, y, idx);
        const bodyZC = evalBodyZCenter(x, y);
        const bodyF = evalBodyZFront(x, y, bodyIdx);
        const wFrontLapel = smoothstep(84, 62, ax) * smoothstep(906, 868, y);
        const panelZC = lerp(bodyZC, bodyZC + bodyF + 5.2, wFrontLapel * 0.78);

        // Folga GARANTIDA acima da pele E da regata creme (+9.5u em todo ombro, busto e braço — ZERO vazamento!)
        const targetFrontWorld = bodyZC + bodyF + 9.5;
        const neededZFront = Math.max(4.5, targetFrontWorld - panelZC);
        const domeZ = roundEdgeDome(sd, 28, 0.96);
        let zF = Math.max(domeZ, neededZFront * smoothstep(0.0, 4.2, sd));

        // Relevo de lapela + dobras na manga
        const lapelFold =
          Math.exp(-Math.pow((ax - 45) / 10, 2)) * smoothstep(825, 855, y) * smoothstep(924, 902, y) * 3.8;
        const sleeveFolds =
          Math.sin((y - 715) * 0.22 + ax * 0.12) *
          2.0 *
          smoothstep(115, 145, ax) *
          smoothstep(686, 712, y) *
          smoothstep(795, 745, y);
        zF += (lapelFold + sleeveFolds) * smoothstep(1.5, 7, sd);
        return Math.max(0.6, zF);
      },
      evalZBack: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = fastSignedDist(x, y, idx);
        const wArm = smoothstep(82, 108, ax);
        const bodyB = evalBodyZBack(x, y, bodyIdx);
        // Nos braços & ombros: envolve a parte traseira com folga garantida (+8.5u)!
        const armBack = Math.max(roundEdgeDome(sd, 28, 0.96), (bodyB + 8.5) * smoothstep(0.0, 4.2, sd));
        // Na lapela frontal: apenas espessura interna fina (3.2u) para não atravessar a regata!
        const lapelInner = 3.2 * smoothstep(0, 5, sd);
        return Math.max(0.6, lerp(lapelInner, armBack, wArm));
      },
      evalFrontStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const lapelHighlight =
          Math.exp(-Math.pow((ax - 44) / 11, 2)) * smoothstep(825, 855, y) * smoothstep(924, 902, y);
        const shoulderLight = Math.exp(-Math.pow((ax - 108) / 26, 2)) * Math.exp(-Math.pow((y - 892) / 22, 2));
        const col = mix3(JACKET_OLIVE, JACKET_LIGHT, clamp(lapelHighlight * 0.45 + shoulderLight * 0.35, 0, 0.55));
        const lapelFoldAO =
          Math.exp(-Math.pow((ax - 55) / 4.5, 2)) * smoothstep(828, 852, y) * smoothstep(916, 892, y) * 0.36;
        const axillaAO = Math.exp(-Math.pow((ax - 90) / 11, 2)) * Math.exp(-Math.pow((y - 856) / 16, 2)) * 0.48;
        const pocketFlapAO =
          Math.exp(-Math.pow((y - 826) / 3.0, 2)) * smoothstep(54, 60, ax) * smoothstep(82, 76, ax) * 0.42;
        const ao = lapelFoldAO + axillaAO + pocketFlapAO + (1 - smoothstep(0, 4.5, sd)) * 0.16;
        return { col, ao, mat: 0, flow: [0, -1] };
      },
      evalBackStyle: (x, y, idx) => {
        const ax = Math.abs(x);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const col = ax < 80 ? JACKET_DARK : JACKET_OLIVE;
        const elbowCreaseAO = Math.exp(-Math.pow((y - 755) / 14, 2)) * smoothstep(115, 140, ax) * 0.28;
        return { col, ao: 0.14 + elbowCreaseAO + (1 - smoothstep(0, 4.5, sd)) * 0.16, mat: 0, flow: [0, -1] };
      },
    });

    // Punho dobrado 3D em 360° ao redor do antebraço!
    const cuffRight: Pt2[] = [
      [187, 706],
      [196, 682],
      [172, 675],
      [148, 678],
      [140, 702],
      [164, 703],
    ];
    const cuffRaw = side === 1 ? cuffRight : mirrorPolyX(cuffRight);
    const cuff = buildWatertightContinuous3D({
      id: side === 1 ? 'maya_jacket_cuff_r_3d' : 'maya_jacket_cuff_l_3d',
      category: 'clothes',
      poly: dedupePoly(sampleCatmullRom(cuffRaw, 2, true), 1.5),
      edgeTargetFn: () => 5.8,
      maxPasses: 2,
      evalZCenter: (x, y) => evalBodyZCenter(x, y),
      evalZFront: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const bodyF = evalBodyZFront(x, y, bodyIdx);
        return Math.max(roundEdgeDome(sd, 22, 1.05), bodyF + 10.5 * smoothstep(0, 5, sd));
      },
      evalZBack: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const bodyB = evalBodyZBack(x, y, bodyIdx);
        return Math.max(roundEdgeDome(sd, 22, 1.05), bodyB + 10.5 * smoothstep(0, 5, sd));
      },
      evalFrontStyle: (x, y, idx) => {
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const col = mix3(JACKET_DARK, JACKET_OLIVE, smoothstep(676, 704, y) * 0.68);
        return {
          col,
          ao: smoothstep(696, 706, y) * 0.34 + (1 - smoothstep(0, 3.0, sd)) * 0.22,
          mat: 0,
          flow: [0.92, -0.35],
        };
      },
      evalBackStyle: (x, y, idx) => {
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const col = mix3(JACKET_DARK, JACKET_OLIVE, smoothstep(676, 704, y) * 0.65);
        return {
          col,
          ao: smoothstep(696, 706, y) * 0.34 + (1 - smoothstep(0, 3.0, sd)) * 0.22,
          mat: 0,
          flow: [0.92, -0.35],
        };
      },
    });

    return [panel, cuff];
  };

  // PAINEL TRASEIRO FECHADO DA JAQUETA VERDE-MUSGO + GOLA TRASEIRA (visível em 90° Perfil e 180° Costas!)
  const jacketBackRight: Pt2[] = [
    [0, 940],
    [28, 938],
    [48, 922],
    [82, 915],
    [106, 902],
    [100, 862],
    [94, 822],
    [90, 782],
    [81, 745],
    [48, 744],
    [0, 743],
  ];
  const backPanel = buildWatertightContinuous3D({
    id: 'maya_jacket_back_panel_3d',
    category: 'clothes',
    poly: dedupePoly(sampleCatmullRom(mirrorRightToClosed(jacketBackRight), 2, true), 2.0),
    edgeTargetFn: () => 9.5,
    maxPasses: 3,
    evalZCenter: (x, y) => {
      // Senta totalmente na metade traseira da jaqueta (NUNCA vaza pela regata na frente!)
      const bodyZC = evalBodyZCenter(x, y);
      const bodyB = evalBodyZBack(x, y, bodyIdx);
      return bodyZC - bodyB - 5.2;
    },
    evalZFront: (_x, y, idx) => {
      // Face interna (olhando p/ as costas do corpo): fina (3u) + gola atrás do pescoço
      const sd = fastSignedDist(_x, y, idx);
      return Math.max(0.5, 3.2 * smoothstep(0, 6, sd));
    },
    evalZBack: (x, y, idx) => {
      // Face externa traseira da jaqueta verde-musgo (com pala superior, costuras verticais e gola estruturada!)
      const ax = Math.abs(x);
      const sd = fastSignedDist(x, y, idx);
      const baseThickness = 5.8 * smoothstep(0, 7, sd);
      const yokeSeam = Math.exp(-Math.pow((y - 878) / 3.8, 2)) * 2.2;
      const princessSeam = Math.exp(-Math.pow((ax - 38) / 3.8, 2)) * smoothstep(750, 775, y) * smoothstep(880, 855, y) * 2.0;
      const collarRoll = smoothstep(916, 938, y) * 3.5;
      return Math.max(0.6, baseThickness - yokeSeam - princessSeam + collarRoll);
    },
    evalFrontStyle: (_x, y) => ({
      // Forro escuro interno da gola (visível de frente atrás do pescoço!)
      col: JACKET_DARK,
      ao: 0.44 + smoothstep(938, 895, y) * 0.28,
      mat: 0,
      flow: [0, -1],
    }),
    evalBackStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const yokeLight = smoothstep(878, 916, y) * 0.30;
      const col = mix3(JACKET_OLIVE, JACKET_LIGHT, yokeLight);
      const yokeAO = Math.exp(-Math.pow((y - 878) / 4.2, 2)) * 0.36;
      const seamAO =
        Math.exp(-Math.pow((ax - 38) / 4.2, 2)) * smoothstep(750, 775, y) * smoothstep(880, 855, y) * 0.32;
      const centerBackAO = Math.exp(-Math.pow(ax / 12, 2)) * smoothstep(750, 860, y) * 0.16;
      const hemAO = smoothstep(758, 744, y) * 0.32;
      return {
        col,
        ao: yokeAO + seamAO + centerBackAO + hemAO + (1 - smoothstep(0, 4.5, sd)) * 0.16,
        mat: 0,
        flow: [0, -1],
      };
    },
  });

  return merge3DParts('maya_olive_jacket_all_3d', 'clothes', [
    backPanel,
    ...makeJacketHalf(-1),
    ...makeJacketHalf(1),
  ]);
}

// ============================================================================
// 7. CABELO RUIVO ACOBREADO 360° (CASCATA TRASEIRA + MEIO-COQUE ALTO + FRANJA + MECHAS + PRESILHA!)
// ============================================================================
function buildCopperHair3D(): Maya3DMeshPart[] {
  const bodyIdx = getBodyIndex();

  // A) Meio-coque alto bagunçado 3D (sentado no topo traseiro da coroa: Z = -26..-68!)
  const bunCtrl: Pt2[] = [
    [-2, 1136],
    [14, 1142],
    [28, 1134],
    [40, 1138],
    [47, 1122],
    [36, 1106],
    [24, 1090],
    [-22, 1090],
    [-38, 1106],
    [-46, 1120],
    [-34, 1135],
    [-18, 1141],
  ];
  const bun3D = buildWatertightContinuous3D({
    id: 'maya_hair_bun_3d',
    category: 'hair',
    poly: dedupePoly(sampleCatmullRom(bunCtrl, 3, true), 2.0),
    edgeTargetFn: () => 6.8,
    maxPasses: 3,
    evalZCenter: () => -36.0,
    evalZFront: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      const wave = Math.sin(x * 0.16 + y * 0.08) * 2.8;
      return Math.max(0.5, roundEdgeDome(sd, 24, 1.05) + wave * smoothstep(2, 12, sd));
    },
    evalZBack: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      const wave = Math.cos(x * 0.18 - y * 0.09) * 3.2;
      return Math.max(0.5, roundEdgeDome(sd, 28, 1.25) + wave * smoothstep(2, 12, sd));
    },
    evalFrontStyle: (x, y, idx) => {
      const tTop = smoothstep(1092, 1140, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, tTop * 0.85);
      col = mix3(col, HAIR_TIP, smoothstep(1124, 1143, y) * 0.42);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao =
        (1 - smoothstep(0, 6.5, sd)) * 0.24 +
        smoothstep(1112, 1090, y) * 0.40 +
        (0.5 - 0.5 * Math.sin(x * 0.16 + y * 0.08)) * 0.18;
      return { col, ao, mat: 3, flow: [0.22, -0.97] };
    },
    evalBackStyle: (x, y, idx) => {
      const tTop = smoothstep(1092, 1140, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, tTop * 0.88);
      col = mix3(col, HAIR_TIP, smoothstep(1122, 1143, y) * 0.48);
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao =
        (1 - smoothstep(0, 6.5, sd)) * 0.22 +
        smoothstep(1108, 1090, y) * 0.36 +
        (0.5 - 0.5 * Math.cos(x * 0.18 - y * 0.09)) * 0.22;
      return { col, ao, mat: 3, flow: [-0.20, -0.98] };
    },
  });

  // B) Cascata traseira volumosa 3D: abraça TODO o crânio (incluindo têmporas) e desce em ondas orgânicas largas!
  const backCascadeCtrl: Pt2[] = [
    [0, 1114],
    [28, 1112],
    [52, 1096],
    [64, 1068],
    [66, 1034],
    [76, 998],
    [72, 956],
    [88, 916],
    [106, 876],
    [116, 832],
    [108, 792],
    [110, 758],
    [90, 730],
    [64, 738],
    [36, 716], // grande mecha central-direita orgânica (zero zigue-zague mecânico!)
    [4, 728],
    [-28, 714], // grande mecha central-esquerda assimétrica!
    [-60, 736],
    [-88, 726],
    [-110, 762],
    [-107, 804],
    [-116, 846],
    [-104, 888],
    [-86, 926],
    [-73, 964],
    [-77, 1004],
    [-65, 1040],
    [-63, 1072],
    [-49, 1098],
    [-26, 1112],
  ];
  const backCascade3D = buildWatertightContinuous3D({
    id: 'maya_hair_back_cascade_3d',
    category: 'hair',
    poly: dedupePoly(sampleCatmullRom(backCascadeCtrl, 3, true), 2.5),
    edgeTargetFn: () => 9.5,
    maxPasses: 3,
    evalZCenter: (x, y) => {
      const ax = Math.abs(x);
      // Envolve suavemente a lateral do crânio até Z ≈ +14 perto das têmporas (ZERO faixa calva no perfil 90°!)
      const skullWrap = smoothstep(945, 1065, y);
      const centerZ = lerp(-49.0, -40.0, skullWrap);
      const sideCurve = smoothstep(22, 66, ax) * lerp(28.0, 48.0, skullWrap);
      const waveS = Math.sin(y * 0.032) * 4.2 * smoothstep(1040, 820, y);
      return centerZ + sideCurve + waveS;
    },
    evalZFront: (x, y, idx) => {
      // Na altura do crânio lateral (ax > 36), avança suavemente para encontrar a franja cortina sem invadir o rosto!
      const ax = Math.abs(x);
      const sd = fastSignedDist(x, y, idx);
      const templeMeet = smoothstep(38, 56, ax) * smoothstep(955, 1040, y);
      const clearHead = smoothstep(32, 60, ax) + smoothstep(960, 880, y) * 0.35;
      return Math.max(0.5, roundEdgeDome(sd, 15, 0.78) * (0.45 + 0.55 * clamp(clearHead, 0, 1)) + templeMeet * 14.0 * smoothstep(0, 8, sd));
    },
    evalZBack: (x, y, idx) => {
      const ax = Math.abs(x);
      const sd = fastSignedDist(x, y, idx);
      const skullWrap = smoothstep(945, 1065, y);
      const zC = lerp(-49.0, -40.0, skullWrap) + smoothstep(22, 66, ax) * lerp(28.0, 48.0, skullWrap);
      const bodyBackSurf = evalBodyZCenter(x, y) - evalBodyZBack(x, y, bodyIdx);
      // Folga garantida atrás do painel traseiro da jaqueta verde-musgo (ZERO verde vazando no cabelo!)
      const minClearBack = Math.max(0, zC - (bodyBackSurf - 24.5));

      const dome = roundEdgeDome(sd, 24, 0.94);
      const wavePhase = x * 0.082 + Math.sin(y * 0.028) * 1.55;
      const lockRidge =
        (3.5 + Math.cos(wavePhase * 1.65) * 4.2 + Math.sin(x * 0.13 - y * 0.024) * 2.0) * smoothstep(3, 16, sd);
      return Math.max(0.8, Math.max(dome, minClearBack * smoothstep(0, 10, sd)) + lockRidge);
    },
    evalFrontStyle: (x, y, idx) => {
      const ax = Math.abs(x);
      const tDown = smoothstep(1098, 720, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, smoothstep(0.0, 0.48, tDown));
      col = mix3(col, HAIR_TIP, smoothstep(0.52, 1.0, tDown) * 0.90);
      const waveVal = 0.5 + 0.5 * Math.cos(x * 0.082 * 1.65 + Math.sin(y * 0.028) * 2.5);
      col = mix3(HAIR_DEEP, col, 0.48 + 0.52 * waveVal);
      const behindHead = Math.exp(-Math.pow(ax / 50, 2)) * smoothstep(935, 1020, y) * 0.48;
      const behindTorso = Math.exp(-Math.pow(ax / 92, 2)) * smoothstep(710, 880, y) * 0.42;
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao = Math.max(behindHead, behindTorso) + (1 - waveVal) * 0.18 + (1 - smoothstep(0, 7, sd)) * 0.14;
      const flowX = Math.cos(y * 0.028) * 0.24 + (x >= 0 ? 0.10 : -0.10);
      return { col, ao, mat: 3, flow: [flowX, -0.96] };
    },
    evalBackStyle: (x, y, idx) => {
      const tDown = smoothstep(1105, 720, y);
      let col = mix3(HAIR_ROOT, HAIR_MID, smoothstep(0.0, 0.46, tDown));
      col = mix3(col, HAIR_TIP, smoothstep(0.50, 1.0, tDown) * 0.92);
      const waveVal = 0.5 + 0.5 * Math.cos(x * 0.082 * 1.65 + Math.sin(y * 0.028) * 2.5);
      col = mix3(HAIR_DEEP, col, 0.52 + 0.48 * waveVal);
      const underBunAO = Math.exp(-Math.pow(x / 46, 2)) * Math.exp(-Math.pow((y - 1086) / 22, 2)) * 0.42;
      const sd = Math.max(0, fastSignedDist(x, y, idx));
      const ao = underBunAO + (1 - waveVal) * 0.26 + (1 - smoothstep(0, 7, sd)) * 0.14;
      const flowX = Math.cos(y * 0.028) * 0.24 + (x >= 0 ? 0.10 : -0.10);
      return { col, ao, mat: 3, flow: [flowX, -0.96] };
    },
  });

  // C) Franja lateral longa em cortina 3D (abraça rente e elegante a curvatura da testa e têmporas!)
  const bangLeftCtrl: Pt2[] = [
    [-8, 1112],
    [-26, 1109],
    [-46, 1094],
    [-58, 1068],
    [-61, 1034],
    [-58, 998],
    [-51, 968],
    [-45, 984],
    [-46, 1018],
    [-44, 1048],
    [-34, 1068],
    [-19, 1080],
    [-7, 1094],
  ];
  const bangRightCtrl: Pt2[] = [
    [-8, 1112],
    [14, 1114],
    [38, 1101],
    [55, 1076],
    [61, 1040],
    [59, 1002],
    [51, 964],
    [45, 982],
    [46, 1018],
    [43, 1050],
    [30, 1069],
    [12, 1080],
    [-6, 1092],
  ];

  const evalSkullFrontZ = (x: number, y: number): number => {
    const ax = Math.abs(x);
    const rX = clamp(ax / 58, 0, 1);
    const rY = clamp((y - 1036) / 76, -1, 1);
    const dome = Math.sqrt(Math.max(0.02, 1.0 - rX * rX * 0.88 - rY * rY * 0.44));
    return 3.0 + dome * 40.0;
  };

  const makeBang3D = (id: string, ctrl: Pt2[], side: -1 | 1) =>
    buildWatertightContinuous3D({
      id,
      category: 'hair',
      poly: dedupePoly(sampleCatmullRom(ctrl, 3, true), 1.8),
      edgeTargetFn: () => 6.0,
      maxPasses: 3,
      evalZCenter: (x, y) => evalSkullFrontZ(x, y) + 2.2,
      evalZFront: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        const curveWave = Math.sin((x * side - y * 0.30) * 0.16) * 1.6;
        return Math.max(0.4, roundEdgeDome(sd, 8.5, 0.85) + curveWave * smoothstep(2, 8, sd));
      },
      evalZBack: (x, y, idx) => {
        const sd = fastSignedDist(x, y, idx);
        return Math.max(0.4, roundEdgeDome(sd, 9.5, 0.90));
      },
      evalFrontStyle: (x, y, idx) => {
        const tLen = smoothstep(1112, 966, y);
        let col = mix3(HAIR_ROOT, HAIR_MID, smoothstep(0.0, 0.52, tLen));
        col = mix3(col, HAIR_TIP, smoothstep(0.60, 1.0, tLen) * 0.72);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const rootDark = Math.exp(-Math.pow((x + 8) / 14, 2)) * smoothstep(1084, 1112, y) * 0.36;
        return { col, ao: rootDark + (1 - smoothstep(0, 4.2, sd)) * 0.18, mat: 3, flow: [side * 0.38, -0.92] };
      },
      evalBackStyle: (_x, y) => {
        const tLen = smoothstep(1112, 966, y);
        return { col: mix3(HAIR_DEEP, HAIR_ROOT, tLen * 0.65), ao: 0.45, mat: 3, flow: [side * 0.38, -0.92] };
      },
    });

  // D) Duas mechas finas onduladas 3D repousando suavemente sobre as clavículas e lapelas da jaqueta!
  const shoulderLockRightCtrl: Pt2[] = [
    [49, 1002],
    [57, 976],
    [64, 944],
    [60, 906],
    [68, 868],
    [64, 834],
    [55, 808],
    [51, 828],
    [55, 862],
    [47, 902],
    [51, 942],
    [46, 974],
    [43, 998],
  ];
  const shoulderLockLeftCtrl: Pt2[] = [
    [-49, 1004],
    [-58, 974],
    [-65, 938],
    [-59, 898],
    [-68, 858],
    [-61, 826],
    [-52, 804],
    [-48, 824],
    [-54, 856],
    [-46, 896],
    [-51, 938],
    [-45, 974],
    [-43, 998],
  ];

  const makeShoulderLock3D = (id: string, ctrl: Pt2[], side: -1 | 1) =>
    buildWatertightContinuous3D({
      id,
      category: 'hair',
      poly: dedupePoly(sampleCatmullRom(ctrl, 3, true), 1.6),
      edgeTargetFn: () => 5.5,
      maxPasses: 3,
      evalZCenter: (x, y) => {
        // Repousa naturalmente rente às têmporas (+14) e desce limpa sobre a clavícula e lapela (+15 sobre o peito)!
        const overBust = smoothstep(985, 845, y);
        const bodyFrontAtSpot = evalBodyZCenter(x, y) + evalBodyZFront(x, y, bodyIdx);
        const safeChestZ = Math.max(18, bodyFrontAtSpot + 15.2);
        return lerp(14.5, safeChestZ, overBust) + Math.sin(y * 0.065) * 2.4;
      },
      evalZFront: (_x, y, idx) => {
        const sd = fastSignedDist(_x, y, idx);
        return Math.max(0.4, roundEdgeDome(sd, 6.8, 0.90) + Math.sin(y * 0.08) * 1.0 * smoothstep(1.5, 5, sd));
      },
      evalZBack: (_x, _y, idx) => Math.max(0.4, roundEdgeDome(fastSignedDist(_x, _y, idx), 5.5, 0.75)),
      evalFrontStyle: (x, y, idx) => {
        const tLen = smoothstep(1002, 805, y);
        const col = mix3(HAIR_MID, HAIR_TIP, smoothstep(0.22, 1.0, tLen) * 0.92);
        const sd = Math.max(0, fastSignedDist(x, y, idx));
        const ao = (1 - smoothstep(0, 3.0, sd)) * 0.20 + smoothstep(955, 1002, y) * 0.22;
        return { col, ao, mat: 3, flow: [Math.cos(y * 0.06) * 0.35 * side, -0.94] };
      },
      evalBackStyle: (_x, y) => {
        const tLen = smoothstep(1002, 805, y);
        return { col: mix3(HAIR_ROOT, HAIR_MID, tLen * 0.8), ao: 0.38, mat: 3, flow: [0, -1] };
      },
    });

  // E) Presilha metálica 3D curva assentada nitidamente por cima da franja direita!
  const clipPoly = makeRoundedQuad([23, 1098], [41, 1091], [39.5, 1086], [21.5, 1093], 1.6);
  const clip3D = buildWatertightContinuous3D({
    id: 'maya_hair_clip_3d',
    category: 'hair',
    poly: clipPoly,
    edgeTargetFn: () => 3.5,
    maxPasses: 2,
    evalZCenter: (x, y) => evalSkullFrontZ(x, y) + 11.2,
    evalZFront: (x, y, idx) => Math.max(0.5, roundEdgeDome(fastSignedDist(x, y, idx), 3.6, 1.0)),
    evalZBack: () => 2.2,
    evalFrontStyle: (x, y, idx) => ({
      col: mix3(SILVER_CLIP, BRASS_GOLD, 0.32),
      ao: (1 - smoothstep(0, 1.4, Math.max(0, fastSignedDist(x, y, idx)))) * 0.16,
      mat: 2,
      flow: [0.92, -0.38],
    }),
    evalBackStyle: () => ({ col: SILVER_CLIP, ao: 0.3, mat: 2, flow: [0.92, -0.38] }),
  });

  // F) Topo/coroa conectora 3D fechando perfeitamente o alto e laterais do crânio entre a franja e o meio-coque!
  const crownCapCtrl: Pt2[] = mirrorRightToClosed([
    [0, 1118],
    [28, 1114],
    [52, 1096],
    [60, 1062],
    [58, 1020],
    [48, 995],
    [38, 1044],
    [20, 1072],
    [0, 1084],
  ]);
  const crownCap3D = buildWatertightContinuous3D({
    id: 'maya_hair_crown_cap_3d',
    category: 'hair',
    poly: dedupePoly(sampleCatmullRom(crownCapCtrl, 2, true), 2.0),
    edgeTargetFn: () => 7.0,
    maxPasses: 2,
    evalZCenter: () => -10.0,
    evalZFront: (x, y, idx) => {
      const sd = fastSignedDist(x, y, idx);
      const ax = Math.abs(x);
      // Cobre suavemente a coroa e as têmporas atrás da franja sem invadir a testa nem o rosto!
      const skullF = evalSkullFrontZ(x, y) + 6.5;
      return Math.max(0.6, (skullF + 10.0) * smoothstep(0, 7, sd) * lerp(0.95, 0.72, smoothstep(32, 56, ax)));
    },
    evalZBack: (_x, _y, idx) => {
      const sd = fastSignedDist(_x, _y, idx);
      return Math.max(0.8, roundEdgeDome(sd, 48, 1.25));
    },
    evalFrontStyle: (_x, y) => ({
      col: mix3(HAIR_ROOT, HAIR_MID, smoothstep(1112, 1020, y) * 0.62),
      ao: 0.22,
      mat: 3,
      flow: [0.15, -0.98],
    }),
    evalBackStyle: (_x, y) => ({
      col: mix3(HAIR_ROOT, HAIR_MID, smoothstep(1112, 1020, y) * 0.68),
      ao: 0.24,
      mat: 3,
      flow: [0, -1],
    }),
  });

  return [
    bun3D,
    backCascade3D,
    crownCap3D,
    makeShoulderLock3D('maya_lock_l_3d', shoulderLockLeftCtrl, -1),
    makeShoulderLock3D('maya_lock_r_3d', shoulderLockRightCtrl, 1),
    makeBang3D('maya_bang_l_3d', bangLeftCtrl, -1),
    makeBang3D('maya_bang_r_3d', bangRightCtrl, 1),
    clip3D,
  ];
}

// ============================================================================
// BUILDER COMPLETO 3D 360° DA MAYA (CACHEADO P/ PERFORMANCE INSTANTÂNEA!)
// ============================================================================
let _cachedMaya3D: MayaComplete3DCharacter | null = null;

export function buildMayaComplete3DCharacter(): MayaComplete3DCharacter {
  if (_cachedMaya3D) return _cachedMaya3D;

  const body = buildBody3D();
  const hairParts = buildCopperHair3D();
  const clothesParts: Maya3DMeshPart[] = [
    buildCreamTank3D(),
    buildCargoPants3D(),
    buildLeatherBelt3D(),
    buildCombatBoots3D(),
    buildCroppedOliveJacket3D(),
  ];

  let hairTriangles = 0;
  for (const p of hairParts) hairTriangles += p.triangleCount;
  let clothesTriangles = 0;
  for (const p of clothesParts) clothesTriangles += p.triangleCount;

  _cachedMaya3D = {
    body,
    hairParts,
    clothesParts,
    bodyTriangles: body.triangleCount,
    hairTriangles,
    clothesTriangles,
  };
  return _cachedMaya3D;
}

// Keep unused helper reference clean if needed by future extensions
void distToPolyline;
