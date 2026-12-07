import { clamp, gauss, lerp, smoothstep } from './deform';
import { CHILD_STATURE_SCALE } from './meshEngine';
import type {
  ActionType,
  FacePoly,
  MeshShell,
  ShortsColorId,
  ShortsLayerState,
  Vertex3D,
} from './types';

export const DEFAULT_SHORTS_LAYER: ShortsLayerState = {
  enabled: true,
  color: 'jeans',
  length: 0.36,
  rise: 0.62,
  fit: 0.35,
};

export interface ShortsPalette {
  label: string;
  swatch: string;
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  inner: [number, number, number];
  stitch: [number, number, number];
  roughness: number;
  sheen: number;
}

export const SHORTS_PALETTES: Record<ShortsColorId, ShortsPalette> = {
  jeans: {
    label: 'Jeans Azul',
    swatch: '#3c5f8a',
    lit: [118, 156, 202],
    mid: [70, 108, 156],
    shd: [42, 68, 104],
    deep: [22, 38, 64],
    inner: [28, 40, 58],
    stitch: [214, 168, 96],
    roughness: 0.88,
    sheen: 0.25,
  },
  jeansClaro: {
    label: 'Jeans Claro',
    swatch: '#7da5cc',
    lit: [182, 212, 238],
    mid: [130, 168, 206],
    shd: [86, 120, 158],
    deep: [52, 76, 106],
    inner: [64, 82, 102],
    stitch: [226, 192, 132],
    roughness: 0.86,
    sheen: 0.28,
  },
  preto: {
    label: 'Preto Sarja',
    swatch: '#272c36',
    lit: [82, 90, 104],
    mid: [48, 54, 64],
    shd: [28, 32, 40],
    deep: [15, 18, 24],
    inner: [12, 14, 18],
    stitch: [96, 104, 118],
    roughness: 0.9,
    sheen: 0.2,
  },
  caqui: {
    label: 'Caqui Sarja',
    swatch: '#bda382',
    lit: [228, 206, 176],
    mid: [190, 164, 132],
    shd: [142, 118, 92],
    deep: [96, 78, 60],
    inner: [82, 68, 54],
    stitch: [238, 224, 198],
    roughness: 0.85,
    sheen: 0.34,
  },
  vinho: {
    label: 'Vinho Sarja',
    swatch: '#722c3c',
    lit: [168, 78, 98],
    mid: [122, 46, 64],
    shd: [82, 26, 40],
    deep: [48, 14, 24],
    inner: [36, 12, 20],
    stitch: [198, 118, 132],
    roughness: 0.86,
    sheen: 0.3,
  },
};

export interface ShortsShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** Seamless tiled twill UVs (length = V * 2) */
  uvs: Float32Array;
  /** Per-vertex shade multiplier (0.72..1.14) for waistband, yoke, wash & cuff depth */
  vShade: Float32Array;
  /** Per-vertex stitch highlight weight (0..1) for waistband, fly & cuff topstitching */
  vStitch: Float32Array;
  /** 0 = main outer/cuff faces (render BackSide lining on cuffs), 1 = rim thickness cap */
  fIsRimCap: Uint8Array;
  /** Projected 2D screen coords filled per viewport in 2D Salvo mode */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  /** Incremented whenever clipped topology rebuilds (GPU buffers reallocate cleanly) */
  topologyVersion: number;

  // Barycentric binding to parent bodyShell (zero raycasting, exact 5-bone LBS deformation!)
  _parentShell: MeshShell | null;
  _topoSig: string;
  _triA: Int32Array;
  _triB: Int32Array;
  _triC: Int32Array;
  _wA: Float32Array;
  _wB: Float32Array;
  _wC: Float32Array;
  _restX: Float32Array;
  _restY: Float32Array;
  _restZ: Float32Array;
  /** Distance below top waistband contour (in rest units) */
  _distTop: Float32Array;
  /** Distance above bottom leg hem contour (in rest units) */
  _distBot: Float32Array;
  /** 0 = outer shell, 1 = waistband inner lip, 2 = leg cuff inner lip */
  _lipKind: Uint8Array;
}

interface ClipPolyVert {
  a: number;
  b: number;
  c: number;
  wa: number;
  wb: number;
  wc: number;
  rx: number;
  ry: number;
  rz: number;
  /** 0 = interior, 1 = on waistband boundary, 2 = on leg cuff boundary */
  edgeTag: number;
}

/**
 * Smooth waistband top contour yTop(rx, rz, rise) in rest-space coordinates.
 * Gently dips at the front navel and rises smoothly across the lower back lumbar curve.
 */
function shortsTopY(rx: number, rz: number, rise: number): number {
  const r = clamp(rise, 0, 1);
  const baseY = lerp(-63.0, -37.5, r);
  const frontDip = smoothstep(4, 28, rz) * gauss(rx, 0, 26) * -2.2;
  const backLift = smoothstep(-4, -28, rz) * gauss(rx, 0, 34) * 3.2;
  return baseY + frontDip + backLift;
}

/**
 * Smooth short-shorts leg cuff contour yBot(rx, rz, length) in rest-space coordinates.
 * Features a flattering outer-thigh curve (side-cut) and modest under-glute coverage,
 * while guaranteeing full continuous crotch coverage near x = 0.
 */
function shortsBotY(rx: number, rz: number, length: number): number {
  const l = clamp(length, 0, 1);
  const baseY = lerp(-125.0, -176.0, l);
  const ax = Math.abs(rx);
  // Subtle athletic/denim side curve lifting slightly at outer thighs (stronger on shorter cuts)
  const outerSideLift = smoothstep(26, 56, ax) * lerp(11.5, 4.0, l);
  // Modest back under-glute dip so cheeks are smoothly covered
  const backCoverDip = smoothstep(-4, -24, rz) * lerp(-5.5, -2.5, l);
  let y = baseY + outerSideLift + backCoverDip;
  // Guarantee complete crotch gusset coverage near center midline (crotch apex is at y ≈ -110.7)
  const crotchGuard = smoothstep(20, 4, ax);
  const maxCrotchY = lerp(-118.5, -126.0, l);
  if (crotchGuard > 0.01) {
    y = lerp(y, Math.min(y, maxCrotchY), crotchGuard);
  }
  return y;
}

function clipPolyAgainstFn(
  poly: ClipPolyVert[],
  evalFn: (p: ClipPolyVert) => number,
  boundaryTag: number
): ClipPolyVert[] {
  const n = poly.length;
  if (n < 3) return [];
  const out: ClipPolyVert[] = [];
  const vals = new Array<number>(n);
  for (let i = 0; i < n; i++) vals[i] = evalFn(poly[i]);

  const EPS = 1e-5;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = poly[i];
    const p1 = poly[j];
    const f0 = vals[i];
    const f1 = vals[j];
    const in0 = f0 >= -EPS;
    const in1 = f1 >= -EPS;

    if (in0) {
      out.push(Math.abs(f0) <= 0.04 ? { ...p0, edgeTag: boundaryTag } : p0);
    }
    if (in0 !== in1) {
      const denom = f0 - f1;
      const t = Math.abs(denom) > 1e-8 ? clamp(f0 / denom, 0, 1) : 0.5;
      out.push({
        a: p0.a,
        b: p0.b,
        c: p0.c,
        wa: lerp(p0.wa, p1.wa, t),
        wb: lerp(p0.wb, p1.wb, t),
        wc: lerp(p0.wc, p1.wc, t),
        rx: lerp(p0.rx, p1.rx, t),
        ry: lerp(p0.ry, p1.ry, t),
        rz: lerp(p0.rz, p1.rz, t),
        edgeTag: boundaryTag,
      });
    }
  }
  return out.length >= 3 ? out : [];
}

export function createShortsShell(): ShortsShell {
  return {
    verts: [],
    faces: [],
    vNorms: new Float32Array(0),
    fNorms: new Float32Array(0),
    fCenters: new Float32Array(0),
    uvs: new Float32Array(0),
    vShade: new Float32Array(0),
    vStitch: new Float32Array(0),
    fIsRimCap: new Uint8Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    topologyVersion: 0,
    _parentShell: null,
    _topoSig: '',
    _triA: new Int32Array(0),
    _triB: new Int32Array(0),
    _triC: new Int32Array(0),
    _wA: new Float32Array(0),
    _wB: new Float32Array(0),
    _wC: new Float32Array(0),
    _restX: new Float32Array(0),
    _restY: new Float32Array(0),
    _restZ: new Float32Array(0),
    _distTop: new Float32Array(0),
    _distBot: new Float32Array(0),
    _lipKind: new Uint8Array(0),
  };
}

/**
 * Rebuilds the clean contour-clipped shorts topology bound via exact barycentric coordinates
 * to `bodyShell`. Runs ONLY when mesh resolution, rise, or length changes (~1-2 ms).
 */
function rebuildShortsTopology(
  shorts: ShortsShell,
  bodyShell: MeshShell,
  rise: number,
  length: number
) {
  const rxArr = bodyShell.restX;
  const ryArr = bodyShell.restY;
  const rzArr = bodyShell.restZ;
  const armSide = bodyShell.rig.armSide;
  const faces = bodyShell.faces;

  const vertMap = new Map<string, number>();
  const vTriA: number[] = [];
  const vTriB: number[] = [];
  const vTriC: number[] = [];
  const vWA: number[] = [];
  const vWB: number[] = [];
  const vWC: number[] = [];
  const vRX: number[] = [];
  const vRY: number[] = [];
  const vRZ: number[] = [];
  const vEdgeTag: number[] = [];
  const vLipKind: number[] = [];

  const getOrAddVert = (p: ClipPolyVert): number => {
    const kx = Math.round(p.rx * 25);
    const ky = Math.round(p.ry * 25);
    const kz = Math.round(p.rz * 25);
    const key = `${kx}_${ky}_${kz}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) {
      if (p.edgeTag > 0 && vEdgeTag[existing] === 0) {
        vEdgeTag[existing] = p.edgeTag;
      }
      return existing;
    }
    const idx = vRX.length;
    vertMap.set(key, idx);
    vTriA.push(p.a);
    vTriB.push(p.b);
    vTriC.push(p.c);
    vWA.push(p.wa);
    vWB.push(p.wb);
    vWC.push(p.wc);
    vRX.push(p.rx);
    vRY.push(p.ry);
    vRZ.push(p.rz);
    vEdgeTag.push(p.edgeTag);
    vLipKind.push(0);
    return idx;
  };

  const outFaces: FacePoly[] = [];
  const fIsRimFlags: number[] = [];
  const evalTop = (p: ClipPolyVert) => shortsTopY(p.rx, p.rz, rise) - p.ry;
  const evalBot = (p: ClipPolyVert) => p.ry - shortsBotY(p.rx, p.rz, length);

  const processBodyTri = (a: number, b: number, c: number) => {
    // Exclude arms/hands cleanly
    if (armSide[a] !== 0 || armSide[b] !== 0 || armSide[c] !== 0) return;

    const ya = ryArr[a];
    const yb = ryArr[b];
    const yc = ryArr[c];
    const maxY = Math.max(ya, yb, yc);
    const minY = Math.min(ya, yb, yc);
    if (maxY < -195 || minY > -28) return;

    const poly0: ClipPolyVert[] = [
      { a, b, c, wa: 1, wb: 0, wc: 0, rx: rxArr[a], ry: ya, rz: rzArr[a], edgeTag: 0 },
      { a, b, c, wa: 0, wb: 1, wc: 0, rx: rxArr[b], ry: yb, rz: rzArr[b], edgeTag: 0 },
      { a, b, c, wa: 0, wb: 0, wc: 1, rx: rxArr[c], ry: yc, rz: rzArr[c], edgeTag: 0 },
    ];

    const poly1 = clipPolyAgainstFn(poly0, evalTop, 1);
    if (poly1.length < 3) return;
    const poly2 = clipPolyAgainstFn(poly1, evalBot, 2);
    if (poly2.length < 3) return;

    const ids: number[] = [];
    for (let i = 0; i < poly2.length; i++) {
      const id = getOrAddVert(poly2[i]);
      if (ids.length === 0 || ids[ids.length - 1] !== id) {
        ids.push(id);
      }
    }
    if (ids.length > 2 && ids[ids.length - 1] === ids[0]) ids.pop();
    if (ids.length < 3) return;

    for (let k = 1; k < ids.length - 1; k++) {
      const i0 = ids[0];
      const i1 = ids[k];
      const i2 = ids[k + 1];
      if (i0 === i1 || i1 === i2 || i2 === i0) continue;
      outFaces.push({ v: [i0, i1, i2], block: 'shorts' });
      fIsRimFlags.push(0);
    }
  };

  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    if (fv.length === 3) {
      processBodyTri(fv[0], fv[1], fv[2]);
    } else if (fv.length >= 4) {
      for (let k = 1; k < fv.length - 1; k++) {
        processBodyTri(fv[0], fv[k], fv[k + 1]);
      }
    }
  }

  // Detect open directed boundary edges along waistband (edgeTag=1) and leg cuffs (edgeTag=2)
  // to add crisp 3D fabric-thickness rim bevels (waistband lip + turned-under leg cuff rim).
  const dirEdgeSet = new Set<string>();
  for (let fi = 0; fi < outFaces.length; fi++) {
    const fv = outFaces[fi].v;
    for (let k = 0; k < 3; k++) {
      const u = fv[k];
      const v = fv[(k + 1) % 3];
      dirEdgeSet.add(`${u}_${v}`);
    }
  }

  const outerToInnerLip = new Map<number, number>();
  const getInnerLipVert = (u: number, lipKind: number): number => {
    const key = u * 4 + lipKind;
    const existing = outerToInnerLip.get(key);
    if (existing !== undefined) return existing;
    const idx = vRX.length;
    outerToInnerLip.set(key, idx);
    vTriA.push(vTriA[u]);
    vTriB.push(vTriB[u]);
    vTriC.push(vTriC[u]);
    vWA.push(vWA[u]);
    vWB.push(vWB[u]);
    vWC.push(vWC[u]);
    vRX.push(vRX[u]);
    vRY.push(vRY[u]);
    vRZ.push(vRZ[u]);
    vEdgeTag.push(vEdgeTag[u]);
    vLipKind.push(lipKind);
    return idx;
  };

  const mainFaceCount = outFaces.length;
  for (let fi = 0; fi < mainFaceCount; fi++) {
    const fv = outFaces[fi].v;
    for (let k = 0; k < 3; k++) {
      const u = fv[k];
      const v = fv[(k + 1) % 3];
      // Only open boundary edges (no twin edge v->u)
      if (dirEdgeSet.has(`${v}_${u}`)) continue;
      const tu = vEdgeTag[u];
      const tv = vEdgeTag[v];
      if (tu === 0 || tu !== tv) continue;

      const uIn = getInnerLipVert(u, tu);
      const vIn = getInnerLipVert(v, tu);
      // Outward CCW rim cap quad: (u -> uIn -> vIn -> v)
      outFaces.push({ v: [u, uIn, vIn], block: 'shorts_rim' });
      fIsRimFlags.push(1);
      outFaces.push({ v: [u, vIn, v], block: 'shorts_rim' });
      fIsRimFlags.push(1);
    }
  }

  const V = vRX.length;
  const F = outFaces.length;

  shorts.verts = Array.from({ length: V }, (_, i) => ({
    x: vRX[i],
    y: vRY[i],
    z: vRZ[i],
    sym: Math.abs(vRX[i]) < 0.25,
  }));
  shorts.faces = outFaces;
  shorts.vNorms = new Float32Array(V * 3);
  shorts.fNorms = new Float32Array(F * 3);
  shorts.fCenters = new Float32Array(F * 3);
  shorts.fIsRimCap = new Uint8Array(fIsRimFlags);
  shorts.px = new Float32Array(V);
  shorts.py = new Float32Array(V);
  shorts.pz = new Float32Array(V);

  shorts._triA = new Int32Array(vTriA);
  shorts._triB = new Int32Array(vTriB);
  shorts._triC = new Int32Array(vTriC);
  shorts._wA = new Float32Array(vWA);
  shorts._wB = new Float32Array(vWB);
  shorts._wC = new Float32Array(vWC);
  shorts._restX = new Float32Array(vRX);
  shorts._restY = new Float32Array(vRY);
  shorts._restZ = new Float32Array(vRZ);
  shorts._lipKind = new Uint8Array(vLipKind);

  const distTop = new Float32Array(V);
  const distBot = new Float32Array(V);
  const uvs = new Float32Array(V * 2);
  const vShade = new Float32Array(V);
  const vStitch = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const rx = vRX[i];
    const ry = vRY[i];
    const rz = vRZ[i];
    const dTop = Math.max(0, shortsTopY(rx, rz, rise) - ry);
    const dBot = Math.max(0, ry - shortsBotY(rx, rz, length));
    distTop[i] = dTop;
    distBot[i] = dBot;

    // Seamless continuous UVs for diagonal twill/denim weave
    uvs[i * 2] = (rx + rz * 0.42) * 0.036;
    uvs[i * 2 + 1] = ry * 0.036;

    // Tailored fabric shading: structured waistband, front fly, back yoke, soft thigh wash & cuff hem
    let shade = 1.0;
    let stitch = 0.0;

    // 1. Structured waistband band (top ~11 units)
    if (dTop < 11.5) {
      shade *= 0.93;
      const bandStitch = Math.max(gauss(dTop, 10.2, 1.15), gauss(dTop, 1.8, 1.1));
      stitch = Math.max(stitch, bandStitch * 0.85);
    }

    // 2. Front center fly & subtle J-stitch
    if (rz > 8 && dTop >= 9 && dTop <= 42) {
      const flyLine = gauss(rx, 0, 1.45) * smoothstep(42, 34, dTop);
      shade *= 1 - flyLine * 0.14;
      const jStitch = gauss(rx - 4.8, 0, 1.25) * smoothstep(40, 32, dTop);
      stitch = Math.max(stitch, jStitch * 0.55);
    }

    // 3. Back denim yoke V-seam across upper glutes
    if (rz < -8) {
      const yokeY = 16.5 + Math.max(0, 34 - Math.abs(rx)) * 0.22;
      const yokeLine = gauss(dTop, yokeY, 1.35) * smoothstep(-8, -18, rz);
      shade *= 1 - yokeLine * 0.1;
      stitch = Math.max(stitch, yokeLine * 0.6);
    }

    // 4. Subtle front-thigh natural wash highlight
    if (rz > 6 && dTop > 18 && dBot > 6) {
      const thighGlow = gauss(Math.abs(rx), 28, 15) * smoothstep(6, 22, rz) * 0.09;
      shade += thighGlow;
    }

    // 5. Turned-up leg cuff hem seam & contrast
    if (dBot < 6.8) {
      shade *= lerp(0.9, 0.97, smoothstep(0, 6.8, dBot));
      stitch = Math.max(stitch, gauss(dBot, 4.8, 1.1) * 0.72);
    }

    // 6. Subtle inner lip darkening for 3D depth
    if (vLipKind[i] !== 0) {
      shade *= 0.72;
      stitch = 0;
    }

    vShade[i] = clamp(shade, 0.65, 1.14);
    vStitch[i] = clamp(stitch, 0, 1);
  }

  shorts._distTop = distTop;
  shorts._distBot = distBot;
  shorts.uvs = uvs;
  shorts.vShade = vShade;
  shorts.vStitch = vStitch;
  shorts._parentShell = bodyShell;
  shorts.topologyVersion += 1;
}

/**
 * Evaluates live deformed 3D vertices & smooth normals of the short shorts.
 * Inheriting exact 5-bone LBS deformation directly from `bodyShell` guarantees
 * zero clipping across ALL 5 actions (Parada, Andar, Sentar, Pular, Deitar) and ALL morphs!
 */
export function updateShortsPose(
  shorts: ShortsShell,
  bodyShell: MeshShell,
  action: ActionType,
  t: number,
  shortsState: ShortsLayerState
): void {
  if (!shortsState.enabled) return;

  const rise = clamp(shortsState.rise, 0, 1);
  const length = clamp(shortsState.length, 0, 1);
  const fit = clamp(shortsState.fit, 0, 1);

  const topoSig = `${rise.toFixed(2)}_${length.toFixed(2)}`;
  if (shorts._parentShell !== bodyShell || shorts._topoSig !== topoSig) {
    rebuildShortsTopology(shorts, bodyShell, rise, length);
    shorts._topoSig = topoSig;
  }

  const V = shorts.verts.length;
  if (V === 0) return;

  const bVerts = bodyShell.verts;
  const bNorms = bodyShell.vNorms;
  const triA = shorts._triA;
  const triB = shorts._triB;
  const triC = shorts._triC;
  const wA = shorts._wA;
  const wB = shorts._wB;
  const wC = shorts._wC;
  const restX = shorts._restX;
  const restY = shorts._restY;
  const restZ = shorts._restZ;
  const distTop = shorts._distTop;
  const distBot = shorts._distBot;
  const lipKind = shorts._lipKind;
  const outVerts = shorts.verts;

  // Subtle walk/jump cuff inertia on loose hems (zero motion when idle!)
  const walkSwing =
    action === 'walk'
      ? Math.sin(t * 4.2 - 0.6) * (0.45 + fit * 0.85)
      : action === 'jump' || action === 'jump2' || action === 'jumpingJack'
      ? Math.sin(t * 4.2) * (0.55 + fit * 0.9)
      : 0;

  for (let i = 0; i < V; i++) {
    const a = triA[i];
    const b = triB[i];
    const c = triC[i];
    const wa = wA[i];
    const wb = wB[i];
    const wc = wC[i];

    const va = bVerts[a];
    const vb = bVerts[b];
    const vc = bVerts[c];

    const px = va.x * wa + vb.x * wb + vc.x * wc;
    const py = va.y * wa + vb.y * wb + vc.y * wc;
    const pz = va.z * wa + vb.z * wb + vc.z * wc;

    const a3 = a * 3;
    const b3 = b * 3;
    const c3 = c * 3;
    let nx = bNorms[a3] * wa + bNorms[b3] * wb + bNorms[c3] * wc;
    let ny = bNorms[a3 + 1] * wa + bNorms[b3 + 1] * wb + bNorms[c3 + 1] * wc;
    let nz = bNorms[a3 + 2] * wa + bNorms[b3 + 2] * wb + bNorms[c3 + 2] * wc;

    const rx = restX[i];
    const ry = restY[i];
    const rz = restZ[i];
    const ax = Math.abs(rx);

    // Prevent inward normal crossing inside the intergluteal cleft or inner-thigh crease
    const inBackCleft = rz < -8 && ax < 12 && ry > -116 && ry < -62;
    const inFrontGroin = rz > 4 && ax < 10 && ry > -115 && ry < -75;
    if (inBackCleft || inFrontGroin) {
      if (rx > 0.35 && nx < 0) nx *= 0.15;
      else if (rx < -0.35 && nx > 0) nx *= 0.15;
    }

    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    const dTop = distTop[i];
    const dBot = distBot[i];
    const lip = lipKind[i];

    // Base tailored fabric clearance over skin
    let thick = 1.25 + fit * 0.55;

    // 1. Structured waistband ridge along top 11 units (clean physical silhouette step)
    const waistRidge = smoothstep(12.5, 9.0, dTop) * 0.52;
    thick += waistRidge;

    // 2. Smooth fabric bridging across intergluteal cleft & front groin valley
    //    (real denim/twill shorts span across midline creases instead of vacuum-sealing!)
    const backValley =
      smoothstep(-6, -18, rz) *
      gauss(rx, 0, 8.2) *
      smoothstep(-116, -98, ry) *
      smoothstep(-58, -74, ry);
    const frontValley =
      smoothstep(4, 16, rz) *
      gauss(rx, 0, 7.2) *
      smoothstep(-115, -96, ry) *
      smoothstep(-70, -86, ry);
    thick += backValley * (2.6 + fit * 1.4) + frontValley * (1.25 + fit * 0.8);

    // 3. Natural relaxed leg cuff opening around thighs (stronger near hem edge)
    const cuffZone = smoothstep(26, 0, dBot) * smoothstep(-94, -112, ry);
    const cuffFlare = cuffZone * (1.05 + fit * 3.4);
    thick += cuffFlare;

    // Inner-lip tuck for 3D edge thickness (waistband top cap + leg cuff bottom rim)
    let dyExtra = 0;
    if (lip === 1) {
      thick = 0.18;
    } else if (lip === 2) {
      thick = Math.max(0.45, thick * 0.42);
      dyExtra = 0.75;
    }

    const swingZ = cuffZone * walkSwing * (rx >= 0 ? 1 : -1) * (lip === 0 ? 1 : 0.7);
    const propScale = bodyShell.isChildProportion ? CHILD_STATURE_SCALE : 1;
    const effThick = thick * propScale;
    const vt = outVerts[i];
    vt.x = px + nx * effThick;
    vt.y = py + ny * effThick + dyExtra * propScale;
    vt.z = pz + nz * effThick + swingZ * propScale;
  }

  // Recompute smooth vertex normals & face centers for crisp PBR & 2D shading
  const faces = shorts.faces;
  const F = faces.length;
  const vNorms = shorts.vNorms;
  const fNorms = shorts.fNorms;
  const fCenters = shorts.fCenters;
  vNorms.fill(0);

  for (let fi = 0; fi < F; fi++) {
    const fv = faces[fi].v;
    const v0 = outVerts[fv[0]];
    const v1 = outVerts[fv[1]];
    const v2 = outVerts[fv[2]];

    const ux = v1.x - v0.x;
    const uy = v1.y - v0.y;
    const uz = v1.z - v0.z;
    const wx = v2.x - v0.x;
    const wy = v2.y - v0.y;
    const wz = v2.z - v0.z;

    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const f3 = fi * 3;
    fNorms[f3] = nx;
    fNorms[f3 + 1] = ny;
    fNorms[f3 + 2] = nz;
    fCenters[f3] = (v0.x + v1.x + v2.x) / 3;
    fCenters[f3 + 1] = (v0.y + v1.y + v2.y) / 3;
    fCenters[f3 + 2] = (v0.z + v1.z + v2.z) / 3;

    // Only accumulate main outer faces into smooth vertex normals so rim caps stay crisp
    const weight = shorts.fIsRimCap[fi] ? 0.25 : 1.0;
    for (let k = 0; k < 3; k++) {
      const k3 = fv[k] * 3;
      vNorms[k3] += nx * weight;
      vNorms[k3 + 1] += ny * weight;
      vNorms[k3 + 2] += nz * weight;
    }
  }

  for (let i = 0; i < V; i++) {
    const i3 = i * 3;
    const nl = Math.hypot(vNorms[i3], vNorms[i3 + 1], vNorms[i3 + 2]) || 1;
    vNorms[i3] /= nl;
    vNorms[i3 + 1] /= nl;
    vNorms[i3 + 2] /= nl;
  }
}
