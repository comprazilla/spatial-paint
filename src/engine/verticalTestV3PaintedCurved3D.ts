import * as THREE from 'three';
import {
  VERTICAL_TEST_PALETTE,
  vertFrontX,
  vertFrontY,
} from './verticalTestV3Landmarker';
import {
  buildVerticalTestV3True3DHeadAndNeck,
  hexToLinearRgbVertTest,
  type ArticulatedVertTestV3Vertex3D,
  type CurvedFlowVertTestV3Triangle3D,
  type VertTestV3LayerId,
  type VertTestV3PassRole,
} from './verticalTestV3True3DHeadBuilder';

/**
 * verticalTestV3PaintedCurved3D.ts
 *
 * Pipeline Procedural V3 360° em Curvas Pintadas — Teste Vertical (896 × 1200):
 *  - Silhueta 1:1 decalcada na Vista Frontal 0° (A-Pose natural com 5 dedos separados),
 *    Close do Rosto (cabeca Botsch-Kobbelt + olhos esmeralda-ciano + argolas),
 *    Perfil 90° (profundidade Z frente/costas real) e Costas 180°.
 *  - Pecas em camadas reais 360°:
 *      1. Corpo feminino em A-Pose com 5 dedos articulados
 *      2. Top branco sob medida com gola/pala/carcela verde-petroleo e friso dourado
 *      3. Saia plissada verde-petroleo com 9 pregas esculpidas frente e costas
 *      4. Meias 7/8 chumbo escuro
 *      5. Botas de couro marrom com cadarco cruzado, duas tiras e fivelas prata
 *      6. Cabelo bob curto prata-platinado em mechas 3D volumosas
 *  - ZERO aneis trigonometricos empilhados, ZERO UV-spheres, ZERO primitivas, ZERO SDF.
 */

export interface Pt2 {
  x: number;
  y: number;
}

export interface VerticalTestV3PaintedMesh {
  triangles: CurvedFlowVertTestV3Triangle3D[];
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

/** Perfil continuo C2 de borda arredondada (`sqrt(u*(2-u))`), zero efeito placa/balao. */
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
      stack.push({ a, b: m, c, depth: depth + 1 });
    } else {
      const m: Pt2 = { x: (c.x + a.x) * 0.5, y: (c.y + a.y) * 0.5 };
      stack.push({ a, b, c: m, depth: depth + 1 });
      stack.push({ a: m, b, c, depth: depth + 1 });
    }
  }
  return result;
}

// ============================================================================
// 1. SILHUETA 1:1 EM A-POSE NATURAL + 5 DEDOS SEPARADOS (MEDIDOS NA POSE 1)
// ============================================================================

const FINGER_KNUCKLES_RIGHT: Array<{
  pivot: [number, number, number];
  axis: [number, number, number];
  tip: [number, number];
}> = [
  // 0: Polegar interno
  { pivot: [158, 626, 15], axis: [-0.45, -0.35, -0.82], tip: [157, 583] },
  // 1: Indicador
  { pivot: [173, 608, 13], axis: [-0.94, 0.14, -0.30], tip: [175, 560] },
  // 2: Medio
  { pivot: [184, 604, 10], axis: [-0.94, 0.14, -0.30], tip: [189, 556] },
  // 3: Anelar
  { pivot: [194, 606, 8], axis: [-0.94, 0.14, -0.30], tip: [202, 565] },
  // 4: Minimo
  { pivot: [202, 614, 5], axis: [-0.94, 0.14, -0.30], tip: [210, 585] },
];

function buildVerticalTestWeldedBodyLoop(): Pt2[] {
  const rightSide: Array<[number, number]> = [
    // Colarinho cervical soldado com o pescoco (Y = 982..986)
    [0, 986],
    [22, 984],
    [48, 976],
    // Ombro natural -> braco A-pose descendo suavemente (Pose 1: ombro ~92,936 -> cotovelo ~131,766 -> pulso ~181,638)
    [92, 948],
    [106, 910],
    [122, 840],
    [142, 766],
    [166, 700],
    [190, 646],
    [206, 616],
    // 5. Dedo Minimo (externo, tip ~210, 585)
    [214, 594],
    [212, 582],
    [205, 584],
    [202, 604],
    // 4. Dedo Anelar (tip ~202, 565)
    [205, 566],
    [200, 562],
    [194, 570],
    [193, 598],
    // 3. Dedo Medio (tip ~189, 556)
    [192, 558],
    [186, 554],
    [181, 562],
    [181, 598],
    // 2. Indicador (tip ~175, 560)
    [179, 562],
    [173, 558],
    [169, 568],
    [170, 602],
    // 1. Polegar (interno, tip ~157, 583)
    [161, 586],
    [155, 581],
    [151, 590],
    [157, 618],
    // Palma interna -> pulso interno -> antebraco -> cotovelo -> axila
    [167, 638],
    [143, 700],
    [118, 768],
    [98, 836],
    [82, 878],
    // Lateral feminina (busto -> cintura -> quadril)
    [76, 858],
    [66, 816],
    [64, 775],
    [74, 728],
    [84, 676],
    [84, 622],
    // Perna externa: coxa -> joelho -> panturrilha -> tornozelo -> pe/bota
    [82, 540],
    [76, 460],
    [72, 387],
    [72, 300],
    [68, 200],
    [64, 110],
    [72, 46],
    [76, 12],
    [64, 0],
    [24, 0],
    // Perna interna: bota -> tornozelo -> panturrilha -> joelho -> coxa -> gancho
    [24, 50],
    [28, 120],
    [28, 210],
    [28, 300],
    [30, 387],
    [28, 470],
    [24, 550],
    [15, 610],
    [0, 624],
  ];

  return dedupePts(sampleCatmull2D(mirrorRightSideClosed(rightSide), 2, true), 2.2);
}

/**
 * Espinha em curva "S" calibrada 1:1 na Side View 90°.
 */
function evalVertTestSpineZ(x: number, y: number): number {
  const ax = Math.abs(x);
  // Bracos A-pose ficam alinhados no plano do tronco e balancam sutilmente para tras/frente
  if (ax > 90 && y > 545 && y < 955) {
    return lerp(-4.0, 12.0, smoothstep(935, 570, y));
  }
  let z = 0;
  // Busto/torax (+12u) -> lombar (-4u) -> pelve/gluteo (-6u) -> joelho (+4u) -> panturrilha (-8u) -> biqueira (+28u)
  z += Math.exp(-Math.pow((y - 860) / 62, 2)) * 12.0;
  z += Math.exp(-Math.pow((y - 775) / 50, 2)) * 3.0;
  z -= Math.exp(-Math.pow((y - 650) / 55, 2)) * 6.0;
  z += Math.exp(-Math.pow((y - 387) / 55, 2)) * 4.0;
  z -= Math.exp(-Math.pow((y - 260) / 65, 2)) * 9.0;
  z += smoothstep(130, 12, y) * 28.0;
  return z;
}

/**
 * Profundidade 3D real (+Z frente, -Z costas) calibrada 1:1 na Side View 90°.
 */
function evalVertTestBodyDepth(
  x: number,
  y: number,
  sideSign: 1 | -1,
  loop: Pt2[]
): number {
  const ax = Math.abs(x);
  const dEdge = distToLoopBoundary(x, y, loop);

  let maxHalf = 38;
  const isArmRegion = ax > 90 && y > 545 && y < 955;
  if (isArmRegion) {
    maxHalf = y < 640 ? lerp(11.5, 5.5, smoothstep(640, 554, y)) : lerp(22, 12, smoothstep(940, 640, y));
  } else if (y > 950) {
    maxHalf = 25;
  } else if (y > 610) {
    const waistDip = Math.exp(-Math.pow((y - 775) / 52, 2)) * 10;
    maxHalf = 45 - waistDip;
  } else if (y > 110) {
    maxHalf = lerp(22, 39, smoothstep(110, 580, y));
  } else {
    maxHalf = 28;
  }

  const tIn = clamp(dEdge / Math.max(7, maxHalf), 0, 1);
  let dz = smoothDomeProfile(tIn) * maxHalf;

  if (sideSign === 1 && !isArmRegion) {
    // Frente (+Z): busto feminino definido (Side View: +92u!), joelhos, biqueira bota
    if (ax < 82 && y > 785 && y < 940) {
      const bustY = Math.exp(-Math.pow((y - 860) / 38, 2));
      const bustX = Math.exp(-Math.pow((ax - 32) / 30, 2));
      const cleavage = Math.exp(-Math.pow(ax / 12, 2));
      dz += bustY * (bustX * 38.0 - cleavage * 6.0);
    }
    if (y < 115) {
      dz += smoothstep(115, 16, y) * 44.0;
    }
  } else if (sideSign === -1 && !isArmRegion) {
    // Costas (-Z): escapulas, sulco dorsal, gluteos suaves, panturrilha e salto
    if (ax < 78 && y > 750 && y < 945) {
      const groove = Math.exp(-Math.pow(ax / 11, 2));
      const scap = Math.exp(-Math.pow((ax - 34) / 20, 2)) * Math.exp(-Math.pow((y - 885) / 36, 2));
      dz += scap * 6.5 - groove * 4.5;
    }
    if (ax < 88 && y > 580 && y < 720) {
      const gY = Math.exp(-Math.pow((y - 650) / 42, 2));
      const gX = Math.exp(-Math.pow((ax - 38) / 28, 2));
      const cleft = Math.exp(-Math.pow(ax / 12, 2));
      dz += gY * (gX * 22.0 - cleft * 5.5);
    }
    if (y > 200 && y < 340) {
      dz += Math.exp(-Math.pow((y - 265) / 48, 2)) * 9.0;
    }
  }

  return evalVertTestSpineZ(x, y) + sideSign * dz;
}

/**
 * Calcula metadados de Rig GPU V3 para o Teste Vertical (repouso = A-Pose!).
 */
function makeVertTestBodyRigVertex(
  x: number,
  y: number,
  z: number,
  opts?: Partial<ArticulatedVertTestV3Vertex3D>
): ArticulatedVertTestV3Vertex3D {
  const ax = Math.abs(x);
  const side: -1 | 0 | 1 = x > 4 ? 1 : x < -4 ? -1 : 0;

  // Bracos A-pose (pivo ombro |X| = 90, Y = 936): suave transicao da axila ate o antebraco
  let armW = 0;
  if (y >= 550 && y <= 965 && ax >= 80) {
    const dxArm = smoothstep(78, 108, ax);
    const dyArm = smoothstep(970, 920, y);
    armW = dxArm * (y < 915 ? 1.0 : dyArm);
  }

  // Dedos individuais (Y < 632 e armW > 0.7)
  let fingerSide: -1 | 0 | 1 = 0;
  let fingerIdx: 0 | 1 | 2 | 3 | 4 | undefined;
  let phalanxWeight = 0;
  let knucklePivot: [number, number, number] | undefined;
  let curlAxis: [number, number, number] | undefined;

  if (armW > 0.7 && y < 630 && ax > 145) {
    let bestIdx: 0 | 1 | 2 | 3 | 4 = 2;
    let bestD = Infinity;
    for (let f = 0; f < 5; f++) {
      const fk = FINGER_KNUCKLES_RIGHT[f];
      const d = Math.hypot(ax - fk.tip[0], y - fk.tip[1]);
      if (d < bestD) {
        bestD = d;
        bestIdx = f as 0 | 1 | 2 | 3 | 4;
      }
    }
    const fk = FINGER_KNUCKLES_RIGHT[bestIdx];
    const distFromPivot = Math.hypot(ax - fk.pivot[0], y - fk.pivot[1]);
    const tipDist = Math.hypot(fk.tip[0] - fk.pivot[0], fk.tip[1] - fk.pivot[1]);
    phalanxWeight = smoothstep(6, Math.max(18, tipDist), distFromPivot);
    if (phalanxWeight > 0.01) {
      fingerSide = side;
      fingerIdx = bestIdx;
      knucklePivot = [side * fk.pivot[0], fk.pivot[1], fk.pivot[2]];
      // Curling inward & forward (+Z)
      curlAxis = [fk.axis[0], fk.axis[1], side * fk.axis[2]];
    }
  }

  // Pernas (quadril Y=625, joelho Y=387) — exclui bracos que descem ate Y=554!
  const isLegX = ax < 94;
  const legW = isLegX ? smoothstep(655, 590, y) : 0;
  const shinW = isLegX ? smoothstep(415, 355, y) : 0;

  // Recuo Z da pele encoberta pelo top/saia/meia/bota quando o outfit esta visivel
  const underTop = y >= 705 && y <= 975 && ax < 88;
  const underSkirt = y >= 584 && y <= 730 && ax < 94;
  const underStocking = isLegX && y >= 316 && y <= 510;
  const underBoot = isLegX && y < 322;
  const skinRecessZ = underTop || underSkirt || underStocking || underBoot ? 0.80 : 1.0;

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
  out: CurvedFlowVertTestV3Triangle3D[],
  loop: Pt2[],
  hex: string,
  layer: VertTestV3LayerId,
  role: VertTestV3PassRole,
  sideSign: 1 | -1,
  zFn: (x: number, y: number, s: 1 | -1) => number,
  maxEdge: number,
  rigOpts?: Partial<ArticulatedVertTestV3Vertex3D>
) {
  const tris2D = triangulateCurvedLoop(loop, maxEdge);
  const colLin = hexToLinearRgbVertTest(hex);
  for (let i = 0; i < tris2D.length; i++) {
    const [pA, pB, pC] = tris2D[i];
    const zA = zFn(pA.x, pA.y, sideSign);
    const zB = zFn(pB.x, pB.y, sideSign);
    const zC = zFn(pC.x, pC.y, sideSign);
    const vA = makeVertTestBodyRigVertex(pA.x, pA.y, zA, rigOpts);
    const vB = makeVertTestBodyRigVertex(pB.x, pB.y, zB, rigOpts);
    const vC = makeVertTestBodyRigVertex(pC.x, pC.y, zC, rigOpts);

    const crossZ = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
    const flip = sideSign === 1 ? crossZ < 0 : crossZ > 0;
    out.push({
      a: vA,
      b: flip ? vC : vB,
      c: flip ? vB : vC,
      layer,
      role,
      colorLin: colLin,
    });
  }
}

/**
 * Constroi uma mecha 3D volumosa de cabelo a partir de espinha 3D organica.
 */
function push3DHairLockRibbon(
  out: CurvedFlowVertTestV3Triangle3D[],
  spine: Array<{ p: [number, number, number]; hw: number; thick: number; sway: number }>,
  outerHex: string,
  innerHex: string,
  highlightBand?: { t0: number; t1: number; hex: string }
) {
  const n = spine.length;
  if (n < 2) return;

  const colOut = hexToLinearRgbVertTest(outerHex);
  const colIn = hexToLinearRgbVertTest(innerHex);
  const colHi = highlightBand ? hexToLinearRgbVertTest(highlightBand.hex) : colOut;

  const sections: Array<[
    ArticulatedVertTestV3Vertex3D,
    ArticulatedVertTestV3Vertex3D,
    ArticulatedVertTestV3Vertex3D,
    ArticulatedVertTestV3Vertex3D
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
    const O: [number, number, number] = [ox, cur.p[1] > 1162 ? 0.65 : 0.08, oz];

    let bx = T[1] * O[2] - T[2] * O[1];
    let by = T[2] * O[0] - T[0] * O[2];
    let bz = T[0] * O[1] - T[1] * O[0];
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;

    let nx = by * T[2] - bz * T[1];
    let ny = bz * T[0] - bx * T[2];
    let nz = bx * T[1] - by * T[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    if (nx * O[0] + ny * O[1] + nz * O[2] < 0) {
      nx = -nx; ny = -ny; nz = -nz;
    }

    const hw = cur.hw;
    const th = cur.thick;
    const headW = lerp(1.0, 0.72, smoothstep(1045, 985, cur.p[1]));
    const rigBase: Partial<ArticulatedVertTestV3Vertex3D> = {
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
    const pBot: [number, number, number] = [cur.p[0] - nx * (th * 0.6), cur.p[1] - ny * (th * 0.6), cur.p[2] - nz * (th * 0.6)];

    sections.push([
      makeVertTestBodyRigVertex(pL[0], pL[1], pL[2], rigBase),
      makeVertTestBodyRigVertex(pTop[0], pTop[1], pTop[2], rigBase),
      makeVertTestBodyRigVertex(pR[0], pR[1], pR[2], rigBase),
      makeVertTestBodyRigVertex(pBot[0], pBot[1], pBot[2], rigBase),
    ]);
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = sections[i];
    const r1 = sections[i + 1];
    const tMid = (i + 0.5) / (n - 1);
    const isHi = highlightBand && tMid >= highlightBand.t0 && tMid <= highlightBand.t1;
    const cTop = isHi ? colHi : colOut;

    out.push({ a: r0[0], b: r1[0], c: r1[1], layer: 'hair', role: 'base', colorLin: cTop });
    out.push({ a: r0[0], b: r1[1], c: r0[1], layer: 'hair', role: 'base', colorLin: cTop });
    out.push({ a: r0[1], b: r1[1], c: r1[2], layer: 'hair', role: 'base', colorLin: cTop });
    out.push({ a: r0[1], b: r1[2], c: r0[2], layer: 'hair', role: 'base', colorLin: cTop });
    out.push({ a: r0[2], b: r1[2], c: r1[3], layer: 'hair', role: 'shade', colorLin: colIn });
    out.push({ a: r0[2], b: r1[3], c: r0[3], layer: 'hair', role: 'shade', colorLin: colIn });
    out.push({ a: r0[3], b: r1[3], c: r1[0], layer: 'hair', role: 'shade', colorLin: colIn });
    out.push({ a: r0[3], b: r1[0], c: r0[0], layer: 'hair', role: 'shade', colorLin: colIn });
  }
}

// ============================================================================
// 2. CONSTRUTOR PRINCIPAL TESTE VERTICAL V3 (CACHEADO)
// ============================================================================

let _cachedVertTestV3: VerticalTestV3PaintedMesh | null = null;

export function clearVerticalTestV3Cache(): void {
  _cachedVertTestV3 = null;
}

export function buildVerticalTestV3Painted3D(): VerticalTestV3PaintedMesh {
  if (_cachedVertTestV3) return _cachedVertTestV3;

  const P = VERTICAL_TEST_PALETTE;
  const triangles: CurvedFlowVertTestV3Triangle3D[] = [];

  // 1. CABECA 3D VERDADEIRA (1:1 CLOSE DO ROSTO — OLHOS ESMERALDA-CIANO + ARGOLAS PRATA)
  const headTris = buildVerticalTestV3True3DHeadAndNeck();
  for (let i = 0; i < headTris.length; i++) triangles.push(headTris[i]);

  // 2. CORPO FEMININO A-POSE SOLDADO 1:1 (POSE 1 + PROFUNDIDADE POSE 2 + COSTAS POSE 3)
  const bodyLoop = buildVerticalTestWeldedBodyLoop();
  const bodyZ = (x: number, y: number, s: 1 | -1) => evalVertTestBodyDepth(x, y, s, bodyLoop);

  pushPaintedCurveOnSurface(triangles, bodyLoop, P.skinLit, 'bodySkin', 'base', 1, bodyZ, 24);
  pushPaintedCurveOnSurface(triangles, bodyLoop, P.skinBase, 'bodySkin', 'base', -1, bodyZ, 26);

  // Claviculas e sombras de pele na regiao dos ombros / joelhos / coxas
  for (const s of [-1, 1] as const) {
    const clavRibbon = makeStrokedRibbon(
      [
        { x: s * 16, y: 944 },
        { x: s * 42, y: 949 },
        { x: s * 64, y: 944 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(triangles, clavRibbon, P.skinShade, 'bodySkin', 'innerLine', 1, (x, y) => bodyZ(x, y, 1) + 1.1, 10);

    // Sombra sutil na coxa logo abaixo da saia plissada
    const thighCast: Pt2[] = [
      { x: s * 22, y: 588 },
      { x: s * 80, y: 588 },
      { x: s * 78, y: 562 },
      { x: s * 24, y: 564 },
    ];
    pushPaintedCurveOnSurface(triangles, thighCast, P.skinShade, 'bodySkin', 'shade', 1, (x, y) => bodyZ(x, y, 1) + 1.0, 14);
    pushPaintedCurveOnSurface(triangles, thighCast, P.skinShade, 'bodySkin', 'shade', -1, (x, y) => bodyZ(x, y, -1) - 1.0, 14);

    // Sombra de joelho
    const kneeShade: Pt2[] = [
      { x: s * 32, y: 400 },
      { x: s * 68, y: 400 },
      { x: s * 70, y: 374 },
      { x: s * 32, y: 374 },
    ];
    pushPaintedCurveOnSurface(triangles, kneeShade, P.skinShade, 'bodySkin', 'shade', 1, (x, y) => bodyZ(x, y, 1) + 1.1, 12);
  }

  // 3. TOP BRANCO SOB MEDIDA + GOLA & PALA VERDE-PETROLEO + FRISO DOURADO
  const topLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 956],
        [26, 968],
        [36, 984],
        [68, 952],
        [84, 932],
        [80, 882],
        [74, 842],
        [68, 796],
        [72, 742],
        [72, 728],
        [40, 704],
        [0, 692],
      ]),
      2,
      true
    ),
    2.2
  );

  const topZ = (x: number, y: number, s: 1 | -1) => {
    const d = distToLoopBoundary(x, y, topLoop);
    const ax = Math.abs(x);
    const maxH = 50 - Math.exp(-Math.pow((y - 775) / 52, 2)) * 10;
    let dz = smoothDomeProfile(d / maxH) * maxH;
    if (s === 1 && y > 785 && y < 940) {
      const bustY = Math.exp(-Math.pow((y - 860) / 38, 2));
      const bustX = Math.exp(-Math.pow((ax - 32) / 32, 2));
      const bridge = Math.exp(-Math.pow(ax / 24, 2)) * bustY;
      dz += bustY * bustX * 40.0 + bridge * 10.0;
    }
    return evalVertTestSpineZ(x, y) + s * dz;
  };

  pushPaintedCurveOnSurface(triangles, topLoop, P.topWhiteLit, 'topOutfit', 'base', 1, topZ, 20, {
    armWeight: 0,
    clothDrapeWeight: 0.25,
  });
  pushPaintedCurveOnSurface(triangles, topLoop, P.topWhiteBase, 'topOutfit', 'base', -1, topZ, 22, {
    armWeight: 0,
    clothDrapeWeight: 0.25,
  });

  // Pala superior & gola verde-petroleo (frente e costas!)
  const yokeLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 952],
        [24, 968],
        [36, 984],
        [68, 952],
        [83, 932],
        [78, 902],
        [46, 916],
        [0, 926],
      ]),
      2,
      true
    ),
    2.0
  );
  pushPaintedCurveOnSurface(triangles, yokeLoop, P.tealLit, 'topOutfit', 'shade', 1, (x, y) => topZ(x, y, 1) + 1.6, 14, { armWeight: 0 });
  pushPaintedCurveOnSurface(triangles, yokeLoop, P.tealBase, 'topOutfit', 'shade', -1, (x, y) => topZ(x, y, -1) - 1.6, 14, { armWeight: 0 });

  // Faixa vertical central verde-petroleo (carcela frontal + costura traseira)
  const frontPlacket: Pt2[] = [
    { x: -7, y: 954 },
    { x: 7, y: 954 },
    { x: 7, y: 694 },
    { x: -7, y: 694 },
  ];
  pushPaintedCurveOnSurface(triangles, frontPlacket, P.tealBase, 'topOutfit', 'shade', 1, (x, y) => topZ(x, y, 1) + 2.0, 12, { armWeight: 0 });

  const backCenterSeam = makeStrokedRibbon([{ x: 0, y: 952 }, { x: 0, y: 698 }], 2.0);
  pushPaintedCurveOnSurface(triangles, backCenterSeam, P.topWhiteShade, 'topOutfit', 'innerLine', -1, (x, y) => topZ(x, y, -1) - 1.8, 12, { armWeight: 0 });

  // Sombra embaixo do busto na blusa branca
  const underBustShade = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 838],
        [44, 834],
        [70, 846],
        [66, 816],
        [36, 806],
        [0, 812],
      ]),
      2,
      true
    ),
    2.0
  );
  pushPaintedCurveOnSurface(triangles, underBustShade, P.topWhiteShade, 'topOutfit', 'shade', 1, (x, y) => topZ(x, y, 1) + 1.3, 14, { armWeight: 0 });

  // Barra em V verde-petroleo + Frisos Dourados (frente e costas!)
  const hemBandLoop = dedupePts(
    mirrorRightSideClosed([
      [0, 706],
      [42, 718],
      [72, 742],
      [72, 726],
      [40, 702],
      [0, 690],
    ]),
    1.8
  );
  pushPaintedCurveOnSurface(triangles, hemBandLoop, P.tealBase, 'topOutfit', 'shade', 1, (x, y) => topZ(x, y, 1) + 2.1, 12, { armWeight: 0 });
  pushPaintedCurveOnSurface(triangles, hemBandLoop, P.tealBase, 'topOutfit', 'shade', -1, (x, y) => topZ(x, y, -1) - 2.1, 12, { armWeight: 0 });

  const goldHemUpper = makeStrokedRibbon(
    [
      { x: -72, y: 742 },
      { x: -42, y: 718 },
      { x: 0, y: 706 },
      { x: 42, y: 718 },
      { x: 72, y: 742 },
    ],
    2.6
  );
  const goldHemLower = makeStrokedRibbon(
    [
      { x: -72, y: 726 },
      { x: -40, y: 702 },
      { x: 0, y: 690 },
      { x: 40, y: 702 },
      { x: 72, y: 726 },
    ],
    2.4
  );
  const goldYokeTrim = makeStrokedRibbon(
    [
      { x: -79, y: 903 },
      { x: -46, y: 917 },
      { x: 0, y: 926 },
      { x: 46, y: 917 },
      { x: 79, y: 903 },
    ],
    2.8
  );
  const goldCollarTrim = makeStrokedRibbon(
    [
      { x: -35, y: 983 },
      { x: -24, y: 966 },
      { x: 0, y: 952 },
      { x: 24, y: 966 },
      { x: 35, y: 983 },
    ],
    2.5
  );

  for (const rib of [goldHemUpper, goldHemLower, goldYokeTrim, goldCollarTrim]) {
    pushPaintedCurveOnSurface(triangles, rib, P.goldLit, 'topOutfit', 'innerLine', 1, (x, y) => topZ(x, y, 1) + 2.6, 10, { armWeight: 0 });
    pushPaintedCurveOnSurface(triangles, rib, P.goldBase, 'topOutfit', 'innerLine', -1, (x, y) => topZ(x, y, -1) - 2.6, 10, { armWeight: 0 });
  }

  // Costuras laterais escuras do top e pregas verticais finas
  for (const s of [-1, 1] as const) {
    const princessSeam = makeStrokedRibbon(
      [
        { x: s * 42, y: 910 },
        { x: s * 36, y: 856 },
        { x: s * 32, y: 785 },
        { x: s * 36, y: 720 },
      ],
      1.2
    );
    pushPaintedCurveOnSurface(triangles, princessSeam, P.topWhiteShade, 'topOutfit', 'innerLine', 1, (x, y) => topZ(x, y, 1) + 1.5, 10, { armWeight: 0 });
  }

  // 4. SAIA PLISSADA VERDE-PETROLEO (9 PREGAS 360° FRENTE E COSTAS)
  const skirtLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 718],
        [72, 730],
        [106, 668],
        [146, 596],
        [136, 586],
        [68, 580],
        [0, 582],
      ]),
      2,
      true
    ),
    2.2
  );

  const skirtZ = (x: number, y: number, s: 1 | -1) => {
    const tY = smoothstep(730, 580, y);
    const maxW = lerp(74, 146, tY);
    const ax = clamp(Math.abs(x) / maxW, 0, 1);
    const dome = smoothDomeProfile(1 - ax);
    const pleatWave = Math.cos((x / Math.max(40, maxW)) * Math.PI * 8.0) * 5.2 * tY;
    const baseDepth = lerp(52, 98, tY) * dome;
    const zBase = evalVertTestSpineZ(x, y);
    return zBase + s * (baseDepth + pleatWave);
  };

  pushPaintedCurveOnSurface(triangles, skirtLoop, P.skirtLit, 'skirtOutfit', 'base', 1, skirtZ, 18, {
    armWeight: 0,
    legWeight: 0.25,
    shinWeight: 0,
    clothDrapeWeight: 0.85,
  });
  pushPaintedCurveOnSurface(triangles, skirtLoop, P.skirtBase, 'skirtOutfit', 'base', -1, skirtZ, 18, {
    armWeight: 0,
    legWeight: 0.25,
    shinWeight: 0,
    clothDrapeWeight: 0.85,
  });

  // 9 Pregas sombreadas + vincos nitidos frente e costas
  const pleatStops = [-1.0, -0.78, -0.56, -0.34, -0.12, 0.12, 0.34, 0.56, 0.78, 1.0];
  for (let i = 0; i < pleatStops.length - 1; i++) {
    const u0 = pleatStops[i];
    const u1 = pleatStops[i + 1];
    const uMid = (u0 + u1) * 0.5;
    if (i % 2 === 1) {
      const shadePanel: Pt2[] = [
        { x: u0 * 68, y: 718 },
        { x: u1 * 68, y: 718 },
        { x: u1 * 138, y: 584 },
        { x: u0 * 138, y: 584 },
      ];
      pushPaintedCurveOnSurface(triangles, shadePanel, P.skirtShade, 'skirtOutfit', 'shade', 1, (x, y) => skirtZ(x, y, 1) + 1.3, 14, { armWeight: 0, legWeight: 0.25, clothDrapeWeight: 0.85 });
      pushPaintedCurveOnSurface(triangles, shadePanel, P.skirtShade, 'skirtOutfit', 'shade', -1, (x, y) => skirtZ(x, y, -1) - 1.3, 14, { armWeight: 0, legWeight: 0.25, clothDrapeWeight: 0.85 });
    } else {
      const hiPanel: Pt2[] = [
        { x: lerp(u0, uMid, 0.2) * 68, y: 712 },
        { x: lerp(u0, u1, 0.7) * 68, y: 712 },
        { x: lerp(u0, u1, 0.7) * 138, y: 588 },
        { x: lerp(u0, uMid, 0.2) * 138, y: 588 },
      ];
      pushPaintedCurveOnSurface(triangles, hiPanel, P.skirtHighlight, 'skirtOutfit', 'shade', 1, (x, y) => skirtZ(x, y, 1) + 1.2, 14, { armWeight: 0, legWeight: 0.25, clothDrapeWeight: 0.85 });
    }
  }
  for (let i = 1; i < pleatStops.length - 1; i++) {
    const u = pleatStops[i];
    const creaseRib = makeStrokedRibbon(
      [
        { x: u * 68, y: 718 },
        { x: u * 102, y: 652 },
        { x: u * 138, y: 584 },
      ],
      1.6
    );
    pushPaintedCurveOnSurface(triangles, creaseRib, P.tealDeep, 'skirtOutfit', 'innerLine', 1, (x, y) => skirtZ(x, y, 1) + 2.0, 12, { armWeight: 0, legWeight: 0.25, clothDrapeWeight: 0.85 });
    pushPaintedCurveOnSurface(triangles, creaseRib, P.tealDeep, 'skirtOutfit', 'innerLine', -1, (x, y) => skirtZ(x, y, -1) - 2.0, 12, { armWeight: 0, legWeight: 0.25, clothDrapeWeight: 0.85 });
  }

  // 5. MEIAS 7/8 CHUMBO ESCURO (Y = 510 -> 318)
  const rightStockingCtrl: Pt2[] = [
    { x: 25, y: 510 },
    { x: 82, y: 512 },
    { x: 78, y: 450 },
    { x: 74, y: 387 },
    { x: 74, y: 318 },
    { x: 26, y: 318 },
    { x: 28, y: 387 },
    { x: 27, y: 455 },
  ];
  for (const s of [-1, 1] as const) {
    const stLoop = dedupePts(
      sampleCatmull2D(s === 1 ? rightStockingCtrl : mirrorLoopX(rightStockingCtrl), 2, true),
      2.0
    );
    const stZ = (x: number, y: number, side: 1 | -1) => {
      const d = distToLoopBoundary(x, y, stLoop);
      const maxH = lerp(28, 36, smoothstep(318, 510, y));
      const dz = smoothDomeProfile(d / maxH) * maxH;
      return evalVertTestSpineZ(x, y) + side * dz;
    };
    const legRig: Partial<ArticulatedVertTestV3Vertex3D> = { legSide: s, legWeight: 1, armWeight: 0 };
    pushPaintedCurveOnSurface(triangles, stLoop, P.stockingLit, 'stockings', 'base', 1, stZ, 16, legRig);
    pushPaintedCurveOnSurface(triangles, stLoop, P.stockingBase, 'stockings', 'base', -1, stZ, 16, legRig);

    // Borda superior da meia 7/8
    const rimBand: Pt2[] = [
      { x: s * 25, y: 512 },
      { x: s * 82, y: 514 },
      { x: s * 81, y: 498 },
      { x: s * 26, y: 496 },
    ];
    pushPaintedCurveOnSurface(triangles, rimBand, P.stockingShade, 'stockings', 'shade', 1, (x, y) => stZ(x, y, 1) + 1.2, 12, legRig);
    pushPaintedCurveOnSurface(triangles, rimBand, P.stockingShade, 'stockings', 'shade', -1, (x, y) => stZ(x, y, -1) - 1.2, 12, legRig);
  }

  // 6. BOTAS DE COURO MARROM COM CADARCOS E FIVELAS PRATA (Y = 324 -> 0)
  const rightBootCtrl: Pt2[] = [
    { x: 24, y: 324 },
    { x: 75, y: 326 },
    { x: 75, y: 260 },
    { x: 71, y: 185 },
    { x: 67, y: 112 },
    { x: 75, y: 50 },
    { x: 80, y: 12 },
    { x: 66, y: 0 },
    { x: 22, y: 0 },
    { x: 20, y: 48 },
    { x: 26, y: 115 },
    { x: 26, y: 200 },
    { x: 25, y: 270 },
  ];

  for (const s of [-1, 1] as const) {
    const bootLoop = dedupePts(
      sampleCatmull2D(s === 1 ? rightBootCtrl : mirrorLoopX(rightBootCtrl), 2, true),
      2.0
    );
    const bootZ = (x: number, y: number, side: 1 | -1) => {
      const d = distToLoopBoundary(x, y, bootLoop);
      const maxH = lerp(33, 27, smoothstep(60, 320, y));
      let dz = smoothDomeProfile(d / maxH) * maxH;
      if (side === 1) {
        // Biqueira projetada +Z (Side View: +106u!)
        dz += smoothstep(105, 8, y) * 56.0;
      } else {
        // Salto e panturrilha traseira (-Z)
        dz += Math.exp(-Math.pow((y - 255) / 50, 2)) * 9.0 + smoothstep(60, 0, y) * 14.0;
      }
      return evalVertTestSpineZ(x, y) + side * dz;
    };
    const bootRig: Partial<ArticulatedVertTestV3Vertex3D> = {
      legSide: s,
      legWeight: 1,
      shinWeight: 1,
      armWeight: 0,
    };

    pushPaintedCurveOnSurface(triangles, bootLoop, P.bootBase, 'boots', 'base', 1, bootZ, 16, bootRig);
    pushPaintedCurveOnSurface(triangles, bootLoop, P.bootShade, 'boots', 'base', -1, bootZ, 16, bootRig);

    // Solado escuro + salto (Y = 0..22)
    const soleLoop: Pt2[] = [
      { x: s * 22, y: 22 },
      { x: s * 78, y: 22 },
      { x: s * 68, y: 0 },
      { x: s * 22, y: 0 },
    ];
    pushPaintedCurveOnSurface(triangles, soleLoop, P.bootSole, 'boots', 'shade', 1, (x, y) => bootZ(x, y, 1) + 1.8, 12, bootRig);
    pushPaintedCurveOnSurface(triangles, soleLoop, P.bootSole, 'boots', 'shade', -1, (x, y) => bootZ(x, y, -1) - 1.8, 12, bootRig);

    // Duas tiras de couro (cano superior Y=286..310 e tornozelo Y=106..126) + fivelas prata
    for (const [yBot, yTop] of [[288, 310], [108, 128]] as const) {
      const strapLoop: Pt2[] = [
        { x: s * 25, y: yTop },
        { x: s * 74, y: yTop },
        { x: s * 74, y: yBot },
        { x: s * 25, y: yBot },
      ];
      pushPaintedCurveOnSurface(triangles, strapLoop, P.bootLit, 'boots', 'shade', 1, (x, y) => bootZ(x, y, 1) + 2.0, 12, bootRig);
      pushPaintedCurveOnSurface(triangles, strapLoop, P.bootLit, 'boots', 'shade', -1, (x, y) => bootZ(x, y, -1) - 2.0, 12, bootRig);

      // Fivela metalica lateral externa
      const bx0 = Math.min(s * 60, s * 73);
      const bx1 = Math.max(s * 60, s * 73);
      const buckleLoop: Pt2[] = [
        { x: bx0, y: yTop + 2 },
        { x: bx1, y: yTop + 2 },
        { x: bx1, y: yBot - 2 },
        { x: bx0, y: yBot - 2 },
      ];
      pushPaintedCurveOnSurface(triangles, buckleLoop, P.buckleMetal, 'boots', 'innerLine', 1, (x, y) => bootZ(x, y, 1) + 2.8, 8, bootRig);
    }

    // Lingua central da bota + cadarcos cruzados em X (Y = 85..282)
    const cx = s * vertFrontX(285); // ~54.6 (eixo frontal da bota)
    const tongueLoop: Pt2[] = [
      { x: cx - 7, y: 286 },
      { x: cx + 7, y: 286 },
      { x: cx + 7, y: 80 },
      { x: cx - 7, y: 80 },
    ];
    pushPaintedCurveOnSurface(triangles, tongueLoop, P.bootDeep, 'boots', 'shade', 1, (x, y) => bootZ(x, y, 1) + 1.6, 12, bootRig);

    for (let k = 0; k < 6; k++) {
      const ly0 = 92 + k * 30;
      const ly1 = ly0 + 22;
      const laceA = makeStrokedRibbon([{ x: cx - 9, y: ly0 }, { x: cx + 9, y: ly1 }], 1.5);
      const laceB = makeStrokedRibbon([{ x: cx + 9, y: ly0 }, { x: cx - 9, y: ly1 }], 1.5);
      pushPaintedCurveOnSurface(triangles, laceA, P.inkDark, 'boots', 'innerLine', 1, (x, y) => bootZ(x, y, 1) + 2.5, 8, bootRig);
      pushPaintedCurveOnSurface(triangles, laceB, P.inkDark, 'boots', 'innerLine', 1, (x, y) => bootZ(x, y, 1) + 2.5, 8, bootRig);
    }
  }

  // 7. CABELO BOB CURTO PRATA-PLATINADO EM MECHAS 3D VOLUMOSAS
  // A. Calota superior envolvendo o topo do cranio (Y = 1098..1202)
  const hairCapLoop = dedupePts(
    sampleCatmull2D(
      mirrorRightSideClosed([
        [0, 1202],
        [44, 1196],
        [68, 1170],
        [76, 1126],
        [72, 1086],
        [52, 1094],
        [30, 1124],
        [10, 1142],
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
  pushPaintedCurveOnSurface(triangles, hairCapLoop, P.hairLit, 'hair', 'base', 1, hairCapFrontZ, 16, { headRotWeight: 1 });

  // Brilho "angel ring" prata luminoso no topo do bob
  const haloRibbon = makeStrokedRibbon(
    [
      { x: -54, y: 1152 },
      { x: -28, y: 1166 },
      { x: 0, y: 1172 },
      { x: 28, y: 1166 },
      { x: 54, y: 1152 },
    ],
    6.5
  );
  pushPaintedCurveOnSurface(
    triangles,
    haloRibbon,
    P.hairHighlight,
    'hair',
    'innerLine',
    1,
    (x, y) => hairCapFrontZ(x, y) + 2.5,
    10,
    { headRotWeight: 1 }
  );

  // B. Franja em mechas finas apontadas + mechas laterais do bob ate o queixo (Y=1004)
  for (const s of [-1, 1] as const) {
    // Mecha central fina caindo entre os olhos (caracteristica do Close do Rosto!)
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 2, 1192, 34], hw: 11, thick: 7, sway: 0 },
        { p: [s * 8, 1154, 62], hw: 12, thick: 8, sway: 0.04 },
        { p: [s * 12, 1116, 68], hw: 8, thick: 5, sway: 0.08 },
        { p: [s * 10, 1088, 66], hw: 1.5, thick: 2, sway: 0.12 },
      ],
      P.hairLit,
      P.hairShade,
      { t0: 0.18, t1: 0.42, hex: P.hairHighlight }
    );

    // Mecha diagonal da franja contornando a sobrancelha
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 16, 1192, 28], hw: 15, thick: 9, sway: 0 },
        { p: [s * 34, 1156, 56], hw: 17, thick: 10, sway: 0.05 },
        { p: [s * 48, 1112, 56], hw: 13, thick: 8, sway: 0.10 },
        { p: [s * 54, 1076, 46], hw: 6, thick: 4, sway: 0.14 },
        { p: [s * 50, 1054, 42], hw: 1.5, thick: 1.8, sway: 0.18 },
      ],
      P.hairBase,
      P.hairDeep,
      { t0: 0.15, t1: 0.35, hex: P.hairHighlight }
    );

    // Mecha lateral icônica do Bob (abraça a bochecha e curva suavemente para dentro no queixo!)
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 34, 1188, 8], hw: 20, thick: 12, sway: 0 },
        { p: [s * 66, 1142, 22], hw: 22, thick: 13, sway: 0.08 },
        { p: [s * 76, 1082, 18], hw: 22, thick: 13, sway: 0.16 },
        { p: [s * 76, 1034, 12], hw: 17, thick: 10, sway: 0.24 },
        { p: [s * 62, 1004, 10], hw: 3.0, thick: 3.0, sway: 0.32 },
      ],
      P.hairLit,
      P.hairShade,
      { t0: 0.14, t1: 0.36, hex: P.hairHighlight }
    );

    // Mecha temporal cobrindo atras da orelha/argola ate a nuca
    push3DHairLockRibbon(
      triangles,
      [
        { p: [s * 42, 1184, -18], hw: 24, thick: 14, sway: 0 },
        { p: [s * 72, 1130, -24], hw: 26, thick: 15, sway: 0.10 },
        { p: [s * 78, 1068, -28], hw: 24, thick: 14, sway: 0.20 },
        { p: [s * 64, 1018, -24], hw: 12, thick: 8, sway: 0.28 },
        { p: [s * 52, 998, -18], hw: 2.0, thick: 2.0, sway: 0.34 },
      ],
      P.hairBase,
      P.hairDeep,
      { t0: 0.16, t1: 0.34, hex: P.hairHighlight }
    );
  }

  // C. Cupula traseira do Bob em 7 mechas 3D fechadas (calibrada na Side View -87u e Back View Y=1004!)
  const bobBackAngles = [-0.95, -0.64, -0.32, 0.0, 0.32, 0.64, 0.95];
  for (let i = 0; i < bobBackAngles.length; i++) {
    const u = bobBackAngles[i];
    const au = Math.abs(u);
    const tipY = 1006 + au * 10 + (i % 2 === 0 ? -4 : 3);
    const occZ = -86 + au * 28; // Side View: cabelo bob alcanca -87u!
    const tipZ = -68 + au * 26;

    push3DHairLockRibbon(
      triangles,
      [
        { p: [u * 24, 1196, -20], hw: 24, thick: 14, sway: 0 },
        { p: [u * 50, 1152, -62 + au * 16], hw: 28, thick: 16, sway: 0.08 },
        { p: [u * 64, 1094, occZ], hw: 28, thick: 16, sway: 0.18 },
        { p: [u * 58, 1044, lerp(occZ, tipZ, 0.55)], hw: 20, thick: 12, sway: 0.28 },
        { p: [u * 48, tipY, tipZ], hw: 2.5, thick: 2.5, sway: 0.35 },
      ],
      i % 2 === 0 ? P.hairLit : P.hairBase,
      P.hairDeep,
      { t0: 0.16, t1: 0.36, hex: P.hairHighlight }
    );
  }

  _cachedVertTestV3 = { triangles };
  return _cachedVertTestV3;
}
