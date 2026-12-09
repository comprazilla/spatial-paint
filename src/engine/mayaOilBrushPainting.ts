import * as THREE from 'three';

/**
 * mayaOilBrushPainting.ts
 *
 * PASSO 1 — ESTUDO PICTÓRICO FRONTAL DE ANATOMIA HUMANA REAL (MAYA · FORTICHE / GUACHE)
 *
 * FOCO EXCLUSIVO NESTE PASSO (OBEDECENDO LITERALMENTE AO USUÁRIO):
 *  - SEM ROUPA e SEM CABELO por enquanto — 100% foco em anatomia humana correta:
 *    Cabeça, rosto (olhos amendoados esmeralda+âmbar, nariz fino, lábios confiantes, sardas),
 *    orelhas esculpidas, pescoço com esternocleidomastóideo, clavículas, ombros/deltoides cheios,
 *    braços e antebraços com musculatura real (ZERO bracinhos finos!), mãos contínuas de 5 dedos
 *    (ZERO bolinhas!), busto, caixa torácica, cintura, quadril, coxas, joelhos, panturrilhas
 *    assimétricas e pés apoiados no chão.
 *  - UMA ÚNICA SILHUETA ORGÂNICA CONTÍNUA com borda travada (zero serrilhado) + flipping
 *    Delaunay (Lawson) em todas as arestas internas (zero estrias/triângulos finos!).
 *  - ZERO linhas pretas, ZERO bolinhas/cilindros infantis, ZERO anéis/tubos 360°.
 *  - VOLUME 100% CONSTRUÍDO POR JOGO DE LUZ, SOMBRA PROFUNDA, TERMINATOR QUENTE E OCLUSÃO
 *    AMBIENTE — já pronto estruturalmente para virar relevo/casca 3D quando aprovado!
 *
 * Proporção clássica feminina atlética (~7,5 cabeças):
 *  - Chão (sola dos pés): Y = 60
 *  - Topo do crânio: Y = 1100 (altura total = 1040u; 1 cabeça = 138u, Y = 962..1100)
 */

export interface AnatomyMeshData {
  positions: Float32Array; // xyz (z = 0 no plano frontal)
  normals: Float32Array;   // normal pictórica 3D (nx, ny, nz) p/ jogo real de luz & sombra!
  colors: Float32Array;    // cor base pintada linear (pele clara rosada + subtons quentes + blush anatômico)
  ao: Float32Array;        // oclusão ambiente pictórica [0..1] (dobras, axilas, sob busto, pescoço, joelhos, dedos)
  relief: Float32Array;    // altura de relevo pintado [0..1] (pronto p/ casca 3D no Passo 2)
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export type Pt2 = [number, number];
export type RgbLin = [number, number, number];

const _c = new THREE.Color();
export function hex(h: string): RgbLin {
  _c.set(h);
  return [_c.r, _c.g, _c.b];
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

function cross2(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function polygonSignedArea(poly: Pt2[]): number {
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return area2 * 0.5;
}

export function sampleCatmullRom(ctrl: Pt2[], segs: number, closed = true): Pt2[] {
  const n = ctrl.length;
  if (n < 2) return ctrl.slice();
  const out: Pt2[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = closed ? ctrl[(i - 1 + n) % n] : ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i % n];
    const p2 = ctrl[(i + 1) % n];
    const p3 = closed ? ctrl[(i + 2) % n] : ctrl[Math.min(n - 1, i + 2)];
    const endK = !closed && i === count - 1 ? segs : segs - 1;
    for (let k = 0; k <= endK; k++) {
      const t = k / segs;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return out;
}

export function dedupePoly(pts: Pt2[], minDist = 1.9): Pt2[] {
  const res: Pt2[] = [];
  for (const p of pts) {
    const prev = res[res.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > minDist) res.push(p);
  }
  if (res.length > 2) {
    const a = res[0];
    const b = res[res.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= minDist) res.pop();
  }
  return res;
}

/**
 * Índice espacial rápido (grade por faixas de Y + bounding boxes por segmento)
 * para cálculo instantâneo (<50ms) de distância assinada até a silhueta contínua!
 */
export interface FastPolygonIndex {
  poly: Pt2[];
  ax: Float32Array;
  ay: Float32Array;
  bx: Float32Array;
  by: Float32Array;
  minX: Float32Array;
  maxX: Float32Array;
  minY: Float32Array;
  maxY: Float32Array;
  yMinAll: number;
  yBinSize: number;
  numBins: number;
  bins: number[][];
}

export function buildFastPolygonIndex(poly: Pt2[]): FastPolygonIndex {
  const n = poly.length;
  const ax = new Float32Array(n);
  const ay = new Float32Array(n);
  const bx = new Float32Array(n);
  const by = new Float32Array(n);
  const minX = new Float32Array(n);
  const maxX = new Float32Array(n);
  const minY = new Float32Array(n);
  const maxY = new Float32Array(n);

  let yMinAll = Infinity;
  let yMaxAll = -Infinity;
  for (let i = 0; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    ax[i] = p0[0];
    ay[i] = p0[1];
    bx[i] = p1[0];
    by[i] = p1[1];
    minX[i] = Math.min(p0[0], p1[0]);
    maxX[i] = Math.max(p0[0], p1[0]);
    minY[i] = Math.min(p0[1], p1[1]);
    maxY[i] = Math.max(p0[1], p1[1]);
    if (minY[i] < yMinAll) yMinAll = minY[i];
    if (maxY[i] > yMaxAll) yMaxAll = maxY[i];
  }

  const yBinSize = 18;
  const numBins = Math.ceil((yMaxAll - yMinAll + 2) / yBinSize) + 1;
  const bins: number[][] = Array.from({ length: numBins }, () => []);
  for (let i = 0; i < n; i++) {
    const b0 = clamp(Math.floor((minY[i] - yMinAll) / yBinSize), 0, numBins - 1);
    const b1 = clamp(Math.floor((maxY[i] - yMinAll) / yBinSize), 0, numBins - 1);
    for (let b = b0; b <= b1; b++) bins[b].push(i);
  }

  return { poly, ax, ay, bx, by, minX, maxX, minY, maxY, yMinAll, yBinSize, numBins, bins };
}

function fastPointInPolygon(x: number, y: number, idx: FastPolygonIndex): boolean {
  const bin = Math.floor((y - idx.yMinAll) / idx.yBinSize);
  if (bin < 0 || bin >= idx.numBins) return false;
  const segs = idx.bins[bin];
  let inside = false;
  for (let k = 0; k < segs.length; k++) {
    const i = segs[k];
    const yi = idx.ay[i];
    const yj = idx.by[i];
    if ((yi > y) !== (yj > y)) {
      const xi = idx.ax[i];
      const xj = idx.bx[i];
      if (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function fastUnsignedDistToBoundary(x: number, y: number, idx: FastPolygonIndex, maxSearchR = 76): number {
  const bCenter = Math.floor((y - idx.yMinAll) / idx.yBinSize);
  const bSpan = Math.ceil(maxSearchR / idx.yBinSize);
  const b0 = clamp(bCenter - bSpan, 0, idx.numBins - 1);
  const b1 = clamp(bCenter + bSpan, 0, idx.numBins - 1);

  let minD2 = maxSearchR * maxSearchR;
  for (let b = b0; b <= b1; b++) {
    const segs = idx.bins[b];
    for (let k = 0; k < segs.length; k++) {
      const i = segs[k];
      const dxBox = x < idx.minX[i] ? idx.minX[i] - x : x > idx.maxX[i] ? x - idx.maxX[i] : 0;
      if (dxBox * dxBox >= minD2) continue;
      const dyBox = y < idx.minY[i] ? idx.minY[i] - y : y > idx.maxY[i] ? y - idx.maxY[i] : 0;
      if (dxBox * dxBox + dyBox * dyBox >= minD2) continue;

      const x0 = idx.ax[i];
      const y0 = idx.ay[i];
      const dx = idx.bx[i] - x0;
      const dy = idx.by[i] - y0;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 1e-9 ? clamp(((x - x0) * dx + (y - y0) * dy) / len2, 0, 1) : 0;
      const px = x - (x0 + t * dx);
      const py = y - (y0 + t * dy);
      const d2 = px * px + py * py;
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.sqrt(minD2);
}

export function fastSignedDist(x: number, y: number, idx: FastPolygonIndex): number {
  const d = fastUnsignedDistToBoundary(x, y, idx, 76);
  return fastPointInPolygon(x, y, idx) ? d : -d;
}

export function distToPolyline(px: number, py: number, pts: Pt2[]): { dist: number; t: number } {
  let bestD = Infinity;
  let bestT = 0;
  const segs = pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const lt = len2 > 1e-9 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / len2, 0, 1) : 0;
    const d = Math.hypot(px - (a[0] + lt * dx), py - (a[1] + lt * dy));
    if (d < bestD) {
      bestD = d;
      bestT = (i + lt) / segs;
    }
  }
  return { dist: bestD, t: bestT };
}

/**
 * Gera a silhueta ÚNICA E CONTÍNUA da figura feminina atlética inteira (~7,5 cabeças):
 *  - Cabeça oval-alongada Fortiche (largura ±46, crânio elegante, mandíbula refinada);
 *  - Orelhas anatômicas sutis e bem encaixadas;
 *  - Pescoço gracioso + trapézio + ombros/deltoides cheios (±124);
 *  - Braços (36u de largura!) e antebraços musculosos (33u no braquiorradial, ZERO bracinho fino!);
 *  - Mãos contínuas proporcionais de 5 dedos (ZERO bolinhas!);
 *  - Busto, caixa torácica, cintura atlética (±68), quadril equilibrado (±106),
 *    coxas contínuas, joelhos esculpidos, panturrilhas assimétricas e pés apoiados no chão!
 */
export function buildContinuousFemaleSilhouette(): Pt2[] {
  const rightSide: Pt2[] = [
    // --- CABEÇA OVAL-ALONGADA FORTICHE (Y = 962..1098, largura max ±46) ---
    [0, 1098],
    [20, 1096],
    [36, 1085],
    [45, 1067],
    [46.5, 1046],
    // Orelha sutil, natural e proporcional
    [50.5, 1042],
    [52.5, 1031],
    [50.5, 1019],
    [45, 1014],
    // Maçã do rosto -> mandíbula elegante -> queixo afinado -> entrada do pescoço
    [43, 1002],
    [36.5, 986],
    [26.5, 972],
    [18.5, 963],
    // --- PESCOÇO ANATÔMICO -> TRAPÉZIO -> OMBRO/DELTOIDE CHEIO ---
    [19.5, 954],
    [20.2, 938],
    [25.5, 922],
    [46, 914],
    [79, 909],
    [106, 902], // acrômio
    [124, 886], // deltoide externo cheio!
    [133, 858], // inserção deltoide
    [144, 820], // bíceps/tríceps externo (braço forte e real!)
    [155, 778], // acima do cotovelo externo
    [162, 752], // cotovelo externo (suave estreitamento articular)
    [177, 716], // braquiorradial cheio (volume muscular real do antebraço!)
    [187, 678], // antebraço médio
    [195, 646], // afinamento para o pulso
    [201, 622], // pulso externo (ulnar)

    // --- MÃO DIREITA CONTÍNUA DE 5 DEDOS (PROPORÇÃO REAL, GESTO NATURAL, ZERO BOLINHAS!) ---
    [208, 606], // borda hipotenar
    [212, 588], // base externa do mínimo
    // Dedo Mínimo
    [218, 570],
    [221, 554],
    [219.5, 548],
    [215.5, 549.5],
    [211.5, 565],
    [207.5, 579], // membrana mínimo-anelar
    // Dedo Anelar
    [211.5, 557],
    [213.5, 538],
    [211.5, 531.5],
    [207, 533],
    [204, 554],
    [201.5, 575], // membrana anelar-médio
    // Dedo Médio (mais longo)
    [203.5, 550],
    [204.5, 528],
    [201.5, 521.5],
    [197, 523.5],
    [196, 548],
    [194.5, 574], // membrana médio-indicador
    // Dedo Indicador
    [193.5, 551],
    [192.5, 533],
    [189.5, 528],
    [185.5, 531],
    [186, 553],
    [187, 576], // membrana indicador-polegar
    [182, 584], // arco da membrana do polegar
    // Polegar (aberto naturalmente em gesto relaxado)
    [174, 571],
    [168.5, 560],
    [164.5, 559.5],
    [164, 565.5],
    [169.5, 580],
    [176.5, 597], // eminência tenar cheia e contínua!
    [181.5, 616], // pulso interno (radial)

    // --- ANTEBRAÇO INTERNO -> COTOVELO -> BRAÇO INTERNO -> AXILA ---
    [170, 646], // antebraço inferior interno
    [155, 680], // flexores internos cheios (~32u de largura real!)
    [142, 718], // antebraço superior interno
    [131, 754], // dobra interna do cotovelo (~29u de largura!)
    [118, 790], // bíceps interno cheio
    [105, 824], // braço superior interno (~36u de largura!)
    [89, 858],  // axila limpa

    // --- TÓRAX -> BUSTO -> CINTURA -> QUADRIL -> COXA -> JOELHO -> PANTURRILHA -> PÉ ---
    [88, 834], // lateral da caixa torácica / busto
    [84, 804],
    [75, 772],
    [68, 738], // cintura natural atlética
    [77, 704], // crista ilíaca
    [93, 672], // quadril alto
    [104, 636], // trocânter / curva atlética equilibrada do quadril
    [106, 598], // quadril inferior / início contínuo da coxa (ZERO DEGRAU!)
    [103, 552], // coxa superior externa (vasto lateral)
    [95, 496], // coxa média externa
    [83, 434], // coxa inferior externa
    [74, 382], // acima do joelho externo
    [71, 358], // joelho externo
    [78, 316], // panturrilha externa alta (gastrocnêmio lateral)
    [79, 276], // panturrilha média externa
    [70, 224], // sóleo / afinamento inferior
    [60, 168], // acima do tornozelo externo
    [56, 134], // maléolo externo (tornozelo)
    [64, 100], // borda lateral do pé
    [70, 76], // lateral dos dedos do pé
    [64, 63], // mindinho / borda externa sola
    [48, 59], // dedos centrais apoiados no chão
    [31, 61], // hálux (dedão do pé)
    [27, 74], // arco medial do pé
    [32, 108], // peito do pé interno
    [33, 136], // maléolo interno (tornozelo)
    [30, 180], // tendão de Aquiles / canela interna
    [25, 248], // panturrilha interna (gastrocnêmio medial mais baixo!)
    [29, 304], // abaixo do joelho interno
    [33, 358], // joelho interno (côndilo femoral)
    [28, 412], // vasto medial (gota acima do joelho!)
    [20, 476], // adutores da coxa interna
    [10, 536], // coxa interna superior
    [4, 566], // virilha
    [0, 568], // linha média pélvica
  ];

  const fullCtrl: Pt2[] = [...rightSide];
  for (let i = rightSide.length - 2; i >= 1; i--) {
    fullCtrl.push([-rightSide[i][0], rightSide[i][1]]);
  }

  let poly = dedupePoly(sampleCatmullRom(fullCtrl, 2, true), 2.1);
  // Garante orientação anti-horária (CCW) para triangulação & edge-flipping consistentes!
  if (polygonSignedArea(poly) < 0) {
    poly = poly.reverse();
  }
  return poly;
}

/**
 * Lawson 2D Delaunay Edge-Flipping nas arestas INTERIORES (nunca mexe na silhueta!):
 * Elimina 100% dos triângulos estreitos/estrias vindos do earcut, deixando a malha
 * perfeitamente isotrópica para luz e sombra sedosas!
 */
function delaunayFlipInteriorEdges(
  verts: Pt2[],
  tris: Array<[number, number, number]>,
  boundaryEdges: Set<string>,
  maxSweeps = 5
): void {
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    // Mapeia aresta interior -> pares (triIndex, oppositeVertex)
    const edgeAdj = new Map<string, Array<{ t: number; opp: number; u: number; v: number }>>();
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c] = tris[t];
      const list: Array<[number, number, number]> = [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ];
      for (const [u, v, opp] of list) {
        const key = edgeKey(u, v);
        if (boundaryEdges.has(key)) continue;
        let arr = edgeAdj.get(key);
        if (!arr) {
          arr = [];
          edgeAdj.set(key, arr);
        }
        arr.push({ t, opp, u, v });
      }
    }

    const touchedTri = new Uint8Array(tris.length);
    let flipped = 0;

    for (const pair of edgeAdj.values()) {
      if (pair.length !== 2) continue;
      const e0 = pair[0];
      const e1 = pair[1];
      if (touchedTri[e0.t] || touchedTri[e1.t]) continue;

      // Tri0 é (a, b, c) CCW; Tri1 compartilha aresta oposta (b, a, d) CCW
      const a = e0.u;
      const b = e0.v;
      const c = e0.opp;
      const d = e1.opp;
      if (c === d) continue;

      const pa = verts[a];
      const pb = verts[b];
      const pc = verts[c];
      const pd = verts[d];

      // Verifica se o quadrilátero (a, d, b, c) é estritamente convexo após o flip (c, d)
      const area1 = cross2(pc[0], pc[1], pd[0], pd[1], pb[0], pb[1]);
      const area2 = cross2(pd[0], pd[1], pc[0], pc[1], pa[0], pa[1]);
      if (area1 <= 1e-3 || area2 <= 1e-3) continue;

      // Critério de ângulo Delaunay: ângulo(c) + ângulo(d) > 180° <=> cos(c) + cos(d) < 0
      const acx = pa[0] - pc[0], acy = pa[1] - pc[1];
      const bcx = pb[0] - pc[0], bcy = pb[1] - pc[1];
      const adx = pa[0] - pd[0], ady = pa[1] - pd[1];
      const bdx = pb[0] - pd[0], bdy = pb[1] - pd[1];
      const cosC = (acx * bcx + acy * bcy) / (Math.hypot(acx, acy) * Math.hypot(bcx, bcy) + 1e-9);
      const cosD = (adx * bdx + ady * bdy) / (Math.hypot(adx, ady) * Math.hypot(bdx, bdy) + 1e-9);

      if (cosC + cosD < -0.02) {
        tris[e0.t] = [c, d, b];
        tris[e1.t] = [d, c, a];
        touchedTri[e0.t] = 1;
        touchedTri[e1.t] = 1;
        flipped++;
      }
    }

    if (flipped === 0) break;
  }
}

/**
 * Triangulação limpa e isotrópica da silhueta contínua:
 *  - Borda 100% TRAVADA (`isBoundaryVert` + `boundaryEdges` atualizados a cada subdivisão — ZERO serrilhado!)
 *  - Subdivisão adaptativa sem T-junctions;
 *  - Lawson Delaunay edge-flipping + relaxamento Laplaciano exclusivo do interior (ZERO estrias!).
 */
export function triangulateContinuousPolygon(
  polyIn: Pt2[],
  edgeTargetFn: (mx: number, my: number) => number,
  maxPasses = 4
): { verts: Pt2[]; indices: number[]; idx: FastPolygonIndex; isBoundaryVert: boolean[] } {
  let poly = polyIn.slice();
  if (polygonSignedArea(poly) < 0) poly = poly.reverse();
  const idx = buildFastPolygonIndex(poly);

  const contour = poly.map(([x, y]) => new THREE.Vector2(x, y));
  const baseTris = THREE.ShapeUtils.triangulateShape(contour, []);

  const verts: Pt2[] = poly.map((p) => [p[0], p[1]]);
  const isBoundaryVert: boolean[] = poly.map(() => true);
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const boundaryEdges = new Set<string>();
  for (let i = 0; i < poly.length; i++) {
    boundaryEdges.add(edgeKey(i, (i + 1) % poly.length));
  }

  let tris: Array<[number, number, number]> = baseTris.map(([a, b, c]) => {
    const pa = verts[a], pb = verts[b], pc = verts[c];
    return cross2(pa[0], pa[1], pb[0], pb[1], pc[0], pc[1]) >= 0 ? [a, b, c] : [a, c, b];
  });

  delaunayFlipInteriorEdges(verts, tris, boundaryEdges, 6);

  for (let pass = 0; pass < maxPasses; pass++) {
    const edgeMid = new Map<string, number>();

    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const edges: Array<[number, number]> = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [u, v] of edges) {
        const key = edgeKey(u, v);
        if (edgeMid.has(key)) continue;
        const pu = verts[u];
        const pv = verts[v];
        const len = Math.hypot(pv[0] - pu[0], pv[1] - pu[1]);
        const mx = (pu[0] + pv[0]) * 0.5;
        const my = (pu[1] + pv[1]) * 0.5;
        if (len > edgeTargetFn(mx, my)) {
          const id = verts.length;
          verts.push([mx, my]);
          const onBoundary = boundaryEdges.has(key);
          isBoundaryVert.push(onBoundary);
          if (onBoundary) {
            boundaryEdges.delete(key);
            boundaryEdges.add(edgeKey(u, id));
            boundaryEdges.add(edgeKey(id, v));
          }
          edgeMid.set(key, id);
        }
      }
    }

    if (edgeMid.size === 0) break;

    const nextTris: Array<[number, number, number]> = [];
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const mab = edgeMid.get(edgeKey(a, b));
      const mbc = edgeMid.get(edgeKey(b, c));
      const mca = edgeMid.get(edgeKey(c, a));
      const count = (mab !== undefined ? 1 : 0) + (mbc !== undefined ? 1 : 0) + (mca !== undefined ? 1 : 0);

      if (count === 0) {
        nextTris.push([a, b, c]);
      } else if (count === 3) {
        nextTris.push([a, mab!, mca!], [mab!, b, mbc!], [mca!, mbc!, c], [mab!, mbc!, mca!]);
      } else if (count === 1) {
        if (mab !== undefined) nextTris.push([a, mab, c], [mab, b, c]);
        else if (mbc !== undefined) nextTris.push([a, b, mbc], [a, mbc, c]);
        else nextTris.push([a, b, mca!], [mca!, b, c]);
      } else {
        if (mab === undefined) {
          nextTris.push([c, mca!, mbc!], [a, b, mbc!], [a, mbc!, mca!]);
        } else if (mbc === undefined) {
          nextTris.push([a, mab, mca!], [b, c, mca!], [b, mca!, mab]);
        } else {
          nextTris.push([b, mbc, mab], [c, a, mab], [c, mab, mbc]);
        }
      }
    }
    tris = nextTris;
    delaunayFlipInteriorEdges(verts, tris, boundaryEdges, 4);
  }

  const adj: number[][] = Array.from({ length: verts.length }, () => []);
  for (const [a, b, c] of tris) {
    adj[a].push(b, c);
    adj[b].push(a, c);
    adj[c].push(a, b);
  }
  for (let iter = 0; iter < 4; iter++) {
    const nextPos = verts.map((p) => [p[0], p[1]] as Pt2);
    for (let v = 0; v < verts.length; v++) {
      if (isBoundaryVert[v]) continue;
      const nb = adj[v];
      if (nb.length === 0) continue;
      let sx = 0;
      let sy = 0;
      for (let k = 0; k < nb.length; k++) {
        sx += verts[nb[k]][0];
        sy += verts[nb[k]][1];
      }
      const nx = sx / nb.length;
      const ny = sy / nb.length;
      if (fastPointInPolygon(nx, ny, idx)) {
        nextPos[v] = [lerp(verts[v][0], nx, 0.55), lerp(verts[v][1], ny, 0.55)];
      }
    }
    for (let v = 0; v < verts.length; v++) {
      if (!isBoundaryVert[v]) verts[v] = nextPos[v];
    }
  }

  delaunayFlipInteriorEdges(verts, tris, boundaryEdges, 5);

  const indices: number[] = [];
  for (const [a, b, c] of tris) {
    indices.push(a, b, c);
  }
  return { verts, indices, idx, isBoundaryVert };
}

function triangulateSmoothInterior(
  poly: Pt2[],
  _idx: FastPolygonIndex
): { verts: Pt2[]; indices: number[] } {
  const targetEdgeLen = (mx: number, my: number): number => {
    if (my > 945) return 6.8;
    if (Math.abs(mx) > 152 && my < 635) return 5.2;
    if (my > 710 && my <= 945 && Math.abs(mx) < 126) return 10.5;
    return 13.0;
  };
  const { verts, indices } = triangulateContinuousPolygon(poly, targetEdgeLen, 4);
  return { verts, indices };
}

// ============================================================================
// CAMPO ANATÔMICO CONTÍNUO DE VOLUME & ALTURA (ESCULTURA REAL POR LUZ & SOMBRA!)
// ============================================================================
const SKIN_BASE = hex('#efc2ae');
const SKIN_WARM_BLUSH = hex('#d97a66');
const SKIN_PEACH_SUB = hex('#e49c84');

function makeHandFingerAxes(side: 1 | -1): Pt2[][] {
  return [
    // Polegar
    [
      [side * 178, 594],
      [side * 172, 578],
      [side * 166.5, 562],
    ],
    // Indicador
    [
      [side * 190.5, 578],
      [side * 190, 553],
      [side * 189, 531],
    ],
    // Médio
    [
      [side * 198.5, 577],
      [side * 200, 550],
      [side * 200.5, 525],
    ],
    // Anelar
    [
      [side * 205.5, 577],
      [side * 208, 555],
      [side * 210, 535],
    ],
    // Mínimo
    [
      [side * 211.5, 581],
      [side * 215, 567],
      [side * 218.5, 551],
    ],
  ];
}
const FINGERS_L = makeHandFingerAxes(-1);
const FINGERS_R = makeHandFingerAxes(1);

/**
 * Espessura de volume 100% C1-suave por região anatômica (ZERO saltos `if/else`!).
 */
export function smoothMaxThickness(x: number, y: number): number {
  const ax = Math.abs(x);

  const wHead = smoothstep(946, 976, y);
  const wNeck = smoothstep(896, 922, y) * (1 - smoothstep(944, 968, y)) * (1 - smoothstep(26, 48, ax));
  const wLegs = 1 - smoothstep(530, 595, y);
  const wFeet = 1 - smoothstep(80, 145, y);

  let thick = 56; // tronco & quadril
  thick = lerp(thick, 39, wLegs);
  thick = lerp(thick, 22, wFeet);
  thick = lerp(thick, 22, wNeck);
  thick = lerp(thick, 43, wHead);

  // Braços & antebraços musculosos
  const wArm = smoothstep(92, 122, ax) * smoothstep(595, 650, y) * (1 - smoothstep(900, 935, y));
  thick = lerp(thick, 25, wArm);

  // Mãos & dedos
  const wHand = smoothstep(148, 172, ax) * (1 - smoothstep(615, 655, y));
  thick = lerp(thick, 8.5, wHand);

  return thick;
}

/**
 * Avalia a altura volumétrica anatômica `H(x, y)` com distância ASSINADA à silhueta.
 * Volume pronunciado para um JOGO DE LUZ E SOMBRA escultórico real em cabeça, rosto,
 * pescoço, clavículas, ombros/deltoides, bíceps, antebraços, mãos/5 dedos, busto,
 * abdômen, quadril, quadríceps, joelhos, panturrilhas e pés!
 */
export function evalAnatomicalHeight(x: number, y: number, idx: FastPolygonIndex): number {
  const ax = Math.abs(x);
  const sd = fastSignedDist(x, y, idx);
  const maxThick = smoothMaxThickness(x, y);

  const u = clamp(sd / maxThick, -0.35, 1.0);
  let h: number;
  if (u >= 0) {
    const s = 1 - u;
    h = (Math.sqrt(1.06 - s * s) - Math.sqrt(0.06)) * maxThick * 0.92;
  } else {
    const slopeAtZero = (1.0 / Math.sqrt(0.06)) * 0.42;
    h = u * slopeAtZero * maxThick * 0.92;
  }

  // 2. ESCULTURA FACIAL FORTICHE + ORELHAS + MANDÍBULA & QUEIXO (Y = 950..1100)
  if (y > 946) {
    const faceMask = smoothstep(950, 968, y);
    // Têmporas levemente planas + arco superciliar
    const browRidge = Math.exp(-Math.pow((y - 1054) / 7.5, 2)) * Math.exp(-Math.pow(ax / 31, 2));
    // Cavidades orbitais côncavas (dão sombra natural acima e abaixo dos olhos!)
    const orbit = Math.exp(-Math.pow((ax - 20.5) / 10.5, 2)) * Math.exp(-Math.pow((y - 1036) / 7.8, 2));
    const eyeball = Math.exp(-Math.pow((ax - 20.5) / 6.5, 2)) * Math.exp(-Math.pow((y - 1035.5) / 4.0, 2));
    // Maçãs do rosto altas e definidas (Arcane!) + plano sub-malar esculpido
    const cheekbone = Math.exp(-Math.pow((ax - 28.5) / 11.5, 2)) * Math.exp(-Math.pow((y - 1015) / 10.0, 2));
    const subMalar = Math.exp(-Math.pow((ax - 27.0) / 10.5, 2)) * Math.exp(-Math.pow((y - 993) / 10.0, 2));
    // Nariz fino com ponte reta e ponta arrebitada suave
    const noseLine = Math.exp(-Math.pow(ax / 4.6, 2));
    const noseBridge = smoothstep(1044, 1031, y) * smoothstep(1002, 1012, y);
    const noseTip = Math.exp(-Math.pow((y - 1009.5) / 4.4, 2)) * Math.exp(-Math.pow(ax / 5.5, 2));
    const alae = Math.exp(-Math.pow((ax - 5.2) / 2.8, 2)) * Math.exp(-Math.pow((y - 1007.2) / 2.6, 2));
    // Lábios esculpidos + sulco mentolabial + queixo definido
    const upperLip = Math.exp(-Math.pow(ax / 11.5, 2)) * Math.exp(-Math.pow((y - 990.8) / 2.8, 2));
    const lipCrease = Math.exp(-Math.pow(ax / 13.0, 2)) * Math.exp(-Math.pow((y - 987.2) / 1.4, 2));
    const lowerLip = Math.exp(-Math.pow(ax / 10.8, 2)) * Math.exp(-Math.pow((y - 983.4) / 3.4, 2));
    const mentolabial = Math.exp(-Math.pow(ax / 11.0, 2)) * Math.exp(-Math.pow((y - 976.5) / 3.6, 2));
    const chin = Math.exp(-Math.pow(ax / 11.5, 2)) * Math.exp(-Math.pow((y - 968.0) / 6.0, 2));
    // Quebra suave da mandíbula destacando o rosto sobre o pescoço recuado!
    const jawCurveY = 960.0 + Math.pow(ax / 28, 2) * 14.0;
    const headOverNeck = smoothstep(jawCurveY - 8.5, jawCurveY + 8.5, y) * Math.exp(-Math.pow(ax / 44, 2));
    // Escultura da concha interna da orelha (evita orelha chapada!)
    const earConcha = Math.exp(-Math.pow((ax - 47.5) / 3.5, 2)) * Math.exp(-Math.pow((y - 1029) / 8.5, 2));

    h +=
      headOverNeck * 5.8 -
      earConcha * 4.6 +
      faceMask *
        (browRidge * 4.2 -
          orbit * 8.5 +
          eyeball * 4.2 +
          cheekbone * 7.2 -
          subMalar * 4.2 +
          noseLine * noseBridge * 9.5 +
          noseTip * 12.2 +
          alae * 3.0 +
          upperLip * 4.8 -
          lipCrease * 3.4 +
          lowerLip * 5.8 -
          mentolabial * 4.2 +
          chin * 5.6);
  }

  // 3. PESCOÇO, ESTERNOCLEIDOMASTÓIDEO & CLAVÍCULAS (Y = 876..972)
  if (y > 876 && y < 972 && ax < 108) {
    const jawCurveY = 959.0 + Math.pow(ax / 28, 2) * 12.0;
    const subMental = Math.exp(-Math.pow((y - (jawCurveY - 5.5)) / 7.8, 2)) * Math.exp(-Math.pow(ax / 23, 2));
    const scmX = lerp(3.5, 18.5, clamp((y - 906) / 46, 0, 1));
    const scm =
      Math.exp(-Math.pow((ax - scmX) / 4.0, 2)) *
      smoothstep(900, 912, y) *
      smoothstep(956, 942, y);
    const notch = Math.exp(-Math.pow(ax / 9.2, 2)) * Math.exp(-Math.pow((y - 903) / 6.2, 2));
    const clvY = 905 + smoothstep(10, 92, ax) * 4.2;
    const clavicle =
      Math.exp(-Math.pow((y - clvY) / 4.2, 2)) *
      smoothstep(8, 22, ax) *
      smoothstep(102, 78, ax);
    const supraDip =
      Math.exp(-Math.pow((y - (clvY + 8.5)) / 5.5, 2)) *
      smoothstep(18, 34, ax) *
      smoothstep(88, 62, ax);

    h += -subMental * 10.5 + scm * 3.6 - notch * 6.5 + clavicle * 5.2 - supraDip * 4.2;
  }

  // 4. BUSTO, CAIXA TORÁCICA, ABDÔMEN & QUADRIL (Y = 550..908)
  if (y > 550 && y < 908 && ax < 120) {
    const bustL = Math.exp(-Math.pow((x + 40) / 28, 2)) * Math.exp(-Math.pow((y - 814) / 29, 2));
    const bustR = Math.exp(-Math.pow((x - 40) / 28, 2)) * Math.exp(-Math.pow((y - 814) / 29, 2));
    const sternum = Math.exp(-Math.pow(ax / 11, 2)) * Math.exp(-Math.pow((y - 822) / 34, 2));
    const underBustFold =
      Math.exp(-Math.pow((y - 782) / 7.5, 2)) * Math.exp(-Math.pow((ax - 39) / 26, 2));
    // Arcos costais + linha alba + reto abdominal + oblíquos + umbigo
    const ribArch =
      Math.exp(-Math.pow((y - (766 - ax * 0.25)) / 10, 2)) * smoothstep(14, 30, ax) * smoothstep(74, 54, ax);
    const lineaAlba =
      Math.exp(-Math.pow(ax / 7.5, 2)) * smoothstep(780, 745, y) * smoothstep(648, 682, y);
    const rectus =
      Math.exp(-Math.pow((ax - 21) / 17, 2)) * smoothstep(785, 745, y) * smoothstep(625, 675, y);
    const navel = Math.exp(-Math.pow(ax / 4.4, 2)) * Math.exp(-Math.pow((y - 676) / 5.4, 2));
    const lowerBelly = Math.exp(-Math.pow(ax / 34, 2)) * Math.exp(-Math.pow((y - 624) / 34, 2));
    const ingY = 574 + ax * 0.76;
    const inguinal =
      Math.exp(-Math.pow((y - ingY) / 6.5, 2)) * smoothstep(6, 18, ax) * smoothstep(84, 58, ax);

    h +=
      (bustL + bustR) * 23.0 -
      sternum * 7.8 -
      underBustFold * 7.5 +
      ribArch * 2.6 -
      lineaAlba * 3.4 +
      rectus * 5.0 -
      navel * 5.2 +
      lowerBelly * 5.4 -
      inguinal * 4.4;
  }

  // 5. OMBROS, DELTOIDES, BÍCEPS, ANTEBRAÇOS & MÃOS CONTÍNUAS
  if (ax > 82 && y > 510 && y < 922) {
    const deltoid = Math.exp(-Math.pow((ax - 112) / 26, 2)) * Math.exp(-Math.pow((y - 876) / 34, 2));
    const axillaFold = Math.exp(-Math.pow((ax - 91) / 11, 2)) * Math.exp(-Math.pow((y - 862) / 19, 2));
    const bicep = Math.exp(-Math.pow((ax - 127) / 20, 2)) * Math.exp(-Math.pow((y - 814) / 36, 2));
    const elbowCrease = Math.exp(-Math.pow((ax - 147) / 16, 2)) * Math.exp(-Math.pow((y - 753) / 11, 2));
    const forearm = Math.exp(-Math.pow((ax - 164) / 19, 2)) * Math.exp(-Math.pow((y - 702) / 38, 2));

    h += deltoid * 7.4 - axillaFold * 4.8 + bicep * 5.6 - elbowCrease * 3.0 + forearm * 5.4;

    if (y < 632 && ax > 152) {
      const fingers = x < 0 ? FINGERS_L : FINGERS_R;
      let fingerBump = 0;
      for (let f = 0; f < fingers.length; f++) {
        const res = distToPolyline(x, y, fingers[f]);
        const rFinger = lerp(4.2, 2.7, res.t);
        if (res.dist < rFinger * 1.45) {
          const k = clamp(1 - (res.dist / rFinger) * (res.dist / rFinger), 0, 1);
          fingerBump = Math.max(fingerBump, Math.sqrt(k) * 4.8);
        }
      }
      const thenar = Math.exp(-Math.pow((ax - 181) / 9.5, 2)) * Math.exp(-Math.pow((y - 594) / 12, 2));
      const hypothenar = Math.exp(-Math.pow((ax - 203) / 8.5, 2)) * Math.exp(-Math.pow((y - 594) / 12, 2));
      const palmHollow = Math.exp(-Math.pow((ax - 194) / 9, 2)) * Math.exp(-Math.pow((y - 590) / 10, 2));
      h += fingerBump + thenar * 4.2 + hypothenar * 2.8 - palmHollow * 3.0;
    }
  }

  // 6. COXAS, QUADRÍCEPS, JOELHOS, PANTURRILHAS & PÉS (Y = 55..588)
  if (y < 588 && ax < 116) {
    const legCx = lerp(52, 49, clamp((560 - y) / 480, 0, 1));
    const quad = Math.exp(-Math.pow((ax - (legCx + 4)) / 24, 2)) * Math.exp(-Math.pow((y - 472) / 68, 2));
    const vmo = Math.exp(-Math.pow((ax - (legCx - 12)) / 12, 2)) * Math.exp(-Math.pow((y - 394) / 22, 2));
    const patella = Math.exp(-Math.pow((ax - 51) / 12, 2)) * Math.exp(-Math.pow((y - 360) / 13, 2));
    const subPatella = Math.exp(-Math.pow((ax - 51) / 15, 2)) * Math.exp(-Math.pow((y - 340) / 8.5, 2));
    const tibia = Math.exp(-Math.pow((ax - 51) / 9, 2)) * smoothstep(340, 290, y) * smoothstep(138, 185, y);
    const calfMed = Math.exp(-Math.pow((ax - 36) / 13, 2)) * Math.exp(-Math.pow((y - 256) / 38, 2));
    const calfLat = Math.exp(-Math.pow((ax - 66) / 14, 2)) * Math.exp(-Math.pow((y - 294) / 38, 2));
    const ankleBone = Math.exp(-Math.pow((ax - 38) / 6, 2)) * Math.exp(-Math.pow((y - 134) / 7, 2));
    const instep = Math.exp(-Math.pow((ax - 47) / 15, 2)) * Math.exp(-Math.pow((y - 96) / 22, 2));

    h +=
      quad * 9.5 +
      vmo * 5.0 +
      patella * 7.2 -
      subPatella * 5.2 +
      tibia * 4.8 +
      calfMed * 6.8 +
      calfLat * 6.4 +
      ankleBone * 2.8 +
      instep * 6.2;
  }

  return h;
}

/**
 * Avalia a COR BASE DE PELE PINTADA e a OCLUSÃO AMBIENTE (AO) profunda nas dobras anatômicas.
 */
export function evalSkinBaseAndAO(x: number, y: number, idx: FastPolygonIndex): { col: RgbLin; ao: number } {
  const ax = Math.abs(x);
  let col: RgbLin = [...SKIN_BASE];
  let ao = 0;

  // Subtons quentes naturais (blush Fortiche nas maçãs, nariz, ombros, cotovelos, joelhos, mãos e pés!)
  const dCheek = Math.hypot((ax - 25) / 17, (y - 1012) / 11);
  const dNoseFlush = Math.hypot(ax / 9.5, (y - 1011) / 8);
  const dShoulder = Math.hypot((ax - 108) / 24, (y - 882) / 22);
  const dElbow = Math.hypot((ax - 146) / 15, (y - 753) / 14);
  const dKnee = Math.hypot((ax - 51) / 18, (y - 358) / 18);
  const dHandTip = y < 565 && ax > 160 ? clamp((565 - y) / 48, 0, 1) * 0.28 : 0;
  const dFootTip = y < 92 ? clamp((92 - y) / 36, 0, 1) * 0.22 : 0;

  const blushW = clamp(
    Math.exp(-dCheek * dCheek) * 0.46 +
      Math.exp(-dNoseFlush * dNoseFlush) * 0.28 +
      Math.exp(-dShoulder * dShoulder) * 0.24 +
      Math.exp(-dElbow * dElbow) * 0.18 +
      Math.exp(-dKnee * dKnee) * 0.30 +
      dHandTip +
      dFootTip,
    0,
    0.58
  );
  col = mix3(col, SKIN_WARM_BLUSH, blushW);

  const torsoWarm = Math.exp(-Math.pow((y - 780) / 120, 2)) * Math.exp(-Math.pow(ax / 90, 2)) * 0.18;
  col = mix3(col, SKIN_PEACH_SUB, torsoWarm);

  // OCLUSÃO AMBIENTE RICA (sombras de contato & dobras que esculpem a anatomia real!)
  // Sombra projetada da mandíbula/queixo sobre o pescoço!
  const jawCurveY = 959.0 + Math.pow(ax / 28, 2) * 12.0;
  ao += Math.exp(-Math.pow((y - (jawCurveY - 5.5)) / 9.5, 2)) * Math.exp(-Math.pow(ax / 23, 2)) * 0.68;
  // Concha interna das orelhas
  ao += Math.exp(-Math.pow((ax - 47.5) / 3.8, 2)) * Math.exp(-Math.pow((y - 1029) / 8.5, 2)) * 0.42;
  // Fosseta do pescoço + abaixo das clavículas + acima das clavículas
  ao += Math.exp(-Math.pow(ax / 9.5, 2)) * Math.exp(-Math.pow((y - 903) / 6.5, 2)) * 0.46;
  ao += Math.exp(-Math.pow((y - 898) / 5.5, 2)) * smoothstep(10, 24, ax) * smoothstep(96, 68, ax) * 0.34;
  ao += Math.exp(-Math.pow((y - 914) / 5.5, 2)) * smoothstep(18, 34, ax) * smoothstep(86, 60, ax) * 0.26;
  // Axilas + dobra anterior do ombro
  ao += Math.exp(-Math.pow((ax - 90) / 10, 2)) * Math.exp(-Math.pow((y - 862) / 17, 2)) * 0.58;
  // Sulco inframamário + vale esternal (busto com volume escultórico real!)
  ao += Math.exp(-Math.pow((y - 780) / 8.5, 2)) * Math.exp(-Math.pow((ax - 40) / 26, 2)) * 0.60;
  ao += Math.exp(-Math.pow(ax / 11, 2)) * Math.exp(-Math.pow((y - 818) / 28, 2)) * 0.24;
  // Dobra interna do cotovelo
  ao += Math.exp(-Math.pow((ax - 144) / 13, 2)) * Math.exp(-Math.pow((y - 753) / 8.5, 2)) * 0.26;
  // Umbigo + linha inguinal suave + interior superior das coxas
  ao += Math.exp(-Math.pow(ax / 4.8, 2)) * Math.exp(-Math.pow((y - 676) / 5.5, 2)) * 0.52;
  const ingY = 574 + ax * 0.76;
  ao += Math.exp(-Math.pow((y - ingY) / 6.5, 2)) * smoothstep(8, 20, ax) * smoothstep(82, 58, ax) * 0.24;
  ao += Math.exp(-Math.pow((y - 568) / 16, 2)) * Math.exp(-Math.pow(ax / 14, 2)) * 0.54;
  // Abaixo da patela (escultura real do joelho!)
  ao += Math.exp(-Math.pow((ax - 51) / 15, 2)) * Math.exp(-Math.pow((y - 340) / 9.0, 2)) * 0.34;
  // Oclusão facial (abaixo do nariz, abaixo do lábio inferior, cavidade orbital)
  ao += Math.exp(-Math.pow(ax / 7.5, 2)) * Math.exp(-Math.pow((y - 1004.2) / 3.0, 2)) * 0.50;
  ao += Math.exp(-Math.pow(ax / 10.5, 2)) * Math.exp(-Math.pow((y - 977.5) / 3.4, 2)) * 0.44;
  ao += Math.exp(-Math.pow((ax - 20.5) / 10.5, 2)) * Math.exp(-Math.pow((y - 1043) / 4.2, 2)) * 0.38;
  // Sombra suave entre os dedos na membrana interdigital e cova da palma
  if (y > 565 && y < 600 && ax > 172 && ax < 222) {
    ao += Math.exp(-Math.pow((y - 575) / 5.5, 2)) * 0.32;
    ao += Math.exp(-Math.pow((ax - 194) / 9, 2)) * Math.exp(-Math.pow((y - 590) / 10, 2)) * 0.22;
  }

  // Oclusão suave na virada extrema da silhueta (ajuda o volume a "virar" no espaço sem linha preta!)
  const sd = Math.max(0, fastSignedDist(x, y, idx));
  ao += (1 - smoothstep(0, 6.0, sd)) * 0.18;

  return { col, ao: clamp(ao, 0, 0.88) };
}

let _cachedAnatomy: AnatomyMeshData | null = null;

export function buildMayaContinuousAnatomyPaint(): AnatomyMeshData {
  if (_cachedAnatomy) return _cachedAnatomy;

  const poly = buildContinuousFemaleSilhouette();
  const idx = buildFastPolygonIndex(poly);
  const { verts, indices } = triangulateSmoothInterior(poly, idx);
  const vCount = verts.length;

  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const ao = new Float32Array(vCount);
  const relief = new Float32Array(vCount);

  const eps = 1.8;
  for (let i = 0; i < vCount; i++) {
    const [x, y] = verts[i];
    const h = evalAnatomicalHeight(x, y, idx);

    const hx1 = evalAnatomicalHeight(x + eps, y, idx);
    const hx0 = evalAnatomicalHeight(x - eps, y, idx);
    const hy1 = evalAnatomicalHeight(x, y + eps, idx);
    const hy0 = evalAnatomicalHeight(x, y - eps, idx);

    const dhdx = (hx1 - hx0) / (2 * eps);
    const dhdy = (hy1 - hy0) / (2 * eps);

    let nx = -dhdx;
    let ny = -dhdy;
    let nz = 1.0;
    const invLen = 1 / Math.hypot(nx, ny, nz);
    nx *= invLen;
    ny *= invLen;
    nz *= invLen;

    const { col, ao: aoVal } = evalSkinBaseAndAO(x, y, idx);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = 0;

    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;

    colors[i * 3] = col[0];
    colors[i * 3 + 1] = col[1];
    colors[i * 3 + 2] = col[2];

    ao[i] = aoVal;
    relief[i] = clamp(h / 60, 0, 1);
  }

  _cachedAnatomy = {
    positions,
    normals,
    colors,
    ao,
    relief,
    indices: new Uint32Array(indices),
    vertexCount: vCount,
    triangleCount: Math.floor(indices.length / 3),
  };
  return _cachedAnatomy;
}
