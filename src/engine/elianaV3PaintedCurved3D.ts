import * as THREE from 'three';
import {
  ELIANA_MASTER_PALETTE,
  elianaFrontX,
  elianaFrontY,
} from './elianaV3Landmarker';
import {
  buildElianaV3True3DHeadAndNeck,
  hexToLinearRgbEliana,
  type ArticulatedElianaV3Vertex3D,
  type CurvedFlowElianaV3Triangle3D,
  type ElianaV3LayerId,
  type ElianaV3PassRole,
} from './elianaV3True3DHeadBuilder';

/**
 * elianaV3PaintedCurved3D.ts
 *
 * Pipeline Procedural 3D 360° em Curvas Pintadas (Hand-Draw + Contorno 3 Poses + Recriação dos Pés de Costa)
 * sobre `src/assets/images/eliana_master_datasheet_1796851694623.jpg` (1376 × 768):
 *  1. Primeira Pose (`FRONT VIEW 0°`):
 *     - Landmarker denso no rosto + Cabeça 3D Botsch-Kobbelt com olhos castanho-âmbar e cavidade oral 3D.
 *     - Hand-draw vetorial completo (`base`, `shade`, `innerLine`, `outerLine`) triangulado via `THREE.ShapeUtils.triangulateShape`:
 *       braços erguidos em V-Pose com 5 dedos individuais articulados, camiseta branca manga curta,
 *       shorts branco com barra dobrada, pernas e tênis brancos com detalhes vermelhos.
 *  2. Segunda Pose (`SIDE VIEW 90°`):
 *     - Contorno lateral exato frente (+Z) e costas (-Z) calibrando a espinha em S (`evalElianaSpineZ`)
 *       e o relevo volumétrico (`evalElianaBodyDepth`: busto `+110.8u`, glúteo `-53.5u`, panturrilha `-47.8u`, biqueira `+133.8u`).
 *  3. Terceira Pose (`BACK VIEW 180°`) + Recriação dos Pés de Costa:
 *     - Contorno traseiro completo (ondas largas do cabelo ruivo até a cintura, costas da camiseta e do shorts branco, coxas e joelhos)
 *     - Recriação anatômica e vestuário 3D das panturrilhas traseiras, tendão de Aquiles, gola vermelha traseira do tênis,
 *       contraforte branco do calcanhar com aba vermelha e solado traseiro até o chão (`Y = 0`).
 *  - ZERO anéis trigonométricos empilhados, ZERO UV-spheres, ZERO primitivas, ZERO SDF.
 */

export interface Pt2 {
  x: number;
  y: number;
}

export interface ElianaV3PaintedMesh {
  triangles: CurvedFlowElianaV3Triangle3D[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Perfil contínuo C2 de borda arredondada (`sqrt(u*(2-u))`), zero efeito placa/balão. */
function smoothDomeProfile(tIn: number): number {
  const u = clamp(tIn, 0, 1);
  return Math.sqrt(Math.max(0, u * (2.0 - u)));
}

function makeStrokedRibbon(centerline: Pt2[], halfWidth: number): Pt2[] {
  if (centerline.length < 2) return [];
  const left: Pt2[] = [];
  const right: Pt2[] = [];
  for (let i = 0; i < centerline.length; i++) {
    const prev = centerline[Math.max(0, i - 1)];
    const next = centerline[Math.min(centerline.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l;
    const ny = tx / l;
    const taper = i === 0 || i === centerline.length - 1 ? 0.52 : 1.0;
    const w = halfWidth * taper;
    left.push({ x: centerline[i].x + nx * w, y: centerline[i].y + ny * w });
    right.push({ x: centerline[i].x - nx * w, y: centerline[i].y - ny * w });
  }
  right.reverse();
  return left.concat(right);
}

function mirrorLoopX(pts: Pt2[]): Pt2[] {
  const out: Pt2[] = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    out[i] = { x: -pts[pts.length - 1 - i].x, y: pts[pts.length - 1 - i].y };
  }
  return out;
}

function mirrorRightSideClosed(rightPts: Array<[number, number]>): Pt2[] {
  const out: Pt2[] = rightPts.map(([x, y]) => ({ x, y }));
  for (let i = rightPts.length - 2; i >= 1; i--) {
    out.push({ x: -rightPts[i][0], y: rightPts[i][1] });
  }
  return out;
}

function sampleCatmull2D(ctrl: Pt2[], segs = 3, closed = true): Pt2[] {
  const n = ctrl.length;
  if (n < 3) return ctrl.slice();
  const out: Pt2[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i % n];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

function dedupePts(pts: Pt2[], minDist = 1.8): Pt2[] {
  const out: Pt2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= minDist) {
      out.push(p);
    }
  }
  if (out.length > 2) {
    const f = out[0];
    const l = out[out.length - 1];
    if (Math.hypot(f.x - l.x, f.y - l.y) < minDist) out.pop();
  }
  return out;
}

function distToLoopBoundary(x: number, y: number, loop: Pt2[]): number {
  let minD2 = Infinity;
  const n = loop.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = loop[j].x, ay = loop[j].y;
    const bx = loop[i].x, by = loop[i].y;
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = 0;
    if (l2 > 1e-8) {
      t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d2 = (x - px) * (x - px) + (y - py) * (y - py);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function triangulateCurvedLoop(
  rawLoop: Pt2[],
  maxEdge: number
): Array<[Pt2, Pt2, Pt2]> {
  const loop = dedupePts(rawLoop, 1.5);
  if (loop.length < 3) return [];
  const vecs = loop.map((p) => new THREE.Vector2(p.x, p.y));
  const faces = THREE.ShapeUtils.triangulateShape(vecs, []);
  if (!faces || faces.length === 0) return [];

  const result: Array<[Pt2, Pt2, Pt2]> = [];
  const stack: Array<{ a: Pt2; b: Pt2; c: Pt2; depth: number }> = [];
  for (let i = 0; i < faces.length; i++) {
    const [ia, ib, ic] = faces[i];
    stack.push({ a: loop[ia], b: loop[ib], c: loop[ic], depth: 0 });
  }

  while (stack.length > 0) {
    const { a, b, c, depth } = stack.pop()!;
    const lab = Math.hypot(b.x - a.x, b.y - a.y);
    const lbc = Math.hypot(c.x - b.x, c.y - b.y);
    const lca = Math.hypot(a.x - c.x, a.y - c.y);
    const longest = Math.max(lab, lbc, lca);
    if (longest <= maxEdge || depth >= 5) {
      result.push([a, b, c]);
      continue;
    }
    if (lab >= lbc && lab >= lca) {
      const m: Pt2 = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
      stack.push({ a, b: m, c, depth: depth + 1 });
      stack.push({ a: m, b, c, depth: depth + 1 });
    } else if (lbc >= lab && lbc >= lca) {
      const m: Pt2 = { x: (b.x + c.x) * 0.5, y: (b.y + c.y) * 0.5 };
      stack.push({ a, b, c: m, depth: depth + 1 });
      stack.push({ a: m, b, c, depth: depth + 1 });
    } else {
      const m: Pt2 = { x: (c.x + a.x) * 0.5, y: (c.y + a.y) * 0.5 };
      stack.push({ a, b, c: m, depth: depth + 1 });
      stack.push({ a: m, b, c, depth: depth + 1 });
    }
  }
  return result;
}

// ============================================================================
// 1. SILHUETA 1:1 EM V-POSE + 5 DEDOS ABERTOS (HANDDRAW NA POSE 1)
// ============================================================================

const ELIANA_FINGER_KNUCKLES_RIGHT: Array<{
  pivot: [number, number, number];
  axis: [number, number, number];
  tip: [number, number];
}> = [
  // 0: Polegar interno apontando para cima/dentro (pxX=343, pxY=72 -> X=262, Y=1192)
  { pivot: [282, 1166, 15], axis: [0.52, -0.35, -0.78], tip: [262, 1192] },
  // 1: Indicador (pxX=368, pxY=60 -> X=310, Y=1215)
  { pivot: [298, 1178, 13], axis: [-0.62, 0.72, -0.30], tip: [310, 1215] },
  // 2: Médio (pxX=381, pxY=68 -> X=334, Y=1200)
  { pivot: [306, 1172, 10], axis: [-0.66, 0.68, -0.30], tip: [334, 1200] },
  // 3: Anelar (pxX=389, pxY=77 -> X=350, Y=1183)
  { pivot: [312, 1162, 8], axis: [-0.70, 0.64, -0.30], tip: [350, 1183] },
  // 4: Mínimo (pxX=387, pxY=89 -> X=346, Y=1160)
  { pivot: [314, 1152, 5], axis: [-0.75, 0.58, -0.30], tip: [346, 1160] },
];

function buildElianaWeldedVPoseBodyLoop(): Pt2[] {
  const rightSide: Array<[number, number]> = [
    // Colarinho cervical soldado com o pescoço (Y = 976..982)
    [0, 980],
    [23, 978],
    [46, 972],
    // Ombro -> braço erguido em V-Pose superior (Pose 1: ombro ~92,958 -> cotovelo ~214,1066 -> pulso ~278,1135)
    [88, 962],
    [130, 996],
    [176, 1038],
    [224, 1084],
    [268, 1128],
    // 1. Polegar (interno superior, tip ~262, 1192)
    [275, 1158],
    [260, 1188],
    [265, 1194],
    [278, 1188],
    [289, 1172],
    // 2. Indicador (tip ~310, 1215)
    [303, 1212],
    [311, 1216],
    [316, 1208],
    [303, 1176],
    // 3. Dedo Médio (tip ~334, 1200)
    [328, 1199],
    [336, 1201],
    [338, 1192],
    [312, 1168],
    // 4. Dedo Anelar (tip ~350, 1183)
    [345, 1185],
    [351, 1182],
    [348, 1174],
    [316, 1158],
    // 5. Dedo Mínimo (tip ~346, 1160)
    [342, 1163],
    [347, 1158],
    [341, 1150],
    [312, 1144],
    // Borda inferior da palma -> pulso -> antebraço -> cotovelo -> cava da manga
    [286, 1118],
    [244, 1072],
    [196, 1022],
    [146, 972],
    [102, 926],
    // Lateral feminina: busto (Y=886) -> cintura (Y=798) -> quadril/shorts (Y=665)
    [88, 892],
    [76, 845],
    [70, 798],
    [84, 745],
    [112, 675],
    [124, 595],
    // Perna externa em A-stance: coxa -> joelho (Y=386) -> panturrilha (Y=270) -> tornozelo (Y=110) -> tênis (Y=0)
    [126, 505],
    [136, 386],
    [168, 270],
    [176, 180],
    [182, 114],
    [206, 60],
    [224, 16],
    [214, 0],
    [152, 0],
    // Perna interna: solado interno -> tornozelo -> panturrilha interna -> joelho interno -> coxa interna -> gancho (Y=615)
    [144, 48],
    [140, 114],
    [118, 195],
    [98, 272],
    [68, 386],
    [42, 495],
    [18, 578],
    [0, 616],
  ];

  return dedupePts(sampleCatmull2D(mirrorRightSideClosed(rightSide), 2, true), 2.2);
}

/**
 * Espinha em curva "S" calibrada 1:1 no Contorno da Segunda Pose (`SIDE VIEW 90°`).
 */
function evalElianaSpineZ(x: number, y: number): number {
  const ax = Math.abs(x);
  // Braços erguidos em V-Pose (|X| > 92 e Y > 915)
  if (ax > 92 && y > 915) {
    return lerp(0.0, -8.0, smoothstep(940, 1200, y));
  }
  let z = 0;
  // Calibrado na Pose 2 (90°): busto/tórax (+14u) -> cintura (+6u) -> pelve/glúteo (-6u) -> joelho (+5u) -> panturrilha (-9u) -> tênis (+26u)
  z += Math.exp(-Math.pow((y - 885) / 62, 2)) * 14.0;
  z += Math.exp(-Math.pow((y - 790) / 52, 2)) * 5.0;
  z -= Math.exp(-Math.pow((y - 665) / 56, 2)) * 6.5;
  z += Math.exp(-Math.pow((y - 386) / 55, 2)) * 5.0;
  z -= Math.exp(-Math.pow((y - 270) / 65, 2)) * 9.5;
  z += smoothstep(125, 12, y) * 26.0;
  return z;
}

/**
 * Profundidade 3D real (+Z frente, -Z costas) calibrada 1:1 no Contorno da Segunda Pose (`SIDE VIEW 90°`)
 * e na Recriação das Panturrilhas/Pés de Costas (`BACK VIEW 180°`).
 */
function evalElianaBodyDepth(
  x: number,
  y: number,
  sideSign: 1 | -1,
  loop: Pt2[]
): number {
  const ax = Math.abs(x);
  const dEdge = distToLoopBoundary(x, y, loop);

  let maxHalf = 38;
  const isVPoseArm = ax > 92 && y > 915;
  if (isVPoseArm) {
    maxHalf = y > 1135 ? lerp(11.5, 5.2, smoothstep(1135, 1215, y)) : lerp(23, 12, smoothstep(940, 1135, y));
  } else if (y > 950) {
    maxHalf = 25;
  } else if (y > 605) {
    const waistDip = Math.exp(-Math.pow((y - 798) / 54, 2)) * 11;
    maxHalf = 46 - waistDip;
  } else if (y > 110) {
    maxHalf = lerp(22, 40, smoothstep(110, 580, y));
  } else {
    maxHalf = 29;
  }

  const tIn = clamp(dEdge / Math.max(7, maxHalf), 0, 1);
  let dz = smoothDomeProfile(tIn) * maxHalf;

  if (sideSign === 1 && !isVPoseArm) {
    // Frente (+Z): busto feminino definido (Pose 2: pxX=550 -> +110.8u!), patela do joelho e biqueira do tênis
    if (ax < 86 && y > 800 && y < 948) {
      const bustY = Math.exp(-Math.pow((y - 886) / 38, 2));
      const bustX = Math.exp(-Math.pow((ax - 34) / 30, 2));
      const cleavage = Math.exp(-Math.pow(ax / 12, 2));
      dz += bustY * (bustX * 42.0 - cleavage * 6.0);
    }
    if (y < 115) {
      dz += smoothstep(115, 14, y) * 46.0;
    }
  } else if (sideSign === -1 && !isVPoseArm) {
    // Costas (-Z): escápulas, sulco dorsal, glúteos do shorts (Pose 2: -53.5u!) e RECRIAÇÃO DAS PANTURRILHAS/PÉS DE COSTAS
    if (ax < 80 && y > 760 && y < 950) {
      const groove = Math.exp(-Math.pow(ax / 11, 2));
      const scap = Math.exp(-Math.pow((ax - 34) / 20, 2)) * Math.exp(-Math.pow((y - 890) / 36, 2));
      dz += scap * 6.5 - groove * 4.5;
    }
    if (ax < 118 && y > 580 && y < 735) {
      const gY = Math.exp(-Math.pow((y - 665) / 44, 2));
      const gX = Math.exp(-Math.pow((ax - 44) / 30, 2));
      const cleft = Math.exp(-Math.pow(ax / 13, 2));
      dz += gY * (gX * 24.0 - cleft * 6.0);
    }
    // Barriga gastrocnêmia da panturrilha de costas (Y = 195..320) + afunilamento do tendão de Aquiles (Y = 110..195)
    if (y > 180 && y < 335) {
      dz += Math.exp(-Math.pow((y - 268) / 48, 2)) * 12.5;
    }
  }

  return evalElianaSpineZ(x, y) + sideSign * dz;
}

/**
 * Calcula metadados de Rig GPU V3 para a Eliana (repouso = V-Pose da Folha Master Datasheet!).
 */
function makeElianaBodyRigVertex(
  x: number,
  y: number,
  z: number,
  opts?: Partial<ArticulatedElianaV3Vertex3D>
): ArticulatedElianaV3Vertex3D {
  const ax = Math.abs(x);
  const side: -1 | 0 | 1 = x > 4 ? 1 : x < -4 ? -1 : 0;

  // Braços erguidos em V-Pose (pivô do ombro |X| = 88, Y = 952)
  let armW = 0;
  if (y >= 910 && ax >= 78) {
    armW = smoothstep(78, 112, ax) * smoothstep(905, 955, y);
  }

  // 5 Dedos individuais no topo da V-Pose (Y > 1138 e |X| > 248)
  let fingerSide: -1 | 0 | 1 = 0;
  let fingerIdx: 0 | 1 | 2 | 3 | 4 | undefined;
  let phalanxWeight = 0;
  let knucklePivot: [number, number, number] | undefined;
  let curlAxis: [number, number, number] | undefined;

  if (armW > 0.7 && y > 1138 && ax > 248) {
    let bestIdx: 0 | 1 | 2 | 3 | 4 = 2;
    let bestD = Infinity;
    for (let f = 0; f < 5; f++) {
      const fk = ELIANA_FINGER_KNUCKLES_RIGHT[f];
      const d = Math.hypot(ax - fk.tip[0], y - fk.tip[1]);
      if (d < bestD) {
        bestD = d;
        bestIdx = f as 0 | 1 | 2 | 3 | 4;
      }
    }
    const fk = ELIANA_FINGER_KNUCKLES_RIGHT[bestIdx];
    const distFromPivot = Math.hypot(ax - fk.pivot[0], y - fk.pivot[1]);
    const tipDist = Math.hypot(fk.tip[0] - fk.pivot[0], fk.tip[1] - fk.pivot[1]);
    phalanxWeight = smoothstep(5, Math.max(16, tipDist), distFromPivot);
    if (phalanxWeight > 0.01) {
      fingerSide = side;
      fingerIdx = bestIdx;
      knucklePivot = [side * fk.pivot[0], fk.pivot[1], fk.pivot[2]];
      curlAxis = [fk.axis[0], fk.axis[1], side * fk.axis[2]];
    }
  }

  // Pernas (quadril Y = 625, joelho Y = 386)
  const isLegRegion = y < 650;
  const legW = isLegRegion ? smoothstep(650, 585, y) : 0;
  const shinW = isLegRegion ? smoothstep(415, 355, y) : 0;

  // Recuo Z da pele sob a camiseta branca, shorts branco e tênis quando o outfit está visível
  const underTshirt = (y >= 728 && y <= 976 && ax < 92) || (y >= 924 && y <= 1012 && ax >= 72 && ax <= 142);
  const underShorts = y >= 568 && y <= 735 && ax < 126;
  const underSneakers = y < 114;
  const skinRecessZ = underTshirt || underShorts || underSneakers ? 0.80 : 1.0;

  return {
    rest: [x, y, z],
    headRotWeight: opts?.headRotWeight ?? 0,
    armSide: opts?.armSide ?? (armW > 0.01 ? side : 0),
    armWeight: opts?.armWeight ?? armW,
    fingerSide: opts?.fingerSide ?? fingerSide,
    fingerIdx: opts?.fingerIdx ?? fingerIdx,
    phalanxWeight: opts?.phalanxWeight ?? phalanxWeight,
    knucklePivot: opts?.knucklePivot ?? knucklePivot,
    curlAxis: opts?.curlAxis ?? curlAxis,
    legSide: opts?.legSide ?? (legW > 0.01 ? side : 0),
    legWeight: opts?.legWeight ?? legW,
    shinWeight: opts?.shinWeight ?? shinW,
    clothDrapeWeight: opts?.clothDrapeWeight ?? 0,
    hairSwayWeight: opts?.hairSwayWeight ?? 0,
    skinRecessZ: opts?.skinRecessZ ?? skinRecessZ,
  };
}

function pushPaintedCurveOnSurface(
  out: CurvedFlowElianaV3Triangle3D[],
  loop: Pt2[],
  hex: string,
  layer: ElianaV3LayerId,
  role: ElianaV3PassRole,
  sideSign: 1 | -1,
  zFn: (x: number, y: number, s: 1 | -1) => number,
  maxEdge: number,
  rigOpts?: Partial<ArticulatedElianaV3Vertex3D>
) {
  const tris2D = triangulateCurvedLoop(loop, maxEdge);
  const colLin = hexToLinearRgbEliana(hex);
  for (let i = 0; i < tris2D.length; i++) {
    const [pA, pB, pC] = tris2D[i];
    const zA = zFn(pA.x, pA.y, sideSign);
    const zB = zFn(pB.x, pB.y, sideSign);
    const zC = zFn(pC.x, pC.y, sideSign);
    const vA = makeElianaBodyRigVertex(pA.x, pA.y, zA, rigOpts);
    const vB = makeElianaBodyRigVertex(pB.x, pB.y, zB, rigOpts);
    const vC = makeElianaBodyRigVertex(pC.x, pC.y, zC, rigOpts);

    const crossZ = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
    const flip = sideSign === 1 ? crossZ < 0 : crossZ > 0;
    out.push({
      a: vA,
      b: flip ? vC : vB,
      c: flip ? vB : vC,
      layer,
      role,
      colorLin: colLin,
      colorRgb: colLin,
    });
  }
}

/**
 * Constrói uma mecha 3D volumosa do cabelo ruivo longo ondulado da Eliana.
 */
function push3DHairLockRibbon(
  out: CurvedFlowElianaV3Triangle3D[],
  spine: Array<{ p: [number, number, number]; hw: number; thick: number; sway: number }>,
  outerHex: string,
  innerHex: string,
  highlightBand?: { t0: number; t1: number; hex: string }
) {
  const n = spine.length;
  if (n < 2) return;

  const colOut = hexToLinearRgbEliana(outerHex);
  const colIn = hexToLinearRgbEliana(innerHex);
  const colHi = highlightBand ? hexToLinearRgbEliana(highlightBand.hex) : colOut;

  const sections: Array<[
    ArticulatedElianaV3Vertex3D,
    ArticulatedElianaV3Vertex3D,
    ArticulatedElianaV3Vertex3D,
    ArticulatedElianaV3Vertex3D
  ]> = [];

  for (let i = 0; i < n; i++) {
    const cur = spine[i];
    const prev = spine[Math.max(0, i - 1)].p;
    const next = spine[Math.min(n - 1, i + 1)].p;
    const tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    const T: [number, number, number] = [tx / tl, ty / tl, tz / tl];

    let ox = cur.p[0];
    let oz = cur.p[2] + 8;
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol;
    oz /= ol;
    const O: [number, number, number] = [ox, cur.p[1] > 1160 ? 0.65 : 0.08, oz];

    let bx = T[1] * O[2] - T[2] * O[1];
    let by = T[2] * O[0] - T[0] * O[2];
    let bz = T[0] * O[1] - T[1] * O[0];
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;

    let nx = by * T[2] - bz * T[1];
    let ny = bz * T[0] - bx * T[2];
    let nz = bx * T[1] - by * T[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (nx * O[0] + ny * O[1] + nz * O[2] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    const hw = cur.hw;
    const th = cur.thick;
    const headW = lerp(1.0, 0.25, smoothstep(1040, 620, cur.p[1]));
    const rigBase: Partial<ArticulatedElianaV3Vertex3D> = {
      headRotWeight: headW,
      armWeight: 0,
      legWeight: 0,
      shinWeight: 0,
      hairSwayWeight: cur.sway,
      skinRecessZ: 1.0,
    };

    const pL: [number, number, number] = [cur.p[0] - bx * hw, cur.p[1] - by * hw, cur.p[2] - bz * hw];
    const pR: [number, number, number] = [cur.p[0] + bx * hw, cur.p[1] + by * hw, cur.p[2] + bz * hw];
    const pTop: [number, number, number] = [cur.p[0] + nx * th, cur.p[1] + ny * th, cur.p[2] + nz * th];
    const pBot: [number, number, number] = [
      cur.p[0] - nx * (th * 0.6),
      cur.p[1] - ny * (th * 0.6),
      cur.p[2] - nz * (th * 0.6),
    ];

    sections.push([
      makeElianaBodyRigVertex(pL[0], pL[1], pL[2], rigBase),
      makeElianaBodyRigVertex(pTop[0], pTop[1], pTop[2], rigBase),
      makeElianaBodyRigVertex(pR[0], pR[1], pR[2], rigBase),
      makeElianaBodyRigVertex(pBot[0], pBot[1], pBot[2], rigBase),
    ]);
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = sections[i];
    const r1 = sections[i + 1];
    const tMid = (i + 0.5) / (n - 1);
    const isHi = highlightBand && tMid >= highlightBand.t0 && tMid <= highlightBand.t1;
    const cTop = isHi ? colHi : colOut;

    out.push({ a: r0[0], b: r1[0], c: r1[1], layer: 'hair', role: 'base', colorLin: cTop, colorRgb: cTop });
    out.push({ a: r0[0], b: r1[1], c: r0[1], layer: 'hair', role: 'base', colorLin: cTop, colorRgb: cTop });
    out.push({ a: r0[1], b: r1[1], c: r1[2], layer: 'hair', role: 'base', colorLin: cTop, colorRgb: cTop });
    out.push({ a: r0[1], b: r1[2], c: r0[2], layer: 'hair', role: 'base', colorLin: cTop, colorRgb: cTop });
    out.push({ a: r0[2], b: r1[2], c: r1[3], layer: 'hair', role: 'shade', colorLin: colIn, colorRgb: colIn });
    out.push({ a: r0[2], b: r1[3], c: r0[3], layer: 'hair', role: 'shade', colorLin: colIn, colorRgb: colIn });
    out.push({ a: r0[3], b: r1[3], c: r1[0], layer: 'hair', role: 'shade', colorLin: colIn, colorRgb: colIn });
    out.push({ a: r0[3], b: r1[0], c: r0[0], layer: 'hair', role: 'shade', colorLin: colIn, colorRgb: colIn });
  }
}

// ============================================================================
// 2. CONSTRUTOR PRINCIPAL ELIANA MASTER DATASHEET 3D (CACHEADO)
// ============================================================================

let _cachedElianaV3: ElianaV3PaintedMesh | null = null;

export function clearElianaV3Cache(): void {
  _cachedElianaV3 = null;
}

export function buildElianaV3Painted3D(): ElianaV3PaintedMesh {
  if (_cachedElianaV3) return _cachedElianaV3;

  const P = ELIANA_MASTER_PALETTE;
  const triangles: CurvedFlowElianaV3Triangle3D[] = [];

  // 1. CABEÇA 3D VERDADEIRA (1:1 LANDMARKER DO ROSTO DA PRIMEIRA POSE + CONTORNO POSE 2)
  const headTris = buildElianaV3True3DHeadAndNeck();
  for (let i = 0; i < headTris.length; i++) triangles.push(headTris[i]);

  // 2. CORPO FEMININO EM V-POSE + 5 DEDOS + RECRIAÇÃO DAS PANTURRILHAS/PÉS DE COSTAS
  const bodyLoop = buildElianaWeldedVPoseBodyLoop();
  const bodyZ = (x: number, y: number, s: 1 | -1) => evalElianaBodyDepth(x, y, s, bodyLoop);

  pushPaintedCurveOnSurface(triangles, bodyLoop, P.skinLit, 'bodySkin', 'base', 1, bodyZ, 24);
  pushPaintedCurveOnSurface(triangles, bodyLoop, P.skinBase, 'bodySkin', 'base', -1, bodyZ, 24);

  // Detalhes anatômicos pintados na pele (clavículas, sombras da barra do shorts, patela do joelho,
  // dobra poplítea traseira e definição gastrocnêmia + tendão de Aquiles na recriação de costas!)
  for (const s of [-1, 1] as const) {
    // Sombra projetada pelo shorts nas coxas (frente e costas)
    const thighCast: Pt2[] = [
      { x: s * 22, y: 576 },
      { x: s * 120, y: 590 },
      { x: s * 122, y: 562 },
      { x: s * 26, y: 552 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      thighCast,
      P.skinShade,
      'bodySkin',
      'shade',
      1,
      (x, y) => bodyZ(x, y, 1) + 1.0,
      14
    );
    pushPaintedCurveOnSurface(
      triangles,
      thighCast,
      P.skinShade,
      'bodySkin',
      'shade',
      -1,
      (x, y) => bodyZ(x, y, -1) - 1.0,
      14
    );

    // Sombras e traço da patela do joelho frontal (Pose 1: pxY = 482..506 -> Y = 365..405)
    const kneeCapShade: Pt2[] = [
      { x: s * 84, y: 404 },
      { x: s * 120, y: 404 },
      { x: s * 124, y: 366 },
      { x: s * 88, y: 366 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      kneeCapShade,
      P.skinWarm,
      'bodySkin',
      'shade',
      1,
      (x, y) => bodyZ(x, y, 1) + 1.1,
      12
    );

    const kneeCreaseFront = makeStrokedRibbon(
      [
        { x: s * 92, y: 378 },
        { x: s * 102, y: 370 },
        { x: s * 114, y: 378 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(
      triangles,
      kneeCreaseFront,
      P.skinDeepShadow,
      'bodySkin',
      'innerLine',
      1,
      (x, y) => bodyZ(x, y, 1) + 1.5,
      10
    );

    // Dobra poplítea traseira do joelho (Pose 3: pxY = 495 -> Y = 384)
    const kneeCreaseBack = makeStrokedRibbon(
      [
        { x: s * 86, y: 388 },
        { x: s * 102, y: 382 },
        { x: s * 118, y: 388 },
      ],
      1.7
    );
    pushPaintedCurveOnSurface(
      triangles,
      kneeCreaseBack,
      P.skinDeepShadow,
      'bodySkin',
      'innerLine',
      -1,
      (x, y) => bodyZ(x, y, -1) - 1.5,
      10
    );

    // RECRIAÇÃO DAS PANTURRILHAS E TENDÃO DE AQUILES DE COSTAS (Y = 110..310)
    const calfGastrocnemiusShade: Pt2[] = [
      { x: s * 108, y: 300 },
      { x: s * 156, y: 294 },
      { x: s * 164, y: 205 },
      { x: s * 126, y: 210 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      calfGastrocnemiusShade,
      P.skinWarm,
      'bodySkin',
      'shade',
      -1,
      (x, y) => bodyZ(x, y, -1) - 1.1,
      14
    );

    const achillesTendonRibbon = makeStrokedRibbon(
      [
        { x: s * 136, y: 225 },
        { x: s * 150, y: 165 },
        { x: s * 160, y: 112 },
      ],
      2.2
    );
    pushPaintedCurveOnSurface(
      triangles,
      achillesTendonRibbon,
      P.skinShade,
      'bodySkin',
      'innerLine',
      -1,
      (x, y) => bodyZ(x, y, -1) - 1.4,
      10
    );
  }

  // 3. CAMISETA BRANCA MANGA CURTA (HANDDRAW NA POSE 1 + CONTORNO POSE 2 & POSE 3)
  const tshirtLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 956],
        [24, 964],
        [44, 980],
        [88, 966],
        [124, 1002],
        [142, 950],
        [98, 916],
        [88, 886],
        [74, 838],
        [70, 796],
        [94, 732],
        [48, 724],
        [0, 722],
      ]),
      2,
      true
    ),
    2.2
  );

  const tshirtZ = (x: number, y: number, s: 1 | -1) => {
    const d = distToLoopBoundary(x, y, tshirtLoop);
    const ax = Math.abs(x);
    const isSleeve = ax > 88 && y > 912;
    const maxH = isSleeve
      ? 26
      : 50 - Math.exp(-Math.pow((y - 796) / 54, 2)) * 10;
    let dz = smoothDomeProfile(d / maxH) * maxH;
    if (s === 1 && !isSleeve && y > 800 && y < 948) {
      const bustY = Math.exp(-Math.pow((y - 886) / 38, 2));
      const bustX = Math.exp(-Math.pow((ax - 34) / 32, 2));
      const bridge = Math.exp(-Math.pow(ax / 24, 2)) * bustY;
      dz += bustY * bustX * 44.0 + bridge * 12.0;
    }
    return evalElianaSpineZ(x, y) + s * dz;
  };

  pushPaintedCurveOnSurface(
    triangles,
    tshirtLoop,
    P.clothLit,
    'tshirtOutfit',
    'base',
    1,
    tshirtZ,
    18
  );
  pushPaintedCurveOnSurface(
    triangles,
    tshirtLoop,
    P.clothBase,
    'tshirtOutfit',
    'base',
    -1,
    tshirtZ,
    20
  );

  // Gola redonda canelada da camiseta branca (Pose 1: pxY = 186..198)
  const collarRib = makeStrokedRibbon(
    [
      { x: -42, y: 978 },
      { x: -24, y: 960 },
      { x: 0, y: 952 },
      { x: 24, y: 960 },
      { x: 42, y: 978 },
    ],
    3.2
  );
  pushPaintedCurveOnSurface(
    triangles,
    collarRib,
    P.clothShade,
    'tshirtOutfit',
    'innerLine',
    1,
    (x, y) => tshirtZ(x, y, 1) + 1.8,
    10
  );
  pushPaintedCurveOnSurface(
    triangles,
    collarRib,
    P.clothShade,
    'tshirtOutfit',
    'innerLine',
    -1,
    (x, y) => tshirtZ(x, y, -1) - 1.8,
    10
  );

  // Sombra sob o busto e dobras de tensão da cintura na camiseta branca (Pose 1)
  const underBustFold = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 852],
        [46, 846],
        [76, 862],
        [72, 830],
        [38, 822],
        [0, 826],
      ]),
      2,
      true
    ),
    2.0
  );
  pushPaintedCurveOnSurface(
    triangles,
    underBustFold,
    P.clothShade,
    'tshirtOutfit',
    'shade',
    1,
    (x, y) => tshirtZ(x, y, 1) + 1.4,
    14
  );

  for (const s of [-1, 1] as const) {
    // Costura da cava da manga curta (Pose 1 & Pose 3)
    const armholeSeam = makeStrokedRibbon(
      [
        { x: s * 86, y: 964 },
        { x: s * 84, y: 938 },
        { x: s * 92, y: 916 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(
      triangles,
      armholeSeam,
      P.clothDeep,
      'tshirtOutfit',
      'innerLine',
      1,
      (x, y) => tshirtZ(x, y, 1) + 1.6,
      10
    );
    pushPaintedCurveOnSurface(
      triangles,
      armholeSeam,
      P.clothDeep,
      'tshirtOutfit',
      'innerLine',
      -1,
      (x, y) => tshirtZ(x, y, -1) - 1.6,
      10
    );

    // Dobras horizontais da cintura na camiseta branca
    const waistCrease = makeStrokedRibbon(
      [
        { x: s * 18, y: 768 },
        { x: s * 48, y: 774 },
        { x: s * 74, y: 764 },
      ],
      1.5
    );
    pushPaintedCurveOnSurface(
      triangles,
      waistCrease,
      P.clothShade,
      'tshirtOutfit',
      'innerLine',
      1,
      (x, y) => tshirtZ(x, y, 1) + 1.5,
      10
    );
  }

  // 4. SHORTS BRANCO COM CÓS, BOLSOS E BARRA DOBRADA (POSE 1 + CONTORNO POSE 2 & POSE 3)
  const shortsLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 728],
        [48, 730],
        [94, 734],
        [114, 672],
        [126, 594],
        [72, 578],
        [18, 566],
        [0, 616],
      ]),
      2,
      true
    ),
    2.2
  );

  const shortsZ = (x: number, y: number, s: 1 | -1) => {
    const d = distToLoopBoundary(x, y, shortsLoop);
    const ax = Math.abs(x);
    const maxH = 51;
    let dz = smoothDomeProfile(d / maxH) * maxH;
    if (s === -1 && y > 580 && y < 730) {
      // Volume arredondado dos glúteos no shorts visto no perfil 90° e nas costas 180°
      const gY = Math.exp(-Math.pow((y - 665) / 42, 2));
      const gX = Math.exp(-Math.pow((ax - 44) / 28, 2));
      const cleft = Math.exp(-Math.pow(ax / 12, 2));
      dz += gY * (gX * 26.0 - cleft * 6.5);
    }
    return evalElianaSpineZ(x, y) + s * dz;
  };

  pushPaintedCurveOnSurface(
    triangles,
    shortsLoop,
    P.clothLit,
    'shortsOutfit',
    'base',
    1,
    shortsZ,
    18,
    { armWeight: 0, clothDrapeWeight: 0.3 }
  );
  pushPaintedCurveOnSurface(
    triangles,
    shortsLoop,
    P.clothBase,
    'shortsOutfit',
    'base',
    -1,
    shortsZ,
    18,
    { armWeight: 0, clothDrapeWeight: 0.3 }
  );

  // Costura do cós, braguilha frontal e costura traseira central do shorts
  const waistbandSeam = makeStrokedRibbon(
    [
      { x: -94, y: 710 },
      { x: -46, y: 704 },
      { x: 0, y: 702 },
      { x: 46, y: 704 },
      { x: 94, y: 710 },
    ],
    1.8
  );
  pushPaintedCurveOnSurface(
    triangles,
    waistbandSeam,
    P.clothDeep,
    'shortsOutfit',
    'innerLine',
    1,
    (x, y) => shortsZ(x, y, 1) + 1.8,
    12,
    { armWeight: 0 }
  );
  pushPaintedCurveOnSurface(
    triangles,
    waistbandSeam,
    P.clothDeep,
    'shortsOutfit',
    'innerLine',
    -1,
    (x, y) => shortsZ(x, y, -1) - 1.8,
    12,
    { armWeight: 0 }
  );

  const frontFlySeam = makeStrokedRibbon(
    [
      { x: 0, y: 726 },
      { x: 0, y: 650 },
      { x: 6, y: 622 },
    ],
    1.8
  );
  pushPaintedCurveOnSurface(
    triangles,
    frontFlySeam,
    P.clothDeep,
    'shortsOutfit',
    'innerLine',
    1,
    (x, y) => shortsZ(x, y, 1) + 2.0,
    10,
    { armWeight: 0 }
  );

  const backCenterShortsSeam = makeStrokedRibbon(
    [
      { x: 0, y: 726 },
      { x: 0, y: 616 },
    ],
    1.8
  );
  pushPaintedCurveOnSurface(
    triangles,
    backCenterShortsSeam,
    P.clothDeep,
    'shortsOutfit',
    'innerLine',
    -1,
    (x, y) => shortsZ(x, y, -1) - 2.0,
    10,
    { armWeight: 0 }
  );

  // Bolsos diagonais frontais + barra dobrada (cuff) nas duas pernas do shorts (frente e costas)
  for (const s of [-1, 1] as const) {
    const pocketSeam = makeStrokedRibbon(
      [
        { x: s * 54, y: 706 },
        { x: s * 78, y: 682 },
        { x: s * 102, y: 666 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(
      triangles,
      pocketSeam,
      P.clothDeep,
      'shortsOutfit',
      'innerLine',
      1,
      (x, y) => shortsZ(x, y, 1) + 1.8,
      10,
      { armWeight: 0 }
    );

    // Barra dobrada (cuff) na boca de cada perna do shorts (Pose 1: pxY = 380..395 -> Y = 566..602)
    const cuffLoop: Pt2[] = [
      { x: s * 18, y: 586 },
      { x: s * 125, y: 612 },
      { x: s * 126, y: 590 },
      { x: s * 18, y: 564 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      cuffLoop,
      P.clothHighlight,
      'shortsOutfit',
      'shade',
      1,
      (x, y) => shortsZ(x, y, 1) + 1.8,
      14,
      { armWeight: 0, legSide: s, legWeight: 0.35 }
    );
    pushPaintedCurveOnSurface(
      triangles,
      cuffLoop,
      P.clothShade,
      'shortsOutfit',
      'shade',
      -1,
      (x, y) => shortsZ(x, y, -1) - 1.8,
      14,
      { armWeight: 0, legSide: s, legWeight: 0.35 }
    );

    const cuffTopSeam = makeStrokedRibbon(
      [
        { x: s * 18, y: 586 },
        { x: s * 72, y: 599 },
        { x: s * 125, y: 612 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(
      triangles,
      cuffTopSeam,
      P.clothDeep,
      'shortsOutfit',
      'innerLine',
      1,
      (x, y) => shortsZ(x, y, 1) + 2.4,
      10,
      { armWeight: 0, legSide: s, legWeight: 0.35 }
    );
    pushPaintedCurveOnSurface(
      triangles,
      cuffTopSeam,
      P.clothDeep,
      'shortsOutfit',
      'innerLine',
      -1,
      (x, y) => shortsZ(x, y, -1) - 2.4,
      10,
      { armWeight: 0, legSide: s, legWeight: 0.35 }
    );
  }

  // 5. TÊNIS BRANCOS COM DETALHES VERMELHOS CARMESIM + RECRIAÇÃO COMPLETA DOS PÉS DE COSTAS (Y = 0..118)
  const rightSneakerCtrl: Pt2[] = [
    { x: 138, y: 116 },
    { x: 184, y: 116 },
    { x: 196, y: 78 },
    { x: 214, y: 42 },
    { x: 226, y: 14 },
    { x: 216, y: 0 },
    { x: 150, y: 0 },
    { x: 142, y: 20 },
    { x: 140, y: 68 },
  ];

  for (const s of [-1, 1] as const) {
    const sneakerLoop = dedupePts(
      sampleCatmull2D(s === 1 ? rightSneakerCtrl : mirrorLoopX(rightSneakerCtrl), 2, true),
      2.0
    );
    const sneakerZ = (x: number, y: number, side: 1 | -1) => {
      const d = distToLoopBoundary(x, y, sneakerLoop);
      const maxH = lerp(34, 26, smoothstep(18, 116, y));
      let dz = smoothDomeProfile(d / maxH) * maxH;
      if (side === 1) {
        // Biqueira do tênis projetada para frente (+Z = +133.8u na Pose 2!)
        dz += smoothstep(105, 10, y) * 58.0;
      } else {
        // RECRIAÇÃO DO CONTRAFORTE TRASEIRO E CALCANHAR DE COSTAS (-Z = -55.4u na Pose 2 & 3!)
        dz += smoothstep(115, 0, y) * 18.0;
      }
      return evalElianaSpineZ(x, y) + side * dz;
    };

    const sneakerRig: Partial<ArticulatedElianaV3Vertex3D> = {
      legSide: s,
      legWeight: 1,
      shinWeight: 1,
      armWeight: 0,
    };

    // Corpo branco do tênis (Frente 0° + Costas recriadas 180°)
    pushPaintedCurveOnSurface(
      triangles,
      sneakerLoop,
      P.sneakerWhiteLit,
      'sneakers',
      'base',
      1,
      sneakerZ,
      14,
      sneakerRig
    );
    pushPaintedCurveOnSurface(
      triangles,
      sneakerLoop,
      P.sneakerWhiteBase,
      'sneakers',
      'base',
      -1,
      sneakerZ,
      14,
      sneakerRig
    );

    // Solado de borracha (frente e costas recriadas assentadas no chão Y = 0..22)
    const soleLoop: Pt2[] = [
      { x: s * 144, y: 22 },
      { x: s * 224, y: 22 },
      { x: s * 216, y: 0 },
      { x: s * 150, y: 0 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      soleLoop,
      P.sneakerSoleBase,
      'sneakers',
      'shade',
      1,
      (x, y) => sneakerZ(x, y, 1) + 1.8,
      12,
      sneakerRig
    );
    pushPaintedCurveOnSurface(
      triangles,
      soleLoop,
      P.sneakerSoleBase,
      'sneakers',
      'shade',
      -1,
      (x, y) => sneakerZ(x, y, -1) - 1.8,
      12,
      sneakerRig
    );

    const soleBottomTread = makeStrokedRibbon(
      [
        { x: s * 148, y: 3 },
        { x: s * 184, y: 2 },
        { x: s * 218, y: 3 },
      ],
      2.2
    );
    pushPaintedCurveOnSurface(
      triangles,
      soleBottomTread,
      P.sneakerSoleDark,
      'sneakers',
      'innerLine',
      1,
      (x, y) => sneakerZ(x, y, 1) + 2.4,
      10,
      sneakerRig
    );
    pushPaintedCurveOnSurface(
      triangles,
      soleBottomTread,
      P.sneakerSoleDark,
      'sneakers',
      'innerLine',
      -1,
      (x, y) => sneakerZ(x, y, -1) - 2.4,
      10,
      sneakerRig
    );

    // Gola acolchoada vermelha carmesim do tênis (visível na Frente Pose 1, Perfil Pose 2 e RECRIADA NAS COSTAS Pose 3!)
    const redCollarLoop: Pt2[] = [
      { x: s * 140, y: 114 },
      { x: s * 184, y: 114 },
      { x: s * 188, y: 90 },
      { x: s * 140, y: 92 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      redCollarLoop,
      P.sneakerRedLit,
      'sneakers',
      'shade',
      1,
      (x, y) => sneakerZ(x, y, 1) + 1.8,
      10,
      sneakerRig
    );
    pushPaintedCurveOnSurface(
      triangles,
      redCollarLoop,
      P.sneakerRedBase,
      'sneakers',
      'shade',
      -1,
      (x, y) => sneakerZ(x, y, -1) - 2.2,
      10,
      sneakerRig
    );

    // RECRIAÇÃO DO CONTRAFORTE TRASEIRO DO TÊNIS DE COSTAS (Pose 3 180°):
    // reforço do calcanhar branco + aba vertical vermelha (heel tab) + costura do calcanhar
    const backHeelCounterLoop: Pt2[] = [
      { x: s * 146, y: 88 },
      { x: s * 194, y: 88 },
      { x: s * 204, y: 24 },
      { x: s * 146, y: 24 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      backHeelCounterLoop,
      P.sneakerWhiteShade,
      'sneakers',
      'shade',
      -1,
      (x, y) => sneakerZ(x, y, -1) - 1.6,
      10,
      sneakerRig
    );

    const backRedHeelTab: Pt2[] = [
      { x: s * 164, y: 116 },
      { x: s * 176, y: 116 },
      { x: s * 176, y: 58 },
      { x: s * 164, y: 58 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      backRedHeelTab,
      P.sneakerRedLit,
      'sneakers',
      'innerLine',
      -1,
      (x, y) => sneakerZ(x, y, -1) - 2.6,
      8,
      sneakerRig
    );

    // Cadarços cruzados na frente do tênis (Pose 1) + detalhe vermelho lateral (Pose 2)
    const cxShoe = s * elianaFrontX(292); // ~164.3
    for (let k = 0; k < 4; k++) {
      const ly0 = 38 + k * 14;
      const ly1 = ly0 + 10;
      const laceA = makeStrokedRibbon(
        [
          { x: cxShoe - 11, y: ly0 },
          { x: cxShoe + 11, y: ly1 },
        ],
        1.5
      );
      const laceB = makeStrokedRibbon(
        [
          { x: cxShoe + 11, y: ly0 },
          { x: cxShoe - 11, y: ly1 },
        ],
        1.5
      );
      pushPaintedCurveOnSurface(
        triangles,
        laceA,
        P.clothSeam,
        'sneakers',
        'innerLine',
        1,
        (x, y) => sneakerZ(x, y, 1) + 2.4,
        8,
        sneakerRig
      );
      pushPaintedCurveOnSurface(
        triangles,
        laceB,
        P.clothSeam,
        'sneakers',
        'innerLine',
        1,
        (x, y) => sneakerZ(x, y, 1) + 2.4,
        8,
        sneakerRig
      );
    }

    // Emblema carmesim lateral no tênis (visível na Pose 2 em pxX=484, pxY=675)
    const sideRedEmblem: Pt2[] = [
      { x: s * 184, y: 54 },
      { x: s * 198, y: 54 },
      { x: s * 198, y: 38 },
      { x: s * 184, y: 38 },
    ];
    pushPaintedCurveOnSurface(
      triangles,
      sideRedEmblem,
      P.sneakerRedLit,
      'sneakers',
      'innerLine',
      1,
      (x, y) => sneakerZ(x, y, 1) + 2.2,
      8,
      sneakerRig
    );
  }

  // 6. CABELO RUIVO LONGO ONDULADO EM MECHAS 3D VOLUMOSAS (POSE 1 + ONDA -173u POSE 2 + 7 PONTAS POSE 3)
  // A. Calota superior ruiva envolvendo o topo do crânio (Y = 1094..1202)
  const hairCapLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 1202],
        [44, 1196],
        [68, 1170],
        [78, 1124],
        [74, 1084],
        [52, 1094],
        [28, 1126],
        [10, 1144],
        [0, 1152],
      ]),
      2,
      true
    ),
    2.2
  );
  const hairCapFrontZ = (x: number, y: number) => {
    const ax = Math.abs(x);
    const arch = Math.pow(ax / 80, 1.7) * 48;
    const crownDrop = Math.pow(Math.max(0, (y - 1154) / 52), 1.6) * 24;
    return 68 - arch - crownDrop;
  };
  pushPaintedCurveOnSurface(
    triangles,
    hairCapLoop,
    P.hairLit,
    'hair',
    'base',
    1,
    hairCapFrontZ,
    16,
    { headRotWeight: 1 }
  );

  // Brilho especular "angel ring" ruivo-claro no topo da coroa (visível nas Poses 1, 2 e 3)
  const haloRibbon = makeStrokedRibbon(
    [
      { x: -52, y: 1152 },
      { x: -26, y: 1166 },
      { x: 0, y: 1172 },
      { x: 26, y: 1166 },
      { x: 52, y: 1152 },
    ],
    5.8
  );
  pushPaintedCurveOnSurface(
    triangles,
    haloRibbon,
    P.hairHighlight,
    'hair',
    'innerLine',
    1,
    (x, y) => hairCapFrontZ(x, y) + 2.4,
    10,
    { headRotWeight: 1 }
  );

  // B. Franja repartida ao meio e mechas frontais que caem sobre os ombros (Pose 1)
  for (const s of [-1, 1] as const) {
    // Franja arqueada repartida ao meio contornando a testa e sobrancelha (Landmarker do Rosto Pose 1)
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 4, 1192, 32], hw: 14, thick: 8, sway: 0 },
        { p: [s * 24, 1154, 58], hw: 18, thick: 10, sway: 0.04 },
        { p: [s * 46, 1114, 56], hw: 15, thick: 8, sway: 0.08 },
        { p: [s * 57, 1072, 44], hw: 8, thick: 5, sway: 0.12 },
        { p: [s * 54, 1044, 38], hw: 2.0, thick: 2.0, sway: 0.16 },
      ],
      P.hairLit,
      P.hairShade,
      { t0: 0.16, t1: 0.38, hex: P.hairHighlight }
    );

    // Mecha frontal que emoldura a mandíbula e repousa sobre a clavícula/camiseta branca (Pose 1: pxY = 195)
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 34, 1188, 10], hw: 19, thick: 11, sway: 0 },
        { p: [s * 66, 1138, 24], hw: 21, thick: 12, sway: 0.08 },
        { p: [s * 74, 1068, 22], hw: 20, thick: 12, sway: 0.16 },
        { p: [s * 64, 996, 28], hw: 15, thick: 9, sway: 0.24 },
        { p: [s * 52, 934, 36], hw: 2.5, thick: 2.5, sway: 0.32 },
      ],
      P.hairBase,
      P.hairDeep,
      { t0: 0.15, t1: 0.35, hex: P.hairHighlight }
    );

    // Asa lateral larga do cabelo ruivo longo (Pose 1 e Pose 3: abre até |X| = 192 em Y = 700!)
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 46, 1180, -16], hw: 24, thick: 14, sway: 0 },
        { p: [s * 76, 1090, -28], hw: 28, thick: 16, sway: 0.12 },
        { p: [s * 124, 945, -48], hw: 34, thick: 18, sway: 0.30 },
        { p: [s * 184, 795, -68], hw: 36, thick: 18, sway: 0.55 },
        { p: [s * 192, 695, -62], hw: 26, thick: 14, sway: 0.75 },
        { p: [s * 164, 622, -48], hw: 3.5, thick: 3.5, sway: 0.90 },
      ],
      P.hairLit,
      P.hairShade,
      { t0: 0.42, t1: 0.64, hex: P.hairHighlight }
    );
  }

  // C. Manto traseiro de 7 grandes ondas 3D do cabelo ruivo longo até a cintura
  // (Calibrado 1:1 na crista traseira da Pose 2 [pxX=401 -> -Z = -173u!] e nas 7 pontas da Pose 3 [Y = 580..635]!)
  const backWaveLanes = [-0.92, -0.62, -0.31, 0.0, 0.31, 0.62, 0.92];
  for (let i = 0; i < backWaveLanes.length; i++) {
    const u = backWaveLanes[i];
    const au = Math.abs(u);
    const tipY = 582 + au * 46 + (i % 2 === 0 ? -8 : 6);
    const crestZ = -162 + au * 36; // Pose 2 Side View: onda do cabelo ruivo projeta até -173u em -Z!
    const tipZ = -104 + au * 28;

    push3DHairLockRibbon(
      triangles,
      [
        { p: [u * 26, 1194, -22], hw: 24, thick: 14, sway: 0 },
        { p: [u * 54, 1128, -68 + au * 14], hw: 30, thick: 17, sway: 0.10 },
        { p: [u * 88, 995, -106 + au * 20], hw: 36, thick: 19, sway: 0.28 },
        { p: [u * 138, 845, crestZ * 0.88], hw: 40, thick: 20, sway: 0.52 },
        { p: [u * 158, 710, crestZ], hw: 34, thick: 17, sway: 0.76 },
        { p: [u * 126, tipY, tipZ], hw: 3.5, thick: 3.5, sway: 0.95 },
      ],
      i % 2 === 0 ? P.hairLit : P.hairBase,
      P.hairDeep,
      { t0: 0.46, t1: 0.68, hex: P.hairHighlight }
    );
  }

  _cachedElianaV3 = { triangles };
  return _cachedElianaV3;
}
