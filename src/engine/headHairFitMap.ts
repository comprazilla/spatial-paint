import { clamp, lerp, smoothstep } from './deform';
import { evalHairlineMaxPolar } from './scalpLayer';
import type { MeshShell } from './types';

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Universal Anatomical Head-to-Hair Fit Map extracted directly from ANY head MeshShell
 * (Base Original, Anime 2K Remesh, or future custom heads).
 *
 * Allows any 3D hairstyle to fit malleably onto different head proportions with exact
 * millimeter scalp contact, consistent brow/eye clearance, natural forehead root hairline,
 * and automatic behind-ear pocket clearance.
 */
export interface HeadHairFitMap {
  /** Cranium center in rest space */
  cx: number;
  cy: number;
  cz: number;

  /** Overall cranium bounds */
  crownTopY: number;
  chinY: number;
  napeY: number;
  foreheadZ: number;
  occiputZ: number;
  skullRx: number;
  skullRy: number;

  /** Exact facial clearance landmarks measured from the active head mesh */
  eyeY: number;
  browY: number;
  outerBrowX: number;
  innerBrowX: number;
  hairlineFrontY: number;
  templeX: number;
  templeZ: number;

  /** Exact ear pocket bounds so side hair drapes cleanly behind the ears */
  earX: number;
  earTopY: number;
  earLobeY: number;
  earFrontZ: number;
  earBackZ: number;

  /** Jaw / bob tip reference height */
  jawY: number;
  jawX: number;

  /**
   * Samples the ACTUAL 3D surface of the active head cranium at azimuth `theta`
   * (0 = center forehead, +PI/2 = viewer's right, -PI/2 = viewer's left, +-PI = back)
   * and normalized hairline polar `phi` (0 = crown apex, 1 = anatomical hairline),
   * offset outward along the local radial normal by `loft` units.
   */
  sampleSkull(theta: number, phi: number, loft: number): Pt3;

  /**
   * Samples the ACTUAL 3D surface of the active head using raw polar angle `polarRad`
   * from crown +Y axis (0 = crown top, PI/2 = eye/temple equator).
   */
  sampleRawPolar(theta: number, polarRad: number, loft: number): Pt3;

  /**
   * Smoothly pushes a point behind the real ear pocket of this head when `behindEar` is true.
   */
  guideBehindEar(p: Pt3, behindEar: boolean): Pt3;

  /**
   * Ensures front forehead/bangs curves keep consistent eye & brow clearance across ANY head mesh!
   */
  clampEyeClearance(p: Pt3, extraMargin?: number): Pt3;
}

const fitMapCache = new WeakMap<MeshShell, HeadHairFitMap>();

/**
 * Extracts and caches the exact anatomical HeadHairFitMap for a MeshShell.
 */
export function extractHeadHairFitMap(shell: MeshShell): HeadHairFitMap {
  const cached = fitMapCache.get(shell);
  if (cached) return cached;

  const V = shell.verts.length;
  const rxArr = shell.restX;
  const ryArr = shell.restY;
  const rzArr = shell.restZ;

  // 1. Measure overall cranium bounds directly from head vertices (y > 95)
  let maxY = -1e9;
  let minChinY = 1e9;
  let maxAbsX = 0;
  let maxForeZ = -1e9;
  let minBackZ = 1e9;

  for (let i = 0; i < V; i++) {
    const x = rxArr[i];
    const y = ryArr[i];
    const z = rzArr[i];
    if (y < 94) continue;
    if (y > maxY) maxY = y;
    if (Math.abs(x) < 9 && z > 8 && y < 120 && y < minChinY) minChinY = y;
    if (y > 136 && y < 172) {
      const ax = Math.abs(x);
      if (ax > maxAbsX && z > -20 && z < 16) maxAbsX = ax;
      if (Math.abs(x) < 10 && z > maxForeZ && y > 148 && y < 168) maxForeZ = z;
      if (Math.abs(x) < 14 && z < minBackZ) minBackZ = z;
    }
  }

  const crownTopY = maxY > 140 ? maxY : 178.0;
  const chinY = minChinY < 130 ? minChinY : 102.5;
  const foreheadZ = maxForeZ > 5 ? maxForeZ : 25.0;
  const occiputZ = minBackZ < -15 ? minBackZ : -42.0;

  // Cranium center
  const cy = clamp(crownTopY - 36.2, 134.0, 147.0);
  const cz = clamp((foreheadZ + occiputZ) * 0.5 - 1.5, -12.0, -3.5);
  const skullRx = clamp(maxAbsX > 18 ? maxAbsX : 27.5, 22.0, 32.5);
  const skullRy = clamp(crownTopY - cy, 31.0, 41.0);

  // 2. Measure exact eye & brow height/width from shell.rig.face (works on BOTH Original & Anime 2K!)
  const faceRig = shell.rig?.face;
  let eyeY = cy - 4.5;
  let browY = cy + 4.5;
  let outerBrowX = skullRx * 0.68;
  let innerBrowX = skullRx * 0.18;

  if (faceRig?.valid && faceRig.eyeL && faceRig.eyeR) {
    eyeY = (faceRig.eyeL.centerRest[1] + faceRig.eyeR.centerRest[1]) * 0.5;
    const outerX =
      (Math.abs(rxArr[faceRig.eyeL.outerIdx] ?? 18) + Math.abs(rxArr[faceRig.eyeR.outerIdx] ?? 18)) *
      0.5;
    const innerX =
      (Math.abs(rxArr[faceRig.eyeL.innerIdx] ?? 5) + Math.abs(rxArr[faceRig.eyeR.innerIdx] ?? 5)) *
      0.5;
    outerBrowX = clamp(outerX + 3.2, 16.0, skullRx * 0.90);
    innerBrowX = clamp(innerX, 3.0, 9.0);

    // Measure actual brow ridge Y from browAnchors if present
    let browYSum = 0;
    let browCount = 0;
    const addBrows = (anchors: number[]) => {
      for (let k = 0; k < anchors.length; k++) {
        const idx = anchors[k];
        if (idx >= 0 && idx < V) {
          browYSum += ryArr[idx];
          browCount++;
        }
      }
    };
    if (faceRig.eyeL.browAnchors) addBrows(faceRig.eyeL.browAnchors);
    if (faceRig.eyeR.browAnchors) addBrows(faceRig.eyeR.browAnchors);
    if (browCount >= 2) {
      browY = clamp(browYSum / browCount, eyeY + 5.5, crownTopY - 16.0);
    } else {
      browY = eyeY + (crownTopY - eyeY) * 0.23;
    }
  } else {
    eyeY = lerp(chinY, crownTopY, 0.49);
    browY = lerp(chinY, crownTopY, 0.59);
  }

  // Exact anatomical forehead hairline: always proportionally above browY!
  const hairlineFrontY = clamp(lerp(browY, crownTopY, 0.45), browY + 11.5, crownTopY - 11.0);

  // 3. Measure exact ear pocket & temple bounds directly from lateral head vertices
  let earX = skullRx;
  let earTopY = browY - 1.0;
  let earLobeY = eyeY - 14.0;
  let earFrontZ = 1.5;
  let earBackZ = -12.5;
  let maxEarX = 0;
  let minEarY = 1e9;
  let maxEarY = -1e9;
  let maxEarZ = -1e9;
  let minEarZ = 1e9;

  for (let i = 0; i < V; i++) {
    const ax = Math.abs(rxArr[i]);
    const y = ryArr[i];
    const z = rzArr[i];
    if (ax > skullRx * 0.84 && y > chinY + 14 && y < browY + 4 && z > -18 && z < 7) {
      if (ax > maxEarX) maxEarX = ax;
      if (y < minEarY) minEarY = y;
      if (y > maxEarY) maxEarY = y;
      if (z > maxEarZ) maxEarZ = z;
      if (z < minEarZ) minEarZ = z;
    }
  }
  if (maxEarX > 18) {
    earX = maxEarX;
    earTopY = clamp(maxEarY + 1.5, eyeY + 2, browY + 5);
    earLobeY = clamp(minEarY - 1.5, chinY + 12, eyeY - 6);
    earFrontZ = clamp(maxEarZ, -2, 6);
    earBackZ = clamp(minEarZ, -17, -5);
  }

  // Temple & jaw width measurements
  let templeX = skullRx * 0.94;
  let templeZ = foreheadZ * 0.55;
  let jawX = skullRx * 0.78;
  const jawY = lerp(chinY, eyeY, 0.34);
  const napeY = clamp(chinY + 8.5, 106.0, 120.0);

  let maxTempleX = 0;
  let maxJawX = 0;
  for (let i = 0; i < V; i++) {
    const ax = Math.abs(rxArr[i]);
    const y = ryArr[i];
    const z = rzArr[i];
    if (y > browY - 2 && y < hairlineFrontY + 4 && z > 4 && z < foreheadZ - 1) {
      if (ax > maxTempleX) {
        maxTempleX = ax;
        templeZ = z;
      }
    }
    if (Math.abs(y - jawY) < 4.5 && z > -8 && z < 16) {
      if (ax > maxJawX) maxJawX = ax;
    }
  }
  if (maxTempleX > 16) templeX = maxTempleX;
  if (maxJawX > 14) jawX = maxJawX;

  // 4. Build a smooth real-skull spherical radius grid directly from the actual head vertices!
  //    Grid axes: theta in [-PI, +PI] (48 bins), polar in [0, PI*0.78] (24 bins)
  const N_TH = 48;
  const N_PL = 24;
  const MAX_POLAR = Math.PI * 0.78;
  const radSum = new Float32Array(N_PL * N_TH);
  const radMax = new Float32Array(N_PL * N_TH);
  const radCnt = new Float32Array(N_PL * N_TH);

  for (let i = 0; i < V; i++) {
    const x = rxArr[i];
    const y = ryArr[i];
    const z = rzArr[i];
    if (y < chinY + 4) continue;
    const dx = x;
    const dy = y - cy;
    const dz = z - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r < 12 || r > 58) continue;

    // Exclude protruding ear helix from smooth cranium radius grid so skull shell doesn't bulge out over ears
    const ax = Math.abs(x);
    if (ax > earX - 4.5 && y < earTopY + 1 && y > earLobeY - 1 && z > earBackZ && z < earFrontZ + 1) {
      continue;
    }

    const polar = Math.acos(clamp(dy / r, -1, 1));
    if (polar > MAX_POLAR) continue;
    const theta = Math.atan2(dx, dz); // -PI..PI

    const fTh = ((theta + Math.PI) / (Math.PI * 2)) * N_TH;
    const fPl = (polar / MAX_POLAR) * (N_PL - 1);
    const iTh = ((Math.floor(fTh) % N_TH) + N_TH) % N_TH;
    const iPl = clamp(Math.round(fPl), 0, N_PL - 1);
    const idx = iPl * N_TH + iTh;
    radSum[idx] += r;
    radCnt[idx] += 1;
    if (r > radMax[idx]) radMax[idx] = r;
  }

  // Fallback ellipsoid radius for any sparse pole/nape bins
  const fallbackR = (theta: number, polar: number): number => {
    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const rz = cosT >= 0 ? foreheadZ - cz : cz - occiputZ;
    const rx = skullRx;
    const ry = skullRy;
    const denom = Math.hypot((sinT * sinP) / rx, cosP / ry, (cosT * sinP) / Math.max(22, rz));
    return denom > 1e-4 ? 1.0 / denom : 32.0;
  };

  const grid = new Float32Array(N_PL * N_TH);
  for (let ip = 0; ip < N_PL; ip++) {
    const polar = (ip / (N_PL - 1)) * MAX_POLAR;
    for (let it = 0; it < N_TH; it++) {
      const idx = ip * N_TH + it;
      if (radCnt[idx] > 0) {
        // Blend 70% max + 30% mean so hair sits cleanly outside polygonal facets with zero z-clipping
        const meanR = radSum[idx] / radCnt[idx];
        grid[idx] = lerp(meanR, radMax[idx], 0.72);
      } else {
        const theta = ((it + 0.5) / N_TH) * Math.PI * 2 - Math.PI;
        grid[idx] = fallbackR(theta, polar);
      }
    }
  }

  // 2 passes of smooth Laplacian diffusion on the spherical radius map to remove polygon facet noise
  const tmpGrid = new Float32Array(N_PL * N_TH);
  for (let pass = 0; pass < 2; pass++) {
    for (let ip = 0; ip < N_PL; ip++) {
      const ip0 = Math.max(0, ip - 1);
      const ip1 = Math.min(N_PL - 1, ip + 1);
      for (let it = 0; it < N_TH; it++) {
        const itL = (it - 1 + N_TH) % N_TH;
        const itR = (it + 1) % N_TH;
        const c = grid[ip * N_TH + it];
        const avg =
          (grid[ip0 * N_TH + it] +
            grid[ip1 * N_TH + it] +
            grid[ip * N_TH + itL] +
            grid[ip * N_TH + itR]) *
          0.25;
        tmpGrid[ip * N_TH + it] = lerp(c, avg, 0.45);
      }
    }
    grid.set(tmpGrid);
  }

  const sampleGridRadius = (theta: number, polar: number): number => {
    let tNorm = ((theta + Math.PI) / (Math.PI * 2)) % 1;
    if (tNorm < 0) tNorm += 1;
    const fTh = tNorm * N_TH;
    const it0 = Math.floor(fTh) % N_TH;
    const it1 = (it0 + 1) % N_TH;
    const ft = fTh - Math.floor(fTh);

    const fPl = clamp(polar / MAX_POLAR, 0, 1) * (N_PL - 1);
    const ip0 = Math.min(N_PL - 2, Math.floor(fPl));
    const ip1 = ip0 + 1;
    const fp = fPl - ip0;

    const r00 = grid[ip0 * N_TH + it0];
    const r10 = grid[ip0 * N_TH + it1];
    const r01 = grid[ip1 * N_TH + it0];
    const r11 = grid[ip1 * N_TH + it1];

    return lerp(lerp(r00, r10, ft), lerp(r01, r11, ft), fp);
  };

  // Calibrate front hairline polar angle specifically for this head's exact hairlineFrontY!
  const targetFrontPolar = Math.acos(
    clamp((hairlineFrontY - cy) / Math.max(18, crownTopY - cy), -0.95, 0.98)
  );
  const baseFrontMaxPolar = evalHairlineMaxPolar(0);
  const frontPolarOffset = targetFrontPolar - baseFrontMaxPolar;

  const sampleRawPolar = (theta: number, polarRad: number, loft: number): Pt3 => {
    const pClamped = clamp(polarRad, 0.01, MAX_POLAR);
    const r = sampleGridRadius(theta, pClamped) + loft;
    const sinP = Math.sin(pClamped);
    const cosP = Math.cos(pClamped);
    return {
      x: Math.sin(theta) * sinP * r,
      y: cy + cosP * r,
      z: cz + Math.cos(theta) * sinP * r,
    };
  };

  const sampleSkull = (theta: number, phi: number, loft: number): Pt3 => {
    let normT = theta;
    while (normT > Math.PI) normT -= Math.PI * 2;
    while (normT < -Math.PI) normT += Math.PI * 2;
    const absT = Math.abs(normT);
    // Apply exact head-specific front hairline adjustment smoothly across the forehead zone!
    const frontW = smoothstep(1.15, 0.15, absT);
    const maxPolar = evalHairlineMaxPolar(absT) + frontPolarOffset * frontW;
    return sampleRawPolar(normT, phi * maxPolar, loft);
  };

  const guideBehindEar = (p: Pt3, behindEar: boolean): Pt3 => {
    if (!behindEar) return p;
    const ax = Math.abs(p.x);
    if (
      ax > earX - 6.5 &&
      p.y < earTopY + 3.5 &&
      p.y > earLobeY - 4.0 &&
      p.z > earBackZ - 2.0 &&
      p.z < earFrontZ + 4.5
    ) {
      const w =
        smoothstep(earX - 6.5, earX - 1.5, ax) *
        smoothstep(earTopY + 3.5, earTopY - 2.0, p.y) *
        smoothstep(earLobeY - 4.0, earLobeY + 2.0, p.y);
      return {
        x: p.x + Math.sign(p.x) * w * 1.8,
        y: p.y,
        z: Math.min(p.z, lerp(p.z, earBackZ + 1.2, w)),
      };
    }
    return p;
  };

  const clampEyeClearance = (p: Pt3, extraMargin = 0): Pt3 => {
    const ax = Math.abs(p.x);
    if (p.z <= 4.0) return p;
    // Across the eye & eyebrow horizontal span, keep hair cleanly above the brow/eye!
    const overEyeSpan = 1.0 - smoothstep(outerBrowX - 1.5, outerBrowX + 6.5, ax);
    if (overEyeSpan <= 0.005) return p;
    // Allow sweeping gently lower near outer brow corner, while keeping eye center wide open!
    const archDrop = smoothstep(innerBrowX, outerBrowX + 2.5, ax) * 5.2;
    const minY = browY + 2.8 + extraMargin - archDrop;
    if (p.y < minY) {
      return {
        x: p.x,
        y: lerp(p.y, minY, overEyeSpan),
        z: p.z,
      };
    }
    return p;
  };

  const fitMap: HeadHairFitMap = {
    cx: 0,
    cy,
    cz,
    crownTopY,
    chinY,
    napeY,
    foreheadZ,
    occiputZ,
    skullRx,
    skullRy,
    eyeY,
    browY,
    outerBrowX,
    innerBrowX,
    hairlineFrontY,
    templeX,
    templeZ,
    earX,
    earTopY,
    earLobeY,
    earFrontZ,
    earBackZ,
    jawY,
    jawX,
    sampleSkull,
    sampleRawPolar,
    guideBehindEar,
    clampEyeClearance,
  };

  fitMapCache.set(shell, fitMap);
  return fitMap;
}
