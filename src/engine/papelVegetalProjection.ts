import type {
  ProceduralHeadGuidePolyline,
  ProceduralHeadLandmarks,
  ProceduralHeadResult,
} from './proceduralHeadEngine';
import type { FacePoly, Vertex3D } from './types';

/**
 * papelVegetalProjection.ts
 *
 * Real 2D Papel Vegetal Contour Extraction + Orthographic 3D Mesh Projection Engine:
 *  1. Extracts clean 2D contour envelopes (Front silhouette + inner legs + skin jawline,
 *     and Side 90° anterior/posterior depth profiles) directly from the orthographic sheet
 *     or custom user-uploaded images.
 *  2. Integrates user-drawn Papel Vegetal pen strokes (from MiniStudioTracingPanel) directly
 *     into the target contour profile.
 *  3. Projects the 2D Papel Vegetal contours onto the genuine `proceduralHeadEngine.ts`
 *     diagonal-losango edge-loop mesh (`HalfHeadBuilder` triangles, NM:0, Norm:0, Bordas:0),
 *     preserving 100% of orbital cavities, welded ears, 5-finger hands, and 5-toe feet!
 */

export interface PapelVegetalStroke {
  points: Array<[number, number]>; // normalized [u, v] in 0..1
  color: string;
  width: number;
  mirror: boolean;
}

export interface PapelVegetalProfile {
  sourceLabel: string;
  sliceCount: number;
  /** Crown-to-floor Front half-width of torso/neck/pelvis in studio units (~figH = 470.4) */
  torsoHalfW: Float32Array;
  /** Crown-to-neck Front skin half-width (separates face jawline & neck from hair silhouette) */
  skinHeadHalfW: Float32Array;
  /** Leg inner X (from midline X=0) and outer X for Front legs (t = 0.44..1.0) */
  legInnerX: Float32Array;
  legOuterX: Float32Array;
  /** Side 90° anterior (+Z) and posterior (-Z) depth relative to plumb-line Z=0 */
  sideFrontZ: Float32Array;
  sideBackZ: Float32Array;
  /** Detected crown-to-chin ratio in figure height (approx 0.145) */
  headHeightRatio: number;
  /** Extracted 2D contour polylines in normalized [0..1, 0..1] crop coordinates */
  frontOutlineR: Array<[number, number]>;
  frontInnerLegR: Array<[number, number]>;
  sideOutlineFront: Array<[number, number]>;
  sideOutlineBack: Array<[number, number]>;
  /** Reference crop bounds so 2D Panel & 3D Ortho Cage match 1:1 */
  frontSpan: { uMid: number; vTop: number; vBot: number; hFrac: number; wFrac: number };
  sideSpan: { uMid: number; vTop: number; vBot: number; hFrac: number; wFrac: number };
}

const SLICE_COUNT = 64;
const REF_FIG_HEIGHT = 470.4; // Matches ProceduralHeadResult crown (+40.4) to floor (-430.0)

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function isBgPixel(r: number, g: number, b: number, a: number): boolean {
  if (a < 64) return true;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  // Light neutral gray sheet backdrop (ignore cyan horizontal alignment rules too!)
  if (r > 186 && g > 186 && b > 186 && maxC - minC < 18) return true;
  if (b > r + 14 && g > r + 8 && r > 150 && g > 185 && b > 192) return true;
  return false;
}

function isSkinPixel(r: number, g: number, b: number, a: number): boolean {
  if (a < 100) return false;
  return r > 165 && g > 120 && b > 95 && r - b > 16 && r - g > 6;
}

function smoothCurve(arr: Float32Array, passes = 2): void {
  const n = arr.length;
  const tmp = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    tmp.set(arr);
    for (let i = 1; i < n - 1; i++) {
      arr[i] = tmp[i - 1] * 0.24 + tmp[i] * 0.52 + tmp[i + 1] * 0.24;
    }
  }
}

function sampleCurve(arr: Float32Array, tNorm: number): number {
  const n = arr.length;
  const f = clamp(tNorm, 0, 1) * (n - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(n - 1, i0 + 1);
  return lerp(arr[i0], arr[i1], f - i0);
}

/**
 * Creates a clean fallback analytical profile matching `short_hair_turnaround_1796506621851.jpg`
 * before async image pixels finish decoding (so Frame 0 is already cleanly calibrated).
 */
export function createDefaultShortHairProfile(): PapelVegetalProfile {
  const torsoHalfW = new Float32Array(SLICE_COUNT);
  const skinHeadHalfW = new Float32Array(SLICE_COUNT);
  const legInnerX = new Float32Array(SLICE_COUNT);
  const legOuterX = new Float32Array(SLICE_COUNT);
  const sideFrontZ = new Float32Array(SLICE_COUNT);
  const sideBackZ = new Float32Array(SLICE_COUNT);

  const frontOutlineR: Array<[number, number]> = [];
  const frontInnerLegR: Array<[number, number]> = [];
  const sideOutlineFront: Array<[number, number]> = [];
  const sideOutlineBack: Array<[number, number]> = [];

  for (let i = 0; i < SLICE_COUNT; i++) {
    const t = i / (SLICE_COUNT - 1); // 0 = crown, 1 = ground
    // Head skin profile (t = 0..0.14)
    if (t <= 0.145) {
      const u = t / 0.145;
      skinHeadHalfW[i] =
        u < 0.45
          ? lerp(10, 23.2, Math.sin((u / 0.45) * Math.PI * 0.5))
          : lerp(23.2, 7.2, Math.pow((u - 0.45) / 0.55, 1.35));
    } else {
      skinHeadHalfW[i] = 11.4;
    }

    // Neck -> Shoulders -> Bust -> Waist -> Pelvis
    if (t < 0.185) {
      torsoHalfW[i] = 11.8;
    } else if (t < 0.24) {
      const u = (t - 0.185) / 0.055;
      torsoHalfW[i] = lerp(12.2, 34.0, Math.pow(u, 0.72));
    } else if (t < 0.34) {
      const u = (t - 0.24) / 0.10;
      torsoHalfW[i] = lerp(33.5, 22.8, u);
    } else if (t < 0.46) {
      const u = (t - 0.34) / 0.12;
      torsoHalfW[i] = lerp(22.8, 36.8, Math.sin(u * Math.PI * 0.5));
    } else {
      torsoHalfW[i] = 36.8;
    }

    // Legs (t = 0.44..1.0)
    if (t >= 0.44) {
      const u = (t - 0.44) / 0.56; // 0 = crotch, 1 = sole
      legInnerX[i] =
        u < 0.25 ? lerp(2.2, 8.8, u / 0.25) : u < 0.85 ? lerp(8.8, 13.8, (u - 0.25) / 0.60) : 13.4;
      legOuterX[i] =
        u < 0.42
          ? lerp(37.2, 27.6, u / 0.42) // thigh to knee
          : u < 0.68
          ? lerp(27.6, 30.8, Math.sin(((u - 0.42) / 0.26) * Math.PI * 0.5)) // calf swell
          : lerp(30.8, 25.0, (u - 0.68) / 0.32); // ankle
    }

    // Side 90° Depth (+Z front, -Z back)
    if (t <= 0.145) {
      const u = t / 0.145;
      const crownR = Math.sin(clamp(u, 0.04, 0.96) * Math.PI);
      sideFrontZ[i] = lerp(18.0, 26.5, crownR) + (u > 0.52 && u < 0.72 ? 5.2 : 0);
      sideBackZ[i] = -lerp(18.0, 31.0, crownR);
    } else if (t < 0.185) {
      sideFrontZ[i] = 10.5;
      sideBackZ[i] = -14.5;
    } else if (t < 0.34) {
      const u = (t - 0.185) / 0.155;
      sideFrontZ[i] = lerp(11.0, 17.5, Math.sin(u * Math.PI)) - (u > 0.7 ? (u - 0.7) * 14 : 0);
      sideBackZ[i] = lerp(-15.5, -21.0, Math.sin(u * Math.PI * 0.8));
    } else if (t < 0.46) {
      const u = (t - 0.34) / 0.12;
      sideFrontZ[i] = lerp(13.2, 14.5, u);
      sideBackZ[i] = lerp(-17.0, -25.8, Math.sin(u * Math.PI * 0.72));
    } else {
      const u = (t - 0.46) / 0.54;
      sideFrontZ[i] = u < 0.42 ? lerp(14.5, 6.5, u / 0.42) : u < 0.88 ? lerp(6.5, -5.0, (u - 0.42) / 0.46) : lerp(-5.0, 29.0, (u - 0.88) / 0.12);
      sideBackZ[i] = u < 0.45 ? lerp(-24.0, -19.5, u / 0.45) : u < 0.68 ? lerp(-19.5, -28.5, (u - 0.45) / 0.23) : lerp(-28.5, -25.5, (u - 0.68) / 0.32);
    }

    const hwNorm = (t >= 0.46 ? legOuterX[i] : t < 0.15 ? skinHeadHalfW[i] : torsoHalfW[i]) / REF_FIG_HEIGHT;
    frontOutlineR.push([0.5 + hwNorm, t]);
    if (t >= 0.46) {
      frontInnerLegR.push([0.5 + legInnerX[i] / REF_FIG_HEIGHT, t]);
    }
    sideOutlineFront.push([0.5 - sideFrontZ[i] / REF_FIG_HEIGHT, t]);
    sideOutlineBack.push([0.5 - sideBackZ[i] / REF_FIG_HEIGHT, t]);
  }

  return {
    sourceLabel: 'Turnaround Cabelo Curto (Calibração Ortográfica)',
    sliceCount: SLICE_COUNT,
    torsoHalfW,
    skinHeadHalfW,
    legInnerX,
    legOuterX,
    sideFrontZ,
    sideBackZ,
    headHeightRatio: 0.145,
    frontOutlineR,
    frontInnerLegR,
    sideOutlineFront,
    sideOutlineBack,
    frontSpan: { uMid: 0.5, vTop: 0.02, vBot: 0.98, hFrac: 0.96, wFrac: 0.45 },
    sideSpan: { uMid: 0.5, vTop: 0.02, vBot: 0.98, hFrac: 0.96, wFrac: 0.25 },
  };
}

/**
 * Extracts genuine 2D orthographic contour silhouettes from the turnaround sheet (or custom Front/Side images)
 * using canvas pixel scanning in a `willReadFrequently` offscreen canvas.
 */
export function extractPapelVegetalProfileFromImages(
  frontSource: { img: HTMLImageElement; crop?: [number, number, number, number] },
  sideSource: { img: HTMLImageElement; crop?: [number, number, number, number] },
  sourceLabel = 'Papel Vegetal Auto-Traçado (2D → 3D)'
): PapelVegetalProfile {
  const base = createDefaultShortHairProfile();
  base.sourceLabel = sourceLabel;

  const analyzeRegion = (
    img: HTMLImageElement,
    crop: [number, number, number, number] | undefined,
    isSide: boolean
  ) => {
    const natW = img.naturalWidth || 1024;
    const natH = img.naturalHeight || 1024;
    const [cx, cy, cw, ch] = crop ?? [0, 0, 1, 1];
    const sx = Math.round(cx * natW);
    const sy = Math.round(cy * natH);
    const sw = Math.max(32, Math.round(cw * natW));
    const sh = Math.max(32, Math.round(ch * natH));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    let minY = sh;
    let maxY = 0;
    let minX = sw;
    let maxX = 0;
    for (let y = 2; y < sh - 2; y++) {
      // Detect solid ground baseline near bottom
      if (y > sh * 0.92) {
        let darkCount = 0;
        for (let x = 2; x < sw - 2; x += 2) {
          const i4 = (y * sw + x) * 4;
          if (data[i4] < 95 && data[i4 + 1] < 95 && data[i4 + 2] < 95 && data[i4 + 3] > 180) {
            darkCount++;
          }
        }
        if (darkCount > sw * 0.18) {
          maxY = Math.max(maxY, y);
          break;
        }
      }
      for (let x = 2; x < sw - 2; x++) {
        const i4 = (y * sw + x) * 4;
        if (!isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3])) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxY <= minY + 40) return null;

    const figH = maxY - minY;
    // Measure exact vertical symmetry axis / plumb-line in torso & head band
    let sumMid = 0;
    let cntMid = 0;
    const y0Mid = minY + Math.round(figH * (isSide ? 0.24 : 0.05));
    const y1Mid = minY + Math.round(figH * (isSide ? 0.72 : 0.38));
    for (let y = y0Mid; y <= y1Mid; y += 2) {
      let rMin = sw;
      let rMax = 0;
      for (let x = minX; x <= maxX; x++) {
        const i4 = (y * sw + x) * 4;
        if (!isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3])) {
          if (x < rMin) rMin = x;
          if (x > rMax) rMax = x;
        }
      }
      if (rMax > rMin + 6) {
        sumMid += (rMin + rMax) * 0.5;
        cntMid++;
      }
    }
    const midX = cntMid > 0 ? sumMid / cntMid : (minX + maxX) * 0.5;
    return { data, sw, sh, minY, maxY, figH, midX, minX, maxX };
  };

  // --- A. FRONT VIEW EXTRACTION ---
  const frontScan = analyzeRegion(frontSource.img, frontSource.crop, false);
  if (frontScan) {
    const { data, sw, minY, figH, midX, sh } = frontScan;
    const scaleTo3D = REF_FIG_HEIGHT / figH;
    const outOutlineR: Array<[number, number]> = [];
    const outInnerLegR: Array<[number, number]> = [];

    for (let i = 0; i < SLICE_COUNT; i++) {
      const t = i / (SLICE_COUNT - 1);
      const y = clamp(Math.round(minY + t * figH), 0, sh - 1);

      // Measure central body contour stopping at first background gap outward from midX
      let torsoR = Math.round(midX);
      let hitSolid = false;
      let gapRun = 0;
      const maxTorsoLimit = Math.round(midX + figH * 0.16);
      for (let x = Math.round(midX); x < Math.min(sw - 1, maxTorsoLimit); x++) {
        const i4 = (y * sw + x) * 4;
        const bg = isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3]);
        if (!bg) {
          hitSolid = true;
          gapRun = 0;
          torsoR = x;
        } else if (hitSolid) {
          gapRun++;
          // Stop once we clear into the empty gap between ribcage/hips and A-pose arms!
          if (gapRun >= 3) break;
        } else if (x - midX > figH * 0.045) {
          // Empty gap between legs at midline -> break to leg scan
          break;
        }
      }

      // Skin-hue scan on head & neck (finds jawline inside dark bob hair!)
      if (t <= 0.19) {
        let maxSkinR = 0;
        const limitHead = Math.round(midX + figH * 0.09);
        for (let x = Math.round(midX); x < Math.min(sw - 1, limitHead); x++) {
          const i4 = (y * sw + x) * 4;
          if (isSkinPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3])) {
            maxSkinR = Math.max(maxSkinR, x - midX);
          }
        }
        if (maxSkinR > 2) {
          base.skinHeadHalfW[i] = clamp(maxSkinR * scaleTo3D, 6.5, 29.0);
        }
      }

      if (t >= 0.14 && t < 0.46 && hitSolid) {
        base.torsoHalfW[i] = clamp((torsoR - midX) * scaleTo3D, 9.5, 44.0);
        outOutlineR.push([torsoR / sw, y / sh]);
      }

      // Legs scan on +X half (ignore A-pose hands further out by stopping around 0.115 * figH)
      if (t >= 0.45) {
        const scanEnd = Math.min(sw - 1, Math.round(midX + figH * 0.112));
        let inX = -1;
        let outX = -1;
        let legGap = 0;
        for (let x = Math.round(midX + 1); x <= scanEnd; x++) {
          const i4 = (y * sw + x) * 4;
          const bg = isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3]);
          if (!bg) {
            if (inX < 0) inX = x;
            outX = x;
            legGap = 0;
          } else if (inX >= 0) {
            legGap++;
            if (legGap >= 4) break;
          }
        }
        if (inX >= 0 && outX > inX) {
          base.legInnerX[i] = clamp((inX - midX) * scaleTo3D, 1.5, 22.0);
          base.legOuterX[i] = clamp((outX - midX) * scaleTo3D, base.legInnerX[i] + 6, 44.0);
          outOutlineR.push([outX / sw, y / sh]);
          outInnerLegR.push([inX / sw, y / sh]);
        }
      } else if (t < 0.14) {
        const hwPx = base.skinHeadHalfW[i] / scaleTo3D;
        outOutlineR.push([(midX + hwPx) / sw, y / sh]);
      }
    }

    smoothCurve(base.torsoHalfW, 2);
    smoothCurve(base.skinHeadHalfW, 2);
    smoothCurve(base.legInnerX, 2);
    smoothCurve(base.legOuterX, 2);
    if (outOutlineR.length > 8) base.frontOutlineR = outOutlineR;
    if (outInnerLegR.length > 6) base.frontInnerLegR = outInnerLegR;
    base.frontSpan = {
      uMid: midX / sw,
      vTop: minY / sh,
      vBot: (minY + figH) / sh,
      hFrac: figH / sh,
      wFrac: (frontScan.maxX - frontScan.minX) / sw,
    };
  }

  // --- B. SIDE 90° VIEW EXTRACTION (nose pointing LEFT in image -> +Z in 3D!) ---
  const sideScan = analyzeRegion(sideSource.img, sideSource.crop, true);
  if (sideScan) {
    const { data, sw, minY, figH, midX, sh } = sideScan;
    const scaleTo3D = REF_FIG_HEIGHT / figH;
    const outFront: Array<[number, number]> = [];
    const outBack: Array<[number, number]> = [];

    // Use torso center around pelvis/ribcage as stable Z=0 reference plumb-line
    let sumSpineX = 0;
    let cntSpine = 0;
    for (let y = Math.round(minY + figH * 0.22); y <= Math.round(minY + figH * 0.72); y += 2) {
      let lX = sw;
      let rX = 0;
      for (let x = 2; x < sw - 2; x++) {
        const i4 = (y * sw + x) * 4;
        if (!isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3])) {
          if (x < lX) lX = x;
          if (x > rX) rX = x;
        }
      }
      if (rX > lX + 4) {
        sumSpineX += (lX + rX) * 0.5;
        cntSpine++;
      }
    }
    const plumbX = cntSpine > 0 ? sumSpineX / cntSpine : midX;

    for (let i = 0; i < SLICE_COUNT; i++) {
      const t = i / (SLICE_COUNT - 1);
      const y = clamp(Math.round(minY + t * figH), 0, sh - 1);
      let leftX = sw;
      let rightX = 0;
      for (let x = 2; x < sw - 2; x++) {
        const i4 = (y * sw + x) * 4;
        if (!isBgPixel(data[i4], data[i4 + 1], data[i4 + 2], data[i4 + 3])) {
          if (x < leftX) leftX = x;
          if (x > rightX) rightX = x;
        }
      }
      if (rightX > leftX + 3) {
        // Note: in `short_hair_turnaround_1796506621851.jpg`, character looks LEFT (`leftX` < `plumbX` => `+Z`!)
        // Check if front protrusion on head/bust is on left (< plumbX) vs right (> plumbX)
        const dLeft = (plumbX - leftX) * scaleTo3D;
        const dRight = (rightX - plumbX) * scaleTo3D;
        base.sideFrontZ[i] = clamp(dLeft, -14, 42);
        base.sideBackZ[i] = clamp(-dRight, -42, 10);
        outFront.push([leftX / sw, y / sh]);
        outBack.push([rightX / sw, y / sh]);
      }
    }

    smoothCurve(base.sideFrontZ, 2);
    smoothCurve(base.sideBackZ, 2);
    if (outFront.length > 8) base.sideOutlineFront = outFront;
    if (outBack.length > 8) base.sideOutlineBack = outBack;
    base.sideSpan = {
      uMid: plumbX / sw,
      vTop: minY / sh,
      vBot: (minY + figH) / sh,
      hFrac: figH / sh,
      wFrac: (sideScan.maxX - sideScan.minX) / sw,
    };
  }

  return base;
}

/**
 * Integrates user-drawn Papel Vegetal pen strokes (`draw` tool in MiniStudioTracingPanel)
 * directly into the Front & Side 3D target contour curves!
 */
export function mergeUserStrokesIntoPapelVegetalProfile(
  base: PapelVegetalProfile,
  strokesByView: Partial<Record<'face' | 'front' | 'side' | 'back' | 'sheet', PapelVegetalStroke[]>>
): PapelVegetalProfile {
  const out: PapelVegetalProfile = {
    ...base,
    torsoHalfW: new Float32Array(base.torsoHalfW),
    skinHeadHalfW: new Float32Array(base.skinHeadHalfW),
    legInnerX: new Float32Array(base.legInnerX),
    legOuterX: new Float32Array(base.legOuterX),
    sideFrontZ: new Float32Array(base.sideFrontZ),
    sideBackZ: new Float32Array(base.sideBackZ),
    frontOutlineR: base.frontOutlineR.slice(),
    frontInnerLegR: base.frontInnerLegR.slice(),
    sideOutlineFront: base.sideOutlineFront.slice(),
    sideOutlineBack: base.sideOutlineBack.slice(),
  };

  // Helper: map stroke v-coordinate to crown-to-ground tNorm (0..1)
  const frontStrokes = strokesByView.front ?? [];
  if (frontStrokes.length > 0) {
    const fSpan = out.frontSpan;
    const figPxTo3D = REF_FIG_HEIGHT / Math.max(0.25, fSpan.hFrac);
    for (const st of frontStrokes) {
      for (const [u, v] of st.points) {
        const tNorm = clamp((v - fSpan.vTop) / Math.max(0.25, fSpan.hFrac), 0, 1);
        const idx = Math.round(tNorm * (SLICE_COUNT - 1));
        const halfW = Math.abs(u - 0.5) * figPxTo3D;
        if (tNorm < 0.16) {
          out.skinHeadHalfW[idx] = clamp(halfW, 6.5, 32.0);
        } else if (tNorm < 0.46) {
          out.torsoHalfW[idx] = clamp(halfW, 8.5, 48.0);
        } else {
          // If closer to midline, adjust inner leg; otherwise outer leg silhouette
          const curMid = (out.legInnerX[idx] + out.legOuterX[idx]) * 0.5;
          if (halfW < curMid) {
            out.legInnerX[idx] = clamp(halfW, 1.5, 24.0);
          } else {
            out.legOuterX[idx] = clamp(halfW, out.legInnerX[idx] + 5, 48.0);
          }
        }
      }
    }
    smoothCurve(out.torsoHalfW, 1);
    smoothCurve(out.skinHeadHalfW, 1);
    smoothCurve(out.legInnerX, 1);
    smoothCurve(out.legOuterX, 1);
  }

  const sideStrokes = strokesByView.side ?? [];
  if (sideStrokes.length > 0) {
    const sSpan = out.sideSpan;
    const figPxTo3D = REF_FIG_HEIGHT / Math.max(0.25, sSpan.hFrac);
    for (const st of sideStrokes) {
      for (const [u, v] of st.points) {
        const tNorm = clamp((v - sSpan.vTop) / Math.max(0.25, sSpan.hFrac), 0, 1);
        const idx = Math.round(tNorm * (SLICE_COUNT - 1));
        const zVal = (sSpan.uMid - u) * figPxTo3D;
        if (zVal >= 0) {
          out.sideFrontZ[idx] = clamp(zVal, -10, 44);
        } else {
          out.sideBackZ[idx] = clamp(zVal, -44, 10);
        }
      }
    }
    smoothCurve(out.sideFrontZ, 1);
    smoothCurve(out.sideBackZ, 1);
  }

  // Face close-up strokes gently refine head jaw width curve (t = 0.02..0.15)
  const faceStrokes = strokesByView.face ?? [];
  if (faceStrokes.length > 0) {
    for (const st of faceStrokes) {
      for (const [u, v] of st.points) {
        const faceU = clamp((v - 0.08) / 0.72, 0, 1);
        const tNorm = faceU * 0.145;
        const idx = Math.round(tNorm * (SLICE_COUNT - 1));
        const halfW = clamp(Math.abs(u - 0.5) * 96, 6.5, 28.0);
        out.skinHeadHalfW[idx] = lerp(out.skinHeadHalfW[idx], halfW, 0.75);
      }
    }
    smoothCurve(out.skinHeadHalfW, 1);
  }

  return out;
}

/**
 * Projects traced 2D Papel Vegetal contours onto a genuine `ProceduralHeadResult` edge-loop mesh
 * (`buildProceduralHead(params, step)`), preserving 100% of its diagonal-losango manifold triangles,
 * symmetry X=0, orbital cavities, welded ears, 5-finger hands, and 5-toe feet!
 */
export function projectPapelVegetalOntoHeadResult(
  baseHead: ProceduralHeadResult,
  profile: PapelVegetalProfile,
  step: number,
  blend = 0.85
): ProceduralHeadResult {
  const b = clamp(blend, 0, 1);
  if (b <= 0.005) return baseHead;

  const V = baseHead.verts.length;
  const verts: Vertex3D[] = baseHead.verts.map((v) => ({
    x: v.x,
    y: v.y,
    z: v.z,
    sym: v.sym,
  }));

  // Determine per-vertex representative anatomical zone
  const vertZones = new Array<ProceduralHeadResult['triZones'][number]>(V).fill('cheekJaw');
  for (let fi = 0; fi < baseHead.tris.length; fi++) {
    const z = baseHead.triZones[fi];
    const [i0, i1, i2] = baseHead.tris[fi];
    vertZones[i0] = z;
    vertZones[i1] = z;
    vertZones[i2] = z;
  }

  // Measure live body vertical anchors (fallback to full height when inspecting early construction steps)
  let minY = Infinity;
  let crownY = -Infinity;
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    if (v.y < minY) minY = v.y;
    if (Math.abs(v.x) < 28 && v.y < 58 && v.y > crownY) crownY = v.y;
  }
  const realCrownY = Number.isFinite(crownY) ? crownY : 40.4;
  const realFloorY = step >= 16 && Number.isFinite(minY) ? minY : -430.0;
  const figH = Math.max(240, realCrownY - realFloorY);

  // Measure current torso envelope across vertical bands (excluding outstretched arms)
  const BANDS = 32;
  const curTorsoW = new Float32Array(BANDS);
  const curTorsoF = new Float32Array(BANDS);
  const curTorsoB = new Float32Array(BANDS);
  const curHeadW = new Float32Array(BANDS);
  const curLegInX = new Float32Array(BANDS);
  const curLegOutX = new Float32Array(BANDS);
  const curLegF = new Float32Array(BANDS);
  const curLegB = new Float32Array(BANDS);
  curLegInX.fill(999);
  curTorsoF.fill(-999);
  curTorsoB.fill(999);
  curLegF.fill(-999);
  curLegB.fill(999);

  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const zone = vertZones[i];
    const t = clamp((realCrownY - v.y) / figH, 0, 1);
    const bi = clamp(Math.round(t * (BANDS - 1)), 0, BANDS - 1);
    const ax = Math.abs(v.x);

    const isArm = zone === 'upperArm' || zone === 'elbow' || zone === 'forearm' || zone === 'hand';
    const isLeg = zone === 'thigh' || zone === 'calf' || zone === 'foot';
    const isHead =
      zone === 'cranium' ||
      zone === 'cheekJaw' ||
      zone === 'profile' ||
      zone === 'eyeLoop' ||
      zone === 'eyeCavity' ||
      zone === 'nose' ||
      zone === 'mouthLoop' ||
      zone === 'ear';

    if (isHead) {
      if (ax > curHeadW[bi]) curHeadW[bi] = ax;
      if (v.z > curTorsoF[bi]) curTorsoF[bi] = v.z;
      if (v.z < curTorsoB[bi]) curTorsoB[bi] = v.z;
    } else if (!isArm && !isLeg) {
      if (ax < 44 && ax > curTorsoW[bi]) curTorsoW[bi] = ax;
      if (v.z > curTorsoF[bi]) curTorsoF[bi] = v.z;
      if (v.z < curTorsoB[bi]) curTorsoB[bi] = v.z;
    } else if (isLeg && ax > 0.5) {
      if (ax < curLegInX[bi]) curLegInX[bi] = ax;
      if (ax > curLegOutX[bi]) curLegOutX[bi] = ax;
      if (v.z > curLegF[bi]) curLegF[bi] = v.z;
      if (v.z < curLegB[bi]) curLegB[bi] = v.z;
    }
  }

  // Measure shoulder seam delta so attached arms shift rigidly with shoulder X projection (zero tearing!)
  const shT = clamp((realCrownY - -71.0) / figH, 0, 1);
  const shBand = clamp(Math.round(shT * (BANDS - 1)), 0, BANDS - 1);
  const curShW = curTorsoW[shBand] > 18 ? curTorsoW[shBand] : 35.2;
  const tgtShW = sampleCurve(profile.torsoHalfW, shT);
  const shScaleX = lerp(1, clamp(tgtShW / curShW, 0.84, 1.18), b * 0.72);
  const armShoulderDx = curShW * (shScaleX - 1);

  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const zone = vertZones[i];
    const t = clamp((realCrownY - v.y) / figH, 0, 1);
    const bi = clamp(Math.round(t * (BANDS - 1)), 0, BANDS - 1);

    const isArm = zone === 'upperArm' || zone === 'elbow' || zone === 'forearm' || zone === 'hand';
    const isLeg = zone === 'thigh' || zone === 'calf' || zone === 'foot';
    const isHead =
      zone === 'cranium' ||
      zone === 'cheekJaw' ||
      zone === 'profile' ||
      zone === 'eyeLoop' ||
      zone === 'eyeCavity' ||
      zone === 'nose' ||
      zone === 'mouthLoop' ||
      zone === 'ear';

    if (isArm) {
      // Shift arm smoothly with shoulder seam delta so deltoid/axilla stays welded 100%
      if (!v.sym) {
        v.x += (v.x >= 0 ? 1 : -1) * armShoulderDx;
      }
      continue;
    }

    if (isHead) {
      const curW = Math.max(12, curHeadW[bi]);
      const tgtW = sampleCurve(profile.skinHeadHalfW, t);
      const sx = lerp(1, clamp(tgtW / curW, 0.86, 1.16), b * 0.62);
      if (!v.sym) {
        // Keep internal eye cavities & mouth crisp while projecting outer cheek/jaw/cranium silhouette
        const innerPreserve = zone === 'eyeCavity' || zone === 'eyeLoop' || zone === 'mouthLoop' || zone === 'nose' ? 0.35 : 1.0;
        v.x *= lerp(1, sx, innerPreserve);
      }

      // Gently project occiput/chin/forehead Z envelope from Side 90° trace
      const cF = curTorsoF[bi] > -100 ? curTorsoF[bi] : 24;
      const cB = curTorsoB[bi] < 100 ? curTorsoB[bi] : -24;
      const cMidZ = (cF + cB) * 0.5;
      const cHalfD = Math.max(12, (cF - cB) * 0.5);
      const tF = sampleCurve(profile.sideFrontZ, t);
      const tB = sampleCurve(profile.sideBackZ, t);
      const tMidZ = (tF + tB) * 0.5;
      const tHalfD = Math.max(12, (tF - tB) * 0.5);
      const sz = clamp(tHalfD / cHalfD, 0.88, 1.14);
      const projZ = tMidZ + (v.z - cMidZ) * sz;
      const headZWeight = zone === 'cranium' || zone === 'cheekJaw' ? b * 0.42 : b * 0.22;
      v.z = lerp(v.z, projZ, headZWeight);
      continue;
    }

    if (isLeg) {
      if (curLegOutX[bi] > curLegInX[bi] + 3 && !v.sym) {
        const sgn = v.x >= 0 ? 1 : -1;
        const ax = Math.abs(v.x);
        const cIn = curLegInX[bi];
        const cOut = curLegOutX[bi];
        const cCx = (cIn + cOut) * 0.5;
        const cRx = Math.max(4, (cOut - cIn) * 0.5);

        const tIn = sampleCurve(profile.legInnerX, t);
        const tOut = sampleCurve(profile.legOuterX, t);
        const tCx = (tIn + tOut) * 0.5;
        const tRx = Math.max(4, (tOut - tIn) * 0.5);
        const legRxScale = clamp(tRx / cRx, 0.80, 1.24);

        const targetAx = tCx + (ax - cCx) * legRxScale;
        v.x = sgn * lerp(ax, Math.max(1.0, targetAx), b * 0.72);
      }

      if (curLegF[bi] > curLegB[bi] + 3) {
        const cF = curLegF[bi];
        const cB = curLegB[bi];
        const cCz = (cF + cB) * 0.5;
        const cRz = Math.max(5, (cF - cB) * 0.5);
        const tF = sampleCurve(profile.sideFrontZ, t);
        const tB = sampleCurve(profile.sideBackZ, t);
        const tCz = (tF + tB) * 0.5;
        const tRz = Math.max(5, (tF - tB) * 0.5);
        const legRzScale = clamp(tRz / cRz, 0.82, 1.22);
        const projZ = tCz + (v.z - cCz) * legRzScale;
        const legZWeight = zone === 'foot' ? b * 0.35 : b * 0.65;
        v.z = lerp(v.z, projZ, legZWeight);
      }
      continue;
    }

    // Neck + Torso + Waist + Pelvis
    if (curTorsoW[bi] > 4 && !v.sym) {
      const tgtW = sampleCurve(profile.torsoHalfW, t);
      const scaleX = clamp(tgtW / curTorsoW[bi], 0.78, 1.28);
      // Taper adjustment cleanly near outer shoulder socket so arm attachment stays welded
      const shProx = zone === 'shoulder' && Math.abs(v.x) > 30 ? 0.72 : 1.0;
      v.x *= lerp(1, scaleX, b * 0.78 * shProx);
    }

    if (curTorsoF[bi] > curTorsoB[bi] + 4) {
      const cF = curTorsoF[bi];
      const cB = curTorsoB[bi];
      const cCz = (cF + cB) * 0.5;
      const cRz = Math.max(6, (cF - cB) * 0.5);

      const tF = sampleCurve(profile.sideFrontZ, t);
      const tB = sampleCurve(profile.sideBackZ, t);
      const tCz = (tF + tB) * 0.5;
      const tRz = Math.max(6, (tF - tB) * 0.5);

      const zScale = clamp(tRz / cRz, 0.80, 1.25);
      const projZ = tCz + (v.z - cCz) * zScale;
      v.z = lerp(v.z, projZ, b * 0.72);
    }
  }

  // Enforce strict X=0 midline symmetry & compute displacements for landmark refresh
  const ptAt = (orig: [number, number, number]): [number, number, number] => {
    // Find nearest vertex in baseHead to sync landmark coordinates accurately
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < V; i++) {
      const bv = baseHead.verts[i];
      const d =
        (bv.x - orig[0]) * (bv.x - orig[0]) +
        (bv.y - orig[1]) * (bv.y - orig[1]) +
        (bv.z - orig[2]) * (bv.z - orig[2]);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    const pv = verts[bestI];
    return [
      orig[0] + (pv.x - baseHead.verts[bestI].x),
      orig[1] + (pv.y - baseHead.verts[bestI].y),
      orig[2] + (pv.z - baseHead.verts[bestI].z),
    ];
  };

  for (let i = 0; i < V; i++) {
    if (verts[i].sym) verts[i].x = 0;
  }

  const landmarks: ProceduralHeadLandmarks = {
    eyeInnerL: baseHead.landmarks.eyeInnerL.map(ptAt),
    eyeOuterL: baseHead.landmarks.eyeOuterL.map(ptAt),
    mouthUpperL: baseHead.landmarks.mouthUpperL.map(ptAt),
    mouthSeamL: baseHead.landmarks.mouthSeamL.map(ptAt),
    mouthLowerL: baseHead.landmarks.mouthLowerL.map(ptAt),
    cheekBlushL: ptAt(baseHead.landmarks.cheekBlushL),
    noseTip: ptAt(baseHead.landmarks.noseTip),
    subnasale: ptAt(baseHead.landmarks.subnasale),
  };

  const guides: ProceduralHeadGuidePolyline[] = baseHead.guides.map((g) => ({
    ...g,
    points: g.points.map(ptAt),
  }));

  let aMinX = Infinity, aMaxX = -Infinity;
  let aMinY = Infinity, aMaxY = -Infinity;
  let aMinZ = Infinity, aMaxZ = -Infinity;
  for (let i = 0; i < V; i++) {
    const v = verts[i];
    if (v.x < aMinX) aMinX = v.x;
    if (v.x > aMaxX) aMaxX = v.x;
    if (v.y < aMinY) aMinY = v.y;
    if (v.y > aMaxY) aMaxY = v.y;
    if (v.z < aMinZ) aMinZ = v.z;
    if (v.z > aMaxZ) aMaxZ = v.z;
  }

  const faces: FacePoly[] = baseHead.tris.map((tr) => ({
    v: [tr[0], tr[1], tr[2]],
    block: 'head',
  }));

  const nt = landmarks.noseTip;
  const mc = landmarks.mouthSeamL[0] ?? baseHead.mouthCenter;
  const ec = ptAt(baseHead.eyeCenterL);
  const ct = ptAt(baseHead.chinTip);

  return {
    verts,
    tris: baseHead.tris,
    triZones: baseHead.triZones,
    guides,
    audit: {
      ...baseHead.audit,
      width: Number.isFinite(aMaxX - aMinX) ? Number((aMaxX - aMinX).toFixed(1)) : baseHead.audit.width,
      height: Number.isFinite(aMaxY - aMinY) ? Number((aMaxY - aMinY).toFixed(1)) : baseHead.audit.height,
      depth: Number.isFinite(aMaxZ - aMinZ) ? Number((aMaxZ - aMinZ).toFixed(1)) : baseHead.audit.depth,
    },
    eyeCenterL: ec,
    eyeRadiusXY: baseHead.eyeRadiusXY,
    noseTip: nt,
    mouthCenter: mc,
    chinTip: ct,
    landmarks,
    rawMesh: { verts, faces },
  };
}
