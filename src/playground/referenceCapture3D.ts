import type {
  CapturedContourLoop,
  CapturedFingerLandmark,
  CapturedImageLandmarks,
  CapturedViewGrid,
  CharacterDNA,
  ReferenceCaptureResult,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function sampleInfernoRgb(t: number): [number, number, number] {
  const v = clamp(t, 0, 1);
  const stops: Array<[number, number, number]> = [
    [10, 7, 26],
    [76, 15, 110],
    [156, 40, 102],
    [221, 81, 58],
    [251, 154, 16],
    [252, 250, 164],
  ];
  const f = v * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const frac = f - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

function computeChamferEDT(w: number, h: number, isBg: Uint8Array): { distToBg: Float32Array; maxDist: number } {
  const distToBg = new Float32Array(w * h);
  const INF = 1e6;
  for (let i = 0; i < w * h; i++) {
    distToBg[i] = isBg[i] ? 0 : INF;
  }
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      if (isBg[idx]) continue;
      distToBg[idx] = Math.min(
        distToBg[idx],
        distToBg[idx - 1] + 1,
        distToBg[idx - w] + 1,
        distToBg[idx - w - 1] + 1.414,
        distToBg[idx - w + 1] + 1.414
      );
    }
  }
  let maxDist = 1;
  for (let y = h - 2; y >= 1; y--) {
    const row = y * w;
    for (let x = w - 2; x >= 1; x--) {
      const idx = row + x;
      if (isBg[idx]) continue;
      const d = Math.min(
        distToBg[idx],
        distToBg[idx + 1] + 1,
        distToBg[idx + w] + 1,
        distToBg[idx + w + 1] + 1.414,
        distToBg[idx + w - 1] + 1.414
      );
      distToBg[idx] = d;
      if (d > maxDist) maxDist = d;
    }
  }
  return { distToBg, maxDist };
}

export function buildViewGridFromRgba(
  w: number,
  h: number,
  rgba: Uint8ClampedArray,
  detectInteriorHoles = false,
  sourceImg?: HTMLImageElement
): {
  grid: CapturedViewGrid;
  bgR: number;
  bgG: number;
  bgB: number;
  maxDist: number;
} {
  // Sample median background border color
  const samplesR: number[] = [];
  const samplesG: number[] = [];
  const samplesB: number[] = [];
  for (let x = 2; x < w - 2; x += Math.max(1, Math.floor(w / 16))) {
    for (const y of [2, h - 3]) {
      const i4 = (y * w + x) * 4;
      if (rgba[i4 + 3] > 20) {
        samplesR.push(rgba[i4]);
        samplesG.push(rgba[i4 + 1]);
        samplesB.push(rgba[i4 + 2]);
      }
    }
  }
  samplesR.sort((a, b) => a - b);
  samplesG.sort((a, b) => a - b);
  samplesB.sort((a, b) => a - b);
  const mid = Math.floor(samplesR.length * 0.5);
  const bgR = samplesR.length ? samplesR[mid] : 240;
  const bgG = samplesG.length ? samplesG[mid] : 236;
  const bgB = samplesB.length ? samplesB[mid] : 230;

  const isBg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const colorDistBg = (pxIdx: number): number => {
    const i4 = pxIdx * 4;
    if (rgba[i4 + 3] < 40) return 0;
    return Math.hypot(rgba[i4] - bgR, rgba[i4 + 1] - bgG, rgba[i4 + 2] - bgB);
  };

  const trySeed = (x: number, y: number) => {
    const idx = y * w + x;
    if (isBg[idx]) return;
    if (colorDistBg(idx) < 34) {
      isBg[idx] = 1;
      queue[qTail++] = idx;
    }
  };
  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    const c4 = cur * 4;
    const cr = rgba[c4];
    const cg = rgba[c4 + 1];
    const cb = rgba[c4 + 2];
    const nbrs = [
      [cx - 1, cy],
      [cx + 1, cy],
      [cx, cy - 1],
      [cx, cy + 1],
    ];
    for (const [nx, ny] of nbrs) {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (isBg[nIdx]) continue;
      const n4 = nIdx * 4;
      if (rgba[n4 + 3] < 40) {
        isBg[nIdx] = 1;
        queue[qTail++] = nIdx;
        continue;
      }
      const dBg = colorDistBg(nIdx);
      const stepD = Math.hypot(rgba[n4] - cr, rgba[n4 + 1] - cg, rgba[n4 + 2] - cb);
      if (dBg < 24 || (dBg < 38 && stepD < 10)) {
        isBg[nIdx] = 1;
        queue[qTail++] = nIdx;
      }
    }
  }

  // Bounds pass 1
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isBg[y * w + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = Math.floor(w * 0.2);
    maxX = Math.floor(w * 0.8);
    minY = Math.floor(h * 0.05);
    maxY = Math.floor(h * 0.95);
  }

  // Optional interior background pocket detection (catches leg gaps when feet touch, or arm-on-hip loops)
  if (detectInteriorHoles) {
    const fgH = Math.max(1, maxY - minY);
    const centerX = (minX + maxX) * 0.5;
    const visited = new Uint8Array(w * h);
    for (let y = Math.round(minY + fgH * 0.095); y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = y * w + x;
        if (isBg[idx] || visited[idx]) continue;
        if (colorDistBg(idx) > 10.5) continue;
        // Flood pocket of very close background pixels
        const comp: number[] = [idx];
        visited[idx] = 1;
        let head = 0;
        let pMinX = x;
        let pMaxX = x;
        let pMinY = y;
        let pMaxY = y;
        while (head < comp.length) {
          const cur = comp[head++];
          const cx = cur % w;
          const cy = (cur - cx) / w;
          if (cx < pMinX) pMinX = cx;
          if (cx > pMaxX) pMaxX = cx;
          if (cy < pMinY) pMinY = cy;
          if (cy > pMaxY) pMaxY = cy;
          const nbrs = [
            [cx - 1, cy],
            [cx + 1, cy],
            [cx, cy - 1],
            [cx, cy + 1],
          ];
          for (const [nx, ny] of nbrs) {
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const nIdx = ny * w + nx;
            if (isBg[nIdx] || visited[nIdx]) continue;
            if (colorDistBg(nIdx) <= 13.5) {
              visited[nIdx] = 1;
              comp.push(nIdx);
            }
          }
        }
        // Keep genuine silhouette holes (lower-body gaps below shorts, outer arm-to-waist gaps,
        // and neck/chin-to-bob-hair pockets), never central white clothing or tiny eye sclera!
        const inLowerBody = pMinY > minY + fgH * 0.56;
        const pocketCx = (pMinX + pMaxX) * 0.5;
        const outsideTorsoCore = Math.abs(pocketCx - centerX) > fgH * 0.11;
        const inNeckHairPocket =
          pMinY > minY + fgH * 0.095 &&
          pMaxY < minY + fgH * 0.245 &&
          Math.abs(pocketCx - centerX) > fgH * 0.018;
        if (comp.length >= 12 && (inLowerBody || outsideTorsoCore || inNeckHairPocket)) {
          for (let k = 0; k < comp.length; k++) {
            isBg[comp[k]] = 1;
          }
        }
      }
    }
  }

  const { distToBg, maxDist } = computeChamferEDT(w, h, isBg);
  return {
    grid: { w, h, minX, maxX, minY, maxY, rgba, isBg, distToBg, sourceImg, bgRgb: [bgR, bgG, bgB] },
    bgR,
    bgG,
    bgB,
    maxDist,
  };
}

export async function extractHighResViewGrid(
  imageUrl: string,
  maxDim = 440,
  detectInteriorHoles = false
): Promise<{
  img: HTMLImageElement;
  grid: CapturedViewGrid;
  bgR: number;
  bgG: number;
  bgB: number;
  maxDist: number;
}> {
  const img = await loadHtmlImage(imageUrl);
  const aspect = img.width / Math.max(1, img.height);
  const w = aspect >= 1 ? maxDim : Math.max(112, Math.round(maxDim * aspect));
  const h = aspect >= 1 ? Math.max(112, Math.round(maxDim / aspect)) : maxDim;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const built = buildViewGridFromRgba(w, h, rgba, detectInteriorHoles, img);
  return { img, ...built };
}

function signedPolyArea(pts: Array<[number, number]>): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function rdpSimplify(pts: Array<[number, number]>, eps: number): Array<[number, number]> {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [s, e] = stack.pop()!;
    if (e - s <= 1) continue;
    const ax = pts[s][0];
    const ay = pts[s][1];
    const bx = pts[e][0];
    const by = pts[e][1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let bestD = -1;
    let bestIdx = -1;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][0];
      const py = pts[i][1];
      const d =
        len > 1e-6
          ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
          : Math.hypot(px - ax, py - ay);
      if (d > bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestD > eps && bestIdx > s) {
      keep[bestIdx] = 1;
      stack.push([s, bestIdx], [bestIdx, e]);
    }
  }
  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function smoothLoopLight(pts: Array<[number, number]>, passes = 1): Array<[number, number]> {
  let cur = pts;
  for (let p = 0; p < passes; p++) {
    const n = cur.length;
    if (n < 5) break;
    const next: Array<[number, number]> = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const me = cur[i];
      const nxt = cur[(i + 1) % n];
      next[i] = [
        me[0] * 0.64 + (prev[0] + nxt[0]) * 0.18,
        me[1] * 0.64 + (prev[1] + nxt[1]) * 0.18,
      ];
    }
    cur = next;
  }
  return cur;
}

/**
 * Marching-Squares Closed Contour Tracer on any binary foreground mask.
 * Emits strictly simple closed loops in image pixel coordinates (`CCW` outer loops, `CW` holes).
 */
export function traceMaskContours(
  mask: Uint8Array,
  w: number,
  h: number,
  simplifyEps = 0.85,
  minAreaPx = 18
): CapturedContourLoop[] {
  const pw = w + 2;
  const ph = h + 2;
  const inside = (px: number, py: number): number => {
    const x = px - 1;
    const y = py - 1;
    if (x < 0 || x >= w || y < 0 || y >= h) return 0;
    return mask[y * w + x] ? 1 : 0;
  };

  // Quantize edge midpoints to integer 2*x, 2*y keys so segment chaining is exact
  const segMap = new Map<number, number[]>();
  const keyOf = (hx: number, hy: number) => hy * (pw * 2 + 4) + hx;
  const addSeg = (ax: number, ay: number, bx: number, by: number) => {
    const k0 = keyOf(ax, ay);
    const k1 = keyOf(bx, by);
    let arr = segMap.get(k0);
    if (!arr) {
      arr = [];
      segMap.set(k0, arr);
    }
    arr.push(k1);
  };

  // Edge indices on cell (cx, cy): Top=(2cx+1, 2cy), Right=(2cx+2, 2cy+1), Bottom=(2cx+1, 2cy+2), Left=(2cx, 2cy+1)
  // Using Y-down pixel coordinates, CCW in screen space is reversed when converted to world +Y up;
  // we normalize orientation explicitly via signedPolyArea below.
  for (let cy = 0; cy < ph - 1; cy++) {
    for (let cx = 0; cx < pw - 1; cx++) {
      const tl = inside(cx, cy);
      const tr = inside(cx + 1, cy);
      const br = inside(cx + 1, cy + 1);
      const bl = inside(cx, cy + 1);
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      const topX = 2 * cx + 1;
      const topY = 2 * cy;
      const rightX = 2 * cx + 2;
      const rightY = 2 * cy + 1;
      const botX = 2 * cx + 1;
      const botY = 2 * cy + 2;
      const leftX = 2 * cx;
      const leftY = 2 * cy + 1;

      switch (code) {
        case 1: addSeg(leftX, leftY, botX, botY); break;
        case 2: addSeg(botX, botY, rightX, rightY); break;
        case 3: addSeg(leftX, leftY, rightX, rightY); break;
        case 4: addSeg(rightX, rightY, topX, topY); break;
        case 5:
          addSeg(leftX, leftY, topX, topY);
          addSeg(rightX, rightY, botX, botY);
          break;
        case 6: addSeg(botX, botY, topX, topY); break;
        case 7: addSeg(leftX, leftY, topX, topY); break;
        case 8: addSeg(topX, topY, leftX, leftY); break;
        case 9: addSeg(topX, topY, botX, botY); break;
        case 10:
          addSeg(topX, topY, rightX, rightY);
          addSeg(botX, botY, leftX, leftY);
          break;
        case 11: addSeg(topX, topY, rightX, rightY); break;
        case 12: addSeg(rightX, rightY, leftX, leftY); break;
        case 13: addSeg(rightX, rightY, botX, botY); break;
        case 14: addSeg(botX, botY, leftX, leftY); break;
      }
    }
  }

  const loops: CapturedContourLoop[] = [];
  const stride = pw * 2 + 4;

  for (const [startKey, nexts] of segMap.entries()) {
    while (nexts.length > 0) {
      const rawPts: Array<[number, number]> = [];
      let curKey = startKey;
      let guard = 0;
      while (guard++ < w * h * 2) {
        const curNexts = segMap.get(curKey);
        if (!curNexts || curNexts.length === 0) break;
        const nxtKey = curNexts.pop()!;
        const hx = curKey % stride;
        const hy = (curKey - hx) / stride;
        rawPts.push([hx * 0.5 - 1, hy * 0.5 - 1]);
        curKey = nxtKey;
        if (curKey === startKey) break;
      }
      if (rawPts.length < 6) continue;
      // In Y-down pixel space, positive signed area corresponds to outer boundaries and negative area to holes!
      const areaPx = signedPolyArea(rawPts);
      if (Math.abs(areaPx) < minAreaPx) continue;
      const isHole = areaPx < 0;
      const half = Math.max(3, Math.floor(rawPts.length * 0.5));
      const pA = rdpSimplify(rawPts.slice(0, half + 1), simplifyEps);
      const pB = rdpSimplify(rawPts.slice(half), simplifyEps);
      let simplified = pA.slice(0, -1).concat(pB);
      simplified = smoothLoopLight(simplified, 1);
      if (simplified.length >= 6) {
        loops.push({ points: simplified, isHole });
      }
    }
  }

  // Sort largest outer contours first
  loops.sort((a, b) => Math.abs(signedPolyArea(b.points)) - Math.abs(signedPolyArea(a.points)));
  return loops;
}

function dilateMask(mask: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  const out = new Uint8Array(mask);
  for (let pass = 0; pass < radius; pass++) {
    const src = pass === 0 ? mask : out.slice();
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (src[idx] || src[idx - 1] || src[idx + 1] || src[idx - w] || src[idx + w]) {
          out[idx] = 1;
        }
      }
    }
  }
  return out;
}

function closeSmallGaps(mask: Uint8Array, w: number, h: number): Uint8Array {
  const d = dilateMask(mask, w, h, 1);
  const out = new Uint8Array(d);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      if (!d[idx - 1] || !d[idx + 1] || !d[idx - w] || !d[idx + w]) {
        out[idx] = mask[idx];
      }
    }
  }
  return out;
}

/**
 * Segments Front view into:
 * - Accurate pixel landmarks (face, eyes, nose, mouth, neck, crotch, shoulders, elbows, wrists, 5 fingers, knees, ankles, feet)
 * - Clean non-mold semantic masks (`bodyOutfitMask`, `faceMask`, `hairFrontMask`, `hairBackMask`, `accessoryMask`)
 */
function segmentAndDetectLandmarks(
  front: CapturedViewGrid,
  skinRgb: [number, number, number],
  hairRgb: [number, number, number],
  armsRaisedVPose: boolean
): {
  bodyOutfitMask: Uint8Array;
  skinBodyMask: Uint8Array;
  hairMask: Uint8Array;
  hairFrontMask: Uint8Array;
  hairBackMask: Uint8Array;
  accessoryMask: Uint8Array;
  faceMask: Uint8Array;
  topMask: Uint8Array;
  bottomMask: Uint8Array;
  landmarks: CapturedImageLandmarks;
  measuredIrisRgb: [number, number, number] | null;
} {
  const { w, h, minX, maxX, minY, maxY, rgba, isBg } = front;
  const fgH = Math.max(1, maxY - minY);
  const centerX = Math.round((minX + maxX) * 0.5);

  const isFg = (x: number, y: number): boolean => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    return !isBg[y * w + x];
  };

  // 1. Detect face skin region cleanly in upper 4.5%..21% near centerX (before upper chest skin!)
  const skinDist = (r: number, g: number, b: number) =>
    Math.hypot(r - skinRgb[0], g - skinRgb[1], b - skinRgb[2]);
  const hairDist = (r: number, g: number, b: number) =>
    Math.hypot(r - hairRgb[0], g - hairRgb[1], b - hairRgb[2]);

  let fMinX = w;
  let fMaxX = 0;
  let fMinY = h;
  let fMaxY = 0;
  let skinCount = 0;
  const ySearch0 = Math.round(minY + fgH * 0.062);
  const ySearch1 = Math.round(minY + fgH * 0.175);
  const xSearch0 = clamp(Math.round(centerX - fgH * 0.088), 0, w - 1);
  const xSearch1 = clamp(Math.round(centerX + fgH * 0.088), 0, w - 1);

  for (let y = ySearch0; y <= ySearch1; y++) {
    for (let x = xSearch0; x <= xSearch1; x++) {
      const idx = y * w + x;
      if (isBg[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4];
      const g = rgba[i4 + 1];
      const b = rgba[i4 + 2];
      // Reject metallic gold crown highlights (`r - b > 55`) from polluting upper face bounds
      if (skinDist(r, g, b) < 42 && r > b + 6 && r - b < 55 && r > 110) {
        skinCount++;
        if (x < fMinX) fMinX = x;
        if (x > fMaxX) fMaxX = x;
        if (y < fMinY) fMinY = y;
        if (y > fMaxY) fMaxY = y;
      }
    }
  }
  if (skinCount < 25 || fMaxX <= fMinX + 4 || fMaxY <= fMinY + 6) {
    fMinX = Math.round(centerX - fgH * 0.055);
    fMaxX = Math.round(centerX + fgH * 0.055);
    fMinY = Math.round(minY + fgH * 0.068);
    fMaxY = Math.round(minY + fgH * 0.168);
  }
  const faceCx = (fMinX + fMaxX) * 0.5;
  const rawSkinFaceW = Math.max(12, fMaxX - fMinX);

  const measureContiguousSkinChord = (y: number, cxRef: number, maxHalf: number): number => {
    const cy = clamp(Math.round(y), 0, h - 1);
    const cx = clamp(Math.round(cxRef), 0, w - 1);
    const isSkinAt = (x: number): boolean => {
      if (x < 0 || x >= w) return false;
      const idx = cy * w + x;
      if (isBg[idx]) return false;
      const i4 = idx * 4;
      const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
      return skinDist(r, g, b) < 52 && r > b + 4;
    };
    let lx = cx;
    let rx = cx;
    let gap = 0;
    for (let dx = 1; dx <= maxHalf; dx++) {
      if (isSkinAt(cx - dx)) {
        lx = cx - dx;
        gap = 0;
      } else if (++gap > 2) break;
    }
    gap = 0;
    for (let dx = 1; dx <= maxHalf; dx++) {
      if (isSkinAt(cx + dx)) {
        rx = cx + dx;
        gap = 0;
      } else if (++gap > 2) break;
    }
    return rx - lx;
  };

  let neckY = Math.round(minY + fgH * 0.186);
  let minNeckW = Infinity;
  const nSearch0 = Math.round(minY + fgH * 0.145);
  const nSearch1 = Math.round(minY + fgH * 0.212);
  for (let y = nSearch0; y <= nSearch1; y++) {
    const chord = measureContiguousSkinChord(y, faceCx, Math.round(fgH * 0.075));
    if (chord > 5 && chord < minNeckW) {
      minNeckW = chord;
      neckY = y;
    }
  }
  if (!Number.isFinite(minNeckW)) minNeckW = Math.round(fgH * 0.040);

  let chinY = Math.round(neckY - Math.max(4, fgH * 0.012));
  for (let y = neckY - 2; y >= Math.round(minY + fgH * 0.125); y--) {
    const sw = measureContiguousSkinChord(y, faceCx, Math.round(fgH * 0.075));
    if (sw >= Math.max(minNeckW * 1.14, rawSkinFaceW * 0.34)) {
      chinY = y + Math.max(2, Math.round(fgH * 0.005));
      break;
    }
  }
  chinY = clamp(chinY, Math.round(minY + fgH * 0.138), Math.min(neckY - 3, Math.round(minY + fgH * 0.192)));

  // Estimate head top (crownY) vs accessory (e.g. gold crown with ruby above hair)
  const accessoryMask = new Uint8Array(w * h);
  let hasCrownAccessory = false;
  let crownAccMinX = w;
  let crownAccMaxX = 0;
  let crownAccMinY = h;
  let crownAccMaxY = 0;
  let crownAccCount = 0;
  let crownWarmSum = 0;
  const crownSearchMaxY = Math.round(minY + fgH * 0.088);
  for (let y = minY; y <= crownSearchMaxY; y++) {
    for (let x = Math.round(faceCx - rawSkinFaceW * 0.92); x <= Math.round(faceCx + rawSkinFaceW * 0.92); x++) {
      if (!isFg(x, y)) continue;
      const idx = y * w + x;
      const i4 = idx * 4;
      const r = rgba[i4];
      const g = rgba[i4 + 1];
      const b = rgba[i4 + 2];
      // Warm gold crown metal OR deep ruby jewel distinct from hair tone (rejects neutral white highlights!)
      const isWarmGold = r > 130 && g > 88 && b < g * 0.80 && r - b > 38 && (y < fMinY - 2 || hairDist(r, g, b) > 36);
      const isRubyJewel = r > 115 && g < 75 && b < 85 && r - g > 50;
      if (isWarmGold || isRubyJewel) {
        accessoryMask[idx] = 1;
        crownAccCount++;
        crownWarmSum += r - b;
        if (x < crownAccMinX) crownAccMinX = x;
        if (x > crownAccMaxX) crownAccMaxX = x;
        if (y < crownAccMinY) crownAccMinY = y;
        if (y > crownAccMaxY) crownAccMaxY = y;
      }
    }
  }
  let crownY = minY;
  const avgCrownWarmth = crownAccCount > 0 ? crownWarmSum / crownAccCount : 0;
  if (
    crownAccCount >= 14 &&
    avgCrownWarmth > 38 &&
    crownAccMaxX - crownAccMinX > rawSkinFaceW * 0.20 &&
    crownAccMaxY < fMinY + 14
  ) {
    hasCrownAccessory = true;
    crownY = clamp(crownAccMaxY - 2, minY, fMinY);
  } else {
    accessoryMask.fill(0);
  }

  const headTopY = crownY;
  const headHeightPx = Math.max(24, chinY - headTopY);
  // True cranial half-width accounts for hair-framed cheekbones (at least 0.39 * headHeightPx)
  const rawFaceW = Math.max(rawSkinFaceW, headHeightPx * 0.78);
  const faceBounds = {
    minX: clamp(Math.round(faceCx - rawFaceW * 0.54), minX, maxX) / w,
    maxX: clamp(Math.round(faceCx + rawFaceW * 0.54), minX, maxX) / w,
    minY: headTopY / h,
    maxY: chinY / h,
  };

  // 2. Neck chord already computed above (keep minNeckW & neckY consistent)

  // 3. Detect Eye Centers, Eye Radius & Iris Color from actual facial pixels!
  const eyeSearchY0 = Math.round(headTopY + headHeightPx * 0.42);
  const eyeSearchY1 = Math.round(headTopY + headHeightPx * 0.68);
  const findEyeCluster = (x0: number, x1: number) => {
    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    let eMinX = x1;
    let eMaxX = x0;
    const irisSamplesR: number[] = [];
    const irisSamplesG: number[] = [];
    const irisSamplesB: number[] = [];
    for (let y = eyeSearchY0; y <= eyeSearchY1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * w + x;
        if (isBg[idx]) continue;
        const i4 = idx * 4;
        const r = rgba[i4];
        const g = rgba[i4 + 1];
        const b = rgba[i4 + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        const dSkin = skinDist(r, g, b);
        const dHair = hairDist(r, g, b);
        // Dark lash/pupil OR vivid iris pixel inside face oval (ignore outer hair border!)
        if (dSkin > 34 && (lum < 145 || sat > 42)) {
          if (dHair < 26 && Math.abs(x - faceCx) > rawFaceW * 0.34) continue;
          const wt = Math.max(0.2, (200 - lum) / 200 + sat / 180);
          sumW += wt;
          sumX += x * wt;
          sumY += y * wt;
          if (x < eMinX) eMinX = x;
          if (x > eMaxX) eMaxX = x;
          if (lum > 34 && lum < 175 && sat > 36) {
            irisSamplesR.push(r);
            irisSamplesG.push(g);
            irisSamplesB.push(b);
          }
        }
      }
    }
    if (sumW < 2.5) return null;
    return {
      cx: sumX / sumW,
      cy: sumY / sumW,
      halfW: Math.max(4, (eMaxX - eMinX) * 0.42),
      irisSamplesR,
      irisSamplesG,
      irisSamplesB,
    };
  };

  const innerPad = rawFaceW * 0.08;
  const outerPad = rawFaceW * 0.36;
  // Screen-left (< faceCx) is character RIGHT eye (3D -X); screen-right (> faceCx) is character LEFT eye (3D +X)
  const rightEyeC = findEyeCluster(Math.round(faceCx - outerPad), Math.round(faceCx - innerPad));
  const leftEyeC = findEyeCluster(Math.round(faceCx + innerPad), Math.round(faceCx + outerPad));

  const trueFaceCx =
    rightEyeC && leftEyeC
      ? (rightEyeC.cx + leftEyeC.cx) * 0.5
      : faceCx;
  const rawEyeOffX =
    rightEyeC && leftEyeC
      ? (leftEyeC.cx - rightEyeC.cx) * 0.5
      : rightEyeC
        ? trueFaceCx - rightEyeC.cx
        : leftEyeC
          ? leftEyeC.cx - trueFaceCx
          : rawFaceW * 0.21;
  const eyeOffX = clamp(rawEyeOffX, rawFaceW * 0.17, rawFaceW * 0.25);
  const eyeAvgY = clamp(
    rightEyeC && leftEyeC
      ? (rightEyeC.cy + leftEyeC.cy) * 0.5
      : rightEyeC
        ? rightEyeC.cy
        : leftEyeC
          ? leftEyeC.cy
          : headTopY + headHeightPx * 0.56,
    headTopY + headHeightPx * 0.46,
    headTopY + headHeightPx * 0.64
  );
  const eyeRadiusPx = clamp(
    rightEyeC && leftEyeC
      ? (rightEyeC.halfW + leftEyeC.halfW) * 0.5
      : rawFaceW * 0.105,
    rawFaceW * 0.088,
    rawFaceW * 0.130
  );

  let measuredIrisRgb: [number, number, number] | null = null;
  const allIrisR = [...(rightEyeC?.irisSamplesR ?? []), ...(leftEyeC?.irisSamplesR ?? [])];
  const allIrisG = [...(rightEyeC?.irisSamplesG ?? []), ...(leftEyeC?.irisSamplesG ?? [])];
  const allIrisB = [...(rightEyeC?.irisSamplesB ?? []), ...(leftEyeC?.irisSamplesB ?? [])];
  if (allIrisR.length >= 4) {
    allIrisR.sort((a, b) => a - b);
    allIrisG.sort((a, b) => a - b);
    allIrisB.sort((a, b) => a - b);
    const m = Math.floor(allIrisR.length * 0.5);
    measuredIrisRgb = [allIrisR[m], allIrisG[m], allIrisB[m]];
  }

  // 4. Detect Mouth Center & Width strictly inside the mid-lower face (never locking on bottom chin shadow!)
  const mSearchY0 = Math.round(eyeAvgY + (chinY - eyeAvgY) * 0.36);
  const mSearchY1 = Math.round(eyeAvgY + (chinY - eyeAvgY) * 0.64);
  let bestMouthRow = Math.round(eyeAvgY + (chinY - eyeAvgY) * 0.52);
  let bestMouthScore = -1;
  let mouthWidthPx = rawFaceW * 0.26;
  for (let y = mSearchY0; y <= mSearchY1; y++) {
    let rowScore = 0;
    let mMinX = w;
    let mMaxX = 0;
    for (let x = Math.round(trueFaceCx - rawFaceW * 0.22); x <= Math.round(trueFaceCx + rawFaceW * 0.22); x++) {
      const idx = y * w + clamp(x, 0, w - 1);
      if (isBg[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4];
      const g = rgba[i4 + 1];
      const b = rgba[i4 + 2];
      const dSkin = skinDist(r, g, b);
      const lipRedness = r - (g + b) * 0.5;
      const darkLine = Math.max(0, skinRgb[0] - r) + Math.max(0, skinRgb[1] - g);
      const s = dSkin > 15 ? lipRedness * 0.9 + darkLine * 0.65 : 0;
      if (s > 18) {
        rowScore += s;
        if (x < mMinX) mMinX = x;
        if (x > mMaxX) mMaxX = x;
      }
    }
    if (rowScore > bestMouthScore) {
      bestMouthScore = rowScore;
      bestMouthRow = y;
      if (mMaxX > mMinX + 4) {
        mouthWidthPx = clamp(mMaxX - mMinX, rawFaceW * 0.16, rawFaceW * 0.40);
      }
    }
  }
  const noseTipY = eyeAvgY + (bestMouthRow - eyeAvgY) * 0.50;

  // 5. Hair Segmentation (seeds at crown + side locks, separates Front bangs vs Back cascade!)
  const hairMask = new Uint8Array(w * h);
  const hQueue = new Int32Array(w * h);
  let hHead = 0;
  let hTail = 0;

  const isHairCandidate = (idx: number, x: number, y: number, seedR: number, seedG: number, seedB: number): boolean => {
    if (isBg[idx] || accessoryMask[idx]) return false;
    const i4 = idx * 4;
    const r = rgba[i4];
    const g = rgba[i4 + 1];
    const b = rgba[i4 + 2];
    const dSkin = skinDist(r, g, b);
    const dSeed = Math.hypot(r - seedR, g - seedG, b - seedB);
    const dGlobalHair = hairDist(r, g, b);
    // Stop cleanly at skin or dark line-art borders on torso/shoulders
    if (dSkin < 34 && dGlobalHair > 28) return false;
    if (y > neckY + headHeightPx * 0.10) {
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      // Do not crawl along thin dark ink outline lines around shoulders/tank!
      if (lum < 42 && dGlobalHair > 24) return false;
    }
    return dGlobalHair < 30 || (dSeed < 20 && dGlobalHair < 58);
  };

  const isInsideEyeIrisSocket = (x: number, y: number): boolean => {
    const rx = Math.max(4, eyeRadiusPx * 1.24);
    const ry = Math.max(3, eyeRadiusPx * 1.38);
    const dL = Math.hypot((x - (trueFaceCx + eyeOffX)) / rx, (y - eyeAvgY) / ry);
    const dR = Math.hypot((x - (trueFaceCx - eyeOffX)) / rx, (y - eyeAvgY) / ry);
    return Math.min(dL, dR) < 1.0;
  };

  // Seed top-of-head crown + bangs + temple bands (only skip actual eye sockets so center bangs lock is captured!)
  for (let y = headTopY; y <= Math.min(maxY, Math.round(chinY + headHeightPx * 0.15)); y++) {
    for (let x = Math.round(faceCx - rawFaceW * 1.05); x <= Math.round(faceCx + rawFaceW * 1.05); x++) {
      if (!isFg(x, y)) continue;
      const idx = y * w + x;
      if (hairMask[idx] || accessoryMask[idx]) continue;
      if (isInsideEyeIrisSocket(x, y)) continue;
      const i4 = idx * 4;
      const r = rgba[i4];
      const g = rgba[i4 + 1];
      const b = rgba[i4 + 2];
      if (hairDist(r, g, b) < 34 && skinDist(r, g, b) > 30) {
        hairMask[idx] = 1;
        hQueue[hTail++] = idx;
      }
    }
  }
  while (hHead < hTail) {
    const cur = hQueue[hHead++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    // Never let hair grow down into pants/shorts or central torso top below collarbone!
    if (cy > minY + fgH * 0.52) continue;
    if (cy > neckY + headHeightPx * 0.22 && Math.abs(cx - faceCx) < fgH * 0.088) continue;
    if (Math.abs(cx - faceCx) > fgH * 0.175) continue;
    const c4 = cur * 4;
    const cr = rgba[c4];
    const cg = rgba[c4 + 1];
    const cb = rgba[c4 + 2];
    const nbrs = [
      [cx - 1, cy],
      [cx + 1, cy],
      [cx, cy - 1],
      [cx, cy + 1],
    ];
    for (const [nx, ny] of nbrs) {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (hairMask[nIdx]) continue;
      if (isInsideEyeIrisSocket(nx, ny)) continue;
      if (isHairCandidate(nIdx, nx, ny, cr, cg, cb)) {
        hairMask[nIdx] = 1;
        hQueue[hTail++] = nIdx;
      }
    }
  }

  // Include bright specular anime hair highlights, shaded lower bob curls & dark underside flanking the jaw/neck
  const lowerBobMaxY = Math.min(h - 1, Math.round(neckY + headHeightPx * 0.34));
  for (let y = headTopY; y <= lowerBobMaxY; y++) {
    for (
      let x = Math.max(0, Math.round(trueFaceCx - rawFaceW * 1.22));
      x <= Math.min(w - 1, Math.round(trueFaceCx + rawFaceW * 1.22));
      x++
    ) {
      const idx = y * w + x;
      if (hairMask[idx] || isBg[idx] || accessoryMask[idx]) continue;
      if (isInsideEyeIrisSocket(x, y)) continue;
      const i4 = idx * 4;
      const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
      const dSkin = skinDist(r, g, b);
      // Protect warm skin tones (including bright cheek highlights and soft jaw shadows)
      const isWarmSkin = (r > g * 1.02 && g > b * 1.01 && r > 125 && dSkin < 72) || dSkin < 40;
      if (isWarmSkin) continue;
      const dxC = Math.abs(x - trueFaceCx);
      // Protect mouth & nose dark ink lines inside central lower face
      const inNoseMouthCore = y > eyeAvgY && y < chinY - 2 && dxC < rawFaceW * 0.24;
      if (inNoseMouthCore) continue;
      // Never swallow central torso top straps below collarbone
      if (y > neckY + headHeightPx * 0.10 && dxC < minNeckW * 0.76) continue;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      const dHair = hairDist(r, g, b);
      const inUpperHead = y <= Math.round(eyeAvgY - eyeRadiusPx * 0.35);
      const belowEyesOrOuter = y > Math.round(eyeAvgY + eyeRadiusPx * 0.45) || dxC > rawSkinFaceW * 0.44;
      // Shaded bob underside / dark indigo hair locks flanking jaw & neck
      if (
        (inUpperHead && (b >= r - 12 || dHair < 76)) ||
        (belowEyesOrOuter && (dHair < 86 || (lum < 105 && b >= r - 18)))
      ) {
        hairMask[idx] = 1;
      }
    }
  }
  const closedHair = closeSmallGaps(hairMask, w, h);
  for (let i = 0; i < w * h; i++) {
    if (closedHair[i] && !isBg[i] && !accessoryMask[i]) hairMask[i] = 1;
  }

  // Split Hair Mask into Front Bangs/Cheek Locks vs Full Back Crown/Bob/Cascade
  // Bridge across the back of the skull behind the face down to nape so back view has ZERO hole!
  const hairFrontMask = new Uint8Array(w * h);
  const hairBackMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let rowHairMinX = w;
    let rowHairMaxX = -1;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!hairMask[idx]) continue;
      if (x < rowHairMinX) rowHairMinX = x;
      if (x > rowHairMaxX) rowHairMaxX = x;
      const dxC = Math.abs(x - trueFaceCx);
      const isBangZone = y <= eyeAvgY + headHeightPx * 0.08 && dxC <= rawFaceW * 0.72;
      const isCheekLock = y > eyeAvgY - eyeRadiusPx * 0.4 && y <= neckY + headHeightPx * 0.55 && dxC <= rawFaceW * 0.85 && dxC >= rawFaceW * 0.34;
      if (isBangZone || isCheekLock) {
        hairFrontMask[idx] = 1;
      }
      if (!isBangZone || y <= headTopY + headHeightPx * 0.24 || dxC >= rawFaceW * 0.42) {
        hairBackMask[idx] = 1;
      }
    }
    if (y >= headTopY + 2 && y <= Math.round(neckY + headHeightPx * 0.06) && rowHairMaxX > rowHairMinX + 8) {
      const spanMin = Math.max(rowHairMinX, Math.round(trueFaceCx - rawFaceW * 0.65));
      const spanMax = Math.min(rowHairMaxX, Math.round(trueFaceCx + rawFaceW * 0.65));
      for (let x = spanMin; x <= spanMax; x++) {
        hairBackMask[y * w + x] = 1;
      }
    }
  }

  // 6. Clean Face Mask (follows real foreground non-hair cheeks & anime V-jawline cleanly!)
  const faceMask = new Uint8Array(w * h);
  const headCenterY = (headTopY + chinY) * 0.5;
  const headRx = Math.max(12, rawFaceW * 0.58);
  const headRy = Math.max(14, headHeightPx * 0.52);
  for (let y = Math.max(0, headTopY); y <= Math.min(h - 1, chinY + 4); y++) {
    for (let x = Math.max(0, Math.round(trueFaceCx - headRx - 3)); x <= Math.min(w - 1, Math.round(trueFaceCx + headRx + 3)); x++) {
      const nx = (x - trueFaceCx) / headRx;
      const ny = (y - headCenterY) / headRy;
      const jawTaper = ny > 0.20 ? 1 - (ny - 0.20) * 0.18 : 1.0;
      if ((nx / Math.max(0.50, jawTaper)) ** 2 + ny * ny <= 1.0) {
        const idx = y * w + x;
        if (y >= eyeAvgY - 2) {
          // Below eyes (cheeks & anime V-jaw): strictly follow real foreground non-hair pixels!
          if (!isFg(x, y)) continue;
          if (hairMask[idx]) continue;
          faceMask[idx] = 1;
        } else {
          // Upper cranium (under bangs/crown): allow smooth bald dome underneath hair
          if (isFg(x, y) || (Math.abs(nx) < 0.72 && y >= headTopY + 3)) {
            faceMask[idx] = 1;
          }
        }
      }
    }
  }

  // 7. Clean Body + Outfit Mask (Preserve raised V-pose arms/hands above chinY, only exclude head oval!)
  const rawBodyMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (isBg[idx] || accessoryMask[idx]) continue;
      // Exclude ONLY the head region above chinY, never raised arms/hands!
      if (y < chinY - 2 && Math.abs(x - faceCx) < headRx * 1.15) continue;
      // Exclude hanging back/side hair cleanly from the bare body mask
      if (hairMask[idx] && (y < neckY + headHeightPx * 0.32 || Math.abs(x - faceCx) > fgH * 0.068)) {
        continue;
      }
      rawBodyMask[idx] = 1;
    }
  }
  // Bridge narrow front-hair lock gaps crossing over clavicle/upper-chest skin & neck collar
  for (let y = chinY - 1; y <= Math.min(h - 1, Math.round(neckY + fgH * 0.14)); y++) {
    let firstX = -1;
    let lastX = -1;
    for (let x = Math.round(faceCx - fgH * 0.13); x <= Math.round(faceCx + fgH * 0.13); x++) {
      if (x >= 0 && x < w && rawBodyMask[y * w + x]) {
        if (firstX < 0) firstX = x;
        lastX = x;
      }
    }
    if (firstX >= 0 && lastX > firstX) {
      for (let x = firstX; x <= lastX; x++) {
        if (hairFrontMask[y * w + x]) rawBodyMask[y * w + x] = 1;
      }
    }
  }
  // Smooth neck collar stem slightly upward behind chin (prevents neck-head gap when nodding!)
  const neckHalfW = Math.max(5, minNeckW * 0.44);
  for (let y = Math.max(0, Math.round(chinY - headHeightPx * 0.08)); y <= neckY; y++) {
    for (let x = Math.round(faceCx - neckHalfW); x <= Math.round(faceCx + neckHalfW); x++) {
      if (x >= 0 && x < w) rawBodyMask[y * w + x] = 1;
    }
  }
  const bodyOutfitMask = closeSmallGaps(rawBodyMask, w, h);

  // 8. Crotch, Waist, Bust, Leg Landmarks traced directly from bodyOutfitMask!
  let crotchY = Math.round(minY + fgH * 0.50);
  const legScan0 = Math.round(minY + fgH * 0.40);
  const legScan1 = Math.round(minY + fgH * 0.65);
  for (let y = legScan1; y >= legScan0; y--) {
    // Count separated foreground segments near horizontal center
    let runs = 0;
    let inRun = false;
    for (let x = Math.round(faceCx - fgH * 0.14); x <= Math.round(faceCx + fgH * 0.14); x++) {
      const fg = x >= 0 && x < w && bodyOutfitMask[y * w + x] === 1;
      if (fg && !inRun) {
        runs++;
        inRun = true;
      } else if (!fg) {
        inRun = false;
      }
    }
    if (runs < 2) {
      crotchY = y + 1;
      break;
    }
  }
  crotchY = clamp(crotchY, Math.round(minY + fgH * 0.42), Math.round(minY + fgH * 0.60));
  const pelvisY = Math.round(crotchY - fgH * 0.035);

  // Waist = narrowest torso chord between neckY+0.10*fgH and pelvisY
  let waistY = Math.round(neckY + (pelvisY - neckY) * 0.62);
  let minWaistW = Infinity;
  for (let y = Math.round(neckY + fgH * 0.10); y <= pelvisY; y++) {
    let lx = Math.round(faceCx);
    let rx = Math.round(faceCx);
    for (let dx = 0; dx <= Math.round(fgH * 0.14); dx++) {
      if (bodyOutfitMask[y * w + clamp(Math.round(faceCx) - dx, 0, w - 1)]) lx = Math.round(faceCx) - dx;
      else if (dx > 5) break;
    }
    for (let dx = 0; dx <= Math.round(fgH * 0.14); dx++) {
      if (bodyOutfitMask[y * w + clamp(Math.round(faceCx) + dx, 0, w - 1)]) rx = Math.round(faceCx) + dx;
      else if (dx > 5) break;
    }
    const cw = rx - lx;
    if (cw > 10 && cw < minWaistW) {
      minWaistW = cw;
      waistY = y;
    }
  }
  const bustY = Math.round(neckY + (waistY - neckY) * 0.56);

  // Legs (3D +X = Left = screen-right > gapCx; 3D -X = Right = screen-left < gapCx)
  // Find true background gap center between thighs below crotchY so tiny faceCx offsets never swallow the right thigh!
  const legGapCxAtY = (y: number, fallbackCx: number): number => {
    const cy = clamp(Math.round(y), 0, h - 1);
    const x0 = Math.max(0, Math.round(fallbackCx - fgH * 0.16));
    const x1 = Math.min(w - 1, Math.round(fallbackCx + fgH * 0.16));
    const runs: Array<{ s: number; e: number; len: number }> = [];
    let curS = -1;
    for (let x = x0; x <= x1; x++) {
      if (bodyOutfitMask[cy * w + x]) {
        if (curS < 0) curS = x;
      } else if (curS >= 0) {
        if (x - curS >= 3) runs.push({ s: curS, e: x - 1, len: x - curS });
        curS = -1;
      }
    }
    if (curS >= 0 && x1 + 1 - curS >= 3) runs.push({ s: curS, e: x1, len: x1 + 1 - curS });
    if (runs.length >= 2) {
      runs.sort((a, b) => b.len - a.len);
      const rA = runs[0].s < runs[1].s ? runs[0] : runs[1];
      const rB = runs[0].s < runs[1].s ? runs[1] : runs[0];
      return (rA.e + rB.s) * 0.5;
    }
    return fallbackCx;
  };
  const midThighGapCx = legGapCxAtY(Math.round(crotchY + (maxY - crotchY) * 0.28), faceCx);

  const traceLeg = (dir: 1 | -1) => {
    const legCentroidAt = (y: number, fallbackX: number): number => {
      const clampedY = clamp(Math.round(y), 0, h - 1);
      const splitX = legGapCxAtY(clampedY, midThighGapCx);
      let sx = 0;
      let cnt = 0;
      const xStart = dir > 0 ? Math.round(splitX + 0.5) : Math.max(0, Math.round(splitX - fgH * 0.22));
      const xEnd = dir > 0 ? Math.min(w - 1, Math.round(splitX + fgH * 0.22)) : Math.round(splitX - 0.5);
      for (let x = xStart; x <= xEnd; x++) {
        if (bodyOutfitMask[clampedY * w + x]) {
          sx += x;
          cnt++;
        }
      }
      return cnt > 0 ? sx / cnt : fallbackX;
    };

    const hipY = pelvisY;
    const hipX = legCentroidAt(hipY, midThighGapCx + dir * fgH * 0.055);
    const ankleSearchY0 = Math.round(minY + fgH * 0.85);
    const ankleSearchY1 = Math.round(minY + fgH * 0.945);
    let ankleY = Math.round(minY + fgH * 0.915);
    let minAnkleW = Infinity;
    for (let y = ankleSearchY0; y <= ankleSearchY1; y++) {
      const splitX = legGapCxAtY(y, midThighGapCx);
      let cnt = 0;
      const xStart = dir > 0 ? Math.round(splitX + 0.5) : Math.max(0, Math.round(splitX - fgH * 0.22));
      const xEnd = dir > 0 ? Math.min(w - 1, Math.round(splitX + fgH * 0.22)) : Math.round(splitX - 0.5);
      for (let x = xStart; x <= xEnd; x++) {
        if (bodyOutfitMask[y * w + x]) cnt++;
      }
      if (cnt > 2 && cnt < minAnkleW) {
        minAnkleW = cnt;
        ankleY = y;
      }
    }
    const ankleX = legCentroidAt(ankleY, hipX);
    const kneeY = Math.round(crotchY + (ankleY - crotchY) * 0.46);
    const kneeX = legCentroidAt(kneeY, (hipX + ankleX) * 0.5);

    let fMinX = w;
    let fMaxX = 0;
    let fMinY = h;
    let fMaxY = 0;
    const xStart = dir > 0 ? Math.round(midThighGapCx) : Math.max(0, Math.round(midThighGapCx - fgH * 0.24));
    const xEnd = dir > 0 ? Math.min(w - 1, Math.round(midThighGapCx + fgH * 0.24)) : Math.round(midThighGapCx);
    for (let y = ankleY; y <= maxY; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        if (bodyOutfitMask[y * w + x]) {
          if (x < fMinX) fMinX = x;
          if (x > fMaxX) fMaxX = x;
          if (y < fMinY) fMinY = y;
          if (y > fMaxY) fMaxY = y;
        }
      }
    }
    if (fMaxX <= fMinX) {
      fMinX = Math.round(ankleX - fgH * 0.025);
      fMaxX = Math.round(ankleX + fgH * 0.025);
      fMinY = ankleY;
      fMaxY = maxY;
    }

    return {
      hip: [hipX / w, hipY / h] as [number, number],
      knee: [kneeX / w, kneeY / h] as [number, number],
      ankle: [ankleX / w, ankleY / h] as [number, number],
      footBounds: { minX: fMinX / w, maxX: fMaxX / w, minY: fMinY / h, maxY: fMaxY / h },
    };
  };

  const legL = traceLeg(1);
  const legR = traceLeg(-1);

  // 9. Arms & 5 Fingers per hand traced directly from pixels!
  const shoulderY = Math.round(neckY + fgH * 0.042);
  // Measure per-row central torso half-width (`minY..crotchY`) so arms never sweep shorts/hip pixels!
  const measureRowTorsoHalfW = (y: number, maxHalfPx: number): number => {
    const cy = clamp(Math.round(y), 0, h - 1);
    let lx = Math.round(faceCx);
    let rx = Math.round(faceCx);
    for (let dx = 0; dx <= maxHalfPx; dx++) {
      const xi = Math.round(faceCx) - dx;
      if (xi >= 0 && bodyOutfitMask[cy * w + xi]) lx = xi;
      else if (dx > 6) break;
    }
    for (let dx = 0; dx <= maxHalfPx; dx++) {
      const xi = Math.round(faceCx) + dx;
      if (xi < w && bodyOutfitMask[cy * w + xi]) rx = xi;
      else if (dx > 6) break;
    }
    return (rx - lx) * 0.5;
  };
  const torsoCoreHalfW = clamp(measureRowTorsoHalfW(bustY, Math.round(fgH * 0.11)), fgH * 0.055, fgH * 0.11);
  const waistHalfW = clamp(measureRowTorsoHalfW(waistY, Math.round(fgH * 0.12)), fgH * 0.042, fgH * 0.11);
  const hipHalfW = clamp(measureRowTorsoHalfW(pelvisY, Math.round(fgH * 0.16)), waistHalfW, fgH * 0.15);

  const traceArmAndFingers = (dir: 1 | -1) => {
    const shX = faceCx + dir * Math.max(torsoCoreHalfW * 0.92, fgH * 0.068);
    const shY = shoulderY;

    // Collect candidate arm pixels strictly outside central torso+hip envelope
    const candMask = new Uint8Array(w * h);
    const yEnd = Math.round(crotchY + fgH * 0.12);
    for (let y = minY; y <= yEnd; y++) {
      const rowCentralW =
        y >= shoulderY && y <= pelvisY
          ? Math.max(torsoCoreHalfW, measureRowTorsoHalfW(y, Math.round(fgH * 0.135)))
          : y > pelvisY
            ? hipHalfW
            : torsoCoreHalfW * 0.94;
      const torsoClear =
        y < shoulderY
          ? torsoCoreHalfW * 0.94
          : Math.max(torsoCoreHalfW * 0.98, rowCentralW + 2.5);
      for (let x = minX; x <= maxX; x++) {
        if (!bodyOutfitMask[y * w + x]) continue;
        if (dir * (x - faceCx) <= torsoClear) continue;
        candMask[y * w + x] = 1;
      }
    }

    // Connected-component walk seeded near shoulder->upper-arm so shorts/hips NEVER leak into armPts!
    const armPts: Array<[number, number]> = [];
    const visited = new Uint8Array(w * h);
    const bfsQ: number[] = [];
    const seedX0 = clamp(Math.round(shX), 0, w - 1);
    const seedY0 = clamp(Math.round(shY), 0, h - 1);
    for (let sy = Math.max(minY, seedY0 - Math.round(fgH * 0.08)); sy <= Math.min(yEnd, seedY0 + Math.round(fgH * 0.08)); sy++) {
      for (let sx = Math.max(0, seedX0 - Math.round(fgH * 0.03)); sx <= Math.min(w - 1, seedX0 + Math.round(fgH * 0.09)); sx++) {
        const ax = dir > 0 ? sx : Math.round(2 * shX - sx);
        if (ax < 0 || ax >= w) continue;
        const idx = sy * w + ax;
        if (candMask[idx] && !visited[idx]) {
          visited[idx] = 1;
          bfsQ.push(idx);
        }
      }
    }
    // If shoulder seed missed (e.g. slight hair/strap gap), seed from largest upper-limb cluster outside torso
    if (bfsQ.length === 0) {
      for (let y = minY; y <= Math.round(waistY); y++) {
        for (let x = minX; x <= maxX; x++) {
          const idx = y * w + x;
          if (candMask[idx] && !visited[idx]) {
            visited[idx] = 1;
            bfsQ.push(idx);
          }
        }
      }
    }

    let farX = shX + dir * fgH * 0.18;
    let farY = armsRaisedVPose ? shY - fgH * 0.16 : shY + fgH * 0.24;
    let maxDist2 = 0;
    let head = 0;
    while (head < bfsQ.length) {
      const cur = bfsQ[head++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      armPts.push([cx, cy]);
      const d2 = (cx - shX) * (cx - shX) + (cy - shY) * (cy - shY);
      if (d2 > maxDist2) {
        maxDist2 = d2;
        farX = cx;
        farY = cy;
      }
      for (let dy = -2; dy <= 2; dy++) {
        const ny = cy + dy;
        if (ny < minY || ny > yEnd) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= w) continue;
          const nIdx = ny * w + nx;
          if (candMask[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            bfsQ.push(nIdx);
          }
        }
      }
    }

    const totalArmLen = Math.max(fgH * 0.18, Math.sqrt(maxDist2));
    const ux = (farX - shX) / totalArmLen;
    const uy = (farY - shY) / totalArmLen;
    // Perpendicular vector pointing toward thumb / upper side
    let vx = -uy;
    let vy = ux;
    if (vy > 0) {
      vx = -vx;
      vy = -vy;
    }

    const stations = 28;
    const stationCentroids: Array<{ x: number; y: number; width: number; count: number }> = [];
    for (let s = 0; s < stations; s++) {
      const t = (s + 0.5) / stations;
      const sMin = (t - 0.5 / stations) * totalArmLen;
      const sMax = (t + 0.5 / stations) * totalArmLen;
      let sx = 0;
      let sy = 0;
      let cnt = 0;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (let k = 0; k < armPts.length; k++) {
        const px = armPts[k][0] - shX;
        const py = armPts[k][1] - shY;
        const proj = px * ux + py * uy;
        if (proj >= sMin && proj <= sMax) {
          const perp = px * vx + py * vy;
          if (perp < vMin) vMin = perp;
          if (perp > vMax) vMax = perp;
          sx += armPts[k][0];
          sy += armPts[k][1];
          cnt++;
        }
      }
      stationCentroids.push({
        x: cnt > 0 ? sx / cnt : shX + ux * t * totalArmLen,
        y: cnt > 0 ? sy / cnt : shY + uy * t * totalArmLen,
        width: cnt > 0 ? vMax - vMin : fgH * 0.036,
        count: cnt,
      });
    }

    const elbowSt = stationCentroids[Math.floor(stations * 0.43)];
    // Find narrowest wrist constriction before palm widens (`t` between 0.68 and 0.85)
    let wristIdx = Math.floor(stations * 0.77);
    let minW = Infinity;
    for (let s = Math.floor(stations * 0.68); s <= Math.floor(stations * 0.85); s++) {
      if (stationCentroids[s].count > 0 && stationCentroids[s].width < minW) {
        minW = stationCentroids[s].width;
        wristIdx = s;
      }
    }
    const wristSt = stationCentroids[wristIdx];
    const wristT = (wristIdx + 0.5) / stations;
    const wristProj = wristT * totalArmLen;

    const armRadii = [0.06, 0.25, 0.44, 0.64, wristT].map((tf) => {
      const idx = clamp(Math.round(tf * (stations - 1)), 0, stations - 1);
      const halfW = (stationCentroids[idx]?.width || fgH * 0.036) * 0.5;
      return clamp(halfW / fgH, 0.012, 0.044);
    });

    // Extract 5 finger tips & phalanges inside actual hand pixels beyond wrist!
    const handPts: Array<{ x: number; y: number; proj: number; perp: number }> = [];
    let handVMin = Infinity;
    let handVMax = -Infinity;
    for (let k = 0; k < armPts.length; k++) {
      const dx = armPts[k][0] - wristSt.x;
      const dy = armPts[k][1] - wristSt.y;
      const proj = dx * ux + dy * uy;
      if (proj >= 0) {
        const perp = dx * vx + dy * vy;
        handPts.push({ x: armPts[k][0], y: armPts[k][1], proj, perp });
        if (perp < handVMin) handVMin = perp;
        if (perp > handVMax) handVMax = perp;
      }
    }
    const handSpan = Math.max(fgH * 0.045, totalArmLen - wristProj);
    const palmWidth = Math.max(fgH * 0.025, handVMax - handVMin);
    const fingers: CapturedFingerLandmark[] = [];
    const sectorFracs: Array<[number, number, number, number]> = [
      [0.52, 1.05, 0.34, 0.72],
      [0.20, 0.54, 0.48, 0.94],
      [-0.08, 0.22, 0.50, 1.00],
      [-0.36, -0.06, 0.48, 0.92],
      [-0.85, -0.34, 0.44, 0.76],
    ];

    for (let f = 0; f < 5; f++) {
      const [sMinFrac, sMaxFrac, baseFrac, fallbackLenFrac] = sectorFracs[f];
      const sCenter = ((sMinFrac + sMaxFrac) * 0.5) * palmWidth * 0.46;
      let bestTip: { x: number; y: number; proj: number } | null = null;
      for (let k = 0; k < handPts.length; k++) {
        const hp = handPts[k];
        const normPerp = (hp.perp - (handVMin + handVMax) * 0.5) / Math.max(4, palmWidth * 0.5);
        if (normPerp >= sMinFrac && normPerp <= sMaxFrac) {
          if (!bestTip || hp.proj > bestTip.proj) {
            bestTip = hp;
          }
        }
      }
      const mcpX = wristSt.x + ux * (handSpan * baseFrac) + vx * (sCenter * 0.72);
      const mcpY = wristSt.y + uy * (handSpan * baseFrac) + vy * (sCenter * 0.72);
      const tipX = bestTip ? bestTip.x : wristSt.x + ux * (handSpan * fallbackLenFrac) + vx * sCenter;
      const tipY = bestTip ? bestTip.y : wristSt.y + uy * (handSpan * fallbackLenFrac) + vy * sCenter;
      fingers.push({
        id: f,
        mcp: [mcpX / w, mcpY / h],
        pip: [(mcpX + (tipX - mcpX) * 0.38) / w, (mcpY + (tipY - mcpY) * 0.38) / h],
        dip: [(mcpX + (tipX - mcpX) * 0.72) / w, (mcpY + (tipY - mcpY) * 0.72) / h],
        tip: [tipX / w, tipY / h],
      });
    }

    return {
      shoulder: [shX / w, shY / h] as [number, number],
      elbow: [elbowSt.x / w, elbowSt.y / h] as [number, number],
      wrist: [wristSt.x / w, wristSt.y / h] as [number, number],
      armRadii,
      fingers,
    };
  };

  const armL = traceArmAndFingers(1);
  const armR = traceArmAndFingers(-1);

  // 10. Extract Outfit & Shoe Vertical Zones (v=0 floor .. v=1 crown)
  const yToV = (yPx: number) => clamp((maxY - yPx) / fgH, 0, 1);
  const vToY = (v: number) => clamp(Math.round(maxY - v * fgH), 0, h - 1);
  const isRowSkinDominant = (yPx: number, halfSpan: number): { skinRatio: number; avgLum: number } => {
    let total = 0;
    let skinHits = 0;
    let lumSum = 0;
    for (let x = Math.round(faceCx - halfSpan); x <= Math.round(faceCx + halfSpan); x++) {
      if (x < 0 || x >= w) continue;
      const idx = yPx * w + x;
      if (isBg[idx] || hairMask[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4];
      const g = rgba[i4 + 1];
      const b = rgba[i4 + 2];
      total++;
      lumSum += r * 0.299 + g * 0.587 + b * 0.114;
      if (skinDist(r, g, b) < 40 && r > b + 4) skinHits++;
    }
    return { skinRatio: total > 0 ? skinHits / total : 1, avgLum: total > 0 ? lumSum / total : 200 };
  };

  const shoulderV = yToV(shoulderY);
  const neckV = yToV(neckY);
  const waistV = yToV(waistY);
  const pelvisV = yToV(pelvisY);
  const crotchV = yToV(crotchY);
  const ankleV = yToV((legL.ankle[1] * h + legR.ankle[1] * h) * 0.5);

  let topStartV = shoulderV - 0.01;
  for (let y = neckY + 2; y <= waistY; y++) {
    const infoCenter = isRowSkinDominant(y, Math.round(fgH * 0.042));
    // Also detect shoulder tank-top straps at ±0.025..0.072 * fgH when center neckline is bare skin!
    let strapTotal = 0;
    let strapSkin = 0;
    for (const sDir of [-1, 1]) {
      for (let dx = Math.round(fgH * 0.026); dx <= Math.round(fgH * 0.072); dx++) {
        const xx = clamp(Math.round(faceCx + sDir * dx), 0, w - 1);
        const idx = y * w + xx;
        if (isBg[idx] || hairMask[idx]) continue;
        strapTotal++;
        const i4 = idx * 4;
        if (skinDist(rgba[i4], rgba[i4 + 1], rgba[i4 + 2]) < 40 && rgba[i4] > rgba[i4 + 2] + 4) {
          strapSkin++;
        }
      }
    }
    const strapSkinRatio = strapTotal > 3 ? strapSkin / strapTotal : 1;
    if (infoCenter.skinRatio < 0.38 || (y >= shoulderY - 3 && strapTotal >= 4 && strapSkinRatio < 0.42)) {
      topStartV = yToV(y);
      break;
    }
  }
  const isStraplessTop = shoulderV - topStartV > 0.025;

  // Check for bare midriff between bustY and pelvisY
  let midriffStartV = -1;
  let midriffEndV = -1;
  for (let y = bustY; y <= pelvisY; y++) {
    const info = isRowSkinDominant(y, Math.round(fgH * 0.045));
    if (info.skinRatio > 0.58) {
      if (midriffStartV < 0) midriffStartV = yToV(y);
      midriffEndV = yToV(y);
    }
  }
  const hasBareMidriff = midriffStartV > 0 && midriffStartV - midriffEndV > 0.025;
  const topEndV = hasBareMidriff ? midriffStartV : waistV - 0.02;
  const bottomStartV = hasBareMidriff ? midriffEndV : topEndV;

  // Bottom hem: scan from pelvis down toward knee to find exact row where bare leg skin starts (if shorts/skirt)
  let bottomEndV = ankleV + 0.02;
  for (let y = pelvisY + 4; y <= Math.round((legL.knee[1] + legR.knee[1]) * 0.5 * h); y++) {
    let minLegSkinRatio = 1;
    let validLegs = 0;
    for (const sideDir of [-1, 1]) {
      let hits = 0;
      let skinHits = 0;
      const xStart = sideDir > 0 ? Math.round(faceCx + 2) : Math.max(0, Math.round(faceCx - fgH * 0.16));
      const xEnd = sideDir > 0 ? Math.min(w - 1, Math.round(faceCx + fgH * 0.16)) : Math.round(faceCx - 2);
      for (let xx = xStart; xx <= xEnd; xx++) {
        const idx = y * w + xx;
        if (isBg[idx]) continue;
        hits++;
        const i4 = idx * 4;
        const r = rgba[i4];
        const g = rgba[i4 + 1];
        const b = rgba[i4 + 2];
        if (skinDist(r, g, b) < 62 && r > b + 6 && r > 110) {
          skinHits++;
        }
      }
      if (hits >= 5) {
        validLegs++;
        minLegSkinRatio = Math.min(minLegSkinRatio, skinHits / hits);
      }
    }
    if (validLegs === 2 && minLegSkinRatio > 0.52) {
      bottomEndV = yToV(y);
      break;
    }
  }
  bottomEndV = clamp(bottomEndV, ankleV, crotchV + 0.03);

  // Shoes vs Barefoot
  let footTotal = 0;
  let footSkin = 0;
  for (let y = Math.round(Math.min(legL.ankle[1], legR.ankle[1]) * h + fgH * 0.02); y <= maxY; y++) {
    for (let x = Math.round(faceCx - fgH * 0.14); x <= Math.round(faceCx + fgH * 0.14); x++) {
      if (x < 0 || x >= w) continue;
      const idx = y * w + x;
      if (isBg[idx]) continue;
      footTotal++;
      const i4 = idx * 4;
      if (skinDist(rgba[i4], rgba[i4 + 1], rgba[i4 + 2]) < 42) footSkin++;
    }
  }
  const hasShoes = footTotal > 20 && footSkin / footTotal < 0.36;
  const shoeStartV = hasShoes ? clamp(ankleV + 0.015, 0.03, 0.10) : 0;

  // Detect true white garment trim (strictly ignore bare skin near neckline!)
  const measureGarmentLumAtV = (v: number): number => {
    const yy = vToY(v);
    let cnt = 0;
    let sum = 0;
    for (let x = Math.round(faceCx - fgH * 0.055); x <= Math.round(faceCx + fgH * 0.055); x++) {
      if (x < 0 || x >= w) continue;
      const idx = yy * w + x;
      if (isBg[idx] || hairMask[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
      if (skinDist(r, g, b) < 42 && r > b + 5) continue;
      sum += r * 0.299 + g * 0.587 + b * 0.114;
      cnt++;
    }
    return cnt >= 3 ? sum / cnt : 0;
  };
  const hemLum = measureGarmentLumAtV(topEndV + 0.008);
  const midTopLum = measureGarmentLumAtV((topStartV + topEndV) * 0.5);
  const topTrimLight = hemLum > 205 && midTopLum > 0 && midTopLum < 165;

  // 11. Extract 3D Hair Envelope Profile (bounds + bangs bottom fringe + cheek locks)
  // Ignore stray thin outline pixels below chin/neck when finding true hair bottom!
  let hMinY = h;
  let hMaxY = 0;
  let hCount = 0;
  for (let y = minY; y <= maxY; y++) {
    let rowHits = 0;
    for (let x = minX; x <= maxX; x++) {
      if (hairMask[y * w + x]) rowHits++;
    }
    if (rowHits > 0) {
      hCount += rowHits;
      if (y < hMinY) hMinY = y;
      if (y <= neckY + headHeightPx * 0.16 || rowHits >= Math.max(8, Math.round(rawFaceW * 0.24))) {
        if (y > hMaxY) hMaxY = y;
      }
    }
  }
  const hasHair = hCount > 30;
  const hairTopV = hasHair ? yToV(hMinY) : yToV(headTopY);
  const hairBottomV = hasHair ? yToV(Math.max(hMinY + 12, hMaxY)) : yToV(chinY);
  const leftOff24: number[] = [];
  const rightOff24: number[] = [];
  for (let b = 0; b < 24; b++) {
    const v = hairBottomV + ((b + 0.5) / 24) * Math.max(0.04, hairTopV - hairBottomV);
    const y = vToY(v);
    let lx = faceCx - headRx * 0.72;
    let rx = faceCx + headRx * 0.72;
    let found = false;
    for (let x = minX; x <= maxX; x++) {
      if (hairMask[y * w + x]) {
        if (!found) {
          lx = x;
          found = true;
        }
        rx = x;
      }
    }
    leftOff24.push((lx - faceCx) / fgH);
    rightOff24.push((rx - faceCx) / fgH);
  }
  const rawBangs: number[] = [];
  for (let i = 0; i < 16; i++) {
    const f = (i / 15) * 2 - 1; // -1..1 across face
    const x = clamp(Math.round(faceCx + f * headRx * 0.96), 0, w - 1);
    let lowY = headTopY + headHeightPx * 0.22;
    const bangMaxY = Math.abs(f) < 0.24 ? Math.round(eyeAvgY - eyeRadiusPx * 0.05) : Math.round(eyeAvgY - eyeRadiusPx * 0.42);
    for (let y = headTopY; y <= bangMaxY; y++) {
      if (hairFrontMask[y * w + x] || hairBackMask[y * w + x]) {
        lowY = y;
      }
    }
    rawBangs.push(yToV(lowY));
  }
  // Gently smooth bangs bottom curve across neighbors so fringe forms organic sculpted locks
  const bangsBottomV16 = rawBangs.map((v, i) => {
    const p = rawBangs[Math.max(0, i - 1)];
    const n = rawBangs[Math.min(15, i + 1)];
    return p * 0.22 + v * 0.56 + n * 0.22;
  });
  let lockLY = eyeAvgY;
  let lockRY = eyeAvgY;
  for (let y = Math.round(eyeAvgY); y <= Math.min(maxY, Math.round(neckY + headHeightPx * 0.35)); y++) {
    for (let x = Math.round(faceCx + rawFaceW * 0.36); x <= Math.min(maxX, Math.round(faceCx + rawFaceW * 0.85)); x++) {
      if (hairFrontMask[y * w + x]) lockLY = Math.max(lockLY, y);
    }
    for (let x = Math.max(minX, Math.round(faceCx - rawFaceW * 0.85)); x <= Math.round(faceCx - rawFaceW * 0.36); x++) {
      if (hairFrontMask[y * w + x]) lockRY = Math.max(lockRY, y);
    }
  }

  // 12. Segment clean Garment-Only Masks (`topMask`, `bottomMask`) strictly excluding skin, hair & raised arms!
  const topMask = new Uint8Array(w * h);
  const bottomMask = new Uint8Array(w * h);
  const topYMin = vToY(Math.min(0.92, topStartV + 0.010));
  const topYMax = vToY(Math.max(0.10, topEndV - 0.004));
  const botYMin = vToY(Math.min(0.75, bottomStartV + 0.004));
  const botYMax = vToY(Math.max(0.02, bottomEndV - 0.004));

  const isSkinHuePixel = (r: number, g: number, b: number): boolean =>
    (skinDist(r, g, b) < 64 && r > b + 6) || (r > 135 && r > g * 1.05 && g > b * 1.03 && r - b > 18);

  for (let y = topYMin; y <= topYMax; y++) {
    const rowTorsoHalfW = Math.max(torsoCoreHalfW * 0.92, measureRowTorsoHalfW(y, Math.round(fgH * 0.135)));
    const xLim = Math.max(rowTorsoHalfW + 3, fgH * 0.108);
    for (let x = Math.max(minX, Math.round(trueFaceCx - xLim)); x <= Math.min(maxX, Math.round(trueFaceCx + xLim)); x++) {
      const idx = y * w + x;
      if (isBg[idx] || hairMask[idx] || accessoryMask[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
      if (isSkinHuePixel(r, g, b)) continue;
      topMask[idx] = 1;
    }
  }
  for (let y = botYMin; y <= botYMax; y++) {
    const xLim = Math.max(hipHalfW + 6, fgH * 0.165);
    for (let x = Math.max(minX, Math.round(trueFaceCx - xLim)); x <= Math.min(maxX, Math.round(trueFaceCx + xLim)); x++) {
      const idx = y * w + x;
      if (isBg[idx] || hairMask[idx] || accessoryMask[idx]) continue;
      const i4 = idx * 4;
      const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
      if (isSkinHuePixel(r, g, b)) continue;
      bottomMask[idx] = 1;
    }
  }

  const cleanTopMask = closeSmallGaps(topMask, w, h);
  const cleanBottomMask = closeSmallGaps(bottomMask, w, h);
  for (let i = 0; i < w * h; i++) {
    if (isBg[i]) {
      cleanTopMask[i] = 0;
      cleanBottomMask[i] = 0;
    }
  }

  // 13. Unified continuous bare-body mask (Head/Face + Neck + Arms/5 Fingers + Torso + Legs/5 Toes)
  // Hair and clothing are cleanly separated into hairMask / topMask / bottomMask!
  const rawSkinBodyMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (faceMask[i]) {
        rawSkinBodyMask[i] = 1;
      } else if (bodyOutfitMask[i]) {
        // Keep bare body strictly free of lower side-bob hair tips!
        if (hairMask[i] && y <= neckY + headHeightPx * 0.32) continue;
        rawSkinBodyMask[i] = 1;
      }
    }
  }
  const skinBodyMask = closeSmallGaps(rawSkinBodyMask, w, h);

  return {
    bodyOutfitMask,
    skinBodyMask,
    hairMask,
    hairFrontMask,
    hairBackMask,
    accessoryMask,
    faceMask,
    topMask: cleanTopMask,
    bottomMask: cleanBottomMask,
    measuredIrisRgb,
    landmarks: {
      centerX: trueFaceCx / w,
      fgMinY: minY / h,
      fgMaxY: maxY / h,
      fgMinX: minX / w,
      fgMaxX: maxX / w,
      crownY: crownY / h,
      faceBounds,
      neckY: neckY / h,
      eyeL: [(trueFaceCx + eyeOffX) / w, eyeAvgY / h],
      eyeR: [(trueFaceCx - eyeOffX) / w, eyeAvgY / h],
      eyeRadiusNorm: eyeRadiusPx / fgH,
      noseTip: [trueFaceCx / w, noseTipY / h],
      mouthCenter: [trueFaceCx / w, bestMouthRow / h],
      mouthWidthNorm: mouthWidthPx / fgH,
      chinY: chinY / h,
      crotchY: crotchY / h,
      pelvisY: pelvisY / h,
      waistY: waistY / h,
      bustY: bustY / h,
      shoulderL: armL.shoulder,
      shoulderR: armR.shoulder,
      elbowL: armL.elbow,
      elbowR: armR.elbow,
      wristL: armL.wrist,
      wristR: armR.wrist,
      fingersL: armL.fingers,
      fingersR: armR.fingers,
      armRadiiL: armL.armRadii,
      armRadiiR: armR.armRadii,
      hipL: legL.hip,
      hipR: legR.hip,
      kneeL: legL.knee,
      kneeR: legR.knee,
      ankleL: legL.ankle,
      ankleR: legR.ankle,
      footBoundsL: legL.footBounds,
      footBoundsR: legR.footBounds,
      hasCrownAccessory,
      crownBounds: hasCrownAccessory
        ? { minX: crownAccMinX / w, maxX: crownAccMaxX / w, minY: crownAccMinY / h, maxY: crownAccMaxY / h }
        : undefined,
      outfitZones: {
        topStartV,
        topEndV,
        bottomStartV,
        bottomEndV,
        shoeStartV,
        hasBareMidriff,
        isStraplessTop,
        hasShoes,
        topTrimLight,
      },
      hairProfile: {
        hasHair,
        topV: hairTopV,
        bottomV: hairBottomV,
        leftOff24,
        rightOff24,
        bangsBottomV16,
        sideLockLeftBottomV: yToV(lockLY),
        sideLockRightBottomV: yToV(lockRY),
      },
    },
  };
}

/**
 * Full 1..4 Pose Reference Capture Pipeline:
 * Extracts high-res mattes, DoG contours, Depth fields, segmented masks, and real pixel landmarks.
 */
export async function captureMultiPoseReference(
  imageUrl: string,
  sideImageUrl?: string,
  backImageUrl?: string,
  pose4ImageUrl?: string
): Promise<ReferenceCaptureResult> {
  const frontExt = await extractHighResViewGrid(imageUrl, 640, true);
  const { img, grid: front, bgR, bgG, bgB, maxDist } = frontExt;
  const { w, h, rgba: data, isBg, minX, maxX, minY, maxY, distToBg } = front;

  // Mask Preview
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(w, h);
  const gray = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const i4 = i * 4;
    gray[i] = (data[i4] * 0.299 + data[i4 + 1] * 0.587 + data[i4 + 2] * 0.114) / 255;
    if (!isBg[i]) {
      mImg.data[i4] = Math.round(data[i4]);
      mImg.data[i4 + 1] = Math.round(data[i4 + 1]);
      mImg.data[i4 + 2] = Math.round(data[i4 + 2]);
      mImg.data[i4 + 3] = 255;
    } else {
      mImg.data[i4] = 28;
      mImg.data[i4 + 1] = 26;
      mImg.data[i4 + 2] = 25;
      mImg.data[i4 + 3] = 255;
    }
  }
  mCtx.putImageData(mImg, 0, 0);

  // Difference-of-Gaussians (DoG)
  const blur1D = (src: Float32Array, radius: number): Float32Array => {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const denom = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          sum += src[row + clamp(x + k, 0, w - 1)];
        }
        tmp[row + x] = sum / denom;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          sum += tmp[clamp(y + k, 0, h - 1) * w + x];
        }
        out[y * w + x] = sum / denom;
      }
    }
    return out;
  };
  const gFine = blur1D(gray, 1);
  const gCoarse = blur1D(gray, 3);
  const dogField = new Float32Array(w * h);
  const dogCanvas = document.createElement('canvas');
  dogCanvas.width = w;
  dogCanvas.height = h;
  const dCtx = dogCanvas.getContext('2d')!;
  const dImg = dCtx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const i4 = i * 4;
    const diff = isBg[i] ? 0 : Math.min(1, Math.abs(gFine[i] - gCoarse[i]) * 7.5);
    dogField[i] = diff;
    const ink = clamp(Math.round((1 - diff) * 248), 22, 248);
    dImg.data[i4] = isBg[i] ? 240 : ink;
    dImg.data[i4 + 1] = isBg[i] ? 236 : ink;
    dImg.data[i4 + 2] = isBg[i] ? 231 : ink;
    dImg.data[i4 + 3] = 255;
  }
  dCtx.putImageData(dImg, 0, 0);

  const fgH = Math.max(1, maxY - minY);
  const fgW = Math.max(1, maxX - minX);
  const centerX = Math.round((minX + maxX) * 0.5);

  const widthProfile: number[] = [];
  for (let b = 0; b < 10; b++) {
    const y = Math.round(minY + ((b + 0.5) / 10) * fgH);
    let lx = w;
    let rx = 0;
    for (let x = minX; x <= maxX; x++) {
      if (!isBg[y * w + x]) {
        if (x < lx) lx = x;
        if (x > rx) rx = x;
      }
    }
    widthProfile.push(rx > lx ? (rx - lx) / fgH : 0);
  }

  let upperOuterHits = 0;
  let upperOuterTotal = 0;
  for (let y = Math.round(minY + fgH * 0.02); y <= Math.round(minY + fgH * 0.22); y++) {
    for (let x = minX; x <= minX + Math.round(fgW * 0.2); x++) {
      upperOuterTotal++;
      if (!isBg[y * w + x]) upperOuterHits++;
    }
    for (let x = maxX - Math.round(fgW * 0.2); x <= maxX; x++) {
      upperOuterTotal++;
      if (!isBg[y * w + x]) upperOuterHits++;
    }
  }
  const armsRaisedVPose = upperOuterHits / Math.max(1, upperOuterTotal) > 0.075;

  const sampleZoneRgb = (
    uMin: number,
    uMax: number,
    vMin: number,
    vMax: number,
    filter?: (r: number, g: number, b: number) => boolean
  ): [number, number, number] | null => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const x0 = clamp(Math.round(centerX + uMin * fgH), 0, w - 1);
    const x1 = clamp(Math.round(centerX + uMax * fgH), 0, w - 1);
    const y0 = clamp(Math.round(minY + vMin * fgH), 0, h - 1);
    const y1 = clamp(Math.round(minY + vMax * fgH), 0, h - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * w + x;
        if (isBg[idx]) continue;
        const i4 = idx * 4;
        const r = data[i4];
        const g = data[i4 + 1];
        const b = data[i4 + 2];
        if (filter && !filter(r, g, b)) continue;
        rs.push(r);
        gs.push(g);
        bs.push(b);
      }
    }
    if (rs.length < 4) return null;
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const mid = Math.floor(rs.length * 0.5);
    return [rs[mid], gs[mid], bs[mid]];
  };

  const isSkinLike = (r: number, g: number, b: number) => r > g * 1.03 && g > b * 1.01 && r > 105;
  const isNotWhite = (r: number, g: number, b: number) => !(r > 215 && g > 215 && b > 215);

  const skinRgb =
    sampleZoneRgb(-0.045, 0.045, 0.14, 0.24, isSkinLike) ||
    sampleZoneRgb(-0.07, 0.07, 0.62, 0.78, isSkinLike) ||
    [242, 196, 170];
  const blushRgb = mixRgb(skinRgb, [224, 118, 102], 0.42);
  const lipRgb = mixRgb(skinRgb, [205, 102, 96], 0.52);

  const hairRgb =
    sampleZoneRgb(-0.11, 0.11, 0.06, 0.12, (r, g, b) => isNotWhite(r, g, b) && !(r > 170 && g > 125 && b < 70)) ||
    sampleZoneRgb(-0.14, -0.05, 0.10, 0.36, (r, g, b) => isNotWhite(r, g, b) && r + g + b < 460) ||
    [60, 58, 92];
  const hairHiRgb = mixRgb(hairRgb, [232, 224, 244], 0.24);

  const topRgb = sampleZoneRgb(-0.06, 0.06, 0.28, 0.42) || [244, 242, 239];
  const bottomRgb = sampleZoneRgb(-0.08, 0.08, 0.46, 0.55) || [240, 238, 235];
  const shoeRgb = sampleZoneRgb(-0.09, 0.09, 0.92, 0.99) || [245, 244, 242];
  const shoeAccentRgb =
    sampleZoneRgb(-0.09, 0.09, 0.90, 0.95, (r, g, b) => r - Math.max(g, b) > 45) || [184, 37, 42];

  // Auto-detect Anime vs Pixar style
  let fgPixels = 0;
  let darkInkEdges = 0;
  let flatInteriorPixels = 0;
  for (let y = minY + 1; y < maxY - 1; y++) {
    for (let x = minX + 1; x < maxX - 1; x++) {
      const idx = y * w + x;
      if (isBg[idx]) continue;
      fgPixels++;
      const l = gray[idx] * 255;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]) * 255;
      const gy = Math.abs(gray[idx + w] - gray[idx - w]) * 255;
      const grad = gx + gy;
      if (grad > 24 && l < 155) darkInkEdges++;
      if (grad < 9) flatInteriorPixels++;
    }
  }
  const inkRatio = darkInkEdges / Math.max(1, fgPixels);
  const flatRatio = flatInteriorPixels / Math.max(1, fgPixels);
  const detectedStyle: CharacterDNA['style'] =
    inkRatio > 0.025 && flatRatio > 0.42 ? 'anime' : 'pixar';

  // Segment masks & extract pixel-true landmarks
  const seg = segmentAndDetectLandmarks(front, skinRgb, hairRgb, armsRaisedVPose);
  const irisRgb =
    seg.measuredIrisRgb ||
    sampleZoneRgb(-0.055, 0.055, 0.11, 0.17, (r, g, b) => {
      const lum = r * 0.3 + g * 0.59 + b * 0.11;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      return lum > 35 && lum < 175 && sat > 38;
    }) ||
    [184, 104, 26];

  // 48-band front central half-width + signed torso left/right offsets + 24-band leg offsets
  const frontHalfWidth48: number[] = [];
  const torsoLeftOff48: number[] = [];
  const torsoRightOff48: number[] = [];
  const legLeftOuterOff24: number[] = [];
  const legLeftInnerOff24: number[] = [];
  const legRightOuterOff24: number[] = [];
  const legRightInnerOff24: number[] = [];
  const fCxPx = seg.landmarks.centerX * w;
  const fCrotchPx = seg.landmarks.crotchY * h;

  for (let b = 0; b < 48; b++) {
    const y = clamp(Math.round(maxY - ((b + 0.5) / 48) * fgH), 0, h - 1);
    const vNorm = b / 47;
    if (vNorm < 0.45) {
      let lx = Math.round(fCxPx);
      let rx = Math.round(fCxPx);
      for (let x = minX; x <= maxX; x++) {
        if (!isBg[y * w + x]) {
          if (x < lx) lx = x;
          if (x > rx) rx = x;
        }
      }
      frontHalfWidth48.push(((rx - lx) * 0.5) / Math.max(1, fgH));
      torsoLeftOff48.push((rx - fCxPx) / Math.max(1, fgH));
      torsoRightOff48.push((lx - fCxPx) / Math.max(1, fgH));
    } else {
      let lx = Math.round(fCxPx);
      let rx = Math.round(fCxPx);
      const maxSearch = Math.round(fgH * (vNorm > 0.78 ? 0.13 : 0.15));
      const maskSrc = seg.bodyOutfitMask;
      for (let dx = 0; dx <= maxSearch; dx++) {
        const xi = Math.round(fCxPx) - dx;
        if (xi >= 0 && (maskSrc[y * w + xi] || (vNorm > 0.80 && !isBg[y * w + xi]))) lx = xi;
        else if (dx > 6) break;
      }
      for (let dx = 0; dx <= maxSearch; dx++) {
        const xi = Math.round(fCxPx) + dx;
        if (xi < w && (maskSrc[y * w + xi] || (vNorm > 0.80 && !isBg[y * w + xi]))) rx = xi;
        else if (dx > 6) break;
      }
      frontHalfWidth48.push(((rx - lx) * 0.5) / Math.max(1, fgH));
      torsoLeftOff48.push((rx - fCxPx) / Math.max(1, fgH));
      torsoRightOff48.push((lx - fCxPx) / Math.max(1, fgH));
    }
  }

  // Track true thigh gap center across all 24 bands so right thigh never clips across fCxPx!
  let runningGapCx = fCxPx;
  const rawGapProbeY = clamp(Math.round(maxY - 0.65 * Math.max(20, maxY - fCrotchPx)), 0, h - 1);
  {
    const runs: Array<{ s: number; e: number; len: number }> = [];
    let curS = -1;
    const x0 = Math.max(0, Math.round(fCxPx - fgH * 0.18));
    const x1 = Math.min(w - 1, Math.round(fCxPx + fgH * 0.18));
    for (let x = x0; x <= x1; x++) {
      if (!isBg[rawGapProbeY * w + x]) {
        if (curS < 0) curS = x;
      } else if (curS >= 0) {
        if (x - curS >= 3) runs.push({ s: curS, e: x - 1, len: x - curS });
        curS = -1;
      }
    }
    if (curS >= 0 && x1 + 1 - curS >= 3) runs.push({ s: curS, e: x1, len: x1 + 1 - curS });
    if (runs.length >= 2) {
      runs.sort((a, b) => b.len - a.len);
      const rA = runs[0].s < runs[1].s ? runs[0] : runs[1];
      const rB = runs[0].s < runs[1].s ? runs[1] : runs[0];
      runningGapCx = (rA.e + rB.s) * 0.5;
    }
  }

  for (let b = 0; b < 24; b++) {
    const t = (b + 0.5) / 24;
    const y = clamp(Math.round(maxY - t * Math.max(20, maxY - fCrotchPx)), 0, h - 1);
    const x0 = Math.max(0, Math.round(fCxPx - fgH * 0.18));
    const x1 = Math.min(w - 1, Math.round(fCxPx + fgH * 0.18));
    const runs: Array<{ s: number; e: number; len: number }> = [];
    let curS = -1;
    for (let x = x0; x <= x1; x++) {
      if (!isBg[y * w + x]) {
        if (curS < 0) curS = x;
      } else if (curS >= 0) {
        if (x - curS >= 2) runs.push({ s: curS, e: x - 1, len: x - curS });
        curS = -1;
      }
    }
    if (curS >= 0 && x1 + 1 - curS >= 2) runs.push({ s: curS, e: x1, len: x1 + 1 - curS });

    let splitX = runningGapCx;
    if (runs.length >= 2) {
      runs.sort((a, b) => b.len - a.len);
      const rA = runs[0].s < runs[1].s ? runs[0] : runs[1];
      const rB = runs[0].s < runs[1].s ? runs[1] : runs[0];
      splitX = (rA.e + rB.s) * 0.5;
      runningGapCx = runningGapCx * 0.35 + splitX * 0.65;
    }

    const scanLegSide = (dir: 1 | -1): [number, number] => {
      let innerX = -1;
      let outerX = -1;
      const limit = Math.round(fgH * 0.18);
      for (let dx = 1; dx <= limit; dx++) {
        const xi = Math.round(splitX) + dir * dx;
        if (xi < 0 || xi >= w) break;
        if (!isBg[y * w + xi]) {
          if (innerX < 0) innerX = xi;
          outerX = xi;
        } else if (outerX >= 0) {
          break;
        }
      }
      if (innerX < 0 || Math.abs(outerX - innerX) < 3) {
        return [dir * 0.055, dir * 0.012];
      }
      return [(outerX - fCxPx) / fgH, (innerX - fCxPx) / fgH];
    };
    const [lo, li] = scanLegSide(1);
    const [ro, ri] = scanLegSide(-1);
    legLeftOuterOff24.push(lo);
    legLeftInnerOff24.push(li);
    legRightOuterOff24.push(ro);
    legRightInnerOff24.push(ri);
  }

  // Optional Pose 2 (Side 90°), Pose 3 (Back 180°), Pose 4 (3/4 or extra)
  let sideView: CapturedViewGrid | undefined;
  let backView: CapturedViewGrid | undefined;
  let pose4View: CapturedViewGrid | undefined;
  let sideDepthSpan48: number[] | undefined;
  let sideFrontOffset48: number[] | undefined;

  if (sideImageUrl) {
    try {
      const sideExt = await extractHighResViewGrid(sideImageUrl, 440, false);
      sideView = sideExt.grid;
      const sFgH = Math.max(1, sideView.maxY - sideView.minY);
      // Anchor side spine center cleanly at waist/pelvis (v=0.42..0.58) so raised arms never shift torso center!
      let sumCx = 0;
      let cntCx = 0;
      for (let y = Math.round(sideView.maxY - sFgH * 0.58); y <= Math.round(sideView.maxY - sFgH * 0.42); y++) {
        let lx = sideView.w;
        let rx = 0;
        for (let x = sideView.minX; x <= sideView.maxX; x++) {
          if (!sideView.isBg[y * sideView.w + x]) {
            if (x < lx) lx = x;
            if (x > rx) rx = x;
          }
        }
        if (rx > lx) {
          sumCx += (lx + rx) * 0.5;
          cntCx++;
        }
      }
      const sTorsoCx = cntCx > 0 ? sumCx / cntCx : (sideView.minX + sideView.maxX) * 0.5;
      const rawSpan: number[] = [];
      const rawFront: number[] = [];
      for (let b = 0; b < 48; b++) {
        const y = clamp(Math.round(sideView.maxY - ((b + 0.5) / 48) * sFgH), 0, sideView.h - 1);
        const vNorm = b / 47;
        const maxReach = Math.round(sFgH * (vNorm < 0.08 ? 0.14 : vNorm > 0.78 ? 0.14 : 0.105));
        // Find seed nearest sTorsoCx
        let seedX = Math.round(sTorsoCx);
        if (sideView.isBg[y * sideView.w + seedX]) {
          for (let d = 1; d <= Math.round(sFgH * 0.06); d++) {
            if (seedX - d >= 0 && !sideView.isBg[y * sideView.w + seedX - d]) {
              seedX = seedX - d;
              break;
            }
            if (seedX + d < sideView.w && !sideView.isBg[y * sideView.w + seedX + d]) {
              seedX = seedX + d;
              break;
            }
          }
        }
        let lx = seedX;
        let rx = seedX;
        let gapL = 0;
        for (let dx = 1; dx <= maxReach; dx++) {
          const xi = seedX - dx;
          if (xi < 0) break;
          if (!sideView.isBg[y * sideView.w + xi]) {
            lx = xi;
            gapL = 0;
          } else if (++gapL >= 3) break;
        }
        let gapR = 0;
        for (let dx = 1; dx <= maxReach; dx++) {
          const xi = seedX + dx;
          if (xi >= sideView.w) break;
          if (!sideView.isBg[y * sideView.w + xi]) {
            rx = xi;
            gapR = 0;
          } else if (++gapR >= 3) break;
        }
        if (rx > lx) {
          rawSpan.push(clamp((rx - lx) / sFgH, 0.04, 0.22));
          rawFront.push((sTorsoCx - lx) / sFgH);
        } else {
          rawSpan.push(0.08);
          rawFront.push(0.04);
        }
      }
      // 3-pass binomial smoothing so zero step jumps occur at waist or shoulders
      const smoothArr = (arr: number[]): number[] => {
        let cur = arr.slice();
        for (let p = 0; p < 3; p++) {
          const nxt = cur.slice();
          for (let i = 1; i < cur.length - 1; i++) {
            nxt[i] = cur[i - 1] * 0.25 + cur[i] * 0.5 + cur[i + 1] * 0.25;
          }
          cur = nxt;
        }
        return cur;
      };
      sideDepthSpan48 = smoothArr(rawSpan);
      sideFrontOffset48 = smoothArr(rawFront);
    } catch {
      sideView = undefined;
    }
  }

  if (backImageUrl) {
    try {
      const backExt = await extractHighResViewGrid(backImageUrl, 440, true);
      backView = backExt.grid;
    } catch {
      backView = undefined;
    }
  }

  if (pose4ImageUrl) {
    try {
      const p4Ext = await extractHighResViewGrid(pose4ImageUrl, 440, true);
      pose4View = p4Ext.grid;
    } catch {
      pose4View = undefined;
    }
  }

  // Inferno Depth Preview + numeric EDT & Depth fields (for conflict testing!)
  const edtField = new Float32Array(w * h);
  const depthField = new Float32Array(w * h);
  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = w;
  depthCanvas.height = h;
  const dpCtx = depthCanvas.getContext('2d')!;
  const dpImg = dpCtx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const bandIdx = clamp(Math.floor(((maxY - y) / Math.max(1, fgH)) * 47), 0, 47);
    const sideBoost = sideDepthSpan48 ? clamp(sideDepthSpan48[bandIdx] * 5.2, 0.35, 1.25) : 0.85;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const i4 = idx * 4;
      if (isBg[idx]) {
        dpImg.data[i4] = 10;
        dpImg.data[i4 + 1] = 7;
        dpImg.data[i4 + 2] = 24;
        dpImg.data[i4 + 3] = 255;
      } else {
        const normEdt = Math.sqrt(clamp(distToBg[idx] / Math.max(8, maxDist * 0.82), 0, 1));
        const depthVal = clamp(0.18 + normEdt * 0.62 * sideBoost + gray[idx] * 0.22, 0, 1);
        edtField[idx] = normEdt;
        depthField[idx] = depthVal;
        const [dr, dg, db] = sampleInfernoRgb(depthVal);
        dpImg.data[i4] = dr;
        dpImg.data[i4 + 1] = dg;
        dpImg.data[i4 + 2] = db;
        dpImg.data[i4 + 3] = 255;
      }
    }
  }
  dpCtx.putImageData(dpImg, 0, 0);

  const poseCount = 1 + (sideView ? 1 : 0) + (backView ? 1 : 0) + (pose4View ? 1 : 0);

  return {
    imageUrl,
    sideImageUrl,
    backImageUrl,
    pose4ImageUrl,
    poseCount,
    width: img.width,
    height: img.height,
    maskPreviewUrl: maskCanvas.toDataURL('image/png'),
    dogPreviewUrl: dogCanvas.toDataURL('image/png'),
    depthPreviewUrl: depthCanvas.toDataURL('image/png'),
    detectedStyle,
    profiles: {
      frontHalfWidth48,
      torsoLeftOff48,
      torsoRightOff48,
      legLeftOuterOff24,
      legLeftInnerOff24,
      legRightOuterOff24,
      legRightInnerOff24,
      isSkirtLower: seg.landmarks.crotchY > seg.landmarks.pelvisY + 0.09,
      sideDepthSpan48,
      sideFrontOffset48,
      hasSideView: Boolean(sideView),
      hasBackView: Boolean(backView),
      hasPose4View: Boolean(pose4View),
    },
    bbox: {
      minX: minX / w,
      maxX: maxX / w,
      minY: minY / h,
      maxY: maxY / h,
    },
    armsRaisedVPose,
    headHeightRatio: clamp((seg.landmarks.chinY - seg.landmarks.crownY) / Math.max(0.1, (maxY - minY) / h), 0.11, 0.24),
    palette: {
      background: rgbToHex(bgR, bgG, bgB),
      skin: rgbToHex(skinRgb[0], skinRgb[1], skinRgb[2]),
      blush: rgbToHex(blushRgb[0], blushRgb[1], blushRgb[2]),
      lip: rgbToHex(lipRgb[0], lipRgb[1], lipRgb[2]),
      hair: rgbToHex(hairRgb[0], hairRgb[1], hairRgb[2]),
      hairHighlight: rgbToHex(hairHiRgb[0], hairHiRgb[1], hairHiRgb[2]),
      iris: rgbToHex(irisRgb[0], irisRgb[1], irisRgb[2]),
      top: rgbToHex(topRgb[0], topRgb[1], topRgb[2]),
      bottom: rgbToHex(bottomRgb[0], bottomRgb[1], bottomRgb[2]),
      shoe: rgbToHex(shoeRgb[0], shoeRgb[1], shoeRgb[2]),
      shoeAccent: rgbToHex(shoeAccentRgb[0], shoeAccentRgb[1], shoeAccentRgb[2]),
    },
    widthProfile,
    views: {
      front,
      side: sideView,
      back: backView,
      pose4: pose4View,
    },
    geometryData: {
      bodyOutfitMask: seg.bodyOutfitMask,
      skinBodyMask: seg.skinBodyMask,
      hairMask: seg.hairMask,
      hairFrontMask: seg.hairFrontMask,
      hairBackMask: seg.hairBackMask,
      accessoryMask: seg.accessoryMask,
      faceMask: seg.faceMask,
      topMask: seg.topMask,
      bottomMask: seg.bottomMask,
      dogField,
      edtField,
      depthField,
      landmarks: seg.landmarks,
    },
  };
}

/**
 * Pure-buffer front-pose capture (zero DOM dependency) so offline visual audits
 * execute the EXACT same segmentation, DoG, Depth, and Landmarker pipeline as the browser.
 */
export function analyzeFrontRgbaForTest(
  w: number,
  h: number,
  rgba: Uint8ClampedArray,
  imageUrl = 'front-test'
): ReferenceCaptureResult {
  const frontExt = buildViewGridFromRgba(w, h, rgba, true);
  const { grid: front, bgR, bgG, bgB, maxDist } = frontExt;
  const { isBg, minX, maxX, minY, maxY, distToBg } = front;

  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const i4 = i * 4;
    gray[i] = (rgba[i4] * 0.299 + rgba[i4 + 1] * 0.587 + rgba[i4 + 2] * 0.114) / 255;
  }

  const blur1D = (src: Float32Array, radius: number): Float32Array => {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const denom = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += src[row + clamp(x + k, 0, w - 1)];
        tmp[row + x] = sum / denom;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += tmp[clamp(y + k, 0, h - 1) * w + x];
        out[y * w + x] = sum / denom;
      }
    }
    return out;
  };
  const gFine = blur1D(gray, 1);
  const gCoarse = blur1D(gray, 3);
  const dogField = new Float32Array(w * h);
  const edtField = new Float32Array(w * h);
  const depthField = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!isBg[i]) {
      dogField[i] = Math.min(1, Math.abs(gFine[i] - gCoarse[i]) * 7.5);
      const normEdt = Math.sqrt(clamp(distToBg[i] / Math.max(8, maxDist * 0.82), 0, 1));
      edtField[i] = normEdt;
      depthField[i] = clamp(0.18 + normEdt * 0.62 * 0.85 + gray[i] * 0.22, 0, 1);
    }
  }

  const fgH = Math.max(1, maxY - minY);
  const fgW = Math.max(1, maxX - minX);
  const centerX = Math.round((minX + maxX) * 0.5);

  let upperOuterHits = 0;
  let upperOuterTotal = 0;
  for (let y = Math.round(minY + fgH * 0.02); y <= Math.round(minY + fgH * 0.22); y++) {
    for (let x = minX; x <= minX + Math.round(fgW * 0.2); x++) {
      upperOuterTotal++;
      if (!isBg[y * w + x]) upperOuterHits++;
    }
    for (let x = maxX - Math.round(fgW * 0.2); x <= maxX; x++) {
      upperOuterTotal++;
      if (!isBg[y * w + x]) upperOuterHits++;
    }
  }
  const armsRaisedVPose = upperOuterHits / Math.max(1, upperOuterTotal) > 0.075;

  const sampleZoneRgb = (
    uMin: number,
    uMax: number,
    vMin: number,
    vMax: number,
    filter?: (r: number, g: number, b: number) => boolean
  ): [number, number, number] | null => {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const x0 = clamp(Math.round(centerX + uMin * fgH), 0, w - 1);
    const x1 = clamp(Math.round(centerX + uMax * fgH), 0, w - 1);
    const y0 = clamp(Math.round(minY + vMin * fgH), 0, h - 1);
    const y1 = clamp(Math.round(minY + vMax * fgH), 0, h - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * w + x;
        if (isBg[idx]) continue;
        const i4 = idx * 4;
        const r = rgba[i4], g = rgba[i4 + 1], b = rgba[i4 + 2];
        if (filter && !filter(r, g, b)) continue;
        rs.push(r); gs.push(g); bs.push(b);
      }
    }
    if (rs.length < 4) return null;
    rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
    const m = Math.floor(rs.length * 0.5);
    return [rs[m], gs[m], bs[m]];
  };

  const isSkinLike = (r: number, g: number, b: number) => r > g * 1.03 && g > b * 1.01 && r > 105;
  const isNotWhite = (r: number, g: number, b: number) => !(r > 215 && g > 215 && b > 215);
  const skinRgb =
    sampleZoneRgb(-0.045, 0.045, 0.14, 0.24, isSkinLike) ||
    sampleZoneRgb(-0.07, 0.07, 0.62, 0.78, isSkinLike) ||
    [242, 196, 170];
  const blushRgb = mixRgb(skinRgb, [224, 118, 102], 0.42);
  const lipRgb = mixRgb(skinRgb, [205, 102, 96], 0.52);
  const hairRgb =
    sampleZoneRgb(-0.11, 0.11, 0.06, 0.12, (r, g, b) => isNotWhite(r, g, b) && !(r > 170 && g > 125 && b < 70)) ||
    [60, 58, 92];
  const hairHiRgb = mixRgb(hairRgb, [232, 224, 244], 0.24);
  const topRgb = sampleZoneRgb(-0.06, 0.06, 0.28, 0.42) || [45, 85, 166];
  const bottomRgb = sampleZoneRgb(-0.08, 0.08, 0.46, 0.55) || [48, 68, 94];

  const seg = segmentAndDetectLandmarks(front, skinRgb, hairRgb, armsRaisedVPose);
  const irisRgb = seg.measuredIrisRgb || [210, 152, 34];

  return {
    imageUrl,
    poseCount: 1,
    width: w,
    height: h,
    maskPreviewUrl: '',
    dogPreviewUrl: '',
    depthPreviewUrl: '',
    detectedStyle: 'anime',
    profiles: {
      frontHalfWidth48: new Array(48).fill(0.08),
      hasSideView: false,
      hasBackView: false,
    },
    bbox: { minX: minX / w, maxX: maxX / w, minY: minY / h, maxY: maxY / h },
    armsRaisedVPose,
    headHeightRatio: clamp((seg.landmarks.chinY - seg.landmarks.crownY) / Math.max(0.1, fgH / h), 0.11, 0.24),
    palette: {
      background: rgbToHex(bgR, bgG, bgB),
      skin: rgbToHex(skinRgb[0], skinRgb[1], skinRgb[2]),
      blush: rgbToHex(blushRgb[0], blushRgb[1], blushRgb[2]),
      lip: rgbToHex(lipRgb[0], lipRgb[1], lipRgb[2]),
      hair: rgbToHex(hairRgb[0], hairRgb[1], hairRgb[2]),
      hairHighlight: rgbToHex(hairHiRgb[0], hairHiRgb[1], hairHiRgb[2]),
      iris: rgbToHex(irisRgb[0], irisRgb[1], irisRgb[2]),
      top: rgbToHex(topRgb[0], topRgb[1], topRgb[2]),
      bottom: rgbToHex(bottomRgb[0], bottomRgb[1], bottomRgb[2]),
      shoe: rgbToHex(skinRgb[0], skinRgb[1], skinRgb[2]),
      shoeAccent: rgbToHex(topRgb[0], topRgb[1], topRgb[2]),
    },
    widthProfile: new Array(10).fill(0.1),
    views: { front },
    geometryData: {
      bodyOutfitMask: seg.bodyOutfitMask,
      skinBodyMask: seg.skinBodyMask,
      hairMask: seg.hairMask,
      hairFrontMask: seg.hairFrontMask,
      hairBackMask: seg.hairBackMask,
      accessoryMask: seg.accessoryMask,
      faceMask: seg.faceMask,
      topMask: seg.topMask,
      bottomMask: seg.bottomMask,
      dogField,
      edtField,
      depthField,
      landmarks: seg.landmarks,
    },
  };
}
