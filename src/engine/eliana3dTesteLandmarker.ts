export interface Eliana3DTesteLandmarkPoint {
  id: string;
  group: 'faceDense' | 'pose1';
  region: string;
  pxX: number;
  pxY: number;
  nx: number;
  ny: number;
  pos: [number, number, number];
  color: string;
}

export interface Eliana3DTestePencilStroke {
  id: string;
  group: 'pose1_face' | 'pose1_body';
  weight: number;
  points: ReadonlyArray<readonly [number, number]>;
}

export const ELIANA_3D_TESTE_IMAGE_URL =
  '/assets/aistudio/princela_eliana_3d_teste_a7744d0b.webp';

export const ELIANA_3D_TESTE_NO_BG_URL =
  '/assets/aistudio/eliana_3d_teste_no_bg.png';

export const ELIANA_3D_TESTE_HSV_PENCIL_URL =
  '/assets/aistudio/eliana_3d_teste_hsv_pencil.png';

export const ELIANA_3D_TESTE_HSV_ZONES_URL =
  '/assets/aistudio/eliana_3d_teste_hsv_zones.png';

export const ELIANA_3D_TESTE_SKIN_CUTOUT_URL =
  '/assets/aistudio/eliana_3d_teste_skin_cutout.png';

export const ELIANA_3D_TESTE_HAIR_CROWN_CUTOUT_URL =
  '/assets/aistudio/eliana_3d_teste_hair_crown_cutout.png';

export const ELIANA_3D_TESTE_OUTFIT_CUTOUT_URL =
  '/assets/aistudio/eliana_3d_teste_outfit_cutout.png';

export const ELIANA_3D_TESTE_PARKED_SHEET_URL =
  '/assets/aistudio/eliana_3d_teste_parked_sheet.png';

export const ELIANA_3D_TESTE_IMG_W = 1376;
export const ELIANA_3D_TESTE_IMG_H = 1824;
export const ELIANA_3D_TESTE_CX = 695.0;
export const ELIANA_3D_TESTE_FLOOR_PY = 1747.0;

/** Converte pxX (0..1376) -> world X 3D 1:1 (centro em pxX=695.0) */
export function eliana3dFrontX(pxX: number): number {
  return pxX - ELIANA_3D_TESTE_CX;
}

/** Converte pxY (0..1824) -> world Y 3D 1:1 (chão da sola do tênis em pxY=1747 -> Y=0) */
export function eliana3dFrontY(pxY: number): number {
  return ELIANA_3D_TESTE_FLOOR_PY - pxY;
}

export const ELIANA_3D_TESTE_PALETTE = {
  // Pele quente com blush e sardas (amostrada do histograma RGB/HSV)
  skinHighlight: '#ffe8d8',
  skinLit: '#fad7c0',
  skinBase: '#f2c1a2',
  skinWarm: '#e6aa87',
  skinBlush: '#e9967a',
  skinFreckle: '#c47452',
  skinShade: '#d39271',
  skinDeepShadow: '#b06d4f',

  // Olhos castanho-âmbar dourados ("Follow-Me")
  scleraLit: '#fcfaf7',
  scleraShade: '#e2dcd6',
  scleraDeep: '#c8bfb8',
  irisTopDark: '#4a220b',
  irisOuter: '#783c14',
  irisMid: '#b0651f',
  irisBright: '#db8c2e',
  irisGlow: '#f5be54',
  pupil: '#1a0c06',
  catchlight: '#ffffff',

  // Lábios sorridentes e cavidade oral 3D
  lipUpper: '#d47463',
  lipLower: '#e48876',
  oralDark: '#591e1a',
  oralMid: '#8c352e',
  teethLit: '#fbf7f4',
  tongue: '#d9655b',

  // Cabelo ruivo acobreado longo (amostrado do HSV: H ≈ 14°, S ≈ 0.76)
  hairHighlight: '#e86838',
  hairLit: '#cc4922',
  hairBase: '#b03818',
  hairShade: '#87250d',
  hairDeep: '#5c1607',

  // Coroa Real dourada + Rubi central
  crownGoldHighlight: '#fff0a6',
  crownGoldLit: '#f2c84b',
  crownGoldBase: '#cfa028',
  crownGoldShade: '#8f6712',
  rubyHighlight: '#ff758f',
  rubyLit: '#e01e37',
  rubyBase: '#a80b22',
  rubyDeep: '#640412',

  // Top sem alça branco + Shorts branco + Tênis branco com detalhe vermelho
  whiteHighlight: '#ffffff',
  whiteLit: '#f7f6f4',
  whiteBase: '#ebe8e4',
  whiteShade: '#d1ccc4',
  whiteDeep: '#b3aca2',
  sneakerRedLit: '#d62834',
  sneakerRedBase: '#a81822',
  sneakerSole: '#dcd7d0',

  // Traço / Cílios / Delineado
  inkDark: '#26140e',
  inkSoft: '#593325',
} as const;

export type Eliana3DTesteLandmarkFilter = 'all' | 'faceDense' | 'pose1' | 'off';

export interface Eliana3DTesteLandmarkerResult {
  points: Eliana3DTesteLandmarkPoint[];
  totalCount: number;
  counts: {
    faceDense: number;
    pose1: number;
  };
}

function samplePolylineExact(
  pts: ReadonlyArray< readonly [number, number] >,
  count: number,
): Array<[number, number]> {
  if (count <= 0 || pts.length === 0) return [];
  if (count === 1 || pts.length === 1) return [[pts[0][0], pts[0][1]]];
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    total += Math.hypot(dx, dy);
    cumLen.push(total);
  }
  if (total < 1e-6) {
    return Array.from({ length: count }, () => [pts[0][0], pts[0][1]]);
  }
  const out: Array<[number, number]> = [];
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    let seg = 0;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) {
      seg++;
    }
    const l0 = cumLen[seg];
    const l1 = cumLen[seg + 1];
    const u = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
    const x = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * u;
    const y = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * u;
    out.push([Number(x.toFixed(1)), Number(y.toFixed(1))]);
  }
  return out;
}

function ellipseRing(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  closed = false,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    out.push([
      Number((cx + Math.cos(a) * rx).toFixed(1)),
      Number((cy + Math.sin(a) * ry).toFixed(1)),
    ]);
  }
  if (closed && out.length > 0) {
    out.push([out[0][0], out[0][1]]);
  }
  return out;
}

// ============================================================================
// 1. ROSTO DENSO (EXATAMENTE 150 PONTOS NO ROSTO DA NOVA IMAGEM 1376×1824)
// ============================================================================

const FACE_JAW_CHIN_PATH: ReadonlyArray<readonly [number, number]> = [
  [626.0, 315.0],
  [625.2, 322.5],
  [625.5, 330.0],
  [628.0, 338.0],
  [632.0, 346.0],
  [634.5, 355.0],
  [632.5, 364.0],
  [636.5, 372.0],
  [643.0, 379.5],
  [649.5, 387.5],
  [657.0, 395.0],
  [665.0, 402.0],
  [674.5, 407.2],
  [684.5, 411.0],
  [695.0, 412.6], // Ponta do queixo
  [705.5, 411.0],
  [715.5, 407.2],
  [724.5, 402.0],
  [732.5, 395.0],
  [740.0, 387.5],
  [747.0, 379.5],
  [753.0, 372.0],
  [757.5, 364.0],
  [761.0, 353.0],
  [763.5, 341.0],
  [765.0, 328.0],
  [765.0, 315.0],
];

const FACE_FOREHEAD_BANGS_ARCH: ReadonlyArray<readonly [number, number]> = [
  [626.0, 315.0],
  [631.0, 300.0],
  [638.0, 286.0],
  [647.5, 276.0],
  [661.0, 286.0],
  [678.0, 272.0],
  [695.0, 260.0],
  [715.0, 248.0],
  [724.5, 255.0],
  [733.0, 268.0],
  [742.0, 281.0],
  [752.0, 293.0],
  [760.5, 304.0],
  [765.0, 315.0],
];

const FACE_LEFT_BROW_PATH: ReadonlyArray<readonly [number, number]> = [
  [627.5, 294.0],
  [634.0, 286.5],
  [642.5, 281.5],
  [652.0, 279.0],
  [661.5, 280.2],
  [670.5, 283.5],
  [677.5, 288.0],
];

const FACE_RIGHT_BROW_PATH: ReadonlyArray<readonly [number, number]> = [
  [714.5, 287.5],
  [722.5, 281.5],
  [732.0, 277.8],
  [742.0, 277.2],
  [751.5, 279.8],
  [759.5, 285.0],
  [765.0, 292.0],
];

const FACE_LEFT_EYE_UPPER_PATH: ReadonlyArray<readonly [number, number]> = [
  [629.0, 313.5],
  [633.5, 305.0],
  [640.5, 299.2],
  [649.5, 296.8],
  [659.0, 298.2],
  [666.5, 303.2],
  [671.5, 311.5],
  [673.2, 317.8],
];

const FACE_LEFT_EYE_LOWER_PATH: ReadonlyArray<readonly [number, number]> = [
  [631.5, 316.5],
  [639.0, 323.5],
  [649.5, 326.8],
  [660.5, 325.5],
  [669.0, 321.5],
  [673.2, 317.8],
];

const FACE_RIGHT_EYE_UPPER_PATH: ReadonlyArray<readonly [number, number]> = [
  [718.5, 317.5],
  [721.5, 309.5],
  [727.5, 302.5],
  [736.5, 298.0],
  [746.5, 297.8],
  [755.0, 301.5],
  [760.8, 308.2],
  [763.5, 315.2],
];

const FACE_RIGHT_EYE_LOWER_PATH: ReadonlyArray<readonly [number, number]> = [
  [718.5, 317.5],
  [724.5, 322.8],
  [734.5, 326.5],
  [745.5, 326.2],
  [755.0, 322.2],
  [761.5, 317.2],
];

const FACE_NOSE_BRIDGE_PATH: ReadonlyArray<readonly [number, number]> = [
  [695.0, 304.0],
  [694.2, 317.0],
  [693.5, 330.0],
  [693.8, 342.5],
  [695.0, 350.5],
];

const FACE_NOSE_TIP_NOSTRILS_PATH: ReadonlyArray<readonly [number, number]> = [
  [682.5, 349.5],
  [687.5, 353.5],
  [695.0, 355.2],
  [702.5, 353.5],
  [707.5, 349.5],
];

const FACE_MOUTH_UPPER_SMILE_PATH: ReadonlyArray<readonly [number, number]> = [
  [661.0, 364.5],
  [671.5, 367.5],
  [683.0, 369.2],
  [695.0, 369.8],
  [707.0, 369.2],
  [718.5, 367.5],
  [728.5, 364.5],
];

const FACE_MOUTH_TEETH_LINE_PATH: ReadonlyArray<readonly [number, number]> = [
  [667.0, 368.5],
  [680.0, 373.8],
  [695.0, 375.2],
  [710.0, 373.8],
  [722.5, 368.5],
];

const FACE_MOUTH_LOWER_SMILE_PATH: ReadonlyArray<readonly [number, number]> = [
  [661.0, 364.5],
  [670.5, 375.5],
  [682.0, 381.8],
  [695.0, 383.8],
  [708.0, 381.8],
  [719.5, 375.5],
  [728.5, 364.5],
];

export const ELIANA_3D_TESTE_FACE_150_CHAINS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  samplePolylineExact(FACE_JAW_CHIN_PATH, 25),
  samplePolylineExact(FACE_FOREHEAD_BANGS_ARCH, 15),
  samplePolylineExact(FACE_LEFT_BROW_PATH, 10),
  samplePolylineExact(FACE_RIGHT_BROW_PATH, 10),
  samplePolylineExact(FACE_LEFT_EYE_UPPER_PATH, 10),
  samplePolylineExact(FACE_LEFT_EYE_LOWER_PATH, 6),
  ellipseRing(651.5, 312.5, 11.8, 12.2, 8, true),
  samplePolylineExact(FACE_RIGHT_EYE_UPPER_PATH, 10),
  samplePolylineExact(FACE_RIGHT_EYE_LOWER_PATH, 6),
  ellipseRing(741.0, 312.5, 11.8, 12.2, 8, true),
  samplePolylineExact(FACE_NOSE_BRIDGE_PATH, 6),
  samplePolylineExact(FACE_NOSE_TIP_NOSTRILS_PATH, 6),
  samplePolylineExact(FACE_MOUTH_UPPER_SMILE_PATH, 6),
  samplePolylineExact(FACE_MOUTH_TEETH_LINE_PATH, 4),
  samplePolylineExact(FACE_MOUTH_LOWER_SMILE_PATH, 6),
];

function buildFace150Points(): Array<{ pxX: number; pxY: number; region: string }> {
  const raw: Array<{ pxX: number; pxY: number; region: string }> = [];
  const pushPts = (pts: ReadonlyArray<readonly [number, number]>, region: string) => {
    for (const [x, y] of pts) {
      raw.push({ pxX: x, pxY: y, region });
    }
  };

  // 1. Mandíbula e Queixo (25 pts)
  pushPts(samplePolylineExact(FACE_JAW_CHIN_PATH, 25), 'jaw_chin_contour');
  // 2. Arco da Testa e Franja (15 pts)
  pushPts(samplePolylineExact(FACE_FOREHEAD_BANGS_ARCH, 15), 'forehead_bangs_arch');
  // 3. Sobrancelha Esquerda (10 pts)
  pushPts(samplePolylineExact(FACE_LEFT_BROW_PATH, 10), 'left_eyebrow');
  // 4. Sobrancelha Direita (10 pts)
  pushPts(samplePolylineExact(FACE_RIGHT_BROW_PATH, 10), 'right_eyebrow');
  // 5. Olho Esquerdo: Pálpebra Sup (10) + Inf (6) + Íris (8) + Pupila/Brilho (4) = 28 pts
  pushPts(samplePolylineExact(FACE_LEFT_EYE_UPPER_PATH, 10), 'left_eye_upper');
  pushPts(samplePolylineExact(FACE_LEFT_EYE_LOWER_PATH, 6), 'left_eye_lower');
  pushPts(ellipseRing(651.5, 312.5, 11.8, 12.2, 8, false), 'left_iris');
  pushPts(
    [
      [651.5, 312.5],
      [646.5, 307.2],
      [655.8, 316.8],
      [651.5, 304.2],
    ],
    'left_pupil_highlight',
  );
  // 6. Olho Direito: Pálpebra Sup (10) + Inf (6) + Íris (8) + Pupila/Brilho (4) = 28 pts
  pushPts(samplePolylineExact(FACE_RIGHT_EYE_UPPER_PATH, 10), 'right_eye_upper');
  pushPts(samplePolylineExact(FACE_RIGHT_EYE_LOWER_PATH, 6), 'right_eye_lower');
  pushPts(ellipseRing(741.0, 312.5, 11.8, 12.2, 8, false), 'right_iris');
  pushPts(
    [
      [741.0, 312.5],
      [736.2, 307.2],
      [745.2, 316.8],
      [741.0, 304.2],
    ],
    'right_pupil_highlight',
  );
  // 7. Nariz: Dorso (6) + Ponta/Narinas (6) = 12 pts
  pushPts(samplePolylineExact(FACE_NOSE_BRIDGE_PATH, 6), 'nose_bridge');
  pushPts(samplePolylineExact(FACE_NOSE_TIP_NOSTRILS_PATH, 6), 'nose_tip_nostrils');
  // 8. Boca Sorridente: Lábio Sup (6) + Dentes (4) + Lábio Inf (6) = 16 pts
  pushPts(samplePolylineExact(FACE_MOUTH_UPPER_SMILE_PATH, 6), 'mouth_upper_smile');
  pushPts(samplePolylineExact(FACE_MOUTH_TEETH_LINE_PATH, 4), 'mouth_teeth');
  pushPts(samplePolylineExact(FACE_MOUTH_LOWER_SMILE_PATH, 6), 'mouth_lower_smile');
  // 9. Maçãs do Rosto e Sardas (6 pts) -> Total = 25+15+10+10+28+28+12+16+6 = 150 pts
  pushPts(
    [
      [641.0, 338.5],
      [654.0, 342.0],
      [666.5, 344.5],
      [724.5, 344.5],
      [737.0, 342.0],
      [750.0, 338.5],
    ],
    'cheeks_freckles',
  );

  return raw.slice(0, 150);
}

// ============================================================================
// 2. WIREFRAME TRIANGULADO DO LANDMARKER DO ROSTO (BOWYER-WATSON DELAUNAY)
// ============================================================================

function computeDelaunayFaceWireframe(
  pts: ReadonlyArray<{ pxX: number; pxY: number }>,
): Array<[number, number, number]> {
  const n = pts.length;
  if (n < 3) return [];

  // Deduplicate close vertices within 1.2px for clean triangulation, mapping back to original indices
  const uniqueIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    let dup = false;
    for (const u of uniqueIdx) {
      if (Math.hypot(pts[i].pxX - pts[u].pxX, pts[i].pxY - pts[u].pxY) < 1.2) {
        dup = true;
        break;
      }
    }
    if (!dup) uniqueIdx.push(i);
  }

  const coords: Array<[number, number]> = uniqueIdx.map((idx) => [pts[idx].pxX, pts[idx].pxY]);
  const m = coords.length;

  // Super-triangle enclosing [550..850, 200..460]
  coords.push([300, 50], [1100, 50], [700, 750]);
  let triangles: Array<[number, number, number]> = [[m, m + 1, m + 2]];

  function circumcircleContains(tri: [number, number, number], p: [number, number]): boolean {
    const [ax, ay] = coords[tri[0]];
    const [bx, by] = coords[tri[1]];
    const [cx, cy] = coords[tri[2]];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-10) return false;
    const a2 = ax * ax + ay * ay;
    const b2 = bx * bx + by * by;
    const c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    const r2 = (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy);
    const dist2 = (p[0] - ux) * (p[0] - ux) + (p[1] - uy) * (p[1] - uy);
    return dist2 <= r2 + 1e-6;
  }

  for (let i = 0; i < m; i++) {
    const p = coords[i];
    const bad: Array<[number, number, number]> = [];
    for (const tri of triangles) {
      if (circumcircleContains(tri, p)) {
        bad.push(tri);
      }
    }
    const polygon: Array<[number, number]> = [];
    for (const tri of bad) {
      const edges: Array<[number, number]> = [
        [tri[0], tri[1]],
        [tri[1], tri[2]],
        [tri[2], tri[0]],
      ];
      for (const [e0, e1] of edges) {
        let shared = false;
        for (const other of bad) {
          if (other === tri) continue;
          if (
            (other[0] === e0 || other[1] === e0 || other[2] === e0) &&
            (other[0] === e1 || other[1] === e1 || other[2] === e1)
          ) {
            shared = true;
            break;
          }
        }
        if (!shared) polygon.push([e0, e1]);
      }
    }
    triangles = triangles.filter((t) => !bad.includes(t));
    for (const [e0, e1] of polygon) {
      triangles.push([e0, e1, i]);
    }
  }

  const out: Array<[number, number, number]> = [];
  for (const [a, b, c] of triangles) {
    if (a >= m || b >= m || c >= m) continue;
    const ia = uniqueIdx[a];
    const ib = uniqueIdx[b];
    const ic = uniqueIdx[c];
    const dab = Math.hypot(pts[ia].pxX - pts[ib].pxX, pts[ia].pxY - pts[ib].pxY);
    const dbc = Math.hypot(pts[ib].pxX - pts[ic].pxX, pts[ib].pxY - pts[ic].pxY);
    const dca = Math.hypot(pts[ic].pxX - pts[ia].pxX, pts[ic].pxY - pts[ia].pxY);
    if (Math.max(dab, dbc, dca) <= 32.0) {
      out.push([ia, ib, ic]);
    }
  }
  return out;
}

// ============================================================================
// 3. CURVAS EXATAS DO CORPO + COROA + CABELO + ROUPA + TÊNIS (1376×1824)
// ============================================================================

const CROWN_OUTER_SPIKES_PATH: ReadonlyArray<readonly [number, number]> = [
  [622.0, 182.0],
  [624.5, 166.0],
  [634.0, 174.0],
  [646.0, 150.0],
  [664.0, 170.0],
  [688.0, 152.0],
  [693.0, 134.0],
  [700.0, 122.0], // Pico central da coroa
  [707.0, 134.0],
  [712.0, 152.0],
  [736.0, 170.0],
  [754.0, 150.0],
  [766.0, 174.0],
  [775.5, 166.0],
  [778.0, 182.0],
];

const CROWN_BASE_BAND_PATH: ReadonlyArray<readonly [number, number]> = [
  [622.0, 182.0],
  [642.0, 194.0],
  [670.0, 203.0],
  [700.0, 214.0], // Ponta inferior central da base dourada
  [730.0, 203.0],
  [758.0, 194.0],
  [778.0, 182.0],
];

const CROWN_RUBY_JEWEL_PATH: ReadonlyArray<readonly [number, number]> = ellipseRing(
  700.0,
  178.0,
  13.0,
  18.5,
  14,
  true,
);

const HEAD_CROWN_DOME_LEFT: ReadonlyArray<readonly [number, number]> = [
  [622.0, 182.0],
  [608.0, 196.0],
  [597.0, 214.0],
  [590.0, 234.0],
  [584.0, 258.0],
  [578.0, 290.0],
  [572.0, 330.0],
  [568.0, 375.0],
];

const HEAD_CROWN_DOME_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [778.0, 182.0],
  [790.0, 196.0],
  [798.0, 216.0],
  [804.0, 238.0],
  [809.0, 265.0],
  [813.0, 298.0],
  [816.0, 340.0],
  [817.0, 385.0],
];

const LEFT_HAND_5_FINGERS_PATH: ReadonlyArray<readonly [number, number]> = [
  // Pulso superior -> Polegar (Thumb)
  [268.0, 230.0],
  [252.0, 208.0],
  [241.0, 190.0],
  [231.0, 168.0],
  [224.0, 146.0],
  [217.5, 132.0], // Ponta do polegar esquerdo
  [211.0, 136.0],
  [210.5, 152.0],
  [213.0, 173.0], // Vale polegar-indicador
  // Indicador (Index)
  [184.0, 155.0],
  [158.0, 141.0],
  [141.0, 134.0], // Ponta do indicador esquerdo
  [137.5, 140.0],
  [154.0, 156.0],
  [174.0, 175.0], // Vale indicador-médio
  // Médio (Middle)
  [144.0, 166.0],
  [116.0, 161.5],
  [108.5, 164.0], // Ponta do dedo médio esquerdo
  [112.5, 171.0],
  [136.0, 179.0],
  [153.0, 186.5], // Vale médio-anelar
  // Anelar (Ring)
  [126.0, 187.5],
  [104.0, 189.0], // Ponta do anelar esquerdo
  [104.5, 195.5],
  [132.0, 203.0],
  [160.0, 214.0], // Vale anelar-mínimo
  // Mínimo (Pinky)
  [136.0, 220.0],
  [117.0, 226.5], // Ponta do mínimo esquerdo
  [121.0, 232.0],
  [156.0, 234.0],
  [196.0, 241.5],
  [232.0, 252.0], // Pulso inferior
];

const RIGHT_HAND_5_FINGERS_PATH: ReadonlyArray<readonly [number, number]> = [
  // Pulso superior -> Polegar (Thumb)
  [1118.0, 230.0],
  [1134.0, 208.0],
  [1143.0, 188.0],
  [1152.0, 166.0],
  [1160.0, 146.0],
  [1167.0, 134.0], // Ponta do polegar direito
  [1174.0, 139.0],
  [1176.0, 156.0],
  [1173.0, 176.0], // Vale polegar-indicador
  // Indicador (Index)
  [1202.0, 158.0],
  [1228.0, 144.0],
  [1245.0, 138.5], // Ponta do indicador direito
  [1249.0, 144.0],
  [1231.0, 160.0],
  [1211.0, 177.0], // Vale indicador-médio
  // Médio (Middle)
  [1241.0, 169.0],
  [1269.0, 164.0],
  [1277.5, 167.0], // Ponta do dedo médio direito
  [1273.0, 174.0],
  [1249.0, 182.0],
  [1232.0, 189.5], // Vale médio-anelar
  // Anelar (Ring)
  [1258.0, 191.5],
  [1281.0, 196.0], // Ponta do anelar direito
  [1279.5, 202.5],
  [1252.0, 209.0],
  [1224.0, 218.0], // Vale anelar-mínimo
  // Mínimo (Pinky)
  [1247.0, 224.5],
  [1267.0, 232.0], // Ponta do mínimo direito
  [1262.0, 237.0],
  [1228.0, 237.5],
  [1192.0, 242.5],
  [1154.0, 253.0], // Pulso inferior
];

const LEFT_ARM_UPPER_PATH: ReadonlyArray<readonly [number, number]> = [
  [268.0, 230.0],
  [309.0, 260.0],
  [359.0, 290.0],
  [399.0, 320.0],
  [435.0, 350.0],
  [483.0, 380.0],
  [540.0, 410.0],
  [582.0, 428.0],
  [602.0, 434.0],
];

const LEFT_ARM_LOWER_PATH: ReadonlyArray<readonly [number, number]> = [
  [232.0, 252.0],
  [265.0, 280.0],
  [298.0, 310.0],
  [333.0, 342.0],
  [372.0, 372.0],
  [418.0, 405.0],
  [465.0, 440.0],
  [512.0, 474.0],
  [544.0, 502.0],
  [582.0, 514.0],
];

const RIGHT_ARM_UPPER_PATH: ReadonlyArray<readonly [number, number]> = [
  [1118.0, 230.0],
  [1076.0, 260.0],
  [1025.0, 290.0],
  [985.0, 320.0],
  [948.0, 350.0],
  [900.0, 380.0],
  [848.0, 410.0],
  [808.0, 428.0],
  [788.0, 434.0],
];

const RIGHT_ARM_LOWER_PATH: ReadonlyArray<readonly [number, number]> = [
  [1154.0, 253.0],
  [1123.0, 280.0],
  [1091.0, 310.0],
  [1055.0, 342.0],
  [1015.0, 372.0],
  [968.0, 405.0],
  [920.0, 440.0],
  [873.0, 474.0],
  [838.0, 502.0],
  [802.0, 514.0],
];

const NECK_AND_COLLARBONE_LEFT: ReadonlyArray<readonly [number, number]> = [
  [664.0, 402.0],
  [662.0, 424.0],
  [654.0, 444.0],
  [632.0, 452.0],
];

const NECK_AND_COLLARBONE_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [725.0, 402.0],
  [727.0, 424.0],
  [735.0, 444.0],
  [756.0, 452.0],
];

const FRONT_HAIR_LOCK_LEFT_OUTER: ReadonlyArray<readonly [number, number]> = [
  [605.0, 330.0],
  [601.0, 390.0],
  [594.0, 455.0],
  [587.0, 525.0],
  [578.0, 585.0],
  [590.0, 628.0],
  [616.0, 656.0],
];

const FRONT_HAIR_LOCK_LEFT_INNER: ReadonlyArray<readonly [number, number]> = [
  [626.0, 345.0],
  [625.0, 405.0],
  [624.0, 470.0],
  [618.0, 535.0],
  [607.0, 595.0],
  [616.0, 656.0],
];

const FRONT_HAIR_LOCK_RIGHT_OUTER: ReadonlyArray<readonly [number, number]> = [
  [785.0, 330.0],
  [782.0, 390.0],
  [780.0, 455.0],
  [790.0, 525.0],
  [804.0, 585.0],
  [792.0, 632.0],
  [764.0, 656.0],
];

const FRONT_HAIR_LOCK_RIGHT_INNER: ReadonlyArray<readonly [number, number]> = [
  [763.0, 345.0],
  [757.0, 405.0],
  [748.0, 470.0],
  [760.0, 535.0],
  [774.0, 595.0],
  [764.0, 656.0],
];

const TUBE_TOP_UPPER_EDGE: ReadonlyArray<readonly [number, number]> = [
  [616.0, 540.0],
  [648.0, 536.5],
  [691.0, 535.5],
  [734.0, 536.5],
  [764.0, 540.0],
];

const TUBE_TOP_LEFT_SIDE: ReadonlyArray<readonly [number, number]> = [
  [614.0, 550.0],
  [611.0, 570.0],
  [616.0, 588.0],
  [626.0, 605.0],
  [636.0, 626.0],
  [634.0, 652.0],
  [621.0, 678.0],
  [608.0, 708.0],
  [592.0, 738.0],
  [576.0, 768.0],
  [566.0, 792.0],
];

const TUBE_TOP_RIGHT_SIDE: ReadonlyArray<readonly [number, number]> = [
  [766.0, 550.0],
  [771.0, 570.0],
  [768.0, 588.0],
  [758.0, 605.0],
  [750.0, 626.0],
  [748.0, 652.0],
  [766.0, 678.0],
  [778.0, 708.0],
  [791.0, 738.0],
  [804.0, 768.0],
  [814.0, 792.0],
];

const TUBE_TOP_BOTTOM_HEM: ReadonlyArray<readonly [number, number]> = [
  [566.0, 792.0],
  [610.0, 804.0],
  [650.0, 811.0],
  [690.0, 813.5],
  [730.0, 811.0],
  [772.0, 804.0],
  [814.0, 792.0],
];

const BACK_HAIR_LEFT_OUTER_WAVE: ReadonlyArray<readonly [number, number]> = [
  [538.0, 505.0],
  [520.0, 560.0],
  [495.0, 620.0],
  [472.0, 680.0],
  [456.0, 740.0],
  [447.0, 800.0],
  [456.0, 850.0],
  [482.0, 888.0],
];

const BACK_HAIR_LEFT_INNER_WAVE: ReadonlyArray<readonly [number, number]> = [
  [554.0, 530.0],
  [535.0, 595.0],
  [514.0, 665.0],
  [498.0, 735.0],
  [492.0, 805.0],
  [505.0, 875.0],
  [536.0, 932.0],
];

const BACK_HAIR_RIGHT_OUTER_WAVE: ReadonlyArray<readonly [number, number]> = [
  [840.0, 505.0],
  [855.0, 560.0],
  [878.0, 620.0],
  [902.0, 680.0],
  [917.0, 740.0],
  [925.0, 800.0],
  [918.0, 855.0],
  [892.0, 902.0],
  [846.0, 942.0],
];

const BACK_HAIR_RIGHT_INNER_WAVE: ReadonlyArray<readonly [number, number]> = [
  [822.0, 530.0],
  [840.0, 595.0],
  [862.0, 665.0],
  [878.0, 735.0],
  [885.0, 805.0],
  [870.0, 875.0],
  [838.0, 938.0],
];

const SHORTS_OUTER_LEFT_AND_CUFF: ReadonlyArray<readonly [number, number]> = [
  [566.0, 795.0],
  [558.0, 825.0],
  [551.0, 855.0],
  [544.0, 888.0],
  [541.0, 922.0],
  [541.0, 954.0],
  [582.0, 964.0],
  [635.0, 966.0],
  [677.0, 960.0],
  [682.0, 916.0],
];

const SHORTS_OUTER_RIGHT_AND_CUFF: ReadonlyArray<readonly [number, number]> = [
  [814.0, 795.0],
  [821.0, 825.0],
  [828.0, 855.0],
  [833.0, 888.0],
  [836.0, 922.0],
  [835.0, 954.0],
  [794.0, 964.0],
  [742.0, 966.0],
  [698.0, 960.0],
  [686.0, 916.0],
];

const SHORTS_WAISTBAND_AND_FLY: ReadonlyArray<readonly [number, number]> = [
  [561.0, 820.0],
  [618.0, 834.0],
  [682.0, 838.0],
  [758.0, 834.0],
  [818.0, 820.0],
];

const SHORTS_FLY_SEAM: ReadonlyArray<readonly [number, number]> = [
  [681.0, 838.0],
  [681.0, 895.0],
  [683.0, 916.0],
  [696.0, 902.0],
  [698.0, 838.0],
];

const SHORTS_LEFT_POCKET_CUFF_SEAM: ReadonlyArray<readonly [number, number]> = [
  [596.0, 830.0],
  [584.0, 854.0],
  [560.0, 868.0],
  [542.0, 928.0],
  [610.0, 938.0],
  [678.0, 932.0],
];

const SHORTS_RIGHT_POCKET_CUFF_SEAM: ReadonlyArray<readonly [number, number]> = [
  [782.0, 830.0],
  [794.0, 854.0],
  [818.0, 868.0],
  [835.0, 928.0],
  [766.0, 938.0],
  [696.0, 932.0],
];

const LEFT_LEG_OUTER_PATH: ReadonlyArray<readonly [number, number]> = [
  [544.0, 964.0],
  [548.0, 1015.0],
  [556.0, 1065.0],
  [569.0, 1115.0],
  [581.0, 1165.0],
  [588.0, 1215.0], // Joelho esquerdo externo
  [584.0, 1265.0],
  [575.0, 1315.0], // Panturrilha esquerda externa
  [576.0, 1365.0],
  [583.0, 1415.0],
  [591.0, 1465.0],
  [600.0, 1520.0],
  [608.0, 1582.0], // Tornozelo esquerdo externo
];

const LEFT_LEG_INNER_PATH: ReadonlyArray<readonly [number, number]> = [
  [676.0, 964.0],
  [676.0, 1015.0],
  [674.0, 1065.0],
  [670.0, 1115.0],
  [671.0, 1165.0],
  [672.0, 1215.0], // Joelho esquerdo interno
  [663.0, 1265.0],
  [663.0, 1315.0],
  [666.0, 1365.0],
  [661.0, 1415.0],
  [657.0, 1465.0],
  [655.0, 1520.0],
  [656.0, 1582.0], // Tornozelo esquerdo interno
];

const RIGHT_LEG_OUTER_PATH: ReadonlyArray<readonly [number, number]> = [
  [828.0, 964.0],
  [824.0, 1015.0],
  [814.0, 1065.0],
  [803.0, 1115.0],
  [791.0, 1165.0],
  [784.0, 1215.0], // Joelho direito externo
  [787.0, 1265.0],
  [793.0, 1315.0], // Panturrilha direita externa
  [794.0, 1365.0],
  [786.0, 1415.0],
  [775.0, 1465.0],
  [764.0, 1520.0],
  [757.0, 1582.0], // Tornozelo direito externo
];

const RIGHT_LEG_INNER_PATH: ReadonlyArray<readonly [number, number]> = [
  [695.0, 964.0],
  [695.0, 1015.0],
  [698.0, 1065.0],
  [700.0, 1115.0],
  [700.0, 1165.0],
  [698.0, 1215.0], // Joelho direito interno
  [707.0, 1265.0],
  [706.0, 1315.0],
  [703.0, 1365.0],
  [707.0, 1415.0],
  [708.0, 1465.0],
  [711.0, 1520.0],
  [710.0, 1582.0], // Tornozelo direito interno
];

const LEFT_SNEAKER_OUTLINE_PATH: ReadonlyArray<readonly [number, number]> = [
  [608.0, 1582.0],
  [622.0, 1576.0],
  [642.0, 1576.0],
  [658.0, 1582.0],
  [668.0, 1618.0],
  [674.0, 1665.0],
  [673.0, 1715.0],
  [664.0, 1742.0],
  [624.0, 1747.0],
  [584.0, 1742.0],
  [576.0, 1715.0],
  [588.0, 1665.0],
  [600.0, 1618.0],
  [608.0, 1582.0],
];

const LEFT_SNEAKER_DETAILS_PATH: ReadonlyArray<readonly [number, number]> = [
  // Biqueira + Sola + Cadarços esquerdos
  [578.0, 1718.0],
  [624.0, 1726.0],
  [671.0, 1718.0],
  [660.0, 1682.0],
  [626.0, 1674.0],
  [592.0, 1682.0],
  [610.0, 1626.0],
  [652.0, 1626.0],
  [612.0, 1646.0],
  [654.0, 1646.0],
  [612.0, 1664.0],
  [654.0, 1664.0],
];

const RIGHT_SNEAKER_OUTLINE_PATH: ReadonlyArray<readonly [number, number]> = [
  [710.0, 1582.0],
  [724.0, 1576.0],
  [744.0, 1576.0],
  [758.0, 1582.0],
  [768.0, 1618.0],
  [780.0, 1665.0],
  [791.0, 1715.0],
  [782.0, 1742.0],
  [742.0, 1747.0],
  [702.0, 1742.0],
  [694.0, 1715.0],
  [695.0, 1665.0],
  [702.0, 1618.0],
  [710.0, 1582.0],
];

const RIGHT_SNEAKER_DETAILS_PATH: ReadonlyArray<readonly [number, number]> = [
  // Biqueira + Sola + Cadarços direitos
  [696.0, 1718.0],
  [742.0, 1726.0],
  [789.0, 1718.0],
  [776.0, 1682.0],
  [742.0, 1674.0],
  [706.0, 1682.0],
  [714.0, 1626.0],
  [756.0, 1626.0],
  [714.0, 1646.0],
  [758.0, 1646.0],
  [716.0, 1664.0],
  [758.0, 1664.0],
];

function buildBody250Points(): Array<{ pxX: number; pxY: number; region: string }> {
  const raw: Array<{ pxX: number; pxY: number; region: string }> = [];
  const pushPts = (pts: ReadonlyArray<readonly [number, number]>, region: string) => {
    for (const [x, y] of pts) {
      raw.push({ pxX: x, pxY: y, region });
    }
  };

  // 1. Coroa Real + Rubi + Topo do Cabelo: 10 + 6 + 6 + 5 + 5 = 32 pts
  pushPts(samplePolylineExact(CROWN_OUTER_SPIKES_PATH, 10), 'crown_spikes');
  pushPts(samplePolylineExact(CROWN_BASE_BAND_PATH, 6), 'crown_base');
  pushPts(samplePolylineExact(CROWN_RUBY_JEWEL_PATH, 6), 'crown_ruby');
  pushPts(samplePolylineExact(HEAD_CROWN_DOME_LEFT, 5), 'hair_dome_left');
  pushPts(samplePolylineExact(HEAD_CROWN_DOME_RIGHT, 5), 'hair_dome_right');

  // 2. Mão Esquerda (24) + Braço Esquerdo Sup (7) + Inf (7) = 38 pts
  pushPts(samplePolylineExact(LEFT_HAND_5_FINGERS_PATH, 24), 'left_hand_5_fingers');
  pushPts(samplePolylineExact(LEFT_ARM_UPPER_PATH, 7), 'left_arm_upper');
  pushPts(samplePolylineExact(LEFT_ARM_LOWER_PATH, 7), 'left_arm_lower');

  // 3. Mão Direita (24) + Braço Direito Sup (7) + Inf (7) = 38 pts
  pushPts(samplePolylineExact(RIGHT_HAND_5_FINGERS_PATH, 24), 'right_hand_5_fingers');
  pushPts(samplePolylineExact(RIGHT_ARM_UPPER_PATH, 7), 'right_arm_upper');
  pushPts(samplePolylineExact(RIGHT_ARM_LOWER_PATH, 7), 'right_arm_lower');

  // 4. Pescoço/Clavícula (6) + Mechas Frontais Ruivas sobre o Peito (16) = 22 pts
  pushPts(samplePolylineExact(NECK_AND_COLLARBONE_LEFT, 3), 'neck_left');
  pushPts(samplePolylineExact(NECK_AND_COLLARBONE_RIGHT, 3), 'neck_right');
  pushPts(samplePolylineExact(FRONT_HAIR_LOCK_LEFT_OUTER, 4), 'front_lock_l_out');
  pushPts(samplePolylineExact(FRONT_HAIR_LOCK_LEFT_INNER, 4), 'front_lock_l_in');
  pushPts(samplePolylineExact(FRONT_HAIR_LOCK_RIGHT_OUTER, 4), 'front_lock_r_out');
  pushPts(samplePolylineExact(FRONT_HAIR_LOCK_RIGHT_INNER, 4), 'front_lock_r_in');

  // 5. Top Sem Alça Branco (Tube Top): Borda Sup (5) + Lado Esq (9) + Lado Dir (9) + Barra Inf (5) = 28 pts
  pushPts(samplePolylineExact(TUBE_TOP_UPPER_EDGE, 5), 'tube_top_upper');
  pushPts(samplePolylineExact(TUBE_TOP_LEFT_SIDE, 9), 'tube_top_left');
  pushPts(samplePolylineExact(TUBE_TOP_RIGHT_SIDE, 9), 'tube_top_right');
  pushPts(samplePolylineExact(TUBE_TOP_BOTTOM_HEM, 5), 'tube_top_hem');

  // 6. Ondas Longas do Cabelo Traseiro: 6 + 5 + 6 + 5 = 22 pts
  pushPts(samplePolylineExact(BACK_HAIR_LEFT_OUTER_WAVE, 6), 'back_hair_l_out');
  pushPts(samplePolylineExact(BACK_HAIR_LEFT_INNER_WAVE, 5), 'back_hair_l_in');
  pushPts(samplePolylineExact(BACK_HAIR_RIGHT_OUTER_WAVE, 6), 'back_hair_r_out');
  pushPts(samplePolylineExact(BACK_HAIR_RIGHT_INNER_WAVE, 5), 'back_hair_r_in');

  // 7. Shorts Branco: Esq+Barra (8) + Dir+Barra (8) + Cós/Braguilha/Bolsos (10) = 26 pts
  pushPts(samplePolylineExact(SHORTS_OUTER_LEFT_AND_CUFF, 8), 'shorts_left');
  pushPts(samplePolylineExact(SHORTS_OUTER_RIGHT_AND_CUFF, 8), 'shorts_right');
  pushPts(samplePolylineExact(SHORTS_WAISTBAND_AND_FLY, 4), 'shorts_waist');
  pushPts(samplePolylineExact(SHORTS_LEFT_POCKET_CUFF_SEAM, 3), 'shorts_pocket_l');
  pushPts(samplePolylineExact(SHORTS_RIGHT_POCKET_CUFF_SEAM, 3), 'shorts_pocket_r');

  // 8. Pernas Esquerda e Direita: 6 + 6 + 6 + 6 = 24 pts
  pushPts(samplePolylineExact(LEFT_LEG_OUTER_PATH, 6), 'left_leg_outer');
  pushPts(samplePolylineExact(LEFT_LEG_INNER_PATH, 6), 'left_leg_inner');
  pushPts(samplePolylineExact(RIGHT_LEG_OUTER_PATH, 6), 'right_leg_outer');
  pushPts(samplePolylineExact(RIGHT_LEG_INNER_PATH, 6), 'right_leg_inner');

  // 9. Tênis Esquerdo e Direito: 10 + 10 = 20 pts
  // Total = 32 + 38 + 38 + 22 + 28 + 22 + 26 + 24 + 20 = 250 pts!
  pushPts(samplePolylineExact(LEFT_SNEAKER_OUTLINE_PATH, 10), 'left_sneaker');
  pushPts(samplePolylineExact(RIGHT_SNEAKER_OUTLINE_PATH, 10), 'right_sneaker');

  return raw.slice(0, 250);
}

// ============================================================================
// 4. TRAÇOS DE CONTORNO A LÁPIS 1:1 SOBRE A NOVA IMAGEM (1376×1824)
// ============================================================================

export const ELIANA_3D_TESTE_PENCIL_STROKES: ReadonlyArray<Eliana3DTestePencilStroke> = [
  // --- ROSTO ---
  { id: 'face_jaw_chin', group: 'pose1_face', weight: 1.9, points: FACE_JAW_CHIN_PATH },
  { id: 'face_forehead_bangs', group: 'pose1_face', weight: 1.75, points: FACE_FOREHEAD_BANGS_ARCH },
  {
    id: 'face_bang_strand_center_l',
    group: 'pose1_face',
    weight: 1.5,
    points: [
      [696.0, 215.0],
      [682.0, 244.0],
      [661.0, 286.0],
    ],
  },
  {
    id: 'face_bang_strand_center_r',
    group: 'pose1_face',
    weight: 1.5,
    points: [
      [714.0, 214.0],
      [716.0, 248.0],
      [695.0, 268.0],
    ],
  },
  { id: 'face_left_brow', group: 'pose1_face', weight: 1.85, points: FACE_LEFT_BROW_PATH },
  { id: 'face_right_brow', group: 'pose1_face', weight: 1.85, points: FACE_RIGHT_BROW_PATH },
  { id: 'face_left_eye_upper', group: 'pose1_face', weight: 2.1, points: FACE_LEFT_EYE_UPPER_PATH },
  { id: 'face_left_eye_lower', group: 'pose1_face', weight: 1.55, points: FACE_LEFT_EYE_LOWER_PATH },
  {
    id: 'face_left_iris',
    group: 'pose1_face',
    weight: 1.6,
    points: ellipseRing(651.5, 312.5, 11.8, 12.2, 20, true),
  },
  {
    id: 'face_left_pupil',
    group: 'pose1_face',
    weight: 1.5,
    points: ellipseRing(651.5, 312.5, 5.8, 6.2, 14, true),
  },
  { id: 'face_right_eye_upper', group: 'pose1_face', weight: 2.1, points: FACE_RIGHT_EYE_UPPER_PATH },
  { id: 'face_right_eye_lower', group: 'pose1_face', weight: 1.55, points: FACE_RIGHT_EYE_LOWER_PATH },
  {
    id: 'face_right_iris',
    group: 'pose1_face',
    weight: 1.6,
    points: ellipseRing(741.0, 312.5, 11.8, 12.2, 20, true),
  },
  {
    id: 'face_right_pupil',
    group: 'pose1_face',
    weight: 1.5,
    points: ellipseRing(741.0, 312.5, 5.8, 6.2, 14, true),
  },
  { id: 'face_nose_bridge', group: 'pose1_face', weight: 1.45, points: FACE_NOSE_BRIDGE_PATH },
  { id: 'face_nose_tip', group: 'pose1_face', weight: 1.65, points: FACE_NOSE_TIP_NOSTRILS_PATH },
  { id: 'face_mouth_upper', group: 'pose1_face', weight: 1.9, points: FACE_MOUTH_UPPER_SMILE_PATH },
  { id: 'face_mouth_teeth', group: 'pose1_face', weight: 1.35, points: FACE_MOUTH_TEETH_LINE_PATH },
  { id: 'face_mouth_lower', group: 'pose1_face', weight: 1.75, points: FACE_MOUTH_LOWER_SMILE_PATH },

  // --- COROA REAL + CABELO + CORPO + MÃOS + ROUPA + PERNAS + TÊNIS ---
  { id: 'crown_spikes', group: 'pose1_body', weight: 1.95, points: CROWN_OUTER_SPIKES_PATH },
  { id: 'crown_base', group: 'pose1_body', weight: 1.85, points: CROWN_BASE_BAND_PATH },
  { id: 'crown_ruby', group: 'pose1_body', weight: 1.75, points: CROWN_RUBY_JEWEL_PATH },
  { id: 'hair_dome_l', group: 'pose1_body', weight: 1.9, points: HEAD_CROWN_DOME_LEFT },
  { id: 'hair_dome_r', group: 'pose1_body', weight: 1.9, points: HEAD_CROWN_DOME_RIGHT },
  { id: 'left_hand_5_fingers', group: 'pose1_body', weight: 1.9, points: LEFT_HAND_5_FINGERS_PATH },
  { id: 'right_hand_5_fingers', group: 'pose1_body', weight: 1.9, points: RIGHT_HAND_5_FINGERS_PATH },
  { id: 'left_arm_upper', group: 'pose1_body', weight: 1.9, points: LEFT_ARM_UPPER_PATH },
  { id: 'left_arm_lower', group: 'pose1_body', weight: 1.9, points: LEFT_ARM_LOWER_PATH },
  { id: 'right_arm_upper', group: 'pose1_body', weight: 1.9, points: RIGHT_ARM_UPPER_PATH },
  { id: 'right_arm_lower', group: 'pose1_body', weight: 1.9, points: RIGHT_ARM_LOWER_PATH },
  { id: 'neck_left', group: 'pose1_body', weight: 1.75, points: NECK_AND_COLLARBONE_LEFT },
  { id: 'neck_right', group: 'pose1_body', weight: 1.75, points: NECK_AND_COLLARBONE_RIGHT },
  { id: 'front_lock_l_out', group: 'pose1_body', weight: 1.75, points: FRONT_HAIR_LOCK_LEFT_OUTER },
  { id: 'front_lock_l_in', group: 'pose1_body', weight: 1.65, points: FRONT_HAIR_LOCK_LEFT_INNER },
  { id: 'front_lock_r_out', group: 'pose1_body', weight: 1.75, points: FRONT_HAIR_LOCK_RIGHT_OUTER },
  { id: 'front_lock_r_in', group: 'pose1_body', weight: 1.65, points: FRONT_HAIR_LOCK_RIGHT_INNER },
  { id: 'tube_top_upper', group: 'pose1_body', weight: 1.9, points: TUBE_TOP_UPPER_EDGE },
  { id: 'tube_top_left', group: 'pose1_body', weight: 1.95, points: TUBE_TOP_LEFT_SIDE },
  { id: 'tube_top_right', group: 'pose1_body', weight: 1.95, points: TUBE_TOP_RIGHT_SIDE },
  { id: 'tube_top_hem', group: 'pose1_body', weight: 1.85, points: TUBE_TOP_BOTTOM_HEM },
  { id: 'back_hair_l_out', group: 'pose1_body', weight: 1.85, points: BACK_HAIR_LEFT_OUTER_WAVE },
  { id: 'back_hair_l_in', group: 'pose1_body', weight: 1.6, points: BACK_HAIR_LEFT_INNER_WAVE },
  { id: 'back_hair_r_out', group: 'pose1_body', weight: 1.85, points: BACK_HAIR_RIGHT_OUTER_WAVE },
  { id: 'back_hair_r_in', group: 'pose1_body', weight: 1.6, points: BACK_HAIR_RIGHT_INNER_WAVE },
  { id: 'shorts_left', group: 'pose1_body', weight: 1.95, points: SHORTS_OUTER_LEFT_AND_CUFF },
  { id: 'shorts_right', group: 'pose1_body', weight: 1.95, points: SHORTS_OUTER_RIGHT_AND_CUFF },
  { id: 'shorts_waist', group: 'pose1_body', weight: 1.75, points: SHORTS_WAISTBAND_AND_FLY },
  { id: 'shorts_fly', group: 'pose1_body', weight: 1.6, points: SHORTS_FLY_SEAM },
  { id: 'shorts_pocket_l', group: 'pose1_body', weight: 1.6, points: SHORTS_LEFT_POCKET_CUFF_SEAM },
  { id: 'shorts_pocket_r', group: 'pose1_body', weight: 1.6, points: SHORTS_RIGHT_POCKET_CUFF_SEAM },
  { id: 'left_leg_outer', group: 'pose1_body', weight: 1.9, points: LEFT_LEG_OUTER_PATH },
  { id: 'left_leg_inner', group: 'pose1_body', weight: 1.9, points: LEFT_LEG_INNER_PATH },
  { id: 'right_leg_outer', group: 'pose1_body', weight: 1.9, points: RIGHT_LEG_OUTER_PATH },
  { id: 'right_leg_inner', group: 'pose1_body', weight: 1.9, points: RIGHT_LEG_INNER_PATH },
  { id: 'left_sneaker_outline', group: 'pose1_body', weight: 1.95, points: LEFT_SNEAKER_OUTLINE_PATH },
  { id: 'left_sneaker_details', group: 'pose1_body', weight: 1.5, points: LEFT_SNEAKER_DETAILS_PATH },
  { id: 'right_sneaker_outline', group: 'pose1_body', weight: 1.95, points: RIGHT_SNEAKER_OUTLINE_PATH },
  { id: 'right_sneaker_details', group: 'pose1_body', weight: 1.5, points: RIGHT_SNEAKER_DETAILS_PATH },
];

const _CACHED_FACE_150 = buildFace150Points();
const _CACHED_BODY_250 = buildBody250Points();

export const ELIANA_3D_TESTE_FACE_WIREFRAME_TRIANGLES: ReadonlyArray<
  readonly [number, number, number]
> = computeDelaunayFaceWireframe(_CACHED_FACE_150);

let _cachedResult: Eliana3DTesteLandmarkerResult | null = null;

function estimateLandmark3DZ(pxX: number, pxY: number, isFace: boolean): number {
  const x = eliana3dFrontX(pxX);
  const y = eliana3dFrontY(pxY);
  const ax = Math.abs(x);
  if (isFace) {
    // Rosto (Y = 1334..1500, |X| <= 70): acompanha a curvatura frontal da face 3D (+46..+82)
    const arch = Math.max(0, 1 - Math.pow(ax / 76, 2));
    return 44 + arch * 34;
  }
  if (y > 1525 && ax < 90) {
    // Coroa real dourada e rubi central
    return 54 + Math.max(0, 1 - ax / 88) * 26;
  }
  if (ax > 95 && y > 1220) {
    // Braços erguidos em V e 5 dedos de cada mão
    return 18;
  }
  if (y >= 930 && y <= 1220 && ax < 125) {
    // Top sem alça e busto
    return 56;
  }
  if (y >= 775 && y < 930 && ax < 155) {
    // Shorts branco
    return 52;
  }
  if (y < 180) {
    // Tênis branco com biqueira projetada (+Z)
    return 62;
  }
  return 38;
}

export function buildEliana3DTesteLandmarkerData(): Eliana3DTesteLandmarkerResult {
  if (_cachedResult) return _cachedResult;

  const points: Eliana3DTesteLandmarkPoint[] = [];

  for (let i = 0; i < _CACHED_FACE_150.length; i++) {
    const p = _CACHED_FACE_150[i];
    const wx = eliana3dFrontX(p.pxX);
    const wy = eliana3dFrontY(p.pxY);
    const wz = estimateLandmark3DZ(p.pxX, p.pxY, true);
    points.push({
      id: `face3d_${i + 1}`,
      group: 'faceDense',
      region: p.region,
      pxX: p.pxX,
      pxY: p.pxY,
      nx: p.pxX / ELIANA_3D_TESTE_IMG_W,
      ny: p.pxY / ELIANA_3D_TESTE_IMG_H,
      pos: [wx, wy, wz],
      color: '#0284c7',
    });
  }

  for (let i = 0; i < _CACHED_BODY_250.length; i++) {
    const p = _CACHED_BODY_250[i];
    const wx = eliana3dFrontX(p.pxX);
    const wy = eliana3dFrontY(p.pxY);
    const wz = estimateLandmark3DZ(p.pxX, p.pxY, false);
    points.push({
      id: `body3d_${i + 1}`,
      group: 'pose1',
      region: p.region,
      pxX: p.pxX,
      pxY: p.pxY,
      nx: p.pxX / ELIANA_3D_TESTE_IMG_W,
      ny: p.pxY / ELIANA_3D_TESTE_IMG_H,
      pos: [wx, wy, wz],
      color: p.region.startsWith('crown_') ? '#eab308' : '#d97706',
    });
  }

  _cachedResult = {
    points,
    totalCount: points.length,
    counts: {
      faceDense: _CACHED_FACE_150.length,
      pose1: _CACHED_BODY_250.length,
    },
  };
  return _cachedResult;
}
