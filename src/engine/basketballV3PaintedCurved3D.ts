import * as THREE from 'three';
import {
  buildBasketballV3True3DHeadAndNeck,
  hexToLinearRgbV3,
  type ArticulatedV3Vertex3D,
  type BasketballV3LayerId,
  type BasketballV3PassRole,
  type CurvedFlowV3Triangle3D,
} from './basketballV3True3DHeadBuilder';

/**
 * Pipeline Procedural 360° em Curvas Pintadas — Jogador de Basquete V3 (Estilo Índigo).
 *
 * Princípios Inegociáveis (100% Pintura Antes da Malha — ZERO Marching Cubes / ZERO SDF "Boneco de Massinha"):
 *  1. Toda camada visual (corpo, sombras musculares, traços anatômicos, regata com viés dourado,
 *     bermuda com faixa lateral dourada, munhequeira, meias, tênis, faixa de cabeça e cabelo afro)
 *     é PINTADA em curvas 2D (`Pt2[][]`) decalcadas 1:1 sobre a folha frontal (`basketball_player_ref_sheet_1796772181539.jpg`).
 *  2. Cada curva pintada é triangulada diretamente com `THREE.ShapeUtils.triangulateShape` +
 *     bisseção adaptativa recursiva pela maior aresta (`subdivideWideCurvedTriangle`, zero T-junctions).
 *  3. Projeção Volumétrica C² Contínua (`dome = √(1 - (1 - tIn)²)`) com +22% de volume lateral atlético (Z),
 *     peitoral masculino plano-atlético (sem seios esféricos), arco inguinal masculino limpo (sem corte quadrado),
 *     punho contínuo sem degrau e 5 dedos separados no próprio contorno pintado (zero espinhos entre os dedos).
 *  4. Cabeça, rosto, olhos castanho-âmbar "Follow-Me", orelhas e pescoço cilíndrico-C rotacionável
 *     construídos por facetas pintadas + remesher Botsch-Kobbelt (`buildBasketballV3True3DHeadAndNeck`).
 */

export interface Pt2 {
  x: number;
  y: number;
}

export type BasketballV3ActionId =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'sit'
  | 'clapFront'
  | 'armsUp';

export interface BasketballV3ArticulationPose {
  armPose: number;     // -0.45..0.85
  fingerCurl: number;  // -0.25..1.0
  blink: number;       // 0..1.0
  mouthOpen: number;   // 0..1.0
  smile: number;       // -0.5..1.0
  eyeGazeX: number;    // -1.0..1.0
  headYaw?: number;    // -0.65..0.65 rad (rotação horizontal funcional do pescoço!)
  headPitch?: number;  // -0.35..0.35 rad (inclinação vertical funcional do pescoço!)
  action?: BasketballV3ActionId;
  actionTime?: number;
}

export interface BasketballV3PaintedMesh {
  triangles: CurvedFlowV3Triangle3D[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

interface CurveBuilder2D {
  pts: Pt2[];
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  quadTo(cx: number, cy: number, x: number, y: number, steps?: number): this;
  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number, steps?: number): this;
}

function createCurveBuilder(): CurveBuilder2D {
  return {
    pts: [],
    moveTo(x: number, y: number) {
      this.pts.push({ x, y });
      return this;
    },
    lineTo(x: number, y: number) {
      this.pts.push({ x, y });
      return this;
    },
    quadTo(cx: number, cy: number, x: number, y: number, steps = 8) {
      const p0 = this.pts[this.pts.length - 1] ?? { x, y };
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        this.pts.push({
          x: u * u * p0.x + 2 * u * t * cx + t * t * x,
          y: u * u * p0.y + 2 * u * t * cy + t * t * y,
        });
      }
      return this;
    },
    cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number, steps = 10) {
      const p0 = this.pts[this.pts.length - 1] ?? { x, y };
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        this.pts.push({
          x: u * u * u * p0.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x,
          y: u * u * u * p0.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y,
        });
      }
      return this;
    },
  };
}

function makeStrokedRibbonPolygon(centerline: Pt2[], halfWidth: number): Pt2[] {
  if (centerline.length < 2) return [];
  const leftSide: Pt2[] = [];
  const rightSide: Pt2[] = [];
  for (let i = 0; i < centerline.length; i++) {
    const pPrev = centerline[Math.max(0, i - 1)];
    const pNext = centerline[Math.min(centerline.length - 1, i + 1)];
    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const taper = i === 0 || i === centerline.length - 1 ? 0.55 : 1.0;
    const w = halfWidth * taper;
    leftSide.push({ x: centerline[i].x + nx * w, y: centerline[i].y + ny * w });
    rightSide.push({ x: centerline[i].x - nx * w, y: centerline[i].y - ny * w });
  }
  rightSide.reverse();
  return leftSide.concat(rightSide);
}

function makeEllipsePolygon(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad = 0,
  segments = 16
): Pt2[] {
  const pts: Pt2[] = [];
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }
  return pts;
}

// ============================================================================
// 1. SILHUETA PINTADA 1:1 DO CORPO MASCULINO ABAIXO DO PESCOÇO + 5 DEDOS LIMPOS
// ============================================================================

/**
 * Contorno pintado 1:1 do Braço Esquerdo do Jogador (`+X`, lado direito da tela)
 * descendo do trapézio/deltoide (`Y=1010`) até o punho contínuo (`Y=675`) e os 5 dedos
 * individuais separados (zero degrau no punho e zero teias/espinhos entre os dedos!).
 */
function buildPaintedLeftArmAndFiveFingersChain(sgn: 1 | -1): Pt2[] {
  const raw: Array<[number, number]> = [
    // Borda superior do trapézio -> ombro/deltoide (1:1 com a referência frontal)
    [66.0, 1026.0],
    [84.0, 1018.0],
    [104.0, 1006.0],
    [126.0, 994.0],
    [146.5, 982.0],
    [160.5, 968.0],
    [168.5, 948.0],
    [173.5, 926.0],
    // Bíceps / Tríceps externo
    [178.0, 908.0],
    [189.5, 886.0],
    [204.5, 858.0],
    // Cotovelo externo
    [224.0, 834.0],
    [237.5, 816.0],
    [250.5, 796.0],
    // Antebraço externo (braquiorradial) -> transição contínua e lisa pelo punho (sem degrau!)
    [263.5, 774.0],
    [275.5, 746.0],
    [285.5, 720.0],
    [294.5, 696.0],
    [301.5, 676.0],
    [310.5, 654.0],
    [321.0, 632.0],
    // 1. Dedo Mínimo (borda externa da mão descendo até a ponta)
    [332.0, 610.0],
    [340.5, 592.0],
    [343.5, 582.5],
    [341.0, 579.5],
    [336.5, 582.5],
    [329.5, 597.0],
    [323.5, 612.0],
    // 2. Dedo Anelar
    [332.5, 592.0],
    [341.0, 573.0],
    [343.5, 565.5],
    [340.0, 563.0],
    [335.0, 566.5],
    [326.5, 585.0],
    [318.0, 605.0],
    // 3. Dedo Médio
    [327.0, 584.0],
    [335.5, 565.5],
    [337.5, 558.5],
    [333.5, 556.5],
    [328.5, 560.5],
    [319.5, 580.0],
    [310.5, 603.0],
    // 4. Dedo Indicador
    [317.5, 585.0],
    [323.5, 569.5],
    [324.5, 563.5],
    [320.0, 562.5],
    [315.5, 567.0],
    [307.5, 587.0],
    [299.5, 612.0],
    // Curva da membrana do polegar -> 5. Polegar interno
    [295.0, 622.0],
    [291.5, 612.0],
    [289.5, 601.5],
    [286.0, 598.5],
    [282.0, 601.0],
    [281.5, 611.0],
    [283.0, 626.0],
    [279.0, 642.0],
    // Borda interna da palma -> punho interno contínuo (zero degrau!) -> antebraço interno -> axila
    [268.5, 660.0],
    [257.5, 676.0],
    [247.5, 696.0],
    [233.0, 720.0],
    [212.0, 746.0],
    [188.0, 775.0],
    [173.5, 800.0],
    [160.0, 825.0],
    [141.5, 855.0],
    [122.0, 885.0],
    [104.0, 912.0],
    [96.5, 926.0],
  ];

  const pts: Pt2[] = [];
  if (sgn === 1) {
    for (let i = 0; i < raw.length; i++) {
      pts.push({ x: raw[i][0], y: raw[i][1] });
    }
  } else {
    for (let i = raw.length - 1; i >= 0; i--) {
      pts.push({ x: -raw[i][0], y: raw[i][1] });
    }
  }
  return pts;
}

let _cachedV3BodyLoop: Pt2[] | null = null;

/**
 * Silhueta 100% Unificada e Soldada do Corpo Masculino abaixo do pescoço (`Y = 1030..82`):
 * Trapézio -> Braço Direito + 5 Dedos -> Flanco Direito -> Perna Direita -> Virilha Anatômica em Arco ->
 * Perna Esquerda -> Flanco Esquerdo -> Braço Esquerdo + 5 Dedos.
 */
export function buildV3WeldedBodySilhouetteLoop(): Pt2[] {
  if (_cachedV3BodyLoop) return _cachedV3BodyLoop;

  const loop: Pt2[] = [];

  // 1. Ponte superior do trapézio/colarinho cervical (`X = -66 -> +66`, `Y = 1026..1034`)
  loop.push(
    { x: -52.0, y: 1030.0 },
    { x: -34.0, y: 1034.0 },
    { x: 0.0, y: 1036.0 },
    { x: 34.0, y: 1034.0 },
    { x: 52.0, y: 1030.0 }
  );

  // 2. Braço Esquerdo (`+X`) + 5 Dedos separados
  const leftArm = buildPaintedLeftArmAndFiveFingersChain(1);
  for (let i = 0; i < leftArm.length; i++) loop.push(leftArm[i]);

  // 3. Flanco Esquerdo do Tronco (`+X`, axila Y=926 -> cintura Y=735 -> quadril Y=650) + Perna Esquerda (`+X`) até o tornozelo (`Y=150`)
  const leftTorsoAndLegOuter: Array<[number, number]> = [
    [98.5, 895.0],
    [96.5, 850.0],
    [94.0, 800.0],
    [96.5, 755.0],
    [93.0, 735.0],
    [96.0, 690.0],
    [104.0, 645.0],
    [109.0, 600.0],
    [113.0, 510.0],
    [114.5, 445.0],
    [112.4, 410.0],
    [119.0, 380.0],
    [128.0, 350.0],
    [130.6, 320.0],
    [126.4, 285.0],
    [121.5, 250.0],
    [119.0, 222.0],
    [120.5, 190.0],
    [124.0, 160.0],
  ];
  for (let i = 0; i < leftTorsoAndLegOuter.length; i++) {
    loop.push({ x: leftTorsoAndLegOuter[i][0], y: leftTorsoAndLegOuter[i][1] });
  }

  // 4. Base do tornozelo esquerdo -> face medial da perna esquerda subindo até o arco inguinal (`X=0, Y=628`)
  const leftLegInnerUpToGroin: Array<[number, number]> = [
    [77.0, 160.0],
    [72.5, 190.0],
    [71.0, 222.0],
    [65.2, 250.0],
    [57.0, 285.0],
    [49.6, 320.0],
    [48.7, 350.0],
    [48.0, 380.0],
    [43.0, 410.0],
    [38.8, 445.0],
    [35.0, 510.0],
    [26.0, 585.0],
    [16.0, 618.0],
    [7.5, 627.0],
    [0.0, 630.0],
    [-7.5, 627.0],
    [-16.0, 618.0],
  ];
  for (let i = 0; i < leftLegInnerUpToGroin.length; i++) {
    loop.push({ x: leftLegInnerUpToGroin[i][0], y: leftLegInnerUpToGroin[i][1] });
  }

  // 5. Face medial da perna direita (`-X`) descendo até o tornozelo direito (`Y=160`)
  for (let i = leftLegInnerUpToGroin.length - 4; i >= 0; i--) {
    loop.push({ x: -leftLegInnerUpToGroin[i][0], y: leftLegInnerUpToGroin[i][1] });
  }

  // 6. Face lateral da perna direita + flanco direito do tronco (`-X`) subindo até a axila (`Y=926`)
  for (let i = leftTorsoAndLegOuter.length - 1; i >= 0; i--) {
    loop.push({ x: -leftTorsoAndLegOuter[i][0], y: leftTorsoAndLegOuter[i][1] });
  }

  // 7. Braço Direito (`-X`) + 5 Dedos separados voltando até o trapézio (`X=-66, Y=1026`)
  const rightArm = buildPaintedLeftArmAndFiveFingersChain(-1);
  for (let i = 0; i < rightArm.length; i++) loop.push(rightArm[i]);

  _cachedV3BodyLoop = loop;
  return loop;
}

// ============================================================================
// 2. TRIANGULAÇÃO DE CURVAS PINTADAS SEM T-JUNCTIONS (PADRÃO ÍNDIGO)
// ============================================================================

function pointLineSegmentDistance(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpenChain(pts: Pt2[], epsilon: number): Pt2[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let index = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointLineSegmentDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpenChain(pts.slice(0, index + 1), epsilon);
    const right = rdpOpenChain(pts.slice(index), epsilon);
    return left.slice(0, left.length - 1).concat(right);
  }
  return [first, last];
}

function simplifyClosedLoopRDP(loop: Pt2[], epsilon: number): Pt2[] {
  if (loop.length <= 4 || epsilon <= 0) return loop;
  let iMin = 0;
  let iMax = 0;
  for (let i = 1; i < loop.length; i++) {
    if (loop[i].y < loop[iMin].y || (loop[i].y === loop[iMin].y && loop[i].x < loop[iMin].x)) {
      iMin = i;
    }
    if (loop[i].y > loop[iMax].y || (loop[i].y === loop[iMax].y && loop[i].x > loop[iMax].x)) {
      iMax = i;
    }
  }
  if (iMin === iMax) iMax = Math.floor(loop.length / 2);

  const chain1: Pt2[] = [];
  let idx = iMin;
  while (true) {
    chain1.push(loop[idx]);
    if (idx === iMax) break;
    idx = (idx + 1) % loop.length;
  }
  const chain2: Pt2[] = [];
  idx = iMax;
  while (true) {
    chain2.push(loop[idx]);
    if (idx === iMin) break;
    idx = (idx + 1) % loop.length;
  }
  const s1 = rdpOpenChain(chain1, epsilon);
  const s2 = rdpOpenChain(chain2, epsilon);
  const merged = s1.slice(0, s1.length - 1).concat(s2.slice(0, s2.length - 1));
  return merged.length >= 3 ? merged : loop;
}

function signedPolygonArea(pts: Pt2[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function pointInPolygon(pt: Pt2, poly: Pt2[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

interface BoundaryEdge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  lenSq: number;
}

function compileBoundaryEdges(loop: Pt2[]): BoundaryEdge[] {
  const edges: BoundaryEdge[] = [];
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) continue;
    edges.push({
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      minX: a.x < b.x ? a.x : b.x,
      maxX: a.x > b.x ? a.x : b.x,
      minY: a.y < b.y ? a.y : b.y,
      maxY: a.y > b.y ? a.y : b.y,
      lenSq,
    });
  }
  return edges;
}

function minDistanceToEdges(x: number, y: number, edges: BoundaryEdge[]): number {
  let bestSq = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const dxBox = x < e.minX ? e.minX - x : x > e.maxX ? x - e.maxX : 0;
    const dyBox = y < e.minY ? e.minY - y : y > e.maxY ? y - e.maxY : 0;
    if (dxBox * dxBox + dyBox * dyBox >= bestSq) continue;

    const ex = e.bx - e.ax;
    const ey = e.by - e.ay;
    let t = ((x - e.ax) * ex + (y - e.ay) * ey) / e.lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = e.ax + t * ex;
    const py = e.ay + t * ey;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

let _v3BodyBoundaryEdges: BoundaryEdge[] | null = null;

function getV3BodyBoundaryEdges(): BoundaryEdge[] {
  if (!_v3BodyBoundaryEdges) {
    _v3BodyBoundaryEdges = compileBoundaryEdges(
      simplifyClosedLoopRDP(buildV3WeldedBodySilhouetteLoop(), 0.65)
    );
  }
  return _v3BodyBoundaryEdges;
}

/**
 * Subdivisão Manifold com Arestas Compartilhadas (`edgeKey(u, v)`):
 * Garante que quando uma aresta compartilhada por dois triângulos excede o limite adaptativo,
 * AMBOS os triângulos são divididos exatamente pelo mesmo vértice médio — eliminando 100%
 * as T-junctions e os buracos brancos no braço, canela e roupas quando projetados em 3D!
 */
function evalLocalEdgeLimitV3(mx: number, my: number, maxEdgePx: number): number {
  const madx = Math.abs(mx);
  if (my < 670 && madx > 260) {
    return Math.min(maxEdgePx, 5.2);
  }
  if (my >= 670 && my <= 1015 && madx > 90) {
    return Math.min(maxEdgePx, 8.8);
  }
  if (my >= 600 && my <= 1020 && madx <= 115) {
    return Math.min(maxEdgePx, 9.8);
  }
  return maxEdgePx;
}

function subdivideManifold2DTriangulation(
  basePts: Pt2[],
  initialFaces: number[][],
  maxEdgePx: number
): Array<[Pt2, Pt2, Pt2]> {
  const pts: Pt2[] = basePts.map((p) => ({ x: p.x, y: p.y }));
  let faces: Array<[number, number, number]> = [];
  for (let i = 0; i < initialFaces.length; i++) {
    const f = initialFaces[i];
    if (f.length >= 3 && pts[f[0]] && pts[f[1]] && pts[f[2]]) {
      faces.push([f[0], f[1], f[2]]);
    }
  }
  if (maxEdgePx <= 0 || faces.length === 0) {
    return faces.map(([a, b, c]) => [pts[a], pts[b], pts[c]]);
  }

  const eKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);

  for (let pass = 0; pass < 5; pass++) {
    const splitMid = new Map<string, number>();

    const checkEdge = (u: number, v: number) => {
      if (u === v) return;
      const key = eKey(u, v);
      if (splitMid.has(key)) return;
      const pu = pts[u];
      const pv = pts[v];
      const d = Math.hypot(pv.x - pu.x, pv.y - pu.y);
      const mx = (pu.x + pv.x) * 0.5;
      const my = (pu.y + pv.y) * 0.5;
      const limit = evalLocalEdgeLimitV3(mx, my, maxEdgePx);
      if (d > limit) {
        const mIdx = pts.length;
        pts.push({ x: mx, y: my });
        splitMid.set(key, mIdx);
      }
    };

    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i];
      checkEdge(a, b);
      checkEdge(b, c);
      checkEdge(c, a);
    }

    if (splitMid.size === 0) break;

    const nextFaces: Array<[number, number, number]> = [];
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i];
      const mAB = splitMid.get(eKey(a, b));
      const mBC = splitMid.get(eKey(b, c));
      const mCA = splitMid.get(eKey(c, a));
      const cnt =
        (mAB !== undefined ? 1 : 0) +
        (mBC !== undefined ? 1 : 0) +
        (mCA !== undefined ? 1 : 0);

      if (cnt === 0) {
        nextFaces.push([a, b, c]);
      } else if (cnt === 3) {
        nextFaces.push(
          [a, mAB!, mCA!],
          [mAB!, b, mBC!],
          [mCA!, mBC!, c],
          [mAB!, mBC!, mCA!]
        );
      } else if (cnt === 2) {
        let v0 = a,
          v1 = b,
          v2 = c,
          m01 = mAB,
          m20 = mCA;
        if (mAB === undefined) {
          v0 = c;
          v1 = a;
          v2 = b;
          m01 = mCA;
          m20 = mBC;
        } else if (mCA === undefined) {
          v0 = b;
          v1 = c;
          v2 = a;
          m01 = mBC;
          m20 = mAB;
        }
        nextFaces.push([v0, m01!, m20!]);
        const d1 = Math.hypot(pts[m01!].x - pts[v2].x, pts[m01!].y - pts[v2].y);
        const d2 = Math.hypot(pts[m20!].x - pts[v1].x, pts[m20!].y - pts[v1].y);
        if (d1 <= d2) {
          nextFaces.push([m01!, v1, v2], [m01!, v2, m20!]);
        } else {
          nextFaces.push([m01!, v1, m20!], [v1, v2, m20!]);
        }
      } else {
        if (mAB !== undefined) {
          nextFaces.push([a, mAB, c], [mAB, b, c]);
        } else if (mBC !== undefined) {
          nextFaces.push([b, mBC, a], [mBC, c, a]);
        } else {
          nextFaces.push([c, mCA!, b], [mCA!, a, b]);
        }
      }
    }
    faces = nextFaces;
  }

  const out: Array<[Pt2, Pt2, Pt2]> = [];
  for (let i = 0; i < faces.length; i++) {
    const [a, b, c] = faces[i];
    out.push([pts[a], pts[b], pts[c]]);
  }
  return out;
}

export function triangulateV3PaintedCurvedLoops(
  rawLoops: Pt2[][],
  epsilon: number,
  maxEdgePx: number
): Array<[Pt2, Pt2, Pt2]> {
  const cleaned: Array<{ pts: Pt2[]; absArea: number; sample: Pt2 }> = [];

  for (let i = 0; i < rawLoops.length; i++) {
    const simp = simplifyClosedLoopRDP(rawLoops[i], epsilon);
    if (simp.length < 3) continue;
    const area = signedPolygonArea(simp);
    const absArea = Math.abs(area);
    if (absArea < 0.5) continue;
    cleaned.push({
      pts: simp,
      absArea,
      sample: simp[0],
    });
  }

  if (cleaned.length === 0) return [];
  cleaned.sort((a, b) => b.absArea - a.absArea);

  const n = cleaned.length;
  const parentIdx = new Int32Array(n).fill(-1);
  const depth = new Int32Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    let bestParent = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(cleaned[i].sample, cleaned[j].pts)) {
        bestParent = j;
        break;
      }
    }
    parentIdx[i] = bestParent;
    depth[i] = bestParent >= 0 ? depth[bestParent] + 1 : 0;
  }

  const triangles: Array<[Pt2, Pt2, Pt2]> = [];

  for (let i = 0; i < n; i++) {
    if (depth[i] % 2 !== 0) continue;

    const contourPts = cleaned[i].pts.slice();
    if (signedPolygonArea(contourPts) < 0) {
      contourPts.reverse();
    }

    const holesPts: Pt2[][] = [];
    for (let k = i + 1; k < n; k++) {
      if (parentIdx[k] === i && depth[k] === depth[i] + 1) {
        const hPts = cleaned[k].pts.slice();
        if (signedPolygonArea(hPts) > 0) {
          hPts.reverse();
        }
        holesPts.push(hPts);
      }
    }

    const contourVec = contourPts.map((p) => new THREE.Vector2(p.x, p.y));
    const holesVec = holesPts.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
    const allPts: Pt2[] = contourPts.slice();
    for (let h = 0; h < holesPts.length; h++) {
      for (let p = 0; p < holesPts[h].length; p++) {
        allPts.push(holesPts[h][p]);
      }
    }

    const faceIndices = THREE.ShapeUtils.triangulateShape(contourVec, holesVec);
    const manifoldTris = subdivideManifold2DTriangulation(allPts, faceIndices, maxEdgePx);
    for (let t = 0; t < manifoldTris.length; t++) {
      triangles.push(manifoldTris[t]);
    }
  }

  return triangles;
}

// ============================================================================
// 3. PROJEÇÃO VOLUMÉTRICA C² 360° (+22% VOLUME LATERAL ATLÉTICO, PEITO MASCULINO)
// ============================================================================

function isPointOnV3Arm(adx: number, y: number): boolean {
  if (y < 670) return adx > 250;
  if (y < 928) return adx > 97 + (928 - y) * 0.04;
  if (y <= 1010) return adx > 94;
  return false;
}

/**
 * Costura lateral 3D `Z_seam(x, y)` contínua ao longo de todo o corpo, braços e pernas.
 */
export function evaluateV3UnifiedSeamZ(x: number, y: number): number {
  const adx = Math.abs(x);
  if (isPointOnV3Arm(adx, y)) {
    // O braço desce do ombro (Z=-4) -> cotovelo (Z=-6) -> punho/mão levemente à frente (Z=+8..+11)
    if (y >= 820) {
      return -4.0 - 2.0 * smoothstep(975, 820, y);
    }
    return -6.0 + 16.0 * smoothstep(820, 620, y);
  }
  if (y >= 630) {
    return -2.0;
  }
  if (y >= 410) {
    // Coxa até o joelho (`Z = -2 -> +5`)
    return -2.0 + 7.0 * smoothstep(630, 410, y);
  }
  if (y >= 280) {
    // Joelho até o pico da panturrilha (`Z = +5 -> -10`)
    return 5.0 - 15.0 * smoothstep(410, 315, y);
  }
  // Canela e tornozelo (`Z = -10 -> -5`)
  return -10.0 + 5.0 * smoothstep(285, 160, y);
}

/**
 * Avalia a meia-largura local do tronco/membro para normalizar `tIn ∈ [0, 1]` sem quina no quadril.
 */
function evaluateV3LocalRadius(x: number, y: number): number {
  const adx = Math.abs(x);
  if (isPointOnV3Arm(adx, y)) {
    if (y < 635) return 11.5; // dedos separados e palma
    if (y < 705) return 23.5; // punho e munhequeira
    if (y < 835) return 35.5; // antebraço e cotovelo
    return 37.5; // bíceps e deltoide
  }
  if (y >= 630) {
    if (y > 995) return lerp(98.0, 56.0, smoothstep(995, 1034, y));
    return 96.0;
  }
  // Perna individual (coxa rx=41 -> joelho rx=35 -> panturrilha rx=40.5 -> tornozelo rx=24)
  if (y >= 410) return lerp(41.5, 34.8, smoothstep(600, 410, y));
  if (y >= 300) return lerp(34.8, 40.5, smoothstep(410, 320, y));
  return lerp(40.5, 24.0, smoothstep(300, 180, y));
}

function evaluateV3NormalizedInteriorT(x: number, y: number, minEdgeFloor = 0): number {
  const edges = getV3BodyBoundaryEdges();
  const rawDEdge = minDistanceToEdges(x, y, edges);
  const dEdge = minEdgeFloor > 0 ? Math.max(rawDEdge, minEdgeFloor) : rawDEdge;
  if (dEdge <= 1e-5) return 0;
  const localR = evaluateV3LocalRadius(x, y);
  return clamp(dEdge / Math.max(8.0, localR), 0, 1);
}

/**
 * Profundidade 3D Anterior (`+Z`) Unificada do Jogador V3 (+22% de volume atlético masculino,
 * peitoral masculino plano-esculpido sem seios esféricos, abdômen e membros).
 */
export function evaluateV3UnifiedAnteriorDepthZ(
  x: number,
  y: number,
  minEdgeFloor = 0
): number {
  const seamZ = evaluateV3UnifiedSeamZ(x, y);
  const tIn = evaluateV3NormalizedInteriorT(x, y, minEdgeFloor);
  if (tIn <= 1e-5) return seamZ;

  // Cúpula superelíptica atlética (mais cheia nas laterais para dar +22% de volume lateral sem parecer balão!)
  const dome = Math.pow(Math.max(0, 1 - Math.pow(1 - tIn, 2.25)), 0.46);
  const adx = Math.abs(x);

  // 1. Braços, punho contínuo e 5 dedos separados
  if (isPointOnV3Arm(adx, y)) {
    let armThick = 38.5;
    if (y < 632) {
      armThick = 9.5; // dedos
    } else if (y < 685) {
      armThick = lerp(11.5, 23.5, smoothstep(632, 685, y)); // palma -> punho
    } else if (y < 785) {
      armThick = lerp(23.5, 37.5, smoothstep(685, 775, y)); // antebraço
    } else {
      armThick = 38.5; // cotovelo, bíceps e deltoide (+22% volume Z)
    }
    return seamZ + armThick * dome;
  }

  // 2. Tronco Masculino Atlético (`Y = 630..1036`):
  // Peitoral masculino em placa quadrada/plana com sulco esternal sutil (ZERO seios redondos!)
  if (y >= 628) {
    let frontThick = 53.0;
    if (y >= 980) {
      frontThick = lerp(63.0, 39.0, smoothstep(980, 1034, y));
    } else if (y >= 865) {
      // Placa peitoral masculina ampla (+22% volume Z: zf chega a ~68..72)
      const pecBell = Math.sin(clamp((y - 865) / 115, 0, 1) * Math.PI);
      const sternalDip = adx < 16 ? 0.14 * (1 - adx / 16) * pecBell : 0;
      frontThick = 58.0 + 13.5 * pecBell * (1 - sternalDip);
    } else if (y >= 735) {
      // Costelas e abdômen atlético firme
      frontThick = lerp(54.0, 58.0, smoothstep(735, 865, y));
    } else {
      // Pelve masculina
      frontThick = 53.5;
    }
    return seamZ + frontThick * dome;
  }

  // 3. Coxas, Joelhos, Canelas e Tornozelos (`Y < 628`)
  let legFrontThick = 43.0;
  if (y >= 410) {
    legFrontThick = lerp(40.0, 45.0, smoothstep(410, 600, y));
  } else if (y >= 290) {
    legFrontThick = lerp(37.0, 40.0, smoothstep(290, 410, y));
  } else {
    legFrontThick = lerp(29.0, 37.0, smoothstep(160, 290, y));
  }
  return seamZ + legFrontThick * dome;
}

/**
 * Profundidade 3D Posterior (`-Z`) Unificada do Jogador V3 (+22% de volume dorsal,
 * trapézio, escápulas, lordose lombar, glúteos atléticos e panturrilhas).
 */
export function evaluateV3UnifiedPosteriorDepthZ(
  x: number,
  y: number,
  minEdgeFloor = 0
): number {
  const seamZ = evaluateV3UnifiedSeamZ(x, y);
  const tIn = evaluateV3NormalizedInteriorT(x, y, minEdgeFloor);
  if (tIn <= 1e-5) return seamZ;

  const dome = Math.pow(Math.max(0, 1 - Math.pow(1 - tIn, 2.25)), 0.46);
  const adx = Math.abs(x);

  if (isPointOnV3Arm(adx, y)) {
    let armBackThick = 37.5;
    if (y < 632) {
      armBackThick = 9.0;
    } else if (y < 685) {
      armBackThick = lerp(11.0, 22.5, smoothstep(632, 685, y));
    } else if (y < 785) {
      armBackThick = lerp(22.5, 36.5, smoothstep(685, 775, y));
    }
    return seamZ - armBackThick * dome;
  }

  if (y >= 628) {
    let backThick = 55.0;
    if (y >= 980) {
      backThick = lerp(61.0, 40.0, smoothstep(980, 1034, y));
    } else if (y >= 840) {
      // Dorsal / Latíssimo do dorso masculino forte
      const latBell = Math.sin(clamp((y - 840) / 140, 0, 1) * Math.PI);
      const spineGroove = adx < 15 ? 0.12 * (1 - adx / 15) : 0;
      backThick = 56.0 + 11.0 * latBell * (1 - spineGroove);
    } else if (y >= 735) {
      // Curva lombar atlética
      backThick = 52.0 + 4.0 * smoothstep(775, 840, y);
    } else {
      // Glúteos masculinos atléticos (`Y = 630..735`)
      const gluteBell = Math.sin(clamp((y - 628) / 108, 0, 1) * Math.PI);
      backThick = 54.0 + 10.5 * gluteBell;
    }
    return seamZ - backThick * dome;
  }

  // Posterior da coxa, joelho e panturrilha gastrocnêmia pronunciada (`Y = 280..375`)
  let legBackThick = 42.0;
  if (y >= 410) {
    legBackThick = lerp(38.0, 44.0, smoothstep(410, 600, y));
  } else if (y >= 260) {
    const calfBulge = Math.sin(clamp((y - 260) / 135, 0, 1) * Math.PI);
    legBackThick = 36.0 + 13.5 * calfBulge;
  } else {
    legBackThick = lerp(28.0, 36.0, smoothstep(160, 260, y));
  }
  return seamZ - legBackThick * dome;
}

// ============================================================================
// 4. CONSTRUÇÃO DE VÉRTICES ARTICULADOS (OMBROS, DEDOS, PESCOÇO E ROSTO)
// ============================================================================

function attachV3BodyRigWeights(
  v: ArticulatedV3Vertex3D,
  x: number,
  y: number,
  layer?: BasketballV3LayerId
): void {
  const adx = Math.abs(x);
  if (layer !== 'jersey' && layer !== 'shorts' && isPointOnV3Arm(adx, y)) {
    const side: -1 | 1 = x >= 0 ? 1 : -1;
    v.armSide = side;
    const shDist = Math.hypot(adx - 115, y - 970);
    v.armWeight = smoothstep(6, 52, shDist);

    // Pesos de articulação dos 5 dedos separados (`Y < 660, |X| > 272`)
    if (y < 660 && adx > 272) {
      const wristX = side * 280.0;
      const wristY = 674.0;
      const vx = x - wristX;
      const vy = wristY - y;
      const distFromWrist = Math.hypot(vx, vy);
      if (distFromWrist > 24) {
        const signedOutward = vx * side;
        const angleDeg = (Math.atan2(vy, signedOutward) * 180) / Math.PI;
        let fIdx: 0 | 1 | 2 | 3 | 4 = 2;
        if (signedOutward < 16) fIdx = 0; // Polegar
        else if (angleDeg > 66) fIdx = 1; // Indicador
        else if (angleDeg > 58) fIdx = 2; // Médio
        else if (angleDeg > 51) fIdx = 3; // Anelar
        else fIdx = 4;                    // Mínimo

        const knuckleDist = 36.0;
        const phalanxT = clamp((distFromWrist - knuckleDist) / 68.0, 0, 1);
        if (phalanxT > 0.02) {
          const kRatio = knuckleDist / Math.max(1, distFromWrist);
          const kx = wristX + vx * kRatio;
          const ky = wristY - vy * kRatio;
          v.fingerSide = side;
          v.fingerIdx = fIdx;
          v.phalanxWeight = phalanxT;
          v.knucklePivot = [kx, ky, evaluateV3UnifiedSeamZ(kx, ky)];
          v.curlAxis =
            fIdx === 0
              ? [0.25 * side, -0.82, 0.45]
              : [-0.45, -0.25 * side, 0.85 * side];
        }
      }
    }
  } else if (y < 670) {
    // Rigging das pernas, joelhos, bermuda, meias e tênis (`Y < 670`)
    const legSide: -1 | 1 = x >= 0 ? 1 : -1;
    v.legSide = legSide;
    v.legWeight = smoothstep(668, 595, y);
    v.shinWeight = smoothstep(425, 375, y);
  }

  // Peso de balanço e caimento dinâmico do tecido da Regata e da Bermuda (nosso estilo de roupa com movimento!)
  if (layer === 'jersey') {
    v.clothDrapeWeight = smoothstep(920, 720, y);
  } else if (layer === 'shorts') {
    v.clothDrapeWeight = smoothstep(680, 452, y);
  }
}

function buildV3PaintedBodyVertex3D(
  x: number,
  y: number,
  layer: BasketballV3LayerId,
  role: BasketballV3PassRole,
  sideSign: 1 | -1,
  extraBiasZ = 0
): ArticulatedV3Vertex3D {
  const minEdgeFloor = role !== 'base' ? 1.8 : 0;
  const roleOffset =
    role === 'base'
      ? 0
      : role === 'shade'
        ? 0.12
        : role === 'innerLine'
          ? 0.35
          : 0.45;

  const baseZ =
    sideSign === 1
      ? evaluateV3UnifiedAnteriorDepthZ(x, y, minEdgeFloor)
      : evaluateV3UnifiedPosteriorDepthZ(x, y, minEdgeFloor);

  const v: ArticulatedV3Vertex3D = {
    rest: [x, y, baseZ + sideSign * (roleOffset + extraBiasZ)],
  };
  attachV3BodyRigWeights(v, x, y, layer);
  return v;
}

/**
 * Projeta um ponto (x, y) de peça de vestuário (regata, bermuda, munhequeira, meia)
 * com perfil de tecido real:
 *  - A Regata (`jersey`) solta-se do corpo na barra inferior (`Y = 780 -> 722`) com caimento leve;
 *  - A Bermuda (`shorts`) entra sob a barra da regata no cós elástico (`Y = 726..704`) e abre com folga
 *    de tecido ao redor das coxas (`Y = 650 -> 452`), eliminando 100% o aspecto de bloco colado!
 */
function buildV3ConformalGarmentVertex3D(
  x: number,
  y: number,
  layer: BasketballV3LayerId,
  role: BasketballV3PassRole,
  sideSign: 1 | -1,
  baseClearance = 3.6,
  extraBiasZ = 0
): ArticulatedV3Vertex3D {
  const seamZ = evaluateV3UnifiedSeamZ(x, y);
  let bodyZ =
    sideSign === 1
      ? evaluateV3UnifiedAnteriorDepthZ(x, y, 1.4)
      : evaluateV3UnifiedPosteriorDepthZ(x, y, 1.4);

  // Na bermuda (`shorts`), o tecido faz ponte suave sobre o gancho central (`Y = 582..680`)
  if (layer === 'shorts' && y >= 575 && y <= 695 && Math.abs(x) < 42) {
    const bridgeT = (1 - Math.abs(x) / 42) * smoothstep(575, 632, y);
    const refZ =
      sideSign === 1
        ? evaluateV3UnifiedAnteriorDepthZ(x >= 0 ? 48 : -48, Math.max(y, 635), 2.0)
        : evaluateV3UnifiedPosteriorDepthZ(x >= 0 ? 48 : -48, Math.max(y, 635), 2.0);
    bodyZ = lerp(bodyZ, refZ, bridgeT * 0.88);
  }

  let fabricDrapeOffset = 0;
  if (layer === 'jersey') {
    // A regata tem folga positiva limpa sobre peito/costas e abre na barra sobre o cós da bermuda
    const hemFlare = smoothstep(820, 722, y);
    const foldWave = (0.5 + 0.5 * Math.sin(x * 0.14)) * 0.85 * hemFlare;
    fabricDrapeOffset = 1.65 + hemFlare * 2.1 + foldWave;
  } else if (layer === 'shorts') {
    // A bermuda envolve pelve e coxas com folga real positiva (zero z-fighting / pele vazando na frente)
    const waistTuck = smoothstep(698, 728, y);
    const legFlare = smoothstep(695, 452, y);
    const frontBridgeBoost = sideSign === 1 ? smoothstep(90, 0, Math.abs(x)) * 2.2 : 0.8;
    const pleatWave = (0.5 + 0.5 * Math.cos(x * 0.12)) * 1.15 * legFlare;
    fabricDrapeOffset = 3.8 - waistTuck * 1.1 + legFlare * 2.85 + frontBridgeBoost + pleatWave;
  }

  const roleOffset =
    role === 'base'
      ? 0
      : role === 'shade'
        ? 0.24
        : role === 'innerLine'
          ? 0.48
          : 0.64;
  const clearance = baseClearance + fabricDrapeOffset + roleOffset + extraBiasZ;

  let centerX = 0;
  if (layer === 'wristband') {
    centerX = (x >= 0 ? 1 : -1) * 274.0;
  } else if (layer === 'socks') {
    centerX = (x >= 0 ? 1 : -1) * 96.0;
  } else if (layer === 'shorts' && y < 605) {
    centerX = (x >= 0 ? 1 : -1) * 72.0 * smoothstep(605, 540, y);
  }

  const rx = x - centerX;
  const rz = bodyZ - seamZ;
  const rLen = Math.hypot(rx, rz);
  let nx = rLen > 1e-4 ? rx / rLen : 0;
  let nz = rLen > 1e-4 ? rz / rLen : sideSign;
  if (Math.abs(nz) < 0.55) {
    nz = sideSign * 0.55;
    nx = Math.sign(rx) * Math.sqrt(Math.max(0, 1 - nz * nz));
  }

  const v: ArticulatedV3Vertex3D = {
    rest: [x + nx * clearance, y, bodyZ + nz * clearance],
  };
  attachV3BodyRigWeights(v, x, y, layer);
  return v;
}

interface PaintedCurvedSpecV3 {
  layer: BasketballV3LayerId;
  role: BasketballV3PassRole;
  color: string;
  loops: Pt2[][];
  epsilon: number;
  maxEdgePx: number;
  sideSign: 1 | -1;
  isGarment?: boolean;
  baseClearance?: number;
  extraBiasZ?: number;
}

// ============================================================================
// 5. PASSES PINTADOS DE SOMBRA MUSCULAR E TRAÇOS ANATÔMICOS (ESTILO ÍNDIGO)
// ============================================================================

function buildV3PaintedBodyShadingAndLineSpecs(): PaintedCurvedSpecV3[] {
  const specs: PaintedCurvedSpecV3[] = [];
  const SHADE = '#9b5c36';
  const HIGHLIGHT = '#cf9062';
  const LINE = '#381f12';

  // Sombra da fúrcula esternal e clavículas no decote da regata (`Y = 1018..986`)
  const sternalShade = createCurveBuilder()
    .moveTo(-24, 1016)
    .quadTo(0, 992, 24, 1016, 8)
    .quadTo(0, 984, -24, 1016, 8).pts;
  specs.push({
    layer: 'bodySkin',
    role: 'shade',
    color: SHADE,
    loops: [sternalShade],
    epsilon: 0.4,
    maxEdgePx: 7,
    sideSign: 1,
    extraBiasZ: 0.15,
  });

  for (const s of [-1, 1] as const) {
    // Traço clavicular dentro da gola U
    const clavLine = createCurveBuilder()
      .moveTo(s * 8, 998)
      .quadTo(s * 24, 1003, s * 42, 1014, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: LINE,
      loops: [makeStrokedRibbonPolygon(clavLine, 0.9)],
      epsilon: 0.35,
      maxEdgePx: 6,
      sideSign: 1,
      extraBiasZ: 0.25,
    });

    // Sombra cel inferior do deltoide e cava axilar (`X = ±96..156, Y = 965..912`)
    const deltoidShade = createCurveBuilder()
      .moveTo(s * 97, 962)
      .quadTo(s * 124, 944, s * 154, 938, 7)
      .quadTo(s * 132, 916, s * 98, 922, 7)
      .lineTo(s * 97, 962).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: SHADE,
      loops: [deltoidShade],
      epsilon: 0.5,
      maxEdgePx: 9,
      sideSign: 1,
      extraBiasZ: 0.16,
    });

    // Brilho superior do deltoide (`X = ±108..156, Y = 995..950`)
    const deltoidHi = createCurveBuilder()
      .moveTo(s * 106, 992)
      .quadTo(s * 138, 982, s * 154, 956, 7)
      .quadTo(s * 130, 962, s * 106, 992, 7).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: HIGHLIGHT,
      loops: [deltoidHi],
      epsilon: 0.5,
      maxEdgePx: 9,
      sideSign: 1,
      extraBiasZ: 0.14,
    });

    // Traço anatômico do sulco deltoide-bíceps (exatamente como no desenho 2D!)
    const deltoidLine = createCurveBuilder()
      .moveTo(s * 101, 956)
      .quadTo(s * 125, 942, s * 146, 935, 7).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: LINE,
      loops: [makeStrokedRibbonPolygon(deltoidLine, 1.0)],
      epsilon: 0.4,
      maxEdgePx: 7,
      sideSign: 1,
      extraBiasZ: 0.28,
    });

    // Sombra medial do bíceps e fossa cubital (cotovelo `Y = 910..795`)
    const bicepInnerShade = createCurveBuilder()
      .moveTo(s * 106, 910)
      .quadTo(s * 138, 868, s * 172, 818, 8)
      .quadTo(s * 188, 816, s * 195, 830, 6)
      .quadTo(s * 155, 876, s * 116, 916, 8)
      .lineTo(s * 106, 910).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: SHADE,
      loops: [bicepInnerShade],
      epsilon: 0.55,
      maxEdgePx: 10,
      sideSign: 1,
      extraBiasZ: 0.16,
    });

    // Traço da dobra do cotovelo e linha do antebraço (`Y = 835..735`)
    const elbowCrease = createCurveBuilder()
      .moveTo(s * 174, 826)
      .quadTo(s * 194, 816, s * 212, 824, 6)
      .quadTo(s * 228, 782, s * 246, 742, 7).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: LINE,
      loops: [makeStrokedRibbonPolygon(elbowCrease, 0.95)],
      epsilon: 0.4,
      maxEdgePx: 8,
      sideSign: 1,
      extraBiasZ: 0.28,
    });

    // Sombra da patela (joelho `Y = 438..385`) e gastrocnêmio (panturrilha `Y = 365..245`)
    const kneeShade = createCurveBuilder()
      .moveTo(s * 54, 434)
      .quadTo(s * 78, 418, s * 100, 434, 6)
      .quadTo(s * 96, 392, s * 77, 386, 6)
      .quadTo(s * 56, 392, s * 54, 434, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: SHADE,
      loops: [kneeShade],
      epsilon: 0.5,
      maxEdgePx: 8,
      sideSign: 1,
      extraBiasZ: 0.16,
    });

    const kneeLine = createCurveBuilder()
      .moveTo(s * 60, 402)
      .quadTo(s * 77, 392, s * 94, 402, 6).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'innerLine',
      color: LINE,
      loops: [makeStrokedRibbonPolygon(kneeLine, 0.95)],
      epsilon: 0.35,
      maxEdgePx: 7,
      sideSign: 1,
      extraBiasZ: 0.28,
    });

    // Sombra interna da panturrilha e canela (`Y = 372..230`)
    const calfShade = createCurveBuilder()
      .moveTo(s * 52, 372)
      .quadTo(s * 50, 320, s * 69, 232, 8)
      .lineTo(s * 83, 232)
      .quadTo(s * 68, 315, s * 68, 372, 8)
      .lineTo(s * 52, 372).pts;
    specs.push({
      layer: 'bodySkin',
      role: 'shade',
      color: SHADE,
      loops: [calfShade],
      epsilon: 0.55,
      maxEdgePx: 10,
      sideSign: 1,
      extraBiasZ: 0.16,
    });
  }

  return specs;
}

// ============================================================================
// 6. REGATA (JERSEY), BERMUDA (SHORTS), MUNHEQUEIRA E MEIAS PINTADAS 1:1
// ============================================================================

function buildV3PaintedUniformSpecs(): PaintedCurvedSpecV3[] {
  const specs: PaintedCurvedSpecV3[] = [];

  const NAVY_BASE = '#26344e';
  const NAVY_BACK = '#202c43';
  const NAVY_SHADE = '#1a2438';
  const NAVY_HI = '#324464';
  const NAVY_DARK_LINE = '#101726';
  const GOLD_TRIM = '#e7bd56';
  const GOLD_SIDE = '#d6ab45';

  // --- A. REGATA (JERSEY) 1:1 COM GOLA U (Y=1030->980), CAVAS VERTICAIS (X=±95) E BARRA (Y=715) ---
  const jerseyFrontLoop = createCurveBuilder()
    .moveTo(-53.0, 1030.0)
    .quadTo(-30.0, 981.0, 0.0, 980.0, 10)
    .quadTo(30.0, 981.0, 53.0, 1030.0, 10)
    .lineTo(76.0, 1021.0)
    .lineTo(93.5, 1009.0)
    .quadTo(92.0, 955.0, 97.5, 912.0, 8)
    .lineTo(99.0, 885.0)
    .lineTo(94.5, 800.0)
    .lineTo(96.5, 750.0)
    .lineTo(93.5, 715.0)
    .quadTo(0.0, 711.0, -93.5, 715.0, 10)
    .lineTo(-96.5, 750.0)
    .lineTo(-94.5, 800.0)
    .lineTo(-99.0, 885.0)
    .quadTo(-92.0, 955.0, -93.5, 1009.0, 8)
    .lineTo(-76.0, 1021.0)
    .lineTo(-53.0, 1030.0).pts;

  specs.push(
    {
      layer: 'jersey',
      role: 'base',
      color: NAVY_BASE,
      loops: [jerseyFrontLoop],
      epsilon: 0.45,
      maxEdgePx: 11,
      sideSign: 1,
      isGarment: true,
      baseClearance: 3.8,
    },
    {
      layer: 'jersey',
      role: 'base',
      color: NAVY_BACK,
      loops: [jerseyFrontLoop],
      epsilon: 0.45,
      maxEdgePx: 11,
      sideSign: -1,
      isGarment: true,
      baseClearance: 3.8,
    }
  );

  // Viés Dourado da Gola U (`Y = 1030..980` com espessura 1:1 de 7.5 unidades)
  const collarGoldLoop = createCurveBuilder()
    .moveTo(-54.0, 1030.5)
    .quadTo(-30.0, 981.0, 0.0, 980.0, 12)
    .quadTo(30.0, 981.0, 54.0, 1030.5, 12)
    .lineTo(61.5, 1027.2)
    .quadTo(34.0, 972.0, 0.0, 971.0, 12)
    .quadTo(-34.0, 972.0, -61.5, 1027.2, 12)
    .lineTo(-54.0, 1030.5).pts;
  specs.push(
    {
      layer: 'jersey',
      role: 'shade',
      color: GOLD_TRIM,
      loops: [collarGoldLoop],
      epsilon: 0.3,
      maxEdgePx: 7,
      sideSign: 1,
      isGarment: true,
      baseClearance: 3.8,
      extraBiasZ: 0.35,
    },
    {
      layer: 'jersey',
      role: 'shade',
      color: GOLD_TRIM,
      loops: [collarGoldLoop],
      epsilon: 0.3,
      maxEdgePx: 7,
      sideSign: -1,
      isGarment: true,
      baseClearance: 3.8,
      extraBiasZ: 0.35,
    }
  );

  // Viés Dourado das Cavas + Painel Lateral Dourado da Regata + Dobras do Peito/Abdômen
  for (const s of [-1, 1] as const) {
    const armholeGold = createCurveBuilder()
      .moveTo(s * 93.8, 1009.0)
      .quadTo(s * 91.5, 955.0, s * 98.5, 892.0, 10)
      .lineTo(s * 99.2, 742.0)
      .lineTo(s * 91.2, 742.0)
      .lineTo(s * 90.8, 892.0)
      .quadTo(s * 84.5, 955.0, s * 86.2, 1013.0, 10)
      .lineTo(s * 93.8, 1009.0).pts;

    specs.push(
      {
        layer: 'jersey',
        role: 'shade',
        color: GOLD_TRIM,
        loops: [armholeGold],
        epsilon: 0.35,
        maxEdgePx: 8,
        sideSign: 1,
        isGarment: true,
        baseClearance: 3.8,
        extraBiasZ: 0.35,
      },
      {
        layer: 'jersey',
        role: 'shade',
        color: GOLD_SIDE,
        loops: [armholeGold],
        epsilon: 0.35,
        maxEdgePx: 8,
        sideSign: -1,
        isGarment: true,
        baseClearance: 3.8,
        extraBiasZ: 0.35,
      }
    );

    // Sombra peitoral e dobras horizontais na barriga da regata (exatamente como no desenho 2D!)
    const pecClothFold = createCurveBuilder()
      .moveTo(s * 14, 892)
      .quadTo(s * 54, 882, s * 86, 902, 7)
      .quadTo(s * 54, 870, s * 14, 882, 7)
      .lineTo(s * 14, 892).pts;
    specs.push({
      layer: 'jersey',
      role: 'shade',
      color: NAVY_SHADE,
      loops: [pecClothFold],
      epsilon: 0.4,
      maxEdgePx: 8,
      sideSign: 1,
      isGarment: true,
      baseClearance: 3.8,
      extraBiasZ: 0.25,
    });
  }

  // Brilho peitoral superior da regata
  const chestHiLoop = createCurveBuilder()
    .moveTo(-64, 962)
    .quadTo(0, 950, 64, 962, 8)
    .quadTo(52, 916, 0, 912, 8)
    .quadTo(-52, 916, -64, 962, 8).pts;
  specs.push({
    layer: 'jersey',
    role: 'shade',
    color: NAVY_HI,
    loops: [chestHiLoop],
    epsilon: 0.5,
    maxEdgePx: 10,
    sideSign: 1,
    isGarment: true,
    baseClearance: 3.8,
    extraBiasZ: 0.2,
  });

  // Dobras do tecido acima do cós (`Y = 762..722`)
  const waistDrapeShade = createCurveBuilder()
    .moveTo(-84, 756)
    .quadTo(0, 742, 84, 756, 8)
    .lineTo(86, 720)
    .quadTo(0, 715, -86, 720, 8)
    .lineTo(-84, 756).pts;
  specs.push({
    layer: 'jersey',
    role: 'shade',
    color: NAVY_SHADE,
    loops: [waistDrapeShade],
    epsilon: 0.45,
    maxEdgePx: 9,
    sideSign: 1,
    isGarment: true,
    baseClearance: 3.8,
    extraBiasZ: 0.25,
  });

  // --- B. BERMUDA (SHORTS) 1:1 (Y=740..452, FENDA ENTREPERNAS Y=582..452) ---
  const shortsLoop = createCurveBuilder()
    .moveTo(-94.2, 740.0)
    .lineTo(94.2, 740.0)
    .lineTo(93.8, 714.0)
    .lineTo(101.2, 690.0)
    .lineTo(109.5, 650.0)
    .lineTo(116.8, 605.0)
    .lineTo(122.6, 565.0)
    .lineTo(127.6, 525.0)
    .lineTo(134.2, 485.0)
    .lineTo(139.8, 452.0)
    .quadTo(78.0, 448.0, 16.5, 452.0, 8)
    .lineTo(13.0, 485.0)
    .lineTo(8.8, 525.0)
    .lineTo(4.2, 565.0)
    .lineTo(0.0, 586.0)
    .lineTo(-4.2, 565.0)
    .lineTo(-8.8, 525.0)
    .lineTo(-13.0, 485.0)
    .lineTo(-16.5, 452.0)
    .quadTo(-78.0, 448.0, -139.8, 452.0, 8)
    .lineTo(-134.2, 485.0)
    .lineTo(-127.6, 525.0)
    .lineTo(-122.6, 565.0)
    .lineTo(-116.8, 605.0)
    .lineTo(-109.5, 650.0)
    .lineTo(-101.2, 690.0)
    .lineTo(-93.8, 714.0)
    .lineTo(-94.2, 740.0).pts;

  specs.push(
    {
      layer: 'shorts',
      role: 'base',
      color: NAVY_BASE,
      loops: [shortsLoop],
      epsilon: 0.45,
      maxEdgePx: 11,
      sideSign: 1,
      isGarment: true,
      baseClearance: 4.5,
    },
    {
      layer: 'shorts',
      role: 'base',
      color: NAVY_BACK,
      loops: [shortsLoop],
      epsilon: 0.45,
      maxEdgePx: 11,
      sideSign: -1,
      isGarment: true,
      baseClearance: 4.5,
    }
  );

  // Cós elástico da bermuda (`Y = 740..714`)
  const waistbandLoop = createCurveBuilder()
    .moveTo(-94.4, 740.0)
    .lineTo(94.4, 740.0)
    .lineTo(94.0, 714.0)
    .lineTo(-94.0, 714.0)
    .lineTo(-94.4, 740.0).pts;
  specs.push(
    {
      layer: 'shorts',
      role: 'shade',
      color: NAVY_SHADE,
      loops: [waistbandLoop],
      epsilon: 0.35,
      maxEdgePx: 9,
      sideSign: 1,
      isGarment: true,
      baseClearance: 4.5,
      extraBiasZ: 0.3,
    },
    {
      layer: 'shorts',
      role: 'shade',
      color: NAVY_SHADE,
      loops: [waistbandLoop],
      epsilon: 0.35,
      maxEdgePx: 9,
      sideSign: -1,
      isGarment: true,
      baseClearance: 4.5,
      extraBiasZ: 0.3,
    }
  );

  // Faixas Douradas Laterais + Barras Inferiores Douradas da Bermuda (`Y = 714..452`)
  for (const s of [-1, 1] as const) {
    const sideGoldStripe = createCurveBuilder()
      .moveTo(s * 93.8, 714.0)
      .lineTo(s * 101.2, 690.0)
      .lineTo(s * 109.5, 650.0)
      .lineTo(s * 116.8, 605.0)
      .lineTo(s * 122.6, 565.0)
      .lineTo(s * 127.6, 525.0)
      .lineTo(s * 134.2, 485.0)
      .lineTo(s * 139.8, 452.0)
      .lineTo(s * 123.5, 452.0)
      .lineTo(s * 118.5, 485.0)
      .lineTo(s * 112.5, 525.0)
      .lineTo(s * 108.0, 565.0)
      .lineTo(s * 102.5, 605.0)
      .lineTo(s * 96.0, 650.0)
      .lineTo(s * 88.5, 690.0)
      .lineTo(s * 82.0, 714.0)
      .lineTo(s * 93.8, 714.0).pts;

    const hemGoldTrim = createCurveBuilder()
      .moveTo(s * 139.8, 466.5)
      .quadTo(s * 78.0, 462.5, s * 16.0, 466.5, 8)
      .lineTo(s * 16.5, 452.0)
      .quadTo(s * 78.0, 448.0, s * 139.8, 452.0, 8)
      .lineTo(s * 139.8, 466.5).pts;

    for (const sign of [1, -1] as const) {
      specs.push(
        {
          layer: 'shorts',
          role: 'shade',
          color: GOLD_TRIM,
          loops: [sideGoldStripe],
          epsilon: 0.35,
          maxEdgePx: 8,
          sideSign: sign,
          isGarment: true,
          baseClearance: 4.5,
          extraBiasZ: 0.42,
        },
        {
          layer: 'shorts',
          role: 'shade',
          color: GOLD_TRIM,
          loops: [hemGoldTrim],
          epsilon: 0.35,
          maxEdgePx: 8,
          sideSign: sign,
          isGarment: true,
          baseClearance: 4.5,
          extraBiasZ: 0.45,
        }
      );
    }

    // Sombra interna das pernas da bermuda e vincos do gancho (`Y = 665..468`)
    const shortsInnerFold = createCurveBuilder()
      .moveTo(s * 3.0, 650.0)
      .lineTo(s * 34.0, 595.0)
      .lineTo(s * 42.0, 468.0)
      .lineTo(s * 16.0, 468.0)
      .lineTo(s * 4.2, 565.0)
      .lineTo(0.0, 586.0)
      .lineTo(s * 3.0, 650.0).pts;
    specs.push({
      layer: 'shorts',
      role: 'shade',
      color: NAVY_SHADE,
      loops: [shortsInnerFold],
      epsilon: 0.4,
      maxEdgePx: 9,
      sideSign: 1,
      isGarment: true,
      baseClearance: 4.5,
      extraBiasZ: 0.28,
    });
  }

  // Costura central da braguilha da bermuda
  const flySeam = createCurveBuilder()
    .moveTo(0, 714)
    .lineTo(0, 586).pts;
  specs.push({
    layer: 'shorts',
    role: 'innerLine',
    color: NAVY_DARK_LINE,
    loops: [makeStrokedRibbonPolygon(flySeam, 1.1)],
    epsilon: 0.3,
    maxEdgePx: 8,
    sideSign: 1,
    isGarment: true,
    baseClearance: 4.5,
    extraBiasZ: 0.55,
  });

  // --- C. MUNHEQUEIRA BRANCA NO PULSO ESQUERDO (`+X`, Y = 716..675) ---
  const wristbandLoop = createCurveBuilder()
    .moveTo(234.0, 717.0)
    .lineTo(286.5, 717.0)
    .lineTo(302.0, 675.0)
    .lineTo(256.5, 675.0)
    .lineTo(234.0, 717.0).pts;
  const wristbandShade = createCurveBuilder()
    .moveTo(234.0, 717.0)
    .lineTo(252.0, 717.0)
    .lineTo(271.0, 675.0)
    .lineTo(256.5, 675.0)
    .lineTo(234.0, 717.0).pts;

  for (const sign of [1, -1] as const) {
    specs.push(
      {
        layer: 'wristband',
        role: 'base',
        color: '#f5f4f0',
        loops: [wristbandLoop],
        epsilon: 0.3,
        maxEdgePx: 6,
        sideSign: sign,
        isGarment: true,
        baseClearance: 2.6,
      },
      {
        layer: 'wristband',
        role: 'shade',
        color: '#cfd4de',
        loops: [wristbandShade],
        epsilon: 0.3,
        maxEdgePx: 6,
        sideSign: sign,
        isGarment: true,
        baseClearance: 2.6,
        extraBiasZ: 0.25,
      }
    );
  }

  // --- D. MEIAS ESPORTIVAS CINZAS (`Y = 224..160`) ---
  for (const s of [-1, 1] as const) {
    const sockLoop = createCurveBuilder()
      .moveTo(s * 70.5, 224.0)
      .quadTo(s * 95.0, 221.0, s * 119.5, 224.0, 6)
      .lineTo(s * 124.5, 160.0)
      .lineTo(s * 76.5, 160.0)
      .lineTo(s * 70.5, 224.0).pts;
    const sockInnerShade = createCurveBuilder()
      .moveTo(s * 70.5, 224.0)
      .lineTo(s * 86.0, 222.5)
      .lineTo(s * 91.0, 160.0)
      .lineTo(s * 76.5, 160.0)
      .lineTo(s * 70.5, 224.0).pts;

    for (const sign of [1, -1] as const) {
      specs.push(
        {
          layer: 'socks',
          role: 'base',
          color: '#7d8693',
          loops: [sockLoop],
          epsilon: 0.35,
          maxEdgePx: 7,
          sideSign: sign,
          isGarment: true,
          baseClearance: 2.5,
        },
        {
          layer: 'socks',
          role: 'shade',
          color: '#636c79',
          loops: [sockInnerShade],
          epsilon: 0.35,
          maxEdgePx: 7,
          sideSign: sign,
          isGarment: true,
          baseClearance: 2.5,
          extraBiasZ: 0.25,
        }
      );
    }
  }

  return specs;
}

// ============================================================================
// 7. FECHAMENTO MANIFOLD 360° DAS LATERAIS DA REGATA, BERMUDA, MUNHEQUEIRA E MEIAS
// ============================================================================

function appendV3ClosedLateralWrapStrip(
  outTriangles: CurvedFlowV3Triangle3D[],
  layer: BasketballV3LayerId,
  role: BasketballV3PassRole,
  hexColor: string,
  samples: Array<{ x: number; y: number }>,
  baseClearance: number,
  extraBiasZ = 0
): void {
  const colorLin = hexToLinearRgbV3(hexColor);
  for (let i = 0; i < samples.length - 1; i++) {
    const s0 = samples[i];
    const s1 = samples[i + 1];
    const f0 = buildV3ConformalGarmentVertex3D(s0.x, s0.y, layer, role, 1, baseClearance, extraBiasZ);
    const f1 = buildV3ConformalGarmentVertex3D(s1.x, s1.y, layer, role, 1, baseClearance, extraBiasZ);
    const b0 = buildV3ConformalGarmentVertex3D(s0.x, s0.y, layer, role, -1, baseClearance, extraBiasZ);
    const b1 = buildV3ConformalGarmentVertex3D(s1.x, s1.y, layer, role, -1, baseClearance, extraBiasZ);

    // Subdivide a ponte lateral em 4 colunas curvas ao redor do flanco para zero quina em 45°/90°!
    const COLS = 4;
    const seamZ0 = evaluateV3UnifiedSeamZ(s0.x, s0.y);
    const seamZ1 = evaluateV3UnifiedSeamZ(s1.x, s1.y);
    const signX = s0.x >= 0 ? 1 : -1;
    const outBulge = baseClearance + 2.2;

    const rowPt = (
      vf: ArticulatedV3Vertex3D,
      vb: ArticulatedV3Vertex3D,
      seamZ: number,
      c: number
    ): ArticulatedV3Vertex3D => {
      if (c === 0) return vf;
      if (c === COLS) return vb;
      const u = c / COLS;
      const sinU = Math.sin(u * Math.PI);
      const x = lerp(vf.rest[0], vb.rest[0], u) + signX * outBulge * sinU;
      const y = lerp(vf.rest[1], vb.rest[1], u);
      const z = lerp(vf.rest[2], vb.rest[2], u) * (1 - 0.15 * sinU) + seamZ * 0.15 * sinU;
      const v: ArticulatedV3Vertex3D = { rest: [x, y, z] };
      attachV3BodyRigWeights(v, x, y, layer);
      return v;
    };

    for (let c = 0; c < COLS; c++) {
      const p00 = rowPt(f0, b0, seamZ0, c);
      const p01 = rowPt(f0, b0, seamZ0, c + 1);
      const p10 = rowPt(f1, b1, seamZ1, c);
      const p11 = rowPt(f1, b1, seamZ1, c + 1);
      outTriangles.push(
        { a: p00, b: p10, c: p11, layer, role, colorLin },
        { a: p00, b: p11, c: p01, layer, role, colorLin }
      );
    }
  }
}

function appendAllV3Garment360LateralWraps(outTriangles: CurvedFlowV3Triangle3D[]): void {
  const GOLD = '#e5ba52';
  const NAVY = '#202c43';

  for (const s of [-1, 1] as const) {
    // 1. Fechamento lateral 360° da Regata (painel dourado lateral Y=895..715 e alças Y=1030..1009)
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'jersey',
      'shade',
      GOLD,
      [
        { x: s * 98.5, y: 892 },
        { x: s * 96.5, y: 845 },
        { x: s * 94.5, y: 800 },
        { x: s * 96.5, y: 750 },
        { x: s * 93.5, y: 715 },
      ],
      3.8,
      0.35
    );
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'jersey',
      'base',
      NAVY,
      [
        { x: s * 53.0, y: 1030 },
        { x: s * 76.0, y: 1021 },
        { x: s * 93.5, y: 1009 },
      ],
      3.8
    );

    // 2. Fechamento lateral externo 360° da Bermuda (faixa dourada lateral Y=740..452)
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'shorts',
      'shade',
      GOLD,
      [
        { x: s * 94.2, y: 740 },
        { x: s * 93.8, y: 714 },
        { x: s * 101.2, y: 690 },
        { x: s * 109.5, y: 650 },
        { x: s * 116.8, y: 605 },
        { x: s * 122.6, y: 565 },
        { x: s * 127.6, y: 525 },
        { x: s * 134.2, y: 485 },
        { x: s * 139.8, y: 452 },
      ],
      4.5,
      0.42
    );

    // 3. Fechamento entrepernas 360° da Bermuda (`Y = 586..452`)
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'shorts',
      'base',
      '#182236',
      [
        { x: 0.0, y: 586 },
        { x: s * 4.2, y: 565 },
        { x: s * 8.8, y: 525 },
        { x: s * 13.0, y: 485 },
        { x: s * 16.5, y: 452 },
      ],
      4.5
    );

    // 4. Fechamento lateral 360° das Meias (`Y = 224..160`)
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'socks',
      'base',
      '#717a87',
      [
        { x: s * 119.5, y: 224 },
        { x: s * 122.0, y: 192 },
        { x: s * 124.5, y: 160 },
      ],
      2.5
    );
    appendV3ClosedLateralWrapStrip(
      outTriangles,
      'socks',
      'shade',
      '#636c79',
      [
        { x: s * 70.5, y: 224 },
        { x: s * 73.5, y: 192 },
        { x: s * 76.5, y: 160 },
      ],
      2.5
    );
  }

  // 5. Fechamento lateral 360° da Munhequeira Esquerda (`+X, Y = 717..675`)
  appendV3ClosedLateralWrapStrip(
    outTriangles,
    'wristband',
    'base',
    '#e8eaef',
    [
      { x: 286.5, y: 717 },
      { x: 294.2, y: 696 },
      { x: 302.0, y: 675 },
    ],
    2.6
  );
  appendV3ClosedLateralWrapStrip(
    outTriangles,
    'wristband',
    'shade',
    '#cfd4de',
    [
      { x: 234.0, y: 717 },
      { x: 245.2, y: 696 },
      { x: 256.5, y: 675 },
    ],
    2.6
  );

  // 6. Anel de espessura/bainha interna na barra da Regata (`Y = 715`) e nas barras das coxas da Bermuda (`Y = 452`)
  //    para separar visualmente a camiseta da bermuda como duas peças reais de tecido!
  const hemColLin = hexToLinearRgbV3('#111827');
  const jerseyHemSamples: Array<{ x: number; y: number }> = [];
  for (let k = -8; k <= 8; k++) {
    const u = k / 8;
    jerseyHemSamples.push({ x: u * 93.5, y: 715.0 - (1 - u * u) * 3.5 });
  }
  for (const sign of [1, -1] as const) {
    for (let i = 0; i < jerseyHemSamples.length - 1; i++) {
      const s0 = jerseyHemSamples[i];
      const s1 = jerseyHemSamples[i + 1];
      const outer0 = buildV3ConformalGarmentVertex3D(s0.x, s0.y, 'jersey', 'base', sign, 3.8);
      const outer1 = buildV3ConformalGarmentVertex3D(s1.x, s1.y, 'jersey', 'base', sign, 3.8);
      const inner0 = buildV3ConformalGarmentVertex3D(s0.x, s0.y + 1.5, 'shorts', 'base', sign, 3.1);
      const inner1 = buildV3ConformalGarmentVertex3D(s1.x, s1.y + 1.5, 'shorts', 'base', sign, 3.1);
      outTriangles.push(
        { a: outer0, b: sign === 1 ? outer1 : inner0, c: sign === 1 ? inner1 : outer1, layer: 'jersey', role: 'shade', colorLin: hemColLin },
        { a: outer0, b: sign === 1 ? inner1 : inner1, c: sign === 1 ? inner0 : outer1, layer: 'jersey', role: 'shade', colorLin: hemColLin }
      );
    }
  }
}

// ============================================================================
// 8. TÊNIS DE BASQUETE CANO ALTO 3D PINTADO (Y = 176..55, CADARÇOS NA NORMAL DO PEITO DO PÉ)
// ============================================================================

function appendV3PaintedHighTopSneakers3D(outTriangles: CurvedFlowV3Triangle3D[]): void {
  const COL_UPPER = hexToLinearRgbV3('#212e47');
  const COL_COLLAR = hexToLinearRgbV3('#151e30');
  const COL_TONGUE = hexToLinearRgbV3('#192438');
  const COL_RAND = hexToLinearRgbV3('#636d7b');
  const COL_SOLE = hexToLinearRgbV3('#f4f3ef');
  const COL_SOLE_BOT = hexToLinearRgbV3('#d2d0c8');
  const COL_LACE = hexToLinearRgbV3('#0f1624');

  // Estações da espinha do tênis 1:1 com a perspectiva frontal (cx=100.8 no cano -> cx=113.2 na biqueira)
  const STATIONS: Array<{
    y: number;
    cx: number;
    rx: number;
    zBack: number;
    zFront: number;
  }> = [
    { y: 174.0, cx: 99.5, rx: 28.0, zBack: -34.0, zFront: 24.0 },
    { y: 154.0, cx: 101.0, rx: 30.2, zBack: -36.5, zFront: 30.0 },
    { y: 126.0, cx: 104.5, rx: 33.8, zBack: -39.0, zFront: 52.0 },
    { y: 98.0, cx: 109.0, rx: 39.5, zBack: -40.0, zFront: 82.0 },
    { y: 76.0, cx: 112.5, rx: 43.2, zBack: -39.5, zFront: 95.0 },
    { y: 70.0, cx: 113.2, rx: 44.2, zBack: -40.0, zFront: 96.5 },
    { y: 56.0, cx: 113.2, rx: 44.0, zBack: -39.5, zFront: 95.5 },
  ];

  const attachSneakerRig = (v: ArticulatedV3Vertex3D, sgn: -1 | 1): ArticulatedV3Vertex3D => {
    v.legSide = sgn;
    v.legWeight = 1.0;
    v.shinWeight = 1.0;
    return v;
  };

  const SECS = 24;
  for (const sgn of [-1, 1] as const) {
    const rings: ArticulatedV3Vertex3D[][] = [];
    for (let r = 0; r < STATIONS.length; r++) {
      const st = STATIONS[r];
      const zMid = 0.5 * (st.zFront + st.zBack);
      const rz = 0.5 * (st.zFront - st.zBack);
      const ring: ArticulatedV3Vertex3D[] = [];
      for (let k = 0; k < SECS; k++) {
        const th = (k / SECS) * Math.PI * 2;
        const sinT = Math.sin(th);
        const cosT = Math.cos(th);
        const powX = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.86);
        const powZ = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.88);
        const x = sgn * (st.cx + powX * st.rx);
        const z = zMid + powZ * rz;
        const tongueBoost = r === 0 && cosT > 0.35 ? (cosT - 0.35) * 10.0 : 0;
        ring.push(attachSneakerRig({ rest: [x, st.y + tongueBoost, z] }, sgn));
      }
      rings.push(ring);
    }

    for (let r = 0; r < STATIONS.length - 1; r++) {
      const rowA = rings[r];
      const rowB = rings[r + 1];
      for (let k = 0; k < SECS; k++) {
        const nk = (k + 1) % SECS;
        const thMid = ((k + 0.5) / SECS) * Math.PI * 2;
        const cosT = Math.cos(thMid);

        let col = COL_UPPER;
        let role: BasketballV3PassRole = 'base';
        if (r >= 4) {
          col = COL_SOLE;
        } else if (r === 3) {
          col = cosT > -0.2 ? COL_RAND : COL_UPPER;
          role = 'shade';
        } else if (r === 0) {
          col = cosT > 0.35 ? COL_TONGUE : COL_COLLAR;
          role = 'shade';
        } else if (cosT > 0.45 && (r === 1 || r === 2)) {
          col = COL_TONGUE;
        }

        const a0 = rowA[k];
        const a1 = rowA[nk];
        const b0 = rowB[k];
        const b1 = rowB[nk];
        if (sgn === 1) {
          outTriangles.push(
            { a: a0, b: b0, c: b1, layer: 'sneakers', role, colorLin: col },
            { a: a0, b: b1, c: a1, layer: 'sneakers', role, colorLin: col }
          );
        } else {
          outTriangles.push(
            { a: a0, b: b1, c: b0, layer: 'sneakers', role, colorLin: col },
            { a: a0, b: a1, c: b1, layer: 'sneakers', role, colorLin: col }
          );
        }
      }
    }

    // Fechamento plano da sola no chão (`Y = 56.0`)
    const botRing = rings[rings.length - 1];
    const botCenter = attachSneakerRig({ rest: [sgn * 113.2, 56.0, 28.0] }, sgn);
    for (let k = 0; k < SECS; k++) {
      const nk = (k + 1) % SECS;
      outTriangles.push({
        a: botCenter,
        b: sgn === 1 ? botRing[nk] : botRing[k],
        c: sgn === 1 ? botRing[k] : botRing[nk],
        layer: 'sneakers',
        role: 'shade',
        colorLin: COL_SOLE_BOT,
      });
    }

    // 4 tiras curvas de cadarço deitadas ao longo da normal da rampa do peito do pé (ZERO espinhos em 90°!)
    const evalInstepSurface = (yVal: number, uLat: number): [number, number, number] => {
      // Interpola exatamente entre as estações r=1 (y=154), r=2 (y=126) e r=3 (y=98)
      let stA = STATIONS[1];
      let stB = STATIONS[2];
      let localT = clamp((154.0 - yVal) / (154.0 - 126.0), 0, 1);
      if (yVal < 126.0) {
        stA = STATIONS[2];
        stB = STATIONS[3];
        localT = clamp((126.0 - yVal) / (126.0 - 98.0), 0, 1);
      }
      const cx = lerp(stA.cx, stB.cx, localT);
      const rx = lerp(stA.rx, stB.rx, localT);
      const zFront = lerp(stA.zFront, stB.zFront, localT);
      const zBack = lerp(stA.zBack, stB.zBack, localT);
      const zMid = 0.5 * (zFront + zBack);
      const rz = 0.5 * (zFront - zBack);

      const th = uLat * 0.44;
      const sinT = Math.sin(th);
      const cosT = Math.cos(th);
      const powX = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.86);
      const powZ = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.88);
      const x = sgn * (cx + powX * rx);
      // Offset normal suave (+0.65 mm na normal da rampa) para colar 100% na língua sem levantar espinho!
      const z = zMid + powZ * rz + 0.65;
      return [x, yVal + 0.45, z];
    };

    for (let l = 0; l < 4; l++) {
      const t = l / 3;
      const yCenter = lerp(148.0, 108.0, t);
      const yTop = yCenter + 1.8;
      const yBot = yCenter - 1.8;
      const LACE_SEGS = 6;
      for (let s = 0; s < LACE_SEGS; s++) {
        const u0 = lerp(-1, 1, s / LACE_SEGS);
        const u1 = lerp(-1, 1, (s + 1) / LACE_SEGS);
        const p00 = attachSneakerRig({ rest: evalInstepSurface(yTop, u0) }, sgn);
        const p10 = attachSneakerRig({ rest: evalInstepSurface(yTop, u1) }, sgn);
        const p11 = attachSneakerRig({ rest: evalInstepSurface(yBot, u1) }, sgn);
        const p01 = attachSneakerRig({ rest: evalInstepSurface(yBot, u0) }, sgn);
        outTriangles.push(
          { a: p00, b: p01, c: p11, layer: 'sneakers', role: 'innerLine', colorLin: COL_LACE },
          { a: p00, b: p11, c: p10, layer: 'sneakers', role: 'innerLine', colorLin: COL_LACE }
        );
      }
    }
  }
}

// ============================================================================
// 9. FAIXA BRANCA DE CABEÇA (HEADBAND) + CABELO AFRO CACHEADO ENRAIZADO 360°
// ============================================================================

function appendV3PaintedHeadbandAndAfroHair3D(outTriangles: CurvedFlowV3Triangle3D[]): void {
  const HB_BASE = hexToLinearRgbV3('#f6f5f1');
  const HB_SHADE = hexToLinearRgbV3('#d4d8e2');
  const HB_LINE = hexToLinearRgbV3('#25211e');

  // 1. Faixa Branca na Testa (`Y = 1170`, arco central +5.8 na testa, folga Z limpa sem vazar pele)
  const HB_SECS = 36;
  const hbTopLineRing: ArticulatedV3Vertex3D[] = [];
  const hbTopRing: ArticulatedV3Vertex3D[] = [];
  const hbMidRing: ArticulatedV3Vertex3D[] = [];
  const hbBotRing: ArticulatedV3Vertex3D[] = [];
  const hbBotLineRing: ArticulatedV3Vertex3D[] = [];

  for (let k = 0; k < HB_SECS; k++) {
    const th = (k / HB_SECS) * Math.PI * 2;
    const sinT = Math.sin(th);
    const cosT = Math.cos(th);
    const rx = 52.8;
    const rz = 66.5;
    const zCenter = -1.2;
    const x = sinT * rx;
    const frontArch = cosT > 0 ? Math.pow(cosT, 1.25) * 5.8 : cosT * 2.8;
    const yMid = 1170.0 + frontArch;
    const halfH = 10.6;

    hbTopLineRing.push({ rest: [x * 1.018, yMid + halfH + 1.0, zCenter + cosT * (rz + 1.5)], headRotWeight: 1.0 });
    hbTopRing.push({ rest: [x * 1.015, yMid + halfH, zCenter + cosT * (rz + 1.4)], headRotWeight: 1.0 });
    hbMidRing.push({ rest: [x * 1.022, yMid - 2.2, zCenter + cosT * (rz + 2.0)], headRotWeight: 1.0 });
    hbBotRing.push({ rest: [x * 1.005, yMid - halfH, zCenter + cosT * (rz + 1.4)], headRotWeight: 1.0 });
    hbBotLineRing.push({ rest: [x * 1.002, yMid - halfH - 1.0, zCenter + cosT * (rz + 1.5)], headRotWeight: 1.0 });
  }

  for (let k = 0; k < HB_SECS; k++) {
    const nk = (k + 1) % HB_SECS;
    outTriangles.push(
      { a: hbTopLineRing[k], b: hbTopRing[k], c: hbTopRing[nk], layer: 'headband', role: 'outerLine', colorLin: HB_LINE },
      { a: hbTopLineRing[k], b: hbTopRing[nk], c: hbTopLineRing[nk], layer: 'headband', role: 'outerLine', colorLin: HB_LINE },
      { a: hbTopRing[k], b: hbMidRing[k], c: hbMidRing[nk], layer: 'headband', role: 'base', colorLin: HB_BASE },
      { a: hbTopRing[k], b: hbMidRing[nk], c: hbTopRing[nk], layer: 'headband', role: 'base', colorLin: HB_BASE },
      { a: hbMidRing[k], b: hbBotRing[k], c: hbBotRing[nk], layer: 'headband', role: 'shade', colorLin: HB_SHADE },
      { a: hbMidRing[k], b: hbBotRing[nk], c: hbMidRing[nk], layer: 'headband', role: 'shade', colorLin: HB_SHADE },
      { a: hbBotRing[k], b: hbBotLineRing[k], c: hbBotLineRing[nk], layer: 'headband', role: 'outerLine', colorLin: HB_LINE },
      { a: hbBotRing[k], b: hbBotLineRing[nk], c: hbBotRing[nk], layer: 'headband', role: 'outerLine', colorLin: HB_LINE }
    );
  }

  // 2. Cabelo Afro Cacheado Pintado (enraizado dentro da faixa branca em Y=1168 para ZERO fresta no perfil 90°,
  //    e com cachos orgânicos esculpidos na coroa 360° sem listras artificiais!)
  const HAIR_BASE = '#251a13';
  const HAIR_DARK = '#17100b';
  const HAIR_HI = '#36261d';

  const sampleScallopedAfroUpperArc = (u: number): Pt2 => {
    const th = lerp(-Math.PI * 0.52, Math.PI * 0.52, u);
    const symU = Math.abs(u - 0.5) * 2;
    const curlScallop =
      Math.abs(Math.sin(u * Math.PI * 14)) * 3.8 +
      Math.abs(Math.cos(symU * Math.PI * 7)) * 1.6;
    const sideTaper = 1.0 - 0.06 * Math.pow(symU, 2.2);
    const rx = (55.5 + curlScallop) * sideTaper;
    const ry = 46.5 + curlScallop * 0.92;
    const x = Math.sin(th) * rx;
    const y = 1184.0 + Math.cos(th) * ry;
    return { x, y: Math.max(1169.5, y) };
  };

  const buildScallopedAfroContourLoop = (): Pt2[] => {
    const pts: Pt2[] = [];
    const N = 48;
    for (let i = 0; i <= N; i++) {
      pts.push(sampleScallopedAfroUpperArc(i / N));
    }
    // Raiz inferior enraizada dentro da faixa branca (`Y = 1168..1174`) para encaixe 100% estanque
    for (let i = N - 1; i >= 1; i--) {
      const u = i / N;
      const x = lerp(-52.5, 52.5, u);
      const sym = (u - 0.5) * 2;
      const arch = Math.cos(sym * Math.PI * 0.5) * 4.5;
      const lockWave = Math.abs(Math.sin(u * Math.PI * 11)) * 2.2;
      pts.push({ x, y: 1170.5 + arch - lockWave });
    }
    return pts;
  };

  const afroMainLoop = buildScallopedAfroContourLoop();

  const curlShadeLoops: Pt2[][] = [];
  const curlHiLoops: Pt2[][] = [];
  const CURL_STROKES: Array<[number, number, number, number, number, boolean]> = [
    [-36, 1188, -22, 1199, -10, false],
    [10, 1197, 22, 1199, 36, false],
    [-42, 1200, -28, 1212, -14, false],
    [14, 1210, 28, 1212, 42, false],
    [-18, 1215, 0, 1225, 18, false],
    [-26, 1193, -13, 1202, 0, true],
    [0, 1200, 13, 1202, 26, true],
    [-32, 1207, -16, 1218, -4, true],
    [4, 1216, 16, 1218, 32, true],
  ];
  for (let i = 0; i < CURL_STROKES.length; i++) {
    const [x0, y0, cx, cy, x1, isHi] = CURL_STROKES[i];
    const y1 = y0 + (i % 2 === 0 ? 1.8 : -1.4);
    const poly = createCurveBuilder()
      .moveTo(x0, y0)
      .quadTo(cx, cy + 3.8, x1, y1, 7)
      .quadTo(cx, cy - 2.0, x0, y0, 7).pts;
    if (isHi) curlHiLoops.push(poly);
    else curlShadeLoops.push(poly);
  }

  const projectAfroVertex3D = (
    x: number,
    y: number,
    sideSign: 1 | -1,
    roleBias: number
  ): ArticulatedV3Vertex3D => {
    const adx = Math.abs(x);
    const uX = clamp(adx / 58.5, 0, 1);
    const uY = clamp((y - 1168.0) / 66.0, 0, 1);
    const rNorm = Math.min(1, Math.hypot(uX * 0.90, (y - 1190.0) / 48.0));
    const dome = Math.sqrt(Math.max(0.08, 1 - rNorm * rNorm * 0.82));
    // Abaixo do topo da faixa (Y < 1178), a raiz entra ligeiramente sob a faixa; acima de Y=1178, o cacho expande por cima da faixa!
    const rootTuck = smoothstep(1182.0, 1168.0, y) * -3.5;
    const curlBump =
      Math.cos(x * 0.24) * Math.sin(y * 0.25) * 2.4 +
      Math.cos(x * 0.38 + y * 0.21) * 1.5;
    const zCenter = -2.2;
    const maxZ = sideSign === 1 ? 68.5 : 71.0;
    const z = zCenter + sideSign * (maxZ * dome + rootTuck + curlBump * (0.45 + 0.55 * (1 - uY)) + roleBias);
    return {
      rest: [x, y, z],
      headRotWeight: 1.0,
    };
  };

  const emitAfroPass = (
    loops: Pt2[][],
    hex: string,
    role: BasketballV3PassRole,
    sideSign: 1 | -1,
    roleBias: number
  ) => {
    const tris = triangulateV3PaintedCurvedLoops(loops, 0.45, 7.0);
    const colorLin = hexToLinearRgbV3(hex);
    for (let i = 0; i < tris.length; i++) {
      const [p0, p1, p2] = tris[i];
      const va = projectAfroVertex3D(p0.x, p0.y, sideSign, roleBias);
      const vb = projectAfroVertex3D(p1.x, p1.y, sideSign, roleBias);
      const vc = projectAfroVertex3D(p2.x, p2.y, sideSign, roleBias);
      outTriangles.push({
        a: va,
        b: sideSign === 1 ? vb : vc,
        c: sideSign === 1 ? vc : vb,
        layer: 'hairAfro',
        role,
        colorLin,
      });
    }
  };

  for (const sign of [1, -1] as const) {
    emitAfroPass([afroMainLoop], HAIR_BASE, 'base', sign, 0);
    emitAfroPass(curlShadeLoops, HAIR_DARK, 'shade', sign, 0.45);
    emitAfroPass(curlHiLoops, HAIR_HI, 'shade', sign, 0.55);
  }

  // Fechamento 360° da coroa e têmporas do Cabelo Afro (enraizado até dentro da faixa branca + cachos orgânicos sem xadrez listrado!)
  const AFRO_ARC_N = 48;
  const colBaseLin = hexToLinearRgbV3(HAIR_BASE);
  const colDarkLin = hexToLinearRgbV3(HAIR_DARK);
  const colHiLin = hexToLinearRgbV3(HAIR_HI);
  for (let i = 0; i < AFRO_ARC_N; i++) {
    const u0 = i / AFRO_ARC_N;
    const u1 = (i + 1) / AFRO_ARC_N;
    const p0 = sampleScallopedAfroUpperArc(u0);
    const p1 = sampleScallopedAfroUpperArc(u1);
    const f0 = projectAfroVertex3D(p0.x, p0.y, 1, 0);
    const f1 = projectAfroVertex3D(p1.x, p1.y, 1, 0);
    const b0 = projectAfroVertex3D(p0.x, p0.y, -1, 0);
    const b1 = projectAfroVertex3D(p1.x, p1.y, -1, 0);

    const COLS = 8;
    const bridgePt = (va: ArticulatedV3Vertex3D, vb: ArticulatedV3Vertex3D, c: number, uArc: number): ArticulatedV3Vertex3D => {
      if (c === 0) return va;
      if (c === COLS) return vb;
      const t = c / COLS;
      const sinT = Math.sin(t * Math.PI);
      const crownLift = Math.sin(uArc * Math.PI);
      const z = lerp(va.rest[2], vb.rest[2], t);
      const xBase = lerp(va.rest[0], vb.rest[0], t);
      const yBase = lerp(va.rest[1], vb.rest[1], t);
      // Cachos orgânicos 3D em rosetas sobre a coroa e têmporas
      const clusterWave =
        Math.sin(xBase * 0.21 + z * 0.19) * Math.cos(z * 0.23 - xBase * 0.17) * 2.8 +
        Math.sin(t * Math.PI * 5) * Math.cos((uArc - 0.5) * Math.PI * 11) * 1.8;
      const sideSignX = xBase >= 0 ? 1 : -1;
      const x = xBase + sideSignX * (3.6 * sinT * (1 - 0.4 * crownLift) + clusterWave * 0.45);
      const y = yBase + (5.4 * sinT + clusterWave) * (0.35 + 0.65 * crownLift);
      return { rest: [x, y, z], headRotWeight: 1.0 };
    };

    for (let c = 0; c < COLS; c++) {
      const q00 = bridgePt(f0, b0, c, u0);
      const q01 = bridgePt(f0, b0, c + 1, u0);
      const q10 = bridgePt(f1, b1, c, u1);
      const q11 = bridgePt(f1, b1, c + 1, u1);
      const cx = (q00.rest[0] + q11.rest[0]) * 0.5;
      const cy = (q00.rest[1] + q11.rest[1]) * 0.5;
      const cz = (q00.rest[2] + q11.rest[2]) * 0.5;
      const curlField = Math.sin(cx * 0.19 + cz * 0.17) * Math.cos(cz * 0.21 - cy * 0.15);
      const col = curlField < -0.28 ? colDarkLin : curlField > 0.42 ? colHiLin : colBaseLin;
      outTriangles.push(
        { a: q00, b: q11, c: q10, layer: 'hairAfro', role: 'base', colorLin: col },
        { a: q00, b: q01, c: q11, layer: 'hairAfro', role: 'base', colorLin: col }
      );
    }
  }

  // Saia de fechamento lateral/temporal do cabelo afro descendo até dentro da faixa branca (`Y = 1166`)
  // nas têmporas esquerda (`u=0`) e direita (`u=1`) para eliminar qualquer fresta lateral em 90°!
  for (const uSide of [0, 1] as const) {
    const pTop = sampleScallopedAfroUpperArc(uSide);
    const fTop = projectAfroVertex3D(pTop.x, pTop.y, 1, 0);
    const bTop = projectAfroVertex3D(pTop.x, pTop.y, -1, 0);
    const sgnX = uSide === 0 ? -1 : 1;
    const COLS = 8;
    for (let c = 0; c < COLS; c++) {
      const t0 = c / COLS;
      const t1 = (c + 1) / COLS;
      const z0 = lerp(fTop.rest[2], bTop.rest[2], t0);
      const z1 = lerp(fTop.rest[2], bTop.rest[2], t1);
      const x0 = sgnX * (51.5 + Math.sin(t0 * Math.PI) * 3.8);
      const x1 = sgnX * (51.5 + Math.sin(t1 * Math.PI) * 3.8);
      const top0: ArticulatedV3Vertex3D = { rest: [x0, pTop.y + 1.5, z0], headRotWeight: 1.0 };
      const top1: ArticulatedV3Vertex3D = { rest: [x1, pTop.y + 1.5, z1], headRotWeight: 1.0 };
      const root0: ArticulatedV3Vertex3D = { rest: [sgnX * 50.2, 1166.0, z0 * 0.94], headRotWeight: 1.0 };
      const root1: ArticulatedV3Vertex3D = { rest: [sgnX * 50.2, 1166.0, z1 * 0.94], headRotWeight: 1.0 };
      outTriangles.push(
        { a: top0, b: sgnX === 1 ? root0 : top1, c: sgnX === 1 ? root1 : root0, layer: 'hairAfro', role: 'base', colorLin: colBaseLin },
        { a: top0, b: sgnX === 1 ? root1 : root1, c: sgnX === 1 ? top1 : root0, layer: 'hairAfro', role: 'base', colorLin: colDarkLin }
      );
    }
  }
}

// ============================================================================
// 10. MONTAGEM COMPLETA E DEFORMAÇÃO EM TEMPO REAL DO JOGADOR V3
// ============================================================================

let _cachedBasketballV3Mesh: BasketballV3PaintedMesh | null = null;

export function clearBasketballV3Cache(): void {
  _cachedBasketballV3Mesh = null;
}

export function buildBasketballV3Painted3D(): BasketballV3PaintedMesh {
  if (_cachedBasketballV3Mesh) return _cachedBasketballV3Mesh;

  const allTriangles: CurvedFlowV3Triangle3D[] = [];

  const appendPaintedSpec = (spec: PaintedCurvedSpecV3) => {
    const triPts = triangulateV3PaintedCurvedLoops(
      spec.loops,
      spec.epsilon,
      spec.maxEdgePx
    );
    if (triPts.length === 0) return;

    const colorLin = hexToLinearRgbV3(spec.color);
    const clearance = spec.baseClearance ?? 3.8;
    const bias = spec.extraBiasZ ?? 0;

    for (let i = 0; i < triPts.length; i++) {
      const [p0, p1, p2] = triPts[i];
      const va = spec.isGarment
        ? buildV3ConformalGarmentVertex3D(p0.x, p0.y, spec.layer, spec.role, spec.sideSign, clearance, bias)
        : buildV3PaintedBodyVertex3D(p0.x, p0.y, spec.layer, spec.role, spec.sideSign, bias);
      const vb = spec.isGarment
        ? buildV3ConformalGarmentVertex3D(p1.x, p1.y, spec.layer, spec.role, spec.sideSign, clearance, bias)
        : buildV3PaintedBodyVertex3D(p1.x, p1.y, spec.layer, spec.role, spec.sideSign, bias);
      const vc = spec.isGarment
        ? buildV3ConformalGarmentVertex3D(p2.x, p2.y, spec.layer, spec.role, spec.sideSign, clearance, bias)
        : buildV3PaintedBodyVertex3D(p2.x, p2.y, spec.layer, spec.role, spec.sideSign, bias);

      allTriangles.push({
        a: va,
        b: spec.sideSign === 1 ? vb : vc,
        c: spec.sideSign === 1 ? vc : vb,
        layer: spec.layer,
        role: spec.role,
        colorLin,
      });
    }
  };

  // 1. Cabeça, Rosto Pintado, Olhos Castanho-Âmbar "Follow-Me", Orelhas e Pescoço Cilíndrico-C Rotacionável
  const headAndNeck = buildBasketballV3True3DHeadAndNeck();
  for (let i = 0; i < headAndNeck.triangles.length; i++) {
    allTriangles.push(headAndNeck.triangles[i]);
  }

  // 2. Silhueta Soldada do Corpo Masculino + Punho Contínuo + 5 Dedos Separados (Frente +Z e Costas -Z)
  const bodyLoop = buildV3WeldedBodySilhouetteLoop();
  appendPaintedSpec({
    layer: 'bodySkin',
    role: 'base',
    color: '#c28153',
    loops: [bodyLoop],
    epsilon: 0.45,
    maxEdgePx: 11,
    sideSign: 1,
  });
  appendPaintedSpec({
    layer: 'bodySkin',
    role: 'base',
    color: '#b67447',
    loops: [bodyLoop],
    epsilon: 0.45,
    maxEdgePx: 11,
    sideSign: -1,
  });

  // 3. Sombras Musculares e Traços Anatômicos Pintados sobre o Corpo
  const bodyPaintSpecs = buildV3PaintedBodyShadingAndLineSpecs();
  for (let i = 0; i < bodyPaintSpecs.length; i++) {
    appendPaintedSpec(bodyPaintSpecs[i]);
  }

  // 4. Regata, Bermuda, Munhequeira e Meias Pintadas 1:1
  const uniformSpecs = buildV3PaintedUniformSpecs();
  for (let i = 0; i < uniformSpecs.length; i++) {
    appendPaintedSpec(uniformSpecs[i]);
  }

  // 5. Fechamento Lateral 360° Estanque das Roupas, Munhequeira e Meias
  appendAllV3Garment360LateralWraps(allTriangles);

  // 6. Tênis de Basquete Cano Alto 3D Pintado
  appendV3PaintedHighTopSneakers3D(allTriangles);

  // 7. Faixa Branca na Testa + Cabelo Afro Cacheado Pintado
  appendV3PaintedHeadbandAndAfroHair3D(allTriangles);

  _cachedBasketballV3Mesh = { triangles: allTriangles };
  return _cachedBasketballV3Mesh;
}

/**
 * Deformação articulada em tempo real (Zero-GC) para o Jogador V3:
 *  - Rotação funcional humana do pescoço/cabeça (`headYaw`, `headPitch` em torno do pivô cervical Y=1036);
 *  - Boca 3D, Sorriso e Micro-Expressão Duchenne nas Pálpebras Inferiores (`mouthOpen`, `smile`, `lowerLidWeight`);
 *  - Piscar (`blink`) e acompanhamento óptico do olhar anime/comic ("Follow-Me" `eyeGazeX`);
 *  - Fechamento individual dos 5 dedos separados (`fingerCurl`) e poses completas de braço e corpo:
 *    `idle` (repouso), `walk` (andar com movimento de roupa), `jump` (pular com flutuação da regata),
 *    `sit` (sentar), `clapFront` (braços à frente com mãos unidas) e `armsUp` (braços até a posição Y).
 */
export function evaluateV3DeformedVertex3D(
  v: ArticulatedV3Vertex3D,
  pose: BasketballV3ArticulationPose
): [number, number, number] {
  let x = v.rest[0];
  let y = v.rest[1];
  let z = v.rest[2];

  const act = pose.action ?? 'idle';
  const t = pose.actionTime ?? 0;

  // 1. Boca 3D, Sorriso e Micro-Expressão nos Olhos ao Sorrir (Duchenne Squint)
  const smileAmt = clamp(pose.smile, -0.5, 1.0);
  const posSmile = Math.max(0, smileAmt);
  if (pose.mouthOpen > 0.001 || Math.abs(smileAmt) > 0.001) {
    if (v.upperLipWeight) {
      y += pose.mouthOpen * 1.4 * v.upperLipWeight;
      z += pose.mouthOpen * 0.5 * v.upperLipWeight;
    }
    if (v.jawWeight) {
      const drop = pose.mouthOpen * 6.5 * v.jawWeight;
      y -= drop;
      z -= pose.mouthOpen * 1.6 * v.jawWeight;
      if (v.lowerLipWeight) {
        y -= pose.mouthOpen * 1.5 * v.lowerLipWeight;
      }
    }
    if (v.mouthCornerSide) {
      x += v.mouthCornerSide * smileAmt * 2.5;
      y += smileAmt * 1.9;
    }
    if (v.mouthCavityDepth) {
      z -= (1 - pose.mouthOpen) * 1.4;
    }
    // Micro-expressão automática na pálpebra inferior ao sorrir!
    if (posSmile > 0.01 && v.lowerLidWeight) {
      y += posSmile * 2.1 * v.lowerLidWeight;
      z += posSmile * 0.45 * v.lowerLidWeight;
    }
  }

  // 2. Piscar 3D das Pálpebras Superiores
  if (pose.blink > 0.001 && v.eyelidWeight) {
    y -= pose.blink * 8.2 * v.eyelidWeight;
    z += Math.sin(pose.blink * Math.PI) * 0.7 * v.eyelidWeight;
  }

  // 3. Olhar "Follow-Me" dentro do prato côncavo
  if (v.eyeGazeWeight && Math.abs(pose.eyeGazeX) > 0.001) {
    const lx = clamp(pose.eyeGazeX, -1, 1);
    x += lx * 2.8 * v.eyeGazeWeight;
    z -= lx * lx * 0.65 * v.eyeGazeWeight;
  }

  // 4. Rotação Funcional Humana do Pescoço/Cabeça (`headYaw` e `headPitch`)
  const headW = v.headRotWeight ?? 0;
  if (headW > 0.001 && (Math.abs(pose.headYaw ?? 0) > 0.001 || Math.abs(pose.headPitch ?? 0) > 0.001)) {
    const yaw = (pose.headYaw ?? 0) * headW;
    const pitch = (pose.headPitch ?? 0) * headW;
    const pivY = 1036.0;
    const pivZ = -2.0;

    let dy = y - pivY;
    let dz = z - pivZ;
    if (Math.abs(pitch) > 0.001) {
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const ny = dy * cosP - dz * sinP;
      const nz = dy * sinP + dz * cosP;
      dy = ny;
      dz = nz;
    }
    let dx = x;
    if (Math.abs(yaw) > 0.001) {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const nx = dx * cosY + dz * sinY;
      const nz = -dx * sinY + dz * cosY;
      dx = nx;
      dz = nz;
    }
    x = dx;
    y = pivY + dy;
    z = pivZ + dz;
  }

  // 5. Dobrar os 5 Dedos Separados (`fingerCurl`)
  if (
    Math.abs(pose.fingerCurl) > 0.001 &&
    v.phalanxWeight &&
    v.knucklePivot &&
    v.curlAxis
  ) {
    const fScale = v.fingerIdx === 0 ? 0.72 : 0.92 + (v.fingerIdx ?? 1) * 0.05;
    const angle = pose.fingerCurl * fScale * 1.15 * v.phalanxWeight;
    if (Math.abs(angle) > 0.001) {
      const px = v.knucklePivot[0];
      const py = v.knucklePivot[1];
      const pz = v.knucklePivot[2];
      const rx = x - px;
      const ry = y - py;
      const rz = z - pz;

      const ax = v.curlAxis[0];
      const ay = v.curlAxis[1];
      const az = v.curlAxis[2];
      const al = Math.hypot(ax, ay, az) || 1;
      const ux = ax / al;
      const uy = ay / al;
      const uz = az / al;

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const dot = ux * rx + uy * ry + uz * rz;
      const cx = uy * rz - uz * ry;
      const cy = uz * rx - ux * rz;
      const cz = ux * ry - uy * rx;

      x = px + rx * cosA + cx * sinA + ux * dot * (1 - cosA);
      y = py + ry * cosA + cy * sinA + uy * dot * (1 - cosA);
      z = pz + rz * cosA + cz * sinA + uz * dot * (1 - cosA);
    }
  }

  // 6. Articulação dos Braços: Repouso (`idle`), Posição Y (`armsUp`), Mãos Unidas à Frente (`clapFront`), Andar (`walk`) e Pular (`jump`)
  if (v.armSide && v.armWeight) {
    const shX = v.armSide * 118.0;
    const shY = 968.0;
    const shZ = -4.0;

    // armPose (0..1) desliza suavemente os braços da posição de repouso até a Posição Y (~115°)
    let abducAngle = pose.armPose * 1.92 * v.armWeight * v.armSide;
    let pitchForward = pose.armPose * 0.16 * v.armWeight;
    let inwardBring = 0;

    if (act === 'armsUp') {
      // Braços erguidos até a Posição Y (~135° para cima)
      const pulse = 0.92 + 0.08 * Math.sin(t * 2.4);
      abducAngle = v.armSide * 1.92 * pulse * v.armWeight;
      pitchForward = 0.18 * v.armWeight;
    } else if (act === 'clapFront') {
      // Braços estendidos para frente com as mãos unidas à frente do peito!
      const bringT = smoothstep(950, 620, v.rest[1]);
      const blend = 0.85 + 0.15 * Math.sin(t * 3.0);
      pitchForward = 1.22 * blend * v.armWeight;
      abducAngle = -v.armSide * 0.42 * blend * v.armWeight;
      inwardBring = -v.armSide * 165.0 * bringT * blend * v.armWeight;
    } else if (act === 'walk') {
      const walkSwing = Math.sin(t * 4.2) * 0.38;
      pitchForward += (v.armSide === 1 ? -walkSwing : walkSwing) * v.armWeight;
    } else if (act === 'jump') {
      const jumpWave = Math.sin(t * 3.6);
      const lift = Math.max(0, jumpWave);
      abducAngle = v.armSide * (0.25 + 1.35 * lift) * v.armWeight;
      pitchForward = 0.25 * lift * v.armWeight;
    } else if (act === 'sit') {
      pitchForward = 0.34 * v.armWeight;
      abducAngle = -v.armSide * 0.14 * v.armWeight;
    }

    if (Math.abs(abducAngle) > 0.001) {
      const cosA = Math.cos(abducAngle);
      const sinA = Math.sin(abducAngle);
      const dx = x - shX;
      const dy = y - shY;
      x = shX + dx * cosA - dy * sinA;
      y = shY + dx * sinA + dy * cosA;
    }
    if (Math.abs(pitchForward) > 0.001) {
      const cosP = Math.cos(pitchForward);
      const sinP = Math.sin(pitchForward);
      const dy = y - shY;
      const dz = z - shZ;
      y = shY + dy * cosP - dz * sinP;
      z = shZ + dy * sinP + dz * cosP;
    }
    if (Math.abs(inwardBring) > 0.001) {
      x += inwardBring;
      z += Math.abs(inwardBring) * 0.28;
    }
  }

  // 7. Articulação das Pernas, Quadris, Joelhos e Movimento Dinâmico do Tecido (`walk`, `jump`, `sit`)
  let pelvisOffsetY = 0;
  if (act === 'walk') {
    const phase = t * 4.2;
    pelvisOffsetY = Math.abs(Math.cos(phase)) * 12.0 - 6.0;
    if (v.legSide && v.legWeight) {
      const legPhase = v.legSide === 1 ? phase : phase + Math.PI;
      const hipAng = Math.sin(legPhase) * 0.42 * v.legWeight;
      const kneeAng = -Math.max(0, -Math.cos(legPhase)) * 0.65 * (v.shinWeight ?? 0);

      // Rotação do joelho (Y=410)
      if (Math.abs(kneeAng) > 0.001) {
        const ky = 410.0;
        const kz = 4.0;
        const dy = y - ky;
        const dz = z - kz;
        const cK = Math.cos(kneeAng);
        const sK = Math.sin(kneeAng);
        y = ky + dy * cK - dz * sK;
        z = kz + dy * sK + dz * cK;
      }
      // Rotação do quadril (Y=635)
      if (Math.abs(hipAng) > 0.001) {
        const hy = 635.0;
        const hz = -2.0;
        const dy = y - hy;
        const dz = z - hz;
        const cH = Math.cos(hipAng);
        const sH = Math.sin(hipAng);
        y = hy + dy * cH - dz * sH;
        z = hz + dy * sH + dz * cH;
      }
    }
    // Movimento dinâmico do tecido da Regata e da Bermuda ao caminhar!
    if (v.clothDrapeWeight) {
      const sway = Math.sin(phase + x * 0.03) * 3.8 * v.clothDrapeWeight;
      z += sway;
      x += Math.cos(phase) * 2.2 * v.clothDrapeWeight;
    }
  } else if (act === 'jump') {
    const s = Math.sin(t * 3.6);
    const flight = Math.max(0, s);
    const crouch = Math.max(0, -s);
    pelvisOffsetY = flight * 115.0 - crouch * 42.0;

    if (v.legSide && v.legWeight) {
      const kneeBend = (-crouch * 0.68 - flight * 0.28) * (v.shinWeight ?? 0);
      const hipBend = (crouch * 0.45 + flight * 0.18) * v.legWeight;
      if (Math.abs(kneeBend) > 0.001) {
        const ky = 410.0;
        const kz = 4.0;
        const dy = y - ky;
        const dz = z - kz;
        y = ky + dy * Math.cos(kneeBend) - dz * Math.sin(kneeBend);
        z = kz + dy * Math.sin(kneeBend) + dz * Math.cos(kneeBend);
      }
      if (Math.abs(hipBend) > 0.001) {
        const hy = 635.0;
        const hz = -2.0;
        const dy = y - hy;
        const dz = z - hz;
        y = hy + dy * Math.cos(hipBend) - dz * Math.sin(hipBend);
        z = hz + dy * Math.sin(hipBend) + dz * Math.cos(hipBend);
      }
    }
    // Flutuação física da barra da regata e da bermuda durante o salto!
    if (v.clothDrapeWeight) {
      y += flight * 11.5 * v.clothDrapeWeight;
      z += (flight * 5.2 + Math.sin(t * 9.0 + x * 0.05) * 2.4) * v.clothDrapeWeight;
    }
  } else if (act === 'sit') {
    pelvisOffsetY = -145.0;
    if (v.legSide && v.legWeight) {
      const kneeBend = -1.35 * (v.shinWeight ?? 0);
      const hipBend = 1.38 * v.legWeight;
      if (Math.abs(kneeBend) > 0.001) {
        const ky = 410.0;
        const kz = 4.0;
        const dy = y - ky;
        const dz = z - kz;
        y = ky + dy * Math.cos(kneeBend) - dz * Math.sin(kneeBend);
        z = kz + dy * Math.sin(kneeBend) + dz * Math.cos(kneeBend);
      }
      if (Math.abs(hipBend) > 0.001) {
        const hy = 635.0;
        const hz = -2.0;
        const dy = y - hy;
        const dz = z - hz;
        y = hy + dy * Math.cos(hipBend) - dz * Math.sin(hipBend);
        z = hz + dy * Math.sin(hipBend) + dz * Math.cos(hipBend);
      }
    }
    if (v.clothDrapeWeight && v.rest[1] > 700) {
      // A barra frontal da regata acomoda-se sobre o colo ao sentar
      z += (v.rest[2] > 0 ? 6.5 : -1.5) * v.clothDrapeWeight;
      y += 5.5 * v.clothDrapeWeight;
    }
  }

  y += pelvisOffsetY;
  return [x, y, z];
}

/**
 * Versão zero-alocação de `evaluateV3DeformedVertex3D` que grava direto no `Float32Array` de destino
 * (evita ~450.000 alocações de arrays `[x,y,z]` por frame durante animações no canvas 3D).
 */
export function evaluateV3DeformedVertex3DInto(
  v: ArticulatedV3Vertex3D,
  pose: BasketballV3ArticulationPose,
  out: Float32Array,
  offset: number,
  recessSkin: boolean
): void {
  let x = v.rest[0];
  let y = v.rest[1];
  let z = v.rest[2];

  const act = pose.action ?? 'idle';
  const t = pose.actionTime ?? 0;

  // 1. Boca 3D, Sorriso e Micro-Expressão nos Olhos
  const smileAmt = clamp(pose.smile, -0.5, 1.0);
  const posSmile = smileAmt > 0 ? smileAmt : 0;
  if (pose.mouthOpen > 0.001 || smileAmt > 0.001 || smileAmt < -0.001) {
    if (v.upperLipWeight) {
      y += pose.mouthOpen * 1.4 * v.upperLipWeight;
      z += pose.mouthOpen * 0.5 * v.upperLipWeight;
    }
    if (v.jawWeight) {
      y -= pose.mouthOpen * 6.5 * v.jawWeight;
      z -= pose.mouthOpen * 1.6 * v.jawWeight;
      if (v.lowerLipWeight) {
        y -= pose.mouthOpen * 1.5 * v.lowerLipWeight;
      }
    }
    if (v.mouthCornerSide) {
      x += v.mouthCornerSide * smileAmt * 2.5;
      y += smileAmt * 1.9;
    }
    if (v.mouthCavityDepth) {
      z -= (1 - pose.mouthOpen) * 1.4;
    }
    if (posSmile > 0.01 && v.lowerLidWeight) {
      y += posSmile * 2.1 * v.lowerLidWeight;
      z += posSmile * 0.45 * v.lowerLidWeight;
    }
  }

  // 2. Piscar 3D
  if (pose.blink > 0.001 && v.eyelidWeight) {
    y -= pose.blink * 8.2 * v.eyelidWeight;
    z += Math.sin(pose.blink * Math.PI) * 0.7 * v.eyelidWeight;
  }

  // 3. Olhar "Follow-Me"
  if (v.eyeGazeWeight && (pose.eyeGazeX > 0.001 || pose.eyeGazeX < -0.001)) {
    const lx = clamp(pose.eyeGazeX, -1, 1);
    x += lx * 2.8 * v.eyeGazeWeight;
    z -= lx * lx * 0.65 * v.eyeGazeWeight;
  }

  // 4. Pescoço/Cabeça
  const headW = v.headRotWeight ?? 0;
  const rawYaw = pose.headYaw ?? 0;
  const rawPitch = pose.headPitch ?? 0;
  if (headW > 0.001 && (rawYaw > 0.001 || rawYaw < -0.001 || rawPitch > 0.001 || rawPitch < -0.001)) {
    const yaw = rawYaw * headW;
    const pitch = rawPitch * headW;
    let dy = y - 1036.0;
    let dz = z + 2.0;
    if (pitch > 0.001 || pitch < -0.001) {
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const ny = dy * cosP - dz * sinP;
      const nz = dy * sinP + dz * cosP;
      dy = ny;
      dz = nz;
    }
    let dx = x;
    if (yaw > 0.001 || yaw < -0.001) {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const nx = dx * cosY + dz * sinY;
      const nz = -dx * sinY + dz * cosY;
      dx = nx;
      dz = nz;
    }
    x = dx;
    y = 1036.0 + dy;
    z = -2.0 + dz;
  }

  // 5. Dobrar 5 Dedos
  if (
    (pose.fingerCurl > 0.001 || pose.fingerCurl < -0.001) &&
    v.phalanxWeight &&
    v.knucklePivot &&
    v.curlAxis
  ) {
    const fScale = v.fingerIdx === 0 ? 0.72 : 0.92 + (v.fingerIdx ?? 1) * 0.05;
    const angle = pose.fingerCurl * fScale * 1.15 * v.phalanxWeight;
    if (angle > 0.001 || angle < -0.001) {
      const px = v.knucklePivot[0];
      const py = v.knucklePivot[1];
      const pz = v.knucklePivot[2];
      const rx = x - px;
      const ry = y - py;
      const rz = z - pz;
      const ax = v.curlAxis[0];
      const ay = v.curlAxis[1];
      const az = v.curlAxis[2];
      const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      const ux = ax / al;
      const uy = ay / al;
      const uz = az / al;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const dot = ux * rx + uy * ry + uz * rz;
      const omc = 1 - cosA;
      x = px + rx * cosA + (uy * rz - uz * ry) * sinA + ux * dot * omc;
      y = py + ry * cosA + (uz * rx - ux * rz) * sinA + uy * dot * omc;
      z = pz + rz * cosA + (ux * ry - uy * rx) * sinA + uz * dot * omc;
    }
  }

  // 6. Braços
  if (v.armSide && v.armWeight) {
    const shX = v.armSide * 118.0;
    let abducAngle = pose.armPose * 1.92 * v.armWeight * v.armSide;
    let pitchForward = pose.armPose * 0.16 * v.armWeight;
    let inwardBring = 0;

    if (act === 'armsUp') {
      const pulse = 0.92 + 0.08 * Math.sin(t * 2.4);
      abducAngle = v.armSide * 1.92 * pulse * v.armWeight;
      pitchForward = 0.18 * v.armWeight;
    } else if (act === 'clapFront') {
      const bringT = smoothstep(950, 620, v.rest[1]);
      const blend = 0.85 + 0.15 * Math.sin(t * 3.0);
      pitchForward = 1.22 * blend * v.armWeight;
      abducAngle = -v.armSide * 0.42 * blend * v.armWeight;
      inwardBring = -v.armSide * 165.0 * bringT * blend * v.armWeight;
    } else if (act === 'walk') {
      const walkSwing = Math.sin(t * 4.2) * 0.38;
      pitchForward += (v.armSide === 1 ? -walkSwing : walkSwing) * v.armWeight;
    } else if (act === 'jump') {
      const s = Math.sin(t * 3.6);
      const lift = s > 0 ? s : 0;
      abducAngle = v.armSide * (0.25 + 1.35 * lift) * v.armWeight;
      pitchForward = 0.25 * lift * v.armWeight;
    } else if (act === 'sit') {
      pitchForward = 0.34 * v.armWeight;
      abducAngle = -v.armSide * 0.14 * v.armWeight;
    }

    if (abducAngle > 0.001 || abducAngle < -0.001) {
      const cosA = Math.cos(abducAngle);
      const sinA = Math.sin(abducAngle);
      const dx = x - shX;
      const dy = y - 968.0;
      x = shX + dx * cosA - dy * sinA;
      y = 968.0 + dx * sinA + dy * cosA;
    }
    if (pitchForward > 0.001 || pitchForward < -0.001) {
      const cosP = Math.cos(pitchForward);
      const sinP = Math.sin(pitchForward);
      const dy = y - 968.0;
      const dz = z + 4.0;
      y = 968.0 + dy * cosP - dz * sinP;
      z = -4.0 + dy * sinP + dz * cosP;
    }
    if (inwardBring > 0.001 || inwardBring < -0.001) {
      x += inwardBring;
      z += (inwardBring < 0 ? -inwardBring : inwardBring) * 0.28;
    }
  }

  // 7. Pernas, Quadris, Joelhos e Tecido
  let pelvisOffsetY = 0;
  if (act === 'walk') {
    const phase = t * 4.2;
    const absCos = Math.abs(Math.cos(phase));
    pelvisOffsetY = absCos * 12.0 - 6.0;
    if (v.legSide && v.legWeight) {
      const legPhase = v.legSide === 1 ? phase : phase + Math.PI;
      const hipAng = Math.sin(legPhase) * 0.42 * v.legWeight;
      const negCos = -Math.cos(legPhase);
      const kneeAng = -(negCos > 0 ? negCos : 0) * 0.65 * (v.shinWeight ?? 0);
      if (kneeAng > 0.001 || kneeAng < -0.001) {
        const dy = y - 410.0;
        const dz = z - 4.0;
        const cK = Math.cos(kneeAng);
        const sK = Math.sin(kneeAng);
        y = 410.0 + dy * cK - dz * sK;
        z = 4.0 + dy * sK + dz * cK;
      }
      if (hipAng > 0.001 || hipAng < -0.001) {
        const dy = y - 635.0;
        const dz = z + 2.0;
        const cH = Math.cos(hipAng);
        const sH = Math.sin(hipAng);
        y = 635.0 + dy * cH - dz * sH;
        z = -2.0 + dy * sH + dz * cH;
      }
    }
    if (v.clothDrapeWeight) {
      z += Math.sin(phase + x * 0.03) * 3.8 * v.clothDrapeWeight;
      x += Math.cos(phase) * 2.2 * v.clothDrapeWeight;
    }
  } else if (act === 'jump') {
    const s = Math.sin(t * 3.6);
    const flight = s > 0 ? s : 0;
    const crouch = s < 0 ? -s : 0;
    pelvisOffsetY = flight * 115.0 - crouch * 42.0;
    if (v.legSide && v.legWeight) {
      const kneeBend = (-crouch * 0.68 - flight * 0.28) * (v.shinWeight ?? 0);
      const hipBend = (crouch * 0.45 + flight * 0.18) * v.legWeight;
      if (kneeBend > 0.001 || kneeBend < -0.001) {
        const dy = y - 410.0;
        const dz = z - 4.0;
        const cK = Math.cos(kneeBend);
        const sK = Math.sin(kneeBend);
        y = 410.0 + dy * cK - dz * sK;
        z = 4.0 + dy * sK + dz * cK;
      }
      if (hipBend > 0.001 || hipBend < -0.001) {
        const dy = y - 635.0;
        const dz = z + 2.0;
        const cH = Math.cos(hipBend);
        const sH = Math.sin(hipBend);
        y = 635.0 + dy * cH - dz * sH;
        z = -2.0 + dy * sH + dz * cH;
      }
    }
    if (v.clothDrapeWeight) {
      y += flight * 11.5 * v.clothDrapeWeight;
      z += (flight * 5.2 + Math.sin(t * 9.0 + x * 0.05) * 2.4) * v.clothDrapeWeight;
    }
  } else if (act === 'sit') {
    pelvisOffsetY = -145.0;
    if (v.legSide && v.legWeight) {
      const kneeBend = -1.35 * (v.shinWeight ?? 0);
      const hipBend = 1.38 * v.legWeight;
      if (kneeBend > 0.001 || kneeBend < -0.001) {
        const dy = y - 410.0;
        const dz = z - 4.0;
        const cK = Math.cos(kneeBend);
        const sK = Math.sin(kneeBend);
        y = 410.0 + dy * cK - dz * sK;
        z = 4.0 + dy * sK + dz * cK;
      }
      if (hipBend > 0.001 || hipBend < -0.001) {
        const dy = y - 635.0;
        const dz = z + 2.0;
        const cH = Math.cos(hipBend);
        const sH = Math.sin(hipBend);
        y = 635.0 + dy * cH - dz * sH;
        z = -2.0 + dy * sH + dz * cH;
      }
    }
    if (v.clothDrapeWeight && v.rest[1] > 700) {
      z += (v.rest[2] > 0 ? 6.5 : -1.5) * v.clothDrapeWeight;
      y += 5.5 * v.clothDrapeWeight;
    }
  }

  y += pelvisOffsetY;

  // Recua levemente a profundidade Z da pele encoberta pelo uniforme sem alocar arrays
  if (recessSkin) {
    const ry = v.rest[1];
    const rx = v.rest[0] < 0 ? -v.rest[0] : v.rest[0];
    if (ry >= 468 && ry <= 718 && rx < 118) {
      z *= 0.86;
    } else if (ry >= 736 && ry <= 948 && rx < 92) {
      z *= 0.90;
    }
  }

  out[offset] = x;
  out[offset + 1] = y;
  out[offset + 2] = z;
}

