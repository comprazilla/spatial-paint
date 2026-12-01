import { clamp, lerp, smoothstep } from './deform';
import type { FacePoly, HairLayerState, MeshShell, Vertex3D } from './types';

export interface ScalpShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** Feathered root-to-scalp coverage alpha (0 = feathered skin melt at hairline, 1 = full scalp) */
  vAlpha: Float32Array;
  /** Subtle crown-to-hairline tonal weight (0 = deep root edge, 1 = mid/crown) */
  vTone: Float32Array;
  /** Projected 2D screen coordinates for StudioRenderer2D */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  topologyVersion: number;

  // Barycentric binding to parent bodyShell (zero raycasting, follows head morphs & actions!)
  _parentShell: MeshShell | null;
  _triA: Int32Array;
  _triB: Int32Array;
  _triC: Int32Array;
  _wA: Float32Array;
  _wB: Float32Array;
  _wC: Float32Array;
  _restX: Float32Array;
  _restY: Float32Array;
  _restZ: Float32Array;
}

interface ClipScalpVert {
  a: number;
  b: number;
  c: number;
  wa: number;
  wb: number;
  wc: number;
  rx: number;
  ry: number;
  rz: number;
}

/**
 * Anatomical hairline polar angle (from crown +Y axis) as a function of azimuth |theta|.
 * Shared 1:1 between the conformal 3D Scalp Cap and the 2D painted hair roots.
 */
export function evalHairlineMaxPolar(absT: number): number {
  const frontMask = smoothstep(0.98, 0.18, absT);
  const widowDip = Math.exp(-Math.pow(absT / 0.30, 2)) * 0.005;
  const cornerArch = Math.exp(-Math.pow((absT - 0.62) / 0.28, 2)) * 0.014;
  const sideburnDip = Math.exp(-Math.pow((absT - 1.16) / 0.19, 2));
  const earArch = Math.exp(-Math.pow((absT - 1.54) / 0.25, 2));
  const backMask = smoothstep(1.68, 2.75, absT);

  return (
    Math.PI *
    (0.362 * frontMask +
      widowDip -
      cornerArch +
      0.514 * (1 - frontMask) +
      0.062 * sideburnDip -
      0.052 * earArch +
      0.214 * backMask)
  );
}

/**
 * Signed distance inside the anatomical hairline (in rest-space units, matching evalRefSkullPoint).
 * > 0 = inside scalp cap; 0 = exact hairline edge; < 0 = forehead / face / ear / lower neck.
 * Leaves the forehead clean, shapes delicate temples & sideburns, arches cleanly OVER/BEHIND
 * both ears so ears remain 100% uncovered, and tapers cleanly down to the nape (y ~ 114).
 */
export function evalScalpHairlineSignedDist(rx: number, ry: number, rz: number): number {
  const skullY = 143.6;
  const skullZ = -5.8;
  const dx = rx;
  const dy = ry - skullY;
  const dz = rz - skullZ;

  const radXZ = Math.hypot(dx, dz);
  const polar = Math.atan2(radXZ, dy);
  const theta = Math.atan2(dx, dz);
  const absT = Math.abs(theta);

  const maxPolar = evalHairlineMaxPolar(absT);

  // Convert angular margin into approximate millimeter-like head units (~33u radius)
  let signed = (maxPolar - polar) * 33.0;

  // Hard anatomical ear pocket guard: never cover protruding outer ear lobe/helix!
  const ax = Math.abs(rx);
  if (ax > 21.5 && ry < 142.5 && rz > -16.0 && rz < 6.5) {
    const earPush =
      smoothstep(21.5, 26.5, ax) *
      smoothstep(142.5, 134.0, ry) *
      smoothstep(-16.0, -9.0, rz) *
      smoothstep(6.5, 0.0, rz);
    signed -= earPush * 7.8;
  }

  // Keep lower neck clean below nape (y < 112)
  if (ry < 116.5) {
    signed -= smoothstep(116.5, 108.0, ry) * 8.0;
  }

  return signed;
}

function clipPolyAgainstHairline(
  poly: ClipScalpVert[],
  margin: number
): ClipScalpVert[] {
  const n = poly.length;
  if (n < 3) return [];
  const out: ClipScalpVert[] = [];
  const vals = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    vals[i] = evalScalpHairlineSignedDist(p.rx, p.ry, p.rz) - margin;
  }

  const EPS = 1e-5;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = poly[i];
    const p1 = poly[j];
    const f0 = vals[i];
    const f1 = vals[j];
    const in0 = f0 >= -EPS;
    const in1 = f1 >= -EPS;

    if (in0) out.push(p0);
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
      });
    }
  }
  return out;
}

export function createScalpShell(): ScalpShell {
  return {
    verts: [],
    faces: [],
    vNorms: new Float32Array(0),
    fNorms: new Float32Array(0),
    fCenters: new Float32Array(0),
    vAlpha: new Float32Array(0),
    vTone: new Float32Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    topologyVersion: 0,
    _parentShell: null,
    _triA: new Int32Array(0),
    _triB: new Int32Array(0),
    _triC: new Int32Array(0),
    _wA: new Float32Array(0),
    _wB: new Float32Array(0),
    _wC: new Float32Array(0),
    _restX: new Float32Array(0),
    _restY: new Float32Array(0),
    _restZ: new Float32Array(0),
  };
}

function buildScalpGeometryFromBody(scalp: ScalpShell, bodyShell: MeshShell) {
  const restX = bodyShell.restX;
  const restY = bodyShell.restY;
  const restZ = bodyShell.restZ;

  const verts: Vertex3D[] = [];
  const faces: FacePoly[] = [];
  const triA: number[] = [];
  const triB: number[] = [];
  const triC: number[] = [];
  const wA: number[] = [];
  const wB: number[] = [];
  const wC: number[] = [];
  const rX: number[] = [];
  const rY: number[] = [];
  const rZ: number[] = [];
  const alphas: number[] = [];
  const tones: number[] = [];

  // Deduplicate vertices shared across clipped polygons inside the same parent triangle or seam
  const vertKeyMap = new Map<string, number>();
  const addClipVert = (v: ClipScalpVert): number => {
    const qx = Math.round(v.rx * 200);
    const qy = Math.round(v.ry * 200);
    const qz = Math.round(v.rz * 200);
    const key = `${qx},${qy},${qz}`;
    const existing = vertKeyMap.get(key);
    if (existing !== undefined) return existing;

    const idx = verts.length;
    vertKeyMap.set(key, idx);
    verts.push({ x: v.rx, y: v.ry, z: v.rz, sym: Math.abs(v.rx) < 0.05 });
    triA.push(v.a);
    triB.push(v.b);
    triC.push(v.c);
    wA.push(v.wa);
    wB.push(v.wb);
    wC.push(v.wc);
    rX.push(v.rx);
    rY.push(v.ry);
    rZ.push(v.rz);

    const sd = evalScalpHairlineSignedDist(v.rx, v.ry, v.rz);
    // Smooth feathered edge across ~2.7u along forehead/temples/nape so it melts cleanly into skin
    const feather = smoothstep(-1.6, 1.1, sd);
    alphas.push(feather);
    // Deep root near hairline -> slightly lighter mid/crown for sculpted depth
    const crownDepth = smoothstep(0.0, 14.0, sd);
    tones.push(crownDepth);
    return idx;
  };

  // Clip cranial head polygons tightly along hairlineSignedDist >= -1.6
  const CLIP_MARGIN = -1.6;
  for (let fi = 0; fi < bodyShell.faces.length; fi++) {
    const fv = bodyShell.faces[fi].v;
    if (fv.length < 3) continue;

    // Fast reject polygons completely below neck/head
    let maxY = -1e9;
    for (let k = 0; k < fv.length; k++) {
      const y = restY[fv[k]];
      if (y > maxY) maxY = y;
    }
    if (maxY < 106) continue;

    const i0 = fv[0];
    for (let k = 1; k < fv.length - 1; k++) {
      const i1 = fv[k];
      const i2 = fv[k + 1];

      const s0 = evalScalpHairlineSignedDist(restX[i0], restY[i0], restZ[i0]);
      const s1 = evalScalpHairlineSignedDist(restX[i1], restY[i1], restZ[i1]);
      const s2 = evalScalpHairlineSignedDist(restX[i2], restY[i2], restZ[i2]);
      if (s0 < CLIP_MARGIN && s1 < CLIP_MARGIN && s2 < CLIP_MARGIN) continue;

      const basePoly: ClipScalpVert[] = [
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 1,
          wb: 0,
          wc: 0,
          rx: restX[i0],
          ry: restY[i0],
          rz: restZ[i0],
        },
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 0,
          wb: 1,
          wc: 0,
          rx: restX[i1],
          ry: restY[i1],
          rz: restZ[i1],
        },
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 0,
          wb: 0,
          wc: 1,
          rx: restX[i2],
          ry: restY[i2],
          rz: restZ[i2],
        },
      ];

      const clipped = clipPolyAgainstHairline(basePoly, CLIP_MARGIN);
      if (clipped.length < 3) continue;

      const cIdx0 = addClipVert(clipped[0]);
      for (let m = 1; m < clipped.length - 1; m++) {
        const cIdx1 = addClipVert(clipped[m]);
        const cIdx2 = addClipVert(clipped[m + 1]);
        if (cIdx0 !== cIdx1 && cIdx1 !== cIdx2 && cIdx2 !== cIdx0) {
          faces.push({ v: [cIdx0, cIdx1, cIdx2], block: 'scalp' });
        }
      }
    }
  }

  const V = verts.length;
  const F = faces.length;
  scalp.verts = verts;
  scalp.faces = faces;
  scalp.vNorms = new Float32Array(V * 3);
  scalp.fNorms = new Float32Array(F * 3);
  scalp.fCenters = new Float32Array(F * 3);
  scalp.vAlpha = new Float32Array(alphas);
  scalp.vTone = new Float32Array(tones);
  scalp.px = new Float32Array(V);
  scalp.py = new Float32Array(V);
  scalp.pz = new Float32Array(V);

  scalp._parentShell = bodyShell;
  scalp._triA = new Int32Array(triA);
  scalp._triB = new Int32Array(triB);
  scalp._triC = new Int32Array(triC);
  scalp._wA = new Float32Array(wA);
  scalp._wB = new Float32Array(wB);
  scalp._wC = new Float32Array(wC);
  scalp._restX = new Float32Array(rX);
  scalp._restY = new Float32Array(rY);
  scalp._restZ = new Float32Array(rZ);
  scalp.topologyVersion++;
}

/**
 * Updates the conformal 3D Scalp Cap ("pele de peruca colada na cabeça") directly
 * from the deformed head triangles via barycentric coordinates, hugging the skull
 * at +0.06..+0.28u along live vertex normals with zero holes or floating distance.
 */
export function updateScalpPose(
  scalp: ScalpShell,
  bodyShell: MeshShell,
  hairState?: HairLayerState
): void {
  if (hairState && !hairState.enabled) return;

  if (scalp._parentShell !== bodyShell) {
    buildScalpGeometryFromBody(scalp, bodyShell);
  }

  const V = scalp.verts.length;
  if (V === 0) return;

  const bVerts = bodyShell.verts;
  const bNorms = bodyShell.vNorms;
  const triA = scalp._triA;
  const triB = scalp._triB;
  const triC = scalp._triC;
  const wA = scalp._wA;
  const wB = scalp._wB;
  const wC = scalp._wC;
  const vAlpha = scalp.vAlpha;
  const vNorms = scalp.vNorms;

  // Hugging skin-tight cap offset: practically glued at the feathered edge (+0.08u),
  // comfortably hugging the skull dome inside (+0.26u) so zero clipping or floating!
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

    let nx = bNorms[a * 3] * wa + bNorms[b * 3] * wb + bNorms[c * 3] * wc;
    let ny = bNorms[a * 3 + 1] * wa + bNorms[b * 3 + 1] * wb + bNorms[c * 3 + 1] * wc;
    let nz = bNorms[a * 3 + 2] * wa + bNorms[b * 3 + 2] * wb + bNorms[c * 3 + 2] * wc;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const hug = lerp(0.12, 0.36, vAlpha[i]);
    const sv = scalp.verts[i];
    sv.x = va.x * wa + vb.x * wb + vc.x * wc + nx * hug;
    sv.y = va.y * wa + vb.y * wb + vc.y * wc + ny * hug;
    sv.z = va.z * wa + vb.z * wb + vc.z * wc + nz * hug;

    const i3 = i * 3;
    vNorms[i3] = nx;
    vNorms[i3 + 1] = ny;
    vNorms[i3 + 2] = nz;
  }

  const faces = scalp.faces;
  const fNorms = scalp.fNorms;
  const fCenters = scalp.fCenters;
  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    const v0 = scalp.verts[fv[0]];
    const v1 = scalp.verts[fv[1]];
    const v2 = scalp.verts[fv[2]];

    const f3 = fi * 3;
    fCenters[f3] = (v0.x + v1.x + v2.x) / 3;
    fCenters[f3 + 1] = (v0.y + v1.y + v2.y) / 3;
    fCenters[f3 + 2] = (v0.z + v1.z + v2.z) / 3;

    const ex = v1.x - v0.x;
    const ey = v1.y - v0.y;
    const ez = v1.z - v0.z;
    const fx = v2.x - v0.x;
    const fy = v2.y - v0.y;
    const fz = v2.z - v0.z;
    let fnx = ey * fz - ez * fy;
    let fny = ez * fx - ex * fz;
    let fnz = ex * fy - ey * fx;
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    fNorms[f3] = fnx / fl;
    fNorms[f3 + 1] = fny / fl;
    fNorms[f3 + 2] = fnz / fl;
  }
}
