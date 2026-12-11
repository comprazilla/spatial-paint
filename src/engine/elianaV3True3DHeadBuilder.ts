import { ELIANA_MASTER_PALETTE } from './elianaV3Landmarker';

/**
 * elianaV3True3DHeadBuilder.ts
 *
 * Cabeça Anime Feminina 3D Verdadeira (Botsch-Kobbelt Remeshing) para a Princesa Eliana
 * construída a partir do Landmarker denso passado diretamente no ROSTO DA PRIMEIRA POSE (`FRONT VIEW 0°`)
 * e cruzada com o contorno lateral da SEGUNDA POSE (`SIDE VIEW 90°`) de
 * `src/assets/images/eliana_master_datasheet_1796851694623.jpg` (1376 × 768):
 *  - Topo crânio Y = 1200 (pxY = 68), olhos castanho-âmbar Y = 1089 (pxY = 126.2, |X| = 33.4),
 *    ponta do nariz Y = 1064 (pxY = 139), boca sorridente Y = 1039.5 (pxY = 152),
 *    queixo em V Y = 1014.6 (pxY = 165), base do pescoço/gola Y = 978 (pxY = 184).
 *  - Olhos côncavos "Follow-Me" castanho-âmbar com pupila + 2 brilhos especulares,
 *    pálpebra dupla, cílios curvos, sobrancelhas arqueadas, orelhas esculpidas 3D
 *    e boca 3D com cavidade oral real (dentes + língua) que sorri e fala.
 *  - ZERO anéis trigonométricos empilhados, ZERO UV-spheres, ZERO primitivas, ZERO SDF.
 */

export type Vec3 = [number, number, number];

export type ElianaV3LayerId =
  | 'bodySkin'
  | 'headFace'
  | 'eyes'
  | 'hair'
  | 'tshirtOutfit'
  | 'shortsOutfit'
  | 'sneakers';

export type ElianaV3PassRole = 'base' | 'shade' | 'innerLine' | 'outerLine';

export interface ElianaHeadRigMeta {
  sideSign?: -1 | 0 | 1;
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  lowerLidWeight?: number;
  eyeGazeWeight?: number;
  browWeight?: number;
  headRotWeight?: number;
}

export interface ArticulatedElianaV3Vertex3D {
  rest: [number, number, number];
  jawWeight?: number;
  upperLipWeight?: number;
  lowerLipWeight?: number;
  mouthCornerSide?: -1 | 0 | 1;
  mouthCavityDepth?: number;
  eyelidWeight?: number;
  lowerLidWeight?: number;
  eyeGazeWeight?: number;
  browWeight?: number;
  browInnerWeight?: number;
  headRotWeight?: number;
  armSide?: -1 | 0 | 1;
  armWeight?: number;
  fingerSide?: -1 | 0 | 1;
  fingerIdx?: 0 | 1 | 2 | 3 | 4;
  phalanxWeight?: number;
  knucklePivot?: [number, number, number];
  curlAxis?: [number, number, number];
  legSide?: -1 | 0 | 1;
  legWeight?: number;
  shinWeight?: number;
  clothDrapeWeight?: number;
  hairSwayWeight?: number;
  skinRecessZ?: number;
}

export interface CurvedFlowElianaV3Triangle3D {
  a: ArticulatedElianaV3Vertex3D;
  b: ArticulatedElianaV3Vertex3D;
  c: ArticulatedElianaV3Vertex3D;
  layer: ElianaV3LayerId;
  role: ElianaV3PassRole;
  colorLin: [number, number, number];
  colorRgb?: [number, number, number];
}

interface HeadPt {
  p: Vec3;
  w: ElianaHeadRigMeta;
}

interface RawHeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: ElianaHeadRigMeta;
  wb: ElianaHeadRigMeta;
  wc: ElianaHeadRigMeta;
  hex: string;
  layer: ElianaV3LayerId;
  role: ElianaV3PassRole;
  retarget: boolean;
}

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const _hexCache = new Map<string, [number, number, number]>();

export function hexToLinearRgbEliana(hex: string): [number, number, number] {
  const cached = _hexCache.get(hex);
  if (cached) return cached;
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const out: [number, number, number] = [
    srgbChannelToLinear(r),
    srgbChannelToLinear(g),
    srgbChannelToLinear(b),
  ];
  _hexCache.set(hex, out);
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function mixMeta(a: ElianaHeadRigMeta, b: ElianaHeadRigMeta, t: number): ElianaHeadRigMeta {
  const mixN = (va?: number, vb?: number) => {
    const x = va ?? 0;
    const y = vb ?? 0;
    const res = x + (y - x) * t;
    return Math.abs(res) < 1e-4 ? undefined : res;
  };
  return {
    sideSign: t < 0.5 ? a.sideSign : b.sideSign,
    jawWeight: mixN(a.jawWeight, b.jawWeight),
    upperLipWeight: mixN(a.upperLipWeight, b.upperLipWeight),
    lowerLipWeight: mixN(a.lowerLipWeight, b.lowerLipWeight),
    mouthCornerSide: t < 0.5 ? a.mouthCornerSide : b.mouthCornerSide,
    mouthCavityDepth: mixN(a.mouthCavityDepth, b.mouthCavityDepth),
    eyelidWeight: mixN(a.eyelidWeight, b.eyelidWeight),
    lowerLidWeight: mixN(a.lowerLidWeight, b.lowerLidWeight),
    eyeGazeWeight: mixN(a.eyeGazeWeight, b.eyeGazeWeight),
    browWeight: mixN(a.browWeight, b.browWeight),
    headRotWeight: mixN(a.headRotWeight, b.headRotWeight),
  };
}

function subdivideHeadRegionBotsch(tris: RawHeadTri[], targetEdge = 10.2, relaxIters = 2): RawHeadTri[] {
  const splitPool: RawHeadTri[] = [];
  const passPool: RawHeadTri[] = [];
  for (let i = 0; i < tris.length; i++) {
    if (tris[i].retarget) splitPool.push(tris[i]);
    else passPool.push(tris[i]);
  }

  let cur = splitPool;
  for (let pass = 0; pass < 3; pass++) {
    const next: RawHeadTri[] = [];
    let didSplit = false;
    for (let i = 0; i < cur.length; i++) {
      const tr = cur[i];
      const dAB = dist3(tr.a, tr.b);
      const dBC = dist3(tr.b, tr.c);
      const dCA = dist3(tr.c, tr.a);
      const maxD = Math.max(dAB, dBC, dCA);
      if (maxD <= targetEdge) {
        next.push(tr);
        continue;
      }
      didSplit = true;
      if (dAB >= dBC && dAB >= dCA) {
        const m = lerp3(tr.a, tr.b, 0.5);
        const wm = mixMeta(tr.wa, tr.wb, 0.5);
        next.push({ ...tr, b: m, wb: wm }, { ...tr, a: m, wa: wm });
      } else if (dBC >= dAB && dBC >= dCA) {
        const m = lerp3(tr.b, tr.c, 0.5);
        const wm = mixMeta(tr.wb, tr.wc, 0.5);
        next.push({ ...tr, c: m, wc: wm }, { ...tr, b: m, wb: wm });
      } else {
        const m = lerp3(tr.c, tr.a, 0.5);
        const wm = mixMeta(tr.wc, tr.wa, 0.5);
        next.push({ ...tr, c: m, wc: wm }, { ...tr, a: m, wa: wm });
      }
    }
    cur = next;
    if (!didSplit) break;
  }

  const keyOf = (p: Vec3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
  const vMap = new Map<string, Vec3>();
  const adj = new Map<string, Set<string>>();
  const faceCount = new Map<string, number>();

  for (let i = 0; i < cur.length; i++) {
    const pts = [cur[i].a, cur[i].b, cur[i].c];
    const ks = pts.map(keyOf);
    for (let k = 0; k < 3; k++) {
      if (!vMap.has(ks[k])) vMap.set(ks[k], [...pts[k]] as Vec3);
      if (!adj.has(ks[k])) adj.set(ks[k], new Set());
      faceCount.set(ks[k], (faceCount.get(ks[k]) ?? 0) + 1);
    }
    for (let k = 0; k < 3; k++) {
      adj.get(ks[k])!.add(ks[(k + 1) % 3]);
      adj.get(ks[k])!.add(ks[(k + 2) % 3]);
    }
  }

  for (let it = 0; it < relaxIters; it++) {
    const nextPos = new Map<string, Vec3>();
    for (const [k, pos] of vMap.entries()) {
      const nbs = adj.get(k);
      if (!nbs || nbs.size < 4 || (faceCount.get(k) ?? 0) < 4) {
        nextPos.set(k, pos);
        continue;
      }
      if (Math.abs(pos[0]) < 1.2 || pos[1] < 986) {
        nextPos.set(k, pos);
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (const nk of nbs) {
        const np = vMap.get(nk)!;
        sx += np[0];
        sy += np[1];
        sz += np[2];
      }
      const n = nbs.size;
      const ax = sx / n, ay = sy / n, az = sz / n;
      nextPos.set(k, [
        pos[0] + (ax - pos[0]) * 0.16,
        pos[1] + (ay - pos[1]) * 0.16,
        pos[2] + (az - pos[2]) * 0.16,
      ]);
    }
    for (const [k, p] of nextPos.entries()) vMap.set(k, p);
  }

  const out: RawHeadTri[] = [];
  for (let i = 0; i < cur.length; i++) {
    const tr = cur[i];
    out.push({
      ...tr,
      a: vMap.get(keyOf(tr.a)) ?? tr.a,
      b: vMap.get(keyOf(tr.b)) ?? tr.b,
      c: vMap.get(keyOf(tr.c)) ?? tr.c,
    });
  }
  return out.concat(passPool);
}

function toRigVertex(p: Vec3, w: ElianaHeadRigMeta): ArticulatedElianaV3Vertex3D {
  const y = p[1];
  const headW = w.headRotWeight ?? (y >= 1002 ? 1 : clamp((y - 972) / 30, 0, 1));
  return {
    rest: [p[0], p[1], p[2]],
    jawWeight: w.jawWeight,
    upperLipWeight: w.upperLipWeight,
    lowerLipWeight: w.lowerLipWeight,
    mouthCornerSide: w.mouthCornerSide,
    mouthCavityDepth: w.mouthCavityDepth,
    eyelidWeight: w.eyelidWeight,
    lowerLidWeight: w.lowerLidWeight,
    eyeGazeWeight: w.eyeGazeWeight,
    browWeight: w.browWeight,
    headRotWeight: headW,
    armSide: 0,
    armWeight: 0,
    legSide: 0,
    legWeight: 0,
    shinWeight: 0,
    clothDrapeWeight: 0,
    hairSwayWeight: 0,
    skinRecessZ: 1.0,
  };
}

function evalJawChinWeight(y: number, z: number): number {
  if (z < 18 || y > 1044) return 0;
  return clamp((1044 - y) / 30, 0, 1) * 0.85;
}

export function buildElianaV3True3DHeadAndNeck(): CurvedFlowElianaV3Triangle3D[] {
  const P = ELIANA_MASTER_PALETTE;
  const raw: RawHeadTri[] = [];

  const pushTri = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    hex: string,
    layer: ElianaV3LayerId,
    role: ElianaV3PassRole,
    retarget = true
  ) => {
    raw.push({ a: A.p, b: B.p, c: C.p, wa: A.w, wb: B.w, wc: C.w, hex, layer, role, retarget });
  };

  const pushQuad = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    D: HeadPt,
    hex: string,
    layer: ElianaV3LayerId,
    role: ElianaV3PassRole,
    retarget = true
  ) => {
    pushTri(A, B, C, hex, layer, role, retarget);
    pushTri(A, C, D, hex, layer, role, retarget);
  };

  const pt = (x: number, y: number, z: number, w: ElianaHeadRigMeta = {}): HeadPt => ({
    p: [x, y, z],
    w,
  });

  // =========================================================================
  // 1. CALOTA CRANIANA, ROSTO DA POSE 1, NARIZ, BOCA 3D, ORELHAS & PESCOÇO
  // (Calibrado 1:1 nos pixels do Rosto da Pose 1 + Contorno Lateral da Pose 2)
  // =========================================================================
  const midCrown = pt(0, 1196, 6);
  const midForeTop = pt(0, 1166, 48);
  const midForeMid = pt(0, 1134, 63);
  const midGlabella = pt(0, 1112, 65);
  const midNoseRoot = pt(0, 1094, 67);
  const midNoseBridge = pt(0, 1079, 71.5);
  const midNoseTip = pt(0, 1064, 76.5);
  const midSubnasale = pt(0, 1056, 68.5);
  const midPhiltrum = pt(0, 1048, 67.5);
  const midCupid = pt(0, 1043.2, 68.2, { upperLipWeight: 0.9 });
  const midUpperLipBot = pt(0, 1040.5, 67.4, { upperLipWeight: 1.0 });
  const midLowerLipTop = pt(0, 1038.8, 67.0, { lowerLipWeight: 1.0, jawWeight: 0.85 });
  const midLowerLipBot = pt(0, 1035.2, 65.6, { lowerLipWeight: 0.85, jawWeight: 0.92 });
  const midMentolabial = pt(0, 1028.0, 59.5, { jawWeight: 0.94 });
  const midChin = pt(0, 1014.6, 54.0, { jawWeight: 0.96 });
  const midUnderChin = pt(0, 1006.0, 30.0, { jawWeight: 0.8 });
  const midThroat = pt(0, 994.0, 16.0, { headRotWeight: 0.65 });
  const midNeckBase = pt(0, 976.0, 14.0, { headRotWeight: 0.08 });

  const midOccTop = pt(0, 1190, -34);
  const midOccHi = pt(0, 1150, -72);
  const midOccMid = pt(0, 1102, -76);
  const midOccLow = pt(0, 1052, -64);
  const midNapeTop = pt(0, 1018, -35, { headRotWeight: 0.9 });
  const midNapeMid = pt(0, 996, -22, { headRotWeight: 0.55 });
  const midNapeBase = pt(0, 976, -20, { headRotWeight: 0.08 });

  for (const s of [-1, 1] as const) {
    const orient = (
      a: HeadPt,
      b: HeadPt,
      c: HeadPt,
      hex: string,
      layer: ElianaV3LayerId = 'headFace',
      role: ElianaV3PassRole = 'base',
      retarget = true
    ) => {
      if (s === 1) pushTri(a, b, c, hex, layer, role, retarget);
      else pushTri(a, c, b, hex, layer, role, retarget);
    };
    const orientQ = (
      a: HeadPt,
      b: HeadPt,
      c: HeadPt,
      d: HeadPt,
      hex: string,
      layer: ElianaV3LayerId = 'headFace',
      role: ElianaV3PassRole = 'base',
      retarget = true
    ) => {
      if (s === 1) pushQuad(a, b, c, d, hex, layer, role, retarget);
      else pushQuad(a, d, c, b, hex, layer, role, retarget);
    };

    const cr1 = pt(s * 26, 1191, 14);
    const cr2 = pt(s * 50, 1174, 16);
    const par = pt(s * 66, 1146, 18);
    const tmpHi = pt(s * 65, 1114, 24);
    const tmpMid = pt(s * 61, 1088, 28);

    const ftLat = pt(s * 35, 1158, 44);
    const fmLat = pt(s * 36, 1128, 54);
    const browIn = pt(s * 18, 1110, 64, { browWeight: 1 });
    const browPeak = pt(s * 32, 1114, 61, { browWeight: 1 });
    const browOut = pt(s * 52, 1106, 48, { browWeight: 0.85 });

    // Órbita ocular medida nos pixels dos olhos da Pose 1 (pxY = 121.5..131.2, |X| = 21..50)
    const eyeIn = pt(s * 20, 1088, 59);
    const eyeTopIn = pt(s * 26, 1096.5, 61.5, { eyelidWeight: 0.9 });
    const eyeTopC = pt(s * 34.4, 1098.4, 60.8, { eyelidWeight: 1.0 });
    const eyeTopOut = pt(s * 43, 1095.0, 56.5, { eyelidWeight: 0.9 });
    const eyeOut = pt(s * 49.5, 1088.5, 51);
    const eyeBotOut = pt(s * 42.5, 1080.5, 56, { lowerLidWeight: 0.85 });
    const eyeBotC = pt(s * 33.4, 1079.0, 59.5, { lowerLidWeight: 1.0 });
    const eyeBotIn = pt(s * 25.5, 1081.5, 59.5, { lowerLidWeight: 0.85 });

    // Fundo da órbita ocular côncava (-5.5u)
    const sockC = pt(s * 33.4, 1089, 52.5);
    const sockTop = pt(s * 33.4, 1096, 53.5);
    const sockBot = pt(s * 33.4, 1082, 54.0);

    // Nariz, bochechas e mandíbula em V da Pose 1
    const noseBridgeLat = pt(s * 4.8, 1079, 68);
    const noseWing = pt(s * 6.5, 1063, 69);
    const cheekIn = pt(s * 21, 1066, 61);
    const cheekHi = pt(s * 40, 1067, 52);
    const cheekOut = pt(s * 54, 1068, 34);
    const cheekMid = pt(s * 25, 1050, 61);
    const jawHi = pt(s * 48, 1048, 31, { jawWeight: evalJawChinWeight(1048, 31) });
    const jawAng = pt(s * 37, 1035, 36, { jawWeight: evalJawChinWeight(1035, 36) });
    const jawLow = pt(s * 20, 1023, 46, { jawWeight: evalJawChinWeight(1023, 46) });
    const chinSide = pt(s * 9, 1017, 52, { jawWeight: 0.94 });

    // Boca sorridente suave da Pose 1 (comissuras levemente elevadas em Y = 1041.8)
    const lipUpLat = pt(s * 6.5, 1042.2, 66.8, { upperLipWeight: 0.9 });
    const mouthCorner = pt(s * 13.4, 1041.8, 63.5, {
      mouthCornerSide: s,
      upperLipWeight: 0.45,
      lowerLipWeight: 0.45,
      jawWeight: 0.5,
    });
    const lipLowLat = pt(s * 6.5, 1036.8, 65.2, { lowerLipWeight: 0.85, jawWeight: 0.9 });

    // Calota & testa
    orient(midCrown, midForeTop, cr1, P.skinLit);
    orient(cr1, midForeTop, ftLat, P.skinLit);
    orient(cr1, ftLat, cr2, P.skinBase);
    orient(cr2, ftLat, par, P.skinBase);
    orient(par, ftLat, fmLat, P.skinBase);
    orient(par, fmLat, tmpHi, P.skinWarm);
    orient(midForeTop, midForeMid, ftLat, P.skinLit);
    orient(ftLat, midForeMid, fmLat, P.skinLit);
    orient(midForeMid, midGlabella, fmLat, P.skinLit);
    orient(fmLat, midGlabella, browIn, P.skinLit);
    orient(fmLat, browIn, browPeak, P.skinLit);
    orient(fmLat, browPeak, tmpHi, P.skinBase);
    orient(tmpHi, browPeak, browOut, P.skinWarm);
    orient(tmpHi, browOut, tmpMid, P.skinWarm);

    // Arco supraorbital
    orient(midGlabella, midNoseRoot, browIn, P.skinLit);
    orient(browIn, midNoseRoot, eyeIn, P.skinBase);
    orient(browIn, eyeIn, eyeTopIn, P.skinWarm);
    orient(browIn, eyeTopIn, browPeak, P.skinLit);
    orient(browPeak, eyeTopIn, eyeTopC, P.skinWarm);
    orient(browPeak, eyeTopC, eyeTopOut, P.skinWarm);
    orient(browPeak, eyeTopOut, browOut, P.skinBase);
    orient(browOut, eyeTopOut, eyeOut, P.skinWarm);
    orient(browOut, eyeOut, tmpMid, P.skinWarm);

    // Fundo da órbita côncava (esclera)
    orient(eyeIn, eyeTopIn, sockTop, P.scleraDeep, 'headFace', 'shade', false);
    orient(eyeTopIn, eyeTopC, sockTop, P.scleraDeep, 'headFace', 'shade', false);
    orient(eyeTopC, eyeTopOut, sockTop, P.scleraDeep, 'headFace', 'shade', false);
    orient(eyeTopOut, eyeOut, sockC, P.scleraShade, 'headFace', 'shade', false);
    orient(eyeIn, sockTop, sockC, P.scleraShade, 'headFace', 'shade', false);
    orient(eyeIn, sockC, eyeBotIn, P.scleraShade, 'headFace', 'shade', false);
    orient(eyeBotIn, sockC, sockBot, P.scleraLit, 'headFace', 'base', false);
    orient(eyeBotIn, sockBot, eyeBotC, P.scleraLit, 'headFace', 'base', false);
    orient(eyeBotC, sockBot, eyeBotOut, P.scleraLit, 'headFace', 'base', false);
    orient(eyeBotOut, sockBot, sockC, P.scleraLit, 'headFace', 'base', false);
    orient(eyeBotOut, sockC, eyeOut, P.scleraShade, 'headFace', 'shade', false);
    orient(sockTop, sockC, eyeTopOut, P.scleraShade, 'headFace', 'shade', false);

    // Pirâmide nasal 3D + bochechas rosadas
    orient(midNoseRoot, midNoseBridge, noseBridgeLat, P.skinLit);
    orient(midNoseRoot, noseBridgeLat, eyeIn, P.skinBase);
    orient(midNoseBridge, midNoseTip, noseWing, P.skinHighlight);
    orient(midNoseBridge, noseWing, noseBridgeLat, P.skinLit);
    orient(noseBridgeLat, noseWing, eyeIn, P.skinBase);
    orient(eyeIn, noseWing, cheekIn, P.skinBase);
    orient(eyeIn, cheekIn, eyeBotIn, P.skinBase);
    orient(eyeBotIn, cheekIn, eyeBotC, P.skinLit);
    orient(eyeBotC, cheekIn, cheekHi, P.skinBlush);
    orient(eyeBotC, cheekHi, eyeBotOut, P.skinBlush);
    orient(eyeBotOut, cheekHi, eyeOut, P.skinBase);
    orient(eyeOut, cheekHi, cheekOut, P.skinBase);
    orient(eyeOut, cheekOut, tmpMid, P.skinWarm);
    orient(midNoseTip, midSubnasale, noseWing, P.skinShade);

    // Subnasal, filtro, bochechas inferiores & mandíbula em V
    orient(midSubnasale, midPhiltrum, noseWing, P.skinLit);
    orient(noseWing, midPhiltrum, lipUpLat, P.skinLit);
    orient(noseWing, lipUpLat, cheekMid, P.skinBase);
    orient(noseWing, cheekMid, cheekIn, P.skinBase);
    orient(cheekIn, cheekMid, cheekHi, P.skinBase);
    orient(cheekHi, cheekMid, jawHi, P.skinBase);
    orient(cheekHi, jawHi, cheekOut, P.skinWarm);
    orient(midPhiltrum, midCupid, lipUpLat, P.skinLit);
    orient(lipUpLat, mouthCorner, cheekMid, P.skinBase);
    orient(cheekMid, mouthCorner, jawAng, P.skinBase);
    orient(cheekMid, jawAng, jawHi, P.skinWarm);
    orient(mouthCorner, lipLowLat, jawLow, P.skinBase);
    orient(mouthCorner, jawLow, jawAng, P.skinWarm);
    orient(midLowerLipBot, midMentolabial, lipLowLat, P.skinWarm);
    orient(lipLowLat, midMentolabial, chinSide, P.skinBase);
    orient(lipLowLat, chinSide, jawLow, P.skinBase);
    orient(midMentolabial, midChin, chinSide, P.skinLit);

    // Lábios 3D + Cavidade Oral Real (dentes + língua dentro da fenda!)
    const cavBackC = pt(0, 1039.8, 57.5, { mouthCavityDepth: 1 });
    const cavBackLat = pt(s * 8.2, 1040.2, 58.0, { mouthCavityDepth: 1 });
    const toothUpC = pt(0, 1040.6, 63.0, { upperLipWeight: 0.4, mouthCavityDepth: 0.5 });
    const toothUpLat = pt(s * 5.8, 1040.4, 62.2, { upperLipWeight: 0.4, mouthCavityDepth: 0.5 });
    const tongueTip = pt(0, 1038.4, 62.6, { jawWeight: 0.7, mouthCavityDepth: 0.7 });
    const tongueLat = pt(s * 5.5, 1038.4, 61.5, { jawWeight: 0.7, mouthCavityDepth: 0.7 });

    orientQ(midCupid, lipUpLat, midUpperLipBot, midUpperLipBot, P.lipUpper, 'headFace', 'innerLine', false);
    orient(lipUpLat, mouthCorner, midUpperLipBot, P.lipUpper, 'headFace', 'innerLine', false);
    orientQ(midLowerLipTop, mouthCorner, lipLowLat, midLowerLipBot, P.lipLower, 'headFace', 'base', false);
    orient(midUpperLipBot, cavBackC, cavBackLat, P.oralDark, 'headFace', 'shade', false);
    orient(midUpperLipBot, cavBackLat, mouthCorner, P.oralDark, 'headFace', 'shade', false);
    orient(midLowerLipTop, mouthCorner, cavBackLat, P.oralMid, 'headFace', 'shade', false);
    orient(midLowerLipTop, cavBackLat, cavBackC, P.oralMid, 'headFace', 'shade', false);
    orient(toothUpC, toothUpLat, cavBackLat, P.teethLit, 'headFace', 'base', false);
    orient(tongueTip, cavBackLat, tongueLat, P.tongue, 'headFace', 'base', false);

    // Occipício, nuca & pescoço soldado com o colarinho do corpo (Y = 976..1190)
    const occHiLat = pt(s * 42, 1150, -56);
    const occMidLat = pt(s * 52, 1102, -56);
    const occLowLat = pt(s * 44, 1052, -42);
    const napeTopLat = pt(s * 24, 1018, -22, { headRotWeight: 0.9 });
    const neckFrontLat = pt(s * 20, 994, 10, { headRotWeight: 0.65 });
    const neckSideLat = pt(s * 22, 994, -4, { headRotWeight: 0.65 });
    const neckBackLat = pt(s * 18, 994, -18, { headRotWeight: 0.55 });
    const neckBaseFrontLat = pt(s * 23, 976, 10, { headRotWeight: 0.08 });
    const neckBaseSideLat = pt(s * 25, 976, -5, { headRotWeight: 0.08 });
    const neckBaseBackLat = pt(s * 21, 976, -18, { headRotWeight: 0.08 });

    orient(midCrown, cr1, midOccTop, P.skinShade);
    orient(cr1, cr2, occHiLat, P.skinShade);
    orient(cr1, occHiLat, midOccTop, P.skinShade);
    orient(midOccTop, occHiLat, midOccHi, P.skinShade);
    orient(cr2, par, occMidLat, P.skinWarm);
    orient(cr2, occMidLat, occHiLat, P.skinShade);
    orient(occHiLat, occMidLat, midOccMid, P.skinShade);
    orient(occHiLat, midOccMid, midOccHi, P.skinShade);
    orient(par, tmpHi, occMidLat, P.skinWarm);
    orient(tmpHi, tmpMid, occLowLat, P.skinWarm);
    orient(tmpHi, occLowLat, occMidLat, P.skinWarm);
    orient(occMidLat, occLowLat, midOccLow, P.skinShade);
    orient(occMidLat, midOccLow, midOccMid, P.skinShade);

    orient(tmpMid, cheekOut, jawHi, P.skinShade);
    orient(tmpMid, jawHi, occLowLat, P.skinShade);
    orient(occLowLat, jawHi, napeTopLat, P.skinShade);
    orient(occLowLat, napeTopLat, midNapeTop, P.skinDeepShadow);
    orient(occLowLat, midNapeTop, midOccLow, P.skinDeepShadow);

    orient(midChin, chinSide, midUnderChin, P.skinShade);
    orient(chinSide, jawLow, midUnderChin, P.skinShade);
    orient(jawLow, jawAng, neckFrontLat, P.skinShade);
    orient(jawLow, neckFrontLat, midUnderChin, P.skinShade);
    orient(midUnderChin, neckFrontLat, midThroat, P.skinWarm);
    orient(jawAng, jawHi, neckSideLat, P.skinShade);
    orient(jawAng, neckSideLat, neckFrontLat, P.skinShade);
    orient(jawHi, napeTopLat, neckBackLat, P.skinShade);
    orient(jawHi, neckBackLat, neckSideLat, P.skinShade);
    orient(napeTopLat, midNapeTop, midNapeMid, P.skinShade);
    orient(napeTopLat, midNapeMid, neckBackLat, P.skinShade);

    orientQ(midThroat, neckFrontLat, neckBaseFrontLat, midNeckBase, P.skinBase);
    orientQ(neckFrontLat, neckSideLat, neckBaseSideLat, neckBaseFrontLat, P.skinWarm);
    orientQ(neckSideLat, neckBackLat, neckBaseBackLat, neckBaseSideLat, P.skinShade);
    orientQ(neckBackLat, midNapeMid, midNapeBase, neckBaseBackLat, P.skinShade);

    // =========================================================================
    // 2. OLHOS "FOLLOW-ME" CASTANHO-ÂMBAR + CÍLIOS + SOBRANCELHAS (HANDDRAW POSE 1)
    // =========================================================================
    const gx = s * 33.4;
    const gy = 1089.0;
    const gz = 55.6;

    const SEGS = 14;
    const rxOuter = 7.6;
    const ryOuter = 9.4;
    const rxInner = 3.3;
    const ryInner = 4.3;
    const eyeMeta: ElianaHeadRigMeta = { eyeGazeWeight: 1, headRotWeight: 1 };

    const pupilC = pt(gx, gy, gz + 0.55, eyeMeta);
    for (let k = 0; k < SEGS; k++) {
      const a0 = (k / SEGS) * Math.PI * 2;
      const a1 = ((k + 1) / SEGS) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p0In = pt(gx + c0 * rxInner, gy + s0 * ryInner, gz + 0.45, eyeMeta);
      const p1In = pt(gx + c1 * rxInner, gy + s1 * ryInner, gz + 0.45, eyeMeta);
      const p0Out = pt(gx + c0 * rxOuter, gy + s0 * ryOuter, gz + 0.15, eyeMeta);
      const p1Out = pt(gx + c1 * rxOuter, gy + s1 * ryOuter, gz + 0.15, eyeMeta);

      pushTri(pupilC, p0In, p1In, P.pupil, 'eyes', 'base', false);

      // Gradiente castanho-âmbar fiel à Pose 1
      const yNorm = (s0 + s1) * 0.5;
      const irisHex =
        yNorm > 0.42
          ? P.irisTopDark
          : yNorm > 0.05
            ? P.irisOuter
            : yNorm > -0.35
              ? P.irisMid
              : yNorm > -0.68
                ? P.irisBright
                : P.irisGlow;
      pushQuad(p0In, p0Out, p1Out, p1In, irisHex, 'eyes', 'base', false);
    }

    // 2 Brilhos especulares nítidos na íris da Pose 1
    const hiA0 = pt(gx - 3.6, gy + 3.2, gz + 0.85, eyeMeta);
    const hiA1 = pt(gx - 1.1, gy + 3.2, gz + 0.85, eyeMeta);
    const hiA2 = pt(gx - 1.1, gy + 5.7, gz + 0.85, eyeMeta);
    const hiA3 = pt(gx - 3.6, gy + 5.7, gz + 0.85, eyeMeta);
    pushQuad(hiA0, hiA1, hiA2, hiA3, P.catchlight, 'eyes', 'base', false);

    const hiB0 = pt(gx + 1.8, gy - 4.4, gz + 0.85, eyeMeta);
    const hiB1 = pt(gx + 3.3, gy - 4.4, gz + 0.85, eyeMeta);
    const hiB2 = pt(gx + 3.3, gy - 2.9, gz + 0.85, eyeMeta);
    const hiB3 = pt(gx + 1.8, gy - 2.9, gz + 0.85, eyeMeta);
    pushQuad(hiB0, hiB1, hiB2, hiB3, P.catchlight, 'eyes', 'base', false);

    // Cílios superiores curvos + pálpebra dupla + sobrancelha castanho-ruiva
    const lashPts = [
      pt(s * 19.8, 1088.5, 60.2, { eyelidWeight: 0.4 }),
      pt(s * 26.2, 1096.8, 62.2, { eyelidWeight: 0.9 }),
      pt(s * 34.4, 1098.8, 61.5, { eyelidWeight: 1.0 }),
      pt(s * 43.2, 1095.2, 57.2, { eyelidWeight: 0.9 }),
      pt(s * 50.0, 1088.5, 51.5, { eyelidWeight: 0.4 }),
    ];
    for (let i = 0; i < lashPts.length - 1; i++) {
      const a = lashPts[i];
      const b = lashPts[i + 1];
      const thick = i === 1 || i === 2 ? 2.6 : 1.8;
      const aTop = pt(a.p[0], a.p[1] + thick, a.p[2], a.w);
      const bTop = pt(b.p[0], b.p[1] + thick, b.p[2], b.w);
      orientQ(a, b, bTop, aTop, P.inkDark, 'headFace', 'innerLine', false);
    }

    // Dobra da pálpebra dupla
    const crA = pt(s * 25.5, 1101.5, 62.8, { eyelidWeight: 0.4 });
    const crB = pt(s * 34.4, 1103.2, 62.0, { eyelidWeight: 0.45 });
    const crC = pt(s * 43.2, 1100.2, 57.6, { eyelidWeight: 0.35 });
    for (const [pA, pB] of [[crA, crB], [crB, crC]]) {
      const uA = pt(pA.p[0], pA.p[1] + 0.85, pA.p[2], pA.w);
      const uB = pt(pB.p[0], pB.p[1] + 0.85, pB.p[2], pB.w);
      orientQ(pA, pB, uB, uA, P.inkSoft, 'headFace', 'innerLine', false);
    }

    // Sobrancelha arqueada da Pose 1
    const brPts = [
      pt(s * 18.2, 1110.2, 65.2, { browWeight: 1 }),
      pt(s * 32.0, 1114.2, 61.8, { browWeight: 1 }),
      pt(s * 43.5, 1111.5, 56.2, { browWeight: 0.9 }),
      pt(s * 52.5, 1105.8, 48.6, { browWeight: 0.75 }),
    ];
    for (let i = 0; i < brPts.length - 1; i++) {
      const a = brPts[i];
      const b = brPts[i + 1];
      const th = i === 0 ? 1.9 : 1.4;
      const aT = pt(a.p[0], a.p[1] + th, a.p[2], a.w);
      const bT = pt(b.p[0], b.p[1] + th, b.p[2], b.w);
      orientQ(a, b, bT, aT, P.hairDeep, 'headFace', 'innerLine', false);
    }

    // Orelha 3D esculpida
    const earAttachTop = pt(s * 56, 1094, 8);
    const earAttachBot = pt(s * 53, 1066, 10);
    const earRimTop = pt(s * 61, 1095, 5);
    const earRimOut = pt(s * 66, 1079, 2);
    const earRimLow = pt(s * 62, 1067, 6);
    const earLobe = pt(s * 57, 1064, 8);
    const earInner = pt(s * 58, 1079, 4);

    orient(earAttachTop, earRimTop, earInner, P.skinWarm, 'headFace', 'base', false);
    orient(earRimTop, earRimOut, earInner, P.skinLit, 'headFace', 'base', false);
    orient(earRimOut, earRimLow, earInner, P.skinBase, 'headFace', 'base', false);
    orient(earRimLow, earLobe, earInner, P.skinWarm, 'headFace', 'base', false);
    orient(earLobe, earAttachBot, earInner, P.skinShade, 'headFace', 'shade', false);
    orient(earAttachBot, earAttachTop, earInner, P.skinShade, 'headFace', 'shade', false);
  }

  const remeshed = subdivideHeadRegionBotsch(raw, 10.2, 2);
  const out: CurvedFlowElianaV3Triangle3D[] = new Array(remeshed.length);
  for (let i = 0; i < remeshed.length; i++) {
    const tr = remeshed[i];
    const colLin = hexToLinearRgbEliana(tr.hex);
    out[i] = {
      a: toRigVertex(tr.a, tr.wa),
      b: toRigVertex(tr.b, tr.wb),
      c: toRigVertex(tr.c, tr.wc),
      layer: tr.layer,
      role: tr.role,
      colorLin: colLin,
      colorRgb: colLin,
    };
  }
  return out;
}
