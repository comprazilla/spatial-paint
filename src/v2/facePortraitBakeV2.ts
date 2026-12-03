import type { MeshShell } from '../engine/types';
import type { FaceLandmark2D, LandmarkWarpMetrics } from './faceLandmarkWarpV2';
import {
  DEFAULT_HAIR_LANDMARKS_V2,
  getScannedHairPolygonUV,
  type HairLandmark2D,
} from './hairLandmarksV2';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Seamless Azimuthal Equidistant UV projection centered on the sculpted front face `(0, 128, -4)`.
 * - `(u = 0.5, v = 0.5)` maps directly onto the nose/mid-face center.
 * - Front hemisphere (`ang <= 90°`) occupies ~580px across a 1024px texture for crisp eyes/lips/nose.
 * - Zero `atan2` wrap seam anywhere on the face, temples, ears, crown, or neck!
 */
export function computeHeadFaceUV(rx: number, ry: number, rz: number): [number, number] {
  if (ry < 74) {
    return [0.01, 0.01];
  }

  const dx = rx / 34.0;
  const dy = (ry - 128.0) / 44.0;
  const dz = (rz + 4.0) / 38.0;
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  const ang = Math.acos(clamp(nz, -1, 1));
  const rXY = Math.hypot(nx, ny);
  const dirX = rXY > 1e-6 ? nx / rXY : 0;
  const dirY = rXY > 1e-6 ? ny / rXY : 1;

  const rUV = 0.485 * Math.pow(ang / Math.PI, 0.78);
  const u = clamp(0.5 + dirX * rUV, 0.005, 0.995);
  const v = clamp(0.5 - dirY * rUV, 0.005, 0.995);
  return [u, v];
}

export interface BakePortraitFaceOptions {
  imageUrl: string;
  shell: MeshShell;
  landmarks: FaceLandmark2D[];
  hairLandmarks?: HairLandmark2D[];
  includeScannedHair?: boolean;
  warpMetrics: LandmarkWarpMetrics;
  skinLit: [number, number, number];
  skinMid: [number, number, number];
  skinShd: [number, number, number];
  size?: number;
}

const imageLoadCache = new Map<string, Promise<HTMLImageElement>>();

function loadPortraitImage(url: string): Promise<HTMLImageElement> {
  const cached = imageLoadCache.get(url);
  if (cached) return cached;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
  imageLoadCache.set(url, p);
  return p;
}

/**
 * Signed margin helper: returns how far inside the symmetric face boundary polygon `(u, v)` sits.
 * Positive = safely inside the face skin; <= 0 = on/outside outer jawline/temple ink silhouette.
 */
function distanceToJawPerimeter(
  u: number,
  v: number,
  jawPoly: Array<{ u: number; v: number }>
): { inside: boolean; minDist: number } {
  let inside = false;
  let minDistSq = 1e9;
  const n = jawPoly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = jawPoly[i].u;
    const yi = jawPoly[i].v;
    const xj = jawPoly[j].u;
    const yj = jawPoly[j].v;

    const intersect =
      yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;

    const dx = xj - xi;
    const dy = yj - yi;
    const segLenSq = dx * dx + dy * dy || 1e-9;
    const t = clamp(((u - xi) * dx + (v - yi) * dy) / segLenSq, 0, 1);
    const px = xi + dx * t;
    const py = yi + dy * t;
    const d2 = (u - px) * (u - px) + (v - py) * (v - py);
    if (d2 < minDistSq) minDistSq = d2;
  }
  return { inside, minDist: Math.sqrt(minDistSq) };
}

/**
 * Automatically bakes any front-facing portrait image directly onto the remeshed 3D head UV layout
 * using triangle-by-triangle barycentric projection + smart hair-bangs/outline/background filtering.
 */
export async function bakePortraitFaceCanvasV2(
  opts: BakePortraitFaceOptions
): Promise<HTMLCanvasElement> {
  const S = opts.size ?? 1024;
  const img = await loadPortraitImage(opts.imageUrl);

  // 1. Center square crop matching CSS `object-cover` so `(imgU, imgV)` matches the 68 landmarks 1:1
  const srcSize = 1024;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcSize;
  srcCanvas.height = srcSize;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) {
    throw new Error('2D context unavailable for portrait UV bake');
  }
  const cropSide = Math.min(img.width, img.height);
  const cropX = (img.width - cropSide) * 0.5;
  const cropY = (img.height - cropSide) * 0.5;
  srcCtx.drawImage(img, cropX, cropY, cropSide, cropSide, 0, 0, srcSize, srcSize);
  const srcData = srcCtx.getImageData(0, 0, srcSize, srcSize).data;

  // 2. Prepare destination RGBA buffer initialized to `skinMid` RGB with alpha = 0 (zero black fringe!)
  const outCanvas = document.createElement('canvas');
  outCanvas.width = S;
  outCanvas.height = S;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return outCanvas;

  const outImg = outCtx.createImageData(S, S);
  const out = outImg.data;
  const baseR = opts.skinMid[0];
  const baseG = opts.skinMid[1];
  const baseB = opts.skinMid[2];
  for (let i = 0; i < out.length; i += 4) {
    out[i] = baseR;
    out[i + 1] = baseG;
    out[i + 2] = baseB;
    out[i + 3] = 0;
  }

  // 3. Build inner-face polygon & facial feature zones from the 68 landmarks
  const lmMap = new Map<string, FaceLandmark2D>();
  for (let i = 0; i < opts.landmarks.length; i++) {
    lmMap.set(opts.landmarks[i].id, opts.landmarks[i]);
  }
  const getLm = (id: string, du: number, dv: number) => {
    const found = lmMap.get(id);
    return found ? { u: found.u, v: found.v } : { u: du, v: dv };
  };

  // Symmetric perimeter excluding ears/outer hair strands so outer jawline ink & background are NEVER sampled
  const rightSideIds: Array<[string, number, number]> = [
    ['hairline', 0.5, 0.214],
    ['foreheadSide', 0.668, 0.228],
    ['templeHigh', 0.684, 0.312],
    ['temple', 0.695, 0.382],
    ['cheekbone', 0.703, 0.465],
    ['cheekLower', 0.684, 0.558],
    ['jawAngle', 0.652, 0.64],
    ['jawLower', 0.602, 0.702],
    ['chinSide', 0.548, 0.746],
    ['chinTip', 0.5, 0.758],
  ];
  const jawPoly: Array<{ u: number; v: number }> = [];
  for (let i = 0; i < rightSideIds.length; i++) {
    const [id, du, dv] = rightSideIds[i];
    jawPoly.push(getLm(id, du, dv));
  }
  for (let i = rightSideIds.length - 2; i >= 1; i--) {
    const [id, du, dv] = rightSideIds[i];
    const pt = getLm(id, du, dv);
    jawPoly.push({ u: 1 - pt.u, v: pt.v });
  }

  // Feature protection bounding boxes (preserve exact iris, lashes, liner, nostrils, Cupid's bow)
  const eyeIn = getLm('eyeInner', 0.554, 0.448);
  const eyeOut = getLm('eyeOuter', 0.668, 0.432);
  const eyeTop = getLm('eyeTopMid', 0.614, 0.413);
  const eyeBot = getLm('eyeBotIn', 0.586, 0.459);

  const browIn = getLm('browInner', 0.538, 0.392);
  const browPeak = getLm('browPeak', 0.634, 0.365);
  const browTail = getLm('browTail', 0.684, 0.392);

  const noseRadix = getLm('noseRadix', 0.5, 0.435);
  const subnasale = getLm('subnasale', 0.5, 0.576);
  const noseWing = getLm('noseWing', 0.544, 0.556);

  const lipCupidPeak = getLm('lipCupidPeak', 0.523, 0.617);
  const mouthCorner = getLm('mouthCorner', 0.573, 0.644);
  const lipBotMid = getLm('lipBotMid', 0.5, 0.674);

  const inRect = (
    u: number,
    v: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number
  ): boolean => u >= u0 && u <= u1 && v >= v0 && v <= v1;

  const isInsideProtectedFeature = (u: number, v: number): boolean => {
    const au = 0.5 + Math.abs(u - 0.5);
    // Eye + upper/lower lashes
    if (
      inRect(
        au,
        v,
        eyeIn.u - 0.014,
        eyeTop.v - 0.016,
        eyeOut.u + 0.014,
        eyeBot.v + 0.014
      )
    ) {
      return true;
    }
    // Nose bridge + nostrils + septum
    if (
      inRect(
        au,
        v,
        0.5,
        noseRadix.v - 0.012,
        noseWing.u + 0.014,
        subnasale.v + 0.014
      )
    ) {
      return true;
    }
    // Lips + Cupid's bow + mouth corners
    if (
      inRect(
        au,
        v,
        0.5,
        lipCupidPeak.v - 0.012,
        mouthCorner.u + 0.014,
        lipBotMid.v + 0.014
      )
    ) {
      return true;
    }
    return false;
  };

  const isInsideBrow = (u: number, v: number): boolean => {
    const au = 0.5 + Math.abs(u - 0.5);
    return inRect(
      au,
      v,
      browIn.u - 0.012,
      browPeak.v - 0.014,
      browTail.u + 0.01,
      Math.max(browIn.v, browTail.v) + 0.012
    );
  };

  const sampleBilinear = (imgU: number, imgV: number): [number, number, number] => {
    const fx = clamp(imgU, 0, 1) * (srcSize - 1);
    const fy = clamp(imgV, 0, 1) * (srcSize - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(srcSize - 1, x0 + 1);
    const y1 = Math.min(srcSize - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const i00 = (y0 * srcSize + x0) * 4;
    const i10 = (y0 * srcSize + x1) * 4;
    const i01 = (y1 * srcSize + x0) * 4;
    const i11 = (y1 * srcSize + x1) * 4;

    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;

    return [
      srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11,
      srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11,
      srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11,
    ];
  };

  const skinLit = opts.skinLit;
  const skinMid = opts.skinMid;
  const skinShd = opts.skinShd;
  const skinDist = (r: number, g: number, b: number): number => {
    const d0 = Math.hypot(r - skinLit[0], g - skinLit[1], b - skinLit[2]);
    const d1 = Math.hypot(r - skinMid[0], g - skinMid[1], b - skinMid[2]);
    const d2 = Math.hypot(r - skinShd[0], g - skinShd[1], b - skinShd[2]);
    return Math.min(d0, d1, d2);
  };

  // Automatically check if bangs cover one side of the forehead just above the eyebrow tail
  const detectBangsSide = (): 1 | -1 | 0 => {
    let scorePos = 0;
    let scoreNeg = 0;
    const u0 = (browPeak.u + browTail.u) * 0.5;
    const vBase = browPeak.v - 0.018;
    for (let k = -2; k <= 2; k++) {
      const vTest = vBase - k * 0.006;
      const [pr, pg, pb] = sampleBilinear(u0, vTest);
      const [nr, ng, nb] = sampleBilinear(1 - u0, vTest);
      scorePos += skinDist(pr, pg, pb);
      scoreNeg += skinDist(nr, ng, nb);
    }
    if (scorePos > scoreNeg + 35) return 1;
    if (scoreNeg > scorePos + 35) return -1;
    return 0;
  };
  const bangsSide = detectBangsSide();

  // 4. Precompute UV, reference-image coords, and boundary mask weights per mesh vertex
  const shell = opts.shell;
  const V = shell.verts.length;
  const vU = new Float32Array(V);
  const vV = new Float32Array(V);
  const vImgU = new Float32Array(V);
  const vImgV = new Float32Array(V);
  const vPaintW = new Float32Array(V);

  const worldScale = opts.warpMetrics.worldScale;
  const worldCenterY = opts.warpMetrics.worldCenterY;

  for (let i = 0; i < V; i++) {
    const rx = shell.restX[i];
    const ry = shell.restY[i];
    const rz = shell.restZ[i];
    if (ry < 78) continue;

    const [u, v] = computeHeadFaceUV(rx, ry, rz);
    vU[i] = u * (S - 1);
    vV[i] = v * (S - 1);

    const imgU = 0.5 + rx / worldScale;
    const imgV = 0.5 - (ry - worldCenterY) / worldScale;
    vImgU[i] = imgU;
    vImgV[i] = imgV;

    const nz = shell.vNorms[i * 3 + 2];
    const zMask = smoothstep(0.08, 0.46, nz);
    const topMask = smoothstep(153.5, 142.5, ry);
    const botMask = smoothstep(100.5, 109.5, ry);
    const sideMask = smoothstep(26.5, 18.5, Math.abs(rx));

    const { inside, minDist } = distanceToJawPerimeter(imgU, imgV, jawPoly);
    // Wide feather strictly inside the jaw silhouette so outer jawline ink & cheek contour edges blend invisibly
    const jawInnerMask = inside ? smoothstep(0.015, 0.070, minDist) : 0;

    let paintWeight = zMask * topMask * botMask * sideMask * jawInnerMask;
    vPaintW[i] = paintWeight;
  }

  // 5. Rasterize every front-facing head triangle into the 1024x1024 UV canvas
  const edgeEps = -0.004;
  const paintTri = (i0: number, i1: number, i2: number) => {
    const maxW = Math.max(vPaintW[i0], vPaintW[i1], vPaintW[i2]);
    if (maxW <= 0.004) return;
    if (
      shell.restY[i0] < 78 ||
      shell.restY[i1] < 78 ||
      shell.restY[i2] < 78
    ) {
      return;
    }

    const x0 = vU[i0];
    const y0 = vV[i0];
    const x1 = vU[i1];
    const y1 = vV[i1];
    const x2 = vU[i2];
    const y2 = vV[i2];

    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) < 1e-4) return;
    const invArea = 1 / area;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1);
    const maxX = Math.min(S - 1, Math.ceil(Math.max(x0, x1, x2)) + 1);
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1);
    const maxY = Math.min(S - 1, Math.ceil(Math.max(y0, y1, y2)) + 1);

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const w0 = ((x1 - px) * (y2 - py) - (y1 - py) * (x2 - px)) * invArea;
        const w1 = ((x2 - px) * (y0 - py) - (y2 - py) * (x0 - px)) * invArea;
        const w2 = 1 - w0 - w1;

        if (w0 < edgeEps || w1 < edgeEps || w2 < edgeEps) continue;

        let alpha = clamp(w0 * vPaintW[i0] + w1 * vPaintW[i1] + w2 * vPaintW[i2], 0, 1);
        if (alpha <= 0.008) continue;

        const imgU = w0 * vImgU[i0] + w1 * vImgU[i1] + w2 * vImgU[i2];
        const imgV = w0 * vImgV[i0] + w1 * vImgV[i1] + w2 * vImgV[i2];

        let [r, g, b] = sampleBilinear(imgU, imgV);
        const feat = isInsideProtectedFeature(imgU, imgV);
        const brow = isInsideBrow(imgU, imgV);

        if (!feat) {
          const dOrig = skinDist(r, g, b);
          const luma = r * 0.299 + g * 0.587 + b * 0.114;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 12 ? (maxC - minC) / maxC : 0;

          if (brow) {
            // If bangs sweep across this side's eyebrow tail/arch, mirror cleanly from the uncovered brow side
            if (
              (bangsSide === 1 && imgU > browPeak.u - 0.038) ||
              (bangsSide === -1 && imgU < 1 - (browPeak.u - 0.038)) ||
              (dOrig > 32 && luma > 150 && sat < 0.12)
            ) {
              const [mr, mg, mb] = sampleBilinear(1 - imgU, imgV);
              r = mr;
              g = mg;
              b = mb;
            }
          } else {
            // Forehead & bangs-side upper temple above brow/eye gap: mirror uncovered skin smoothly
            // so anti-aliased bangs borders and tip shadows NEVER leave a diagonal streak
            const inForeheadAboveBrow = imgV < browPeak.v - 0.002;
            const inBangsTemple =
              imgV < eyeTop.v - 0.012 &&
              ((bangsSide === 1 && imgU > browPeak.u - 0.038) ||
                (bangsSide === -1 && imgU < 1 - (browPeak.u - 0.038)));
            if (bangsSide !== 0 && (inForeheadAboveBrow || inBangsTemple)) {
              const mirrorW =
                bangsSide === 1
                  ? smoothstep(0.498, 0.514, imgU)
                  : smoothstep(0.502, 0.486, imgU);
              if (mirrorW > 0.001) {
                const [mr, mg, mb] = sampleBilinear(1 - imgU, imgV);
                r = r + (mr - r) * mirrorW;
                g = g + (mg - g) * mirrorW;
                b = b + (mb - b) * mirrorW;
              }
            } else {
              // Temples, cheeks, chin: automatically filter out hair locks / dark contour / slate background
              const dThresh = 24;
              const satThresh = 0.095;
              const looksLikeHairOrInk = dOrig > dThresh || sat < satThresh || luma < 118;
              if (looksLikeHairOrInk) {
                const [mr, mg, mb] = sampleBilinear(1 - imgU, imgV);
                const dMir = skinDist(mr, mg, mb);
                const mMax = Math.max(mr, mg, mb);
                const mMin = Math.min(mr, mg, mb);
                const mSat = mMax > 12 ? (mMax - mMin) / mMax : 0;
                const mLuma = mr * 0.299 + mg * 0.587 + mb * 0.114;

                if (dMir + 4 < dOrig && dMir < 30 && mSat >= 0.08 && mLuma >= 118) {
                  r = mr;
                  g = mg;
                  b = mb;
                } else {
                  const hairFade = 1 - smoothstep(dThresh - 5, dThresh + 12, dOrig);
                  alpha *= hairFade;
                  if (alpha <= 0.008) continue;
                }
              }
            }
          }
        }

        const dstIdx = (py * S + px) * 4;
        out[dstIdx] = clamp(Math.round(r), 0, 255);
        out[dstIdx + 1] = clamp(Math.round(g), 0, 255);
        out[dstIdx + 2] = clamp(Math.round(b), 0, 255);
        out[dstIdx + 3] = Math.max(out[dstIdx + 3], clamp(Math.round(alpha * 255), 0, 255));
      }
    }
  };

  for (let fi = 0; fi < shell.faces.length; fi++) {
    const fv = shell.faces[fi].v;
    if (fv.length < 3) continue;
    paintTri(fv[0], fv[1], fv[2]);
    if (fv.length === 4) {
      paintTri(fv[0], fv[2], fv[3]);
    }
  }

  // 6. 2-pass RGB bleed outward into zero-alpha texels to guarantee zero bilinear dark halos at boundaries
  const tmp = new Uint8ClampedArray(out);
  for (let pass = 0; pass < 2; pass++) {
    const srcArr = pass === 0 ? out : tmp;
    const dstArr = pass === 0 ? tmp : out;
    if (pass === 1) dstArr.set(srcArr);
    for (let y = 1; y < S - 1; y++) {
      for (let x = 1; x < S - 1; x++) {
        const idx = (y * S + x) * 4;
        if (srcArr[idx + 3] > 16) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nIdx = ((y + dy) * S + (x + dx)) * 4;
            if (srcArr[nIdx + 3] > 24) {
              sr += srcArr[nIdx];
              sg += srcArr[nIdx + 1];
              sb += srcArr[nIdx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          dstArr[idx] = Math.round(sr / cnt);
          dstArr[idx + 1] = Math.round(sg / cnt);
          dstArr[idx + 2] = Math.round(sb / cnt);
        }
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export interface BakeScannedHairOptions {
  imageUrl: string;
  landmarks?: FaceLandmark2D[];
  hairLandmarks?: HairLandmark2D[];
  skinLit?: [number, number, number];
  skinMid?: [number, number, number];
  skinShd?: [number, number, number];
  size?: number;
}

export interface ScannedHairPaletteV2 {
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  spec: [number, number, number];
  ink: [number, number, number];
}

export interface ScannedHairLayersResultV2 {
  backCanvas: HTMLCanvasElement;
  frontCanvas: HTMLCanvasElement;
  sampledPalette: ScannedHairPaletteV2;
  hairLandmarks: HairLandmark2D[];
}

/**
 * Extracts clean Back (behind ears/jaw/neck, with continuous under-hair backing so orbiting
 * never exposes a cutout gap) and Front (crown + diagonal bangs over the 3D forehead)
 * painted hair layers directly from the reference portrait, plus the exact sampled hair palette.
 */
export async function bakeScannedHairLayersV2(
  opts: BakeScannedHairOptions
): Promise<ScannedHairLayersResultV2> {
  const S = opts.size ?? 768;
  const img = await loadPortraitImage(opts.imageUrl);

  const defaultPalette: ScannedHairPaletteV2 = {
    lit: [246, 248, 252],
    mid: [204, 210, 220],
    shd: [142, 149, 162],
    deep: [82, 88, 102],
    spec: [255, 255, 255],
    ink: [28, 32, 42],
  };

  const hairLms =
    opts.hairLandmarks && opts.hairLandmarks.length > 0
      ? opts.hairLandmarks
      : DEFAULT_HAIR_LANDMARKS_V2;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = S;
  srcCanvas.height = S;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });

  const backCanvas = document.createElement('canvas');
  backCanvas.width = S;
  backCanvas.height = S;
  const backCtx = backCanvas.getContext('2d');

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = S;
  frontCanvas.height = S;
  const frontCtx = frontCanvas.getContext('2d');

  if (!srcCtx || !backCtx || !frontCtx) {
    return { backCanvas, frontCanvas, sampledPalette: defaultPalette, hairLandmarks: hairLms };
  }

  const cropSide = Math.min(img.width, img.height);
  const cropX = (img.width - cropSide) * 0.5;
  const cropY = (img.height - cropSide) * 0.5;
  srcCtx.drawImage(img, cropX, cropY, cropSide, cropSide, 0, 0, S, S);
  const srcImg = srcCtx.getImageData(0, 0, S, S);
  const src = srcImg.data;

  // Sample background color from top-left corner
  const bgSampleIdx = (4 * S + 4) * 4;
  const bgR = src[bgSampleIdx];
  const bgG = src[bgSampleIdx + 1];
  const bgB = src[bgSampleIdx + 2];

  const outerPoly = getScannedHairPolygonUV(hairLms);
  if (outerPoly.length < 3) {
    return { backCanvas, frontCanvas, sampledPalette: defaultPalette, hairLandmarks: hairLms };
  }

  const hMap = new Map<string, HairLandmark2D>();
  for (let i = 0; i < hairLms.length; i++) hMap.set(hairLms[i].id, hairLms[i]);
  const getH = (id: string, du: number, dv: number) => {
    const lm = hMap.get(id);
    return lm ? { u: lm.u, v: lm.v } : { u: du, v: dv };
  };

  const fMap = new Map<string, FaceLandmark2D>();
  if (opts.landmarks) {
    for (let i = 0; i < opts.landmarks.length; i++) fMap.set(opts.landmarks[i].id, opts.landmarks[i]);
  }
  const getF = (id: string, du: number, dv: number) => {
    const lm = fMap.get(id);
    return lm ? { u: lm.u, v: lm.v } : { u: du, v: dv };
  };

  // Upper bangs arch separating front hair (above) from face/eyes/brows (below)
  const bangsArchPts = [
    getH('hairSideLockCheekLeft', 0.278, 0.398),
    getH('hairBangsTipLeft', 0.342, 0.258),
    getH('hairForeheadRoot', 0.452, 0.212),
    getH('hairBangsArchMid', 0.515, 0.268),
    getH('hairBangsTipCenter', 0.585, 0.338),
    getH('hairBangsTipRight', 0.668, 0.395),
    getH('hairSideLockCheekRight', 0.728, 0.415),
  ];

  // Inner face + ears + neck exclusion polygon (strictly inside cheeks/ears so hair strands stay intact)
  const earTopR = getF('earTop', 0.718, 0.422);
  const earOutR = getF('earMid', 0.742, 0.484);
  const earLobeR = getF('earLobe', 0.712, 0.562);
  const jawAngR = getF('jawAngle', 0.652, 0.640);
  const neckMidR = getF('neckUpper', 0.620, 0.755);

  const faceInnerPoly: Array<{ u: number; v: number }> = [
    ...bangsArchPts,
    { u: Math.max(bangsArchPts[bangsArchPts.length - 1].u, earTopR.u) + 0.002, v: earTopR.v },
    { u: earOutR.u + 0.002, v: earOutR.v },
    { u: earLobeR.u + 0.002, v: earLobeR.v },
    { u: jawAngR.u, v: jawAngR.v },
    { u: neckMidR.u + 0.002, v: neckMidR.v },
    { u: neckMidR.u + 0.015, v: 0.92 },
    { u: 1 - (neckMidR.u + 0.015), v: 0.92 },
    { u: 1 - (neckMidR.u + 0.002), v: neckMidR.v },
    { u: 1 - jawAngR.u, v: jawAngR.v },
    { u: 1 - (earLobeR.u + 0.002), v: earLobeR.v },
    { u: 1 - (earOutR.u + 0.002), v: earOutR.v },
    { u: Math.min(bangsArchPts[0].u, 1 - earTopR.u) - 0.002, v: earTopR.v },
  ];

  const evalBangsSplitV = (u: number): number => {
    if (u <= bangsArchPts[0].u) return bangsArchPts[0].v;
    const last = bangsArchPts[bangsArchPts.length - 1];
    if (u >= last.u) return last.v;
    for (let i = 0; i < bangsArchPts.length - 1; i++) {
      const a = bangsArchPts[i];
      const b = bangsArchPts[i + 1];
      if (u >= a.u && u <= b.u) {
        const t = (u - a.u) / (b.u - a.u || 1e-6);
        return a.v + (b.v - a.v) * t;
      }
    }
    return 0.36;
  };

  const skinLit = opts.skinLit ?? [246, 221, 207];
  const skinMid = opts.skinMid ?? [232, 198, 182];
  const skinShd = opts.skinShd ?? [188, 144, 130];
  const skinDist = (r: number, g: number, b: number): number => {
    const d0 = Math.hypot(r - skinLit[0], g - skinLit[1], b - skinLit[2]);
    const d1 = Math.hypot(r - skinMid[0], g - skinMid[1], b - skinMid[2]);
    const d2 = Math.hypot(r - skinShd[0], g - skinShd[1], b - skinShd[2]);
    return Math.min(d0, d1, d2);
  };

  // Pass 1: Sample actual hair color distribution from real portrait hair pixels (stride 3)
  const hairSamples: Array<{ luma: number; r: number; g: number; b: number }> = [];
  const inkSamples: Array<{ luma: number; r: number; g: number; b: number }> = [];
  for (let py = 0; py < S; py += 3) {
    const v = (py + 0.5) / S;
    for (let px = 0; px < S; px += 3) {
      const u = (px + 0.5) / S;
      const outRes = distanceToJawPerimeter(u, v, outerPoly);
      if (!outRes.inside || outRes.minDist < 0.012) continue;
      const inFace = distanceToJawPerimeter(u, v, faceInnerPoly);
      if (inFace.inside) continue;

      const idx = (py * S + px) * 4;
      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];
      const bgDist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (bgDist < 28) continue;
      const dSkin = skinDist(r, g, b);
      if (r - b > 14 && dSkin < 40) continue;

      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      if (luma < 56) {
        inkSamples.push({ luma, r, g, b });
      } else {
        hairSamples.push({ luma, r, g, b });
      }
    }
  }

  let sampledPalette: ScannedHairPaletteV2 = defaultPalette;
  if (hairSamples.length >= 24) {
    hairSamples.sort((a, b) => a.luma - b.luma);
    const pickBand = (pLo: number, pHi: number): [number, number, number] => {
      const i0 = Math.max(0, Math.floor(hairSamples.length * pLo));
      const i1 = Math.min(hairSamples.length - 1, Math.max(i0, Math.floor(hairSamples.length * pHi)));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      const cnt = i1 - i0 + 1;
      for (let i = i0; i <= i1; i++) {
        sr += hairSamples[i].r;
        sg += hairSamples[i].g;
        sb += hairSamples[i].b;
      }
      return [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)];
    };

    let inkCol: [number, number, number] = defaultPalette.ink;
    if (inkSamples.length >= 4) {
      inkSamples.sort((a, b) => a.luma - b.luma);
      const midInk = inkSamples[Math.floor(inkSamples.length * 0.35)];
      inkCol = [midInk.r, midInk.g, midInk.b];
    }

    sampledPalette = {
      deep: pickBand(0.06, 0.16),
      shd: pickBand(0.24, 0.38),
      mid: pickBand(0.52, 0.68),
      lit: pickBand(0.84, 0.94),
      spec: pickBand(0.95, 0.995),
      ink: inkCol,
    };
  }

  // Lower hem Y level for continuous behind-neck hair backing
  const neckInnerR = getH('hairNeckInnerRight', 0.665, 0.736);
  const neckInnerL = getH('hairNeckInnerLeft', 0.336, 0.736);
  const napeHemV = Math.min(neckInnerR.v, neckInnerL.v) - 0.012;

  const backImg = backCtx.createImageData(S, S);
  const frontImg = frontCtx.createImageData(S, S);
  const back = backImg.data;
  const front = frontImg.data;

  for (let py = 0; py < S; py++) {
    const v = (py + 0.5) / S;
    for (let px = 0; px < S; px++) {
      const u = (px + 0.5) / S;
      const outRes = distanceToJawPerimeter(u, v, outerPoly);
      if (!outRes.inside && outRes.minDist > 0.018) continue;

      const idx = (py * S + px) * 4;
      const r = src[idx];
      const g = src[idx + 1];
      const b = src[idx + 2];

      // 1. Softly clip outer polygon (allow small curved overhang while removing dark slate background)
      let outerAlpha = outRes.inside ? 1.0 : 1.0 - smoothstep(0.008, 0.018, outRes.minDist);
      if (outerAlpha <= 0.01) continue;

      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      const bgDist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (!outRes.inside || outRes.minDist < 0.028) {
        // Key out studio slate background while keeping crisp dark hair ink outlines (luma < 44) intact!
        const isSlateBg = bgDist < 30 && b - r >= 3 && luma > 42;
        if (isSlateBg) {
          outerAlpha *= smoothstep(14, 30, bgDist);
        }
      }
      if (outerAlpha <= 0.01) continue;

      const inFace = distanceToJawPerimeter(u, v, faceInnerPoly);
      const splitV = evalBangsSplitV(u);

      // 2. BACK LAYER: keep exact real bob pixels outside faceInnerPoly AND paint smooth deep
      //    under-hair backing behind the ears/jaw/neck (inside faceInnerPoly, above napeHemV)
      //    so turning the 3D head NEVER reveals a cutout gap around the jaw, ears, or neck!
      const isBackWeight = smoothstep(0.10, 0.24, v);
      if (isBackWeight > 0.01) {
        if (!inFace.inside) {
          // Real hair pixels (side curtains + lower bob tips)
          let bAlpha = outerAlpha * isBackWeight;
          const warmth = r - b;
          const dSkin = skinDist(r, g, b);
          if (v > splitV - 0.04 && v < splitV + 0.025 && warmth > 12 && dSkin < 46 && luma > 105) {
            bAlpha *= smoothstep(24, 46, dSkin) * smoothstep(20, 10, warmth);
          }
          const aBack = Math.round(clamp(bAlpha, 0, 1) * 255);
          if (aBack > 2) {
            back[idx] = r;
            back[idx + 1] = g;
            back[idx + 2] = b;
            back[idx + 3] = aBack;
          }
        } else if (v < napeHemV + 0.015) {
          // Hidden behind 3D face/ears/upper-neck: deep shaded inner bob shadow backing
          const hemFade = 1.0 - smoothstep(napeHemV - 0.032, napeHemV + 0.012, v);
          const edgeBlend = smoothstep(0.0, 0.014, inFace.minDist);
          const shadeT = smoothstep(0.24, napeHemV, v);
          const backR = Math.round(
            sampledPalette.shd[0] + (sampledPalette.deep[0] - sampledPalette.shd[0]) * (0.45 + 0.55 * shadeT)
          );
          const backG = Math.round(
            sampledPalette.shd[1] + (sampledPalette.deep[1] - sampledPalette.shd[1]) * (0.45 + 0.55 * shadeT)
          );
          const backB = Math.round(
            sampledPalette.shd[2] + (sampledPalette.deep[2] - sampledPalette.shd[2]) * (0.45 + 0.55 * shadeT)
          );
          const aBack = Math.round(clamp(outerAlpha * isBackWeight * hemFade * (0.85 + 0.15 * edgeBlend), 0, 1) * 255);
          if (aBack > 2) {
            back[idx] = Math.round(r + (backR - r) * edgeBlend);
            back[idx + 1] = Math.round(g + (backG - g) * edgeBlend);
            back[idx + 2] = Math.round(b + (backB - b) * edgeBlend);
            back[idx + 3] = aBack;
          }
        }
      }

      // 3. FRONT LAYER: strictly crown + diagonal bangs + upper temple locks (above bangsArchPts),
      //    punching out the interior face/brows/eyes/ears/neck cleanly so the 3D face shines through!
      let fAlpha = outerAlpha;
      if (inFace.inside) {
        if (inFace.minDist > 0.004) continue;
        fAlpha *= 1.0 - smoothstep(0.0, 0.004, inFace.minDist);
      }

      const warmth = r - b;
      const dSkin = skinDist(r, g, b);
      if (v > splitV - 0.05 && v < splitV + 0.025) {
        if (warmth > 12 && dSkin < 48 && luma > 105) {
          const keepStrand = smoothstep(24, 46, dSkin) * smoothstep(20, 10, warmth);
          fAlpha *= keepStrand;
        }
      }

      const isFrontWeight = smoothstep(splitV + 0.022, splitV - 0.014, v);
      const aFront = Math.round(clamp(fAlpha * isFrontWeight, 0, 1) * 255);
      if (aFront > 2) {
        front[idx] = r;
        front[idx + 1] = g;
        front[idx + 2] = b;
        front[idx + 3] = aFront;
      }
    }
  }

  backCtx.putImageData(backImg, 0, 0);
  frontCtx.putImageData(frontImg, 0, 0);
  return { backCanvas, frontCanvas, sampledPalette, hairLandmarks: hairLms };
}

/**
 * Legacy helper returning the front bangs/crown cutout canvas.
 */
export async function bakeScannedHairFrontTexture(
  opts: BakeScannedHairOptions
): Promise<HTMLCanvasElement> {
  const { frontCanvas } = await bakeScannedHairLayersV2(opts);
  return frontCanvas;
}

