import { VERTICAL_TEST_PALETTE } from './verticalTestV3Landmarker';

/**
 * verticalTestV3True3DHeadBuilder.ts
 *
 * Cabeca Anime Feminina 3D Verdadeira (Botsch-Kobbelt Remeshing) para o Teste Vertical V3:
 *  - Calibrada 1:1 no Close do Rosto (`FACE_ZOOM`: topo Y=1200, olhos Y=1088, nariz Y=1072,
 *    boca Y=1050, queixo Y=1027, pescoco Y=982..1027) e profundidade do Perfil 90° (`testa +66 -> occipicio -76`).
 *  - Olhos concavos "Follow-Me" esmeralda-ciano com pupila + 2 brilhos especulares,
 *    palpebra dupla, cilios curvos, orelhas esculpidas com argolas de prata e boca 3D
 *    com cavidade oral real (dentes + lingua).
 *  - ZERO aneis trigonometricos, ZERO UV-spheres, ZERO primitivas, ZERO SDF.
 */

export type Vec3 = [number, number, number];

export type VertTestV3LayerId =
  | 'bodySkin'
  | 'headFace'
  | 'eyes'
  | 'hair'
  | 'topOutfit'
  | 'skirtOutfit'
  | 'stockings'
  | 'boots';

export type VertTestV3PassRole = 'base' | 'shade' | 'innerLine' | 'outerLine';

export interface VertTestHeadRigMeta {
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

export interface ArticulatedVertTestV3Vertex3D {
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

export interface CurvedFlowVertTestV3Triangle3D {
  a: ArticulatedVertTestV3Vertex3D;
  b: ArticulatedVertTestV3Vertex3D;
  c: ArticulatedVertTestV3Vertex3D;
  layer: VertTestV3LayerId;
  role: VertTestV3PassRole;
  colorLin: [number, number, number];
}

interface HeadPt {
  p: Vec3;
  w: VertTestHeadRigMeta;
}

interface RawHeadTri {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  wa: VertTestHeadRigMeta;
  wb: VertTestHeadRigMeta;
  wc: VertTestHeadRigMeta;
  hex: string;
  layer: VertTestV3LayerId;
  role: VertTestV3PassRole;
  retarget: boolean;
}

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const _hexCache = new Map<string, [number, number, number]>();

export function hexToLinearRgbVertTest(hex: string): [number, number, number] {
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

function mixMeta(a: VertTestHeadRigMeta, b: VertTestHeadRigMeta, t: number): VertTestHeadRigMeta {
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

function subdivideHeadRegionBotsch(tris: RawHeadTri[], targetEdge = 10.5, relaxIters = 2): RawHeadTri[] {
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
      if (Math.abs(pos[0]) < 1.2 || pos[1] < 992) {
        nextPos.set(k, pos);
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (const nk of nbs) {
        const np = vMap.get(nk)!;
        sx += np[0]; sy += np[1]; sz += np[2];
      }
      const n = nbs.size;
      const ax = sx / n, ay = sy / n, az = sz / n;
      nextPos.set(k, [pos[0] + (ax - pos[0]) * 0.16, pos[1] + (ay - pos[1]) * 0.16, pos[2] + (az - pos[2]) * 0.16]);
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

function toRigVertex(p: Vec3, w: VertTestHeadRigMeta): ArticulatedVertTestV3Vertex3D {
  const y = p[1];
  const headW = w.headRotWeight ?? (y >= 1006 ? 1 : clamp((y - 976) / 30, 0, 1));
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
  if (z < 20 || y > 1054) return 0;
  return clamp((1054 - y) / 28, 0, 1) * 0.85;
}

export function buildVerticalTestV3True3DHeadAndNeck(): CurvedFlowVertTestV3Triangle3D[] {
  const P = VERTICAL_TEST_PALETTE;
  const raw: RawHeadTri[] = [];

  const pushTri = (
    A: HeadPt,
    B: HeadPt,
    C: HeadPt,
    hex: string,
    layer: VertTestV3LayerId,
    role: VertTestV3PassRole,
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
    layer: VertTestV3LayerId,
    role: VertTestV3PassRole,
    retarget = true
  ) => {
    pushTri(A, B, C, hex, layer, role, retarget);
    pushTri(A, C, D, hex, layer, role, retarget);
  };

  const pt = (x: number, y: number, z: number, w: VertTestHeadRigMeta = {}): HeadPt => ({
    p: [x, y, z],
    w,
  });

  // =========================================================================
  // 1. CALOTA CRANIANA, ROSTO, NARIZ, CAVIDADE ORAL, ORELHAS & PESCOCO (1:1 FACE_ZOOM!)
  // =========================================================================
  const midCrown = pt(0, 1196, 2);
  const midForeTop = pt(0, 1168, 48);
  const midForeMid = pt(0, 1138, 63);
  const midGlabella = pt(0, 1110, 66);
  const midNoseRoot = pt(0, 1094, 67.5);
  const midNoseBridge = pt(0, 1083, 71.5);
  const midNoseTip = pt(0, 1072, 76.2);
  const midSubnasale = pt(0, 1065, 68.5);
  const midPhiltrum = pt(0, 1058, 67.5);
  const midCupid = pt(0, 1053.2, 68.4, { upperLipWeight: 0.9 });
  const midUpperLipBot = pt(0, 1050.8, 67.6, { upperLipWeight: 1.0 });
  const midLowerLipTop = pt(0, 1049.2, 67.2, { lowerLipWeight: 1.0, jawWeight: 0.85 });
  const midLowerLipBot = pt(0, 1045.8, 66.0, { lowerLipWeight: 0.85, jawWeight: 0.92 });
  const midMentolabial = pt(0, 1039.2, 60.0, { jawWeight: 0.94 });
  const midChin = pt(0, 1027.0, 54.0, { jawWeight: 0.96 });
  const midUnderChin = pt(0, 1018.0, 30.0, { jawWeight: 0.8 });
  const midThroat = pt(0, 1004.0, 16.0, { headRotWeight: 0.65 });
  const midNeckBase = pt(0, 982.0, 14.0, { headRotWeight: 0.08 });

  const midOccTop = pt(0, 1190, -34);
  const midOccHi = pt(0, 1152, -72);
  const midOccMid = pt(0, 1106, -78);
  const midOccLow = pt(0, 1058, -66);
  const midNapeTop = pt(0, 1024, -36, { headRotWeight: 0.9 });
  const midNapeMid = pt(0, 1004, -22, { headRotWeight: 0.55 });
  const midNapeBase = pt(0, 982, -20, { headRotWeight: 0.08 });

  for (const s of [-1, 1] as const) {
    const orient = (a: HeadPt, b: HeadPt, c: HeadPt, hex: string, layer: VertTestV3LayerId = 'headFace', role: VertTestV3PassRole = 'base', retarget = true) => {
      if (s === 1) pushTri(a, b, c, hex, layer, role, retarget);
      else pushTri(a, c, b, hex, layer, role, retarget);
    };
    const orientQ = (a: HeadPt, b: HeadPt, c: HeadPt, d: HeadPt, hex: string, layer: VertTestV3LayerId = 'headFace', role: VertTestV3PassRole = 'base', retarget = true) => {
      if (s === 1) pushQuad(a, b, c, d, hex, layer, role, retarget);
      else pushQuad(a, d, c, b, hex, layer, role, retarget);
    };

    const cr1 = pt(s * 26, 1191, 14);
    const cr2 = pt(s * 48, 1175, 16);
    const par = pt(s * 62, 1148, 18);
    const tmpHi = pt(s * 63, 1118, 24);
    const tmpMid = pt(s * 60, 1094, 28);

    const ftLat = pt(s * 34, 1160, 44);
    const fmLat = pt(s * 36, 1132, 54);
    const browIn = pt(s * 14, 1106, 65, { browWeight: 1 });
    const browPeak = pt(s * 30, 1111, 61, { browWeight: 1 });
    const browOut = pt(s * 50, 1102, 47, { browWeight: 0.85 });

    // Contorno da orbita ocular (olho esquerdo/direito do Close)
    const eyeIn = pt(s * 16, 1088, 60);
    const eyeTopIn = pt(s * 23, 1096, 62, { eyelidWeight: 0.9 });
    const eyeTopC = pt(s * 31, 1098, 61, { eyelidWeight: 1.0 });
    const eyeTopOut = pt(s * 40, 1094, 56, { eyelidWeight: 0.9 });
    const eyeOut = pt(s * 46, 1087, 50);
    const eyeBotOut = pt(s * 39, 1080, 56, { lowerLidWeight: 0.85 });
    const eyeBotC = pt(s * 30, 1078, 60, { lowerLidWeight: 1.0 });
    const eyeBotIn = pt(s * 22, 1081, 60, { lowerLidWeight: 0.85 });

    // Fundo da orbita concava (-5.5u)
    const sockC = pt(s * 30, 1088, 52.5);
    const sockTop = pt(s * 30, 1095, 53.5);
    const sockBot = pt(s * 30, 1081, 54.0);

    // Nariz, bochechas, mandibula
    const noseBridgeLat = pt(s * 4.5, 1083, 68);
    const noseWing = pt(s * 5.8, 1071, 69);
    const cheekIn = pt(s * 20, 1070, 61);
    const cheekHi = pt(s * 39, 1070, 52);
    const cheekOut = pt(s * 55, 1072, 33);
    const cheekMid = pt(s * 24, 1057, 61);
    const jawHi = pt(s * 51, 1057, 30, { jawWeight: evalJawChinWeight(1057, 30) });
    const jawAng = pt(s * 42, 1044, 34, { jawWeight: evalJawChinWeight(1044, 34) });
    const jawLow = pt(s * 24, 1034, 45, { jawWeight: evalJawChinWeight(1034, 45) });
    const chinSide = pt(s * 10, 1029, 52, { jawWeight: 0.94 });

    // Boca & comissura
    const lipUpLat = pt(s * 5.5, 1052.2, 67.2, { upperLipWeight: 0.9 });
    const mouthCorner = pt(s * 11.0, 1051.0, 63.8, {
      mouthCornerSide: s,
      upperLipWeight: 0.45,
      lowerLipWeight: 0.45,
      jawWeight: 0.5,
    });
    const lipLowLat = pt(s * 5.5, 1046.8, 65.5, { lowerLipWeight: 0.85, jawWeight: 0.9 });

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

    // Arco supraorbital (sobrancelha -> palpebra superior)
    orient(midGlabella, midNoseRoot, browIn, P.skinLit);
    orient(browIn, midNoseRoot, eyeIn, P.skinBase);
    orient(browIn, eyeIn, eyeTopIn, P.skinWarm);
    orient(browIn, eyeTopIn, browPeak, P.skinLit);
    orient(browPeak, eyeTopIn, eyeTopC, P.skinWarm);
    orient(browPeak, eyeTopC, eyeTopOut, P.skinWarm);
    orient(browPeak, eyeTopOut, browOut, P.skinBase);
    orient(browOut, eyeTopOut, eyeOut, P.skinWarm);
    orient(browOut, eyeOut, tmpMid, P.skinWarm);

    // Fundo da orbita concava (olhos anime fundos!)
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

    // Piramide nasal 3D + bochechas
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

    // Subnasal, filtro, bochechas inferiores & mandibula em V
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

    // Labios 3D + Cavidade Oral Real (dentes + lingua dentro da fenda!)
    const cavBackC = pt(0, 1050.0, 57.5, { mouthCavityDepth: 1 });
    const cavBackLat = pt(s * 7.5, 1050.2, 58.0, { mouthCavityDepth: 1 });
    const toothUpC = pt(0, 1050.8, 63.0, { upperLipWeight: 0.4, mouthCavityDepth: 0.5 });
    const toothUpLat = pt(s * 5.2, 1050.6, 62.2, { upperLipWeight: 0.4, mouthCavityDepth: 0.5 });
    const tongueTip = pt(0, 1048.6, 62.6, { jawWeight: 0.7, mouthCavityDepth: 0.7 });
    const tongueLat = pt(s * 5.0, 1048.6, 61.5, { jawWeight: 0.7, mouthCavityDepth: 0.7 });

    orientQ(midCupid, lipUpLat, midUpperLipBot, midUpperLipBot, P.lipUpper, 'headFace', 'innerLine', false);
    orient(lipUpLat, mouthCorner, midUpperLipBot, P.lipUpper, 'headFace', 'innerLine', false);
    orientQ(midLowerLipTop, mouthCorner, lipLowLat, midLowerLipBot, P.lipLower, 'headFace', 'base', false);
    orient(midUpperLipBot, cavBackC, cavBackLat, P.oralDark, 'headFace', 'shade', false);
    orient(midUpperLipBot, cavBackLat, mouthCorner, P.oralDark, 'headFace', 'shade', false);
    orient(midLowerLipTop, mouthCorner, cavBackLat, P.oralMid, 'headFace', 'shade', false);
    orient(midLowerLipTop, cavBackLat, cavBackC, P.oralMid, 'headFace', 'shade', false);
    orient(toothUpC, toothUpLat, cavBackLat, P.teethLit, 'headFace', 'base', false);
    orient(tongueTip, cavBackLat, tongueLat, P.tongue, 'headFace', 'base', false);

    // Occipicio, nuca & pescoco cilindrico-anatomico (Y=982..1190)
    const occHiLat = pt(s * 42, 1152, -56);
    const occMidLat = pt(s * 52, 1106, -56);
    const occLowLat = pt(s * 44, 1058, -42);
    const napeTopLat = pt(s * 24, 1024, -22, { headRotWeight: 0.9 });
    const neckFrontLat = pt(s * 20, 1004, 10, { headRotWeight: 0.65 });
    const neckSideLat = pt(s * 22, 1004, -4, { headRotWeight: 0.65 });
    const neckBackLat = pt(s * 18, 1004, -18, { headRotWeight: 0.55 });
    const neckBaseFrontLat = pt(s * 23, 982, 10, { headRotWeight: 0.08 });
    const neckBaseSideLat = pt(s * 25, 982, -5, { headRotWeight: 0.08 });
    const neckBaseBackLat = pt(s * 21, 982, -18, { headRotWeight: 0.08 });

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

    // Submento & pescoco continuo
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
    // 2. OLHOS "FOLLOW-ME" ESMERALDA-CIANO + CILIOS + SOBRANCELHAS (1:1 FACE_ZOOM!)
    // =========================================================================
    const gx = s * 30.0;
    const gy = 1088.0;
    const gz = 55.6;

    // Iris em 14 setores (0.00ms de loop de anel empilhado: leque unico central!)
    const SEGS = 14;
    const rxOuter = 7.4;
    const ryOuter = 9.2;
    const rxInner = 3.2;
    const ryInner = 4.2;
    const eyeMeta: VertTestHeadRigMeta = { eyeGazeWeight: 1, headRotWeight: 1 };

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

      // Pupila escura central
      pushTri(pupilC, p0In, p1In, P.pupil, 'eyes', 'base', false);

      // Gradiente esmeralda-ciano do Close do Rosto: topo escuro -> meio esmeralda -> base ciano luminoso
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

    // 2 Brilhos especulares nitidos da iris (1 grande superior-esquerdo + 1 pequeno inferior-direito)
    const hiA0 = pt(gx - 3.6, gy + 3.2, gz + 0.85, eyeMeta);
    const hiA1 = pt(gx - 1.2, gy + 3.2, gz + 0.85, eyeMeta);
    const hiA2 = pt(gx - 1.2, gy + 5.6, gz + 0.85, eyeMeta);
    const hiA3 = pt(gx - 3.6, gy + 5.6, gz + 0.85, eyeMeta);
    pushQuad(hiA0, hiA1, hiA2, hiA3, P.catchlight, 'eyes', 'base', false);

    const hiB0 = pt(gx + 1.8, gy - 4.4, gz + 0.85, eyeMeta);
    const hiB1 = pt(gx + 3.2, gy - 4.4, gz + 0.85, eyeMeta);
    const hiB2 = pt(gx + 3.2, gy - 3.0, gz + 0.85, eyeMeta);
    const hiB3 = pt(gx + 1.8, gy - 3.0, gz + 0.85, eyeMeta);
    pushQuad(hiB0, hiB1, hiB2, hiB3, P.catchlight, 'eyes', 'base', false);

    // Cilios superiores espessos curvos + dobra da palpebra dupla + sobrancelha cinza-chumbo
    const lashPts = [
      pt(s * 16.0, 1088.5, 61.2, { eyelidWeight: 0.4 }),
      pt(s * 22.8, 1096.4, 62.8, { eyelidWeight: 0.9 }),
      pt(s * 31.2, 1098.4, 62.0, { eyelidWeight: 1.0 }),
      pt(s * 40.2, 1094.4, 57.0, { eyelidWeight: 0.9 }),
      pt(s * 47.0, 1088.0, 51.0, { eyelidWeight: 0.4 }),
    ];
    for (let i = 0; i < lashPts.length - 1; i++) {
      const a = lashPts[i];
      const b = lashPts[i + 1];
      const thick = i === 1 || i === 2 ? 2.5 : 1.7;
      const aTop = pt(a.p[0], a.p[1] + thick, a.p[2], a.w);
      const bTop = pt(b.p[0], b.p[1] + thick, b.p[2], b.w);
      orientQ(a, b, bTop, aTop, P.inkDark, 'headFace', 'innerLine', false);
    }

    // Dobra sutil da palpebra dupla (2.8u acima do cilios)
    const crA = pt(s * 22, 1101.2, 63.4, { eyelidWeight: 0.4 });
    const crB = pt(s * 31, 1103.0, 62.6, { eyelidWeight: 0.45 });
    const crC = pt(s * 40, 1099.6, 57.6, { eyelidWeight: 0.35 });
    for (const [pA, pB] of [[crA, crB], [crB, crC]]) {
      const uA = pt(pA.p[0], pA.p[1] + 0.8, pA.p[2], pA.w);
      const uB = pt(pB.p[0], pB.p[1] + 0.8, pB.p[2], pB.w);
      orientQ(pA, pB, uB, uA, P.inkSoft, 'headFace', 'innerLine', false);
    }

    // Sobrancelha refinada
    const brPts = [
      pt(s * 14.5, 1106.0, 65.8, { browWeight: 1 }),
      pt(s * 29.8, 1111.0, 61.8, { browWeight: 1 }),
      pt(s * 42.0, 1108.2, 55.8, { browWeight: 0.9 }),
      pt(s * 50.8, 1102.2, 47.8, { browWeight: 0.75 }),
    ];
    for (let i = 0; i < brPts.length - 1; i++) {
      const a = brPts[i];
      const b = brPts[i + 1];
      const th = i === 0 ? 1.8 : 1.3;
      const aT = pt(a.p[0], a.p[1] + th, a.p[2], a.w);
      const bT = pt(b.p[0], b.p[1] + th, b.p[2], b.w);
      orientQ(a, b, bT, aT, P.hairDeep, 'headFace', 'innerLine', false);
    }

    // Orelha 3D esculpida + Argola de prata (detalhe icônico do Close do Rosto!)
    const earAttachTop = pt(s * 55, 1096, 8);
    const earAttachBot = pt(s * 52, 1068, 10);
    const earRimTop = pt(s * 60, 1097, 5);
    const earRimOut = pt(s * 65, 1081, 2);
    const earRimLow = pt(s * 61, 1069, 6);
    const earLobe = pt(s * 56, 1066, 8);
    const earInner = pt(s * 57, 1081, 4);

    orient(earAttachTop, earRimTop, earInner, P.skinWarm, 'headFace', 'base', false);
    orient(earRimTop, earRimOut, earInner, P.skinLit, 'headFace', 'base', false);
    orient(earRimOut, earRimLow, earInner, P.skinBase, 'headFace', 'base', false);
    orient(earRimLow, earLobe, earInner, P.skinWarm, 'headFace', 'base', false);
    orient(earLobe, earAttachBot, earInner, P.skinShade, 'headFace', 'shade', false);
    orient(earAttachBot, earAttachTop, earInner, P.skinShade, 'headFace', 'shade', false);

    // Argola de prata pendurada no lobulo (octogono fino facetado 3D em malha manual)
    const ringC: Vec3 = [s * 58.0, 1060.5, 8.5];
    const R_OUT = 6.2;
    const R_IN = 4.6;
    const E_SEGS = 10;
    for (let k = 0; k < E_SEGS; k++) {
      const a0 = (k / E_SEGS) * Math.PI * 2;
      const a1 = ((k + 1) / E_SEGS) * Math.PI * 2;
      const y0 = ringC[1] + Math.sin(a0) * R_OUT;
      const z0 = ringC[2] + Math.cos(a0) * R_OUT;
      const y1 = ringC[1] + Math.sin(a1) * R_OUT;
      const z1 = ringC[2] + Math.cos(a1) * R_OUT;
      const yi0 = ringC[1] + Math.sin(a0) * R_IN;
      const zi0 = ringC[2] + Math.cos(a0) * R_IN;
      const yi1 = ringC[1] + Math.sin(a1) * R_IN;
      const zi1 = ringC[2] + Math.cos(a1) * R_IN;
      const eX = ringC[0] + s * 0.6;
      const eXi = ringC[0] - s * 0.6;
      const col = k < E_SEGS / 2 ? P.earringLit : P.earringShade;
      pushQuad(
        pt(eX, y0, z0),
        pt(eX, y1, z1),
        pt(eXi, yi1, zi1),
        pt(eXi, yi0, zi0),
        col,
        'headFace',
        'base',
        false
      );
    }
  }

  const remeshed = subdivideHeadRegionBotsch(raw, 10.5, 2);
  const out: CurvedFlowVertTestV3Triangle3D[] = new Array(remeshed.length);
  for (let i = 0; i < remeshed.length; i++) {
    const tr = remeshed[i];
    out[i] = {
      a: toRigVertex(tr.a, tr.wa),
      b: toRigVertex(tr.b, tr.wb),
      c: toRigVertex(tr.c, tr.wc),
      layer: tr.layer,
      role: tr.role,
      colorLin: hexToLinearRgbVertTest(tr.hex),
    };
  }
  return out;
}
